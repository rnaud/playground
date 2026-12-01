// Thornmeadow Survivors — survive the night in the meadow. You move; your weapons fire on their own.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  HALF, START, POND, U, Colliders, resolve, patch,
  buildGround, buildGrass, buildFlowers, buildProps, buildBushes,
} from '../world.js?v=20261201e';
import { makeHero, makeDog, makeSlime, makeBoar, makeGoblin, makeWasp, makeArrow, makePickup } from '../actors.js?v=20261201e';
import { initVfx, updateVfx, slash, shockwave, cracks, hitStar, markMaterial, makeMist, bolt, makeNova } from '../vfx.js?v=20261201e';

const $ = (id) => document.getElementById(id);
const canvas = $('scene'), hudC = $('hud'), hud = hudC.getContext('2d');
const TAU = Math.PI * 2;
const wrap = (a) => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const RUN_LENGTH = 15 * 60;

// ---------- renderer: draw small, show big (same look as the adventure) ----------
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(1);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x2d4a26);
const camera = new THREE.PerspectiveCamera(30, 16 / 9, 5, 220);
const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter });
const post = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
  uniforms: {
    tDiffuse: { value: rt.texture }, uRes: { value: new THREE.Vector2(4, 4) }, uFade: { value: 1 }, uHurt: { value: 0 }, uFlash: { value: 0 },
    uSat: { value: 0.9 }, uGain: { value: new THREE.Vector3(1.08, 1.04, 1.06) }, uLift: { value: new THREE.Vector3(0.012, 0.01, 0.008) }, uNight: { value: 0 },
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform vec2 uRes; uniform float uFade, uHurt, uFlash, uSat, uNight; uniform vec3 uGain, uLift; varying vec2 vUv;
    void main(){
      vec2 px = 1.0 / uRes;
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      float b = smoothstep(0.28, 0.5, vUv.y - 0.5) + smoothstep(0.38, 0.5, 0.5 - vUv.y) * 0.5;
      if (b > 0.0) {
        vec3 s = c;
        s += texture2D(tDiffuse, vUv + vec2(px.x, 0.0)).rgb + texture2D(tDiffuse, vUv - vec2(px.x, 0.0)).rgb;
        s += texture2D(tDiffuse, vUv + vec2(0.0, px.y)).rgb + texture2D(tDiffuse, vUv - vec2(0.0, px.y)).rgb;
        s += texture2D(tDiffuse, vUv + px).rgb + texture2D(tDiffuse, vUv - px).rgb;
        s += texture2D(tDiffuse, vUv + vec2(px.x, -px.y)).rgb + texture2D(tDiffuse, vUv + vec2(-px.x, px.y)).rgb;
        c = mix(c, s / 9.0, b);
      }
      c = mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      c = mix(vec3(l), c, uSat * (1.0 - 0.35 * uNight)) * uGain + uLift;
      c *= mix(vec3(1.0), vec3(0.82, 0.9, 1.1), uNight);          // moonlight
      vec2 q = vUv - 0.5;
      float v = 1.0 - q.x * q.x * (1.05 + 0.6 * uNight) - q.y * q.y * (0.35 + 0.5 * uNight) - max(0.0, -q.y) * 0.18;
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
  const scale = Math.max(2, Math.round(innerHeight / 190));
  W = Math.ceil(innerWidth / scale); H = Math.ceil(innerHeight / scale);
  renderer.setSize(W, H, false); rt.setSize(W, H);
  post.material.uniforms.uRes.value.set(W, H);
  camera.aspect = W / H; camera.updateProjectionMatrix();
  hudC.width = W; hudC.height = H;
}
addEventListener('resize', resize); resize();

// ---------- lights: afternoon turning to night, dawn at the end ----------
const hemi = new THREE.HemisphereLight(0xd0e6ff, 0x52703a, 1.6); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff0d2, 2.6);
const SUN_DIR = new THREE.Vector3(1, 1.25, -0.35).normalize();
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -34, right: 34, top: 34, bottom: -34, near: 1, far: 120 });
sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.02;
scene.add(sun, sun.target);
const lantern = new THREE.PointLight(0xffc070, 0, 11, 1.4); scene.add(lantern);
initVfx(scene, camera);

// ---------- world: the same meadow, without the story ----------
const cols = new Colliders();
buildGround(scene);
const grass = buildGrass(scene);
buildFlowers(scene);
buildProps(scene, cols);
const bushes = buildBushes(scene);
const mist = makeMist();

// ---------- particles (capped: swarms make a lot of them) ----------
const PMAX = 1100, parts = [];
const pMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), PMAX);
pMesh.frustumCulled = false; scene.add(pMesh);
const tmpO = new THREE.Object3D(), tmpC = new THREE.Color();
for (let i = 0; i < PMAX; i++) pMesh.setColorAt(i, tmpC.set(0xffffff));
pMesh.count = 0;
function emit(x, y, z, n, color, o = {}) {
  for (let i = 0; i < n && parts.length < PMAX; i++) {
    const a = rand(TAU), sp = rand(o.spMin ?? 1, o.sp ?? 3);
    parts.push({
      x: x + rand(-1, 1) * (o.spread ?? 0.2), y: y + rand(0, 0.2), z: z + rand(-1, 1) * (o.spread ?? 0.2),
      vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, vy: rand(o.upMin ?? 1, o.up ?? 4), life: rand(0.5, 1) * (o.life ?? 0.7), max: o.life ?? 0.7,
      size: (o.size ?? 0.1) * rand(0.7, 1.3), g: o.g ?? 12, color: Array.isArray(color) ? pick(color) : color, drag: o.drag ?? 0.5,
    });
  }
}
function updateParticles(dt) {
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i]; p.life -= dt;
    if (p.life <= 0) { parts[i] = parts[parts.length - 1]; parts.pop(); continue; }
    p.vy -= p.g * dt; p.vx *= Math.exp(-p.drag * dt); p.vz *= Math.exp(-p.drag * dt);
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    if (p.y < 0.03) { p.y = 0.03; p.vy *= -0.3; p.vx *= 0.5; p.vz *= 0.5; }
  }
  let n = 0;
  for (const p of parts) {
    const s = p.size * Math.min(1, (p.life / p.max) * 2.5);
    tmpO.position.set(p.x, p.y, p.z); tmpO.scale.set(s, s, s); tmpO.rotation.set(0, p.x * 3, 0); tmpO.updateMatrix();
    pMesh.setMatrixAt(n, tmpO.matrix); pMesh.setColorAt(n, tmpC.set(p.color)); n++;
  }
  pMesh.count = n; pMesh.instanceMatrix.needsUpdate = true; if (pMesh.instanceColor) pMesh.instanceColor.needsUpdate = true;
}
const SPARK = [0xffffff, 0xfff2a0, 0xffd060], LEAF = [0x2f6a2c, 0x4a8a34, 0x6ea040], DIRT = [0x8a7350, 0x6b5a3e, 0xa08a62];

// ---------- audio (hits are throttled: a swarm can be struck dozens of times a second) ----------
let ac = null, noiseBuf = null;
function audio() { if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; } } if (ac.state === 'suspended') ac.resume(); return ac; }
function tone(f, d, type = 'square', v = 0.05, f2 = 0, delay = 0) {
  if (!ac) return; const t = ac.currentTime + delay, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d);
  g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + d + 0.05);
}
function hiss(d, v = 0.08, freq = 1200, delay = 0, q = 0.8) {
  if (!ac) return;
  if (!noiseBuf) { noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const ch = noiseBuf.getChannelData(0); for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1; }
  const t = ac.currentTime + delay, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = noiseBuf; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d); s.connect(f).connect(g).connect(ac.destination); s.start(t); s.stop(t + d + 0.05);
}
const lastSfx = {};
const once = (k, ms, fn) => { const n = performance.now(); if ((lastSfx[k] || 0) + ms > n) return; lastSfx[k] = n; fn(); };
const sfx = {
  swing: () => once('swing', 60, () => hiss(0.12, 0.06, 2600, 0, 1.4)),
  hit: () => once('hit', 55, () => { tone(220, 0.08, 'square', 0.035, 110); hiss(0.05, 0.04, 900); }),
  kill: () => once('kill', 45, () => { hiss(0.1, 0.05, 600); tone(160, 0.08, 'sine', 0.04, 70); }),
  gem: () => once('gem', 35, () => tone(1320 + rand(-80, 120), 0.06, 'square', 0.025)),
  hurt: () => once('hurt', 200, () => tone(330, 0.18, 'sawtooth', 0.06, 110)),
  level: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.18, 'square', 0.05, 0, i * 0.07)),
  pick: () => [784, 1047].forEach((f, i) => tone(f, 0.12, 'triangle', 0.06, 0, i * 0.06)),
  bow: () => once('bow', 50, () => tone(220, 0.1, 'triangle', 0.05, 110)),
  zap: () => once('zap', 60, () => { hiss(0.2, 0.08, 3000, 0, 0.5); tone(90, 0.25, 'sawtooth', 0.05, 50); }),
  pulse: () => { tone(200, 0.3, 'sine', 0.06, 520); hiss(0.25, 0.05, 1500); },
  bark: () => once('bark', 250, () => { tone(520, 0.06, 'sawtooth', 0.04, 380); tone(560, 0.07, 'sawtooth', 0.04, 400, 0.12); }),
  heal: () => [880, 1175].forEach((f, i) => tone(f, 0.12, 'triangle', 0.06, 0, i * 0.08)),
  chest: () => [392, 494, 587, 784, 988].forEach((f, i) => tone(f, i === 4 ? 0.6 : 0.14, 'square', 0.05, 0, i * 0.1)),
  roar: () => { tone(140, 0.9, 'sawtooth', 0.09, 60); hiss(0.9, 0.08, 400); },
  slam: () => { tone(80, 0.4, 'square', 0.1, 40); hiss(0.35, 0.12, 300); },
  bomb: () => { tone(60, 0.8, 'square', 0.1, 30); hiss(0.8, 0.14, 250); },
  die: () => [440, 330, 247, 165].forEach((f, i) => tone(f, 0.3, 'triangle', 0.07, 0, i * 0.2)),
  dawn: () => [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => tone(f, i === 5 ? 1.2 : 0.2, 'triangle', 0.06, 0, i * 0.15)),
};

