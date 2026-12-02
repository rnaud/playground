// E1 Sluice Caisson — first Drowned Works room. West: algae-furred column pair and a buried gear by the first
// pool; middle: rusted caisson ribs, chains to the ceiling, a half-sunk gear wheel above the 6-tile pool; east:
// the drain shaft from D7 pours the key caustic light down (slanted shafts, bubbles, vines on the shaft lips),
// a weed-choked side chamber behind it.
import base from './E1_sluice_caisson.base.js';
import { E_LIGHTS } from '../../districts/E.js';
import { motes, FLOOR as F } from '../../districts/A/dress.js';

const room = { ...base };
room.backdrop = { shaftsW: [260, 640, 1150, 1190, 1230], gearsW: [[420, 160, 34], [900, 150, 46]], glowW: 1184 };
const bio = { color: ['#9ffff0', '#5fd8c4', '#3fa89a'], vy: [-6, -1], emissive: 1.4 };
room.props = [
  { type: 'E_column', x: 70, y: F, w: 46, h: 250, capY: 70, seed: 31, z: -22, rimSide: 'right' },
  { type: 'E_column', x: 150, y: F, w: 30, h: 240, capY: 90, seed: 32, dark: 0.55, z: -26, rimSide: 'right' },
  { type: 'E_gear', x: 300, y: F + 18, r: 30, seed: 41, z: -24, broken: 0.2 },
  { type: 'E_rubble', x: 300, y: F + 2, w: 110, h: 34, seed: 42, count: 16, rmin: 5, rmax: 11, z: -20 },
  { type: 'E_kelp', x: 410, y: F, h: 70, w: 26, seed: 11 }, { type: 'E_kelp', x: 590, y: F, h: 46, w: 22, seed: 12 },
  { type: 'E_bubbles', x: 500, y: 212, rate: 2 }, { type: 'E_bubbles', x: 556, y: 214, rate: 1.4 },
  { type: 'E_bio_lamp', x: 462, y: F, seed: 13 }, { type: 'E_bio_lamp', x: 598, y: F, seed: 14, h: 14, intensity: 0.4 },
  // caisson ribs + chains + gear over the pool
  { type: 'E_pipe', x: 640, y: F, len: 196, thick: 10, seed: 3, z: -18 },
  { type: 'E_pipe', x: 760, y: F, len: 196, thick: 10, seed: 4, z: -18 },
  { type: 'E_pipe', x: 640, y: 40, len: 130, thick: 7, vertical: false, seed: 5, z: -19 },
  { type: 'E_gear', x: 700, y: 120, r: 38, seed: 43, z: -22 },
  { type: 'E_chain', x: 700, y: 14, x2: 700, y2: 64, len: 54 },
  { type: 'E_chain', x: 840, y: 14, len: 110 }, { type: 'E_chain', x: 990, y: 14, len: 70 },
  { type: 'E_vine', x: 420, y: 14, len: 90, seed: 3 }, { type: 'E_vine', x: 560, y: 14, len: 60, seed: 4 },
  { type: 'E_vine', x: 900, y: 14, len: 120, seed: 5, strands: 4 }, { type: 'E_vine', x: 1060, y: 14, len: 70, seed: 6 },
  { type: 'E_column', x: 960, y: F, w: 40, h: 230, capY: 60, seed: 33, z: -22, rimSide: 'left' },
  { type: 'E_bubbles', x: 830, y: 212, rate: 1.6 },
  { type: 'E_kelp', x: 880, y: F, h: 80, w: 30, strands: 5, seed: 15 },
  // drain shaft from D7 (x 1152-1216): light pours down
  { type: 'E_vine', x: 1150, y: 16, len: 110, seed: 7 }, { type: 'E_vine', x: 1218, y: 16, len: 80, seed: 8 },
  { type: 'E_shaft', x: 1184, y: 0, w: 46, h: 210, slant: 0.12, alpha: 0.3, seed: 2 },
  { type: 'E_caustics', x: 1110, y: 205, w: 150, h: 14, alpha: 0.26, fade: 'down', seed: 3 },
  { type: 'E_caustics', x: 380, y: 205, w: 200, h: 14, alpha: 0.18, fade: 'down', seed: 4 },
  // side chamber
  { type: 'E_column', x: 1300, y: F, w: 34, h: 200, capY: 40, seed: 34, z: -22, rimSide: 'left' },
  { type: 'E_kelp', x: 1360, y: F, h: 90, w: 30, strands: 6, seed: 16 }, { type: 'E_kelp', x: 1260, y: F, h: 50, w: 22, seed: 17 },
  { type: 'E_bio_lamp', x: 1400, y: F, seed: 18 },
  { type: 'E_rubble', x: 1340, y: F + 2, w: 70, h: 24, seed: 44, count: 8, rmin: 4, rmax: 9, z: -8 },
  { type: 'E_lamp', x: 1240, y: F, h: 50 },
];
room.lights = [
  ...E_LIGHTS,
  { x: 1184, y: 0, color: '#7fe8d0', radius: 260, intensity: 1.0, z: 60, halo: 0.35, k: 8 },
  { x: 520, y: 30, color: '#3fa89a', radius: 220, intensity: 0.35, z: 60, halo: 0.1, shadow: false },
];
room.emitters = [motes(0, 30, 1440, 180, 8, bio)];
export default room;
