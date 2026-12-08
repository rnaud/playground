// Pour: wiring. Renderer, glass handling, pouring, stirring, the table, the card, HUD and the frame loop.
import * as THREE from 'three/webgpu';
import { createSim, TABLE, TRAY, MAT } from './sim.js';
import { createVessels, fillPoints, WALL } from './vessels.js';
import { createView } from './render.js';
import { Sound } from './audio.js';

const $ = id => document.getElementById(id);
const qs = new URLSearchParams(location.search);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

function fail(msg) {
  $('title').classList.add('fail'); $('err').innerHTML = msg;
  throw new Error('Pour: ' + msg.replace(/<[^>]+>/g, ''));
}
if (!navigator.gpu) fail('This liquid is computed with <b>WebGPU</b>, which this browser does not offer. Try a current Chrome, Edge or Safari on a recent machine.');

const canvas = $('scene');
const renderer = new THREE.WebGPURenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
try { await renderer.init(); } catch (e) { fail('WebGPU could not be started here (' + (e.message || e) + ').'); }
if (!renderer.backend.isWebGPUBackend) fail('This liquid is computed with <b>WebGPU</b> compute shaders, and only WebGL is available here. Try a current Chrome, Edge or Safari.');

// ---- how finely the liquid is resolved: the same volume of liquid, cut into more particles
const QUALITY = { 250: { n: 262144, per: 4 }, 500: { n: 524288, per: 8 }, 1000: { n: 1048576, per: 16 } };
const qKey = QUALITY[qs.get('n')] ? qs.get('n') : '500';
const Q = QUALITY[qKey];
$('quality').value = qKey;
const SUB = clamp(parseInt(qs.get('sub')) || 6, 1, 12);      // simulation steps per frame

// ---- the liquids. dye: absorption per cell of depth for r, g, b, then milkiness
const LIQUIDS = [
  { id: 'water', name: 'Water', mat: MAT.water, dye: [0.02, 0.008, 0.005, 0], r: 2.3, v: 2.2, css: '#bfe3ee' },
  { id: 'blue', name: 'Blue ink', mat: MAT.water, dye: [1.7, 0.6, 0.05, 0], r: 1.5, v: 2.0, css: '#1f4fd0' },
  { id: 'red', name: 'Red ink', mat: MAT.water, dye: [0.05, 1.5, 1.0, 0], r: 1.5, v: 2.0, css: '#d1283c' },
  { id: 'yellow', name: 'Yellow ink', mat: MAT.water, dye: [0.02, 0.1, 1.6, 0], r: 1.5, v: 2.0, css: '#f2cf2a' },
  { id: 'honey', name: 'Honey', mat: MAT.honey, dye: [0.11, 0.42, 1.7, 0], r: 1.6, v: 1.2, css: '#e39a1c', coil: 2.3 },
  { id: 'oil', name: 'Oil', mat: MAT.oil, dye: [0.012, 0.045, 0.3, 0], r: 2.1, v: 2.0, css: '#e9d56a' },
  { id: 'cream', name: 'Cream', mat: MAT.cream, dye: [0.006, 0.012, 0.03, 1], r: 1.9, v: 1.8, css: '#fbf3e2' },
];
const liquidOf = (k) => typeof k === 'number' ? LIQUIDS[k] : LIQUIDS.find(l => l.id === k) || LIQUIDS[0];

// ---- world
const vessels = createVessels();
const vesselOf = (k) => typeof k === 'number' ? vessels[k] : vessels.find(v => v.id === k);
const sim = createSim(renderer, Q.n, vessels);
sim.u.pw.value = 4 / Q.per;
const camera = new THREE.PerspectiveCamera(30, 1, 8, 2400);
const view = createView(renderer, { sim, vessels, camera, liquids: LIQUIDS, perCell: Q.per });
const root = view.root;
const sound = new Sound();

const LIFT = 46, SPOUT = 60, DT = sim.u.dt.value, G = 0.3, VMAX = 2.0, ACC = 0.14;
let slow = false, time = 0, frame = 0, simTime = 0;

// ---- camera and table tilt
const cam = { az: 0.34, el: 0.3, dist: 215, target: new THREE.Vector3(-2, 15, 4), azG: 0.34, elG: 0.3, distG: 215 };
const table = { ax: 0, az: 0, gx: 0, gz: 0, hold: false };
const rootInv = new THREE.Matrix4(), qTilt = new THREE.Quaternion();
function placeCamera(dt) {
  const k = dt > 0 ? 1 - Math.exp(-dt * 9) : 1;
  cam.az += (cam.azG - cam.az) * k; cam.el += (cam.elG - cam.el) * k; cam.dist += (cam.distG - cam.dist) * k;
  const ce = Math.cos(cam.el);
  camera.position.set(cam.target.x + Math.sin(cam.az) * ce * cam.dist, cam.target.y + Math.sin(cam.el) * cam.dist, cam.target.z + Math.cos(cam.az) * ce * cam.dist);
  camera.lookAt(cam.target); camera.updateMatrixWorld();
  view.focus.value = cam.dist;
}

