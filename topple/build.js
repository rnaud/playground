// Topple: what can be put on the table. A Build is the list of bodies as placed (the "before the push"
// state); prefabs and the ready-made scenes are functions that add items to it.

import { STRIDE, MAX_BODIES, SHAPE, FLAG, MAT } from './materials.js';
import { fractureBox, fractureColumn, fractureVase } from './fracture.js';

export const DOM = { t: 0.045, h: 0.24, w: 0.12, gap: 0.26 };        // half extents of a domino and the spacing of a run

const hex = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255].map((c) => Math.pow(c, 2.2));
export const PAINT = [0xd8402f, 0xf0b23a, 0x2f7f8f, 0x3f8f56, 0xe8804a, 0x27405e, 0xf3e9d2, 0x9a4f7a].map(hex);
const IVORY = hex(0xf2ead8), BRICKS = [0xa8492f, 0xb5573a, 0x96412b, 0xc0623f].map(hex), STONE = hex(0xcfc8b8), PLASTER = hex(0xf1ece2), STEEL = hex(0x5c6066), CARD = hex(0xf7f3ea), TIMBER = hex(0xb98a55);
const GLASS = [0x7fd0c8, 0xe8a04a, 0xd85a6a, 0x8fb4e8, 0xb8e07a].map(hex);

let seedCounter = 1;
const rnd = (() => { let s = 12345; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; })();

export class Build {
  constructor() {
    this.D = new Float32Array(MAX_BODIES * STRIDE);
    this.C = new Float32Array(MAX_BODIES * 4);
    this.clear();
  }
  clear() { this.n = 0; this.items = []; this.nextId = 1; this.cur = null; this.fx = 0; this.fz = 0; this.fyaw = 0; }

  begin(name, x = 0, z = 0, yaw = 0) {
    this.fx = x; this.fz = z; this.fyaw = yaw; this.fc = Math.cos(yaw); this.fs = Math.sin(yaw);
    this.cur = { id: this.nextId++, name, first: this.n, count: 0, joints: [], groups: [], shards: [], ropes: [], dead: false, x, z };
    return this.cur;
  }
  end() { const it = this.cur; it.count = this.n - it.first; this.items.push(it); this.cur = null; return it; }

  // o: { yaw, q, mat, color, flags, mass }
  body(shape, hx, hy, hz, x, y, z, o = {}) {
    if (this.n >= MAX_BODIES) return -1;
    const i = this.n++, d = i * STRIDE, D = this.D, c = this.fc, s = this.fs;
    let q = o.q;
    if (!q) { const a = (o.yaw || 0) / 2; q = [0, Math.sin(a), 0, Math.cos(a)]; }
    const a = this.fyaw / 2, fy = Math.sin(a), fw = Math.cos(a);       // frame yaw (x) body rotation
    const qx = fw * q[0] + fy * q[2], qy = fw * q[1] + fy * q[3], qz = fw * q[2] - fy * q[0], qw = fw * q[3] - fy * q[1];
    D[d] = shape; D[d + 1] = hx; D[d + 2] = hy; D[d + 3] = hz;
    D[d + 4] = this.fx + x * c + z * s; D[d + 5] = y; D[d + 6] = this.fz - x * s + z * c;
    D[d + 7] = qx; D[d + 8] = qy; D[d + 9] = qz; D[d + 10] = qw;
    D[d + 11] = o.mat ?? MAT.WOOD; D[d + 12] = o.flags || 0; D[d + 13] = this.cur.id; D[d + 14] = o.mass || 1; D[d + 15] = 0;
    const col = o.color || PAINT[0];
    this.C[i * 4] = col[0]; this.C[i * 4 + 1] = col[1]; this.C[i * 4 + 2] = col[2]; this.C[i * 4 + 3] = o.seed ?? rnd();
    return i;
  }
  box(hx, hy, hz, x, y, z, o) { return this.body(SHAPE.BOX, hx, hy, hz, x, y, z, o); }
  ball(r, x, y, z, o) { return this.body(SHAPE.BALL, r, r, r, x, y, z, o); }
  cyl(r, hh, x, y, z, o) { return this.body(SHAPE.CYL, r, hh, r, x, y, z, o); }

