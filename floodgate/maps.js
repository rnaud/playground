// Floodgate: the five towns. Each map is built on the CPU from a few hand-placed lines (rivers, streets,
// fields, basins) into the arrays the simulation runs on, a painted ground texture, and the lists of
// houses, fields and trees the renderer and the scoring need.
import { N, FRIC, GRAV } from './sim.js?v=28';

const NN = N * N;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ---- seeded noise
export function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function valueNoise(seed) {
  const R = rng(seed), P = 256, g = new Float32Array(P * P);
  for (let i = 0; i < g.length; i++) g[i] = R() * 2 - 1;
  const at = (x, y) => g[((y % P + P) % P) * P + ((x % P + P) % P)];
  const n = (x, y) => {
    const x0 = Math.floor(x), y0 = Math.floor(y); let tx = x - x0, ty = y - y0;
    tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
    const a = at(x0, y0), b = at(x0 + 1, y0), c = at(x0, y0 + 1), d = at(x0 + 1, y0 + 1);
    return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
  };
  return (x, y, oct = 4) => { let s = 0, a = 1, f = 1, norm = 0; for (let o = 0; o < oct; o++) { s += n(x * f + o * 31.7, y * f - o * 17.3) * a; norm += a; a *= 0.5; f *= 2.03; } return s / norm; };
}

// ---- polylines
function polyInfo(pts) {
  const segs = []; let L = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    segs.push({ ax, az, bx, bz, len, s0: L }); L += len;
  }
  return { segs, L };
}
// smooth a polyline with Chaikin corner cutting so rivers bend rather than kink
function chaikin(pts, it = 3) {
  let p = pts;
  for (let k = 0; k < it; k++) {
    const q = [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const [ax, az] = p[i], [bx, bz] = p[i + 1];
      q.push([ax * 0.75 + bx * 0.25, az * 0.75 + bz * 0.25], [ax * 0.25 + bx * 0.75, az * 0.25 + bz * 0.75]);
    }
    q.push(p[p.length - 1]); p = q;
  }
  return p;
}
export function nearest(info, x, z) {
  let best = 1e9, bt = 0, bx = 0, bz = 0, side = 0;
  for (const s of info.segs) {
    const dx = s.bx - s.ax, dz = s.bz - s.az;
    const t = clamp(((x - s.ax) * dx + (z - s.az) * dz) / (s.len * s.len || 1), 0, 1);
    const px = s.ax + dx * t, pz = s.az + dz * t;
    const d = Math.hypot(x - px, z - pz);
    if (d < best) { best = d; bt = (s.s0 + t * s.len) / info.L; bx = px; bz = pz; side = Math.sign(dx * (z - s.az) - dz * (x - s.ax)); }
  }
  return { d: best, t: bt, x: bx, z: bz, side };
}
export function pointAt(info, t) {
  const L = t * info.L;
  for (const s of info.segs) if (L <= s.s0 + s.len || s === info.segs[info.segs.length - 1]) {
    const k = clamp((L - s.s0) / (s.len || 1), 0, 1);
    return { x: lerp(s.ax, s.bx, k), z: lerp(s.az, s.bz, k), dx: (s.bx - s.ax) / s.len, dz: (s.bz - s.az) / s.len };
  }
  return null;
}

// ---- crop and building palettes
export const CROPS = [
  { name: 'wheat', a: '#d9b85c', b: '#c9a24a' }, { name: 'barley', a: '#c8c06a', b: '#b6ad57' },
  { name: 'beet', a: '#6f8f3f', b: '#5b7a33' }, { name: 'rape', a: '#e8d23a', b: '#d4bd2a' },
  { name: 'plough', a: '#8a6a4c', b: '#765a40' }, { name: 'pasture', a: '#7fa04a', b: '#74963f' },
  { name: 'cabbage', a: '#5f8f6a', b: '#4e7c5a' },
];
export const WALLS = ['#efe6d4', '#e8d9bd', '#c9775a', '#b85f45', '#f2efe6', '#d8c3a0', '#a9b7b9', '#e4cf9c'];
export const ROOFS = ['#b0503a', '#9b4432', '#5d6470', '#4b5260', '#a8683e', '#7a3f35'];

// ---- the builder
class World {
  constructor(def) {
    this.def = def;
    this.b = new Float32Array(NN); this.s = new Float32Array(NN); this.water = new Float32Array(NN);
    this.str = new Float32Array(NN * 4);           // wall, code, armour, natural topsoil
    this.houses = []; this.fields = []; this.trees = []; this.bridges = []; this.roads = []; this.gates = []; this.hedges = [];
    this.inflows = []; this.square = null; this.rivers = []; this.notes = {};
    this.noise = valueNoise(def.seed || 7);
    this.R = rng((def.seed || 7) * 31 + 5);
  }
  idx(x, z) { return clamp(Math.round(z), 0, N - 1) * N + clamp(Math.round(x), 0, N - 1); }
}

