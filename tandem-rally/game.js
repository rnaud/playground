import * as THREE from 'three';
import { Kart, kartBumps, DT, CLASSES } from './physics.js';
import { buildTrack, HALF, WALL } from './track.js';
import { makeKart, makeItemMesh, makeGiftBox, buildWorld, toon } from './models.js';
import { Sound } from './sound.js';

const TEAMS = [
  { name: 'Clover & Pip', riders: ['bunny', 'mouse'], cls: 'light', color: 0xff7aa8, dark: 0xd04a80, shirt: [0xffd84a, 0x4ac8ff] },
  { name: 'Rusty & Mochi', riders: ['fox', 'cat'], cls: 'medium', color: 0xff8a2a, dark: 0xc85a1a, shirt: [0x4a6ad8, 0xfff4e0] },
  { name: 'Bruno & Truffle', riders: ['bear', 'pig'], cls: 'heavy', color: 0x3a7ae8, dark: 0x2a4aa8, shirt: [0xff5a5a, 0x7ad65a] },
  { name: 'Lily & Quack', riders: ['frog', 'duck'], cls: 'light', color: 0x5ad66a, dark: 0x2a9a4a, shirt: [0xfff4e0, 0xff7aa8] },
  { name: 'Bao & Waddle', riders: ['panda', 'penguin'], cls: 'medium', color: 0xa87aff, dark: 0x6a4ac8, shirt: [0xff5a7a, 0xffd84a] },
  { name: 'Bandit & Burr', riders: ['raccoon', 'hedgehog'], cls: 'heavy', color: 0xffd84a, dark: 0xd8a02a, shirt: [0x5a5070, 0x4ac8ff] },
];
const LAPS = Math.max(1, Math.min(9, +new URLSearchParams(location.search).get('laps') || 3));
const ITEM_ICON = { sprout: '🌱', acorn: '🌰', honey: '🍯' };
const ORD = n => n + (['th', 'st', 'nd', 'rd'][(n % 100 - 20) % 10] || ['th', 'st', 'nd', 'rd'][n % 100] || 'th');
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------- renderer and scene ----------
const canvas = $('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(68, 1, 0.3, 2000);
scene.fog = new THREE.Fog(0xbfe6ff, 160, 760);

// sky dome
{
  const g = new THREE.SphereGeometry(1500, 32, 16);
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(0x4aa8ff) }, mid: { value: new THREE.Color(0x9ad8ff) }, bot: { value: new THREE.Color(0xffe6c8) } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: 'uniform vec3 top, mid, bot; varying vec3 vP; void main(){ float h = vP.y; vec3 c = h > 0.12 ? mix(mid, top, smoothstep(.12,.6,h)) : mix(bot, mid, smoothstep(-.05,.12,h)); gl_FragColor = vec4(c,1.); }',
  });
  const sky = new THREE.Mesh(g, m); sky.renderOrder = -1; scene.add(sky);
  camera.userData.sky = sky;
}
scene.add(new THREE.HemisphereLight(0xdff2ff, 0x6a9a4a, 1.25));
const sun = new THREE.DirectionalLight(0xfff2d8, 2.2);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 200 });
sun.shadow.bias = -0.0008;
scene.add(sun, sun.target);

const T = buildTrack();
const deco = buildWorld(scene, T);

// ---------- particles ----------
const MAXP = 4000;
const pPos = new Float32Array(MAXP * 3), pCol = new Float32Array(MAXP * 3), pSize = new Float32Array(MAXP), pAlpha = new Float32Array(MAXP);
const pVel = new Float32Array(MAXP * 3), pLife = new Float32Array(MAXP), pMax = new Float32Array(MAXP), pGrav = new Float32Array(MAXP), pSize0 = new Float32Array(MAXP);
let pHead = 0;
const pGeo = new THREE.BufferGeometry();
pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
pGeo.setAttribute('size', new THREE.BufferAttribute(pSize, 1));
pGeo.setAttribute('alpha', new THREE.BufferAttribute(pAlpha, 1));
const pMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false,
  uniforms: { scale: { value: 600 } },
  vertexShader: 'attribute float size; attribute float alpha; attribute vec3 color; varying vec3 vC; varying float vA; uniform float scale; void main(){ vC = color; vA = alpha; vec4 mv = modelViewMatrix * vec4(position,1.); gl_PointSize = size * scale / -mv.z; gl_Position = projectionMatrix * mv; }',
  fragmentShader: 'varying vec3 vC; varying float vA; void main(){ vec2 d = gl_PointCoord - .5; float r = length(d); if (r > .5) discard; float a = smoothstep(.5, .3, r) * vA; gl_FragColor = vec4(vC + (1. - smoothstep(0., .25, r)) * .4, a); }',
});
const points = new THREE.Points(pGeo, pMat); points.frustumCulled = false; scene.add(points);
const tmpC = new THREE.Color();
function emit(p, v, color, size, life, grav = 0) {
  const i = pHead; pHead = (pHead + 1) % MAXP;
  pPos[i * 3] = p.x; pPos[i * 3 + 1] = p.y; pPos[i * 3 + 2] = p.z;
  pVel[i * 3] = v.x; pVel[i * 3 + 1] = v.y; pVel[i * 3 + 2] = v.z;
  tmpC.set(color); pCol[i * 3] = tmpC.r; pCol[i * 3 + 1] = tmpC.g; pCol[i * 3 + 2] = tmpC.b;
  pSize[i] = pSize0[i] = size; pLife[i] = pMax[i] = life; pGrav[i] = grav; pAlpha[i] = 1;
}
function updateParticles(dt) {
  for (let i = 0; i < MAXP; i++) {
    if (pLife[i] <= 0) { pAlpha[i] = 0; continue; }
    pLife[i] -= dt;
    const t = pLife[i] / pMax[i];
    pVel[i * 3 + 1] -= pGrav[i] * dt;
    pPos[i * 3] += pVel[i * 3] * dt; pPos[i * 3 + 1] += pVel[i * 3 + 1] * dt; pPos[i * 3 + 2] += pVel[i * 3 + 2] * dt;
    pAlpha[i] = Math.min(1, t * 2.5);
    pSize[i] = pSize0[i] * (0.4 + 0.6 * t);
  }
  pGeo.attributes.position.needsUpdate = pGeo.attributes.color.needsUpdate = pGeo.attributes.size.needsUpdate = pGeo.attributes.alpha.needsUpdate = true;
}
const rv = (s) => new THREE.Vector3((Math.random() - 0.5) * s, (Math.random() - 0.5) * s, (Math.random() - 0.5) * s);

