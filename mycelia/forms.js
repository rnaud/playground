// Mycelia: the six sculptures, as signed distance fields.
//
// Each form lives in a local box x,z in [-0.5, 0.5], y in [0, 1] (metres; y = 0 is the top of its plinth)
// and is nothing but a function of position. The mesher (mesher.js) turns it into a dense surface-nets
// mesh, a spatial hash from grid cell to vertex, and a baked distance + gradient volume for the GPU.
// `lip` is how much faster than a true distance the function may change (used for conservative culling).

export function rng(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const smax = (a, b, k) => -smin(-a, -b, k);
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---- a smooth union of round cones, with a per-block shortlist so a hundred of them cost like five
class Blobs {
  constructor(k) { this.k = k; this.list = []; }
  add(ax, ay, az, ra, bx, by, bz, rb) {
    let dx = bx - ax, dy = by - ay, dz = bz - az;
    if (dx * dx + dy * dy + dz * dz < 1e-10) { dy = 1e-4; by = ay + dy; }
    this.list.push(ax, ay, az, ra, bx, by, bz, rb);
    return this;
  }
  done() {
    const n = this.n = this.list.length / 8, P = this.P = new Float64Array(n * 12), L = this.list;
    for (let i = 0; i < n; i++) {
      const o = i * 8, q = i * 12;
      const bax = L[o + 4] - L[o], bay = L[o + 5] - L[o + 1], baz = L[o + 6] - L[o + 2];
      const l2 = bax * bax + bay * bay + baz * baz, rr = L[o + 3] - L[o + 7];
      P[q] = L[o]; P[q + 1] = L[o + 1]; P[q + 2] = L[o + 2]; P[q + 3] = L[o + 3];
      P[q + 4] = bax; P[q + 5] = bay; P[q + 6] = baz; P[q + 7] = L[o + 7];
      P[q + 8] = l2; P[q + 9] = rr; P[q + 10] = l2 - rr * rr; P[q + 11] = 1 / l2;
    }
    this.act = new Int32Array(n); this.na = n; this.tmp = new Float64Array(n);
    for (let i = 0; i < n; i++) this.act[i] = i * 12;
    this.list = null;
    return this;
  }
  one(q, x, y, z) {
    const P = this.P;
    const pax = x - P[q], pay = y - P[q + 1], paz = z - P[q + 2];
    const bax = P[q + 4], bay = P[q + 5], baz = P[q + 6], l2 = P[q + 8], rr = P[q + 9], a2 = P[q + 10], il2 = P[q + 11];
    const yy = pax * bax + pay * bay + paz * baz, zz = yy - l2;
    const cx = pax * l2 - bax * yy, cy = pay * l2 - bay * yy, cz = paz * l2 - baz * yy;
    const x2 = cx * cx + cy * cy + cz * cz, y2 = yy * yy * l2, z2 = zz * zz * l2;
    const k = Math.sign(rr) * rr * rr * x2;
    if (Math.sign(zz) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - P[q + 7];
    if (Math.sign(yy) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - P[q + 3];
    return (Math.sqrt(x2 * a2 * il2) + yy * rr) * il2 - P[q + 3];
  }
  narrow(cx, cy, cz, R) {
    const n = this.n, tmp = this.tmp; let dmin = 1e9;
    for (let i = 0; i < n; i++) { const d = tmp[i] = this.one(i * 12, cx, cy, cz); if (d < dmin) dmin = d; }
    const lim = dmin + 2 * R + this.k; let na = 0;
    for (let i = 0; i < n; i++) if (tmp[i] < lim) this.act[na++] = i * 12;
    this.na = na;
  }
  sdf(x, y, z) {
    const act = this.act, na = this.na, k = this.k; let d = 1e9;
    for (let i = 0; i < na; i++) {
      const e = this.one(act[i], x, y, z);
      const h = k - Math.abs(d - e);
      d = h > 0 ? Math.min(d, e) - h * h / k * 0.25 : Math.min(d, e);
    }
    return d;
  }
}

const ellipsoid = (x, y, z, rx, ry, rz) => {
  const ax = x / rx, ay = y / ry, az = z / rz, k0 = Math.sqrt(ax * ax + ay * ay + az * az);
  const bx = ax / rx, by = ay / ry, bz = az / rz, k1 = Math.sqrt(bx * bx + by * by + bz * bz);
  return k0 < 1e-6 ? -Math.min(rx, ry, rz) : k0 * (k0 - 1) / k1;
};
function rot(ax, ay, az) {                      // rows of R^-1 for euler angles (to bring a point into a stone's frame)
  const cx = Math.cos(ax), sx = Math.sin(ax), cy = Math.cos(ay), sy = Math.sin(ay), cz = Math.cos(az), sz = Math.sin(az);
  return [cy * cz, cy * sz, -sy, sx * sy * cz - cx * sz, sx * sy * sz + cx * cz, sx * cy, cx * sy * cz + sx * sz, cx * sy * sz - sx * cz, cx * cy];
}

// 1. Ouroboros: a trefoil knot of one thick cord, standing on edge
function knot() {
  const B = new Blobs(0.012), N = 132, R = 0.232, r2 = 0.098;
  const at = (t) => {
    const ph = 2 * t, th = 3 * t, r = R + r2 * Math.cos(th);
    return [r * Math.cos(ph), r * Math.sin(ph) + R + r2 + 0.052, r2 * Math.sin(th) * 1.25, 0.056 + 0.013 * Math.sin(3 * t + 1.1) + 0.004 * Math.sin(11 * t)];
  };
  let a = at(0);
  for (let i = 1; i <= N; i++) { const b = at(i / N * Math.PI * 2); B.add(a[0], a[1], a[2], a[3], b[0], b[1], b[2], b[3]); a = b; }
  B.done();
  return { lip: 1.05, narrow: (x, y, z, r) => B.narrow(x, y, z, r), sdf: (x, y, z) => B.sdf(x, y, z) };
}

// 2. Thicket: a branching coral of tapering limbs with swollen tips
function coral() {
  const B = new Blobs(0.02), R = rng(7715);
  const grow = (px, py, pz, dx, dy, dz, len, r, depth) => {
    // one bent limb in two pieces
    const mx = px + dx * len * 0.5 + (R() - 0.5) * len * 0.16, my = py + dy * len * 0.5 + (R() - 0.5) * len * 0.1, mz = pz + dz * len * 0.5 + (R() - 0.5) * len * 0.16;
    let ex = px + dx * len, ey = py + dy * len, ez = pz + dz * len;
    ex = Math.max(-0.37, Math.min(0.37, ex)); ez = Math.max(-0.37, Math.min(0.37, ez)); ey = Math.min(0.9, ey);
    B.add(px, py, pz, r, mx, my, mz, r * 0.9); B.add(mx, my, mz, r * 0.9, ex, ey, ez, r * 0.8);
    if (depth === 0) { B.add(ex, ey, ez, r * 0.8, ex + dx * r * 1.3, ey + dy * r * 1.3, ez + dz * r * 1.3, r * 1.12); return; }
    const kids = depth >= 3 ? 3 : (R() < 0.75 ? 2 : 3), spin = R() * 6.283;
    // a frame around the limb
    let ux = dy, uy = -dx, uz = 0; const ul = Math.hypot(ux, uy) || 1; if (ul < 1e-3) { ux = 1; uy = 0; } else { ux /= ul; uy /= ul; }
    const vx = dy * uz - dz * uy, vy = dz * ux - dx * uz, vz = dx * uy - dy * ux;
    for (let c = 0; c < kids; c++) {
      const a = spin + c / kids * 6.283 + (R() - 0.5) * 0.7, sp = 0.5 + R() * 0.32;
      let nx = dx + (ux * Math.cos(a) + vx * Math.sin(a)) * sp, ny = dy + (uy * Math.cos(a) + vy * Math.sin(a)) * sp + 0.22, nz = dz + (uz * Math.cos(a) + vz * Math.sin(a)) * sp;
      const nl = Math.hypot(nx, ny, nz); nx /= nl; ny /= nl; nz /= nl;
      grow(ex, ey, ez, nx, ny, nz, len * (0.7 + R() * 0.12), r * 0.74, depth - 1);
    }
  };
  B.add(0, -0.03, 0, 0.1, 0, 0.05, 0, 0.068);
  grow(0, 0.03, 0, 0.05, 0.998, -0.03, 0.2, 0.066, 4);
  B.done();
  return { lip: 1.05, narrow: (x, y, z, r) => B.narrow(x, y, z, r), sdf: (x, y, z) => B.sdf(x, y, z) };
}

// 3. Cairn: five river stones, balanced
function cairn() {
  const stones = [
    [0.00, 0.095, 0.00, 0.270, 0.108, 0.225, 0.05, 0.3, -0.04],
    [0.025, 0.285, -0.015, 0.215, 0.092, 0.190, -0.09, 1.1, 0.07],
    [-0.02, 0.452, 0.02, 0.172, 0.082, 0.150, 0.08, 2.0, -0.09],
    [0.015, 0.598, 0.0, 0.128, 0.070, 0.140, -0.06, 0.6, 0.11],
    [-0.005, 0.722, 0.012, 0.092, 0.061, 0.084, 0.1, 2.6, -0.05],
    [0.012, 0.816, 0.0, 0.056, 0.040, 0.062, -0.1, 1.4, 0.08],
  ].map(s => ({ c: s, m: rot(s[6], s[7], s[8]) }));
  const sdf = (x, y, z) => {
    let d = 1e9;
    for (const { c, m } of stones) {
      const px = x - c[0], py = y - c[1], pz = z - c[2];
      const qx = m[0] * px + m[1] * py + m[2] * pz, qy = m[3] * px + m[4] * py + m[5] * pz, qz = m[6] * px + m[7] * py + m[8] * pz;
      // a little flattening underneath and an uneven flank make them stones rather than eggs
      const e = ellipsoid(qx, qy, qz, c[3] * (1 + 0.07 * Math.sin(qz * 19 + c[7])), c[4] * (1 + 0.1 * Math.sin(qx * 13 + c[7] * 3)), c[5]);
      d = smin(d, e, 0.014);
    }
    return d;
  };
  return { lip: 1.7, sdf };
}

// 4. Whorl: a horn shell, a logarithmic spiral of fused whorls with an open mouth
function shell() {
  const B = new Blobs(0.006), N = 120, turns = 2.75, t1 = turns * Math.PI * 2, b = Math.log(2.15) / (Math.PI * 2), rho1 = 0.3;
  const at = (t) => {
    const rho = rho1 * Math.exp(b * (t - t1)), a = t + 2.2;
    return [rho * Math.cos(a), rho * Math.sin(a), -0.62 * (rho1 - rho) + 0.06, 0.375 * rho * (1 + 0.035 * Math.sin(t * 9))];
  };
  const pts = []; let low = 1e9;
  for (let i = 0; i <= N; i++) { const p = at(t1 * (0.02 + 0.98 * i / N)); pts.push(p); low = Math.min(low, p[1] - p[3]); }
  const cy = -low - 0.014;
  for (let i = 0; i < N; i++) { const a = pts[i], c = pts[i + 1]; B.add(a[0], a[1] + cy, a[2], a[3], c[0], c[1] + cy, c[2], c[3]); }
  B.done();
  const M = new Blobs(0.004);                    // the hollow of the mouth
  let a = at(t1 - 0.62);
  for (let i = 1; i <= 5; i++) { const c = at(t1 - 0.62 + i * 0.17); M.add(a[0], a[1] + cy, a[2], a[3] * 0.74, c[0], c[1] + cy, c[2], c[3] * 0.8); a = c; }
  M.done();
  return {
    lip: 1.1,
    narrow: (x, y, z, r) => { B.narrow(x, y, z, r); },
    sdf: (x, y, z) => smax(B.sdf(x, y, z), -M.sdf(x, y, z), 0.012),
  };
}

// 5. Veil: a standing figure under a wet cloth, all folds and no face
function veil() {
  const B = new Blobs(0.075);
  B.add(0, -0.06, 0, 0.275, 0.0, 0.36, 0.012, 0.142);
  B.add(0, 0.36, 0.012, 0.142, 0.0, 0.585, 0.0, 0.118);
  B.add(-0.085, 0.598, 0.0, 0.07, 0.095, 0.592, 0.0, 0.072);       // shoulders
  B.add(0.012, 0.74, 0.012, 0.082, 0.014, 0.795, 0.018, 0.078);     // head
  B.add(0.105, 0.47, 0.085, 0.052, 0.13, 0.40, 0.125, 0.06);        // a hand raised under the cloth
  B.add(-0.11, 0.2, -0.05, 0.12, -0.16, 0.02, -0.1, 0.16);          // the cloth pooling to one side
  B.done();
  const sdf = (x, y, z) => {
    const d = B.sdf(x, y, z);
    const rho = Math.hypot(x, z), th = Math.atan2(z, x);
    const fall = sstep(0.66, 0.04, y);
    const A = (0.004 + 0.024 * fall) * sstep(0.02, 0.1, rho);
    const sway = 1.6 * Math.sin(y * 4.1 + 0.6) + 3.2 * y;
    let w = Math.sin(9 * th + sway) * 0.62 + Math.sin(16 * th - sway * 1.7 + 1.3) * 0.26 + Math.sin(4 * th + y * 9) * 0.3;
    w = w / (1 + 0.35 * Math.abs(w));                // sharper valleys than crests
    // diagonal pulls from the shoulder to the raised hand
    const pull = Math.sin((x * 0.8 + y * 1.25 - z * 0.3) * 46) * 0.005 * sstep(0.30, 0.44, y) * sstep(0.66, 0.54, y);
    return d - A * w - pull;
  };
  return { lip: 2.3, narrow: (x, y, z, r) => B.narrow(x, y, z, r + 0.04), sdf };
}

// 6. Oracle: an abstract head on a long neck, the back of the skull sliced away
function oracle() {
  const B = new Blobs(0.05);
  B.add(0, 0.365, -0.03, 0.078, 0, 0.10, -0.045, 0.092);            // neck
  B.add(0, 0.5, 0.045, 0.118, 0, 0.395, 0.098, 0.058);              // jaw to chin
  B.add(-0.17, 0.035, -0.04, 0.085, 0.17, 0.035, -0.04, 0.085);     // shoulders, a slab
  B.add(0, -0.04, -0.04, 0.17, 0, 0.06, -0.045, 0.12);
  B.done();
  const N = new Blobs(0.02);
  N.add(0, 0.628, 0.168, 0.02, 0, 0.5, 0.215, 0.027);               // the ridge of a nose
  N.add(0, 0.5, 0.215, 0.027, 0, 0.482, 0.188, 0.024);
  N.done();
  const sdf = (x, y, z) => {
    let d = B.sdf(x, y, z);
    d = smin(d, ellipsoid(x, y - 0.6, z - 0.005, 0.158, 0.205, 0.192), 0.05);            // cranium
    d = smin(d, N.sdf(x, y, z), 0.028);
    const ax = Math.abs(x);
    d = smax(d, -(Math.hypot(ax - 0.074, (y - 0.578) * 1.25, z - 0.2) - 0.05), 0.035);   // eye hollows
    d = smin(d, ellipsoid(ax - 0.162, y - 0.565, z + 0.01, 0.018, 0.05, 0.036), 0.02);   // ears, barely
    // the slice: a tilted plane takes the back of the skull
    const pl = (-(z + 0.105) * 0.93 + (y - 0.62) * 0.36);
    d = smax(d, pl - 0.0 - 0.012 * Math.sin(x * 21) * Math.sin(y * 17), 0.012);
    return d;
  };
  return { lip: 1.6, narrow: (x, y, z, r) => { B.narrow(x, y, z, r + 0.03); }, sdf };
}

export const FORMS = [knot, coral, cairn, shell, veil, oracle];
export const NAMES = ['Ouroboros', 'Thicket', 'Cairn', 'Whorl', 'Veil', 'Oracle'];
