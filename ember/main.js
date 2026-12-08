// Ember: wiring. Renderer, input, camera, wind, HUD, the frame loop and the test hooks.
import * as THREE from 'three/webgpu';
import { Fluid, SIZE } from './fluid.js';
import { Post, blackbodyJS } from './volume.js';
import { World, MOON_DIR } from './world.js';
import { Embers } from './embers.js';
import { Sound } from './audio.js';

const $ = (id) => document.getElementById(id);
const qs = new URLSearchParams(location.search);
const sat = (x) => Math.min(1, Math.max(0, x));

function fail(msg) {
  $('title').classList.add('fail');
  $('err').innerHTML = msg;
  throw new Error('Ember: ' + msg.replace(/<[^>]+>/g, ''));
}
if (!navigator.gpu) fail('This fire is computed with <b>WebGPU</b>, which this browser does not offer. Try a current Chrome, Edge or Safari on a recent machine.');

const canvas = $('scene');
const renderer = new THREE.WebGPURenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
try { await renderer.init(); } catch (e) { fail('WebGPU could not be started here (' + (e.message || e) + ').'); }
if (!renderer.backend.isWebGPUBackend) fail('This fire is computed with <b>WebGPU</b> compute shaders, and only WebGL is available here. Try a current Chrome, Edge or Safari.');
renderer.shadowMap.enabled = true;

const QUALITY = {
  low: { grid: [64, 96, 64], steps: 44, ratio: 1.25, sparks: 1600 },
  med: { grid: [96, 144, 96], steps: 60, ratio: 1.5, sparks: 2600 },
  high: { grid: [128, 192, 128], steps: 80, ratio: 1.75, sparks: 3600 },
};
const quality = QUALITY[qs.get('q')] ? qs.get('q') : 'med';
const Q = QUALITY[quality];
$('quality').value = quality;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(46, 1, 0.03, 300);
const sound = new Sound();
const fluid = new Fluid(renderer, ...Q.grid);
fluid.u.moonDir.value.copy(MOON_DIR);
const world = new World(scene, fluid, sound);
const embers = new Embers(renderer, scene, fluid, Q.sparks);
const post = new Post(renderer, scene, camera, fluid, { steps: Q.steps });

// if frames run long for a while, give up some resolution rather than smoothness
const governor = { scale: 1, slow: 0, ema: 1 / 60, age: 0 };
function govern(raw) {
  if (raw > 0.1 || document.hidden) return;                // a stalled or background tab says nothing about the GPU
  const g = governor;
  if ((g.age += raw) < 5) return;                          // let the shaders finish compiling first
  g.ema += (raw - g.ema) * 0.05;
  g.slow = g.ema > 1 / 52 ? g.slow + raw : 0;
  if (g.slow > 2.5 && g.scale > 0.5) { g.scale *= 0.85; g.slow = 0; g.ema = 1 / 60; resize(); }
}
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setPixelRatio(Math.max(0.6, Math.min(window.devicePixelRatio || 1, 2, Q.ratio) * governor.scale));
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  const s = renderer.getDrawingBufferSize(new THREE.Vector2());
  post.setSize(s.x, s.y);
}
window.addEventListener('resize', resize); resize();

// ---- state
const cam = { az: 0.62, el: 0.2, dist: 5.6, tAz: 0.62, tEl: 0.2, tDist: 5.6 };
const wind = { dir: 70, strength: 0.06, gust: 0, vec: new THREE.Vector3(), speed: 0, t: 0 };
const input = { blow: 0, blowHeld: false, blowAt: new THREE.Vector3(0, 0.2, 0) };
let time = 0, view = 0, started = false, simSpeed = 1, exposure = 1;
const VIEWS = ['', 'temperature and fuel', 'velocity', 'divergence', 'soot and steam'];

let quiet = false;
function toast(a, b = '') {
  if (quiet) return;
  const t = $('toast'); t.querySelector('b').textContent = a; t.querySelector('span').textContent = b;
  t.classList.add('on'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('on'), 2400);
}

