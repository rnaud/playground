// Condemned: the physics, as a class that runs wherever Rapier does (the worker wraps it).
//
// Rapier solves rigid bodies; every body here is a cluster of pieces held together by intact bonds.
// A cluster that still reaches the ground through its bonds is fixed in place and, whenever it changes,
// is checked as a structure: loads are routed down to its footings and any bond (or footing) carrying
// more than it can is broken, the worst first, a few at a time, so failure travels through the building.
// Whatever the bonds no longer tie to the ground becomes a dynamic body and falls. Falling clusters are
// broken where they are struck hard, and crushed where they press down harder than the piece was built to
// carry, so a block of floors landing on its own lower storeys keeps going down. Charges pulverise what is
// close to them, crack what is a little further, and throw what is loose.

import { G, MATS, makeCtx, components, analyse, supportHull, insideHull, rng } from './structure.js';

export const DT = 1 / 60;
const EV = 8, MAX_EV = 160;
export const EVT = { IMPACT: 0, BREAK: 1, BLAST: 2, DAMAGE: 3, CRUSH: 4, RELEASE: 5, DUST: 6 };

export class Sim {
  constructor(R) { this.R = R; this.world = null; this.evBuf = new Float32Array(MAX_EV * EV); }

  load(d, props, terrain) {
    this.d = d; this.props = props || []; this.terrain = terrain || { ground: true, boxes: [] };
    const n = d.n;
    this.ctx = makeCtx(d, d.bonds);
    this.pose = new Float32Array(n * 7);
    this.bodyOf = new Int32Array(n);
    this.gone = new Uint8Array(n);
    this.alive = new Uint8Array(d.bonds.n);
    this.loadBuf = new Float32Array(d.bonds.n);
    this.crushCap = new Float32Array(n);
    for (let i = 0; i < n; i++) this.crushCap[i] = MATS[d.mat[i]].ductile ? Infinity : (2.0 * d.load[i] + 4 * d.mass[i]) * G;   // steel bends, it does not crumble
    this.outIdx = new Uint32Array(n); this.outXf = new Float32Array(n * 7);
    this.mask = new Uint8Array(n);
    this.totalMass = 0; for (let i = 0; i < n; i++) this.totalMass += d.mass[i];
    this.reset();
  }

