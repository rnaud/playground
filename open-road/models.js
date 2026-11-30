'use strict';
// Open Road's models. Cars, a few props and the walkers come from ../shared/sim.js; this file adds the buildings of
// each biome, landmarks, plants and their seasonal looks, snow caps, more vehicles, paint and crash damage, and bakes
// any of them into a sprite stack.
const OR_SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'];
const orShade = (c, r, g = r, b = r) => (Math.min(255, (c >> 16 & 255) * r) << 16) | (Math.min(255, (c >> 8 & 255) * g) << 8) | Math.min(255, (c & 255) * b);
const orTint = (fn, r, g, b) => (x, y, z) => { const c = fn(x, y, z); return c == null ? c : orShade(c, r, g, b); };
// Snow lies on whatever has nothing above it: roofs, branches, the tops of rocks.
const orSnowcap = fn => (x, y, z) => { const c = fn(x, y, z); return c != null && z > 1 && fn(x, y, z + 1) == null && noise3(x, y, z) > 0.1 ? 0xf2f6fa : c; };
// What each kind of thing looks like in spring, summer, autumn and winter. Anything not listed looks the same all year.
const OR_LOOKS = {};
const orLookName = (kind, season) => (OR_LOOKS[kind] || [])[season] || kind;

// ---------- plants ----------
// A tree: a trunk `th` tall, then a crown shaped like an egg (rr wide, rz tall, centred at cz). `L` is three leaf
// colours plus an optional fourth for fruit or blossom, or null for bare winter branches with a little snow.
const orTree = (W, th, tr, bark, cz, rr, rz, L) => (x, y, z) => {
  const c = (W - 1) / 2, d = Math.hypot(x - c, y - c), n = noise3(x, y, z), tc = typeof bark === 'function' ? bark(x, y, z) : n > 0.5 ? bark : orShade(bark, 0.85);
  if (z < th) return d < tr ? tc : null;
  // the crown is a clump of rounded masses, not one egg: a big one in the middle and five more round it, high and low by turns
  const ux = (x - c) / rr, uy = (y - c) / rr, uz = (z - cz) / rz; let r = Math.hypot(ux, uy, uz - 0.14) / 0.78;
  for (let i = 0; i < 5; i++) { const a = i * 1.2566 + rr, q = Math.hypot(ux - Math.cos(a) * 0.5, uy - Math.sin(a) * 0.5, uz - (i & 1 ? 0.26 : -0.2)) / 0.54; if (q < r) r = q; }
  if (!L) return d < tr * 0.75 && z < cz + 1 ? tc : r < 0.92 && n > 0.84 ? (noise3(y, x, z) > 0.55 ? 0xf2f6fa : tc) : null;
  if (r > 1) return null;
  const u = (z - cz) / rz * 0.6 + (noise3(x >> 1, y >> 1, z >> 1) - 0.5) * 0.6 + (n - 0.5) * 0.3;                    // light on top of the crown, shade underneath, in clusters of leaves
  return L[3] && n > 0.93 ? L[3] : u > 0.22 ? L[2] : u > -0.25 ? L[1] : L[0];
};
// Things come in sizes. A model that is a formula can be drawn again at another size, at full detail; OR_SCALERS holds
// those (name -> size -> model function). Anything else is resampled voxel for voxel (orModelS, below).
const OR_SCALERS = {};
const orSpecies = (name, W, H, th, tr, bark, cz, rr, rz, looks) => { looks.forEach((L, i) => { def(name + i, W, W, H, orTree(W, th, tr, bark, cz, rr, rz, L)); OR_SCALERS[name + i] = k => orTree(Math.round(W * k), th * k, tr * k, bark, cz * k, rr * k, rz * k, L); }); OR_LOOKS[name] = [0, 1, 2, 3].map(i => name + i); };
orSpecies('oak', 18, 22, 10, 1.6, 0x6b4a2a, 14.5, 7.6, 6.9, [[0x4fa860, 0x7ed07a, 0xc4f0a0], [0x2f8a56, 0x56b86a, 0x9ade84], [0xc4502a, 0xf08a3a, 0xffd060], null]);
orSpecies('elder', 44, 46, 16, 4.6, 0x6a4a3a, 30, 20.5, 13, [[0x3f9a6a, 0x6cc88a, 0xbff0b0, 0xfff0a0], [0x2a7a5a, 0x4aa874, 0x8fdc9a, 0xfff0a0], [0xc8642a, 0xf0a040, 0xffe080, 0xfff0a0], null]);   // an ancient tree the size of a hill
orSpecies('blossom', 18, 20, 9, 1.5, 0x5a3a34, 13.5, 7.4, 6, [[0xe890b4, 0xf8b8d0, 0xffe4ee], [0xe07aa6, 0xf4a6c6, 0xffd6e6], [0xd88a5a, 0xf0b47a, 0xffdca8], null]);
orSpecies('wisteria', 18, 22, 10, 1.5, 0x5a4a44, 14.5, 7.4, 6.6, [[0x8a6ad8, 0xab8eec, 0xd8c4fa], [0x7a5ac8, 0x9c7ee0, 0xc8b0f4], [0x9a6aa8, 0xc490c0, 0xe8c0d8], null]);
orSpecies('birch', 14, 22, 9, 1.1, (x, y, z) => (x + z * 3) % 5 === 0 ? 0x2a2a2a : 0xe8e4d8, 14.5, 5, 6.5, [[0x8fd06a, 0xa6dc7c, 0xc4ea96], [0x5faa48, 0x77bd58, 0x93cf6e], [0xe0b020, 0xf0c83a, 0xf8dc6a], null]);
orSpecies('poplar', 10, 30, 5, 1.1, 0x6b5a3a, 17, 3.3, 12, [[0x4f9a48, 0x62ad54, 0x7cc463], [0x2f6d3a, 0x3a8245, 0x4c9a52], [0xc89a20, 0xe0b430, 0xf0cc50], null]);
orSpecies('apple', 16, 16, 6, 1.4, 0x6b4a2a, 10, 6.5, 5, [[0x5fae4e, 0x7cc463, 0xffffff, 0xf5b7d0], [0x3a8a3c, 0x4a9f48, 0x62b558, 0xd8363e], [0xa8842f, 0xc8a038, 0xe0b848, 0xd8363e], null]);
def('yucca', 14, 14, 18, orTree(14, 11, 1.2, 0x8a7a52, 14, 4.5, 3.4, [0x6a8a4a, 0x7c9c58, 0x9ab06a])); OR_SCALERS.yucca = k => orTree(Math.round(14 * k), 11 * k, 1.2 * k, 0x8a7a52, 14 * k, 4.5 * k, 3.4 * k, [0x6a8a4a, 0x7c9c58, 0x9ab06a]);
const orFir = (H, skirt, taper, c = (H > 30 ? 19 : 15) / 2, s = 1) => (x, y, z) => {                    // skirts of branches, each wider towards its hem
  const d = Math.hypot(x - c, y - c), k = H - 1 - z, r = s + (k % skirt) * 0.85 + k * taper;
  if (z < 5 * s) return d < 1.4 * s ? 0x5a3d22 : null;
  return d > r ? null : noise3(x, y, z) > 0.55 ? 0x3f8f54 : 0x2f7646;
};
def('fir', 16, 16, 26, orFir(26, 7, 0.1)); def('fir_w', 16, 16, 26, orSnowcap(orFir(26, 7, 0.1)));
def('spruce', 20, 20, 34, orFir(34, 8, 0.07)); def('spruce_w', 20, 20, 34, orSnowcap(orFir(34, 8, 0.07)));
for (const [n, W, H, sk, tp] of [['fir', 16, 26, 7, 0.1], ['spruce', 20, 34, 8, 0.07]]) { const f = k => orFir(Math.round(H * k), Math.round(sk * k), tp, (Math.round(W * k) - 1) / 2, k); OR_SCALERS[n] = f; OR_SCALERS[n + '_w'] = k => orSnowcap(f(k)); }
def('cactus', 9, 9, 15, (x, y, z) => {
  if (Math.abs(x - 4) <= 1 && Math.abs(y - 4) <= 1) return (x + y) & 1 ? 0x3f8f4f : 0x4fa55e;
  if (y !== 4) return null;
  if ((z === 5 && x >= 1 && x <= 2) || (x === 1 && z >= 5 && z <= 10)) return 0x4fa55e;                                   // one arm low on the left,
  return (z === 7 && x >= 6 && x <= 7) || (x === 7 && z >= 7 && z <= 12) ? 0x3f8f4f : null;                               // one higher on the right
});
def('barrel', 7, 7, 6, (x, y, z) => { const d = Math.hypot(x - 3, y - 3, (z - 2.5) * 0.9); return d > 3.2 ? null : z === 5 && d < 1.5 ? 0xf06aa0 : (x + y) & 1 ? 0x4c9a5a : 0x3a7f4a; });
def('agave', 9, 9, 5, (x, y, z) => { const dx = x - 4, dy = y - 4, r = Math.hypot(dx, dy); return r < 4.4 - z * 0.5 && r > z * 0.5 - 0.6 && Math.abs(Math.sin(4 * Math.atan2(dy, dx))) > 0.45 ? (z > 2 ? 0x8fb8a0 : 0x6a9a84) : null; });
def('palm', 19, 19, 24, (x, y, z) => {                               // a leaning trunk under a star of fronds
  const lean = Math.round(z * 0.12), dx = x - 8 - lean, dy = y - 9, r = Math.hypot(dx, dy);
  if (z < 21) return r < 1.2 ? (z % 3 ? 0x9a7a4a : 0x86683c) : null;
  const lobes = Math.abs(Math.cos(3 * Math.atan2(dy, dx)));
  if (z === 23) return r < 3 ? 0x4fae54 : null;
  if (z === 22) return r < 6 && lobes > 0.5 ? 0x3f9a4b : null;
  return r >= 4 && r < 8.5 && lobes > 0.75 ? 0x2f7d3a : null;
});
def('scrub', 9, 9, 5, (x, y, z) => { const n = noise3(x, y, z); return Math.hypot(x - 4, y - 4, (z - 2) * 1.3) < 4 && n > 0.45 ? (n > 0.7 ? 0x9a8a4a : 0x7a6a3a) : null; });
def('fern', 9, 9, 4, (x, y, z) => { const dx = x - 4, dy = y - 4, r = Math.hypot(dx, dy); return r < 4.5 && Math.abs(r - 1 - z * 1.1) < 0.9 && Math.abs(Math.sin(3 * Math.atan2(dy, dx))) > 0.3 ? (z > 1 ? 0x4c9a52 : 0x2f7d3a) : null; });
def('reeds', 7, 7, 10, (x, y, z) => (x * 3 + y * 5) % 4 === 0 && noise3(x, y, 1) > 0.35 && z < 5 + noise3(x, y, 2) * 5 ? (z > 3 + noise3(x, y, 2) * 5 ? 0x6b4a2a : z > 3 ? 0xb8b060 : 0x7a9a4a) : null);
{ const bloom = cols => (x, y, z) => { const d = Math.hypot(x - 4.5, y - 4.5, (z - 1) * 1.6); return d > 4.6 ? null : z >= 3 && noise3(x, y, z) > 0.55 ? cols[noise3(y, z, x) * cols.length | 0] : noise3(x, y, z) > 0.5 ? 0x3f9a4b : 0x2f7d3a; };
  def('flowers0', 10, 10, 5, bloom([0xf5b7d0, 0xffffff, 0xfff0a0])); def('flowers1', 10, 10, 5, bloom([0xd8363e, 0xf0b429, 0x8a5ad0])); }
def('stump', 8, 8, 4, (x, y, z) => { const d = Math.hypot(x - 3.5, y - 3.5); return d > 3.2 ? null : z === 3 ? (Math.round(d) & 1 ? 0xc8a070 : 0xa88050) : 0x5a3d22; });
def('logpile', 22, 10, 7, (x, y, z) => { if (x < 1 || x > 20) return null; const row = z < 4 ? [2.5, 6.5] : [4.5]; for (const cy of row) if (Math.hypot(y - cy, z - (z < 4 ? 1.7 : 5)) < 2.2) return x === 1 || x === 20 ? 0xc8a070 : noise3(x, y, z) > 0.5 ? 0x7a5230 : 0x6b4428; return null; });
def('snag', 12, 12, 16, (x, y, z) => { const dx = x - 5.5, dy = y - 5.5; if (Math.hypot(dx, dy) < 1.3 - z * 0.04) return 0x7a6a58; return z > 7 && ((Math.abs(dy) < 0.7 && Math.abs(Math.abs(dx) - (z - 7) * 0.6) < 0.7) || (z > 10 && Math.abs(dx) < 0.7 && Math.abs(dy - (z - 10) * 0.7) < 0.7)) ? 0x6a5a4a : null; });
def('umbrella', 13, 13, 12, (x, y, z) => { const dx = x - 6, dy = y - 6, r = Math.hypot(dx, dy); if (z < 9) return r < 0.8 ? 0xe8e6df : null; return r < (12 - z) * 2 ? (Math.floor((Math.atan2(dy, dx) + 3.15) * 1.27) & 1 ? 0xd8363e : 0xf4f1e6) : null; });
{ const D = MODEL_DEFS, again = (name, src, fn) => def(name, D[src].W, D[src].L, D[src].H, fn(D[src].fn));
  again('bush_a', 'bush', f => orTint(f, 1.5, 0.9, 0.45)); again('bush_w', 'bush', orSnowcap); again('rock_w', 'rock', orSnowcap); again('rock_sand', 'rock', f => orTint(f, 1.3, 1.05, 0.72)); again('barn_w', 'barn', orSnowcap);
  again('snag_w', 'snag', orSnowcap); again('stump_w', 'stump', orSnowcap); again('logpile_w', 'logpile', orSnowcap); }
Object.assign(OR_LOOKS, { fir: ['fir', 'fir', 'fir', 'fir_w'], sfir: ['fir_w', 'fir', 'fir_w', 'fir_w'], spruce: ['spruce', 'spruce', 'spruce', 'spruce_w'], sspruce: ['spruce_w', 'spruce', 'spruce_w', 'spruce_w'],
  bush: ['bush', 'bush', 'bush_a', 'bush_w'], rock: ['rock', 'rock', 'rock', 'rock_w'], srock: ['rock_w', 'rock', 'rock_w', 'rock_w'], barn: ['barn', 'barn', 'barn', 'barn_w'],
  flowers: ['flowers0', 'flowers1', 'bush_a', 'bush_w'], stump: ['stump', 'stump', 'stump', 'stump_w'], logpile: ['logpile', 'logpile', 'logpile', 'logpile_w'], ssnag: ['snag_w', 'snag', 'snag_w', 'snag_w'] });

