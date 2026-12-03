// Planetfall: the planet Calyx as a pure function. Shared by the page and by its workers.
//
// Everything here runs in float64 on the CPU: the height of the ground in any direction from the
// planet's centre, and the colour of that ground. Chunks are sampled from it in workers, the camera
// collides against it on the main thread, and nothing in it depends on three.js.

export const R = 1_000_000;            // sea-level radius, metres
export const ATMO_H = 80_000;          // top of the atmosphere above sea level
export const CLOUD_BASE = 1500, CLOUD_TOP = 5400;
export const RING_IN = 1.75 * R, RING_OUT = 2.7 * R;
export const TEX = 128;                // normal-map texels along a chunk edge (plus one)
export const GRID = 64;                // height samples along a chunk edge (plus one)
export const MAX_LEVEL = 17;           // 1571 km / 2^17 = 12 m chunks, 19 cm between height samples
export const FACE_ANGLE = Math.PI / 4;
export const FACE_ARC = Math.PI / 2 * R;   // length of a face edge on the ground

// cube faces as [U, V, N] with U x V = N, so grids wind outwards
export const FACES = [
  [[0, 0, -1], [0, 1, 0], [1, 0, 0]],
  [[0, 0, 1], [0, 1, 0], [-1, 0, 0]],
  [[1, 0, 0], [0, 0, -1], [0, 1, 0]],
  [[1, 0, 0], [0, 0, 1], [0, -1, 0]],
  [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  [[-1, 0, 0], [0, 1, 0], [0, 0, -1]],
];

// ---------------------------------------------------------------- noise
const perm = new Uint8Array(512);
{
  let s = 0x9e3779b9 >>> 0;
  const rnd = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) { const j = (rnd() * (i + 1)) | 0, t = p[i]; p[i] = p[j]; p[j] = t; }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
}
const GX = new Float64Array([1, -1, 1, -1, 1, -1, 1, -1, 0, 0, 0, 0, 1, -1, 0, 0]);
const GY = new Float64Array([1, 1, -1, -1, 0, 0, 0, 0, 1, -1, 1, -1, 1, 1, -1, -1]);
const GZ = new Float64Array([0, 0, 0, 0, 1, 1, -1, -1, 1, 1, -1, -1, 0, 0, 1, -1]);

// gradient noise, roughly -1..1
export function noise(x, y, z) {
  const fx0 = Math.floor(x), fy0 = Math.floor(y), fz0 = Math.floor(z);
  const X = fx0 & 255, Y = fy0 & 255, Z = fz0 & 255;
  x -= fx0; y -= fy0; z -= fz0;
  const u = x * x * x * (x * (x * 6 - 15) + 10), v = y * y * y * (y * (y * 6 - 15) + 10), w = z * z * z * (z * (z * 6 - 15) + 10);
  const A = perm[X] + Y, B = perm[X + 1] + Y;
  const AA = perm[A] + Z, AB = perm[A + 1] + Z, BA = perm[B] + Z, BB = perm[B + 1] + Z;
  const x1 = x - 1, y1 = y - 1, z1 = z - 1;
  let g = perm[AA] & 15; const a = GX[g] * x + GY[g] * y + GZ[g] * z;
  g = perm[BA] & 15; const b = GX[g] * x1 + GY[g] * y + GZ[g] * z;
  g = perm[AB] & 15; const c = GX[g] * x + GY[g] * y1 + GZ[g] * z;
  g = perm[BB] & 15; const d = GX[g] * x1 + GY[g] * y1 + GZ[g] * z;
  g = perm[AA + 1] & 15; const e = GX[g] * x + GY[g] * y + GZ[g] * z1;
  g = perm[BA + 1] & 15; const f = GX[g] * x1 + GY[g] * y + GZ[g] * z1;
  g = perm[AB + 1] & 15; const gg = GX[g] * x + GY[g] * y1 + GZ[g] * z1;
  g = perm[BB + 1] & 15; const h = GX[g] * x1 + GY[g] * y1 + GZ[g] * z1;
  const ab = a + u * (b - a), cd = c + u * (d - c), ef = e + u * (f - e), gh = gg + u * (h - gg);
  const abcd = ab + v * (cd - ab), efgh = ef + v * (gh - ef);
  return abcd + w * (efgh - abcd);
}

