// D4 Slag Gantries — dressed by district-C/D. Ref4 gantries: a crane rail across the top with its trolley and
// hook, ladles on chains, the lethal slag pool as a glowing molten band lighting everything from below,
// high arched windows onto the sunset refinery, steam and embers off the slag.
import base from './D4_slag_gantries.base.js';
import { layersD, dMarkers, blackSmoke } from '../../districts/D.js';

const props = [
  ...dMarkers(base),
  // back walls: two plates with high arched windows (the sunset layers show through), dark low down
  { type: 'D_backwall', x: 16, y: 16, w: 464, h: 464, seed: 1601, ribEvery: 116, girderY: 150,
    windows: [[60, 30, 46, 100], [200, 30, 46, 100], [340, 30, 46, 100]], slits: [[90, 230, 10, 40], [300, 230, 10, 40]], greeble: 0.25, dark: 0.04, z: -45 },
  { type: 'D_backwall', x: 480, y: 16, w: 464, h: 464, seed: 1602, ribEvery: 116, girderY: 150,
    windows: [[40, 30, 46, 100], [300, 30, 46, 100]], slits: [[180, 40, 10, 50], [210, 40, 10, 50], [400, 230, 10, 40]], greeble: 0.3, dark: 0.04, z: -45 },
  // crane rail + trolleys
  { type: 'D_crane', x: 16, y: 40, w: 928, trolleyX: 610, len: 90, z: -26 },
  { type: 'D_ladle', x: 160, y: 50, w: 30, h: 24, z: -24 },
  // ladles on chains over the pool (decor, kept away from the ring line y 222-258)
  { type: 'D_chain', x: 700, y: 16, len: 130, seed: 11 },
  { type: 'D_ladle', x: 700, y: 146, w: 36, h: 28, molten: true },
  { type: 'D_chain', x: 140, y: 16, len: 260, seed: 12, hook: false },
  { type: 'D_chain', x: 560, y: 136, len: 70, seed: 13 },
  // the slag pool over the spike row (x 160-848, y 464)
  { type: 'D_slag', x: 160, y: 464, w: 688, h: 16 },
  // west landing + east floor kit
  { type: 'D_bucket', x: 60, y: 480, molten: true },
  { type: 'D_bucket', x: 100, y: 480 },
  { type: 'D_furnace_door', x: 900, y: 480, w: 36, h: 48, z: -12 },
  { type: 'D_pipe_rack', x: 760, y: 280, w: 180, n: 2, seed: 1611, z: -30 },
  { type: 'D_machine', x: 900, y: 208, w: 56, h: 30, seed: 1612, rim: 1, lamps: 1, z: -24 },
  { type: 'D_lamp_box', x: 470, y: 128, color: '#ff4030', radius: 40, intensity: 0.6, z: -3 },
  { type: 'D_valve_wheel', x: 600, y: 400, r: 6 },
];

const layers = [
  ...layersD(base, { seed: 1603 }),
  blackSmoke(380, 420, { parallax: 1, w: 70, h: 180, seed: 1621, drift: [-0.2], hard: 0.4, ramp: ['#3a2026', '#4a2a30', '#5c343a', '#7a4448', '#9a5a58'] }),
];

const lights = [
  { type: 'dir', dir: [-0.75, 0.65], color: '#ffb08a', intensity: 0.35, z: 0.3, shadow: false },
  { x: 480, y: 500, color: '#ff7030', radius: 420, intensity: 0.6, z: 40, halo: 0.2, shadow: false },
];
const emitters = [
  { preset: 'ember', x: 500, y: 458, w: 680, h: 6, rate: 4 },
  { preset: 'steam', x: 300, y: 460, w: 120, h: 4, rate: 1.2, over: { color: ['#c08070', '#a06060'] } },
  { preset: 'steam', x: 700, y: 460, w: 120, h: 4, rate: 1.2, over: { color: ['#c08070', '#a06060'] } },
  { preset: 'spark', x: 700, y: 160, w: 20, h: 4, rate: 0.5 },
];

export default { ...base, layers, fg: [], props, lights, emitters,
  env: { ...(base.env || {}), ambient: { sky: '#7a6a88', ground: '#c05030', strength: 0.85 } } };
