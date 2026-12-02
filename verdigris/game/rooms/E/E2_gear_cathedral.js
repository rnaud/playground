// E2 Gear Cathedral — the district's vista room. A colossal gear wheel turns behind the hub ledge (lore), its
// gear-tooth planks leading up to it; columns with weed curtains frame each screen; the snapped column hangs from
// the vault over the second channel; broken gears lie in the silt; big slanted caustic shafts from a rippling
// ceiling. The W door area is kept clear (the old black fg block came from the district fg, now kept low).
import base from './E2_gear_cathedral.base.js';
import { E_LIGHTS } from '../../districts/E.js';
import { motes, FLOOR as F } from '../../districts/A/dress.js';

const room = { ...base };
room.backdrop = { shaftsW: [300, 560, 640, 720, 1000, 1300, 1560, 1700], gearsW: [[260, 150, 40], [1000, 140, 56], [1500, 160, 44], [1800, 150, 30]], glowW: 640 };
const bio = { color: ['#9ffff0', '#5fd8c4', '#3fa89a'], vy: [-6, -1], emissive: 1.4 };
const col = (x, w, s, capY, side, o = {}) => ({ type: 'E_column', x, y: F, w, h: 250, capY, seed: s, z: -22, rimSide: side, ...o });
room.props = [
  // screen 1
  col(150, 44, 51, 80, 'right'), col(230, 28, 52, 100, 'right', { dark: 0.5, z: -26 }),
  { type: 'E_vine', x: 128, y: 14, len: 110, seed: 21, strands: 4 }, { type: 'E_vine', x: 180, y: 14, len: 70, seed: 22 },
  { type: 'E_gear', x: 360, y: F + 20, r: 36, seed: 61, z: -24, broken: 0.25 },
  { type: 'E_rubble', x: 370, y: F + 2, w: 120, h: 30, seed: 62, count: 14, rmin: 5, rmax: 10, z: -20 },
  { type: 'E_kelp', x: 60, y: F, h: 60, w: 24, seed: 31 }, { type: 'E_kelp', x: 290, y: F, h: 80, w: 28, strands: 5, seed: 32 },
  { type: 'E_bio_lamp', x: 270, y: F, seed: 33 },
  // the great gear behind the hub ledge (x 576-688, y 64-96) + chains
  { type: 'E_gear', x: 632, y: 160, r: 76, seed: 63, z: -28, teeth: 26, spokes: 8 },
  { type: 'E_chain', x: 560, y: 14, len: 120 }, { type: 'E_chain', x: 712, y: 14, len: 150 },
  { type: 'E_vine', x: 600, y: 96, len: 50, seed: 23 }, { type: 'E_vine', x: 670, y: 96, len: 36, seed: 24 },
  { type: 'E_kelp', x: 520, y: F, h: 90, w: 30, strands: 6, seed: 34 }, { type: 'E_kelp', x: 760, y: F, h: 56, w: 24, seed: 35 },
  { type: 'E_lamp', x: 820, y: F, h: 50 },
  col(860, 40, 53, 60, 'left'),
  // first channel x 896-992
  { type: 'E_bubbles', x: 930, y: 214, rate: 2.2 }, { type: 'E_bubbles', x: 970, y: 212, rate: 1.5 },
  { type: 'E_caustics', x: 880, y: 205, w: 130, h: 12, alpha: 0.22, fade: 'down', seed: 5 },
  // the snapped column (tiles x 1120-1168, rows 1-8) dripping weed
  { type: 'E_vine', x: 1126, y: 144, len: 56, seed: 25 }, { type: 'E_vine', x: 1160, y: 144, len: 38, seed: 26 },
  { type: 'E_rubble', x: 1144, y: F + 2, w: 90, h: 28, seed: 64, count: 12, rmin: 5, rmax: 10, z: -10 },
  { type: 'E_bio_lamp', x: 1200, y: F, seed: 36, h: 16 },
  col(1290, 46, 54, 90, 'right'),
  { type: 'E_vine', x: 1270, y: 14, len: 90, seed: 27 }, { type: 'E_vine', x: 1310, y: 14, len: 130, seed: 28, strands: 4 },
  // second channel x 1376-1440
  { type: 'E_bubbles', x: 1408, y: 214, rate: 2 },
  { type: 'E_kelp', x: 1360, y: F, h: 64, w: 24, seed: 37 },
  { type: 'E_gear', x: 1540, y: 150, r: 50, seed: 65, z: -24, broken: 0.15 },
  { type: 'E_rubble', x: 1560, y: F + 2, w: 160, h: 56, seed: 66, count: 26, rmin: 6, rmax: 13, z: -22 },
  { type: 'E_chain', x: 1520, y: 14, x2: 1532, y2: 104, len: 100 },
  { type: 'E_kelp', x: 1630, y: F, h: 96, w: 30, strands: 6, seed: 38 },
  { type: 'E_lamp', x: 1700, y: F, h: 50 },
  col(1770, 44, 55, 70, 'left'), col(1850, 30, 56, 110, 'left', { dark: 0.5, z: -26 }),
  { type: 'E_vine', x: 1790, y: 14, len: 80, seed: 29 },
  { type: 'E_bio_lamp', x: 1680, y: F, seed: 39 },
  { type: 'E_caustics', x: 200, y: 205, w: 260, h: 14, alpha: 0.2, fade: 'down', seed: 6 },
  { type: 'E_caustics', x: 520, y: 205, w: 260, h: 14, alpha: 0.22, fade: 'down', seed: 7 },
  { type: 'E_caustics', x: 1460, y: 205, w: 260, h: 14, alpha: 0.2, fade: 'down', seed: 8 },
];
room.lights = [
  ...E_LIGHTS,
  { x: 640, y: 0, color: '#7fe8d0', radius: 280, intensity: 0.75, z: 60, halo: 0.25, k: 8 },
  { x: 1300, y: 0, color: '#7fe8d0', radius: 240, intensity: 0.55, z: 60, halo: 0.2, k: 8 },
  { x: 632, y: 60, color: '#ffb36b', radius: 50, intensity: 0.5, z: 20, halo: 0.4, shadow: false },
];
room.emitters = [motes(0, 30, 1920, 180, 10, bio)];
export default room;