// ---------- buildings ----------
// OR_FINE: a model as a formula over real coordinates (in its own units) instead of whole voxels, so it can be drawn at
// any fineness and has detail to show for it. orBoxFine is orBox again with everything a voxel was too coarse for: framed
// and glazed windows with sills and shutters, a panelled door with a knob, a stone footing, timber posts, rails and braces,
// round logs, tiles in half-height staggered courses with a ridge and bargeboards, an attic window, a corbelled chimney.
const OR_FINE = {};
const orBoxFine = (W, L, h, o) => (X, Y, Z) => {
  const dx = X - W / 2, dy = Y - L / 2, ax = Math.abs(dx), ay = Math.abs(dy), HX = W / 2 - 1, HY = L / 2 - 1, front = dy > 0, trim = o.beam || orShade(o.wall, 0.7), FRAME = 0xf4f1e6;
  if (o.chim) {
    const cx = Math.abs(X - (W - 5.5));
    if (cx < 1.65 && ay < 1.65 && Z > h + 7.2 && Z < h + 8) return orShade(o.chim, 0.62);                                // its cap
    if (cx < 1.3 && ay < 1.3 && Z > 2 && Z <= h + 7.2) { const course = Z / 0.75 | 0; return (Z / 0.75) % 1 < 0.22 || (X + Y + (course & 1) * 0.75) % 1.5 < 0.2 ? orShade(o.chim, 0.72) : o.chim; }
  }
  if (o.awn && front && ax <= HX && ay > HY && ay < HY + 1.8) { const top = 6.9 - (ay - HY) * 0.45; if (Z < top && Z > top - 0.55) return (ax | 0) & 1 ? o.awn : 0xf4f1e6; }
  if (Z < h) {
    if (ax > HX || ay > HY) return null;
    if (ax <= HX - 1 && ay <= HY - 1) return Z >= h - 1 && o.roof === 'flat' ? o.top : o.wall;
    const fb = ay > HY - 1, t = fb ? ax : ay, tmax = fb ? HX : HY, corner = tmax - t < 0.5, plain = !o.beam && !o.logs && !o.stripe;
    if (Z < 0.6) return orShade(o.wall, 0.68);                                                                           // footing
    if (front && fb && ax < 1.8 && Z < 5.3) {                                                                            // the door
      const dc = o.door || 0x5a3d22;
      if (ax > 1.4 || Z > 4.9) return o.beam || FRAME;
      if (dx > 0.7 && dx < 1.1 && Z > 2.3 && Z < 2.75) return 0xffe27a;
      return ax > 0.25 && ax < 1.15 && ((Z > 0.95 && Z < 2.25) || (Z > 2.95 && Z < 4.5)) ? orShade(dc, 0.8) : dc;
    }
    const c0 = Math.max(2, Math.round((t - 2) / 4) * 4 + 2), d = Math.abs(t - c0);                                       // windows every four units
    if (Z >= 2.7 && Z < 5.85 && h > 5.9 && tmax - c0 > 1.6 && !(front && fb && c0 < 3)) {
      if (Z < 3) { if (d < 1.1) return orShade(FRAME, 0.86); }                                                           // sill
      else if (d < 0.85) {
        if (d > 0.62 || Z < 3.25 || Z > 5.6 || d < 0.11 || Math.abs(Z - 4.45) < 0.11) return o.beam ? o.beam : FRAME;     // frame, mullion and bar
        const gl = o.glass || 0x8fc8f0; return Math.abs((t - c0) - (Z - 4.4) * 0.6) < 0.13 ? orShade(gl, 1.16) : gl;
      } else if (plain && d < 1.2) return (Z * 4 | 0) & 1 ? orShade(o.door || 0x3f7a4a, 0.85) : o.door || 0x3f7a4a;       // louvred shutters
    }
    if (o.beam) {                                                                                                        // half-timbering: plate, posts, rail, and a brace in every other bay
      if (Z > h - 0.55 || corner || Math.abs(((t + 2.5) % 5) - 2.5) < 0.28 || Math.abs(Z - 2.45) < 0.24) return o.beam;
      if (Z < 2.2 && (t / 5 | 0) & 1 && Math.abs((t % 5) - 0.6 - (Z - 0.6) * 2.3) < 0.32) return o.beam;
    }
    if (o.stripe && (t | 0) & 1) return o.stripe;
    if (o.logs) { const f = Z % 1; return corner && (Z | 0) & 1 ? orShade(o.wall, 1.18) : f < 0.2 ? orShade(o.wall, 0.6) : f > 0.62 ? orShade(o.wall, 1.08) : o.wall; }
    return noise3(X * 2 | 0, Y * 2 | 0, Z * 2 | 0) > 0.84 ? orShade(o.wall, 0.94) : o.wall;
  }
  const k = Z - h, s = o.pitch || 1.4;
  if (o.roof === 'flat') return k < 1 && ax <= HX && ay <= HY && (ax > HX - 1 || ay > HY - 1) ? orShade(o.wall, k > 0.55 ? 1.06 : 0.86) : null;   // parapet and its coping
  const rx = o.roof === 'hip' ? W / 2 - k * s : W / 2, ry = L / 2 - k * s;
  if (ax > rx || ay > ry || ry < 0 || rx < 0) return null;
  const tile = along => { const course = k * 2 | 0; return (k * 2) % 1 < 0.24 ? orShade(o.top, 0.72) : noise3(along / 1.5 + (course & 1) * 0.5 | 0, course, 3) > 0.7 ? orShade(o.top, 0.92) : o.top; };   // courses of tiles, a few of them weathered
  if (o.roof === 'hip') return rx < 0.5 || ry < 0.5 ? orShade(o.top, 0.66) : tile(rx - ax < ry - ay ? ay : ax);
  if (ay > ry - 1.5) return ry < 0.55 ? orShade(o.top, 0.66) : ax > W / 2 - 0.5 ? orShade(o.top, 0.6) : tile(ax);          // the slope: ridge tiles, bargeboards, courses
  if (ax > HX) return null;
  if (ax <= HX - 1) return o.top;
  if (L / 2 - 1.9 * s > 2.4) { const r = Math.hypot(ay, k - 1.9); if (r < 0.85) return r > 0.58 ? FRAME : o.glass || 0x8fc8f0; }   // a round window in the gable
  return o.beam && (ay < 0.28 || Math.abs(k - 0.9 - ay * 0.5) < 0.24) ? o.beam : o.wall;
};
const orSnowcapFine = fn => (x, y, z) => { const c = fn(x, y, z); return c != null && z > 1 && fn(x, y, z + 1.05) == null && noise3(x / 1.5 | 0, y / 1.5 | 0, z | 0) > 0.05 ? (noise3(x * 2 | 0, y * 2 | 0, 4) > 0.8 ? 0xe4ecf6 : 0xf2f6fa) : c; };
// A box of walls `h` high with a door on the +y side and windows, under a roof: 'gable' (ridge along x), 'hip' or 'flat'.
const orBox = (W, L, h, o) => Object.assign((x, y, z) => {
  const ax = Math.abs(x - (W - 1) / 2), ay = Math.abs(y - (L - 1) / 2), hx = W / 2 - 1.5, hy = L / 2 - 1.5, front = y > (L - 1) / 2;
  if (o.chim && Math.abs(x - ((W - 1) / 2 + hx - 4)) < 1.1 && ay < 1.1 && z > 2 && z < h + 8) return z % 3 ? o.chim : orShade(o.chim, 0.8);   // a brick chimney
  if (o.awn && z === 6 && front && ay > hy && ax <= hx) return Math.round(ax) & 1 ? o.awn : 0xf4f1e6;                    // striped awning over the shop front
  if (z < h) {
    if (ax > hx || ay > hy) return null;
    if (ax <= hx - 1 && ay <= hy - 1) return z === h - 1 && o.roof === 'flat' ? o.top : o.wall;
    if (front && ay > hy - 1 && ax < 1.6 && z < 5) return o.door || 0x5a3d22;
    if (o.beam && (z === h - 1 || (ay > hy - 1 ? Math.round(ax) % 5 === 0 : Math.round(ay) % 5 === 0))) return o.beam;   // half-timbering
    if (z >= 3 && z <= 5 && (ay > hy - 1 ? Math.round(ax) % 4 === 2 : Math.round(ay) % 4 === 2)) return o.glass || 0x8fc8f0;
    if (o.stripe && Math.round(ax + ay) & 1) return o.stripe;
    return o.logs && z & 1 ? orShade(o.wall, 0.8) : noise3(x, y, z) > 0.8 ? orShade(o.wall, 0.93) : o.wall;
  }
  const k = z - h, s = o.pitch || 1.4, rx = o.roof === 'hip' ? hx + 1.5 - k * s : hx + 1.5, ry = hy + 1.5 - k * s, tile = ((Math.round(ax) >> 1) + k) & 1 ? o.top : orShade(o.top, 0.84);   // tiles laid in staggered courses
  if (o.roof === 'flat') return k === 0 && ax <= hx && ay <= hy && (ax > hx - 1 || ay > hy - 1) ? orShade(o.wall, 0.88) : null;   // parapet
  if (ax > rx || ay > ry || ry < 0 || rx < 0) return null;
  if (o.roof === 'hip' || ay > ry - 1.5) return tile;
  return ax > hx ? null : ax > hx - 1 ? o.wall : tile;                // the wall under each gable end
}, { fine: orBoxFine(W, L, h, o) });
const orTurn = fn => Object.assign((x, y, z) => fn(y, x, z), fn.fine && { fine: (x, y, z) => fn.fine(y, x, z) });   // the same building with its ridge the other way
const OR_BUILDINGS = {
  cottage: [26, 22, 18, orBox(26, 22, 9, { wall: 0xf7edd6, top: 0xe0603a, roof: 'gable', beam: 0x7a5234, chim: 0xb5603a, glass: 0xffe9a0 })],
  plum: [24, 22, 18, orBox(24, 22, 9, { wall: 0xf7edd6, top: 0x9a5ab0, roof: 'gable', beam: 0x6b4a5a, chim: 0xb5603a, glass: 0xffe9a0, door: 0x3f8f8a })],
  slate: [24, 22, 17, orBox(24, 22, 9, { wall: 0xf2ead8, top: 0x3fa39a, roof: 'hip', chim: 0xc8a070, door: 0xb5603a })],
  thatch: [22, 20, 16, orBox(22, 20, 8, { wall: 0xfaf4e4, top: 0xe6c458, roof: 'gable', pitch: 1.25, beam: 0x7a5234, door: 0x3f7a4a })],
  logcabin: [24, 20, 15, orBox(24, 20, 8, { wall: 0x8a5e38, top: 0x4a8a5a, roof: 'gable', logs: true, chim: 0x9a968c, glass: 0xffe9a0 })],
  lodge: [32, 26, 19, orBox(32, 26, 9, { wall: 0x6b4428, top: 0x8a3a2a, roof: 'gable', logs: true, pitch: 1.3, glass: 0xffe9a0, chim: 0x9a968c })],
  adobe: [22, 20, 10, orBox(22, 20, 9, { wall: 0xd9a066, top: 0xc48a52, roof: 'flat', door: 0x3f7a8a })],
  hut_a: [13, 13, 11, orBox(13, 13, 6, { wall: 0xf4f1e6, stripe: 0x3d7dd8, top: 0xf4f1e6, roof: 'gable' })],
  hut_b: [13, 13, 11, orBox(13, 13, 6, { wall: 0xf4f1e6, stripe: 0xd8363e, top: 0xfff0a0, roof: 'gable' })],
  hut_c: [13, 13, 11, orBox(13, 13, 6, { wall: 0xfff0a0, stripe: 0x3f9a5b, top: 0xf4f1e6, roof: 'gable' })],
  shop: [24, 18, 9, orBox(24, 18, 8, { wall: 0xe8dcc0, top: 0x8a8f9c, roof: 'flat', awn: 0xd8363e, glass: 0xbfe8ff })],
  sawmill: [34, 18, 14, orBox(34, 18, 8, { wall: 0x8a6238, top: 0x6e7480, roof: 'gable', logs: true, pitch: 1.6 })],
};
{ const lo = orBox(30, 24, 8, { wall: 0xd9a066, top: 0xc48a52, roof: 'flat', door: 0x3f7a8a }), hi = orBox(16, 14, 7, { wall: 0xe0aa72, top: 0xc48a52, roof: 'flat', door: 0x6b4428 });
  OR_BUILDINGS.pueblo = [30, 24, 16, Object.assign((x, y, z) => { const a = lo(x, y, z); return a != null || z < 8 ? a : hi(x - 3, y - 3, z - 8); }, { fine: (x, y, z) => { const a = lo.fine(x, y, z); return a != null || z < 8 ? a : hi.fine(x - 3, y - 3, z - 8); } })];   // adobe rooms stacked like steps
  const nave = orTurn(orBox(32, 18, 11, { wall: 0xe8e2d0, top: 0x4a5566, roof: 'gable', pitch: 1.3 }));
  OR_BUILDINGS.church = [18, 32, 34, Object.assign((x, y, z) => {                    // a nave with a square tower and spire over the door
    const ax = Math.abs(x - 8.5), ty = Math.abs(y - 26.5);
    if (ax < 4 && ty < 4) { if (z < 24) return z >= 18 && z <= 21 && (ax < 1.5 || ty < 1.5) && (ax > 2.5 || ty > 2.5) ? 0x30384a : z < 5 && y > 29 && ax < 1.6 ? 0x5a3d22 : 0xe8e2d0; return Math.max(ax, ty) < 4.5 - (z - 24) * 0.45 ? 0x4a5566 : null; }
    return z < 20 ? nave(x, y, z) : null;
  }, { fine: (X, Y, Z) => {                                             // the same, with louvred bell openings, a clock, coursed stone and a slated spire
    const ax = Math.abs(X - 9), ty = Math.abs(Y - 27), m = Math.max(ax, ty);
    if (m < 4.5) {
      if (Z >= 24) return m < 4.5 - (Z - 24) * 0.45 ? ((Z * 2 | 0) & 1 ? 0x4a5566 : 0x3e4858) : null;
      if (Z > 23.3) return 0xcfc8b4;
      if (m > 3.5) {
        const t = Math.min(ax, ty);
        if (Z >= 18 && Z < 22 && t < 1.5) return t > 1.2 || Z > 21.6 ? 0xf4f1e6 : (Z * 3 | 0) & 1 ? 0x30384a : 0x4a5262;
        if (Y > 27 && ty > 3.5 && Z < 5.2 && ax < 1.7) return ax > 1.35 || Z > 4.85 ? 0xcfc8b4 : ax < 0.1 ? 0x3a2818 : 0x5a3d22;
        { const r = Math.hypot(t, Z - 14); if (r < 1.5) return r > 1.15 ? 0x4a5566 : (t < 0.14 && Z > 14 && Z < 15) || (Math.abs(Z - 14) < 0.14 && t < 0.7) ? 0x1b1b22 : 0xfaf6e8; }
        return (Z / 1.2 | 0) & 1 ? 0xe8e2d0 : 0xdcd5c0;
      }
      return 0xe8e2d0;
    }
    return Z < 20 ? nave.fine(X, Y, Z) : null;
  } })];
  OR_BUILDINGS.watertower = [12, 12, 26, (x, y, z) => {
    const ax = Math.abs(x - 5.5), ay = Math.abs(y - 5.5), d = Math.hypot(ax, ay);
    if (z < 16) return Math.abs(ax - 4) < 0.8 && Math.abs(ay - 4) < 0.8 ? 0x6b4a2a : z % 8 === 7 && (Math.abs(ax - 4) < 0.8 || Math.abs(ay - 4) < 0.8) && ax < 4.8 && ay < 4.8 ? 0x5a3d22 : null;
    return z < 23 ? (d < 5.3 ? (z === 19 ? 0x4a4d5a : (x + y) & 1 ? 0x9a7248 : 0x86623c) : null) : d < 5.8 - (z - 23) * 1.9 ? 0x6e7480 : null;
  }];
  OR_BUILDINGS.burrow = [22, 20, 9, (x, y, z) => {                    // a house dug into a grassy mound, with a round door
    const dx = x - 10.5, dy = y - 9.5, d = Math.hypot(dx / 10.4, dy / 9.4, z / 8.4), n = noise3(x, y, z);
    if (d > 1) return null;
    if (dy > 4.5 && z < 6) { const r = Math.hypot(dx, z - 2.5); if (r < 2.6) return r < 0.7 && dx > 0 ? 0xffe27a : r > 1.9 ? 0xe8d8b0 : 0x3f8f8a; if (Math.hypot(Math.abs(dx) - 5.5, z - 3) < 1.3) return 0xffe9a0; }
    return d > 0.8 ? (n > 0.9 ? [0xf5b7d0, 0xfff0a0, 0xffffff][n * 30 % 3 | 0] : n > 0.5 ? 0x6cc86a : 0x56b05a) : 0x8a6238;
  }];
  OR_BUILDINGS.shroomhouse = [28, 28, 25, (x, y, z) => {               // a house hollowed out of a giant toadstool
    const d = Math.hypot(x - 13, y - 13), dx = x - 13;
    if (z < 12) return d < 5.2 ? (y > 15 && Math.abs(dx) < 1.6 && z < 6 ? 0x8a4a3a : z > 6 && z < 10 && d > 4.2 && (Math.abs(dx) > 3 || y < 11) && (x + y) % 4 < 2 ? 0xffe9a0 : 0xf8f0e0) : z >= 10 && d < 12 && d > 5.2 ? 0xe8d8c0 : null;
    return Math.hypot(d / 13.2, (z - 12) / 12.5) < 1 ? (noise3(x >> 1, y >> 1, z >> 1) > 0.8 ? 0xfff4e0 : 0xd8503a) : null;
  }];
  OR_BUILDINGS.treehouse = [22, 22, 30, (x, y, z) => {                 // a hut in the fork of a tree, with a ladder
    const dx = x - 10.5, dy = y - 10.5, d = Math.hypot(dx, dy), ax = Math.abs(dx), ay = Math.abs(dy);
    if (z < 12) return d < 2.4 ? 0x6a4a3a : dy > 2 && dy < 4 && ax < 1.2 && z % 2 === 0 ? 0xc8a070 : null;
    if (z === 12) return ax < 8 && ay < 8 ? 0x8a6238 : null;
    if (z < 19) return ax < 6 && ay < 6 && (ax > 4.8 || ay > 4.8) ? (z > 14 && z < 17 && (ax < 2 || ay < 2) ? 0xffe9a0 : 0xa8703c) : null;
    return z < 23 ? (Math.max(ax, ay) < 7.5 - (z - 19) * 1.6 ? 0xd8503a : null) : Math.hypot(d / 10.4, (z - 26) / 4.4) < 1 ? (noise3(x, y, z) > 0.5 ? 0x56b86a : 0x2f8a56) : null;
  }];
  OR_BUILDINGS.tent = [18, 18, 14, (x, y, z) => { const dx = x - 8.5, dy = y - 8.5, d = Math.hypot(dx, dy); if (d > 8.4 - z * 0.6) return null; if (z < 5 && dy > 5 && Math.abs(dx) < 1.6) return 0x5a3d22; return z === 13 ? 0xffe27a : (Math.floor((Math.atan2(dy, dx) + 3.15) * 1.6) & 1) ? 0xf7edd6 : [0xd8503a, 0x3fa39a, 0x9a5ab0][(Math.floor((Math.atan2(dy, dx) + 3.15) * 1.6) >> 1) % 3]; }];
  OR_BUILDINGS.stilt = [16, 16, 16, (x, y, z) => { const ax = Math.abs(x - 7.5), ay = Math.abs(y - 7.5); if (z < 6) return Math.abs(ax - 5) < 0.8 && Math.abs(ay - 5) < 0.8 ? 0x6b4a2a : null; if (z === 6) return ax < 7.5 && ay < 7.5 ? 0xa88050 : null; if (z < 11) return ax < 5.6 && ay < 5.6 && (ax > 4.4 || ay > 4.4) ? (z === 8 && (ax < 1.5 || ay < 1.5) ? 0xbfe8ff : 0xf7edd6) : null; return Math.max(ax, ay) < 7 - (z - 11) * 1.5 ? ((z & 1) ? 0x3fa39a : 0x2f8f86) : null; }];
  OR_BUILDINGS.igloo = [14, 14, 7, (x, y, z) => { const dx = x - 6.5, dy = y - 6.5, d = Math.hypot(dx, dy, z * 1.25); return d > 6.6 ? null : dy > 4 && Math.abs(dx) < 1.6 && z < 3 ? 0x30384a : (x + (z & 1) * 2) % 4 === 0 || d < 5.4 ? 0xdfeaf2 : 0xf4f8fb; }]; }
