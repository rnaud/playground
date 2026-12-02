// engine/renderer.js — Verdigris rendering pipeline.
// Internal view 480x270 (configurable) rendered into a (W+2)x(H+2) buffer; the
// upscale pass shifts by the camera's fractional offset for sub-pixel smooth
// scrolling while all art stays on the integer pixel grid.
//
//  bg layers ─┐ (sky, parallax sprites, fog sheets, steam volumes) -> hdrA
//  world ─────┤ G-buffer MRT: albedo | normal+height+occluder | emissive+fog
//             ├ occluder -> JFA (9 passes) -> SDF
//  lights ────┤ light pass (UBO, SDF soft shadows, N·L) -> light (RGBA16F)
//             ├ composite: albedo*(hemi ambient + light) + emissive, bg, light halos -> hdrB
//             ├ front layers (fog sheets / steam / particles) -> hdrB
//             ├ water reflections -> hdrA
//             ├ foreground silhouettes -> hdrA
//             ├ god rays (half res radial blur)   ├ bloom (1/2 -> 1/4 -> 1/8)
//             ├ post: tonemap, grade, vignette, Bayer dither + quantise -> final (LDR)
//             └ integer upscale to canvas (+ sub-pixel offset, debug views)

import {
  createContext, Program, createTarget, HDR, LDR, FS_VS, drawFullscreen, GLSL_COMMON,
  QuadBatch, QUAD_VS, whiteSet, FLIP_X, SOLID, EMIT_SOLID, resetGLCache, createTexture,
} from './gl.js';
import { Atlas, setAtlas, rgbf } from './pixel.js';

const MAX_LIGHTS = 64;
const ENTITY = 16; // quad flag: character pixel (G-buffer albedo alpha 0.75)

// ------------------------------------------------------------------ shaders
const HEAD = `#version 300 es
precision highp float; precision highp int;
${GLSL_COMMON}
`;

const MRT_FS = HEAD + `
uniform sampler2D uAlbedo, uNormal, uEmissive;
in vec2 vUv; in vec4 vColor; flat in vec4 vParam; in vec2 vLocal;
layout(location=0) out vec4 oAlb; layout(location=1) out vec4 oNrm; layout(location=2) out vec4 oEmi;
void main(){
  int fl = int(vParam.z + 0.5);
  vec4 a = texture(uAlbedo, vUv), n = texture(uNormal, vUv); vec3 e = texture(uEmissive, vUv).rgb;
  if ((fl & 4) != 0) { a = vec4(1.0); n = vec4(0.5, 0.5, 0.5, 1.0); e = vec3(0.0); }
  a *= vColor;
  if (a.a < bayer4(gl_FragCoord.xy)) discard;
  if ((fl & 1) != 0) n.x = 1.0 - n.x;
  if ((fl & 2) != 0) n.y = 1.0 - n.y;
  vec3 em = e * vParam.x;
  if ((fl & 8) != 0) em += vColor.rgb * vParam.x;
  oAlb = vec4(a.rgb, (fl & 16) != 0 ? 0.75 : 1.0); // 0.75 = character pixel (front-fog guard)
  oNrm = vec4(n.rgb, vParam.w > 1.5 ? 1.0 : n.a * vParam.w);
  oEmi = vec4(em, vParam.y);
}`;

const FWD_FS = HEAD + `
uniform sampler2D uAlbedo, uEmissive;
uniform vec3 uFogTop, uFogBot; uniform float uBufH, uBright;
in vec2 vUv; in vec4 vColor; flat in vec4 vParam; in vec2 vLocal;
out vec4 o;
void main(){
  int fl = int(vParam.z + 0.5);
  vec4 a = texture(uAlbedo, vUv); vec3 e = texture(uEmissive, vUv).rgb;
  if ((fl & 4) != 0) { a = vec4(1.0); e = vec3(0.0); }
  a *= vColor;
  if (a.a < bayer4(gl_FragCoord.xy)) discard;
  float yd = 1.0 - gl_FragCoord.y / uBufH;
  vec3 fogc = mix(uFogTop, uFogBot, yd);
  vec3 c = mix(a.rgb, fogc, vParam.y) + e * vParam.x * (1.0 - vParam.y * 0.6);
  if ((fl & 8) != 0) c = a.rgb * vParam.x;
  o = vec4(c * uBright, 1.0);
}`;

// Lit parallax layer (opt-in per layer: lit: k, rim: {color, dir:[x,y] towards light, k}). Cheap: no shadows,
// no N·L for point lights — screen-space falloff of the frame's lights (parallax ignored) tints the pre-shaded
// layer art, plus an optional directional rim from the sprite normals. Then fog as usual.
const FWD_LIT_FS = HEAD + `
layout(std140) uniform Lights { vec4 L[${MAX_LIGHTS * 4}]; };
uniform int uCount; uniform sampler2D uAlbedo, uNormal, uEmissive;
uniform vec3 uFogTop, uFogBot, uRimCol; uniform float uBufH, uBright, uLit, uRimK; uniform vec2 uRimDir;
in vec2 vUv; in vec4 vColor; flat in vec4 vParam; in vec2 vLocal;
out vec4 o;
void main(){
  int fl = int(vParam.z + 0.5);
  vec4 a = texture(uAlbedo, vUv); vec3 e = texture(uEmissive, vUv).rgb; vec4 nt = texture(uNormal, vUv);
  a *= vColor;
  if (a.a < bayer4(gl_FragCoord.xy)) discard;
  vec2 n = vec2(nt.r * 2.0 - 1.0, -(nt.g * 2.0 - 1.0)); if ((fl & 1) != 0) n.x = -n.x;
  vec2 p = floor(gl_FragCoord.xy) + 0.5; vec3 acc = vec3(0.0);
  for (int i = 0; i < ${MAX_LIGHTS}; i++) {
    if (i >= uCount) break;
    vec4 la = L[i*4], lb = L[i*4+1], lc = L[i*4+2], ld = L[i*4+3];
    if (int(lc.x + 0.5) == 2) continue;
    vec2 dv = la.xy - p; float dist = length(dv); if (dist > la.z) continue;
    float q = dist / la.z; float att = pow(max(1.0 - q * q, 1e-6), ld.w);
    float ndl = clamp(dot(normalize(vec3(n, 0.6)), normalize(vec3(dv, max(lb.w, 1e-3)))) * 0.6 + 0.4, 0.0, 1.0);
    acc += lb.rgb * la.w * att * ndl;
  }
  vec3 rd = vec3(normalize(uRimDir * vec2(1.0, -1.0) + 1e-5), 0.0);
  float rim = uRimK > 0.0 ? max(dot(n, rd.xy), 0.0) * step(0.15, length(n)) : 0.0;
  vec3 lit = a.rgb * (1.0 + uLit * qband3(acc, 5.0, 0.18, gl_FragCoord.xy)) + uRimCol * rim * uRimK;
  float yd = 1.0 - gl_FragCoord.y / uBufH;
  vec3 fogc = mix(uFogTop, uFogBot, yd);
  vec3 c = mix(lit, fogc, vParam.y) + e * vParam.x * (1.0 - vParam.y * 0.6);
  o = vec4(c * uBright, 1.0);
}`;

const SKY_FS = HEAD + `
uniform vec2 uRes; uniform vec3 uC0, uC1, uC2; uniform vec4 uGlow; uniform vec3 uGlowColor; uniform float uSteps;
out vec4 o;
void main(){
  vec2 fc = gl_FragCoord.xy; vec2 P = vec2(fc.x, uRes.y - fc.y);
  float t = P.y / uRes.y;
  vec3 c = t < 0.5 ? mix(uC0, uC1, t * 2.0) : mix(uC1, uC2, t * 2.0 - 1.0);
  float g = 0.0;
  if (uGlow.w > 0.0) { float d = length((P - uGlow.xy) * vec2(1.0, 1.3)) / uGlow.z; g = uGlow.w * pow(max(0.0, 1.0 - d), 2.0); }
  c += uGlowColor * g;
  c = qbandp3(c, uSteps, 0.25, 1.0, fc);
  o = vec4(c, 1.0);
}`;

// ------------------------------------------------------------------ atmosphere (fog sheets, smog banks, steam, smoke)
// Pixel-art clouds: a density field built from domain-warped unions of circles ("lobes") at three scales, posterised
// into a few flat bands (outer = fog colour, core = brightest), with a clustered (2x2-cell) ordered dither only within
// ~1 px of each band boundary. All patterns are anchored to the layer (lp = buffer px - layer origin, integers), and
// drift offsets arrive pre-quantised to whole pixels, so nothing crawls or shimmers when the camera or time moves.
export const ATMOS_GLSL = `
float cdith(vec2 lp){ return bayer4(floor(lp * 0.5)); }
// Union of circles, one per cell (random offset + radius): > 0 inside a lobe, 1 at its centre. Cusps between
// circles give the scalloped cloud silhouette.
float lobes(vec2 p, float s){
  vec2 i = floor(p), f = fract(p); float v = -1.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(x, y), h = hash22(i + g + s);
    float r = 0.55 + 0.4 * fract(h.x * 7.31 + h.y * 3.17);
    v = max(v, 1.0 - length(g + 0.15 + 0.7 * h - f) / r);
  }
  return v;
}
// Billow: big rounded masses + medium bumps + small curls, domain-warped by a slower field w (separate drift).
float billow(vec2 p, vec2 w, float s){
  vec2 d = vec2(vnoise(w * 0.45 + s), vnoise(w * 0.45 + s + 9.7)) - 0.5;
  p += d * 1.2;
  return lobes(p, s) * 0.56 + lobes(p * 2.07 + 5.3, s + 3.0) * 0.30 + lobes(p * 4.31 + 1.7, s + 7.0) * 0.14;
}
// Cheaper two-octave billow for wide fog sheets (fullscreen passes).
float billow2(vec2 p, vec2 w, float s){
  p += (vec2(vnoise(w * 0.45 + s), vnoise(w * 0.45 + s + 9.7)) - 0.5) * 1.2;
  return lobes(p, s) * 0.62 + lobes(p * 2.07 + 5.3, s + 3.0) * 0.38;
}
// Front-most sphere-shaded lobe: returns (height (> 0 inside a lobe), lambert toward Ld). Overlapping spheres meet in
// crescent-shaped seams, which is how pixel artists stack cloud puffs.
vec2 puff(vec2 p, float s, vec3 Ld){
  vec2 i = floor(p), f = fract(p); float best = -1.0; vec2 bn = vec2(0.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(x, y), h = hash22(i + g + s);
    float r = 0.55 + 0.4 * fract(h.x * 7.31 + h.y * 3.17);
    vec2 dv = (f - g - 0.15 - 0.7 * h) / r;
    float q = 1.0 - dot(dv, dv);
    float z = (q > 0.0 ? sqrt(q) : q) * r + fract(h.y * 5.7) * 0.25;
    if (z > best) { best = z; bn = dv; }
  }
  // rim term: crescent toward the light on each lobe's edge (backlit puffs), dark crescent on the far side
  return vec2(best, dot(bn, Ld.xy) * (0.6 + 0.4 * dot(bn, bn)) + Ld.z * 0.15);
}
// Two octaves of puffs (medium lobes riding on big ones), domain-warped. Returns (coverage, lambert of the front lobe).
vec2 cloud(vec2 p, vec2 w, float s, vec3 Ld){
  vec2 d = vec2(vnoise(w * 0.45 + s), vnoise(w * 0.45 + s + 9.7)) - 0.5;
  p += d * 0.6;
  vec2 A = puff(p, s, Ld), B = puff(p * 2.1 + 5.3, s + 3.0, Ld);
  float hb = A.x * 0.92 + B.x * 0.24 - 0.1;
  return vec2(max(A.x, hb), hb > A.x ? B.y : A.y);
}
// Band index of f (= value * bands): flat bands, ordered dither only within +-w px of a boundary (clustered cells).
float bandi(float f, float w, vec2 lp){
  float b = floor(f + 0.5), e = max(fwidth(f), 1e-4) * w;
  float s = (f - b) / e;
  if (abs(s) >= 1.0) return floor(f);
  return cdith(lp) < 0.5 + 0.5 * s ? b : b - 1.0;
}
// Rounded crest along x for bank tops: two scales of hashed half-circle bumps, 0..1.
float crest(float x, float L, float s){
  float a = x / L, fa = fract(a) * 2.0 - 1.0, b = x / (L * 0.46) + 0.37, fb = fract(b) * 2.0 - 1.0;
  float ha = 0.35 + 0.65 * hash12(vec2(floor(a), s)), hb = 0.25 + 0.55 * hash12(vec2(floor(b), s + 3.0));
  return max(sqrt(max(0.0, 1.0 - fa * fa)) * ha, sqrt(max(0.0, 1.0 - fb * fb)) * hb);
}
`;

