// Planetfall: wiring. Renderer, the camera and its three ways of moving (ship, feet, autopilot),
// the day, the HUD and the frame loop.
//
// The camera never moves: it sits at the origin and only turns. Its real position lives here in
// float64 planet coordinates, and everything drawn is placed relative to it each frame, so the grass
// under your feet is as steady as the planet was from orbit.

import * as THREE from 'three/webgpu';
import { R, ATMO_H, CLOUD_BASE, CLOUD_TOP, MAX_LEVEL, terrainHeight, SITE, SITE_DIR, latLonToDir } from './planet.js';
import { U, texShape, texDetail, texGrad, texWeather, SHAPE_N, DETAIL_N, GRAD_N, WX_W, WX_H } from './atmo.js';
import { Terrain } from './terrain.js';
import { Flora } from './flora.js';
import { Post, CAMERA_NEAR, CAMERA_FAR } from './post.js';
import { Sound } from './audio.js';

const $ = id => document.getElementById(id);
const qs = new URLSearchParams(location.search);
const sat = x => Math.min(1, Math.max(0, x));
const sstep = (a, b, x) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

if (qs.has('dbg')) {                                   // keep this load's errors where a test can read them
  window.__errs = [];
  for (const k of ['error', 'warn']) { const o = console[k]; console[k] = (...a) => { if (window.__errs.length < 40) window.__errs.push(a.map(x => String(x && x.message || x)).join(' ').slice(0, 600)); o.apply(console, a); }; }
}
function fail(msg) {
  $('title').classList.add('fail');
  $('err').innerHTML = msg;
  throw new Error('Planetfall: ' + msg.replace(/<[^>]+>/g, ''));
}
if (!navigator.gpu) fail('Calyx is drawn with <b>WebGPU</b>, which this browser does not offer. Try a current Chrome, Edge or Safari on a recent machine.');
const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }).catch(() => null);
if (!adapter) fail('No WebGPU adapter is available here. Try a current Chrome, Edge or Safari on a recent machine.');
const LAYERS = Math.min(adapter.limits.maxTextureArrayLayers, 1280);

const canvas = $('scene');
const renderer = new THREE.WebGPURenderer({ canvas, antialias: false, powerPreference: 'high-performance', reversedDepthBuffer: true, requiredLimits: { maxTextureArrayLayers: LAYERS } });
try { await renderer.init(); } catch (e) { fail('WebGPU could not be started here (' + (e.message || e) + ').'); }
if (!renderer.backend.isWebGPUBackend) fail('Calyx is drawn with <b>WebGPU</b>, and only WebGL is available here. Try a current Chrome, Edge or Safari.');
renderer.toneMapping = THREE.NoToneMapping;

const QUALITY = {
  low: { ratio: 1, budget: 1.1e6, clouds: 0.4, K: 1.7, grass: 32 },
  med: { ratio: 2, budget: 2.6e6, clouds: 0.5, K: 2.0, grass: 48 },
  high: { ratio: 2, budget: 6.5e6, clouds: 0.5, K: 2.2, grass: 64 },
};
let quality = QUALITY[qs.get('q')] ? qs.get('q') : 'med';
$('quality').value = quality;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, 1, CAMERA_NEAR, CAMERA_FAR);
const terrain = new Terrain(renderer, { layers: LAYERS, workers: Math.max(2, Math.min(8, (navigator.hardwareConcurrency || 4) - 2)) });
scene.add(terrain.group);
const flora = new Flora(terrain, renderer);
scene.add(flora.group);
const post = new Post(renderer, scene, camera);
const sound = new Sound();

// ---- textures the workers bake while the title is up
let auxLeft = 3 + 8;
terrain.onAux = (m) => {
  if (m.type === 'noise') {
    const t = m.kind === 'shape' ? texShape : m.kind === 'detail' ? texDetail : texGrad;
    t.image.data.set(m.data); t.needsUpdate = true;
  } else if (m.type === 'weather') {
    texWeather.image.data.set(m.data, m.y0 * WX_W * 4);
    if (--wxLeft === 0) texWeather.needsUpdate = true;
  }
  if (--auxLeft === 0) U.cloudsOn.value = 1;
};
let wxLeft = 8;
{
  const P = terrain.pool, n = P.length, send = (i, m) => { P[i % n].busy += 2; P[i % n].postMessage(m); };     // a worker baking a texture takes no chunks meanwhile
  send(0, { type: 'noise', kind: 'grad', size: GRAD_N });
  send(1, { type: 'noise', kind: 'detail', size: DETAIL_N });
  send(n - 1, { type: 'noise', kind: 'shape', size: SHAPE_N });
  for (let i = 0; i < 8; i++) send(i, { type: 'weather', w: WX_W, h: WX_H, y0: i * WX_H / 8, y1: (i + 1) * WX_H / 8 });
}

