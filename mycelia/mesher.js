// Mycelia: from a distance function to everything the simulation needs.
//
//   bake      a coarse volume of distance (and, from it, the gradient) for the GPU to sample
//   nets      surface nets on a fine grid, visiting only the blocks the surface passes through: one vertex
//             per grid cell the surface crosses, so "which vertex is here?" is a hash of the cell
//   topology  the six face neighbours of every vertex (the graph the fields diffuse over), triangles,
//             a Laplacian weight per vertex, and a coarse companion mesh for shadows and distance
//
// Runs in a worker (mesher.worker.js), one per sculpture.
import { FORMS } from './forms.js';

const CL = 0.14;                 // distances are clamped to this in the baked volume
const EMPTY = 0xFFFFFFFF;
const HK = 0x9E3779B1 | 0;

const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
function toHalf(v) {
  f32[0] = v; const x = u32[0], s = (x >>> 16) & 0x8000; const e = ((x >>> 23) & 0xff) - 112; let m = x & 0x7fffff;
  if (e <= 0) { if (e < -10) return s; m = (m | 0x800000) >>> (1 - e); return s | ((m + 0x1000) >>> 13); }
  if (e >= 31) return s | 0x7c00;
  return (s | (e << 10)) + ((m + 0x1000) >>> 13);
}

function bake(form, res) {
  const out = new Float32Array(res * res * res), H = 1 / res, BB = 8, R = BB * H * 0.5 * Math.sqrt(3);
  for (let bz = 0; bz < res; bz += BB) for (let by = 0; by < res; by += BB) for (let bx = 0; bx < res; bx += BB) {
    const cx = (bx + BB / 2) * H - 0.5, cy = (by + BB / 2) * H, cz = (bz + BB / 2) * H - 0.5;
    if (form.narrow) form.narrow(cx, cy, cz, R);
    const dc = form.sdf(cx, cy, cz), far = Math.abs(dc) > form.lip * R + CL;
    for (let z = bz; z < bz + BB; z++) for (let y = by; y < by + BB; y++) {
      let o = (z * res + y) * res + bx;
      for (let x = bx; x < bx + BB; x++, o++) {
        out[o] = far ? Math.sign(dc) * CL : Math.max(-CL, Math.min(CL, form.sdf((x + 0.5) * H - 0.5, (y + 0.5) * H, (z + 0.5) * H - 0.5)));
      }
    }
  }
  return out;
}

export function bakeSampler(bk, res) {
  const m = res - 1;
  return (x, y, z) => {
    let fx = (x + 0.5) * res - 0.5, fy = y * res - 0.5, fz = (z + 0.5) * res - 0.5;
    fx = fx < 0 ? 0 : fx > m ? m : fx; fy = fy < 0 ? 0 : fy > m ? m : fy; fz = fz < 0 ? 0 : fz > m ? m : fz;
    let ix = fx | 0, iy = fy | 0, iz = fz | 0; if (ix >= m) ix = m - 1; if (iy >= m) iy = m - 1; if (iz >= m) iz = m - 1;
    const tx = fx - ix, ty = fy - iy, tz = fz - iz, o = (iz * res + iy) * res + ix, r2 = res * res;
    const a = bk[o] + (bk[o + 1] - bk[o]) * tx, b = bk[o + res] + (bk[o + res + 1] - bk[o + res]) * tx;
    const c = bk[o + r2] + (bk[o + r2 + 1] - bk[o + r2]) * tx, d = bk[o + r2 + res] + (bk[o + r2 + res + 1] - bk[o + r2 + res]) * tx;
    const e = a + (b - a) * ty, f = c + (d - c) * ty;
    return e + (f - e) * tz;
  };
}

