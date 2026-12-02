// B3 Ossuary Halls (dresser: district-B). Low vault packed with bones: skull walls on the back wall, short
// banded columns under the low ceiling, the candle-lit ossuary niche behind its fog veil, two bone pits.
// Floor y 208, ceiling y 64.
import base from './B3_ossuary_halls.base.js';
import { ENVS, lampsAt, backwall, colonnade, motes } from '../../districts/B/dress.js';

const F = 208, C = 64;
export default {
  ...base,
  env: { ...ENVS.deep, ambient: { sky: '#7fbca4', ground: '#2a4a40', strength: 0.46 } },
  bg: 'ossuary',
  props: [
    ...backwall(16, 944, C, F, {
      seed: 141,
      windows: [[96, 30, 76, 150], [356, 26, 76, 140], [616, 22, 80, 150]],
      pilasters: [[70, 12], [140, 12], [330, 12], [400, 12], [600, 10], [880, 12]],
      friezes: [118],
    }),
    // skull walls packed along the lower back wall + inside the niche
    { type: 'B_skulls', x: 60, y: F, w: 96, h: 46, seed: 71 },
    { type: 'B_skulls', x: 230, y: F, w: 40, h: 30, seed: 72 },
    { type: 'B_skulls', x: 470, y: F, w: 120, h: 52, seed: 73 },
    { type: 'B_skulls', x: 776, y: 160, w: 140, h: 48, seed: 74 },
    { type: 'B_skulls', x: 900, y: F, w: 70, h: 40, seed: 75 },
    ...colonnade(180, F, C, { seed: 21, pw: 70, cw: 44, ph: 64 }),
    ...colonnade(400, F, C, { seed: 23, pw: 70, cw: 44, ph: 64 }),
    ...colonnade(540, F, C, { seed: 25, pw: 60, cw: 38, ph: 64 }),
    // niche: candle row on the shelf, a hanging censer over the lore
    { type: 'B_candles', x: 736, y: 160, n: 3, w: 14, seed: 9, radius: 54 },
    { type: 'B_candles', x: 840, y: 160, n: 2, w: 8, seed: 11, radius: 44 },
    { type: 'B_censer', x: 800, y: 112, len: 14, intensity: 0.5 },
    { type: 'B_chain', x: 300, y: C, len: 50 },
    { type: 'B_chain', x: 640, y: C, len: 36 },
    { type: 'B_pipes', x: 680, y: F, w: 18, h: 96, count: 2, valve: false, seed: 59 },
    ...lampsAt(base.markers, { ceil: 64 }),
  ],
  lights: [
    { x: 288, y: 250, color: '#ff8a50', radius: 34, intensity: 0.4, z: 6, halo: 0.2, shadow: false },
    { x: 624, y: 250, color: '#ff8a50', radius: 34, intensity: 0.4, z: 6, halo: 0.2, shadow: false },
  ],
  front: [{ kind: 'fog', parallax: 1, y: 196, h: 16, density: 0.25, color: '#1f5a4c', scale: 0.03, speed: 0.06, steps: 4, seed: 33 }],
  emitters: [motes(480, 140, 900, 120, 1)],
};
