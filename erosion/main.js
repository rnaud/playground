// Erosion: wiring. Renderer, light, camera, panel, the frame loop, and the hooks used for testing.
import * as THREE from 'three/webgpu';
import { pass } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { Sim, WORLD, PRESETS } from './sim.js';
import { Terrain, U } from './terrain.js';
import { Water } from './water.js';
import { Tools, TOOLS } from './tools.js';
import { Sound } from './audio.js';
import { heightmap, download } from './export.js';

const $ = (id) => document.getElementById(id);
const qs = new URLSearchParams(location.search);
const sat = (x) => Math.min(1, Math.max(0, x));
const lerp = (a, b, t) => a + (b - a) * t;

function fail(msg) {
  $('title').classList.add('fail');
  $('err').innerHTML = msg;
  throw new Error('Erosion: ' + msg.replace(/<[^>]+>/g, ''));
}
if (!navigator.gpu) fail('This landscape is computed with <b>WebGPU</b>, which this browser does not offer. Try a current Chrome, Edge or Safari on a recent machine.');

const canvas = $('scene');
const renderer = new THREE.WebGPURenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
try { await renderer.init(); } catch (e) { fail('WebGPU could not be started here (' + (e.message || e) + ').'); }
if (!renderer.backend.isWebGPUBackend) fail('This landscape is computed with <b>WebGPU</b> compute shaders, and only WebGL is available here. Try a current Chrome, Edge or Safari.');
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
const device = renderer.backend.device;

const N = [512, 1024, 2048].includes(+qs.get('n')) ? +qs.get('n') : 1024;
$('grid').value = String(N);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(38, 1, 4, 40000);
const sim = new Sim(renderer, N);
const terrain = new Terrain(sim);
const water = new Water(sim, terrain);
const tools = new Tools(sim, camera);
scene.add(terrain.group, water.group, tools.pins);
const sound = new Sound();
const hs = sim.hs;

const pipeline = new THREE.RenderPipeline(renderer);
const scenePass = pass(scene, camera, { samples: 4 });
const sceneColor = scenePass.getTextureNode('output');
pipeline.outputNode = sceneColor.add(bloom(sceneColor, 0.1, 0.5, 1.4));

function resize() {
  const w = window.innerWidth || 1280, h = window.innerHeight || 720;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(5.2e6 / (w * h))));
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize); resize();

// ---- state
const state = {
  preset: PRESETS.includes(qs.get('preset')) ? qs.get('preset') : 'range', seed: +qs.get('seed') || 1,
  speed: 1, view: 0, rain: 0.3, sea: 0, tod: 0.2, ero: 1, thermal: 1, contours: true, wipe: false, wipeKey: false, ff: false,
};
const STEPS = { 0: 0, 1: 1, 4: 4, 16: 16 };
const STEPS_PER_YEAR = 4, RAIN_MAX = 0.008;
const DEFAULT_SPRINGS = { dunes: [[70, 512, 2.6]] };

function applySettings() {
  const u = sim.u;
  u.rain.value = state.rain * state.rain * RAIN_MAX * hs; u.rainN.value = state.rain;
  u.evap.value = 0.00016 * hs;
  u.sea.value = state.sea * hs;
  u.ero.value = state.ero; u.thermal.value = state.thermal;
  U.contours.value = state.contours ? 0.55 : 0;
  U.view.value = state.view;
  U.rainAll.value = state.rain;
  water.mesh.visible = water.walls.visible = state.view === 0;
}

const sun = new THREE.Vector3(), c1 = new THREE.Color(), c2 = new THREE.Color();
function setSun(t) {
  state.tod = t;
  const el = (7 + 58 * Math.sin(Math.PI * t)) * Math.PI / 180, az = (205 - 230 * t) * Math.PI / 180;
  sun.set(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)).normalize();
  U.sunDir.value.copy(sun); sim.u.sun.value.copy(sun); sim.lightDirty = true;
  const low = Math.pow(1 - Math.sin(Math.PI * t), 1.6);            // 0 at noon, 1 at the horizon
  U.sunColor.value.copy(c1.setRGB(1.0, 0.95, 0.86)).lerp(c2.setRGB(1.0, 0.52, 0.22), low).multiplyScalar(lerp(2.3, 2.0, low));
  U.skyZenith.value.copy(c1.set('#2b66ad')).lerp(c2.set('#3a4d7c'), low).multiplyScalar(0.9);
  U.skyHorizon.value.copy(c1.set('#a9c3d6')).lerp(c2.set('#f2b98b'), low).multiplyScalar(0.95);
  U.ambient.value.copy(c1.set('#7f9fc4')).lerp(c2.set('#8d86a8'), low).multiplyScalar(lerp(0.5, 0.42, low));
  U.ground.value.copy(c1.set('#6a5a44')).lerp(c2.set('#6e4a38'), low).multiplyScalar(0.42);
}

