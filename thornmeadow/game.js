// Thornmeadow — a small action-RPG vertical slice in a low-resolution 3D pixel style.
import * as THREE from 'three';
import {
  HALF, START, LOOK, LOOK_NAMES, LOOK_DEFAULT as LOOKS_DEFAULT, CAMP, CIRCLE, ARENA, GATE, DIG_SPOTS, U, Colliders, resolve,
  buildGround, buildGrass, buildFlowers, buildProps, buildBushes,
  LOOKOUT, WARCAMP, MOLEFIELD, HIVES, HOLLOW, PEDDLER, POND, leafGeometry, leafMaterial,
} from './world.js?v=20261203i';
import {
  makeHero, makeDog, makeSlime, makeBoar, makeHermit, makeCampfire, makeTent, makeRunestone,
  makeStandingStone, makeChest, makeGate, makePickup,
  makeGoblin, makeMole, makeWasp, makeHive, makeArrow, makeBow, makeStake, makePlatform, makePeddler, makeEyeStone, makeVineDoor,
} from './actors.js?v=20261203i';
import {
  initVfx, updateVfx, slash, shockwave, cracks, makeNova, glowPool, parryHex, hitStar, markMaterial,
  makeMist, makeRain, makeDustDevil, makeShaft,
} from './vfx.js?v=20261203i';

import { snapCamera, snapShadow, SAMPLE_GLSL, MARGIN, makeCamera, frameCamera, TILT, HIRES, FINE, nextLookSearch } from './pixel.js?v=20261203i';
const $ = (id) => document.getElementById(id);
const canvas = $('scene'), hudC = $('hud'), hud = hudC.getContext('2d');
const TAU = Math.PI * 2;
const wrap = (a) => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);

// ---------- renderer: draw small, show big ----------
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(1);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene();
scene.background = new THREE.Color(LOOK.bg);
const camera = makeCamera();
// hi-res: the target is the screen's own size, multisampled and read back smoothly (see pixel.js)
const rt = new THREE.WebGLRenderTarget(4, 4, HIRES ? { type: THREE.HalfFloatType, samples: 4, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter }
  : { type: THREE.HalfFloatType, magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter });
