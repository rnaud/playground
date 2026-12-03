// Tidewater: wiring. Renderer, weather, input, camera, HUD and the frame loop.
import * as THREE from 'three/webgpu';
import { pass } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { U, state, updateEnv } from './env.js';
import { Sky } from './sky.js';
import { Ocean } from './ocean.js';
import { Boat, Wake, HULL_PROBES } from './boat.js';
import { Buoys, BUOY_COUNT } from './buoys.js';
import { Sound } from './audio.js';

const $ = id => document.getElementById(id);
const qs = new URLSearchParams(location.search);
const sat = x => Math.min(1, Math.max(0, x));

function fail(msg) {
  $('title').classList.add('fail');
  $('err').innerHTML = msg;
  throw new Error('Tidewater: ' + msg.replace(/<[^>]+>/g, ''));
}
if (!navigator.gpu) fail('This sea is computed with <b>WebGPU</b>, which this browser does not offer. Try a current Chrome, Edge or Safari on a recent machine.');

const canvas = $('scene');
const renderer = new THREE.WebGPURenderer({ canvas, antialias: false, powerPreference: 'high-performance', trackTimestamp: qs.has('gpu') });
try { await renderer.init(); } catch (e) { fail('WebGPU could not be started here (' + (e.message || e) + ').'); }
if (!renderer.backend.isWebGPUBackend) fail('This sea is computed with <b>WebGPU</b> compute shaders, and only WebGL is available here. Try a current Chrome, Edge or Safari.');
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;

const QUALITY = { low: { ratio: 1, budget: 1.6e6, grid: 64 }, med: { ratio: 2, budget: 2.7e6, grid: 96 }, high: { ratio: 2, budget: 9e6, grid: 128 } };
let quality = QUALITY[qs.get('q')] ? qs.get('q') : 'med';
$('quality').value = quality;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, 1, 0.3, 30000);
camera.position.set(-14, 5, -6);

// ---- world
const wake = new Wake(renderer);
const ocean = new Ocean(renderer, { gridN: QUALITY[quality].grid, wakeTexture: wake.rt.texture });
scene.add(ocean.mesh);
const sky = new Sky(scene);
const boat = new Boat(scene, wake);
const P_HULL = 0, P_CAM = HULL_PROBES.length, P_BUOY = P_CAM + 1;
const buoys = new Buoys(scene, P_BUOY);
buoys.scatter(boat.x, boat.z, boat.heading);
const sound = new Sound();

const sun = new THREE.DirectionalLight(0xffffff, 1);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 9, bottom: -5, near: 1, far: 70 });
sun.shadow.bias = -0.0015; sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);
const hemi = new THREE.HemisphereLight(0xffffff, 0x223344, 1);
scene.add(hemi);
scene.fog = new THREE.FogExp2(0x8899aa, 0.0001);

// ---- post: bloom for glitter, lanterns and lightning
const pipeline = new THREE.RenderPipeline(renderer);
const scenePass = pass(scene, camera, { samples: 4 });
const sceneColor = scenePass.getTextureNode('output');
const bloomPass = bloom(sceneColor, 0.14, 0.4, 1.6);
pipeline.outputNode = sceneColor.add(bloomPass);

// if frames run long for a while, give up some resolution rather than smoothness
const governor = { scale: 1, slow: 0, fast: 0, ema: 1 / 60, ceiling: 1, tried: false, age: 0 };
function govern(raw) {
  if (raw > 0.1 || document.hidden) return;              // a stalled or background tab says nothing about the GPU
  const g = governor;
  if ((g.age += raw) < 6) return;                        // let the shaders finish compiling first
  g.ema += (raw - g.ema) * 0.05;
  g.slow = g.ema > 1 / 51 ? g.slow + raw : 0;
  g.fast = g.ema < 1 / 57 ? g.fast + raw : 0;
  if (g.slow > 3 && g.scale > 0.56) {
    if (g.tried) g.ceiling = g.scale * 0.86;             // the step back up did not hold: stay down
    g.scale *= 0.86; g.slow = 0; g.ema = 1 / 60; g.tried = false; resize();
  } else if (g.fast > 30 && g.scale < g.ceiling - 0.01) { g.scale = Math.min(g.ceiling, g.scale / 0.86); g.fast = 0; g.tried = true; resize(); }
}
function resize() {
  const w = window.innerWidth, h = window.innerHeight, q = QUALITY[quality];
  const ratio = Math.min(window.devicePixelRatio || 1, q.ratio, Math.sqrt(q.budget / (w * h))) * governor.scale;
  renderer.setPixelRatio(Math.max(0.5, ratio));
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize); resize();

