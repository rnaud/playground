// Props: trees, bushes, reeds, rocks, chests, candles, pickups, HUD icons. Hand-authored grids for the small
// things; trees are grown procedurally but only out of pixel-art moves (lobes, hard bands, strands, outline).
import { P } from '../palette.js?v=8';
import { Bmp, grid, ellipse, hash, line } from '../pix.js?v=8';

const k = P.ink;

// 3/4 depth for small props (Zelda): the bottom rows of every column are the darkest shade, so the object
// sits on the ground instead of floating as an outlined blob.
function grounded(b, shade, rows = 3) {
  const o = b.clone();
  for (let x = 0; x < b.w; x++) {
    let yb = -1; for (let y = b.h - 1; y >= 0; y--) if (b.on(x, y) && b.hex(x, y) !== P.ink) { yb = y; break; }
    for (let j = 0; j < rows && yb - j >= 0; j++) if (b.on(x, yb - j) && b.hex(x, yb - j) !== P.ink) o.set(x, yb - j, shade);
  }
  return o;
}

// ---------- trees ----------
// Willow: round crown of lobes shaded in 4 hard bands from the top-left, willow strands hanging off the
// bottom edge, vertical strand grooves in the lower crown, a flared trunk. 32 x 44, base at the bottom.
function tree(seed, ramp, opts = {}) {
  // exactly 2x2 tiles (32x32), as in Zelda GBC: a round crown filling the top 3/4, a short trunk with roots
  const W = 32, H = 32, b = new Bmp(W, H), r = (i) => hash(seed, i, 77);
  // full: a tree inside the forest (another tree stands south of it) shows no trunk; lower clumps fill the
  // block so its crown meets the crown below edge to edge
  const lobes = [[16, 12, 14.5, 10.5], [7, 15, 6.5, 6], [25, 15, 6.5, 6], [16, 6, 9, 5.5]];
  if (opts.full) lobes.push([8, 25, 7.5, 7], [24, 25, 7.5, 7], [16, 27, 8.5, 5.5]);
  const CY = opts.full ? H : 25;
  if (!opts.full) for (let y = 18; y < H - 1; y++) {
    const flare = y > H - 5 ? (y - (H - 5)) : 0, x0 = 12 - flare, x1 = 19 + flare;
    for (let x = x0; x <= x1; x++) b.set(x, y, x === x0 ? P.bark[3] : x >= x1 - 1 ? P.bark[1] : P.bark[2]);
  }
  if (!opts.full) { for (let x = 11; x < 21; x++) b.set(x, 24, P.bark[0]); b.set(15, 27, P.bark[0]); b.set(15, 28, P.bark[0]); }   // crown shadow, knot
  for (let y = 0; y < CY; y++) for (let x = 0; x < W; x++) {
    if (!lobes.some(([cx, cy, rx, ry]) => { const nx = (x + 0.5 - cx) / rx, ny = (y + 0.5 - cy) / ry; return nx * nx + ny * ny <= 1; })) continue;
    if (x < 1 || x > W - 2 || y < 1 || y > H - 2) continue;        // keep a pixel for the outline
    // flat GBC shading: 3 colours (light / base / shade) in big clean shapes, light from the top-left
    const lx = (x - 10) / 18, ly = (y - 4) / (opts.full ? 26 : 20), d = Math.hypot(lx, ly);
    let c = d < 0.42 ? ramp[3] : d < 0.85 ? ramp[2] : ramp[1];
    if (opts.strands && y > 12 && x % 4 === (seed & 3) && c !== ramp[3]) c = ramp[1];
    b.set(x, y, c);
  }
  if (opts.strands && !opts.full) {   // hanging willow strands below the crown edge, kept inside the 2x2 block
    for (let x = 2; x < W - 2; x++) {
      let y = 24; while (y > 0 && !b.on(x, y)) y--;
      if (y < 10 || x % 2 !== (seed & 1) || (x >= 11 && x <= 20)) continue;
      const side = Math.abs(x - W / 2) / (W / 2), len = Math.min(29 - y, 2 + Math.floor(hash(x, 5, seed) * 3 + side * 5));
      for (let j = 1; j <= len; j++) b.set(x, y + j, j === len ? ramp[2] : ramp[1]);
    }
  }
  // black linework between the clumps (Zelda draws a tree as outlined clumps, not a gradient):
  // a pixel is ink where the lobe that owns it changes below or to the right
  const owner = (x, y) => { let o = -1; lobes.forEach(([cx, cy, rx, ry], i) => { const nx = (x + 0.5 - cx) / rx, ny = (y + 0.5 - cy) / ry; if (nx * nx + ny * ny <= 1) o = i; }); return o; };
  for (let y = 0; y < CY; y++) for (let x = 0; x < W; x++) {
    const o = owner(x, y); if (!b.on(x, y)) continue; if (o < 0) continue;
    const ob = owner(x, y + 1), or = owner(x + 1, y);
    if ((ob >= 0 && ob !== o && o > ob) || (or >= 0 && or !== o && o > or) || (owner(x - 1, y) >= 0 && owner(x - 1, y) !== o && o > owner(x - 1, y))) b.set(x, y, P.ink);
  }
  // leaf highlights: a few 2-pixel clusters in the lit band
  for (let i = 0; i < 9; i++) {
    const x = 6 + Math.floor(r(10 + i) * 12), y = 3 + Math.floor(r(30 + i) * 9);
    if (b.hex(x, y) === ramp[3] || b.hex(x, y) === ramp[2]) { b.set(x, y, opts.hi || P.egg); if (opts.hi) b.set(x + 1, y, opts.hi); }
  }
  return b.outline();
}
const WILLOW = [P.olive[0], P.olive[1], P.olive[2], P.olive[3]];
const AUTUMN = [P.orange[0], P.orange[1], P.orange[2], P.orange[3]];
export const TREES = {
  willow: [0, 1, 2].map(s => tree(11 + s, WILLOW, { strands: true, hi: P.olive[4] })),
  autumn: [0, 1].map(s => tree(40 + s, AUTUMN, { hi: P.orange[4] })),
};
export const TREES_FULL = {
  willow: [0, 1, 2].map(s => tree(11 + s, WILLOW, { strands: true, hi: P.olive[4], full: true })),
  autumn: [0, 1].map(s => tree(40 + s, AUTUMN, { hi: P.orange[4], full: true })),
};
export const CANOPY = { willow: P.olive[0], autumn: P.orange[0] };   // the dark between touching crowns

