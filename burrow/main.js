// Burrow: a hillside you can tunnel through anywhere.
//   world.js     the density volume, strata, digging, slumping sand and seeping water (WebGPU compute)
//   mesher.js    marching cubes on the GPU into indirect-drawn chunk meshes
//   light.js     the sky/crystal light volume and the two shadow maps
//   materials.js the one lighting function, the ground, water, the face of the cross-section
//   post.js      god rays, sky, bloom, tone curve
//   player.js    the digger; flora.js grass, trees with roots, cellar, crystals; fx.js dust and debris; audio.js
import * as THREE from 'three/webgpu';
import { U, FEAT, CELL, OX, OY, OZ, CH, WATER_Y, GEODE_COLORS } from './env.js';
import { World, heightAt, landAt, MAT_NAMES } from './world.js';
import { Mesher } from './mesher.js';
import { Lighting } from './light.js';
import { makeTerrainMaterial, makeWaterMaterial, makeCutMaterial } from './materials.js';
import { Post } from './post.js';
import { Player, PLAYER_R } from './player.js';
import { makeGrass, makeTrees, makeSurround, makeCellar, makeCrystals } from './flora.js';
import { FX } from './fx.js';
import { Sound } from './audio.js';

const $ = (id) => document.getElementById(id);
const qs = new URLSearchParams(location.search);
const canvas = $('scene'), titleEl = $('title'), goBtn = $('go');
const fail = (msg) => { titleEl.classList.add('fail'); $('err').innerHTML = msg; };
const progress = (f, label) => { $('bar').firstElementChild.style.width = (f * 100).toFixed(0) + '%'; if (label) goBtn.textContent = label; };

if (!navigator.gpu) { fail('Burrow needs <b>WebGPU</b>, which this browser does not offer. Try a recent Chrome, Edge or Safari on a computer with a reasonably modern GPU.'); throw new Error('no WebGPU'); }

const QUALITY = { low: { pr: 1, steps: 18, grass: 0.5 }, med: { pr: 1.5, steps: 28, grass: 1 }, high: { pr: 2, steps: 40, grass: 1 } };
let quality = qs.get('q') || 'med';
const renderer = new THREE.WebGPURenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
try { await renderer.init(); } catch (e) { fail('WebGPU would not start on this device: ' + (e.message || e)); throw e; }
if (!renderer.backend.isWebGPUBackend) { fail('Burrow needs <b>WebGPU</b>; this browser only offered WebGL.'); throw new Error('no WebGPU backend'); }
const device = renderer.backend.device;
device.addEventListener('uncapturederror', (e) => console.error('GPU', e.error.message.slice(0, 900)));
const gpu = () => device.queue.onSubmittedWorkDone();

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, 1, 0.08, 3200);
const world = new World(renderer), mesher = new Mesher(renderer), lighting = new Lighting(renderer);
world.onDirty = (a, b, f) => mesher.markCells(a, b, f);
const sound = new Sound();

// ------------------------------------------------------------------ build the hill
progress(0.03, 'Laying down strata…');
await world.generate((f) => progress(0.03 + f * 0.27));
const matT = makeTerrainMaterial(mesher.T.pool), matW = makeWaterMaterial(mesher.W.pool);
mesher.setMaterials(matT, matW, (m, water) => { if (!water) m.layers.enable(1); });
scene.add(mesher.group);
progress(0.32, 'Meshing the hill…');
await mesher.build((round, f) => progress(0.32 + (round * 0.5 + f * 0.5) * 0.2));
progress(0.6, 'Letting the light in…');
await lighting.init();

const SPAWN = { x: 30, z: 2 };
const player = new Player(world);
player.spawn(SPAWN.x, SPAWN.z); player.yaw = -2.2; player.pitch = 0.18;
scene.add(player.group);
const grass = makeGrass(); scene.add(grass);
const trees = makeTrees(SPAWN); scene.add(trees);
scene.add(makeSurround(), makeCellar(), makeCrystals());
const fx = new FX(world); scene.add(fx.group);
const cut = new THREE.Mesh(new THREE.PlaneGeometry(520, 150), makeCutMaterial()); cut.visible = false; cut.frustumCulled = false; scene.add(cut);
const post = new Post(renderer, scene, camera);