// ---------- input ----------
const keys = new Set(), pressed = new Set();
const KEYMAP = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  Digit1: 'c1', Digit2: 'c2', Digit3: 'c3', Digit4: 'c4', Enter: 'ok', Space: 'ok', KeyE: 'ok', Escape: 'pause', KeyP: 'pause',
};
addEventListener('keydown', (e) => { const k = KEYMAP[e.code]; if (!k) return; e.preventDefault(); if (!keys.has(k)) pressed.add(k); keys.add(k); audio(); });
addEventListener('keyup', (e) => { const k = KEYMAP[e.code]; if (k) keys.delete(k); });
addEventListener('blur', () => { keys.clear(); if (G.state === 'play') setPause(true); });
const stick = { x: 0, z: 0, id: null, ox: 0, oy: 0 };
const knob = $('knob'), stickEl = $('stick');
canvas.addEventListener('pointerdown', (e) => {
  audio(); if (e.pointerType === 'mouse' || stick.id !== null) return;
  stick.id = e.pointerId; stick.ox = e.clientX; stick.oy = e.clientY;
  stickEl.style.display = 'block'; stickEl.style.left = e.clientX + 'px'; stickEl.style.top = e.clientY + 'px'; canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerId !== stick.id) return;
  let dx = e.clientX - stick.ox, dy = e.clientY - stick.oy; const l = Math.hypot(dx, dy), m = 46;
  if (l > m) { dx *= m / l; dy *= m / l; }
  stick.x = dx / m; stick.z = dy / m; knob.style.transform = `translate(${dx}px,${dy}px)`;
});
const endStick = (e) => { if (e.pointerId !== stick.id) return; stick.id = null; stick.x = stick.z = 0; stickEl.style.display = 'none'; knob.style.transform = ''; };
canvas.addEventListener('pointerup', endStick); canvas.addEventListener('pointercancel', endStick);

// ---------- state ----------
const Q = new URLSearchParams(location.search);
const DT_CAP = +(Q.get('dtcap') || 0.05);
const G = { state: 'title', time: 0, run: 0, kills: 0, level: 1, xp: 0, need: 6, shake: 0, hurtFx: 0, flash: 0, fade: 1, slow: 1, choices: null, pendingLevels: 0, chestQueue: 0, bossesDown: 0, won: false };
const hero = {
  ...makeHero(), x: START.x, z: START.z - 10, r: 0.4, face: Math.PI, vx: 0, vz: 0, kx: 0, kz: 0, walk: 0, atk: 0, atkKind: 0, inv: 0,
  hp: 100, maxHp: 100, regen: 0, armor: 0, speed: 5.4, magnet: 2.2, might: 1, haste: 1, area: 1, amount: 0, luck: 1, swingId: 0,
};
hero.root.scale.setScalar(1.2); scene.add(hero.root);

// ---------- swarm rendering: each enemy model baked into one instanced mesh ----------
function bake(group) {
  group.updateMatrixWorld(true);
  const geos = [];
  group.traverse((o) => {
    if (!o.isMesh) return;
    let g = o.geometry.clone(); if (g.index) g = g.toNonIndexed();
    g.applyMatrix4(o.matrixWorld);
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    const c = o.material.color || new THREE.Color(1, 1, 1), n = g.attributes.position.count, arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3)); geos.push(g);
  });
  return mergeGeometries(geos);
}
const swarmMat = patch(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
const KINDS = {
  slime: { build: () => makeSlime().root, hp: 9, speed: 1.7, dmg: 5, r: 0.45, xp: 1, hop: true },
  wasp: { build: () => makeWasp().root, hp: 5, speed: 3.7, dmg: 4, r: 0.34, xp: 1, fly: 1.2 },
  goblin: { build: () => makeGoblin('spear').root, hp: 20, speed: 2.2, dmg: 7, r: 0.42, xp: 2 },
  archer: { build: () => makeGoblin('archer').root, hp: 14, speed: 2.0, dmg: 5, r: 0.42, xp: 2, ranged: true },
  boar: { build: () => makeBoar().root, hp: 48, speed: 1.9, dmg: 11, r: 0.62, xp: 5, charger: true },
  chief: { build: () => makeGoblin('chief').root, hp: 260, speed: 2.4, dmg: 14, r: 0.6, xp: 25, elite: true },
};
const MAXE = 420;
for (const [k, K] of Object.entries(KINDS)) {
  K.mesh = new THREE.InstancedMesh(bake(K.build()), swarmMat, MAXE);
  K.mesh.castShadow = true; K.mesh.frustumCulled = false; K.mesh.count = 0; scene.add(K.mesh);
  for (let i = 0; i < MAXE; i++) K.mesh.setColorAt(i, tmpC.set(0xffffff));
  K.key = k;
}
const enemies = [];
function spawnEnemy(kind, x, z, o = {}) {
  if (enemies.length >= MAXE) return null;
  const K = KINDS[kind], scale = G.run / 60;
  const hp = K.hp * (1 + scale * 0.16 + Math.max(0, scale - 10) * 0.25) * (o.hpMul ?? 1);
  const e = {
    K, kind, x, z, y: K.fly || 0, vx: 0, vz: 0, kx: 0, kz: 0, hp, max: hp, face: 0, t: rand(0, 2), flash: 0, hitCd: new Map(),
    r: K.r * (o.scale ?? 1), scale: o.scale ?? 1, speed: K.speed * (o.speedMul ?? 1) * rand(0.9, 1.1), elite: !!(o.elite || K.elite), state: 'chase', tint: o.tint,
  };
  enemies.push(e); return e;
}
// spawn just outside the view, around the hero, on open ground
function spawnRing(kind, n = 1, o = {}) {
  const out = [];
  for (let i = 0; i < n; i++) {
    for (let tries = 0; tries < 8; tries++) {
      const a = o.angle !== undefined ? o.angle + (i / n) * TAU : rand(TAU), d = o.dist ?? rand(21, 25);
      const x = hero.x + Math.sin(a) * d, z = hero.z + Math.cos(a) * d * 0.85;
      if (Math.abs(x) > HALF - 3 || Math.abs(z) > HALF - 3 || blockedAt(x, z)) continue;
      const e = spawnEnemy(kind, x, z, o); if (e) out.push(e); break;
    }
  }
  return out;
}
const nearBuf = [];
function blockedAt(x, z) {
  for (const c of cols.near(x, z, nearBuf)) {
    if (c.off) continue;
    if (c.r != null) { if (Math.hypot(x - c.x, z - c.z) < c.r + 0.5) return true; }
    else if (x > c.x0 - 0.5 && x < c.x1 + 0.5 && z > c.z0 - 0.5 && z < c.z1 + 0.5) return true;
  }
  return false;
}

// spatial hash, rebuilt every frame: for separation and for weapon hits
const CELL = 2, grid = new Map();
const gkey = (i, j) => i * 4099 + j;
function rebuildGrid() {
  grid.clear();
  for (const e of enemies) { const k = gkey(Math.floor(e.x / CELL), Math.floor(e.z / CELL)); let a = grid.get(k); if (!a) grid.set(k, a = []); a.push(e); }
}
function query(x, z, r, fn) {
  const i0 = Math.floor((x - r - 1) / CELL), i1 = Math.floor((x + r + 1) / CELL), j0 = Math.floor((z - r - 1) / CELL), j1 = Math.floor((z + r + 1) / CELL);
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
    const a = grid.get(gkey(i, j)); if (!a) continue;
    for (const e of a) if (!e.dead && Math.hypot(e.x - x, e.z - z) < r + e.r) fn(e);
  }
}

// ---------- damage numbers, drawn in the HUD's pixel font ----------
const numbers = [];
let starBudget = 0;
function damage(e, amount, sx, sz, knock = 5, src = '') {
  if (e.dead) return;
  amount = Math.round(amount * (rand(0.9, 1.1)));
  e.hp -= amount; e.flash = 0.1;
  if (knock && !e.boss) { const a = Math.atan2(e.x - sx, e.z - sz), k = knock / (e.elite ? 3 : 1); e.kx += Math.sin(a) * k; e.kz += Math.cos(a) * k; }
  if (numbers.length < 60) numbers.push({ x: e.x, y: (e.y || 0) + 1.8 * e.scale, z: e.z, v: amount, t: 0, big: amount >= 40 });
  if (starBudget > 0) { starBudget--; hitStar(e.x, (e.y || 0) + 0.8 * e.scale, e.z, e.boss ? 1.8 : 0.9); }
  sfx.hit();
  if (e.hp <= 0) kill(e, src);
}
function kill(e) {
  if (e.boss) { bossDeath(e); return; }
  e.dead = true; G.kills++;
  emit(e.x, 0.4 + (e.y || 0), e.z, e.elite ? 16 : 4, e.kind === 'slime' ? [0x3f9fb2, 0x8fd8d8] : e.kind === 'wasp' ? [0xe8b830, 0x2a2218] : [0x7f9a5a, 0x6b4a2e, 0xffffff], { size: 0.12, sp: 3 });
  sfx.kill();
  dropGem(e.x, e.z, e.K.xp * (e.elite ? 1 : 1));
  if (e.elite) { dropItem('chest', e.x, e.z); shockwave(e.x, e.z, 2.4, 0xffe08a, 0.4, 0.15); }
  else if (Math.random() < 0.004 * hero.luck) dropItem(pick(['heart', 'magnet', 'heart']), e.x, e.z);
}