// Fog sheet / smog bank. Modes: 0 band (gaussian around uY), 1 ground (rises below a crest at uY), 2 top (hangs above
// uY), 3 bank (ground + stronger lobes, deep floor). Density -> uBands alpha bands; band colour ramps uColor (thin
// outer band) -> uCore (dense) with uHi on the densest band; glow brightens toward a point (banded too).
const FOG_FS = HEAD + ATMOS_GLSL + `
uniform vec2 uRes, uOrigin, uOff0, uOff1; uniform float uY, uH, uDensity, uScale, uMode, uBands, uSeed, uEdge, uLobe, uMaxA, uFloor, uHiK, uX0, uX1;
uniform vec3 uColor, uCore, uHi; uniform vec4 uGlow; uniform vec3 uGlowColor;
out vec4 o;
void main(){
  vec2 fc = gl_FragCoord.xy; vec2 P = vec2(floor(fc.x), uRes.y - 1.0 - floor(fc.y)) + 0.5;
  vec2 lp = P - uOrigin;
  float cr = uEdge > 0.0 ? crest(lp.x + uOff0.x * 0.5, uLobe, uSeed) : 0.0;
  float d, k;
  if (uMode < 0.5) { k = (P.y - uY + uEdge * (cr - 0.5)) / uH; d = exp(-k * k * 2.0); }
  else if (uMode < 1.5 || uMode > 2.5) { k = (P.y - (uY - uEdge * cr)) / uH; d = clamp(k, 0.0, 1.0) + uFloor * smoothstep(1.0, 2.5, k); }
  else { k = (uY + uEdge * cr - P.y) / uH; d = clamp(k, 0.0, 1.0); }
  // perf: skip the noise where it cannot change the band (too thin to reach band 1, or saturated)
  float dm = d * uDensity, thr = 0.45 * uMaxA / (uBands + 0.4);
  if (dm * 1.6 + uGlow.w * d * 0.5 < thr * 0.8) discard;
  vec2 q = (lp + uOff0) * uScale * vec2(0.55, 1.1), w = (lp + uOff1) * uScale * vec2(0.55, 1.1);
  float n = dm * 0.55 >= uMaxA * 1.05 ? 0.5 : billow2(q, w, uSeed);
  float t = d * uDensity * clamp(0.55 + 1.1 * n, 0.0, 1.6);
  float g = 0.0;
  if (uGlow.w > 0.0) { float gd = length((P - uGlow.xy) * vec2(1.0, 1.25)) / uGlow.z; g = uGlow.w * pow(max(0.0, 1.0 - gd), 1.5); t += g * d * 0.5; }
  t = clamp(t / uMaxA, 0.0, 1.0) * (uBands + 0.4);   // alpha saturates at uMaxA (never sits on a band edge)
  float i = min(bandi(t, 1.0, lp), uBands);
  float gi = uGlow.w > 0.0 ? max(0.0, bandi(g * 4.0 + n * 0.6, 1.0, lp + 3.0)) / 4.0 : 0.0;
  if (i <= 0.0 || P.x < uX0 || P.x > uX1) discard;
  float u = uBands > 1.0 ? (i - 1.0) / (uBands - 1.0) : 1.0;
  vec3 c = mix(uColor, uCore, u);
  if (i >= uBands) c = mix(c, uHi, uHiK);
  c += uGlowColor * gi;
  o = vec4(c, (i / uBands) * uMaxA);
}`;

// Steam / smoke volume (mode 0 steam: backlit mint billows, brightest at the core nearest uSrc; mode 1 smoke: dark mass,
// only the light-facing lobes catch a rim). Coverage edge + 5 tone bands -> ramp uR0..uR4, per-band alpha uBandA.
const STEAM_FS = HEAD + ATMOS_GLSL + `
uniform vec2 uRes; uniform vec4 uRect; // x,y,w,h buffer px (y-down)
uniform vec3 uR0, uR1, uR2, uR3, uR4; uniform vec4 uBandA; uniform vec2 uLight; uniform float uScale, uDensity, uSeed, uBright, uSoft, uMode, uGlowK;
uniform vec2 uSrc, uOrigin, uOff0, uOff1; uniform float uSrcR, uAlpha;
out vec4 o;
vec2 dens(vec2 P, vec2 lp, vec3 Ld){
  vec2 cc = ((P - uRect.xy) / uRect.zw - 0.5) * 2.0;
  float r2 = dot(cc, cc);
  float m = mix(1.0 - r2, 1.0 - length(P - uSrc) / uSrcR, 0.5) - 1.1 * smoothstep(0.4, 1.0, r2);  // 0 well inside the clip rect
  vec2 c = cloud((lp + uOff0) / uScale, (lp + uOff1) / uScale, uSeed, Ld);
  return vec2(m * uDensity * 0.8 + (c.x - 0.45) * 0.9 - 0.5, c.y);
}
void main(){
  vec2 fc = gl_FragCoord.xy; vec2 P = vec2(floor(fc.x), uRes.y - 1.0 - floor(fc.y)) + 0.5;
  vec2 lp = P - uOrigin;
  vec3 Ld = normalize(vec3(uLight, 0.55));
  vec2 dd = dens(P, lp, Ld); float d = dd.x;
  float glow = pow(max(0.0, 1.0 - length(P - uSrc) / uSrcR), 1.3);
  float t = uMode < 0.5 ? 0.22 + max(dd.y, -0.4) * 0.24 + clamp(d, 0.0, 0.4) * 0.75 + glow * uGlowK * 0.9
                        : -0.1 + max(0.0, dd.y) * 0.55 * (1.0 - clamp(d * 3.0, 0.0, 0.7)) + glow * uGlowK * 0.3;
  float i = clamp(bandi(clamp(t, 0.0, 0.999) * 5.0, 0.6, lp), 0.0, 4.0);
  // coverage: flat inside, ordered dither only within uSoft*8 (>= 1) px of the silhouette
  float e = max(fwidth(d), 1e-4) * max(1.0, uSoft * 8.0);
  if (d < -e || (d < e && cdith(lp + 1.0) >= 0.5 + 0.5 * d / e)) discard;
  vec3 c = i < 0.5 ? uR0 : i < 1.5 ? uR1 : i < 2.5 ? uR2 : i < 3.5 ? uR3 : uR4;
  float a = i < 0.5 ? uBandA.x : i < 1.5 ? uBandA.y : i < 2.5 ? uBandA.z : i < 3.5 ? uBandA.w : 1.0;
  o = vec4(c * uBright, a * uAlpha);
}`;

// Rising smoke / smog plume from a stack at uSrc (widening, drifting column). Alpha in uBands flat levels, tone in 4
// bands (dark, mid, light, hi) lit from uLdir (self-shadowed lobes).
const PLUME_FS = HEAD + ATMOS_GLSL + `
uniform vec2 uRes, uSrc, uDrift, uLdir, uOrigin, uOff0, uOff1; uniform float uH, uW0, uW1, uSeed, uScale, uDensity, uBands, uHard, uMaxA, uFade, uWob;
uniform vec3 uDark, uLight, uHi;
out vec4 o;
vec2 dens(vec2 P, vec2 lp, vec3 Ld, out float dx){
  float v = (uSrc.y - P.y) / uH, vv = max(v, 0.0);
  float wob = floor((vnoise(vec2(vv * 2.5 + uWob, uSeed)) - 0.5) * uW1 * 0.9 * vv + 0.5);
  float cx = uSrc.x + uDrift.x * uH * pow(vv, 1.5) + wob;
  float w = mix(uW0, uW1, pow(vv, 0.75));
  dx = (P.x - cx) / w;
  vec2 c = cloud((lp + uOff0) / uScale, (lp + uOff1) / uScale, uSeed, Ld);
  float a = ((1.0 - dx * dx) * 0.8 + (c.x - 0.45) * 1.1) * uDensity;
  return vec2(a * smoothstep(-0.06, 0.1, v) * (1.0 - smoothstep(uFade, 1.0, v)) - 0.12 * vv, c.y);
}
void main(){
  vec2 fc = gl_FragCoord.xy; vec2 P = vec2(floor(fc.x), uRes.y - 1.0 - floor(fc.y)) + 0.5;
  float v = (uSrc.y - P.y) / uH;
  if (v < -0.08 || v > 1.0) discard;
  vec2 lp = P - uOrigin; float dx;
  vec3 Ld = normalize(vec3(uLdir, 0.6));
  vec2 dd = dens(P, lp, Ld, dx); float a = dd.x;
  a = mix(a, smoothstep(0.15, 0.4, a), uHard);
  float ai = min(bandi(clamp(a, 0.0, 1.0) * uBands + 0.35, 0.6, lp), uBands);
  float lit = 0.28 + dd.y * 0.4 + dx * uLdir.x * 0.12 - max(v, 0.0) * 0.12 * uLdir.y + clamp(a, 0.0, 0.5) * 0.2;
  float li = clamp(bandi(clamp(lit, 0.0, 0.999) * 4.0, 0.6, lp + 2.0), 0.0, 3.0);
  if (ai <= 0.0 || abs(dx) > 1.7) discard;
  vec3 c = li < 0.5 ? uDark : li < 1.5 ? mix(uDark, uLight, 0.5) : li < 2.5 ? uLight : uHi;
  o = vec4(c, ai / uBands * uMaxA);
}`;

