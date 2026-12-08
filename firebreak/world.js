// Firebreak: the valley itself, built on the CPU for each level. Height, fuel, moisture, the creek, the
// road and the town, and every tree. The GPU gets copies; the CPU keeps the heights for picking, the
// bulldozer's slope checks and the town's geometry.

export const N = 512;              // simulation cells per side
export const CELL = 4;             // metres per cell
export const WORLD = N * CELL;     // 2048 m across
export const MAX_TREES = 420000;
export const MAX_HOUSES = 96;

// fuel types
export const F = { NONE: 0, GRASS: 1, SHRUB: 2, FOREST: 3, HOUSE: 4, RIPARIAN: 5, WATER: 6, ROAD: 7, ROCK: 8, GARDEN: 9 };
// per type: flammability, peak intensity, burn rate per step, 0
export const FUEL_PARAMS = [
  [0, 0, 0, 0],
  [1.45, 0.5, 0.03, 0],      // grass: catches fast, burns fast and low
  [1.0, 0.8, 0.014, 0],      // shrub
  [0.78, 1.0, 0.0065, 0],    // pine forest: slow to catch, crowns, burns long, throws embers
  [0.95, 0.95, 0.005, 0],    // house
  [0.42, 0.4, 0.022, 0],     // creekside green
  [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0],
  [0.85, 0.45, 0.024, 0],    // gardens, watered
];
export const BURNABLE = (t) => FUEL_PARAMS[t][0] > 0;