function loadPreset(name, seed = state.seed) {
  state.preset = name; state.seed = seed;
  sim.u.sea.value = state.sea * hs;
  sim.preset(name, seed);
  tools.clearSprings();
  for (const [x, z, r] of DEFAULT_SPRINGS[name] || []) tools.addSpring(x, z, r);
  document.querySelectorAll('#presets button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.preset === name));
}

// ---- camera
const cam = { az: -0.95, el: 0.5, dist: 1500, target: new THREE.Vector3(WORLD / 2, 20, WORLD / 2) };
function placeCamera() {
  const ce = Math.cos(cam.el);
  camera.position.set(cam.target.x + Math.cos(cam.az) * ce * cam.dist, cam.target.y + Math.sin(cam.el) * cam.dist, cam.target.z + Math.sin(cam.az) * ce * cam.dist);
  camera.lookAt(cam.target);
  camera.updateMatrixWorld();
  terrain.sky.position.copy(camera.position);
  U.ringW.value = Math.max(0.8, cam.dist * 0.0022);
  U.fogDensity.value = 0.00006;
}
const zoom = (k) => { cam.dist = Math.min(4200, Math.max(70, cam.dist * k)); };
function pan(dx, dy) {
  const k = cam.dist * 0.0011, s = Math.sin(cam.az), c = Math.cos(cam.az);
  cam.target.x += (s * dx - c * dy) * k * -1; cam.target.z += (-c * dx - s * dy) * k * -1;
  cam.target.x = Math.min(WORLD + 200, Math.max(-200, cam.target.x)); cam.target.z = Math.min(WORLD + 200, Math.max(-200, cam.target.z));
}

// ---- pointer
const pointers = new Map(); let pinch = 0, drag = null;       // drag: 'tool' | 'orbit' | 'pan'
const setNdc = (e) => { tools.ndc.set(e.clientX / window.innerWidth * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1); state.px = e.clientX; };
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('pointerenter', () => { tools.pointerIn = true; });
canvas.addEventListener('pointerleave', () => { tools.pointerIn = false; });
canvas.addEventListener('pointerdown', (e) => {
  begin(); canvas.focus();
  pointers.set(e.pointerId, [e.clientX, e.clientY]); try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* synthetic pointers cannot be captured */ } pinch = 0;
  setNdc(e); tools.pointerIn = true;
  if (pointers.size > 1) { drag = 'pan'; tools.pointerUp(); return; }
  if (e.button === 2) drag = 'pan';
  else if (e.button === 1 || e.altKey || tools.tool === 'orbit') drag = 'orbit';
  else { drag = 'tool'; tools.pointerDown(); }
});
canvas.addEventListener('pointermove', (e) => {
  setNdc(e);
  const p = pointers.get(e.pointerId); if (!p) return;
  const dx = e.clientX - p[0], dy = e.clientY - p[1]; p[0] = e.clientX; p[1] = e.clientY;
  if (pointers.size === 1) {
    if (drag === 'orbit' || (drag === 'tool' && tools.state === 'orbit')) { cam.az += dx * 0.0055; cam.el = Math.min(1.5, Math.max(0.06, cam.el + dy * 0.0045)); }
    else if (drag === 'pan') pan(dx, dy);
  } else if (pointers.size === 2) {
    const [a, b] = [...pointers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (pinch) zoom(pinch / d);
    pinch = d; pan(dx * 0.5, dy * 0.5);
  }
});
const drop = (e) => { pointers.delete(e.pointerId); pinch = 0; if (!pointers.size) { drag = null; tools.pointerUp(); if (e.pointerType !== 'mouse') tools.pointerIn = false; } };
canvas.addEventListener('pointerup', drop); canvas.addEventListener('pointercancel', drop);
canvas.addEventListener('wheel', (e) => { zoom(Math.exp(e.deltaY * 0.0011)); e.preventDefault(); }, { passive: false });

// ---- panel
let toastTimer = 0;
function toast(msg, ms = 2600) { const t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), ms); }
function setTool(t) {
  tools.setTool(t);
  document.querySelectorAll('#tools button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.tool === t));
  document.body.classList.toggle('tool-orbit', t === 'orbit');
}
function setSpeed(s) { state.speed = s; document.querySelectorAll('#speeds button').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.speed === s)); }
const LEGEND = [null, ['shallow', 'linear-gradient(90deg,#59bfd9,#051a6b)', 'deep'], ['slow', 'linear-gradient(90deg,#080f40,#008cb3,#f2d933,#d91a0d)', 'fast'],
  ['loose sediment', 'linear-gradient(90deg,#999,#dbb84d,#bf330d)', 'in suspension'], ['cut', 'linear-gradient(90deg,#d91f14,#999,#1a4de6)', 'fill'], ['soft rock', 'linear-gradient(90deg,#ede0c2,#332b33)', 'hard rock']];
