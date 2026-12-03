// Planetfall: the air. Shared uniforms, the precomputed atmosphere tables, and the TSL helpers every
// shader lights itself with.
//
// The model is Rayleigh + Mie + an ozone layer over a spherical planet. Three tables are integrated on
// the CPU at start-up: transmittance to the top of the atmosphere (after Bruneton), the multiple
// scattering term (after Hillaire 2020) and the sky's irradiance on the ground. View rays are then
// marched in the shader with those tables, so the same code draws the limb from orbit, the blue of
// noon and the band of a sunset, and there is no seam between them.

import * as THREE from 'three/webgpu';
import {
  Fn, If, Loop, uniform, float, int, vec2, vec3, vec4, texture, texture3D, max, min, mix, exp, sqrt, pow, abs, dot, cross, length, normalize,
  smoothstep, clamp, atan, asin, sin, cos, floor, fract, select, saturate,
} from 'three/tsl';
import { R, ATMO_H, CLOUD_BASE, CLOUD_TOP, RING_IN, RING_OUT } from './planet.js';

const PI = Math.PI;
export const ATM = {
  betaR: [8.2e-6, 18.6e-6, 44.5e-6], HR: 8000,
  betaM: 5.2e-6, betaMext: 5.8e-6, HM: 1300, g: 0.78,
  betaO: [0.9e-6, 2.6e-6, 0.12e-6], O_MID: 22000, O_HALF: 13000,
  ground: 0.22,
};
export const SUN = { color: [1.0, 0.955, 0.9], intensity: 20, angle: 0.011 };
const Rt = R + ATMO_H, HH = Math.sqrt(Rt * Rt - R * R);
const TW = 256, TH = 64, MS = 32, IRR = 64;

// ---------------------------------------------------------------- uniforms shared by every shader
export const U = {
  camPos: uniform(new THREE.Vector3(0, R * 2, 0)),      // planet space, float32: good for directions and coarse things
  camAlt: uniform(R),                                   // metres above sea level, exact
  camUp: uniform(new THREE.Vector3(0, 1, 0)),
  camMod1k: uniform(new THREE.Vector3()),               // camera position modulo 1024 m, exact: for tiling detail
  camMod32k: uniform(new THREE.Vector3()),              // and modulo 32768 m, for the clouds
  camRot: uniform(new THREE.Matrix3()),                 // view to planet rotation
  tanFov: uniform(new THREE.Vector2(1, 1)),
  sunDir: uniform(new THREE.Vector3(1, 0, 0)),
  skyRot: uniform(new THREE.Matrix3()),                 // planet to star-field rotation
  moon1: uniform(new THREE.Vector3(0, 1, 0)), moon2: uniform(new THREE.Vector3(0, 0, 1)),
  time: uniform(0),
  windAngle: uniform(0),
  exposure: uniform(1),
  marchPow: uniform(1),
  cloudsOn: uniform(0),
  cloudN: uniform(44), lightN: uniform(4), lightBase: uniform(90), lightRatio: uniform(2.1),   // how finely the clouds are marched; coarser from far away
  night: uniform(0),
};
if (new URLSearchParams(globalThis.location?.search).has('dbg')) U.dbg = uniform(0);

// ---------------------------------------------------------------- CPU side
const dens = (h) => [Math.exp(-h / ATM.HR), Math.exp(-h / ATM.HM), Math.max(0, 1 - Math.abs(h - ATM.O_MID) / ATM.O_HALF)];
const hg = (c, g) => (1 - g * g) / (4 * PI * Math.pow(1 + g * g - 2 * g * c, 1.5));

