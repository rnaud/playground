// Undermine: the miner's lamp, the one light that casts shadows. A 1024^2 perspective shadow map from the
// helmet, re-rendered every frame from the live chunk meshes and the props, and read by every material and by
// the dust in the air. Everything else (street lamps, the cellar bulb, prop lanterns) is a small unshadowed
// light whose occlusion is estimated by stepping through the density volume.
import * as THREE from 'three/webgpu';
import { Fn, If, Loop, float, int, vec2, vec3, vec4, ivec2, textureLoad, select, clamp, mix, smoothstep, length, floor, fract, dot, max, normalize } from 'three/tsl';
import { U, MAX_LIGHTS } from './env.js';
import { sampleVol } from './world.js';

const LAMP_SIZE = 1024;
const mkShadow = (size) => { const rt = new THREE.RenderTarget(size, size, { depthBuffer: true, samples: 0 }); rt.depthTexture = new THREE.DepthTexture(size, size); rt.depthTexture.minFilter = rt.depthTexture.magFilter = THREE.NearestFilter; return rt; };
export const lampRT = mkShadow(LAMP_SIZE);

const pcf = (depthTex, size, uv, z) => {
  const tc = uv.mul(size).sub(0.5), b = floor(tc), f = fract(tc), bi = ivec2(b);
  const s = (ox, oy) => select(textureLoad(depthTex, clamp(bi.add(ivec2(ox, oy)), ivec2(0), ivec2(size - 1))).r.greaterThanEqual(z), float(1), float(0));
  return mix(mix(s(0, 0), s(1, 0), f.x), mix(s(0, 1), s(1, 1), f.x), f.y);
};

// light from the helmet arriving at p: direction to the lamp, and the amount (cone, falloff, shadow)
export const lampLight = (p, n, soft = true) => {
  const toL = U.lampPos.sub(p), d = length(toL).max(0.05), l = toL.div(d);
  const cosA = dot(l.negate(), U.lampDir);
  const cone = smoothstep(U.lampCone, U.lampCone.add(0.16), cosA).mul(0.85).add(smoothstep(U.lampCone.sub(0.25), U.lampCone, cosA).mul(0.15));
  const att = float(1).div(d.mul(d).mul(0.07).add(1)).mul(smoothstep(U.lampRange, U.lampRange.mul(0.6), d));
  const c = U.lampVP.mul(vec4(p.add(n.mul(0.05)), 1));
  const ndc = c.xyz.div(c.w.max(1e-4));
  const uv = vec2(ndc.x.mul(0.5).add(0.5), ndc.y.mul(-0.5).add(0.5));
  const z = ndc.z.sub(0.0004);
  const inside = select(c.w.greaterThan(0).and(uv.x.greaterThan(0)).and(uv.x.lessThan(1)).and(uv.y.greaterThan(0)).and(uv.y.lessThan(1)), float(1), float(0));
  const sh = soft ? pcf(lampRT.depthTexture, LAMP_SIZE, uv, z)
    : select(textureLoad(lampRT.depthTexture, clamp(ivec2(uv.mul(LAMP_SIZE)), ivec2(0), ivec2(LAMP_SIZE - 1))).r.greaterThanEqual(z), float(1), float(0));
  return { l, amount: cone.mul(att).mul(sh).mul(inside).mul(U.lampOn), d };
};

// the small lights: sum of what reaches p (n may be zero for the air). occl: step through the ground to the light
export const smallLights = (p, n, occl = true) => {
  const sum = vec3(0).toVar();
  Loop({ start: int(0), end: int(MAX_LIGHTS), type: 'int', condition: '<' }, ({ i }) => {
    const lp = U.lightPos.element(i), lc = U.lightCol.element(i);
    const toL = lp.xyz.sub(p).toVar(), d = length(toL).max(0.05).toVar();
    If(d.lessThan(lp.w), () => {
      const fall = smoothstep(lp.w, lp.w.mul(0.2), d).toVar();
      const l = toL.div(d).toVar();
      const vis = float(1).toVar();
      if (occl) {
        // three samples of the ground between here and the light
        const q0 = p.add(n.mul(0.3)).toVar();
        vis.assign(float(1).sub(smoothstep(0.5, 0.75, sampleVol(q0.add(l.mul(d.mul(0.3)))).r))
          .mul(float(1).sub(smoothstep(0.5, 0.75, sampleVol(q0.add(l.mul(d.mul(0.55)))).r)))
          .mul(float(1).sub(smoothstep(0.5, 0.75, sampleVol(q0.add(l.mul(d.mul(0.8)))).r))));
      }
      const ndl = select(dot(n, n).greaterThan(0.5), dot(n, l).mul(0.8).add(0.2).max(0), float(1));
      sum.addAssign(lc.rgb.mul(fall.mul(fall)).mul(vis).mul(ndl).div(d.mul(d).mul(0.25).add(1)));
    });
  });
  return sum;
};

export class Lighting {
  constructor(renderer) {
    this.renderer = renderer;
    this.lampCam = new THREE.PerspectiveCamera(95, 1, 0.12, 40);
    this.lampCam.coordinateSystem = THREE.WebGPUCoordinateSystem; this.lampCam.updateProjectionMatrix();
    this.lampCam.layers.set(1);
    this.depthMat = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    this.depthMat.colorNode = vec4(0, 0, 0, 1);
    this._v = new THREE.Vector3();
  }
  shadows(scene, lampPos, lampDir) {
    const r = this.renderer, lc = this.lampCam;
    lc.position.copy(lampPos); lc.up.set(0, 1, 0); if (Math.abs(lampDir.y) > 0.97) lc.up.set(1, 0, 0);
    lc.lookAt(this._v.copy(lampPos).add(lampDir)); lc.updateMatrixWorld(); lc.matrixWorldInverse.copy(lc.matrixWorld).invert();
    U.lampVP.value.multiplyMatrices(lc.projectionMatrix, lc.matrixWorldInverse);
    U.lampPos.value.copy(lampPos); U.lampDir.value.copy(lampDir);
    if (U.lampOn.value < 0.01) return;
    const prev = scene.overrideMaterial, bg = scene.background;
    scene.overrideMaterial = this.depthMat; scene.background = null;
    r.setRenderTarget(lampRT); r.render(scene, lc);
    r.setRenderTarget(null);
    scene.overrideMaterial = prev; scene.background = bg;
  }
}
void normalize; void max;