const VIEW_NAMES = ['beauty', 'depth', 'flow', 'sediment', 'change', 'hardness'];
function setView(v) {
  state.view = v; applySettings();
  document.querySelectorAll('#views button').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.view === v));
  document.body.classList.toggle('debugview', v > 0);
  if (v > 0) { $('legA').textContent = LEGEND[v][0]; $('legBar').style.background = LEGEND[v][1]; $('legB').textContent = LEGEND[v][2]; }
}
function setWipe(on) {
  state.wipe = on; terrain.setWipe(on);
  document.body.classList.toggle('wiping', on); $('wipeBtn').setAttribute('aria-pressed', on);
  if (!on) U.wipe.value = -1;
}
function toggleMute() { sound.setMuted(!sound.muted); $('mute').setAttribute('aria-pressed', sound.muted); $('mute').textContent = sound.muted ? 'Sound off' : 'Sound on'; }
const todName = (t) => { const h = 6 + 12 * t; return String(Math.floor(h)).padStart(2, '0') + ':' + String(Math.floor(h % 1 * 60)).padStart(2, '0'); };
function bindSlider(id, key, fmt, after) {
  const el = $(id), out = $(id + 'O');
  const set = () => { state[key] = parseFloat(el.value); out.textContent = fmt(state[key]); (after || applySettings)(); };
  el.addEventListener('input', set); el.value = state[key]; out.textContent = fmt(state[key]);
}
bindSlider('rain', 'rain', (v) => v === 0 ? 'dry' : Math.round(v * 100));
bindSlider('sea', 'sea', (v) => v.toFixed(0));
bindSlider('ero', 'ero', (v) => v.toFixed(1) + '×');
bindSlider('thermal', 'thermal', (v) => v.toFixed(1) + '×');
bindSlider('tod', 'tod', todName, () => setSun(state.tod));
$('radius').addEventListener('input', (e) => { tools.radius = +e.target.value; });
$('strength').addEventListener('input', (e) => { tools.strength = +e.target.value; });
document.querySelectorAll('#tools button').forEach((b) => b.addEventListener('click', () => setTool(b.dataset.tool)));
document.querySelectorAll('#presets button').forEach((b) => b.addEventListener('click', () => { loadPreset(b.dataset.preset, state.seed); toast(b.textContent); }));
document.querySelectorAll('#speeds button').forEach((b) => b.addEventListener('click', () => setSpeed(+b.dataset.speed)));
document.querySelectorAll('#views button').forEach((b) => b.addEventListener('click', () => setView(+b.dataset.view)));
$('reset').addEventListener('click', () => { loadPreset(state.preset, state.seed); toast('The sheet is redrawn'); });
$('reseed').addEventListener('click', () => { loadPreset(state.preset, 1 + Math.floor(Math.random() * 9999)); toast('New country, same kind'); });
$('contours').addEventListener('click', () => { state.contours = !state.contours; $('contours').setAttribute('aria-pressed', state.contours); applySettings(); });
$('wipeBtn').addEventListener('click', () => setWipe(!state.wipe));
$('mute').addEventListener('click', toggleMute);
$('ff').addEventListener('click', () => (state.ff ? (state.ffCancel = true) : fastForward()));
$('grid').addEventListener('change', (e) => { const q = new URLSearchParams(location.search); q.set('n', e.target.value); q.set('skip', ''); location.search = q.toString(); });
$('shut').addEventListener('click', () => $('panel').classList.add('shut'));
$('notes').addEventListener('click', () => $('panel').classList.remove('shut'));
$('export').addEventListener('click', exportMap);
tools.onSprings = () => {};

