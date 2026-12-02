// E5 Pump Hall — secret shard room. A dim machinery hall: the pump block is fed by fat rusted pipes from the
// walls and ceiling, valve wheels and glowing biolum gauges are the only light besides the shard.
import base from './E5_pump_hall.base.js';
import { E_LIGHTS } from '../../districts/E.js';
import { motes } from '../../districts/A/dress.js';

const F = 256;
const room = { ...base, env: { ambient: { sky: '#3a6a74', ground: '#060c10', strength: 0.5 } } };
room.backdrop = { shafts: [], gearsW: [[120, 150, 30], [380, 140, 40]], glowW: 260 };
room.props = [
  { type: 'E_column', x: 40, y: F, w: 40, h: 240, capY: 30, seed: 61, z: -22, rimSide: 'right' },
  { type: 'E_column', x: 440, y: F, w: 40, h: 240, capY: 50, seed: 62, z: -22, rimSide: 'left' },
  { type: 'E_pipe', x: 200, y: 176, len: 150, thick: 9, seed: 11, z: -10 },
  { type: 'E_pipe', x: 330, y: 176, len: 150, thick: 7, seed: 12, z: -10 },
  { type: 'E_pipe', x: 80, y: 60, len: 140, thick: 8, vertical: false, seed: 13, z: -12 },
  { type: 'E_pipe', x: 300, y: 96, len: 150, thick: 6, vertical: false, seed: 14, z: -12 },
  { type: 'E_gear', x: 214, y: 170, r: 9, seed: 81, z: -6, spokes: 4 },
  { type: 'E_gear', x: 318, y: 140, r: 12, seed: 82, z: -6, spokes: 5 },
  { type: 'E_gauge', x: 264, y: 150, r: 7, angle: -2.2 },
  { type: 'E_gauge', x: 296, y: 152, r: 5, angle: -0.4, intensity: 0.35 },
  { type: 'E_gauge', x: 120, y: 120, r: 6, angle: 0.6, intensity: 0.3 },
  { type: 'E_vine', x: 60, y: 32, len: 90, seed: 51 }, { type: 'E_vine', x: 400, y: 32, len: 70, seed: 52 },
  { type: 'E_kelp', x: 170, y: F, h: 40, w: 20, seed: 61 },
  { type: 'E_bio_lamp', x: 420, y: F, seed: 62, h: 14, intensity: 0.4 },
  { type: 'E_bubbles', x: 130, y: 250, rate: 1 },
];
room.lights = [{ ...E_LIGHTS[0], intensity: 0.25 }, E_LIGHTS[1]];
room.emitters = [motes(20, 40, 440, 200, 4, { color: ['#9ffff0', '#5fd8c4'], vy: [-6, -1], emissive: 1.4 })];
export default room;