// ---- actions
const camSide = () => {            // a point beside the eye, where a thrown thing starts
  const f = new THREE.Vector3(0, 0.6, 0).sub(camera.position); const d = Math.min(f.length() * 0.8, 2.6);
  f.normalize();
  const side = new THREE.Vector3().crossVectors(f, new THREE.Vector3(0, 1, 0)).normalize();
  return new THREE.Vector3(0, 0.6, 0).addScaledVector(f, -d).addScaledVector(side, 0.35).setY(Math.max(0.5, Math.min(1.4, camera.position.y - 0.2)));
};
const act = {
  addLog() {
    const p = camSide(); world.dropFrom = new THREE.Vector3(p.x, 0, p.z).normalize();
    const l = world.addLog();
    if (!l) { toast('The fire is full', 'let it burn down a little'); return false; }
    toast('A log on the fire', world.heat > 0.3 ? 'it will catch in a moment' : world.heat > 0.04 ? 'blow on the coals to make it catch' : 'nothing here is hot enough to light it');
    return true;
  },
  flare() { world.throwKindling(camSide()); toast('A pine cone', 'resin flares'); },
  flareNow(s = 1) { world.flare(s, new THREE.Vector3(0, 0.22, 0)); },
  douse() { world.throwWater(camSide()); toast('A bucket of water', 'steam, and then coals'); },
  douseNow() { world.douse(); },
  pot(on) { const v = world.togglePot(on); $('bPot').setAttribute('aria-pressed', v); toast(v ? 'The pot goes on' : 'The pot comes off', v ? 'flames wrap around it' : ''); return v; },
  view(mode) {
    view = typeof mode === 'number' ? mode : typeof mode === 'string' ? Math.max(0, ['off', 'temperature', 'velocity', 'divergence', 'smoke'].indexOf(mode)) : (view + 1) % VIEWS.length;
    post.U.view.value = view; $('bView').setAttribute('aria-pressed', view > 0);
    if (view) toast('Slice', VIEWS[view]);
    return view;
  },
  wind(dirDeg, strength) {
    if (dirDeg !== undefined && dirDeg !== null) wind.dir = ((dirDeg % 360) + 360) % 360;
    if (strength !== undefined) { wind.strength = sat(strength); $('windS').value = wind.strength; }
  },
  camera(az, el, dist) { cam.az = cam.tAz = az; cam.el = cam.tEl = el; cam.dist = cam.tDist = dist; placeCamera(); post.reset = 2; },
  blow(on) { input.blowHeld = !!on; $('bBlow').classList.toggle('held', !!on); },
  mute() { sound.setMuted(!sound.muted); $('mute').setAttribute('aria-pressed', sound.muted); $('mute').firstChild.textContent = sound.muted ? 'Sound off' : 'Sound on'; },
};

