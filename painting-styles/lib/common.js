import * as THREE from 'three';

/* ==========================================================================
   Deterministic PRNG & Procedural 2D Value Noise
   ========================================================================== */

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function tileableValueNoise(size, grid, rand) {
  const vals = new Float32Array(grid * grid);
  for (let i = 0; i < vals.length; i++) vals[i] = rand();
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const gy = (y / size) * grid;
    const y0 = Math.floor(gy) % grid;
    const y1 = (y0 + 1) % grid;
    const fy = gy - Math.floor(gy);
    const sy = fy * fy * (3 - 2 * fy);
    for (let x = 0; x < size; x++) {
      const gx = (x / size) * grid;
      const x0 = Math.floor(gx) % grid;
      const x1 = (x0 + 1) % grid;
      const fx = gx - Math.floor(gx);
      const sx = fx * fx * (3 - 2 * fx);
      const v00 = vals[y0 * grid + x0];
      const v10 = vals[y0 * grid + x1];
      const v01 = vals[y1 * grid + x0];
      const v11 = vals[y1 * grid + x1];
      const vx0 = v00 + (v10 - v00) * sx;
      const vx1 = v01 + (v11 - v01) * sx;
      out[y * size + x] = vx0 + (vx1 - vx0) * sy;
    }
  }
  return out;
}

