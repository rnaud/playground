// Procedural tree meshes (pine, oak, birch) and the leaf / bark textures they use.
// Vertex layout (40 bytes): pos f32x3, normal f32x3, uv f32x2, colour unorm8x4 (rgb = tint*AO, a = texture layer),
// wind unorm8x4 (trunk weight, branch weight, phase, leaf flag).

import { add, sub, mul, dot, cross, len, norm, clamp, lerp3 } from './math.js';

export const TEX = 512;
export const LAYER = { pine: 0, oak: 1, birch: 2, bark: 3, birchBark: 4 };
export const SPECIES = ['Pine', 'Oak', 'Birch'];

function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function perp(d) {
  const a = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  return norm(cross(d, a));
}
function rotateAway(d, angle, az) {
  const a = perp(d), b = cross(d, a);
  const ax = add(mul(a, Math.cos(az)), mul(b, Math.sin(az)));
  return norm(add(mul(d, Math.cos(angle)), mul(ax, Math.sin(angle))));
}
function along(pts, f) {
  const t = clamp(f) * (pts.length - 1);
  const i = Math.min(Math.floor(t), pts.length - 2);
  return lerp3(pts[i], pts[i + 1], t - i);
}
function dirAt(pts, f) {
  const t = clamp(f) * (pts.length - 1);
  const i = Math.min(Math.floor(t), pts.length - 2);
  return norm(sub(pts[i + 1], pts[i]));
}

class Builder {
  constructor() { this.P = []; this.N = []; this.UV = []; this.L = []; this.W = []; this.S = []; this.I = []; }
  v(p, n, u, v, layer, w, shade = 1) {
    this.P.push(p); this.N.push(n); this.UV.push([u, v]); this.L.push(layer); this.W.push(w); this.S.push(shade);
    return this.P.length - 1;
  }
  tri(a, b, c) { this.I.push(a, b, c); }
}

function tube(B, pts, radii, sides, layer, wfn) {
  const n = pts.length;
  let T = norm(sub(pts[1], pts[0]));
  let Nn = perp(T);
  let vacc = 0;
  const base = B.P.length;
  const circ = 2 * Math.PI * Math.max(radii[0], 0.03);
  const uRep = Math.max(1, Math.round(circ / 0.9));
  for (let i = 0; i < n; i++) {
    if (i > 0) {
      vacc += len(sub(pts[i], pts[i - 1]));
      const T2 = norm(sub(pts[Math.min(i + 1, n - 1)], pts[i - 1]));
      Nn = norm(sub(Nn, mul(T2, dot(Nn, T2))));
      T = T2;
    }
    const Bn = cross(T, Nn);
    const w = wfn(i / (n - 1), pts[i]);
    for (let k = 0; k <= sides; k++) {
      const a = (k / sides) * Math.PI * 2;
      const dir = add(mul(Nn, Math.cos(a)), mul(Bn, Math.sin(a)));
      B.v(add(pts[i], mul(dir, radii[i])), dir, (k / sides) * uRep, vacc / 0.9, layer, w);
    }
  }
  for (let i = 0; i < n - 1; i++)
    for (let k = 0; k < sides; k++) {
      const a = base + i * (sides + 1) + k, b = a + 1, c = a + sides + 1, d = c + 1;
      B.tri(a, c, b); B.tri(b, c, d);
    }
}

function card(B, c, r, u, layer, w, shade) {
  const n = norm(cross(r, u));
  const i0 = B.v(sub(sub(c, r), u), n, 0, 1, layer, w, shade);
  const i1 = B.v(sub(add(c, r), u), n, 1, 1, layer, w, shade);
  const i2 = B.v(add(add(c, r), u), n, 1, 0, layer, w, shade);
  const i3 = B.v(add(sub(c, r), u), n, 0, 0, layer, w, shade);
  B.tri(i0, i1, i2); B.tri(i0, i2, i3);
}

const leafLayers = new Set([LAYER.pine, LAYER.oak, LAYER.birch]);