// ---------- gems (XP) ----------
const GEM_TYPES = [{ v: 1, c: 0x5ae070 }, { v: 5, c: 0x4aa8ff }, { v: 25, c: 0xff4a6a }];
const gemMesh = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.17, 0), new THREE.MeshBasicMaterial(), 1600);
gemMesh.frustumCulled = false; gemMesh.count = 0; scene.add(gemMesh);
for (let i = 0; i < 1600; i++) gemMesh.setColorAt(i, tmpC.set(0xffffff));
const gems = [];
function dropGem(x, z, xp) {
  const T = xp >= 25 ? GEM_TYPES[2] : xp >= 5 ? GEM_TYPES[1] : GEM_TYPES[0];
  if (gems.length >= 1500) {
    // too many on the ground: fold this one into the nearest gem far from the hero
    let best = gems[0]; for (const g of gems) if (Math.hypot(g.x - x, g.z - z) < Math.hypot(best.x - x, best.z - z)) best = g;
    best.v += xp; best.T = best.v >= 25 ? GEM_TYPES[2] : best.v >= 5 ? GEM_TYPES[1] : best.T; return;
  }
  gems.push({ x: x + rand(-0.3, 0.3), z: z + rand(-0.3, 0.3), v: xp, T, t: rand(TAU), pull: false });
}
function updateGems(dt) {
  const mag = hero.magnet;
  let n = 0;
  for (let i = gems.length - 1; i >= 0; i--) {
    const g = gems[i]; g.t += dt;
    const dx = hero.x - g.x, dz = hero.z - g.z, d = Math.hypot(dx, dz);
    if (d < mag || g.pull) { g.pull = true; const sp = 9 + g.t * 0.5; g.x += dx / Math.max(d, 0.01) * sp * dt; g.z += dz / Math.max(d, 0.01) * sp * dt; }
    if (d < 0.6) { gainXp(g.v); gems[i] = gems[gems.length - 1]; gems.pop(); sfx.gem(); continue; }
  }
  for (const g of gems) {
    tmpO.position.set(g.x, 0.35 + Math.sin(g.t * 3) * 0.08, g.z); tmpO.rotation.set(0, g.t * 2, 0);
    const s = g.T === GEM_TYPES[2] ? 1.5 : g.T === GEM_TYPES[1] ? 1.2 : 1; tmpO.scale.set(s * 0.8, s * 1.3, s * 0.8); tmpO.updateMatrix();
    gemMesh.setMatrixAt(n, tmpO.matrix); gemMesh.setColorAt(n, tmpC.set(g.T.c)); n++;
  }
  gemMesh.count = n; gemMesh.instanceMatrix.needsUpdate = true; if (gemMesh.instanceColor) gemMesh.instanceColor.needsUpdate = true;
}
function gainXp(v) {
  G.xp += v;
  while (G.xp >= G.need) { G.xp -= G.need; G.level++; G.need = Math.floor(6 + G.level * 5 + Math.pow(G.level, 1.6)); G.pendingLevels++; }
}

// ---------- items: roast (heal), lodestone (pull every gem), purge rune (clear the screen), chests ----------
const items = [];
function dropItem(kind, x, z) {
  const m = kind === 'chest' ? chestModel() : kind === 'heart' ? makePickup('heart') : kind === 'magnet' ? magnetModel() : runeModel();
  m.position.set(x, 0.4, z); scene.add(m); items.push({ kind, m, x, z, t: 0 });
}
function chestModel() {
  const g = new THREE.Group(), w = new THREE.MeshLambertMaterial({ color: 0x7a4a26 }), b = new THREE.MeshLambertMaterial({ color: 0xffd34a });
  const a = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.5, 0.6), w); g.add(a);
  const l = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.12, 0.64), b); l.position.y = 0.2; g.add(l);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; }); return g;
}
function magnetModel() {
  const g = new THREE.Group(), r = new THREE.MeshBasicMaterial({ color: 0xd04040 }), s = new THREE.MeshBasicMaterial({ color: 0xe0e0e0 });
  for (const [x, m] of [[-0.14, r], [0.14, r]]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.36, 0.1), m); p.position.x = x; g.add(p); }
  const top = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.1, 0.1), r); top.position.y = 0.18; g.add(top);
  for (const x of [-0.14, 0.14]) { const t = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.11), s); t.position.set(x, -0.2, 0); g.add(t); }
  return g;
}
function runeModel() {
  const g = new THREE.Group(), st = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.46, 0.12), new THREE.MeshLambertMaterial({ color: 0x8a857a }));
  g.add(st); const r = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.3, 0.03), new THREE.MeshBasicMaterial({ color: 0x8ff4ff })); r.position.z = 0.07; g.add(r);
  return g;
}
function updateItems(dt) {
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i]; it.t += dt;
    it.m.position.y = 0.45 + Math.sin(it.t * 3) * 0.08; it.m.rotation.y = it.t * 1.5;
    if (Math.hypot(hero.x - it.x, hero.z - it.z) > 0.9) continue;
    scene.remove(it.m); items.splice(i, 1);
    if (it.kind === 'heart') { hero.hp = Math.min(hero.maxHp, hero.hp + 30); sfx.heal(); emit(hero.x, 1.2, hero.z, 12, [0xff6080, 0xffffff], { size: 0.08, up: 3 }); }
    else if (it.kind === 'magnet') { for (const g of gems) g.pull = true; sfx.pick(); banner('Lodestone!', 'Every gem flies to you.'); }
    else if (it.kind === 'rune') {
      sfx.bomb(); G.flash = 0.6; G.shake = 0.5; shockwave(hero.x, hero.z, 18, 0x9fe8ff, 0.6, 0.06);
      for (const e of enemies) if (!e.dead && !e.boss && Math.abs(e.x - hero.x) < 20 && Math.abs(e.z - hero.z) < 15) kill(e);
      banner('Purge rune!', '');
    } else if (it.kind === 'chest') { sfx.chest(); G.chestQueue += it.big ? 3 : 1; }
  }
}

// ---------- telegraph marks (bosses) ----------
const marks = [];
const markGeo = { circle: new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2), rect: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5) };
function mark(kind, x, z, o = {}) {
  const m = new THREE.Mesh(markGeo[kind], markMaterial(kind)); m.renderOrder = 2; scene.add(m);
  const life = o.life ?? 1, mk = { m, kind, life, t: 0, r: o.r ?? 1, w: o.w ?? 0.5, len: o.len ?? 2, fillT: o.fill ?? Math.max(0.1, life - 0.25) };
  setMark(mk, x, z, o.angle ?? 0); marks.push(mk); return mk;
}
function setMark(mk, x, z, angle = 0) {
  mk.m.position.set(x, 0.07, z); mk.m.rotation.y = angle;
  if (mk.kind === 'circle') mk.m.scale.setScalar(mk.r); else { mk.m.scale.set(mk.w, 1, mk.len); mk.m.material.uniforms.uLen.value = mk.len; }
}
function updateMarks(dt) {
  for (let i = marks.length - 1; i >= 0; i--) {
    const mk = marks[i]; mk.t += dt; mk.life -= dt;
    if (mk.life <= 0) { scene.remove(mk.m); mk.m.material.dispose(); marks.splice(i, 1); continue; }
    const u = mk.m.material.uniforms; u.uT.value = mk.t; u.uFill.value = Math.min(1, mk.t / mk.fillT); u.uFade.value = Math.min(1, mk.t * 5);
  }
}

// ---------- enemy arrows ----------
const shots = [];
const arrowPool = [];
function getArrow() { const m = arrowPool.pop() || makeArrow(); scene.add(m); return m; }
function freeArrow(m) { scene.remove(m); arrowPool.push(m); }