// ---- the camera's real state
const V = () => new THREE.Vector3();
const cam = { pos: V(), quat: new THREE.Quaternion(), vel: V(), mode: 'fly', speedMul: 1, vy: 0, grounded: false, heading: V(), pitch: 0, speed: 0, ground: 0, clear: 1e6 };
const siteDir = new THREE.Vector3(...SITE_DIR);
const Y = new THREE.Vector3(0, 1, 0);
const tmp = V(), tmp2 = V(), tmp3 = V(), up = V(), fwd = V(), right = V(), m4 = new THREE.Matrix4(), q1 = new THREE.Quaternion();

const groundAt = (d, wl = 0.5) => terrainHeight(d.x, d.y, d.z, wl);
function frameAt(dir, headingDeg) {                    // tangent frame at a unit direction: north, east and the heading between
  const n = tmp.copy(Y).addScaledVector(dir, -Y.dot(dir)).normalize().clone(), e = new THREE.Vector3().crossVectors(dir, Y).normalize();
  const a = headingDeg * Math.PI / 180;
  return { north: n, east: e, ahead: n.clone().multiplyScalar(Math.cos(a)).addScaledVector(e, Math.sin(a)) };
}
function lookQuat(forward, upv, out) { m4.lookAt(tmp.set(0, 0, 0), forward, upv); return out.setFromRotationMatrix(m4); }
function place(dir, altAboveGround, headingDeg, pitchDeg) {
  const d = dir.clone().normalize(), g = Math.max(groundAt(d), 0), f = frameAt(d, headingDeg), p = pitchDeg * Math.PI / 180;
  cam.pos.copy(d).multiplyScalar(R + g + altAboveGround);
  lookQuat(f.ahead.clone().multiplyScalar(Math.cos(p)).addScaledVector(d, Math.sin(p)), d, cam.quat);
  cam.vel.set(0, 0, 0); cam.vy = 0;
}

// ---- the day
const DECL = 17 * Math.PI / 180;
const day = { angle: 0, rate: (2 * Math.PI) / (40 * 60), time: 0 };
const siteLon = Math.atan2(SITE_DIR[2], SITE_DIR[0]);
const setSunHour = (h, lon = siteLon) => { day.angle = lon + (h - 12) / 24 * 2 * Math.PI; };           // local solar time at the landing site
setSunHour(SITE.hour);
function updateSky(dt) {
  day.time += dt; day.angle += day.rate * dt;
  const a = day.angle;
  U.sunDir.value.set(Math.cos(DECL) * Math.cos(a), Math.sin(DECL), Math.cos(DECL) * Math.sin(a));
  const c = Math.cos(a), s = Math.sin(a);
  U.skyRot.value.set(c, 0, s, 0, 1, 0, -s, 0, c);
  const t = day.time;
  U.moon1.value.set(Math.cos(a * 0.4 + 2.2 + t * 0.002), 0.32, Math.sin(a * 0.4 + 2.2 + t * 0.002)).normalize();
  U.moon2.value.set(Math.cos(-a * 0.9 + 4.4 - t * 0.005), -0.12, Math.sin(-a * 0.9 + 4.4 - t * 0.005)).normalize();
  U.time.value = t; U.windAngle.value = t * 0.00002;
}

// ---- sizing
const governor = { scale: 1, slow: 0, fast: 0, ema: 1 / 60, ceiling: 1, tried: false, age: 0 };
function govern(raw) {
  if (raw > 0.1 || document.hidden) return;
  const g = governor;
  if ((g.age += raw) < 8) return;
  g.ema += (raw - g.ema) * 0.05;
  g.slow = g.ema > 1 / 51 ? g.slow + raw : 0;
  g.fast = g.ema < 1 / 57 ? g.fast + raw : 0;
  if (g.slow > 3 && g.scale > 0.5) {
    if (g.tried) g.ceiling = g.scale * 0.86;
    g.scale *= 0.86; g.slow = 0; g.ema = 1 / 60; g.tried = false; resize();
  } else if (g.fast > 30 && g.scale < g.ceiling - 0.01) { g.scale = Math.min(g.ceiling, g.scale / 0.86); g.fast = 0; g.tried = true; resize(); }
}
function resize() {
  const w = window.innerWidth, h = window.innerHeight, q = QUALITY[quality];
  const ratio = Math.max(0.5, Math.min(window.devicePixelRatio || 1, q.ratio, 2, Math.sqrt(q.budget / (w * h))) * governor.scale);
  renderer.setPixelRatio(ratio); renderer.setSize(w, h, false);
  post.cloudScale = q.clouds; post.setSize(Math.max(2, Math.floor(w * ratio)), Math.max(2, Math.floor(h * ratio)));
  terrain.K = q.K; flora.setDensity(q.grass);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize); resize();

