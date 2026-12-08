// Festival: everything that is not a person. The ground and river, the town's merged static mesh, the
// lamps (as sprites, mirrored in the water), the sky, the lanterns once they are let go, the fireworks,
// the fire-spinners' trails and the Tidewyrm, the long paper creature carried through the square.

import * as THREE from 'three/webgpu';
import {
  Fn, If, Discard, attribute, instanceIndex, positionGeometry, positionWorld, normalWorld, cameraPosition, uniform, uniformArray, varyingProperty, screenCoordinate,
  vec2, vec3, vec4, float, int, uint, select, mix, clamp, max, min, abs, sin, cos, exp, floor, fract, dot, cross, normalize, length, smoothstep, pow, sqrt, hash, step, reflect,
} from 'three/tsl';
import { HALF, WATER_Y, RIVER_HALF, groundY, BELL, LANTERN_COLS, FIRE } from './town.js';
import { env, sampleLit, sampleFlux, fogged, ambient } from './env.js';
import { NMAX } from './sim.js';
const fall = (hi, lo, x) => smoothstep(lo, hi, x).oneMinus();          // 1 below lo, 0 above hi (smoothstep with its edges the wrong way round is undefined)

const sel = (c, a, b) => select(c, typeof a === 'number' ? float(a) : a, typeof b === 'number' ? float(b) : b);
const h21 = (p) => fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453));
const riverZ = (x) => sin(x.mul(0.012).add(0.5)).mul(8).add(98);
export const SHELLS = 12, SPARKS = 400;

