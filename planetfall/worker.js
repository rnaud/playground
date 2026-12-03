// Planetfall: chunk and texture generation, off the main thread.
//
// 'chunk'   one quadtree node: a 65x65 float height grid, a 129x129 two-channel normal map and a
//           65x65 colour map, all sampled from the planet function in float64.
// 'noise'   tiling 3D textures for the clouds, the waves and the close-up grain.
// 'weather' rows of the equirect weather map the clouds are grown from.

import { R, TEX, GRID, FACES, FACE_ANGLE, FACE_ARC, terrainHeight, biome, col, info, noise, SITE_DIR } from './planet.js';

const S = TEX + 3;                       // samples per side, one texel of border for the normals
const H = new Float64Array(S * S), PX = new Float64Array(S * S), PY = new Float64Array(S * S), PZ = new Float64Array(S * S);
const G1 = GRID + 1, T1 = TEX + 1;
const iMesa = new Float32Array(G1 * G1), iMoist = new Float32Array(G1 * G1), iTemp = new Float32Array(G1 * G1), iIce = new Float32Array(G1 * G1);
const tmpInfo = { cont: 0, mtn: 0, mesa: 0, moist: 0, temp: 0, ice: 0, base: 0, grove: 0 };

const MOT1 = [130, 900, 6100, 43000, 290000], MOT2 = [47, 340, 2300, 16000, 110000], MOTA = [0.8, 0.6, 0.5, 0.45, 0.4];
let seed = 1;
const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) | 0; return (seed >>> 8) / 16777216; };

function chunk({ id, face, level, ix, iy }) {
  const F = FACES[face], U = F[0], V = F[1], N = F[2];
  const n = 2 ** level, du = 2 / n, u0 = -1 + ix * du, v0 = -1 + iy * du;
  const spacing = FACE_ARC / n / TEX, minWl = spacing * 2.4;
  const step = TEX / GRID;
  seed = (face * 73856093) ^ (level * 19349663) ^ (ix * 83492791) ^ (iy * 2971215073) | 1;

  let minH = 1e9, maxH = -1e9;
  for (let j = -1; j <= TEX + 1; j++) {
    const tv = Math.tan(FACE_ANGLE * (v0 + du * j / TEX));
    for (let i = -1; i <= TEX + 1; i++) {
      const tu = Math.tan(FACE_ANGLE * (u0 + du * i / TEX));
      let x = N[0] + tu * U[0] + tv * V[0], y = N[1] + tu * U[1] + tv * V[1], z = N[2] + tu * U[2] + tv * V[2];
      const l = 1 / Math.sqrt(x * x + y * y + z * z); x *= l; y *= l; z *= l;
      const h = terrainHeight(x, y, z, minWl);
      const k = (j + 1) * S + i + 1, r = R + h;
      H[k] = h; PX[k] = x * r; PY[k] = y * r; PZ[k] = z * r;
      if (i >= 0 && j >= 0 && i <= TEX && j <= TEX && i % step === 0 && j % step === 0) {
        const g = (j / step) * G1 + i / step;
        iMesa[g] = info.mesa; iMoist[g] = info.moist; iTemp[g] = info.temp; iIce[g] = info.ice;
        if (h < minH) minH = h; if (h > maxH) maxH = h;
      }
    }
  }

  const hgt = new Float32Array(G1 * G1), nrm = new Uint8Array(T1 * T1 * 2), alb = new Uint8Array(G1 * G1 * 4);
  const cell = spacing * step;
  for (let j = 0; j <= TEX; j++) {
    for (let i = 0; i <= TEX; i++) {
      const k = (j + 1) * S + i + 1;
      const ax = PX[k + 1] - PX[k - 1], ay = PY[k + 1] - PY[k - 1], az = PZ[k + 1] - PZ[k - 1];
      const bx = PX[k + S] - PX[k - S], by = PY[k + S] - PY[k - S], bz = PZ[k + S] - PZ[k - S];
      let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
      let l = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz); nx *= l; ny *= l; nz *= l;
      const r = 1 / (R + H[k]), ux = PX[k] * r, uy = PY[k] * r, uz = PZ[k] * r;
      // tangent frame from the face's U axis, the same one the shader rebuilds
      const d = U[0] * ux + U[1] * uy + U[2] * uz;
      let tx = U[0] - ux * d, ty = U[1] - uy * d, tz = U[2] - uz * d;
      l = 1 / Math.sqrt(tx * tx + ty * ty + tz * tz); tx *= l; ty *= l; tz *= l;
      const cx = uy * tz - uz * ty, cy = uz * tx - ux * tz, cz = ux * ty - uy * tx;
      const a = nx * tx + ny * ty + nz * tz, b = nx * cx + ny * cy + nz * cz;
      // square-root encoding keeps the precision where the ground is nearly flat; dithered against banding
      const o = (j * T1 + i) * 2;
      nrm[o] = Math.max(0, Math.min(255, Math.floor((Math.sign(a) * Math.sqrt(Math.abs(a)) * 0.5 + 0.5) * 255 + rnd())));
      nrm[o + 1] = Math.max(0, Math.min(255, Math.floor((Math.sign(b) * Math.sqrt(Math.abs(b)) * 0.5 + 0.5) * 255 + rnd())));

      if (i % step === 0 && j % step === 0) {
        const g = (j / step) * G1 + i / step, h = H[k];
        hgt[g] = h;
        const up = nx * ux + ny * uy + nz * uz;
        tmpInfo.mesa = iMesa[g]; tmpInfo.moist = iMoist[g]; tmpInfo.temp = iTemp[g]; tmpInfo.ice = iIce[g];
        // mottling at fixed scales on the ground, each joining in once the chunk is fine enough to hold it,
        // so a patch of colour stays where it is while the detail around it sharpens
        let n1 = 0, n2 = 0;
        for (let o = 0; o < 5; o++) {
          const f1 = MOT1[o], f2 = MOT2[o], lim = R / (cell * 2.5);
          if (f1 < lim) n1 += MOTA[o] * noise(ux * f1 + 3.3, uy * f1 + 7.1, uz * f1 - 1.9);
          if (f2 < lim) n2 += MOTA[o] * noise(ux * f2 - 9.4, uy * f2 + 0.6, uz * f2 + 5.5);
        }
        // groves and clearings, at a scale of their own once the chunk is fine enough to hold them
        tmpInfo.grove = spacing * step < 60 ? noise(ux * 2600 + 1.7, uy * 2600 - 4.2, uz * 2600 + 8.8) + (spacing * step < 20 ? 0.45 * noise(ux * 9100 - 3.1, uy * 9100 + 6.6, uz * 9100 + 2.3) : 0) : 0.04;
        biome(h, up, uy, tmpInfo, n1, n2);
        // cavity shading from the curvature of the height grid
        const lap = (H[k + 1] + H[k - 1] + H[k + S] + H[k - S] - 4 * h) / spacing;
        const ao = Math.max(0.6, Math.min(1.18, 1 + lap * 1.4)) * (0.93 + 0.07 * n1);
        const q = g * 4;
        alb[q] = Math.min(255, Math.sqrt(col[0] * ao) * 255 + rnd());
        alb[q + 1] = Math.min(255, Math.sqrt(col[1] * ao) * 255 + rnd());
        alb[q + 2] = Math.min(255, Math.sqrt(col[2] * ao) * 255 + rnd());
        alb[q + 3] = (Math.min(15, Math.floor(col[3] * 15 + rnd())) << 4) | Math.min(15, Math.floor(col[4] * 15 + rnd()));
      }
    }
  }
  postMessage({ type: 'chunk', id, hgt, nrm, alb, minH, maxH }, [hgt.buffer, nrm.buffer, alb.buffer]);
}