// ---------- weapons and passives ----------
const WEAPONS = {
  sword: {
    name: 'Hero\'s Sword', icon: '#e4e8ee', desc: ['Slashes in front of you.', '+40% damage.', 'Also slashes behind you.', '+30% reach.', 'Slashes faster, +40% damage.'],
    cd: (l) => (l >= 5 ? 0.8 : 1.05),
    fire(l) {
      hero.swingKind = 1 - (hero.swingKind || 0); hero.atk = 0.22;
      const dmg = 14 * (1 + 0.4 * (l >= 2) + 0.4 * (l >= 5)) * hero.might, reach = 2.5 * (l >= 4 ? 1.3 : 1) * hero.area;
      const dirs = l >= 3 ? [hero.face, hero.face + Math.PI] : [hero.face];
      for (const f of dirs) {
        const id = ++hero.swingId, follow = { get x() { return hero.x; }, get z() { return hero.z; }, face: f };
        let p = 0; slash(follow, hero.swingKind, () => (p += 1 / 13) <= 1 ? p : 1);
        query(hero.x, hero.z, reach, (e) => { if (Math.abs(wrap(Math.atan2(e.x - hero.x, e.z - hero.z) - f)) < 1.3) damage(e, dmg, hero.x, hero.z, 7); });
        void id;
      }
      sfx.swing();
      const cut = grass.cut(hero.x + Math.sin(hero.face) * 1.1, hero.z + Math.cos(hero.face) * 1.1, 1.1 * hero.area);
      for (const t of cut.slice(0, 6)) emit(t.x, 0.3, t.z, 2, [0x7fae4c, 0xa8c860], { size: 0.07, sp: 2, up: 3, life: 0.5 });
      for (const b of bushes) if (b.alive && Math.hypot(b.x - hero.x, b.z - hero.z) < reach) cutBush(b);
    },
  },
  orbit: {
    name: 'Thorn Ring', icon: '#9fe870', desc: ['A thorn blade circles you.', 'A second blade.', 'Bigger, faster circle.', 'A third blade.', 'A fourth blade, +50% damage.'],
    cd: () => 0.1, passive: true,
  },
  bow: {
    name: 'Ranger\'s Bow', icon: '#c8955a', desc: ['Shoots the nearest enemy.', 'Two arrows.', 'Arrows pierce two enemies.', 'Three arrows, +30% damage.', 'Faster, arrows pierce four.'],
    cd: (l) => (l >= 5 ? 0.75 : 1.1),
    fire(l) {
      const count = (l >= 4 ? 3 : l >= 2 ? 2 : 1) + hero.amount, pierce = l >= 5 ? 4 : l >= 3 ? 2 : 0;
      const targets = nearest(count, 16);
      if (!targets.length) return;
      sfx.bow();
      for (let i = 0; i < count; i++) {
        const t = targets[i % targets.length], a = Math.atan2(t.x - hero.x, t.z - hero.z) + (i >= targets.length ? rand(-0.2, 0.2) : 0);
        const m = getArrow(); m.position.set(hero.x, 1, hero.z); m.rotation.y = a;
        heroShots.push({ m, x: hero.x, z: hero.z, vx: Math.sin(a) * 20, vz: Math.cos(a) * 20, life: 1.0, pierce, dmg: 12 * (l >= 4 ? 1.3 : 1) * hero.might, hit: new Set() });
      }
    },
  },
  dog: {
    name: 'Biscuit\'s Pack', icon: '#d8b88a', desc: ['Biscuit hunts beside you.', 'Bites faster.', 'A second dog joins.', 'Bites much harder.', 'A third dog joins.'],
    cd: () => 0.1, passive: true,
  },
  pulse: {
    name: 'Rune Pulse', icon: '#9fe8ff', desc: ['A ring of force bursts from you.', '+40% damage.', 'Bigger ring, harder push.', 'Pulses more often.', 'Bigger still, +40% damage.'],
    cd: (l) => (l >= 4 ? 2.6 : 3.6),
    fire(l) {
      const r = 3.6 * (l >= 3 ? 1.3 : 1) * (l >= 5 ? 1.25 : 1) * hero.area, dmg = 12 * (1 + 0.4 * (l >= 2) + 0.4 * (l >= 5)) * hero.might;
      shockwave(hero.x, hero.z, r, 0x9fe8ff, 0.4, 0.12); sfx.pulse();
      query(hero.x, hero.z, r, (e) => damage(e, dmg, hero.x, hero.z, l >= 3 ? 16 : 11));
    },
  },
  storm: {
    name: 'Storm Rune', icon: '#fff2a0', desc: ['Lightning strikes a random enemy.', 'Two strikes.', '+50% damage.', 'Three strikes, wider blast.', 'Strikes more often.'],
    cd: (l) => (l >= 5 ? 1.6 : 2.4),
    fire(l) {
      const n = (l >= 4 ? 3 : l >= 2 ? 2 : 1) + hero.amount, dmg = 30 * (l >= 3 ? 1.5 : 1) * hero.might, br = (l >= 4 ? 1.8 : 1.2) * hero.area;
      const pool = enemies.filter((e) => !e.dead && Math.abs(e.x - cam.x) < 17 && Math.abs(e.z - cam.z) < 11);
      for (let i = 0; i < n && pool.length; i++) {
        const t = pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
        bolt(t.x, t.z); cracks(t.x, t.z, br * 0.8, 1.5); shockwave(t.x, t.z, br * 1.4, 0xd8f4ff, 0.25, 0.25);
        query(t.x, t.z, br, (e) => damage(e, dmg, t.x, t.z, 4));
      }
      if (pool.length || n) sfx.zap();
    },
  },
  bramble: {
    name: 'Bramble Trail', icon: '#5a8a3a', desc: ['You leave thorns where you walk.', 'Thorns last longer.', 'Wider thorns, +40% damage.', 'More thorns.', 'Thorns slow enemies, +40% damage.'],
    cd: (l) => (l >= 4 ? 0.35 : 0.55),
    fire(l) {
      const r = 1.1 * (l >= 3 ? 1.35 : 1) * hero.area;
      thorns.push({ x: hero.x, z: hero.z, r, life: l >= 2 ? 4.5 : 3, tick: 0, dmg: 6 * (1 + 0.4 * (l >= 3) + 0.4 * (l >= 5)) * hero.might, slow: l >= 5 });
      cracks(hero.x, hero.z, r, l >= 2 ? 4.5 : 3, 0x2a4a1a);
    },
  },
};
const PASSIVES = {
  heart: { name: 'Hearty Stew', icon: '#e8443a', desc: '+20 max health, and heal it.', apply: () => { hero.maxHp += 20; hero.hp += 20; } },
  tea: { name: 'Hermit\'s Tea', icon: '#9fd07a', desc: 'Recover +0.4 health a second.', apply: () => { hero.regen += 0.4; } },
  iron: { name: 'Iron Shield', icon: '#9aa0a8', desc: 'Take 1 less damage from every hit.', apply: () => { hero.armor += 1; } },
  boots: { name: 'Swift Boots', icon: '#c8955a', desc: '+10% move speed.', apply: () => { hero.speed *= 1.1; } },
  lode: { name: 'Lodestone', icon: '#d04040', desc: '+35% gem pickup range.', apply: () => { hero.magnet *= 1.35; } },
  whet: { name: 'Whetstone', icon: '#e4e8ee', desc: '+12% damage.', apply: () => { hero.might *= 1.12; } },
  glass: { name: 'Hourglass', icon: '#ffd34a', desc: 'Weapons recharge 8% faster.', apply: () => { hero.haste *= 0.92; } },
  wide: { name: 'Wide Rune', icon: '#9fe8ff', desc: '+12% area.', apply: () => { hero.area *= 1.12; } },
  quiver: { name: 'Quiver', icon: '#b08a5a', desc: '+1 arrow and lightning strike.', max: 2, apply: () => { hero.amount += 1; } },
  clover: { name: 'Clover', icon: '#5ae070', desc: 'More treasure drops.', apply: () => { hero.luck *= 1.3; } },
};
const MAX_SLOTS = 5;
const owned = { weapons: {}, passives: {} };   // name -> level
const timers = {};

function nearest(n, range) {
  const list = [];
  query(hero.x, hero.z, range, (e) => list.push(e));
  list.sort((a, b) => Math.hypot(a.x - hero.x, a.z - hero.z) - Math.hypot(b.x - hero.x, b.z - hero.z));
  return list.slice(0, n);
}
function cutBush(b) {
  b.alive = false; scene.remove(b.mesh);
  emit(b.x, 0.5, b.z, 12, LEAF, { size: 0.12, sp: 3, up: 4, life: 0.8 });
  const r = Math.random() * hero.luck;
  if (r > 0.92) dropItem('rune', b.x, b.z); else if (r > 0.8) dropItem('magnet', b.x, b.z); else if (r > 0.45) dropItem('heart', b.x, b.z); else dropGem(b.x, b.z, 3);
}

// orbiting thorn blades
const orbitMeshes = [];
const bladeGeo = new THREE.BoxGeometry(0.16, 0.12, 0.8), bladeMat = new THREE.MeshBasicMaterial({ color: 0xc8f090 });
function updateOrbit(dt) {
  const l = owned.weapons.orbit || 0, n = l >= 5 ? 4 : l >= 4 ? 3 : l >= 2 ? 2 : l ? 1 : 0;
  while (orbitMeshes.length < n) { const m = new THREE.Mesh(bladeGeo, bladeMat); m.castShadow = true; scene.add(m); orbitMeshes.push(m); }
  if (!n) return;
  const r = 2.3 * (l >= 3 ? 1.25 : 1) * hero.area, sp = l >= 3 ? 4.2 : 3.2, dmg = 9 * (l >= 5 ? 1.5 : 1) * hero.might;
  hero.orbitA = (hero.orbitA || 0) + dt * sp;
  orbitMeshes.forEach((m, i) => {
    const a = hero.orbitA + (i / n) * TAU, x = hero.x + Math.sin(a) * r, z = hero.z + Math.cos(a) * r;
    m.position.set(x, 0.9, z); m.rotation.y = a + Math.PI / 2;
    if (Math.random() < dt * 20) emit(x, 0.9, z, 1, [0xc8f090, 0xffffff], { size: 0.06, g: 0, up: 0.2, upMin: 0, sp: 0.2, life: 0.25 });
    query(x, z, 0.6, (e) => {
      const last = e.hitCd.get('orbit') || 0;
      if (G.run - last > 0.45) { e.hitCd.set('orbit', G.run); damage(e, dmg, hero.x, hero.z, 6); }
    });
  });
}
// the dogs
const dogs = [];
function updateDogs(dt) {
  const l = owned.weapons.dog || 0, n = l >= 5 ? 3 : l >= 3 ? 2 : l ? 1 : 0;
  while (dogs.length < n) {
    const d = { ...makeDog(), x: hero.x + rand(-1, 1), z: hero.z + 1, r: 0.3, face: 0, bite: 0, walk: 0, tgt: null };
    d.root.scale.setScalar(1.2); d.root.position.set(d.x, 0, d.z); scene.add(d.root); dogs.push(d);
  }
  const cd = l >= 2 ? 0.55 : 0.8, dmg = (l >= 4 ? 22 : 12) * hero.might;
  dogs.forEach((d, i) => {
    d.bite -= dt;
    if (!d.tgt || d.tgt.dead || Math.hypot(d.tgt.x - hero.x, d.tgt.z - hero.z) > 10) {
      d.tgt = null; let bd = 1e9;
      query(hero.x, hero.z, 9, (e) => { if (e.K.fly || e.boss) return; const dd = Math.hypot(e.x - d.x, e.z - d.z) + (dogs.some((o) => o !== d && o.tgt === e) ? 4 : 0); if (dd < bd) { bd = dd; d.tgt = e; } });
    }
    let tx, tz, sp;
    if (d.tgt) { tx = d.tgt.x; tz = d.tgt.z; sp = 9; }
    else { const a = hero.face + Math.PI + (i - 1) * 0.8; tx = hero.x + Math.sin(a) * 1.8; tz = hero.z + Math.cos(a) * 1.8; sp = Math.min(10, Math.hypot(tx - d.x, tz - d.z) * 2); }
    const dx = tx - d.x, dz = tz - d.z, dist = Math.hypot(dx, dz);
    if (d.tgt && dist < d.tgt.r + 0.6) {
      sp = 0;
      if (d.bite <= 0) { d.bite = cd; damage(d.tgt, dmg, d.x, d.z, 4); sfx.bark(); d.hop = 0.25; }
    }
    if (dist > 0.05 && sp > 0) { d.x += dx / dist * sp * dt; d.z += dz / dist * sp * dt; d.face += wrap(Math.atan2(dx, dz) - d.face) * Math.min(1, dt * 10); }
    if (Math.hypot(hero.x - d.x, hero.z - d.z) > 22) { d.x = hero.x; d.z = hero.z + 1; }
    resolve(d, cols);
    d.walk += dt * sp * 3;
    const s = Math.sin(d.walk) * Math.min(1, sp / 3);
    d.legs[0].rotation.x = s * 0.9; d.legs[3].rotation.x = s * 0.9; d.legs[1].rotation.x = -s * 0.9; d.legs[2].rotation.x = -s * 0.9;
    d.hop = Math.max(0, (d.hop || 0) - dt);
    d.root.position.set(d.x, Math.sin((d.hop / 0.25) * Math.PI) * 0.25, d.z); d.root.rotation.y = d.face;
    d.tail.rotation.y = Math.sin(G.time * 14) * 0.5;
  });
}
// thorn patches from the bramble trail
const thorns = [];
function updateThorns(dt) {
  for (let i = thorns.length - 1; i >= 0; i--) {
    const t = thorns[i]; t.life -= dt; t.tick -= dt;
    if (t.life <= 0) { thorns.splice(i, 1); continue; }
    if (t.tick <= 0) { t.tick = 0.5; query(t.x, t.z, t.r, (e) => { if (!e.K.fly) { damage(e, t.dmg, t.x, t.z, 0); if (t.slow) e.slowT = 0.6; } }); }
  }
}
// hero arrows
const heroShots = [];
function updateHeroShots(dt) {
  for (let i = heroShots.length - 1; i >= 0; i--) {
    const s = heroShots[i]; s.life -= dt;
    s.x += s.vx * dt; s.z += s.vz * dt; s.m.position.set(s.x, 1, s.z);
    let done = s.life <= 0;
    if (!done) query(s.x, s.z, 0.35, (e) => {
      if (done || s.hit.has(e)) return;
      s.hit.add(e); damage(e, s.dmg, s.x - s.vx * 0.05, s.z - s.vz * 0.05, 5);
      if (s.pierce-- <= 0) done = true;
    });
    if (done) { freeArrow(s.m); heroShots.splice(i, 1); }
  }
}

