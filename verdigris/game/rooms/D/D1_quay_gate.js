// D1 Quay Gate — dressed by district-C/D. Rustfall entrance + save (ref4 alt): a stone quay at sunset, the
// refinery skyline in pink haze, an overhead gantry stub dripping chains, a sealed arched tower door on the east,
// boiler + stack machinery against the west wall, two lamp posts, black smoke into the sunset.
import base from './D1_quay_gate.base.js';
import { layersD, fgD, dMarkers, blackSmoke, haze } from '../../districts/D.js';

const layers = [
  ...layersD(base, { seed: 1301 }),
];

const props = [
  ...dMarkers(base, { lamp: { h: 36 } }),
  // colossal near-silhouette masses (ref4 scale: 150-250 px, dark iron, sunset rim on right/top, red lamps)
  { type: 'D_stack', x: 96, y: 208, w: 58, h: 260, seed: 1321, rim: 1, bandStep: 22, rust: 0.15, greeble: true, z: -40, tint: [0.55, 0.55, 0.62, 1] },
  { type: 'D_boiler', x: 40, y: 208, w: 96, h: 200, seed: 1322, rim: 1, lamps: 2, z: -38, greeble: true, tint: [0.55, 0.55, 0.62, 1] },
  { type: 'D_tank', x: 150, y: 120, w: 60, h: 64, seed: 1325, rim: 1, dark: 0.72, z: -36 },
  { type: 'D_pipe', x: 160, y: 208, w: 90, h: 120, thick: 16, path: [[0, 16], [60, 16], [60, 120]], radius: 16, rim: 1, flange: 24, rust: 0.3, z: -32, tint: [0.55, 0.55, 0.62, 1] },
  { type: 'D_machine', x: 268, y: 208, w: 70, h: 48, seed: 1323, rim: 1, lamps: 2, z: -30 },
  { type: 'D_boiler', x: 470, y: 208, w: 120, h: 190, seed: 1326, rim: 1, lamps: 2, greeble: true, z: -42, tint: [0.55, 0.55, 0.62, 1] },
  { type: 'D_stack', x: 545, y: 208, w: 26, h: 230, seed: 1327, rim: 1, ribbed: true, z: -43, tint: [0.55, 0.55, 0.62, 1] },
  // iron plug behind the hatch pit (no sky panel under the floor)
  { type: 'D_backwall', x: 160, y: 208, w: 64, h: 64, seed: 1328, ribEvery: 0, girder: false, stone: true, dark: 0.18, z: -46 },
  // quay furniture
  { type: 'D_bollard', x: 330, y: 208 },
  { type: 'D_bollard', x: 560, y: 208 },
  { type: 'D_bucket', x: 700, y: 208 },
  { type: 'D_lamp_box', x: 366, y: 208, color: '#ff4030', radius: 40, intensity: 0.6 },
  // the sealed tower door under the gantry stub (stub is solid at y 48-80, x 704-944)
  { type: 'D_fortress_wall', x: 862, y: 208, w: 150, h: 128, seed: 1331, doorW: 56, doorH: 78, doorX: 52, cornice: 10, midCornice: 30, z: -16 },
  { type: 'D_pipe', x: 750, y: 208, w: 16, h: 128, thick: 8, path: [[8, 0], [8, 128]], rim: 1, flange: 22, z: -15 },
  // chains hanging off the stub
  { type: 'D_chain', x: 728, y: 80, len: 44, seed: 1 },
  { type: 'D_chain', x: 784, y: 80, len: 70, seed: 2, hook: false },
  { type: 'D_chain', x: 936, y: 80, len: 30, seed: 3 },
  { type: 'D_valve_wheel', x: 956, y: 150, r: 5 },
];

const front = [
  haze({ parallax: 1, y: 196, h: 14, edge: 5, puff: 30, density: 0.35, maxA: 0.32, top: '#a86a80', bot: '#e09a9a', hi: '#ffc0a8', seed: 13 }),
];

const layersPlus = [
  ...layers,
  blackSmoke(92, 4, { parallax: 1, w: 50, h: 120, seed: 1341, drift: [-0.5], hard: 0.55 }),
];

const lights = [
  { type: 'dir', dir: [-0.75, 0.65], color: '#ffb08a', intensity: 0.45, z: 0.3, shadow: false },
  { x: 900, y: 40, color: '#ff9a7a', radius: 260, intensity: 0.35, z: 60, halo: 0.2, shadow: false },
];
const emitters = [
  { preset: 'steam', x: 118, y: 120, w: 10, h: 4, rate: 1.4 },
  { preset: 'ember', x: 92, y: 10, w: 26, h: 4, rate: 0.5, over: { color: ['#ffb070', '#ff7040'] } },
  { preset: 'mote', x: 480, y: 160, w: 900, h: 80, rate: 1.2, over: { color: ['#ffc0a0', '#ff9a8a'] } },
];

export default { ...base, layers: layersPlus, front, fg: fgD(base), props, lights, emitters,
  tileStyle: { kind: 'D_iron', seed: 13, stoneRow: 13 }, wind: [-8, -2] };