// ---------------------------------------------------------------- tiling 3D noise
const P = new Uint8Array(512);
{
  let s = 12345; const p = new Uint8Array(256); for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) { s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff; const j = s % (i + 1), t = p[i]; p[i] = p[j]; p[j] = t; }
  for (let i = 0; i < 512; i++) P[i] = p[i & 255];
}
const GXY = [1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1, 0, 1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, -1, 0, 1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1, 1, 1, 0, -1, 1, 0, 0, -1, 1, 0, -1, -1];
const pd = new Float64Array(3);
// periodic gradient noise (period per lattice cells, a power of two) with gradient in pd
function pnoise(x, y, z, per) {
  const m = per - 1, fx = Math.floor(x), fy = Math.floor(y), fz = Math.floor(z);
  const X0 = fx & m, Y0 = fy & m, Z0 = fz & m, X1 = (X0 + 1) & m, Y1 = (Y0 + 1) & m, Z1 = (Z0 + 1) & m;
  x -= fx; y -= fy; z -= fz;
  const u = x * x * x * (x * (x * 6 - 15) + 10), v = y * y * y * (y * (y * 6 - 15) + 10), w = z * z * z * (z * (z * 6 - 15) + 10);
  const du = 30 * x * x * (x * (x - 2) + 1), dv = 30 * y * y * (y * (y - 2) + 1), dw = 30 * z * z * (z * (z - 2) + 1);
  let val = 0, gx = 0, gy = 0, gz = 0, sdu = 0, sdv = 0, sdw = 0;
  for (let c = 0; c < 8; c++) {
    const cx = c & 1, cy = (c >> 1) & 1, cz = (c >> 2) & 1;
    const g = (P[P[P[cx ? X1 : X0] + (cy ? Y1 : Y0)] + (cz ? Z1 : Z0)] & 15) * 3;
    const d = GXY[g] * (x - cx) + GXY[g + 1] * (y - cy) + GXY[g + 2] * (z - cz);
    const wu = cx ? u : 1 - u, wv = cy ? v : 1 - v, ww = cz ? w : 1 - w, wt = wu * wv * ww;
    val += d * wt; gx += GXY[g] * wt; gy += GXY[g + 1] * wt; gz += GXY[g + 2] * wt;
    sdu += d * (cx ? 1 : -1) * wv * ww; sdv += d * (cy ? 1 : -1) * wu * ww; sdw += d * (cz ? 1 : -1) * wu * wv;
  }
  pd[0] = gx + du * sdu; pd[1] = gy + dv * sdv; pd[2] = gz + dw * sdw;
  return val;
}
function h3(x, y, z, k) {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(z, 0x9e3779b1) ^ Math.imul(k, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}
// periodic worley: 1 - distance to the nearest feature point, 0..1
function worley(x, y, z, per, sd) {
  const fx = Math.floor(x), fy = Math.floor(y), fz = Math.floor(z), m = per - 1;
  let best = 9;
  for (let k = -1; k <= 1; k++) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = fx + i, cy = fy + j, cz = fz + k, wx = cx & m, wy = cy & m, wz = cz & m;
    const dx = cx + h3(wx, wy, wz, sd) - x, dy = cy + h3(wx, wy, wz, sd + 1) - y, dz = cz + h3(wx, wy, wz, sd + 2) - z;
    const d = dx * dx + dy * dy + dz * dz; if (d < best) best = d;
  }
  return 1 - Math.min(1, Math.sqrt(best));
}
const sat = t => t < 0 ? 0 : t > 1 ? 1 : t;
const remap = (v, a, b, c, d) => c + (v - a) / (b - a) * (d - c);

