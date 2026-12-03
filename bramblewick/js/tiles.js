// Ground tiles, 16x16, drawn procedurally but by pixel-art rules: flat base, a few deliberate stamped clusters
// (tufts, pebbles, cracks, flagstones), hard edges, no per-pixel noise. Earthy desaturated ramps only, so the
// saturated sprites on top pop. Autotiled edges use a 4-bit neighbour mask (N=1, E=2, S=4, W=8).
import { P } from './palette.js';
import { Bmp, hash, ellipse } from './pix.js';

export const T = {
  GRASS: 1, PATH: 2, WATER: 3, DIRT: 4, BRIDGE: 5,
  FLOOR: 10, WALL: 11, WALLTOP: 12, PIT: 13, VOID: 14, DOORWAY: 15,
};
export const SOLID = new Set([T.WATER, T.WALL, T.WALLTOP, T.PIT, T.VOID]);

const TUFT = [[0, 2], [1, 1], [1, 2], [2, 0], [2, 1], [2, 2], [3, 1], [3, 2], [4, 2]];   // a 5x3 grass tuft
const TUFT_SMALL = [[0, 1], [1, 0], [1, 1], [2, 1]];

function grass(v, x0, y0) {
  const b = new Bmp(16, 16), r = i => hash(x0, y0, i);
  // two-tone ground: big soft patches decided per 2x2-tile block, so they read as clusters, not noise
  const patch = false;
  b.rect(0, 0, 16, 16, P.grass[3]);
  const n = 1 + Math.floor(r(1) * 3);
  for (let i = 0; i < n; i++) {
    const tx = Math.floor(r(10 + i) * 11), ty = 2 + Math.floor(r(20 + i) * 11), small = r(30 + i) < 0.5;
    for (const [dx, dy] of small ? TUFT_SMALL : TUFT) b.set(tx + dx, ty + dy, dy === (small ? 1 : 2) ? P.grass[2] : patch ? P.grass[5] : P.grass[4]);
  }
  if (r(40) < 0.18) {   // fallen leaf: a 2px russet cluster with a shade pixel
    const lx = 2 + Math.floor(r(41) * 12), ly = 2 + Math.floor(r(42) * 12);
    b.set(lx, ly, P.russet[2]); b.set(lx + 1, ly, P.russet[2]); b.set(lx + 1, ly + 1, P.russet[1]);
  }
  return b;
}

function path(m, x0, y0) {
  // stone flagstones on a dirt bed; the bed blends into the grass at open edges
  const b = grass(0, x0, y0);
  const inset = (bit, side) => (m & bit) ? 0 : side;
  const L = inset(8, 2), R = 16 - inset(2, 2), U = inset(1, 2), D = 16 - inset(4, 2);
  for (let y = U; y < D; y++) for (let x = L; x < R; x++) b.set(x, y, P.dirt[2]);
  // 2-3 flagstones, staggered by the tile hash
  const r = i => hash(x0, y0, 60 + i), off = Math.floor(r(0) * 4);
  const stones = [[1 + off % 3, 1, 7, 6], [9, 1 + off % 2, 6, 6], [2, 8 + off % 2, 6, 6], [9 - off % 2, 9, 6, 5]];
  for (const [sx, sy, w, h] of stones) {
    if (r(sx * 3 + sy) < 0.12) continue;
    for (let y = sy; y < sy + h; y++) for (let x = sx; x < sx + w; x++) {
      const corner = (x === sx || x === sx + w - 1) && (y === sy || y === sy + h - 1);
      if (corner || x < L || x >= R || y < U || y >= D) continue;
      b.set(x, y, y === sy + h - 1 || x === sx + w - 1 ? P.stone[1] : (x === sx || y === sy) ? P.stone[3] : P.stone[2]);
    }
  }
  return b;
}

function dirt(x0, y0) {
  const b = new Bmp(16, 16); b.rect(0, 0, 16, 16, P.dirt[2]);
  const r = i => hash(x0, y0, 80 + i);
  for (let i = 0; i < 2; i++) { const x = Math.floor(r(i) * 13), y = Math.floor(r(i + 5) * 13); b.set(x, y, P.dirt[3]); b.set(x + 1, y, P.dirt[3]); b.set(x + 1, y + 1, P.dirt[1]); }
  return b;
}

