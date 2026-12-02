// engine/pixel.js — procedural pixel-art toolkit.
// Everything visible in Verdigris is painted by code into PixelCanvas buffers
// (albedo RGBA, normal xy, height, emissive RGB, occluder mask), packed into
// an atlas and lit by the renderer. Colours are [r,g,b] (0..255) arrays.
// Coordinates: x right, y DOWN. Normals are stored y-down too (ny<0 = faces up).

import { createTexture } from './gl.js';

// ---------------------------------------------------------------- RNG / maths
export class RNG {
  constructor(seed = 1) { this.s = (seed >>> 0) || 0x9e3779b9; }
  next() { // mulberry32
    let t = (this.s = (this.s + 0x6D2B79F5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a, b) { return a + (b - a) * this.next(); }
  int(a, b) { return Math.floor(a + (b - a + 1) * this.next()); }
  pick(arr) { return arr[Math.floor(this.next() * arr.length)]; }
  chance(p) { return this.next() < p; }
}
export function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
export function hash2(x, y, seed = 0) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => t * t * (3 - 2 * t);

export function valueNoise(x, y, seed = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = smooth(xf), v = smooth(yf);
  const a = hash2(xi, yi, seed), b = hash2(xi + 1, yi, seed), c = hash2(xi, yi + 1, seed), d = hash2(xi + 1, yi + 1, seed);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}
export function fbm(x, y, oct = 4, seed = 0) {
  let s = 0, a = 0.5, n = 0;
  for (let i = 0; i < oct; i++) { s += a * valueNoise(x, y, seed + i * 31); n += a; x = x * 2.03 + 11.7; y = y * 2.03 + 3.1; a *= 0.5; }
  return s / n;
}
// Cellular (Worley) noise: returns {f1, f2, id, cx, cy}
export function cellular(x, y, seed = 0) {
  const xi = Math.floor(x), yi = Math.floor(y);
  let f1 = 9, f2 = 9, id = 0, cx = 0, cy = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const gx = xi + i, gy = yi + j;
    const px = gx + hash2(gx, gy, seed), py = gy + hash2(gx, gy, seed + 7);
    const d = Math.hypot(px - x, py - y);
    if (d < f1) { f2 = f1; f1 = d; id = hash2(gx, gy, seed + 13); cx = px; cy = py; } else if (d < f2) f2 = d;
  }
  return { f1, f2, id, cx, cy };
}

// ---------------------------------------------------------------- colour
export function hex(h) { if (Array.isArray(h)) return h; const n = parseInt(h.replace('#', ''), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
export function mixc(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
export function mulc(a, f) { return [a[0] * f, a[1] * f, a[2] * f]; }
export function rgbf(c) { c = hex(c); return [c[0] / 255, c[1] / 255, c[2] / 255]; }
// Build an n-step ramp between colour stops (dark -> light).
export function makeRamp(stops, n) {
  stops = stops.map(hex); const out = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1) * (stops.length - 1), k = Math.min(stops.length - 2, Math.floor(t));
    out.push(mixc(stops[k], stops[k + 1], t - k).map(Math.round));
  }
  return out;
}

export const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
export function bayer(x, y) { return (BAYER4[((y & 3) << 2) | (x & 3)] + 0.5) / 16; }
// Pick a colour from a ramp by t in [0,1] with ordered dithering between neighbours.
export function rampAt(ramp, t, x, y, dither = true) {
  const f = clamp(t) * (ramp.length - 1);
  let i = Math.floor(f);
  // limited dithering: flat clusters, dithered only in the transition band between two shades
  if (dither) { const fr = f - i, band = typeof dither === 'number' ? dither : 0.22; const k = clamp((fr - 0.5 + band) / (2 * band)); if (k > bayer(x, y)) i++; }
  else if (!dither && f - i > 0.5) i++;
  return ramp[Math.min(ramp.length - 1, i)];
}
// Two-colour ordered dither: returns a if t < threshold.
export function dither2(a, b, t, x, y) { return t > bayer(x, y) ? b : a; }

// Lambert of a normal (y-down) vs light (y-down, pointing *towards* the light).
export function lambert(nx, ny, nz, L) { return Math.max(0, nx * L[0] + ny * L[1] + nz * L[2]); }
export function normalize3(v) { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }
export const LIGHT_TL = normalize3([-0.55, -0.7, 0.55]); // warm key from top-left
export const LIGHT_TR = normalize3([0.6, -0.55, 0.55]);

// ---------------------------------------------------------------- PixelCanvas
const NB4 = [1, 0, -1, 0, 0, 1, 0, -1], NB8 = [1, 0, -1, 0, 0, 1, 0, -1, 1, 1, -1, 1, 1, -1, -1, -1];
let _xs = new Float64Array(64), _ol = new Int32Array(4096);

export class PixelCanvas {
  constructor(w, h) {
    w = Math.max(1, Math.ceil(w)); h = Math.max(1, Math.ceil(h));
    this.w = w; this.h = h;
    const n = w * h;
    this.albedo = new Uint8ClampedArray(n * 4);
    this.height = new Float32Array(n);
    this.normal = new Float32Array(n * 2);
    this.hasN = new Uint8Array(n);
    this.emissive = new Uint8ClampedArray(n * 3);
    this.occ = new Uint8Array(n);
    this.occluder = false; // when true, every opaque pixel is an occluder at export
  }
  inside(x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h; }
  idx(x, y) { return (y | 0) * this.w + (x | 0); }
  alpha(x, y) { return this.inside(x, y) ? this.albedo[this.idx(x, y) * 4 + 3] : 0; }
  get(x, y) { const i = this.idx(x, y) * 4, a = this.albedo; return [a[i], a[i + 1], a[i + 2], a[i + 3]]; }
  clear() { this.albedo.fill(0); this.height.fill(0); this.normal.fill(0); this.hasN.fill(0); this.emissive.fill(0); this.occ.fill(0); }
  // Set a pixel. c = [r,g,b(,a)]. o: {h, n:[nx,ny], e:[r,g,b], occ}
  set(x, y, c, o) {
    x |= 0; y |= 0;
    if (x < 0 || y < 0 || x >= this.w || y >= this.h || !c) return;
    const i = y * this.w + x, j = i * 4;
    this.albedo[j] = c[0]; this.albedo[j + 1] = c[1]; this.albedo[j + 2] = c[2]; this.albedo[j + 3] = c.length > 3 ? c[3] : 255;
    if (o) {
      if (o.h !== undefined) this.height[i] = o.h;
      if (o.n) { this.normal[i * 2] = o.n[0]; this.normal[i * 2 + 1] = o.n[1]; this.hasN[i] = 1; }
      if (o.e) { this.emissive[i * 3] = o.e[0]; this.emissive[i * 3 + 1] = o.e[1]; this.emissive[i * 3 + 2] = o.e[2]; }
      if (o.occ !== undefined) this.occ[i] = o.occ ? 255 : 0;
    } else this.height[i] = Math.max(this.height[i], 0.5);
  }
  erase(x, y) { if (!this.inside(x, y)) return; const i = this.idx(x, y); this.albedo[i * 4 + 3] = 0; this.height[i] = 0; this.hasN[i] = 0; this.emissive.fill(0, i * 3, i * 3 + 3); this.occ[i] = 0; }
  setEmissive(x, y, e) { if (!this.inside(x, y)) return; const i = this.idx(x, y) * 3; this.emissive[i] = e[0]; this.emissive[i + 1] = e[1]; this.emissive[i + 2] = e[2]; }
  setHeight(x, y, h) { if (this.inside(x, y)) this.height[this.idx(x, y)] = h; }
  setNormal(x, y, nx, ny) { if (!this.inside(x, y)) return; const i = this.idx(x, y); this.normal[i * 2] = nx; this.normal[i * 2 + 1] = ny; this.hasN[i] = 1; }
  // Darken/lighten an existing pixel in place (keeps its other channels).
  tint(x, y, f, add = [0, 0, 0]) {
    if (!this.inside(x, y)) return; const j = this.idx(x, y) * 4; if (!this.albedo[j + 3]) return;
    this.albedo[j] = this.albedo[j] * f + add[0]; this.albedo[j + 1] = this.albedo[j + 1] * f + add[1]; this.albedo[j + 2] = this.albedo[j + 2] * f + add[2];
  }
  // paint: colour array or fn(x,y,u,v) -> colour|null. o: per-pixel options or fn.
  _paint(x, y, paint, u, v, o) {
    const c = typeof paint === 'function' ? paint(x, y, u, v) : paint;
    if (c) this.set(x, y, c, typeof o === 'function' ? o(x, y, u, v) : o);
  }
  rect(x, y, w, h, paint, o) {
    x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this._paint(x + i, y + j, paint, (i + 0.5) / w, (j + 0.5) / h, o);
  }
  line(x0, y0, x1, y1, paint, o) { // Bresenham
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy, n = 0; const len = Math.max(dx, -dy) || 1;
    for (;;) {
      this._paint(x0, y0, paint, n / len, 0, o); n++;
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }
  ellipse(cx, cy, rx, ry, paint, o) {
    const x0 = Math.floor(cx - rx), x1 = Math.ceil(cx + rx), y0 = Math.floor(cy - ry), y1 = Math.ceil(cy + ry);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const u = (x + 0.5 - cx) / rx, v = (y + 0.5 - cy) / ry;
      if (u * u + v * v <= 1) this._paint(x, y, paint, u, v, o);
    }
  }
  circle(cx, cy, r, paint, o) { this.ellipse(cx, cy, r, r, paint, o); }
  polygon(pts, paint, o) { // pts: [[x,y],...] even-odd scanline fill (scratch crossing buffer, no per-row allocation)
    let y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < pts.length; i++) { const p = pts[i]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
    if (_xs.length < pts.length) _xs = new Float64Array(pts.length * 2);
    const xs = _xs;
    for (let y = Math.floor(y0); y <= Math.ceil(y1); y++) {
      const yc = y + 0.5; let n = 0;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[i + 1 === pts.length ? 0 : i + 1];
        if ((a[1] <= yc && b[1] > yc) || (b[1] <= yc && a[1] > yc)) {
          const x = a[0] + (yc - a[1]) / (b[1] - a[1]) * (b[0] - a[0]);
          let k = n++; while (k > 0 && xs[k - 1] > x) { xs[k] = xs[k - 1]; k--; } xs[k] = x; // insertion sort
        }
      }
      for (let k = 0; k + 1 < n; k += 2)
        for (let x = Math.round(xs[k]); x < Math.round(xs[k + 1]); x++) this._paint(x, y, paint, 0, 0, o);
    }
  }
  // Ordered-dither between two colours with t (number or fn(x,y,u,v)).
  ditherRect(x, y, w, h, c1, c2, t, o) {
    this.rect(x, y, w, h, (px, py, u, v) => dither2(c1, c2, typeof t === 'function' ? t(px, py, u, v) : t, px, py), o);
  }
  // 1px outline around opaque pixels. color=null => selective (darkened neighbour).
  outline(color = null, darken = 0.45, diagonals = false) {
    const w = this.w, h = this.h, A = this.albedo, nb = diagonals ? NB8 : NB4, nn = nb.length;
    if (_ol.length < w * h) _ol = new Int32Array(w * h * 2);
    const add = _ol; let n = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (A[(y * w + x) * 4 + 3]) continue;
      for (let q = 0; q < nn; q += 2) {
        const xx = x + nb[q], yy = y + nb[q + 1];
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const j = (yy * w + xx) * 4;
        if (A[j + 3]) { add[n++] = y * w + x; add[n++] = j; break; }
      }
    }
    // paint after the scan so new pixels don't feed the search; colour written straight into the buffers
    const c = color ? (typeof color === 'string' ? hex(color) : color) : null;
    for (let k = 0; k < n; k += 2) {
      const i = add[k], j = add[k + 1];
      const r = c ? c[0] : A[j] * darken, g = c ? c[1] : A[j + 1] * darken, b = c ? c[2] : A[j + 2] * darken;
      A[i * 4] = r; A[i * 4 + 1] = g; A[i * 4 + 2] = b; A[i * 4 + 3] = c && c.length > 3 ? c[3] : 255;
      this.height[i] = 0.1;
    }
  }
  // Inner selective outline: darken opaque pixels that border transparency (in place, no growth).
  innerOutline(darken = 0.55, sides = 'all') {
    const w = this.w, h = this.h, A = this.albedo, mark = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (!A[(y * w + x) * 4 + 3]) continue;
      const t = (xx, yy) => xx < 0 || yy < 0 || xx >= w || yy >= h || !A[(yy * w + xx) * 4 + 3];
      const edge = sides === 'bottom' ? t(x, y + 1) : (t(x + 1, y) || t(x - 1, y) || t(x, y + 1) || t(x, y - 1));
      if (edge) mark.push(x, y);
    }
    for (let i = 0; i < mark.length; i += 2) this.tint(mark[i], mark[i + 1], darken);
  }
  // Derive normals from the height field for pixels without explicit normals.
  // Transparent neighbours count as height 0, which bevels every silhouette.
  computeNormals(strength = 1) {
    const w = this.w, h = this.h, H = this.height, A = this.albedo;
    const hv = (x, y) => (x < 0 || y < 0 || x >= w || y >= h || !A[(y * w + x) * 4 + 3]) ? 0 : H[y * w + x];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (this.hasN[i] || !A[i * 4 + 3]) continue;
      const dx = (hv(x + 1, y) - hv(x - 1, y)) * strength, dy = (hv(x, y + 1) - hv(x, y - 1)) * strength;
      const l = Math.hypot(dx, dy, 1);
      this.normal[i * 2] = -dx / l; this.normal[i * 2 + 1] = -dy / l;
    }
    return this;
  }
  blit(src, dx, dy, o = {}) {
    dx = Math.round(dx); dy = Math.round(dy);
    for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) {
      const si = y * src.w + x; if (!src.albedo[si * 4 + 3]) continue;
      const sx = o.flipX ? src.w - 1 - x : x, tx = dx + sx, ty = dy + y;
      if (!this.inside(tx, ty)) continue;
      const ti = ty * this.w + tx;
      for (let k = 0; k < 4; k++) this.albedo[ti * 4 + k] = src.albedo[si * 4 + k];
      for (let k = 0; k < 3; k++) this.emissive[ti * 3 + k] = src.emissive[si * 3 + k];
      this.height[ti] = src.height[si]; this.occ[ti] = src.occ[si]; this.hasN[ti] = src.hasN[si];
      this.normal[ti * 2] = o.flipX ? -src.normal[si * 2] : src.normal[si * 2]; this.normal[ti * 2 + 1] = src.normal[si * 2 + 1];
    }
  }
  // Export GPU data: albedo RGBA, nrm RGBA (nx, ny, height, occ), emissive RGBA.
  // Buffers are cached on the canvas and filled in place (no per-upload allocation). Callers must upload before
  // the next toData() on the same canvas.
  toData() {
    const n = this.w * this.h;
    let X = this._td;
    if (!X || X.n !== n) X = this._td = { n, albedo: this.albedo, nrm: new Uint8Array(n * 4), emi: new Uint8Array(n * 4) };
    const nrm = X.nrm, emi = X.emi, N = this.normal, Hh = this.height, E = this.emissive, A = this.albedo, occF = this.occluder;
    for (let i = 0; i < n; i++) {
      const a = A[i * 4 + 3], i4 = i * 4, i3 = i * 3;
      nrm[i4] = Math.round(N[i * 2] * 127 + 128);
      nrm[i4 + 1] = Math.round(N[i * 2 + 1] * 127 + 128);
      const hv = Hh[i]; nrm[i4 + 2] = Math.round((hv < 0 ? 0 : hv > 1 ? 1 : hv) * 255);
      nrm[i4 + 3] = a ? (occF ? 255 : this.occ[i]) : 0;
      emi[i4] = E[i3]; emi[i4 + 1] = E[i3 + 1]; emi[i4 + 2] = E[i3 + 2]; emi[i4 + 3] = 255;
    }
    X.albedo = A; // the live albedo buffer is uploaded directly (texSubImage2D copies synchronously)
    return X;
  }
}