// ---- weather controls
const stormQ = parseFloat(qs.get('storm'));
if (!Number.isNaN(stormQ)) { state.mode = 'manual'; state.target = state.storm = sat(stormQ); }
function setMode(mode, target) {
  state.mode = mode;
  if (mode === 'manual') state.target = target;
  else {                                   // resume the cycle from wherever the weather is now
    const rising = [0.3, 0.34, 0.38, 0.42, 0.46, 0.5];
    state.clock = 230 * (state.storm < 0.1 ? 0.1 : rising[Math.min(5, Math.floor(state.storm * 6))]);
  }
  $('auto').setAttribute('aria-pressed', mode === 'auto');
}
$('storm').addEventListener('input', e => setMode('manual', parseFloat(e.target.value)));
$('auto').addEventListener('click', () => setMode(state.mode === 'auto' ? 'manual' : 'auto', state.storm));
$('quality').addEventListener('change', e => { quality = e.target.value; governor.scale = governor.ceiling = 1; governor.tried = false; ocean.setGrid(QUALITY[quality].grid); resize(); e.target.blur(); });
$('mute').addEventListener('click', () => toggleMute());
function toggleMute() { sound.setMuted(!sound.muted); $('mute').setAttribute('aria-pressed', sound.muted); $('mute').textContent = sound.muted ? 'Sound off' : 'Sound on'; }
function cycleWeather() {
  if (state.mode === 'auto') setMode('manual', state.storm < 0.5 ? 1 : 0);
  else if (state.target > 0.5) setMode('manual', 0);
  else if (state.target <= 0.5 && state.storm > 0.3) setMode('auto');
  else setMode('manual', 1);
  toast(state.mode === 'auto' ? 'The weather runs free' : state.target > 0.5 ? 'A gale is called up' : 'The sea is told to rest', '');
}

// ---- input
const keys = new Set();
window.addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') { if (e.key.startsWith('Arrow')) return; }
  const k = e.key.toLowerCase();
  keys.add(k);
  if (k === 'c') cycleWeather();
  if (k === 'm') toggleMute();
  if (k === 'l') sky.strike(camera, true);
  if (k.startsWith('arrow') || k === ' ') e.preventDefault();
});
window.addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
window.addEventListener('blur', () => keys.clear());
document.querySelectorAll('#pad button').forEach(b => {
  const k = b.dataset.k;
  b.addEventListener('pointerdown', e => { keys.add(k); b.setPointerCapture(e.pointerId); e.preventDefault(); });
  const up = () => keys.delete(k);
  b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
});
const cam = { yaw: 0.42, pitch: 0.2, dist: 17, heading: boat.heading, target: new THREE.Vector3(0, 1.6, 0) };
if (qs.has('pose')) {                    // a composed view for the preview card: reaching across the sun's path
  boat.heading = 2.3; boat.throttle = 0.85;
  Object.assign(cam, { yaw: -0.4, pitch: 0.06, dist: 12.5, heading: boat.heading });
}
const pointers = new Map(); let pinch = 0;
canvas.addEventListener('pointerdown', e => { pointers.set(e.pointerId, [e.clientX, e.clientY]); canvas.setPointerCapture(e.pointerId); pinch = 0; });
canvas.addEventListener('pointermove', e => {
  const p = pointers.get(e.pointerId); if (!p) return;
  if (pointers.size === 1) {
    cam.yaw += (e.clientX - p[0]) * 0.006; cam.pitch = Math.min(1.25, Math.max(-0.02, cam.pitch + (e.clientY - p[1]) * 0.005));
  }
  p[0] = e.clientX; p[1] = e.clientY;
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (pinch) cam.dist = Math.min(70, Math.max(6, cam.dist * pinch / d));
    pinch = d;
  }
});
const drop = e => { pointers.delete(e.pointerId); pinch = 0; };
canvas.addEventListener('pointerup', drop); canvas.addEventListener('pointercancel', drop);
canvas.addEventListener('wheel', e => { cam.dist = Math.min(70, Math.max(6, cam.dist * Math.exp(e.deltaY * 0.0012))); e.preventDefault(); }, { passive: false });