// height of the land everywhere, from the river lines and the features
function shape(W, def) {
  const nz = W.noise;
  const rivers = def.rivers.map((r) => {
    const pts = chaikin(r.pts, 3);
    return { ...r, pts, info: polyInfo(pts) };
  });
  W.rivers = rivers;
  const H = new Float32Array(NN), WL = new Float32Array(NN), CH = new Uint8Array(NN);
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    const i = z * N + x, X = x + 0.5, Z = z + 0.5;
    let h = 1e9, wlv = 0, inCh = 0, bestD = 1e9;
    for (const r of rivers) {
      const nr = nearest(r.info, X, Z);
      const wl = lerp(r.wl0, r.wl1, nr.t);
      const halfW = r.w * (1 + 0.12 * nz(X * 0.02, Z * 0.02, 2));
      // natural bank ridge, with the dips the map asks for
      let ridge = (r.ridge ?? 0.8) * Math.exp(-Math.pow((nr.d - halfW - 2) / (r.ridgeW || 5), 2));
      let drop = 0;
      for (const dp of r.dips || []) { const dd = Math.hypot(X - dp.x, Z - dp.z); const w = 1 - sstep(dp.r * 0.6, dp.r, dd); ridge *= 1 - dp.k * w; drop += (dp.drop || 0) * w; }
      const plain = wl + (r.plain ?? 1.2) + nr.d * (r.cross ?? 0.004) - drop;
      const far = Math.max(0, nr.d - (r.plainW ?? 90));
      const hills = far * (r.hill ?? 0.06) + Math.pow(far / 60, 2) * (r.hill2 ?? 2) + nz(X * 0.012, Z * 0.012, 4) * 3 * sstep(0, 40, far);
      let land = plain + ridge + hills + nz(X * 0.05, Z * 0.05, 3) * 0.18;
      const bed = wl - r.depth * (1 - Math.pow(clamp(nr.d / halfW, 0, 1), 2) * 0.55);
      const bank = sstep(halfW * 0.8, halfW + 2.5, nr.d);
      land = lerp(bed, land, bank);
      if (land < h) h = land;
      if (nr.d < bestD) { bestD = nr.d; wlv = wl; }
      if (nr.d < halfW + 0.5) inCh = 1;
    }
    H[i] = h; WL[i] = wlv; CH[i] = inCh;
  }
  // features: flats (town platforms, basins), bumps, sea
  for (const f of def.features || []) {
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
      const i = z * N + x, X = x + 0.5, Z = z + 0.5;
      if (f.type === 'flat' || f.type === 'basin') {
        // an ellipse (rx, rz) or rotated rect, eased in over `edge`
        const c = Math.cos(f.rot || 0), s = Math.sin(f.rot || 0);
        const lx = (X - f.x) * c + (Z - f.z) * s, lz = -(X - f.x) * s + (Z - f.z) * c;
        let d;
        if (f.rect) d = Math.max(Math.abs(lx) - f.rx, Math.abs(lz) - f.rz);
        else d = (Math.hypot(lx / f.rx, lz / f.rz) - 1) * Math.min(f.rx, f.rz);
        const k = 1 - sstep(0, f.edge || 10, d);
        if (k <= 0) continue;
        const target = f.level + (f.tilt ? (f.tilt[0] * (X - f.x) + f.tilt[1] * (Z - f.z)) : 0) + nz(X * 0.07, Z * 0.07, 2) * (f.rough ?? 0.06);
        if (f.type === 'basin') H[i] = Math.min(H[i], lerp(H[i], target, k));
        else if (f.only === 'up') H[i] = Math.max(H[i], lerp(H[i], target, k));
        else H[i] = lerp(H[i], target, k);
      } else if (f.type === 'sea') {
        // f.edge: 'S' etc.; coast line z = f.z + wobble, beach falls to the sea floor
        const coast = f.z + nz(X * 0.015, 3.3, 3) * (f.wobble ?? 10);
        const k = sstep(coast - 6, coast + 14, Z);
        H[i] = lerp(H[i], f.floor, k);
        if (Z > coast + 4) { WL[i] = f.level; W.sea = W.sea || new Uint8Array(NN); W.sea[i] = 1; }
      } else if (f.type === 'bump') {
        const dd = Math.hypot((X - f.x) / f.rx, (Z - f.z) / (f.rz || f.rx));
        H[i] += f.h * Math.exp(-dd * dd * 2);
      }
    }
  }
  W.H = H; W.WL = WL; W.CH = CH;
}

// a ridge of earth along a polyline (old embankments, the dam)
function ridgeAlong(W, pts, crest, halfTop, slope, grassed) {
  const info = polyInfo(pts);
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    const nr = nearest(info, x + 0.5, z + 0.5);
    if (nr.d > halfTop + 20) continue;
    const top = typeof crest === 'function' ? crest(nr.t) : crest;
    const h = top - Math.max(0, nr.d - halfTop) * slope;
    const i = z * N + x;
    if (h > W.H[i]) { const add = h - W.H[i]; W.H[i] = h; W.extra[i] += add; if (grassed) W.grass[i] += add; }
  }
}

function placeHouse(W, x, z, rot, o = {}) {
  const R = W.R;
  const w = o.w ?? 3.4 + R() * 1.8, d = o.d ?? 4.2 + R() * 2.2, h = o.h ?? 2.6 + R() * 1.4;
  // keep clear of water, the square and other houses
  const cs = Math.cos(rot), sn = Math.sin(rot);
  const corners = [[-w / 2 - 0.6, -d / 2 - 0.6], [w / 2 + 0.6, -d / 2 - 0.6], [-w / 2 - 0.6, d / 2 + 0.6], [w / 2 + 0.6, d / 2 + 0.6], [0, 0]];
  for (const [a, b] of corners) {
    const px = x + a * cs - b * sn, pz = z + a * sn + b * cs;
    if (px < 4 || pz < 4 || px > N - 4 || pz > N - 4) return null;
    if (W.CH[W.idx(px, pz)]) return null;
    const ix = x + a * 0.8 * cs - b * 0.8 * sn, iz = z + a * 0.8 * sn + b * 0.8 * cs;
    if (W.road[W.idx(ix, iz)] > 0.5) return null;
    const sq = W.square;
    if (sq && Math.abs(px - sq.x) < sq.w / 2 + 1 && Math.abs(pz - sq.z) < sq.d / 2 + 1) return null;
  }
  for (const o2 of W.houses) if (Math.hypot(o2.x - x, o2.z - z) < (Math.max(w, d) + Math.max(o2.w, o2.d)) * 0.5 + 0.4) return null;
  const hs = { x, z, w, d, h, rot, kind: o.kind || 'house', value: o.value ?? 100, wall: o.wall ?? Math.floor(R() * WALLS.length), roof: o.roof ?? Math.floor(R() * ROOFS.length), name: o.name };
  W.houses.push(hs);
  return hs;
}

