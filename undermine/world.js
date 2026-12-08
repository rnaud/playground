// Undermine: the ground under the street.
//
// One 160 x 48 x 80 block of samples, 0.5 m apart (80 x 24 x 40 m), owned by the CPU so that every rule of the
// game (what the pick can bite, what is connected to the cellar, how high the water stands, whether a ceiling
// still has a prop under it) is exact and testable. The same bytes ARE the GPU's 3D texture:
//   r  how full of earth the sample is (0.5 is the surface; a smooth field, so digging leaves round walls)
//   g  what it is, id * 16 (see MAT)
//   b  255 where the sample is open and joined to the cellar: the tunnel network. Water stands only there.
// Edits only re-upload the z slices they touched (Data3DTexture layer updates), and tell the mesher which
// chunks to re-run marching cubes on.
import * as THREE from 'three/webgpu';
import { texture3D, vec3 } from 'three/tsl';
import { CELL, NX, NY, NZ, OX, OY, OZ, MAT, STREET, KERB } from './env.js';

export const N = NX * NY * NZ;
const SX = 1, SY = NX, SZ = NX * NY;
export const idx = (x, y, z) => x + y * NX + z * NX * NY;
export const cellOf = (v) => Math.round((v - 0) / CELL);
export const wx = (i) => OX + i * CELL, wy = (j) => OY + j * CELL, wz = (k) => OZ + k * CELL;
export const ix = (x) => Math.round((x - OX) / CELL), iy = (y) => Math.round((y - OY) / CELL), iz = (z) => Math.round((z - OZ) / CELL);

// ------------------------------------------------------------------ deterministic noise
function hash3(x, y, z, s) { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 2147483647 & 1274126177) + Math.imul(s, 1103515245); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; }
const fade = (t) => t * t * (3 - 2 * t);
export function vnoise3(x, y, z, s = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), u = fade(x - xi), v = fade(y - yi), w = fade(z - zi);
  const a = hash3(xi, yi, zi, s), b = hash3(xi + 1, yi, zi, s), c = hash3(xi, yi + 1, zi, s), d = hash3(xi + 1, yi + 1, zi, s);
  const e = hash3(xi, yi, zi + 1, s), f = hash3(xi + 1, yi, zi + 1, s), g = hash3(xi, yi + 1, zi + 1, s), h = hash3(xi + 1, yi + 1, zi + 1, s);
  const x1 = a + (b - a) * u, x2 = c + (d - c) * u, x3 = e + (f - e) * u, x4 = g + (h - g) * u;
  const y1 = x1 + (x2 - x1) * v, y2 = x3 + (x4 - x3) * v; return y1 + (y2 - y1) * w;
}
export function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ------------------------------------------------------------------ noise texture for the shaders (made once)
function makeNoiseTexture() {
  const S = 64, data = new Uint8Array(S * S * S * 4);
  for (let ch = 0; ch < 4; ch++) {
    let o = ch;
    for (let z = 0; z < S; z++) for (let y = 0; y < S; y++) for (let x = 0; x < S; x++, o += 4) {
      // tileable: wrap the lattice at 8 and 16
      const f = (p, q, r, per, sd) => { const xi = Math.floor(p), yi = Math.floor(q), zi = Math.floor(r), u = fade(p - xi), v = fade(q - yi), w = fade(r - zi), m = (a) => ((a % per) + per) % per;
        const H = (a, b, c) => hash3(m(a), m(b), m(c), sd);
        const x1 = H(xi, yi, zi) + (H(xi + 1, yi, zi) - H(xi, yi, zi)) * u, x2 = H(xi, yi + 1, zi) + (H(xi + 1, yi + 1, zi) - H(xi, yi + 1, zi)) * u;
        const x3 = H(xi, yi, zi + 1) + (H(xi + 1, yi, zi + 1) - H(xi, yi, zi + 1)) * u, x4 = H(xi, yi + 1, zi + 1) + (H(xi + 1, yi + 1, zi + 1) - H(xi, yi + 1, zi + 1)) * u;
        const y1 = x1 + (x2 - x1) * v, y2 = x3 + (x4 - x3) * v; return y1 + (y2 - y1) * w; };
      const v = (f(x / 8, y / 8, z / 8, 8, ch * 7 + 1) + 0.5 * f(x / 4, y / 4, z / 4, 16, ch * 7 + 2) + 0.25 * f(x / 2, y / 2, z / 2, 32, ch * 7 + 3)) / 1.75;
      data[o] = Math.max(0, Math.min(255, Math.round((0.5 + (v - 0.5) * 1.7) * 255)));
    }
  }
  const t = new THREE.Data3DTexture(data, S, S, S);
  t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true;
  return t;
}
export const noiseTex = makeNoiseTexture();
export const nz = (p, s) => texture3D(noiseTex, p.mul(s)).level(0);