// ---- pointer and tools
let tool = 'hand', liquid = 0;
const ptr = { x: 0, y: 0, down: false, orbit: false, id: -1, over: false };
const ray = new THREE.Raycaster(), lray = new THREE.Ray(), v3 = new THREE.Vector3(), v3b = new THREE.Vector3();
const keys = new Set();
let held = null; const grab = new THREE.Vector3();
const pourers = [];                              // { liq, x, y, z, until, px, pz }
const mousePour = { liq: LIQUIDS[0], x: 0, y: SPOUT, z: 0, px: 0, pz: 0, on: false, acc: 0, age: 0 };
const spoon = { on: false, tip: new THREE.Vector3(0, 90, 0), goal: new THREE.Vector3(0, 90, 0), prev: new THREE.Vector3(0, 90, 0), shown: false };
const LEAN = new THREE.Vector3(5, 36, -3);

function localRay() {
  ray.setFromCamera(new THREE.Vector2(ptr.x, ptr.y), camera);
  rootInv.copy(root.matrixWorld).invert();
  lray.copy(ray.ray).applyMatrix4(rootInv);
  return lray;
}
function planeHit(r, y, out) {
  const t = (y - r.origin.y) / r.direction.y;
  if (!(t > 0) || t > 5000) return null;
  return out.copy(r.direction).multiplyScalar(t).add(r.origin);
}
// nearest upright vessel the ray passes through (as a capped cylinder)
function pick(r, skip = null) {
  let best = null, bt = 1e9;
  for (const v of vessels) {
    if (v === skip) continue;
    const ox = r.origin.x - v.base.x, oz = r.origin.z - v.base.z, dx = r.direction.x, dz = r.direction.z;
    const R = v.radius + 0.5, a = dx * dx + dz * dz, b = 2 * (ox * dx + oz * dz), c = ox * ox + oz * oz - R * R;
    const disc = b * b - 4 * a * c; if (disc < 0 || a < 1e-9) continue;
    const y0 = v.base.y - v.rest, y1 = v.base.y + v.top;
    let t = (-b - Math.sqrt(disc)) / (2 * a), y = r.origin.y + r.direction.y * t;
    if (y > y1) { t = (y1 - r.origin.y) / r.direction.y; const hx = ox + dx * t, hz = oz + dz * t; if (hx * hx + hz * hz > R * R) continue; y = y1; }
    if (y < y0 || t < 0) continue;
    if (t < bt) { bt = t; best = v; }
  }
  return best;
}

function setTool(t) {
  tool = t;
  document.querySelectorAll('#tools button').forEach(b => b.setAttribute('aria-pressed', b.dataset.tool === t));
  canvas.style.cursor = t === 'hand' ? 'grab' : t === 'pour' ? 'crosshair' : 'cell';
}
function setLiquid(i) {
  liquid = clamp(i, 0, LIQUIDS.length - 1);
  document.querySelectorAll('#liquids button').forEach((b, k) => b.setAttribute('aria-pressed', k === liquid));
}
LIQUIDS.forEach((l, i) => {
  const b = document.createElement('button');
  b.style.setProperty('--c', l.css); b.title = `${l.name} (${i + 1})`;
  b.innerHTML = `<i></i><span>${l.name.replace(' ink', '')}</span>`;
  b.addEventListener('click', () => { setLiquid(i); if (tool !== 'pour') setTool('pour'); });
  $('liquids').appendChild(b);
});
document.querySelectorAll('#tools button').forEach(b => b.addEventListener('click', () => setTool(b.dataset.tool)));