// houses on both sides of a street, facing it
function street(W, pts, o = {}) {
  const info = polyInfo(pts);
  W.roads.push({ pts, w: o.roadW ?? 2.6, paved: o.paved ?? 0.7 });
  markRoad(W, info, (o.roadW ?? 2.6) / 2 + 0.6);
  const gap = o.gap ?? 6.2;
  for (const side of o.sides || [-1, 1]) {
    for (let L = gap * 0.6; L < info.L - 2; L += gap * (0.85 + W.R() * 0.35)) {
      const p = pointAt(info, L / info.L);
      if (W.R() < (o.skip ?? 0.12)) continue;
      const nx = -p.dz * side, nz = p.dx * side;
      const dd = 4.2 + W.R() * 1.6;
      const off = (o.roadW ?? 2.6) / 2 + 1.3 + dd / 2;
      placeHouse(W, p.x + nx * off, p.z + nz * off, Math.atan2(p.dz, p.dx), { d: dd, ...(o.house || {}) });
    }
  }
}
function markRoad(W, info, r) {
  for (const s of info.segs) {
    const x0 = Math.floor(Math.min(s.ax, s.bx) - r - 1), x1 = Math.ceil(Math.max(s.ax, s.bx) + r + 1);
    const z0 = Math.floor(Math.min(s.az, s.bz) - r - 1), z1 = Math.ceil(Math.max(s.az, s.bz) + r + 1);
    for (let z = Math.max(0, z0); z <= Math.min(N - 1, z1); z++) for (let x = Math.max(0, x0); x <= Math.min(N - 1, x1); x++) {
      const dx = s.bx - s.ax, dz = s.bz - s.az;
      const t = clamp(((x + 0.5 - s.ax) * dx + (z + 0.5 - s.az) * dz) / (s.len * s.len || 1), 0, 1);
      if (Math.hypot(x + 0.5 - s.ax - dx * t, z + 0.5 - s.az - dz * t) < r) W.road[z * N + x] = 1;
    }
  }
}
function road(W, pts, w = 2.4, paved = 0.4) { const info = polyInfo(pts); W.roads.push({ pts, w, paved }); markRoad(W, info, w / 2 + 0.3); }

function field(W, x, z, rx, rz, rot, crop, value = 40) {
  W.fields.push({ x, z, rx, rz, rot, crop, value, kind: 'field' });
}

function trees(W, n, area, avoid) {
  const R = W.R;
  let tries = 0;
  while (n > 0 && tries++ < n * 40) {
    const x = area.x0 + R() * (area.x1 - area.x0), z = area.z0 + R() * (area.z1 - area.z0);
    const i = W.idx(x, z);
    if (W.CH[i] || W.road[i] > 0) continue;
    if (W.H[i] < W.WL[i] + 0.6) continue;
    if (avoid && avoid(x, z)) continue;
    if (W.houses.some((h) => Math.hypot(h.x - x, h.z - z) < Math.max(h.w, h.d) * 0.7 + 2)) continue;
    if (W.fields.some((f) => inField(f, x, z, 1))) continue;
    if (W.square && Math.abs(x - W.square.x) < W.square.w / 2 + 3 && Math.abs(z - W.square.z) < W.square.d / 2 + 3) continue;
    W.trees.push({ x, z, s: 0.8 + R() * 0.7, k: R() });
    n--;
  }
}
export function inField(f, x, z, pad = 0) {
  const c = Math.cos(f.rot), s = Math.sin(f.rot);
  const lx = (x - f.x) * c + (z - f.z) * s, lz = -(x - f.x) * s + (z - f.z) * c;
  return Math.abs(lx) < f.rx + pad && Math.abs(lz) < f.rz + pad;
}

