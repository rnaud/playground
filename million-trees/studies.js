// Texture bakes ported from gokayfem/glsl-studies (MIT): birch bark, pine bark plates, map lichen, sphagnum moss,
// rose-petal and sunflower-floret flower heads, and a milkweed-style seed tuft. Each returns a 512x512 RGBA8
// image (sRGB colour, straight alpha). Patterns are made tileable by wrapping lattice ids.

const S = 512;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
const mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const fract = (x) => x - Math.floor(x);
const mod = (a, n) => ((a % n) + n) % n;
const TAU = Math.PI * 2;

// glsl-studies hash (plants/wear): fract-based 2D hash.
function hash(x, y) {
  let qx = fract(x * 0.1031), qy = fract(y * 0.103), qz = fract(x * 0.0973);
  const d = qx * (qy + 33.33) + qy * (qz + 33.33) + qz * (qx + 33.33);
  qx += d; qy += d; qz += d;
  return fract((qx + qy) * qz);
}
// Tileable value noise with periods px, py (in lattice cells).
function noise(x, y, px, py) {
  const ix = Math.floor(x), iy = Math.floor(y);
  let fx = x - ix, fy = y - iy;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const h = (a, b) => hash(mod(ix + a, px), mod(iy + b, py));
  return mix(mix(h(0, 0), h(1, 0), fx), mix(h(0, 1), h(1, 1), fx), fy);
}
// plants-style fbm, with octave ratios rounded to 2 and 4 so it tiles. x,y in [0,1) scaled by integer freqs.
function fbm(u, v, fx, fy) {
  return 0.56 * noise(u * fx, v * fy, fx, fy) + 0.28 * noise(u * fx * 2 + 11, v * fy * 2 + 11, fx * 2, fy * 2)
    + 0.16 * noise(u * fx * 4 - 5, v * fy * 4 - 5, fx * 4, fy * 4);
}
const cover = (d, aa = 0.02) => 1 - smooth(-aa, aa, d);

function bake(fn) {
  const out = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const c = fn((x + 0.5) / S, (y + 0.5) / S);
      const o = (y * S + x) * 4;
      out[o] = clamp(c[0]) * 255; out[o + 1] = clamp(c[1]) * 255; out[o + 2] = clamp(c[2]) * 255;
      out[o + 3] = (c[3] === undefined ? 1 : clamp(c[3])) * 255;
    }
  return out;
}

// Voronoi with border distance, wrapped to (px, py) cells.
function fracture(gx, gy, px, py, jit = 0.71) {
  const ix = Math.floor(gx), iy = Math.floor(gy);
  let a = 1e9, b = 1e9, lx = 0, ly = 0, cx = 0, cy = 0;
  for (let j = -1; j <= 1; j++)
    for (let i = -1; i <= 1; i++) {
      const idx = ix + i, idy = iy + j;
      const wx = mod(idx, px), wy = mod(idy, py);
      const vx = gx - idx - 0.5 - jit * (hash(wx, wy) - 0.5);
      const vy = gy - idy - 0.5 - jit * (hash(wx + 7, wy + 7) - 0.5);
      const d = vx * vx + vy * vy;
      if (d < a) { b = a; a = d; lx = vx; ly = vy; cx = wx; cy = wy; } else if (d < b) b = d;
    }
  return { gap: Math.sqrt(b) - Math.sqrt(a), lx, ly, id: [cx, cy] };
}