const post = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
  uniforms: { tDiffuse: { value: rt.texture }, uRes: { value: new THREE.Vector2(4, 4) }, uOff: { value: new THREE.Vector2() }, uFade: { value: 1 }, uHurt: { value: 0 }, uFlash: { value: 0 },
    uRain: U.uRain, uSat: { value: LOOK.grade.sat }, uVib: { value: LOOK.grade.vib }, uGain: { value: new THREE.Vector3(...LOOK.grade.gain) }, uLift: { value: new THREE.Vector3(...LOOK.grade.lift) },
    uShadow: { value: new THREE.Vector3(...LOOK.grade.shadow) }, uHigh: { value: new THREE.Vector3(...LOOK.grade.high) } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform vec2 uRes; uniform float uFade, uHurt, uFlash, uSat, uRain; uniform vec3 uGain, uLift, uShadow, uHigh; uniform float uVib; varying vec2 vUv;
    ${SAMPLE_GLSL}
    void main(){
      vec2 px = 1.0 / (uRes + 2.0 * ${MARGIN.toFixed(1)}), sUv = srcUv(vUv, uRes);
      vec3 c = texture2D(tDiffuse, sUv).rgb;
      // tilt-shift: soften the far top a little (kept light: the references are crisp edge to edge)
      float b = smoothstep(0.34, 0.5, vUv.y - 0.5) * 0.6;
      if (b > 0.0) {
        vec3 s = c;
        s += texture2D(tDiffuse, sUv + vec2(px.x, 0.0)).rgb + texture2D(tDiffuse, sUv - vec2(px.x, 0.0)).rgb;
        s += texture2D(tDiffuse, sUv + vec2(0.0, px.y)).rgb + texture2D(tDiffuse, sUv - vec2(0.0, px.y)).rgb;
        s += texture2D(tDiffuse, sUv + px).rgb + texture2D(tDiffuse, sUv - px).rgb;
        s += texture2D(tDiffuse, sUv + vec2(px.x, -px.y)).rgb + texture2D(tDiffuse, sUv + vec2(-px.x, px.y)).rgb;
        c = mix(c, s / 9.0, b);
      }
      // grade in display space, matched to the reference: softer saturation, warmer, a little lifted
      c = mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      c = mix(vec3(l), c, uSat) * uGain + uLift;
      // vibrance: lift the duller colours more than the already-vivid ones
      { float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b)), l2 = dot(c, vec3(0.299, 0.587, 0.114));
        c = mix(vec3(l2), c, 1.0 + uVib * (1.0 - clamp((mx - mn) * 2.5, 0.0, 1.0)));
        // split-tone: cool shade, warm light (temperature contrast instead of grey)
        c += uShadow * (1.0 - smoothstep(0.05, 0.5, l2)) + uHigh * smoothstep(0.35, 0.9, l2); }
      // rain: cooler, greyer, a little darker
      c = mix(c, vec3(dot(c, vec3(0.299, 0.587, 0.114))) * vec3(0.9, 0.97, 1.05), uRain * 0.35) * (1.0 - 0.12 * uRain);
      // vignette: darker at the sides and corners (most at the top-left), the top centre stays bright
      vec2 q = vUv - 0.5;
      float v = 1.0 - q.x * q.x * 1.05 - q.y * q.y * 0.35 - max(0.0, -q.y) * 0.18;
      v *= mix(0.72, 1.0, smoothstep(0.08, 0.75, length((vUv - vec2(0.0, 1.0)) * vec2(1.0, 1.4))));
      c *= clamp(v, 0.0, 1.0);
      c = mix(c, vec3(0.75, 0.15, 0.1), uHurt * 0.35);
      c = mix(c, vec3(1.0), uFlash);
      gl_FragColor = vec4(c * uFade, 1.0);
    }`,
  depthTest: false, depthWrite: false,
}));
const postScene = new THREE.Scene(); postScene.add(post);
const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

let W = 320, H = 180;
function resize() {
  const scale = Math.max(2, Math.round(innerHeight / 240));
  W = Math.ceil(innerWidth / scale); H = Math.ceil(innerHeight / scale);
  // the scene is drawn at W x H (plus a margin) and blown up by the post pass at full size, see pixel.js
  if (HIRES) {
    // W x H stay the low-res layout size (HUD, toScreen, the camera's frame); only the drawing gets k times finer.
    // Capped at 4K worth of pixels so a big retina screen doesn't fall over.
    let k = scale * Math.min(2, devicePixelRatio || 1);
    k = Math.min(k, Math.sqrt(3840 * 2160 / ((W + 2 * MARGIN) * (H + 2 * MARGIN))));
    renderer.setSize(Math.round(W * k), Math.round(H * k), false); rt.setSize(Math.round((W + 2 * MARGIN) * k), Math.round((H + 2 * MARGIN) * k));
  } else if (FINE > 1) {
    // fine pixels: the scene grid is FINE times the layout grid, each scene pixel a whole number of device pixels
    const p = Math.max(1, Math.round(scale * (devicePixelRatio || 1) / FINE));
    renderer.setSize(W * FINE * p, H * FINE * p, false); rt.setSize(W * FINE + 2 * MARGIN, H * FINE + 2 * MARGIN);
  } else { renderer.setSize(W * scale, H * scale, false); rt.setSize(W + 2 * MARGIN, H + 2 * MARGIN); }
  post.material.uniforms.uRes.value.set(W * (HIRES ? 1 : FINE), H * (HIRES ? 1 : FINE));
  
  hudC.width = W; hudC.height = H;
}
addEventListener('resize', resize); resize();

// ---------- lights ----------
const hemi = new THREE.HemisphereLight(LOOK.hemiSky, LOOK.hemiGround, LOOK.hemi); scene.add(hemi);
const sun = new THREE.DirectionalLight(LOOK.sun, LOOK.sunI);
const SUN_DIR = new THREE.Vector3(1, 1.25, -0.35).normalize();
sun.castShadow = true; sun.shadow.mapSize.set(FINE > 1 || HIRES ? 4096 : 2048, FINE > 1 || HIRES ? 4096 : 2048);
Object.assign(sun.shadow.camera, { left: -44, right: 44, top: 44, bottom: -44, near: 1, far: 140 });
sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.02;
scene.add(sun, sun.target);
// the hero carries a lantern in the darker looks (see LOOK in world.js)
const lantern = new THREE.PointLight(LOOK.lanternColor, LOOK.lantern, 13, 1.4); scene.add(lantern);

initVfx(scene, camera);

// ---------- world ----------
const cols = new Colliders();
buildGround(scene);
const grass = buildGrass(scene);
buildFlowers(scene);
buildProps(scene, cols, { dense: true });
const bushes = buildBushes(scene);

const camp = makeCampfire(); camp.root.position.set(CAMP.x + 1.6, 0, CAMP.z); scene.add(camp.root);
cols.add({ x: CAMP.x + 1.6, z: CAMP.z, r: 0.7 });
const hermit = makeHermit(); hermit.root.position.set(CAMP.x, 0, CAMP.z); hermit.root.rotation.y = Math.PI / 2; scene.add(hermit.root);
cols.add({ x: CAMP.x, z: CAMP.z, r: 0.55 });
const tent = makeTent(); tent.root.position.set(CAMP.x - 2.2, 0, CAMP.z - 2.4); tent.root.rotation.y = -Math.PI / 2 + 0.45;   // door towards the camera scene.add(tent.root);
cols.add({ x: CAMP.x - 2.2, z: CAMP.z - 2.4, r: 1.1 });

// stone circle with three runestones
const runes = [];
for (let k = 0; k < 9; k++) {
  const a = k / 9 * TAU, s = makeStandingStone(1.1 + Math.random() * 0.9);
  s.root.position.set(CIRCLE.x + Math.cos(a) * 7, 0, CIRCLE.z + Math.sin(a) * 7); s.root.rotation.y = -a; scene.add(s.root);
  cols.add({ x: s.root.position.x, z: s.root.position.z, r: 0.5 });
}
for (let k = 0; k < 3; k++) {
  const a = -Math.PI / 2 + k / 3 * TAU + Math.PI / 3, r = makeRunestone();
  const x = CIRCLE.x + Math.cos(a) * 4, z = CIRCLE.z + Math.sin(a) * 4;
  r.root.position.set(x, 0, z); r.root.rotation.y = Math.atan2(CIRCLE.x - x, CIRCLE.z - z); scene.add(r.root);
  runes.push({ ...r, x, z, r: 0.6, lit: 0, idx: k });
  cols.add({ x, z, r: 0.6 });
}

const gate = { ...makeGate(), open: 0, opening: false };
gate.root.position.set(GATE.x, 0, GATE.z); scene.add(gate.root);
const gateCol = cols.add({ x0: -2.2, x1: 2.2, z0: GATE.z - 0.5, z1: GATE.z + 0.5 });

// ---------- chests: the key in the stone circle, goblin hoards, the ranger's bow ----------
const chests = [];
function makeChestAt(x, z, contents, hidden) {
  const c = { ...makeChest(), x, z, r: 0.75, shown: !hidden, rise: hidden ? 0 : 1, open: false, contents };
  c.col = cols.add({ x, z, r: 0.75, off: !!hidden });
  c.root.position.set(x, hidden ? -1.2 : 0, z); c.root.visible = !hidden; scene.add(c.root);
  chests.push(c); return c;
}
function revealChest(c) { c.shown = true; c.root.visible = true; }
const chest = makeChestAt(CIRCLE.x, CIRCLE.z, 'key', true);

// ---------- the Briar Hollow: a bramble ring sealed by vines, opened by shooting its stone eye ----------
const hollow = { open: 0, opening: false, closing: false };
{
  const d = makeVineDoor(); d.root.position.set(HOLLOW.x, 0, HOLLOW.z + HOLLOW.r); scene.add(d.root);
  hollow.door = d; hollow.col = cols.add({ x0: HOLLOW.x - 2.2, x1: HOLLOW.x + 2.2, z0: HOLLOW.z + HOLLOW.r - 0.5, z1: HOLLOW.z + HOLLOW.r + 0.5 });
  for (const sx of [-1, 1]) cols.add({ x: HOLLOW.x + sx * 2.6, z: HOLLOW.z + HOLLOW.r, r: 0.85 });
  const eye = makeEyeStone(), ex = HOLLOW.x + 3.8, ez = HOLLOW.z + HOLLOW.r + 3.2;
  eye.root.position.set(ex, 0, ez); scene.add(eye.root);
  hollow.eye = { ...eye, x: ex, z: ez, r: 0.5 }; cols.add({ x: ex, z: ez, r: 0.55, eye: true });
  const hedgeGeo = leafGeometry(900, [[0, 0.8, 0, 0.9], [0.5, 0.6, 0.2, 0.7], [-0.5, 0.7, -0.1, 0.75], [0, 1.5, 0, 0.6]], 120, 0.12, 0.03);
  const pts = [];
  for (let a = 0; a < TAU; a += 0.085) {
    const x = HOLLOW.x + Math.cos(a) * HOLLOW.r, z = HOLLOW.z + Math.sin(a) * HOLLOW.r;
    if (Math.abs(x - HOLLOW.x) < 3.4 && z > HOLLOW.z) continue;
    pts.push([x, z]); cols.add({ x, z, r: 0.8 });
  }
  const hm = new THREE.InstancedMesh(hedgeGeo, leafMaterial(), pts.length), m4 = new THREE.Matrix4(), q0 = new THREE.Quaternion(), v3 = new THREE.Vector3(), s3 = new THREE.Vector3();
  pts.forEach(([x, z], i) => { const sc = 1 + Math.random() * 0.45; hm.setMatrixAt(i, m4.compose(v3.set(x, 0, z), q0, s3.set(sc * (i % 2 ? -1 : 1), sc * 1.15, sc))); hm.setColorAt(i, new THREE.Color(0.66, 0.52, 0.44)); });
  hm.castShadow = true; hm.computeBoundingSphere(); scene.add(hm);
}

// ---------- the peddler ----------
const peddler = makePeddler(); peddler.root.position.set(PEDDLER.x, 0, PEDDLER.z); peddler.root.rotation.y = 0.5; scene.add(peddler.root);
cols.add({ x: PEDDLER.x, z: PEDDLER.z, r: 0.5 }); cols.add({ x: PEDDLER.x + 0.95, z: PEDDLER.z - 0.97, r: 1.0 });

// ---------- particles ----------
const PMAX = 900;
const pMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), PMAX);
pMesh.frustumCulled = false;
const parts = [];
const tmpO = new THREE.Object3D(), tmpC = new THREE.Color();
for (let i = 0; i < PMAX; i++) pMesh.setColorAt(i, tmpC.set(0xffffff));
pMesh.count = 0; scene.add(pMesh);
function emit(x, y, z, n, color, o = {}) {
  for (let i = 0; i < n && parts.length < PMAX; i++) {
    const a = rand(TAU), sp = rand(o.spMin ?? 1, o.sp ?? 3);
    parts.push({
      x: x + rand(-1, 1) * (o.spread ?? 0.2), y: y + rand(0, o.spreadY ?? 0.2), z: z + rand(-1, 1) * (o.spread ?? 0.2),
      vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, vy: rand(o.upMin ?? 1, o.up ?? 4),
      life: rand(0.5, 1) * (o.life ?? 0.8), max: o.life ?? 0.8, size: (o.size ?? 0.12) * rand(0.7, 1.3),
      g: o.g ?? 12, color: Array.isArray(color) ? color[Math.floor(rand(color.length))] : color, drag: o.drag ?? 0.5,
    });
  }
}
function updateParticles(dt) {
  let n = 0;
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    p.life -= dt;
    if (p.life <= 0) { parts.splice(i, 1); continue; }
    p.vy -= p.g * dt; p.vx *= Math.exp(-p.drag * dt); p.vz *= Math.exp(-p.drag * dt);
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    if (p.y < 0.03) { p.y = 0.03; p.vy *= -0.3; p.vx *= 0.5; p.vz *= 0.5; }
  }
  for (const p of parts) {
    const s = p.size * Math.min(1, (p.life / p.max) * 2.5);
    tmpO.position.set(p.x, p.y, p.z); tmpO.scale.set(s, s, s); tmpO.rotation.set(0, p.x * 3, 0); tmpO.updateMatrix();
    pMesh.setMatrixAt(n, tmpO.matrix); pMesh.setColorAt(n, tmpC.set(p.color)); n++;
  }
  pMesh.count = n; pMesh.instanceMatrix.needsUpdate = true; if (pMesh.instanceColor) pMesh.instanceColor.needsUpdate = true;
}
// ---------- telegraphs: red marks on the ground where an attack will land ----------
const marks = [];
const markGeo = { circle: new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2), rect: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5) };
function mark(kind, x, z, o = {}) {
  const m = new THREE.Mesh(markGeo[kind], markMaterial(kind));
  m.renderOrder = 2; scene.add(m);
  const life = o.life ?? 1;
  const mk = { m, kind, life, t: 0, r: o.r ?? 1, w: o.w ?? 0.5, len: o.len ?? 2, fillT: o.fill ?? Math.max(0.1, life - 0.25) };
  setMark(mk, x, z, o.angle ?? 0); marks.push(mk); return mk;
}
function setMark(mk, x, z, angle = 0, len) {
  if (len !== undefined) mk.len = len;
  mk.m.position.set(x, 0.07, z); mk.m.rotation.y = angle;
  if (mk.kind === 'circle') mk.m.scale.setScalar(mk.r); else { mk.m.scale.set(mk.w, 1, mk.len); mk.m.material.uniforms.uLen.value = mk.len; }
}
function updateMarks(dt) {
  for (let i = marks.length - 1; i >= 0; i--) {
    const mk = marks[i]; mk.t += dt; mk.life -= dt;
    if (mk.life <= 0) { scene.remove(mk.m); mk.m.material.dispose(); marks.splice(i, 1); continue; }
    const u = mk.m.material.uniforms;
    u.uT.value = mk.t; u.uFill.value = Math.min(1, mk.t / mk.fillT); u.uFade.value = Math.min(1, mk.t * 5);
  }
}
function killMark(mk) { if (mk) mk.life = 0; }

// ---------- projectiles: arrows from goblin archers and from the ranger's bow ----------
const projectiles = [];
const pNear = [];
function shoot(from, x, z, ang, speed, dmg, owner) {
  const m = makeArrow(); m.position.set(x, 1.0, z); m.rotation.y = ang; scene.add(m);
  projectiles.push({ m, x, z, vx: Math.sin(ang) * speed, vz: Math.cos(ang) * speed, from, dmg, owner, life: 1.3, stuck: 0 });
}
function arrowBlocked(x, z) {
  for (const c of cols.near(x, z, pNear)) {
    if (c.off || c.water) continue;
    if (c.r != null) { if (Math.hypot(x - c.x, z - c.z) < c.r) return true; }
    else if (x > c.x0 && x < c.x1 && z > c.z0 && z < c.z1) return true;
  }
  return Math.abs(x) > HALF - 1 || Math.abs(z) > HALF - 1;
}
function stickArrow(p, t = 1.4) { p.stuck = t; emit(p.x, 1, p.z, 3, [0xc8b890, 0x8a6a40], { size: 0.06, life: 0.3, up: 2 }); }

const LEAF = [0x2f6a2c, 0x4a8a34, 0x6ea040, 0x8fb850], CLIP = [0x7fae4c, 0xa8c860, 0x5a8a38], DIRT = [0x8a7350, 0x6b5a3e, 0xa08a62], SPARK = [0xffffff, 0xfff2a0, 0xffd060];

// ---------- audio ----------
let ac = null;
function audio() { if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; } } if (ac.state === 'suspended') ac.resume(); return ac; }
function tone(f, d, type = 'square', v = 0.06, f2 = 0, delay = 0) {
  if (!ac) return; const t = ac.currentTime + delay, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d);
  g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(g).connect(ac.destination); o.start(t); o.stop(t + d + 0.05);
}
let noiseBuf = null;
function hiss(d, v = 0.08, freq = 1200, delay = 0, q = 0.8) {
  if (!ac) return;
  if (!noiseBuf) { noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const ch = noiseBuf.getChannelData(0); for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1; }
  const t = ac.currentTime + delay, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = noiseBuf; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  s.connect(f).connect(g).connect(ac.destination); s.start(t); s.stop(t + d + 0.05);
}
const sfx = {
  swing: () => hiss(0.14, 0.09, 2600, 0, 1.4),
  cut: () => { hiss(0.12, 0.08, 1800); tone(300, 0.06, 'triangle', 0.03, 200); },
  hit: () => { tone(220, 0.12, 'square', 0.07, 90); hiss(0.08, 0.08, 900); },
  clang: () => { tone(1400, 0.25, 'square', 0.04, 1100); tone(2100, 0.2, 'triangle', 0.04, 1800); },
  hurt: () => { tone(330, 0.2, 'sawtooth', 0.06, 110); },
  gem: () => { tone(1320, 0.07, 'square', 0.04); tone(1760, 0.12, 'square', 0.04, 0, 0.06); },
  heart: () => { tone(880, 0.08, 'triangle', 0.06); tone(1175, 0.14, 'triangle', 0.06, 0, 0.08); },
  bark: () => { tone(520, 0.06, 'sawtooth', 0.05, 380); tone(560, 0.07, 'sawtooth', 0.05, 400, 0.12); },
  chime: (k = 0) => { const f = [523, 659, 784, 1047][k % 4]; tone(f, 0.6, 'sine', 0.08); tone(f * 2, 0.4, 'sine', 0.02); },
  solve: () => [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.5, 'triangle', 0.06, 0, i * 0.1)),
  item: () => [392, 494, 587, 784].forEach((f, i) => tone(f, i === 3 ? 0.7 : 0.15, 'square', 0.05, 0, i * 0.13)),
  rumble: () => { tone(60, 1.4, 'sawtooth', 0.06, 40); hiss(1.4, 0.06, 200); },
  roar: () => { tone(140, 0.9, 'sawtooth', 0.09, 60); hiss(0.9, 0.08, 400); },
  slam: () => { tone(80, 0.4, 'square', 0.1, 40); hiss(0.35, 0.12, 300); },
  splat: () => { hiss(0.15, 0.08, 600); tone(180, 0.1, 'sine', 0.06, 60); },
  talk: () => tone(rand(500, 700), 0.035, 'square', 0.025),
  die: () => [440, 330, 247, 165].forEach((f, i) => tone(f, 0.3, 'triangle', 0.07, 0, i * 0.2)),
  parry: () => { tone(1760, 0.3, 'triangle', 0.07); tone(2640, 0.25, 'sine', 0.05, 0, 0.03); },
  roll: () => hiss(0.18, 0.07, 700, 0, 0.7),
  spin: () => { hiss(0.4, 0.1, 2200, 0, 1.2); tone(300, 0.35, 'sawtooth', 0.03, 900); },
  charge: () => tone(880, 0.15, 'square', 0.04, 1320),
  bow: () => { tone(220, 0.12, 'triangle', 0.06, 110); hiss(0.08, 0.05, 3000); },
  buzz: () => tone(rand(180, 240), 0.25, 'sawtooth', 0.03, rand(260, 320)),
  pop: () => { tone(120, 0.2, 'square', 0.07, 60); hiss(0.25, 0.1, 500); },
  empty: () => tone(200, 0.08, 'square', 0.04),
  buy: () => [880, 1320].forEach((f, i) => tone(f, 0.12, 'square', 0.05, 0, i * 0.08)),
  fanfare: () => [523, 523, 523, 698, 880, 784, 1047].forEach((f, i) => tone(f, i === 6 ? 1.0 : 0.16, 'square', 0.05, 0, [0, .14, .28, .42, .7, .98, 1.12][i])),
};

// ---------- input ----------
const keys = new Set(), pressed = new Set();
const KEYMAP = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  Space: 'attack', KeyJ: 'attack', KeyK: 'shield', ShiftLeft: 'shield', ShiftRight: 'shield', KeyE: 'act', Enter: 'act',
  KeyL: 'roll', KeyC: 'roll', AltLeft: 'roll', KeyF: 'item', KeyI: 'item', Escape: 'back',
};
addEventListener('keydown', (e) => {
  const k = KEYMAP[e.code]; if (!k) return;
  if (e.target.tagName === 'INPUT') return;
  e.preventDefault(); if (!keys.has(k)) pressed.add(k); keys.add(k); audio();
});
addEventListener('keyup', (e) => { const k = KEYMAP[e.code]; if (k) keys.delete(k); });
addEventListener('blur', () => keys.clear());
const stick = { x: 0, z: 0, id: null, ox: 0, oy: 0 };
const knob = $('knob'), stickEl = $('stick');
canvas.addEventListener('pointerdown', (e) => {
  audio();
  if (e.pointerType === 'mouse') return;
  if (e.clientX < innerWidth * 0.5 && stick.id === null) {
    stick.id = e.pointerId; stick.ox = e.clientX; stick.oy = e.clientY;
    stickEl.style.display = 'block'; stickEl.style.left = e.clientX + 'px'; stickEl.style.top = e.clientY + 'px';
    canvas.setPointerCapture(e.pointerId);
  }
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerId !== stick.id) return;
  let dx = e.clientX - stick.ox, dy = e.clientY - stick.oy; const l = Math.hypot(dx, dy), m = 46;
  if (l > m) { dx *= m / l; dy *= m / l; }
  stick.x = dx / m; stick.z = dy / m; knob.style.transform = `translate(${dx}px,${dy}px)`;
});
const endStick = (e) => { if (e.pointerId !== stick.id) return; stick.id = null; stick.x = stick.z = 0; stickEl.style.display = 'none'; knob.style.transform = ''; };
canvas.addEventListener('pointerup', endStick); canvas.addEventListener('pointercancel', endStick);
for (const b of document.querySelectorAll('#pad [data-k]')) {
  const k = b.dataset.k;
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); audio(); if (!keys.has(k)) pressed.add(k); keys.add(k); b.classList.add('down'); });
  const up = () => { keys.delete(k); b.classList.remove('down'); };
  b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('pointerleave', up);
}

// ---------- game state ----------
const G = {
  started: false, time: 0, playTime: 0, flags: {}, dialog: null, shake: 0, hitstop: 0, fade: 1, fadeTarget: 1,
  checkpoint: { ...START }, dying: 0, hurtFx: 0, flash: 0, ended: false, toldTough: false,
};
const hero = {
  ...makeHero(), x: START.x, z: START.z, r: 0.38, face: Math.PI, vx: 0, vz: 0, kx: 0, kz: 0,
  hp: 6, maxHp: 6, inv: 0, atk: 0, atkCd: 0, hits: new Set(), shield: false, walk: 0, gems: 0, key: false, cutDone: false,
  atkKind: 0, atkT: 0.22, combo: 0, sinceSwing: 9, queued: false, hold: 0, charged: false, roll: 0, rollCd: 0, rdx: 0, rdz: 1,
  shieldT: 9, draw: 0, hasBow: false, arrows: 0, maxArrows: 30, iron: false, spinA: 0, swingId: 0,
};
hero.bowMesh = makeBow(); hero.bowMesh.position.set(0, -0.46, 0.08); hero.bowMesh.rotation.x = Math.PI / 2; hero.bowMesh.visible = false; hero.armL.add(hero.bowMesh);
hero.root.position.set(hero.x, 0, hero.z); hero.root.scale.setScalar(1.2); scene.add(hero.root);
const dog = { ...makeDog(), x: START.x + 1.5, z: START.z + 1, r: 0.3, face: Math.PI, state: 'follow', t: 0, target: null, bite: 0, walk: 0, spot: null, sit: 0, barkT: 0 };
dog.root.position.set(dog.x, 0, dog.z); dog.root.scale.setScalar(1.2); scene.add(dog.root);
const dug = DIG_SPOTS.map(() => false);

// ---------- enemies ----------
const enemies = [];
function stars() {
  const g = new THREE.Group(); const m = new THREE.MeshBasicMaterial({ color: 0xffe060 });
  for (let k = 0; k < 3; k++) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.12), m); const a = k / 3 * TAU; s.position.set(Math.cos(a) * 0.35, 0, Math.sin(a) * 0.35); g.add(s); }
  g.visible = false; return g;
}
function alertMark() {
  const g = new THREE.Group(), m = new THREE.MeshBasicMaterial({ color: 0xff3a2a });
  const a = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.32, 0.1), m); a.position.y = 0.24; g.add(a);
  const b = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), m); g.add(b);
  g.visible = false; return g;
}
function spawnSlime(x, z) {
  const s = makeSlime();
  const e = { ...s, type: 'slime', x, z, r: 0.45, hp: 4, max: 4, y: 0, vy: 0, vx: 0, vz: 0, kx: 0, kz: 0, t: rand(0.5, 1.5), face: rand(TAU), flash: 0, land: 0 };
  e.root.position.set(x, 0, z); scene.add(e.root); enemies.push(e); return e;
}
function spawnBoar(x, z, boss = false) {
  const b = makeBoar(boss);
  const e = {
    ...b, type: boss ? 'boss' : 'boar', x, z, hx: x, hz: z, r: boss ? 1.45 : 0.6, hp: boss ? 24 : 6, max: boss ? 24 : 6,
    state: boss ? 'sleep' : 'wander', t: rand(1, 3), face: rand(TAU), vx: 0, vz: 0, kx: 0, kz: 0, flash: 0, walk: 0, tx: x, tz: z, dirx: 0, dirz: 0,
    stars: stars(), mark: alertMark(), hitThisCharge: false, cycles: 0,
  };
  e.stars.position.y = 1.65; e.mark.position.y = 1.9; e.root.add(e.stars, e.mark);
  e.root.position.set(x, 0, z); scene.add(e.root); enemies.push(e); return e;
}
for (const [x, z] of [[6, 42], [11, 38], [-9, 34], [-16, 14], [18, 6], [-34, -16], [30, -12], [-8, -32], [12, -42], [-52, 22], [55, 40], [-22, -46], [48, -8]]) spawnSlime(x, z);
for (const [x, z] of [[50, -34], [-58, -30], [34, 54], [-40, 44]]) spawnBoar(x, z);
const boss = spawnBoar(ARENA.x, ARENA.z - 1, true);
boss.face = 0;

// ---------- goblins, moles, wasps and the hornet matriarch ----------
function addMarks(e, y) { e.stars = stars(); e.mark = alertMark(); e.stars.position.y = y; e.mark.position.y = y + 0.3; e.root.add(e.stars, e.mark); }
function spawnGoblin(kind, x, z, camp) {
  const g = makeGoblin(kind), chief = kind === 'chief';
  const e = {
    ...g, type: kind === 'archer' ? 'archer' : 'spear', kind, x, z, hx: x, hz: z, r: chief ? 0.55 : 0.4,
    hp: chief ? 14 : kind === 'archer' ? 4 : 6, state: 'idle', t: rand(0.5, 2), face: rand(TAU), kx: 0, kz: 0, flash: 0, walk: 0,
    camp, guard: kind !== 'archer', h: chief ? 2.4 : 1.7, jabs: 0, strafe: Math.random() < 0.5 ? 1 : -1,
  };
  e.max = e.hp; addMarks(e, 1.35);
  e.root.position.set(x, 0, z); scene.add(e.root); enemies.push(e); camp?.members.push(e); return e;
}
function spawnMole(x, z) {
  const m = makeMole();
  const e = { ...m, type: 'mole', x, z, hx: x, hz: z, r: 0.45, hp: 4, max: 4, state: 'under', t: rand(1, 2), face: 0, kx: 0, kz: 0, flash: 0, under: true, h: 1.2 };
  addMarks(e, 0.95); e.root.position.set(x, 0, z); scene.add(e.root); enemies.push(e); return e;
}
function spawnHive(x, z) {
  const h = makeHive();
  const e = { ...h, type: 'hive', x, z, r: 0.55, hp: 6, max: 6, t: 1, face: 0, kx: 0, kz: 0, flash: 0, wasps: [], h: 2.0 };
  e.root.position.set(x, 0, z); scene.add(e.root); enemies.push(e); e.col = cols.add({ x, z, r: 0.5 }); return e;
}
function spawnWasp(x, z, hive, arena) {
  const w = makeWasp();
  const e = { ...w, type: 'wasp', x, z, y: 1.4, r: 0.34, hp: 1, max: 1, state: 'orbit', t: rand(1.5, 2.5), face: 0, kx: 0, kz: 0, flash: 0, ang: rand(TAU), rad: rand(2.6, 3.6), hive, arena, h: 0.5, dvx: 0, dvz: 0 };
  e.root.position.set(x, e.y, z); scene.add(e.root); enemies.push(e); hive?.wasps.push(e); return e;
}
for (const [dx, dz] of [[-2, 1], [2.5, -1.5], [0, 3]]) spawnMole(MOLEFIELD.x + dx, MOLEFIELD.z + dz);
for (const h of HIVES) { const hv = spawnHive(h.x, h.z); spawnWasp(h.x + 1, h.z, hv); spawnWasp(h.x - 1, h.z + 1, hv); }
const queen = { ...makeWasp(true), type: 'queen', x: HOLLOW.x, z: HOLLOW.z, y: 0.7, r: 1.1, hp: 28, max: 28, state: 'sleep', t: 0, face: 0, kx: 0, kz: 0, flash: 0, h: 1.6, cycles: 0, ang: 0 };
queen.stars = stars(); queen.stars.position.y = 0.45; queen.stars.scale.setScalar(0.5); queen.root.add(queen.stars);
queen.root.position.set(queen.x, queen.y, queen.z); scene.add(queen.root); enemies.push(queen);

// goblin camps: a palisade, tents, a fire, and a hoard that appears once every goblin is down
const camps = [];
function buildCamp(c, spec, contents, o) {
  const camp = { ...c, members: [], cleared: false, alerted: false };
  for (const [a0, a1] of o.arcs) for (let a = a0; a < a1; a += 0.62 / o.r) {
    const x = c.x + Math.cos(a) * o.r, z = c.z + Math.sin(a) * o.r, st = makeStake(1.1 + Math.random() * 0.5);
    st.position.set(x, 0, z); st.rotation.z = (Math.random() - 0.5) * 0.15; scene.add(st); cols.add({ x, z, r: 0.32 });
  }
  for (const [dx, dz, rot] of o.tents || []) { const t = makeTent(); t.root.position.set(c.x + dx, 0, c.z + dz); t.root.rotation.y = rot; scene.add(t.root); cols.add({ x: c.x + dx, z: c.z + dz, r: 1.1 }); }
  for (const [dx, dz] of o.platforms || []) { const pl = makePlatform(); pl.position.set(c.x + dx, 0, c.z + dz); scene.add(pl); cols.add({ x: c.x + dx, z: c.z + dz, r: 1.0 }); }
  if (o.fire) { const f = makeCampfire(); f.light.intensity = 11; f.root.position.set(c.x + o.fire[0], 0, c.z + o.fire[1]); scene.add(f.root); camp.fire = f; cols.add({ x: c.x + o.fire[0], z: c.z + o.fire[1], r: 0.7 }); }
  for (const [kind, dx, dz] of spec) spawnGoblin(kind, c.x + dx, c.z + dz, camp);
  camp.chest = makeChestAt(c.x + o.chest[0], c.z + o.chest[1], contents, true);
  camps.push(camp); return camp;
}
buildCamp(LOOKOUT, [['spear', -1.5, 1.5], ['spear', 1.8, 0.8], ['archer', 0, -3]], { gems: 25 },
  { r: 5.5, arcs: [[Math.PI * 1.05, Math.PI * 1.95]], tents: [[-2.8, -2.6, 0.4]], fire: [1.6, -1.6], chest: [-0.4, -0.6] });
buildCamp(WARCAMP, [['spear', -3, 2], ['spear', 3, 2.5], ['spear', -2, -3], ['archer', 4.5, -4], ['archer', -5, -1.5], ['chief', 0.5, -1.5]], 'bow',
  { r: 8.5, arcs: [[-Math.PI * 0.85, -Math.PI * 0.15], [Math.PI * 0.15, Math.PI * 0.85]], tents: [[-4, -5, 0.2], [4.5, 4.8, -0.4]], platforms: [[5.6, -2.4], [-5.6, 3]], fire: [-1.5, 2.6], chest: [0, -4.6] });

// ---------- pickups ----------
const pickups = [];
function drop(kind, x, z, pop = true) {
  const m = makePickup(kind); scene.add(m);
  const a = rand(TAU), s = pop ? rand(1, 2.5) : 0;
  const p = { kind, mesh: m, x, z, y: 0.4, vy: pop ? 5 : 0, vx: Math.cos(a) * s, vz: Math.sin(a) * s, t: 0, life: kind.startsWith('gem') || kind === 'heart' || kind === 'arrows' ? 22 : 1e9 };
  pickups.push(p); return p;
}
function loot(x, z, gemsChance = 0.6, heartChance = 0.25) {
  if (hero.hp < hero.maxHp && Math.random() < heartChance) drop('heart', x, z);
  if (Math.random() < gemsChance) drop(Math.random() < 0.15 ? 'gem5' : 'gem', x, z);
}

// ---------- UI: dialog, banner, goal ----------
const dlg = $('dlg'), dlgName = $('dlgName'), dlgText = $('dlgText'), banner = $('banner'), goal = $('goal');
function say(name, lines, done) {
  G.dialog = { name, lines, i: 0, shown: 0, done };
  dlg.hidden = false; dlgName.textContent = name; dlgText.textContent = '';
}
function updateDialog(dt) {
  const d = G.dialog, line = d.lines[d.i];
  if (d.shown < line.length) {
    const before = Math.floor(d.shown); d.shown = Math.min(line.length, d.shown + dt * 45);
    if (Math.floor(d.shown) > before && Math.floor(d.shown) % 3 === 0) sfx.talk();
    dlgText.textContent = line.slice(0, Math.floor(d.shown));
  }
  if (pressed.has('act') || pressed.has('attack')) {
    if (d.shown < line.length) { d.shown = line.length; dlgText.textContent = line; }
    else if (++d.i >= d.lines.length) { G.dialog = null; dlg.hidden = true; d.done?.(); }
    else { d.shown = 0; dlgText.textContent = ''; }
  }
}
let bannerT = 0;
function showBanner(title, sub = '', t = 2.8) {
  banner.innerHTML = `<b>${title}</b>${sub ? `<span>${sub}</span>` : ''}`; banner.classList.add('on'); bannerT = t;
}
function goalText() {
  const f = G.flags;
  if (G.ended) return 'Thornmeadow is safe. Wander as long as you like.';
  if (!f.talked) return 'Speak to the hermit by the campfire';
  if (!f.solved) return 'Wake the three runestones in the west';
  if (!hero.key && !f.gateOpen) return 'Open the chest in the stone circle';
  if (!f.gateOpen) return 'Unseal the shrine gate to the north';
  if (!f.bossDead) return f.bossStarted ? 'Defeat Old Thornback' : 'Enter the shrine clearing';
  if (!f.container1) return 'Claim the heart container';
  if (!f.toldHollow) return 'Tell the hermit what happened';
  if (!f.queenDead) {
    if (!hero.hasBow) return 'Take back the ranger\'s bow from the goblin warcamp (east)';
    if (!f.hollowOpen) return 'Shoot the stone eye of the Briar Hollow (south-east)';
    return f.queenStarted ? 'Defeat the Hornet Matriarch' : 'Enter the Briar Hollow';
  }
  return 'Claim the heart container';
}

// ---------- interactions ----------
const interactables = [
  {
    x: CAMP.x, z: CAMP.z, r: 2.6, y: 1.8,
    act() {
      const f = G.flags;
      if (!f.talked) {
        say('Hermit Orrin', [
          'Ah, a traveller. And a dog with better manners than most knights.',
          'Something old has woken in the shrine past the northern cliffs. The gate is sealed.',
          'The key sleeps with the old stones to the west. They sing only when all three are awake at once.',
          'Strike them quickly, one after another. And mind the slimes. They are curious, and sticky.',
        ], () => { f.talked = true; sfx.item(); });
      } else if (!f.solved) say('Hermit Orrin', ['Three stones, west of the path. Wake them together or not at all.', 'Your dog has a nose for buried things too. Follow him if he starts sniffing.']);
      else if (!f.gateOpen) say('Hermit Orrin', ['The stones sang! I heard it from here. North now, to the gate in the cliffs.']);
      else if (!f.bossDead) say('Hermit Orrin', ['Old Thornback\'s hide turns any blade. Make him charge, and let the stone do the work.', 'When he is dazed, strike.']);
      else if (!G.flags.queenDead) { G.flags.toldHollow = true; say('Hermit Orrin', [
        'Old Thornback sleeps again. But listen: the hornets of the Briar Hollow, south-east, have a queen now.',
        'The Hollow is sealed by a stone eye that blinks only at arrows. The goblins in the east warcamp stole the old ranger\'s bow.',
        'Mind their spearmen: hit them from the side, or break their guard with a heavy blow. And roll when you see red on the ground.',
        'Mira sells arrows and better gear, if you have the gems.',
      ]); }
      else say('Hermit Orrin', ['The meadow breathes easier. Thank you, friend. Sit by the fire a while.']);
    },
  },
  {
    x: PEDDLER.x, z: PEDDLER.z, r: 2.6, y: 2.1,
    act() {
      if (!G.flags.metPeddler) {
        G.flags.metPeddler = true;
        say('Mira the Peddler', ['Well met! Mira, travelling merchant. I buy nothing and sell everything.', 'Gems talk, friend. Have a look.'], openShop);
      } else say('Mira the Peddler', ['What\'ll it be?'], openShop);
    },
  },
  {
    x: GATE.x, z: GATE.z + 1.4, r: 2.6, y: 4.6,
    get on() { return !G.flags.gateOpen; },
    act() {
      if (hero.key) {
        hero.key = false; G.flags.gateOpen = true; gate.opening = true; sfx.rumble(); G.shake = 0.5;
        showBanner('The gate grinds open', 'Something stirs in the clearing beyond.');
        G.checkpoint = { x: GATE.x, z: GATE.z + 3 };
      } else say('', ['The gate is sealed with old iron. A small golden keyhole glints in the left pillar.']);
    },
  },
];
const chestActs = new Map();
function chestInteract(c) {
  if (!chestActs.has(c)) chestActs.set(c, { get x() { return c.x; }, get z() { return c.z; }, r: 1.9, y: 1.2, act() { openChest(c); } });
  return chestActs.get(c);
}
function openChest(c) {
  c.open = true;
  setTimeout(() => {
    sfx.item();
    let kind = 'gem20';
    if (c.contents === 'key') { hero.key = true; kind = 'key'; showBanner('You got the Shrine Key!', 'It is warm, and hums faintly.'); }
    else if (c.contents === 'bow') {
      hero.hasBow = true; hero.arrows = 20; kind = 'bow';
      showBanner('You got the Ranger\'s Bow!', 'Press F to shoot. Arrows knock flyers out of the sky.', 4.5);
    } else { for (let k = 0; k < c.contents.gems / 5; k++) drop('gem5', c.x, c.z); showBanner('A goblin hoard!', `${c.contents.gems} gems spill out.`); }
    const m = makePickup(kind); m.position.set(c.x, 1.2, c.z); scene.add(m); G.keyShow = { m, t: 0 };
  }, 500);
}
function nearestInteractable() {
  let best = null, bd = 1e9;
  for (const c of chests) {
    if (!c.shown || c.rise < 1 || c.open) continue;
    const d = Math.hypot(hero.x - c.x, hero.z - c.z);
    if (d < 1.9 && d < bd) { bd = d; best = chestInteract(c); }
  }
  for (const it of interactables) {
    if (it.on === false) continue;
    const d = Math.hypot(hero.x - it.x, hero.z - it.z);
    if (d < it.r && d < bd) { bd = d; best = it; }
  }
  return best;
}

// ---------- combat helpers ----------
// Returns 'none' | 'dodged' | 'parry' | 'blocked' | 'hit'.
function hurtHero(dmg, sx, sz, o = {}) {
  const r = hurtHeroInner(dmg, sx, sz, o);
  if (G.log) G.log.push(r);
  return r;
}
function hurtHeroInner(dmg, sx, sz, o) {
  if (G.dying) return 'none';
  if (hero.roll > 0.04) return 'dodged';
  if (hero.inv > 0) return 'none';
  const a = Math.atan2(sx - hero.x, sz - hero.z);
  const arc = hero.iron ? 1.65 : 1.3, win = hero.iron ? 0.3 : 0.2;
  if (!o.unblockable && hero.shield && Math.abs(wrap(a - hero.face)) < arc) {
    const fx = hero.x + Math.sin(hero.face) * 0.6, fz = hero.z + Math.cos(hero.face) * 0.6;
    if (hero.shieldT < win) {
      sfx.parry(); G.hitstop = 0.14; G.flash = 0.22; parryHex(hero);
      emit(fx, 1, fz, 16, [0xffe080, 0xffffff, 0xffc030], { size: 0.1, life: 0.45, sp: 4 });
      return 'parry';
    }
    sfx.clang(); emit(fx, 1, fz, 8, SPARK, { size: 0.08, life: 0.3 }); hitStar(fx, 1.0, fz, 0.8, 0x9fd8ff);
    hero.kx -= Math.sin(a) * 6; hero.kz -= Math.cos(a) * 6; return 'blocked';
  }
  hero.hp = Math.max(0, hero.hp - dmg); hero.inv = 1.1; G.hurtFx = 1; G.shake = Math.max(G.shake, 0.25); G.hitstop = 0.06;
  hero.kx -= Math.sin(a) * 11; hero.kz -= Math.cos(a) * 11; sfx.hurt(); hitStar(hero.x, 1.1, hero.z, 1.0, 0xff5a4a);
  hero.atk = 0; hero.charged = false; hero.hold = 0; hero.draw = 0;
  if (hero.hp <= 0) { G.dying = 2.2; sfx.die(); }
  return 'hit';
}
function flash(e, t = 0.12) { e.flash = t; }
const STAGGER = { slime: 0.4, spear: 0.3, archer: 0.45, mole: 0.3, wasp: 0.5, boar: 0.12 };
function hurtEnemy(e, dmg, sx, sz, knock = 9) {
  if (e.dead) return;
  e.hp -= dmg; flash(e); sfx.hit(); G.hitstop = Math.max(G.hitstop, 0.05); e.barT = 3;
  const a = Math.atan2(e.x - sx, e.z - sz);
  const heavy = e.type === 'boss' || e.type === 'queen' || e.type === 'hive';
  const k = heavy ? 0 : e.type === 'boar' ? knock * 0.6 : e.kind === 'chief' ? knock * 0.5 : knock;
  e.kx += Math.sin(a) * k; e.kz += Math.cos(a) * k;
  if (STAGGER[e.type] && !(e.type === 'boar' && e.state === 'charge')) e.stagger = Math.max(e.stagger || 0, STAGGER[e.type]);
  if (e.type === 'archer' && e.state === 'aim') { killMark(e.mk); e.state = 'kite'; e.t = 0.9; }
  if (e.type === 'spear' && e.state === 'windup' && e.kind !== 'chief') { killMark(e.mk); e.state = 'approach'; e.t = 0.7; }
  if (e.camp) aggro(e);
  emit(e.x, (e.y || 0) + 0.6, e.z, 6, SPARK, { size: 0.09, life: 0.3, up: 3 });
  hitStar(e.x, (e.y || 0) + (e.h || 1.6) * 0.55, e.z, heavy ? 1.6 : 1.15);
  if (e.hp <= 0) killEnemy(e);
}
const DEATH_COLORS = {
  slime: [0x3f9fb2, 0x8fd8d8, 0x2a7a8a], boar: [0x4b3326, 0x6b4a33, 0xffffff], spear: [0x7f9a5a, 0x6b4a2e, 0xffffff],
  archer: [0x7f9a5a, 0x4a5a3a, 0xffffff], mole: [0x5a4434, 0x6e5a3e, 0xe89aa8], wasp: [0xe8b830, 0x2a2218], hive: [0xb8a888, 0x9c8e72, 0x5b4130],
};
function killEnemy(e) {
  if (e.type === 'boss' || e.type === 'queen') { e.state = 'dying'; e.t = 2.2; sfx.roar(); return; }
  e.dead = true; scene.remove(e.root); killMark(e.mk); if (e.col) e.col.off = true;
  shockwave(e.x, e.z, e.type === 'wasp' ? 0.8 : 1.4, 0xffffff, 0.3, 0.22);
  emit(e.x, (e.y || 0) + 0.4, e.z, e.type === 'wasp' ? 8 : 18, DEATH_COLORS[e.type] || SPARK, { size: e.type === 'wasp' ? 0.1 : 0.16, sp: 4 });
  emit(e.x, 0.3, e.z, 10, [0xe8e8e0, 0xc8c8c0], { size: 0.25, g: -1, up: 1, life: 0.9, sp: 1.2 });
  sfx.splat();
  if (e.type === 'boar') { drop('gem5', e.x, e.z); loot(e.x, e.z, 1, 0.5); }
  else if (e.type === 'archer') { loot(e.x, e.z, 0.9, 0.3); if (hero.hasBow && Math.random() < 0.8) drop('arrows', e.x, e.z); }
  else if (e.type === 'spear') { if (e.kind === 'chief') { drop('gem20', e.x, e.z); drop('heart', e.x, e.z); } else loot(e.x, e.z, 1, 0.35); }
  else if (e.type === 'hive') { drop('gem5', e.x, e.z); drop('gem5', e.x, e.z); }
  else if (e.type === 'wasp') { if (Math.random() < 0.3) loot(e.x, e.z, 1, 0.3); }
  else loot(e.x, e.z, 0.7, 0.35);
}
// Is the hero in front of an enemy's shield?
const facing = (e, x, z, arc = 1.0) => Math.abs(wrap(Math.atan2(x - e.x, z - e.z) - e.face)) < arc;
const guarding = (e) => e.guard && (e.state === 'idle' || e.state === 'approach' || e.state === 'windup') && !(e.stagger > 0);
// Is an enemy out of the sword's reach (underground, or flying high)?
const unreachable = (e) => e.dead || e.state === 'sleep' || e.state === 'dying' || e.under || (e.y || 0) > 1.7;

// ---------- hero update ----------
const SWINGS = [
  { t: 0.22, reach: 2.0, arc: 1.45, dmg: 2, knock: 9 },
  { t: 0.22, reach: 2.0, arc: 1.45, dmg: 2, knock: 9 },
  { t: 0.3, reach: 2.4, arc: 1.1, dmg: 3, knock: 16, heavy: true, lunge: 7 },
];
const SPIN = { t: 0.42, reach: 2.6, dmg: 3, knock: 13, heavy: true };
const ROLL_T = 0.38;
function startSwing(i, ix, iz, il) {
  const sw = SWINGS[i];
  hero.combo = i; hero.atkKind = i; hero.atk = hero.atkT = sw.t; hero.hits.clear(); hero.cutDone = false; hero.queued = false;
  const id = ++hero.swingId;
  if (il > 0.2) hero.face = Math.atan2(ix, iz);
  if (sw.lunge) { hero.kx += Math.sin(hero.face) * sw.lunge; hero.kz += Math.cos(hero.face) * sw.lunge; tone(170, 0.14, 'square', 0.04, 110); }
  sfx.swing();
  slash(hero, i, () => (hero.swingId === id && hero.atk > 0 ? 1 - hero.atk / hero.atkT : 1));
}
function startSpin() {
  hero.atkKind = 'spin'; hero.atk = hero.atkT = SPIN.t; hero.hits.clear(); hero.cutDone = false; hero.charged = false; hero.hold = 0; hero.spinA = 0;
  sfx.spin(); G.shake = Math.max(G.shake, 0.1);
  const id = ++hero.swingId;
  slash(hero, 'spin', () => (hero.swingId === id && hero.atk > 0 ? 1 - hero.atk / hero.atkT : 1));
  shockwave(hero.x, hero.z, 3.0, 0xbfefff, 0.42, 0.14);
  emit(hero.x, 0.1, hero.z, 18, [0x9cbf68, 0xd8c8a0, 0xffffff], { size: 0.08, sp: 6, spMin: 4, up: 1.5, life: 0.5 });
}
function swordTip() { const v = new THREE.Vector3(0, -1.05, 0); hero.sword.localToWorld(v); return v; }
function aimAssist() {
  let best = null, bd = 1e9;
  const cands = enemies.filter((e) => !e.dead && !e.under && e.state !== 'sleep' && e.state !== 'dying');
  if (hollow.eye && !G.flags.hollowOpen) cands.push(hollow.eye);
  for (const e of cands) {
    const dx = e.x - hero.x, dz = e.z - hero.z, d = Math.hypot(dx, dz);
    if (d > 18 || Math.abs(wrap(Math.atan2(dx, dz) - hero.face)) > 0.5) continue;
    if (d < bd) { bd = d; best = e; }
  }
  if (best) hero.face = Math.atan2(best.x - hero.x, best.z - hero.z);
}
function swordStrike(e, sw) {
  const fx = Math.sin(hero.face), fz = Math.cos(hero.face);
  if (e.type === 'boss' && e.state !== 'stun') {
    sfx.clang(); emit(e.x - fx * e.r, 1.4, e.z - fz * e.r, 10, SPARK, { size: 0.09, life: 0.3 }); hitStar(e.x - fx * e.r, 1.4, e.z - fz * e.r, 1.0, 0x9fd8ff);
    hero.kx -= fx * 7; hero.kz -= fz * 7; G.hitstop = 0.04;
    if (!G.toldTough) { G.toldTough = true; showBanner('Its hide turns your blade!', 'Make it charge into stone.'); }
    return;
  }
  if (guarding(e) && facing(e, hero.x, hero.z)) {
    if (sw.heavy) {
      // a heavy blow breaks the guard
      e.state = 'broken'; e.t = 1.4; killMark(e.mk); sfx.parry(); G.hitstop = 0.08;
      emit(e.x, 1, e.z, 12, [0xc8a060, 0x7a5a32, 0xffffff], { size: 0.1, sp: 4 });
      hurtEnemy(e, 1, hero.x, hero.z, 6);
    } else {
      sfx.clang(); emit(e.x - fx * 0.4, 1, e.z - fz * 0.4, 8, SPARK, { size: 0.08, life: 0.3 }); hitStar(e.x - fx * 0.4, 1.0, e.z - fz * 0.4, 0.9, 0x9fd8ff);
      hero.kx -= fx * 6; hero.kz -= fz * 6; e.kx += fx * 2; e.kz += fz * 2; G.hitstop = 0.03;
      if (!G.toldGuard) { G.toldGuard = true; showBanner('Blocked by its shield!', 'Strike from the side, or finish a combo.'); }
    }
    return;
  }
  hurtEnemy(e, sw.dmg + (e.state === 'broken' || e.state === 'up' || e.state === 'stuck' || e.state === 'downed' ? 1 : 0), hero.x, hero.z, sw.knock);
}
function updateHero(dt) {
  let ix = (keys.has('right') ? 1 : 0) - (keys.has('left') ? 1 : 0) + stick.x;
  let iz = (keys.has('down') ? 1 : 0) - (keys.has('up') ? 1 : 0) + stick.z;
  const il = Math.hypot(ix, iz); if (il > 1) { ix /= il; iz /= il; }
  const wasShield = hero.shield;
  hero.shield = keys.has('shield') && hero.atk <= 0 && hero.roll <= 0 && hero.draw <= 0;
  if (hero.shield && !wasShield) hero.shieldT = 0;
  hero.shieldT += dt;
  // dodge roll: brief invulnerability, cancels attacks
  hero.rollCd -= dt;
  if (pressed.has('roll') && hero.rollCd <= 0 && hero.roll <= 0 && !(hero.atk > 0 && hero.atkKind === 'spin')) {
    hero.roll = ROLL_T; hero.rollCd = 0.55; hero.atk = 0; hero.charged = false; hero.hold = 0; hero.draw = 0; hero.queued = false;
    const a = il > 0.2 ? Math.atan2(ix, iz) : hero.face; hero.face = a; hero.rdx = Math.sin(a); hero.rdz = Math.cos(a); sfx.roll();
  }
  // sword: three-hit combo, hold to charge a spin
  hero.sinceSwing += dt;
  if (pressed.has('attack') && hero.roll <= 0 && hero.draw <= 0) {
    if (hero.atk > 0) { if (hero.atkKind !== 'spin' && hero.atkKind < 2) hero.queued = true; }
    else startSwing(hero.sinceSwing < 0.38 && hero.combo < 2 ? hero.combo + 1 : 0, ix, iz, il);
  }
  if (keys.has('attack') && hero.atk <= 0 && hero.roll <= 0) {
    hero.hold += dt;
    if (hero.hold > 0.5 && !hero.charged) { hero.charged = true; sfx.charge(); }
  } else if (!keys.has('attack')) {
    if (hero.charged && hero.roll <= 0 && hero.atk <= 0) startSpin();
    hero.charged = false; hero.hold = 0;
  }
  // bow
  if (pressed.has('item') && hero.roll <= 0 && hero.atk <= 0 && hero.draw <= 0) {
    if (!hero.hasBow) showBanner('No item yet', 'The goblins stole the ranger\'s bow.', 1.6);
    else if (hero.arrows <= 0) { sfx.empty(); showBanner('Out of arrows', 'The peddler sells more.', 1.4); }
    else { hero.draw = 0.26; if (il > 0.2) hero.face = Math.atan2(ix, iz); }
  }
  if (hero.draw > 0) {
    hero.draw -= dt;
    if (hero.draw <= 0) {
      aimAssist(); hero.arrows--; sfx.bow();
      shoot('hero', hero.x + Math.sin(hero.face) * 0.6, hero.z + Math.cos(hero.face) * 0.6, hero.face, 22, 2, hero);
      hero.drawRecover = 0.18;
    }
  }
  hero.drawRecover = Math.max(0, (hero.drawRecover || 0) - dt);
  if (pressed.has('act')) { const it = nearestInteractable(); if (it) it.act(); }
  // movement
  if (hero.roll > 0) {
    const p = 1 - hero.roll / ROLL_T, sp = 12.5 * (1 - p * 0.55);
    hero.vx = hero.rdx * sp; hero.vz = hero.rdz * sp; hero.roll -= dt;
    if (Math.random() < dt * 30) emit(hero.x, 0.05, hero.z, 1, DIRT, { size: 0.08, sp: 1, up: 1.5, life: 0.4 });
  } else {
    const speed = hero.shield ? 2.6 : hero.draw > 0 ? 1.5 : hero.atkKind === 'spin' && hero.atk > 0 ? 3.5 : hero.atk > 0 ? 1.8 : hero.hold > 0.15 ? 3.0 : 6.2;
    const k = Math.min(1, dt * 14);
    hero.vx += (ix * speed - hero.vx) * k; hero.vz += (iz * speed - hero.vz) * k;
    if (il > 0.15 && !hero.shield && hero.atk <= 0 && hero.draw <= 0 && hero.hold <= 0.15) {
      const target = Math.atan2(ix, iz); hero.face += wrap(target - hero.face) * Math.min(1, dt * 16);
    }
  }
  hero.x += (hero.vx + hero.kx) * dt; hero.z += (hero.vz + hero.kz) * dt;
  hero.kx *= Math.exp(-dt * 9); hero.kz *= Math.exp(-dt * 9);
  resolve(hero, cols, bushes.filter((b) => b.alive));
  hero.inv -= dt;
  // the sword hits
  if (hero.atk > 0) {
    const spin = hero.atkKind === 'spin', sw = spin ? SPIN : SWINGS[hero.atkKind];
    const fx = Math.sin(hero.face), fz = Math.cos(hero.face);
    const inArc = (x, z, r, reach = sw.reach) => {
      const dx = x - hero.x, dz = z - hero.z, d = Math.hypot(dx, dz);
      return d < reach + r && (spin || Math.abs(wrap(Math.atan2(dx, dz) - hero.face)) < sw.arc);
    };
    for (const e of enemies) {
      if (unreachable(e) || hero.hits.has(e) || !inArc(e.x, e.z, e.r)) continue;
      hero.hits.add(e); swordStrike(e, sw);
    }
    for (const b of bushes) {
      if (!b.alive || !inArc(b.x, b.z, b.r, sw.reach - 0.2)) continue;
      b.alive = false; scene.remove(b.mesh); sfx.cut();
      emit(b.x, 0.5, b.z, 16, LEAF, { size: 0.13, sp: 3, up: 4, life: 0.9 });
      loot(b.x, b.z, 0.45, 0.3);
      if (hero.hasBow && hero.arrows < 8 && Math.random() < 0.25) drop('arrows', b.x, b.z);
    }
    for (const r of runes) {
      if (hero.hits.has(r) || !inArc(r.x, r.z, r.r, 1.9)) continue;
      hero.hits.add(r); lightRune(r);
    }
    if (hollow.eye && !hero.hits.has(hollow.eye) && inArc(hollow.eye.x, hollow.eye.z, 0.5)) {
      hero.hits.add(hollow.eye); sfx.clang();
      if (!G.flags.hollowOpen) showBanner('The stone eye glares, unblinking', 'It flinches only at things from afar.', 2.2);
    }
    if (!hero.cutDone && hero.atk < hero.atkT * 0.5) {
      hero.cutDone = true;
      if (sw.heavy && !spin) {
        // the overhead chop lands: a ring of dust and a crack in the ground
        const lx = hero.x + fx * 1.9, lz = hero.z + fz * 1.9;
        shockwave(lx, lz, 1.5, 0xe8d8b0, 0.3, 0.2); cracks(lx, lz, 1.0, 1.6);
        emit(lx, 0.1, lz, 10, DIRT, { size: 0.1, sp: 3, up: 3 }); G.shake = Math.max(G.shake, 0.12);
      }
      const cut = spin ? grass.cut(hero.x, hero.z, 2.3) : grass.cut(hero.x + fx * 1.0, hero.z + fz * 1.0, sw.heavy ? 1.3 : 1.05);
      for (const t of cut) {
        emit(t.x, 0.3, t.z, 3, CLIP, { size: 0.08, sp: 2, up: 3, life: 0.6 });
        if (Math.random() < 0.06) loot(t.x, t.z, 1, 0.4);
      }
    }
    hero.atk = Math.max(0, hero.atk - dt);
    if (hero.atk <= 0) {
      hero.sinceSwing = 0;
      if (hero.queued && !spin) startSwing(hero.combo + 1, ix, iz, il);
      else if (spin) hero.combo = 0;
    }
  }
  animateHero(dt, il);
}
const nova = makeNova();
function animateHero(dt) {
  nova.set(hero.x, hero.z, clamp((hero.hold - 0.15) / 0.35, 0, 1), hero.charged, G.time);
  const R = hero.root; R.position.set(hero.x, 0, hero.z);
  const sp = Math.hypot(hero.vx, hero.vz);
  hero.walk += dt * sp * 2.3;
  const sw = hero.roll > 0 ? 0 : Math.sin(hero.walk) * Math.min(1, sp / 3);
  hero.legL.rotation.x = sw * 0.8; hero.legR.rotation.x = -sw * 0.8;
  const run = Math.min(1, sp / 6);
  let spinA = 0;
  // roll: a forward somersault about the waist
  if (hero.roll > 0) {
    const p = 1 - hero.roll / ROLL_T, th = p * TAU, c = 0.6;
    hero.body.rotation.x = th; hero.body.position.set(0, c - c * Math.cos(th) + Math.sin(p * Math.PI) * 0.15, -c * Math.sin(th));
    hero.legL.rotation.x = hero.legR.rotation.x = -1.2;
  } else {
    hero.body.rotation.x = 0;
    hero.body.position.set(0, Math.abs(Math.cos(hero.walk)) * 0.06 * Math.min(1, sp / 3), 0);
  }
  const k = hero.atk > 0 ? 1 - hero.atk / hero.atkT : 0, e = 1 - Math.pow(1 - k, 3);
  if (hero.atk > 0 && hero.atkKind === 'spin') {
    spinA = e * TAU;
    hero.armR.rotation.set(-1.5, -1.45, 0); hero.sword.rotation.x = 0; hero.torso.rotation.y = 0;
  } else if (hero.atk > 0 && hero.atkKind === 2) {
    hero.armR.rotation.set(-2.9 + e * 2.4, 0, 0); hero.sword.rotation.x = 0; hero.torso.rotation.y = 0;
  } else if (hero.atk > 0) {
    const dir = hero.atkKind === 0 ? 1 : -1;
    hero.armR.rotation.set(-1.45, dir * (-1.5 + e * 2.9), 0); hero.sword.rotation.x = 0;
    hero.torso.rotation.y = dir * (-0.4 + e * 0.8);
  } else if (hero.hold > 0.15) {
    // winding up a spin: sword drawn back, glinting when charged
    hero.armR.rotation.set(-1.3, -1.3, 0); hero.sword.rotation.x = 0; hero.torso.rotation.y = -0.35;
    if (hero.charged && Math.random() < dt * 40) { const t = swordTip(); emit(t.x, t.y, t.z, 1, [0xffffff, 0xfff2a0, 0x9fe8ff], { size: 0.07, g: 0, up: 0.3, upMin: 0, sp: 0.3, life: 0.25, spread: 0.05 }); }
  } else {
    hero.armR.rotation.set(-0.55 - sw * 0.25, 0.15, 0.1);
    hero.sword.rotation.x += (2.55 - hero.sword.rotation.x) * Math.min(1, dt * 14);
    hero.torso.rotation.y *= 0.8;
  }
  R.rotation.y = hero.face + spinA;
  // shield in front, raised while blocking; swapped for the bow while shooting
  const bow = hero.draw > 0 || hero.drawRecover > 0;
  hero.bowMesh.visible = bow; hero.shieldG.visible = !bow;
  const sg = hero.shieldG, up = hero.shield ? 1 : 0;
  sg.position.set(0.16 - up * 0.14, 0.22 + up * 0.12 + sw * 0.02, 0.27 + up * 0.13);
  sg.rotation.y = 0.6 * (1 - up);
  if (bow) { hero.armL.rotation.set(-1.5, 0, 0); hero.armR.rotation.set(-1.4, 0.5 * (hero.draw > 0 ? 1 : 0), 0); hero.sword.rotation.x = 2.55; }
  else hero.armL.rotation.set(-0.9 - up * 0.4, -0.3, 0);
  hero.torso.rotation.x = run * 0.12;
  hero.cape.rotation.x = 0.1 + run * 0.5 + Math.sin(G.time * 9 + hero.walk) * 0.07 * (0.3 + run);
  R.visible = hero.inv > 0 && hero.roll <= 0 ? Math.floor(hero.inv * 18) % 2 === 0 : true;
  if (sp > 3 && hero.roll <= 0 && Math.random() < dt * 6) emit(hero.x, 0.05, hero.z, 1, [0x9cbf68, 0x7fa24e], { size: 0.06, sp: 0.6, up: 1.2, life: 0.4 });
}

// ---------- dog ----------
function updateDog(dt) {
  dog.bite -= dt; dog.barkT -= dt;
  let tx, tz, speed = 0, want = 'follow';
  // nearest threat close to the hero
  let tgt = null, td = 1e9;
  for (const e of enemies) {
    if (e.dead || e.type === 'boss' || e.type === 'queen' || e.type === 'wasp' || e.under || e.state === 'sleep' || e.state === 'dying') continue;
    const dh = Math.hypot(e.x - hero.x, e.z - hero.z), dd = Math.hypot(e.x - dog.x, e.z - dog.z);
    if (dh < 7.5 && dd < td) { td = dd; tgt = e; }
  }
  const bossAwake = (!boss.dead && G.flags.bossStarted && boss.state !== 'dying') || (!queen.dead && G.flags.queenStarted);
  let spot = -1;
  if (!tgt && !bossAwake) DIG_SPOTS.forEach((s, i) => { if (!dug[i] && Math.hypot(s.x - hero.x, s.z - hero.z) < 8) spot = i; });
  if (dog.state === 'dig') {
    dog.t -= dt; want = 'dig';
    if (Math.random() < dt * 20) emit(dog.x + Math.sin(dog.face) * 0.4, 0.1, dog.z + Math.cos(dog.face) * 0.4, 1, DIRT, { size: 0.09, sp: 2, up: 3 });
    if (dog.t <= 0) {
      const s = DIG_SPOTS[dog.spot]; dug[dog.spot] = true; dog.state = 'follow'; sfx.bark(); sfx.solve();
      for (let k = 0; k < 4; k++) drop('gem', s.x, s.z); drop(Math.random() < 0.5 ? 'gem5' : 'heart', s.x, s.z);
      emit(s.x, 0.1, s.z, 20, DIRT, { size: 0.12, sp: 3, up: 5 });
      showBanner('Biscuit dug something up!', '', 1.8);
    }
  } else if (tgt) {
    want = 'fight'; tx = tgt.x; tz = tgt.z; speed = 8;
    if (td < tgt.r + dog.r + 0.5) {
      speed = 0;
      if (dog.bite <= 0) { dog.bite = dog.collar ? 0.75 : 1.1; hurtEnemy(tgt, dog.collar ? 2 : 1, dog.x, dog.z, 5); sfx.bark(); dog.hop = 0.25; }
    }
  } else if (spot >= 0) {
    const s = DIG_SPOTS[spot]; tx = s.x; tz = s.z; speed = 6.5; want = 'sniff';
    if (dog.barkT <= 0) { sfx.bark(); dog.barkT = 2.5; }
    if (Math.hypot(s.x - dog.x, s.z - dog.z) < 0.6) { dog.state = 'dig'; dog.t = 1.6; dog.spot = spot; }
  } else {
    const fx = Math.sin(hero.face), fz = Math.cos(hero.face);
    tx = hero.x - fx * 1.6 + fz * 1.1; tz = hero.z - fz * 1.6 - fx * 1.1;
    const d = Math.hypot(tx - dog.x, tz - dog.z);
    speed = d > 1.0 ? Math.min(10, 2 + d * 1.6) : 0;
    if (bossAwake && dog.barkT <= 0 && Math.random() < dt) { sfx.bark(); dog.barkT = 3; }
  }
  if (Math.hypot(hero.x - dog.x, hero.z - dog.z) > 26) { dog.x = hero.x - 1; dog.z = hero.z + 1; }
  let vx = 0, vz = 0;
  if (speed > 0 && tx !== undefined) {
    const dx = tx - dog.x, dz = tz - dog.z, d = Math.hypot(dx, dz) || 1;
    vx = dx / d * speed; vz = dz / d * speed;
    dog.face += wrap(Math.atan2(dx, dz) - dog.face) * Math.min(1, dt * 10);
  } else if (want === 'fight' && tgt) dog.face += wrap(Math.atan2(tgt.x - dog.x, tgt.z - dog.z) - dog.face) * Math.min(1, dt * 10);
  dog.x += vx * dt; dog.z += vz * dt;
  resolve(dog, cols);
  const sp = Math.hypot(vx, vz);
  dog.walk += dt * sp * 3.2;
  dog.sit += ((sp < 0.3 && want === 'follow' ? 1 : 0) - dog.sit) * Math.min(1, dt * 4);
  dog.root.position.set(dog.x, 0, dog.z); dog.root.rotation.y = dog.face;
  const s = Math.sin(dog.walk) * Math.min(1, sp / 3);
  dog.legs[0].rotation.x = s * 0.9; dog.legs[3].rotation.x = s * 0.9; dog.legs[1].rotation.x = -s * 0.9; dog.legs[2].rotation.x = -s * 0.9;
  dog.trunk.rotation.x = -dog.sit * 0.45; dog.trunk.position.y = 0.46 - dog.sit * 0.1;
  dog.legs[2].rotation.x -= dog.sit * 1.2; dog.legs[3].rotation.x -= dog.sit * 1.2;
  dog.hop = Math.max(0, (dog.hop || 0) - dt);
  dog.body.position.y = Math.abs(Math.sin(dog.walk)) * 0.07 * Math.min(1, sp / 3) + Math.sin((dog.hop / 0.25) * Math.PI) * 0.25;
  dog.tail.rotation.y = Math.sin(G.time * (want === 'sniff' || want === 'dig' ? 22 : 12)) * (sp > 2 ? 0.25 : 0.6);
  dog.tail.rotation.x = sp > 2 ? 0.35 : 0;
  dog.head.rotation.x = want === 'dig' || want === 'sniff' ? 0.5 + Math.sin(G.time * 18) * 0.1 : dog.sit * 0.3;
}

// ---------- enemies ----------
const nearBuf = [];
function updateEnemies(dt) {
  for (const e of enemies) {
    if (e.dead) continue;
    e.flash = Math.max(0, e.flash - dt);
    const fv = e.flash > 0 ? 1 : 0;
    for (const m of e.mats) m.emissive.setScalar(fv * 0.9);
    const dx = hero.x - e.x, dz = hero.z - e.z, dh = Math.hypot(dx, dz);
    e.barT = Math.max(0, (e.barT || 0) - dt);
    if (e.stagger > 0) {
      // flinch: knocked back, no acting for a moment
      e.stagger -= dt;
      e.x += e.kx * dt; e.z += e.kz * dt; e.kx *= Math.exp(-dt * 7); e.kz *= Math.exp(-dt * 7);
      if (e.type !== 'wasp') resolve(e, cols);
      e.root.position.x = e.x; e.root.position.z = e.z;
      e.body.rotation.x = -0.35 * Math.min(1, e.stagger * 5);
    } else {
      if (e.body) e.body.rotation.x = 0;
      switch (e.type) {
        case 'slime': updateSlime(e, dt, dx, dz, dh); break;
        case 'spear': updateSpear(e, dt, dx, dz, dh); break;
        case 'archer': updateArcher(e, dt, dx, dz, dh); break;
        case 'mole': updateMole(e, dt, dx, dz, dh); break;
        case 'wasp': updateWasp(e, dt, dx, dz, dh); break;
        case 'hive': updateHive(e, dt, dx, dz, dh); break;
        case 'queen': updateQueen(e, dt, dx, dz, dh); break;
        default: updateBoar(e, dt, dx, dz, dh);
      }
    }
    if (e.type === 'hive' || e.type === 'wasp' || e.type === 'queen' || e.under) continue;
    // keep enemies apart
    for (const o of enemies) {
      if (o === e || o.dead || o.type === 'wasp' || o.type === 'queen' || o.under) continue;
      const ox = e.x - o.x, oz = e.z - o.z, d = Math.hypot(ox, oz), m = e.r + o.r;
      if (d < m && d > 1e-4) { const p = (m - d) * 0.5; e.x += ox / d * p; e.z += oz / d * p; }
    }
  }
}
function updateSlime(e, dt, dx, dz, dh) {
  e.t -= dt;
  if (e.y <= 0 && e.t <= 0) {
    let a;
    if (dh < 9 && !G.dying) a = Math.atan2(dx, dz) + rand(-0.3, 0.3); else a = rand(TAU);
    const s = dh < 9 ? 3.4 : 1.6;
    e.vx = Math.sin(a) * s; e.vz = Math.cos(a) * s; e.vy = 5.2; e.y = 0.01; e.face = a;
    e.t = dh < 9 ? rand(0.7, 1.2) : rand(1.2, 2.6);
  }
  if (e.y > 0) {
    e.y += e.vy * dt; e.vy -= 15 * dt;
    if (e.y <= 0) { e.y = 0; e.vx = e.vz = 0; e.land = 0.25; emit(e.x, 0.05, e.z, 2, [0x7fa24e], { size: 0.06, sp: 1, up: 1, life: 0.3 }); }
  }
  e.x += (e.vx + e.kx) * dt; e.z += (e.vz + e.kz) * dt; e.kx *= Math.exp(-dt * 7); e.kz *= Math.exp(-dt * 7);
  resolve(e, cols);
  if (dh < e.r + hero.r + 0.05) {
    const r = hurtHero(1, e.x, e.z);
    const a = Math.atan2(-dx, -dz), kb = r === 'parry' ? 13 : r === 'blocked' ? 9 : 4;
    e.kx += Math.sin(a) * kb; e.kz += Math.cos(a) * kb;
    if (r === 'parry') e.stagger = 1.0;
  }
  e.land = Math.max(0, e.land - dt);
  const sq = e.y > 0 ? 1 + Math.min(0.3, e.vy * 0.06) : 1 - Math.sin(e.land / 0.25 * Math.PI) * 0.3 + Math.sin(G.time * 5 + e.x) * 0.04;
  e.root.position.set(e.x, e.y, e.z); e.root.rotation.y = e.face;
  e.body.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
}
function updateBoar(e, dt, dx, dz, dh) {
  const isBoss = e.type === 'boss', S = isBoss ? 2.3 : 1;
  const phase2 = isBoss && e.hp <= e.max / 2;
  e.t -= dt;
  let vx = 0, vz = 0, legSpeed = 0;
  e.stars.visible = e.state === 'stun'; if (e.stars.visible) e.stars.rotation.y += dt * 6;
  e.mark.visible = e.state === 'alert';
  const faceTo = (a, r = 8) => { e.face += wrap(a - e.face) * Math.min(1, dt * r); };
  switch (e.state) {
    case 'sleep':
      e.trunk.position.y = 0.62 - 0.25; e.head.rotation.x = 0.35;
      for (const l of e.legs) l.rotation.x = 1.3;
      if (Math.random() < dt * 0.8) emit(e.x + rand(-0.5, 0.5), 2.2, e.z, 1, 0xe8e8e8, { size: 0.12, g: -0.6, up: 0.6, upMin: 0.3, sp: 0.2, life: 2 });
      return animBoar(e, 0, 0, 0);
    case 'roar':
      e.trunk.position.y = 0.62; e.head.rotation.x = -0.6 + Math.sin(G.time * 30) * 0.06; G.shake = Math.max(G.shake, 0.2);
      if (e.t <= 0) { e.state = 'alert'; e.t = 1.0; }
      break;
    case 'wander':
      if (e.t <= 0) { const a = rand(TAU), r = rand(2, 7); e.tx = e.hx + Math.cos(a) * r; e.tz = e.hz + Math.sin(a) * r; e.t = rand(2, 4); }
      { const ox = e.tx - e.x, oz = e.tz - e.z, d = Math.hypot(ox, oz); if (d > 0.4) { vx = ox / d * 1.4; vz = oz / d * 1.4; faceTo(Math.atan2(ox, oz), 4); legSpeed = 1.4; } }
      if (dh < 10 && !G.dying) { e.state = 'alert'; e.t = 0.75; }
      break;
    case 'alert':
      faceTo(Math.atan2(dx, dz), 10);
      // the charge lane, drawn while it paws the ground
      if (!e.mk || e.mk.life <= 0) e.mk = mark('rect', e.x, e.z, { angle: e.face, w: e.r * 1.7, len: isBoss ? 13 : 8, life: 9, fill: Math.max(0.2, e.t) });
      setMark(e.mk, e.x, e.z, e.face);
      e.head.rotation.x = Math.sin(G.time * 24) * 0.12; legSpeed = 0;
      e.legs[0].rotation.x = Math.sin(G.time * 20) * 0.6;
      if (Math.random() < dt * 12) emit(e.x, 0.05, e.z, 1, DIRT, { size: 0.08 * S, sp: 1.5, up: 2 });
      if (e.t <= 0) {
        e.state = 'charge'; e.t = isBoss ? 2.4 : 1.3; e.dirx = Math.sin(e.face); e.dirz = Math.cos(e.face); e.hitThisCharge = false;
        if (e.mk) e.mk.life = 0.25;
        sfx.bark && tone(isBoss ? 110 : 200, 0.25, 'sawtooth', 0.05, isBoss ? 70 : 120);
      }
      break;
    case 'charge': {
      const sp = isBoss ? (phase2 ? 15 : 11.5) : 12;
      vx = e.dirx * sp; vz = e.dirz * sp; legSpeed = sp;
      if (Math.random() < dt * 30) emit(e.x - e.dirx * e.r, 0.05, e.z - e.dirz * e.r, 1, DIRT, { size: 0.1 * S, sp: 1, up: 2.5 });
      if (!e.hitThisCharge && dh < e.r + hero.r + 0.1) {
        e.hitThisCharge = true;
        const r = hurtHero(2, e.x, e.z);
        if (r === 'blocked' || r === 'parry') {
          if (!isBoss) { e.state = 'stun'; e.t = r === 'parry' ? 2.8 : 1.8; e.kx = -e.dirx * 6; e.kz = -e.dirz * 6; G.shake = 0.3; vx = vz = 0; }
          else { hero.kx += e.dirx * 14; hero.kz += e.dirz * 14; }
        }
      }
      if (e.t <= 0 && e.state === 'charge') { e.state = 'recover'; e.t = 0.8; }
      break;
    }
    case 'stun':
      killMark(e.mk);
      legSpeed = 0; e.head.rotation.x = 0.3 + Math.sin(G.time * 8) * 0.1;
      if (e.t <= 0) { e.state = 'recover'; e.t = isBoss ? 0.7 : 0.6; }
      break;
    case 'recover':
      legSpeed = 0.8; faceTo(Math.atan2(dx, dz), 3);
      if (e.t <= 0) {
        e.cycles++;
        if (isBoss && phase2 && e.cycles % 2 === 0 && enemies.filter((o) => o.type === 'slime' && !o.dead && Math.hypot(o.x - ARENA.x, o.z - ARENA.z) < ARENA.r).length < 3) {
          for (let k = 0; k < 2; k++) { const s = spawnSlime(ARENA.x + rand(-8, 8), ARENA.z + rand(-8, 8)); s.arena = true; emit(s.x, 0.3, s.z, 10, [0x3f9fb2, 0x8fd8d8], { size: 0.12 }); }
          sfx.roar();
        }
        if (isBoss || dh < 12) { e.state = 'alert'; e.t = isBoss ? (phase2 ? 0.55 : 0.85) : 0.75; } else { e.state = 'wander'; e.t = 0; }
      }
      break;
    case 'dying':
      G.shake = Math.max(G.shake, 0.3);
      for (const m of e.mats) m.emissive.setScalar(Math.floor(G.time * 14) % 2 ? 0.9 : 0);
      if (Math.random() < dt * 14) emit(e.x + rand(-1.5, 1.5), rand(0.5, 2.5), e.z + rand(-1.5, 1.5), 6, [0xffffff, 0xffe08a, 0xc9c0a6], { size: 0.18, sp: 4, up: 5 });
      e.root.position.y = -Math.max(0, 0.6 - e.t) * 1.5;
      if (e.t <= 0) {
        e.dead = true; scene.remove(e.root); G.flash = 1; sfx.slam();
        shockwave(e.x, e.z, 6, 0xfff2c0, 0.7, 0.1); cracks(e.x, e.z, 3.5, 8);
        emit(e.x, 1, e.z, 60, [0xffffff, 0xffe08a, 0x7fe8ff], { size: 0.2, sp: 7, up: 8, life: 1.2 });
        G.flags.bossDead = true; drop('container', ARENA.x, ARENA.z + 2, false).y = 1.2;
        for (let k = 0; k < 3; k++) drop('gem20', e.x, e.z);
        for (const s of enemies) if (s.arena && !s.dead) killEnemy(s);
        gate.opening = true; gate.closing = false; gateCol.off = true;
        $('bossbar').hidden = true;
      }
      return;
  }
  // move and collide
  const ox = e.x, oz = e.z;
  e.x += (vx + e.kx) * dt; e.z += (vz + e.kz) * dt; e.kx *= Math.exp(-dt * 7); e.kz *= Math.exp(-dt * 7);
  let wall = resolve(e, cols);
  if (isBoss) {
    const ax = e.x - ARENA.x, az = e.z - ARENA.z, ad = Math.hypot(ax, az), lim = ARENA.r - 1.4;
    if (ad > lim) { e.x = ARENA.x + ax / ad * lim; e.z = ARENA.z + az / ad * lim; wall = true; }
  }
  if (e.state === 'charge' && wall) {
    e.state = 'stun'; e.t = isBoss ? 2.8 : 2.0; G.shake = isBoss ? 0.6 : 0.3; sfx.slam(); G.hitstop = 0.05;
    e.kx = -e.dirx * 4; e.kz = -e.dirz * 4;
    cracks(e.x + e.dirx * e.r, e.z + e.dirz * e.r, isBoss ? 2.8 : 1.4, isBoss ? 5 : 3);
    shockwave(e.x + e.dirx * e.r, e.z + e.dirz * e.r, isBoss ? 3.2 : 1.8, 0xe8d8b0, 0.35, 0.18);
    emit(e.x + e.dirx * e.r, 0.8 * S, e.z + e.dirz * e.r, isBoss ? 26 : 12, [0x8a857a, 0x6b675f, 0xc8c2b4, 0x4a8a34], { size: 0.14 * S, sp: 4, up: 5 });
  }
  // contact damage when not charging (boss only, it's huge)
  if (isBoss && e.state !== 'charge' && e.state !== 'stun' && dh < e.r + hero.r) hurtHero(1, e.x, e.z);
  if (!isBoss && e.state !== 'charge' && e.state !== 'stun' && dh < e.r + hero.r) {
    const a = Math.atan2(dx, dz); hero.x += Math.sin(a) * 0.05; hero.z += Math.cos(a) * 0.05;
  }
  animBoar(e, legSpeed, dt);
  void ox; void oz;
}
function animBoar(e, legSpeed, dt) {
  e.walk = (e.walk || 0) + (dt || 0) * legSpeed * 2.2;
  if (e.state !== 'sleep' && e.state !== 'alert') {
    const s = Math.sin(e.walk) * Math.min(1, legSpeed / 2);
    e.legs[0].rotation.x = s * 0.8; e.legs[3].rotation.x = s * 0.8; e.legs[1].rotation.x = -s * 0.8; e.legs[2].rotation.x = -s * 0.8;
    e.trunk.position.y = 0.62 + Math.abs(Math.cos(e.walk)) * 0.05 * Math.min(1, legSpeed / 2);
    if (e.state !== 'stun' && e.state !== 'roar') e.head.rotation.x = e.state === 'charge' ? 0.25 : 0;
  }
  e.root.position.x = e.x; e.root.position.z = e.z; e.root.rotation.y = e.face;
  if (e.state === 'stun') e.root.rotation.z = Math.sin(G.time * 10) * 0.06; else e.root.rotation.z = 0;
}

// ---------- goblins ----------
function aggro(e) {
  if (!e.camp || e.camp.alerted) return;
  e.camp.alerted = true;
  for (const m of e.camp.members) if (!m.dead && m.state === 'idle') { m.state = m.type === 'archer' ? 'kite' : 'approach'; m.t = rand(0.2, 0.9); }
}
function wanderHome(e, dt, speed = 1) {
  if (e.t <= 0) { const a = rand(TAU), r = rand(0, 3); e.tx = e.hx + Math.cos(a) * r; e.tz = e.hz + Math.sin(a) * r; e.t = rand(2, 4); }
  const ox = (e.tx ?? e.x) - e.x, oz = (e.tz ?? e.z) - e.z, d = Math.hypot(ox, oz);
  if (d < 0.3) return [0, 0];
  e.face += wrap(Math.atan2(ox, oz) - e.face) * Math.min(1, dt * 4);
  return [ox / d * speed, oz / d * speed];
}
function animGoblin(e, dt, sp) {
  e.walk += dt * sp * 3;
  const s = Math.sin(e.walk) * Math.min(1, sp / 2);
  e.legL.rotation.x = s * 0.8; e.legR.rotation.x = -s * 0.8;
  e.root.position.set(e.x, 0, e.z); e.root.rotation.y = e.face;
  e.root.rotation.z = e.state === 'broken' ? Math.sin(G.time * 10) * 0.08 : 0;
  e.stars.visible = e.state === 'broken'; if (e.stars.visible) e.stars.rotation.y += dt * 6;
}
function updateSpear(e, dt, dx, dz, dh) {
  const chief = e.kind === 'chief', toHero = Math.atan2(dx, dz);
  e.t -= dt;
  let vx = 0, vz = 0;
  e.mark.visible = e.state === 'windup';
  switch (e.state) {
    case 'idle':
      [vx, vz] = wanderHome(e, dt, 0.9);
      if (dh < 9 && !G.dying) { e.state = 'approach'; e.t = 0.6; aggro(e); tone(260, 0.12, 'square', 0.04, 180); }
      break;
    case 'approach': {
      e.face += wrap(toHero - e.face) * Math.min(1, dt * 6);
      const sp = chief ? 2.9 : 2.5, radial = dh > 2.7 ? 1 : dh < 1.8 ? -0.7 : 0;
      const px = Math.cos(toHero) * e.strafe, pz = -Math.sin(toHero) * e.strafe;
      vx = (Math.sin(toHero) * radial + px * 0.45) * sp; vz = (Math.cos(toHero) * radial + pz * 0.45) * sp;
      if (Math.random() < dt * 0.4) e.strafe *= -1;
      if (dh > 18 && !e.camp?.alerted) { e.state = 'idle'; e.t = 0; }
      if (dh < 3.0 && e.t <= 0 && !G.dying) {
        e.state = 'windup'; e.t = chief ? 0.45 : 0.6; e.face = toHero;
        e.mk = mark('rect', e.x, e.z, { angle: e.face, w: 0.75, len: 3.0, life: e.t + 0.25 });
      }
      break;
    }
    case 'windup':
      if (e.mk) setMark(e.mk, e.x, e.z, e.face);
      if (e.t <= 0) { e.state = 'jab'; e.t = 0.22; e.hitDone = false; tone(320, 0.08, 'square', 0.04, 200); }
      break;
    case 'jab': {
      const fx = Math.sin(e.face), fz = Math.cos(e.face);
      vx = fx * 9; vz = fz * 9;
      if (e.mk) setMark(e.mk, e.x, e.z, e.face);
      if (!e.hitDone) {
        const along = dx * fx + dz * fz, lat = Math.abs(dx * fz - dz * fx);
        if (along > -0.3 && along < 2.1 && lat < 0.75) {
          e.hitDone = true;
          const r = hurtHero(2, e.x, e.z);
          if (r === 'parry') { e.state = 'broken'; e.t = 1.7; killMark(e.mk); e.kx = -fx * 7; e.kz = -fz * 7; break; }
          if (r === 'blocked') { e.kx = -fx * 6; e.kz = -fz * 6; vx = vz = 0; }
        }
      }
      if (e.t <= 0) {
        killMark(e.mk); e.jabs++;
        if (chief && e.jabs % 2 === 1) { e.state = 'windup'; e.t = 0.3; e.face = toHero; e.mk = mark('rect', e.x, e.z, { angle: e.face, w: 0.85, len: 3.2, life: 0.55 }); }
        else { e.state = 'recover'; e.t = chief ? 0.6 : 0.8; }
      }
      break;
    }
    case 'recover':
      e.face += wrap(toHero - e.face) * Math.min(1, dt * 2);
      if (e.t <= 0) { e.state = 'approach'; e.t = rand(0.5, 1.2); }
      break;
    case 'broken':
      if (e.t <= 0) { e.state = 'approach'; e.t = 0.6; }
      break;
  }
  e.x += (vx + e.kx) * dt; e.z += (vz + e.kz) * dt; e.kx *= Math.exp(-dt * 7); e.kz *= Math.exp(-dt * 7);
  resolve(e, cols);
  // spear and shield poses
  e.weapon.position.z = e.state === 'windup' ? -0.5 : e.state === 'jab' ? 0.55 : 0;
  e.armR.rotation.x = e.state === 'windup' ? 0.25 : e.state === 'jab' ? -0.35 : -0.1;
  if (e.shield) { const low = !guarding(e); e.shield.rotation.x = low ? 1.1 : 0; e.shield.position.y = low ? 0.02 : 0.2; }
  animGoblin(e, dt, Math.hypot(vx, vz));
}
function updateArcher(e, dt, dx, dz, dh) {
  const toHero = Math.atan2(dx, dz);
  e.t -= dt;
  let vx = 0, vz = 0;
  e.mark.visible = e.state === 'aim';
  switch (e.state) {
    case 'idle':
      [vx, vz] = wanderHome(e, dt, 0.9);
      if (dh < 12 && !G.dying) { e.state = 'kite'; e.t = rand(0.4, 1.0); aggro(e); }
      break;
    case 'kite': {
      e.face += wrap(toHero - e.face) * Math.min(1, dt * 5);
      const radial = dh < 5 ? -1.3 : dh > 10 ? 0.8 : 0;
      const px = Math.cos(toHero) * e.strafe, pz = -Math.sin(toHero) * e.strafe;
      vx = (Math.sin(toHero) * radial + px * 0.6) * 2.8; vz = (Math.cos(toHero) * radial + pz * 0.6) * 2.8;
      if (Math.random() < dt * 0.5) e.strafe *= -1;
      if (dh > 20 && !e.camp?.alerted) { e.state = 'idle'; e.t = 0; }
      if (e.t <= 0 && dh < 14 && !G.dying) { e.state = 'aim'; e.t = 0.9; e.face = toHero; e.mk = mark('rect', e.x, e.z, { angle: toHero, w: 0.14, len: Math.min(dh, 13), life: 1.0 }); }
      break;
    }
    case 'aim':
      if (e.t > 0.25) e.face = toHero;          // tracks you until the last quarter-second
      if (e.mk) setMark(e.mk, e.x, e.z, e.face, Math.min(dh, 13));
      if (e.t <= 0) {
        killMark(e.mk); sfx.bow();
        shoot('enemy', e.x + Math.sin(e.face) * 0.5, e.z + Math.cos(e.face) * 0.5, e.face, 13, 1, e);
        e.state = 'kite'; e.t = rand(1.6, 2.4);
      }
      break;
  }
  e.x += (vx + e.kx) * dt; e.z += (vz + e.kz) * dt; e.kx *= Math.exp(-dt * 7); e.kz *= Math.exp(-dt * 7);
  resolve(e, cols);
  const aiming = e.state === 'aim';
  e.armL.rotation.set(aiming ? -1.5 : -0.3, 0, 0); e.armR.rotation.set(aiming ? -1.4 : 0, aiming ? 0.5 : 0, 0);
  e.weapon.rotation.x = aiming ? Math.PI / 2 : 0;
  animGoblin(e, dt, Math.hypot(vx, vz));
}

// ---------- moles: a mound that chases you, a warning circle, then up it pops ----------
function updateMole(e, dt, dx, dz, dh) {
  e.t -= dt;
  let vx = 0, vz = 0, by = -0.85;
  e.stars.visible = e.state === 'up'; if (e.stars.visible) e.stars.rotation.y += dt * 6;
  switch (e.state) {
    case 'under':
      e.under = true;
      if (e.t <= 0 && dh < 11 && !G.dying) {
        vx = dx / dh * 3.3; vz = dz / dh * 3.3; e.face = Math.atan2(dx, dz);
        if (Math.random() < dt * 14) emit(e.x, 0.05, e.z, 1, DIRT, { size: 0.08, sp: 1, up: 1.5, life: 0.4 });
        if (dh < 0.9) { e.state = 'warn'; e.t = 0.65; e.mk = mark('circle', e.x, e.z, { r: 1.3, life: 0.7 }); tone(90, 0.5, 'sawtooth', 0.04, 70); }
      } else if (dh >= 11) [vx, vz] = wanderHome(e, dt, 1.2);
      break;
    case 'warn':
      e.mound.position.x = rand(-0.05, 0.05);
      if (Math.random() < dt * 25) emit(e.x, 0.1, e.z, 1, DIRT, { size: 0.08, sp: 1.5, up: 3 });
      if (e.t <= 0) {
        e.state = 'pop'; e.t = 0.2; e.under = false; sfx.pop(); G.shake = Math.max(G.shake, 0.15);
        emit(e.x, 0.2, e.z, 18, DIRT, { size: 0.12, sp: 3, up: 5 });
        cracks(e.x, e.z, 1.3, 4, 0x3a2a1a); shockwave(e.x, e.z, 1.7, 0xd8c098, 0.3, 0.2);
        if (Math.hypot(hero.x - e.x, hero.z - e.z) < 1.35) hurtHero(2, e.x, e.z, { unblockable: true });
      }
      break;
    case 'pop': by = -0.85 + (1 - Math.max(0, e.t) / 0.2) * 0.95; if (e.t <= 0) { e.state = 'up'; e.t = 1.9; } break;
    case 'up': by = 0.1 + Math.sin(G.time * 6) * 0.03; e.face += wrap(Math.atan2(dx, dz) - e.face) * Math.min(1, dt * 2); if (e.t <= 0) { e.state = 'dig'; e.t = 0.45; } break;
    case 'dig': by = 0.1 - (1 - Math.max(0, e.t) / 0.45) * 0.95; e.under = e.t < 0.2; if (e.t <= 0) { e.state = 'under'; e.t = 1.2; e.under = true; } break;
  }
  e.x += (vx + e.kx) * dt; e.z += (vz + e.kz) * dt; e.kx *= Math.exp(-dt * 7); e.kz *= Math.exp(-dt * 7);
  resolve(e, cols);
  e.body.position.y = by; e.body.visible = by > -0.75;
  e.mound.scale.setScalar(e.state === 'under' || e.state === 'warn' ? 1 + (e.state === 'warn' ? Math.sin(G.time * 40) * 0.08 : 0) : 0.7);
  e.root.position.set(e.x, 0, e.z); e.root.rotation.y = e.face;
}

// ---------- wasps: they circle you, buzz, then dart in ----------
function updateWasp(e, dt, dx, dz, dh) {
  e.t -= dt;
  const home = e.hive && !e.hive.dead ? e.hive : null;
  const engaged = !G.dying && (e.arena || dh < 10 || (home && Math.hypot(hero.x - home.x, hero.z - home.z) < 12));
  let tx = e.x, tz = e.z, ty = 1.25 + Math.sin(G.time * 6 + e.ang) * 0.15;
  switch (e.state) {
    case 'orbit':
      if (engaged) {
        e.ang += dt * 2.4 * (e.rad > 3 ? 1 : -1);
        tx = hero.x + Math.cos(e.ang) * e.rad + rand(-0.5, 0.5); tz = hero.z + Math.sin(e.ang) * e.rad + rand(-0.5, 0.5);
        if (e.t <= 0) { e.state = 'tell'; e.t = 0.4; sfx.buzz(); }
      } else if (home) { e.ang += dt * 1.5; tx = home.x + Math.cos(e.ang) * 1.4; tz = home.z + Math.sin(e.ang) * 1.4; ty = 1.7; }
      break;
    case 'tell':
      tx = e.x + rand(-0.08, 0.08); tz = e.z + rand(-0.08, 0.08); e.face = Math.atan2(dx, dz);
      if (Math.floor(e.t * 20) % 2 === 0) e.flash = 0.03;
      if (e.t <= 0) { e.state = 'dart'; e.t = 0.36; const d = Math.max(0.01, dh); e.dvx = dx / d * 12; e.dvz = dz / d * 12; e.hitDone = false; }
      break;
    case 'dart':
      e.x += e.dvx * dt; e.z += e.dvz * dt; ty = 1.0; tx = e.x; tz = e.z;
      if (!e.hitDone && dh < 0.7) {
        e.hitDone = true;
        const r = hurtHero(1, e.x, e.z);
        if (r === 'parry') { e.state = 'grounded'; e.t = 2.2; }
        else if (r === 'blocked') { e.state = 'orbit'; e.t = rand(1.2, 2); e.kx = -e.dvx * 0.6; e.kz = -e.dvz * 0.6; }
      }
      if (e.t <= 0 && e.state === 'dart') { e.state = 'orbit'; e.t = rand(1.6, 2.6); }
      break;
    case 'grounded':
      ty = 0.25; tx = e.x; tz = e.z;
      if (e.t <= 0) { e.state = 'orbit'; e.t = 1.5; }
      break;
  }
  if (e.state !== 'dart') { const k = Math.min(1, dt * 4); e.x += (tx - e.x) * k; e.z += (tz - e.z) * k; }
  e.x += e.kx * dt; e.z += e.kz * dt; e.kx *= Math.exp(-dt * 6); e.kz *= Math.exp(-dt * 6);
  e.y += (ty - e.y) * Math.min(1, dt * 6);
  if (e.state === 'orbit') e.face += wrap(Math.atan2(dx, dz) - e.face) * Math.min(1, dt * 6);
  e.root.position.set(e.x, e.y, e.z); e.root.rotation.y = e.face;
  const flap = e.state === 'grounded' ? Math.sin(G.time * 12) * 0.3 : Math.sin(G.time * 70) * 0.7;
  e.wings[0].rotation.z = flap; e.wings[1].rotation.z = -flap;
  e.abd.rotation.x = e.state === 'tell' ? -0.5 : Math.sin(G.time * 8) * 0.1;
}
function updateHive(e, dt, dx, dz, dh) {
  e.t -= dt; e.wasps = e.wasps.filter((w) => !w.dead);
  if (e.t <= 0 && dh < 14 && e.wasps.length < 3 && !G.dying) {
    e.t = 2.8; spawnWasp(e.x, e.z, e); sfx.buzz();
    emit(e.x, 1.2, e.z, 6, [0xb8a888, 0x9c8e72], { size: 0.08, sp: 1.5, up: 2 });
  }
  e.root.rotation.z = Math.sin(G.time * 3) * 0.02;
}

// ---------- the Hornet Matriarch: hovers out of reach, dives at a red circle, sticks fast ----------
function updateQueen(e, dt, dx, dz, dh) {
  const phase2 = e.hp <= e.max / 2;
  e.t -= dt;
  const toHero = Math.atan2(dx, dz);
  e.stars.visible = e.state === 'downed' || e.state === 'stuck'; if (e.stars.visible) e.stars.rotation.y += dt * 6;
  let ty = e.y;
  switch (e.state) {
    case 'sleep': ty = 0.7; break;
    case 'intro': ty = 3.2; e.face = toHero; if (e.t <= 0) { e.state = 'hover'; e.t = 2.2; } break;
    case 'hover': {
      e.ang += dt * (phase2 ? 1.1 : 0.8);
      const tx = hero.x + Math.cos(e.ang) * 5.5, tz = hero.z + Math.sin(e.ang) * 5.5, k = Math.min(1, dt * 1.8);
      e.x += (tx - e.x) * k; e.z += (tz - e.z) * k; ty = 3.2 + Math.sin(G.time * 2) * 0.25; e.face = toHero;
      if (e.t <= 0) {
        e.cycles++;
        const aw = enemies.filter((w) => w.type === 'wasp' && w.arena && !w.dead).length;
        if (e.cycles % 2 === 0 && aw < (phase2 ? 4 : 2)) { for (let k2 = 0; k2 < 2; k2++) spawnWasp(e.x, e.z, null, true); sfx.buzz(); }
        e.state = 'aim'; e.t = phase2 ? 0.7 : 0.95; e.tx = hero.x; e.tz = hero.z;
        e.mk = mark('circle', hero.x, hero.z, { r: 1.7, life: e.t + 0.45 });
      }
      break;
    }
    case 'aim':
      ty = 4.0; e.face = toHero;
      if (e.t > 0.3) { e.tx = hero.x; e.tz = hero.z; if (e.mk) setMark(e.mk, e.tx, e.tz); }
      if (e.t <= 0) { e.state = 'dive'; e.t = 0.32; e.sx = e.x; e.sz = e.z; e.sy = e.y; sfx.buzz(); }
      break;
    case 'dive': {
      const p = 1 - Math.max(0, e.t) / 0.32;
      e.x = e.sx + (e.tx - e.sx) * p; e.z = e.sz + (e.tz - e.sz) * p; e.y = ty = e.sy + (0.55 - e.sy) * p * p;
      if (e.t <= 0) {
        killMark(e.mk); G.shake = 0.45; sfx.slam(); emit(e.x, 0.2, e.z, 26, DIRT, { size: 0.14, sp: 5, up: 5 });
        cracks(e.x, e.z, 2.4, 5); shockwave(e.x, e.z, 2.8, 0xf0dca0, 0.4, 0.16);
        if (Math.hypot(hero.x - e.x, hero.z - e.z) < 1.8) hurtHero(2, e.x, e.z, { unblockable: true });
        e.state = 'stuck'; e.t = phase2 ? 1.5 : 2.1;
        if (!G.toldStuck) { G.toldStuck = true; showBanner('Her stinger is stuck!', 'Strike now. Arrows knock her out of the air.', 2.6); }
      }
      break;
    }
    case 'stuck': ty = 0.55; if (e.t <= 0) { e.state = 'rise'; e.t = 0.6; } break;
    case 'downed': ty = 0.5; if (e.t <= 0) { e.state = 'rise'; e.t = 0.6; } break;
    case 'rise': ty = 3.2; if (e.t <= 0) { e.state = 'hover'; e.t = phase2 ? 1.8 : 2.6; } break;
    case 'dying':
      G.shake = Math.max(G.shake, 0.3); ty = 0.5;
      for (const m of e.mats) m.emissive.setScalar(Math.floor(G.time * 14) % 2 ? 0.9 : 0);
      if (Math.random() < dt * 14) emit(e.x + rand(-1, 1), rand(0.5, 2), e.z + rand(-1, 1), 6, [0xffffff, 0xffe08a, 0xe8b830], { size: 0.16, sp: 4, up: 5 });
      if (e.t <= 0) {
        e.dead = true; scene.remove(e.root); G.flash = 1; sfx.slam();
        shockwave(e.x, e.z, 6, 0xfff2c0, 0.7, 0.1); cracks(e.x, e.z, 3.5, 8);
        emit(e.x, 1, e.z, 60, [0xffffff, 0xffe08a, 0xe8b830], { size: 0.2, sp: 7, up: 8, life: 1.2 });
        G.flags.queenDead = true; const c = drop('container', HOLLOW.x, HOLLOW.z, false); c.y = 1.2; c.final = true;
        for (let k = 0; k < 3; k++) drop('gem20', e.x, e.z);
        for (const w of enemies) if (w.arena && !w.dead) killEnemy(w);
        hollow.closing = false; hollow.opening = true; $('bossbar').hidden = true;
      }
      break;
  }
  if (e.state !== 'dive') e.y += (ty - e.y) * Math.min(1, dt * (e.state === 'downed' ? 8 : 3));
  const ax = e.x - HOLLOW.x, az = e.z - HOLLOW.z, ad = Math.hypot(ax, az), lim = HOLLOW.r - 1.6;
  if (ad > lim) { e.x = HOLLOW.x + ax / ad * lim; e.z = HOLLOW.z + az / ad * lim; }
  e.root.position.set(e.x, e.y, e.z); e.root.rotation.y = e.face;
  const flap = e.state === 'sleep' || e.state === 'downed' ? Math.sin(G.time * 10) * 0.25 : Math.sin(G.time * 50) * 0.7;
  e.wings[0].rotation.z = flap; e.wings[1].rotation.z = -flap;
  e.abd.rotation.x = e.state === 'stuck' || e.state === 'dive' ? 0.9 : Math.sin(G.time * 4) * 0.1;
}

// ---------- arrows in flight ----------
function arrowHit(e, p) {
  const sx = p.x - p.vx * 0.1, sz = p.z - p.vz * 0.1;
  if (e.type === 'queen') {
    if (e.state === 'hover' || e.state === 'aim' || e.state === 'intro' || e.state === 'rise') {
      e.state = 'downed'; e.t = e.hp <= e.max / 2 ? 2.2 : 2.8; killMark(e.mk); hurtEnemy(e, 1, sx, sz, 0);
      if (!G.toldQueen) { G.toldQueen = true; showBanner('Shot out of the sky!', 'Strike her while she is down.', 2.4); }
    } else hurtEnemy(e, 2, sx, sz, 0);
    return;
  }
  if (e.type === 'boss' && e.state !== 'stun') { sfx.clang(); return; }
  if (guarding(e) && facing(e, sx, sz, 1.1)) { sfx.clang(); emit(p.x, 1, p.z, 6, SPARK, { size: 0.07, life: 0.3 }); return; }
  hurtEnemy(e, p.dmg, sx, sz, 6);
}
function cutBush(b) {
  b.alive = false; scene.remove(b.mesh); sfx.cut();
  emit(b.x, 0.5, b.z, 16, LEAF, { size: 0.13, sp: 3, up: 4, life: 0.9 });
  loot(b.x, b.z, 0.45, 0.3);
  if (hero.hasBow && hero.arrows < 8 && Math.random() < 0.25) drop('arrows', b.x, b.z);
}
function lightRune(r) {
  if (G.flags.solved) { sfx.chime(r.idx); return; }
  r.lit = 9; sfx.chime(r.idx); emit(r.x, 1.4, r.z, 10, [0x7fe8ff, 0xd0ffff], { size: 0.1, g: -2, up: 2, life: 0.8 });
}
function openHollow() {
  G.flags.hollowOpen = true; hollow.opening = true; sfx.rumble(); sfx.solve(); G.shake = 0.4;
  hollow.eye.lid.visible = hollow.eye.pupil.visible = false; hollow.eye.shut.visible = true;
  emit(hollow.eye.x, 1.2, hollow.eye.z, 14, [0xffffff, 0xc03a2a], { size: 0.08, sp: 2, up: 3 });
  showBanner('The stone eye closes', 'The brambles of the Hollow draw back.');
}
function updateProjectiles(dt) {
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const p = projectiles[i];
    if (p.stuck > 0) { p.stuck -= dt; if (p.stuck <= 0) { scene.remove(p.m); projectiles.splice(i, 1); } continue; }
    let gone = null;
    if (p.home && !p.home.dead) {
      // a perfectly blocked arrow seeks the archer who loosed it
      const a = Math.atan2(p.home.x - p.x, p.home.z - p.z), sp = Math.hypot(p.vx, p.vz);
      p.vx = Math.sin(a) * sp; p.vz = Math.cos(a) * sp; p.m.rotation.y = a;
    }
    for (let st = 0; st < 2 && !gone; st++) {
      p.x += p.vx * dt / 2; p.z += p.vz * dt / 2;
      if (p.from === 'enemy') {
        if (Math.hypot(hero.x - p.x, hero.z - p.z) < 0.55) {
          const r = hurtHero(p.dmg, p.x - p.vx * 0.05, p.z - p.vz * 0.05);
          if (r === 'parry' && p.owner && !p.owner.dead) {
            const a = Math.atan2(p.owner.x - p.x, p.owner.z - p.z);
            p.vx = Math.sin(a) * 24; p.vz = Math.cos(a) * 24; p.from = 'hero'; p.home = p.owner; p.owner = hero; p.dmg = 4; p.life = 1.2; p.m.rotation.y = a;
            if (!G.toldReflect) { G.toldReflect = true; showBanner('Perfect block!', 'The arrow flies back at the archer.', 2); }
          } else if (r === 'parry' || r === 'blocked') { emit(p.x, 1, p.z, 5, [0xc8b890, 0x8a6a40], { size: 0.06, up: 3 }); gone = 'remove'; }
          else if (r === 'hit') gone = 'remove';
        }
      } else {
        for (const e of enemies) {
          if (e.dead || e.under || e === p.owner || e.state === 'sleep' || e.state === 'dying') continue;
          if (Math.hypot(e.x - p.x, e.z - p.z) > e.r + 0.25) continue;
          arrowHit(e, p); gone = 'remove'; break;
        }
        if (!gone && hollow.eye && !G.flags.hollowOpen && Math.hypot(hollow.eye.x - p.x, hollow.eye.z - p.z) < 0.75) { openHollow(); gone = 'remove'; }
        if (!gone) for (const b of bushes) if (b.alive && Math.hypot(b.x - p.x, b.z - p.z) < 0.6) { cutBush(b); gone = 'remove'; break; }
        if (!gone) for (const r of runes) if (Math.hypot(r.x - p.x, r.z - p.z) < 0.75) { lightRune(r); stickArrow(p); gone = 'stuck'; break; }
      }
      if (!gone && arrowBlocked(p.x, p.z)) { stickArrow(p); gone = 'stuck'; }
    }
    if (gone === 'remove') { scene.remove(p.m); projectiles.splice(i, 1); continue; }
    p.life -= dt;
    if (!gone && p.life <= 0) { p.stuck = 0.8; gone = 'stuck'; }
    p.m.position.set(p.x, gone === 'stuck' && p.life <= 0 ? 0.1 : 1.0 - Math.max(0, 0.3 - p.life) * 2, p.z);
  }
}

// ---------- the peddler's shop ----------
const SHOP = [
  { name: 'Arrows ×10', price: 10, desc: 'For the ranger\'s bow.', ok: () => hero.hasBow ? (hero.arrows < hero.maxArrows || 'Your quiver is full.') : 'You have no bow.', buy: () => { hero.arrows = Math.min(hero.maxArrows, hero.arrows + 10); } },
  { name: 'Red potion', price: 20, desc: 'Refills every heart.', ok: () => hero.hp < hero.maxHp || 'You are already hale.', buy: () => { hero.hp = hero.maxHp; } },
  { name: 'Iron shield', price: 45, once: 'iron', desc: 'Blocks a wider arc; perfect blocks come easier.', buy: () => { hero.iron = true; hero.shieldG.children[0].material.color.set(0x6e737b); hero.shieldG.children[1].material.color.set(0x3e4248); } },
  { name: 'Biscuit\'s collar', price: 30, once: 'collar', desc: 'Biscuit bites harder and faster.', buy: () => { dog.collar = true; const c = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.06, 0.2), new THREE.MeshLambertMaterial({ color: 0xc03a2a })); c.position.set(0, 0.04, 0.02); dog.head.add(c); } },
  { name: 'Heart container', price: 90, once: 'heart', desc: 'One more heart, for good.', buy: () => { hero.maxHp += 2; hero.hp = hero.maxHp; } },
];
const shopEl = $('shop');
function openShop() { G.shop = { sel: 0, msg: '' }; shopEl.hidden = false; renderShop(); }
function closeShop() { G.shop = null; shopEl.hidden = true; }
function shopState(it) {
  if (it.once && G.flags['bought_' + it.once]) return 'Sold out';
  const ok = it.ok ? it.ok() : true;
  if (ok !== true) return ok;
  if (hero.gems < it.price) return 'Not enough gems';
  return true;
}
function renderShop() {
  shopEl.innerHTML = `<div class="sh">Mira's wares <span>&#9670; ${hero.gems}</span></div>` + SHOP.map((it, i) => {
    const st = shopState(it);
    return `<button class="it${i === G.shop.sel ? ' sel' : ''}${st === true ? '' : ' no'}" data-i="${i}"><b>${it.name}</b><i>${it.price} gems</i><small>${st === true ? it.desc : st}</small></button>`;
  }).join('') + `<div class="ft">${G.shop.msg || 'W/S choose · E buy · K leave'}</div>`;
  for (const b of shopEl.querySelectorAll('[data-i]')) b.onclick = () => { G.shop.sel = +b.dataset.i; buyShop(); };
}
function buyShop() {
  const it = SHOP[G.shop.sel], st = shopState(it);
  if (st !== true) { sfx.empty(); G.shop.msg = st; renderShop(); return; }
  hero.gems -= it.price; it.buy(); if (it.once) G.flags['bought_' + it.once] = true;
  sfx.buy(); G.shop.msg = `Thank you kindly! (${it.name})`; renderShop();
}
function updateShop() {
  if (pressed.has('up')) { G.shop.sel = (G.shop.sel + SHOP.length - 1) % SHOP.length; G.shop.msg = ''; renderShop(); }
  if (pressed.has('down')) { G.shop.sel = (G.shop.sel + 1) % SHOP.length; G.shop.msg = ''; renderShop(); }
  if (pressed.has('act') || pressed.has('attack')) buyShop();
  if (pressed.has('shield') || pressed.has('back') || pressed.has('roll')) closeShop();
}

