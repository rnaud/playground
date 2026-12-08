// Festival: the few numbers every material shares: the colour of the night, the haze, the flash of a
// firework, and how to look up the light field for a place in the town.

import * as THREE from 'three/webgpu';
import { uniform, texture, mix, exp, vec2, vec3, float, max, dot, normalize, length, clamp } from 'three/tsl';
import { HALF } from './town.js';

export const env = {
  ambSky: uniform(new THREE.Color(0.02, 0.03, 0.06)), ambGnd: uniform(new THREE.Color(0.012, 0.01, 0.012)),
  fogCol: uniform(new THREE.Color(0.03, 0.03, 0.06)), fogK: uniform(0.0035),
  flash: uniform(new THREE.Vector3()), flashPos: uniform(new THREE.Vector3(0, 100, 150)),
  lightK: uniform(1), time: uniform(0), dusk: uniform(0),
  lit: null, flux: null,                       // set once the simulation exists
};
export const litUV = (xz) => xz.add(HALF).div(HALF * 2);
export const sampleLit = (xz) => texture(env.lit, litUV(xz)).level(0);
export const sampleFlux = (xz) => texture(env.flux, litUV(xz)).level(0);
export const fogged = (col, dist) => mix(col, env.fogCol, exp(dist.mul(env.fogK).negate()).oneMinus());
// light from above and around at night: sky, a little bounce, and whatever firework is in the air
export const ambient = (n, p) => {
  const fl = normalize(env.flashPos.sub(p));
  return mix(env.ambGnd, env.ambSky, n.y.mul(0.5).add(0.5)).add(env.flash.mul(clamp(dot(n, fl).mul(0.6).add(0.4), 0, 1)));
};
