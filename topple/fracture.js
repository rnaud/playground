// Topple: cutting breakable things into cells before anything has hit them.
//
// Solid shapes (panes, walls, columns) are cut into true 3D Voronoi cells: each cell is the solid
// clipped by the bisector planes between its seed and every other seed. A vase is a thin shell of
// revolution, so it is cut on its unrolled surface instead: a jittered lattice of shell bricks, each
// assigned to the nearest seed. Every cell comes back with triangles to draw, points for its convex
// hull, and the list of cells it touches, so the physics can break it along those seams.

function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }

// ---- convex solids as lists of faces { v: [[x,y,z]...], n: [x,y,z], tag } ---------------------------------
// tag: -1 outer flat face, -2 outer round face (smooth normal about the y axis), >= 0 cut against that seed

export function boxSolid(hx, hy, hz) {
  const v = (x, y, z) => [x * hx, y * hy, z * hz];
  const f = (a, b, c, d, n) => ({ v: [a, b, c, d], n, tag: -1 });
  return [
    f(v(1, -1, -1), v(1, 1, -1), v(1, 1, 1), v(1, -1, 1), [1, 0, 0]), f(v(-1, -1, 1), v(-1, 1, 1), v(-1, 1, -1), v(-1, -1, -1), [-1, 0, 0]),
    f(v(-1, 1, -1), v(-1, 1, 1), v(1, 1, 1), v(1, 1, -1), [0, 1, 0]), f(v(-1, -1, 1), v(-1, -1, -1), v(1, -1, -1), v(1, -1, 1), [0, -1, 0]),
    f(v(-1, -1, 1), v(1, -1, 1), v(1, 1, 1), v(-1, 1, 1), [0, 0, 1]), f(v(1, -1, -1), v(-1, -1, -1), v(-1, 1, -1), v(1, 1, -1), [0, 0, -1]),
  ];
}

export function prismSolid(r, hh, sides = 18) {
  const faces = [], top = [], bot = [];
  for (let i = 0; i < sides; i++) {
    const a0 = (i / sides) * Math.PI * 2, a1 = ((i + 1) / sides) * Math.PI * 2, am = (a0 + a1) / 2;
    const x0 = Math.cos(a0) * r, z0 = Math.sin(a0) * r, x1 = Math.cos(a1) * r, z1 = Math.sin(a1) * r;
    faces.push({ v: [[x0, -hh, z0], [x0, hh, z0], [x1, hh, z1], [x1, -hh, z1]], n: [Math.cos(am), 0, Math.sin(am)], tag: -2 });
    top.push([x0, hh, z0]); bot.push([x0, -hh, z0]);
  }
  faces.push({ v: top.slice().reverse(), n: [0, 1, 0], tag: -1 }, { v: bot, n: [0, -1, 0], tag: -1 });
  return faces;
}

