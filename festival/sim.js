// Festival: the crowd, simulated on the GPU.
//
// Nobody searches for anybody. Each frame every person is written into two grids with atomic adds:
// a 1 m hash grid (a count and up to seven indices per cell) for the people they might touch, and a
// 2 m grid of headcount and momentum that is blurred into density and mean velocity. Nine potential
// fields, one per destination, are relaxed a few eikonal iterations per frame on the 2 m grid with the
// density as extra cost, so the way to the stage bends round a clot of people rather than through it.
// A person then: reads the gradient of their goal's field; slows for the density ahead and drifts to
// the right of anything coming the other way (which is what sorts a bridge into lanes); is pushed off
// the few neighbours in the nine hash cells round them so no two bodies share ground; stops when the
// people ahead of them have stopped, which is all a ring of watchers is; and picks a new place to go
// when they have had enough. The same grids carry the light: each carried lantern and each lantern in
// the air is deposited too, blurred, and becomes the light field everything is shaded by.

import * as THREE from 'three/webgpu';
import {
  Fn, If, Loop, instancedArray, instanceIndex, uniform, uniformArray, struct, storage, storageTexture, textureStore, texture, textureLoad,
  int, uint, ivec2, uvec2, vec2, vec3, vec4, float, atomicAdd, atomicLoad, atomicStore, atomicMax,
  clamp, max, min, mix, sin, cos, abs, exp, floor, fract, atan, normalize, length, dot, sqrt, smoothstep, select, hash, NodeAccess,
} from 'three/tsl';
import { HALF, H, G, CELL, NF, F, BRIDGES, RIVER_HALF, EXITS, BELL } from './town.js';
import { CLIPS, CLIP } from './rig.js';
const fall = (hi, lo, x) => smoothstep(lo, hi, x).oneMinus();          // 1 below lo, 0 above hi (smoothstep with its edges the wrong way round is undefined)

const sel = (c, a, b) => select(c, typeof a === 'number' ? float(a) : a, typeof b === 'number' ? float(b) : b);
export const NMAX = 200000, SCRIPTED = 64, KSLOT = 7, NREP = 12, NEMIT = 16;
export const CAP0 = 2048, CAP1 = 24000;
const HC = KSLOT + 1, G2 = G * G, FP = 64;

