// Ground tiles, 16x16, drawn procedurally by pixel-art rules: flat base, deliberate stamped clusters on a
// regular lattice (the tidy rhythm of GBC grass), hard edges, no per-pixel noise. Palette after the concepts.
// Autotiling uses a 4-bit neighbour mask (N=1, E=2, S=4, W=8): bit set = neighbour is the "same" kind.
import { P } from './palette.js?v=11';
import { Bmp, hash, ellipse, bayer } from './pix.js?v=11';
import * as GB from './art/gbc.js?v=11';

export const T = {
  GRASS: 1, PATH: 2, WATER: 3, DIRT: 4, BRIDGE: 5, HIGH: 6, CLIFF: 7, RIM: 8, STAIRS: 9,
  FLOOR: 10, WALL: 11, WALLTOP: 12, PIT: 13, VOID: 14, DOORWAY: 15,
};
export const SOLID = new Set([T.WATER, T.WALL, T.WALLTOP, T.PIT, T.VOID, T.CLIFF, T.RIM]);

const TUFT = [[0, 2], [1, 1], [1, 2], [2, 0], [2, 1], [2, 2], [3, 1], [3, 2], [4, 2]];   // 5x3 blades
function tuft(b, x, y, base, blade, tip) {
  for (const [dx, dy] of TUFT) b.set(x + dx, y + dy, dy === 2 ? base : blade);
  b.set(x + 2, y, tip); b.set(x, y + 2, base);
}

// GBC-style grass: every tile carries two tufts on a fixed lattice (alternating by tile parity) so the field
// has rhythm; a few tiles add a flower cluster or a fallen orange leaf.
function grass(x0, y0, high) { return meadow(x0, y0, high ? P.grass[4] : P.grass[3], false); }   // (meadow is hoisted)

// Cobble path after the concept: separate rounded stone slabs on a dirt bed; the bed frays into grass at edges.
function path(m, x0, y0) {
  const b = grass(x0, y0);
  const L = m & 8 ? 0 : 2, R = m & 2 ? 16 : 14, U = m & 1 ? 0 : 2, D = m & 4 ? 16 : 14;
  for (let y = U; y < D; y++) for (let x = L; x < R; x++) b.set(x, y, P.dirt[2]);
  // fray: notch the bed corners so edges are not ruler-straight
  for (const [x, y] of [[L, U], [R - 1, U], [L, D - 1], [R - 1, D - 1]]) if (!(m & 15) || true) { if ((x === L && !(m & 8)) || (x === R - 1 && !(m & 2))) b.set(x, y, P.grass[3]); }
  const r = i => hash(x0, y0, 60 + i);
  for (let cy = 0; cy < 2; cy++) for (let cx = 0; cx < 2; cx++) {
    const i = cy * 2 + cx, rx = 2.6 + r(i) * 1.2, ry = 2.0 + r(i + 4) * 0.9;
    const sx = cx * 8 + 4 + (r(i + 8) - 0.5) * 2, sy = cy * 8 + 4 + (r(i + 12) - 0.5) * 2;
    ellipse(b, sx, sy, rx, ry, (x, y, nx, ny) => {
      if (x < L || x >= R || y < U || y >= D) return null;
      const l = nx * 0.7 + ny * 0.7;
      return l < -0.45 ? P.stone[4] : l < 0.35 ? P.stone[3] : P.stone[2];
    });
    // contact shadow under each stone
    for (let x = Math.ceil(sx - rx + 1); x < sx + rx - 1; x++) { const y = Math.round(sy + ry); if (x >= L && x < R && y < D && b.hex(x, y) === P.dirt[2]) b.set(x, y, P.dirt[1]); }
  }
  return b;
}