function bakeTransmittance() {
  const T = new Float32Array(TW * TH * 3);
  for (let j = 0; j < TH; j++) for (let i = 0; i < TW; i++) {
    const xr = j / (TH - 1), xm = i / (TW - 1);
    const rho = HH * xr, r = Math.sqrt(rho * rho + R * R);
    const dmin = Rt - r, dmax = rho + HH, d = dmin + xm * (dmax - dmin);
    const mu = d === 0 ? 1 : Math.max(-1, Math.min(1, (HH * HH - rho * rho - d * d) / (2 * r * d)));
    let oR = 0, oM = 0, oO = 0; const N = 48, dt = d / N;
    for (let k = 0; k < N; k++) {
      const t = (k + 0.5) * dt, h = Math.sqrt(r * r + t * t + 2 * r * mu * t) - R, D = dens(h);
      oR += D[0] * dt; oM += D[1] * dt; oO += D[2] * dt;
    }
    for (let c = 0; c < 3; c++) T[(j * TW + i) * 3 + c] = Math.exp(-(ATM.betaR[c] * oR + ATM.betaMext * oM + ATM.betaO[c] * oO));
  }
  return T;
}
const TLUT = bakeTransmittance();
const tOut = [0, 0, 0];
function sampleT(h, mu) {
  h = Math.max(0, Math.min(ATMO_H, h));
  const r = R + h, rho = Math.sqrt(h * (2 * R + h));
  const d = Math.max(0, -r * mu + Math.sqrt(Math.max(0, r * r * mu * mu + (ATMO_H - h) * (2 * R + ATMO_H + h))));
  const dmin = ATMO_H - h, dmax = rho + HH;
  const x = Math.max(0, Math.min(1, (d - dmin) / (dmax - dmin))) * (TW - 1), y = (rho / HH) * (TH - 1);
  const x0 = Math.min(TW - 2, Math.floor(x)), y0 = Math.min(TH - 2, Math.floor(y)), fx = x - x0, fy = y - y0;
  for (let c = 0; c < 3; c++) {
    const a = TLUT[(y0 * TW + x0) * 3 + c], b = TLUT[(y0 * TW + x0 + 1) * 3 + c], e = TLUT[((y0 + 1) * TW + x0) * 3 + c], f = TLUT[((y0 + 1) * TW + x0 + 1) * 3 + c];
    tOut[c] = (a + (b - a) * fx) * (1 - fy) + (e + (f - e) * fx) * fy;
  }
  return tOut;
}
const horizonMu = (h) => -Math.sqrt(h * (2 * R + h)) / (R + h);
const sunVisCPU = (h, mu) => { const t = Math.max(0, Math.min(1, (mu - horizonMu(h) + SUN.angle) / (2 * SUN.angle))); return t * t * (3 - 2 * t); };

// march a ray on the CPU from height h in direction (dx, dy) of the plane holding the zenith and the sun
function marchCPU(h0, dx, dy, dz, sx, sy, steps, iso, MSLUT) {
  const r0 = R + h0;
  // ray: origin (0, r0, 0)
  const b = r0 * dy, cG = r0 * r0 - R * R, cT = r0 * r0 - Rt * Rt;
  let tMax = -b + Math.sqrt(Math.max(0, b * b - cT)), ground = false;
  const dg = b * b - cG;
  if (dg >= 0 && b < 0) { const tg = -b - Math.sqrt(dg); if (tg > 0) { tMax = tg; ground = true; } }
  const L = [0, 0, 0], T = [1, 1, 1], F = [0, 0, 0];
  const cosS = dx * sx + dy * sy, pR = iso ? 1 / (4 * PI) : 3 / (16 * PI) * (1 + cosS * cosS), pM = iso ? 1 / (4 * PI) : hg(cosS, ATM.g);
  const dt = tMax / steps;
  for (let k = 0; k < steps; k++) {
    const t = (k + 0.5) * dt, px = dx * t, py = r0 + dy * t, pz = dz * t, r = Math.sqrt(px * px + py * py + pz * pz), h = Math.max(0, r - R);
    const D = dens(h), mus = (px * sx + py * sy) / r, Ts = sampleT(h, mus), vis = sunVisCPU(h, mus);
    for (let c = 0; c < 3; c++) {
      const sR = ATM.betaR[c] * D[0], sM = ATM.betaM * D[1], ext = sR + ATM.betaMext * D[1] + ATM.betaO[c] * D[2];
      let S = Ts[c] * vis * (sR * pR + sM * pM);
      if (MSLUT) S += MSLUT(h, mus, c) * (sR + sM);
      const e = Math.exp(-ext * dt), k1 = ext > 1e-12 ? (1 - e) / ext : dt;
      L[c] += T[c] * S * k1; F[c] += T[c] * (sR + sM) * k1; T[c] *= e;
    }
  }
  if (ground) {
    const px = dx * tMax, py = r0 + dy * tMax, mus = (px * sx + py * sy) / R, Ts = sampleT(0, mus), vis = sunVisCPU(0, mus);
    for (let c = 0; c < 3; c++) L[c] += T[c] * Ts[c] * vis * Math.max(0, mus) * ATM.ground / PI;
  }
  return { L, F, T };
}

