// Pour: the liquid. A 3D MLS-MPM particle fluid in WebGPU compute.
//
// One step is three kernels:
//   p2g    every particle scatters mass, momentum and its stress (pressure from a stiff equation of
//          state, plus a viscous term scaled per liquid) onto the 27 grid nodes around it, with atomics
//   grid   every node that received mass turns momentum into velocity, takes gravity, and is made to
//          agree with whatever solid it lies in: the table, the tray, the spoon and each glass, all given
//          as signed distance fields that move, so a wall hands its own velocity to the liquid
//   g2p    every particle gathers velocity and the affine field back, moves, and is pushed out of any
//          solid it ended up inside
//
// Liquids differ by particle mass (oil is lighter and rises), viscosity (honey), wall friction and by
// what they carry: a dye, held as absorption per colour channel plus a milkiness. Dye diffuses between
// miscible neighbours through a second, lighter grid pass. Oil takes no part in it.
//
// Coordinates here are grid cells. The table top is the plane y = TY, centred at (GX/2, GZ/2).

import * as THREE from 'three/webgpu';
import {
  Fn, If, Loop, Return, instancedArray, instanceIndex, uniform, struct, int, uint, ivec3, vec2, vec3, vec4, float, mat3, array,
  atomicAdd, atomicLoad, atomicStore, clamp, max, min, mix, abs, floor, sign, sqrt, sin, cos, normalize, length, dot, cross, select, smoothstep, hash,
} from 'three/tsl';
import { WALL } from './vessels.js';

export const GX = 176, GY = 104, GZ = 120, TY = 10;
export const TABLE = { hx: 80, hz: 52, thick: 3 };
export const TRAY = { x: 58, z: 6, y: 4.6, hx: 15, hy: 3.2, hz: 24, tilt: 0.085, holeZ: 18, holeR: 3.2 };
const CELLS = GX * GY * GZ, FP = 1e7, FPD = 4e5;
export const STAGE = 4096;
export const STAT_N = 128, STAT_V = 8;       // ints per vessel in the stats block, starting at 16

// liquids: id is what the particle stores. Ink is water that carries dye.
export const MAT = { water: 0, honey: 2, oil: 3, cream: 4 };
const MASS = [1.0, 1.0, 1.36, 0.80, 1.03], VISC = [0.02, 0.02, 3.2, 0.22, 0.3], FRIC = [0.0, 0.0, 0.22, 0.02, 0.03], DIFF = [0.03, 0.03, 0.0025, 0, 0.022];

