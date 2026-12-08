// Undermine: a tunnelling heist under a sleeping street.
//   world.js     the ground: CPU-owned density/material volume mirrored into a 3D texture; digging, connectivity, water
//   mesher.js    marching cubes on the GPU into indirect-drawn chunk meshes (from Burrow)
//   light.js     the helmet lamp's shadow map; small lights occluded through the volume
//   materials.js triplanar ground (loam, clay, gravel, rock, brick, concrete, road), cutaway face, water, facades
//   post.js      dust in the lamp beam, night sky, bloom and tone
//   scene.js     street, cellar, vault, loot, pipes, watchmen, props, pumps, cart, tools in hand
//   game.js      the rules; levels.js the five jobs and the shop; audio.js; fx.js; autoplay.js plays a job for testing
import * as THREE from 'three/webgpu';
import { U, LIGHT_POS, LIGHT_COL, NX, NY, NZ, OX, OY, OZ, CELL, STREET, KERB, MAT_NAMES } from './env.js';
import { World } from './world.js';
import { Mesher } from './mesher.js';
import { Lighting } from './light.js';
import { makeTerrainMaterial, makeCutMaterial, makeWaterMaterial } from './materials.js';
import { Post } from './post.js';
import { buildStreet, makeTools } from './scene.js';
import { FX } from './fx.js';
import { Sound } from './audio.js';
import { Game, fmtClock, HAND_CAP, CART_CAP } from './game.js';
import { LEVELS, SHOP, LOOT_VALUE } from './levels.js';
import { Autopilot } from './autoplay.js';

const $ = (id) => document.getElementById(id);
const qs = new URLSearchParams(location.search);
const canvas = $('scene'), titleEl = $('title');
const lockPointer = () => { try { const p = canvas.requestPointerLock?.(); p?.catch?.(() => {}); } catch (e) {} };
const fail = (msg) => { titleEl.classList.add('fail'); $('err').innerHTML = msg; };
const progress = (f, label) => { $('bar').firstElementChild.style.width = (f * 100).toFixed(0) + '%'; if (label) $('go').textContent = label; };
if (!navigator.gpu) { fail('Undermine needs <b>WebGPU</b>, which this browser does not offer. Try a recent Chrome, Edge or Safari on a computer with a reasonably modern GPU.'); throw new Error('no WebGPU'); }

// ------------------------------------------------------------------ saved progress
const SAVE_KEY = 'undermine.v1';
const fresh = () => ({ wallet: 400, kit: { props: 8, pumps: 1, quiet: 0, lamp: 0, cart: 0, lung: 0 }, unlocked: 1, best: [], sel: 0 });
let save; try { save = Object.assign(fresh(), JSON.parse(localStorage.getItem(SAVE_KEY) || 'null') || {}); } catch { save = fresh(); }
const persist = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { /* private mode */ } };

// ------------------------------------------------------------------ renderer and the parts
const QUALITY = { low: { pr: 1, steps: 10, vs: 0.35 }, med: { pr: 1.5, steps: 16, vs: 0.5 }, high: { pr: 2, steps: 24, vs: 0.5 } };
let quality = qs.get('q') || 'med';
const renderer = new THREE.WebGPURenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
try { await renderer.init(); } catch (e) { fail('WebGPU would not start on this device: ' + (e.message || e)); throw e; }
if (!renderer.backend.isWebGPUBackend) { fail('Undermine needs <b>WebGPU</b>; this browser only offered WebGL.'); throw new Error('no WebGPU backend'); }
const device = renderer.backend.device;
device.addEventListener('uncapturederror', (e) => console.error('GPU', e.error.message.slice(0, 900)));
const gpu = () => device.queue.onSubmittedWorkDone();

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 400);
scene.add(camera);
const world = new World(), mesher = new Mesher(renderer), lighting = new Lighting(renderer);
world.onDirty = (a, b) => mesher.markCells(a, b);
const sound = new Sound();
const matT = makeTerrainMaterial(mesher.L.pool);
mesher.setMaterial(matT, (m) => m.layers.enable(1));
scene.add(mesher.group);
const cut = new THREE.Mesh(new THREE.PlaneGeometry(NX * CELL, 20.25), makeCutMaterial());
cut.rotation.y = Math.PI; cut.position.set(OX + (NX - 1) * CELL / 2, -10.125, 0); cut.visible = false; cut.frustumCulled = false; cut.renderOrder = 4; scene.add(cut);
const water = new THREE.Mesh(new THREE.PlaneGeometry(NX * CELL, NZ * CELL), makeWaterMaterial());
water.rotation.x = -Math.PI / 2; water.position.set(OX + (NX - 1) * CELL / 2, -100, OZ + (NZ - 1) * CELL / 2); water.renderOrder = 6; water.frustumCulled = false; scene.add(water);
const fx = new FX(world); scene.add(fx.group);
const tools = makeTools(); camera.add(tools);
const post = new Post(renderer, scene, camera);
const gameRoot = new THREE.Group(); scene.add(gameRoot);
const game = new Game(world, { fx, sound, root: gameRoot, on: onGame });
let street = null, level = 0, phase = 'intro', paused = false, loading = false;
const auto = new Autopilot(game, world);

// ------------------------------------------------------------------ jobs
async function loadLevel(i) {
  loading = true;
  level = Math.max(0, Math.min(LEVELS.length - 1, i));
  const L = LEVELS[level];
  world.generate(L);
  mesher.reset(); await mesher.build();
  if (street) gameRoot.remove(street.group);
  street = buildStreet(L, world); gameRoot.add(street.group);
  const kit = { ...save.kit }; if (L.kit && L.kit.props) kit.props = Math.max(kit.props, L.kit.props);
  game.load(L, level, kit, street);
  fx.clear();
  U.waterTable.value = L.wt;
  U.lampPower.value = kit.lamp ? 2.4 : 1.6; U.lampRange.value = kit.lamp ? 34 : 22; U.lampCone.value = kit.lamp ? 0.7 : 0.8;
  U.lampColor.value.set(kit.lamp ? 0xfff2dc : 0xffd39a).convertSRGBToLinear();
  setXray(false); view.focus = null; view.endT = 0;
  $('jobName').textContent = 'Job ' + (level + 1) + ' · ' + L.name;
  buildBags(); buildSusp();
  loading = false;
}
function startJob(i) {
  sound.start();
  return loadLevel(i).then(() => {
    phase = 'play'; paused = false; auto.stop();
    show('plan', false); show('end', false); show('pause', false); show('title', false);
    document.body.classList.add('playing');
    if (!qs.has('skip')) lockPointer();
    toast('Job ' + (level + 1) + ': ' + LEVELS[level].name, 'quota $' + LEVELS[level].quota.toLocaleString() + ' · dawn at ' + fmtClock(LEVELS[level].clock.dawn), 4200);
  });
}