// ------------------------------------------------------------------ the day
const day = { hour: 9.5, running: true, rate: 1 / 50 };
const mixC = (out, a, b, t) => out.setRGB(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t);
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const _c1 = new THREE.Color(), _c2 = new THREE.Color();
function setSun(hour) {
  day.hour = ((hour % 24) + 24) % 24;
  const ang = (day.hour - 6) / 12 * Math.PI, el = Math.sin(ang) * 1.08, az = 0.6 + (day.hour - 12) * 0.2;
  const up = Math.sin(el), isDay = ss(-0.1, 0.06, up), high = ss(0.05, 0.5, up);
  if (up > -0.03) U.sunDir.value.set(Math.cos(az) * Math.cos(el), Math.max(up, 0.035), Math.sin(az) * Math.cos(el)).normalize();
  else U.sunDir.value.set(-Math.cos(az) * 0.5, 0.75, -Math.sin(az) * 0.5).normalize();             // the moon, high and opposite
  mixC(_c1, [1.0, 0.42, 0.14], [1.0, 0.94, 0.84], high); U.sunColor.value.copy(_c1).multiplyScalar(3.3 * isDay * (0.35 + 0.65 * high));
  if (isDay < 0.5) U.sunColor.value.lerp(_c2.setRGB(0.2, 0.28, 0.46).multiplyScalar(0.28), 1 - isDay * 2);
  mixC(_c1, [0.26, 0.23, 0.3], [0.27, 0.4, 0.62], high); U.ambient.value.copy(_c1).multiplyScalar(0.12 + 0.78 * isDay * (0.5 + 0.5 * high)).lerp(_c2.setRGB(0.022, 0.034, 0.065), 1 - isDay);
  mixC(_c1, [0.1, 0.13, 0.3], [0.085, 0.24, 0.6], high); U.skyZenith.value.copy(_c1).multiplyScalar(isDay).lerp(_c2.setRGB(0.003, 0.006, 0.016), 1 - isDay);
  mixC(_c1, [0.95, 0.45, 0.2], [0.5, 0.66, 0.85], high); U.skyHorizon.value.copy(_c1).multiplyScalar(isDay * (0.6 + 0.4 * high)).lerp(_c2.setRGB(0.012, 0.02, 0.04), 1 - isDay);
  U.night.value = 1 - isDay;
  U.fogDensity.value = 0.0012 + 0.0012 * (1 - high);
}
setSun(day.hour);

// ------------------------------------------------------------------ input
const keys = new Set(), input = { x: 0, z: 0, dig: false, fill: false, jump: false, run: false };
const mouse = { l: false, r: false, locked: false, drag: false };
const state = { xray: false, time: 0, frame: 0, enclosure: 0, camEncl: 0, exposure: 1, digT: 0, fillT: 0, drillT: 0, found: new Array(8).fill(false), nFound: 0, pingAt: -99, dbgCam: null, started: false, fps: 0, matName: 'open air', underwater: 0 };
const FINDS = [
  ...FEAT.geodes.map((g, i) => ({ name: ['The aqua geode', 'The violet geode', 'The amber geode', 'The green geode', 'The rose geode'][i], sub: 'a hollow stone full of light', p: new THREE.Vector3(g.x, g.y, g.z), test: (p) => p.distanceTo(new THREE.Vector3(g.x, g.y, g.z)) < 3.4, col: '#' + GEODE_COLORS[i].clone().convertLinearToSRGB().getHexString() })),
  { name: 'The root cellar', sub: 'somebody dug here before you', p: FEAT.cellar, test: (p) => Math.abs(p.x - FEAT.cellar.x) < FEAT.cellarH.x + 0.3 && Math.abs(p.y - FEAT.cellar.y) < FEAT.cellarH.y + 0.8 && Math.abs(p.z - FEAT.cellar.z) < FEAT.cellarH.z + 0.3, col: '#e0a244' },
  { name: 'The Hollow', sub: 'a cavern waiting for a skylight', p: FEAT.hollow, test: (p) => new THREE.Vector3().subVectors(p, FEAT.hollow).divide(FEAT.hollowR).length() < 0.8, col: '#93b45c' },
  { name: 'The sunless lake', sub: 'the water table, standing', p: FEAT.lake, test: (p) => new THREE.Vector3().subVectors(p, FEAT.lake).divide(FEAT.lakeR).length() < 0.92, col: '#58c8d8' },
];
const pips = $('pips'); FINDS.forEach((f) => { const i = document.createElement('i'); i.style.setProperty('--c', f.col); pips.appendChild(i); });
function toast(a, b, ms = 4200) { const t = $('toast'); t.firstElementChild.textContent = a; t.lastElementChild.textContent = b; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), ms); }

