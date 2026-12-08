// Condemned: how a building is made and how it carries itself.
//
// A building is a set of members (columns, beams, slabs, wall panels, shell rings, legs, braces) that are
// pre-cut into convex pieces: boxes through true 3D Voronoi cells, shells as staggered curved blocks.
// Pieces that touch are joined by bonds. Each bond's capacity comes from the load it carries while the
// building is whole, times a safety factor, so every structure is exactly as strong as it needs to be
// and no stronger: take a column out and the load finds another way down, and whatever it lands on is
// over capacity. The same analysis runs here (to draw load paths on the blueprint) and in the physics.

export const G = 9.81;
export const MAT = { CONCRETE: 0, BRICK: 1, STEEL: 2, FACADE: 3, TANK: 4, DECK: 5, TIMBER: 6 };
// density (t/m3), friction, restitution, impact speed change that breaks it (m/s)
export const MATS = [
  { name: 'concrete', density: 2.4, friction: 0.85, restitution: 0.02, breakSpeed: 5.0 },
  { name: 'brick',    density: 1.9, friction: 0.85, restitution: 0.02, breakSpeed: 3.6 },
  { name: 'steel',    density: 3.2, friction: 0.55, restitution: 0.06, breakSpeed: 9.0, ductile: true },
  { name: 'facade',   density: 2.0, friction: 0.85, restitution: 0.02, breakSpeed: 4.0 },
  { name: 'tank',     density: 2.2, friction: 0.6, restitution: 0.03, breakSpeed: 4.0, ductile: true },
  { name: 'deck',     density: 2.4, friction: 0.85, restitution: 0.02, breakSpeed: 5.0 },
  { name: 'timber',   density: 0.9, friction: 0.7,  restitution: 0.05, breakSpeed: 4.0, ductile: true },
];
export const KIND = { COLUMN: 0, BEAM: 1, SLAB: 2, WALL: 3, SHELL: 4, LEG: 5, BRACE: 6, TANK: 7, DECK: 8, PIER: 9, CORE: 10, ROOF: 11, GLAZING: 12 };
export const KIND_NAME = ['column', 'beam', 'slab', 'wall', 'shell', 'leg', 'brace', 'tank', 'deck', 'pier', 'core', 'roof', 'glazing'];
const SF_KIND = [1.75, 2.3, 2.3, 2.6, 1.9, 1.8, 3.0, 2.4, 2.1, 1.9, 1.8, 2.6, 3.0];      // safety factor per kind
const ARM0 = 2.2, ARMMAX = 3.5;                                     // metres of lever that double a horizontal bond's stress, and the most that counts

export function rng(seed) { let s = (seed >>> 0) || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }

// ---- convex solids as faces { v: [[x,y,z]...], n, tag } -----------------------------------------------------
function boxSolid(hx, hy, hz) {
  const v = (x, y, z) => [x * hx, y * hy, z * hz];
  const f = (a, b, c, d, n) => ({ v: [a, b, c, d], n, tag: -1 });
  return [
    f(v(1, -1, -1), v(1, 1, -1), v(1, 1, 1), v(1, -1, 1), [1, 0, 0]), f(v(-1, -1, 1), v(-1, 1, 1), v(-1, 1, -1), v(-1, -1, -1), [-1, 0, 0]),
    f(v(-1, 1, -1), v(-1, 1, 1), v(1, 1, 1), v(1, 1, -1), [0, 1, 0]), f(v(-1, -1, 1), v(-1, -1, -1), v(1, -1, -1), v(1, -1, 1), [0, -1, 0]),
    f(v(-1, -1, 1), v(1, -1, 1), v(1, 1, 1), v(-1, 1, 1), [0, 0, 1]), f(v(1, -1, -1), v(-1, -1, -1), v(-1, 1, -1), v(1, 1, -1), [0, 0, -1]),
  ];
}
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