export function createSim(renderer, N, vessels) {
  const O = new THREE.Vector3(GX / 2, TY, GZ / 2);            // world (table) origin in grid coordinates

  // ---- particles
  const posA = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) { posA[i * 4 + 1] = -100; posA[i * 4 + 3] = -1; }
  const pos = instancedArray(posA, 'vec4').setName('pPos');    // xyz, liquid id (-1: in the pool)
  const vel = instancedArray(N, 'vec4').setName('pVel');       // xyz, number density
  const c0 = instancedArray(N, 'vec4').setName('pC0');         // affine velocity field, column 0; w: foam
  const c1 = instancedArray(N, 'vec4').setName('pC1');
  const c2 = instancedArray(N, 'vec4').setName('pC2');
  const dye = instancedArray(N, 'vec4').setName('pDye');       // absorption rgb, milkiness

  // ---- grid
  const cellStruct = struct({ x: { type: 'int', atomic: true }, y: { type: 'int', atomic: true }, z: { type: 'int', atomic: true }, m: { type: 'int', atomic: true }, n: { type: 'int', atomic: true } });
  const cells = instancedArray(CELLS, cellStruct).setName('cells');
  const grid = instancedArray(CELLS, 'vec4').setName('grid');  // velocity, number density
  const gridM = instancedArray(CELLS, 'float').setName('gridM'); // mass density

  // ---- spawning and measuring
  const one = struct({ n: { type: 'int', atomic: true } });
  const counter = instancedArray(4, one).setName('counter');
  const stats = instancedArray(STAT_N, one).setName('stats');
  const stage = instancedArray(STAGE * 3, 'vec4').setName('stage');      // position + liquid, velocity, dye

  const u = {
    dt: uniform(0.1), gravity: uniform(new THREE.Vector3(0, -0.3, 0)), stiff: uniform(30), rest: uniform(4), pw: uniform(1),
    vmax: uniform(5.8), viscScale: uniform(1), predict: uniform(1), gripIn: uniform(0.6), gripOut: uniform(0.15), bulk: uniform(1.0), drift: uniform(30),
    spawnN: uniform(0, 'int'), spawnGate: uniform(1), seed: uniform(0),
    spoonA: uniform(new THREE.Vector3(0, -50, 0)), spoonB: uniform(new THREE.Vector3(0, -40, 0)), spoonV: uniform(new THREE.Vector3()), spoonR: uniform(1.5),
    kill: uniform(0), coil: uniform(new THREE.Vector4(0, 0, 0, 0)),
  };
  const vu = vessels.map(() => ({ c: uniform(new THREE.Vector3()), q: uniform(new THREE.Vector4(0, 0, 0, 1)), v: uniform(new THREE.Vector3()), w: uniform(new THREE.Vector3()) }));

  const enc = (f) => int(f.mul(FP));
  const dec = (i) => float(i).div(FP);
  const cellPtr = (c) => c.x.mul(int(GY * GZ)).add(c.y.mul(int(GZ))).add(c.z);
  const byMat = (m, t) => select(m.lessThan(1.5), float(t[0]), select(m.lessThan(2.5), float(t[2]), select(m.lessThan(3.5), float(t[3]), float(t[4]))));
  const qrot = (q, v) => v.add(cross(q.xyz, cross(q.xyz, v).add(v.mul(q.w))).mul(2));
  const qinv = (q, v) => v.sub(cross(q.xyz, v.mul(q.w).sub(cross(q.xyz, v))).mul(2));

  const weightsOf = (gp) => {
    const d = gp.fract().sub(0.5).toConst();
    return array([float(0.5).mul(float(0.5).sub(d)).mul(float(0.5).sub(d)), float(0.75).sub(d.mul(d)), float(0.5).mul(float(0.5).add(d)).mul(float(0.5).add(d))]).toConst();
  };
  const loop27 = (fn) => {
    Loop({ start: 0, end: 3, type: 'int', name: 'gx', condition: '<' }, ({ gx }) => {
      Loop({ start: 0, end: 3, type: 'int', name: 'gy', condition: '<' }, ({ gy }) => {
        Loop({ start: 0, end: 3, type: 'int', name: 'gz', condition: '<' }, ({ gz }) => fn(gx, gy, gz));
      });
    });
  };

  // ---- solids. p and v are mutable; `particle` also moves p out of the solid.
  const ct = Math.cos(TRAY.tilt), st = Math.sin(TRAY.tilt);
  const trayC = vec3(O.x + TRAY.x, O.y + TRAY.y, O.z + TRAY.z);
  const trayLocal = (p) => { const r = p.sub(trayC); return vec3(r.x, r.y.mul(ct).add(r.z.mul(st)), r.z.mul(ct).sub(r.y.mul(st))); };
  const trayD = (p) => {
    const l = trayLocal(p).toVar();
    const q = abs(l).sub(vec3(TRAY.hx, TRAY.hy, TRAY.hz)).toVar();
    const box = length(max(q, 0)).add(min(max(q.x, max(q.y, q.z)), 0));
    const shell = max(abs(box).sub(WALL / 2), l.y.sub(TRAY.hy - WALL / 2 - 0.1));
    return max(shell, float(TRAY.holeR).sub(length(vec2(l.x, l.z.sub(TRAY.holeZ)))));
  };

  const solids = (p, v, particle, fr) => {
    const margin = particle ? 0.12 : 0.55;
    const hit = (d, n, vw, extraFr = null, shell = false) => {
      If(d.lessThan(margin), () => {
        if (particle) p.addAssign(n.mul(float(margin).sub(d)));
        const vr = v.sub(vw).toVar();
        const vn = dot(vr, n).toVar();
        // a grid node inside a thin wall has liquid on one side only and no way to know which: it may not move through the wall either way
        if (shell && !particle) {
          vr.subAssign(n.mul(select(d.lessThan(0), vn, min(vn, 0))));
          // and liquid does not slide freely on glass: the nodes in and at the wall hold to it
          vr.mulAssign(mix(u.gripIn.oneMinus(), u.gripOut.oneMinus(), smoothstep(-0.2, 0.5, d)));
        } else vr.subAssign(n.mul(min(vn, 0)));
        if (fr) vr.mulAssign(extraFr ? fr.mul(extraFr) : fr);
        v.assign(vw.add(vr));
      });
    };
    // the table: a rounded slab
    If(p.y.lessThan(TY + 1.5), () => {
      const R = 1.4;
      const pc = p.sub(vec3(O.x, TY - TABLE.thick, O.z)).toVar();
      const q = abs(pc).sub(vec3(TABLE.hx - R, TABLE.thick - R, TABLE.hz - R)).toVar();
      const o = max(q, 0).toVar(), ol = length(o).toVar();
      const d = ol.add(min(max(q.x, max(q.y, q.z)), 0)).sub(R);
      const inner = select(q.y.greaterThanEqual(max(q.x, q.z)), vec3(0, 1, 0), select(q.x.greaterThan(q.z), vec3(1, 0, 0), vec3(0, 0, 1)));
      const n = select(ol.greaterThan(1e-4), o.div(max(ol, 1e-4)), inner).mul(sign(pc)).toVar();
      hit(d, n, vec3(0), particle ? float(0.985) : null);
    });
    // the tray
    const tl = p.sub(trayC).toVar();
    If(abs(tl.x).lessThan(TRAY.hx + 2.5).and(abs(tl.z).lessThan(TRAY.hz + 3.5)).and(abs(tl.y).lessThan(TRAY.hy + 5)), () => {
      const d = trayD(p).toVar();
      If(d.lessThan(margin), () => {
        const e = 0.25;
        const n = normalize(vec3(
          trayD(p.add(vec3(e, 0, 0))).sub(trayD(p.sub(vec3(e, 0, 0)))),
          trayD(p.add(vec3(0, e, 0))).sub(trayD(p.sub(vec3(0, e, 0)))),
          trayD(p.add(vec3(0, 0, e))).sub(trayD(p.sub(vec3(0, 0, e)))),
        ).add(vec3(0, 1e-5, 0))).toVar();
        hit(d, n, vec3(0), null, true);
      });
    });
    // the spoon: a capsule
    {
      const pa = p.sub(u.spoonA).toVar(), ba = u.spoonB.sub(u.spoonA).toVar();
      const h = clamp(dot(pa, ba).div(max(dot(ba, ba), 1e-4)), 0, 1);
      const dv = pa.sub(ba.mul(h)).toVar(), dl = length(dv).toVar();
      If(dl.lessThan(u.spoonR.add(1)), () => { hit(dl.sub(u.spoonR), dv.div(max(dl, 1e-4)), u.spoonV); });
    }
    // the glasses
    vessels.forEach((V, k) => {
      const U = vu[k];
      const rel = p.sub(U.c).toVar();
      const pl = qinv(U.q, rel).toVar();
      If(length(pl.sub(vec3(0, V.mid, 0))).lessThan(V.bound + 1.2), () => {
        const r = length(pl.xz).toVar(), q2 = vec2(r, pl.y).toVar();
        const best = float(1e9).toVar(), bd = vec2(1, 0).toVar();
        for (const s of V.segs) {
          const a = vec2(s[0], s[1]), ba = vec2(s[2] - s[0], s[3] - s[1]);
          const pa = q2.sub(a).toVar();
          const h = clamp(dot(pa, ba).div((s[2] - s[0]) ** 2 + (s[3] - s[1]) ** 2), 0, 1);
          const dv = pa.sub(ba.mul(h)).toVar(), d2 = dot(dv, dv).toVar();
          If(d2.lessThan(best), () => { best.assign(d2); bd.assign(dv); });
        }
        const dist = sqrt(best).toVar();
        const d = dist.sub(WALL / 2).toVar();
        If(d.lessThan(margin), () => {
          const n2 = bd.div(max(dist, 1e-4)).toVar();
          const rad = pl.xz.div(max(r, 1e-4)).toVar();
          const n = qrot(U.q, vec3(n2.x.mul(rad.x), n2.y, n2.x.mul(rad.y))).toVar();
          hit(d, n, U.v.add(cross(U.w, rel)), null, true);
        });
      });
    });
  };

  // ---------------------------------------------------------------- p2g
  const p2g = Fn(() => {
    const P = pos.element(instanceIndex).toConst();
    If(P.w.lessThan(-0.5), () => { Return(); });
    const V = vel.element(instanceIndex).toConst();
    const C = mat3(c0.element(instanceIndex).xyz, c1.element(instanceIndex).xyz, c2.element(instanceIndex).xyz).toConst();
    const gp = P.xyz.toConst();
    const base = ivec3(gp).sub(1).toConst();
    const W = weightsOf(gp);
    const m = byMat(P.w, MASS).mul(u.pw).toConst();
    // the density gathered last step, carried forward to where the particle is now by the divergence it gathered with it
    const div = C.element(0).x.add(C.element(1).y).add(C.element(2).z);
    const n = max(V.w.mul(clamp(float(1).sub(div.mul(u.dt).mul(u.predict)), 0.6, 1.5)), 0.5).toConst();
    const r = n.div(u.rest).toConst(), r2 = r.mul(r);
    const pressure = max(r2.mul(r2).mul(r).sub(1).mul(u.stiff), 0).toConst();
    const mu = byMat(P.w, VISC).mul(u.viscScale);
    // a thread in the air is sparse: its viscous stress is scaled as if it were whole, or it would over-correct and burst
    // pressure per unit density, with a bulk viscosity: resistance to being squeezed or pulled apart quickly, which is what
    // lets a glass of water come to rest instead of ringing for ever
    const pv = pressure.div(n).sub(div.mul(u.bulk).div(max(n, u.rest))).toConst();
    const stress = C.add(C.transpose()).mul(mu.div(max(n, u.rest))).sub(mat3(pv, 0, 0, 0, pv, 0, 0, 0, pv)).toConst();
    const term = stress.mul(u.pw.mul(-4).mul(u.dt)).toConst();
    loop27((gx, gy, gz) => {
      const w = W.element(gx).x.mul(W.element(gy).y).mul(W.element(gz).z).toConst();
      const cx = base.add(ivec3(gx, gy, gz)).toConst();
      const dist = vec3(cx).add(0.5).sub(gp).toConst();
      const mom = V.xyz.add(C.mul(dist)).mul(m).add(term.mul(dist)).mul(w).toConst();
      const cell = cells.element(cellPtr(cx));
      atomicAdd(cell.get('x'), enc(mom.x)); atomicAdd(cell.get('y'), enc(mom.y)); atomicAdd(cell.get('z'), enc(mom.z));
      atomicAdd(cell.get('m'), enc(w.mul(m))); atomicAdd(cell.get('n'), enc(w.mul(u.pw)));
    });
  })().compute(N, [64]).setName('p2g');

  // ---------------------------------------------------------------- grid
  const gridK = Fn(() => {
    const cell = cells.element(instanceIndex);
    const mi = atomicLoad(cell.get('m')).toConst();
    If(mi.lessThanEqual(0), () => { grid.element(instanceIndex).assign(vec4(0)); gridM.element(instanceIndex).assign(0); Return(); });
    const mass = dec(mi).toConst();
    const v = vec3(dec(atomicLoad(cell.get('x'))), dec(atomicLoad(cell.get('y'))), dec(atomicLoad(cell.get('z')))).div(mass).toVar();
    const cnt = dec(atomicLoad(cell.get('n'))).toConst();
    atomicStore(cell.get('x'), 0); atomicStore(cell.get('y'), 0); atomicStore(cell.get('z'), 0); atomicStore(cell.get('m'), 0); atomicStore(cell.get('n'), 0);
    v.addAssign(u.gravity.mul(u.dt));
    const i = int(instanceIndex);
    const x = i.div(int(GY * GZ)).toConst(), y = i.div(int(GZ)).mod(int(GY)).toConst(), z = i.mod(int(GZ)).toConst();
    const p = vec3(float(x), float(y), float(z)).add(0.5).toVar();
    solids(p, v, false, null);
    If(x.lessThan(int(2)).or(x.greaterThan(int(GX - 3))).or(z.lessThan(int(2))).or(z.greaterThan(int(GZ - 3))).or(y.greaterThan(int(GY - 3))).or(y.lessThan(int(2))), () => { v.assign(vec3(0)); });
    grid.element(instanceIndex).assign(vec4(v, cnt));
    gridM.element(instanceIndex).assign(mass);
  })().compute(CELLS, [64]).setName('grid');

  // ---------------------------------------------------------------- g2p
  const g2p = Fn(() => {
    const P = pos.element(instanceIndex).toConst();
    If(P.w.lessThan(-0.5), () => { Return(); });
    const gp = P.xyz.toConst();
    const base = ivec3(gp).sub(1).toConst();
    const W = weightsOf(gp);
    const v = vec3(0).toVar(), B = mat3(0, 0, 0, 0, 0, 0, 0, 0, 0).toVar(), n = float(0).toVar(), md = float(0).toVar();
    loop27((gx, gy, gz) => {
      const w = W.element(gx).x.mul(W.element(gy).y).mul(W.element(gz).z).toConst();
      const cx = base.add(ivec3(gx, gy, gz)).toConst();
      const dist = vec3(cx).add(0.5).sub(gp).toConst();
      const ci = cellPtr(cx).toConst();
      const g = grid.element(ci).toConst();
      md.addAssign(gridM.element(ci).mul(w));
      const wv = g.xyz.mul(w).toConst();
      B.addAssign(mat3(wv.mul(dist.x), wv.mul(dist.y), wv.mul(dist.z)));
      v.addAssign(wv); n.addAssign(g.w.mul(w));
    });
    const sp = length(v).toVar();
    If(sp.greaterThan(u.vmax), () => { v.mulAssign(u.vmax.div(sp)); });
    // particles of unlike liquids share one velocity on the grid, so nothing there would ever part them:
    // each one also drifts, along gravity, by how much heavier it is than the mixture around it
    const mp = byMat(P.w, MASS).toConst();
    const mbar = md.div(max(n, 1e-3)).toConst();
    const heavier = clamp(mp.sub(mbar).div(max(mbar, 0.3)), -0.14, 0.14).mul(smoothstep(1.2, 2.8, n));
    const p = gp.add(v.add(u.gravity.mul(heavier.mul(u.drift))).mul(u.dt)).toVar();
    // a thread of honey this thin cannot buckle on a grid this coarse, so its coiling is led: where it nears the
    // pile below, the thread's foot is carried round a small circle, and the rope it lays down is simulated
    If(abs(P.w.sub(2)).lessThan(0.5).and(n.lessThan(3.0)).and(u.coil.z.greaterThan(0)), () => {
      const dxy = p.xz.sub(u.coil.xy).toVar();
      If(length(dxy).lessThan(5.5), () => {
        const below = (k) => grid.element(cellPtr(ivec3(p.sub(vec3(0, k, 0))))).w;
        const near = max(smoothstep(1.0, 2.5, below(3)), max(smoothstep(1.0, 2.5, below(6)).mul(0.55), smoothstep(1.0, 2.5, below(9)).mul(0.25)));
        const tgt = vec2(cos(u.coil.w), sin(u.coil.w)).mul(u.coil.z);
        const sh = tgt.sub(dxy).mul(near.mul(0.3)).toVar();
        const sl = length(sh).toVar();
        If(sl.greaterThan(0.3), () => { sh.mulAssign(float(0.3).div(sl)); });
        p.x.addAssign(sh.x); p.z.addAssign(sh.y);
      });
    });
    const fr = float(1).sub(byMat(P.w, FRIC)).toConst();
    solids(p, v, true, fr);
    // off the table, down the drain, or out of the box: back to the pool
    const tl = trayLocal(p).toVar();
    const drained = tl.y.lessThan(-TRAY.hy - 1.2).and(abs(tl.x).lessThan(TRAY.hx)).and(abs(tl.z).lessThan(TRAY.hz));
    const out = p.x.lessThan(2.5).or(p.x.greaterThan(GX - 3.5)).or(p.z.lessThan(2.5)).or(p.z.greaterThan(GZ - 3.5)).or(p.y.lessThan(2.5)).or(drained).or(u.kill.greaterThan(0.5));
    If(out.or(n.lessThan(0)).or(p.x.notEqual(p.x)), () => {
      pos.element(instanceIndex).assign(vec4(0, -100, 0, -1));
      Return();
    });
    p.y.assign(min(p.y, GY - 3.5));
    const C0 = c0.element(instanceIndex).toVar();
    // foam: fast and thinly spread means aerated; it fades
    const churn = length(B.element(0)).add(length(B.element(1))).add(length(B.element(2))).mul(4);
    const airy = smoothstep(0.9, 2.6, churn).mul(smoothstep(4.3, 2.6, n)).mul(smoothstep(0.8, 2.5, sp));
    const foam = max(C0.w.mul(0.99), airy).toConst();
    c0.element(instanceIndex).assign(vec4(B.element(0).mul(4), foam));
    c1.element(instanceIndex).assign(vec4(B.element(1).mul(4), 0));
    c2.element(instanceIndex).assign(vec4(B.element(2).mul(4), 0));
    pos.element(instanceIndex).assign(vec4(p, P.w));
    vel.element(instanceIndex).assign(vec4(v, n));
  })().compute(N, [64]).setName('g2p');

  // ---------------------------------------------------------------- spawn from the staging buffer
  const resetCounter = Fn(() => { atomicStore(counter.element(instanceIndex).get('n'), 0); })().compute(4).setName('resetCounter');
  const spawn = Fn(() => {
    If(pos.element(instanceIndex).w.greaterThan(-0.5), () => { Return(); });
    If(hash(instanceIndex.add(uint(u.seed))).greaterThan(u.spawnGate), () => { Return(); });
    const slot = atomicAdd(counter.element(0).get('n'), 1).toConst();
    If(slot.lessThan(u.spawnN), () => {
      pos.element(instanceIndex).assign(stage.element(slot));
      vel.element(instanceIndex).assign(vec4(stage.element(slot.add(int(STAGE))).xyz, u.rest));
      dye.element(instanceIndex).assign(stage.element(slot.add(int(STAGE * 2))));
      c0.element(instanceIndex).assign(vec4(0)); c1.element(instanceIndex).assign(vec4(0)); c2.element(instanceIndex).assign(vec4(0));
    });
  })().compute(N, [64]).setName('spawn');

  // ---------------------------------------------------------------- dye diffusion (reuses the cleared grid)
  const tri = (gp) => { const q = gp.sub(0.5).toConst(); const b = ivec3(floor(q)).toConst(); return { b, f: q.sub(floor(q)).toConst() }; };
  const tw = (f, i, j, k) => (i ? f.x : f.x.oneMinus()).mul(j ? f.y : f.y.oneMinus()).mul(k ? f.z : f.z.oneMinus());
  const dyeOut = Fn(() => {
    const P = pos.element(instanceIndex).toConst();
    If(P.w.lessThan(-0.5).or(abs(P.w.sub(3)).lessThan(0.5)), () => { Return(); });
    const D = dye.element(instanceIndex).toConst();
    const { b, f } = tri(P.xyz);
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) for (let k = 0; k < 2; k++) {
      const w = tw(f, i, j, k).mul(u.pw).toConst();
      const cell = cells.element(cellPtr(b.add(ivec3(i, j, k))));
      atomicAdd(cell.get('x'), int(D.x.mul(w).mul(FPD))); atomicAdd(cell.get('y'), int(D.y.mul(w).mul(FPD))); atomicAdd(cell.get('z'), int(D.z.mul(w).mul(FPD)));
      atomicAdd(cell.get('m'), int(D.w.mul(w).mul(FPD))); atomicAdd(cell.get('n'), int(w.mul(FPD)));
    }
  })().compute(N, [64]).setName('dyeOut');
  const dyeIn = Fn(() => {
    const P = pos.element(instanceIndex).toConst();
    If(P.w.lessThan(-0.5).or(abs(P.w.sub(3)).lessThan(0.5)), () => { Return(); });
    const { b, f } = tri(P.xyz);
    const S = vec4(0).toVar(), Wt = float(0).toVar();
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) for (let k = 0; k < 2; k++) {
      const w = tw(f, i, j, k);
      const cell = cells.element(cellPtr(b.add(ivec3(i, j, k))));
      S.addAssign(vec4(float(atomicLoad(cell.get('x'))), float(atomicLoad(cell.get('y'))), float(atomicLoad(cell.get('z'))), float(atomicLoad(cell.get('m')))).mul(w));
      Wt.addAssign(float(atomicLoad(cell.get('n'))).mul(w));
    }
    If(Wt.greaterThan(1), () => {
      const D = dye.element(instanceIndex);
      D.assign(mix(D, S.div(Wt), byMat(P.w, DIFF)));
    });
  })().compute(N, [64]).setName('dyeIn');
  const clearCells = Fn(() => {
    const cell = cells.element(instanceIndex);
    If(atomicLoad(cell.get('n')).notEqual(0), () => {
      atomicStore(cell.get('x'), 0); atomicStore(cell.get('y'), 0); atomicStore(cell.get('z'), 0); atomicStore(cell.get('m'), 0); atomicStore(cell.get('n'), 0);
    });
  })().compute(CELLS, [64]).setName('clearCells');

  // ---------------------------------------------------------------- measuring
  const clearStats = Fn(() => { atomicStore(stats.element(instanceIndex).get('n'), 0); })().compute(STAT_N).setName('clearStats');
  const add = (i, v) => atomicAdd(stats.element(i).get('n'), v);
  const measure = Fn(() => {
    const P = pos.element(instanceIndex).toConst();
    If(P.w.lessThan(-0.5), () => { Return(); });
    add(0, int(1));
    const V = vel.element(instanceIndex).toConst(), D = dye.element(instanceIndex).toConst();
    If(length(V.xyz).greaterThan(3.2), () => { add(2, int(1)); });
    const isOil = abs(P.w.sub(3)).lessThan(0.5);
    const inAny = float(0).toVar();
    vessels.forEach((Vs, k) => {
      const U = vu[k];
      const pl = qinv(U.q, P.xyz.sub(U.c)).toVar();
      If(pl.y.greaterThan(Vs.y0).and(pl.y.lessThan(Vs.top + 0.5)).and(length(pl.xz).lessThan(Vs.radius)), () => {
        const o = 16 + k * STAT_V;
        inAny.assign(1);
        add(o, int(1));
        If(isOil, () => { add(o + 1, int(1)); add(o + 2, int(pl.y.mul(16))); }).Else(() => {
          add(o + 3, int(pl.y.mul(16)));
          add(o + 4, int(D.x.mul(64))); add(o + 5, int(D.y.mul(64))); add(o + 6, int(D.z.mul(64))); add(o + 7, int(D.w.mul(64)));
        });
      });
    });
    If(inAny.lessThan(0.5).and(P.y.lessThan(TY + 3)).and(abs(P.x.sub(O.x)).lessThan(TABLE.hx)).and(abs(P.z.sub(O.z)).lessThan(TABLE.hz)), () => { add(1, int(1)); });
  })().compute(N, [64]).setName('measure');

  // ---------------------------------------------------------------- driving it from JS
  const sP = stage.value.array, sV = sP.subarray(STAGE * 4, STAGE * 8), sD = sP.subarray(STAGE * 8);
  let staged = 0, alive = 0, frame = 0, statBusy = false, statAge = 0;
  const queue = [];           // particles waiting for a place in the staging buffer: [x,y,z,mat, vx,vy,vz, r,g,b,a]
  const sim = {
    N, u, vu, pos, vel, c0, dye, O, alive: 0, spilled: 0, fast: 0, pending: 0,
    kernels: [p2g, gridK, g2p, spawn, dyeOut, dyeIn, clearCells, measure, clearStats, resetCounter],
    // world (table) coordinates in, grid coordinates stored
    emit(x, y, z, mat, vx, vy, vz, d) { queue.push(x + O.x, y + O.y, z + O.z, mat, vx, vy, vz, d[0], d[1], d[2], d[3]); },
    get queued() { return queue.length / 11; },
    clearQueue() { queue.length = 0; },
    flushStage() {
      const n = Math.min(STAGE, queue.length / 11);
      if (n === 0) { u.spawnN.value = 0; return 0; }
      for (let i = 0; i < n; i++) {
        const q = i * 11, o = i * 4;
        sP[o] = queue[q]; sP[o + 1] = queue[q + 1]; sP[o + 2] = queue[q + 2]; sP[o + 3] = queue[q + 3];
        sV[o] = queue[q + 4]; sV[o + 1] = queue[q + 5]; sV[o + 2] = queue[q + 6];
        sD[o] = queue[q + 7]; sD[o + 1] = queue[q + 8]; sD[o + 2] = queue[q + 9]; sD[o + 3] = queue[q + 10];
      }
      queue.splice(0, n * 11);
      stage.value.needsUpdate = true;
      u.spawnN.value = n;
      const dead = Math.max(1, N - sim.alive - sim.pending);
      u.spawnGate.value = dead < 60000 ? 1 : Math.min(1, 16 * n / dead + 0.002);
      u.seed.value = (u.seed.value + 7919) % 1000003;
      sim.pending += n;
      return n;
    },
    // one substep. `pre` is called first so the glasses can be advanced
    step() {
      if (sim.flushStage() > 0) { renderer.compute(resetCounter); renderer.compute(spawn); }
      renderer.compute(p2g); renderer.compute(gridK); renderer.compute(g2p);
      if (u.kill.value) { u.kill.value = 0; sim.alive = 0; sim.pending = 0; }
    },
    diffuse() { renderer.compute(dyeOut); renderer.compute(dyeIn); renderer.compute(clearCells); },
    drain() { u.kill.value = 1; queue.length = 0; },
    // counts per vessel, read back a few frames late
    async measure(force = false) {
      if (statBusy && !force) return;
      statBusy = true;
      renderer.compute(clearStats); renderer.compute(measure);
      const pendingAt = sim.pending;
      const buf = new Int32Array(await renderer.getArrayBufferAsync(stats.value));
      statBusy = false;
      sim.alive = buf[0]; sim.spilled = buf[1]; sim.fast = buf[2]; sim.pending = Math.max(0, sim.pending - pendingAt);
      const pw = u.pw.value;
      vessels.forEach((V, k) => {
        const o = 16 + k * STAT_V, n = buf[o], oil = buf[o + 1], rest = n - oil;
        V.stats = {
          count: n, oil, volume: n * pw / 4, oilY: oil ? buf[o + 2] / 16 / oil : 0, restY: rest ? buf[o + 3] / 16 / rest : 0,
          dye: rest ? [buf[o + 4] / 64 / rest, buf[o + 5] / 64 / rest, buf[o + 6] / 64 / rest, buf[o + 7] / 64 / rest] : [0, 0, 0, 0],
        };
        V.fill = Math.min(1.2, V.stats.volume / V.capacity);
      });
      return buf;
    },
    setVessel(k, origin, quat, lin, ang) {
      const U = vu[k];
      U.c.value.set(origin.x + O.x, origin.y + O.y, origin.z + O.z); U.q.value.set(quat.x, quat.y, quat.z, quat.w);
      U.v.value.copy(lin); U.w.value.copy(ang);
    },
  };
  return sim;
}