// ---- Blended ground -------------------------------------------------------------------------------------
// Grass, cobble path and bare dirt are not separate tiles with fixed edge pieces; they are one continuous
// world-space field. "Earth-ness" is interpolated between the centres of the 3x3 neighbourhood (so corners
// round off and diagonals connect), then pushed around by two octaves of value noise so the edge wanders.
// Inside: packed dirt with cobbles laid on a world lattice (stones cross tile seams). At the edge: a gravel
// band of 2 px pebbles thinning out into the grass, and a 1 px grass lip shading the earth below it.
function wnoise(x, y) {
  const o = (s, c) => {
    const gx = x / c, gy = y / c, x0 = Math.floor(gx), y0 = Math.floor(gy), fx = gx - x0, fy = gy - y0;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), n = (i, j) => hash(i, j, s);
    return (n(x0, y0) * (1 - sx) + n(x0 + 1, y0) * sx) * (1 - sy) + (n(x0, y0 + 1) * (1 - sx) + n(x0 + 1, y0 + 1) * sx) * sy;
  };
  return o(301, 14) * 0.6 + o(302, 6) * 0.4;
}
// bilinear field over tile centres; bits = 3x3 neighbourhood, bit (dy+1)*3+(dx+1); lx, ly local, may be -7..22
function field(bits, lx, ly) {
  lx = Math.max(-7.5, Math.min(22.5, lx)); ly = Math.max(-7.5, Math.min(22.5, ly));
  const u = (lx + 0.5 - 8) / 16, v = (ly + 0.5 - 8) / 16, i0 = Math.floor(u), j0 = Math.floor(v), fx = u - i0, fy = v - j0;
  const g = (i, j) => (bits >> ((j + 1) * 3 + (i + 1))) & 1;
  const f = (g(i0, j0) * (1 - fx) + g(i0 + 1, j0) * fx) * (1 - fy) + (g(i0, j0 + 1) * (1 - fx) + g(i0 + 1, j0 + 1) * fx) * fy;
  return f;
}
const EDGE = 0.5;
// Ground zones (Zelda): plain ground where you walk, a lawn of regular tufts, and flower beds; each is its own
// look, so a screen reads as areas instead of one even sprinkle. Every detail is a cluster, never a lone pixel.
// The fen floor (references/gen2/fen-a): never flat. Every world tile is unique, stamped from world-space
// hashes: tufts of blades in two greens with a lit tip, darker clumps, the odd clover, wildflower or fallen
// leaf. Stamps are whole clusters (no lone pixels) and stay inside the tile.
const BLADES = [
  [[1, 0], [0, 1], [2, 1], [0, 2], [1, 2], [2, 2]],                      // small V tuft 3x3
  [[1, 0], [3, 0], [0, 1], [1, 1], [3, 1], [4, 1], [1, 2], [2, 2], [3, 2]], // double tuft 5x3
  [[2, 0], [1, 1], [2, 1], [3, 1], [0, 2], [1, 2], [2, 2], [3, 2], [4, 2]], // fan 5x3
];
function stampTuft(b, x, y, kind, dark, mid, tip) {
  for (const [dx, dy] of BLADES[kind]) b.set(x + dx, y + dy, dy === 2 ? dark : mid);
  const top = BLADES[kind].filter(([, dy]) => dy === 0); for (const [dx] of top) b.set(x + dx, y, tip);
}
function stampLeaf(b, x, y, r) {   // a fallen leaf: 3x2 or 2x3, two tones with a dark vein end
  const O = P.orange, c1 = r < 0.4 ? O[3] : r < 0.75 ? O[2] : P.olive[4], c2 = r < 0.4 ? O[2] : r < 0.75 ? O[1] : P.olive[3];
  if (r * 10 % 1 < 0.5) { b.set(x, y, c1); b.set(x + 1, y, c1); b.set(x + 1, y + 1, c2); b.set(x + 2, y + 1, c2); }
  else { b.set(x, y, c1); b.set(x, y + 1, c1); b.set(x + 1, y + 1, c2); b.set(x + 1, y + 2, c2); }
}
function stampFlower(b, x, y, r) {
  const c = r < 0.5 ? P.egg : P.gold[3];
  b.set(x + 1, y, c); b.set(x, y + 1, c); b.set(x + 2, y + 1, c); b.set(x + 1, y + 2, c); b.set(x + 1, y + 1, r < 0.5 ? P.gold[2] : P.orange[2]);
}
function meadow(tx, ty, base, dense) {
  const b = new Bmp(16, 16), G = P.grass, h = i => hash(tx, ty, 500 + i);
  b.rect(0, 0, 16, 16, base);
  // 4 cells of 8x8, one stamp each on a jittered lattice; a second sparse layer of dark clumps
  for (let c = 0; c < 4; c++) {
    const cx = (c & 1) * 8, cy = (c >> 1) * 8, x = cx + Math.floor(h(c) * 3), y = cy + 1 + Math.floor(h(c + 4) * 4), k = h(c + 8);
    if (k < (dense ? 0.85 : 0.62)) stampTuft(b, x, y, Math.floor(h(c + 12) * 3), G[2], dense ? G[4] : G[4], G[5]);
    else if (k < 0.9) stampTuft(b, x, y, 0, G[1], G[2], G[3]);
  }
  const r = h(20);
  if (r < 0.16) stampLeaf(b, 3 + Math.floor(h(21) * 9), 3 + Math.floor(h(22) * 9), h(23));
  else if (r < 0.22) stampFlower(b, 3 + Math.floor(h(21) * 9), 3 + Math.floor(h(22) * 9), h(23));
  if (h(24) < 0.07) stampLeaf(b, 2 + Math.floor(h(25) * 11), 2 + Math.floor(h(26) * 11), h(27));
  return b;
}
function plain(x0, y0, tx = x0, ty = y0) { return meadow(tx, ty, P.grass[3], false); }
function lawn(tx, ty) {   // clover patch: darker, denser, with trefoils
  const b = meadow(tx, ty, P.grass[3], true), h = i => hash(tx, ty, 540 + i);   // same base, so patches have no tile edges
  for (let i = 0; i < 2; i++) { const x = 2 + Math.floor(h(i) * 11), y = 2 + Math.floor(h(i + 3) * 11); b.set(x, y, P.grass[4]); b.set(x + 1, y, P.grass[5]); b.set(x, y + 1, P.grass[4]); b.set(x + 1, y + 1, P.grass[2]); }
  return b;
}
function flowerbed(fl, tx = 0, ty = 0) {
  const b = meadow(tx, ty, P.grass[3], true), G = P.grass;
  for (const [x, y] of [[4, 4], [12, 11]]) {
    b.set(x - 1, y + 2, G[2]); b.set(x, y + 2, G[1]); b.set(x + 1, y + 2, G[2]); b.set(x, y + 3, G[1]);        // leaves
    const petals = fl ? [[-1, -1], [1, -1], [-1, 1], [1, 1]] : [[-1, 0], [1, 0], [0, -1], [0, 1]];             // 2-frame sway
    const pc = hash(tx, ty + x, 7) < 0.5 ? P.egg : P.gold[3];
    for (const [dx, dy] of petals) b.set(x + dx, y + dy, pc);
    b.set(x, y, P.orange[2]);
  }
  return b;
}
function zoneGround(z, x0, y0, fl, tx, ty) { return z === 1 ? lawn(tx, ty) : z === 2 ? flowerbed(fl, tx, ty) : plain(x0, y0, tx, ty); }

