// engine/gl.js — WebGL2 helpers: context, programs, textures, render targets,
// fullscreen triangle and an instanced quad batcher. No libraries.

export function createContext(canvas) {
  const gl = canvas.getContext('webgl2', {
    antialias: false, alpha: false, depth: false, stencil: false,
    premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'high-performance',
  });
  if (!gl) throw new Error('WebGL2 not available');
  const cbf = gl.getExtension('EXT_color_buffer_float');
  gl.getExtension('EXT_color_buffer_half_float');
  gl.getExtension('OES_texture_float_linear');
  gl.hdr = !!cbf;
  gl.stats = { drawCalls: 0, quads: 0 };
  // Patch drawArrays* to count draw calls for the perf overlay.
  const da = gl.drawArrays.bind(gl), dai = gl.drawArraysInstanced.bind(gl);
  gl.drawArrays = (...a) => { gl.stats.drawCalls++; da(...a); };
  gl.drawArraysInstanced = (...a) => { gl.stats.drawCalls++; gl.stats.quads += a[3]; dai(...a); };
  return gl;
}

function numbered(src) {
  return src.split('\n').map((l, i) => String(i + 1).padStart(4) + ': ' + l).join('\n');
}

function compileShader(gl, type, src, name) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    // Show the offending lines around each error.
    const lines = src.split('\n');
    let ctx = '';
    for (const m of log.matchAll(/ERROR: \d+:(\d+)/g)) {
      const ln = +m[1];
      for (let i = Math.max(1, ln - 2); i <= Math.min(lines.length, ln + 2); i++)
        ctx += (i === ln ? '>>' : '  ') + String(i).padStart(4) + ': ' + lines[i - 1] + '\n';
    }
    console.error(`[${name}] ${type === gl.VERTEX_SHADER ? 'VS' : 'FS'} compile failed:\n${log}\n${ctx || numbered(src)}`);
    throw new Error(`Shader compile failed: ${name}: ${log.split('\n')[0]}`);
  }
  return sh;
}

// Program with auto-discovered uniform setters: prog.set({uFoo: 1, uBar: [1,2]}),
// prog.tex('uTex', texture, unit).
export class Program {
  constructor(gl, vs, fs, name = 'program') {
    this.gl = gl; this.name = name;
    const p = gl.createProgram();
    gl.attachShader(p, compileShader(gl, gl.VERTEX_SHADER, vs, name));
    gl.attachShader(p, compileShader(gl, gl.FRAGMENT_SHADER, fs, name));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(p);
      console.error(`[${name}] link failed: ${log}`);
      throw new Error(`Program link failed: ${name}: ${log}`);
    }
    this.prog = p;
    this.u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(p, i);
      const nm = info.name.replace(/\[0\]$/, '');
      this.u[nm] = { loc: gl.getUniformLocation(p, info.name), type: info.type, size: info.size };
    }
  }
  use() { this.gl.useProgram(this.prog); return this; }
  set(obj) {
    const gl = this.gl;
    for (const k in obj) {
      const u = this.u[k]; if (!u) continue;
      const v = obj[k];
      switch (u.type) {
        case gl.FLOAT: u.size > 1 ? gl.uniform1fv(u.loc, v) : gl.uniform1f(u.loc, v); break;
        case gl.FLOAT_VEC2: gl.uniform2fv(u.loc, v); break;
        case gl.FLOAT_VEC3: gl.uniform3fv(u.loc, v); break;
        case gl.FLOAT_VEC4: gl.uniform4fv(u.loc, v); break;
        case gl.INT: case gl.BOOL: case gl.SAMPLER_2D: gl.uniform1i(u.loc, v); break;
        case gl.FLOAT_MAT3: gl.uniformMatrix3fv(u.loc, false, v); break;
        default: gl.uniform1f(u.loc, v);
      }
    }
    return this;
  }
  tex(name, texture, unit) {
    const gl = this.gl, u = this.u[name];
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    if (u) gl.uniform1i(u.loc, unit);
    return this;
  }
  block(name, binding) {
    const gl = this.gl, idx = gl.getUniformBlockIndex(this.prog, name);
    if (idx !== gl.INVALID_INDEX) gl.uniformBlockBinding(this.prog, idx, binding);
    return this;
  }
}

