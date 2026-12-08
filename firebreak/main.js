// Firebreak: the game. Renderer and camera, the afternoon's clock, wind and forecast, orders from the mouse,
// the town's fate read back from the GPU, the HUD, the after-action replay, and the test hooks.
import * as THREE from 'three/webgpu';
import { pass } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { N, CELL, WORLD, F, generate, heightAt } from './world.js?v=6';
import { FireSim, BN, BLK } from './sim.js?v=6';
import { Land, Trees, Houses, U } from './render.js?v=6';
import { Fx } from './fx.js?v=6';
import { Units, SPEC, MAX_SLOPE } from './units.js?v=6';
import { Sound } from './audio.js?v=6';
import { LEVELS, COACH, DAY_START, DAY_END } from './levels.js?v=6';

const $ = (id) => document.getElementById(id);
const qs = new URLSearchParams(location.search);
const sat = (x) => Math.min(1, Math.max(0, x));
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const hhmm = (t) => { const m = Math.max(0, Math.round(t)); return String(12 + Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const compass = (deg) => COMPASS[Math.round(((deg % 360) + 360) % 360 / 45) % 8];
const HA_PER_CELL = CELL * CELL / 10000;
const STEPS_PER_MIN = 10;           // simulation steps per game minute (one game minute per second at 1x)

function fail(msg) {
  $('title').classList.add('fail'); $('err').innerHTML = msg; $('loading').textContent = '';
  throw new Error('Firebreak: ' + msg.replace(/<[^>]+>/g, ''));
}
if (!navigator.gpu) fail('This fire is simulated with <b>WebGPU</b>, which this browser does not offer. Try a current Chrome, Edge or Safari on a recent machine.');

const canvas = $('scene');
const renderer = new THREE.WebGPURenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
try { await renderer.init(); } catch (e) { fail('WebGPU could not be started here (' + (e.message || e) + ').'); }
if (!renderer.backend.isWebGPUBackend) fail('This fire needs <b>WebGPU</b> compute shaders, and only WebGL is available here. Try a current Chrome, Edge or Safari.');
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
const device = renderer.backend.device;
window.__shaderErrors = [];
if (qs.has('dbgshaders')) {
  const csm = device.createShaderModule.bind(device);
  device.createShaderModule = (d) => { const m = csm(d); m.getCompilationInfo().then((ci) => { for (const msg of ci.messages) if (msg.type === 'error') window.__shaderErrors.push(msg.message + ' @' + msg.lineNum + ': ' + (d.code.split('\n')[msg.lineNum - 1] || '').trim()); }); return m; };
  const ccp = device.createComputePipeline.bind(device);
  device.createComputePipeline = (d) => { device.pushErrorScope('validation'); const p = ccp(d); device.popErrorScope().then((e) => { if (e) window.__shaderErrors.push((d.label || '') + ': ' + e.message.slice(0, 600)); }); return p; };
}
const QUALITY = qs.get('q') === 'low' ? 0.5 : 1;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, 1, 3, 60000);
const sim = new FireSim(renderer);
const land = new Land(renderer, sim);
const trees = new Trees(sim, land);
const houses = new Houses(sim, land);
scene.add(land.group, trees.mesh, houses.mesh);
const fx = new Fx(renderer, scene, sim, QUALITY);
const sound = new Sound();
const units = new Units(scene, sim, onUnitEvent);

const pipeline = new THREE.RenderPipeline(renderer);
const scenePass = pass(scene, camera, { samples: QUALITY < 1 ? 0 : 4 });
const sceneColor = scenePass.getTextureNode('output');
pipeline.outputNode = sceneColor.add(bloom(sceneColor, 0.22, 0.35, 1.6));

function resize() {
  const w = window.innerWidth || 1280, h = window.innerHeight || 720;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(4.2e6 / (w * h))));
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize); resize();

// ---------------------------------------------------------------- state
const SPEEDS = [0, 1, 2, 4];
const G = {
  levelIdx: 0, level: null, world: null, phase: 'intro', t: DAY_START, speed: 1, paused: false, overlay: 0, overlayOn: false,
  stepDebt: 0, hitStop: 0, shake: 0, housesLost: [], houseFire: [], greenTotal: 0, green: 0, burnt: 0, burning: 0, front: Infinity,
  spotEvents: [], events: [], snaps: [], lastSnapT: -99, warned: {}, coachStep: -1, coachT: 0, contained: 0, ignited: {}, score: 0,
};
const cam = { x: WORLD / 2, z: WORLD / 2, dist: 2000, az: 1.2, el: 0.95, tx: WORLD / 2, tz: WORLD / 2, tdist: 2000 };
let selected = null, drawing = null, previewPlan = null;
const best = JSON.parse(localStorage.getItem('firebreak.v1') || '{}');

// ---------------------------------------------------------------- wind, dryness, sun
function windAt(t) {
  const K = G.level.wind;
  let i = 0; while (i < K.length - 1 && K[i + 1].t <= t) i++;
  const a = K[i], b = K[Math.min(K.length - 1, i + 1)];
  // a change arrives over the 20 minutes before its forecast time
  const k = b === a ? 0 : sstep(b.t - 20, b.t, t);
  let dA = a.from, dB = b.from; if (dB - dA > 180) dB -= 360; if (dA - dB > 180) dB += 360;
  const gust = 1 + 0.12 * Math.sin(t * 0.9) * Math.sin(t * 0.37 + 1) * (1 + G.levelIdx * 0.3);
  const from = lerp(dA, dB, k) + 7 * Math.sin(t * 0.21) * (1 + G.levelIdx * 0.4);
  return { from, spd: lerp(a.spd, b.spd, k) * gust };
}
// the air is driest mid-afternoon, and the evening damp comes in after six
function dryAt(t) { return G.level.dry * (0.9 + 0.1 * Math.exp(-Math.pow((t - 210) / 80, 2))) * (1 - 0.6 * sstep(350, 420, t)); }
const toVec = (from) => { const b = from * Math.PI / 180; return [-Math.sin(b), Math.cos(b)]; };   // direction it blows towards (x, z)

const sunV = new THREE.Vector3(), c1 = new THREE.Color(), c2 = new THREE.Color();
function setSky(t) {
  const k = sat((t - 60) / 360);
  const bearing = (205 + 85 * k) * Math.PI / 180, el = (58 - 50 * Math.pow(k, 1.3)) * Math.PI / 180;
  sunV.set(Math.sin(bearing) * Math.cos(el), Math.sin(el), -Math.cos(bearing) * Math.cos(el)).normalize();
  if (U.sunDir.value.distanceTo(sunV) > 0.004 || land.lightDirty) { U.sunDir.value.copy(sunV); land.lightDirty = true; }
  const low = Math.pow(1 - Math.sin(el), 2.2), sm = G.smokeSm || 0;
  U.smoke.value = sm;
  U.sunColor.value.copy(c1.setRGB(1, 0.93, 0.82)).lerp(c2.setRGB(1, 0.5, 0.2), low).lerp(c2.setRGB(1, 0.45, 0.18), sm * 0.6).multiplyScalar(lerp(1.75, 1.55, low) * (1 - 0.22 * sm));
  U.skyTop.value.copy(c1.set('#3f6fae')).lerp(c2.set('#5b4f6a'), low).lerp(c2.set('#6a5040'), sm * 0.7);
  U.horizon.value.copy(c1.set('#c9c3b0')).lerp(c2.set('#e9a66c'), low).lerp(c2.set('#b4825a'), sm * 0.75);
  U.sky.value.copy(c1.set('#7d93ae')).lerp(c2.set('#9c8296'), low).lerp(c2.set('#8a6a52'), sm * 0.6).multiplyScalar(0.55);
  U.bounce.value.copy(c1.set('#6a5a40')).lerp(c2.set('#6a4030'), low).multiplyScalar(0.36);
  U.fog.value.copy(U.horizon.value).lerp(c2.set('#9a8068'), sm * 0.2);
  U.fogDensity.value = 0.00007 + sm * 0.00003;
  units.light.position.copy(sunV).multiplyScalar(1000).add(new THREE.Vector3(cam.x, 0, cam.z)); units.light.target.position.set(cam.x, 0, cam.z);
  units.light.color.copy(U.sunColor.value).multiplyScalar(0.5);
}