const TOOL_KEYS = { v: 'orbit', q: 'raise', w: 'lower', e: 'smooth', r: 'rain', s: 'spring', d: 'drain' };
window.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey) return;
  const k = e.key.toLowerCase();
  if (e.target.tagName === 'SELECT') return;
  if (TOOL_KEYS[k]) setTool(TOOL_KEYS[k]);
  else if (k >= '1' && k <= '6') setView(+k - 1);
  else if (k === ' ') { setSpeed(state.speed ? 0 : (state.lastSpeed || 1)); e.preventDefault(); }
  else if (k === ',') setSpeed({ 16: 4, 4: 1, 1: 0, 0: 0 }[state.speed]);
  else if (k === '.') setSpeed({ 0: 1, 1: 4, 4: 16, 16: 16 }[state.speed]);
  else if (k === '[' || k === ']') { tools.radius = Math.min(160, Math.max(8, tools.radius * (k === ']' ? 1.15 : 1 / 1.15))); $('radius').value = tools.radius; }
  else if (k === '-' || k === '=') { tools.strength = sat(tools.strength + (k === '=' ? 0.08 : -0.08)) || 0.05; $('strength').value = tools.strength; }
  else if (k === 'b' && !state.wipeKey) { state.wipeKey = true; setWipe(true); }
  else if (k === 'c') $('contours').click();
  else if (k === 'm') toggleMute();
  else if (k === 'f') $('ff').click();
  else if (k === 'n') $('panel').classList.toggle('shut');
  if (state.speed) state.lastSpeed = state.speed;
});
window.addEventListener('keyup', (e) => { if (e.key.toLowerCase() === 'b' && state.wipeKey) { state.wipeKey = false; setWipe(false); } });

// ---- fast-forward and export
async function fastForward(years = 1000) {
  if (state.ff) return;
  state.ff = true; state.ffCancel = false;
  document.body.classList.add('ff'); $('ff').textContent = 'Stop';
  const total = years * STEPS_PER_YEAR, chunk = 24, bar = $('ffbar').firstElementChild;
  const rainWas = sim.u.rain.value;
  sim.u.rain.value = Math.max(rainWas, 0.3 * 0.3 * RAIN_MAX * hs);          // a dry millennium would be a dull one
  let done = 0, lastDraw = 0;
  while (done < total && !state.ffCancel) {
    sim.step(chunk); done += chunk;
    await device.queue.onSubmittedWorkDone();
    const now = performance.now();
    if (now - lastDraw > 50) { lastDraw = now; bar.style.width = (100 * done / total).toFixed(1) + '%'; draw(0); await new Promise((r) => setTimeout(r, 0)); }
  }
  sim.u.rain.value = rainWas;
  state.ff = false; document.body.classList.remove('ff'); $('ff').textContent = 'Fast-forward 1,000 years'; bar.style.width = '0';
  toast(state.ffCancel ? 'Stopped' : 'A thousand years of weather');
  return done;
}
async function exportMap() {
  $('export').disabled = true;
  try {
    const st = await sim.read();
    const out = await heightmap(st, { preset: state.preset, seed: state.seed, seaLevel: state.sea, years: Math.round(sim.steps / STEPS_PER_YEAR) });
    download(out.png, 'erosion-heightmap.png'); download(out.json, 'erosion-heightmap.json');
    toast(`Heightmap ${N}² · ${st.min.toFixed(0)} to ${st.max.toFixed(0)}`);
    return out;
  } finally { $('export').disabled = false; }
}

// ---- frame
let time = 0, flowLoud = 0, hudT = 0, fps = 60;
function simulate(dt) {
  tools.update(dt);
  if (!state.ff) sim.step(STEPS[state.speed]);
}
function draw(dt) {
  time += dt; U.time.value = time;
  placeCamera();
  if (state.wipe) U.wipe.value = sat((state.px ?? window.innerWidth / 2) / window.innerWidth);
  if (state.wipe) $('wipe').style.left = (U.wipe.value * 100) + '%';
  sim.u.listen.value.set(cam.target.x, cam.target.z, Math.min(520, cam.dist * 0.35));
  sim.publish(state.wipe);
  water.update(camera, state.speed && !state.ff ? state.rain : (state.ff ? 0.3 : 0), tools.raining);
  pipeline.render();
}
function listen(dt) {
  if (!sim.probesReady) return;
  const p = sim.probes; let q = 0;
  for (let i = 4; i < p.length; i += 4) q += p[i];
  const loud = sat(Math.sqrt(q / 64) * 0.5 * Math.min(1.6, 900 / cam.dist)) * (state.speed ? 1 : 0.25);
  flowLoud += (loud - flowLoud) * Math.min(1, dt * 3);
  const rain = sat((state.speed ? state.rain * 0.9 : 0) + tools.raining * 0.8);
  sound.update(time, rain, flowLoud, tools.sculpting);
}
function hud(dt) {
  hudT += dt; if (hudT < 0.25) return; hudT = 0;
  $('year').textContent = 'year ' + Math.floor(sim.steps / STEPS_PER_YEAR).toLocaleString('en');
  $('statL').textContent = `${N}² cells · ${state.ff ? 'fast-forward' : state.speed ? STEPS[state.speed] + (state.speed === 1 ? ' step' : ' steps') + ' / frame' : 'paused'}`;
  $('fps').textContent = fps.toFixed(0) + ' fps';
}