// crown(p) -> { n: crown normal, ao }
function finish(B, crown) {
  const count = B.P.length;
  const buf = new ArrayBuffer(count * 40);
  const f32 = new Float32Array(buf), u8 = new Uint8Array(buf);
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < count; i++) {
    const p = B.P[i];
    for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); }
  }
  for (let i = 0; i < count; i++) {
    const p = B.P[i], leaf = leafLayers.has(B.L[i]);
    const cr = crown(p);
    const n = leaf ? norm(lerp3(B.N[i], cr.n, 0.8)) : B.N[i];
    const o = i * 10;
    f32[o] = p[0]; f32[o + 1] = p[1]; f32[o + 2] = p[2];
    f32[o + 3] = n[0]; f32[o + 4] = n[1]; f32[o + 5] = n[2];
    f32[o + 6] = B.UV[i][0]; f32[o + 7] = B.UV[i][1];
    const c = clamp(cr.ao * B.S[i], 0, 1) * 255;
    const b = i * 40 + 32;
    u8[b] = c; u8[b + 1] = c; u8[b + 2] = c; u8[b + 3] = B.L[i];
    const w = B.W[i];
    u8[b + 4] = clamp(w[0]) * 255; u8[b + 5] = clamp(w[1]) * 255; u8[b + 6] = (w[2] % 1) * 255; u8[b + 7] = w[3] * 255;
  }
  const center = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
  let radius = 0;
  for (const p of B.P) radius = Math.max(radius, len(sub(p, center)));
  return { vertices: buf, indices: new Uint32Array(B.I), center, radius: radius * 1.01, height: hi[1], vertexCount: count };
}

// Ellipsoid crown fitted to the leaf cards: gives the "spherical" foliage normals and the crown AO.
function ellipsoidCrown(B) {
  let cc = [0, 0, 0], n = 0;
  B.P.forEach((p, i) => { if (leafLayers.has(B.L[i])) { cc = add(cc, p); n++; } });
  cc = mul(cc, 1 / n);
  const v = [0, 0, 0];
  B.P.forEach((p, i) => { if (leafLayers.has(B.L[i])) for (let k = 0; k < 3; k++) v[k] += (p[k] - cc[k]) ** 2; });
  const r = v.map((x) => Math.sqrt(x / n) * 1.75 + 0.1);
  return (p) => {
    const q = [(p[0] - cc[0]) / r[0], (p[1] - cc[1]) / r[1], (p[2] - cc[2]) / r[2]];
    const rr = len(q);
    const g = norm([q[0] / r[0], q[1] / r[1] + 0.15 / r[1], q[2] / r[2]]);
    const ao = (0.3 + 0.7 * clamp(rr) ** 1.4) * (0.8 + 0.2 * clamp(q[1] * 0.5 + 0.5));
    return { n: g, ao };
  };
}

function deciduous(seed, P) {
  const R = rng(seed);
  const B = new Builder();
  const H = P.heightEst;
  function grow(p0, dir, length, rad, depth, phase) {
    const segs = depth === 0 ? 7 : 4;
    const pts = [p0], radii = [rad];
    let d = dir, p = p0;
    for (let s = 1; s <= segs; s++) {
      d = norm(add(d, [(R() - 0.5) * P.wiggle, P.up[depth] * 0.18, (R() - 0.5) * P.wiggle]));
      p = add(p, mul(d, length / segs));
      pts.push(p);
      radii.push(rad * (1 - (1 - P.taper) * (s / segs)));
    }
    const sides = [10, 7, 5, 4, 3][depth] || 3;
    tube(B, pts, radii, sides, P.bark, (f, q) => [
      clamp(q[1] / H) ** 2, depth === 0 ? 0 : Math.min(1, (depth - 1 + f) / P.depthMax), phase, 0,
    ]);
    if (depth < P.depthMax) {
      const nc = P.children[depth];
      for (let c = 0; c < nc; c++) {
        const s0 = P.childStart[depth];
        const f = Math.min(1, s0 + (1 - s0) * (nc === 1 ? 1 : c / (nc - 1)) * (0.9 + 0.1 * R()));
        const bp = along(pts, f);
        const br = rad * (1 - (1 - P.taper) * f) * P.radRatio;
        const az = c * 2.39996 + R() * 0.7;
        const cd = rotateAway(dirAt(pts, f), P.angle[depth] * (0.8 + 0.4 * R()), az);
        const l = length * P.lenRatio[depth] * (0.75 + 0.5 * R()) * (1 - (P.apical[depth] || 0) * f);
        grow(bp, cd, l, br, depth + 1, depth === 0 ? R() : phase + 0.13 * R());
      }
    }
    if (depth >= P.leafDepth) {
      const nl = P.leaves[depth - P.leafDepth];
      for (let k = 0; k < nl; k++) {
        const q = along(pts, 0.25 + 0.75 * R());
        const sz = P.leafSize * (0.75 + 0.5 * R());
        const nrm = norm([R() - 0.5, R() - 0.5 + P.leafUp, R() - 0.5]);
        const a = perp(nrm), b = cross(nrm, a), roll = R() * Math.PI * 2;
        const rv = add(mul(a, Math.cos(roll)), mul(b, Math.sin(roll)));
        const uv = cross(nrm, rv);
        const c = add(q, mul(uv, -sz * 0.35));
        card(B, c, mul(rv, sz / 2), mul(uv, sz / 2), P.leaf, [clamp(c[1] / H) ** 2, 1, phase + R() * 0.3, 1], 0.82 + 0.3 * R());
      }
    }
  }
  grow([0, 0, 0], norm([(R() - 0.5) * 0.08, 1, (R() - 0.5) * 0.08]), P.trunkLen, P.trunkR, 0, R());
  return finish(B, ellipsoidCrown(B));
}

