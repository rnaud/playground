// Burrow: from the lit scene to the screen.
//
//   scene       -> HDR colour + depth
//   volumetrics -> half resolution: march from the eye to the scene depth; at every step ask the sun's shadow map
//                  and the lamp's whether light reaches that point, and the light volume how enclosed (dusty) and
//                  how crystal-lit the air is. Sun pouring down a dug shaft becomes a beam.
//   composite   -> sky behind, distance haze outdoors, the volumetrics over the top
//   output      -> bloom, exposure, tone curve, a little vignette and dither
import * as THREE from 'three/webgpu';
import {
  Fn, If, Loop, uniform, float, int, vec2, vec3, vec4, ivec2, texture, texture3D, textureLoad, screenUV, screenCoordinate,
  max, min, mix, exp, pow, abs, dot, length, normalize, smoothstep, clamp, floor, fract, sin, select,
  interleavedGradientNoise, acesFilmicToneMapping, sRGBTransferOETF,
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { U } from './env.js';
import { noiseTex } from './world.js';
import { sampleLight, sunShadow, lampLight } from './light.js';
import { LAMP_I } from './materials.js';

const hg = (c, g) => float(1 - g * g).div(pow(float(1 + g * g).sub(c.mul(2 * g)), 1.5)).mul(1 / (4 * Math.PI));

// the sky in a direction
export const skyColor = (dir) => {
  const y = dir.y;
  const up = pow(float(1).sub(y.max(0)), 2.6);
  const col = mix(U.skyZenith, U.skyHorizon, up).toVar();
  const cs = dot(dir, U.sunDir).max(0);
  const day = float(1).sub(U.night);
  col.addAssign(U.sunColor.mul(pow(cs, 6).mul(0.035).add(pow(cs, 60).mul(0.12))).mul(day.mul(0.9).add(0.1)));
  // clouds: two slices of the noise on a plane overhead, drifting
  const q = dir.xz.div(y.max(0.02).add(0.1));
  const n = texture3D(noiseTex, vec3(q.mul(0.11).add(U.wind.mul(U.time.mul(0.0016))), U.time.mul(0.0011))).level(0);
  const n2 = texture3D(noiseTex, vec3(q.mul(0.37).add(U.wind.mul(U.time.mul(0.0031))), 0.4)).level(0);
  const cover = smoothstep(0.54, 0.74, n.r.mul(0.62).add(n2.g.mul(0.22)).add(n.b.mul(0.16))).mul(smoothstep(0.0, 0.2, y));
  const cloudLit = U.sunColor.mul(0.11).mul(n2.a.mul(0.5).add(0.6)).add(U.skyZenith.mul(0.6)).add(U.skyHorizon.mul(0.35));
  col.assign(mix(col, cloudLit, cover.mul(0.85)));
  // sun or moon
  const disc = smoothstep(0.99945, 0.99975, dot(dir, U.sunDir));
  col.addAssign(U.sunColor.mul(disc).mul(mix(float(9), float(0.9), U.night)).mul(cover.oneMinus()));
  // stars
  const sp = dir.mul(160), sc = floor(sp);
  const sh = fract(sin(dot(sc, vec3(127.1, 311.7, 74.7))).mul(43758.5453));
  const star = smoothstep(0.3, 0.0, length(sp.sub(sc).sub(0.5))).mul(pow(sh, 70)).mul(10);
  col.addAssign(vec3(0.8, 0.9, 1.0).mul(star).mul(U.night).mul(cover.oneMinus()).mul(smoothstep(0, 0.2, y)));
  // below the horizon: haze
  return mix(col, U.skyHorizon.mul(0.82), smoothstep(0.0, -0.12, y));
};

export class Post {
  constructor(renderer, scene, camera, { steps = 30 } = {}) {
    this.renderer = renderer; this.scene = scene; this.camera = camera;
    const mk = (depth) => {
      const rt = new THREE.RenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: depth, samples: 0 });
      rt.texture.minFilter = rt.texture.magFilter = THREE.LinearFilter; rt.texture.generateMipmaps = false;
      if (depth) { rt.depthTexture = new THREE.DepthTexture(4, 4, THREE.FloatType); rt.depthTexture.minFilter = rt.depthTexture.magFilter = THREE.NearestFilter; }
      return rt;
    };
    this.sceneRT = mk(true); this.volRT = mk(false); this.compRT = mk(false);
    this.volScale = 0.5;
    this.fullSize = uniform(new THREE.Vector2(4, 4)); this.volTexel = uniform(new THREE.Vector2(0.25, 0.25));
    this.outdoor = uniform(1); this.steps = uniform(steps); this.underwater = uniform(0);
    const depthTex = this.sceneRT.depthTexture, sceneTex = this.sceneRT.texture;

    const viewRay = (uv) => {
      const ndc = uv.mul(2).sub(1);
      const dv = normalize(vec3(ndc.x.mul(U.tanFov.x), ndc.y.negate().mul(U.tanFov.y), -1));
      return { dv, dir: normalize(U.camRot.mul(dv)) };
    };
    const sceneDist = (px, dv) => {
      const d = textureLoad(depthTex, px).r;
      const viewZ = U.near.mul(U.far).div(U.far.sub(U.near).mul(d).sub(U.far));
      return { sky: d.greaterThanEqual(1), t: viewZ.div(dv.z) };
    };

    // ------------------------------------------------------------ volumetrics
    const volMat = new THREE.NodeMaterial(); volMat.depthTest = false; volMat.depthWrite = false; volMat.blending = THREE.NoBlending;
    volMat.fragmentNode = Fn(() => {
      const uv = screenUV;
      const { dv, dir } = viewRay(uv);
      const sc = sceneDist(ivec2(uv.mul(this.fullSize)), dv);
      const tMax = min(select(sc.sky, float(400), sc.t), 120).toVar();
      const jit = interleavedGradientNoise(screenCoordinate).toVar();
      const cs = dot(dir, U.sunDir);
      const phase = mix(hg(cs, 0.72), hg(cs, -0.2), 0.35).mul(4 * Math.PI).mul(0.55).toVar();
      const acc = vec3(0).toVar(), T = float(1).toVar(), prev = float(0).toVar();
      const N = this.steps;
      Loop({ start: int(0), end: int(N), type: 'int', condition: '<' }, ({ i }) => {
        const x1 = pow(float(i).add(1).div(N), 1.7).toVar();
        const ds = x1.sub(prev).mul(tMax).toVar();
        const t = mix(prev, x1, jit).mul(tMax).toVar();
        prev.assign(x1);
        const p = U.camPos.add(dir.mul(t)).toVar();
        const lv = sampleLight(p).toVar();
        const encl = float(1).sub(lv.a);
        const dens = float(0.00045).add(encl.mul(encl).mul(0.022)).mul(U.dust).toVar();
        const vis = sunShadow(p, vec3(0), lv.a, false);
        const lamp = lampLight(p, vec3(0), false);
        const S = U.sunColor.mul(vis.mul(phase))
          .add(U.lampColor.mul(lamp.amount.mul(LAMP_I * 0.16)))
          .add(lv.rgb.mul(0.14))
          .add(U.ambient.mul(lv.a.mul(0.5)));
        acc.addAssign(S.mul(dens.mul(ds)).mul(T));
        T.mulAssign(exp(dens.mul(ds).mul(-0.75)));
      });
      return vec4(acc, T);
    })();
    this.volQuad = new THREE.QuadMesh(volMat);

    // ------------------------------------------------------------ composite
    const compMat = new THREE.NodeMaterial(); compMat.depthTest = false; compMat.depthWrite = false; compMat.blending = THREE.NoBlending;
    compMat.fragmentNode = Fn(() => {
      const uv = screenUV, px = ivec2(screenCoordinate);
      const { dv, dir } = viewRay(uv);
      const sc = sceneDist(px, dv);
      const col = textureLoad(sceneTex, px).rgb.toVar();
      If(sc.sky, () => { col.assign(skyColor(dir)); }).Else(() => {
        const flat = normalize(vec3(dir.x, 0.02, dir.z));
        const fog = float(1).sub(exp(sc.t.mul(U.fogDensity).negate())).mul(this.outdoor);
        col.assign(mix(col, skyColor(flat), fog));
      });
      const vT = (ox, oy) => texture(this.volRT.texture, uv.add(this.volTexel.mul(vec2(ox, oy)))).level(0);
      const v = vT(-0.75, -0.25).add(vT(0.25, -0.75)).add(vT(0.75, 0.25)).add(vT(-0.25, 0.75)).mul(0.25);
      col.assign(col.mul(v.a).add(v.rgb));
      // under water: everything goes green and close
      const uw = this.underwater;
      const wd = select(sc.sky, float(60), sc.t);
      col.assign(mix(col, col.mul(vec3(0.25, 0.6, 0.6)).mul(exp(wd.mul(-0.09))).add(vec3(0.004, 0.03, 0.035)), uw));
      return vec4(col, 1);
    })();
    this.compQuad = new THREE.QuadMesh(compMat);

    // ------------------------------------------------------------ output
    this.pipeline = new THREE.RenderPipeline(renderer);
    this.pipeline.outputColorTransform = false;
    const comp = texture(this.compRT.texture, screenUV);
    this.bloom = bloom(comp, 0.42, 0.6, 1.15);
    this.pipeline.outputNode = Fn(() => {
      const hdr = comp.rgb.add(this.bloom.rgb).mul(U.exposure);
      const ldr = sRGBTransferOETF(acesFilmicToneMapping(hdr, float(1)).rgb.clamp(0, 1)).toVar();
      const q = screenUV.sub(0.5);
      ldr.mulAssign(float(1).sub(dot(q, q).mul(0.55)));
      const n = interleavedGradientNoise(screenCoordinate.add(U.time.mul(60).mod(64))).sub(0.5).div(255);
      return vec4(ldr.add(n), 1);
    })();
  }

  setSize(w, h) {
    this.sceneRT.setSize(w, h); this.compRT.setSize(w, h);
    const vw = Math.max(2, Math.round(w * this.volScale)), vh = Math.max(2, Math.round(h * this.volScale));
    this.volRT.setSize(vw, vh); this.volTexel.value.set(1 / vw, 1 / vh);
    this.fullSize.value.set(w, h);
  }

  render() {
    const r = this.renderer, cam = this.camera;
    U.camPos.value.copy(cam.position); U.camRot.value.setFromMatrix4(cam.matrixWorld);
    const t = Math.tan(cam.fov * Math.PI / 360); U.tanFov.value.set(t * cam.aspect, t);
    U.near.value = cam.near; U.far.value = cam.far;
    r.setRenderTarget(this.sceneRT); r.render(this.scene, cam);
    r.setRenderTarget(this.volRT); this.volQuad.render(r);
    r.setRenderTarget(this.compRT); this.compQuad.render(r);
    r.setRenderTarget(null);
    this.pipeline.render();
  }
}