function noise3D({ kind, size }) {
  const n = size, out = new Uint8Array(n * n * n * 4);
  for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const o = ((z * n + y) * n + x) * 4, px = (x + 0.5) / n, py = (y + 0.5) / n, pz = (z + 0.5) / n;
    if (kind === 'shape') {
      // R: perlin-worley billows, G/B/A: worley at rising frequency
      const pf = 0.5 + 0.5 * (pnoise(px * 4, py * 4, pz * 4, 4) + 0.5 * pnoise(px * 8, py * 8, pz * 8, 8) + 0.25 * pnoise(px * 16, py * 16, pz * 16, 16)) / 1.1;
      const w1 = worley(px * 4, py * 4, pz * 4, 4, 1), w2 = worley(px * 8, py * 8, pz * 8, 8, 5), w3 = worley(px * 16, py * 16, pz * 16, 16, 9);
      const wf = w1 * 0.625 + w2 * 0.25 + w3 * 0.125;
      out[o] = 255 * sat(remap(pf, wf - 1, 1, 0, 1));
      out[o + 1] = 255 * sat(w1 * 0.625 + w2 * 0.25 + w3 * 0.125);
      out[o + 2] = 255 * sat(w2 * 0.625 + w3 * 0.25 + worley(px * 32, py * 32, pz * 32, 32, 13) * 0.125);
      out[o + 3] = 255 * sat(pf);
    } else if (kind === 'detail') {
      const w1 = worley(px * 4, py * 4, pz * 4, 4, 21), w2 = worley(px * 8, py * 8, pz * 8, 8, 25), w3 = worley(px * 16, py * 16, pz * 16, 16, 29);
      out[o] = 255 * sat(w1 * 0.625 + w2 * 0.25 + w3 * 0.125);
      out[o + 1] = 255 * sat(w2 * 0.6 + w3 * 0.4);
      out[o + 2] = 255 * sat(0.5 + 0.5 * (pnoise(px * 4, py * 4, pz * 4, 4) + 0.5 * pnoise(px * 8, py * 8, pz * 8, 8)) / 0.9);
      out[o + 3] = 255 * w3;
    } else {
      // 'grad': value in A and its gradient in RGB, for normals without finite differences
      let v = 0, gx = 0, gy = 0, gz = 0, a = 1;
      for (let f = 4; f <= 16; f *= 2) { v += a * pnoise(px * f, py * f, pz * f, f); gx += a * pd[0] * f / 4; gy += a * pd[1] * f / 4; gz += a * pd[2] * f / 4; a *= 0.5; }
      out[o] = 255 * sat(0.5 + gx * 0.2); out[o + 1] = 255 * sat(0.5 + gy * 0.2); out[o + 2] = 255 * sat(0.5 + gz * 0.2); out[o + 3] = 255 * sat(0.5 + v * 0.55);
    }
  }
  postMessage({ type: 'noise', kind, size, data: out }, [out.buffer]);
}