function pine(seed) {
  const R = rng(seed);
  const B = new Builder();
  const H = 18;
  const trunk = [], radii = [];
  for (let i = 0; i <= 10; i++) {
    const y = (i / 10) * H;
    trunk.push([(R() - 0.5) * 0.12 * (i > 0), y, (R() - 0.5) * 0.12 * (i > 0)]);
    radii.push(0.34 * (1 - y / H) ** 0.9 + 0.02);
  }
  tube(B, trunk, radii, 8, LAYER.bark, (f, q) => [(q[1] / H) ** 2, 0, 0, 0]);
  const reach = (y) => 3.5 * Math.max(0, 1 - (y - 2.2) / (H - 2.2)) ** 1.05 + 0.35;
  for (let y = 2.2; y < H - 0.5; y += 0.4 + 0.12 * R()) {
    const t = (y - 2.2) / (H - 2.2);
    const L = reach(y);
    const nb = 5 + Math.floor(R() * 3);
    const az0 = R() * Math.PI * 2;
    for (let b = 0; b < nb; b++) {
      const az = az0 + (b / nb) * Math.PI * 2 + (R() - 0.5) * 0.4;
      let d = norm([Math.cos(az), -0.1 - 0.32 * (1 - t), Math.sin(az)]);
      const pts = [[0, y, 0]], rr = [0.045 * (L / 3.5) + 0.02];
      let p = pts[0];
      const segs = 4;
      for (let s = 1; s <= segs; s++) {
        d = norm(add(d, [(R() - 0.5) * 0.15, 0.09 * s - 0.1, (R() - 0.5) * 0.15]));
        p = add(p, mul(d, L / segs));
        pts.push(p);
        rr.push(rr[0] * (1 - 0.8 * (s / segs)));
      }
      const phase = R();
      tube(B, pts, rr, 3, LAYER.bark, (f, q) => [(q[1] / H) ** 2, f, phase, 0]);
      const count = Math.max(2, Math.round(L / 0.5));
      for (let c = 0; c < count; c++) {
        const f = (c + 0.55) / count;
        const q = along(pts, f);
        const da = dirAt(pts, f);
        const side = norm(cross(da, [0, 1, 0]));
        const upp = norm(cross(side, da));
        const w = [(q[1] / H) ** 2, 0.4 + 0.6 * f, phase + 0.2 * R(), 1];
        const half = 0.36 + 0.12 * (1 - f) * (1 - t);
        const r = mul(da, 0.46);
        card(B, q, r, mul(side, half), LAYER.pine, w, 0.85 + 0.3 * R());
        for (const s of [-1, 1]) {
          const a = 0.95 * s;
          const u2 = add(mul(side, Math.cos(a) * half), mul(upp, Math.sin(a) * half * 0.8));
          card(B, add(q, mul(upp, 0.05)), r, u2, LAYER.pine, w, 0.8 + 0.3 * R());
        }
      }
    }
  }
  for (let k = 0; k < 4; k++) {
    const az = (k / 4) * Math.PI + R() * 0.3;
    card(B, [0, H - 0.6, 0], [Math.cos(az) * 0.32, 0, Math.sin(az) * 0.32], [0, 0.75, 0], LAYER.pine, [1, 0.3, R(), 1], 1);
  }
  const crown = (p) => {
    const radial = [p[0], 0, p[2]];
    const rl = len(radial);
    const rr = rl / (reach(p[1]) + 0.25);
    const n = norm(add(rl > 1e-3 ? mul(radial, 1 / rl) : [0, 0, 0], [0, 0.5, 0]));
    const ao = (0.3 + 0.7 * clamp(rr) ** 1.2) * (0.72 + 0.28 * clamp(p[1] / H));
    return { n, ao };
  };
  return finish(B, crown);
}

