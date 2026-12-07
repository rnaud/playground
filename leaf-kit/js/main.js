import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { buildRig } from './rig.js';
import { Character, PRINCIPLES } from './motion.js';

const $ = (id) => document.getElementById(id);
const canvas = $('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NoToneMapping;        // flat gouache colour, straight from the sheet

const scene = new THREE.Scene();
const PAPER = new THREE.Color(0xfbf3e0);
scene.background = PAPER;
scene.fog = new THREE.Fog(PAPER, 9, 20);

const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 60);
camera.position.set(2.5, 1.45, 3.9);
const controls = new OrbitControls(camera, canvas);
controls.target.set(0, 0.42, 0);
controls.enableDamping = true; controls.enablePan = false;
controls.minDistance = 1.6; controls.maxDistance = 9; controls.maxPolarAngle = Math.PI * 0.49;

// ---------------------------------------------------------------- light + stage
const hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1.2); scene.add(hemi);
const key = new THREE.DirectionalLight(0xffffff, 2.0);
key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 5; key.shadow.bias = -0.0004;
Object.assign(key.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2, near: 0.5, far: 14 });
scene.add(key, key.target);
const rim = new THREE.DirectionalLight(0x9fd8e0, 0); scene.add(rim, rim.target);

// A watercolour meadow: a pale green wash, darker blooms, grass ticks and a few flowers.
function groundTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 1024;
  const g = c.getContext('2d');
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  g.fillStyle = '#d3dba4'; g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 90; i++) {
    const x = rnd() * 1024, y = rnd() * 1024, r = 50 + rnd() * 130;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, rnd() < 0.5 ? 'rgba(168,190,112,.3)' : 'rgba(232,232,180,.3)'); gr.addColorStop(1, 'rgba(190,205,140,0)');
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  g.strokeStyle = 'rgba(110,140,70,.55)'; g.lineWidth = 2.2; g.lineCap = 'round';
  for (let i = 0; i < 520; i++) {
    const x = rnd() * 1024, y = rnd() * 1024;
    for (let k = -1; k <= 1; k++) { g.beginPath(); g.moveTo(x + k * 4, y); g.lineTo(x + k * 7, y - 9 - rnd() * 5); g.stroke(); }
  }
  for (let i = 0; i < 70; i++) {
    const x = rnd() * 1024, y = rnd() * 1024;
    g.fillStyle = rnd() < 0.6 ? '#fffaf0' : '#f6d27a';
    for (let k = 0; k < 5; k++) { g.beginPath(); g.arc(x + Math.cos(k * 1.257) * 4, y + Math.sin(k * 1.257) * 4, 2.6, 0, 7); g.fill(); }
    g.fillStyle = '#e9a23b'; g.beginPath(); g.arc(x, y, 2, 0, 7); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
const ground = new THREE.Mesh(new THREE.CircleGeometry(3.7, 96), new THREE.MeshStandardMaterial({ map: groundTexture(), roughness: 0.95 }));
ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
const lip = new THREE.Mesh(new THREE.CylinderGeometry(3.7, 3.78, 0.12, 96, 1, true), new THREE.MeshStandardMaterial({ color: 0xb9c48a, roughness: 0.9 }));
lip.position.y = -0.06; scene.add(lip);
const marker = new THREE.Mesh(new THREE.RingGeometry(0.07, 0.095, 40), new THREE.MeshBasicMaterial({ color: 0xb5562a, transparent: true, opacity: 0 }));
marker.rotation.x = -Math.PI / 2; marker.position.y = 0.004; scene.add(marker);

// ---------------------------------------------------------------- dust + trails
const dust = Array.from({ length: 28 }, () => {
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), new THREE.MeshBasicMaterial({ color: 0xf3ead2, transparent: true, opacity: 0 }));
  m.userData = { life: 0, v: new THREE.Vector3() }; scene.add(m); return m;
});
let dustI = 0;
function puff(pos, strength) {
  const n = Math.round(4 + strength * 7);
  for (let i = 0; i < n; i++) {
    const m = dust[dustI++ % dust.length], a = Math.random() * 6.283;
    m.position.set(pos.x + Math.cos(a) * 0.06, 0.02, pos.z + Math.sin(a) * 0.06);
    m.userData.v.set(Math.cos(a) * (0.5 + Math.random() * 0.5) * strength, 0.25 + Math.random() * 0.3, Math.sin(a) * (0.5 + Math.random() * 0.5) * strength);
    m.userData.life = 1; m.scale.setScalar(0.5 + Math.random() * 0.6);
  }
}
const TRAIL = 70;
function makeTrail(color) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRAIL * 3), 3));
  const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.85 }));
  line.frustumCulled = false; line.visible = false; scene.add(line);
  return { line, n: 0 };
}
function pushTrail(tr, p) {
  const a = tr.line.geometry.attributes.position.array;
  if (tr.n === 0) for (let i = 0; i < TRAIL; i++) a.set([p.x, p.y, p.z], i * 3);
  a.copyWithin(3, 0, (TRAIL - 1) * 3); a[0] = p.x; a[1] = p.y; a[2] = p.z;
  tr.n++; tr.line.geometry.attributes.position.needsUpdate = true;
}
const trails = [makeTrail(0xd9552b), makeTrail(0x1f8587), makeTrail(0xe9a224)];

