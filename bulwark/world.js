// Bulwark: everything that is not a body. The ground and the gorge with its black water, the wall, keep
// and bridges, the braziers (sprites and their light), the night sky that turns to dawn, the pile of the
// fallen (a height field the simulation grows), the fire on the ground, and the things the player builds
// and throws: barricades, caltrops, cauldrons, ballistae, catapults, stones, bolts, dust and sparks.

import * as THREE from 'three/webgpu';
import {
  Fn, If, Discard, attribute, instanceIndex, positionGeometry, positionWorld, normalWorld, cameraPosition, uniform, varyingProperty,
  vec2, vec3, vec4, float, int, ivec2, select, mix, clamp, max, min, abs, sin, cos, exp, floor, fract, dot, normalize, length, smoothstep, pow, hash, uint, reflect, step,
} from 'three/tsl';
import { HALF, H, G, CELL, WATER_Y, RW, WALLZ, WALL_T, GATE_W, terrainY } from './levels.js';
import { env, sampleLit, sampleFlux, fogged, ambient } from './env.js';
import { Geo, hex } from './geo.js';
const fall = (hi, lo, x) => smoothstep(lo, hi, x).oneMinus();
const sel = (c, a, b) => select(c, typeof a === 'number' ? float(a) : a, typeof b === 'number' ? float(b) : b);
const h21 = (p) => fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453));
const vnoise = (p) => { const i = floor(p), f = fract(p), u = f.mul(f).mul(f.mul(-2).add(3)); return mix(mix(h21(i), h21(i.add(vec2(1, 0))), u.x), mix(h21(i.add(vec2(0, 1))), h21(i.add(vec2(1, 1))), u.x), u.y); };

const toGeo = (a) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a.position, 3)); g.setAttribute('normal', new THREE.BufferAttribute(a.normal, 3)); g.setAttribute('color', new THREE.BufferAttribute(a.color, 3)); g.setAttribute('data', new THREE.BufferAttribute(a.data, 4)); g.setIndex(new THREE.BufferAttribute(a.index, 1)); return g; };
const quad = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
const additive = () => new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide });

// the shading every made thing shares: masonry courses, plank grain, lit windows, light from the field
function solidMaterial(lampGain) {
  const data = attribute('data', 'vec4'), vc = attribute('color', 'vec3');
  const mat = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide });
  mat.colorNode = Fn(() => {
    const p = positionWorld.toConst(), n = normalWorld.toConst(), kind = data.z, seed = data.w;
    const dist = length(p.sub(cameraPosition)).toConst();
    const alb = vc.toVar(), glow = vec3(0).toVar();
    If(kind.greaterThan(0.5).and(kind.lessThan(1.5)).or(kind.greaterThan(3.5)), () => {
      // ashlar courses
      const q = vec2(data.x.div(1.4), data.y.div(0.62)).toVar(); q.x.addAssign(floor(q.y).mul(0.5));
      const c = floor(q), f = fract(q);
      const tone = h21(c.add(seed)).toConst();
      const joint = smoothstep(0.0, 0.07, min(min(f.x, f.x.oneMinus()), min(f.y.mul(2.2), f.y.oneMinus().mul(2.2)))).oneMinus().mul(fall(120, 40, dist));
      alb.mulAssign(tone.mul(0.35).add(0.78).mul(joint.mul(0.5).oneMinus()));
    });
    If(kind.greaterThan(3.5), () => {
      const q = vec2(data.x.div(3.4), data.y.sub(1.4).div(4.2)), c = floor(q), f = fract(q);
      const rnd = fract(sin(c.x.mul(12.9898).add(c.y.mul(78.233)).add(seed.mul(3.71))).mul(43758.5453));
      const inside = abs(f.x.sub(0.5)).lessThan(0.12).and(f.y.greaterThan(0.25)).and(f.y.lessThan(0.7)).and(data.y.greaterThan(1.5));
      If(inside, () => { alb.assign(alb.mul(0.15)); glow.assign(sel(rnd.greaterThan(0.45), mix(vec3(1.0, 0.45, 0.12), vec3(1.0, 0.7, 0.35), fract(rnd.mul(7.3))).mul(0.9), vec3(0))); });
    });
    If(kind.greaterThan(1.5).and(kind.lessThan(2.5)), () => {
      const g = sin(data.x.mul(40).add(sin(data.y.mul(3)).mul(2))).mul(0.5).add(0.5);
      alb.mulAssign(g.mul(0.25).add(0.85));
    });
    const X = sampleFlux(p.xz);
    const L = sampleLit(p.xz).rgb.mul(env.lightK).div(max(p.y, 0).div(9).pow(2).add(1));
    const wrap = clamp(float(0.62).sub(n.y.mul(0.25)).add(dot(n.xz, X.xy).mul(0.45)), 0.12, 1.2);
    const inMap = fall(HALF + 40, HALF - 4, max(abs(p.x), abs(p.z)));
    const col = alb.mul(L.mul(wrap).mul(inMap).add(ambient(n, p)).add(vec3(0.03, 0.018, 0.01).mul(inMap.oneMinus()))).add(glow.mul(lampGain));
    return fogged(col, dist);
  })();
  return mat;
}