// ---- input
const keys = new Set();
let locked = false, lookX = 0, lookY = 0;
window.addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') { if (e.key.startsWith('Arrow')) return; }
  if (e.metaKey || e.ctrlKey) return;
  const k = e.key.toLowerCase();
  if (!keys.has(k)) {
    if (k === 'enter' || k === 'g') descend();
    if (k === 'o') toOrbit();
    if (k === 'm') toggleMute();
    if (k === 'h') document.body.classList.toggle('bare');
    if (k === 'f') toggleWalk();
    if (k === 'p') { if (locked) document.exitPointerLock(); else canvas.requestPointerLock?.(); }
  }
  keys.add(k);
  if (k.startsWith('arrow') || k === ' ') e.preventDefault();
});
window.addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
window.addEventListener('blur', () => keys.clear());
document.addEventListener('pointerlockchange', () => { locked = document.pointerLockElement === canvas; });
document.querySelectorAll('#pad button').forEach(b => {
  const k = b.dataset.k;
  b.addEventListener('pointerdown', e => { keys.add(k); b.setPointerCapture(e.pointerId); e.preventDefault(); });
  const upk = () => keys.delete(k);
  b.addEventListener('pointerup', upk); b.addEventListener('pointercancel', upk);
});
const pointers = new Map(); let pinch = 0, pinchThrust = 0;
canvas.addEventListener('pointerdown', e => { pointers.set(e.pointerId, [e.clientX, e.clientY]); canvas.setPointerCapture(e.pointerId); pinch = 0; sound.start(); });
canvas.addEventListener('pointermove', e => {
  if (locked) { lookX += e.movementX; lookY += e.movementY; return; }
  const p = pointers.get(e.pointerId); if (!p) return;
  if (pointers.size === 1) { lookX -= (e.clientX - p[0]) * 1.3; lookY -= (e.clientY - p[1]) * 1.3; }       // drag pulls the world
  p[0] = e.clientX; p[1] = e.clientY;
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (pinch) pinchThrust = sat(Math.abs(d - pinch) / 60) * Math.sign(d - pinch); else pinch = d;
  }
});
const drop = e => { pointers.delete(e.pointerId); pinch = 0; pinchThrust = 0; };
canvas.addEventListener('pointerup', drop); canvas.addEventListener('pointercancel', drop);
canvas.addEventListener('wheel', e => { cam.speedMul = Math.min(40, Math.max(0.02, cam.speedMul * Math.exp(-e.deltaY * 0.0015))); e.preventDefault(); }, { passive: false });

$('sun').addEventListener('input', e => { setSunHour(parseFloat(e.target.value) * 24); });
$('quality').addEventListener('change', e => { quality = e.target.value; governor.scale = governor.ceiling = 1; governor.tried = false; resize(); e.target.blur(); });
$('mute').addEventListener('click', () => toggleMute());
$('descend').addEventListener('click', e => { descend(); e.target.blur(); });
$('orbit').addEventListener('click', e => { toOrbit(); e.target.blur(); });
function toggleMute() { sound.setMuted(!sound.muted); $('mute').setAttribute('aria-pressed', sound.muted); $('mute').textContent = sound.muted ? 'Sound off' : 'Sound on'; }

let toastTimer = 0;
function toast(big, small = '', ms = 3600) {
  const t = $('toast'); t.querySelector('b').textContent = big; t.querySelector('span').textContent = small;
  t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), ms);
}