// ------------------------------------------------------------------ the volume texture
export const volData = new Uint8Array(N * 4);
export const volTex = new THREE.Data3DTexture(volData, NX, NY, NZ);
volTex.format = THREE.RGBAFormat; volTex.type = THREE.UnsignedByteType; volTex.generateMipmaps = false;
volTex.minFilter = volTex.magFilter = THREE.LinearFilter; volTex.wrapS = volTex.wrapT = volTex.wrapR = THREE.ClampToEdgeWrapping;
volTex.unpackAlignment = 1;
volTex.layerUpdates = new Set();
volTex.addLayerUpdate = function (i) { this.layerUpdates.add(i); };
volTex.clearLayerUpdates = function () { this.layerUpdates.clear(); };
const ORG = vec3(OX, OY, OZ);
export const volUVW = (p) => p.sub(ORG).div(CELL).add(0.5).div(vec3(NX, NY, NZ));
export const sampleVol = (p) => texture3D(volTex, volUVW(p)).level(0);
export const cellPos = (c) => vec3(c).mul(CELL).add(ORG);

// projection of the tunnel network onto the x-y plane, for the cutaway: r tunnel, g pipe, a room
export const projData = new Uint8Array(NX * NY * 4);
export const projTex = new THREE.DataTexture(projData, NX, NY, THREE.RGBAFormat, THREE.UnsignedByteType);
projTex.minFilter = projTex.magFilter = THREE.LinearFilter; projTex.generateMipmaps = false;

// ------------------------------------------------------------------ the buildings along the street
export function makeBuildings(L) {
  const out = [], r = rng(L.cellar.x * 31 + L.vault.x * 7 + 99);
  const names = ['Pawnbroker', 'Tailor', 'Chemist', 'Tobacconist', 'Ironmonger', 'Haberdasher', 'Bakery', 'Cobbler', 'Saddler', 'Clockmaker', 'Grocer', 'Printer'];
  for (const side of [-1, 1]) {
    const special = side < 0 ? { cx: L.cellar.x, w: 8, kind: 'shop' } : { cx: L.vault.x, w: Math.max(12, L.vault.w + 6), kind: 'bank' };
    const z0 = side < 0 ? -17.6 : KERB + 0.35, z1 = side < 0 ? -KERB - 0.35 : 17.6;
    const segs = [];
    let x = -39.5;
    const sx0 = special.cx - special.w / 2, sx1 = special.cx + special.w / 2;
    // fill left of the special building, then the special one, then the rest
    const fill = (a, b) => { let p = a; while (b - p > 0.5) { let w = 5 + r() * 4; if (b - p - w < 4) w = b - p; segs.push({ x0: p, x1: p + w, kind: 'house' }); p += w; } };
    fill(x, sx0); segs.push({ x0: sx0, x1: sx1, kind: special.kind }); fill(sx1, 39.5);
    segs.forEach((s, i) => {
      const h = s.kind === 'bank' ? 11 : s.kind === 'shop' ? 7.5 : 6.5 + Math.floor(r() * 3) * 2.4;
      const zz0 = s.kind === 'bank' ? z0 : z0 + (side > 0 ? r() * 0.4 : 0), zz1 = s.kind === 'bank' ? z1 : z1 - (side < 0 ? r() * 0.4 : 0);
      out.push({ x0: s.x0 + 0.05, x1: s.x1 - 0.05, z0: zz0, z1: zz1, h, side, kind: s.kind, name: s.kind === 'bank' ? L.name : s.kind === 'shop' ? 'Tailor' : names[Math.floor(r() * names.length)], seed: Math.floor(r() * 1e6), tone: r() });
    });
  }
  return out;
}