export function buildSpecies() {
  return [
    pine(7),
    deciduous(21, {
      bark: LAYER.bark, leaf: LAYER.oak, heightEst: 12, trunkLen: 4.2, trunkR: 0.4, depthMax: 4,
      children: [4, 3, 3, 2], childStart: [0.72, 0.4, 0.45, 0.5], angle: [0.78, 0.68, 0.72, 0.8],
      lenRatio: [0.78, 0.7, 0.66, 0.62], apical: [], radRatio: 0.62, taper: 0.55, up: [0.1, 0.3, 0.12, -0.05, -0.2],
      wiggle: 0.35, leafDepth: 3, leaves: [9, 11], leafSize: 1.35, leafUp: 0.35,
    }),
    deciduous(5, {
      bark: LAYER.birchBark, leaf: LAYER.birch, heightEst: 16, trunkLen: 13.5, trunkR: 0.22, depthMax: 3,
      children: [10, 3, 3], childStart: [0.33, 0.35, 0.4], angle: [0.62, 0.6, 0.75],
      lenRatio: [0.36, 0.6, 0.62], apical: [0.62], radRatio: 0.42, taper: 0.22, up: [0.0, 0.45, -0.3, -0.7],
      wiggle: 0.2, leafDepth: 2, leaves: [7, 10], leafSize: 1.05, leafUp: -0.1,
    }),
  ];
}

// ---------------------------------------------------------------- textures

function drawLeaves(ctx, mask, R, kind) {
  const bg = { pine: '#203a1c', oak: '#2f4a1b', birch: '#47622a' }[kind];
  ctx.fillStyle = mask ? '#000' : bg;
  ctx.fillRect(0, 0, TEX, TEX);
  const C = (h, s, l) => (mask ? '#fff' : `hsl(${h},${s}%,${l}%)`);
  ctx.lineCap = 'round';
  if (kind === 'pine') {
    ctx.strokeStyle = C(28, 35, 20); ctx.lineWidth = 8;
    ctx.beginPath(); ctx.moveTo(6, 256); ctx.lineTo(506, 256); ctx.stroke();
    for (let x = 12; x < 500; x += 4.5) {
      for (const side of [-1, 1]) {
        const ramp = Math.min(1, x / 70) * (1 - 0.3 * (x / 500));
        const l = (120 + R() * 50) * ramp;
        ctx.strokeStyle = C(100 + R() * 28, 30 + R() * 16, 11 + R() * 13);
        ctx.lineWidth = 3 + R() * 1.5;
        ctx.beginPath(); ctx.moveTo(x, 256 + side * 3);
        ctx.quadraticCurveTo(x + l * 0.2, 256 + side * l * 0.6, x + l * 0.5, 256 + side * l * (0.9 + R() * 0.1));
        ctx.stroke();
      }
    }
    return;
  }
  const oak = kind === 'oak';
  ctx.strokeStyle = C(30, 30, 24); ctx.lineWidth = oak ? 7 : 5;
  const stem = (t) => [256 + Math.sin(t * 3) * 20, 505 - t * 470];
  ctx.beginPath();
  for (let t = 0; t <= 1.001; t += 0.05) { const [x, y] = stem(t); t === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); }
  ctx.stroke();
  const n = oak ? 12 : 17;
  for (let i = 0; i <= n; i++) {
    const t = i === n ? 0.97 : 0.1 + (0.82 * i) / (n - 1);
    const [px, py] = stem(t);
    const side = i % 2 ? 1 : -1;
    const ang = i === n ? -Math.PI / 2 : -Math.PI / 2 + side * (0.75 + R() * 0.45);
    const L = (oak ? 165 : 105) * (1 - 0.45 * Math.abs(t - 0.55)) * (0.85 + R() * 0.3);
    const W = L * (oak ? 0.36 : 0.5);
    ctx.save(); ctx.translate(px, py); ctx.rotate(ang);
    ctx.fillStyle = C(oak ? 90 + R() * 22 : 78 + R() * 18, 32 + R() * 18, (oak ? 15 : 22) + R() * 13);
    ctx.beginPath(); ctx.moveTo(0, 0);
    const steps = 24;
    const wAt = (s) => W * Math.sin(Math.PI * s) ** (oak ? 0.7 : 0.9) * (oak ? 1 + 0.28 * Math.sin(s * Math.PI * 9) : 1) * (s > 0.85 && !oak ? 1 - (s - 0.85) * 3 : 1);
    for (let k = 1; k <= steps; k++) { const s = k / steps; ctx.lineTo(L * s, -wAt(s) * 0.5); }
    for (let k = steps; k >= 0; k--) { const s = k / steps; ctx.lineTo(L * s, wAt(s) * 0.5); }
    ctx.fill();
    ctx.strokeStyle = C(80, 30, 16 + R() * 8); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(L * 0.92, 0); ctx.stroke();
    ctx.restore();
  }
}