// ---- input
let drag = null; const pointers = new Map(); let pinch = 0;
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (e.button === 2) { act.blow(true); return; }
  if (pointers.size === 1) { drag = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now(), moved: false }; canvas.classList.add('drag'); }
  else { drag = null; const [a, b] = [...pointers.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); }
});
canvas.addEventListener('pointermove', (e) => {
  if (!pointers.has(e.pointerId)) return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinch > 0) cam.tDist = Math.min(16, Math.max(0.35, cam.tDist * pinch / d)); pinch = d; return;
  }
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
  if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > 5) drag.moved = true;
  if (drag.moved) { cam.tAz -= dx * 0.0055; cam.tEl = Math.min(1.35, Math.max(-0.02, cam.tEl + dy * 0.0045)); }
});
const up = (e) => {
  pointers.delete(e.pointerId); pinch = 0;
  if (e.button === 2) { act.blow(false); return; }
  canvas.classList.remove('drag');
  if (drag && !drag.moved && performance.now() - drag.t < 450 && started) act.addLog();
  drag = null;
};
canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
canvas.addEventListener('wheel', (e) => { e.preventDefault(); cam.tDist = Math.min(16, Math.max(0.35, cam.tDist * Math.exp(e.deltaY * 0.0012))); }, { passive: false });
window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.metaKey || e.ctrlKey) return;
  const k = e.key.toLowerCase();
  if (k === ' ') { e.preventDefault(); act.blow(true); return; }
  if (e.repeat) { if (k === '[' || k === ']' || k === ',' || k === '.') {} else return; }
  if (k === 'l') act.addLog();
  else if (k === 'k') act.flare();
  else if (k === 'w') act.douse();
  else if (k === 'p') act.pot();
  else if (k === 'v') act.view();
  else if (k === 'm') act.mute();
  else if (k === '[') act.wind(null, wind.strength - 0.05);
  else if (k === ']') act.wind(null, wind.strength + 0.05);
  else if (k === ',') act.wind(wind.dir - 10);
  else if (k === '.') act.wind(wind.dir + 10);
});
window.addEventListener('keyup', (e) => { if (e.key === ' ') act.blow(false); });
window.addEventListener('blur', () => act.blow(false));
$('bLog').addEventListener('click', () => act.addLog());
$('bKind').addEventListener('click', () => act.flare());
$('bDouse').addEventListener('click', () => act.douse());
$('bPot').addEventListener('click', () => act.pot());
$('bView').addEventListener('click', () => act.view());
$('mute').addEventListener('click', () => act.mute());
for (const ev of ['pointerdown']) $('bBlow').addEventListener(ev, (e) => { e.preventDefault(); act.blow(true); });
for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) $('bBlow').addEventListener(ev, () => act.blow(false));
$('quality').addEventListener('change', (e) => { const u = new URL(location.href); u.searchParams.set('q', e.target.value); u.searchParams.set('skip', ''); location.href = u.href; });
$('windS').addEventListener('input', (e) => { wind.strength = parseFloat(e.target.value); });
{
  const dial = $('dial'); let on = false;
  const set = (e) => { const r = dial.getBoundingClientRect(); const a = Math.atan2(e.clientX - (r.left + r.width / 2), -(e.clientY - (r.top + r.height / 2))) * 180 / Math.PI; act.wind(a - cam.az * 180 / Math.PI); };
  dial.addEventListener('pointerdown', (e) => { on = true; dial.setPointerCapture(e.pointerId); set(e); });
  dial.addEventListener('pointermove', (e) => { if (on) set(e); });
  dial.addEventListener('pointerup', () => { on = false; });
}

function placeCamera() {
  const ce = Math.cos(cam.el), close = sat((cam.dist - 0.4) / 2.5);
  const ty = 0.42 + 0.33 * close;
  camera.position.set(Math.sin(cam.az) * ce * cam.dist, ty + Math.sin(cam.el) * cam.dist, Math.cos(cam.az) * ce * cam.dist);
  camera.position.y = Math.max(0.07, camera.position.y);
  camera.lookAt(0, ty + 0.25 * close, 0);
  camera.updateMatrixWorld();
}