// ---- HUD
const pips = $('pips');
for (let i = 0; i < BUOY_COUNT; i++) pips.appendChild(document.createElement('i'));
let toastTimer = 0;
function toast(big, small, ms = 3200) {
  const t = $('toast'); t.querySelector('b').textContent = big; t.querySelector('span').textContent = small;
  t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), ms);
}
const ORD = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth'];
buoys.onRing = (b, i, n) => {
  sound.bell(0.84 + (i % 5) * 0.11, 0.75, 1.5);
  setTimeout(() => sound.bell((0.84 + (i % 5) * 0.11) * 1.5, 0.3, 1.2), 420);
  [...pips.children].forEach((p, k) => p.classList.toggle('on', k < n));
  $('rung').textContent = n;
  if (n < BUOY_COUNT) toast(ORD[n - 1] + ' bell', `${BUOY_COUNT - n} still silent`);
};
buoys.onToll = (b, i, dist) => sound.bell(0.84 + (i % 5) * 0.11, 0.26 / (1 + dist * 0.03), 0.8);
buoys.onAll = () => {
  sound.chime();
  toast('All eight bells are ringing', 'new buoys are being laid further out', 6500);
  setTimeout(() => {
    buoys.scatter(boat.x, boat.z, boat.heading);
    [...pips.children].forEach(p => p.classList.remove('on')); $('rung').textContent = 0;
  }, 7000);
};
sky.onThunder = (delay, close) => sound.thunder(delay, close);
const WX = ['fair', 'freshening', 'rough', 'heavy weather', 'full gale'];

let started = false;
function begin() {
  if (started) return; started = true;
  sound.start();
  $('title').classList.add('gone'); document.body.classList.remove('intro');
  canvas.focus();
}
$('go').addEventListener('click', begin);
window.addEventListener('pointerdown', () => { if (started) sound.start(); });

// ---- frame
let lastT = performance.now();
let time = 0, fps = 60, frames = 0, hudT = 0, lastStormUI = -1;
const v3 = new THREE.Vector3();
const input = { steer: 0, trim: 0 };

function step(dt) {
  time += dt;
  updateEnv(dt, time);
  const storm = state.storm;

  input.steer = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
  input.trim = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0);

  // where the sea must be measured this frame
  boat.writeProbes(ocean, P_HULL);
  ocean.setProbe(P_CAM, camera.position.x, camera.position.z);
  buoys.writeProbes(ocean);
  ocean.simulate(dt, time, storm);

  boat.update(dt, input, ocean, P_HULL, camera, storm);
  ocean.params.wakeCenter.value.copy(wake.center); ocean.params.wakeSize.value = wake.size;
  buoys.update(dt, time, ocean, boat, camera, storm);

  // chase camera
  let dh = boat.heading - cam.heading; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
  cam.heading += dh * (1 - Math.exp(-dt * 1.6));
  v3.set(boat.x, boat.y * 0.6 + 2.0, boat.z);
  cam.target.lerp(v3, 1 - Math.exp(-dt * 6));
  const a = cam.heading + Math.PI + cam.yaw, cp = Math.cos(cam.pitch);
  camera.position.set(cam.target.x + Math.cos(a) * cp * cam.dist, cam.target.y + Math.sin(cam.pitch) * cam.dist, cam.target.z + Math.sin(a) * cp * cam.dist);
  camera.position.y = Math.max(camera.position.y, ocean.height(P_CAM) + 0.9);
  camera.lookAt(cam.target.x, cam.target.y + 0.4, cam.target.z);
  camera.updateMatrixWorld();
  ocean.follow(camera);
  sky.update(dt, camera, storm);

  // lights for the lit things
  sun.color.copy(state.sunLight); sun.intensity = 1;
  sun.target.position.set(boat.x, boat.y, boat.z);
  sun.position.copy(sun.target.position).addScaledVector(U.sunDir.value, 32);
  hemi.color.copy(state.ambientLight).multiplyScalar(2.0 + storm * 1.2);
  hemi.groundColor.setRGB(U.waterScatter.value.x, U.waterScatter.value.y, U.waterScatter.value.z).multiplyScalar(0.6 + U.sunVis.value);
  scene.fog.color.copy(state.fogColor); scene.fog.density = U.fogDensity.value;
  ocean.lanterns[0].set(boat.lampWorld.x, boat.lampWorld.y, boat.lampWorld.z, 0.02 + 0.06 * sat((storm - 0.25) * 2));
  buoys.fillLanterns(ocean.lanterns, 1, camera);

  sound.update(time, storm, sat((U.windSpeed.value - 3) / 22), boat.speed, boat.slam);
}