function clip(faces, n, d, tag) {                        // keep the part with n.x <= d
  const out = [], cut = [];
  for (const f of faces) {
    const v = f.v, m = v.length, nv = [];
    let any = false;
    for (let i = 0; i < m; i++) {
      const a = v[i], b = v[(i + 1) % m];
      const da = a[0] * n[0] + a[1] * n[1] + a[2] * n[2] - d, db = b[0] * n[0] + b[1] * n[1] + b[2] * n[2] - d;
      if (da <= 0) nv.push(a);
      if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
        const t = da / (da - db), p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
        nv.push(p); cut.push(p); any = true;
      } else if (da === 0) { cut.push(a); }
    }
    if (nv.length >= 3) out.push({ v: nv, n: f.n, tag: f.tag });
    void any;
  }
  if (cut.length >= 3) {                                  // close the hole with a cap ordered around its centre
    let cx = 0, cy = 0, cz = 0; for (const p of cut) { cx += p[0]; cy += p[1]; cz += p[2]; }
    cx /= cut.length; cy /= cut.length; cz /= cut.length;
    const ref = Math.abs(n[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0];
    const u = norm(cross(n, ref)), w = cross(n, u);
    const pts = cut.map((p) => ({ p, a: Math.atan2((p[0] - cx) * w[0] + (p[1] - cy) * w[1] + (p[2] - cz) * w[2], (p[0] - cx) * u[0] + (p[1] - cy) * u[1] + (p[2] - cz) * u[2]) }));
    pts.sort((a, b) => a.a - b.a);
    const cap = [];
    for (const q of pts) { const l = cap[cap.length - 1]; if (!l || Math.hypot(l[0] - q.p[0], l[1] - q.p[1], l[2] - q.p[2]) > 1e-5) cap.push(q.p); }
    if (cap.length >= 3) out.push({ v: cap, n, tag });
  }
  return out;
}
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// cells of a convex solid around the given seeds
export function voronoi(solid, seeds) {
  const cells = [];
  for (let i = 0; i < seeds.length; i++) {
    const s = seeds[i];
    let faces = solid;
    const order = seeds.map((q, j) => ({ j, d: Math.hypot(q[0] - s[0], q[1] - s[1], q[2] - s[2]) })).filter((o) => o.j !== i).sort((a, b) => a.d - b.d);
    for (const { j, d } of order) {
      let far = 0; for (const f of faces) for (const p of f.v) far = Math.max(far, Math.hypot(p[0] - s[0], p[1] - s[1], p[2] - s[2]));
      if (d / 2 > far) break;
      const q = seeds[j], n = [(q[0] - s[0]) / d, (q[1] - s[1]) / d, (q[2] - s[2]) / d];
      faces = clip(faces, n, n[0] * (s[0] + q[0]) / 2 + n[1] * (s[1] + q[1]) / 2 + n[2] * (s[2] + q[2]) / 2, j);
      if (!faces.length) break;
    }
    if (faces.length >= 4) cells.push(cellFromFaces(faces, i));
  }
  // adjacency by seed index -> cell index
  const at = new Map(); cells.forEach((c, k) => at.set(c.seed, k));
  for (const c of cells) c.adj = [...new Set(c.nb.map((j) => at.get(j)).filter((k) => k !== undefined))];
  return cells;
}

function cellFromFaces(faces, seed) {
  let cx = 0, cy = 0, cz = 0, cnt = 0;
  for (const f of faces) for (const p of f.v) { cx += p[0]; cy += p[1]; cz += p[2]; cnt++; }
  cx /= cnt; cy /= cnt; cz /= cnt;
  const pos = [], nor = [], inner = [], hull = [], nb = [];
  let ex = 0, ey = 0, ez = 0;
  for (const f of faces) {
    const v = f.v;
    if (f.tag >= 0) nb.push(f.tag);
    for (let i = 1; i < v.length - 1; i++) for (const p of [v[0], v[i], v[i + 1]]) {
      pos.push(p[0] - cx, p[1] - cy, p[2] - cz);
      if (f.tag === -2) { const l = Math.hypot(p[0], p[2]) || 1; nor.push(p[0] / l, 0, p[2] / l); } else nor.push(f.n[0], f.n[1], f.n[2]);
      inner.push(f.tag >= 0 ? 1 : 0);
    }
    for (const p of v) { hull.push(p[0] - cx, p[1] - cy, p[2] - cz); ex = Math.max(ex, Math.abs(p[0] - cx)); ey = Math.max(ey, Math.abs(p[1] - cy)); ez = Math.max(ez, Math.abs(p[2] - cz)); }
  }
  // triangles were wound from the face lists; make sure each faces the way its normal says
  for (let t = 0; t < pos.length; t += 9) {
    const ax = pos[t + 3] - pos[t], ay = pos[t + 4] - pos[t + 1], az = pos[t + 5] - pos[t + 2], bx = pos[t + 6] - pos[t], by = pos[t + 7] - pos[t + 1], bz = pos[t + 8] - pos[t + 2];
    const gx = ay * bz - az * by, gy = az * bx - ax * bz, gz = ax * by - ay * bx;
    // compare against the outward direction (away from the cell centre), not the stored normal, which may be smoothed
    const ox = pos[t] + pos[t + 3] + pos[t + 6], oy = pos[t + 1] + pos[t + 4] + pos[t + 7], oz = pos[t + 2] + pos[t + 5] + pos[t + 8];
    if (gx * ox + gy * oy + gz * oz < 0) for (let k = 0; k < 3; k++) { const tmp = pos[t + 3 + k]; pos[t + 3 + k] = pos[t + 6 + k]; pos[t + 6 + k] = tmp; const tn = nor[t + 3 + k]; nor[t + 3 + k] = nor[t + 6 + k]; nor[t + 6 + k] = tn; }
  }
  return { seed, c: [cx, cy, cz], pos: new Float32Array(pos), nor: new Float32Array(nor), inner: new Float32Array(inner), hull: new Float32Array(hull), half: [ex, ey, ez], nb, adj: [] };
}

