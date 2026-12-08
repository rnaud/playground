// Firebreak: what the fire throws up. GPU particles, each born on a cell the simulation says is burning:
// smoke (soft billboards that rise in a plume, lean with the wind and are lit orange from underneath by the
// glow map), flames (camera-facing tongues standing on the burning cells, tall in the crowns, low in the
// grass), embers (sparks lofted from crown fires and carried downwind), and the bomber's water curtain.
// Births are steered by a list of hot 8x8 blocks the CPU builds from the statistics readback, so the
// particles go where the fire is without searching the whole grid.
import * as THREE from 'three/webgpu';
import {
  Fn, If, Loop, Break, float, int, uint, vec2, vec3, vec4, ivec2, instanceIndex, instancedArray, uniform, uniformArray, textureLoad, texture,
  hash, select, mix, max, min, abs, exp, smoothstep, sin, cos, sqrt, dot, cross, normalize, length, clamp, positionGeometry,
  cameraPosition, cameraProjectionMatrix, cameraViewMatrix, uv, varying,
} from 'three/tsl';
import { N, CELL, WORLD } from './world.js?v=6';
import { BLK } from './sim.js?v=6';
import { U, noiseTex } from './render.js?v=6';

const MAX_SRC = 64;

export class Fx {
  constructor(renderer, scene, sim, q = 1) {
    this.renderer = renderer; this.sim = sim;
    this.src = []; for (let i = 0; i < MAX_SRC; i++) this.src.push(new THREE.Vector4());
    const u = this.u = {
      dt: uniform(1 / 60), gdt: uniform(1 / 60), time: uniform(0), srcN: uniform(0, 'int'), frame: uniform(0),
      wind: uniform(new THREE.Vector3(1, 0, 0)),         // metres per second the air moves at the ground
      smokeRate: uniform(0.04), flameRate: uniform(1),
      spray: uniform(new THREE.Vector4(0, 0, 0, 0)), sprayVel: uniform(new THREE.Vector3()),
      overlay: U.overlay,
    };
    const SRC = uniformArray(this.src);
    const HB = sim.HB, ST = sim.ST;
    const rndF = (k) => hash(instanceIndex.add(uint(u.frame).mul(uint(7919))).add(uint(k * 104729)));
    const ground = (x, z) => HB.element(clamp(int(x.div(CELL)), int(0), int(N - 1)).add(clamp(int(z.div(CELL)), int(0), int(N - 1)).mul(int(N))));
    // pick a cell in one of the hot blocks; returns [cell ivec2, fire]
    const pick = (k) => {
      const b = SRC.element(int(rndF(k).mul(float(u.srcN)).min(float(u.srcN).sub(1)))).toVar();
      const c = ivec2(int(b.x).add(int(rndF(k + 1).mul(BLK))), int(b.y).add(int(rndF(k + 2).mul(BLK)))).toVar();
      return c;
    };

    // ---------------- smoke
    const NS = Math.round(3200 * q);   // fewer, denser puffs: smoke is all overdraw, and this keeps it a few ms
    const sPos = instancedArray(NS, 'vec4'), sVel = instancedArray(NS, 'vec4'), sAux = instancedArray(NS, 'vec4');
    this.cSmokeInit = Fn(() => { sPos.element(instanceIndex).assign(vec4(0, -999, 0, 1)); sVel.element(instanceIndex).assign(vec4(0, 0, 0, 0)); })().compute(NS);
    this.cSmoke = Fn(() => {
      const P = sPos.element(instanceIndex), V = sVel.element(instanceIndex), A = sAux.element(instanceIndex);
      const p = P.xyz.toVar(), age = P.w.toVar(), v = V.xyz.toVar(), span = V.w.toVar(), aux = A.toVar();
      const dt = u.gdt;
      If(age.greaterThanEqual(span), () => {
        If(u.srcN.greaterThan(0).and(rndF(1).lessThan(u.smokeRate)), () => {
          const c = pick(3);
          const s = textureLoad(sim.tex, c).level(0);
          If(s.y.greaterThan(0.03), () => {
            const x = float(c.x).add(rndF(7)).mul(CELL), z = float(c.y).add(rndF(8)).mul(CELL);
            const type = ST.element(c.x.add(c.y.mul(int(N)))).y;
            const crown = select(type.equal(3), float(1), float(0));
            p.assign(vec3(x, ground(x, z).add(mix(1, 12, crown)), z));
            v.assign(vec3(0, float(3).add(s.y.mul(9)), 0));
            age.assign(0); span.assign(rndF(9).mul(26).add(18));
            aux.assign(vec4(rndF(10).mul(0.6).add(0.7), s.y, rndF(11), crown));
          });
        });
      }).Else(() => {
        const g = ground(p.x, p.z);
        const above = max(p.y.sub(g), 0);
        const lift = aux.y.mul(22).add(6).mul(exp(age.div(-30))).add(1.5);
        const drift = u.wind.mul(above.div(180).min(1).mul(1.1).add(0.12));     // still air at the base, the wind takes it aloft
        const turb = vec3(sin(p.z.mul(0.021).add(u.time.mul(0.3)).add(aux.z.mul(6))), sin(p.x.mul(0.017).add(u.time.mul(0.23))).mul(0.4), cos(p.x.mul(0.019).sub(u.time.mul(0.27)).add(aux.z.mul(4)))).mul(2.2);
        const target = vec3(drift.x, lift, drift.z).add(turb);
        v.assign(mix(v, target, float(1).sub(exp(dt.mul(-0.9)))));
        p.addAssign(v.mul(dt));
        p.y.assign(max(p.y, g.add(1)));
        age.addAssign(dt);
      });
      P.assign(vec4(p, age)); V.assign(vec4(v, span)); A.assign(aux);
    })().compute(NS).setName('smoke');
    {
      const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
      const P = sPos.element(instanceIndex), V = sVel.element(instanceIndex), A = sAux.element(instanceIndex);
      const t = P.w.div(max(V.w, 0.01));
      const alive = P.w.lessThan(V.w);
      const size = mix(float(4), float(85), t.clamp(0, 1).pow(0.8)).mul(A.x).mul(A.y.mul(0.6).add(0.7)).mul(A.w.mul(0.5).add(1));
      // everything per particle is worked out once per vertex and carried over: the fragments only shape the puff
      const g = ground(P.x, P.z);
      const glow = texture(sim.glow, P.xz.div(WORLD)).level(0).x;
      const above = P.y.sub(g);
      const vFire = varying(vec3(1.0, 0.28, 0.05).mul(glow.mul(1.3)).mul(exp(above.div(-45))).mul(float(1).sub(t).mul(0.7).add(0.3)), 'vSmokeFire');
      const vBase = varying(mix(vec3(0.09, 0.085, 0.08), vec3(0.33, 0.32, 0.31), smoothstep(0.0, 0.8, t)).mul(mix(float(0.8), float(1.0), A.z)), 'vSmokeBase');
      const camD = length(cameraPosition.sub(P.xyz));
      // thin at the base of a column, thicker aloft; thinner again seen from the strategy height so the map reads through it
      const aRaw = smoothstep(0.0, 0.07, t).mul(float(1).sub(smoothstep(0.5, 1.0, t)))
        .mul(smoothstep(15, 90, camD)).mul(mix(float(1), float(0.45), smoothstep(700, 2400, camD)))
        .mul(mix(float(0.3), float(1), smoothstep(4, 80, above)))
        .mul(0.2).mul(float(1).sub(u.overlay.mul(0.94)));
      const vAlpha = varying(aRaw, 'vSmokeAlpha');
      m.vertexNode = Fn(() => {
        const vc = cameraViewMatrix.mul(vec4(P.xyz, 1)).toVar();
        const ang = A.z.mul(6.28).add(P.w.mul(0.05));
        const c = cos(ang), s = sin(ang), q2 = positionGeometry.xy;
        vc.xy.addAssign(vec2(q2.x.mul(c).sub(q2.y.mul(s)), q2.x.mul(s).add(q2.y.mul(c))).mul(size));
        // puffs too faint to see are not drawn at all
        return cameraProjectionMatrix.mul(select(alive.and(aRaw.greaterThan(0.004)), vc, vec4(0, 0, 10, 1)));
      })();
      const vSeed = varying(vec2(A.z.mul(3.1), A.z.mul(5.7).sub(P.w.mul(0.01))), 'vSmokeSeed');
      m.colorNode = Fn(() => {
        const q2 = uv().sub(0.5).mul(2);
        const r = length(q2);
        const nz = texture(noiseTex, uv().mul(0.45).add(vSeed)).r;
        const mask = smoothstep(1.0, 0.25, r.add(nz.sub(0.5).mul(0.9)));
        const lit = mix(U.bounce.mul(1.1).add(U.sky.mul(0.45)), U.sunColor.mul(0.8).add(U.sky.mul(0.4)), q2.y.mul(-0.5).add(0.5).mul(0.6).add(0.3));
        return vec4(vBase.mul(lit).add(vFire), mask.mul(vAlpha));
      })();
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m);
      mesh.count = NS; mesh.frustumCulled = false; mesh.renderOrder = 10;
      scene.add(mesh); this.smokeMesh = mesh;
    }