export function createWorld(sim, scene) {
  const U = { camRight: uniform(new THREE.Vector3(1, 0, 0)), camUp: uniform(new THREE.Vector3(0, 1, 0)), px: uniform(0.001), portY: uniform(0) };
  const out = { u: U, level: new THREE.Group() };
  scene.add(out.level);
  const solid = solidMaterial(sim.u.lampGain);

  // ---------------------------------------------------------------------------------------- ground
  {
    const X0 = -HALF - 120, X1 = HALF + 120, Z0 = -HALF - 120, Z1 = HALF + 70, STEP = 2;
    const nx = Math.round((X1 - X0) / STEP), nz = Math.round((Z1 - Z0) / STEP);
    const pos = new Float32Array((nx + 1) * (nz + 1) * 3), idx = new Uint32Array(nx * nz * 6);
    for (let j = 0, k = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const x = X0 + i * STEP, z = Z0 + j * STEP; pos[k++] = x; pos[k++] = terrainY(x, z); pos[k++] = z; }
    for (let j = 0, k = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1; idx[k++] = a; idx[k++] = c; idx[k++] = b; idx[k++] = b; idx[k++] = c; idx[k++] = d; }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setIndex(new THREE.BufferAttribute(idx, 1)); geo.computeVertexNormals();
    const mat = new THREE.MeshBasicNodeMaterial({ fog: false });
    mat.colorNode = Fn(() => {
      const p = positionWorld.toConst(), n = normalWorld.toConst();
      const dist = length(p.sub(cameraPosition)).toConst();
      const tone = vnoise(p.xz.div(1.7)).mul(0.6).add(vnoise(p.xz.div(0.45)).mul(0.4)).toConst();
      const big = sin(p.x.mul(0.05)).mul(sin(p.z.mul(0.07))).mul(0.5).add(0.5).add(vnoise(p.xz.div(9)).mul(0.4));
      const north = p.z.lessThan(0);
      const mud = vec3(0.15, 0.12, 0.09), grass = vec3(0.13, 0.15, 0.085), earth = vec3(0.21, 0.17, 0.12);
      const alb = mix(mix(earth, grass, smoothstep(0.4, 0.9, big)), mud, sel(north, 0.6, 0.2)).mul(tone.mul(0.3).add(0.85)).toVar();
      // the trodden road to the gate
      alb.assign(mix(alb, vec3(0.26, 0.24, 0.22).mul(tone.mul(0.4).add(0.75)), fall(0.9, 0.6, n.y)));
      // the yard behind the wall is paved
      If(p.z.greaterThan(WALLZ + WALL_T), () => {
        const q = p.xz.div(1.6).toVar(); q.x.addAssign(floor(q.y).mul(0.5));
        const f = fract(q);
        const joint = smoothstep(0.0, 0.06, min(min(f.x, f.x.oneMinus()), min(f.y, f.y.oneMinus()))).oneMinus().mul(fall(90, 25, dist));
        alb.assign(mix(vec3(0.24, 0.22, 0.2), vec3(0.34, 0.31, 0.27), h21(floor(q))).mul(joint.mul(0.5).oneMinus()));
      });
      const L = sampleLit(p.xz).rgb.mul(env.lightK);
      const X = sampleFlux(p.xz);
      const inMap = fall(HALF + 30, HALF - 4, max(abs(p.x), abs(p.z))).mul(smoothstep(-4, -1, p.y).mul(0.85).add(0.15));
      const wrap = clamp(n.y.mul(0.8).add(dot(n.xz, X.xy).mul(0.5)), 0.1, 1.1);
      const col = alb.mul(L.mul(inMap).mul(wrap).add(ambient(n, p)).add(vec3(0.02, 0.012, 0.007).mul(inMap.oneMinus())));
      return fogged(col, dist);
    })();
    const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.name = 'ground'; scene.add(mesh);
  }

  // ---------------------------------------------------------------------------------------- the water in the gorge
  {
    const geo = new THREE.PlaneGeometry(HALF * 2 + 240, RW * 2 + 4, 1, 1); geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicNodeMaterial({ fog: false });
    mat.colorNode = Fn(() => {
      const p = positionWorld.toConst(), t = env.time;
      const dist = length(p.sub(cameraPosition)).toConst();
      const view = normalize(cameraPosition.sub(p)).toConst();
      const w = vec2(sin(p.x.mul(0.9).add(p.z.mul(2.1)).sub(t.mul(2.4))).add(sin(p.x.mul(2.7).sub(p.z.mul(1.2)).sub(t.mul(3.1))).mul(0.5)), sin(p.z.mul(1.7).sub(p.x.mul(0.6)).add(t.mul(1.6))).add(sin(p.z.mul(4.1).add(p.x.mul(2.3)).add(t.mul(2.6))).mul(0.5))).toConst();
      const n = normalize(vec3(w.x.mul(0.05), 1, w.y.mul(0.05)));
      const fres = pow(dot(n, view).clamp(0, 1).oneMinus(), 4).mul(0.9).add(0.05);
      const r = reflect(view.negate(), n);
      const sky = mix(env.fogCol.mul(1.3), env.ambSky.mul(2.2), r.y.clamp(0, 1));
      const away = normalize(view.xz.negate().add(vec2(1e-4, 0)));
      const smear = vec3(0).toVar();
      for (const [k, wt] of [[4, 0.5], [9, 0.3], [16, 0.18]]) smear.addAssign(sampleLit(p.xz.add(away.mul(k)).add(w.mul(k * 0.12))).rgb.mul(wt));
      const foam = smoothstep(1.0, 1.5, w.x.add(w.y)).mul(0.008);
      const col = vec3(0.003, 0.006, 0.01).add(sky.mul(fres)).add(smear.mul(0.35).mul(fres.mul(1.6).add(0.1))).add(foam);
      return fogged(col, dist);
    })();
    const mesh = new THREE.Mesh(geo, mat); mesh.position.y = WATER_Y; mesh.frustumCulled = false; mesh.name = 'water'; scene.add(mesh);
  }

  // ---------------------------------------------------------------------------------------- sky, turning to dawn
  {
    const geo = new THREE.SphereGeometry(1500, 32, 16);
    const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
    const h3 = (c) => fract(sin(dot(c, vec3(127.1, 311.7, 74.7))).mul(43758.5453));
    const SUN = new THREE.Vector3(0.45, 0.0, -0.9).normalize(), MOON = new THREE.Vector3(-0.5, 0.42, -0.75).normalize();
    mat.colorNode = Fn(() => {
      const d = normalize(positionWorld.sub(cameraPosition)).toConst(), dw = env.dawn;
      const up = d.y.clamp(0, 1);
      const zen = mix(vec3(0.003, 0.005, 0.014), vec3(0.06, 0.1, 0.22), dw.pow(1.5));
      const hor = mix(vec3(0.02, 0.018, 0.026), vec3(0.5, 0.26, 0.16), dw.pow(1.3));
      const col = mix(hor, zen, pow(up, 0.45)).toVar();
      const toward = dot(normalize(d.xz.add(vec2(1e-4, 0))), normalize(vec2(SUN.x, SUN.z))).mul(0.5).add(0.5);
      col.addAssign(vec3(1.0, 0.45, 0.15).mul(exp(up.mul(-6))).mul(pow(toward, 4)).mul(dw.pow(2)).mul(1.4));
      col.addAssign(vec3(1.0, 0.8, 0.5).mul(pow(dot(d, vec3(SUN.x, SUN.y, SUN.z)).clamp(0, 1), 60)).mul(smoothstep(0.85, 1, dw)).mul(2.5));
      col.addAssign(vec3(0.1, 0.04, 0.015).mul(exp(up.mul(-9))).mul(pow(toward.oneMinus(), 2)));
      const stv = vec3(0).toVar();
      for (const [n, k] of [[90, 1.0], [190, 0.5]]) {
        const q = d.mul(n), c = floor(q), o = vec3(h3(c), h3(c.add(17.3)), h3(c.add(41.9)));
        const rr = length(q.sub(c).sub(o.mul(0.6).add(0.2)));
        const b = pow(h3(c.add(7.7)), 11).mul(k).mul(sin(env.time.mul(h3(c.add(3)).mul(3).add(1)).add(h3(c).mul(6.28))).mul(0.3).add(0.8));
        stv.addAssign(mix(vec3(1.0, 0.85, 0.7), vec3(0.7, 0.82, 1.0), h3(c.add(3.1))).mul(b).mul(fall(0.12, 0.0, rr)).mul(5));
      }
      col.addAssign(stv.mul(smoothstep(0.02, 0.25, d.y)).mul(dw.oneMinus().pow(2)));
      const m = dot(d, vec3(MOON.x, MOON.y, MOON.z));
      col.addAssign(vec3(0.95, 0.9, 0.78).mul(smoothstep(0.99935, 0.9995, m).mul(h3(floor(d.mul(150))).mul(0.25).add(0.75)).add(pow(m.clamp(0, 1), 200).mul(0.08)).add(pow(m.clamp(0, 1), 18).mul(0.02))).mul(dw.oneMinus()));
      return mix(env.fogCol, col, smoothstep(-0.03, 0.05, d.y));
    })();
    const mesh = new THREE.Mesh(geo, mat); mesh.renderOrder = -20; mesh.frustumCulled = false; mesh.name = 'sky'; scene.add(mesh);
  }

  // ---------------------------------------------------------------------------------------- the level's own stone
  let levelMeshes = [];
  const lampMat = (() => {
    const ia = attribute('ia', 'vec4'), ib = attribute('ib', 'vec4');
    const mat = additive();
    const vUV = varyingProperty('vec2', 'vLampUV'), vC = varyingProperty('vec3', 'vLampC');
    mat.positionNode = Fn(() => {
      const c = ia.xyz.toVar();
      const dist = length(c.sub(cameraPosition)).toConst();
      const size = max(ia.w.mul(0.5), dist.mul(U.px).mul(2.2)).toConst();
      const keep = ia.w.mul(0.5).div(size);
      const fl = sin(env.time.mul(11).add(c.x.mul(3.1)).add(c.z.mul(1.7))).mul(sin(env.time.mul(5.3).add(c.x))).mul(ib.w).add(1);
      vC.assign(ib.xyz.mul(fl).mul(keep.mul(keep).max(0.15)).mul(exp(dist.mul(env.fogK).mul(0.5).negate())).mul(sim.u.lampGain));
      vUV.assign(positionGeometry.xy);
      const g = positionGeometry;
      return c.add(U.camRight.mul(g.x.mul(size))).add(U.camUp.mul(g.y.mul(size)));
    })();
    mat.colorNode = Fn(() => { const r2 = dot(vUV, vUV); return vC.mul(exp(r2.mul(-9)).mul(1.4).add(exp(r2.mul(-2.6)).mul(0.2))).mul(fall(1, 0.7, r2)); })();
    return mat;
  })();
  const glowMat = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide });
  glowMat.colorNode = Fn(() => fogged(attribute('color', 'vec3').mul(sin(env.time.mul(9).add(positionWorld.x.mul(2))).mul(0.12).add(1)).mul(sim.u.lampGain), length(positionWorld.sub(cameraPosition))))();
  out.setLevel = (plan) => {
    for (const m of levelMeshes) { out.level.remove(m); m.geometry.dispose(); }
    levelMeshes = [];
    const add = (m) => { m.frustumCulled = false; out.level.add(m); levelMeshes.push(m); return m; };
    add(new THREE.Mesh(toGeo(plan.geo), solid));
    add(new THREE.Mesh(toGeo(plan.glow), glowMat));
    const L = plan.lamps, a = new Float32Array(L.length * 4), b = new Float32Array(L.length * 4);
    L.forEach((l, k) => { a.set([l[0], l[1], l[2], l[6]], k * 4); const m = Math.max(l[3], l[4], l[5], 1e-3), s = 1 / m; b.set([l[3] * s, l[4] * s, l[5] * s, l[8]], k * 4); });
    const g = quad(); g.instanceCount = L.length;
    g.setAttribute('ia', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('ib', new THREE.InstancedBufferAttribute(b, 4));
    add(new THREE.Mesh(g, lampMat)).renderOrder = 6;
    // the portcullis: an iron grid in the gate passage
    const pg = new Geo(), iron = hex(0x26262b, 0.8), gx = plan.gate;
    for (let x = -GATE_W / 2 + 0.4; x <= GATE_W / 2 - 0.3; x += 0.55) pg.beam([gx + x, -0.3, WALLZ + 1.2], [gx + x, 6.8, WALLZ + 1.2], 0.07, iron);
    for (let y = 0.6; y < 6.8; y += 0.9) pg.beam([gx - GATE_W / 2, y, WALLZ + 1.2], [gx + GATE_W / 2, y, WALLZ + 1.2], 0.06, iron);
    for (let x = -GATE_W / 2 + 0.4; x <= GATE_W / 2 - 0.3; x += 0.55) pg.beam([gx + x, -0.3, WALLZ + 1.2], [gx + x, -0.75, WALLZ + 1.2], 0.04, iron);
    out.portcullis = add(new THREE.Mesh(toGeo(pg.arrays()), solid));
  };

  // ---------------------------------------------------------------------------------------- the pile of the fallen
  {
    const N = H, pos = new Float32Array(N * N * 3), idx = new Uint32Array((N - 1) * (N - 1) * 6);
    for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++) { pos[k++] = i - HALF + 0.5; pos[k++] = 0; pos[k++] = j - HALF + 0.5; }
    for (let j = 0, k = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) { const a = j * N + i, b = a + 1, c = a + N, d = c + 1; idx[k++] = a; idx[k++] = c; idx[k++] = b; idx[k++] = b; idx[k++] = c; idx[k++] = d; }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setIndex(new THREE.BufferAttribute(idx, 1));
    const mat = new THREE.MeshBasicNodeMaterial({ fog: false });
    const vH = varyingProperty('vec4', 'vPile');
    const at = (c) => sim.pileA.element(clamp(c, ivec2(0), ivec2(H - 1)).y.mul(H).add(clamp(c, ivec2(0), ivec2(H - 1)).x));
    mat.positionNode = Fn(() => {
      const p = positionGeometry;
      const c = ivec2(int(floor(p.x.add(HALF))), int(floor(p.z.add(HALF))));
      const h = at(c).toConst();
      const n = normalize(vec3(at(c.add(ivec2(-1, 0))).sub(at(c.add(ivec2(1, 0)))), 2, at(c.add(ivec2(0, -1))).sub(at(c.add(ivec2(0, 1))))));
      const mx = max(max(at(c.add(ivec2(-1, 0))), at(c.add(ivec2(1, 0)))), max(at(c.add(ivec2(0, -1))), at(c.add(ivec2(0, 1)))));
      vH.assign(vec4(n, h.add(mx.mul(0.25))));
      return vec3(p.x, sel(mx.add(h).greaterThan(0.01), h.sub(0.05), -3), p.z);
    })();
    mat.colorNode = Fn(() => {
      const p = positionWorld.toConst(), n = normalize(vH.xyz), hh = vH.w;
      Discard(hh.lessThan(0.04));
      const dist = length(p.sub(cameraPosition)).toConst();
      // a tangle of cloth and iron: cells of colour at body scale
      const q = p.xz.mul(2.6).add(vec2(sin(p.z.mul(3.1)), sin(p.x.mul(2.7))).mul(0.35));
      const c = floor(q), r = h21(c);
      const cloth = mix(vec3(0.08, 0.06, 0.045), vec3(0.13, 0.09, 0.06), r).mul(sel(r.greaterThan(0.85), 1.6, 1));
      const iron = sel(fract(r.mul(17.3)).greaterThan(0.9), vec3(0.18, 0.18, 0.2), cloth);
      const dark = vec3(0.12, 0.025, 0.02);
      const alb = mix(iron, dark, smoothstep(0.6, 1, fract(r.mul(31.7))).mul(0.6));
      const L = sampleLit(p.xz).rgb.mul(env.lightK), X = sampleFlux(p.xz);
      const wrap = clamp(n.y.mul(0.7).add(dot(n.xz, X.xy).mul(0.6)), 0.1, 1.2);
      const fireOn = sampleLit(p.xz).a;
      const ember = vec3(1.0, 0.3, 0.05).mul(smoothstep(0.3, 1.2, fireOn)).mul(smoothstep(0.5, 0.9, h21(c.add(floor(env.time.mul(3))))).mul(0.6));
      const col = alb.mul(L.mul(wrap).add(ambient(n, p))).add(ember).mul(smoothstep(0.04, 0.2, hh).mul(0.4).add(0.6));
      return fogged(col, dist);
    })();
    const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.name = 'pile'; scene.add(mesh);
  }

  // ---------------------------------------------------------------------------------------- fire on the ground
  {
    const g = quad(); g.instanceCount = G * G * 2;
    const mat = additive();
    const vUV = varyingProperty('vec2', 'vGfUV'), vK = varyingProperty('vec2', 'vGfK');
    mat.positionNode = Fn(() => {
      const cell = instanceIndex.div(2), sub = float(instanceIndex.mod(2));
      const ci = int(cell), c = ivec2(ci.mod(G), ci.div(G));
      const F = sim.dens.element(cell).w.toConst();
      const o = vec3(0, -500, 0).toVar(); vUV.assign(positionGeometry.xy); vK.assign(vec2(0));
      If(F.greaterThan(0.2), () => {
        const h = hash(instanceIndex.add(uint(77))), h2 = hash(instanceIndex.add(uint(991)));
        const x = float(c.x).mul(CELL).sub(HALF).add(h.mul(CELL)), z = float(c.y).mul(CELL).sub(HALF).add(h2.mul(CELL));
        const k = hidxF(x, z);
        const y = sim.pileA.element(k);
        const s = min(F, 2).mul(0.9).add(0.4).mul(sub.mul(0.5).add(0.75));
        const lick = sin(env.time.mul(h.mul(5).add(7)).add(h2.mul(30))).mul(0.2).add(1);
        vK.assign(vec2(min(F, 2.2), h));
        const pp = vec3(x, y.add(sel(sim.blk.element(k).z.greaterThan(0.5), 0, -50)), z);
        o.assign(pp.add(U.camRight.mul(positionGeometry.x.mul(s))).add(vec3(0, positionGeometry.y.add(1).mul(s).mul(1.3).mul(lick), 0)));
      });
      return o;
    })();
    function hidxF(x, z) { return clamp(int(floor(z.add(HALF))), 0, H - 1).mul(H).add(clamp(int(floor(x.add(HALF))), 0, H - 1)); }
    mat.colorNode = Fn(() => {
      const x = vUV.x, y = vUV.y.mul(0.5).add(0.5), t = env.time, h = vK.y;
      const n1 = sin(y.mul(8).sub(t.mul(9)).add(x.mul(4)).add(h.mul(30))).mul(0.5).add(0.5);
      const w = mix(0.9, 0.08, y.pow(0.7)).mul(n1.mul(0.4).add(0.7));
      const shape = smoothstep(0, 0.3, w.sub(abs(x))).mul(fall(1.0, 0.5, y));
      const core = smoothstep(0.25, 0.7, w.sub(abs(x)).mul(1.4)).mul(fall(0.6, 0.05, y));
      return mix(vec3(1.0, 0.2, 0.03), vec3(1.0, 0.78, 0.38), core).mul(shape).mul(vK.x.mul(0.9));
    })();
    const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = 7; mesh.name = 'groundFire'; scene.add(mesh);
  }

  // ---------------------------------------------------------------------------------------- particles (CPU)
  // one pool, two draws: additive sparks, embers and arrow glints; alpha-blended dust and splinters
  const PMAX = 4096;
  const pool = { n: 0, p: new Float32Array(PMAX * 3), v: new Float32Array(PMAX * 3), life: new Float32Array(PMAX), max: new Float32Array(PMAX), kind: new Uint8Array(PMAX), size: new Float32Array(PMAX) };
  const mkDraw = (add) => {
    const g = quad(); g.instanceCount = 0;
    const ia = new THREE.InstancedBufferAttribute(new Float32Array(PMAX * 4), 4), ib = new THREE.InstancedBufferAttribute(new Float32Array(PMAX * 4), 4), ic = new THREE.InstancedBufferAttribute(new Float32Array(PMAX * 4), 4);
    ia.setUsage(THREE.DynamicDrawUsage); ib.setUsage(THREE.DynamicDrawUsage); ic.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('pa', ia); g.setAttribute('pb', ib); g.setAttribute('pc', ic);
    const mat = add ? additive() : new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });
    const A = attribute('pa', 'vec4'), Bv = attribute('pb', 'vec4'), C = attribute('pc', 'vec4');
    const vUV = varyingProperty('vec2', add ? 'vPa' : 'vPb'), vC = varyingProperty('vec4', add ? 'vPca' : 'vPcb');
    mat.positionNode = Fn(() => {
      // pa: position, size; pb: direction of travel (streaks), stretch; pc: colour, alpha
      const c = A.xyz, s = A.w, d = Bv.xyz, st = Bv.w;
      const g2 = positionGeometry;
      vUV.assign(g2.xy); vC.assign(C);
      const side = normalize(U.camRight.add(vec3(0, 0, 0)));
      const along = sel(st.greaterThan(0.01), normalize(d.add(vec3(1e-5, 0, 0))), U.camUp);
      const across = sel(st.greaterThan(0.01), normalize(vec3(along.z.negate(), 0, along.x).add(U.camUp.mul(0.3))), side);
      return c.add(across.mul(g2.x.mul(s))).add(along.mul(g2.y.mul(s).mul(st.mul(18).add(1))));
    })();
    mat.colorNode = Fn(() => { const r2 = dot(vUV, vUV); return vC.rgb.mul(add ? exp(r2.mul(-3.5)).mul(vC.a) : 1); })();
    if (!add) mat.opacityNode = Fn(() => { const r2 = dot(vUV, vUV); return exp(r2.mul(-3)).mul(vC.a).mul(fall(1, 0.6, r2)); })();
    const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = add ? 10 : 9; scene.add(mesh);
    return { g, ia, ib, ic };
  };
  const drawAdd = mkDraw(true), drawAlpha = mkDraw(false);
  // kinds: 0 spark, 1 ember, 2 arrow, 3 dust, 4 splinter, 5 smoke
  const PK = [
    { add: true, col: [1.0, 0.6, 0.2], drag: 1.5, g: 9, streak: 0.05 },
    { add: true, col: [1.0, 0.38, 0.08], drag: 0.6, g: -1.5, streak: 0 },
    { add: true, col: [0.5, 0.45, 0.38], drag: 0, g: 9.8, streak: 0.12 },
    { add: false, col: [0.09, 0.075, 0.06], drag: 2.2, g: -0.4, streak: 0 },
    { add: false, col: [0.1, 0.07, 0.04], drag: 0.4, g: 12, streak: 0 },
    { add: false, col: [0.03, 0.028, 0.03], drag: 0.8, g: -1.2, streak: 0 },
  ];
  out.emit = (kind, x, y, z, vx, vy, vz, life, size) => {
    let k = pool.n < PMAX ? pool.n++ : Math.floor(Math.random() * PMAX);
    pool.p[k * 3] = x; pool.p[k * 3 + 1] = y; pool.p[k * 3 + 2] = z; pool.v[k * 3] = vx; pool.v[k * 3 + 1] = vy; pool.v[k * 3 + 2] = vz;
    pool.life[k] = life; pool.max[k] = life; pool.kind[k] = kind; pool.size[k] = size;
  };
  out.clearParticles = () => { pool.n = 0; };
  out.updateParticles = (dt) => {
    let na = 0, nb = 0;
    const A = drawAdd, Bd = drawAlpha;
    for (let k = 0; k < pool.n; k++) {
      pool.life[k] -= dt;
      if (pool.life[k] <= 0) { const l = --pool.n; pool.p.copyWithin(k * 3, l * 3, l * 3 + 3); pool.v.copyWithin(k * 3, l * 3, l * 3 + 3); pool.life[k] = pool.life[l]; pool.max[k] = pool.max[l]; pool.kind[k] = pool.kind[l]; pool.size[k] = pool.size[l]; k--; continue; }
      const K = PK[pool.kind[k]], o = k * 3, dk = Math.exp(-K.drag * dt);
      pool.v[o] *= dk; pool.v[o + 2] *= dk; pool.v[o + 1] = pool.v[o + 1] * dk - K.g * dt;
      pool.p[o] += pool.v[o] * dt; pool.p[o + 1] += pool.v[o + 1] * dt; pool.p[o + 2] += pool.v[o + 2] * dt;
      if (pool.p[o + 1] < -0.1 && pool.kind[k] !== 2 && pool.kind[k] !== 5) { pool.p[o + 1] = -0.1; pool.v[o + 1] *= -0.3; pool.v[o] *= 0.5; pool.v[o + 2] *= 0.5; }
      const t = pool.life[k] / pool.max[k];
      const D = K.add ? A : Bd, i = K.add ? na++ : nb++;
      const grow = pool.kind[k] === 3 || pool.kind[k] === 5 ? 1 + (1 - t) * 2.5 : 1;
      D.ia.array.set([pool.p[o], pool.p[o + 1], pool.p[o + 2], pool.size[k] * grow], i * 4);
      D.ib.array.set([pool.v[o], pool.v[o + 1], pool.v[o + 2], K.streak], i * 4);
      const fade = pool.kind[k] === 3 || pool.kind[k] === 5 ? t * Math.min(1, (1 - t) * 6) * 0.7 : pool.kind[k] === 2 ? 0.8 : t;
      const heat = pool.kind[k] === 0 ? 1 + 2 * t : pool.kind[k] === 1 ? 2.5 * t : 1;
      D.ic.array.set([K.col[0] * heat, K.col[1] * heat, K.col[2] * heat, fade], i * 4);
    }
    for (const [D, n] of [[A, na], [Bd, nb]]) { D.g.instanceCount = n; D.ia.needsUpdate = D.ib.needsUpdate = D.ic.needsUpdate = true; D.ia.clearUpdateRanges(); D.ib.clearUpdateRanges(); D.ic.clearUpdateRanges(); D.ia.addUpdateRange(0, n * 4); D.ib.addUpdateRange(0, n * 4); D.ic.addUpdateRange(0, n * 4); }
  };

  // ---------------------------------------------------------------------------------------- built things
  const WOOD = hex(0x6a4a30, 0.75), DWOOD = hex(0x3e2a1c, 0.75), IRON = hex(0x2c2c32, 0.8), ROPE = hex(0x8a7650, 0.6), STONE = hex(0x6a645c, 0.6);
  const structures = new THREE.Group(); scene.add(structures);
  const glowBits = new THREE.Group(); scene.add(glowBits);
  const mesh = (geo, mat = solid) => { const m = new THREE.Mesh(toGeo(geo.arrays()), mat); m.frustumCulled = false; return m; };
  out.build = {
    barricade(len = 6) {
      const g = new Geo();
      // two rails and a row of sharpened stakes leaning out towards the north
      for (const y of [0.45, 1.05]) g.beam([-len / 2, y, 0.15], [len / 2, y, 0.15], 0.07, DWOOD, 2);
      for (let x = -len / 2 + 0.2; x <= len / 2 - 0.1; x += 0.42) {
        const lean = 0.55 + Math.sin(x * 7.1) * 0.12, h = 1.75 + Math.sin(x * 13.3) * 0.2;
        g.beam([x, -0.2, 0.35], [x, h, 0.35 - lean], 0.075, WOOD, 2);
        g.beam([x, h, 0.35 - lean], [x, h + 0.22, 0.35 - lean * 1.12], 0.025, DWOOD, 2);
      }
      for (const x of [-len / 2 + 0.3, 0, len / 2 - 0.3]) g.beam([x, -0.2, 0.2], [x, 1.25, 1.0], 0.07, DWOOD, 2);
      return mesh(g);
    },
    caltrops(r = 5) {
      const g = new Geo(); let s = 7;
      const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
      for (let k = 0; k < 160; k++) {
        const a = R() * 6.28, d = Math.sqrt(R()) * r, x = Math.cos(a) * d, z = Math.sin(a) * d;
        for (let t = 0; t < 3; t++) { const b = R() * 6.28; g.beam([x, 0.02, z], [x + Math.cos(b) * 0.16, 0.12 + R() * 0.1, z + Math.sin(b) * 0.16], 0.012, IRON); }
      }
      // a faint ring of stakes marking the patch for your own
      for (let k = 0; k < 10; k++) { const a = k / 10 * 6.28; g.beam([Math.cos(a) * r, 0, Math.sin(a) * r], [Math.cos(a) * r, 0.5, Math.sin(a) * r], 0.04, DWOOD); }
      return mesh(g);
    },
    cauldron() {
      const g = new Geo();
      for (let k = 0; k < 3; k++) { const a = k / 3 * 6.28; g.beam([Math.cos(a) * 0.9, 0, Math.sin(a) * 0.9], [0, 2.1, 0], 0.06, DWOOD, 2); }
      g.lathe(0, 0, [[0.55, 0.2], [0.65, 0.5], [1.05, 0.62], [1.35, 0.58], [1.4, 0.52]], 9, IRON, { cap: false });
      g.lathe(0, 0, [[1.3, 0.5], [1.32, 0.0]], 9, hex(0x0a0806, 1), { cap: false });
      const m = mesh(g);
      const gl = new Geo(); gl.lathe(0, 0, [[0.05, 0.45], [0.35, 0.3], [0.6, 0.05]], 7, [2.4, 0.8, 0.2], { kind: 3 });
      m.add(new THREE.Mesh(toGeo(gl.arrays()), glowMat));
      return m;
    },
    ballista() {
      const root = new THREE.Group();
      const b = new Geo();
      b.beam([0, 0, 0], [0, 1.1, 0], 0.18, DWOOD, 2);
      for (let k = 0; k < 4; k++) { const a = k / 4 * 6.28 + 0.78; b.beam([0, 0.6, 0], [Math.cos(a) * 1.1, 0, Math.sin(a) * 1.1], 0.06, DWOOD, 2); }
      root.add(mesh(b));
      const t = new Geo();
      t.beam([0, 1.25, -1.6], [0, 1.25, 1.5], 0.12, WOOD, 2);
      for (const s of [-1, 1]) { t.beam([0, 1.3, -1.2], [s * 1.2, 1.35, -0.6], 0.07, WOOD, 2); t.beam([s * 1.2, 1.35, -0.6], [s * 1.7, 1.38, 0.1], 0.05, WOOD, 2); t.beam([s * 1.7, 1.38, 0.1], [0, 1.4, 1.1], 0.012, ROPE); }
      t.beam([0, 1.42, 1.1], [0, 1.42, -2.0], 0.035, IRON);
      const top = mesh(t); root.add(top); root.userData.top = top;
      return root;
    },
    catapult() {
      const root = new THREE.Group();
      const b = new Geo();
      for (const s of [-1, 1]) { b.beam([s * 1.1, 0.25, -2.2], [s * 1.1, 0.25, 2.2], 0.16, DWOOD, 2); b.beam([s * 1.1, 0.25, -0.6], [s * 1.1, 2.4, 0.1], 0.13, WOOD, 2); b.beam([s * 1.1, 0.25, 0.9], [s * 1.1, 2.4, 0.1], 0.13, WOOD, 2); }
      for (const z of [-2, 2]) b.beam([-1.2, 0.25, z], [1.2, 0.25, z], 0.14, DWOOD, 2);
      b.beam([-1.2, 2.35, 0.1], [1.2, 2.35, 0.1], 0.1, IRON);
      for (const [x, z] of [[-1.2, -1.8], [1.2, -1.8], [-1.2, 1.8], [1.2, 1.8]]) b.lathe(x + Math.sign(x) * 0.15, z, [[0, 0.42], [0.5, 0.42]], 8, DWOOD, { sx: 0.3, sz: 1 });
      root.add(mesh(b));
      const arm = new Geo();
      arm.beam([0, 0, 0], [0, 0, 3.6], 0.12, WOOD, 2);
      arm.lathe(0, 3.8, [[-0.1, 0.45], [0.25, 0.5], [0.35, 0.1]], 8, ROPE);
      arm.beam([0, 0, 0], [0, 0, -0.9], 0.15, WOOD, 2); arm.box(-0.6, -0.9, -1.5, 0.6, 0.2, -0.7, STONE, { kind: 1 });
      const am = mesh(arm); am.position.set(0, 2.35, 0.1); root.add(am); root.userData.arm = am;
      const stone = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 0), solidStone()); stone.position.set(0, 0.35, 3.8); am.add(stone); root.userData.stone = stone;
      return root;
    },
  };
  function solidStone() {
    const m = new THREE.MeshBasicNodeMaterial({ fog: false });
    m.colorNode = Fn(() => { const p = positionWorld, n = normalWorld; return fogged(vec3(0.2, 0.19, 0.17).mul(sampleLit(p.xz).rgb.mul(0.8).add(ambient(n, p)).add(0.03)), length(p.sub(cameraPosition))); })();
    return m;
  }
  out.structures = structures; out.glowBits = glowBits; out.solid = solid; out.stoneMat = solidStone();

  // a projectile pool: stones and bolts
  const stoneGeo = new THREE.IcosahedronGeometry(0.45, 0), boltGeo = new THREE.CylinderGeometry(0.05, 0.05, 2.6, 5); boltGeo.rotateX(Math.PI / 2);
  const emberMat = new THREE.MeshBasicNodeMaterial({ fog: false }); emberMat.colorNode = vec3(2.2, 0.8, 0.25);
  const boltMat = new THREE.MeshBasicNodeMaterial({ fog: false }); boltMat.colorNode = Fn(() => vec3(0.12, 0.09, 0.07).mul(sampleLit(positionWorld.xz).rgb.add(0.15)).add(vec3(0.04)))();
  out.makeStone = () => { const m = new THREE.Mesh(stoneGeo, out.stoneMat); const e = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2, 0), emberMat); e.position.set(0, 0, -0.35); m.add(e); m.frustumCulled = false; scene.add(m); return m; };
  out.makeBolt = () => { const m = new THREE.Mesh(boltGeo, boltMat); m.frustumCulled = false; scene.add(m); return m; };

  // markers: rings on the ground for champions, ranges, aim
  out.ring = (r0, r1, color, opacity = 0.8) => {
    const g = new THREE.RingGeometry(r0, r1, 64, 1); g.rotateX(-Math.PI / 2);
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    const c = uniform(new THREE.Color(color)), op = uniform(opacity);
    m.colorNode = c.mul(op);
    const mesh2 = new THREE.Mesh(g, m); mesh2.frustumCulled = false; mesh2.renderOrder = 11; mesh2.userData = { color: c, op }; scene.add(mesh2);
    return mesh2;
  };
  out.ghostMat = (() => { const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }); const c = uniform(new THREE.Color(0.3, 0.7, 0.3)); m.colorNode = c.mul(0.35); m.userData.c = c; return m; })();

  void sampleFlux; void step; void abs; void min; void vec4; void cos; void RW;
  return out;
}