function release() {
  if (!held) return;
  held.held = false; held.tiltGoal = 0; held.pinned = false; held = null;
  if (tool === 'hand') canvas.style.cursor = 'grab';
}
const pointers = new Map(); let pinch = 0;
canvas.addEventListener('pointerdown', e => {
  begin();
  pointers.set(e.pointerId, [e.clientX, e.clientY]);
  try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* a synthetic pointer */ }
  setPtr(e); ptr.id = e.pointerId;
  if (pointers.size > 1) { pinch = 0; return; }
  ptr.down = true; ptr.orbit = false;
  if (e.button === 2 || e.button === 1) { ptr.orbit = true; return; }
  if (tool === 'hand') {
    const r = localRay(), v = pick(r);
    if (v) {
      held = v; v.held = true; v.pinned = false; v.landed = false;
      planeHit(r, v.base.y + v.mid, v3); grab.set(v3.x - v.base.x, 0, v3.z - v.base.z);
      // it tips sideways as you look at it
      v.axis.set(-Math.sin(cam.az), 0, -Math.cos(cam.az)).normalize();
      canvas.style.cursor = 'grabbing';
      sound.lift(v);
    } else ptr.orbit = true;
  }
});
function setPtr(e) { ptr.x = e.clientX / window.innerWidth * 2 - 1; ptr.y = -(e.clientY / window.innerHeight) * 2 + 1; ptr.over = true; }
canvas.addEventListener('pointermove', e => {
  const p = pointers.get(e.pointerId);
  if (pointers.size === 2 && p) {
    // second finger: tip what is held, otherwise pinch to zoom
    const dy = e.clientY - p[1];
    p[0] = e.clientX; p[1] = e.clientY;
    if (held) { if (e.pointerId !== ptr.id) held.tiltGoal = clamp(held.tiltGoal + dy * 0.012, -2.2, 2.2); }
    else { const [a, b] = [...pointers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) cam.distG = clamp(cam.distG * pinch / d, 70, 420); pinch = d; }
    return;
  }
  if (p && ptr.orbit) {
    cam.azG += (e.clientX - p[0]) * -0.005; cam.elG = clamp(cam.elG + (e.clientY - p[1]) * 0.004, 0.06, 1.25);
  }
  if (p) { p[0] = e.clientX; p[1] = e.clientY; }
  setPtr(e);
});
const drop = e => {
  pointers.delete(e.pointerId); pinch = 0;
  if (pointers.size === 0) { ptr.down = false; ptr.orbit = false; release(); }
};
canvas.addEventListener('pointerup', drop); canvas.addEventListener('pointercancel', drop);
canvas.addEventListener('pointerleave', () => { ptr.over = false; });
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('wheel', e => {
  e.preventDefault();
  if (held) held.tiltGoal = clamp(held.tiltGoal + e.deltaY * 0.004, -2.2, 2.2);
  else cam.distG = clamp(cam.distG * Math.exp(e.deltaY * 0.0012), 70, 420);
}, { passive: false });

window.addEventListener('keydown', e => {
  if (e.target.tagName === 'SELECT') return;
  const k = e.key.toLowerCase();
  if (k.startsWith('arrow') || k === ' ') e.preventDefault();
  if (e.repeat) return;
  begin();
  keys.add(k);
  if (k >= '1' && k <= '7') { setLiquid(+k - 1); }
  if (k === 'g' || k === 'h') setTool('hand');
  if (k === 'p') setTool('pour');
  if (k === 's') setTool(tool === 'stir' ? 'hand' : 'stir');
  if (k === 't') toggleSlow();
  if (k === 'x') drain();
  if (k === 'r') setTable();
  if (k === 'm') toggleMute();
  if (k === 'n') nextCard();
});
window.addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
window.addEventListener('blur', () => { keys.clear(); });
// a phone can tilt the table by being tilted
window.addEventListener('deviceorientation', e => {
  if (e.beta === null || !matchMedia('(pointer:coarse)').matches) return;
  table.device = [clamp((e.beta - 40) / 300, -0.12, 0.12), clamp(-e.gamma / 300, -0.12, 0.12)];
});

function toggleSlow() { slow = !slow; $('slow').setAttribute('aria-pressed', slow); sound.setSlow(slow); }
function toggleMute() { sound.setMuted(!sound.muted); $('mute').setAttribute('aria-pressed', sound.muted); $('mute').textContent = sound.muted ? 'Sound off' : 'Sound on'; }
function drain() { sim.drain(); pourers.length = 0; sound.drainAll(); }
$('slow').addEventListener('click', toggleSlow);
$('mute').addEventListener('click', toggleMute);
$('drain').addEventListener('click', drain);
$('reset').addEventListener('click', () => setTable());
$('quality').addEventListener('change', e => { const u = new URL(location.href); u.searchParams.set('n', e.target.value); u.searchParams.set('skip', ''); location.href = u.toString(); });

// ---- putting liquid into the world
function fill(v, liq, level, from = null) {
  v = vesselOf(v); liq = liquidOf(liq);
  const pts = fillPoints(v, v.y0 + (v.top - v.y0 - WALL) * level, Q.per, from === null ? null : v.y0 + (v.top - v.y0 - WALL) * from);
  for (let i = 0; i < pts.length; i += 3) sim.emit(pts[i], pts[i + 1], pts[i + 2], liq.mat, 0, 0, 0, liq.dye);
  return pts.length / 3;
}
function emitStream(p, n) {
  // n substeps' worth of a round stream falling from (x, y, z)
  const l = p.liq, rate = Math.PI * l.r * l.r * l.v * DT * Q.per * 0.92 * (p.gain ?? 1);
  const hx = (p.x - p.px) / (n * DT) * 0.6, hz = (p.z - p.pz) / (n * DT) * 0.6;
  for (let s = 0; s < n; s++) {
    p.acc += rate; p.age += DT;
    const t = (s + 1) / n, cx0 = p.px + (p.x - p.px) * t, cz0 = p.pz + (p.z - p.pz) * t;
    const cx = cx0, cz = cz0;
    while (p.acc >= 1) {
      p.acc -= 1;
      const a = Math.random() * 6.2832, rr = Math.sqrt(Math.random()) * l.r;
      sim.emit(cx + Math.cos(a) * rr, p.y - Math.random() * l.v * DT * n, cz + Math.sin(a) * rr, l.mat, clamp(hx, -2, 2), -l.v, clamp(hz, -2, 2), l.dye);
    }
  }
  p.px = p.x; p.pz = p.z;
}