// ---------------------------------------------------------------- bark
export function birchBark() {
  const pores = (u, v) => {
    let marks = 0;
    for (let band = 0; band < 2; band++) {
      const cols = 3 + 2 * band, rows = 14 + 17 * band;
      let gy = v * rows + 0.27 * Math.sin(TAU * (u + v)) + 0.1 * noise(u * 4, v * 4, 4, 4);
      const row = Math.floor(gy);
      let gx = u * cols + hash(mod(row, rows), band) * 12;
      const idx = mod(Math.floor(gx), cols), idy = mod(row, rows);
      const vx = fract(gx) - 0.5, vy = fract(gy) - 0.5;
      const k = hash(idx + 13 + band * 31, idy + 13);
      const len = 0.04 + 0.39 * k * k;
      const h = (0.018 + 0.106 * k) * (1 - Math.pow(clamp(Math.abs(vx) / len), 1.5));
      const d = Math.max(Math.abs(vx) - len, Math.abs(vy + 0.18 * (hash(idx + 7, idy + 7) - 0.5) + 0.023 * Math.sin(vx * 18)) - h);
      marks = Math.max(marks, cover(d, 0.012) * smooth(0.24, 0.72, k));
    }
    return marks;
  };
  return bake((u, v) => {
    const cloud = fbm(u, v, 4, 6), fibre = fbm(u, v, 16, 104);
    let c = mix3([0.71, 0.66, 0.55], [0.95, 0.94, 0.88], clamp(0.32 + cloud * 0.7)).map((x) => x * (0.92 + 0.1 * fibre));
    const marks = pores(u, v) * (0.35 + 0.65 * smooth(0.21, 0.69, fbm(u, v, 32, 12)));
    c = mix3(c, [0.19 * (0.7 + 0.7 * fibre), 0.165 * (0.7 + 0.7 * fibre), 0.134 * (0.7 + 0.7 * fibre)], marks * (0.73 + 0.25 * fibre));
    // One healed branch-scar "eye" per tile (wrapped distance).
    const dx = mod(u - 0.3 + 0.5, 1) - 0.5, dy = mod(v - 0.62 + 0.5, 1) - 0.5;
    const sx = (Math.cos(0.19) * dx + Math.sin(0.19) * dy) / 0.12, sy = (-Math.sin(0.19) * dx + Math.cos(0.19) * dy) / 0.05;
    const ring = Math.hypot(sx, sy) + 0.13 * fbm(u, v, 32, 32);
    c = mix3(c, [0.33, 0.25, 0.19], Math.exp(-1.6 * ring * ring) * (0.66 + 0.25 * Math.cos(18 * ring + 2.9 * fbm(u, v, 22, 22))));
    const k = 1 - 0.46 * Math.exp(-6 * Math.abs(sy + 0.2 * Math.sin(sx * 2))) * Math.exp(-1.8 * sx * sx);
    return c.map((x) => x * k);
  });
}

export function pineBark() {
  const PX = 6, PY = 3;
  return bake((u, v) => {
    let gx = u * PX + 0.35 * Math.sin(TAU * v * 2) + 0.78 * (fbm(u, v, 5, 3) - 0.5);
    let gy = v * PY + 0.6 * (fbm(u, v, 6, 6) - 0.5);
    const block = fracture(gx, gy, PX, PY);
    const wu = u + 0.07 * Math.sin(TAU * v * 5 + block.id[0]) / PX;
    const fibre = fbm(wu, v, 32, 7), grain = fbm(u, v, 112, 112);
    const flake = fracture(gx * 2 + 0.3 * fibre + block.id[0] * 0.3, gy * 3 + block.id[1] * 0.3, PX * 2, PY * 3);
    const edge = block.gap - 0.039 - 0.051 * (fibre - 0.5);
    const depth = smooth(-0.028, 0.15, edge);
    const stepH = smooth(0.002, 0.12, flake.gap + 0.025 * (fibre - 0.5));
    const age = hash(block.id[0] + 22, block.id[1] + 22), scaleAge = hash(flake.id[0] + 2, flake.id[1] + 2);
    const old = mix3([0.4, 0.235, 0.155], [0.7, 0.434, 0.246], age);
    const exposed = mix3([0.64, 0.285, 0.135], [0.81, 0.51, 0.28], scaleAge);
    let face = mix3(old, exposed, (0.24 + 0.46 * scaleAge) * stepH);
    const stria = fbm(wu + block.id[0] * 0.13, v, 112, 17);
    const m = 0.62 + 0.29 * fibre + 0.27 * grain + 0.18 * stria - 0.23 * smooth(0.61, 0.77, stria) * smooth(0.12, 0.32, edge);
    face = face.map((x) => x * m);
    const crev = mix3([0.079, 0.057, 0.05], [0.3, 0.168, 0.103], clamp(fibre * grain * 1.6));
    face = mix3(crev, face, smooth(-0.013, 0.075, edge));
    face = mix3(face, [0.57 * (0.7 + 0.36 * stria), 0.401 * (0.7 + 0.36 * stria), 0.275 * (0.7 + 0.36 * stria)], 0.26 * smooth(0.38, 0.76, fbm(u, v, 36, 9) + 0.0 * fibre) * depth);
    const rim = Math.exp(-34 * Math.abs(flake.gap - 0.09)) * depth * stepH;
    // Sit the result in the darker range of our other barks: the plates read as warm brown under the canopy.
    return [face[0] + 0.097 * rim, face[1] + 0.067 * rim, face[2] + 0.037 * rim].map((x) => x * 0.72);
  });
}