// ---------------------------------------------------------------- generators
// Masonry: brick courses in world space (seamless across chunks via ox/oy).
// o: {ramp (dark->light), mortar, bh, bw, ox, oy, seed, topLight, crack, chip, rowJitter}
export function bricks(pc, x, y, w, h, o = {}) {
  const ramp = (o.ramp || makeRamp(['#2a2018', '#5a4632', '#8a6e4c'], 6)).map(hex);
  const mortar = hex(o.mortar || '#16110d');
  const bh = o.bh || 6, bw = o.bw || 14, ox = o.ox || 0, oy = o.oy || 0, seed = o.seed || 1;
  const depthShade = o.depthShade ?? 0; // darken towards bottom of rect
  for (let j = 0; j < h; j++) {
    const wy = oy + y + j, row = Math.floor(wy / bh), ry = wy - row * bh;
    // brick boundaries for this row, in world space
    const shift = Math.floor(hash2(row, 0, seed) * bw);
    for (let i = 0; i < w; i++) {
      const wx = ox + x + i;
      // find brick index: variable widths via hashed cumulative steps of bw*(0.6..1.4)
      const k0 = Math.floor((wx + shift) / bw);
      // jitter boundary inside a cell
      const cut = Math.floor(bw * (0.25 + 0.5 * hash2(k0, row, seed + 3)));
      const local = (wx + shift) - k0 * bw;
      const k = local >= cut ? k0 * 2 + 1 : k0 * 2;
      const bx0 = local >= cut ? cut : 0, bx1 = local >= cut ? bw : cut;
      const lx = local - bx0, bwid = bx1 - bx0;
      const r = hash2(k, row, seed + 5);
      const px = x + i, py = y + j;
      // mortar lines
      const isMortarH = ry === bh - 1, isMortarV = lx === 0;
      if (isMortarH || isMortarV) {
        pc.set(px, py, mortar, { h: 0.15 });
        continue;
      }
      let t = 0.3 + r * 0.45 + (fbm(wx * 0.15, wy * 0.15, 2, seed) - 0.5) * 0.35;
      if (ry === 0) t += o.topLight ?? 0.3;                 // lit top edge of each brick
      if (ry === bh - 2) t -= 0.18;                         // underside shadow
      if (lx === 1) t += 0.08;
      if (lx === bwid - 1) t -= 0.15;
      t -= depthShade * (j / h);
      // chipped corners & missing bricks
      const missing = r > 1 - (o.missing ?? 0.03);
      if (missing) { pc.set(px, py, mulc(mortar, 1.2), { h: 0.05 }); continue; }
      if ((o.chip ?? 0.25) > hash2(k, row, seed + 9) && ((lx === 1 && ry === 0) || (lx === bwid - 1 && ry === bh - 2))) { pc.set(px, py, mortar, { h: 0.1 }); continue; }
      // speckle & cracks
      if (hash2(wx, wy, seed + 11) < 0.06) t -= 0.2;
      if ((o.crack ?? 0.15) > hash2(k, row, seed + 17) && Math.abs(lx - Math.floor(bwid * 0.5 + Math.sin(ry * 1.7 + k) * 1.5)) < 0.5) t -= 0.3;
      const c = rampAt(ramp, t, px, py);
      pc.set(px, py, c, { h: 0.6 + (ry === 0 ? 0.3 : 0) });
    }
  }
}

