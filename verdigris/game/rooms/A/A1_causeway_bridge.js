// A1 Causeway Bridge — the start room, ref1 made walkable. Three framed views along the deck:
// (1) dark façade + giant lit column + boulder cliff, lamp + note; (2) the colossal Spire tower in the fog hole
// framed by an overhead arch, broken span; (3) the boulder outcrop with the fallen capital hung on chains, mint
// steam billowing from the water behind it (brightest pixels), right-hand column mass before the E door.
import base from './A1_causeway_bridge.base.js';
import { A_LIGHTS, A_front } from '../../districts/A.js';
import { lamps, motes, FLOOR as F } from '../../districts/A/dress.js';

const room = { ...base, env: { water: { y: 240, color: '#0b2723', reflect: 0.42, depth: 0.05, amp: 1.4, highlight: '#4f9a8c' } } };
room.backdrop = { towersW: [720], steamW: [1110, 300], holesW: [720, 1100], glowW: 1100 };
room.front = A_front(room);
room.props = [
  // --- view 1: west end
  { type: 'A_facade', x: 34, y: F, w: 92, h: 300, seed: 43, cornice: 118, z: -18, rimSide: 'right' },
  { type: 'A_column', x: 148, y: F, w: 58, h: 250, capY: 34, seed: 5, z: -22, rimSide: 'right' },
  { type: 'A_boulders', x: 206, y: F + 2, w: 92, h: 122, shape: 'left', seed: 51, count: 28, rmin: 9, rmax: 22, wide: 1.6, z: -20 },
  { type: 'A_column', x: 330, y: F, w: 30, h: 236, seed: 9, dark: 0.5, z: -28, rimSide: 'right' },
  { type: 'A_rubble', x: 252, y: F, w: 30, count: 3, seed: 61 },
  { type: 'A_chain', x: 262, y: -8, len: 196, sway: 14 },
  { type: 'A_chain', x: 298, y: -8, len: 62, sway: 20 },
  // broken span (x 496-544): rubble lips + a snapped chain dangling into the gap
  { type: 'A_rubble', x: 482, y: F, w: 26, count: 3, seed: 63, rmax: 6 },
  { type: 'A_rubble', x: 558, y: F, w: 24, count: 2, seed: 64, rmax: 5 },
  { type: 'A_chain', x: 497, y: F + 4, len: 34, sway: 6 },
  // --- view 2: the tower in the fog hole
  { type: 'A_arch', x: 724, y: -14, w: 440, h: 60, apex: 16, thick: 15, seed: 81, z: -30 },
  { type: 'A_column', x: 594, y: F, w: 50, h: 238, capY: 22, seed: 7, z: -24, rimSide: 'left' },
  { type: 'A_boulders', x: 632, y: F + 1, w: 70, h: 30, seed: 52, count: 8, rmin: 5, rmax: 11, z: -10 },
  { type: 'A_bridge_rail', x: 760, y: F, w: 64, seed: 3 },
  { type: 'A_chain', x: 690, y: -8, len: 120, sway: 18 },
  { type: 'A_column', x: 872, y: F, w: 36, h: 230, seed: 11, dark: 0.45, z: -28, rimSide: 'left' },
  // --- view 3: outcrop + fallen capital
  { type: 'A_boulders', x: 1012, y: 150, w: 230, h: 84, shape: 'mound', seed: 55, count: 30, rmin: 10, rmax: 24, wide: 1.7, z: -12 },
  { type: 'A_boulders', x: 1086, y: 178, w: 70, h: 40, shape: 'right', seed: 58, count: 9, rmin: 7, rmax: 14, wide: 1.5, z: -11 },
  { type: 'A_boulders', x: 960, y: F + 2, w: 160, h: 58, shape: 'mound', seed: 57, count: 22, rmin: 8, rmax: 18, wide: 1.6, z: -14 },
  { type: 'A_chain', x: 1003, y: -8, x2: 1001, y2: 112, len: 128, sway: 3 },
  { type: 'A_chain', x: 1174, y: -8, x2: 1170, y2: 112, len: 128, sway: 3 },
  { type: 'A_chain', x: 1110, y: 60, len: 90, sway: 10 },
  { type: 'A_rubble', x: 1180, y: F, w: 40, count: 4, seed: 62 },
  { type: 'A_column', x: 1262, y: F, w: 30, h: 236, seed: 13, dark: 0.5, z: -28, rimSide: 'left' },
  { type: 'A_column', x: 1336, y: F, w: 58, h: 250, capY: 46, seed: 15, z: -22, rimSide: 'left' },
  { type: 'A_facade', x: 1414, y: F, w: 84, h: 300, seed: 44, cornice: 140, z: -18, rimSide: 'left' },
  ...lamps(base),
];
room.lights = [
  ...A_LIGHTS,
  { x: 1100, y: 176, color: '#9ff0de', radius: 240, intensity: 0.38, z: 40, halo: 0, k: 10 },
  { x: 720, y: 120, color: '#7fd8c6', radius: 200, intensity: 0.18, z: 60, halo: 0, shadow: false },
];
room.emitters = [
  motes(0, 60, 1440, 150, 6),
];
export default room;
