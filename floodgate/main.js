// Floodgate: wiring. Renderer and the tilt-shift post chain, the strategy camera, pointer and keys, the
// HUD and cards, juice (shake, flashes, hit-stop, pop-ups), and the hooks used to script and test it.
import * as THREE from 'three/webgpu';
import { pass, uniform, Fn, vec2, vec3, vec4, float, mix, smoothstep, abs, screenUV, length, saturation, max } from 'three/tsl';
import { gaussianBlur } from 'three/addons/tsl/display/GaussianBlurNode.js';
import { Sim, N } from './sim.js?v=28';
import { World, U } from './world.js?v=28';
import { Game, TOOLS, PRICES, STEPS, SIM_DT } from './game.js?v=28';
import { LEVELS } from './maps.js?v=28';
import { Sound } from './audio.js?v=28';

const $ = (id) => document.getElementById(id);
const qs = new URLSearchParams(location.search);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;

function fail(msg) {
  $('title').classList.add('fail'); $('err').innerHTML = msg;
  throw new Error('Floodgate: ' + msg.replace(/<[^>]+>/g, ''));
}
if (!navigator.gpu) fail('Floodgate runs its river on <b>WebGPU</b>, which this browser does not offer. Try a current Chrome, Edge or Safari on a recent machine.');
const canvas = $('scene');
const renderer = new THREE.WebGPURenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
try { await renderer.init(); } catch (e) { fail('WebGPU could not be started here (' + (e.message || e) + ').'); }
if (!renderer.backend.isWebGPUBackend) fail('Floodgate needs <b>WebGPU</b> compute shaders, and only WebGL is available here.');
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
const device = renderer.backend.device;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(26, 1, 2, 9000);
const sim = new Sim(renderer);
const world = new World(sim, scene);
const sound = new Sound();

// ---- post: a tilt-shift lens. The band in focus follows the point the camera looks at.
const pipeline = new THREE.RenderPipeline(renderer);
const scenePass = pass(scene, camera, { samples: 4 });
const col = scenePass.getTextureNode('output');
const blurA = gaussianBlur(col, null, 3, { resolutionScale: 0.5 });
const blurB = gaussianBlur(blurA, null, 5, { resolutionScale: 0.5 });
const P = { focus: uniform(0.52), band: uniform(0.16), amount: uniform(1), vig: uniform(0.35), sat: uniform(1.05) };
pipeline.outputNode = Fn(() => {
  const y = screenUV.y;
  const off = abs(y.sub(P.focus)).sub(P.band).max(0).mul(P.amount);
  const k1 = smoothstep(0.0, 0.14, off), k2 = smoothstep(0.12, 0.4, off);
  const c = mix(mix(col.rgb, blurA.rgb, k1), blurB.rgb, k2).toVar();
  const v = length(screenUV.sub(0.5).mul(vec2(1.0, 0.9)));
  c.mulAssign(float(1).sub(smoothstep(0.35, 0.85, v).mul(P.vig)));
  return vec4(saturation(c, P.sat), 1);
})();

function resize() {
  const w = window.innerWidth || 1280, h = window.innerHeight || 720;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(4.2e6 / (w * h))));
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize); resize();

// ---- the game
const fx = { emit: (type, data) => onEvent(type, data) };
const game = new Game(sim, world, fx);
const sunDir = new THREE.Vector3(-0.42, 0.78, 0.46).normalize();

// ---- camera
const cam = { az: 0.35, el: 0.82, dist: 420, target: new THREE.Vector3(N / 2, 10, N / 2), shake: 0, fly: null };
const camGoal = { az: cam.az, el: cam.el, dist: cam.dist, target: cam.target.clone() };
function placeCamera(dt = 0) {
  if (cam.fly) {
    const f = cam.fly; f.t = Math.min(1, f.t + dt / f.dur);
    const k = f.t * f.t * (3 - 2 * f.t);
    camGoal.target.lerpVectors(f.from, f.to, k); camGoal.dist = lerp(f.d0, f.d1, k);
    if (f.t >= 1) cam.fly = null;
  }
  const s = 1 - Math.exp(-dt * 10);
  cam.az = lerp(cam.az, camGoal.az, dt ? s : 1); cam.el = lerp(cam.el, camGoal.el, dt ? s : 1); cam.dist = lerp(cam.dist, camGoal.dist, dt ? s : 1);
  cam.target.lerp(camGoal.target, dt ? s : 1);
  const ce = Math.cos(cam.el);
  camera.position.set(cam.target.x + Math.sin(cam.az) * ce * cam.dist, cam.target.y + Math.sin(cam.el) * cam.dist, cam.target.z + Math.cos(cam.az) * ce * cam.dist);
  if (cam.shake > 0.001) {
    const a = cam.shake;
    camera.position.x += (Math.random() - 0.5) * a; camera.position.y += (Math.random() - 0.5) * a; camera.position.z += (Math.random() - 0.5) * a;
    cam.shake *= Math.exp(-dt * 6);
  }
  camera.lookAt(cam.target);
  camera.updateMatrixWorld();
  // focus band sits where the target is on screen; a wider band when looking straight down
  P.band.value = lerp(0.1, 0.34, clamp((cam.el - 0.55) / 0.85, 0, 1)) * (cam.dist < 200 ? 0.8 : 1);
}
function flyTo(x, z, dist = 180, dur = 1.2) {
  cam.fly = { from: camGoal.target.clone(), to: new THREE.Vector3(x, game.groundAt(x, z), z), d0: camGoal.dist, d1: dist, t: 0, dur };
}
function frameTown() {
  const W = game.W, q = W.square;
  camGoal.target.set((q.x * 2 + N / 2) / 3, 10, (q.z * 2 + N / 2) / 3);
  camGoal.az = W.def?.camAz ?? 0.35; camGoal.el = 0.82; camGoal.dist = 400;
}
function pan(dx, dy) {
  const k = cam.dist * 0.0016, s = Math.sin(cam.az), c = Math.cos(cam.az);
  camGoal.target.x -= (c * dx + s * dy) * k; camGoal.target.z -= (-s * dx + c * dy) * k;
  camGoal.target.x = clamp(camGoal.target.x, -40, N + 40); camGoal.target.z = clamp(camGoal.target.z, -40, N + 40);
  if (game.tut) game.tut.moved = true;
}

