// game/districts/A/palette.js — The Causeway palette (docs/ART.md §2A) as dark->light ramps,
// plus small shading helpers shared by the A and E generators.
import { makeRamp, hex, clamp, normalize3, lambert, rampAt, mixc } from '../../../engine/pixel.js';

export const APAL = {
  // near stone: olive-black shadows -> olive-brown mid -> warm lit -> top-light
  stone: makeRamp(['#020404', '#060b0a', '#0c1210', '#121714', '#191c17', '#21231c', '#2b2a21', '#353128', '#423a2f', '#504538', '#615342', '#75634c', '#8b7658', '#a38a68', '#bca07c'], 18),
  // darker, cooler masonry for the near-silhouette façades
  stoneDark: makeRamp(['#010608', '#060e0e', '#0d1513', '#141b17', '#1c2119', '#262820', '#33312a', '#45402f', '#5c4c36', '#7a5d40'], 12),
  // bridge / tile masonry
  deck: makeRamp(['#060908', '#10140f', '#181d16', '#21251b', '#2b2d22', '#37372a', '#454030', '#574c36'], 9),
  cap: makeRamp(['#14140f', '#2a2519', '#463826', '#6e5238', '#a97352', '#c99460', '#e8b47c'], 8),
  // warm boulders (the warmest thing on screen)
  rock: makeRamp(['#050303', '#0c0806', '#160e0a', '#21150f', '#2e1d15', '#3c271b', '#4c3222', '#5d3e2a', '#6f4c34', '#825b3e', '#966b4a', '#aa7d58', '#bd9068'], 16),
  // background architecture in fog
  teal: makeRamp(['#050d0e', '#0a1718', '#0f2022', '#14292b', '#193134', '#1d383a', '#234144', '#2b4b4d', '#365756', '#426360', '#557570'], 14),
  tealTower: makeRamp(['#030a0b', '#071314', '#0c1c1e', '#112527', '#162e30', '#1c3738', '#234143', '#2c4c4d', '#375a59', '#456a67', '#567c77', '#6a918a', '#84a89e'], 16),
  tealFar: makeRamp(['#16292b', '#1b3133', '#203a3c', '#264345', '#2e4d4e', '#385858', '#446461'], 8),
  tealMid: makeRamp(['#071112', '#0c1a1b', '#112224', '#162a2c', '#1b3234', '#213a3b', '#284344', '#324e4d'], 10),
  iron: makeRamp(['#040606', '#0c0f0f', '#161817', '#211f1b', '#2e2a23', '#433a2c', '#5c4c36', '#7c6646', '#a08458'], 10),
  moss: ['#0e1a12', '#18291a', '#243a22', '#34502c', '#4a6a36'].map(hex),
  verdigris: ['#13302a', '#1d463c', '#2a5e50', '#3f7a68', '#5e9a84'].map(hex),
  fogBright: '#c3fddc', fogMid: '#89a692',
  warm: hex('#ffc070'), warmCore: hex('#fff0c8'), cyan: hex('#7ff2ff'),
};

export const L_KEY = normalize3([-0.5, -0.42, 0.76]);  // warm key, top-left (near stone)
export const L_FOG = normalize3([0.7, -0.35, 0.62]);    // cold fog backlight from the right (bg)
export const L_TOP = normalize3([0.0, -0.9, 0.45]);     // light from above (Drowned Works)

// Cylinder shading: u in [-1,1] across the silhouette, optional flute perturbation.
export function cylShade(u, L, perturb = 0) {
  const nx = clamp(u + perturb, -0.99, 0.99), nz = Math.sqrt(1 - nx * nx);
  return { nx, nz, b: lambert(nx, 0, nz, L) };
}
// "Seen from below" arc offset for horizontal features on a round body: edges sit lower.
export function arcOff(u, k) { return Math.round(k * (1 - Math.sqrt(Math.max(0, 1 - u * u)))); }

// Paint a pixel from a ramp with weathering: patina/moss mixing.
export function shadeMix(ramp, t, x, y, tintC, tintK) {
  const c = rampAt(ramp, t, x, y);
  return tintC ? mixc(c, tintC, tintK).map(Math.round) : c;
}