// the same noise with its analytic gradient left in ND
export const ND = new Float64Array(3);
export function noised(x, y, z) {
  const fx0 = Math.floor(x), fy0 = Math.floor(y), fz0 = Math.floor(z);
  const X = fx0 & 255, Y = fy0 & 255, Z = fz0 & 255;
  x -= fx0; y -= fy0; z -= fz0;
  const u = x * x * x * (x * (x * 6 - 15) + 10), v = y * y * y * (y * (y * 6 - 15) + 10), w = z * z * z * (z * (z * 6 - 15) + 10);
  const du = 30 * x * x * (x * (x - 2) + 1), dv = 30 * y * y * (y * (y - 2) + 1), dw = 30 * z * z * (z * (z - 2) + 1);
  const A = perm[X] + Y, B = perm[X + 1] + Y;
  const AA = perm[A] + Z, AB = perm[A + 1] + Z, BA = perm[B] + Z, BB = perm[B + 1] + Z;
  const x1 = x - 1, y1 = y - 1, z1 = z - 1;
  const g0 = perm[AA] & 15, g1 = perm[BA] & 15, g2 = perm[AB] & 15, g3 = perm[BB] & 15;
  const g4 = perm[AA + 1] & 15, g5 = perm[BA + 1] & 15, g6 = perm[AB + 1] & 15, g7 = perm[BB + 1] & 15;
  const a = GX[g0] * x + GY[g0] * y + GZ[g0] * z, b = GX[g1] * x1 + GY[g1] * y + GZ[g1] * z;
  const c = GX[g2] * x + GY[g2] * y1 + GZ[g2] * z, d = GX[g3] * x1 + GY[g3] * y1 + GZ[g3] * z;
  const e = GX[g4] * x + GY[g4] * y + GZ[g4] * z1, f = GX[g5] * x1 + GY[g5] * y + GZ[g5] * z1;
  const g = GX[g6] * x + GY[g6] * y1 + GZ[g6] * z1, h = GX[g7] * x1 + GY[g7] * y1 + GZ[g7] * z1;
  const k1 = b - a, k2 = c - a, k3 = e - a, k4 = a - b - c + d, k5 = a - c - e + g, k6 = a - b - e + f, k7 = -a + b + c - d + e - f - g + h;
  const uv = u * v, vw = v * w, wu = w * u, uvw = uv * w;
  const w000 = 1 - u - v - w + uv + vw + wu - uvw, w100 = u - uv - wu + uvw, w010 = v - uv - vw + uvw, w110 = uv - uvw;
  const w001 = w - vw - wu + uvw, w101 = wu - uvw, w011 = vw - uvw, w111 = uvw;
  ND[0] = GX[g0] * w000 + GX[g1] * w100 + GX[g2] * w010 + GX[g3] * w110 + GX[g4] * w001 + GX[g5] * w101 + GX[g6] * w011 + GX[g7] * w111 + du * (k1 + k4 * v + k6 * w + k7 * vw);
  ND[1] = GY[g0] * w000 + GY[g1] * w100 + GY[g2] * w010 + GY[g3] * w110 + GY[g4] * w001 + GY[g5] * w101 + GY[g6] * w011 + GY[g7] * w111 + dv * (k2 + k4 * u + k5 * w + k7 * wu);
  ND[2] = GZ[g0] * w000 + GZ[g1] * w100 + GZ[g2] * w010 + GZ[g3] * w110 + GZ[g4] * w001 + GZ[g5] * w101 + GZ[g6] * w011 + GZ[g7] * w111 + dw * (k3 + k5 * v + k6 * u + k7 * uv);
  return a + k1 * u + k2 * v + k3 * w + k4 * uv + k5 * vw + k6 * wu + k7 * uvw;
}