export function makeFbmTexture(size = 256, seed = 42) {
  const rand = mulberry32(seed);
  const oct1 = tileableValueNoise(size, 8, rand);
  const oct2 = tileableValueNoise(size, 16, rand);
  const oct3 = tileableValueNoise(size, 32, rand);
  const oct4 = tileableValueNoise(size, 64, rand);
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const fbm = oct1[i] * 0.5 + oct2[i] * 0.25 + oct3[i] * 0.15 + oct4[i] * 0.1;
    const hi = oct4[i];
    const lo = oct1[i];
    const fine = rand();
    data[i * 4 + 0] = Math.round(fbm * 255);
    data[i * 4 + 1] = Math.round(hi * 255);
    data[i * 4 + 2] = Math.round(lo * 255);
    data[i * 4 + 3] = Math.round(fine * 255);
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates an oil/lacquer craquelure texture (R = crack line intensity, G = cell id, B = fine grain)
 */
export function makeCraquelureTexture(size = 512, cells = 28, seed = 101) {
  const rand = mulberry32(seed);
  const pts = [];
  for (let i = 0; i < cells; i++) {
    pts.push([rand(), rand()]);
  }
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;

  // Fine distortion field
  const warpX = tileableValueNoise(size, 16, rand);
  const warpY = tileableValueNoise(size, 16, rand);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      const u = (x / size + (warpX[idx] - 0.5) * 0.045 + 1) % 1;
      const v = (y / size + (warpY[idx] - 0.5) * 0.045 + 1) % 1;
      let d1 = 99;
      let d2 = 99;
      let best = 0;
      for (let i = 0; i < pts.length; i++) {
        let dx = Math.abs(u - pts[i][0]);
        let dy = Math.abs(v - pts[i][1]);
        if (dx > 0.5) dx = 1 - dx;
        if (dy > 0.5) dy = 1 - dy;
        const dist = Math.hypot(dx, dy);
        if (dist < d1) {
          d2 = d1;
          d1 = dist;
          best = i;
        } else if (dist < d2) {
          d2 = dist;
        }
      }
      const edge = d2 - d1;
      const crack = edge < 0.0065 ? 1 - edge / 0.0065 : 0;
      const subCrack = Math.abs(Math.sin((u * 14 + warpX[idx] * 2.2) * Math.PI)) < 0.025 ? 0.45 : 0;
      const val = Math.min(1, crack * 0.95 + subCrack * 0.35);
      d[idx * 4 + 0] = Math.round(val * 255);
      d[idx * 4 + 1] = Math.round(((best / cells) * 0.7 + 0.15) * 255);
      d[idx * 4 + 2] = Math.round(rand() * 255);
      d[idx * 4 + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates heavy troweled plaster/gesso texture with palette-knife sweeps & organic pitting
 */
export function makeGessoReliefTexture(size = 512, seed = 77) {
  const rand = mulberry32(seed);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  // Broad trowel arcs
  for (let i = 0; i < 420; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 18 + rand() * 85;
    const a0 = rand() * Math.PI * 2;
    const a1 = a0 + 0.4 + rand() * 1.4;
    const shade = Math.round(105 + rand() * 65);
    ctx.strokeStyle = `rgba(${shade},${shade},${shade},${0.16 + rand() * 0.28})`;
    ctx.lineWidth = 2 + rand() * 14;
    ctx.lineCap = 'round';
    for (let ox = -size; ox <= size; ox += size) {
      for (let oy = -size; oy <= size; oy += size) {
        if (x + ox < -r || x + ox > size + r || y + oy < -r || y + oy > size + r) continue;
        ctx.beginPath();
        ctx.arc(x + ox, y + oy, r, a0, a1);
        ctx.stroke();
      }
    }
  }

  // Sharp knife ridges & gritty plaster sand
  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  for (let i = 0; i < size * size; i++) {
    const grit = (rand() - 0.5) * 34;
    const v = Math.max(0, Math.min(255, d[i * 4] + grit));
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v;
    d[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates crinkled hammered gold-leaf foil texture (R = crinkle height, G = leaf seam, B = sparkle)
 */
export function makeGoldLeafTexture(size = 512, seed = 202) {
  const rand = mulberry32(seed);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#909090';
  ctx.fillRect(0, 0, size, size);

  // Square gold-leaf grid seams (traditional sơn mài leaf squares)
  const step = size / 4;
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 4; i++) {
    const p = i * step;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }

  // Crinkled brushed streaks
  for (let i = 0; i < 650; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 8 + rand() * 38;
    const ang = rand() * Math.PI * 2;
    const v = Math.round(60 + rand() * 190);
    ctx.strokeStyle = `rgba(${v},${v},${v},${0.15 + rand() * 0.25})`;
    ctx.lineWidth = 1 + rand() * 4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/* ==========================================================================
   Shared GLSL Utilities
   ========================================================================== */

export const GLSL_NOISE = /* glsl */ `
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    v += a * vnoise(p);
    p = rot * p * 2.02 + vec2(17.1, 31.7);
    a *= 0.5;
  }
  return v;
}

float linearizeDepth(float d, float nearZ, float farZ) {
  float z = d * 2.0 - 1.0;
  return (2.0 * nearZ * farZ) / (farZ + nearZ - z * (farZ - nearZ));
}
`;

/* ==========================================================================
   Full-Screen Painterly Post-Processing Pipeline
   ========================================================================== */

export class PainterlyPipeline {
  constructor(renderer, scene, camera, fragmentShader, extraUniforms = {}) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;

    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    this.target = new THREE.WebGLRenderTarget(Math.max(2, size.x), Math.max(2, size.y), {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      samples: 4,
    });
    this.target.depthTexture = new THREE.DepthTexture(Math.max(2, size.x), Math.max(2, size.y));
    this.target.depthTexture.type = THREE.UnsignedIntType;

    this.uniforms = {
      uColorTex: { value: this.target.texture },
      uDepthTex: { value: this.target.depthTexture },
      uResolution: { value: new THREE.Vector2(size.x, size.y) },
      uTime: { value: 0 },
      uNear: { value: camera.near },
      uFar: { value: camera.far },
      ...extraUniforms,
    };

    this.postScene = new THREE.Scene();
    this.postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const quad = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = vec4(position.xy, 0.0, 1.0);
          }
        `,
        fragmentShader,
        depthTest: false,
        depthWrite: false,
      })
    );
    this.postScene.add(quad);
    this.quad = quad;
  }

  resize(width, height, dpr) {
    const w = Math.max(2, Math.floor(width * dpr));
    const h = Math.max(2, Math.floor(height * dpr));
    this.target.setSize(w, h);
    this.uniforms.uResolution.value.set(w, h);
  }

  render(time) {
    this.uniforms.uTime.value = time;
    this.uniforms.uNear.value = this.camera.near;
    this.uniforms.uFar.value = this.camera.far;

    this.renderer.setRenderTarget(this.target);
    this.renderer.render(this.scene, this.camera);
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.postScene, this.postCamera);
  }

  dispose() {
    this.target.dispose();
    this.quad.geometry.dispose();
    this.quad.material.dispose();
  }
}

/* ==========================================================================
   Unified Playable Input & Gentle Procedural Audio
   ========================================================================== */

export class InputState {
  constructor(domElement) {
    this.dom = domElement;
    this.keys = new Set();
    this.pointer = new THREE.Vector2(0, 0);
    this.dragging = false;
    this.dragDelta = new THREE.Vector2(0, 0);
    this._last = new THREE.Vector2(0, 0);
    this._downPos = new THREE.Vector2(0, 0);
    this.onAction = null;
    this.onClick = null;

    this._onKeyDown = (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      const k = e.code;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(k)) {
        e.preventDefault();
      }
      const fresh = !this.keys.has(k);
      this.keys.add(k);
      if (fresh && k === 'Space' && this.onAction) this.onAction();
    };
    this._onKeyUp = (e) => this.keys.delete(e.code);

    this._onPointerDown = (e) => {
      this.dragging = true;
      this._last.set(e.clientX, e.clientY);
      this._downPos.set(e.clientX, e.clientY);
      this._updatePointer(e);
    };
    this._onPointerMove = (e) => {
      this._updatePointer(e);
      if (this.dragging) {
        this.dragDelta.x += e.clientX - this._last.x;
        this.dragDelta.y += e.clientY - this._last.y;
        this._last.set(e.clientX, e.clientY);
      }
    };
    this._onPointerUp = (e) => {
      this._updatePointer(e);
      if (this.dragging) {
        const moved = Math.hypot(e.clientX - this._downPos.x, e.clientY - this._downPos.y);
        if (moved < 6 && this.onClick) {
          this.onClick(this.pointer.clone(), e);
        }
      }
      this.dragging = false;
    };

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    domElement.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('pointermove', this._onPointerMove);
    window.addEventListener('pointerup', this._onPointerUp);
  }

  _updatePointer(e) {
    const r = this.dom.getBoundingClientRect();
    this.pointer.x = ((e.clientX - r.left) / r.width) * 2 - 1;
    this.pointer.y = -((e.clientY - r.top) / r.height) * 2 + 1;
  }

  axis() {
    let x = 0;
    let y = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) y += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) y -= 1;
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    return { x, y };
  }

  consumeDrag() {
    const dx = this.dragDelta.x;
    const dy = this.dragDelta.y;
    this.dragDelta.set(0, 0);
    return { dx, dy };
  }

  dispose() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    this.dom.removeEventListener('pointerdown', this._onPointerDown);
    window.removeEventListener('pointermove', this._onPointerMove);
    window.removeEventListener('pointerup', this._onPointerUp);
  }
}

export class GentleAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  _ensure() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  chime(freq = 523.25, duration = 0.45, type = 'sine', gainVal = 0.08) {
    const ctx = this._ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.008, now + duration);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gainVal, now + 0.018);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  chord(freqs, duration = 0.7, type = 'triangle', gainVal = 0.05) {
    freqs.forEach((f, idx) => {
      setTimeout(() => this.chime(f, duration, type, gainVal), idx * 45);
    });
  }
}

/* ==========================================================================
   True-3D Hand-Inked Outline & Curve Helpers
   ========================================================================== */

/**
 * Inverted-hull BackSide 3D ink outline shader with subtle hand-drawn width wobble
 * and optional stepped-FPS animation boil.
 */
export function makeInkOutlineMat({
  color = '#241a15',
  thickness = 0.045,
  wobble = 0.16,
  boilFps = 0,
  timeUniform = { value: 0 },
} = {}) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uThick: { value: thickness },
      uWobble: { value: wobble },
      uBoilFps: { value: boilFps },
      uTime: timeUniform,
    },
    vertexShader: /* glsl */ `
      uniform float uThick;
      uniform float uWobble;
      uniform float uBoilFps;
      uniform float uTime;
      void main() {
        float t = uBoilFps > 0.5 ? floor(uTime * uBoilFps) / uBoilFps : 0.0;
        float n = sin(position.x * 13.7 + position.y * 19.3 + position.z * 11.1 + t * 9.3);
        float w = uThick * (1.0 + n * uWobble);
        vec3 pos = position + normalize(normal) * w;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      void main() {
        gl_FragColor = vec4(uColor, 1.0);
      }
    `,
  });
}

/**
 * Adds a 3D mesh along with its paired BackSide inverted-hull 3D ink outline.
 */
export function addOutlinedMesh(parent, geometry, material, outlineMat) {
  const group = new THREE.Group();
  const main = new THREE.Mesh(geometry, material);
  group.add(main);
  if (outlineMat) {
    const hull = new THREE.Mesh(geometry, outlineMat);
    group.add(hull);
  }
  parent.add(group);
  return group;
}

/**
 * Builds a true 3D ink line mesh using CatmullRomCurve3 + TubeGeometry.
 */
export function makeTubeLine3D(points, radius = 0.025, color = '#241a15', tubularSegs = 28) {
  const vecs = points.map((p) => (p instanceof THREE.Vector3 ? p : new THREE.Vector3(p[0], p[1], p[2] ?? 0)));
  const curve = new THREE.CatmullRomCurve3(vecs);
  const geo = new THREE.TubeGeometry(curve, tubularSegs, radius, 7, false);
  const mat = new THREE.MeshBasicMaterial({ color });
  return new THREE.Mesh(geo, mat);
}

/**
 * Exact perspective camera distance to frame a 3D diorama of (sceneWidth x sceneHeight)
 * cleanly inside any viewport aspect without distortion.
 */
export function fitHeroCamZ(sceneHeight, sceneAspect, viewportAspect, fovDeg = 38, padding = 1.0) {
  const sceneWidth = sceneHeight * sceneAspect;
  const tanHalf = Math.tan(THREE.MathUtils.degToRad(fovDeg * 0.5));
  const zH = (sceneHeight * 0.5 * padding) / tanHalf;
  const zW = (sceneWidth * 0.5 * padding) / (tanHalf * Math.max(0.25, viewportAspect));
  return Math.max(zH, zW);
}
