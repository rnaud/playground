// Props: trees, bushes, reeds, rocks, chests, candles, pickups, HUD icons. Hand-authored grids for the small
// things; trees are grown procedurally but only out of pixel-art moves (lobes, hard bands, strands, outline).
import { P } from '../palette.js';
import { Bmp, grid, ellipse, hash, line } from '../pix.js';

const k = P.ink;

// ---------- trees ----------
// Willow: round crown of lobes shaded in 4 hard bands from the top-left, willow strands hanging off the
// bottom edge, vertical strand grooves in the lower crown, a flared trunk. 32 x 44, base at the bottom.
function tree(seed, ramp, opts = {}) {
  const W = 34, H = 42, b = new Bmp(W, H), r = (i) => hash(seed, i, 77);
  const lobes = [[17, 16, 15, 11], [7 + r(1) * 2, 20, 7, 6], [27 - r(2) * 2, 20, 7, 6], [17, 8 + r(3) * 2, 10, 6]];
  // trunk first (crown overlaps it)
  for (let y = 24; y < H; y++) {
    const flare = y > H - 5 ? (y - (H - 5)) : 0, x0 = 13 - flare, x1 = 20 + flare;
    for (let x = x0; x <= x1; x++) b.set(x, y, x === x0 ? P.bark[3] : x >= x1 - 1 ? P.bark[1] : (x + y * 3) % 7 === 0 ? P.bark[1] : P.bark[2]);
  }
  for (let x = 12; x < 22; x++) { b.set(x, 29, P.bark[0]); b.set(x, 30, x % 2 ? P.bark[0] : P.bark[1]); }          // crown shadow across the trunk
  b.set(16, 34, P.bark[0]); b.set(16, 35, P.bark[0]); b.set(17, 36, P.bark[1]);   // a knot
  const inCrown = (x, y) => lobes.some(([cx, cy, rx, ry]) => { const nx = (x + 0.5 - cx) / rx, ny = (y + 0.5 - cy) / ry; return nx * nx + ny * ny <= 1; });
  for (let y = 0; y < 30; y++) for (let x = 0; x < W; x++) {
    if (!inCrown(x, y)) continue;
    // light: distance to the crown's top-left shoulder, with band edges staggered by a 2-step hash
    const lx = (x - 10) / 18, ly = (y - 4) / 23, d = Math.hypot(lx, ly) + (hash(x >> 1, y >> 1, seed) - 0.5) * 0.12;
    let c = d < 0.36 ? ramp[3] : d < 0.62 ? ramp[2] : d < 0.92 ? ramp[1] : ramp[0];
    if (opts.strands && y > 14 && (x + (hash(x, 0, seed) * 3 | 0)) % 3 === 0 && c !== ramp[3]) c = ramp[Math.max(0, ramp.indexOf(c) - 1)];
    b.set(x, y, c);
  }
  if (opts.strands) {   // hanging willow strands below the crown edge
    for (let x = 3; x < W - 3; x++) {
      let y = 28; while (y > 0 && !b.on(x, y)) y--;
      if (y < 12 || x % 2 !== (seed & 1)) continue;
      const len = 3 + Math.floor(hash(x, 5, seed) * 7);
      for (let j = 1; j <= len; j++) b.set(x, y + j, j === len ? ramp[2] : ramp[1]);
    }
  }
  // leaf highlights: a few 2-pixel clusters in the lit band
  for (let i = 0; i < 9; i++) {
    const x = 6 + Math.floor(r(10 + i) * 14), y = 4 + Math.floor(r(30 + i) * 10);
    if (b.hex(x, y) === ramp[3] || b.hex(x, y) === ramp[2]) { b.set(x, y, opts.hi || P.egg); if (opts.hi) b.set(x + 1, y, opts.hi); }
  }
  return b.outline();
}
const WILLOW = [P.grass[2], P.grass[3], P.grass[4], P.grass[5]];
const AUTUMN = [P.russet[0], P.russet[1], P.russet[2], P.flame[2]];
export const TREES = {
  willow: [0, 1, 2].map(s => tree(11 + s, WILLOW, { strands: true, hi: P.leaf[3] })),
  autumn: [0, 1].map(s => tree(40 + s, AUTUMN, { hi: P.flame[3] })),
};