// ---------- world things ----------
function updateWorld(dt) {
  // campfire
  const fl = Math.sin(G.time * 17) * 0.5 + Math.sin(G.time * 29) * 0.3;
  camp.flames.forEach((f, i) => { f.scale.set(1 + fl * 0.08, 1 + fl * 0.18 * (i + 1) * 0.5, 1 + fl * 0.08); f.rotation.y = G.time * (i + 1); });
  camp.light.intensity = (LOOK.fireI || 16) + fl * 4; camp.halo.material.opacity = 0.75 + fl * 0.2;
  if (Math.random() < dt * 8) emit(CAMP.x + 1.6, 0.6, CAMP.z, 1, [0xffb040, 0xff7020, 0xffe080], { size: 0.07, g: -3, up: 1.5, upMin: 0.5, sp: 0.4, life: 1, spread: 0.2 });
  if (Math.random() < dt * 3) emit(CAMP.x + 1.6, 1.0, CAMP.z, 1, [0x9a9a9a, 0x7a7a7a], { size: 0.16, g: -1.2, up: 0.8, upMin: 0.3, sp: 0.3, life: 2.2, spread: 0.2 });
  hermit.hood.rotation.x = Math.sin(G.time * 1.3) * 0.04;
  // runestones
  let allLit = true;
  for (const r of runes) {
    if (!G.flags.solved) r.lit = Math.max(0, r.lit - dt);
    const on = G.flags.solved || (r.lit > 0 && (r.lit > 2.5 || Math.floor(r.lit * 8) % 2 === 0));
    r.runeMat.color.set(on ? 0x8ff4ff : 0x2a3a40);
    if (!(r.lit > 0)) allLit = false;
    if (on && Math.random() < dt * 4) emit(r.x, 1.3, r.z, 1, [0x8ff4ff, 0xffffff], { size: 0.06, g: -1.5, up: 1, upMin: 0.2, sp: 0.4, life: 1.2, spread: 0.3 });
  }
  if (allLit && !G.flags.solved) {
    G.flags.solved = true; sfx.solve(); G.shake = 0.3;
    revealChest(chest);
    showBanner('The old stones sing!', 'A chest rises from the earth.');
  }
  for (const c of chests) {
    if (c.shown && c.rise < 1) {
      c.rise = Math.min(1, c.rise + dt * 0.6);
      c.root.position.y = -1.2 + c.rise * 1.2;
      if (Math.random() < dt * 30) emit(c.x, 0.1, c.z, 1, DIRT, { size: 0.1, sp: 2.5, up: 3, spread: 0.6 });
      if (c.rise >= 1) { c.col.off = false; G.shake = 0.15; }
    }
    if (c.open) c.lid.rotation.x = Math.max(-1.9, c.lid.rotation.x - dt * 6);
  }
  // goblin camps: clear every goblin and the hoard rises
  for (const cp of camps) {
    if (!cp.cleared && cp.members.every((m) => m.dead)) {
      cp.cleared = true; revealChest(cp.chest); sfx.solve();
      showBanner(cp === camps[0] ? 'Lookout cleared!' : 'Warcamp cleared!', 'A chest rises from the trampled earth.');
    }
    if (cp.fire) { const f2 = Math.sin(G.time * 19 + cp.x) * 0.5 + Math.sin(G.time * 7.3 + cp.z) * 0.3; cp.fire.flames.forEach((fl, i) => { fl.scale.y = 1 + f2 * 0.2 * (i + 1) * 0.5; }); cp.fire.light.intensity = 11 + f2 * 3; }
  }
  peddler.person.position.y = Math.abs(Math.sin(G.time * 1.6)) * 0.03;
  // the Hollow's vine door
  if (hollow.opening) {
    hollow.open = Math.min(1, hollow.open + dt * 0.7); hollow.door.vines.position.y = -hollow.open * 2.4;
    if (Math.random() < dt * 25) emit(HOLLOW.x + rand(-2, 2), 0.1, HOLLOW.z + HOLLOW.r + 0.6, 1, LEAF, { size: 0.1, sp: 1.5, up: 2 });
    if (hollow.open >= 1) { hollow.opening = false; hollow.col.off = true; }
  }
  if (hollow.closing) {
    hollow.open = Math.max(0, hollow.open - dt * 2.5); hollow.door.vines.position.y = -hollow.open * 2.4;
    if (hollow.open <= 0) { hollow.closing = false; G.shake = 0.3; sfx.slam(); }
  }
  if (G.flags.hollowOpen && !G.flags.queenStarted && !G.flags.queenDead && Math.hypot(hero.x - HOLLOW.x, hero.z - HOLLOW.z) < HOLLOW.r - 3) {
    G.flags.queenStarted = true; hollow.closing = true; hollow.col.off = false; hollow.opening = false;
    queen.state = 'intro'; queen.t = 1.6; sfx.roar(); sfx.buzz(); G.shake = 0.5;
    G.checkpoint = { x: HOLLOW.x, z: HOLLOW.z + HOLLOW.r + 3 };
    $('bossbar').firstChild.nodeValue = 'HORNET MATRIARCH'; $('bossbar').hidden = false;
    showBanner('The Hornet Matriarch', 'Queen of the Briar Hollow', 2.4);
  }
  if (G.keyShow) {
    const k = G.keyShow; k.t += dt; k.m.position.y = 1.2 + Math.min(1, k.t) * 0.8; k.m.rotation.y = k.t * 4;
    if (k.t > 2.2) { scene.remove(k.m); G.keyShow = null; }
  }
  // gate
  if (gate.opening) {
    gate.open = Math.min(1, gate.open + dt * 0.7); gate.bars.position.y = -gate.open * 4.1;
    if (Math.random() < dt * 25) emit(GATE.x + rand(-2, 2), 0.1, GATE.z + 0.6, 1, DIRT, { size: 0.1, sp: 1.5, up: 2 });
    if (gate.open >= 1) { gate.opening = false; gateCol.off = true; }
  }
  if (gate.closing) {
    gate.open = Math.max(0, gate.open - dt * 2.5); gate.bars.position.y = -gate.open * 4.1;
    if (gate.open <= 0) { gate.closing = false; G.shake = 0.3; sfx.slam(); }
  }
  // boss trigger
  if (G.flags.gateOpen && !G.flags.bossStarted && !G.flags.bossDead && hero.z < GATE.z - 4) {
    G.flags.bossStarted = true; gate.closing = true; gateCol.off = false; gate.opening = false;
    boss.state = 'roar'; boss.t = 1.6; sfx.roar(); G.shake = 0.6;
    $('bossbar').firstChild.nodeValue = 'OLD THORNBACK'; $('bossbar').hidden = false;
    showBanner('Old Thornback', 'Guardian of the shrine', 2.4);
  }
  // pickups
  for (let i = pickups.length - 1; i >= 0; i--) {
    const p = pickups[i]; p.t += dt;
    if (p.vy || p.y > 0.4) {
      p.vy -= 16 * dt; p.y += p.vy * dt; p.x += p.vx * dt; p.z += p.vz * dt;
      if (p.y <= 0.4) { p.y = 0.4; p.vy = Math.abs(p.vy) > 2 ? -p.vy * 0.35 : 0; p.vx *= 0.5; p.vz *= 0.5; }
    }
    const d = Math.hypot(hero.x - p.x, hero.z - p.z);
    if (p.t > 0.4 && d < 2.2 && p.kind !== 'container') { p.x += (hero.x - p.x) * dt * 8; p.z += (hero.z - p.z) * dt * 8; }
    p.mesh.position.set(p.x, p.y + Math.sin(p.t * 3) * 0.08 + 0.1, p.z); p.mesh.rotation.y = p.t * 2.5;
    p.mesh.visible = p.life - p.t > 4 || Math.floor(p.t * 10) % 2 === 0;
    if ((p.t > 0.4 && d < 0.75) || (p.kind === 'container' && d < 1.2)) {
      scene.remove(p.mesh); pickups.splice(i, 1);
      if (p.kind === 'heart') { hero.hp = Math.min(hero.maxHp, hero.hp + 2); sfx.heart(); }
      else if (p.kind === 'arrows') { hero.arrows = Math.min(hero.maxArrows, hero.arrows + 5); sfx.gem(); }
      else if (p.kind === 'container') {
        hero.maxHp += 2; hero.hp = hero.maxHp; sfx.fanfare();
        emit(hero.x, 1.5, hero.z, 40, [0xff6080, 0xffe08a, 0xffffff], { size: 0.12, sp: 3, up: 6 });
        if (p.final) {
          G.ended = true;
          setTimeout(() => { $('endTime').textContent = fmtTime(G.playTime); $('endGems').textContent = hero.gems; $('end').hidden = false; }, 1600);
          showBanner('Heart Container!', 'Your life grows by one heart.', 3.5);
        } else { G.flags.container1 = true; showBanner('Heart Container!', 'The hermit will want to hear about this.', 3.5); }
      } else { hero.gems += p.kind === 'gem20' ? 20 : p.kind === 'gem5' ? 5 : 1; sfx.gem(); emit(p.x, p.y, p.z, 4, SPARK, { size: 0.06, life: 0.3, up: 2 }); }
      continue;
    }
    if (p.t > p.life) { scene.remove(p.mesh); pickups.splice(i, 1); }
  }
}
const fmtTime = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// ---------- death and respawn ----------
function respawn() {
  hero.x = G.checkpoint.x; hero.z = G.checkpoint.z; hero.hp = hero.maxHp; hero.inv = 1.5; hero.kx = hero.kz = hero.vx = hero.vz = 0; hero.face = Math.PI;
  dog.x = hero.x + 1; dog.z = hero.z + 1;
  if (G.flags.bossStarted && !G.flags.bossDead) {
    G.flags.bossStarted = false; boss.hp = boss.max; boss.state = 'sleep'; boss.x = ARENA.x; boss.z = ARENA.z - 1; boss.cycles = 0; boss.face = 0;
    for (const s of enemies) if (s.arena && !s.dead) { s.dead = true; scene.remove(s.root); }
    gate.closing = false; gate.opening = true; $('bossbar').hidden = true;
  }
  if (G.flags.queenStarted && !G.flags.queenDead) {
    G.flags.queenStarted = false; queen.hp = queen.max; queen.state = 'sleep'; queen.x = HOLLOW.x; queen.z = HOLLOW.z; queen.y = 0.7; queen.cycles = 0;
    killMark(queen.mk);
    for (const w of enemies) if (w.arena && !w.dead) { w.dead = true; scene.remove(w.root); }
    hollow.closing = false; hollow.opening = true; $('bossbar').hidden = true;
  }
  for (const mk of marks) mk.life = 0;
  showBanner('You wake up...', 'Biscuit licks your face.', 2);
}