function drawBark(ctx, R, birch) {
  ctx.fillStyle = birch ? '#e4dfd3' : '#4b3b2c';
  ctx.fillRect(0, 0, TEX, TEX);
  const wrap = (fn) => { for (const dx of [-TEX, 0, TEX]) for (const dy of [-TEX, 0, TEX]) fn(dx, dy); };
  if (!birch) {
    for (let i = 0; i < 520; i++) {
      const x = R() * TEX, y = R() * TEX, h = 40 + R() * 180, w = 2 + R() * 7;
      const l = 12 + R() * 22;
      ctx.fillStyle = `hsl(28,${20 + R() * 15}%,${l}%)`;
      wrap((dx, dy) => ctx.fillRect(x + dx, y + dy, w, h));
    }
  } else {
    for (let i = 0; i < 200; i++) {
      const x = R() * TEX, y = R() * TEX, w = 10 + R() * 50, h = 2 + R() * 6;
      ctx.fillStyle = `hsl(30,10%,${10 + R() * 25}%)`;
      wrap((dx, dy) => ctx.fillRect(x + dx, y + dy, w, h));
    }
    for (let i = 0; i < 60; i++) {
      const x = R() * TEX, y = R() * TEX, w = 30 + R() * 80, h = 20 + R() * 60;
      ctx.fillStyle = `hsla(40,15%,${60 + R() * 20}%,0.35)`;
      wrap((dx, dy) => ctx.fillRect(x + dx, y + dy, w, h));
    }
  }
}

function mips(rgba) {
  const levels = [{ size: TEX, data: rgba }];
  let size = TEX, src = rgba, level = 0;
  while (size > 1) {
    const s2 = size >> 1, dst = new Uint8Array(s2 * s2 * 4);
    level++;
    for (let y = 0; y < s2; y++)
      for (let x = 0; x < s2; x++)
        for (let c = 0; c < 4; c++) {
          const i = (a, b) => ((y * 2 + b) * size + (x * 2 + a)) * 4 + c;
          let v = (src[i(0, 0)] + src[i(1, 0)] + src[i(0, 1)] + src[i(1, 1)]) / 4;
          if (c === 3) v = Math.min(255, v * (1 + 0.1 * level)); // keep foliage coverage in the distance
          dst[(y * s2 + x) * 4 + c] = v;
        }
    levels.push({ size: s2, data: dst });
    src = dst; size = s2;
  }
  return levels;
}

// Returns 5 layers of mip chains (rgba8, sRGB colour, straight alpha).
export function buildTextures() {
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = TEX; return c.getContext('2d', { willReadFrequently: true }); };
  const layers = [];
  for (const kind of ['pine', 'oak', 'birch']) {
    const col = mk(), msk = mk();
    drawLeaves(col, false, rng(kind.length * 99), kind);
    drawLeaves(msk, true, rng(kind.length * 99), kind);
    const a = col.getImageData(0, 0, TEX, TEX).data, m = msk.getImageData(0, 0, TEX, TEX).data;
    const out = new Uint8Array(TEX * TEX * 4);
    for (let i = 0; i < TEX * TEX; i++) { out[i * 4] = a[i * 4]; out[i * 4 + 1] = a[i * 4 + 1]; out[i * 4 + 2] = a[i * 4 + 2]; out[i * 4 + 3] = m[i * 4]; }
    layers.push(mips(out));
  }
  for (const birch of [false, true]) {
    const ctx = mk();
    drawBark(ctx, rng(birch ? 3 : 4), birch);
    layers.push(mips(new Uint8Array(ctx.getImageData(0, 0, TEX, TEX).data)));
  }
  return layers;
}