function setXray(on) { state.xray = !!on; U.xray.value = on ? 1 : 0; cut.visible = !!on; $('bXray').setAttribute('aria-pressed', on ? 'true' : 'false'); document.body.classList.toggle('xray', !!on); }
function setLamp(on) { U.lampOn.value = on ? 1 : 0; }
function setRunning(on) { day.running = on; $('bTime').setAttribute('aria-pressed', on ? 'true' : 'false'); $('bTime').textContent = on ? 'Day runs' : 'Day held'; }
function setMuted(m) { sound.setMuted(m); $('mute').setAttribute('aria-pressed', m ? 'true' : 'false'); $('mute').textContent = m ? 'Sound off' : 'Sound on'; }
function applyQuality(q) {
  quality = QUALITY[q] ? q : 'med'; const Q = QUALITY[quality];
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, Q.pr, 2)); post.steps.value = Q.steps; grass.count = Math.floor(288 * 288 * Q.grass);
  $('quality').value = quality; resize();
}
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  const pr = renderer.getPixelRatio(); post.setSize(Math.max(2, Math.floor(w * pr)), Math.max(2, Math.floor(h * pr)));
}
window.addEventListener('resize', resize);

function ping() {
  state.pingAt = state.time; U.pingPos.value.copy(player.pos); U.pingT.value = 0;
  let best = null, bd = 1e9;
  FINDS.forEach((f, i) => { if (state.found[i]) return; const d = f.p.distanceTo(player.pos); if (d < bd) { bd = d; best = f; } });
  sound.ping(best ? bd : null);
  const el = $('sonar');
  if (best) {
    const dx = best.p.x - player.pos.x, dz = best.p.z - player.pos.z, dy = best.p.y - player.pos.y;
    const rel = Math.atan2(dx, -dz) + player.yaw;                         // bearing relative to where the camera looks
    $('sonarArrow').setAttribute('transform', `rotate(${(rel * 180 / Math.PI).toFixed(1)})`);
    const far = bd < 12 ? 'very close' : bd < 35 ? 'close' : bd < 90 ? 'some way off' : 'far';
    $('sonarText').textContent = `${far} · ${Math.abs(dy) < 3 ? 'level' : dy < 0 ? Math.round(-dy) + ' m down' : Math.round(dy) + ' m up'}`;
  } else { $('sonarText').textContent = 'nothing left to find'; }
  el.classList.add('on'); clearTimeout(ping.t); ping.t = setTimeout(() => el.classList.remove('on'), 4500);
}

