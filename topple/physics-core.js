// Topple: the physics, as a class that runs anywhere Rapier does (the worker wraps it).
//
// Rapier 3D does the solving. Around it sits a pager: a body only exists in the Rapier world while
// something is moving near it. A table can hold a hundred thousand standing dominoes and the solver
// only ever sees the few thousand around the wave fronts; fallen dominoes are frozen in place and
// handed back out again once the wave has moved on. Breakable things are compound bodies of
// pre-cut convex cells that come apart around the point of impact.

import { GRAVITY, STRIDE, MAX_BODIES, TABLE, SHAPE, FLAG, MATERIALS } from './materials.js';

const CS = 1.25, GN = 96, GH = GN / 2;                    // paging cell size, grid cells per side
const OUT = 0, LIVE = 1, FROZEN = 2, FROZEN_OUT = 3, DEAD = 4, MEMBER = 5;
const DT = 1 / 60;
const EV = 8, MAX_EV = 64;                               // floats per event, events reported per step

const cellOf = (x, z) => {
  let cx = Math.floor(x / CS) + GH, cz = Math.floor(z / CS) + GH;
  cx = cx < 0 ? 0 : cx >= GN ? GN - 1 : cx; cz = cz < 0 ? 0 : cz >= GN ? GN - 1 : cz;
  return cz * GN + cx;
};

export class Sim {
  constructor(R) {
    this.R = R;
    this.D = new Float32Array(MAX_BODIES * STRIDE);
    this.P = new Float32Array(MAX_BODIES * 7);            // where each body is now
    this.st = new Uint8Array(MAX_BODIES);
    this.entOf = new Array(MAX_BODIES);                   // body index -> entity that carries it
    this.groupOf = new Array(MAX_BODIES);                 // shard index -> its fracture group
    this.sc = new Float32Array(4);
    this.sc2 = new Float32Array(4);
    this.handles = new Float64Array(MAX_BODIES);
    this.outIdx = new Uint32Array(MAX_BODIES);
    this.outXf = new Float32Array(MAX_BODIES * 7);
    this.evBuf = new Float32Array(MAX_EV * EV);
    this.params = { iterations: 16, frequency: 240 };
    this.clear();
  }

  clear() {
    this.n = 0;
    this.items = new Map();
    this.cellDom = new Array(GN * GN).fill(null);
    this.cellItems = new Array(GN * GN).fill(null);
    this.st.fill(0);
    this.entOf.fill(undefined); this.groupOf.fill(undefined);
    this.makeWorld();
  }