function clip(faces, n, d, tag) {                       // keep the part with n.x <= d, cap the cut
  const out = [], cut = [];
  for (const f of faces) {
    const v = f.v, m = v.length, nv = [];
    for (let i = 0; i < m; i++) {
      const a = v[i], b = v[(i + 1) % m];
      const da = a[0] * n[0] + a[1] * n[1] + a[2] * n[2] - d, db = b[0] * n[0] + b[1] * n[1] + b[2] * n[2] - d;
      if (da <= 0) nv.push(a);
      if ((da < 0 && db > 0) || (da > 0 && db < 0)) { const t = da / (da - db), p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; nv.push(p); cut.push(p); }
      else if (da === 0) cut.push(a);
    }
    if (nv.length >= 3) out.push({ v: nv, n: f.n, tag: f.tag });
  }
  if (cut.length >= 3) {
    let cx = 0, cy = 0, cz = 0; for (const p of cut) { cx += p[0]; cy += p[1]; cz += p[2]; }
    cx /= cut.length; cy /= cut.length; cz /= cut.length;
    const ref = Math.abs(n[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0], u = norm(cross(n, ref)), w = cross(n, u);
    const pts = cut.map((p) => ({ p, a: Math.atan2((p[0] - cx) * w[0] + (p[1] - cy) * w[1] + (p[2] - cz) * w[2], (p[0] - cx) * u[0] + (p[1] - cy) * u[1] + (p[2] - cz) * u[2]) }));
    pts.sort((a, b) => a.a - b.a);
    const cap = [];
    for (const q of pts) { const l = cap[cap.length - 1]; if (!l || Math.hypot(l[0] - q.p[0], l[1] - q.p[1], l[2] - q.p[2]) > 1e-5) cap.push(q.p); }
    if (cap.length >= 3) out.push({ v: cap, n, tag });
  }
  return out;
}

// Voronoi cells of a convex solid; returns face lists (in the solid's frame) with neighbour tags
function voronoi(solid, seeds) {
  const cells = [];
  for (let i = 0; i < seeds.length; i++) {
    const s = seeds[i];
    let faces = solid;
    const order = seeds.map((q, j) => ({ j, d: Math.hypot(q[0] - s[0], q[1] - s[1], q[2] - s[2]) })).filter((o) => o.j !== i && o.d > 1e-6).sort((a, b) => a.d - b.d);
    for (const { j, d } of order) {
      let far = 0; for (const f of faces) for (const p of f.v) far = Math.max(far, Math.hypot(p[0] - s[0], p[1] - s[1], p[2] - s[2]));
      if (d / 2 > far) break;
      const q = seeds[j], n = [(q[0] - s[0]) / d, (q[1] - s[1]) / d, (q[2] - s[2]) / d];
      faces = clip(faces, n, n[0] * (s[0] + q[0]) / 2 + n[1] * (s[1] + q[1]) / 2 + n[2] * (s[2] + q[2]) / 2, j);
      if (!faces.length) break;
    }
    if (faces.length >= 4) cells.push({ seed: i, faces });
  }
  const at = new Map(); cells.forEach((c, k) => at.set(c.seed, k));
  for (const c of cells) c.adj = [...new Set(c.faces.filter((f) => f.tag >= 0).map((f) => at.get(f.tag)).filter((k) => k !== undefined))];
  return cells;
}

// quaternion helpers
const qrot = (q, v) => { const tx = 2 * (q[1] * v[2] - q[2] * v[1]), ty = 2 * (q[2] * v[0] - q[0] * v[2]), tz = 2 * (q[0] * v[1] - q[1] * v[0]); return [v[0] + q[3] * tx + q[1] * tz - q[2] * ty, v[1] + q[3] * ty + q[2] * tx - q[0] * tz, v[2] + q[3] * tz + q[0] * ty - q[1] * tx]; };
export const quatAxis = (ax, ay, az, a) => { const s = Math.sin(a / 2), l = Math.hypot(ax, ay, az) || 1; return [ax / l * s, ay / l * s, az / l * s, Math.cos(a / 2)]; };

// ---- the building ---------------------------------------------------------------------------------------------
export class Structure {
  constructor(seed = 1) {
    this.r = rng(seed);
    this.pieces = []; this.members = [];
  }

  member(kind, mat, o = {}) {
    const m = { id: this.members.length, kind, mat, pieces: [], name: o.name || KIND_NAME[kind], base: !!o.base, sf: o.sf || SF_KIND[kind], color: o.color || null, tag: o.tag || '', style: o.style || 0, window: o.window || null };
    this.members.push(m);
    return m;
  }

  // turn faces (in the member frame, around local origin) into a piece placed by (pos, quat)
  addPiece(m, faces, pos, quat, lineAll) {
    // world-space polygons
    const polys = faces.map((f) => ({ v: f.v.map((p) => { const r = qrot(quat, p); return [r[0] + pos[0], r[1] + pos[1], r[2] + pos[2]]; }), n: qrot(quat, f.n), tag: f.tag, feat: f.feat }));
    let cx = 0, cy = 0, cz = 0, cnt = 0;
    for (const f of polys) for (const p of f.v) { cx += p[0]; cy += p[1]; cz += p[2]; cnt++; }
    cx /= cnt; cy /= cnt; cz /= cnt;
    const pos3 = [], nor = [], bary = [], emask = [], inner = [], hull = [];
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9, vol = 0;
    for (const f of polys) {
      let v = f.v; const m2 = v.length;
      // wind each polygon to face away from the piece centre
      let fx = 0, fy = 0, fz = 0; for (const p of v) { fx += p[0]; fy += p[1]; fz += p[2]; } fx /= m2; fy /= m2; fz /= m2;
      const g = cross([v[1][0] - v[0][0], v[1][1] - v[0][1], v[1][2] - v[0][2]], [v[2][0] - v[0][0], v[2][1] - v[0][1], v[2][2] - v[0][2]]);
      let feat = f.feat;
      if (g[0] * (fx - cx) + g[1] * (fy - cy) + g[2] * (fz - cz) < 0) { v = v.slice().reverse(); if (feat) feat = feat.slice(0, m2 - 1).reverse().concat([feat[m2 - 1]]); }
      // feat[k]: line weight of edge v[k] -> v[k+1] (after the reversal the edge list reverses too; see above)
      const nn = f.tag >= 0 ? norm(g[0] * (fx - cx) + g[1] * (fy - cy) + g[2] * (fz - cz) < 0 ? [-g[0], -g[1], -g[2]] : g) : f.n;
      const isIn = f.tag >= 0 ? 1 : 0;
      const ew = (k) => (feat ? feat[k] : lineAll ? 1 : isIn ? 1 : 0.3);
      for (let i = 1; i < m2 - 1; i++) {
        const tri = [v[0], v[i], v[i + 1]];
        // edge opposite v0 is (vi, vi+1) = polygon edge i; opposite vi is (vi+1, v0): a polygon edge only for the last fan triangle; opposite vi+1 is (v0, vi): only for the first
        const mk = [ew(i), i + 1 === m2 - 1 ? ew(m2 - 1) : 0, i === 1 ? ew(0) : 0];
        for (let k = 0; k < 3; k++) {
          const p = tri[k];
          pos3.push(p[0] - cx, p[1] - cy, p[2] - cz); nor.push(nn[0], nn[1], nn[2]);
          bary.push(k === 0 ? 1 : 0, k === 1 ? 1 : 0, k === 2 ? 1 : 0); emask.push(mk[0], mk[1], mk[2]); inner.push(isIn);
        }
        // signed volume of the tetra to the centre
        const a = [tri[0][0] - cx, tri[0][1] - cy, tri[0][2] - cz], b = [tri[1][0] - cx, tri[1][1] - cy, tri[1][2] - cz], c = [tri[2][0] - cx, tri[2][1] - cy, tri[2][2] - cz];
        vol += Math.abs(a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
      }
      for (const p of v) {
        hull.push(p[0] - cx, p[1] - cy, p[2] - cz);
        x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); z0 = Math.min(z0, p[2]); z1 = Math.max(z1, p[2]);
      }
    }
    const mat = MATS[m.mat];
    const piece = {
      i: this.pieces.length, member: m.id, kind: m.kind, mat: m.mat, c: [cx, cy, cz], lo: [x0, y0, z0], hi: [x1, y1, z1],
      hull: new Float32Array(hull), pos: new Float32Array(pos3), nor: new Float32Array(nor), bary: new Float32Array(bary), emask: new Float32Array(emask), inner: new Float32Array(inner),
      vol, mass: Math.max(0.05, vol * mat.density), size: Math.max(x1 - x0, y1 - y0, z1 - z0) / 2, adj: [],
    };
    this.pieces.push(piece); m.pieces.push(piece.i);
    return piece;
  }

  // a box member, cut into `cells` Voronoi cells (stratified along its longest axis)
  box(kind, mat, c, h, o = {}) {
    const m = this.member(kind, mat, o);
    const q = o.q || [0, 0, 0, 1], n = Math.max(1, o.cells ?? 3), r = this.r;
    m.box = { c: c.slice(), h: h.slice(), q: q.slice() };
    const solid = boxSolid(h[0], h[1], h[2]);
    const planes = [[1, 0, 0, h[0]], [-1, 0, 0, h[0]], [0, 1, 0, h[1]], [0, -1, 0, h[1]], [0, 0, 1, h[2]], [0, 0, -1, h[2]]];
    const ax = h[0] >= h[1] && h[0] >= h[2] ? 0 : h[1] >= h[2] ? 1 : 2;
    const thin = h[0] <= h[1] && h[0] <= h[2] ? 0 : h[1] <= h[2] ? 1 : 2;
    let cells;
    if (n === 1) cells = [{ faces: solid, adj: [] }];
    else {
      const seeds = [];
      const flat = o.flat ?? (h[thin] * 4 < Math.min(...h.filter((_, k) => k !== thin)) ? thin : -1);
      for (let i = 0; i < n; i++) {
        const p = [0, 0, 0];
        for (let a = 0; a < 3; a++) {
          if (a === flat) p[a] = (r() - 0.5) * 1e-3 * h[a];
          else if (a === ax) p[a] = (((i + 0.2 + r() * 0.6) / n) * 2 - 1) * h[a];
          else p[a] = (r() * 2 - 1) * h[a] * 0.8;
        }
        seeds.push(p);
      }
      cells = voronoi(solid, seeds);
    }
    const first = this.pieces.length;
    for (const cell of cells) {
      // edge weights: an edge on two outer planes is a line of the member itself; on one, a crack across its surface
      for (const f of cell.faces) {
        const v = f.v; f.feat = [];
        for (let k = 0; k < v.length; k++) {
          const a = v[k], b = v[(k + 1) % v.length], mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
          let on = 0; for (const p of planes) if (Math.abs(p[0] * mid[0] + p[1] * mid[1] + p[2] * mid[2] - p[3]) < 1e-4) on++;
          f.feat.push(f.tag >= 0 ? (on ? 0.9 : 0.55) : on >= 2 ? 1 : 0.22);
        }
      }
      this.addPiece(m, cell.faces, c, q);
    }
    cells.forEach((cell, k) => { const p = this.pieces[first + k]; if (p) p.adj = cell.adj.map((j) => first + j); });
    return m;
  }

  // a ring of curved blocks (chimney, tank wall): rows of segs, every other row offset half a block
  ring(kind, mat, cx, cz, y0, rad, thick, height, segs, rows, o = {}) {
    const m = this.member(kind, mat, o);
    const rh = height / rows, taper = o.taper || 0;
    m.ring = { cx, cz, y0, rad, thick, height, segs, rows };
    for (let j = 0; j < rows; j++) {
      const off = (o.stagger === false ? 0 : (j & 1) * 0.5) - 0.5;            // row 0 has a block centred on +x
      const ya = y0 + j * rh, yb = ya + rh, ra = rad - taper * (j / rows), rb = rad - taper * ((j + 1) / rows);
      for (let i = 0; i < segs; i++) {
        const a0 = ((i + off) / segs) * Math.PI * 2, a1 = ((i + 1 + off) / segs) * Math.PI * 2, am = (a0 + a1) / 2;
        const P = (a, r, y) => [cx + Math.cos(a) * r, y, cz + Math.sin(a) * r];
        const faces = [];
        const A = [a0, am, a1];
        for (let k = 0; k < 2; k++) {
          const s0 = A[k], s1 = A[k + 1], sm = (s0 + s1) / 2;
          const o0 = P(s0, ra, ya), o1 = P(s1, ra, ya), o2 = P(s1, rb, yb), o3 = P(s0, rb, yb);
          const i0 = P(s0, ra - thick, ya), i1 = P(s1, ra - thick, ya), i2 = P(s1, rb - thick, yb), i3 = P(s0, rb - thick, yb);
          const out = [Math.cos(sm), 0, Math.sin(sm)];
          // feat per edge of each quad; the seam between the two facets of one block is not drawn
          const s0e = k === 0 ? 1 : 0, s1e = k === 0 ? 0 : 1;          // which side of this facet is a block edge (the other is the seam)
          faces.push({ v: [o0, o1, o2, o3], n: out, tag: -1, feat: [1, s1e, 1, s0e] });
          faces.push({ v: [i1, i0, i3, i2], n: [-out[0], 0, -out[2]], tag: -1, feat: [1, s0e, 1, s1e] });
          faces.push({ v: [o3, o2, i2, i3], n: [0, 1, 0], tag: -1, feat: [1, s1e, 1, s0e] });
          faces.push({ v: [o1, o0, i0, i1], n: [0, -1, 0], tag: -1, feat: [1, s0e, 1, s1e] });
        }
        const pa0 = P(a0, ra, ya), pa1 = P(a0, rb, yb), pa2 = P(a0, rb - thick, yb), pa3 = P(a0, ra - thick, ya);
        const pb0 = P(a1, ra, ya), pb1 = P(a1, ra - thick, ya), pb2 = P(a1, rb - thick, yb), pb3 = P(a1, rb, yb);
        faces.push({ v: [pa0, pa1, pa2, pa3], n: [Math.sin(a0), 0, -Math.cos(a0)], tag: -1, feat: [1, 1, 1, 1] });
        faces.push({ v: [pb0, pb1, pb2, pb3], n: [-Math.sin(a1), 0, Math.cos(a1)], tag: -1, feat: [1, 1, 1, 1] });
        this.addPiece(m, faces, [0, 0, 0], [0, 0, 0, 1], true);
      }
    }
    return m;
  }

  // a flat disc of pie slices (tank floor, roof)
  disc(kind, mat, cx, cz, y, rad, thick, segs, o = {}) {
    const m = this.member(kind, mat, o);
    const rise = o.rise || 0;
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
      const P = (a, r, yy) => [cx + Math.cos(a) * r, yy, cz + Math.sin(a) * r];
      const t0 = P(a0, rad, y + thick / 2), t1 = P(a1, rad, y + thick / 2), tc = [cx, y + thick / 2 + rise, cz];
      const b0 = P(a0, rad, y - thick / 2), b1 = P(a1, rad, y - thick / 2), bc = [cx, y - thick / 2 + rise, cz];
      const faces = [
        { v: [tc, t1, t0], n: [0, 1, 0], tag: -1, feat: [0.3, 1, 0.3] },
        { v: [bc, b0, b1], n: [0, -1, 0], tag: -1, feat: [0.3, 1, 0.3] },
        { v: [t0, t1, b1, b0], n: [Math.cos((a0 + a1) / 2), 0, Math.sin((a0 + a1) / 2)], tag: -1, feat: [1, 1, 1, 1] },
        { v: [tc, t0, b0, bc], n: [Math.sin(a0), 0, -Math.cos(a0)], tag: -1, feat: [0.3, 1, 0.3, 1] },
        { v: [tc, bc, b1, t1], n: [-Math.sin(a1), 0, Math.cos(a1)], tag: -1, feat: [1, 0.3, 1, 0.3] },
      ];
      this.addPiece(m, faces, [0, 0, 0], [0, 0, 0, 1]);
    }
    return m;
  }

  // ---- bonds --------------------------------------------------------------------------------------------------
  finish() {
    const P = this.pieces, n = P.length;
    const A = [], B = [], H = [], seen = new Set();
    const key = (a, b) => (a < b ? a * 65536 + b : b * 65536 + a);
    const bond = (a, b) => { const k = key(a, b); if (seen.has(k)) return; seen.add(k); A.push(a); B.push(b); };
    for (const p of P) for (const q of p.adj) bond(p.i, q);
    // touching pieces: AABBs that meet over a real area
    const cell = 1.5, grid = new Map(), E = 0.08;
    const gk = (x, y, z) => `${x},${y},${z}`;
    for (const p of P) {
      for (let x = Math.floor((p.lo[0] - E) / cell); x <= Math.floor((p.hi[0] + E) / cell); x++)
        for (let y = Math.floor((p.lo[1] - E) / cell); y <= Math.floor((p.hi[1] + E) / cell); y++)
          for (let z = Math.floor((p.lo[2] - E) / cell); z <= Math.floor((p.hi[2] + E) / cell); z++) {
            const k = gk(x, y, z); let l = grid.get(k); if (!l) grid.set(k, (l = [])); l.push(p.i);
          }
    }
    for (const l of grid.values()) for (let u = 0; u < l.length; u++) for (let w = u + 1; w < l.length; w++) {
      const p = P[l[u]], q = P[l[w]];
      if (p.member === q.member && !this.members[p.member].ring && p.adj.length + q.adj.length > 0) continue;
      const k = key(p.i, q.i); if (seen.has(k)) continue;
      const o = [0, 1, 2].map((a) => Math.min(p.hi[a], q.hi[a]) - Math.max(p.lo[a], q.lo[a]));
      if (o[0] < -E || o[1] < -E || o[2] < -E) continue;
      const s = o.map((v) => Math.max(0, v)).sort((a, b) => b - a);
      if (s[0] * s[1] < 0.03) continue;
      if (!this.exact(p, q)) continue;
      bond(p.i, q.i);
    }
    // to the ground: the lowest pieces of base members
    for (const m of this.members) {
      if (!m.base) continue;
      let y0 = 1e9; for (const i of m.pieces) y0 = Math.min(y0, P[i].lo[1]);
      for (const i of m.pieces) if (P[i].lo[1] < y0 + 0.06) { A.push(i); B.push(-1); }
    }
    const nb = A.length;
    for (let b = 0; b < nb; b++) {
      if (B[b] < 0) { H.push(0); continue; }
      const p = P[A[b]].c, q = P[B[b]].c;
      H.push(Math.hypot(p[0] - q[0], p[2] - q[2]) > Math.abs(p[1] - q[1]) ? 1 : 0);
    }
    this.bonds = { n: nb, a: Int32Array.from(A), b: Int32Array.from(B), horiz: Uint8Array.from(H), cap: new Float32Array(nb), capT: new Float32Array(nb) };
    this.ctx = makeCtx(P, this.bonds);
    // intact loads -> capacities
    const alive = new Uint8Array(nb).fill(1);
    const comps = components(this.ctx, alive, null);
    const load = new Float32Array(nb), plLoad = new Float32Array(n);
    this.grounded = new Uint8Array(n);
    for (const comp of comps) {
      if (!comp.grounded) continue;
      for (const i of comp.set) this.grounded[i] = 1;
      const r = analyse(this.ctx, comp.set, alive, load, plLoad);
      void r;
    }
    const cap = this.bonds.cap, capT = this.bonds.capT;
    // bonds of one sort (say, slab to column, horizontal) are all built alike: none weaker than most of its sort needs
    const cls = (b) => { const ka = P[A[b]].kind, kb = B[b] >= 0 ? P[B[b]].kind : 99; return Math.min(ka, kb) * 1000 + Math.max(ka, kb) * 2 + this.bonds.horiz[b]; };
    const sums = new Map();
    for (let b = 0; b < nb; b++) { const k = cls(b), e = sums.get(k) || []; e.push(load[b]); sums.set(k, e); }
    const typical = new Map(); for (const [k, e] of sums) { e.sort((x, y) => x - y); typical.set(k, e[Math.floor(e.length * 0.8)]); }
    for (let b = 0; b < nb; b++) {
      const a = A[b], c = B[b], ma = P[a].mass, mm = c >= 0 ? Math.min(ma, P[c].mass) : ma;
      const sf = c >= 0 ? (this.members[P[a].member].sf + this.members[P[c].member].sf) / 2 : this.members[P[a].member].sf;
      const ka = this.members[P[a].member].kind, kb = c >= 0 ? this.members[P[c].member].kind : ka;
      const shell = ka === KIND.SHELL && kb === KIND.SHELL;       // a ring of masonry arches round an opening: strong across, crushes downwards
      const base = c >= 0 ? Math.max(load[b], typical.get(cls(b))) : load[b];
      cap[b] = (shell && c >= 0 ? 3.2 : sf) * base + (shell && c >= 0 ? (this.bonds.horiz[b] ? 40 : 6) : 2.5) * mm;
      capT[b] = c < 0 ? 0.3 * load[b] + 1.5 * ma : cap[b];
    }
    // per piece: intact load through it (for the blueprint and for crushing in flight)
    this.load = plLoad;
    let mx = 1e-6; for (let i = 0; i < n; i++) mx = Math.max(mx, plLoad[i] / P[i].mass);
    this.loadNorm = new Float32Array(n); for (let i = 0; i < n; i++) this.loadNorm[i] = Math.min(1, Math.log(1 + plLoad[i] / P[i].mass) / Math.log(1 + mx));
    let totalMass = 0, top = 0; for (const p of P) { totalMass += p.mass; top = Math.max(top, p.hi[1]); }
    this.totalMass = totalMass; this.height = top;
    return this;
  }

  // a cheap check that two convex pieces really touch: some vertex of one lies close to the other's hull planes
  exact(p, q) {
    const near = (a, b) => {
      const H = a.hull; let best = 1e9;
      for (let k = 0; k < H.length; k += 3) {
        const x = H[k] + a.c[0], y = H[k + 1] + a.c[1], z = H[k + 2] + a.c[2];
        const d = Math.max(b.lo[0] - x, x - b.hi[0], b.lo[1] - y, y - b.hi[1], b.lo[2] - z, z - b.hi[2]);
        best = Math.min(best, d);
      }
      return best;
    };
    return Math.min(near(p, q), near(q, p)) < 0.12;
  }

  // the data the physics needs (transferable)
  physicsData() {
    const P = this.pieces, n = P.length;
    const c = new Float32Array(n * 3), mass = new Float32Array(n), mat = new Uint8Array(n), size = new Float32Array(n), hullOff = new Uint32Array(n + 1);
    let tot = 0; for (const p of P) tot += p.hull.length;
    const hull = new Float32Array(tot); let at = 0;
    P.forEach((p, i) => { c.set(p.c, i * 3); mass[i] = p.mass; mat[i] = p.mat; size[i] = p.size; hullOff[i] = at; hull.set(p.hull, at); at += p.hull.length; });
    hullOff[n] = at;
    const lo = new Float32Array(n * 3), hi = new Float32Array(n * 3); P.forEach((p, i) => { lo.set(p.lo, i * 3); hi.set(p.hi, i * 3); });
    return { n, c, mass, mat, size, hull, hullOff, lo, hi, load: this.load.slice(), bonds: { n: this.bonds.n, a: this.bonds.a.slice(), b: this.bonds.b.slice(), horiz: this.bonds.horiz.slice(), cap: this.bonds.cap.slice(), capT: this.bonds.capT.slice() } };
  }
}