// ---- finishing: turn heights into bedrock + topsoil, mark boundaries, initial water, zones
function finish(W, def) {
  const { H, WL, CH } = W;
  for (let i = 0; i < NN; i++) {
    const top = 1.6 + W.extra[i];
    const natural = 1.6 + W.grass[i];
    W.s[i] = top; W.b[i] = H[i] - top;
    W.str[i * 4 + 3] = natural;               // earth above this is fresh and scours fast
    W.str[i * 4 + 2] = W.armour[i];
    W.str[i * 4] = W.wall[i];
  }
  // houses: flatten their plots a touch and pave them
  for (const h of W.houses) {
    const r = Math.max(h.w, h.d) * 0.62;
    let lvl = 0, n = 0;
    for (let z = Math.floor(h.z - r); z <= h.z + r; z++) for (let x = Math.floor(h.x - r); x <= h.x + r; x++) { const i = W.idx(x, z); lvl += W.b[i] + W.s[i]; n++; }
    lvl /= n;
    h.y = lvl;
    for (let z = Math.floor(h.z - r); z <= h.z + r; z++) for (let x = Math.floor(h.x - r); x <= h.x + r; x++) {
      const i = W.idx(x, z);
      W.b[i] = lvl - W.s[i];
      W.str[i * 4 + 2] = 1;
    }
  }
  if (W.square) {
    const q = W.square;
    let lvl = 0, n = 0;
    for (let z = q.z - q.d / 2; z <= q.z + q.d / 2; z++) for (let x = q.x - q.w / 2; x <= q.x + q.w / 2; x++) { const i = W.idx(x, z); lvl += W.b[i] + W.s[i]; n++; }
    q.y = lvl / n + (q.lift || 0);
    for (let z = Math.floor(q.z - q.d / 2 - 2); z <= q.z + q.d / 2 + 2; z++) for (let x = Math.floor(q.x - q.w / 2 - 2); x <= q.x + q.w / 2 + 2; x++) {
      const i = W.idx(x, z);
      const inner = Math.abs(x + 0.5 - q.x) <= q.w / 2 && Math.abs(z + 0.5 - q.z) <= q.d / 2;
      const target = q.y;
      W.b[i] = inner ? target - W.s[i] : lerp(W.b[i], target - W.s[i], 0.5);
      if (inner) W.str[i * 4 + 2] = 1;
    }
  }
  for (let i = 0; i < NN; i++) if (W.road[i] > 0.5) W.str[i * 4 + 2] = Math.max(W.str[i * 4 + 2], 0.85);

  // the upstream gauges: river cells within a few cells of the edge where each river enters
  def.rivers.forEach((r, k) => {
    const [x0, z0] = r.pts[0];
    const ex = clamp(x0, 0, N - 1), ez = clamp(z0, 0, N - 1);
    const L = W.rivers[k].info.L;
    const inf = { k, x: ex, z: ez, q0: r.q0 ?? (r.wl0 - r.wl1) * GRAV * (2 * r.w * 0.85) / (FRIC * L), cells: 0 };
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
      const edge = Math.min(x, z, N - 1 - x, N - 1 - z);
      if (edge > 3) continue;
      if (Math.hypot(x - ex, z - ez) > r.w * 2.2) continue;
      const i = z * N + x;
      if (W.b[i] + W.s[i] > r.wl0 + 0.3) continue;
      W.str[i * 4 + 1] = 100 + k; inf.cells++;
    }
    W.inflows.push(inf);
  });
  // the outfall: river mouths and the sea
  const outs = def.outfall || [];
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    const i = z * N + x;
    const edge = Math.min(x, z, N - 1 - x, N - 1 - z);
    for (const o of outs) {
      if (o.sea ? (z > o.z) : (edge <= 2 && Math.hypot(x - o.x, z - o.z) < o.r)) { if (W.str[i * 4 + 1] === 0) W.str[i * 4 + 1] = -1; }
    }
  }
  // initial water: rivers at their normal level, the sea at the tide, any lake at its level
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    const i = z * N + x;
    const g = W.b[i] + W.s[i];
    let lvl = W.CH[i] || W.sea?.[i] ? WL[i] : -99;
    if (def.lake && z < def.lake.zMax) lvl = Math.max(lvl, def.lake.level);
    W.water[i] = Math.max(0, lvl - g);
  }
  W.tide = def.tide ?? def.rivers[0].wl1;
  // gates already built into the map
  W.prebuilt = def.gates || [];
  W.notes = def.notes || {};
}

// ---- the paint: a ground texture at 4 px a cell
const P = 4;
export function paint(W) {
  const S = N * P;
  const cv = document.createElement('canvas'); cv.width = cv.height = S;
  const g = cv.getContext('2d');
  const R = rng(99);
  // meadow
  g.fillStyle = '#7ea24c'; g.fillRect(0, 0, S, S);
  const img = g.getImageData(0, 0, S, S), px = img.data, nz = W.noise;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const X = x / P, Z = y / P;
    const n = nz(X * 0.04, Z * 0.04, 3), m = nz(X * 0.4 + 9, Z * 0.4, 2);
    const k = (y * S + x) * 4;
    const i = Math.min(N - 1, Z | 0) * N + Math.min(N - 1, X | 0);
    const hi = clamp((W.H[i] - W.WL[i] - 3) / 10, 0, 1);         // drier, yellower uplands
    px[k] = clamp(124 + n * 22 + m * 8 + hi * 30, 0, 255);
    px[k + 1] = clamp(150 + n * 18 + m * 10 + hi * 4, 0, 255);
    px[k + 2] = clamp(84 + n * 10 + m * 5 - hi * 10, 0, 255);
    px[k + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  g.save(); g.scale(P, P);
  // fields: crop rows, hedged
  for (const f of W.fields) {
    const c = CROPS[f.crop % CROPS.length];
    g.save(); g.translate(f.x, f.z); g.rotate(f.rot);
    g.fillStyle = c.a; g.fillRect(-f.rx, -f.rz, f.rx * 2, f.rz * 2);
    g.fillStyle = c.b;
    for (let r = -f.rz; r < f.rz; r += 1.1) g.fillRect(-f.rx, r, f.rx * 2, 0.45);
    g.strokeStyle = '#3f5f2a'; g.lineWidth = 1.1; g.strokeRect(-f.rx, -f.rz, f.rx * 2, f.rz * 2);
    g.restore();
  }
  // roads: a soft verge, then the track
  for (const r of W.roads) {
    g.lineCap = g.lineJoin = 'round';
    g.strokeStyle = 'rgba(90,80,50,0.25)'; g.lineWidth = r.w + 1.2; line(g, r.pts);
    g.strokeStyle = r.paved > 0.5 ? '#a49a88' : '#b59f78'; g.lineWidth = r.w; line(g, r.pts);
  }
  // gardens behind houses
  for (const h of W.houses) {
    g.save(); g.translate(h.x, h.z); g.rotate(h.rot);
    g.fillStyle = R() < 0.5 ? '#6f9a44' : '#88a556';
    g.fillRect(-h.w / 2 - 0.4, -h.d / 2 - 0.4, h.w + 0.8, h.d + 3.2);
    g.fillStyle = '#9a917f'; g.fillRect(-h.w / 2 - 0.6, -h.d / 2 - 0.6, h.w + 1.2, h.d + 1.2);
    g.restore();
  }
  // the square: setts
  if (W.square) {
    const q = W.square;
    g.fillStyle = '#b8ab95'; g.fillRect(q.x - q.w / 2, q.z - q.d / 2, q.w, q.d);
    g.strokeStyle = 'rgba(80,70,60,0.35)'; g.lineWidth = 0.12;
    for (let x = q.x - q.w / 2; x < q.x + q.w / 2; x += 0.8) { g.beginPath(); g.moveTo(x, q.z - q.d / 2); g.lineTo(x, q.z + q.d / 2); g.stroke(); }
    for (let z = q.z - q.d / 2; z < q.z + q.d / 2; z += 0.8) { g.beginPath(); g.moveTo(q.x - q.w / 2, z); g.lineTo(q.x + q.w / 2, z); g.stroke(); }
    g.strokeStyle = '#d2c5ab'; g.lineWidth = 0.5; g.strokeRect(q.x - q.w / 2 + 0.5, q.z - q.d / 2 + 0.5, q.w - 1, q.d - 1);
  }
  g.restore();
  return cv;
}
function line(g, pts) { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]); g.stroke(); }