function layout(positions) {
  for (const v of vessels) {
    const p = positions?.[v.id] || v.home;
    v.base.set(p[0], v.rest, p[1]); v.goal.copy(v.base); v.tilt = v.tiltGoal = 0; v.held = false; v.pinned = false; v.landed = true;
    v.pose(); v.pOrigin.copy(v.origin); v.pQuat.copy(v.quat); v.pTilt = 0; v.vel.set(0, 0, 0); v.omega = 0;
  }
  held = null;
}
function setTable() {
  sim.drain(); pourers.length = 0; layout();
  pendingFill = () => {
    fill('carafe', 'water', 0.62);
    fill('beaker', 'water', 0.42);
    fill('bowl', 'honey', 0.3);
    pourers.push({ liq: liquidOf('red'), x: vesselOf('beaker').base.x + 3, y: SPOUT, z: vesselOf('beaker').base.z, px: 0, pz: 0, acc: 0, age: 0, gain: 0.5, until: frame + 26, quiet: true });
  };
}
let pendingFill = null;

// ---- the glasses: follow the hand, keep off each other and the table, come down upright
function moveVessels(n) {
  const r = localRay();
  const T = n * DT, tiltKey = (keys.has('e') ? 1 : 0) - (keys.has('q') ? 1 : 0);
  for (const v of vessels) {
    v.pOrigin.copy(v.origin); v.pQuat.copy(v.quat); v.pTilt = v.tilt;
    if (v === held) {
      if (planeHit(r, v.base.y + v.mid, v3)) { v.goal.x = v3.x - grab.x; v.goal.z = v3.z - grab.z; }
      v.goal.y = LIFT;
      if (tiltKey) v.tiltGoal = clamp(v.tiltGoal + tiltKey * 0.03 * n / 5, -2.2, 2.2);
    } else if (!v.pinned) {
      v.tiltGoal = 0;
      if (Math.abs(v.tilt) < 0.12) v.goal.y = v.rest;
    }
    // stay over the table, and out of the tray unless well above it
    const mx = TABLE.hx - v.radius - 2, mz = TABLE.hz - v.radius - 2;
    v.goal.x = clamp(v.goal.x, -mx, mx); v.goal.z = clamp(v.goal.z, -mz, mz);
    if (v.lowest() < TRAY.y + TRAY.hy + 3 && v.goal.x > TRAY.x - TRAY.hx - v.radius - 2 && !v.pinned) v.goal.x = TRAY.x - TRAY.hx - v.radius - 2;
    // not through another glass
    if (!v.landed && !v.pinned) for (const o of vessels) {
      if (o === v) continue;
      const clear = v.lowest() > o.base.y + o.top + 1.5 || o.lowest() > v.base.y + v.top + 1.5;
      if (clear) continue;
      const dx = v.goal.x - o.base.x, dz = v.goal.z - o.base.z, d = Math.hypot(dx, dz) || 1e-3, need = v.radius + o.radius + 1;
      if (d < need) { v.goal.x = o.base.x + dx / d * need; v.goal.z = o.base.z + dz / d * need; }
    }
    // a glass with liquid in it is moved like one: it gathers speed and sheds it, or the liquid would be thrown out
    v3.copy(v.goal).sub(v.base);
    const l = v3.length(), want = Math.min(VMAX, Math.sqrt(2 * ACC * l));
    if (l > 1e-4) v3.multiplyScalar(want / l); else v3.set(0, 0, 0);
    v3b.copy(v3).sub(v.vel); const dv = v3b.length(), dvMax = ACC * 1.6 * T;
    if (dv > dvMax) v3b.multiplyScalar(dvMax / dv);
    v.vel.add(v3b);
    if (l < 0.02 && v.vel.length() < 0.05) { v.base.copy(v.goal); v.vel.set(0, 0, 0); } else v.base.addScaledVector(v.vel, T);
    if (v.base.y < v.rest) { v.base.y = v.rest; v.vel.y = 0; }
    const da = v.tiltGoal - v.tilt, wWant = Math.sign(da) * Math.min(VMAX / v.bound, Math.sqrt(2 * ACC / v.bound * Math.abs(da)));
    v.omega += clamp(wWant - v.omega, -ACC * 1.6 / v.bound * T, ACC * 1.6 / v.bound * T);
    if (Math.abs(da) < 0.002 && Math.abs(v.omega) < 0.004) { v.tilt = v.tiltGoal; v.omega = 0; } else v.tilt += v.omega * T;
    v.pose();
    const down = v.base.y <= v.rest + 1e-3;
    if (down && !v.landed && v !== held) { v.landed = true; sound.clink(v); }
    if (!down) v.landed = false;
  }
}
const lin = new THREE.Vector3(), ang = new THREE.Vector3(), qs_ = new THREE.Quaternion(), o0 = new THREE.Vector3(), o1 = new THREE.Vector3();
function vesselSubstep(s, n) {
  for (const v of vessels) {
    o0.lerpVectors(v.pOrigin, v.origin, s / n); o1.lerpVectors(v.pOrigin, v.origin, (s + 1) / n);
    qs_.slerpQuaternions(v.pQuat, v.quat, (s + 1) / n);
    lin.copy(o1).sub(o0).divideScalar(DT);
    ang.copy(v.axis).multiplyScalar((v.tilt - v.pTilt) / n / DT);
    sim.setVessel(v.index, o1, qs_, lin, ang);
  }
}