// ---------- HUD (drawn at the game's own pixel size) ----------
const HEART = ['0110110', '1111111', '1111111', '0111110', '0011100', '0001000'];
const GEM = ['00100', '01110', '11011', '11111', '01110', '00100'];
const KEY = ['0110000', '1001111', '0110101'];
const BOW = ['0110000', '1001000', '1000100', '1000010', '1000100', '1001000', '0110000'];
const DIG = ['111101101101111', '010110010010111', '111001111100111', '111001111001111', '101101111001001', '111100111001111', '111100111101111', '111001001001001', '111101111101111', '111101111001111'];
function sprite(rows, x, y, color, outline = '#141a10', split = -1, color2 = null) {
  hud.fillStyle = outline;
  rows.forEach((r, j) => { for (let i = 0; i < r.length; i++) if (r[i] === '1') hud.fillRect(x + i - 1, y + j - 1, 3, 3); });
  rows.forEach((r, j) => { for (let i = 0; i < r.length; i++) if (r[i] === '1') { hud.fillStyle = split >= 0 && i >= split ? color2 : color; hud.fillRect(x + i, y + j, 1, 1); } });
}
function digits(n, x, y, color = '#f4f0dc') {
  const s = String(n);
  for (let c = 0; c < s.length; c++) {
    const g = DIG[+s[c]];
    for (let j = 0; j < 5; j++) for (let i = 0; i < 3; i++) if (g[j * 3 + i] === '1') { hud.fillStyle = '#141a10'; hud.fillRect(x + c * 4 + i - 1, y + j - 1, 3, 3); }
    for (let j = 0; j < 5; j++) for (let i = 0; i < 3; i++) if (g[j * 3 + i] === '1') { hud.fillStyle = color; hud.fillRect(x + c * 4 + i, y + j, 1, 1); }
  }
}
const proj = new THREE.Vector3();
function toScreen(x, y, z) { proj.set(x, y, z).project(camera); return [Math.round(((proj.x * 0.5 + 0.5) * (W * FINE + 2 * MARGIN) - MARGIN - post.material.uniforms.uOff.value.x) / FINE), Math.round(((-proj.y * 0.5 + 0.5) * (H * FINE + 2 * MARGIN) - MARGIN + post.material.uniforms.uOff.value.y) / FINE)]; }
function drawHud() {
  hud.clearRect(0, 0, W, H);
  if (!G.started) return;
  for (let k = 0; k < hero.maxHp / 2; k++) {
    const v = hero.hp - k * 2, x = 6 + k * 9, y = 6;
    if (v >= 2) sprite(HEART, x, y, '#e8443a'); else if (v === 1) sprite(HEART, x, y, '#e8443a', '#141a10', 4, '#4a1a16'); else sprite(HEART, x, y, '#4a1a16');
  }
  for (let k = 0; k < Math.floor(hero.maxHp / 2); k++) { const v = hero.hp - k * 2; if (v >= 1) { hud.fillStyle = '#ffb0a0'; hud.fillRect(7 + k * 9, 7, 1, 1); } }
  sprite(GEM, 6, 16, '#' + new THREE.Color(LOOK.gems[0]).getHexString()); hud.fillStyle = '#ffffff'; hud.fillRect(8, 17, 1, 1);
  digits(hero.gems, 14, 16);
  let row = 26;
  if (hero.hasBow) { sprite(BOW, 6, row - 1, '#c8955a'); digits(hero.arrows, 14, row, hero.arrows ? '#f4f0dc' : '#e8443a'); row += 9; }
  if (hero.key) sprite(KEY, 6, row, '#ffd34a');
  // health bars over enemies you have hurt
  for (const e of enemies) {
    if (e.dead || e.type === 'boss' || e.type === 'queen' || !(e.barT > 0) || e.hp >= e.max) continue;
    const [sx, sy] = toScreen(e.x, (e.y || 0) + (e.h || 1.6), e.z), w = 12, f = Math.max(0, e.hp) / e.max;
    hud.fillStyle = '#141a10'; hud.fillRect(sx - w / 2 - 1, sy - 1, w + 2, 4);
    hud.fillStyle = '#4a1a16'; hud.fillRect(sx - w / 2, sy, w, 2);
    hud.fillStyle = '#e8443a'; hud.fillRect(sx - w / 2, sy, Math.ceil(w * f), 2);
  }
  // charge meter for the spin attack
  if (hero.hold > 0.15) {
    const [sx, sy] = toScreen(hero.x, 2.6, hero.z), f = Math.min(1, hero.hold / 0.5);
    hud.fillStyle = '#141a10'; hud.fillRect(sx - 7, sy - 1, 14, 4);
    hud.fillStyle = hero.charged ? (Math.floor(G.time * 12) % 2 ? '#ffffff' : '#9fe8ff') : '#ffd34a'; hud.fillRect(sx - 6, sy, Math.round(12 * f), 2);
  }
  // interaction marker
  const it = !G.dialog && nearestInteractable();
  if (it) {
    const [sx, sy] = toScreen(it.x, it.y ?? 1.8, it.z), b = Math.round(Math.sin(G.time * 6) * 1.5);
    sprite(['1111111', '0111110', '0011100', '0001000'], sx - 3, sy - 6 + b, '#ffffff');
  }
  // boss health
  const B = activeBoss();
  if (B) {
    const w = Math.min(120, W - 40), x = Math.round((W - w) / 2), y = H - 12, vul = B.state === 'stun' || B.state === 'stuck' || B.state === 'downed';
    hud.fillStyle = '#141a10'; hud.fillRect(x - 1, y - 1, w + 2, 6);
    hud.fillStyle = '#4a1a16'; hud.fillRect(x, y, w, 4);
    hud.fillStyle = vul ? '#ffd060' : '#c83a2a'; hud.fillRect(x, y, Math.round(w * Math.max(0, B.hp) / B.max), 4);
    hud.fillStyle = 'rgba(255,255,255,0.35)'; hud.fillRect(x, y, Math.round(w * Math.max(0, B.hp) / B.max), 1);
  }
}

