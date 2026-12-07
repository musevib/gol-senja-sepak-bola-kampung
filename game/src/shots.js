// The screenshot scenes behind ?shot=start|play|end. Each one plays the real rules forward
// from a fresh world for a fixed number of steps, steered by a simple autopilot (the controlled
// red player chases the ball and shoots when it is in range), so the frame is what a short game
// really looks like and the same seed always gives the same frame.
import { MATCH_SECONDS, STEP } from './config.js';
import { EVENT_GOAL, EVENT_OVER } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 6;
const PLAY_SECONDS = 34;

/** The autopilot's input for the controlled red player in this world state. */
export function autopilotInput(state) {
  const p = state.players[state.controlled];
  const ball = state.ball;
  const dx = ball.x - p.x;
  const dy = ball.y - p.y;
  const len = Math.hypot(dx, dy) || 1;
  const shoot = len < 55 && ball.x > 950;
  const aimY = 360 + (p.y > 360 ? -50 : 50);
  return { dx: dx / len, dy: dy / len, shoot, pass: false, aimY };
}

/**
 * Set `world` to the named scene (start, play or end; any other name is start) and return the
 * screen to draw over it and the best score to show.
 */
export function stageShot(name, world) {
  world.reset();
  if (name !== 'play' && name !== 'end') {
    for (let index = 0; index < START_SECONDS / STEP; index += 1) {
      world.step(STEP, autopilotInput(world.state), true);
    }
    return { screen: SCREEN_TITLE, best: 0 };
  }
  const limit = name === 'end' ? MATCH_SECONDS : PLAY_SECONDS;
  // Goal celebrations pause the match clock, so the end scene needs more steps than 90
  // seconds of stepping to actually reach full time.
  const maxSteps = name === 'end' ? 150 / STEP : limit / STEP;
  for (let index = 0; index < maxSteps; index += 1) {
    const events = world.step(STEP, autopilotInput(world.state), false);
    if (events & EVENT_OVER) break;
  }
  const over = world.state.elapsed >= MATCH_SECONDS;
  return { screen: over ? SCREEN_OVER : SCREEN_PLAY, best: world.state.scoreRed };
}
