// Colossus: bootstrap, input, camera, HUD, debug hooks.
import * as THREE from 'three';
import { createWorld } from './world.js';
import { Beast } from './beast.js';
import { Climber } from './climber.js';
import { Sound } from './audio.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const $ = (id) => document.getElementById(id);
const canvas = $('scene');
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const isTouch = matchMedia('(pointer: coarse)').matches;
if (isTouch) document.body.classList.add('is-touch');

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.02;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, 1, 0.4, 7000);
// HDR scene target with MSAA -> soft bloom for the lanterns and the low sun -> tone mapping
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.42, 0.55, 1.0);
composer.addPass(bloom);
composer.addPass(new OutputPass());
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  composer.setPixelRatio(renderer.getPixelRatio());
  composer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

let world, beast, climber, started = false, ready = false;
const sound = new Sound();
const input = { x: 0, y: 0, jump: false, grip: false };
const keys = new Set();
const cam = { yaw: -1.243, pitch: 0.16, dist: 12, tgt: new THREE.Vector3(), mode: 'intro', trauma: 0, cine: 0, cineDur: 1, t: 0, free: 12 };
const WIDE_DIR = new THREE.Vector3(-0.947, 0, 0.322).normalize();   // sun over the left shoulder, shadows raking right
const hit = { d: 0, n: new THREE.Vector3(), bone: 0 };
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3();
let time = 0, fps = 60, lit = 0, bannerT = 0, paused = false;

// ------------------------------------------------------------------ HUD
const FUR = [['low', 12], ['medium', 24], ['high', 36]];
let furIdx = 1;
try { const s = +localStorage.getItem('colossus-fur'); if (s >= 0 && s < 3 && localStorage.getItem('colossus-fur') !== null) furIdx = s; } catch (e) { /* private mode */ }
function applyFur() { $('furBtn').textContent = 'Fur · ' + FUR[furIdx][0]; if (beast) beast.setShells(FUR[furIdx][1]); }
$('furBtn').onclick = () => { furIdx = (furIdx + 1) % 3; try { localStorage.setItem('colossus-fur', furIdx); } catch (e) { /* ignore */ } applyFur(); canvas.focus(); };
$('muteBtn').onclick = () => { sound.setMuted(!sound.muted); $('muteBtn').textContent = 'Sound · ' + (sound.muted ? 'off' : 'on'); canvas.focus(); };
function banner(title, sub = '', dur = 4.5) {
  const b = $('banner'); b.children[0].textContent = title; b.children[1].textContent = sub; b.classList.add('on'); bannerT = dur;
}
const ringFg = document.querySelector('#ring .fg');

// ------------------------------------------------------------------ input
addEventListener('keydown', (e) => {
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'Space') { input.jump = true; e.preventDefault(); }
  if (e.code === 'KeyM') $('muteBtn').click();
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); mouseGrip = false; });
let mouseGrip = false, dragging = false;
canvas.addEventListener('mousedown', (e) => {
  if (!started) return;
  if (document.pointerLockElement !== canvas && !isTouch) { try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (err) { /* ignore */ } dragging = true; }
  else if (e.button === 0) mouseGrip = true;
});
addEventListener('mouseup', () => { mouseGrip = false; dragging = false; });
addEventListener('mousemove', (e) => {
  if (document.pointerLockElement === canvas || dragging) {
    cam.yaw -= e.movementX * 0.0026; cam.pitch = clamp(cam.pitch + e.movementY * 0.0022, -1.15, 1.45);
  }
});
canvas.addEventListener('wheel', (e) => { cam.dist = clamp(cam.dist * Math.exp(e.deltaY * 0.0012), 4, 70); e.preventDefault(); }, { passive: false });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// touch: left stick, right-side drag to look, two buttons
const touch = { sx: 0, sy: 0, grip: false, look: null };
{
  const stick = $('stick'), nub = stick.firstElementChild;
  const move = (e) => {
    const r = stick.getBoundingClientRect(), t = e.targetTouches[0];
    let x = (t.clientX - r.left - 60) / 50, y = (t.clientY - r.top - 60) / 50; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
    touch.sx = x; touch.sy = -y; nub.style.transform = `translate(${x * 36}px,${y * 36}px)`; e.preventDefault();
  };
  stick.addEventListener('touchstart', move, { passive: false }); stick.addEventListener('touchmove', move, { passive: false });
  stick.addEventListener('touchend', () => { touch.sx = touch.sy = 0; nub.style.transform = ''; });
  const g = $('btnGrip');
  g.addEventListener('touchstart', (e) => { touch.grip = !touch.grip; g.classList.toggle('on', touch.grip); e.preventDefault(); }, { passive: false });
  $('btnJump').addEventListener('touchstart', (e) => { input.jump = true; e.preventDefault(); }, { passive: false });
  canvas.addEventListener('touchstart', (e) => { const t = e.changedTouches[0]; touch.look = { id: t.identifier, x: t.clientX, y: t.clientY }; }, { passive: true });
  canvas.addEventListener('touchmove', (e) => {
    for (const t of e.changedTouches) if (touch.look && t.identifier === touch.look.id) {
      cam.yaw -= (t.clientX - touch.look.x) * 0.006; cam.pitch = clamp(cam.pitch + (t.clientY - touch.look.y) * 0.005, -1.15, 1.45);
      touch.look.x = t.clientX; touch.look.y = t.clientY;
    }
    e.preventDefault();
  }, { passive: false });
  canvas.addEventListener('touchend', () => { touch.look = null; });
}