  // a breakable object from pre-cut cells, placed with its centre at x, y, z
  breakable(cells, x, y, z, o = {}) {
    const first = this.n, yaw = o.yaw || 0, c = Math.cos(yaw), s = Math.sin(yaw), hulls = [], adj = [];
    for (const cell of cells) {
      const lx = cell.c[0], ly = cell.c[1], lz = cell.c[2];
      const i = this.body(SHAPE.SHARD, cell.half[0], cell.half[1], cell.half[2], x + lx * c + lz * s, y + ly, z - lx * s + lz * c, { ...o, yaw });
      if (i < 0) break;
      hulls.push(cell.hull); adj.push(cell.adj);
      this.cur.shards.push({ i, pos: cell.pos, nor: cell.nor, inner: cell.inner, glass: o.mat === MAT.GLASS });
    }
    this.cur.groups.push({ first, count: this.n - first, mat: o.mat, hulls, adj: adj.map((a) => a.filter((k) => k < this.n - first)) });
    return first;
  }
}

// ---- dominoes along a path ------------------------------------------------------------------------------

export function smoothPath(pts, rounds = 2) {
  let p = pts;
  for (let r = 0; r < rounds && p.length > 2; r++) {
    const q = [p[0]];
    for (let i = 0; i < p.length - 1; i++) { const a = p[i], b = p[i + 1]; q.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); }
    q.push(p[p.length - 1]); p = q;
  }
  return p;
}

// positions and headings every `gap` along a polyline of [x, z]
export function layout(pts, gap = DOM.gap) {
  const out = [];
  if (pts.length < 2) return out;
  let acc = 0, next = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
    if (len < 1e-6) continue;
    while (next <= acc + len) { const t = (next - acc) / len; out.push([a[0] + dx * t, a[1] + dz * t, Math.atan2(-dz, dx)]); next += gap; }
    acc += len;
  }
  // headings from neighbours read better than from the segment each one happens to sit on
  for (let i = 1; i < out.length - 1; i++) out[i][2] = Math.atan2(-(out[i + 1][1] - out[i - 1][1]), out[i + 1][0] - out[i - 1][0]);
  return out;
}

export function dominoes(k, spots, colorAt, scale = 1) {
  let first = -1;
  for (const [x, z, yaw] of spots) {
    const i = k.box(DOM.t * scale, DOM.h * scale, DOM.w * scale, x, DOM.h * scale, z, { yaw, mat: MAT.IVORY, color: colorAt ? colorAt(x, z) : IVORY, flags: FLAG.DOMINO });
    if (first < 0) first = i;
  }
  return first;
}

// a run of dominoes that each stand a little taller than the last, so a small one can fell a tower
export function amplifier(k, x, z, yaw, steps = 8, color) {
  const dx = Math.cos(yaw), dz = -Math.sin(yaw);
  let d = 0, s = 1;
  for (let i = 0; i < steps; i++) {
    d += DOM.h * 2 * s * 0.65; s *= 1.25;
    k.box(DOM.t * s, DOM.h * s, DOM.w * s, x + dx * d, DOM.h * s, z + dz * d, { yaw, mat: MAT.IVORY, color: color || PAINT[i % PAINT.length], seed: 2 });
  }
  return d + DOM.h * 2 * s * 0.5;          // where the last one's top comes down
}

// ---- prefabs: each adds one item around the origin of the frame set by begin() -----------------------------

