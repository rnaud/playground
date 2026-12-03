// Thornmeadow reference scenes: each of the eight art-direction references in ../references/ rebuilt as a
// small diorama from the game's own pieces (leaf-fleck canopies, tiered pines, boulders, grass tufts, the hero
// and Biscuit), framed by the same camera so the reference can be laid over it and compared pixel for pixel.
//
// Everything is placed in reference-image pixels (1456 x 816). The camera is orthographic, so the ground
// maps onto the screen by a plain affine transform: the ground is painted as a pixel image at the render's own
// resolution, texel for pixel, and t.G(x, y, h) finds the world point at height h that lands on image pixel x, y.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  LOOK, U, leafGeometry, leafMaterial, pineGeometry, trunkGeometry, rockGeometry, tuftGeometry, patch, halo, hash2, vnoise, fbm, rng,
} from '../world.js?v=20261203i';
import { makeHero, makeDog, makeHermit, makeCampfire } from '../actors.js?v=20261203i';
import { SCENES, ORDER } from './defs.js?v=20261203i';

export const IW = 1456, IH = 816;
const Q = new URLSearchParams(location.search);
const NAME = SCENES[Q.get('look')] ? Q.get('look') : ORDER[0];
const D = SCENES[NAME];
const PX = D.px || 4, W = Math.round(IW / PX), H = Math.round(IH / PX);

