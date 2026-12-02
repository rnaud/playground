// splat.js — a small WebGL2 3D-gaussian-splat renderer built for a fixed-angle
// orthographic (isometric) camera.
//
// Every splat is an anisotropic 3D gaussian: a centre, a 3x3 covariance and an RGBA
// colour. Splats are projected to 2D ellipses (EWA, orthographic Jacobian) and blended
// back-to-front. Because the camera direction only changes when the player turns the
// view, the static world is depth-sorted once per view angle; only the few thousand
// splats on moving actors are sorted each frame and merged into that order.
//
// Three passes:
//   1. colour  — sorted, premultiplied "over" blending of every gaussian
//   2. id      — depth-tested, opaque core of each gaussian: ink group, shade, depth
//   3. post    — sky, ink outlines from depth/group edges, hatching, paper grain

// ---------------------------------------------------------------- builder
// mode bits (CPU-only, used while baking light)
export const MODE = { SHADE: 1, OCC: 2, FLOAT: 4, RECV: 8, DYN: 16 };
// info bits (GPU): 0-7 object, 8-15 ink group, 16-19 shade, 20-23 sway, flags above
export const FLAG = {
  EMIS: 1 << 24, BOB: 1 << 25, LANTERN: 1 << 26, WATER: 1 << 27,
  NOID: 1 << 30, HALO: (1 << 31) >>> 0,
};
export const beamBits = (k) => (k & 3) << 28;

export class SplatBuilder {
  constructor(cap = 300000) { this.n = 0; this.alloc(cap); }
  alloc(cap) {
    const o = this;
    const grow = (old, k, T) => { const a = new T(cap * k); if (old) a.set(old.subarray(0, o.n * k)); return a; };
    this.pos = grow(this.pos, 3, Float32Array);
    this.cov = grow(this.cov, 6, Float32Array);
    this.col = grow(this.col, 4, Float32Array);
    this.nrm = grow(this.nrm, 3, Float32Array);
    this.info = grow(this.info, 1, Uint32Array);
    this.mode = grow(this.mode, 1, Uint8Array);
    this.cap = cap;
  }
  push(x, y, z, c, r, g, b, a, nx, ny, nz, info, mode) {
    if (this.n >= this.cap) this.alloc(Math.ceil(this.cap * 1.5));
    const i = this.n++;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    for (let k = 0; k < 6; k++) this.cov[i * 6 + k] = c[k];
    this.col[i * 4] = r; this.col[i * 4 + 1] = g; this.col[i * 4 + 2] = b; this.col[i * 4 + 3] = a;
    this.nrm[i * 3] = nx; this.nrm[i * 3 + 1] = ny; this.nrm[i * 3 + 2] = nz;
    this.info[i] = info >>> 0; this.mode[i] = mode;
    return i;
  }
}

// covariance helpers -------------------------------------------------------
const _c = new Float32Array(6);
// flat disc: radius s in the tangent plane, th along the normal
export function covDisc(nx, ny, nz, s, th) {
  const s2 = s * s, k = th * th - s2;
  _c[0] = s2 + k * nx * nx; _c[1] = k * nx * ny; _c[2] = k * nx * nz;
  _c[3] = s2 + k * ny * ny; _c[4] = k * ny * nz; _c[5] = s2 + k * nz * nz;
  return _c;
}
// stroke: long along t, short along n x t, thin along n (t must be unit and ⟂ n)
export function covStroke(nx, ny, nz, tx, ty, tz, sl, ss, th) {
  const bx = ny * tz - nz * ty, by = nz * tx - nx * tz, bz = nx * ty - ny * tx;
  const a = sl * sl, b = ss * ss, c = th * th;
  _c[0] = a * tx * tx + b * bx * bx + c * nx * nx;
  _c[1] = a * tx * ty + b * bx * by + c * nx * ny;
  _c[2] = a * tx * tz + b * bx * bz + c * nx * nz;
  _c[3] = a * ty * ty + b * by * by + c * ny * ny;
  _c[4] = a * ty * tz + b * by * bz + c * ny * nz;
  _c[5] = a * tz * tz + b * bz * bz + c * nz * nz;
  return _c;
}
export function covIso(s) { _c[0] = _c[3] = _c[5] = s * s; _c[1] = _c[2] = _c[4] = 0; return _c; }