// ---------- small flora ----------
const BUSH_K = { k, 1: P.leaf[0], 2: P.leaf[1], 3: P.leaf[2], 4: P.leaf[3] };
export const BUSH = grid([
  '................',
  '.....kkkkk......',
  '...kk34433kk....',
  '..k3443332 3k...'.replace(' ', '3'),
  '.k34433332223k..',
  '.k3433232222 2k.'.replace(' ', '2'),
  'k343323222221 2k'.replace(' ', '1'),
  'k333222221221 1k'.replace(' ', '1'),
  'k32322222122111k',
  'k22222212211111k',
  '.k2221221111 1k.'.replace(' ', '1'),
  '.k1121111111 1k.'.replace(' ', '1'),
  '..kk1111111 1k..'.replace(' ', 'k'),
  '....kkkkkkkk....',
  '................',
  '................',
], BUSH_K);
export const BUSH_STUB = grid([
  '................', '................', '................', '................', '................',
  '................', '................', '................', '................',
  '.....k.k.k......',
  '....k1k2k1k.....',
  '...k12121211k...',
  '...kk111111kk...',
  '.....kkkkkk.....',
  '................', '................',
], BUSH_K);
// autumn shrub (solid decoration, not cuttable)
export const SHRUB = BUSH.recolor({ [P.leaf[0]]: P.russet[0], [P.leaf[1]]: P.russet[1], [P.leaf[2]]: P.russet[2], [P.leaf[3]]: P.flame[2] });

// reeds / cattails: cuttable tall grass, 3 sway frames (overlapping action: heads lag the stems)
function reeds(sway) {
  const b = new Bmp(16, 16);
  for (const [x, h, head] of [[2, 11, 1], [5, 14, 1], [7, 9, 0], [9, 13, 1], [12, 10, 0], [14, 12, 1]]) {
    const top = 16 - h;
    for (let y = 15; y >= top; y--) {
      const dx = y < top + 4 ? sway : 0;
      b.set(x + dx, y, y > 12 ? P.dirt[2] : P.dirt[3]);
      if (y === 15 || y === 14) b.set(x + 1, y, P.dirt[2]);
    }
    if (head) { const hx = x + sway * 2 - (sway < 0 ? 1 : 0); b.rect(hx, top, 2, 3, P.bark[2]); b.set(hx, top, P.bark[3]); b.set(hx + 1, top + 2, P.bark[1]); b.set(hx, top - 1, P.dirt[3]); }
    else b.set(x + sway, top - 1, P.dirt[4]);
  }
  return b.outline();
}
export const REEDS = [reeds(0), reeds(1), reeds(0), reeds(-1)];
export const REED_STUB = grid(['................', '................', '................', '................', '................', '................', '................', '................', '................', '................', '................', '................', '..k..k.k..k..k..', '.k3kk3k3kk3kk3k.', '.k2kk2k2kk2kk2k.', '................'], { k, 2: P.dirt[2], 3: P.dirt[3] });

export const MUSHROOMS = grid([
  '................', '................', '................', '................', '................', '................',
  '..........kkk...', '.........k32ek..', '..kkk....k222k..', '.k3e2k....kfk...', '.k222k....kfk...', '..kfk.....kfk...',
  '..kfk...kkkfk...', '...k...k3ekk....', '.......kkfk.....', '........k.......',
], { k, 2: P.red[2], 3: P.red[3], e: P.egg, f: P.cream[1] });
export const FLOWERS = grid([
  '................', '................', '................', '................', '................', '................',
  '................', '................', '................', '......e.........', '.....eye........', '......e....e....',
  '......2...eye...', '.....2.2...e....', '...........2....', '................',
], { e: P.egg, y: P.gold[2], 2: P.grass[2] });
export const LILY = grid([
  '................', '................', '................', '................',
  '.....kkkkk......', '...kk33433kk....', '..k3443333332k..', '..k343333..32k..', '..k333332..22k..', '...k3222222 1k..'.replace(' ', '1'),
  '....kk11111kk...', '......kkkkk.....', '................', '................', '................', '................',
], { k, 1: P.leaf[0], 2: P.leaf[1], 3: P.leaf[2], 4: P.leaf[3] });

// ---------- rocks ----------
const ROCK_K = { k, 1: P.stone[0], 2: P.stone[1], 3: P.stone[2], 4: P.stone[3], m: P.grass[3], M: P.grass[4] };
export const ROCK = grid([
  '................', '................', '................',
  '.....kkkkkk.....', '...kkMmm3332k...', '..kMMm33433322k.', '..km3334333222k.', '.k33334332222 1k'.replace(' ', '1'),
  '.k3333322222211k', '.k2333222222111k', '.k2222222211111k', '..k22222211111k.', '..k11122111111k.', '...kk11111111k..',
  '.....kkkkkkkk...', '................',
], ROCK_K);
export const BOULDER_CRACKED = ROCK.recolor((h, x, y) => {
  const crack = [[7, 5], [7, 6], [8, 7], [8, 8], [7, 9], [9, 8], [10, 9], [6, 10], [10, 10], [11, 11]];
  return crack.some(([cx, cy]) => cx === x && cy === y) ? k : null;
});
export const PEBBLES = grid(['................', '................', '................', '................', '................', '................', '................', '................', '................', '................',
  '..........kk....', '...kk....k32k...', '..k32k...k22k...', '..k21k....kk....', '...kk...........', '................'], ROCK_K);