// ---------- renderer: draw at W x H, blow up to hard pixels ----------
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
renderer.setPixelRatio(1);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene();
scene.background = new THREE.Color(rgb(D.bg || [0, 0, 0]));
const rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter });
const grade = { sat: 1, contrast: 1, gain: [1, 1, 1], ...(D.grade || {}) };
const post = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
  uniforms: { tDiffuse: { value: rt.texture }, uSat: { value: grade.sat }, uCon: { value: grade.contrast }, uGain: { value: new THREE.Vector3(...grade.gain) } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform float uSat, uCon; uniform vec3 uGain; varying vec2 vUv;
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      c = mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      c = (mix(vec3(l), c, uSat) - 0.5) * uCon + 0.5;
      gl_FragColor = vec4(c * uGain, 1.0);
    }`,
  depthTest: false, depthWrite: false,
}));
const postScene = new THREE.Scene(); postScene.add(post);
const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

// ---------- camera: the game's angle (looking down 53 degrees), orthographic ----------
const VIEW = D.view;                                   // world units from top to bottom of the frame
const K = VIEW / IH;                                   // world units per reference pixel (on the view plane)
// elev: how steeply the camera looks down (the game uses 53 degrees); some references are drawn from lower
const EL = THREE.MathUtils.degToRad(D.elev || 53.13);
const FWD = new THREE.Vector3(0, -Math.sin(EL), -Math.cos(EL)), RIGHT = new THREE.Vector3(1, 0, 0), UPV = new THREE.Vector3(0, Math.cos(EL), -Math.sin(EL));
const VK = Math.cos(EL);                               // a vertical world unit shows this long on screen
const camera = new THREE.OrthographicCamera(-VIEW / 2 * IW / IH, VIEW / 2 * IW / IH, VIEW / 2, -VIEW / 2, 1, 200);
camera.position.copy(FWD).multiplyScalar(-60); camera.up.copy(UPV); camera.lookAt(0, 0, 0); camera.updateProjectionMatrix();
// world point at height h that shows on reference pixel (x, y)
function G(x, y, h = 0) {
  const o = camera.position.clone().addScaledVector(RIGHT, (x / IW - 0.5) * VIEW * IW / IH).addScaledVector(UPV, (0.5 - y / IH) * VIEW);
  return o.addScaledVector(FWD, (o.y - h) / -FWD.y);
}

// ---------- lights ----------
const L = { hemi: [[200, 220, 255], [90, 100, 90], 2.0], sun: [[255, 240, 220], 1.4], shadow: 0.45, shadowColor: [0, 10, 30], ...(D.light || {}) };
scene.add(new THREE.HemisphereLight(rgb(L.hemi[0]), rgb(L.hemi[1]), L.hemi[2]));
const SUN = new THREE.Vector3(...(L.sunDir || [1, 1.25, -0.35])).normalize();
const sun = new THREE.DirectionalLight(rgb(L.sun[0]), L.sun[1]);
sun.position.copy(SUN).multiplyScalar(50); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -VIEW * 1.3, right: VIEW * 1.3, top: VIEW * 1.3, bottom: -VIEW * 1.3, near: 1, far: 120 });
sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02;
scene.add(sun, sun.target);
U.uClouds.value = 0; U.uPlayer.value.set(1e5, 0, 1e5);   // no cloud shadows, no see-through canopy

// ---------- colours and noise ----------
function rgb(c) { return typeof c === 'number' ? new THREE.Color(c) : new THREE.Color().setRGB(c[0] / 255, c[1] / 255, c[2] / 255, THREE.SRGBColorSpace); }
const ramp5 = ([a, b, c]) => [a.map((v) => v * 0.7), a.map((v, i) => (v + b[i]) / 2), b, b.map((v, i) => (v + c[i]) / 2), c];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// ---------- the ground painter: a W x H pixel image, drawn with shapes in reference pixels ----------
// A shape is a signed distance (in reference pixels, negative inside).
const img = new Uint8ClampedArray(W * H * 4);
const shapes = {
  E: (cx, cy, rx, ry = rx) => (x, y) => (Math.hypot((x - cx) / rx, (y - cy) / ry) - 1) * Math.min(rx, ry),
  P: (pts) => (x, y) => {
    let d = Infinity, inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [ax, ay] = pts[j], [bx, by] = pts[i];
      if ((by > y) !== (ay > y) && x < (ax - bx) * (y - by) / (ay - by) + bx) inside = !inside;
      const dx = bx - ax, dy = by - ay, t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
      d = Math.min(d, Math.hypot(x - ax - dx * t, y - ay - dy * t));
    }
    return inside ? -d : d;
  },
  // a stroke along a polyline; w is the half width (a number or one per point)
  S: (pts, w) => (x, y) => {
    let d = Infinity;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[i + 1], dx = bx - ax, dy = by - ay, t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
      const ww = Array.isArray(w) ? w[i] + (w[i + 1] - w[i]) * t : w;
      d = Math.min(d, Math.hypot(x - ax - dx * t, y - ay - dy * t) - ww);
    }
    return d;
  },
  R: (s, amp = 12, f = 0.02, seed = 0) => (x, y) => s(x, y) + (fbm(x * f + seed, y * f - seed, 3) - 0.5) * 2 * amp,
  U: (...ss) => (x, y) => Math.min(...ss.map((s) => s(x, y))),
  I: (a, b) => (x, y) => Math.max(a(x, y), b(x, y)),
  minus: (a, b) => (x, y) => Math.max(a(x, y), -b(x, y)),
  all: () => -1,
};
const hp = (x, y, s = 0) => hash2(Math.floor(x / PX) + s * 17, Math.floor(y / PX) - s * 31);
// colour functions: (x, y, sd) -> [r, g, b]
const colors = {
  // dithered between the palette's steps by value noise, per-pixel jitter and optional gradients
  dither: (pal, o = {}) => {
    const { f = 0.02, j = 0.35, b = 0, gx = 0, gy = 0, blk = [1, 1], seed = 0, edge = 0 } = o;
    return (x, y, sd) => {
      let t = vnoise(x * f + seed, y * f + seed * 1.7) * (1 - j) + hash2(Math.floor(x / PX / blk[0]) + seed, Math.floor(y / PX / blk[1])) * j + b + gx * x / IW + gy * y / IH;
      if (edge) t -= edge * Math.max(0, 1 + sd / 20);   // darker towards the shape's edge
      return pal[clamp(Math.floor(t * pal.length), 0, pal.length - 1)];
    };
  },
  flat: (c) => () => c,
};
function fill(shape, col, alpha = 1) {
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const x = (i + 0.5) * PX, y = (j + 0.5) * PX, sd = shape(x, y);
    if (sd > 0) continue;
    const c = col(x, y, sd), o = (j * W + i) * 4, a = typeof alpha === 'function' ? alpha(x, y, sd) : alpha;
    if (a <= 0) continue;
    img[o] = img[o] * (1 - a) + c[0] * a; img[o + 1] = img[o + 1] * (1 - a) + c[1] * a; img[o + 2] = img[o + 2] * (1 - a) + c[2] * a; img[o + 3] = 255;
  }
}
// stepped additive light, for firelight and glows painted into the ground
function glow(cx, cy, rx, ry, c, amt = 1, steps = 5, pow = 1.5) {
  fill(shapes.E(cx, cy, rx, ry), (x, y) => {
    const r = Math.hypot((x - cx) / rx, (y - cy) / ry), f = Math.floor(Math.pow(Math.max(0, 1 - r), pow) * steps + hp(x, y, 9) * 0.6) / steps * amt;
    const o = (Math.floor(y / PX) * W + Math.floor(x / PX)) * 4;
    return [img[o] + c[0] * f, img[o + 1] + c[1] * f, img[o + 2] + c[2] * f];
  });
}
// small marks (petals, footprints, flecks) scattered over a shape
function scatter(shape, density, cols, size = [1, 1], seed = 1) {
  const R = rng(seed), n = Math.round(W * H * density);
  for (let k = 0; k < n; k++) {
    const i = Math.floor(R() * W), j = Math.floor(R() * H), x = (i + 0.5) * PX, y = (j + 0.5) * PX;
    if (shape(x, y) > 0) continue;
    const c = cols[Math.floor(R() * cols.length)], sw = size[0] + (R() < 0.3 ? 1 : 0), sh = size[1];
    for (let b = 0; b < sh; b++) for (let a = 0; a < sw; a++) {
      const ii = i + a, jj = j + b; if (ii >= W || jj >= H) continue;
      const o = (jj * W + ii) * 4; img[o] = c[0]; img[o + 1] = c[1]; img[o + 2] = c[2]; img[o + 3] = 255;
    }
  }
}
// flat stepping stones / slabs seen from above: a lit top, a dark rim below and a contact shadow
function slabs(list, pal, o = {}) {
  const { rim = 2, rimCol = pal[0], shadowCol = null, outline = null } = o;
  list = [...list].sort((a, b) => a[1] - b[1]);
  for (const [cx, cy, rx, ry, seed = cx] of list) {
    const top = shapes.R(shapes.E(cx, cy, rx, ry), Math.min(rx, ry) * 0.12, 0.05, seed);
    const side = shapes.R(shapes.E(cx, cy + rim * PX, rx, ry), Math.min(rx, ry) * 0.12, 0.05, seed);
    if (shadowCol) fill(shapes.E(cx + PX, cy + rim * PX + PX, rx, ry), () => shadowCol, 0.55);
    fill(side, () => rimCol);
    if (outline) fill(top, () => outline);
    fill(shapes.I(top, (x, y) => top(x, y) + PX * 0.9), (x, y, sd) => {
      const u = (x - cx) / rx, v = (y - cy) / ry, l = 0.62 - u * 0.18 - v * 0.3 + (vnoise(x * 0.06 + seed, y * 0.06) - 0.5) * 0.45 + (hp(x, y, seed) - 0.5) * 0.25 + Math.min(0, sd / (PX * 6)) * 0;
      return pal[clamp(Math.floor(l * (pal.length - 1)) + 1, 1, pal.length - 1)];
    });
  }
}
// cobbles / flagstones: jittered cells with dark joints, each stone lit from the top-left
function cobbles(shape, cell, pal, joint, o = {}) {
  const { jw = 1.3, seed = 3, lit = 0.25 } = o, sz = cell;
  const cellAt = (gx, gy) => [(gx + 0.15 + hash2(gx + seed, gy) * 0.7) * sz, (gy + 0.15 + hash2(gx, gy + seed) * 0.7) * sz];
  fill(shape, (x, y) => {
    const gx = Math.floor(x / sz), gy = Math.floor(y / sz); let d1 = Infinity, d2 = Infinity, best = null;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const [px, py] = cellAt(gx + a, gy + b), d = Math.hypot((x - px) * 1, (y - py) * 1.25);
      if (d < d1) { d2 = d1; d1 = d; best = [gx + a, gy + b, px, py]; } else if (d < d2) d2 = d;
    }
    if (d2 - d1 < jw * PX) return joint;
    const l = 0.35 + hash2(best[0] * 3 + seed, best[1] * 7) * 0.45 - ((x - best[2]) + (y - best[3])) / sz * lit + (hp(x, y, 4) - 0.5) * 0.2;
    return pal[clamp(Math.floor(l * pal.length), 0, pal.length - 1)];
  });
}
// still water: darker at the edge, a dithered body, lighter cells and a few glints
function water(shape, pal, o = {}) {
  const { edgeW = 28, cell = 3, cells = 0.18, f = 0.012, seed = 5, glints = 0.004, glint = pal[pal.length - 1], b = 0 } = o;
  fill(shape, (x, y, sd) => {
    const depth = -sd, n = vnoise(x * f + seed, y * f) * 0.7 + hp(x, y, seed) * 0.3;
    let t = clamp(depth / edgeW, 0, 1) * 0.55 + n * 0.45 + b;
    let idx = clamp(Math.floor(t * (pal.length - 1)), 0, pal.length - 2);
    // blocky caustic cells, a few pixels square
    const cx = Math.floor(x / PX / cell), cy = Math.floor(y / PX / cell);
    if (depth > edgeW * 0.4 && hash2(cx + seed, cy * 3) < cells * (0.5 + vnoise(x * 0.01, y * 0.01))) idx = Math.min(pal.length - 2, idx + 1);
    if (depth > 4 && hp(x, y, seed + 2) < glints) return glint;
    return pal[idx];
  });
}

// ---------- 3D pieces ----------
const toolkitObjects = [];
function at(obj, x, y, h = 0) { obj.position.copy(G(x, y, h)); scene.add(obj); toolkitObjects.push(obj); return obj; }
const shadowAll = (o) => { o.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); return o; };
const leafM = leafMaterial();
function recolor(geo, from, to) {
  const a = rgb(from), b = rgb(to), c = geo.attributes.color;
  for (let i = 0; i < c.count; i++) c.setXYZ(i, c.getX(i) * b.r / a.r, c.getY(i) * b.g / a.g, c.getZ(i) * b.b / a.b);
  return geo;
}
const vcM = (opts = {}) => patch(new THREE.MeshLambertMaterial({ vertexColors: true, ...opts }));
const flatM = (c, opts = {}) => patch(new THREE.MeshLambertMaterial({ color: rgb(c), ...opts }));
const glowM = (c, k = 1.4) => new THREE.MeshBasicMaterial({ color: rgb(c).multiplyScalar(k) });

// ---------- painted shading: how the references light crowns, pines and boulders ----------
// A painter's light from the top left (not the shadow-casting sun), wrapped round the form, quantised into the
// object's palette with a 4 x 4 ordered dither on the screen pixel, so every form reads as clean bands of colour.
// Extras: a leaf / grain speckle on a world grid, snow or moss on the up-facing tops, and warm pools from the
// scene's fires and lanterns (filled in once the scene is built).
const PAINT_L = new THREE.Vector3(...(D.light?.paint || [-0.72, 0.62, 0.2])).normalize();
const toonShared = { uL: { value: PAINT_L }, uLift: { value: D.light?.lift || 0 }, uPLp: { value: [0, 1, 2, 3].map(() => new THREE.Vector3(0, -99, 0)) }, uPLc: { value: [0, 1, 2, 3].map(() => new THREE.Color(0)) }, uPLd: { value: [1, 1, 1, 1] } };
function toonM(ramp, { speck = 0.22, speckPx = 1.5, snow = null, snowAmt = 0, side = THREE.FrontSide, lift = 0 } = {}) {
  const cols = ramp.map(rgb); while (cols.length < 6) cols.push(cols[cols.length - 1]);
  return new THREE.ShaderMaterial({
    side,
    uniforms: { ...toonShared, uRamp: { value: cols.slice(0, 6) }, uN: { value: Math.min(6, ramp.length) }, uSpeck: { value: speck }, uSpeckF: { value: 1 / (speckPx * PX * K) },
      uSnow: { value: rgb(snow || [255, 255, 255]) }, uSnowAmt: { value: snowAmt }, uOwnLift: { value: lift } },
    vertexShader: /* glsl */`
      attribute float aShade; attribute float aUp;
      varying vec3 vN; varying vec3 vW; varying float vS; varying float vU;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
        vN = normalize(mat3(modelMatrix) * normal); vS = aShade; vU = aUp;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uRamp[6]; uniform int uN; uniform vec3 uL; uniform float uSpeck, uSpeckF, uSnowAmt, uLift, uOwnLift; uniform vec3 uSnow;
      uniform vec3 uPLp[4]; uniform vec3 uPLc[4]; uniform float uPLd[4];
      varying vec3 vN; varying vec3 vW; varying float vS; varying float vU;
      float h3(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
      const float B[16] = float[16](0., 8., 2., 10., 12., 4., 14., 6., 3., 11., 1., 9., 15., 7., 13., 5.);
      void main() {
        vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
        float l = pow(dot(n, uL) * 0.5 + 0.5, 1.7) + vS + uLift + uOwnLift;
        float sp = h3(floor(vW * uSpeckF)); l += (sp - 0.5) * uSpeck;
        ivec2 q = ivec2(mod(gl_FragCoord.xy, 4.0)); float b = (B[q.y * 4 + q.x] + 0.5) / 16.0 - 0.5;
        int i = int(clamp(floor(l * float(uN) + b * 0.9), 0.0, float(uN - 1)));
        vec3 c = uRamp[i];
        if (uSnowAmt > 0.0 && n.y * 0.5 + vU * 0.7 + (sp - 0.5) * 0.3 > 1.0 - uSnowAmt) c = uSnow * (l + b * 0.3 > 0.42 ? 1.0 : 0.78);
        for (int k = 0; k < 4; k++) {
          vec3 d = uPLp[k] - vW; float r = length(d), a = max(0.0, 1.0 - r / uPLd[k]);
          c += uPLc[k] * a * a * (0.35 + 0.65 * max(0.0, dot(n, d / max(r, 1e-3))));
        }
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
}
// shade / up attributes for a geometry (constant when not given)
function toonAttrs(geo, shade = () => 0, up = () => 0) {
  const p = geo.attributes.position, n = geo.attributes.normal, s = [], u = [];
  for (let i = 0; i < p.count; i++) { s.push(shade(p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i), i)); u.push(up(p.getX(i), p.getY(i), p.getZ(i), i)); }
  geo.setAttribute('aShade', new THREE.Float32BufferAttribute(s, 1)); geo.setAttribute('aUp', new THREE.Float32BufferAttribute(u, 1));
  return geo;
}
// a lumpy sphere: an icosphere pushed in and out by smooth noise over its directions
function lump(r, seed, detail = 2, amp = 0.2, sq = 1) {
  let g = new THREE.IcosahedronGeometry(1, detail); g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + amp * (vnoise(x * 1.7 + seed * 3.1, y * 1.7 + z * 1.3 - seed) - 0.5) * 2 + amp * 0.5 * (vnoise(x * 4 + seed, z * 4 + y * 2) - 0.5) * 2;
    p.setXYZ(i, x * r * k, y * r * k * sq, z * r * k);
  }
  g.computeVertexNormals(); return g;
}