// ---------------------------------------------------------------- packing
const _f = new Float32Array(1), _u = new Uint32Array(_f.buffer);
function half(v) {
  _f[0] = v; const x = _u[0];
  const sign = (x >>> 16) & 0x8000;
  let e = ((x >>> 23) & 0xff) - 127 + 15;
  let m = x & 0x7fffff;
  if (e <= 0) { if (e < -10) return sign; m = (m | 0x800000) >> (1 - e); return sign + ((m + 0x1000) >> 13); }
  if (e >= 31) return sign | 0x7c00;
  return sign + (e << 10) + ((m + 0x1000) >> 13);
}
const byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));

// ---------------------------------------------------------------- shaders
const SPLAT_VS = `#version 300 es
precision highp float; precision highp int;
uniform highp usampler2D uData;
uniform highp sampler2D uXf;
uniform mat4 uView;
uniform vec2 uHalf, uVP;
uniform float uNear, uFar, uTime, uGlow, uDusk;
uniform int uBeamMask, uPass;
layout(location=0) in vec2 aCorner;
layout(location=1) in uint aIdx;
out vec4 vCol; out vec2 vPos; flat out vec3 vId;
void main(){
  ivec2 tc = ivec2(int((aIdx & 1023u) << 1), int(aIdx >> 10));
  uvec4 t0 = texelFetch(uData, tc, 0);
  uvec4 t1 = texelFetch(uData, tc + ivec2(1,0), 0);
  uint info = t1.w;
  vec3 p = uintBitsToFloat(t0.xyz);
  vec4 col = vec4(float(t0.w & 255u), float((t0.w>>8)&255u), float((t0.w>>16)&255u), float(t0.w>>24)) / 255.0;
  vec2 h0 = unpackHalf2x16(t1.x), h1 = unpackHalf2x16(t1.y), h2 = unpackHalf2x16(t1.z);
  mat3 S = mat3(h0.x,h0.y,h1.x, h0.y,h1.y,h2.x, h1.x,h2.x,h2.y);
  bool cull = false;
  uint obj = info & 255u;
  if (obj > 0u) {
    int o = int(obj) * 3;
    vec4 r0 = texelFetch(uXf, ivec2(o,0), 0), r1 = texelFetch(uXf, ivec2(o+1,0), 0), r2 = texelFetch(uXf, ivec2(o+2,0), 0);
    mat3 M = mat3(r0.x, r1.x, r2.x,  r0.y, r1.y, r2.y,  r0.z, r1.z, r2.z);
    p = M * p + vec3(r0.w, r1.w, r2.w);
    S = M * S * transpose(M);
  }
  float sway = float((info >> 20) & 15u);
  if (sway > 0.0) {
    float w = sin(uTime*0.9 + p.x*0.31 + p.z*0.23) + 0.35*sin(uTime*1.7 + p.z*0.5);
    p.x += w * sway * 0.011; p.z += w * sway * 0.007;
  }
  if ((info & (1u<<25)) != 0u) p.y += sin(uTime*0.45 + (p.x + p.z)*0.021) * 0.35;
  uint beam = (info >> 28) & 3u;
  if (beam > 0u && ((uBeamMask >> int(beam - 1u)) & 1) == 1) cull = true;
  bool emis = (info & (1u<<24)) != 0u;
  if ((info & (1u<<26)) != 0u) {
    col.rgb = mix(col.rgb, vec3(1.0, 0.84, 0.42), uGlow * 0.9);
    col.a = mix(col.a, max(col.a, 0.55), uGlow);
    emis = emis || uGlow > 0.4;
  }
  if ((info & (1u<<31)) != 0u) { col.a *= uGlow; if (uGlow < 0.01) cull = true; }
  if ((info & (1u<<27)) != 0u) { float w = sin(uTime*0.5 + p.x*0.7 - p.z*0.45); col.rgb *= 0.97 + 0.05*w; }
  if (!emis) col.rgb = mix(col.rgb, col.rgb*vec3(1.0, 0.74, 0.88) + vec3(0.05, 0.0, 0.08), uDusk * 0.8);
  if (uPass == 1 && ((info & (1u<<30)) != 0u || (info & (1u<<31)) != 0u || col.a < 0.5)) cull = true;

  vec4 vp = uView * vec4(p, 1.0);
  mat3 W = mat3(uView);
  mat3 Sv = W * S * transpose(W);
  vec2 f = uVP / (2.0 * uHalf);
  float a = Sv[0][0]*f.x*f.x + 0.3, b = Sv[0][1]*f.x*f.y, c = Sv[1][1]*f.y*f.y + 0.3;
  float mid = 0.5*(a + c), rad = length(vec2(0.5*(a - c), b));
  float l1 = mid + rad, l2 = max(mid - rad, 0.1);
  vec2 dir = abs(b) > 1e-7 ? normalize(vec2(b, l1 - a)) : (a >= c ? vec2(1,0) : vec2(0,1));
  vec2 ax1 = min(sqrt(2.0*l1), 900.0) * dir;
  vec2 ax2 = min(sqrt(2.0*l2), 900.0) * vec2(-dir.y, dir.x);
  vec2 ndc = vp.xy / uHalf;
  vec2 ext = 4.0 * vec2(max(abs(ax1.x), abs(ax2.x)), max(abs(ax1.y), abs(ax2.y))) / uVP;
  if (any(greaterThan(abs(ndc) - ext, vec2(1.0)))) cull = true;
  if (cull) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
  float z = (-vp.z - uNear) / (uFar - uNear) * 2.0 - 1.0;
  gl_Position = vec4(ndc + (aCorner.x*ax1 + aCorner.y*ax2) * 2.0 / uVP, z, 1.0);
  vPos = aCorner;
  vCol = col;
  vId = vec3(float((info >> 8) & 255u) / 255.0, float((info >> 16) & 15u) / 15.0, emis ? 1.0 : 0.0);
}`;

