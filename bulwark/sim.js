// Bulwark: the horde, simulated on the GPU (the crowd machinery is adapted from festival/sim.js).
//
// Every frame every attacker is written into a 1 m hash grid (for shoving the few people they touch) and
// a 2 m grid of headcount, momentum, torchlight and the heat of whoever is on fire. One potential field
// to the gate is relaxed a few eikonal iterations a frame on the 2 m grid; its cost rises with the crush,
// with fire, with caltrops and steeply with any barricade still standing above the pile in front of it,
// so the horde flows round a palisade to whatever gap you left, and only when there is none does it stop
// and hack. The fallen are deposited into a 1 m height field that slumps to its angle of repose; everyone
// stands on it, so a barricade that has had enough bodies piled against it can simply be walked over.
// Fire is a field too: burning oil feeds it, burning people feed it, and in a packed crowd it jumps.
//
// An attacker is in one of: 0 waiting to cross the ridge, 1 on their feet, 2 hacking (a barricade or a
// champion), 3 thrown through the air, 4 falling, 5 fallen, 6 through the gate, 7 gone.

import * as THREE from 'three/webgpu';
import {
  Fn, If, Loop, instancedArray, instanceIndex, uniform, uniformArray, struct, storage, storageTexture, textureStore, texture, textureLoad,
  int, uint, ivec2, uvec2, vec2, vec3, vec4, float, atomicAdd, atomicLoad, atomicStore,
  clamp, max, min, mix, sin, cos, abs, exp, floor, fract, atan, normalize, length, dot, sqrt, smoothstep, select, hash, NodeAccess,
} from 'three/tsl';
import { HALF, H, G, CELL, BODY_H, KINDS, DEPTH } from './levels.js';
import { CLIPS, CLIP, FRAMES } from './rig.js';
const fall = (hi, lo, x) => smoothstep(lo, hi, x).oneMinus();
const sel = (c, a, b) => select(c, typeof a === 'number' ? float(a) : a, typeof b === 'number' ? float(b) : b);

export const NMAX = 65536, SCRIPTED = 4, KSLOT = 7, NBAR = 40, NCAL = 16, NIMP = 16, NBOLT = 8, NSLICK = 10, NEMIT = 16;
export const CAP0 = 2048, CAP1 = 20000;
// stats layout (uint): cumulative [0,40) barricade damage, [48,64) caltrop wear, [64,68) hero contacts, [72,80) kills by cause, 80 breached
// per frame: 81 alive, 82 burning, 83 hacking, 84 waiting, 85 dead, [96, 352) a 16 x 16 headcount map
export const ST = { bar: 0, cal: 48, hero: 64, kill: 72, breach: 80, alive: 81, burning: 82, hacking: 83, waiting: 84, dead: 85, map: 96, N: 352 };
export const CAUSES = ['arrows', 'fire', 'stones', 'bolts', 'champions', 'caltrops', 'the gorge', 'the crush'];
const HC = KSLOT + 1, G2 = G * G, H2 = H * H, FP = 64;