function onGame(kind, data) {
  if (kind === 'toast') toast(data.a, data.b);
  else if (kind === 'end') endJob(data);
  else if (kind === 'collapse') { if (data.dist < 10) view.hitstop = 0.08; }
  else if (kind === 'banked') view.flash = 0.6;
}

// ------------------------------------------------------------------ screens
function show(id, on) { $(id).classList.toggle('hide', !on); }
function toast(a, b, ms = 3600) { const t = $('toast'); t.firstElementChild.textContent = a; t.lastElementChild.textContent = b || ''; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), ms); }

function openPlan() {
  phase = 'plan'; paused = false; auto.stop();
  document.exitPointerLock?.();
  document.body.classList.remove('playing');
  show('title', false); show('end', false); show('pause', false); show('plan', true);
  save.sel = Math.min(save.sel, save.unlocked - 1);
  renderPlan();
}
function renderPlan() {
  const jobs = $('jobs'); jobs.innerHTML = '';
  LEVELS.forEach((L, i) => {
    const b = document.createElement('button'); b.className = 'cond' + (i === save.sel ? ' sel' : '');
    const locked = i >= save.unlocked;
    b.disabled = locked;
    b.innerHTML = (i + 1) + '. ' + L.name + '<small>' + (locked ? 'locked' : save.best[i] ? 'best $' + save.best[i].toLocaleString() : L.tutorial ? 'the tutorial' : 'not done yet') + '</small>';
    b.onclick = () => { save.sel = i; sound.ui(); persist(); renderPlan(); };
    jobs.appendChild(b);
  });
  const L = LEVELS[save.sel];
  $('briefStamp').textContent = 'Job ' + (save.sel + 1) + (L.tutorial ? ' · tutorial' : '');
  $('briefName').textContent = L.name; $('briefWhere').textContent = L.town + ' · ' + (L.vault.wall === 'BRICK' ? 'brick' : 'concrete') + ' strongroom';
  $('briefText').textContent = L.brief;
  const dist = Math.hypot(L.vault.x - L.cellar.x, L.vault.z - L.cellar.z);
  const facts = [
    ['quota', '$' + L.quota.toLocaleString()], ['in the vault', '$' + (L.loot.gold * LOOT_VALUE.gold + L.loot.notes * LOOT_VALUE.notes).toLocaleString()], ['night', fmtClock(L.clock.start) + '–' + fmtClock(L.clock.dawn)],
    ['distance', Math.round(dist) + ' m'], ['vault floor', (-L.vault.floor).toFixed(1) + ' m down'], ['water table', (-L.wt).toFixed(1) + ' m down'],
    ['watchmen', L.guards.filter((g) => !g.dog).length + (L.guards.some((g) => g.dog) ? ' + a dog' : '')], ['rock from', L.strata.rockTop.toFixed(1) + ' m'], ['gravel', L.strata.gravel.length ? 'yes, running' : 'none'],
  ];
  $('facts').innerHTML = facts.map(([a, b]) => `<div><span class="muted">${a}</span><b class="cond">${b}</b></div>`).join('');
  drawElevation($('elev'), L);
  $('wallet').textContent = '$' + save.wallet.toLocaleString();
  const k = save.kit;
  $('kitTxt').innerHTML = `Kit: ${Math.max(k.props, L.kit && L.kit.props || 0)} props${L.kit && L.kit.props > k.props ? ' (loaned)' : ''} · ${k.pumps} pump${k.pumps === 1 ? '' : 's'}${k.quiet ? ' · muffled drill' : ''}${k.lamp ? ' · carbide lamp' : ''}${k.cart ? ' · rail cart' : ''}${k.lung ? ' · diver’s lung' : ''}`;
  const si = $('shopItems'); si.innerHTML = '';
  for (const it of SHOP) {
    const owned = it.id === 'props' ? k.props : it.id === 'pump' ? k.pumps : k[it.id];
    const maxed = it.max !== undefined && owned >= it.max;
    const d = document.createElement('div'); d.className = 'item';
    d.innerHTML = `<b>${it.name}</b><button ${maxed || save.wallet < it.price ? 'disabled' : ''}>${maxed ? 'owned' : '$' + it.price}</button><small>${it.desc}${it.id === 'props' ? ' You have ' + k.props + '.' : it.id === 'pump' ? ' You have ' + k.pumps + '.' : ''}</small>`;
    d.querySelector('button').onclick = () => {
      if (save.wallet < it.price || maxed) return;
      save.wallet -= it.price;
      if (it.id === 'props') k.props += it.stack; else if (it.id === 'pump') k.pumps++; else k[it.id] = 1;
      sound.start(); sound.coin(); persist(); renderPlan();
    };
    si.appendChild(d);
  }
}
function drawElevation(cv, L) {
  const g = cv.getContext('2d'), W = cv.width, Hh = cv.height;
  const sx = (x) => (x + 40) / 80 * W, top = 60, sy = (y) => top + (-y) / 16 * (Hh - top);
  g.clearRect(0, 0, W, Hh);
  g.fillStyle = '#efe8d6'; g.fillRect(0, 0, W, Hh);
  // strata
  const band = (d0, d1, col) => { g.fillStyle = col; g.fillRect(0, sy(-d0), W, sy(-d1) - sy(-d0)); };
  band(0, L.strata.clayTop, '#cdb99a'); band(L.strata.clayTop, L.strata.clayBot, '#d9a682'); band(L.strata.clayBot, L.strata.rockTop, '#cdb99a'); band(L.strata.rockTop, 16, '#a9adb3');
  for (const gr of L.strata.gravel) { g.fillStyle = 'rgba(120,110,95,.45)'; g.fillRect(0, sy(-gr.top), W, sy(-gr.bot) - sy(-gr.top)); }
  g.fillStyle = 'rgba(12,13,16,.18)'; for (let y = 0; y < Hh; y += 6) for (let x = (y / 6) % 2 * 6; x < W; x += 12) if (y > top) g.fillRect(x, y, 1.5, 1.5);
  for (const b of L.strata.boulders) { g.fillStyle = '#9097a0'; g.beginPath(); g.ellipse(sx(b[0]), sy(b[1]), b[3] / 80 * W, b[3] / 16 * (Hh - top), 0, 0, Math.PI * 2); g.fill(); }
  // the street and the buildings above it
  g.fillStyle = '#1b1c20'; g.fillRect(0, top - 3, W, 3);
  const bs = world.buildings && world.L === L ? world.buildings.filter((b) => b.side > 0) : [];
  g.strokeStyle = '#0c0d10'; g.lineWidth = 1.5;
  for (const b of bs) { g.strokeRect(sx(b.x0), top - b.h * 4.2, sx(b.x1) - sx(b.x0), b.h * 4.2); }
  // water table
  g.strokeStyle = '#2f7fb8'; g.setLineDash([8, 6]); g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, sy(L.wt)); g.lineTo(W, sy(L.wt)); g.stroke();
  g.fillStyle = 'rgba(47,127,184,.12)'; g.fillRect(0, sy(L.wt), W, Hh - sy(L.wt));
  // mains
  g.strokeStyle = '#b5561f'; g.setLineDash([3, 3]); g.lineWidth = 3;
  for (const p of L.mains) { g.beginPath(); g.moveTo(0, sy(p.y)); g.lineTo(W, sy(p.y)); g.stroke(); }
  g.setLineDash([]);
  // cellar and vault
  const C = L.cellar, Vv = L.vault;
  g.lineWidth = 2.5; g.strokeStyle = '#0c0d10'; g.fillStyle = 'rgba(243,168,58,.35)';
  g.fillRect(sx(C.x - C.w / 2), sy(C.floor + C.h), C.w / 80 * W, C.h / 16 * (Hh - top)); g.strokeRect(sx(C.x - C.w / 2), sy(C.floor + C.h), C.w / 80 * W, C.h / 16 * (Hh - top));
  g.fillStyle = 'rgba(194,54,42,.25)'; g.lineWidth = 2 + Vv.thick * 4;
  g.fillRect(sx(Vv.x - Vv.w / 2), sy(Vv.floor + Vv.h), Vv.w / 80 * W, Vv.h / 16 * (Hh - top)); g.strokeRect(sx(Vv.x - Vv.w / 2), sy(Vv.floor + Vv.h), Vv.w / 80 * W, Vv.h / 16 * (Hh - top));
  // guard routes
  g.strokeStyle = '#c2362a'; g.lineWidth = 2;
  L.guards.forEach((gd, i) => { const y = top - 8 - i * 7; const xs = gd.route.map((r) => r[0]); g.beginPath(); g.moveTo(sx(Math.min(...xs)), y); g.lineTo(sx(Math.max(...xs)), y); g.stroke(); g.fillStyle = '#c2362a'; g.beginPath(); g.arc(sx(gd.route[0][0]), y, 3.5, 0, 7); g.fill(); });
  g.fillStyle = '#0c0d10'; g.font = '13px "Courier New", monospace';
  g.fillText('CELLAR', sx(C.x) - 26, sy(C.floor) + 16); g.fillText('VAULT', sx(Vv.x) - 20, sy(Vv.floor) + 16);
  g.fillStyle = '#2f7fb8'; g.fillText('water table', 8, sy(L.wt) - 5);
  g.fillStyle = '#b5561f'; for (const p of L.mains) g.fillText('main', W - 44, sy(p.y) - 6);
  g.fillStyle = '#c2362a'; g.fillText('watchmen', 8, top - 10 - (L.guards.length - 1) * 7 - 8);
  g.fillStyle = '#0c0d10'; g.fillText('elevation, looking north · 10 m', W - 180, Hh - 8); g.fillRect(W - 180, Hh - 24, 10 / 80 * W, 3);
}

