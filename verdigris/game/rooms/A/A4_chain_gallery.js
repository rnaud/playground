// A4 Chain Gallery — enter high (W ledge), fight on the floor, climb three 2-tile plank steps + a 3-tile gap to the
// high E exit (R3: sentry moved off the climb, it now guards the dash gap L1 -> M). Darker arcade of pointed arches on slender piers with chain curtains between them, the iron
// counterweight block hanging on heavy chains (E), the broken balcony L1 with the shard, cold smog light spilling
// from the N opening (C1 above).
import base from './A4_chain_gallery.base.js';
import { A_LIGHTS } from '../../districts/A.js';
import { lamps, motes, FLOOR as F } from '../../districts/A/dress.js';

const room = { ...base, env: { ambient: { sky: '#4f6a66', ground: '#1c1612', strength: 0.5 } } };
room.backdrop = { towersW: [300], holesW: [300, 640], glowW: 640, noSteam: true };
const pier = (x, s) => ({ type: 'A_column', x, y: F, w: 30, h: 200, seed: s, z: -30, dark: 0.6, capY: 16, rimSide: 'left' });
const arch = (x, w, s) => ({ type: 'A_arch', x, y: 12, w, h: 44, apex: 18, thick: 11, seed: s, z: -31 });
room.props = [
  pier(130, 41), pier(370, 43), pier(610, 45), pier(860, 47),
  arch(250, 250, 82), arch(490, 250, 83), arch(735, 260, 84),
  // chain curtains between the piers
  { type: 'A_chain', x: 214, y: 30, len: 100, sway: 10 }, { type: 'A_chain', x: 236, y: 30, len: 140, sway: 12 }, { type: 'A_chain', x: 262, y: 30, len: 70, sway: 9 },
  { type: 'A_chain', x: 470, y: 30, len: 40, sway: 9 }, { type: 'A_chain', x: 520, y: 30, len: 60, sway: 9 },
  { type: 'A_chain', x: 590, y: 36, len: 110, sway: 14 },
  // counterweight block (cols 26-29) on heavy chains
  { type: 'A_chain', x: 418, y: 2, x2: 420, y2: 46, len: 54, sway: 2 }, { type: 'A_chain', x: 478, y: 2, x2: 476, y2: 46, len: 54, sway: 2 },
  // broken balcony L1 (row 5 cols 16-24): rubble on top, chain dangling below
  { type: 'A_rubble', x: 368, y: 80, w: 30, count: 3, seed: 85, rmax: 4 },
  { type: 'A_chain', x: 384, y: 96, len: 46, sway: 8 },
  { type: 'A_banner', x: 560, y: 50, w: 16, h: 46, seed: 11 },
  { type: 'A_banner', x: 160, y: 120, w: 14, h: 40, seed: 12, color: 'red' },
  { type: 'A_boulders', x: 560, y: F + 1, w: 80, h: 30, seed: 86, count: 9, rmin: 5, rmax: 11, z: -8 },
  { type: 'A_rubble', x: 290, y: F, w: 34, count: 4, seed: 87 },
  { type: 'A_column', x: 30, y: F, w: 40, h: 220, seed: 49, z: -20, rimSide: 'right' },
  { type: 'A_lamp', x: 932, y: 112, h: 40, litBy: 'A2_lamplighters_rest' },
  { type: 'A_rubble', x: 50, y: 80, w: 26, count: 3, seed: 88, rmax: 4 },
  ...lamps(base),
];
room.lights = [
  A_LIGHTS[0], { ...A_LIGHTS[1], intensity: 0.7 },
  { x: 672, y: -4, color: '#3fa08a', radius: 170, intensity: 0.8, z: 40, halo: 0.4, k: 8 },
];
room.emitters = [motes(20, 30, 920, 170, 5), { preset: 'mote', x: 650, y: 0, w: 50, h: 30, rate: 3, over: { color: ['#5fbfa8', '#2e7a68'], vy: [6, 16] } }];
export default room;
