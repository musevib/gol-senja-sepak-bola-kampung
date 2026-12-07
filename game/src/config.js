// Every tuning number and colour in one place. The playfield is a fixed 1280x720 logical area;
// the renderer scales it to the window, so no rule below depends on the screen size.
// Gol Senja: 4v4 soccer (goalkeeper + 3 outfield each side) on a top-down pitch.
export const FIELD = { width: 1280, height: 720 };

// The pitch itself, inside the field: goals sit on its left and right edges.
export const PITCH = { x: 60, y: 70, width: 1160, height: 580 };
export const GOAL = { mouthTop: 300, mouthBottom: 420, depth: 26 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** A real second is one match minute: a 90-second match is a full 90-minute game. */
export const MATCH_SECONDS = 90;

export const PLAYER = {
  radius: 16,
  gkRadius: 18,
  speed: 310,
  aiSpeed: 265,
  gkSpeed: 230,
  accel: 2600,
};

export const BALL = {
  radius: 10,
  friction: 0.55, // exponential damping per second
  bounce: 0.62,
  shootSpeed: 780,
  passSpeed: 520,
  dribbleSpeed: 300,
  kickCooldown: 0.45,
};

/** Team colours and names. Red (Senja FC) is the player's team, attacking right. */
export const TEAMS = {
  red: { name: 'SENJA', color: '#e5534b', dark: '#a8322c', kit: '#ff6b61' },
  blue: { name: 'BIRU', color: '#3b82f6', dark: '#1e4fa8', kit: '#6ea8ff' },
};

export const PALETTE = {
  backdrop: '#0c1a12',
  grassA: '#2f9e44',
  grassB: '#2a8f3d',
  line: '#eef5ee',
  panel: '#12291b',
  text: '#f2f7f2',
  muted: '#a8c2ae',
  gold: '#f2c94c',
  ball: '#ffffff',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best result is kept between visits (this browser only). */
export const BEST_KEY = 'gol-senja.best';