// Cylinder shading helper: returns normal & brightness at u in [-1,1].
function cyl(u, L, fl = 0) {
  const nx = clamp(u + fl, -0.99, 0.99), nz = Math.sqrt(1 - nx * nx);
  return { nx, nz, b: lambert(nx, 0, nz, L) };
}

// Fluted column / pilaster with banded rings, capital and base.
// o: {ramp, flutes, rings:[y...], ringH, light, capital, base, patina, seed, cracks}
export function column(pc, x, y, w, h, o = {}) {
  const ramp = (o.ramp || makeRamp(['#1a140f', '#3e3024', '#76603f', '#b0915e'], 8)).map(hex);
  const L = o.light || LIGHT_TL, seed = o.seed || 3, rng = new RNG(seed);
  const flutes = o.flutes ?? Math.max(3, Math.round(w / 8));
  const amb = o.ambient ?? 0.18;
  const drum = o.drum ?? 0, hx = L[0] * 0.55, arcK = (o.arc ?? 0.06) * w;
  const hy = y + h * (o.horizon ?? 0.6);
  const arc = (u, py) => { const k = clamp((py - hy) / (h * 0.5), -1, 1); return Math.round(k * arcK * (Math.sqrt(Math.max(0, 1 - u * u)) - 1)); };
  const shadeAt = (u, extra = 0, px, py) => {
    // flute profile: concave grooves modulate normal; grooves crowd towards the silhouette
    const ang = Math.asin(clamp(u, -0.999, 0.999)) / Math.PI + 0.5;
    const ph = ang * flutes, fr = ph - Math.floor(ph);
    const fl = flutes ? Math.sin(fr * Math.PI * 2) * 0.22 : 0;
    const c = cyl(u, L, -fl);
    let t = amb + Math.pow(c.b, 1.4) * 0.85 + extra;
    t += Math.exp(-((c.nx - hx) * (c.nx - hx)) / 0.012) * (o.sheen ?? 0.22);   // stone sheen strip
    const au = Math.abs(u); if (au > 0.8) t -= (au - 0.8) * 1.6;               // silhouette falloff
    if (flutes) {
      const pxPerFlute = Math.max(1, (w / flutes) * Math.sqrt(Math.max(0.05, 1 - u * u)));
      if (fr < 1 / pxPerFlute) t -= o.groove ?? 0.1; else if (fr < 2 / pxPerFlute && c.nx < hx) t += 0.06;
    }
    return { t, nx: c.nx, nz: c.nz };
  };
  const capH = o.capital ?? Math.round(w * 0.35), baseH = o.base ?? Math.round(w * 0.25);
  const rings = o.rings || [];
  // shaft
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const px = x + i, py = y + j;
    const u = (i + 0.5) / w * 2 - 1;
    const s = shadeAt(u, 0, px, py);
    let t = s.t + (fbm(px * 0.08, py * 0.04, 3, seed) - 0.5) * 0.28;
    if (hash2(px, py, seed) < 0.05) t -= 0.12;
    if (drum) {
      const dj = ((j - arc(u, py) + Math.floor(hash2(0, seed, 1) * drum)) % drum + drum) % drum;
      if (dj === 0) t -= 0.2; else if (dj === 1) t += 0.06;
      if (dj === 0 && hash2(px >> 2, py, seed) < 0.3) t -= 0.12;
    }
    let c = rampAt(ramp, t, px, py);
    if (o.patina && fbm(px * 0.12, py * 0.03, 3, seed + 5) > 1 - o.patina) c = mixc(c, hex(o.patinaColor || '#3f7a6a'), 0.4);
    pc.set(px, py, c, { n: [s.nx, 0], h: 0.6 });
  }
  // cracks: random walks
  const nc = o.cracks ?? Math.floor(h / 40);
  for (let k = 0; k < nc; k++) {
    let cx = x + rng.int(2, w - 3), cy = y + rng.int(0, h - 1);
    for (let s = 0; s < rng.int(6, 20); s++) {
      pc.tint(cx, cy, 0.45); cy++; if (rng.chance(0.4)) cx += rng.chance(0.5) ? 1 : -1;
    }
  }
  const band = (by, bhgt, extra, grow) => {
    for (let j = 0; j < bhgt; j++) for (let i = -grow; i < w + grow; i++) {
      const u = (i + 0.5 + grow) / (w + 2 * grow) * 2 - 1;
      const px = x + i, py = by + j + arc(u, by);
      const c = cyl(u, L);
      let t = amb + Math.pow(c.b, 1.3) * 0.95 + extra;
      if (j === 0) t += 0.3; if (j === bhgt - 1) t -= 0.35;
      pc.set(px, py, rampAt(ramp, t, px, py), { n: [c.nx, j === 0 ? -0.6 : j === bhgt - 1 ? 0.5 : 0], h: 0.9 });
    }
    // shadow under band
    for (let i = 0; i < w; i++) { const a = arc((i + 0.5) / w * 2 - 1, by); pc.tint(x + i, by + bhgt + a, 0.5); pc.tint(x + i, by + bhgt + 1 + a, 0.7); pc.tint(x + i, by + bhgt + 2 + a, 0.85); }
  };
  for (const ry of rings) band(y + ry, o.ringH || 4, 0, 1);
  if (capH > 0) {
    let yy = y; const steps = [[2, 3], [3, 2], [1, 4], [2, 2]];
    for (const [hh, grow] of steps) { if (yy - y >= capH) break; band(yy, hh + 1, 0.05, grow); yy += hh + 1; }
  }
  if (baseH > 0) {
    let yy = y + h - baseH; const steps = [[2, 1], [2, 2], [3, 3]];
    for (const [hh, grow] of steps) { band(yy, hh + 1, 0, grow); yy += hh + 1; }
  }
}