// ---- picking: march the camera ray against the CPU copy of the land
const ray = new THREE.Raycaster();
function pick(ndcX, ndcY) {
  ray.setFromCamera({ x: ndcX, y: ndcY }, camera);
  const o = ray.ray.origin, d = ray.ray.direction;
  if (!game.W) return null;
  let t = 0, prev = 0;
  // start where the ray enters the board's bounding slab
  const top = 60;
  if (o.y > top && d.y < 0) t = (o.y - top) / -d.y;
  for (let i = 0; i < 900; i++) {
    const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
    if (x > -2 && z > -2 && x < N + 2 && z < N + 2 && y < game.groundAt(x, z)) {
      let a = prev, b = t;
      for (let k = 0; k < 10; k++) { const m = (a + b) / 2; const X = o.x + d.x * m, Z = o.z + d.z * m; if (o.y + d.y * m < game.groundAt(X, Z)) b = m; else a = m; }
      const X = o.x + d.x * b, Z = o.z + d.z * b;
      if (X < 0 || Z < 0 || X > N || Z > N) return null;
      return { x: X, z: Z, y: game.groundAt(X, Z) };
    }
    if (y < -20) return null;
    prev = t; t += 1.0;
  }
  return null;
}

// ---- pointer
const ptr = { x: 0, y: 0, ndc: new THREE.Vector2(), in: false, hit: null };
let drag = null, stroke = null, preview = null, previewDirty = false;
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('pointerenter', () => { ptr.in = true; });
canvas.addEventListener('pointerleave', () => { ptr.in = false; });
const setPtr = (e) => { ptr.x = e.clientX; ptr.y = e.clientY; ptr.ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); };
canvas.addEventListener('pointerdown', (e) => {
  startAudio(); canvas.focus(); setPtr(e);
  try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* synthetic */ }
  if (e.button === 2 || (e.button === 0 && !game.tool) || e.shiftKey) { drag = { mode: 'pan', x: e.clientX, y: e.clientY }; return; }
  if (e.button === 1 || e.altKey) { drag = { mode: 'orbit', x: e.clientX, y: e.clientY }; return; }
  if (e.button === 0 && game.tool && (game.phase === 'plan' || (game.phase === 'play' && game.tool === 'bags'))) {
    const h = pick(ptr.ndc.x, ptr.ndc.y);
    if (!h) { drag = { mode: 'pan', x: e.clientX, y: e.clientY }; return; }
    stroke = { pts: [{ x: h.x, z: h.z }] };
    if (game.tool === 'gate' || game.tool === 'pump') stroke.pts.push({ x: h.x, z: h.z });
    drag = { mode: 'tool' }; previewDirty = true;
  }
});
canvas.addEventListener('pointermove', (e) => {
  setPtr(e);
  if (!drag) return;
  if (drag.mode === 'pan') { pan(e.clientX - drag.x, e.clientY - drag.y); drag.x = e.clientX; drag.y = e.clientY; }
  else if (drag.mode === 'orbit') { camGoal.az -= (e.clientX - drag.x) * 0.006; camGoal.el = clamp(camGoal.el + (e.clientY - drag.y) * 0.004, 0.45, 1.35); drag.x = e.clientX; drag.y = e.clientY; if (game.tut) game.tut.moved = true; }
  else if (drag.mode === 'tool' && stroke) {
    const h = pick(ptr.ndc.x, ptr.ndc.y); if (!h) return;
    const last = stroke.pts[stroke.pts.length - 1];
    if (game.tool === 'gate' || game.tool === 'pump') { last.x = h.x; last.z = h.z; previewDirty = true; }
    else if (Math.hypot(h.x - last.x, h.z - last.z) > 2.5) { stroke.pts.push({ x: h.x, z: h.z }); previewDirty = true; }
  }
});
const endDrag = () => {
  if (drag && drag.mode === 'tool' && stroke) {
    const res = game.plan(game.tool, stroke.pts);
    game.commit(res);
  }
  drag = null; stroke = null; preview = null; previewDirty = true;
};
canvas.addEventListener('pointerup', endDrag); canvas.addEventListener('pointercancel', endDrag);
canvas.addEventListener('wheel', (e) => { camGoal.dist = clamp(camGoal.dist * Math.exp(e.deltaY * 0.0012), 70, 620); if (game.tut) game.tut.moved = true; e.preventDefault(); }, { passive: false });

const keys = new Set();
window.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey) return;
  const k = e.key.toLowerCase();
  if (k === 'm') { toggleMute(); return; }
  if (k === 'enter') { if ($('report').classList.contains('on')) $('rpGo').click(); else if ($('brief').classList.contains('on')) $('brGo').click(); return; }
  // while a card or the title is up, the board does not listen
  if (uiBlocked() || !$('title').classList.contains('gone')) return;
  keys.add(k);
  if (game.tut && ('wasdqe'.includes(k) || k.startsWith('arrow'))) game.tut.moved = true;
  if (k === 'escape' || k === 'p') { togglePause(); return; }
  if (k === 'r' && game.W && !$('brief').classList.contains('on')) { restart(); return; }
  if (game.paused) return;
  if (k >= '1' && k <= '5') setTool(Object.keys(TOOLS)[+k - 1]);
  else if (k === '0' || k === '`') setTool(null);
  else if (k === 'z') { if (game.undo()) sound.click(); }
  else if (k === ' ') { e.preventDefault(); if (game.phase === 'plan' && !uiBlocked()) startStorm(); }
  else if (k === 'f') toggleSpeed();
  else if (k === '[' || k === ']') setLevel(clamp(game.toolLevel + (k === ']' ? 1 : -1), 0, 2));
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
function keyCamera(dt) {
  const sp = 380 * dt;
  if (keys.has('w') || keys.has('arrowup')) pan(0, sp);
  if (keys.has('s') || keys.has('arrowdown')) pan(0, -sp);
  if (keys.has('a') || keys.has('arrowleft')) pan(sp, 0);
  if (keys.has('d') || keys.has('arrowright')) pan(-sp, 0);
  if (keys.has('q')) camGoal.az += dt * 1.2;
  if (keys.has('e')) camGoal.az -= dt * 1.2;
}
const uiBlocked = () => ['brief', 'report'].some((id) => $(id).classList.contains('on'));