// ---- graph helpers shared with the physics ---------------------------------------------------------------------
// ctx: positions, masses and adjacency in compressed rows
export function makeCtx(P, bonds) {
  const n = P.length !== undefined && P.c === undefined ? P.length : P.n;
  const get = Array.isArray(P) ? (i) => P[i] : null;
  const cx = new Float32Array(n), cy = new Float32Array(n), cz = new Float32Array(n), mass = new Float32Array(n), lx = new Float32Array(n), lz = new Float32Array(n), hx = new Float32Array(n), hz = new Float32Array(n), ly = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    if (get) { const p = get(i); cx[i] = p.c[0]; cy[i] = p.c[1]; cz[i] = p.c[2]; mass[i] = p.mass; lx[i] = p.lo[0]; lz[i] = p.lo[2]; hx[i] = p.hi[0]; hz[i] = p.hi[2]; ly[i] = p.lo[1]; }
    else { cx[i] = P.c[i * 3]; cy[i] = P.c[i * 3 + 1]; cz[i] = P.c[i * 3 + 2]; mass[i] = P.mass[i]; lx[i] = P.lo[i * 3]; lz[i] = P.lo[i * 3 + 2]; hx[i] = P.hi[i * 3]; hz[i] = P.hi[i * 3 + 2]; ly[i] = P.lo[i * 3 + 1]; }
  }
  const deg = new Uint32Array(n + 1), ground = new Int32Array(n).fill(-1);
  for (let b = 0; b < bonds.n; b++) { if (bonds.b[b] < 0) { ground[bonds.a[b]] = b; continue; } deg[bonds.a[b]]++; deg[bonds.b[b]]++; }
  const start = new Uint32Array(n + 1); for (let i = 0; i < n; i++) start[i + 1] = start[i] + deg[i];
  const fill = start.slice(0, n), nb = new Int32Array(start[n]), bid = new Int32Array(start[n]);
  for (let b = 0; b < bonds.n; b++) { const a = bonds.a[b], c = bonds.b[b]; if (c < 0) continue; nb[fill[a]] = c; bid[fill[a]++] = b; nb[fill[c]] = a; bid[fill[c]++] = b; }
  return { n, cx, cy, cz, mass, lx, lz, hx, hz, ly, start, nb, bid, ground, horiz: bonds.horiz,
    dist: new Float32Array(n), inflow: new Float32Array(n), mx: new Float32Array(n), mz: new Float32Array(n), mark: new Int32Array(n), stamp: 1, heap: new Int32Array(n * 8 + 16), heapD: new Float32Array(n * 8 + 16) };
}