// A path tile: flat light earth (Zelda paths are plain), its edge fraying inside the tile toward grass neighbours.
function blended(x, y, eb, vx, vy) {
  const b = plain(vx, vy, x, y), wx0 = x * 16, wy0 = y * 16, D = P.dirt;
  const own = (lx, ly) => (eb >> ((Math.floor(ly / 16) + 1) * 3 + (Math.floor(lx / 16) + 1))) & 1;
  // distance (px) from a pixel to the nearest grass tile of the 3x3 neighbourhood, with convex corners rounded:
  // a continuous world-space field, so the edge never notches at a tile seam
  const g = (i, j) => !((eb >> ((j + 1) * 3 + (i + 1))) & 1);
  const dist = (lx, ly) => {
    const px = lx + 0.5, py = ly + 0.5, ti = Math.floor(lx / 16), tj = Math.floor(ly / 16);
    const rd = (i, j) => { const dx = Math.max(i * 16 - px, 0, px - (i * 16 + 16)), dy = Math.max(j * 16 - py, 0, py - (j * 16 + 16)); return Math.hypot(dx, dy); };
    let d = 99;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (g(i, j)) d = Math.min(d, rd(i, j));
    const R = 7;
    for (const [a, b] of [[[0, -1], [1, 0]], [[1, 0], [0, 1]], [[0, 1], [-1, 0]], [[-1, 0], [0, -1]]]) {
      if (!g(...a) || !g(...b) || ti !== 0 || tj !== 0) continue;
      const da = rd(...a), db = rd(...b);
      if (da < R && db < R) d = Math.min(d, R - Math.hypot(R - da, R - db));
    }
    return d;
  };
  const ev = (lx, ly) => own(lx, ly) ? dist(lx, ly) - (1.5 + wnoise(wx0 + lx, wy0 + ly) * 3.5) : -1;
  const M = new Uint8Array(18 * 18);   // earth mask with a 1 px margin, cleaned of lone pixels
  for (let ly = -1; ly < 17; ly++) for (let lx = -1; lx < 17; lx++) M[(ly + 1) * 18 + lx + 1] = ev(lx, ly) > 0 ? 1 : 0;
  const m = (lx, ly) => M[(ly + 1) * 18 + lx + 1];
  const C = M.slice();
  for (let ly = 0; ly < 16; ly++) for (let lx = 0; lx < 16; lx++) {
    const n = m(lx - 1, ly) + m(lx + 1, ly) + m(lx, ly - 1) + m(lx, ly + 1);
    C[(ly + 1) * 18 + lx + 1] = m(lx, ly) ? (n >= 2 ? 1 : 0) : (n >= 3 ? 1 : 0);
  }
  const e = (lx, ly) => lx < -1 || ly < -1 || lx > 16 || ly > 16 ? (ev(lx, ly) > 0 ? 1 : 0) : C[(ly + 1) * 18 + lx + 1];   // beyond the margin: the raw field (no seam)
  for (let ly = 0; ly < 16; ly++) for (let lx = 0; lx < 16; lx++) {
    if (!e(lx, ly)) continue;
    b.set(lx, ly, !e(lx, ly - 1) ? P.grass[1] : !e(lx, ly - 2) ? D[2] : D[3]);   // grass lip, one shade row, worn fill
  }
  // worn earth: lighter packed patches, pebbles and fallen leaves on the path, grass blades poking in at the edge
  const hh = i => hash(x, y, 600 + i);
  for (let i = 0; i < 3; i++) {
    const px = 2 + Math.floor(hh(i) * 11), py = 2 + Math.floor(hh(i + 3) * 11);
    if (![[0, 0], [1, 0], [0, 1], [1, 1], [2, 0], [2, 1]].every(([dx, dy]) => e(px + dx, py + dy) && e(px + dx, py + dy - 2))) continue;
    const r = hh(i + 6);
    if (r < 0.35) { b.set(px, py, D[4]); b.set(px + 1, py, D[4]); b.set(px + 2, py, D[4]); b.set(px + 1, py + 1, D[4]); }
    else if (r < 0.65) { b.set(px, py, P.stone[3]); b.set(px + 1, py, P.stone[2]); b.set(px, py + 1, D[1]); b.set(px + 1, py + 1, D[1]); }
    else stampLeaf(b, px, py, hh(i + 9));
  }
  for (let lx = 1; lx < 15; lx++) for (let ly = 1; ly < 15; ly++) {
    if (!e(lx, ly) || e(lx - 1, ly) && e(lx + 1, ly) && e(lx, ly - 1)) continue;   // only at the edge
    if (hash(wx0 + lx, wy0 + ly, 620) > 0.12) continue;
    b.set(lx, ly, P.grass[2]); b.set(lx, ly - 1, P.grass[4]);                      // a blade leaning in
  }
  return b;
}