const JFA_SEED_FS = HEAD + `
uniform sampler2D uNrm; out vec4 o;
void main(){ ivec2 p = ivec2(gl_FragCoord.xy); float occ = texelFetch(uNrm, p, 0).a;
  o = occ > 0.5 ? vec4(vec2(p), 0.0, 1.0) : vec4(-9999.0, -9999.0, 0.0, 0.0); }`;
const JFA_STEP_FS = HEAD + `
uniform sampler2D uSrc; uniform float uStep; uniform vec2 uRes; out vec4 o;
void main(){ vec2 p = floor(gl_FragCoord.xy); vec2 best = vec2(-9999.0); float bd = 1e9;
  for (int y=-1;y<=1;y++) for (int x=-1;x<=1;x++){
    vec2 q = p + vec2(x, y) * uStep; if (q.x < 0.0 || q.y < 0.0 || q.x >= uRes.x || q.y >= uRes.y) continue;
    vec2 s = texelFetch(uSrc, ivec2(q), 0).xy; if (s.x < -9000.0) continue;
    float d = dot(s - p, s - p); if (d < bd) { bd = d; best = s; } }
  o = vec4(best, 0.0, 1.0); }`;
const JFA_DIST_FS = HEAD + `
uniform sampler2D uSrc; out vec4 o;
void main(){ vec2 p = floor(gl_FragCoord.xy); vec2 s = texelFetch(uSrc, ivec2(p), 0).xy;
  float d = s.x < -9000.0 ? 64.0 : min(length(s - p), 127.0); /* JFA starts at step 64: unresolved = conservatively 64 px */ o = vec4(d, 0.0, 0.0, 1.0); }`;

// Light accumulation. Lights in GL pixel coords. Per light 4 vec4:
// a: x, y, radius, intensity   b: r, g, b, z   c: type, dirx, diry, cone   d: shadow, k, halo, falloff
const LIGHT_FS = HEAD + `
layout(std140) uniform Lights { vec4 L[${MAX_LIGHTS * 4}]; };
uniform int uCount; uniform sampler2D uNrm, uSdf, uAlb; uniform vec2 uRes; uniform float uBands, uSelf;
out vec4 o;
float sdf(vec2 p){ ivec2 ip = ivec2(clamp(p, vec2(0.0), uRes - 1.0)); return texelFetch(uSdf, ip, 0).r; }
float shadow(vec2 p, vec2 dir, float maxT, float k){
  float t = 0.0;
  for (int i = 0; i < 8; i++) { if (sdf(p + dir * t) > 0.5 || t > uSelf) break; t += 1.0; }
  if (sdf(p + dir * t) < 0.5) return 0.0;
  float res = 1.0;
  for (int i = 0; i < 24; i++) {
    if (t >= maxT) break;
    float h = sdf(p + dir * t);
    if (h < 0.5) return 0.0;
    res = min(res, k * h / max(t, 1.0));
    t += max(h, 1.0);
  }
  return clamp(res, 0.0, 1.0);
}
void main(){
  vec2 p = floor(gl_FragCoord.xy) + 0.5;
  ivec2 ip = ivec2(gl_FragCoord.xy);
  if (texelFetch(uAlb, ip, 0).a < 0.5) { o = vec4(0.0); return; }
  vec4 nt = texelFetch(uNrm, ip, 0);
  vec3 N = vec3(nt.r * 2.0 - 1.0, -(nt.g * 2.0 - 1.0), 0.0);  // to GL (y-up)
  N.z = sqrt(max(0.0, 1.0 - dot(N.xy, N.xy)));
  vec3 acc = vec3(0.0);
  for (int i = 0; i < ${MAX_LIGHTS}; i++) {
    if (i >= uCount) break;
    vec4 a = L[i*4], b = L[i*4+1], c = L[i*4+2], d = L[i*4+3];
    int type = int(c.x + 0.5);
    vec3 Lv; float att = 1.0, sh = 1.0;
    if (type == 2) { // directional
      vec2 dir = normalize(c.yz + vec2(0.0, 1e-5));
      Lv = normalize(vec3(dir, max(b.w, 1e-3)));
      if (d.x > 0.5) sh = shadow(p, dir, a.z, d.y);
    } else {
      vec2 dv = a.xy - p; float dist = length(dv);
      if (dist > a.z) continue;
      float q = dist / a.z; att = pow(max(1.0 - q * q, 1e-6), d.w);
      if (type == 1) { float cs = dot(-dv / max(dist, 0.001), normalize(c.yz + vec2(0.0, 1e-5))); att *= smoothstep(c.w, c.w + 0.12, cs); }
      if (att <= 0.001) continue;
      Lv = normalize(vec3(dv, max(b.w, 1e-3))); // guard: light exactly on a pixel centre with z=0 -> NaN
      if (d.x > 0.5 && dist > 1.0) sh = shadow(p, dv / max(dist, 0.001), dist - 1.0, d.y);
    }
    float ndl = type == 2 ? max(dot(N, Lv), 0.0) : clamp(dot(N, Lv) * 0.85 + 0.15, 0.0, 1.0);
    acc += b.rgb * a.w * att * ndl * sh;
  }
  if (uBands > 0.0) acc = qband3(acc, uBands, 0.18, gl_FragCoord.xy);
  o = vec4(acc, 1.0);
}`;

const COMPOSITE_FS = HEAD + `
layout(std140) uniform Lights { vec4 L[${MAX_LIGHTS * 4}]; };
uniform int uCount; uniform sampler2D uAlb, uNrm, uEmi, uLight, uBg;
uniform vec2 uRes, uCam; uniform vec3 uSky, uGround, uFogTop, uFogBot; uniform float uAmb, uHalo, uTime; uniform int uView;
out vec4 o;
void main(){
  ivec2 ip = ivec2(gl_FragCoord.xy); vec2 p = floor(gl_FragCoord.xy) + 0.5;
  vec4 al = texelFetch(uAlb, ip, 0); vec4 nt = texelFetch(uNrm, ip, 0); vec4 em = texelFetch(uEmi, ip, 0);
  vec3 lt = texelFetch(uLight, ip, 0).rgb; vec3 bg = texelFetch(uBg, ip, 0).rgb;
  float yd = 1.0 - gl_FragCoord.y / uRes.y;
  vec3 col = bg;
  if (al.a > 0.5) {
    float ny = nt.g * 2.0 - 1.0;   // y-down: -1 faces up
    vec3 hemi = mix(uGround, uSky, clamp(0.5 - 0.6 * ny, 0.0, 1.0));
    col = al.rgb * (hemi * uAmb + lt) + em.rgb;
    col = mix(col, mix(uFogTop, uFogBot, yd), em.a);
  }
  // in-scattered halos around lights (dithered bands)
  vec3 halo = vec3(0.0);
  vec2 wp = p + uCam;
  float fn = -1.0; // fbm modulation, computed lazily for the first pixel inside a halo
  for (int i = 0; i < ${MAX_LIGHTS}; i++) {
    if (i >= uCount) break;
    vec4 a = L[i*4], d = L[i*4+3];
    if (d.z <= 0.0 || L[i*4+2].x > 1.5) continue;
    float r = a.z * 0.75; float dist = length(a.xy - p);
    if (dist > r) continue;
    if (fn < 0.0) fn = 0.55 + 0.9 * fbm(vec2(wp.x * 0.025 + uTime * 0.05, wp.y * 0.04));
    float h = pow(max(1.0 - dist / r, 0.0), 2.2) * d.z * a.w * fn;
    halo += L[i*4+1].rgb * h;
  }
  halo *= uHalo;
  halo = qbandv(halo, 20.0, 0.2, 1.0, gl_FragCoord.xy);
  col += halo;
  if (uView == 1) col = halo + vec3(0.0, 0.0, 0.0);
  o = vec4(col, 1.0);
}`;

const WATER_FS = HEAD + `
uniform sampler2D uScene; uniform vec2 uRes; uniform float uY, uTime, uReflect, uDepth, uAmp;
uniform vec3 uColor, uHi; out vec4 o;
void main(){
  ivec2 ip = ivec2(gl_FragCoord.xy);
  float yd = uRes.y - 1.0 - float(ip.y);
  if (yd < uY) { o = texelFetch(uScene, ip, 0); return; }
  float k = yd - uY;
  float wob = sin(yd * 0.9 + uTime * 2.3) + 0.6 * sin(yd * 2.3 - uTime * 3.1 + float(ip.x) * 0.02);
  float dx = floor(wob * uAmp * (0.4 + k * 0.05) + 0.5);
  float ry = uY - k * 1.0 - 1.0;
  ry = clamp(ry, 0.0, uRes.y - 1.0);
  ivec2 rp = ivec2(clamp(float(ip.x) + dx, 0.0, uRes.x - 1.0), uRes.y - 1.0 - ry);
  vec3 refl = texelFetch(uScene, rp, 0).rgb;
  float fade = exp(-k * uDepth);
  vec3 c = mix(uColor, refl * uReflect + uColor * 0.5, fade);
  float rip = vnoise(vec2(float(ip.x) * 0.08 + uTime * 0.6, yd * 0.9));
  if (rip > 0.78 && mod(yd, 2.0) < 1.0) c += uHi * (0.4 + lum(refl)) * fade;
  if (k < 1.0) c = mix(c, uHi * 0.6 + refl * 0.3, 0.35);
  o = vec4(c, 1.0);
}`;

const GOD_MASK_FS = HEAD + `
uniform sampler2D uScene; uniform float uThr; uniform vec2 uSrcRes; out vec4 o;
void main(){ ivec2 p = ivec2(gl_FragCoord.xy) * 2; vec3 c = vec3(0.0);
  for (int y=0;y<2;y++) for (int x=0;x<2;x++) c += texelFetch(uScene, min(p + ivec2(x,y), ivec2(uSrcRes) - 1), 0).rgb;
  c *= 0.25; float l = lum(c); o = vec4(c * smoothstep(uThr, uThr + 0.25, l), 1.0); }`;
const GOD_BLUR_FS = HEAD + `
uniform sampler2D uMask; uniform vec2 uSrc; uniform float uDensity, uDecay; in vec2 vUv; out vec4 o;
void main(){ vec2 uv = vUv; vec2 dlt = (uv - uSrc) * uDensity / 40.0; vec3 acc = vec3(0.0); float w = 1.0;
  for (int i=0;i<40;i++){ uv -= dlt; acc += texture(uMask, uv).rgb * w; w *= uDecay; }
  o = vec4(acc / 14.0, 1.0); }`;