// ---------- small flora ----------
const BUSH_K = { k, 1: P.leaf[0], 2: P.leaf[1], 3: P.leaf[2], 4: P.leaf[3] };
export const BUSH = grounded(grid([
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
], BUSH_K), P.leaf[0]);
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
export const SHRUB = BUSH.recolor({ [P.leaf[0]]: P.orange[1], [P.leaf[1]]: P.orange[2], [P.leaf[2]]: P.orange[3], [P.leaf[3]]: P.orange[4] });

// reeds / cattails: tall cuttable grass, 16x22, overlapping action (heads lag the stems). Two tints: gold
// (cattails) and russet bracken, both straight from the overworld concept.
function reeds(sway, ramp, heads) {
  const b = new Bmp(16, 16);   // one tile, like Zelda's cuttable grass
  const later = [];
  const stems = [[1, 8, 0], [3, 11, 1], [5, 9, 0], [6, 13, 1], [8, 10, 0], [10, 12, 1], [11, 8, 0], [13, 11, 1], [14, 7, 0]];
  for (const [x, h, head] of stems) {
    const top = 16 - h;
    for (let y = 15; y >= top; y--) {
      const t = (y - top) / h, dx = t < 0.3 ? sway : 0;
      b.set(x + dx, y, t > 0.75 ? ramp[0] : t > 0.4 ? ramp[1] : t > 0.15 ? ramp[2] : ramp[3]);
    }
    if (head && heads) later.push([x, top]); else b.set(x + sway, top - 1, ramp[3]);
  }
  for (const [x, top] of later) { const hx = x + sway * 2 - (sway < 0 ? 1 : 0); b.rect(hx - 1, top, 3, 4, P.bark[1]); b.rect(hx, top, 2, 3, P.bark[2]); b.set(hx, top, P.bark[4]); b.set(hx, top + 1, P.bark[3]); b.set(hx, top - 1, ramp[3]); }
  return b.outline();
}
const GOLD_R = [P.olive[1], P.olive[2], P.olive[3], P.olive[4]], RUST_R = [P.orange[0], P.orange[1], P.orange[2], P.orange[3]];
export const REEDS = [reeds(0, GOLD_R, 1), reeds(1, GOLD_R, 1), reeds(0, GOLD_R, 1), reeds(-1, GOLD_R, 1)];
export const BRACKEN = [reeds(0, RUST_R, 0), reeds(1, RUST_R, 0), reeds(0, RUST_R, 0), reeds(-1, RUST_R, 0)];
export const REED_STUB = grid(['................', '................', '................', '................', '................', '................', '................', '................', '................', '................', '................', '................', '..k..k.k..k..k..', '.k3kk3k3kk3kk3k.', '.k2kk2k2kk2kk2k.', '................'], { k, 2: P.grass[3], 3: P.grass[5] });