applySettings(); setSun(state.tod); setTool('rain');
loadPreset(state.preset, state.seed);

let started = false, ready = false, frames = 0, lastT = performance.now();
function begin() {
  if (started || !ready) return; started = true;
  sound.start();
  $('title').classList.add('gone'); document.body.classList.remove('intro');
}
$('go').addEventListener('click', begin);
renderer.setAnimationLoop(() => {
  const now = performance.now(), raw = (now - lastT) / 1000; lastT = now;
  const dt = Math.min(raw, 0.05);
  if (raw > 0 && raw < 0.5) fps += (1 / raw - fps) * 0.05;
  simulate(dt); draw(dt); listen(dt); hud(dt);
  if (!ready && ++frames > 2) {
    ready = true;
    $('go').disabled = false; $('go').textContent = 'Begin the survey';
    $('title').classList.add('ready');
    if (qs.has('skip')) begin();
  }
});

// ---- for the preview card and for testing
window.__shot = async () => {
  sim.lightDirty = true; draw(0);
  const c = document.createElement('canvas'); c.width = 960; c.height = 540;
  const g = c.getContext('2d'), sw = canvas.width, sh = canvas.height, k = Math.max(960 / sw, 540 / sh);
  g.drawImage(canvas, (sw - 960 / k) / 2, (sh - 540 / k) / 2, 960 / k, 540 / k, 0, 0, 960, 540);
  return new Promise((res) => c.toBlob(res, 'image/jpeg', 0.9));
};
const gpu = () => device.queue.onSubmittedWorkDone();
window.__dbg = {
  sim, terrain, water, tools, state, cam, U, renderer, camera, sound, applySettings, setSun, setView, setTool, setSpeed, setWipe, loadPreset, fastForward, exportMap,
  // whole frames (sim at the current speed, then a render) at a fixed 1/60; resolves to GPU-complete ms per frame
  async run(seconds = 1) {
    const n = Math.max(1, Math.round(seconds * 60)), t0 = performance.now();
    for (let i = 0; i < n; i++) { simulate(1 / 60); draw(1 / 60); if (i % 3 === 2) await gpu(); }
    await gpu();
    return (performance.now() - t0) / n;
  },
  async steps(n = 1) {
    const t0 = performance.now();
    for (let done = 0; done < n;) { const k = Math.min(24, n - done); sim.step(k); done += k; await gpu(); }
    sim.lightDirty = true; draw(0); await gpu();
    return (performance.now() - t0) / n;
  },
  preset(name, seed = 1) { loadPreset(name, seed); draw(0); return name; },
  ui(on) { document.body.classList.toggle('shot', !on); },
  // pour `amount` world units of water (depth at the centre) at world x, z
  rain(x, z, amount = 2, radius = 40) { sim.brush(4, x, z, radius, amount); },
  brush(mode, x, z, radius, amount) { sim.brush(mode, x, z, radius, amount); },
  spring(x, z, rate = 0.6) { tools.addSpring(x, z, rate); },
  view(mode) { setView(typeof mode === 'number' ? mode : Math.max(0, VIEW_NAMES.indexOf(mode))); },
  camera(azDeg, elDeg, dist, tx, ty, tz) {
    cam.az = azDeg * Math.PI / 180; cam.el = elDeg * Math.PI / 180; if (dist) cam.dist = dist;
    if (tx !== undefined) cam.target.set(tx, ty ?? 20, tz ?? WORLD / 2);
    placeCamera();
  },
  set(key, value) { state[key] = value; applySettings(); if (key === 'tod') setSun(value); },
  async mass() { const st = await sim.read(); return { steps: sim.steps, water: st.water, suspended: st.suspended, soft: st.soft, rock: st.rock, solid: st.solid, min: st.min, max: st.max, wet: st.wetCells, bad: st.bad }; },
  async info() {
    const st = await sim.read();
    const t0 = performance.now(), n = 12;
    for (let i = 0; i < n; i++) { simulate(1 / 60); draw(1 / 60); if (i % 3 === 2) await gpu(); }
    await gpu();
    return { grid: N, steps: sim.steps, stepsPerFrame: STEPS[state.speed], water: st.water, suspended: st.suspended, soft: st.soft, rock: st.rock, solid: st.solid,
      minHeight: st.min, maxHeight: st.max, wetCells: st.wetCells, bad: st.bad, msPerFrame: (performance.now() - t0) / n, canvas: [canvas.width, canvas.height] };
  },
};