export function createSim(plan, renderer) {
  // ---------------------------------------------------------------------------------- per person
  const seedA = new Float32Array(NMAX * 4);
  let m = 0, size = 1, lead = [0, 0];
  for (let i = 0; i < NMAX; i++) {
    const o = i * 4;
    if (i < SCRIPTED) { seedA[o] = 0; seedA[o + 1] = 0.5; seedA[o + 2] = Math.random(); seedA[o + 3] = 0; continue; }
    if (m >= size) { m = 0; const r = Math.random(); size = r < 0.42 ? 1 : r < 0.72 ? 2 : r < 0.9 ? 3 : 4; lead = [Math.random(), Math.random()]; }
    seedA[o] = lead[0];                                               // when they arrive and leave: shared by a group
    seedA[o + 1] = Math.min(1, Math.max(0, lead[1] + (Math.random() - 0.5) * 0.1));   // pace and patience
    seedA[o + 2] = Math.random();                                     // everything about how they look
    seedA[o + 3] = m;                                                 // place in their group; 0 leads
    m++;
  }
  const pos = instancedArray(NMAX, 'vec4').setName('pos');           // x, y, z, heading
  const vel = instancedArray(NMAX, 'vec4').setName('vel');           // vx, vz, animation phase, clip now + 32 * clip before
  const gl = instancedArray(NMAX, 'vec4').setName('goal');           // goal, seconds left, clip blend, mode (0 walking, 1 staying, 2 away)
  const seed = instancedArray(seedA, 'vec4').setName('seed');
  const lp = instancedArray(NMAX, 'vec4').setName('lanternPos');     // xyz, age (< 0: still in the hand)
  const lq = instancedArray(NMAX, 'vec4').setName('lanternVel');

  // ---------------------------------------------------------------------------------- grids
  const hgrid = instancedArray(H * H * HC, 'uint').toAtomic().setName('hash');
  const dacc = instancedArray(G2 * 4, 'int').toAtomic().setName('deposit');        // count, vx, vz, lantern light
  const raw = instancedArray(G2, 'vec4').setName('raw');
  const dens = instancedArray(G2, 'vec4').setName('dens');                         // people per m2, mean vx, mean vz, lantern light
  const litBuf = instancedArray(G2, 'vec4').setName('litPrev');
  const phiA = instancedArray(new Float32Array(plan.phi), 'float').setName('phiA');
  const phiB = instancedArray(new Float32Array(plan.phi), 'float').setName('phiB');
  const fstat = instancedArray(plan.fstat, 'float').setName('fieldStatic');
  const stats = instancedArray(8, 'uint').toAtomic().setName('stats');
  const lodOut = instancedArray(4, 'uint').setName('lodOut');

  const half = (a) => { const o = new Uint16Array(a.length); for (let k = 0; k < a.length; k++) o[k] = THREE.DataUtils.toHalfFloat(Math.min(60000, a[k])); return o; };
  const dataTex = (arr, n, fmt, linear) => { const t = new THREE.DataTexture(half(arr), n, n, fmt, THREE.HalfFloatType); t.magFilter = t.minFilter = linear ? THREE.LinearFilter : THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; return t; };
  const wallTex = dataTex(plan.sdf, H, THREE.RedFormat, true);
  const lampTex = dataTex(plan.lightA, G, THREE.RGBAFormat, false), stageTex = dataTex(plan.lightB, G, THREE.RGBAFormat, false);
  const mkStore = () => { const t = new THREE.StorageTexture(G, G); t.type = THREE.HalfFloatType; t.magFilter = t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; return t; };
  const litTex = mkStore(), fluxTex = mkStore();

  // ---------------------------------------------------------------------------------- LOD lists
  const drawStruct = struct({ indexCount: 'uint', instanceCount: { type: 'uint', atomic: true }, firstIndex: 'uint', baseVertex: 'uint', firstInstance: 'uint' }, 'DrawArgs');
  const mkDraw = () => { const a = new THREE.IndirectStorageBufferAttribute(new Uint32Array(5), 5); return { attr: a, node: storage(a, drawStruct, 1) }; };
  const draws = [mkDraw(), mkDraw(), mkDraw()];
  const lists = [instancedArray(CAP0, 'uint').setName('list0'), instancedArray(CAP1, 'uint').setName('list1'), instancedArray(NMAX, 'uint').setName('list2')];

  // ---------------------------------------------------------------------------------- uniforms
  const V4 = (n) => Array.from({ length: n }, () => new THREE.Vector4());
  const u = {
    dt: uniform(1 / 60), time: uniform(0), activeN: uniform(100000, 'uint'), present: uniform(1),
    weights: uniformArray(new Array(NF).fill(1 / NF), 'float'),          // cumulative chance of each goal
    centres: uniformArray(V4(NF), 'vec4'),                               // x, z, how to face (0 the point, 1 downhill, 2 the river, 3 as you were), dwell seconds
    exits: uniformArray(EXITS.map((e) => new THREE.Vector4(e[0], e[1], 0, 0)), 'vec4'),
    scr: uniformArray(V4(SCRIPTED * 2), 'vec4'),                         // x y z heading; clip, phase speed, present, -
    rep: uniformArray(V4(NREP), 'vec4'),                                 // x, z, radius, strength: things the crowd makes room for
    emit: uniformArray(V4(NEMIT), 'vec4'), emitCol: uniformArray(V4(NEMIT), 'vec4'),   // moving lights
    hold: uniform(0),                                                    // 1: everyone stays where they are (the bell has rung)
    raiseT: uniform(-1), releaseT: uniform(-1), cheer: uniform(0), applause: uniformArray([0, 0, 0], 'float'),
    player: uniform(new THREE.Vector3(0, 0, 9999)),
    lampGain: uniform(1), stageGain: uniform(1), lanternGain: uniform(1), stageTint: uniform(new THREE.Vector3(1, 1, 1)),
    wind: uniform(new THREE.Vector3(0.5, 0, 0.25)),
    viewProj: uniform(new THREE.Matrix4()), cam: uniform(new THREE.Vector3()), d0: uniform(26), d1: uniform(85),
    probe: uniform(new THREE.Vector3()),
  };
  const clipRate = uniformArray(CLIPS.map((c) => (c[1] > 0 ? 1 / c[1] : 0)), 'float');
  const clipStride = uniformArray(CLIPS.map((c) => c[2] || 1), 'float');

  // ---------------------------------------------------------------------------------- helpers
  const gcell = (x, z) => ivec2(clamp(int(floor(x.add(HALF).div(CELL))), 0, G - 1), clamp(int(floor(z.add(HALF).div(CELL))), 0, G - 1));
  const gidx = (c) => { const k = clamp(c, ivec2(0), ivec2(G - 1)); return k.y.mul(G).add(k.x); };
  const bridgeY = (x, z) => {
    let y = float(0);
    for (const b of BRIDGES) { const uu = z.sub(b.zc).div(b.half); y = max(y, sel(abs(x.sub(b.x)).lessThan(b.w / 2 + 0.6).and(abs(uu).lessThan(1)), cos(uu.mul(Math.PI)).add(1).mul(b.h * 0.5), 0)); }
    return y;
  };
  const riverZ = (x) => sin(x.mul(0.012).add(0.5)).mul(8).add(98);
  // what kind of person: 0 adult, 1 child, 2 elder; and how tall
  const kindOf = (s) => sel(s.lessThan(0.11), 1, sel(s.greaterThan(0.89), 2, 0));
  const scaleOf = (s) => { const r = fract(s.mul(53.17)); return sel(s.lessThan(0.11), r.mul(0.2).add(0.56), sel(s.greaterThan(0.89), r.mul(0.1).add(0.88), r.mul(0.2).add(0.9))); };

  // ---------------------------------------------------------------------------------- 1. clear, deposit
  const clearHash = Fn(() => { atomicStore(hgrid.element(instanceIndex.mul(HC)), uint(0)); })().compute(H * H).setName('clearHash');

  const deposit = Fn(() => {
    const i = instanceIndex;
    If(i.lessThan(u.activeN).and(gl.element(i).w.lessThan(1.5)), () => {
      const P = pos.element(i), V = vel.element(i);
      const hx = clamp(int(floor(P.x.add(HALF))), 0, H - 1), hz = clamp(int(floor(P.z.add(HALF))), 0, H - 1);
      const base = uint(hz.mul(H).add(hx)).mul(HC).toVar();
      const slot = atomicAdd(hgrid.element(base), uint(1)).toVar();
      If(slot.lessThan(KSLOT), () => { atomicStore(hgrid.element(base.add(1).add(slot)), i); });
      const g = uint(gidx(gcell(P.x, P.z))).mul(4).toVar();
      atomicAdd(dacc.element(g), int(1));
      atomicAdd(dacc.element(g.add(1)), int(V.x.mul(FP)));
      atomicAdd(dacc.element(g.add(2)), int(V.y.mul(FP)));
      If(lp.element(i).w.lessThan(0), () => { atomicAdd(dacc.element(g.add(3)), int(FP)); });
    });
  })().compute(NMAX).setName('deposit');

  // ---------------------------------------------------------------------------------- 2. grids to fields
  const resolve = Fn(() => {
    const g = instanceIndex.mul(4);
    raw.element(instanceIndex).assign(vec4(float(atomicLoad(dacc.element(g))), float(atomicLoad(dacc.element(g.add(1)))).div(FP), float(atomicLoad(dacc.element(g.add(2)))).div(FP), float(atomicLoad(dacc.element(g.add(3)))).div(FP)));
    atomicStore(dacc.element(g), int(0)); atomicStore(dacc.element(g.add(1)), int(0)); atomicStore(dacc.element(g.add(2)), int(0)); atomicStore(dacc.element(g.add(3)), int(0));
  })().compute(G2).setName('resolve');

  const blur = Fn(() => {
    const i = int(instanceIndex), c = ivec2(i.mod(G), i.div(G)).toConst();
    const S = vec3(0).toVar(), L = float(0).toVar();
    const w3 = [0.25, 0.5, 0.25], w5 = [0.0625, 0.25, 0.375, 0.25, 0.0625];
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
      const r = raw.element(gidx(c.add(ivec2(dx, dz)))).toConst();
      if (Math.abs(dx) <= 1 && Math.abs(dz) <= 1) S.addAssign(r.xyz.mul(w3[dx + 1] * w3[dz + 1]));
      L.addAssign(r.w.mul(w5[dx + 2] * w5[dz + 2]));
    }
    dens.element(instanceIndex).assign(vec4(S.x.div(CELL * CELL), S.y.div(max(S.x, 0.05)), S.z.div(max(S.x, 0.05)), L.div(CELL * CELL)));
  })().compute(G2).setName('blur');

  // light: lamps and stage (baked), carried and flying lanterns (deposited), and a handful of moving sources
  const lum = (c) => dot(c.xyz, vec3(0.3, 0.5, 0.2));
  const light = Fn(() => {
    const i = int(instanceIndex), c = ivec2(i.mod(G), i.div(G)).toConst();
    const wp = vec2(c).mul(CELL).add(CELL / 2 - HALF).toConst();
    const D = dens.element(instanceIndex).toConst();
    const flick = sin(u.time.mul(7.3).add(float(c.x).mul(1.7)).add(float(c.y).mul(2.3))).mul(0.04).add(1);
    const col = textureLoad(lampTex, c).rgb.mul(u.lampGain).mul(flick).add(textureLoad(stageTex, c).rgb.mul(u.stageTint).mul(u.stageGain)).toVar();
    col.addAssign(vec3(1.0, 0.56, 0.2).mul(D.w.mul(u.lanternGain)));
    Loop({ start: int(0), end: int(NEMIT), type: 'int', condition: '<' }, ({ i: k }) => {
      const e = u.emit.element(k), ec = u.emitCol.element(k);
      const d = wp.sub(e.xy), r2 = e.z.mul(e.z);
      col.addAssign(ec.rgb.mul(e.w.div(dot(d, d).div(r2).add(1).pow(1.5))));
    });
    const prev = litBuf.element(instanceIndex).toConst();
    const out = mix(prev.rgb, col, 0.3).toConst();
    litBuf.element(instanceIndex).assign(vec4(out, D.x));
    textureStore(storageTexture(litTex).setAccess(NodeAccess.WRITE_ONLY), uvec2(c), vec4(out, D.x));
    // which way the light is coming from, from the slope of last frame's field
    const lx0 = lum(litBuf.element(gidx(c.add(ivec2(-1, 0))))), lx1 = lum(litBuf.element(gidx(c.add(ivec2(1, 0)))));
    const lz0 = lum(litBuf.element(gidx(c.add(ivec2(0, -1))))), lz1 = lum(litBuf.element(gidx(c.add(ivec2(0, 1)))));
    const g = vec2(lx1.sub(lx0), lz1.sub(lz0)), here = lum(prev).add(0.02);
    const dir = g.div(max(length(g), 1e-5)).mul(clamp(length(g).div(here).mul(1.6), 0, 1));
    textureStore(storageTexture(fluxTex).setAccess(NodeAccess.WRITE_ONLY), uvec2(c), vec4(dir, D.x, D.w));
  })().compute(G2).setName('light');

  // ---------------------------------------------------------------------------------- 3. the way to each place
  const eik = (src, dst) => Fn(() => {
    const i = int(instanceIndex), ci = i.mod(G2), f = i.div(G2), c = ivec2(ci.mod(G), ci.div(G)).toConst();
    const st = fstat.element(instanceIndex).toConst();
    const BIG = float(1e4);
    const out = float(0).toVar();
    If(st.lessThan(-0.5), () => { out.assign(BIG); }).ElseIf(st.greaterThan(0.5), () => {
      const at = (dx, dz) => { const q = c.add(ivec2(dx, dz)); const ok = q.x.greaterThanEqual(0).and(q.x.lessThan(G)).and(q.y.greaterThanEqual(0)).and(q.y.lessThan(G)); return sel(ok, src.element(f.mul(G2).add(gidx(q))), BIG); };
      const a = min(at(-1, 0), at(1, 0)).toVar(), b = min(at(0, -1), at(0, 1)).toVar();
      const D = dens.element(ci).toConst();
      const wp = vec2(c).mul(CELL).add(CELL / 2 - HALF).toConst();
      const cost = float(1).add(max(D.x.sub(0.7), 0).mul(0.55)).toVar();
      Loop({ start: int(0), end: int(NREP), type: 'int', condition: '<' }, ({ i: k }) => {
        const r = u.rep.element(k); const d = length(wp.sub(r.xy));
        cost.addAssign(fall(r.z.mul(1.5), r.z.mul(0.5), d).mul(r.w).mul(1.5));
      });
      const lo = min(a, b), hi = max(a, b);
      const two = lo.add(hi).add(sqrt(max(cost.mul(cost).mul(2).sub(hi.sub(lo).mul(hi.sub(lo))), 0))).mul(0.5);
      out.assign(min(sel(hi.sub(lo).greaterThanEqual(cost), lo.add(cost), two), BIG));
    });
    dst.element(instanceIndex).assign(out);
  })().compute(NF * G2).setName('eikonal');
  const eikAB = eik(phiA, phiB), eikBA = eik(phiB, phiA);

  // ---------------------------------------------------------------------------------- 4. people
  const pickGoal = (h) => {
    let g = float(NF - 1);
    for (let k = NF - 2; k >= 0; k--) g = sel(h.lessThan(u.weights.element(k)), float(k), g);
    return g;
  };
  const angDiff = (a, b) => { const d = a.sub(b); return d.sub(floor(d.div(6.2832).add(0.5)).mul(6.2832)); };

  const update = Fn(() => {
    const i = instanceIndex;
    const P = pos.element(i).toVar(), V = vel.element(i).toVar(), Gl = gl.element(i).toVar(), S = seed.element(i).toConst();
    const p = P.xz.toVar(), v = V.xy.toVar(), y = P.y.toVar(), heading = P.w.toVar(), phase = V.z.toVar();
    const cur = floor(V.w.mod(32)).toVar(), prev = floor(V.w.div(32)).toVar();
    const goal = Gl.x.toVar(), timer = Gl.y.toVar(), blend = Gl.z.toVar(), mode = Gl.w.toVar();
    const dt = u.dt;
    const want = float(0).toVar();                    // clip wanted this frame
    const speed = float(0).toVar();

    If(i.greaterThanEqual(u.activeN), () => {
      mode.assign(2); p.assign(vec2(0, 900)); y.assign(-50);
    }).ElseIf(i.lessThan(SCRIPTED), () => {
      // performers, the procession and you: placed from outside
      const a = u.scr.element(i.mul(2)), b = u.scr.element(i.mul(2).add(1));
      v.assign(clamp(a.xz.sub(p).div(max(dt, 1e-3)), vec2(-3), vec2(3)));
      p.assign(a.xz); y.assign(a.y); heading.assign(a.w);
      mode.assign(sel(b.z.greaterThan(0.5), 1, 2));
      want.assign(b.x); speed.assign(b.y);
      phase.assign(fract(phase.add(b.y.mul(dt))));
    }).Else(() => {
      const present = S.x.lessThan(u.present);
      const kind = kindOf(S.z), scale = scaleOf(S.z);
      const hT = hash(i.add(uint(floor(u.time.mul(0.25)).mul(7919)))).toConst();            // changes every four seconds
      If(mode.greaterThan(1.5), () => {
        p.assign(vec2(0, 900)); y.assign(-50); v.assign(vec2(0));
        If(present, () => {
          // walk in from one of the streets
          const e = u.exits.element(int(hash(i.add(uint(17))).mul(EXITS.length)).add(int(hT.mul(1.999))).mod(EXITS.length));
          const inward = normalize(e.xy).negate();
          // only when there is room in the street mouth, and not everybody in the same frame: the streets set the rate
          const hF = hash(i.add(uint(floor(u.time.mul(60))).mul(uint(2654435))));
          const q = e.xy.add(inward.mul(hash(i.add(uint(5))).mul(12).sub(2))).add(vec2(inward.y, inward.x.negate()).mul(hF.sub(0.5).mul(14))).toConst();
          const room = dens.element(gidx(gcell(q.x, q.y))).x.lessThan(1.15);
          If(room.and(fract(hF.mul(97.31)).lessThan(dt.mul(4))), () => {
            p.assign(q);
            mode.assign(0); goal.assign(pickGoal(hash(i.add(uint(floor(u.time.mul(3)))))));
            timer.assign(200); heading.assign(atan(inward.x, inward.y)); y.assign(0);
          });
        });
      }).Else(() => {
        // ---- where to
        timer.subAssign(dt);
        const lead = i.sub(uint(S.w)).toConst(), follower = S.w.greaterThan(0.5);
        If(present.not().and(goal.notEqual(F.exit)), () => { goal.assign(F.exit); mode.assign(0); timer.assign(400); });
        If(present.and(u.hold.lessThan(0.5)), () => {
          If(follower, () => {
            const lg = gl.element(lead).toConst();
            If(lg.w.lessThan(1.5).and(lg.x.notEqual(goal)), () => { goal.assign(lg.x); mode.assign(0); timer.assign(200); });
          }).ElseIf(timer.lessThan(0), () => {
            goal.assign(pickGoal(hash(i.add(uint(floor(u.time.mul(3)))))));
            mode.assign(0); timer.assign(200);
          });
        });
        const gi = int(goal).toConst();
        const centre = u.centres.element(gi).toConst();

        // ---- the potential of the goal: value and downhill direction, from the four cells around
        const gp = p.add(HALF).div(CELL).sub(0.5).toConst(), gb = floor(gp).toConst(), gf = gp.sub(gb).toConst(), gc = ivec2(gb).toConst();
        const fo = gi.mul(G2);
        const p00 = phiA.element(fo.add(gidx(gc))).toConst(), p10 = phiA.element(fo.add(gidx(gc.add(ivec2(1, 0))))).toConst();
        const p01 = phiA.element(fo.add(gidx(gc.add(ivec2(0, 1))))).toConst(), p11 = phiA.element(fo.add(gidx(gc.add(ivec2(1, 1))))).toConst();
        const lowest = min(min(p00, p10), min(p01, p11)).toConst(), cap = lowest.add(2.5);
        const q00 = min(p00, cap), q10 = min(p10, cap), q01 = min(p01, cap), q11 = min(p11, cap);
        const grad = vec2(mix(q10.sub(q00), q11.sub(q01), gf.y), mix(q01.sub(q00), q11.sub(q10), gf.x)).toConst();
        const phi = mix(mix(q00, q10, gf.x), mix(q01, q11, gf.x), gf.y).toConst();
        const gl2 = length(grad).toConst();
        const dir = sel(gl2.greaterThan(0.02), grad.div(max(gl2, 1e-4)).negate(), vec2(0)).toVar();

        // ---- the crowd here and a step ahead
        const D0 = dens.element(gidx(gcell(p.x, p.y))).toConst();
        const ahead = p.add(dir.mul(1.7)).toConst();
        const D1 = dens.element(gidx(gcell(ahead.x, ahead.y))).toConst();
        const rhoA = max(D1.x, D0.x.mul(0.6)).toConst();
        const v0 = mix(0.85, 1.5, S.y).mul(sel(kind.equal(2), 0.68, sel(kind.equal(1), 0.9, 1))).toConst();
        const isShow = goal.lessThan(2.5);
        const stopRho = mix(1.1, 2.5, fract(S.y.mul(7.31))).toConst();        // how packed they will stand to watch
        const wv = vec2(0).toVar();

        If(mode.lessThan(0.5), () => {
          const slow = smoothstep(0.9, 3.6, rhoA).mul(0.97).oneMinus();
          wv.assign(dir.mul(v0).mul(slow));
          // meet a stream coming the other way: keep to the right of it
          const against = max(dot(D1.yz, dir).negate(), 0).mul(smoothstep(0.25, 1.4, D1.x));
          wv.addAssign(vec2(dir.y.negate(), dir.x).mul(min(against.mul(0.9), 0.75)));
          // arriving
          If(goal.equal(F.exit), () => {
            If(phi.lessThan(1.6), () => { mode.assign(2); });
          }).ElseIf(isShow, () => {
            If(phi.lessThan(1.3).or(phi.lessThan(34).and(rhoA.greaterThan(stopRho))).or(phi.lessThan(40).and(D0.x.greaterThan(3.0))), () => { mode.assign(1); timer.assign(centre.w.mul(S.y.mul(1.2).add(0.5))); });
          }).Else(() => {
            If(phi.lessThan(mix(1.2, 5.5, fract(S.z.mul(91.7)))).or(phi.lessThan(12).and(rhoA.greaterThan(2.0))), () => { mode.assign(1); timer.assign(centre.w.mul(S.y.mul(1.2).add(0.5))); });
          });
        }).Else(() => {
          // staying: watchers still close up on a gap in front of them
          If(isShow.and(rhoA.lessThan(stopRho.mul(0.55))).and(phi.greaterThan(1.3)).and(u.hold.lessThan(0.5)), () => { wv.assign(dir.mul(0.45)); });
        });
        If(u.hold.greaterThan(0.5).and(present), () => { wv.assign(vec2(0)); mode.assign(1); timer.assign(max(timer, hash(i.add(uint(3))).mul(25))); });

        // ---- stay with your people
        If(follower, () => {
          const LP = pos.element(lead).toConst();
          const lf = vec2(sin(LP.w), cos(LP.w)), lr = vec2(lf.y, lf.x.negate());
          const slotP = LP.xz.add(lr.mul(sel(S.w.lessThan(1.5), 0.62, sel(S.w.lessThan(2.5), -0.62, 0)))).sub(lf.mul(sel(S.w.greaterThan(2.5), 0.7, 0.05)));
          const to = slotP.sub(p), dL = length(to).toConst();
          If(dL.greaterThan(0.5).and(dL.lessThan(40)).and(gl.element(lead).w.lessThan(1.5)), () => {
            wv.assign(mix(wv, to.div(dL).mul(min(v0.mul(1.3), dL.mul(1.2))), smoothstep(0.5, 3.0, dL)));
          });
        });

        // ---- make room for the procession, and a little for you
        Loop({ start: int(0), end: int(NREP), type: 'int', condition: '<' }, ({ i: k }) => {
          const r = u.rep.element(k); const d = p.sub(r.xy), dl = length(d).toConst();
          If(dl.lessThan(r.z), () => { wv.addAssign(d.div(max(dl, 0.05)).mul(r.z.sub(dl).div(r.z)).mul(r.w).mul(2.2)); });
        });

        // ---- neighbours: push apart what overlaps, and step round what is about to
        const push = vec2(0).toVar(), steer = vec2(0).toVar();
        const myR = scale.mul(0.235).toConst();
        const fwd = sel(length(v).greaterThan(0.15), v.div(max(length(v), 1e-4)), vec2(sin(heading), cos(heading))).toConst();
        const hx = clamp(int(floor(p.x.add(HALF))), 1, H - 2).toConst(), hz = clamp(int(floor(p.y.add(HALF))), 1, H - 2).toConst();
        for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
          const base = uint(hz.add(dz).mul(H).add(hx.add(dx))).mul(HC).toConst();
          const n = min(atomicLoad(hgrid.element(base)), uint(KSLOT)).toConst();
          Loop({ start: uint(0), end: n, type: 'uint', condition: '<' }, ({ i: s }) => {
            const j = atomicLoad(hgrid.element(base.add(1).add(s))).toConst();
            If(j.notEqual(i), () => {
              const Q = pos.element(j).toConst();
              const d = p.sub(Q.xz).toVar(), dl = length(d).toVar();
              If(dl.lessThan(1e-3), () => { const a = hash(i.add(j)).mul(6.283); d.assign(vec2(cos(a), sin(a)).mul(0.01)); dl.assign(0.01); });
              const Rr = myR.add(sel(j.lessThan(SCRIPTED), 0.34, 0.225)).toConst();
              If(dl.lessThan(Rr), () => {
                push.addAssign(d.div(dl).mul(Rr.sub(dl)));
              }).ElseIf(dl.lessThan(1.25), () => {
                const aheadness = dot(d.negate().div(dl), fwd);
                const vj = vel.element(j).xy;
                const closing = max(dot(v.sub(vj), d.negate().div(dl)), 0);
                const side = fwd.x.mul(d.y.negate()).sub(fwd.y.mul(d.x.negate()));        // which side of my path they are on
                steer.addAssign(vec2(fwd.y, fwd.x.negate()).mul(sel(side.greaterThan(0), 1, -1)).mul(max(aheadness, 0)).mul(closing).mul(float(1.25).sub(dl)));
              });
            });
          });
        }
        wv.addAssign(clamp(steer.mul(0.9), vec2(-0.6), vec2(0.6)));

        // ---- move
        v.addAssign(wv.sub(v).mul(min(dt.mul(3.2), 1)));
        const pl = length(push).toConst();
        If(pl.greaterThan(1e-4), () => {
          const n = push.div(pl);
          v.subAssign(n.mul(min(dot(v, n), 0).mul(0.7)));
          p.addAssign(n.mul(min(pl.mul(0.6), 0.09)));
        });
        const sp0 = length(v).toConst();
        v.mulAssign(min(1, v0.mul(1.45).div(max(sp0, 1e-3))));
        p.addAssign(v.mul(dt));
        // walls: the baked distance to the nearest thing you cannot walk through
        const wuv = p.add(HALF).div(H).toConst(), e = 0.6 / H;
        const sd = texture(wallTex, wuv).level(0).r.toConst();
        If(sd.lessThan(0.45), () => {
          const gw = vec2(texture(wallTex, wuv.add(vec2(e, 0))).level(0).r.sub(texture(wallTex, wuv.sub(vec2(e, 0))).level(0).r), texture(wallTex, wuv.add(vec2(0, e))).level(0).r.sub(texture(wallTex, wuv.sub(vec2(0, e))).level(0).r));
          const wn = gw.div(max(length(gw), 1e-4)).toConst();
          p.addAssign(wn.mul(min(float(0.45).sub(sd), 0.12)));
          v.subAssign(wn.mul(min(dot(v, wn), 0)));
        });
        p.assign(clamp(p, vec2(-HALF + 2), vec2(HALF - 2)));
        y.assign(bridgeY(p.x, p.y));
        speed.assign(length(v));

        // ---- which way to face
        const moving = speed.greaterThan(sel(cur.equal(CLIP.walk).or(cur.equal(CLIP.brisk)).or(cur.equal(CLIP.carry)).or(cur.equal(CLIP.elder)).or(cur.equal(CLIP.shuffle)), 0.1, 0.28)).toConst();
        const toPlayer = u.player.xz.sub(p).toConst(), dPl = length(toPlayer).toConst();
        const greets = dPl.lessThan(6.5).and(moving.not()).and(fract(S.z.mul(17.3).add(hT.mul(0.37))).lessThan(0.4)).and(u.hold.lessThan(0.5)).toConst();
        const face = heading.toVar();
        If(moving, () => { face.assign(atan(v.x, v.y)); }).ElseIf(greets, () => { face.assign(atan(toPlayer.x, toPlayer.y)); }).ElseIf(u.hold.greaterThan(0.5), () => {
          const tb = vec2(BELL.x, BELL.z).sub(p); face.assign(atan(tb.x, tb.y).add(fract(S.z.mul(31.1)).sub(0.5).mul(0.9)));
        }).ElseIf(mode.greaterThan(0.5), () => {
          const tc = centre.xy.sub(p);
          const fz = riverZ(p.x).sub(p.y);
          face.assign(sel(centre.z.lessThan(0.5), atan(tc.x, tc.y), sel(centre.z.lessThan(1.5), atan(dir.x, dir.y.add(1e-4)), sel(centre.z.lessThan(2.5), sel(fz.greaterThan(0), 0.0, 3.1416).add(fract(S.z.mul(31.1)).sub(0.5).mul(0.8)), heading))));
          If(centre.z.lessThan(1.5).and(centre.z.greaterThan(0.5)).and(gl2.lessThan(0.02)), () => { face.assign(heading); });
        });
        heading.addAssign(angDiff(face, heading).mul(min(dt.mul(sel(moving, 7, 3.5)), 1)));

        // ---- what the body is doing
        const delay = length(p.sub(vec2(BELL.x, BELL.z))).div(55).add(hash(i.add(uint(41))).mul(2.2)).toConst();
        const rel = u.releaseT.sub(delay).toConst();
        const hS = fract(S.z.mul(7.77)).toConst();
        If(moving, () => {
          want.assign(sel(kind.equal(2), CLIP.elder, sel(speed.lessThan(sel(cur.equal(CLIP.shuffle), 0.72, 0.5)), CLIP.shuffle, sel(speed.greaterThan(1.32), CLIP.brisk, sel(hS.lessThan(0.3), CLIP.carry, CLIP.walk)))));
        }).ElseIf(u.raiseT.greaterThan(delay.mul(0.6)).and(rel.lessThan(0)), () => { want.assign(CLIP.raise); })
          .ElseIf(rel.greaterThan(0).and(rel.lessThan(7)), () => { want.assign(CLIP.release); })
          .ElseIf(u.cheer.greaterThan(fract(hT.add(hS)).mul(0.9).add(0.05)), () => { want.assign(CLIP.cheer); })
          .ElseIf(greets, () => { want.assign(CLIP.wave); })
          .ElseIf(mode.lessThan(0.5), () => { want.assign(CLIP.idle); })
          .ElseIf(isShow, () => {
            const ap = u.applause.element(gi);
            want.assign(sel(goal.equal(F.drums).and(hS.lessThan(0.3)), CLIP.dance, sel(ap.greaterThan(fract(hT.mul(3.3).add(hS))), CLIP.cheer, CLIP.watch)));
          }).ElseIf(goal.equal(F.bank), () => { want.assign(sel(hS.lessThan(0.45).and(kind.notEqual(2)), CLIP.sit, CLIP.watch)); })
          .Else(() => { want.assign(sel(hS.lessThan(0.5), CLIP.idle, CLIP.watch)); });
        const ci = int(want);
        const rate = clipRate.element(ci), stride = clipStride.element(ci);
        phase.assign(fract(phase.add(sel(rate.greaterThan(0), dt.mul(rate).mul(S.y.mul(0.24).add(0.88)), speed.mul(dt).div(stride.mul(scale))))));
      });
    });

    If(want.notEqual(cur), () => { prev.assign(cur); cur.assign(want); blend.assign(0); });
    blend.assign(min(blend.add(dt.div(0.32)), 1));
    pos.element(i).assign(vec4(p.x, y, p.y, heading));
    vel.element(i).assign(vec4(v, phase, cur.add(prev.mul(32))));
    gl.element(i).assign(vec4(goal, timer, blend, mode));
  })().compute(NMAX).setName('people');

  // ---------------------------------------------------------------------------------- 5. lanterns in the air
  const lanterns = Fn(() => {
    const i = instanceIndex;
    const L = lp.element(i).toVar(), Q = lq.element(i).toVar(), P = pos.element(i).toConst(), S = seed.element(i).toConst();
    const dt = u.dt;
    If(u.releaseT.lessThan(0), () => { L.w.assign(-1); }).ElseIf(L.w.lessThan(0), () => {
      const delay = sel(i.equal(0), 0, length(P.xz.sub(vec2(BELL.x, BELL.z))).div(55).add(hash(i.add(uint(41))).mul(2.2))).add(1.1);   // you let go with the first of them
      If(u.releaseT.greaterThan(delay).and(i.lessThan(u.activeN)).and(gl.element(i).w.lessThan(1.5)), () => {
        const sc = scaleOf(S.z);
        L.assign(vec4(P.x.sub(cos(P.w).mul(0.2)), P.y.add(sc.mul(1.95)), P.z.add(sin(P.w).mul(0.2)), 0));
        Q.assign(vec4(0, 0.5, 0, hash(i.add(uint(99)))));
      });
    }).Else(() => {
      const h = L.y, sd = Q.w;
      const rise = mix(1.1, 2.3, sd).mul(smoothstep(0, 2.5, L.w).mul(0.75).add(0.25));
      const t = u.time.mul(0.11), q = L.xyz.mul(0.021);
      const gust = vec3(sin(q.z.mul(1.3).add(t)).add(sin(q.y.mul(2.1).sub(t.mul(1.3)))), 0, sin(q.x.mul(1.1).sub(t.mul(0.8))).add(sin(q.y.mul(1.7).add(t))));
      const q2 = L.xyz.mul(0.13).add(sd.mul(40)), t2 = u.time.mul(0.5);
      const flutter = vec3(sin(q2.y.add(t2)).mul(cos(q2.z.sub(t2))), 0, cos(q2.y.sub(t2.mul(1.2))).mul(sin(q2.x.add(t2))));
      const windH = smoothstep(2, 70, h);
      const target = u.wind.mul(windH.mul(3.2).add(0.15)).add(gust.mul(windH.mul(0.9).add(0.12))).add(flutter.mul(0.35)).add(vec3(0, rise, 0));
      Q.xyz.assign(mix(Q.xyz, target, min(dt.mul(0.9), 1)));
      L.xyz.addAssign(Q.xyz.mul(dt)); L.w.addAssign(dt);
      // its light on the people below
      If(h.lessThan(60).and(abs(L.x).lessThan(HALF)).and(abs(L.z).lessThan(HALF)), () => {
        atomicAdd(dacc.element(uint(gidx(gcell(L.x, L.z))).mul(4).add(3)), int(float(FP * 1.6).div(h.mul(h).div(64).add(1))));
      });
    });
    lp.element(i).assign(L); lq.element(i).assign(Q);
  })().compute(NMAX).setName('lanterns');

  // ---------------------------------------------------------------------------------- 6. who is drawn how
  const lodReset = Fn(() => { for (const d of draws) atomicStore(d.node.element(0).get('instanceCount'), uint(0)); })().compute(1).setName('lodReset');
  const classify = Fn(() => {
    const i = instanceIndex;
    If(i.lessThan(u.activeN).and(gl.element(i).w.lessThan(1.5)), () => {
      const P = pos.element(i);
      const c = u.viewProj.mul(vec4(P.x, P.y.add(0.9), P.z, 1)).toConst();
      If(c.w.greaterThan(-1.5).and(abs(c.x).lessThan(c.w.add(2.2))).and(abs(c.y).lessThan(c.w.add(2.6))), () => {
        const d = length(vec3(P.x, P.y.add(0.9), P.z).sub(u.cam)).toConst();
        const put = (k, cap) => { const s = atomicAdd(draws[k].node.element(0).get('instanceCount'), uint(1)).toConst(); If(s.lessThan(cap), () => { lists[k].element(s).assign(i); }); };
        If(d.lessThan(u.d0.mul(1.15)), () => { put(0, CAP0); });
        If(d.greaterThanEqual(u.d0).and(d.lessThan(u.d1.mul(1.15))), () => { put(1, CAP1); });
        If(d.greaterThanEqual(u.d1), () => { put(2, NMAX); });
      });
    });
  })().compute(NMAX).setName('classify');
  const lodClamp = Fn(() => {
    [CAP0, CAP1, NMAX].forEach((cap, k) => { const n = draws[k].node.element(0).get('instanceCount'); const c = atomicLoad(n).toConst(); lodOut.element(k).assign(c); atomicStore(n, min(c, uint(cap))); });
  })().compute(1).setName('lodClamp');

  // ---------------------------------------------------------------------------------- 7. numbers for the CPU
  // stats: [people, sum of density * 1000, max density * 1000, overlapping pairs * 2, lanterns up, moving, density at probe * 1000]
  const statsReset = Fn(() => { atomicStore(stats.element(instanceIndex), uint(0)); })().compute(8).setName('statsReset');
  const statsPass = Fn(() => {
    const i = instanceIndex;
    If(i.equal(0), () => { atomicStore(stats.element(6), uint(dens.element(gidx(gcell(u.probe.x, u.probe.z))).x.mul(1000))); atomicStore(stats.element(7), uint(length(dens.element(gidx(gcell(u.probe.x, u.probe.z))).yz).mul(1000))); });
    If(lp.element(i).w.greaterThanEqual(0).and(lp.element(i).w.lessThan(130)), () => { atomicAdd(stats.element(4), uint(1)); });
    If(i.lessThan(u.activeN).and(gl.element(i).w.lessThan(1.5)), () => {
      const P = pos.element(i).toConst(), p = P.xz;
      atomicAdd(stats.element(0), uint(1));
      If(length(vel.element(i).xy).greaterThan(0.25), () => { atomicAdd(stats.element(5), uint(1)); });
      const hx = clamp(int(floor(p.x.add(HALF))), 1, H - 2).toConst(), hz = clamp(int(floor(p.y.add(HALF))), 1, H - 2).toConst();
      const near = float(0).toVar(), over = uint(0).toVar();
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const base = uint(hz.add(dz).mul(H).add(hx.add(dx))).mul(HC).toConst();
        const n = min(atomicLoad(hgrid.element(base)), uint(KSLOT)).toConst();
        Loop({ start: uint(0), end: n, type: 'uint', condition: '<' }, ({ i: s }) => {
          const j = atomicLoad(hgrid.element(base.add(1).add(s))).toConst();
          If(j.notEqual(i), () => {
            const d = length(p.sub(pos.element(j).xz));
            If(d.lessThan(0.3), () => { over.addAssign(1); });
            If(d.lessThan(1.0), () => { near.addAssign(1); });
          });
        });
      }
      // local density: the people within a metre, me included, over that disc
      const rho = near.add(1).div(Math.PI).mul(1000);
      atomicAdd(stats.element(1), uint(rho)); atomicMax(stats.element(2), uint(rho)); atomicAdd(stats.element(3), over);
    });
  })().compute(NMAX).setName('stats');

  const frame = [clearHash, deposit, resolve, blur, light, eikAB, eikBA, eikAB, eikBA, update, lanterns];
  const lod = [lodReset, classify, lodClamp];

  return {
    pos, vel, gl, seed, lp, lq, dens, litTex, fluxTex, wallTex, phiA, fstat, hgrid, stats, lodOut, draws, lists, u, clipRate,
    frame, lod, statsReset, statsPass, helpers: { kindOf, scaleOf, bridgeY, riverZ },
  };
}