  makeWorld() {
    const R = this.R;
    if (this.world) { this.world.free(); this.eq.free(); }
    const w = this.world = new R.World({ x: 0, y: -GRAVITY, z: 0 });
    w.timestep = DT;
    w.numSolverIterations = this.params.iterations;
    const ip = w.integrationParameters;
    ip.contact_natural_frequency = this.params.frequency;
    ip.normalizedAllowedLinearError = 0.002;
    ip.normalizedPredictionDistance = 0.0213;                   // (two parallel faces exactly this far apart upset the solver, so not a round number)
    this.eq = new R.EventQueue(true);
    this.floor = w.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(0, -1, 0));
    w.createCollider(R.ColliderDesc.cuboid(TABLE, 1, TABLE).setFriction(0.8).setRestitution(0.1)
      .setFrictionCombineRule(R.CoefficientCombineRule.Max), this.floor);
    this.ents = new Map();
    this.colEnt = new Map();
    this.colMem = new Map();
    this.hot = new Int32Array(GN * GN).fill(-100000);
    this.hotD = new Int32Array(GN * GN).fill(-100000);
    this.loaded = new Uint8Array(GN * GN);
    this.loadedList = [];
    this.step = 0; this.sweep = 0; this.fresh = [];
    this.released = false;
    this.stats = { world: 0, awake: 0, moving: 0, ms: 0 };
    for (const it of this.items.values()) { it.loaded = false; for (const g of it.groups) g.whole = true; }
  }

  // ---- describing the build ---------------------------------------------------------------------------

  add(first, count, data, items) {
    const { D, P, st } = this;
    D.set(data.subarray(0, count * STRIDE), first * STRIDE);
    for (let k = 0; k < count; k++) {
      const i = first + k, o = i * STRIDE;
      for (let j = 0; j < 7; j++) P[i * 7 + j] = D[o + 4 + j];
      st[i] = OUT; this.entOf[i] = undefined; this.groupOf[i] = undefined;
      if (D[o + 12] & FLAG.DOMINO) {
        const c = cellOf(D[o + 4], D[o + 6]);
        (this.cellDom[c] || (this.cellDom[c] = [])).push(i);
      }
    }
    this.n = Math.max(this.n, first + count);
    for (const src of items || []) {
      const it = { id: src.id, first: src.first, count: src.count, joints: src.joints || [], groups: [], loaded: false, dead: false, held: false, unit: false };
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
      for (let i = it.first; i < it.first + it.count; i++) {
        const o = i * STRIDE, f = D[o + 12];
        if (f & FLAG.HELD) it.held = true;
        if (f & FLAG.DOMINO) continue;
        it.unit = true;
        const r = Math.max(D[o + 1], D[o + 2], D[o + 3]) * 1.5 + 0.5;
        x0 = Math.min(x0, D[o + 4] - r); x1 = Math.max(x1, D[o + 4] + r); z0 = Math.min(z0, D[o + 6] - r); z1 = Math.max(z1, D[o + 6] + r);
      }
      if (it.unit) {
        const a = cellOf(x0, z0), b = cellOf(x1, z1);
        for (let cz = Math.floor(a / GN); cz <= Math.floor(b / GN); cz++) for (let cx = a % GN; cx <= b % GN; cx++) {
          const c = cz * GN + cx; (this.cellItems[c] || (this.cellItems[c] = [])).push(it);
        }
      }
      for (const gs of src.groups || []) {
        const g = { first: gs.first, count: gs.count, mat: gs.mat, hulls: gs.hulls, adj: gs.adj, item: it, whole: true, local: new Float32Array(gs.count * 3), grain: 0.3, origin: [0, 0, 0], quat: [0, 0, 0, 1] };
        let ox = 0, oy = 0, oz = 0;
        for (let m = 0; m < g.count; m++) { const p = (g.first + m) * 7; ox += P[p]; oy += P[p + 1]; oz += P[p + 2]; }
        ox /= g.count; oy /= g.count; oz /= g.count;
        const q = [P[g.first * 7 + 3], P[g.first * 7 + 4], P[g.first * 7 + 5], P[g.first * 7 + 6]];
        g.origin = [ox, oy, oz]; g.quat = q;
        for (let m = 0; m < g.count; m++) {
          const p = (g.first + m) * 7;
          rotInv(q, P[p] - ox, P[p + 1] - oy, P[p + 2] - oz, g.local, m * 3);
          this.groupOf[g.first + m] = g;
        }
        let acc = 0, cnt = 0;                                // typical distance between neighbouring cells
        for (let m = 0; m < g.count; m++) for (const k of g.adj[m]) { acc += Math.hypot(g.local[m * 3] - g.local[k * 3], g.local[m * 3 + 1] - g.local[k * 3 + 1], g.local[m * 3 + 2] - g.local[k * 3 + 2]); cnt++; }
        g.grain = cnt ? acc / cnt : 0.3;
        it.groups.push(g);
      }
      this.items.set(it.id, it);
    }
  }

  removeItem(id) {
    const it = this.items.get(id); if (!it) return;
    it.dead = true;
    for (const e of [...this.ents.values()]) if (e.item === id) this.removeEnt(e);
    for (let i = it.first; i < it.first + it.count; i++) this.st[i] = DEAD;
  }

  truncate(n) {                                             // drop everything added after body n (dropped balls)
    for (const it of [...this.items.values()]) if (it.first >= n) { this.removeItem(it.id); this.items.delete(it.id); }
    for (let c = 0; c < GN * GN; c++) {
      if (this.cellItems[c]) this.cellItems[c] = this.cellItems[c].filter((it) => it.first < n);
      if (this.cellDom[c]) this.cellDom[c] = this.cellDom[c].filter((i) => i < n);
    }
    this.n = Math.min(this.n, n);
  }

  restore() {                                               // back to the build as it was placed
    const { D, P, st } = this;
    for (let i = 0; i < this.n; i++) {
      for (let j = 0; j < 7; j++) P[i * 7 + j] = D[i * STRIDE + 4 + j];
      if (st[i] !== DEAD || !this.items.get(D[i * STRIDE + 13])?.dead) st[i] = OUT;
      this.entOf[i] = undefined;
    }
    this.makeWorld();
  }

  // ---- bodies in and out of the solver ----------------------------------------------------------------

  colliderFor(i, o) {
    const R = this.R, D = this.D, shape = D[o];
    if (shape === SHAPE.BALL) return R.ColliderDesc.ball(D[o + 1]);
    if (shape === SHAPE.CYL) return R.ColliderDesc.cylinder(D[o + 2], D[o + 1]);
    if (shape === SHAPE.SHARD) { const g = this.groupOf[i]; return R.ColliderDesc.convexHull(g.hulls[i - g.first]) || R.ColliderDesc.ball(0.05); }
    return R.ColliderDesc.cuboid(D[o + 1], D[o + 2], D[o + 3]);
  }

  spawn(i, frozen) {
    const R = this.R, D = this.D, P = this.P, o = i * STRIDE, p = i * 7;
    const flags = D[o + 12], mat = MATERIALS[D[o + 11]];
    const isHeld = !!(flags & FLAG.HELD), held = isHeld && !this.released, fixed = !!(flags & FLAG.FIXED);
    const bd = (fixed || held || frozen ? R.RigidBodyDesc.fixed() : R.RigidBodyDesc.dynamic())
      .setTranslation(P[p], P[p + 1], P[p + 2]).setRotation({ x: P[p + 3], y: P[p + 4], z: P[p + 5], w: P[p + 6] });
    if (flags & FLAG.NOSLEEP) bd.setCanSleep(false);
    if (D[o] === SHAPE.BALL) { if (D[o + 1] >= 0.4) bd.setCcdEnabled(true); else bd.setAngularDamping(0.5).setLinearDamping(0.08); }   // marbles: a little rolling resistance, or a heap of them never rests
    this.nSpawn = (this.nSpawn | 0) + 1;
    const b = this.world.createRigidBody(bd);
    const cd = this.colliderFor(i, o).setDensity(mat.density * (D[o + 14] || 1)).setFriction(mat.friction).setRestitution(mat.restitution)
      .setActiveEvents(R.ActiveEvents.COLLISION_EVENTS);
    const c = this.world.createCollider(cd, b);
    const e = { b, h: b.handle, i, g: null, members: null, cols: [c.handle], item: D[o + 13], dom: !!(flags & FLAG.DOMINO), fixed, held: !!held, frozen: !!frozen,
      slow: 0, vx: 0, vy: 0, vz: 0, sp: 0, mat: D[o + 11], size: Math.max(D[o + 1], D[o + 2], D[o + 3]), mass: b.mass() || 1 };
    this.ents.set(e.h, e); this.colEnt.set(c.handle, e); this.entOf[i] = e;
    this.st[i] = frozen ? FROZEN : LIVE;
    if (e.dom && !frozen) this.fresh.push(e);                // (only dominoes: anything stacked that is put to sleep by hand loses its footing when woken)
    return e;
  }

  spawnGroup(g, members, pos, quat, lv, av) {
    const R = this.R, P = this.P, mat = MATERIALS[g.mat];
    const bd = R.RigidBodyDesc.dynamic().setTranslation(pos[0], pos[1], pos[2]).setRotation({ x: quat[0], y: quat[1], z: quat[2], w: quat[3] });
    if (lv) bd.setLinvel(lv.x, lv.y, lv.z).setAngvel(av); else bd.setAngularDamping(0.6).setLinearDamping(0.1);
    const b = this.world.createRigidBody(bd);
    const e = { b, h: b.handle, i: -1, g, members, cols: [], item: g.item.id, dom: false, fixed: false, held: false, frozen: false,
      slow: 0, vx: 0, vy: 0, vz: 0, sp: 0, mat: g.mat, size: g.grain, mass: 1 };
    const cs = [];
    for (const m of members) {
      const cd = (R.ColliderDesc.convexHull(g.hulls[m]) || R.ColliderDesc.ball(0.05))
        .setTranslation(g.local[m * 3], g.local[m * 3 + 1], g.local[m * 3 + 2])
        .setDensity(mat.density * (this.D[(g.first + m) * STRIDE + 14] || 1)).setFriction(mat.friction).setRestitution(mat.restitution)
        .setActiveEvents(R.ActiveEvents.COLLISION_EVENTS | R.ActiveEvents.CONTACT_FORCE_EVENTS);
      const c = this.world.createCollider(cd, b);
      cs.push(c); e.cols.push(c.handle);
      this.colEnt.set(c.handle, e); this.colMem.set(c.handle, m);
      this.st[g.first + m] = MEMBER; this.entOf[g.first + m] = e;
    }
    e.mass = b.mass() || 1;
    const th = e.mass * GRAVITY * 0.3;                       // low enough that a marble arriving fast is heard about
    for (const c of cs) c.setContactForceEventThreshold(th);
    this.ents.set(e.h, e);
    return e;
  }

  removeEnt(e) {
    for (const c of e.cols) { this.colEnt.delete(c); this.colMem.delete(c); }
    this.ents.delete(e.h);
    this.world.removeRigidBody(e.b);
    if (e.i >= 0) this.entOf[e.i] = undefined;
    else for (const m of e.members) this.entOf[e.g.first + m] = undefined;
  }

  loadItem(it) {
    if (it.loaded || it.dead) return;
    it.loaded = true;
    const { D, st } = this, R = this.R;
    for (let i = it.first; i < it.first + it.count; i++) {
      const o = i * STRIDE;
      if ((D[o + 12] & (FLAG.DOMINO | FLAG.GHOST)) || D[o] === SHAPE.SHARD || st[i] !== OUT) continue;
      this.spawn(i, false);
    }
    for (const g of it.groups) if (g.whole && st[g.first] === OUT) {
      const all = new Int32Array(g.count); for (let m = 0; m < g.count; m++) all[m] = m;
      this.spawnGroup(g, all, g.origin, g.quat);
    }
    for (const j of it.joints) {
      const eb = this.entOf[j.b]; if (!eb) continue;
      const ea = j.a >= 0 ? this.entOf[j.a] : null, ba = ea ? ea.b : this.floor;
      const pa = ea ? { x: j.pa[0], y: j.pa[1], z: j.pa[2] } : { x: j.pa[0], y: j.pa[1] + 1, z: j.pa[2] };
      const pb = { x: j.pb[0], y: j.pb[1], z: j.pb[2] };
      const ax = { x: j.axis?.[0], y: j.axis?.[1], z: j.axis?.[2] }, axA = j.axisA ? { x: j.axisA[0], y: j.axisA[1], z: j.axisA[2] } : ax;
      const jd = j.type === 'rope' ? R.JointData.rope(j.len, pa, pb) : R.JointData.revoluteWithAxes(pa, pb, axA, ax);
      if (j.type === 'rope') eb.b.setLinearDamping(0.1);       // so that a pendulum comes to rest in the end
      this.world.createImpulseJoint(jd, ba, eb.b, false);
    }
  }

  loadCell(c) {
    if (this.loaded[c]) return;
    this.loaded[c] = 1; this.loadedList.push(c);
    const doms = this.cellDom[c], st = this.st;
    if (doms) for (const i of doms) { if (st[i] === OUT) this.spawn(i, false); else if (st[i] === FROZEN_OUT) this.spawn(i, true); }
    const its = this.cellItems[c];
    if (its) for (const it of its) this.loadItem(it);
  }

  unloadCell(c) {
    const doms = this.cellDom[c], { st, P, D } = this;
    if (doms) {
      for (const i of doms) if (st[i] === LIVE) { const e = this.entOf[i]; if (!(e.slow > 10 || e.b.isSleeping())) return false; }   // all or nothing
      for (const i of doms) {
        const s = st[i]; if (s !== LIVE && s !== FROZEN) continue;
        const e = this.entOf[i], p = i * 7, o = i * STRIDE;
        if (Math.abs(P[p] - D[o + 4]) + Math.abs(P[p + 2] - D[o + 6]) > 1.5) continue;   // wandered off: it stays in the world
        const down = 1 - 2 * (P[p + 3] * P[p + 3] + P[p + 5] * P[p + 5]) < 0.8;
        this.removeEnt(e);
        st[i] = down || s === FROZEN ? FROZEN_OUT : OUT;
      }
    }
    this.loaded[c] = 0;
    return true;
  }

  wakeAround(x, z) {                                       // make sure whatever stands here is in the world
    const c = cellOf(x, z), cx = c % GN, cz = (c / GN) | 0;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const x2 = cx + dx, z2 = cz + dz; if (x2 < 0 || z2 < 0 || x2 >= GN || z2 >= GN) continue;
      const k = z2 * GN + x2; this.hotD[k] = this.step; this.loadCell(k);
    }
  }

  loadAll() { for (const it of this.items.values()) this.loadItem(it); for (let c = 0; c < GN * GN; c++) if (this.cellDom[c]) { this.hotD[c] = this.step + 100000; this.loadCell(c); } }

  // ---- pushing things ---------------------------------------------------------------------------------

  entFor(i) {
    const p = i * 7; if (this.st[i] === DEAD) return null;
    this.wakeAround(this.P[p], this.P[p + 2]);
    const it = this.items.get(this.D[i * STRIDE + 13]); if (it) this.loadItem(it);
    const e = this.entOf[i]; if (!e) return null;
    if (e.frozen) this.unfreeze(e);
    return e;
  }

  // dv is a change of velocity: the impulse is scaled by the body's own mass so a flick always reads the same
  push(i, dv, point) {
    const e = this.entFor(i); if (!e || e.fixed || e.held) return false;
    e.pushed = true;
    const m = e.b.mass(), J = { x: dv[0] * m, y: dv[1] * m, z: dv[2] * m };
    if (point) e.b.applyImpulseAtPoint(J, { x: point[0], y: point[1], z: point[2] }, true); else e.b.applyImpulse(J, true);
    return true;
  }

  go(pushes) {
    const R = this.R;
    this.released = true;
    for (const it of this.items.values()) if (it.held && !it.dead) {
      this.loadItem(it);
      for (let i = it.first; i < it.first + it.count; i++) { const e = this.entOf[i]; if (e && e.held) { e.held = false; e.pushed = true; e.b.setBodyType(R.RigidBodyType.Dynamic, true); } }
    }
    for (const p of pushes || []) this.push(p.i, p.dv, p.at);
  }

  freeze(e) { e.b.setBodyType(this.R.RigidBodyType.Fixed, false); e.frozen = true; this.st[e.i] = FROZEN; e.vx = e.vy = e.vz = e.sp = 0; }
  unfreeze(e) { e.b.setBodyType(this.R.RigidBodyType.Dynamic, true); e.frozen = false; e.slow = -40; this.st[e.i] = LIVE; }

  // ---- breaking ---------------------------------------------------------------------------------------

  shatter(e, hit, dv) {
    const g = e.g, mat = MATERIALS[g.mat], L = g.local, members = e.members;
    if (!members || members.length < 2) return 0;
    const b = e.b, t = b.translation(), q = b.rotation(), lv = b.linvel(), av = b.angvel();
    const pos = [t.x, t.y, t.z], quat = [q.x, q.y, q.z, q.w];
    const k = Math.min(3, Math.max(1, dv / mat.breakSpeed));
    const r = g.grain * mat.spread * (0.55 + 0.45 * k), r2 = r * r;
    const hx = L[hit * 3], hy = L[hit * 3 + 1], hz = L[hit * 3 + 2];
    const free = [], rest = new Set();
    for (const m of members) {
      const d2 = (L[m * 3] - hx) ** 2 + (L[m * 3 + 1] - hy) ** 2 + (L[m * 3 + 2] - hz) ** 2;
      if (m === hit || d2 < r2) free.push(m); else rest.add(m);
    }
    this.removeEnt(e);
    g.whole = false;
    const w = [0, 0, 0], hw = [0, 0, 0];
    rot(quat, hx, hy, hz, hw, 0);
    const kick = Math.min(14, dv * 0.5);
    for (const m of free) {
      const i = g.first + m;
      rot(quat, L[m * 3], L[m * 3 + 1], L[m * 3 + 2], w, 0);
      const p = i * 7; this.P[p] = pos[0] + w[0]; this.P[p + 1] = pos[1] + w[1]; this.P[p + 2] = pos[2] + w[2];
      this.P[p + 3] = quat[0]; this.P[p + 4] = quat[1]; this.P[p + 5] = quat[2]; this.P[p + 6] = quat[3];
      this.st[i] = OUT;
      const s = this.spawn(i, false);
      let dx = w[0] - hw[0], dy = w[1] - hw[1], dz = w[2] - hw[2]; const dl = Math.hypot(dx, dy, dz) + 0.05;
      const kk = kick * (0.4 + Math.random() * 0.8) / dl;
      s.b.setLinvel({ x: lv.x + av.y * w[2] - av.z * w[1] + dx * kk + (Math.random() - 0.5) * kick * 0.5, y: lv.y + av.z * w[0] - av.x * w[2] + dy * kk + Math.random() * kick * 0.4, z: lv.z + av.x * w[1] - av.y * w[0] + dz * kk + (Math.random() - 0.5) * kick * 0.5 }, true);
      s.b.setAngvel({ x: av.x + (Math.random() - 0.5) * kick * 2, y: av.y + (Math.random() - 0.5) * kick * 2, z: av.z + (Math.random() - 0.5) * kick * 2 }, true);
    }
    while (rest.size) {                                      // what is left falls into connected pieces
      const seed = rest.values().next().value, comp = [seed]; rest.delete(seed);
      for (let k2 = 0; k2 < comp.length; k2++) for (const nb of g.adj[comp[k2]]) if (rest.has(nb)) { rest.delete(nb); comp.push(nb); }
      if (comp.length === 1) {
        const m = comp[0], i = g.first + m;
        rot(quat, L[m * 3], L[m * 3 + 1], L[m * 3 + 2], w, 0);
        const p = i * 7; this.P[p] = pos[0] + w[0]; this.P[p + 1] = pos[1] + w[1]; this.P[p + 2] = pos[2] + w[2];
        this.P[p + 3] = quat[0]; this.P[p + 4] = quat[1]; this.P[p + 5] = quat[2]; this.P[p + 6] = quat[3];
        this.st[i] = OUT;
        const s = this.spawn(i, false);
        s.b.setLinvel({ x: lv.x + av.y * w[2] - av.z * w[1], y: lv.y + av.z * w[0] - av.x * w[2], z: lv.z + av.x * w[1] - av.y * w[0] }, true); s.b.setAngvel(av, true);
      } else this.spawnGroup(g, Int32Array.from(comp), pos, quat, lv, av);
    }
    return free.length;
  }

  // ---- one step ---------------------------------------------------------------------------------------

  // returns { n, idx, xf, ne, ev } where idx/xf are views that stay valid until the next step
  tick() {
    const t0 = performance.now();
    const { world, P, D, st, sc, sc2, ents, handles, outIdx, outXf, hot } = this, raw = world.bodies.raw, R = this.R;
    const step = ++this.step;
    world.step(this.eq);
    const t1 = performance.now();

    if (this.fresh.length) {                                  // bodies paged in a moment ago go back to sleep, as they were placed
      const keep = [], delay = this.sleepDelay ?? 1;
      for (const e of this.fresh) {
        if (ents.get(e.h) !== e || e.pushed || this.noFreshSleep) continue;
        e.born = (e.born | 0) + 1;
        if (e.born >= delay) e.b.sleep(); else keep.push(e);
      }
      this.fresh = keep;
    }
    let nh = 0;
    world.islands.forEachActiveRigidBodyHandle((h) => { handles[nh++] = h; });
    let n = 0, awake = 0, moving = 0;
    const freezeList = [], killList = [];
    for (let a = 0; a < nh; a++) {
      const e = ents.get(handles[a]);
      if (!e || e.frozen || e.fixed || e.held) continue;
      awake++;
      raw.rbTranslation(e.h, sc); raw.rbRotation(e.h, sc2);
      const x = sc[0], y = sc[1], z = sc[2];
      if (e.i >= 0) {
        const i = e.i, p = i * 7;
        const dx = x - P[p], dy = y - P[p + 1], dz = z - P[p + 2];
        const d2 = dx * dx + dy * dy + dz * dz;
        const dot = sc2[0] * P[p + 3] + sc2[1] * P[p + 4] + sc2[2] * P[p + 5] + sc2[3] * P[p + 6], rd = 1 - dot * dot;
        if (d2 > 2e-8 || rd > 2e-9) {
          P[p] = x; P[p + 1] = y; P[p + 2] = z; P[p + 3] = sc2[0]; P[p + 4] = sc2[1]; P[p + 5] = sc2[2]; P[p + 6] = sc2[3];
          outIdx[n] = i; const q = n * 7; n++;
          outXf[q] = x; outXf[q + 1] = y; outXf[q + 2] = z; outXf[q + 3] = sc2[0]; outXf[q + 4] = sc2[1]; outXf[q + 5] = sc2[2]; outXf[q + 6] = sc2[3];
        }
        e.vx = dx * 60; e.vy = dy * 60; e.vz = dz * 60; e.sp = Math.sqrt(d2) * 60 + Math.sqrt(Math.max(0, rd)) * 120 * e.size;
        if (d2 > 4e-6 || rd > 4e-6) { moving++; e.slow = e.slow < 0 ? e.slow + 1 : 0; hot[cellOf(x + dx * 12, z + dz * 12)] = step; hot[cellOf(x, z)] = step; }
        else if (++e.slow > 12 && e.dom && 1 - 2 * (sc2[0] * sc2[0] + sc2[2] * sc2[2]) < 0.8) freezeList.push(e);   // down and still: it becomes scenery
        if (y < -45) killList.push(e);
      } else {
        const g = e.g, L = g.local, f = g.first, m0 = f + e.members[0], p0 = m0 * 7;
        const dot = sc2[0] * P[p0 + 3] + sc2[1] * P[p0 + 4] + sc2[2] * P[p0 + 5] + sc2[3] * P[p0 + 6], rd = 1 - dot * dot;
        const qx = sc2[0], qy = sc2[1], qz = sc2[2], qw = sc2[3];
        const ox = P[p0], oy = P[p0 + 1], oz = P[p0 + 2];
        for (const m of e.members) {
          const i = f + m, p = i * 7, lx = L[m * 3], ly = L[m * 3 + 1], lz = L[m * 3 + 2];
          const tx = 2 * (qy * lz - qz * ly), ty = 2 * (qz * lx - qx * lz), tz = 2 * (qx * ly - qy * lx);
          P[p] = x + lx + qw * tx + qy * tz - qz * ty; P[p + 1] = y + ly + qw * ty + qz * tx - qx * tz; P[p + 2] = z + lz + qw * tz + qx * ty - qy * tx;
          P[p + 3] = qx; P[p + 4] = qy; P[p + 5] = qz; P[p + 6] = qw;
        }
        const dx = P[p0] - ox, dy = P[p0 + 1] - oy, dz = P[p0 + 2] - oz, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > 1e-9 || rd > 1e-10) for (const m of e.members) {
          const i = f + m, p = i * 7, q = n * 7; outIdx[n++] = i;
          for (let j = 0; j < 7; j++) outXf[q + j] = P[p + j];
        }
        e.vx = dx * 60; e.vy = dy * 60; e.vz = dz * 60; e.sp = Math.sqrt(d2) * 60;
        if (d2 > 4e-6 || rd > 4e-6) { moving++; hot[cellOf(x, z)] = step; }
        if (y < -45) killList.push(e);
      }
    }

    // contacts: sound, waking frozen dominoes, breaking
    let ne = 0, heard = 0; const ev = this.evBuf;
    const wake = [];
    this.eq.drainCollisionEvents((c1, c2, started) => {
      if (!started) return;
      const a = this.colEnt.get(c1), b = this.colEnt.get(c2);
      if (!a && !b) return;
      const ax = a ? a.vx : 0, ay = a ? a.vy : 0, az = a ? a.vz : 0, bx = b ? b.vx : 0, by = b ? b.vy : 0, bz = b ? b.vz : 0;
      const rel = Math.hypot(ax - bx, ay - by, az - bz);
      if (a && a.frozen && b && !b.frozen && b.sp > 0.6) wake.push(a);
      if (b && b.frozen && a && !a.frozen && a.sp > 0.6) wake.push(b);
      if (rel < 0.35) return;
      heard++;
      if (ne >= MAX_EV) { if (Math.random() > MAX_EV / heard) return; }
      const s = !b || (a && a.sp >= b.sp) ? a : b, o = s === a ? b : a;
      let i = s.i; if (i < 0) i = s.g.first + (this.colMem.get(s === a ? c1 : c2) ?? s.members[0]);
      const k = (ne < MAX_EV ? ne++ : (Math.random() * MAX_EV) | 0) * EV, p = i * 7;
      ev[k] = P[p]; ev[k + 1] = P[p + 1]; ev[k + 2] = P[p + 2]; ev[k + 3] = rel; ev[k + 4] = s.mat; ev[k + 5] = o ? o.mat : -1; ev[k + 6] = s.size; ev[k + 7] = 0;
    });
    let breaks = null;
    this.eq.drainContactForceEvents((fe) => {
      const c1 = fe.collider1(), c2 = fe.collider2(), F = fe.totalForceMagnitude();
      const a = this.colEnt.get(c1), b = this.colEnt.get(c2);
      for (let s = 0; s < 2; s++) {
        const e = s ? b : a, o = s ? a : b;
        if (!e || !e.g || e.members.length < 2) continue;
        const mo = o && !o.fixed && !o.frozen && !o.held && o.sp > 1 ? o.mass : 1e9;   // a light thing only counts as light if it is the one arriving
        const dv = F * DT / Math.min(e.mass, mo), bs = MATERIALS[e.g.mat].breakSpeed;
        if (dv < bs) continue;
        if (!breaks) breaks = new Map();
        const cur = breaks.get(e);
        if (!cur || cur.dv < dv) breaks.set(e, { dv, hit: this.colMem.get(s ? c2 : c1) });
      }
    });
    for (const e of wake) if (e.frozen) this.unfreeze(e);
    for (const e of freezeList) this.freeze(e);
    if (breaks) for (const [e, br] of breaks) {
      if (!ents.has(e.h)) continue;
      const g = e.g, hi = g.first + br.hit, p = hi * 7, x = P[p], y = P[p + 1], z = P[p + 2];
      const freed = this.shatter(e, br.hit, br.dv);
      if (freed) { const k = (ne < MAX_EV ? ne++ : (Math.random() * MAX_EV) | 0) * EV;   // a breakage is always reported, over a mere knock if need be
        ev[k] = x; ev[k + 1] = y; ev[k + 2] = z; ev[k + 3] = br.dv; ev[k + 4] = g.mat; ev[k + 5] = freed; ev[k + 6] = g.grain; ev[k + 7] = 1; }
    }
    for (const e of killList) if (ents.has(e.h)) { this.removeEnt(e); if (e.i >= 0) st[e.i] = DEAD; else for (const m of e.members) st[e.g.first + m] = DEAD; }

    const t2 = performance.now();
    // paging: spread this step's heat one cell outwards, bring in what it touches, let cold cells go
    const hotD = this.hotD;
    for (let cz = 0; cz < GN; cz++) for (let cx = 0; cx < GN; cx++) {
      if (hot[cz * GN + cx] !== step) continue;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const x2 = cx + dx, z2 = cz + dz; if (x2 < 0 || z2 < 0 || x2 >= GN || z2 >= GN) continue;
        const k = z2 * GN + x2; hotD[k] = step; if (!this.loaded[k]) this.loadCell(k);
      }
    }
    {                                                       // a few cold cells a step: taking bodies out of Rapier is not free
      const list = this.loadedList; let budget = 10;
      for (let k = 0; k < 64 && list.length && budget > 0; k++) {
        const at = this.sweep = ((this.sweep | 0) + 1) % list.length, c = list[at];
        if (step - hotD[c] <= 18) continue;
        budget--;
        if (this.unloadCell(c)) { list[at] = list[list.length - 1]; list.pop(); }
      }
    }
    const s = this.stats; s.spawned = this.nSpawn; this.nSpawn = 0; s.woke = wake.length; s.world = ents.size; s.awake = awake; s.moving = moving; s.heard = heard;
    s.ms = performance.now() - t0; s.solve = t1 - t0; s.read = t2 - t1; s.page = performance.now() - t2;
    return { n, idx: outIdx, xf: outXf, ne, ev };
  }

  drift(first, count) {                                      // how far a run of bodies sits from where it was placed
    const { P, D } = this; let max = 0, lat = 0, sink = 0;
    for (let i = first; i < first + count; i++) {
      const p = i * 7, o = i * STRIDE, dx = P[p] - D[o + 4], dy = P[p + 1] - D[o + 5], dz = P[p + 2] - D[o + 6];
      max = Math.max(max, Math.hypot(dx, dy, dz)); lat = Math.max(lat, Math.hypot(dx, dz)); sink = Math.max(sink, Math.abs(dy));
    }
    return { max, lateral: lat, vertical: sink };
  }
}

function rot(q, x, y, z, out, o) {
  const tx = 2 * (q[1] * z - q[2] * y), ty = 2 * (q[2] * x - q[0] * z), tz = 2 * (q[0] * y - q[1] * x);
  out[o] = x + q[3] * tx + q[1] * tz - q[2] * ty; out[o + 1] = y + q[3] * ty + q[2] * tx - q[0] * tz; out[o + 2] = z + q[3] * tz + q[0] * ty - q[1] * tx;
}
function rotInv(q, x, y, z, out, o) { rot([-q[0], -q[1], -q[2], q[3]], x, y, z, out, o); }
