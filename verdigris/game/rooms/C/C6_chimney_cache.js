// C6 Chimney Cache — dressed by district-C/D. A soot-dark attic loft under the roof: rafters, the chimney
// breast around the shaft from C2, crates, a lamplighter's forgotten kit, one warm lamp, dust in the air.
import base from './C6_chimney_cache.base.js';
import { cMarkers } from '../../districts/C.js';

const props = [
  ...cMarkers(base, { walllamp: { radius: 110, intensity: 1.1 } }),
  { type: 'C_backwall', x: 16, y: 64, w: 448, h: 80, seed: 61, pil: 0, course: 40, soot: 0.3, windows: [[56, 14, 12, 26, 'green'], [400, 12, 10, 22, 'dark']], z: -46 },
  { type: 'C_attic', x: 16, y: 64, w: 448, h: 80, z: -30 },
  { type: 'C_chimney_breast', x: 216, y: 144, w: 64, h: 80 },
  // soot-brick lining of the chimney shaft down to C2 (no black hole)
  { type: 'C_backwall', x: 192, y: 144, w: 48, h: 128, seed: 62, pil: 0, course: 32, soot: 0.15, z: -46 },
  { type: 'C_crates', x: 60, y: 144, w: 34, h: 20, seed: 61 },
  { type: 'C_crates', x: 300, y: 144, w: 22, h: 12, seed: 63 },
  { type: 'C_lamplighter_kit', x: 420, y: 144 },
  { type: 'C_laundry', x: 112, y: 70, w: 70, dy: 4, sag: 5, seed: 13 },
  { type: 'C_hang_lantern', x: 150, y: 64, len: 12, intensity: 0.45, light: true },
];
const lights = [
  { x: 360, y: 120, color: '#ff9a50', radius: 50, intensity: 0.4, z: 20, halo: 0.3, shadow: false },
  { x: 248, y: 120, color: '#ffb070', radius: 200, intensity: 0.35, z: 40, halo: 0.1, shadow: false },
  { x: 62, y: 90, color: '#62d5c0', radius: 70, intensity: 0.4, z: 30, halo: 0.2, shadow: false },
];
const emitters = [
  { preset: 'dust', x: 240, y: 110, w: 420, h: 60, rate: 1.4, over: { gravity: 1, vy: [-3, 3], vx: [-3, 3], life: [3, 6], color: ['#8a7a60', '#5a6a58'] } },
  { preset: 'ember', x: 228, y: 140, w: 30, h: 4, rate: 0.5 },
];
// soot-dark: low ambient, no parallax city (enclosed attic)
export default { ...base, props, lights, emitters, layers: [], fg: [], tileStyle: { kind: 'C_brick', seed: 61, windows: 0, facade: false },
  env: { ...(base.env || {}), ambient: { sky: '#3a7a68', ground: '#5a8a70', strength: 1.0 }, sky: { stops: ['#020806', '#04100c', '#061812'], steps: 20 } } };
