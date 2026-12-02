// shapes.js — procedural splat sculpting: noise, transforms, surface samplers that
// cover primitives with oriented disc/stroke gaussians, and the light bake.
import { MODE, covDisc, covStroke, covIso } from './splat.js?v=1';

export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash2(x, y) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, y) { let s = 0, a = 0.5, f = 1; for (let i = 0; i < 4; i++) { s += a * vnoise(x * f, y * f); f *= 2.03; a *= 0.5; } return s; }
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const mix = (a, b, t) => a + (b - a) * t;
export const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const mulc = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export function hex(h) { return [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255]; }

// A Moebius-leaning palette: bleached creams, coral and apricot sand, turquoise,
// lilac shadows and a deep violet ink.
export const PAL = {
  cream: hex(0xfbecd0), bone: hex(0xf5eedc), paper: hex(0xfff6e2),
  apricot: hex(0xf6b98a), peach: hex(0xf8cfa4), salmon: hex(0xee9a86), coral: hex(0xe56a5c),
  terracotta: hex(0xc9573f), rust: hex(0xa8452f), ochre: hex(0xdfa548), lemon: hex(0xf3d96a),
  mint: hex(0x9edbb6), sage: hex(0x7fbf9a), teal: hex(0x2fa7a2), turq: hex(0x48cdd3), aqua: hex(0x9fe3e2),
  sky: hex(0xa8dcdc), lilac: hex(0xbba6e3), lavender: hex(0xd8c8f0), violet: hex(0x7867b8),
  plum: hex(0x4b3a6e), pink: hex(0xf3a3c2), rose: hex(0xe9789c), ink: hex(0x2b1f40),
};

export const SUN = [-0.373, 0.53, 0.763];
const SUNH = [-0.439, 0.898], TANE = 0.625;

// ------------------------------------------------------------------ transforms
// R = Ry(yaw) * Rx(tx) * Rz(tz), then per-axis scale
export function tf({ x = 0, y = 0, z = 0, yaw = 0, tx = 0, tz = 0, s = 1, sx = s, sy = s, sz = s } = {}) {
  const cy = Math.cos(yaw), sy_ = Math.sin(yaw), cx = Math.cos(tx), sx_ = Math.sin(tx), cz = Math.cos(tz), sz_ = Math.sin(tz);
  const Ry = [cy, 0, sy_, 0, 1, 0, -sy_, 0, cy];
  const Rx = [1, 0, 0, 0, cx, -sx_, 0, sx_, cx];
  const Rz = [cz, -sz_, 0, sz_, cz, 0, 0, 0, 1];
  const m = mul3(mul3(Ry, Rx), Rz);
  return { m, t: [x, y, z], s: [sx, sy, sz], area: Math.pow(sx * sy * sz, 2 / 3) };
}
function mul3(a, b) {
  const r = new Array(9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j];
  return r;
}

// ------------------------------------------------------------------ the forge
const DEF = { sp: 0.18, a: 1, color: PAL.cream, cfn: null, flags: 0, mode: MODE.SHADE | MODE.OCC | MODE.RECV, obj: 0, stroke: null, sScale: 0.78, thin: 0.13, sway: null, jit: 0.15, dens: 1 };

export class Forge {
  constructor(builder, seed = 1) {
    this.b = builder; this.r = mulberry32(seed); this.st = { ...DEF }; this.g = 1;
    this.w = [0, 0, 0]; this.wn = [0, 0, 0]; this.l = [0, 0, 0]; this.u = {};
  }
  rnd(a = 0, b = 1) { return a + (b - a) * this.r(); }
  group() { this.g = (this.g % 254) + 1; return this.g; }
  style(o = {}) { this.st = { ...DEF, ...o }; if (o.group === undefined) this.st.group = this.group(); return this; }
  info() { const s = this.st; return (s.obj | (s.group << 8) | s.flags) >>> 0; }