// ---------- boost pads and gift boxes ----------
const pads = [];
{
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 128;
  const c = cv.getContext('2d');
  c.fillStyle = '#ff9a2a'; c.fillRect(0, 0, 64, 128);
  c.fillStyle = '#ffe25a';
  for (let k = 0; k < 3; k++) { c.beginPath(); c.moveTo(8, 100 - k * 38); c.lineTo(32, 76 - k * 38); c.lineTo(56, 100 - k * 38); c.lineTo(56, 116 - k * 38); c.lineTo(32, 92 - k * 38); c.lineTo(8, 116 - k * 38); c.fill(); }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapT = THREE.RepeatWrapping;
  const mat = new THREE.MeshBasicMaterial({ map: tex, polygonOffset: true, polygonOffsetFactor: -4 });
  const addPad = (i, lat, w, jump = false) => {
    const p = T.point(i, lat);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 3.4), mat);
    m.position.copy(p).add(new THREE.Vector3(0, 0.08, 0));
    const slope = Math.atan((T.trackH((i + 1) % T.N, lat) - T.trackH(i, lat)) / T.ds);
    m.rotation.set(-Math.PI / 2 - slope, T.heading[i], Math.PI, 'YXZ');
    scene.add(m);
    pads.push({ i, lat, w, jump, mesh: m });
  };
  addPad(Math.round(T.N * 0.3), 3.5, 3.4);
  addPad(Math.round(T.N * 0.62), -3.5, 3.4);
  addPad(Math.round(T.N * 0.88), 0, 3.4);
  addPad((T.rampAt + 9) % T.N, 0, HALF * 2 - 2, true);
}
const boxes = [];
for (const f of [0.12, 0.45, 0.77]) {
  const i = Math.round(T.N * f);
  for (const lat of [-4.8, -1.6, 1.6, 4.8]) {
    const m = makeGiftBox();
    const p = T.point(i, lat); p.y += 1.1;
    m.position.copy(p); scene.add(m);
    boxes.push({ i, lat, mesh: m, p, respawn: 0, ph: Math.random() * 6 });
  }
}

// ---------- karts ----------
const karts = [];
let player = null;
function makeRacers(playerTeam) {
  for (const k of karts) scene.remove(k.model.group, k.model.shadow);
  karts.length = 0;
  const order = TEAMS.map((t, i) => i).filter(i => i !== playerTeam);
  order.push(playerTeam);                     // the player starts at the back of the grid
  order.forEach((ti, slot) => {
    const team = TEAMS[ti];
    const k = new Kart(team.cls, T);
    const row = Math.floor(slot / 2), side = slot % 2 ? -1 : 1;
    const si = (T.N - 8 - row * 7 - (slot % 2) * 3.5) | 0;
    k.si = si;
    k.place(T.point(si, side * 3.2).add(new THREE.Vector3(0, 0.6, 0)), T.heading[si]);
    k.team = team; k.isPlayer = ti === playerTeam;
    k.model = makeKart(team);
    scene.add(k.model.group, k.model.shadow);
    k.items = [null, null];                     // [front seat, back seat]
    k.lap = 0; k.lapTimes = []; k.finish = 0; k.place_ = slot + 1;
    k.skill = 0.95 + Math.random() * 0.05;
    k.aiLane = (Math.random() - 0.5) * 6; k.aiPhase = Math.random() * 10;
    k.itemCooldown = 2 + Math.random() * 3;
    k.startPress = null;
    k.aiStart = Math.random() < 0.55 ? 0.2 + Math.random() * 0.7 : -1;
    karts.push(k);
    if (k.isPlayer) player = k;
  });
}