// Pipe (vertical or horizontal) with highlight, flanges and rivets.
// o: {ramp, vertical, flange, rivets, light}
export function pipe(pc, x, y, len, thick, o = {}) {
  const ramp = (o.ramp || makeRamp(['#121618', '#2c3638', '#566466', '#9aa8a4'], 7)).map(hex);
  const L = o.light || LIGHT_TL, vert = o.vertical !== false, fl = o.flange ?? 24;
  for (let a = 0; a < len; a++) {
    const isFl = fl > 0 && (a % fl) < 3, grow = isFl ? 1 : 0;
    for (let b = -grow; b < thick + grow; b++) {
      const u = (b + 0.5 + grow) / (thick + 2 * grow) * 2 - 1;
      const nx = clamp(u, -0.99, 0.99), nz = Math.sqrt(1 - nx * nx);
      const ln = vert ? lambert(nx, 0, nz, L) : lambert(0, nx, nz, L);
      let t = 0.15 + ln * 0.8 + (isFl && (a % fl) === 0 ? 0.25 : 0) - (isFl && (a % fl) === 2 ? 0.25 : 0);
      const px = vert ? x + b : x + a, py = vert ? y + a : y + b;
      let c = rampAt(ramp, t, px, py);
      if (isFl && (a % fl) === 1 && o.rivets !== false && ((b + 1) % 3 === 0)) c = ramp[ramp.length - 1];
      pc.set(px, py, c, { n: vert ? [nx, 0] : [0, nx], h: 0.7 });
    }
  }
}

