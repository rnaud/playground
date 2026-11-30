'use strict';
// Open Road's endless map. Nothing is stored: the ground, the roads and every tree are worked out from their
// coordinates, so the same place always looks the same and you can drive in any direction for as long as you like.
const OR_CH = 256, OR_GRID = 720, OR_RSTEP = 8;
const orHash = (x, y, s) => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s, 1274126177); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
const orNoise = (x, y, size, salt) => {                              // smooth noise: random values on a lattice, blended in between
  x /= size; y /= size;
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = orHash(ix, iy, salt), b = orHash(ix + 1, iy, salt), c = orHash(ix, iy + 1, salt), d = orHash(ix + 1, iy + 1, salt);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
};
const orFbm = (x, y, size, salt) => orNoise(x, y, size, salt) * 0.65 + orNoise(x, y, size * 0.43, salt + 50) * 0.35;

// ---------- biomes: three slow fields (warmth, rain, height) decide what grows where ----------
const OR_BIOMES = ['Meadow', 'Forest', 'Desert', 'Snowfield', 'Beach', 'Lake'];
const orFields = (x, y) => [orFbm(x, y, 2600, 1), orFbm(x, y, 2100, 2), orFbm(x, y, 1000, 3)];
const orPick = (warm, wet, high) => high < 0.275 ? 5 : high < 0.3 ? 4 : warm < 0.375 ? 3 : warm > 0.56 && wet < 0.56 ? 2 : wet > 0.54 ? 1 : 0;
const orBiome = (x, y) => { const f = orFields(x, y); return orPick(f[0], f[1], f[2]); };

// ---------- roads: a lattice of junctions, each nudged off its spot, joined by curves that pass straight through ----------
const orNode = (ix, iy) => ({ x: (ix + (orHash(ix, iy, 5) - 0.5) * 0.5) * OR_GRID, y: (iy + (orHash(ix, iy, 6) - 0.5) * 0.5) * OR_GRID });
const orLean = (ix, iy, d) => (orHash(ix, iy, 7 + d) - 0.5) * 0.9 + (d ? Math.PI / 2 : 0);      // the way the east-west (or north-south) road points at this junction
const orHasEdge = (ix, iy, d) => orHash(ix, iy, 10 + d) < 0.84;
const orTown = n => orHash(n[0], n[1], 20) < 0.34;
const orEdges = new Map();
// The road leaving junction (ix, iy) east (d = 0) or south (d = 1): points every OR_RSTEP px, each with its direction.
function orEdge(ix, iy, d) {
  if (!orHasEdge(ix, iy, d)) return null;
  const key = ix + ',' + iy + ',' + d; let e = orEdges.get(key);
  if (e) return e;
  const jx = ix + (d ? 0 : 1), jy = iy + (d ? 1 : 0), a = orNode(ix, iy), b = orNode(jx, jy), sa = orLean(ix, iy, d), sb = orLean(jx, jy, d), L = OR_GRID * 0.42;
  const P = [a, { x: a.x + Math.cos(sa) * L, y: a.y + Math.sin(sa) * L }, { x: b.x - Math.cos(sb) * L, y: b.y - Math.sin(sb) * L }, b];
  const at = t => { const u = 1 - t, k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]; return { x: P[0].x * k[0] + P[1].x * k[1] + P[2].x * k[2] + P[3].x * k[3], y: P[0].y * k[0] + P[1].y * k[1] + P[2].y * k[2] + P[3].y * k[3] }; };
  const pts = []; let carry = 0, prev = at(0);
  for (let i = 1; i <= 400; i++) {                                    // walk the curve finely, dropping a point every OR_RSTEP px of road
    const p = at(i / 400), len = Math.hypot(p.x - prev.x, p.y - prev.y);
    for (; carry <= len; carry += OR_RSTEP) pts.push({ x: prev.x + (p.x - prev.x) * carry / len, y: prev.y + (p.y - prev.y) * carry / len });
    carry -= len; prev = p;
  }
  e = { key, ix, iy, d, a: [ix, iy], b: [jx, jy], pts, x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9, wet: null };
  pts.forEach((p, i) => {
    const q = pts[Math.max(0, i - 1)], r = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(r.x - q.x, r.y - q.y) || 1;
    p.tx = (r.x - q.x) / l; p.ty = (r.y - q.y) / l;
    e.x0 = Math.min(e.x0, p.x); e.y0 = Math.min(e.y0, p.y); e.x1 = Math.max(e.x1, p.x); e.y1 = Math.max(e.y1, p.y);
  });
  if (orEdges.size > 700) { let n = 0; for (const k of orEdges.keys()) { orEdges.delete(k); if (++n > 250) break; } }
  orEdges.set(key, e);
  return e;
}
// The roads meeting at a junction, each as [road, true if driving away from here follows its points in order].
const orNodeEdges = (ix, iy) => [[orEdge(ix, iy, 0), true], [orEdge(ix - 1, iy, 0), false], [orEdge(ix, iy, 1), true], [orEdge(ix, iy - 1, 1), false]].filter(o => o[0]);