// ---- one step of everything
const tmpV = new THREE.Vector3(), fireSm = { power: 0 };
function step(dt) {
  time += dt;
  const k = 1 - Math.exp(-dt * 7);
  cam.az += (cam.tAz - cam.az) * k; cam.el += (cam.tEl - cam.el) * k; cam.dist *= Math.pow(cam.tDist / cam.dist, k);
  placeCamera();

  // wind, with gusts that come and go
  wind.t += dt;
  const g = Math.sin(wind.t * 0.37) * 0.5 + Math.sin(wind.t * 0.83 + 1.3) * 0.3 + Math.sin(wind.t * 2.1 + 0.4) * 0.2;
  wind.gust = Math.max(-0.35, g) * (0.35 + 0.65 * wind.strength);
  wind.speed = wind.strength * 4.2;
  const th = (wind.dir + Math.sin(wind.t * 0.21) * 9) * Math.PI / 180;
  wind.vec.set(Math.sin(th), 0, -Math.cos(th)).multiplyScalar(wind.speed);
  fluid.u.wind.value.copy(wind.vec); fluid.u.gust.value = wind.gust;

  // breath: from in front of the eye, towards the heart of the fire
  input.blow += ((input.blowHeld ? 1 : 0) - input.blow) * (1 - Math.exp(-dt * 9));
  tmpV.copy(camera.position).sub(input.blowAt);
  const d = tmpV.length(); tmpV.normalize();
  fluid.u.blowO.value.copy(input.blowAt).addScaledVector(tmpV, Math.min(d, 1.0));
  fluid.u.blowD.value.copy(tmpV).negate();
  fluid.u.blow.value = input.blow * 70;

  world.update(dt, time, input);
  for (const e of world.events) {
    if (e.type === 'land') { embers.burst(e.pos, 0.6 + e.n); sound.thunk(0.45); }
    else if (e.type === 'flare') { embers.burst(e.pos, 1.6); sound.whoosh(0.5); }
    else if (e.type === 'douse') { sound.sizzle(); }
  }
  world.events.length = 0;

  fluid.step(dt, time);
  const f = fluid.fire;
  embers.step(dt, time, wind.vec, 0.03 + 0.09 * sat(f.power / 30) + input.blow * 0.7);
  fireSm.power += (f.power - fireSm.power) * (1 - Math.exp(-dt * 14));
  fluid.u.fireC.value.set(f.cx, Math.max(0.2, f.cy), f.cz);
  fluid.u.firePow.value = 0.05 * Math.sqrt(fireSm.power);
  fluid.publish();
  world.light({ ...f, power: fireSm.power }, dt);
  post.U.fireCol.value.copy(world.U.fireCol.value);
  // the eye: stops down with its face in the flames, opens up when only the coals and the moon are left
  const near = sat(1 - (cam.dist - 0.35) / 2.2), dark = 1 - sat(fireSm.power / 5);
  const target = (1 + 1.6 * dark) / (1 + 2.6 * near * near * sat(fireSm.power / 8));
  exposure += (target - exposure) * (1 - Math.exp(-dt * (target < exposure ? 2.5 : 0.7)));
  post.U.exposure.value = exposure;
  sound.update(dt, f.burn, sat(fireSm.power / 16) * 1.4, sat(world.bedHeat + world.heat), wind.speed * (1 + wind.gust), input.blow);
}

let hudT = 0, fps = 60;
function hud(dt) {
  hudT += dt; if (hudT < 0.12) return; hudT = 0;
  const f = fluid.fire, p = fireSm.power;
  const word = p > 16 ? 'Blaze' : p > 3.5 ? 'Burning' : p > 0.4 ? 'Low' : (world.heat > 0.035 || world.bedHeat > 0.08) ? 'Embers' : 'Cold';
  if ($('state').textContent !== word) $('state').textContent = word;
  $('state').style.color = p > 3.5 ? '#ffb070' : p > 0.4 ? '#ff7a2a' : word === 'Embers' ? '#c5341a' : '#9db4d6';
  $('logs').textContent = world.logs.length;
  $('temp').textContent = f.hot > 0.08 ? Math.round((950 + 1150 * Math.min(1.2, f.hot)) / 10) * 10 : '—';
  $('wood').style.width = (sat(world.wood / 8) * 100).toFixed(1) + '%';
  $('windV').textContent = (wind.speed * (1 + wind.gust)).toFixed(1);
  $('windArrow').setAttribute('transform', `rotate(${(wind.dir + cam.az * 180 / Math.PI).toFixed(1)})`);
  $('rose').setAttribute('transform', `rotate(${(cam.az * 180 / Math.PI).toFixed(1)})`);
  $('fps').textContent = `${fps.toFixed(0)} fps · ${Q.grid.join('×')}`;
}

let frames = 0, ready = false, lastT = performance.now();
function begin() {
  if (started) return; started = true;
  document.body.classList.remove('intro'); $('title').classList.add('gone');
  if (!qs.has('skip')) sound.start();          // otherwise on the first real click
}
$('go').addEventListener('click', begin);
if (qs.has('skip')) { $('title').style.display = 'none'; for (const e of document.querySelectorAll('.hud')) e.style.transition = 'none'; begin(); }
window.addEventListener('pointerdown', () => { if (started) sound.start(); });

renderer.setAnimationLoop(() => {
  const now = performance.now(), raw = (now - lastT) / 1000; lastT = now;
  if (raw > 0 && raw < 0.5) fps += (1 / raw - fps) * 0.05;
  govern(raw);
  step(1 / 60 * simSpeed);
  post.render(time);
  hud(raw);
  if (!ready && ++frames > 8) {
    ready = true;
    $('go').disabled = false; $('go').textContent = 'Sit by the fire';
    $('title').classList.add('ready');
  }
});

