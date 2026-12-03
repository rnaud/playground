// Colossus: the Lanternback. A procedurally built, procedurally skinned, procedurally animated
// six-legged grazer. One Skeleton of 55 hand-driven bones (31 spine + 6 x 4 leg) deforms the hide,
// the fur shells and the fur fins; an analytic capsule proxy of the same bones gives the climber
// something exact to stand on.
import * as THREE from 'three';
import { Gait, LEG, STAND } from './gait.js';
import { furUniforms, makeFurTexture, makeHideMaterial, makeFurMaterial } from './fur.js';
import { vnoise, mulberry } from './world.js';

const NS = 31, SEG = 3;                 // spine bones every 3 m, z = -45 .. 45 in bind space
const zOf = (i) => -45 + i * SEG;
const GN = [10, 15, 20];                // girdle spine nodes (hind, mid, front)
const RING = 56, LRING = 22;
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const gauss = (x) => Math.exp(-x * x);
const wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// monotone cubic through (x, y) keys
function profile(keys) {
  const n = keys.length, m = new Array(n).fill(0);
  for (let i = 1; i < n - 1; i++) {
    const a = (keys[i][1] - keys[i - 1][1]) / (keys[i][0] - keys[i - 1][0]);
    const b = (keys[i + 1][1] - keys[i][1]) / (keys[i + 1][0] - keys[i][0]);
    m[i] = a * b <= 0 ? 0 : 2 * a * b / (a + b);
  }
  return (x) => {
    if (x <= keys[0][0]) return keys[0][1];
    if (x >= keys[n - 1][0]) return keys[n - 1][1];
    let i = 0; while (x > keys[i + 1][0]) i++;
    const h = keys[i + 1][0] - keys[i][0], t = (x - keys[i][0]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * keys[i][1] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * keys[i + 1][1] + (t3 - t2) * h * m[i + 1];
  };
}
export const bodyR = profile([[-47.6, 0], [-47, 0.32], [-40, 0.95], [-30, 2.1], [-22, 4.2], [-16, 6.9], [-8, 7.5], [0, 7.8], [8, 7.5],
  [15, 7.1], [20, 5.5], [24, 4.0], [30, 3.05], [38, 2.6], [42.5, 2.7], [46, 3.6], [49, 3.05], [51.3, 2.35], [52.3, 1.45], [52.7, 0]]);
const LEG_LEN = LEG.L1 + LEG.L2 + LEG.L3 + LEG.PAD;
const legR = profile([[-2.5, 2.6], [0, 3.3], [4, 2.95], [7.5, 2.35], [8.4, 2.55], [9.4, 2.2], [12.5, 1.85], [15.1, 1.75], [16, 1.98],
  [17, 1.6], [19, 1.5], [20.1, 1.85], [20.7, 2.7], [21.4, 2.95], [22, 2.85]]);

const C = (h) => new THREE.Color(h);
const COL = {
  umber: C(0x94703f), dark: C(0x5f4429), cream: C(0xd6c08e), moss: C(0x64872a), moss2: C(0x9fa83c), mane: C(0xdcc890),
  face: C(0xb7a488), muzzle: C(0x8a7767), horn: C(0x9c8c74), hornBase: C(0x8b7b68), pad: C(0x6f6154), ivory: C(0xcdbf9f), eye: C(0x0d0b0a),
};

class Spring {
  constructor(x = 0) { this.x = x; this.v = 0; }
  update(target, w, z, dt) { this.v += (w * w * (target - this.x) - 2 * z * w * this.v) * dt; this.x += this.v * dt; return this.x; }
}

// ------------------------------------------------------------------ geometry
function buildGeometry() {
  const P = [], N = [], Cc = [], SI = [], SW = [], FU = [], ZO = [], BO = [], UV = [], IDX = [];
  const tubes = [];
  const vert = (x, y, z, nx, ny, nz, c, b0, b1, w1, b2, w2, fur, zone, body, u, v) => {
    const l = Math.hypot(nx, ny, nz) || 1;
    P.push(x, y, z); N.push(nx / l, ny / l, nz / l); Cc.push(c.r, c.g, c.b);
    const w0 = 1 - w1 - w2;
    SI.push(b0, b1, b2, 0); SW.push(w0, w1, w2, 0);
    FU.push(fur[0], fur[1], fur[2], fur[3]); ZO.push(zone[0], zone[1], zone[2]); BO.push(body[0], body[1], body[2], body[3]); UV.push(u, v);
    return P.length / 3 - 1;
  };
  const stitch = (rings) => {
    for (let k = 0; k < rings.length - 1; k++) for (let j = 0; j < rings[k].length - 1; j++) {
      const a = rings[k][j], b = rings[k][j + 1], c = rings[k + 1][j], d = rings[k + 1][j + 1];
      IDX.push(a, c, b, b, c, d);
    }
  };
  const col = new THREE.Color(), c2 = new THREE.Color();

  // ---- body: one tube from tail tip to muzzle
  {
    const zs = [-47.6, -47.3];
    for (let z = -47; z <= 52.01; z += 0.75) zs.push(z);
    zs.push(52.35, 52.7);
    const rings = [];
    for (const z of zs) {
      const R0 = bodyR(z), dR = (bodyR(z + 0.2) - bodyR(z - 0.2)) / 0.4;
      const f = clamp((z + 45) / SEG, 0, NS - 1), b0 = Math.min(NS - 2, Math.floor(f)), w1 = f - b0;
      const torso = sstep(-25, -19, z) * (1 - sstep(18, 24, z));
      const neck = sstep(18, 24, z), tail = 1 - sstep(-25, -19, z);
      const zone = [gauss((z + 15) / 8), gauss(z / 8), gauss((z - 15) / 8)];
      const ring = [];
      for (let j = 0; j <= RING; j++) {
        const th = -Math.PI + j / RING * Math.PI * 2, s = Math.sin(th), c = Math.cos(th), a = Math.abs(th);
        const n = vnoise(z * 0.2 + 3, s * 2.2 + 9 + c), n2 = vnoise(z * 0.55 + 20, s * 5 + c * 3 + 2);
        // shape
        let R = R0;
        for (const zg of [-15, 0, 15]) R += 0.55 * gauss((z - zg) / 4.5) * sstep(0.25, -0.35, c) * sstep(-1.0, -0.6, c);
        const spineBump = (z > 21 && z < 43) || z < -22 ? 1 : 0;
        R += 0.26 * Math.exp(-((th / 0.32) ** 2)) * spineBump * (0.5 + 0.5 * Math.sin(z * 2.1)) * Math.min(1, R0 / 2);
        R += 0.42 * Math.exp(-(((a - 0.82) / 0.3) ** 2)) * gauss((z - 47.5) / 1.1);
        const sx = 1 + 0.13 * gauss((z - 46.3) / 2.6);
        const jaw = 1 - 0.24 * sstep(43.5, 46.5, z) * (c < 0 ? 1 : 0);
        // fur by region
        const top = sstep(0.36 + 0.34 * (n - 0.5), 0.7 + 0.34 * (n - 0.5), c);
        let moss = clamp(top * (torso + 0.75 * neck * (1 - sstep(24, 35, z)) + 0.6 * tail * sstep(-31, -22, z)), 0, 1);
        let len = lerp(1.35, 2.5, sstep(0.25, -0.75, c)), droop = 1;
        col.copy(COL.umber).lerp(COL.dark, sstep(0.35, 0.75, n2) * 0.8).lerp(COL.cream, sstep(-0.2, -0.9, c) * 0.85);
        if (neck > 0) {
          const mane = sstep(0.45, 0.9, c);
          len = lerp(len, lerp(0.75, 2.0, mane), neck);
          col.lerp(COL.mane, mane * neck * 0.9);
          const head = sstep(41.5, 45.5, z), face = sstep(48.2, 50.2, z);
          len = lerp(len, 0.42 + 0.5 * mane * (1 - sstep(45, 48, z)), head) * (1 - face);
          col.lerp(c2.copy(COL.cream).lerp(COL.umber, 0.35 + 0.3 * n2), head * (1 - mane * 0.6));
          col.lerp(COL.muzzle, face);
          if (face >= 1) len = 0;
        }
        if (tail > 0) {
          const tuft = sstep(-36, -45.5, z);
          len = lerp(len, lerp(0.9, 3.0, tuft), tail);
          col.lerp(COL.mane, tuft * 0.9);
          droop = lerp(droop, 1.2, tuft);
        }
        len = lerp(len, 0.62 + 0.3 * n2, moss);
        droop = lerp(droop, 0.1, moss);
        col.lerp(c2.copy(COL.moss).lerp(COL.moss2, n2), moss);
        len *= Math.min(1, R0 / 0.6);
        const jw = clamp(0.42 - c * 0.75, 0, 1) * torso;
        ring.push(vert(sx * R * s, R * c * jaw, z, s, c, -dR, col, b0, b0 + 1, w1, 0, 0,
          [len, moss, droop, jw], zone, [th, z, R0, 0], th * Math.max(R0, 0.5), z));
      }
      rings.push(ring);
    }
    stitch(rings);
    tubes.push({ rings, circ: true });
  }

  // ---- legs
  for (let g = 0; g < 3; g++) for (const s of [1, -1]) {
    const li = g * 2 + (s > 0 ? 0 : 1), bb = NS + li * 4;
    const cx = s * LEG.HIP_X, cy = LEG.HIP_Y, cz = zOf(GN[g]);
    const ts = [];
    for (let t = -2.5; t < LEG_LEN - 0.01; t += 0.62) ts.push(t);
    ts.push(LEG_LEN, LEG_LEN + 0.001);
    const rings = [];
    ts.forEach((t, ti) => {
      const cap = ti === ts.length - 1;
      const tt = Math.min(t, LEG_LEN);
      const r0 = cap ? 0 : legR(tt), dr = (legR(tt + 0.15) - legR(tt - 0.15)) / 0.3;
      let wU = 1 - sstep(6.8, 9.6, tt), wL = sstep(6.8, 9.6, tt) * (1 - sstep(14.6, 17, tt)),
        wF = sstep(19.8, 20.6, tt), wC = sstep(14.6, 17, tt) * (1 - wF);
      const sum = wU + wL + wC + wF; wU /= sum; wL /= sum; wC /= sum; wF /= sum;
      // pick the two or three significant bones
      const ws = [[bb, wU], [bb + 1, wL], [bb + 2, wC], [bb + 3, wF]].sort((p, q) => q[1] - p[1]);
      const tot = ws[0][1] + ws[1][1] + ws[2][1];
      const zone = [0, 0, 0]; zone[g] = 1 - sstep(4, 9.5, tt);
      const ring = [];
      for (let j = 0; j <= LRING; j++) {
        const ph = -Math.PI + j / LRING * Math.PI * 2, sn = Math.sin(ph), cs = Math.cos(ph);
        const n2 = vnoise(tt * 0.7 + li * 7, sn * 3 + cs * 2 + 4);
        let r = r0;
        r += 0.3 * gauss((tt - 8.2) / 0.9) * sstep(0.2, 0.9, cs);               // knee cap
        r += 0.28 * gauss((tt - 15.9) / 0.8) * sstep(0.1, 0.9, -cs);            // hock
        const thigh = 1 - sstep(4.5, 10.3, tt);
        const fet = tt > 17.0 && tt < 20.4 ? Math.sin(Math.PI * (tt - 17.0) / 3.4) : 0;
        const len = Math.max(1.55 * thigh, 1.25 * fet * (0.5 + 0.5 * sstep(0.6, -0.4, cs)));
        col.copy(COL.horn).multiplyScalar((0.72 + 0.4 * n2) * (0.86 + 0.14 * Math.sin(tt * 7.5 + n2 * 5))).lerp(COL.pad, sstep(20.2, 20.9, tt));
        if (thigh > 0.02) col.lerp(c2.copy(COL.umber).lerp(COL.dark, sstep(0.3, 0.8, n2) * 0.6), sstep(0.02, 0.3, thigh));
        if (fet > 0.05) col.lerp(COL.mane, sstep(0.05, 0.4, fet));
        const ny = cap ? -1 : dr;
        ring.push(vert(cx + r * sn, cy - tt, cz + r * cs, cap ? 0 : sn, ny, cap ? 0 : cs, col,
          ws[0][0], ws[1][0], ws[1][1] / tot, ws[2][0], ws[2][1] / tot,
          [len, 0, 1, 0.45 * (1 - sstep(0, 7, tt))], zone, [ph, tt, r0, 1], ph * Math.max(r0, 0.5), tt + li * 13));
      }
      rings.push(ring);
    });
    stitch(rings);
    tubes.push({ rings, circ: false });
  }

  // ---- rigid extras: horns, eyes, toenails
  const extra = (geo, m4, color, bone, tipColor) => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.applyMatrix4(m4);
    const p = g.attributes.position, nn = g.attributes.normal, base = P.length / 3;
    let y0 = 1e9, y1 = -1e9;
    for (let i = 0; i < p.count; i++) { y0 = Math.min(y0, p.getY(i)); y1 = Math.max(y1, p.getY(i)); }
    for (let i = 0; i < p.count; i++) {
      col.copy(color);
      if (tipColor) col.lerp(tipColor, sstep(0.3, 1, (p.getY(i) - y0) / (y1 - y0)));
      vert(p.getX(i), p.getY(i), p.getZ(i), nn.getX(i), nn.getY(i), nn.getZ(i), col, bone, bone, 0, 0, 0, [0, 0, 0, 0], [0, 0, 0], [0, 0, 0, 2], p.getX(i), p.getY(i));
    }
    for (let i = 0; i < p.count; i++) IDX.push(base + i);
  };
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  for (const s of [1, -1]) {
    // sweeping horns
    const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(s * 1.5, 1.9, 45.2), new THREE.Vector3(s * 2.5, 3.9, 43.6),
      new THREE.Vector3(s * 3.5, 6.0, 40.8), new THREE.Vector3(s * 3.9, 7.9, 37.2), new THREE.Vector3(s * 3.3, 9.6, 34.2)]);
    const HS = 18, HR = 9;
    const tan = new THREE.Vector3(), nx = new THREE.Vector3(), bx = new THREE.Vector3(), pt = new THREE.Vector3();
    const rings = [];
    for (let k = 0; k <= HS; k++) {
      const u = k / HS; curve.getPoint(u, pt); curve.getTangent(u, tan);
      nx.set(1, 0, 0).addScaledVector(tan, -tan.x).normalize(); bx.crossVectors(tan, nx);
      const r = 0.82 * Math.pow(1 - u, 0.8) * (1 + 0.08 * Math.sin(u * 40)) + 0.03;
      col.copy(COL.hornBase).lerp(COL.ivory, sstep(0.1, 0.9, u));
      const ring = [];
      for (let j = 0; j <= HR; j++) {
        const a = j / HR * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        ring.push(vert(pt.x + (nx.x * ca + bx.x * sa) * r, pt.y + (nx.y * ca + bx.y * sa) * r, pt.z + (nx.z * ca + bx.z * sa) * r,
          nx.x * ca + bx.x * sa, nx.y * ca + bx.y * sa, nx.z * ca + bx.z * sa, col, NS - 1, NS - 1, 0, 0, 0, [0, 0, 0, 0], [0, 0, 0], [0, 0, 0, 2], a, u * 9));
      }
      rings.push(ring);
    }
    for (let k = 0; k < HS; k++) for (let j = 0; j < HR; j++) {
      const a = rings[k][j], b = rings[k][j + 1], c = rings[k + 1][j], d = rings[k + 1][j + 1];
      IDX.push(a, b, c, b, d, c);
    }
    // eyes
    m4.compose(new THREE.Vector3(s * 3.42, 0.85, 47.9), q.identity(), new THREE.Vector3(0.36, 0.5, 0.56));
    extra(new THREE.SphereGeometry(1, 14, 10), m4, COL.eye, NS - 1);
    // soft drooping ears
    const ax = new THREE.Vector3(s * 0.9, -0.38, -0.22).normalize();
    m4.compose(new THREE.Vector3(s * 3.0, 1.9, 44.4).addScaledVector(ax, 1.9), q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), ax), new THREE.Vector3(1.0, 2.1, 0.38));
    extra(new THREE.SphereGeometry(1, 12, 8), m4, COL.umber, NS - 1, COL.cream);
  }
  for (let g = 0; g < 3; g++) for (const s of [1, -1]) {
    const li = g * 2 + (s > 0 ? 0 : 1);
    for (const ph of [-0.62, 0, 0.62]) {
      m4.compose(new THREE.Vector3(s * LEG.HIP_X + Math.sin(ph) * 2.75, LEG.HIP_Y - LEG_LEN + 0.7, zOf(GN[g]) + Math.cos(ph) * 2.75),
        q.setFromEuler(e.set(0, ph, 0)), new THREE.Vector3(0.6, 0.72, 0.5));
      extra(new THREE.SphereGeometry(1, 10, 8), m4, COL.ivory, NS + li * 4 + 3);
    }
  }

  const base = new THREE.BufferGeometry();
  const set = (g, name, arr, n, T = Float32Array) => g.setAttribute(name, new THREE.BufferAttribute(new T(arr), n));
  const fill = (g) => {
    set(g, 'position', P, 3); set(g, 'normal', N, 3); set(g, 'color', Cc, 3);
    set(g, 'skinIndex', SI, 4, Uint16Array); set(g, 'skinWeight', SW, 4);
    set(g, 'aFur', FU, 4); set(g, 'aZone', ZO, 3); set(g, 'aBody', BO, 4); set(g, 'aUv', UV, 2);
  };
  fill(base);
  base.setIndex(IDX);

  // shells: only the triangles that carry fur
  const shell = new THREE.InstancedBufferGeometry();
  for (const k in base.attributes) shell.setAttribute(k, base.attributes[k]);
  const fi = [];
  for (let i = 0; i < IDX.length; i += 3) {
    if (Math.max(FU[IDX[i] * 4], FU[IDX[i + 1] * 4], FU[IDX[i + 2] * 4]) > 0.05) fi.push(IDX[i], IDX[i + 1], IDX[i + 2]);
  }
  shell.setIndex(fi);

  // fins: quads standing on mesh edges, textured with strands
  const fin = new THREE.BufferGeometry();
  {
    const src = { P, N, Cc, SI, SW, FU, ZO, BO, UV }, dst = { P: [], N: [], Cc: [], SI: [], SW: [], FU: [], ZO: [], BO: [], UV: [] };
    const sz = { P: 3, N: 3, Cc: 3, SI: 4, SW: 4, FU: 4, ZO: 3, BO: 4, UV: 2 };
    const FN = [], FI = [];
    const rnd = mulberry(5);
    let count = 0;
    const push = (i, h, u) => { for (const k in sz) for (let c = 0; c < sz[k]; c++) dst[k].push(src[k][i * sz[k] + c]); FN.push(h, u); return count++; };
    const quad = (a, b, ua, ub) => {
      if (Math.max(FU[a * 4], FU[b * 4]) < 0.3) return;
      const o = rnd() * 50;
      const i0 = push(a, 0, ua + o), i1 = push(b, 0, ub + o), i2 = push(a, 1, ua + o), i3 = push(b, 1, ub + o);
      FI.push(i0, i1, i2, i1, i3, i2);
    };
    for (const t of tubes) {
      const R = t.rings;
      for (let k = 0; k < R.length - 1; k++) for (let j = 0; j < R[k].length - 1; j++) {
        const a = R[k][j], b = R[k + 1][j];
        quad(a, b, UV[a * 2 + 1], UV[b * 2 + 1]);
        if (t.circ && k % 2 === 0) { const c = R[k][j + 1]; quad(a, c, UV[a * 2], UV[c * 2]); }
      }
    }
    set(fin, 'position', dst.P, 3); set(fin, 'normal', dst.N, 3); set(fin, 'color', dst.Cc, 3);
    set(fin, 'skinIndex', dst.SI, 4, Uint16Array); set(fin, 'skinWeight', dst.SW, 4);
    set(fin, 'aFur', dst.FU, 4); set(fin, 'aZone', dst.ZO, 3); set(fin, 'aBody', dst.BO, 4); set(fin, 'aUv', dst.UV, 2);
    set(fin, 'aFin', FN, 2);
    fin.setIndex(FI);
  }
  return { base, shell, fin };
}