// ---------- dungeon props ----------
export const POT = grid([
  '................', '................', '.....kkkkkk.....', '....k122221k....', '.....k2112k.....', '....k333222k....',
  '...k34432222k...', '...k3432222 1k..'.replace(' ', '1'), '...k3322221 1k..'.replace(' ', '1'), '...k3222221 1k..'.replace(' ', '1'), '...k2222211 1k..'.replace(' ', '1'),
  '....k2221111k...', '.....kk1111k....', '.......kkkk.....', '................', '................',
], { k, 1: P.russet[0], 2: P.russet[1], 3: P.russet[2], 4: P.russet[3] });

const CHEST_K = { k, 1: P.bark[0], 2: P.bark[1], 3: P.bark[2], 4: P.bark[3], y: P.gold[1], Y: P.gold[2], w: P.gold[3] };
export const CHEST = grid([
  '................', '................', '..kkkkkkkkkkkk..', '.k443333333332k.', '.k433333333322k.', '.kYYYYYwwYYYYyk.',
  '.k3333kwYk3322k.', '.kkkkkkYykkkkkk.', '.k444kkyykk322k.', '.k433333333322k.', '.k333333333222k.', '.kYwYYYYYYYYYyk.',
  '.k222222222211k.', '..kkkkkkkkkkkk..', '................', '................',
], CHEST_K);
export const CHEST_OPEN = grid([
  '................', '..kkkkkkkkkkkk..', '.k111111111111k.', '.k1kkkkkkkkkk1k.', '.kk1111111111kk.', '.k............k.'.replace(/\./g, '1').replace(/^1|1$/g, '.'),
  '.kkkkkkkkkkkkkk.', '.k444kkkkkk322k.', '.k433333333322k.', '.k433333333322k.', '.k333333333222k.', '.kYwYYYYYYYYYyk.',
  '.k222222222211k.', '..kkkkkkkkkkkk..', '................', '................',
], CHEST_K);

// candle stand: unlit / lit (two flicker frames). Lit candles light the dark dungeon rooms.
const CAN_K = { k, w: P.egg, W: P.cream[1], c: P.cream[0], i: P.stone[1], I: P.stone[2], 1: P.flame[0], 2: P.flame[1], 3: P.flame[2], 4: P.flame[3] };
const CANDLE_BODY = ['......kkkk......', '.....kwWWck.....', '.....kwWWck.....', '.....kwWcck.....', '.....kWWcck.....', '....kkkkkkkk....', '....kIIiiiik....', '.....kkIikk.....', '......kIik......', '......kIik......', '.....kIIiik.....', '....kkkkkkkk....'];
export const CANDLE = {
  unlit: grid(['................', '................', '................', '.......k........', '.......k........', ...CANDLE_BODY], CAN_K),
  lit: [
    grid(['.......k........', '......k2k.......', '......k32k......', '.....k3432k.....', '......k44k......', ...CANDLE_BODY], CAN_K),
    grid(['........k.......', '.......k2k......', '......k32k......', '......k342k.....', '......k44k......', ...CANDLE_BODY], CAN_K),
  ],
};

// spikes (floor hazard) and pressure plate
export const SPIKES = grid([
  '................', '..k.....k.......', '.kIk...kIk......', '.kIik..kIik.....', 'kkkkk.kkkkk.....', '................',
  '.....k.....k....', '....kIk...kIk...', '....kIik..kIik..', '...kkkkk.kkkkk..', '................', '..k.....k.......',
  '.kIk...kIk......', '.kIik..kIik.....', 'kkkkk.kkkkk.....', '................',
], { k, I: P.stone[3], i: P.stone[1] });

