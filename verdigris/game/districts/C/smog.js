// Soft smog / smoke layers for districts C + D (owner: district-C/D builder).
// The engine's `steam` volume is opaque with a dithered threshold edge, which reads as "bubbly" blobs. These are
// `custom` layers with their own alpha-blended shaders: domain-warped fbm density, colour graded by height
// (glowing from below), alpha quantised to many levels with a 4x4 Bayer dither -> soft, fine-grained pixel smog.
//   smogBank({y, h, parallax, ...})   horizontal bank with a billowing top edge, densest at the bottom.
//   plume({x, y, h, parallax, ...})   rising smoke column from a chimney / stack, widening and drifting.
// Both return a layer def usable in room/district `layers` or `front` arrays.
import { Program, FS_VS, drawFullscreen, GLSL_COMMON } from '../../../engine/gl.js';
import { rgbf } from '../../../engine/pixel.js';

const HEAD = `#version 300 es
precision highp float; precision highp int;
${GLSL_COMMON}
`;

const BANK_FS = HEAD + `
uniform vec2 uRes; uniform float uY, uH, uEdge, uScroll, uScrollY, uScale, uSpeed, uTime, uSeed, uDensity, uMaxA, uLevels, uFloor;
uniform vec3 uTop, uBot, uHi; uniform vec4 uGlow; uniform vec2 uX; uniform float uPuff;
out vec4 o;
void main(){
  vec2 fc = gl_FragCoord.xy; vec2 P = vec2(floor(fc.x) + 0.5, uRes.y - floor(fc.y) - 0.5);
  if (P.x < uX.x || P.x > uX.y) discard;
  vec2 W = vec2(P.x + uScroll, P.y + uScrollY);
  float t = uTime * uSpeed;
  // rounded cumulus tops: two octaves of hashed half-circle bumps + a little fbm wobble
  float xa = W.x / uPuff + t * 0.08, ca = floor(xa), fa = fract(xa);
  float xb = W.x / (uPuff * 0.55) - t * 0.05 + 0.37, cb = floor(xb), fb = fract(xb);
  float ba = sqrt(max(0.0, 1.0 - (2.0 * fa - 1.0) * (2.0 * fa - 1.0))) * (0.35 + 0.65 * hash12(vec2(ca, uSeed)));
  float bb = sqrt(max(0.0, 1.0 - (2.0 * fb - 1.0) * (2.0 * fb - 1.0))) * (0.3 + 0.7 * hash12(vec2(cb, uSeed + 3.0)));
  float e1 = vnoise(vec2(W.x * uScale * 0.8 - t * 0.6, uSeed + 7.3));
  float edge = uY - uEdge * max(ba, bb * 0.75) + (e1 - 0.5) * uEdge * 0.5;
  float k = (P.y - edge) / uH;
  if (k < -0.25) discard;
  // perf: deep inside the bank the density saturates, so skip the noise there (flat graded colour)
  float puff = 0.6;
  if (k < 1.9) {
    vec2 q = vec2(W.x * 0.6, W.y) * uScale;
    float w0 = vnoise(q + vec2(t, uSeed));
    vec2 wp = vec2(w0, 1.0 - w0);
    vec2 r0 = q * 1.5 + wp * 1.8 + vec2(t * 0.6, 0.0);
    float n = (vnoise(r0) * 0.667 + vnoise(r0 * 2.03 + 17.1) * 0.333);
    float wv = vnoise(q * 2.4 + wp * 0.9 + vec2(t * 0.3, uSeed));
    wv = wv * wv * (3.0 - 2.0 * wv);
    puff = mix(0.6, wv * 0.55 + n * 0.65, 1.0 - smoothstep(1.3, 1.9, k));
  }
  float body = smoothstep(-0.25, 0.6, k);
  float a = body * uDensity * smoothstep(0.2, 0.8, puff + k * 0.3) * 1.25 + uFloor * smoothstep(0.6, 2.0, k);
  a = clamp(a, 0.0, uMaxA);
  float g = clamp(k * 0.45 + (puff - 0.45) * 1.3, 0.0, 1.0);
  vec3 c = mix(uTop, uBot, g);
  c = mix(c, uHi, smoothstep(0.6, 0.95, puff) * 0.6 * clamp(k + 0.25, 0.0, 1.0));
  if (uGlow.w > 0.0) { float gd = length((P - uGlow.xy) * vec2(1.0, 1.6)) / uGlow.z; float gg = uGlow.w * pow(max(0.0, 1.0 - gd), 1.5); c += uHi * gg; a = min(uMaxA, a + gg * body * 0.4); }
  float aq = floor(a * uLevels + bayer4(fc)) / uLevels;
  if (aq <= 0.0) discard;
  o = vec4(c, aq);
}`;