  // emit one surface splat: local point/normal through transform T
  emit(T, lx, ly, lz, nx, ny, nz) {
    const s = T.s, m = T.m, st = this.st;
    const px = lx * s[0], py = ly * s[1], pz = lz * s[2];
    const w = this.w, wn = this.wn, l = this.l;
    w[0] = m[0] * px + m[1] * py + m[2] * pz + T.t[0];
    w[1] = m[3] * px + m[4] * py + m[5] * pz + T.t[1];
    w[2] = m[6] * px + m[7] * py + m[8] * pz + T.t[2];
    const qx = nx / s[0], qy = ny / s[1], qz = nz / s[2];
    let ax = m[0] * qx + m[1] * qy + m[2] * qz, ay = m[3] * qx + m[4] * qy + m[5] * qz, az = m[6] * qx + m[7] * qy + m[8] * qz;
    const nl = Math.hypot(ax, ay, az) || 1; ax /= nl; ay /= nl; az /= nl;
    wn[0] = ax; wn[1] = ay; wn[2] = az; l[0] = lx; l[1] = ly; l[2] = lz;
    const c = st.cfn ? st.cfn(w, wn, l, this.u) : st.color;
    if (!c) return;
    const size = st.sp * st.sScale * (1 - st.jit + 2 * st.jit * this.r());
    let cov;
    if (st.stroke) {
      // tangent: horizontal ('h') or up-the-surface ('v')
      let tx = -az, ty = 0, tz = ax; let tl = Math.hypot(tx, tz);
      if (tl < 1e-3) { tx = 1; tz = 0; tl = 1; }
      tx /= tl; tz /= tl;
      if (st.stroke === 'v') { const vx = ay * tz - az * ty, vy = az * tx - ax * tz, vz = ax * ty - ay * tx; tx = vx; ty = vy; tz = vz; }
      cov = covStroke(ax, ay, az, tx, ty, tz, size * 1.55, size * 0.62, size * st.thin);
    } else cov = covDisc(ax, ay, az, size, size * st.thin);
    let info = this.info();
    if (st.sway) info |= (clamp(Math.round(st.sway(w, l)), 0, 15) << 20);
    this.b.push(w[0], w[1], w[2], cov, c[0], c[1], c[2], c.length > 3 ? c[3] : st.a, ax, ay, az, info, st.mode);
  }
  count(area) { const sp = this.st.sp; const n = (area * this.st.dens) / (sp * sp); return Math.floor(n) + (this.r() < n % 1 ? 1 : 0); }

