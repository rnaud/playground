// Murmuration: the evening itself. Sets up WebGPU, runs the flock's compute passes every frame, and
// looks after the two ways of being here: flying the falcon, or watching from the marsh.

import * as THREE from 'three/webgpu';
import { createSim, ROOST } from './sim.js';
import { createBirds } from './birds.js';
import { createWorld } from './world.js';
import { createFalcon } from './falcon.js';
import { createAudio } from './audio.js';

const $ = (id) => document.getElementById(id);
const title = $('title');
const fail = (msg) => { title.classList.add('fail'); $('blurb').innerHTML = msg; document.querySelector('#title .over').textContent = 'this one needs WebGPU'; };

const params = new URLSearchParams(location.search);
const N = Math.round(THREE.MathUtils.clamp(Number(params.get('n')) || 1e6, 20000, 4e6));
const CYCLE = Number(params.get('cycle')) || 330;                 // seconds for one whole evening

async function boot() {
  if (params.has('nogpu') || !navigator.gpu || !(await navigator.gpu.requestAdapter().catch(() => null))) {
    fail('Murmuration runs its million birds in WebGPU compute shaders, and this browser has no WebGPU. It works in current Chrome, Edge and Safari; in Firefox it may need to be switched on.');
    return;
  }
  const canvas = $('scene');
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: params.has('aa') ? params.get('aa') !== '0' : devicePixelRatio < 1.5, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight, false);
  await renderer.init();
  if (!renderer.backend.isWebGPUBackend) { fail('WebGPU could not be started on this device, and the flock cannot be simulated without it.'); return; }

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.4, 14000);
  const world = createWorld(scene);
  const sim = createSim(N);
  const birds = createBirds(sim, world);
  scene.add(birds.mirror, birds.mesh);
  const falcon = createFalcon(scene);
  falcon.setVisible(false);
  const audio = createAudio();

  // ---- state ---------------------------------------------------------------------------------------
  let mode = 'intro';                                             // intro | falcon | observe
  let evening = THREE.MathUtils.clamp(Number(params.get('t')) || 0, 0, 1), scrubbing = false, wrapping = false;
  let simTime = 0, launch = 0, fps = 60, frames = 0, lastT = performance.now();
  const flock = { c: new THREE.Vector3(0, 160, 0), spread: 200, top: 250, flying: 1, rhoFalcon: 0, rhoCam: 0, waveCam: 0, waveFalcon: 0 };
  const orbit = { az: 0.16, el: -0.19, dist: 760, fit: 1, target: new THREE.Vector3(0, 150, 0), idle: 99 };
  const pass = { active: false, from: new THREE.Vector3(), dir: new THREE.Vector3(), s: 0, len: 0 };
  const pulse = { t: 0, next: 7 };
  const game = { strikes: 0, best: 0, acc: 0, inPass: false };
  const input = { x: 0, y: 0, stoop: false };
  const keys = new Set();
  const tune = { minPx: 0.8 * THREE.MathUtils.clamp((1e6 / N) ** 0.2, 0.85, 1.5) };

  // ---- HUD -----------------------------------------------------------------------------------------
  $('count').textContent = N.toLocaleString('en-US');
  if (N !== 1e6) $('blurb').textContent = $('blurb').textContent.replace('A million', N.toLocaleString('en-US'));
  const sel = $('n');
  if (![...sel.options].some((o) => Number(o.value) === N)) sel.add(new Option(N >= 1e6 ? (N / 1e6).toFixed(1) + ' m' : Math.round(N / 1000) + ' k', N));
  sel.value = String(N);
  sel.onchange = () => { params.set('n', sel.value); location.search = params.toString(); };
  const hints = {
    falcon: '<kbd>A D</kbd> or <kbd>&larr; &rarr;</kbd> bank &middot; <kbd>W S</kbd> climb and dive &middot; hold <kbd>Shift</kbd> or <kbd>Space</kbd> to stoop &middot; or drag to steer &middot; <kbd>O</kbd> watch &middot; <kbd>M</kbd> sound &middot; <kbd>H</kbd> hide',
    observe: 'drag to look around &middot; scroll to move closer &middot; click the flock to send a falcon through it &middot; <kbd>O</kbd> fly &middot; <kbd>M</kbd> sound &middot; <kbd>H</kbd> hide',
  };
  function setMode(m) {
    mode = m;
    document.body.classList.remove('intro');
    document.body.classList.toggle('falcon', m === 'falcon');
    $('mode').textContent = m === 'falcon' ? 'falcon' : 'watching';
    $('modeBtn').textContent = m === 'falcon' ? 'Watch' : 'Fly';
    $('hint').innerHTML = hints[m];
    falcon.setVisible(m === 'falcon');
    if (m === 'falcon') {
      // start on the camera's side of the flock, heading for it
      const from = camera.position.clone().sub(flock.c).setY(0).normalize();
      falcon.pos.copy(flock.c).addScaledVector(from, Math.min(430, flock.spread + 260)); falcon.pos.y = THREE.MathUtils.clamp(flock.c.y + 50, 60, 420);
      falcon.yaw = Math.atan2(from.x, from.z); falcon.pitch = -0.05; falcon.roll = 0; falcon.speed = falcon.cruise;
      falcon.update(0, input); falcon.snapCamera(camera);
    } else { camera.fov = 50; camera.updateProjectionMatrix(); pass.active = false; }
  }
  let toastT = 0;
  const toast = (big, small) => { const t = $('toast'); t.firstElementChild.textContent = big; t.lastElementChild.textContent = small; t.classList.add('on'); toastT = 2.6; };
  const PHASES = [[0.2, 'Golden hour'], [0.42, 'Sunset'], [0.66, 'Afterglow'], [0.82, 'Blue hour'], [2, 'Roosting']];

  $('fly').onclick = () => { audio.start(); title.classList.add('gone'); setMode('falcon'); };
  $('watch').onclick = () => { audio.start(); title.classList.add('gone'); setMode('observe'); };
  $('modeBtn').onclick = () => { audio.start(); setMode(mode === 'falcon' ? 'observe' : 'falcon'); };
  const syncMute = () => { $('mute').textContent = audio.muted ? 'Muted' : 'Sound'; };
  $('mute').onclick = () => { audio.start(); audio.setMuted(!audio.muted); syncMute(); };
  const slider = $('time');
  slider.addEventListener('input', () => { evening = Number(slider.value); scrubbing = true; });
  slider.addEventListener('change', () => { scrubbing = false; slider.blur(); });

  addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (mode === 'intro') { if (e.code === 'Enter') $('fly').click(); return; }
    keys.add(e.code);
    if (e.code === 'KeyO') $('modeBtn').click();
    if (e.code === 'KeyM') $('mute').click();
    if (e.code === 'KeyH') document.body.classList.toggle('quiet');
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());

  // pointers: drag steers the falcon (a second finger, or the right button, stoops); in watch mode it orbits
  const ptrs = new Map(); let stick = null, moved = 0;
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    audio.start();
    canvas.setPointerCapture(e.pointerId);
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, button: e.button });
    if (ptrs.size === 1) { stick = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: 0, y: 0, right: e.button === 2 }; moved = 0; }
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = ptrs.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    if (!stick || stick.id !== e.pointerId) return;
    moved += Math.abs(dx) + Math.abs(dy);
    if (mode === 'falcon') { stick.x = THREE.MathUtils.clamp((e.clientX - stick.x0) / 90, -1, 1); stick.y = THREE.MathUtils.clamp(-(e.clientY - stick.y0) / 90, -1, 1); }
    else { orbit.az -= dx * 0.0045; orbit.el = THREE.MathUtils.clamp(orbit.el + dy * 0.0035, -0.6, 1.2); orbit.idle = 0; }
  });
  const release = (e) => {
    if (!ptrs.delete(e.pointerId)) return;
    if (stick && stick.id === e.pointerId) {
      if (mode === 'observe' && moved < 6 && e.type === 'pointerup') predatorPass(e.clientX, e.clientY);
      stick = null;
    }
  };
  canvas.addEventListener('pointerup', release); canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); if (mode !== 'falcon') { orbit.dist = THREE.MathUtils.clamp(orbit.dist * Math.exp(e.deltaY * 0.0012), 120, 1500); orbit.idle = 0; } }, { passive: false });

  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
  function predatorPass(cx, cy) {
    ndc.set((cx / innerWidth) * 2 - 1, 1 - (cy / innerHeight) * 2);
    ray.setFromCamera(ndc, camera);
    const s = Math.max(120, v1.copy(flock.c).sub(ray.ray.origin).dot(ray.ray.direction));
    const reach = flock.spread * 1.05 + 70;
    pass.from.copy(ray.ray.origin).addScaledVector(ray.ray.direction, Math.max(10, s - reach));
    pass.dir.copy(ray.ray.direction); pass.len = reach * 2; pass.s = 0; pass.active = true;
  }

  function resize() {
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize);

  // ---- probe readback: a handful of floats about the flock, a few times a second ---------------------
  let probing = false;
  async function readProbe() {
    if (probing) return; probing = true;
    try {
      renderer.compute(sim.probeK);
      const d = new Float32Array(await renderer.getArrayBufferAsync(sim.probe.value));
      if (d[3] > 0.002 && Number.isFinite(d[0])) { flock.c.set(d[0], d[1], d[2]); flock.spread = d[8]; flock.top = d[9]; }
      flock.flying = d[3]; flock.rhoFalcon = d[4]; flock.rhoCam = d[5]; flock.waveCam = d[7]; flock.waveFalcon = d[10];
    } catch (e) { /* a lost readback is not worth stopping for */ }
    probing = false;
  }

  // ---- one frame -------------------------------------------------------------------------------------
  const camDir = new THREE.Vector3(), smooth = (a, b, x) => { const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  function step(dt, real) {
    simTime += dt;
    const u = sim.u;

    // the evening moves on by itself, unless someone is holding the slider
    if (!scrubbing && !wrapping && mode !== 'intro') evening += real / CYCLE;
    if (evening >= 1 && !wrapping) {
      wrapping = true; $('night').classList.add('on');
      setTimeout(() => { evening = 0; game.inPass = false; setTimeout(() => { $('night').classList.remove('on'); wrapping = false; }, 900); }, 2600);
    }
    evening = Math.min(evening, 1);
    if (!scrubbing) slider.value = evening;
    $('phase').textContent = PHASES.find((p) => evening < p[0])[1];
    world.setEvening(evening);
    const roost = smooth(0.82, 0.9, evening);
    launch = roost > 0 ? -1 : Math.max(0, launch) + dt;

    // where the flock wants to be: a point that wanders over the marsh, and at the end sinks into the reeds
    const t = simTime;
    v1.set(Math.cos(t * 0.057) * 210 + Math.sin(t * 0.031 + 1) * 110, 175 + Math.sin(t * 0.071) * 70 + Math.sin(t * 0.163) * 22, Math.sin(t * 0.049 + 2) * 190 + Math.cos(t * 0.037) * 90);
    v2.set(ROOST.x, 150 - 125 * smooth(0.25, 0.9, roost), ROOST.z);
    u.attr.value.copy(v1).lerp(v2, roost);
    u.swirl.value = Math.sin(t * 0.043) * 1.2 + roost * 1.6;
    u.roost.value = roost; u.launch.value = launch;
    u.yMin.value = 45 - 80 * roost; u.yMax.value = 400 - 230 * roost;
    u.noise.value = 4.0 * (1 - roost * 0.6);
    u.dt.value = dt; u.time.value = simTime;
    u.waveK.value = Math.min(0.3, (72 * dt / 10) ** 2);

    // spontaneous shivers: now and then a ripple starts somewhere in the flock for no reason at all
    pulse.t -= dt; pulse.next -= dt;
    if (pulse.next < 0) { pulse.next = 6 + Math.random() * 9; pulse.t = 0.28; u.pulse.value.set((Math.random() - 0.5) * flock.spread * 1.5, (Math.random() - 0.5) * flock.spread * 0.5, (Math.random() - 0.5) * flock.spread * 1.5).add(flock.c); }
    u.pulsePower.value = pulse.t > 0 ? 1.7 : 0;

    // the predator: the falcon itself, or an unseen one sent through by a click
    if (mode === 'falcon') {
      input.x = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) + (stick ? stick.x : 0);
      input.y = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) + (stick ? stick.y : 0);
      input.stoop = keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('Space') || ptrs.size > 1 || !!(stick && stick.right);
      falcon.update(dt, input);
      falcon.chase(camera, dt);
      u.pred.value.copy(falcon.pos); u.predVel.value.copy(falcon.vel);
      u.predPower.value = THREE.MathUtils.clamp(falcon.speed / 30, 0.6, 2.8);
      u.predR.value = 13 + falcon.speed * 0.32;
      u.probeAt.value.copy(falcon.pos).addScaledVector(falcon.vel, 0.55);
      score(dt);
    } else {
      if (pass.active) {
        pass.s += 100 * dt;
        u.pred.value.copy(pass.from).addScaledVector(pass.dir, pass.s); u.predVel.value.copy(pass.dir).multiplyScalar(100);
        u.predPower.value = 2.4; u.predR.value = 62;
        if (pass.s > pass.len) pass.active = false;
      } else { u.predPower.value = 0; u.pred.value.set(0, -900, 0); }
      // orbit camera, looking at a lazily followed flock
      orbit.idle += real;
      if (orbit.idle > 5 || mode === 'intro') orbit.az += real * 0.012;
      v1.copy(flock.c); v1.y = Math.max(60, v1.y * 0.85 + 20);
      orbit.target.lerp(v1, 1 - Math.exp(-real * 0.5));
      const ce = Math.cos(orbit.el);
      orbit.fit += (THREE.MathUtils.clamp(flock.spread / 170, 0.8, 1.6) - orbit.fit) * (1 - Math.exp(-real * 0.4));
      const od = Math.min(1250, orbit.dist * orbit.fit);
      camera.position.set(orbit.target.x + Math.sin(orbit.az) * ce * od, Math.max(7, orbit.target.y + Math.sin(orbit.el) * od), orbit.target.z + Math.cos(orbit.az) * ce * od);
      camera.up.set(0, 1, 0); camera.lookAt(orbit.target);
    }
    u.cam.value.copy(camera.position);

    birds.u.minPx.value = tune.minPx * renderer.getPixelRatio();
    birds.u.px.value = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / (innerHeight * renderer.getPixelRatio());
    world.update(camera, simTime);

    // sound follows what is near the listener
    const dist = camera.position.distanceTo(flock.c), rho0 = u.rho0.value;
    const near = Math.min(1.3, flock.flying * (0.9 / (1 + (Math.max(0, dist - flock.spread * 0.7) / 230) ** 2) + Math.min(1, flock.rhoCam / rho0) * 0.7));
    audio.set({ near, alarm: Math.min(1, flock.waveCam * 1.2 + (mode === 'falcon' ? flock.waveFalcon * 0.5 : (pass.active ? 0.6 : 0))), speed: mode === 'falcon' ? falcon.speed : 0, evening });

    if (toastT > 0 && (toastT -= real) <= 0) $('toast').classList.remove('on');
    if (mode === 'falcon') arrow(); else $('arrow').style.opacity = 0;
  }

  // a strike is a fast pass through thick flock; its "wave" is roughly how many birds it sent scattering
  function score(dt) {
    const dense = flock.rhoFalcon / sim.u.rho0.value, fast = falcon.speed > 36;
    if (fast && dense > 0.2) {
      game.inPass = true;
      game.acc += flock.rhoFalcon * Math.PI * (sim.u.predR.value * 1.6) ** 2 * falcon.speed * dt;
    } else if (game.inPass && (dense < 0.06 || !fast)) {
      game.inPass = false;
      if (game.acc > N * 0.004) {
        const wave = Math.round(game.acc / 100) * 100;
        game.strikes++; const best = wave > game.best; if (best) game.best = wave;
        $('strikes').textContent = game.strikes; $('best').textContent = game.best.toLocaleString('en-US');
        toast(best && game.strikes > 1 ? 'Best wave' : 'Strike', wave.toLocaleString('en-US') + ' starlings scattered');
      }
      game.acc = 0;
    }
  }

  // a small pointer at the edge of the screen when the flock is out of view
  function arrow() {
    const el = $('arrow');
    v1.copy(flock.c).project(camera);
    camera.getWorldDirection(camDir);
    const behind = v2.copy(flock.c).sub(camera.position).dot(camDir) < 0;
    if (!behind && Math.abs(v1.x) < 0.8 && Math.abs(v1.y) < 0.8) { el.style.opacity = 0; return; }
    let x = v1.x, y = v1.y; if (behind) { x = -x; y = -y; }
    const m = Math.max(Math.abs(x), Math.abs(y)) || 1; x = x / m * 0.86; y = y / m * 0.8;
    el.style.opacity = 1; el.style.left = ((x * 0.5 + 0.5) * innerWidth) + 'px'; el.style.top = ((0.5 - y * 0.5) * innerHeight) + 'px';
    el.style.transform = `rotate(${Math.atan2(-y, x)}rad)`;
    el.firstElementChild.style.transform = `rotate(${-Math.atan2(-y, x)}rad)`;
    el.firstElementChild.textContent = Math.round(camera.position.distanceTo(flock.c) / 10) * 10 + ' m';
  }

  function frame(_, __, forced) {
    const now = performance.now(), real = forced || Math.min(0.25, (now - lastT) / 1000); lastT = now;
    const dt = Math.min(real, 1 / 30);
    fps += (1 / Math.max(real, 1e-4) - fps) * 0.05;
    step(dt, real);
    renderer.compute(sim.steps);
    if (++frames % 5 === 0) readProbe();
    renderer.render(scene, camera);
    if (frames % 20 === 0) $('fps').textContent = Math.round(fps);
  }

  // let the flock find its shape for a moment before anyone sees it
  await renderer.compileAsync(scene, camera);
  sim.u.dt.value = 1 / 60;
  step(1 / 60, 0);
  for (let i = 0; i < 90; i++) { simTime += 1 / 60; sim.u.time.value = simTime; renderer.compute(sim.steps); if (i % 30 === 29) await new Promise((r) => setTimeout(r, 0)); }
  await readProbe();
  orbit.target.copy(flock.c);
  lastT = performance.now();
  renderer.setAnimationLoop(frame);
  title.classList.add('ready');
  if (params.has('watch')) $('watch').click();

  // ---- hooks for the preview card ---------------------------------------------------------------------
  window.__stats = () => ({ n: N, fps: Math.round(fps * 10) / 10, mode, evening, flock: { x: flock.c.x, y: flock.c.y, z: flock.c.z, spread: flock.spread, flying: flock.flying, rhoFalcon: flock.rhoFalcon } });
  window.__shot = async () => {
    renderer.render(scene, camera);
    const c = document.createElement('canvas'); c.width = 960; c.height = 540;
    const sw = canvas.width, sh = canvas.height, k = Math.max(960 / sw, 540 / sh), w = 960 / k, h = 540 / k;
    c.getContext('2d').drawImage(canvas, (sw - w) / 2, (sh - h) / 2, w, h, 0, 0, 960, 540);
    return new Promise((res) => c.toBlob(res, 'image/jpeg', 0.92));
  };
  window.__m = { run: async (seconds) => { for (let i = 0; i < seconds * 60; i++) { frame(0, 0, 1 / 60); if (i % 20 === 19) { await renderer.backend.device.queue.onSubmittedWorkDone(); await new Promise((r) => setTimeout(r, 0)); } } },
    bench: async (n = 120) => { renderer.setAnimationLoop(null); await renderer.backend.device.queue.onSubmittedWorkDone(); const t = performance.now(); for (let i = 0; i < n; i++) frame(0, 0, 1 / 60); await renderer.backend.device.queue.onSubmittedWorkDone(); const ms = (performance.now() - t) / n; renderer.setAnimationLoop(frame); return ms; },
    keys, tune, sim, birds, world, falcon, orbit, camera, renderer, flock, setMode, setEvening: (t) => { evening = t; }, predatorPass };
}

boot().catch((e) => { console.error(e); fail('Something went wrong while starting WebGPU: ' + (e && e.message ? e.message : e)); });
