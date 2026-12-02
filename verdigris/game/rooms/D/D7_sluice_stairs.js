// D7 Sluice Stairs — dressed by district-C/D. A stone stair shaft down to the waterworks: ashlar back wall,
// iron sluice grates in the east wall throwing slanted bars of sunset across the stairs, big sluice wheels,
// pipes and chains, red lamps, water dripping down toward E1.
import base from './D7_sluice_stairs.base.js';
import { dMarkers } from '../../districts/D.js';

const props = [
  ...dMarkers(base),
  // stone back wall; sluice grates (emissive slits) high on the east side
  { type: 'D_backwall', x: 16, y: 16, w: 448, h: 464, seed: 1901, stone: true, ribEvery: 0, girderY: 200,
    slits: [[400, 30, 30, 70], [400, 300, 30, 60]], greeble: 0.15, z: -45 },
  // sunset bars from the grates, slanting down-left across the stairs
  { type: 'D_shaft', x: 440 - 50 - 100, y: 46, w: 50, h: 200, bars: 3, slope: -0.5, z: 5 },
  { type: 'D_shaft', x: 440 - 50 - 80, y: 316, w: 50, h: 160, bars: 3, slope: -0.5, z: 5 },
  // sluice wheels + pipes
  { type: 'D_sluice_wheel', x: 80, y: 208, r: 16 },
  { type: 'D_sluice_wheel', x: 380, y: 416, r: 12 },
  { type: 'D_pipe', x: 40, y: 480, w: 16, h: 120, thick: 10, path: [[8, 0], [8, 120]], rim: 1, flange: 24, rust: 0.4, z: -30 },
  { type: 'D_pipe', x: 290, y: 272, w: 60, h: 90, thick: 10, path: [[50, 0], [50, 40], [8, 40], [8, 90]], radius: 10, rim: 1, flange: 20, z: -30 },
  { type: 'D_pipe_rack', x: 16, y: 20, w: 170, n: 2, seed: 1902, z: -30 },
  { type: 'D_chain', x: 130, y: 16, len: 70, seed: 18 },
  { type: 'D_chain', x: 360, y: 16, len: 110, seed: 19, hook: false },
  { type: 'D_bucket', x: 100, y: 480 },
  // middle section: the sluice manifold on the back wall (vertical runs only, so nothing reads as a ledge)
  { type: 'D_sluice_wheel', x: 236, y: 330, r: 20, z: -40 },
  { type: 'D_pipe', x: 214, y: 470, w: 16, h: 360, thick: 10, path: [[8, 0], [8, 360]], rim: 1, flange: 30, rust: 0.3, z: -42 },
  { type: 'D_pipe', x: 262, y: 300, w: 40, h: 200, thick: 8, path: [[30, 0], [30, 150], [6, 150], [6, 200]], radius: 8, rim: 1, flange: 24, z: -42 },
  { type: 'D_tank', x: 160, y: 470, w: 34, h: 60, seed: 1903, rim: 1, iron: true, z: -38 },
  { type: 'D_chain', x: 300, y: 304, len: 60, seed: 20 },
  { type: 'D_chain', x: 80, y: 384, len: 50, seed: 21, hook: false },
  { type: 'D_lamp_box', x: 200, y: 250, color: '#ff4030', radius: 50, intensity: 0.6, z: -36 },
  { type: 'D_valve_wheel', x: 222, y: 400, r: 6 },
  { type: 'D_valve_wheel', x: 140, y: 340, r: 5 },
];

const lights = [
  { x: 420, y: 70, color: '#ffb08a', radius: 160, intensity: 0.6, z: 40, halo: 0.3, shadow: false },
  { x: 420, y: 330, color: '#ffb08a', radius: 130, intensity: 0.5, z: 40, halo: 0.25, shadow: false },
  { x: 224, y: 540, color: '#62d5c0', radius: 120, intensity: 0.35, z: 30, halo: 0.2, shadow: false },
];
const emitters = [
  { preset: 'drip', x: 240, y: 18, w: 420, h: 0, rate: 2.5 },
  { preset: 'drip', x: 240, y: 418, w: 200, h: 0, rate: 1.2 },
  { preset: 'mote', x: 330, y: 200, w: 200, h: 200, rate: 1, over: { color: ['#ffc0a0', '#ff9a8a'] } },
];

export default { ...base, layers: [], fg: [], props, lights, emitters, tileStyle: { kind: 'D_iron', seed: 19, stoneRow: 0 },
  env: { ...(base.env || {}), ambient: { sky: '#6a5a78', ground: '#3a4a50', strength: 0.75 }, sky: { stops: ['#140c10', '#1e1216', '#28181c'], steps: 20 } } };