export function createSim(renderer) {
  const pos = instancedArray(NMAX, 'vec4').setName('pos');           // x, y, z, heading
  const vel = instancedArray(NMAX, 'vec4').setName('vel');           // vx, vz, phase, clip now + 32 * clip before
  const st = instancedArray(NMAX, 'vec4').setName('state');          // mode, timer, blend, hit points
  // waiting: when, where x, where z, kind + 3 torch + look; once over the ridge: burning, vertical speed, cause, the same w
  const seed = instancedArray(NMAX, 'vec4').setName('seed');

  const hgrid = instancedArray(H2 * HC, 'uint').toAtomic().setName('hash');
  const dacc = instancedArray(G2 * 4, 'int').toAtomic().setName('deposit');
  const facc = instancedArray(G2, 'int').toAtomic().setName('heatAcc');
  const raw = instancedArray(G2, 'vec4').setName('raw');
  const dens = instancedArray(G2, 'vec4').setName('dens');          // people per m2, mean vx, mean vz, fire
  const torchL = instancedArray(G2, 'float').setName('torchLight');
  const fireRaw = instancedArray(G2, 'float').setName('fireRaw');
  const phiA = instancedArray(G2, 'vec2').setName('phiA'), phiB = instancedArray(G2, 'vec2').setName('phiB');   // distance to the gate; -1 wall, 0 gate, else how slow the ground is
  const pileA = instancedArray(H2, 'float').setName('pileA'), pileB = instancedArray(H2, 'float').setName('pileB');
  const pacc = instancedArray(H2, 'int').toAtomic().setName('pileAcc');
  const blk = instancedArray(H2, 'vec4').setName('block');            // barricade top above ground, which barricade, walkable, -
  const stats = instancedArray(ST.N, 'uint').toAtomic().setName('stats');
  const lodOut = instancedArray(4, 'uint').setName('lodOut');
  const litBuf = instancedArray(G2, 'vec4').setName('litPrev');

  const half = (a) => { const o = new Uint16Array(a.length); for (let k = 0; k < a.length; k++) o[k] = THREE.DataUtils.toHalfFloat(Math.min(60000, a[k])); return o; };
  const wallTex = new THREE.DataTexture(half(new Float32Array(H2)), H, H, THREE.RedFormat, THREE.HalfFloatType);
  wallTex.magFilter = wallTex.minFilter = THREE.LinearFilter; wallTex.generateMipmaps = false;
  const lampTex = new THREE.DataTexture(half(new Float32Array(G2 * 4)), G, G, THREE.RGBAFormat, THREE.HalfFloatType);
  lampTex.magFilter = lampTex.minFilter = THREE.NearestFilter; lampTex.generateMipmaps = false;
  const mkStore = () => { const t = new THREE.StorageTexture(G, G); t.type = THREE.HalfFloatType; t.magFilter = t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; return t; };
  const litTex = mkStore(), fluxTex = mkStore();

  const drawStruct = struct({ indexCount: 'uint', instanceCount: { type: 'uint', atomic: true }, firstIndex: 'uint', baseVertex: 'uint', firstInstance: 'uint' }, 'DrawArgs');
  const mkDraw = () => { const a = new THREE.IndirectStorageBufferAttribute(new Uint32Array(5), 5); return { attr: a, node: storage(a, drawStruct, 1) }; };
  const draws = [mkDraw(), mkDraw(), mkDraw()];
  const lists = [instancedArray(CAP0, 'uint').setName('list0'), instancedArray(CAP1, 'uint').setName('list1'), instancedArray(NMAX, 'uint').setName('list2')];

  const V4 = (n, w = 0) => Array.from({ length: n }, () => new THREE.Vector4(0, 0, 0, w));
  const u = {
    dt: uniform(1 / 60), time: uniform(0), clock: uniform(0), frame: uniform(0, 'uint'), activeN: uniform(0, 'uint'),
    rout: uniform(0), arrowP: uniform(0), arrowZ: uniform(new THREE.Vector2(20, 50)), rally: uniform(0),
    scr: uniformArray(V4(SCRIPTED * 2), 'vec4'),                       // x y z heading; clip, phase speed, present, -
    heroZ: uniformArray(V4(SCRIPTED), 'vec4'),                          // x, z, reach, damage per second
    bars: uniformArray(V4(NBAR * 2), 'vec4'),                           // ax az bx bz; half thickness, height, -, standing
    cal: uniformArray(V4(NCAL), 'vec4'),                                // x z r strength
    imp: uniformArray(V4(NIMP), 'vec4'),                                // x z r power: stones landing this frame
    bolt: uniformArray(V4(NBOLT), 'vec4'),                              // a line of bolt this frame
    slick: uniformArray(V4(NSLICK), 'vec4'),                            // x z r burning
    emit: uniformArray(V4(NEMIT), 'vec4'), emitCol: uniformArray(V4(NEMIT), 'vec4'),
    lampGain: uniform(1), torchGain: uniform(2.4), fireGain: uniform(1.3),
    viewProj: uniform(new THREE.Matrix4()), cam: uniform(new THREE.Vector3()), d0: uniform(30), d1: uniform(90),
    probe: uniform(new THREE.Vector3()),
  };
  const kHP = uniformArray(KINDS.map((k) => k.hp), 'float'), kSpd = uniformArray(KINDS.map((k) => k.speed), 'float');
  const kScale = uniformArray(KINDS.map((k) => k.scale), 'float'), kChop = uniformArray(KINDS.map((k) => k.chop), 'float');
  const clipRate = uniformArray(CLIPS.map((c) => (c[1] > 0 ? 1 / c[1] : 0)), 'float');
  const clipStride = uniformArray(CLIPS.map((c) => c[2] || 1), 'float');

  // ---------------------------------------------------------------------------------- helpers
  const gcell = (x, z) => ivec2(clamp(int(floor(x.add(HALF).div(CELL))), 0, G - 1), clamp(int(floor(z.add(HALF).div(CELL))), 0, G - 1));
  const gidx = (c) => { const k = clamp(c, ivec2(0), ivec2(G - 1)); return k.y.mul(G).add(k.x); };
  const hidx = (c) => { const k = clamp(c, ivec2(0), ivec2(H - 1)); return k.y.mul(H).add(k.x); };
  const hcell = (x, z) => ivec2(int(floor(x.add(HALF))), int(floor(z.add(HALF))));
  const pileAt = (x, z) => {
    const q = vec2(x, z).add(HALF - 0.5), b = floor(q), f = q.sub(b), c = ivec2(b);
    const a00 = pileA.element(hidx(c)), a10 = pileA.element(hidx(c.add(ivec2(1, 0)))), a01 = pileA.element(hidx(c.add(ivec2(0, 1)))), a11 = pileA.element(hidx(c.add(ivec2(1, 1))));
    return mix(mix(a00, a10, f.x), mix(a01, a11, f.x), f.y);
  };
  const kindOf = (w) => floor(w).mod(3);
  const torchOf = (w) => w.greaterThanEqual(3);
  const look = (w) => fract(w);
  const scaleOf = (w, i) => sel(i.lessThan(SCRIPTED), 1.12, kScale.element(int(kindOf(w))).mul(fract(look(w).mul(53.17)).mul(0.14).add(0.93)));

  // ---------------------------------------------------------------------------------- 1. clear, deposit
  const clearHash = Fn(() => { atomicStore(hgrid.element(instanceIndex.mul(HC)), uint(0)); })().compute(H2).setName('clearHash');
  const clearFrame = Fn(() => {
    const i = instanceIndex;
    If(i.lessThan(5), () => { atomicStore(stats.element(uint(ST.alive).add(i)), uint(0)); });
    If(i.greaterThanEqual(16), () => { atomicStore(stats.element(uint(ST.map - 16).add(i)), uint(0)); });
  })().compute(256 + 16).setName('clearFrame');

  const deposit = Fn(() => {
    const i = instanceIndex;
    const M = st.element(i).x.toConst();
    If(i.lessThan(u.activeN), () => {
      const P = pos.element(i), X = seed.element(i);
      If(M.greaterThan(0.5).and(M.lessThan(3.5)), () => {
        const hc = clamp(hcell(P.x, P.z), ivec2(0), ivec2(H - 1));
        const base = uint(hc.y.mul(H).add(hc.x)).mul(HC).toVar();
        const slot = atomicAdd(hgrid.element(base), uint(1)).toVar();
        If(slot.lessThan(KSLOT), () => { atomicStore(hgrid.element(base.add(1).add(slot)), i); });
        If(i.greaterThanEqual(SCRIPTED), () => {
          const V = vel.element(i);
          const g = uint(gidx(gcell(P.x, P.z))).mul(4).toVar();
          atomicAdd(dacc.element(g), int(1));
          atomicAdd(dacc.element(g.add(1)), int(V.x.mul(FP)));
          atomicAdd(dacc.element(g.add(2)), int(V.y.mul(FP)));
          If(torchOf(X.w).and(X.x.lessThan(0.05)), () => { atomicAdd(dacc.element(g.add(3)), int(FP)); });
          atomicAdd(stats.element(ST.alive), uint(1));
          If(M.greaterThan(1.5).and(M.lessThan(2.5)), () => { atomicAdd(stats.element(ST.hacking), uint(1)); });
          const mc = clamp(ivec2(int(floor(P.x.add(HALF).div(16))), int(floor(P.z.add(HALF).div(16)))), ivec2(0), ivec2(15));
          atomicAdd(stats.element(uint(ST.map).add(uint(mc.y.mul(16).add(mc.x)))), uint(1));
        });
      });
      If(M.greaterThan(0.5).and(M.lessThan(5.5)).and(X.x.greaterThan(0.05)), () => {
        atomicAdd(facc.element(gidx(gcell(P.x, P.z))), int(X.x.mul(FP)));
        atomicAdd(stats.element(ST.burning), uint(1));
      });
      If(M.lessThan(0.5), () => { atomicAdd(stats.element(ST.waiting), uint(1)); });
      // the newly fallen join the pile
      If(M.greaterThan(4.5).and(M.lessThan(5.5)).and(st.element(i).y.lessThan(-5)), () => {
        atomicAdd(pacc.element(hidx(hcell(P.x, P.z))), int(1));
        st.element(i).y.assign(0);
      });
      If(M.greaterThan(3.5).and(M.lessThan(5.5)), () => { atomicAdd(stats.element(ST.dead), uint(1)); });
    });
  })().compute(NMAX).setName('deposit');

  // ---------------------------------------------------------------------------------- 2. grids to fields
  const resolve = Fn(() => {
    const g = instanceIndex.mul(4);
    raw.element(instanceIndex).assign(vec4(float(atomicLoad(dacc.element(g))), float(atomicLoad(dacc.element(g.add(1)))).div(FP), float(atomicLoad(dacc.element(g.add(2)))).div(FP), float(atomicLoad(dacc.element(g.add(3)))).div(FP)));
    atomicStore(dacc.element(g), int(0)); atomicStore(dacc.element(g.add(1)), int(0)); atomicStore(dacc.element(g.add(2)), int(0)); atomicStore(dacc.element(g.add(3)), int(0));
    const ci = int(instanceIndex), c = ivec2(ci.mod(G), ci.div(G));
    const wp = vec2(c).mul(CELL).add(CELL / 2 - HALF).toConst();
    const heat = float(atomicLoad(facc.element(instanceIndex))).div(FP * CELL * CELL).toVar();
    atomicStore(facc.element(instanceIndex), int(0));
    Loop({ start: int(0), end: int(NSLICK), type: 'int', condition: '<' }, ({ i: k }) => {
      const s = u.slick.element(k);
      heat.addAssign(fall(s.z, s.z.mul(0.65), length(wp.sub(s.xy))).mul(s.w).mul(1.6));
    });
    fireRaw.element(instanceIndex).assign(heat);
  })().compute(G2).setName('resolve');

  const blur = Fn(() => {
    const i = int(instanceIndex), c = ivec2(i.mod(G), i.div(G)).toConst();
    const S = vec3(0).toVar(), L = float(0).toVar(), Fh = float(0).toVar();
    const w3 = [0.25, 0.5, 0.25], w5 = [0.0625, 0.25, 0.375, 0.25, 0.0625];
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
      const k = gidx(c.add(ivec2(dx, dz)));
      const r = raw.element(k).toConst();
      if (Math.abs(dx) <= 1 && Math.abs(dz) <= 1) { S.addAssign(r.xyz.mul(w3[dx + 1] * w3[dz + 1])); Fh.addAssign(fireRaw.element(k).mul(w3[dx + 1] * w3[dz + 1] * (dx === 0 && dz === 0 ? 1.6 : 1))); }
      L.addAssign(r.w.mul(w5[dx + 2] * w5[dz + 2]));
    }
    const prev = dens.element(instanceIndex).w;
    dens.element(instanceIndex).assign(vec4(S.x.div(CELL * CELL), S.y.div(max(S.x, 0.05)), S.z.div(max(S.x, 0.05)), min(max(Fh.mul(0.75), prev.mul(exp(u.dt.mul(-1.6)))), 3)));
    torchL.element(instanceIndex).assign(L.div(CELL * CELL));
  })().compute(G2).setName('blur');

  const lum = (c) => dot(c.xyz, vec3(0.3, 0.5, 0.2));
  const light = Fn(() => {
    const i = int(instanceIndex), c = ivec2(i.mod(G), i.div(G)).toConst();
    const wp = vec2(c).mul(CELL).add(CELL / 2 - HALF).toConst();
    const D = dens.element(instanceIndex).toConst();
    const flick = sin(u.time.mul(7.3).add(float(c.x).mul(1.7)).add(float(c.y).mul(2.3))).mul(0.06).add(1);
    const col = textureLoad(lampTex, c).rgb.mul(u.lampGain).mul(flick).toVar();
    col.addAssign(vec3(1.0, 0.5, 0.16).mul(torchL.element(instanceIndex).mul(u.torchGain)));
    const F = D.w;
    col.addAssign(vec3(1.0, 0.42, 0.1).mul(F.mul(u.fireGain).mul(sin(u.time.mul(13).add(float(c.x).mul(0.9))).mul(0.15).add(1))));
    Loop({ start: int(0), end: int(NEMIT), type: 'int', condition: '<' }, ({ i: k }) => {
      const e = u.emit.element(k), ec = u.emitCol.element(k);
      const d = wp.sub(e.xy), r2 = e.z.mul(e.z);
      col.addAssign(ec.rgb.mul(e.w.div(dot(d, d).div(r2).add(1).pow(1.5))));
    });
    const prev = litBuf.element(instanceIndex).toConst();
    const out = mix(prev.rgb, col, 0.35).toConst();
    litBuf.element(instanceIndex).assign(vec4(out, D.x));
    textureStore(storageTexture(litTex).setAccess(NodeAccess.WRITE_ONLY), uvec2(c), vec4(out, F));
    const lx0 = lum(litBuf.element(gidx(c.add(ivec2(-1, 0))))), lx1 = lum(litBuf.element(gidx(c.add(ivec2(1, 0)))));
    const lz0 = lum(litBuf.element(gidx(c.add(ivec2(0, -1))))), lz1 = lum(litBuf.element(gidx(c.add(ivec2(0, 1)))));
    const g = vec2(lx1.sub(lx0), lz1.sub(lz0)), here = lum(prev).add(0.02);
    const dir = g.div(max(length(g), 1e-5)).mul(clamp(length(g).div(here).mul(1.6), 0, 1));
    textureStore(storageTexture(fluxTex).setAccess(NodeAccess.WRITE_ONLY), uvec2(c), vec4(dir, D.x, F));
  })().compute(G2).setName('light');

  // ---------------------------------------------------------------------------------- 3. the pile, the barricades
  // slump: each cell trades with its four neighbours whatever is above the angle of repose; the same
  // formula on both sides of every face, so the pile is conserved exactly
  const REPOSE = 0.42, FLOW = 0.11;
  const slump = (src, dst, addDeposit) => Fn(() => {
    const i = int(instanceIndex), c = ivec2(i.mod(H), i.div(H)).toConst();
    const h = src.element(instanceIndex).toConst(), wm = blk.element(instanceIndex).z.toConst();
    const out = h.toVar();
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const q = c.add(ivec2(dx, dz));
      const ok = q.x.greaterThanEqual(0).and(q.x.lessThan(H)).and(q.y.greaterThanEqual(0)).and(q.y.lessThan(H));
      const k = hidx(q);
      const hn = src.element(k), wn = blk.element(k).z;
      const d = hn.sub(h);
      const flow = sel(ok.and(wn.greaterThan(0.5)).and(wm.greaterThan(0.5)), max(d.sub(REPOSE), 0).sub(max(d.negate().sub(REPOSE), 0)).mul(FLOW), 0);
      out.addAssign(flow);
    }
    if (addDeposit) { out.addAssign(float(atomicLoad(pacc.element(instanceIndex))).mul(BODY_H)); atomicStore(pacc.element(instanceIndex), int(0)); }
    dst.element(instanceIndex).assign(min(out, 6));
  })().compute(H2).setName('slump');
  const slumpAB = slump(pileA, pileB, true), slumpBA = slump(pileB, pileA, false);

  const blockPass = Fn(() => {
    const i = int(instanceIndex), c = ivec2(i.mod(H), i.div(H));
    const wp = vec2(c).add(0.5 - HALF).toConst();
    const best = vec2(0, -1).toVar();
    Loop({ start: int(0), end: int(NBAR), type: 'int', condition: '<' }, ({ i: k }) => {
      const A = u.bars.element(k.mul(2)), B = u.bars.element(k.mul(2).add(1));
      If(B.w.greaterThan(0.5), () => {
        const ab = A.zw.sub(A.xy), t = clamp(dot(wp.sub(A.xy), ab).div(max(dot(ab, ab), 1e-4)), 0, 1);
        const d = length(wp.sub(A.xy.add(ab.mul(t))));
        If(d.lessThan(B.x.add(0.45)).and(B.y.greaterThan(best.x)), () => { best.assign(vec2(B.y, float(k))); });
      });
    });
    blk.element(instanceIndex).assign(vec4(best, blk.element(instanceIndex).z, 0));
  })().compute(H2).setName('block');

  // ---------------------------------------------------------------------------------- 4. the way to the gate
  const eik = (src, dst) => Fn(() => {
    const i = int(instanceIndex), c = ivec2(i.mod(G), i.div(G)).toConst();
    const sf = src.element(instanceIndex).y.toConst();
    const BIG = float(1e4);
    const out = float(0).toVar();
    If(sf.lessThan(-0.5), () => { out.assign(BIG); }).ElseIf(sf.greaterThan(0.5), () => {
      const at = (dx, dz) => { const q = c.add(ivec2(dx, dz)); const ok = q.x.greaterThanEqual(0).and(q.x.lessThan(G)).and(q.y.greaterThanEqual(0)).and(q.y.lessThan(G)); return sel(ok, src.element(gidx(q)).x, BIG); };
      const a = min(at(-1, 0), at(1, 0)).toVar(), b = min(at(0, -1), at(0, 1)).toVar();
      const D = dens.element(instanceIndex).toConst();
      const wp = vec2(c).mul(CELL).add(CELL / 2 - HALF).toConst();
      const cost = sf.mul(float(1).add(max(D.x.sub(1.2), 0).mul(0.45))).add(D.w.mul(7)).toVar();
      // a barricade standing above the pile here
      const eff = float(0).toVar();
      for (const [dx, dz] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const k = hidx(c.mul(2).add(ivec2(dx, dz)));
        eff.assign(max(eff, blk.element(k).x.sub(pileA.element(k))));
      }
      cost.addAssign(smoothstep(0.35, 0.9, eff).mul(22));
      Loop({ start: int(0), end: int(NCAL), type: 'int', condition: '<' }, ({ i: k }) => {
        const r = u.cal.element(k);
        cost.addAssign(fall(r.z, r.z.mul(0.7), length(wp.sub(r.xy))).mul(r.w).mul(1.2));
      });
      const lo = min(a, b), hi = max(a, b);
      const two = lo.add(hi).add(sqrt(max(cost.mul(cost).mul(2).sub(hi.sub(lo).mul(hi.sub(lo))), 0))).mul(0.5);
      out.assign(min(sel(hi.sub(lo).greaterThanEqual(cost), lo.add(cost), two), BIG));
    });
    dst.element(instanceIndex).assign(vec2(out, sf));
  })().compute(G2).setName('eikonal');
  const eikAB = eik(phiA, phiB), eikBA = eik(phiB, phiA);

  // ---------------------------------------------------------------------------------- 5. the horde
  const angDiff = (a, b) => { const d = a.sub(b); return d.sub(floor(d.div(6.2832).add(0.5)).mul(6.2832)); };
  const ONE_SHOT = (FRAMES - 1) / FRAMES;

  const update = Fn(() => {
    const i = instanceIndex;
    const P = pos.element(i).toVar(), V = vel.element(i).toVar(), S = st.element(i).toVar(), SD = seed.element(i).toConst();
    const p = P.xz.toVar(), v = V.xy.toVar(), y = P.y.toVar(), heading = P.w.toVar(), phase = V.z.toVar();
    const cur = floor(V.w.mod(32)).toVar(), prev = floor(V.w.div(32)).toVar();
    const mode = S.x.toVar(), timer = S.y.toVar(), blend = S.z.toVar(), hp = S.w.toVar();
    const live = S.x.greaterThan(0.5).toConst();
    const burn = sel(live, SD.x, 0).toVar(), vy = sel(live, SD.y, 0).toVar(), cause = sel(live, SD.z, 7).toVar();
    const dt = u.dt;
    const want = float(0).toVar(), speed = float(0).toVar();
    const kind = int(kindOf(SD.w)), lk = look(SD.w);
    const scale = scaleOf(SD.w, i).toConst();
    const hF = hash(i.mul(uint(7)).add(u.frame.mul(uint(2654435)))).toConst();     // a fresh number every frame

    If(i.greaterThanEqual(u.activeN), () => {
      mode.assign(7); p.assign(vec2(0, 900)); y.assign(-50);
    }).ElseIf(i.lessThan(SCRIPTED), () => {
      // the champions: placed from outside
      const a = u.scr.element(i.mul(2)), b = u.scr.element(i.mul(2).add(1));
      v.assign(clamp(a.xz.sub(p).div(max(dt, 1e-3)), vec2(-4), vec2(4)));
      p.assign(a.xz); y.assign(a.y); heading.assign(a.w);
      mode.assign(sel(b.z.greaterThan(0.5), 1, 7)); hp.assign(9);
      want.assign(b.x); speed.assign(b.y); burn.assign(0);
      If(b.x.equal(CLIP.die).or(b.x.equal(CLIP.fall)), () => { phase.assign(min(phase.add(dt.div(1.1)), ONE_SHOT)); }).Else(() => { phase.assign(fract(phase.add(b.y.mul(dt)))); });
    }).ElseIf(mode.lessThan(0.5), () => {
      // ---- waiting on the ridge
      p.assign(vec2(0, 900)); y.assign(-50); v.assign(vec2(0));
      If(u.clock.greaterThanEqual(SD.x), () => {
        If(u.rout.greaterThan(0.5), () => { mode.assign(7); }).Else(() => {
          const q = SD.yz.add(vec2(hF.sub(0.5).mul(3), fract(hF.mul(31.7)).sub(0.5).mul(3))).toConst();
          const room = dens.element(gidx(gcell(q.x, q.y))).x.lessThan(2.4);
          If(room.and(fract(hF.mul(97.31)).lessThan(dt.mul(5))), () => {
            p.assign(q); y.assign(0); mode.assign(1); hp.assign(kHP.element(kind)); burn.assign(0); cause.assign(7);
            heading.assign(0); timer.assign(0); phase.assign(fract(lk.mul(13.1)));
          });
        });
      });
    }).ElseIf(mode.lessThan(2.5), () => {
      // ---- on their feet: where to
      const gp = p.add(HALF).div(CELL).sub(0.5).toConst(), gb = floor(gp).toConst(), gf = gp.sub(gb).toConst(), gc = ivec2(gb).toConst();
      const p00 = phiA.element(gidx(gc)).x.toConst(), p10 = phiA.element(gidx(gc.add(ivec2(1, 0)))).x.toConst();
      const p01 = phiA.element(gidx(gc.add(ivec2(0, 1)))).x.toConst(), p11 = phiA.element(gidx(gc.add(ivec2(1, 1)))).x.toConst();
      const lowest = min(min(p00, p10), min(p01, p11)).toConst(), cap = lowest.add(2.5);
      const q00 = min(p00, cap), q10 = min(p10, cap), q01 = min(p01, cap), q11 = min(p11, cap);
      const grad = vec2(mix(q10.sub(q00), q11.sub(q01), gf.y), mix(q01.sub(q00), q11.sub(q10), gf.x)).toConst();
      const phi = mix(mix(q00, q10, gf.x), mix(q01, q11, gf.x), gf.y).toConst();
      const gl2 = length(grad).toConst();
      const dir = sel(gl2.greaterThan(0.02), grad.div(max(gl2, 1e-4)).negate(), vec2(0, 1)).toVar();
      const routing = u.rout.greaterThan(0.5).and(burn.lessThan(0.05)).toConst();
      If(routing, () => { dir.assign(dir.negate()); If(p.y.lessThan(-64), () => { mode.assign(7); }); });
      const burning = burn.greaterThan(0.05).toConst();
      If(burning, () => {
        const ha = hash(i.add(uint(floor(u.time.mul(1.7)).mul(7919)))).mul(6.2832);
        dir.assign(normalize(dir.mul(0.35).add(vec2(cos(ha), sin(ha)))));
      });

      // ---- the ground under foot and ahead
      const sf = texture(wallTex, p.add(HALF).div(H)).level(0).r.toConst();
      void sf;
      const ph0 = pileAt(p.x, p.y).toConst();
      const ahead = p.add(dir.mul(0.8)).toConst();
      const bA = blk.element(hidx(hcell(ahead.x, ahead.y))).toConst();
      const effA = bA.x.sub(max(pileA.element(hidx(hcell(ahead.x, ahead.y))), ph0.mul(0.92))).toConst();
      const blocked = effA.greaterThan(0.55).and(burning.not()).and(routing.not()).toConst();
      const slope = pileAt(ahead.x, ahead.y).sub(ph0).toConst();

      // ---- the crowd here and a step ahead
      const D0 = dens.element(gidx(gcell(p.x, p.y))).toConst();
      const aheadD = p.add(dir.mul(1.7)).toConst();
      const D1 = dens.element(gidx(gcell(aheadD.x, aheadD.y))).toConst();
      const rhoA = max(D1.x, D0.x.mul(0.6)).toConst();
      const fs = phiA.element(gidx(gcell(p.x, p.y))).y.toConst();
      const v0 = kSpd.element(kind).mul(fract(lk.mul(7.31)).mul(0.3).add(0.85)).div(max(fs, 1)).mul(sel(burning, 1.5, 1)).mul(sel(routing, 1.25, 1)).toVar();
      const wv = vec2(0).toVar();

      // ---- what stands in the way: a barricade, or a champion
      const target = float(-1).toVar();
      const faceTo = vec2(0).toVar();
      Loop({ start: int(0), end: int(SCRIPTED), type: 'int', condition: '<' }, ({ i: k }) => {
        const hz = u.heroZ.element(k);
        If(hz.z.greaterThan(0), () => {
          const d = hz.xy.sub(p), dl = length(d);
          If(dl.lessThan(hz.z.mul(rallyK())), () => { hp.subAssign(hz.w.mul(dt).mul(fract(hF.mul(13.3 + 1)).add(0.5))); If(hp.lessThanEqual(0).and(cause.greaterThan(-0.5)), () => { cause.assign(4); }); });
          If(dl.lessThan(2.0).and(burning.not()).and(routing.not()), () => { target.assign(float(100).add(float(k))); faceTo.assign(d); atomicAdd(stats.element(uint(ST.hero).add(uint(k))), uint(1)); });
        });
      });
      If(blocked.and(target.lessThan(0)), () => { target.assign(bA.y); faceTo.assign(dir); });
      mode.assign(sel(target.greaterThanEqual(0), 2, 1));
      If(mode.greaterThan(1.5), () => {
        wv.assign(dir.mul(0.25));
        If(target.lessThan(99), () => { atomicAdd(stats.element(uint(clamp(int(target), 0, NBAR - 1))), uint(kChop.element(kind).mul(2))); });
      }).Else(() => {
        const slow = smoothstep(1.0, 4.0, rhoA).mul(0.96).oneMinus();
        wv.assign(dir.mul(v0).mul(slow));
        const against = max(dot(D1.yz, dir).negate(), 0).mul(smoothstep(0.25, 1.4, D1.x));
        wv.addAssign(vec2(dir.y.negate(), dir.x).mul(min(against.mul(0.9), 0.75)));
      });

      // ---- caltrops
      Loop({ start: int(0), end: int(NCAL), type: 'int', condition: '<' }, ({ i: k }) => {
        const c = u.cal.element(k);
        If(c.w.greaterThan(0.01).and(length(p.sub(c.xy)).lessThan(c.z)), () => {
          wv.mulAssign(0.4); hp.subAssign(dt.mul(0.3).mul(c.w)); If(hp.lessThanEqual(0).and(cause.greaterThan(-0.5)), () => { cause.assign(5); });
          If(hF.lessThan(0.25), () => { atomicAdd(stats.element(uint(ST.cal).add(uint(k))), uint(1)); });
        });
      });

      // ---- neighbours: push apart what overlaps, step round what is about to
      const push = vec2(0).toVar(), steer = vec2(0).toVar();
      const myR = scale.mul(0.25).toConst();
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
            const Rr = myR.add(sel(j.lessThan(SCRIPTED), 0.5, 0.24)).toConst();
            If(dl.lessThan(Rr), () => {
              push.addAssign(d.div(dl).mul(Rr.sub(dl)).mul(sel(j.lessThan(SCRIPTED), 2.5, 1)));
            }).ElseIf(dl.lessThan(1.2), () => {
              const aheadness = dot(d.negate().div(dl), fwd);
              const vj = vel.element(j).xy;
              const closing = max(dot(v.sub(vj), d.negate().div(dl)), 0);
              const side = fwd.x.mul(d.y.negate()).sub(fwd.y.mul(d.x.negate()));
              steer.addAssign(vec2(fwd.y, fwd.x.negate()).mul(sel(side.greaterThan(0), 1, -1)).mul(max(aheadness, 0)).mul(closing).mul(float(1.2).sub(dl)));
            });
          });
        });
      }
      wv.addAssign(clamp(steer.mul(0.8), vec2(-0.6), vec2(0.6)));

      // ---- move
      v.addAssign(wv.sub(v).mul(min(dt.mul(4), 1)));
      const pl = length(push).toConst();
      If(pl.greaterThan(1e-4), () => {
        const n = push.div(pl);
        v.subAssign(n.mul(min(dot(v, n), 0).mul(0.7)));
        p.addAssign(n.mul(min(pl.mul(0.6), 0.1)));
      });
      v.mulAssign(min(1, v0.mul(1.5).div(max(length(v), 1e-3))));
      // a standing barricade is solid unless the pile has reached its top
      const blockedAt = (q) => { const k = hidx(hcell(q.x, q.y)); return blk.element(k).x.sub(max(pileA.element(k), ph0.mul(0.92))).greaterThan(0.55); };
      const np = p.add(v.mul(dt)).toConst();
      If(blockedAt(np).not(), () => { p.assign(np); }).ElseIf(blockedAt(vec2(np.x, p.y)).not(), () => { p.x.assign(np.x); v.y.assign(0); }).ElseIf(blockedAt(vec2(p.x, np.y)).not(), () => { p.y.assign(np.y); v.x.assign(0); }).Else(() => { v.assign(vec2(0)); });
      // and if a palisade went up on top of you, step out of it
      If(blockedAt(p), () => {
        const k = hcell(p.x, p.y);
        const gx = blk.element(hidx(k.add(ivec2(1, 0)))).x.sub(blk.element(hidx(k.add(ivec2(-1, 0)))).x);
        const gz = blk.element(hidx(k.add(ivec2(0, 1)))).x.sub(blk.element(hidx(k.add(ivec2(0, -1)))).x);
        const g = vec2(gx, gz).add(vec2(0, -0.01));
        p.subAssign(normalize(g).mul(0.08));
      });
      const wuv = p.add(HALF).div(H).toConst(), e = 0.6 / H;
      const sd = texture(wallTex, wuv).level(0).r.toConst();
      If(sd.lessThan(0.45), () => {
        const gw = vec2(texture(wallTex, wuv.add(vec2(e, 0))).level(0).r.sub(texture(wallTex, wuv.sub(vec2(e, 0))).level(0).r), texture(wallTex, wuv.add(vec2(0, e))).level(0).r.sub(texture(wallTex, wuv.sub(vec2(0, e))).level(0).r));
        const wn = gw.div(max(length(gw), 1e-4)).toConst();
        p.addAssign(wn.mul(min(float(0.45).sub(sd), 0.12)));
        v.subAssign(wn.mul(min(dot(v, wn), 0)));
      });
      p.assign(clamp(p, vec2(-HALF + 2), vec2(HALF - 2)));
      y.assign(mix(y, pileAt(p.x, p.y), min(dt.mul(10), 1)));
      speed.assign(length(v));

      // ---- arrows from the wall, fire, stones, bolts
      If(p.y.greaterThan(u.arrowZ.x).and(p.y.lessThan(u.arrowZ.y)).and(fract(hF.mul(71.3)).lessThan(u.arrowP.mul(dt))), () => { hp.subAssign(1.25); If(hp.lessThanEqual(0).and(cause.greaterThan(-0.5)), () => { cause.assign(0); }); });
      const Fh = D0.w;
      If(burn.lessThan(0.05).and(fract(hF.mul(5.71)).lessThan(max(Fh.sub(0.18), 0).mul(1.8).mul(dt))), () => { burn.assign(1); });

      // ---- the gate
      If(phi.lessThan(0.9).and(routing.not()), () => { mode.assign(6); atomicAdd(stats.element(ST.breach), uint(1)); });

      // ---- which way to face, what the body is doing
      const moving = speed.greaterThan(0.25).toConst();
      const face = heading.toVar();
      If(mode.greaterThan(1.5), () => { face.assign(atan(faceTo.x, faceTo.y)); }).ElseIf(moving, () => { face.assign(atan(v.x, v.y)); }).Else(() => { face.assign(atan(dir.x, dir.y)); });
      heading.addAssign(angDiff(face, heading).mul(min(dt.mul(8), 1)));
      If(mode.greaterThan(1.5), () => { want.assign(CLIP.chop); })
        .ElseIf(burning, () => { want.assign(CLIP.flail); })
        .ElseIf(moving.and(slope.greaterThan(0.22).or(effA.greaterThan(0.15).and(ph0.greaterThan(0.4)))), () => { want.assign(CLIP.climb); })
        .ElseIf(speed.greaterThan(1.9), () => { want.assign(CLIP.run); })
        .ElseIf(moving, () => { want.assign(CLIP.march); })
        .Else(() => { want.assign(sel(D0.x.greaterThan(1.5), CLIP.brace, CLIP.idle)); });
      If(mode.greaterThan(5.5), () => { p.assign(vec2(0, 900)); y.assign(-50); });
    }).ElseIf(mode.lessThan(3.5), () => {
      // ---- thrown
      vy.subAssign(dt.mul(13));
      const np = p.add(v.mul(dt)).toConst();
      const sd = texture(wallTex, np.add(HALF).div(H)).level(0).r;
      If(sd.greaterThan(0.1).or(y.lessThan(-1)), () => { p.assign(np); }).Else(() => { v.mulAssign(-0.3); });
      p.assign(clamp(p, vec2(-HALF + 2), vec2(HALF - 2)));
      y.addAssign(vy.mul(dt));
      const wk = blk.element(hidx(hcell(p.x, p.y))).z;
      const ground = sel(wk.greaterThan(0.5), pileAt(p.x, p.y), DEPTH + 1.5);
      want.assign(CLIP.flung); speed.assign(0);
      If(y.lessThan(ground).and(vy.lessThan(0)), () => {
        If(ground.lessThan(-3), () => {
          If(hp.greaterThan(0), () => { cause.assign(6); atomicAdd(stats.element(uint(ST.kill + 6)), uint(1)); });
          mode.assign(7); p.assign(vec2(0, 900)); y.assign(-50);
        }).Else(() => {
          y.assign(ground); v.mulAssign(0.25);
          If(hp.lessThanEqual(0), () => { mode.assign(4); timer.assign(0.5); }).Else(() => { mode.assign(1); });
        });
      });
      phase.assign(fract(phase.add(dt.mul(1.3))));
    }).ElseIf(mode.lessThan(5.5), () => {
      // ---- falling, and fallen
      timer.assign(max(timer, -1).add(dt));
      p.addAssign(v.mul(dt)); v.mulAssign(exp(dt.mul(-5)));
      want.assign(sel(fract(lk.mul(311.7)).lessThan(0.5), CLIP.die, CLIP.fall));
      phase.assign(min(timer.div(1.1), 1).mul(ONE_SHOT));
      If(mode.lessThan(4.5).and(timer.greaterThan(1.15)), () => {
        mode.assign(5); timer.assign(-10);          // the deposit pass adds them to the pile
      });
      const wk = blk.element(hidx(hcell(p.x, p.y))).z;
      y.assign(sel(wk.greaterThan(0.5), pileAt(p.x, p.y).sub(sel(mode.greaterThan(4.5), 0.16, 0)), -50));
      burn.subAssign(dt.mul(0.08));
    }).Else(() => {
      p.assign(vec2(0, 900)); y.assign(-50);
    });

    // ---- what kills, and what throws (stones and bolts reach the fallen and the thrown too)
    If(i.greaterThanEqual(SCRIPTED).and(mode.greaterThan(0.5)).and(mode.lessThan(4.5)), () => {
      If(burn.greaterThan(0.05).and(mode.lessThan(3.5)), () => { hp.subAssign(dt.mul(0.32)); burn.subAssign(dt.mul(0.07)); If(hp.lessThanEqual(0).and(cause.greaterThan(-0.5)), () => { cause.assign(1); }); });
      Loop({ start: int(0), end: int(NIMP), type: 'int', condition: '<' }, ({ i: k }) => {
        const m = u.imp.element(k);
        If(m.w.greaterThan(0), () => {
          const d = p.sub(m.xy), dl = length(d).toConst();
          If(dl.lessThan(m.z), () => {
            const near = float(1).sub(dl.div(m.z)).toConst();
            If(dl.lessThan(m.z.mul(0.42)).or(fract(hF.mul(3.3)).lessThan(near.mul(0.6))), () => { hp.subAssign(m.w.mul(3)); If(hp.lessThanEqual(0).and(cause.greaterThan(-0.5)), () => { cause.assign(2); }); });
            If(mode.lessThan(3.5), () => {
              const a = hash(i.add(uint(99))).mul(6.283);
              const away = normalize(d.add(vec2(cos(a), sin(a)).mul(0.2)).add(vec2(1e-4, 0)));
              v.assign(away.mul(near.mul(9).add(1.5)).mul(m.w).mul(fract(hF.mul(9.1)).mul(0.6).add(0.7)));
              vy.assign(near.mul(7).add(2.5).mul(m.w).mul(fract(hF.mul(17.9)).mul(0.6).add(0.7)));
              mode.assign(3); y.addAssign(0.05);
            });
          });
        });
      });
      Loop({ start: int(0), end: int(NBOLT), type: 'int', condition: '<' }, ({ i: k }) => {
        const b = u.bolt.element(k);
        const ab = b.zw.sub(b.xy), L2 = dot(ab, ab);
        If(L2.greaterThan(0.01), () => {
          const t = clamp(dot(p.sub(b.xy), ab).div(L2), 0, 1);
          If(length(p.sub(b.xy.add(ab.mul(t)))).lessThan(0.75), () => { hp.subAssign(4); If(cause.greaterThan(-0.5), () => { cause.assign(3); }); v.addAssign(ab.div(sqrt(L2)).mul(4)); });
        });
      });
      If(hp.lessThanEqual(0).and(mode.lessThan(2.5)), () => {
        mode.assign(4); timer.assign(0); phase.assign(0);
        atomicAdd(stats.element(uint(ST.kill).add(uint(clamp(int(cause), 0, 7)))), uint(1));
      });
      If(hp.lessThanEqual(0).and(mode.greaterThan(2.5)).and(mode.lessThan(3.5)).and(cause.greaterThan(-0.5)), () => {
        atomicAdd(stats.element(uint(ST.kill).add(uint(clamp(int(cause), 0, 7)))), uint(1));
        cause.assign(-1);                 // counted already: they finish dying when they land
      });
    });
    burn.assign(max(burn, 0));

    If(want.notEqual(cur), () => {
      If(cur.notEqual(CLIP.die).and(cur.notEqual(CLIP.fall)).or(want.notEqual(CLIP.die).and(want.notEqual(CLIP.fall))), () => { prev.assign(cur); cur.assign(want); blend.assign(0); });
    });
    blend.assign(min(blend.add(dt.div(0.25)), 1));
    If(i.greaterThanEqual(SCRIPTED).and(mode.greaterThan(0.5)).and(mode.lessThan(2.5)), () => {
      const ci = int(want);
      const rate = clipRate.element(ci), stride = clipStride.element(ci);
      phase.assign(fract(phase.add(sel(rate.greaterThan(0), dt.mul(rate).mul(fract(lk.mul(3.1)).mul(0.24).add(0.88)), speed.mul(dt).div(stride.mul(scale))))));
    });
    pos.element(i).assign(vec4(p.x, y, p.y, heading));
    vel.element(i).assign(vec4(v, phase, cur.add(prev.mul(32))));
    st.element(i).assign(vec4(mode, timer, blend, hp));
    If(mode.greaterThan(0.5), () => { seed.element(i).assign(vec4(burn, vy, cause, SD.w)); });
  })().compute(NMAX).setName('horde');
  function rallyK() { return u.rally.mul(0.6).add(1); }

  // ---------------------------------------------------------------------------------- 6. who is drawn how
  const lodReset = Fn(() => { for (const d of draws) atomicStore(d.node.element(0).get('instanceCount'), uint(0)); })().compute(1).setName('lodReset');
  const classify = Fn(() => {
    const i = instanceIndex;
    const M = st.element(i).x;
    If(i.lessThan(u.activeN).and(M.greaterThan(0.5)).and(M.lessThan(5.5)), () => {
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

  const frame = [clearHash, clearFrame, deposit, resolve, blur, light, slumpAB, slumpBA, blockPass, eikAB, eikBA, eikAB, eikBA, update];
  const lod = [lodReset, classify, lodClamp];

  // ---------------------------------------------------------------------------------- loading a level
  function load(plan, renderer) {
    const sd = new Float32Array(plan.sdf);
    wallTex.image.data.set(half(sd)); wallTex.needsUpdate = true;
    lampTex.image.data.set(half(plan.light)); lampTex.needsUpdate = true;
    const set = (buf, arr) => { buf.value.array.set(arr); buf.value.needsUpdate = true; };
    const ph = new Float32Array(G2 * 2); for (let k = 0; k < G2; k++) { ph[k * 2] = plan.phi[k]; ph[k * 2 + 1] = plan.fstat[k]; }
    set(phiA, ph); set(phiB, ph);
    const bk = new Float32Array(H2 * 4); for (let k = 0; k < H2; k++) { bk[k * 4 + 1] = -1; bk[k * 4 + 2] = plan.walk[k]; }
    set(blk, bk);
    set(pileA, new Float32Array(H2)); set(pileB, new Float32Array(H2));
    set(dens, new Float32Array(G2 * 4)); set(litBuf, new Float32Array(G2 * 4));
    const z4 = new Float32Array(NMAX * 4);
    set(pos, z4); set(vel, z4); set(st, z4);
    void renderer;
  }
  const resetStats = Fn(() => { atomicStore(stats.element(instanceIndex), uint(0)); })().compute(ST.N).setName('resetStats');
  const resetPacc = Fn(() => { atomicStore(pacc.element(instanceIndex), int(0)); atomicStore(hgrid.element(instanceIndex.mul(HC)), uint(0)); })().compute(H2).setName('resetPacc');

  return {
    pos, vel, st, seed, dens, pileA, blk, litTex, fluxTex, wallTex, phiA, stats, lodOut, draws, lists, u,
    frame, lod, load, resetStats, resetPacc, helpers: { kindOf, torchOf, look, scaleOf, pileAt },
  };
}