function ihash(x, y, z, s) {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(z, 0x9e3779b1) ^ Math.imul(s, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}
const sat = t => t < 0 ? 0 : t > 1 ? 1 : t;
const sstep = (a, b, x) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

// ---------------------------------------------------------------- craters
// A sparse scatter of old impact basins at two scales. Returns the height they add.
function craters(x, y, z, freq, seed, depthK, prob) {
  const px = x * freq, py = y * freq, pz = z * freq;
  const bx = Math.floor(px - 0.5), by = Math.floor(py - 0.5), bz = Math.floor(pz - 0.5);
  let out = 0;
  for (let k = 0; k < 8; k++) {
    const cx = bx + (k & 1), cy = by + ((k >> 1) & 1), cz = bz + ((k >> 2) & 1);
    if (ihash(cx, cy, cz, seed) > prob) continue;
    let ox = cx + 0.25 + 0.5 * ihash(cx, cy, cz, seed + 1), oy = cy + 0.25 + 0.5 * ihash(cx, cy, cz, seed + 2), oz = cz + 0.25 + 0.5 * ihash(cx, cy, cz, seed + 3);
    const l = Math.sqrt(ox * ox + oy * oy + oz * oz);
    if (Math.abs(l - freq) > 0.3) continue;                    // the cell's point has to lie near the surface
    const k2 = freq / l; ox *= k2; oy *= k2; oz *= k2;
    const rc = 0.1 + 0.16 * ihash(cx, cy, cz, seed + 4);       // radius in cells
    const dx = px - ox, dy = py - oy, dz = pz - oz;
    const t = Math.sqrt(dx * dx + dy * dy + dz * dz) / rc;
    if (t > 2.2) continue;
    const rm = rc / freq * R;                                  // radius in metres
    const depth = Math.min(1500, rm * depthK), rim = depth * 0.42;
    let hh;
    if (t < 1) hh = depth * (t * t - 1) * (1 - 0.3 * (1 - t) * (1 - t)) + rim * t * t * t * t + (rm > 26000 ? depth * 0.5 * Math.exp(-t * t * 40) : 0);
    else { const q = t - 1; hh = rim * Math.exp(-q * 3.2) * (1 - q / 1.2 > 0 ? 1 - q / 1.2 : 0); }
    out += hh;
  }
  return out;
}

// ---------------------------------------------------------------- the ground
// what the last call to terrainHeight learnt on the way, for colouring
export const info = { cont: 0, mtn: 0, mesa: 0, moist: 0, temp: 0, ice: 0, base: 0 };

// Height above sea level, metres, in the unit direction (x, y, z). Octaves finer than minWl metres are left out.
export function terrainHeight(x, y, z, minWl) {
  const maxF = R / minWl;
  // warped continents
  const wx = noise(x * 1.3 + 11.7, y * 1.3 + 3.1, z * 1.3 - 5.2), wy = noise(x * 1.3 - 7.4, y * 1.3 + 19.2, z * 1.3 + 2.8), wz = noise(x * 1.3 + 31.9, y * 1.3 - 13.3, z * 1.3 + 8.5);
  const qx = x + 0.34 * wx, qy = y + 0.34 * wy, qz = z + 0.34 * wz;
  let c = 0, a = 1, f = 1.35;
  for (let i = 0; i < 6; i++) { c += a * noise(qx * f + i * 17.13, qy * f - i * 9.31, qz * f + i * 4.71); a *= 0.5; f *= 2.07; }
  const u = c * 1.25 - 0.2;
  info.cont = u;

  let h;
  if (u > 0) h = 1150 * u * Math.sqrt(u) + 30 * u / (0.01 + u);
  else { const d = -u; h = -(170 * sat(d / 0.05) + 3600 * sstep(0.04, 0.5, d)); }

  // mountain belts: winding lines through the continents, with a few massifs
  const bn = noise(qx * 2.2 + 40.1, qy * 2.2 + 7.7, qz * 2.2 - 21.4);
  const belt = sstep(0.62, 0.97, 1 - Math.abs(bn) * 2.4);
  const blob = sstep(0.05, 0.5, noise(x * 3.1 - 12.2, y * 3.1 + 5.6, z * 3.1 + 28.3));
  const landish = sstep(-0.1, 0.1, u);
  const mm = sat(belt * (0.6 + 0.7 * blob) + blob * 0.22) * (0.12 + 0.88 * landish);
  info.mtn = mm;

  // climate: used for mesas now and for colour later
  const lat = Math.abs(y);
  const mo = noise(x * 2.6 + 3.3, y * 2.6 - 14.4, z * 2.6 + 9.9) + 0.5 * noise(x * 6.1 - 8.2, y * 6.1 + 2.2, z * 6.1 - 17.7);
  const arid = sstep(0.14, 0.26, lat) * (1 - sstep(0.4, 0.55, lat));
  const moist = sat(0.6 + mo * 0.7 - arid * 0.36 + sstep(0.12, 0, lat) * 0.2);
  info.moist = moist;
  const mesa = sat((0.62 - moist) * 3.2) * sstep(0.04, 0.16, u) * (1 - mm) * sstep(0.02, 0.2, noise(x * 4.3 + 51.2, y * 4.3 - 6.6, z * 4.3 + 13.1) + 0.25);
  info.mesa = mesa;

  // old impact basins
  if (maxF > 5) h += craters(x, y, z, 5.3, 11, 0.05, 0.34) * (1 - 0.6 * mm);
  if (maxF > 15) h += craters(x, y, z, 15.7, 37, 0.05, 0.16) * (1 - 0.6 * mm);

  // ridged ranges: sharp crests whose finer octaves are damped where the ground already falls away,
  // which leaves smooth valley floors and broken ridgelines the way running water would
  if (mm > 0.002) {
    let r = 0, ra = 1, dx = 0, dy = 0, dz = 0; f = 41;
    for (let i = 0; i < 13 && f < maxF; i++) {
      const n = noised(x * f + i * 5.37, y * f + i * 11.9, z * f - i * 7.77);
      let v, g;
      if (i < 3) { const q = Math.sqrt(n * n + 0.0025), rg = 1.04 - q * 1.5; v = rg > 0 ? rg * rg : 0; g = rg > 0 ? -1.3 * rg * n / q : 0; }   // crests, a few metres round at the top
      else { v = n * 0.95 + 0.2; g = 0.8; }                                                                                  // then spurs and gullies
      r += ra * v / (1 + 0.11 * (dx * dx + dy * dy + dz * dz));
      dx += g * ND[0]; dy += g * ND[1]; dz += g * ND[2];
      ra *= i < 2 ? 0.5 : 0.56; f *= 2.07;
    }
    h += mm * (r * 2300 + 350);
  }

  // eroded hills: each octave is damped where the slope so far is already steep
  const hill = 0.2 + 0.8 * sstep(-0.25, 0.35, noise(x * 5.2 + 23.4, y * 5.2 - 31.8, z * 5.2 + 3.9)) + mm * 0.8;
  {
    let amp = 210 * hill, dx = 0, dy = 0, dz = 0, s = 0; f = 63;
    for (let i = 0; i < 9 && f < maxF; i++) {
      const n = noised(x * f + i * 3.71, y * f - i * 13.3, z * f + i * 8.19);
      dx += ND[0]; dy += ND[1]; dz += ND[2];
      s += amp * n / (1 + 0.55 * (dx * dx + dy * dy + dz * dz));
      amp *= 0.5; f *= 2.03;
    }
    h += s;
  }

  // canyon country: winding cuts, then the whole height is stepped into terraces
  if (mesa > 0.002) {
    if (maxF > 40) {
      const cn = Math.abs(noise(x * 43 + 1.7, y * 43 + 22.9, z * 43 - 8.3) + 0.35 * noise(x * 97 - 4.1, y * 97 + 7.3, z * 97 + 15.2));
      h -= mesa * 260 * (1 - sstep(0.0, 0.085, cn)) * sstep(20, 200, h);
    }
    if (maxF > 60) {
      const step = 150, ph = 0.9 * noise(x * 30 + 9.1, y * 30 - 3.3, z * 30 + 41.7);
      const t = h / step + ph, fl = Math.floor(t), fr = t - fl;
      const ter = (fl + sstep(0.58, 0.8, fr) * 0.86 + fr * 0.14 - ph) * step;
      h = mix(h, ter, mesa * sstep(10, 80, h));
    }
  }
  info.base = h;

  // fine relief, down to pebbles; rougher in the mountains, nearly smooth on the plains
  {
    const rough = 0.3 + 1.3 * mm + 0.5 * mesa + sstep(600, 2500, h) * 0.5;
    let amp = 14 * rough, dx = 0, dy = 0, dz = 0, s = 0; f = 1650;
    for (let i = 0; i < 12 && f < maxF; i++) {
      const n = noised(x * f - i * 6.13, y * f + i * 2.9, z * f + i * 17.3);
      dx += ND[0]; dy += ND[1]; dz += ND[2];
      s += amp * n / (1 + 0.3 * (dx * dx + dy * dy + dz * dz));
      amp *= 0.52; f *= 2.09;
    }
    h += s;
  }

  // polar seas freeze over
  info.temp = 1 - lat * 1.18 - Math.max(0, h) / 5200 + 0.1 * mo;
  info.ice = 0;
  const frozen = sstep(0.915, 0.945, lat + 0.035 * mo);
  if (frozen > 0 && h < 6) { const shelf = 5 + 6 * mo; if (shelf * frozen > h) { h = mix(h, Math.max(h, shelf), frozen); info.ice = frozen; } }
  return h;
}

// ---------------------------------------------------------------- colour
const C = (r, g, b) => [r, g, b];
const SAND = C(0.70, 0.60, 0.42), RSAND = C(0.66, 0.36, 0.19), SEABED = C(0.30, 0.34, 0.30), MUD = C(0.25, 0.21, 0.15);
const GRASS_WET = C(0.10, 0.29, 0.105), GRASS = C(0.24, 0.36, 0.085), GRASS_DRY = C(0.50, 0.42, 0.16), SCRUB = C(0.47, 0.34, 0.2);
const FOREST = C(0.028, 0.115, 0.05), JUNGLE = C(0.03, 0.14, 0.04), TAIGA = C(0.03, 0.10, 0.07);
const MOOR = C(0.36, 0.17, 0.30), TUNDRA = C(0.33, 0.30, 0.19);
const ROCK = C(0.30, 0.27, 0.245), ROCK_DARK = C(0.16, 0.15, 0.15), ROCK_RED = C(0.50, 0.24, 0.13), ROCK_CREAM = C(0.69, 0.55, 0.38), ROCK_MAROON = C(0.33, 0.13, 0.10);
const SNOW = C(0.9, 0.92, 0.95), ICE = C(0.66, 0.8, 0.86);

// rgb (linear, 0..1) plus how much grass and how much forest grows here
export const col = new Float64Array(5);
function blend(c, t) { col[0] += (c[0] - col[0]) * t; col[1] += (c[1] - col[1]) * t; col[2] += (c[2] - col[2]) * t; }

// h: height, ny: cosine of the slope (1 = flat), (x, y, z): unit direction, i: the info of that point, n1/n2: two noises -1..1
export function biome(h, ny, y, i, n1, n2) {
  const lat = Math.abs(y), temp = i.temp, moist = i.moist, mesa = i.mesa;
  const slope = 1 - ny;
  let grass = 0, forest = 0;
  if (h < 0.4 + n1 * 0.3) {
    // sea bed and the wet edge of the beach
    const d = sat(-h / 60);
    col[0] = mix(SAND[0], SEABED[0], d); col[1] = mix(SAND[1], SEABED[1], d); col[2] = mix(SAND[2], SEABED[2], d);
    if (mesa > 0.1) blend(RSAND, mesa * (1 - d) * 0.7);
    const wet = sstep(-0.6, 0.4, h); col[0] *= 0.62 + 0.38 * wet * 0.3; col[1] *= 0.66 + 0.34 * wet * 0.3; col[2] *= 0.7 + 0.3 * wet * 0.3;
  } else {
    // lowland cover by climate
    const dry = sat((0.45 - moist) * 3.2), wetl = sat((moist - 0.55) * 3.5);
    col[0] = GRASS[0]; col[1] = GRASS[1]; col[2] = GRASS[2];
    blend(GRASS_WET, wetl * 0.85);
    blend(GRASS_DRY, sat(dry * 1.4));
    blend(SCRUB, sat(dry * 1.5 - 0.6));
    blend(RSAND, sat(dry * 1.6 - 0.95 + mesa * 0.9));
    grass = sat(1.25 - dry * 1.5 - mesa * 2) * sstep(0.2, 0.75, moist + n2 * 0.12 + 0.2);
    // the meadow is not one green: sun-bleached patches, and darker, lusher hollows
    blend(GRASS_DRY, sat(n2 * 0.9 + 0.08) * 0.34 * (1 - wetl * 0.5));
    { const k = 0.88 + 0.36 * n1; col[0] *= k; col[1] *= k; col[2] *= k; }
    // cold country: tundra, and violet moorland under the snow line
    const snowline = 4500 - 4700 * sstep(0.42, 0.95, lat) + n1 * 180;
    const treeline = snowline - 1500;
    const cold = sstep(treeline - 500, treeline + 300, h);
    blend(MOOR, cold * (0.55 + 0.45 * wetl) * (1 - dry));
    blend(TUNDRA, sstep(treeline + 300, snowline, h) * 0.8);
    grass *= 1 - 0.8 * sstep(treeline + 200, snowline, h);
    // forest where it is wet enough, flat enough and warm enough
    const fo = sstep(0.42, 0.62, moist + n2 * 0.1 - mesa) * (1 - sstep(treeline - 700, treeline - 100, h)) * (1 - sstep(0.16, 0.3, slope)) * sstep(3, 18, h)
      * sstep(-0.12, 0.2, (i.grove ?? 0.04) + (moist - 0.62) * 0.9);
    forest = fo;
    const fc = temp > 0.72 ? JUNGLE : temp < 0.4 ? TAIGA : FOREST;
    blend(fc, fo * (0.78 + 0.22 * n1));
    // beach
    const beach = 1 - sstep(1.2, 4.5 + 3 * n2, h);
    if (beach > 0) { blend(mesa > 0.3 ? RSAND : SAND, beach); grass *= 1 - beach; forest *= 1 - beach; }
    // bare rock on steep ground, banded in canyon country
    const rk = sstep(0.14 - mesa * 0.07, 0.36 - mesa * 0.14, slope + n2 * 0.03);
    if (rk > 0) {
      let r0 = mix(ROCK[0], ROCK_DARK[0], sat(0.5 + n1)), r1 = mix(ROCK[1], ROCK_DARK[1], sat(0.5 + n1)), r2 = mix(ROCK[2], ROCK_DARK[2], sat(0.5 + n1));
      if (mesa > 0.02 || dry > 0.5) {
        const band = h / 150, bf = band - Math.floor(band);
        const b1 = 0.5 + 0.5 * Math.sin(h * 0.021 + n1 * 0.6), b2 = 0.5 + 0.5 * Math.sin(h * 0.0057 + 1.3);
        let s0 = mix(ROCK_RED[0], ROCK_CREAM[0], b1), s1 = mix(ROCK_RED[1], ROCK_CREAM[1], b1), s2 = mix(ROCK_RED[2], ROCK_CREAM[2], b1);
        s0 = mix(s0, ROCK_MAROON[0], b2 * 0.6); s1 = mix(s1, ROCK_MAROON[1], b2 * 0.6); s2 = mix(s2, ROCK_MAROON[2], b2 * 0.6);
        const k = bf > 0.9 ? 0.82 : 1;
        const m = sat(mesa * 3 + dry - 0.5);
        r0 = mix(r0, s0 * k, m); r1 = mix(r1, s1 * k, m); r2 = mix(r2, s2 * k, m);
      }
      col[0] = mix(col[0], r0, rk); col[1] = mix(col[1], r1, rk); col[2] = mix(col[2], r2, rk);
      grass *= 1 - rk; forest *= 1 - rk;
    }
    // snow, kept off the steepest faces
    const sn = sstep(snowline - 150, snowline + 250, h + n2 * 120) * (1 - sstep(0.42, 0.62, slope));
    if (sn > 0) { blend(SNOW, sn); grass *= 1 - sn; forest *= 1 - sn; }
    if (i.ice > 0) { blend(ICE, i.ice * 0.9); blend(SNOW, i.ice * sat(0.5 + n1) * 0.8); grass = 0; forest = 0; }
  }
  col[3] = grass; col[4] = forest;
}

// ---------------------------------------------------------------- geometry helpers
// unit direction of face coordinates (u, v in -1..1) into out
export function faceDir(face, u, v, out) {
  const F = FACES[face], U = F[0], V = F[1], N = F[2];
  const tu = Math.tan(FACE_ANGLE * u), tv = Math.tan(FACE_ANGLE * v);
  const x = N[0] + tu * U[0] + tv * V[0], y = N[1] + tu * U[1] + tv * V[1], z = N[2] + tu * U[2] + tv * V[2];
  const l = 1 / Math.sqrt(x * x + y * y + z * z);
  out[0] = x * l; out[1] = y * l; out[2] = z * l;
  return out;
}

export function latLonToDir(latDeg, lonDeg, out = [0, 0, 0]) {
  const la = latDeg * Math.PI / 180, lo = lonDeg * Math.PI / 180;
  out[0] = Math.cos(la) * Math.cos(lo); out[1] = Math.sin(la); out[2] = Math.cos(la) * Math.sin(lo);
  return out;
}

// where the Descend autopilot sets you down
export const SITE = { lat: -28.66849, lon: 55.15716, heading: 348, hour: 15.6, name: 'Verdance Reach' };
export const SITE_DIR = latLonToDir(SITE.lat, SITE.lon);