// ---- moving: ship
function basis() { fwd.set(0, 0, -1).applyQuaternion(cam.quat); right.set(1, 0, 0).applyQuaternion(cam.quat); up.copy(cam.pos).normalize(); }
function flyStep(dt) {
  basis();
  const alt = cam.pos.length() - R;
  const level = sstep(60000, 4000, alt);                          // how strongly "up" means the planet's up
  // look: yaw about the local vertical when low, about the ship's own axis in space
  const yawAxis = tmp.set(0, 1, 0).applyQuaternion(cam.quat).lerp(up, level).normalize();
  const sens = 0.0022;
  if (lookX) { q1.setFromAxisAngle(yawAxis, -lookX * sens); cam.quat.premultiply(q1); }
  if (lookY) { right.set(1, 0, 0).applyQuaternion(cam.quat); q1.setFromAxisAngle(right, -lookY * sens); cam.quat.premultiply(q1); }
  const roll = (keys.has('e') ? 1 : 0) - (keys.has('q') ? 1 : 0);
  fwd.set(0, 0, -1).applyQuaternion(cam.quat);
  if (roll) { q1.setFromAxisAngle(fwd, roll * 1.1 * dt); cam.quat.premultiply(q1); }
  else if (level > 0) {                                           // roll back to level
    right.set(1, 0, 0).applyQuaternion(cam.quat);
    const lean = Math.asin(Math.max(-1, Math.min(1, right.dot(up))));
    if (Math.abs(fwd.dot(up)) < 0.97) { q1.setFromAxisAngle(fwd, -lean * (1 - Math.exp(-dt * 3.5 * level))); cam.quat.premultiply(q1); }
  }
  cam.quat.normalize();
  basis();
  const camUp = tmp.set(0, 1, 0).applyQuaternion(cam.quat);
  const ix = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
  const iz = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0) + pinchThrust;
  const iy = (keys.has(' ') ? 1 : 0) - (keys.has('c') ? 1 : 0);
  const speed = Math.min(600000, Math.max(6, cam.clear * 0.55)) * cam.speedMul * (keys.has('shift') ? 5 : 1);
  tmp2.set(0, 0, 0).addScaledVector(fwd, iz).addScaledVector(right, ix).addScaledVector(camUp, iy);
  if (tmp2.lengthSq() > 1) tmp2.normalize();
  tmp2.multiplyScalar(speed);
  cam.vel.lerp(tmp2, 1 - Math.exp(-dt * 3.2));
  cam.pos.addScaledVector(cam.vel, dt);
  // a slow orbit while you are high: the planet turns below
  const drift = sstep(120000, 500000, alt) * (2 * Math.PI / 420) * dt;
  if (drift) { q1.setFromAxisAngle(Y, drift); cam.pos.applyQuaternion(q1); cam.quat.premultiply(q1); cam.vel.applyQuaternion(q1); }
  // never through the ground or the sea
  const r = cam.pos.length(); up.copy(cam.pos).divideScalar(r);
  const g = Math.max(groundAt(up), 0), minR = R + g + 1.5;
  if (r < minR) {
    cam.pos.copy(up).multiplyScalar(minR);
    const vr = cam.vel.dot(up); if (vr < 0) cam.vel.addScaledVector(up, -vr);
  }
  if (r > R * 7) cam.pos.setLength(R * 7);
}

// ---- moving: feet
function enterWalk() {
  basis();
  cam.mode = 'walk'; cam.vy = Math.min(0, cam.vel.dot(up)); cam.vel.set(0, 0, 0);
  cam.heading.copy(fwd).addScaledVector(up, -fwd.dot(up));
  if (cam.heading.lengthSq() < 1e-6) cam.heading.set(0, 1, 0).applyQuaternion(cam.quat).addScaledVector(up, -up.dot(tmp.set(0, 1, 0).applyQuaternion(cam.quat)));
  cam.heading.normalize();
  cam.pitch = Math.asin(Math.max(-1, Math.min(1, fwd.dot(up))));
}
function toggleWalk() {
  if (cam.mode === 'auto') return;
  if (cam.mode === 'walk') { cam.mode = 'fly'; cam.vel.copy(up.copy(cam.pos).normalize()).multiplyScalar(4); toast('Airborne', 'ship controls'); }
  else if (cam.clear < 400) { enterWalk(); toast('On foot', 'wasd to walk · space to jump · f to fly'); }
  else toast('Too high to step out', 'fly lower, or press enter to descend');
}
function walkStep(dt) {
  up.copy(cam.pos).normalize();
  const sens = 0.0022;
  if (lookX) { q1.setFromAxisAngle(up, -lookX * sens); cam.heading.applyQuaternion(q1); }
  cam.pitch = Math.max(-1.5, Math.min(1.5, cam.pitch - lookY * sens));
  cam.heading.addScaledVector(up, -cam.heading.dot(up)).normalize();
  right.crossVectors(cam.heading, up);
  const ix = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
  const iz = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0) + pinchThrust;
  const sp = (keys.has('shift') ? 13 : 4.2) * cam.speedMul;
  tmp2.set(0, 0, 0).addScaledVector(cam.heading, iz).addScaledVector(right, ix);
  if (tmp2.lengthSq() > 1) tmp2.normalize();
  cam.vel.lerp(tmp2.multiplyScalar(sp), 1 - Math.exp(-dt * 9));
  let r = cam.pos.length();
  cam.pos.addScaledVector(cam.vel, dt);
  up.copy(cam.pos).normalize();
  const g = groundAt(up, 0.3), floor = R + (g > -0.9 ? g + 1.7 : 0.35);                  // wade, then float
  if (cam.grounded && keys.has(' ')) { cam.vy = 5.2; cam.grounded = false; }
  cam.vy -= 7.5 * dt; r += cam.vy * dt;
  if (r <= floor) { r = cam.grounded ? lerp(r, floor, 1 - Math.exp(-dt * 14)) : floor; if (r < floor - 0.25) r = floor - 0.25; cam.vy = 0; cam.grounded = true; }
  else if (r > floor + 0.3) cam.grounded = false;
  cam.pos.copy(up).multiplyScalar(r);
  cam.heading.addScaledVector(up, -cam.heading.dot(up)).normalize();
  tmp3.copy(cam.heading).multiplyScalar(Math.cos(cam.pitch)).addScaledVector(up, Math.sin(cam.pitch));
  lookQuat(tmp3, up, cam.quat);
}

