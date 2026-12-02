// B4 Choir Vestibule (dresser: district-B). Boss Wayflame room: two columns frame the Wayflame under a tall
// arched window through which the organ pipes of the Choir Engine hall glow; hymn boards, pipe fragments.
// Floor y 208, ceiling y 32.
import base from './B4_choir_vestibule.base.js';
import { ENVS, lampsAt, backwall, colonnade, motes } from '../../districts/B/dress.js';

const F = 208, C = 32;
export default {
  ...base,
  env: { ...ENVS.choir, ambient: { sky: '#a0e8d8', ground: '#3a6a60', strength: 0.58 } },
  bg: 'choir',
  props: [
    ...backwall(16, 464, C, F, {
      seed: 161,
      windows: [[212, 56, 40, 150], [66, 18, 60, 130], [396, 18, 60, 130]],
      pilasters: [[40, 10], [104, 12], [366, 12], [430, 10]],
      friezes: [158], cables: [[110, 50, 196, 44, 18]],
    }),
    ...colonnade(160, F, C, { seed: 31, pw: 76, cw: 50 }),
    ...colonnade(336, F, C, { seed: 33, pw: 76, cw: 50 }),
    { type: 'B_hymnboard', x: 76, y: 160, w: 28, h: 38, seed: 81 },
    { type: 'B_hymnboard', x: 404, y: 160, w: 28, h: 38, seed: 82 },
    { type: 'B_pipes', x: 104, y: F, w: 22, h: 70, count: 3, seed: 60 },
    { type: 'B_pipes', x: 380, y: F, w: 16, h: 50, count: 2, valve: false, seed: 61 },
    { type: 'B_candles', x: 214, y: F, n: 2, w: 6, seed: 13, radius: 40, intensity: 0.8 },
    { type: 'B_candles', x: 290, y: F, n: 2, w: 6, seed: 14, radius: 40, intensity: 0.8 },
    ...lampsAt(base.markers),
  ],
  lights: [
    { x: 240, y: 80, color: '#62fefa', radius: 120, intensity: 0.5, z: 60, halo: 0.3, shadow: false },   // organ glow spilling through the window
  ],
  front: [{ kind: 'fog', parallax: 1, y: 196, h: 16, density: 0.2, color: '#1f5a4c', scale: 0.03, speed: 0.06, steps: 4, seed: 43 }],
  emitters: [motes(240, 120, 420, 150, 1)],
};
