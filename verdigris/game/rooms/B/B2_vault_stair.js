// B2 Vault Stair (dresser: district-B). Deep stair well: plank stairs on the playfield, descending arches +
// ladders into black behind, machinery stacks hugging both walls, censers swinging on long chains.
// Floor y 480, ceiling y 16 (hatch to B1 at x 128-192).
import base from './B2_vault_stair.base.js';
import { ENVS, lampsAt, backwall, motes, dripSteam } from '../../districts/B/dress.js';

export default {
  ...base,
  env: { ...ENVS.deep, ambient: { sky: '#7fbca4', ground: '#2a4a40', strength: 0.58 } },
  bg: 'stair',
  props: [
    ...backwall(16, 464, 16, 480, {
      seed: 121,
      windows: [[316, 30, 40, 150], [96, 22, 210, 290], [372, 22, 250, 330], [210, 26, 330, 420]],
      pilasters: [[60, 12], [286, 12], [356, 10], [420, 12], [180, 10]],
      friezes: [168, 312], cables: [[300, 40, 440, 30, 26]],
    }),
    { type: 'B_machinetower', x: 36, y: 400, w: 40, h: 250, seed: 75, side: 'L' },
    { type: 'B_machinetower', x: 444, y: 424, w: 40, h: 196, seed: 77, side: 'R' },
    { type: 'B_ladder', x: 260, y: 300, w: 16, h: 96, z: -14 },
    { type: 'B_ladder', x: 120, y: 470, w: 16, h: 120, z: -14 },
    { type: 'B_censer', x: 330, y: 16, len: 76 },
    { type: 'B_censer', x: 410, y: 16, len: 44 },
    { type: 'B_censer', x: 270, y: 304, len: 36 },
    { type: 'B_chain', x: 360, y: 16, len: 120 },
    { type: 'B_pipes', x: 96, y: 480, w: 24, h: 140, count: 3, seed: 58 },
    { type: 'B_relic', x: 196, y: 480, w: 64, h: 40, seed: 49, intensity: 0.4 },
    { type: 'B_candles', x: 238, y: 480, n: 3, w: 12, seed: 5 },
    ...lampsAt(base.markers, { kinds: { 1: 'engine' } }),
  ],
  lights: [
    { x: 240, y: -60, color: '#3a9a88', radius: 300, intensity: 0.5, z: 140, halo: 0, shadow: false },
    { x: 240, y: 300, color: '#3a9a88', radius: 260, intensity: 0.35, z: 160, halo: 0, shadow: false },
  ],
  front: [{ kind: 'fog', parallax: 1, y: 466, h: 16, density: 0.22, color: '#1f5a4c', scale: 0.03, speed: 0.06, steps: 4, seed: 23 }],
  emitters: [motes(240, 120, 420, 200, 0.8), motes(240, 380, 420, 180, 0.8), dripSteam(452, 230, 1.5)],
};