// ---------- projectiles ----------
const shots = [];
function useItem(k) {
  const kind = k.items[1];
  if (!kind || k.crash > 0) return;
  k.items[1] = null;
  k.model.throwT = 0.35;
  if (kind === 'sprout') {
    k.giveBoost(1.4, 1.4);
    if (k.isPlayer) sound.boost();
  } else if (kind === 'acorn') {
    const m = makeItemMesh('acorn'); m.scale.setScalar(1.4); scene.add(m);
    const p = k.pos.clone().addScaledVector(k.fwd, 1.8); p.y += 0.3;
    const dir = new THREE.Vector3(k.fwd.x, 0, k.fwd.z).normalize();
    shots.push({ kind, pos: p, vel: dir.multiplyScalar(Math.max(0, k.speed) + 24), life: 7, owner: k, safe: 0.4, mesh: m, si: k.si, bounces: 0 });
    if (k.isPlayer) sound.throw();
  } else if (kind === 'honey') {
    const m = makeItemMesh('honey'); m.scale.setScalar(1.6); scene.add(m);
    const p = k.pos.clone().addScaledVector(k.fwd, -2.4);
    const puddle = new THREE.Mesh(new THREE.CircleGeometry(1.5, 20), toon(0xffc23a, { transparent: true, opacity: 0.85 }));
    puddle.rotation.x = -Math.PI / 2; m.add(puddle); puddle.position.y = -0.15; puddle.scale.setScalar(1 / 1.6);
    shots.push({ kind, pos: p, vel: new THREE.Vector3(), life: 40, owner: k, safe: 0.6, mesh: m, si: k.si });
    if (k.isPlayer) sound.throw();
  }
}
function swapRiders(k) {
  if (k.model.swapT > 0) return;
  k.model.swapT = 0.5;
  k.items.reverse();
  if (k.isPlayer) sound.swap();
}
function rollItem(k) {
  const place = k.place_ / karts.length;
  const r = Math.random();
  if (place > 0.6) return r < 0.55 ? 'sprout' : r < 0.85 ? 'acorn' : 'honey';
  if (place < 0.25) return r < 0.15 ? 'sprout' : r < 0.55 ? 'acorn' : 'honey';
  return r < 0.35 ? 'sprout' : r < 0.75 ? 'acorn' : 'honey';
}
function updateShots(dt) {
  for (let s = shots.length - 1; s >= 0; s--) {
    const o = shots[s];
    o.life -= dt; o.safe -= dt;
    if (o.kind === 'acorn') {
      o.pos.addScaledVector(o.vel, dt);
      T.follow(o);
      if (Math.abs(o.lat) > WALL - 1) {
        const sg = Math.sign(o.lat);
        const n = new THREE.Vector3(-T.tz[o.si] * sg, 0, T.tx[o.si] * sg);
        const vn = o.vel.dot(n);
        if (vn < 0) { o.vel.addScaledVector(n, -2 * vn); o.bounces++; }
      }
      const g = T.surf(o.pos.x, o.pos.z);
      o.pos.y += (g.h + 0.45 - o.pos.y) * Math.min(1, dt * 18);
      o.mesh.rotation.x += dt * 14;
      if (Math.random() < 0.5) emit(o.pos, rv(1), 0xd8b070, 0.5, 0.4);
    } else {
      const g = T.surf(o.pos.x, o.pos.z); o.pos.y = g.h + 0.25;
      o.mesh.rotation.y += dt;
    }
    o.mesh.position.copy(o.pos);
    for (const k of karts) {
      if (k === o.owner && o.safe > 0) continue;
      const d = k.pos.distanceTo(o.pos);
      if (d < (o.kind === 'acorn' ? 1.5 : 1.9)) {
        if (k.hit(o.kind === 'acorn' ? 'big' : 'small')) {
          for (let n = 0; n < 24; n++) emit(o.pos, rv(8).add(new THREE.Vector3(0, 5, 0)), [0xffd84a, 0xffffff, 0xff7aa8][n % 3], 0.7, 0.8, 14);
          if (k.isPlayer || o.owner.isPlayer) sound.hit();
        }
        o.life = 0; break;
      }
    }
    if (o.life <= 0) { scene.remove(o.mesh); shots.splice(s, 1); }
  }
}