export function createTexture(gl, w, h, opt = {}) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  const internal = opt.internal ?? gl.RGBA8, format = opt.format ?? gl.RGBA, type = opt.type ?? gl.UNSIGNED_BYTE;
  gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, opt.data ?? null);
  const f = opt.filter ?? gl.NEAREST;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
  const wr = opt.wrap ?? gl.CLAMP_TO_EDGE;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wr);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wr);
  t.w = w; t.h = h;
  return t;
}

// Render target with N colour attachments (MRT). specs: [{internal, format, type, filter}]
export function createTarget(gl, w, h, specs) {
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  const textures = specs.map((s, i) => {
    const t = createTexture(gl, w, h, s);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0);
    return t;
  });
  const bufs = specs.map((_, i) => gl.COLOR_ATTACHMENT0 + i);
  gl.drawBuffers(bufs);
  const st = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  if (st !== gl.FRAMEBUFFER_COMPLETE) throw new Error('Framebuffer incomplete: 0x' + st.toString(16));
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return {
    fbo, textures, tex: textures[0], w, h,
    bind() { gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, w, h); },
  };
}

export const HDR = (gl, filter) => gl.hdr
  ? { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, filter: filter ?? gl.NEAREST }
  : { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE, filter: filter ?? gl.NEAREST };
export const LDR = (gl, filter) => ({ internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE, filter: filter ?? gl.NEAREST });

// Fullscreen triangle generated from gl_VertexID (no buffers).
export const FS_VS = `#version 300 es
out vec2 vUv;
void main(){
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

let emptyVao = null;
// After a context restore every cached GL object is invalid.
export function resetGLCache() { emptyVao = null; }
export function drawFullscreen(gl) {
  if (!emptyVao) emptyVao = gl.createVertexArray();
  gl.bindVertexArray(emptyVao);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

// Common GLSL snippets (noise, bayer) shared by shaders.
export const GLSL_COMMON = `
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec2 hash22(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); p3 += dot(p3, p3.yzx+33.33); return fract((p3.xx+p3.yz)*p3.zy); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.0-2.0*f);
  return mix(mix(hash12(i), hash12(i+vec2(1,0)), u.x), mix(hash12(i+vec2(0,1)), hash12(i+vec2(1,1)), u.x), u.y); }
float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i=0;i<4;i++){ s += a*vnoise(p); p = p*2.03 + 17.1; a *= 0.5; } return s / 0.9375; }
float worley(vec2 p){ vec2 i = floor(p), f = fract(p); float d = 8.0;
  for (int y=-1;y<=1;y++) for (int x=-1;x<=1;x++){ vec2 g = vec2(x,y); vec2 o = hash22(i+g); d = min(d, length(g+o-f)); } return d; }
float bayer4(vec2 fc){ ivec2 p = ivec2(mod(fc, 4.0));
  int m[16] = int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5); return (float(m[p.y*4+p.x]) + 0.5) / 16.0; }
// Quantise to n levels with ordered dither only in a narrow transition band (clean clusters).
float qband(float v, float n, float b, vec2 fc){ float f = v * n, i = floor(f), k = clamp((f - i - 0.5 + b) / (2.0 * b), 0.0, 1.0); return (i + step(bayer4(fc), k)) / n; }
vec3 qband3(vec3 v, float n, float b, vec2 fc){ return vec3(qband(v.r, n, b, fc), qband(v.g, n, b, fc), qband(v.b, n, b, fc)); }
// Same, but the dithered transition is also limited to ~w px on screen (fwidth): slow gradients (sky, bloom halos, god
// rays) get flat steps with a 1-2 px dithered seam instead of wide checkerboard zones. Call in uniform control flow.
float qbandp(float v, float n, float b, float w, vec2 fc){ float f = v * n; float bb = clamp(fwidth(f) * w, 1e-3, b);
  float i = floor(f), k = clamp((f - i - 0.5 + bb) / (2.0 * bb), 0.0, 1.0); return (i + step(bayer4(fc), k)) / n; }