// Water: deep in the middle, a dark earth bank with a foam line where the north neighbour is land (we see
// the bank face in 3/4 view), a 1 px foam edge on the other land sides. Shimmer dashes drift with the frame.
function water(m, x0, y0, f) {
  const b = new Bmp(16, 16), deep = m === 15;
  b.rect(0, 0, 16, 16, P.water[1]);
  if (deep) for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (hash((x0 * 16 + x) >> 3, (y0 * 16 + y) >> 3, 7) < 0.4) b.set(x, y, P.water[0]);
  const r = i => hash(x0, y0, 90 + i);
  for (let i = 0; i < 2; i++) {
    const y = 3 + Math.floor(r(i) * 10), x = ((Math.floor(r(i + 4) * 16) + f * (i ? 1 : -1)) % 16 + 16) % 16, len = 3 + (i * 2);
    for (let j = 0; j < len; j++) b.set((x + j) % 16, y, j === 0 || j === len - 1 ? P.water[2] : P.water[3]);
  }
  if (!(m & 1)) { // bank on top
    for (let x = 0; x < 16; x++) { b.set(x, 0, P.grass[2]); b.set(x, 1, P.dirt[1]); b.set(x, 2, P.dirt[0]); b.set(x, 3, (x + f) % 4 === 0 ? P.water[3] : P.water[4]); }
  }
  const foam = (x, y) => b.set(x, y, P.water[4]);
  if (!(m & 4)) for (let x = 0; x < 16; x++) if ((x + f) % 3) foam(x, 15);
  if (!(m & 8)) for (let y = m & 1 ? 0 : 4; y < 16; y++) if ((y + f) % 3) foam(0, y);
  if (!(m & 2)) for (let y = m & 1 ? 0 : 4; y < 16; y++) if ((y + f) % 3) foam(15, y);
  return b;
}

function bridge(x0, y0) {
  const b = new Bmp(16, 16);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const plank = x % 4 === 3 ? P.bark[0] : y % 8 === 0 && (x >> 2) % 2 === (y >> 3) % 2 ? P.bark[1] : x % 4 === 0 ? P.bark[3] : P.bark[2];
    b.set(x, y, plank);
  }
  return b;
}