// a tree: a forked trunk under a crown of leaf flecks; crown blobs are [x, y, height, radius] in reference pixels
const ny01 = (dy, r) => clamp(dy / r * 0.5 + 0.5, 0, 1);
function tree({ x, y, crown, ramp, trunk = {}, fleck = 3, density = 1, seed = 1, sway = 0.02, clumpK = 1, speck = 0.3, fringe = 0.16 }) {
  void density; void sway;
  const g = new THREE.Group(), base = G(x, y, 0);
  if (trunk !== false) {
    const { h = 1, s = 1, color = [74, 42, 32], rot = 0 } = trunk;
    const t = new THREE.Mesh(recolor(trunkGeometry(), LOOK.trunk, color), vcM({ flatShading: true }));
    t.scale.set(s, h, s); t.rotation.y = rot; t.castShadow = t.receiveShadow = true; g.add(t);
  }
  if (crown && crown.length) {
    // leaf clumps: each crown blob a lumpy ball, lit top left, darker the lower it sits in the crown; leaf speckle
    // in the shader breaks the bands up into the small clusters the references paint
    const R = rng(seed), ys = crown.map((c) => c[2]), y0 = Math.min(...ys), y1 = Math.max(...ys) + 1e-3;
    const centres = crown.map(([cx, cy, h, r], k) => { const q = G(cx, cy, h).sub(base); return [q.x, q.y, q.z, r * K * 1.3 * clumpK, k]; });
    const parts = crown.map(([cx, cy, h, r], k) => {
      const p = G(cx, cy, h).sub(base), rr = r * K * 1.3 * clumpK, gl = lump(rr, seed * 13 + k, rr > 0.5 ? 3 : 2, 0.22, 0.82);
      gl.translate(p.x, p.y, p.z);
      const v = (R() - 0.5) * 0.12, hk = (h - y0) / (y1 - y0) - 0.5;
      return toonAttrs(gl, (x, y, z, nx, ny) => {
        // crevices: darker where this clump tucks against a neighbour
        let ao = 0; for (const c of centres) { if (c[4] === k) continue; const d = Math.hypot(x - c[0], y - c[1], z - c[2]) / c[3]; if (d < 1.3) ao = Math.max(ao, 1.3 - d); }
        return v + hk * 0.14 + ny * 0.06 - (ny < -0.3 ? 0.12 : 0) - Math.min(0.3, ao * 0.6);
      }, (x, y) => ny01(y - p.y, rr));
    });
    const m = new THREE.Mesh(mergeGeometries(parts), toonM(ramp5(ramp), { speck: speck, speckPx: fleck * 0.55 }));
    m.castShadow = true; g.add(m);
    // a sparse fringe of leaf flecks just proud of the clumps, so the silhouette goes feathery
    if (fringe > 0) {
      const sz = fleck * PX * K / 2, blobs = centres.map(([cx, cy, cz, r]) => [cx, cy, cz, r * 1.08]);
      const r5 = ramp5(ramp), fr = [r5[2], r5[2], r5[3], r5[3], r5[4]];   // mid to light only: dark flecks read as holes
      const f = new THREE.Mesh(leafGeometry(seed + 5, blobs, fringe * 2.6 / (sz * sz), sz, 0.01, fr), leafM); f.castShadow = false; g.add(f);
    }
  }
  return at(g, x, y);
}
// a crown made of many small blossom / leaf clusters scattered through an ellipse, so gaps show between them
function cloud(cx, cy, h, rx, ry, n, r = [22, 40], seed = 1, dh = 0.6) {
  const R = rng(seed), out = [];
  for (let k = 0; k < n * 4 && out.length < n; k++) {
    const u = R() * 2 - 1, v = R() * 2 - 1; if (u * u + v * v > 1) continue;
    out.push([cx + u * rx, cy + v * ry, h + (1 - Math.hypot(u, v)) * dh + (R() - 0.5) * 0.3, r[0] + R() * (r[1] - r[0])]);
  }
  return out;
}
// a tube through points (radius per point) with a lobed cross-section that twists along its length, so bark
// reads as thick ridges and deep grooves; 'bark' (-1 groove .. 1 ridge) is kept per vertex for the colouring
function limb(pts, rs, seed, segs = 11, lobes = 3, ridge = 0.17) {
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const N = Math.max(4, (pts.length - 1) * 5), pos = [], bark = [], idx = [];
  const tan = new THREE.Vector3(), nrm = new THREE.Vector3(), bin = new THREE.Vector3(), c = new THREE.Vector3();
  curve.getTangent(0, tan); nrm.set(1, 0, 0).addScaledVector(tan, -tan.x).normalize(); if (nrm.lengthSq() < 0.1) nrm.set(0, 0, 1);
  for (let i = 0; i <= N; i++) {
    const t = i / N; curve.getPoint(t, c); curve.getTangent(t, tan);
    nrm.addScaledVector(tan, -nrm.dot(tan)).normalize(); bin.crossVectors(tan, nrm);   // parallel transport: no sudden flips
    const u = t * (rs.length - 1), k = Math.min(rs.length - 2, Math.floor(u)), r = rs[k] + (rs[k + 1] - rs[k]) * (u - k);
    for (let j = 0; j <= segs; j++) {
      const a = j / segs * Math.PI * 2, w = Math.sin(lobes * a + t * 4.5 + seed * 1.3) * 0.7 + Math.sin((lobes * 2 + 1) * a - t * 3 + seed) * 0.3;
      const rr = r * (1 + ridge * w + 0.12 * (hash2(i + seed * 7, j % segs) - 0.5)), ca = Math.cos(a) * rr, sa = Math.sin(a) * rr;
      pos.push(c.x + nrm.x * ca + bin.x * sa, c.y + nrm.y * ca + bin.y * sa, c.z + nrm.z * ca + bin.z * sa); bark.push(w);
    }
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < segs; j++) { const a = i * (segs + 1) + j, b = a + segs + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('bark', new THREE.Float32BufferAttribute(bark, 1));
  geo.setIndex(idx); geo.computeVertexNormals(); return geo;
}
// a gnarled trunk: thick tapered limbs through [x, y, height, radius] points, flared at the foot, and buttress
// roots arching out of it over the ground. girth widens every radius (the references draw trunks heavy).
function gnarl({ x, y, limbs = [], roots = [], color = [80, 40, 34], groove = 0.55, seed = 2, girth = 1.6, flare = 1.55, lobes = 5 }) {
  const base = G(x, y, 0), parts = [];
  let trunkR = 0.3;
  limbs.forEach((pts, li) => {
    const P = pts.map(([px, py, ph]) => G(px, py, ph).sub(base)), rs = pts.map((p) => p[3] * girth);
    if (pts[0][2] === 0) {   // grows from the ground: sink the foot, swell it, and keep the swelling short
      if (li === 0) trunkR = rs[0];
      P.splice(1, 0, P[0].clone().lerp(P[1], 0.22)); rs.splice(1, 0, rs[0] * 1.05); P[0].y = -0.15; rs[0] *= flare;
    }
    parts.push(limb(P, rs, seed + li * 3, 14, lobes, 0.2));
  });
  roots.forEach(([rx, ry, rr = 0.3], k) => {
    const end = G(rx, ry, 0).sub(base); end.y = -0.1;
    const dir = end.clone().setY(0).normalize(), R0 = rr * girth;
    const P = [dir.clone().multiplyScalar(trunkR * 0.3).setY(trunkR * 1.5), dir.clone().multiplyScalar(trunkR * 0.9).setY(R0 * 1.3), end.clone().multiplyScalar(0.55).setY(R0 * 0.55), end];
    parts.push(limb(P, [R0 * 1.5, R0 * 1.1, R0 * 0.65, R0 * 0.12], seed + 20 + k, 9, 2, 0.12));
  });
  const geo = mergeGeometries(parts), p = geo.attributes.position, n = geo.attributes.normal, bk = geo.attributes.bark, col = [], c = rgb(color);
  for (let i = 0; i < p.count; i++) {
    const lit = Math.max(0, n.getX(i) * SUN.x + n.getY(i) * SUN.y + n.getZ(i) * SUN.z);
    const b = bk.getX(i), k = (0.58 + lit * 0.7) * (1 - groove * 1.25 * Math.max(0, -b - 0.1)) + Math.max(0, b - 0.35) * (0.15 + lit * 0.45);
    col.push(c.r * k, c.g * k, c.b * k);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const m = new THREE.Mesh(geo, vcM({ flatShading: true })); m.castShadow = m.receiveShadow = true;
  return at(m, x, y);
}
// a tiered pine hp reference pixels tall and rp wide (half width) at its base, flecks fleck render pixels across
function pine({ x, y, hp = 300, rp = 60, tiers = 7, ramp, seed = 1, fleck = 2.5, snow = null, snowAmt = 0, trunk = [46, 30, 24] }) {
  // tiers of drooping fronds: each a cone whose rim is cut into points that hang down, narrowing to the top
  const Hw = hp * K / VK, r0 = rp * K, R = rng(seed), parts = [], top = Hw, foot = Hw * 0.1, M = 13;
  for (let t = 0; t < tiers; t++) {
    const f = t / tiers, yb = foot + (top - foot) * f * 0.92, r = r0 * (1 - f * 0.86) * (0.92 + R() * 0.16), th = (top - foot) / tiers * 1.4, rot = R() * 6;
    const pos = [], ap = [0, yb + th, 0], ring = [];
    for (let k = 0; k < M; k++) { const a = rot + k / M * Math.PI * 2, rr = r * (k % 2 ? 0.7 : 1.0), dy = k % 2 ? th * 0.08 : -th * 0.32; ring.push([Math.cos(a) * rr, yb + dy, Math.sin(a) * rr]); }
    for (let k = 0; k < M; k++) { const A = ring[k], B = ring[(k + 1) % M]; pos.push(...ap, ...B, ...A); pos.push(0, yb + th * 0.3, 0, ...A, ...B); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
    parts.push(toonAttrs(g, (px, py, pz, nx, ny) => (ny < 0 ? -0.3 : 0) + (py - yb) / th * 0.2 - 0.08 + f * 0.06, (px, py) => clamp((py - yb) / th, 0, 1)));
  }
  const g = new THREE.Group();
  const m = new THREE.Mesh(mergeGeometries(parts), toonM(ramp5(ramp), { speck: 0.28, speckPx: fleck * 0.5, snow, snowAmt })); m.castShadow = true; g.add(m);
  const tk = new THREE.Mesh(new THREE.CylinderGeometry(r0 * 0.09, r0 * 0.13, foot * 2.2, 6), flatM(trunk)); tk.position.y = foot; tk.castShadow = true; g.add(tk);
  shadeUnder(x, y + rp * 0.15, rp * 0.9, rp * 0.4, 0.35);
  return at(g, x, y);
}
// a jagged rock spire (the riso crags): a few-sided cone, its edges knocked about, faceted and painted
function spire({ x, y, hp = 300, rp = 80, seed = 1, ramp = [[40, 46, 44], [96, 104, 90], [150, 152, 126], [204, 199, 164], [242, 235, 201]], peaks = 3 }) {
  const Hw = hp * K / VK, r0 = rp * K, R = rng(seed), parts = [];
  for (let k = 0; k < peaks; k++) {
    const h = Hw * (k === 0 ? 1 : 0.45 + R() * 0.4), r = r0 * (k === 0 ? 0.75 : 0.4 + R() * 0.3), a = R() * 6, d = k === 0 ? 0 : r0 * (0.35 + R() * 0.4);
    let g = new THREE.ConeGeometry(r, h, 4 + Math.floor(R() * 3), 3); g.deleteAttribute('uv'); g = mergeVertices(g);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const yy = p.getY(i), f = 0.5 - yy / h; p.setXYZ(i, p.getX(i) * (1 + (R() - 0.5) * 0.9 * f) + (R() - 0.5) * r * 0.25 * f, yy + (R() - 0.5) * h * 0.12, p.getZ(i) * (1 + (R() - 0.5) * 0.9 * f)); }
    g = g.toNonIndexed(); g.computeVertexNormals(); g.translate(Math.cos(a) * d, h / 2 - h * 0.04, Math.sin(a) * d);
    parts.push(toonAttrs(g, (px, py) => (py / Hw - 0.4) * 0.12));
  }
  const m = new THREE.Mesh(mergeGeometries(parts), toonM(ramp, { speck: 0.18, speckPx: 1.2 })); m.castShadow = true;
  shadeUnder(x, y + rp * 0.1, rp * 1.0, rp * 0.4, 0.3);
  return at(m, x, y);
}
// a boulder; r is its half width in reference pixels
// a rounded boulder, r its half width in reference pixels: a lumpy ball, flattened, painted in bands from dark
// under-side to a bright top-left highlight; moss (or snow) creeps over its top
function rock({ x, y, r, hk = 0.8, seed = 1, color = 0x808080, moss = [[60, 90, 50], [90, 120, 60]], mossAmt = 0, rot = 0, sink = 0.1, detail = 3, ramp = null }) {
  void detail;
  const c = typeof color === 'number' ? (({ r: cr, g: cg, b: cb }) => [cr, cg, cb].map((v) => Math.round(v * 255)))(new THREE.Color(color).convertLinearToSRGB()) : color;
  const sc = (k, add = 0) => c.map((v) => clamp(Math.round(v * k + add), 0, 255));
  const pal = ramp || [sc(0.3), sc(0.5), sc(0.72), sc(0.9), sc(1.05, 8), sc(1.18, 24)];
  const s = r * K, geo = toonAttrs(lump(1, seed, r > 60 ? 3 : 2, 0.16, 1), (px, py, pz, nx, ny) => (ny < -0.2 ? -0.12 : 0) + py * 0.06, (px, py) => clamp(py * 0.5 + 0.5, 0, 1));
  const m = new THREE.Mesh(geo, toonM(pal, { speck: 0.16, speckPx: 1.4, snow: mossAmt ? moss[moss.length - 1] : null, snowAmt: mossAmt * 0.9 }));
  m.scale.set(s, s * hk, s * 0.8); m.rotation.y = rot; m.castShadow = true;
  shadeUnder(x + r * 0.1, y + r * 0.12, r * 1.15, r * 0.45, 0.45);
  return at(m, x, y, -s * hk * sink);
}
// contact shadow painted into the ground: a soft stepped darkening, for things that sit on it
function shadeUnder(cx, cy, rx, ry, k = 0.4) {
  const sh = shapes.E(cx, cy, rx, ry);
  fill(sh, (x, y) => {
    const f = Math.floor(Math.max(0, 1 - Math.hypot((x - cx) / rx, (y - cy) / ry)) * 3 + hp(x, y, 5) * 0.7) / 3 * k, o = (Math.floor(y / PX) * W + Math.floor(x / PX)) * 4;
    return [img[o] * (1 - f), img[o + 1] * (1 - f), img[o + 2] * (1 - f)];
  });
}
// a field of grass tufts scattered over a shape (positions sampled in reference pixels)
function tufts({ shape, n, tips, base, h = [0.2, 0.44], blades = 14, spread = 0.25, scale = [0.8, 1.25], seed = 3, box = [0, 0, IW, IH], sway = true, hp, sp, thin = 1 }) {
  if (hp) h = hp.map((v) => v * K / VK); if (sp) spread = sp * K;
  const geo = tuftGeometry(seed, blades, h[0], h[1], tips.map(rgb), rgb(base), spread);
  const mat = patch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), sway, false);
  const R = rng(seed + 9), pts = [];
  for (let k = 0; k < n * 30 && pts.length < n; k++) {
    const x = box[0] + R() * (box[2] - box[0]), y = box[1] + R() * (box[3] - box[1]);
    if (shape(x, y) <= 0) pts.push([x, y]);
  }
  pts.sort((a, b) => a[1] - b[1]);
  const im = new THREE.InstancedMesh(geo, mat, pts.length), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3();
  pts.forEach(([x, y], i) => { const s = scale[0] + R() * (scale[1] - scale[0]); e.set(0, (R() - 0.5) * 0.9, 0); q.setFromEuler(e); im.setMatrixAt(i, m4.compose(G(x, y, 0), q, sc.set(s * thin, s, s * thin))); });
  im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false; scene.add(im);
  return im;
}
function actor(make, { x, y, rot = 0, s = 1 }) { const a = make(); a.root.rotation.y = rot; a.root.scale.setScalar(s); shadowAll(a.root); at(a.root, x, y); return a; }
const fires = [];
// flames: three nested teardrops (red, orange, yellow-white) facing the camera, flickered by swapping shapes
function teardrop(w, h, lean) {
  const sh = new THREE.Shape(); sh.moveTo(0, 0);
  sh.bezierCurveTo(w, 0, w * 0.9, h * 0.45, lean, h); sh.bezierCurveTo(-w * 0.9, h * 0.45, -w, 0, 0, 0);
  return new THREE.ShapeGeometry(sh, 6);
}
const flameCols = [[240, 80, 30], [255, 170, 50], [255, 244, 190]].map((c) => new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(c[0] / 255, c[1] / 255, c[2] / 255, THREE.SRGBColorSpace).multiplyScalar(1.5), side: THREE.DoubleSide }));
const flameGeos = [0, 1, 2].map((fr) => [1, 0.68, 0.38].map((k, i) => teardrop(0.34 * k, (0.95 + 0.12 * Math.sin(fr * 2.1 + i)) * k, Math.sin(fr * 1.7 + i * 0.8) * 0.08)));
function fire({ x, y, s = 1, light = 16, dist = 14, flame = 1 }) {
  const f = makeCampfire(); f.root.scale.setScalar(s); f.light.intensity = light; f.light.distance = dist; shadowAll(f.root);
  f.flames.forEach((m) => { m.visible = false; });
  // camera-facing (the camera never turns, so it is set once)
  const sp = new THREE.Group(); sp.quaternion.copy(camera.quaternion); sp.position.y = 0.12; sp.scale.setScalar(flame);
  f.layers = flameGeos[0].map((g, k) => { const m = new THREE.Mesh(g, flameCols[k]); m.position.z = k * 0.02; m.renderOrder = 2; sp.add(m); return m; });
  f.root.add(sp); f.sprite = sp;
  at(f.root, x, y); fires.push(f); return f;
}
function box(parent, w, h, d, mat, x, y, z) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m); return m; }
// an A-frame tent; its ridge runs along local z, the door faces +z
function tent({ x, y, rot = 0, w = 2.2, d = 2.4, h = 1.7, main = [200, 90, 40], lit = [240, 130, 60], dark = [70, 30, 30], door = [40, 16, 16] }) {
  const g = new THREE.Group();
  const geo = new THREE.BufferGeometry(), hw = w / 2, hd = d / 2;
  const v = [-hw, 0, -hd, 0, h, -hd, 0, h, hd, -hw, 0, -hd, 0, h, hd, -hw, 0, hd, hw, 0, -hd, 0, h, hd, 0, h, -hd, hw, 0, -hd, hw, 0, hd, 0, h, hd];
  geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); geo.computeVertexNormals();
  const cl = rgb(lit), cm = rgb(main), col = []; for (let i = 0; i < 12; i++) { const c = i < 6 ? cm : cl; col.push(c.r, c.g, c.b); }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const sides = new THREE.Mesh(geo, vcM({ side: THREE.DoubleSide, flatShading: true })); sides.castShadow = sides.receiveShadow = true; g.add(sides);
  const tri = (z, c, k = 1) => { const t = new THREE.BufferGeometry(); t.setAttribute('position', new THREE.Float32BufferAttribute([-hw * k, 0, z, hw * k, 0, z, 0, h * k, z], 3)); t.computeVertexNormals(); const m = new THREE.Mesh(t, flatM(c, { side: THREE.DoubleSide })); g.add(m); return m; };
  tri(-hd, dark); tri(hd, main); tri(hd + 0.02, door, 0.55);
  g.rotation.y = rot; return at(g, x, y);
}
function torii({ x, y, rot = 0, s = 1, red = [150, 22, 34], dark = [48, 10, 18], moss = [80, 120, 40] }) {
  const g = new THREE.Group(), R = flatM(red), B = flatM(dark), M = flatM(moss);
  for (const sx of [-2.2, 2.2]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 3.8, 8), R); p.position.set(sx, 1.9, 0); p.castShadow = true; g.add(p); box(g, 0.56, 0.4, 0.56, B, sx, 0.2, 0); }
  box(g, 5.0, 0.26, 0.3, R, 0, 3.0, 0); box(g, 0.3, 0.6, 0.2, B, 0, 3.4, 0.02);
  box(g, 6.0, 0.3, 0.5, R, 0, 3.8, 0); box(g, 6.4, 0.18, 0.62, B, 0, 4.02, 0); box(g, 5.8, 0.1, 0.52, M, 0.2, 4.15, 0);
  for (const sx of [-1, 1]) box(g, 0.5, 0.22, 0.62, B, sx * 3.25, 4.12, 0).rotation.z = sx * 0.25;
  g.scale.setScalar(s); g.rotation.y = rot; return at(g, x, y);
}
const lights = [];
function lamp({ x, y, h = 2, color = [255, 180, 80], power = 6, dist = 8, size = 0.36, frame = [40, 28, 20] }) {
  const g = new THREE.Group(), F = flatM(frame);
  box(g, size, size * 1.25, size, glowM(color, 1.6), 0, 0, 0);
  box(g, size * 1.3, 0.06, size * 1.3, F, 0, size * 0.65, 0); box(g, size * 1.3, 0.06, size * 1.3, F, 0, -size * 0.65, 0);
  for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(g, 0.05, size * 1.3, 0.05, F, a * size * 0.55, 0, b * size * 0.55);
  box(g, 0.04, 1.2, 0.04, F, 0, size * 0.65 + 0.6, 0);
  const l = new THREE.PointLight(rgb(color), power, dist, 1.6); g.add(l); lights.push(l);
  const hl = halo(rgb(color), size * 7, 0.55); g.add(hl);
  return at(g, x, y, h);
}
function crystal({ x, y, h = 1, s = 0.5, color = [90, 230, 210], power = 2, rot = 0, tilt = 0 }) {
  const g = new THREE.Group();
  const m = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ color: rgb(color), emissive: rgb(color).multiplyScalar(0.55), flatShading: true }));
  m.scale.set(s * 0.55, h, s * 0.55); m.position.y = h * 0.55; m.rotation.set(0, rot, tilt); m.castShadow = true; g.add(m);
  const l = new THREE.PointLight(rgb(color), power, 5, 1.8); l.position.y = h * 0.6; g.add(l);
  const hl = halo(rgb(color), s * 6, 0.35); hl.position.y = h * 0.6; g.add(hl);
  return at(g, x, y);
}
function mushroom({ x, y, s = 1, cap = [200, 80, 60], glowK = 0.5, stem = [220, 200, 170] }) {
  const g = new THREE.Group();
  const st = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.32, 5), flatM(stem)); st.position.y = 0.16; g.add(st);
  const c = new THREE.Mesh(new THREE.SphereGeometry(0.2, 7, 3, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshLambertMaterial({ color: rgb(cap), emissive: rgb(cap).multiplyScalar(glowK) }));
  c.position.y = 0.3; c.scale.set(1, 0.7, 1); g.add(c);
  g.scale.setScalar(s); shadowAll(g); return at(g, x, y);
}
// a fern or frond clump: flat leaves fanned out from the root, each a strip of pixels
function fern({ x, y, s = 1, cols = [[10, 60, 70], [20, 110, 110], [60, 170, 150]], n = 9, seed = 4, len = 0.9, lp }) {
  if (lp) { len = lp * K; s = 1; }
  const R = rng(seed), pos = [], col = [], c3 = cols.map(rgb);
  for (let k = 0; k < n; k++) {
    const a = k / n * Math.PI * 2 + R() * 0.5, l = len * (0.7 + R() * 0.5), lift = 0.25 + R() * 0.35, w = 0.09;
    const dx = Math.cos(a), dz = Math.sin(a), px = -dz * w, pz = dx * w;
    for (let sgi = 0; sgi < 3; sgi++) {
      const t0 = sgi / 3, t1 = (sgi + 1) / 3, y0 = Math.sin(t0 * Math.PI * 0.8) * lift, y1 = Math.sin(t1 * Math.PI * 0.8) * lift;
      const w0 = 1 - t0 * 0.6, w1 = 1 - t1 * 0.6, cc = c3[Math.min(2, sgi + (R() < 0.3 ? 1 : 0))];
      const P = [[dx * l * t0 - px * w0, y0, dz * l * t0 - pz * w0], [dx * l * t0 + px * w0, y0, dz * l * t0 + pz * w0], [dx * l * t1 + px * w1, y1, dz * l * t1 + pz * w1], [dx * l * t1 - px * w1, y1, dz * l * t1 - pz * w1]];
      for (const q of [0, 1, 2, 0, 2, 3]) { pos.push(...P[q]); col.push(cc.r, cc.g, cc.b); }
    }
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, vcM({ side: THREE.DoubleSide })); m.scale.setScalar(s); m.castShadow = true; return at(m, x, y);
}
// a basalt column: a hexagonal prism, streaked sides and a flagstone top
let flagTex = null;
function flagstones(pal, joint) {
  if (flagTex) return flagTex;
  const N = 48, cv = document.createElement('canvas'); cv.width = cv.height = N; const ctx = cv.getContext('2d'), im = ctx.createImageData(N, N), sz = 12;
  const cellAt = (gx, gy) => [(gx + 0.2 + hash2(gx & 3, gy & 3) * 0.6) * sz, (gy + 0.2 + hash2((gy & 3) + 9, gx & 3) * 0.6) * sz];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const gx = Math.floor(x / sz), gy = Math.floor(y / sz); let d1 = 1e9, d2 = 1e9, b = null;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const [px, py] = cellAt(gx + i, gy + j), d = Math.hypot(x - px, y - py); if (d < d1) { d2 = d1; d1 = d; b = [px, py, gx + i, gy + j]; } else if (d < d2) d2 = d; }
    const c = d2 - d1 < 1.6 ? joint : pal[clamp(Math.floor((0.45 + hash2(b[2] & 3, b[3] & 3) * 0.4 - ((x - b[0]) + (y - b[1])) / sz * 0.3) * pal.length), 0, pal.length - 1)], o = (y * N + x) * 4;
    im.data[o] = c[0]; im.data[o + 1] = c[1]; im.data[o + 2] = c[2]; im.data[o + 3] = 255;
  }
  ctx.putImageData(im, 0, 0);
  flagTex = new THREE.CanvasTexture(cv); flagTex.colorSpace = THREE.SRGBColorSpace; flagTex.magFilter = flagTex.minFilter = THREE.NearestFilter; flagTex.generateMipmaps = false; flagTex.wrapS = flagTex.wrapT = THREE.RepeatWrapping;
  return flagTex;
}
// vertical basalt streaks for column sides
const streakCache = new Map();
function streakTexture(pal) {
  const key = JSON.stringify(pal); if (streakCache.has(key)) return streakCache.get(key);
  const N = 32, cv = document.createElement('canvas'); cv.width = cv.height = N; const ctx = cv.getContext('2d'), im = ctx.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const cx = Math.floor((x + Math.floor(hash2(Math.floor(y / 6), 7) * 3)) / 5);   // blocky fused columns, broken by cross-cracks
    const l = 0.5 + (hash2(cx, 3) - 0.5) * 0.5 + (hash2(cx, Math.floor(y / 7)) - 0.5) * 0.35 + (vnoise(x * 0.15, y * 0.15) - 0.5) * 0.3 - ((x + Math.floor(hash2(Math.floor(y / 6), 7) * 3)) % 5 === 0 ? 0.35 : 0) - (y % 9 === 0 && hash2(cx, y) > 0.6 ? 0.3 : 0);
    const c = pal[clamp(Math.floor(l * pal.length), 0, pal.length - 1)], o = (y * N + x) * 4;
    im.data[o] = c[0]; im.data[o + 1] = c[1]; im.data[o + 2] = c[2]; im.data[o + 3] = 255;
  }
  ctx.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  streakCache.set(key, t); return t;
}
function column({ x, y, r = 2, h = 2, rp, hp, sidePal = [[14, 22, 34], [24, 34, 46], [36, 48, 60], [56, 70, 80], [80, 92, 98]], seed = 1, rot = 0.3,
  topPal = [[33, 60, 76], [43, 62, 75], [59, 82, 94], [80, 96, 102]], joint = [9, 18, 28] }) {
  if (rp) r = rp * K; if (hp) h = hp * K / VK;
  const geo = new THREE.CylinderGeometry(r, r * 1.04, h, 6, 1), uv = geo.attributes.uv;
  // side UVs run round the column and up it, so the streaks keep their size whatever the column's size
  const side = streakTexture(sidePal).clone(); side.repeat.set(6 * r / 1.0, h / 1.0); side.needsUpdate = true;
  const top = flagstones(topPal, joint).clone(); top.repeat.set(r / 0.8, r / 0.8); top.needsUpdate = true;
  void uv; void seed;
  const sideM = patch(new THREE.MeshLambertMaterial({ map: side, flatShading: true })), topM = patch(new THREE.MeshLambertMaterial({ map: top }));
  const m = new THREE.Mesh(geo, [sideM, topM, topM]); m.position.y = h / 2; m.rotation.y = rot; m.castShadow = m.receiveShadow = true;
  const g = new THREE.Group(); g.add(m); return at(g, x, y);
}
// a basalt plateau: a footprint (ground px) extruded hp px tall on screen. The edge is cut into narrow facets
// pushed in and out, so the cliff reads as fused columns; streaked sides, a cobbled top like the floor round it.
function mesa({ pts, hp, h, facet = 0.42, jag = 0.14, sidePal = [[22, 24, 30], [36, 38, 44], [54, 52, 56], [76, 70, 68], [102, 90, 82]],
  topPal = [[33, 60, 76], [43, 62, 75], [59, 82, 94], [80, 96, 102]], joint = [9, 18, 28], tile = 1.7, sideTile = 2.4, sideTileV = 6, crack = [6, 8, 12], seed = 1 }) {
  if (hp) h = hp * K / VK;
  let W0 = pts.map(([px, py]) => { const p = G(px, py, 0); return [p.x, p.z]; });
  let area = 0; W0.forEach(([ax, az], i) => { const [bx, bz] = W0[(i + 1) % W0.length]; area += ax * bz - bx * az; });
  if (area < 0) W0 = W0.reverse();   // counter-clockwise in x / z, so (dz, -dx) points out
  const ring = [];
  W0.forEach(([ax, az], i) => {
    const [bx, bz] = W0[(i + 1) % W0.length], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / facet)), ox = (bz - az) / L, oz = -(bx - ax) / L;
    for (let k = 0; k < n; k++) { const t = k / n, o = (hash2(i * 31 + k, seed) - 0.5) * 2 * jag; ring.push([ax + (bx - ax) * t + ox * o, az + (bz - az) * t + oz * o, h * (1 + (hash2(k, i + seed * 5) - 0.5) * 0.06)]); }
  });
  const pos = [], uv = [], N = ring.length; let cum = 0;
  for (let i = 0; i < N; i++) {
    const [ax, az, ah] = ring[i], [bx, bz, bh] = ring[(i + 1) % N], L = Math.hypot(bx - ax, bz - az);
    const q = [[ax, -0.1, az, cum / sideTile, 0], [bx, -0.1, bz, (cum + L) / sideTile, 0], [bx, bh, bz, (cum + L) / sideTile, bh / sideTileV], [ax, ah, az, cum / sideTile, ah / sideTileV]];
    for (const k of [0, 2, 1, 0, 3, 2]) { pos.push(q[k][0], q[k][1], q[k][2]); uv.push(q[k][3], q[k][4]); }
    cum += L;
  }
  const sideCount = pos.length / 3;
  const tris = THREE.ShapeUtils.triangulateShape(ring.map(([rx, rz]) => new THREE.Vector2(rx, rz)), []);
  for (const tr of tris) for (const k of [tr[0], tr[2], tr[1]]) { const [rx, rz, rh] = ring[k]; pos.push(rx, rh, rz); uv.push(rx / tile, rz / tile); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.addGroup(0, sideCount, 0); geo.addGroup(sideCount, pos.length / 3 - sideCount, 1); geo.computeVertexNormals();
  const side = rockFaceTexture(sidePal, crack);
  const top = flagstones(topPal, joint).clone(); top.needsUpdate = true;
  const m = new THREE.Mesh(geo, [patch(new THREE.MeshLambertMaterial({ map: side, flatShading: true })), patch(new THREE.MeshLambertMaterial({ map: top, side: THREE.DoubleSide }))]);
  m.castShadow = m.receiveShadow = true; scene.add(m); return m;
}
// a crag: a wall of tall rock slabs, each in two or three steps that lean back as they rise, snow on every ledge.
// blocks: [x, y, wp, hp] — ground point, width and screen height in reference px.
function crag({ blocks, pal = [[66, 70, 86], [82, 84, 100], [98, 96, 110], [114, 110, 122]], snow = [196, 216, 228], depth = [0.7, 1.3], seed = 1 }) {
  const R = rng(seed), rocks = [], caps = [];
  for (const [x, y, wp, hp] of blocks) {
    const base = G(x, y, 0), w = wp * K, H = hp * K / VK, d = depth[0] + R() * (depth[1] - depth[0]), rot = (R() - 0.5) * 0.6, steps = 2 + Math.floor(R() * 3), zj = (R() - 0.5) * 0.4;
    let v = 0;
    for (let s = 0; s < steps; s++) {
      const sh = s === steps - 1 ? H - v : H / steps * (0.7 + R() * 0.6), back = s * 0.3 * d, ww = w * (1 - s * 0.08) * (0.9 + R() * 0.2), dd = d - back;
      const c = new THREE.Vector3(base.x, v + sh / 2, base.z - d / 2 - back / 2 + zj);
      rocks.push([c, rot, ww, sh, dd, R()]);
      if (s < steps - 1 || hp < 200) caps.push([new THREE.Vector3(c.x, v + sh + 0.07, c.z + 0.04), rot, ww * (0.85 + R() * 0.17), 0.15, dd * 0.95]);
      v += sh;
    }
  }
  const g = new THREE.Group(), pc = pal.map(rgb), sc = rgb(snow);
  const mk = (list, colorFn) => {
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), patch(new THREE.MeshLambertMaterial({ color: 0xffffff })), list.length);
    list.forEach((s, i) => { _q.setFromEuler(_e.set(0, s[1], 0)); im.setMatrixAt(i, _m4.compose(s[0], _q, _s.set(s[2], s[3], s[4]))); im.setColorAt(i, colorFn(s)); });
    im.castShadow = im.receiveShadow = true; im.frustumCulled = false; g.add(im);
  };
  mk(rocks, (s) => pc[Math.min(pc.length - 1, Math.floor(s[5] * pc.length))]);
  mk(caps, () => sc);
  scene.add(g); return g;
}
// a basalt cliff face: tall jittered cells (fused columns broken into chunks), each lit along its top left
// edge and darker to its foot, with black cracks between; tiles seamlessly
const faceCache = new Map();
function rockFaceTexture(pal, crack) {
  const key = JSON.stringify([pal, crack]); if (faceCache.has(key)) return faceCache.get(key);
  const N = 64, cv = document.createElement('canvas'); cv.width = cv.height = N; const ctx = cv.getContext('2d'), im = ctx.createImageData(N, N);
  // tall slabs of irregular width across the tile, each broken once or twice down its height
  const cols = []; for (let x = 0, k = 0; x < N; k++) { const w = Math.min(N - x, 7 + Math.floor(hash2(k, 1) * 9)); cols.push([x, w, k]); x += w; }
  for (const [x0, w, k] of cols) {
    const breaks = [0, 18 + Math.floor(hash2(k, 2) * 20), 40 + Math.floor(hash2(k, 3) * 18), N];
    for (let si = 0; si < 3; si++) {
      const y0 = breaks[si], y1 = breaks[si + 1], base = 0.18 + hash2(k * 7 + si, 4) * 0.62;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x0 + w; x++) {
        const jag = Math.round((vnoise(y * 0.3, k * 3.1) - 0.5) * 2);   // cracks wander a pixel either way
        const u = (x - x0 + jag) / w, edge = x - x0 + jag <= (w > 10 ? 1 : 0) || (y - y0 < 1 && hash2(k, si) > 0.3);
        let l = base + (0.5 - u) * 0.45 - (y - y0) / (y1 - y0) * 0.12 + (hash2(x, Math.floor(y / 3)) - 0.5) * 0.08;
        if (u > 0 && u < 0.22) l += 0.12;   // lit lip along each slab's left edge
        const c = edge ? crack : pal[clamp(Math.floor(l * pal.length), 0, pal.length - 1)], o = (y * N + x) * 4;
        im.data[o] = c[0]; im.data[o + 1] = c[1]; im.data[o + 2] = c[2]; im.data[o + 3] = 255;
      }
    }
  }
  ctx.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  faceCache.set(key, t); return t;
}
// dressed stone blocks with mortar joints, for ruins; texture tiles in world units so blocks stay one size
const brickCache = new Map();
function brickTexture(pal, joint) {
  const key = JSON.stringify([pal, joint]); if (brickCache.has(key)) return brickCache.get(key);
  const N = 64, cv = document.createElement('canvas'); cv.width = cv.height = N; const ctx = cv.getContext('2d'), im = ctx.createImageData(N, N);
  // courses of varying height, blocks of varying width; each block lit along its top, dark along its foot
  const rows = []; for (let y = 0, k = 0; y < N; k++) { const hgt = Math.min(N - y, 7 + Math.floor(hash2(k, 5) * 5)); rows.push([y, hgt, k]); y += hgt; }
  for (const [y0, hgt, k] of rows) {
    let x0 = -Math.floor(hash2(k, 9) * 12);
    for (let b = 0; x0 < N; b++) {
      const wdt = 9 + Math.floor(hash2(k * 7 + b, 3) * 12), shade = hash2(k * 5 + b, 11);
      for (let y = y0; y < y0 + hgt; y++) for (let x = Math.max(0, x0); x < Math.min(N, x0 + wdt); x++) {
        const o = (y * N + x) * 4, edge = x === x0 + wdt - 1 || y === y0 + hgt - 1, chip = hash2(x, y) < 0.06;
        let l = 0.3 + shade * 0.45 + (y - y0 < 2 ? 0.25 : 0) - (y - y0 > hgt - 3 ? 0.15 : 0) + (hash2(x * 3, y * 5) - 0.5) * 0.2;
        const c = edge || chip ? joint : pal[clamp(Math.floor(l * pal.length), 0, pal.length - 1)];
        im.data[o] = c[0]; im.data[o + 1] = c[1]; im.data[o + 2] = c[2]; im.data[o + 3] = 255;
      }
      x0 += wdt;
    }
  }
  ctx.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  brickCache.set(key, t); return t;
}
function worldUV(geo, tile) {
  const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i));
    const u = ax > 0.5 ? p.getZ(i) : p.getX(i), v = ay > 0.5 ? p.getZ(i) : p.getY(i);
    uv.setXY(i, u / tile, v / tile);
  }
  return geo;
}
function block({ x, y, w, h, d, rot = 0, pal, joint = [60, 50, 44], tile = 2.6, lift = 0, color = 0xffffff, top = 1.18 }) {
  const geo = worldUV(new THREE.BoxGeometry(w, h, d), tile), map = brickTexture(pal, joint);
  const side = patch(new THREE.MeshLambertMaterial({ map, color })), cap = patch(new THREE.MeshLambertMaterial({ map, color: rgb(color).multiplyScalar(top) }));
  const m = new THREE.Mesh(geo, [side, side, cap, side, side, side]); m.position.y = h / 2 + lift; m.rotation.y = rot; m.castShadow = m.receiveShadow = true;
  const g = new THREE.Group(); g.add(m); return at(g, x, y);
}
// a dry-stone ruin built stone by stone: walls round a footprint of ground points (reference px), hp px tall on
// screen. Every stone is its own box, a little inset and pushed in or out, over a dark core, so each one catches
// the light on its top and reads with its joints like the drawn ruins. holes: { wallIndex: [[u0, u1, v0, v1, arch]] }
// in world units along the wall / up from the ground. broken: how far the top crumbles; roof: a cap of flat slabs.
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _e = new THREE.Euler();
function ruin({ pts, hp, h, thick = 0.55, course = 0.34, stone = 0.62, pal, joint = [70, 56, 46], holes = {}, broken = 0, roof = null, seed = 1, open = [], doors = [] }) {
  if (hp) h = hp * K / VK;
  const R = rng(seed), stones = [], core = [];
  const P = pts.map(([px, py]) => G(px, py, 0));
  P.forEach((A, wi) => {
    if (open.includes(wi)) return;
    const B = P[(wi + 1) % P.length], d = B.clone().sub(A), L = d.length(); d.normalize();
    const ang = Math.atan2(-d.z, d.x), nx = d.z, nz = -d.x;   // inward normal (footprint clockwise on screen: front-left, front-right, back-right, back-left)
    const hl = holes[wi] || [];
    const inHole = (u, v) => hl.some(([u0, u1, v0, v1, arch]) => {
      if (u < u0 || u > u1 || v < v0) return false;
      if (!arch) return v < v1;
      const r = (u1 - u0) / 2, cu = u0 + r; return v < v1 - r + Math.sqrt(Math.max(0, r * r - (u - cu) ** 2));
    });
    const top = (u) => h - broken * (0.5 + 0.5 * Math.sin(u * 1.7 + seed + wi) * Math.sin(u * 0.63 + wi * 2.1)) * h * 0.5;
    for (let v = 0, row = 0; v < h; row++) {
      let ch = course * (0.75 + R() * 0.5); if (h - v - ch < course * 0.5) ch = h - v;   // the last course finishes flush with the top
      for (let u = -((row % 2) * 0.5 + R() * 0.3) * stone; u < L;) {
        const cw = stone * (0.65 + R() * 0.7), u0 = Math.max(0, u), u1 = Math.min(L, u + cw), uc = (u0 + u1) / 2, vc = v + ch / 2;
        u += cw;
        if (u1 - u0 < 0.08 || vc > top(uc) || inHole(uc, vc)) continue;
        const pos = A.clone().addScaledVector(d, uc); pos.y = vc;
        const out = R() * 0.05;   // stones stand proud of the core by up to this much
        core.push([pos.clone().add(_p.set(nx, 0, nz).multiplyScalar(thick / 2)), ang, u1 - u0, ch, thick * 0.84]);
        stones.push([pos.clone().add(_p.set(nx, 0, nz).multiplyScalar(thick / 2 - out)), ang + (R() - 0.5) * 0.04, u1 - u0 - 0.06, ch - 0.06, thick, R()]);
      }
      v += ch;
    }
  });
  if (roof) {   // flat slabs over the footprint's bounding box (in the walls' frame), overhanging a little
    const { lift = h, t: rt = 0.32, over = 0.18, cell = 0.9 } = roof;
    const A = P[0], d = P[1].clone().sub(A), Lx = d.length(); d.normalize();
    const nx = d.z, nz = -d.x, ang = Math.atan2(-d.z, d.x), nv = new THREE.Vector3(nx, 0, nz);
    // the footprint's extent along the front wall (a) and inwards (b), so slanted sides are covered too
    const pa = P.map((q) => q.clone().sub(A).dot(d)), pb = P.map((q) => q.clone().sub(A).dot(nv));
    const a0 = Math.min(...pa) - over, a1 = Math.max(...pa) + over, b0 = Math.min(...pb) - over, b1 = Math.max(...pb) + over;
    void Lx;
    for (let a = a0; a < a1 - 0.1;) {
      const cw = cell * (0.7 + R() * 0.6), aw = Math.min(cw, a1 - a);
      for (let b = b0; b < b1 - 0.1;) {
        const cd = cell * (0.6 + R() * 0.6), bw = Math.min(cd, b1 - b);
        const pos = A.clone().addScaledVector(d, a + aw / 2).add(_p.set(nx, 0, nz).multiplyScalar(b + bw / 2)); pos.y = lift + rt / 2 + (R() - 0.5) * 0.06;
        stones.push([pos, ang + (R() - 0.5) * 0.06, aw - 0.07, rt, bw - 0.07, R() * 0.7]);
        b += cd;
      }
      a += cw;
    }
  }
  const g = new THREE.Group(), pc = pal.map(rgb);
  const mk = (list, colorFn) => {
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), patch(new THREE.MeshLambertMaterial({ color: 0xffffff })), list.length);
    list.forEach((s, i) => { _q.setFromEuler(_e.set(0, s[1], 0)); im.setMatrixAt(i, _m4.compose(s[0], _q, _s.set(s[2], s[3], s[4]))); im.setColorAt(i, colorFn(s)); });
    im.castShadow = im.receiveShadow = true; im.frustumCulled = false; g.add(im);
  };
  mk(core, () => rgb(joint));
  mk(stones, (s) => pc[Math.min(pc.length - 1, Math.floor(s[5] * pc.length))]);
  // doors: [wallIndex, u, width, height, colour] — dark planks set back in the doorway
  for (const [wi, u, w, dh, c = [56, 38, 28]] of doors) {
    const A = P[wi], d = P[(wi + 1) % P.length].clone().sub(A).normalize(), m = new THREE.Mesh(new THREE.BoxGeometry(w, dh, 0.08), flatM(c));
    m.position.copy(A).addScaledVector(d, u).add(_p.set(d.z, 0, -d.x).multiplyScalar(thick * 0.85)); m.position.y = dh / 2; m.rotation.y = Math.atan2(-d.z, d.x);
    m.receiveShadow = true; g.add(m);
    for (let k = 1; k < 5; k++) { const pl = new THREE.Mesh(new THREE.BoxGeometry(0.03, dh, 0.1), flatM(c.map((v) => v * 0.6))); pl.position.copy(m.position).addScaledVector(d, -w / 2 + k * w / 5); pl.position.y = dh / 2; pl.rotation.y = m.rotation.y; g.add(pl); }
  }
  scene.add(g); return g;
}
// a jagged snowy rock spire: a tall many-faceted boulder, snow on the faces turned up to the sky
function peak({ x, y, hp = 300, rp = 80, seed = 2, color = [200, 198, 176], snow = [[236, 230, 204], [246, 242, 220]], snowAmt = 0.7, rot = 0 }) {
  const s = rp * K / 0.7, hk = hp * K / VK / (s * 0.7 * 1.7);
  const m = new THREE.Mesh(rockGeometry(seed, rgb(color).getHex(), snow, snowAmt, 3), vcM({ flatShading: true }));
  m.scale.set(s, s * hk, s * 0.8); m.rotation.y = rot; m.castShadow = m.receiveShadow = true;
  return at(m, x, y, -s * hk * 0.1);
}
// drifting smoke or steam: a cluster of soft lumps, slightly see-through
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
// smoke or steam: a pixel painting on a card facing the camera, centred on reference pixel x, y. Rounded puffs
// heaped up in an upward-tapering ellipse, each lit from the top left with a dark crevice where it tucks under
// the next, quantised to the palette with an ordered dither, and dithered away at the edge. It is drawn once,
// so it never shimmers.
function smoke({ x, y, rx = 120, ry = 100, h = 3, pal = [[34, 64, 83], [47, 82, 102], [54, 92, 111], [69, 96, 113], [90, 118, 132]], n = 18, seed = 6, opacity = 0.9 }) {
  const R = rng(seed), tw = Math.round(2 * rx / PX), th = Math.round(2 * ry / PX), puffs = [];
  for (let k = 0; k < n * 6 && puffs.length < n; k++) {
    const u = R() * 2 - 1, v = R() * 2 - 1, wv = 1 - (v + 1) * 0.28;   // narrower towards the top
    if ((u / wv) ** 2 + v * v > 0.85) continue;
    const r = (0.3 + R() * 0.26) * Math.min(rx, ry) * (1.1 - (1 - v) * 0.15);
    puffs.push([(u * 0.88 + 1) * rx / PX, (v * 0.88 + 1) * ry / PX, r / PX]);
  }
  puffs.sort((a, b) => a[1] - b[1]);   // lower puffs drawn last: they sit in front
  const data = new Uint8Array(tw * th * 4);
  for (let py = 0; py < th; py++) for (let px = 0; px < tw; px++) {
    let hit = -1, f = 0;
    for (let i = puffs.length - 1; i >= 0; i--) { const [cx, cy, r] = puffs[i], d = Math.hypot(px - cx, py - cy) / r; if (d < 1) { hit = i; f = 1 - d; break; } }
    const o = ((th - 1 - py) * tw + px) * 4; if (hit < 0) continue;
    const [cx, cy, r] = puffs[hit], lx = (px - cx) / r, ly = (py - cy) / r, b = BAYER[(py & 3) * 4 + (px & 3)];
    let l = 0.4 - lx * 0.14 - ly * 0.2 + (vnoise(px * 0.18 + seed, py * 0.18) - 0.5) * 0.35 + (1 - py / th) * 0.12;
    if (f < 0.09 && hit !== puffs.length - 1) l -= 0.16;   // crevice under the puff in front
    const c = pal[clamp(Math.floor(l * pal.length + b - 0.5), 0, pal.length - 1)];
    // fade the cloud's outer edge with the dither: the outermost rim of the heap goes see-through in a pattern
    let edge = 1; for (const [qx, qy, qr] of puffs) { const d = Math.hypot(px - qx, py - qy) / qr; if (d < 0.8) { edge = 2; break; } }
    if (edge < 2 && f < 0.25 && b > f * 4) continue;
    data[o] = c[0]; data[o + 1] = c[1]; data[o + 2] = c[2]; data[o + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, tw, th); tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.needsUpdate = true;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(tw * PX * K, th * PX * K), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity, alphaTest: 0.5, depthWrite: false }));
  m.quaternion.copy(camera.quaternion); m.position.copy(G(x, y, h)); m.renderOrder = 3; scene.add(m); return m;
}
// a round wooden door in a stone-framed arch, set into a painted cliff
function cave({ x, y, s = 1, rot = 0, stone = [120, 110, 100], wood = [110, 70, 40], dark = [16, 12, 12] }) {
  const g = new THREE.Group(), ST = flatM(stone), WD = flatM(wood), DK = new THREE.MeshBasicMaterial({ color: rgb(dark) });
  box(g, 2.0, 1.6, 0.4, DK, 0, 0.8, 0);
  for (let k = 0; k < 9; k++) { const a = Math.PI * k / 8; box(g, 0.5, 0.42, 0.5, ST, Math.cos(a) * 1.25, 1.2 + Math.sin(a) * 1.1, 0.1).rotation.z = a - Math.PI / 2; }
  for (const sx of [-1, 1]) for (let yy = 0; yy < 3; yy++) box(g, 0.52, 0.42, 0.52, ST, sx * 1.25, 0.21 + yy * 0.42, 0.1);
  const door = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.12, 14), WD); door.rotation.x = Math.PI / 2; door.position.set(0.15, 1.0, 0.25); door.rotation.y = 0.35; door.castShadow = true; g.add(door);
  for (let k = -2; k <= 2; k++) box(g, 0.04, 1.6, 0.03, flatM([70, 44, 26]), 0.15 + k * 0.32, 1.0, 0.33);
  g.scale.setScalar(s); g.rotation.y = rot; return at(g, x, y);
}