function readInput() {
  const k = (c) => (keys.has(c) ? 1 : 0);
  input.x = k('KeyD') + k('ArrowRight') - k('KeyA') - k('ArrowLeft') + touch.sx;
  input.y = k('KeyW') + k('ArrowUp') - k('KeyS') - k('ArrowDown') + touch.sy;
  input.grip = keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('KeyE') || mouseGrip || touch.grip;
}

// ------------------------------------------------------------------ camera
function updateCamera(dt) {
  cam.t += dt;
  if (cam.mode === 'free') return;
  const p = climber.pos;
  camera.fov += ((cam.mode === 'wide' || cam.mode === 'intro' ? 32 : 55) - camera.fov) * (cam.snap ? 1 : Math.min(1, dt * 3));
  if (cam.mode === 'wide' || cam.mode === 'intro') {
    const c = beast.center;
    const sway = cam.mode === 'intro' ? 0.12 * Math.sin(cam.t * 0.07) : 0;
    v1.copy(WIDE_DIR).applyAxisAngle(THREE.Object3D.DEFAULT_UP, sway);
    // far enough back that the whole animal fits whatever the window shape
    const hf = Math.atan(Math.tan(camera.fov * Math.PI / 360) * camera.aspect);
    const wd = Math.max(150, 62 / Math.tan(hf));
    v2.copy(c).addScaledVector(v1, wd).addScaledVector(beast.fwd, 4);
    for (const o of world.obstacles) {                      // do not park the lens inside a sapling
      if (!o.soft) continue;
      const dx = v2.x - o.x, dz = v2.z - o.z, d = Math.hypot(dx, dz);
      if (d < 16) { v2.x += -v1.z * (16 - d); v2.z += v1.x * (16 - d); }
    }
    v2.y = Math.max(world.heightAt(v2.x, v2.z) + 4.5, c.y - 11);
    v3.copy(c).addScaledVector(beast.fwd, 4); v3.y -= 3.5;
    if (cam.snap) { camera.position.copy(v2); cam.tgt.copy(v3); }
    else { camera.position.lerp(v2, Math.min(1, dt * 2)); cam.tgt.lerp(v3, Math.min(1, dt * 2)); }
  } else if (cam.mode === 'side') {
    const f = beast.frames[1];
    v2.copy(f.pos).addScaledVector(f.x, cam.sideDist || 78); v2.y = world.heightAt(v2.x, v2.z) + 7;
    camera.position.copy(v2); cam.tgt.copy(f.pos); cam.tgt.y -= 8;
  } else {
    // third person orbit; the payoff pulls back to take in the whole animal
    let dist = cam.dist, e = 0;
    if (cam.cine > 0) { cam.cine -= dt; const u = 1 - cam.cine / cam.cineDur; e = sstep(0, 0.2, u) * (1 - sstep(0.82, 1, u)); dist = dist + (92 - dist) * e; }
    v1.copy(p); v1.y += 1.5;
    if (e > 0) v1.lerp(v3.copy(beast.P[24]).lerp(beast.center, 0.4), 0.55 * e);
    cam.tgt.lerp(v1, cam.snap ? 1 : 1 - Math.exp(-14 * dt));
    const pitch = cam.pitch + (0.05 - cam.pitch) * 0.6 * e;
    const cp = Math.cos(pitch);
    v2.set(Math.sin(cam.yaw) * cp, Math.sin(pitch), Math.cos(cam.yaw) * cp);
    // sphere-trace from the climber towards the camera so the beast never hides them, then keep clear of the fur
    let t = 2.2;
    while (t < dist) {
      camera.position.copy(cam.tgt).addScaledVector(v2, t);
      const d = beast.sdf(camera.position, hit);
      if (d < 0.9) break;
      t += Math.max(0.4, d * 0.8);
    }
    cam.free = cam.snap ? Math.min(t, dist) : Math.min(dist, t < cam.free ? t : cam.free + (t - cam.free) * Math.min(1, dt * 3));
    camera.position.copy(cam.tgt).addScaledVector(v2, cam.free);
    for (let i = 0; i < 3; i++) {
      const d = beast.sdf(camera.position, hit);
      if (d < 2.4) camera.position.addScaledVector(hit.n, 2.4 - d);
    }
    const gy = world.heightAt(camera.position.x, camera.position.z) + 0.7;
    if (camera.position.y < gy) camera.position.y = gy;
  }
  cam.snap = false;
  camera.lookAt(cam.tgt);
  if (cam.trauma > 0.001) {
    const s = cam.trauma * cam.trauma, t = time * 31;
    camera.position.x += s * 0.55 * Math.sin(t * 1.3); camera.position.y += s * 0.7 * Math.sin(t * 1.7 + 1); camera.rotation.z += s * 0.02 * Math.sin(t * 1.1 + 2);
    cam.trauma *= Math.exp(-2.6 * dt);
  }
  camera.updateProjectionMatrix();
}

