'use strict';
// Open Road's models. Cars, houses, props and walkers come from ../shared/sim.js; this file adds the plants of each
// biome, their seasonal looks, snow caps, paint jobs and crash damage, and bakes any of them into a sprite stack.
const OR_SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'];
const orShade = (c, r, g = r, b = r) => (Math.min(255, (c >> 16 & 255) * r) << 16) | (Math.min(255, (c >> 8 & 255) * g) << 8) | Math.min(255, (c & 255) * b);
const orTint = (fn, r, g, b) => (x, y, z) => { const c = fn(x, y, z); return c == null ? c : orShade(c, r, g, b); };
// Snow lies on whatever has nothing above it: roofs, branches, the tops of rocks.
const orSnowcap = fn => (x, y, z) => { const c = fn(x, y, z); return c != null && z > 1 && fn(x, y, z + 1) == null && noise3(x, y, z) > 0.1 ? 0xf2f6fa : c; };

// A broadleaf tree: `L` is three leaf colours, or null for bare winter branches with a little snow on them.
const orOak = L => (x, y, z) => {
  const d = Math.hypot(x - 8.5, y - 8.5), n = noise3(x, y, z);
  if (z < 10) return d < 1.6 ? (n > 0.5 ? 0x6b4a2a : 0x5a3d22) : null;
  const r = Math.hypot(d, (z - 14.5) * 1.1);
  if (!L) return d < 1.1 && z < 17 ? 0x5a3d22 : r < 7 && n > 0.83 ? (noise3(y, x, z) > 0.55 ? 0xf2f6fa : 0x6b4a2a) : null;
  return r > 7.6 ? null : n > 0.66 ? L[2] : n > 0.3 ? L[1] : L[0];
};
def('oak0', 18, 18, 22, orOak([0x5fae4e, 0x7cc463, 0xf5b7d0]));     // spring: fresh green and blossom
def('oak1', 18, 18, 22, orOak([0x2f7d3a, 0x3f9a4b, 0x58b561]));
def('oak2', 18, 18, 22, orOak([0xb9501c, 0xe08a2a, 0xf0b83a]));
def('oak3', 18, 18, 22, orOak(null));
const orFir = (x, y, z) => {                                         // three skirts, each wider towards its hem
  const d = Math.hypot(x - 7.5, y - 7.5), k = 25 - z, r = 1 + (k % 7) * 0.85 + k * 0.1;
  if (z < 5) return d < 1.4 ? 0x5a3d22 : null;
  return d > r ? null : noise3(x, y, z) > 0.55 ? 0x2f6b46 : 0x245a3a;
};
def('fir', 16, 16, 26, orFir); def('fir_w', 16, 16, 26, orSnowcap(orFir));
def('cactus', 9, 9, 15, (x, y, z) => {
  if (Math.abs(x - 4) <= 1 && Math.abs(y - 4) <= 1) return (x + y) & 1 ? 0x3f8f4f : 0x4fa55e;
  if (y !== 4) return null;
  if ((z === 5 && x >= 1 && x <= 2) || (x === 1 && z >= 5 && z <= 10)) return 0x4fa55e;                                   // one arm low on the left,
  return (z === 7 && x >= 6 && x <= 7) || (x === 7 && z >= 7 && z <= 12) ? 0x3f8f4f : null;                               // one higher on the right
});
def('palm', 19, 19, 24, (x, y, z) => {                               // a leaning trunk under a star of fronds
  const lean = Math.round(z * 0.12), dx = x - 8 - lean, dy = y - 9, r = Math.hypot(dx, dy);
  if (z < 21) return r < 1.2 ? (z % 3 ? 0x9a7a4a : 0x86683c) : null;
  const lobes = Math.abs(Math.cos(3 * Math.atan2(dy, dx)));
  if (z === 23) return r < 3 ? 0x4fae54 : null;
  if (z === 22) return r < 6 && lobes > 0.5 ? 0x3f9a4b : null;
  return r >= 4 && r < 8.5 && lobes > 0.75 ? 0x2f7d3a : null;
});
def('scrub', 9, 9, 5, (x, y, z) => { const n = noise3(x, y, z); return Math.hypot(x - 4, y - 4, (z - 2) * 1.3) < 4 && n > 0.45 ? (n > 0.7 ? 0x9a8a4a : 0x7a6a3a) : null; });
{ const D = MODEL_DEFS, again = (name, src, fn) => def(name, D[src].W, D[src].L, D[src].H, fn(D[src].fn));
  again('bush_a', 'bush', f => orTint(f, 1.5, 0.9, 0.45)); again('bush_w', 'bush', orSnowcap);
  again('rock_w', 'rock', orSnowcap); again('rock_sand', 'rock', f => orTint(f, 1.3, 1.05, 0.72));
  again('house_w', 'house', orSnowcap); again('barn_w', 'barn', orSnowcap);
  again('adobe', 'house', f => orTint(f, 1.18, 0.98, 0.72));
  again('cabin', 'house', f => orTint(f, 0.74, 0.6, 0.5)); again('cabin_w', 'house', f => orSnowcap(orTint(f, 0.74, 0.6, 0.5))); }