// Snow settles on every roof in winter; in the snowfields (the `s` kinds) it only melts in summer.
// The one-off buildings again as formulas over real coordinates, with their own finer detail.
Object.entries({
  watertower: (X, Y, Z) => {                                          // braced legs, a staved and hooped tank, a shingled cap
    const dx = X - 6, dy = Y - 6, ax = Math.abs(dx), ay = Math.abs(dy), d = Math.hypot(dx, dy);
    if (Z < 16) {
      if (Math.abs(ax - 4) < 0.7 && Math.abs(ay - 4) < 0.7) return 0x6b4a2a;
      const onX = Math.abs(ay - 4) < 0.32 && ax < 4, onY = Math.abs(ax - 4) < 0.32 && ay < 4; if (!onX && !onY) return null;
      const t = (onX ? dx : dy) + 4, u = Z % 8;
      return u > 7.3 || Math.abs(u - t * 0.9) < 0.34 || Math.abs(u - (8 - t) * 0.9) < 0.34 ? 0x5a3d22 : null;
    }
    if (Z < 23) return d < 5.3 ? (Math.abs(Z - 17.2) < 0.28 || Math.abs(Z - 19.5) < 0.28 || Math.abs(Z - 21.8) < 0.28 ? 0x4a4d5a : (Math.atan2(dy, dx) * 5.1 + 40 | 0) & 1 ? 0x9a7248 : 0x86623c) : null;
    return d < 5.8 - (Z - 23) * 1.9 ? ((Z * 2 | 0) & 1 ? 0x6e7480 : 0x5e6470) : null;
  },
  burrow: (X, Y, Z) => {                                              // a turfed mound with a planked round door and round windows
    const dx = X - 11, dy = Y - 10, d = Math.hypot(dx / 10.4, dy / 9.4, (Z - 0.5) / 8.4);
    if (d > 1) return null;
    if (dy > 4.5 && Z < 6.4) {
      const r = Math.hypot(dx, Z - 3);
      if (r < 2.7) return r > 2.05 ? 0xe8d8b0 : Math.hypot(dx - 1.1, Z - 3) < 0.36 ? 0xffe27a : (dx + 9) % 0.8 < 0.16 ? 0x2f7a76 : 0x3f8f8a;
      const w = Math.hypot(Math.abs(dx) - 5.5, Z - 3.5); if (w < 1.4) return w > 0.95 || Math.abs(Math.abs(dx) - 5.5) < 0.12 || Math.abs(Z - 3.5) < 0.12 ? 0xe8d8b0 : 0xffe9a0;
    }
    if (d <= 0.8) return 0x8a6238;
    const n = noise3(X * 2 | 0, Y * 2 | 0, Z * 2 | 0); return n > 0.93 ? [0xf5b7d0, 0xfff0a0, 0xffffff][n * 300 % 3 | 0] : n > 0.5 ? 0x6cc86a : n > 0.12 ? 0x56b05a : 0x469a4c;
  },
  shroomhouse: (X, Y, Z) => {                                         // a toadstool with an arched door, lit windows, gills and a spotted cap
    const dx = X - 13.5, dy = Y - 13.5, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
    if (Z < 12) {
      if (d < 5.2) {
        if (dy > 2.5 && Math.abs(dx) < 1.7 && Z < 6.2 - dx * dx * 0.35) return Math.abs(dx) > 1.3 || Z > 5.6 - dx * dx * 0.35 ? 0xe8d8c0 : Math.hypot(dx - 0.8, Z - 3) < 0.3 ? 0xffe27a : 0x8a4a3a;
        if (Z > 6.4 && Z < 10 && d > 4.2 && Math.sin(a * 3 + 0.5) > 0.55 && !(dy > 2.5 && Math.abs(dx) < 2.6)) return Z < 6.8 || Z > 9.6 || Math.sin(a * 3 + 0.5) < 0.68 || Math.abs(Z - 8.2) < 0.12 ? 0xd8c8a8 : 0xffe9a0;
        return Z < 0.7 ? 0xd8ccb0 : 0xf8f0e0;
      }
      return Z >= 10 && d < 12 ? ((a * 16 + 60 | 0) & 1 ? 0xe8d8c0 : 0xd4c2a6) : null;                                    // gills
    }
    const r = Math.hypot(d / 13.2, (Z - 12) / 12.5); if (r >= 1) return null;
    const gx = Math.floor(X / 5), gy = Math.floor(Y / 5), sx = (gx + 0.3 + noise3(gx, gy, 5) * 0.4) * 5, sy = (gy + 0.3 + noise3(gy, gx, 6) * 0.4) * 5;
    return Math.hypot(X - sx, Y - sy) < 0.9 + noise3(gx, gy, 7) * 0.9 ? 0xfff4e0 : Z < 13.2 ? 0xb8402e : 0xd8503a;
  },
  treehouse: (X, Y, Z) => {                                           // a trunk with a ladder, a railed deck, a boarded hut with windows, and the crown above
    const dx = X - 11, dy = Y - 11, d = Math.hypot(dx, dy), ax = Math.abs(dx), ay = Math.abs(dy), m = Math.max(ax, ay);
    if (Z < 12) return d < 2.4 ? ((Math.atan2(dy, dx) * 5 + Z * 0.6 + 40 | 0) & 1 ? 0x6a4a3a : 0x5c3f30) : dy > 2.4 && dy < 3.2 && ax < 1.4 && (ax > 1.05 || Z % 1.5 < 0.35) ? 0xc8a070 : null;
    if (Z < 13) return m < 8 ? ((X * 1.0) % 1.6 < 0.2 ? 0x6e4c2a : 0x8a6238) : null;
    if (m > 7.4 && m < 8 && Z < 14.6) return Z > 14.15 || Math.min(ax, ay) % 2.5 < 0.4 || Math.min(ax, ay) > 7.3 ? 0xc8a070 : null;   // the railing
    if (Z < 19) {
      if (m >= 6 || m <= 4.8) return null;
      const t = Math.min(ax, ay);
      if (Z > 14.4 && Z < 17.2 && t < 2) return t > 1.6 || Z < 14.8 || Z > 16.8 || t < 0.12 ? 0xf4f1e6 : 0xffe9a0;
      return (ax > ay ? Y : X) % 1.4 < 0.2 ? 0x8a5a2e : 0xa8703c;
    }
    if (Z < 23) return m < 7.5 - (Z - 19) * 1.6 ? ((Z * 2 | 0) & 1 ? 0xd8503a : 0xbc4230) : null;
    if (Math.hypot(d / 10.4, (Z - 26.5) / 4.4) >= 1) return null;
    const u = (Z - 26.5) / 4.4 * 0.6 + (noise3(X | 0, Y | 0, Z | 0) - 0.5) * 0.6 + (noise3(X * 2 | 0, Y * 2 | 0, Z * 2 | 0) - 0.5) * 0.3; return u > 0.22 ? 0x9ade84 : u > -0.25 ? 0x56b86a : 0x2f8a56;
  },
  tent: (X, Y, Z) => {                                                // striped canvas with seams, a scalloped hem, a dark doorway and a gilt finial
    const dx = X - 9, dy = Y - 9, d = Math.hypot(dx, dy);
    if (Z > 13) return Math.hypot(dx, dy, (Z - 13.6) * 1.2) < 0.8 ? 0xffe27a : null;
    if (d > 8.4 - (Z - 0.5) * 0.6) return null;
    if (Z < 5 - dx * dx * 0.5 && dy > 5 && Math.abs(dx) < 1.7) return 0x3a2a22;
    const u = (Math.atan2(dy, dx) + 3.15) * 1.6, seg = Math.floor(u), base = seg & 1 ? 0xf7edd6 : [0xd8503a, 0x3fa39a, 0x9a5ab0][(seg >> 1) % 3];
    return Z < 0.9 && (u * 4 | 0) & 1 ? 0xffe27a : u % 1 < 0.07 ? orShade(base, 0.72) : base;
  },
  stilt: (X, Y, Z) => {                                               // a hut on braced posts over the water, with a railed deck
    const dx = X - 8, dy = Y - 8, ax = Math.abs(dx), ay = Math.abs(dy), m = Math.max(ax, ay);
    if (Z < 6) { if (Math.abs(ax - 5) < 0.7 && Math.abs(ay - 5) < 0.7) return Z % 2 < 0.3 ? 0x5a3d22 : 0x6b4a2a; const on = (Math.abs(ay - 5) < 0.3 && ax < 5) || (Math.abs(ax - 5) < 0.3 && ay < 5), t = (Math.abs(ay - 5) < 0.3 ? dx : dy) + 5; return on && Z > 1 && Math.abs(Z - 1 - t * 0.45) < 0.32 ? 0x5a3d22 : null; }
    if (Z < 7) return m < 7.5 ? (X % 1.5 < 0.2 ? 0x8a6238 : 0xa88050) : null;
    if (m > 6.9 && m < 7.5 && Z < 8.6) return Z > 8.2 || Math.min(ax, ay) % 2.4 < 0.4 || Math.min(ax, ay) > 6.8 ? 0xc8a070 : null;
    if (Z < 11) {
      if (m >= 5.6 || m <= 4.4) return null;
      const t = Math.min(ax, ay);
      if (Z > 7.9 && Z < 9.9 && t < 1.6) return t > 1.25 || Z < 8.2 || Z > 9.6 || t < 0.11 ? 0x3fa39a : 0xbfe8ff;
      return (ax > ay ? Y : X) % 1.3 < 0.18 ? 0xe2d6bc : 0xf7edd6;
    }
    return m < 7 - (Z - 11) * 1.5 ? ((Z * 2 | 0) & 1 ? 0x3fa39a : 0x2f8f86) : null;
  },
  igloo: (X, Y, Z) => {                                               // courses of snow blocks, each with its joints, and a dark arched way in
    const dx = X - 7, dy = Y - 7, d = Math.hypot(dx, dy, (Z - 0.5) * 1.25);
    if (d > 6.6) return null;
    if (dy > 4 && Math.abs(dx) < 1.7 && Z < 3.2 - dx * dx * 0.5) return 0x30384a;
    if (d < 5.4) return 0xdfeaf2;
    return Z % 1 < 0.2 || (Math.atan2(dy, dx) * 2.6 + (Math.floor(Z) & 1) * 0.5 + 20) % 1 < 0.14 ? 0xd4e2ee : 0xf4f8fb;
  },
}).forEach(([name, fine]) => { OR_BUILDINGS[name][3].fine = fine; });
for (const [name, [W, L, H, fn]] of Object.entries(OR_BUILDINGS)) {
  def(name, W, L, H, fn); def(name + '_w', W, L, H, orSnowcap(fn));
  if (fn.fine) { OR_FINE[name] = fn.fine; OR_FINE[name + '_w'] = orSnowcapFine(fn.fine); }
  OR_LOOKS[name] = [name, name, name, name + '_w']; OR_LOOKS['s' + name] = [name + '_w', name, name + '_w', name + '_w'];
}

