// D_showcase — recreates references/user/ref4-rust-sunset.png (owner: district-D builder).
// Composition laid out for the camera at x=0: X = screen x.
import { blackSmoke } from '../../districts/D.js';

const at = (X, f) => X;

export default {
  id: 'D_showcase',
  district: 'D',
  tiles: [
    // 30 x 17: stone quay at y=240 over water (y=262). Wall top (y=72) is a ledge.
    '..............................',
    '..............................',
    '..............................',
    '..............................',
    '..............................',
    '..............................',
    '..............................',
    '..............................',
    '..............................',
    '..............................',
    '..............................',
    '..............................',
    '..............................',
    '..............................',
    '..............................',
    '##############################',
    '##############################',
  ],
  height: 272,
  view: [0, 2],
  tileStyle: { kind: 'D_iron', seed: 4, stone: true },
  spawns: { default: [266, 240] },
  wind: [-8, -2],
  env: {
    water: { y: 262, color: '#2e2438', reflect: 0.6, depth: 0.05, amp: 1.4, highlight: '#ff8a8a' },
  },
  layers: [
    { kind: 'sprites', parallax: 0.01, fog: 0, items: [{ type: 'D_sun', x: 281, y: 158, r: 3 }] },
    { kind: 'sprites', parallax: 0.02, fog: 0.05, items: [
      { type: 'D_cloud', x: 250, y: 120, w: 150, h: 40, seed: 3, puffs: 14 },
      { type: 'D_cloud', x: 292, y: 96, w: 120, h: 44, seed: 4, puffs: 12, bright: -0.1 },
      { type: 'D_cloud', x: 230, y: 70, w: 90, h: 36, seed: 5, puffs: 9, bright: -0.15 },
      { type: 'D_cloud', x: 330, y: 150, w: 100, h: 22, seed: 6, puffs: 10, bright: 0.15 },
      { type: 'D_cloud', x: 300, y: 236, w: 110, h: 22, seed: 7, puffs: 10, bright: 0.25, ramp: ['#c25a6a', '#e06a7c', '#f47c90', '#ff96a4', '#ffb4b0'] },
    ] },
    { kind: 'sprites', parallax: 0.04, fog: 0.42, items: [
      { type: 'D_refinery', x: 280, y: 222, w: 240, h: 100, seed: 11, base: 0.55 },
      { type: 'D_stack', x: 343, y: 236, w: 14, h: 150, seed: 12, rim: 0, ladder: false, rust: 0 },
    ] },
    { kind: 'fog', parallax: 0.06, y: 196, h: 40, density: 0.5, color: '#f08a98', scale: 0.014, speed: 0.02, steps: 6, seed: 3 },
    { kind: 'sprites', parallax: 0.1, fog: 0.3, items: [
      { type: 'D_refinery', x: 290, y: 236, w: 200, h: 120, seed: 13, base: 0.32 },
    ] },
    blackSmoke(208, 98, { parallax: 0.15, w: 110, h: 100, srcR: 100, scale: 20, density: 1.15, drift: [-0.5, 0.8], light: [0.4, 0.7], seed: 3, ramp: ['#221c26', '#2e2632', '#3c3240', '#52404e', '#76586a'] }),
    { kind: 'sprites', parallax: 0.15, fog: 0.22, items: [
      { type: 'D_gantry', x: 230, y: 188, w: 140, h: 48, depth: 9, seed: 21, chains: 0, legs: [40, 104], rim: 0, cell: 9, anchor: 'tl' },
      { type: 'D_stack', x: 94, y: 240, w: 30, h: 250, seed: 22, rim: 1, ribbed: true, ladder: false, rust: 0.1, bandStep: 9 },
      { type: 'D_tank', x: 24, y: 120, w: 56, h: 118, seed: 23, rim: 1, iron: true },
    ] },
    { kind: 'fog', parallax: 0.3, y: 198, h: 44, mode: 'ground', density: 0.5, color: '#f07a96', scale: 0.02, speed: 0.03, steps: 6, seed: 5,
      glow: { x: 290, y: 236, r: 110, strength: 0.25, color: '#ff8aa0' } },
  ],
  front: [
    { kind: 'fog', parallax: 1, y: 226, h: 16, mode: 'ground', density: 0.25, color: '#c07088', scale: 0.03, speed: 0.06, steps: 5, seed: 13 },
  ],
  fg: [],
  props: [
    // left machinery mass (world plane)
    { type: 'D_stack', x: 145, y: 236, w: 62, h: 246, seed: 31, rim: 1, bandStep: 22, rust: 0.15, greeble: true, z: -40 },
    { type: 'D_boiler', x: 60, y: 238, w: 98, h: 184, seed: 32, rim: 1, lamps: 1, z: -36 },
    { type: 'D_tank', x: 152, y: 176, w: 84, h: 84, seed: 33, rim: 1, dark: 0.72, z: -34 },
    { type: 'D_boiler', x: 150, y: 100, w: 70, h: 26, seed: 36, rim: 1, domeH: 14, lamps: 0, greeble: false, rail: false, z: -35 },
    { type: 'D_pipe', x: 104, y: 238, w: 14, h: 130, thick: 9, path: [[7, 0], [7, 130]], rim: 1, flange: 22, z: -31 },
    { type: 'D_pipe', x: 186, y: 172, w: 40, h: 80, thick: 10, path: [[0, 6], [30, 6], [30, 80]], radius: 10, rim: 1, flange: 24, rust: 0.4, z: -32 },
    { type: 'D_pipe', x: 70, y: 238, w: 60, h: 64, thick: 12, path: [[60, 8], [10, 8], [10, 64]], radius: 12, rim: 1, flange: 20, z: -29 },
    { type: 'D_tank', x: 30, y: 238, w: 22, h: 30, seed: 37, rim: 1, iron: true, z: -23 },
    { type: 'D_pipe', x: 196, y: 140, w: 36, h: 40, thick: 7, path: [[0, 6], [26, 6], [26, 34], [6, 34]], radius: 8, rim: 1, flange: 0, z: -33 },
    { type: 'D_machine', x: 48, y: 240, w: 96, h: 82, seed: 34, rim: 1, lamps: 2, z: -30 },
    { type: 'D_furnace_door', x: 124, y: 240, w: 54, h: 84, z: -28 },
    { type: 'D_pipe', x: 190, y: 240, w: 104, h: 74, thick: 28, path: [[0, 16], [86, 16], [86, 74]], radius: 26, rim: 1, flange: 26, z: -26 },
    { type: 'D_boiler', x: 20, y: 240, w: 40, h: 40, seed: 35, rim: 1, domeH: 14, lamps: 0, z: -24 },
    { type: 'D_valve_wheel', x: 104, y: 210, r: 6, z: -25 },
    // right: fortress wall with arched door, machinery on top, overhead gantry with chains
    { type: 'D_machine', x: 420, y: 74, w: 132, h: 56, seed: 41, rim: -1, lamps: 3, z: -22 },
    { type: 'D_boiler', x: 392, y: 40, w: 34, h: 40, seed: 42, rim: -1, domeH: 12, lamps: 1, z: -23 },
    { type: 'D_stack', x: 468, y: 40, w: 14, h: 60, seed: 43, rim: -1, ladder: false, z: -23 },
    { type: 'D_fortress_wall', x: 421, y: 240, w: 122, h: 170, seed: 44, rim: -1, doorX: 42, doorW: 66, doorH: 122, z: -16 },
    { type: 'D_gantry', x: 168, y: -8, w: 210, h: 110, depth: 14, slope: 0.26, seed: 45, chains: 9, rim: 0, boxes: 2, anchor: 'tl', z: -12 },
    { type: 'D_lamp_box', x: 352, y: 240 },
  ],
  lights: [
    { type: 'dir', dir: [1, 0.05], color: '#ff8a62', intensity: 0.7, z: 0.15, shadow: false },
    { type: 'dir', dir: [-1, 0.05], color: '#ff9a7a', intensity: 0.55, z: 0.15, shadow: false },
    { type: 'dir', dir: [0, -1], color: '#b0a8d0', intensity: 0.2, z: 0.6, shadow: false },
    { x: 281, y: 220, color: '#ff8a80', radius: 120, intensity: 0.3, z: 30, halo: 0, shadow: false },
  ],
  emitters: [
    { preset: 'ember', x: 124, y: 228, w: 30, h: 4, rate: 2 },
  ],
};
