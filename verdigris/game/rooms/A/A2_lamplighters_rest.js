// A2 Lamplighters' Rest — first Wayflame (+ a 4-tile broken-floor jump over the water before the E exit). A masonry chamber whose gothic opening frames the Spire tower dead
// centre; the Wayflame altar sits under it between two short reeded columns, a chain pair hangs from the vault,
// lamps either side relight with the Wayflame (story beat). Low fog over the threshold.
import base from './A2_lamplighters_rest.base.js';
import { A_LIGHTS, A_front } from '../../districts/A.js';
import { lamps, wayflame, motes, FLOOR as F } from '../../districts/A/dress.js';

const room = { ...base, env: { water: { y: 240, color: '#0b2723', reflect: 0.4, depth: 0.05, amp: 1.2, highlight: '#4f9a8c' } } };
room.backdrop = { towersW: [240], holesW: [240], glowW: 250, steamW: [120] };
room.front = A_front(room);
room.props = [
  // R2-style #12: the vault is carved into lit arches onto the fog hole (not a flat black ceiling)
  { type: 'A_arch', x: 240, y: 48, w: 184, h: 64, apex: 26, thick: 14, seed: 121, lit: 1, z: -26 },
  { type: 'A_arch', x: 104, y: 48, w: 80, h: 44, apex: 18, thick: 10, seed: 122, lit: 1, z: -27 },
  { type: 'A_arch', x: 376, y: 48, w: 80, h: 44, apex: 18, thick: 10, seed: 123, lit: 1, z: -27 },
  { type: 'A_banner', x: 132, y: 70, w: 14, h: 40, seed: 31, color: 'red' }, { type: 'A_banner', x: 348, y: 70, w: 14, h: 40, seed: 32, color: 'red' },
  ...wayflame(base),
  { type: 'A_column', x: 162, y: F, w: 34, h: 180, seed: 17, z: -18, rimSide: 'right' },
  { type: 'A_column', x: 316, y: F, w: 34, h: 180, seed: 19, z: -18, rimSide: 'left' },
  { type: 'A_column', x: 84, y: F, w: 26, h: 170, seed: 21, dark: 0.5, z: -24, rimSide: 'right' },
  { type: 'A_column', x: 436, y: F, w: 26, h: 170, seed: 23, dark: 0.5, z: -24, rimSide: 'left' },
  { type: 'A_chain', x: 206, y: 46, len: 66, sway: 8 },
  { type: 'A_chain', x: 292, y: 46, len: 84, sway: 10 },
  { type: 'A_chain', x: 236, y: 46, len: 28, sway: 6 },
  { type: 'A_boulders', x: 120, y: F + 1, w: 56, h: 24, seed: 71, count: 6, rmin: 5, rmax: 10, z: -8 },
  { type: 'A_rubble', x: 326, y: F, w: 20, count: 2, seed: 72, rmax: 5 },
  { type: 'A_rubble', x: 410, y: F, w: 18, count: 2, seed: 73, rmax: 5 },
  // broken floor (x 336-400): snapped chain hanging into the gap
  { type: 'A_chain', x: 339, y: F + 2, len: 26, sway: 5 },
  { type: 'A_statue', x: 36, y: F, seed: 12, h: 66, z: -6 },
  ...lamps(base),
];
room.lights = [
  A_LIGHTS[0], { ...A_LIGHTS[1], intensity: 0.75 },
  { x: 250, y: 120, color: '#7fd8c6', radius: 160, intensity: 0.22, z: 60, halo: 0, shadow: false },
];
room.emitters = [motes(60, 60, 360, 140, 3)];
export default room;