function fireWeapons(dt) {
  for (const [k, l] of Object.entries(owned.weapons)) {
    const Wp = WEAPONS[k]; if (Wp.passive) continue;
    timers[k] = (timers[k] ?? 0.3) - dt;
    if (timers[k] <= 0) { timers[k] = Wp.cd(l) * hero.haste; Wp.fire(l); }
  }
  updateOrbit(dt); updateDogs(dt); updateThorns(dt); updateHeroShots(dt);
}

// ---------- level-up cards ----------
const cardsEl = $('cards');
function rollChoices() {
  const opts = [];
  const wCount = Object.keys(owned.weapons).length, pCount = Object.keys(owned.passives).length;
  for (const [k, Wp] of Object.entries(WEAPONS)) {
    const l = owned.weapons[k] || 0;
    if (l >= 5 || (!l && wCount >= MAX_SLOTS)) continue;
    opts.push({ type: 'w', k, name: Wp.name, icon: Wp.icon, level: l + 1, desc: Wp.desc[l], weight: l ? 3 : 2 });
  }
  for (const [k, P] of Object.entries(PASSIVES)) {
    const l = owned.passives[k] || 0, max = P.max || 5;
    if (l >= max || (!l && pCount >= MAX_SLOTS)) continue;
    opts.push({ type: 'p', k, name: P.name, icon: P.icon, level: l + 1, desc: P.desc, weight: l ? 2 : 1.5 });
  }
  const out = [];
  while (out.length < 3 && opts.length) {
    const total = opts.reduce((a, o) => a + o.weight, 0); let r = Math.random() * total, j = 0;
    while (r > opts[j].weight) { r -= opts[j].weight; j++; }
    out.push(opts.splice(j, 1)[0]);
  }
  if (!out.length) out.push({ type: 'heal', name: 'Roast Chicken', icon: '#e8a060', level: 0, desc: 'Heal 50 health.' }, { type: 'gold', name: 'Gem Pouch', icon: '#5ae070', level: 0, desc: '+25 XP towards nothing in particular. Feels nice.' });
  return out;
}
function applyChoice(c) {
  if (c.type === 'w') owned.weapons[c.k] = c.level;
  else if (c.type === 'p') { owned.passives[c.k] = c.level; PASSIVES[c.k].apply(); }
  else if (c.type === 'heal') hero.hp = Math.min(hero.maxHp, hero.hp + 50);
  renderBuild();
}
function openCards(title) {
  G.state = 'cards'; G.choices = rollChoices(); G.sel = 0; G.cardsTitle = title; sfx.level();
  renderCards(); cardsEl.hidden = false;
}
function renderCards() {
  cardsEl.innerHTML = `<div class="ct">${G.cardsTitle}</div>` + G.choices.map((c, i) => `
    <button class="card${i === G.sel ? ' sel' : ''}" data-i="${i}">
      <span class="ic" style="background:${c.icon}"></span>
      <b>${c.name}</b><i>${c.level ? (c.level === 1 ? 'New!' : 'Level ' + c.level) : ''}</i>
      <small>${c.desc}</small><kbd>${i + 1}</kbd>
    </button>`).join('');
  for (const b of cardsEl.querySelectorAll('[data-i]')) b.onclick = () => chooseCard(+b.dataset.i);
}
function chooseCard(i) {
  const c = G.choices[i]; if (!c) return;
  applyChoice(c); cardsEl.hidden = true; G.state = 'play'; sfx.pick();
}
function updateCards() {
  if (pressed.has('left') || pressed.has('up')) { G.sel = (G.sel + G.choices.length - 1) % G.choices.length; renderCards(); }
  if (pressed.has('right') || pressed.has('down')) { G.sel = (G.sel + 1) % G.choices.length; renderCards(); }
  for (const [k, i] of [['c1', 0], ['c2', 1], ['c3', 2]]) if (pressed.has(k)) return chooseCard(i);
  if (pressed.has('ok')) chooseCard(G.sel);
}
const buildEl = $('build');
function renderBuild() {
  const chip = (icon, name, l, max) => `<span class="chip" title="${name}"><i style="background:${icon}"></i>${'&#9670;'.repeat(l)}${'&#9671;'.repeat(max - l)}</span>`;
  buildEl.innerHTML = Object.entries(owned.weapons).map(([k, l]) => chip(WEAPONS[k].icon, WEAPONS[k].name, l, 5)).join('') + '<br>' +
    Object.entries(owned.passives).map(([k, l]) => chip(PASSIVES[k].icon, PASSIVES[k].name, l, PASSIVES[k].max || 5)).join('');
}

// ---------- the waves ----------
// Each band: [from second, spawns per second, mix]. Events fire once at their second.
const BANDS = [
  [0, 1.2, { slime: 1 }],
  [45, 2.0, { slime: 3, wasp: 1 }],
  [90, 2.6, { slime: 2, wasp: 2, goblin: 1 }],
  [150, 3.2, { slime: 2, wasp: 2, goblin: 2, archer: 1 }],
  [240, 3.6, { goblin: 3, archer: 1, wasp: 2, boar: 1 }],
  [330, 2.2, { slime: 2, goblin: 1 }],                     // easier while Thornback is out
  [390, 4.2, { goblin: 3, boar: 2, archer: 2, wasp: 2 }],
  [480, 5.0, { slime: 3, goblin: 3, boar: 2, archer: 2, wasp: 3 }],
  [570, 3.0, { wasp: 3, goblin: 1 }],                      // the Matriarch's court
  [660, 6.0, { goblin: 4, boar: 3, archer: 2, wasp: 3, slime: 2 }],
  [780, 7.5, { goblin: 4, boar: 4, archer: 3, wasp: 4, slime: 3 }],
];
const EVENTS = [
  { at: 120, fn: () => { banner('An elite approaches!', 'Defeat it for a treasure chest.'); spawnRing('chief', 1, { hpMul: 0.6 }); } },
  { at: 200, fn: () => { banner('The wasps are swarming!', ''); spawnRing('wasp', 28, { angle: rand(TAU), dist: 20 }); } },
  { at: 270, fn: () => spawnRing('chief', 1) },
  { at: 300, fn: () => spawnBoss('thornback') },
  { at: 420, fn: () => { banner('A slime flood!', ''); spawnRing('slime', 50, { angle: 0, dist: 21 }); } },
  { at: 450, fn: () => spawnRing('chief', 2) },
  { at: 540, fn: () => { banner('Boars on the charge!', ''); spawnRing('boar', 10, { angle: rand(TAU), dist: 22 }); } },
  { at: 600, fn: () => spawnBoss('queen') },
  { at: 720, fn: () => spawnRing('chief', 3, { hpMul: 1.4 }) },
  { at: 810, fn: () => { banner('The goblin horde!', ''); spawnRing('goblin', 60, { angle: 0, dist: 21 }); } },
  { at: 840, fn: () => spawnRing('chief', 4, { hpMul: 1.8 }) },
];
let spawnAcc = 0;
function direct(dt) {
  let band = BANDS[0]; for (const b of BANDS) if (G.run >= b[0]) band = b;
  spawnAcc += dt * band[1];
  const total = Object.values(band[2]).reduce((a, b) => a + b, 0);
  while (spawnAcc >= 1) {
    spawnAcc -= 1;
    let r = Math.random() * total, kind = 'slime';
    for (const [k, w] of Object.entries(band[2])) { if (r < w) { kind = k; break; } r -= w; }
    // wasps and slimes come in little groups
    spawnRing(kind, kind === 'wasp' ? 3 : kind === 'slime' ? 2 : 1, kind === 'wasp' || kind === 'slime' ? { angle: rand(TAU), dist: rand(21, 24) } : {});
  }
  for (const ev of EVENTS) if (!ev.done && G.run >= ev.at) { ev.done = true; ev.fn(); }
}

