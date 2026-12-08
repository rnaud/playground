// Ember: sparks. GPU particles born where the gas is burning, carried by the same velocity field as the
// flame, cooling as they go, drawn as streaks along their motion.
import * as THREE from 'three/webgpu';
import {
  Fn, If, float, uint, vec3, vec4, instanceIndex, instancedArray, texture3D, uniform, hash, select, mix, max, min, exp, smoothstep, sin, cos, sqrt,
  dot, cross, normalize, length, step, positionGeometry, cameraPosition, cameraProjectionMatrix, cameraViewMatrix,
} from 'three/tsl';
import { SIZE, BOX_MIN, vnoise } from './fluid.js';
import { blackbodyChroma } from './volume.js';

export class Embers {
  constructor(renderer, scene, fluid, count = 2600) {
    this.renderer = renderer; this.count = count;
    const pos = instancedArray(count, 'vec4'), vel = instancedArray(count, 'vec4');     // xyz + life | xyz + lifetime
    const u = this.u = {
      dt: uniform(1 / 60), time: uniform(0), rate: uniform(0.3), wind: uniform(new THREE.Vector3()),
      burst: uniform(new THREE.Vector4(0, 0.2, 0, 0)),          // xyz, strength
    };
    const bmin = vec3(BOX_MIN.x, BOX_MIN.y, BOX_MIN.z), bsize = vec3(SIZE.x, SIZE.y, SIZE.z);
    const scal = fluid.scalNode, velTex = fluid.tex.VelA;

    this.cInit = Fn(() => { pos.element(instanceIndex).assign(vec4(0, -5, 0, 0)); vel.element(instanceIndex).assign(vec4(0, 0, 0, 1)); })().compute(count);
    this.cStep = Fn(() => {
      const P = pos.element(instanceIndex), V = vel.element(instanceIndex);
      const p = P.xyz.toVar(), life = P.w.toVar(), v = V.xyz.toVar(), span = V.w.toVar();
      const fr = uint(u.time.mul(60).mod(4096));
      const rn = (k) => hash(instanceIndex.add(fr.mul(uint(7919))).add(uint(k * 104729)));
      const dt = u.dt;
      If(life.lessThanEqual(0), () => {
        // try a place near the fire; it takes if the air there is alight
        const a = rn(0).mul(6.2832), rr = sqrt(rn(17)).mul(0.34);
        const burst = step(rn(92), u.burst.w);
        const c = mix(vec3(cos(a).mul(rr), rn(31).mul(0.5).add(0.04), sin(a).mul(rr)),
          u.burst.xyz.add(vec3(rn(44).sub(0.5), rn(55).mul(0.5), rn(66).sub(0.5)).mul(0.22)), burst).toVar();
        const s = scal.sample(c.sub(bmin).div(bsize)).level(0);
        const ok = s.x.greaterThan(0.45).and(rn(23).lessThan(u.rate.mul(dt).mul(s.x))).or(burst.greaterThan(0.5).and(rn(29).lessThan(dt.mul(14))));
        If(ok, () => {
          p.assign(c);
          const fv = texture3D(velTex, c.sub(bmin).div(bsize)).level(0).xyz;
          v.assign(fv.add(vec3(rn(110).sub(0.5), rn(120).mul(1.4).add(burst.mul(1.6)), rn(130).sub(0.5)).mul(mix(1.1, 3.2, burst))));
          span.assign(mix(0.5, 3.6, rn(140).pow(2.2)));
          life.assign(1);
        });
      }).Else(() => {
        const w = p.sub(bmin).div(bsize).toVar();
        const inside = step(0.01, w.x).mul(step(w.x, 0.99)).mul(step(w.y, 0.99)).mul(step(0.01, w.z)).mul(step(w.z, 0.99));
        const air = mix(u.wind.mul(smoothstep(0, 2, p.y).mul(0.7).add(0.3)).add(vec3(0, 0.25, 0)), texture3D(velTex, w).level(0).xyz, inside).toVar();
        // flutter: a spark is a flake of ash, not a ball
        const fl = vec3(vnoise(p.mul(5).add(float(instanceIndex).mul(0.37))).sub(0.5), vnoise(p.mul(5).add(17.1)).sub(0.5), vnoise(p.mul(5).add(float(instanceIndex).mul(0.11)).add(41)).sub(0.5));
        v.addAssign(air.sub(v).mul(float(1).sub(exp(dt.mul(-5.5)))).add(fl.mul(dt).mul(9)));
        v.y.subAssign(dt.mul(0.9));
        p.addAssign(v.mul(dt));
        If(p.y.lessThan(0.012), () => { p.y.assign(0.012); v.assign(v.mul(vec3(0.3, 0, 0.3))); });
        life.subAssign(dt.div(span));
      });
      P.assign(vec4(p, life)); V.assign(vec4(v, span));
    })().compute(count);

    // a quad stretched along the motion, facing the eye
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide });
    const P = pos.element(instanceIndex), V = vel.element(instanceIndex);
    const heat = smoothstep(0, 0.25, P.w).mul(P.w.mul(0.7).add(0.3));
    m.vertexNode = Fn(() => {
      const c = P.xyz, v = V.xyz;
      const toEye = cameraPosition.sub(c), dist = length(toEye);
      const wdt = max(float(0.0025), dist.mul(0.0009));
      const streak = v.mul(1 / 38);
      const sl = length(streak);
      const along = select(sl.greaterThan(1e-5), streak.div(max(sl, 1e-5)), vec3(0, 1, 0));
      const side = normalize(cross(along, toEye));
      const wp = c.add(along.mul(positionGeometry.y.mul(sl.add(wdt)))).add(side.mul(positionGeometry.x.mul(wdt)));
      return cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(select(P.w.greaterThan(0), wp, vec3(0, -50, 0)), 1));
    })();
    m.colorNode = Fn(() => {
      const g = positionGeometry.x.mul(2);
      const soft = float(1).sub(g.mul(g)).mul(float(1).sub(positionGeometry.y.mul(2).pow(2)));
      return vec4(blackbodyChroma(heat.mul(0.75).add(0.12)).mul(heat.mul(heat)).mul(soft).mul(14), 1);
    })();
    const mesh = this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), m, count);
    mesh.frustumCulled = false; mesh.renderOrder = 5;
    scene.add(mesh);
    renderer.compute(this.cInit);
    this.burstT = 0;
  }
  burst(pos, strength = 1) { this.u.burst.value.set(pos.x, pos.y, pos.z, 0); this.burstT = 0.22 * strength; this.burstS = strength; }
  step(dt, time, wind, rate) {
    const u = this.u;
    u.dt.value = dt; u.time.value = time; u.wind.value.copy(wind); u.rate.value = rate;
    this.burstT = Math.max(0, this.burstT - dt);
    u.burst.value.w = this.burstT > 0 ? 0.25 * this.burstS : 0;
    this.renderer.compute(this.cStep);
  }
}