// ---- seeded noise
const imul = Math.imul;
export function hash2(x, y, s) {
  let h = (imul(x | 0, 374761393) + imul(y | 0, 668265263) + imul(s | 0, 1442695041)) | 0;
  h = imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
export function rng(seed) { let s = (seed * 2654435761) >>> 0 || 1; return () => ((s = (imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }
function vnoise(x, y, s) {
  const x0 = Math.floor(x), y0 = Math.floor(y);
  let tx = x - x0, ty = y - y0; tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
  const a = hash2(x0, y0, s), b = hash2(x0 + 1, y0, s), c = hash2(x0, y0 + 1, s), d = hash2(x0 + 1, y0 + 1, s);
  return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
}
function fbm(x, y, s, oct = 5, gain = 0.5) {
  let v = 0, a = 1, n = 0, f = 1;
  for (let o = 0; o < oct; o++) { v += vnoise(x * f, y * f, s + o * 31) * a; n += a; a *= gain; f *= 2.03; }
  return v / n;
}
function ridged(x, y, s, oct = 5) {
  let v = 0, a = 1, n = 0, f = 1;
  for (let o = 0; o < oct; o++) { const r = 1 - Math.abs(vnoise(x * f, y * f, s + o * 17) * 2 - 1); v += r * r * a; n += a; a *= 0.5; f *= 2.1; }
  return v / n;
}
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// distance from p to a polyline, and how far along it (0..1) the nearest point is
function polyDist(px, py, pts) {
  let best = 1e9, bestT = 0, acc = 0, total = 0;
  for (let i = 0; i < pts.length - 1; i++) total += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
    const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy, L = Math.sqrt(L2);
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L2));
    const d = Math.hypot(px - ax - dx * t, py - ay - dy * t);
    if (d < best) { best = d; bestT = (acc + t * L) / total; }
    acc += L;
  }
  return [best, bestT];
}
// a smooth curve through control points (Catmull-Rom), as a dense polyline
function spline(ctrl, per = 12) {
  const out = [];
  for (let i = 0; i < ctrl.length - 1; i++) {
    const p0 = ctrl[Math.max(0, i - 1)], p1 = ctrl[i], p2 = ctrl[i + 1], p3 = ctrl[Math.min(ctrl.length - 1, i + 2)];
    for (let k = 0; k < per; k++) {
      const t = k / per, t2 = t * t, t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(ctrl[ctrl.length - 1]);
  return out;
}

export function generate(L) {
  const NN = N * N, s = L.seed;
  const height = new Float32Array(NN), type = new Uint8Array(NN), moist = new Float32Array(NN);
  const valleys = L.valleys.map((v) => spline(v));
  const W = L.width;                      // valley half-width, map units
  const relief = L.relief;
  const floorAt = new Float32Array(NN), dCreek = new Float32Array(NN);

  // ---- height
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const u = (i + 0.5) / N, v = (j + 0.5) / N, k = j * N + i;
    // warped coordinates so the valley walls wander
    const wu = u + (fbm(u * 3, v * 3, s + 5, 4) - 0.5) * 0.05, wv = v + (fbm(u * 3 + 9, v * 3, s + 6, 4) - 0.5) * 0.05;
    let d = 1e9, t = 0;
    for (let q = 0; q < valleys.length; q++) { const [dd, tt] = polyDist(wu, wv, valleys[q]); if (dd < d) { d = dd; t = q === 0 ? tt : Math.max(tt * 0.6, 0.0); } }
    const [dc] = polyDist(u, v, valleys[0]);
    let dcAll = dc; for (let q = 1; q < valleys.length; q++) dcAll = Math.min(dcAll, polyDist(u, v, valleys[q])[0]);
    dCreek[k] = dcAll;
    const floor = 30 + (1 - t) * L.fall;            // the valley falls towards its mouth (t = 1)
    const x = d / W;
    const wall = Math.pow(sstep(0.15, 1.9, x), 1.15) * (0.75 + 0.5 * fbm(u * 2.2, v * 2.2, s + 11, 4));
    const ridge = ridged(u * 3.2, v * 3.2, s + 21, 5) * sstep(0.6, 1.8, x);
    const bumps = (fbm(u * 9, v * 9, s + 31, 5) - 0.5) * 26 * sstep(0.1, 0.8, x) + (fbm(u * 30, v * 30, s + 41, 3) - 0.5) * 5;
    let h = floor + relief * wall + relief * 0.42 * ridge + bumps;
    h -= 3.2 * Math.exp(-Math.pow(dcAll / 0.006, 2));    // the creek bed
    height[k] = h; floorAt[k] = floor;
  }
  // one gentle smoothing pass
  const tmp = new Float32Array(height);
  for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
    const k = j * N + i;
    height[k] = (tmp[k] * 4 + tmp[k - 1] + tmp[k + 1] + tmp[k - N] + tmp[k + N]) / 8;
  }

  const slopeAt = (i, j) => {
    const i0 = Math.max(0, i - 1), i1 = Math.min(N - 1, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(N - 1, j + 1);
    const gx = (height[j * N + i1] - height[j * N + i0]) / ((i1 - i0) * CELL), gz = (height[j1 * N + i] - height[j0 * N + i]) / ((j1 - j0) * CELL);
    return [Math.hypot(gx, gz), gx, gz];
  };

  // ---- fuel and moisture
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, u = (i + 0.5) / N, v = (j + 0.5) / N;
    const [sl, , gz] = slopeAt(i, j);
    const above = height[k] - floorAt[k];
    const n1 = fbm(u * 7, v * 7, s + 51, 5), n2 = fbm(u * 18, v * 18, s + 61, 4), n3 = fbm(u * 3, v * 3, s + 71, 3);
    let t;
    const dc = dCreek[k];
    if (dc < 0.0042) t = F.WATER;
    else if (dc < 0.011 + n2 * 0.008) t = F.RIPARIAN;
    else if (sl > 0.95 + n2 * 0.4 || above > relief * 1.12 + n1 * 30) t = n2 > 0.55 ? F.SHRUB : F.ROCK;
    else {
      // meadows on the valley floor, forest on the walls, shrub between; the level sets the balance
      const forestness = sstep(L.treeline[0], L.treeline[1], above + (n1 - 0.5) * 60) * 0.85 + (n3 - 0.5) * 0.7 + L.forest;
      if (forestness > 0.55) t = F.FOREST;
      else if (forestness > 0.36 + n2 * 0.12) t = F.SHRUB;
      else t = F.GRASS;
      if (t === F.GRASS && n2 > 0.74) t = F.SHRUB;
    }
    type[k] = t;
    // north-facing slopes (facing -z) hold their damp; the creek wets its banks
    const north = Math.max(0, -gz) * 0.6;
    moist[k] = Math.min(1, (0.12 + north * 0.4 + 0.45 * Math.exp(-dc / 0.008) + (n3 - 0.5) * 0.14) * (1 - L.drought));
    if (t === F.RIPARIAN) moist[k] = Math.max(moist[k], 0.42 * (1 - L.drought * 0.5));
  }

  // ---- the road: along the main valley, a little off the creek, out to the map edge past the town
  const road = [];
  const main = valleys[0];
  for (let q = 0; q < main.length; q++) {
    const p = main[q], pn = main[Math.min(main.length - 1, q + 1)], pp = main[Math.max(0, q - 1)];
    const dx = pn[0] - pp[0], dy = pn[1] - pp[1], l = Math.hypot(dx, dy) || 1;
    const off = L.roadSide * (0.026 + 0.008 * Math.sin(q * 0.4));
    road.push([p[0] - dy / l * off, p[1] + dx / l * off]);
  }
  const paint = (u, v, r, t, keepWater = true) => {
    const ci = Math.floor(u * N), cj = Math.floor(v * N), R = Math.ceil(r);
    for (let dj = -R; dj <= R; dj++) for (let di = -R; di <= R; di++) {
      const ii = ci + di, jj = cj + dj; if (ii < 0 || jj < 0 || ii >= N || jj >= N) continue;
      if (di * di + dj * dj > r * r) continue;
      const k = jj * N + ii;
      if (keepWater && type[k] === F.WATER) continue;
      type[k] = t;
    }
  };
  const strokeLine = (pts, r, t) => {
    for (let q = 0; q < pts.length - 1; q++) {
      const [ax, ay] = pts[q], [bx, by] = pts[q + 1], steps = Math.ceil(Math.hypot(bx - ax, by - ay) * N / 0.7);
      for (let k = 0; k <= steps; k++) paint(ax + (bx - ax) * k / steps, ay + (by - ay) * k / steps, r, t);
    }
  };
  if (L.road !== false) strokeLine(road, 1.3, F.ROAD);

  // ---- the town: streets on a little grid around its centre, houses along them with gardens
  const houses = [];
  const T = L.town;
  const ang = T.angle ?? 0, ca = Math.cos(ang), sa = Math.sin(ang);
  const toMap = (a, b) => [T.x + (a * ca - b * sa), T.y + (a * sa + b * ca)];
  const rows = T.rows, perRow = T.perRow, rowGap = 0.034, gap = 0.0175;
  // gardens first
  for (let r = 0; r < rows; r++) for (let c = 0; c < perRow; c++) {
    const a = (c - (perRow - 1) / 2) * gap, b = (r - (rows - 1) / 2) * rowGap;
    const [u, v] = toMap(a, b);
    paint(u, v, 6.5, F.GARDEN);
  }
  for (let r = 0; r < rows; r++) {
    const b = (r - (rows - 1) / 2) * rowGap;
    const a0 = -(perRow / 2 + 0.6) * gap, a1 = (perRow / 2 + 0.6) * gap;
    strokeLine([toMap(a0, b), toMap(a1, b)], 1.1, F.ROAD);
  }
  strokeLine([toMap(0, -(rows / 2) * rowGap), toMap(0, (rows / 2) * rowGap)], 1.1, F.ROAD);
  const rr = rng(s * 7 + 3);
  for (let r = 0; r < rows; r++) for (let c = 0; c < perRow; c++) {
    if (houses.length >= MAX_HOUSES) break;
    for (const side of [-1, 1]) {
      if (rr() < T.gaps) continue;
      const a = (c - (perRow - 1) / 2) * gap + (rr() - 0.5) * 0.004, b = (r - (rows - 1) / 2) * rowGap + side * 0.0105;
      const [u, v] = toMap(a, b);
      const i = Math.floor(u * N), j = Math.floor(v * N);
      if (i < 3 || j < 3 || i > N - 4 || j > N - 4) continue;
      if (type[j * N + i] === F.WATER || slopeAt(i, j)[0] > 0.45) continue;
      if (houses.some((h) => Math.abs(h.i - i) < 4 && Math.abs(h.j - j) < 4)) continue;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) type[(j + dj) * N + i + di] = F.HOUSE;
      houses.push({ i, j, x: (i + 0.5) * CELL, z: (j + 0.5) * CELL, y: height[j * N + i], rot: ang + (side > 0 ? Math.PI : 0) + (rr() - 0.5) * 0.12, v: rr() });
    }
  }
  for (const h of houses) for (let dj = -4; dj <= 4; dj++) for (let di = -4; di <= 4; di++) {
    const k = (h.j + dj) * N + h.i + di; if (k >= 0 && k < NN) moist[k] = Math.max(moist[k], 0.2);
  }

  // ---- airstrip, near the edge
  const A = L.airbase;
  strokeLine([[A[0] - 0.03 * Math.cos(A[2]), A[1] - 0.03 * Math.sin(A[2])], [A[0] + 0.03 * Math.cos(A[2]), A[1] + 0.03 * Math.sin(A[2])]], 2.2, F.ROAD);

  // ---- per-cell static data for the simulation: height, type, moisture, fuel load
  const stat = new Float32Array(NN * 4);
  for (let k = 0; k < NN; k++) {
    stat[k * 4] = height[k]; stat[k * 4 + 1] = type[k]; stat[k * 4 + 2] = moist[k]; stat[k * 4 + 3] = BURNABLE(type[k]) ? 1 : 0;
  }

  // ---- trees: dense pine on the walls, scattered oaks along the creek and in gardens, scrub in the shrub
  const trees = new Float32Array(MAX_TREES * 4);
  let nt = 0;
  const tr = rng(s * 13 + 1);
  const put = (i, j, species, scale) => {
    if (nt >= MAX_TREES) return;
    const x = (i + 0.08 + tr() * 0.84) * CELL, z = (j + 0.08 + tr() * 0.84) * CELL;
    const k = j * N + i;
    trees[nt * 4] = x; trees[nt * 4 + 1] = z; trees[nt * 4 + 2] = height[k] - 0.3; trees[nt * 4 + 3] = species * 4 + Math.min(3.9, scale);
    nt++;
  };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const t = type[j * N + i], r = tr();
    if (t === F.FOREST) {
      const n = 1 + (r < L.density ? 1 : 0) + (tr() < L.density * 0.3 ? 1 : 0);
      for (let q = 0; q < n; q++) put(i, j, 0, 0.7 + tr() * 0.75);
    } else if (t === F.SHRUB) {
      if (r < 0.55) put(i, j, 2, 0.6 + tr() * 0.7);
      if (tr() < 0.12) put(i, j, 0, 0.45 + tr() * 0.4);
    } else if (t === F.GRASS) {
      if (r < 0.012) put(i, j, 1, 0.6 + tr() * 0.6);
      else if (r < 0.03) put(i, j, 2, 0.4 + tr() * 0.4);
    } else if (t === F.RIPARIAN) {
      if (r < 0.3) put(i, j, 1, 0.7 + tr() * 0.7);
    } else if (t === F.GARDEN) {
      if (r < 0.035) put(i, j, 1, 0.5 + tr() * 0.5);
    }
  }

  // ---- vertex normals for the land
  const normals = new Float32Array(NN * 3);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const [, gx, gz] = slopeAt(i, j), l = Math.hypot(gx, 1, gz);
    normals.set([-gx / l, 1 / l, -gz / l], (j * N + i) * 3);
  }

  // the fires start on the town's side of the creek: find what the town's bank connects to, and move each
  // ignition to the nearest burnable cell on it
  // (a town can straddle the creek: label each bank a house stands on and keep the one with most houses)
  const lab = new Uint8Array(NN), perLab = [0];
  for (const h of houses) {
    const s = h.j * N + h.i;
    if (!lab[s]) {
      const id = perLab.length; perLab.push(0); if (id > 250) break;
      const q = [s]; lab[s] = id;
      while (q.length) {
        const k = q.pop(), i = k % N, j = (k - i) / N;
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const ii = i + di, jj = j + dj; if (ii < 4 || jj < 4 || ii >= N - 4 || jj >= N - 4) continue;
          const n = jj * N + ii; if (lab[n] || type[n] === F.WATER || type[n] === F.RIPARIAN) continue;
          lab[n] = id; q.push(n);
        }
      }
    }
    perLab[lab[s]]++;
  }
  let best = 0; for (let id = 1; id < perLab.length; id++) if (!best || perLab[id] > perLab[best]) best = id;
  const comp = new Uint8Array(NN); if (best) for (let k = 0; k < NN; k++) comp[k] = lab[k] === best ? 1 : 0;
  const ignitions = L.ignitions.map((g) => {
    const ci = Math.floor(g.x * N), cj = Math.floor(g.y * N);
    for (let r = 0; r < 160; r++) for (let a = 0; a < Math.max(1, r * 6); a++) {
      const th = a / Math.max(1, r * 6) * Math.PI * 2, i = Math.round(ci + Math.cos(th) * r), j = Math.round(cj + Math.sin(th) * r);
      if (i < 2 || j < 2 || i >= N - 2 || j >= N - 2) continue;
      const k = j * N + i, t = type[k];
      if (comp[k] && (t === F.GRASS || t === F.SHRUB || t === F.FOREST)) return { ...g, x: (i + 0.5) / N, y: (j + 0.5) / N };
    }
    return g;
  });

  const cells = (u, v) => [Math.floor(u * N), Math.floor(v * N)];
  return { L, height, type, moist, stat, trees, treeCount: nt, houses, normals, road, valleys, cells, airbase: A, ignitions };
}

// height at a world position, bilinear
export function heightAt(world, x, z) {
  const fx = Math.min(N - 1.001, Math.max(0, x / CELL - 0.5)), fz = Math.min(N - 1.001, Math.max(0, z / CELL - 0.5));
  const i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j, h = world.height;
  const a = h[j * N + i], b = h[j * N + i + 1], c = h[(j + 1) * N + i], d = h[(j + 1) * N + i + 1];
  return a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz;
}
// steepest slope at a world position (rise over run)
export function slopeAtWorld(world, x, z) {
  const e = CELL * 1.5;
  const gx = (heightAt(world, x + e, z) - heightAt(world, x - e, z)) / (2 * e), gz = (heightAt(world, x, z + e) - heightAt(world, x, z - e)) / (2 * e);
  return Math.hypot(gx, gz);
}
export function typeAtWorld(world, x, z) {
  const i = Math.min(N - 1, Math.max(0, Math.floor(x / CELL))), j = Math.min(N - 1, Math.max(0, Math.floor(z / CELL)));
  return world.type[j * N + i];
}
