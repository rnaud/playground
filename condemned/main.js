// Condemned: the game. A contract is a building, a drop zone and the neighbours. In the plan you study the
// structure (blueprint or real), fix a limited number of charges to its members and set when each fires on a
// timeline; then the plunger. The physics thread brings it down; every step is taped, so the attempt can be
// watched again slowed down and from anywhere. The score: how much of it landed in the zone, what it hit,
// how much dust it raised and how many charges were left in the box.

import { createView } from './render.js';
import { buildLevel, LEVELS } from './levels.js';
import { KIND, KIND_NAME } from './structure.js';
import { Replay } from './replay.js';
import { Fx } from './fx.js';
import { Sound } from './audio.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const canvas = $('c'), titleEl = $('title');
const MAX_T = 4, MAX_STEPS = 60 * 20, BLAST_R = 1.5;
const fmtMoney = (v) => '£' + Math.round(v).toLocaleString('en-GB');

// known plans per contract, used by the hooks to script a winning and a losing attempt
const SOLVE = [
  [{ x: 2, y: 1.5, z: 0 }],
  [{ x: 3.2, y: 1, z: 3.2 }, { x: -3.2, y: 1, z: 3.2 }],
  [{ x: -7.5, y: 0.8, z: 0, d: 0.5 }, { x: -2.5, y: 0.8, z: -5.5 }, { x: -2.5, y: 0.8, z: 0 }, { x: -2.5, y: 0.8, z: 5.5 }, { x: 2.5, y: 0.8, z: -5.5 }, { x: 2.5, y: 0.8, z: 0 }, { x: 2.5, y: 0.8, z: 5.5 }, { x: 7.5, y: 0.8, z: 0, d: 0.5 }],
  [{ x: -9.6, y: 0.7, z: 3.2 }, { x: -8.4, y: 0.7, z: 3.1 }, { x: -0.6, y: 0.7, z: 3.2 }, { x: 0.6, y: 0.7, z: 3.1, d: 0.5 }, { x: 8.4, y: 0.7, z: 3.2, d: 1 }, { x: 9.6, y: 0.7, z: 3.1, d: 1 }],
  [-17.5, -10.5, -3.5, 3.5, 10.5, 17.5].map((x) => ({ x, y: 1, z: 0 })).concat([{ x: -10.5, y: 1, z: -7.5 }, { x: -10.5, y: 1, z: 7.5 }, { x: 3.5, y: 1, z: -7.5 }, { x: 3.5, y: 1, z: 7.5 }]),
  [{ x: -6, y: -5, z: -2.4 }, { x: -6, y: -5, z: 2.4 }, { x: 6, y: -5, z: -2.4 }, { x: 6, y: -5, z: 2.4 }],
  [{ x: 6, y: 1, z: -6 }, { x: 6, y: 1, z: 0 }, { x: 6, y: 1, z: 6 }, { x: 0, y: 1, z: -6, d: 0.6 }, { x: 0, y: 1, z: 0, d: 0.6 }, { x: 0, y: 1, z: 6, d: 0.6 }],
  [{ x: 0, y: 1, z: 0 }].concat([[-5, -5], [-5, 0], [-5, 5], [0, -5], [0, 5], [5, -5], [5, 0], [5, 5]].map(([x, z]) => ({ x, y: 1, z, d: 0.4 }))),
];
const BOTCH = [
  [{ x: -2, y: 1.5, z: 0 }],
  [{ x: 3.2, y: 1, z: 3.2 }],
  [{ x: -7.5, y: 0.8, z: 0 }, { x: -7.5, y: 0.8, z: 5.5 }],
  [{ x: -9.6, y: 0.7, z: 3.2 }, { x: -8.4, y: 0.7, z: 3.1 }],
  [{ x: -17.5, y: 1, z: 0 }],
  [{ x: 0, y: 0.35, z: 0 }],
  [{ x: 6, y: 1, z: -6 }, { x: 6, y: 1, z: 0 }, { x: 6, y: 1, z: 6 }],
  [{ x: -5, y: 1, z: -5 }, { x: -5, y: 1, z: 0 }, { x: -5, y: 1, z: 5 }],
];

function fail(msg) {
  titleEl.classList.add('failed'); titleEl.classList.remove('gone'); titleEl.style.display = '';
  $('status').textContent = msg;
}