function dirt(x0, y0) {
  const b = new Bmp(16, 16); b.rect(0, 0, 16, 16, P.dirt[2]);
  const r = i => hash(x0, y0, 80 + i);
  for (let i = 0; i < 2; i++) { const x = Math.floor(r(i) * 13), y = Math.floor(r(i + 5) * 13); b.set(x, y, P.dirt[3]); b.set(x + 1, y, P.dirt[3]); b.set(x + 1, y + 1, P.dirt[1]); }
  return b;
}

// Water: dark teal body, slow ripples on a world lattice that drift with the frame, glints; banks where land
// meets water (an earth face on the north side, which 3/4 view shows; a lip and a foam line elsewhere).
function water(m, x0, y0, f) {
  const b = new Bmp(16, 16), W = P.water;
  b.rect(0, 0, 16, 16, W[2]);
  const wx = x0 * 16, wy = y0 * 16;
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
  }
  for (let y = 0; y < 16; y++) {
    const row = (wy + y);
    if (row % 5 !== 0) continue;
    for (let x = 0; x < 16; x++) {
      const cell = Math.floor((wx + x + f * ((row / 6) % 2 ? 1 : -1) + 64) / 10), ph = (wx + x + f * ((row / 6) % 2 ? 1 : -1) + 64) % 10;
      if (hash(cell, row, 3) < 0.55 && ph < 4) b.set(x, y, ph === 0 || ph === 3 ? W[3] : W[4]);
      else if (hash(cell, row, 4) < 0.25 && ph < 6) b.set(x, y + 1, W[1]);   // darker troughs under the ripples
    }
  }
  if (hash(x0, y0, f + 20) < 0.08) { const gx = 4 + ((x0 * 5 + f * 3) % 8), gy = 4 + ((y0 * 3 + f) % 8); b.set(gx, gy, W[5]); b.set(gx + 1, gy, W[4]); }
  // shores (Zelda): a north bank shows its earth face and casts a dark shadow line on the water; the other
  // shores are a solid light shallow band, never a dashed foam line; outer corners are rounded off.
  const land = P.grass[3];
  const N = !(m & 1), E = !(m & 2), S = !(m & 4), Wd = !(m & 8);
  if (E) for (let y = 0; y < 16; y++) { b.set(15, y, W[4]); b.set(14, y, W[3]); }
  if (Wd) for (let y = 0; y < 16; y++) { b.set(0, y, W[4]); b.set(1, y, W[3]); }
  if (S) for (let x = 0; x < 16; x++) { b.set(x, 15, W[4]); b.set(x, 14, W[3]); }
  if (N) for (let x = 0; x < 16; x++) { b.set(x, 0, P.grass[2]); b.set(x, 1, P.dirt[2]); b.set(x, 2, P.dirt[1]); b.set(x, 3, P.ink); b.set(x, 4, W[0]); if (b.hex(x, 5) === W[4]) b.set(x, 5, W[3]); }
  const corner = (cx, cy, sx, sy) => {   // round a land/land corner with a 3 px radius
    for (const [dx, dy] of [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [0, 2]]) b.set(cx + dx * sx, cy + dy * sy, land);
    for (const [dx, dy] of [[3, 0], [2, 1], [1, 2], [0, 3]]) b.set(cx + dx * sx, cy + dy * sy, P.ink);
  };
  if (S && Wd) corner(0, 15, 1, -1);
  if (S && E) corner(15, 15, -1, -1);
  if (N && Wd) for (let y = 0; y < 5; y++) { b.set(0, y, y < 1 ? P.grass[2] : P.dirt[1]); b.set(1, y, y < 1 ? P.grass[2] : P.dirt[1]); }
  if (N && E) for (let y = 0; y < 5; y++) { b.set(15, y, y < 1 ? P.grass[2] : P.dirt[1]); b.set(14, y, y < 1 ? P.grass[2] : P.dirt[1]); }
  return b;
}