    // ---------------- flames
    const NF = Math.round(7000 * q);
    const fPos = instancedArray(NF, 'vec4'), fAux = instancedArray(NF, 'vec4');      // xyz + age | height, life, seed, heat
    this.cFlameInit = Fn(() => { fPos.element(instanceIndex).assign(vec4(0, -999, 0, 9)); fAux.element(instanceIndex).assign(vec4(0, 1, 0, 0)); })().compute(NF);
    this.cFlame = Fn(() => {
      const P = fPos.element(instanceIndex), A = fAux.element(instanceIndex);
      const p = P.xyz.toVar(), age = P.w.toVar(), aux = A.toVar();
      If(age.greaterThanEqual(aux.y), () => {
        p.y.assign(-999);
        If(u.srcN.greaterThan(0).and(rndF(21).lessThan(u.flameRate)), () => {
          Loop(3, ({ i }) => {
            const c = pick(30).toVar();
            const s = textureLoad(sim.tex, c).level(0);
            If(s.y.greaterThan(0.05), () => {
              const x = float(c.x).add(rndF(40)).mul(CELL), z = float(c.y).add(rndF(41)).mul(CELL);
              const type = ST.element(c.x.add(c.y.mul(int(N)))).y;
              const tall = select(type.equal(3), float(15), select(type.equal(4), float(10), select(type.equal(2), float(5), float(2.2))));
              p.assign(vec3(x, ground(x, z).sub(0.5).add(select(type.equal(3), rndF(43).mul(9), float(0))), z));
              age.assign(0);
              aux.assign(vec4(tall.mul(s.y.mul(0.8).add(0.35)).mul(rndF(42).mul(0.6).add(0.6)), rndF(44).mul(0.7).add(0.45), rndF(45), s.y));
              Break();
            });
          });
        });
      }).Else(() => {
        age.addAssign(u.dt);
        p.addAssign(vec3(u.wind.x, 2.0, u.wind.z).mul(u.dt).mul(0.25));
      });
      P.assign(vec4(p, age)); A.assign(aux);
    })().compute(NF).setName('flames');
    {
      const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide });
      const P = fPos.element(instanceIndex), A = fAux.element(instanceIndex);
      const t = P.w.div(A.y).clamp(0, 1);
      const H = A.x.mul(smoothstep(0.0, 0.2, t).mul(0.6).add(0.4)).mul(float(1).sub(t.mul(0.4)));
      m.vertexNode = Fn(() => {
        const c = P.xyz;
        const toEye = normalize(cameraPosition.sub(c));
        const side = normalize(cross(vec3(0, 1, 0), toEye));
        const lean = vec3(u.wind.x, 0, u.wind.z).mul(0.05).mul(positionGeometry.y.add(0.5));
        const wp = c.add(side.mul(positionGeometry.x.mul(H).mul(0.55))).add(vec3(0, positionGeometry.y.add(0.5).mul(H), 0)).add(lean.mul(H).mul(0.1));
        return cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(select(P.y.greaterThan(-900), wp, vec3(0, -9999, 0)), 1));
      })();
      const vFSeed = varying(A.z, 'vFlameSeed');
      const vFGain = varying(smoothstep(0.0, 0.12, t).mul(float(1).sub(smoothstep(0.55, 1.0, t))).mul(mix(float(1), float(0.25), smoothstep(300, 1600, length(cameraPosition.sub(P.xyz))))).mul(A.w.mul(0.9).add(0.4)).mul(float(1).sub(u.overlay.mul(0.95))), 'vFlameGain');
      m.colorNode = Fn(() => {
        const q2 = uv();
        const x = q2.x.sub(0.5).mul(2), y = q2.y;
        const nz = texture(noiseTex, vec2(q2.x.mul(0.35).add(vFSeed.mul(7)), q2.y.mul(0.3).sub(u.time.mul(0.9)).add(vFSeed))).r;
        const shape = smoothstep(1.0, 0.2, abs(x).div(float(1).sub(y).mul(0.9).add(0.1)).add(nz.sub(0.5).mul(0.8))).mul(smoothstep(1.0, 0.55, y.add(nz.mul(0.3))));
        const core = smoothstep(0.55, 0.0, abs(x).add(y.mul(0.7)));
        const col = mix(vec3(0.9, 0.16, 0.02), vec3(1.0, 0.55, 0.15), core).mul(mix(float(0.55), float(1.15), core));
        return vec4(col.mul(shape).mul(vFGain).mul(0.75), 1);
      })();
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m);
      mesh.count = NF; mesh.frustumCulled = false; mesh.renderOrder = 9;
      scene.add(mesh); this.flameMesh = mesh;
    }

    // ---------------- embers
    const NE = Math.round(3000 * q);
    const ePos = instancedArray(NE, 'vec4'), eVel = instancedArray(NE, 'vec4');
    this.cEmberInit = Fn(() => { ePos.element(instanceIndex).assign(vec4(0, -999, 0, 0)); eVel.element(instanceIndex).assign(vec4(0, 0, 0, 1)); })().compute(NE);
    this.cEmber = Fn(() => {
      const P = ePos.element(instanceIndex), V = eVel.element(instanceIndex);
      const p = P.xyz.toVar(), life = P.w.toVar(), v = V.xyz.toVar(), span = V.w.toVar();
      If(life.lessThanEqual(0), () => {
        p.y.assign(-999);
        If(u.srcN.greaterThan(0).and(rndF(61).lessThan(0.2)), () => {
          const c = pick(62);
          const s = textureLoad(sim.tex, c).level(0);
          If(s.y.greaterThan(0.5), () => {
            const x = float(c.x).add(rndF(70)).mul(CELL), z = float(c.y).add(rndF(71)).mul(CELL);
            p.assign(vec3(x, ground(x, z).add(rndF(72).mul(14)), z));
            v.assign(vec3(rndF(73).sub(0.5).mul(6), rndF(74).mul(18).add(8), rndF(75).sub(0.5).mul(6)).add(u.wind.mul(0.5)));
            span.assign(rndF(76).mul(4).add(1.5)); life.assign(1);
          });
        });
      }).Else(() => {
        const dt = u.dt;
        const fl = vec3(sin(p.y.mul(0.3).add(span.mul(40))), 0, cos(p.y.mul(0.27).add(span.mul(30)))).mul(4);
        v.addAssign(u.wind.mul(1.3).add(fl).sub(vec3(v.x, 0, v.z)).mul(float(1).sub(exp(dt.mul(-1.2)))));
        v.y.subAssign(dt.mul(4.5));
        p.addAssign(v.mul(dt));
        life.subAssign(dt.div(span));
        If(p.y.lessThan(ground(p.x, p.z)), () => { life.assign(0); });
      });
      P.assign(vec4(p, life)); V.assign(vec4(v, span));
    })().compute(NE).setName('embers');
    {
      const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide });
      const P = ePos.element(instanceIndex), V = eVel.element(instanceIndex);
      m.vertexNode = Fn(() => {
        const c = P.xyz, v = V.xyz;
        const toEye = cameraPosition.sub(c), dist = length(toEye);
        const wdt = max(float(0.25), dist.mul(0.0012));
        const streak = v.mul(0.06);
        const along = normalize(streak.add(vec3(0, 1e-4, 0)));
        const side = normalize(cross(along, toEye));
        const wp = c.add(along.mul(positionGeometry.y.mul(length(streak).add(wdt)))).add(side.mul(positionGeometry.x.mul(wdt)));
        return cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(select(P.w.greaterThan(0), wp, vec3(0, -9999, 0)), 1));
      })();
      const vHeat = varying(P.w, 'vEmberHeat');
      m.colorNode = Fn(() => {
        const g = uv().sub(0.5).mul(2);
        const soft = float(1).sub(g.x.mul(g.x)).mul(float(1).sub(g.y.mul(g.y))).max(0);
        const heat = vHeat;
        return vec4(mix(vec3(1.0, 0.18, 0.02), vec3(1.0, 0.75, 0.3), heat).mul(heat.mul(heat).mul(3.5).add(0.3)).mul(soft), 1);
      })();
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m);
      mesh.count = NE; mesh.frustumCulled = false; mesh.renderOrder = 11;
      scene.add(mesh); this.emberMesh = mesh;
    }

    // ---------------- the water drop
    const NW = Math.round(3000 * q);
    const wPos = instancedArray(NW, 'vec4'), wVel = instancedArray(NW, 'vec4');
    this.cSprayInit = Fn(() => { wPos.element(instanceIndex).assign(vec4(0, -999, 0, 0)); wVel.element(instanceIndex).assign(vec4(0, 0, 0, 1)); })().compute(NW);
    this.cSpray = Fn(() => {
      const P = wPos.element(instanceIndex), V = wVel.element(instanceIndex);
      const p = P.xyz.toVar(), life = P.w.toVar(), v = V.xyz.toVar(), seed = V.w.toVar();
      If(life.lessThanEqual(0), () => {
        p.y.assign(-999);
        If(u.spray.w.greaterThan(0).and(rndF(81).lessThan(u.spray.w)), () => {
          p.assign(u.spray.xyz.add(vec3(rndF(82).sub(0.5).mul(4), rndF(83).mul(-2), rndF(84).sub(0.5).mul(4))).sub(u.sprayVel.mul(rndF(85).mul(u.dt))));
          v.assign(u.sprayVel.mul(0.7).add(vec3(rndF(86).sub(0.5).mul(9), rndF(87).mul(-6).sub(2), rndF(88).sub(0.5).mul(9))));
          life.assign(1); seed.assign(rndF(89));
        });
      }).Else(() => {
        const dt = u.dt;
        v.addAssign(vec3(0, -9.8, 0).mul(dt));
        v.assign(mix(v, vec3(u.wind.x, -9, u.wind.z), float(1).sub(exp(dt.mul(-0.7)))));
        p.addAssign(v.mul(dt));
        const g = ground(p.x, p.z);
        If(p.y.lessThan(g.add(2)), () => { p.y.assign(g.add(2)); v.assign(vec3(v.x.mul(0.5), 0.5, v.z.mul(0.5))); });
        life.subAssign(dt.div(seed.mul(2.5).add(3.5)));
      });
      P.assign(vec4(p, life)); V.assign(vec4(v, seed));
    })().compute(NW).setName('spray');
    {
      const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
      const P = wPos.element(instanceIndex), V = wVel.element(instanceIndex);
      const size = mix(float(30), float(3), P.w).mul(V.w.add(0.6));
      m.vertexNode = Fn(() => {
        const vc = cameraViewMatrix.mul(vec4(P.xyz, 1)).toVar();
        vc.xy.addAssign(positionGeometry.xy.mul(size));
        return cameraProjectionMatrix.mul(select(P.w.greaterThan(0), vc, vec4(0, 0, 10, 1)));
      })();
      const vWSeed = varying(V.w, 'vSpraySeed'), vWA = varying(P.w.mul(0.45).mul(smoothstep(0, 0.15, P.w)), 'vSprayA');
      m.colorNode = Fn(() => {
        const r = length(uv().sub(0.5).mul(2));
        const nz = texture(noiseTex, uv().mul(0.5).add(vWSeed.mul(9))).r;
        const a = smoothstep(1.0, 0.2, r.add(nz.sub(0.5).mul(0.8))).mul(vWA);
        return vec4(mix(U.sky, vec3(0.92, 0.95, 1.0), 0.6).mul(U.sunColor.mul(0.5).add(0.6)), a);
      })();
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m);
      mesh.count = NW; mesh.frustumCulled = false; mesh.renderOrder = 12;
      scene.add(mesh); this.sprayMesh = mesh;
    }
    this.reset();
  }

  reset() {
    const r = this.renderer;
    r.compute(this.cSmokeInit); r.compute(this.cFlameInit); r.compute(this.cEmberInit); r.compute(this.cSprayInit);
  }

  // hot blocks from the statistics, weighted by how much is burning in each
  setSources(stats, BN) {
    const hot = [];
    let total = 0;
    for (let k = 0; k < BN * BN; k++) { const b = stats[k * 4]; if (b > 0) { hot.push(k); total += b; } }
    let n = 0;
    if (hot.length) {
      // systematic sampling by weight, so big fires get more of the 64 slots
      const stepW = total / MAX_SRC; let acc = Math.random() * stepW, run = 0, h = 0;
      for (let s = 0; s < MAX_SRC && h < hot.length; s++) {
        while (h < hot.length && run + stats[hot[h] * 4] < acc) { run += stats[hot[h] * 4]; h++; }
        if (h >= hot.length) break;
        const k = hot[h];
        this.src[n++].set((k % BN) * BLK, Math.floor(k / BN) * BLK, 0, 0);
        acc += stepW;
      }
    }
    this.u.srcN.value = n;
    this.burning = total;
  }

  step(dtReal, dtGame, time, windVec) {
    const u = this.u;
    u.dt.value = dtReal; u.gdt.value = dtGame; u.time.value = time; u.frame.value = (u.frame.value + 1) % 100000;
    u.wind.value.copy(windVec);
    // more fire, more smoke; the particle budget does the rest
    u.smokeRate.value = Math.min(0.5, 0.01 + (this.burning || 0) / 9000) * Math.min(3, dtGame * 60);
    const r = this.renderer;
    r.compute(this.cSmoke); r.compute(this.cFlame); r.compute(this.cEmber); r.compute(this.cSpray);
  }
}