// ---------- input ----------
const keys = new Set();
const pressed = new Set();
addEventListener('keydown', e => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (!keys.has(e.code)) pressed.add(e.code);
  keys.add(e.code);
  sound.unlock();
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
let padPrev = [];
function readInput() {
  const inp = { steer: 0, throttle: 0, brake: 0, drift: false, item: false, swap: false, reset: false, pause: false, confirm: false };
  if (keys.has('ArrowLeft') || keys.has('KeyA')) inp.steer -= 1;
  if (keys.has('ArrowRight') || keys.has('KeyD')) inp.steer += 1;
  if (keys.has('ArrowUp') || keys.has('KeyW')) inp.throttle = 1;
  if (keys.has('ArrowDown') || keys.has('KeyS')) inp.brake = 1;
  if (keys.has('Space') || keys.has('ShiftLeft') || keys.has('ShiftRight')) inp.drift = true;
  if (pressed.has('KeyE') || pressed.has('KeyF')) inp.item = true;
  if (pressed.has('KeyQ')) inp.swap = true;
  if (pressed.has('KeyR')) inp.reset = true;
  if (pressed.has('Escape') || pressed.has('KeyP')) inp.pause = true;
  if (pressed.has('Enter') || pressed.has('Space')) inp.confirm = true;
  if (pressed.has('Enter')) inp.enter = true;
  if (pressed.has('KeyM')) sound.toggleMusic();
  const gp = navigator.getGamepads ? [...navigator.getGamepads()].find(g => g) : null;
  if (gp) {
    const b = i => gp.buttons[i] && gp.buttons[i].pressed;
    const edge = i => b(i) && !padPrev[i];
    const ax = gp.axes[0] || 0;
    if (Math.abs(ax) > 0.15) inp.steer = clamp(ax, -1, 1);
    if (b(14)) inp.steer = -1; if (b(15)) inp.steer = 1;
    if (b(0)) inp.throttle = 1;
    if (b(1)) inp.brake = 1;
    if (b(5) || b(7) || b(6)) inp.drift = true;
    if (edge(2) || edge(4)) inp.item = true;
    if (edge(3)) inp.swap = true;
    if (edge(9)) inp.pause = true;
    if (edge(0) || edge(9)) inp.confirm = true;
    if (edge(8)) inp.reset = true;
    padPrev = gp.buttons.map(x => x.pressed);
    if (gp.buttons.some(x => x.pressed)) sound.unlock();
  }
  pressed.clear();
  return inp;
}

// ---------- AI ----------
function aiDrive(k, dt) {
  const look = 9 + Math.max(0, k.speed) * 0.5;
  const ti = (k.si + Math.round(look / T.ds)) % T.N;
  k.aiPhase += dt * 0.3;
  const lane = clamp(k.aiLane + Math.sin(k.aiPhase) * 2.2 - T.bank[ti] * 0, -HALF + 1.5, HALF - 1.5);
  const tgt = T.point(ti, lane);
  const to = tgt.sub(k.pos);
  const ang = Math.atan2(to.dot(k.right), to.dot(k.fwd));
  // upcoming curvature
  let curv = 0;
  for (let n = 6; n < 50; n += 4) curv += T.curv[(k.si + n) % T.N];
  const inp = k.input;
  inp.steer = clamp(-ang * 2.6, -1, 1);
  inp.throttle = 1; inp.brake = 0;
  const wantDrift = Math.abs(curv) > 0.22 && k.speed > 17;
  if (k.driftDir !== 0) {
    inp.drift = Math.abs(curv) > 0.08 && Math.sign(curv) === k.driftDir;
    // wiggle for a mini-turbo, like a player would
    if (inp.drift && Math.abs(ang) < 0.25) inp.steer = -k.driftDir * (Math.sin(performance.now() / 140 + k.aiPhase) > 0 ? 1 : -0.4);
  } else inp.drift = wantDrift && Math.sign(-inp.steer) === Math.sign(curv) && Math.abs(inp.steer) > 0.3;
  // rubber band against the player
  const gap = progress(k) - progress(player);
  const rb = gap > 80 ? 0.93 : gap < -80 ? 1.06 : 1;
  k.vmaxScale = k.skill * rb;
  // items
  k.itemCooldown -= dt;
  if (k.items[1] && k.itemCooldown <= 0) {
    const kind = k.items[1];
    let use = false;
    if (kind === 'sprout') use = Math.abs(curv) < 0.08;
    else if (kind === 'acorn') use = karts.some(o => o !== k && (() => { const d = o.pos.clone().sub(k.pos); const f = d.dot(k.fwd); return f > 4 && f < 45 && Math.abs(d.dot(k.right)) < 4; })());
    else if (kind === 'honey') use = karts.some(o => o !== k && (() => { const d = o.pos.clone().sub(k.pos); const f = d.dot(k.fwd); return f < -3 && f > -20; })()) || Math.random() < 0.002;
    if (use) { useItem(k); k.itemCooldown = 1.5 + Math.random() * 2; }
  } else if (!k.items[1] && k.items[0] && k.itemCooldown <= 0) swapRiders(k);
}

const progress = k => k.lap * T.N + k.si + (k.finish ? 1e6 - k.finish * 100 : 0);

// ---------- race flow ----------
let state = 'title', stateT = 0, raceT = 0, paused = false;
let selected = 2;
const sound = new Sound();

function startRace() {
  makeRacers(selected);
  for (const s of shots) scene.remove(s.mesh);
  shots.length = 0;
  for (const b of boxes) { b.respawn = 0; b.mesh.visible = true; }
  state = 'countdown'; stateT = 3.4; raceT = 0;
  $('title').classList.add('hide'); $('results').classList.add('hide'); $('hud').classList.remove('hide');
  camInit = false;
  sound.startMusic();
}

function finishOrder() { return [...karts].sort((a, b) => progress(b) - progress(a)); }

function showResults() {
  const ord = [...karts].sort((a, b) => (a.finish || 1e9) - (b.finish || 1e9) || progress(b) - progress(a));
  const rows = ord.map((k, n) => `<tr class="${k.isPlayer ? 'me' : ''}"><td>${ORD(n + 1)}</td><td><span class="dot" style="background:#${k.team.color.toString(16).padStart(6, '0')}"></span>${k.team.name}</td><td>${k.finish ? fmt(k.finish) : '—'}</td></tr>`).join('');
  $('resTable').innerHTML = rows;
  const pp = ord.indexOf(player) + 1;
  $('resHead').textContent = pp === 1 ? 'You won the Meadowloop Cup!' : `You finished ${ORD(pp)}`;
  $('results').classList.remove('hide');
}

const fmt = t => { const m = Math.floor(t / 60), s = t - m * 60; return `${m}:${s.toFixed(2).padStart(5, '0')}`; };

function rescue(k) {
  const i = k.si;
  const p = T.point(i, clamp(k.lat || 0, -3, 3)); p.y += 1.4;
  k.place(p, T.heading[i]);
  k.star = 1.5;
  if (k.isPlayer) sound.rescue();
}

function simStep(inp) {
  const racing = state === 'race' || state === 'done';
  if (state === 'countdown') {
    // start boost: press gas just as the lights drop; too early spins the wheels
    for (const k of karts) {
      const pressing = k.isPlayer ? inp.throttle > 0 : stateT < k.aiStart;
      if (pressing && k.startPress == null) k.startPress = stateT;
      if (!pressing) k.startPress = null;
      k.input.throttle = 0; k.input.steer = 0; k.input.drift = false; k.input.brake = 0;
    }
  }
  for (const k of karts) {
    if (racing) {
      if (k.isPlayer && !k.finish && !window.__autopilot) {
        Object.assign(k.input, { steer: inp.steer, throttle: inp.throttle, brake: inp.brake, drift: inp.drift });
        if (inp.item) useItem(k);
        if (inp.swap) swapRiders(k);
        if (inp.reset) rescue(k);
      } else aiDrive(k, DT);
    }
    k.step(DT);
    if (state === 'countdown') { k.vel.x *= 0.5; k.vel.z *= 0.5; }
  }
  kartBumps(karts);

  // pads, boxes, laps
  for (const k of karts) {
    T.follow(k);
    for (const p of pads) {
      let di = k.si - p.i; if (di > T.N / 2) di -= T.N; if (di < -T.N / 2) di += T.N;
      if (Math.abs(di) < 2.2 && Math.abs(k.lat - p.lat) < p.w / 2 + 0.3 && k.touch > 0) {
        if (k.boost < 0.6) { k.giveBoost(1.0, 1.38); if (k.isPlayer) sound.boost(); }
        if (p.jump) k.jumpBoost = 1.4;
      }
    }
    for (const b of boxes) {
      if (b.respawn > 0) continue;
      if (k.pos.distanceTo(b.mesh.position) < 1.9) {
        b.respawn = 3; b.mesh.visible = false;
        for (let n = 0; n < 20; n++) emit(b.mesh.position, rv(10), [0xffd84a, 0xff7aa8, 0x4ac8ff, 0xffffff][n % 4], 0.6, 0.7, 10);
        const slot = !k.items[1] ? 1 : !k.items[0] ? 0 : -1;
        if (slot >= 0) { k.items[slot] = rollItem(k); if (k.isPlayer) sound.pickup(); }
      }
    }
    // lap line at sample 0
    const prev = k.prevSi ?? k.si;
    if (prev > T.N - 60 && k.si < 60) {
      k.lap++;
      if (k.lap > 1) k.lapTimes.push(raceT);
      if (k.lap > LAPS && !k.finish) {
        k.finish = raceT;
        if (k.isPlayer) { state = 'done'; stateT = 0; sound.finish(); confetti(); }
      } else if (k.isPlayer && k.lap > 1) { flash(k.lap === LAPS ? 'FINAL LAP!' : `LAP ${k.lap}`); sound.lap(); }
    } else if (prev < 60 && k.si > T.N - 60) k.lap--;
    k.prevSi = k.si;
    if (k.events.includes('rescue')) rescue(k);
  }
  const ord = finishOrder();
  ord.forEach((k, n) => k.place_ = n + 1);

  for (const b of boxes) if (b.respawn > 0) { b.respawn -= DT; if (b.respawn <= 0) b.mesh.visible = true; }
  updateShots(DT);

  // events → sound and particles
  for (const k of karts) {
    const near = k.pos.distanceTo(player.pos) < 30;
    for (const e of k.events) {
      if (e === 'mt') { if (k.isPlayer) sound.boost(); }
      if (e === 'hop' && k.isPlayer) sound.hop();
      if (e === 'land' && k.isPlayer) sound.land(k.landImpact);
      if (e === 'bump' && near) { if (k.isPlayer) sound.bump(k.bumpPower || 2); for (let n = 0; n < 4; n++) emit(k.pos.clone().add(new THREE.Vector3(0, 0.6, 0)), rv(6), 0xffffff, 0.5, 0.35); }
      if (e === 'wall' && k.isPlayer) { sound.bump(k.wallHit); shake = Math.min(1, k.wallHit / 14); }
      if (e === 'hit' && k.isPlayer) shake = 1;
    }
  }
}

// ---------- camera ----------
let camInit = false, shake = 0;
const camPos = new THREE.Vector3(), camDir = new THREE.Vector3(0, 0, 1), camLook = new THREE.Vector3();
function updateCamera(dt) {
  const k = player;
  const f = new THREE.Vector3(k.fwd.x, 0, k.fwd.z).normalize();
  const v = new THREE.Vector3(k.vel.x, 0, k.vel.z);
  let want = f.clone();
  if (v.length() > 4 && k.crash <= 0) want.lerp(v.normalize(), k.driftDir ? 0.55 : 0.3).normalize();
  if (k.crash > 0) want.copy(camDir);
  if (!camInit) camDir.copy(want);
  camDir.lerp(want, 1 - Math.exp(-(k.driftDir ? 3.2 : 5) * dt)).normalize();
  const boost = k.boost > 0 ? 1 : 0;
  const dist = 6.6 + boost * 1.0;
  const tgt = k.pos.clone().addScaledVector(camDir, -dist);
  const gh = T.surf(tgt.x, tgt.z).h;
  tgt.y = Math.max(k.pos.y + 2.4, gh + 1.2);
  if (!camInit) { camPos.copy(tgt); camLook.copy(k.pos); camInit = true; }
  camPos.x += (tgt.x - camPos.x) * (1 - Math.exp(-12 * dt));
  camPos.z += (tgt.z - camPos.z) * (1 - Math.exp(-12 * dt));
  camPos.y += (tgt.y - camPos.y) * (1 - Math.exp(-5 * dt));
  const look = k.pos.clone().addScaledVector(camDir, 3).add(new THREE.Vector3(0, 1.1, 0));
  camLook.lerp(look, 1 - Math.exp(-14 * dt));
  camera.position.copy(camPos);
  if (shake > 0) { camera.position.add(rv(shake * 0.5)); shake = Math.max(0, shake - dt * 3); }
  camera.lookAt(camLook);
  const fov = 66 + boost * 9 + clamp(k.speed / 30, 0, 1) * 4;
  camera.fov += (fov - camera.fov) * (1 - Math.exp(-6 * dt));
  camera.updateProjectionMatrix();
  camera.userData.sky.position.copy(camera.position);
  sun.position.copy(k.pos).add(new THREE.Vector3(40, 80, 25));
  sun.target.position.copy(k.pos);
}

// title camera: a slow orbit round the start
function titleCamera(t) {
  const c = T.point(T.N - 20, 0);
  camera.position.set(c.x + Math.cos(t * 0.15) * 30, c.y + 11, c.z + Math.sin(t * 0.15) * 30);
  camera.lookAt(c.x, c.y + 1, c.z);
  camera.fov = 55; camera.updateProjectionMatrix();
  camera.userData.sky.position.copy(camera.position);
  sun.position.copy(c).add(new THREE.Vector3(40, 80, 25)); sun.target.position.copy(c);
}

// ---------- model animation (squash, lean, follow-through) ----------
const spring = (x, v, target, k, d, dt) => { v += ((target - x) * k - v * d) * dt; return [x + v * dt, v]; };
function animateKart(k, dt, t) {
  const M = k.model;
  M.group.position.copy(k.pos);
  M.group.quaternion.copy(k.q);
  // squash and stretch
  if (k.landImpact > 0) { M.squashV -= k.landImpact * 5; k.landImpact = 0; }
  if (k.events.includes('hop')) M.squashV += 3.2;
  [M.squash, M.squashV] = spring(M.squash, M.squashV, 0, 260, 13, dt);
  const sq = clamp(M.squash, -0.35, 0.35);
  M.lean.scale.set(1 - sq * 0.45, 1 + sq, 1 - sq * 0.45);
  // visual lean into turns (anticipation of the yaw)
  const leanT = k.touch ? -k.steerSmooth * 0.06 * clamp(k.speed / 20, 0, 1) + (k.driftDir ? k.driftDir * 0.1 : 0) : 0;
  M.lean.rotation.z += (leanT - M.lean.rotation.z) * (1 - Math.exp(-10 * dt));
  M.lean.position.y = k.hop ? 0.12 : 0;
  // wheels
  M.wheels.forEach((w, i) => {
    w.spin.rotation.x += k.speed / 0.27 * dt;
    if (i < 2) w.steer.rotation.y = -k.steerSmooth * 0.45;
    const target = k.comp[i] > 0 ? w.baseY + (k.comp[i] - 0.12) : w.baseY - 0.12;
    w.steer.position.y += (target - w.steer.position.y) * (1 - Math.exp(-25 * dt));
  });
  // riders
  M.swapT = Math.max(0, M.swapT - dt);
  const sw = M.swapT > 0 ? 1 - M.swapT / 0.5 : 0;
  const [front, back] = M.riders;
  const frontP = new THREE.Vector3(0, 0.02, -0.08), backP = new THREE.Vector3(0, 0.25, -0.62);
  if (M.swapT > 0) {
    const e = sw * sw * (3 - 2 * sw);
    front.root.position.lerpVectors(frontP, backP, e).add(new THREE.Vector3(0.35 * Math.sin(e * Math.PI), Math.sin(e * Math.PI) * 1.1, 0));
    back.root.position.lerpVectors(backP, frontP, e).add(new THREE.Vector3(-0.35 * Math.sin(e * Math.PI), Math.sin(e * Math.PI) * 0.7, 0));
    front.root.rotation.y = e * Math.PI * 2;
    if (M.swapT - dt <= 0) { M.riders.reverse(); }
  } else {
    front.root.position.copy(frontP); back.root.position.copy(backP);
    front.root.rotation.y = 0;
    front.root.scale.setScalar(0.92); back.root.scale.setScalar(0.86);
  }
  // driver leans with steering; passenger hangs out into the drift
  const dLean = -k.steerSmooth * 0.28;
  front.root.rotation.z += (dLean - front.root.rotation.z) * (1 - Math.exp(-8 * dt));
  const pLean = k.driftDir ? k.driftDir * 0.55 : -k.steerSmooth * 0.2;
  back.root.rotation.z += (pLean - back.root.rotation.z) * (1 - Math.exp(-6 * dt));
  back.root.position.x += k.driftDir * 0.3;
  // passenger arms up holding the item, wind-up on throw
  M.throwT = Math.max(0, (M.throwT || 0) - dt);
  const holding = !!k.items[1];
  back.arms.forEach((a, s) => {
    const target = M.throwT > 0 ? -3.1 + Math.sin(M.throwT / 0.35 * Math.PI) * 1.2 : holding ? -2.9 : -0.6 + Math.sin(t * 9 + s * 3) * (k.place_ === 1 ? 0.6 : 0.1);
    a.rotation.x += (target - a.rotation.x) * (1 - Math.exp(-14 * dt));
  });
  front.arms.forEach(a => { a.rotation.x += (-1.1 - a.rotation.x) * 0.3; });
  // head follow-through: lags on acceleration and bumps
  for (const r of M.riders) {
    const acc = (k.speed - (r.lastSpeed ?? k.speed)) / Math.max(dt, 1e-3);
    r.lastSpeed = k.speed;
    [r.bob, r.bobV] = spring(r.bob, r.bobV, clamp(-acc * 0.004, -0.25, 0.25), 120, 9, dt);
    r.bobV += sq * 4 * dt * 60 * 0.02;
    r.head.rotation.x = r.bob;
    r.head.position.y = 0.6 + sq * -0.15;
    r.ears.forEach((e, s) => { e.rotation.x = clamp(-k.speed * 0.012, -0.5, 0) - r.bob * 0.8; });
    r.blink -= dt;
    const bl = r.blink < 0.12 ? 0.1 : 1;
    if (r.blink < 0) r.blink = 2 + Math.random() * 3;
    r.eyes.forEach(e => e.scale.y = k.crash > 0 ? 0.25 : bl);
  }
  // held item mesh
  const hk = k.items[1];
  if (hk !== M.heldKind) {
    M.held.clear();
    if (hk) { const m = makeItemMesh(hk); m.scale.setScalar(1.2); M.held.add(m); }
    M.heldKind = hk;
  }
  M.held.visible = !!hk && M.throwT <= 0;
  M.held.position.set(k.driftDir * 0.3, 1.5 + Math.sin(t * 5) * 0.05, -0.62);
  M.held.rotation.y += dt * 2;
  // invulnerability flicker
  M.lean.visible = !(k.star > 0 && k.crash <= 0 && Math.floor(t * 20) % 2 === 0);
  // shadow
  const gh = T.surf(k.pos.x, k.pos.z).h;
  M.shadow.position.set(k.pos.x, gh + 0.09, k.pos.z);
  M.shadow.rotation.z = -Math.atan2(k.fwd.x, k.fwd.z);
  const hgt = clamp((k.pos.y - gh - 0.4) / 6, 0, 1);
  M.shadow.material.opacity = 0.3 * (1 - hgt * 0.7);
  M.shadow.scale.set(0.85 * (1 - hgt * 0.4), 1.2 * (1 - hgt * 0.4), 1);

  // particles
  const rear = (s) => k.pos.clone().addScaledVector(k.fwd, -0.75).addScaledVector(k.right, 0.62 * s).addScaledVector(k.up, -0.38);
  if (k.driftDir && k.touch) {
    const col = k.mtCharge >= 1 ? (Math.random() < 0.5 ? 0x4ac8ff : 0xbfefff) : k.mtCharge > 0.45 ? 0xffb21c : 0xffe25a;
    for (const s of [-1, 1]) {
      if (Math.random() < 0.7) emit(rear(s), rv(3).add(new THREE.Vector3(0, 2.5, 0)).addScaledVector(k.fwd, -3), col, k.mtCharge >= 1 ? 0.55 : 0.35, 0.3, 12);
    }
    if (Math.random() < 0.3) emit(rear(-k.driftDir).addScaledVector(k.up, 0.45), rv(1).add(new THREE.Vector3(0, 0.6, 0)), 0xfff4ea, 1.3, 0.6, -1);
  }
  if (k.boost > 0) {
    for (const p of M.pipes) {
      const wp = p.getWorldPosition(new THREE.Vector3());
      emit(wp, rv(1).addScaledVector(k.fwd, -6), Math.random() < 0.5 ? 0xff8a2a : 0xffe25a, 0.75, 0.22);
    }
  }
  if (k.surface === 'grass' && k.touch && Math.abs(k.speed) > 6 && Math.random() < 0.5) emit(rear(Math.random() < 0.5 ? -1 : 1), rv(2).add(new THREE.Vector3(0, 2, 0)), 0xc8a068, 0.9, 0.5, 6);
  if (k.events.includes('land')) for (let n = 0; n < 10; n++) emit(k.pos.clone().addScaledVector(k.up, -0.4), rv(5).setY(0.8), 0xfff4ea, 1.1, 0.5);
  if (k.crash > 0 && Math.random() < 0.4) {
    const a = t * 10;
    emit(k.pos.clone().add(new THREE.Vector3(Math.cos(a) * 0.8, 1.9, Math.sin(a) * 0.8)), new THREE.Vector3(0, 0.3, 0), 0xffe25a, 0.5, 0.4);
  }
}

// ---------- HUD ----------
let flashT = 0;
function flash(msg) { const el = $('flash'); el.textContent = msg; el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); flashT = 1.6; }
function confetti() { for (let n = 0; n < 220; n++) emit(player.pos.clone().add(new THREE.Vector3(0, 3, 0)), rv(18).add(new THREE.Vector3(0, 10, 0)), [0xff5a7a, 0xffd84a, 0x4ac8ff, 0x7ad65a, 0xb48aff][n % 5], 0.6, 2.5, 9); }