// ------------------------------------------------------------------ the world
const sdBox = (px, py, pz, cx, cy, cz, hx, hy, hz) => {
  const qx = Math.abs(px - cx) - hx, qy = Math.abs(py - cy) - hy, qz = Math.abs(pz - cz) - hz;
  const ox = Math.max(qx, 0), oy = Math.max(qy, 0), oz = Math.max(qz, 0);
  return Math.hypot(ox, oy, oz) + Math.min(Math.max(qx, Math.max(qy, qz)), 0);
};

// density bitten off per pick stroke / per drill tick, by material
export const RATE = {
  pick: [0, 90, 36, 120, 0, 17, 0, 140, 60, 70],
  drill: [0, 100, 70, 110, 20, 45, 14, 130, 255, 80],
};

export class World {
  constructor() {
    this.d = volData;                                    // rgba per sample
    this.dug = new Uint8Array(N);                        // opened by the player
    this.flagList = new Int32Array(0); this.nFlag = 0;
    this.queue = new Int32Array(N);
    this.hist = new Float64Array(NY);                    // connected open samples per layer
    this.dirtyLo = [NX, NY, NZ]; this.dirtyHi = [-1, -1, -1];
    this.onDirty = () => {};
    this.vaultOpen = false; this.connected = 0;
  }