// ------------------------------------------------------------------ simulation
function step(dt) {
  time += dt;
  readInput();
  beast.update(dt, climber);
  if (started) climber.update(dt, input, cam.yaw); else climber.update(dt, { x: 0, y: 0, jump: false, grip: false }, cam.yaw);
  input.jump = false;

  // lanterns
  for (const pod of beast.pods) {
    if (pod.lit) continue;
    v1.copy(climber.pos); v1.y += 0.9;
    if (v1.distanceTo(pod.pos) < 2.4 || climber.pos.distanceTo(pod.base) < 1.9) {
      pod.lit = true; lit++;
      sound.chime(lit - 1);
      const dots = $('lanterns').querySelectorAll('i'); for (let i = 0; i < 5; i++) dots[i].classList.toggle('lit', i < lit);
      $('lcount').textContent = `${lit} / 5 lanterns`;
      beast.allLit = lit === 5;
      if (pod.name === 'crown') {
        beast.setState('call'); climber.safe = true;
        cam.cine = cam.cineDur = 12;
        banner(lit === 5 ? 'All five lanterns are awake' : 'The Lanternback sings', lit === 5 ? 'The valley will remember this evening.' : `${5 - lit} still sleeping in its fur.`, 8);
      } else if (lit === 5) banner('All five lanterns are awake', 'The valley will remember this evening.', 8);
      else banner('A lantern wakes', { knee: 'at the knee', haunch: 'on the haunch', ridge: 'along the ridge', mane: 'in the mane' }[pod.name] || '', 3.5);
    }
  }
  if (climber.safe && cam.cine <= 0) climber.safe = false;

  updateCamera(dt);
  world.update(dt, time, camera);
  world.focusShadow(beast.center);
  const chest = camera.position.distanceTo(beast.P[21]);
  sound.update(climber.height, beast.breath, chest, Math.hypot(climber.vel.x, climber.vel.z));

  // HUD
  const ring = $('ring');
  ring.classList.toggle('on', started && (climber.stamina < 0.995 || climber.gripping));
  ring.classList.toggle('low', climber.exhausted || climber.stamina < 0.25);
  ringFg.setAttribute('stroke-dashoffset', (144.5 * (1 - climber.stamina)).toFixed(1));
  if (bannerT > 0) { bannerT -= dt; if (bannerT <= 0) $('banner').classList.remove('on'); }
}

let last = performance.now(), fpsAcc = 0, fpsN = 0, statT = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const raw = (now - last) / 1000; last = now;
  if (!ready) return;
  fpsAcc += raw; fpsN++;
  if (fpsAcc > 0.5) { fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; }
  if (!paused) step(Math.min(0.0334, Math.max(0.001, raw)));
  composer.render();
  statT -= raw;
  if (statT < 0) {
    statT = 0.25;
    $('fps').textContent = `${fps.toFixed(0)} fps`;
    $('alt').textContent = climber.height > 1 ? `${climber.height.toFixed(0)} m up` : '';
  }
}