// surface nets over the blocks near the surface
function nets(form, sample, H, h, guess) {
  const n = Math.min(1023, Math.ceil(1 / h)), B = 8, nb = Math.ceil(n / B), R = B * h * 0.5 * Math.sqrt(3);
  let cap = Math.max(4096, guess | 0), nv = 0;
  let pos = new Float32Array(cap * 3), nrm = new Float32Array(cap * 3), key = new Uint32Array(cap), mask = new Uint8Array(cap);
  const S = new Float32Array(729);
  const lim = form.lip * (R + H * 1.2);
  for (let bz = 0; bz < nb; bz++) for (let by = 0; by < nb; by++) for (let bx = 0; bx < nb; bx++) {
    const x0 = bx * B * h - 0.5, y0 = by * B * h, z0 = bz * B * h - 0.5;
    const cx = x0 + 4 * h, cy = y0 + 4 * h, cz = z0 + 4 * h;
    if (Math.abs(sample(cx, cy, cz)) > lim) continue;
    if (form.narrow) form.narrow(cx, cy, cz, R);
    if (Math.abs(form.sdf(cx, cy, cz)) > form.lip * R) continue;
    let neg = 0;
    for (let k = 0, o = 0; k < 9; k++) for (let j = 0; j < 9; j++) for (let i = 0; i < 9; i++, o++) {
      const d = S[o] = form.sdf(x0 + i * h, y0 + j * h, z0 + k * h); if (d < 0) neg++;
    }
    if (neg === 0 || neg === 729) continue;
    for (let k = 0; k < 8; k++) for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) {
      const gx = bx * B + i, gy = by * B + j, gz = bz * B + k;
      if (gx >= n || gy >= n || gz >= n) continue;
      const o = (k * 9 + j) * 9 + i;
      const d0 = S[o], d1 = S[o + 1], d2 = S[o + 9], d3 = S[o + 10], d4 = S[o + 81], d5 = S[o + 82], d6 = S[o + 90], d7 = S[o + 91];
      const m = (d0 < 0 ? 1 : 0) | (d1 < 0 ? 2 : 0) | (d2 < 0 ? 4 : 0) | (d3 < 0 ? 8 : 0) | (d4 < 0 ? 16 : 0) | (d5 < 0 ? 32 : 0) | (d6 < 0 ? 64 : 0) | (d7 < 0 ? 128 : 0);
      if (m === 0 || m === 255) continue;
      let sx = 0, sy = 0, sz = 0, c = 0, t;
      // x edges
      if ((d0 < 0) !== (d1 < 0)) { t = d0 / (d0 - d1); sx += t; c++; }
      if ((d2 < 0) !== (d3 < 0)) { t = d2 / (d2 - d3); sx += t; sy += 1; c++; }
      if ((d4 < 0) !== (d5 < 0)) { t = d4 / (d4 - d5); sx += t; sz += 1; c++; }
      if ((d6 < 0) !== (d7 < 0)) { t = d6 / (d6 - d7); sx += t; sy += 1; sz += 1; c++; }
      // y edges
      if ((d0 < 0) !== (d2 < 0)) { t = d0 / (d0 - d2); sy += t; c++; }
      if ((d1 < 0) !== (d3 < 0)) { t = d1 / (d1 - d3); sy += t; sx += 1; c++; }
      if ((d4 < 0) !== (d6 < 0)) { t = d4 / (d4 - d6); sy += t; sz += 1; c++; }
      if ((d5 < 0) !== (d7 < 0)) { t = d5 / (d5 - d7); sy += t; sx += 1; sz += 1; c++; }
      // z edges
      if ((d0 < 0) !== (d4 < 0)) { t = d0 / (d0 - d4); sz += t; c++; }
      if ((d1 < 0) !== (d5 < 0)) { t = d1 / (d1 - d5); sz += t; sx += 1; c++; }
      if ((d2 < 0) !== (d6 < 0)) { t = d2 / (d2 - d6); sz += t; sy += 1; c++; }
      if ((d3 < 0) !== (d7 < 0)) { t = d3 / (d3 - d7); sz += t; sx += 1; sy += 1; c++; }
      if (nv === cap) {
        cap = cap * 1.5 | 0;
        let a = new Float32Array(cap * 3); a.set(pos); pos = a; a = new Float32Array(cap * 3); a.set(nrm); nrm = a;
        a = new Uint32Array(cap); a.set(key); key = a; a = new Uint8Array(cap); a.set(mask); mask = a;
      }
      const q = nv * 3;
      pos[q] = x0 + (i + sx / c) * h; pos[q + 1] = y0 + (j + sy / c) * h; pos[q + 2] = z0 + (k + sz / c) * h;
      let nx = (d1 - d0) + (d3 - d2) + (d5 - d4) + (d7 - d6), ny = (d2 - d0) + (d3 - d1) + (d6 - d4) + (d7 - d5), nz = (d4 - d0) + (d5 - d1) + (d6 - d2) + (d7 - d3);
      const nl = Math.hypot(nx, ny, nz) || 1;
      nrm[q] = nx / nl; nrm[q + 1] = ny / nl; nrm[q + 2] = nz / nl;
      key[nv] = gx | (gy << 10) | (gz << 20); mask[nv] = m;
      nv++;
    }
  }
  return { nv, n, h, pos: pos.subarray(0, nv * 3), nrm: nrm.subarray(0, nv * 3), key: key.subarray(0, nv), mask: mask.subarray(0, nv) };
}