// ---------- chunks: a 256px square of the world with its stretch of road and its scenery ----------
const orChunks = new Map();
function orChunk(cx, cy) {
  const key = cx + ',' + cy; let c = orChunks.get(key);
  if (c) return c;
  c = { cx, cy, x: cx * OR_CH, y: cy * OR_CH, road: [], edges: [], nodes: [], objs: [], ground: null, gv: -1 };
  const m = 64, X0 = c.x - m, Y0 = c.y - m, X1 = c.x + OR_CH + m, Y1 = c.y + OR_CH + m;
  for (let iy = Math.floor(Y0 / OR_GRID) - 1; iy <= Math.floor(Y1 / OR_GRID) + 1; iy++) for (let ix = Math.floor(X0 / OR_GRID) - 1; ix <= Math.floor(X1 / OR_GRID) + 1; ix++) {
    for (let d = 0; d < 2; d++) {
      const e = orEdge(ix, iy, d);
      if (!e || e.x1 < X0 || e.x0 > X1 || e.y1 < Y0 || e.y0 > Y1) continue;
      c.edges.push(e);
      e.pts.forEach((p, i) => { if (p.x >= X0 && p.x < X1 && p.y >= Y0 && p.y < Y1) c.road.push({ x: p.x, y: p.y, tx: p.tx, ty: p.ty, e, i }); });
    }
    const n = orNode(ix, iy);
    if (n.x >= X0 && n.x < X1 && n.y >= Y0 && n.y < Y1 && orNodeEdges(ix, iy).length) c.nodes.push(n);
  }
  orPopulate(c);
  orChunks.set(key, c);
  return c;
}
function orTrim(x, y) {                                               // forget chunks far behind you
  if (orChunks.size < 110) return;
  for (const [k, c] of orChunks) if (Math.hypot(c.x + OR_CH / 2 - x, c.y + OR_CH / 2 - y) > 1500) orChunks.delete(k);
}
// Nearest road point to (x, y), if one is within about 60px: { d: distance, s: the point }.
function orRoadNear(x, y) {
  const c = orChunk(Math.floor(x / OR_CH), Math.floor(y / OR_CH)); let best = 1e9, s = null;
  for (const p of c.road) { const d = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y); if (d < best) { best = d; s = p; } }
  return { d: Math.sqrt(best), s };
}

