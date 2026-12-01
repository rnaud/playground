// Thornmeadow — the world: noise, ground, grass, flowers, trees, rocks, cliffs, water.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const HALF = 110;             // the map spans -HALF..HALF on x and z
export const PPU = 8;                // ground texels per world unit
export const START = { x: 0, z: 60 };
export const CAMP = { x: -7, z: 64 };
export const POND = { x: 40, z: 16, r: 11 };
export const CIRCLE = { x: -46, z: -6 };
export const ARENA = { x: 0, z: -82, r: 14 };
export const GATE = { x: 0, z: -63.8 };
export const CLIFF = { z0: -66, z1: -61.6, gap: 2.2 };
export const DIG_SPOTS = [{ x: 22, z: 44 }, { x: -30, z: 30 }, { x: 58, z: -40 }, { x: -60, z: -40 }];
const PATHS = [
  [[0, 112], [0, 72], [-4, 52], [2, 28], [-3, 2], [4, -24], [0, -46], [0, -64], [0, -76]],
  [[-3, 2], [-18, -2], [-32, -6], [-40, -6]],
  [[2, 28], [16, 24], [27, 20]],
  [[4, -24], [24, -30], [44, -32]],
];

// ---------- noise ----------
export function hash2(x, z) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(z | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function vnoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash2(xi, zi), b = hash2(xi + 1, zi), c = hash2(xi, zi + 1), d = hash2(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, z, oct = 4) {
  let s = 0, a = 0.5, f = 1, n = 0;
  for (let i = 0; i < oct; i++) { s += a * vnoise(x * f + i * 17.3, z * f - i * 9.1); n += a; a *= 0.5; f *= 2.03; }
  return s / n;
}
export function rng(seed) {
  return () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const dist = (x, z, p) => Math.hypot(x - p.x, z - p.z);

function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz;
  const t = l ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l)) : 0;
  return Math.hypot(px - ax - t * dx, pz - az - t * dz);
}
function pathDistExact(x, z) {
  let d = 1e9;
  for (const pl of PATHS) for (let i = 0; i < pl.length - 1; i++) d = Math.min(d, segDist(x, z, pl[i][0], pl[i][1], pl[i + 1][0], pl[i + 1][1]));
  return d;
}
// Path distance sampled from a coarse field (2 cells per unit), bilinear.
const PF = 2, PN = HALF * 2 * PF + 1;
const pathField = new Float32Array(PN * PN);
for (let j = 0; j < PN; j++) for (let i = 0; i < PN; i++) pathField[j * PN + i] = pathDistExact(i / PF - HALF, j / PF - HALF);
export function pathDist(x, z) {
  const fx = Math.min(PN - 1.001, Math.max(0, (x + HALF) * PF)), fz = Math.min(PN - 1.001, Math.max(0, (z + HALF) * PF));
  const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, o = j * PN + i;
  return (pathField[o] * (1 - u) + pathField[o + 1] * u) * (1 - v) + (pathField[o + PN] * (1 - u) + pathField[o + PN + 1] * u) * v;
}
export const mottle = (x, z) => fbm(x * 0.045, z * 0.045, 3);
const flowerPatch = (x, z) => fbm(x * 0.07 + 40, z * 0.07 - 12, 3);
const inCliff = (x, z) => z > CLIFF.z0 - 1.5 && z < CLIFF.z1 + 1.5;
const northForest = (x, z) => z < CLIFF.z0 - 1 && dist(x, z, ARENA) > ARENA.r + 2 && !(Math.abs(x) < 4 && z > ARENA.z + ARENA.r - 2);
export function edgeDist(x, z) { return HALF - Math.max(Math.abs(x), Math.abs(z)); }