const PLUME_FS = HEAD + `
uniform vec2 uRes, uSrc, uDrift, uLdir; uniform float uH, uW0, uW1, uSpeed, uTime, uSeed, uScale, uDensity, uLevels, uHard, uMaxA, uFade;
uniform vec3 uDark, uLight, uHi;
out vec4 o;
void main(){
  vec2 fc = gl_FragCoord.xy; vec2 P = vec2(floor(fc.x) + 0.5, uRes.y - floor(fc.y) - 0.5);
  float v = (uSrc.y - P.y) / uH;
  if (v < -0.06 || v > 1.0) discard;
  float vv = max(v, 0.0), t = uTime * uSpeed;
  float wob = (vnoise(vec2(vv * 2.5 - t * 0.7, uSeed)) - 0.5) * uW1 * 0.9 * vv;
  float cx = uSrc.x + uDrift.x * uH * pow(vv, 1.5) + wob;
  float w = mix(uW0, uW1, pow(vv, 0.75));
  float dx = (P.x - cx) / w;
  if (abs(dx) > 1.6) discard;
  vec2 qq = vec2(P.x - cx, P.y - uSrc.y) / uScale + vec2(uSeed, t * 1.6);
  float w0 = vnoise(qq * 0.7); vec2 wp = vec2(w0, 1.0 - w0);
  vec2 r0 = qq + wp * 1.6;
  float n = vnoise(r0) * 0.6 + vnoise(r0 * 2.03 + 17.1) * 0.28 + vnoise(r0 * 4.1 + 3.3) * 0.12;
  float prof = 1.0 - dx * dx;
  float a = (prof * 0.9 + (n - 0.5) * 1.3) * uDensity;
  a *= smoothstep(-0.06, 0.1, v) * (1.0 - smoothstep(uFade, 1.0, v));
  a = mix(a, smoothstep(0.25, 0.45, a), uHard);
  a = clamp(a, 0.0, uMaxA);
  float lit = clamp(0.45 + dx * uLdir.x * 0.35 + (n - 0.5) * 1.3 - vv * 0.25 * uLdir.y, 0.0, 1.0);
  vec3 c = mix(uDark, uLight, lit);
  c = mix(c, uHi, smoothstep(0.7, 1.0, lit) * 0.6);
  float aq = floor(a * uLevels + bayer4(fc)) / uLevels;
  if (aq <= 0.0) discard;
  o = vec4(c, aq);
}`;

const progs = new WeakMap();
function prog(gl, key, fs) {
  let m = progs.get(gl); if (!m) progs.set(gl, (m = {}));
  return m[key] || (m[key] = new Program(gl, FS_VS, fs, 'smog:' + key));
}
const blendOn = (gl) => { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); };
// Draw the fullscreen pass clipped to a buffer-space rect (y down). Returns false if the rect is empty.
function scissored(gl, r, x0, y0, x1, y1) {
  x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(r.W, Math.ceil(x1)); y1 = Math.min(r.H, Math.ceil(y1));
  if (x1 <= x0 || y1 <= y0) return false;
  gl.enable(gl.SCISSOR_TEST); gl.scissor(x0, r.H - y1, x1 - x0, y1 - y0);
  drawFullscreen(gl);
  gl.disable(gl.SCISSOR_TEST);
  return true;
}