// ---------- landmarks ----------
{ const rockband = (z, n) => [0xb5552d, 0xc9703c, 0xd98a4a, 0xc26236][(z / 3 | 0) % 4 ^ (n > 0.85 ? 1 : 0)];
  def('lighthouse', 18, 18, 46, (x, y, z) => {
    const d = Math.hypot(x - 8.5, y - 8.5);
    if (z < 34) return d < 7 - z * 0.085 ? ((z / 6 | 0) & 1 ? 0xd8363e : 0xf4f1e6) : null;
    if (z < 36) return d < 6 ? 0x30384a : null;
    if (z < 42) return d < 3.4 ? (d > 2.3 && (x + y) % 3 === 0 ? 0x30384a : 0xffe9a0) : null;
    return d < (46 - z) * 1.1 ? 0xd8363e : null;
  });
  def('windmill', 26, 26, 34, (x, y, z) => {
    const dx = x - 12.5, d = Math.hypot(dx, y - 12.5), dz = z - 24;
    if ((y === 20 || y === 21) && Math.hypot(dx, dz) < 12 && (Math.abs(dx - dz) < 1 || Math.abs(dx + dz) < 1)) return y === 21 ? 0xf4f1e6 : 0x8a6238;   // four sails across the front
    if (z < 24) return d < 7 - z * 0.1 ? (z < 5 && y > 17 && Math.abs(dx) < 1.6 ? 0x5a3d22 : noise3(x, y, z) > 0.7 ? 0xc8bfa8 : 0xd8cfb8) : null;
    return Math.hypot(d, (z - 23) * 1.2) < 5.4 ? 0x5a4a3a : null;
  });
  def('castle', 46, 46, 24, (x, y, z) => {                             // a ruined square of walls with a tower at each corner and a keep
    const ax = Math.abs(x - 22.5), ay = Math.abs(y - 22.5), n = noise3(x, y, z), stone = n > 0.9 ? 0x6f8a5a : n > 0.6 ? 0x8a867c : 0x9a968c;
    const td = Math.hypot(ax - 18, ay - 18), th = x < 22 && y < 22 ? 13 : 21;
    if (td < 5.5) return z < th ? stone : z === th && (x + y) & 1 && td > 3.5 ? stone : null;
    const wall = (ax > 16.5 && ax < 19.5 && ay < 18) || (ay > 16.5 && ay < 19.5 && ax < 18), top = 12 - (noise3(x >> 2, y >> 2, 5) > 0.68 ? 7 : 0);
    if (wall) return y > 22 && ax < 3 && z < 8 ? null : z < top ? stone : z === top && (x + y) & 1 ? stone : null;
    return ax < 6 && ay < 6 ? (z < 15 - (noise3(x >> 1, y >> 1, 9) > 0.6 ? 5 : 0) && (ax > 4 || ay > 4 || z < 2) ? stone : null) : null;
  });
  def('watchtower', 16, 16, 34, (x, y, z) => {                         // a fire lookout: a cabin on four long legs
    const ax = Math.abs(x - 7.5), ay = Math.abs(y - 7.5), leg = Math.abs(ax - 5) < 1 && Math.abs(ay - 5) < 1;
    if (z < 24) return leg ? 0x6b4a2a : z % 8 === 7 && ax < 6 && ay < 6 && (Math.abs(ax - 5) < 1 || Math.abs(ay - 5) < 1) ? 0x5a3d22 : null;
    if (z < 30) return ax > 6.6 || ay > 6.6 ? null : z === 24 ? 0x7a5230 : ax > 5.6 || ay > 5.6 ? (z > 26 && z < 29 ? 0xbfe8ff : 0x8a6238) : null;
    return Math.max(ax, ay) < 8 - (z - 30) * 2 ? 0x3d6b3a : null;
  });
  def('rockarch', 56, 18, 30, (x, y, z) => {                           // two legs of sandstone joined overhead: you can drive under it
    const dx = Math.abs(x - 27.5), n = noise3(x, y, z);
    if (Math.abs(y - 8.5) > 6.5 - n * 1.5 - (z > 24 ? (z - 24) * 0.5 : 0) || dx > 26.5 - n || z > 29 - (dx / 27) * (dx / 27) * 7) return null;
    return dx < 17 && z < 19 + (1 - (dx / 17) * (dx / 17)) * 5 ? null : rockband(z, n);
  });
  def('mesa', 44, 40, 26, (x, y, z) => { const n = noise3(x >> 1, y >> 1, z >> 2); return Math.hypot((x - 21.5) / 21, (y - 19.5) / 19) < 1 - z * 0.012 - (z > 19 ? (z - 19) * 0.04 : 0) - n * 0.08 ? (z === 25 ? 0xd9a066 : rockband(z, noise3(x, y, z))) : null; });
  def('snowman', 16, 16, 26, (x, y, z) => {
    const dx = x - 7.5, dy = y - 7.5, d = Math.hypot(dx, dy);
    if (z >= 22) return d < (z === 22 ? 3.6 : 2.4) ? 0x23232b : null;                                                    // hat
    for (const [cz, r] of [[6, 6.6], [14.5, 4.8], [20, 3.3]]) if (Math.hypot(d, z - cz) < r) return cz === 20 && dy > 1.5 ? (Math.abs(dx) < 0.6 && z === 20 ? 0xf07a2a : Math.abs(Math.abs(dx) - 1.5) < 0.6 && z === 21 ? 0x23232b : 0xf4f8fb)
      : cz === 14.5 && dy > 3 && Math.abs(dx) < 0.6 && z % 2 === 0 ? 0x23232b : noise3(x, y, z) > 0.8 ? 0xdfeaf2 : 0xf4f8fb;
    return null;
  });
  def('menhir', 7, 6, 13, (x, y, z) => Math.abs(x - 3) < 3.2 - z * 0.15 && Math.abs(y - 2.5) < 2.4 - z * 0.08 ? (noise3(x, y, z) > 0.75 ? 0x6f8a5a : noise3(x, z, y) > 0.5 ? 0x8a867c : 0x9a968c) : null);
  def('sailboat', 10, 24, 24, (x, y, z) => {
    const ax = Math.abs(x - 4.5), w = y < 4 ? 2 + y * 0.6 : y > 17 ? 4.5 - (y - 17) * 0.75 : 4.5;
    if (z < 4) return ax < w - (3 - z) * 0.5 ? (z === 3 ? (ax < w - 1.2 ? 0xc8a070 : 0xf4f1e6) : z === 0 ? 0x3d7dd8 : 0xf4f1e6) : null;
    if (ax < 0.6 && y === 13) return 0x8a6238;                                                                           // mast
    return ax < 0.6 && y < 13 && y > 2 + (z - 4) * 0.55 ? ((z / 4 | 0) & 1 ? 0xf4f1e6 : 0xfff0a0) : null;                // sail
  });
  // crystals: leaning shards, pale at the tip. `shards` are [x, y, height, lean x, lean y, thickness].
  const crystal = (shards, lo, hi) => (x, y, z) => { for (const [cx, cy, h, lx, ly, r] of shards) { if (z >= h) continue; const dx = x - cx - lx * z, dy = y - cy - ly * z, w = r * Math.pow(1 - z / h, 0.6) + 0.5; if (Math.abs(dx) + Math.abs(dy) < w) return z > h * 0.72 ? 0xffffff : dx + dy > 0 ? hi : lo; } return null; };
  def('crystal', 12, 12, 20, crystal([[6, 6, 20, 0, 0, 3.4], [3, 7, 12, -0.08, 0.05, 2.6], [8, 4, 14, 0.1, -0.06, 2.6]], 0x4fb8e8, 0x9ae6ff));
  def('crystal_p', 12, 12, 18, crystal([[6, 6, 18, 0.03, 0, 3.2], [3, 4, 11, -0.1, -0.05, 2.4], [8, 8, 13, 0.08, 0.08, 2.6]], 0xc070e0, 0xf0b8ff));
  def('spire', 28, 28, 46, crystal([[14, 14, 46, 0, 0, 7.5], [7, 16, 28, -0.1, 0.04, 5], [20, 10, 32, 0.1, -0.05, 5.4], [16, 21, 20, 0.04, 0.14, 4], [9, 8, 18, -0.12, -0.1, 3.6]], 0x4fb8e8, 0xaef0ff));
  const shroom = (s, cap, spot) => (x, y, z) => {                      // a toadstool, `s` times life size
    const c = 6.5 * s, d = Math.hypot(x - c, y - c);
    if (z < 6 * s) return d < 1.8 * s ? (z > 4 * s && d > 1.2 * s ? 0xe8dcc8 : 0xf8f0e0) : z >= 5 * s && d < 6 * s && d > 1.8 * s && z < 6 * s ? 0xe8d8c0 : null;
    return Math.hypot(d / (6.6 * s), (z - 6 * s) / (6 * s)) < 1 ? (noise3(x / s | 0, y / s | 0, z / s | 0) > 0.8 ? spot : cap) : null;
  };
  def('shroom', 14, 14, 13, shroom(1, 0xe0503a, 0xfff4e0)); def('shroom_b', 14, 14, 13, shroom(1, 0x4fc8d8, 0xd8fff8)); def('bigshroom', 28, 28, 25, shroom(2, 0xd8503a, 0xfff4e0)); def('bigshroom_b', 28, 28, 25, shroom(2, 0x6a8ae8, 0xe0f0ff));
  def('wizard', 20, 20, 48, (x, y, z) => {                              // a wizard's tower: a thin shaft, a bulging study, a crooked hat of a roof
    const dx = x - 9.5, dy = y - 9.5, d = Math.hypot(dx, dy), stone = noise3(x, y, z) > 0.75 ? 0xb8b0c8 : 0xd4cce0, k = z - 34;
    if (z < 26) return d < 5.5 - z * 0.05 ? (z > 8 && z < 12 && dy > 3 && Math.abs(dx) < 1.2 ? 0xffe9a0 : z < 5 && dy > 4 && Math.abs(dx) < 1.4 ? 0x6a3fa0 : stone) : null;
    if (z < 34) return d < 4.2 + Math.sin((z - 26) / 8 * Math.PI) * 3.2 ? ((z === 29 || z === 30) && d > 5 && (Math.abs(dx) < 1.3 || Math.abs(dy) < 1.3) ? 0xffe9a0 : stone) : null;
    return Math.hypot(dx - k * 0.2, dy) < 8.2 - k * 0.6 ? (k >= 13 ? 0xffe27a : (z & 3) === 0 ? 0x5a3590 : 0x7d4fb8) : null;
  });
  def('isle', 34, 30, 25, (x, y, z) => {                                // a scrap of meadow adrift in the air, with one small tree
    const dx = x - 16.5, dy = y - 14.5, n = noise3(x, y, z);
    if (z < 16) return Math.hypot(dx / 15.5, dy / 13.5) < Math.pow(z / 16, 0.65) - n * 0.1 ? ((z / 3 | 0) & 1 ? 0x8a7a6a : 0x9a8a78) : null;
    if (z < 18) return Math.hypot(dx / 15.5, dy / 13.5) < 1 ? (n > 0.92 ? 0xf5b7d0 : n > 0.5 ? 0x7ed07a : 0x62b864) : null;
    return z < 21 && Math.hypot(dx + 5, dy) < 1.1 ? 0x6a4a3a : Math.hypot(dx + 5, dy, z - 21.5) < 3.6 ? (z > 21 ? 0xf8b8d0 : 0xe890b4) : null;
  });
  def('airship', 22, 52, 28, (x, y, z) => {                             // a wooden hull slung under a striped balloon, nose at +y
    const dx = x - 10.5, dy = y - 25.5;
    if (z < 7) { const w = 5.2 * Math.sqrt(Math.max(0, 1 - (dy / 15) * (dy / 15))) - (6 - z) * 0.45; return Math.abs(dx) < w ? (z === 6 ? (Math.abs(dx) < w - 1 ? 0xc8a070 : 0x7a5234) : z === 4 && Math.abs(dy) % 4 < 1 && Math.abs(dx) > w - 1.2 ? 0xffe9a0 : z & 1 ? 0x8a5e38 : 0x9a6c44) : null; }
    if (z < 10) return Math.abs(Math.abs(dx) - 3.5) < 0.6 && Math.abs(Math.abs(dy) - 9) < 0.6 ? 0x5a3d22 : null;       // the ropes
    if (dy < -19 && (Math.abs(dx) < 0.8 ? Math.abs(z - 18) < 9 + (dy + 19) : Math.abs(z - 18) < 0.8 && Math.abs(dx) < 10 + (dy + 19))) return 0xd8503a;   // tail fins
    const r = Math.hypot(dx / 9.5, dy / 24.5, (z - 18) / 8.5);
    return r < 1 ? (dy > 21 ? 0xffe27a : (Math.floor((dy + 26) / 5) & 1) ? 0xf7edd6 : 0xe0603a) : null;
  });
  def('lantern', 5, 5, 14, (x, y, z) => z < 10 ? (x === 2 && y === 2 ? 0x5a4234 : null) : z < 13 ? ((x === 1 || x === 3) && (y === 1 || y === 3) ? 0x3a2a24 : x > 0 && x < 4 && y > 0 && y < 4 ? 0xffe9a0 : null) : x > 0 && x < 4 && y > 0 && y < 4 ? 0x3a2a24 : null);
  def('teabush', 10, 10, 5, (x, y, z) => Math.hypot(x - 4.5, y - 4.5, (z - 1) * 1.7) < 4.8 ? (z >= 3 ? (noise3(x, y, z) > 0.5 ? 0x8fd46a : 0x6cc060) : 0x2f8a56) : null);
  def('basalt', 14, 12, 9, (x, y, z) => Math.hypot((x - 6.5) / 6.5, (y - 5.5) / 5.5, z / 8.5) < 1 - noise3(x >> 1, y >> 1, z >> 1) * 0.25 ? (noise3(x, y, z) > 0.86 ? 0xf07a2a : (z / 2 | 0) & 1 ? 0x3a3038 : 0x4a3e48) : null);
  def('ember', 9, 9, 6, (x, y, z) => { const r = Math.hypot(x - 4, y - 4); return r < 4.4 - z * 0.6 ? (r < 2 - z * 0.25 ? (z > 3 ? 0xfff0a0 : 0xff8a2a) : 0x3a3038) : null; });   // a vent glowing from inside
  def('cloudpuff', 24, 18, 9, (x, y, z) => { for (const [cx, cy, r] of [[7, 9, 6.5], [13, 8, 7.5], [18, 10, 5.5], [10, 12, 5]]) if (Math.hypot(x - cx, y - cy, (z - 2) * 1.5) < r) return z > 4 ? 0xffffff : noise3(x, y, z) > 0.5 ? 0xf4f6ff : 0xdfe6f8; return null; });
  def('mailbox', 6, 6, 12, (x, y, z) => z < 6 ? (x > 1 && x < 4 && y > 1 && y < 4 ? 0x5a4234 : null) : z < 11 ? (x > 0 && x < 5 && y > 0 && y < 5 ? (y === 4 && z === 8 && x > 1 && x < 4 ? 0x23232b : z === 10 ? 0xf06a4a : 0xd8363e) : null) : x > 0 && x < 5 && y === 2 ? 0xffe27a : null);
  def('spirit', 6, 6, 10, (x, y, z) => { const r = Math.hypot(x - 2.5, y - 2.5); return r < 2.9 - Math.abs(z - 3.5) * 0.36 ? (z > 5 && y > 3 && Math.abs(x - 2.5) > 0.6 && z < 8 ? 0x4a3350 : z < 2 ? 0xdfe6f8 : 0xffffff) : null; });   // a small hooded ghost
  { const boat = (a, b) => (x, y, z) => { const ax = Math.abs(x - 4.5), w = y < 4 ? 2 + y * 0.6 : y > 17 ? 4.5 - (y - 17) * 0.8 : 4.5; if (z < 3) return ax < w - (2 - z) * 0.5 ? (z === 2 ? (ax < w - 1 ? [0xf08a3a, 0xd8363e, 0xf8d040, 0x6cc86a][(x + y * 3) % 4] : 0x8a6238) : 0x9a6c44) : null; if (z < 8) return Math.abs(ax - 3.5) < 0.6 && (y === 5 || y === 16) ? 0x5a3d22 : null; return ax < 5 - (z - 8) * 1.4 && y > 3 && y < 18 ? ((y >> 1) & 1 ? a : b) : null; };
    def('market0', 10, 22, 11, boat(0xe0603a, 0xf7edd6)); def('market1', 10, 22, 11, boat(0x3fa39a, 0xf7edd6)); def('market2', 10, 22, 11, boat(0x9a5ab0, 0xf8d040)); }
  def('lavender', 9, 9, 7, (x, y, z) => { const d = Math.hypot(x - 4, y - 4), n = noise3(x, y, 1); return d < 4.4 && n > 0.35 && z < 3 + n * 4 ? (z > 1 + n * 3 ? (n > 0.7 ? 0xc8a8f8 : 0x9a78e0) : 0x6a9a6a) : null; });
  def('sunflower', 7, 7, 13, (x, y, z) => { const dx = x - 3, dy = y - 3; if (z < 10) return dx === 0 && dy === 0 ? 0x4c9a52 : z === 5 && Math.abs(dx) < 2 && dy === 0 ? 0x62b558 : null; const r = Math.hypot(dx, dy); return z < 12 && r < 3.4 ? (r < 1.4 ? 0x6b4a2a : 0xf8d040) : null; });
  def('bamboo', 12, 12, 30, (x, y, z) => { for (const [cx, cy, h] of [[3, 3, 28], [8, 4, 30], [5, 8, 24], [9, 9, 27], [2, 8, 21]]) { if (z >= h) continue; if (x === cx && y === cy) return z % 6 === 5 ? 0x6a9a4a : 0x9acc6a; if (z > h * 0.55 && Math.abs(x - cx) + Math.abs(y - cy) < 2.2 && noise3(x, y, z) > 0.55) return 0x7cc463; } return null; });
  def('lily', 10, 10, 3, (x, y, z) => { const dx = x - 4.5, dy = y - 4.5, r = Math.hypot(dx, dy); if (z === 0) return r < 4.6 && !(dx > 0 && Math.abs(dy) < 0.8) ? (r > 3.6 ? 0x4aa860 : 0x6cc87a) : null; return r < 1.8 - z * 0.5 ? (z === 2 ? 0xfff0a0 : 0xf8b8d0) : null; });
  def('geyser', 12, 12, 3, (x, y, z) => { const r = Math.hypot(x - 5.5, y - 5.5); return r < 5.6 && r > 3.2 - z ? (noise3(x, y, z) > 0.5 ? 0xd8d0c8 : 0xb8b0a8) : z === 0 && r < 3.2 ? 0x8fe0f0 : null; });
  def('star', 7, 7, 5, (x, y, z) => { const dx = Math.abs(x - 3), dy = Math.abs(y - 3); return dx + dy < 3.6 - z * 0.5 && (dx < 1.2 || dy < 1.2 || dx + dy < 2.2) ? (z > 2 ? 0xffffff : 0xffe27a) : null; });
  def('portal', 24, 6, 24, (x, y, z) => { const r = Math.hypot(x - 11.5, z - 11); return Math.abs(y - 2.5) < 2.6 && r < 11.5 && r > 8 ? (noise3(x, y, z) > 0.86 ? 0xc58cff : noise3(x, z, y) > 0.5 ? 0xa8a0b8 : 0x8a8498) : null; });   // a standing ring of stone
  // creatures, all facing +y
  def('sheep', 9, 11, 8, (x, y, z) => { const dx = x - 4, dy = y - 5; if (z < 3) return Math.abs(Math.abs(dx) - 2) < 0.6 && Math.abs(Math.abs(dy) - 2.5) < 0.6 ? 0x3a3a44 : null; if (Math.hypot(dx / 4.2, dy / 4.8, (z - 5) / 2.8) < 1) return noise3(x, y, z) > 0.6 ? 0xffffff : 0xf0f0f4; return dy > 3.5 && Math.abs(dx) < 1.6 && z < 7 && z > 3 ? 0x3a3a44 : null; });
  def('deer', 7, 15, 13, (x, y, z) => { const dx = x - 3, ax = Math.abs(dx); if (z < 5) return ax === 1 && (y === 3 || y === 9) ? 0x8a5e38 : null; if (z < 8) return ax < 1.6 && y > 1 && y < 11 ? (y === 2 ? 0xfaf4e4 : 0xa8703c) : null; if (y >= 9 && y <= 12 && ax < 1.2 && z < 11) return z === 10 && y === 12 ? 0x23232b : 0xa8703c; return z >= 10 && y === 10 && ax > 0.5 && ax < 3 && (z - 10 === (ax | 0) || z === 12) ? 0xffe9a0 : null; });
  def('duck', 6, 8, 5, (x, y, z) => { const dx = x - 2.5; if (Math.hypot(dx / 2.6, (y - 3) / 3.4, (z - 1) / 1.8) < 1) return 0xfaf4e4; return y > 4 && y < 7 && Math.abs(dx) < 1.2 && z > 1 && z < 5 ? (y === 6 && z === 3 ? 0xf08a3a : 0xfaf4e4) : null; });
  def('hare', 6, 9, 7, (x, y, z) => { const dx = x - 2.5; if (Math.hypot(dx / 2.4, (y - 3.5) / 3.6, (z - 2) / 2.2) < 1) return 0xf4f4fa; if (y > 5 && y < 8 && Math.abs(dx) < 1.4 && z > 1 && z < 5) return 0xf4f4fa; return y === 6 && Math.abs(Math.abs(dx) - 1) < 0.6 && z >= 5 ? 0xf8c8d8 : null; });
  def('crab', 9, 7, 3, (x, y, z) => { const dx = x - 4, dy = y - 3; if (Math.hypot(dx / 3, dy / 2.4) < 1 && z < 3) return z === 2 ? 0xf06a4a : 0xd8503a; return z === 1 && Math.abs(dx) > 2.5 && Math.abs(dx) < 4.5 && (dy === -2 || dy === 0 || dy === 2) ? 0xd8503a : z === 2 && Math.abs(Math.abs(dx) - 3.5) < 0.6 && dy === 3 ? 0xf06a4a : null; });
  def('fox', 6, 13, 6, (x, y, z) => { const dx = x - 2.5, ax = Math.abs(dx); if (z < 2) return ax > 0.4 && ax < 1.6 && (y === 4 || y === 8) ? 0x3a2a24 : null; if (y < 4) return ax < 1 && z < 5 ? (y === 0 ? 0xfaf4e4 : 0xe07a30) : null; if (y < 10) return ax < 1.8 && z < 5 ? 0xe07a30 : null; return ax < 1.5 && z < 6 && y < 13 ? (y === 12 ? 0x23232b : z === 5 && ax > 0.4 ? 0xe07a30 : 0xf0a060) : null; });
  def('wisp', 5, 5, 8, (x, y, z) => { const r = Math.hypot(x - 2, y - 2); return r < 2.4 - Math.abs(z - 3) * 0.45 ? (r < 1 ? 0xffffff : 0xa8f0ff) : null; });
  // things in the sky
  def('whale', 22, 54, 15, (x, y, z) => {                              // a sky whale, nose at +y
    const dx = x - 10.5, dy = y - 29, ax = Math.abs(dx);
    if (y < 9) return Math.abs(z - 8) < 1.2 && ax < 9 - Math.abs(y - 3) * 0.9 ? 0x5a78b8 : null;                          // tail flukes
    if (Math.abs(dy + 2) < 6 && ax > 7 && ax < 11 && Math.abs(z - 5) < 1) return 0x5a78b8;                                 // fins
    const r = Math.hypot(dx / 8.2, dy / 24, (z - 7.5) / 7);
    return r < 1 ? (z < 6 ? ((x & 1) ? 0xe8f0fa : 0xd0dcf0) : dy > 16 && ax > 4 && ax < 6 && z === 9 ? 0x23232b : noise3(x, y, z) > 0.9 ? 0x8aa8e0 : 0x6a8ac8) : null;
  });
  def('balloon', 22, 22, 36, (x, y, z) => {                             // a hot-air balloon
    const d = Math.hypot(x - 10.5, y - 10.5);
    if (z < 5) return Math.max(Math.abs(x - 10.5), Math.abs(y - 10.5)) < 3 ? (z === 4 ? 0x8a6238 : (x + z) & 1 ? 0xc8a070 : 0xa88050) : null;
    if (z < 12) return Math.abs(Math.abs(x - 10.5) - 2.5) < 0.6 && Math.abs(Math.abs(y - 10.5) - 2.5) < 0.6 ? 0x5a3d22 : null;
    return Math.hypot(d / 10.2, (z - 24) / 12) < 1 ? [0xe0603a, 0xf7edd6, 0x3fa39a, 0xf0c850][Math.floor((Math.atan2(y - 10.5, x - 10.5) + 3.15) * 1.27) & 3] : null;
  });
  def('ramp', 18, 28, 12, (x, y, z) => x < 1 || x > 16 || y < 1 ? null : z < (y - 1) * 0.42 ? (z + 1 >= (y - 1) * 0.42 ? (y % 4 === 0 ? 0x8a6238 : x === 1 || x === 16 ? 0xd8363e : 0xb08a5a) : y === 27 || x === 1 || x === 16 ? 0x7a5230 : 0x5a3d22) : null);
  def('board', 16, 4, 15, (x, y, z) => z < 6 ? ((x === 2 || x === 13) && y === 2 ? 0x6b4a2a : null) : y < 1 || y > 2 ? null : z === 6 || z === 14 || x === 0 || x === 15 ? 0xffcf5c : Math.abs(x - 7.5) + Math.abs(z - 10) < 3.6 ? 0xffcf5c : 0x8a3ad0);   // a bonus board: purple with a gold diamond
  def('speedcam', 5, 5, 16, (x, y, z) => z < 11 ? (x === 2 && y === 2 ? 0x9aa0ad : null) : z < 15 ? (y === 4 && x > 0 && x < 4 && z > 11 && z < 14 ? 0x23232b : 0xf0b429) : null);
}
// a car knocks these over; everything else is solid
const OR_SOFT = new Set(['oak', 'birch', 'poplar', 'apple', 'yucca', 'fir', 'sfir', 'spruce', 'sspruce', 'bush', 'cactus', 'barrel', 'agave', 'palm', 'scrub', 'fern', 'reeds', 'flowers', 'snag', 'ssnag', 'umbrella', 'lamp', 'lantern', 'teabush', 'ember', 'mailbox', 'lavender', 'sunflower', 'bamboo', 'blossom', 'wisteria', 'shroom', 'shroom_b', 'crystal', 'crystal_p', 'bale', 'crate', 'speedcam', 'board', 'rock', 'srock', 'rock_sand', 'stump', 'logpile']);