export const MUSHROOMS = grid([
  '................', '................', '................', '................', '................', '................',
  '..........kkk...', '.........k32ek..', '..kkk....k222k..', '.k3e2k....kfk...', '.k222k....kfk...', '..kfk.....kfk...',
  '..kfk...kkkfk...', '...k...k3ekk....', '.......kkfk.....', '........k.......',
], { k, 2: P.bark[3], 3: P.bark[4], e: P.egg, f: P.cream[1] });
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
const ROCK_K = { k, 1: P.stone[0], 2: P.stone[1], 3: P.stone[2], 4: P.stone[3], m: P.moss[2], M: P.moss[3] };
export const ROCK = grounded(grid([
  '................', '................', '................',
  '.....kkkkkk.....', '...kkMmm3332k...', '..kMMm33433322k.', '..km3334333222k.', '.k33334332222 1k'.replace(' ', '1'),
  '.k3333322222211k', '.k2333222222111k', '.k2222222211111k', '..k22222211111k.', '..k11122111111k.', '...kk11111111k..',
  '.....kkkkkkkk...', '................',
], ROCK_K), P.stone[0]);
export const BOULDER_CRACKED = ROCK.recolor((h, x, y) => {
  const crack = [[7, 5], [7, 6], [8, 7], [8, 8], [7, 9], [9, 8], [10, 9], [6, 10], [10, 10], [11, 11]];
  return crack.some(([cx, cy]) => cx === x && cy === y) ? k : null;
});
export const PEBBLES = grid(['................', '................', '................', '................', '................', '................', '................', '................', '................', '................',
  '..........kk....', '...kk....k32k...', '..k32k...k22k...', '..k21k....kk....', '...kk...........', '................'], ROCK_K);

