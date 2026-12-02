// D2 Boiler Yard — dressed by district-C/D. Domed boilers with red status lamps, huge pipe elbows, the high
// gantry under the iron block, steam vents, pipe racks under the roof beam, black smoke out into the sunset.
import base from './D2_boiler_yard.base.js';
import { layersD, fgD, dMarkers, blackSmoke } from '../../districts/D.js';

const layers = [
  ...layersD(base, { seed: 1402, sy: 10 }),
  blackSmoke(470, 30, { parallax: 1, w: 60, h: 140, seed: 1411, drift: [-0.4], hard: 0.55 }),
  blackSmoke(1012, 30, { parallax: 1, w: 50, h: 120, seed: 1412, drift: [-0.5], hard: 0.55 }),
];

const props = [
  ...dMarkers(base),
  // big domed boilers against the back (world plane, behind the play space)
  { type: 'D_boiler', x: 470, y: 208, w: 140, h: 192, seed: 1421, rim: 1, lamps: 2, greeble: true, z: -40, tint: [0.55, 0.55, 0.62, 1] },
  { type: 'D_boiler', x: 840, y: 208, w: 150, h: 190, seed: 1422, rim: 1, lamps: 2, greeble: true, z: -40, tint: [0.55, 0.55, 0.62, 1] },
  { type: 'D_boiler', x: 1330, y: 208, w: 130, h: 190, seed: 1423, rim: 1, lamps: 2, greeble: true, z: -40, tint: [0.55, 0.55, 0.62, 1] },
  { type: 'D_stack', x: 200, y: 160, w: 40, h: 150, seed: 1427, rim: 1, ribbed: true, z: -41, tint: [0.55, 0.55, 0.62, 1] },
  { type: 'D_stack', x: 1012, y: 208, w: 30, h: 210, seed: 1424, rim: 1, ribbed: true, greeble: true, z: -42 },
  { type: 'D_tank', x: 660, y: 208, w: 60, h: 70, seed: 1425, rim: 1, iron: true, z: -38 },
  // the boiler sitting on the plinth (x 128-304, top y 160)
  { type: 'D_boiler', x: 222, y: 160, w: 84, h: 70, seed: 1426, rim: 1, lamps: 1, domeH: 16, rail: false, z: -20 },
  { type: 'D_furnace_door', x: 326, y: 208, w: 30, h: 40, z: -12, radius: 60 },
  // pipe elbows
  { type: 'D_pipe', x: 586, y: 208, w: 110, h: 110, thick: 16, path: [[8, 110], [8, 24], [110, 24]], radius: 18, rim: 1, flange: 26, rust: 0.3, z: -34 },
  { type: 'D_pipe', x: 1180, y: 208, w: 90, h: 120, thick: 12, path: [[0, 20], [70, 20], [70, 120]], radius: 14, rim: 1, flange: 22, rust: 0.4, z: -33 },
  { type: 'D_pipe', x: 360, y: 208, w: 18, h: 190, thick: 10, path: [[9, 0], [9, 190]], rim: 1, flange: 24, z: -30 },
  // high gantry hung under the iron block (x 1024-1168, y 64-80)
  { type: 'D_gantry', x: 1016, y: 80, w: 160, h: 46, depth: 10, seed: 1431, chains: 2, legs: [], rim: 1, cell: 10, z: -9 },
  // pipe racks under the roof beam, machines on the floor
  { type: 'D_pipe_rack', x: 40, y: 16, w: 560, n: 3, seed: 1441, z: -30 },
  { type: 'D_pipe_rack', x: 720, y: 16, w: 680, n: 2, seed: 1442, z: -30 },
  { type: 'D_machine', x: 740, y: 208, w: 70, h: 44, seed: 1443, rim: 1, lamps: 2, z: -28 },
  { type: 'D_machine', x: 1100, y: 208, w: 56, h: 36, seed: 1444, rim: 1, lamps: 1, z: -26 },
  { type: 'D_valve_wheel', x: 360, y: 150, r: 6 },
  { type: 'D_valve_wheel', x: 1240, y: 180, r: 5 },
  { type: 'D_lamp_box', x: 640, y: 120, color: '#ff4030', radius: 50, intensity: 0.7 },
  { type: 'D_lamp_box', x: 1060, y: 110, color: '#ff4030', radius: 50, intensity: 0.7 },
  { type: 'D_bucket', x: 92, y: 208 },
  { type: 'D_chain', x: 560, y: 16, len: 60, seed: 4 },
  { type: 'D_chain', x: 1400, y: 16, len: 90, seed: 5 },
];

const lights = [
  { type: 'dir', dir: [-0.75, 0.65], color: '#ffb08a', intensity: 0.35, z: 0.3, shadow: false },
  { x: 672, y: 0, color: '#ffb08a', radius: 150, intensity: 0.5, z: 40, halo: 0.25, shadow: false },
];
const emitters = [
  { preset: 'steam', x: 560, y: 206, w: 8, h: 2, rate: 2 },
  { preset: 'steam', x: 980, y: 206, w: 8, h: 2, rate: 1.6 },
  { preset: 'steam', x: 1268, y: 90, w: 6, h: 2, rate: 1 },
  { preset: 'spark', x: 326, y: 190, w: 20, h: 6, rate: 0.6 },
  { preset: 'mote', x: 720, y: 140, w: 1400, h: 100, rate: 1.5, over: { color: ['#ffc0a0', '#ff9a8a'] } },
];

export default { ...base, layers, fg: fgD(base), props, lights, emitters, wind: [-6, -2] };