function bridge() {
  const b = new Bmp(16, 16);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++)
    b.set(x, y, y % 4 === 3 ? P.bark[0] : y % 4 === 0 ? P.bark[4] : (x + y * 5) % 11 === 0 ? P.bark[1] : P.bark[3]);
  for (let y = 0; y < 16; y++) { b.set(0, y, P.bark[1]); b.set(15, y, P.bark[1]); }
  for (const y of [1, 9]) { b.set(3, y, P.bark[0]); b.set(12, y, P.bark[0]); }
  return b;
}

// --- elevation ---
// Cliff face (the front of a plateau, seen in 3/4 view), two tiles tall. Zelda draws it as stacked rock
// slabs: horizontal strata of offset blocks, each block lit on its top row and shaded on its bottom row, with
// ink cracks between blocks. The upper tile is lighter than the lower one (light falls from above), the top
// has a grass overhang, the foot a contact shadow, and open ends get a rounded, outlined cap.
function cliff(m, cx, top) {
  const b = new Bmp(16, 16), S = P.stone;
  const openW = !(m & 8), openE = !(m & 2);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const gy = (top ? 0 : 16) + y, wx = cx * 16 + x;
    if (gy < 3) continue;
    const st = Math.floor((gy - 3) / 5), v = (gy - 3) % 5, off = Math.floor(hash(st, 7, 41) * 16), q = (wx + off) % 16, u = q < 6 ? q : q - 6;   // blocks of 6 and 10 px: irregular, yet they tile with the 128 px cache period
    const hiC = gy < 16 ? S[3] : S[2], midC = gy < 16 ? S[2] : S[1], loC = gy < 16 ? S[1] : S[0];   // obstacles stay mid-dark
    let c = v === 0 ? hiC : v === 4 ? S[0] : v === 3 ? loC : midC;
    if (u === 0 && v < 4) c = P.ink;                       // the crack between two blocks
    if (u === 1 && v > 0 && v < 3) c = hiC;               // lit left edge of a block
    const bw = q < 6 ? 6 : 10, edge = u === 1 || u === bw - 1;
    if (edge && v === 0) c = P.ink;                       // rounded shoulders: each block reads as a boulder,
    if (edge && v === 3) c = S[0];                        // not a brick
    b.set(x, y, c);
  }
  if (top) for (let x = 0; x < 16; x++) { b.set(x, 0, P.grass[3]); b.set(x, 1, P.grass[2]); b.set(x, 2, P.ink); if ((x + cx * 3) % 6 === 0) { b.set(x, 3, P.grass[2]); b.set(x, 4, P.ink); } }
  else for (let x = 0; x < 16; x++) { b.set(x, 14, S[0]); b.set(x, 15, P.ink); }
  const cap = (x0, dir) => {   // rounded end cap: ink outline, a lit edge, clipped corners
    for (let y = 0; y < 16; y++) { b.set(x0, y, P.ink); if (b.hex(x0 + dir, y) !== P.ink) b.set(x0 + dir, y, dir > 0 ? S[3] : S[0]); }
    if (top) { b.clear(x0, 0); b.clear(x0, 1); b.clear(x0 + dir, 0); b.clear(x0, 2); b.set(x0 + dir, 1, P.ink); b.set(x0 + 2 * dir, 0, P.ink); }
    else { b.clear(x0, 15); b.set(x0 + dir, 15, P.ink); }
  };
  if (openW) cap(0, 1);
  if (openE) cap(15, -1);
  // whatever is left transparent shows the ground under it
  const g = grass(cx * 13, 5), out = new Bmp(16, 16);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) out.set(x, y, b.on(x, y) ? b.hex(x, y) : g.hex(x, y));
  return out;
}
// Plateau top edge on the W / E / N sides: a lit grass lip and a narrow rock side face.
function rim(m, x0, y0) {
  const b = grass(x0, y0, true), S = P.stone;
  if (!(m & 8)) for (let y = 0; y < 16; y++) { b.set(0, y, P.ink); b.set(1, y, S[1]); b.set(2, y, S[2]); b.set(3, y, P.grass[5]); }
  if (!(m & 2)) for (let y = 0; y < 16; y++) { b.set(15, y, P.ink); b.set(14, y, S[0]); b.set(13, y, S[1]); b.set(12, y, P.grass[2]); }
  if (!(m & 1)) for (let x = 0; x < 16; x++) { b.set(x, 0, P.ink); b.set(x, 1, P.grass[5]); }
  return b;
}
function stairs(top) {
  const b = new Bmp(16, 16), S = P.stone;
  b.rect(0, 0, 16, 16, S[1]);
  for (let s = 0; s < 4; s++) { const y = s * 4; for (let x = 2; x < 14; x++) { b.set(x, y, S[4]); b.set(x, y + 1, S[3]); b.set(x, y + 2, S[3]); b.set(x, y + 3, S[1]); } }
  for (let y = 0; y < 16; y++) { b.set(0, y, P.ink); b.set(1, y, S[0]); b.set(14, y, S[0]); b.set(15, y, P.ink); }
  if (top) for (let x = 2; x < 14; x++) b.set(x, 0, P.grass[3]);
  return b;
}