function hashBuild(key, nv) {
  let bits = 12; while ((1 << bits) < nv * 2.2) bits++;
  const size = 1 << bits, msk = size - 1, sh = 32 - bits, tab = new Uint32Array(size * 2).fill(EMPTY);
  let maxProbe = 0;
  for (let i = 0; i < nv; i++) {
    let s = Math.imul(key[i], HK) >>> sh, p = 0;
    while (tab[s * 2] !== EMPTY) { s = (s + 1) & msk; p++; }
    tab[s * 2] = key[i]; tab[s * 2 + 1] = i;
    if (p > maxProbe) maxProbe = p;
  }
  return { tab, bits, maxProbe };
}
const hashGet = (hs, k) => {
  const tab = hs.tab, msk = (1 << hs.bits) - 1; let s = Math.imul(k, HK) >>> (32 - hs.bits);
  for (;;) { const t = tab[s * 2]; if (t === k) return tab[s * 2 + 1]; if (t === EMPTY) return -1; s = (s + 1) & msk; }
};

// which corners of a cell lie on each of its six faces (bit i of the corner index: x | y<<1 | z<<2)
const FACE = [0xAA, 0x55, 0xCC, 0x33, 0xF0, 0x0F];                  // +x -x +y -y +z -z
const STEP = [1, -1, 1 << 10, -(1 << 10), 1 << 20, -(1 << 20)];