const mm = $('minimap'), mmx = mm.getContext('2d');
let mmPath = null;
function drawMinimap() {
  const W = mm.width, H = mm.height;
  if (!mmPath) {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let i = 0; i < T.N; i++) { x0 = Math.min(x0, T.px[i]); x1 = Math.max(x1, T.px[i]); z0 = Math.min(z0, T.pz[i]); z1 = Math.max(z1, T.pz[i]); }
    const s = Math.min((W - 24) / (x1 - x0), (H - 24) / (z1 - z0));
    // map is drawn looking down with +x to the right, +z down
    mmPath = { s, ox: W / 2 - (x0 + x1) / 2 * s, oz: H / 2 - (z0 + z1) / 2 * s };
  }
  const { s, ox, oz } = mmPath;
  const X = x => W - (ox + x * s), Z = z => H - (oz + z * s);
  mmx.clearRect(0, 0, W, H);
  mmx.lineJoin = 'round';
  for (const [w, c] of [[12, 'rgba(42,27,48,.55)'], [7, '#fff6ea']]) {
    mmx.beginPath();
    for (let i = 0; i <= T.N; i += 4) { const j = i % T.N; i ? mmx.lineTo(X(T.px[j]), Z(T.pz[j])) : mmx.moveTo(X(T.px[j]), Z(T.pz[j])); }
    mmx.closePath(); mmx.lineWidth = w; mmx.strokeStyle = c; mmx.stroke();
  }
  mmx.fillStyle = '#302838'; mmx.fillRect(X(T.px[0]) - 6, Z(T.pz[0]) - 2, 12, 4);
  for (const k of [...karts].sort((a, b) => a.isPlayer - b.isPlayer)) {
    mmx.beginPath(); mmx.arc(X(k.pos.x), Z(k.pos.z), k.isPlayer ? 6.5 : 4.5, 0, Math.PI * 2);
    mmx.fillStyle = '#' + k.team.color.toString(16).padStart(6, '0'); mmx.fill();
    mmx.lineWidth = 2; mmx.strokeStyle = k.isPlayer ? '#fff' : '#2a1b30'; mmx.stroke();
  }
}

