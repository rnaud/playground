// Bulwark: the numbers every material shares: the colour of the night (and of the dawn when it comes),
// the haze, the flash of a stone landing, and how to look up the light field for a place on the map.

import * as THREE from 'three/webgpu';
import { uniform, texture, mix, exp, vec3, clamp, dot, normalize } from 'three/tsl';
import { HALF } from './levels.js';

export const env = {
  ambSky: uniform(new THREE.Color(0.02, 0.028, 0.055)), ambGnd: uniform(new THREE.Color(0.01, 0.009, 0.012)),
  fogCol: uniform(new THREE.Color(0.02, 0.022, 0.04)), fogK: uniform(0.0042),
  flash: uniform(new THREE.Vector3()), flashPos: uniform(new THREE.Vector3(0, 30, 0)),
  lightK: uniform(1), time: uniform(0), dawn: uniform(0),
  moon: uniform(new THREE.Color(0.07, 0.085, 0.13)), moonDir: uniform(new THREE.Vector3(-0.45, 0.62, -0.64).normalize()),
  lit: null, flux: null,
};
export const litUV = (xz) => xz.add(HALF).div(HALF * 2);
export const sampleLit = (xz) => texture(env.lit, litUV(xz)).level(0);
export const sampleFlux = (xz) => texture(env.flux, litUV(xz)).level(0);
export const fogged = (col, dist) => mix(col, env.fogCol, exp(dist.mul(env.fogK).negate()).oneMinus());
export const ambient = (n, p) => {
  const fl = normalize(env.flashPos.sub(p));
  return mix(env.ambGnd, env.ambSky, n.y.mul(0.5).add(0.5)).add(env.moon.mul(clamp(dot(n, env.moonDir).mul(0.8).add(0.2), 0, 1))).add(env.flash.mul(clamp(dot(n, fl).mul(0.6).add(0.4), 0, 1)));
};
export const ZERO = vec3(0);