// ---------- shared shader patch: world position, cloud shadows, wind ----------
export const U = { uTime: { value: 0 }, uPlayer: { value: new THREE.Vector3() } };
export const CLOUD_GLSL = /* glsl */`
float h21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
float cloudShade(vec2 p){
  // patches about a quarter of the view across, drifting slowly; soft edges, gentle depth
  p = p*0.055 + vec2(uTime*0.035, uTime*0.012);
  float n = vn(p)*0.6 + vn(p*2.03+3.7)*0.28 + vn(p*4.1-1.3)*0.12;
  return mix(0.6, 1.0, smoothstep(0.32, 0.62, n));
}`;
export function patch(mat, sway = false) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.uTime; sh.uniforms.uPlayer = U.uPlayer;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uTime; uniform vec3 uPlayer; varying vec3 vWorld;\n${sway ? 'attribute float aSway;' : ''}`)
      .replace('#include <project_vertex>', `
        vec4 mvPosition = vec4( transformed, 1.0 );
        #ifdef USE_INSTANCING
          mvPosition = instanceMatrix * mvPosition;
        #endif
        vec4 wp = modelMatrix * mvPosition;
        ${sway ? `
        float ph = wp.x*0.33 + wp.z*0.21;
        float gust = smoothstep(0.2, 0.95, sin(uTime*0.45 + wp.x*0.045 - wp.z*0.03)*0.5+0.5);
        float wave = sin(uTime*1.6 + ph)*0.65 + sin(uTime*3.1 + ph*2.4)*0.25;
        wp.x += aSway * (0.05 + 0.16*gust) * wave;
        wp.z += aSway * 0.05 * wave;
        vec2 dp = wp.xz - uPlayer.xz; float dl = length(dp);
        float push = (1.0 - smoothstep(0.25, 1.15, dl)) * aSway;
        wp.xz += (dp / max(dl, 0.001)) * push * 0.38;
        wp.y -= push * 0.18;` : ''}
        vWorld = wp.xyz;
        mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uTime; varying vec3 vWorld;\n${CLOUD_GLSL}`)
      .replace('#include <aomap_fragment>', `reflectedLight.directDiffuse *= cloudShade(vWorld.xz);\n#include <aomap_fragment>`);
    if (sway) sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
  };
  mat.customProgramCacheKey = () => (sway ? 'tm-sway' : 'tm-world');
  return mat;
}
export function lambert(color, opts = {}) {
  return patch(new THREE.MeshLambertMaterial({ color, ...opts }));
}

const C = (r, g, b) => new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);

// ---------- collision grid ----------
export class Colliders {
  constructor() { this.cells = new Map(); this.S = 6; }
  key(i, j) { return i * 10007 + j; }
  add(c) {
    const r = c.r ?? 0;
    const x0 = c.r != null ? c.x - r : c.x0, x1 = c.r != null ? c.x + r : c.x1;
    const z0 = c.r != null ? c.z - r : c.z0, z1 = c.r != null ? c.z + r : c.z1;
    for (let i = Math.floor(x0 / this.S); i <= Math.floor(x1 / this.S); i++)
      for (let j = Math.floor(z0 / this.S); j <= Math.floor(z1 / this.S); j++) {
        const k = this.key(i, j); if (!this.cells.has(k)) this.cells.set(k, []); this.cells.get(k).push(c);
      }
    return c;
  }
  near(x, z, out) {
    out.length = 0;
    const i0 = Math.floor((x - 2) / this.S), i1 = Math.floor((x + 2) / this.S), j0 = Math.floor((z - 2) / this.S), j1 = Math.floor((z + 2) / this.S);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const a = this.cells.get(this.key(i, j)); if (a) for (const c of a) if (!out.includes(c)) out.push(c); }
    return out;
  }
}
const nearBuf = [];
// Push a circle entity out of static colliders. Returns true if it touched anything.
export function resolve(ent, cols, extra) {
  let hit = false;
  const list = cols.near(ent.x, ent.z, nearBuf);
  const test = (c) => {
    if (c.off) return;
    let px, pz;
    if (c.r != null) { px = c.x; pz = c.z; } else { px = Math.max(c.x0, Math.min(c.x1, ent.x)); pz = Math.max(c.z0, Math.min(c.z1, ent.z)); }
    let dx = ent.x - px, dz = ent.z - pz; const d = Math.hypot(dx, dz), min = ent.r + (c.r ?? 0);
    if (d < min) {
      if (d < 1e-5) { dx = 0; dz = 1; } else { dx /= d; dz /= d; }
      ent.x = px + dx * min; ent.z = pz + dz * min; hit = true;
    }
  };
  for (const c of list) test(c);
  if (extra) for (const c of extra) if (Math.abs(c.x - ent.x) < 3 && Math.abs(c.z - ent.z) < 3) test(c);
  const lim = HALF - 1;
  if (Math.abs(ent.x) > lim) { ent.x = Math.sign(ent.x) * lim; hit = true; }
  if (Math.abs(ent.z) > lim) { ent.z = Math.sign(ent.z) * lim; hit = true; }
  return hit;
}