// ------------------------------------------------------------------ the beast
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

export class Beast {
  constructor(scene, world, opts = {}) {
    this.world = world;
    this.scene = scene;
    this.time = 0;
    this.listeners = { footfall: [], call: [], shake: [], state: [] };

    // ---- skeleton
    this.bones = [];
    for (let i = 0; i < NS; i++) { const b = new THREE.Bone(); b.matrixWorld.makeTranslation(0, 0, zOf(i)); this.bones.push(b); }
    for (let g = 0; g < 3; g++) for (const s of [1, -1]) {
      let y = LEG.HIP_Y;
      for (const l of [0, LEG.L1, LEG.L2, LEG.L3 + LEG.PAD]) {
        y -= l;
        const b = new THREE.Bone(); b.matrixWorld.makeTranslation(s * LEG.HIP_X, y, zOf(GN[g])); this.bones.push(b);
      }
    }
    this.skeleton = new THREE.Skeleton(this.bones);

    // ---- meshes
    const geo = buildGeometry();
    furUniforms.uFurTex.value = makeFurTexture();
    const ident = new THREE.Matrix4();
    const mk = (g, m) => { const s = new THREE.SkinnedMesh(g, m); s.bind(this.skeleton, ident); s.frustumCulled = false; scene.add(s); return s; };
    this.hide = mk(geo.base, makeHideMaterial());
    this.hide.castShadow = true; this.hide.receiveShadow = true;
    this.shells = mk(geo.shell, makeFurMaterial(false));
    this.shells.receiveShadow = true;
    this.fins = mk(geo.fin, makeFurMaterial(true));
    this.fins.receiveShadow = true;
    this.setShells(opts.shells || 24);

    // ---- dynamic state
    this.P = []; this.X = []; this.Y = []; this.Z = []; this.roll = new Float32Array(NS); this.scl = new Float32Array(NS).fill(1);
    for (let i = 0; i < NS; i++) { this.P.push(new THREE.Vector3()); this.X.push(new THREE.Vector3()); this.Y.push(new THREE.Vector3()); this.Z.push(new THREE.Vector3()); }
    this.tailPrev = []; for (let i = 0; i < 9; i++) this.tailPrev.push(new THREE.Vector3());
    this.gait = new Gait(world);
    this.gait.onFootfall = (L, strength) => this.footfall(L, strength);
    this.gy = [new Spring(), new Spring(), new Spring()];
    this.groll = [new Spring(), new Spring(), new Spring()];
    this.glat = [new Spring(), new Spring(), new Spring()];
    this.gPrev = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    this.gVel = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    this.gLag = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    this.jig = [0, 1, 2].map(() => ({ x: new THREE.Vector3(), v: new THREE.Vector3() }));
    this.frames = [0, 1, 2].map((g) => ({ pos: this.P[GN[g]], x: this.X[GN[g]], y: this.Y[GN[g]], z: this.Z[GN[g]] }));
    this.girdles = [{ x: 0, z: 0, yaw: 0 }, { x: 0, z: 0, yaw: 0 }, { x: 0, z: 0, yaw: 0 }];
    this.sPA = new Spring(1.0); this.sPB = new Spring(0.3); this.sHP = new Spring(-0.12);
    this.sYaw = new Spring(0); this.sHYaw = new Spring(0); this.sLift = new Spring(0); this.sGlow = new Spring(1);
    this.grazeReach = 0;
    this.breath = 0;
    this.shake = 0; this.shakePhase = 0;
    this.callAmt = 0;
    this.gazeT = 4; this.gazePlayer = false; this.gazeYaw = 0;
    this.headPos = this.P[NS - 1];
    this.muzzle = new THREE.Vector3();
    this.center = this.P[15];
    this.fwd = new THREE.Vector3(0, 0, 1);

    // ---- collision proxy
    const NC = (NS - 1) + 2 + 6 * 4;
    this.caps = { n: NC, a: new Float32Array(NC * 3), b: new Float32Array(NC * 3), ra: new Float32Array(NC), rb: new Float32Array(NC), ba: new Uint8Array(NC), bb: new Uint8Array(NC) };
    this.spineR = new Float32Array(NS); for (let i = 0; i < NS; i++) this.spineR[i] = bodyR(zOf(i));

    // ---- attachments (pods, shrubs)
    this.attached = [];
    this.pods = [];
    this.buildPods();
    this.buildGarden();

    this.place(opts.x || 0, opts.z || 0, opts.yaw || 0);
  }