// ---- HUD bits
let toastT = 0;
function toast(msg, bad = false, ms = 2400) { const t = $('toast'); t.textContent = msg; t.classList.toggle('bad', bad); t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), ms); }
function setTool(t) {
  if (t && game.phase === 'play' && t !== 'bags') { toast('Only sandbags in a storm', true); sound.deny(); return; }
  game.tool = game.tool === t ? null : t;
  document.querySelectorAll('#tools button.tool').forEach((b) => b.setAttribute('aria-pressed', b.dataset.tool === game.tool));
  const T = TOOLS[game.tool];
  $('levels').style.visibility = T && T.levels && game.tool !== 'bags' ? 'visible' : 'hidden';
  if (T && T.levels) document.querySelectorAll('#levels button').forEach((b, i) => { b.textContent = T.levels[i] + (T.unit ? '' : ''); });
  canvas.style.cursor = game.tool ? 'crosshair' : 'grab';
  sound.click();
}
function setLevel(l) { game.toolLevel = l; document.querySelectorAll('#levels button').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.l === l)); previewDirty = true; }
document.querySelectorAll('#tools button.tool').forEach((b) => b.addEventListener('click', () => setTool(b.dataset.tool)));
document.querySelectorAll('#levels button').forEach((b) => b.addEventListener('click', () => setLevel(+b.dataset.l)));
$('undo').addEventListener('click', () => { if (game.undo()) sound.click(); });
$('startBtn').addEventListener('click', () => startStorm());
$('speedBtn').addEventListener('click', () => toggleSpeed());
$('mute').addEventListener('click', toggleMute);
$('pLevee').textContent = `${PRICES.earth.toFixed(2)} / m³`; $('pDig').textContent = `${PRICES.dig.toFixed(2)} / m³`;
$('pBags').textContent = `${PRICES.bags.toFixed(1)} / bag`; $('pGate').textContent = `${PRICES.gate} each`; $('pPump').textContent = `${PRICES.pump} each`;

function toggleSpeed() { if (game.phase !== 'play') return; game.speed = game.speed === 1 ? 2 : 1; $('speedBtn').textContent = game.speed + '×'; $('speedBtn').setAttribute('aria-pressed', game.speed > 1); sound.click(); }
function toggleMute() { sound.setMuted(!sound.muted); $('mute').textContent = sound.muted ? 'Sound off' : 'Sound on'; $('mute').setAttribute('aria-pressed', sound.muted); }
function togglePause(force) {
  if (!game.W || game.phase === 'intro') return;
  game.paused = force !== undefined ? force : !game.paused;
  document.body.classList.toggle('paused', game.paused);
}
function startAudio() { sound.start(); }
function startStorm() {
  if (game.phase !== 'plan' || game._syncing) return;
  setTool(null); game.speed = 1; $('speedBtn').textContent = '1×';
  game.startStorm();
}
function restart() {
  closeCards();
  loadLevel(game.level, false);
}

// ---- cards
function closeCards() { for (const id of ['brief', 'report', 'end']) $(id).classList.remove('on'); document.body.classList.remove('modal'); }
function showBrief(ix) {
  const d = LEVELS[ix];
  $('brK').textContent = `Town ${ix + 1} of ${LEVELS.length}` + (d.tutorial ? ' · the warden\'s first season' : '');
  $('brName').textContent = d.name; $('brBlurb').textContent = d.blurb;
  $('brStorms').innerHTML = d.storms.map((s, i) => `<tr><td>Storm ${i + 1} · ${s.name}</td><td>${flowWord(s)}</td></tr>`).join('') +
    `<tr><td>Purse</td><td>${d.budget} &middot; +${d.grant} a storm</td></tr>`;
  $('brief').classList.add('on'); document.body.classList.add('modal');
}
const flowWord = (s) => { const m = 1 + Math.max(...s.surge); return m < 2.4 ? `river ×${m.toFixed(1)}` : m < 3.2 ? `river ×${m.toFixed(1)} · high` : `river ×${m.toFixed(1)} · severe`; };
$('brGo').addEventListener('click', () => { closeCards(); sound.click(); onPlanStart(); });
$('brBack').addEventListener('click', () => { closeCards(); showTitle(); });
$('rpGo').addEventListener('click', () => { closeCards(); sound.click(); onPlanStart(); });
$('enRetry').addEventListener('click', () => restart());
$('enNext').addEventListener('click', () => { closeCards(); if (game.level + 1 < LEVELS.length) { loadLevel(game.level + 1, true); } else showTitle(); });
$('enLevels').addEventListener('click', () => { closeCards(); showTitle(); });

function stars(n) { return [0, 1, 2].map((i) => `<span class="${i < n ? '' : 'off'}">&#9733;</span>`).join(''); }
const mmss = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
function timeline(events, el) {
  el.innerHTML = '';
  for (const e of events.slice(0, 9)) {
    const d = document.createElement('div'); d.className = 'ev ' + e.type;
    d.innerHTML = `<b>S${e.storm + 1} ${mmss(e.t)}</b><span>${e.text}</span>`;
    d.addEventListener('click', () => flyTo(e.x, e.z, 140, 0.9));
    el.appendChild(d);
  }
  if (!events.length) el.innerHTML = '<div class="ev"><b>&mdash;</b><span>Nothing got wet that mattered.</span></div>';
}
function showReport(r) {
  $('rpK').textContent = `Storm ${r.ix + 1} of ${game.def.storms.length} has passed`;
  $('rpName').textContent = r.storm.name;
  const hv = r.lostH.reduce((a, h) => a + h.value, 0), fv = r.lostF.reduce((a, f) => a + f.value, 0);
  $('rpTbl').innerHTML = `<tr><td>Highest river</td><td>+${(r.stageMax || 0).toFixed(1)}</td></tr>
    <tr><td>Houses flooded</td><td>${r.lostH.length}${hv ? ' · −' + hv : ''}</td></tr>
    <tr><td>Fields lost</td><td>${r.lostF.length}${fv ? ' · −' + fv : ''}</td></tr>
    <tr><td>Relief money</td><td>+${r.grant}</td></tr>`;
  timeline(r.events || [], $('rpTl'));
  $('report').classList.add('on'); document.body.classList.add('modal');
}
function showEnd(won, sc) {
  document.body.classList.remove('coaching');
  U.overlay.value = 1;
  $('enK').textContent = won ? `${game.def.name} came through` : `${game.def.name} is under water`;
  $('enName').textContent = won ? (sc.stars === 3 ? 'Dry as a bone' : sc.stars === 2 ? 'Wet feet, safe town' : 'Survived. Just.') : 'The square flooded';
  $('enStars').innerHTML = stars(sc.stars);
  $('enWhy').textContent = won ? `All ${game.def.storms.length} storms weathered. ${sc.houses - sc.housesLost} of ${sc.houses} houses dry.` : whyLost();
  const best = game.best[game.def.id];
  $('enTbl').innerHTML = `<tr><td>Houses kept dry</td><td>${sc.kept} / ${sc.total}</td></tr><tr><td>Fields saved</td><td>${sc.fields} / ${sc.fieldsTotal}</td></tr>
    <tr><td>Purse left (half counts)</td><td>${sc.money}</td></tr><tr><td>Storms weathered</td><td>${won ? sc.storms : 0}</td></tr>
    <tr class="tot"><td>Score${won && game.newBest ? ' · new best' : ''}</td><td>${sc.sum}</td></tr>${best ? `<tr><td>Best</td><td>${best.score}</td></tr>` : ''}`;
  timeline(game.events, $('enTl'));
  $('enNext').style.display = won && game.level + 1 < LEVELS.length ? '' : 'none';
  $('enRetry').classList.toggle('go', !won);
  $('end').classList.add('on');
}
function whyLost() {
  const ev = game.events.filter((e) => e.storm === game.stormIx);
  const first = ev.find((e) => e.type === 'breach') || ev.find((e) => e.type === 'house');
  const t = first ? ` It started at ${mmss(first.t)}: ${first.text.toLowerCase()}.` : '';
  return `Water stood in the market square for too long in storm ${game.stormIx + 1}.${t} The hatched blue shows everywhere the water reached; click an event to see it.`;
}

