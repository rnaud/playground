// Deferred 2D lighting in WebGL. The game still draws with the 2D canvas API, but into three offscreen canvases:
//  - albedo: the scene as before
//  - normal: the same draws, with every sprite swapped for its Nano Banana normal map (flat for sprites without one,
//    mid-grey (a zero normal) for things that glow: fire, explosions, muzzle flashes, tracers, which then ignore the lighting)
//  - ui: HUD and screens, composited on top unlit
// A fragment shader lights albedo with ambient + a sun + up to 32 point lights (flashes, fire, lamps), N·L per pixel.
import { G, W, H } from './world.js?v=17';

const NORM = new WeakMap(); // colour image/canvas -> { n, f } normal images (f = mirrored: red channel inverted)
export const register = (img, n, f) => NORM.set(img, { n, f: f || n });

// a 2D-context lookalike that draws to albedo and normal canvases at once
export class Dual {
  constructor(a, n) { this.a = a; this.n = n; this.mode = 'skip'; }
  get canvas() { return this.a.canvas; }
  set fillStyle(v) { this.a.fillStyle = v; } get fillStyle() { return this.a.fillStyle; }
  set strokeStyle(v) { this.a.strokeStyle = v; } get strokeStyle() { return this.a.strokeStyle; }
  set globalAlpha(v) { this.a.globalAlpha = v; this.n.globalAlpha = v; } get globalAlpha() { return this.a.globalAlpha; }
  set globalCompositeOperation(v) { this.a.globalCompositeOperation = v; } get globalCompositeOperation() { return this.a.globalCompositeOperation; }
  set imageSmoothingEnabled(v) { this.a.imageSmoothingEnabled = v; this.n.imageSmoothingEnabled = v; }
  set font(v) { this.a.font = v; } set textAlign(v) { this.a.textAlign = v; } set textBaseline(v) { this.a.textBaseline = v; }
  save() { this.a.save(); this.n.save(); } restore() { this.a.restore(); this.n.restore(); }
  translate(x, y) { this.a.translate(x, y); this.n.translate(x, y); }
  scale(x, y) { this.a.scale(x, y); this.n.scale(x, y); }
  rotate(r) { this.a.rotate(r); this.n.rotate(r); }
  setTransform(...v) { this.a.setTransform(...v); this.n.setTransform(...v); }
  beginPath() { this.a.beginPath(); this.n.beginPath(); }
  rect(...v) { this.a.rect(...v); this.n.rect(...v); }
  clip() { this.a.clip(); this.n.clip(); }
  fillText(...v) { this.a.fillText(...v); }
  createLinearGradient(...v) { return this.a.createLinearGradient(...v); }
  fillRect(x, y, w, h) { // plain fills leave the normals alone, unless they glow (mode 'emit') or are solid matter ('flat')
    this.a.fillRect(x, y, w, h);
    if (this.mode === 'skip') return;
    this.n.fillStyle = this.mode === 'emit' ? '#808080' : '#8080ff'; this.n.fillRect(x, y, w, h);
  }
  drawImage(img, ...v) {
    this.a.drawImage(img, ...v);
    const m = NORM.get(img); if (!m) return;
    const t = this.n.getTransform();
    this.n.drawImage(t.a * t.d - t.b * t.c < 0 ? m.f : m.n, ...v);
  }
}