// ---------- enemy behaviour ----------
const mtx = new THREE.Matrix4(), qq = new THREE.Quaternion(), ee = new THREE.Euler(), vv = new THREE.Vector3(), ss = new THREE.Vector3();
function updateEnemies(dt) {
  rebuildGrid();
  const counts = {};
  for (let i = enemies.length - 1; i >= 0; i--) if (enemies[i].dead) { enemies[i] = enemies[enemies.length - 1]; enemies.pop(); }
  for (const e of enemies) {
    if (e.boss) { updateBoss(e, dt); continue; }
    const dx = hero.x - e.x, dz = hero.z - e.z, d = Math.hypot(dx, dz) || 0.01;
    e.t += dt; e.flash = Math.max(0, e.flash - dt); e.slowT = Math.max(0, (e.slowT || 0) - dt);
    let sp = e.speed * (e.slowT > 0 ? 0.5 : 1), mx = dx / d, mz = dz / d;
    if (e.K.ranged) {
      // archers hold a ring and shoot
      if (d < 7) { mx = -mx; mz = -mz; } else if (d < 10) { const px = mz, pz = -mx; mx = px; mz = pz; sp *= 0.6; }
      e.shot = (e.shot ?? rand(2, 4)) - dt;
      if (e.shot <= 0 && d < 14) { e.shot = rand(2.6, 3.6); const a = Math.atan2(dx, dz), m = getArrow(); m.position.set(e.x, 1, e.z); m.rotation.y = a; shots.push({ m, x: e.x, z: e.z, vx: Math.sin(a) * 9, vz: Math.cos(a) * 9, life: 2 }); }
    }
    if (e.K.charger) {
      // boars: amble, then lower the head and charge in a straight line
      if (e.state === 'chase') { sp *= 0.8; if (d < 9 && e.t > 3) { e.state = 'wind'; e.t = 0; e.cx = mx; e.cz = mz; } }
      else if (e.state === 'wind') { sp = 0; if (e.t > 0.6) { e.state = 'charge'; e.t = 0; } }
      else if (e.state === 'charge') { sp = 11; mx = e.cx; mz = e.cz; if (e.t > 1.1) { e.state = 'chase'; e.t = 0; } }
    }
    if (e.K.hop) { const h = (e.t * 1.6) % 1; sp *= h < 0.55 ? 1.6 : 0.15; e.y = h < 0.55 ? Math.sin(h / 0.55 * Math.PI) * 0.35 : 0; }
    else if (e.K.fly) e.y = e.K.fly + Math.sin(e.t * 6 + e.x) * 0.15;
    e.vx += (mx * sp - e.vx) * Math.min(1, dt * 6); e.vz += (mz * sp - e.vz) * Math.min(1, dt * 6);
    e.x += (e.vx + e.kx) * dt; e.z += (e.vz + e.kz) * dt; e.kx *= Math.exp(-dt * 7); e.kz *= Math.exp(-dt * 7);
    if (!e.K.fly) resolve(e, cols);
    // push apart from neighbours
    query(e.x, e.z, e.r, (o) => {
      if (o === e || o.boss) return;
      const ox = e.x - o.x, oz = e.z - o.z, dd = Math.hypot(ox, oz), m = e.r + o.r;
      if (dd < m && dd > 1e-4) { const p = (m - dd) * 0.35; e.x += ox / dd * p; e.z += oz / dd * p; }
    });
    e.face += wrap(Math.atan2(e.vx, e.vz) - e.face) * Math.min(1, dt * 8);
    // touching the hero hurts
    if (d < e.r + hero.r + 0.1) hurtHero(e.K.dmg * (e.elite ? 1.5 : 1) * (e.state === 'charge' ? 1.6 : 1));
    // too far behind: bring it back around
    if (d > 34) { const a = rand(TAU); e.x = hero.x + Math.sin(a) * 22; e.z = hero.z + Math.cos(a) * 19; }
  }
  // draw
  for (const K of Object.values(KINDS)) counts[K.key] = 0;
  for (const e of enemies) {
    if (e.boss || e.dead) continue;
    const K = e.K, i = counts[K.key]++;
    const wob = Math.sin(e.t * 9 + e.x) * 0.08, sq = K.hop ? 1 + (e.y > 0.02 ? 0.15 : -0.1) : 1;
    ee.set(0, e.face, e.state === 'wind' ? Math.sin(e.t * 40) * 0.08 : wob); qq.setFromEuler(ee);
    const s = e.scale * (e.elite && K.key !== 'chief' ? 1.4 : 1);
    mtx.compose(vv.set(e.x, e.y || Math.abs(Math.sin(e.t * 9 + e.x)) * 0.05, e.z), qq, ss.set(s / Math.sqrt(sq), s * sq, s / Math.sqrt(sq)));
    K.mesh.setMatrixAt(i, mtx);
    const f = e.flash > 0 ? 3 : 1;
    if (e.tint) tmpC.copy(e.tint).multiplyScalar(f); else tmpC.setRGB(f, f, f);
    K.mesh.setColorAt(i, tmpC);
  }
  for (const K of Object.values(KINDS)) { K.mesh.count = counts[K.key]; K.mesh.instanceMatrix.needsUpdate = true; K.mesh.instanceColor.needsUpdate = true; }
  // goblin arrows
  for (let i = shots.length - 1; i >= 0; i--) {
    const s = shots[i]; s.life -= dt; s.x += s.vx * dt; s.z += s.vz * dt; s.m.position.set(s.x, 1, s.z);
    if (Math.hypot(hero.x - s.x, hero.z - s.z) < 0.5) { hurtHero(6); s.life = 0; }
    if (s.life <= 0) { freeArrow(s.m); shots.splice(i, 1); }
  }
}
function hurtHero(dmg) {
  if (hero.inv > 0 || G.state !== 'play') return;
  dmg = Math.max(1, dmg - hero.armor);
  hero.hp -= dmg; hero.inv = 0.45; G.hurtFx = Math.min(1, G.hurtFx + 0.5); G.shake = Math.max(G.shake, 0.15); sfx.hurt();
  if (hero.hp <= 0) { hero.hp = 0; gameOver(false); }
}

