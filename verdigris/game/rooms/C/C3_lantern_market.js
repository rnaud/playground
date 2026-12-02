// C3 Lantern Market — dressed by district-C/D. Covered market arcade (save room): stone arches open onto the
// lit city, stalls with striped awnings, lanterns hung from the vault, the notice board, crates and sacks.
import base from './C3_lantern_market.base.js';
import { layersC, cMarkers, smogBank } from '../../districts/C.js';

const layers = [
  ...layersC(base, { seed: 303, near: false }),
  smogBank({ parallax: 0.7, y: 190, h: 50, edge: 10, density: 0.7, maxA: 0.8, top: '#1f705e', bot: '#4fb89f', hi: '#8fe6d0', scale: 0.03, speed: 0.05, seed: 9, floor: 0.3 }),
];

const props = [
  ...cMarkers(base, { lamp: { h: 26, radius: 80 } }),
  // the arcade (arches transparent onto the city) + the vault ribs above
  { type: 'C_arcade', x: 16, y: 32, w: 448, h: 176, span: 112, archTop: 64, seed: 31, fog: 0.04 },
  // stalls
  { type: 'C_stall', x: 330, y: 208, w: 60, h: 48, seed: 5, color: '#5a2a24' },
  { type: 'C_stall', x: 410, y: 208, w: 44, h: 42, seed: 6, color: '#2a4a40', light: false },
  { type: 'C_notice', x: 112, y: 208 },
  { type: 'C_crates', x: 38, y: 208, w: 26, h: 16, seed: 31 },
  { type: 'C_crates', x: 176, y: 208, w: 18, h: 10, seed: 33 },
  { type: 'C_crates', x: 288, y: 208, w: 16, h: 10, seed: 35 },
  // lanterns from the vault, string lights between them, banners
  { type: 'C_hang_lantern', x: 136, y: 64, len: 30 },
  { type: 'C_hang_lantern', x: 248, y: 64, len: 18, intensity: 0.7 },
  { type: 'C_hang_lantern', x: 360, y: 64, len: 34 },
  { type: 'C_stringlights', x: 80, y: 66, w: 320, dy: 0, sag: 18 },
  { type: 'C_laundry', x: 192, y: 88, w: 112, dy: 0, sag: 6, seed: 11 },
  { type: 'C_sign', x: 20, y: 120, side: 'L', w: 16, h: 9, glow: '#e8c070' },
  { type: 'C_sign', x: 444, y: 112, side: 'R', w: 12, h: 14, glow: '#62d5c0' },
];

const lights = [
  { type: 'dir', dir: [0.1, 1], color: '#62d5c0', intensity: 0.3, z: 0.25, shadow: false },
  { x: 240, y: 150, color: '#62d5c0', radius: 200, intensity: 0.25, z: 40, halo: 0.15, shadow: false },
];
const emitters = [
  { preset: 'mote', x: 240, y: 150, w: 400, h: 100, rate: 1.2, over: { color: ['#ffe0a0', '#e8c070'] } },
  { preset: 'drip', x: 240, y: 34, w: 440, h: 0, rate: 0.6 },
];

export default { ...base, layers, props, lights, emitters, env: { ...(base.env || {}), ambient: { sky: '#2a6a5a', ground: '#3a8a74', strength: 0.75 } } };
