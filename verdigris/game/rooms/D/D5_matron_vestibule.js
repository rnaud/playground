// D5 Matron Vestibule — dressed by district-C/D. The furnace bay before the arena: firebrick wall with two
// banked furnace mouths flanking the Wayflame altar, slag buckets, pipe racks, two red lamps, and the
// Matron's furnace glow pulsing through the west door.
import base from './D5_matron_vestibule.base.js';
import { dMarkers, layersD, doorPlugs, floorHaze, AMB_D_IN } from '../../districts/D.js';

const props = [
  ...dMarkers(base),
  ...doorPlugs(base),
  // clerestory: a band of sunset windows above the furnace bay
  { type: 'D_backwall', x: 16, y: 32, w: 448, h: 80, seed: 1703, ribEvery: 112, girder: false, windows: [[22, 10, 64, 64], [134, 10, 64, 64], [250, 10, 64, 64], [362, 10, 64, 64]], z: -46 },
  { type: 'D_shaft', x: 50, y: 70, w: 90, h: 120, bars: 2, slope: 0.5, z: 5 },
  { type: 'D_shaft', x: 280, y: 70, w: 90, h: 120, bars: 2, slope: 0.5, z: 5 },
  floorHaze(208, 16, 464, { seed: 51 }),
  { type: 'D_furnace_wall', x: 16, y: 104, w: 448, h: 104, mouths: 2, spouts: 0, ribEvery: 112, seed: 1701, heat: 0.55, runnels: false, mouthW: 46, mouthH: 46, z: -45 },
  { type: 'D_pipe_rack', x: 16, y: 100, w: 448, n: 2, seed: 1702, z: -30 },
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

export default { ...base, layers: layersD(base, { seed: 1704, sy: -30 }), fg: [], props, lights, emitters,
  env: { ...(base.env || {}), ambient: AMB_D_IN } };
