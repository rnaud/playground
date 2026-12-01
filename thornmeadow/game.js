// Thornmeadow — a small action-RPG vertical slice in a low-resolution 3D pixel style.
import * as THREE from 'three';
import {
  HALF, START, CAMP, CIRCLE, ARENA, GATE, DIG_SPOTS, U, Colliders, resolve,
  buildGround, buildGrass, buildFlowers, buildProps, buildBushes,
} from './world.js';
import {
  makeHero, makeDog, makeSlime, makeBoar, makeHermit, makeCampfire, makeTent, makeRunestone,
  makeStandingStone, makeChest, makeGate, makePickup,
} from './actors.js';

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
scene.background = new THREE.Color(0x2d4a26);
const camera = new THREE.PerspectiveCamera(30, 16 / 9, 5, 200);
const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter });
const post = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
  uniforms: { tDiffuse: { value: rt.texture }, uRes: { value: new THREE.Vector2(4, 4) }, uFade: { value: 1 }, uHurt: { value: 0 }, uFlash: { value: 0 },
    uSat: { value: 0.9 }, uGain: { value: new THREE.Vector3(1.08, 1.04, 1.06) }, uLift: { value: new THREE.Vector3(0.012, 0.01, 0.008) } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform vec2 uRes; uniform float uFade, uHurt, uFlash, uSat; uniform vec3 uGain, uLift; varying vec2 vUv;
    void main(){
      vec2 px = 1.0 / uRes;
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      // tilt-shift: soften the far top and the near bottom
      float b = smoothstep(0.28, 0.5, vUv.y - 0.5) + smoothstep(0.38, 0.5, 0.5 - vUv.y) * 0.5;
      if (b > 0.0) {
        vec3 s = c;
        s += texture2D(tDiffuse, vUv + vec2(px.x, 0.0)).rgb + texture2D(tDiffuse, vUv - vec2(px.x, 0.0)).rgb;
        s += texture2D(tDiffuse, vUv + vec2(0.0, px.y)).rgb + texture2D(tDiffuse, vUv - vec2(0.0, px.y)).rgb;
        s += texture2D(tDiffuse, vUv + px).rgb + texture2D(tDiffuse, vUv - px).rgb;
        s += texture2D(tDiffuse, vUv + vec2(px.x, -px.y)).rgb + texture2D(tDiffuse, vUv + vec2(-px.x, px.y)).rgb;
        c = mix(c, s / 9.0, b);
      }
      // grade in display space, matched to the reference: softer saturation, warmer, a little lifted
      c = mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      c = mix(vec3(l), c, uSat) * uGain + uLift;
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
  const scale = Math.max(2, Math.round(innerHeight / 190));
  W = Math.ceil(innerWidth / scale); H = Math.ceil(innerHeight / scale);
  renderer.setSize(W, H, false); rt.setSize(W, H);
  post.material.uniforms.uRes.value.set(W, H);
  camera.aspect = W / H; camera.updateProjectionMatrix();
  hudC.width = W; hudC.height = H;
}
addEventListener('resize', resize); resize();

// ---------- lights ----------
const hemi = new THREE.HemisphereLight(0xd0e6ff, 0x52703a, 1.6); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff0d2, 2.6);
const SUN_DIR = new THREE.Vector3(1, 1.25, -0.35).normalize();
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -32, right: 32, top: 32, bottom: -32, near: 1, far: 120 });
sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.02;
scene.add(sun, sun.target);

// ---------- world ----------
const cols = new Colliders();
buildGround(scene);
const grass = buildGrass(scene);
buildFlowers(scene);
buildProps(scene, cols);
const bushes = buildBushes(scene);

const camp = makeCampfire(); camp.root.position.set(CAMP.x + 1.6, 0, CAMP.z); scene.add(camp.root);
cols.add({ x: CAMP.x + 1.6, z: CAMP.z, r: 0.7 });
const hermit = makeHermit(); hermit.root.position.set(CAMP.x, 0, CAMP.z); hermit.root.rotation.y = Math.PI / 2; scene.add(hermit.root);
cols.add({ x: CAMP.x, z: CAMP.z, r: 0.55 });
const tent = makeTent(); tent.root.position.set(CAMP.x - 2.2, 0, CAMP.z - 2.4); tent.root.rotation.y = 0.3; scene.add(tent.root);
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
const chest = { ...makeChest(), x: CIRCLE.x, z: CIRCLE.z, r: 0.75, shown: false, rise: 0, open: false };
chest.root.position.set(chest.x, -1.2, chest.z); chest.root.visible = false; scene.add(chest.root);
const chestCol = cols.add({ x: chest.x, z: chest.z, r: 0.75, off: true });

