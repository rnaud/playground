// Ember: from the simulation to the screen.
//
//   scene (clearing, sky, sparks)  ->  HDR colour + depth
//   volume, half resolution        ->  the grid is ray-marched from the eye to whatever the depth buffer holds:
//                                      flame as black-body emission from temperature, soot and steam as an
//                                      absorbing, scattering medium lit by the moon and by the fire through the
//                                      light volume. The march start is dithered with a noise that changes every
//                                      frame and the result is blended with the reprojected last frame.
//   composite                      ->  heat haze bends the scene behind the hot air; volume over scene
//   output                         ->  bloom, exposure, filmic curve, vignette, dither
import * as THREE from 'three/webgpu';
import {
  Fn, If, Loop, Break, uniform, float, int, vec2, vec3, vec4, ivec2, texture, texture3D, textureLoad, screenUV, screenCoordinate,
  max, min, mix, exp, pow, abs, dot, length, normalize, smoothstep, clamp, floor, fract, sin, select, step,
  interleavedGradientNoise, acesFilmicToneMapping, sRGBTransferOETF, perspectiveDepthToViewZ, mx_noise_float,
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { SIZE, BOX_MIN, vnoise } from './fluid.js';

// black-body colour (Planck at three wavelengths), normalised to its red; brightness is handled apart
const LAMBDA = [0.61, 0.55, 0.465];
export const kelvinOf = (T) => T.mul(1150).add(950);
export const blackbodyChroma = (T) => {
  const K = kelvinOf(T);
  const pl = (l) => float(1 / Math.pow(l, 5)).div(exp(float(14388 / l).div(K)).sub(1));
  const r = pl(LAMBDA[0]);
  return vec3(1, pl(LAMBDA[1]).div(r), pl(LAMBDA[2]).div(r));
};
export const flameGlow = (T) => blackbodyChroma(T).mul(pow(smoothstep(0.22, 0.95, T), 2.6)).mul(T.mul(T).add(0.6));
export function blackbodyJS(T, out = new THREE.Color()) {
  const K = T * 1150 + 950, pl = (l) => 1 / Math.pow(l, 5) / (Math.exp(14388 / l / K) - 1), r = pl(LAMBDA[0]);
  return out.setRGB(1, pl(LAMBDA[1]) / r, pl(LAMBDA[2]) / r);
}

export class Post {
  constructor(renderer, scene, camera, fluid, { steps = 64 } = {}) {
    this.renderer = renderer; this.scene = scene; this.camera = camera; this.fluid = fluid;
    const mk = (depth) => {
      const rt = new THREE.RenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: depth, samples: 0 });
      rt.texture.minFilter = rt.texture.magFilter = THREE.LinearFilter; rt.texture.generateMipmaps = false;
      if (depth) { rt.depthTexture = new THREE.DepthTexture(4, 4); rt.depthTexture.type = THREE.FloatType; rt.depthTexture.minFilter = rt.depthTexture.magFilter = THREE.NearestFilter; }
      return rt;
    };
    this.sceneRT = mk(true);
    this.volRT = [mk(false), mk(false)];
    this.compRT = mk(false);
    this.volScale = 0.5; this.cur = 0;

    const U = this.U = {
      camPos: uniform(new THREE.Vector3()), camRot: uniform(new THREE.Matrix3()), tanFov: uniform(new THREE.Vector2(1, 1)),
      prevVP: uniform(new THREE.Matrix4()), fullSize: uniform(new THREE.Vector2(4, 4)), volTexel: uniform(new THREE.Vector2(0.25, 0.25)),
      near: uniform(0.05), far: uniform(300),
      frame: uniform(0), time: uniform(0), steps: uniform(steps), blend: uniform(0.62),
      emission: uniform(9), moonCol: uniform(new THREE.Color(0.32, 0.42, 0.62)), fireCol: uniform(new THREE.Color(1, 0.45, 0.12)),
      ambient: uniform(new THREE.Color(0.012, 0.016, 0.026)),
      exposure: uniform(1.0), ruffle: uniform(0.7), haze: uniform(1.0), bloom: uniform(1.0),
      view: uniform(0), sliceN: uniform(new THREE.Vector3(0, 0, 1)),
    };
    const depthTex = this.sceneRT.depthTexture, sceneTex = this.sceneRT.texture;
    const scal = fluid.scalNode, lightTex = fluid.light, velTex = fluid.tex.VelA, obsTex = fluid.obs;
    const sigma = fluid.sigma;
    const bmin = vec3(BOX_MIN.x, BOX_MIN.y, BOX_MIN.z), bsize = vec3(SIZE.x, SIZE.y, SIZE.z);

    const viewRay = (uv) => {
      const ndc = uv.mul(2).sub(1);
      const dv = normalize(vec3(ndc.x.mul(U.tanFov.x), ndc.y.negate().mul(U.tanFov.y), -1));
      return { dv, dir: normalize(U.camRot.mul(dv)) };
    };
    const sceneDist = (px, dv) => {
      const d = textureLoad(depthTex, px).r;
      return perspectiveDepthToViewZ(d, U.near, U.far).div(dv.z);
    };
    const boxHit = (ro, rd) => {
      const inv = vec3(1).div(rd);
      const t0 = bmin.sub(ro).mul(inv), t1 = bmin.add(bsize).sub(ro).mul(inv);
      const a = min(t0, t1), b = max(t0, t1);
      return vec2(max(max(a.x, a.y), max(a.z, 0)), min(min(b.x, b.y), b.z));
    };
    // the plume should not end at a glass wall: thin it out towards the roof and the sides of the box
    const fade = (w) => smoothstep(1.0, 0.8, w.y).mul(smoothstep(0.5, 0.42, abs(w.x.sub(0.5)))).mul(smoothstep(0.5, 0.42, abs(w.z.sub(0.5))));

    // ------------------------------------------------------------ the volume
    const histNode = texture(this.volRT[1].texture);
    this.histNode = histNode;
    const volMat = new THREE.NodeMaterial(); volMat.depthTest = false; volMat.depthWrite = false; volMat.blending = THREE.NoBlending;
    volMat.fragmentNode = Fn(() => {
      const uv = screenUV;
      const { dv, dir } = viewRay(uv);
      const tScene = sceneDist(ivec2(uv.mul(U.fullSize)), dv).toVar();
      const ro = U.camPos;
      const hit = boxHit(ro, dir).toVar();
      const tA = hit.x.toVar(), tB = min(hit.y, tScene).toVar();
      const C = vec3(0).toVar(), Tr = float(1).toVar();
      If(tB.greaterThan(tA), () => {
        const jit = fract(interleavedGradientNoise(screenCoordinate).add(U.frame.mul(0.61803398875)));
        // never step further than a few cells; long rays get more steps
        const n = clamp(tB.sub(tA).div(0.035), 8, U.steps).toVar();
        const ds = tB.sub(tA).div(n).toVar();
        const t = tA.add(ds.mul(jit)).toVar();
        const phaseF = float(0.55), phaseM = float(0.6);
        Loop({ start: int(0), end: int(n), type: 'int', condition: '<' }, () => {
          const w = ro.add(dir.mul(t)).sub(bmin).div(bsize).toVar();
          const s = scal.sample(w).level(0).toVar();
          const f = fade(w);
          const ks = s.z.mul(sigma.x).mul(f).toVar(), kw = s.w.mul(sigma.y).mul(f).toVar();
          const ext = ks.add(kw).add(max(s.x.sub(0.3), 0).mul(1.2)).toVar();
          If(ext.greaterThan(0.003).or(s.x.greaterThan(0.1)), () => {
            const L = texture3D(lightTex, w).level(0).toVar();
            const alb = vec3(0.30, 0.27, 0.25).mul(ks).add(vec3(0.92, 0.94, 0.97).mul(kw));
            const inS = alb.mul(U.moonCol.mul(L.x).mul(phaseM).add(U.fireCol.mul(L.y).mul(phaseF)).add(U.ambient));
            // flame: black-body glow, brightest where gas is still burning. The grid cannot hold the finest
            // wrinkles of a flame front, so the temperature is ruffled by a noise that rises with the gas.
            const em = vec3(0).toVar();
            If(s.x.greaterThan(0.2), () => {
              const pw = ro.add(dir.mul(t));
              const nz = vnoise(pw.mul(vec3(34, 19, 34)).sub(vec3(0, U.time.mul(5.5), 0))).mul(0.65).add(vnoise(pw.mul(vec3(71, 43, 71)).sub(vec3(U.time, U.time.mul(8), 0))).mul(0.35));
              const Tn = s.x.mul(nz.sub(0.5).mul(U.ruffle).add(1));
              em.assign(flameGlow(Tn).mul(U.emission).mul(s.y.mul(6).add(0.5)));
            });
            const e = exp(ext.mul(ds).negate());
            // emission and in-scatter over the step, attenuated within it
            C.addAssign(em.add(inS).mul(Tr).mul(select(ext.greaterThan(1e-3), e.oneMinus().div(max(ext, 1e-3)), ds)));
            Tr.mulAssign(e);
          });
          If(Tr.lessThan(0.01), () => { Break(); });
          t.addAssign(ds);
        });
      });
      const now = vec4(C, Tr).toVar();
      // reproject the last frame about the middle of the box and lean on it
      const tm = max(dot(vec3(0, 0.9, 0).sub(ro), dir), 0.3);
      const cp = U.prevVP.mul(vec4(ro.add(dir.mul(tm)), 1));
      const puv = cp.xy.div(cp.w).mul(vec2(0.5, -0.5)).add(0.5).toVar();
      const inside = step(0, puv.x).mul(step(puv.x, 1)).mul(step(0, puv.y)).mul(step(puv.y, 1)).mul(step(0, cp.w));
      const old = histNode.sample(puv).level(0);
      return mix(now, old, U.blend.oneMinus().mul(inside));
    })();
    this.volQuad = new THREE.QuadMesh(volMat);

    // ------------------------------------------------------------ composite
    const volNode = texture(this.volRT[0].texture);
    this.volNode = volNode;
    const compMat = new THREE.NodeMaterial(); compMat.depthTest = false; compMat.depthWrite = false; compMat.blending = THREE.NoBlending;
    compMat.fragmentNode = Fn(() => {
      const uv = screenUV, px = ivec2(screenCoordinate);
      const { dv, dir } = viewRay(uv);
      const tScene = sceneDist(px, dv).toVar();
      const ro = U.camPos;
      const hit = boxHit(ro, dir).toVar();
      const tA = hit.x, tB = min(hit.y, tScene).toVar();
      // heat haze: how much hot, clear air lies in front of the scene
      const hz = float(0).toVar();
      If(tB.greaterThan(tA), () => {
        const ds = tB.sub(tA).div(7);
        for (let i = 0; i < 7; i++) {
          const w = ro.add(dir.mul(tA.add(ds.mul(i + 0.5)))).sub(bmin).div(bsize);
          const T = scal.sample(w).level(0).x;
          hz.addAssign(smoothstep(0.015, 0.16, T).mul(ds));
        }
      });
      const hp = vec3(uv.mul(vec2(U.fullSize.x.div(U.fullSize.y), 1)).mul(34).add(vec2(0, U.time.mul(3.2))), U.time.mul(1.7));
      const off = vec2(mx_noise_float(hp), mx_noise_float(hp.add(vec3(31.7, 17.3, 5.1)))).mul(min(hz, 0.5)).mul(U.haze).mul(0.011);
      const suv = uv.add(off);
      const col = texture(sceneTex, suv).level(0).rgb.toVar();
      // do not drag things that stand in front of the hot air into the shimmer
      const tOff = sceneDist(ivec2(suv.mul(U.fullSize)), dv);
      If(tOff.lessThan(tA), () => { col.assign(textureLoad(sceneTex, px).rgb); });

      const vT = (ox, oy) => volNode.sample(uv.add(U.volTexel.mul(vec2(ox, oy)))).level(0);
      const v = vT(-0.75, -0.25).add(vT(0.25, -0.75)).add(vT(0.75, 0.25)).add(vT(-0.25, 0.75)).mul(0.25).toVar();
      col.assign(col.mul(v.a).add(v.rgb));

      // debug: a slice through the fire, facing the camera
      If(U.view.greaterThan(0.5), () => {
        const dn = dot(dir, U.sliceN);
        const ts = dot(vec3(0, 0, 0).sub(ro), U.sliceN).div(select(abs(dn).lessThan(1e-5), float(1e-5), dn)).toVar();
        const w = ro.add(dir.mul(ts)).sub(bmin).div(bsize).toVar();
        const inB = step(0, w.x).mul(step(w.x, 1)).mul(step(0, w.y)).mul(step(w.y, 1)).mul(step(0, w.z)).mul(step(w.z, 1)).mul(step(0, ts)).mul(step(ts, tScene));
        const sc = scal.sample(w).level(0), vel = texture3D(velTex, w).level(0);
        const tc = bsize.div(vec3(...fluid.N)).div(bsize);          // one cell in uvw
        const dvg = texture3D(velTex, w.add(vec3(tc.x, 0, 0))).level(0).x.sub(vel.x)
          .add(texture3D(velTex, w.add(vec3(0, tc.y, 0))).level(0).y.sub(vel.y))
          .add(texture3D(velTex, w.add(vec3(0, 0, tc.z))).level(0).z.sub(vel.z)).div(fluid.h);
        const heat = (x) => vec3(smoothstep(0.0, 0.4, x), smoothstep(0.3, 0.8, x), smoothstep(0.7, 1.3, x)).add(vec3(0, 0, smoothstep(0.0, 0.08, x).mul(smoothstep(0.3, 0.1, x)).mul(0.5)));
        const sl = vec3(0).toVar();
        sl.assign(select(U.view.lessThan(1.5), heat(sc.x).add(vec3(0, sc.y.mul(0.6), 0)),
          select(U.view.lessThan(2.5), abs(vel.xyz).mul(0.35).add(vec3(length(vel.xyz).mul(0.06))),
            select(U.view.lessThan(3.5), vec3(max(dvg, 0), abs(dvg).mul(0.25), max(dvg.negate(), 0)).mul(0.25),
              vec3(sc.z.mul(0.6), sc.z.mul(0.5).add(sc.w.mul(0.5)), sc.w.mul(0.9))))));
        const solid = texture3D(obsTex, w).level(0).x;
        sl.assign(mix(sl, vec3(0.25, 0.22, 0.2), step(0.5, solid)));
        col.assign(mix(col, sl.mul(0.9), inB.mul(0.94)));
      });
      return vec4(col, 1);
    })();
    this.compQuad = new THREE.QuadMesh(compMat);

    // ------------------------------------------------------------ output
    this.pipeline = new THREE.RenderPipeline(renderer);
    this.pipeline.outputColorTransform = false;
    const comp = texture(this.compRT.texture, screenUV);
    this.bloom = bloom(comp, 0.42, 0.62, 1.0);
    this.pipeline.outputNode = Fn(() => {
      const hdr = comp.rgb.add(this.bloom.rgb.mul(U.bloom)).mul(U.exposure);
      const c = screenUV.sub(0.5);
      const vig = smoothstep(1.05, 0.25, length(c.mul(vec2(1.05, 1.25))));
      const ldr = sRGBTransferOETF(acesFilmicToneMapping(hdr.mul(mix(0.55, 1.0, vig)), float(1)).rgb.clamp(0, 1));
      const n = interleavedGradientNoise(screenCoordinate.add(U.frame.mod(64).mul(5.3))).sub(0.5).div(255).mul(1.5);
      return vec4(ldr.add(n), 1);
    })();
    this._vp = new THREE.Matrix4(); this._m3 = new THREE.Matrix3(); this.frame = 0;
  }

  setSize(w, h) {
    this.sceneRT.setSize(w, h); this.compRT.setSize(w, h);
    const cw = Math.max(2, Math.round(w * this.volScale)), ch = Math.max(2, Math.round(h * this.volScale));
    for (const rt of this.volRT) rt.setSize(cw, ch);
    this.U.volTexel.value.set(1 / cw, 1 / ch);
    this.U.fullSize.value.set(w, h);
    this.reset = 2;
  }

  render(time) {
    const r = this.renderer, cam = this.camera, U = this.U;
    cam.updateMatrixWorld();
    U.camPos.value.copy(cam.position);
    U.camRot.value.setFromMatrix4(cam.matrixWorld);
    const tf = Math.tan(cam.fov * Math.PI / 360);
    U.tanFov.value.set(tf * cam.aspect, tf);
    U.near.value = cam.near; U.far.value = cam.far;
    U.frame.value = this.frame++; U.time.value = time;
    const blend = U.blend.value;
    if (this.reset) { U.blend.value = 1; this.reset--; }

    r.setRenderTarget(this.sceneRT); r.render(this.scene, cam);
    const dst = this.volRT[this.cur], src = this.volRT[1 - this.cur];
    this.histNode.value = src.texture;
    r.setRenderTarget(dst); this.volQuad.render(r);
    this.volNode.value = dst.texture;
    r.setRenderTarget(this.compRT); this.compQuad.render(r);
    r.setRenderTarget(null);
    this.pipeline.render();
    this.cur = 1 - this.cur;
    U.blend.value = blend;
    U.prevVP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  }
}
