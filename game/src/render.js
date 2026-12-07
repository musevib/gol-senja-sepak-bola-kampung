// Drawing only: the world's state and the current screen in, pixels out. The 1280x720 playfield
// is scaled to fit the window and centred, the margin filled with the backdrop colour.
// The pitch is drawn with mowing stripes, white lines, two goals, and the players as numbered
// circles; the HUD is a scoreboard with the match clock.
import { BALL, FIELD, FONT, GOAL, MATCH_SECONDS, PALETTE, PITCH, PLAYER, TEAMS } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const PANEL = { width: 780, top: 150, line: 34, bottom: 76 };

function cachedLabel(prefix) {
  let value = -1;
  let text = '';
  return function label(next) {
    if (next !== value) {
      value = next;
      text = prefix + next;
    }
    return text;
  };
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const fonts = new Map();

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  function text(value, x, y, size, color, align) {
    if (!fonts.has(size)) fonts.set(size, `${size}px ${FONT}`);
    context.font = fonts.get(size);
    context.fillStyle = color;
    context.textAlign = align;
    context.fillText(value, x, y);
  }

  function circle(x, y, r, color) {
    context.fillStyle = color;
    context.beginPath();
    context.arc(x, y, r, 0, Math.PI * 2);
    context.fill();
  }

  function drawPitch() {
    // Mowing stripes.
    for (let i = 0; i < 10; i += 1) {
      context.fillStyle = i % 2 === 0 ? PALETTE.grassA : PALETTE.grassB;
      context.fillRect(PITCH.x + (i * PITCH.width) / 10, PITCH.y, PITCH.width / 10, PITCH.height);
    }
    context.strokeStyle = PALETTE.line;
    context.lineWidth = 3;
    context.strokeRect(PITCH.x, PITCH.y, PITCH.width, PITCH.height);
    // Halfway line and centre circle.
    context.beginPath();
    context.moveTo(640, PITCH.y);
    context.lineTo(640, PITCH.y + PITCH.height);
    context.stroke();
    context.beginPath();
    context.arc(640, 360, 80, 0, Math.PI * 2);
    context.stroke();
    circle(640, 360, 4, PALETTE.line);
    // Penalty boxes and six-yard boxes.
    for (const left of [true, false]) {
      const x = left ? PITCH.x : PITCH.x + PITCH.width - 150;
      context.strokeRect(x, 360 - 150, 150, 300);
      const x2 = left ? PITCH.x : PITCH.x + PITCH.width - 60;
      context.strokeRect(x2, 360 - 90, 60, 180);
    }
    // Goals: white posts and a net behind the line.
    for (const left of [true, false]) {
      const gx = left ? PITCH.x - GOAL.depth : PITCH.x + PITCH.width;
      context.fillStyle = 'rgba(255,255,255,0.16)';
      context.fillRect(gx, GOAL.mouthTop, GOAL.depth, GOAL.mouthBottom - GOAL.mouthTop);
      context.strokeStyle = '#ffffff';
      context.lineWidth = 5;
      context.strokeRect(gx, GOAL.mouthTop, GOAL.depth, GOAL.mouthBottom - GOAL.mouthTop);
    }
  }

  function drawPlayers(state, screen) {
    for (const p of state.players) {
      const team = TEAMS[p.team];
      const r = p.role === 'gk' ? PLAYER.gkRadius : PLAYER.radius;
      // A ring marks the player you control.
      if (screen === SCREEN_PLAY && state.players.indexOf(p) === state.controlled) {
        context.strokeStyle = '#ffffff';
        context.lineWidth = 3;
        context.beginPath();
        context.arc(p.x, p.y, r + 6, 0, Math.PI * 2);
        context.stroke();
      }
      circle(p.x, p.y, r, team.color);
      context.strokeStyle = team.dark;
      context.lineWidth = 2;
      context.beginPath();
      context.arc(p.x, p.y, r, 0, Math.PI * 2);
      context.stroke();
      text(String(p.num), p.x, p.y + 6, 15, '#ffffff', 'center');
    }
    // The ball, with a soft shadow.
    context.fillStyle = 'rgba(0,0,0,0.25)';
    context.beginPath();
    context.ellipse(state.ball.x + 3, state.ball.y + 5, BALL.radius, BALL.radius * 0.55, 0, 0, Math.PI * 2);
    context.fill();
    circle(state.ball.x, state.ball.y, BALL.radius, PALETTE.ball);
    context.fillStyle = '#222222';
    context.beginPath();
    context.arc(state.ball.x - 2, state.ball.y - 2, 3, 0, Math.PI * 2);
    context.fill();
  }

  function clockText(elapsed) {
    const minute = Math.min(90, Math.floor(elapsed));
    return `${String(minute).padStart(2, '0')}'`;
  }

  function drawHud(state) {
    // Scoreboard bar.
    context.fillStyle = 'rgba(10, 25, 15, 0.82)';
    const bw = 460;
    const bx = (FIELD.width - bw) / 2;
    context.fillRect(bx, 8, bw, 46);
    context.textBaseline = 'alphabetic';
    text(`${TEAMS.red.name}  ${state.scoreRed} - ${state.scoreBlue}  ${TEAMS.blue.name}`, FIELD.width / 2, 40, 28, PALETTE.text, 'center');
    text(clockText(state.elapsed), FIELD.width - 24, 40, 26, PALETTE.gold, 'right');
    text('90 detik = 90 menit', 24, 40, 18, PALETTE.muted, 'left');
  }

  function drawGoalBanner(state) {
    if (state.phase !== 'goal' || !state.lastGoal) return;
    const team = TEAMS[state.lastGoal];
    context.fillStyle = 'rgba(10, 25, 15, 0.55)';
    context.fillRect(0, 250, FIELD.width, 110);
    text(`GOOOL! ${team.name}`, FIELD.width / 2, 330, 64, team.color === '#e5534b' ? '#ff8a80' : '#82b4ff', 'center');
  }

  function drawPanel(title, lines, prompt) {
    const height = PANEL.top + lines.length * PANEL.line + PANEL.bottom;
    const x = (FIELD.width - PANEL.width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, PANEL.width, height);
    context.strokeStyle = PALETTE.gold;
    context.lineWidth = 2;
    context.strokeRect(x, y, PANEL.width, height);
    context.textBaseline = 'alphabetic';
    text(title, FIELD.width / 2, y + 78, 48, PALETTE.text, 'center');
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + PANEL.top + index * PANEL.line, 22, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 40, 24, PALETTE.gold, 'center');
  }

  const TITLE_LINES = [
    'Senja FC (merah) lawan Biru FC — 4 lawan 4, 90 detik.',
    'Gerak: WASD / panah. Tembak: Spasi atau klik ke gawang.',
    'Umpan: X. Jeda: P. Pemainmu bergaris putih.',
    '',
  ];
  const PAUSED_LINES = ['Bola menunggu. Tekan P untuk lanjut.'];

  /** Paint one frame: the pitch, then the HUD or a panel for the screen the game is on. */
  function draw(state, screen, best) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawPitch();
    drawPlayers(state, screen);
    if (screen === SCREEN_TITLE) {
      TITLE_LINES[3] = best > 0 ? `Gol terbanyakmu: ${best}` : 'Cetak gol sebanyak mungkin sebelum menit 90!';
      drawPanel('GOL SENJA', TITLE_LINES, 'Tekan Spasi atau klik untuk mulai');
      return;
    }
    drawHud(state);
    drawGoalBanner(state);
    if (screen === SCREEN_PAUSED) drawPanel('Jeda', PAUSED_LINES, 'Tekan P untuk lanjut');
    else if (screen === SCREEN_OVER) {
      const won = state.scoreRed > state.scoreBlue;
      const drawn = state.scoreRed === state.scoreBlue;
      const title = won ? 'MENANG!' : drawn ? 'SERI' : 'KALAH';
      const lines = [
        `Skor akhir: ${TEAMS.red.name} ${state.scoreRed} - ${state.scoreBlue} ${TEAMS.blue.name}`,
        `Tembakanmu: ${state.shots}  •  Gol terbanyakmu: ${best}`,
        won ? 'Senja FC juara kampung!' : drawn ? 'Sama kuat — tanding ulang?' : 'Biru FC menang hari ini.',
      ];
      drawPanel(title, lines, 'Tekan Spasi atau klik untuk main lagi');
    }
  }

  /** Convert CSS-pixel canvas coordinates to field coordinates. */
  function toField(cx, cy) {
    const rect = canvas.getBoundingClientRect();
    const ratio = window.devicePixelRatio || 1;
    return {
      x: ((cx * ratio - view.x) / view.scale),
      y: ((cy * ratio - view.y) / view.scale),
    };
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, toField };
}