// ------------------------------------------------------------------ boot
function init() {
  world = createWorld(scene, renderer);
  beast = new Beast(scene, world, { x: 30, z: 40, yaw: -2.81, shells: FUR[furIdx][1] });
  applyFur();
  climber = new Climber(scene, world, beast);
  climber.pos.copy(beast.center).addScaledVector(WIDE_DIR, 62).addScaledVector(beast.fwd, 14);
  climber.pos.y = world.heightAt(climber.pos.x, climber.pos.z);
  climber.facing.copy(WIDE_DIR).negate();
  climber.onLand = (v) => { sound.land(v); if (v > 6) world.puffSmall(climber.pos); };
  climber.onStep = () => sound.step();

  beast.on('footfall', (pos, strength) => {
    world.puff(pos, strength);
    const d = pos.distanceTo(camera.position);
    v1.copy(pos).sub(camera.position).normalize();
    v2.setFromMatrixColumn(camera.matrixWorld, 0);
    sound.thump(d, clamp(v1.dot(v2), -1, 1), strength);
    const dp = pos.distanceTo(climber.pos);
    cam.trauma = Math.min(1, cam.trauma + 0.75 * strength / (1 + (dp / 20) ** 2) + (climber.onBeast ? 0.16 : 0));
  });
  beast.on('shake', () => { sound.rumble(); if (climber.onBeast) banner('It is going to shake', 'Hold on to the fur.', 3.2); });
  beast.on('call', () => sound.call(camera.position.distanceTo(beast.headPos)));

  cam.snap = true;
  step(1 / 60);
  renderer.compile(scene, camera);
  ready = true;
  $('title').classList.add('ready');
  $('loading').textContent = isTouch ? 'Tap to begin' : 'Click to begin';
}

$('title').addEventListener('click', () => {
  if (!ready || started) return;
  started = true;
  $('title').classList.add('gone');
  sound.start();
  cam.mode = 'follow'; cam.tgt.copy(climber.pos);
  canvas.focus();
  if (!isTouch) { try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* ignore */ } }
  setTimeout(() => banner('Climb', 'Five lanterns sleep in its fur: knee, haunch, ridge, mane, crown.', 6), 1800);
});

// ------------------------------------------------------------------ debug / capture hooks
window.__shot = async () => {
  // render one clean 16:9 frame at 1920x1080 whatever the window shape, then hand back a 960x540 JPEG
  const pr = renderer.getPixelRatio(), W = 1920, H = 1080, asp = camera.aspect;
  renderer.setPixelRatio(1); renderer.setSize(W, H, false); composer.setPixelRatio(1); composer.setSize(W, H);
  camera.aspect = W / H; camera.updateProjectionMatrix();
  if (cam.mode === 'wide' || cam.mode === 'intro') { cam.snap = true; updateCamera(0); }
  if (world) world.update(0, time, camera);
  composer.render();
  const c = document.createElement('canvas'); c.width = 960; c.height = 540;
  c.getContext('2d').drawImage(canvas, 0, 0, 960, 540);
  renderer.setPixelRatio(pr); camera.aspect = asp; resize();
  composer.render();
  return new Promise((r) => c.toBlob(r, 'image/jpeg', 0.92));
};
window.__debug = {
  get beast() { return beast; }, get climber() { return climber; }, get world() { return world; }, sound, cam, cam3: camera, renderer, scene,
  get fps() { return fps; },
  start() { $('title').click(); },
  teleport(where) { climber.teleport(where); cam.snap = true; },
  camera(mode, opt) { cam.mode = mode === 'follow' || !mode ? 'follow' : mode; cam.snap = true; if (opt) Object.assign(cam, opt); if (mode === 'wide') { climber.teleport('ground'); climber.pos.copy(beast.frames[2].pos).addScaledVector(beast.fwd, 18).addScaledVector(WIDE_DIR, 40); climber.pos.y = world.heightAt(climber.pos.x, climber.pos.z); climber.facing.copy(WIDE_DIR).negate(); } },
  state(s) { beast.setState(s); },
  pause(p = true) { paused = p; },
  // free camera: positions are [x, y, z]; rel = true makes them relative to the mid girdle frame (left, up, forward)
  look(pos, tgt, fov = 50, rel = true) {
    cam.mode = 'free';
    const f = beast.frames[1], w = (a) => rel ? new THREE.Vector3().copy(f.pos).addScaledVector(f.x, a[0]).addScaledVector(f.y, a[1]).addScaledVector(f.z, a[2]) : new THREE.Vector3(...a);
    camera.position.copy(w(pos)); camera.fov = fov; camera.updateProjectionMatrix(); camera.lookAt(w(tgt));
    world.update(0, time, camera); composer.render();
  },
  // deterministic stepping for captures in throttled tabs
  advance(sec, h = 1 / 60) { for (let t = 0; t < sec - 1e-6; t += h) step(h); composer.render(); },
  sim(sec, h = 1 / 60, each) { for (let t = 0; t < sec - 1e-6; t += h) { step(h); if (each) each(); } },
  info() {
    return { fps: +fps.toFixed(1), mode: climber.mode, stamina: +climber.stamina.toFixed(2), state: beast.state, speed: +beast.speed.toFixed(2), lit,
      pos: climber.pos.toArray().map((n) => +n.toFixed(2)), bone: climber.bone, calls: renderer.info.render.calls, tris: renderer.info.render.triangles };
  },
};

setTimeout(init, 60);
requestAnimationFrame(frame);