// helpers to make normal images for sheets without a painted one
function canvasOf(img) { const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; return c; }
export function solid(img, colour) {
  const c = canvasOf(img), x = c.getContext('2d'); x.drawImage(img, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = colour; x.fillRect(0, 0, c.width, c.height); return c;
}
export function mirrored(nimg) { // a normal map drawn mirrored must point its red channel the other way
  const c = canvasOf(nimg), x = c.getContext('2d'); x.drawImage(nimg, 0, 0);
  const d = x.getImageData(0, 0, c.width, c.height), p = d.data;
  for (let i = 0; i < p.length; i += 4) p[i] = 255 - p[i];
  x.putImageData(d, 0, 0); return c;
}

// ---------- the WebGL composite
const VS = `attribute vec2 p; varying vec2 v; void main(){ v = vec2(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5); gl_Position = vec4(p, 0.0, 1.0); }`;
const FS = `precision mediump float;
uniform sampler2D uA, uN, uU; uniform vec3 uAmb, uSunDir, uSunCol; uniform vec4 uLp[32]; uniform vec3 uLc[32]; uniform int uCount; uniform float uBands;
varying vec2 v;
void main(){
  vec4 a = texture2D(uA, v); vec3 nn = texture2D(uN, v).rgb * 2.0 - 1.0; vec2 p = v * vec2(${W}.0, ${H}.0);
  vec3 col;
  if (length(nn) < 0.4) col = a.rgb; // glowing things ignore the light
  else {
    vec3 n = normalize(nn);
    vec3 L = uAmb + uSunCol * max(dot(n, uSunDir), 0.0);
    for (int i = 0; i < 32; i++) {
      if (i >= uCount) break;
      vec3 d = vec3(uLp[i].x - p.x, p.y - uLp[i].y, uLp[i].z);
      float k = clamp(1.0 - length(d.xy) / uLp[i].w, 0.0, 1.0);
      L += uLc[i] * (k * k) * (0.25 + 0.75 * max(dot(n, normalize(d)), 0.0));
    }
    if (uBands > 0.0) L = floor(L * uBands + 0.5) / uBands; // stepped light, like hand-painted pixel art shading
    col = a.rgb * L;
  }
  vec4 u = texture2D(uU, v);
  gl_FragColor = vec4(mix(col, u.rgb, u.a), 1.0);
}`;

let gl, prog, tex = [], U = {};
const lp = new Float32Array(32 * 4), lc = new Float32Array(32 * 3);
export function initGL(canvas) {
  gl = canvas.getContext('webgl', { alpha: false, antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: true });
  if (!gl) return false;
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
  prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  for (const n of ['uA', 'uN', 'uU', 'uAmb', 'uSunDir', 'uSunCol', 'uLp', 'uLc', 'uCount', 'uBands']) U[n] = gl.getUniformLocation(prog, n);
  ['uA', 'uN', 'uU'].forEach((n, i) => {
    const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t);
    for (const [k, val] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, val);
    gl.uniform1i(U[n], i); tex.push(t);
  });
  gl.viewport(0, 0, W, H);
  return true;
}

// ---------- the light of each scene
const norm3 = (x, y, z) => { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; };
export const SCENES = {
  unlit: { amb: [1, 1, 1], sun: [0, 0, 0], dir: [0, 0, 1], bands: 0 },
  // Montmartre, early afternoon: a warm sun from the upper left, cool sky fill. Flat surfaces stay at their painted value.
  day: { amb: [0.48, 0.5, 0.6], sun: [0.92, 0.84, 0.68], dir: norm3(-0.55, 0.6, 0.6), bands: 10 },
  // the tunnel: dim and cold, lit by its ceiling lamps, the guns and the fires
  metro: { amb: [0.36, 0.36, 0.46], sun: [0.1, 0.1, 0.14], dir: norm3(0, 0.7, 0.7), bands: 10, lamps: true },
  // the Seine, late on the 25th: low gold sun from the right, the street lamps coming on
  dusk: { amb: [0.42, 0.4, 0.56], sun: [0.95, 0.66, 0.4], dir: norm3(0.75, 0.3, 0.6), bands: 10, streetLamps: true },
};

const lights = [];
const add = (x, y, z, r, c, k) => lights.push({ x, y, z, r, c: [c[0] * k, c[1] * k, c[2] * k], w: k * r });
const WARM = [1, 0.72, 0.38], FIRE = [1, 0.55, 0.22], RED = [1, 0.3, 0.2], LAMP = [1, 0.82, 0.5];
const METRO_LAMPS = [4, 117, 246, 376, 490]; // ceiling lamps painted in each metro_bg tile (symmetric, so mirrored tiles match)

