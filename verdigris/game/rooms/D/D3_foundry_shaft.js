// D3 Foundry Shaft — dressed by district-C/D. A tall foundry interior: riveted plate walls, sunset slits high
// up throwing slanted bars of light, crucible ladles and chains hanging down both shafts beside the central
// pillar, molten light welling up from the furnace mouth at the bottom, embers rising.
import base from './D3_foundry_shaft.base.js';
import { dMarkers, layersD } from '../../districts/D.js';

const props = [
  ...dMarkers(base),
  // upper hall (y 16-208): back wall with sunset slits + two arched windows onto the refinery
  { type: 'D_backwall', x: 16, y: 16, w: 448, h: 192, seed: 1501, ribEvery: 112, girderY: 6,
    slits: [[40, 26, 14, 52], [96, 26, 14, 52], [152, 26, 14, 52]], windows: [[300, 34, 44, 120], [380, 34, 44, 120]], greeble: 0.35, z: -45 },
  { type: 'D_shaft', x: 40, y: 78, w: 126, h: 130, bars: 3, slope: 0.45, z: 5 },
  { type: 'D_chain', x: 230, y: 16, len: 110, seed: 6 },
  { type: 'D_machine', x: 120, y: 208, w: 70, h: 40, seed: 1502, rim: 1, lamps: 2, z: -28 },
  { type: 'D_bucket', x: 260, y: 208 },
  // shaft (y 240-752): two dark plate walls either side of the pillar
  { type: 'D_backwall', x: 16, y: 208, w: 448, h: 544, seed: 1511, ribEvery: 104, girderY: 260, dark: 0.04, slits: [[40, 62, 10, 40], [140, 62, 10, 40], [300, 62, 10, 40], [390, 62, 10, 40]], greeble: 0.3, z: -46 },
  { type: 'D_shaft', x: 290, y: 304, w: 60, h: 160, bars: 2, slope: 0.4, z: 5 },
  // crucibles + chains hanging in the shafts (kept clear of the pillar faces you climb)
  { type: 'D_chain', x: 120, y: 240, len: 120, seed: 7 },
  { type: 'D_ladle', x: 120, y: 368, w: 34, h: 26, molten: true },
  { type: 'D_chain', x: 380, y: 224, len: 210, seed: 8 },
  { type: 'D_ladle', x: 380, y: 440, w: 30, h: 24 },
  { type: 'D_chain', x: 300, y: 224, len: 60, seed: 9, hook: true },
  { type: 'D_chain', x: 60, y: 512, len: 70, seed: 10 },
  { type: 'D_pipe', x: 196, y: 752, w: 16, h: 240, thick: 8, path: [[8, 0], [8, 240]], rim: 1, flange: 30, z: -30 },
  { type: 'D_pipe', x: 446, y: 752, w: 16, h: 300, thick: 10, path: [[8, 0], [8, 300]], rim: 1, flange: 30, rust: 0.3, z: -30 },
  // the furnace mouth at the bottom of the shaft, slag buckets
  { type: 'D_furnace_door', x: 330, y: 752, w: 48, h: 64, z: -12, radius: 120 },
  { type: 'D_bucket', x: 400, y: 752, molten: true },
  { type: 'D_bucket', x: 170, y: 752 },
  { type: 'D_lamp_box', x: 120, y: 520, color: '#ff4030', radius: 40, intensity: 0.6 },
];

const lights = [
  { x: 330, y: 760, color: '#ff7030', radius: 300, intensity: 0.9, z: 30, halo: 0.3, shadow: false, flicker: 0.08, flickerHz: 2 },
  { x: 120, y: 760, color: '#ff7030', radius: 200, intensity: 0.5, z: 30, halo: 0.2, shadow: false },
  { x: 100, y: 40, color: '#ffb08a', radius: 150, intensity: 0.45, z: 40, halo: 0.25, shadow: false },
  { x: 360, y: 80, color: '#ffb08a', radius: 120, intensity: 0.35, z: 40, halo: 0.2, shadow: false },
];
const emitters = [
  { preset: 'ember', x: 330, y: 740, w: 200, h: 10, rate: 2.5 },
  { preset: 'ember', x: 110, y: 740, w: 180, h: 10, rate: 1.2 },
  { preset: 'dust', x: 240, y: 120, w: 400, h: 140, rate: 1, over: { color: ['#ffc0a0', '#c08070'] } },
  { preset: 'spark', x: 120, y: 380, w: 20, h: 4, rate: 0.4 },
];

export default { ...base, layers: layersD(base, { seed: 1503, stacks: false, machines: false }), fg: [], props, lights, emitters,
  env: { ...(base.env || {}), ambient: { sky: '#6a5a78', ground: '#7a4030', strength: 0.7 } } };