  reset() {
    const R = this.R, d = this.d, n = d.n;
    if (this.world) { this.world.free(); this.eq.free(); }
    const w = this.world = new R.World({ x: 0, y: -G, z: 0 });
    w.timestep = DT; this.noCrush = new Int32Array(n);
    w.numSolverIterations = 4;
    this.eq = new R.EventQueue(true);
    this.colPiece = new Map(); this.colProp = new Map();
    const fixedDesc = (x, y, z) => w.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(x, y, z));
    if (this.terrain.ground !== false) { const g = fixedDesc(0, -1, 0); w.createCollider(R.ColliderDesc.cuboid(260, 1, 260).setFriction(0.9).setRestitution(0.05), g); }
    for (const b of this.terrain.boxes || []) { const g = fixedDesc(b.c[0], b.c[1], b.c[2]); w.createCollider(R.ColliderDesc.cuboid(b.h[0], b.h[1], b.h[2]).setFriction(0.9).setRestitution(0.05), g); }
    for (const p of this.props) {
      const rb = fixedDesc(0, 0, 0);
      for (const b of p.boxes) {
        const cd = R.ColliderDesc.cuboid(b.h[0], b.h[1], b.h[2]).setTranslation(b.c[0], b.c[1], b.c[2]).setFriction(0.7)
          .setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(1e9);
        if (b.q) cd.setRotation({ x: b.q[0], y: b.q[1], z: b.q[2], w: b.q[3] });
        const c = w.createCollider(cd, rb); this.colProp.set(c.handle, p.id);
      }
    }
    for (let i = 0; i < n; i++) { const p = i * 7; this.pose[p] = d.c[i * 3]; this.pose[p + 1] = d.c[i * 3 + 1]; this.pose[p + 2] = d.c[i * 3 + 2]; this.pose[p + 3] = 0; this.pose[p + 4] = 0; this.pose[p + 5] = 0; this.pose[p + 6] = 1; }
    this.alive.fill(1); this.gone.fill(0); this.bodyOf.fill(-1);
    this.bodies = new Map(); this.nextBody = 1;
    this.step = 0; this.charges = []; this.fired = 0; this.quiet = 0; this.done = false; this.maxSteps = 60 * 20;
    this.rand = rng(9173);
    this.damage = new Float32Array(Math.max(1, this.props.reduce((m, p) => Math.max(m, p.id + 1), 0)));
    this.dust = 0; this.pulverised = 0;
    this.stats = { ms: 0, bodies: 0, dynamic: 0, awake: 0, moving: 0, energy: 0, fixedDirty: 0 };
    const comps = components(this.ctx, this.alive, null, this.gone);
    for (const c of comps) this.makeBody(c.set, c.grounded);
  }

  arm(charges, maxSteps) {
    this.charges = charges.map((c) => ({ ...c, at: Math.round(c.delay * 60) + 1, done: false })).sort((a, b) => a.at - b.at);
    this.maxSteps = maxSteps || 60 * 20;
  }

  // ---- bodies -------------------------------------------------------------------------------------------------
  makeBody(set, fixed, parent) {
    const R = this.R, d = this.d, w = this.world;
    let ox = 0, oy = 0, oz = 0, M = 0;
    for (const i of set) { const m = d.mass[i]; ox += m * d.c[i * 3]; oy += m * d.c[i * 3 + 1]; oz += m * d.c[i * 3 + 2]; M += m; }
    ox /= M; oy /= M; oz /= M;
    let T = [ox, oy, oz], q = [0, 0, 0, 1], lv = null, av = null;
    if (parent) {                                                 // keep the pose of the cluster it came out of
      q = parent.q; const r = rotv(q, ox - parent.O[0], oy - parent.O[1], oz - parent.O[2]);
      T = [parent.T[0] + r[0], parent.T[1] + r[1], parent.T[2] + r[2]];
      if (parent.lv) { const a = parent.av, rx = T[0] - parent.T[0], ry = T[1] - parent.T[1], rz = T[2] - parent.T[2]; lv = { x: parent.lv.x + a.y * rz - a.z * ry, y: parent.lv.y + a.z * rx - a.x * rz, z: parent.lv.z + a.x * ry - a.y * rx }; av = a; }
    }
    const desc = (fixed ? R.RigidBodyDesc.fixed() : R.RigidBodyDesc.dynamic()).setTranslation(T[0], T[1], T[2]).setRotation({ x: q[0], y: q[1], z: q[2], w: q[3] });
    if (!fixed) { desc.setLinearDamping(0.05).setAngularDamping(set.length > 1 ? 0.8 : 0.3); if (lv) desc.setLinvel(lv.x, lv.y, lv.z).setAngvel(av); }
    const rb = w.createRigidBody(desc);
    let rad = 0.5; for (const i of set) rad = Math.max(rad, Math.hypot(d.c[i * 3] - ox, d.c[i * 3 + 1] - oy, d.c[i * 3 + 2] - oz));
    const B = { id: this.nextBody++, rb, pieces: set, O: [ox, oy, oz], fixed, mass: M, rad, dirtyAt: fixed ? this.step + 1 : -1, cols: [], q: q.slice(), T: T.slice(), born: this.step };
    for (const i of set) {
      const mat = MATS[d.mat[i]];
      const cd = (R.ColliderDesc.convexHull(d.hull.subarray(d.hullOff[i], d.hullOff[i + 1])) || R.ColliderDesc.ball(0.2))
        .setTranslation(d.c[i * 3] - ox, d.c[i * 3 + 1] - oy, d.c[i * 3 + 2] - oz)
        .setDensity(mat.density).setFriction(mat.friction).setRestitution(mat.restitution)
        .setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(fixed ? 1e9 : d.mass[i] * 22);
      const c = w.createCollider(cd, rb);
      B.cols.push(c.handle); this.colPiece.set(c.handle, i); this.bodyOf[i] = B.id;
    }
    this.bodies.set(B.id, B);
    return B;
  }

  removeBody(B) {
    for (const h of B.cols) this.colPiece.delete(h);
    this.world.removeRigidBody(B.rb);
    this.bodies.delete(B.id);
  }

  // regroup a body after bonds broke or pieces went: each connected part becomes its own body
  split(B) {
    if (!this.bodies.has(B.id)) return [];
    const set = B.pieces.filter((i) => !this.gone[i]);
    const mask = this.mask; for (const i of set) mask[i] = 1;
    const comps = set.length ? components(this.ctx, this.alive, mask, this.gone) : [];
    for (const i of set) mask[i] = 0;
    let parent = null;
    if (!B.fixed) { const t = B.rb.translation(), r = B.rb.rotation(); parent = { T: [t.x, t.y, t.z], q: [r.x, r.y, r.z, r.w], O: B.O, lv: B.rb.linvel(), av: B.rb.angvel() }; }
    this.removeBody(B);
    const out = [];
    for (const c of comps) {
      const fixed = B.fixed && c.grounded;
      if (B.fixed && !fixed) { const nb = this.makeBody(c.set, false); out.push(nb); this.event(EVT.RELEASE, nb.O[0], nb.O[1], nb.O[2], nb.mass, 0, c.set.length, 0); }
      else out.push(this.makeBody(c.set, fixed, parent));
    }
    return out;
  }

  hasBonds(i) { const c = this.ctx; for (let e = c.start[i]; e < c.start[i + 1]; e++) if (this.alive[c.bid[e]]) return true; return c.ground[i] >= 0 && this.alive[c.ground[i]]; }
  killBonds(i) {
    const c = this.ctx; for (let e = c.start[i]; e < c.start[i + 1]; e++) this.alive[c.bid[e]] = 0;
    if (c.ground[i] >= 0) this.alive[c.ground[i]] = 0;
  }

  pulverise(i, why) {
    if (this.gone[i]) return;
    this.killBonds(i); this.gone[i] = 1;
    const p = i * 7, d = this.d;
    this.event(EVT.DUST, this.pose[p], this.pose[p + 1], this.pose[p + 2], d.mass[i], d.mat[i], why || 0, d.size[i]);
    this.pose[p + 1] = -1000; this.dust += d.mass[i]; this.pulverised += d.mass[i];
    this.out(i);
  }

  // ---- blasts -------------------------------------------------------------------------------------------------
  blast(ch) {
    const d = this.d, pw = ch.power || 1, n = d.n;
    const i0 = ch.piece, X = [this.pose[i0 * 7], this.pose[i0 * 7 + 1], this.pose[i0 * 7 + 2]];
    if (this.gone[i0]) { X[1] = ch.y ?? d.c[i0 * 3 + 1]; X[0] = d.c[i0 * 3]; X[2] = d.c[i0 * 3 + 2]; }
    const Rp = 1.5 * pw, Rb = 2.0 * pw, Rk = 6 * pw;
    this.event(EVT.BLAST, X[0], X[1], X[2], pw, ch.idx ?? 0, 0, 0);
    this.dust += 6 * pw;
    const touched = new Set(), cracked = [];
    for (let i = 0; i < n; i++) {
      if (this.gone[i]) continue;
      const p = i * 7, dd = Math.hypot(this.pose[p] - X[0], this.pose[p + 1] - X[1], this.pose[p + 2] - X[2]);
      if (i === i0 || dd < Rp) { touched.add(this.bodyOf[i]); this.pulverise(i, 1); }
      else if (dd < Rb) cracked.push(i);
    }
    const inR = new Set(cracked);
    for (const i of cracked) {                                   // cracks: bonds between two pieces both close to the charge
      const c = this.ctx;
      for (let e = c.start[i]; e < c.start[i + 1]; e++) if (inR.has(c.nb[e]) && this.alive[c.bid[e]]) { this.alive[c.bid[e]] = 0; touched.add(this.bodyOf[i]); }
    }
    const made = [];
    for (const id of touched) { const B = this.bodies.get(id); if (B) made.push(...this.split(B)); }
    // throw what is loose near the charge
    for (const B of this.bodies.values()) {
      if (B.fixed) continue;
      let best = -1, bd = Rk;
      for (const i of B.pieces) { const p = i * 7, dd = Math.hypot(this.pose[p] - X[0], this.pose[p + 1] - X[1], this.pose[p + 2] - X[2]); if (dd < bd) { bd = dd; best = i; } }
      if (best < 0) continue;
      const p = best * 7, f = (1 - bd / Rk) ** 2, dv = 15 * pw * f;
      let dx = this.pose[p] - X[0], dy = this.pose[p + 1] - X[1] + 0.4, dz = this.pose[p + 2] - X[2]; const l = Math.hypot(dx, dy, dz) || 1;
      const m = Math.min(B.mass, d.mass[best] * 3);
      B.rb.applyImpulseAtPoint({ x: dx / l * dv * m, y: dy / l * dv * m, z: dz / l * dv * m }, { x: this.pose[p], y: this.pose[p + 1], z: this.pose[p + 2] }, true);
    }
    void made;
  }

  // free piece i from its cluster (a crushed column foot, a chunk knocked off): it keeps moving with the cluster, plus a shove
  crush(i, B, kick, k = 1) {
    if (this.gone[i]) return;
    if (k > 1.6 && this.rand() < 0.2) { this.pulverise(i, 2); return; }
    this.killBonds(i);
    void kick;                                                   // (no sideways squeeze: collapses stay tighter and read better)
    const p = i * 7; this.event(EVT.CRUSH, this.pose[p], this.pose[p + 1], this.pose[p + 2], this.d.mass[i], this.d.mat[i], 0, this.d.size[i]);
  }

  // ---- structure checks ---------------------------------------------------------------------------------------
  check(B) {
    const c = this.ctx, d = this.d, L = this.loadBuf, A = this.alive, cap = d.bonds.cap, capT = d.bonds.capT;
    for (const i of B.pieces) { for (let e = c.start[i]; e < c.start[i + 1]; e++) L[c.bid[e]] = 0; if (c.ground[i] >= 0) L[c.ground[i]] = 0; }
    const r = analyse(c, B.pieces, A, L, null);
    if (!r.supports.length) { this.release(B); return; }
    // past its supports it does not matter how strong it is: it tips, as one
    const hull = supportHull(c, r.supports);
    if (!insideHull(hull, r.comX, r.comZ, 0.02)) { this.release(B); return; }
    const over = [];
    for (const i of B.pieces) {
      for (let e = c.start[i]; e < c.start[i + 1]; e++) { const b = c.bid[e]; if (!A[b] || c.nb[e] < i) continue; const k = L[b] / cap[b]; if (k > 1) over.push({ b, k, i, j: c.nb[e] }); }
      const g = c.ground[i];
      if (g >= 0 && A[g]) { if (L[g] > cap[g]) over.push({ b: g, k: L[g] / cap[g], i, ground: 1 }); else if (L[g] < -capT[g]) over.push({ b: g, k: -L[g] / capT[g], i, ground: -1 }); }
    }
    if (over.length) {
      over.sort((a, b) => b.k - a.k);
      // footings crushed under a load that sits off-centre: the side nearest the load gives way and what is
      // left becomes a hinge the whole thing turns about (a felling notch works like this)
      const crushed = over.find((o) => o.ground === 1);
      if (crushed && crushed.k >= over[0].k * 0.8) {
        const S = r.supports; let sx = 0, sz = 0; for (const i of S) { sx += c.cx[i]; sz += c.cz[i]; } sx /= S.length; sz /= S.length;
        let rg = 0; for (const i of S) rg += (c.cx[i] - sx) ** 2 + (c.cz[i] - sz) ** 2; rg = Math.sqrt(rg / S.length) + 0.3;
        const ex = r.comX - sx, ez = r.comZ - sz, el = Math.hypot(ex, ez);
        if (el > 0.12 * rg) {
          const ux = ex / el, uz = ez / el;
          for (const i of S) {
            const hw = Math.abs(ux) * (c.hx[i] - c.lx[i]) / 2 + Math.abs(uz) * (c.hz[i] - c.lz[i]) / 2;
            if ((c.cx[i] - r.comX) * ux + (c.cz[i] - r.comZ) * uz + hw > -0.05) { if (MATS[d.mat[i]].ductile) A[c.ground[i]] = 0; else this.pulverise(i, 2); }
          }
          this.release(B);
          return;
        }
      }
      let k = Math.min(10, Math.max(1, Math.ceil(over.length * 0.3)));
      while (k < over.length && k < 16 && over[k].k >= over[k - 1].k * 0.97) k++;      // a symmetric structure fails symmetrically
      for (let t = 0; t < k; t++) {
        const o = over[t];
        if (o.ground === 1) { if (MATS[d.mat[o.i]].ductile) A[o.b] = 0; else this.pulverise(o.i, 2); }   // a footing crushed to rubble (or a steel foot buckled)
        else if (o.ground === -1) A[o.b] = 0;                  // a footing pulled up
        else {
          A[o.b] = 0;
          if (!c.horiz[o.b] && o.k > 1.6) { const lower = c.cy[o.i] < c.cy[o.j] ? o.i : o.j; if (!MATS[d.mat[lower]].ductile) this.pulverise(lower, 2); }
          const p = o.i * 7; this.event(EVT.BREAK, this.pose[p], this.pose[p + 1], this.pose[p + 2], o.k, d.mat[o.i], 1, d.size[o.i]);
        }
      }
      const made = this.split(B);
      for (const nb of made) if (nb.fixed) nb.dirtyAt = this.step + 3;
      return;
    }
    B.dirtyAt = -1;
  }

  release(B) {                                                   // a standing cluster that can no longer stand: it moves as one
    if (!this.noCrush || this.noCrush.length !== this.d.n) this.noCrush = new Int32Array(this.d.n);
    for (const i of B.pieces) if (this.ctx.ground[i] >= 0) { this.alive[this.ctx.ground[i]] = 0; this.noCrush[i] = this.step + 120; }   // the feet it pivots on hold while it turns
    this.split(B);
  }

  // ---- one step -------------------------------------------------------------------------------------------------
  event(type, x, y, z, a, b, c, e) {
    const ev = this.evBuf; this.nev = this.nev | 0;
    let k;
    if (this.nev < MAX_EV) k = this.nev++;
    else { if (type === EVT.IMPACT) return; k = (this.rand() * MAX_EV) | 0; }
    k *= EV; ev[k] = x; ev[k + 1] = y; ev[k + 2] = z; ev[k + 3] = a; ev[k + 4] = type; ev[k + 5] = b; ev[k + 6] = c; ev[k + 7] = e;
  }
  out(i) {
    if (this.outMark[i] === this.step) return;
    this.outMark[i] = this.step;
    const k = this.nout++; this.outIdx[k] = i; this.outXf.set(this.pose.subarray(i * 7, i * 7 + 7), k * 7);
  }

  tick() {
    const t0 = performance.now(), d = this.d, step = ++this.step;
    if (!this.outMark || this.outMark.length !== d.n) this.outMark = new Int32Array(d.n).fill(-1);
    this.nev = 0; this.nout = 0; this.kicks = null;
    for (const ch of this.charges) if (!ch.done && ch.at <= step) { ch.done = true; this.fired++; this.blast(ch); }

    this.world.step(this.eq);

    // contacts: impacts, crushing, damage to the neighbours
    const hit = new Map(), brk = new Map(), crushList = [];
    this.eq.drainContactForceEvents((fe) => {
      const c1 = fe.collider1(), c2 = fe.collider2(), F = fe.totalForceMagnitude(), J = F * DT;
      const p1 = this.colPiece.get(c1), p2 = this.colPiece.get(c2);
      const pr = this.colProp.get(c1) ?? this.colProp.get(c2);
      for (let s = 0; s < 2; s++) {
        const i = s ? p2 : p1, j = s ? p1 : p2; if (i === undefined) continue;
        const B = this.bodies.get(this.bodyOf[i]); if (!B) continue;
        const O = j !== undefined ? this.bodies.get(this.bodyOf[j]) : null;
        if (!B.fixed) {
          const h = hit.get(B); if (!h) hit.set(B, { J, top: [[J, i]] }); else { h.J += J; h.top.push([J, i]); }
          if (F > this.crushCap[i] && step - B.born > 2 && B.pieces.length > 1 && !(this.noCrush && this.noCrush[i] > step)) crushList.push([i, B, F / this.crushCap[i]]);
          const dv = J / B.mass;
          if (dv > 0.6 || J > 25) { const p = i * 7; this.event(EVT.IMPACT, this.pose[p], this.pose[p + 1], this.pose[p + 2], dv, d.mat[i], d.size[i], J); }
          if (pr !== undefined && this.props[pr] && this.props[pr].protect && dv > 0.9) {
            this.damage[pr] += J; const p = i * 7;
            this.event(EVT.DAMAGE, this.pose[p], this.pose[p + 1], this.pose[p + 2], J, pr, dv, 0);
          }
        } else if (O && !O.fixed) {                             // a standing cluster struck by something falling
          const dv = J / (d.mass[i] * 5);
          if (dv > MATS[d.mat[i]].breakSpeed) { const cur = brk.get(B); if (!cur || cur.dv < dv) brk.set(B, { dv, i }); }
        }
      }
    });
    for (const [B, h] of hit) {
      if (B.pieces.length < 2) continue;
      h.top.sort((a, b) => b[0] - a[0]);
      const dv = h.J / B.mass, i = h.top[0][1];
      if (dv > MATS[d.mat[i]].breakSpeed) brk.set(B, { dv, i, more: h.top.slice(1, 3).map((t) => t[1]) });
    }
    const dirty = new Set();
    for (const [i, B, k] of crushList) { if (!this.gone[i] && this.bodyOf[i] === B.id) { this.crush(i, B, 1.6, k); dirty.add(B); } }
    for (const [B, br] of brk) {
      if (!this.bodies.has(B.id)) continue;
      const i = br.i, k = Math.min(3, br.dv / MATS[d.mat[i]].breakSpeed), r = (d.size[i] * 1.6 + 0.5) * (0.6 + 0.4 * k), r2 = r * r;
      let freed = 0;
      if (B.pieces.length < 2) continue;
      for (const h of [i, ...(br.more || [])]) {
        const cx = d.c[h * 3], cy = d.c[h * 3 + 1], cz = d.c[h * 3 + 2];
        for (const j of B.pieces) { if (this.gone[j]) continue; const dd = (d.c[j * 3] - cx) ** 2 + (d.c[j * 3 + 1] - cy) ** 2 + (d.c[j * 3 + 2] - cz) ** 2; if (dd < r2 && this.hasBonds(j)) { this.killBonds(j); freed++; } }
      }
      if (freed) { dirty.add(B); const p = i * 7; this.event(EVT.BREAK, this.pose[p], this.pose[p + 1], this.pose[p + 2], br.dv, d.mat[i], freed, d.size[i]); }
    }
    for (const B of dirty) if (this.bodies.has(B.id)) { const made = this.split(B); for (const nb of made) if (nb.fixed) nb.dirtyAt = step + 3; }
    // standing clusters that changed: can they still stand?
    let nd = 0;
    for (const B of [...this.bodies.values()]) if (B.fixed && B.dirtyAt >= 0) { nd++; if (B.dirtyAt <= step && this.bodies.has(B.id)) this.check(B); }
    if (this.kicks) for (const [i, kv] of this.kicks) {                // crushed pieces squeeze out sideways
      const B = this.bodies.get(this.bodyOf[i]); if (!B || B.fixed || B.pieces.length > 1) continue;
      const a = this.rand() * 6.283; B.rb.applyImpulse({ x: Math.cos(a) * kv * B.mass, y: 0.3 * kv * B.mass, z: Math.sin(a) * kv * B.mass }, true);
    }

    // where everything is now
    let dyn = 0, awake = 0, moving = 0, energy = 0, movingMass = 0;
    const kill = [];
    for (const B of this.bodies.values()) {
      if (B.fixed) continue;
      dyn++;
      const isNew = B.born === step;
      if (B.rb.isSleeping() && !isNew) continue;
      awake++;
      const t = B.rb.translation(), r = B.rb.rotation(), v = B.rb.linvel(), av = B.rb.angvel();
      const sp = Math.hypot(v.x, v.y, v.z) + Math.hypot(av.x, av.y, av.z) * (B.rad || 0.5);
      if (sp > 0.15) { moving++; movingMass += B.mass; }
      energy += 0.5 * B.mass * (v.x * v.x + v.y * v.y + v.z * v.z);
      B.T[0] = t.x; B.T[1] = t.y; B.T[2] = t.z; B.q[0] = r.x; B.q[1] = r.y; B.q[2] = r.z; B.q[3] = r.w;
      if (t.y < -40) { kill.push(B); continue; }
      const P = this.pose;
      for (const i of B.pieces) {
        const lx = d.c[i * 3] - B.O[0], ly = d.c[i * 3 + 1] - B.O[1], lz = d.c[i * 3 + 2] - B.O[2];
        const tx = 2 * (r.y * lz - r.z * ly), ty = 2 * (r.z * lx - r.x * lz), tz = 2 * (r.x * ly - r.y * lx);
        const p = i * 7;
        const nx = t.x + lx + r.w * tx + r.y * tz - r.z * ty, ny = t.y + ly + r.w * ty + r.z * tx - r.x * tz, nz = t.z + lz + r.w * tz + r.x * ty - r.y * tx;
        if (!isNew && Math.abs(nx - P[p]) + Math.abs(ny - P[p + 1]) + Math.abs(nz - P[p + 2]) + Math.abs(r.x - P[p + 3]) + Math.abs(r.y - P[p + 4]) + Math.abs(r.z - P[p + 5]) < 2e-5) continue;
        P[p] = nx; P[p + 1] = ny; P[p + 2] = nz; P[p + 3] = r.x; P[p + 4] = r.y; P[p + 5] = r.z; P[p + 6] = r.w;
        this.out(i);
      }
    }
    for (const B of kill) { for (const i of B.pieces) this.pulverise(i, 3); this.removeBody(B); }
    // settling
    const allFired = this.charges.every((c) => c.done);
    if (allFired && nd === 0 && movingMass < this.totalMass * 0.004) this.quiet++; else this.quiet = 0;
    if ((allFired && this.quiet > 60) || step >= this.maxSteps) this.done = true;
    const s = this.stats; s.ms = performance.now() - t0; s.bodies = this.bodies.size; s.dynamic = dyn; s.awake = awake; s.moving = moving; s.energy = energy; s.fixedDirty = nd;
    return { n: this.nout, idx: this.outIdx, xf: this.outXf, ne: this.nev, ev: this.evBuf };
  }

  // how things ended: per prop damage, dust, pulverised mass
  summary() {
    return { damage: Array.from(this.damage), dust: this.dust, pulverised: this.pulverised, step: this.step, fired: this.fired, bodies: this.bodies.size };
  }
}

function rotv(q, x, y, z) {
  const tx = 2 * (q[1] * z - q[2] * y), ty = 2 * (q[2] * x - q[0] * z), tz = 2 * (q[0] * y - q[1] * x);
  return [x + q[3] * tx + q[1] * tz - q[2] * ty, y + q[3] * ty + q[2] * tx - q[0] * tz, z + q[3] * tz + q[0] * ty - q[1] * tx];
}