function topology(net, hs, wantNbr) {
  const { nv, pos, key, mask, n, h } = net;
  const nbr = wantNbr ? new Uint32Array(nv * 8) : null, fv = new Float32Array(1), uv = new Uint32Array(fv.buffer);
  let tris = new Uint32Array(nv * 6 + 1024), nt = 0;
  const lim = [n - 1, 0, n - 1, 0, n - 1, 0];
  for (let i = 0; i < nv; i++) {
    const k = key[i], m = mask[i], c = [k & 1023, k & 1023, (k >> 10) & 1023, (k >> 10) & 1023, (k >> 20) & 1023, (k >> 20) & 1023];
    if (nbr) {
      let sum = 0, val = 0;
      for (let f = 0; f < 6; f++) {
        let j = -1;
        const bitsOn = m & FACE[f];
        if (bitsOn !== 0 && bitsOn !== FACE[f] && c[f] !== lim[f]) j = hashGet(hs, k + STEP[f]);
        nbr[i * 8 + f] = j < 0 ? EMPTY : j;
        if (j >= 0) { const dx = pos[j * 3] - pos[i * 3], dy = pos[j * 3 + 1] - pos[i * 3 + 1], dz = pos[j * 3 + 2] - pos[i * 3 + 2]; sum += dx * dx + dy * dy + dz * dz; val++; }
      }
      nbr[i * 8 + 6] = k;
      fv[0] = val ? Math.min(4 * h * h / Math.max(sum, 1e-12), 4.4 / val, 2) : 0;
      nbr[i * 8 + 7] = uv[0];
    }
    // quads around the three edges leaving corner 0
    const in0 = m & 1;
    for (let a = 0; a < 3; a++) {
      const in1 = (m >> (1 << a)) & 1;
      if (in0 === in1) continue;
      const b = (a + 1) % 3, cc = (a + 2) % 3;
      if (c[b * 2] === 0 || c[cc * 2] === 0) continue;
      const sb = STEP[b * 2], sc = STEP[cc * 2];
      const v1 = hashGet(hs, k - sb), v2 = hashGet(hs, k - sb - sc), v3 = hashGet(hs, k - sc);
      if (v1 < 0 || v2 < 0 || v3 < 0) continue;
      if (nt + 6 > tris.length) { const t = new Uint32Array(tris.length * 1.5 | 0); t.set(tris); tris = t; }
      const d02 = dist2(pos, i, v2), d13 = dist2(pos, v1, v3);
      const flip = in0 === 0;                  // inside at the far end: the surface faces back along the axis
      if (d02 <= d13) {
        if (!flip) { tris[nt++] = i; tris[nt++] = v1; tris[nt++] = v2; tris[nt++] = i; tris[nt++] = v2; tris[nt++] = v3; }
        else { tris[nt++] = i; tris[nt++] = v2; tris[nt++] = v1; tris[nt++] = i; tris[nt++] = v3; tris[nt++] = v2; }
      } else {
        if (!flip) { tris[nt++] = i; tris[nt++] = v1; tris[nt++] = v3; tris[nt++] = v1; tris[nt++] = v2; tris[nt++] = v3; }
        else { tris[nt++] = i; tris[nt++] = v3; tris[nt++] = v1; tris[nt++] = v1; tris[nt++] = v3; tris[nt++] = v2; }
      }
    }
  }
  return { nbr, tris: tris.slice(0, nt) };
}
const dist2 = (p, a, b) => { const x = p[a * 3] - p[b * 3], y = p[a * 3 + 1] - p[b * 3 + 1], z = p[a * 3 + 2] - p[b * 3 + 2]; return x * x + y * y + z * z; };