// ---------------------------------------------------------------- rocks: grey stone with map-lichen colonies
export function lichenRock() {
  return bake((u, v) => {
    const grain = fbm(u, v, 24, 24), quartz = fbm(u, v, 64, 64), rough = fbm(u, v, 40, 40);
    let rock = [0.36, 0.355, 0.34].map((x) => x * (0.72 + 0.4 * grain + 0.14 * (quartz - 0.5)));
    // Colony field: blobs from low-frequency noise, frayed at two finer scales.
    const d = 0.08 - (fbm(u, v, 3, 3) - 0.5) - 0.36 * (fbm(u, v, 5, 5) - 0.51) * 0.5 - 0.051 * (fbm(u, v, 24, 24) - 0.5);
    const cell = fracture(u * 22 + 1.34 * fbm(u, v, 4, 4), v * 22 + 1.34 * fbm(u + 0.3, v, 4, 4), 22, 22, 0.76);
    const seed = hash(cell.id[0], cell.id[1]);
    const taper = smooth(-0.12, 0.025, -d);
    const gap = cell.gap - (0.034 + 0.095 * taper + 0.072 * seed + 0.074 * (rough - 0.5));
    const inside = d < 0 ? 1 : 0;
    const thallus = inside * smooth(-0.018, 0.038, gap);
    const fruit = smooth(0.71, 0.8, seed) * smooth(0.13, 0.3, cell.gap) * smooth(0.032, 0.16, -d);
    let plate = mix3([0.54, 0.576, 0.299], [0.8, 0.795, 0.414], clamp(0.22 + 0.37 * fbm(u, v, 5, 5) + 0.26 * seed));
    plate = mix3(plate, [0.113, 0.116, 0.092], fruit);
    const basal = mix3([0.093, 0.096, 0.081], [0.222, 0.233, 0.176], rough);
    const perim = cover(d - 0.005 - 0.008 * quartz + 0.008 * (rough - 0.5), 0.01);
    rock = mix3(rock, basal, perim * (0.76 + 0.24 * smooth(0, 0.026, -d)));
    return mix3(rock, plate, thallus);
  });
}