// ---- pouring where you point, and stirring
function aim(out) {
  const r = localRay(), v = pick(r, held);
  if (v) {
    planeHit(r, v.base.y + v.top, out);
    const dx = out.x - v.base.x, dz = out.z - v.base.z, d = Math.hypot(dx, dz), lim = Math.max(0, v.inner(v.top - 1.5) - 3.2);
    if (d > lim) { out.x = v.base.x + dx / d * lim; out.z = v.base.z + dz / d * lim; }
    out.y = Math.max(SPOUT, v.base.y + v.top + 10);
  } else if (planeHit(r, 0, out)) { out.x = clamp(out.x, -TABLE.hx + 3, TABLE.hx - 3); out.z = clamp(out.z, -TABLE.hz + 3, TABLE.hz - 3); out.y = SPOUT; }
  else return null;
  return v || true;
}
function tools(n) {
  // the hovering spout
  const wantPour = ((tool === 'pour' && ptr.down && !ptr.orbit) || keys.has(' ')) && started;
  const showSpout = (tool === 'pour' || keys.has(' ')) && ptr.over;
  if (showSpout || wantPour) {
    if (aim(v3)) {
      const k = mousePour.shown ? 0.35 : 1;
      mousePour.x += (v3.x - mousePour.x) * k; mousePour.z += (v3.z - mousePour.z) * k; mousePour.y += (v3.y - mousePour.y) * k;
      if (!mousePour.shown) { mousePour.px = mousePour.x; mousePour.pz = mousePour.z; }
      mousePour.shown = true;
    }
  } else mousePour.shown = false;
  mousePour.liq = LIQUIDS[liquid];
  if (wantPour && mousePour.shown) { if (!mousePour.on) { mousePour.on = true; mousePour.acc = 0; } emitStream(mousePour, n); }
  else { if (mousePour.on) sound.drip(); mousePour.on = false; mousePour.px = mousePour.x; mousePour.pz = mousePour.z; }
  view.setSpout(mousePour.shown, mousePour, liquid, mousePour.on);
  for (let i = pourers.length - 1; i >= 0; i--) {
    const p = pourers[i];
    if (frame >= p.until) { pourers.splice(i, 1); sound.drip(); continue; }
    emitStream(p, n);
  }

  // the stirring rod
  spoon.prev.copy(spoon.tip);
  const want = tool === 'stir' && ptr.down && !ptr.orbit && started;
  if (want || spoon.script) {
    if (spoon.script) spoon.script(spoon.goal);
    else {
      const r = localRay(), v = pick(r);
      if (v) {
        const yb = v.base.y + v.y0 + WALL / 2 + 2.4;
        planeHit(r, v.base.y + v.y0 + (v.top - v.y0) * 0.5, v3);
        const dx = v3.x - v.base.x, dz = v3.z - v.base.z, d = Math.hypot(dx, dz) || 1e-3, lim = Math.max(0.5, v.inner(yb - v.base.y) - 2.6);
        const k = Math.min(1, lim / d);
        spoon.goal.set(v.base.x + dx * k, yb, v.base.z + dz * k);
      } else if (planeHit(r, 2.2, v3)) spoon.goal.copy(v3);
    }
    if (!spoon.on) { spoon.on = true; spoon.tip.set(spoon.goal.x, Math.max(spoon.tip.y, 62), spoon.goal.z); spoon.prev.copy(spoon.tip); }
  } else if (spoon.on) { spoon.goal.set(spoon.tip.x, 96, spoon.tip.z); if (spoon.tip.y > 90) spoon.on = false; }
  if (spoon.on) {
    // sideways first while high, down once it is over the spot: never through a wall
    v3.copy(spoon.goal).sub(spoon.tip);
    const far = Math.hypot(v3.x, v3.z) > 1.5 && !spoon.script && spoon.tip.y > spoon.goal.y + 0.5 && spoon.tip.y > 50;
    if (far) v3.y = 0;
    const l = v3.length(), m = 0.34 * n; if (l > m) v3.multiplyScalar(m / l);
    spoon.tip.add(v3);
  }
  view.setRod(spoon.on, spoon.tip, LEAN);
}
function spoonSubstep(s, n) {
  if (!spoon.on) { sim.u.spoonA.value.set(0, -50, 0); sim.u.spoonB.value.set(0, -40, 0); sim.u.spoonV.value.set(0, 0, 0); return; }
  o1.lerpVectors(spoon.prev, spoon.tip, (s + 1) / n).add(sim.O);
  sim.u.spoonA.value.copy(o1); sim.u.spoonB.value.copy(o1).add(LEAN);
  sim.u.spoonV.value.copy(spoon.tip).sub(spoon.prev).divideScalar(n * DT);
}