// ---------- dungeon props ----------
export const POT = grounded(grid([
  '................', '................', '.....kkkkkk.....', '....k122221k....', '.....k2112k.....', '....k333222k....',
  '...k34432222k...', '...k3432222 1k..'.replace(' ', '1'), '...k3322221 1k..'.replace(' ', '1'), '...k3222221 1k..'.replace(' ', '1'), '...k2222211 1k..'.replace(' ', '1'),
  '....k2221111k...', '.....kk1111k....', '.......kkkk.....', '................', '................',
], { k, 1: P.bark[0], 2: P.bark[1], 3: P.bark[2], 4: P.bark[3] }), P.bark[0]);   // clay, not red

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
export const SPIKES_OLD = grid([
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
  // 3x2 tiles: a pillar on each outer tile, the arch and altar on the middle tile and a half
  const b = new Bmp(48, 32);
  const S = [P.stone[0], P.stone[1], P.stone[2], P.stone[3]];
  for (const [x0, h] of [[2, 24], [38, 28]]) for (let y = 31 - h; y < 30; y++) for (let x = x0; x < x0 + 8; x++)
    b.set(x, y, x === x0 ? S[3] : x === x0 + 7 ? S[0] : (y % 6 === 0) ? P.ink : S[2]);
  ellipse(b, 24, 14, 15, 12, (x, y, nx, ny) => ny > 0.2 ? null : Math.hypot(nx, ny) > 0.74 ? (nx < 0 ? S[3] : S[1]) : null);
  b.rect(12, 10, 24, 20, P.brick[1]);
  ellipse(b, 24, 13, 11, 9, (x, y, nx, ny) => ny < 0.2 ? P.brick[1] : null);
  for (let i = 0; i < 3; i++) for (let x = 6 + i * 3; x < 42 - i * 3; x++) { b.set(x, 31 - i * 2, S[1]); b.set(x, 30 - i * 2, i === 2 ? S[3] : S[2]); }
  for (const [x, y] of [[2, 7], [3, 7], [4, 6], [5, 7], [6, 7], [38, 3], [39, 3], [40, 2], [41, 3], [43, 3]]) { b.set(x, y, P.moss[3]); b.set(x, y + 1, P.moss[2]); }
  b.rect(16, 22, 16, 3, S[2]); for (let x = 16; x < 32; x++) b.set(x, 22, S[3]);
  for (const [x, h] of [[18, 5], [23, 7], [28, 4]]) {
    b.rect(x, 22 - h, 2, h, P.egg); b.set(x + 1, 22 - h, P.cream[1]);
    for (let y = 22 - h; y < 22; y++) b.set(x + 1, y, P.cream[0]);
    if (lit) { const fl = (x + f) % 2; b.set(x, 22 - h - 1, P.flame[3]); b.set(x + fl, 22 - h - 2, P.flame[2]); b.set(x + 1 - fl, 22 - h - 3, P.flame[1]); }
    else b.set(x, 22 - h - 1, k);
  }
  if (lit) for (const [x, y] of [[15, 15], [33, 14], [24, 9]]) b.set(x, y, P.flame[2]);
  return b.outline();
}
export const SHRINE = { dark: shrine(false), lit: [shrine(true, 0), shrine(true, 1)] };

// Cave mouth into the Rootwarren: 3x2 tiles of mossy stone arch, the black mouth exactly one tile wide.
function cave() {
  const b = new Bmp(48, 32);
  ellipse(b, 24, 27, 23, 26, (x, y, nx, ny) => {
    if (y < 1 || x < 1 || x > 46) return null;
    const l = nx * 0.7 + ny * 0.7;
    return l < -0.5 ? P.stone[3] : l < 0.25 ? P.stone[2] : P.stone[1];
  });
  ellipse(b, 24, 32, 8, 18, (x, y, nx, ny) => Math.abs(nx) > 0.8 && ny < 0 ? P.stone[0] : k);
  for (let x = 0; x < 48; x++) for (let y = 0; y < 5; y++) if (b.on(x, y) && hash(x, y, 1) > 0.4) b.set(x, y, y < 3 ? P.moss[3] : P.moss[2]);
  for (const [x, l] of [[18, 5], [21, 3], [27, 6], [30, 4]]) for (let j = 0; j < l; j++) b.set(x + (j > 2 ? 1 : 0), 15 + j, P.bark[2]);
  return b.outline();
}
export const CAVE = cave();

// Tansy's burrow (3x2 tiles): a turf mound in flat GBC bands with a round wooden door on the middle tile,
// a stone step and a little round window. The start path begins at its door.
function burrow() {
  const b = new Bmp(48, 32), G = [P.moss[0], P.moss[1], P.moss[2], P.moss[3]];
  ellipse(b, 24, 30, 23, 28, (x, y, nx, ny) => {
    if (y < 2 || x < 1 || x > 46 || y > 30) return null;
    const l = nx * 0.6 + ny * 0.8;
    return l < -0.55 ? G[3] : l < 0.2 ? G[2] : G[1];
  });
  for (let x = 2; x < 46; x++) for (const y of [28, 29, 30]) if (b.on(x, y)) b.set(x, y, G[0]);   // dark bottom band (3/4 depth)
  for (const [x, y] of [[13, 8], [14, 8], [30, 6], [31, 6], [36, 12], [37, 12], [9, 15], [10, 15]]) if (b.on(x, y)) b.set(x, y, P.olive[4]);   // tuft highlights
  // door: a round-topped plank door with an ink frame, the middle tile exactly
  ellipse(b, 24, 22, 7, 8, (x, y, nx, ny) => y > 29 ? null : Math.hypot(nx, ny) > 0.82 ? P.ink : x % 3 === 0 ? P.bark[1] : nx < -0.3 ? P.bark[3] : P.bark[2]);
  for (let y = 22; y < 30; y++) { b.set(17, y, P.ink); b.set(31, y, P.ink); for (let x = 18; x < 31; x++) if (!b.on(x, y) || b.hex(x, y) === G[0] || b.hex(x, y) === G[1] || b.hex(x, y) === G[2]) b.set(x, y, x % 3 === 0 ? P.bark[1] : x < 21 ? P.bark[3] : P.bark[2]); }
  b.set(28, 24, P.gold[2]); b.set(28, 25, P.gold[1]);                                                   // knob
  for (let x = 16; x < 33; x++) { b.set(x, 30, P.stone[2]); b.set(x, 31, P.ink); } b.set(16, 30, P.ink); b.set(32, 30, P.ink);   // step
  ellipse(b, 38, 18, 3, 3, (x, y, nx, ny) => Math.hypot(nx, ny) > 0.7 ? P.ink : ny < 0 ? P.gold[3] : P.gold[2]);   // lit window
  return b.outline();
}
export const BURROW = burrow();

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



// ---------- set pieces after the overworld concept ----------
// hollow fallen log, mossy on top (32x16)
// a cut stump (Zelda's rows of stakes): ringed top face, bark sides, roots; grounded
export const STUMP = grounded(grid([
  '................', '................', '....kkkkkkkk....', '...k44444444k...', '..k4433333344k..', '..k4332222334k..',
  '..k4433333344k..', '..kk44444444kk..', '..k3kkkkkkkk3k..', '..k3323232332k..', '..k3323232332k..', '..k2323232322k..',
  '..k2222222222k..', '.k1k11111111k1k.', '.kk.kkkkkkkk.kk.', '................',
], { k, 1: P.bark[1], 2: P.bark[2], 3: P.bark[3], 4: P.bark[4] }), P.bark[1], 2);
export const LOG = (() => {
  const b = new Bmp(32, 16);
  for (let y = 4; y < 14; y++) for (let x = 3; x < 30; x++) b.set(x, y, y < 6 ? P.bark[3] : y < 11 ? (x % 6 === 0 ? P.bark[1] : P.bark[2]) : P.bark[1]);
  ellipse(b, 4, 9, 3, 5, (x, y, nx, ny) => Math.hypot(nx, ny) < 0.55 ? P.ink : P.bark[4]);          // hollow end
  ellipse(b, 29, 9, 2.5, 5, P.bark[3]);
  for (let x = 6; x < 28; x++) { if (hash(x, 1, 5) < 0.7) b.set(x, 4, P.moss[2]); if (hash(x, 2, 5) < 0.4) b.set(x, 3, P.moss[3]); if (hash(x, 3, 5) < 0.25) b.set(x, 5, P.moss[1]); }
  for (const [x, y] of [[14, 8], [15, 8], [22, 9]]) b.set(x, y, P.bark[0]);
  for (const [x, c] of [[10, P.bark[4]], [19, P.bark[4]], [25, P.orange[3]]]) { b.set(x, 2, c); b.set(x + 1, 2, c); b.set(x, 3, P.cream[1]); }
  return b.outline();
})();
// wooden fence: post + rails (16x16 tile, horizontal)
export const FENCE = grid([
  '................', '................', '..kk............', '.k43k...........', '.k32kkkkkkkkkkkk', '.k32k44444444444',
  '.k32k33333333333', '.k32kkkkkkkkkkkk', '.k32k...........', '.k32kkkkkkkkkkkk', '.k32k44444444444', '.k32k22222222222',
  '.k21kkkkkkkkkkkk', '.k21k...........', '..kk............', '................',
], { k, 2: P.bark[2], 3: P.bark[3], 4: P.bark[4], 1: P.bark[1] });
// wooden post standing in the pond
export const POST = grid(['..kkkk..', '.k4332k.', '.k3221k.', '.k3221k.', '.k3221k.', '.k3211k.', 'kw3211wk', 'kwwkkwwk', '.kkkkkk.'],
  { k, 1: P.bark[1], 2: P.bark[2], 3: P.bark[3], 4: P.bark[4], w: P.water[4] });
// mossy stone statue of a hooded figure (16x24)
export const STATUE = (() => {      // 1x2 tiles
  const b = new Bmp(16, 32), S = P.stone;
  ellipse(b, 8, 8, 4.5, 5, (x, y, nx, ny) => nx + ny < -0.4 ? S[4] : nx + ny < 0.4 ? S[3] : S[2]);
  for (let y = 12; y < 25; y++) { const w = 3 + (y - 12) * 0.32; for (let x = Math.round(8 - w); x <= Math.round(8 + w); x++) b.set(x, y, x < 7 ? S[3] : x > 10 ? S[1] : S[2]); }
  b.set(6, 8, k); b.set(10, 8, k);
  b.rect(1, 25, 14, 6, S[2]); for (let x = 1; x < 15; x++) { b.set(x, 25, S[4]); b.set(x, 30, S[1]); }
  for (const [x, y] of [[5, 4], [6, 3], [7, 3], [9, 14], [10, 15], [2, 25], [3, 25], [12, 25], [13, 26], [5, 19], [6, 20]]) b.set(x, y, P.moss[2 + (x % 2)]);
  return b.outline();
})();
export const PILLAR = (() => {      // 1x2 tiles: capital, banded shaft with black joints, base
  const b = new Bmp(16, 32), S = P.stone;
  b.rect(1, 1, 14, 30, S[2]);
  for (let y = 1; y < 31; y++) { b.set(1, y, S[3]); b.set(2, y, S[3]); b.set(13, y, S[1]); b.set(14, y, S[1]); }
  b.rect(1, 1, 14, 5, S[3]); for (let x = 1; x < 15; x++) { b.set(x, 1, S[4]); b.set(x, 6, k); b.set(x, 25, k); }
  for (let y = 12; y < 25; y += 6) for (let x = 2; x < 14; x++) b.set(x, y, k);
  b.rect(1, 26, 14, 5, S[1]);
  for (let x = 1; x < 15; x++) { if (hash(x, 7, 2) < 0.75) b.set(x, 1, P.moss[2]); if (hash(x, 8, 2) < 0.5) b.set(x, 2, P.moss[1]); }
  return b.outline();
})();
// dungeon: thick roots spilling from a corner down the wall and over the floor (48x48), and its mirror
function roots(seed) {
  const b = new Bmp(48, 48);
  const grow = (x, y, a, w, len, depth) => {
    for (let i = 0; i < len; i++) {
      for (let k = -w; k <= w; k++) {
        const px = Math.round(x - Math.sin(a) * k), py = Math.round(y + Math.cos(a) * k);
        b.set(px, py, k === -w ? P.bark[3] : k === w ? P.bark[0] : k < 0 ? P.bark[2] : P.bark[1]);
      }
      x += Math.cos(a); y += Math.sin(a); a += (hash(i, depth, seed) - 0.5) * 0.6;
      if (i === Math.floor(len * 0.6) && w > 0) w--;                       // taper
      if (depth < 3 && hash(i, depth + 7, seed) < 0.08 && i > 5) grow(x, y, a + (hash(i, depth + 9, seed) < 0.5 ? 0.8 : -0.8), Math.max(0, w - 1), len * 0.55, depth + 1);
    }
  };
  grow(3, 0, 1.1, 2, 46, 0); grow(12, 0, 1.5, 1, 28, 1); grow(0, 8, 0.6, 1, 34, 1);
  return b.outline();
}
export const ROOTS = (() => { const r = roots(5); return { tl: r, tr: r.flipX() }; })();

// floor spikes, after the concept: four steel cones per tile on a dark plate
export const SPIKES = (() => {
  const b = new Bmp(16, 16), S = P.stone;
  b.rect(1, 1, 14, 14, P.brick[1]);
  for (let i = 1; i < 15; i++) { b.set(i, 1, P.brick[2]); b.set(1, i, P.brick[2]); b.set(i, 14, P.brick[0]); b.set(14, i, P.brick[0]); }
  for (const [cx, cy] of [[4, 2], [10, 2], [4, 8], [10, 8]]) for (let y = 0; y < 6; y++) {
    const w = Math.floor(y / 2);
    for (let x = -w; x <= w + (y > 1 ? 1 : 0); x++) b.set(cx + x, cy + y, x < 0 ? S[4] : x === 0 ? S[3] : S[1]);
    if (y === 5) for (let x = -w - 1; x <= w + 2; x++) b.set(cx + x, cy + y, P.ink);
  }
  return b;
})();
export const MUSHROOM1 = grid(['..kkk..', '.k32ek.', 'k3e222k', '.kkfkk.', '..kfk..', '..kkk..'], { k, 2: P.bark[3], 3: P.bark[4], e: P.egg, f: P.cream[1] });