// ---------- bosses: Old Thornback at 5:00, the Hornet Matriarch at 10:00 ----------
const bosses = [];
const bossBar = $('bossbar');
function spawnBoss(kind) {
  const isQueen = kind === 'queen';
  const parts = isQueen ? makeWasp(true) : makeBoar(true);
  const a = rand(TAU), x = clamp(hero.x + Math.sin(a) * 18, -HALF + 15, HALF - 15), z = clamp(hero.z + Math.cos(a) * 16, -HALF + 15, HALF - 15);
  const hp = isQueen ? 9000 : 3600;
  const e = {
    ...parts, K: { xp: 0, fly: 0 }, kind, boss: true, x, z, y: isQueen ? 3 : 0, vx: 0, vz: 0, kx: 0, kz: 0, hp, max: hp, face: 0, t: 0, flash: 0, hitCd: new Map(),
    r: isQueen ? 1.1 : 1.45, scale: isQueen ? 2 : 2.3, state: 'chase', cyc: 0, name: isQueen ? 'HORNET MATRIARCH' : 'OLD THORNBACK',
  };
  e.root.position.set(x, e.y, z); scene.add(e.root); enemies.push(e); bosses.push(e);
  sfx.roar(); G.shake = 0.6; banner(isQueen ? 'The Hornet Matriarch' : 'Old Thornback', isQueen ? 'Queen of the Briar Hollow' : 'Guardian of the shrine', 3);
  bossBar.hidden = false; bossBar.firstChild.nodeValue = e.name;
}
function updateBoss(e, dt) {
  e.t += dt; e.flash = Math.max(0, e.flash - dt);
  for (const m of e.mats) m.emissive.setScalar(e.flash > 0 ? 0.9 : 0);
  const dx = hero.x - e.x, dz = hero.z - e.z, d = Math.hypot(dx, dz) || 0.01, toHero = Math.atan2(dx, dz);
  if (e.kind === 'thornback') {
    let vx = 0, vz = 0;
    if (e.state === 'chase') { vx = dx / d * 2.4; vz = dz / d * 2.4; e.face += wrap(toHero - e.face) * Math.min(1, dt * 3); if (e.t > 4) { e.state = 'wind'; e.t = 0; e.face = toHero; e.mk = mark('rect', e.x, e.z, { angle: e.face, w: 2.6, len: 15, life: 1.3, fill: 1.0 }); } }
    else if (e.state === 'wind') { if (e.mk) setMark(e.mk, e.x, e.z, e.face); if (Math.random() < dt * 20) emit(e.x, 0.05, e.z, 1, DIRT, { size: 0.15, sp: 2, up: 2 }); if (e.t > 1.0) { e.state = 'charge'; e.t = 0; tone(110, 0.25, 'sawtooth', 0.05, 70); } }
    else if (e.state === 'charge') {
      vx = Math.sin(e.face) * 15; vz = Math.cos(e.face) * 15;
      if (Math.random() < dt * 30) emit(e.x, 0.05, e.z, 1, DIRT, { size: 0.2, sp: 1, up: 2.5 });
      query(e.x, e.z, e.r, (o) => { if (!o.boss) damage(o, 999, e.x, e.z, 14); });    // it tramples its own side too
      if (e.t > 1.3) { e.state = 'chase'; e.t = 0; cracks(e.x, e.z, 2.6, 4); shockwave(e.x, e.z, 3, 0xe8d8b0, 0.35); sfx.slam(); G.shake = 0.4; }
    }
    e.x += (vx + e.kx) * dt; e.z += (vz + e.kz) * dt; e.kx *= Math.exp(-dt * 6); e.kz *= Math.exp(-dt * 6);
    if (resolve(e, cols) && e.state === 'charge') { e.state = 'chase'; e.t = -1.5; cracks(e.x, e.z, 2.6, 4); shockwave(e.x, e.z, 3, 0xe8d8b0, 0.35); sfx.slam(); G.shake = 0.5; }
    if (d < e.r + hero.r) hurtHero(e.state === 'charge' ? 30 : 15);
    const s = Math.sin(e.t * (e.state === 'charge' ? 16 : 6)) * (e.state === 'wind' ? 0 : 1);
    e.legs[0].rotation.x = s * 0.8; e.legs[3].rotation.x = s * 0.8; e.legs[1].rotation.x = -s * 0.8; e.legs[2].rotation.x = -s * 0.8;
    e.root.position.set(e.x, 0, e.z); e.root.rotation.y = e.face;
  } else {
    let ty = 3.2;
    if (e.state === 'chase') {
      e.ang = (e.ang ?? 0) + dt * 0.8;
      const tx = hero.x + Math.cos(e.ang) * 5.5, tz = hero.z + Math.sin(e.ang) * 5.5, k = Math.min(1, dt * 1.6);
      e.x += (tx - e.x) * k; e.z += (tz - e.z) * k; e.face = toHero;
      if (e.t > 3.2) {
        e.t = 0; e.cyc++;
        if (e.cyc % 2 === 0) { spawnRing('wasp', 10, { angle: rand(TAU), dist: 9 }); }
        e.state = 'aim'; e.tx = hero.x; e.tz = hero.z; e.mk = mark('circle', hero.x, hero.z, { r: 2.0, life: 1.3, fill: 0.9 });
      }
    } else if (e.state === 'aim') {
      ty = 4; e.face = toHero;
      if (e.t < 0.65) { e.tx = hero.x; e.tz = hero.z; if (e.mk) setMark(e.mk, e.tx, e.tz); }
      if (e.t > 0.9) { e.state = 'dive'; e.t = 0; e.sx = e.x; e.sz = e.z; e.sy = e.y; }
    } else if (e.state === 'dive') {
      const p = Math.min(1, e.t / 0.32);
      e.x = e.sx + (e.tx - e.sx) * p; e.z = e.sz + (e.tz - e.sz) * p; e.y = ty = e.sy + (0.6 - e.sy) * p * p;
      if (p >= 1) {
        cracks(e.x, e.z, 2.6, 5); shockwave(e.x, e.z, 3.2, 0xf0dca0, 0.4); sfx.slam(); G.shake = 0.45; emit(e.x, 0.2, e.z, 20, DIRT, { size: 0.15, sp: 5, up: 5 });
        if (Math.hypot(hero.x - e.x, hero.z - e.z) < 2.1) hurtHero(30);
        query(e.x, e.z, 2.1, (o) => { if (!o.boss) damage(o, 999, e.x, e.z, 10); });
        e.state = 'stuck'; e.t = 0;
      }
    } else if (e.state === 'stuck') { ty = 0.6; if (e.t > 1.6) { e.state = 'chase'; e.t = 0; } }
    if (e.state !== 'dive') e.y += (ty - e.y) * Math.min(1, dt * 3);
    e.root.position.set(e.x, e.y, e.z); e.root.rotation.y = e.face;
    const flap = Math.sin(G.time * 50) * 0.7; e.wings[0].rotation.z = flap; e.wings[1].rotation.z = -flap;
    e.abd.rotation.x = e.state === 'stuck' || e.state === 'dive' ? 0.9 : 0.1;
  }
}
function bossDeath(e) {
  e.dead = true; scene.remove(e.root); bosses.splice(bosses.indexOf(e), 1); G.bossesDown++;
  G.flash = 1; sfx.slam(); sfx.chest();
  shockwave(e.x, e.z, 7, 0xfff2c0, 0.7, 0.1); cracks(e.x, e.z, 3.5, 8);
  emit(e.x, 1, e.z, 60, [0xffffff, 0xffe08a, 0x7fe8ff], { size: 0.2, sp: 7, up: 8, life: 1.2 });
  for (let k = 0; k < 8; k++) dropGem(e.x + rand(-2, 2), e.z + rand(-2, 2), 25);
  const ch = items.length; dropItem('chest', e.x, e.z); items[ch].big = true;
  if (!bosses.length) bossBar.hidden = true;
  banner(e.kind === 'queen' ? 'The Matriarch falls!' : 'Old Thornback falls!', 'Its treasure holds three gifts.');
}

// ---------- the hero ----------
function updateHero(dt) {
  let ix = (keys.has('right') ? 1 : 0) - (keys.has('left') ? 1 : 0) + stick.x;
  let iz = (keys.has('down') ? 1 : 0) - (keys.has('up') ? 1 : 0) + stick.z;
  const il = Math.hypot(ix, iz); if (il > 1) { ix /= il; iz /= il; }
  const k = Math.min(1, dt * 14);
  hero.vx += (ix * hero.speed - hero.vx) * k; hero.vz += (iz * hero.speed - hero.vz) * k;
  if (il > 0.15) hero.face += wrap(Math.atan2(ix, iz) - hero.face) * Math.min(1, dt * 16);
  hero.x += (hero.vx + hero.kx) * dt; hero.z += (hero.vz + hero.kz) * dt; hero.kx *= Math.exp(-dt * 9); hero.kz *= Math.exp(-dt * 9);
  resolve(hero, cols, bushes.filter((b) => b.alive));
  hero.inv -= dt; hero.atk = Math.max(0, hero.atk - dt);
  hero.hp = Math.min(hero.maxHp, hero.hp + hero.regen * dt);
  // animate
  const sp = Math.hypot(hero.vx, hero.vz); hero.walk += dt * sp * 2.3;
  const sw = Math.sin(hero.walk) * Math.min(1, sp / 3), run = Math.min(1, sp / 6);
  hero.legL.rotation.x = sw * 0.8; hero.legR.rotation.x = -sw * 0.8;
  hero.body.position.y = Math.abs(Math.cos(hero.walk)) * 0.06 * Math.min(1, sp / 3);
  if (hero.atk > 0) {
    const p = 1 - hero.atk / 0.22, e = 1 - Math.pow(1 - p, 3), dir = hero.swingKind === 0 ? 1 : -1;
    hero.armR.rotation.set(-1.45, dir * (-1.5 + e * 2.9), 0); hero.sword.rotation.x = 0;
  } else { hero.armR.rotation.set(-0.55 - sw * 0.25, 0.15, 0.1); hero.sword.rotation.x += (2.55 - hero.sword.rotation.x) * Math.min(1, dt * 14); }
  hero.armL.rotation.set(-0.9, -0.3, 0); hero.shieldG.position.set(0.16, 0.22 + sw * 0.02, 0.27); hero.shieldG.rotation.y = 0.6;
  hero.torso.rotation.x = run * 0.12; hero.cape.rotation.x = 0.1 + run * 0.5 + Math.sin(G.time * 9 + hero.walk) * 0.07 * (0.3 + run);
  hero.root.position.set(hero.x, 0, hero.z); hero.root.rotation.y = hero.face;
  hero.root.visible = hero.inv > 0 ? Math.floor(hero.inv * 20) % 2 === 0 : true;
}

// ---------- time of day: afternoon, dusk, night, then dawn ----------
const C = (h) => new THREE.Color(h);
const SKY = [
  [0, C(0xfff0d2), 2.6, C(0xd0e6ff), 1.6, 0],
  [240, C(0xffb070), 2.1, C(0xe0c0b0), 1.4, 0.12],
  [420, C(0x90a0e0), 1.7, C(0x8090c0), 1.35, 0.45],
  [840, C(0x8898d8), 1.6, C(0x7888c0), 1.3, 0.5],
  [900, C(0xffc8a0), 2.2, C(0xd8d0e0), 1.4, 0.1],
];
function updateSky() {
  let a = SKY[0], b = SKY[SKY.length - 1];
  for (let i = 0; i < SKY.length - 1; i++) if (G.run >= SKY[i][0] && G.run <= SKY[i + 1][0]) { a = SKY[i]; b = SKY[i + 1]; }
  const t = b[0] === a[0] ? 1 : clamp((G.run - a[0]) / (b[0] - a[0]), 0, 1);
  sun.color.copy(a[1]).lerp(b[1], t); sun.intensity = a[2] + (b[2] - a[2]) * t;
  hemi.color.copy(a[3]).lerp(b[3], t); hemi.intensity = a[4] + (b[4] - a[4]) * t;
  const night = a[5] + (b[5] - a[5]) * t;
  post.material.uniforms.uNight.value = night;
  lantern.intensity = night * 16; lantern.position.set(hero.x, 2.4, hero.z);
  // fireflies come out at night
  if (night > 0.4 && Math.random() < 0.05 * night) emit(cam.x + rand(-16, 16), rand(0.5, 2), cam.z + rand(-10, 10), 1, [0xd8ff80, 0xfff0a0], { size: 0.07, g: -0.1, up: 0.3, upMin: -0.2, sp: 0.4, life: 3, drag: 0.1 });
  mist.update(cam.x, cam.z, 0.3 * (1 - night));
}