// flat: index of the thin axis of a pane, if it is one
export function fractureBox(hx, hy, hz, count, seed, flat = -1) {
  const r = rng(seed), seeds = [], h = [hx, hy, hz];
  // thin panes are seeded on their mid-plane so every crack runs straight through the glass
  for (let i = 0; i < count; i++) { const p = [0, 0, 0]; for (let a = 0; a < 3; a++) p[a] = a === flat ? (r() - 0.5) * 1e-3 : (r() * 2 - 1) * h[a]; seeds.push(p); }
  return voronoi(boxSolid(hx, hy, hz), seeds);
}

export function fractureColumn(radius, hh, count, seed) {
  const r = rng(seed), seeds = [];
  for (let i = 0; i < count; i++) { const a = r() * 6.2832, q = Math.sqrt(r()) * radius * 0.9; seeds.push([Math.cos(a) * q, ((i + r()) / count * 2 - 1) * hh, Math.sin(a) * q]); }
  return voronoi(prismSolid(radius, hh, 18), seeds);
}

// ---- a vase: a shell of revolution cut on its unrolled surface ----------------------------------------------
// profile(t) -> radius for t in 0..1 (foot to lip); height H; wall thickness th
export function fractureVase(profile, H, th, count, seed, SEG = 20, RING = 10) {
  const r = rng(seed);
  const gu = [], gv = [];                                 // jittered lattice, shared by neighbouring bricks
  for (let j = 0; j <= RING; j++) for (let i = 0; i < SEG; i++) {
    const edge = j === 0 || j === RING;
    gu.push((i + (r() - 0.5) * 0.7) / SEG); gv.push(edge ? j / RING : (j + (r() - 0.5) * 0.7) / RING);
  }
  const G = (i, j) => j * SEG + ((i % SEG) + SEG) % SEG;
  const P = (i, j, inner) => {
    const k = G(i, j), u = gu[k] * Math.PI * 2, v = gv[k], rad = Math.max(0.02, profile(v) - (inner ? th : 0));
    return [Math.cos(u) * rad, v * H - H / 2, Math.sin(u) * rad];
  };
  const N = (i, j) => {                                   // smooth outward normal from the profile slope
    const k = G(i, j), u = gu[k] * Math.PI * 2, v = gv[k], dr = (profile(Math.min(1, v + 0.02)) - profile(Math.max(0, v - 0.02))) / (0.04 * H);
    const l = Math.hypot(1, dr); return [Math.cos(u) / l, -dr / l, Math.sin(u) / l];
  };
  const seeds = []; for (let s = 0; s < count; s++) seeds.push([r(), r()]);
  const owner = new Int32Array(SEG * RING);
  for (let j = 0; j < RING; j++) for (let i = 0; i < SEG; i++) {
    const u = (i + 0.5) / SEG, v = (j + 0.5) / RING; let best = 0, bd = 1e9;
    for (let s = 0; s < count; s++) { let du = Math.abs(u - seeds[s][0]); du = Math.min(du, 1 - du); const d = du * du * 4 + (v - seeds[s][1]) ** 2 * 1.4; if (d < bd) { bd = d; best = s; } }
    owner[j * SEG + i] = best;
  }
  const O = (i, j) => (j < 0 || j >= RING ? -1 : owner[j * SEG + ((i % SEG) + SEG) % SEG]);
  const cells = [], map = new Map();
  for (let s = 0; s <= count; s++) {
    const pos = [], nor = [], inner = [], pts = [], nb = new Set();
    const tri = (a, b, c, na, nb2, nc, inn) => { pos.push(...a, ...b, ...c); nor.push(...na, ...nb2, ...nc); inner.push(inn, inn, inn); };
    const quad = (a, b, c, d, na, nb2, nc, nd, inn) => { tri(a, b, c, na, nb2, nc, inn); tri(a, c, d, na, nc, nd, inn); };
    if (s === count) {                                    // the foot: a solid disc closing the bottom
      const r0 = profile(0), n = 12;
      for (let i = 0; i < n; i++) {
        const a0 = i / n * 6.2832, a1 = (i + 1) / n * 6.2832, y0 = -H / 2, y1 = -H / 2 + th;
        const p0 = [Math.cos(a0) * r0, y0, Math.sin(a0) * r0], p1 = [Math.cos(a1) * r0, y0, Math.sin(a1) * r0], q0 = [p0[0] * 0.96, y1, p0[2] * 0.96], q1 = [p1[0] * 0.96, y1, p1[2] * 0.96];
        tri([0, y0, 0], p0, p1, [0, -1, 0], [0, -1, 0], [0, -1, 0], 0); tri([0, y1, 0], q1, q0, [0, 1, 0], [0, 1, 0], [0, 1, 0], 1);
        pts.push(p0, q0);
      }
      for (let i = 0; i < SEG; i++) nb.add(O(i, 0));
    } else for (let j = 0; j < RING; j++) for (let i = 0; i < SEG; i++) {
      if (owner[j * SEG + i] !== s) continue;
      const a = P(i, j), b = P(i + 1, j), c = P(i + 1, j + 1), d = P(i, j + 1), ai = P(i, j, 1), bi = P(i + 1, j, 1), ci = P(i + 1, j + 1, 1), di = P(i, j + 1, 1);
      const na = N(i, j), nb2 = N(i + 1, j), nc = N(i + 1, j + 1), nd = N(i, j + 1), neg = (n) => [-n[0], -n[1], -n[2]];
      quad(a, d, c, b, na, nd, nc, nb2, 0);
      quad(ai, bi, ci, di, neg(na), neg(nb2), neg(nc), neg(nd), 0.5);
      const wall = (p, q, pi, qi, other) => {
        if (other === s) return; if (other >= 0) nb.add(other);
        const e1 = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], e2 = [pi[0] - p[0], pi[1] - p[1], pi[2] - p[2]], n = norm(cross(e1, e2));
        quad(p, q, qi, pi, n, n, n, n, 1);
      };
      wall(b, a, bi, ai, j === 0 ? count : O(i, j - 1)); wall(d, c, di, ci, O(i, j + 1)); wall(a, d, ai, di, O(i - 1, j)); wall(c, b, ci, bi, O(i + 1, j));
      pts.push(a, b, c, d, ai, bi, ci, di);
    }
    if (!pts.length) continue;
    let cx = 0, cy = 0, cz = 0; for (const p of pts) { cx += p[0]; cy += p[1]; cz += p[2]; } cx /= pts.length; cy /= pts.length; cz /= pts.length;
    for (let k = 0; k < pos.length; k += 3) { pos[k] -= cx; pos[k + 1] -= cy; pos[k + 2] -= cz; }
    for (let t = 0; t < pos.length; t += 9) {               // wind every triangle to agree with its normal
      const ax = pos[t + 3] - pos[t], ay = pos[t + 4] - pos[t + 1], az = pos[t + 5] - pos[t + 2], bx = pos[t + 6] - pos[t], by = pos[t + 7] - pos[t + 1], bz = pos[t + 8] - pos[t + 2];
      if ((ay * bz - az * by) * nor[t] + (az * bx - ax * bz) * nor[t + 1] + (ax * by - ay * bx) * nor[t + 2] < 0)
        for (let k = 0; k < 3; k++) { const tmp = pos[t + 3 + k]; pos[t + 3 + k] = pos[t + 6 + k]; pos[t + 6 + k] = tmp; const tn = nor[t + 3 + k]; nor[t + 3 + k] = nor[t + 6 + k]; nor[t + 6 + k] = tn; }
    }
    const hull = []; let ex = 0, ey = 0, ez = 0;
    for (const p of pts) { hull.push(p[0] - cx, p[1] - cy, p[2] - cz); ex = Math.max(ex, Math.abs(p[0] - cx)); ey = Math.max(ey, Math.abs(p[1] - cy)); ez = Math.max(ez, Math.abs(p[2] - cz)); }
    map.set(s, cells.length);
    cells.push({ seed: s, c: [cx, cy, cz], pos: new Float32Array(pos), nor: new Float32Array(nor), inner: new Float32Array(inner), hull: new Float32Array(hull), half: [ex, ey, ez], nb: [...nb], adj: [] });
  }
  for (const c of cells) c.adj = c.nb.map((j) => map.get(j)).filter((k) => k !== undefined);
  for (let a = 0; a < cells.length; a++) for (const b of cells[a].adj) if (!cells[b].adj.includes(a)) cells[b].adj.push(a);
  return cells;
}