// Sphagnum star carpet: 5-6 armed capitula on a jittered grid, lime tips, dark peat between.
export function sphagnum() {
  const N = 14;
  return bake((u, v) => {
    const gx = u * N, gy = v * N;
    let best = -1, bestT = 0, bestVar = 0;
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++) {
        const idx = Math.floor(gx) + i, idy = Math.floor(gy) + j;
        const wx = mod(idx, N), wy = mod(idy, N);
        const r1 = hash(wx, wy), r2 = hash(wx + 5, wy + 9), r3 = hash(wx + 11, wy + 3);
        const cx = idx + 0.18 + 0.64 * r1, cy = idy + 0.18 + 0.64 * r2;
        const sc = (1.06 + 0.44 * r3) / (0.094 * N) * 0.094 * N * 0.62;
        const dx = gx - cx, dy = gy - cy;
        const rad = Math.hypot(dx, dy) / sc;
        const ang = Math.atan2(dy, dx) + r3 * TAU;
        const arms = r1 > 0.42 ? 5 : 6, sector = TAU / arms;
        let best1 = 0, tt = 0;
        for (const [rot, L, wb, wt] of [[0, 0.76, 0.165, 0.78], [0.5, 0.44, 0.135, 0.72]]) {
          const a1 = mod(ang + (0.5 + rot) * sector, sector) - 0.5 * sector;
          const qx = Math.cos(a1) * rad, qy = Math.sin(a1) * rad;
          const t = clamp(qx / L);
          const w = wb * (1 - wt * t) * (0.55 + 0.45 * Math.sin(t * 2.8 + 0.35));
          const dOut = Math.hypot(qx - t * L, qy) - w;
          const m = cover(dOut, 0.03);
          if (m > best1) { best1 = m; tt = t; }
        }
        const bud = cover(rad - 0.19, 0.03);
        if (bud > best1) { best1 = bud; tt = 0.05; }
        const score = best1 * (1.2 - 0.3 * tt) + r2 * 0.01;
        if (best1 > 0.4 && score > best) { best = score; bestT = tt; bestVar = r3; }
      }
    const micro = noise(u * 78, v * 78, 78, 78);
    if (best < 0) return mix3([0.032, 0.024, 0.016], [0.092, 0.065, 0.04], micro);
    let c = mix3([0.048, 0.125, 0.028], [0.135, 0.355, 0.062], smooth(0.08, 0.58, bestT));
    c = mix3(c, [0.395, 0.575, 0.115], smooth(0.55, 0.98, bestT));
    c = mix3(c, [0.115, 0.315, 0.105], bestVar * 0.22 * (1 - bestT * 0.5));
    return c.map((x) => x * (0.88 + 0.24 * micro) * 1.25);
  });
}

// ---------------------------------------------------------------- flower heads (face-on, alpha)
// Vogel-spiral disc florets (sunflower study) around a centre, returns colour or null outside.
function florets(x, y, R, N, young, old) {
  const g2 = x * x + y * y;
  if (g2 > R * R * 1.05) return null;
  const expected = (g2 * N) / (R * R);
  let closest = 1e9, lx = 0, ly = 0, best = 0;
  const ex = R * Math.sqrt(1 / N) * 1.2, ey = ex * 0.81;
  for (let j = -12; j <= 12; j++) {
    const i = Math.floor(expected) + j;
    if (i < 0 || i >= N) continue;
    const th = i * 2.39996323, rx = Math.cos(th), ry = Math.sin(th);
    const r = R * Math.sqrt((i + 0.5) / N);
    const vx = x - r * rx, vy = y - r * ry;
    const e1 = (vx * rx + vy * ry) / ex, e2 = (-vx * ry + vy * rx) / ey;
    const d = e1 * e1 + e2 * e2;
    if (d < closest) { closest = d; lx = e1; ly = e2; best = i; }
  }
  const seed = hash(best, 3);
  const shell = Math.sqrt(Math.max(0, 1 - Math.min(closest, 1)));
  const ring = Math.exp(-8 * Math.abs(Math.hypot(lx, ly) - 0.64 - 0.13 * Math.cos(5 * Math.atan2(ly, lx) + best))) * (0.58 + 0.3 * seed) + 0.2 * shell;
  let c = mix3(old, young, clamp(ring));
  const glint = Math.exp(-19 * ((lx - 0.12) ** 2 + (ly - 0.12) ** 2));
  c = [c[0] + 0.27 * glint, c[1] + 0.19 * glint, c[2] + 0.045 * glint];
  const maturity = smooth(0.18, 0.6, Math.sqrt(g2) / R);
  return c.map((v) => v * (0.55 + 0.45 * shell) * mix(0.8, 1.0, maturity));
}