const BRIGHT_FS = HEAD + `
uniform sampler2D uSrc; uniform float uThr; in vec2 vUv; out vec4 o;
void main(){ vec3 c = texture(uSrc, vUv).rgb; float l = max(c.r, max(c.g, c.b)); o = vec4(c * smoothstep(uThr, uThr + 0.35, l), 1.0); }`;
const BLUR_FS = HEAD + `
uniform sampler2D uSrc; uniform vec2 uDir; in vec2 vUv; out vec4 o;
void main(){ vec3 c = texture(uSrc, vUv).rgb * 0.227;
  c += (texture(uSrc, vUv + uDir * 1.385).rgb + texture(uSrc, vUv - uDir * 1.385).rgb) * 0.316;
  c += (texture(uSrc, vUv + uDir * 3.23).rgb + texture(uSrc, vUv - uDir * 3.23).rgb) * 0.070;
  o = vec4(c, 1.0); }`;

const POST_FS = HEAD + `
uniform sampler2D uScene, uGod, uBloomA, uBloomB, uBloomS, uAlb; uniform vec2 uRes; uniform float uEntHaze, uBloomWide;
uniform vec3 uLift, uGamma, uGain, uGodColor; uniform float uSat, uContrast, uBloom, uGodStr, uVig, uLevels, uDither, uExposure, uBloomSteps, uGodSteps;
uniform float uFade, uFlash, uDim, uFlashVig; uniform vec3 uFadeCol, uFlashCol;
uniform sampler2D uPal; uniform int uPalN; uniform float uPalK;
out vec4 o;
vec3 softclip(vec3 c){ return mix(c, 0.8 + 0.2 * (1.0 - exp(-(c - 0.8) / 0.2)), step(0.8, c)); }
void main(){
  ivec2 ip = ivec2(gl_FragCoord.xy); vec2 uv = (vec2(ip) + 0.5) / uRes;
  vec3 c = texelFetch(uScene, ip, 0).rgb * uExposure;
  // bloom + god rays are posterised (flat stepped halos / shafts, dither only at the step edges) so they read as
  // pixel art instead of a smooth haze over everything
  // characters (G-buffer albedo alpha 0.75) only take uEntHaze of the bloom / god-ray wash so they stay dark
  // figures against glowing fog (the entity's own emissive glow still blooms onto its surroundings)
  float ea = texelFetch(uAlb, ip, 0).a, ek = (ea > 0.6 && ea < 0.9) ? uEntHaze : 1.0;
  vec3 bl = (texture(uBloomS, uv).rgb * 1.2 + (texture(uBloomA, uv).rgb * 0.6 + texture(uBloomB, uv).rgb * 0.8) * uBloomWide) * uBloom * ek;
  c += qbandv(bl, uBloomSteps, 0.25, 1.0, gl_FragCoord.xy);
  if (uGodStr > 0.0) c += qbandv(texture(uGod, uv).rgb * uGodColor * uGodStr * ek, uGodSteps, 0.25, 1.0, gl_FragCoord.xy + 2.0);
  c = softclip(max(c, 0.0));
  c = clamp(c * uGain + uLift * (1.0 - c), 0.0, 1.0);
  c = pow(c, 1.0 / uGamma);
  float l = lum(c); c = mix(vec3(l), c, uSat);
  c = (c - 0.5) * uContrast + 0.5;
  vec2 v = uv - 0.5; c *= 1.0 - uVig * pow(length(v * vec2(1.0, 0.8)) * 1.45, 2.6);
  c = clamp(c, 0.0, 1.0);
  c = mix(c, vec3(lum(c)) * vec3(0.55, 0.75, 0.75) * 0.35, uDim); // menu dim (pause): darken + desaturate
  if (uPalK > 0.0) {
    // optional palette snap: nearest two palette entries (luma-weighted RGB distance), 2x2 ordered dither only
    // where the pixel sits close to the boundary between them
    float d1 = 1e9, d2 = 1e9; vec3 p1 = c, p2 = c;
    for (int i = 0; i < 64; i++) {
      if (i >= uPalN) break;
      vec3 p = texelFetch(uPal, ivec2(i, 0), 0).rgb, dv = c - p; float d = dot(dv * dv, vec3(0.3, 0.59, 0.11));
      if (d < d1) { d2 = d1; p2 = p1; d1 = d; p1 = p; } else if (d < d2) { d2 = d; p2 = p; }
    }
    float s1 = sqrt(d1), s2 = sqrt(d2), r = s1 / max(1e-5, s1 + s2);
    ivec2 b = ivec2(mod(gl_FragCoord.xy, 2.0)); float b2 = (float(b.x * 2 + b.y * 3 - (b.x * b.y * 4)) + 0.5) / 4.0; // 2x2 Bayer
    vec3 q = clamp((r - 0.38) / 0.24, 0.0, 1.0) > b2 ? p2 : p1;
    c = mix(c, q, uPalK);
  }
  if (uLevels > 0.0 && uPalK < 0.999) c = qbandp3(c, uLevels, max(0.001, 0.2 * uDither), 1.0, gl_FragCoord.xy); // narrow band: flat clusters
  // short non-hurt flashes stay a dithered (Bayer-threshold) screen flash
  if (uFlashVig > 0.5) {
    // hurt / death: banded edge vignette (outer ~20% of the frame, 3 flat steps toward a dark tint of the flash
    // colour) + slight desaturation; no full-screen checker
    if (uFlash > 0.0) {
      vec2 d = abs(uv - 0.5) * 2.0; float e = mix(length(d) * 0.7071, max(d.x, d.y), 0.6);
      float k = (e > 0.94 ? 0.5 : e > 0.87 ? 0.3 : e > 0.8 ? 0.14 : 0.0) * uFlash;
      c = mix(c, vec3(lum(c)), 0.35 * uFlash);
      c = mix(c, uFlashCol * vec3(0.35, 0.22, 0.22), k);
    }
  } else if (bayer4(gl_FragCoord.xy + 1.0) < uFlash) c = uFlashCol;
  // fades: flat 6-step blend toward the fade colour (no full-screen Bayer checker mid-fade)
  if (uFade > 0.0) c = mix(c, uFadeCol, uFade >= 0.999 ? 1.0 : floor(uFade * 6.0) / 6.0);
  o = vec4(c, 1.0);
}`;

// Front-fog guard: characters keep >= 90% of their pre-front colour (front fog <= 10% over them); on bright backdrops they get a 1 px dark
// outline (the "dark figure against glowing fog" read).
// Backdrop luminance probe: 1/8-res luma of the final frame (16 taps per 8x8 block), read back asynchronously.
const LUMDOWN_FS = HEAD + `
uniform sampler2D uSrc; uniform vec2 uBuf; out vec4 o;
void main(){ ivec2 b = ivec2(gl_FragCoord.xy) * 8; float s = 0.0;
  for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) s += lum(texelFetch(uSrc, min(b + ivec2(i * 2 + 1, j * 2 + 1), ivec2(uBuf) - 1), 0).rgb);
  o = vec4(vec3(s / 16.0), 1.0); }`;
const COPY_FS = HEAD + `
uniform sampler2D uSrc; out vec4 o;
void main(){ o = texelFetch(uSrc, ivec2(gl_FragCoord.xy), 0); }`;
const ENTFOG_FS = HEAD + `
uniform sampler2D uPre, uPost, uAlb; uniform float uKeep, uOutline; out vec4 o;
bool ent(ivec2 q){ float a = texelFetch(uAlb, q, 0).a; return a > 0.6 && a < 0.9; }
void main(){
  ivec2 ip = ivec2(gl_FragCoord.xy);
  vec3 post = texelFetch(uPost, ip, 0).rgb, pre = texelFetch(uPre, ip, 0).rgb;
  if (ent(ip)) { o = vec4(mix(post, pre, uKeep), 1.0); return; }
  if (uOutline > 0.0 && (ent(ip + ivec2(1, 0)) || ent(ip - ivec2(1, 0)) || ent(ip + ivec2(0, 1)) || ent(ip - ivec2(0, 1)))
      && dot(post, vec3(0.299, 0.587, 0.114)) > 0.45) { o = vec4(mix(post, vec3(0.0235, 0.0235, 0.035), uOutline), 1.0); return; }
  o = vec4(post, 1.0);
}`;

const UPSCALE_FS = HEAD + `
uniform sampler2D uTex, uUi; uniform vec2 uCanvas, uOffset, uFrac, uView, uBuf; uniform float uScale; uniform int uMode, uHasUi, uSharp;
out vec4 o;
vec4 fetchB(vec2 b){ return texelFetch(uTex, ivec2(clamp(b, vec2(0.0), uBuf - 1.0).x, uBuf.y - 1.0 - clamp(b.y, 0.0, uBuf.y - 1.0)), 0); }
void main(){
  vec2 s = vec2(gl_FragCoord.x, uCanvas.y - gl_FragCoord.y);
  vec2 v = (s - uOffset) / uScale;
  if (v.x < 0.0 || v.y < 0.0 || v.x >= uView.x || v.y >= uView.y) { o = vec4(0.0, 0.0, 0.0, 1.0); return; }
  vec4 t;
  if (uSharp == 1) {
    // sharp-bilinear for fractional scales: nearest inside each source pixel, 1-output-pixel linear blend at edges
    vec2 q = v + 1.0 + uFrac - 0.5, i0 = floor(q), f = clamp((q - i0 - 0.5) * uScale + 0.5, 0.0, 1.0);
    t = mix(mix(fetchB(i0), fetchB(i0 + vec2(1.0, 0.0)), f.x), mix(fetchB(i0 + vec2(0.0, 1.0)), fetchB(i0 + vec2(1.0)), f.x), f.y);
  } else {
    vec2 b = floor(v + 1.0 + uFrac);
    t = texelFetch(uTex, ivec2(b.x, uBuf.y - 1.0 - b.y), 0);
  }
  vec3 c = t.rgb;
  if (uMode == 2) c = vec3(t.a);
  else if (uMode == 3) c = vec3(1.0 - clamp(t.r / 48.0, 0.0, 1.0)) * vec3(0.5, 0.9, 1.0) + (t.r < 0.5 ? vec3(0.5, 0.1, 0.0) : vec3(0.0));
  else if (uMode == 4) c = t.rgb * 0.5;
  else if (uMode == 5) c = vec3(t.a);
  if (uHasUi == 1) { vec4 u = texelFetch(uUi, ivec2(floor(v.x), uView.y - 1.0 - floor(v.y)), 0); if (u.a > 0.5) c = u.rgb; }
  o = vec4(c, 1.0);
}`;

