// E3 Caustic Rest — E Wayflame in a tall cistern. Light falls down the shaft from A3 (shaft + caustic net on the
// planks), weed curtains hang from the vault, planks on iron brackets, the Wayflame on a dry rubble plinth is the
// warmest thing in the district.
import base from './E3_caustic_rest.base.js';
import { E_LIGHTS } from '../../districts/E.js';
import { motes, wayflame } from '../../districts/A/dress.js';

const F = 480;
const room = { ...base };
room.backdrop = { shaftsW: [216, 250], gearsW: [[100, 330, 40], [400, 300, 30]], glowW: 216 };
const bio = { color: ['#9ffff0', '#5fd8c4', '#3fa89a'], vy: [-6, -1], emissive: 1.4 };
room.props = [
  { type: 'E_rubble', x: 362, y: F + 2, w: 70, h: 18, seed: 71, count: 8, rmin: 4, rmax: 8, z: -8 },
  ...wayflame(base),
  { type: 'E_column', x: 40, y: F, w: 44, h: 320, capY: 140, seed: 41, z: -22, rimSide: 'right' },
  { type: 'E_column', x: 444, y: F, w: 44, h: 320, capY: 120, seed: 42, z: -22, rimSide: 'left' },
  { type: 'E_vine', x: 70, y: 16, len: 120, seed: 31, strands: 4 }, { type: 'E_vine', x: 120, y: 16, len: 80, seed: 32 },
  { type: 'E_vine', x: 300, y: 16, len: 150, seed: 33 }, { type: 'E_vine', x: 410, y: 16, len: 90, seed: 34, strands: 4 },
  { type: 'E_vine', x: 180, y: 16, len: 60, seed: 35 }, { type: 'E_vine', x: 256, y: 16, len: 70, seed: 36 },
  { type: 'E_shaft', x: 216, y: 0, w: 44, h: 300, slant: 0.1, alpha: 0.28, seed: 4 },
  { type: 'E_chain', x: 232, y: 0, len: 180 },
  // bracket irons under the planks
  { type: 'E_pipe', x: 130, y: 400, len: 112, thick: 3, seed: 7, z: -6 }, { type: 'E_pipe', x: 260, y: 352, len: 112, thick: 3, seed: 8, z: -6 },
  { type: 'E_caustics', x: 120, y: 285, w: 150, h: 10, alpha: 0.2, fade: 'down', seed: 9 },
  { type: 'E_caustics', x: 150, y: 477, w: 240, h: 12, alpha: 0.22, fade: 'down', seed: 10 },
  { type: 'E_kelp', x: 60, y: F, h: 70, w: 26, seed: 41 }, { type: 'E_kelp', x: 440, y: F, h: 50, w: 22, seed: 42 },
  { type: 'E_bio_lamp', x: 100, y: F, seed: 43 }, { type: 'E_bio_lamp', x: 150, y: 384, seed: 44, h: 14, intensity: 0.35 },
  { type: 'E_bubbles', x: 90, y: 470, rate: 1.2 },
];
room.lights = [
  ...E_LIGHTS,
  { x: 216, y: 0, color: '#7fe8d0', radius: 300, intensity: 0.9, z: 60, halo: 0.3, k: 8 },
];
room.emitters = [motes(20, 40, 440, 440, 7, bio)];
export default room;