// Vertical chain of alternating links drawn into a canvas.
export function chain(pc, x, y, len, o = {}) {
  const dark = hex(o.dark || '#141210'), mid = hex(o.mid || '#3c342c'), hi = hex(o.hi || '#8a7458');
  for (let j = 0; j < len; j += 4) {
    const k = (j / 4) & 1;
    if (k === 0) { // face-on oval link 3 wide
      pc.set(x - 1, y + j, mid); pc.set(x, y + j, hi); pc.set(x + 1, y + j, mid);
      pc.set(x - 1, y + j + 1, mid); pc.set(x + 1, y + j + 1, dark);
      pc.set(x - 1, y + j + 2, dark); pc.set(x + 1, y + j + 2, dark);
      pc.set(x, y + j + 3, dark);
    } else { // side-on link 1 wide
      pc.set(x, y + j, mid); pc.set(x, y + j + 1, hi); pc.set(x, y + j + 2, mid); pc.set(x, y + j + 3, dark);
    }
  }
}

// Arched window. o: {lit, frame ramp, glow colour, emissive, mullions, seed}
export function archWindow(pc, x, y, w, h, o = {}) {
  const frame = (o.frame || makeRamp(['#1a1612', '#4a3e30', '#7a664a'], 4)).map(hex);
  const glow = hex(o.glow || '#e8c070'), dark = hex(o.dark || '#0a0c0c');
  const r = w / 2, cx = x + w / 2;
  const inArch = (px, py, shrink) => {
    const xx = px + 0.5 - cx, yy = py + 0.5;
    if (xx < -r + shrink || xx > r - shrink) return false;
    if (yy > y + h - shrink) return false;
    if (yy < y + r) { const dy = yy - (y + r); return xx * xx + dy * dy <= (r - shrink) * (r - shrink); }
    return yy >= y + shrink;
  };
  for (let py = y; py < y + h; py++) for (let px = x; px < x + w; px++) {
    if (!inArch(px, py, 0)) continue;
    if (!inArch(px, py, 1)) { pc.set(px, py, frame[(px < cx) ? 2 : 1], { h: 0.9 }); continue; }
    const v = (py - y) / h;
    const mull = o.mullions !== false && (Math.abs(px + 0.5 - cx) < 0.6 || (py - y) === Math.round(h * 0.55));
    if (mull) { pc.set(px, py, frame[0], { h: 0.6 }); continue; }
    if (o.lit) {
      const c = mixc(glow, mulc(glow, 0.55), v * 0.8 + (bayer(px, py) - 0.5) * 0.3);
      pc.set(px, py, c, { h: 0.2, e: mulc(c, o.emissive ?? 0.9) });
    } else pc.set(px, py, mixc(dark, frame[0], v * 0.3), { h: 0.1 });
  }
}