// ---------- build the scene ----------
const t = {
  IW, IH, PX, W, H, K, VK, G, rgb, ...shapes, ...colors, fill, glow, scatter, slabs, cobbles, water, hp,
  tree, pine, rock, tufts, cloud, gnarl, hero: (o) => {
    const a = actor(makeHero, { ...o, s: (o.s || 1) * (D.heroK ?? 0.8) }), cape = rgb(o.cape || D.cape || [104, 40, 34]);
    a.root.traverse((m) => { if (!m.isMesh || !m.material.color) return; const hx = m.material.color.getHex(); if (hx === 0xc99a2e) m.material.color.copy(cape); else if (hx === 0xa77a22) m.material.color.copy(cape).multiplyScalar(0.7); });
    return a;
  }, dog: (o) => actor(makeDog, o), hermit: (o) => actor(makeHermit, o),
  fire, tent, torii, lamp, crystal, mushroom, fern, column, mesa, crag, block, ruin, peak, spire, shadeUnder, smoke, cave, scene, THREE, flatM, glowM, vcM, at, rng, vnoise, fbm, hash2,
  light(x, y, h, c, power, dist = 8, decay = 1.6) { const l = new THREE.PointLight(rgb(c), power, dist, decay); l.position.copy(G(x, y, h)); scene.add(l); lights.push(l); return l; },
};
D.build(t);
// the painted materials take their warm pools from the strongest point lights in the scene
{
  scene.updateMatrixWorld(true);
  const pl = []; scene.traverse((o) => { if (o.isPointLight) pl.push(o); });
  pl.sort((a, b) => b.intensity - a.intensity).slice(0, 4).forEach((l, i) => {
    l.getWorldPosition(toonShared.uPLp.value[i]);
    toonShared.uPLc.value[i].copy(l.color).multiplyScalar(Math.min(1, l.intensity / 12) * (D.light?.pool ?? 0.55) * 0.35);
    toonShared.uPLd.value[i] = (l.distance || 8) * 0.32;
  });
}