// ---- moving: autopilot
const auto = { t: 0, T: 78, kind: '', p0: V(), q0: new THREE.Quaternion(), alt0: 0, d0: V() };
const site = (() => {
  const g = Math.max(groundAt(siteDir, 0.3), 0), f = frameAt(siteDir, SITE.heading);
  return { ground: g, ahead: f.ahead.clone() };
})();
function descend() {
  if (cam.mode === 'auto' && auto.kind === 'descend') return;
  auto.kind = 'descend'; auto.t = 0; auto.p0.copy(cam.pos); auto.q0.copy(cam.quat); auto.alt0 = Math.max(cam.pos.length() - R - site.ground, 3); auto.d0.copy(cam.pos).normalize();
  auto.T = 22 + 4.6 * Math.log(Math.max(auto.alt0, 10) / 1.7);
  cam.mode = 'auto'; phaseSeen = '';
  toast('Descent', 'autopilot to ' + SITE.name, 4200);
}
function toOrbit() {
  if (cam.mode === 'auto' && auto.kind === 'orbit') return;
  auto.kind = 'orbit'; auto.t = 0; auto.T = 11; auto.p0.copy(cam.pos); auto.q0.copy(cam.quat); auto.alt0 = Math.max(cam.pos.length() - R, 2); auto.d0.copy(cam.pos).normalize();
  cam.mode = 'auto';
  toast('Return to orbit', '', 3000);
}
const ORBIT_ALT = 0.55e6;
function autoStep(dt) {
  auto.t += dt;
  const s = sat(auto.t / auto.T);
  if (auto.kind === 'orbit') {
    const e = s * s * (3 - 2 * s);
    const alt = Math.exp(lerp(Math.log(auto.alt0), Math.log(ORBIT_ALT), e));
    up.copy(auto.d0);
    const g = Math.max(groundAt(up), 0);
    cam.pos.copy(up).multiplyScalar(R + Math.max(alt, g + 1.6));
    // tip over to look down along the limb
    const f = frameAt(up, SITE.heading), pitch = lerp(0.1, -0.92, e);
    lookQuat(tmp3.copy(f.ahead).multiplyScalar(Math.cos(pitch)).addScaledVector(up, Math.sin(pitch)), up, q1);
    cam.quat.copy(auto.q0).slerp(q1, sstep(0, 0.6, s));
    if (s >= 1) { cam.mode = 'fly'; cam.vel.set(0, 0, 0); }
    return;
  }
  // descend: height falls exponentially (so its rate eases all the way down), ground distance shrinks with it
  const k = (s < 0.1 ? s * s / 0.2 : s - 0.05) / 0.95;                                // soft start
  const alt = Math.exp(lerp(Math.log(auto.alt0), Math.log(1.7), k));
  const la = Math.log10(Math.max(alt, 2));
  const ratio = lerp(9.5, 1.5, sstep(2.2, 6.1, la)) * sstep(0.23, 1.5, la);
  const dist = alt * ratio;                                                           // metres still to run along the ground
  const phi = dist / R;
  tmp.copy(siteDir).multiplyScalar(Math.cos(phi)).addScaledVector(site.ahead, -Math.sin(phi)).normalize();
  // blend from wherever we started onto the approach
  const w = sstep(0, 0.3, s);
  const ang = auto.d0.angleTo(tmp);
  if (ang > 1e-6 && w < 1) { q1.setFromUnitVectors(auto.d0, tmp); const qa = new THREE.Quaternion().slerp(q1, w); up.copy(auto.d0).applyQuaternion(qa).normalize(); } else up.copy(tmp);
  const g = groundAt(up, Math.max(0.5, alt * 0.05));
  const rr = R + Math.max(site.ground + alt, Math.max(g, 0) + Math.max(1.7, alt * 0.3));
  tmp2.copy(cam.pos);
  cam.pos.copy(up).multiplyScalar(rr);
  cam.vel.copy(cam.pos).sub(tmp2).divideScalar(Math.max(dt, 1e-4));
  // where to look: the landing site from far off, the horizon ahead as it comes up to meet us
  const ahead = tmp3.copy(site.ahead).addScaledVector(up, -site.ahead.dot(up)).normalize();
  const toSite = tmp2.copy(siteDir).multiplyScalar(R + site.ground).sub(cam.pos).normalize();
  const horizon = sstep(4.6, 2.0, la);
  const glide = lerp(-0.34, 0.035, sstep(3.3, 0.6, la));
  const look = V().copy(ahead).multiplyScalar(Math.cos(glide)).addScaledVector(up, Math.sin(glide));
  look.lerp(toSite, 1 - horizon).normalize();
  // keep the horizon level unless we are looking straight down
  const upv = Math.abs(look.dot(up)) > 0.985 ? ahead : up;
  lookQuat(look, upv, q1);
  cam.quat.copy(auto.q0).slerp(q1, sstep(0, 0.22, s));
  if (s >= 1) {
    enterWalk(); cam.grounded = true;
    toast(SITE.name, 'calyx · ' + fmtLL(), 6000);
  }
}