const SPLAT_FS = `#version 300 es
precision highp float; precision highp int;
uniform int uPass;
in vec4 vCol; in vec2 vPos; flat in vec3 vId;
layout(location=0) out vec4 o;
void main(){
  float A = -dot(vPos, vPos);
  if (A < -4.0) discard;
  float B = exp(A) * vCol.a;
  if (uPass == 1) { if (B < 0.13) discard; o = vec4(vId, 1.0); return; }
  if (B < 1.0/255.0) discard;
  o = vec4(vCol.rgb * B, B);
}`;

const POST_VS = `#version 300 es
out vec2 vUv;
void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); vUv = p; gl_Position = vec4(p*2.0-1.0, 0.0, 1.0); }`;

const POST_FS = `#version 300 es
precision highp float;
uniform sampler2D uCol, uId, uDepth;
uniform vec2 uRes, uPan;
uniform float uInk, uTime, uDusk, uRange, uGlow;
uniform vec2 uLantern;
in vec2 vUv; out vec4 o;
const vec3 INK = vec3(0.17, 0.12, 0.25);
float h21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++){ s += a*vn(p); p = p*2.03 + 7.1; a *= 0.5; } return s; }
float D(vec2 uv){ return texture(uDepth, uv).r * uRange; }

vec3 sky(vec2 uv){
  vec3 top = mix(vec3(0.55, 0.83, 0.83), vec3(0.36, 0.30, 0.58), uDusk);
  vec3 midc = mix(vec3(0.80, 0.93, 0.86), vec3(0.93, 0.52, 0.58), uDusk);
  vec3 bot = mix(vec3(0.99, 0.92, 0.74), vec3(1.00, 0.72, 0.48), uDusk);
  vec3 s = uv.y > 0.45 ? mix(midc, top, smoothstep(0.45, 1.0, uv.y)) : mix(bot, midc, smoothstep(0.0, 0.45, uv.y));
  float asp = uRes.x / uRes.y;
  // sun: a big flat disc with an inked rim, sinking at dusk
  vec2 sp = vec2(0.84, mix(0.80, 0.36, uDusk));
  float r = length((uv - sp) * vec2(asp, 1.0));
  vec3 sunc = mix(vec3(1.0, 0.98, 0.86), vec3(1.0, 0.62, 0.40), uDusk);
  s = mix(s, mix(s, sunc, 0.35), smoothstep(0.16, 0.10, r));
  s = mix(s, sunc, smoothstep(0.078, 0.074, r));
  float pw = 1.2 / uRes.y;
  s = mix(s, INK, 0.75 * smoothstep(pw*uInk*1.2, 0.0, abs(r - 0.076)));
  // flat, ink-rimmed clouds drifting very slowly
  vec2 cp = (gl_FragCoord.xy - uPan * 0.18) / uRes.y * vec2(1.1, 4.2) + vec2(uTime*0.004, 0.0);
  float n = fbm(cp) + (0.45 - uv.y) * 0.22;
  float fw = fwidth(n);
  float cl = smoothstep(0.605 - fw, 0.605 + fw, n);
  vec3 cc = mix(vec3(1.0, 0.98, 0.94), vec3(0.98, 0.84, 0.86), uDusk);
  cc = mix(cc, mix(vec3(0.80, 0.76, 0.92), vec3(0.66, 0.48, 0.70), uDusk), smoothstep(0.66, 0.61, n) * 0.6);
  s = mix(s, cc, cl);
  s = mix(s, INK, 0.7 * (1.0 - smoothstep(0.0, fw * uInk * 1.1, abs(n - 0.605))));
  return s;
}

void main(){
  vec4 c = texture(uCol, vUv);
  vec4 id = texture(uId, vUv);
  float d = D(vUv);
  vec3 bg = sky(vUv);
  vec3 col = c.rgb + bg * (1.0 - c.a);

  // ink: draw on the nearer side of depth jumps and of ink-group boundaries
  vec2 px = uInk / uRes;
  float edge = 0.0;
  float thr = 0.55 + d * 0.0;
  vec2 offs[8] = vec2[8](vec2(1,0), vec2(-1,0), vec2(0,1), vec2(0,-1), vec2(1,1), vec2(-1,1), vec2(1,-1), vec2(-1,-1));
  for (int k = 0; k < 8; k++) {
    vec2 uv2 = vUv + offs[k] * px * (k < 4 ? 1.0 : 0.72);
    float dn = D(uv2);
    vec4 idn = texture(uId, uv2);
    if (dn - d > thr) edge = 1.0;
    if (idn.a > 0.5 && id.a > 0.5 && abs(idn.r - id.r) > 0.002 && d <= dn + 0.02) edge = max(edge, 0.9);
  }
  bool solid = id.a > 0.5;
  if (solid && id.b < 0.5) {
    // hatching in the deepest shadows, anchored to the world while panning
    vec2 hp = gl_FragCoord.xy - uPan;
    float sp = 4.0 * uInk;
    float hl = abs(fract((hp.x + hp.y) / sp) - 0.5) * sp;
    float hatch = smoothstep(0.55 * uInk + 0.4, 0.55 * uInk - 0.3, hl) * smoothstep(0.62, 0.95, id.g);
    col = mix(col, INK, hatch * 0.18);
  }
  if (id.b > 0.5) edge *= 0.35;
  col = mix(col, INK, edge * 0.88);

  // lantern bloom at the end
  if (uGlow > 0.0) {
    vec2 q = (vUv - uLantern) * vec2(uRes.x / uRes.y, 1.0);
    col += vec3(1.0, 0.72, 0.35) * uGlow * 0.22 * exp(-dot(q, q) * 18.0);
  }
  // paper grain + soft vignette
  float g = h21(floor(gl_FragCoord.xy / max(1.0, uInk)));
  col += (g - 0.5) * 0.035;
  vec2 v = vUv - 0.5;
  col *= 1.0 - dot(v, v) * 0.22;
  o = vec4(col, 1.0);
}`;