// ---- the card: something to try, measured, never in the way
const transmit = (d, depth = 9) => [Math.exp(-d[0] * depth), Math.exp(-d[1] * depth), Math.exp(-d[2] * depth)];
const CARDS = [
  { t: 'Float oil on water', p: 'Pour both into one glass. Oil is lighter: it should come to rest as a clear layer on top.',
    test: () => Math.max(...vessels.map(v => { const s = v.stats; if (!s) return 0; const oil = s.oil * sim.u.pw.value / 4, rest = s.volume - oil;
      return Math.min(1, oil / 350) * 0.3 + Math.min(1, rest / 500) * 0.3 + (oil > 120 && rest > 200 ? clamp((s.oilY - s.restY) / Math.max(2.5, (s.oilY + s.restY) * 0.22), 0, 1) * 0.4 : 0); })) },
  { t: 'Make green', p: 'There is no green ink. Find it in a glass of water.',
    test: () => Math.max(...vessels.map(v => { const s = v.stats; if (!s || s.volume < 400) return 0; const [r, g, b] = transmit(s.dye);
      return clamp((g / Math.max(r, b, 0.02) - 1) / 0.6, 0, 1) * clamp((1 - g) * 4 + 0.4, 0, 1); })) },
  { t: 'Fill the wine glass to the line', p: 'Any liquid, up to the etched line, with none on the table.',
    test: () => { const v = vesselOf('wine'), s = v.stats; if (!s) return 0; const lvl = v.levelFor(s.volume * 1.06) - v.line;
      const clean = clamp(1 - (sim.spilled - card.spill0) * sim.u.pw.value / 240, 0, 1);
      return (lvl < 0 ? clamp(1 + lvl / (v.line - v.y0), 0, 0.92) : lvl < 1.6 ? 1 : clamp(0.9 - (lvl - 1.6) / 5, 0, 0.9)) * (0.5 + 0.5 * clean) * (clean > 0.95 || lvl < -1 ? 1 : 0.9); } },
  { t: 'Cloud a glass with cream', p: 'A little cream in water, stirred until the whole glass is evenly pale.',
    test: () => Math.max(...vessels.map(v => { const s = v.stats; if (!s || s.volume < 400) return 0; const m = s.dye[3]; return m < 0.08 ? m / 0.08 * 0.9 : m < 0.5 ? 1 : clamp(1.6 - m * 1.4, 0.3, 1); })) },
];
const card = { i: 0, held: 0, done: false, spill0: 0, score: 0 };
function showCard(i) {
  card.i = (i + CARDS.length) % CARDS.length; card.held = 0; card.done = false; card.spill0 = sim.spilled; card.score = 0;
  const c = CARDS[card.i];
  $('cardT').textContent = c.t; $('cardP').textContent = c.p; $('cardS').textContent = `${card.i + 1} of ${CARDS.length}`;
  $('card').classList.remove('done'); $('meter').firstElementChild.style.width = '0%';
}
function nextCard() { showCard(card.i + 1); }
function checkCard() {
  const s = CARDS[card.i].test() || 0; card.score = s;
  if (card.done) return;
  $('meter').firstElementChild.style.width = (s * 100).toFixed(0) + '%';
  card.held = s >= 0.985 ? card.held + 1 : 0;
  if (card.held >= 4) { card.done = true; $('card').classList.add('done'); sound.chime(); }
}
$('cardNext').addEventListener('click', nextCard);
$('cardMin').addEventListener('click', () => { const m = $('card').classList.toggle('min'); $('cardMin').innerHTML = m ? '+' : '&ndash;'; });
showCard(0);

// ---- size
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  const ratio = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(3.4e6 / (w * h)));
  renderer.setPixelRatio(ratio); renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  view.setSize(Math.round(w * ratio), Math.round(h * ratio));
}
window.addEventListener('resize', resize); resize();