// --- dungeon, after references/gen/dungeon.png ---
// floor: one big brown flagstone per tile with grout, mottled clusters, the odd sprig or pebble
// smooth value noise that tiles every 128 px (for organic floor mottle)
function vnoise(x, y) {
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const n = (i, j) => hash(((i % 14) + 14) % 14, ((j % 18) + 18) % 18, 91);
  return (n(x0, y0) * (1 - sx) + n(x0 + 1, y0) * sx) * (1 - sy) + (n(x0, y0 + 1) * (1 - sx) + n(x0 + 1, y0 + 1) * sx) * sy;
}
function floor(tx, ty) {
  // LA DX floor: one regular tile everywhere, a lit frame and a raised square stud in the middle; no noise
  const b = new Bmp(16, 16), D = P.floor;
  b.rect(0, 0, 16, 16, D[3]);
  for (let i = 0; i < 16; i++) { b.set(i, 0, D[4]); b.set(0, i, D[4]); b.set(i, 15, D[2]); b.set(15, i, D[2]); }
  b.rect(4, 4, 8, 8, D[2]); b.rect(5, 5, 6, 6, D[3]);
  for (let i = 5; i < 11; i++) { b.set(i, 5, D[4]); b.set(5, i, D[4]); }
  b.set(1, 1, D[4]); b.set(14, 14, D[1]);
  return b;
}
// north wall face: warm stone bricks, lit top edges, mortar, moss tufts, contact shadow with the floor
function wall(x0, y0) {
  const b = new Bmp(16, 16), B = P.brick, r = i => hash(x0, y0, 140 + i);
  b.rect(0, 0, 16, 16, B[3]);
  for (let row = 0; row < 4; row++) {
    const y = row * 4, off = row % 2 ? 4 : 0;
    for (let x = 0; x < 16; x++) { b.set(x, y + 3, P.ink); if (b.hex(x, y) !== P.ink) b.set(x, y, B[5]); }
    for (let x = off; x < 16; x += 8) for (let j = 0; j < 4; j++) b.set(x, y + j, P.ink);
    if (r(row) < 0.35) { const x = (off + 2 + Math.floor(r(row + 9) * 4)) % 16; b.set(x, y + 1, B[5]); b.set(x + 1, y + 1, B[4]); }
    if (r(row + 20) < 0.25) { const x = (off + 1 + Math.floor(r(row + 30) * 5)) % 16; b.set(x, y + 2, B[2]); b.set(x + 1, y + 2, B[2]); }
  }
  for (let x = 0; x < 16; x++) { b.set(x, 15, B[0]); b.set(x, 14, B[1]); }
  return b;
}
// Side and bottom walls in 3/4 view (Zelda): a flat wall top (mid brick with seams) and, facing the room, the
// wall's inner face: a lit face on the west wall, a shaded one on the east wall, bricks with black mortar and
// an ink lip where top meets face. The south wall shows only its top with a lit lip (its face looks away).
function walltop(m, x0, y0) {
  const b = new Bmp(16, 16), B = P.brick;
  b.rect(0, 0, 16, 16, B[3]);
  for (let y = 0; y < 16; y += 8) for (let x = 0; x < 16; x++) b.set(x, y, B[2]);          // seams on the wall top
  for (let y = 0; y < 16; y++) b.set((y < 8 ? 4 : 12), y, B[2]);
  const face = (xa, xb, lit) => {
    for (let y = 0; y < 16; y++) for (let x = xa; x <= xb; x++) b.set(x, y, y % 4 === 3 ? P.ink : lit ? B[5] : (x === xb ? B[3] : B[4]));
    for (let y = 0; y < 16; y += 4) b.set(((y >> 2) % 2 ? xa + 3 : xa + 1), y + 1, P.ink);
  };
  if (!(m & 2)) { face(8, 15, true); for (let y = 0; y < 16; y++) b.set(7, y, P.ink); }      // west wall, facing east
  if (!(m & 8)) { face(0, 7, false); for (let y = 0; y < 16; y++) b.set(8, y, P.ink); }      // east wall, facing west
  if (!(m & 1)) for (let x = 0; x < 16; x++) { b.set(x, 0, P.ink); b.set(x, 1, B[5]); b.set(x, 2, B[5]); b.set(x, 3, B[4]); }   // south wall's lip
  return b;
}
function pit(m) {
  const b = new Bmp(16, 16); b.rect(0, 0, 16, 16, P.ink);
  if (!(m & 1)) for (let x = 0; x < 16; x++) { b.set(x, 0, P.floor[0]); b.set(x, 1, P.brick[2]); b.set(x, 2, P.brick[1]); b.set(x, 3, x % 2 ? P.brick[1] : P.ink); }
  return b;
}
function doorway() { const b = new Bmp(16, 16); b.rect(0, 0, 16, 16, P.ink); return b; }