// The sun stands up and to the left of the screen, wherever a thing happens to face. So a model keeps its voxels, and is
// shaded once for each of OR_LIGHTS directions the sun can lie in from its own point of view (orLit): every voxel on the
// surface gets a normal from which of its neighbours are missing, and one of four tones from how squarely that faces the
// sun, warm in the light and blue in the shade. That is what gives a crown, a roof or a rock its lit side and its dark one.
const OR_LIGHTS = 24, OR_TONES = [[0.56, 0.64, 0.86], [0.8, 0.85, 0.95], [1.02, 1.02, 0.98], [1.22, 1.17, 0.9]];
// A model's slices for one sun are kept side by side on a single sheet (a browser copes badly with thousands of small
// canvases, well with a few large ones), each with a clear pixel round it; orSlice draws one of them.
function orSheet(m, reuse) {
  const cols = Math.ceil(Math.sqrt(m.H)), cw = m.W + 2, ch = m.L + 2, c = reuse ? reuse.c : mkCanvas(cols * cw, Math.ceil(m.H / cols) * ch), g = c.getContext('2d');
  return { c, g, cols, cw, ch, img: g.createImageData(c.width, c.height) };
}
const orSlice = (ctx, A, m, z) => ctx.drawImage(A.c, 1 + (z % A.cols) * A.cw, 1 + (z / A.cols | 0) * A.ch, m.W, m.L, -m.W / 2, -m.L / 2, m.W, m.L);
function orShadeVox(m, k, reuse) {
  const { W, L, H, vox } = m, a = -3 * Math.PI / 4 - k / OR_LIGHTS * Math.PI * 2, lx = Math.cos(a) * 0.72, ly = Math.sin(a) * 0.72, lz = 0.69, A = orSheet(m, reuse), d8 = A.img.data, AW = A.c.width;
  const at = (x, y, z) => z < 0 ? 1 : x < 0 || y < 0 || x >= W || y >= L || z >= H ? 0 : vox[(z * L + y) * W + x];
  for (let z = 0; z < H; z++) {
    const base = 0.84 + 0.18 * z / Math.max(1, H - 1), ox = 1 + (z % A.cols) * A.cw, oy = 1 + (z / A.cols | 0) * A.ch;
    for (let y = 0; y < L; y++) for (let x = 0; x < W; x++) {
      const col = vox[(z * L + y) * W + x]; if (!col) continue;
      let nx = 0, ny = 0, nz = 0;
      for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy || dz) && !at(x + dx, y + dy, z + dz)) { nx += dx; ny += dy; nz += dz; }
      const n = Math.hypot(nx, ny, nz), d = n > 0.5 ? (nx * lx + ny * ly + nz * lz) / n : 0.3, T = OR_TONES[d > 0.62 ? 3 : d > 0.2 ? 2 : d > -0.3 ? 1 : 0];
      const i = ((oy + y) * AW + ox + x) * 4; d8[i] = Math.min(255, (col >> 16 & 255) * T[0] * base); d8[i + 1] = Math.min(255, (col >> 8 & 255) * T[1] * base); d8[i + 2] = Math.min(255, (col & 255) * T[2] * base); d8[i + 3] = 255;
    }
  }
  A.g.putImageData(A.img, 0, 0); A.img = null; return A;
}
// Only a few suns' worth of slices are kept per model, and the canvases of the one dropped are painted over for the new
// one: a thing that turns (or a wood full of trees each facing its own way) would otherwise leave thousands behind it.
function orLit(m, rot) {
  const k = ((Math.round(rot / (Math.PI * 2) * OR_LIGHTS) % OR_LIGHTS) + OR_LIGHTS) % OR_LIGHTS;
  let S = m.lit.get(k);
  if (!S) { let old = null; if (m.lit.size >= m.cap) { const k0 = m.lit.keys().next().value; old = m.lit.get(k0); m.lit.delete(k0); } m.lit.set(k, S = m.rs ? orShadeSurf(m, k, old) : orShadeVox(m, k, old)); }
  return S;
}
// ---------- twice the detail ----------
// The screen shows OR_RS pixels to the unit, so every model is wanted with OR_RS times the voxels each way. Those are big
// (a giant oak is over half a million cells), so they are made a slice at a time in the background (orWork, a few ms a
// frame) and the coarse model stands in until its fine one is ready. A model with a formula (OR_SCALERS) is simply drawn
// again finer; any other is rounded off from its coarse voxels, so its edges are smoother though its details are no smaller.
// Only the voxels on the surface are kept (where in the slice, colour, normal): the rest can never be seen.
const OR_RS = 2, orJobs = [];
function orWork(ms) { const t = performance.now(); while (orJobs.length && performance.now() - t < ms) if (orJobs[0].next().done) orJobs.shift(); }
function orHi(m) { if (m.rs) return m; if (m.hi) return m.hi; if (!m.job) { m.job = 1; orJobs.push(orHiJob(m)); } return null; }
function* orHiJob(m) {
  const R = OR_RS, W = m.W * R, L = m.L * R, H = m.H * R, vox = new Uint32Array(W * L * H), fn = m.name && OR_SCALERS[m.name] ? OR_SCALERS[m.name]((m.k || 1) * R) : null, lo = m.vox, w = m.W, l = m.L, h = m.H;
  const sx = W / (m.bw || w), sy = L / (m.bl || l), sz = H / (m.bh || h), fine = !fn && m.fine, fn0 = !fn && !fine && m.fn0;
  const at0 = (x, y, z) => x < 0 || y < 0 || z < 0 || x >= w || y >= l || z >= h ? 0 : lo[(z * l + y) * w + x];
  // With no formula of its own, a model's coarse function is asked again about the middle of each fine voxel, which lies
  // between the voxels it was written for. Anything it draws by comparing distances comes out truly finer: curves,
  // slopes, grain. Its colour is asked for a quarter-voxel away, where every other fine voxel lands on a whole number,
  // so stripes and courses written as `z % 3` come out at half the width. What it draws only AT whole numbers
  // (`z === 6`) cannot be found between them: a coarse voxel none of whose eight fine ones turned up is kept as it was,
  // and so is anything deep inside the coarse model.
  const snap = (v, k) => { const c = v / k, r = Math.round(c); return Math.abs(c - r) * k < 0.5 ? r : c; };
  const ask = (x, y, z) => { try { const c = fn0(x, y, z); return c == null || c !== c || typeof c !== 'number' ? 0 : c || 0x010101; } catch (e) { return 0; } };
  const round = fn0 ? new Uint32Array(W * L * H) : null, deep = fn0 ? new Uint8Array(W * L * H) : null;
  for (let z = 0; z < H; z++) {
    for (let y = 0; y < L; y++) for (let x = 0; x < W; x++) {
      const i = (z * L + y) * W + x; let col = 0;
      if (fn || fine) { const c = fn ? fn(x, y, z) : fine((x + 0.5) / sx, (y + 0.5) / sy, (z + 0.5) / sz); col = c == null ? 0 : c || 0x010101; }
      else {                                                          // how much of the coarse model surrounds this point; its colour from the nearest solid cell
        const u = (x + 0.5) / R - 0.5, v = (y + 0.5) / R - 0.5, t = (z + 0.5) / R - 0.5, x0 = Math.floor(u), y0 = Math.floor(v), z0 = Math.floor(t), fx = u - x0, fy = v - y0, fz = t - z0; let occ = 0, bw = 0;
        for (let q = 0; q < 8; q++) { const c = at0(x0 + (q & 1), y0 + (q >> 1 & 1), z0 + (q >> 2)); if (!c) continue; const wt = (q & 1 ? fx : 1 - fx) * (q & 2 ? fy : 1 - fy) * (q & 4 ? fz : 1 - fz); occ += wt; if (wt > bw) { bw = wt; col = c; } }
        if (occ < 0.4) col = 0;
        if (fn0) { round[i] = col; deep[i] = occ > 0.97 ? 1 : 0; col = ask((x + 0.5) / sx - 0.5, (y + 0.5) / sy - 0.5, (z + 0.5) / sz - 0.5); if (col) col = ask(snap(x, sx), snap(y, sy), snap(z, sz)) || col; }
      }
      vox[i] = col;
    }
    yield;
  }
  if (fn0) {
    for (let z = 0; z < h; z++) { for (let y = 0; y < l; y++) for (let x = 0; x < w; x++) {
      const c = lo[(z * l + y) * w + x]; if (!c) continue;
      let n = 0; for (let q = 0; q < 8; q++) if (vox[((z * R + (q >> 2)) * L + y * R + (q >> 1 & 1)) * W + x * R + (q & 1)]) n++;
      if (!n) for (let q = 0; q < 8; q++) vox[((z * R + (q >> 2)) * L + y * R + (q >> 1 & 1)) * W + x * R + (q & 1)] = c;
    } if (!(z & 7)) yield; }
    for (let i = 0; i < vox.length; i++) if (!vox[i] && deep[i]) vox[i] = round[i];
    yield;
  }
  const at = (x, y, z) => z < 0 ? 1 : x < 0 || y < 0 || x >= W || y >= L || z >= H ? 0 : vox[(z * L + y) * W + x];
  const idx = [], col = [], nrm = [], zs = new Uint32Array(H + 1), top = new Uint8Array(W * L);
  for (let z = 0; z < H; z++) {
    zs[z] = idx.length;
    for (let y = 0; y < L; y++) for (let x = 0; x < W; x++) {
      const i = (z * L + y) * W + x, c = vox[i]; if (!c) continue;
      top[y * W + x] = 1;
      if (x > 0 && x < W - 1 && y > 0 && y < L - 1 && z < H - 1) { const u = i + W * L; if (vox[u] && vox[u - 1] && vox[u + 1] && vox[u - W] && vox[u + W] && vox[u - W - 1] && vox[u - W + 1] && vox[u + W - 1] && vox[u + W + 1]) continue; }   // roofed over by the slice above: never seen
      let nx = 0, ny = 0, nz = 0;
      for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy || dz) && !at(x + dx, y + dy, z + dz)) { nx += dx; ny += dy; nz += dz; }
      idx.push(y * W + x); col.push(c); nrm.push(nx, ny, nz);
    }
    yield;
  }
  zs[H] = idx.length;
  const shadow = mkCanvas(W, L), sg = shadow.getContext('2d'), img = sg.createImageData(W, L), px = new Uint32Array(img.data.buffer);
  for (let i = 0; i < W * L; i++) if (top[i]) px[i] = 0xff40241c;       // #1c2440, as the coarse models' shadows
  sg.putImageData(img, 0, 0);
  m.hi = { W, L, H, rs: R, lo: m, idx: Uint32Array.from(idx), col: Uint32Array.from(col), nrm: Int8Array.from(nrm), zs, shadow, lit: new Map(), cap: W * L * H > 60000 ? 2 : OR_LIGHTS };
}
function orShadeSurf(m, k, reuse) {
  const { W, H, idx, col, nrm, zs } = m, a = -3 * Math.PI / 4 - k / OR_LIGHTS * Math.PI * 2, lx = Math.cos(a) * 0.72, ly = Math.sin(a) * 0.72, lz = 0.69, A = orSheet(m, reuse), d8 = A.img.data, AW = A.c.width;
  for (let z = 0; z < H; z++) {
    const base = 0.84 + 0.18 * z / Math.max(1, H - 1), ox = 1 + (z % A.cols) * A.cw, oy = 1 + (z / A.cols | 0) * A.ch;
    for (let j = zs[z]; j < zs[z + 1]; j++) {
      const nx = nrm[j * 3], ny = nrm[j * 3 + 1], nz = nrm[j * 3 + 2], n = Math.hypot(nx, ny, nz), d = n > 0.5 ? (nx * lx + ny * ly + nz * lz) / n : 0.3, T = OR_TONES[d > 0.62 ? 3 : d > 0.2 ? 2 : d > -0.3 ? 1 : 0], cl = col[j], q = idx[j], i = ((oy + (q / W | 0)) * AW + ox + q % W) * 4;
      d8[i] = Math.min(255, (cl >> 16 & 255) * T[0] * base); d8[i + 1] = Math.min(255, (cl >> 8 & 255) * T[1] * base); d8[i + 2] = Math.min(255, (cl & 255) * T[2] * base); d8[i + 3] = 255;
    }
  }
  A.g.putImageData(A.img, 0, 0); A.img = null; return A;
}