// ---------------------------------------------------------------- levels
function loadLevel(i) {
  G.run = (G.run || 0) + 1;                 // anything still scheduled for the last run checks this and drops out
  if (typeof replay !== 'undefined') { replay.playing = false; replay.i = 0; }
  G.levelIdx = i; G.level = LEVELS[i];
  const t0 = performance.now();
  const world = G.world = generate(G.level);
  G.level = { ...G.level, ignitions: world.ignitions };
  G.genMs = performance.now() - t0;
  sim.load(world); sim.stats.fill(0); land.load(world); trees.load(world, sim, QUALITY); houses.load(world, sim);
  units.load(world, G.level); fx.reset(); fx.setSources(new Float32Array(BN * BN * 4), BN);
  Object.assign(G, {
    phase: 'plan', t: DAY_START, speed: 1, paused: false, stepDebt: 0, hitStop: 0, shake: 0, housesLost: world.houses.map(() => null), houseFire: world.houses.map(() => false),
    greenTotal: 0, green: 0, burnt: 0, burning: 0, front: Infinity, spotEvents: [], events: [], snaps: [], lastSnapT: -99, warned: {}, contained: 0, ignited: {},
    coachStep: G.level.tutorial ? 0 : -1, coachT: DAY_START, score: 0, lastMask: null, smokeSm: 0, endT: null, firstReadDone: false, mapUsed: false,
  });
  setOverlay(false, true);
  // camera: behind the town, looking up the valley at the fire
  const H = world.houses, hx = H.reduce((s, h) => s + h.x, 0) / H.length, hz = H.reduce((s, h) => s + h.z, 0) / H.length;
  const ig = G.level.ignitions[0], fxp = ig.x * WORLD, fzp = ig.y * WORLD;
  G.town = [hx, hz];
  cam.tx = cam.x = (hx * 0.55 + fxp * 0.45); cam.tz = cam.z = (hz * 0.55 + fzp * 0.45);
  cam.az = Math.atan2(hz - fzp, hx - fxp); cam.el = 0.82; cam.tdist = cam.dist = Math.min(2600, Math.hypot(hx - fxp, hz - fzp) * 1.35 + 500);
  // the first fire is already burning when you arrive
  for (const [k, g] of G.level.ignitions.entries()) if (g.t <= DAY_START + 3) ignite(k, true);
  sim.applyOps(); sim.publish();
  buildBaseMap(); buildBrief(); buildHouses(); updateUnitCards();
  setSpeedIdx(1);
  document.body.classList.add('plan');
  $('lvname').textContent = `${i + 1} · ${G.level.name}`;
  $('phase').textContent = 'briefing';
  showCoach();
  land.lightDirty = true; setSky(G.t); land.updateLight();
  for (const l of fireLabels) l.el.remove(); fireLabels.length = 0;
  for (const [k, g] of G.level.ignitions.entries()) if (G.ignited[k]) addFireLabel(g);
  closeOverlays();
  sim.readStats();
}

function ignite(k, quiet) {
  const g = G.level.ignitions[k]; if (G.ignited[k]) return;
  G.ignited[k] = true;
  const x = g.x * WORLD, z = g.y * WORLD;
  sim.op(2, x - 4, z, x + 4, z, g.r * CELL + 2);
  // a fire found late has already had its head start by the time anyone reports it
  if (g.pre) { sim.applyOps(); sim.step(Math.round(g.pre * STEPS_PER_MIN)); }
  if (!quiet) {
    addFireLabel(g);
    toast('New fire', `Reported ${compass(Math.atan2(x - G.town[0], -(z - G.town[1])) * 180 / Math.PI)} of town at ${hhmm(G.t)}${g.pre ? `, already ${g.pre} minutes old` : ''}`, 'red');
    sound.warn(); logEvent('fire', `New fire reported`, x, z);
  }
}

function startPlay() {
  if (G.phase !== 'plan') return;
  G.phase = 'play'; document.body.classList.remove('plan');
  $('phase').textContent = 'on the fire line';
  sound.radio(); coachEvent('play');
}

// ---------------------------------------------------------------- camera
const tmpV = new THREE.Vector3();
function placeCamera(dt) {
  const k = 1 - Math.exp(-dt * 10);
  cam.x += (cam.tx - cam.x) * k; cam.z += (cam.tz - cam.z) * k; cam.dist += (cam.tdist - cam.dist) * k;
  const el = lerp(0.1, cam.el, sstep(40, 900, cam.dist));
  const ty = G.world ? heightAt(G.world, cam.x, cam.z) : 0;
  const ce = Math.cos(el);
  camera.position.set(cam.x + Math.cos(cam.az) * ce * cam.dist, ty + Math.sin(el) * cam.dist + 4, cam.z + Math.sin(cam.az) * ce * cam.dist);
  if (G.world) { const g = heightAt(G.world, camera.position.x, camera.position.z); if (camera.position.y < g + 6) camera.position.y = g + 6; }
  tmpV.set(cam.x, ty + Math.min(30, cam.dist * 0.05), cam.z);
  if (G.shake > 0.01) { const s = G.shake * Math.min(1, cam.dist / 300); camera.position.x += (Math.random() - 0.5) * s; camera.position.y += (Math.random() - 0.5) * s; tmpV.x += (Math.random() - 0.5) * s * 0.5; }
  camera.lookAt(tmpV);
  camera.near = Math.max(1, cam.dist * 0.004); camera.far = 40000; camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  land.sky.position.copy(camera.position);
}
function pan(dx, dy) {
  const k = cam.tdist * 0.0012, s = Math.sin(cam.az), c = Math.cos(cam.az);
  cam.tx += (-s * dx - c * dy) * k; cam.tz += (c * dx - s * dy) * k;
  cam.tx = Math.min(WORLD + 300, Math.max(-300, cam.tx)); cam.tz = Math.min(WORLD + 300, Math.max(-300, cam.tz));
}
function zoomAt(f, sx, sy) {
  const before = sx !== undefined ? pick(sx, sy) : null;
  cam.tdist = Math.min(3400, Math.max(28, cam.tdist * f));
  if (before) { cam.tx += (before[0] - cam.tx) * (1 - f) * 0.9; cam.tz += (before[1] - cam.tz) * (1 - f) * 0.9; }
}
function lookAt(x, z, dist) { cam.tx = x; cam.tz = z; if (dist) cam.tdist = dist; }

// ---------------------------------------------------------------- picking on the CPU heightfield
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
function pick(sx, sy) {
  if (!G.world) return null;
  ndc.set(sx / window.innerWidth * 2 - 1, -(sy / window.innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const o = ray.ray.origin, d = ray.ray.direction;
  let t = 0, prev = 0;
  for (let i = 0; i < 600; i++) {
    const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
    if (y < heightAt(G.world, x, z)) {
      let a = prev, b = t;
      for (let k = 0; k < 12; k++) { const m = (a + b) / 2; if (o.y + d.y * m < heightAt(G.world, o.x + d.x * m, o.z + d.z * m)) b = m; else a = m; }
      const px = o.x + d.x * b, pz = o.z + d.z * b;
      if (px < 0 || pz < 0 || px > WORLD || pz > WORLD) return null;
      return [px, pz];
    }
    prev = t; t += Math.max(2, t * 0.012);
    if (t > 20000) break;
  }
  return null;
}

// ---------------------------------------------------------------- input
const pointers = new Map(); let drag = null, downAt = null;
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('pointerdown', (e) => {
  firstClick(); canvas.focus();
  pointers.set(e.pointerId, [e.clientX, e.clientY]);
  try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* synthetic */ }
  downAt = [e.clientX, e.clientY];
  if (pointers.size > 1) { drag = 'pan'; drawing = null; previewPlan = null; return; }
  if (e.button === 2) drag = 'pan';
  else if (e.button === 1 || e.altKey) drag = 'orbit';
  else if (selected && (G.phase === 'plan' || G.phase === 'play')) {
    const p = pick(e.clientX, e.clientY);
    if (p) { drag = 'draw'; drawing = { kind: selected, mode: (e.shiftKey && selected === 'crew') ? 'burn' : 'cut', pts: [p] }; previewPlan = units.plan(drawing.kind, drawing.mode, drawing.pts); }
    else drag = 'pan';
  } else drag = 'pan';
  document.body.classList.toggle('panning', drag === 'pan');
});
canvas.addEventListener('pointermove', (e) => {
  const p0 = pointers.get(e.pointerId);
  const hit = pick(e.clientX, e.clientY);
  G.hover = hit;
  if (!p0) return;
  const dx = e.clientX - p0[0], dy = e.clientY - p0[1]; p0[0] = e.clientX; p0[1] = e.clientY;
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (G.pinch) zoomAt(G.pinch / d); G.pinch = d; pan(dx * 0.5, dy * 0.5); return;
  }
  if (drag === 'pan') pan(dx, dy);
  else if (drag === 'orbit') { cam.az += dx * 0.006; cam.el = Math.min(1.45, Math.max(0.12, cam.el + dy * 0.004)); }
  else if (drag === 'draw' && drawing && hit) {
    const last = drawing.pts[drawing.pts.length - 1];
    if (Math.hypot(hit[0] - last[0], hit[1] - last[1]) > 5) { drawing.pts.push(hit); previewPlan = units.plan(drawing.kind, drawing.mode, drawing.pts); }
  }
});
const pointerEnd = (e) => {
  pointers.delete(e.pointerId); G.pinch = 0;
  if (drag === 'draw' && drawing) {
    const moved = downAt ? Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) : 0;
    const mode = moved < 6 && drawing.kind !== 'bomber' ? 'move' : drawing.mode;
    issue(drawing.kind, mode, drawing.pts);
  }
  if (!pointers.size) { drag = null; drawing = null; previewPlan = null; document.body.classList.remove('panning'); }
};
canvas.addEventListener('pointerup', pointerEnd); canvas.addEventListener('pointercancel', pointerEnd);
canvas.addEventListener('wheel', (e) => { zoomAt(Math.exp(e.deltaY * 0.0012), e.clientX, e.clientY); e.preventDefault(); }, { passive: false });