  // ---------------------------------------------------------------- generation
  generate(L) {
    this.L = L;
    const d = this.d, st = L.strata, B = this.buildings = makeBuildings(L);
    const C = L.cellar, V = L.vault;
    const cH = [C.w / 2, C.h / 2, C.d / 2], cC = [C.x, C.floor + C.h / 2, C.z];
    const vH = [V.w / 2, V.h / 2, V.d / 2], vC = [V.x, V.floor + V.h / 2, V.z];
    this.cellarBox = { c: cC, h: cH }; this.vaultBox = { c: vC, h: vH };
    const vmat = MAT[V.wall], vt = V.thick;
    const found = B.filter((b) => b.kind !== 'shop');
    this.dug.fill(0);
    for (let z = 0; z < NZ; z++) for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) {
      const px = wx(x), py = wy(y), pz = wz(z), i = idx(x, y, z) * 4;
      let s = -py, m = MAT.LOAM;
      const n1 = vnoise3(px * 0.21, py * 0.21, pz * 0.21, 1), n2 = vnoise3(px * 0.07, py * 0.11, pz * 0.07, 2);
      const dep = -py + (n1 - 0.5) * 0.9 + (n2 - 0.5) * 1.2;
      if (-py < 0.55) m = Math.abs(pz) < KERB ? MAT.ROAD : MAT.LOAM;
      else if (dep > st.rockTop + (vnoise3(px * 0.05, 0, pz * 0.05, 3) - 0.5) * 2.4) m = MAT.ROCK;
      else if (dep > st.clayTop && dep < st.clayBot) m = MAT.CLAY;
      for (const g of st.gravel) if (dep > g.top && dep < g.bot && vnoise3(px * 0.09, py * 0.2, pz * 0.09, 5) > g.thresh) m = MAT.GRAVEL;
      for (const b of st.boulders) { const q = Math.hypot(px - b[0], (py - b[1]) * 1.3, pz - b[2]) + (n1 - 0.5) * 0.8; if (q < b[3]) m = MAT.ROCK; }
      // foundations: a band of brick round each building, a couple of metres deep
      for (const b of found) {
        const fd = b.kind === 'bank' ? 3.0 : 2.2;
        if (py < -fd || py > 0.2) continue;
        if (px > b.x0 - 0.1 && px < b.x1 + 0.1 && pz > b.z0 - 0.1 && pz < b.z1 + 0.1) {
          const e = Math.min(px - b.x0, b.x1 - px, pz - b.z0, b.z1 - pz);
          if (e < 0.5) m = MAT.BRICK;
        }
      }
      // water mains
      for (const p of L.mains) { if (Math.hypot(py - p.y, pz - p.z) < p.r + 0.12) m = MAT.PIPE; }
      // the cellar: a brick room
      const dc = sdBox(px, py, pz, cC[0], cC[1], cC[2], cH[0], cH[1], cH[2]);
      if (dc < 0.55 && dc > -0.1) m = MAT.BRICK;
      s = Math.min(s, dc);
      // the vault
      const dv = sdBox(px, py, pz, vC[0], vC[1], vC[2], vH[0], vH[1], vH[2]);
      if (dv < vt + 0.05 && dv > -0.1) m = vmat;
      s = Math.min(s, dv);
      if (x === 0 || y === 0 || z === 0 || x === NX - 1 || z === NZ - 1 || y >= NY - 2) s = -1;
      d[i] = Math.max(0, Math.min(255, Math.round((s / (2 * CELL) + 0.5) * 255)));
      d[i + 1] = m * 16; d[i + 2] = 0; d[i + 3] = 0;
    }
    // the stair hole up to the shop floor is not ground: the cellar's own stair mesh covers it
    this.flagList = new Int32Array(0); this.nFlag = 0;
    this.connect(true);
    // pipes in projection
    for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) {
      let pipe = 0; for (const p of L.mains) if (Math.abs(wy(y) - p.y) < p.r + 0.1) pipe = 255;
      projData[(x + y * NX) * 4 + 1] = pipe;
      let room = 0;
      const px = wx(x), py = wy(y);
      if (Math.abs(px - cC[0]) < cH[0] && Math.abs(py - cC[1]) < cH[1]) room = 255;
      if (Math.abs(px - vC[0]) < vH[0] && Math.abs(py - vC[1]) < vH[1]) room = 200;
      projData[(x + y * NX) * 4 + 3] = room;
    }
    projTex.needsUpdate = true;
    this.burst = [];
    this.vaultOpen = false;
    volTex.layerUpdates.clear(); volTex.needsUpdate = true;
    this.onDirty([0, 0, 0], [NX - 1, NY - 1, NZ - 1]);
  }

  inRoom(px, py, pz, pad = 0) {
    const r = (b) => Math.abs(px - b.c[0]) < b.h[0] + pad && Math.abs(py - b.c[1]) < b.h[1] + pad && Math.abs(pz - b.c[2]) < b.h[2] + pad;
    return r(this.cellarBox) ? 1 : r(this.vaultBox) ? 2 : 0;
  }

  // ---------------------------------------------------------------- edits
  _touch(x0, y0, z0, x1, y1, z1) {
    const lo = this.dirtyLo, hi = this.dirtyHi;
    lo[0] = Math.min(lo[0], x0); lo[1] = Math.min(lo[1], y0); lo[2] = Math.min(lo[2], z0);
    hi[0] = Math.max(hi[0], x1); hi[1] = Math.max(hi[1], y1); hi[2] = Math.max(hi[2], z1);
  }
  _box(a, b, r) {
    const pad = r + CELL * 1.5;
    return [
      Math.max(1, Math.floor((Math.min(a.x, b.x) - pad - OX) / CELL)), Math.max(1, Math.floor((Math.min(a.y, b.y) - pad - OY) / CELL)), Math.max(1, Math.floor((Math.min(a.z, b.z) - pad - OZ) / CELL)),
      Math.min(NX - 2, Math.ceil((Math.max(a.x, b.x) + pad - OX) / CELL)), Math.min(NY - 3, Math.ceil((Math.max(a.y, b.y) + pad - OY) / CELL)), Math.min(NZ - 2, Math.ceil((Math.max(a.z, b.z) + pad - OZ) / CELL)),
    ];
  }
  // op: { a, b, r, tool: 'pick' | 'drill' }. Bites the capsule a-b of radius r. Returns what happened.
  dig(op) {
    const [x0, y0, z0, x1, y1, z1] = this._box(op.a, op.b, op.r), d = this.d, rate = RATE[op.tool] || RATE.pick;
    const bax = op.b.x - op.a.x, bay = op.b.y - op.a.y, baz = op.b.z - op.a.z, bb = Math.max(1e-6, bax * bax + bay * bay + baz * baz);
    const res = { moved: 0, mats: new Float32Array(10), blocked: -1, crust: false, burst: null, opened: [] };
    let any = false;
    for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = wx(x) - op.a.x, py = wy(y) - op.a.y, pz = wz(z) - op.a.z;
      const t = Math.min(1, Math.max(0, (px * bax + py * bay + pz * baz) / bb));
      const dist = Math.hypot(px - bax * t, py - bay * t, pz - baz * t) - op.r;
      const brush = Math.min(1, Math.max(0, dist / (2 * CELL) + 0.5)) * 255;
      const i = idx(x, y, z) * 4, v = d[i];
      if (brush >= v) continue;
      if (wy(y) > -0.75) { res.crust = true; continue; }            // the street's crust: would open into the road
      const m = d[i + 1] >> 4, k = rate[m];
      if (k <= 0) { if (v > 140 && dist < 0) res.blocked = m; continue; }
      // a sample bitten below the surface is broken through: it goes all the way to the brush's own profile
      let nv = v - k; if (nv < 150) nv = brush;
      nv = Math.floor(Math.max(brush, nv) + 0.5);
      if (nv === v) continue;
      if (m === MAT.PIPE && !res.burst && nv < 170) res.burst = new THREE.Vector3(wx(x), wy(y), wz(z));
      res.moved += v - nv; res.mats[m] += v - nv;
      d[i] = nv; any = true;
      if (v >= 128 && nv < 128) { this.dug[i >> 2] = 1; res.opened.push(i >> 2); }
    }
    if (any) this._touch(x0, y0, z0, x1, y1, z1);
    res.moved = res.moved / 255 * CELL ** 3;
    return res;
  }
  // rubble pouring in: fill the capsule (only where it is open, so walls keep their stuff)
  fill(a, b, r, mat = MAT.RUBBLE) {
    const [x0, y0, z0, x1, y1, z1] = this._box(a, b, r), d = this.d;
    const bax = b.x - a.x, bay = b.y - a.y, baz = b.z - a.z, bb = Math.max(1e-6, bax * bax + bay * bay + baz * baz);
    let n = 0;
    for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = wx(x) - a.x, py = wy(y) - a.y, pz = wz(z) - a.z;
      const t = Math.min(1, Math.max(0, (px * bax + py * bay + pz * baz) / bb));
      const dist = Math.hypot(px - bax * t, py - bay * t, pz - baz * t) - r;
      const solid = Math.floor((1 - Math.min(1, Math.max(0, dist / (2 * CELL) + 0.5))) * 255);
      const i = idx(x, y, z) * 4;
      if (solid > d[i]) { if (d[i] < 128) d[i + 1] = mat * 16; d[i] = solid; n++; }
    }
    if (n) this._touch(x0, y0, z0, x1, y1, z1);
    return n;
  }
  // open a hole regardless of material (a ceiling giving way up into the street)
  carve(a, b, r) {
    const [x0, y0, z0, x1, y1, z1] = this._box(a, b, r), d = this.d;
    const bax = b.x - a.x, bay = b.y - a.y, baz = b.z - a.z, bb = Math.max(1e-6, bax * bax + bay * bay + baz * baz);
    for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = wx(x) - a.x, py = wy(y) - a.y, pz = wz(z) - a.z;
      const t = Math.min(1, Math.max(0, (px * bax + py * bay + pz * baz) / bb));
      const dist = Math.hypot(px - bax * t, py - bay * t, pz - baz * t) - r;
      const brush = Math.floor(Math.min(1, Math.max(0, dist / (2 * CELL) + 0.5)) * 255);
      const i = idx(x, y, z) * 4;
      if (brush < d[i]) d[i] = brush;
    }
    this._touch(x0, y0, z0, x1, y1, z1);
  }

  // which open samples are joined to the cellar (6-connected, below the street). Also the per-layer histogram
  // the water level is read from, and the side projection for the cutaway.
  connect(force = false) {
    const d = this.d, Q = this.queue, C = this.cellarBox.c;
    const old = this.flagList, nOld = this.nFlag;
    for (let k = 0; k < nOld; k++) d[old[k] * 4 + 2] = 1;
    const yTop = Math.floor((-0.3 - OY) / CELL);
    let head = 0, tail = 0;
    const seed = idx(ix(C[0]), iy(C[1]), iz(C[2]));
    const layers = new Uint8Array(NZ);
    const push = (i) => { const f = d[i * 4 + 2]; if (f === 255 || d[i * 4] >= 128) return; if (f !== 1) layers[Math.floor(i / SZ)] = 1; d[i * 4 + 2] = 255; Q[tail++] = i; };
    push(seed);
    this.hist.fill(0);
    let vault = false;
    const vb = this.vaultBox;
    while (head < tail) {
      const i = Q[head++];
      const x = i % NX, y = Math.floor(i / SY) % NY, z = Math.floor(i / SZ);
      this.hist[y]++;
      if (!vault && Math.abs(wx(x) - vb.c[0]) < vb.h[0] - 0.3 && Math.abs(wy(y) - vb.c[1]) < vb.h[1] - 0.2 && Math.abs(wz(z) - vb.c[2]) < vb.h[2] - 0.3) vault = true;
      if (x > 1) push(i - SX); if (x < NX - 2) push(i + SX);
      if (z > 1) push(i - SZ); if (z < NZ - 2) push(i + SZ);
      if (y > 1) push(i - SY); if (y < yTop) push(i + SY);
    }
    for (let k = 0; k < nOld; k++) { const i = old[k]; if (d[i * 4 + 2] === 1) { d[i * 4 + 2] = 0; layers[Math.floor(i / SZ)] = 1; } }
    this.flagList = Q.slice(0, tail); this.nFlag = tail; this.connected = tail;
    for (let z = 0; z < NZ; z++) if (layers[z] || force) volTex.addLayerUpdate(z);
    volTex.needsUpdate = true;
    // side projection (tunnels only, not the rooms, which are drawn as outlines)
    for (let i = 0; i < NX * NY; i++) projData[i * 4] = 0;
    for (let k = 0; k < tail; k++) {
      const i = Q[k], x = i % NX, y = Math.floor(i / SY) % NY;
      const o = (x + y * NX) * 4; projData[o] = Math.min(255, projData[o] + 60);
    }
    projTex.needsUpdate = true;
    const was = this.vaultOpen; this.vaultOpen = vault;
    return { vaultJustOpened: vault && !was };
  }

  // water: the network fills from its lowest layer up
  levelFor(vol) {
    const cv = CELL ** 3;
    let acc = 0;
    for (let y = 0; y < NY; y++) {
      const v = this.hist[y] * cv;
      if (v <= 0) { if (acc > 0 && acc >= vol) return wy(y) - CELL / 2; continue; }
      if (acc + v >= vol) return wy(y) - CELL / 2 + CELL * (vol - acc) / v;
      acc += v;
    }
    return wy(NY - 1);
  }
  volumeBelow(h) {
    const cv = CELL ** 3; let acc = 0;
    for (let y = 0; y < NY; y++) { const lo = wy(y) - CELL / 2; if (lo >= h) break; acc += this.hist[y] * cv * Math.min(1, (h - lo) / CELL); }
    return acc;
  }
  lowestOpen() { for (let y = 0; y < NY; y++) if (this.hist[y] > 0) return wy(y) - CELL / 2; return 0; }

  // push what changed to the GPU: the z slices touched, and the chunks to re-mesh
  flush() {
    const lo = this.dirtyLo, hi = this.dirtyHi;
    if (hi[0] < 0) return false;
    for (let z = Math.max(0, lo[2] - 1); z <= Math.min(NZ - 1, hi[2] + 1); z++) volTex.addLayerUpdate(z);
    volTex.needsUpdate = true;
    this.onDirty([lo[0] - 1, lo[1] - 1, lo[2] - 1], [hi[0] + 1, hi[1] + 1, hi[2] + 1]);
    lo[0] = lo[1] = lo[2] = 1e9; hi[0] = hi[1] = hi[2] = -1;
    return true;
  }

  // ---------------------------------------------------------------- CPU queries
  density(x, y, z) {
    const fx = (x - OX) / CELL, fy = (y - OY) / CELL, fz = (z - OZ) / CELL;
    if (fx < 0 || fy < 0 || fz < 0 || fx >= NX - 1 || fy >= NY - 1 || fz >= NZ - 1) return y < 0 ? 1 : 0;
    const i = fx | 0, j = fy | 0, k = fz | 0, u = fx - i, v = fy - j, w = fz - k, o = (i + j * NX + k * SZ) * 4, d = this.d, Y = NX * 4, Z = SZ * 4;
    const a = d[o] + (d[o + 4] - d[o]) * u, b = d[o + Y] + (d[o + Y + 4] - d[o + Y]) * u;
    const c = d[o + Z] + (d[o + Z + 4] - d[o + Z]) * u, e = d[o + Y + Z] + (d[o + Y + Z + 4] - d[o + Y + Z]) * u;
    const f = a + (b - a) * v, g = c + (e - c) * v;
    return (f + (g - f) * w) / 255;
  }
  matAt(x, y, z) { const i = ix(x), j = iy(y), k = iz(z); if (i < 0 || j < 0 || k < 0 || i >= NX || j >= NY || k >= NZ) return MAT.LOAM; return this.d[idx(i, j, k) * 4 + 1] >> 4; }
  densAt(i, j, k) { if (i < 0 || j < 0 || k < 0 || i >= NX || j >= NY || k >= NZ) return 255; return this.d[idx(i, j, k) * 4]; }
  connectedAt(x, y, z) { const i = ix(x), j = iy(y), k = iz(z); if (i < 0 || j < 0 || k < 0 || i >= NX || j >= NY || k >= NZ) return false; return this.d[idx(i, j, k) * 4 + 2] === 255; }
  gradient(x, y, z, out, e = 0.25) {
    return out.set(this.density(x + e, y, z) - this.density(x - e, y, z), this.density(x, y + e, z) - this.density(x, y - e, z), this.density(x, y, z + e) - this.density(x, y, z - e));
  }
  // distance to solid along a ray, or max
  ray(o, dir, max, step = 0.08, iso = 0.5) {
    for (let t = step; t <= max; t += step) if (this.density(o.x + dir.x * t, o.y + dir.y * t, o.z + dir.z * t) > iso) return t;
    return max;
  }
  // signed distance to the outside of the nearest water main (for collision)
  pipeDist(x, y, z) { let m = 99; for (const p of this.L.mains) m = Math.min(m, Math.hypot(y - p.y, z - p.z) - p.r); return m; }
}
