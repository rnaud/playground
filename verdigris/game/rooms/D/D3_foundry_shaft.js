// D3 Foundry Shaft — dressed by district-C/D (R3 art round). A tall foundry hall open to the sunset: tall arched
// windows high in both shafts show the refinery skyline, solid banded #ffb08a light bars slant down across the
// iron plate walls, boilers and pipe stacks stand against the walls, crucibles hang on chains, the furnace mouth
// at the bottom adds a warm floor pool, violet floor haze.
import base from './D3_foundry_shaft.base.js';
import { dMarkers, layersD, doorPlugs, floorHaze, AMB_D_IN } from '../../districts/D.js';

const props = [
  ...dMarkers(base),
  ...doorPlugs(base),
  // upper hall (y 16-208): four tall sunset windows
  { type: 'D_backwall', x: 16, y: 16, w: 448, h: 192, seed: 1501, ribEvery: 112, girderY: 170,
    windows: [[30, 20, 52, 130], [130, 20, 52, 130], [270, 20, 52, 130], [370, 20, 52, 130]], z: -45 },
  { type: 'D_shaft', x: 60, y: 60, w: 100, h: 148, bars: 2, slope: 0.5, z: 5 },
  { type: 'D_shaft', x: 290, y: 60, w: 100, h: 148, bars: 2, slope: 0.5, z: 5 },
  { type: 'D_chain', x: 230, y: 16, len: 110, seed: 6 },
  { type: 'D_machine', x: 110, y: 208, w: 80, h: 46, seed: 1502, rim: 1, lamps: 2, z: -28 },
  { type: 'D_bucket', x: 260, y: 208 },
  // shaft (y 208-752): high windows in both shafts, machinery standing against the walls below
  { type: 'D_backwall', x: 16, y: 208, w: 448, h: 544, seed: 1511, ribEvery: 104, girderY: 230,
    windows: [[30, 60, 50, 120], [120, 60, 50, 120], [276, 76, 50, 110], [370, 76, 50, 110], [40, 320, 40, 90], [380, 330, 40, 90]], greeble: 0.2, z: -46 },
  { type: 'D_shaft', x: 50, y: 300, w: 90, h: 180, bars: 2, slope: 0.45, z: 5 },
  { type: 'D_shaft', x: 300, y: 310, w: 90, h: 170, bars: 2, slope: 0.4, z: 5 },
  { type: 'D_boiler', x: 90, y: 752, w: 100, h: 150, seed: 1513, rim: 1, lamps: 1, greeble: true, z: -44 },
  { type: 'D_stack', x: 420, y: 752, w: 30, h: 230, seed: 1514, rim: 1, ribbed: true, z: -44 },
  { type: 'D_tank', x: 180, y: 752, w: 40, h: 70, seed: 1515, rim: 1, iron: true, z: -43 },
  // crucibles + chains hanging in the shafts (kept clear of the pillar faces you climb)
  { type: 'D_chain', x: 120, y: 240, len: 120, seed: 7 },
  { type: 'D_ladle', x: 120, y: 368, w: 34, h: 26, molten: true },
  { type: 'D_chain', x: 380, y: 224, len: 210, seed: 8 },
  { type: 'D_ladle', x: 380, y: 440, w: 30, h: 24 },
  { type: 'D_chain', x: 300, y: 224, len: 60, seed: 9, hook: true },
  { type: 'D_pipe', x: 196, y: 752, w: 16, h: 240, thick: 8, path: [[8, 0], [8, 240]], rim: 1, flange: 30, z: -30 },
  // the furnace mouth at the bottom of the shaft, slag buckets
  { type: 'D_furnace_door', x: 330, y: 752, w: 48, h: 64, z: -12, radius: 120 },
  { type: 'D_bucket', x: 400, y: 752, molten: true },
  { type: 'D_bucket', x: 240, y: 752 },
  floorHaze(208, 16, 368, { seed: 31 }), floorHaze(752, 16, 464, { seed: 32 }),
];

const lights = [
  { type: 'dir', dir: [0.6, 0.8], color: '#ffb08a', intensity: 0.35, z: 0.3, shadow: false },
  { x: 330, y: 760, color: '#ff7030', radius: 240, intensity: 0.8, z: 30, halo: 0.3, shadow: false, flicker: 0.08, flickerHz: 2 },
  { x: 120, y: 100, color: '#ffb08a', radius: 180, intensity: 0.5, z: 40, halo: 0.25, shadow: false },
  { x: 340, y: 110, color: '#ffb08a', radius: 180, intensity: 0.5, z: 40, halo: 0.25, shadow: false },
  { x: 120, y: 330, color: '#ffb08a', radius: 160, intensity: 0.4, z: 40, halo: 0.2, shadow: false },
  { x: 350, y: 340, color: '#ffb08a', radius: 160, intensity: 0.4, z: 40, halo: 0.2, shadow: false },
];
const emitters = [
  { preset: 'ember', x: 330, y: 740, w: 200, h: 10, rate: 2.5 },
  { preset: 'dust', x: 240, y: 120, w: 400, h: 140, rate: 1, over: { color: ['#ffc0a0', '#c08070'] } },
];

export default { ...base, layers: layersD(base, { seed: 1503, sy: -60 }), fg: [], props, lights, emitters,
  env: { ...(base.env || {}), ambient: AMB_D_IN } };