// ---- HUD
const LAD_TOP = 2e6, LADDER = [[LAD_TOP, ''], [550000, 'orbit'], [ATMO_H, 'air'], [CLOUD_TOP, 'cloud'], [1000, '1 km'], [100, '100 m'], [10, '10 m'], [1.7, 'grass']];
const ladderY = (a) => 1 - (Math.log(Math.min(LAD_TOP, Math.max(a, 1.7))) - Math.log(1.7)) / (Math.log(LAD_TOP) - Math.log(1.7));
for (const [a, name] of LADDER) {
  const y = (ladderY(a) * 100).toFixed(2) + '%';
  const i = document.createElement('i'); i.style.top = y; $('ladder').appendChild(i);
  if (name) { const s = document.createElement('span'); s.className = 'cap'; s.style.top = y; s.textContent = name; $('ladder').appendChild(s); }
}
function fmtLL() {
  const d = up.copy(cam.pos).normalize(), la = Math.asin(d.y) * 180 / Math.PI, lo = Math.atan2(d.z, d.x) * 180 / Math.PI;
  return `${Math.abs(la).toFixed(2)}°${la >= 0 ? 'N' : 'S'} ${Math.abs(lo).toFixed(2)}°${lo >= 0 ? 'E' : 'W'}`;
}
let hudT = 0, phaseSeen = '', fps = 60;
function hud(dt) {
  hudT += dt; if (hudT < 0.1) return; hudT = 0;
  const a = cam.clear;
  let v, u;
  if (a >= 100000) { v = (a / 1000).toFixed(0); u = 'km'; } else if (a >= 10000) { v = (a / 1000).toFixed(1); u = 'km'; } else if (a >= 1000) { v = (a / 1000).toFixed(2); u = 'km'; } else if (a >= 100) { v = a.toFixed(0); u = 'm'; } else { v = a.toFixed(1); u = 'm'; }
  $('altV').textContent = v; $('altU').textContent = u;
  const sp = cam.speed;
  $('spd').textContent = sp >= 1000 ? (sp / 1000).toFixed(2) + ' km/s' : sp >= 100 ? sp.toFixed(0) + ' m/s' : sp.toFixed(1) + ' m/s';
  $('ll').textContent = fmtLL();
  const d = up.copy(cam.pos).normalize(), lon = Math.atan2(d.z, d.x);
  let h = (12 + (day.angle - lon) / (2 * Math.PI) * 24) % 24; if (h < 0) h += 24;
  $('lt').textContent = String(Math.floor(h)).padStart(2, '0') + ':' + String(Math.floor(h * 60) % 60).padStart(2, '0');
  const alt = cam.pos.length() - R;
  const ph = cam.mode === 'walk' ? 'on foot' : alt > ATMO_H ? 'orbit' : alt > CLOUD_TOP ? 'upper air' : alt > CLOUD_BASE ? 'cloud deck' : a > 60 ? 'low flight' : 'skimming';
  $('phase').textContent = (cam.mode === 'auto' ? 'autopilot · ' : '') + ph;
  if (ph !== phaseSeen && started) {
    if (phaseSeen === 'orbit' && ph === 'upper air') toast('Atmospheric entry', '80 km');
    if (phaseSeen === 'upper air' && ph === 'cloud deck') toast('Cloud deck', (CLOUD_TOP / 1000).toFixed(1) + ' km');
    phaseSeen = ph;
  }
  $('mark').style.top = (ladderY(a) * 100).toFixed(2) + '%';
  $('fps').textContent = fps.toFixed(0) + ' fps';
  if (document.activeElement !== $('sun')) { let sh = (12 + (day.angle - siteLon) / (2 * Math.PI) * 24) % 24; if (sh < 0) sh += 24; $('sun').value = sh / 24; }
}