const cache = new Map();
// Returns a canvas (browser) or Bmp (node) for tile `t` at map cell (x, y); m = neighbour mask; f = anim frame.
export function tileBmp(t, m, x, y, f = 0, extra = 0, nb = null) {
  const v = Math.floor(hash(x, y, 1) * 8);
  const blend = nb && (nb.e & 16) && (t === T.PATH || t === T.DIRT);
  const zoned = nb && !blend && t === T.GRASS;
  const key = blend ? `B:${x}:${y}:${nb.e}` : zoned ? `Z:${nb.z}:${x}:${y}:${nb.z === 2 ? nb.fl : 0}` : t === T.WATER ? `${t}:${m}:${x & 7}:${y & 7}:${f}` : t === T.GRASS || t === T.HIGH ? `${t}:${v}:${(x + y) & 1}` : t === T.CLIFF ? `${t}:${m}:${x & 7}:${extra}` : t === T.FLOOR ? `${t}:${x & 7}:${y & 7}` : `${t}:${m}:${v}:${extra}`;
  let c = cache.get(key);
  if (!c) {
    const vx = v * 13 + ((x + y) & 1), vy = v * 7 + 3;
    const b = blend ? blended(x, y, nb.e, vx, vy) : zoned ? zoneGround(nb.z, vx, vy, nb.fl, x, y) : t === T.GRASS ? grass(vx, vy) : t === T.HIGH ? grass(vx, vy, true) : t === T.PATH ? path(m, vx, vy)
      : t === T.WATER ? water(m, x & 7, y & 7, f) : t === T.DIRT ? dirt(vx, vy) : t === T.BRIDGE ? bridge()
      : t === T.CLIFF ? cliff(m, x & 7, extra) : t === T.RIM ? rim(m, vx, vy) : t === T.STAIRS ? stairs(extra)
      : t === T.FLOOR ? floor(x & 7, y & 7) : t === T.WALL ? wall(vx, vy) : t === T.WALLTOP ? walltop(m, vx, vy) : t === T.PIT ? pit(m) : doorway();
    c = typeof document !== 'undefined' ? b.toCanvas() : b;
    cache.set(key, c);
  }
  return c;
}