// ---------- baking: one small canvas per horizontal slice, plus a silhouette for the shadow ----------
function orBake(W, L, H, fn) {
  const vox = new Uint32Array(W * L * H), shadow = mkCanvas(W, L), sg = shadow.getContext('2d'), img = sg.createImageData(W, L), px = new Uint32Array(img.data.buffer);
  for (let z = 0; z < H; z++) for (let y = 0; y < L; y++) for (let x = 0; x < W; x++) { const col = fn(x, y, z); if (col != null) { vox[(z * L + y) * W + x] = col || 0x010101; px[y * W + x] = 0xff40241c; } }
  sg.putImageData(img, 0, 0);
  return { W, L, H, vox, shadow, lit: new Map(), cap: W * L * H > 6000 ? 3 : OR_LIGHTS };
}
const orBaked = {};
const orModel = name => orBaked[name] || (orBaked[name] = Object.assign(orBake(MODEL_DEFS[name].W, MODEL_DEFS[name].L, MODEL_DEFS[name].H, MODEL_DEFS[name].fn), { name, k: 1, fn0: MODEL_DEFS[name].fn, fine: OR_FINE[name], bw: MODEL_DEFS[name].W, bl: MODEL_DEFS[name].L, bh: MODEL_DEFS[name].H }));
const orLook = (kind, season) => orModel(orLookName(kind, season));
function orModelS(name, k) {                                          // the same model at k times the size
  if (!k || k === 1) return orModel(name);
  const key = name + '@' + k; if (orBaked[key]) return orBaked[key];
  const d = MODEL_DEFS[name], W = Math.max(3, Math.round(d.W * k)), L = Math.max(3, Math.round(d.L * k)), H = Math.max(2, Math.round(d.H * k));
  const fn = OR_SCALERS[name] ? OR_SCALERS[name](k) : (x, y, z) => d.fn(Math.min(d.W - 1, (x + 0.5) * d.W / W | 0), Math.min(d.L - 1, (y + 0.5) * d.L / L | 0), Math.min(d.H - 1, (z + 0.5) * d.H / H | 0));
  return orBaked[key] = Object.assign(orBake(W, L, H, fn), { name, k, fn0: d.fn, fine: OR_FINE[name], bw: d.W, bl: d.L, bh: d.H });
}
const orLookS = (kind, season, k) => orModelS(orLookName(kind, season), k);
// what is left of anything you drive through: a low heap of stone and splintered timber
def('rubble', 16, 16, 5, (x, y, z) => { const d = Math.hypot(x - 7.5, y - 7.5), h = (0.25 + noise3(x >> 1, y >> 1, 3) * 0.75) * 5.5 * (1 - d / 8.5); return d < 8 && z < h ? (noise3(x >> 1, y, 9) > 0.86 ? 0x8a6238 : noise3(x, y, z) > 0.5 ? 0xa39a92 : 0x7f766f) : null; });
// The built landmarks again as formulas over real coordinates, with masonry in courses, doors, windows, railings and sails.
{ const course = (t, Z, c, h = 1.5, w = 3) => Z % h < 0.2 || (t + ((Z / h | 0) & 1) * w / 2 + 99) % w < 0.2 ? orShade(c, 0.8) : c;   // blocks laid in staggered courses, `t` along the wall
  OR_FINE.lighthouse = (X, Y, Z) => {
    const dx = X - 9, dy = Y - 9, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
    if (Z < 34) {
      const R = 7 - (Z - 0.5) * 0.085; if (d >= R) return null;
      if (Z < 1.3) return 0x8a867c;
      if (d > R - 1.1 && dy > 0) {
        if (Z < 4.8 - dx * dx * 0.5 && Math.abs(dx) < 1.6) return Math.abs(dx) > 1.2 || Z > 4.3 - dx * dx * 0.5 ? 0xf4f1e6 : dx > 0.5 && Math.abs(Z - 2.4) < 0.25 ? 0xffe27a : 0x5a3d22;
        for (const c of [11, 20, 28.5]) if (Math.abs(dx) < 0.95 && Math.abs(Z - c) < 1.35) return Math.abs(dx) > 0.6 || Math.abs(Z - c) > 1 ? 0xf4f1e6 : 0x30384a;
      }
      const band = (Z / 6 | 0) & 1 ? 0xd8363e : 0xf4f1e6; return Z % 6 < 0.2 || Z % 1.5 < 0.14 ? orShade(band, 0.86) : band;
    }
    if (Z < 36) return d < 6 ? (Z > 35.5 ? 0x3a4458 : 0x30384a) : null;
    if (d > 5.5 && d < 6 && Z < 37.5) return Z > 37.1 || (a * 7 + 50) % 1 < 0.22 ? 0x30384a : null;                        // gallery rail
    if (Z < 42) return d < 3.4 ? (d > 2.6 ? ((a * 2.55 + 50) % 1 < 0.2 || Z < 36.5 || Z > 41.5 ? 0x30384a : 0xffe9a0) : d < 1.3 ? 0xfff8d8 : 0xffeeb4) : null;
    return d < (46 - Z) * 1.1 ? ((a * 2.55 + 50) % 1 < 0.14 ? 0xb02a32 : 0xd8363e) : null;
  };
  OR_FINE.windmill = (X, Y, Z) => {
    const dx = X - 13, dy = Y - 13, d = Math.hypot(dx, dy), dz = Z - 24.5, p = (dx + dz) * 0.7071, q = (dx - dz) * 0.7071;
    if (Y >= 19.4 && Y < 22 && Math.hypot(dx, dz) < 1.3) return 0x3a2a22;                                                 // the hub
    if (Y >= 20 && Y < 21.5 && Math.hypot(dx, dz) < 12) {                                                                // four sails: a spar, and cloth on battens to one side of it
      if (Y < 20.7 && (Math.abs(q) < 0.42 || Math.abs(p) < 0.42)) return 0x8a6238;
      const cloth = (along, across) => Math.abs(along) > 2.6 && Math.abs(along) < 11.6 && across * Math.sign(along) > 0.42 && across * Math.sign(along) < 2.6;
      if (Y >= 20.7 && (cloth(p, q) || cloth(q, -p))) { const along = Math.abs(cloth(p, q) ? p : q); return along % 1.5 < 0.26 ? 0xa88050 : 0xf4f1e6; }
    }
    if (Z < 24) {
      const R = 7 - (Z - 0.5) * 0.1; if (d >= R) return null;
      if (d > R - 1.1 && dy > 0) {
        if (Math.abs(dx) < 1.8 && Z < 5.6 - dx * dx * 0.45) return Math.abs(dx) > 1.4 || Z > 5.1 - dx * dx * 0.45 ? 0x8a867c : (dx + 9) % 0.9 < 0.16 ? 0x4a3018 : 0x5a3d22;
        for (const c of [12, 18]) if (Math.abs(dx) < 1 && Math.abs(Z - c) < 1.3) return Math.abs(dx) > 0.65 || Math.abs(Z - c) > 0.95 || Math.abs(dx) < 0.1 ? 0x8a867c : 0x30384a;
      }
      return Z < 1.2 ? 0x9a968c : course(Math.atan2(dy, dx) * R, Z, noise3(X * 2 | 0, Y * 2 | 0, Z * 2 | 0) > 0.78 ? 0xc8bfa8 : 0xd8cfb8);
    }
    return Math.hypot(d, (Z - 23.5) * 1.2) < 5.4 ? ((Z * 2 | 0) & 1 ? 0x5a4a3a : 0x4c3e30) : null;                         // shingled cap
  };
  OR_FINE.castle = (X, Y, Z) => {
    const ax = Math.abs(X - 23), ay = Math.abs(Y - 23), xi = X | 0, yi = Y | 0, n = noise3(X * 2 | 0, Y * 2 | 0, Z * 2 | 0);
    const stone = t => n > 0.93 ? 0x6f8a5a : course(t, Z, n > 0.62 ? 0x8a867c : 0x9a968c);
    const td = Math.hypot(ax - 18, ay - 18), th = X < 22.5 && Y < 22.5 ? 13 : 21;
    if (td < 5.5) {
      const ta = Math.atan2(ay - 18, ax - 18), t = ta * 5.5;
      if (Z < th) return td > 4.5 && Z > th - 7.5 && Z < th - 4 && (ta * 1.9 + 20) % 1 < 0.1 ? 0x23232b : stone(t);          // arrow slits
      return Z < th + 1.3 && td > 3.9 && (ta * 2.5 + 20 | 0) & 1 ? stone(t) : null;                                       // battlements
    }
    const xw = ax > 16.5 && ax < 19.5 && ay < 18, yw = ay > 16.5 && ay < 19.5 && ax < 18;
    if (xw || yw) {
      const top = 12 - (noise3(xi >> 2, yi >> 2, 5) > 0.68 ? 7 : 0), t = xw ? Y : X, out = xw ? ax : ay;
      if (Y > 22.5 && ax < 3.2 && Z < 8.4 - ax * ax * 0.3) return ax > 2.6 || Z > 7.6 - ax * ax * 0.3 ? stone(Z) : null;     // the gate, arched
      return Z < top ? stone(t) : Z < top + 1.3 && out > 18.5 && (t / 1.5 | 0) & 1 ? stone(t) : null;
    }
    if (ax < 6 && ay < 6) {
      const h = 15 - (noise3(xi >> 1, yi >> 1, 9) > 0.6 ? 5 : 0), shell = ax > 4 || ay > 4;
      if (Z >= h) return null;
      if (!shell) return Z < 2 ? 0x8a867c : null;
      return Z > 5 && Z < 8.5 && Math.min(ax, ay) < 0.45 ? 0x23232b : stone(ax > ay ? Y : X);
    }
    return null;
  };
  OR_FINE.watchtower = (X, Y, Z) => {
    const dx = X - 8, dy = Y - 8, ax = Math.abs(dx), ay = Math.abs(dy), m = Math.max(ax, ay);
    if (Z < 24) {
      if (Math.abs(ax - 5) < 0.8 && Math.abs(ay - 5) < 0.8) return 0x6b4a2a;
      const onX = Math.abs(ay - 5) < 0.32 && ax < 5, onY = Math.abs(ax - 5) < 0.32 && ay < 5; if (!onX && !onY) return null;
      const t = (onX ? dx : dy) + 5, u = Z % 8;
      return u > 7.2 || Math.abs(u - t * 0.72) < 0.34 || Math.abs(u - (10 - t) * 0.72) < 0.34 ? 0x5a3d22 : null;            // rails and cross-braces
    }
    if (Z < 30) {
      if (m > 6.6) return m < 7.4 && Z < 26.3 && (Z < 24.5 || Z > 25.9 || Math.min(ax, ay) % 2 < 0.35) ? 0x7a5230 : null;   // a catwalk with a rail
      if (Z < 25) return (X * 1.0) % 1.4 < 0.2 ? 0x6a4628 : 0x7a5230;
      if (m <= 5.6) return null;
      const t = Math.min(ax, ay);
      if (Z > 26.1 && Z < 29) return t > 5.2 || t % 2.2 < 0.22 || Z < 26.4 || Z > 28.7 ? 0x5a3d22 : 0xbfe8ff;               // windows all round
      return (ax > ay ? Y : X) % 1.2 < 0.18 ? 0x7a5230 : 0x8a6238;
    }
    return m < 8 - (Z - 30) * 2 ? ((Z * 2 | 0) & 1 ? 0x3d6b3a : 0x335c31) : null;
  };
  OR_FINE.wizard = (X, Y, Z) => {
    const dx = X - 10, dy = Y - 10, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx), k = Z - 34;
    const stone = () => course(a * 5, Z, noise3(X * 2 | 0, Y * 2 | 0, Z * 2 | 0) > 0.78 ? 0xb8b0c8 : 0xd4cce0, 1.5, 2.6);
    if (Z < 26) {
      const R = 5.5 - (Z - 0.5) * 0.05; if (d >= R) return null;
      if (d > R - 1.1) {
        if (dy > 3 && Math.abs(dx) < 1.6 && Z < 5.6 - dx * dx * 0.5) return Math.abs(dx) > 1.25 || Z > 5.1 - dx * dx * 0.5 ? 0xffe27a : dx > 0.5 && Math.abs(Z - 2.5) < 0.25 ? 0xffe27a : 0x6a3fa0;
        if (dy > 3 && Math.abs(dx) < 1.4 && Z > 8.2 && Z < 12.8 - dx * dx * 0.5) return Math.abs(dx) > 1.05 || Z < 8.6 || Math.abs(dx) < 0.1 || Math.abs(Z - 10.4) < 0.1 ? 0x7a6a8a : 0xffe9a0;
        if (Z > 13 && (a + Z * 0.33 + 60) % 2.0944 < 0.24 && Z % 4.4 < 1.5) return 0xffe9a0;                              // small lights up the winding stair
      }
      return Z < 1.2 ? 0x9a94a8 : stone();
    }
    if (Z < 34) {
      if (d >= 4.2 + Math.sin((Z - 26) / 8 * Math.PI) * 3.2) return null;
      if (Z > 28.8 && Z < 31.4 && d > 5 && (Math.abs(dx) < 1.5 || Math.abs(dy) < 1.5)) return Math.min(Math.abs(dx), Math.abs(dy)) > 1.15 || Z < 29.15 || Z > 31.05 ? 0x7a6a8a : 0xffe9a0;
      return (a * 3.82 + 40) % 1 < 0.1 ? 0x8a80a0 : stone();
    }
    const r = Math.hypot(dx - k * 0.2, dy); if (r >= 8.2 - k * 0.6) return null;
    if (k >= 13) return 0xffe27a;
    return k < 0.7 ? 0x4a2a78 : noise3(X | 0, Y | 0, Z | 0) > 0.955 ? 0xffe27a : Z % 4 < 1 ? 0x5a3590 : 0x7d4fb8;            // a brim, bands, and a few stars
  };
}