function activeBoss() {
  if (G.flags.bossStarted && !G.flags.bossDead && !boss.dead) return boss;
  if (G.flags.queenStarted && !G.flags.queenDead && !queen.dead) return queen;
  return null;
}
// ---------- camera ----------
const cam = { x: START.x, z: START.z, zoom: 1 };
addEventListener('wheel', (e) => { cam.zoom = clamp(cam.zoom * (e.deltaY > 0 ? 1.08 : 0.93), 0.6, 1.6); }, { passive: true });
const k0 = (dt) => 1 - Math.exp(-dt * 2);
function updateCamera(dt) {
  let tx = hero.x + Math.sin(hero.face) * 1.2, tz = hero.z + Math.cos(hero.face) * 0.8;
  const B = activeBoss(), fight = !!B;
  if (fight) { tx = tx * 0.5 + B.x * 0.5; tz = tz * 0.5 + B.z * 0.5 + 1.5; }
  cam.fz = (cam.fz ?? 1) + ((fight ? 1.18 : 1) - (cam.fz ?? 1)) * k0(dt);
  const k = 1 - Math.exp(-dt * 5);
  cam.x += (tx - cam.x) * k; cam.z += (tz - cam.z) * k;
  const s = G.shake > 0 ? G.shake * 0.6 : 0;
  const ox = rand(-s, s), oz = rand(-s, s);
  const D = 23 * cam.zoom * cam.fz;   // closer than it used to be (33): the references are framed tight
  frameCamera(camera, D, (W * FINE + 2 * MARGIN) / (H * FINE + 2 * MARGIN));
  camera.position.set(cam.x + ox, D * TILT[0], cam.z + D * TILT[1] + oz);
  camera.lookAt(cam.x + ox, 0, cam.z + oz);
  const off = snapCamera(camera, H * FINE + 2 * MARGIN); post.material.uniforms.uOff.value.set(off[0], off[1]); U.uPix.value.set(off[2], off[3]);
  snapShadow(sun, cam.x, cam.z, SUN_DIR);
  lantern.position.set(hero.x, 2.4, hero.z);
  U.uPlayer.value.set(hero.x, 0, hero.z);
}