const gate = { ...makeGate(), open: 0, opening: false };
gate.root.position.set(GATE.x, 0, GATE.z); scene.add(gate.root);
const gateCol = cols.add({ x0: -2.2, x1: 2.2, z0: GATE.z - 0.5, z1: GATE.z + 0.5 });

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
  fanfare: () => [523, 523, 523, 698, 880, 784, 1047].forEach((f, i) => tone(f, i === 6 ? 1.0 : 0.16, 'square', 0.05, 0, [0, .14, .28, .42, .7, .98, 1.12][i])),
};

// ---------- input ----------
const keys = new Set(), pressed = new Set();
const KEYMAP = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  Space: 'attack', KeyJ: 'attack', KeyK: 'shield', ShiftLeft: 'shield', ShiftRight: 'shield', KeyE: 'act', Enter: 'act', KeyL: 'act',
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
};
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

// ---------- pickups ----------
const pickups = [];
function drop(kind, x, z, pop = true) {
  const m = makePickup(kind); scene.add(m);
  const a = rand(TAU), s = pop ? rand(1, 2.5) : 0;
  const p = { kind, mesh: m, x, z, y: 0.4, vy: pop ? 5 : 0, vx: Math.cos(a) * s, vz: Math.sin(a) * s, t: 0, life: kind.startsWith('gem') || kind === 'heart' ? 22 : 1e9 };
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
      else say('Hermit Orrin', ['The meadow breathes easier. Thank you, friend. Sit by the fire a while.']);
    },
  },
  {
    get x() { return chest.x; }, get z() { return chest.z; }, r: 1.9, y: 1.2,
    get on() { return chest.shown && chest.rise >= 1 && !chest.open; },
    act() {
      chest.open = true; G.openT = 0;
      setTimeout(() => {
        hero.key = true; sfx.item(); showBanner('You got the Shrine Key!', 'It is warm, and hums faintly.');
        const k = makePickup('key'); k.position.set(chest.x, 1.2, chest.z); scene.add(k); G.keyShow = { m: k, t: 0 };
      }, 500);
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
function nearestInteractable() {
  let best = null, bd = 1e9;
  for (const it of interactables) {
    if (it.on === false) continue;
    const d = Math.hypot(hero.x - it.x, hero.z - it.z);
    if (d < it.r && d < bd) { bd = d; best = it; }
  }
  return best;
}

// ---------- combat helpers ----------
function hurtHero(dmg, sx, sz) {
  if (G.dying || hero.inv > 0) return 'none';
  const a = Math.atan2(sx - hero.x, sz - hero.z);
  if (hero.shield && Math.abs(wrap(a - hero.face)) < 1.3) {
    sfx.clang(); emit(hero.x + Math.sin(hero.face) * 0.6, 1, hero.z + Math.cos(hero.face) * 0.6, 8, SPARK, { size: 0.08, life: 0.3 });
    hero.kx -= Math.sin(a) * 6; hero.kz -= Math.cos(a) * 6; return 'blocked';
  }
  hero.hp = Math.max(0, hero.hp - dmg); hero.inv = 1.1; G.hurtFx = 1; G.shake = Math.max(G.shake, 0.25); G.hitstop = 0.06;
  hero.kx -= Math.sin(a) * 11; hero.kz -= Math.cos(a) * 11; sfx.hurt();
  if (hero.hp <= 0) { G.dying = 2.2; sfx.die(); }
  return 'hit';
}
function flash(e, t = 0.12) { e.flash = t; }
function hurtEnemy(e, dmg, sx, sz, knock = 9) {
  if (e.dead) return;
  e.hp -= dmg; flash(e); sfx.hit(); G.hitstop = 0.05;
  const a = Math.atan2(e.x - sx, e.z - sz);
  const k = e.type === 'boss' ? knock * 0.15 : e.type === 'boar' ? knock * 0.6 : knock;
  e.kx += Math.sin(a) * k; e.kz += Math.cos(a) * k;
  emit(e.x, 0.6, e.z, 6, SPARK, { size: 0.09, life: 0.3, up: 3 });
  if (e.hp <= 0) killEnemy(e);
}
function killEnemy(e) {
  if (e.type === 'boss') { e.state = 'dying'; e.t = 2.2; sfx.roar(); return; }
  e.dead = true; scene.remove(e.root);
  emit(e.x, 0.4, e.z, 18, e.type === 'slime' ? [0x3f9fb2, 0x8fd8d8, 0x2a7a8a] : [0x4b3326, 0x6b4a33, 0xffffff], { size: 0.16, sp: 4 });
  emit(e.x, 0.3, e.z, 10, [0xe8e8e0, 0xc8c8c0], { size: 0.25, g: -1, up: 1, life: 0.9, sp: 1.2 });
  sfx.splat();
  if (e.type === 'boar') { drop('gem5', e.x, e.z); loot(e.x, e.z, 1, 0.5); } else loot(e.x, e.z, 0.7, 0.35);
}

// ---------- hero update ----------
const ATK = 0.24;
function updateHero(dt) {
  let ix = (keys.has('right') ? 1 : 0) - (keys.has('left') ? 1 : 0) + stick.x;
  let iz = (keys.has('down') ? 1 : 0) - (keys.has('up') ? 1 : 0) + stick.z;
  const il = Math.hypot(ix, iz); if (il > 1) { ix /= il; iz /= il; }
  hero.shield = keys.has('shield') && hero.atk <= 0;
  if (pressed.has('attack') && hero.atkCd <= 0) {
    hero.atk = ATK; hero.atkCd = 0.34; hero.hits.clear(); hero.cutDone = false; sfx.swing();
    if (il > 0.2) hero.face = Math.atan2(ix, iz);
  }
  if (pressed.has('act')) { const it = nearestInteractable(); if (it) it.act(); }
  const speed = hero.shield ? 2.6 : hero.atk > 0 ? 1.8 : 6.2;
  const k = Math.min(1, dt * 14);
  hero.vx += (ix * speed - hero.vx) * k; hero.vz += (iz * speed - hero.vz) * k;
  if (il > 0.15 && !hero.shield && hero.atk <= 0) {
    const target = Math.atan2(ix, iz); hero.face += wrap(target - hero.face) * Math.min(1, dt * 16);
  }
  hero.x += (hero.vx + hero.kx) * dt; hero.z += (hero.vz + hero.kz) * dt;
  hero.kx *= Math.exp(-dt * 9); hero.kz *= Math.exp(-dt * 9);
  resolve(hero, cols, bushes.filter((b) => b.alive));
  hero.atk = Math.max(0, hero.atk - dt); hero.atkCd -= dt; hero.inv -= dt;
  // the sword
  if (hero.atk > 0) {
    const fx = Math.sin(hero.face), fz = Math.cos(hero.face);
    const inArc = (x, z, r, reach = 2.0) => {
      const dx = x - hero.x, dz = z - hero.z, d = Math.hypot(dx, dz);
      return d < reach + r && Math.abs(wrap(Math.atan2(dx, dz) - hero.face)) < 1.45;
    };
    for (const e of enemies) {
      if (e.dead || hero.hits.has(e) || e.state === 'sleep' || e.state === 'dying') continue;
      if (!inArc(e.x, e.z, e.r)) continue;
      hero.hits.add(e);
      if (e.type === 'boss' && e.state !== 'stun') {
        sfx.clang(); emit(e.x - fx * e.r, 1.4, e.z - fz * e.r, 10, SPARK, { size: 0.09, life: 0.3 });
        hero.kx -= fx * 7; hero.kz -= fz * 7; G.hitstop = 0.04;
        if (!G.toldTough) { G.toldTough = true; showBanner('Its hide turns your blade!', 'Make it charge into stone.'); }
      } else hurtEnemy(e, 2, hero.x, hero.z);
    }
    for (const b of bushes) {
      if (!b.alive || !inArc(b.x, b.z, b.r, 1.8)) continue;
      b.alive = false; scene.remove(b.mesh); sfx.cut();
      emit(b.x, 0.5, b.z, 16, LEAF, { size: 0.13, sp: 3, up: 4, life: 0.9 });
      loot(b.x, b.z, 0.45, 0.3);
    }
    for (const r of runes) {
      if (hero.hits.has(r) || !inArc(r.x, r.z, r.r, 1.9)) continue;
      hero.hits.add(r);
      if (G.flags.solved) { sfx.chime(r.idx); continue; }
      r.lit = 9; sfx.chime(r.idx); emit(r.x, 1.4, r.z, 10, [0x7fe8ff, 0xd0ffff], { size: 0.1, g: -2, up: 2, life: 0.8 });
    }
    if (!hero.cutDone && hero.atk < ATK * 0.5) {
      hero.cutDone = true;
      const cut = grass.cut(hero.x + fx * 1.0, hero.z + fz * 1.0, 1.05);
      for (const t of cut) {
        emit(t.x, 0.3, t.z, 3, CLIP, { size: 0.08, sp: 2, up: 3, life: 0.6 });
        if (Math.random() < 0.06) loot(t.x, t.z, 1, 0.4);
      }
    }
  }
  // animate
  const R = hero.root; R.position.set(hero.x, 0, hero.z); R.rotation.y = hero.face;
  const sp = Math.hypot(hero.vx, hero.vz);
  hero.walk += dt * sp * 2.3;
  const sw = Math.sin(hero.walk) * Math.min(1, sp / 3);
  hero.legL.rotation.x = sw * 0.8; hero.legR.rotation.x = -sw * 0.8;
  hero.body.position.y = Math.abs(Math.cos(hero.walk)) * 0.06 * Math.min(1, sp / 3);
  const run = Math.min(1, sp / 6);
  if (hero.atk > 0) {
    const p = 1 - hero.atk / ATK, e = 1 - Math.pow(1 - p, 3);
    hero.armR.rotation.x = -1.45; hero.armR.rotation.y = -1.5 + e * 2.9; hero.armR.rotation.z = 0;
    hero.sword.rotation.x = 0;
    hero.torso.rotation.y = -0.4 + e * 0.8;
  } else {
    // sword resting upright against the shoulder
    hero.armR.rotation.x = -0.55 - sw * 0.25; hero.armR.rotation.y = 0.15; hero.armR.rotation.z = 0.1;
    hero.sword.rotation.x += (2.55 - hero.sword.rotation.x) * Math.min(1, dt * 14);
    hero.torso.rotation.y *= 0.8;
  }
  // shield in front; raised and centred while blocking
  const sg = hero.shieldG, up = hero.shield ? 1 : 0;
  sg.position.set(0.16 - up * 0.14, 0.22 + up * 0.12 + sw * 0.02, 0.27 + up * 0.13);
  sg.rotation.y = 0.6 * (1 - up);
  hero.armL.rotation.x = -0.9 - up * 0.4; hero.armL.rotation.y = -0.3;
  hero.torso.rotation.x = run * 0.12;
  // cape streams out behind when running
  hero.cape.rotation.x = 0.1 + run * 0.5 + Math.sin(G.time * 9 + hero.walk) * 0.07 * (0.3 + run);
  R.visible = hero.inv > 0 ? Math.floor(hero.inv * 18) % 2 === 0 : true;
  // footstep dust and grass rustle
  if (sp > 3 && Math.random() < dt * 6) emit(hero.x, 0.05, hero.z, 1, [0x9cbf68, 0x7fa24e], { size: 0.06, sp: 0.6, up: 1.2, life: 0.4 });
}

// ---------- dog ----------
function updateDog(dt) {
  dog.bite -= dt; dog.barkT -= dt;
  let tx, tz, speed = 0, want = 'follow';
  // nearest threat close to the hero
  let tgt = null, td = 1e9;
  for (const e of enemies) {
    if (e.dead || e.type === 'boss' || e.state === 'sleep') continue;
    const dh = Math.hypot(e.x - hero.x, e.z - hero.z), dd = Math.hypot(e.x - dog.x, e.z - dog.z);
    if (dh < 7.5 && dd < td) { td = dd; tgt = e; }
  }
  const bossAwake = !boss.dead && G.flags.bossStarted && boss.state !== 'dying';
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
      if (dog.bite <= 0) { dog.bite = 1.1; hurtEnemy(tgt, 1, dog.x, dog.z, 5); sfx.bark(); dog.hop = 0.25; }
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
    if (e.type === 'slime') updateSlime(e, dt, dx, dz, dh);
    else updateBoar(e, dt, dx, dz, dh);
    // keep enemies apart
    for (const o of enemies) {
      if (o === e || o.dead) continue;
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
    const a = Math.atan2(-dx, -dz); e.kx += Math.sin(a) * (r === 'blocked' ? 9 : 4); e.kz += Math.cos(a) * (r === 'blocked' ? 9 : 4);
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
      e.head.rotation.x = Math.sin(G.time * 24) * 0.12; legSpeed = 0;
      e.legs[0].rotation.x = Math.sin(G.time * 20) * 0.6;
      if (Math.random() < dt * 12) emit(e.x, 0.05, e.z, 1, DIRT, { size: 0.08 * S, sp: 1.5, up: 2 });
      if (e.t <= 0) {
        e.state = 'charge'; e.t = isBoss ? 2.4 : 1.3; e.dirx = Math.sin(e.face); e.dirz = Math.cos(e.face); e.hitThisCharge = false;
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
        if (r === 'blocked') {
          if (!isBoss) { e.state = 'stun'; e.t = 1.8; e.kx = -e.dirx * 6; e.kz = -e.dirz * 6; G.shake = 0.3; vx = vz = 0; }
          else { hero.kx += e.dirx * 14; hero.kz += e.dirz * 14; }
        }
      }
      if (e.t <= 0 && e.state === 'charge') { e.state = 'recover'; e.t = 0.8; }
      break;
    }
    case 'stun':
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

// ---------- world things ----------
function updateWorld(dt) {
  // campfire
  const fl = Math.sin(G.time * 17) * 0.5 + Math.sin(G.time * 29) * 0.3;
  camp.flames.forEach((f, i) => { f.scale.set(1 + fl * 0.08, 1 + fl * 0.18 * (i + 1) * 0.5, 1 + fl * 0.08); f.rotation.y = G.time * (i + 1); });
  camp.light.intensity = 6 + fl * 1.5;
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
    chest.shown = true; chest.root.visible = true;
    showBanner('The old stones sing!', 'A chest rises from the earth.');
  }
  if (chest.shown && chest.rise < 1) {
    chest.rise = Math.min(1, chest.rise + dt * 0.6);
    chest.root.position.y = -1.2 + chest.rise * 1.2;
    if (Math.random() < dt * 30) emit(chest.x, 0.1, chest.z, 1, DIRT, { size: 0.1, sp: 2.5, up: 3, spread: 0.6 });
    if (chest.rise >= 1) { chestCol.off = false; G.shake = 0.15; }
  }
  if (chest.open) chest.lid.rotation.x = Math.max(-1.9, chest.lid.rotation.x - dt * 6);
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
    $('bossbar').hidden = false;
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
      else if (p.kind === 'container') {
        hero.maxHp += 2; hero.hp = hero.maxHp; sfx.fanfare(); G.ended = true;
        emit(hero.x, 1.5, hero.z, 40, [0xff6080, 0xffe08a, 0xffffff], { size: 0.12, sp: 3, up: 6 });
        setTimeout(() => { $('endTime').textContent = fmtTime(G.playTime); $('endGems').textContent = hero.gems; $('end').hidden = false; }, 1600);
        showBanner('Heart Container!', 'Your life grows by one heart.', 3.5);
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
  showBanner('You wake up...', 'Biscuit licks your face.', 2);
}

// ---------- HUD (drawn at the game's own pixel size) ----------
const HEART = ['0110110', '1111111', '1111111', '0111110', '0011100', '0001000'];
const GEM = ['00100', '01110', '11011', '11111', '01110', '00100'];
const KEY = ['0110000', '1001111', '0110101'];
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
function toScreen(x, y, z) { proj.set(x, y, z).project(camera); return [Math.round((proj.x * 0.5 + 0.5) * W), Math.round((-proj.y * 0.5 + 0.5) * H)]; }
function drawHud() {
  hud.clearRect(0, 0, W, H);
  if (!G.started) return;
  for (let k = 0; k < hero.maxHp / 2; k++) {
    const v = hero.hp - k * 2, x = 6 + k * 9, y = 6;
    if (v >= 2) sprite(HEART, x, y, '#e8443a'); else if (v === 1) sprite(HEART, x, y, '#e8443a', '#141a10', 4, '#4a1a16'); else sprite(HEART, x, y, '#4a1a16');
  }
  for (let k = 0; k < Math.floor(hero.maxHp / 2); k++) { const v = hero.hp - k * 2; if (v >= 1) { hud.fillStyle = '#ffb0a0'; hud.fillRect(7 + k * 9, 7, 1, 1); } }
  sprite(GEM, 6, 16, '#5ae070'); hud.fillStyle = '#d8ffe0'; hud.fillRect(8, 17, 1, 1);
  digits(hero.gems, 14, 16);
  if (hero.key) sprite(KEY, 6, 26, '#ffd34a');
  // interaction marker
  const it = !G.dialog && nearestInteractable();
  if (it) {
    const [sx, sy] = toScreen(it.x, it.y ?? 1.8, it.z), b = Math.round(Math.sin(G.time * 6) * 1.5);
    sprite(['1111111', '0111110', '0011100', '0001000'], sx - 3, sy - 6 + b, '#ffffff');
  }
  // boss health
  if (G.flags.bossStarted && !boss.dead) {
    const w = Math.min(120, W - 40), x = Math.round((W - w) / 2), y = H - 12;
    hud.fillStyle = '#141a10'; hud.fillRect(x - 1, y - 1, w + 2, 6);
    hud.fillStyle = '#4a1a16'; hud.fillRect(x, y, w, 4);
    hud.fillStyle = boss.state === 'stun' ? '#ffd060' : '#c83a2a'; hud.fillRect(x, y, Math.round(w * Math.max(0, boss.hp) / boss.max), 4);
    hud.fillStyle = 'rgba(255,255,255,0.35)'; hud.fillRect(x, y, Math.round(w * Math.max(0, boss.hp) / boss.max), 1);
  }
}

// ---------- camera ----------
const cam = { x: START.x, z: START.z, zoom: 1 };
addEventListener('wheel', (e) => { cam.zoom = clamp(cam.zoom * (e.deltaY > 0 ? 1.08 : 0.93), 0.6, 1.6); }, { passive: true });
const k0 = (dt) => 1 - Math.exp(-dt * 2);
function updateCamera(dt) {
  let tx = hero.x + Math.sin(hero.face) * 1.2, tz = hero.z + Math.cos(hero.face) * 0.8;
  const fight = G.flags.bossStarted && !G.flags.bossDead;
  if (fight) { tx = tx * 0.5 + boss.x * 0.5; tz = tz * 0.5 + boss.z * 0.5 + 1.5; }
  cam.fz = (cam.fz ?? 1) + ((fight ? 1.18 : 1) - (cam.fz ?? 1)) * k0(dt);
  const k = 1 - Math.exp(-dt * 5);
  cam.x += (tx - cam.x) * k; cam.z += (tz - cam.z) * k;
  const s = G.shake > 0 ? G.shake * 0.6 : 0;
  const ox = rand(-s, s), oz = rand(-s, s);
  const D = 25 * cam.zoom * cam.fz;
  camera.position.set(cam.x + ox, D * 0.8, cam.z + D * 0.6 + oz);
  camera.lookAt(cam.x + ox, 0, cam.z + oz);
  sun.target.position.set(cam.x, 0, cam.z);
  sun.position.copy(sun.target.position).addScaledVector(SUN_DIR, 60);
  U.uPlayer.value.set(hero.x, 0, hero.z);
}

// ---------- main loop ----------
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  let dt = clamp((now - last) / 1000, 0, 0.05); last = now;
  G.time += dt; U.uTime.value = G.time;
  if (G.hitstop > 0) { G.hitstop -= dt; dt *= 0.05; }
  if (G.started) {
    if (G.dialog) updateDialog(dt);
    else if (G.dying > 0) {
      G.dying -= dt;
      hero.root.rotation.z = Math.min(1.4, hero.root.rotation.z + dt * 3);
      G.fade = clamp(G.dying / 1.2, 0, 1);
      if (G.dying <= 0) { hero.root.rotation.z = 0; respawn(); }
    } else {
      G.playTime += dt;
      G.fade = Math.min(1, G.fade + dt * 1.5);
      updateHero(dt); updateDog(dt); updateEnemies(dt);
    }
    updateWorld(dt);
  }
  updateParticles(dt);
  G.shake = Math.max(0, G.shake - dt * 1.5); G.hurtFx = Math.max(0, G.hurtFx - dt * 3); G.flash = Math.max(0, G.flash - dt * 2);
  if (bannerT > 0) { bannerT -= dt; if (bannerT <= 0) banner.classList.remove('on'); }
  goal.textContent = G.started ? goalText() : '';
  if (G.flags.bossStarted && !boss.dead) $('bossfill').style.width = `${Math.max(0, boss.hp) / boss.max * 100}%`;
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
if (Q.has('debug')) window.TM = { G, hero, dog, enemies, boss, runes, chest, gate, keys, pressed, grass, cam, renderer, rt, scene, camera, THREE, post, sun, hemi, bushes };