export const PREFABS = {
  tower: { label: 'Block tower', build(k, o = {}) {
    const layers = o.layers || 14, hx = 0.36, hy = 0.15, hz = 1.1;
    for (let l = 0; l < layers; l++) for (let j = -1; j <= 1; j++) {
      const col = PAINT[(l + j + 8) % 6];
      if (l % 2) k.box(hx, hy, hz, j * 0.74, hy + l * hy * 2, 0, { color: col }); else k.box(hz, hy, hx, 0, hy + l * hy * 2, j * 0.74, { color: col });
    }
  } },
  stack: { label: 'Stack', build(k, o = {}) {
    const n = o.n || 12;
    for (let i = 0; i < n; i++) k.box(0.25, 0.25, 0.25, 0, 0.25 + i * 0.5, 0, { color: PAINT[i % 6], yaw: o.exact ? 0 : (rnd() - 0.5) * 0.12, flags: o.flags || 0 });
  } },
  pyramid: { label: 'Pyramid', build(k, o = {}) {
    const base = o.base || 7, s = 0.25;
    for (let l = 0; l < base; l++) { const m = base - l; for (let a = 0; a < m; a++) for (let b = 0; b < m; b++) k.box(s, s, s, (a - (m - 1) / 2) * 0.52, s + l * 0.5, (b - (m - 1) / 2) * 0.52, { color: PAINT[(l * 2 + ((a + b) & 1)) % 6] }); }
  } },
  wall: { label: 'Brick wall', build(k, o = {}) {
    const w = o.w || 12, h = o.h || 9;
    for (let r = 0; r < h; r++) { const odd = r & 1; for (let c = 0; c < w + odd; c++) {
      let hx = 0.3, x = (c - w / 2 + 0.5 - odd * 0.5) * 0.6;
      if (odd && (c === 0 || c === w)) { hx = 0.15; x += c === 0 ? 0.15 : -0.15; }
      k.box(hx, 0.15, 0.15, x, 0.15 + r * 0.3, 0, { mat: MAT.BRICK, color: BRICKS[(rnd() * 4) | 0] });
    } }
  } },
  cards: { label: 'Card house', build(k, o = {}) {
    const levels = o.levels || 3, L = 0.45, th = 0.012, hw = 0.3, ang = 0.33, dx = Math.sin(ang) * L, top = Math.cos(ang) * L * 2;
    for (let lv = 0; lv < levels; lv++) {
      const n = levels - lv, y0 = lv * (top + th * 2 + 0.004);
      for (let a = 0; a < n; a++) {
        const cx = (a - (n - 1) / 2) * dx * 4;
        for (const s of [-1, 1]) k.box(th, L, hw, cx + s * (dx + th * Math.cos(ang)), y0 + top / 2, 0, { q: [0, 0, Math.sin(s * ang / 2), Math.cos(s * ang / 2)], mat: MAT.CARD, color: s < 0 ? PAINT[0] : PAINT[5] });
      }
      if (n > 1) k.box((n - 1) * dx * 2 + 0.1, th, hw, 0, y0 + top + th + 0.002, 0, { mat: MAT.CARD, color: CARD });   // one long card across the peaks
    }
  } },
  ramp: { label: 'Ramp', build(k) {
    const a = 0.32, L = 3.2, c = Math.cos(a), s = Math.sin(a), q = [0, 0, Math.sin(-a / 2), Math.cos(-a / 2)];
    k.box(L, 0.08, 0.7, 0, s * L + 0.1, 0, { q, flags: FLAG.FIXED, color: TIMBER });
    for (const z of [-0.74, 0.74]) k.box(L, 0.2, 0.05, 0, s * L + 0.3, z, { q, flags: FLAG.FIXED, color: PAINT[2] });
    k.box(0.1, s * L, 0.6, -c * L + 0.12, s * L, 0, { flags: FLAG.FIXED, color: TIMBER });
    k.ball(0.42, -c * L + 0.8, 2 * s * L + 0.42, 0, { mat: MAT.WOOD, color: PAINT[0], flags: FLAG.HELD });
  } },
  ballrun: { label: 'Ball run', build(k) {
    const a = 0.2, L = 3;
    for (let lv = 0; lv < 3; lv++) {
      const dir = lv % 2 ? -1 : 1, y = 6.2 - lv * 2.1, q = [0, 0, Math.sin(-dir * a / 2), Math.cos(-dir * a / 2)], x = dir * 0.5;
      k.box(L, 0.07, 0.6, x, y, 0, { q, flags: FLAG.FIXED, color: TIMBER });
      for (const z of [-0.64, 0.64]) k.box(L, 0.22, 0.05, x, y + 0.2, z, { q, flags: FLAG.FIXED, color: PAINT[lv + 1] });
      if (lv < 2) k.box(0.06, 1.3, 0.7, x + dir * (L + 0.75), y - 1.4, 0, { flags: FLAG.FIXED, color: PAINT[5] });
    }
    for (const x of [-3.2, 3.9]) for (const z of [-0.8, 0.8]) k.box(0.09, 3.3, 0.09, x, 3.3, z, { flags: FLAG.FIXED, color: TIMBER });
    k.ball(0.45, -1.8, 7.4, 0, { mat: MAT.STEEL, color: STEEL, flags: FLAG.HELD });
  } },
  seesaw: { label: 'Seesaw', build(k) {
    k.cyl(0.32, 0.5, 0, 0.32, 0, { q: [Math.SQRT1_2, 0, 0, Math.SQRT1_2], flags: FLAG.FIXED, color: PAINT[5] });
    const plank = k.box(2.4, 0.06, 0.45, 0, 0.71, 0, { color: TIMBER });
    k.cur.joints.push({ type: 'hinge', a: -1, b: plank, pa: [k.fx, 0.71, k.fz], pb: [0, 0, 0], axis: [0, 0, 1], axisA: [k.fs, 0, k.fc] });
    k.box(0.25, 0.25, 0.25, 2.0, 1.05, 0, { color: PAINT[1] });
    k.ball(0.5, -1.9, 6, 0, { mat: MAT.STEEL, color: STEEL, flags: FLAG.HELD });
  } },
  pane: { label: 'Glass pane', build(k, o = {}) {
    const w = o.w || 1.3, h = o.h || 1.3, col = o.color || GLASS[(rnd() * GLASS.length) | 0];
    k.breakable(fractureBox(0.035, h, w, o.cells || 38, seedCounter++ * 7919, 0), 0, h + 0.1, 0, { mat: MAT.GLASS, color: col });
    for (const z of [-w * 0.7, w * 0.7]) for (const x of [-0.13, 0.13]) k.box(0.085, 0.12, 0.2, x, 0.12, z, { flags: FLAG.FIXED, color: TIMBER });
    k.box(0.2, 0.05, w, 0, 0.05, 0, { flags: FLAG.FIXED, color: TIMBER });
  } },
  column: { label: 'Column', build(k, o = {}) {
    const hh = o.hh || 2.2, r = 0.42;
    k.box(0.6, 0.15, 0.6, 0, 0.15, 0, { mat: MAT.STONE, color: STONE });
    k.breakable(fractureColumn(r, hh, 24, seedCounter++ * 104729), 0, 0.3 + hh, 0, { mat: MAT.STONE, color: STONE });
    k.box(0.58, 0.14, 0.58, 0, 0.3 + hh * 2 + 0.14, 0, { mat: MAT.STONE, color: STONE });
  } },
  vase: { label: 'Vase', build(k, o = {}) {
    const v = o.variant ?? ((rnd() * 3) | 0), H = [1.7, 1.3, 2.1][v], col = o.color || PAINT[(rnd() * 5) | 0];
    const prof = [(t) => 0.22 + 0.42 * Math.sin(Math.min(1, t * 1.25) * Math.PI) ** 1.3 * (1 - t * 0.35) + 0.12 * Math.max(0, t - 0.8) * 5 * 0.3,
      (t) => 0.3 + 0.35 * Math.sin(t * 2.4) + 0.05 * t, (t) => 0.2 + 0.3 * Math.sin(Math.min(1, t * 1.6) * Math.PI) * (1 - t * 0.5) + 0.25 * Math.max(0, t - 0.75) ** 1.5 * 4][v];
    k.breakable(fractureVase(prof, H, 0.045, 16, seedCounter++ * 31337), 0, H / 2 + 0.002, 0, { mat: MAT.CERAMIC, color: col });
  } },
  plaster: { label: 'Plaster wall', build(k, o = {}) {
    k.breakable(fractureBox(o.w || 1.8, o.h || 1.3, 0.12, o.cells || 42, seedCounter++ * 2971), 0, (o.h || 1.3) + 0.002, 0, { mat: MAT.PLASTER, color: PLASTER });
  } },
  wrecker: { label: 'Wrecking ball', build(k, o = {}) {
    const H = o.height || 11, len = o.len || 8, pull = o.pull ?? 1.05, span = 3.4;
    for (const z of [-span, span]) { k.box(0.22, H / 2, 0.22, 0, H / 2, z, { flags: FLAG.FIXED, color: PAINT[1] }); k.box(1.2, 0.12, 0.5, 0, 0.12, z, { flags: FLAG.FIXED, color: PAINT[5] }); }
    k.box(0.26, 0.26, span + 0.4, 0, H + 0.26, 0, { flags: FLAG.FIXED, color: PAINT[1] });
    const bx = -Math.sin(pull) * len, by = H - Math.cos(pull) * len;
    const ball = k.ball(o.r || 1.0, bx, by, 0, { mat: MAT.STEEL, color: STEEL, flags: FLAG.HELD, mass: o.mass || 1 });
    const wx = k.D[ball * STRIDE + 4], wz = k.D[ball * STRIDE + 6];
    const ax = k.fx, az = k.fz;
    k.cur.joints.push({ type: 'rope', a: -1, b: ball, pa: [ax, H, az], pb: [0, 0, 0], len });
    const links = 26, lf = k.n;
    for (let i = 0; i < links; i++) k.box(0.05, 0.16, 0.05, bx, by, 0, { flags: FLAG.GHOST | FLAG.FIXED, mat: MAT.STEEL, color: STEEL });
    k.cur.ropes.push({ anchor: [ax, H, az], ball, first: lf, count: links, r: o.r || 1.0 });
    void wx; void wz;
  } },
};