function orPopulate(c) {
  const r = mulberry32((orHash(c.cx, c.cy, 99) * 4294967296) | 0), N = OR_CH;
  const near = (x, y) => { let b = 1e9; for (const s of c.road) { const d = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y); if (d < b) b = d; } return Math.sqrt(b); };
  const put = (kind, x, y, rot, big) => {
    const f = groundShape(orLookName(kind, 1)), o = { kind, x, y, rot, big, shape: f && placeShape(f, x, y, rot), breakable: OR_SOFT.has(kind), fall: null, ghost: false };
    c.objs.push(o); return o;
  };
  const crowded = (x, y, gap) => c.objs.some(o => o.big && (o.x - x) * (o.x - x) + (o.y - y) * (o.y - y) < gap * gap);
  // villages: houses facing the road for a few hundred px either side of some junctions, with street lamps
  for (const s of c.road) {
    const e = s.e, fromA = s.i, fromB = e.pts.length - 1 - s.i;
    if (!((fromA < 36 && orTown(e.a)) || (fromB < 36 && orTown(e.b))) || Math.min(fromA, fromB) < 6) continue;
    if (s.i % 6 === 0) for (const side of [-1, 1]) {
      const x = s.x - s.ty * side * 48, y = s.y + s.tx * side * 48, b = orBiome(x, y);
      if (x < c.x || y < c.y || x >= c.x + N || y >= c.y + N || b >= 4 || orHash(e.ix * 31 + s.i, e.iy * 17 + e.d, 30 + side) > 0.72 || near(x, y) < 40 || crowded(x, y, 30)) continue;
      put(b === 2 ? 'adobe' : b === 3 ? 'cabin' : 'house', x, y, Math.atan2(-side * s.ty, -side * s.tx), true);
    }
    if (s.i % 12 === 3) {
      const side = s.i % 24 < 12 ? 1 : -1, x = s.x - s.ty * side * 27, y = s.y + s.tx * side * 27;
      if (x >= c.x && y >= c.y && x < c.x + N && y < c.y + N && near(x, y) > 24 && orBiome(x, y) < 5) put('lamp', x, y, Math.atan2(s.ty, s.tx) + (side > 0 ? Math.PI : 0));
    }
  }
  if (!c.road.length && orHash(c.cx, c.cy, 41) < 0.16 && orBiome(c.x + 128, c.y + 128) === 0) {   // a farm out in the fields
    put('barn', c.x + 128, c.y + 120, (r() * 4 | 0) * Math.PI / 2, true);
    for (let i = 0; i < 6; i++) put('bale', c.x + 70 + r() * 120, c.y + 160 + r() * 50, r() * 6.28);
  }
  // plants and rocks: one roll per small cell, thicker where a slow noise says there is a grove
  for (let gy = 0; gy < 12; gy++) for (let gx = 0; gx < 12; gx++) {
    const x = c.x + (gx + r()) * N / 12, y = c.y + (gy + r()) * N / 12, roll = r(), pick = r(), b = orBiome(x, y);
    if (b === 5) continue;
    const grove = orNoise(x, y, 260, 40), dens = [0.04 + (grove > 0.6 ? 0.22 : 0), 0.1 + grove * 0.42, 0.05, 0.08 + (grove > 0.5 ? 0.18 : 0), 0.05][b];
    if (roll > dens || near(x, y) < 32 || crowded(x, y, 28)) continue;
    const kind = b === 0 ? (pick < 0.55 ? 'oak' : pick < 0.78 ? 'bush' : pick < 0.9 ? 'rock' : 'fir')
      : b === 1 ? (pick < 0.58 ? 'oak' : pick < 0.9 ? 'fir' : pick < 0.96 ? 'bush' : 'rock')
      : b === 2 ? (pick < 0.5 ? 'cactus' : pick < 0.8 ? 'scrub' : 'rock_sand')
      : b === 3 ? (pick < 0.78 ? 'sfir' : 'srock') : (pick < 0.6 ? 'palm' : pick < 0.8 ? 'scrub' : 'rock_sand');
    put(kind, x, y, r() * 6.28);
  }
}

