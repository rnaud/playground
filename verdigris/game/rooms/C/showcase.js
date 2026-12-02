// C_showcase — recreates references/user/ref3-lantern-city.png (owner: district-C builder).
// Composition laid out for the camera at x=0: X = screen x (at(X, f) converts to layer space).
import { smokeLayer } from '../../districts/C.js';

const S0 = 0;
const at = (X, f) => X + S0 * f;
const SMOG = ['#2a7464', '#378774', '#479c86', '#5cb8a2', '#7fd6c2'];

export default {
  id: 'C_showcase',
  district: 'C',
  tiles: [
    // 40 x 17. Left terrace block (top y=192) under the gothic quarter, wet quay at y=240.
    '........................................',
    '........................................',
    '........................................',
    '........................................',
    '........................................',
    '........................................',
    '........................................',
    '........................................',
    '........................................',
    '........................................',
    '........................................',
    '........................................',
    '###############.........................',
    '###############.........................',
    '###############.........................',
    '########################################',
    '########################################',
  ],
  height: 272,
  view: [0, 2],
  tileStyle: { kind: 'C_brick', seed: 5, windows: 0.22 },
  spawns: { default: [262, 240] },
  wind: [10, -3],
  env: {
    water: { y: 246, color: '#041a15', reflect: 0.55, depth: 0.07, amp: 1.2, highlight: '#62d5c0' },
  },
  layers: [
    // far skyscrapers (ref3 centre/right background)
    { kind: 'sprites', parallax: 0.03, fog: 0.22, items: [
      { type: 'C_tower', x: at(312, 0.03), y: 236, w: 60, h: 262, seed: 7, steps: 3, lit: 0.16 },
      { type: 'C_tower', x: at(236, 0.03), y: 236, w: 30, h: 150, seed: 8 },
      { type: 'C_tower', x: at(404, 0.03), y: 236, w: 22, h: 176, seed: 9, steps: 4 },
      { type: 'C_tower', x: at(452, 0.03), y: 236, w: 40, h: 196, seed: 10 },
      { type: 'C_tower', x: at(366, 0.03), y: 236, w: 26, h: 120, seed: 11 },
      { type: 'C_tower', x: at(30, 0.03), y: 236, w: 40, h: 230, seed: 12 },
    ] },
    { kind: 'fog', parallax: 0.05, y: 150, h: 80, density: 0.45, color: '#1d6b5a', scale: 0.012, speed: 0.02, steps: 6, seed: 3 },
    { kind: 'sprites', parallax: 0.1, fog: 0.5, items: [
      { type: 'C_cluster', x: at(330, 0.1), y: 214, w: 240, h: 140, seed: 21, floorH: 6, bay: 4, lit: 0.24, count: 14, minW: 14, maxW: 30, tone: 0.06, spires: 0.4 },
      { type: 'C_cluster', x: at(470, 0.1), y: 214, w: 160, h: 120, seed: 22, floorH: 6, bay: 4, lit: 0.24, count: 9, minW: 14, maxW: 28, tone: 0.06, spires: 0.4 },
    ] },
    smokeLayer(at(296, 0.12), 70, { parallax: 0.12, h: 70, w: 50, seed: 4, scale: 12, density: 0.9, ramp: ['#0c3a31', '#11463b', '#175244', '#1e5e4f', '#276b5a'] }),
    { kind: 'fog', parallax: 0.16, y: 140, h: 100, mode: 'ground', density: 0.42, color: '#226e5d', scale: 0.016, speed: 0.03, steps: 6, seed: 5 },
    // high bridge on columns with lamps + string lights (ref3 right)
    { kind: 'sprites', parallax: 0.25, fog: 0.34, items: [
      { type: 'C_bridge', x: at(386, 0.25), y: 262, w: 272, h: 182, deck: 24, span: 52, colW: 6, offset: 32, seed: 31, lampEvery: 44, rise: 12, sag: 6 },
    ] },
    { kind: 'fog', parallax: 0.3, y: 168, h: 90, mode: 'ground', density: 0.42, color: '#2a7564', scale: 0.02, speed: 0.04, steps: 6, seed: 7 },
    // central industrial tower complex with chimney smoke
    { kind: 'sprites', parallax: 0.45, fog: 0.2, items: [
      { type: 'C_cluster', x: at(280, 0.45), y: 250, w: 150, h: 170, seed: 41, floorH: 8, bay: 5, lit: 0.16, count: 8, minW: 18, maxW: 40, minH: 70, spires: 0.3 },
      { type: 'C_scaffold', x: at(196, 0.45), y: 250, w: 40, h: 190, seed: 44 },
      { type: 'C_scaffold', x: at(322, 0.45), y: 250, w: 34, h: 150, seed: 45 },
      { type: 'C_building', x: at(246, 0.45), y: 250, w: 46, h: 204, seed: 42, roof: 'flat', tiers: 3, floorH: 9, bay: 5, lit: 0.16, chimneys: 2, antenna: true },
      { type: 'C_building', x: at(212, 0.45), y: 250, w: 34, h: 150, seed: 43, roof: 'mansard', floorH: 9, bay: 5, lit: 0.2 },
    ] },
    smokeLayer(at(242, 0.45), 56, { parallax: 0.45, w: 90, h: 100, srcR: 110, scale: 20, density: 1.1, seed: 9, drift: [0.25, 0.9], ramp: ['#0e3f35', '#175246', '#226657', '#30806c', '#46a088'] }),
    smokeLayer(at(56, 0.45), 70, { parallax: 0.45, w: 60, h: 40, srcR: 46, scale: 9, seed: 12, density: 0.7, ramp: ['#14574a', '#1f6a59', '#2f8670', '#4aa68e', '#79cbb4'] }),
    { kind: 'fog', parallax: 0.5, y: 176, h: 70, mode: 'ground', density: 0.55, color: '#317f6c', scale: 0.022, speed: 0.04, steps: 6, seed: 8 },
    // lower bridge + right-hand tenements
    { kind: 'sprites', parallax: 0.6, fog: 0.14, items: [
      { type: 'C_bridge', x: at(360, 0.6), y: 262, w: 170, h: 92, deck: 16, span: 44, colW: 6, seed: 51, lampEvery: 30, rise: 9, hanging: false, sag: 4 },
      { type: 'C_building', x: at(446, 0.6), y: 250, w: 84, h: 128, seed: 52, roof: 'flat', tiers: 2, floorH: 10, bay: 6, lit: 0.25, green: 0.25, turret: true, arched: 1, archW: 6, archH: 34 },
      { type: 'C_scaffold', x: at(286, 0.6), y: 250, w: 30, h: 120, seed: 54 },
      { type: 'C_scaffold', x: at(410, 0.6), y: 250, w: 26, h: 140, seed: 55 },
      { type: 'C_cluster', x: at(300, 0.6), y: 262, w: 120, h: 90, seed: 53, floorH: 8, bay: 5, lit: 0.2, count: 5, minW: 18, maxW: 36, minH: 40 },
    ] },
    { kind: 'fog', parallax: 0.66, y: 196, h: 64, mode: 'ground', density: 0.75, color: '#449d88', scale: 0.024, speed: 0.05, steps: 6, seed: 9,
      glow: { x: at(300, 0.66), y: 236, r: 240, strength: 0.6, color: '#4fc0a6' } },
    { kind: 'fog', parallax: 0.8, y: 214, h: 36, mode: 'ground', density: 1.0, color: '#3fa08a', scale: 0.03, speed: 0.06, steps: 5, seed: 19 },
    { kind: 'steam', parallax: 0.85, x: at(236, 0.85), y: 188, w: 250, h: 66, src: [at(400, 0.85), 250], srcR: 200, scale: 34, density: 1.15, speed: 0.05,
      drift: [-0.4, 0.15], light: [0.1, 1], seed: 21, bright: 1.0, soft: 0.3, ramp: SMOG },
  ],
  front: [
    { kind: 'steam', parallax: 1, x: at(-10, 1), y: 206, w: 250, h: 46, src: [at(110, 1), 252], srcR: 170, scale: 30, density: 1.0, speed: 0.06,
      drift: [-0.5, 0.1], light: [0.1, 1], seed: 5, bright: 0.95, soft: 0.3, ramp: SMOG },
    { kind: 'fog', parallax: 1, y: 226, h: 22, mode: 'ground', density: 0.5, color: '#4fb39c', scale: 0.03, speed: 0.08, steps: 5, seed: 13 },
  ],
  fg: [
    { kind: 'sprites', parallax: 1.15, items: [
      { type: 'C_pier', x: at(240, 1.15), y: 276, w: 520, h: 44, seed: 61, base: 14 },
    ] },
  ],
  props: [
    // gothic quarter on the terrace (world plane): castle tower, lancet hall, spire, scaffolds, tenements in front
    { type: 'C_building', x: at(42, 1), y: 192, w: 84, h: 250, seed: 111, roof: 'flat', tiers: 3, floorH: 11, bay: 7, lit: 0.14, turret: true, tone: -0.04, clutter: 2, z: -36 },
    { type: 'C_scaffold', x: at(128, 1), y: 150, w: 36, h: 140, seed: 112, z: -35 },
    { type: 'C_building', x: at(156, 1), y: 192, w: 42, h: 192, seed: 102, roof: 'spire', tiers: 2, floorH: 10, bay: 6, lit: 0.16, tone: -0.05, turret: false, z: -34 },
    { type: 'C_building', x: at(66, 1), y: 192, w: 124, h: 150, seed: 101, roof: 'mansard', tiers: 1, floorH: 11, bay: 7, lit: 0.12, green: 0.1, arched: 2, archW: 13, archH: 44, archY: 56, turret: false, chimneys: 2, tone: -0.03, z: -30 },
    { type: 'C_scaffold', x: at(214, 1), y: 192, w: 30, h: 120, seed: 113, z: -29 },
    { type: 'C_building', x: at(26, 1), y: 192, w: 56, h: 64, seed: 105, roof: 'mansard', floorH: 10, bay: 6, lit: 0.28, tone: 0, turret: false, oriels: 1, z: -22 },
    { type: 'C_building', x: at(86, 1), y: 192, w: 50, h: 58, seed: 106, roof: 'gable', floorH: 9, bay: 6, lit: 0.3, tone: 0, turret: false, z: -21 },
    { type: 'C_building', x: at(132, 1), y: 192, w: 52, h: 70, seed: 103, roof: 'mansard', floorH: 10, bay: 6, lit: 0.26, tone: -0.02, turret: false, oriels: 1, z: -23 },
    { type: 'C_building', x: at(198, 1), y: 192, w: 56, h: 80, seed: 104, roof: 'gable', floorH: 10, bay: 6, lit: 0.28, tone: -0.02, turret: true, z: -24 },
    { type: 'C_railing', x: at(120, 1), y: 192, w: 240, h: 7, z: -4 },
    { type: 'C_streetlamp', x: at(132, 1), y: 192, h: 22 },
    { type: 'C_streetlamp', x: at(186, 1), y: 192, h: 22, intensity: 0.9 },
    { type: 'C_streetlamp', x: at(228, 1), y: 192, h: 26 },
    { type: 'C_streetlamp', x: at(468, 1), y: 240, h: 30, radius: 70 },
    { type: 'C_stringlights', x: at(132, 1), y: 168, w: 54, dy: 0, sag: 7, anchor: 'tl' },
    { type: 'C_stringlights', x: at(186, 1), y: 168, w: 42, dy: 4, sag: 6, anchor: 'tl' },
    { type: 'C_hook_ring', x: at(330, 1), y: 120 },
  ],
  lights: [
    { type: 'dir', dir: [0.15, 1], color: '#62d5c0', intensity: 0.45, z: 0.25, shadow: false },
    { type: 'dir', dir: [-0.6, -1], color: '#9fd8c0', intensity: 0.12, z: 0.5, shadow: false },
    { x: at(330, 1), y: 262, color: '#62d5c0', radius: 220, intensity: 0.55, z: 30, halo: 0.2, shadow: false },
    { x: at(55, 1), y: 80, color: '#b4e09a', radius: 50, intensity: 0.5, z: 16, halo: 0.25, shadow: false },
  ],
  emitters: [
    { preset: 'mote', x: at(300, 1), y: 180, w: 400, h: 120, rate: 2 },
  ],
};