// Grate / bars. o: {spacing, color ramp, cross}
export function grate(pc, x, y, w, h, o = {}) {
  const ramp = (o.ramp || makeRamp(['#0e1212', '#2a3434', '#56625e'], 4)).map(hex);
  const sp = o.spacing || 3, cross = o.cross || 12;
  for (let py = y; py < y + h; py++) for (let px = x; px < x + w; px++) {
    const bar = ((px - x) % sp) === 0, cr = ((py - y) % cross) < 2;
    if (bar) pc.set(px, py, ramp[((py - y) % 5 === 0) ? 2 : 1], { h: 0.8, n: [-0.3, 0] });
    else if (cr) pc.set(px, py, ramp[((py - y) % cross) === 0 ? 3 : 1], { h: 0.8, n: [0, ((py - y) % cross) === 0 ? -0.5 : 0.5] });
  }
}

// Faceted boulder (chunky voronoi facets, flat-shaded with warm key light).
// o: {ramp, light, facets, slab (vertical squash of facets), seed, crackChance}
export function rock(pc, cx, cy, rx, ry, o = {}) {
  const ramp = (o.ramp || makeRamp(['#1e1611', '#4a3626', '#8a6a48', '#c49a66', '#e2bc84'], 9)).map(hex);
  const L = o.light || LIGHT_TL, rng = new RNG(o.seed || 7), seed = o.seed || 7;
  // polygon outline with chunky random radii
  const nv = o.verts || rng.int(7, 11), pts = [];
  for (let i = 0; i < nv; i++) {
    const a = (i / nv) * Math.PI * 2 + rng.range(-0.2, 0.2);
    const k = rng.range(0.75, 1.05);
    let py = Math.sin(a) * ry * k;
    if (o.flatBottom && py > ry * 0.55) py = ry * (0.55 + rng.range(0, 0.15));
    pts.push([cx + Math.cos(a) * rx * k, cy + py]);
  }
  // facet seeds
  const nf = o.facets || Math.max(4, Math.round(rx * ry / 60));
  const seeds = [];
  for (let i = 0; i < nf; i++) {
    const sx = cx + rng.range(-0.85, 0.85) * rx, sy = cy + rng.range(-0.85, 0.85) * ry;
    const dx = (sx - cx) / rx, dy = (sy - cy) / ry;
    let n = normalize3([dx * 0.9 + rng.range(-0.45, 0.45), dy * 0.8 - 0.35 + rng.range(-0.5, 0.4), 0.55 + rng.range(0, 0.45)]);
    seeds.push({ x: sx, y: sy, n, tone: rng.range(-0.08, 0.08) });
  }
  const slab = o.slab ?? 1.6;
  pc.polygon(pts, (px, py) => {
    let b1 = 1e9, b2 = 1e9, s1 = null;
    for (const s of seeds) {
      const d = Math.hypot(px + 0.5 - s.x, (py + 0.5 - s.y) * slab);
      if (d < b1) { b2 = b1; b1 = d; s1 = s; } else if (d < b2) b2 = d;
    }
    const sx = clamp((px + 0.5 - cx) / rx, -1, 1), sy = clamp((py + 0.5 - cy) / ry, -1, 1);
    const sz = Math.sqrt(Math.max(0.05, 1 - sx * sx * 0.7 - sy * sy * 0.7));
    const n = normalize3([s1.n[0] * 0.6 + sx * 0.4, s1.n[1] * 0.6 + sy * 0.4, s1.n[2] * 0.6 + sz * 0.4]);
    let t = 0.04 + lambert(n[0], n[1], n[2], L) * 0.95 + s1.tone + (valueNoise(px * 0.5, py * 0.5, seed) - 0.5) * 0.12;
    if (sy > 0.2) t -= (sy - 0.2) * (o.ao ?? 0.45);
    if (b2 - b1 < 1.1) t -= (o.crack ?? 0.3);                 // facet seams
    else if (b2 - b1 < 2.2 && n[1] < -0.2) t += 0.08;         // lit lip on top facets
    pc._lastN = n;
    return rampAt(ramp, t, px, py);
  }, (px, py) => ({ n: [pc._lastN[0], pc._lastN[1]], h: 0.8, occ: o.occluder ? 1 : 0 }));
}