function bakeMultiScatter() {
  const out = new Float32Array(MS * MS * 3), N = 8;
  for (let j = 0; j < MS; j++) for (let i = 0; i < MS; i++) {
    const mus = (i + 0.5) / MS * 2 - 1, h = (j + 0.5) / MS * ATMO_H;
    const sx = Math.sqrt(1 - mus * mus), sy = mus, L2 = [0, 0, 0], F = [0, 0, 0];
    for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) {
      const ct = 1 - 2 * (a + 0.5) / N, st = Math.sqrt(1 - ct * ct), ph = 2 * PI * (b + 0.5) / N;
      const m = marchCPU(h, st * Math.cos(ph), ct, st * Math.sin(ph), sx, sy, 16, true, null);
      for (let c = 0; c < 3; c++) { L2[c] += m.L[c] / (N * N); F[c] += m.F[c] / (N * N); }
    }
    for (let c = 0; c < 3; c++) out[(j * MS + i) * 3 + c] = L2[c] / (1 - Math.min(0.95, F[c]));
  }
  return out;
}
const MSL = bakeMultiScatter();
function sampleMS(h, mus, c) {
  const x = Math.max(0, Math.min(MS - 1.001, (mus * 0.5 + 0.5) * MS - 0.5)), y = Math.max(0, Math.min(MS - 1.001, h / ATMO_H * MS - 0.5));
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const a = MSL[(y0 * MS + x0) * 3 + c], b = MSL[(y0 * MS + x0 + 1) * 3 + c], e = MSL[((y0 + 1) * MS + x0) * 3 + c], f = MSL[((y0 + 1) * MS + x0 + 1) * 3 + c];
  return (a + (b - a) * fx) * (1 - fy) + (e + (f - e) * fx) * fy;
}

// irradiance of the whole sky on level ground, by sun height; x: mu from -0.35 to 1
const IRR_MIN = -0.35;
function bakeIrradiance() {
  const out = new Float32Array(IRR * 3), NA = 10, NB = 20;
  for (let i = 0; i < IRR; i++) {
    const mus = IRR_MIN + (i + 0.5) / IRR * (1 - IRR_MIN), sx = Math.sqrt(1 - mus * mus), sy = mus, E = [0, 0, 0];
    for (let a = 0; a < NA; a++) for (let b = 0; b < NB; b++) {
      const ct = (a + 0.5) / NA, st = Math.sqrt(1 - ct * ct), ph = 2 * PI * (b + 0.5) / NB;
      const m = marchCPU(30, st * Math.cos(ph), ct, st * Math.sin(ph), sx, sy, 20, false, sampleMS);
      for (let c = 0; c < 3; c++) E[c] += m.L[c] * ct * 2 * PI / (NA * NB);
    }
    out[i * 3] = E[0]; out[i * 3 + 1] = E[1]; out[i * 3 + 2] = E[2];
  }
  return out;
}
const IRRL = bakeIrradiance();

function halfTex(src, w, h) {
  const d = new Uint16Array(w * h * 4);
  for (let i = 0; i < w * h; i++) { for (let c = 0; c < 3; c++) d[i * 4 + c] = THREE.DataUtils.toHalfFloat(src[i * 3 + c]); d[i * 4 + 3] = THREE.DataUtils.toHalfFloat(1); }
  const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat, THREE.HalfFloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.generateMipmaps = false; t.needsUpdate = true;
  return t;
}
export const texT = halfTex(TLUT, TW, TH), texMS = halfTex(MSL, MS, MS), texIrr = halfTex(IRRL, IRR, 1);

// what colour the sun and the sky are for something standing at height h (CPU: for the HUD, exposure, sound)
export function sunColorAt(h, mu) { const t = sampleT(h, mu), v = sunVisCPU(h, mu); return [t[0] * v, t[1] * v, t[2] * v]; }