// ---- title
function showTitle() {
  game.phase = 'intro'; document.body.classList.add('intro'); U.overlay.value = 0;
  const best = game.best, list = $('levelList');
  list.innerHTML = '';
  LEVELS.forEach((d, i) => {
    const b = document.createElement('button'); b.className = 'lvl';
    const unlocked = i <= (best.unlocked || 0) || qs.has('all');
    b.disabled = !unlocked;
    const bs = best[d.id];
    b.innerHTML = `<span class="n">${i + 1}</span><span><div class="nm">${d.name}${d.tutorial ? ' &middot; <small>tutorial</small>' : ''}</div><div class="sb">${unlocked ? d.sub + ' · ' + d.storms.length + ' storms' : 'Weather the town before to open'}</div></span><span class="st">${stars(bs?.stars || 0)}</span><span class="bs">${bs ? bs.score : '—'}</span>`;
    b.addEventListener('click', () => { startAudio(); sound.click(); $('title').classList.add('gone'); setTimeout(() => { if (game.phase !== 'intro') $('title').style.display = 'none'; }, 950); loadLevel(i, true); });
    list.appendChild(b);
  });
  $('title').style.display = ''; $('title').classList.remove('gone');
}

function loadLevel(ix, brief) {
  U.overlay.value = 0; clearPins();
  game.paused = false; document.body.classList.remove('paused', 'squarewarn');
  game.load(ix);
  setTool(null); game.tool = null;
  document.querySelectorAll('#tools button.tool').forEach((b) => b.setAttribute('aria-pressed', false));
  frameTown(); placeCamera(0);
  $('lvlName').textContent = `${ix + 1} · ${game.def.name}`;
  document.body.classList.remove('intro');
  setGateTags();
  if (brief) { game.phase = 'plan'; showBrief(ix); } else onPlanStart();
}
function onPlanStart() {
  document.body.classList.remove('modal');
  if (game.tut) coach();
  else document.body.classList.remove('coaching');
  if (game.def.tutorial && game.stormIx === 0) flyTo(game.W.tutorialLine[1][0], game.W.tutorialLine[1][1], 260, 1.6);
}

// ---- tutorial coach
const COACH = [
  ['Welcome, warden', 'This is Millbrook: a market town on a bend of the river. Your job is to keep the <b>market square</b> dry. First, look around: right-drag or <kbd>WASD</kbd> to move, scroll to zoom, <kbd>Q</kbd>/<kbd>E</kbd> to turn.'],
  ['Welcome, warden', 'This is Millbrook: a market town on a bend of the river. Your job is to keep the <b>market square</b> dry. First, look around: right-drag or <kbd>WASD</kbd> to move, scroll to zoom, <kbd>Q</kbd>/<kbd>E</kbd> to turn.'],
  ['A weak bank', 'By the mill the riverbank dips: the striped line. When the river rises it will pour through there and down the lane to the square. Press <kbd>1</kbd> for the <b>levee</b> tool.'],
  ['Raise a levee', 'Now drag along the striped line to heap earth on it. The ribbon shows the crest and the tag shows the cost. <kbd>[</kbd> <kbd>]</kbd> change the height; <kbd>Z</kbd> undoes. Cover the whole line.'],
  ['Let it come', 'Good. The <b>forecast</b> on the right says how high the river will run. When you are ready press <kbd>Space</kbd> (or the orange button) and the storm arrives. Watch the gauges.'],
  ['The storm', 'The river rises and falls over about a minute. Water that pours over a levee <b>scours it away</b>, so a levee that is too low can breach. <kbd>F</kbd> runs the storm at double speed.'],
  ['The equinox gale', 'Storm two is bigger: the river will top the banks all along the town. You cannot afford to wall it all. Upstream across the river lies a water meadow. Press <kbd>4</kbd> and drag a <b>sluice gate</b> across the bank at the striped mark.'],
  ['Spill it', 'A gate cuts a culvert through the bank. Shut, it holds; open, it lets the river into the meadow. During the storm click its tag to open it when the river runs high. Sandbags <kbd>3</kbd> can be laid even mid-storm.'],
  ['Open the sluice', 'The river is climbing. <b>Click the gate\'s tag</b> to lift it, a third per click, and let the meadow take the peak.'],
  ['Open the sluice', 'The river is climbing. <b>Click the gate\'s tag</b> to lift it, a third per click: three clicks opens it all the way. Let the meadow take the peak.'],
  ['Hold on', 'The meadow is filling and the peak is passing. Keep an eye on the square gauge. Sandbags <kbd>3</kbd> on any spot that is overtopping.'],
];
function coach() {
  const s = game.tut?.step ?? -1;
  const c = COACH[s];
  if (!c) { document.body.classList.remove('coaching'); return; }
  document.body.classList.add('coaching');
  $('coachK').textContent = c[0]; $('coachP').innerHTML = c[1];
  $('coach').classList.remove('pulse'); void $('coach').offsetWidth; $('coach').classList.add('pulse');
}