function begin() {
  if (state.started) return; state.started = true;
  titleEl.classList.add('gone'); document.body.classList.remove('intro');
  if (qs.has('skip')) titleEl.style.display = 'none';
  if (!qs.has('skip')) { sound.start(); canvas.requestPointerLock?.(); }
}
goBtn.addEventListener('click', begin);
window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'SELECT') return;
  const k = e.key.toLowerCase(); keys.add(k);
  if (!state.started) { if (k === 'enter' || k === ' ') begin(); return; }
  if (k === 'x') setXray(!state.xray);
  else if (k === 'l') setLamp(U.lampOn.value < 0.5);
  else if (k === 't') setRunning(!day.running);
  else if (k === 'e') ping();
  else if (k === 'm') setMuted(!sound.muted);
  else if (k === 'f') drill();
  if (k === ' ' || k.startsWith('arrow')) e.preventDefault();
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
window.addEventListener('blur', () => { keys.clear(); mouse.l = mouse.r = false; });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('mousedown', (e) => {
  sound.start();
  if (!mouse.locked && e.pointerType !== 'touch') canvas.requestPointerLock?.();
  if (e.button === 0) mouse.l = true; if (e.button === 2) mouse.r = true; mouse.drag = true;
});
window.addEventListener('mouseup', (e) => { if (e.button === 0) mouse.l = false; if (e.button === 2) mouse.r = false; mouse.drag = false; });
document.addEventListener('pointerlockchange', () => { mouse.locked = document.pointerLockElement === canvas; });
window.addEventListener('mousemove', (e) => {
  if (!mouse.locked && !mouse.drag) return;
  player.yaw -= e.movementX * 0.0024; player.pitch = Math.max(-1.45, Math.min(1.45, player.pitch + e.movementY * 0.0024));
});
canvas.addEventListener('wheel', (e) => { e.preventDefault(); if (state.xray) player.xrayDist = Math.max(10, Math.min(90, player.xrayDist * Math.exp(e.deltaY * 0.0012))); else player.zoom = Math.max(1.6, Math.min(12, player.zoom * Math.exp(e.deltaY * 0.0012))); }, { passive: false });
// touch: left half moves, right half looks; the round buttons dig, pile, jump and drill
const touches = new Map(); const stick = { x: 0, z: 0 };
canvas.addEventListener('touchstart', (e) => { sound.start(); for (const t of e.changedTouches) touches.set(t.identifier, { x0: t.clientX, y0: t.clientY, x: t.clientX, y: t.clientY, left: t.clientX < innerWidth / 2 }); e.preventDefault(); }, { passive: false });
canvas.addEventListener('touchmove', (e) => {
  for (const t of e.changedTouches) { const s = touches.get(t.identifier); if (!s) continue;
    if (s.left) { stick.x = Math.max(-1, Math.min(1, (t.clientX - s.x0) / 60)); stick.z = Math.max(-1, Math.min(1, -(t.clientY - s.y0) / 60)); }
    else { player.yaw -= (t.clientX - s.x) * 0.005; player.pitch = Math.max(-1.45, Math.min(1.45, player.pitch + (t.clientY - s.y) * 0.005)); }
    s.x = t.clientX; s.y = t.clientY; }
  e.preventDefault();
}, { passive: false });
const tEnd = (e) => { for (const t of e.changedTouches) { const s = touches.get(t.identifier); if (s && s.left) stick.x = stick.z = 0; touches.delete(t.identifier); } };
canvas.addEventListener('touchend', tEnd); canvas.addEventListener('touchcancel', tEnd);
document.querySelectorAll('#pad button').forEach((b) => {
  const k = b.dataset.k;
  b.addEventListener('touchstart', (e) => { e.preventDefault(); sound.start(); keys.add(k); if (k === 'f') drill(); }, { passive: false });
  b.addEventListener('touchend', (e) => { e.preventDefault(); keys.delete(k); }, { passive: false });
});
$('bXray').addEventListener('click', () => setXray(!state.xray));
$('bTime').addEventListener('click', () => setRunning(!day.running));
$('mute').addEventListener('click', () => { sound.start(); setMuted(!sound.muted); });
$('quality').addEventListener('change', (e) => { applyQuality(e.target.value); e.target.blur(); });