// ---------------------------------------------------------------- UI
const ui = { auto: true, trails: false, slow: false };
let char = null;
const list = $('list');
PRINCIPLES.forEach(([k, name, note], i) => {
  const li = document.createElement('li');
  li.innerHTML = `<label><input type="checkbox" checked data-k="${k}"><b><i>${String(i + 1).padStart(2, '0')}</i>${name}</b><small>${note}</small></label>`;
  list.append(li);
});
const sync = () => list.querySelectorAll('input').forEach((el) => {
  if (char) char.P[el.dataset.k] = el.checked;
  el.closest('li').classList.toggle('off', !el.checked);
});
list.addEventListener('change', sync);
const setAll = (v) => { list.querySelectorAll('input').forEach((el) => { el.checked = v; }); sync(); };
$('allOn').onclick = () => setAll(true);
$('allOff').onclick = () => setAll(false);
$('close').onclick = () => { $('panel').classList.add('closed'); resize(); };
$('open').onclick = () => { $('panel').classList.remove('closed'); resize(); };
$('ex').oninput = (e) => { if (char) char.params.ex = +e.target.value; };
$('weight').oninput = (e) => { if (char) char.params.weight = +e.target.value; };
const toggle = (id, key, fn) => { $(id).onclick = () => { ui[key] = !ui[key]; $(id).setAttribute('aria-pressed', ui[key]); fn && fn(); }; };
toggle('tAuto', 'auto', () => { goal = null; });
toggle('tTrails', 'trails', () => trails.forEach((t) => { t.line.visible = ui.trails; t.n = 0; }));
toggle('tSlow', 'slow');
$('bJump').onclick = () => char?.jump();
$('bWave').onclick = () => char?.play('wave');
$('bTake').onclick = () => char?.play('take');

// ---------------------------------------------------------------- input
const keys = new Set();
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' && e.target.type !== 'checkbox' && e.target.type !== 'range') return;
  keys.add(e.code);
  if (e.code === 'Space') { e.preventDefault(); char?.jump(); }
  if (e.code === 'Digit1') char?.play('wave');
  if (e.code === 'Digit2') char?.play('take');
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());

const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const cursor = new THREE.Vector3(); let cursorAge = 99, goal = null, down = null;
function groundAt(e, out) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  return ray.ray.intersectPlane(plane, out);
}
canvas.addEventListener('pointermove', (e) => { if (groundAt(e, cursor)) cursorAge = 0; });
canvas.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
canvas.addEventListener('pointerup', (e) => {
  if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
  const p = new THREE.Vector3();
  if (groundAt(e, p) && Math.hypot(p.x, p.z) < 3.4) { goal = p; marker.position.set(p.x, 0.004, p.z); marker.material.opacity = 0.9; pilot.wait = 5; }
});

// ---------------------------------------------------------------- autopilot: a little unscripted performance
const pilot = { wait: 1.2, run: false, look: new THREE.Vector3(0, 0.6, 3) };
function autopilot(dt) {
  if (goal || !ui.auto) return;
  pilot.wait -= dt;
  if (pilot.wait > 0) return;
  const roll = Math.random();
  if (roll < 0.2) { char.jump(); pilot.wait = 1.6; }
  else if (roll < 0.34) { char.play('wave'); pilot.wait = 3; }
  else if (roll < 0.46) { char.play('take'); pilot.wait = 2.4; }
  else {
    const a = Math.random() * 6.283, r = 0.6 + Math.random() * 2.1;
    goal = new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r);
    pilot.run = Math.random() < 0.35; pilot.auto = true;
    pilot.wait = 0.9 + Math.random() * 1.6;
  }
}

