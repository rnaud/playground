// Topple: the page. Holds the build (what is on the table before the push), talks to the physics
// worker, records what it reports, and runs the tools, the cameras, the replay and the HUD.

import { createView } from './render.js';
import { Build, PREFABS, SCENES, DOM, PAINT, smoothPath, layout, dominoes } from './build.js';
import { MAX_BODIES, STRIDE, SHAPE, FLAG, MAT, TABLE } from './materials.js';
import { Replay } from './replay.js';
import { Sound } from './audio.js';
import { Fx } from './fx.js';

const $ = (id) => document.getElementById(id);
const canvas = $('scene'), titleEl = $('title');
const params = new URLSearchParams(location.search);

function fail(msg) { titleEl.classList.add('failed'); titleEl.classList.remove('ready', 'gone'); $('err').textContent = msg; document.body.classList.add('intro'); }

async function boot() {
  if (!navigator.gpu) { fail('Topple needs WebGPU, which this browser does not offer. Try a current Chrome, Edge or Safari on a recent machine.'); return; }
  let view;
  try { view = await createView(canvas); } catch (e) { console.error(e); fail('WebGPU would not start here (' + (e && e.message ? e.message : e) + '). Try a current Chrome, Edge or Safari.'); return; }
  const { THREE, renderer, camera } = view, device = renderer.backend.device;

  // ---- state ------------------------------------------------------------------------------------------------
  const k = new Build();
  const base = new Float32Array(MAX_BODIES * 7), cur = new Float32Array(MAX_BODIES * 7);
  const deadBody = new Uint8Array(MAX_BODIES);
  const replay = new Replay(MAX_BODIES), sound = new Sound(), fx = new Fx(view);
  const itemById = new Map();
  let sceneName = '', sceneInfo = null, started = false, baseN = 0, baseItems = 0, mode = 'live', manual = false;
  let stats = { world: 0, awake: 0, moving: 0, ms: 0, heard: 0 }, physMs = 0, fps = 60;
  let undo = [], strokes = 0;
  const peak = { ms: 0, awake: 0, world: 0, breaks: 0 };
  const front = { x: 0, y: 0.5, z: 0, has: false, tx: 0, ty: 0.5, tz: 0 };

  // ---- the physics worker -------------------------------------------------------------------------------------
  const worker = new Worker(new URL('./physics-worker.js', import.meta.url), { type: 'module' });
  const waiters = new Map(); let msgId = 1, pending = 0, workerReady;
  const whenReady = new Promise((res, rej) => { workerReady = res; setTimeout(() => rej(new Error('the physics engine did not load')), 30000); });
  worker.onmessage = (e) => {
    const m = e.data;
    if (m.type === 'frame') { pending--; applyFrame(m); const w = waiters.get(m.id); if (w) { waiters.delete(m.id); w(m); } }
    else if (m.type === 'settled') { const w = waiters.get(m.id); if (w) { waiters.delete(m.id); w(m); } }
    else if (m.type === 'ready') workerReady(m.version);
    else if (m.type === 'error') console.error('physics:', m.message);
  };
  worker.onerror = (e) => console.error('physics worker:', e.message || e);
  const post = (m) => worker.postMessage(m);
  const stepAsync = () => new Promise((res) => { const id = msgId++; waiters.set(id, res); pending++; post({ type: 'step', id }); });
  const itemMsg = (it) => ({ id: it.id, first: it.first, count: it.count, joints: it.joints, groups: it.groups });
  const sendAdd = (first, count, items, activate) => post({ type: 'add', first, count, data: k.D.slice(first * STRIDE, (first + count) * STRIDE), items: items.map(itemMsg), activate });

  // ---- poses ----------------------------------------------------------------------------------------------------
  const P = view.P, Q = view.Q;
  function show(i) {
    const c = i * 7;
    P[i * 4 + 3] = deadBody[i] ? 0 : k.D[i * STRIDE] === SHAPE.SHARD && (Math.abs(cur[c] - base[c]) + Math.abs(cur[c + 1] - base[c + 1]) + Math.abs(cur[c + 2] - base[c + 2]) > 0.03) ? 2 : 1;
    P[i * 4] = cur[c]; P[i * 4 + 1] = cur[c + 1]; P[i * 4 + 2] = cur[c + 2]; Q[i * 4] = cur[c + 3]; Q[i * 4 + 1] = cur[c + 4]; Q[i * 4 + 2] = cur[c + 5]; Q[i * 4 + 3] = cur[c + 6]; }
  function setBase(first, count) {
    for (let i = first; i < first + count; i++) { const o = i * STRIDE; for (let j = 0; j < 7; j++) base[i * 7 + j] = cur[i * 7 + j] = k.D[o + 4 + j]; show(i); }
    view.dirty(first, first + count);
  }
  function showAll() { cur.set(base.subarray(0, k.n * 7)); for (let i = 0; i < k.n; i++) show(i); view.dirty(0, Math.max(1, k.n)); }
  function markDead(it, dead) { it.dead = dead; for (let i = it.first; i < it.first + it.count; i++) { deadBody[i] = dead ? 1 : 0; P[i * 4 + 3] = dead ? 0 : 1; } view.dirty(it.first, it.first + it.count); }

  function addItemToView(it) {
    itemById.set(it.id, it);
    it.marks = view.shardMarks();
    view.describe(k, it.first, it.count);
    if (it.shards.length) view.addShards(it.shards);
    for (let i = it.first; i < it.first + it.count; i++) deadBody[i] = 0;
    setBase(it.first, it.count);
  }
  function truncateTo(n) {                                     // drop every item placed at or after body n
    let marks = null;
    while (k.items.length && k.items[k.items.length - 1].first >= n) { const it = k.items.pop(); itemById.delete(it.id); marks = it.marks; }
    for (let i = n; i < k.n; i++) { P[i * 4 + 3] = 0; deadBody[i] = 0; }
    view.dirty(n, Math.max(n + 1, k.n));
    k.n = n; view.truncate(k, n); if (marks) view.setShardMarks(marks);
    post({ type: 'truncate', n });
  }
  function syncWorker() {                                      // tell the physics about the whole build again
    post({ type: 'clear' });
    if (k.n) sendAdd(0, k.n, k.items, false);
    for (const it of k.items) if (it.dead) post({ type: 'remove', id: it.id });
  }

  const rq = [0, 0, 0, 1];
  function ropes() {                                           // chains are drawn, not simulated: links strung from the hook to the ball
    for (const it of k.items) {
      if (it.dead) continue;
      for (const r of it.ropes) {
        const b = r.ball * 7, ax = r.anchor[0], ay = r.anchor[1], az = r.anchor[2];
        let dx = cur[b] - ax, dy = cur[b + 1] - ay, dz = cur[b + 2] - az; const L = Math.hypot(dx, dy, dz) || 1; dx /= L; dy /= L; dz /= L;
        const seg = (L - r.r) / r.count;
        // rotation taking -y onto the direction of the chain
        const qx = -dz, qz = dx, qw = 1 - dy, ql = Math.hypot(qx, qz, qw) || 1; rq[0] = qx / ql; rq[1] = 0; rq[2] = qz / ql; rq[3] = qw / ql;
        for (let j = 0; j < r.count; j++) {
          const i = r.first + j, d = (j + 0.5) * seg;
          P[i * 4] = ax + dx * d; P[i * 4 + 1] = ay + dy * d; P[i * 4 + 2] = az + dz * d;
          Q[i * 4] = rq[0]; Q[i * 4 + 1] = rq[1]; Q[i * 4 + 2] = rq[2]; Q[i * 4 + 3] = rq[3];
        }
        view.dirty(r.first, r.first + r.count);
      }
    }
  }

  // where the action is: follow one cluster of moving bodies rather than the average of all of them
  function trackFront(n, get) {
    if (!n) return;
    let sx = 0, sy = 0, sz = 0, c = 0, best = -1, bd = 1e9; const stride = Math.max(1, (n / 160) | 0), p = [0, 0, 0];
    for (let a = 0; a < n; a += stride) {
      get(a, p); const d = (p[0] - front.tx) ** 2 + (p[2] - front.tz) ** 2;
      if (d < 49) { sx += p[0]; sy += p[1]; sz += p[2]; c++; }
      if (d < bd) { bd = d; best = a; }
    }
    if (c >= 2 && front.has) { front.tx = sx / c; front.ty = sy / c; front.tz = sz / c; }
    else if (best >= 0) { get(front.has ? best : ((Math.random() * n) | 0), p); front.tx = p[0]; front.ty = p[1]; front.tz = p[2]; front.has = true; }
  }

  // ---- frames from the physics ----------------------------------------------------------------------------------
  const camRight = new THREE.Vector3(), tmpV = new THREE.Vector3();
  const listen = (x, y, z) => { tmpV.set(x, y, z).sub(camera.position); const d = tmpV.length(); return { gain: Math.min(1, 9 / (d + 3)), pan: tmpV.dot(camRight) / (d + 1e-3) * 0.8 }; };
  function applyFrame(m) {
    const { n, idx, xf } = m, D = k.D; let lo = MAX_BODIES, hi = 0;
    for (let a = 0; a < n; a++) {
      const i = idx[a], o = a * 7, c = i * 7;
      cur[c] = xf[o]; cur[c + 1] = xf[o + 1]; cur[c + 2] = xf[o + 2]; cur[c + 3] = xf[o + 3]; cur[c + 4] = xf[o + 4]; cur[c + 5] = xf[o + 5]; cur[c + 6] = xf[o + 6];
      P[i * 4] = xf[o]; P[i * 4 + 1] = xf[o + 1]; P[i * 4 + 2] = xf[o + 2]; Q[i * 4] = xf[o + 3]; Q[i * 4 + 1] = xf[o + 4]; Q[i * 4 + 2] = xf[o + 5]; Q[i * 4 + 3] = xf[o + 6];
      if (D[i * STRIDE] === SHAPE.SHARD && P[i * 4 + 3] === 1 && Math.abs(xf[o] - base[c]) + Math.abs(xf[o + 1] - base[c + 1]) + Math.abs(xf[o + 2] - base[c + 2]) > 0.03) P[i * 4 + 3] = 2;
      if (i < lo) lo = i; if (i >= hi) hi = i + 1;
    }
    if (hi > lo) view.dirty(lo, hi);
    stats = m.stats; physMs += (m.stats.ms - physMs) * 0.1;
    if (m.stats.ms > peak.ms) peak.ms = m.stats.ms; if (m.stats.awake > peak.awake) peak.awake = m.stats.awake; if (m.stats.world > peak.world) peak.world = m.stats.world;
    for (let a = 0; a < m.ne; a++) if (m.ev[a * 8 + 7] === 1) peak.breaks++;
    if (started) { const f = replay.record(n, idx, xf); if (f && m.ne) { f.ev = m.ev; f.ne = m.ne; f.heard = m.stats.heard; } }
    sound.events(m.ev, m.ne, m.stats.heard, 1, listen); fx.events(m.ev, m.ne);
    trackFront(n, (a, p) => { p[0] = xf[a * 7]; p[1] = xf[a * 7 + 1]; p[2] = xf[a * 7 + 2]; });
  }

  // ---- scenes, go, reset ----------------------------------------------------------------------------------------
  function loadScene(name) {
    if (!SCENES[name]) name = 'bloom';
    leaveReplay(true);
    k.clear(); view.clearBodies(); itemById.clear(); deadBody.fill(0); undo = []; strokes = 0;
    sceneInfo = SCENES[name].build(k); sceneName = name;
    for (const it of k.items) addItemToView(it);
    syncWorker();
    started = false; replay.clear(); fx.clear(); sound.quiet(); front.has = false; front.tx = front.tz = 0;
    const c = sceneInfo.camera; orbit.goal.target.set(...c.target); orbit.goal.dist = c.dist; orbit.goal.az = c.az; orbit.goal.el = c.el; snapCamera(); setCam('free');
    ui();
  }
  function ensureStarted() {
    if (started) return;
    started = true; baseN = k.n; baseItems = k.items.length;
    replay.begin(base.slice(0, MAX_BODIES * 7));
    ui();
  }
  function go() {
    if (mode === 'replay') leaveReplay(true);
    const held = k.items.some((it) => !it.dead && hasHeld(it)), pushes = (sceneInfo && sceneInfo.pushes) || [];
    if (!held && !pushes.length && !started) { toast('Nothing is waiting to be let go: flick a piece, or drop a ball on it'); return false; }
    ensureStarted();
    post({ type: 'go', pushes: pushes.filter((p) => p.i < k.n && !deadBody[p.i]).map((p) => ({ i: p.i, dv: p.dv, at: [base[p.i * 7], base[p.i * 7 + 1] + (p.h || 0.1), base[p.i * 7 + 2]] })) });
    released = true; ui();
    return true;
  }
  let released = false;
  const hasHeld = (it) => { if (it.held === undefined) { it.held = false; for (let i = it.first; i < it.first + it.count; i++) if (k.D[i * STRIDE + 12] & FLAG.HELD) { it.held = true; break; } } return it.held; };
  function reset() {                                           // everything back to how it stood before the push
    if (mode === 'replay') leaveReplay(true);
    post({ type: 'restore' });
    if (started && k.n > baseN) truncateTo(baseN);
    started = false; released = false; replay.clear(); fx.clear(); sound.quiet(); front.has = false;
    showAll(); ui();
  }

  // ---- camera ---------------------------------------------------------------------------------------------------
  const orbit = { target: new THREE.Vector3(0, 0.5, 0), dist: 40, az: 0.6, el: 0.7, goal: { target: new THREE.Vector3(0, 0.5, 0), dist: 40, az: 0.6, el: 0.7 }, mode: 'free' };
  const CAMS = ['free', 'chase', 'crane'];
  function snapCamera() { orbit.target.copy(orbit.goal.target); orbit.dist = orbit.goal.dist; orbit.az = orbit.goal.az; orbit.el = orbit.goal.el; placeCamera(); }
  function placeCamera() {
    const ce = Math.cos(orbit.el);
    camera.position.set(orbit.target.x + orbit.dist * ce * Math.sin(orbit.az), orbit.target.y + orbit.dist * Math.sin(orbit.el), orbit.target.z + orbit.dist * ce * Math.cos(orbit.az));
    camera.lookAt(orbit.target); camera.updateMatrixWorld();
    camRight.setFromMatrixColumn(camera.matrixWorld, 0);
  }
  function setCam(m) { orbit.mode = m; $('cam').textContent = $('cam2').textContent = 'Camera: ' + m; }
  function updateCamera(dt) {
    const g = orbit.goal;
    front.x += (front.tx - front.x) * Math.min(1, dt * 3); front.y += (front.ty - front.y) * Math.min(1, dt * 3); front.z += (front.tz - front.z) * Math.min(1, dt * 3);
    if (orbit.mode !== 'free' && front.has) {
      const chase = orbit.mode === 'chase';
      g.target.set(front.x, Math.max(0.3, Math.min(6, front.y)) + (chase ? 0.2 : 0.6), front.z);
      g.dist += ((chase ? 8.5 : 21) - g.dist) * Math.min(1, dt * 1.5); g.el += ((chase ? 0.3 : 0.78) - g.el) * Math.min(1, dt * 1.5);
      g.az += dt * (chase ? 0.14 : 0.05);
    }
    g.el = Math.max(0.04, Math.min(1.52, g.el)); g.dist = Math.max(2.5, Math.min(130, g.dist));
    g.target.x = Math.max(-TABLE, Math.min(TABLE, g.target.x)); g.target.z = Math.max(-TABLE, Math.min(TABLE, g.target.z)); g.target.y = Math.max(0, Math.min(30, g.target.y));
    const a = 1 - Math.exp(-dt * (orbit.mode === 'free' ? 14 : 3.5));
    orbit.target.lerp(g.target, a); orbit.dist += (g.dist - orbit.dist) * a; orbit.az += (g.az - orbit.az) * a; orbit.el += (g.el - orbit.el) * a;
    placeCamera();
    const cine = orbit.mode !== 'free';
    view.setDof(cine);
    if (cine) { view.focus.value = orbit.dist; view.focal.value = orbit.dist * 0.55; view.bokeh.value = 2.2; }
    view.aimLight(orbit.target, orbit.dist * 0.78 + 5);
  }

  // ---- picking --------------------------------------------------------------------------------------------------
  const ray = { o: new THREE.Vector3(), d: new THREE.Vector3() };
  function setRay(cx, cy) {
    const r = canvas.getBoundingClientRect();
    tmpV.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1, 0.5).unproject(camera);
    ray.o.copy(camera.position); ray.d.copy(tmpV).sub(camera.position).normalize();
  }
  function floorPoint() { if (ray.d.y > -1e-4) return null; const t = -ray.o.y / ray.d.y; const x = ray.o.x + ray.d.x * t, z = ray.o.z + ray.d.z * t; return Math.abs(x) < TABLE - 0.5 && Math.abs(z) < TABLE - 0.5 ? [x, z] : null; }
  function pick() {
    const ox = ray.o.x, oy = ray.o.y, oz = ray.o.z, dx = ray.d.x, dy = ray.d.y, dz = ray.d.z, D = k.D;
    let best = -1, bt = 1e9;
    for (let i = 0; i < k.n; i++) {
      if (deadBody[i]) continue;
      const o = i * STRIDE; if (D[o + 12] & FLAG.GHOST) continue;
      const c = i * 7, px = cur[c] - ox, py = cur[c + 1] - oy, pz = cur[c + 2] - oz, hx = D[o + 1], hy = D[o + 2], hz = D[o] === SHAPE.CYL ? D[o + 1] : D[o + 3];
      const tp = px * dx + py * dy + pz * dz; if (tp < 0 || tp - 3 > bt) continue;
      const d2 = px * px + py * py + pz * pz - tp * tp, R2 = D[o] === SHAPE.BALL ? hx * hx : hx * hx + hy * hy + hz * hz;
      if (d2 > R2) continue;
      if (D[o] === SHAPE.BALL) { const t = tp - Math.sqrt(R2 - d2); if (t < bt) { bt = t; best = i; } continue; }
      // the ray in the body's own frame
      const qx = -cur[c + 3], qy = -cur[c + 4], qz = -cur[c + 5], qw = cur[c + 6];
      const rot = (x, y, z, out) => { const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x); out[0] = x + qw * tx + qy * tz - qz * ty; out[1] = y + qw * ty + qz * tx - qx * tz; out[2] = z + qw * tz + qx * ty - qy * tx; };
      rot(-px, -py, -pz, lo_); rot(dx, dy, dz, ld_);
      let t0 = -1e9, t1 = 1e9; const h = [hx, hy, hz]; let miss = false;
      for (let a = 0; a < 3; a++) {
        if (Math.abs(ld_[a]) < 1e-7) { if (Math.abs(lo_[a]) > h[a]) { miss = true; break; } continue; }
        let ta = (-h[a] - lo_[a]) / ld_[a], tb = (h[a] - lo_[a]) / ld_[a]; if (ta > tb) { const s = ta; ta = tb; tb = s; }
        if (ta > t0) t0 = ta; if (tb < t1) t1 = tb; if (t0 > t1) { miss = true; break; }
      }
      if (!miss && t0 > 0 && t0 < bt) { bt = t0; best = i; }
    }
    return best < 0 ? null : { i: best, t: bt, point: [ox + dx * bt, oy + dy * bt, oz + dz * bt] };
  }
  const lo_ = [0, 0, 0], ld_ = [0, 0, 0];

  // ---- tools ----------------------------------------------------------------------------------------------------
  let tool = 'flick', stampName = '', stampYaw = 0, ghost = null, drawing = null, hover = null;
  const spots = new Float32Array(6000 * 10);
  function setTool(t, name) {
    tool = t; stampName = name || ''; drawing = null; view.setGhosts(spots, 0); ghost = null;
    if (t === 'stamp') {                                       // the prefab once, around the origin, to show under the pointer
      const g = new Build(); g.begin(name, 0, 0, 0); PREFABS[name].build(g); g.end(); ghost = g;
    }
    canvas.style.cursor = t === 'flick' ? 'grab' : 'crosshair';
    ui();
  }
  function ghostAt(x, z) {
    if (!ghost) return;
    const c = Math.cos(stampYaw), s = Math.sin(stampYaw), a = stampYaw / 2, fy = Math.sin(a), fw = Math.cos(a), D = ghost.D, n = Math.min(6000, ghost.n);
    for (let i = 0; i < n; i++) {
      const o = i * STRIDE, g = i * 10, lx = D[o + 4], lz = D[o + 6], q0 = D[o + 7], q1 = D[o + 8], q2 = D[o + 9], q3 = D[o + 10];
      spots[g] = x + lx * c + lz * s; spots[g + 1] = D[o + 5]; spots[g + 2] = z - lx * s + lz * c;
      spots[g + 3] = fw * q0 + fy * q2; spots[g + 4] = fw * q1 + fy * q3; spots[g + 5] = fw * q2 - fy * q0; spots[g + 6] = fw * q3 - fy * q1;
      spots[g + 7] = D[o + 1]; spots[g + 8] = D[o + 2]; spots[g + 9] = D[o] === SHAPE.CYL ? D[o + 1] : D[o + 3];
    }
    view.setGhosts(spots, n);
  }
  function editing() { if (started) { reset(); toast('Back to before the push'); } }
  function commitItem(it) { addItemToView(it); sendAdd(it.first, it.count, [it], false); undo.push({ add: it.id }); ui(); }
  function stamp(x, z) {
    editing();
    if (k.n + ghost.n > MAX_BODIES) { toast('The table is full'); return; }
    k.begin(stampName, x, z, stampYaw); PREFABS[stampName].build(k); commitItem(k.end());
  }
  function drawSpots() { return drawing && drawing.length > 1 ? layout(smoothPath(drawing)) : []; }
  function drawPreview() {
    const sp = drawSpots(), n = Math.min(6000, sp.length);
    for (let i = 0; i < n; i++) { const g = i * 10, a = sp[i][2] / 2; spots[g] = sp[i][0]; spots[g + 1] = DOM.h; spots[g + 2] = sp[i][1]; spots[g + 3] = 0; spots[g + 4] = Math.sin(a); spots[g + 5] = 0; spots[g + 6] = Math.cos(a); spots[g + 7] = DOM.t; spots[g + 8] = DOM.h; spots[g + 9] = DOM.w; }
    view.setGhosts(spots, n);
    $('count').innerHTML = n ? `<b>${n}</b> dominoes in this run` : '';
  }
  function commitDraw() {
    const sp = drawSpots(); drawing = null; view.setGhosts(spots, 0);
    if (sp.length < 2) { ui(); return; }
    editing();
    if (k.n + sp.length > MAX_BODIES) { toast('The table is full'); return; }
    const col = PAINT[strokes++ % 6];
    k.begin('dominoes'); dominoes(k, sp, () => col); commitItem(k.end());
  }
  function flick(h) {
    const o = h.i * STRIDE, c = h.i * 7; let dx = ray.d.x, dz = ray.d.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    let dv = [dx * 3.2, 0, dz * 3.2];
    if (k.D[o + 12] & FLAG.DOMINO || k.D[o + 11] === MAT.IVORY) {     // a domino goes over along its own thin axis, whichever way you came at it
      const qy = cur[c + 4], qw = cur[c + 6], ax = 1 - 2 * qy * qy, az = -2 * qy * qw, s = ax * dx + az * dz >= 0 ? 1 : -1;
      if (Math.abs(cur[c + 3]) + Math.abs(cur[c + 5]) < 0.05) dv = [ax * s * 2.4, 0, az * s * 2.4];
    }
    ensureStarted();
    post({ type: 'push', i: h.i, dv, at: [h.point[0], cur[c + 1] + k.D[o + 2] * 0.6, h.point[2]] });
  }
  function dropBall(x, y, z) {
    ensureStarted();
    if (k.n + 1 > MAX_BODIES) return;
    k.begin('ball', x, z, 0); k.ball(0.55, 0, y + 7, 0, { mat: MAT.STEEL, color: [0.1, 0.11, 0.12] });
    const it = k.end(); addItemToView(it);
    for (let j = 0; j < 7; j++) replay.base[it.first * 7 + j] = base[it.first * 7 + j];
    sendAdd(it.first, it.count, [it], true);
  }
  function removeAt(h) {
    const it = itemById.get(k.D[h.i * STRIDE + 13]); if (!it) return;
    editing(); markDead(it, true); post({ type: 'remove', id: it.id }); undo.push({ del: it.id }); ui();
  }
  function undoLast() {
    const u = undo.pop(); if (!u) { toast('Nothing to undo'); return; }
    editing();
    if (u.add !== undefined) { const it = itemById.get(u.add); if (it && k.items[k.items.length - 1] === it) truncateTo(it.first); }
    else { const it = itemById.get(u.del); if (it) { markDead(it, false); syncWorker(); } }
    ui();
  }

  // ---- pointer --------------------------------------------------------------------------------------------------
  const ptrs = new Map(); let drag = null, pinch = 0;
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    sound.start(); canvas.setPointerCapture(e.pointerId);
    ptrs.set(e.pointerId, [e.clientX, e.clientY]);
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); drag = null; drawing = null; return; }
    drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, button: e.button, moved: 0, pan: e.shiftKey || e.button === 1 };
    if (tool === 'draw' && e.button === 0 && !e.shiftKey && mode === 'live') { setRay(e.clientX, e.clientY); const p = floorPoint(); if (p) { drawing = [p]; drag.draw = true; } }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, [e.clientX, e.clientY]);
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) orbit.goal.dist *= pinch / d; pinch = d; return; }
    if (!drag) { if (tool === 'stamp' && mode === 'live') { setRay(e.clientX, e.clientY); hover = floorPoint(); if (hover) ghostAt(hover[0], hover[1]); } return; }
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy);
    if (drag.draw) {
      setRay(e.clientX, e.clientY); const p = floorPoint(), l = drawing[drawing.length - 1];
      if (p && Math.hypot(p[0] - l[0], p[1] - l[1]) > 0.3) { drawing.push(p); drawPreview(); }
      return;
    }
    if (drag.moved < 4) return;
    const g = orbit.goal;
    if (orbit.mode !== 'free') setCam('free');
    if (drag.pan) {
      const s = orbit.dist * 0.0016, c = Math.cos(orbit.az), sn = Math.sin(orbit.az);
      g.target.x -= (dx * c + dy * sn) * s; g.target.z -= (-dx * sn + dy * c) * s;
    } else { g.az -= dx * 0.006; g.el += dy * 0.005; }
  });
  const up = (e) => {
    ptrs.delete(e.pointerId); pinch = 0;
    const d = drag; drag = null; if (!d) return;
    if (d.draw) { commitDraw(); return; }
    if (d.moved >= 6 || d.button !== 0 || mode !== 'live') return;
    setRay(e.clientX, e.clientY);
    if (tool === 'stamp') { const p = floorPoint(); if (p) stamp(p[0], p[1]); return; }
    const h = pick();
    if (tool === 'flick') { if (h) flick(h); }
    else if (tool === 'ball') { if (h) dropBall(h.point[0], h.point[1], h.point[2]); else { const p = floorPoint(); if (p) dropBall(p[0], 0, p[1]); } }
    else if (tool === 'delete') { if (h) removeAt(h); }
  };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); orbit.goal.dist *= Math.exp(e.deltaY * 0.0012); if (orbit.mode !== 'free') setCam('free'); }, { passive: false });

  // ---- replay ---------------------------------------------------------------------------------------------------
  const rp = { t: 0, dir: 0, speed: 0.2, shown: -1, lerped: [], want: false };
  const touch = (i) => { show(i); if (i < rp.lo) rp.lo = i; if (i >= rp.hi) rp.hi = i + 1; };
  function enterReplay(t = 0, speed = 0.2, dir = 1) {
    if (!started || !replay.length) { toast('Nothing to watch yet: press GO first'); return false; }
    if (pending > 0) { rp.want = [t, speed, dir]; return true; }
    mode = 'replay'; rp.want = false; rp.t = Math.max(0, Math.min(1, t)) * replay.length; rp.speed = speed; rp.dir = dir; rp.shown = replay.cursor;
    document.body.classList.add('replay'); sound.quiet();
    if (orbit.mode === 'free' && !manual) setCam('chase');
    poseReplay(); ui();
    return true;
  }
  function leaveReplay(silent) {
    rp.want = false;
    if (mode !== 'replay') return;
    rp.t = replay.length; poseReplay();
    mode = 'live'; document.body.classList.remove('replay'); sound.quiet();
    if (!silent) ui();
  }
  function poseReplay() {
    const len = replay.length, fi = Math.max(0, Math.min(len, Math.floor(rp.t))), frac = fi < len ? rp.t - fi : 0;
    rp.lo = MAX_BODIES; rp.hi = 0;
    const was = replay.cursor;
    replay.seek(fi, cur, touch);
    for (const i of rp.lerped) touch(i);
    rp.lerped.length = 0;
    if (frac > 0.002) replay.next(fi, (i, x, y, z, qx, qy, qz, qw) => {
      const c = i * 7, u = 1 - frac;
      P[i * 4] = cur[c] * u + x * frac; P[i * 4 + 1] = cur[c + 1] * u + y * frac; P[i * 4 + 2] = cur[c + 2] * u + z * frac;
      const s = cur[c + 3] * qx + cur[c + 4] * qy + cur[c + 5] * qz + cur[c + 6] * qw < 0 ? -frac : frac;
      let ax = cur[c + 3] * u + qx * s, ay = cur[c + 4] * u + qy * s, az = cur[c + 5] * u + qz * s, aw = cur[c + 6] * u + qw * s; const l = 1 / (Math.hypot(ax, ay, az, aw) || 1);
      Q[i * 4] = ax * l; Q[i * 4 + 1] = ay * l; Q[i * 4 + 2] = az * l; Q[i * 4 + 3] = aw * l;
      rp.lerped.push(i); if (i < rp.lo) rp.lo = i; if (i >= rp.hi) rp.hi = i + 1;
    });
    if (rp.hi > rp.lo) view.dirty(rp.lo, rp.hi);
    // sounds and dust for the steps just crossed, in whichever direction
    if (fi !== was) {
      const a = Math.min(was, fi), b = Math.max(was, fi), rate = rp.dir ? rp.speed : 1;
      for (let f = Math.max(a, b - 3); f < b; f++) { const fr = replay.frames[f]; if (fr && fr.ev) { sound.events(fr.ev, fr.ne, fr.heard, rate, listen); fx.events(fr.ev, fr.ne); } }
    }
    const fr = replay.frames[Math.min(len - 1, fi)];
    if (fr && fr.n) { const pts = []; replay.next(Math.min(len - 1, fi), (i, x, y, z) => { pts.push(x, y, z); }); trackFront(pts.length / 3, (a2, p) => { p[0] = pts[a2 * 3]; p[1] = pts[a2 * 3 + 1]; p[2] = pts[a2 * 3 + 2]; }); }
  }
  function advanceReplay(dt) {
    if (rp.dir) {
      rp.t += rp.dir * rp.speed * dt * 60;
      if (rp.t >= replay.length) { rp.t = replay.length; rp.dir = 0; sound.quiet(); ui(); } else if (rp.t <= 0) { rp.t = 0; rp.dir = 0; sound.quiet(); ui(); }
      poseReplay();
    }
    if (!scrubbing) $('scrub').value = replay.length ? Math.round(rp.t / replay.length * 1000) : 0;
    $('time').textContent = (rp.t / 60).toFixed(2) + ' s of ' + (replay.length / 60).toFixed(1);
  }

  // ---- interface ------------------------------------------------------------------------------------------------
  let toastT = 0;
  function toast(s) { const t = $('toast'); t.textContent = s; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2600); }
  function ui() {
    for (const b of $('scenes').children) b.classList.toggle('on', b.dataset.scene === sceneName);
    for (const b of $('tools').querySelectorAll('[data-tool]')) b.classList.toggle('on', b.dataset.tool === tool);
    for (const b of $('prefabs').children) b.classList.toggle('on', tool === 'stamp' && b.dataset.prefab === stampName);
    for (const b of $('replay').querySelectorAll('[data-speed]')) b.classList.toggle('on', Math.abs(+b.dataset.speed - rp.speed) < 1e-3);
    $('rev').classList.toggle('on', rp.dir < 0); $('fwd').classList.toggle('on', rp.dir > 0); $('pause').classList.toggle('on', rp.dir === 0);
    const g = $('go'); g.textContent = released ? 'RESET' : 'GO'; g.classList.toggle('reset', released);
    $('toReplay').disabled = !started; $('undo').disabled = !undo.length;
    $('nBodies').textContent = k.n.toLocaleString('en-US');
    if (!drawing) $('count').innerHTML = tool === 'stamp' ? `<b>${PREFABS[stampName].label}</b>: ${ghost.n} pieces &middot; <b>Q</b>/<b>E</b> turn` : tool === 'draw' ? 'Drag on the table to lay a run' : tool === 'delete' ? 'Click a thing to take it away' : tool === 'ball' ? 'Click where the ball should fall' : '';
    const K = (s) => `<kbd>${s}</kbd>`;
    $('hint').innerHTML = mode === 'replay'
      ? `${K('Space')} play / pause &middot; ${K('J')} backwards &middot; ${K('L')} forwards &middot; ${K(',')} ${K('.')} slower / faster &middot; ${K('C')} camera &middot; drag to look around &middot; ${K('R')} back to live`
      : `drag to orbit &middot; ${K('Shift')}-drag or right-drag to pan &middot; wheel to zoom &middot; click a piece to flick it &middot; ${K('Space')} go &middot; ${K('R')} replay &middot; ${K('C')} camera &middot; ${K('Z')} undo &middot; ${K('M')} mute`;
  }
  for (const name in SCENES) { const b = document.createElement('button'); b.dataset.scene = name; b.innerHTML = `${SCENES[name].label}<i>${SCENES[name].blurb}</i>`; b.onclick = () => loadScene(name); $('scenes').appendChild(b); }
  for (const name in PREFABS) { const b = document.createElement('button'); b.dataset.prefab = name; b.textContent = PREFABS[name].label; b.onclick = () => { if (mode === 'replay') leaveReplay(); setTool('stamp', name); }; $('prefabs').appendChild(b); }
  for (const b of $('tools').querySelectorAll('[data-tool]')) b.onclick = () => { if (mode === 'replay') leaveReplay(); setTool(b.dataset.tool); };
  $('undo').onclick = undoLast;
  $('go').onclick = () => { sound.start(); if (released) reset(); else go(); };
  $('toReplay').onclick = () => enterReplay(0, 0.2, 1);
  const cycleCam = () => setCam(CAMS[(CAMS.indexOf(orbit.mode) + 1) % CAMS.length]);
  $('cam').onclick = cycleCam; $('cam2').onclick = cycleCam;
  $('rev').onclick = () => { rp.dir = -1; if (rp.t <= 0) rp.t = replay.length; ui(); };
  $('fwd').onclick = () => { rp.dir = 1; if (rp.t >= replay.length) rp.t = 0; ui(); };
  $('pause').onclick = () => { rp.dir = 0; sound.quiet(); ui(); };
  for (const b of $('replay').querySelectorAll('[data-speed]')) b.onclick = () => { rp.speed = +b.dataset.speed; ui(); };
  let scrubbing = false;
  $('scrub').addEventListener('input', (e) => { scrubbing = true; rp.dir = 0; rp.t = e.target.value / 1000 * replay.length; poseReplay(); ui(); });
  $('scrub').addEventListener('change', () => { scrubbing = false; });
  $('live').onclick = () => leaveReplay();
  $('reset2').onclick = reset;
  $('quality').onchange = (e) => { view.setQuality(e.target.value); e.target.blur(); };
  const setMute = (m) => { sound.setMuted(m); $('mute').textContent = m ? 'Sound off' : 'Sound on'; };
  $('mute').onclick = () => { sound.start(); setMute(!sound.muted); };
  const SPEEDS = [0.05, 0.1, 0.2, 0.5, 1];
  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const key = e.key.toLowerCase();
    if (titleEl && !titleEl.classList.contains('gone')) { if (key === 'enter' || key === ' ') begin(); return; }
    if (key === ' ') { e.preventDefault(); if (mode === 'replay') { if (rp.dir) rp.dir = 0; else { rp.dir = 1; if (rp.t >= replay.length) rp.t = 0; } ui(); } else if (released) reset(); else go(); }
    else if (key === 'r') { if (mode === 'replay') leaveReplay(); else enterReplay(0, 0.2, 1); }
    else if (key === 'q') { stampYaw += Math.PI / 12; if (hover) ghostAt(hover[0], hover[1]); }
    else if (key === 'e') { stampYaw -= Math.PI / 12; if (hover) ghostAt(hover[0], hover[1]); }
    else if (key === 'm') setMute(!sound.muted);
    else if (key === 'c') cycleCam();
    else if (key === 'z') undoLast();
    else if (key === 'x') setTool('delete');
    else if (key === '1' || key === 'escape') setTool('flick');
    else if (key === '2') setTool('ball');
    else if (key === '3') setTool('draw');
    else if (key === 'h') document.body.classList.toggle('clean');
    else if (key === 'backspace') reset();
    else if (mode === 'replay' && key === 'j') $('rev').onclick();
    else if (mode === 'replay' && key === 'l') $('fwd').onclick();
    else if (mode === 'replay' && key === 'k') $('pause').onclick();
    else if (mode === 'replay' && (key === ',' || key === '.')) { const a = SPEEDS.findIndex((s) => Math.abs(s - rp.speed) < 1e-3); rp.speed = SPEEDS[Math.max(0, Math.min(4, a + (key === '.' ? 1 : -1)))]; ui(); }
  });
  window.addEventListener('resize', () => view.resize());

  // ---- the loop -------------------------------------------------------------------------------------------------
  function update(dt) {
    if (mode === 'replay') advanceReplay(dt);
    ropes();
    fx.update(mode === 'replay' ? dt * Math.abs(rp.dir) * rp.speed : dt);
    updateCamera(dt);
  }
  let last = performance.now(), acc = 0, hudT = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    if (manual) { last = now; return; }
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000)); last = now;
    fps += (1 / dt - fps) * 0.05;
    if (rp.want && pending === 0) enterReplay(...rp.want);
    if (mode === 'live' && !rp.want) { acc = Math.min(2.5, acc + dt * 60); while (acc >= 1 && pending < 2) { acc -= 1; pending++; post({ type: 'step', id: 0 }); } if (pending >= 2) acc = Math.min(acc, 1); }
    update(dt);
    view.render();
    if ((hudT += dt) > 0.25) { hudT = 0; $('nAwake').textContent = stats.moving.toLocaleString('en-US'); $('nWorld').textContent = stats.world.toLocaleString('en-US'); $('fps').textContent = Math.round(fps); $('phys').textContent = physMs.toFixed(1); }
  }

  // ---- hooks ----------------------------------------------------------------------------------------------------
  const gpu = () => device.queue.onSubmittedWorkDone();
  window.__shot = async () => {
    update(0); view.render();
    const c = document.createElement('canvas'); c.width = 960; c.height = 540;
    const sw = canvas.width, sh = canvas.height, s = Math.max(960 / sw, 540 / sh), w = 960 / s, h = 540 / s;
    c.getContext('2d').drawImage(canvas, (sw - w) / 2, (sh - h) / 2, w, h, 0, 0, 960, 540);
    return new Promise((res) => c.toBlob(res, 'image/jpeg', 0.92));
  };
  const flushWorker = async () => { while (pending > 0) await new Promise((r) => setTimeout(r, 2)); };
  window.__dbg = {
    view, k, orbit, tape: replay, rp, front, sound,
    async run(seconds = 1) {
      manual = true; await flushWorker();
      const n = Math.round(seconds * 60);
      for (let s = 0; s < n; s++) {
        if (rp.want) enterReplay(...rp.want);
        if (mode === 'live') await stepAsync();
        update(1 / 60); view.render();
        if (s % 8 === 7) await gpu();
      }
      await gpu(); manual = false;
      return this.counts();
    },
    async info() {
      manual = true; await flushWorker(); await gpu();
      let best = 1e9;
      for (let r = 0; r < 24; r++) { const t = performance.now(); update(0); view.render(); await gpu(); best = Math.min(best, performance.now() - t); }
      const d0 = renderer.info.render.drawCalls, t0 = renderer.info.render.triangles; view.render(); const draws = renderer.info.render.drawCalls - d0, tris = renderer.info.render.triangles - t0;
      manual = false;
      return { scene: sceneName, mode, started, released, bodies: k.n, items: k.items.length, ...stats, physicsMs: +physMs.toFixed(2), renderMs: +best.toFixed(2), replayFrames: replay.length, replayRecords: replay.count, replayAt: +(rp.t / 60).toFixed(2), camera: orbit.mode, tool, quality: view.quality, canvas: [canvas.width, canvas.height], draws, tris };
    },
    async scene(name) { loadScene(name); await flushWorker(); update(0); view.render(); await gpu(); return this.counts(); },
    go() { return go(); },
    reset() { reset(); },
    counts() { const r = { total: k.n, awake: stats.awake, moving: stats.moving, inSolver: stats.world, physicsMs: +(stats.ms || 0).toFixed(2), replayFrames: replay.length, peakMs: +peak.ms.toFixed(1), peakAwake: peak.awake, peakInSolver: peak.world, breaks: peak.breaks }; peak.ms = peak.awake = peak.world = 0; return r; },
    replay(t = 0, speed = 0.2) { if (t === null || t === false) { leaveReplay(); return true; } manual = true; const ok = enterReplay(t, Math.abs(speed) || 0.2, speed < 0 ? -1 : speed === 0 ? 0 : 1); manual = false; return ok; },
    camera(a) {
      if (typeof a === 'string') { setCam(a); return a; }
      setCam('free'); const g = orbit.goal;
      if (a) { if (a.target) g.target.set(...a.target); if (a.dist) g.dist = a.dist; if (a.az !== undefined) g.az = a.az; if (a.el !== undefined) g.el = a.el; snapCamera(); }
      return { target: g.target.toArray(), dist: g.dist, az: g.az, el: g.el };
    },
    tool(t, name) { setTool(t, name); }, stamp(name, x, z, yaw = 0) { setTool('stamp', name); stampYaw = yaw; stamp(x, z); setTool('flick'); return k.n; },
    draw(pts) { drawing = pts; const n = drawSpots().length; commitDraw(); return n; },
    flickAt(i, dv) { ensureStarted(); post({ type: 'push', i, dv: dv || [2.4, 0, 0], at: null }); },
    dropBall(x, z, y = 0) { dropBall(x, y, z); }, undo: undoLast, pick(cx, cy) { setRay(cx, cy); return pick(); },
    // an n-high column of cubes, every one of them kept awake in the solver for five seconds: how far did any of them move?
    async towerTest(n = 30, seconds = 5) {
      await flushWorker(); leaveReplay(true);
      k.clear(); view.clearBodies(); itemById.clear(); deadBody.fill(0); undo = []; sceneInfo = { pushes: [] }; sceneName = 'test';
      k.begin('stack'); PREFABS.stack.build(k, { n, exact: true, flags: FLAG.NOSLEEP }); addItemToView(k.end()); syncWorker();
      started = false; released = false; replay.clear();
      orbit.goal.target.set(0, n * 0.25, 0); orbit.goal.dist = 8 + n * 0.75; orbit.goal.az = 0.6; orbit.goal.el = 0.25; snapCamera(); setCam('free'); ui();
      const r = await new Promise((res) => { const id = msgId++; waiters.set(id, res); post({ type: 'settle', id, first: 0, count: n, steps: Math.round(seconds * 60) }); });
      await stepAsync(); update(0); view.render();
      return { n, seconds, maxDrift: +r.drift.max.toFixed(4), lateral: +r.drift.lateral.toFixed(4), vertical: +r.drift.vertical.toFixed(4), units: '1 = 10 cm; a cube is 0.5 across', msPerStep: +r.ms.toFixed(2) };
    },
    // n loose cubes dropped in a heap, none allowed to sleep: what one physics step costs with that many active
    async stress(n = 5000, steps = 90) {
      await flushWorker(); leaveReplay(true);
      k.clear(); view.clearBodies(); itemById.clear(); deadBody.fill(0); undo = []; sceneInfo = { pushes: [] }; sceneName = 'stress';
      const side = Math.ceil(Math.sqrt(n / 6));
      k.begin('heap'); for (let i = 0; i < n; i++) { const l = (i / (side * side)) | 0, r = i % (side * side); k.box(0.25, 0.25, 0.25, (r % side - side / 2) * 0.62 + (l & 1) * 0.2, 0.4 + l * 0.75, (((r / side) | 0) - side / 2) * 0.62 + (l & 1) * 0.2, { color: PAINT[i % 6], flags: FLAG.NOSLEEP }); }
      addItemToView(k.end()); syncWorker(); started = false; released = false; replay.clear();
      orbit.goal.target.set(0, 2, 0); orbit.goal.dist = 12 + side * 1.1; orbit.goal.az = 0.6; orbit.goal.el = 0.5; snapCamera(); ui();
      const r = await new Promise((res) => { const id = msgId++; waiters.set(id, res); post({ type: 'settle', id, first: 0, count: n, steps, skip: 20 }); });
      for (let s = 0; s < 2; s++) await stepAsync();
      update(0); view.render();
      return { bodies: n, steps, msPerStep: +r.ms.toFixed(2), awakeAtEnd: r.awake, awakePeak: r.peak };
    },
  };

  // ---- start ----------------------------------------------------------------------------------------------------
  function begin() { if (titleEl.classList.contains('failed')) return; titleEl.classList.add('gone'); document.body.classList.remove('intro'); sound.start(); }
  titleEl.addEventListener('click', begin);
  await whenReady;
  loadScene(params.get('scene') || 'bloom');
  setTool('flick');
  update(0); view.render();
  titleEl.classList.add('ready');
  if (params.has('skip')) { titleEl.style.display = 'none'; titleEl.classList.add('gone'); document.body.classList.remove('intro'); }
  requestAnimationFrame(frame);
}

boot().catch((e) => { console.error(e); fail('Something went wrong while starting: ' + (e && e.message ? e.message : e)); });