  on(ev, fn) { this.listeners[ev].push(fn); }
  emit(ev, ...a) { for (const f of this.listeners[ev]) f(...a); }

  setShells(n) {
    this.shellCount = n;
    this.shells.geometry.instanceCount = n;
    furUniforms.uShellN.value = n;
    this.shells.visible = n > 0;
  }

  // bind-space point + outward normal -> local matrix under a bone
  attach(obj, bone, bindPos, bindNormal) {
    const m = new THREE.Matrix4().compose(bindPos, new THREE.Quaternion().setFromUnitVectors(UP, bindNormal.clone().normalize()), new THREE.Vector3(1, 1, 1));
    const local = this.skeleton.boneInverses[bone].clone().multiply(m);
    obj.matrixAutoUpdate = false;
    this.scene.add(obj);
    const a = { obj, bone, local };
    this.attached.push(a);
    return a;
  }

  buildPods() {
    const halo = (() => {
      const c = document.createElement('canvas'); c.width = c.height = 128;
      const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, 'rgba(255,240,200,1)'); g.addColorStop(0.18, 'rgba(255,205,120,.75)'); g.addColorStop(0.5, 'rgba(255,160,70,.2)'); g.addColorStop(1, 'rgba(255,140,60,0)');
      x.fillStyle = g; x.fillRect(0, 0, 128, 128);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
    })();
    const stalkG = new THREE.CylinderGeometry(0.05, 0.11, 1.5, 6).translate(0, 0.75, 0);
    const bulbG = new THREE.SphereGeometry(0.42, 16, 12).scale(1, 1.25, 1).translate(0, 1.85, 0);
    const leafG = new THREE.ConeGeometry(0.2, 0.9, 5).translate(0, 0.45, 0);
    const stalkM = new THREE.MeshLambertMaterial({ color: 0x4c6a2a });
    const body = (th, z) => { const R = bodyR(z); return [new THREE.Vector3(R * Math.sin(th), R * Math.cos(th), z), new THREE.Vector3(Math.sin(th), Math.cos(th), 0)]; };
    const defs = [
      { name: 'knee', bone: NS + 4 * 4 + 1, p: new THREE.Vector3(LEG.HIP_X + 2.3, LEG.HIP_Y - LEG.L1 - 0.6, 15), n: new THREE.Vector3(1, 0.25, 0) },
      { name: 'haunch', bone: 10, pn: body(-1.15, -14.5) },
      { name: 'ridge', bone: 16, pn: body(0.05, 2.5) },
      { name: 'mane', bone: 26, pn: body(0, 33) },
      { name: 'crown', bone: NS - 1, pn: body(0, 46.2) },
    ];
    for (const d of defs) {
      const [p, n] = d.pn || [d.p, d.n];
      const g = new THREE.Group();
      const stalk = new THREE.Mesh(stalkG, stalkM); stalk.castShadow = true;
      const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 0.75, 0.62) });
      const bulb = new THREE.Mesh(bulbG, mat);
      g.add(stalk, bulb);
      for (let i = 0; i < 4; i++) { const l = new THREE.Mesh(leafG, stalkM); l.rotation.set(1.0, 0, 0); l.rotation.order = 'YXZ'; l.rotation.y = i * Math.PI / 2 + 0.4; l.position.y = 1.35; g.add(l); }
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, color: new THREE.Color(0.25, 0.6, 0.55), fog: false }));
      sp.position.y = 1.85; sp.scale.setScalar(3);
      g.add(sp);
      this.attach(g, d.bone, p, n);
      this.pods.push({ name: d.name, group: g, mat, sprite: sp, lit: false, litT: 0, pos: new THREE.Vector3(), base: new THREE.Vector3(), seed: this.pods.length * 1.7 });
    }
  }

  buildGarden() {
    // a little garden riding on the back: shrubs and saplings give the climber something to measure against
    const rnd = mulberry(99);
    const blob = new THREE.IcosahedronGeometry(1, 1);
    const trunkG = new THREE.CylinderGeometry(0.07, 0.12, 1, 5).translate(0, 0.5, 0);
    const tm = new THREE.MeshLambertMaterial({ color: 0x5a4636 });
    for (let i = 0; i < 16; i++) {
      const z = -17 + rnd() * 36, th = (rnd() - 0.5) * 1.1, R = bodyR(z);
      const g = new THREE.Group();
      const sap = rnd() < 0.4, h = sap ? 2.2 + rnd() * 2.2 : 0.3;
      if (sap) { const t = new THREE.Mesh(trunkG, tm); t.scale.set(1, h, 1); t.castShadow = true; g.add(t); }
      const lm = new THREE.MeshLambertMaterial({ color: new THREE.Color().setHSL(0.2 + rnd() * 0.1, 0.5, 0.25 + rnd() * 0.1), flatShading: true });
      for (let k = 0; k < (sap ? 3 : 2); k++) {
        const b = new THREE.Mesh(blob, lm); const s = sap ? 0.7 + rnd() * 0.6 : 0.45 + rnd() * 0.5;
        b.scale.set(s, s * 0.8, s); b.position.set((rnd() - 0.5) * 0.9, h + s * 0.4 + rnd() * 0.4, (rnd() - 0.5) * 0.9); b.castShadow = true; g.add(b);
      }
      const f = clamp((z + 45) / SEG, 0, NS - 1);
      this.attach(g, Math.round(f), new THREE.Vector3(R * Math.sin(th), R * Math.cos(th), z), new THREE.Vector3(Math.sin(th) * 0.5, 1, 0));
    }
  }

  place(x, z, yaw) {
    this.yaw = yaw; this.speed = 0; this.targetSpeed = 0;
    this.lead = new THREE.Vector2(x, z);
    this.trail = [];
    for (let d = 90; d >= 0; d -= 0.5) this.trail.push(x - Math.sin(yaw) * d, z - Math.cos(yaw) * d);
    this.state = 'walk'; this.stateT = 0; this.stillT = 0; this.shakeT = 0; this.turn = 0; this.nextEvent = 26; this.sinceShake = 0;
    this.waypoint = new THREE.Vector2(x + Math.sin(yaw) * 170, z + Math.cos(yaw) * 170);
    this.layoutTorso();
    this.gait.reset(this.girdles);
    for (let g = 0; g < 3; g++) {
      const L = this.gait.legs[g * 2], R = this.gait.legs[g * 2 + 1];
      this.gy[g].x = (L.groundY + R.groundY) / 2 + STAND; this.gy[g].v = 0;
      this.groll[g].x = 0; this.glat[g].x = 0;
    }
    this.first = true;
    this.update(1 / 60, null);
    this.first = false;
  }

  sampleTrail(d, out) {
    const t = this.trail;
    let cx = this.lead.x, cz = this.lead.y;
    for (let k = t.length - 2; k >= 0; k -= 2) {
      const px = t[k], pz = t[k + 1], l = Math.hypot(px - cx, pz - cz);
      if (d <= l && l > 1e-6) { const f = d / l; out.x = cx + (px - cx) * f; out.z = cz + (pz - cz) * f; return; }
      d -= l; cx = px; cz = pz;
    }
    out.x = cx - Math.sin(this.yaw) * d; out.z = cz - Math.cos(this.yaw) * d;
  }

  layoutTorso() {
    const P = this.P;
    for (let i = 9; i <= 20; i++) this.sampleTrail((20 - i) * SEG, P[i]);
    P[21].x = this.lead.x + Math.sin(this.yaw) * SEG; P[21].z = this.lead.y + Math.cos(this.yaw) * SEG;
    for (let g = 0; g < 3; g++) {
      const i = GN[g], G = this.girdles[g];
      G.x = P[i].x; G.z = P[i].z; G.yaw = Math.atan2(P[i + 1].x - P[i - 1].x, P[i + 1].z - P[i - 1].z);
    }
  }

  footfall(L, strength) {
    const g = L.g;
    this.gy[g].v -= 1.25 * strength;
    this.groll[g].v += L.s * 0.07 * strength;
    this.jig[g].v.y -= 5.5 * strength;
    this.jig[g].v.addScaledVector(this.X[GN[g]], -L.s * 2.6 * strength);
    if (g > 0) this.jig[g - 1].v.y -= 1.6 * strength;
    if (g < 2) this.jig[g + 1].v.y -= 1.6 * strength;
    if (!this.first) this.emit('footfall', L.pos, strength, L);
  }

  setState(s) {
    if (this.state === s) return;
    this.state = s; this.stateT = 0; this.stillT = 0;
    if (s === 'walk') { this.nextEvent = 24 + Math.random() * 22; }
    if (s === 'shake') this.sinceShake = 0;
    if (s === 'graze') this.stateDur = 13 + Math.random() * 6;
    if (s === 'look') this.stateDur = 7 + Math.random() * 3;
    this.emit('state', s);
  }

  behave(dt, player) {
    this.stateT += dt; this.sinceShake += dt;
    const st = this.state;
    let pA = 1.0, pB = 0.3, hp = -0.12, lift = 0, glow = this.allLit ? 1.7 : 1;
    this.targetSpeed = 0;
    const stopped = this.speed < 0.3;
    this.stillT = st !== 'walk' && stopped ? this.stillT + dt : 0;
    if (st === 'walk') {
      this.targetSpeed = 3.3;
      const dx = this.waypoint.x - this.lead.x, dz = this.waypoint.y - this.lead.y;
      if (Math.hypot(dx, dz) < 35) {
        // pick a new waypoint, roughly ahead, inside the plain
        for (let k = 0; k < 20; k++) {
          const a = this.yaw + (Math.random() - 0.5) * 2.6, r = 130 + Math.random() * 120;
          this.waypoint.set(this.lead.x + Math.sin(a) * r, this.lead.y + Math.cos(a) * r);
          if (this.waypoint.length() < 215) break;
          this.waypoint.multiplyScalar(0.5);
        }
      }
      const want = Math.atan2(dx, dz);
      const turn = clamp(wrapPi(want - this.yaw), -1, 1) * 0.055 * (this.speed / 3.3);
      this.yaw += turn * dt;
      this.turn = turn;
      if (this.stateT > this.nextEvent) {
        const r = Math.random();
        const riding = player && player.onBeast;
        if ((riding && this.sinceShake > 50) || r < 0.2) this.setState('shake');
        else if (r < 0.7) this.setState('graze');
        else this.setState('look');
      }
    } else if (st === 'graze') {
      if (stopped) { pA = -0.3 - this.grazeReach; pB = -1.2 - this.grazeReach * 0.5; hp = -1.0; lift = 1; }
      if (this.stateT > this.stateDur) this.setState('walk');
    } else if (st === 'look') {
      pA = 1.08; pB = 0.5; hp = 0.02;
      if (this.stateT > this.stateDur) this.setState('walk');
    } else if (st === 'shake') {
      pA = 0.55; pB = 0.05; hp = -0.3;
      if (this.shakeT > 4.7) this.setState('walk');
    } else if (st === 'call') {
      if (stopped) { pA = 1.18; pB = 0.92; hp = 0.72; glow = 3.2; lift = 0.6; }
      if (this.stillT > 1.7 && !this.called) { this.called = true; this.emit('call'); }
      if (this.stillT > 10.5) { this.called = false; this.setState('walk'); }
    }
    if (st !== 'walk') this.turn = 0;

    // shake envelope
    let env = 0;
    if (st === 'shake' && stopped) {
      this.shakeT = (this.shakeT || 0) + dt;
      env = sstep(1.1, 1.6, this.shakeT) * (1 - sstep(3.6, 4.3, this.shakeT));
      if (this.shakeT > 0.05 && !this.shakeAnnounced) { this.shakeAnnounced = true; this.emit('shake'); }
    } else { this.shakeT = 0; this.shakeAnnounced = false; }
    this.shake = env;
    this.shakeWarn = st === 'shake';
    this.shakePhase += dt * 13.5 * (0.4 + 0.6 * env);

    // gaze
    this.gazeT -= dt;
    if (this.gazeT < 0) {
      this.gazePlayer = !this.gazePlayer && Math.random() < 0.6;
      this.gazeT = this.gazePlayer ? 4 + Math.random() * 3 : 5 + Math.random() * 8;
      this.gazeYaw = (Math.random() - 0.5) * 0.9;
    }
    let yawT = this.gazeYaw * (st === 'graze' ? 0.4 : 1) + 0.1 * Math.sin(this.time * 0.31) + (this.turn || 0) * 9;
    let pitchAdd = 0;
    const base = this.P[21];
    if (player && (this.gazePlayer || st === 'look') && st !== 'graze' && st !== 'call' && st !== 'shake') {
      const dx = player.pos.x - base.x, dz = player.pos.z - base.z, dist = Math.hypot(dx, dz);
      if (dist < 220) {
        yawT = clamp(wrapPi(Math.atan2(dx, dz) - this.girdles[2].yaw), -1.35, 1.35);
        pitchAdd = clamp(Math.atan2(player.pos.y - this.headPos.y, dist + 12), -0.75, 0.3) * 0.8;
      }
    }
    if (st === 'graze') yawT += 0.35 * Math.sin(this.stateT * 0.5);
    if (st === 'call') yawT = 0;
    const bob = -0.035 * this.gy[2].v;
    this.sPA.update(pA + bob + pitchAdd * 0.45, 1.5, 0.8, dt);
    this.sPB.update(pB + bob + pitchAdd * 0.6, 1.4, 0.75, dt);
    this.sHP.update(hp + pitchAdd * 0.8 + 0.5 * bob + (st === 'graze' ? 0.08 * Math.sin(this.time * 2.6) : 0), 2.2, 0.7, dt);
    this.sYaw.update(yawT * 0.62, 1.2, 0.8, dt);
    this.sHYaw.update(yawT * 0.38, 1.9, 0.7, dt);
    this.sLift.update(lift, 1.2, 0.9, dt);
    furUniforms.uGlow.value = this.sGlow.update(glow, 2.0, 0.8, dt);
    this.callAmt = clamp((this.sGlow.x - 1) / 2.2, 0, 1);
  }

  update(dt, player) {
    this.time += dt;
    const P = this.P, X = this.X, Y = this.Y, Z = this.Z, hA = this.world.heightAt;
    this.behave(dt, player);

    // ---- lead point and trail
    const acc = this.targetSpeed > this.speed ? 0.55 : 0.9;
    this.speed += clamp(this.targetSpeed - this.speed, -acc * dt, acc * dt);
    this.fwd.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    this.lead.x += this.fwd.x * this.speed * dt; this.lead.y += this.fwd.z * this.speed * dt;
    const tl = this.trail, n = tl.length;
    if (Math.hypot(this.lead.x - tl[n - 2], this.lead.y - tl[n - 1]) > 0.5) { tl.push(this.lead.x, this.lead.y); if (tl.length > 500) tl.splice(0, 2); }
    this.layoutTorso();

    // ---- feet
    this.gait.step(dt, this.girdles, this.speed);

    // ---- girdle springs: height, roll and sideways weight shift follow the feet
    const st = this.state, crouch = st === 'graze' ? this.sLift.x : 0;
    const wind = st === 'shake' ? sstep(0, 1.0, this.shakeT) * (1 - sstep(1.2, 1.7, this.shakeT)) : 0;
    const legs = this.gait.legs;
    for (let g = 0; g < 3; g++) {
      const L = legs[g * 2], R = legs[g * 2 + 1];
      const air = (L.planted ? 0 : 1) + (R.planted ? 0 : 1);
      let ty = (L.groundY + R.groundY) / 2 + STAND - 0.28 * air - wind * 0.9;
      ty -= crouch * [0.0, 0.5, 1.5][g];
      if (st === 'call') ty += this.callAmt * [-0.3, 0.2, 0.9][g];
      this.gy[g].update(ty, 3.1, 0.5, dt);
      const rollT = -Math.atan2(L.groundY - R.groundY, 15.2) * 0.7 + (L.planted ? 0 : 0.022) - (R.planted ? 0 : 0.022);
      this.groll[g].update(rollT, 2.6, 0.55, dt);
      this.glat[g].update((L.planted ? 0 : -0.5) + (R.planted ? 0 : 0.5), 2.0, 0.85, dt);
    }
    const q0 = (z) => z * (z - 15) / 450, q1 = (z) => -(z * z - 225) / 225, q2 = (z) => z * (z + 15) / 450;
    this.breath += dt * (Math.PI * 2 / 5.4) * (1 + 0.5 * this.callAmt);
    const br = Math.sin(this.breath);
    const sp = this.shakePhase, env = this.shake;
    for (let i = 9; i <= 21; i++) {
      const z = zOf(i), a = q0(z), b = q1(z), c = q2(z);
      P[i].y = a * this.gy[0].x + b * this.gy[1].x + c * this.gy[2].x;
      this.roll[i] = a * this.groll[0].x + b * this.groll[1].x + c * this.groll[2].x + 0.17 * env * Math.sin(sp - z * 0.09);
      this.scl[i] = 1 + 0.02 * br * gauss((z - 2) / 13);
      const lat = a * this.glat[0].x + b * this.glat[1].x + c * this.glat[2].x + 0.55 * env * Math.cos(sp - z * 0.09);
      // sideways along the horizontal left axis of the local heading
      const j = Math.min(20, Math.max(10, i));
      const yaw = Math.atan2(P[j + 1].x - P[j - 1].x, P[j + 1].z - P[j - 1].z);
      this._lat = this._lat || new Float32Array(NS * 2);
      this._lat[i * 2] = Math.cos(yaw) * lat; this._lat[i * 2 + 1] = -Math.sin(yaw) * lat;
    }
    for (let i = 9; i <= 21; i++) { P[i].x += this._lat[i * 2]; P[i].z += this._lat[i * 2 + 1]; }

    // ---- neck: forward kinematics on sprung posture angles
    {
      _a.copy(P[21]).sub(P[20]).normalize();
      const yawB = Math.atan2(_a.x, _a.z), pitchB = Math.asin(clamp(_a.y, -1, 1));
      const pA = this.sPA.x, pB = this.sPB.x, yawN = this.sYaw.x;
      for (let j = 1; j <= 9; j++) {
        const f = j / 9, i = 21 + j;
        const pitch = lerp(pitchB, lerp(pA, pB, f), sstep(0, 0.4, f));
        const yaw = yawB + yawN * f;
        const cp = Math.cos(pitch);
        P[i].set(P[i - 1].x + cp * Math.sin(yaw) * SEG, P[i - 1].y + Math.sin(pitch) * SEG, P[i - 1].z + cp * Math.cos(yaw) * SEG);
        const minY = hA(P[i].x, P[i].z) + this.spineR[i] + 0.4;
        if (P[i].y < minY) P[i].y = minY;
        this.roll[i] = this.roll[21] * (1 - f) + 0.3 * env * Math.sin(sp - zOf(i) * 0.09) * (0.4 + f);
        this.scl[i] = 1;
      }
      // head direction is its own sprung target
      let hp = this.sHP.x; const hy = yawB + yawN + this.sHYaw.x;
      // never let the muzzle dig into the ground
      const hN = P[NS - 1], gx = hN.x + Math.sin(hy) * 5.5, gz = hN.z + Math.cos(hy) * 5.5;
      hp = Math.max(hp, Math.asin(clamp((hA(gx, gz) + 2.9 - hN.y) / 6.8, -1, 1)));
      const ch = Math.cos(hp);
      this.headDir = this.headDir || new THREE.Vector3();
      this.headDir.set(ch * Math.sin(hy), Math.sin(hp), ch * Math.cos(hy));
      // grazing: reach until the muzzle is just above the grass
      this.muzzle.copy(P[NS - 1]).addScaledVector(this.headDir, 6.8);
      if (this.state === 'graze' && this.speed < 0.3) {
        const gap = this.muzzle.y - hA(this.muzzle.x, this.muzzle.z) - 2.5;
        this.grazeReach = clamp(this.grazeReach + gap * dt * 0.12, -0.6, 0.6);
      }
    }

    // ---- tail: a dragged chain pulled back towards a drooping, swaying rest pose
    {
      const lift = this.sLift.x;
      for (let i = 8; i >= 0; i--) {
        const rest = _a.copy(P[i + 1]).sub(P[i + 2]).normalize();
        const tip = (8 - i) / 8;
        rest.y += -0.06 + lift * 0.085;
        const sw = (0.07 + 0.05 * tip) * Math.sin(this.time * 0.75 - i * 0.55) * (1 + 3 * env) + 0.25 * env * Math.sin(sp * 0.9 + i * 0.8);
        const cs = Math.cos(sw), sn = Math.sin(sw), rx = rest.x * cs + rest.z * sn, rz = rest.z * cs - rest.x * sn;
        rest.x = rx; rest.z = rz; rest.normalize();
        const tp = this.tailPrev[i];
        if (this.first) tp.copy(P[i + 1]).addScaledVector(rest, SEG);
        const drag = _b.copy(tp).sub(P[i + 1]).normalize();
        drag.lerp(rest, 1 - Math.exp(-(2.6 + i * 0.7) * dt)).normalize();
        P[i].copy(P[i + 1]).addScaledVector(drag, SEG);
        const minY = hA(P[i].x, P[i].z) + this.spineR[i] + 0.5;
        if (P[i].y < minY) P[i].y = minY;
        tp.copy(P[i]);
        this.roll[i] = this.roll[9] * (i / 9);
        this.scl[i] = 1;
      }
    }

    // ---- frames and bone matrices
    for (let i = 0; i < NS; i++) {
      const z = Z[i];
      if (i === NS - 1) z.copy(this.headDir);
      else if (i === 0) z.copy(P[1]).sub(P[0]).normalize();
      else z.copy(P[i + 1]).sub(P[i - 1]).normalize();
      const y0 = _a.copy(UP).addScaledVector(z, -z.y).normalize();
      const x0 = _b.crossVectors(y0, z);
      let r = this.roll[i];
      if (i === NS - 1) r = this.roll[NS - 2] + 0.25 * env * Math.sin(sp * 1.0 - 4);
      Y[i].copy(y0).multiplyScalar(Math.cos(r)).addScaledVector(x0, Math.sin(r));
      X[i].crossVectors(Y[i], z);
      const s = this.scl[i], e = this.bones[i].matrixWorld.elements, x = X[i], y = Y[i], p = P[i];
      e[0] = x.x * s; e[1] = x.y * s; e[2] = x.z * s; e[4] = y.x * s; e[5] = y.y * s; e[6] = y.z * s;
      e[8] = z.x; e[9] = z.y; e[10] = z.z; e[12] = p.x; e[13] = p.y; e[14] = p.z;
    }
    this.muzzle.copy(P[NS - 1]).addScaledVector(Z[NS - 1], 6.8);

    // ---- legs
    this.gait.solve(this.frames);
    for (const L of legs) for (let k = 0; k < 4; k++) this.bones[NS + L.i * 4 + k].matrixWorld.copy(L.m[k]);

    // ---- collision proxy
    const cp = this.caps;
    let ci = 0;
    const cap = (a, b, ra, rb, ba, bb) => {
      cp.a[ci * 3] = a.x; cp.a[ci * 3 + 1] = a.y; cp.a[ci * 3 + 2] = a.z; cp.b[ci * 3] = b.x; cp.b[ci * 3 + 1] = b.y; cp.b[ci * 3 + 2] = b.z;
      cp.ra[ci] = ra; cp.rb[ci] = rb; cp.ba[ci] = ba; cp.bb[ci] = bb; ci++;
    };
    for (let i = 0; i < NS - 1; i++) cap(P[i], P[i + 1], this.spineR[i] * this.scl[i], this.spineR[i + 1] * this.scl[i + 1], i, i + 1);
    const h = NS - 1;
    _c.copy(P[h]).addScaledVector(Z[h], 2.2); _d.copy(P[h]).addScaledVector(Z[h], 6.4);
    cap(P[h], _c, bodyR(45), bodyR(47.2), h, h); cap(_c, _d, bodyR(47.2), 2.3, h, h);
    for (const L of legs) {
      const b = NS + L.i * 4;
      cap(L.H, L.K, 3.1, 2.4, b, b); cap(L.K, L.A, 2.4, 1.8, b + 1, b + 1); cap(L.A, L.T, 1.8, 1.75, b + 2, b + 2);
      _c.copy(L.pos).addScaledVector(L.up, 1.0); _d.copy(L.pos).addScaledVector(L.up, 1.3);
      cap(_c, _d, 2.55, 2.4, b + 3, b + 3);
    }

    // ---- secondary motion: jiggle springs and fur inertia
    const safe = Math.max(dt, 1e-4);
    for (let g = 0; g < 3; g++) {
      const p = P[GN[g]], v = this.gVel[g], j = this.jig[g];
      if (this.first) { this.gPrev[g].copy(p); }
      _a.copy(p).sub(this.gPrev[g]).multiplyScalar(1 / safe);          // new velocity
      _b.copy(_a).sub(v);                                              // velocity change
      v.copy(_a); this.gPrev[g].copy(p);
      j.v.addScaledVector(_b, -0.55);
      j.v.addScaledVector(j.x, -64 * dt).multiplyScalar(Math.exp(-3.4 * dt));
      j.x.addScaledVector(j.v, dt);
      if (j.x.lengthSq() > 0.8) { j.x.setLength(0.89); }
      furUniforms.uJig.value[g].copy(j.x);
      this.gLag[g].lerp(v, 1 - Math.exp(-2.6 * dt));
      const iner = furUniforms.uInertia.value[g].copy(this.gLag[g]).sub(v).multiplyScalar(0.4).addScaledVector(v, -0.05);
      iner.addScaledVector(X[GN[g]], 2.2 * env * Math.cos(sp - zOf(GN[g]) * 0.09 + 1.2));
      if (iner.lengthSq() > 4) iner.setLength(2);
    }
    furUniforms.uTime.value = this.time;
    furUniforms.uFlare.value = env * 0.85;

    // ---- attachments
    for (const a of this.attached) { a.obj.matrix.multiplyMatrices(this.bones[a.bone].matrixWorld, a.local); a.obj.matrixWorldNeedsUpdate = true; }
    for (const p of this.pods) {
      p.pos.set(0, 1.85, 0).applyMatrix4(p.group.matrix);
      p.base.set(0, 0, 0).applyMatrix4(p.group.matrix);
      const pulse = 0.5 + 0.5 * Math.sin(this.time * 2.1 + p.seed);
      if (p.lit) {
        p.litT += dt;
        const pop = 1 + 1.6 * Math.exp(-p.litT * 2.2);
        p.mat.color.setRGB(2.6, 1.7, 0.75);
        p.sprite.material.color.setRGB(1.0, 0.8, 0.5).multiplyScalar(pop);
        p.sprite.scale.setScalar((5.5 + 0.6 * pulse) * pop);
      } else {
        p.mat.color.setRGB(0.12 + 0.1 * pulse, 0.5 + 0.25 * pulse, 0.45 + 0.2 * pulse);
        p.sprite.scale.setScalar(2.2 + 0.8 * pulse);
      }
    }
  }

  // signed distance to the capsule proxy; fills out.n (outward), out.bone (bone to ride), out.d
  sdf(p, out) {
    const { n, a, b, ra, rb, ba, bb } = this.caps;
    let best = 1e9, bx = 0, by = 0, bz = 0, bi = 0, bt = 0;
    for (let i = 0; i < n; i++) {
      const ax = a[i * 3], ay = a[i * 3 + 1], az = a[i * 3 + 2];
      const ex = b[i * 3] - ax, ey = b[i * 3 + 1] - ay, ez = b[i * 3 + 2] - az;
      const px = p.x - ax, py = p.y - ay, pz = p.z - az;
      const t = clamp((px * ex + py * ey + pz * ez) / (ex * ex + ey * ey + ez * ez), 0, 1);
      const qx = px - ex * t, qy = py - ey * t, qz = pz - ez * t;
      const d = Math.sqrt(qx * qx + qy * qy + qz * qz) - (ra[i] + (rb[i] - ra[i]) * t);
      if (d < best) { best = d; bx = qx; by = qy; bz = qz; bi = i; bt = t; }
    }
    out.d = best;
    const l = Math.hypot(bx, by, bz) || 1;
    out.n.set(bx / l, by / l, bz / l);
    out.bone = bt < 0.5 ? ba[bi] : bb[bi];
    return best;
  }
}