// ---- world labels: gate tags, pop-ups, pins
const labels = $('labels');
let gateTags = [];
function setGateTags() {
  for (const t of gateTags) t.el.remove();
  gateTags = game.gates.map((g, i) => {
    const el = document.createElement('div'); el.className = 'tag';
    el.addEventListener('pointerdown', (e) => { e.stopPropagation(); startAudio(); game.toggleGate(i, e.button === 2 || e.shiftKey ? false : undefined); });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    labels.appendChild(el);
    return { el, g };
  });
}
const pops = [];
function popup(x, z, text, cls = '', y) {
  const el = document.createElement('div'); el.className = 'pop ' + cls; el.textContent = text;
  labels.appendChild(el);
  const p = { el, pos: new THREE.Vector3(x, y ?? game.groundAt(x, z) + 3, z), t: 0 };
  pops.push(p);
  setTimeout(() => { el.remove(); pops.splice(pops.indexOf(p), 1); }, 1650);
}
let pins = [];
function clearPins() { for (const p of pins) p.el.remove(); pins = []; }
function addPin(e) {
  const el = document.createElement('div'); el.className = 'pin ' + e.type;
  el.innerHTML = `<i>${mmss(e.t)}</i>${e.text}`;
  el.addEventListener('click', () => flyTo(e.x, e.z, 140, 0.9));
  labels.appendChild(el);
  pins.push({ el, pos: new THREE.Vector3(e.x, game.groundAt(e.x, e.z) + 2, e.z) });
}
const _v = new THREE.Vector3();
function place(el, pos, hideBehind = true) {
  _v.copy(pos).project(camera);
  const on = _v.z < 1 && Math.abs(_v.x) < 1.1 && Math.abs(_v.y) < 1.1;
  el.style.display = on ? '' : 'none';
  if (on) { el.style.left = ((_v.x + 1) / 2 * innerWidth).toFixed(1) + 'px'; el.style.top = ((1 - _v.y) / 2 * innerHeight).toFixed(1) + 'px'; }
}
function gateWord(o) { return o <= 0.01 ? 'shut' : o >= 0.99 ? 'open' : o < 0.5 ? '⅓ open' : '⅔ open'; }
function updateLabels() {
  if (gateTags.length !== game.gates.length) setGateTags();
  gateTags.forEach((t, i) => {
    const g = t.g;
    t.el.className = 'tag ' + (g.open > 0 ? 'open' : 'shut');
    t.el.textContent = `Sluice ${i + 1} · ${gateWord(g.open)}`;
    place(t.el, _tmp.set((g.ax + g.bx) / 2, g.top + 4.2, (g.az + g.bz) / 2));
  });
  for (const p of pops) place(p.el, p.pos);
  for (const p of pins) place(p.el, p.pos);
}
const _tmp = new THREE.Vector3();

// ---- events from the game
let hitStop = 0, flash = 0;
function onEvent(type, d) {
  switch (type) {
    case 'built': {
      if (d.tool === 'levee') sound.earth(Math.min(1.4, 0.5 + d.volume / 300)); else if (d.tool === 'dig') sound.dig(); else if (d.tool === 'bags') sound.bags(); else if (d.tool === 'gate') sound.clank(false); else sound.pump();
      cam.shake = Math.max(cam.shake, d.tool === 'levee' ? 0.6 : 0.3);
      if (d.x !== undefined) popup(d.x, d.z, `−${Math.round(d.cost)}`, 'bad');
      if (d.tool === 'gate') setGateTags();
      $('budget').classList.add('flash'); setTimeout(() => $('budget').classList.remove('flash'), 250);
      break;
    }
    case 'deny': sound.deny(); toast(d.why || 'Cannot build there', true); break;
    case 'undo': setGateTags(); toast('Undone'); break;
    case 'gate': sound.clank(d.open > 0); toast('Sluice ' + gateWord(d.g.open)); break;
    case 'storm': {
      sound.siren(); toast(`Storm ${d.ix + 1}: ${d.storm.name}`, false, 3000);
      document.body.classList.add('play');
      break;
    }
    case 'breach': {
      sound.breach(); cam.shake = Math.max(cam.shake, 3.2); hitStop = 0.28; flash = Math.max(flash, 0.25);
      toast('A levee has breached!', true, 2600);
      popup(d.x, d.z, 'Breach!', 'bad');
      break;
    }
    case 'houseFlood': sound.glug(); popup(d.h.x, d.h.z, `−${d.value}`, 'bad', d.h.y + d.h.h + 2); cam.shake = Math.max(cam.shake, 0.8); break;
    case 'fieldFlood': popup(d.f.x, d.f.z, `crop lost −${d.value}`, 'bad'); break;
    case 'squareWarn': sound.bell(); toast('Water in the market square!', true, 2600); document.body.classList.add('squarewarn'); break;
    case 'stormEnd': {
      document.body.classList.remove('play', 'squarewarn');
      sound.coin();
      setTimeout(() => showReport(d), 700);
      break;
    }
    case 'won': {
      document.body.classList.remove('play', 'squarewarn'); sound.fanfare();
      for (const e of game.events) addPin(e);
      setTimeout(() => showEnd(true, d.score), 600);
      break;
    }
    case 'lost': {
      document.body.classList.remove('play'); sound.dirge(); cam.shake = 2;
      for (const e of game.events) addPin(e);
      const ev = game.events.filter((e) => e.storm === game.stormIx);
      const first = ev.find((e) => e.type === 'breach') || ev.find((e) => e.type === 'house') || ev[ev.length - 1];
      if (first) flyTo(first.x, first.z, 200, 1.6);
      setTimeout(() => showEnd(false, d.score), 900);
      break;
    }
    case 'tutorial': {
      coach();
      // bring the thing the coach is talking about into view
      const W = game.W, mid = (l) => [(l[0][0] + l[l.length - 1][0]) / 2, (l[0][1] + l[l.length - 1][1]) / 2];
      if (d.step === 2 && W.tutorialLine) flyTo(...mid(W.tutorialLine), 200);
      if (d.step === 6 && W.gateHint) flyTo(...mid(W.gateHint), 200);
      break;
    }
    default: break;
  }
}

