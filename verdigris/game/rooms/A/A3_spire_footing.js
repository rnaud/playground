// A3 Spire Footing — the hub vista. The base of the colossal Spire fills the middle: a giant reeded plinth column
// behind the timber/iron scaffold, the ceiling mass is its overhang (chains hang from it), the veiled shaft glows
// mint from above. Mural ledge (W) with a statue niche, lamps on the floor, ground fog band.
import base from './A3_spire_footing.base.js';
import { A_LIGHTS, A_front } from '../../districts/A.js';
import { lamps, motes, T } from '../../districts/A/dress.js';

const F = 480; // floor y (row 30)
const room = { ...base, env: { godrays: { x: 300, y: -20, parallax: 0, strength: 0.3, threshold: 0.74, decay: 0.95, density: 0.8, color: '#c3fddc' } } };
room.backdrop = { towersW: [180, 860], holesW: [700], glowW: 700, noSteam: true };
room.front = A_front(room);
const post = (x, top) => ({ type: 'A_pipe', x, y: F, len: F - top, thick: 3, z: -6 });
room.props = [
  // the Spire plinth (behind the scaffold) and buttresses
  { type: 'A_column', x: 704, y: 112, w: 150, h: 70, capital: false, base: false, seed: 31, z: -34, dark: 0.75 },
  { type: 'A_column', x: 704, y: F, w: 128, h: 368, seed: 33, z: -32, dark: 0.8, capital: false, rimSide: 'left' },
  { type: 'A_facade', x: 590, y: F, w: 70, h: 430, seed: 45, cornice: 110, z: -30, rimSide: 'left' },
  { type: 'A_facade', x: 820, y: F, w: 70, h: 430, seed: 46, cornice: 110, z: -30, rimSide: 'right' },
  // west wall + mural ledge
  { type: 'A_column', x: 52, y: F, w: 52, h: 260, seed: 35, z: -22, rimSide: 'right' },
  { type: 'A_statue', x: 104, y: 192, seed: 14, h: 58, z: -6 },
  { type: 'A_banner', x: 40, y: 58, w: 16, h: 50, seed: 3, color: 'red' },
  { type: 'A_column', x: 250, y: F, w: 34, h: 300, seed: 37, dark: 0.5, z: -28, rimSide: 'right' },
  // scaffold posts under the one-way decks (cols 28-37)
  post(452, 224), post(532, 256), post(596, 192),   // R3: 2-tile stair rows 28..12
  // chains from the overhang
  { type: 'A_chain', x: 300, y: 46, len: 150, sway: 12 },
  { type: 'A_chain', x: 560, y: 46, len: 90, sway: 10 },
  { type: 'A_chain', x: 820, y: 46, len: 200, sway: 14 },
  { type: 'A_chain', x: 880, y: 46, len: 70, sway: 18 },
  // floor
  { type: 'A_boulders', x: 300, y: F + 2, w: 110, h: 46, seed: 73, count: 14, rmin: 7, rmax: 14, wide: 1.6, z: -10 },
  { type: 'A_boulders', x: 900, y: F + 2, w: 100, h: 70, shape: 'right', seed: 74, count: 16, rmin: 8, rmax: 16, wide: 1.6, z: -12 },
  { type: 'A_rubble', x: 160, y: F, w: 34, count: 4, seed: 75 },
  { type: 'A_rubble', x: 640, y: F, w: 40, count: 4, seed: 76 },
  { type: 'A_column', x: 924, y: F, w: 48, h: 280, seed: 39, z: -22, rimSide: 'left' },
  // E ledge (row 22) to the exit: rubble lip + a lamp at the door
  { type: 'A_rubble', x: 690, y: 352, w: 30, count: 3, seed: 77, rmax: 5 },
  { type: 'A_lamp', x: 920, y: 352, h: 46, litBy: 'A2_lamplighters_rest' },
  ...lamps(base),
];
room.lights = [
  ...A_LIGHTS,
  { x: 704, y: 10, color: '#9ff0de', radius: 200, intensity: 0.7, z: 40, halo: 0.4, k: 10 },
  { x: T(3), y: 170, color: '#ffb36b', radius: 60, intensity: 0.4, z: 20, halo: 0.3, shadow: false },
];
room.emitters = [motes(40, 60, 880, 400, 7), { preset: 'mote', x: 676, y: 10, w: 56, h: 30, rate: 3, over: { color: ['#c3fddc', '#89a692'], vy: [8, 20] } }];
export default room;