function hud(dt) {
  hudT += dt; if (hudT < 0.1) return; hudT = 0;
  const near = buoys.nearest(boat.x, boat.z);
  const c = Math.cos(boat.heading), s = Math.sin(boat.heading);
  const rel = (dx, dz) => Math.atan2(-s * dx + c * dz, c * dx + s * dz) * 180 / Math.PI;
  if (near) {
    $('bellArrow').setAttribute('transform', `rotate(${rel(near.buoy.x - boat.x, near.buoy.z - boat.z).toFixed(1)})`);
    $('dist').textContent = Math.round(near.dist);
    $('bellArrow').style.opacity = 1;
  } else { $('bellArrow').style.opacity = 0; $('dist').textContent = '–'; }
  $('windArrow').setAttribute('transform', `rotate(${rel(U.windDir.value.x, U.windDir.value.y).toFixed(1)})`);
  $('rose').setAttribute('transform', `rotate(${rel(0, -1).toFixed(1)})`);
  $('knots').textContent = (boat.speed * 1.944).toFixed(1);
  $('pos').textContent = boat.pointOfSail;
  $('wxName').textContent = WX[Math.min(4, Math.floor(state.storm * 5))];
  if (state.mode === 'auto' && Math.abs(state.storm - lastStormUI) > 0.005) { $('storm').value = state.storm; lastStormUI = state.storm; }
  $('fps').textContent = fps.toFixed(0) + ' fps';
}

let ready = false;
const perf = { step: 0, render: 0, frames: 0 };
renderer.setAnimationLoop(() => {
  const now = performance.now(), raw = (now - lastT) / 1000; lastT = now;
  const dt = Math.min(raw, 0.05);
  if (raw > 0) fps += (1 / raw - fps) * 0.05;
  govern(raw);
  const t0 = performance.now();
  step(dt);
  const t1 = performance.now();
  pipeline.render();
  perf.step += (t1 - t0 - perf.step) * 0.05; perf.render += (performance.now() - t1 - perf.render) * 0.05; perf.frames++;
  hud(dt);
  if (!ready && ++frames > 3 && ocean.probesReady) {
    ready = true;
    $('go').disabled = false; $('go').textContent = 'Set sail';
    $('title').classList.add('ready');
    if (qs.has('skip')) begin();
  }
});

// ---- for the preview card and for testing
window.__shot = async () => {
  pipeline.render();
  const c = document.createElement('canvas'); c.width = 960; c.height = 540;
  const g = c.getContext('2d'), sw = canvas.width, sh = canvas.height, k = Math.max(960 / sw, 540 / sh);
  g.drawImage(canvas, (sw - 960 / k) / 2, (sh - 540 / k) / 2, 960 / k, 540 / k, 0, 0, 960, 540);
  return new Promise(res => c.toBlob(res, 'image/jpeg', 0.9));
};
// run frames by hand (a hidden tab gets almost no animation frames); resolves to GPU-complete milliseconds per frame
async function pump(n = 60, dt = 1 / 60) {
  const dev = renderer.backend.device, t0 = performance.now();
  for (let i = 0; i < n; i++) { step(dt); pipeline.render(); if (i % 4 === 3) await dev.queue.onSubmittedWorkDone(); }
  await dev.queue.onSubmittedWorkDone();
  return (performance.now() - t0) / n;
}
window.__tw = { pump, perf, governor, sound, renderer, scene, camera, ocean, boat, buoys, sky, state, U, cam, keys, setMode, get fps() { return fps; }, get time() { return time; } };