// ---------- mood: weather, mist, dust devils, firelight, sun shafts, blowing leaves ----------
const QM = new URLSearchParams(location.search);
const WX = { rain: QM.has('rain') ? 1 : 0, target: QM.has('rain') ? 1 : 0, next: QM.has('rain') ? 1e9 : rand(140, 200), audio: null };
const mist = makeMist(), rainFx = makeRain(), devilFx = makeDustDevil();
const devil = { active: false, t: 0, life: 0, x: 0, z: 0, vx: 0, vz: 0, next: QM.has('devil') ? 2 : rand(40, 70) };
const glows = [glowPool(CAMP.x + 1.6, CAMP.z, 6.5), ...camps.map((c) => glowPool(c.fire.root.position.x, c.fire.root.position.z, 5.5))];
const shafts = [[-14, 84], [18, 80], [-86, 30], [86, -8], [-84, -42], [-6, -96], [HOLLOW.x - 4, HOLLOW.z - 3], [40, -60], [-40, 72]]
  .map(([x, z]) => makeShaft(x, z, SUN_DIR));
function rainAudio(amount) {
  if (!ac) return;
  if (!WX.audio) {
    if (!noiseBuf) hiss(0.01, 0.0001);
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noiseBuf; s.loop = true; f.type = 'lowpass'; f.frequency.value = 1800; g.gain.value = 0;
    s.connect(f).connect(g).connect(ac.destination); s.start(); WX.audio = g;
  }
  WX.audio.gain.setTargetAtTime(amount * 0.05, ac.currentTime, 0.4);
}
function updateMood(dt) {
  // weather: long clear spells, short showers
  WX.next -= dt;
  if (WX.next <= 0) { WX.target = WX.target ? 0 : 1; WX.next = WX.target ? rand(45, 70) : rand(150, 240); }
  WX.rain += (WX.target - WX.rain) * Math.min(1, dt * 0.25);
  U.uRain.value = WX.rain;
  sun.intensity = LOOK.sunI * (1 - 0.5 * WX.rain); hemi.intensity = LOOK.hemi * (1 - 0.15 * WX.rain);   // each look's own light, not one shared level
  rainFx.update(dt, cam.x, cam.z, WX.rain, [U.uWind.value.x, U.uWind.value.y], (x, z) => emit(x, 0.05, z, 1, [0xc8d8e0, 0xa8b8c0], { size: 0.05, sp: 0.6, up: 1.2, life: 0.22 }));
  rainAudio(WX.rain);
  // wind turns slowly
  const wa = 0.52 + Math.sin(G.time * 0.013) * 0.5;
  U.uWind.value.set(Math.cos(wa), Math.sin(wa));
  // mist breathes, thicker in the rain
  mist.update(cam.x, cam.z, clamp(0.35 + 0.3 * Math.sin(G.time / 70) + 0.4 * WX.rain, 0, 1));
  // fires flicker their light pools
  glows.forEach((g, i) => g.set(0.78 + Math.sin(G.time * 3.1 + i) * 0.04 + Math.sin(G.time * 7.3 + i * 2) * 0.02));
  // sun shafts in clear weather, gently breathing
  shafts.forEach((s, i) => s.update((1 - WX.rain) * (0.55 + 0.45 * Math.sin(G.time * 0.21 + i * 1.7)) * (Math.hypot(s.base.x - cam.x, s.base.z - cam.z) < 40 ? 1 : 0)));
  // leaves on the wind, more in gusts
  if (Math.random() < dt * (1.5 + 2.5 * WX.rain)) {
    const wx = U.uWind.value.x, wz = U.uWind.value.y;
    parts.push({ x: cam.x - wx * 14 + rand(-12, 12), y: rand(1.5, 4), z: cam.z - wz * 14 + rand(-10, 10), vx: wx * rand(3, 5), vz: wz * rand(3, 5), vy: 0,
      life: 5, max: 5, size: 0.09, g: 0.25, color: [0x8fb850, 0xc8a040, 0x6ea040][Math.floor(rand(3))], drag: 0 });
  }
  // the occasional dust devil, wandering across the meadow in fair weather
  const fair = !activeBoss() && WX.rain < 0.2;
  if (!devil.active) {
    devil.next -= dt;
    if (devil.next <= 0 && fair) {
      const a = rand(TAU), d = QM.has('devil') ? 5 : rand(14, 20);
      devil.x = hero.x + Math.cos(a) * d; devil.z = hero.z + Math.sin(a) * d;
      const b = Math.atan2(hero.x - devil.x, hero.z - devil.z) + rand(-0.6, 0.6);
      devil.vx = Math.sin(b) * 2.2; devil.vz = Math.cos(b) * 2.2; devil.t = 0; devil.life = rand(20, 28); devil.active = true;
    }
    U.uDevil.value.z = 0; devilFx.set(0, 0, 0, G.time);
  } else {
    devil.t += dt;
    devil.vx += Math.sin(G.time * 0.7) * dt * 0.8; devil.vz += Math.cos(G.time * 0.53) * dt * 0.8;
    devil.x += devil.vx * dt; devil.z += devil.vz * dt;
    const a = Math.min(1, devil.t / 2, (devil.life - devil.t) / 3) * (fair ? 1 : 0.3);
    if (devil.t > devil.life || Math.hypot(devil.x - POND.x, devil.z - POND.z) < POND.r + 1) devil.t = Math.max(devil.t, devil.life - 3) + dt * 4;
    if (devil.t > devil.life) { devil.active = false; devil.next = rand(60, 110); }
    U.uDevil.value.set(devil.x, devil.z, a * 0.9, 3.4);
    devilFx.set(devil.x, devil.z, a, G.time);
    if (Math.random() < dt * 30 * a) {
      const ang = rand(TAU), r = rand(0.3, 1.2);
      parts.push({ x: devil.x + Math.cos(ang) * r, y: rand(0.1, 0.6), z: devil.z + Math.sin(ang) * r, vx: -Math.sin(ang) * 4 + devil.vx, vz: Math.cos(ang) * 4 + devil.vz, vy: rand(2, 4),
        life: rand(0.8, 1.6), max: 1.6, size: rand(0.05, 0.1), g: -0.5, color: [0xb8a880, 0x9cbf68, 0xc8b890][Math.floor(rand(3))], drag: 1.5 });
    }
    const dh = Math.hypot(hero.x - devil.x, hero.z - devil.z);
    if (dh < 2 && a > 0.3) { hero.kx += (-(hero.z - devil.z) / dh) * dt * 12; hero.kz += ((hero.x - devil.x) / dh) * dt * 12; }
  }
}