// ---- the ready-made scenes --------------------------------------------------------------------------------

const place = (k, name, x, z, yaw, o) => { k.begin(name, x, z, yaw); PREFABS[name].build(k, o); return k.end(); };

// A flower of twelve interleaved spiral arms, about twenty thousand dominoes. A steel ball dropped into the
// middle starts all twelve at once; each arm leaves the disc along its own wandering path, grows through a
// run of ever larger dominoes and fells whatever stands at the end of it.
function bloom(k) {
  const K = 12, w = 0.37, b = K * w / (2 * Math.PI), r0 = 2.3, rin = 0.845, R = 24.2;
  const petal = (x, z) => {
    const r = Math.hypot(x, z), a = Math.atan2(z, x);
    if (r < 3.2) return PAINT[1];
    const ring = Math.floor((r - 3.2) / 3.6), n = 6 + ring * 2;
    const wob = Math.sin(a * n + ring * 1.3 + Math.sin(r * 0.9) * 0.5), band = ((r - 3.2) / 3.6) % 1;
    const inPetal = wob > (band - 0.5) * 1.5;
    const sets = [[0, 6], [2, 1], [4, 5], [3, 6], [0, 1], [7, 2]];
    const s = sets[ring % sets.length];
    return PAINT[inPetal ? s[0] : s[1]];
  };
  k.begin('spiral');
  const ends = [];
  for (let j = 0; j < K; j++) {
    const phi = (j / K) * Math.PI * 2, pts = [];
    let r = rin, a = phi;
    const psiEnd = Math.atan(r0 / b);
    while (r < R) {
      pts.push([Math.cos(a) * r, Math.sin(a) * r]);
      let psi; if (r < r0) { const t = (r - rin) / (r0 - rin); psi = psiEnd * t * t * (3 - 2 * t); } else psi = Math.atan(r / b);
      const ds = 0.04; r += Math.cos(psi) * ds; a += Math.sin(psi) * ds / r;
    }
    // leave the disc: swing outwards and wander off to a target
    const out = 6 + ((j * 5) % 4) * 2.6, t0 = Math.atan2(pts[pts.length - 1][1] - pts[pts.length - 6][1], pts[pts.length - 1][0] - pts[pts.length - 6][0]);
    let x = pts[pts.length - 1][0], z = pts[pts.length - 1][1], h = t0; const radial = a;
    for (let s = 0; s < out + 3.5; s += 0.08) { h += Math.sin(angDiff(radial, h)) * 0.08 * 0.9 + Math.sin(s * 1.1 + j) * 0.012; x += Math.cos(h) * 0.08; z += Math.sin(h) * 0.08; pts.push([x, z]); }
    const sp = layout(pts), L = sp[sp.length - 1];
    dominoes(k, sp, petal);
    ends.push([L[0], L[1], -L[2]]);
  }
  k.end();
  k.begin('starter'); k.ball(1.05, 0, 1.75, 0, { mat: MAT.STEEL, color: STEEL, flags: FLAG.HELD }); k.end();
  const targets = ['tower', 'pane', 'pyramid', 'column', 'wall', 'vase'];
  ends.forEach(([x, z, h], j) => {
    const yaw = -h, dx = Math.cos(h), dz = Math.sin(h);
    const kind = targets[j % targets.length];
    k.begin('amplifier'); const len = amplifier(k, x, z, yaw, kind === 'pane' || kind === 'vase' ? 8 : 10, PAINT[j % 6]) - 0.9; k.end();
    const at = (d, side = 0) => [x + dx * (len + d) - dz * side, z + dz * (len + d) + dx * side];
    if (kind === 'tower') { for (const sd of [-1.1, 0, 1.1]) place(k, 'stack', ...at(2.5 + Math.abs(sd) * 0.5, sd), yaw, { n: sd ? 14 : 18 }); place(k, 'tower', ...at(4.6), yaw, { layers: 12 }); }
    else if (kind === 'pyramid') place(k, 'pyramid', ...at(1.9), yaw, { base: 8 });
    else if (kind === 'wall') { place(k, 'wall', ...at(0.1), yaw + Math.PI / 2, { w: 12, h: 12 }); place(k, 'wall', ...at(1.5), yaw + Math.PI / 2, { w: 10, h: 8 }); }
    else if (kind === 'pane') for (let i = 0; i < 3; i++) place(k, 'pane', ...at(-0.1 + i * 1.6), yaw, { w: 1.5, h: 1.6 });
    else if (kind === 'column') {
      for (const s of [-1.3, 0, 1.3]) place(k, 'column', ...at(0.5, s), yaw, {});
      const [lx, lz] = at(0.5); k.begin('lintel', lx, lz, yaw + Math.PI / 2); k.box(2.1, 0.22, 0.55, 0, 5.2, 0, { mat: MAT.STONE, color: STONE }); k.end();
    } else {
      for (let i = 0; i < 6; i++) { const [vx, vz] = at(0.1 + ((i / 2) | 0) * 1.0, ((i & 1) - 0.5) * 1.05); place(k, 'vase', vx, vz, i, { variant: i % 3, color: PAINT[(i + j) % 5] }); }
    }
  });
  return { name: 'bloom', camera: { target: [0, 0.5, 0], dist: 46, az: 0.6, el: 0.72 }, pushes: [], follow: true };
}
const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
function liftItem(k, dy) { for (let i = k.cur.first; i < k.n; i++) k.D[i * STRIDE + 5] += dy; }

