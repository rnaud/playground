// game/districts/B/util.js — small procedural painting helpers shared by the B and F district kits.
import { rampAt, fbm, hash2, clamp, lambert, normalize3, valueNoise, RNG } from '../../../engine/pixel.js';

export const L_KEY = normalize3([-0.5, -0.55, 0.65]);   // soft key from upper-left/front

export function inPoly(pts, x, y) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}

// Fill a polygon with a ramp tone + noise and a 1px bevel (lit top/left, dark bottom/right).
// o: {seed, noise, bevel, hi, lo, n:[nx,ny], h, e:fn, tex:fn(x,y)->dt}
export function slab(pc, pts, ramp, tone, o = {}) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const p of pts) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
  const seed = o.seed || 1, nz = o.noise ?? 0.14, bev = o.bevel ?? 1;
  const inside = (x, y) => inPoly(pts, x + 0.5, y + 0.5);
  for (let y = Math.floor(y0); y <= Math.ceil(y1); y++) for (let x = Math.floor(x0); x <= Math.ceil(x1); x++) {
    if (!inside(x, y)) continue;
    let t = tone + (fbm(x * 0.13, y * 0.13, 2, seed) - 0.5) * nz * 2;
    if (o.tex) t += o.tex(x, y);
    let n = o.n || [0, 0];
    if (bev) {
      if (!inside(x, y - 1)) { t += o.hi ?? 0.22; n = [n[0], -0.7]; }
      else if (!inside(x - 1, y)) { t += (o.hi ?? 0.22) * 0.6; n = [-0.6, n[1]]; }
      if (!inside(x, y + 1)) { t -= o.lo ?? 0.25; n = [n[0], 0.7]; }
      else if (!inside(x + 1, y)) { t -= (o.lo ?? 0.25) * 0.7; n = [0.6, n[1]]; }
    }
    pc.set(x, y, rampAt(ramp, t, x, y), { h: o.h ?? 0.7, n });
  }
}
export const box = (pc, x, y, w, h, ramp, tone, o) => slab(pc, [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], ramp, tone, o);

// Row of rivets: bright head pixel with a dark shadow pixel below-right.
export function rivets(pc, x, y, w, step, ramp, o = {}) {
  for (let i = (o.off ?? 2); i < w; i += step) {
    pc.set(x + i, y, ramp[Math.min(ramp.length - 1, o.hi ?? ramp.length - 2)], { h: 1, n: [-0.5, -0.5] });
    pc.tint(x + i + 1, y + 1, 0.55);
  }
}

// Cylinder horizontal shading term for u in -1..1.
export function cyl(u, L = L_KEY) { const nx = clamp(u, -0.99, 0.99), nz = Math.sqrt(1 - nx * nx); return { nx, nz, b: lambert(nx, 0, nz, L) }; }

// Random-walk crack (darkens existing pixels).
export function crack(pc, x, y, len, rng, f = 0.5) {
  for (let s = 0; s < len; s++) { pc.tint(x, y, f); pc.tint(x + 1, y, 0.85); y++; if (rng.chance(0.35)) x += rng.chance(0.5) ? 1 : -1; }
}

// Catenary cable between two points (dark with a 1px lit top edge).
export function cable(pc, x0, y0, x1, y1, sag, dark, hi, thick = 1) {
  const n = Math.ceil(Math.abs(x1 - x0)) + 1;
  for (let i = 0; i <= n; i++) {
    const t = i / n, x = Math.round(x0 + (x1 - x0) * t), y = Math.round(y0 + (y1 - y0) * t + sag * 4 * t * (1 - t));
    for (let k = 0; k < thick; k++) pc.set(x, y + k, dark, { h: 0.8 });
    pc.set(x, y - 1, hi, { h: 0.9, n: [0, -0.7] });
  }
}

// Puffy cloud/fog bank built from many shaded puff balls (cauliflower texture), back to front.
// tones: colours light->dark (index 0 = sunlit top). o: {seed, rmin, rmax, spread (0..1 top envelope
// variation), depth (darkening with depth, px), squash (ry/rx), count, light:[x,y]}
export function cloudBank(pc, x, y, w, h, tones, o = {}) {
  const rng = new RNG(o.seed || 3), n = tones.length, rmin = o.rmin || 6, rmax = o.rmax || 16, sq = o.squash ?? 0.8;
  const env = (i) => h * (o.spread ?? 0.45) * valueNoise(i * 0.025, 0.5, o.seed || 3) + rmax * 0.6;
  const Lx = -0.35, Ly = -0.85, Lz = 0.4;
  // base fill under the puffs
  if (!o.noBase) for (let i = 0; i < w; i++) for (let j = Math.floor(env(i) + rmax * 1.2); j < h; j++) pc.set(x + i, y + j, tones[Math.min(n - 1, n - 2 + ((i + j) & 1))], { h: 0.3 });
  const balls = [];
  const count = o.count || Math.round(w * h / (rmin * rmax) * 1.1);
  for (let k = 0; k < count; k++) {
    const cx = rng.range(-rmax, w + rmax), r = rng.range(rmin, rmax), top = env(clamp(Math.round(cx), 0, w - 1));
    const cy = top + r * sq * 0.6 + Math.pow(rng.next(), 1.6) * (h - top);
    balls.push({ cx, cy, r });
  }
  balls.sort((a, b) => a.cy - b.cy);
  for (const b of balls) {
    const ry = b.r * sq, dep = clamp(b.cy / (o.depth ? o.depth * 6 : h), 0, 1);
    for (let j = Math.floor(b.cy - ry); j <= Math.ceil(b.cy + ry); j++) for (let i = Math.floor(b.cx - b.r); i <= Math.ceil(b.cx + b.r); i++) {
      if (i < 0 || j < 0 || i >= w || j >= h) continue;
      const nx = (i + 0.5 - b.cx) / b.r, ny = (j + 0.5 - b.cy) / ry, d2 = nx * nx + ny * ny;
      if (d2 > 1) continue;
      const nz = Math.sqrt(1 - d2), lb = Math.max(0, nx * Lx + ny * Ly + nz * Lz);
      let v = (1 - lb) * (n - 1) * 0.75 + dep * (n - 1) * 0.45 + (d2 > 0.8 ? 0.6 : 0);
      v += (bayer4(x + i, y + j) - 0.5) * (o.dither ?? 0.25);
      pc.set(x + i, y + j, tones[clamp(Math.floor(v), 0, n - 1)], { h: 0.3 });
    }
  }
}
const B4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const bayer4 = (x, y) => (B4[((y & 3) << 2) | (x & 3)] + 0.5) / 16;