function updateHud() {
  const k = player;
  $('pos').innerHTML = `${k.place_}<sup>${ORD(k.place_).slice(-2)}</sup>`;
  $('pos').dataset.place = k.place_;
  $('lap').textContent = `Lap ${clamp(k.lap, 1, LAPS)}/${LAPS}`;
  $('time').textContent = fmt(k.finish || raceT);
  $('speed').textContent = Math.round(Math.abs(k.speed) * 3.6);
  const icon = x => x ? ITEM_ICON[x] : '';
  $('itemBack').textContent = icon(k.items[1]);
  $('itemFront').textContent = icon(k.items[0]);
  const mt = $('mt');
  mt.style.width = (clamp(k.mtCharge, 0, 1) * 100) + '%';
  mt.className = k.mtCharge >= 1 ? 'blue' : '';
  $('mtWrap').style.opacity = k.driftDir ? 1 : 0;
  drawMinimap();
}

// ---------- title screen ----------
function buildTitle() {
  const list = $('teams');
  list.innerHTML = '';
  TEAMS.forEach((t, i) => {
    const c = CLASSES[t.cls];
    const b = document.createElement('button');
    b.className = 'team' + (i === selected ? ' sel' : '');
    b.style.setProperty('--c', '#' + t.color.toString(16).padStart(6, '0'));
    const bar = (v, max) => `<i style="width:${Math.round(v / max * 100)}%"></i>`;
    b.innerHTML = `<b>${t.name}</b><small>${t.riders.join(' + ')} · ${t.cls}</small>
      <span class="stat">Speed<em>${bar(c.vmax - 24, 5.5)}</em></span>
      <span class="stat">Accel<em>${bar(c.accel, 32)}</em></span>
      <span class="stat">Weight<em>${bar(c.weight, 2.3)}</em></span>`;
    b.onclick = () => { selected = i; buildTitle(); sound.unlock(); sound.swap(); previewTeam(); };
    b.ondblclick = () => startRace();
    list.appendChild(b);
  });
}
let preview = null;
function previewTeam() {
  if (preview) scene.remove(preview.group, preview.shadow);
  preview = makeKart(TEAMS[selected]);
  const c = T.point(T.N - 20, 0);
  preview.group.position.copy(c).add(new THREE.Vector3(0, 0.5, 0));
  preview.shadow.position.copy(c).add(new THREE.Vector3(0, 0.09, 0));
  preview.group.scale.setScalar(2.2); preview.shadow.scale.setScalar(2.2);
  scene.add(preview.group, preview.shadow);
}
$('go').onclick = () => { sound.unlock(); startRace(); };
$('again').onclick = () => startRace();
$('menu').onclick = () => { state = 'title'; $('results').classList.add('hide'); $('hud').classList.add('hide'); $('title').classList.remove('hide'); for (const k of karts) scene.remove(k.model.group, k.model.shadow); karts.length = 0; previewTeam(); };
buildTitle(); previewTeam();

