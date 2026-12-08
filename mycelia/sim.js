// Mycelia: the three growth systems, on the GPU.
//
// All six sculptures share one set of buffers and one set of compute kernels; a sculpture is a range of
// vertices, a range of agents, a slab of the distance atlas and a table in the cell hash, selected by
// uniforms before its kernels are dispatched. Fields live on the vertices of the sculpture's own dense
// mesh, so there are no seams: diffusion runs over the mesh graph, and anything that moves in 3D (slime
// agents, hyphal tips) is held on the surface by the baked distance field and finds "the vertex here" by
// hashing its grid cell.
//
//   per vertex   T = (trail of species 0, 1, 2, oscillator phase)      R = (u, v, food, nutrient)
//   diffuse      T,R (A) -> (B): graph Laplacian; phases couple along veins (Kuramoto), which is what
//                makes transport pulse outward from the thick trunks
//   react        (B) -> (A): take the agents' deposits, decay, Gray-Scott with feed/kill varying over the
//                form, food sources, nutrient eaten by hyphae, the brush
//   agents       Physarum: sense three ways along the surface, turn, step, deposit (atomics)
//   tips         hyphae: steer up the nutrient gradient and towards the lamp, lay down tube segments,
//                branch into free slots, die where the ground is already taken, leave a bloom behind
//   finalize     height of the growth and the normal of the displaced surface, per vertex, for drawing
import * as THREE from 'three/webgpu';
import {
  Fn, If, Loop, Break, storage, texture3D, uniform, uniformArray, instanceIndex, float, uint, vec2, vec3, vec4,
  atomicAdd, atomicLoad, atomicStore, floatBitsToUint, uintBitsToFloat, select, clamp, max, min, mix, abs, floor, sin, cos, exp,
  normalize, length, dot, cross, smoothstep, distance, sqrt,
} from 'three/tsl';

export const NS = 6;                                 // sculptures
export const TIPS = 4096, FRUITS = 2048;
const EMPTY = 0xFFFFFFFF, MAXP = 22;

// ---- small TSL helpers
const pcg = (v) => {
  const s = v.mul(uint(747796405)).add(uint(2891336453)).toVar();
  const w = s.shiftRight(s.shiftRight(uint(28)).add(uint(4))).bitXor(s).mul(uint(277803737)).toVar();
  return w.shiftRight(uint(22)).bitXor(w);
};
const u2f = (u) => float(u.shiftRight(uint(8))).mul(1 / 16777216);
export const octDec = (w) => {
  const v = floor(w.div(4096)), u = w.sub(v.mul(4096));
  const e = vec2(u, v).div(4095).mul(2).sub(1);
  const n = vec3(e.x, e.y, float(1).sub(abs(e.x)).sub(abs(e.y))).toVar();
  const t = max(n.z.negate(), 0);
  n.x.addAssign(select(n.x.greaterThanEqual(0), t.negate(), t));
  n.y.addAssign(select(n.y.greaterThanEqual(0), t.negate(), t));
  return normalize(n);
};
const octEnc = (n) => {
  const o = n.xy.div(abs(n.x).add(abs(n.y)).add(abs(n.z))).toVar();
  If(n.z.lessThan(0), () => {
    const sx = select(o.x.greaterThanEqual(0), float(1), float(-1)), sy = select(o.y.greaterThanEqual(0), float(1), float(-1));
    o.assign(vec2(float(1).sub(abs(o.y)).mul(sx), float(1).sub(abs(o.x)).mul(sy)));
  });
  const q = floor(o.mul(0.5).add(0.5).mul(4095).add(0.5));
  return q.x.add(q.y.mul(4096));
};