export function createWorld(plan, sim, scene) {
  const out = { u: { camRight: uniform(new THREE.Vector3(1, 0, 0)), camUp: uniform(new THREE.Vector3(0, 1, 0)), px: uniform(0.001) } };
  const U = out.u;
  const toGeo = (a) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a.position, 3)); g.setAttribute('normal', new THREE.BufferAttribute(a.normal, 3)); g.setAttribute('color', new THREE.BufferAttribute(a.color, 3)); g.setAttribute('data', new THREE.BufferAttribute(a.data, 4)); g.setIndex(new THREE.BufferAttribute(a.index, 1)); return g; };

  // ---------------------------------------------------------------------------------------- ground
  {
    const EXT = 430, STEP = 2.5, n = Math.round(EXT * 2 / STEP), pos = new Float32Array((n + 1) * (n + 1) * 3), idx = new Uint32Array(n * n * 6);
    for (let j = 0, k = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const x = -EXT + i * STEP, z = -EXT + j * STEP; pos[k++] = x; pos[k++] = groundY(x, z); pos[k++] = z; }
    for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1; idx[k++] = a; idx[k++] = c; idx[k++] = b; idx[k++] = b; idx[k++] = c; idx[k++] = d; }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setIndex(new THREE.BufferAttribute(idx, 1));
    const mat = new THREE.MeshBasicNodeMaterial({ fog: false });
    mat.colorNode = Fn(() => {
      const p = positionWorld.toConst();
      Discard(p.y.lessThan(WATER_Y - 0.12));
      const dist = length(p.sub(cameraPosition)).toConst();
      const rd = abs(p.z.sub(riverZ(p.x))).sub(RIVER_HALF).toConst();
      const south = p.z.greaterThan(riverZ(p.x));
      // slabs laid in courses, each a slightly different stone; a ring of radial setts round the lamp tree
      const q = p.xz.div(1.5).toVar(); q.x.addAssign(floor(q.y).mul(0.5));
      const c = floor(q), f = fract(q);
      const rr = length(p.xz.sub(vec2(0, -45))), ra = p.z.add(45).atan(p.x);
      const ring = rr.lessThan(62).and(south.not());
      const qr = vec2(rr.div(1.3), ra.mul(floor(rr.div(1.3)).mul(1.1).add(4)));
      const cc = sel(ring, floor(qr), c), ff = sel(ring, fract(qr), f);
      const tone = h21(cc).toConst();
      const fine = fall(90, 25, dist);
      const joint = smoothstep(0.0, 0.06, min(min(ff.x, ff.x.oneMinus()), min(ff.y, ff.y.oneMinus()))).oneMinus().mul(fine);
      const band = smoothstep(0.4, 0.5, abs(fract(rr.div(15.5)).sub(0.5)).mul(2)).mul(sel(ring, 1, 0));
      const stone = mix(vec3(0.2, 0.185, 0.17), vec3(0.3, 0.27, 0.235), tone).mul(mix(1, 0.72, band)).mul(joint.mul(0.45).oneMinus());
      const earth = mix(vec3(0.1, 0.13, 0.07), vec3(0.19, 0.16, 0.12), smoothstep(0.35, 0.6, h21(floor(p.xz.div(7))).mul(0.5).add(sin(p.x.mul(0.07)).mul(sin(p.z.mul(0.09))).mul(0.3).add(0.3)))).mul(tone.mul(0.25).add(0.85));
      const quay = fall(9, 5, rd);
      const alb = mix(sel(south, earth, stone), vec3(0.2, 0.19, 0.18).mul(tone.mul(0.3).add(0.8)), max(quay, fall(-0.2, -0.8, p.y))).toVar();
      alb.mulAssign(mix(1, 0.6, smoothstep(HALF - 6, HALF + 30, max(abs(p.x), abs(p.z)))));
      const n = normalize(vec3(0, 1, 0).add(vec3(0, 0, sel(p.y.lessThan(-0.05), p.z.sub(riverZ(p.x)).sign().negate(), 0))));
      const L = sampleLit(p.xz).rgb.mul(env.lightK);
      const inTown = fall(HALF + 40, HALF - 4, max(abs(p.x), abs(p.z)));
      const view = normalize(cameraPosition.sub(p));
      const sheen = pow(view.y.oneMinus().clamp(0, 1), 4).mul(0.5);
      const col = alb.mul(L.mul(inTown).add(ambient(n, p)).add(vec3(0.05, 0.035, 0.02).mul(inTown.oneMinus()))).add(L.mul(sheen).mul(0.2).mul(tone.add(0.5)));
      return fogged(col, dist);
    })();
    const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.name = 'ground'; scene.add(mesh);
    out.ground = mesh;
  }

  // ---------------------------------------------------------------------------------------- river
  {
    const geo = new THREE.PlaneGeometry(1700, 1700, 1, 1); geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicNodeMaterial({ fog: false, depthWrite: false });
    mat.colorNode = Fn(() => {
      const p = positionWorld.toConst(), t = env.time;
      const dist = length(p.sub(cameraPosition)).toConst();
      const view = normalize(cameraPosition.sub(p)).toConst();
      const w = vec2(sin(p.x.mul(1.3).add(p.z.mul(2.1)).add(t.mul(1.4))).add(sin(p.x.mul(3.7).sub(p.z.mul(1.2)).sub(t.mul(2.1))).mul(0.5)), sin(p.z.mul(1.7).sub(p.x.mul(0.9)).add(t.mul(1.1))).add(sin(p.z.mul(4.1).add(p.x.mul(2.3)).add(t.mul(2.6))).mul(0.5))).mul(fall(260, 20, dist).mul(0.8).add(0.2)).toConst();
      const n = normalize(vec3(w.x.mul(0.09), 1, w.y.mul(0.09)));
      const fres = pow(dot(n, view).clamp(0, 1).oneMinus(), 4).mul(0.92).add(0.04);
      const r = reflect(view.negate(), n);
      const sky = mix(env.fogCol.mul(1.2), env.ambSky.mul(2.6), r.y.clamp(0, 1)).add(env.flash.mul(0.35));
      // the lit quays, smeared down the water towards the eye
      const away = normalize(view.xz.negate().add(vec2(1e-4, 0)));
      const smear = vec3(0).toVar();
      for (const [k, wt] of [[5, 0.5], [11, 0.32], [19, 0.2], [30, 0.12], [44, 0.08]]) smear.addAssign(sampleLit(p.xz.add(away.mul(k)).add(w.mul(k * 0.11))).rgb.mul(wt));
      const near = sampleLit(p.xz.add(w.mul(1.2))).rgb;
      const col = vec3(0.004, 0.009, 0.014).add(sky.mul(fres)).add(smear.mul(0.4).mul(fres.mul(1.6).add(0.08))).add(near.mul(0.025));
      return fogged(col, dist);
    })();
    const mesh = new THREE.Mesh(geo, mat); mesh.position.y = WATER_Y; mesh.renderOrder = -5; mesh.frustumCulled = false; mesh.name = 'river'; scene.add(mesh);
  }

  // ---------------------------------------------------------------------------------------- the town
  {
    const data = attribute('data', 'vec4'), vc = attribute('color', 'vec3');
    const mat = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide });
    mat.colorNode = Fn(() => {
      const p = positionWorld.toConst(), n = normalWorld.toConst(), kind = data.z, seed = data.w;
      const dist = length(p.sub(cameraPosition)).toConst();
      const alb = vc.toVar(), glow = vec3(0).toVar();
      If(kind.greaterThan(0.5).and(kind.lessThan(1.5)), () => {
        // windows: round-topped, most of them lit tonight
        const q = vec2(data.x.div(2.7), data.y.sub(0.7).div(3.1)), c = floor(q), f = fract(q);
        const rnd = fract(sin(c.x.mul(12.9898).add(c.y.mul(78.233)).add(seed.mul(3.71))).mul(43758.5453));
        const arch = length(vec2(f.x.sub(0.5).mul(2.7), max(f.y.sub(0.56), 0).mul(3.1))).lessThan(0.55);
        const inside = abs(f.x.sub(0.5)).lessThan(0.21).and(f.y.greaterThan(0.2)).and(f.y.lessThan(0.75)).and(arch).and(data.y.greaterThan(0.7));
        const on = rnd.greaterThan(0.42);
        const wcol = mix(vec3(1.0, 0.5, 0.16), vec3(1.0, 0.8, 0.45), fract(rnd.mul(7.3))).mul(fract(rnd.mul(13.7)).mul(0.9).add(0.5));
        const mull = abs(f.x.sub(0.5)).lessThan(0.012).or(abs(f.y.sub(0.5)).lessThan(0.012));
        If(inside, () => { alb.assign(alb.mul(0.2)); glow.assign(sel(on.and(mull.not()), wcol.mul(0.85), vec3(0))); });
      });
      If(kind.greaterThan(1.5).and(kind.lessThan(2.5)), () => {
        const s = step(0.5, fract(data.x.div(1.1)));
        alb.assign(mix(alb, vec3(0.55, 0.5, 0.4), s));
        glow.assign(alb.mul(sampleLit(p.xz).rgb).mul(0.16));                // cloth with a lamp under it
      });
      const X = sampleFlux(p.xz);
      const L = sampleLit(p.xz).rgb.mul(env.lightK).div(max(p.y, 0).div(7).pow(2).add(1));
      const wrap = clamp(float(0.62).sub(n.y.mul(0.3)).add(dot(n.xz, X.xy).mul(0.45)), 0.12, 1.2);
      const inTown = fall(HALF + 40, HALF - 4, max(abs(p.x), abs(p.z)));
      const col = alb.mul(L.mul(wrap).mul(inTown).add(ambient(n, p)).add(vec3(0.03, 0.02, 0.012).mul(inTown.oneMinus()).div(max(p.y, 0).div(8).add(1)))).add(glow);
      return fogged(col, dist);
    })();
    const mesh = new THREE.Mesh(toGeo(plan.geo), mat); mesh.frustumCulled = false; mesh.name = 'town'; scene.add(mesh);

    const gm = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide });
    gm.colorNode = Fn(() => fogged(vc.mul(sim.u.lampGain.mul(0.75).add(0.25)), length(positionWorld.sub(cameraPosition))))();
    const glow = new THREE.Mesh(toGeo(plan.glow), gm); glow.frustumCulled = false; glow.name = 'glow'; scene.add(glow);

    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(plan.strings, 3));
    const lm = new THREE.LineBasicNodeMaterial({ fog: false }); lm.colorNode = Fn(() => fogged(vec3(0.02, 0.016, 0.014), length(positionWorld.sub(cameraPosition))))();
    const lines = new THREE.LineSegments(lg, lm); lines.frustumCulled = false; scene.add(lines);
  }

  // ---------------------------------------------------------------------------------------- lamp sprites
  const quad = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
  const additive = () => new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide });
  {
    const L = plan.lamps, build = (mirror) => {
      const list = mirror ? L.filter((l) => Math.abs(l[2] - 98) < 75 && l[1] > WATER_Y) : L;
      const a = new Float32Array(list.length * 4), b = new Float32Array(list.length * 4);
      list.forEach((l, k) => { a.set([l[0], l[1], l[2], l[6]], k * 4); const m = Math.max(l[3], l[4], l[5], 1e-3), s = 1 / m; b.set([l[3] * s, l[4] * s, l[5] * s, l[9]], k * 4); });
      const g = quad(); g.instanceCount = list.length;
      g.setAttribute('ia', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('ib', new THREE.InstancedBufferAttribute(b, 4));
      const mat = additive(), ia = attribute('ia', 'vec4'), ib = attribute('ib', 'vec4');
      const vUV = varyingProperty('vec2', 'vLampUV'), vC = varyingProperty('vec3', 'vLampC');
      mat.positionNode = Fn(() => {
        const c = ia.xyz.toVar();
        const dist = length(c.sub(cameraPosition)).toConst();
        const size = max(ia.w.mul(0.5), dist.mul(U.px).mul(1.6)).toConst();
        const keep = ia.w.mul(0.5).div(size);
        const fl = sin(env.time.mul(11).add(c.x.mul(3.1)).add(c.z.mul(1.7))).mul(sin(env.time.mul(5.3).add(c.x))).mul(ib.w).add(1);
        vC.assign(ib.xyz.mul(fl).mul(keep.mul(keep)).mul(exp(dist.mul(env.fogK).mul(0.6).negate())).mul(sim.u.lampGain.mul(0.8).add(0.2)).mul(mirror ? 0.4 : 1));
        vUV.assign(positionGeometry.xy);
        const g = positionGeometry;
        if (mirror) {
          c.y.assign(c.y.negate().add(2 * WATER_Y));
          c.x.addAssign(sin(c.y.mul(1.9).add(env.time.mul(2.2)).add(c.z)).mul(0.12));
          return c.add(U.camRight.mul(g.x.mul(size).add(sin(g.y.mul(9).add(env.time.mul(3)).add(c.x)).mul(size).mul(0.25)))).add(vec3(0, g.y.mul(size).mul(4.2), 0));
        }
        return c.add(U.camRight.mul(g.x.mul(size))).add(U.camUp.mul(g.y.mul(size)));
      })();
      mat.colorNode = Fn(() => { const r2 = dot(vUV, vUV); return vC.mul(exp(r2.mul(-9)).mul(1.3).add(exp(r2.mul(-2.6)).mul(0.16))).mul(fall(1, 0.7, r2)); })();
      const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = mirror ? 3 : 6; mesh.name = mirror ? 'lampMirror' : 'lamps'; scene.add(mesh);
    };
    build(false); build(true);
  }

  // ---------------------------------------------------------------------------------------- sky
  {
    const geo = new THREE.SphereGeometry(1500, 32, 16);
    const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
    const h3 = (c) => fract(sin(dot(c, vec3(127.1, 311.7, 74.7))).mul(43758.5453));
    const MOON = new THREE.Vector3(0.52, 0.36, 0.77).normalize();
    mat.colorNode = Fn(() => {
      const d = normalize(positionWorld.sub(cameraPosition)).toConst(), dk = env.dusk;
      const up = d.y.clamp(0, 1);
      const zen = mix(vec3(0.0035, 0.006, 0.018), vec3(0.03, 0.06, 0.16), dk);
      const hor = mix(vec3(0.028, 0.022, 0.03), vec3(0.2, 0.12, 0.16), dk);
      const col = mix(hor, zen, pow(up, 0.45)).toVar();
      const west = dot(normalize(d.xz.add(vec2(1e-4, 0))), normalize(vec2(-0.9, -0.35))).mul(0.5).add(0.5);
      col.addAssign(vec3(1.0, 0.36, 0.1).mul(exp(up.mul(-7))).mul(pow(west, 3)).mul(dk).mul(0.5));
      col.addAssign(vec3(0.09, 0.05, 0.025).mul(exp(up.mul(-10))).mul(sim.u.lampGain));          // the town's own glow on the haze
      // stars
      const st = vec3(0).toVar();
      for (const [n, k] of [[90, 1.0], [190, 0.5]]) {
        const p = d.mul(n), c = floor(p), o = vec3(h3(c), h3(c.add(17.3)), h3(c.add(41.9)));
        const r = length(p.sub(c).sub(o.mul(0.6).add(0.2)));
        const b = pow(h3(c.add(7.7)), 11).mul(k).mul(sin(env.time.mul(h3(c.add(3)).mul(3).add(1)).add(h3(c).mul(6.28))).mul(0.3).add(0.8));
        st.addAssign(mix(vec3(1.0, 0.82, 0.62), vec3(0.68, 0.82, 1.0), h3(c.add(3.1))).mul(b).mul(fall(0.12, 0.0, r)).mul(5));
      }
      col.addAssign(st.mul(smoothstep(0.02, 0.25, d.y)).mul(dk.oneMinus().mul(0.9).add(0.1)));
      // a large pale moon low over the far bank
      const m = dot(d, vec3(MOON.x, MOON.y, MOON.z));
      const disc = smoothstep(0.99905, 0.9992, m);
      const tex = h3(floor(d.mul(160))).mul(0.25).add(0.75);
      col.addAssign(vec3(0.95, 0.9, 0.74).mul(disc.mul(tex).mul(1.1).add(pow(m.clamp(0, 1), 300).mul(0.07)).add(pow(m.clamp(0, 1), 28).mul(0.02))));
      col.addAssign(env.flash.mul(0.06).mul(exp(up.mul(-2))));
      return mix(env.fogCol, col, smoothstep(-0.02, 0.06, d.y));
    })();
    const mesh = new THREE.Mesh(geo, mat); mesh.renderOrder = -20; mesh.frustumCulled = false; mesh.name = 'sky'; scene.add(mesh);
    out.sky = mesh;
  }

  // ---------------------------------------------------------------------------------------- lanterns in the air
  {
    const LCOL = uniformArray(LANTERN_COLS.map((c) => new THREE.Vector3(c[0], c[1], c[2])), 'vec3');
    const build = (mirror) => {
      const g = quad(); g.instanceCount = NMAX;
      const mat = additive();
      const vUV = varyingProperty('vec2', 'vLanUV'), vC = varyingProperty('vec4', 'vLanC');
      mat.positionNode = Fn(() => {
        const i = mirror ? instanceIndex.mul(2) : instanceIndex;
        const L = sim.lp.element(i).toConst(), sd = sim.lq.element(i).w;
        const o = vec3(0, -500, 0).toVar();
        vC.assign(vec4(0)); vUV.assign(positionGeometry.xy);
        If(L.w.greaterThanEqual(0).and(L.w.lessThan(125)), () => {
          const c = L.xyz.toVar();
          const dist = length(c.sub(cameraPosition)).toConst();
          const hw = max(float(0.2), dist.mul(U.px).mul(1.15)).toConst(), keep = float(0.2).div(hw);
          const flick = sin(env.time.mul(8).add(sd.mul(90))).mul(0.14).add(sin(env.time.mul(19).add(sd.mul(37))).mul(0.07)).add(1);
          const fade = smoothstep(0, 1.2, L.w).mul(fall(125, 95, L.w));
          const colr = LCOL.element(int(sd.mul(LANTERN_COLS.length)));
          vC.assign(vec4(colr.mul(flick).mul(fade).mul(keep.mul(keep).max(0.02)).mul(exp(dist.mul(env.fogK).mul(0.45).negate())).mul(mirror ? 0.3 : 1).mul(smoothstep(1.5, 45, dist).mul(0.78).add(0.22)), keep));
          const g2 = positionGeometry;
          if (mirror) {
            c.y.assign(c.y.negate().add(2 * WATER_Y));
            const str = min(float(6), L.y.mul(0.05).add(2.4));
            o.assign(c.add(U.camRight.mul(g2.x.mul(hw).add(sin(g2.y.mul(7).add(env.time.mul(3.1)).add(sd.mul(50))).mul(hw).mul(0.5)))).add(vec3(0, g2.y.mul(hw).mul(str), 0)));
          } else {
            o.assign(c.add(U.camRight.mul(g2.x.mul(hw))).add(U.camUp.mul(g2.y.mul(hw).mul(1.35))));
          }
        });
        return o;
      })();
      mat.colorNode = Fn(() => {
        const x = vUV.x, y = vUV.y, big = vC.w;
        // close: a paper shade, brightest round the flame at its foot; far: a soft point
        const shade = fall(0.78, 0.6, abs(x).add(y.mul(0.13))).mul(fall(0.96, 0.8, abs(y)));
        const flame = exp(dot(vec2(x, y.add(0.5).mul(0.9)), vec2(x, y.add(0.5).mul(0.9))).mul(-5.5));
        const near = shade.mul(flame.mul(2.2).add(0.75));
        const far = exp(dot(vUV, vUV).mul(-3.2)).mul(2.6);
        const k = mirror ? far.mul(0.7) : mix(far, near, smoothstep(0.35, 0.9, big));
        return vC.rgb.mul(k).mul(2.1);
      })();
      const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = mirror ? 3 : 8; mesh.name = mirror ? 'lanternMirror' : 'lanterns'; scene.add(mesh);
      if (mirror) g.instanceCount = NMAX / 2;
      return mesh;
    };
    out.lanterns = build(false); out.lanternMirror = build(true);
  }

  // ---------------------------------------------------------------------------------------- fireworks
  {
    const V4 = (n) => Array.from({ length: n }, () => new THREE.Vector4(0, 0, 0, -100));
    U.shell = uniformArray(V4(SHELLS), 'vec4'); U.shellCol = uniformArray(V4(SHELLS), 'vec4'); U.fwTime = uniform(0);
    const build = (mirror) => {
      const g = quad(); g.instanceCount = SHELLS * SPARKS;
      const mat = additive();
      const vUV = varyingProperty('vec2', 'vFwUV'), vC = varyingProperty('vec3', 'vFwC');
      mat.positionNode = Fn(() => {
        const s = int(instanceIndex.div(SPARKS)), k = instanceIndex.mod(SPARKS);
        const sh = U.shell.element(s), sc = U.shellCol.element(s);
        const age = U.fwTime.sub(sh.w).toConst(), type = sc.w;
        const o = vec3(0, -500, 0).toVar(); vC.assign(vec3(0)); vUV.assign(positionGeometry.xy);
        const RISE = 1.3;
        If(age.greaterThan(0).and(age.lessThan(RISE + 4.2)), () => {
          const h1 = hash(instanceIndex), h2 = hash(instanceIndex.add(uint(7717))), h3 = hash(instanceIndex.add(uint(15331)));
          const p = vec3(0).toVar(), vdir = vec3(0, 1, 0).toVar(), bright = float(0).toVar(), size = float(0.5).toVar();
          If(age.lessThan(RISE), () => {
            // the shell going up: a short tail of sparks
            const t = age.sub(float(k).mul(0.004)).div(RISE).clamp(0, 1);
            p.assign(vec3(sh.x.add(sin(t.mul(9).add(sh.x)).mul(0.6)), mix(WATER_Y + 1, sh.y, t.mul(float(2).sub(t))), sh.z));
            bright.assign(sel(k.lessThan(26), float(1).sub(float(k).div(26)).mul(0.5), 0)); size.assign(0.28);
          }).Else(() => {
            const a = age.sub(RISE).toConst();
            const z = h1.mul(2).sub(1), ph = h2.mul(6.2832), rr = sqrt(z.mul(z).oneMinus());
            const dir = vec3(rr.mul(cos(ph)), z, rr.mul(sin(ph))).toVar();
            If(type.greaterThan(0.5).and(type.lessThan(1.5)), () => { dir.assign(normalize(vec3(cos(ph), sin(sh.x).mul(0.5).add(h1.sub(0.5).mul(0.08)), sin(ph)))); });      // a ring
            const willow = type.greaterThan(1.5).and(type.lessThan(2.5));
            const sp = sel(willow, 24, 42).mul(sel(type.greaterThan(2.5).and(k.mod(2).equal(1)), 0.55, 1)).mul(h3.mul(0.16).add(0.92));
            const drag = sel(willow, 0.85, 1.7), life = sel(willow, 3.9, 2.5).mul(h3.mul(0.3).add(0.8));
            const e = exp(a.mul(drag).negate()).oneMinus().div(drag);
            p.assign(sh.xyz.add(dir.mul(sp).mul(e)).add(vec3(0, a.mul(a).mul(sel(willow, -2.6, -1.5)), 0)));
            vdir.assign(normalize(dir.mul(sp).mul(exp(a.mul(drag).negate())).add(vec3(0, a.mul(sel(willow, -5.2, -3)), 0))));
            const tw = sin(a.mul(31).add(h2.mul(40))).mul(0.5).add(0.5).mul(smoothstep(0.5, 0.9, a.div(life))).oneMinus();
            bright.assign(fall(life, life.mul(0.55), a).mul(exp(a.mul(-0.5))).mul(tw).mul(sel(a.lessThan(0.12), 2.5, 1)));
            size.assign(sel(willow, 0.7, 0.85));
          });
          const dist = length(p.sub(cameraPosition)).toConst();
          const hw = max(size, dist.mul(U.px).mul(1.1)).toConst();
          const g2 = positionGeometry;
          const tint = sel(type.greaterThan(2.5).and(k.mod(2).equal(1)), vec3(1.0, 0.9, 0.7), sc.rgb);
          vC.assign(mix(tint, vec3(1, 0.85, 0.6), sel(age.lessThan(RISE), 1, 0)).mul(bright).mul(size.div(hw).pow(2)).mul(mirror ? 0.28 : 1));
          const side = normalize(cross(vdir, cameraPosition.sub(p)));
          if (mirror) { p.y.assign(p.y.negate().add(2 * WATER_Y)); o.assign(p.add(U.camRight.mul(g2.x.mul(hw).add(sin(g2.y.mul(6).add(env.time.mul(3)).add(h1.mul(30))).mul(hw).mul(0.4)))).add(vec3(0, g2.y.mul(hw).mul(4), 0))); }
          else o.assign(p.add(side.mul(g2.x.mul(hw))).add(vdir.mul(g2.y.mul(hw).mul(sel(age.lessThan(RISE), 1.5, 3.4)))));
        });
        return o;
      })();
      mat.colorNode = Fn(() => vC.mul(exp(vUV.x.mul(vUV.x).mul(-6)).mul(exp(vUV.y.mul(vUV.y).mul(-2.4))).mul(12)))();
      const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = mirror ? 3 : 9; mesh.name = mirror ? 'fwMirror' : 'fireworks'; scene.add(mesh);
    };
    build(false); build(true);
  }

  // ---------------------------------------------------------------------------------------- fire-spinners' trails
  {
    const SEG = 56, SPIN = 6;
    const pos = new Float32Array((SEG + 1) * 2 * 3), idx = [];
    for (let k = 0; k <= SEG; k++) { pos.set([-1, k / SEG, 0, 1, k / SEG, 0], k * 6); if (k < SEG) idx.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 1, k * 2 + 3, k * 2 + 2); }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx); g.instanceCount = SPIN * 2;
    U.spinOn = uniform(0);
    const mat = additive();
    const vT = varyingProperty('vec2', 'vTrail');
    // where a poi is at time t: the hand circles, the weight circles the hand on its tether, each spinner at their own rates
    const poi = (sp, hand, t) => {
      const S = sim.u.scr.element(sp.add(1).mul(2));
      const fsp = float(sp), w1 = fsp.mul(0.37).add(2.3), w2 = w1.mul(sel(sp.mod(2).equal(0), -3, 2)), ph = hand.mul(Math.PI).add(fsp.mul(1.3));
      const a1 = t.mul(w1).add(ph), a2 = t.mul(w2).add(ph);
      const local = vec3(cos(a1).mul(0.72).add(cos(a2).mul(0.85)), sin(a1).mul(0.62).add(sin(a2).mul(0.85)), sin(a1.mul(0.5)).mul(0.5).add(0.5));
      const ch = cos(S.w), sh = sin(S.w);
      return vec3(S.x.add(local.x.mul(ch)).add(local.z.mul(sh)), S.y.add(1.3).add(local.y), S.z.add(local.z.mul(ch)).sub(local.x.mul(sh)));
    };
    mat.positionNode = Fn(() => {
      const sp = int(instanceIndex.div(2)), hand = float(instanceIndex.mod(2));
      const k = positionGeometry.y, t = env.time.sub(k.mul(0.42));
      const p = poi(sp, hand, t).toConst(), q = poi(sp, hand, t.sub(0.012));
      const tan = normalize(p.sub(q).add(vec3(1e-5, 0, 0)));
      const side = normalize(cross(tan, cameraPosition.sub(p)));
      vT.assign(vec2(positionGeometry.x, k));
      return p.add(side.mul(positionGeometry.x.mul(mix(0.085, 0.02, k)))).add(vec3(0, sel(U.spinOn.lessThan(0.01), -500, 0), 0));
    })();
    mat.colorNode = Fn(() => {
      const k = vT.y, heat = exp(k.mul(-3.2));
      const col = mix(vec3(1.0, 0.16, 0.02), vec3(1.0, 0.62, 0.22), heat).mul(heat.mul(9).add(pow(k.oneMinus(), 2).mul(1.6)));
      return col.mul(exp(vT.x.mul(vT.x).mul(-2.5))).mul(U.spinOn).mul(k.oneMinus());
    })();
    const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = 7; mesh.name = 'trails'; scene.add(mesh);
    void FIRE;
  }

  // ---------------------------------------------------------------------------------------- the Tidewyrm
  {
    // one paper segment: a ribbed lantern-shell, long axis z. The head and tail are the same shell, drawn out.
    const SEGN = 26, P = [], N = [], C = [], I = [];
    const ringsN = 7, sides = 10;
    for (let r = 0; r <= ringsN; r++) for (let s = 0; s <= sides; s++) {
      const t = r / ringsN, a = s / sides * Math.PI * 2, rad = Math.sin(Math.PI * (0.12 + 0.76 * t)) * (0.9 + 0.1 * Math.cos(t * Math.PI * 14));
      P.push(Math.cos(a) * rad * 0.82, Math.sin(a) * rad, (t - 0.5) * 2.2); N.push(Math.cos(a), Math.sin(a), 0); C.push(t, s / sides, 0);
    }
    for (let r = 0; r < ringsN; r++) for (let s = 0; s < sides; s++) { const a = r * (sides + 1) + s, b = a + 1, c = a + sides + 1, d = c + 1; I.push(a, b, c, b, d, c); }
    // a fin along the back and the carrying pole beneath
    const v0 = P.length / 3; P.push(0, 0.85, -0.9, 0, 1.75, -0.2, 0, 0.85, 0.9); N.push(1, 0, 0, 1, 0, 0, 1, 0, 0); C.push(0, 0, 1, 0.5, 0, 1, 1, 0, 1); I.push(v0, v0 + 1, v0 + 2);
    const v1 = P.length / 3; P.push(-0.035, -0.8, 0, 0.035, -0.8, 0, 0.035, -2.75, 0, -0.035, -2.75, 0, 0, -0.8, -0.035, 0, -0.8, 0.035, 0, -2.75, 0.035, 0, -2.75, -0.035);
    for (let k = 0; k < 8; k++) { N.push(0, 0, 1); C.push(0, 0, 2); } I.push(v1, v1 + 1, v1 + 2, v1, v1 + 2, v1 + 3, v1 + 4, v1 + 5, v1 + 6, v1 + 4, v1 + 6, v1 + 7);
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(N), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(C), 3)); g.setIndex(I); g.instanceCount = SEGN;
    U.wyrm = uniformArray(Array.from({ length: SEGN * 2 }, () => new THREE.Vector4(0, -500, 0, 0)), 'vec4');      // x y z yaw; scale, pitch, pole length, glow
    const mat = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide });
    const vK = varyingProperty('vec4', 'vWyrm'), vNn = varyingProperty('vec3', 'vWyrmN');
    const cc = attribute('color', 'vec3');
    mat.positionNode = Fn(() => {
      const A = U.wyrm.element(instanceIndex.mul(2)), Bq = U.wyrm.element(instanceIndex.mul(2).add(1));
      const isPole = cc.z.greaterThan(1.5);
      const loc = sel(isPole, positionGeometry.mul(vec3(1, Bq.z, 1)), positionGeometry.mul(Bq.x)).toVar();
      const cp = cos(Bq.y), sp = sin(Bq.y);
      loc.assign(sel(isPole, loc, vec3(loc.x, loc.y.mul(cp).add(loc.z.mul(sp)), loc.z.mul(cp).sub(loc.y.mul(sp)))));
      const ch = cos(A.w), sh = sin(A.w);
      const turn = (v) => vec3(v.x.mul(ch).add(v.z.mul(sh)), v.y, v.z.mul(ch).sub(v.x.mul(sh)));
      vK.assign(vec4(cc.x, cc.y, cc.z, float(instanceIndex).div(SEGN - 1)));
      vNn.assign(turn(normalGeometry_()));
      return turn(loc).add(A.xyz);
    })();
    function normalGeometry_() { return attribute('normal', 'vec3'); }
    mat.colorNode = Fn(() => {
      const p = positionWorld, view = normalize(cameraPosition.sub(p));
      const t = vK.x, along = vK.w, kind = vK.z;
      const facing = abs(dot(normalize(vNn), view));
      const rib = smoothstep(0.35, 0.5, abs(fract(t.mul(7)).sub(0.5))).mul(0.55).oneMinus();
      const scale = smoothstep(0.15, 0.4, abs(fract(vK.y.mul(5).add(floor(t.mul(7)).mul(0.5))).sub(0.5))).mul(0.25).add(0.75);
      const hue = mix(vec3(0.2, 1.0, 0.82), mix(vec3(1.0, 0.72, 0.25), vec3(1.0, 0.3, 0.32), smoothstep(0.5, 1, along)), smoothstep(0.0, 0.55, along));
      const pulse = sin(env.time.mul(2.6).sub(along.mul(9))).mul(0.25).add(1);
      const paper = hue.mul(rib).mul(scale).mul(facing.mul(0.75).add(0.5)).mul(pulse).mul(1.7);
      const fin = hue.mul(1.1).mul(pulse);
      const col = sel(kind.greaterThan(1.5), vec3(0.03, 0.022, 0.018).add(hue.mul(0.05)), sel(kind.greaterThan(0.5), fin, paper));
      return fogged(col, length(p.sub(cameraPosition)));
    })();
    const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.name = 'wyrm'; scene.add(mesh);
    out.wyrmSegments = SEGN;
  }

  // ---------------------------------------------------------------------------------------- the bell
  {
    const pts = [[0, 0], [0.5, 0.05], [1.0, 0.4], [1.25, 1.2], [1.5, 2.2], [1.95, 2.9], [2.15, 3.1], [2.0, 3.12]].map(([r, y]) => new THREE.Vector2(r, -y));
    const geo = new THREE.LatheGeometry(pts.reverse(), 18);
    const mat = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide });
    U.bellGlow = uniform(0);
    mat.colorNode = Fn(() => {
      const n = normalWorld, p = positionWorld, view = normalize(cameraPosition.sub(p));
      const rim = pow(dot(n, view).abs().oneMinus(), 2);
      const bronze = vec3(0.32, 0.2, 0.08);
      const col = bronze.mul(vec3(1.0, 0.8, 0.5).mul(0.25).add(ambient(n, p).mul(3)).add(rim.mul(vec3(1.0, 0.7, 0.35)).mul(0.35))).add(vec3(1.0, 0.6, 0.25).mul(U.bellGlow).mul(rim.add(0.25)).mul(1.6));
      return fogged(col, length(p.sub(cameraPosition)));
    })();
    const bell = new THREE.Mesh(geo, mat); const pivot = new THREE.Group(); pivot.position.set(BELL.x, BELL.y + 8.4, BELL.z); pivot.add(bell); bell.position.y = -0.9; scene.add(pivot);
    out.bell = pivot;
  }

  return out;
}