export function build(def) {
  const W = new World(def);
  W.extra = new Float32Array(NN); W.grass = new Float32Array(NN); W.wall = new Float32Array(NN); W.armour = new Float32Array(NN); W.road = new Float32Array(NN);
  shape(W, def);
  if (def.square) W.square = { ...def.square };
  def.layout(W, { street, road, field, trees, ridgeAlong, placeHouse, nearest, pointAt });
  finish(W, def);
  // zones: index 0 is the square, then houses, then fields
  W.zones = [];
  if (W.square) { const q = W.square; W.zones.push({ x0: q.x - q.w / 2 + 1, z0: q.z - q.d / 2 + 1, x1: q.x + q.w / 2 - 1, z1: q.z + q.d / 2 - 1, ref: q, kind: 'square' }); }
  for (const h of W.houses) {
    const r = Math.max(h.w, h.d) * 0.45;
    h.zone = W.zones.length;
    W.zones.push({ x0: h.x - r, z0: h.z - r, x1: h.x + r, z1: h.z + r, ref: h, kind: h.kind });
  }
  for (const f of W.fields) {
    const r = Math.min(f.rx, f.rz) * 0.8;
    f.zone = W.zones.length;
    W.zones.push({ x0: f.x - r, z0: f.z - r, x1: f.x + r, z1: f.z + r, ref: f, kind: 'field' });
  }
  return W;
}

