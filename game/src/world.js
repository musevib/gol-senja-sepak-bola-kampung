// The game's rules and state, with no drawing and no browser in it: the pitch, the two teams,
// the ball, goals, the 90-minute clock and the match result. step() advances one fixed step
// and returns what happened as bit flags, so the caller can react without the world knowing
// about screens or sound. Nothing here allocates after createWorld returns.
//
// Possession: the ball has an owner (a player index, or -1 when loose). An owned ball is
// dribbled at its owner's front; an opponent who stays on the ball for a short tackle time
// steals it. A loose fast ball (a shot) is saved by a goalkeeper or bounces off an outfield
// player; a loose slow ball is picked up by the first player to reach it.
import { BALL, FIELD, GOAL, MATCH_SECONDS, PITCH, PLAYER } from './config.js';

export const EVENT_GOAL = 1;
export const EVENT_OVER = 2;

const RED = 'red';
const BLUE = 'blue';
const TACKLE_TIME = 0.35;

/** Formation homes (x, y) for each side: goalkeeper, defender, midfielder, forward. */
const HOMES = {
  red: [
    { x: 105, y: 360 },
    { x: 380, y: 250 },
    { x: 560, y: 470 },
    { x: 760, y: 360 },
  ],
  blue: [
    { x: 1175, y: 360 },
    { x: 900, y: 470 },
    { x: 720, y: 250 },
    { x: 520, y: 360 },
  ],
};

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

