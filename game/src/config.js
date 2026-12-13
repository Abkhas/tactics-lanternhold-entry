// Every tuning number, colour and layout constant in one place. The playfield is a fixed
// 1280x720 logical area; the renderer scales it to the window, so no rule depends on the screen.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** One grid tile, in logical pixels. */
export const TILE = 72;

/** Where the board sits inside the field, and the largest board it holds (10 x 7 tiles). */
export const BOARD = { x: 24, y: 128, w: 744, h: 430, maxW: 10, maxH: 7 };

/** The priced-decision strip under the board. */
export const CRISIS = { x: 24, y: 566, w: 744, h: 112 };

/** The side panel's frame. */
export const PANEL = { x: 792, y: 128, w: 464, h: 552 };

export const PALETTE = {
  backdrop: '#0b0f16',
  board: '#131a24',
  boardEdge: '#2b3a4d',
  tile: '#1a2432',
  tileAlt: '#1e2a3a',
  cover: '#3d5a7a',
  high: '#4e7a5e',
  hazard: '#7a3d46',
  relay: '#b8862f',
  text: '#f2f5f8',
  muted: '#93a3b5',
  dim: '#5f7183',
  squad: '#3fd0c9',
  squadDark: '#1b6a67',
  cinder: '#ff5468',
  cinderDark: '#7a2430',
  gold: '#ffcf5c',
  goldDark: '#8a6a1f',
  move: '#2f8f8a',
  attack: '#c9433f',
  heal: '#5fbf7a',
  heat: '#ff8a3d',
  panel: '#141b26',
  panelEdge: '#2b3a4d',
  ink: '#0b0f16',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
export const MONO = 'ui-monospace, "Cascadia Mono", Consolas, monospace';

/** The save slot's key and format tag. */
export const SAVE_KEY = 'gridbreak.save.v1';
export const SAVE_FORMAT = 'gridbreak.save/1';

/** A battle is called after this many rounds with no winner: the squad withdraws. */
export const ROUND_LIMIT = 24;

/** Tactics vocabulary shared by the rules and the renderer. */
export const SIDE_SQUAD = 'squad';
export const SIDE_CINDER = 'cinder';