// ---- for the preview card and for testing
window.__shot = async () => {
  post.render(time);
  const c = document.createElement('canvas'); c.width = 960; c.height = 540;
  const g = c.getContext('2d'), sw = canvas.width, sh = canvas.height, k = Math.max(960 / sw, 540 / sh);
  g.drawImage(canvas, (sw - 960 / k) / 2, (sh - 540 / k) / 2, 960 / k, 540 / k, 0, 0, 960, 540);
  return new Promise((res) => c.toBlob(res, 'image/jpeg', 0.9));
};
async function run(seconds = 1, render = true) {
  const dev = renderer.backend.device, n = Math.max(1, Math.round(seconds * 60)), t0 = performance.now();
  for (let i = 0; i < n; i++) { step(1 / 60); if (render) post.render(time); if (i % 4 === 3) await dev.queue.onSubmittedWorkDone(); }
  await dev.queue.onSubmittedWorkDone();
  return (performance.now() - t0) / n;
}
async function prof(n = 30) {
  const dev = renderer.backend.device, out = {};
  const timeIt = async (name, fn) => { await dev.queue.onSubmittedWorkDone(); const t0 = performance.now(); for (let i = 0; i < n; i++) { fn(); if (i % 4 === 3) await dev.queue.onSubmittedWorkDone(); } await dev.queue.onSubmittedWorkDone(); out[name] = +((performance.now() - t0) / n).toFixed(2); };
  const D = fluid.disp;
  await timeIt('fluidStep', () => fluid.step(1 / 60, time));
  await timeIt('pressure', () => fluid.solve());
  await timeIt('advect', () => { renderer.compute(fluid.cPredictV, D); renderer.compute(fluid.cAdvect, D); });
  await timeIt('scalars', () => { renderer.compute(fluid.cPredict[fluid.cur], D); renderer.compute(fluid.cScalar[fluid.cur], D); });
  await timeIt('light', () => renderer.compute(fluid.cLight, fluid.dispLight));
  await timeIt('embers', () => embers.step(1 / 60, time, wind.vec, 1));
  await timeIt('render', () => post.render(time));
  await timeIt('sceneOnly', () => { renderer.setRenderTarget(post.sceneRT); renderer.render(scene, camera); renderer.setRenderTarget(null); });
  await timeIt('all', () => { step(1 / 60); post.render(time); });
  return out;
}
const hush = (fn) => { quiet = true; try { return fn(); } finally { quiet = false; } };
window.__dbg = {
  run, prof,
  async info() {
    const ms = Math.min(await run(0.5), await run(0.5));
    const st = await fluid.stats();
    return {
      msPerFrame: +ms.toFixed(2), quality, grid: Q.grid, pixels: [canvas.width, canvas.height], time: +time.toFixed(2),
      fire: Object.fromEntries(Object.entries(fluid.fire).map(([k, v]) => [k, +v.toFixed(3)])),
      logs: world.logs.map((l) => ({ slot: l.slot, fuel: +l.fuel.toFixed(3), heat: +l.heat.toFixed(3), wet: +l.wet.toFixed(2) })),
      wood: +world.wood.toFixed(2), bed: +world.bedHeat.toFixed(3), pot: world.potOn, wind: { dir: wind.dir, strength: wind.strength, speed: +wind.speed.toFixed(2) },
      camera: { az: +cam.az.toFixed(3), el: +cam.el.toFixed(3), dist: +cam.dist.toFixed(3) }, view, fluid: st,
    };
  },
  addLog: () => hush(() => act.addLog()), flare: (s) => act.flareNow(s), douse: () => act.douseNow(), throwKindling: () => hush(() => act.flare()), throwWater: () => hush(() => act.douse()),
  wind: (d, s) => act.wind(d, s), camera: (az, el, dist) => act.camera(az, el, dist), view: (m) => hush(() => act.view(m === undefined ? null : m)), pot: (on) => hush(() => act.pot(on)), blow: (on) => act.blow(on),
  begin, governor, renderer, scene, cameraObj: camera, fluid, world, embers, post, sound, cam, windState: wind, input, fireSm,
  set speed(v) { simSpeed = v; }, get time() { return time; },
};