function endJob(r) {
  phase = r.win ? 'won' : 'lost';
  document.exitPointerLock?.();
  sound.drill(false);
  const L = LEVELS[level];
  if (r.win) {
    save.wallet += r.score; save.kit.props = game.kit.props;
    save.best[level] = Math.max(save.best[level] || 0, r.score);
    save.unlocked = Math.max(save.unlocked, Math.min(LEVELS.length, level + 2));
    save.sel = Math.min(level + 1, LEVELS.length - 1);
    persist();
  }
  view.focus = r.win ? game.pos.clone() : game.failure.pos.clone(); view.endT = 0;
  setXray(true);
  setTimeout(() => { if (phase === 'won' || phase === 'lost') fillEnd(r, L); }, r.win ? 900 : 1400);
}
function fillEnd(r, L) {
  document.body.classList.remove('playing');
  $('endStamp').textContent = r.win ? 'Clean away' : { heard: 'Caught', 'cave-in': 'Buried', drowned: 'Drowned', dawn: 'Dawn', abandoned: 'Walked away' }[r.reason] || 'Failed';
  $('endStamp').style.color = $('endStamp').style.borderColor = r.win ? '#2f6b2a' : '';
  $('endHead').textContent = r.win ? '$' + r.score.toLocaleString() + (save.best[level] === r.score ? ' · a new best' : '') : L.name + ': the job is off';
  $('endWhy').textContent = r.win ? `Banked $${r.banked.toLocaleString()} of the $${L.quota.toLocaleString()} quota, out with ${r.minutesLeft} minutes of night to spare.` : r.text;
  const s = game.stats;
  const cells = r.win ? [
    ['banked', '$' + r.banked.toLocaleString()], ['time bonus', '$' + r.bonus.time], ['no cave-ins', r.bonus.clean ? '$' + r.bonus.clean : '—'], ['never heard', r.bonus.ghost ? '$' + r.bonus.ghost : '—'],
  ] : [['banked', '$' + game.banked.toLocaleString() + ' / ' + L.quota.toLocaleString()], ['time', fmtClock(game.clock)], ['cave-ins', s.collapses], ['heard', s.listened + '×']];
  cells.push(['dug', s.dug.toFixed(0) + ' m³'], ['props set', s.propsUsed], ['drilling', s.drillSec.toFixed(0) + ' s'], ['loudest', Math.round(s.peakNoise * 100) + '%']);
  $('endStats').innerHTML = cells.map(([a, b]) => `<div><span class="muted">${a}</span><b class="cond">${b}</b></div>`).join('');
  $('endLog').innerHTML = game.log.map((e) => `<div class="${e.kind}">${fmtClock(e.t)} · ${e.text}</div>`).join('');
  $('endLog').scrollTop = 1e6;
  drawTrace($('trace'));
  $('bNext').style.display = r.win && level < LEVELS.length - 1 ? '' : 'none';
  $('bRetry').textContent = r.win ? 'Play it again (R)' : 'Try it again (R)';
  show('end', true);
}
function drawTrace(cv) {
  const g = cv.getContext('2d'), W = cv.width, Hh = cv.height, T = game.noiseTrace;
  g.clearRect(0, 0, W, Hh); g.fillStyle = 'rgba(12,13,16,.06)'; g.fillRect(0, 0, W, Hh);
  if (T.length < 2) return;
  const t0 = T[0][0], t1 = T[T.length - 1][0] || t0 + 1, X = (t) => (t - t0) / Math.max(1, t1 - t0) * W, Y = (v) => Hh - 4 - Math.min(1, v) * (Hh - 8);
  g.strokeStyle = 'rgba(194,54,42,.8)'; g.lineWidth = 1.5; g.beginPath(); T.forEach((p, i) => { i ? g.lineTo(X(p[0]), Y(p[2])) : g.moveTo(X(p[0]), Y(p[2])); }); g.stroke();
  g.fillStyle = 'rgba(243,168,58,.85)'; for (const p of T) { const h = Hh - 4 - Y(p[1]); if (h > 0.5) g.fillRect(X(p[0]), Y(p[1]), 2, h); }
  g.fillStyle = '#0c0d10'; g.font = '11px "Courier New", monospace'; g.fillText('noise (amber) against what the nearest watchman could hear (red), all night', 6, 12);
}