// ---------------------------------------------------------------- weather
// A dozen cyclones wind the cloud field up; latitude bands set how much of it there is.
const VORT = [];
{
  let s = 777; const r = () => { s = (Math.imul(s, 1664525) + 1013904223) | 0; return (s >>> 8) / 16777216; };
  for (let i = 0; i < 16; i++) {
    const hemi = i % 2 ? 1 : -1, lat = (i < 12 ? 32 + r() * 30 : 8 + r() * 14) * hemi * Math.PI / 180, lon = r() * Math.PI * 2;
    VORT.push({ x: Math.cos(lat) * Math.cos(lon), y: Math.sin(lat), z: Math.cos(lat) * Math.sin(lon), rad: 0.07 + r() * 0.1, spin: -hemi * (2.2 + r() * 2.2) });
  }
}
function fbm(x, y, z, oct) { let s = 0, a = 0.5; for (let i = 0; i < oct; i++) { s += a * noise(x + i * 13.7, y - i * 7.3, z + i * 3.1); x *= 2.03; y *= 2.03; z *= 2.03; a *= 0.5; } return s; }

function weather({ w, h, y0, y1 }) {
  const out = new Uint8Array(w * (y1 - y0) * 4);
  for (let j = y0; j < y1; j++) {
    const lat = (0.5 - (j + 0.5) / h) * Math.PI, cl = Math.cos(lat), sl = Math.sin(lat);
    for (let i = 0; i < w; i++) {
      const lon = ((i + 0.5) / w) * Math.PI * 2 - Math.PI;
      const dx0 = cl * Math.cos(lon), dy0 = sl, dz0 = cl * Math.sin(lon);
      let x = dx0, y = dy0, z = dz0;
      let core = 0, eye = 0;
      for (const v of VORT) {
        const dt = x * v.x + y * v.y + z * v.z;
        if (dt < 0.86) continue;
        const ang = Math.acos(Math.min(1, dt)), t = ang / v.rad;
        if (t > 3.2) continue;
        // rotate about the vortex axis, more near the centre: arms wind into a spiral
        const a = v.spin * Math.exp(-t * t * 0.45) / (0.35 + t * 0.6), ca = Math.cos(a), sa = Math.sin(a);
        const kx = v.y * z - v.z * y, ky = v.z * x - v.x * z, kz = v.x * y - v.y * x, kd = dt * (1 - ca);
        const nx = x * ca + kx * sa + v.x * kd, ny = y * ca + ky * sa + v.y * kd, nz = z * ca + kz * sa + v.z * kd;
        x = nx; y = ny; z = nz;
        core += Math.exp(-t * t * 0.8) * 0.36; eye = Math.max(eye, Math.exp(-t * t * 28));
      }
      const alat = Math.abs(lat);
      const band = 0.5 + 0.2 * Math.exp(-(alat * alat) / 0.02) - 0.18 * Math.exp(-((alat - 0.42) ** 2) / 0.02) + 0.14 * Math.exp(-((alat - 0.9) ** 2) / 0.05) - 0.08 * Math.exp(-((alat - 1.45) ** 2) / 0.04);
      // stretch the field along latitude circles a little, the way real cloud bands streak
      const base = fbm(x * 4.2, y * 7.5, z * 4.2, 7);
      const streak = fbm(x * 11 + 40, y * 31, z * 11 - 17, 5);
      let cov = band + base * 1.3 + streak * 0.3 + core - eye * 0.9 - 0.27;
      // the landing site keeps fair weather: broken cumulus, never overcast
      const sd = dx0 * SITE_DIR[0] + dy0 * SITE_DIR[1] + dz0 * SITE_DIR[2];
      if (sd > 0.94) { const k = sat((sd - 0.94) / 0.045); cov += (0.63 + base * 1.0 + streak * 0.3 - cov) * k * k * (3 - 2 * k) * 0.85; }
      const type = sat(0.42 + fbm(x * 2.6 - 9, y * 2.6 + 4, z * 2.6 + 21, 4) * 1.4 + core * 1.3);
      const cirrus = sat(0.5 + fbm(x * 9 + 3, y * 34 - 8, z * 9 + 5, 6) * 2.4 - 0.2 + band - 0.5) * sat(0.4 + fbm(x * 3 + 70, y * 3, z * 3 - 30, 3) * 2);
      const o = ((j - y0) * w + i) * 4;
      out[o] = 255 * sat(cov); out[o + 1] = 255 * type; out[o + 2] = 255 * cirrus; out[o + 3] = 255;
    }
  }
  postMessage({ type: 'weather', y0, y1, data: out }, [out.buffer]);
}

self.onmessage = (e) => {
  const m = e.data;
  if (m.type === 'chunk') chunk(m);
  else if (m.type === 'noise') noise3D(m);
  else if (m.type === 'weather') weather(m);
};