// ---------- ground ----------
export function buildGround(scene) {
  const S = HALF * 2 * PPU;
  const cv = document.createElement('canvas'); cv.width = cv.height = S;
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(S, S), d = img.data;
  // Coarse mottle field (1 sample per unit), bilinear in the loop.
  const MN = HALF * 2 + 2, mf = new Float32Array(MN * MN);
  for (let j = 0; j < MN; j++) for (let i = 0; i < MN; i++) mf[j * MN + i] = mottle(i - HALF, j - HALF);
  const dark = [54, 90, 50], mid = [66, 106, 60], light = [82, 120, 66];
  const dirt = [120, 104, 70], dirtL = [150, 130, 88], sand = [168, 152, 106], mud = [70, 74, 52], stone = [116, 112, 100], mortar = [74, 72, 64];
  const mix = (a, b, t, o) => { o[0] = a[0] + (b[0] - a[0]) * t; o[1] = a[1] + (b[1] - a[1]) * t; o[2] = a[2] + (b[2] - a[2]) * t; return o; };
  const col = [0, 0, 0], tmp = [0, 0, 0];
  for (let py = 0; py < S; py++) {
    const z = py / PPU - HALF;
    for (let px = 0; px < S; px++) {
      const x = px / PPU - HALF;
      const fx = x + HALF, fz = z + HALF, i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, o = j * MN + i;
      const m = (mf[o] * (1 - u) + mf[o + 1] * u) * (1 - v) + (mf[o + MN] * (1 - u) + mf[o + MN + 1] * u) * v;
      const f = hash2(px, py) * 0.5 + vnoise(x * 1.6, z * 1.6) * 0.5;
      const t = Math.min(1, Math.max(0, (m - 0.3) * 2.4)) * 0.85 + f * 0.18;
      if (t < 0.5) mix(dark, mid, t * 2, col); else mix(mid, light, (t - 0.5) * 2, col);
      // paths
      const pd = pathDist(x, z) + (vnoise(x * 0.9, z * 0.9) - 0.5) * 0.9;
      if (pd < 1.7) { mix(dirt, dirtL, f, tmp); mix(col, tmp, smooth(1.7, 0.8, pd) * (0.75 + f * 0.25), col); }
      // pond shore
      const dp = dist(x, z, POND) - POND.r + (vnoise(x * 0.7, z * 0.7) - 0.5) * 1.2;
      if (dp < 1.6) { mix(col, sand, smooth(1.6, 0.2, dp), col); if (dp < 0) mix(col, mud, smooth(0, -2, dp), col); }
      // arena: worn earth and flagstones
      const da = dist(x, z, ARENA);
      if (da < ARENA.r + 1) {
        mix(dirt, dirtL, f, tmp); mix(col, tmp, smooth(ARENA.r + 1, ARENA.r - 4, da) * 0.65, col);
        if (da < 6.5) {
          const gx = x / 1.6 + (Math.floor(z / 1.6) % 2) * 0.5, gz = z / 1.6;
          const edge = Math.min(Math.abs(gx - Math.round(gx)), Math.abs(gz - Math.round(gz)));
          mix(stone, mortar, edge < 0.07 ? 1 : 0, tmp); tmp[0] += (hash2(Math.floor(gx), Math.floor(gz)) - 0.5) * 18;
          mix(col, tmp, smooth(6.5, 5.5, da), col);
        }
      }
      // camp ring
      const dc = Math.hypot(x - CAMP.x - 1.6, z - CAMP.z);
      if (dc < 3) mix(col, dc < 0.9 ? [40, 36, 32] : dirt, smooth(3, 1.6, dc), col);
      // cliff base shadow
      if (z > CLIFF.z1 && z < CLIFF.z1 + 2.2) mix(col, [30, 50, 28], smooth(CLIFF.z1 + 2.2, CLIFF.z1, z) * 0.5, col);
      const k = (py * S + px) * 4;
      d[k] = col[0]; d[k + 1] = col[1]; d[k + 2] = col[2]; d[k + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  // Specks of bare earth, like little dashes between the tufts.
  const R = rng(7);
  for (let n = 0; n < HALF * HALF * 1.6; n++) {
    const x = (R() * 2 - 1) * HALF, z = (R() * 2 - 1) * HALF;
    if (pathDist(x, z) < 1.4 || dist(x, z, POND) < POND.r + 1) continue;
    const px = Math.floor((x + HALF) * PPU), py = Math.floor((z + HALF) * PPU);
    const b = R();
    ctx.fillStyle = b < 0.6 ? 'rgba(196,178,122,0.75)' : b < 0.85 ? 'rgba(160,150,100,0.6)' : 'rgba(26,52,24,0.6)';
    ctx.fillRect(px, py, R() < 0.5 ? 3 : 2, 1);
    if (R() < 0.3) ctx.fillRect(px + 1, py - 1, 1, 1);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false;
  const geo = new THREE.PlaneGeometry(HALF * 2, HALF * 2); geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, lambert(0xffffff, { map: tex }));
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

// ---------- grass ----------
// A tuft is a low, wide clump of short blades that face the camera, so at low resolution it
// reads like the reference: a dithered blob of 1-pixel strokes, dark at the root, olive to pale at the tips.
function tuftGeometry(seed, blades, hMin, hMax, tips, base, spread = 0.5) {
  const R = rng(seed), pos = [], col = [], sw = [], nor = [];
  for (let i = 0; i < blades; i++) {
    const a = R() * Math.PI * 2, rr = Math.pow(R(), 0.7) * spread;
    const bx = Math.cos(a) * rr, bz = Math.sin(a) * rr * 0.7;
    // shorter blades towards the rim make a rounded clump
    const h = (hMin + R() * (hMax - hMin)) * (1 - 0.4 * rr / spread), w = 0.045 + R() * 0.025;
    const pa = (R() - 0.5) * 0.7, px = Math.cos(pa) * w, pz = Math.sin(pa) * w;
    const lean = 0.03 + R() * 0.07, lx = Math.cos(a) * lean, lz = Math.sin(a) * lean;
    const r = R(), tip = tips[r < 0.34 ? 0 : r < 0.74 ? 1 : 2].clone().multiplyScalar(0.92 + R() * 0.16);
    // a square-ended strip: dark root, then the tip colour over the top two thirds
    const rows = [[0, 0, base], [0.42, 0.7, tip], [1, 1.8, tip]];
    for (let k = 0; k < 2; k++) {
      const [f0, s0, c0] = rows[k], [f1, s1, c1] = rows[k + 1];
      const y0 = h * f0, y1 = h * f1, x0 = bx + lx * f0, z0 = bz + lz * f0, x1 = bx + lx * f1, z1 = bz + lz * f1;
      const P = [[x0 - px, y0, z0 - pz, c0, s0 * h], [x0 + px, y0, z0 + pz, c0, s0 * h], [x1 + px, y1, z1 + pz, c1, s1 * h], [x1 - px, y1, z1 - pz, c1, s1 * h]];
      for (const j of [0, 1, 2, 0, 2, 3]) { const q = P[j]; pos.push(q[0], q[1], q[2]); col.push(q[3].r, q[3].g, q[3].b); sw.push(q[4]); nor.push(0, 1, 0); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aSway', new THREE.Float32BufferAttribute(sw, 1));
  return g;
}

// A cluster of stemless "+" flowers facing the camera, each 3 pixels across, colours mixed within the cluster.
function flowerGeometry(seed, palette) {
  const R = rng(seed), pos = [], col = [], sw = [], nor = [];
  const quad = (cx, cy, cz, ux, vy, c, s) => {
    // u along x, v up the screen (perpendicular to the view direction)
    const vyy = vy * 0.6, vz = -vy * 0.8;
    const p = [[cx - ux, cy - vyy, cz - vz], [cx + ux, cy - vyy, cz - vz], [cx + ux, cy + vyy, cz + vz], [cx - ux, cy + vyy, cz + vz]];
    for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(...p[k]); col.push(c.r, c.g, c.b); sw.push(s); nor.push(0, 1, 0); }
  };
  const n = 3 + Math.floor(R() * 5);
  // flowers in a loose line or clump, about 3-4 pixels apart
  let x = (R() - 0.5) * 0.3, z = (R() - 0.5) * 0.3; const dir = R() * Math.PI * 2;
  for (let i = 0; i < n; i++) {
    const h = 0.14 + R() * 0.12, c = palette[Math.floor(R() * palette.length)].clone().multiplyScalar(1.1 + R() * 0.15);
    const arm = 0.115, bar = 0.042;
    quad(x, h, z, arm, bar, c, h * 1.5);
    quad(x, h, z, bar, arm, c, h * 1.5);
    const t = dir + (R() - 0.5) * 2.2, step = 0.26 + R() * 0.14;
    x += Math.cos(t) * step; z += Math.sin(t) * step * 0.8;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aSway', new THREE.Float32BufferAttribute(sw, 1));
  return g;
}

export function grassBlocked(x, z) {
  return pathDist(x, z) < 1.25 || dist(x, z, POND) < POND.r + 0.3 || dist(x, z, ARENA) < 6.2 ||
    Math.hypot(x - CAMP.x - 1.6, z - CAMP.z) < 2.6 || inCliff(x, z) || edgeDist(x, z) < 7 || northForest(x, z);
}

const CH = 22;
export function buildGrass(scene) {
  const mat = patch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), true);
  const tips = [C(54, 94, 40), C(98, 140, 54), C(146, 180, 70)];
  const geo = tuftGeometry(3, 26, 0.2, 0.44, tips, C(30, 60, 28), 0.56);
  const reedGeo = tuftGeometry(11, 10, 0.7, 1.25, [C(60, 96, 46), C(96, 132, 60), C(124, 154, 74)], C(34, 60, 30), 0.35);
  const R = rng(42);
  const chunks = new Map();
  const add = (x, z, s, kind) => {
    const k = Math.floor((x + HALF) / CH) * 100 + Math.floor((z + HALF) / CH) + (kind ? 10000 : 0);
    if (!chunks.has(k)) chunks.set(k, { kind, list: [] });
    chunks.get(k).list.push({ x, z, s, rot: (R() - 0.5) * 0.9, tint: R(), cut: false });
  };
  const sp = 0.78;
  for (let z = -HALF; z < HALF; z += sp) for (let x = -HALF; x < HALF; x += sp) {
    const px = x + (R() - 0.5) * sp * 1.1, pz = z + (R() - 0.5) * sp * 1.1;
    const dp = dist(px, pz, POND);
    if (dp > POND.r - 0.4 && dp < POND.r + 1.4 && R() < 0.55) { add(px, pz, 0.8 + R() * 0.5, 1); continue; }
    if (grassBlocked(px, pz)) continue;
    const m = mottle(px, pz), clump = vnoise(px * 0.42, pz * 0.42);
    let p = 0.19 + (1 - m) * 0.45 + (clump - 0.5) * 1.2;
    if (dist(px, pz, ARENA) < ARENA.r) p *= 0.35;
    if (pathDist(px, pz) < 2.4) p *= 0.5;
    if (R() < p) add(px, pz, 0.8 + R() * 0.45, 0);
  }
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3(), c = new THREE.Color();
  const list = [];
  for (const ch of chunks.values()) {
    const mesh = new THREE.InstancedMesh(ch.kind ? reedGeo : geo, mat, ch.list.length);
    ch.list.forEach((t, i) => {
      e.set(0, t.rot, 0); q.setFromEuler(e); v.set(t.x, 0, t.z); sc.set(t.s, t.s, t.s);
      mesh.setMatrixAt(i, m4.compose(v, q, sc));
      const b = 0.86 + t.tint * 0.24; c.setRGB(b, b, b * 0.94); mesh.setColorAt(i, c);
    });
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    scene.add(mesh);
    ch.mesh = mesh; list.push(ch);
  }
  // Cut tufts in a circle; returns positions of what was cut.
  function cut(x, z, r) {
    const out = [];
    for (const ch of list) {
      if (ch.kind) continue;
      const bs = ch.mesh.boundingSphere;
      if (Math.hypot(bs.center.x - x, bs.center.z - z) > bs.radius + r) continue;
      let dirty = false;
      ch.list.forEach((t, i) => {
        if (t.cut || Math.hypot(t.x - x, t.z - z) > r) return;
        t.cut = true; dirty = true; out.push(t);
        e.set(0, t.rot, 0); q.setFromEuler(e); v.set(t.x, 0, t.z); sc.set(t.s * 1.1, t.s * 0.22, t.s * 1.1);
        ch.mesh.setMatrixAt(i, m4.compose(v, q, sc));
      });
      if (dirty) ch.mesh.instanceMatrix.needsUpdate = true;
    }
    return out;
  }
  return { cut, count: list.reduce((a, ch) => a + ch.list.length, 0) };
}

export function buildFlowers(scene) {
  const mat = patch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), true);
  const warm = [C(246, 200, 52), C(250, 214, 72), C(244, 238, 210), C(240, 186, 44)];
  const cool = [C(232, 130, 166), C(126, 132, 226), C(146, 122, 218), C(238, 158, 188)];
  const kinds = [];
  for (let k = 0; k < 4; k++) kinds.push({ geo: flowerGeometry(5 + k, warm), pts: [] }, { geo: flowerGeometry(50 + k, cool), pts: [] });
  const R = rng(99);
  for (let z = -HALF; z < HALF; z += 0.8) for (let x = -HALF; x < HALF; x += 0.8) {
    const px = x + (R() - 0.5) * 0.8, pz = z + (R() - 0.5) * 0.8;
    if (grassBlocked(px, pz) || dist(px, pz, ARENA) < ARENA.r) continue;
    const f = flowerPatch(px, pz);
    const p = f > 0.6 ? 0.5 : f > 0.55 ? 0.12 : 0.007;
    if (R() >= p) continue;
    // each patch has a dominant palette, with the odd cluster of the other
    const warmPatch = vnoise(px * 0.05 - 7, pz * 0.05 + 3) > 0.36;
    const warmHere = R() < 0.85 ? warmPatch : !warmPatch;
    kinds[Math.floor(R() * 4) * 2 + (warmHere ? 0 : 1)].pts.push({ x: px, z: pz });
  }
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3(), c = new THREE.Color();
  for (const k of kinds) {
    const mesh = new THREE.InstancedMesh(k.geo, mat, k.pts.length);
    k.pts.forEach((p, i) => {
      // no yaw: the little crosses must keep facing the camera
      const s = 0.95 + R() * 0.15, flip = R() < 0.5 ? -1 : 1;
      mesh.setMatrixAt(i, m4.compose(v.set(p.x, 0, p.z), q, sc.set(s * flip, s, s)));
      const b = 0.92 + R() * 0.12; mesh.setColorAt(i, c.setRGB(b, b, b));
    });
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    scene.add(mesh);
  }
}

// ---------- trees, rocks, cliffs, water ----------
export function buildProps(scene, cols) {
  const R = rng(1234);
  const trees = [];
  const okTree = (x, z) => !(pathDist(x, z) < 2.5 || dist(x, z, ARENA) < ARENA.r + 1.5 || dist(x, z, POND) < POND.r + 2 || inCliff(x, z) || Math.hypot(x - CAMP.x, z - CAMP.z) < 7 ||
    dist(x, z, CIRCLE) < 11 || Math.hypot(x - START.x, z - START.z) < 6);
  for (let z = -HALF + 1; z < HALF; z += 3.1) for (let x = -HALF + 1; x < HALF; x += 3.1) {
    const px = x + (R() - 0.5) * 2.4, pz = z + (R() - 0.5) * 2.4;
    if (!okTree(px, pz)) continue;
    const ed = edgeDist(px, pz);
    const grove = fbm(px * 0.06 + 9, pz * 0.06 - 4, 3) > 0.7 && ed > 8 && pathDist(px, pz) > 6;
    if (ed < 12 + vnoise(px * 0.2, pz * 0.2) * 5 || northForest(px, pz) || (grove && R() < 0.55)) trees.push({ x: px, z: pz, s: 0.75 + R() * 0.45, rot: R() * 6.28, t: R() });
  }
  const trunkGeo = new THREE.BoxGeometry(0.42, 1.5, 0.42); trunkGeo.translate(0, 0.75, 0);
  const blobs = [[0, 2.45, 0, 1.45], [0.65, 3.25, 0.2, 1.0], [-0.55, 3.0, -0.35, 0.95], [0.1, 3.75, -0.1, 0.7]].map(([x, y, z, r]) => {
    const g = new THREE.IcosahedronGeometry(r, 0); g.translate(x, y, z); return g;
  });
  const canopyGeo = mergeGeometries(blobs);
  const trunks = new THREE.InstancedMesh(trunkGeo, lambert(0x5b4130), trees.length);
  const canopy = new THREE.InstancedMesh(canopyGeo, lambert(0xffffff, { flatShading: true }), trees.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
  const greens = [C(46, 92, 40), C(56, 104, 44), C(40, 80, 38), C(66, 112, 46)];
  trees.forEach((t, i) => {
    e.set(0, t.rot, 0); q.setFromEuler(e);
    m4.compose(v.set(t.x, 0, t.z), q, sc.set(t.s, t.s, t.s));
    trunks.setMatrixAt(i, m4); canopy.setMatrixAt(i, m4);
    canopy.setColorAt(i, greens[Math.floor(t.t * greens.length)]);
    cols.add({ x: t.x, z: t.z, r: 0.5 * t.s });
  });
  for (const m of [trunks, canopy]) { m.castShadow = true; m.receiveShadow = true; m.computeBoundingSphere(); scene.add(m); }

  // rocks
  const rocks = [];
  for (let n = 0; n < 70; n++) {
    let x, z, tries = 0;
    do { x = (R() * 2 - 1) * (HALF - 14); z = (R() * 2 - 1) * (HALF - 14); tries++; } while (tries < 20 && (grassBlocked(x, z) || pathDist(x, z) < 3 || dist(x, z, CIRCLE) < 10 || Math.hypot(x - START.x, z - START.z) < 8));
    rocks.push({ x, z, s: 0.5 + R() * 0.9, sy: 0.55 + R() * 0.4, rot: R() * 6.28 });
  }
  for (let n = 0; n < 14; n++) { const a = R() * 6.28, r = POND.r + 0.5 + R() * 1.5; rocks.push({ x: POND.x + Math.cos(a) * r, z: POND.z + Math.sin(a) * r, s: 0.4 + R() * 0.5, sy: 0.6, rot: R() * 6 }); }
  const rockGeo = new THREE.DodecahedronGeometry(0.7, 0);
  const rockMesh = new THREE.InstancedMesh(rockGeo, lambert(0xffffff, { flatShading: true }), rocks.length);
  rocks.forEach((r, i) => {
    e.set(R() * 0.4, r.rot, R() * 0.4); q.setFromEuler(e);
    rockMesh.setMatrixAt(i, m4.compose(v.set(r.x, 0.15 * r.s, r.z), q, sc.set(r.s, r.s * r.sy, r.s * 1.1)));
    const g = 0.5 + R() * 0.12; rockMesh.setColorAt(i, C(150 * g * 1.6, 146 * g * 1.6, 134 * g * 1.6));
    cols.add({ x: r.x, z: r.z, r: 0.6 * r.s });
  });
  rockMesh.castShadow = rockMesh.receiveShadow = true; scene.add(rockMesh);

  // cliff wall across the north with a gap for the shrine gate
  const rockM = lambert(0x7b766a, { flatShading: true }), rockDark = lambert(0x645f55, { flatShading: true }), topM = lambert(0x4b7f3a);
  const boxG = new THREE.BoxGeometry(1, 1, 1);
  for (let x = -HALF; x < HALF; x += 3) {
    const cx = x + 1.5;
    if (Math.abs(cx) < CLIFF.gap + 1.5) continue;
    const h = 2.8 + R() * 1.4, d = 3.4 + R() * 1.0, zc = (CLIFF.z0 + CLIFF.z1) / 2 + (R() - 0.5) * 0.6;
    const b = new THREE.Mesh(boxG, R() < 0.5 ? rockM : rockDark); b.scale.set(3.05, h, d); b.position.set(cx, h / 2, zc);
    const t = new THREE.Mesh(boxG, topM); t.scale.set(3.1, 0.3, d + 0.1); t.position.set(cx, h + 0.1, zc);
    // a ledge stone at the foot
    if (R() < 0.6) { const l = new THREE.Mesh(boxG, rockDark); const lh = 0.6 + R() * 0.8; l.scale.set(1 + R() * 1.5, lh, 1.2); l.position.set(cx + (R() - 0.5) * 1.5, lh / 2, zc + d / 2 + 0.3); l.castShadow = l.receiveShadow = true; scene.add(l); }
    for (const m of [b, t]) { m.castShadow = m.receiveShadow = true; scene.add(m); }
  }
  cols.add({ x0: -HALF, x1: -2.05, z0: CLIFF.z0 - 0.3, z1: CLIFF.z1 + 0.5 });
  cols.add({ x0: 2.05, x1: HALF, z0: CLIFF.z0 - 0.3, z1: CLIFF.z1 + 0.5 });

  // arena pillars
  const pillarM = lambert(0x8d877b, { flatShading: true });
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + k * Math.PI / 2, px = ARENA.x + Math.cos(a) * 8, pz = ARENA.z + Math.sin(a) * 8;
    const h = 2.4 + R() * 1.4;
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.85, h, 6), pillarM); p.position.set(px, h / 2, pz);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.35, 6), pillarM); cap.position.set(px, h + 0.17, pz); cap.rotation.z = (R() - 0.5) * 0.2;
    for (const m of [p, cap]) { m.castShadow = m.receiveShadow = true; scene.add(m); }
    cols.add({ x: px, z: pz, r: 0.85, pillar: true });
  }

  // pond
  const water = new THREE.Mesh(new THREE.CircleGeometry(POND.r + 0.2, 48), new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uC: { value: new THREE.Vector3(POND.x, POND.r, POND.z) } },
    vertexShader: `varying vec3 vWorld; void main(){ vec4 w = modelMatrix*vec4(position,1.0); vWorld=w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform float uTime; uniform vec3 uC; varying vec3 vWorld; ${CLOUD_GLSL}
      void main(){
        vec2 p = vWorld.xz; float d = length(p - uC.xz) / uC.y;
        d += (vn(p*0.7)-0.5)*0.1;
        if (d > 1.0) discard;
        float n = vn(p*0.55 + vec2(uTime*0.25, uTime*0.12)) + vn(p*1.3 - vec2(uTime*0.2, -uTime*0.15))*0.5;
        vec3 deep = vec3(0.025,0.11,0.16), shallow = vec3(0.09,0.28,0.30);
        vec3 col = mix(deep, shallow, smoothstep(0.55, 0.98, d));
        col += vec3(0.02,0.04,0.04) * floor(n*3.0);
        float sp = step(1.36, n + 0.1*sin(uTime*2.3 + p.x*1.7));
        col += sp * vec3(0.35,0.42,0.38);
        float rim = smoothstep(0.9, 1.0, d) * (0.6 + 0.4*sin(uTime*1.8 - d*40.0));
        col = mix(col, vec3(0.45,0.55,0.45), rim*0.45);
        col *= mix(0.6, 1.0, cloudShade(p));
        gl_FragColor = vec4(col, 1.0);
      }`,
  }));
  water.rotation.x = -Math.PI / 2; water.position.set(POND.x, 0.04, POND.z); scene.add(water);
  cols.add({ x: POND.x, z: POND.z, r: POND.r - 0.5 });
  const padM = lambert(0x4f8a3a);
  for (let n = 0; n < 9; n++) {
    const a = R() * 6.28, r = POND.r * (0.35 + R() * 0.5);
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.35 + R() * 0.2, 0.35, 0.04, 7), padM);
    pad.position.set(POND.x + Math.cos(a) * r, 0.07, POND.z + Math.sin(a) * r); pad.receiveShadow = true; scene.add(pad);
    if (R() < 0.4) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.14), lambert(0xf2b8d0)); f.position.copy(pad.position).y += 0.08; scene.add(f); }
  }
  return { trees, rocks };
}