// Radial ray petals (ligules) with curl ribs and a bright edge, as in the sunflower study.
function ligules(x, y, r0, r1, count, base, tip, widthK) {
  const r = Math.hypot(x, y), a = Math.atan2(y, x);
  const t = clamp((r - r0) / (r1 - r0));
  if (r < r0 * 0.9 || r > r1) return null;
  const idx = Math.round((a * count) / TAU);
  let out = null;
  for (let k = -1; k <= 1; k++) {
    const id = idx + k;
    const seed = hash(mod(id, count), 17);
    const ca = (id * TAU) / count + (seed - 0.5) * 0.08;
    const da = Math.atan2(Math.sin(a - ca), Math.cos(a - ca)) * r;
    const len = (r1 - r0) * (0.82 + 0.18 * seed);
    const tt = clamp((r - r0) / len);
    const w = widthK * Math.pow(Math.sin(Math.PI * Math.max(tt, 0.02)), 0.61) * (1 + 0.15 * Math.sin(tt * 3));
    const vv = da / Math.max(w, 1e-4);
    if (Math.abs(vv) < 1 && r < r0 + len) {
      const curl = 0.47 + 0.36 * Math.cos(2.9 * vv + 0.8 * seed) + 0.15 * Math.sin(6 * tt + id);
      let c = mix3(base, tip, clamp(0.32 + 0.5 * tt + 0.23 * curl));
      const ribs = (0.8 + 0.18 * curl + 0.032 * Math.cos(21 * vv + tt * 2)) * (0.67 + 0.33 * smooth(0.0, 0.25, tt));
      c = c.map((x2) => x2 * ribs);
      const e = Math.exp(-29 * Math.abs(Math.abs(vv) - 0.89));
      c = [c[0] + 0.06 * e, c[1] + 0.044 * e, c[2] + 0.014 * e];
      out = { c, a: clamp((1 - Math.abs(vv)) * 6) };
    }
  }
  return out;
}

// Broad petals from the rose-petal study: a distorted ellipse with a wavy margin, fan veins, bright rolled rim.
function petals(x, y, n, size, pigA, pigB, blotch) {
  let col = null, alpha = 0;
  for (let i = 0; i < n; i++) {
    const a = (i * TAU) / n + 0.32 * Math.sin(1.65 * i);
    const c = Math.cos(-a), s = Math.sin(-a);
    const qx = (c * x - s * y) / size, qy = (s * x + c * y) / size;
    const X = qy + 0.12 * qx * qx * 0.6, Y = qx + 0.1 * Math.sin(3.8 * X + i) + 0.11 * X * X;
    const breadth = 0.68 + 0.17 * clamp(Y, -0.4, 1) + 0.06 * Math.cos(3 * i);
    const ex = X / breadth, ey = (Y - 0.4) / (0.57 + 0.035 * Math.sin(2 * i));
    const ang = Math.atan2(ey, ex);
    const contour = Math.hypot(ex, ey) - 1 + 0.059 * Math.cos(3 * ang + i) + 0.025 * Math.sin(5 * ang + 1.7 * i);
    const m = cover(contour, 0.04);
    if (m <= 0.01) continue;
    const lobe = 0.45 + 0.46 * clamp(0.62 * ey + 0.43);
    const veins = fbm(fract((39 * ex) / (0.92 + 0.22 * clamp(ey, -1, 1)) / 64), fract(5 * ey / 64 + i * 0.1), 64, 64);
    let p = mix3(pigA, pigB, clamp(0.13 + 0.43 * lobe + 0.17 * veins + 0.13 * 0.6 + 0.1 * hash(i, 1)));
    const under = Math.exp(-11 * Math.abs(contour + 0.25)) * smooth(-0.12, 0.84, ey);
    p = p.map((v) => v * (0.78 + 0.26 * lobe - 0.28 * under));
    const rim = Math.exp(-13 * Math.abs(contour + 0.06)) * smooth(-0.12, 0.84, ey);
    p = [p[0] + 0.19 * rim, p[1] + 0.12 * rim, p[2] + 0.095 * rim];
    if (blotch) p = mix3(p, [0.05, 0.03, 0.04], smooth(-0.55, -0.85, ey) * 0.85);
    // Later petals lie on top; a soft contact shadow darkens the one underneath.
    if (col) col = col.map((v, k) => mix(v * (1 - 0.35 * m), p[k], m)); else col = p;
    alpha = Math.max(alpha, m);
  }
  return col ? { c: col, a: alpha } : null;
}