// ---------- vehicles: a body style, a paint job, and how crumpled each end is (0 to 3) ----------
const OR_PAINTS = [['Signal red', 0xd8363e], ['Sky blue', 0x3d7dd8], ['Forest', 0x3f9a5b], ['Sunflower', 0xf0b429], ['Pearl', 0xe8eaf0], ['Graphite', 0x4a4d5a], ['Tangerine', 0xf07a2a], ['Violet', 0x8a5ad0]];
// Bodies the shared car builder cannot make: [width, length, height, paint => model function]. The nose is at +y.
const orSpoked = (y, z) => ((y >= 3 && y <= 9) || (y >= 19 && y <= 25)) && Math.hypot(y - (y < 14 ? 6 : 22), z - 3) < 3.4 ? (Math.hypot(y - (y < 14 ? 6 : 22), z - 3) < 1.2 ? 0xf0c860 : 0x5a3d22) : null;   // a cartwheel seen side-on, at the front and the back
const OR_BODIES = {
  cart: [16, 28, 10, b => (x, y, z) => {                              // a farm cart with painted sides and a lantern on a pole
    const ax = Math.abs(x - 7.5);
    if (ax > 5.6) return orSpoked(y, z);
    if (y < 1 || y > 26) return null;
    if (z === 2 || z === 3) return 0x8a6238;
    if (z >= 4 && z <= 6) return ax > 4.5 || y === 1 || y === 26 ? (z === 6 ? orShade(b, 1.2) : b) : y > 19 && z === 4 ? 0xc8a070 : null;
    return z < 10 && ax < 0.8 && y === 25 ? (z === 9 ? 0xffe9a0 : 0x5a3d22) : null;
  }],
  haycart: [16, 28, 11, b => (x, y, z) => { const c = OR_BODIES.cart[3](b)(x, y, z); return c != null && !(z > 6) ? c : Math.hypot((x - 7.5) / 5.4, (y - 12) / 10, (z - 5) / 5.6) < 1 && z > 3 ? (noise3(x, y, z) > 0.5 ? 0xe6c458 : 0xd0ad45) : null; }],
  beetle: [16, 28, 9, b => (x, y, z) => {                             // a ladybird you ride in
    const dx = x - 7.5, ax = Math.abs(dx);
    if (z < 2) return ax > 5 && ax < 8 && y % 7 === 3 && y < 22 ? 0x23232b : ax < 5.5 && y > 2 && y < 24 && z === 1 ? 0x23232b : null;
    const shell = Math.hypot(dx / 7.6, (y - 11) / 11.2, (z - 1) / 7.6);
    if (shell < 1) return ax < 0.6 && z > 5 ? 0x23232b : Math.hypot(ax - 3.6, (y % 7) - 3.5) < 1.6 && shell > 0.7 ? 0x23232b : shell > 0.82 ? b : orShade(b, 0.8);
    return Math.hypot(dx / 4.6, (y - 23) / 4, (z - 3) / 3.4) < 1 ? (ax > 1.6 && ax < 3.4 && y > 24 && z > 3 ? 0xffffff : 0x2a2a33) : y > 25 && ax > 1 && ax < 2 && z < 7 && z > 4 ? 0x2a2a33 : null;
  }],
  pumpkin: [18, 28, 14, b => (x, y, z) => {                           // a coach grown from a pumpkin, on golden wheels
    const dx = x - 8.5, ax = Math.abs(dx), dy = y - 13.5;
    if (ax > 6.6) return orSpoked(y, z) != null ? 0xf0c860 : null;
    const r = Math.hypot(dx / 8.6, dy / 10.5, (z - 7) / 6.2);
    if (r < 1 && z > 1) return ax > 7 && Math.abs(dy) < 2.5 && z > 5 && z < 9 ? 0xffe9a0 : y > 22 && ax < 2 && z > 5 && z < 9 ? 0xbfe8ff : Math.sin(Math.atan2(dx, z - 7) * 7) > 0.75 ? orShade(b, 0.78) : b;
    return z >= 12 && Math.hypot(dx - (z - 12), dy) < 1.3 ? 0x4c9a52 : null;
  }],
  snail: [16, 30, 17, b => (x, y, z) => {                             // a snail with its house on its back
    const dx = x - 7.5, ax = Math.abs(dx);
    if (z < 4) return y > 0 && y < 29 && ax < 4.6 - (y > 24 ? (y - 24) * 0.5 : 0) - (3 - z) * 0.4 ? (z === 0 ? 0xd8c8a8 : 0xf0e4c8) : null;
    if (y > 24 && y < 28 && Math.abs(ax - 2) < 0.7 && z < 10) return z === 9 ? 0x23232b : 0xf0e4c8;                        // eye stalks
    const r = Math.hypot(y - 12, z - 9.5);
    if (r < 8.4 && ax < 5.2 * Math.sqrt(1 - (r / 8.4) * (r / 8.4)) + 0.6) return ax > 3.6 && r < 2.2 ? 0xffe9a0 : (Math.floor(r * 0.8 + Math.atan2(z - 9.5, y - 12) * 0.5) & 1) ? b : orShade(b, 0.72);
    return null;
  }],
  turtle: [20, 30, 12, b => (x, y, z) => {                            // a tortoise with a garden growing on its shell
    const dx = x - 9.5, ax = Math.abs(dx), dy = y - 14;
    if (z < 3) return Math.abs(ax - 7) < 2 && Math.abs(Math.abs(dy) - 8) < 2.4 ? 0x7a9a5a : ax < 7 && Math.abs(dy) < 11 && z === 2 ? 0xc8b878 : null;
    if (y > 25) return Math.hypot(dx / 3, (y - 27) / 3, (z - 4) / 2.6) < 1 ? (ax > 1 && y > 28 && z > 4 ? 0x23232b : 0x8aae6a) : null;
    const r = Math.hypot(dx / 9, dy / 12, (z - 2) / 7.4);
    if (r < 1) return r > 0.86 ? (noise3(x, y, z) > 0.86 ? [0xf8a8c8, 0xfff0a0, 0xffffff][(x + y) % 3] : noise3(x, y, 5) > 0.5 ? 0x6cc86a : 0x56b05a) : (Math.floor(ax / 3) + Math.floor((dy + 12) / 4)) & 1 ? b : orShade(b, 0.8);
    return z >= 9 && Math.hypot(dx + 3, dy + 2, z - 10.5) < 1.9 ? 0xf8b8d0 : null;
  }],
  walker: [18, 24, 27, b => (x, y, z) => {                            // a cottage that got up and walked
    const dx = x - 8.5, ax = Math.abs(dx), dy = y - 11.5, ay = Math.abs(dy);
    if (z < 2) return Math.abs(ax - 4) < 2.6 && dy > -4 && dy < 8 ? 0xe0a030 : null;                                     // feet
    if (z < 10) return Math.abs(ax - 4) < 1 && ay < 1 ? 0xe0a030 : null;                                                   // legs
    if (z < 18) return ax < 7.5 && ay < 8.5 ? (ax > 6.4 || ay > 7.4 ? (dy > 0 && ay > 7.4 && ax < 1.6 && z < 15 ? 0x6b4428 : z > 12 && z < 16 && (ay > 7.4 ? Math.round(ax) % 4 === 3 : Math.round(ay) % 4 === 2) ? 0xffe9a0 : z === 10 || z === 17 ? 0x7a5234 : 0xf7edd6) : z === 10 ? 0x8a6238 : null) : null;
    const k = z - 18; return ay < 9.5 - k * 1.2 && ax < 8.5 ? ((k & 1) ? b : orShade(b, 0.84)) : ax > 3.5 && ax < 5.5 && ay < 1 && z < 26 ? 0xb5603a : null;
  }],
  teapot: [18, 28, 15, b => (x, y, z) => {                            // a teapot on wheels, spout forward
    const dx = x - 8.5, ax = Math.abs(dx), dy = y - 13;
    if (z < 3) return ax > 5 && ax < 7.6 && Math.abs(Math.abs(dy) - 6) < 2.4 && Math.hypot(Math.abs(dy) - 6, z - 1.5) < 2.4 ? 0x5a3d22 : null;
    const r = Math.hypot(dx / 8, dy / 9, (z - 7.5) / 5.6);
    if (r < 1) return z === 7 || z === 8 ? 0xffe27a : r > 0.8 ? b : orShade(b, 0.85);
    if (ax < 1.3 && dy > 8 && dy < 14 && Math.abs(z - (4 + (dy - 8) * 1.1)) < 1.5) return orShade(b, 1.15);                // spout
    if (ax < 1 && dy < -8 && Math.abs(Math.hypot(dy + 10, z - 8) - 3.4) < 0.9) return orShade(b, 1.15);                    // handle
    return z >= 13 && Math.hypot(dx, dy) < (z === 13 ? 3 : 1.4) ? 0xffe27a : null;
  }],
  cloud: [18, 28, 10, b => (x, y, z) => {                             // a small cloud with a comet's tail of colour
    const dx = x - 8.5;
    for (const [cx, cy, cz, r] of [[0, 20, 4, 5.6], [-3, 15, 4, 5], [3, 14, 4.5, 5.2], [0, 9, 4, 4.6], [-2, 5, 3.5, 3.4], [2, 3, 3, 2.6]]) if (Math.hypot(dx - cx, y - cy, (z - cz) * 1.25) < r) return z < 2 ? [0xf07a8a, 0xf8d040, 0x6cc8e8][(x / 3 | 0) % 3] : z > 5 ? 0xffffff : noise3(x, y, z) > 0.5 ? 0xf4f6ff : 0xe4eaf8;
    return y > 22 && y < 26 && Math.abs(Math.abs(dx) - 2) < 0.7 && z === 6 ? 0x4a3350 : null;
  }],
  caravan: [16, 44, 14, b => (x, y, z) => {                           // a travelling wagon with a barrel roof and a stovepipe
    const ax = Math.abs(x - 7.5);
    if (ax > 5.8) return ((y >= 5 && y <= 11) || (y >= 31 && y <= 37)) && Math.hypot(y - (y < 20 ? 8 : 34), z - 3) < 3.4 ? (Math.hypot(y - (y < 20 ? 8 : 34), z - 3) < 1.2 ? 0xf0c860 : 0x5a3d22) : null;
    if (y < 2 || y > 41 || z < 2) return null;
    if (z < 9) return ax > 4.6 || y === 2 || y === 41 ? (z > 4 && z < 8 && (ax > 4.6 ? y % 9 === 4 || y % 9 === 5 : ax < 1.5) ? 0xffe9a0 : z === 2 || z === 8 ? 0x7a5234 : 0xc89a5a) : null;
    return z < 13 && ax < 5.8 * Math.sqrt(Math.max(0, 1 - ((z - 8) / 5) * ((z - 8) / 5))) ? ((y / 4 | 0) & 1 ? b : orShade(b, 0.82)) : ax < 0.8 && y === 8 && z < 14 ? 0x4a4d5a : null;
  }],
};
for (const [name, [W, L, H, make]] of Object.entries(OR_BODIES)) def(name, W, L, H, make(0xf0b429));
// The same rides as formulas over real coordinates (paint => function), with what a voxel was too coarse for: wheels
// with spokes you can see through, planked and strapped sides, eyes with pupils, scutes, spirals, window frames.
const orWheel = (Y, Z, cy, cz, R, gold) => {
  const r = Math.hypot(Y - cy, Z - cz); if (r > R) return null;
  if (r < R * 0.3) return r < R * 0.12 ? 0x4a4d5a : gold ? 0xffe27a : 0xf0c860;
  if (r > R * 0.8) return r > R * 0.93 ? (gold ? 0xc89a30 : 0x3a3028) : gold ? 0xf0c860 : 0x5a3d22;
  return Math.abs(Math.sin(Math.atan2(Z - cz, Y - cy) * 4)) < 0.34 ? (gold ? 0xf0c860 : 0x8a6238) : null;
};
const orGrain = (X, Y, Z, a, b, t = 0.5) => noise3(X * 2 | 0, Y * 2 | 0, Z * 2 | 0) > t ? a : b;
const OR_RIDES = {
  cart: b => (X, Y, Z) => {
    const ax = Math.abs(X - 8);
    if (ax > 5.6) return ax < 7.7 ? orWheel(Y, Z, Y < 14 ? 6.5 : 22.5, 3.5, 3.45) : null;
    if (Z < 4 && Z > 3 && ax > 4.6 && (Math.abs(Y - 6.5) < 0.5 || Math.abs(Y - 22.5) < 0.5)) return 0x4a4d5a;        // axles
    if (Y < 1 || Y > 27) return null;
    if (Z >= 2 && Z < 4) return X % 2 < 0.2 || Z < 2.3 ? 0x6b4a2a : orGrain(X, Y, 3, 0x8a6238, 0x7e5830, 0.7);           // the bed, in planks
    if (Z >= 4 && Z < 7.5) {
      const end = Y < 2 || Y > 26;
      if (ax > 4.5 || end) {
        if (ax > 4.5 && end) return 0x7a5234;                                                                           // corner posts
        if (Z > 7) return null;
        if (!end && (Math.abs(Y - 8) < 0.3 || Math.abs(Y - 20) < 0.3)) return 0x4a4d5a;                                  // iron straps
        return Z > 6.45 ? orShade(b, 1.22) : Z % 1 < 0.2 ? orShade(b, 0.72) : b;
      }
      return Y > 19.5 && Z < 5.1 ? (Z > 4.7 ? 0xb5603a : 0xc8a070) : null;                                              // the seat
    }
    if (Math.hypot(X - 8, Y - 25.5) < 0.55 && Z < 8.6) return 0x5a3d22;                                                 // lantern pole
    { const r = Math.hypot(X - 8, Y - 25.5, (Z - 9.1) * 1.1); if (Z >= 8.4 && r < 1.05) return Z > 9.7 || Z < 8.6 ? 0x4a4d5a : r < 0.6 ? 0xfff6c8 : 0xffe9a0; }
    return null;
  },
  haycart: b => (X, Y, Z) => { const c = OR_RIDES.cart(b)(X, Y, Z); return c != null && Z <= 7.5 ? c : Math.hypot((X - 8) / 5.4, (Y - 12.5) / 10, (Z - 5.5) / 5.6) < 1 && Z > 3.5 ? (noise3(X * 2 | 0, Y | 0, Z * 2 | 0) > 0.88 ? 0xf6e08a : orGrain(X, Y, Z, 0xe6c458, 0xd0ad45)) : null; },
  beetle: b => (X, Y, Z) => {
    const dx = X - 8, ax = Math.abs(dx);
    if (Z < 2) return ax > 5 && ax < 8 && Y < 22 && Math.abs(((Y + 0.5) % 7) - 4) < 0.4 && Z < 1.4 + (8 - ax) * 0.2 ? 0x23232b : ax < 5.5 && Y > 3 && Y < 24 && Z >= 1 ? 0x23232b : null;   // six legs
    const shell = Math.hypot(dx / 7.6, (Y - 11.5) / 11.2, (Z - 1.5) / 7.6);
    if (shell < 1) {
      if (ax < 0.32 && Z > 5) return 0x23232b;                                                                          // where the wing cases meet
      if (shell > 0.7 && Math.hypot(ax - 3.6, (Y % 7) - 4) < 1.6) return 0x23232b;                                       // spots
      if (shell > 0.9 && Math.hypot(dx + 2.6, Y - 8, Z - 7.4) < 1.5) return orShade(b, 1.32);                             // a shine on the shell
      return shell > 0.82 ? b : orShade(b, 0.8);
    }
    if (Math.hypot(dx / 4.6, (Y - 23.5) / 4, (Z - 3.5) / 3.4) < 1) return ax > 1.5 && ax < 3.5 && Y > 24.6 && Z > 3.4 ? (Math.hypot(ax - 2.5, Z - 4.6) < 0.5 && Y > 25.6 ? 0x16161c : 0xffffff) : 0x2a2a33;
    return Y > 25.5 && Y < 26.4 && Math.abs(ax - 1.5 - (Z - 5) * 0.4) < 0.4 && Z < 8 && Z > 4.5 ? 0x2a2a33 : null;           // feelers
  },
  pumpkin: b => (X, Y, Z) => {
    const dx = X - 9, ax = Math.abs(dx), dy = Y - 14;
    if (ax > 6.6) return ax < 8.4 ? orWheel(Y, Z, Y < 14 ? 6.5 : 22.5, 3.5, 3.45, true) : null;
    const r = Math.hypot(dx / 8.6, dy / 10.5, (Z - 7.5) / 6.2);
    if (r < 1 && Z > 1.5) {
      if (ax > 6.3 && Math.abs(dy) < 2.9 && Z > 5.1 && Z < 9.9) return Math.abs(dy) > 2.4 || Z < 5.6 || Z > 9.4 || Math.abs(dy) < 0.16 ? 0xf0c860 : 0xffe9a0;   // gilt-framed windows
      if (Y > 22.5 && ax < 2.2 && Z > 5.2 && Z < 9.7) return ax > 1.8 || Z < 5.6 || Z > 9.3 ? 0xf0c860 : 0xbfe8ff;
      const rib = Math.sin(Math.atan2(dx, Z - 7.5) * 7);
      return rib > 0.82 ? orShade(b, 0.7) : rib > 0.6 ? orShade(b, 0.86) : rib < -0.7 ? orShade(b, 1.1) : b;
    }
    if (Z >= 12.5) return Math.hypot(dx - (Z - 12.5) * 0.9, dy) < 1.25 - (Z - 12.5) * 0.25 ? (Z % 0.75 < 0.2 ? 0x3a7f42 : 0x4c9a52) : Z < 13.2 && Math.hypot(dx + 2, dy - 1) < 2.2 ? 0x56b05a : null;   // stalk and a leaf
    return null;
  },
  snail: b => (X, Y, Z) => {
    const dx = X - 8, ax = Math.abs(dx);
    if (Z < 4) return Y > 0.5 && Y < 29.5 && ax < 4.6 - (Y > 24.5 ? (Y - 24.5) * 0.5 : 0) - (3.5 - Z) * 0.4 - (Y < 4 ? (4 - Y) * 0.6 : 0) ? (Z < 1 ? 0xd8c8a8 : orGrain(X, Y, Z, 0xf0e4c8, 0xe8dab8, 0.8)) : null;
    if (Y > 25 && Y < 28.2 && Z < 10.4) { const e = Math.hypot(ax - 2, Y - 26.6, Z - 9.6); if (e < 0.85) return e < 0.45 && Y > 26.5 ? 0x16161c : 0xffffff; if (Math.hypot(ax - 2, Y - 26.6) < 0.5 && Z < 9.4) return 0xf0e4c8; }   // eyes on stalks
    const r = Math.hypot(Y - 12.5, Z - 10);
    if (r < 8.4 && ax < 5.2 * Math.sqrt(1 - (r / 8.4) * (r / 8.4)) + 0.6) {
      if (ax > 3.6 && r < 2.3) return r > 1.8 ? 0x7a5234 : 0xffe9a0;                                                    // a lit window in the middle of the whorl
      const u = r * 0.8 + Math.atan2(Z - 10, Y - 12.5) * 0.5 + 9;
      return u % 1 < 0.16 ? orShade(b, 0.58) : (u | 0) & 1 ? b : orShade(b, 0.8);
    }
    return null;
  },
  turtle: b => (X, Y, Z) => {
    const dx = X - 10, ax = Math.abs(dx), dy = Y - 14.5;
    if (Z < 3) return Math.abs(ax - 7) < 2 && Math.abs(Math.abs(dy) - 8) < 2.4 ? (Z < 1 && (Y * 1.5 | 0) & 1 ? 0xe8e0c0 : 0x7a9a5a) : ax < 7 && Math.abs(dy) < 11 && Z >= 2 ? 0xc8b878 : null;
    if (Y > 26.5) return Math.hypot(dx / 3, (Y - 27.5) / 3, (Z - 4.5) / 2.6) < 1 ? (ax > 0.9 && ax < 2.2 && Y > 28.3 && Z > 4.4 && Z < 5.6 ? 0x16161c : Y > 29.6 && Z < 4.2 && Z > 3.8 ? 0x4a6a3a : 0x8aae6a) : null;
    const r = Math.hypot(dx / 9, dy / 12, (Z - 2.5) / 7.4);
    if (r < 1) {
      if (r > 0.86 && Z > 5) { const n = noise3(X * 2 | 0, Y * 2 | 0, Z * 2 | 0); return n > 0.9 ? [0xf8a8c8, 0xfff0a0, 0xffffff][(X * 2 + Y * 2 | 0) % 3] : n > 0.5 ? 0x6cc86a : 0x56b05a; }   // the garden
      const u = ax / 3, v = (dy + 12) / 4;
      return u % 1 < 0.1 || v % 1 < 0.08 ? orShade(b, 0.55) : ((u | 0) + (v | 0)) & 1 ? b : orShade(b, 0.8);                // scutes
    }
    return Z >= 9 && Math.hypot(dx + 3, dy + 2, Z - 11) < 1.9 ? (Math.hypot(dx + 3, dy + 2, Z - 12.2) < 0.7 ? 0xfff0a0 : 0xf8b8d0) : null;
  },
  walker: b => { const house = orBoxFine(17, 19, 8, { wall: 0xf7edd6, top: b, roof: 'gable', pitch: 1.2, beam: 0x7a5234, glass: 0xffe9a0, door: 0x6b4428 }); return (X, Y, Z) => {
    const dx = X - 9, ax = Math.abs(dx), dy = Y - 12, ay = Math.abs(dy);
    if (Z < 2) return Math.abs(ax - 4) < 2.6 && dy > -4 && dy < 8 ? (dy > 6.6 && (ax * 1.5 | 0) & 1 ? 0xf4f1e6 : 0xe0a030) : null;   // feet, with claws
    if (Z < 10) return Math.hypot(ax - 4, dy) < (Math.abs(Z - 6) < 0.6 ? 1.35 : 0.95) ? (Z % 1.5 < 0.25 ? 0xc88a20 : 0xe0a030) : null;   // scaly legs with a knee
    if (ax > 3.5 && ax < 5.5 && ay < 1 && Z > 18 && Z < 26.5) return Z > 25.8 ? 0x7a3a22 : (Z / 0.75 | 0) & 1 ? 0xb5603a : 0xa4522e;   // chimney
    return house(dx + 8.5, dy + 9.5, Z - 10);
  }; },
  teapot: b => (X, Y, Z) => {
    const dx = X - 9, ax = Math.abs(dx), dy = Y - 13.5;
    if (Z < 3.2 && ax > 5 && ax < 7.6) return orWheel(Y, Z, 13.5 + (dy < 0 ? -6 : 6), 1.6, 2.4);
    const r = Math.hypot(dx / 8, dy / 9, (Z - 8) / 5.6);
    if (r < 1) {
      if (Z >= 7 && Z < 9) return Z < 7.25 || Z > 8.75 ? 0xc89a30 : Math.hypot(((Math.atan2(dy, dx) * 6 + 40) % 2) - 1, (Z - 8) * 1.4) < 0.55 ? orShade(b, 1.25) : 0xffe27a;   // a gilt band with a row of dots
      if (r > 0.9 && Math.hypot(dx + 3, dy - 3, Z - 11.4) < 1.6) return 0xffffff;                                          // glaze catching the light
      return r > 0.8 ? b : orShade(b, 0.85);
    }
    if (dy > 8 && dy < 14.5 && Math.hypot(ax, Z - 4.5 - (dy - 8) * 1.1) < 1.45 - (dy - 8) * 0.08) return dy > 13.9 ? 0x30384a : orShade(b, 1.15);   // spout
    if (ax < 0.9 && dy < -8 && Math.abs(Math.hypot(dy + 10, Z - 8.5) - 3.4) < 0.85) return orShade(b, 1.15);                // handle
    if (Z >= 13) return Math.hypot(dx, dy, (Z - 14.4) * 1.1) < 1.3 || (Z < 14 && Math.hypot(dx, dy) < 3.2 - (Z - 13) * 1.2) ? 0xffe27a : null;   // lid and knob
    return null;
  },
  cloud: b => (X, Y, Z) => {
    const dx = X - 9;
    for (const [cx, cy, cz, r] of [[0, 20.5, 4.5, 5.6], [-3, 15.5, 4.5, 5], [3, 14.5, 5, 5.2], [0, 9.5, 4.5, 4.6], [-2, 5.5, 4, 3.4], [2, 3.5, 3.5, 2.6]]) if (Math.hypot(dx - cx, Y - cy, (Z - cz) * 1.25) < r) return Z < 2 ? [0xf07a8a, 0xf8d040, 0x6cc8e8][(X / 1.5 | 0) % 3] : Z > 5.5 ? 0xffffff : orGrain(X, Y, Z, 0xf4f6ff, 0xe4eaf8);
    if (Y > 22 && Y < 26.5 && Z >= 6 && Z < 7.2) { const e = Math.hypot(Math.abs(dx) - 2, Y - 24.2); if (e < 0.9) return 0x4a3350; }   // eyes
    return null;
  },
  caravan: b => (X, Y, Z) => {
    const ax = Math.abs(X - 8);
    if (ax > 5.8) return ax < 7.8 ? orWheel(Y, Z, Y < 20 ? 8.5 : 34.5, 3.5, 3.45) : null;
    if (Math.hypot(X - 8, Y - 8.5) < 0.7 && Z >= 12 && Z < 14) return Z > 13.4 ? 0x30343c : 0x4a4d5a;                       // stovepipe
    if (Y < 2 || Y > 42 || Z < 2) return null;
    if (Z < 9) {
      const end = Y < 3 || Y > 41;
      if (ax <= 4.6 && !end) return null;
      if (Z < 2.7 || Z > 8.4 || (ax > 4.6 && end)) return 0x7a5234;
      if (Z > 4.2 && Z < 8) {                                                                                           // windows, framed and shuttered
        const w = end ? 1.5 : 1, d = end ? ax : Math.abs((Y % 9) - 5);                                                    // distance from a window's middle
        if (d < w) return d > w - 0.3 || Z < 4.5 || Z > 7.7 || Math.abs(Z - 6.1) < 0.12 ? 0xf4f1e6 : 0xffe9a0;
        if (!end && d < w + 0.6) return (Z * 4 | 0) & 1 ? orShade(b, 0.8) : b;
      }
      return (end ? X : Y) % 1.5 < 0.2 ? 0xa87c44 : 0xc89a5a;                                                           // boarded sides
    }
    return Z < 13.5 && ax < 5.8 * Math.sqrt(Math.max(0, 1 - ((Z - 8.5) / 5) * ((Z - 8.5) / 5))) ? (Y % 4 < 0.25 ? orShade(b, 0.6) : (Y / 4 | 0) & 1 ? b : orShade(b, 0.82)) : null;   // barrel roof in painted bands
  },
};
const orDent = (fn, f, r, L) => !f && !r ? fn : (x, y, z) => {
  const c = fn(x, y, z); if (c == null || z < 2) return c;
  const front = f && y > L - 1 - f * 3 - noise3(x, z, 7) * 2 * f, rear = r && y < r * 3 + noise3(x, z, 9) * 2 * r - 1;
  if (!front && !rear) return c;
  const n = noise3(x, y, z + (front ? 11 : 23));                       // crumpled metal: some of it gone, the rest scorched
  return n < 0.2 * (front ? f : r) ? null : n < 0.62 ? orShade(c, 0.5) : c;
};
const orDentFine = (fn, f, r, L) => !f && !r ? fn : (X, Y, Z) => {
  const c = fn(X, Y, Z); if (c == null || Z < 2) return c;
  const xi = X * 2 | 0, zi = Z * 2 | 0, front = f && Y > L - f * 3 - noise3(xi, zi, 7) * 2 * f, rear = r && Y < r * 3 + noise3(xi, zi, 9) * 2 * r;
  if (!front && !rear) return c;
  const n = noise3(xi, Y * 2 | 0, zi + (front ? 11 : 23));
  return n < 0.2 * (front ? f : r) ? null : n < 0.62 ? orShade(c, 0.5) : c;
};
const OR_CABIN = { sport: 3, sedan: 3, hatch: 3, wagon: 3, pickup: 3, suv: 4, van: 5 };
function orCarModel(style, paint, f, r) {
  const key = style.kind + (style.sign ? 't' : style.siren ? 'p' : style.stripe ? 's' : '') + paint + '.' + f + r;
  if (orBaked[key]) return orBaked[key];
  const body = style.siren ? 0xeef0f4 : OR_PAINTS[paint][1], B = OR_BODIES[style.kind];
  if (B) { const fn0 = orDent(B[3](body), f, r, B[1]), F = OR_RIDES[style.kind]; return orBaked[key] = Object.assign(orBake(B[0], B[1], B[2], fn0), { fn0, fine: F && orDentFine(F(body), f, r, B[1]), bw: B[0], bl: B[1], bh: B[2] }); }
  const fn = carFn({ kind: style.kind, body, dark: style.siren ? 0x1e2230 : orShade(body, 0.74), light: orShade(body, 1.22), stripe: style.stripe, sign: style.sign, checker: style.sign ? 0xf4f1e6 : 0, siren: style.siren });
  return orBaked[key] = orBake(16, 30, 5 + OR_CABIN[style.kind] + (style.sign || style.siren ? 1 : 0), orDent(fn, f, r, 30));
}