// A three-storey brick house with glass in every window, and a crane with a steel ball drawn back beside it.
function demolition(k) {
  const W = 16, Dp = 10, storeys = 3, rows = 10, HX = 2;
  const lx = W * 0.6, lz = Dp * 0.6, wins = [];
  k.begin('house', HX, 0, 0);
  // one wall: rows of bricks in running bond, with square openings left for the windows and a timber lintel over each
  const run = (n, ox, oz, yaw) => {
    const dx = Math.cos(yaw), dz = -Math.sin(yaw), L = n * 0.6, holes = [];
    for (let u = 1.2; u + 1.2 <= L - 1.19; u += 2.4) holes.push([u, u + 1.2]);
    const piece = (u0, u1, y, timber) => { if (u1 - u0 < 0.05) return; const u = (u0 + u1) / 2; k.box((u1 - u0) / 2, 0.15, 0.15, ox + dx * u, y, oz + dz * u, { yaw, mat: timber ? MAT.WOOD : MAT.BRICK, color: timber ? TIMBER : BRICKS[(rnd() * 4) | 0] }); };
    for (let s = 0; s < storeys; s++) {
      const y0 = s * (rows * 0.3 + 0.2);
      for (const [a, b] of holes) wins.push([ox + dx * (a + b) / 2, y0 + 0.9, oz + dz * (a + b) / 2, yaw]);
      for (let r = 0; r < rows; r++) {
        const y = y0 + r * 0.3 + 0.15, cuts = [];
        if (r >= 3 && r <= 7) for (const h of holes) cuts.push(h);
        if (r === 8) for (const [a, b] of holes) { cuts.push([a - 0.3, b + 0.3]); piece(a - 0.3, b + 0.3, y, true); }
        let u = 0, first = true;
        while (u < L - 1e-6) {
          let e = Math.min(L, u + (first && (r & 1) ? 0.3 : 0.6)); first = false;
          let a = u;
          for (const [c0, c1] of cuts) { if (c1 <= a || c0 >= e) continue; piece(a, Math.min(e, c0), y); a = Math.max(a, c1); }
          piece(a, e, y);
          u = e;
        }
      }
    }
  };
  run(W, -lx / 2, -lz / 2 - 0.15, 0); run(W, -lx / 2, lz / 2 + 0.15, 0);
  run(Dp, -lx / 2 + 0.15, lz / 2, Math.PI / 2); run(Dp, lx / 2 - 0.15, lz / 2, Math.PI / 2);
  for (let s = 0; s < storeys; s++) {                     // floors: planks spanning the short way, resting on the long walls
    const y = (s + 1) * (rows * 0.3 + 0.2) - 0.1;
    for (let i = 0; i < 12; i++) k.box(0.375, 0.095, lz / 2 + 0.28, -lx / 2 + 0.4 + i * 0.8, y, 0, { color: TIMBER });
  }
  k.end();
  for (const [x, y, z, yaw] of wins) {
    k.begin('window', HX + x, z, yaw + Math.PI / 2);
    k.breakable(fractureBox(0.06, 0.72, 0.57, 18, seedCounter++ * 7919, 0), 0, y + 0.72 + 0.002, 0, { mat: MAT.GLASS, color: GLASS[0], mass: 0.25 });
    k.end();
  }
  place(k, 'wrecker', -6.4, 0, 0, { height: 13.5, len: 9.5, pull: 0.9, r: 1.25, mass: 0.8 });
  for (let i = 0; i < 5; i++) place(k, 'vase', 11 + (i % 2) * 1.4, -3 + i * 1.5, i, { variant: i % 3 });
  return { name: 'demolition', camera: { target: [1, 3.5, 0], dist: 27, az: -0.75, el: 0.3 }, pushes: [] };
}