function collect(scene) {
  lights.length = 0;
  const cx = G.cam.x, cy = G.cam.y, sx = x => x - cx, sy = y => y - cy;
  const flick = (s, a = 0.12) => 1 + a * Math.sin(G.frame * 0.9 + s * 7.1) + a * 0.6 * Math.sin(G.frame * 2.3 + s * 3.3);
  if (scene.lamps) { // metro ceiling lamps, on the parallax of the wall they hang from
    const m = G.mission, img = m && m.mid[0] && G.IMG?.[m.mid[0][0]];
    if (img) {
      const ox = cx * m.midPar, w = img.width, y = H - 70 + 8 - img.height + 50;
      for (let k = Math.floor(ox / w) - 1; k * w < ox + W + w; k++) for (const lx of METRO_LAMPS) {
        const x = k * w - ox + lx; if (x < -150 || x > W + 150) continue;
        add(x, y - cy, 60, 235, LAMP, 1.1 * flick(x * 0.01, 0.03));
      }
    }
  }
  if (scene.streetLamps) for (const p of G.props) if (p.n === 'lamp') { const x = sx(p.x), y = sy(p.top + 14); if (x > -120 && x < W + 120) add(x, y, 40, 140, LAMP, 1.3 * flick(p.x, 0.04)); }
  if (scene.lamps) {
    for (const p of G.players) if (!p.out) add(sx(p.x) - 10, sy(p.y - 27), 26, 84, [.48,.65,.92], .54);
    for (const tr of G.stage?.trains || []) if (tr.age >= 45) add(sx(tr.x + 100), 168, 24, 160, LAMP, 1.5);
    const b = G.boss;
    if (b?.st === 'rush' && b.ct < 78) add(sx(b.x - 38), 126, 35, 180, LAMP, 1.6);
  }
  if(G.boss?.k==='walker' && !G.boss.dying){
    const b=G.boss;
    add(sx(b.x-85),sy(b.y-73),24,65,RED,b.st==='rest' ? .55:1.4*flick(1));
    if(b.phase===2)add(sx(b.x),sy(b.y-71),24,99,FIRE,1.6*flick(2));
  }
  if(G.mi===5) for (const p of G.props) if(p.n==='lamp')
    add(sx(p.x),sy(p.top+18),42,145,WARM,1.4*flick(p.x));
  for (const p of G.parts) {
    if (p.t < 0) continue;
    if (p.k === 'muzzle') add(sx(p.x), sy(p.y), 24, p.big ? 110 : 80, WARM, 1.5 * (1 - p.t / (p.life + 1)));
    else if (p.k === 'boom') add(sx(p.x), sy(p.base==null?p.y-p.t*.42:p.base-24*p.big), 46, 170 * Math.min(1.6, p.big), FIRE, 2.4 * Math.max(0, 1 - p.t / 24));
    else if (p.k === 'impact') add(sx(p.x), sy(p.y), 14, 34, WARM, 0.8);
  }
  for (const e of G.ents) {
    if (e.k === 'fire') { const a = e.t > e.life - 30 ? (e.life - e.t) / 30 : Math.min(1, e.t / 6); add(sx(e.x), sy(e.y - 16), 30, 130, FIRE, 1.5 * a * flick(e.x)); }
    else if (e.k === 'rocket') add(sx(e.x), sy(e.y), 18, 60, WARM, 1.0);
    else if (e.k === 'molotov') add(sx(e.x), sy(e.y - 8), 14, 40, FIRE, 0.7 * flick(e.t));
    else if (e.k === 'grenade' && e.fuse > 0) add(sx(e.x), sy(e.y - 8), 10, 30, FIRE, 0.7);
  }
  for (const b of G.bullets) {
    if (b.mine) add(sx(b.x), sy(b.y), 10, b.heavy ? 40 : 26, WARM, b.heavy ? 0.7 : 0.45);
    else if (!b.shell) add(sx(b.x), sy(b.y), 10, 36, RED, 0.7);
  }
  if (lights.length > 32) { lights.sort((a, b) => b.w - a.w); lights.length = 32; }
}

// upload the three canvases and light them
export function present(albedo, normal, ui, sceneName) {
  const scene = SCENES[sceneName] || SCENES.day;
  if (sceneName !== 'unlit') collect(scene); else lights.length = 0;
  [albedo, normal, ui].forEach((c, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, tex[i]); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); });
  gl.uniform3fv(U.uAmb, scene.amb); gl.uniform3fv(U.uSunCol, scene.sun); gl.uniform3fv(U.uSunDir, scene.dir); gl.uniform1f(U.uBands, scene.bands);
  lights.forEach((l, i) => { lp.set([l.x, l.y, l.z, l.r], i * 4); lc.set(l.c, i * 3); });
  gl.uniform4fv(U.uLp, lp); gl.uniform3fv(U.uLc, lc); gl.uniform1i(U.uCount, lights.length);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
}
export const lightCount = () => lights.length;