// the painted ground: a quad covering exactly the frame, its texels on the render's pixels
{
  // DataTexture rows run bottom-up, the painting top-down
  const flipped = new Uint8Array(img.length);
  for (let j = 0; j < H; j++) flipped.set(img.subarray((H - 1 - j) * W * 4, (H - j) * W * 4), j * W * 4);
  const tex = new THREE.DataTexture(flipped, W, H); tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.needsUpdate = true;
  const c = [G(0, 0), G(IW, 0), G(IW, IH), G(0, IH)];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([...c[3].toArray(), ...c[2].toArray(), ...c[1].toArray(), ...c[3].toArray(), ...c[1].toArray(), ...c[0].toArray()], 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], 2));
  const ground = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex })); ground.renderOrder = -1; scene.add(ground);
  const sh = new THREE.Mesh(geo, new THREE.ShadowMaterial({ color: rgb(L.shadowColor), opacity: L.shadow, depthWrite: false }));
  sh.position.y = 0.005; sh.receiveShadow = true; scene.add(sh);
}

// ---------- page: size, overlay, keys ----------
const ref = document.getElementById('ref');
ref.src = `../references/${D.ref}`;
document.title = `Thornmeadow · ${D.title}`;
document.getElementById('name').textContent = `${ORDER.indexOf(NAME) + 1} · ${D.title}`;
const nav = document.getElementById('nav');
ORDER.forEach((n, i) => { const a = document.createElement('a'); a.href = `?look=${n}${location.hash}`; a.textContent = i + 1; a.title = SCENES[n].title; if (n === NAME) a.className = 'on'; nav.appendChild(a); });
const stage = document.getElementById('stage');
function resize() {
  const s = Math.min(innerWidth / IW, innerHeight / IH), w = Math.round(IW * s), h = Math.round(IH * s);
  stage.style.width = w + 'px'; stage.style.height = h + 'px';
  renderer.setSize(w, h, false);
}
addEventListener('resize', resize); resize();
// overlay modes: off, blend, wipe (drag), difference
const MODES = ['off', 'blend', 'wipe', 'diff'];
let mode = MODES.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'off', wipe = 0.5;
const opacity = document.getElementById('opacity'), modeBtn = document.getElementById('mode');
function applyMode() {
  ref.style.display = mode === 'off' ? 'none' : 'block';
  ref.style.opacity = mode === 'blend' ? opacity.value / 100 : 1;
  ref.style.mixBlendMode = mode === 'diff' ? 'difference' : 'normal';
  ref.style.clipPath = mode === 'wipe' ? `inset(0 0 0 ${wipe * 100}%)` : 'none';
  modeBtn.textContent = `overlay: ${mode}`;
  history.replaceState(null, '', `?look=${NAME}${mode === 'off' ? '' : '#' + mode}`);
  nav.querySelectorAll('a').forEach((a, i) => { a.href = `?look=${ORDER[i]}${mode === 'off' ? '' : '#' + mode}`; });
}
modeBtn.onclick = () => { mode = MODES[(MODES.indexOf(mode) + 1) % MODES.length]; applyMode(); };
opacity.oninput = applyMode;
stage.addEventListener('pointermove', (e) => { if (mode !== 'wipe') return; const r = stage.getBoundingClientRect(); wipe = clamp((e.clientX - r.left) / r.width, 0, 1); applyMode(); });
addEventListener('keydown', (e) => {
  if (e.key === 'o' || e.key === 'O') modeBtn.onclick();
  const n = +e.key; if (n >= 1 && n <= ORDER.length) location.href = `?look=${ORDER[n - 1]}${mode === 'off' ? '' : '#' + mode}`;
  if (e.key === 'h' || e.key === 'H') document.body.classList.toggle('bare');
});
if (Q.has('bare')) document.body.classList.add('bare');
applyMode();

// ---------- loop: fires flicker, grass stirs ----------
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.max(0, Math.min(0.05, (now - last) / 1000)); last = now; U.uTime.value += dt;
  const tt = U.uTime.value, step = Math.floor(tt * 8) / 8;
  fires.forEach((f, i) => { const fr = flameGeos[(Math.floor(tt * 7) + i) % 3]; f.layers.forEach((m, k) => { m.geometry = fr[k]; }); f.light.intensity = (f.base ??= f.light.intensity) * (1 + 0.05 * Math.sin(step * 7 + i)); });
  renderer.setRenderTarget(rt); renderer.render(scene, camera);
  renderer.setRenderTarget(null); renderer.render(postScene, postCam);
}
document.getElementById('loading')?.remove();
requestAnimationFrame(frame);
if (Q.has('debug')) window.TS = { scene, camera, G, K, renderer, t };