// ---------------------------------------------------------------- the ring: one strip of colour and opacity by radius
export const ringTex = (() => {
  const W = 1024, d = new Uint8Array(W * 4);
  let s = 4242; const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) | 0; return (s >>> 8) / 16777216; };
  const k = []; for (let i = 0; i < 40; i++) k.push([rnd() * 6.283, 3 + rnd() * rnd() * 260, rnd()]);
  for (let i = 0; i < W; i++) {
    const x = i / (W - 1);
    let a = 0.55, w = 0;
    for (const [ph, f, am] of k) { a += Math.sin(x * f + ph) * am * 0.11; w += Math.sin(x * f * 0.37 + ph * 1.7) * am * 0.05; }
    a = Math.max(0, Math.min(1, a));
    // gaps, a bright inner ring, and soft edges
    const gap = (c, wd) => 1 - Math.exp(-(((x - c) / wd) ** 2));
    a *= gap(0.33, 0.02) * gap(0.61, 0.008) * gap(0.845, 0.012) * Math.min(1, x / 0.04) * Math.min(1, (1 - x) / 0.06);
    a *= 0.35 + 0.65 * Math.min(1, Math.max(0, (x - 0.02) * 3)) * (x < 0.33 ? 0.55 : 1);
    const warm = 0.5 + w + 0.3 * x;
    d[i * 4] = 255 * Math.min(1, 0.80 + 0.12 * warm); d[i * 4 + 1] = 255 * Math.min(1, 0.70 + 0.1 * warm); d[i * 4 + 2] = 255 * Math.min(1, 0.58 + 0.04 * warm);
    d[i * 4 + 3] = 255 * a * 0.8;
  }
  const t = new THREE.DataTexture(d, W, 1, THREE.RGBAFormat);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true;
  return t;
})();

// ---------------------------------------------------------------- cloud textures, filled in by the workers
function tex3(n) {
  const t = new THREE.Data3DTexture(new Uint8Array(n * n * n * 4), n, n, n);
  t.format = THREE.RGBAFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.generateMipmaps = false; t.needsUpdate = true;
  return t;
}
export const SHAPE_N = 96, DETAIL_N = 32, GRAD_N = 64, WX_W = 2048, WX_H = 1024;
export const texShape = tex3(SHAPE_N), texDetail = tex3(DETAIL_N), texGrad = tex3(GRAD_N);
export const texWeather = new THREE.DataTexture(new Uint8Array(WX_W * WX_H * 4), WX_W, WX_H, THREE.RGBAFormat);
texWeather.minFilter = texWeather.magFilter = THREE.LinearFilter; texWeather.wrapS = THREE.RepeatWrapping; texWeather.wrapT = THREE.ClampToEdgeWrapping; texWeather.generateMipmaps = false; texWeather.needsUpdate = true;

// ---------------------------------------------------------------- TSL
// smoothstep that is also defined when the edges run backwards (WGSL's own is not)
export const sst = (a, b, x) => {
  const span = typeof a === 'number' && typeof b === 'number' ? b - a : float(b).sub(a);
  const t = saturate(float(x).sub(a).div(span));
  return t.mul(t).mul(t.mul(-2).add(3));
};
const cBetaR = vec3(...ATM.betaR), cBetaO = vec3(...ATM.betaO);
export const sunE = vec3(SUN.color[0] * SUN.intensity, SUN.color[1] * SUN.intensity, SUN.color[2] * SUN.intensity);

// transmittance from height h towards cosine-of-zenith mu, out to space
const tUV = (h, mu) => {
  const hc = clamp(h, 0, ATMO_H), r = hc.add(R);
  const rho = sqrt(hc.mul(hc.add(2 * R)));
  const disc = r.mul(mu).mul(r.mul(mu)).add(float(ATMO_H).sub(hc).mul(hc.add(2 * R + ATMO_H)));
  const d = max(0, r.mul(mu).negate().add(sqrt(max(disc, 0))));
  const dmin = float(ATMO_H).sub(hc), dmax = rho.add(HH);
  const xm = clamp(d.sub(dmin).div(dmax.sub(dmin)), 0, 1), xr = rho.div(HH);
  return vec2(xm.mul((TW - 1) / TW).add(0.5 / TW), xr.mul((TH - 1) / TH).add(0.5 / TH));
};
export const transmittance = Fn(([h, mu]) => texture(texT, tUV(h, mu)).level(0).rgb);
// the sun's disc as seen from height h: transmittance times how much of it clears the horizon
export const sunLight = Fn(([h, mu]) => {
  const hc = max(h, 0), muH = sqrt(hc.mul(hc.add(2 * R))).div(hc.add(R)).negate();
  const vis = sst(-SUN.angle, SUN.angle, mu.sub(muH));
  return texture(texT, tUV(h, mu)).level(0).rgb.mul(vis);
});
export const multiScatter = Fn(([h, mu]) => texture(texMS, vec2(mu.mul(0.5).add(0.5), clamp(h.div(ATMO_H), 0, 1))).level(0).rgb);
// light from the whole sky on level ground, with the ring and the stars standing in once the sun has gone
export const skyIrradiance = Fn(([mu]) => texture(texIrr, vec2(clamp(mu.sub(IRR_MIN).div(1 - IRR_MIN), 0, 1), 0.5)).level(0).rgb.mul(sunE).add(vec3(0.016, 0.021, 0.034)));

