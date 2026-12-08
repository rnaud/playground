// Bulwark: a small builder for merged static meshes (position, normal, colour, data), adapted from festival/town.js.

export function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// ------------------------------------------------------------------------------------------ raw mesh
export class Geo {
  constructor() { this.p = []; this.n = []; this.c = []; this.d = []; this.i = []; }
  v(p, n, c, d) { this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]); this.c.push(c[0], c[1], c[2]); this.d.push(d[0], d[1], d[2], d[3]); return this.p.length / 3 - 1; }
  // data: u, v (metres along a wall, height), kind (0 plain, 1 windowed wall, 2 striped cloth, 3 glowing), seed
  quad(a, b, c, d, col, kind = 0, seed = 0, uv = null) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const w = Math.hypot(ux, uy, uz), h = Math.hypot(vx, vy, vz);
    const q = uv || [[0, a[1]], [w, b[1]], [w, c[1]], [0, d[1]]];
    const k = [a, b, c, d].map((p, j) => this.v(p, [nx, ny, nz], col, [q[j][0], q[j][1], kind, seed]));
    this.i.push(k[0], k[1], k[2], k[0], k[2], k[3]); void h;
  }
  box(x0, y0, z0, x1, y1, z1, col, { kind = 0, seed = 0, top = null, bottom = false } = {}) {
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], col, kind, seed);
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], col, kind, seed + 0.13);
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], col, kind, seed + 0.29);
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], col, kind, seed + 0.41);
    this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], top || col, kind === 1 ? 0 : kind, seed);
    if (bottom) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], col, 0, seed);
  }
  // a box between two points with a square section, for beams, posts and arch segments
  beam(a, b, t, col, kind = 0, seed = 0) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...d) || 1; d[0] /= L; d[1] /= L; d[2] /= L;
    let u = Math.abs(d[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0];
    let s = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]]; const sl = Math.hypot(...s); s = s.map((x) => x / sl * t);
    u = [s[1] * d[2] - s[2] * d[1], s[2] * d[0] - s[0] * d[2], s[0] * d[1] - s[1] * d[0]];
    const P = (o, i, j) => [o[0] + s[0] * i + u[0] * j, o[1] + s[1] * i + u[1] * j, o[2] + s[2] * i + u[2] * j];
    for (const [i0, j0, i1, j1] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) this.quad(P(a, i0, j0), P(a, i1, j1), P(b, i1, j1), P(b, i0, j0), col, kind, seed);
    this.quad(P(b, -1, -1), P(b, 1, -1), P(b, 1, 1), P(b, -1, 1), col, kind, seed);
  }
  // rings: [y, r] pairs; smooth around, faceted along
  lathe(cx, cz, rings, seg, col, { kind = 0, seed = 0, cols = null, sx = 1, sz = 1, cap = true } = {}) {
    const base = [];
    rings.forEach(([y, r], k) => {
      const pr = rings[Math.max(0, k - 1)], nx = rings[Math.min(rings.length - 1, k + 1)];
      const sl = Math.atan2(-(nx[1] - pr[1]), Math.abs(nx[0] - pr[0]) + 1e-5);
      base.push(this.p.length / 3);
      for (let s = 0; s <= seg; s++) {
        const a = s / seg * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        this.v([cx + ca * r * sx, y, cz + sa * r * sz], [ca * Math.cos(sl), Math.sin(sl), sa * Math.cos(sl)], cols ? cols[k] : col, [a * Math.max(r, 0.5), y, kind, seed]);
      }
    });
    for (let k = 0; k < rings.length - 1; k++) for (let s = 0; s < seg; s++) { const a = base[k] + s, b = a + 1, c = base[k + 1] + s, d = c + 1; this.i.push(a, c, b, b, c, d); }
    if (cap) { const [y, r] = rings[rings.length - 1]; if (r > 0.01) { const c = this.v([cx, y, cz], [0, 1, 0], cols ? cols[rings.length - 1] : col, [0, y, kind === 1 ? 0 : kind, seed]); const b0 = base[rings.length - 1]; for (let s = 0; s < seg; s++) this.i.push(c, b0 + s + 1, b0 + s); } }
  }
  // a blob: a subdivided octahedron, squashed and nudged
  blob(cx, cy, cz, rx, ry, rz, col, R, kind = 0) {
    const dirs = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [-1, 0, 0], [0, 0, -1], [0, -1, 0], [0.7, 0.6, 0.7], [-0.7, 0.6, 0.7], [-0.7, 0.6, -0.7], [0.7, 0.6, -0.7], [0.7, -0.5, 0.7], [-0.7, -0.5, 0.7], [-0.7, -0.5, -0.7], [0.7, -0.5, -0.7]];
    const f = [[0, 6, 1], [0, 2, 6], [1, 6, 2], [0, 7, 2], [0, 3, 7], [2, 7, 3], [0, 8, 3], [0, 4, 8], [3, 8, 4], [0, 9, 4], [0, 1, 9], [4, 9, 1], [5, 1, 10], [5, 10, 2], [1, 2, 10], [5, 2, 11], [5, 11, 3], [2, 3, 11], [5, 3, 12], [5, 12, 4], [3, 4, 12], [5, 4, 13], [5, 13, 1], [4, 1, 13]];
    const b = this.p.length / 3;
    for (const d of dirs) { const l = Math.hypot(...d), j = 0.82 + 0.36 * (R ? R() : 0.5), n = [d[0] / l, d[1] / l, d[2] / l]; this.v([cx + n[0] * rx * j, cy + n[1] * ry * j, cz + n[2] * rz * j], n, col, [0, 0, kind, 0]); }
    for (const t of f) this.i.push(b + t[0], b + t[1], b + t[2]);
  }
  arrays() { return { position: new Float32Array(this.p), normal: new Float32Array(this.n), color: new Float32Array(this.c), data: new Float32Array(this.d), index: new Uint32Array(this.i) }; }
}

export const hex = (h, k = 1) => { const r = ((h >> 16) & 255) / 255, g = ((h >> 8) & 255) / 255, b = (h & 255) / 255; const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4); return [lin(r) * k, lin(g) * k, lin(b) * k]; };