// ---- frame
const planes = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]];
let expo = 1;
function step(dt) {
  updateSky(dt);
  const before = tmp.copy(cam.pos).clone();
  if (cam.mode === 'fly') flyStep(dt); else if (cam.mode === 'walk') walkStep(dt); else autoStep(dt);
  lookX = lookY = 0;
  if (dt > 0) cam.speed = lerp(cam.speed, before.distanceTo(cam.pos) / dt, 0.2);

  const r = cam.pos.length(), alt = r - R;
  up.copy(cam.pos).divideScalar(r);
  cam.ground = groundAt(up); cam.clear = Math.max(0.2, alt - Math.max(cam.ground, 0));

  camera.position.set(0, 0, 0); camera.quaternion.copy(cam.quat); camera.updateMatrixWorld();
  const tf = Math.tan(camera.fov * Math.PI / 360);
  U.tanFov.value.set(tf * camera.aspect, tf);
  U.camPos.value.copy(cam.pos); U.camAlt.value = alt; U.camUp.value.copy(up);
  const md = (v, m) => ((v % m) + m) % m;
  U.camMod1k.value.set(md(cam.pos.x, 1024), md(cam.pos.y, 1024), md(cam.pos.z, 1024));
  U.camMod32k.value.set(md(cam.pos.x, 32768), md(cam.pos.y, 32768), md(cam.pos.z, 32768));
  U.camRot.value.setFromMatrix4(camera.matrixWorld);
  U.marchPow.value = lerp(2.2, 1, sstep(20000, ATMO_H, alt));
  // the cloud deck is a few pixels thick from orbit and wants few samples; inside it, many
  if (alt > 220000) { U.cloudN.value = 14; U.lightN.value = 2; U.lightBase.value = 240; U.lightRatio.value = 3.4; }
  else if (alt > 50000) { U.cloudN.value = 24; U.lightN.value = 3; U.lightBase.value = 140; U.lightRatio.value = 2.7; }
  else { U.cloudN.value = 44; U.lightN.value = 4; U.lightBase.value = 90; U.lightRatio.value = 2.1; }
  // exposure follows the light where you are: wide open at night on the ground, stopped down in space
  const mus = up.dot(U.sunDir.value), dayness = sstep(-0.14, 0.2, mus), low = sstep(300000, 20000, alt);
  const lowSun = 1 + 1.5 * (1 - sstep(0.02, 0.55, mus));                             // the long light of evening wants a wider aperture
  const target = lerp(lerp(0.9, 0.27, dayness), lerp(5, 0.3 * lowSun, Math.pow(dayness, 0.6)), low);
  expo = dt > 0 ? lerp(expo, target, 1 - Math.exp(-dt * 1.2)) : target;
  U.exposure.value = expo;

  // frustum side planes in planet axes, for culling chunks
  const tx = tf * camera.aspect * 1.04, ty = tf * 1.04;
  const set = (p, x, y, z) => { tmp.set(x, y, z).normalize().applyQuaternion(cam.quat); p[0] = tmp.x; p[1] = tmp.y; p[2] = tmp.z; };
  set(planes[0], -1, 0, -tx); set(planes[1], 1, 0, -tx); set(planes[2], 0, -1, -ty); set(planes[3], 0, 1, -ty);
  fwd.set(0, 0, -1).applyQuaternion(cam.quat);
  terrain.update(cam.pos, planes, fwd, Math.atan(Math.hypot(tx, ty)));
  flora.update(cam.clear);

  const dens = Math.exp(-Math.max(alt, 0) / 8000);
  sound.update(dt, { alt: cam.clear, speed: cam.speed, density: dens, day: dayness, shore: sat(1 - Math.abs(cam.ground) / 25) });
}

let started = false, ready = false, frames = 0, lastT = performance.now();
function begin() {
  if (started) return; started = true;
  sound.start();
  $('title').classList.add('gone'); document.body.classList.remove('intro');
  canvas.focus();
}
$('go').addEventListener('click', begin);

const perf = { step: 0, render: 0 };
let hold = 0;                                          // a test is driving the frames itself
renderer.setAnimationLoop(() => {
  const now = performance.now(), raw = (now - lastT) / 1000; lastT = now;
  if (hold) return;
  const dt = Math.min(raw, 0.05);
  if (raw > 0) fps += (1 / raw - fps) * 0.05;
  govern(raw);
  const t0 = performance.now();
  step(dt);
  const t1 = performance.now();
  post.render();
  perf.step += (t1 - t0 - perf.step) * 0.05; perf.render += (performance.now() - t1 - perf.render) * 0.05;
  hud(dt);
  if (!ready && ++frames > 3 && terrain.settled && terrain.stats.drawn > 0 && U.cloudsOn.value) {
    ready = true;
    $('go').disabled = false; $('go').textContent = 'Begin the fall';
    $('title').classList.add('ready');
    if (qs.has('skip')) begin();
  }
});