function setPaused(on) {
  if (phase !== 'play') return;
  paused = on; show('pause', on);
  if (on) { document.exitPointerLock?.(); sound.drill(false); }
}

// ------------------------------------------------------------------ cutaway
const view = { xray: false, orbit: 0, tilt: 0.16, dist: 30, cutOff: 0, focus: null, endT: 0, hitstop: 0, flash: 0, bob: 0 };
function setXray(on) {
  view.xray = !!on; U.xray.value = on ? 1 : 0; cut.visible = !!on;
  $('bXray').setAttribute('aria-pressed', on ? 'true' : 'false'); document.body.classList.toggle('xray', !!on);
  if (on) { view.orbit = 0; view.cutOff = 0; document.exitPointerLock?.(); }
  else if (phase === 'play' && !qs.has('skip')) lockPointer();
  if (game.miner) game.miner.visible = !!on;
}

// ------------------------------------------------------------------ input
const keys = new Set(), input = { x: 0, z: 0, run: false, jump: false, use: false, alt: false };
const mouse = { l: false, r: false, locked: false, drag: false, lx: 0, ly: 0 };
let dbgInput = null;
const TOOLS = ['pick', 'drill', 'prop', 'pump'];
window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'SELECT') return;
  const k = e.key.toLowerCase(); keys.add(k);
  if (phase === 'intro') { if ((k === 'enter' || k === ' ') && !$('go').disabled) $('go').click(); return; }
  if (k === 'm') setMuted(!sound.muted);
  if (phase === 'play' && !paused) {
    if (k === 'x' || k === 'tab') { setXray(!view.xray); e.preventDefault(); }
    else if (k >= '1' && k <= '4') game.setTool(TOOLS[+k - 1]);
    else if (k === 'e') game.interact();
    else if (k === 'p' || k === 'escape') setPaused(true);
    else if (k === 'r') startJob(level);
    else if (k === 'f') game.placeProp();
  } else if (phase === 'play' && paused) { if (k === 'p' || k === 'escape') { setPaused(false); lockPointer(); } else if (k === 'r') startJob(level); }
  else if (phase === 'won' || phase === 'lost') { if (k === 'r') startJob(level); else if (k === 'enter' && phase === 'won' && level < LEVELS.length - 1) startJob(level + 1); }
  if (k === ' ' || k.startsWith('arrow') || k === 'tab') e.preventDefault();
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
window.addEventListener('blur', () => { keys.clear(); mouse.l = mouse.r = false; });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('mousedown', (e) => {
  sound.start();
  if (phase === 'play' && !view.xray && !mouse.locked && !paused) lockPointer();
  if (e.button === 0) mouse.l = true; if (e.button === 2) mouse.r = true;
  mouse.drag = true; mouse.lx = e.clientX; mouse.ly = e.clientY;
});
window.addEventListener('mouseup', (e) => { if (e.button === 0) mouse.l = false; if (e.button === 2) mouse.r = false; mouse.drag = false; });
document.addEventListener('pointerlockchange', () => {
  const was = mouse.locked; mouse.locked = document.pointerLockElement === canvas;
  if (was && !mouse.locked && phase === 'play' && !view.xray && !paused) setPaused(true);
});
window.addEventListener('mousemove', (e) => {
  if (view.xray || phase !== 'play') {
    if (mouse.drag && (view.xray)) { view.orbit = Math.max(-1.1, Math.min(1.1, view.orbit - (e.clientX - mouse.lx) * 0.004)); view.tilt = Math.max(-0.1, Math.min(1.2, view.tilt + (e.clientY - mouse.ly) * 0.003)); }
    mouse.lx = e.clientX; mouse.ly = e.clientY; return;
  }
  if (!mouse.locked) return;
  game.yaw -= e.movementX * 0.0022; game.pitch = Math.max(-1.45, Math.min(1.45, game.pitch - e.movementY * 0.0022));
});
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  if (view.xray) { if (e.shiftKey) view.dist = Math.max(10, Math.min(70, view.dist * Math.exp(e.deltaY * 0.001))); else view.cutOff = Math.max(-18, Math.min(18, view.cutOff - Math.sign(e.deltaY) * 0.5)); }
  else if (phase === 'play') { const i = TOOLS.indexOf(game.tool); for (let s = 1; s < 4; s++) { const t = TOOLS[(i + Math.sign(e.deltaY) * s + 8) % 4]; if ((t !== 'prop' || game.kit.props > 0) && (t !== 'pump' || game.pumpsLeft() > 0)) { game.setTool(t); break; } } }
}, { passive: false });
document.querySelectorAll('#tools div').forEach((d) => d.addEventListener('click', () => game.setTool(d.dataset.t)));
$('bXray').addEventListener('click', () => { if (phase === 'play') setXray(!view.xray); });
$('mute').addEventListener('click', () => { sound.start(); setMuted(!sound.muted); });
$('quality').addEventListener('change', (e) => { applyQuality(e.target.value); e.target.blur(); });
$('go').addEventListener('click', () => { sound.start(); sound.ui(); if (save.unlocked <= 1 && !save.best[0]) startJob(0); else openPlan(); });
$('planGo').addEventListener('click', () => startJob(save.sel));
$('bRetry').addEventListener('click', () => startJob(level));
$('bNext').addEventListener('click', () => startJob(level + 1));
$('bPlan').addEventListener('click', openPlan);
$('bLook').addEventListener('click', () => { show('end', false); setTimeout(() => { if (phase !== 'play') show('end', true); }, 6000); });
$('bResume').addEventListener('click', () => { setPaused(false); lockPointer(); });
$('bRestart').addEventListener('click', () => startJob(level));
$('bQuit').addEventListener('click', openPlan);
function setMuted(m) { sound.setMuted(m); $('mute').setAttribute('aria-pressed', m ? 'true' : 'false'); $('mute').textContent = m ? 'Muted' : 'Sound'; }
function applyQuality(q) {
  quality = QUALITY[q] ? q : 'med'; const Q = QUALITY[quality];
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, Q.pr, 2)); post.steps.value = Q.steps; post.volScale = Q.vs;
  $('quality').value = quality; resize();
}
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  const pr = renderer.getPixelRatio(); post.setSize(Math.max(2, Math.floor(w * pr)), Math.max(2, Math.floor(h * pr)));
}
window.addEventListener('resize', resize);