// Bushes you can cut. Returns their state list.
export function buildBushes(scene) {
  const R = rng(77), list = [];
  const geo = new THREE.IcosahedronGeometry(0.55, 0);
  const m1 = lambert(0x2f6a2c, { flatShading: true }), m2 = lambert(0x3a7a30, { flatShading: true });
  // along paths
  for (const pl of PATHS) for (let i = 0; i < pl.length - 1; i++) {
    const [ax, az] = pl[i], [bx, bz] = pl[i + 1], len = Math.hypot(bx - ax, bz - az);
    for (let s = 3; s < len; s += 5 + R() * 6) {
      const t = s / len, nx = -(bz - az) / len, nz = (bx - ax) / len, side = R() < 0.5 ? -1 : 1, off = 2.4 + R() * 1.6;
      const x = ax + (bx - ax) * t + nx * off * side, z = az + (bz - az) * t + nz * off * side;
      if (inCliff(x, z) || edgeDist(x, z) < 12 || Math.hypot(x - CAMP.x, z - CAMP.z) < 6 || dist(x, z, ARENA) < ARENA.r + 1 || Math.abs(z - START.z) < 3 && Math.abs(x) < 4) continue;
      if (R() < 0.55) list.push({ x, z });
    }
  }
  // clusters near forest edges
  for (let n = 0; n < 40; n++) {
    const a = R() * 6.28, rr = HALF - 15 - R() * 4;
    const x = Math.max(-rr, Math.min(rr, Math.cos(a) * 140)), z = Math.max(-rr, Math.min(rr, Math.sin(a) * 140));
    if (z < CLIFF.z1 + 3) continue;
    for (let k = 0; k < 3; k++) list.push({ x: x + (R() - 0.5) * 3, z: z + (R() - 0.5) * 3 });
  }
  for (let k = 0; k < 6; k++) { const a = k / 6 * 6.28 + 0.4; list.push({ x: CIRCLE.x + Math.cos(a) * 9.5, z: CIRCLE.z + Math.sin(a) * 9.5 }); }
  for (const b of list) {
    const g = new THREE.Group();
    const s = 0.8 + R() * 0.35;
    for (let k = 0; k < 3; k++) {
      const m = new THREE.Mesh(geo, k === 2 ? m2 : m1);
      m.position.set((R() - 0.5) * 0.5, 0.35 + k * 0.12, (R() - 0.5) * 0.5); m.scale.setScalar(s * (k === 2 ? 0.75 : 1)); m.rotation.y = R() * 6;
      m.castShadow = m.receiveShadow = true; g.add(m);
    }
    g.position.set(b.x, 0, b.z); scene.add(g);
    b.mesh = g; b.r = 0.6; b.alive = true;
  }
  return list;
}