// ---- hydrograph strip and gauges
const hydro = $('hydro'), hx = hydro.getContext('2d');
function drawHydro() {
  const st = game.storm || game.def?.storms[game.def.storms.length - 1];
  if (!st) return;
  const W = hydro.width, H = hydro.height;
  hx.clearRect(0, 0, W, H);
  const maxM = 1 + Math.max(...st.surge, st.tide || 0);
  const y = (m) => H - 8 - (m - 1) / Math.max(1, maxM - 1 + 0.4) * (H - 20);
  // rain bars
  hx.fillStyle = 'rgba(42,111,158,.25)';
  for (let i = 0; i < 40; i++) { const x = i / 40; const r = game.shape(x, Math.max(0.15, (st.peak ?? 0.5) - 0.12)); hx.fillRect(i * W / 40 + 1, 0, W / 40 - 2, r * 22); }
  const cols = ['#13263f', '#2f8fa3'];
  st.surge.forEach((s, k) => {
    hx.strokeStyle = cols[k % 2]; hx.lineWidth = 3; hx.beginPath();
    for (let i = 0; i <= 80; i++) { const x = i / 80; const pk = st.peaks ? st.peaks[k] : st.peak; const m = 1 + s * game.shape(x, pk); const px = x * W, py = y(m); i ? hx.lineTo(px, py) : hx.moveTo(px, py); }
    hx.stroke();
  });
  if (st.tide) {
    hx.strokeStyle = '#e4572e'; hx.setLineDash([6, 4]); hx.lineWidth = 2; hx.beginPath();
    for (let i = 0; i <= 80; i++) { const x = i / 80; const m = 1 + st.tide * game.shape(x, st.peak); i ? hx.lineTo(x * W, y(m)) : hx.moveTo(x * W, y(m)); }
    hx.stroke(); hx.setLineDash([]);
  }
  if (game.phase === 'play') {
    const x = clamp(game.stormT / st.dur, 0, 1) * W;
    hx.fillStyle = 'rgba(19,38,63,.12)'; hx.fillRect(0, 0, x, H);
    hx.fillStyle = '#e4572e'; hx.fillRect(x - 1.5, 0, 3, H);
  }
}
function setStaff(id, frac, markFrac, peakFrac) {
  const el = $(id);
  el.querySelector('.water').style.height = (clamp(frac, 0, 1) * 100).toFixed(1) + '%';
  el.querySelector('.mark').style.bottom = (markFrac * 100).toFixed(1) + '%';
  const pk = el.querySelector('.peak'); if (pk) pk.style.bottom = (clamp(peakFrac || 0, 0, 1) * 100).toFixed(1) + '%';
}
// the E-pattern of a staff gauge, drawn once
for (const id of ['gRiver', 'gSquare']) {
  const el = $(id);
  for (let k = 0; k < 10; k++) {
    const e = document.createElement('div'); e.className = 'e';
    e.style.cssText = `bottom:${k * 10}%;height:10%;background:linear-gradient(${k % 2 ? 'var(--signal)' : 'var(--navy)'} 0 0) 0 0/14px 100% no-repeat, linear-gradient(${k % 2 ? 'var(--signal)' : 'var(--navy)'} 0 0) 0 30%/22px 18% no-repeat;`;
    el.prepend(e);
  }
}
let hudT = 0;
function hud(dt) {
  hudT += dt; if (hudT < 0.1 || !game.W) return; hudT = 0;
  const s = game.state();
  $('budget').textContent = s.budget.toLocaleString('en');
  $('spoil').textContent = s.spoil.toLocaleString('en');
  $('score').textContent = s.score.toLocaleString('en');
  const st = game.storm;
  if (game.phase === 'plan') {
    const lim = game.planLimit();
    $('phaseK').textContent = `Prepare · storm ${game.stormIx + 1} of ${game.def.storms.length}`;
    $('phaseT').textContent = lim ? `${st.name} arrives in ${mmss(Math.max(0, lim - game.planT))}` : `${st.name} · when you are ready`;
  } else if (game.phase === 'play') {
    $('phaseK').textContent = `Storm ${game.stormIx + 1} of ${game.def.storms.length}${game.speed > 1 ? ' · fast' : ''}`;
    $('phaseT').textContent = `${st.name} · ${mmss(game.stormT)} / ${mmss(st.dur)}`;
  } else if (game.phase === 'won' || game.phase === 'lost') {
    $('phaseK').textContent = game.phase === 'won' ? 'Season over' : 'Flooded';
    $('phaseT').textContent = game.def.name;
  }
  // forecast for the next or current storm
  if (st) {
    $('fcK').textContent = game.phase === 'play' ? 'Now' : 'Forecast';
    $('fcName').textContent = st.name;
    $('fcFlow').textContent = st.surge.map((v) => '×' + (1 + v).toFixed(1)).join(' / ');
    const r = st.rain; $('fcRain').textContent = r < 0.0013 ? 'Steady' : r < 0.002 ? 'Heavy' : 'Torrential';
    $('fcTideRow').style.display = st.tide ? '' : 'none'; $('fcTide').textContent = st.tide ? `+${st.tide.toFixed(1)}` : '';
    $('fcPeak').textContent = mmss(st.dur * (st.peak ?? Math.max(...(st.peaks || [0.5]))));
    $('fcNote').textContent = game.phase === 'play' ? (game.gates.length ? 'Click a sluice tag to lift it a third more; right-click shuts it.' : 'Sandbags (3) still work, at a rush price.') : 'Flows are multiples of the river\'s normal flow. The strip at the top shows the storm hour by hour.';
  }
  const bank = (game.def.rivers[0].plain ?? 1.2) + (game.def.rivers[0].ridge ?? 0.8);
  setStaff('gRiver', (s.stage + 0.5) / 5, (bank + 0.5) / 5, (s.stageMax + 0.5) / 5);
  $('gRiverV').textContent = (s.stage >= 0 ? '+' : '') + s.stage.toFixed(1);
  setStaff('gSquare', s.squareDepth / 0.4, 0.22 / 0.4);
  $('gSquareV').textContent = s.squareDepth < 0.02 ? 'dry' : s.squareDepth.toFixed(2);
  drawHydro();
  $('startBtn').disabled = game.phase !== 'plan' || !!game._syncing;
}

