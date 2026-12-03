// Planetfall: everything between the ground and the screen.
//
//   scene (terrain, sea, plants)  ->  HDR colour + reversed float depth
//   clouds                        ->  half resolution: a volume marched between two shells, lit by the
//                                     sun through the same transmittance table as the ground
//   composite                     ->  stars, sun, moons and ring behind; the atmosphere marched from the
//                                     eye to whatever the depth buffer says is there; clouds over that
//   output                        ->  bloom, exposure, tone curve, dither
//
// The sky is not a dome: every pixel, from orbit or from the grass, runs the same march.

import * as THREE from 'three/webgpu';
import {
  Fn, If, Loop, Break, hash, uniform, float, int, vec2, vec3, vec4, ivec2, texture, texture3D, textureLoad, screenUV, screenCoordinate,
  max, min, mix, exp, sqrt, pow, abs, dot, cross, length, normalize, smoothstep, clamp, floor, fract, sin, cos, select, saturate, step,
  interleavedGradientNoise, acesFilmicToneMapping, sRGBTransferOETF,
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { R, ATMO_H, CLOUD_BASE, CLOUD_TOP, RING_IN, RING_OUT } from './planet.js';
import { U, SUN, sunE, sunLight, skyIrradiance, marchAtmosphere, shellHit, rayHeight, cloudDensity, cloudDensityStaged, ringSample, ringShadow, phaseHG, texGrad, texWeather, weatherUV, PI, sst } from './atmo.js';

const NEAR = 0.1, FAR = 1e8;
export const CAMERA_NEAR = NEAR, CAMERA_FAR = FAR;

export class Post {
  constructor(renderer, scene, camera, { cloudSteps = 44, atmoSteps = 16 } = {}) {
    this.renderer = renderer; this.scene = scene; this.camera = camera;
    const mk = (type, depth) => {
      const rt = new THREE.RenderTarget(4, 4, { type, depthBuffer: depth, samples: 0 });
      rt.texture.minFilter = rt.texture.magFilter = THREE.LinearFilter; rt.texture.generateMipmaps = false;
      if (depth) { rt.depthTexture = new THREE.DepthTexture(4, 4, THREE.FloatType); rt.depthTexture.minFilter = rt.depthTexture.magFilter = THREE.NearestFilter; }
      return rt;
    };
    this.sceneRT = mk(THREE.HalfFloatType, true);
    this.cloudRT = mk(THREE.HalfFloatType, false);
    this.compRT = mk(THREE.HalfFloatType, false);
    this.cloudScale = 0.5;
    this.fullSize = uniform(new THREE.Vector2(4, 4));
    this.cloudTexel = uniform(new THREE.Vector2(0.25, 0.25));

    const depthTex = this.sceneRT.depthTexture, sceneTex = this.sceneRT.texture;

    // view ray and scene distance for a screen uv (uv: 0..1, origin top left)
    const viewRay = (uv) => {
      const ndc = uv.mul(2).sub(1);
      const dv = normalize(vec3(ndc.x.mul(U.tanFov.x), ndc.y.negate().mul(U.tanFov.y), -1));
      return { dv, dir: normalize(U.camRot.mul(dv)) };
    };
    const sceneDist = (px, dv) => {
      const d = textureLoad(depthTex, px).r;
      const viewZ = float(NEAR * FAR).div(float(NEAR - FAR).mul(d).sub(NEAR));     // reversed depth back to view z
      return { sky: d.lessThanEqual(0), t: viewZ.div(dv.z) };
    };

    // ------------------------------------------------------------ clouds
    const EXT = 0.03;
    const cloudMat = new THREE.NodeMaterial(); cloudMat.depthTest = false; cloudMat.depthWrite = false; cloudMat.blending = THREE.NoBlending;
    cloudMat.fragmentNode = Fn(() => {
      const uv = screenUV;
      const { dv, dir } = viewRay(uv);
      const sc = sceneDist(ivec2(uv.mul(this.fullSize)), dv);
      const tScene = select(sc.sky, float(1e9), sc.t).toVar();
      const h0 = U.camAlt, mu = dot(dir, U.camUp).toVar();
      const outer = shellHit(h0, mu, float(CLOUD_TOP)).toVar(), inner = shellHit(h0, mu, float(CLOUD_BASE)).toVar();
      const tA = float(0).toVar(), tB = float(-1).toVar();
      If(h0.greaterThan(CLOUD_TOP), () => {
        If(outer.z.greaterThan(0).and(outer.x.greaterThan(0)), () => {
          tA.assign(outer.x);
          tB.assign(select(inner.z.greaterThan(0), inner.x, outer.y));
        });
      }).ElseIf(h0.greaterThan(CLOUD_BASE), () => {
        tB.assign(select(inner.z.greaterThan(0).and(inner.x.greaterThan(0)), inner.x, outer.y));
      }).Else(() => {
        tA.assign(inner.y); tB.assign(outer.y);
      });
      tB.assign(min(min(tB, tScene), tA.add(260000)));
      const C = vec3(0).toVar(), Tc = float(1).toVar(), tAcc = float(0).toVar(), wAcc = float(0).toVar();
      If(tB.greaterThan(tA).and(U.cloudsOn.greaterThan(0.5)), () => {
        const len = tB.sub(tA).toVar();
        const jit = hash(floor(screenCoordinate.x).add(floor(screenCoordinate.y).mul(4099))).toVar();   // white, not patterned: the composite's four taps average it away
        const cosS = dot(dir, U.sunDir).toVar();
        const phase = mix(phaseHG(cosS, 0.82), phaseHG(cosS, -0.25), 0.5).add(phaseHG(cosS, 0.3).mul(0.6)).mul(PI).toVar();
        // long grazing paths get their samples packed towards the eye
        const pw_ = select(len.greaterThan(20000), float(1.7), float(1.0)).toVar();
        const prev = float(0).toVar();
        Loop({ start: int(0), end: int(U.cloudN), type: 'int', condition: '<' }, ({ i }) => {
          const x1 = pow(float(i).add(1).div(U.cloudN), pw_).toVar();
          const ds = x1.sub(prev).mul(len).toVar();
          const t = tA.add(mix(prev, x1, jit).mul(len)).toVar();
          prev.assign(x1);
          const alt = rayHeight(h0, mu, t).toVar();
          const hf = alt.sub(CLOUD_BASE).div(CLOUD_TOP - CLOUD_BASE).toVar();
          const rel = dir.mul(t).toVar();
          const pA = U.camPos.add(rel).toVar(), dirU = normalize(pA).toVar();
          const pw = U.camMod32k.add(rel).toVar();
          const d = cloudDensityStaged(pw, dirU, hf, t.lessThan(45000));
          If(d.greaterThan(0.002), () => {
            const mus = dot(dirU, U.sunDir).toVar();
            // towards the sun: four widening steps
            const od = float(0).toVar();
            Loop({ start: int(0), end: int(U.lightN), type: 'int', condition: '<', name: 'k' }, ({ k }) => {
              const s = U.lightBase.mul(pow(U.lightRatio, float(k))).toVar();
              const q = pw.add(U.sunDir.mul(s));
              const hq = hf.add(mus.mul(s).div(CLOUD_TOP - CLOUD_BASE));
              od.addAssign(cloudDensityStaged(q, normalize(pA.add(U.sunDir.mul(s))), hq, null).mul(s.mul(0.9)));
            });
            od.mulAssign(EXT);
            const beer = max(exp(od.negate()), exp(od.mul(-0.22)).mul(0.6));
            const sun = sunLight(alt, mus).mul(sunE).mul(ringShadow(pA));
            const amb = skyIrradiance(mus).mul(hf.mul(0.55).add(0.45)).mul(0.36);
            const powder = float(1).sub(exp(d.mul(-6)).mul(0.5));
            const S = sun.mul(beer).mul(phase).mul(powder).mul(1.45).add(amb).add(vec3(0.004, 0.005, 0.008));
            const ext = d.mul(EXT);
            const e = exp(ext.mul(ds).negate());
            const w = Tc.mul(e.oneMinus());
            C.addAssign(S.mul(w));
            tAcc.addAssign(w.mul(t)); wAcc.addAssign(w);
            Tc.mulAssign(e);
          });
          If(Tc.lessThan(0.02), () => { Break(); });
        });
      });
      const alpha = Tc.oneMinus().toVar();
      const out = vec4(0).toVar();
      If(alpha.greaterThan(0.001), () => {
        // air between the eye and the cloud
        const tc = tAcc.div(max(wAcc, 1e-5));
        const sh = shellHit(h0, mu, float(ATMO_H));
        const a0 = max(sh.x, 0);
        const { L, T } = marchAtmosphere({ h0, mu, dir, t0: a0, t1: max(tc, a0), steps: 6, jitter: float(0.5), power: float(1) });
        out.assign(vec4(C.mul(T).add(L.mul(alpha)), alpha));
      });
      return out;
    })();
    this.cloudQuad = new THREE.QuadMesh(cloudMat);

    // ------------------------------------------------------------ composite
    const h3 = (c) => fract(sin(dot(c, vec3(127.1, 311.7, 74.7))).mul(43758.5453));
    const stars = (d) => {
      const col = vec3(0).toVar();
      for (const [n, k] of [[70, 1.0], [150, 0.5]]) {
        const p = d.mul(n), c = floor(p);
        const o = vec3(h3(c), h3(c.add(17.3)), h3(c.add(41.9)));
        const r = length(p.sub(c).sub(o.mul(0.6).add(0.2)));
        const b = pow(h3(c.add(7.7)), 9).mul(k);
        const tint = mix(vec3(1.0, 0.82, 0.62), vec3(0.68, 0.82, 1.0), h3(c.add(3.1)));
        col.addAssign(tint.mul(b).mul(sst(0.11, 0.0, r)).mul(14));
      }
      // a faint river of unresolved stars
      const band = exp(pow(dot(d, normalize(vec3(0.35, 0.8, -0.48))), 2).mul(-14));
      const neb = texture3D(texGrad, d.mul(1.7)).level(0).a;
      col.addAssign(vec3(0.55, 0.62, 0.85).mul(band.mul(neb.mul(neb)).mul(0.06)));
      return col;
    };
    const moon = (dir, m, ang, tint) => {
      const c = dot(dir, m), disc = c.mul(c).sub(1 - ang * ang);
      const t = c.sub(sqrt(max(disc, 0)));
      const n = normalize(dir.mul(t).sub(m));
      const cr = texture3D(texGrad, n.mul(0.9)).level(0), cr2 = texture3D(texGrad, n.mul(3.1).add(0.3)).level(0);
      const nn = normalize(n.add(cr.rgb.sub(0.5).mul(0.55)).add(cr2.rgb.sub(0.5).mul(0.3)));
      const alb = tint.mul(cr.a.mul(0.5).add(0.3).add(cr2.a.mul(0.25)));
      const lit = max(dot(nn, U.sunDir), 0);
      return vec4(alb.mul(sunE).mul(lit).mul(1 / PI), sst(0, ang * ang * 0.08, disc).mul(step(0, c)));
    };

    const compMat = new THREE.NodeMaterial(); compMat.depthTest = false; compMat.depthWrite = false; compMat.blending = THREE.NoBlending;
    compMat.fragmentNode = Fn(() => {
      const uv = screenUV, px = ivec2(screenCoordinate);
      const { dv, dir } = viewRay(uv);
      const sc = sceneDist(px, dv);
      const h0 = U.camAlt, mu = dot(dir, U.camUp).toVar();
      const col = textureLoad(sceneTex, px).rgb.toVar();
      const sh = shellHit(h0, mu, float(ATMO_H)).toVar();
      const t0 = max(sh.x, 0).toVar();
      const t1 = select(sc.sky, sh.y, min(sc.t, sh.y)).toVar();

      // the ring: one plane, hit analytically
      const tR = U.camPos.y.negate().div(select(abs(dir.y).lessThan(1e-6), float(1e-6), dir.y)).toVar();
      const q = U.camPos.add(dir.mul(tR)).toVar();
      const rs = ringSample(length(q)).toVar();
      const qb = dot(q, U.sunDir);
      const inShadow = select(qb.lessThan(0), sst(R * 0.992, R * 1.03, length(q.sub(U.sunDir.mul(qb)))), float(1));
      const cosS = dot(dir, U.sunDir).toVar();
      const ringLit = rs.rgb.mul(sunE).mul(inShadow).mul(float(0.055).add(phaseHG(cosS, 0.6).mul(0.5)));
      const ringA = rs.a.mul(step(0, tR)).toVar();
      const atmHit = sh.z.greaterThan(0).and(sh.y.greaterThan(0));
      const tNear = select(sc.sky, select(atmHit, t0, float(1e30)), min(sc.t, t0));
      const ringFront = select(tR.greaterThan(0).and(tR.lessThan(tNear)), float(1), float(0)).toVar();

      const aL = vec3(0).toVar(), aT = vec3(1).toVar();
      If(sh.z.greaterThan(0).and(t1.greaterThan(t0)), () => {
        const jit = interleavedGradientNoise(screenCoordinate).sub(0.5).mul(0.3).add(0.5);          // the air is smooth: a little dither is enough
        const { L, T } = marchAtmosphere({ h0, mu, dir, t0, t1, steps: atmoSteps, jitter: jit, power: U.marchPow });
        aL.assign(L); aT.assign(T);
      });

      If(sc.sky, () => {
        const ds = normalize(U.skyRot.mul(dir));
        // the eye, stopped down for a lit sky, loses the stars
        const bg = stars(ds).mul(exp(dot(aL, vec3(0.3, 0.5, 0.2)).mul(U.exposure).mul(-130))).toVar();
        // the sun, with a darkened limb
        const sa = SUN.angle;
        const sd = sst(Math.cos(sa), Math.cos(sa * 0.82), cosS);
        bg.addAssign(sunE.mul(sd).mul(float(60).mul(mix(0.55, 1.0, sst(Math.cos(sa), 1, cosS)))));
        const m1 = moon(dir, U.moon1, 0.021, vec3(0.62, 0.6, 0.57)), m2 = moon(dir, U.moon2, 0.0085, vec3(0.75, 0.52, 0.42));
        bg.assign(mix(bg, m1.rgb, m1.a)); bg.assign(mix(bg, m2.rgb, m2.a));
        bg.assign(mix(bg, ringLit, ringA.mul(ringFront.oneMinus())));
        col.assign(bg);
      });
      col.assign(col.mul(aT).add(aL));

      // four taps a texel apart: the clouds are marched at half size with a dithered start, and this takes the grain out
      const cT = (ox, oy) => texture(this.cloudRT.texture, uv.add(this.cloudTexel.mul(vec2(ox, oy)))).level(0);
      const cl = cT(-0.75, -0.25).add(cT(0.25, -0.75)).add(cT(0.75, 0.25)).add(cT(-0.25, 0.75)).mul(0.25).toVar();
      col.assign(col.mul(cl.a.oneMinus()).add(cl.rgb));
      col.assign(mix(col, ringLit, ringA.mul(ringFront)));
      if (U.dbg) [null, aT, aL, vec3(sc.t.div(1e6)), vec3(t0.div(1e6), t1.div(1e6), sh.z.sign()), dir.mul(0.5).add(0.5), vec3(ringA, ringFront, tR.div(1e7)), ringLit, textureLoad(sceneTex, px).rgb, cl.rgb].forEach((v, i) => { if (v) col.assign(select(U.dbg.equal(i + 10), v, col)); });
      return vec4(col, 1);
    })();
    this.compQuad = new THREE.QuadMesh(compMat);

    // ------------------------------------------------------------ output
    this.pipeline = new THREE.RenderPipeline(renderer);
    this.pipeline.outputColorTransform = false;
    const comp = texture(this.compRT.texture, screenUV);
    this.bloom = bloom(comp, 0.32, 0.55, 3.0);
    const view = new URLSearchParams(location.search).get('view');          // ?view=scene|cloud for looking at one stage
    this.pipeline.outputNode = Fn(() => {
      const hdr = (view === 'scene' ? texture(sceneTex, screenUV).rgb : view === 'cloud' ? texture(this.cloudRT.texture, screenUV).rgb : comp.rgb.add(this.bloom.rgb)).mul(U.exposure);
      const ldr = sRGBTransferOETF(acesFilmicToneMapping(hdr, float(1)).rgb.clamp(0, 1));
      const n = interleavedGradientNoise(screenCoordinate.add(U.time.mul(60).mod(64))).sub(0.5).div(255);
      return vec4(ldr.add(n), 1);
    })();
  }

  setSize(w, h) {
    this.sceneRT.setSize(w, h); this.compRT.setSize(w, h);
    const cw = Math.max(2, Math.round(w * this.cloudScale)), chh = Math.max(2, Math.round(h * this.cloudScale));
    this.cloudRT.setSize(cw, chh); this.cloudTexel.value.set(1 / cw, 1 / chh);
    this.fullSize.value.set(w, h);
  }

  render() {
    const r = this.renderer;
    r.setRenderTarget(this.sceneRT); r.render(this.scene, this.camera);
    r.setRenderTarget(this.cloudRT); this.cloudQuad.render(r);
    r.setRenderTarget(this.compRT); this.compQuad.render(r);
    r.setRenderTarget(null);
    this.pipeline.render();
  }
}