// ------------------------------------------------------------------ one step of everything
const lampPos = new THREE.Vector3(), lampDir = new THREE.Vector3(0, 0, -1), _v = new THREE.Vector3(), _w = new THREE.Vector3();
let frame = 0, simTime = 0;
function step(dt) {
  frame++; simTime += dt; U.time.value = simTime;
  if (view.hitstop > 0) { view.hitstop -= dt; dt *= 0.15; }
  const live = phase === 'play' && !paused && !loading;
  if (dbgInput) Object.assign(input, dbgInput);
  else {
    const block = view.xray || !live;
    input.x = block ? 0 : (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
    input.z = block ? 0 : (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0);
    input.run = keys.has('shift'); input.jump = !block && keys.has(' ');
    input.use = !block && (mouse.l && mouse.locked || keys.has('q')); input.alt = !block && (mouse.r && mouse.locked);
  }
  if (auto.on && live) auto.drive(dt, input);
  if (live) game.update(dt, input);
  else if (!paused) game.update(dt, { x: 0, z: 0 });
  if (!paused) fx.update(dt);
  world.flush();
  mesher.update(16);
  water.position.y = U.waterY.value; water.visible = U.waterY.value > -50;

  // the camera
  game.aimDir(); game.eyePos();
  if (view.xray || phase === 'won' || phase === 'lost') {
    if (phase !== 'play') view.endT += dt;
    const f = view.focus || _v.copy(game.pos).setY(game.pos.y + 0.8);
    const tgt = _w.copy(f);
    const cz = (view.focus ? view.focus.z : game.pos.z) - 0.6 + view.cutOff;
    U.cutZ.value = cz; cut.position.z = cz;
    const orb = view.orbit + (phase !== 'play' ? Math.sin(view.endT * 0.25) * 0.25 : 0), D = view.dist;
    tgt.y = Math.min(tgt.y + 1.5, -1.5) * 0.6 + (-4) * 0.4;
    camera.position.set(tgt.x + Math.sin(orb) * D * Math.cos(view.tilt), tgt.y + Math.sin(view.tilt) * D, tgt.z - Math.cos(orb) * D * Math.cos(view.tilt));
    camera.lookAt(tgt); camera.fov = 42; camera.near = 0.3; camera.far = 300;
    U.exposure.value += (1.25 - U.exposure.value) * Math.min(1, dt * 3);
  } else {
    const sp = Math.hypot(game.vel.x, game.vel.z);
    view.bob += dt * sp * 2.4 * (game.grounded ? 1 : 0);
    const sh = game.shake * game.shake;
    camera.position.copy(game.eye);
    camera.position.y += Math.sin(view.bob * 2) * 0.025 * Math.min(1, sp / 2.5) + (Math.random() - 0.5) * sh * 0.25;
    camera.position.x += (Math.random() - 0.5) * sh * 0.25; camera.position.z += (Math.random() - 0.5) * sh * 0.25;
    camera.rotation.set(game.pitch + (Math.random() - 0.5) * sh * 0.06, game.yaw + (Math.random() - 0.5) * sh * 0.06, Math.sin(view.bob) * 0.006, 'YXZ');
    camera.fov = 70; camera.near = 0.05; camera.far = 200;
    U.exposure.value += (1.0 - U.exposure.value) * Math.min(1, dt * 3);
  }
  camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  // the lamp: on the helmet, a beat behind the eyes
  // (a hand to the right and above the eyes, so every lump throws a shadow you can read)
  lampPos.copy(game.eye); lampPos.y += 0.22; if (!view.xray) { lampPos.x += Math.cos(game.yaw) * 0.2; lampPos.z -= Math.sin(game.yaw) * 0.2; }
  lampDir.lerp(game.aim, Math.min(1, dt * 14)).normalize();
  U.underwater.value += ((game.water.level > camera.position.y && !view.xray && world.connectedAt(camera.position.x, camera.position.y, camera.position.z) ? 1 : 0) - U.underwater.value) * Math.min(1, dt * 8);
  U.hurt.value = game.hurt || 0;
  view.flash = Math.max(0, view.flash - dt);
  updateTools(dt);
  const under = Math.max(0, Math.min(1, -camera.position.y / 2.5));
  sound.update(dt, { under: view.xray ? 0.3 : under, hiss: game.water.hiss || 0, rush: Math.min(1, (game.water.inflow || 0) / 1.5), pumps: game.water.pumping || 0, underwater: U.underwater.value > 0.5, tension: phase === 'play' ? game.tension || 0 : 0 });
  if (frame % 3 === 0) hud();
}

// tools in hand
function updateTools(dt) {
  const T = tools.userData.tools;
  const visible = phase === 'play' && !view.xray;
  for (const k in T) T[k].visible = visible && game.tool === k;
  if (!visible) return;
  const t = T[game.tool], s = game.swingT / 0.42;
  const sp = Math.hypot(game.vel.x, game.vel.z), bob = Math.sin(view.bob * 2) * 0.012 * Math.min(1, sp / 2);
  if (game.tool === 'pick') {
    const a = s > 0 ? Math.sin((1 - s) * Math.PI) : 0, wind = s > 0.7 ? (s - 0.7) / 0.3 : 0;
    t.position.set(0.33, -0.36 + bob + wind * 0.08, -0.52 - a * 0.25);
    t.rotation.set(-0.5 - a * 1.1 + wind * 0.9, 0.25, 0.35 - a * 0.2);
  } else if (game.tool === 'drill') {
    const j = game.drilling ? 0.006 : 0;
    t.position.set(0.27 + (Math.random() - 0.5) * j, -0.27 + bob + (Math.random() - 0.5) * j, -0.42 - (game.drilling ? 0.05 : 0));
    t.rotation.set(0.05, 0.08, 0);
    t.userData.bit.rotation.y += (game.drilling ? 60 : 0) * dt;
  } else { t.position.set(0.32, -0.38 + bob, -0.6); t.rotation.set(0.2, 0.4, 0.2); }
  if (game.swingT > 0 && game.tool !== 'pick') t.position.y -= game.swingT;
}

// ------------------------------------------------------------------ HUD
const susBars = [];
function buildSusp() { const s = $('susp'); s.innerHTML = ''; susBars.length = 0; game.guards.forEach((g) => { const d = document.createElement('div'); d.title = g.name; d.innerHTML = '<i></i>'; s.appendChild(d); susBars.push(d.firstChild); }); }
function buildBags() { const b = $('bags'); b.innerHTML = ''; for (let i = 0; i < game.capacity; i++) { const e = document.createElement('i'); if (i >= HAND_CAP) e.className = 'cart'; b.appendChild(e); } }
function hud() {
  if (!game.L) return;
  const L = game.L;
  $('clock').innerHTML = fmtClock(game.clock) + '<small>dawn ' + fmtClock(L.clock.dawn) + '</small>';
  const nf = (game.clock - L.clock.start) / (L.clock.dawn - L.clock.start);
  $('night').firstChild.style.width = (Math.min(1, nf) * 100).toFixed(1) + '%'; $('night').classList.toggle('late', L.clock.dawn - game.clock < 30);
  $('banked').innerHTML = '$' + game.banked.toLocaleString() + '<small> / $' + L.quota.toLocaleString() + '</small>';
  $('quota').firstChild.style.width = Math.min(100, game.banked / L.quota * 100).toFixed(1) + '%'; $('quota').classList.toggle('met', game.banked >= L.quota);
  const bags = $('bags').children, cartN = game.cart ? game.cart.loot.length : 0, handN = game.carried.length - cartN;
  for (let i = 0; i < bags.length; i++) bags[i].classList.toggle('on', i < HAND_CAP ? i < handN : i - HAND_CAP < cartN);
  let carryV = 0; for (const k of game.carried) carryV += LOOT_VALUE[k];
  $('carryNote').textContent = game.carried.length ? 'carrying $' + carryV.toLocaleString() + (handN ? ' · ' + Math.round(handN * 15) + '% slower' : '') : (game.cart ? 'cart: ' + (game.cart.pos.distanceTo(game.pos) < 5 ? 'with you' : 'behind') : '');
  // noise
  const n = game.noise, thr = game.threshold;
  $('noiseFill').style.width = (Math.min(1, n) * 100).toFixed(1) + '%';
  $('noiseLine').style.left = (Math.min(1, thr) * 100).toFixed(1) + '%';
  $('noiseBar').classList.toggle('over', n > thr);
  game.guards.forEach((g, i) => { if (susBars[i]) susBars[i].style.width = Math.min(100, g.susp * 100).toFixed(0) + '%'; });
  const oh = game.overhead || 0;
  $('footTxt').textContent = game.guards.some((g) => g.state === 'listen') ? 'someone is listening' : oh > 0.5 ? 'footsteps right overhead' : oh > 0.15 ? 'footsteps near' : oh > 0.04 ? 'footsteps, far off' : 'quiet overhead';
  // water
  const W = game.water, wet = W.level > -50;
  $('waterBox').classList.toggle('on', wet || game.water.bursts.length > 0);
  if (wet) {
    const depth = Math.max(0, W.level - world.lowestOpen());
    $('waterTxt').textContent = depth.toFixed(2) + ' m deep · ' + (W.inflow > W.outflow + 0.01 ? 'rising' : W.outflow > W.inflow + 0.01 ? 'falling' : 'steady') + (W.pumping ? ' · ' + W.pumping + ' pumping' : '');
    $('waterBar').firstChild.style.width = Math.min(100, depth / 2.5 * 100).toFixed(0) + '%';
  }
  $('breathWrap').classList.toggle('on', game.breath < 0.999);
  $('breathBar').firstChild.style.width = (game.breath * 100).toFixed(0) + '%';
  // tools
  document.querySelectorAll('#tools div').forEach((d) => { const t = d.dataset.t; d.classList.toggle('on', game.tool === t); d.classList.toggle('none', (t === 'prop' && game.kit.props <= 0) || (t === 'pump' && game.pumpsLeft() <= 0)); });
  $('nProps').textContent = '×' + game.kit.props; $('nPumps').textContent = '×' + game.pumpsLeft();
  document.querySelector('#tools div[data-t="drill"] span').textContent = game.kit.quiet ? 'muffled' : 'loud';
  $('prompt').innerHTML = phase === 'play' && !view.xray ? game.prompt : '';
  const h = $('hint'); if (game.hint) { h.textContent = game.hint; h.classList.add('on'); } else h.classList.remove('on');
  const coach = $('coach'); if (game.tut && phase === 'play') { coach.classList.add('on'); coach.lastElementChild.innerHTML = game.tutText || ''; } else coach.classList.remove('on');
  const d = -game.pos.y;
  $('mapDepth').textContent = (d > 0 ? d.toFixed(1) + ' m down · ' : '') + (game.inCellar() ? 'cellar' : world.vaultOpen && world.inRoom(game.pos.x, game.pos.y + 0.5, game.pos.z) === 2 ? 'vault' : MAT_NAMES[world.matAt(game.pos.x + game.aim.x, game.eye.y + game.aim.y, game.pos.z + game.aim.z)] || '');
  if (frame % 9 === 0) drawMap();
}
const mapC = $('mapC'), mapG = mapC.getContext('2d'), mapImg = mapG.createImageData(NX, NZ);
const off = document.createElement('canvas'); off.width = NX; off.height = NZ; const offG = off.getContext('2d');
function drawMap() {
  if (!game.L) return;
  const L = game.L, d = mapImg.data, wd = world.d, wl = game.water.level;
  for (let k = 0; k < NZ; k++) for (let i = 0; i < NX; i++) {
    const z = OZ + k * CELL, o = ((NZ - 1 - k) * NX + i) * 4;
    let r = 22, g = 22, b = 26;
    if (Math.abs(z) < STREET) { r = g = 34; b = 38; } else if (Math.abs(z) < KERB) { r = g = 46; b = 48; }
    d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = 255;
  }
  const fl = world.flagList;
  for (let n = 0; n < world.nFlag; n++) {
    const c = fl[n], i = c % NX, y = Math.floor(c / NX) % NY, k = Math.floor(c / (NX * NY));
    const o = ((NZ - 1 - k) * NX + i) * 4, wet = OY + y * CELL < wl;
    if (wet) { d[o] = 60; d[o + 1] = 140; d[o + 2] = 200; } else if (d[o] < 150) { d[o] = 200; d[o + 1] = 170; d[o + 2] = 110; }
  }
  offG.putImageData(mapImg, 0, 0);
  const g = mapG, sx = 240 / NX / CELL, X = (x) => (x - OX) * sx, Z = (z) => 120 - (z - OZ) * sx;
  g.imageSmoothingEnabled = false; g.drawImage(off, 0, 0, 240, 120);
  g.strokeStyle = 'rgba(232,224,204,.25)'; g.lineWidth = 1;
  for (const b of world.buildings) g.strokeRect(X(b.x0), Z(b.z1), (b.x1 - b.x0) * sx, (b.z1 - b.z0) * sx);
  g.strokeStyle = 'rgba(200,100,40,.8)'; g.setLineDash([3, 2]); for (const p of L.mains) { g.beginPath(); g.moveTo(0, Z(p.z)); g.lineTo(240, Z(p.z)); g.stroke(); } g.setLineDash([]);
  const C = world.cellarBox, Vb = world.vaultBox;
  g.strokeStyle = '#f3a83a'; g.strokeRect(X(C.c[0] - C.h[0]), Z(C.c[2] + C.h[2]), C.h[0] * 2 * sx, C.h[2] * 2 * sx);
  g.strokeStyle = '#ffcf7a'; g.lineWidth = 2; g.strokeRect(X(Vb.c[0] - Vb.h[0]), Z(Vb.c[2] + Vb.h[2]), Vb.h[0] * 2 * sx, Vb.h[2] * 2 * sx); g.lineWidth = 1;
  g.fillStyle = '#a77a45'; for (const p of game.props) g.fillRect(X(p.p.x) - 1, Z(p.p.z) - 1, 2, 2);
  g.fillStyle = '#58e07a'; for (const p of game.pumps) g.fillRect(X(p.p.x) - 1.5, Z(p.p.z) - 1.5, 3, 3);
  for (const gd of game.guards) {
    g.fillStyle = gd.state === 'listen' ? '#ffb347' : '#e5484d';
    g.beginPath(); g.arc(X(gd.pos.x), Z(gd.pos.z), gd.def.dog ? 2 : 3, 0, 7); g.fill();
    g.strokeStyle = 'rgba(229,72,77,.35)'; g.beginPath(); g.arc(X(gd.pos.x), Z(gd.pos.z), 5 * gd.def.sens * sx * 1.0, 0, 7); g.stroke();
  }
  // you
  g.save(); g.translate(X(game.pos.x), Z(game.pos.z)); g.rotate(-game.yaw); g.fillStyle = '#ffffff';
  g.beginPath(); g.moveTo(0, -5); g.lineTo(3.2, 3); g.lineTo(-3.2, 3); g.closePath(); g.fill(); g.restore();
}

function render(fromLoop = false) {
  // frames driven by __dbg.run / __shot happen outside three's animation loop, which is what normally advances its
  // per-frame bookkeeping (frame-scoped node updates, info.frame): advance it by hand so those frames are real
  if (!fromLoop) { const nf = renderer._nodes && renderer._nodes.nodeFrame; if (nf) { nf.update(); renderer.info.frame = nf.frameId; } }
  game.lights(camera.position, LIGHT_POS, LIGHT_COL);
  lighting.shadows(scene, lampPos, lampDir);
  post.render();
}

// ------------------------------------------------------------------ go
applyQuality(quality);
progress(0.15, 'Pricing the job…');
await loadLevel(Math.min(+(qs.get('level') || 1) - 1, LEVELS.length - 1));
progress(0.7, 'Lighting the lamp…');
for (let i = 0; i < 4; i++) step(1 / 60);
render(); await gpu();
progress(1); $('go').textContent = save.best[0] ? 'Open the dossier' : 'Take the first job'; $('go').disabled = false; titleEl.classList.add('ready');
// behind the title: a slow look along the cutaway
setXray(true); view.focus = new THREE.Vector3((LEVELS[level].cellar.x + LEVELS[level].vault.x) / 2, -3, -1);
if (qs.has('skip')) { show('title', false); await startJob(level); }
if (qs.has('clean')) document.body.classList.add('clean');

let last = performance.now(), manual = false;
renderer.setAnimationLoop((now) => {
  if (manual) return;
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  step(dt); render(true);
});

// ------------------------------------------------------------------ hooks for testing and for the picture
window.__shot = async () => {
  render();
  const c = document.createElement('canvas'); c.width = 960; c.height = 540;
  const g = c.getContext('2d'), sw = canvas.width, sh = canvas.height, k = Math.max(960 / sw, 540 / sh);
  g.drawImage(canvas, (sw - 960 / k) / 2, (sh - 540 / k) / 2, 960 / k, 540 / k, 0, 0, 960, 540);
  return new Promise((res) => c.toBlob(res, 'image/jpeg', 0.9));
};
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
// a yield to the event loop that background-tab timer throttling does not stretch
const yieldChan = new MessageChannel(); const yieldQ = [];
yieldChan.port1.onmessage = () => { const r = yieldQ.shift(); if (r) r(); };
const yieldTask = () => new Promise((r) => { yieldQ.push(r); yieldChan.port2.postMessage(0); });
window.__dbg = {
  THREE, renderer, scene, camera, world, mesher, lighting, post, fx, sound, game, U, view, keys, input, auto, LEVELS, save,
  async run(seconds = 1, renderEvery = 1) {
    manual = true;
    const n = Math.round(seconds * 60);
    for (let i = 0; i < n; i++) { step(1 / 60); if (i % renderEvery === 0 || i === n - 1) render(); if (i % 4 === 3) { await gpu(); await yieldTask(); } }
    await gpu(); manual = false; last = performance.now();
  },
  async bench(n = 60) { manual = true; await gpu(); const t = performance.now(); for (let i = 0; i < n; i++) { step(1 / 60); render(); } await gpu(); manual = false; last = performance.now(); return +((performance.now() - t) / n).toFixed(2); },
  async renderMs(n = 30) { manual = true; await gpu(); const t = performance.now(); for (let i = 0; i < n; i++) render(); await gpu(); manual = false; return +((performance.now() - t) / n).toFixed(2); },
  info() {
    return { phase, paused, level, pos: game.pos.toArray().map((v) => +v.toFixed(2)), yaw: +game.yaw.toFixed(2), pitch: +game.pitch.toFixed(2), grounded: game.grounded, tool: game.tool,
      mesher: { dirty: mesher.nDirty, jobs: mesher.jobsRun, verts: mesher.vertsUsed, pool: mesher.L.alloc.used, overflow: mesher.overflow }, connected: world.connected, strain: game.strain ? game.strain.size : 0,
      water: +game.water.level.toFixed(2), xray: view.xray, pr: renderer.getPixelRatio(), size: [canvas.width, canvas.height] };
  },
  state() {
    return { level, phase: phase === 'play' && paused ? 'play' : phase, paused, score: game.result ? game.result.score : 0, banked: game.banked, quota: game.L ? game.L.quota : 0, clock: game.L ? fmtClock(game.clock) : '',
      carried: game.carried.length, lootTaken: game.lootTaken, vaultOpen: world.vaultOpen, water: game.water.level > -50 ? +(game.water.level - world.lowestOpen()).toFixed(2) : 0, breath: +game.breath.toFixed(2),
      noise: +game.noise.toFixed(2), threshold: +game.threshold.toFixed(2), susp: game.guards.map((g) => +g.susp.toFixed(2)), props: game.kit.props, propsSet: game.props.length, pumps: game.pumps.length,
      collapses: game.stats.collapses, dug: +game.stats.dug.toFixed(1), failure: game.failure ? game.failure.reason : null, text: game.failure ? game.failure.text : null, wallet: save.wallet, unlocked: save.unlocked, auto: auto.state };
  },
  async level(n) { await startJob(n); dbgInput = null; return this.state(); },
  plan: openPlan,
  input(o) { dbgInput = o ? { x: 0, z: 0, run: false, jump: false, use: false, alt: false, ...o } : null; },
  look(yaw, pitch) { if (yaw !== undefined) game.yaw = yaw; if (pitch !== undefined) game.pitch = pitch; },
  lookAt(x, y, z) { game.eyePos(); const dx = x - game.eye.x, dy = y - game.eye.y, dz = z - game.eye.z; game.yaw = Math.atan2(-dx, -dz); game.pitch = Math.atan2(dy, Math.hypot(dx, dz)); },
  teleport(x, y, z) { game.pos.set(x, y, z); game.vel.set(0, 0, 0); },
  dig(a, b, r = 1, tool = 'drill') { const res = world.dig({ a: V3(...a), b: V3(...(b || a)), r, tool }); for (const i of res.opened) game._openCoarse(i); return +res.moved.toFixed(2); },
  xray(on = true, cutOff = 0, orbit = 0, tilt = 0.16, dist = 30) { setXray(on); view.cutOff = cutOff; view.orbit = orbit; view.tilt = tilt; view.dist = dist; },
  tool: (t) => game.setTool(t), interact: () => game.interact(), prop: () => game.placeProp(), pump: () => game.placePump(),
  pause: setPaused, setPhase(p) { phase = p; },
  ui(on) { document.body.classList.toggle('clean', !on); },
  autoplay(opts) { auto.start(opts); return auto.state; },
  resetSave() { save = fresh(); persist(); this.save = save; },
  money(n) { save.wallet = n; persist(); },
  kit(k) { Object.assign(save.kit, k); persist(); },
  hideOverlays() { ['title', 'plan', 'end', 'pause'].forEach((id) => show(id, false)); },
};
void SHOP; void CART_CAP; void NZ;