// ---------- pickups and HUD ----------
export const HEART = {
  full: grid(['.kk.kk.', 'k32k22k', 'k22222k', '.k222k.', '..k2k..', '...k...'], { k, 2: P.red[2], 3: P.red[3] }),
  half: grid(['.kk.kk.', 'k32k11k', 'k22111k', '.k211k.', '..k1k..', '...k...'], { k, 2: P.red[2], 3: P.red[3], 1: P.ink2 }),
  empty: grid(['.kk.kk.', 'k11k11k', 'k11111k', '.k111k.', '..k1k..', '...k...'], { k, 1: P.ink2 }),
};
export const HEART_PICKUP = grid(['.kk.kk.', 'k3e2k22k'.slice(0, 7), 'k32222k', 'k22221k', '.k221k.', '..k1k..', '...k...'], { k, 1: P.red[1], 2: P.red[2], 3: P.red[3], e: P.egg });
export const HEART_CONTAINER = grid([
  '..kkk..kkk..', '.k33ek2222k.', 'k3e2222222 1k'.replace(' ', ''), 'k322222222 1k'.replace(' ', ''), 'k22222222211k'.slice(0, 12),
  '.k22222221k.', '..k222221k..', '...k2221k...', '....k21k....', '.....kk.....',
], { k, 1: P.red[1], 2: P.red[2], 3: P.red[3], e: P.egg });
export const SEED = [
  grid(['..k..', '.k3k.', 'k342k', 'k322k', '.k2k.', '..k..'], { k, 2: P.gold[1], 3: P.gold[2], 4: P.gold[3] }),
  grid(['..k..', '.k3k.', 'k432k', 'k322k', '.k2k.', '..k..'], { k, 2: P.gold[1], 3: P.gold[2], 4: P.gold[3] }),
];
export const KEY = grid(['.kkk....', 'k343k...', 'k3k3kkkk', 'k343y3y3k'.slice(0, 8), '.kkk3k3k', '....k.k.'], { k, 3: P.gold[2], 4: P.gold[3], y: P.gold[1] });
export const BOSS_KEY = KEY.recolor({ [P.gold[2]]: P.violet[2], [P.gold[3]]: P.violet[3], [P.gold[1]]: P.violet[1] });
// The Wickstone: the relic the Matriarch stole. A glowing violet-gold gem.
export const WICKSTONE = grid([
  '.....kk.....', '....k44k....', '...k4433k...', '..k443332k..', '.k44333322k.', 'k4433332222k',
  'k3333322221k', '.k33222211k.', '..k322211k..', '...k2211k...', '....k21k....', '.....kk.....',
], { k, 1: P.violet[0], 2: P.violet[1], 3: P.violet[2], 4: P.violet[3] });

export const SIGN = grid([
  '................', '................', '..kkkkkkkkkkkk..', '.k443333333332k.', '.k4k333kk3k332k.', '.k3332kk33k322k.',
  '.k3k33333kk322k.', '.k333333333222k.', '..kkkkk22kkkkk..', '......k21k......', '......k21k......', '......k21k......',
  '.....kk21kk.....', '....k111111k....', '.....kkkkkk.....', '................',
], { k, 1: P.bark[0], 2: P.bark[1], 3: P.bark[2], 4: P.bark[3] });

// Wick shrine: the ruined candle shrine in the fen (32x32). Unlit until the Wickstone comes home.
function shrine(lit, f = 0) {
  const b = new Bmp(32, 32);
  const S = [P.stone[0], P.stone[1], P.stone[2], P.stone[3]];
  // two broken pillars + arch
  for (const [x0, h] of [[3, 22], [24, 26]]) for (let y = 32 - h; y < 30; y++) for (let x = x0; x < x0 + 5; x++)
    b.set(x, y, x === x0 ? S[3] : x === x0 + 4 ? S[0] : (y % 5 === 0) ? S[1] : S[2]);
  ellipse(b, 16, 13, 10, 9, (x, y, nx, ny) => ny > 0.2 ? null : Math.hypot(nx, ny) > 0.72 ? (nx < 0 ? S[3] : S[1]) : null);
  b.rect(8, 9, 16, 21, P.brick[1]);              // dark niche
  ellipse(b, 16, 12, 8, 7, (x, y, nx, ny) => ny < 0.2 ? P.brick[1] : null);
  // steps
  for (let i = 0; i < 3; i++) for (let x = 5 + i * 2; x < 27 - i * 2; x++) { b.set(x, 31 - i * 2, S[1]); b.set(x, 30 - i * 2, i === 2 ? S[3] : S[2]); }
  // moss on top of the pillars
  for (const [x, y] of [[3, 10], [4, 10], [5, 9], [6, 10], [24, 6], [25, 6], [26, 5], [27, 6], [28, 6]]) { b.set(x, y, P.grass[4]); b.set(x, y + 1, P.grass[3]); }
  // altar with three candles
  b.rect(11, 22, 10, 3, S[2]); for (let x = 11; x < 21; x++) b.set(x, 22, S[3]);
  for (const [x, h] of [[12, 5], [15, 7], [19, 4]]) {
    b.rect(x, 22 - h, 2, h, P.egg); b.set(x + 1, 22 - h, P.cream[1]);
    for (let y = 22 - h; y < 22; y++) b.set(x + 1, y, P.cream[0]);
    if (lit) { const fl = (x + f) % 2; b.set(x, 22 - h - 1, P.flame[3]); b.set(x + fl, 22 - h - 2, P.flame[2]); b.set(x + 1 - fl, 22 - h - 3, P.flame[1]); }
    else b.set(x, 22 - h - 1, k);
  }
  if (lit) for (const [x, y] of [[10, 14], [21, 13], [16, 8]]) b.set(x, y, P.flame[2]);
  return b.outline();
}
export const SHRINE = { dark: shrine(false), lit: [shrine(true, 0), shrine(true, 1)] };