  // surface of revolution; prof = [[y, r], ...] bottom to top. o.sides = polygon prism.
  lathe(T, prof, o = {}) {
    const sides = o.sides || 0, rmod = o.rmod, u = this.u;
    for (let k = 0; k < prof.length - 1; k++) {
      const [y0, r0] = prof[k], [y1, r1] = prof[k + 1];
      const dy = y1 - y0, dr = r1 - r0, L = Math.hypot(dy, dr);
      if (L < 1e-6) continue;
      const nr = dy / L, ny = -dr / L;
      const n = this.count(Math.PI * (Math.abs(r0) + Math.abs(r1)) * L * T.area);
      for (let i = 0; i < n; i++) {
        let t = this.r();
        if (Math.abs(r1 - r0) > 1e-4 && r0 + r1 > 0) { // area-weighted along the segment
          const a = r0, b = r1; t = (Math.sqrt(a * a + (b * b - a * a) * t) - a) / (b - a);
        }
        const th = this.r() * Math.PI * 2;
        let r = r0 + dr * t, thn = th;
        if (sides) {
          const seg = (Math.PI * 2) / sides, k2 = Math.floor(th / seg);
          const off = th - k2 * seg - seg / 2;
          r *= Math.cos(seg / 2) / Math.cos(off);
          thn = k2 * seg + seg / 2;
        }
        if (rmod) r *= rmod(th, y0 + dy * t);
        u.y = y0 + dy * t; u.t = t; u.th = th; u.seg = k; u.fr = (k + t) / (prof.length - 1);
        this.emit(T, r * Math.cos(th), u.y, r * Math.sin(th), nr * Math.cos(thn), ny, nr * Math.sin(thn));
      }
    }
  }
  ellipsoid(T, rx, ry, rz, o = {}) {
    const p = 1.6, area = 4 * Math.PI * Math.pow((Math.pow(rx * ry, p) + Math.pow(rx * rz, p) + Math.pow(ry * rz, p)) / 3, 1 / p);
    const n = this.count(area * T.area), u = this.u;
    const cut = o.cut ?? -Infinity;
    for (let i = 0; i < n; i++) {
      const z = this.r() * 2 - 1, a = this.r() * Math.PI * 2, rr = Math.sqrt(1 - z * z);
      const dx = rr * Math.cos(a), dy = z, dz = rr * Math.sin(a);
      if (dy * ry < cut) continue;
      u.y = dy; u.th = a; u.dx = dx; u.dz = dz;
      this.emit(T, dx * rx, dy * ry, dz * rz, dx / rx, dy / ry, dz / rz);
    }
  }
  // tube through local points with per-point radii
  tube(T, pts, radii) {
    const u = this.u;
    let total = 0; const lens = [];
    for (let k = 0; k < pts.length - 1; k++) { const L = Math.hypot(pts[k + 1][0] - pts[k][0], pts[k + 1][1] - pts[k][1], pts[k + 1][2] - pts[k][2]); lens.push(L); total += L; }
    let acc = 0;
    for (let k = 0; k < pts.length - 1; k++) {
      const a = pts[k], b = pts[k + 1], L = lens[k];
      if (L < 1e-6) continue;
      const d = [(b[0] - a[0]) / L, (b[1] - a[1]) / L, (b[2] - a[2]) / L];
      let h = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      let e1 = cross(d, h); e1 = norm(e1); const e2 = cross(d, e1);
      const r0 = radii[k], r1 = radii[k + 1];
      const n = this.count(Math.PI * (r0 + r1) * L * T.area);
      for (let i = 0; i < n; i++) {
        const t = this.r(), th = this.r() * Math.PI * 2, r = r0 + (r1 - r0) * t;
        const c = Math.cos(th), s = Math.sin(th);
        const nx = c * e1[0] + s * e2[0], ny = c * e1[1] + s * e2[1], nz = c * e1[2] + s * e2[2];
        u.t = (acc + t * L) / total; u.th = th;
        this.emit(T, a[0] + d[0] * L * t + nx * r, a[1] + d[1] * L * t + ny * r, a[2] + d[2] * L * t + nz * r, nx, ny, nz);
      }
      acc += L;
    }
  }
  box(T, sx, sy, sz) {
    const faces = [[0, 1, 2, sx, sy, sz], [1, 0, 2, sy, sx, sz], [2, 0, 1, sz, sx, sy]];
    for (const [ax, b1, b2, ha, h1, h2] of faces) for (const sg of [-1, 1]) {
      const n = this.count(4 * h1 * h2 * T.area);
      for (let i = 0; i < n; i++) {
        const p = [0, 0, 0], q = [0, 0, 0];
        p[ax] = sg * ha; p[b1] = (this.r() * 2 - 1) * h1; p[b2] = (this.r() * 2 - 1) * h2; q[ax] = sg;
        this.u.face = ax * 2 + (sg > 0 ? 1 : 0);
        this.emit(T, p[0], p[1], p[2], q[0], q[1], q[2]);
      }
    }
  }
  // a free-floating round splat (glows, halos, fire)
  dot(x, y, z, size, c, a) {
    this.b.push(x, y, z, covIso(size), c[0], c[1], c[2], a ?? this.st.a, 0, 1, 0, this.info(), this.st.mode);
  }
}
export function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
export function norm(a) { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }

// ------------------------------------------------------------------ light bake
// Toon light in three bands (sunlit / mid / lilac shadow), plus cast shadows marched
// through a coarse height field of every occluding splat.
export function bake(b, groundH, from = 0, to = b.n) {
  const G = 0.5, X0 = -60, NG = 240;
  const hmax = new Float32Array(NG * NG), fmin = new Float32Array(NG * NG).fill(1e9), fmax = new Float32Array(NG * NG).fill(-1e9);
  for (let j = 0; j < NG; j++) for (let i = 0; i < NG; i++) hmax[j * NG + i] = groundH(X0 + (i + 0.5) * G, X0 + (j + 0.5) * G);
  let top = -1e9;
  for (let i = from; i < to; i++) {
    const md = b.mode[i];
    if (!(md & (MODE.OCC | MODE.FLOAT))) continue;
    const x = b.pos[i * 3], y = b.pos[i * 3 + 1], z = b.pos[i * 3 + 2];
    const ci = Math.floor((x - X0) / G), cj = Math.floor((z - X0) / G);
    if (ci < 0 || cj < 0 || ci >= NG || cj >= NG) continue;
    const c = cj * NG + ci;
    if (md & MODE.FLOAT) { if (y < fmin[c]) fmin[c] = y; if (y > fmax[c]) fmax[c] = y; }
    else if (y > hmax[c]) hmax[c] = y;
    if (y > top) top = y;
  }
  const occluded = (x, y, z) => {
    for (let d = 0.7; d < 60; d += 0.42) {
      const sy = y + d * TANE;
      if (sy > top) return false;
      const ci = Math.floor((x + SUNH[0] * d - X0) / G), cj = Math.floor((z + SUNH[1] * d - X0) / G);
      if (ci < 0 || cj < 0 || ci >= NG || cj >= NG) return false;
      const c = cj * NG + ci;
      if (hmax[c] > sy + 0.12) return true;
      if (fmin[c] < sy && fmax[c] > sy) return true;
    }
    return false;
  };
  for (let i = from; i < to; i++) {
    const md = b.mode[i];
    const q = i * 4, col = b.col;
    if (!(md & MODE.SHADE)) continue;
    const nx = b.nrm[i * 3], ny = b.nrm[i * 3 + 1], nz = b.nrm[i * 3 + 2];
    let lit = nx * SUN[0] + ny * SUN[1] + nz * SUN[2];
    if (md & MODE.RECV) {
      const x = b.pos[i * 3] + nx * 0.18, y = b.pos[i * 3 + 1] + ny * 0.18, z = b.pos[i * 3 + 2] + nz * 0.18;
      if (lit > 0 && occluded(x, y, z)) lit = -0.2;
    }
    const soft = md & MODE.DYN ? 0.55 : 1;
    const tl = smooth(-0.02, 0.12, lit), th = smooth(0.48, 0.6, lit);
    const r = col[q], g = col[q + 1], bl = col[q + 2];
    // lilac shadow: multiply and push toward violet
    let sr = r * 0.6 + 0.07, sg = g * 0.52 + 0.05, sb = bl * 0.7 + 0.16;
    let mr = r * 0.95, mg = g * 0.94, mb = bl * 0.95;
    let lr = r * 1.04 + 0.03, lg = g * 1.03 + 0.025, lb = bl * 1.0;
    let cr = mix(sr, mr, tl), cg = mix(sg, mg, tl), cb = mix(sb, mb, tl);
    cr = mix(cr, lr, th); cg = mix(cg, lg, th); cb = mix(cb, lb, th);
    if (ny < -0.3) { const k = smooth(-0.3, -1, ny) * 0.25; cr = mix(cr, 0.42, k); cg = mix(cg, 0.33, k); cb = mix(cb, 0.62, k); }
    col[q] = mix(r, cr, soft); col[q + 1] = mix(g, cg, soft); col[q + 2] = mix(bl, cb, soft);
    const shade = Math.round((1 - tl) * 15 * soft);
    b.info[i] = (b.info[i] | (shade << 16)) >>> 0;
  }
}