// ---- frame
let time = 0, stormVis = 0, flowLoud = 0, lightningT = 3;
function frame(dt) {
  time += dt;
  U.time.value = time;
  keyCamera(dt);
  // the game decides how much river to run
  let steps = 0;
  if (game.W && !game.paused) steps = game.update(dt);
  if (hitStop > 0) { hitStop -= dt; steps = 0; }
  if (steps) sim.step(steps);
  // storm look
  const st = game.storm;
  const sx = game.phase === 'play' && st ? clamp(game.stormT / st.dur, 0, 1) : 0;
  const want = game.phase === 'play' ? 0.35 + 0.65 * game.shape(sx, (st.peak ?? 0.5) - 0.05) : 0;
  stormVis += (want - stormVis) * Math.min(1, dt * 0.8);
  U.storm.value = stormVis;
  world.setSun(sunDir, stormVis);
  // lightning in the worst of it
  if (game.phase === 'play' && stormVis > 0.55 && !game.paused) {
    lightningT -= dt * game.speed;
    if (lightningT < 0) { lightningT = 2 + Math.random() * 7 / stormVis; flash = 1; sound.thunder(Math.random()); }
  }
  flash = Math.max(0, flash - dt * 4);
  U.flash.value = flash * (0.6 + 0.4 * Math.sin(time * 60));
  $('flashv').style.opacity = (flash * 0.35).toFixed(3);
  // pointer ring and preview
  if (ptr.in && game.tool && !drag && game.W) {
    ptr.hit = pick(ptr.ndc.x, ptr.ndc.y);
    if (ptr.hit) { U.ring.value.set(ptr.hit.x, ptr.hit.z, game.tool === 'bags' ? 1.2 : game.tool === 'pump' ? 3.5 : 2.5, 1); U.ringColor.value.set(game.tool === 'dig' ? '#e4572e' : '#ffffff'); }
    else U.ring.value.w = 0;
  } else U.ring.value.w = drag && drag.mode === 'tool' ? 0 : 0;
  if (previewDirty) {
    previewDirty = false;
    const cost = $('cost');
    if (stroke && game.tool) {
      preview = game.plan(game.tool, stroke.pts.map((p) => ({ ...p })));
      world.setRibbon(world.ghost, preview.ribbon.length > 1 ? preview.ribbon : [preview.ribbon[0], { ...preview.ribbon[0], x: preview.ribbon[0].x + 0.3 }], preview.width, preview.ok ? (game.tool === 'dig' ? '#ffb199' : '#ffffff') : '#e4572e');
      cost.style.display = 'block'; cost.classList.toggle('bad', !preview.ok);
      cost.textContent = preview.ok ? `${preview.label} · ${Math.round(preview.cost)}${preview.spoilUsed > 1 ? ` (+${Math.round(preview.spoilUsed)} spoil)` : ''}` : preview.why;
    } else { world.setRibbon(world.ghost, null); cost.style.display = 'none'; }
  }
  if (stroke) { $('cost').style.left = ptr.x + 'px'; $('cost').style.top = ptr.y + 'px'; if (Math.floor(time * 20) % 3 === 0) previewDirty = true; }
  // tutorial guides
  if (game.tut && game.W) {
    const s = game.tut.step;
    const line = s >= 1 && s <= 3 ? game.W.tutorialLine : s === 6 ? game.W.gateHint : null;
    world.setRibbon(world.target, line ? line.map(([x, z]) => ({ x, z, y: game.groundAt(x, z) + 0.6 })) : null, s === 6 ? 3 : 4, '#f2b33d');
  } else world.setRibbon(world.target, null);
  placeCamera(dt);
  // the mill wheel turns with the river
  sim.frame(steps * SIM_DT, time);
  world.update(camera, dt, game.phase === 'play' && st ? game.shape(sx, Math.max(0.15, (st.peak ?? 0.5) - 0.12)) * 0.9 + 0.1 : 0);
  pipeline.render();
  updateLabels();
  // sound beds
  const stage = game.stage || 0;
  flowLoud += (clamp(0.25 + stage * 0.25, 0, 1) - flowLoud) * Math.min(1, dt * 2);
  sound.update(time, flowLoud * clamp(400 / cam.dist, 0.5, 1.4), game.phase === 'play' ? stormVis : 0, stormVis);
  hud(dt);
}

// ---- boot
let ready = false, lastT = performance.now();
renderer.setAnimationLoop(() => {
  const now = performance.now(), raw = (now - lastT) / 1000; lastT = now;
  if (!ready) return;
  frame(Math.min(raw, 1 / 20));
});
// a first level behind the title so the board is alive under it
game.load(0); frameTown(); placeCamera(0); camGoal.az = cam.az = 0.6;
game.phase = 'intro';
for (let i = 0; i < 3; i++) { sim.step(STEPS); sim.frame(STEPS * SIM_DT, 0); }
ready = true;
if (qs.has('skip')) { $('title').classList.add('gone'); $('title').style.display = 'none'; loadLevel(+qs.get('level') || 0, false); }
else showTitle();