// ====================================================================================================
// The levels. Heights are in cells (one cell = one world unit). wl0 / wl1: the river's normal level where
// it enters and leaves; plain: floodplain height above it; ridge: the natural bank's extra height.
// Storms: dur (seconds at 1x), rain (peak), surge[k] (stage rise at inflow k), peak (0..1 of the storm),
// tide (rise of the outfall level).
// ====================================================================================================
export const LEVELS = [
  {
    id: 'millbrook', name: 'Millbrook', sub: 'A mill town on a lazy bend', seed: 11,
    budget: 900, grant: 450,
    blurb: 'A quiet bend of the Mill and a market square that has never been wet. The forecast says that is about to change.',
    rivers: [{ pts: [[60, -12], [80, 60], [130, 120], [205, 148], [268, 170], [306, 232], [318, 300], [326, 396]], w: 8, depth: 2.4, wl0: 13.2, wl1: 9.7, plain: 1.5, ridge: 1.0, ridgeW: 4,
      dips: [{ x: 284, z: 208, r: 22, k: 1, drop: 0.5 }], plainW: 120 }],
    outfall: [{ x: 326, z: 384, r: 22 }],
    square: { x: 236, z: 236, w: 22, d: 16 },
    features: [
      { type: 'flat', x: 238, z: 236, rx: 46, rz: 40, level: 11.9, edge: 16, tilt: [0.004, 0.001] },
      { type: 'basin', x: 190, z: 96, rx: 42, rz: 22, rot: 0.32, level: 11.0, edge: 12 },
    ],
    layout(W, T) {
      T.street(W, [[236, 228], [256, 215]], { roadW: 2.6 });
      T.street(W, [[236, 244], [232, 282]], { roadW: 2.4 });
      T.street(W, [[225, 236], [192, 240]], { roadW: 2.4 });
      T.street(W, [[247, 236], [272, 250], [285, 270]], { roadW: 2.4, skip: 0.2 });
      T.road(W, [[192, 240], [150, 250], [100, 262], [40, 300], [-5, 320]], 2.2, 0.3);
      T.road(W, [[256, 215], [268, 199]], 2.4, 0.5); T.road(W, [[294, 183], [340, 178], [390, 172]], 2.2, 0.3);
      T.placeHouse(W, 236, 222, 0, { w: 7, d: 5, h: 4.2, kind: 'hall', value: 300, wall: 4, roof: 2, name: 'Market hall' });
      T.placeHouse(W, 251, 236, Math.PI / 2, { w: 5, d: 9, h: 4.5, kind: 'church', value: 300, wall: 5, roof: 3, name: 'St Bride\'s' });
      T.placeHouse(W, 262, 222, 0.55, { w: 5, d: 6, h: 3.6, kind: 'mill', value: 250, wall: 1, roof: 0, name: 'The mill' });
      T.field(W, 170, 285, 22, 14, 0.15, 0); T.field(W, 205, 300, 16, 18, 0.1, 5); T.field(W, 140, 220, 18, 13, -0.1, 3);
      T.field(W, 268, 300, 15, 20, -0.2, 2); T.field(W, 186, 92, 30, 13, 0.32, 5, 25); T.field(W, 345, 270, 18, 30, 0.05, 4);
      T.trees(W, 260, { x0: 0, z0: 0, x1: N, z1: N }, (x, z) => Math.hypot(x - 238, z - 236) < 50);
      W.bridges.push({ x: 281, z: 191, rot: -0.55, len: 32, w: 3.2 });
      W.tutorialLine = [[258, 189], [268, 205], [279, 222], [286, 236]];
      W.gateHint = [[158, 117], [172, 122]];
    },
    storms: [
      { dur: 70, rain: 0.0012, surge: [1.55], peak: 0.5, name: 'A wet weekend' },
      { dur: 80, rain: 0.0018, surge: [2.1], peak: 0.55, name: 'The equinox gale' },
    ],
    tutorial: true,
  },
  {
    id: 'brindle', name: 'Brindle Bridges', sub: 'A town astride its river', seed: 23,
    budget: 1800, grant: 800,
    blurb: 'Brindle grew up on both banks between two old causeways. Close the gaps where the river runs through them and the town sits in a dry pocket; leave them open and the meadows fill from both ends.',
    rivers: [{ pts: [[150, -12], [160, 70], [176, 140], [186, 210], [200, 280], [214, 396]], w: 9, depth: 2.6, wl0: 12.6, wl1: 8.6, plain: 1.0, ridge: 0.7, ridgeW: 4, plainW: 100 }],
    outfall: [{ x: 214, z: 384, r: 24 }],
    square: { x: 140, z: 200, w: 20, d: 18 },
    features: [
      { type: 'flat', x: 140, z: 200, rx: 32, rz: 44, level: 11.25, edge: 14, tilt: [0, -0.012] },
      { type: 'flat', x: 232, z: 205, rx: 30, rz: 44, level: 11.35, edge: 14, tilt: [0, -0.012] },
      { type: 'basin', x: 96, z: 90, rx: 40, rz: 26, rot: 0.2, level: 11.3, edge: 12 },
      { type: 'basin', x: 236, z: 78, rx: 36, rz: 28, rot: -0.3, level: 11.6, edge: 12 },
    ],
    layout(W, T) {
      // two old causeways cross the meadows; the river runs through gaps in them
      T.ridgeAlong(W, [[-5, 112], [80, 116], [150, 120]], 14.6, 1.8, 0.5, true);
      T.ridgeAlong(W, [[186, 122], [260, 118], [390, 112]], 14.6, 1.8, 0.5, true);
      T.ridgeAlong(W, [[-5, 306], [100, 304], [188, 300]], 14.0, 1.8, 0.5, true);
      T.ridgeAlong(W, [[220, 300], [300, 304], [390, 306]], 14.0, 1.8, 0.5, true);
      T.street(W, [[150, 200], [120, 196], [96, 190]], {});
      T.street(W, [[140, 190], [142, 150], [146, 128]], {});
      T.street(W, [[140, 210], [138, 250], [134, 272]], {});
      T.street(W, [[222, 205], [258, 205], [282, 210]], {});
      T.street(W, [[232, 190], [236, 156]], {});
      T.street(W, [[232, 220], [230, 260]], {});
      T.road(W, [[150, 176], [222, 176]], 2.6, 0.8); T.road(W, [[150, 236], [222, 236]], 2.6, 0.8);
      W.bridges.push({ x: 181, z: 176, rot: 0, len: 30, w: 3.2 }, { x: 191, z: 236, rot: 0, len: 30, w: 3.2 });
      T.road(W, [[96, 190], [40, 186], [-5, 180]], 2.2, 0.3); T.road(W, [[282, 210], [330, 214], [390, 222]], 2.2, 0.3);
      T.placeHouse(W, 140, 186, 0, { w: 8, d: 5, h: 4.4, kind: 'hall', value: 300, wall: 4, roof: 2, name: 'Guildhall' });
      T.placeHouse(W, 245, 222, 0, { w: 5, d: 10, h: 4.6, kind: 'church', value: 300, wall: 5, roof: 3, name: 'St Wenna\'s' });
      T.field(W, 96, 90, 28, 16, 0.2, 5, 25); T.field(W, 236, 78, 24, 18, -0.3, 0, 25);
      T.field(W, 80, 260, 20, 26, 0.05, 3); T.field(W, 290, 270, 22, 18, -0.1, 4); T.field(W, 300, 140, 20, 16, 0.2, 2);
      T.trees(W, 240, { x0: 0, z0: 0, x1: N, z1: N }, (x, z) => (Math.abs(x - 186) < 90 && Math.abs(z - 205) < 60));
    },
    storms: [
      { dur: 70, rain: 0.0012, surge: [1.9], peak: 0.5, name: 'Spring spate' },
      { dur: 80, rain: 0.0016, surge: [2.5], peak: 0.45, name: 'Wet August' },
      { dur: 90, rain: 0.0022, surge: [2.9], peak: 0.55, name: 'The Long Night' },
    ],
  },
  {
    id: 'saltings', name: 'Saltings', sub: 'A harbour town below the tide', seed: 41, tide: 8.0, backwater: 0,
    budget: 1700, grant: 800,
    blurb: 'Saltings sits behind a grassy sea dyke, lower than a spring tide. When storm and surge come together the sea wants in, and the rain has nowhere to go.',
    rivers: [{ pts: [[262, -12], [256, 80], [236, 160], [248, 240], [262, 300], [270, 396]], w: 8, depth: 2.4, wl0: 11.6, wl1: 7.6, plain: 1.0, ridge: 0.8, plainW: 120 }],
    outfall: [{ sea: true, z: 344 }],
    features: [
      { type: 'sea', z: 326, floor: 3.5, level: 8.0, wobble: 8 },
      { type: 'flat', x: 140, z: 262, rx: 62, rz: 40, level: 8.9, edge: 18, tilt: [0.002, 0.002] },
    ],
    square: { x: 140, z: 262, w: 22, d: 16 },
    layout(W, T) {
      // the sea dyke, grassed, with a gap for the river
      T.ridgeAlong(W, [[-5, 314], [80, 312], [160, 316], [236, 318]], 10.4, 1.6, 0.45, true);
      T.ridgeAlong(W, [[294, 318], [340, 314], [390, 312]], 10.4, 1.6, 0.45, true);
      T.street(W, [[140, 254], [140, 220], [146, 196]], {});
      T.street(W, [[129, 262], [96, 262], [70, 258]], {});
      T.street(W, [[151, 262], [186, 266], [210, 262]], {});
      T.street(W, [[140, 270], [140, 300]], { skip: 0.3 });
      T.road(W, [[146, 196], [160, 150], [180, 100], [190, 40], [194, -5]], 2.2, 0.3);
      T.placeHouse(W, 140, 249, 0, { w: 8, d: 5, h: 4.2, kind: 'hall', value: 300, wall: 6, roof: 3, name: 'Customs house' });
      T.placeHouse(W, 112, 248, 0, { w: 5, d: 9, h: 4.6, kind: 'church', value: 300, wall: 0, roof: 2, name: 'St Elmo\'s' });
      T.field(W, 60, 200, 26, 18, 0.1, 5); T.field(W, 100, 150, 24, 16, -0.15, 0); T.field(W, 320, 200, 26, 20, 0.1, 3);
      T.field(W, 330, 270, 24, 16, 0.0, 4); T.field(W, 60, 280, 20, 14, 0.0, 6);
      T.trees(W, 200, { x0: 0, z0: 0, x1: N, z1: 300 }, (x, z) => Math.hypot(x - 140, z - 262) < 60);
      W.bridges.push({ x: 238, z: 150, rot: 0.1, len: 26, w: 3 });
    },
    storms: [
      { dur: 70, rain: 0.0014, surge: [1.4], tide: 1.4, peak: 0.5, name: 'Spring tide' },
      { dur: 80, rain: 0.002, surge: [1.8], tide: 2.1, peak: 0.5, name: 'North-easterly' },
      { dur: 90, rain: 0.0024, surge: [2.3], tide: 2.5, peak: 0.55, name: 'The surge' },
    ],
  },
  {
    id: 'twinwater', name: 'Twinwater', sub: 'Where two rivers meet', seed: 57,
    budget: 1500, grant: 700,
    blurb: 'The Esk comes off the moor fast; the Lune comes slow and heavy. Twinwater stands where they meet, and their floods never arrive together. Almost never.',
    rivers: [
      { pts: [[-12, 70], [60, 100], [130, 140], [190, 182], [200, 250], [196, 320], [190, 396]], w: 8, depth: 2.4, wl0: 13.2, wl1: 8.0, plain: 1.0, ridge: 0.8, plainW: 90 },
      { pts: [[396, 50], [320, 80], [250, 130], [196, 182]], w: 7, depth: 2.2, wl0: 13.6, wl1: 10.6, plain: 1.0, ridge: 0.8, plainW: 90, stage0: 0 },
    ],
    outfall: [{ x: 190, z: 384, r: 24 }],
    square: { x: 252, z: 250, w: 20, d: 16 },
    features: [
      { type: 'flat', x: 252, z: 246, rx: 40, rz: 40, level: 10.6, edge: 16, tilt: [0, -0.01] },
      { type: 'basin', x: 110, z: 200, rx: 36, rz: 28, level: 11.4, edge: 12 },
      { type: 'basin', x: 300, z: 150, rx: 30, rz: 20, rot: -0.5, level: 12.0, edge: 12 },
    ],
    layout(W, T) {
      T.street(W, [[252, 240], [250, 210], [242, 196]], {});
      T.street(W, [[262, 250], [296, 252], [320, 260]], {});
      T.street(W, [[252, 258], [254, 290], [260, 310]], {});
      T.street(W, [[242, 250], [214, 252]], { sides: [1] });
      T.road(W, [[214, 252], [180, 256], [120, 262], [40, 270], [-5, 272]], 2.2, 0.3);
      W.bridges.push({ x: 198, z: 254, rot: 0, len: 26, w: 3 });
      T.placeHouse(W, 252, 236, 0, { w: 8, d: 5, h: 4.2, kind: 'hall', value: 300, wall: 4, roof: 0, name: 'Moot hall' });
      T.placeHouse(W, 270, 236, 0, { w: 5, d: 9, h: 4.6, kind: 'church', value: 300, wall: 5, roof: 3, name: 'St Ailred\'s' });
      T.field(W, 110, 200, 26, 18, 0, 5, 25); T.field(W, 300, 150, 22, 14, -0.5, 0, 25);
      T.field(W, 320, 320, 26, 20, 0.1, 3); T.field(W, 110, 320, 24, 22, -0.1, 4); T.field(W, 80, 60, 20, 14, 0.4, 2);
      T.trees(W, 240, { x0: 0, z0: 0, x1: N, z1: N }, (x, z) => Math.hypot(x - 255, z - 255) < 55);
    },
    storms: [
      { dur: 70, rain: 0.0014, surge: [2.2, 0.8], peak: 0.45, peaks: [0.4, 0.7], name: 'Moor rain' },
      { dur: 85, rain: 0.0018, surge: [1.8, 2.8], peaks: [0.65, 0.45], name: 'Lune in spate' },
      { dur: 95, rain: 0.0024, surge: [2.9, 3.0], peaks: [0.5, 0.55], name: 'Both at once' },
    ],
  },
  {
    id: 'hollow', name: 'Hollow Dam', sub: 'A reservoir above the town', seed: 73, backwater: 0.3, lake: { zMax: 140, level: 21.2 },
    budget: 2400, grant: 700,
    blurb: 'A Victorian earth dam holds the Hollow reservoir above Low Hollow. The small west sluice spills onto the farms; the big river sluice sends its water straight down past the town. Shut, the lake climbs to the crest and the dam goes. Wide open, the river tops its banks in the town. Lift the sluices a third at a time, and bank the town before the big storms.',
    rivers: [{ pts: [[200, -12], [196, 60], [190, 130], [196, 200], [190, 260], [184, 320], [180, 396]], w: 8, depth: 2.4, wl0: 21.0, wl1: 8.0, plain: 1.0, ridge: 0.6, plainW: 60, hill: 0.12, hill2: 4, q0: 26 }],
    outfall: [{ x: 180, z: 384, r: 24 }],
    square: { x: 222, z: 290, w: 20, d: 14 },
    features: [
      { type: 'basin', x: 196, z: 72, rx: 90, rz: 64, level: 14.5, edge: 20 },
      { type: 'flat', x: 228, z: 294, rx: 40, rz: 48, level: 10.7, edge: 14, tilt: [0, 0] },
    ],
    layout(W, T) {
      // the dam: grassed earth from hillside to hillside
      T.ridgeAlong(W, [[30, 152], [196, 146], [360, 154]], 25.2, 3.0, 0.5, true);
      W.dam = { pts: [[30, 152], [196, 146], [360, 154]], crest: 25.2 };
      // the water face of the dam is stone-pitched: the lake cannot gnaw it, only water pouring over the crest can
      for (let z = 110; z < 160; z++) for (let x = 20; x < 370; x++) {
        const zc = x < 196 ? 146 + (196 - x) * 6 / 166 : 146 + (x - 196) * 8 / 164;
        if (z < zc - 2.5 && z > zc - 16) W.armour[z * N + x] = Math.max(W.armour[z * N + x], 0.97);
      }
      T.street(W, [[222, 282], [226, 250], [232, 228]], {});
      T.street(W, [[232, 290], [262, 292], [290, 300]], {});
      T.street(W, [[222, 298], [220, 330]], {});
      T.road(W, [[212, 290], [198, 292]], 2.4, 0.6);
      W.bridges.push({ x: 186, z: 292, rot: 0, len: 24, w: 3 });
      T.road(W, [[174, 292], [120, 296], [50, 300], [-5, 302]], 2.2, 0.3);
      T.placeHouse(W, 222, 278, 0, { w: 7, d: 5, h: 4.0, kind: 'hall', value: 300, wall: 7, roof: 1, name: 'Chapel of ease' });
      T.placeHouse(W, 240, 300, Math.PI / 2, { w: 5, d: 8, h: 4.4, kind: 'church', value: 300, wall: 0, roof: 3, name: 'St Hild\'s' });
      T.field(W, 120, 250, 22, 18, 0.1, 0); T.field(W, 120, 340, 24, 16, 0, 3); T.field(W, 280, 350, 22, 14, 0.1, 5);
      T.field(W, 140, 200, 18, 14, -0.1, 4);
      T.trees(W, 320, { x0: 0, z0: 0, x1: N, z1: N }, (x, z) => Math.hypot(x - 225, z - 290) < 50 || (z < 140 && z > 5 && Math.abs(x - 196) < 85));
    },
    gates: [{ a: [171, 147.5], b: [176, 147.5], sill: 20.6, top: 25.8 }, { a: [190, 146], b: [201, 146], sill: 19.5, top: 25.8 }],
    storms: [
      { dur: 70, rain: 0.0014, surge: [1.6], peak: 0.5, name: 'Showers' },
      { dur: 80, rain: 0.0018, surge: [2.4], peak: 0.5, name: 'A wet month' },
      { dur: 90, rain: 0.0024, surge: [3.0], peak: 0.45, name: 'Cloudburst' },
      { dur: 100, rain: 0.0026, surge: [3.6], peak: 0.55, name: 'The hundred-year storm' },
    ],
  },
];