// ---------- main loop ----------
let last = performance.now();
const DT_CAP = +(new URLSearchParams(location.search).get('dtcap') || 0.05);
function frame(now) {
  requestAnimationFrame(frame);
  let dt = clamp((now - last) / 1000, 0, DT_CAP); last = now;
  G.time += dt; U.uTime.value = G.time;
  if (G.hitstop > 0) { G.hitstop -= dt; dt *= 0.05; }
  if (G.started) {
    if (G.dialog) updateDialog(dt);
    else if (G.shop) updateShop();
    else if (G.dying > 0) {
      G.dying -= dt;
      hero.root.rotation.z = Math.min(1.4, hero.root.rotation.z + dt * 3);
      G.fade = clamp(G.dying / 1.2, 0, 1);
      if (G.dying <= 0) { hero.root.rotation.z = 0; respawn(); }
    } else {
      G.playTime += dt;
      G.fade = Math.min(1, G.fade + dt * 1.5);
      updateHero(dt); updateDog(dt); updateEnemies(dt); updateProjectiles(dt);
    }
    updateWorld(dt); updateMood(dt);
  }
  updateParticles(dt); updateMarks(dt); updateVfx(dt);
  G.shake = Math.max(0, G.shake - dt * 1.5); G.hurtFx = Math.max(0, G.hurtFx - dt * 3); G.flash = Math.max(0, G.flash - dt * 2);
  if (bannerT > 0) { bannerT -= dt; if (bannerT <= 0) banner.classList.remove('on'); }
  goal.textContent = G.started ? goalText() : '';
  updateCamera(dt);
  post.material.uniforms.uFade.value = G.fade;
  post.material.uniforms.uHurt.value = G.hurtFx;
  post.material.uniforms.uFlash.value = G.flash;
  renderer.setRenderTarget(rt); renderer.render(scene, camera);
  renderer.setRenderTarget(null); renderer.render(postScene, postCam);
  drawHud();
  pressed.clear();
}