// ---------- HUD ----------
const DIG = ['111101101101111', '010110010010111', '111001111100111', '111001111001111', '101101111001001', '111100111001111', '111100111101111', '111001001001001', '111101111101111', '111101111001111'];
function digits(n, x, y, color = '#f4f0dc', s = 1) {
  const str = String(n);
  for (let c = 0; c < str.length; c++) {
    const g = DIG[+str[c]]; if (!g) continue;
    for (let j = 0; j < 5; j++) for (let i = 0; i < 3; i++) if (g[j * 3 + i] === '1') { hud.fillStyle = '#141a10'; hud.fillRect(x + (c * 4 + i) * s - 1, y + j * s - 1, s + 2, s + 2); }
    for (let j = 0; j < 5; j++) for (let i = 0; i < 3; i++) if (g[j * 3 + i] === '1') { hud.fillStyle = color; hud.fillRect(x + (c * 4 + i) * s, y + j * s, s, s); }
  }
}
const proj = new THREE.Vector3();
function toScreen(x, y, z) { proj.set(x, y, z).project(camera); return [Math.round((proj.x * 0.5 + 0.5) * W), Math.round((-proj.y * 0.5 + 0.5) * H)]; }
const timerEl = $('timer'), killsEl = $('kills');
function drawHud(dt) {
  hud.clearRect(0, 0, W, H);
  if (G.state === 'title') return;
  // XP bar across the top
  hud.fillStyle = '#141a10'; hud.fillRect(0, 0, W, 5);
  hud.fillStyle = '#1f4a6a'; hud.fillRect(1, 1, W - 2, 3);
  hud.fillStyle = '#4ab8ff'; hud.fillRect(1, 1, Math.round((W - 2) * clamp(G.xp / G.need, 0, 1)), 3);
  hud.fillStyle = 'rgba(255,255,255,0.4)'; hud.fillRect(1, 1, Math.round((W - 2) * clamp(G.xp / G.need, 0, 1)), 1);
  digits(G.level, W - 4 - String(G.level).length * 4, 8, '#9fe8ff');
  // health bar under the hero
  const [hx, hy] = toScreen(hero.x, -0.2, hero.z), w = 16;
  hud.fillStyle = '#141a10'; hud.fillRect(hx - w / 2 - 1, hy + 2, w + 2, 4);
  hud.fillStyle = '#4a1a16'; hud.fillRect(hx - w / 2, hy + 3, w, 2);
  hud.fillStyle = hero.hp / hero.maxHp < 0.3 && Math.floor(G.time * 6) % 2 ? '#ffffff' : '#e8443a'; hud.fillRect(hx - w / 2, hy + 3, Math.ceil(w * hero.hp / hero.maxHp), 2);
  // damage numbers
  for (let i = numbers.length - 1; i >= 0; i--) {
    const n = numbers[i]; n.t += dt;
    if (n.t > 0.6) { numbers.splice(i, 1); continue; }
    const [sx, sy] = toScreen(n.x, n.y + n.t * 1.2, n.z);
    digits(n.v, sx - String(n.v).length * 2, sy, n.big ? '#ffd34a' : '#ffffff');
  }
  // boss health
  if (bosses.length) {
    const B = bosses[0], bw = Math.min(140, W - 40), x = Math.round((W - bw) / 2), y = H - 12;
    hud.fillStyle = '#141a10'; hud.fillRect(x - 1, y - 1, bw + 2, 6);
    hud.fillStyle = '#4a1a16'; hud.fillRect(x, y, bw, 4);
    hud.fillStyle = '#c83a2a'; hud.fillRect(x, y, Math.round(bw * Math.max(0, B.hp) / B.max), 4);
  }
  // arrows pointing at off-screen items
  for (const it of items) {
    const [sx, sy] = toScreen(it.x, 0.5, it.z);
    if (sx > 4 && sx < W - 4 && sy > 8 && sy < H - 4) continue;
    const cx = clamp(sx, 6, W - 6), cy = clamp(sy, 10, H - 6);
    hud.fillStyle = it.kind === 'chest' ? '#ffd34a' : it.kind === 'heart' ? '#e8443a' : '#9fe8ff';
    hud.fillRect(cx - 1, cy - 1, 3, 3);
  }
  const t = Math.max(0, G.run), m = Math.floor(t / 60), s = Math.floor(t % 60);
  timerEl.textContent = `${m}:${String(s).padStart(2, '0')}`;
  killsEl.textContent = `☠ ${G.kills}`;
}
let bannerT = 0;
const bannerEl = $('banner');
function banner(title, sub = '', t = 2.6) { bannerEl.innerHTML = `<b>${title}</b>${sub ? `<span>${sub}</span>` : ''}`; bannerEl.classList.add('on'); bannerT = t; }

// ---------- camera ----------
const cam = { x: hero.x, z: hero.z };
function updateCamera(dt) {
  const k = 1 - Math.exp(-dt * 6);
  cam.x += (hero.x - cam.x) * k; cam.z += (hero.z - cam.z) * k;
  const s = G.shake > 0 ? G.shake * 0.6 : 0, ox = rand(-s, s), oz = rand(-s, s), D = 29;
  camera.position.set(cam.x + ox, D * 0.8, cam.z + D * 0.6 + oz); camera.lookAt(cam.x + ox, 0, cam.z + oz);
  sun.target.position.set(cam.x, 0, cam.z); sun.position.copy(sun.target.position).addScaledVector(SUN_DIR, 60);
  U.uPlayer.value.set(hero.x, 0, hero.z);
}

// ---------- start, pause, end ----------
const titleEl = $('title'), pauseEl = $('pause'), endEl = $('end');
function startRun(weapon) {
  if (G.state !== 'title') return;
  audio(); owned.weapons[weapon] = 1; renderBuild();
  G.state = 'play'; titleEl.classList.add('gone'); setTimeout(() => titleEl.remove(), 800);
  banner('Survive until dawn', 'Weapons fire on their own. Collect gems to grow stronger.', 3.5);
}
for (const b of document.querySelectorAll('[data-start]')) b.addEventListener('click', () => startRun(b.dataset.start));
function setPause(on) {
  if (on && G.state === 'play') { G.state = 'pause'; pauseEl.hidden = false; }
  else if (!on && G.state === 'pause') { G.state = 'play'; pauseEl.hidden = true; }
}
$('resume').addEventListener('click', () => setPause(false));
function gameOver(won) {
  if (G.state === 'over') return;
  G.state = 'over'; G.won = won; G.endT = 0;
  if (won) { sfx.dawn(); for (const e of enemies) if (!e.boss) kill(e); } else { sfx.die(); G.slow = 0.25; }
  const best = Math.max(+(localStorage.getItem('tm-survive-best') || 0), Math.floor(G.run));
  localStorage.setItem('tm-survive-best', best);
  setTimeout(() => {
    $('endTitle').textContent = won ? 'Dawn breaks over Thornmeadow' : 'You fell in the meadow';
    $('endStats').innerHTML = `Survived <b>${Math.floor(G.run / 60)}:${String(Math.floor(G.run % 60)).padStart(2, '0')}</b> &middot; Level <b>${G.level}</b> &middot; <b>${G.kills}</b> defeated<br>Best <b>${Math.floor(best / 60)}:${String(best % 60).padStart(2, '0')}</b>`;
    endEl.hidden = false;
  }, won ? 2500 : 1800);
}
$('again').addEventListener('click', () => location.reload());

// ---------- main loop ----------
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  let dt = clamp((now - last) / 1000, 0, DT_CAP); last = now;
  G.time += dt; U.uTime.value = G.time;
  if (pressed.has('pause')) setPause(G.state === 'play');
  if (G.state === 'play') {
    if (G.chestQueue > 0) { G.chestQueue--; openCards('Treasure!'); }
    else if (G.pendingLevels > 0) { G.pendingLevels--; openCards(`Level ${G.level}!`); }
  }
  if (G.state === 'cards') updateCards();
  if (G.state === 'play' || G.state === 'over') {
    const sdt = dt * (G.state === 'over' ? G.slow : 1);
    starBudget = Math.min(starBudget + sdt * 25, 6);
    if (G.state === 'play') {
      G.run += sdt;
      updateHero(sdt); direct(sdt); fireWeapons(sdt);
      if (G.run >= RUN_LENGTH && !G.won) gameOver(true);
    } else { hero.root.rotation.z = G.won ? 0 : Math.min(1.4, hero.root.rotation.z + sdt * 3); }
    updateEnemies(sdt); updateGems(sdt); updateItems(sdt); updateMarks(sdt);
    updateParticles(sdt); updateVfx(sdt); updateSky();
  }
  G.shake = Math.max(0, G.shake - dt * 1.5); G.hurtFx = Math.max(0, G.hurtFx - dt * 2.5); G.flash = Math.max(0, G.flash - dt * 2);
  if (bannerT > 0) { bannerT -= dt; if (bannerT <= 0) bannerEl.classList.remove('on'); }
  updateCamera(dt);
  post.material.uniforms.uHurt.value = G.hurtFx; post.material.uniforms.uFlash.value = G.flash;
  renderer.setRenderTarget(rt); renderer.render(scene, camera);
  renderer.setRenderTarget(null); renderer.render(postScene, postCam);
  drawHud(dt);
  pressed.clear();
}
$('loading').remove();
requestAnimationFrame(frame);
// ?start=sword skips the title; ?t=300 starts later in the night; ?debug exposes state for testing.
if (Q.has('t')) { G.run = +Q.get('t'); for (const ev of EVENTS) if (ev.at < G.run - 1) ev.done = true; }
if (Q.has('start')) startRun(Q.get('start') || 'sword');
if (Q.has('debug')) window.TS = { G, hero, enemies, gems, owned, items, bosses, renderer, camera, THREE, spawnRing, spawnBoss, openCards, applyChoice, WEAPONS, PASSIVES, dogs };