function flower(build) {
  return bake((u, v) => {
    const x = (u - 0.5) * 2, y = (v - 0.5) * 2;
    return build(x, y) || [0.1, 0.18, 0.05, 0];
  });
}

export function daisy() {
  return flower((x, y) => {
    const disc = florets(x, y, 0.24, 160, [0.95, 0.78, 0.18], [0.7, 0.42, 0.06]);
    if (disc) return [...disc, 1];
    const l = ligules(x, y, 0.22, 0.95, 26, [0.8, 0.8, 0.76], [1, 1, 0.98], 0.11);
    if (l) return [...l.c, l.a];
    return null;
  });
}

export function poppy() {
  return flower((x, y) => {
    const r = Math.hypot(x, y);
    if (r < 0.17) {
      // Dark boss ringed by stamens (tiny Vogel disc).
      const st = florets(x, y, 0.17, 60, [0.12, 0.1, 0.14], [0.04, 0.035, 0.05]);
      const boss = cover(r - 0.08, 0.02);
      return [...mix3(st || [0.05, 0.04, 0.05], [0.1, 0.12, 0.06], boss), 1];
    }
    const p = petals(x, y, 4, 0.62, [0.55, 0.03, 0.02], [0.98, 0.25, 0.1], true);
    if (p) return [...p.c, p.a];
    return null;
  });
}

export function buttercup() {
  return flower((x, y) => {
    const disc = florets(x, y, 0.16, 50, [0.95, 0.85, 0.3], [0.55, 0.45, 0.08]);
    if (disc) return [...disc, 1];
    const p = petals(x, y, 5, 0.5, [0.8, 0.55, 0.02], [1.0, 0.86, 0.15], false);
    if (p) return [...p.c, p.a];
    return null;
  });
}

// Seed tuft: filaments fanning from a crown (milkweed study), soft sub-pixel alpha, a small dark seed.
export function seedFluff() {
  const fil = [];
  for (let i = 0; i < 70; i++) {
    const frac = (i + 0.5) / 70, az = i * 2.39996323;
    const len = mix(0.55, 0.92, 0.35 + 0.65 * Math.sin(frac * Math.PI)) * (0.86 + 0.28 * hash(i, 4));
    fil.push([Math.cos(az), Math.sin(az), len]);
  }
  return bake((u, v) => {
    const x = (u - 0.5) * 2, y = (v - 0.5) * 2;
    const r = Math.hypot(x, y);
    const seed = cover(Math.hypot(x / 0.06, (y - 0.0) / 0.1) - 1, 0.15);
    let a = 0;
    if (r > 0.02) {
      for (const [dx, dy, len] of fil) {
        const along = x * dx + y * dy;
        if (along < 0 || along > len) continue;
        const across = Math.abs(-x * dy + y * dx);
        const s = along / len;
        const w = 0.012 * mix(1, 0.15, Math.pow(s, 0.62)) + 0.004;
        a = Math.max(a, Math.pow(clamp(1 - across / w), 0.78) * mix(0.35, 1, smooth(0, 0.26, s)) * (1 - smooth(0.85, 1, s)));
      }
    }
    const c = mix3([0.97, 0.94, 0.88], [0.1, 0.05, 0.025], seed);
    return [...c, Math.max(a * 0.9, seed)];
  });
}