// ------------------------------------------------------------------ renderer
export class Renderer {
  constructor(canvas, opt = {}) {
    this.canvas = canvas;
    const gl = this.gl = createContext(canvas);
    this.viewW = opt.width || 480; this.viewH = opt.height || 270;
    this.W = this.viewW + 2; this.H = this.viewH + 2;
    this.debugView = opt.debug || null; this.opt = opt;
    this.fill = false; // false: integer scale (canvas sized to the fit); true: fractional fill with sharp-bilinear
    this._items = []; this._itemN = 0; this._rgb = new Map();
    this._initGL();
    this.world = []; this.front = []; this.fg = []; this.lights = []; this.uiItems = [];
    this.fade = 0; this.dim = 0; this.fadeColor = [0, 0, 0]; this.flash = 0; this.flashColor = [1, 1, 1]; this.flashVig = 0;
    this.env = defaultEnv();
    this.cam = { x: 0, y: 0 }; this.time = 0;
    this.stats = { drawCalls: 0, quads: 0, lights: 0 };
  }
  // Every GL resource the renderer owns. Called again by rebuild() after a context loss/restore.
  _initGL() {
    const gl = this.gl, opt = this.opt;
    this.atlas = new Atlas(gl, opt.atlasSize || 2048);
    setAtlas(this.atlas);
    this.white = whiteSet(gl);
    this.batch = new QuadBatch(gl);
    const P = (fs, n, vs = FS_VS) => new Program(gl, vs, fs, n);
    this.p = {
      mrt: P(MRT_FS, 'mrt', QUAD_VS), fwd: P(FWD_FS, 'forward', QUAD_VS), fwdLit: P(FWD_LIT_FS, 'forwardLit', QUAD_VS), sky: P(SKY_FS, 'sky'), fog: P(FOG_FS, 'fog'),
      steam: P(STEAM_FS, 'steam'), plume: P(PLUME_FS, 'plume'), seed: P(JFA_SEED_FS, 'jfaSeed'), step: P(JFA_STEP_FS, 'jfaStep'), dist: P(JFA_DIST_FS, 'jfaDist'),
      light: P(LIGHT_FS, 'light'), comp: P(COMPOSITE_FS, 'composite'), water: P(WATER_FS, 'water'),
      godMask: P(GOD_MASK_FS, 'godMask'), godBlur: P(GOD_BLUR_FS, 'godBlur'), bright: P(BRIGHT_FS, 'bright'), blur: P(BLUR_FS, 'blur'),
      post: P(POST_FS, 'post'), up: P(UPSCALE_FS, 'upscale'), copy: P(COPY_FS, 'copy'), entfog: P(ENTFOG_FS, 'entfog'), lumDown: P(LUMDOWN_FS, 'lumdown'),
    };
    this.p.light.block('Lights', 0); this.p.comp.block('Lights', 0); this.p.fwdLit.block('Lights', 0);
    this.ubo = gl.createBuffer();
    this.lightData = new Float32Array(MAX_LIGHTS * 16);
    gl.bindBuffer(gl.UNIFORM_BUFFER, this.ubo);
    gl.bufferData(gl.UNIFORM_BUFFER, this.lightData.byteLength, gl.DYNAMIC_DRAW);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, this.ubo);
    this._makeTargets();
  }
  // After 'webglcontextrestored': recreate programs, targets, UBO, batch and a fresh atlas (callers must also
  // clearCache() and reload the room so sprites/rasters are rebuilt).
  rebuild() {
    const gl = this.gl;
    gl.getExtension('EXT_color_buffer_float'); gl.getExtension('EXT_color_buffer_half_float'); gl.getExtension('OES_texture_float_linear');
    resetGLCache(); this._rgb.clear();
    this._initGL();
    this._palTex = null; if (this._palN) this.setPalette(this._palCols, this.paletteStrength);
    this._lum = null; // PBO / fence belonged to the lost context
  }
  // cached colour parse for per-frame layer uniforms (no per-frame allocation)
  _c(h) { if (typeof h !== 'string') return h; let v = this._rgb.get(h); if (!v) { v = rgbf(h); this._rgb.set(h, v); } return v; }
  _item() { let it = this._items[this._itemN]; if (!it) it = this._items[this._itemN] = {}; this._itemN++; return it; }
  _makeTargets() {
    const gl = this.gl, W = this.W, H = this.H, hW = Math.ceil(W / 2), hH = Math.ceil(H / 2);
    const lin = gl.LINEAR;
    this.t = {
      gbuf: createTarget(gl, W, H, [LDR(gl), LDR(gl), HDR(gl)]),
      hdrA: createTarget(gl, W, H, [HDR(gl)]), hdrB: createTarget(gl, W, H, [HDR(gl)]),
      jfaA: createTarget(gl, W, H, [HDR(gl)]), jfaB: createTarget(gl, W, H, [HDR(gl)]),
      sdf: createTarget(gl, W, H, [HDR(gl)]), light: createTarget(gl, W, H, [HDR(gl)]),
      godMask: createTarget(gl, hW, hH, [HDR(gl, lin)]), god: createTarget(gl, hW, hH, [HDR(gl, lin)]),
      b1: createTarget(gl, hW, hH, [HDR(gl, lin)]), b1t: createTarget(gl, hW, hH, [HDR(gl, lin)]), b1b: createTarget(gl, hW, hH, [HDR(gl, lin)]),
      b2: createTarget(gl, Math.ceil(W / 4), Math.ceil(H / 4), [HDR(gl, lin)]), b2t: createTarget(gl, Math.ceil(W / 4), Math.ceil(H / 4), [HDR(gl, lin)]),
      b3: createTarget(gl, Math.ceil(W / 8), Math.ceil(H / 8), [HDR(gl, lin)]), b3t: createTarget(gl, Math.ceil(W / 8), Math.ceil(H / 8), [HDR(gl, lin)]),
      final: createTarget(gl, W, H, [LDR(gl)]),
      lum: createTarget(gl, Math.ceil(W / 8), Math.ceil(H / 8), [LDR(gl)]),
      ui: createTarget(gl, this.viewW, this.viewH, [LDR(gl)]),
    };
  }
  setEnvironment(env) { this.env = Object.assign(defaultEnv(), env); }
  // Optional final palette pass: colors = ['#hex', ...] (<= 64), strength 0..1 (0 / null = off). Independent of env.
  setPalette(colors, strength = 1) {
    const gl = this.gl;
    this.paletteStrength = strength || 0; this._palN = colors && colors.length && strength > 0 ? Math.min(64, colors.length) : 0;
    if (!this._palN) return;
    const d = new Uint8Array(64 * 4);
    for (let i = 0; i < this._palN; i++) { const c = this._c(colors[i]); d[i * 4] = Math.round(c[0] * 255); d[i * 4 + 1] = Math.round(c[1] * 255); d[i * 4 + 2] = Math.round(c[2] * 255); d[i * 4 + 3] = 255; }
    if (!this._palTex) this._palTex = createTexture(gl, 64, 1, { data: d });
    else { gl.bindTexture(gl.TEXTURE_2D, this._palTex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 64, 1, gl.RGBA, gl.UNSIGNED_BYTE, d); }
    this._palCols = colors;
  }

  // ---------------------------------------------------------------- frame API
  begin(cam, time) {
    this.cam.x = cam.x; this.cam.y = cam.y; this.time = time; this._itemN = 0;
    this.world.length = 0; this.front.length = 0; this.fg.length = 0; this.lights.length = 0; this.uiItems.length = 0;
    this.ox = Math.floor(cam.x) - 1; this.oy = Math.floor(cam.y) - 1;
    this.fx = cam.x - Math.floor(cam.x); this.fy = cam.y - Math.floor(cam.y);
  }
  // Buffer-space position of a world point seen through parallax factor (fx, fy).
  toBuf(x, y, px = 1, py = px) {
    return [Math.round(x - this.cam.x * px + this.fx) + 1, Math.round(y - this.cam.y * py + this.fy) + 1];
  }
  // Queue a sprite. o: {z, flipX, flipY, tint:[r,g,b,a], emissive, fog, occluder, parallax, pass:'world'|'front'|'fg', w, h}
  sprite(spr, x, y, o = {}) {
    const par = o.parallax ?? 1, pass = o.pass || 'world';
    const py = o.parallaxY ?? par;
    const bx = Math.round(x - this.cam.x * par + this.fx) + 1, by = Math.round(y - this.cam.y * py + this.fy) + 1;
    const w = o.w ?? spr.w, h = o.h ?? spr.h;
    if (bx + w < 0 || by + h < 0 || bx > this.W || by > this.H) return;
    const flags = (o.flipX ? FLIP_X : 0) | (o.flipY ? 2 : 0) | (o.flags || 0) | (this.entityMask && pass === 'world' ? ENTITY : 0);
    const item = this._item(), sx = o.sx || 0, sy = o.sy || 0;
    item.set = spr.set; item.x = bx; item.y = by; item.w = w; item.h = h;
    item.u0 = spr.x + sx; item.v0 = spr.y + sy; item.u1 = spr.x + sx + (o.sw ?? spr.w); item.v1 = spr.y + sy + (o.sh ?? spr.h);
    item.tint = o.tint || ONE; item.emis = o.emissive ?? 1; item.fog = o.fog || 0; item.flags = flags;
    item.occ = o.occluder === true ? 2 : o.occluder === false ? 0 : 1; item.z = o.z || 0;
    const list = pass === 'front' ? this.front : pass === 'fg' ? this.fg : this.world;
    item.i = list.length; list.push(item);
  }
  // Solid-colour rectangle (world coordinates). o.emit -> emissive colour.
  rect(x, y, w, h, color, o = {}) {
    const par = o.parallax ?? 1, pass = o.pass || 'world';
    const bx = Math.round(x - this.cam.x * par + this.fx) + 1, by = Math.round(y - this.cam.y * par + this.fy) + 1;
    const item = this._item();
    // 3-component colours get a pooled RGBA tint (the item owns it) instead of a fresh array
    let c = color;
    if (color.length === 3) { c = item._t || (item._t = [0, 0, 0, 1]); c[0] = color[0]; c[1] = color[1]; c[2] = color[2]; c[3] = o.alpha ?? 1; }
    item.set = this.white; item.x = bx; item.y = by; item.w = w; item.h = h; item.u0 = 0; item.v0 = 0; item.u1 = 1; item.v1 = 1;
    item.tint = c; item.emis = o.emissive ?? 0; item.fog = o.fog || 0;
    item.flags = SOLID | (o.emissive ? EMIT_SOLID : 0) | (this.entityMask && pass === 'world' ? ENTITY : 0); item.occ = o.occluder ? 2 : 0; item.z = o.z || 0;
    const list = pass === 'front' ? this.front : pass === 'fg' ? this.fg : this.world;
    item.i = list.length; list.push(item);
  }
  // ---- UI overlay: screen-space (0..viewW, 0..viewH) items drawn unlit and ungraded on top of the final
  // image (after post / fade), composited without the sub-pixel camera offset. tint.a < 1 dithers.
  uiSprite(spr, x, y, o = {}) {
    const w = o.w ?? spr.w, h = o.h ?? spr.h;
    const item = { set: spr.set, x: Math.round(x), y: Math.round(y), w, h, u0: spr.x + (o.sx || 0), v0: spr.y + (o.sy || 0), u1: spr.x + (o.sx || 0) + (o.sw ?? spr.w), v1: spr.y + (o.sy || 0) + (o.sh ?? spr.h),
      tint: o.tint || ONE, emis: 0, fog: 0, flags: (o.flipX ? FLIP_X : 0) | (o.solid ? SOLID : 0), occ: 0, z: o.z || 0, i: this.uiItems.length };
    this.uiItems.push(item);
  }
  uiRect(x, y, w, h, color, o = {}) {
    const c = color.length === 3 ? [color[0], color[1], color[2], 1] : color;
    this.uiItems.push({ set: this.white, x: Math.round(x), y: Math.round(y), w, h, u0: 0, v0: 0, u1: 1, v1: 1, tint: c, emis: 0, fog: 0, flags: SOLID, occ: 0, z: o.z || 0, i: this.uiItems.length });
  }
  // Light in world coords: {x,y,color:[r,g,b] 0..1, radius, intensity, z, type:'point'|'spot'|'dir', dir:[x,y], cone, shadow, k, halo, falloff, parallax}
  light(l) { if (this.lights.length < MAX_LIGHTS) this.lights.push(l); }

  // ---------------------------------------------------------------- render
  render() {
    if (this.gl.isContextLost()) return;
    const gl = this.gl, t = this.t, env = this.env, W = this.W, H = this.H;
    gl.stats.drawCalls = 0; gl.stats.quads = 0;
    if (this.atmosTiming === 'frame') { this._atag = 'frame'; this._atmosBegin(true); }
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    const fogTop = this._c(env.fogColor.top), fogBot = this._c(env.fogColor.bottom);
    const F = this._fog || (this._fog = {}); F.uFogTop = fogTop; F.uFogBot = fogBot; F.uBufH = H;

    // 0. lights first (lit background layers read the UBO too)
    const n = this._lightN = this._uploadLights();
    // 1. background
    t.hdrA.bind(); gl.disable(gl.BLEND);
    this._sky();
    for (const L of env.layers) this._layer(L);

    // 2. G-buffer
    t.gbuf.bind(); gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    this._drawItems(this.world, this.p.mrt, {});

    // 3. JFA -> SDF (skipped when no uploaded light casts shadows)
    if (this._anyShadow || this.debugView === 'sdf') this._jfa();

    // 4. lights
    t.light.bind(); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    this.p.light.use().set({ uCount: n, uRes: [W, H], uBands: env.lightBands, uSelf: env.wallPenetration ?? 6 })
      .tex('uNrm', t.gbuf.textures[1], 0).tex('uSdf', t.sdf.tex, 1).tex('uAlb', t.gbuf.textures[0], 2);
    drawFullscreen(gl);

    // 5. composite
    t.hdrB.bind();
    const am = env.ambient;
    this.p.comp.use().set({ uCount: n, uRes: [W, H], uCam: [this.ox, this.oy], uSky: this._c(am.sky), uGround: this._c(am.ground), uAmb: am.strength,
      uFogTop: fogTop, uFogBot: fogBot, uHalo: env.halo, uTime: this.time, uView: this.debugView === 'fog' ? 1 : 0 })
      .tex('uAlb', t.gbuf.textures[0], 0).tex('uNrm', t.gbuf.textures[1], 1).tex('uEmi', t.gbuf.textures[2], 2)
      .tex('uLight', t.light.tex, 3).tex('uBg', t.hdrA.tex, 4);
    drawFullscreen(gl);

    // 6. front layers + front items (pre-front scene kept in jfaB, free after the SDF pass)
    const guard = env.front.length > 0 || this.front.length > 0;
    if (guard) { t.jfaB.bind(); gl.disable(gl.BLEND); this.p.copy.use().tex('uSrc', t.hdrB.tex, 0); drawFullscreen(gl); t.hdrB.bind(); }
    for (const L of env.front) this._layer(L);
    this._drawItems(this.front, this.p.fwd, { ...this._fog, uBright: 1 });
    // 6b. front-fog guard over characters -> jfaA (becomes the scene for water/god rays)
    let scene = t.hdrB;
    if (guard) {
      t.jfaA.bind(); gl.disable(gl.BLEND);
      const fg = env.frontGuard || {};
      this.p.entfog.use().set({ uKeep: fg.keep ?? 0.9, uOutline: fg.outline ?? 0.85 })
        .tex('uPre', t.jfaB.tex, 0).tex('uPost', t.hdrB.tex, 1).tex('uAlb', t.gbuf.textures[0], 2);
      drawFullscreen(gl); scene = t.jfaA;
    }

    // 7. water
    t.hdrA.bind(); gl.disable(gl.BLEND);
    if (env.water) {
      const w = env.water, wy = this.toBuf(0, w.y)[1];
      this.p.water.use().set({ uRes: [W, H], uY: wy, uTime: this.time, uReflect: w.reflect ?? 0.5, uDepth: w.depth ?? 0.04,
        uAmp: w.amp ?? 1.2, uColor: this._c(w.color || '#0c1a1c'), uHi: this._c(w.highlight || '#4a8a84') }).tex('uScene', scene.tex, 0);
    } else {
      this.p.water.use().set({ uRes: [W, H], uY: 1e5 }).tex('uScene', scene.tex, 0);
    }
    drawFullscreen(gl);

    // 8. god-ray mask from the scene before foreground silhouettes
    const g = env.godrays;
    if (g) {
      t.godMask.bind();
      this.p.godMask.use().set({ uThr: g.threshold ?? 0.55, uSrcRes: [W, H] }).tex('uScene', t.hdrA.tex, 0);
      drawFullscreen(gl);
      const [sx, sy] = this.toBuf(g.x, g.y, g.parallax ?? 0.3);
      t.god.bind();
      this.p.godBlur.use().set({ uSrc: [sx / W, 1 - sy / H], uDensity: g.density ?? 0.9, uDecay: g.decay ?? 0.95 }).tex('uMask', t.godMask.tex, 0);
      drawFullscreen(gl);
    }

    // 9. foreground silhouettes
    t.hdrA.bind();
    for (const L of env.fg) this._layer(L);
    this._drawItems(this.fg, this.p.fwd, { ...this._fog, uBright: 1 });

    // 10. bloom
    const bl = env.bloom;
    // small bloom (style review #6): bright pass with a threshold floor, one half-res blur (halo <= ~6 native px),
    // 3 posterised steps. The old wide 1/4 + 1/8 pyramid is opt-in per room via bloom.wide (0..1).
    const wide = bl.wide ?? 0;
    t.b1.bind(); this.p.bright.use().set({ uThr: Math.max(bl.threshold, bl.minThreshold ?? 0.72) }).tex('uSrc', t.hdrA.tex, 0); drawFullscreen(gl);
    const blur = (src, tmp, dst, w, h) => {
      tmp.bind(); this.p.blur.use().set({ uDir: [1 / w, 0] }).tex('uSrc', src.tex, 0); drawFullscreen(gl);
      dst.bind(); this.p.blur.use().set({ uDir: [0, 1 / h] }).tex('uSrc', tmp.tex, 0); drawFullscreen(gl);
    };
    blur(t.b1, t.b1t, t.b1b, t.b1.w, t.b1.h);
    if (wide > 0) { blur(t.b1, t.b2t, t.b2, t.b2.w, t.b2.h); blur(t.b2, t.b3t, t.b3, t.b3.w, t.b3.h); }

    // 11. post
    t.final.bind();
    const gr = env.grade, po = env.post;
    this.p.post.use().set({ uRes: [W, H], uLift: gr.lift, uGamma: gr.gamma, uGain: gr.gain, uSat: gr.saturation, uContrast: gr.contrast,
      uBloom: bl.strength, uGodStr: g ? (g.strength ?? 0.6) : 0, uGodColor: g ? this._c(g.color || '#bff5e6') : [0, 0, 0],
      uVig: po.vignette, uLevels: po.levels, uDither: po.dither, uExposure: gr.exposure ?? 1, uBloomSteps: bl.steps ?? 3, uBloomWide: wide, uGodSteps: g ? (g.steps ?? 10) : 10,
      uDim: this.dim, uFade: this.fade, uFadeCol: this.fadeColor, uFlash: this.flash, uFlashCol: this.flashColor, uFlashVig: this.flashVig || 0, uPalN: this._palN || 0, uPalK: this._palN ? this.paletteStrength : 0, uEntHaze: (env.frontGuard || {}).haze ?? 0.15 })
      .tex('uScene', t.hdrA.tex, 0).tex('uGod', t.god.tex, 1).tex('uBloomA', (wide > 0 ? t.b2 : t.b1b).tex, 2).tex('uBloomB', (wide > 0 ? t.b3 : t.b1b).tex, 3).tex('uBloomS', t.b1b.tex, 5).tex('uPal', this._palTex || t.b1b.tex, 6).tex('uAlb', t.gbuf.textures[0], 4);
    drawFullscreen(gl);

    // 11b. backdrop luminance probe (async PBO readback, consumed 1+ frames late; no pipeline stall)
    this._lumProbe();

    // 12. UI overlay
    this._hasUi = this.uiItems.length > 0;
    if (this._hasUi) {
      t.ui.bind(); gl.disable(gl.BLEND); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      this._drawItems(this.uiItems, this.p.fwd, { uFogTop: [0, 0, 0], uFogBot: [0, 0, 0], uBufH: this.viewH, uBright: 1 }, this.viewW, this.viewH);
    }

    // 13. upscale
    this._present();
    if (this.atmosTiming === 'frame') this._atmosEnd();
    if (this.atmosTiming) this._atmosPoll();
    this.stats.drawCalls = gl.stats.drawCalls; this.stats.quads = gl.stats.quads; this.stats.lights = n;
  }

  _lumProbe() {
    const gl = this.gl, t = this.t, L = this._lum || (this._lum = { pbo: null, fence: null, n: 0, data: null, ox: 0, oy: 0, pox: 0, poy: 0, frame: 0 });
    if (L.fence) {
      const st = gl.getSyncParameter(L.fence, gl.SYNC_STATUS);
      if (st === gl.SIGNALED) {
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, L.pbo);
        if (!L.data) L.data = new Uint8Array(t.lum.w * t.lum.h * 4);
        gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, L.data);
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
        gl.deleteSync(L.fence); L.fence = null; L.ox = L.pox; L.oy = L.poy; L.ready = true;
      } else return; // still in flight
    }
    if (++L.frame % 4) return; // refresh ~15 Hz at 60 fps
    t.lum.bind(); gl.disable(gl.BLEND);
    this.p.lumDown.use().set({ uBuf: [this.W, this.H] }).tex('uSrc', t.final.tex, 0); drawFullscreen(gl);
    if (!L.pbo) { L.pbo = gl.createBuffer(); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, L.pbo); gl.bufferData(gl.PIXEL_PACK_BUFFER, t.lum.w * t.lum.h * 4, gl.STREAM_READ); }
    else gl.bindBuffer(gl.PIXEL_PACK_BUFFER, L.pbo);
    gl.readPixels(0, 0, t.lum.w, t.lum.h, gl.RGBA, gl.UNSIGNED_BYTE, 0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    L.fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); L.pox = this.ox; L.poy = this.oy;
  }
  // Approximate backdrop luminance 0..1 (graded final frame, 1/8 res, <= ~5 frames old) around world point (x, y):
  // mean of 4 probes ring-sampled `r` px away so the character standing at (x, y) doesn't count. -1 = no data yet.
  backdropLum(x, y, r = 14) {
    const L = this._lum; if (!L || !L.ready) return -1;
    const w = this.t.lum.w, h = this.t.lum.h, d = L.data;
    let s = 0, n = 0;
    for (let k = 0; k < 4; k++) {
      const dx = k === 0 ? -r : k === 1 ? r : 0, dy = k === 2 ? -r : k === 3 ? r * 0.6 : 0;
      // world -> buffer (buffer y is flipped in the GL texture: row 0 = bottom)
      const bx = Math.floor((x + dx - L.ox) / 8), by = Math.floor((this.H - 1 - (y + dy - L.oy)) / 8);
      if (bx < 0 || by < 0 || bx >= w || by >= h) continue;
      s += d[(by * w + bx) * 4]; n++;
    }
    return n ? s / n / 255 : -1;
  }

  _present() {
    const gl = this.gl, c = this.canvas, t = this.t;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, c.width, c.height);
    const fit = Math.min(c.width / this.viewW, c.height / this.viewH);
    const sharp = this.fill && !this.debugView && Math.abs(fit - Math.round(fit)) > 1e-3 && fit > 1;
    const S = sharp ? fit : Math.max(1, Math.floor(fit));
    const offx = Math.floor((c.width - this.viewW * S) / 2), offy = Math.floor((c.height - this.viewH * S) / 2);
    let tex = t.final.tex, mode = 0;
    switch (this.debugView) {
      case 'albedo': tex = t.gbuf.textures[0]; mode = 1; break;
      case 'normal': tex = t.gbuf.textures[1]; mode = 1; break;
      case 'occ': case 'occluder': tex = t.gbuf.textures[1]; mode = 2; break;
      case 'emissive': tex = t.gbuf.textures[2]; mode = 1; break;
      case 'light': tex = t.light.tex; mode = 4; break;
      case 'sdf': tex = t.sdf.tex; mode = 3; break;
      case 'bg': tex = t.hdrA.tex; mode = 1; break;
      case 'fog': tex = t.hdrB.tex; mode = 1; break;
    }
    this.p.up.use().set({ uCanvas: [c.width, c.height], uOffset: [offx, offy], uFrac: [this.fx, this.fy], uView: [this.viewW, this.viewH],
      uBuf: [this.W, this.H], uScale: S, uSharp: sharp ? 1 : 0, uMode: mode, uHasUi: this._hasUi && mode === 0 ? 1 : 0 }).tex('uTex', tex, 0).tex('uUi', t.ui.tex, 1);
    drawFullscreen(gl);
    this.scale = S;
  }

  _sky() {
    const s = this.env.sky, gl = this.gl;
    const glow = s.glow ? [s.glow.x * this.W, s.glow.y * this.H, s.glow.r * this.W, s.glow.strength ?? 0.5] : [0, 0, 1, 0];
    this.p.sky.use().set({ uRes: [this.W, this.H], uC0: this._c(s.stops[0]), uC1: this._c(s.stops[1]), uC2: this._c(s.stops[2]),
      uGlow: glow, uGlowColor: this._c(s.glow?.color || '#000000'), uSteps: s.steps || 48 });
    drawFullscreen(gl);
  }

  _layer(L) {
    const gl = this.gl;
    if (L.kind === 'sprites') {
      gl.disable(gl.BLEND);
      const par = L.parallax ?? 0.5, pary = L.parallaxY ?? par;
      const fogc = L.fogColor ? (L._fogU || (L._fogU = { uFogTop: this._c(L.fogColor), uFogBot: this._c(L.fogColor) })) : null;
      if (L.lit || L.rim) {
        const rim = L.rim || {};
        this.batch.begin(this.p.fwdLit, this.W, this.H, { ...this._fog, ...fogc, uBright: L.bright ?? 1, uCount: this._lightN || 0, uLit: L.lit || 0,
          uRimCol: this._c(rim.color || '#000000'), uRimDir: rim.dir || [-0.7, -0.7], uRimK: rim.k ?? (L.rim ? 0.6 : 0) });
      } else this.batch.begin(this.p.fwd, this.W, this.H, { ...this._fog, ...fogc, uBright: L.bright ?? 1 });
      for (const it of L.items) {
        const s = it.sprite;
        const [bx, by] = this.toBuf(it.x, it.y, par, pary);
        if (bx + s.w < 0 || bx > this.W || by + s.h < 0 || by > this.H) continue;
        const tint = it.tint || L.tint || ONE;
        this.batch.push(s.set, bx, by, s.w, s.h, s.x, s.y, s.x + s.w, s.y + s.h, tint[0], tint[1], tint[2], tint[3] ?? 1,
          it.emissive ?? L.emissive ?? 1, it.fog ?? L.fog ?? 0, it.flipX ? FLIP_X : 0, 0);
      }
      this.batch.end();
    } else if (L.kind === 'fog' || L.kind === 'bank') {
      this._fogLayer(L);
    } else if (L.kind === 'steam') {
      this._steamLayer(L);
    } else if (L.kind === 'plume') {
      this._plumeLayer(L);
    } else if (L.kind === 'custom' && L.draw) {
      L.draw(this);
    }
  }

  // Layer-space origin (integer buffer px) + drift offsets quantised to whole pixels (no sub-pixel crawl).
  _atmosU(par, parY, sx, sy, k1 = -0.55) {
    const [ox, oy] = this.toBuf(0, 0, par, parY), t = this.time;
    return { uOrigin: [ox, oy], uOff0: [Math.round(sx * t), Math.round(sy * t)], uOff1: [Math.round(sx * t * k1), Math.round(sy * t * k1)] };
  }
  _lighten(c, k) { return [Math.min(1, c[0] * (1 + k) + 0.03 * k), Math.min(1, c[1] * (1 + k) + 0.03 * k), Math.min(1, c[2] * (1 + k) + 0.03 * k)]; }
  _scissorDraw(x0, y0, x1, y1) {
    const gl = this.gl;
    x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(this.W, Math.ceil(x1)); y1 = Math.min(this.H, Math.ceil(y1));
    if (x1 <= x0 || y1 <= y0) return false;
    gl.enable(gl.SCISSOR_TEST); gl.scissor(x0, this.H - y1, x1 - x0, y1 - y0);
    drawFullscreen(gl);
    gl.disable(gl.SCISSOR_TEST);
    return true;
  }
  // Optional GPU timing of the atmosphere passes (fog/bank/steam/plume): set `renderer.atmosTiming = true`, read
  // `renderer.atmosStats` = {ms (mean GPU ms per frame), frames, maxMs}. Uses EXT_disjoint_timer_query_webgl2.
  _atmosBegin(frame) {
    if (!this.atmosTiming || (this.atmosTiming === 'frame') !== !!frame) return;
    const gl = this.gl, A = this._atq || (this._atq = { ext: gl.getExtension('EXT_disjoint_timer_query_webgl2'), pend: [], free: [], frame: 0, acc: new Map(), sum: 0, n: 0, max: 0 });
    if (!A.ext) return;
    const q = A.free.pop() || gl.createQuery();
    gl.beginQuery(A.ext.TIME_ELAPSED_EXT, q); A.cur = q; A.tag = this._atag;
  }
  _atmosEnd() {
    const A = this._atq; if (!A || !A.cur) return;
    const gl = this.gl; gl.endQuery(A.ext.TIME_ELAPSED_EXT); A.pend.push([A.frame, A.cur, A.tag]); A.cur = null;
  }
  _atmosPoll() {
    const A = this._atq; if (!A || !A.ext) return;
    const gl = this.gl, disjoint = gl.getParameter(A.ext.GPU_DISJOINT_EXT);
    while (A.pend.length) {
      const [f, q, tag] = A.pend[0];
      if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) break;
      A.pend.shift();
      if (!disjoint) { const ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; A.acc.set(f, (A.acc.get(f) || 0) + ms); const T = A.tags || (A.tags = {}); T[tag] = (T[tag] || 0) + ms; }
      A.free.push(q);
    }
    const done = A.pend.length ? A.pend[0][0] : A.frame;
    for (const [f, ms] of A.acc) if (f < done) { A.sum += ms; A.n++; A.max = Math.max(A.max, ms); A.acc.delete(f); }
    this.atmosStats = { ms: A.n ? A.sum / A.n : 0, frames: A.n, maxMs: A.max, tags: A.tags };
    A.frame++;
  }

  // kind 'fog' {y, h, mode:'band'|'ground'|'top'|'bank', density, color, core, hi, hiK, bands (steps), scale, speed, seed,
  //   edge, lobe, floor, maxA, glow, x0, x1}; kind 'bank' takes the C/smog.js smogBank options {top, bot, hi, edge, puff,
  //   levels, floor, maxA, ...} (alias of mode 'bank').
  _fogLayer(L) {
    const gl = this.gl, bank = L.kind === 'bank' || L.mode === 'bank';
    const par = L.parallax ?? (bank ? 0.8 : 0.5), parY = L.parallaxY ?? par;
    const U = L._u || (L._u = {});
    const [, by] = this.toBuf(0, L.y, par, parY);
    const h = L.h || (bank ? 60 : 30), mode = bank ? 3 : L.mode === 'ground' ? 1 : L.mode === 'top' ? 2 : 0;
    const edge = L.edge ?? (bank ? 10 : mode === 1 ? Math.min(14, h * 0.2) : mode === 0 ? Math.min(10, h * 0.25) : Math.min(10, h * 0.2));
    // vertical extent (skip the pass when the sheet is off-screen)
    let y0 = 0, y1 = this.H;
    if (mode === 0) { y0 = by - h * 1.4 - edge; y1 = by + h * 1.4 + edge; }
    else if (mode === 2) y1 = by + edge + 1;
    else y0 = by - edge - 1;
    let x0 = 0, x1 = this.W, X0 = -1e5, X1 = 1e5;
    if (L.x0 !== undefined) { X0 = this.toBuf(L.x0, 0, par)[0]; X1 = this.toBuf(L.x1 ?? 1e7, 0, par)[0]; x0 = X0; x1 = X1; }
    if (y0 >= this.H || y1 <= 0 || x0 >= this.W || x1 <= 0) return;
    const scale = L.scale ?? (bank ? 0.025 : 0.02), speed = L.speed ?? 0.05;
    if (!U.c) {
      const base = this._c(bank ? (L.top || '#14574a') : (L.color || this.env.fogColor.bottom));
      U.c = base; U.core = L.core || (bank && L.bot) ? this._c(L.core || L.bot) : this._lighten(base, 0.3);
      U.hi = L.hi ? this._c(L.hi) : this._lighten(U.core, 0.15);
      U.gc = this._c(L.glow?.color || '#000000');
    }
    const at = this._atmosU(par, parY, speed / scale, 0);
    const bands = Math.max(1, Math.min(L.bands ?? (bank ? 5 : L.steps ?? 5), 6));
    const gw = L.glow ? [...this.toBuf(L.glow.x, L.glow.y, par, parY), L.glow.r, L.glow.strength ?? 0.5] : [0, 0, 1, 0];
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    this.p.fog.use().set({ uRes: [this.W, this.H], ...at, uY: by, uH: h, uDensity: L.density ?? (bank ? 0.8 : 0.5), uScale: scale,
      uMode: mode, uBands: bands, uSeed: L.seed ?? 1, uEdge: edge, uLobe: L.lobe ?? L.puff ?? (bank ? 46 : 40), uMaxA: L.maxA ?? (bank ? 0.85 : 1),
      uFloor: L.floor ?? (bank ? 0.2 : 0), uHiK: L.hiK ?? (bank || L.hi ? 0.6 : 0.35), uX0: X0, uX1: X1,
      uColor: U.c, uCore: U.core, uHi: U.hi, uGlow: gw, uGlowColor: U.gc });
    this._atag = 'fog' + mode; this._atmosBegin(); this._scissorDraw(x0, y0, x1, y1); this._atmosEnd();
    gl.disable(gl.BLEND);
  }

  // kind 'steam' {x, y, w, h, parallax, src, srcR, scale, density, speed, drift, light, seed, bright, alpha, soft,
  //   ramp (5 colours dark->light), mode:'steam'|'smoke', bandAlpha:[4], glow}
  _steamLayer(L) {
    const gl = this.gl, par = L.parallax ?? 1, smoke = L.mode === 'smoke';
    const [bx, by] = this.toBuf(L.x, L.y, par);
    if (bx >= this.W || by >= this.H || bx + L.w <= 0 || by + L.h <= 0) return;
    const [sx, sy] = this.toBuf(L.src ? L.src[0] : L.x + L.w, L.src ? L.src[1] : L.y + L.h, par);
    if (!L._r) L._r = (L.ramp || (smoke ? ['#141218', '#221d26', '#38303a', '#6a5058', '#b07a70'] : ['#1e3c3e', '#3e7470', '#78bcae', '#b8ecdc', '#effff8'])).map(rgbf);
    const r = L._r, lt = L.light || [0.7, -0.7], ll = Math.hypot(lt[0], lt[1]);
    const scale = L.scale ?? 22, sp = (L.speed ?? 0.15) * scale, dr = L.drift || [0.6, 0.25];
    const at = this._atmosU(par, par, dr[0] * sp, dr[1] * sp, 0.4);
    const ba = L.bandAlpha || (smoke ? [0.6, 0.9, 1, 1] : [0.6, 0.9, 1, 1]);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    this.p.steam.use().set({ uRes: [this.W, this.H], uRect: [bx, by, L.w, L.h], uR0: r[0], uR1: r[1], uR2: r[2], uR3: r[3], uR4: r[4], uBandA: ba,
      uLight: [lt[0] / ll, lt[1] / ll], uScale: scale, uDensity: L.density ?? 1.0, uSeed: L.seed ?? 0, uBright: L.bright ?? 1,
      uSoft: L.soft ?? 0.1, uMode: smoke ? 1 : 0, uGlowK: L.glow ?? 0.6, uSrc: [sx, sy], uSrcR: L.srcR ?? Math.max(L.w, L.h),
      uAlpha: L.alpha ?? 1, ...at });
    this._atag = 'steam'; this._atmosBegin(); this._scissorDraw(bx, by, bx + L.w, by + L.h); this._atmosEnd();
    gl.disable(gl.BLEND);
  }

  // kind 'plume' (C/smog.js plume options): {x, y (source), h, w0, w1, parallax, drift:[dx], scale, speed, seed, density,
  //   hard, levels, maxA, fade, dark, light, hi, ldir}
  _plumeLayer(L) {
    const gl = this.gl, par = L.parallax ?? 0.5, H = L.h ?? 110, W1 = L.w1 ?? H * 0.45, W0 = L.w0 ?? Math.max(3, W1 * 0.12);
    const [sx, sy] = this.toBuf(L.x, L.y, par), dr = L.drift || [0.5, 0];
    const dxTop = dr[0] * H, wr = W1 * 2.1;
    const x0 = sx + Math.min(0, dxTop) - wr, x1 = sx + Math.max(0, dxTop) + wr;
    if (x1 < 0 || x0 > this.W || sy + 12 < 0 || sy - H > this.H) return;
    if (!L._c3) L._c3 = [this._c(L.dark || '#0f463b'), this._c(L.light || '#3f927d'), this._c(L.hi || L.light || '#5cb8a2')];
    const scale = L.scale ?? 14, sp = (L.speed ?? 0.25) * scale;
    const at = this._atmosU(par, par, 0, -1.6 * sp, 0.45);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    this.p.plume.use().set({ uRes: [this.W, this.H], uSrc: [sx, sy], uDrift: dr, uLdir: L.ldir || [-0.6, 0.6], ...at, uH: H, uW0: W0, uW1: W1,
      uSeed: L.seed ?? 1, uScale: scale, uDensity: L.density ?? 1, uBands: Math.max(2, Math.min(4, Math.round((L.levels ?? 8) / 2.5))),
      uHard: L.hard ?? 0, uMaxA: L.maxA ?? 0.9, uFade: L.fade ?? 0.45, uWob: -Math.floor(this.time * (L.speed ?? 0.25) * 0.7 * 8) / 8,
      uDark: L._c3[0], uLight: L._c3[1], uHi: L._c3[2] });
    this._atag = 'plume'; this._atmosBegin(); this._scissorDraw(x0, sy - H - 1, x1, sy + H * 0.08 + 1); this._atmosEnd();
    gl.disable(gl.BLEND);
  }

  _drawItems(list, prog, uniforms, tw = this.W, th = this.H) {
    if (!list.length) return;
    list.sort((a, b) => a.z - b.z || a.i - b.i);
    const b = this.batch;
    b.begin(prog, tw, th, uniforms);
    for (const it of list) {
      const c = it.tint;
      b.push(it.set, it.x, it.y, it.w, it.h, it.u0, it.v0, it.u1, it.v1, c[0], c[1], c[2], c[3] ?? 1, it.emis, it.fog, it.flags, it.occ);
    }
    b.end();
  }

  _jfa() {
    const gl = this.gl, t = this.t, W = this.W, H = this.H;
    t.jfaA.bind(); this.p.seed.use().tex('uNrm', t.gbuf.textures[1], 0); drawFullscreen(gl);
    let src = t.jfaA, dst = t.jfaB;
    for (let step = 64; step >= 1; step >>= 1) { // shadow marches clamp at maxT and step by max(h,1); >64 px is never needed exactly
      dst.bind(); this.p.step.use().set({ uStep: step, uRes: [W, H] }).tex('uSrc', src.tex, 0); drawFullscreen(gl);
      [src, dst] = [dst, src];
    }
    t.sdf.bind(); this.p.dist.use().tex('uSrc', src.tex, 0); drawFullscreen(gl);
  }

  _uploadLights() {
    const d = this.lightData, H = this.H; let n = 0;
    d.fill(0); this._anyShadow = false;
    for (const l of this.lights) {
      const par = l.parallax ?? 1;
      const type = l.type === 'spot' ? 1 : l.type === 'dir' ? 2 : 0;
      let x = 0, y = 0;
      if (type !== 2) {
        x = l.x - this.cam.x * par + this.fx + 1; y = l.y - this.cam.y * par + this.fy + 1;
        const r = l.radius || 64;
        if (x < -r || y < -r || x > this.W + r || y > H + r) continue;
      }
      const rad = type === 2 ? (l.range ?? 48) : (l.radius || 64), I = l.intensity ?? 1;
      if (!Number.isFinite(x + y + rad + I) || n >= MAX_LIGHTS) continue; // reject NaN/Infinity lights on the CPU side
      const o = n * 16, c = l.color || [1, 1, 1];
      d[o] = x; d[o + 1] = H - y; d[o + 2] = l.radius || 64; d[o + 3] = l.intensity ?? 1;
      d[o + 4] = c[0]; d[o + 5] = c[1]; d[o + 6] = c[2]; d[o + 7] = l.z ?? 32;
      const dir = l.dir || [0, 1];
      d[o + 8] = type; d[o + 9] = dir[0]; d[o + 10] = -dir[1]; d[o + 11] = l.cone ?? 0.7;
      d[o + 12] = l.shadow === false ? 0 : 1; if (d[o + 12]) this._anyShadow = true; d[o + 13] = l.k ?? 16; d[o + 14] = l.halo ?? 0; d[o + 15] = l.falloff ?? 2;
      if (type === 2) d[o + 2] = l.range ?? 48;
      n++;
    }
    const gl = this.gl;
    gl.bindBuffer(gl.UNIFORM_BUFFER, this.ubo);
    gl.bufferSubData(gl.UNIFORM_BUFFER, 0, d);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, this.ubo);
    return n;
  }

  // Size the canvas for a window of cssW x cssH CSS px. Integer mode: backbuffer = exactly S*view (S = integer fit
  // in device px), centred with CSS, so no black border is filled and the upscale cost is capped. Fill mode:
  // full-window backbuffer with fractional sharp-bilinear scale.
  resize(cssW = window.innerWidth, cssH = window.innerHeight) {
    const c = this.canvas, dpr = window.devicePixelRatio || 1;
    const dw = Math.max(1, Math.floor(cssW * dpr)), dh = Math.max(1, Math.floor(cssH * dpr));
    let w, h;
    if (this.fill) { w = dw; h = dh; }
    else { const S = Math.max(1, Math.floor(Math.min(dw / this.viewW, dh / this.viewH))); w = S * this.viewW; h = S * this.viewH; }
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const st = c.style;
    st.width = (w / dpr) + 'px'; st.height = (h / dpr) + 'px';
    st.left = Math.floor((cssW - w / dpr) / 2) + 'px'; st.top = Math.floor((cssH - h / dpr) / 2) + 'px';
  }
}

const ONE = [1, 1, 1, 1];

export function defaultEnv() {
  return {
    ambient: { sky: '#6a8a88', ground: '#2a2420', strength: 0.8 },
    sky: { stops: ['#0c1a1c', '#1e3a3a', '#3a6a66'], glow: null, steps: 48 },
    fogColor: { top: '#1c3436', bottom: '#4a7a74' },
    layers: [], front: [], fg: [],
    water: null, godrays: null,
    bloom: { threshold: 0.75, strength: 0.6 },
    grade: { lift: [0, 0, 0], gamma: [1, 1, 1], gain: [1, 1, 1], saturation: 1, contrast: 1, exposure: 1 },
    post: { levels: 32, dither: 1, vignette: 0.35 },
    halo: 0.5, lightBands: 6, wallPenetration: 6,
  };
}