export function createWorld(random) {
  const players = [];
  for (const team of [RED, BLUE]) {
    for (let i = 0; i < 4; i += 1) {
      const home = HOMES[team][i];
      players.push({
        team, role: i === 0 ? 'gk' : i === 1 ? 'df' : i === 2 ? 'mf' : 'fw',
        num: i + 1, x: home.x, y: home.y, vx: 0, vy: 0,
        home: { x: home.x, y: home.y },
      });
    }
  }
  const ball = { x: 640, y: 360, vx: 0, vy: 0, owner: -1, stealTimer: 0 };
  const state = {
    players, ball,
    scoreRed: 0, scoreBlue: 0,
    elapsed: 0, phase: 'play', phaseTimer: 0, lastGoal: null,
    controlled: 3, // index into players: red forward at kickoff
    kickCooldown: 0, shots: 0, kickoffTeam: BLUE, freezeTimer: 0,
  };

  function kickoff(conceded) {
    for (const p of players) {
      p.x = p.home.x;
      p.y = p.home.y;
      p.vx = 0;
      p.vy = 0;
    }
    // The team that conceded kicks off in real possession: its forward owns the
    // ball at the centre spot, and the other team is frozen for a beat, so a
    // kickoff is not an instant turnover.
    const fw = players.find((p) => p.team === conceded && p.role === 'fw');
    ball.x = 640;
    ball.y = 360;
    ball.vx = 0;
    ball.vy = 0;
    ball.owner = players.indexOf(fw);
    ball.stealTimer = 0;
    if (fw) { fw.x = 614; fw.y = 360; }
    state.kickoffTeam = conceded;
    state.freezeTimer = 0.9;
    state.controlled = players.findIndex((p) => p.team === RED && p.role === 'fw');
    state.kickCooldown = 0;
  }

  function reset() {
    state.scoreRed = 0;
    state.scoreBlue = 0;
    state.elapsed = 0;
    state.phase = 'play';
    state.phaseTimer = 0;
    state.lastGoal = null;
    state.shots = 0;
    kickoff(BLUE);
  }

  /** The goal this team attacks: red attacks right, blue attacks left. */
  function attackGoal(team) {
    return team === RED ? { x: PITCH.x + PITCH.width, y: 360 } : { x: PITCH.x, y: 360 };
  }

  /** Which way a player faces: their movement direction, or their attack goal when still. */
  function facing(p) {
    const speed = Math.hypot(p.vx, p.vy);
    if (speed > 20) return { x: p.vx / speed, y: p.vy / speed };
    const goal = attackGoal(p.team);
    const dx = goal.x - p.x;
    const dy = goal.y - p.y;
    const len = Math.hypot(dx, dy) || 1;
    return { x: dx / len, y: dy / len };
  }

  function releaseBall(vx, vy) {
    ball.owner = -1;
    ball.stealTimer = 0;
    ball.vx = vx;
    ball.vy = vy;
  }

  function shoot(p, aimY) {
    const goal = attackGoal(p.team);
    const dx = goal.x - ball.x;
    const dy = (aimY ?? goal.y) - ball.y;
    const len = Math.hypot(dx, dy) || 1;
    releaseBall((dx / len) * BALL.shootSpeed, (dy / len) * BALL.shootSpeed);
    state.kickCooldown = BALL.kickCooldown;
    if (p.team === RED) state.shots += 1;
  }

  function pass(p) {
    let best = null;
    for (const mate of players) {
      if (mate.team !== p.team || mate === p || mate.role === 'gk') continue;
      if (best === null || mate.x > best.x) best = mate;
    }
    if (best === null) return;
    const dx = best.x - ball.x;
    const dy = best.y - ball.y;
    const len = Math.hypot(dx, dy) || 1;
    releaseBall((dx / len) * BALL.passSpeed, (dy / len) * BALL.passSpeed);
    state.kickCooldown = BALL.kickCooldown;
  }

  /** Steer a player toward (tx, ty) at `speed`, with acceleration smoothing. */
  function steer(p, tx, ty, speed, dt) {
    const dx = tx - p.x;
    const dy = ty - p.y;
    const len = Math.hypot(dx, dy);
    const wantX = len > 4 ? (dx / len) * speed : 0;
    const wantY = len > 4 ? (dy / len) * speed : 0;
    const k = Math.min(1, (PLAYER.accel / speed) * dt);
    p.vx += (wantX - p.vx) * k;
    p.vy += (wantY - p.vy) * k;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.x = Math.min(PITCH.x + PITCH.width - 10, Math.max(PITCH.x + 10, p.x));
    p.y = Math.min(PITCH.y + PITCH.height - 10, Math.max(PITCH.y + 10, p.y));
  }

  function nearestOutfield(team) {
    let best = null;
    let bestD = Infinity;
    for (let i = 0; i < players.length; i += 1) {
      const p = players[i];
      if (p.team !== team || p.role === 'gk') continue;
      const d = dist(p.x, p.y, ball.x, ball.y);
      if (d < bestD) { bestD = d; best = i; }
    }
    return best;
  }

  function aiMove(p, dt) {
    const goal = attackGoal(p.team);
    const ownGoal = p.team === RED ? { x: PITCH.x, y: 360 } : { x: PITCH.x + PITCH.width, y: 360 };
    if (p.role === 'gk') {
      // Stay on the goal line, tracking the ball; dive to cut off a fast shot, and
      // come off the line to challenge a dribbler walking the ball in.
      const goalX = p.team === RED ? PITCH.x : PITCH.x + PITCH.width;
      const towardGoal = p.team === RED ? ball.vx < -450 : ball.vx > 450;
      const ballSpeed = Math.hypot(ball.vx, ball.vy);
      if (ball.owner < 0 && towardGoal && Math.abs(ball.x - goalX) < 320) {
        const t = Math.abs((goalX - ball.x) / (ball.vx || 1));
        const yPred = Math.min(GOAL.mouthBottom + 40, Math.max(GOAL.mouthTop - 40, ball.y + ball.vy * t));
        steer(p, goalX + (p.team === RED ? 24 : -24), yPred, PLAYER.gkSpeed + 170, dt);
      } else if (Math.abs(ball.x - goalX) < 190 && ballSpeed < 450) {
        steer(p, ball.x, ball.y, PLAYER.gkSpeed + 90, dt);
      } else {
        const gx = p.team === RED ? PITCH.x + 26 : PITCH.x + PITCH.width - 26;
        const gy = Math.min(GOAL.mouthBottom + 30, Math.max(GOAL.mouthTop - 30, ball.y));
        steer(p, gx, gy, PLAYER.gkSpeed, dt);
      }
      return;
    }
    const me = players.indexOf(p);
    const closest = nearestOutfield(p.team) === me;
    const ballD = dist(p.x, p.y, ball.x, ball.y);
    // Carrying the ball slows a player down, so defenders can catch a dribbler.
    const speed = (ball.owner === me || ballD < 50) ? PLAYER.aiSpeed * 0.65 : PLAYER.aiSpeed;
    if (ball.owner === me) {
      // In possession: dribble at the goal you attack, and shoot when in range.
      const goalD = dist(ball.x, ball.y, goal.x, goal.y);
      if (goalD < 330 && state.kickCooldown <= 0) {
        shoot(p, goal.y + (random() - 0.5) * 90);
      }
      steer(p, goal.x, goal.y + (p.y > 360 ? -60 : 60), speed, dt);
    } else if (closest) {
      // Hold a shifted formation spot: pushed up when the ball is up the pitch.
      const shift = (ball.x - 640) * 0.28;
      const tx = p.home.x + (p.team === RED ? shift : -shift);
      const ty = p.home.y + (ball.y - 360) * 0.18;
      steer(p, tx, ty, speed * 0.8, dt);
    }
    // Keep outfielders out of their own goal mouth so they never block their keeper.
    if (Math.abs(p.x - ownGoal.x) < 46 && Math.abs(p.y - 360) < 80) {
      p.x = ownGoal.x + (p.team === RED ? 46 : -46);
    }
  }

  /**
   * One fixed step. `input` is {dx, dy, shoot, pass, aimY} for the controlled red player.
   * With `harmless` set (the title screen's backdrop) both sides play themselves and no
   * goal counts toward the score.
   */
  function step(dt, input, harmless) {
    let events = 0;
    if (state.phase === 'goal') {
      state.phaseTimer -= dt;
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;
      ball.vx *= Math.exp(-BALL.friction * dt);
      ball.vy *= Math.exp(-BALL.friction * dt);
      if (state.phaseTimer <= 0) {
        kickoff(state.lastGoal === RED ? BLUE : RED);
        state.phase = 'play';
      }
      return 0;
    }

    state.elapsed += dt;
    if (state.kickCooldown > 0) state.kickCooldown -= dt;
    if (state.freezeTimer > 0) state.freezeTimer -= dt;
    const frozen = state.freezeTimer > 0;

    // The controlled red player is the outfield red nearest the ball.
    state.controlled = nearestOutfield(RED);

    for (let i = 0; i < players.length; i += 1) {
      const p = players[i];
      // Frozen at kickoff: the team that did not kick off waits.
      if (frozen && p.team !== state.kickoffTeam) continue;
      if (!harmless && i === state.controlled) {
        // Carrying the ball slows you down, so defenders can catch a dribbler.
        const ballD0 = dist(p.x, p.y, ball.x, ball.y);
        const speed = ballD0 < 50 ? PLAYER.speed * 0.65 : PLAYER.speed;
        const wantX = (input?.dx ?? 0) * speed;
        const wantY = (input?.dy ?? 0) * speed;
        const k = Math.min(1, (PLAYER.accel / speed) * dt);
        p.vx += (wantX - p.vx) * k;
        p.vy += (wantY - p.vy) * k;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.x = Math.min(PITCH.x + PITCH.width - 10, Math.max(PITCH.x + 10, p.x));
        p.y = Math.min(PITCH.y + PITCH.height - 10, Math.max(PITCH.y + 10, p.y));
        if (ball.owner === i && state.kickCooldown <= 0) {
          if (input?.shoot) shoot(p, input.aimY);
          else if (input?.pass) pass(p);
        }
      } else {
        aiMove(p, dt);
      }
    }

    // --- The ball ---
    if (ball.owner >= 0) {
      // Dribbled at the owner's front.
      const owner = players[ball.owner];
      const f = facing(owner);
      ball.x = owner.x + f.x * 24;
      ball.y = owner.y + f.y * 24;
      ball.vx = owner.vx;
      ball.vy = owner.vy;
      // A tackle: an opponent on the ball (or on the carrier) for a beat steals it.
      let tackler = -1;
      for (let i = 0; i < players.length; i += 1) {
        const p = players[i];
        if (p.team === owner.team) continue;
        const r = (p.role === 'gk' ? PLAYER.gkRadius : PLAYER.radius) + BALL.radius;
        if (dist(p.x, p.y, ball.x, ball.y) < r || dist(p.x, p.y, owner.x, owner.y) < 30) {
          tackler = i;
          break;
        }
      }
      if (tackler >= 0) {
        ball.stealTimer += dt;
        if (ball.stealTimer >= TACKLE_TIME) {
          const thief = players[tackler];
          ball.owner = tackler;
          ball.stealTimer = 0;
          const f2 = facing(thief);
          ball.x = thief.x + f2.x * 24;
          ball.y = thief.y + f2.y * 24;
        }
      } else {
        ball.stealTimer = 0;
      }
    } else {
      // Loose ball: friction, then move.
      const damp = Math.exp(-BALL.friction * dt);
      ball.vx *= damp;
      ball.vy *= damp;
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;
      const speed = Math.hypot(ball.vx, ball.vy);

      // Player contact with a loose ball.
      for (let i = 0; i < players.length; i += 1) {
        const p = players[i];
        const r = (p.role === 'gk' ? PLAYER.gkRadius : PLAYER.radius) + BALL.radius;
        const d = dist(p.x, p.y, ball.x, ball.y);
        if (d >= r || d < 0.001) continue;
        if (speed >= 500) {
          // A shot: the keeper saves it (deflects it away), an outfield player
          // blocks it (it bounces off at half speed).
          const nx = (ball.x - p.x) / d;
          const ny = (ball.y - p.y) / d;
          if (p.role === 'gk') {
            const dir = p.team === RED ? 1 : -1;
            ball.vx = dir * 430 + (random() - 0.5) * 160;
            ball.vy = (random() - 0.5) * 320;
            ball.x = p.x + nx * r;
            ball.y = p.y + ny * r;
          } else {
            const dot = ball.vx * nx + ball.vy * ny;
            if (dot < 0) {
              ball.vx -= 1.5 * dot * nx;
              ball.vy -= 1.5 * dot * ny;
            }
            ball.x = p.x + nx * r;
            ball.y = p.y + ny * r;
          }
        } else {
          // A slow ball is picked up: its new owner dribbles it from here.
          ball.owner = i;
          ball.stealTimer = 0;
          const f = facing(p);
          ball.x = p.x + f.x * 24;
          ball.y = p.y + f.y * 24;
          ball.vx = p.vx;
          ball.vy = p.vy;
        }
        break;
      }
    }

    // Top and bottom of the pitch: bounce.
    if (ball.y - BALL.radius < PITCH.y) {
      ball.y = PITCH.y + BALL.radius;
      ball.vy = Math.abs(ball.vy) * BALL.bounce;
    } else if (ball.y + BALL.radius > PITCH.y + PITCH.height) {
      ball.y = PITCH.y + PITCH.height - BALL.radius;
      ball.vy = -Math.abs(ball.vy) * BALL.bounce;
    }

    // Left and right: a goal inside the mouth, otherwise a bounce.
    const inMouth = ball.y > GOAL.mouthTop && ball.y < GOAL.mouthBottom;
    if (ball.x - BALL.radius < PITCH.x) {
      if (inMouth) {
        if (!harmless) state.scoreBlue += 1;
        state.lastGoal = BLUE;
        state.phase = 'goal';
        state.phaseTimer = 2.2;
        return EVENT_GOAL;
      }
      ball.x = PITCH.x + BALL.radius;
      ball.vx = Math.abs(ball.vx) * BALL.bounce;
    } else if (ball.x + BALL.radius > PITCH.x + PITCH.width) {
      if (inMouth) {
        if (!harmless) state.scoreRed += 1;
        state.lastGoal = RED;
        state.phase = 'goal';
        state.phaseTimer = 2.2;
        return EVENT_GOAL;
      }
      ball.x = PITCH.x + PITCH.width - BALL.radius;
      ball.vx = -Math.abs(ball.vx) * BALL.bounce;
    }

    if (state.elapsed >= MATCH_SECONDS) {
      state.elapsed = MATCH_SECONDS;
      events |= EVENT_OVER;
    }
    return events;
  }

  reset();
  return { state, reset, step };
}
