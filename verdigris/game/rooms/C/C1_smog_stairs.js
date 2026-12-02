// C1 Smog Stairs — dressed by district-C/D. A stairwell gap between two tenements: their back facades with
// fire escapes flank the climb, the city glows through the gap, laundry strung across, smog brightening below.
import base from './C1_smog_stairs.base.js';
import { layersC, cMarkers, smokeLayer, smogBank } from '../../districts/C.js';

const P = 0.94; // back-facade parallax (slight depth)
const layers = [
  ...layersC(base, { seed: 101, bridge: true }),
  smokeLayer(250, 150, { parallax: 0.7, h: 140, w: 60, seed: 5, drift: [0.5], ramp: ['#0c3c33', '#145046', '#1e6555', '#2c7a66', '#46a088'] }),
];

const props = [
  ...cMarkers(base),
  // flanking tenement back facades
  { type: 'C_building', x: 92, y: 600, w: 176, h: 600, seed: 1101, roof: 'flat', tiers: 3, floorH: 12, bay: 7, lit: 0.3, turret: false, tone: -0.08, parallax: P, z: -42, fog: 0.05, oriels: 3, signs: 2, clutter: 2 },
  { type: 'C_building', x: 396, y: 610, w: 160, h: 560, seed: 1102, roof: 'mansard', tiers: 2, floorH: 12, bay: 7, lit: 0.28, green: 0.2, turret: true, tone: -0.08, parallax: P, z: -42, fog: 0.05, clutter: 2, oriels: 2, arched: 2, archW: 9, archH: 40, archY: 300 },
  // fire escapes bolted to them (kept off the platform column)
  { type: 'C_fire_escape', x: 70, y: 340, w: 46, h: 120, flights: 4, parallax: P, z: -30, fog: 0.12 },
  { type: 'C_fire_escape', x: 418, y: 520, w: 42, h: 96, flights: 3, parallax: P, z: -30, fog: 0.12 },
  // laundry across the gap, between platform rows
  { type: 'C_laundry', x: 150, y: 236, w: 190, dy: 14, sag: 14, seed: 3, parallax: 0.97, z: -20 },
  { type: 'C_laundry', x: 176, y: 424, w: 170, dy: -10, sag: 12, seed: 9, parallax: 0.97, z: -20 },
  { type: 'C_stringlights', x: 130, y: 96, w: 220, dy: 20, sag: 16, parallax: 0.97, z: -20 },
  // lanterns under the ledges, a shop sign, a crate stack
  { type: 'C_hang_lantern', x: 72, y: 192, len: 10 },
  { type: 'C_hang_lantern', x: 136, y: 368, len: 18, intensity: 0.75 },
  { type: 'C_hang_lantern', x: 410, y: 272, len: 12, intensity: 0.7 },
  { type: 'C_sign', x: 440, y: 300, side: 'R', w: 12, h: 16, glow: '#ff5a44' },
  { type: 'C_crates', x: 60, y: 528, w: 30, h: 18, seed: 21 },
  { type: 'C_crates', x: 430, y: 432, w: 22, h: 12, seed: 23 },
  { type: 'C_gutter', x: 16, y: 176, w: 112 },
  { type: 'C_gutter', x: 336, y: 256, w: 128 },
];

const front = [
  smogBank({ parallax: 1, y: 512, h: 26, edge: 7, puff: 28, density: 0.5, maxA: 0.45, top: '#2f8a75', bot: '#6ad8c2', hi: '#b4fbe8', scale: 0.04, speed: 0.07, seed: 41, floor: 0.3 }),
];
const fg = [
  { kind: 'sprites', parallax: 1.25, items: [
    { type: 'C_fire_escape', x: 22, y: 628, w: 60, h: 150, flights: 4, tint: [0.03, 0.06, 0.05, 1] },
    { type: 'C_laundry', x: 300, y: 20, w: 200, dy: 30, sag: 18, seed: 33, tint: [0.03, 0.06, 0.05, 1], anchor: 'tl' },
  ] },
];

const lights = [
  { type: 'dir', dir: [0.1, 1], color: '#62d5c0', intensity: 0.4, z: 0.25, shadow: false },
  { x: 240, y: 580, color: '#62d5c0', radius: 260, intensity: 0.7, z: 30, halo: 0.25, shadow: false },
  { x: 240, y: 120, color: '#b4e09a', radius: 120, intensity: 0.25, z: 30, halo: 0.15, shadow: false },
];
const emitters = [
  { preset: 'drip', x: 240, y: 2, w: 440, h: 0, rate: 4 },
  { preset: 'drip', x: 64, y: 194, w: 110, h: 0, rate: 1.5 },
  { preset: 'drip', x: 400, y: 274, w: 120, h: 0, rate: 1.5 },
  { preset: 'mote', x: 240, y: 460, w: 400, h: 140, rate: 1.5 },
];

export default { ...base, layers, front, fg, props, lights, emitters, wind: [10, -2] };