// Dark foliage silhouette clump. o: {color, rim, seed, fronds, density}
export function foliage(pc, x, y, w, h, o = {}) {
  const col = hex(o.color || '#081010'), rim = hex(o.rim || '#16282a'), rng = new RNG(o.seed || 11), seed = o.seed || 11;
  const blobs = o.blobs || Math.max(3, Math.round(w / 14));
  for (let i = 0; i < blobs; i++) {
    const bx = x + rng.range(0.05, 0.95) * w, r = rng.range(0.25, 0.55) * Math.min(h, w * 0.5);
    const by = y + h - r * rng.range(0.4, 1.0);
    pc.ellipse(bx, by, r * rng.range(1, 1.5), r, (px, py) => {
      const n = fbm(px * 0.25, py * 0.25, 3, seed);
      const ddx = (px - bx) / (r * 1.25), ddy = (py - by) / r;
      return ddx * ddx + ddy * ddy < 0.65 + n * 0.5 ? col : null;
    });
  }
  pc.rect(x, y + h - 4, w, 4, col);
  // fronds / grass blades
  const nf = o.fronds ?? Math.round(w / 3);
  for (let i = 0; i < nf; i++) {
    const fx = x + rng.range(0, w), fy = y + h - rng.range(2, h * 0.7), len = rng.range(4, 14), a = rng.range(-2.4, -0.7);
    for (let s = 0; s < len; s++) {
      const bend = s * s * 0.012 * (a < -1.57 ? -1 : 1);
      pc.set(fx + Math.cos(a) * s + bend * 8, fy + Math.sin(a) * s, col);
    }
  }
  // rim light on top edges
  for (let py = y; py < y + h; py++) for (let px = x; px < x + w; px++) {
    if (pc.alpha(px, py) && !pc.alpha(px, py - 1) && hash2(px, py, seed) < (o.rimChance ?? 0.7)) pc.set(px, py, rim);
  }
}