const move = new THREE.Vector2(), look = new THREE.Vector3(), fwd = new THREE.Vector3(), right = new THREE.Vector3();
function readInput(dt) {
  let x = 0, z = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) z += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) z -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) x += 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) x -= 1;
  let run = keys.has('ShiftLeft') || keys.has('ShiftRight');
  move.set(0, 0);
  if (x || z) {
    camera.getWorldDirection(fwd); fwd.y = 0; fwd.normalize(); right.set(-fwd.z, 0, fwd.x);
    move.set(fwd.x * z + right.x * x, fwd.z * z + right.z * x).normalize();
    goal = null; pilot.wait = 6; marker.material.opacity = 0;
  } else if (goal) {
    const dx = goal.x - char.pos.x, dz = goal.z - char.pos.z, d = Math.hypot(dx, dz);
    if (d < 0.07) { goal = null; pilot.auto = false; }
    else { move.set(dx / d, dz / d).multiplyScalar(Math.min(1, 0.25 + d * 2.2)); if (pilot.auto) run = pilot.run && d > 0.5; }
  }
  marker.material.opacity = Math.max(0, marker.material.opacity - (goal ? 0 : dt * 2));
  cursorAge += dt;
  // look at the cursor while it moves, at where it is going while walking, else at the viewer
  if (cursorAge < 3) look.set(cursor.x, 0.45, cursor.z);
  else if (goal) look.set(goal.x, 0.5, goal.z);
  else look.copy(camera.position);
  return { move, run, look };
}

// ---------------------------------------------------------------- loop
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h;
  // keep the character clear of the panel: shift the view centre left by half the panel's width
  const open = !$('panel').classList.contains('closed') && w > 760;
  if (open) camera.setViewOffset(w, h, 172, 0, w, h); else camera.clearViewOffset();
  $('vignette').style.setProperty('--cx', open ? `${50 - 17200 / w}%` : '50%');
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

const clock = new THREE.Clock(), focus = new THREE.Vector3(0, 0.5, 0), tmp = new THREE.Vector3(), tp = new THREE.Vector3();
let stageK = 1;
function frame() {
  requestAnimationFrame(frame);
  const raw = Math.min(clock.getDelta(), 1 / 20);
  let dt = raw * (ui.slow ? 0.22 : 1);
  if (char && !ui.paused) {
    if (char.hitStop > 0) { char.hitStop -= raw; dt *= 0.12; }
    dt = Math.max(dt, 1e-4);
    autopilot(dt);
    char.update(dt, readInput(dt));

    // staging: follow with lead room, keep the key light and the vignette on the character
    const st = char.P.staging;
    stageK += ((st ? 1 : 0) - stageK) * (1 - Math.exp(-4 * raw));
    tmp.set(0, 0.5, 0);
    if (st) tmp.set(char.pos.x + char.vel.x * 0.45, 0.5 + char.y * 0.5, char.pos.z + char.vel.z * 0.45);
    tmp.sub(focus).multiplyScalar(1 - Math.exp(-3 * raw));
    focus.add(tmp); camera.position.add(tmp); controls.target.copy(focus);
    $('vignette').style.opacity = stageK;
    hemi.intensity = 1.9 - 0.9 * stageK; key.intensity = 0.9 + 1.5 * stageK; rim.intensity = 1.1 * stageK;
    key.target.position.copy(char.pos); key.position.set(char.pos.x + 2.2, 4.6, char.pos.z + 2.6);
    rim.target.position.copy(char.pos); rim.position.set(char.pos.x - 3, 2.2, char.pos.z - 3.5);

    if (ui.trails) {
      pushTrail(trails[0], char.rig.arms[0].wrist.getWorldPosition(tp));
      pushTrail(trails[1], char.rig.legs[1].ankle.getWorldPosition(tp));
      pushTrail(trails[2], char.rig.antennaBall.getWorldPosition(tp));
    }
    const d = char.debug;
    $('readout').textContent = `${d.state} · ${d.speed.toFixed(2)} m/s · gait ${d.phase.toFixed(2)} · squash ${d.sq.toFixed(2)}`;
  }
  for (const m of dust) {
    const u = m.userData; if (u.life <= 0) continue;
    u.life -= dt * 1.9; m.position.addScaledVector(u.v, dt); u.v.multiplyScalar(Math.exp(-3.5 * dt));
    m.material.opacity = Math.max(0, u.life) * 0.55; m.scale.multiplyScalar(1 + dt * 1.6);
  }
  controls.update();
  renderer.render(scene, camera);
}

buildRig().then((rig) => {
  scene.add(rig.root);
  char = new Character(rig);
  char.onDust = puff;
  sync();
  window.keeper = char; window.keeperView = { camera, controls, ui, renderer, scene };
  if (location.search.includes('debug')) import('./debug.js');
  $('loading').style.opacity = 0; setTimeout(() => $('loading').remove(), 600);
}).catch((err) => { $('loading').textContent = 'Could not load the model: ' + err.message; console.error(err); });
frame();
