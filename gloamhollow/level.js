// @ts-check
// Gloamhollow — the level as data: one collision grid (8 px tiles) and the places things stand, all derived from it
// so picture and collision agree.
import { parseGrid } from './engine/pixelcore.js';

export const TILE_PX = 8, COLS = 380, ROWS = 38;

/** ground segments: [first col, last col, first solid row] (-1 = a pit) */
const SEG = [
  [0, 40, 30], [41, 45, -1], [46, 70, 30], [71, 90, 27], [91, 96, -1], [97, 120, 29], [121, 150, 31],
  [151, 185, 24], [186, 191, -1], [192, 215, 26], [216, 221, -1], [222, 250, 28], [251, 275, 27], [276, 295, -1], [296, 331, 27], [332, 379, 21],
];
/** one-way ledges: [first col, last col, row] */
const LEDGES = [[104, 112, 25], [129, 137, 27]];
/** ladders: [col, top row, bottom row] */
const LADDERS = [[150, 24, 30], [331, 21, 26]];

/** @param {number} col */
export function groundRow(col) {
  for (const [a, b, g] of SEG) if (col >= a && col <= b) return g;
  return -1;
}
/** the floor's top edge (world px) under a column; NaN over a pit @param {number} col */
export const floorY = (col) => { const g = groundRow(col); return g < 0 ? NaN : g * TILE_PX; };

export function makeLevel() {
  const rows = [];
  for (let y = 0; y < ROWS; y++) {
    let s = '';
    for (let x = 0; x < COLS; x++) {
      const g = groundRow(x);
      let c = g >= 0 && y >= g ? '#' : '.';
      for (const [a, b, r] of LEDGES) if (y === r && x >= a && x <= b && c === '.') c = '-';
      for (const [lc, t, b] of LADDERS) if (x === lc && y >= t && y <= b && c === '.') c = 'H';
      s += c;
    }
    rows.push(s);
  }
  const at = (/** @type {number} */ col) => ({ x: col * TILE_PX + 4, y: floorY(col) });
  return {
    rows, grid: parseGrid(rows), worldW: COLS * TILE_PX, worldH: ROWS * TILE_PX,
    spawn: at(6),
    lanterns: [24, 100, 160, 228, 302].map(at),
    beacon: at(366),
    /** a floating deck over the wide chasm: its two stops (deck top-left) */
    deck: { path: [[276 * TILE_PX + 2, 27 * TILE_PX], [296 * TILE_PX - 34, 27 * TILE_PX]], w: 32, h: 5 },
    /** where gloamlings come out of the dark: place + how many */
    rifts: [[62, 1], [82, 2], [114, 2], [134, 2], [146, 2], [174, 3], [204, 2], [240, 3], [262, 2], [314, 3], [326, 2], [348, 3], [358, 2]].map(([c, n]) => ({ ...at(c), n })),
    ledges: LEDGES.map(([a, b, r]) => ({ x: a * TILE_PX, y: r * TILE_PX, w: (b - a + 1) * TILE_PX, floor: floorY(a) })),
    ladders: LADDERS.map(([c, t, b]) => ({ x: c * TILE_PX, y: t * TILE_PX, h: (b - t + 1) * TILE_PX })),
    segs: SEG,
  };
}

/** the autopilot's route (?demo=1): x targets; gaps and low walls are jumped by the pilot itself. `at` = where the
 * step lies along the level (a respawn drops the steps behind the checkpoint). @param {any} deck */
export const makeRoute = (deck) => [
  { wait: 0.8, at: 0 }, { to: 190 }, { wait: 0.5, at: 190 }, { to: 560 }, { to: 800 }, { wait: 0.4, at: 800 }, { to: 1180 },
  { climb: 'up', x: 1204 }, { to: 1280 }, { wait: 0.5, at: 1280 }, { to: 1830 }, { wait: 0.4, at: 1830 }, { to: 2196 },
  { ride: deck, until: 1, at: 2300 }, { to: 2420 }, { wait: 0.5, at: 2420 }, { to: 2630 }, { climb: 'up', x: 2652 }, { to: 2924 }, { wait: 3, at: 2924 },
];
