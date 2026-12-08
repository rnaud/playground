// Undermine: from the lit scene to the screen.
//   scene  -> HDR colour + depth
//   dust   -> half resolution: march from the eye to the scene depth, gathering the helmet lamp (through its shadow
//             map, so the beam is cut by the tunnel walls) and the small lights, scattered by dust that thickens
//             after every pick stroke and settles again
//   comp   -> night sky behind the street, the dust over the top, murk under water
//   output -> bloom, exposure, filmic curve, a red edge while a guard is listening, vignette and grain
import * as THREE from 'three/webgpu';
import {
  Fn, If, Loop, uniform, float, int, vec2, vec3, vec4, ivec2, texture, texture3D, textureLoad, screenUV, screenCoordinate,
  max, min, mix, exp, pow, dot, length, normalize, smoothstep, floor, fract, sin, select,
  interleavedGradientNoise, acesFilmicToneMapping, sRGBTransferOETF,
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { U } from './env.js';
import { noiseTex, sampleVol } from './world.js';
import { lampLight, smallLights } from './light.js';

export const skyColor = (dir) => {
  const y = dir.y;
  const col = mix(U.skyTop, U.skyLow, pow(float(1).sub(y.max(0)), 3)).toVar();
  // the town's glow low down, the dawn coming up behind it
  col.addAssign(vec3(0.05, 0.028, 0.012).mul(pow(float(1).sub(y.max(0)), 8)));
  col.assign(mix(col, mix(vec3(0.55, 0.42, 0.45), vec3(0.18, 0.28, 0.5), smoothstep(0, 0.5, y)), U.dawn.mul(0.8)));
  const cs = dot(dir, U.moonDir);
  col.addAssign(vec3(0.75, 0.82, 1).mul(smoothstep(0.99955, 0.9998, cs).mul(3)).add(vec3(0.05, 0.06, 0.09).mul(pow(cs.max(0), 40))));
  const sp = dir.mul(170), sc = floor(sp);
  const sh = fract(sin(dot(sc, vec3(127.1, 311.7, 74.7))).mul(43758.5453));
  const star = smoothstep(0.32, 0.0, length(sp.sub(sc).sub(0.5))).mul(pow(sh, 60)).mul(6).mul(U.dawn.oneMinus());
  col.addAssign(vec3(0.8, 0.85, 1.0).mul(star).mul(smoothstep(0, 0.15, y)));
  // thin cloud
  const q = dir.xz.div(y.max(0.03).add(0.12));
  const n = texture3D(noiseTex, vec3(q.mul(0.09).add(vec2(U.time.mul(0.002), 0)), 0.3)).level(0);
  col.assign(mix(col, vec3(0.04, 0.035, 0.05).add(U.dawn.mul(0.25)), smoothstep(0.5, 0.75, n.r).mul(smoothstep(0.0, 0.25, y)).mul(0.7)));
  return col;
};

export class Post {
  constructor(renderer, scene, camera, { steps = 18 } = {}) {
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
    this.steps = uniform(steps);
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

    const volMat = new THREE.NodeMaterial(); volMat.depthTest = false; volMat.depthWrite = false; volMat.blending = THREE.NoBlending;
    volMat.fragmentNode = Fn(() => {
      const uv = screenUV;
      const { dv, dir } = viewRay(uv);
      const sc = sceneDist(ivec2(uv.mul(this.fullSize)), dv);
      const tMax = min(select(sc.sky, float(60), sc.t), 36).toVar();
      const jit = interleavedGradientNoise(screenCoordinate).toVar();
      const acc = vec3(0).toVar(), T = float(1).toVar(), prev = float(0).toVar();
      const N = this.steps;
      Loop({ start: int(0), end: int(N), type: 'int', condition: '<' }, ({ i }) => {
        const x1 = pow(float(i).add(1).div(N), 1.5).toVar();
        const ds = x1.sub(prev).mul(tMax).toVar();
        const t = mix(prev, x1, jit).mul(tMax).toVar();
        prev.assign(x1);
        const p = U.camPos.add(dir.mul(t)).toVar();
        const under = smoothstep(0.2, -0.8, p.y);
        const puff = texture3D(noiseTex, p.mul(0.35).add(vec3(0, U.time.mul(-0.03), U.time.mul(0.01)))).level(0).r;
        const dens = mix(float(0.0035), float(0.003).add(float(0.007).mul(U.dust)), under).mul(puff.mul(1.2).add(0.4)).toVar();
        const lamp = lampLight(p, vec3(0), false);
        const S = U.lampColor.mul(lamp.amount.mul(U.lampPower).mul(0.4)).add(smallLights(p, vec3(0), false).mul(0.35));
        acc.addAssign(S.mul(dens.mul(ds)).mul(T));
        T.mulAssign(exp(dens.mul(ds).mul(-0.6)));
      });
      return vec4(acc, T);
    })();
    this.volQuad = new THREE.QuadMesh(volMat);

    const compMat = new THREE.NodeMaterial(); compMat.depthTest = false; compMat.depthWrite = false; compMat.blending = THREE.NoBlending;
    compMat.fragmentNode = Fn(() => {
      const uv = screenUV, px = ivec2(screenCoordinate);
      const { dv, dir } = viewRay(uv);
      const sc = sceneDist(px, dv);
      const col = textureLoad(sceneTex, px).rgb.toVar();
      If(sc.sky, () => { col.assign(select(U.camPos.y.lessThan(-0.3).and(U.xray.lessThan(0.5)), vec3(0), skyColor(dir))); });
      const vT = (ox, oy) => texture(this.volRT.texture, uv.add(this.volTexel.mul(vec2(ox, oy)))).level(0);
      const v = vT(-0.75, -0.25).add(vT(0.25, -0.75)).add(vT(0.75, 0.25)).add(vT(-0.25, 0.75)).mul(0.25);
      col.assign(col.mul(v.a).add(v.rgb));
      const wd = select(sc.sky, float(30), sc.t);
      col.assign(mix(col, col.mul(vec3(0.3, 0.55, 0.5)).mul(exp(wd.mul(-0.35))).add(vec3(0.003, 0.012, 0.012)), U.underwater));
      return vec4(col, 1);
    })();
    this.compQuad = new THREE.QuadMesh(compMat);

    this.pipeline = new THREE.RenderPipeline(renderer);
    this.pipeline.outputColorTransform = false;
    const comp = texture(this.compRT.texture, screenUV);
    this.bloom = bloom(comp, 0.35, 0.5, 1.4);
    this.pipeline.outputNode = Fn(() => {
      const hdr = comp.rgb.add(this.bloom.rgb).mul(U.exposure);
      const ldr = sRGBTransferOETF(acesFilmicToneMapping(hdr, float(1)).rgb.clamp(0, 1)).toVar();
      const q = screenUV.sub(0.5);
      const r2 = dot(q, q);
      ldr.mulAssign(float(1).sub(r2.mul(0.9)));
      // a guard listening: the edges of the picture go red and pulse
      const pulse = sin(U.time.mul(7)).mul(0.25).add(0.75);
      ldr.assign(mix(ldr, vec3(0.75, 0.06, 0.04), smoothstep(0.08, 0.32, r2).mul(U.alarm).mul(pulse).mul(0.55)));
      ldr.assign(mix(ldr, vec3(0.5, 0.35, 0.2), U.hurt.mul(0.5)));
      const n = interleavedGradientNoise(screenCoordinate.add(U.time.mul(60).mod(64))).sub(0.5).mul(0.025);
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
void max; void sampleVol;