// for tools/sheet.mjs
export function sampleTiles() {
  const out = [];
  for (const [t, m, e] of [[T.GRASS, 0], [T.GRASS, 0], [T.HIGH, 0], [T.PATH, 15], [T.PATH, 5], [T.WATER, 15], [T.WATER, 14], [T.WATER, 4], [T.CLIFF, 10, 1], [T.CLIFF, 10, 0], [T.CLIFF, 2, 1], [T.RIM, 7], [T.STAIRS, 0, 1], [T.BRIDGE, 0], [T.FLOOR, 0], [T.WALL, 0], [T.WALLTOP, 15], [T.WALLTOP, 13], [T.PIT, 14]])
    out.push(tileBmp(t, m, out.length * 3, out.length * 5, 0, e));
  return out;
}

// ---- GBC overworld (js/art/gbc.js): cached by what actually changes the pixels ----
const gcache = new Map();
const toC = b => typeof document !== 'undefined' ? b.toCanvas() : b;
const NB8 = ['n', 'e', 's', 'w', 'ne', 'nw', 'se', 'sw'];
// kind: 's' sand, 'g' grass, 'f' flowers, 'w' water, 'c' cliff; nb: 8 neighbour flags (same class)
export function gbcTile(kind, tx, ty, nb, f = 0, top = 0) {
  const m = nb ? NB8.reduce((a, k, i) => a | (nb[k] ? 1 << i : 0), 0) : 0;
  const key = kind === 's' ? `s:${hash(tx, ty, 1) < 0.35 ? ((tx + ty) & 1) * 2 + (tx & 1) + 1 : 0}`
    : kind === 'g' ? `g:${m}:${(tx + ty) & 1}` : kind === 'f' ? `f:${m}:${(tx + ty) & 1}:${f}` : kind === 'w' ? `w:${m & 15}:${f}` : `c:${tx % 7}:${top}`;
  let c = gcache.get(key);
  if (!c) {
    const b = kind === 's' ? GB.sand(tx, ty) : kind === 'g' ? GB.grass(tx, ty, nb) : kind === 'f' ? GB.flowers(tx, ty, nb, f) : kind === 'w' ? GB.water(tx, ty, f, nb) : GB.cliff(tx, top);
    c = toC(b); gcache.set(key, c);
  }
  return c;
}