// Cave mouth into the Rootwarren (32x24): mossy stone arch over black.
function cave() {
  const b = new Bmp(40, 28);
  ellipse(b, 20, 22, 20, 20, (x, y, nx, ny) => {
    const l = nx * 0.7 + ny * 0.7 + (hash(x >> 1, y >> 1, 9) - 0.5) * 0.2;
    return y < 3 && hash(x, y, 3) > 0.5 ? P.grass[4] : l < -0.55 ? P.stone[3] : l < 0 ? P.stone[2] : l < 0.5 ? P.stone[1] : P.stone[0];
  });
  ellipse(b, 20, 27, 9, 14, (x, y, nx, ny) => ny > -0.2 ? k : Math.abs(nx) > 0.75 ? P.stone[0] : k);
  for (let x = 0; x < 40; x++) for (let y = 0; y < 4; y++) if (b.on(x, y) && hash(x, y, 1) > 0.4) b.set(x, y, y < 2 ? P.grass[4] : P.grass[3]);
  // roots dangling over the mouth
  for (const [x, l] of [[14, 5], [17, 3], [24, 6], [27, 4]]) for (let j = 0; j < l; j++) b.set(x + (j > 2 ? 1 : 0), 13 + j, P.bark[2]);
  return b.outline();
}
export const CAVE = cave();

// ---------- particles ----------
export const PUFF = [3, 5, 6, 6].map((r, i) => {    // death puff: grows, then thins out by dither
  const b = new Bmp(16, 16);
  ellipse(b, 8, 8, r, r, (x, y, nx, ny, d) => {
    if (i === 3 && (x + y) % 2) return null;
    if (i === 2 && d < 0.35) return null;
    return nx + ny < -0.4 ? P.egg : P.stone[3];
  });
  return b;
});
export const SLASH_COLOR = P.egg;

// ---------- ground decals ----------
// Meadow patches: irregular blobs of lighter grass (union of a few pixel ellipses) with a lit tuft fringe,
// so the ground varies in organic clusters instead of tile-sized squares. Tree shadows: one flat dark tone.
function patch(seed) {
  const b = new Bmp(48, 28), r = i => hash(seed, i, 31);
  const blobs = [[24, 14, 14 + r(1) * 6, 7 + r(2) * 3], [12 + r(3) * 6, 15, 8, 5 + r(4) * 2], [34 + r(5) * 4, 13, 9, 5 + r(6) * 2]];
  for (const [cx, cy, rx, ry] of blobs) ellipse(b, cx, cy, rx, ry, P.grass[4]);
  // fringe: a 1 px lighter lip on top edges, tufts poking out of the outline
  const c = b.clone();
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) {
    if (!c.on(x, y)) continue;
    if (!c.on(x, y - 1)) { b.set(x, y, P.grass[5]); if (hash(x, y, seed) < 0.25) { b.set(x, y - 1, P.grass[4]); b.set(x, y - 2, P.grass[5]); } }
    else if (!c.on(x, y + 1)) b.set(x, y, P.grass[3]);
  }
  for (let i = 0; i < 4; i++) { const x = 8 + Math.floor(r(10 + i) * 30), y = 9 + Math.floor(r(20 + i) * 8); if (b.on(x, y)) for (const [dx, dy] of [[0, 2], [1, 1], [1, 2], [2, 0], [2, 1], [2, 2], [3, 1], [3, 2], [4, 2]]) b.set(x + dx, y + dy, dy === 2 ? P.grass[3] : P.grass[5]); }
  return b;
}
export const PATCHES = [0, 1, 2, 3].map(s => patch(70 + s));
export const TREE_SHADOW = (() => { const b = new Bmp(36, 12); ellipse(b, 18, 6, 17, 5.5, P.grass[2]); ellipse(b, 18, 6, 12, 3.5, P.grass[1]); return b; })();