// A staircase of blocks with a few thousand marbles held above the top step, toys on every tread and a
// crowd of vases waiting at the bottom.
function avalanche(k) {
  const steps = 9, tread = 2.4, rise = 0.95, width = 11, lean = 0.1;
  k.begin('stairs');
  for (let s = 0; s < steps; s++) {
    const h = (steps - s) * rise;
    const sx = -steps * tread / 2 + s * tread + tread / 2;
    k.box(tread / 2, h / 2, width / 2, sx, h / 2, 0, { flags: FLAG.FIXED, color: s & 1 ? TIMBER : hex(0xa87a48), seed: 0.3 + s * 0.07 });
    // each tread leans a little downhill, so that nothing round comes to rest on it
    k.box(tread / 2 / Math.cos(lean), 0.05, width / 2, sx, h + Math.tan(lean) * tread / 2 - 0.05 / Math.cos(lean) + 0.01, 0, { q: [0, 0, Math.sin(-lean / 2), Math.cos(-lean / 2)], flags: FLAG.FIXED, color: s & 1 ? hex(0xa87a48) : TIMBER });
    for (const z of [-width / 2 - 0.15, width / 2 + 0.15]) k.box(tread / 2, h / 2 + 0.55, 0.15, sx, h / 2 + 0.55, z, { flags: FLAG.FIXED, color: PAINT[s % 2 ? 2 : 5] });   // a rail down each side
  }
  const topX = -steps * tread / 2 - 2.2, topY = steps * rise;
  k.box(2.2, topY / 2, width / 2, topX, topY / 2, 0, { flags: FLAG.FIXED, color: TIMBER });
  const tilt = 0.55, tc = Math.cos(tilt), tt = Math.tan(tilt);          // the hopper floor slopes towards the stairs
  k.box(2.2 / tc, 0.2, width / 2, topX, topY + tt * 2.2 - 0.2 / tc + 0.32, 0, { q: [0, 0, Math.sin(-tilt / 2), Math.cos(-tilt / 2)], flags: FLAG.FIXED, color: hex(0xa87a48) });
  const hop = topY + 6.4;
  for (const z of [-width / 2 - 0.15, width / 2 + 0.15]) k.box(2.2, hop / 2, 0.15, topX, hop / 2, z, { flags: FLAG.FIXED, color: PAINT[0] });
  k.box(0.15, hop / 2, width / 2 + 0.3, topX - 2.35, hop / 2, 0, { flags: FLAG.FIXED, color: PAINT[0] });
  k.end();
  k.begin('marbles');
  const nx = 12, ny = 8, nz = 30;
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) for (let z = 0; z < nz; z++) {
    const r = 0.13 + rnd() * 0.05;
    const bx = topX - 1.9 + x * 0.36 + (y & 1) * 0.1;
    k.ball(r, bx, topY + 0.6 + (topX + 2.2 - bx) * tt + y * 0.36, -width / 2 + 0.4 + z * 0.35 + (y & 1) * 0.1, { mat: MAT.GLASS, color: GLASS[(rnd() * GLASS.length) | 0], flags: FLAG.HELD });
  }
  k.end();
  for (let s = 1; s < steps; s += 1) {
    const x = -steps * tread / 2 + s * tread + tread / 2, y = (steps - s) * rise + Math.tan(lean) * tread / 2 + 0.012;
    for (let j = -2; j <= 2; j++) {
      const z = j * 2.1 + (s & 1 ? 0.6 : -0.6);
      k.begin('toy', x, z, 0);
      const kind = (s + j + 10) % 3;
      if (kind === 0) for (let i = 0; i < 4 + (s % 3); i++) k.box(0.25, 0.25, 0.25, 0, 0.25 + i * 0.5, 0, { color: PAINT[(i + s) % 6] });
      else if (kind === 1) for (let i = 0; i < 5; i++) k.box(DOM.t * 1.6, DOM.h * 1.6, DOM.w * 1.6, -0.6 + i * 0.3, DOM.h * 1.6, 0, { mat: MAT.IVORY, color: PAINT[(i + j + 6) % 6] });
      else { k.box(0.5, 0.12, 0.3, 0, 0.6, 0, { color: PAINT[(s + 2) % 6] }); for (const q of [-0.35, 0.35]) k.box(0.1, 0.24, 0.25, q, 0.24, 0, { color: PAINT[(s + 4) % 6] }); }
      liftItem(k, y); k.end();
    }
  }
  const fx = steps * tread / 2;
  for (let i = 0; i < 26; i++) {
    const row = (i / 9) | 0, col = i % 9;
    place(k, 'vase', fx + 0.95 + row * 1.9 + rnd() * 0.4, (col - 4) * 1.25 + (row & 1) * 0.6, i, { variant: i % 3, color: PAINT[i % 5] });
  }
  for (let i = 0; i < 4; i++) place(k, 'pane', fx + 9.6, (i - 1.5) * 3, 0, { w: 1.2, h: 1.5 });
  return { name: 'avalanche', camera: { target: [3, 3, 0], dist: 32, az: 0.9, el: 0.42 }, pushes: [] };
}