async function boot() {
  if (!navigator.gpu) { fail('This needs WebGPU, which this browser does not offer. Try a recent Chrome, Edge or Safari.'); return; }
  let view;
  try { view = await createView(canvas); } catch (e) { console.error(e); fail('WebGPU could not start here (' + (e && e.message || e) + '). Try a recent Chrome, Edge or Safari.'); return; }
  const { THREE, renderer, camera, U } = view;
  const device = renderer.backend.device;
  const fx = new Fx(view), sound = new Sound();

  // ---- persistence --------------------------------------------------------------------------------------------
  const SAVE_KEY = 'condemned.v1';
  let save = { best: {}, unlocked: 1 };
  try { save = Object.assign(save, JSON.parse(localStorage.getItem(SAVE_KEY) || '{}')); } catch (e) { /* fresh */ }
  const persist = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* private mode */ } };

  // ---- the physics worker -------------------------------------------------------------------------------------
  const worker = new Worker(new URL('./physics-worker.js', import.meta.url), { type: 'module' });
  const waiters = new Map(); let msgId = 1, pending = 0, workerReady, workerFailed;
  const whenReady = new Promise((res, rej) => { workerReady = res; workerFailed = rej; setTimeout(() => rej(new Error('the physics engine did not load')), 30000); });
  worker.onmessage = (e) => {
    const m = e.data;
    if (m.type === 'frame') { if (m.last) pending = Math.max(0, pending - 1); if (m.gen === gen) applyFrame(m); if (m.last) { const w = waiters.get(m.id); if (w) { waiters.delete(m.id); w(m); } } }
    else if (m.type === 'loaded') { const w = waiters.get(m.id); if (w) { waiters.delete(m.id); w(m); } }
    else if (m.type === 'ready') workerReady(m.version);
    else if (m.type === 'error') { console.error('physics:', m.message); workerFailed(new Error(m.message)); }
  };
  worker.onerror = (e) => { console.error('physics worker:', e.message || e); workerFailed(new Error(e.message || 'worker failed')); };
  const post = (m) => worker.postMessage(m);
  const ask = (m) => new Promise((res) => { const id = msgId++; waiters.set(id, res); post({ ...m, id }); });
  let gen = 0;                                                     // frames from an older attempt are ignored

  // ---- state --------------------------------------------------------------------------------------------------
  let levelN = 0, L = null, S = null, LV = null, N = 0;
  let phase = 'intro', paused = false, replaying = false;
  let charges = [], selected = -1, hoverPiece = -1, hoverHit = null;
  let base = null, cur = null;
  let liveStep = 0, fired = 0, liveSpeed = 1, ffwd = false, hitstop = 0, done = false, result = null, firstPlan = true, attempts = 0;
  let damageLive = [], damageFlash = [];
  let shake = 0, bpTarget = 1, bpVal = 1, resultK = 0;
  const replay = new Replay(4096);
  const rp = { t: 0, dir: 0, speed: 0.25, lerped: [] };
  let countdownT = -1;
  let manual = false;
  const tutorialSeen = new Set();

  // ---- camera -------------------------------------------------------------------------------------------------
  const orbit = { target: new THREE.Vector3(), dist: 50, az: 0.5, el: 0.3, goal: { target: new THREE.Vector3(), dist: 50, az: 0.5, el: 0.3 } };
  function setCamGoal(c, snap) {
    const g = orbit.goal; g.target.set(...c.target); g.dist = c.dist; g.az = c.az; g.el = c.el;
    if (snap) { orbit.target.copy(g.target); orbit.dist = g.dist; orbit.az = g.az; orbit.el = g.el; }
  }
  function updateCamera(dt) {
    const g = orbit.goal, k = 1 - Math.exp(-dt * 7);
    orbit.target.lerp(g.target, k); orbit.dist += (g.dist - orbit.dist) * k; orbit.az += (g.az - orbit.az) * k; orbit.el += (g.el - orbit.el) * k;
    const ce = Math.cos(orbit.el);
    camera.position.set(orbit.target.x + orbit.dist * ce * Math.sin(orbit.az), orbit.target.y + orbit.dist * Math.sin(orbit.el), orbit.target.z + orbit.dist * ce * Math.cos(orbit.az));
    camera.lookAt(orbit.target);
    if (shake > 0.001) {
      const t = performance.now() * 0.001, s = shake * shake * 0.9;
      camera.position.x += (Math.sin(t * 71) + Math.sin(t * 37.3)) * s * 0.5; camera.position.y += (Math.sin(t * 53.1) + Math.sin(t * 91.7)) * s * 0.4; camera.position.z += Math.sin(t * 61.9) * s * 0.5;
      camera.rotateZ(Math.sin(t * 43) * s * 0.01);
      shake *= Math.exp(-dt * 3.2);
    }
    view.aimLight(new THREE.Vector3(orbit.target.x, 0, orbit.target.z), Math.max(45, orbit.dist * 0.9));
  }

  // ---- poses --------------------------------------------------------------------------------------------------
  const P = () => view.P, Q = () => view.Q;
  function show(i) {
    const c = i * 7, p = view.P, q = view.Q;
    p[i * 4] = cur[c]; p[i * 4 + 1] = cur[c + 1]; p[i * 4 + 2] = cur[c + 2]; p[i * 4 + 3] = 1;
    q[i * 4] = cur[c + 3]; q[i * 4 + 1] = cur[c + 4]; q[i * 4 + 2] = cur[c + 5]; q[i * 4 + 3] = cur[c + 6];
  }
  function showAll() { for (let i = 0; i < N; i++) show(i); view.dirty(0, N); }
  const touch = (i) => { show(i); view.dirty(i, i + 1); };

  // ---- loading a contract -------------------------------------------------------------------------------------
  async function loadLevel(n) {
    gen++; await flushWorker();
    levelN = Math.max(0, Math.min(LEVELS.length - 1, n));
    const b = buildLevel(levelN); L = b.L; S = b.s; LV = b.level; N = S.pieces.length;
    view.setLevel(S, LV);
    base = new Float32Array(N * 7); for (let i = 0; i < N; i++) { const c = S.pieces[i].c; base[i * 7] = c[0]; base[i * 7 + 1] = c[1]; base[i * 7 + 2] = c[2]; base[i * 7 + 6] = 1; }
    cur = base.slice();
    showAll();
    await ask({ type: 'load', data: S.physicsData(), props: LV.props, terrain: LV.terrain });
    fx.floorAt = LV.terrain && LV.terrain.ground === false ? (x) => (Math.abs(x) < 14 ? -3.2 : 0) : null;
    charges = []; selected = -1; attempts = 0; firstPlan = true; result = null; done = false; replaying = false; paused = false;
    damageLive = LV.props.map(() => 0); damageFlash = LV.props.map(() => 0);
    for (const p of LV.props) view.setDamage(p.id, 0, 0);
    replay.clear(); fx.clear(); U.result.value = 0; resultK = 0;
    setCamGoal(L.cam, true);
    bpTarget = 0; bpVal = 0;
    syncCharges();
    $('jobNo').textContent = String(levelN + 1).padStart(2, '0'); $('jobName').textContent = L.name; $('jobClient').textContent = 'for ' + L.client;
    goals();
    setPhase('intro');
    showBrief();
  }

  function goals() {
    const z = L.minContain, items = [
      ['Debris in the zone', '≥ ' + Math.round(z * 100) + '%'],
      ...(L.maxStanding < 50 ? [['Left standing', '≤ ' + L.maxStanding + ' m']] : []),
      ['Neighbour damage', '≤ ' + fmtMoney(L.maxDamage * 50)],
      ['Charges', L.budget + ' max'],
    ];
    $('goals').innerHTML = items.map(([a, b]) => `<li><span>${a}</span><span>${b}</span></li>`).join('');
  }

  function showBrief() {
    $('bKick').textContent = 'Contract ' + String(levelN + 1).padStart(2, '0') + ' of ' + LEVELS.length;
    $('bName').textContent = L.name; $('bClient').textContent = 'Client: ' + L.client;
    $('bBlurb').textContent = L.blurb;
    $('bList').innerHTML = L.brief.map((s) => `<li>${s}</li>`).join('');
    $('bTerms').innerHTML = [['Charges', L.budget], ['In the zone', '≥ ' + Math.round(L.minContain * 100) + '%'], ['Standing', L.maxStanding < 50 ? '≤ ' + L.maxStanding + ' m' : 'n/a'], ['Damage limit', fmtMoney(L.maxDamage * 50)]]
      .map(([l, v]) => `<div><div class="l">${l}</div><div class="v">${v}</div></div>`).join('');
    const best = save.best[L.key];
    $('bStars').innerHTML = [0, 1, 2].map((k) => `<span class="${best && best.stars > k ? 'on' : ''}">&#9733;</span>`).join('');
    $('brief').style.display = 'grid';
  }
  function hideSheets() { for (const id of ['brief', 'levels', 'pause']) $(id).style.display = 'none'; }

  function showLevels() {
    $('lvgrid').innerHTML = '';
    LEVELS.forEach((l, i) => {
      const b = document.createElement('button'), best = save.best[l.key];
      b.disabled = i >= save.unlocked && !params.has('all');
      b.innerHTML = `<span class="n">${String(i + 1).padStart(2, '0')}</span><span class="t">${l.name}</span><span class="s">${[0, 1, 2].map((k) => `<span class="${best && best.stars > k ? 'on' : ''}">&#9733;</span>`).join('')}</span>${best ? `<span class="sc">${best.score}</span>` : ''}`;
      b.onclick = () => { hideSheets(); sound.ui('clack', 0.4); loadLevel(i); };
      $('lvgrid').appendChild(b);
    });
    $('levels').style.display = 'grid';
  }

  // ---- phases -------------------------------------------------------------------------------------------------
  function setPhase(p) {
    phase = p;
    document.body.classList.toggle('plan', p === 'plan');
    document.body.classList.toggle('play', p === 'play');
    $('result').style.display = (p === 'won' || p === 'lost') && !replaying ? 'block' : 'none';
    $('rbar').style.display = replaying ? 'flex' : 'none';
    if (p !== 'plan') { $('tip').style.display = 'none'; U.hoverMember.value = -1; }
    canvas.classList.toggle('pick', p === 'plan');
    hint();
  }
  function enterPlan() {
    hideSheets();
    if (phase === 'won' || phase === 'lost' || phase === 'play') resetAttempt();
    bpTarget = 1;
    setPhase('plan');
    if (firstPlan) { firstPlan = false; advise('plan0'); }
    else if (attempts > 0) advise('plan');
    syncCharges();
  }
  function resetAttempt() {
    gen++; replaying = false; done = false; result = null; liveStep = 0; fired = 0; ffwd = false; countdownT = -1; $('count').style.display = 'none';
    cur = base.slice(); showAll();
    fx.clear(); sound.quiet(); U.result.value = 0; resultK = 0;
    view.F.fill(0); markCharged(); view.flagsDirty();
    damageLive = LV.props.map(() => 0); damageFlash = LV.props.map(() => 0);
    for (const p of LV.props) view.setDamage(p.id, 0, 0);
    view.blastLight.intensity = 0; U.flash.value = 0;
  }

  // ---- advice and hints -----------------------------------------------------------------------------------------
  function advise(when) {
    const t = (L.tips || []).find((x) => x.when === when);
    if (!t) { $('advice').style.display = 'none'; return; }
    if (when !== 'plan0' && tutorialSeen.has(L.key + when)) return;
    tutorialSeen.add(L.key + when);
    $('adviceText').innerHTML = t.text; $('advice').style.display = 'block';
  }
  $('adviceX').onclick = () => { $('advice').style.display = 'none'; };
  function hint() {
    const K = (s) => `<kbd>${s}</kbd>`;
    let h = '';
    if (phase === 'plan') h = `click a member to fix a charge &middot; drag the diamonds to time them &middot; right-click / ${K('Del')} removes &middot; drag to orbit, right-drag to pan, wheel to zoom &middot; ${K('Tab')} blueprint / real &middot; ${K('Space')} fire`;
    else if (phase === 'play') h = `hold ${K('F')} to speed up &middot; ${K('P')} pause &middot; drag to look around`;
    else if (replaying) h = `${K('Space')} play / pause &middot; ${K(',')} ${K('.')} slower / faster &middot; ${K('J')} ${K('L')} step &middot; drag to orbit &middot; ${K('Tab')} blueprint &middot; ${K('V')} back to results`;
    else if (phase === 'won' || phase === 'lost') h = `${K('V')} watch it again, slowed down &middot; ${K('R')} back to the plan &middot; ${phase === 'won' ? K('N') + ' next contract &middot; ' : ''}drag to look around`;
    else h = `${K('Enter')} start`;
    $('hint').innerHTML = h + ` &middot; ${K('M')} sound`;
  }

  // ---- picking ------------------------------------------------------------------------------------------------
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function pick(cx, cy) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const o = ray.ray.origin, d = ray.ray.direction, inv = [1 / d.x, 1 / d.y, 1 / d.z];
    const skipWalls = bpVal > 0.5;
    let best = -1, bt = 1e9, bn = null;
    for (let i = 0; i < N; i++) {
      const p = S.pieces[i];
      if (skipWalls && (p.kind === KIND.WALL || p.kind === KIND.GLAZING)) continue;
      // slab test on the box, then the triangles
      let t0 = 0, t1 = bt;
      for (let a = 0; a < 3; a++) {
        let ta = (p.lo[a] - 0.02 - o.getComponent(a)) * inv[a], tb = (p.hi[a] + 0.02 - o.getComponent(a)) * inv[a];
        if (ta > tb) { const s = ta; ta = tb; tb = s; }
        t0 = Math.max(t0, ta); t1 = Math.min(t1, tb); if (t0 > t1) break;
      }
      if (t0 > t1) continue;
      if (!p.wpos) { p.wpos = new Float32Array(p.pos.length); for (let k = 0; k < p.pos.length; k++) p.wpos[k] = p.pos[k] + p.c[k % 3]; }
      const v = p.wpos;
      for (let k = 0; k < v.length; k += 9) {
        const t = triHit(o, d, v, k);
        if (t > 0 && t < bt) { bt = t; best = i; bn = triNormal(v, k); }
      }
    }
    if (best < 0) return null;
    return { piece: best, point: [o.x + d.x * bt, o.y + d.y * bt, o.z + d.z * bt], normal: bn };
  }
  function triHit(o, d, v, k) {
    const e1x = v[k + 3] - v[k], e1y = v[k + 4] - v[k + 1], e1z = v[k + 5] - v[k + 2], e2x = v[k + 6] - v[k], e2y = v[k + 7] - v[k + 1], e2z = v[k + 8] - v[k + 2];
    const px = d.y * e2z - d.z * e2y, py = d.z * e2x - d.x * e2z, pz = d.x * e2y - d.y * e2x, det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-9) return -1;
    const f = 1 / det, sx = o.x - v[k], sy = o.y - v[k + 1], sz = o.z - v[k + 2], u = f * (sx * px + sy * py + sz * pz);
    if (u < 0 || u > 1) return -1;
    const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, w = f * (d.x * qx + d.y * qy + d.z * qz);
    if (w < 0 || u + w > 1) return -1;
    return f * (e2x * qx + e2y * qy + e2z * qz);
  }
  function triNormal(v, k) {
    const ax = v[k + 3] - v[k], ay = v[k + 4] - v[k + 1], az = v[k + 5] - v[k + 2], bx = v[k + 6] - v[k], by = v[k + 7] - v[k + 1], bz = v[k + 8] - v[k + 2];
    const n = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx], l = Math.hypot(...n) || 1; return n.map((x) => x / l);
  }
  function describe(i) {
    const p = S.pieces[i], m = S.members[p.member], st = L.storey ? Math.max(0, Math.floor((p.c[1] + 0.3) / L.storey)) : -1;
    const fl = st < 0 || L.storey === undefined ? '' : st === 0 ? ', ground floor' : `, floor ${st}`;
    return { name: m.name + fl, load: S.loadNorm[i] };
  }

  // ---- charges ------------------------------------------------------------------------------------------------
  function addCharge(piece, point, normal) {
    const at = charges.findIndex((c) => c.piece === piece);
    if (at >= 0) { selected = at; sound.ui('tick', 0.4); syncCharges(); return at; }
    if (charges.length >= L.budget) { flashRed(); toastAdvice(`That's the lot: this contract allows <b>${L.budget}</b> charge${L.budget > 1 ? 's' : ''}. Remove one (right-click it) to move it.`); return -1; }
    const p = S.pieces[piece];
    let nx = normal ? normal[0] : 0, nz = normal ? normal[2] : 0;
    if (!normal || Math.abs(normal[1]) > 0.7) { nx = (point ? point[0] : p.c[0]) - p.c[0]; nz = (point ? point[2] : p.c[2]) - p.c[2]; if (Math.hypot(nx, nz) < 1e-3) { nx = camera.position.x - p.c[0]; nz = camera.position.z - p.c[2]; } }
    const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
    const pt = point || [p.c[0] + nx * p.size, p.c[1], p.c[2] + nz * p.size];
    charges.push({ piece, delay: 0, x: pt[0] + nx * 0.12, y: Math.max(pt[1], p.lo[1] + 0.3), z: pt[2] + nz * 0.12, nx, nz, name: describe(piece).name });
    selected = charges.length - 1;
    sound.ui('clack', 0.6);
    syncCharges();
    if (levelN === 0 && charges.length === 1) advise('plan1');
    return selected;
  }
  function removeCharge(k) {
    if (k < 0 || k >= charges.length) return;
    charges.splice(k, 1); selected = Math.min(selected, charges.length - 1);
    sound.ui('tick', 0.5, 0.6); syncCharges();
  }
  function markCharged() {
    const F = view.F; for (let i = 0; i < N; i++) F[i * 4 + 2] = 0;
    for (const c of charges) {
      const q = S.pieces[c.piece].c;
      for (let i = 0; i < N; i++) { const p = S.pieces[i].c; if (i === c.piece || Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < BLAST_R) F[i * 4 + 2] = 1; }
    }
    view.flagsDirty();
  }
  function syncCharges() {
    if (!S) return;
    const det = (LV && LV.det) || null;
    const hide = phase === 'play' || phase === 'won' || phase === 'lost';
    view.setCharges(charges.map((c, k) => ({ x: c.x, y: c.y, z: c.z, nx: c.nx, nz: c.nz, sel: k === selected && phase === 'plan', r: BLAST_R, ry: c.y, gy: groundAt(c.x), hidden: hide && (c.fired || phase !== 'play') })), siteDet());
    U.selMember.value = selected >= 0 && charges[selected] ? S.pieces[charges[selected].piece].member : -1;
    markCharged();
    // hud
    $('nCharges').textContent = `${charges.length} / ${L.budget}`;
    $('packs').innerHTML = Array.from({ length: L.budget }, (_, k) => `<i class="${k < charges.length ? 'used' : ''}"></i>`).join('');
    $('fire').disabled = charges.length === 0;
    // timeline
    $('empty').style.display = charges.length ? 'none' : 'block';
    const rows = $('rows'); rows.innerHTML = '';
    charges.forEach((c, k) => {
      const r = document.createElement('div'); r.className = 'crow' + (k === selected ? ' sel' : '');
      r.innerHTML = `<div class="nm">${k + 1}. ${c.name}</div><div class="tr"><div class="mk" style="left:${c.delay / MAX_T * 100}%"><b>${c.delay.toFixed(1)}s</b></div></div><div class="del" title="remove">&times;</div>`;
      r.querySelector('.nm').onclick = () => { selected = k; syncCharges(); focusCharge(k); };
      r.querySelector('.del').onclick = (e) => { e.stopPropagation(); removeCharge(k); };
      const tr = r.querySelector('.tr');
      tr.onpointerdown = (e) => {
        e.preventDefault(); selected = k; tr.setPointerCapture(e.pointerId);
        const set = (ev) => { const b = tr.getBoundingClientRect(); const t = Math.round(Math.max(0, Math.min(1, (ev.clientX - b.left) / b.width)) * MAX_T * 10) / 10; if (t !== c.delay) { c.delay = t; sound.ui('tick', 0.25, 1 + t * 0.2); } const mk = tr.querySelector('.mk'); mk.style.left = (t / MAX_T * 100) + '%'; mk.querySelector('b').textContent = t.toFixed(1) + 's'; };
        set(e);
        tr.onpointermove = set;
        tr.onpointerup = () => { tr.onpointermove = null; tr.onpointerup = null; syncCharges(); };
        for (const x of rows.children) x.classList.remove('sel'); r.classList.add('sel');
        U.selMember.value = S.pieces[c.piece].member;
      };
      rows.appendChild(r);
    });
  }
  function siteDet() { return (LV && LV.parts && LV.det) || detPos; }
  let detPos = [0, 0, 0];
  function groundAt(x) { return LV && LV.terrain && LV.terrain.ground === false && Math.abs(x) < 14 ? -7 : 0; }
  function focusCharge(k) { const c = charges[k]; if (!c) return; orbit.goal.target.set(c.x, Math.max(1, c.y), c.z); orbit.goal.dist = Math.min(orbit.goal.dist, 30); }
  function toastAdvice(html) { $('adviceText').innerHTML = html; $('advice').style.display = 'block'; }
  function flashRed() { const f = $('flashRed'); f.classList.add('on'); setTimeout(() => f.classList.remove('on'), 60); }
  $('tlScale').innerHTML = Array.from({ length: MAX_T * 2 + 1 }, (_, k) => `<span style="left:${k / (MAX_T * 2) * 100}%">${(k / 2).toFixed(1)}</span>`).join('');

  // ---- firing -------------------------------------------------------------------------------------------------
  function fire(instant) {
    if (phase !== 'plan' || !charges.length) return false;
    sound.start();
    $('advice').style.display = 'none';
    attempts++;
    resetAttempt();
    for (const c of charges) c.fired = false;
    gen++;
    post({ type: 'reset', id: 0 });
    post({ type: 'arm', charges: charges.map((c, k) => ({ piece: c.piece, delay: c.delay, power: 1, idx: k })), maxSteps: MAX_STEPS });
    replay.begin(base.slice());
    bpTarget = 0;
    setPhase('play');
    syncCharges();
    if (instant) { countdownT = -1; sound.ui('plunger', 0.8); }
    else { countdownT = 0; $('count').style.display = 'grid'; }
    return true;
  }
  function blastJuice(x, y, z, idx) {
    const d = camera.position.distanceTo(new THREE.Vector3(x, y, z));
    shake = Math.min(1.6, shake + 0.9 * 40 / (25 + d));
    hitstop = Math.max(hitstop, 0.07);
    liveSpeed = 0.35;
    view.blastLight.position.set(x, y + 1, z); view.blastLight.intensity = 9000;
    U.flash.value = Math.min(0.5, U.flash.value + 0.22);
    if (charges[idx]) { charges[idx].fired = true; syncCharges(); }
  }

  function applyFrame(m) {
    const n = m.n, idx = m.idx, xf = m.xf, p = view.P, q = view.Q;
    let lo = N, hi = 0;
    for (let k = 0; k < n; k++) {
      const i = idx[k], o = k * 7, c = i * 7;
      for (let j = 0; j < 7; j++) cur[c + j] = xf[o + j];
      p[i * 4] = xf[o]; p[i * 4 + 1] = xf[o + 1]; p[i * 4 + 2] = xf[o + 2]; p[i * 4 + 3] = 1;
      q[i * 4] = xf[o + 3]; q[i * 4 + 1] = xf[o + 4]; q[i * 4 + 2] = xf[o + 5]; q[i * 4 + 3] = xf[o + 6];
      if (i < lo) lo = i; if (i >= hi) hi = i + 1;
    }
    if (hi > lo) view.dirty(lo, hi);
    const f = replay.record(n, idx, xf);
    if (f) { f.ev = m.ev.slice(0, m.ne * 8); f.ne = m.ne; f.moving = m.stats.moving; }
    liveStep = m.step;
    handleEvents(m.ev, m.ne, 1, true);
    stats = m.stats; physMs = physMs * 0.9 + m.stats.ms * 0.1; peakMs = Math.max(peakMs, m.stats.ms);
    if (m.done && !done) { done = true; finishAttempt(m.summary); }
  }
  let stats = {}, physMs = 0, peakMs = 0;

  function handleEvents(ev, ne, speed, live) {
    fx.events(ev, ne);
    sound.events(ev, ne, speed, listen);
    for (let k = 0; k < ne; k++) {
      const o = k * 8, type = ev[o + 4] | 0;
      if (type === 2) { if (live) { fired++; blastJuice(ev[o], ev[o + 1], ev[o + 2], ev[o + 5] | 0); } else { shake = Math.min(1.2, shake + 0.5); view.blastLight.position.set(ev[o], ev[o + 1] + 1, ev[o + 2]); view.blastLight.intensity = 9000; } }
      else if (type === 3) {
        const pr = ev[o + 5] | 0, J = ev[o + 3];
        if (live) damageLive[pr] = (damageLive[pr] || 0) + J;
        damageFlash[pr] = 1;
        if (live && J > 8) floater(ev[o], ev[o + 1], ev[o + 2], '-' + fmtMoney(J * 50));
        if (live) flashRed();
      }
    }
  }
  const _v = new THREE.Vector3();
  function listen(x, y, z) {
    _v.set(x, y, z).sub(camera.position); const d = _v.length(); _v.divideScalar(d || 1);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
    return { gain: 1 / (1 + d / 45), pan: _v.dot(right) * 0.8, delay: Math.min(0.35, d / 343) };
  }
  function floater(x, y, z, text) {
    const v = new THREE.Vector3(x, y, z).project(camera); if (v.z > 1) return;
    const r = canvas.getBoundingClientRect(), el = document.createElement('div'); el.className = 'float'; el.textContent = text;
    el.style.left = (r.left + (v.x * 0.5 + 0.5) * r.width) + 'px'; el.style.top = (r.top + (-v.y * 0.5 + 0.5) * r.height) + 'px';
    document.body.appendChild(el);
    requestAnimationFrame(() => { el.style.transform = 'translate(-50%, -160%)'; el.style.opacity = '0'; });
    setTimeout(() => el.remove(), 1700);
  }

  // ---- results ------------------------------------------------------------------------------------------------
  function score(summary) {
    const z = LV.zone; let inZ = 0, tot = 0, maxH = 0, outside = 0;
    const F = view.F;
    for (let i = 0; i < N; i++) {
      const y = cur[i * 7 + 1]; F[i * 4] = 0;
      if (y < -50) continue;
      const p = S.pieces[i], x = cur[i * 7], zz = cur[i * 7 + 2], m = p.mass; tot += m;
      const inside = z.rects.some((r) => Math.abs(x - r.c[0]) <= r.h[0] && Math.abs(zz - r.c[1]) <= r.h[1]) && (z.maxY === undefined || y < z.maxY);
      if (inside) inZ += m; else { F[i * 4] = 1; outside += m; }
      maxH = Math.max(maxH, y + p.size * 0.6);
    }
    view.flagsDirty();
    const contain = tot > 0 ? inZ / tot : 1;
    const dmg = (summary && summary.damage ? summary.damage : damageLive).reduce((a, b) => a + (b || 0), 0);
    const dmgBy = LV.props.map((p, k) => ({ name: p.name, v: (summary && summary.damage ? summary.damage[k] : damageLive[k]) || 0 })).filter((x) => x.v > 2).sort((a, b) => b.v - a.v);
    const dust = summary ? summary.dust : 0, dustIdx = dust / L.dustRef;
    const left = L.budget - charges.length;
    const fails = [];
    if (contain < L.minContain) fails.push(`only ${Math.round(contain * 100)}% landed in the zone (needed ${Math.round(L.minContain * 100)}%)`);
    if (maxH > L.maxStanding) fails.push(`${maxH.toFixed(1)} m of it is still standing (limit ${L.maxStanding} m)`);
    if (dmg > L.maxDamage) fails.push(`it did ${fmtMoney(dmg * 50)} of damage to ${dmgBy[0] ? 'the ' + dmgBy[0].name : 'the neighbours'} (limit ${fmtMoney(L.maxDamage * 50)})`);
    const pass = !fails.length;
    const pts = {
      base: pass ? 300 : 0,
      contain: Math.round(600 * contain),
      damage: -Math.round(400 * Math.min(1, dmg / L.maxDamage)),
      dust: Math.round(150 * Math.max(0, Math.min(1, 1.6 - dustIdx))),
      left: 60 * left,
    };
    const total = pass ? Math.max(0, pts.base + pts.contain + pts.damage + pts.dust + pts.left) : 0;
    const stars = !pass ? 0 : total >= L.stars[2] ? 3 : total >= L.stars[1] ? 2 : 1;
    return { pass, fails, contain, maxH, dmg, dmgBy, dust, dustIdx, left, pts, total, stars, outsideMass: outside };
  }

  function finishAttempt(summary) {
    result = score(summary);
    const r = result;
    let newBest = false;
    if (r.pass) {
      const b = save.best[L.key];
      if (!b || r.total > b.score) { save.best[L.key] = { score: r.total, stars: r.stars }; newBest = true; }
      save.unlocked = Math.max(save.unlocked, levelN + 2);
      persist();
    }
    r.newBest = newBest;
    const show = () => {
      if (!result || result !== r) return;
      setPhase(r.pass ? 'won' : 'lost');
      sound.ui(r.pass ? 'win' : 'lose', 0.6);
      showResult();
    };
    if (manual) show(); else setTimeout(show, 900);
  }

  function showResult() {
    const r = result; if (!r) return;
    $('rStamp').textContent = r.pass ? 'Contract complete' : 'Contract failed';
    $('rStamp').className = 'stamp ' + (r.pass ? 'ok' : 'bad');
    $('rWhy').innerHTML = r.pass ? (r.stars === 3 ? 'Textbook. The client wants you back.' : r.stars === 2 ? 'Clean job. A little tidier and it is perfect.' : 'It is down, and that is what they paid for.') : 'Because ' + r.fails.join(', and ') + '.';
    $('stars').innerHTML = [0, 1, 2].map((k) => `<i class="${r.stars > k ? 'on' : ''}">&#9733;</i>`).join('');
    const dl = r.dustIdx < 0.7 ? 'light' : r.dustIdx < 1.1 ? 'moderate' : r.dustIdx < 1.6 ? 'heavy' : 'choking';
    const rows = [
      ['In the drop zone', Math.round(r.contain * 100) + '% of the debris', r.pts.contain],
      ['Neighbour damage', r.dmg > 2 ? fmtMoney(r.dmg * 50) + (r.dmgBy[0] ? ' (' + r.dmgBy[0].name + ')' : '') : 'none', r.pts.damage],
      ['Dust', dl, r.pts.dust],
      ['Charges left', r.left + ' of ' + L.budget, r.pts.left],
      ['Completion', r.pass ? 'signed off' : 'not signed off', r.pts.base],
    ];
    $('rTable').innerHTML = rows.map(([a, b, v]) => `<tr><td>${a}</td><td>${b}</td><td class="${v < 0 ? 'neg' : v > 0 ? 'pos' : ''}">${v > 0 ? '+' : ''}${v}</td></tr>`).join('') + `<tr class="tot"><td>Score</td><td>${r.pass ? '' : 'nothing is paid for a failed job'}</td><td>${r.total}</td></tr>`;
    const b = save.best[L.key];
    $('rBest').innerHTML = (r.newBest ? '<b>New best.</b> ' : '') + (b ? `Best for this contract: ${b.score} (${'★'.repeat(b.stars)})` : '') + ` &middot; tallest left standing ${r.maxH.toFixed(1)} m`;
    const notes = [];
    if (!r.pass && r.contain < L.minContain) notes.push('Pieces outside the zone are shown <b style="color:#e3462c">red</b>. Watch the replay (<kbd>V</kbd>) to see where it went.');
    if (!r.pass && r.maxH > L.maxStanding) notes.push('Something is still holding it up. The blueprint (<kbd>Tab</kbd>) shows which members carry the load.');
    if (r.dmg > L.maxDamage * 0.3) notes.push('Debris reached the neighbours. Change which side goes first, or delay the far side.');
    if (r.pass && r.left > 0) notes.push(`You had ${r.left} charge${r.left > 1 ? 's' : ''} to spare: each one left in the box is worth 60.`);
    $('rNote').innerHTML = notes.join('<br>') || 'Lovely.';
    $('rNote').style.display = notes.length ? 'block' : 'none';
    $('btnNext').style.display = r.pass && levelN < LEVELS.length - 1 ? '' : 'none';
    $('result').style.display = 'block';
    hint();
  }

  // ---- replay -------------------------------------------------------------------------------------------------
  function enterReplay(t = 0, speed = 0.25, dir = 1) {
    if (!replay.length) return false;
    replaying = true;
    fx.clear(); sound.quiet();
    cur.set(replay.base); replay.cursor = 0; showAll();
    for (const p of LV.props) { damageFlash[p.id] = 0; view.setDamage(p.id, 0, 0); }
    U.result.value = 0; resultK = 0;
    rp.t = Math.max(0, Math.min(replay.length, t * 60)); rp.speed = speed; rp.dir = dir; rp.lerped.length = 0;
    poseReplay(true);
    $('result').style.display = 'none'; $('rbar').style.display = 'flex';
    uiReplay(); hint();
    return true;
  }
  function leaveReplay() {
    if (!replaying) return;
    replaying = false; rp.dir = 0;
    rp.t = replay.length; poseReplay(true); sound.quiet();
    U.result.value = 1;
    $('rbar').style.display = 'none';
    showResult();
  }
  function poseReplay(silent) {
    const len = replay.length, fi = Math.max(0, Math.min(len, Math.floor(rp.t))), frac = fi < len ? rp.t - fi : 0;
    const was = replay.cursor;
    replay.seek(fi, cur, touch);
    for (const i of rp.lerped) touch(i);
    rp.lerped.length = 0;
    const p = view.P, q = view.Q;
    if (frac > 0.002) replay.next(fi, (i, x, y, z, qx, qy, qz, qw) => {
      const c = i * 7, u = 1 - frac;
      if (y < -50 || cur[c + 1] < -50) return;
      p[i * 4] = cur[c] * u + x * frac; p[i * 4 + 1] = cur[c + 1] * u + y * frac; p[i * 4 + 2] = cur[c + 2] * u + z * frac;
      const s = cur[c + 3] * qx + cur[c + 4] * qy + cur[c + 5] * qz + cur[c + 6] * qw < 0 ? -frac : frac;
      const ax = cur[c + 3] * u + qx * s, ay = cur[c + 4] * u + qy * s, az = cur[c + 5] * u + qz * s, aw = cur[c + 6] * u + qw * s, l = 1 / (Math.hypot(ax, ay, az, aw) || 1);
      q[i * 4] = ax * l; q[i * 4 + 1] = ay * l; q[i * 4 + 2] = az * l; q[i * 4 + 3] = aw * l;
      rp.lerped.push(i); view.dirty(i, i + 1);
    });
    if (!silent && fi > was) {
      for (let f = Math.max(was, fi - 4); f < fi; f++) { const fr = replay.frames[f]; if (fr && fr.ev) handleEvents(fr.ev, fr.ne, rp.speed, false); }
    }
    if (fi >= len) U.result.value = 1; else U.result.value = 0;
  }
  function advanceReplay(dt) {
    if (rp.dir) {
      rp.t += rp.dir * rp.speed * dt * 60;
      if (rp.t >= replay.length) { rp.t = replay.length; rp.dir = 0; sound.quiet(); uiReplay(); }
      else if (rp.t <= 0) { rp.t = 0; rp.dir = 0; uiReplay(); }
      poseReplay(false);
      const fr = replay.frames[Math.min(replay.length - 1, Math.floor(rp.t))];
      sound.bedLevel(fr ? Math.min(1, (fr.moving || 0) / 40) : 0, rp.speed);
    }
    if (!scrubbing) $('scrub').value = replay.length ? Math.round(rp.t / replay.length * 1000) : 0;
    $('rtime').textContent = (rp.t / 60).toFixed(2) + ' s';
  }
  function uiReplay() {
    for (const b of $('rbar').querySelectorAll('[data-speed]')) b.classList.toggle('on', Math.abs(+b.dataset.speed - rp.speed) < 1e-3);
    $('rPlay').innerHTML = rp.dir ? '&#10074;&#10074;' : '&#9654;';
  }
  let scrubbing = false;
  $('scrub').addEventListener('input', (e) => { scrubbing = true; rp.dir = 0; rp.t = e.target.value / 1000 * replay.length; fx.clear(); poseReplay(true); uiReplay(); });
  $('scrub').addEventListener('change', () => { scrubbing = false; });
  $('rPlay').onclick = () => { if (rp.dir) rp.dir = 0; else { rp.dir = 1; if (rp.t >= replay.length) { rp.t = 0; fx.clear(); } } uiReplay(); };
  for (const b of $('rbar').querySelectorAll('[data-speed]')) b.onclick = () => { rp.speed = +b.dataset.speed; uiReplay(); };
  $('rExit').onclick = () => leaveReplay();

  // ---- input --------------------------------------------------------------------------------------------------
  const ptrs = new Map(); let drag = null, pinch = 0;
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    canvas.focus(); sound.start();
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    canvas.setPointerCapture(e.pointerId);
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); drag = null; return; }
    drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, button: e.button, pan: e.button === 2 || e.shiftKey, moved: false };
  });
  canvas.addEventListener('pointermove', (e) => {
    const pp = ptrs.get(e.pointerId); if (pp) { pp.x = e.clientX; pp.y = e.clientY; }
    if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch > 0) orbit.goal.dist = Math.max(8, Math.min(160, orbit.goal.dist * pinch / d)); pinch = d; return;
    }
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
      if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 5) drag.moved = true;
      if (drag.moved) {
        canvas.classList.add('grab');
        const g = orbit.goal;
        if (drag.pan) {
          const s = g.dist * 0.0016, right = new THREE.Vector3(Math.cos(g.az), 0, -Math.sin(g.az)), fwd = new THREE.Vector3(Math.sin(g.az), 0, Math.cos(g.az));
          g.target.addScaledVector(right, -dx * s).addScaledVector(fwd, -dy * s);
        } else { g.az -= dx * 0.005; g.el = Math.max(0.03, Math.min(1.45, g.el + dy * 0.004)); }
      }
      return;
    }
    if (phase === 'plan' && e.pointerType === 'mouse') hover(e.clientX, e.clientY);
  });
  const up = (e) => {
    ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch = 0;
    canvas.classList.remove('grab');
    if (drag && !drag.moved && phase === 'plan') {
      const h = pick(e.clientX, e.clientY);
      if (drag.button === 2) { if (h) { const k = charges.findIndex((c) => c.piece === h.piece); if (k >= 0) removeCharge(k); } }
      else if (h) addCharge(h.piece, h.point, h.normal);
      else { selected = -1; syncCharges(); }
      hover(e.clientX, e.clientY);
    }
    drag = null;
  };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); orbit.goal.dist = Math.max(8, Math.min(160, orbit.goal.dist * Math.exp(e.deltaY * 0.0012))); }, { passive: false });
  canvas.addEventListener('pointerleave', () => { $('tip').style.display = 'none'; U.hoverMember.value = -1; });

  function hover(cx, cy) {
    const h = pick(cx, cy), tip = $('tip');
    if (!h) { tip.style.display = 'none'; U.hoverMember.value = -1; hoverPiece = -1; return; }
    hoverPiece = h.piece; hoverHit = h;
    const p = S.pieces[h.piece], d = describe(h.piece), has = charges.findIndex((c) => c.piece === h.piece);
    U.hoverMember.value = p.member;
    const ld = d.load > 0.75 ? 'carrying a lot' : d.load > 0.45 ? 'carrying a fair load' : d.load > 0.2 ? 'lightly loaded' : 'carrying almost nothing';
    tip.innerHTML = `<div class="k">${KIND_NAME[p.kind]}</div><div>${d.name}</div><div style="color:#f0b040">${ld}</div><div class="k" style="margin-top:3px">${has >= 0 ? 'charge ' + (has + 1) + ' &middot; right-click to remove' : charges.length < L.budget ? 'click to fix a charge' : 'no charges left'}</div>`;
    tip.style.display = 'block'; tip.style.left = (cx + 16) + 'px'; tip.style.top = (cy + 12) + 'px';
  }

  function toggleView() { bpTarget = bpTarget > 0.5 ? 0 : 1; sound.ui('tick', 0.3, 0.8); }
  const setMute = (m) => { sound.setMuted(m); $('btnMute').textContent = m ? 'Sound off' : 'Sound on'; };
  $('btnMute').onclick = () => { sound.start(); setMute(!sound.muted); };
  $('quality').onchange = (e) => { view.setQuality(e.target.value); e.target.blur(); };
  $('btnLevels').onclick = () => { if (phase === 'play') return; showLevels(); };
  $('btnView').onclick = toggleView;
  $('btnClear').onclick = () => { charges = []; selected = -1; syncCharges(); };
  $('fire').onclick = () => fire(false);
  $('bGo').onclick = () => { sound.start(); enterPlan(); };
  $('bLevels').onclick = () => { hideSheets(); showLevels(); };
  $('lvClose').onclick = () => { hideSheets(); if (phase === 'intro') showBrief(); };
  $('btnReplay').onclick = () => enterReplay(0, 0.25, 1);
  $('btnRetry').onclick = () => enterPlan();
  $('btnNext').onclick = () => { if (result && result.pass && levelN < LEVELS.length - 1) loadLevel(levelN + 1); };
  $('pResume').onclick = () => setPause(false);
  $('pRestart').onclick = () => { setPause(false); enterPlan(); };
  $('pLevels').onclick = () => { setPause(false); showLevels(); };
  function setPause(p) {
    if (p && (phase === 'intro')) return;
    paused = p; $('pause').style.display = p ? 'grid' : 'none';
    if (p) sound.quiet();
  }

  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const key = e.key.toLowerCase();
    if (!titleEl.classList.contains('gone')) { if (key === 'enter' || key === ' ') begin(); return; }
    if ($('levels').style.display === 'grid') { if (key === 'escape') $('lvClose').onclick(); return; }
    if (phase === 'intro') { if (key === 'enter' || key === ' ') { e.preventDefault(); enterPlan(); } else if (key === 'l') { hideSheets(); showLevels(); } return; }
    if (key === 'p' || (key === 'escape' && !replaying)) { if (phase === 'plan' && key === 'escape' && selected >= 0) { selected = -1; syncCharges(); return; } setPause(!paused); return; }
    if (paused) { if (key === 'r') { setPause(false); enterPlan(); } return; }
    if (key === 'm') { sound.start(); setMute(!sound.muted); return; }
    if (key === 'tab') { e.preventDefault(); toggleView(); return; }
    if (key === 'h') { document.body.classList.toggle('clean'); return; }
    if (key === 'l' && phase !== 'play') { showLevels(); return; }
    if (phase === 'plan') {
      if (key === ' ' || key === 'enter') { e.preventDefault(); fire(false); }
      else if (key === 'delete' || key === 'backspace') { if (selected >= 0) removeCharge(selected); else if (hoverPiece >= 0) removeCharge(charges.findIndex((c) => c.piece === hoverPiece)); }
      else if (key === 'r' && e.shiftKey) { charges = []; selected = -1; syncCharges(); }
      else if ((key === '[' || key === ']' || key === 'arrowleft' || key === 'arrowright') && selected >= 0) { const c = charges[selected]; c.delay = Math.round(Math.max(0, Math.min(MAX_T, c.delay + (key === ']' || key === 'arrowright' ? 0.1 : -0.1))) * 10) / 10; sound.ui('tick', 0.25); syncCharges(); }
      else if (/^[1-9]$/.test(key) && charges[+key - 1]) { selected = +key - 1; syncCharges(); focusCharge(selected); }
      return;
    }
    if (phase === 'play') { if (key === 'f') ffwd = true; return; }
    if (replaying) {
      if (key === ' ') { e.preventDefault(); $('rPlay').onclick(); }
      else if (key === 'v' || key === 'escape') leaveReplay();
      else if (key === ',' || key === '.') { const SP = [0.1, 0.25, 0.5, 1], a = SP.findIndex((s) => Math.abs(s - rp.speed) < 1e-3); rp.speed = SP[Math.max(0, Math.min(3, a + (key === '.' ? 1 : -1)))]; uiReplay(); }
      else if (key === 'j' || key === 'l') { rp.dir = 0; rp.t = Math.max(0, Math.min(replay.length, rp.t + (key === 'l' ? 6 : -6))); fx.clear(); poseReplay(true); uiReplay(); }
      else if (key === 'r') { replaying = false; $('rbar').style.display = 'none'; enterPlan(); }
      return;
    }
    if (phase === 'won' || phase === 'lost') {
      if (key === 'v') enterReplay(0, 0.25, 1);
      else if (key === 'r') enterPlan();
      else if ((key === 'n' || key === 'enter') && result && result.pass && levelN < LEVELS.length - 1) loadLevel(levelN + 1);
    }
  });
  window.addEventListener('keyup', (e) => { if (e.key.toLowerCase() === 'f') ffwd = false; });
  window.addEventListener('resize', () => view.resize());

  // ---- the loop -----------------------------------------------------------------------------------------------
  let acc = 0;
  function update(dt) {
    U.t.value += dt;
    bpVal += (bpTarget - bpVal) * (1 - Math.exp(-dt * 9)); if (Math.abs(bpTarget - bpVal) < 0.002) bpVal = bpTarget;
    U.bp.value = bpVal;
    document.body.classList.toggle('bp', bpVal > 0.5);
    const vt = $('viewtag'); vt.textContent = bpVal > 0.5 ? 'BLUEPRINT' : 'SITE VIEW'; vt.classList.toggle('real', bpVal <= 0.5);
    if (!paused) {
      if (phase === 'play' && countdownT >= 0) {
        const before = countdownT; countdownT += dt;
        const beat = 0.75, k0 = Math.floor(before / beat), k1 = Math.floor(countdownT / beat);
        if (before === 0 || k1 > k0) { if (k1 < 3) { $('countN').textContent = String(3 - k1); sound.ui('horn', 0.55, k1 === 2 ? 1.12 : 1); } }
        if (countdownT >= beat * 3) { countdownT = -1; $('count').style.display = 'none'; sound.ui('plunger', 0.8); }
      } else if (phase === 'play' && !done && !manual) {
        if (hitstop > 0) hitstop -= dt;
        else {
          liveSpeed = Math.min(1, liveSpeed + dt * 0.9);
          const sp = ffwd ? 4 : liveSpeed;
          acc = Math.min(6, acc + dt * 60 * sp);
          while (acc >= 1 && pending < (ffwd ? 6 : 2)) { acc -= 1; pending++; post({ type: 'step', n: 1, id: 0, gen }); }
          if (pending >= 2 && !ffwd) acc = Math.min(acc, 1);
        }
      }
      if (replaying) advanceReplay(dt);
      fx.update(replaying ? dt * (rp.dir ? rp.speed : 0) : dt);
      if (phase === 'play' && !replaying) sound.bedLevel(Math.min(1, (stats.moving || 0) / 40));
    }
    // damage flashes, result tint, blast light
    for (let k = 0; k < damageFlash.length; k++) if (damageFlash[k] > 0 || damageLive[k] > 0) {
      damageFlash[k] = Math.max(0, damageFlash[k] - dt * 1.6);
      const hurt = replaying ? 0 : Math.min(1, (damageLive[k] || 0) / Math.max(1, L.maxDamage * 0.6));
      view.setDamage(LV.props[k].id, hurt, damageFlash[k] * 0.4);
    }
    if ((phase === 'won' || phase === 'lost') && !replaying) { resultK = Math.min(1, resultK + dt * 1.5); U.result.value = resultK; }
    view.blastLight.intensity *= Math.exp(-dt * 9);
    U.flash.value *= Math.exp(-dt * 7);
    U.exposure.value = 1 + (fx.glow || 0) * 0.15;
    if (phase === 'play') { $('lt').textContent = (liveStep / 60).toFixed(1); $('lf').textContent = `${fired}/${charges.length}`; }
    updateCamera(dt);
  }
  let last = performance.now(), running = false;
  function frame(now) {
    requestAnimationFrame(frame);
    if (manual) { last = now; return; }
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000)); last = now;
    update(dt);
    view.render();
  }

  // ---- hooks --------------------------------------------------------------------------------------------------
  const gpu = () => device.queue.onSubmittedWorkDone();
  const flushWorker = async () => { let k = 0; while (pending > 0 && k++ < 2000) await new Promise((r) => setTimeout(r, 2)); pending = 0; };
  window.__shot = async () => {
    update(0); view.render();
    const c = document.createElement('canvas'); c.width = 960; c.height = 540;
    const sw = canvas.width, sh = canvas.height, s = Math.max(960 / sw, 540 / sh), w = 960 / s, h = 540 / s;
    c.getContext('2d').drawImage(canvas, (sw - w) / 2, (sh - h) / 2, w, h, 0, 0, 960, 540);
    return new Promise((res) => c.toBlob(res, 'image/jpeg', 0.92));
  };
  const nearest = (spec) => { let best = -1, bd = 1e9; S.pieces.forEach((p, i) => { const d = Math.hypot(p.c[0] - spec.x, p.c[1] - spec.y, p.c[2] - spec.z); if (d < bd) { bd = d; best = i; } }); return best; };
  const stepOnce = (n = 1) => new Promise((res) => { const id = msgId++; waiters.set(id, res); pending++; post({ type: 'step', n, id, gen }); });
  window.__dbg = {
    view, orbit, tape: replay, rp, sound, fx, LEVELS,
    get S() { return S; }, get L() { return L; }, get charges() { return charges; },
    async run(seconds = 1) {
      manual = true; await flushWorker();
      const n = Math.round(seconds * 60);
      for (let s = 0; s < n; s++) {
        if (phase === 'play' && countdownT >= 0) { countdownT = 3 * 0.75 - 1e-6; }
        if (phase === 'play' && countdownT < 0 && !done && !paused) await stepOnce(1);
        update(1 / 60); view.render();
        if (s % 8 === 7) await gpu();
      }
      await gpu(); manual = false;
      return this.state();
    },
    async info() {
      manual = true; await flushWorker(); await gpu();
      let best = 1e9; const all = [];
      for (let r = 0; r < 20; r++) { const t = performance.now(); update(0); view.render(); await gpu(); const ms = performance.now() - t; all.push(ms); best = Math.min(best, ms); }
      all.sort((a, b) => a - b);
      manual = false;
      return { level: levelN, key: L.key, phase, pieces: N, charges: charges.length, replaying, bp: +bpVal.toFixed(2), renderMsMin: +best.toFixed(2), renderMsMedian: +all[10].toFixed(2), physicsMsAvg: +physMs.toFixed(2), physicsMsPeak: +peakMs.toFixed(1), stats, replayFrames: replay.length, canvas: [canvas.width, canvas.height], quality: view.quality };
    },
    async level(n) { hideSheets(); await loadLevel(n); return this.state(); },
    state() { return { level: levelN, key: L && L.key, name: L && L.name, score: result ? result.total : 0, phase, stars: result ? result.stars : 0, pass: result ? result.pass : null, charges: charges.length, budget: L && L.budget, step: liveStep, done, replaying, paused, result: result && { contain: +result.contain.toFixed(3), maxH: +result.maxH.toFixed(2), damage: Math.round(result.dmg), dust: Math.round(result.dust), fails: result.fails, pts: result.pts }, best: L && save.best[L.key] }; },
    plan() { if (phase === 'intro' || phase === 'won' || phase === 'lost') enterPlan(); return phase; },
    // place a charge on the piece nearest a point, or on piece index i: place({x,y,z,delay}) / place(i, delay)
    place(a, delay = 0) { if (phase !== 'plan') enterPlan(); const i = typeof a === 'number' ? a : nearest(a); const k = addCharge(i, null, null); if (k >= 0) { charges[k].delay = typeof a === 'object' && (a.delay ?? a.d) !== undefined ? (a.delay ?? a.d) : delay; syncCharges(); } return k; },
    setDelay(k, d) { if (charges[k]) { charges[k].delay = Math.max(0, Math.min(MAX_T, d)); syncCharges(); } return charges.map((c) => c.delay); },
    clear() { charges = []; selected = -1; syncCharges(); },
    solve(n = levelN) { this.plan(); this.clear(); for (const c of SOLVE[n]) this.place(c); return charges.length; },
    botch(n = levelN) { this.plan(); this.clear(); for (const c of BOTCH[n]) this.place(c); return charges.length; },
    fire(instant = true) { return fire(instant); },
    // run the attempt to the end without drawing every step (bounded by `limit` seconds of wall time)
    async finish(limit = 18) {
      manual = true; await flushWorker();
      if (phase === 'play' && countdownT >= 0) { countdownT = -1; $('count').style.display = 'none'; }
      const t0 = performance.now();
      while (phase === 'play' && !done && performance.now() - t0 < limit * 1000) { await stepOnce(10); update(1 / 60); }
      update(0); view.render(); await gpu();
      manual = false;
      return this.state();
    },
    replay(t = 0, speed = 0.25) { if (t === null || t === false) { leaveReplay(); return false; } return enterReplay(t, speed, speed ? 1 : 0); },
    camera(a) { if (a) { const g = orbit.goal; if (a.target) g.target.set(...a.target); if (a.dist) g.dist = a.dist; if (a.az !== undefined) g.az = a.az; if (a.el !== undefined) g.el = a.el; if (a.snap !== false) setCamGoal({ target: g.target.toArray(), dist: g.dist, az: g.az, el: g.el }, true); } const g = orbit.goal; return { target: g.target.toArray(), dist: g.dist, az: g.az, el: g.el }; },
    view(v) { bpTarget = v === 'bp' || v === 'blueprint' ? 1 : 0; bpVal = bpTarget; update(0); return v; },
    ui(on) { document.body.classList.toggle('clean', !on); },
    pick(cx, cy) { return pick(cx, cy); },
    unlockAll() { save.unlocked = LEVELS.length; persist(); },
    resetSave() { save = { best: {}, unlocked: 1 }; persist(); },
  };

  // ---- start --------------------------------------------------------------------------------------------------
  function begin() {
    if (titleEl.classList.contains('failed') || !titleEl.classList.contains('ready')) return;
    titleEl.classList.add('gone'); document.body.classList.remove('intro'); sound.start();
  }
  titleEl.addEventListener('click', begin);
  try { await whenReady; } catch (e) { fail('The physics engine did not start: ' + e.message); return; }
  const startAt = params.has('level') ? +params.get('level') : Math.min(save.unlocked - 1, LEVELS.length - 1);
  await loadLevel(startAt);
  update(0); view.render();
  titleEl.classList.add('ready'); $('status').textContent = 'Click to start';
  if (params.has('skip')) { titleEl.style.display = 'none'; titleEl.classList.add('gone'); document.body.classList.remove('intro'); }
  if (!running) { running = true; requestAnimationFrame(frame); }
}

boot().catch((e) => { console.error(e); fail('Something went wrong while starting: ' + (e && e.message ? e.message : e)); });
