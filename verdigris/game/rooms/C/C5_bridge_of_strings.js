// C5 Bridge of Strings — dressed by district-C/D. The long view (ref3): bridges and towers receding over a
// glowing smog sea, ruined tower stubs at both ends, catenary lamp strings between the hook rings, broken
// rope-bridge remnants hanging from them, the stone pier with its lamp, Rustfall's sunset glow far east.
import base from './C5_bridge_of_strings.base.js';
import { layersC, fgC, cMarkers, smogBank, smokeLayer } from '../../districts/C.js';

const H = base.hooks; // [328,104] [552,104] [824,104] [1048,104] [440,120] [936,120]
const ring = (i) => [H[i].x, H[i].y + 6];
const str = (a, b, sag, o = {}) => ({ type: 'C_stringlights', x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(b[0] - a[0]), dy: (b[0] > a[0] ? b[1] - a[1] : a[1] - b[1]), sag, z: -9, ...o });

const layers = [
  // Rustfall's sunset glow low on the far east horizon
  smogBank({ parallax: 0.03, y: 150, h: 120, edge: 20, puff: 80, density: 0.55, maxA: 0.6, top: '#3a4a40', bot: '#c0705a', hi: '#ffb08a', scale: 0.015, speed: 0.01, seed: 7, floor: 0.2, x0: 380, x1: 560 }),
  ...layersC(base, { seed: 505, near2: false }),
  // the smog sea right under the play line, brightest in the gaps
  smogBank({ parallax: 0.95, y: 222, h: 36, edge: 12, puff: 50, density: 0.9, maxA: 0.92, top: '#2f8a75', bot: '#6ad8c2', hi: '#c0fff0', scale: 0.03, speed: 0.06, seed: 51, floor: 0.5 }),
  smokeLayer(1250, 120, { parallax: 0.9, h: 120, w: 50, seed: 52, drift: [0.4], ramp: ['#0c3c33', '#145046', '#1e6555', '#2c7a66', '#46a088'] }),
];

const props = [
  ...cMarkers(base),
  // tower stubs at both ends (bottoms hidden behind the ledges)
  { type: 'C_building', x: 120, y: 230, w: 150, h: 170, seed: 5101, roof: 'flat', tiers: 2, floorH: 11, bay: 7, lit: 0.24, turret: true, tone: -0.04, z: -34, fog: 0.08, signs: 1, clutter: 2 },
  { type: 'C_scaffold', x: 214, y: 214, w: 28, h: 90, seed: 5102, z: -33, fog: 0.06 },
  { type: 'C_building', x: 1320, y: 230, w: 170, h: 190, seed: 5103, roof: 'spire', tiers: 3, floorH: 11, bay: 7, lit: 0.2, green: 0.2, turret: true, tone: -0.04, z: -34, fog: 0.08, arched: 2, archW: 8, archH: 30 },
  { type: 'C_railing', x: 120, y: 208, w: 200, h: 7, z: -3 },
  { type: 'C_railing', x: 1290, y: 208, w: 220, h: 7, z: -3 },
  { type: 'C_crates', x: 40, y: 208, w: 28, h: 16, seed: 51 },
  { type: 'C_crates', x: 1410, y: 208, w: 24, h: 14, seed: 53 },
  // pier: railing stubs
  { type: 'C_railing', x: 660, y: 208, w: 24, h: 7, z: -3 },
  { type: 'C_railing', x: 722, y: 208, w: 20, h: 7, z: -3 },
  // catenary lamp strings: west post -> rings -> pier post -> rings -> east post
  str([108, 176], ring(0), 18), str(ring(0), ring(4), 10), str(ring(4), ring(1), 10), str(ring(1), [692, 176], 22),
  str([700, 176], ring(2), 22), str(ring(2), ring(5), 10), str(ring(5), ring(3), 10), str(ring(3), [1284, 176], 18),
  // broken rope-bridge remnants hanging from some rings
  { type: 'C_rope_remnant', x: H[0].x, y: H[0].y + 8, len: 56, seed: 1 },
  { type: 'C_rope_remnant', x: H[5].x, y: H[5].y + 8, len: 40, seed: 2 },
  { type: 'C_rope_remnant', x: H[3].x, y: H[3].y + 8, len: 70, seed: 3 },
  // frayed rope stumps on the ledge edges
  { type: 'C_rope_remnant', x: 236, y: 208, len: 30, seed: 4 },
  { type: 'C_rope_remnant', x: 1172, y: 208, len: 36, seed: 5 },
];

const front = [
  smogBank({ parallax: 1, y: 236, h: 18, edge: 6, puff: 34, density: 0.6, maxA: 0.5, top: '#3a9a84', bot: '#62d5c0', hi: '#a0f0dc', scale: 0.045, speed: 0.08, seed: 57, x0: 240, x1: 1168 }),
];
const lights = [
  { type: 'dir', dir: [0.15, 1], color: '#62d5c0', intensity: 0.5, z: 0.25, shadow: false },
  { x: 450, y: 320, color: '#62d5c0', radius: 240, intensity: 0.6, z: 30, halo: 0.25, shadow: false },
  { x: 950, y: 320, color: '#62d5c0', radius: 240, intensity: 0.6, z: 30, halo: 0.25, shadow: false },
  { x: 1400, y: 120, color: '#ffb08a', radius: 160, intensity: 0.18, z: 40, halo: 0.2, shadow: false },
];
const emitters = [
  { preset: 'mote', x: 450, y: 200, w: 400, h: 80, rate: 1.2 },
  { preset: 'mote', x: 950, y: 200, w: 400, h: 80, rate: 1.2 },
  { preset: 'drip', x: 720, y: 2, w: 1440, h: 0, rate: 5 },
];

export default { ...base, layers, front, fg: fgC(base), props, lights, emitters, wind: [14, -2] };