// ---------- painting a chunk's ground for the current season ----------
const OR_GROUND = [
  [0x6dbb58, 0x5fa648, 0x9c9a48, 0xe6edf1],                           // meadow
  [0x4f9a48, 0x3f8a3c, 0x80763a, 0xdbe5ea],                           // forest floor
  [0xdcb970, 0xe2bd70, 0xd6ad66, 0xd9c79a],                           // desert
  [0xe9f0f4, 0xb9c6a8, 0xe3ebee, 0xf1f6f9],                           // snowfield (thaws to tundra in summer)
  [0xe6d49a, 0xecd9a0, 0xe0cd94, 0xe8e6da],                           // beach
  [0x4a97cf, 0x3f8fd0, 0x3b7fb8, 0xcfe4ee],                           // lake (frozen in winter)
];
const OR_ASPHALT = ['#50535e', '#50535e', '#55545a', '#98a1ab'], OR_LINE = ['#e9e2c8', '#e9e2c8', '#e2d8b8', '#c6ced6'];
const orPack = (c, k) => (255 << 24 | Math.min(255, (c & 255) * k) << 16 | Math.min(255, (c >> 8 & 255) * k) << 8 | Math.min(255, (c >> 16 & 255) * k)) >>> 0;
function orPaint(c, season) {
  const N = OR_CH + 1, cv = c.ground || (c.ground = mkCanvas(N, N)), g = cv.getContext('2d'), img = g.createImageData(N, N), px = new Uint32Array(img.data.buffer);
  const Q = 8, M = OR_CH / Q + 2, F = new Float32Array(M * M * 3);    // the three fields on a coarse lattice; pixels blend between its corners
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { const f = orFields(c.x + i * Q, c.y + j * Q); F[(j * M + i) * 3] = f[0]; F[(j * M + i) * 3 + 1] = f[1]; F[(j * M + i) * 3 + 2] = f[2]; }
  for (let y = 0; y < N; y += 2) for (let x = 0; x < N; x += 2) {     // in 2x2 blocks: a quarter of the work, and chunky pixels suit the art
    const i = x / Q | 0, j = y / Q | 0, u = x / Q - i, v = y / Q - j, o = (j * M + i) * 3, wx = c.x + x, wy = c.y + y, n = orHash(wx, wy, 77), n2 = orHash(wx, wy, 78);
    const k00 = (1 - u) * (1 - v), k10 = u * (1 - v), k01 = (1 - u) * v, k11 = u * v, o2 = o + M * 3;
    const b = orPick(F[o] * k00 + F[o + 3] * k10 + F[o2] * k01 + F[o2 + 3] * k11 + (n - 0.5) * 0.012, F[o + 1] * k00 + F[o + 4] * k10 + F[o2 + 1] * k01 + F[o2 + 4] * k11 + (n - 0.5) * 0.012,
      F[o + 2] * k00 + F[o + 5] * k10 + F[o2 + 2] * k01 + F[o2 + 5] * k11 + (n2 - 0.5) * 0.005);
    let col = OR_GROUND[b][season], k = 0.95 + n * 0.1;
    if (b < 2 && season === 0 && n2 < 0.012) { col = [0xf5b7d0, 0xfff0a0, 0xffffff][n * 3 | 0]; k = 1; }             // spring flowers
    else if (b < 2 && season === 2 && n2 < 0.035) { col = n > 0.5 ? 0xc0561e : 0xe08a2a; k = 1; }                      // fallen leaves
    else if (b === 2) k += Math.sin((wx + wy * 0.6) / 7 + orNoise(wx, wy, 90, 8) * 6) * 0.035;                         // wind ripples in the sand
    else if (b === 5 && season < 3) { if (n2 > 0.72 && (wy + (orHash(wx >> 3, 0, 9) * 6 | 0)) % 6 === 0) k += 0.14; }   // wavelets
    else if (b === 5 && n2 < 0.012) k -= 0.1;                                                                          // cracks in the ice
    else if (b === 3 && n2 < 0.01) k = 1.08;
    const p = orPack(col, k), at = y * N + x;
    px[at] = p; if (x + 1 < N) px[at + 1] = p;
    if (y + 1 < N) { px[at + N] = p; if (x + 1 < N) px[at + N + 1] = p; }
  }
  g.setTransform(1, 0, 0, 1, 0, 0); g.putImageData(img, 0, 0);
  g.setTransform(1, 0, 0, 1, -c.x, -c.y); g.lineCap = 'butt'; g.lineJoin = 'round';
  const line = (e, from, to, w, col, dash) => { g.beginPath(); for (let i = from; i <= to; i++) g.lineTo(e.pts[i].x, e.pts[i].y); g.lineWidth = w; g.strokeStyle = col; g.setLineDash(dash || []); g.stroke(); };
  for (const e of c.edges) line(e, 0, e.pts.length - 1, 50, season === 3 ? 'rgba(255,255,255,.35)' : 'rgba(46,38,26,.2)');     // verge
  for (const e of c.edges) {                                          // bridges: planks wherever the road is over water
    if (!e.wet) e.wet = e.pts.map(p => orBiome(p.x, p.y) === 5);
    for (let i = 0; i < e.pts.length; i++) if (e.wet[i]) { let j = i; while (j + 1 < e.pts.length && e.wet[j + 1]) j++; line(e, Math.max(0, i - 1), Math.min(e.pts.length - 1, j + 1), 52, '#8a6a4a'); i = j; }
  }
  for (const e of c.edges) line(e, 0, e.pts.length - 1, 40, OR_ASPHALT[season]);
  for (const e of c.edges) line(e, 0, e.pts.length - 1, 2, OR_LINE[season], [10, 10]);
  g.setLineDash([]); g.fillStyle = OR_ASPHALT[season];
  for (const n of c.nodes) { g.beginPath(); g.arc(n.x, n.y, 20, 0, 7); g.fill(); }
  for (let i = 0; i < 260; i++) { const s = c.road[orHash(i, c.cx, 60 + c.cy) * c.road.length | 0]; if (!s) break; const o = (orHash(i, c.cy, 61) - 0.5) * 36; g.fillStyle = orHash(i, 3, 62) > 0.5 ? 'rgba(0,0,0,.12)' : 'rgba(255,255,255,.1)'; g.fillRect(s.x - s.ty * o | 0, s.y + s.tx * o | 0, 2, 1); }
  g.setTransform(1, 0, 0, 1, 0, 0);
  c.gv = season;
}