// ------------------------------------------------------------------ digging
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3();
const topMat = () => { let m = 1, best = 0; const L = world.lastMat; if (L) for (let i = 0; i < 8; i++) if (L[i] > best) { best = L[i]; m = i; } return m; };
const MAX_CARRY = 60;
function digTick() {
  const p = player.pos, aim = player.aim;
  _a.copy(p).addScaledVector(aim, 0.2); _b.copy(p).addScaledVector(aim, 1.5);
  const moved = world.edit({ mode: 0, a: _a, b: _b, r: 1.04, drill: false, power: 1 });
  if (moved > 0.003) {
    const m = topMat(); player.carried = Math.min(MAX_CARRY, player.carried + moved); state.sandShare = (state.sandShare || 0) * 0.9 + (m === 3 ? 0.1 : 0);
    sound.dig(m, moved / 0.35);
    _d.copy(p).addScaledVector(aim, 1.25);
    fx.puff(_d, 1 + Math.min(3, Math.round(moved * 5)), m, 0.7, 0.8);
    if (Math.random() < 0.5 + moved) fx.chunks(_d, 1 + (moved > 0.3 ? 1 : 0), m, _a.copy(aim).multiplyScalar(-0.5).setY(0.5), 3.2, 0.6);
    state.matName = MAT_NAMES[m];
  }
}
function fillTick() {
  if (player.carried < 0.02) return;
  const p = player.pos, aim = player.aim;
  _a.copy(p).addScaledVector(aim, 0.4);
  const hit = world.ray(_a, aim, 3.4, 0.15, 0.5);
  const dist = Math.max(1.5, Math.min(hit + 0.4 - 0.55, 3.0));
  _b.copy(p).addScaledVector(aim, dist);
  const op = { mode: 1, a: _b, b: _b, r: 0.95, tint: (state.sandShare || 0) > 0.5 ? 220 : 40 };
  const need = world.dryRun(op);
  if (need < 0.004) return;
  if (need > player.carried) { op.r *= Math.cbrt(player.carried / need) * 0.92; if (op.r < 0.45) { player.carried = 0; return; } }
  const moved = world.edit(op);
  player.carried = Math.max(0, player.carried - moved);
  if (moved > 0.01) { sound.pile(); fx.puff(_b, 2, 7, 0.9, 0.5); }
}
function drill() {
  if (!state.started || state.time - state.drillT < 1.8) return;
  state.drillT = state.time;
  const p = player.pos, aim = player.aim;
  _a.copy(p).addScaledVector(aim, 0.2); _b.copy(p).addScaledVector(aim, 5.4);
  const moved = world.edit({ mode: 0, a: _a, b: _b, r: 1.22, drill: true });
  const m = topMat(); player.carried = Math.min(MAX_CARRY, player.carried + moved);
  sound.drill(); player.shake = 0.22;
  if (moved > 0.01) for (let i = 1; i <= 4; i++) { _d.copy(p).addScaledVector(aim, i * 1.2); fx.puff(_d, 5, m, 1.2, 1.5); fx.chunks(_d, 7, m, _a.copy(aim).multiplyScalar(-0.4).setY(0.4), 5, 1.2); }
}