export const phaseR = (c) => c.mul(c).add(1).mul(3 / (16 * PI));
export const phaseHG = (c, g) => float(1 - g * g).div(pow(float(1 + g * g).sub(c.mul(2 * g)), 1.5).mul(4 * PI));

// height above the sea of the point t along a ray that starts at height h0 (radius r0) with zenith cosine mu
export const rayHeight = (h0, mu, t) => {
  const r0 = h0.add(R), r = sqrt(max(r0.mul(r0).add(t.mul(mu).mul(r0).mul(2)).add(t.mul(t)), 1));
  return h0.mul(h0.add(2 * R)).add(t.mul(mu).mul(r0).mul(2)).add(t.mul(t)).div(r.add(R));
};

// distances at which a ray from height h0 enters and leaves the shell of height H; x > y means it misses
export const shellHit = (h0, mu, H) => {
  const r0 = h0.add(R), b = r0.mul(mu), c = h0.sub(H).mul(h0.add(H).add(2 * R));
  const disc = b.mul(b).sub(c), s = sqrt(max(disc, 0));
  return vec3(b.negate().sub(s), b.negate().add(s), disc);
};

// March the atmosphere from t0 to t1 along a view ray. Call inside a Fn; returns { L, T } vars.
export function marchAtmosphere({ h0, mu, dir, t0, t1, steps, jitter, power }) {
  const L = vec3(0).toVar(), T = vec3(1).toVar();
  const len = max(t1.sub(t0), 0).toVar();
  const cosS = dot(dir, U.sunDir).toVar();
  const pR = phaseR(cosS).toVar(), pM = phaseHG(cosS, ATM.g).add(phaseHG(cosS, -0.2).mul(0.12)).toVar();
  const prev = float(0).toVar();
  Loop(steps, ({ i }) => {
    const x1 = pow(float(i).add(1).div(steps), power).toVar();
    const xm = mix(prev, x1, jitter);
    const dt = x1.sub(prev).mul(len).toVar();
    const t = t0.add(xm.mul(len)).toVar();
    prev.assign(x1);
    const h = max(rayHeight(h0, mu, t), 0).toVar();
    const P = U.camPos.add(dir.mul(t));
    const mus = dot(normalize(P), U.sunDir).toVar();
    const dR = exp(h.div(-ATM.HR)), dM = exp(h.div(-ATM.HM)), dO = max(0, abs(h.sub(ATM.O_MID)).div(ATM.O_HALF).oneMinus());
    const sR = cBetaR.mul(dR).toVar(), sM = dM.mul(ATM.betaM).toVar();
    const ext = sR.add(dM.mul(ATM.betaMext)).add(cBetaO.mul(dO)).toVar();
    const S = sunLight(h, mus).mul(sR.mul(pR).add(sM.mul(pM))).add(multiScatter(h, mus).mul(sR.add(sM))).toVar();
    const e = exp(ext.mul(dt).negate()).toVar();
    L.addAssign(T.mul(S).mul(e.oneMinus()).div(max(ext, 1e-12)));
    T.mulAssign(e);
  });
  L.mulAssign(sunE);
  return { L, T };
}

// ---- ring
export const ringSample = (r) => {
  const x = r.sub(RING_IN).div(RING_OUT - RING_IN);
  const s = texture(ringTex, vec2(x, 0.5)).level(0);
  return vec4(s.rgb, s.a.mul(sst(0, 0.004, x)).mul(sst(1, 0.996, x)));
};
// how much sunlight the ring lets through to a point p (planet space)
export const ringShadow = Fn(([p]) => {
  const sy = U.sunDir.y, t = p.y.negate().div(sy);
  const q = p.add(U.sunDir.mul(t));
  const a = ringSample(length(q)).a;
  return select(t.greaterThan(0), a.mul(0.82).oneMinus(), float(1));
});

// ---- clouds
const TWO_PI = PI * 2;
export const weatherUV = (dir) => {
  const ca = cos(U.windAngle), sa = sin(U.windAngle);
  const x = dir.x.mul(ca).sub(dir.z.mul(sa)), z = dir.x.mul(sa).add(dir.z.mul(ca));
  return vec2(atan(z, x).div(TWO_PI).add(0.5), asin(clamp(dir.y, -1, 1)).div(PI).negate().add(0.5));
};
const windDrift = () => vec3(U.time.mul(0.00035), 0, U.time.mul(0.00021));
const rm = (v, a, b) => saturate(v.sub(a).div(max(b.sub(a), 1e-4)));

