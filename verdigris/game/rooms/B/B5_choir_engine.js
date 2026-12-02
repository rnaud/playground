// B5 Choir Engine (dresser: district-B). Boss arena: the west wall IS the Choir Engine (enemy draws the
// console + stone faces); behind/above it a great lit organ rank and coiled bellows fill the vault, a second
// darker rank to the east, tall columns on the east wall, hanging lamps between the hook rings, steam from
// the pipe mouths. Floor y 480, ceiling y 32, west wall to x 96.
import base from './B5_choir_engine.base.js';
import { ENVS, lampsAt, backwall, colonnade, motes } from '../../districts/B/dress.js';

const F = 480, C = 32;
export default {
  ...base,
  env: { ...ENVS.choir, ambient: { sky: '#a0e8d8', ground: '#3a6a60', strength: 0.6 } },
  bg: 'choir',
  props: [
    ...backwall(96, 944, C, F, {
      seed: 181,
      windows: [[470, 40, 50, 200], [690, 30, 60, 210], [560, 22, 290, 400]],
      pilasters: [[440, 14], [530, 12], [650, 12], [740, 14], [820, 12]],
      friezes: [228, 384], cables: [[540, 70, 640, 60, 30]],
    }),
    { type: 'B_organ_pipes', x: 236, y: F, n: 13, pw: 12, h: 420, seed: 61, lit: true, z: -24 },
    { type: 'B_organ_pipes', x: 380, y: F, n: 7, pw: 10, h: 260, seed: 63, z: -25 },
    { type: 'B_bellows', x: 116, y: 300, w: 34, h: 220, seed: 91, z: -26 },
    { type: 'B_bellows', x: 420, y: F, w: 30, h: 150, seed: 93, z: -23 },
    { type: 'B_organ_pipes', x: 760, y: F, n: 5, pw: 9, h: 170, seed: 65, z: -25 },
    ...colonnade(890, F, C, { seed: 41, pw: 80, cw: 52, ph: 96 }),
    { type: 'B_hanglamp', x: 488, y: C, len: 70 },
    { type: 'B_hanglamp', x: 620, y: C, len: 30, intensity: 0.9 },
    { type: 'B_chain', x: 360, y: C, len: 60 },
    { type: 'B_chain', x: 820, y: C, len: 90 },
    { type: 'B_hymnboard', x: 280, y: F, w: 26, h: 34, seed: 83 },
    { type: 'B_candles', x: 316, y: F, n: 3, w: 12, seed: 15 },
    ...lampsAt(base.markers),
  ],
  lights: [
    { x: 480, y: -60, color: '#3a9a88', radius: 420, intensity: 0.35, z: 160, halo: 0, shadow: false },
  ],
  front: [{ kind: 'fog', parallax: 1, y: 466, h: 16, density: 0.22, color: '#1f5a4c', scale: 0.03, speed: 0.06, steps: 4, seed: 53 }],
  emitters: [
    motes(520, 200, 800, 300, 1.4),
    { preset: 'steam', x: 236, y: 140, w: 150, h: 4, rate: 4, over: { vy: [-40, -18], life: [1.2, 2.4], color: [0.45, 0.8, 0.72] } },
  ],
};