function issue(kind, mode, pts) {
  if (kind === 'bomber' && G.t < (G.level.bomberAt || 0)) { toast('Bomber not available', `It is working another fire until ${hhmm(G.level.bomberAt)}.`, 'yel'); sound.deny(); return false; }
  const plan = units.plan(kind, mode, pts);
  if (kind === 'dozer' && !plan.ok) { toast('Too steep', 'The dozer cannot get there. Red is too steep for it.', 'yel'); sound.deny(); return false; }
  if (kind === 'dozer' && plan.steep.some((s) => s)) toast('Part of that line is too steep', 'The dozer will stop where it turns red.', 'yel');
  const ok = units.order(plan);
  if (ok) coachEvent('order:' + kind);
  return ok;
}

const keys = new Set();
window.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey) return;
  const k = e.key.toLowerCase();
  firstClick();
  keys.add(k);
  if (G.phase === 'intro') return;
  if (k === '1' || k === '2' || k === '3') select(['crew', 'dozer', 'bomber'][+k - 1], true);
  else if (k === ' ') { e.preventDefault(); if (G.phase === 'plan') startPlay(); else if (G.phase === 'play') setSpeedIdx(G.speed ? 0 : (G.lastSpeed || 1)); }
  else if (k === 'p') togglePause();
  else if (k === 'escape') { if (drawing) { drawing = null; previewPlan = null; drag = null; } else if ($('pause').classList.contains('on')) togglePause(); else if (selected) select(null); else if (G.phase === 'play' || G.phase === 'plan') togglePause(); }
  else if (k === 'r') { if (G.phase !== 'intro') { loadLevel(G.levelIdx); } }
  else if (k === 'n' && G.phase === 'won' && G.levelIdx < LEVELS.length - 1) loadLevel(G.levelIdx + 1);
  else if (k === 'f' || k === 'tab') { e.preventDefault(); setOverlay(!G.overlayOn); }
  else if (k === 'm') toggleMute();
  else if (k === ',') setSpeedIdx(Math.max(0, G.speed - 1));
  else if (k === '.') setSpeedIdx(Math.min(3, G.speed + 1));
  else if ((k === 'x' || k === 'delete' || k === 'backspace') && selected) { units.cancel(selected); sound.click(); }
  else if (k === 'c' && selected) { const u = units.by[selected]; lookAt(u.x, u.z); }
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
function keyPan(dt) {
  const s = 900 * dt;
  let dx = 0, dy = 0;
  if (keys.has('w') || keys.has('arrowup')) dy += s; if (keys.has('s') || keys.has('arrowdown')) dy -= s;
  if (keys.has('a') || keys.has('arrowleft')) dx += s; if (keys.has('d') || keys.has('arrowright')) dx -= s;
  if (dx || dy) pan(dx, dy);
  if (keys.has('q')) cam.az -= dt * 1.4; if (keys.has('e')) cam.az += dt * 1.4;
  if (keys.has('z')) cam.el = Math.min(1.45, cam.el + dt * 0.8); if (keys.has('x') && !selected) cam.el = Math.max(0.12, cam.el - dt * 0.8);
}