export function createSim(renderer, meshes, { agents: NA_TOTAL, segCap: SEGS }) {
  const RES = meshes[0].sdfRes;
  // ---- lay the sculptures out in the shared buffers
  const lay = []; let NV = 0, HS = 0;
  for (const m of meshes) {
    lay.push({ vOff: NV, nv: m.nv, hOff: HS, hBits: m.hashBits, h: m.h });
    NV += m.nv; HS += 1 << m.hashBits;
  }
  const area = meshes.reduce((s, m) => s + m.area, 0);
  let aOff = 0;
  lay.forEach((l, i) => { l.aOff = aOff; l.na = Math.floor(NA_TOTAL * meshes[i].area / area / 64) * 64; aOff += l.na; });
  const NA = aOff;

  const posArr = new Float32Array(NV * 4), nrmArr = new Int8Array(NV * 4), auxArr = new Uint32Array(NV * 8), hashArr = new Uint32Array(HS * 2);
  meshes.forEach((m, i) => { posArr.set(m.pos4, lay[i].vOff * 4); nrmArr.set(m.nrm8, lay[i].vOff * 4); auxArr.set(m.aux, lay[i].vOff * 8); hashArr.set(m.hash, lay[i].hOff * 2); });

  // one zero-filled block backs every buffer that starts empty (three copies it to the GPU once)
  const zero = new ArrayBuffer(Math.max(NV * 16, NA * 16, NS * SEGS * 32));
  const mk = (count, itemSize, type = Float32Array, array) => new THREE.StorageBufferAttribute(array || new type(zero, 0, count * itemSize), itemSize);
  const attr = {
    pos: mk(NV, 4, Float32Array, posArr), aux: mk(NV * 8, 1, Uint32Array, auxArr), hash: mk(HS * 2, 1, Uint32Array, hashArr),
    TA: mk(NV, 4), TB: mk(NV, 4), RA: mk(NV, 4), RB: mk(NV, 4), out: mk(NV, 4), dep: mk(NV * 4, 1, Uint32Array),
    agents: mk(NA, 4), tips: mk(NS * TIPS * 3, 4), segs: mk(NS * SEGS * 2, 4), fruits: mk(NS * FRUITS * 2, 4),
    cnt: mk(NS * 4, 1, Uint32Array), probe: mk(4, 4),
  };
  const posBuf = storage(attr.pos, 'vec4', NV), auxBuf = storage(attr.aux, 'uint', NV * 8), hashBuf = storage(attr.hash, 'uint', HS * 2);
  const TA = storage(attr.TA, 'vec4', NV), TB = storage(attr.TB, 'vec4', NV), RA = storage(attr.RA, 'vec4', NV), RB = storage(attr.RB, 'vec4', NV);
  const outBuf = storage(attr.out, 'vec4', NV);
  const dep = storage(attr.dep, 'uint', NV * 4).toAtomic(), cnt = storage(attr.cnt, 'uint', NS * 4).toAtomic();
  const cntRead = storage(attr.cnt, 'uint', NS * 4);
  const agents = storage(attr.agents, 'vec4', NA), tips = storage(attr.tips, 'vec4', NS * TIPS * 3);
  const segs = storage(attr.segs, 'vec4', NS * SEGS * 2), fruits = storage(attr.fruits, 'vec4', NS * FRUITS * 2);
  const probe = storage(attr.probe, 'vec4', 4);

  // ---- the distance atlas: gradient.xyz + distance, the six volumes stacked along z
  const volArr = new Uint16Array(RES * RES * RES * NS * 4);
  meshes.forEach((m, i) => volArr.set(m.vol, i * RES * RES * RES * 4));
  const atlas = new THREE.Data3DTexture(volArr, RES, RES, RES * NS);
  atlas.format = THREE.RGBAFormat; atlas.type = THREE.HalfFloatType;
  atlas.minFilter = atlas.magFilter = THREE.LinearFilter;
  atlas.wrapS = atlas.wrapT = atlas.wrapR = THREE.ClampToEdgeWrapping;
  atlas.needsUpdate = true;
  const sdfSlot = (p, slot) => texture3D(atlas, vec3(p.x.add(0.5), p.y, clamp(p.z.add(0.5), 0.5 / RES, 1 - 0.5 / RES).add(slot).div(NS))).level(0);

  // ---- uniforms (one sculpture at a time)
  const V4 = (n) => Array.from({ length: n }, () => new THREE.Vector4());
  const U = {
    vOff: uniform(0, 'uint'), vCount: uniform(0, 'uint'), aOff: uniform(0, 'uint'), aCount: uniform(0, 'uint'),
    hOff: uniform(0, 'uint'), hShift: uniform(12, 'uint'), hMask: uniform(0, 'uint'), invH: uniform(500), h: uniform(0.002),
    slot: uniform(0), sid: uniform(0, 'uint'), stepId: uniform(0), frame: uniform(0, 'uint'),
    // slime
    nSpecies: uniform(1, 'uint'), slimeOn: uniform(0), depAmt: uniform(0.1), decayT: uniform(0.9), diffT: uniform(0.12),
    cross: uniform(-0.6), crowd: uniform(6), wFood: uniform(4), wLight: uniform(0), wRD: uniform(0), wHy: uniform(0), jitter: uniform(0.2),
    omega: uniform(0.09), birth: uniform(0.03), birthCap: uniform(5),
    // reaction-diffusion
    rdOn: uniform(0), Du: uniform(0.2), Dv: uniform(0.1), feed: uniform(new THREE.Vector2(0.03, 0.04)), kill: uniform(new THREE.Vector2(0.062, 0.06)),
    rate: uniform(1), kTrail: uniform(0), kHy: uniform(0), rdLight: uniform(0),
    // food and nutrient
    foodDecay: uniform(0.985), eat: uniform(0.35), regen: uniform(0.0004),
    // hyphae
    hyOn: uniform(0), tipStep: uniform(0.001), segLen: uniform(0.004), wander: uniform(0.5), steer: uniform(1.2), branchP: uniform(0.12), branchA: uniform(0.7),
    photo: uniform(0), grav: uniform(0), tipSD: uniform(0.008), starve: uniform(0.35), life: uniform(120), fruitP: uniform(0.25), wFoodHy: uniform(1), taper: uniform(0.05), maxTips: uniform(600, 'uint'),
    // brush, lamp, seeds
    bPos: uniform(new THREE.Vector3()), bRad: uniform(0.03), bMode: uniform(0), bSpecies: uniform(0, 'uint'), bAmt: uniform(0),
    lamp: uniform(new THREE.Vector3(0.6, 0.9, 0.6)), lampI: uniform(0),
    nSeeds: uniform(1, 'uint'), initUniform: uniform(0), initAlive: uniform(1), specks: uniform(0), tipSeeds: uniform(0, 'uint'),
    rdH: uniform(0.004), slH: uniform(0.0025),
  };
  const specArr = V4(3), foodArr = V4(8), seedArr = V4(8);
  const specU = uniformArray(specArr), foodU = uniformArray(foodArr), seedU = uniformArray(seedArr);
  const EMPTYU = uint(EMPTY);
  const sdfAt = (p) => sdfSlot(p, U.slot);

  // ---- which vertex is at p? hash the cell; if the cell holds none (p is a hair off the surface), try just inside and outside
  const lookup = (p) => {
    const c = clamp(floor(p.add(vec3(0.5, 0, 0.5)).mul(U.invH)), vec3(0), vec3(1023));
    const key = uint(c.x).bitOr(uint(c.y).shiftLeft(uint(10))).bitOr(uint(c.z).shiftLeft(uint(20))).toVar();
    const slot = key.mul(uint(0x9E3779B1)).shiftRight(U.hShift).toVar();
    const res = uint(EMPTY).toVar();
    Loop(MAXP, () => {
      const a = slot.add(U.hOff).mul(uint(2)).toVar();
      const k = hashBuf.element(a).toVar();
      If(k.equal(key), () => { res.assign(hashBuf.element(a.add(uint(1))).add(U.vOff)); Break(); });
      If(k.equal(EMPTYU), () => { Break(); });
      slot.assign(slot.add(uint(1)).bitAnd(U.hMask));
    });
    return res;
  };
  const lookupNear = (p, n) => {
    const r = lookup(p).toVar();
    If(r.equal(EMPTYU), () => {
      r.assign(lookup(p.sub(n.mul(U.h.mul(0.75)))));
      If(r.equal(EMPTYU), () => { r.assign(lookup(p.add(n.mul(U.h.mul(0.75))))); });
    });
    return r;
  };
  const tangent = (d, n) => {
    const t = d.sub(n.mul(dot(d, n))).toVar();
    If(dot(t, t).lessThan(1e-8), () => { t.assign(cross(n, vec3(0.31, 0.87, 0.38))); });
    return normalize(t);
  };
  const project = (q) => { const S = sdfAt(q); q.subAssign(normalize(S.xyz).mul(S.w)); };
  const hold = (p) => clamp(p, vec3(-0.492, 0.003, -0.492), vec3(0.492, 0.99, 0.492));
  const lampAt = (q, n) => { const toL = U.lamp.sub(q); return max(dot(n, normalize(toL)), 0).mul(U.lampI).div(dot(toL, toL).mul(3).add(1)); };
  const heightOf = (T, R) => {
    const ts = T.x.add(T.y).add(T.z);
    const sl = float(1).sub(exp(max(ts.sub(0.5), 0).mul(-0.22))).mul(sin(T.w).mul(0.1).add(0.9)).mul(U.slH);
    return smoothstep(0.06, 0.36, R.y).mul(U.rdH).add(sl);
  };

  // ---- 1. diffuse (A -> B)
  const kDiffuse = Fn(() => {
    If(instanceIndex.lessThan(U.vCount), () => {
      const i = instanceIndex.add(U.vOff).toVar(), a8 = instanceIndex.add(U.vOff).mul(uint(8)).toVar();
      const T = TA.element(i).toVar(), R = RA.element(i).toVar();
      const s = uintBitsToFloat(auxBuf.element(a8.add(uint(7))));
      const sT = vec4(0).toVar(), sR = vec4(0).toVar(), ph = float(0).toVar();
      for (let f = 0; f < 6; f++) {
        const j = auxBuf.element(a8.add(uint(f)));
        const jj = select(j.equal(EMPTYU), i, j.add(U.vOff)).toVar();
        const Tj = TA.element(jj).toVar();
        sT.addAssign(Tj.sub(T)); sR.addAssign(RA.element(jj).sub(R));
        ph.addAssign(sin(Tj.w.sub(T.w)).mul(min(Tj.x.add(Tj.y).add(Tj.z).mul(0.5), 1)));
      }
      TB.element(i).assign(vec4(T.xyz.add(sT.xyz.mul(U.diffT.mul(s))), T.w.add(ph.mul(0.13))));
      RB.element(i).assign(vec4(R.x.add(sR.x.mul(U.Du.mul(s))), R.y.add(sR.y.mul(U.Dv.mul(s))), R.z.add(sR.z.mul(s.mul(0.2))), R.w.add(sR.w.mul(s.mul(0.03)))));
    });
  })().compute(64).setName('diffuse');

  // ---- 2. react (B -> A)
  const kReact = Fn(() => {
    If(instanceIndex.lessThan(U.vCount), () => {
      const i = instanceIndex.add(U.vOff).toVar(), d4 = instanceIndex.add(U.vOff).mul(uint(4)).toVar();
      const T = TB.element(i).toVar(), R = RB.element(i).toVar();
      const P4 = posBuf.element(i).toVar(), p = P4.xyz;
      const c = [0, 1, 2, 3].map(k => { const e = dep.element(d4.add(uint(k))); const v = float(atomicLoad(e)).toVar(); atomicStore(e, uint(0)); return v; });
      T.x.assign(T.x.add(c[0].mul(U.depAmt)).mul(U.decayT).min(60));
      T.y.assign(T.y.add(c[1].mul(U.depAmt)).mul(U.decayT).min(60));
      T.z.assign(T.z.add(c[2].mul(U.depAmt)).mul(U.decayT).min(60));
      const ts = T.x.add(T.y).add(T.z).toVar();
      T.w.assign(T.w.add(U.omega.mul(min(ts, 4).mul(0.22).add(1))).mod(6.2831853));

      const u = R.x.toVar(), v = R.y.toVar(), F = R.z.mul(U.foodDecay).toVar(), N = R.w.toVar();
      for (let k = 0; k < 8; k++) {
        const s = foodU.element(k), e = p.sub(s.xyz);
        F.addAssign(s.w.mul(exp(dot(e, e).mul(-1 / (0.014 * 0.014)))));
      }
      F.assign(F.mul(float(1).sub(min(ts.mul(0.004), 0.2))).clamp(0, 6));
      N.assign(N.add(float(1).sub(N).mul(U.regen)).sub(c[3].mul(U.eat)).add(F.mul(0.01)).clamp(0, 1));

      If(U.rdOn.greaterThan(0.5), () => {
        // feed and kill wander over the form, so the pattern changes character from place to place
        const sx = smoothstep(0.02, 0.8, p.y.add(sin(p.x.mul(9).add(p.z.mul(6))).mul(0.07)));
        const sy = sin(p.x.mul(7.3).add(p.z.mul(5.1)).add(p.y.mul(3.7))).mul(0.5).add(0.5);
        const lit = lampAt(p, octDec(P4.w)).mul(U.rdLight);
        const f = mix(U.feed.x, U.feed.y, sx).add(U.kTrail.mul(min(ts, 3))).add(U.kHy.mul(float(1).sub(N))).add(lit.mul(0.012)).add(F.mul(0.004)).toVar();
        const k = mix(U.kill.x, U.kill.y, sy).sub(lit.mul(0.002));
        const uvv = u.mul(v).mul(v);
        u.addAssign(U.rate.mul(f.mul(float(1).sub(u)).sub(uvv)));
        v.addAssign(U.rate.mul(uvv.sub(f.add(k).mul(v))));
        u.assign(u.clamp(0, 1)); v.assign(v.clamp(0, 1));
      });

      // the brush
      const w = smoothstep(U.bRad, U.bRad.mul(0.45), distance(p, U.bPos)).mul(U.bAmt.min(1)).toVar();
      If(U.bMode.equal(2), () => { v.assign(max(v, w.mul(0.9))); u.assign(min(u, float(1).sub(w.mul(0.5)))); });
      If(U.bMode.equal(5), () => {
        const k = float(1).sub(smoothstep(U.bRad, U.bRad.mul(0.6), distance(p, U.bPos)));
        T.x.mulAssign(k); T.y.mulAssign(k); T.z.mulAssign(k);
        v.mulAssign(k); u.assign(mix(1, u, k)); F.mulAssign(k); N.assign(mix(1, N, k));
      });
      TA.element(i).assign(T);
      RA.element(i).assign(vec4(u, v, F, N));
    });
  })().compute(64).setName('react');

  // ---- 3. finalize: relief height and the normal of the displaced surface
  const kFinal = Fn(() => {
    If(instanceIndex.lessThan(U.vCount), () => {
      const i = instanceIndex.add(U.vOff).toVar(), a8 = instanceIndex.add(U.vOff).mul(uint(8)).toVar();
      const P4 = posBuf.element(i).toVar(), n = octDec(P4.w).toVar();
      const h0 = heightOf(TA.element(i), RA.element(i)).toVar();
      const g = vec3(0).toVar(), val = float(0).toVar();
      for (let f = 0; f < 6; f++) {
        const j = auxBuf.element(a8.add(uint(f)));
        const ok = j.notEqual(EMPTYU);
        const jj = select(ok, j.add(U.vOff), i).toVar();
        const e = posBuf.element(jj).xyz.sub(P4.xyz).toVar();
        const hj = heightOf(TA.element(jj), RA.element(jj));
        g.addAssign(e.mul(hj.sub(h0).div(max(dot(e, e), 1e-10))));
        val.addAssign(select(ok, float(1), float(0)));
      }
      g.mulAssign(float(2).div(max(val, 1)));
      g.subAssign(n.mul(dot(g, n)));
      outBuf.element(i).assign(vec4(normalize(n.sub(g)), h0));
    });
  })().compute(64).setName('finalize');

  // ---- 4. the slime mould
  const rndFn = (rs) => () => { rs.assign(pcg(rs)); return u2f(rs); };
  const spawnAt = (a, rnd, center, rad) => {
    const q = center.add(vec3(rnd(), rnd(), rnd()).sub(0.5).mul(2).mul(rad)).toVar();
    project(q); project(q); project(q);
    a.assign(vec4(hold(q), octEnc(normalize(vec3(rnd(), rnd(), rnd()).sub(0.5).add(vec3(1e-4, 2e-4, 0))))));
  };
  const kAgents = Fn(() => {
    If(instanceIndex.lessThan(U.aCount), () => {
      const gi = instanceIndex.add(U.aOff).toVar();
      const a = agents.element(gi).toVar();
      const sp = instanceIndex.mod(U.nSpecies).toVar();
      const rs = pcg(gi.mul(uint(2654435761)).add(floatBitsToUint(a.x).mul(uint(31))).add(floatBitsToUint(a.z).mul(uint(131))).add(U.frame)).toVar();
      const rnd = rndFn(rs);
      const recruit = select(U.bMode.equal(1).and(sp.equal(U.bSpecies)), float(1), float(0)).toVar();
      const me = vec3(select(sp.equal(uint(0)), float(1), float(0)), select(sp.equal(uint(1)), float(1), float(0)), select(sp.equal(uint(2)), float(1), float(0))).toVar();
      If(a.w.lessThan(0), () => {
        // asleep in the pool: woken by the brush, or budded off a living agent where its colony is still thin
        If(recruit.greaterThan(0.5).and(rnd().lessThan(U.bAmt)), () => { spawnAt(a, rnd, U.bPos, U.bRad); })
          .ElseIf(rnd().lessThan(U.birth), () => {
            const per = U.aCount.div(U.nSpecies).toVar();
            const j = uint(rnd().mul(float(per))).min(per.sub(uint(1))).mul(U.nSpecies).add(sp).add(U.aOff);
            const o = agents.element(j).toVar();
            If(o.w.greaterThanEqual(0), () => {
              const vi = lookup(o.xyz).toVar();
              If(vi.notEqual(EMPTYU), () => {
                If(dot(TA.element(vi).xyz, me).lessThan(U.birthCap), () => {
                  a.assign(vec4(o.xyz.add(vec3(rnd(), rnd(), rnd()).sub(0.5).mul(U.h.mul(2))), octEnc(normalize(vec3(rnd(), rnd(), rnd()).sub(0.5).add(vec3(1e-4, 2e-4, 0))))));
                });
              });
            });
          });
        If(a.w.lessThan(0), () => { a.x.assign(a.x.add(1).mod(4096)); });           // so that the next step draws different numbers
      }).Else(() => {
        const p = a.xyz.toVar();
        const n0 = normalize(sdfAt(p).xyz).toVar();
        const d = tangent(octDec(a.w), n0).toVar(), b = cross(n0, d).toVar();
        const par = specU.element(sp).toVar();                         // sense angle, sense distance, turn angle, step
        const sense = (ang) => {
          const dir = ang === null ? d : d.mul(cos(ang)).add(b.mul(sin(ang)));
          const q = p.add(dir.mul(par.y)).toVar();
          const Sq = sdfAt(q), nq = normalize(Sq.xyz).toVar();
          q.subAssign(nq.mul(Sq.w));
          const vi = lookupNear(q, nq).toVar(), val = float(0).toVar();
          If(vi.notEqual(EMPTYU), () => {
            const T = TA.element(vi).toVar(), R = RA.element(vi).toVar();
            const own = dot(T.xyz, me), oth = T.x.add(T.y).add(T.z).sub(own);
            const gn = own.sub(own.mul(own).div(U.crowd.mul(2))).max(U.crowd.negate());      // too much of a good thing repels
            val.assign(gn.add(oth.mul(U.cross)).add(R.z.mul(U.wFood)).add(R.y.mul(U.wRD)).add(float(1).sub(R.w).mul(U.wHy)));
          });
          val.addAssign(lampAt(q, nq).mul(U.wLight));
          return val;
        };
        const F = sense(null).toVar(), L = sense(par.x).toVar(), Rr = sense(par.x.negate()).toVar();
        const turn = rnd().sub(0.5).mul(U.jitter).toVar(), r = rnd();
        If(F.lessThan(L).and(F.lessThan(Rr)), () => { turn.addAssign(select(r.lessThan(0.5), par.z, par.z.negate())); })
          .ElseIf(L.greaterThan(Rr).and(L.greaterThan(F)), () => { turn.addAssign(par.z); })
          .ElseIf(Rr.greaterThan(L).and(Rr.greaterThan(F)), () => { turn.subAssign(par.z); });
        d.assign(d.mul(cos(turn)).add(b.mul(sin(turn))));
        p.addAssign(d.mul(par.w));
        const S1 = sdfAt(p), n1 = normalize(S1.xyz).toVar();
        p.subAssign(n1.mul(S1.w));
        If(p.y.lessThan(0.004), () => { d.y.assign(abs(d.y).add(0.2)); });
        p.assign(hold(p));
        const vi = lookupNear(p, n1).toVar();
        If(vi.notEqual(EMPTYU), () => {
          atomicAdd(dep.element(vi.mul(uint(4)).add(sp)), uint(1));
          // jammed in: strike out in a new direction
          If(dot(TA.element(vi).xyz, me).greaterThan(U.crowd.mul(2.2)), () => {
            const th = rnd().mul(6.2831853);
            d.assign(d.mul(cos(th)).add(cross(n1, d).mul(sin(th))));
          });
        });
        a.assign(vec4(p, octEnc(normalize(d))));
        If(U.bMode.equal(5).and(distance(p, U.bPos).lessThan(U.bRad)), () => { a.w.assign(-1); });
        If(recruit.greaterThan(0.5).and(rnd().lessThan(U.bAmt.mul(0.12))), () => { spawnAt(a, rnd, U.bPos, U.bRad); });
      });
      agents.element(gi).assign(a);
    });
  })().compute(64).setName('agents');

  // ---- 5. hyphae
  const kTips = Fn(() => {
    const j = instanceIndex, base = j.add(U.sid.mul(uint(TIPS))).mul(uint(3)).toVar();
    const A = tips.element(base).toVar(), B = tips.element(base.add(uint(1))).toVar(), C = tips.element(base.add(uint(2))).toVar();
    const rs = pcg(j.mul(uint(2246822519)).add(floatBitsToUint(A.x).mul(uint(31))).add(floatBitsToUint(A.y).mul(uint(131))).add(U.frame.mul(uint(977)))).toVar();
    const rnd = rndFn(rs);
    const sOff = U.sid.mul(uint(SEGS)).toVar(), fOff = U.sid.mul(uint(FRUITS)).toVar(), c4 = U.sid.mul(uint(4)).toVar();
    If(A.w.greaterThan(0), () => {
      B.w.assign(0);
      const p = A.xyz.toVar();
      const n0 = normalize(sdfAt(p).xyz).toVar();
      const d = tangent(B.xyz, n0).toVar(), b = cross(n0, d).toVar();
      const sense = (cs, sn) => {
        const q = p.add(d.mul(cs).add(b.mul(sn)).mul(U.tipSD)).toVar();
        const Sq = sdfAt(q), nq = normalize(Sq.xyz).toVar();
        q.subAssign(nq.mul(Sq.w));
        const vi = lookupNear(q, nq).toVar(), val = float(0.6).toVar();
        If(vi.notEqual(EMPTYU), () => { const R = RA.element(vi); val.assign(R.w.add(R.z.mul(U.wFoodHy))); });
        return val;
      };
      const Fw = sense(1, 0).toVar(), L = sense(0.707, 0.707).toVar(), Rr = sense(0.707, -0.707).toVar();
      const turn = rnd().sub(0.5).mul(U.wander).add(L.sub(Rr).mul(U.steer)).clamp(-0.9, 0.9);
      const toL = normalize(U.lamp.sub(p));
      const pull = toL.sub(n0.mul(dot(toL, n0))).mul(U.photo.mul(U.lampI).min(1.5)).add(vec3(0, 1, 0).sub(n0.mul(n0.y)).mul(U.grav));
      d.assign(normalize(d.mul(cos(turn)).add(b.mul(sin(turn))).add(pull.mul(0.12))));
      p.addAssign(d.mul(U.tipStep));
      const S1 = sdfAt(p), n1 = normalize(S1.xyz).toVar();
      p.subAssign(n1.mul(S1.w));
      If(p.y.lessThan(0.006), () => { d.y.assign(abs(d.y).add(0.3)); });
      p.assign(hold(p));
      const vi = lookupNear(p, n1).toVar();
      If(vi.notEqual(EMPTYU), () => { atomicAdd(dep.element(vi.mul(uint(4)).add(uint(3))), uint(1)); });
      const life = A.w.toVar(), gen = C.w.toVar();
      const die = select(Fw.lessThan(U.starve).and(rnd().greaterThan(0.04)), float(1), float(0)).toVar();
      If(distance(p, C.xyz).greaterThanEqual(U.segLen), () => {
        // the store of segments is a ring: when it is full the oldest growth gives way to the newest
        const slot = atomicAdd(cnt.element(c4), uint(1)).mod(uint(SEGS)).toVar();
        const sa = slot.add(sOff).mul(uint(2)).toVar();
        segs.element(sa).assign(vec4(C.xyz, U.stepId));
        segs.element(sa.add(uint(1))).assign(vec4(p, float(1).div(gen.mul(U.taper).add(1)).max(0.42)));
        C.assign(vec4(p, gen));
        life.subAssign(1);
        If(rnd().lessThan(U.branchP.mul(Fw.min(1))), () => { B.w.assign(1); });
      });
      If(life.lessThanEqual(0), () => { die.assign(1); });
      If(die.greaterThan(0.5), () => {
        life.assign(-1);
        If(rnd().lessThan(U.fruitP), () => {
          const f = atomicAdd(cnt.element(c4.add(uint(1))), uint(1)).toVar();
          If(f.lessThan(uint(FRUITS)), () => {
            const fa = f.add(fOff).mul(uint(2)).toVar();
            fruits.element(fa).assign(vec4(p, U.stepId));
            fruits.element(fa.add(uint(1))).assign(vec4(n1, rnd().mul(0.98).add(0.02)));
          }).Else(() => { atomicStore(cnt.element(c4.add(uint(1))), uint(FRUITS)); });
        });
      });
      If(U.bMode.equal(5).and(distance(p, U.bPos).lessThan(U.bRad)), () => { life.assign(-1); });
      A.assign(vec4(p, life)); B.assign(vec4(d, B.w));
    }).Else(() => {
      // a free slot: take up a branch that some tip has asked for, or a seed from the brush
      const k = uint(rnd().mul(TIPS)).min(uint(TIPS - 1)).add(U.sid.mul(uint(TIPS))).mul(uint(3)).toVar();
      const PA = tips.element(k).toVar(), PB = tips.element(k.add(uint(1))).toVar(), PC = tips.element(k.add(uint(2))).toVar();
      If(PA.w.greaterThan(0).and(PB.w.greaterThan(0.5)).and(U.hyOn.greaterThan(0.5)).and(j.lessThan(U.maxTips)), () => {
        const n = normalize(sdfAt(PA.xyz).xyz).toVar();
        const side = select(rnd().lessThan(0.5), float(1), float(-1));
        const ang = U.branchA.mul(rnd().mul(0.5).add(0.75)).mul(side);
        const pd = tangent(PB.xyz, n).toVar();
        A.assign(vec4(PA.xyz, PA.w.mul(0.86)));
        B.assign(vec4(normalize(pd.mul(cos(ang)).add(cross(n, pd).mul(sin(ang)))), 0));
        C.assign(vec4(PA.xyz, PC.w.add(1)));
      }).ElseIf(U.bMode.equal(3).and(rnd().lessThan(U.bAmt)), () => {
        const q = U.bPos.add(vec3(rnd(), rnd(), rnd()).sub(0.5).mul(U.bRad.mul(0.5))).toVar();
        project(q); project(q);
        A.assign(vec4(hold(q), U.life));
        B.assign(vec4(normalize(vec3(rnd(), rnd(), rnd()).sub(0.5).add(vec3(1e-4, 2e-4, 0))), 0));
        C.assign(vec4(hold(q), 0));
      });
    });
    tips.element(base).assign(A); tips.element(base.add(uint(1))).assign(B); tips.element(base.add(uint(2))).assign(C);
  })().compute(TIPS).setName('tips');

  // ---- prune tubes and blooms under the brush
  const kPrune = Fn(() => {
    const j = instanceIndex;
    const sa = j.add(U.sid.mul(uint(SEGS))).mul(uint(2)).toVar();
    const a = segs.element(sa), b = segs.element(sa.add(uint(1))).toVar();
    If(b.w.greaterThan(0).and(distance(a.xyz.add(b.xyz).mul(0.5), U.bPos).lessThan(U.bRad)), () => { segs.element(sa.add(uint(1))).assign(vec4(b.xyz, 0)); });
    If(j.lessThan(uint(FRUITS)), () => {
      const fa = j.add(U.sid.mul(uint(FRUITS))).mul(uint(2)).toVar();
      const fb = fruits.element(fa.add(uint(1))).toVar();
      If(distance(fruits.element(fa).xyz, U.bPos).lessThan(U.bRad), () => { fruits.element(fa.add(uint(1))).assign(vec4(fb.xyz, 0)); });
    });
  })().compute(SEGS).setName('prune');

  // ---- resets
  const kInitV = Fn(() => {
    If(instanceIndex.lessThan(U.vCount), () => {
      const i = instanceIndex.add(U.vOff).toVar(), d4 = instanceIndex.add(U.vOff).mul(uint(4)).toVar();
      const P4 = posBuf.element(i).toVar();
      const rs = pcg(i.mul(uint(2654435761)).add(U.frame)).toVar(), rnd = rndFn(rs);
      const v = float(0).toVar();
      If(U.rdOn.greaterThan(0.5), () => {
        for (let k = 0; k < 8; k++) {
          const s = seedU.element(k);
          v.assign(max(v, smoothstep(s.w, s.w.mul(0.3), distance(P4.xyz, s.xyz)).mul(select(uint(k).lessThan(U.nSeeds), float(1), float(0)))));
        }
        // a scatter of spores: whole little patches, since a single vertex cannot nucleate
        const cell = floor(P4.xyz.add(vec3(0.5, 0, 0.5)).mul(U.invH).mul(0.25));
        const ck = uint(cell.x).add(uint(cell.y).mul(uint(1031))).add(uint(cell.z).mul(uint(1048583))).add(U.frame);
        If(u2f(pcg(ck)).lessThan(U.specks), () => { v.assign(1); });
      });
      TA.element(i).assign(vec4(0, 0, 0, rnd().mul(6.2831853)));
      RA.element(i).assign(vec4(float(1).sub(v.mul(0.5)), v, 0, 1));
      outBuf.element(i).assign(vec4(octDec(P4.w), 0));
      for (let k = 0; k < 4; k++) atomicStore(dep.element(d4.add(uint(k))), uint(0));
    });
  })().compute(64).setName('initVerts');

  const kInitA = Fn(() => {
    If(instanceIndex.lessThan(U.aCount), () => {
      const gi = instanceIndex.add(U.aOff).toVar();
      const rs = pcg(gi.mul(uint(2654435761)).add(U.frame.mul(uint(7919)))).toVar(), rnd = rndFn(rs);
      const a = vec4(0, 0.5, 0, -1).toVar();
      If(U.slimeOn.greaterThan(0.5).and(rnd().lessThan(U.initAlive)), () => {
        If(rnd().lessThan(U.initUniform), () => {
          const vi = uint(rnd().mul(float(U.vCount))).min(U.vCount.sub(uint(1))).add(U.vOff);
          a.assign(vec4(posBuf.element(vi).xyz, octEnc(normalize(vec3(rnd(), rnd(), rnd()).sub(0.5).add(vec3(1e-4, 2e-4, 0))))));
        }).Else(() => {
          const s = seedU.element(uint(rnd().mul(float(U.nSeeds))).min(U.nSeeds.sub(uint(1))));
          spawnAt(a, rnd, s.xyz, s.w);
        });
      });
      agents.element(gi).assign(a);
    });
  })().compute(64).setName('initAgents');

  const kInitH = Fn(() => {
    const j = instanceIndex;
    const sa = j.add(U.sid.mul(uint(SEGS))).mul(uint(2)).toVar();
    segs.element(sa).assign(vec4(0)); segs.element(sa.add(uint(1))).assign(vec4(0));
    If(j.lessThan(uint(FRUITS)), () => {
      const fa = j.add(U.sid.mul(uint(FRUITS))).mul(uint(2)).toVar();
      fruits.element(fa).assign(vec4(0)); fruits.element(fa.add(uint(1))).assign(vec4(0));
    });
    If(j.lessThan(uint(4)), () => { atomicStore(cnt.element(U.sid.mul(uint(4)).add(j)), uint(0)); });
    If(j.lessThan(uint(TIPS)), () => {
      const base = j.add(U.sid.mul(uint(TIPS))).mul(uint(3)).toVar();
      const rs = pcg(j.mul(uint(2654435761)).add(U.frame.mul(uint(31)))).toVar(), rnd = rndFn(rs);
      const A = vec4(0, 0.5, 0, -1).toVar(), B = vec4(0, 1, 0, 0).toVar(), C = vec4(0).toVar();
      If(j.lessThan(U.tipSeeds).and(U.hyOn.greaterThan(0.5)), () => {
        const s = seedU.element(j.mod(U.nSeeds));
        const q = s.xyz.add(vec3(rnd(), rnd(), rnd()).sub(0.5).mul(0.012)).toVar();
        project(q); project(q); project(q);
        A.assign(vec4(hold(q), U.life.mul(rnd().mul(0.4).add(0.8))));
        B.assign(vec4(normalize(vec3(rnd(), rnd(), rnd()).sub(0.5).add(vec3(1e-4, 2e-4, 0))), 0));
        C.assign(vec4(hold(q), 0));
      });
      tips.element(base).assign(A); tips.element(base.add(uint(1))).assign(B); tips.element(base.add(uint(2))).assign(C);
    });
  })().compute(SEGS).setName('initHyphae');

  // ---- a few numbers for the CPU
  const PN = 1024;
  const kProbe = Fn(() => {
    const sT = vec3(0).toVar(), act = float(0).toVar(), sv = float(0).toVar(), cov = float(0).toVar(), sF = float(0).toVar(), sN = float(0).toVar(), rdAct = float(0).toVar();
    const stride = U.vCount.div(uint(PN)).max(uint(1));
    Loop({ start: uint(0), end: uint(PN), type: 'uint', condition: '<' }, ({ i }) => {
      const vi = i.mul(stride).min(U.vCount.sub(uint(1))).add(U.vOff);
      const T = TA.element(vi).toVar(), R = RA.element(vi).toVar(), T0 = TB.element(vi).toVar(), R0 = RB.element(vi).toVar();
      const ts = T.x.add(T.y).add(T.z);
      sT.addAssign(T.xyz); act.addAssign(abs(ts.sub(T0.x.add(T0.y).add(T0.z)))); rdAct.addAssign(abs(R.y.sub(R0.y)));
      sv.addAssign(R.y); sF.addAssign(R.z); sN.addAssign(R.w);
      cov.addAssign(select(ts.greaterThan(0.4).or(R.y.greaterThan(0.12)).or(R.w.lessThan(0.6)), float(1), float(0)));
    });
    const alive = float(0).toVar();
    Loop({ start: uint(0), end: uint(TIPS), type: 'uint', condition: '<' }, ({ i }) => {
      alive.addAssign(select(tips.element(i.add(U.sid.mul(uint(TIPS))).mul(uint(3))).w.greaterThan(0), float(1), float(0)));
    });
    probe.element(0).assign(vec4(sT.div(PN), act.div(PN)));
    probe.element(1).assign(vec4(sv.div(PN), cov.div(PN), alive, float(cntRead.element(U.sid.mul(uint(4))))));
    probe.element(2).assign(vec4(float(cntRead.element(U.sid.mul(uint(4)).add(uint(1)))), sF.div(PN), sN.div(PN), rdAct.div(PN)));
    probe.element(3).assign(vec4(float(U.sid), U.stepId, 0, 0));
  })().compute(1).setName('probe');

  // ---- driving it
  const select_ = (i) => {
    const l = lay[i];
    U.vOff.value = l.vOff; U.vCount.value = l.nv; U.aOff.value = l.aOff; U.aCount.value = l.na;
    U.hOff.value = l.hOff; U.hShift.value = 32 - l.hBits; U.hMask.value = (1 << l.hBits) - 1;
    U.h.value = l.h; U.invH.value = 1 / l.h; U.slot.value = i; U.sid.value = i;
    kDiffuse.count = kReact.count = kFinal.count = kInitV.count = l.nv;
    kAgents.count = kInitA.count = l.na;
  };

  return {
    NV, NA, HS, SEGS, RES, lay, attr, U, specArr, foodArr, seedArr, atlas, nrmAttr: new THREE.BufferAttribute(nrmArr, 4, true),
    nodes: { posBuf, outBuf, TA, RA, segs, fruits, sdfSlot },
    k: { kDiffuse, kReact, kFinal, kAgents, kTips, kPrune, kInitV, kInitA, kInitH, kProbe },
    select: select_,
  };
}