// ------------------------------------------------------------------ one step of everything
const RAYS = []; for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; RAYS.push(new THREE.Vector3(Math.cos(a) * 0.7, 0.71, Math.sin(a) * 0.7), new THREE.Vector3(Math.cos(a + 0.5) * 0.96, 0.26, Math.sin(a + 0.5) * 0.96)); } RAYS.push(new THREE.Vector3(0, 1, 0));
function enclosureAt(p) { let s = 0, n = 0; for (const d of RAYS) { const w = 0.5 + d.y * 1.5; n += w; if (world.ray(p, d, 15, 0.5, 0.5) < 15) s += w; } return s / n; }
let chunkKey = '';
function step(dt) {
  state.time += dt; state.frame++; U.time.value = state.time;
  if (day.running) setSun(day.hour + dt * day.rate * (keys.has(']') ? 60 : 1));
  if (keys.has('[')) setSun(day.hour - dt * 1.2); if (keys.has(']') && !day.running) setSun(day.hour + dt * 1.2);
  // input
  input.x = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0) + stick.x;
  input.z = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0) + stick.z;
  input.dig = state.started && (mouse.l || keys.has('q')); input.fill = state.started && (mouse.r || keys.has('r'));
  input.jump = keys.has(' '); input.run = keys.has('shift');
  const wasWet = player.inWater > 0.35;
  player.update(dt, input);
  if (!wasWet && player.inWater > 0.35 && state.started) sound.splash();
  state.digT -= dt; state.fillT -= dt;
  if (input.dig && state.digT <= 0) { state.digT = 0.1; digTick(); }
  if (input.fill && state.fillT <= 0) { state.fillT = 0.13; fillTick(); }
  U.playerPos.value.copy(player.pos);

  // the ground
  world.update(player.pos);
  const ck = Math.floor((player.pos.x - OX) / CELL / CH) + ',' + Math.floor((player.pos.y - OY) / CELL / CH) + ',' + Math.floor((player.pos.z - OZ) / CELL / CH);
  if (ck !== chunkKey) { chunkKey = ck; mesher.prealloc(player.pos); }
  mesher.update(player.pos, 12);
  lighting.relax(player.pos, 2);
  fx.update(dt);
  U.pingT.value = state.time - state.pingAt;

  // camera and the slicing plane
  if (state.dbgCam) { camera.position.copy(state.dbgCam.pos); camera.lookAt(state.dbgCam.look); U.playerFade.value = 1; }
  else player.camera(camera, dt, state.xray);
  camera.updateMatrixWorld();
  if (state.xray) {
    camera.getWorldDirection(_d); _d.y = 0; if (_d.lengthSq() < 1e-4) _d.set(0, 0, 1); _d.normalize().negate();
    U.cutNormal.value.copy(_d); U.cutPoint.value.copy(player.pos).addScaledVector(_d, 0.02);
    cut.position.set(player.pos.x, -24, player.pos.z); cut.lookAt(_a.copy(cut.position).add(_d)); cut.updateMatrixWorld();
  }
  // how shut in are we: drives the sound, the eye and the haze
  if (state.frame % 6 === 0) { _a.copy(player.pos); _a.y += 0.3; state.enclTarget = enclosureAt(_a); state.camEnclTarget = state.xray ? 0 : enclosureAt(camera.position); }
  state.enclosure += ((state.enclTarget || 0) - state.enclosure) * Math.min(1, dt * 3);
  state.camEncl += ((state.camEnclTarget || 0) - state.camEncl) * Math.min(1, dt * 3);
  let glowNear = 0;
  for (const e of FEAT.emitters) { const q = Math.hypot(camera.position.x - e[0], camera.position.y - e[1], camera.position.z - e[2]) / e[3]; glowNear += e[5] * Math.max(0, Math.min(1, (2.2 - q) / 1.8)); }
  const wantExp = (1.0 + 1.7 * state.camEncl) * (1 + 1.6 * U.night.value * (1 - state.camEncl)) / (1 + 1.6 * glowNear);
  state.exposure += (wantExp - state.exposure) * Math.min(1, dt * 1.6); U.exposure.value = state.exposure;
  post.outdoor.value = 1 - state.camEncl;
  state.underwater += ((world.water(camera.position.x, camera.position.y, camera.position.z) > 0.5 ? 1 : 0) - state.underwater) * Math.min(1, dt * 8);
  post.underwater.value = state.underwater;
  sound.update(dt, { enclosure: state.enclosure, speed: Math.hypot(player.vel.x, player.vel.z), grounded: player.grounded, underwater: state.underwater > 0.5 });

  // finds
  if (state.frame % 10 === 0) FINDS.forEach((f, i) => {
    if (state.found[i] || !f.test(player.pos)) return;
    state.found[i] = true; state.nFound++; pips.children[i].classList.add('on'); $('nFound').textContent = state.nFound;
    sound.found(); toast(f.name, state.nFound === 8 ? 'that is all eight · the hill is yours' : f.sub, 5200);
  });
  if (state.frame % 8 === 0) hud();
}
function hud() {
  const p = player.pos, depth = landAt(p.x, p.z) - (p.y - PLAYER_R);
  $('depth').firstChild.textContent = depth > 0.6 ? depth.toFixed(1) : '0.0';
  $('mark').style.top = Math.max(0, Math.min(100, (26 - p.y) / 96 * 100)).toFixed(1) + '%';
  $('mat').textContent = depth > 0.6 ? (player.inWater > 0.35 ? 'water' : input.dig ? state.matName : state.enclosure > 0.5 ? 'a tunnel' : 'a pit') : 'open air';
  const dw = p.y - WATER_Y; $('wt').textContent = dw > 0 ? dw.toFixed(0) + ' m below' : 'above you';
  $('carried').textContent = player.carried.toFixed(1); $('sackBar').firstElementChild.style.width = (player.carried / MAX_CARRY * 100).toFixed(0) + '%';
  const h = Math.floor(day.hour), m = Math.floor((day.hour - h) * 60); $('clock').textContent = String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
}
$('column').style.setProperty('--wt', ((26 - WATER_Y) / 96 * 100).toFixed(1) + '%');
function render() {
  lighting.shadows(scene, player.pos, U.sunDir.value, player.lampPos, player.lampDir);
  post.render();
}