// --- dungeon ---
function floor(x0, y0) {
  const b = new Bmp(16, 16), r = i => hash(x0, y0, 120 + i);
  b.rect(0, 0, 16, 16, P.dirt[1]);
  for (let i = 0; i < 16; i++) { b.set(i, 15, P.dirt[0]); b.set(15, i, P.dirt[0]); b.set(i, 0, r(9) < 0.5 ? P.dirt[2] : P.dirt[1]); }
  if (r(0) < 0.35) { const x = 2 + Math.floor(r(1) * 10), y = 2 + Math.floor(r(2) * 10); b.set(x, y, P.dirt[0]); b.set(x + 1, y + 1, P.dirt[0]); b.set(x + 2, y + 1, P.dirt[0]); b.set(x + 2, y + 2, P.dirt[0]); }
  if (r(3) < 0.25) { const x = 2 + Math.floor(r(4) * 10), y = 3 + Math.floor(r(5) * 10); for (const [dx, dy] of TUFT_SMALL) b.set(x + dx, y + dy, dy ? P.grass[1] : P.grass[2]); }
  if (r(6) < 0.3) { const x = 2 + Math.floor(r(7) * 11), y = 2 + Math.floor(r(8) * 11); b.set(x, y, P.stone[1]); b.set(x + 1, y, P.stone[2]); b.set(x + 1, y + 1, P.stone[0]); }
  return b;
}
// brick face (the north wall we see head-on): courses of bricks, lit top edge, mortar, roots
function wall(x0, y0) {
  const b = new Bmp(16, 16), r = i => hash(x0, y0, 140 + i);
  b.rect(0, 0, 16, 16, P.brick[2]);
  for (let row = 0; row < 4; row++) {
    const y = row * 4, off = row % 2 ? 4 : 0;
    for (let x = 0; x < 16; x++) b.set(x, y + 3, P.brick[1]);
    for (let x = off; x < 16; x += 8) for (let j = 0; j < 3; j++) b.set(x, y + j, P.brick[1]);
    for (let x = 0; x < 16; x++) if (b.hex(x, y) !== P.brick[1]) b.set(x, y, P.brick[3]);
    if (r(row) < 0.3) { const x = (off + 1 + Math.floor(r(row + 9) * 5)) % 16; b.set(x, y + 1, P.brick[4]); b.set(x + 1, y + 1, P.brick[3]); }
  }
  for (let x = 0; x < 16; x++) b.set(x, 15, P.brick[0]);     // contact shadow with the floor
  if (r(20) < 0.4) {   // a root crawling down the bricks
    let x = 3 + Math.floor(r(21) * 10);
    for (let y = 0; y < 13; y++) { b.set(x, y, P.bark[2]); b.set(x + 1, y, P.bark[1]); if (r(30 + y) < 0.3) x += r(50 + y) < 0.5 ? -1 : 1; }
  }
  if (r(22) < 0.3) for (const [dx, dy] of TUFT) b.set(2 + dx + Math.floor(r(23) * 8), 12 + dy - 2, dy === 2 ? P.grass[1] : P.grass[2]);
  return b;
}
// wall top (side and back walls seen from above): dark slab with a lit inner lip
function walltop(m, x0, y0) {
  const b = new Bmp(16, 16), r = i => hash(x0, y0, 160 + i);
  b.rect(0, 0, 16, 16, P.brick[1]);
  for (let y = 0; y < 16; y += 8) for (let x = 0; x < 16; x++) b.set(x, y, P.brick[0]);
  for (let y = 0; y < 16; y++) b.set(((y >> 3) % 2) * 8, y, P.brick[0]);
  if (r(0) < 0.5) { const x = 2 + Math.floor(r(1) * 10), y = 2 + Math.floor(r(2) * 4); b.set(x, y, P.brick[2]); b.set(x + 1, y, P.brick[2]); }
  // lip toward walkable neighbours (mask bit = neighbour is ALSO wall)
  if (!(m & 2)) for (let y = 0; y < 16; y++) { b.set(15, y, P.brick[3]); b.set(14, y, P.brick[2]); }
  if (!(m & 8)) for (let y = 0; y < 16; y++) { b.set(0, y, P.brick[3]); b.set(1, y, P.brick[2]); }
  if (!(m & 1)) for (let x = 0; x < 16; x++) { b.set(x, 0, P.brick[3]); b.set(x, 1, P.brick[2]); }
  if (!(m & 4)) for (let x = 0; x < 16; x++) { b.set(x, 15, P.brick[4]); b.set(x, 14, P.brick[3]); }
  return b;
}
function pit(m) {
  const b = new Bmp(16, 16); b.rect(0, 0, 16, 16, P.ink);
  if (!(m & 1)) for (let x = 0; x < 16; x++) { b.set(x, 0, P.dirt[0]); b.set(x, 1, P.brick[1]); b.set(x, 2, x % 2 ? P.brick[1] : P.ink); }
  return b;
}
function doorway() {
  const b = new Bmp(16, 16); b.rect(0, 0, 16, 16, P.ink);
  return b;
}

const cache = new Map();
// Returns a canvas (browser) or Bmp (node) for tile `t` at map cell (x, y); m = neighbour mask; f = anim frame.
export function tileBmp(t, m, x, y, f = 0) {
  const v = Math.floor(hash(x, y, 1) * 8);
  const key = t === T.WATER ? `${t}:${m}:${x & 3}:${y & 3}:${f}` : `${t}:${m}:${v}`;
  let c = cache.get(key);
  if (!c) {
    const vx = t === T.WATER ? x & 3 : v * 13 + 1, vy = t === T.WATER ? y & 3 : v * 7 + 3;
    const b = t === T.GRASS ? grass(v, vx, vy) : t === T.PATH ? path(m, vx, vy) : t === T.WATER ? water(m, vx, vy, f)
      : t === T.DIRT ? dirt(vx, vy) : t === T.BRIDGE ? bridge(vx, vy) : t === T.FLOOR ? floor(vx, vy)
      : t === T.WALL ? wall(vx, vy) : t === T.WALLTOP ? walltop(m, vx, vy) : t === T.PIT ? pit(m) : doorway();
    c = typeof document !== 'undefined' ? b.toCanvas() : b;
    cache.set(key, c);
  }
  return c;
}

// for tools/sheet.mjs
export function sampleTiles() {
  const out = [];
  for (const [t, m] of [[T.GRASS, 0], [T.GRASS, 0], [T.PATH, 15], [T.PATH, 5], [T.WATER, 15], [T.WATER, 14], [T.WATER, 4], [T.DIRT, 0], [T.BRIDGE, 0], [T.FLOOR, 0], [T.WALL, 0], [T.WALLTOP, 15], [T.WALLTOP, 13], [T.PIT, 14]])
    out.push(tileBmp(t, m, out.length * 3, out.length * 5));
  return out;
}