function shader(gl, type, src) {
  const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) + '\n' + src.split('\n').map((l, i) => (i + 1) + ': ' + l).join('\n'));
  return s;
}
function program(gl, vs, fs) {
  const p = gl.createProgram();
  gl.attachShader(p, shader(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, shader(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, a.name); }
  return { p, u };
}

// ---------------------------------------------------------------- renderer
export class SplatRenderer {
  constructor(canvas) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('This adventure needs WebGL2.');
    this.gl = gl; this.canvas = canvas;
    this.sp = program(gl, SPLAT_VS, SPLAT_FS);
    this.pp = program(gl, POST_VS, POST_FS);
    this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao);
    const qb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, qb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-2, -2, 2, -2, -2, 2, 2, 2]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.ib = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.ib);
    gl.enableVertexAttribArray(1); gl.vertexAttribIPointer(1, 1, gl.UNSIGNED_INT, 0, 0); gl.vertexAttribDivisor(1, 1);
    gl.bindVertexArray(null);
    this.pvao = gl.createVertexArray();
    this.xf = new Float32Array(256 * 12);
    for (let i = 0; i < 256; i++) { this.xf[i * 12] = this.xf[i * 12 + 5] = this.xf[i * 12 + 10] = 1; }
    this.xfTex = this.tex(gl.RGBA32F, 768, 1, gl.RGBA, gl.FLOAT, null);
    this.fw = 0; this.fh = 0;
    this.u = { time: 0, glow: 0, dusk: 0, beamMask: 0, lantern: [0.5, 0.5] };
  }
  tex(ifmt, w, h, fmt, type, data) {
    const gl = this.gl, t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, ifmt, w, h, 0, fmt, type, data);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  }
  // nStatic splats first, then dynamic ones (object id > 0, local coordinates)
  upload(b, nStatic) {
    const gl = this.gl, N = b.n;
    if (N - nStatic > 262143) throw new Error('too many dynamic splats');
    const H = Math.ceil(N / 1024);
    const buf = new ArrayBuffer(2048 * H * 16), f = new Float32Array(buf), u = new Uint32Array(buf);
    for (let i = 0; i < N; i++) {
      const o = i * 8, c = i * 6, q = i * 4;
      f[o] = b.pos[i * 3]; f[o + 1] = b.pos[i * 3 + 1]; f[o + 2] = b.pos[i * 3 + 2];
      u[o + 3] = (byte(b.col[q]) | byte(b.col[q + 1]) << 8 | byte(b.col[q + 2]) << 16 | byte(b.col[q + 3]) << 24) >>> 0;
      u[o + 4] = (half(b.cov[c]) | half(b.cov[c + 1]) << 16) >>> 0;
      u[o + 5] = (half(b.cov[c + 2]) | half(b.cov[c + 3]) << 16) >>> 0;
      u[o + 6] = (half(b.cov[c + 4]) | half(b.cov[c + 5]) << 16) >>> 0;
      u[o + 7] = b.info[i];
    }
    this.dataTex = this.tex(gl.RGBA32UI, 2048, H, gl.RGBA_INTEGER, gl.UNSIGNED_INT, u);
    this.N = N; this.ns = nStatic; this.nd = N - nStatic;
    this.spos = b.pos.slice(0, nStatic * 3);
    this.dpos = b.pos.slice(nStatic * 3, N * 3);
    this.dobj = new Uint8Array(this.nd);
    for (let j = 0; j < this.nd; j++) this.dobj[j] = b.info[nStatic + j] & 255;
    this.sDepth = new Float32Array(nStatic);
    this.sKeyRaw = new Uint16Array(nStatic);
    this.sOrder = new Uint32Array(nStatic);
    this.sKeys = new Uint16Array(nStatic);
    this.dPacked = new Uint32Array(this.nd);
    this.order = new Uint32Array(N);
    this.counts = new Uint32Array(16384);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.ib);
    gl.bufferData(gl.ARRAY_BUFFER, this.order.byteLength, gl.DYNAMIC_DRAW);
    this.sortedFor = null;
  }
  // counting sort of the static splats along the view direction (far first)
  sortStatic(fx, fy, fz) {
    const n = this.ns, p = this.spos, d = this.sDepth;
    let mn = Infinity, mx = -Infinity;
    for (let i = 0; i < n; i++) { const v = p[i * 3] * fx + p[i * 3 + 1] * fy + p[i * 3 + 2] * fz; d[i] = v; if (v < mn) mn = v; if (v > mx) mx = v; }
    mn -= 40; mx += 40;
    const sc = 16383 / (mx - mn), cnt = this.counts; cnt.fill(0);
    const kr = this.sKeyRaw;
    for (let i = 0; i < n; i++) { const k = ((mx - d[i]) * sc) | 0; kr[i] = k; cnt[k]++; }
    let s = 0; for (let k = 0; k < 16384; k++) { const c = cnt[k]; cnt[k] = s; s += c; }
    const ord = this.sOrder, keys = this.sKeys;
    for (let i = 0; i < n; i++) { const k = kr[i]; const j = cnt[k]++; ord[j] = i; keys[j] = k; }
    this.dmax = mx; this.dsc = sc;
  }
  setObject(id, m) { this.xf.set(m, id * 12); }
  resize(w, h) {
    const gl = this.gl;
    if (w === this.fw && h === this.fh) return;
    this.fw = w; this.fh = h;
    this.canvas.width = w; this.canvas.height = h;
    for (const t of [this.colTex, this.idTex, this.depTex]) if (t) gl.deleteTexture(t);
    for (const fb of [this.fbC, this.fbI]) if (fb) gl.deleteFramebuffer(fb);
    this.colTex = this.tex(gl.RGBA8, w, h, gl.RGBA, gl.UNSIGNED_BYTE, null);
    this.idTex = this.tex(gl.RGBA8, w, h, gl.RGBA, gl.UNSIGNED_BYTE, null);
    this.depTex = this.tex(gl.DEPTH_COMPONENT24, w, h, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    this.fbC = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbC);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.colTex, 0);
    this.fbI = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbI);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.idTex, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.depTex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  // cam: { view: Float32Array(16) column-major, fwd:[x,y,z], halfW, halfH, near, far, pan:[px,py], ink }
  render(cam) {
    const gl = this.gl, U = this.u;
    const f = cam.fwd;
    const key = f.map((v) => v.toFixed(5)).join();
    if (key !== this.sortedFor) { this.sortStatic(f[0], f[1], f[2]); this.sortedFor = key; }
    // dynamic splats: world positions from object transforms, sort, merge
    const nd = this.nd, dp = this.dpos, ob = this.dobj, xf = this.xf, pk = this.dPacked;
    const mx = this.dmax, sc = this.dsc;
    for (let j = 0; j < nd; j++) {
      const m = ob[j] * 12, x = dp[j * 3], y = dp[j * 3 + 1], z = dp[j * 3 + 2];
      const wx = xf[m] * x + xf[m + 1] * y + xf[m + 2] * z + xf[m + 3];
      const wy = xf[m + 4] * x + xf[m + 5] * y + xf[m + 6] * z + xf[m + 7];
      const wz = xf[m + 8] * x + xf[m + 9] * y + xf[m + 10] * z + xf[m + 11];
      let k = ((mx - (wx * f[0] + wy * f[1] + wz * f[2])) * sc) | 0;
      k = k < 0 ? 0 : k > 16383 ? 16383 : k;
      pk[j] = ((k << 18) | j) >>> 0;
    }
    pk.sort();
    const out = this.order, so = this.sOrder, sk = this.sKeys, ns = this.ns;
    let i = 0, j = 0, o = 0;
    while (i < ns && j < nd) { if (sk[i] <= (pk[j] >>> 18)) out[o++] = so[i++]; else out[o++] = ns + (pk[j++] & 262143); }
    while (i < ns) out[o++] = so[i++];
    while (j < nd) out[o++] = ns + (pk[j++] & 262143);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.ib);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, out);
    gl.bindTexture(gl.TEXTURE_2D, this.xfTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 768, 1, gl.RGBA, gl.FLOAT, xf);

    const w = this.fw, h = this.fh, S = this.sp;
    gl.useProgram(S.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.dataTex); gl.uniform1i(S.u.uData, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.xfTex); gl.uniform1i(S.u.uXf, 1);
    gl.uniformMatrix4fv(S.u.uView, false, cam.view);
    gl.uniform2f(S.u.uHalf, cam.halfW, cam.halfH);
    gl.uniform2f(S.u.uVP, w, h);
    gl.uniform1f(S.u.uNear, cam.near); gl.uniform1f(S.u.uFar, cam.far);
    gl.uniform1f(S.u.uTime, U.time); gl.uniform1f(S.u.uGlow, U.glow); gl.uniform1f(S.u.uDusk, U.dusk);
    gl.uniform1i(S.u.uBeamMask, U.beamMask);
    gl.bindVertexArray(this.vao);
    gl.viewport(0, 0, w, h);
    // 1. colour
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbC);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform1i(S.u.uPass, 0);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.N);
    // 2. ids + depth
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbI);
    gl.clearDepth(1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.depthMask(true);
    gl.uniform1i(S.u.uPass, 1);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.N);
    gl.disable(gl.DEPTH_TEST);
    // 3. post
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const P = this.pp; gl.useProgram(P.p); gl.bindVertexArray(this.pvao);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.colTex); gl.uniform1i(P.u.uCol, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.idTex); gl.uniform1i(P.u.uId, 1);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.depTex); gl.uniform1i(P.u.uDepth, 2);
    gl.uniform2f(P.u.uRes, w, h); gl.uniform2f(P.u.uPan, cam.pan[0], cam.pan[1]);
    gl.uniform1f(P.u.uInk, cam.ink); gl.uniform1f(P.u.uTime, U.time); gl.uniform1f(P.u.uDusk, U.dusk);
    gl.uniform1f(P.u.uRange, cam.far - cam.near); gl.uniform1f(P.u.uGlow, U.glow);
    gl.uniform2f(P.u.uLantern, U.lantern[0], U.lantern[1]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  }
}
