// C4 Belfry Shrine — dressed by district-C/D. Top: the belfry — timber frame, the great bell hanging under the
// practice hook ring, open pointed arches onto the city letting teal smog light in. Bottom: the tower stair
// shaft — soot-dark brick, lancet windows, timber braces, a lantern on a rope.
import base from './C4_belfry_shrine.base.js';
import { layersC, cMarkers, smokeLayer } from '../../districts/C.js';

const layers = [
  ...layersC(base, { seed: 404, sy: -40 }),
  smokeLayer(300, 230, { parallax: 0.5, h: 150, w: 64, seed: 21, drift: [0.4], ramp: ['#0c3c33', '#145046', '#1e6555', '#2c7a66', '#46a088'] }),
];

const props = [
  ...cMarkers(base),
  // belfry chamber back wall: two tall open arches + a round oculus, the city glowing through
  { type: 'C_backwall', x: 16, y: 16, w: 448, h: 192, seed: 41, pil: 112, course: 96, soot: 0.2,
    windows: [[40, 36, 64, 150, 'open'], [344 - 16 - 32 - 140, 50, 40, 120, 'open'], [352, 36, 64, 150, 'open']], z: -45, fog: 0.04 },
  { type: 'C_timber', x: 240, y: 208, w: 448, h: 176, bays: 4, z: -30, fog: 0.02 },
  { type: 'C_bell', x: 344, y: 96, w: 60, h: 64 },
  { type: 'C_rope_remnant', x: 300, y: 16, len: 70, seed: 3 },
  { type: 'C_crates', x: 230, y: 208, w: 24, h: 14, seed: 41 },
  // shaft back wall with lancets; timber braces and a lantern hanging from the hatch beam
  { type: 'C_backwall', x: 16, y: 240, w: 448, h: 240, seed: 43, pil: 150, course: 80, soot: 0.25,
    windows: [[44, 30, 34, 120, 'open'], [300, 60, 18, 70, 'lit'], [380, 24, 34, 110, 'open'], [180, 150, 12, 40, 'green']], z: -45, fog: 0.02 },
  { type: 'C_timber', x: 250, y: 480, w: 160, h: 200, bays: 2, z: -30, fog: 0.1 },
  { type: 'C_hang_lantern', x: 120, y: 240, len: 60, intensity: 0.8 },
  { type: 'C_hang_lantern', x: 228, y: 240, len: 40 },
  { type: 'C_hang_lantern', x: 420, y: 240, len: 14, intensity: 0.6 },
  { type: 'C_crates', x: 300, y: 480, w: 28, h: 16, seed: 43 },
  { type: 'C_sign', x: 20, y: 400, side: 'L', w: 14, h: 9, glow: '#e8c070' },
];

const lights = [
  { type: 'dir', dir: [0.2, 1], color: '#62d5c0', intensity: 0.25, z: 0.3, shadow: false },
  // teal smog light pouring in through the belfry arches
  { x: 72, y: 110, color: '#62d5c0', radius: 110, intensity: 0.6, z: 40, halo: 0.35, shadow: false },
  { x: 410, y: 110, color: '#62d5c0', radius: 110, intensity: 0.6, z: 40, halo: 0.35, shadow: false },
  { x: 344, y: 150, color: '#e8c070', radius: 60, intensity: 0.25, z: 30, halo: 0.1, shadow: false },
  { x: 240, y: 470, color: '#62d5c0', radius: 160, intensity: 0.3, z: 30, halo: 0.15, shadow: false },
  { x: 76, y: 330, color: '#62d5c0', radius: 90, intensity: 0.5, z: 40, halo: 0.3, shadow: false },
  { x: 412, y: 320, color: '#62d5c0', radius: 90, intensity: 0.5, z: 40, halo: 0.3, shadow: false },
];
const emitters = [
  { preset: 'dust', x: 240, y: 120, w: 400, h: 140, rate: 1, over: { gravity: 2, vy: [-3, 3], life: [3, 5], color: ['#5aa890', '#3a7a68'] } },
  { preset: 'mote', x: 240, y: 400, w: 400, h: 140, rate: 0.8 },
];

export default { ...base, layers, props, lights, emitters, env: { ...(base.env || {}), ambient: { sky: '#3a7a68', ground: '#4a9a84', strength: 1.0 } } };