// Soft cloud / steam puff baked to pixels (for particle sprites).
export function puff(pc, cx, cy, r, o = {}) {
  const ramp = (o.ramp || makeRamp(['#5a8a86', '#a4dcd0', '#e8fff8'], 5)).map(hex);
  const L = [0.5, -0.7], seed = o.seed || 5;
  pc.circle(cx, cy, r, (px, py, u, v) => {
    const n = fbm(px * 0.3, py * 0.3, 3, seed);
    const d = u * u + v * v;
    if (d > 0.55 + n * 0.5) return null;
    const t = 0.55 + (u * L[0] + v * L[1]) * 0.45 + (n - 0.5) * 0.4;
    return rampAt(ramp, t, px, py);
  }, { h: 0.3 });
}

// ---------------------------------------------------------------- atlas & cache
// Shelf-packed texture atlas holding albedo / normal / emissive pages. When a page is full a
// new page (its own texture set) is created, so callers never run out of space.
class AtlasPage {
  constructor(gl, size) {
    this.size = size;
    this.set = { albedo: createTexture(gl, size, size), nrm: createTexture(gl, size, size), emi: createTexture(gl, size, size), w: size, h: size };
    this.shelves = []; this.y = 0;
  }
  alloc(w, h) {
    w += 2; h += 2; // 1px gutter
    let best = null;
    for (const s of this.shelves) if (h <= s.h && s.x + w <= this.size && (!best || s.h < best.h)) best = s;
    if (best && h > best.h * 0.5) { const r = { x: best.x, y: best.y }; best.x += w; return r; }
    if (this.y + h > this.size) { if (best) { const r = { x: best.x, y: best.y }; best.x += w; return r; } return null; }
    const s = { x: w, y: this.y, h }; this.shelves.push(s); this.y += h;
    return { x: 0, y: s.y };
  }
}
export class Atlas {
  constructor(gl, size = 2048) { this.gl = gl; this.size = size; this.pages = [new AtlasPage(gl, size)]; this.used = 0; }
  get set() { return this.pages[0].set; }
  // Free every page except page 0 (boot-time sprites: HUD, font, player fx live there and stay valid).
  reset() {
    const gl = this.gl;
    for (const p of this.pages.slice(1)) for (const k of ['albedo', 'nrm', 'emi']) gl.deleteTexture(p.set[k]);
    this.pages.length = 1;
  }
  get y() { return this.pages[this.pages.length - 1].y + (this.pages.length - 1) * this.size; }
  add(pc) {
    if (pc.w + 2 > this.size || pc.h + 2 > this.size) throw new Error(`Sprite ${pc.w}x${pc.h} larger than atlas page; use canvasSet()`);
    let page = null, r = null;
    for (const p of this.pages) { r = p.alloc(pc.w, pc.h); if (r) { page = p; break; } }
    if (!r) { page = new AtlasPage(this.gl, this.size); this.pages.push(page); r = page.alloc(pc.w, pc.h); }
    const gl = this.gl, d = pc.toData(), x = r.x + 1, y = r.y + 1;
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    for (const [k, arr] of [['albedo', d.albedo], ['nrm', d.nrm], ['emi', d.emi]]) {
      gl.bindTexture(gl.TEXTURE_2D, page.set[k]);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, pc.w, pc.h, gl.RGBA, gl.UNSIGNED_BYTE, arr);
    }
    this.used += pc.w * pc.h;
    return { set: page.set, x, y, w: pc.w, h: pc.h };
  }
}

let _atlas = null;
const _cache = new Map();
export function setAtlas(a) { _atlas = a; }
export function getAtlas() { return _atlas; }
// Build-once sprite cache: cached('lamp:3', () => pixelCanvas) -> sprite {set,x,y,w,h, ...meta}
export function cached(key, build) {
  let s = _cache.get(key);
  if (!s) {
    const pc = build();
    s = _atlas.add(pc);
    if (pc.meta) Object.assign(s, pc.meta);
    _cache.set(key, s);
  }
  return s;
}
export function clearCache() { _cache.clear(); }
// District change: drop atlas pages 1+ and their cache entries (sprites on page 0 stay cached and valid).
// Anything holding a cached() sprite across room loads must re-fetch it via cached(key) afterwards.
export function trimAtlas() {
  if (!_atlas || _atlas.pages.length <= 1) return 0;
  const keep = _atlas.pages[0].set; let n = 0;
  for (const [k, s] of _cache) if (s.set !== keep) { _cache.delete(k); n++; }
  _atlas.reset();
  return n;
}

// A standalone texture set for a PixelCanvas (large baked layers, dynamic sprites).
export function canvasSet(gl, pc) {
  const d = pc.toData();
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  return {
    albedo: createTexture(gl, pc.w, pc.h, { data: d.albedo }),
    nrm: createTexture(gl, pc.w, pc.h, { data: d.nrm }),
    emi: createTexture(gl, pc.w, pc.h, { data: d.emi }),
    w: pc.w, h: pc.h,
  };
}
// Re-upload a PixelCanvas into an existing set (same size) — for per-frame rig rasters.
export function updateSet(gl, set, pc) {
  const d = pc.toData();
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  for (const [k, arr] of [['albedo', d.albedo], ['nrm', d.nrm], ['emi', d.emi]]) {
    gl.bindTexture(gl.TEXTURE_2D, set[k]);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, pc.w, pc.h, gl.RGBA, gl.UNSIGNED_BYTE, arr);
  }
}
export function spriteOf(set) { return { set, x: 0, y: 0, w: set.w, h: set.h }; }