// ------------------------------------------------------------------ go
applyQuality(quality);
await world.refresh(player.pos);
mesher.prealloc(player.pos);
for (let i = 0; i < 20; i++) step(1 / 60);
await world.refresh(player.pos);
render(); await gpu();
progress(1, 'Dig in'); goBtn.disabled = false; titleEl.classList.add('ready');
if (qs.has('skip')) begin();
if (qs.has('clean')) document.body.classList.add('clean');

let last = performance.now(), acc = 0, fpsN = 0, fpsT = 0, manual = false;
renderer.setAnimationLoop((now) => {
  if (manual) return;
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  step(dt); render();
  fpsN++; fpsT += dt; if (fpsT > 0.5) { state.fps = fpsN / fpsT; $('fps').textContent = state.fps.toFixed(0) + ' fps'; fpsN = 0; fpsT = 0; }
});

// ------------------------------------------------------------------ hooks for testing and for taking the picture
window.__shot = async () => {
  render();
  const c = document.createElement('canvas'); c.width = 960; c.height = 540;
  const g = c.getContext('2d'), sw = canvas.width, sh = canvas.height, k = Math.max(960 / sw, 540 / sh);
  g.drawImage(canvas, (sw - 960 / k) / 2, (sh - 540 / k) / 2, 960 / k, 540 / k, 0, 0, 960, 540);
  return new Promise((res) => c.toBlob(res, 'image/jpeg', 0.9));
};
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
window.__dbg = {
  THREE, renderer, scene, camera, world, mesher, lighting, player, post, fx, sound, state, day, U, FEAT, FINDS, keys, input, mouse, heightAt, landAt,
  // step the whole thing at a fixed 1/60 without animation frames
  async run(seconds = 1, renderEvery = 1) {
    manual = true;
    const n = Math.round(seconds * 60);
    for (let i = 0; i < n; i++) { step(1 / 60); if (i % renderEvery === 0 || i === n - 1) render(); if (i % 4 === 3) { await gpu(); await new Promise((r) => setTimeout(r, 0)); } }
    await gpu(); manual = false; last = performance.now();
  },
  async bench(n = 60) { manual = true; await gpu(); const t = performance.now(); for (let i = 0; i < n; i++) { step(1 / 60); render(); } await gpu(); manual = false; last = performance.now(); state.ms = (performance.now() - t) / n; return state.ms; },
  info() {
    return { ms: state.ms == null ? null : +state.ms.toFixed(2), pos: player.pos.toArray().map((v) => +v.toFixed(2)), vel: player.vel.toArray().map((v) => +v.toFixed(2)), grounded: player.grounded, climbing: player.climbing, contact: player.contact,
      carried: +player.carried.toFixed(2), found: state.nFound, hour: +day.hour.toFixed(2), enclosure: +state.enclosure.toFixed(2), exposure: +state.exposure.toFixed(2), camDist: +player.camDist.toFixed(2),
      sim: { ttl: world.sim.ttl, changed: world.sim.changed, steps: world.sim.steps }, mesher: { dirty: mesher.nDirty, jobs: mesher.jobsRun, verts: mesher.vertsUsed, pool: mesher.T.alloc.used, water: mesher.W.alloc.used, overflow: mesher.overflow },
      window: world.win.o.slice(), xray: state.xray, water: +player.inWater.toFixed(2), fps: +state.fps.toFixed(1), pr: renderer.getPixelRatio(), size: [canvas.width, canvas.height] };
  },
  dig(x, y, z, r = 2, drill = true) { return world.edit({ mode: 0, a: V3(x, y, z), b: V3(x, y, z), r, drill }); },
  digLine(a, b, r = 2, drill = true) { return world.edit({ mode: 0, a: V3(...a), b: V3(...b), r, drill }); },
  fill(x, y, z, r = 2, tint = 40) { return world.edit({ mode: 1, a: V3(x, y, z), b: V3(x, y, z), r, tint }); },
  async teleport(x, y, z) { player.pos.set(x, y ?? heightAt(x, z) + 1, z); player.vel.set(0, 0, 0); await world.refresh(player.pos); mesher.prealloc(player.pos); lighting.settle(player.pos, 10); },
  // camera(yaw, pitch, zoom) aims the third-person camera; camera([x,y,z],[lx,ly,lz]) sets a free one; camera(null) releases it
  camera(a, b, c) {
    if (a === null || a === undefined) { state.dbgCam = null; return; }
    if (Array.isArray(a)) { state.dbgCam = { pos: V3(...a), look: V3(...b) }; return; }
    state.dbgCam = null; player.yaw = a; player.pitch = b ?? player.pitch; if (c) { player.zoom = c; player.camDist = c; }
  },
  xray(on = true, dist) { setXray(on); if (dist) player.xrayDist = dist; },
  sun(hour) { setRunning(false); setSun(hour); },
  lamp: setLamp, quality: applyQuality, ping, drill, setRunning,
  ui(on) { document.body.classList.toggle('clean', !on); },
  key(k, down = true) { if (down) keys.add(k); else keys.delete(k); },
  settle(n = 20) { lighting.settle(player.pos, n); },
  // dig a shaft from the surface down the sun's own line into the Hollow, and stand inside looking at the beam
  async demoShaft(hour = 11.2) {
    setRunning(false); setSun(hour); state.started = true; titleEl.style.display = 'none'; document.body.classList.remove('intro');
    const s = U.sunDir.value, H = FEAT.hollow;
    const a = V3(H.x + 2.5, H.y + 1.5, H.z).addScaledVector(s, 1.5), b = a.clone();
    for (let i = 0; i < 80 && b.y < heightAt(b.x, b.z) + 2.5; i++) b.addScaledVector(s, 1);
    await this.teleport(H.x - 7.5, H.y - 1.5, H.z + 3.5);
    world.edit({ mode: 0, a, b, r: 2.15, drill: true });
    const look = V3(H.x + 2.5, H.y - 0.5, H.z).sub(player.pos);
    player.yaw = Math.atan2(-look.x, -look.z); player.pitch = -Math.atan2(look.y + 2.2, Math.hypot(look.x, look.z)); player.zoom = 6.5;
    await this.run(2.5, 6);
    lighting.settle(player.pos, 24);
    await this.run(0.5, 6);
    return { top: b.toArray(), bottom: a.toArray(), player: player.pos.toArray() };
  },
};
