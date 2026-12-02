// game/rooms/A/showcase.js — A_showcase: recreates references/user/ref1-causeway.png (+ locked
// district-A-causeway.png) at the view camera cx=240. Left: dark façade, giant fluted column, warm rock
// cliff, iron lamp; centre: colossal tower in the fog hole, hanging chains; right: boulder outcrop with a
// chain, column mass, lamp; causeway deck over dark water; black foliage in front. Off-view (camera
// pan): Wayflame, statue, ability shrine, gate.
import { A_LIGHTS, A_front } from '../../districts/A.js';
const C = 240;                       // view camera x
const X = (sx) => sx + C;            // world x of a screen x at the view camera

export default {
  id: 'A_showcase', district: 'A',
  view: { cx: C, cy: 0 },
  tiles: [
    '............................................................',
    '............................................................',
    '............................................................',
    '............................................................',
    '............................................................',
    '............................................................',
    '............................................................',
    '............................................................',
    '............................................................',
    '............................................................',
    '............................................................',
    '............................................................',
    '............................................................',
    '############################################################',
    '............................................................',
    '............................................................',
    '............................................................',
  ],
  height: 272,
  spawns: { default: [X(250), 208] },
  wind: [-12, -2],
  env: { water: { y: 224, color: '#0e2c26', reflect: 0.4, depth: 0.05, amp: 1.4, highlight: '#4f9a8c' } },
  backdrop: { towers: [292], steam: [290], holes: [292], glowX: 345 },
  props: [
    // overhead arch spanning the fog hole
    { type: 'A_arch', x: X(282), y: -14, w: 420, h: 58, apex: 14, thick: 15, seed: 81, z: -30 },
    // left mass
    { type: 'A_boulders', x: X(100), y: 210, w: 90, h: 158, shape: 'cliffL', seed: 51, count: 34, rmin: 9, rmax: 24, wide: 1.6, z: -26 },
    { type: 'A_column', x: X(192), y: 208, w: 28, h: 230, seed: 9, dark: 0.55, z: -27, rimSide: 'right' },
    { type: 'A_column', x: X(150), y: 208, w: 54, h: 228, capY: 30, seed: 5, z: -22, rimSide: 'right' },
    { type: 'A_column', x: X(26), y: 208, w: 62, h: 300, seed: 41, balconyY: 128, dark: 0.55, z: -16, rimSide: 'right' },
    { type: 'A_boulders', x: X(170), y: 209, w: 80, h: 34, seed: 52, count: 9, rmin: 5, rmax: 11, z: -10 },
    { type: 'A_lamp', x: X(92), y: 208, h: 46, lit: true },
    // right mass
    { type: 'A_column', x: X(452), y: 208, w: 58, h: 236, capY: 50, seed: 7, z: -24, rimSide: 'left' },
    { type: 'A_facade', x: X(520), y: 208, w: 90, h: 300, seed: 43, cornice: 150, z: -18, rimSide: 'left' },
    { type: 'A_boulders', x: X(402), y: 210, w: 128, h: 130, shape: 'outcrop', seed: 55, count: 38, rmin: 10, rmax: 28, wide: 1.7, z: -12 },
    { type: 'A_boulders', x: X(360), y: 209, w: 60, h: 22, seed: 56, count: 6, rmin: 4, rmax: 9, z: -9 },
    { type: 'A_lamp', x: X(430), y: 208, h: 46, lit: true },
    // chains
    { type: 'A_chain', x: X(214), y: -8, len: 212, sway: 14 },
    { type: 'A_chain', x: X(352), y: 94, len: 112, sway: 8 },
    { type: 'A_chain', x: X(250), y: -8, len: 54, sway: 20 },
    { type: 'A_chain', x: X(375), y: 160, x2: X(392), y2: 200, len: 60, sway: 4 },
    // bridge-top rubble
    { type: 'A_rubble', x: X(232), y: 208, w: 26, count: 3, seed: 61 },
    { type: 'A_rubble', x: X(330), y: 208, w: 34, count: 4, seed: 62 },
    // off-view set dressing (pan left/right)
    { type: 'A_wayflame', x: 120, y: 208, lit: true },
    { type: 'A_statue', x: 40, y: 208, seed: 12 },
    { type: 'A_bridge_rail', x: 190, y: 208, w: 64 },
    { type: 'A_ability_shrine', x: 860, y: 208, relic: 'hook' },
    { type: 'A_door_gate', x: 930, y: 208, open: 0.25 },
    { type: 'A_lamp', x: 800, y: 208, lit: true },
  ],
  lights: [
    ...A_LIGHTS,
    { x: X(400), y: 176, color: '#9ff0de', radius: 230, intensity: 0.36, z: 40, halo: 0, k: 10 },
    { x: X(60), y: 110, color: '#7ff2ff', radius: 36, intensity: 0.5, z: 10, halo: 0.5, shadow: false },
  ],
  emitters: [
    { preset: 'mote', x: X(300), y: 140, w: 320, h: 120, rate: 3 },
  ],
};