// ---------- title ----------
const title = $('title');
function start() {
  if (G.started) return;
  G.started = true; audio(); title.classList.add('gone'); setTimeout(() => title.remove(), 900);
  showBanner('Thornmeadow', 'Speak to the hermit by the fire', 3);
}
addEventListener('keydown', start, { once: false });
title.addEventListener('pointerdown', start);
$('endClose').addEventListener('click', () => { $('end').hidden = true; });
$('loading').remove();
requestAnimationFrame(frame);
// ?start skips the title; ?at=x,z drops you somewhere; ?debug exposes state for testing.
const Q = new URLSearchParams(location.search);
if (Q.has('at')) { const [x, z] = Q.get('at').split(',').map(Number); hero.x = cam.x = x; hero.z = cam.z = z; dog.x = x + 1.5; dog.z = z + 1; }
if (Q.has('start')) start();
if (Q.has('debug')) window.TM = { G, hero, dog, enemies, boss, runes, chest, gate, keys, pressed, grass, cam, renderer, rt, scene, camera, THREE, post, sun, hemi, bushes, WX, devil, queen, camps, chests, hollow, projectiles, marks, SHOP, hurtHero };

// \ flips between hi-res and the chunky pixel look, ?res=pixel (reloads: the renderer is set up at load)
addEventListener('keydown', (e) => {
  if (e.code !== 'Backslash') return;
  location.search = nextLookSearch();
});
// [ and ] flip through the art-direction looks (reloads, since the world is baked at load)
addEventListener('keydown', (e) => {
  if (e.code !== 'BracketRight' && e.code !== 'BracketLeft') return;
  const q = new URLSearchParams(location.search), i = LOOK_NAMES.indexOf(q.get('look') || LOOK_NAMES.find((n) => LOOKS_DEFAULT === n));
  q.set('look', LOOK_NAMES[(i + (e.code === 'BracketRight' ? 1 : LOOK_NAMES.length - 1)) % LOOK_NAMES.length]); location.search = q.toString();
});