// A little of everything, set up as a chain, for trying the tools on.
function workshop(k) {
  const pts = []; for (let i = 0; i <= 120; i++) { const t = i / 120; pts.push([-12 + t * 16, Math.sin(t * 9) * 2.4 + 5]); }
  const spots = layout(smoothPath(pts)), y0 = spots[0][2];
  k.begin('dominoes'); const first = dominoes(k, spots, (x) => PAINT[((x + 40) | 0) % 6]); k.end();
  const E = spots[spots.length - 1], ex = Math.cos(E[2]), ez = -Math.sin(E[2]);
  k.begin('amplifier'); const len = amplifier(k, E[0], E[1], E[2], 9); k.end();
  for (const sd of [-0.9, 0, 0.9]) place(k, 'stack', E[0] + ex * (len + 1.2) - ez * sd, E[1] + ez * (len + 1.2) + ex * sd, E[2], { n: sd ? 10 : 14 });
  place(k, 'tower', E[0] + ex * (len + 4.4), E[1] + ez * (len + 4.4), E[2], { layers: 12 });
  place(k, 'pyramid', -6, -4, 0.3, { base: 6 }); place(k, 'wall', 2, -6, 0.2, { w: 10, h: 8 });
  place(k, 'pane', 8, -2, 0.5, {}); place(k, 'column', 11, -5, 0, {}); place(k, 'vase', -1, -1.5, 0, {}); place(k, 'vase', 0.6, -2.4, 0, {});
  place(k, 'cards', -9, 0, 0, {}); place(k, 'seesaw', -12, -6, 0, {}); place(k, 'ballrun', 6, -10, 0, {});
  return { name: 'workshop', camera: { target: [0, 1, -1], dist: 26, az: 0.5, el: 0.55 }, pushes: [{ i: first, dv: [Math.cos(y0) * 2.2, 0, -Math.sin(y0) * 2.2], h: 0.2 }] };
}

function empty() { return { name: 'empty', camera: { target: [0, 0.5, 0], dist: 22, az: 0.6, el: 0.6 }, pushes: [] }; }

export const SCENES = {
  bloom: { label: 'Bloom', blurb: '20,000 dominoes in twelve spiral arms', build: bloom },
  demolition: { label: 'Demolition', blurb: 'a wrecking ball through a brick house', build: demolition },
  avalanche: { label: 'Avalanche', blurb: 'marbles down the stairs into the vases', build: avalanche },
  workshop: { label: 'Workshop', blurb: 'a little of everything', build: workshop },
  empty: { label: 'Empty table', blurb: 'build your own', build: empty },
};
