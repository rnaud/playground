// D5 Matron Vestibule — dressed by district-C/D. The furnace bay before the arena: firebrick wall with two
// banked furnace mouths flanking the Wayflame altar, slag buckets, pipe racks, two red lamps, and the
// Matron's furnace glow pulsing through the west door.
import base from './D5_matron_vestibule.base.js';
import { dMarkers } from '../../districts/D.js';

const props = [
  ...dMarkers(base),
  { type: 'D_furnace_wall', x: 16, y: 32, w: 448, h: 176, mouths: 2, spouts: 0, ribEvery: 112, seed: 1701, heat: 0.55, runnels: false, mouthW: 50, mouthH: 50, z: -45 },
  { type: 'D_pipe_rack', x: 16, y: 34, w: 448, n: 3, seed: 1702, z: -30 },
  { type: 'D_bucket', x: 70, y: 208, molten: true },
  { type: 'D_bucket', x: 96, y: 208 },
  { type: 'D_bucket', x: 412, y: 208, molten: true },
  { type: 'D_chain', x: 180, y: 32, len: 50, seed: 14 },
  { type: 'D_chain', x: 320, y: 32, len: 80, seed: 15, hook: false },
  { type: 'D_valve_wheel', x: 440, y: 160, r: 5 },
];

const lights = [
  // banked mouths
  { x: 128, y: 170, color: '#ff7030', radius: 110, intensity: 0.7, z: 20, halo: 0.4, shadow: false, flicker: 0.1, flickerHz: 2 },
  { x: 352, y: 170, color: '#ff7030', radius: 110, intensity: 0.7, z: 20, halo: 0.4, shadow: false, flicker: 0.1, flickerHz: 2.3 },
  // the arena furnace pulsing through the west door
  { x: 0, y: 184, color: '#ff8a40', radius: 160, intensity: 1.1, z: 20, halo: 0.5, shadow: false, flicker: 0.35, flickerHz: 0.6 },
];
const emitters = [
  { preset: 'ember', x: 12, y: 200, w: 12, h: 40, rate: 1.5, over: { vx: [10, 30] } },
  { preset: 'dust', x: 240, y: 120, w: 420, h: 80, rate: 0.8, over: { color: ['#ffb070', '#a06040'] } },
];

export default { ...base, layers: [], fg: [], props, lights, emitters,
  env: { ...(base.env || {}), ambient: { sky: '#5a4a60', ground: '#8a4030', strength: 0.5 }, sky: { stops: ['#1a0c0c', '#2a1210', '#3a1a14'], steps: 20 } } };
