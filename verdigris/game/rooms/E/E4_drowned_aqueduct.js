// E4 Drowned Aqueduct — submerged aqueduct receding west toward the Undervault (green tint near the W door).
// The solid arch crown (x 896-1216) gets a stone soffit arch on two algae piers with a caustic band across it;
// pools with bubbles and biolum; vines and chains; the secret perch under the E5 hatch glows faintly.
import base from './E4_drowned_aqueduct.base.js';
import { E_LIGHTS } from '../../districts/E.js';
import { motes, FLOOR as F } from '../../districts/A/dress.js';

const room = { ...base };
room.backdrop = { shaftsW: [200, 520, 800, 1080, 1300], gearsW: [[700, 160, 40], [1300, 150, 34]], glowW: 1080 };
const bio = { color: ['#9ffff0', '#5fd8c4', '#3fa89a'], vy: [-6, -1], emissive: 1.4 };
room.props = [
  // west: green creeping in from the Undervault
  { type: 'E_column', x: 60, y: F, w: 44, h: 250, capY: 90, seed: 51, z: -22, rimSide: 'right' },
  { type: 'E_vine', x: 40, y: 14, len: 120, seed: 41, strands: 4 }, { type: 'E_vine', x: 140, y: 14, len: 80, seed: 42 },
  { type: 'E_kelp', x: 250, y: F, h: 80, w: 28, strands: 5, seed: 51 },
  // pools x 320-384 and 576-640
  { type: 'E_bubbles', x: 350, y: 214, rate: 2 }, { type: 'E_bubbles', x: 610, y: 214, rate: 1.8 },
  { type: 'E_bio_lamp', x: 300, y: F, seed: 52 }, { type: 'E_bio_lamp', x: 660, y: F, seed: 53, h: 14, intensity: 0.4 },
  { type: 'E_column', x: 480, y: F, w: 34, h: 240, capY: 70, seed: 52, dark: 0.55, z: -26, rimSide: 'right' },
  { type: 'E_chain', x: 470, y: 14, len: 100 }, { type: 'E_vine', x: 540, y: 14, len: 100, seed: 43 },
  { type: 'E_gear', x: 760, y: F + 16, r: 30, seed: 71, z: -24, broken: 0.3 },
  { type: 'E_rubble', x: 770, y: F + 2, w: 100, h: 30, seed: 72, count: 12, rmin: 5, rmax: 10, z: -20 },
  // the aqueduct arch under the crown + piers
  { type: 'A_arch', x: 1056, y: 144, w: 300, h: 40, apex: 14, thick: 10, seed: 89, z: -3 },
  { type: 'E_column', x: 914, y: F, w: 30, h: 64, capital: false, seed: 53, z: -4, rimSide: 'right' },
  { type: 'E_column', x: 1198, y: F, w: 30, h: 64, capital: false, seed: 54, z: -4, rimSide: 'left' },
  { type: 'E_caustics', x: 896, y: 112, w: 320, h: 10, alpha: 0.24, fade: 'down', seed: 11 },
  { type: 'E_vine', x: 960, y: 150, len: 30, seed: 44 }, { type: 'E_vine', x: 1120, y: 150, len: 44, seed: 45 },
  { type: 'E_kelp', x: 1000, y: F, h: 46, w: 22, seed: 54 },
  // under the E5 hatch (x 1056-1120, perch row 2)
  { type: 'E_gauge', x: 1140, y: 20, r: 5, intensity: 0.35 },
  { type: 'E_vine', x: 1240, y: 14, len: 60, seed: 46 },
  { type: 'E_column', x: 1360, y: F, w: 46, h: 250, capY: 80, seed: 55, z: -22, rimSide: 'left' },
  { type: 'E_kelp', x: 1300, y: F, h: 70, w: 26, seed: 55 }, { type: 'E_bio_lamp', x: 1270, y: F, seed: 56 },
  { type: 'E_lamp', x: 1420, y: F, h: 50 },
  { type: 'E_caustics', x: 100, y: 205, w: 200, h: 14, alpha: 0.18, fade: 'down', seed: 12 },
  { type: 'E_caustics', x: 1240, y: 205, w: 200, h: 14, alpha: 0.2, fade: 'down', seed: 13 },
];
room.lights = [
  ...E_LIGHTS,
  { x: 40, y: 120, color: '#3a8a4a', radius: 220, intensity: 0.45, z: 40, halo: 0.2, shadow: false },
  { x: 1056, y: 60, color: '#7fe8d0', radius: 240, intensity: 0.6, z: 60, halo: 0.2, k: 8 },
];
room.emitters = [motes(0, 30, 1440, 180, 8, bio)];
export default room;