// ---- start
let started = false;
function begin() {
  if (started || !ready) return; started = true;
  sound.start();
  $('title').classList.add('gone'); document.body.classList.remove('intro');
  canvas.focus();
}
$('go').addEventListener('click', begin);

// ---- one frame of the world
const gv = new THREE.Vector3();
function step(dt) {
  frame++; time += dt;
  const n = slow ? 1 : SUB;
  // the table leans while an arrow is held (or the phone is), and comes back
  table.gx = table.device ? table.device[0] : ((keys.has('arrowdown') ? 1 : 0) - (keys.has('arrowup') ? 1 : 0)) * 0.13;
  table.gz = table.device ? table.device[1] : ((keys.has('arrowleft') ? 1 : 0) - (keys.has('arrowright') ? 1 : 0)) * 0.13;
  if (table.script) { table.gx = table.script[0]; table.gz = table.script[1]; }
  const tk = 1 - Math.exp(-dt * (slow ? 0.8 : 4));
  table.ax += (table.gx - table.ax) * tk; table.az += (table.gz - table.az) * tk;
  root.rotation.set(table.ax, 0, table.az); root.updateMatrixWorld(true);
  qTilt.copy(root.quaternion).invert();
  sim.u.gravity.value.copy(gv.set(0, -G, 0).applyQuaternion(qTilt));
  placeCamera(dt);

  if (pendingFill && sim.alive === 0 && sim.queued === 0 && !sim.u.kill.value) { pendingFill(); pendingFill = null; }
  moveVessels(n);
  tools(n);
  // the one thread of honey whose foot is led round (see sim.js)
  const hp = mousePour.on && mousePour.liq.coil ? mousePour : pourers.find(p => p.liq.coil);
  for (let s = 0; s < n; s++) {
    simTime += DT;
    if (hp) sim.u.coil.value.set(hp.x + sim.O.x, hp.z + sim.O.z, hp.liq.coil, simTime * 0.85); else sim.u.coil.value.z = 0;
    vesselSubstep(s, n); spoonSubstep(s, n); sim.step();
  }
  if (!slow || frame % 4 === 0) sim.diffuse();
  if (frame % 6 === 0) sim.measure().then(b => { if (b) checkCard(); });
  view.sync(time);
  audio(dt);
}

function audio(dt) {
  // what is the stream falling into, and how full is it
  let rate = 0, fillU = 0.2, visc = 0;
  const all = mousePour.on ? [mousePour, ...pourers] : pourers;
  for (const p of all) {
    rate += p.liq.r * p.liq.r * p.liq.v / 11; visc = Math.max(visc, p.liq.mat === MAT.honey ? 1 : 0);
    for (const v of vessels) if (Math.hypot(p.x - v.base.x, p.z - v.base.z) < v.radius) fillU = v.fill;
  }
  // a tipped glass that still has something in it glugs
  let tip = 0, tipFill = 0;
  for (const v of vessels) if (Math.abs(v.tilt) > 0.75 && v.fill > 0.03) { const a = clamp((Math.abs(v.tilt) - 0.75) * 1.6, 0, 1) * clamp(v.fill * 5, 0, 1); if (a > tip) { tip = a; tipFill = v.fill; } }
  sound.update(dt, { rate: Math.min(1.5, rate), fill: fillU, visc, tip, tipFill, splash: clamp(sim.fast * sim.u.pw.value / 2500, 0, 1), slow });
}

// ---- HUD
let hudT = 0, fps = 60;
function hud(raw) {
  if (raw > 0) fps += (1 / raw - fps) * 0.05;
  hudT += raw; if (hudT < 0.25) return; hudT = 0;
  $('stat').textContent = `${(sim.alive / 1000).toFixed(0)}k of ${(Q.n / 1000).toFixed(0)}k in play · ${fps.toFixed(0)} fps`;
}

let running = 0, ready = false, warm = 0, lastT = performance.now();
renderer.setAnimationLoop(() => {
  const now = performance.now(), raw = (now - lastT) / 1000; lastT = now;
  if (running) return;
  step(Math.min(raw, 0.05));
  view.render();
  hud(raw);
  if (!ready && ++warm > 4) makeReady();
});
function makeReady() {
  if (ready) return; ready = true;
  $('go').disabled = false; $('go').textContent = 'Pour';
  $('title').classList.add('ready');
  if (qs.has('skip')) begin();
}
setTable();
setTool('hand'); setLiquid(0);