// What each kind of thing looks like in spring, summer, autumn and winter. Anything not listed looks the same all year.
const OR_LOOKS = {
  oak: ['oak0', 'oak1', 'oak2', 'oak3'], fir: ['fir', 'fir', 'fir', 'fir_w'], sfir: ['fir_w', 'fir', 'fir_w', 'fir_w'],
  bush: ['bush', 'bush', 'bush_a', 'bush_w'], rock: ['rock', 'rock', 'rock', 'rock_w'], srock: ['rock_w', 'rock', 'rock_w', 'rock_w'],
  house: ['house', 'house', 'house', 'house_w'], barn: ['barn', 'barn', 'barn', 'barn_w'], cabin: ['cabin_w', 'cabin', 'cabin_w', 'cabin_w'],
};
const OR_SOFT = new Set(['oak', 'fir', 'sfir', 'bush', 'cactus', 'palm', 'scrub', 'lamp', 'bale', 'crate']);   // a car knocks these over
const orLookName = (kind, season) => (OR_LOOKS[kind] || [])[season] || kind;

// ---------- baking: one small canvas per horizontal slice, lower slices darker, plus a silhouette for the shadow ----------
function orBake(W, L, H, fn) {
  const slices = [];
  for (let z = 0; z < H; z++) {
    const c = mkCanvas(W, L), g = c.getContext('2d'), img = g.createImageData(W, L), k = 0.62 + 0.38 * (z / Math.max(1, H - 1));
    for (let y = 0; y < L; y++) for (let x = 0; x < W; x++) {
      const col = fn(x, y, z); if (col == null) continue;
      const i = (y * W + x) * 4; img.data[i] = (col >> 16 & 255) * k; img.data[i + 1] = (col >> 8 & 255) * k; img.data[i + 2] = (col & 255) * k; img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0); slices.push(c);
  }
  const shadow = mkCanvas(W, L), sg = shadow.getContext('2d');
  slices.forEach(s => sg.drawImage(s, 0, 0));
  sg.globalCompositeOperation = 'source-in'; sg.fillStyle = '#000'; sg.fillRect(0, 0, W, L);
  return { W, L, H, slices, shadow };
}
const orBaked = {};
const orModel = name => orBaked[name] || (orBaked[name] = orBake(MODEL_DEFS[name].W, MODEL_DEFS[name].L, MODEL_DEFS[name].H, MODEL_DEFS[name].fn));
const orLook = (kind, season) => orModel(orLookName(kind, season));

// ---------- cars: a body style, a paint job, and how crumpled each end is (0 to 3) ----------
const OR_PAINTS = [['Signal red', 0xd8363e], ['Sky blue', 0x3d7dd8], ['Forest', 0x3f9a5b], ['Sunflower', 0xf0b429], ['Pearl', 0xe8eaf0], ['Graphite', 0x4a4d5a], ['Tangerine', 0xf07a2a], ['Violet', 0x8a5ad0]];
const orDent = (fn, f, r) => !f && !r ? fn : (x, y, z) => {
  const c = fn(x, y, z); if (c == null || z < 2) return c;
  const front = f && y > 29 - f * 3 - noise3(x, z, 7) * 2 * f, rear = r && y < r * 3 + noise3(x, z, 9) * 2 * r - 1;
  if (!front && !rear) return c;
  const n = noise3(x, y, z + (front ? 11 : 23));                       // crumpled metal: some of it gone, the rest scorched
  return n < 0.2 * (front ? f : r) ? null : n < 0.62 ? orShade(c, 0.5) : c;
};
function orCarModel(style, paint, f, r) {
  const key = style.kind + (style.sign ? 't' : style.siren ? 'p' : style.stripe ? 's' : '') + paint + '.' + f + r;
  if (orBaked[key]) return orBaked[key];
  const body = style.siren ? 0xeef0f4 : OR_PAINTS[paint][1];
  const fn = carFn({ kind: style.kind, body, dark: style.siren ? 0x1e2230 : orShade(body, 0.74), light: orShade(body, 1.22), stripe: style.stripe, sign: style.sign, checker: style.sign ? 0xf4f1e6 : 0, siren: style.siren });
  return orBaked[key] = orBake(16, 30, style.kind === 'van' ? 10 : style.sign || style.siren ? 9 : 8, orDent(fn, f, r));
}