// ---------- main loop ----------
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  pMat.uniforms.scale.value = h * renderer.getPixelRatio() * 0.55;
}
addEventListener('resize', resize); resize();

let last = performance.now(), acc = 0, clock = 0;
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.1, (now - last) / 1000); last = now;
  clock += dt;
  const inp = readInput();
  if (state === 'title') {
    if (inp.confirm) startRace();
    if (inp.steer !== 0 && !titleNav) { selected = (selected + Math.sign(inp.steer) + TEAMS.length) % TEAMS.length; buildTitle(); previewTeam(); sound.swap(); titleNav = true; }
    if (inp.steer === 0) titleNav = false;
    titleCamera(clock);
    if (preview) { preview.group.rotation.y = clock * 0.6; for (const r of preview.riders) { r.head.rotation.z = Math.sin(clock * 2 + r.root.position.z * 9) * 0.12; } preview.riders[1].arms.forEach((a, s) => a.rotation.x = -2.6 + Math.sin(clock * 6 + s * 3) * 0.5); }
    animateScenery(dt);
    updateParticles(dt);
    renderer.render(scene, camera);
    return;
  }
  if (inp.pause && state !== 'results') { paused = !paused; $('paused').classList.toggle('hide', !paused); sound.setPaused(paused); }
  if (paused) { renderer.render(scene, camera); return; }

  acc += dt;
  let steps = 0;
  while (acc >= DT && steps < 6) {
    if (state === 'countdown') {
      const prev = stateT;
      stateT -= DT;
      if (Math.ceil(prev) !== Math.ceil(stateT) && stateT > 0 && stateT < 3) { flash(String(Math.ceil(stateT))); sound.beep(false); }
      if (stateT <= 0) {
        state = 'race'; flash('GO!'); sound.beep(true);
        for (const k of karts) {
          const held = k.startPress;
          if (held != null) {
            if (held < 1.0 && held > 0.15) { k.giveBoost(1.3, 1.4); if (k.isPlayer) flash('ROCKET START!'); }
            else if (held >= 1.6) { k.wheelSpin = 1.0; if (k.isPlayer) flash('Wheelspin!'); }
          }
        }
      }
    } else raceT += DT;
    simStep(steps === 0 ? inp : { ...inp, item: false, swap: false, reset: false });
    for (const k of karts) animateKart(k, DT, clock);
    acc -= DT; steps++;
  }
  if (state === 'done') {
    stateT += dt;
    if (stateT > 4 && $('results').classList.contains('hide')) { state = 'results'; showResults(); }
  }
  if (state === 'results' && inp.enter) startRace();
  sound.engine(player, state);
  updateCamera(dt);
  animateScenery(dt);
  updateParticles(dt);
  updateHud();
  if (flashT > 0) { flashT -= dt; if (flashT <= 0) $('flash').classList.remove('pop'); }
  renderer.render(scene, camera);
}
let titleNav = false;
function animateScenery(dt) {
  deco.blades.rotation.z += dt * 0.8;
  for (const b of deco.balloons) { b.ph += dt; b.m.position.y = b.y + Math.sin(b.ph) * 0.6; b.m.rotation.z = Math.sin(b.ph * 0.7) * 0.1; }
  for (const c of deco.clouds) c.position.x += dt * 1.5;
  for (const b of boxes) { b.ph += dt; b.mesh.rotation.y += dt * 1.3; b.mesh.rotation.x = Math.sin(b.ph) * 0.25; b.mesh.position.y = b.p.y + Math.sin(b.ph * 2) * 0.15; }
}
window.__race = { karts, T, get player() { return player; }, get state() { return state; } };
requestAnimationFrame(frame);