// ---- hooks
// frames driven by hand (hooks, no rAF) must advance three's frame bookkeeping themselves, or the pass node
// thinks it has already drawn this frame and the scene is never re-rendered
function tick() {
  const nf = renderer._nodes && renderer._nodes.nodeFrame; if (!nf) return;
  if (renderer.info.autoReset === true) renderer.info.reset();
  nf.update(); renderer.info.frame = nf.frameId;
}
function manualFrame(dt) { tick(); frame(dt); }
window.__shot = async () => {
  manualFrame(0);
  await device.queue.onSubmittedWorkDone();
  const c = document.createElement('canvas'); c.width = 960; c.height = 540;
  const g = c.getContext('2d'), sw = canvas.width, sh = canvas.height, k = Math.max(960 / sw, 540 / sh);
  pipeline.render();
  g.drawImage(canvas, (sw - 960 / k) / 2, (sh - 540 / k) / 2, 960 / k, 540 / k, 0, 0, 960, 540);
  return new Promise((res) => c.toBlob(res, 'image/jpeg', 0.9));
};
const gpu = () => device.queue.onSubmittedWorkDone();
window.__dbg = {
  sim, world, game, renderer, camera, cam, camGoal, U, P, sound, LEVELS,
  async run(seconds = 1) {
    const n = Math.max(1, Math.round(seconds * 60)), t0 = performance.now();
    for (let i = 0; i < n; i++) { manualFrame(1 / 60); if (i % 3 === 2) await gpu(); }
    await gpu();
    return (performance.now() - t0) / n;
  },
  async info() {
    const out = [];
    for (let r = 0; r < 3; r++) {
      const t0 = performance.now(); const n = 20;
      for (let i = 0; i < n; i++) { manualFrame(1 / 60); await gpu(); }
      out.push((performance.now() - t0) / n);
    }
    return { ...game.state(), msPerFrame: Math.min(...out), msRuns: out, canvas: [canvas.width, canvas.height], steps: sim.steps };
  },
  state: () => game.state(),
  level(n, brief = false) { closeCards(); $('title').classList.add('gone'); $('title').style.display = 'none'; loadLevel(n, brief); return game.state(); },
  tool(t, lvl) { if (lvl !== undefined) setLevel(lvl); game.tool = null; setTool(t); return game.tool; },
  // pts: [[x, z], ...] in world cells. Returns the plan that was committed.
  build(tool, pts, lvl = 1) {
    const res = game.plan(tool, pts.map(([x, z]) => ({ x, z })), lvl);
    const ok = game.commit(res);
    return { ok, cost: Math.round(res.cost), volume: Math.round(res.volume), why: res.why, budget: Math.round(game.budget) };
  },
  preview(tool, pts, lvl = 1) { const r = game.plan(tool, pts.map(([x, z]) => ({ x, z })), lvl); return { ok: r.ok, cost: Math.round(r.cost), volume: Math.round(r.volume), why: r.why }; },
  undo: () => game.undo(),
  storm() { closeCards(); startStorm(); return game.state(); },
  gate(i, open) { game.toggleGate(i, open); return game.gates.map((g) => g.open); },   // open: true/false, a fraction 0..1, or undefined to step a third
  speed(s) { game.speed = s; return s; },
  next() { closeCards(); onPlanStart(); return game.state(); },
  // run the current storm to its end (or loss) in slices; returns the state
  async finishStorm(maxSeconds = 200) {
    let t = 0;
    while (game.phase === 'play' && t < maxSeconds) { await this.run(2); t += 2; }
    return game.state();
  },
  camera(azDeg, elDeg, dist, x, z) {
    camGoal.az = cam.az = azDeg * Math.PI / 180; camGoal.el = cam.el = elDeg * Math.PI / 180;
    if (dist) camGoal.dist = cam.dist = dist;
    if (x !== undefined) { camGoal.target.set(x, game.groundAt(x, z), z); cam.target.copy(camGoal.target); }
    cam.fly = null; placeCamera(0); return [cam.az, cam.el, cam.dist];
  },
  ui(on) { document.body.classList.toggle('shot', !on); },
  pause: (on) => togglePause(on),
  ground: (x, z) => game.groundAt(x, z),
  // river water level along each river: [t, water surface - design level, depth]
  async profile(k = 0, n = 12) {
    const a = await sim.read(); const r = game.W.rivers[k]; const out = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n; const L = t * r.info.L;
      let p = null; for (const s of r.info.segs) if (L <= s.s0 + s.len) { const kk = (L - s.s0) / s.len; p = { x: s.ax + (s.bx - s.ax) * kk, z: s.az + (s.bz - s.az) * kk }; break; }
      if (!p) continue;
      const i0 = Math.floor(Math.min(N - 1, Math.max(0, p.z))) * N + Math.floor(Math.min(N - 1, Math.max(0, p.x)));
      const surf = a[i0 * 4] + a[i0 * 4 + 1] + a[i0 * 4 + 2];
      const wl = r.wl0 + (r.wl1 - r.wl0) * t;
      out.push([+t.toFixed(2), +(surf - wl).toFixed(2), +a[i0 * 4 + 2].toFixed(2), Math.round(p.x), Math.round(p.z)]);
    }
    return out;
  },
  // a scripted playthrough: plan[k] = { builds: [[tool, [[x, z], ...], level]], gates: [[stormSecond, gateIndex, open]] }
  async trial(lvl, plan = [], { quiet = true } = {}) {
    this.level(lvl);
    await this.run(1);
    const log = [];
    for (let k = 0; k < game.def.storms.length; k++) {
      const p = plan[k] || {};
      const built = (p.builds || []).map(([t, pts, l]) => this.build(t, pts, l ?? 1));
      await this.run(0.5);
      this.storm();
      const gates = [...(p.gates || [])];
      let peakSq = 0, minS = 0;
      while (game.phase === 'play') {
        while (gates.length && game.stormT >= gates[0][0]) { const [, i, o] = gates.shift(); game.toggleGate(i, o); }
        await this.run(1);
        peakSq = Math.max(peakSq, game.squareDepth || 0);
        if (game.stormT > 400) break;
      }
      const st = game.state();
      log.push({ storm: k, built: built.map((b) => b.ok ? b.cost : 'X:' + b.why), phase: st.phase, stageMax: +(game.lastReport?.stageMax ?? game.stageMax ?? 0).toFixed(2), squareMax: +peakSq.toFixed(2), housesLost: st.housesLost, breaches: st.breaches, budget: st.budget });
      if (st.phase === 'lost' || st.phase === 'won') break;
      closeCards(); onPlanStart();
      while (game._syncing) await this.run(0.1);
    }
    return { log, final: game.state(), score: game.score() };
  },
  // where a board point lands on screen (CSS px), for driving the real UI with clicks
  project(x, z, y) { const v = new THREE.Vector3(x, y ?? game.groundAt(x, z), z).project(camera); return [Math.round((v.x + 1) / 2 * innerWidth), Math.round((1 - v.y) / 2 * innerHeight)]; },
  // run a trial in the background (so a caller with a short timeout can poll it): bg(...) then await wait()
  bg(lvl, plan) { this._bg = null; this.trial(lvl, plan).then((r) => { this._bg = r; }); return 'started'; },
  async wait(sec = 35) {
    for (let i = 0; i < sec * 4 && !this._bg; i++) await new Promise((r) => setTimeout(r, 250));
    const s = game.state();
    return { done: !!this._bg, phase: s.phase, storm: s.storm, t: Math.round(s.stormT), housesLost: s.housesLost, houses: s.houses, budget: s.budget, score: s.score, stars: s.stars, reason: s.reason,
      log: this._bg && this._bg.log.map((l) => [l.storm, l.built.join('+'), l.phase, l.housesLost, l.squareMax]) };
  },
  async water() { const a = await sim.read(); let w = 0, bad = 0; for (let i = 0; i < N * N; i++) { const d = a[i * 4 + 2]; if (!Number.isFinite(d)) bad++; else w += d; } return { water: w, bad }; },
};