// a slow bend in where the shape noise is read, so its cells and its 32 km tile never show as a pattern from above
const shapeWarp = (dirU) => texture3D(texGrad, dirU.mul(11.3)).level(0).rgb.sub(0.5).mul(0.42);

// Cloud extinction-ish density (0..1) at a point. pw: position in the 32 km wrapped frame, dirU: unit direction from
// the planet centre, hf: 0..1 height within the cloud layer. detail: also carve the edges with the fine noise.
export function cloudDensity(pw, dirU, hf, detail) {
  const w = texture(texWeather, weatherUV(dirU)).level(0);
  const cov = w.r, type = w.g;
  const top = mix(0.28, 1.0, type);
  const prof = saturate(hf.div(0.07)).mul(saturate(top.sub(hf).div(top.mul(0.5))));
  const s = texture3D(texShape, pw.div(32768).add(windDrift()).add(shapeWarp(dirU))).level(0);
  const fbm = s.g.mul(0.625).add(s.b.mul(0.25)).add(s.a.mul(0.125));
  const base = rm(s.r, fbm.oneMinus().negate().mul(0.7), float(1)).mul(prof);
  const d0 = rm(base, cov.oneMinus(), float(1)).mul(cov);
  if (!detail) return d0;
  const dn = texture3D(texDetail, pw.div(4096).add(windDrift().mul(3))).level(0);
  const dn2 = texture3D(texDetail, pw.div(1024).add(windDrift().mul(7))).level(0);
  const hf2 = dn.r.mul(0.6).add(dn.g.mul(0.25)).add(dn2.r.mul(0.15));
  const md = mix(hf2, hf2.oneMinus(), saturate(hf.mul(4)));
  return rm(d0, md.mul(0.44), float(1));
}

// The same thing for the marcher: nothing is read that an earlier, cheaper read has already ruled out, and
// the fine carving is left off where `near` is false (it is far below a pixel from orbit).
export function cloudDensityStaged(pw, dirU, hf, near) {
  const d = float(0).toVar();
  If(hf.greaterThan(0).and(hf.lessThan(1)), () => {
    const w = texture(texWeather, weatherUV(dirU)).level(0);
    const cov = w.r.toVar();
    If(cov.greaterThan(0.015), () => {
      const top = mix(0.28, 1.0, w.g);
      const prof = saturate(hf.div(0.07)).mul(saturate(top.sub(hf).div(top.mul(0.5))));
      const s = texture3D(texShape, pw.div(32768).add(windDrift()).add(shapeWarp(dirU))).level(0);
      const fbm = s.g.mul(0.625).add(s.b.mul(0.25)).add(s.a.mul(0.125));
      const base = rm(s.r, fbm.oneMinus().negate().mul(0.7), float(1)).mul(prof);
      d.assign(rm(base, cov.oneMinus(), float(1)).mul(cov));
      if (near) If(d.greaterThan(0), () => {
        If(near, () => {
        const dn = texture3D(texDetail, pw.div(4096).add(windDrift().mul(3))).level(0);
        const dn2 = texture3D(texDetail, pw.div(1024).add(windDrift().mul(7))).level(0);
        const hf2 = dn.r.mul(0.6).add(dn.g.mul(0.25)).add(dn2.r.mul(0.15));
        const md = mix(hf2, hf2.oneMinus(), saturate(hf.mul(4)));
          d.assign(rm(d, md.mul(0.44), float(1)));
        }).Else(() => { d.assign(rm(d, float(0.2), float(1))); });        // too far to see the carving: thin it by as much on average
      });
    });
  });
  return d;
}

// Sunlight left after the cloud deck, for the ground at p (planet space, float32) with wrapped position pw.
export const cloudShadow = Fn(([p, pw, h]) => {
  const sh = float(1).toVar();
  If(h.lessThan(CLOUD_TOP).and(U.cloudsOn.greaterThan(0.5)), () => {
    const up = normalize(p), mus = max(dot(up, U.sunDir), 0.08);
    const mid = (CLOUD_BASE + CLOUD_TOP) * 0.42;
    const t = max(float(mid).sub(h), 0).div(mus);
    const d = cloudDensityStaged(pw.add(U.sunDir.mul(t)), normalize(p.add(U.sunDir.mul(t))), float(0.35), null);
    sh.assign(mix(float(1), exp(d.mul(-9)).mul(0.84).add(0.16), sst(CLOUD_TOP, CLOUD_BASE, h)));
  });
  return sh;
});

export { PI };
