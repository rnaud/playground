// B6 Relic Cell (dresser: district-B). Small secret reliquary: relic shelves, the copper Lamplighters' seal on
// the wall above the lore, the warm heart shard on a low plinth. Floor y 208, ceiling y 48.
import base from './B6_relic_cell.base.js';
import { ENVS, lampsAt, backwall, motes } from '../../districts/B/dress.js';

const F = 208, C = 48;
export default {
  ...base,
  env: { ...ENVS.gate, ambient: { sky: '#9ee4d8', ground: '#3a7068', strength: 0.55 } },
  bg: 'cell',
  props: [
    ...backwall(16, 464, C, F, { seed: 201, windows: [[226, 28, 60, 96]], pilasters: [[60, 10], [178, 10], [304, 10], [410, 10]], friezes: [150] }),
    { type: 'B_shelf', x: 110, y: F, w: 100, h: 120, seed: 61, rows: 4 },
    { type: 'B_shelf', x: 300, y: F, w: 64, h: 100, seed: 63, rows: 3 },
    { type: 'B_seal', x: 200, y: 124, r: 12 },
    { type: 'B_plinth', x: 360, y: F, w: 30, h: 12, seed: 101 },
    { type: 'B_candles', x: 170, y: F, n: 3, w: 10, seed: 17, radius: 52 },
    { type: 'B_candles', x: 410, y: F, n: 2, w: 8, seed: 18, radius: 44 },
    { type: 'B_chain', x: 250, y: C, len: 30 },
    ...lampsAt(base.markers, { kinds: { 0: 'sconce', 1: 'sconce' } }),
  ],
  lights: [
    { x: 360, y: 196, color: '#ffb050', radius: 70, intensity: 0.9, z: 14, halo: 0.6, shadow: false, flicker: 0.15, flickerHz: 2 },
  ],
  emitters: [motes(240, 130, 420, 120, 0.8)],
};