// connected pieces over living bonds, restricted to `only` (a Uint8Array mask) if given
export function components(ctx, alive, only, gone) {
  const n = ctx.n, seen = new Uint8Array(n), out = [];
  for (let s = 0; s < n; s++) {
    if (seen[s] || (only && !only[s]) || (gone && gone[s])) continue;
    const set = [s]; seen[s] = 1; let grounded = false;
    for (let k = 0; k < set.length; k++) {
      const p = set[k];
      if (ctx.ground[p] >= 0 && alive[ctx.ground[p]]) grounded = true;
      for (let e = ctx.start[p]; e < ctx.start[p + 1]; e++) {
        const q = ctx.nb[e]; if (seen[q] || !alive[ctx.bid[e]] || (only && !only[q]) || (gone && gone[q])) continue;
        seen[q] = 1; set.push(q);
      }
    }
    out.push({ set, grounded });
  }
  return out;
}

// How a standing, grounded set of pieces carries its own weight.
// Loads go straight down wherever something below is itself held up (a column on a column, a slab on a
// column head, a wall on a slab). A piece with nothing holding it from below hangs: its load walks
// sideways along the bonds, at about its own level, to the nearest pieces that are held up, and every
// bond on the way is stressed by the load times the lever it has travelled. So the floor over a lost
// column carries that bay to the next columns, storey by storey, and a long overhang breaks at its root.
// The ground bonds take reactions as a rigid footing would (a pile group under an eccentric load), so a
// structure leaning past its supports pulls its far side. Writes stress (tonnes) into load[] per bond and,
// if given, the load through each piece into pl[].
export function analyse(ctx, set, alive, load, pl) {
  const { cx, cy, cz, mass, start, nb, bid, ground, horiz, inflow, mark } = ctx;
  const st = ++ctx.stamp, vs = ctx.vs || (ctx.vs = new Uint8Array(ctx.n)), done = ctx.done || (ctx.done = new Uint8Array(ctx.n));
  for (const i of set) { mark[i] = st; inflow[i] = mass[i]; vs[i] = 0; done[i] = 0; }
  const ord = set.slice().sort((a, b) => cy[a] - cy[b]);
  const supports = [];
  for (const p of ord) {
    if (ground[p] >= 0 && alive[ground[p]]) { vs[p] = 1; supports.push(p); continue; }
    for (let e = start[p]; e < start[p + 1]; e++) { const q = nb[e]; if (mark[q] === st && alive[bid[e]] && !horiz[bid[e]] && cy[q] < cy[p] - 0.05 && vs[q]) { vs[p] = 1; break; } }
  }
  const downs = (p, out) => { out.length = 0; for (let e = start[p]; e < start[p + 1]; e++) { const q = nb[e]; if (mark[q] === st && alive[bid[e]] && !horiz[bid[e]] && cy[q] < cy[p] - 0.05 && vs[q]) out.push(e); } return out; };
  const tmp = [];
  const pushDown = (q, amt) => {                       // extra load arriving at a piece already passed: send it on down
    if (!done[q]) { inflow[q] += amt; return; }
    if (ground[q] >= 0 && alive[ground[q]]) return;
    if (pl) pl[q] += amt;
    const d = downs(q, []); if (!d.length) return;
    const s = amt / d.length; for (const e of d) { load[bid[e]] += s; pushDown(nb[e], s); }
  };
  // a small Dijkstra from a hanging piece to the nearest held-up pieces
  const dist = ctx.dist, prev = ctx.prevE || (ctx.prevE = new Int32Array(ctx.n)), prevN = ctx.prevN || (ctx.prevN = new Int32Array(ctx.n)), seen = ctx.seenS || (ctx.seenS = new Int32Array(ctx.n)), H = ctx.heap, HD = ctx.heapD;
  let sstamp = ctx.sstamp || 1;
  const search = (p, band) => {
    const ss = ++sstamp; let hn = 0;
    const push = (i, d) => { let k = hn++; while (k > 0) { const pp = (k - 1) >> 1; if (HD[pp] <= d) break; H[k] = H[pp]; HD[k] = HD[pp]; k = pp; } H[k] = i; HD[k] = d; };
    const pop = () => { const top = H[0]; hn--; const li = H[hn], ld = HD[hn]; let k = 0; for (;;) { let c = 2 * k + 1; if (c >= hn) break; if (c + 1 < hn && HD[c + 1] < HD[c]) c++; if (HD[c] >= ld) break; H[k] = H[c]; HD[k] = HD[c]; k = c; } H[k] = li; HD[k] = ld; return top; };
    seen[p] = ss; dist[p] = 0; prev[p] = -1; prevN[p] = -1; push(p, 0);
    const found = []; let best = 1e9;
    while (hn > 0) {
      const d0 = HD[0], u = pop(); if (d0 > dist[u]) continue;
      if (d0 > best + 1.2 || found.length >= 3) break;
      if (u !== p && vs[u]) { found.push(u); best = Math.min(best, d0); continue; }
      for (let e = start[u]; e < start[u + 1]; e++) {
        const q = nb[e]; if (mark[q] !== st || !alive[bid[e]]) continue;
        if (band && Math.abs(cy[q] - cy[p]) > band) continue;
        const nd = d0 + Math.hypot(cx[q] - cx[u], cy[q] - cy[u], cz[q] - cz[u]);
        if (seen[q] !== ss || nd < dist[q] - 1e-6) { seen[q] = ss; dist[q] = nd; prev[q] = bid[e]; prevN[q] = u; if (hn < H.length) push(q, nd); }
      }
    }
    ctx.sstamp = sstamp;
    return found;
  };
  for (let k = ord.length - 1; k >= 0; k--) {
    const p = ord[k], L = inflow[p];
    done[p] = 1;
    if (pl) pl[p] = L;
    if (ground[p] >= 0 && alive[ground[p]]) continue;
    const d = downs(p, tmp);
    if (d.length) { const s = L / d.length; for (const e of d) { load[bid[e]] += s; pushDown(nb[e], s); } continue; }
    let f = search(p, 2.2); if (!f.length) f = search(p, 0);
    if (!f.length) continue;
    const s = L / f.length;
    for (const q of f) {
      // walk the path back to p, stressing each bond by the share times its lever (from p), capped
      let u = q;
      while (u !== p && prevN[u] >= 0) { const a = prevN[u], lever = Math.min(ARMMAX, dist[a] + 0.5); load[prev[u]] += s * (1 + lever / ARM0); u = a; }
      pushDown(q, s);
    }
  }
  let W = 0, comX = 0, comZ = 0;
  for (const i of set) { W += mass[i]; comX += mass[i] * cx[i]; comZ += mass[i] * cz[i]; }
  comX /= W; comZ /= W;
  // reactions at the supports: a rigid footing under the weight at the centre of mass
  const ns = supports.length;
  if (ns) {
    let sx = 0, sz = 0; for (const i of supports) { sx += cx[i]; sz += cz[i]; } sx /= ns; sz /= ns;
    let xx = 0, zz = 0, xz = 0;
    for (const i of supports) { const dx = cx[i] - sx, dz = cz[i] - sz, wx = (ctx.hx[i] - ctx.lx[i]) / 2, wz = (ctx.hz[i] - ctx.lz[i]) / 2; xx += dx * dx + wx * wx * 0.33; zz += dz * dz + wz * wz * 0.33; xz += dx * dz; }
    const ex = comX - sx, ez = comZ - sz, det = xx * zz - xz * xz || 1e-9;
    const a = W * (ex * zz - ez * xz) / det, c = W * (ez * xx - ex * xz) / det;
    for (const i of supports) load[ground[i]] = W / ns + a * (cx[i] - sx) + c * (cz[i] - sz);
  }
  return { W, comX, comZ, supports };
}

// is the point inside the convex hull of the supports' footprints?
export function supportHull(ctx, supports) {
  const pts = [];
  for (const i of supports) { pts.push([ctx.lx[i], ctx.lz[i]], [ctx.hx[i], ctx.lz[i]], [ctx.hx[i], ctx.hz[i]], [ctx.lx[i], ctx.hz[i]]); }
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [], upper = [];
  for (const p of pts) { while (lower.length >= 2 && cr(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop(); lower.push(p); }
  for (let k = pts.length - 1; k >= 0; k--) { const p = pts[k]; while (upper.length >= 2 && cr(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop(); upper.push(p); }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}
export function insideHull(h, x, z, margin = 0) {
  if (h.length < 3) return false;
  for (let k = 0; k < h.length; k++) {
    const a = h[k], b = h[(k + 1) % h.length], ex = b[0] - a[0], ez = b[1] - a[1], l = Math.hypot(ex, ez) || 1;
    if ((ex * (z - a[1]) - ez * (x - a[0])) / l < margin) return false;
  }
  return true;
}