// ---- start in orbit, a little off the landing site's shoulder, with the limb across the view
function startPose() {
  const f = frameAt(siteDir, SITE.heading);
  const d = siteDir.clone().addScaledVector(f.ahead, -0.75).addScaledVector(f.east, 0.25).normalize();
  place(d, ORBIT_ALT, SITE.heading + 14, -52);
}
startPose();
const qAlt = parseFloat(qs.get('alt'));
if (!Number.isNaN(qAlt)) place(siteDir, Math.max(1.7, qAlt), SITE.heading, qAlt < 50 ? 2 : -20);

// ---- hooks for the preview card and for testing
window.__shot = async () => {
  post.render();
  const c = document.createElement('canvas'); c.width = 960; c.height = 540;
  const g = c.getContext('2d'), sw = canvas.width, sh = canvas.height, k = Math.max(960 / sw, 540 / sh);
  g.drawImage(canvas, (sw - 960 / k) / 2, (sh - 540 / k) / 2, 960 / k, 540 / k, 0, 0, 960, 540);
  return new Promise(res => c.toBlob(res, 'image/jpeg', 0.9));
};
const tick = () => new Promise(res => { const ch = new MessageChannel(); ch.port1.onmessage = () => res(); ch.port2.postMessage(0); });
const gpuDone = () => renderer.backend.device.queue.onSubmittedWorkDone();
const GOTO = { orbit: [ORBIT_ALT, -52], high: [140000, -30], clouds: [3600, -8], low: [5000, -12], near: [500, -8], ground: [1.7, 3] };
window.__dbg = {
  // step and draw `seconds` of simulated time at a fixed 1/60, yielding to the workers between frames (no rAF involved).
  // resolves to GPU-complete milliseconds per frame.
  async run(seconds = 1, dt = 1 / 60) {
    const n = Math.max(1, Math.round(seconds / dt)), t0 = performance.now();
    hold++;
    try { for (let i = 0; i < n; i++) { step(dt); post.render(); await tick(); if (i % 4 === 3) await gpuDone(); } await gpuDone(); } finally { hold--; }
    return (performance.now() - t0) / n;
  },
  // draw without advancing time until every chunk the view wants has arrived
  async settle(maxMs = 15000) {
    const t0 = performance.now();
    hold++;
    try {
      for (let i = 0; performance.now() - t0 < maxMs; i++) {
        step(0); if (i % 8 === 0) { post.render(); await gpuDone(); }
        await tick();
        if (i > 4 && terrain.settled && auxLeft <= 0) break;
      }
      step(0); post.render(); await gpuDone();
    } finally { hold--; }
    return performance.now() - t0;
  },
  // pure cost of a frame as it stands: ms per frame, GPU work included
  async bench(n = 30) {
    hold++;
    try {
      await gpuDone(); const t0 = performance.now();
      for (let i = 0; i < n; i++) { step(0); post.render(); await gpuDone(); }
      return (performance.now() - t0) / n;
    } finally { hold--; }
  },
  goto(name, o = {}) {
    const g = GOTO[name] || [typeof name === 'number' ? name : 1000, -10];
    const dir = o.lat !== undefined ? new THREE.Vector3(...latLonToDir(o.lat, o.lon)) : siteDir;
    place(dir, o.alt ?? g[0], o.heading ?? SITE.heading, o.pitch ?? g[1]);
    cam.mode = 'fly';
    if (name === 'ground' && o.alt === undefined) { enterWalk(); cam.grounded = true; }
    if (o.hour !== undefined) setSunHour(o.hour, Math.atan2(dir.z, dir.x));
    step(0);
    return this.info();
  },
  sun(hour) { setSunHour(hour, Math.atan2(cam.pos.z, cam.pos.x)); step(0); },
  info() {
    const s = terrain.stats;
    return { alt: cam.pos.length() - R, clear: cam.clear, mode: cam.mode, speed: cam.speed, chunks: s.drawn, water: s.water, leaves: s.leaves, nodes: s.nodes, level: s.level, pending: s.pending, generated: s.generated, flora: flora.stats, fps, stepMs: perf.step, renderMs: perf.render, pixels: [canvas.width, canvas.height], exposure: expo };
  },
  begin, descend, toOrbit, step, cam, day, terrain, flora, post, renderer, scene, camera, U, sound, keys, governor,
};