export function build(id, { target = 360000, sdfRes = 96, lod = 4 } = {}) {
  const t0 = performance.now();
  const form = FORMS[id]();
  const bk = bake(form, sdfRes), H = 1 / sdfRes, sample = bakeSampler(bk, sdfRes);
  // how much surface is there? count the coarse cells it crosses
  let cross = 0; const r = sdfRes, r2 = r * r;
  for (let z = 0; z < r - 1; z++) for (let y = 0; y < r - 1; y++) for (let x = 0, o = (z * r + y) * r; x < r - 1; x++, o++) {
    const s = bk[o] < 0;
    if ((bk[o + 1] < 0) !== s || (bk[o + r] < 0) !== s || (bk[o + r + 1] < 0) !== s || (bk[o + r2] < 0) !== s || (bk[o + r2 + 1] < 0) !== s || (bk[o + r2 + r] < 0) !== s || (bk[o + r2 + r + 1] < 0) !== s) cross++;
  }
  const h = Math.max(1 / 1000, H * Math.sqrt(cross / target));
  const t1 = performance.now();
  const net = nets(form, sample, H, h, target * 1.15);
  const t2 = performance.now();
  const hs = hashBuild(net.key, net.nv);
  const topo = topology(net, hs, true);

  // pack: position + normal (octahedral, 12 bits a side, riding in w as an exact integer)
  const nv = net.nv, pos4 = new Float32Array(nv * 4), nrm8 = new Int8Array(nv * 4);
  let ymax = 0, rmax = 0;
  for (let i = 0; i < nv; i++) {
    const x = net.pos[i * 3], y = net.pos[i * 3 + 1], z = net.pos[i * 3 + 2];
    let nx = net.nrm[i * 3], ny = net.nrm[i * 3 + 1], nz = net.nrm[i * 3 + 2];
    pos4[i * 4] = x; pos4[i * 4 + 1] = y; pos4[i * 4 + 2] = z;
    const l1 = Math.abs(nx) + Math.abs(ny) + Math.abs(nz); let ox = nx / l1, oy = ny / l1;
    if (nz < 0) { const tx = (1 - Math.abs(oy)) * (ox >= 0 ? 1 : -1), ty = (1 - Math.abs(ox)) * (oy >= 0 ? 1 : -1); ox = tx; oy = ty; }
    pos4[i * 4 + 3] = Math.round((ox * 0.5 + 0.5) * 4095) + Math.round((oy * 0.5 + 0.5) * 4095) * 4096;
    nrm8[i * 4] = Math.round(nx * 127); nrm8[i * 4 + 1] = Math.round(ny * 127); nrm8[i * 4 + 2] = Math.round(nz * 127);
    if (y > ymax) ymax = y; const rr = Math.hypot(x, z); if (rr > rmax) rmax = rr;
  }
  const t3 = performance.now();

  // the coarse companion
  const cn = nets(form, sample, H, h * lod, target / (lod * lod) * 1.3), chs = hashBuild(cn.key, cn.nv), ct = topology(cn, chs, false);
  const fineIdx = new Uint32Array(cn.nv), ih = 1 / h;
  for (let i = 0; i < cn.nv; i++) {
    const x = cn.pos[i * 3], y = cn.pos[i * 3 + 1], z = cn.pos[i * 3 + 2];
    const gx = Math.floor((x + 0.5) * ih), gy = Math.floor(y * ih), gz = Math.floor((z + 0.5) * ih);
    let best = -1, bd = 1e9;
    for (let rad = 0; rad <= 3 && best < 0; rad++) {
      for (let dz = -rad; dz <= rad; dz++) for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz)) !== rad) continue;
        const ax = gx + dx, ay = gy + dy, az = gz + dz;
        if (ax < 0 || ay < 0 || az < 0 || ax > 1023 || ay > 1023 || az > 1023) continue;
        const j = hashGet(hs, ax | (ay << 10) | (az << 20));
        if (j >= 0) { const ex = net.pos[j * 3] - x, ey = net.pos[j * 3 + 1] - y, ez = net.pos[j * 3 + 2] - z, d = ex * ex + ey * ey + ez * ez; if (d < bd) { bd = d; best = j; } }
      }
    }
    fineIdx[i] = Math.max(0, best);
  }

  // the volume for the GPU: gradient (unit) and distance, half floats
  const vol = new Uint16Array(r * r2 * 4);
  for (let z = 0; z < r; z++) for (let y = 0; y < r; y++) for (let x = 0; x < r; x++) {
    const o = (z * r + y) * r + x;
    const gx = bk[x < r - 1 ? o + 1 : o] - bk[x > 0 ? o - 1 : o], gy = bk[y < r - 1 ? o + r : o] - bk[y > 0 ? o - r : o], gz = bk[z < r - 1 ? o + r2 : o] - bk[z > 0 ? o - r2 : o];
    const gl = Math.hypot(gx, gy, gz) || 1;
    vol[o * 4] = toHalf(gx / gl); vol[o * 4 + 1] = toHalf(gy / gl); vol[o * 4 + 2] = toHalf(gz / gl); vol[o * 4 + 3] = toHalf(bk[o]);
  }
  const t4 = performance.now();
  return {
    id, nv, h, n: net.n, ymax, rmax, area: cross * H * H / 1.5,
    pos4, nrm8, aux: topo.nbr, tris: topo.tris,
    hash: hs.tab, hashBits: hs.bits, maxProbe: hs.maxProbe,
    lodPos: cn.pos.slice(), lodNrm: cn.nrm.slice(), lodTris: ct.tris, lodIdx: fineIdx,
    sdf: bk, vol, sdfRes,
    ms: { bake: t1 - t0, nets: t2 - t1, topo: t3 - t2, rest: t4 - t3 },
  };
}
export const transferables = (m) => [m.pos4, m.nrm8, m.aux, m.tris, m.hash, m.lodPos, m.lodNrm, m.lodTris, m.lodIdx, m.sdf, m.vol].map(a => a.buffer);