// ---- for the preview card and for testing
window.__shot = async () => {
  view.render();
  const c = document.createElement('canvas'); c.width = 960; c.height = 540;
  const g = c.getContext('2d'), sw = canvas.width, sh = canvas.height, k = Math.max(960 / sw, 540 / sh);
  g.drawImage(canvas, (sw - 960 / k) / 2, (sh - 540 / k) / 2, 960 / k, 540 / k, 0, 0, 960, 540);
  return new Promise(res => c.toBlob(res, 'image/jpeg', 0.92));
};
const dev = renderer.backend.device;
async function run(seconds = 1, draw = true) {
  const n = Math.max(1, Math.round(seconds * 60));
  makeReady();
  running++;   // the animation loop stands aside, so scripted frames are the only frames
  let ms = 0;
  try {
    await dev.queue.onSubmittedWorkDone();
    const t0 = performance.now();
    for (let i = 0; i < n; i++) { step(1 / 60); if (draw) view.render(); if (i % 2 === 1) await dev.queue.onSubmittedWorkDone(); }
    await dev.queue.onSubmittedWorkDone();
    ms = (performance.now() - t0) / n;
    await sim.measure(true);
  } finally { running--; }
  return ms;
}
window.__dbg = {
  run, sim, view, vessels, cam, table, renderer, camera, sound, LIQUIDS, spoon, pourers,
  async info() {
    const ms = [];
    for (let i = 0; i < 3; i++) ms.push(await run(0.25));
    const simMs = await run(0.25, false);
    return { particles: Q.n, perCell: Q.per, substeps: SUB, alive: sim.alive, spilled: sim.spilled, fast: sim.fast, queued: sim.queued, msPerFrame: +Math.min(...ms).toFixed(2), msSimOnly: +simMs.toFixed(2),
      size: [canvas.width, canvas.height], slow, tool, liquid: LIQUIDS[liquid].id, card: { i: card.i, score: +card.score.toFixed(3), done: card.done },
      vessels: vessels.map(v => ({ id: v.id, x: +v.base.x.toFixed(1), y: +v.base.y.toFixed(1), z: +v.base.z.toFixed(1), tilt: +(v.tilt * 180 / Math.PI).toFixed(1), fill: +v.fill.toFixed(3), volume: v.stats ? +v.stats.volume.toFixed(0) : 0, oil: v.stats?.oil || 0, oilY: +(v.stats?.oilY || 0).toFixed(1), restY: +(v.stats?.restY || 0).toFixed(1), dye: v.stats?.dye.map(x => +x.toFixed(3)) })) };
  },
  count: () => sim.alive,
  pour(liq, x, z, seconds = 2, y = SPOUT, gain = 1) { const p = { liq: liquidOf(liq), x, y, z, px: x, pz: z, acc: 0, age: 0, gain, until: frame + Math.round(seconds * 60) }; pourers.push(p); return p; },
  tilt(id, degrees) { const v = vesselOf(id); v.pinned = true; v.landed = false; if (v.goal.y < LIFT && degrees !== 0) v.goal.y = LIFT; v.tiltGoal = degrees * Math.PI / 180; if (degrees === 0) v.pinned = false; },
  move(id, x, y, z) { const v = vesselOf(id); v.goal.set(x, Math.max(v.rest, y), z); v.pinned = y > v.rest; v.landed = false; },
  place(id, x, z) { const v = vesselOf(id); v.base.set(x, v.rest, z); v.goal.copy(v.base); v.pose(); v.pOrigin.copy(v.origin); v.pQuat.copy(v.quat); },
  tableTilt(ax, az) { table.script = (ax || az) ? [ax * Math.PI / 180, az * Math.PI / 180] : null; },
  camera(az, el, dist, tx, ty, tz) { cam.az = cam.azG = az; cam.el = cam.elG = el; cam.dist = cam.distG = dist; if (tx !== undefined) cam.target.set(tx, ty, tz); placeCamera(0); },
  fill, drain, setTable, setTool, setLiquid, toggleSlow, nextCard, showCard, layout,
  begin() { ready = true; begin(); },
  stir(id, seconds = 3, radius = 0.6) {
    const v = vesselOf(id), t0 = frame, y = v.base.y + v.y0 + WALL / 2 + 2.4, R = Math.max(0.5, v.inner(y - v.base.y) - 2.6) * radius;
    spoon.script = (g) => { const a = (frame - t0) * 0.09; g.set(v.base.x + Math.cos(a) * R, y, v.base.z + Math.sin(a) * R); if (frame - t0 > seconds * 60) spoon.script = null; };
  },
  // honey coiling into the tumbler beside a beaker of oil over water with ink blooming through it
  async demo() {
    drain(); pendingFill = null; await run(0.1, false);
    layout({ tumbler: [-6, 14], beaker: [24, 4], wine: [-34, -2], carafe: [-58, -18], bowl: [-40, 34], funnel: [56, -30] });
    await run(0.05, false);
    fill('beaker', 'water', 0.5); fill('beaker', 'oil', 0.72, 0.51);
    fill('wine', 'red', 0.42); fill('carafe', 'water', 0.6);
    await run(1.2, false);
    this.pour('blue', 26, 5, 0.5, SPOUT, 0.7);
    this.pour('honey', -6, 14, 30, 44);
    await run(5.5, false);
    this.camera(0.2, 0.2, 128, 2, 16, 8);
    await run(0.1);
    return this.info();
  },
};