vec3 qbandp3(vec3 v, float n, float b, float w, vec2 fc){ return vec3(qbandp(v.r, n, b, w, fc), qbandp(v.g, n, b, w, fc), qbandp(v.b, n, b, w, fc)); }
// Posterise the intensity of an additive term (bloom, god rays) keeping its hue (per-channel steps would fringe).
vec3 qbandv(vec3 v, float n, float b, float w, vec2 fc){ float m = max(v.r, max(v.g, v.b)); float q = qbandp(m, n, b, w, fc); return m > 1e-5 ? v * (q / m) : vec3(0.0); }
float lum(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
`;

// ---------------------------------------------------------------------------
// Instanced quad batcher. Each instance: rect(x,y,w,h) in target pixels,
// uv(u0,v0,u1,v1) in texels, color(rgba multiply), params(emissive, fog, flags, occ).
// flags bits: 1 flipX, 2 flipY, 4 solid (ignore texture albedo), 8 emissive-solid (emit tint colour)
export const FLIP_X = 1, FLIP_Y = 2, SOLID = 4, EMIT_SOLID = 8;
const FLOATS = 16;

export const QUAD_VS = `#version 300 es
layout(location=0) in vec4 aRect;
layout(location=1) in vec4 aUv;
layout(location=2) in vec4 aColor;
layout(location=3) in vec4 aParam;
uniform vec2 uTarget;      // target size in pixels
uniform vec2 uTexSize;
out vec2 vUv; out vec4 vColor; flat out vec4 vParam; out vec2 vLocal;
void main(){
  vec2 c = vec2(gl_VertexID & 1, (gl_VertexID >> 1) & 1);
  vec2 p = aRect.xy + c * aRect.zw;
  int fl = int(aParam.z + 0.5);
  vec2 t = c;
  if ((fl & 1) != 0) t.x = 1.0 - t.x;
  if ((fl & 2) != 0) t.y = 1.0 - t.y;
  vUv = mix(aUv.xy, aUv.zw, t) / uTexSize;
  vLocal = c * aRect.zw;
  vColor = aColor; vParam = aParam;
  vec2 ndc = p / uTarget * 2.0 - 1.0;
  gl_Position = vec4(ndc.x, -ndc.y, 0.0, 1.0);
}`;

export class QuadBatch {
  constructor(gl, max = 16384) {
    this.gl = gl; this.max = max;
    this.data = new Float32Array(max * FLOATS);
    this.n = 0; this.set = null; this.prog = null;
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    this.vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 4; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, FLOATS * 4, i * 16);
      gl.vertexAttribDivisor(i, 1);
    }
    gl.bindVertexArray(null);
  }
  // Start a batch with a program (must declare uTarget/uTexSize, samplers uAlbedo/uNormal/uEmissive).
  begin(prog, targetW, targetH, uniforms) {
    this.prog = prog; this.tw = targetW; this.th = targetH; this.set = null; this.n = 0;
    prog.use().set({ uTarget: [targetW, targetH], ...(uniforms || {}) });
  }
  bindSet(set) {
    if (this.set === set) return;
    this.flush();
    this.set = set;
    const p = this.prog;
    p.tex('uAlbedo', set.albedo, 0);
    if (p.u.uNormal) p.tex('uNormal', set.nrm, 1);
    if (p.u.uEmissive) p.tex('uEmissive', set.emi, 2);
    p.set({ uTexSize: [set.w, set.h] });
  }
  push(set, x, y, w, h, u0, v0, u1, v1, r, g, b, a, emis, fog, flags, occ) {
    if (set !== this.set) this.bindSet(set);
    if (this.n >= this.max) this.flush();
    const d = this.data, o = this.n * FLOATS;
    d[o] = x; d[o + 1] = y; d[o + 2] = w; d[o + 3] = h;
    d[o + 4] = u0; d[o + 5] = v0; d[o + 6] = u1; d[o + 7] = v1;
    d[o + 8] = r; d[o + 9] = g; d[o + 10] = b; d[o + 11] = a;
    d[o + 12] = emis; d[o + 13] = fog; d[o + 14] = flags; d[o + 15] = occ;
    this.n++;
  }
  flush() {
    if (!this.n) return;
    const gl = this.gl;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, this.n * FLOATS);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.n);
    gl.bindVertexArray(null);
    this.n = 0;
  }
  end() { this.flush(); this.set = null; }
}

// A 1x1 white texture set for solid-colour quads.
export function whiteSet(gl) {
  const mk = (d) => createTexture(gl, 1, 1, { data: new Uint8Array(d) });
  return { albedo: mk([255, 255, 255, 255]), nrm: mk([128, 128, 0, 255]), emi: mk([0, 0, 0, 255]), w: 1, h: 1 };
}