// o: {y (layer-space top of bank), h (px to full density), edge (billow amplitude px), parallax, scale, speed, seed,
//     density, maxA, levels, floor (extra density deep below), top, bot, hi (colours), glow:{x,y,r,strength}, x0, x1}
export function smogBank(o = {}) {
  if (!o.legacy) return { kind: 'bank', smog: true, ...o }; // atmosphere pass: engine-native posterised bank (renderer _fogLayer), same options
  const par = o.parallax ?? 0.8, topC = rgbf(o.top || '#14574a'), bot = rgbf(o.bot || '#5cc4ae'), hi = rgbf(o.hi || '#9ff0dc');
  return {
    kind: 'custom', smog: true,
    draw(r) {
      const [, by] = r.toBuf(0, o.y, par);
      const edge = o.edge ?? 10, top = by - edge * 1.4 - (o.h ?? 60) * 0.25 - 2;
      const xr0 = o.x0 !== undefined ? r.toBuf(o.x0, 0, par)[0] : 0, xr1 = o.x1 !== undefined ? r.toBuf(o.x1, 0, par)[0] : r.W;
      if (top >= r.H || xr1 <= 0 || xr0 >= r.W) return;
      const gl = r.gl, p = prog(gl, 'bank', BANK_FS);
      const gw = o.glow ? [...r.toBuf(o.glow.x, o.glow.y, par), o.glow.r, o.glow.strength ?? 0.5] : [0, 0, 1, 0];
      const xr = o.x0 !== undefined ? [r.toBuf(o.x0, 0, par)[0], r.toBuf(o.x1, 0, par)[0]] : [-1e5, 1e5];
      blendOn(gl);
      p.use().set({ uRes: [r.W, r.H], uY: by, uH: o.h ?? 60, uEdge: o.edge ?? 10, uScroll: r.cam.x * par, uScrollY: r.cam.y * par,
        uScale: o.scale ?? 0.025, uSpeed: o.speed ?? 0.05, uTime: r.time, uSeed: o.seed ?? 1, uDensity: o.density ?? 0.8, uMaxA: o.maxA ?? 0.85,
        uLevels: o.levels ?? 10, uFloor: o.floor ?? 0.2, uPuff: o.puff ?? 46, uTop: topC, uBot: bot, uHi: hi, uGlow: gw, uX: xr });
      scissored(gl, r, xr0, top, xr1, r.H);
      gl.disable(gl.BLEND);
    },
  };
}

// o: {x, y (source, layer space), h, w0, w1, parallax, drift:[dx, _] (x offset per height at the top), scale, speed, seed,
//     density, hard (0 soft .. 1 chunky), levels, maxA, fade, dark, light, hi, ldir:[x, y]}
export function plume(o = {}) {
  if (!o.legacy) return { kind: 'plume', smog: true, ...o }; // atmosphere pass: engine-native posterised plume (renderer _plumeLayer), same options
  const par = o.parallax ?? 0.5, dark = rgbf(o.dark || '#0f463b'), light = rgbf(o.light || '#3f927d'), hi = rgbf(o.hi || o.light || '#5cb8a2');
  const H = o.h ?? 110, W1 = o.w1 ?? H * 0.45, W0 = o.w0 ?? Math.max(3, W1 * 0.12);
  return {
    kind: 'custom', smog: true,
    draw(r) {
      const [sx, sy] = r.toBuf(o.x, o.y, par);
      const dr = o.drift || [0.5, 0];
      const reach = Math.abs(dr[0]) * H + W1 * 2;
      if (sx + reach < -10 || sx - reach > r.W + 10 || sy < -10 || sy - H > r.H + 10) return;
      const gl = r.gl, p = prog(gl, 'plume', PLUME_FS);
      blendOn(gl);
      p.use().set({ uRes: [r.W, r.H], uSrc: [sx, sy], uDrift: dr, uLdir: o.ldir || [-0.6, 0.6], uH: H, uW0: W0, uW1: W1,
        uSpeed: o.speed ?? 0.25, uTime: r.time, uSeed: o.seed ?? 1, uScale: o.scale ?? 14, uDensity: o.density ?? 1.0, uLevels: o.levels ?? 8,
        uHard: o.hard ?? 0, uMaxA: o.maxA ?? 0.9, uFade: o.fade ?? 0.45, uDark: dark, uLight: light, uHi: hi });
      const dxTop = dr[0] * H, wr = W1 * 1.6 + W1 * 0.5;
      scissored(gl, r, sx + Math.min(0, dxTop) - wr, sy - H - 1, sx + Math.max(0, dxTop) + wr, sy + H * 0.06 + 1);
      gl.disable(gl.BLEND);
    },
  };
}