function select(kind, fromKey) {
  if (kind && selected === kind && fromKey) { const u = units.by[kind]; lookAt(u.x, u.z); }
  selected = kind;
  document.body.classList.toggle('drawing', !!kind);
  updateUnitCards(); sound.click();
}
function setSpeedIdx(i) {
  if (G.speed) G.lastSpeed = G.speed;
  G.speed = i;
  document.querySelectorAll('#speeds button').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.s === SPEEDS[i]));
}
function setOverlay(on, silent) {
  G.overlayOn = on; $('mapbtn').setAttribute('aria-pressed', on);
  if (on && !silent) { coachEvent('map'); G.mapUsed = true; }
  if (!silent) sound.click();
}
function toggleMute() { sound.setMuted(!sound.muted); $('mutebtn').textContent = sound.muted ? 'Sound off' : 'Sound on'; }
function togglePause() {
  if (G.phase !== 'play' && G.phase !== 'plan') return;
  G.paused = !G.paused; $('pause').classList.toggle('on', G.paused);
}
document.querySelectorAll('#speeds button').forEach((b) => b.addEventListener('click', () => setSpeedIdx(SPEEDS.indexOf(+b.dataset.s))));
$('mapbtn').addEventListener('click', () => setOverlay(!G.overlayOn));
$('startbtn').addEventListener('click', startPlay);
$('resume').addEventListener('click', togglePause);
$('restart').addEventListener('click', () => loadLevel(G.levelIdx));
$('tolevels').addEventListener('click', showTitle);
$('mutebtn').addEventListener('click', toggleMute);
$('eretry').addEventListener('click', () => loadLevel(G.levelIdx));
$('enext').addEventListener('click', () => loadLevel(Math.min(LEVELS.length - 1, G.levelIdx + 1)));
$('elevels').addEventListener('click', showTitle);
$('mini').addEventListener('pointerdown', (e) => {
  const r = e.target.getBoundingClientRect();
  const [x, z] = mmToWorld((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
  lookAt(x, z);
});

let audioStarted = false;
function firstClick() { if (!audioStarted) { audioStarted = true; sound.start(); } }

// ---------------------------------------------------------------- unit events: toasts, sound, the log
function onUnitEvent(type, d) {
  const u = d.u, nm = u.spec.name;
  if (type === 'order') { sound.radio(u.id === 'bomber' ? 0.8 : u.id === 'dozer' ? 0.9 : 1); }
  else if (type === 'refused') { toast(nm, 'Cannot: ' + d.why, 'yel'); sound.deny(); }
  else if (type === 'steep') { toast(nm + ' stopped', d.short ? 'Too steep to go on. The line ends here.' : 'Too steep for the dozer here.', 'yel'); sound.deny(); }
  else if (type === 'retreat') { toast(nm + ' pulling back', 'Fire too close. Order dropped.', 'yel'); sound.radio(1.2); }
  else if (type === 'burnover') { toast('Burnover!', `The ${nm.toLowerCase()} was caught by the fire. Out for 40 minutes.`, 'red'); sound.lose(); G.shake = 6; logEvent('burnover', `${nm} caught by the fire`, u.x, u.z); }
  else if (type === 'drop') { sound.whoosh(); G.shake = Math.max(G.shake, 2.5); G.hitStop = 0.08; logEvent('drop', 'Water drop', u.x, u.z); }
  else if (type === 'done') { sound.radio(1.1); }
  else if (type === 'start' && u.order && u.order.mode === 'burn') sound.ignite();
  else if (type === 'back') toast(nm + ' back', 'Ready for orders.', '');
}
function logEvent(kind, text, x, z) { G.events.push({ t: G.t, kind, text, x, z }); }

// ---------------------------------------------------------------- statistics from the GPU: the town, the front, the score
function processStats(st) {
  if (!G.world || !st) return;
  const world = G.world, NB = BN * BN;
  let burning = 0, burnt = 0, green = 0;
  const mask = new Uint8Array(NB);
  for (let k = 0; k < NB; k++) {
    const b = st[k * 4], bt = st[k * 4 + 2], gr = st[k * 4 + 3];
    burning += b; burnt += bt; green += gr;
    mask[k] = b > 0 ? 2 : (bt > 6 ? 1 : 0);
  }
  if (!G.firstReadDone) { G.greenTotal = green + burnt; G.firstReadDone = true; }
  G.burning = burning; G.burnt = burnt; G.green = green;
  fx.setSources(st, BN);
  // houses
  let lostNow = 0;
  world.houses.forEach((h, k) => {
    const o = (NB + k) * 4, fuel = st[o], fire = st[o + 1], z = st[o + 2];
    G.houseFire[k] = fire > 0.03;
    if (G.housesLost[k] === null && z >= 1 && fuel < 0.72) {
      G.housesLost[k] = G.t; lostNow++;
      logEvent('house', 'House lost', h.x, h.z);
    }
  });
  if (lostNow && G.phase === 'play') {
    const n = G.housesLost.filter((x) => x !== null).length;
    toast(lostNow > 1 ? `${lostNow} houses lost` : 'House lost', `${world.houses.length - n} of ${world.houses.length} still standing`, 'red');
    sound.bell(); G.shake = 5; G.hitStop = 0.14;
  }
  // the front: nearest burning block to a standing house
  let front = Infinity;
  for (let k = 0; k < NB; k++) {
    if (!st[k * 4]) continue;
    const bx = ((k % BN) + 0.5) * BLK * CELL, bz = (Math.floor(k / BN) + 0.5) * BLK * CELL;
    world.houses.forEach((h, i) => { if (G.housesLost[i] === null) { const d = Math.hypot(bx - h.x, bz - h.z); if (d < front) front = d; } });
  }
  G.front = front;
  // spot fires: a block alight with nothing burning or burnt anywhere near it a moment ago
  if (G.lastMask && G.t > DAY_START + 4) {
    for (let k = 0; k < NB; k++) {
      if (mask[k] !== 2 || G.lastMask[k]) continue;
      const bi = k % BN, bj = Math.floor(k / BN); let near = false;
      for (let dj = -3; dj <= 3 && !near; dj++) for (let di = -3; di <= 3; di++) { const i = bi + di, j = bj + dj; if (i >= 0 && j >= 0 && i < BN && j < BN && G.lastMask[j * BN + i]) { near = true; break; } }
      const x = (bi + 0.5) * BLK * CELL, z = (bj + 0.5) * BLK * CELL;
      if (!near && G.level.ignitions.some((g) => G.t - g.t < 6 && Math.hypot(g.x * WORLD - x, g.y * WORLD - z) < 160)) near = true; // a new strike, not a spot
      if (!near) {
        if (!G.spotEvents.some((s) => Math.hypot(s.x - x, s.z - z) < 120 && G.t - s.t < 10)) {
          G.spotEvents.push({ t: G.t, x, z });
          logEvent('spot', 'Spot fire: embers landed ahead of the front', x, z);
          if (G.phase === 'play') { toast('Spot fire', 'Embers have started a new fire ahead of the front.', 'red'); sound.warn(); addFireLabel({ x: x / WORLD, y: z / WORLD }, 'Spot fire'); }
        }
      }
    }
  }
  G.lastMask = mask;
  // a picture for the replay every few minutes
  if (G.t - G.lastSnapT >= 3 || G.phase !== 'play') {
    G.lastSnapT = G.t;
    G.snaps.push({ t: G.t, mask, lost: G.housesLost.slice(), units: units.list.map((u) => [u.x, u.z]) });
  }
  // out?
  const allLit = G.level.ignitions.every((g, k) => G.ignited[k]);
  if (G.phase === 'play' && burning === 0 && allLit && G.t > DAY_START + 10) { if (++G.contained >= 3) endGame('won', 'contained'); }
  else G.contained = 0;
  // lost?
  const lost = G.housesLost.filter((x) => x !== null).length;
  if (G.phase === 'play' && lost > Math.floor(world.houses.length * G.level.loseFrac)) endGame('lost');
  G.smokeTarget = sat(burning / 7000) * 0.8;
  G.score = scoreOf().total;
  // the ear: fire near the camera's target
  let near = 0; const R = Math.max(150, cam.dist * 0.6);
  for (let k = 0; k < NB; k++) { const b = st[k * 4]; if (!b) continue; const bx = ((k % BN) + 0.5) * BLK * CELL, bz = (Math.floor(k / BN) + 0.5) * BLK * CELL; const d = Math.hypot(bx - cam.x, bz - cam.z); if (d < R * 2) near += b * Math.max(0, 1 - d / (R * 2)); }
  G.fireNear = sat(near / 220) * sat(900 / Math.max(cam.dist, 100) * 0.9);
}

function scoreOf() {
  const n = G.world.houses.length, lost = G.housesLost.filter((x) => x !== null).length, saved = n - lost;
  const ha = G.burnt * HA_PER_CELL, total = G.greenTotal * HA_PER_CELL, haSaved = Math.max(0, total - ha);
  const b = units.by.bomber;
  const parts = { houses: saved * 100, land: Math.round(haSaved * 2), drops: (b.drops || 0) * 25, contain: 0, burnovers: -units.burnovers * 250 };
  if (G.endReason === 'contained') parts.contain = 300 + Math.round((DAY_END - G.t) * 2);
  const totalScore = Math.max(0, parts.houses + parts.land + parts.drops + parts.contain + parts.burnovers);
  return { ...parts, total: totalScore, saved, lost, n, ha, haTotal: total };
}

function endGame(result, reason) {
  if (G.phase !== 'play') return;
  G.phase = result; G.endReason = reason || (result === 'won' ? 'evening' : 'town');
  G.endT = G.t; G.endReal = 0;
  if (result === 'won') { sound.win(); toast(reason === 'contained' ? 'Fire out' : 'The evening damp', reason === 'contained' ? 'The fire is out. Well held.' : 'The fire lies down for the night.', 'blue'); }
  else { sound.lose(); toast('The town is burning', 'Too many houses lost.', 'red'); G.shake = 8; lookAt(G.town[0], G.town[1], 700); }
  $('phase').textContent = result === 'won' ? 'held' : 'lost';
  G.snaps.push({ t: G.t, mask: G.lastMask, lost: G.housesLost.slice(), units: units.list.map((u) => [u.x, u.z]) });
  const s = scoreOf();
  const stars = result !== 'won' ? 0 : (s.lost === 0 && s.ha < s.haTotal * 0.15 ? 3 : (s.lost <= Math.floor(s.n * 0.1) ? 2 : 1));
  G.final = { ...s, stars };
  const id = G.level.id, prev = best[id] || { score: 0, stars: 0 };
  G.newBest = s.total > prev.score && result === 'won';
  if (result === 'won') { best[id] = { score: Math.max(prev.score, s.total), stars: Math.max(prev.stars, stars) }; localStorage.setItem('firebreak.v1', JSON.stringify(best)); }
  const run = G.run;
  setTimeout(() => { if (G.run === run && (G.phase === 'won' || G.phase === 'lost')) showEnd(); }, qs.has('fastend') ? 0 : 2200);
}

// ---------------------------------------------------------------- the game step (game time)
function gameStep(dtReal) {
  if (!G.world) return 0;
  let gdt = 0;
  if (G.phase === 'play' && !G.paused) {
    if (G.hitStop > 0) G.hitStop -= dtReal;
    else gdt = dtReal * SPEEDS[G.speed];
  }
  if (G.phase === 'won' || G.phase === 'lost') gdt = dtReal * 0.6;      // the scene keeps living under the end card
  const tPrev = G.t;
  if (G.phase === 'play') G.t = Math.min(DAY_END, G.t + gdt);
  // wind and air
  const w = windAt(G.t), wv = toVec(w.from);
  sim.setWind(wv[0], wv[1], w.spd);
  sim.u.dry.value = dryAt(G.t);
  sim.u.spotP.value = 0.0003 * G.level.spot * w.spd * w.spd;
  sim.u.evap.value = 0.0035;
  units.wind = wv;
  G.wind = w; G.windVec = wv;
  if (G.phase === 'play') {
    G.level.ignitions.forEach((g, k) => { if (!G.ignited[k] && G.t >= g.t) ignite(k); });
    forecastWarnings();
    units.busy = G.t < (G.level.bomberAt || 0) ? `On another fire until ${hhmm(G.level.bomberAt)}` : null;
    units.update(gdt, sim.stats);
    if (G.t >= DAY_END && tPrev < DAY_END) endGame('won', 'evening');
  }
  sim.applyOps();
  G.stepDebt += gdt * STEPS_PER_MIN;
  const n = Math.min(14, Math.floor(G.stepDebt));
  G.stepDebt -= n; if (G.stepDebt > 14) G.stepDebt = 0;
  if (n) sim.step(n);
  coachTick();
  return gdt;
}

function forecastWarnings() {
  G.level.wind.forEach((k, i) => {
    if (i === 0 || G.warned[i]) return;
    const prev = G.level.wind[i - 1];
    const turn = Math.abs(((k.from - prev.from + 540) % 360) - 180), rise = k.spd - prev.spd;
    if (turn < 25 && rise < 0.1) return;
    if (G.t >= k.t - 45) {
      G.warned[i] = true;
      const msg = `Forecast: wind ${turn >= 25 ? 'swings to ' + compass(k.from) : 'picks up'} at ${hhmm(k.t)}, ${Math.round(k.spd * 60)} km/h`;
      const el = $('warn'); el.textContent = '⚠ ' + msg; el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
      clearTimeout(G.warnTimer); G.warnTimer = setTimeout(() => el.classList.remove('on'), 14000);
      sound.warn(); logEvent('wind', msg);
    }
  });
}

// ---------------------------------------------------------------- tutorial
function showCoach() {
  const el = $('coach');
  if (G.coachStep < 0 || G.coachStep >= COACH.length) { el.classList.remove('on'); return; }
  el.innerHTML = `<span class="n">${G.coachStep + 1}/${COACH.length}</span>` + COACH[G.coachStep].text;
  el.classList.add('on');
}
function coachEvent(ev) {
  if (G.coachStep < 0 || G.coachStep >= COACH.length) return;
  const st = COACH[G.coachStep];
  if (st.until === ev) advanceCoach();
}
function advanceCoach() { G.coachStep++; G.coachT = G.t; showCoach(); sound.click(); }
function coachTick() {
  if (G.coachStep < 0 || G.coachStep >= COACH.length) return;
  const st = COACH[G.coachStep];
  if (st.until.startsWith('time:') && G.t - G.coachT >= +st.until.slice(5)) advanceCoach();
}

// ---------------------------------------------------------------- HUD
let toastTimer = 0;
function toast(head, body, cls = '') {
  const t = $('toast'); t.firstElementChild.textContent = head; t.firstElementChild.className = cls; t.lastElementChild.textContent = body || '';
  t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 2800);
}
function buildBrief() {
  const L = G.level, n = G.world.houses.length;
  $('bname').textContent = L.name; $('bsub').textContent = L.sub;
  const keep = n - Math.floor(n * L.loseFrac);
  const rows = [['Houses to keep', `${keep} of ${n}`], ['Water drops', L.bomberAt ? `${L.drops}, from ${hhmm(L.bomberAt)}` : L.drops], ['Hold until', '19:00']];
  L.wind.forEach((k, i) => { if (i < L.wind.length - 1) rows.push([`Wind ${hhmm(k.t)}`, `${compass(k.from)} ${Math.round(k.spd * 60)} km/h`]); });
  if (L.ignitions.length > 1) rows.push(['Further strikes', 'forecast']);
  $('btab').innerHTML = rows.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('');
}
function buildHouses() {
  const n = G.world.houses.length, lim = n - Math.floor(n * G.level.loseFrac);
  let h = '';
  for (let k = 0; k < n; k++) { if (k === lim) h += '<i class="line" title="Lose this many and the town is lost"></i>'; h += '<i></i>'; }
  $('houses').innerHTML = h;
}
const unitCards = {};
(function buildUnitCards() {
  for (const id of ['crew', 'dozer', 'bomber']) {
    const s = SPEC[id], el = document.createElement('div');
    el.className = 'unit card';
    el.innerHTML = `<div class="sw" style="background:${s.color}"></div><div class="top"><span class="key">${s.key}</span><span class="nm">${s.name}</span></div><div class="st"></div>${id === 'bomber' ? '<div class="pips"></div>' : ''}`;
    el.addEventListener('click', () => { firstClick(); select(selected === id ? null : id, false); });
    $('units').appendChild(el); unitCards[id] = el;
    const lab = document.createElement('div'); lab.className = 'lab'; lab.textContent = s.name;
    lab.style.borderBottomColor = s.color;
    lab.addEventListener('pointerdown', (e) => { e.stopPropagation(); firstClick(); select(id, false); });
    $('labels').appendChild(lab); unitCards[id + 'Lab'] = lab;
  }
})();
function updateUnitCards() {
  for (const u of units.list) {
    const el = unitCards[u.id];
    el.classList.toggle('sel', selected === u.id);
    el.classList.toggle('alarm', u.state === 'down' || u.state === 'retreat');
    el.querySelector('.st').textContent = u.status || '';
    if (u.id === 'bomber') {
      const pips = el.querySelector('.pips'), n = G.level ? G.level.drops : 0;
      if (pips.childElementCount !== n) pips.innerHTML = '<i></i>'.repeat(n);
      [...pips.children].forEach((p, i) => p.classList.toggle('used', i >= u.drops));
    }
    unitCards[u.id + 'Lab'].classList.toggle('sel', selected === u.id);
  }
}
const fireLabels = [];
function addFireLabel(g, text = 'Fire') {
  const el = document.createElement('div'); el.className = 'lab fire'; el.textContent = text;
  $('labels').appendChild(el);
  fireLabels.push({ el, x: g.x * WORLD, z: g.y * WORLD, born: performance.now() });
}
const proj = new THREE.Vector3();
function placeLabels() {
  const W = window.innerWidth, H = window.innerHeight;
  const put = (el, x, y, z) => {
    proj.set(x, y, z).project(camera);
    if (proj.z > 1 || proj.x < -1.1 || proj.x > 1.1 || proj.y < -1.1 || proj.y > 1.1) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    el.style.left = ((proj.x * 0.5 + 0.5) * W).toFixed(1) + 'px'; el.style.top = ((-proj.y * 0.5 + 0.5) * H - 12).toFixed(1) + 'px';
  };
  for (const u of units.list) {
    const lab = unitCards[u.id + 'Lab'];
    const y = u.id === 'bomber' ? u.y + 12 : heightAt(G.world, u.x, u.z) + 4 * Math.min(4, Math.max(1, cam.dist / 450));
    put(lab, u.x, y, u.z);
    lab.textContent = u.spec.name + (u.state === 'down' ? ' ✕' : u.state === 'work' ? ' ▸' : '');
  }
  const now = performance.now();
  for (let i = fireLabels.length - 1; i >= 0; i--) {
    const f = fireLabels[i];
    if (now - f.born > 30000 && G.phase === 'play') { f.el.remove(); fireLabels.splice(i, 1); continue; }
    put(f.el, f.x, heightAt(G.world, f.x, f.z) + 30, f.z);
  }
}

// forecast strip
const fcv = $('fc'), fcx = fcv.getContext('2d');
function drawForecast() {
  const W = fcv.width, H = fcv.height, L = G.level; if (!L) return;
  fcx.clearRect(0, 0, W, H);
  const x0 = 18, x1 = W - 18, tx = (t) => x0 + (x1 - x0) * (t - DAY_START) / (DAY_END - DAY_START);
  fcx.fillStyle = 'rgba(31,27,23,.06)'; fcx.fillRect(x0, 20, x1 - x0, 64);
  // wind strength as a band
  fcx.beginPath(); fcx.moveTo(x0, 84);
  for (let t = DAY_START; t <= DAY_END; t += 3) { const w = windAtRaw(t); fcx.lineTo(tx(t), 84 - w.spd * 60); }
  fcx.lineTo(x1, 84); fcx.closePath(); fcx.fillStyle = 'rgba(255,106,19,.22)'; fcx.fill();
  // past
  fcx.fillStyle = 'rgba(31,27,23,.12)'; fcx.fillRect(x0, 20, tx(G.t) - x0, 64);
  // hours
  fcx.fillStyle = '#1f1b17'; fcx.font = '600 17px ui-monospace, Menlo, monospace'; fcx.textAlign = 'center';
  for (let h = 1; h <= 7; h++) { const x = tx(h * 60); fcx.fillRect(x - 0.75, 84, 1.5, 8); fcx.fillText(String(12 + h), x, 112); }
  // keyframes
  L.wind.forEach((k, i) => {
    if (i === L.wind.length - 1) return;
    const x = Math.max(x0 + 16, Math.min(x1 - 16, tx(k.t)));
    const [vx, vz] = toVec(k.from), a = Math.atan2(vz, vx);
    const soon = k.t > G.t && k.t - G.t < 45;
    fcx.save(); fcx.translate(x, 44); fcx.rotate(a);
    fcx.fillStyle = soon ? '#c8321e' : '#1f1b17';
    fcx.beginPath(); fcx.moveTo(14, 0); fcx.lineTo(-4, -8); fcx.lineTo(-1, 0); fcx.lineTo(-4, 8); fcx.closePath(); fcx.fill();
    fcx.fillRect(-14, -2, 12, 4);
    fcx.restore();
    fcx.fillStyle = soon ? '#c8321e' : '#1f1b17';
    fcx.font = '700 15px ui-monospace, Menlo, monospace';
    fcx.fillText(`${compass(k.from)} ${Math.round(k.spd * 60)}`, x, 78);
  });
  // now
  const xn = tx(G.t);
  fcx.fillStyle = '#ff6a13'; fcx.fillRect(xn - 2, 14, 4, 78);
  fcx.beginPath(); fcx.moveTo(xn - 8, 10); fcx.lineTo(xn + 8, 10); fcx.lineTo(xn, 20); fcx.fill();
  fcx.textAlign = 'left'; fcx.fillStyle = 'rgba(31,27,23,.6)'; fcx.font = '600 14px Avenir Next, Helvetica, sans-serif';
  fcx.fillText('WIND FORECAST  (km/h)', x0, 14);
}
function windAtRaw(t) { const s = G.levelIdx; const w = windAt(t); return w; }

// minimap
const mini = $('mini'), mctx = mini.getContext('2d');
let baseMap = null;
const mmToWorld = (u, v) => [u * WORLD, v * WORLD];
function buildBaseMap() {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d'), img = g.createImageData(S, S), w = G.world;
  const COL = { [F.NONE]: [214, 204, 182], [F.GRASS]: [226, 212, 156], [F.SHRUB]: [186, 190, 126], [F.FOREST]: [112, 152, 92], [F.HOUSE]: [60, 50, 44], [F.RIPARIAN]: [143, 190, 134], [F.WATER]: [90, 167, 201], [F.ROAD]: [160, 150, 136], [F.ROCK]: [205, 195, 178], [F.GARDEN]: [170, 200, 138] };
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const ci = Math.floor(i * N / S), cj = Math.floor(j * N / S), k = cj * N + ci;
    const t = w.type[k], col = COL[t];
    const hL = w.height[cj * N + Math.max(0, ci - 2)], hR = w.height[cj * N + Math.min(N - 1, ci + 2)], hU = w.height[Math.max(0, cj - 2) * N + ci];
    const shade = Math.max(0.6, Math.min(1.25, 1 + (hL - hR) * 0.02 + (hU - w.height[k]) * 0.02));
    const o = (j * S + i) * 4;
    img.data[o] = col[0] * shade; img.data[o + 1] = col[1] * shade; img.data[o + 2] = col[2] * shade; img.data[o + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  baseMap = c;
}
function drawMinimap(target, ctx, Wpx, snap) {
  const S = Wpx, st = sim.stats;
  ctx.drawImage(baseMap, 0, 0, S, S);
  const cs = S / BN;
  const mask = snap ? snap.mask : null;
  for (let k = 0; k < BN * BN; k++) {
    const i = k % BN, j = Math.floor(k / BN);
    let m;
    if (mask) m = mask[k]; else { const b = st[k * 4], bt = st[k * 4 + 2]; m = b > 0 ? 2 : bt > 6 ? 1 : 0; if (m === 1 && bt < 40) m = 1.5; }
    if (!m) continue;
    ctx.fillStyle = m === 2 ? 'rgba(235,40,10,.95)' : m === 1.5 ? 'rgba(40,32,28,.55)' : 'rgba(30,25,22,.78)';
    ctx.fillRect(i * cs, j * cs, cs + 0.5, cs + 0.5);
  }
  const lost = snap ? snap.lost : G.housesLost;
  G.world.houses.forEach((h, k) => {
    ctx.fillStyle = lost[k] !== null ? '#111' : (!snap && G.houseFire[k] ? '#ff6a13' : '#fff');
    ctx.strokeStyle = '#111'; ctx.lineWidth = 1;
    const x = h.x / WORLD * S, y = h.z / WORLD * S, r = S / 130;
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r); ctx.strokeRect(x - r, y - r, 2 * r, 2 * r);
  });
  const ul = snap ? snap.units : units.list.map((u) => [u.x, u.z]);
  units.list.forEach((u, i) => {
    const [x, z] = ul[i];
    ctx.fillStyle = u.spec.color; ctx.strokeStyle = '#111'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(x / WORLD * S, z / WORLD * S, S / 70, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  });
}
function drawMini() {
  if (!G.world || !baseMap) return;
  const S = mini.width;
  drawMinimap(mini, mctx, S, null);
  // orders
  for (const u of units.list) {
    const o = u.order; if (!o || !o.pts || o.pts.length < 2) continue;
    mctx.strokeStyle = o.mode === 'burn' ? '#ff3b1a' : u.spec.color; mctx.lineWidth = u.id === 'bomber' ? 6 : 3;
    mctx.beginPath(); o.pts.forEach((p, i) => (i ? mctx.lineTo(p[0] / WORLD * S, p[1] / WORLD * S) : mctx.moveTo(p[0] / WORLD * S, p[1] / WORLD * S))); mctx.stroke();
  }
  // where the camera is looking
  mctx.strokeStyle = 'rgba(31,27,23,.9)'; mctx.lineWidth = 2;
  const r = Math.min(S, cam.dist / WORLD * S * 0.8);
  mctx.save(); mctx.translate(cam.x / WORLD * S, cam.z / WORLD * S); mctx.rotate(cam.az + Math.PI / 2);
  mctx.strokeRect(-r * camera.aspect * 0.5, -r * 0.5, r * camera.aspect, r); mctx.restore();
  // wind
  const [vx, vz] = G.windVec || [1, 0];
  mctx.save(); mctx.translate(S - 34, 34); mctx.fillStyle = 'rgba(239,230,210,.9)'; mctx.beginPath(); mctx.arc(0, 0, 26, 0, Math.PI * 2); mctx.fill();
  mctx.strokeStyle = '#1f1b17'; mctx.lineWidth = 2; mctx.stroke();
  mctx.rotate(Math.atan2(vz, vx)); mctx.fillStyle = '#c8321e';
  mctx.beginPath(); mctx.moveTo(20, 0); mctx.lineTo(-6, -11); mctx.lineTo(-1, 0); mctx.lineTo(-6, 11); mctx.closePath(); mctx.fill(); mctx.fillRect(-20, -3, 16, 6);
  mctx.restore();
  mctx.fillStyle = '#1f1b17'; mctx.font = '700 16px ui-monospace, Menlo, monospace'; mctx.fillText('N', S - 39, 76);
}

let hudT = 0;
function hud(dt) {
  hudT += dt; if (hudT < 0.2) return; hudT = 0;
  if (!G.world) return;
  $('time').textContent = hhmm(G.t);
  const w = G.wind || { from: 0, spd: 0 };
  $('windtxt').textContent = `Wind ${compass(w.from)} ${Math.round(w.spd * 60)} km/h`;
  const n = G.world.houses.length, lost = G.housesLost.filter((x) => x !== null).length;
  $('hcount').textContent = `${n - lost} / ${n}`;
  const hs = $('houses').querySelectorAll('i:not(.line)');
  hs.forEach((el, k) => { el.className = G.housesLost[k] !== null ? 'lost' : G.houseFire[k] ? 'burning' : ''; });
  $('ha').textContent = `${(G.burnt * HA_PER_CELL).toFixed(1)} ha`;
  const f = G.front;
  $('front').textContent = f === Infinity ? (G.burning ? '–' : 'out') : f < 60 ? 'IN TOWN' : `${Math.round(f / 10) * 10} m from town`;
  $('front').classList.toggle('danger', f < 350);
  $('scoreNow').textContent = G.score;
  updateUnitCards(); drawForecast(); drawMini();
}

// ---------------------------------------------------------------- end screen and replay
function showEnd() {
  const s = G.final, won = G.phase === 'won';
  $('etitle').className = won ? 'won' : 'lost';
  $('etitle').innerHTML = (won ? (G.endReason === 'contained' ? 'Fire out' : 'Town held') : 'Town lost') + `<small>${G.level.name} · ${hhmm(G.endT)}${G.newBest ? ' · new best!' : ''}</small>`;
  const rows = [
    [`Houses standing (${s.saved} of ${s.n})`, s.houses],
    [`Land not burnt (${(s.haTotal - s.ha).toFixed(0)} of ${s.haTotal.toFixed(0)} ha)`, s.land],
    [`Water drops unused (${units.by.bomber.drops})`, s.drops],
  ];
  if (s.contain) rows.push(['Fire put out early', s.contain]);
  if (s.burnovers) rows.push([`Burnovers (${units.burnovers})`, s.burnovers]);
  rows.push(['Score', won ? s.total : '–']);
  $('etab').innerHTML = rows.map((r, i) => `<tr class="${i === rows.length - 1 ? 'total' : ''}"><td>${r[0]}</td><td>${r[1]}</td></tr>`).join('');
  $('estars').innerHTML = won ? '★'.repeat(s.stars) + '<s>' + '★'.repeat(3 - s.stars) + '</s>' : '';
  $('why').innerHTML = whyText(won, s);
  $('events').innerHTML = G.events.filter((e) => e.kind !== 'drop').slice(0, 40).map((e) => `<li><b>${hhmm(e.t)}</b>${e.text}</li>`).join('') || '<li>A quiet afternoon.</li>';
  $('enext').style.display = won && G.levelIdx < LEVELS.length - 1 ? '' : 'none';
  $('end').classList.add('on');
  replay.i = G.snaps.length - 1; replay.playing = true; replay.i = 0; $('rslider').max = G.snaps.length - 1;
}
function whyText(won, s) {
  const lostT = G.housesLost.filter((x) => x !== null).sort((a, b) => a - b);
  const spots = G.spotEvents.filter((e) => Math.hypot(e.x - G.town[0], e.z - G.town[1]) < 500);
  const dirTo = (x, z) => compass(Math.atan2(x - G.town[0], -(z - G.town[1])) * 180 / Math.PI);
  if (!won) {
    const first = lostT[0];
    const hk = G.housesLost.indexOf(first), h = G.world.houses[hk];
    const snap = G.snaps.filter((p) => p.t <= first).pop() || G.snaps[G.snaps.length - 1];
    let from = '';
    if (snap && snap.mask) {
      let bx = 0, bz = 0, bn = 0;
      for (let k = 0; k < BN * BN; k++) if (snap.mask[k]) { const x = ((k % BN) + 0.5) * BLK * CELL, z = (Math.floor(k / BN) + 0.5) * BLK * CELL; const d = Math.hypot(x - h.x, z - h.z); if (d < 400) { bx += x / (d + 30); bz += z / (d + 30); bn += 1 / (d + 30); } }
      if (bn) from = dirTo(bx / bn, bz / bn);
    }
    const shift = G.level.wind.find((k, i) => i > 0 && k.t <= first && Math.abs(((k.from - G.level.wind[i - 1].from + 540) % 360) - 180) > 25);
    let why = `<b>Why:</b> the first house went at ${hhmm(first)}${from ? `, with the fire coming in from the ${from}` : ''}.`;
    if (spots.length && spots[0].t <= first) why += ` Embers jumped ahead of the front and started a spot fire near town at ${hhmm(spots[0].t)}; breaks do not stop sparks, only water and people on the spot do.`;
    else if (shift) why += ` The wind swung to the ${compass(shift.from)} at ${hhmm(shift.t)} and pushed the fire onto a side of town with no line in front of it. Watch the forecast strip and cut for the wind that is coming, not the one you have.`;
    else why += ' Nothing stood between the fire and the houses on that side. A wide dozer line across the fire\'s path, with a back-burn from it, would have taken its fuel away.';
    return why;
  }
  if (s.lost === 0) return `<b>Clean:</b> not a house lost. ${s.ha < s.haTotal * 0.15 ? 'And most of the valley is still green.' : `The fire took ${s.ha.toFixed(0)} ha; cut your lines closer to it to save more land.`}`;
  return `<b>Held,</b> but ${s.lost} ${s.lost > 1 ? 'houses' : 'house'} burnt, the first at ${hhmm(lostT[0])}${spots.length ? ' after embers spotted into town' : ''}.`;
}
const replay = { i: 0, playing: false, acc: 0 };
const rcv = $('replay'), rctx = rcv.getContext('2d');
$('rslider').addEventListener('input', (e) => { replay.i = +e.target.value; replay.playing = false; drawReplay(); });
$('rplay').addEventListener('click', () => { if (replay.i >= G.snaps.length - 1) replay.i = 0; replay.playing = !replay.playing; });
function drawReplay() {
  if (!G.snaps.length || !baseMap) return;
  const snap = G.snaps[Math.min(G.snaps.length - 1, Math.floor(replay.i))];
  drawMinimap(rcv, rctx, rcv.width, snap);
  const S = rcv.width;
  for (const e of G.events) {
    if (e.t > snap.t || e.x === undefined) continue;
    const x = e.x / WORLD * S, y = e.z / WORLD * S;
    if (e.kind === 'spot') { rctx.strokeStyle = '#ffde00'; rctx.lineWidth = 3; rctx.beginPath(); rctx.arc(x, y, 12, 0, Math.PI * 2); rctx.stroke(); }
    if (e.kind === 'house') { rctx.strokeStyle = '#c8321e'; rctx.lineWidth = 4; rctx.beginPath(); rctx.moveTo(x - 10, y - 10); rctx.lineTo(x + 10, y + 10); rctx.moveTo(x + 10, y - 10); rctx.lineTo(x - 10, y + 10); rctx.stroke(); }
    if (e.kind === 'drop') { rctx.fillStyle = 'rgba(47,134,216,.5)'; rctx.beginPath(); rctx.arc(x, y, 9, 0, Math.PI * 2); rctx.fill(); }
  }
  rctx.fillStyle = 'rgba(31,27,23,.85)'; rctx.fillRect(0, 0, 120, 34); rctx.fillStyle = '#efe6d2'; rctx.font = '700 22px ui-monospace, Menlo, monospace'; rctx.fillText(hhmm(snap.t), 12, 25);
  $('rslider').value = Math.floor(replay.i); $('rtime').textContent = hhmm(snap.t);
}
function tickReplay(dt) {
  if (!$('end').classList.contains('on')) return;
  if (replay.playing) { replay.i += dt * Math.max(4, G.snaps.length / 8); if (replay.i >= G.snaps.length - 1) { replay.i = G.snaps.length - 1; replay.playing = false; } }
  drawReplay();
}

// ---------------------------------------------------------------- title and level select
function showTitle() {
  closeOverlays();
  G.phase = 'intro'; document.body.classList.add('intro'); document.body.classList.remove('plan');
  $('title').classList.remove('gone'); $('title').classList.add('on');
  buildLevelGrid();
}
function unlocked(i) { return i === 0 || qs.has('all') || !!best[LEVELS[i - 1].id]; }
function buildLevelGrid() {
  $('levels').innerHTML = '';
  LEVELS.forEach((L, i) => {
    const b = document.createElement('button'), bs = best[L.id], lock = !unlocked(i);
    b.className = 'lvl' + (lock ? ' locked' : '');
    b.innerHTML = `<span class="num">${String(i + 1).padStart(2, '0')}${i === 0 ? ' · training' : ''}</span><b>${L.name}</b><i>${lock ? 'Hold the valley before it to open this one.' : L.sub}</i><span class="best"><span>${bs ? 'best ' + bs.score : (lock ? 'locked' : 'not yet held')}</span><span class="stars">${bs ? '★'.repeat(bs.stars) : ''}</span></span>`;
    b.disabled = !ready;
    b.addEventListener('click', () => { if (lock) { sound.deny(); return; } firstClick(); begin(i); });
    $('levels').appendChild(b);
  });
}
function begin(i) {
  $('title').classList.add('gone'); $('title').classList.remove('on');
  document.body.classList.remove('intro');
  loadLevel(i);
}
function closeOverlays() { for (const id of ['pause', 'end']) $(id).classList.remove('on'); G.paused = false; }

// ---------------------------------------------------------------- the frame
let time = 0, frames = 0, ready = false, statsFrame = 0;
const windV3 = new THREE.Vector3();
function frame(dt, fromLoop = false) {
  // the node system only moves to a new frame inside the animation loop; a frame driven from the hooks (a hidden
  // tab, no rAF) must advance it by hand, or per-frame passes like the scene pass are skipped and the image goes stale
  if (!fromLoop) { const nf = renderer._nodes && renderer._nodes.nodeFrame; if (nf) { nf.update(); renderer.info.frame = nf.frameId; } }
  time += dt; U.time.value = time;
  keyPan(dt);
  const gdt = gameStep(dt);
  G.shake *= Math.exp(-dt * 5);
  G.overlay += ((G.overlayOn ? 1 : 0) - G.overlay) * Math.min(1, dt * 8);
  U.overlay.value = G.overlay;
  G.smokeSm = (G.smokeSm || 0) + ((G.smokeTarget || 0) - (G.smokeSm || 0)) * Math.min(1, dt * 0.5);
  setSky(G.t);
  placeCamera(dt);
  if (land.lightDirty && (frames % 20 === 0 || !G.lightOnce)) { land.updateLight(); G.lightOnce = true; }
  // the cursor ring
  const hv = G.hover;
  if (hv && selected) U.cursor.value.set(hv[0], hv[1], selected === 'dozer' ? SPEC.dozer.cutR : selected === 'bomber' ? SPEC.bomber.dropR : 5, 1);
  else U.cursor.value.w = 0;
  sim.publish();
  const ws = G.wind ? G.wind.spd * 16 + 1.5 : 3;
  windV3.set((G.windVec || [1, 0])[0] * ws, 0, (G.windVec || [1, 0])[1] * ws);
  const b = units.by.bomber;
  fx.u.spray.value.set(b.x, b.y - 2, b.z, b.dropping ? 0.9 : 0);
  fx.u.sprayVel.value.set(Math.cos(b.heading) * b.spec.speed * 0.8, 0, Math.sin(b.heading) * b.spec.speed * 0.8);
  fx.step(dt, gdt, time, windV3);
  units.draw(camera, cam.dist, time, previewPlan);
  if (++statsFrame >= 6) { statsFrame = 0; const p = sim.readStats(); if (p && p.then) p.then(processStats); }
  pipeline.render();
  placeLabels();
  // sound
  const ears = (u, r) => sat(1 - Math.hypot(u.x - camera.position.x, u.y - camera.position.y || 0, u.z - camera.position.z) / r);
  const dz = units.by.dozer;
  sound.update(G.fireNear || 0, G.wind ? G.wind.spd : 0.2, (dz.moving && (dz.state === 'work' || dz.state === 'travel') ? 1 : 0.15) * ears(dz, 700), b.state !== 'base' && b.state !== 'refill' ? ears(b, 1600) : 0);
  dz.moving = false; units.by.crew.moving = false;
  hud(dt); tickReplay(dt);
  frames++;
}

buildLevelGrid();
loadLevel(0); G.phase = 'intro'; document.body.classList.remove('plan');
let lastT = performance.now();
renderer.setAnimationLoop(() => {
  const now = performance.now(), raw = (now - lastT) / 1000; lastT = now;
  frame(Math.min(raw, 0.05), true);
  if (!ready && frames > 2) {
    ready = true; $('loading').textContent = 'Ready. Choose a valley.';
    buildLevelGrid();
    if (qs.has('skip') && G.phase === 'intro') begin(Math.max(0, Math.min(LEVELS.length - 1, (+qs.get('level') || 1) - 1)));
  }
});

// ---------------------------------------------------------------- hooks for the preview card and for testing
let shotRT = null;
window.__shot = async () => {
  frame(1 / 60);
  // render the same view again into our own target and read it back: copying the canvas can hand back an old
  // presented frame when the page is not being composited (a hidden tab)
  const W = 1280, H = Math.round(W * canvas.height / canvas.width);
  if (!shotRT || shotRT.height !== H) { shotRT?.dispose(); shotRT = new THREE.RenderTarget(W, H); }
  renderer.setRenderTarget(shotRT); pipeline.render(); renderer.setRenderTarget(null);
  const px = await renderer.readRenderTargetPixelsAsync(shotRT, 0, 0, W, H);
  const full = new OffscreenCanvas(W, H);
  full.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(px.buffer, px.byteOffset, W * H * 4), W, H), 0, 0);
  const c = document.createElement('canvas'); c.width = 960; c.height = 540;
  const k = Math.max(960 / W, 540 / H);
  c.getContext('2d').drawImage(full, (W - 960 / k) / 2, (H - 540 / k) / 2, 960 / k, 540 / k, 0, 0, 960, 540);
  return new Promise((res) => c.toBlob(res, 'image/jpeg', 0.9));
};
const gpu = () => device.queue.onSubmittedWorkDone();
const toW = (p) => (p[0] <= 1.5 && p[1] <= 1.5 ? [p[0] * WORLD, p[1] * WORLD] : p);
window.__dbg = {
  G, cam, sim, land, trees, houses, fx, units, U, renderer, camera, sound, LEVELS,
  // whole frames at a fixed 1/60, statistics kept current; resolves to the mean wall-clock ms per frame
  async run(seconds = 1) {
    const n = Math.max(1, Math.round(seconds * 60)), t0 = performance.now();
    for (let i = 0; i < n; i++) {
      frame(1 / 60);
      if (i % 3 === 2) { await gpu(); if (sim.reading) await sim.reading; }
      if (G.phase === 'won' || G.phase === 'lost') { if (this.stopOnEnd) break; }
    }
    await gpu(); if (sim.reading) await sim.reading;
    return (performance.now() - t0) / n;
  },
  // simulate quickly: game seconds at the current speed, drawing only every `drawEvery` frames
  async fast(gameMinutes, speed = 4) {
    const i0 = G.speed; setSpeedIdx(SPEEDS.indexOf(speed));
    const n = Math.ceil(gameMinutes / speed * 60);
    for (let i = 0; i < n && G.phase === 'play'; i++) { frame(1 / 60); if (i % 3 === 2) { await gpu(); if (sim.reading) await sim.reading; } }
    await gpu(); if (sim.reading) await sim.reading;
    setSpeedIdx(i0);
    return this.state();
  },
  async info() {
    const n = 12;
    await gpu();
    const t0 = performance.now();
    for (let i = 0; i < n; i++) { frame(1 / 60); await gpu(); }
    const ms = (performance.now() - t0) / n;
    return { ...this.state(), msPerFrame: +ms.toFixed(2), trees: trees.mesh.count, cells: N * N, canvas: [canvas.width, canvas.height], genMs: Math.round(G.genMs), burningCells: G.burning };
  },
  async gpuMs(n = 10) {
    // minimum GPU-synced time for one full frame, over n tries
    let best = 1e9;
    for (let i = 0; i < n; i++) { await gpu(); const t0 = performance.now(); frame(1 / 60); await gpu(); best = Math.min(best, performance.now() - t0); }
    return +best.toFixed(2);
  },
  level(n) { begin(Math.max(0, Math.min(LEVELS.length - 1, n - 1))); return G.level.name; },
  start() { startPlay(); },
  state() {
    if (!G.world) return { phase: G.phase };
    const s = scoreOf();
    return {
      level: G.levelIdx + 1, name: G.level.name, phase: G.phase, time: hhmm(G.t), t: +G.t.toFixed(2), score: G.phase === 'won' || G.phase === 'lost' ? G.final.total : s.total,
      houses: s.n, housesLost: s.lost, loseAt: Math.floor(s.n * G.level.loseFrac) + 1, haBurnt: +s.ha.toFixed(1), haTotal: +s.haTotal.toFixed(1), burning: G.burning, front: Math.round(G.front),
      drops: units.by.bomber.drops, burnovers: units.burnovers, stars: G.final ? G.final.stars : 0, coach: G.coachStep,
      units: Object.fromEntries(units.list.map((u) => [u.id, { x: Math.round(u.x), z: Math.round(u.z), state: u.state, status: u.status }])),
      wind: G.wind ? `${compass(G.wind.from)} ${Math.round(G.wind.spd * 60)} km/h` : '', spots: G.spotEvents.length,
    };
  },
  // order a unit: points in world metres, or in 0..1 map coordinates
  order(kind, mode, pts) { return issue(kind, mode, pts.map(toW)); },
  plan(kind, mode, pts) { const p = units.plan(kind, mode, pts.map(toW)); return { ok: p.ok, steep: p.steep.filter(Boolean).length, n: p.pts.length }; },
  select(kind) { select(kind, false); },
  overlay(on = true) { setOverlay(on, true); G.overlay = on ? 1 : 0; U.overlay.value = G.overlay; },
  speed(s) { setSpeedIdx(SPEEDS.indexOf(s)); },
  camera(x, z, dist, azDeg, elDeg) { const [wx, wz] = toW([x, z]); cam.tx = cam.x = wx; cam.tz = cam.z = wz; if (dist) cam.tdist = cam.dist = dist; if (azDeg !== undefined) cam.az = azDeg * Math.PI / 180; if (elDeg !== undefined) cam.el = elDeg * Math.PI / 180; placeCamera(0); },
  ui(on) { document.body.classList.toggle('shot', !on); },
  time(t) { G.t = t; },
  setT(t) { G.t = t; },
  heightAt: (x, z) => heightAt(G.world, ...toW([x, z])),
  slope: MAX_SLOPE,
};
