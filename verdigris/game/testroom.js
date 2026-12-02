// game/testroom.js — vertical-slice test room reproducing references/user/ref1-causeway.png:
// stone causeway over dark water, colossal tower in fog, giant columns, faceted boulders,
// hanging chains, an iron lamp, bright teal steam with god rays, foreground foliage.
// Composition is laid out for the camera at x≈250 (player spawn); X = screen-space x.

const S0 = 250;                       // camera x at spawn
const at = (X, f) => X + S0 * f;      // world x for a screen x seen through parallax f

export const testroom = {
  id: 'testroom',
  district: 'causeway',
  tiles: [
    // 60 x 17 tiles (16 px). Bridge deck rows 12-13, water below; test bits outside the hero view.
    '#..........................................................#',
    '#..........................................................#',
    '#..........................................................#',
    '#..........................................................#',
    '#..........................................................#',
    '#..........................................................#',
    '#..........................................................#',
    '#..........................................................#',
    '#..........................................................#',
    '#...====...............................................===.#',
    '#..........................................................#',
    '#.........^^...............................................#',
    '##################################################...#######',
    '##################################################...#######',
    '............................................................',
    '............................................................',
    '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
  ],
  height: 272,
  tileStyle: { kind: 'masonry', seed: 3, bh: 7, bw: 19, capH: 5 },
  spawns: { default: [S0 + 222, 192] },
  wind: [-14, -2],
  env: {
    ambient: { sky: '#6a6e66', ground: '#2a1c14', strength: 0.66 },
    sky: { stops: ['#050d0f', '#0f2427', '#2c5e58'], glow: { x: 0.84, y: 0.7, r: 0.42, color: '#6cbcaa', strength: 0.7 }, steps: 40 },
    fogColor: { top: '#1d3a3b', bottom: '#5c9a90' },
    water: { y: 224, color: '#081516', reflect: 0.32, depth: 0.05, amp: 1.6, highlight: '#5fa89c' },
    godrays: { x: at(415, 0.75), y: 168, parallax: 0.75, strength: 0.4, threshold: 0.7, decay: 0.95, density: 0.8, color: '#c4fff0' },
    bloom: { threshold: 0.78, strength: 0.55 },
    grade: { lift: [0.012, 0.028, 0.032], gamma: [1, 1, 1], gain: [1.03, 1.0, 0.96], saturation: 0.95, contrast: 1.06, exposure: 1 },
    post: { levels: 48, dither: 0.5, vignette: 0.42 },
    halo: 0.55, lightBands: 7, wallPenetration: 6,
  },
  layers: [
    { kind: 'sprites', parallax: 0.02, fog: 0.62, items: [
      { type: 'spire', x: at(20, 0.02), y: 215, w: 30, h: 230, seed: 1 },
      { type: 'spire', x: at(70, 0.02), y: 215, w: 22, h: 190, seed: 2 },
      { type: 'spire', x: at(370, 0.02), y: 215, w: 26, h: 240, seed: 3 },
      { type: 'spire', x: at(430, 0.02), y: 215, w: 34, h: 200, seed: 4 },
      { type: 'spire', x: at(470, 0.02), y: 215, w: 20, h: 170, seed: 5 },
    ] },
    { kind: 'fog', parallax: 0.04, y: 170, h: 60, density: 0.45, color: '#5a9a90', scale: 0.015, speed: 0.04, steps: 48, seed: 3 },
    { kind: 'sprites', parallax: 0.08, fog: 0.4, tint: [0.75, 0.85, 0.85, 1], items: [
      { type: 'spire', x: at(105, 0.08), y: 230, w: 38, h: 250, seed: 11 },
      { type: 'spire', x: at(155, 0.08), y: 230, w: 26, h: 200, seed: 12 },
      { type: 'spire', x: at(345, 0.08), y: 230, w: 30, h: 220, seed: 13 },
      { type: 'spire', x: at(400, 0.08), y: 230, w: 44, h: 262, seed: 14 },
    ] },
    { kind: 'fog', parallax: 0.12, y: 150, h: 90, mode: 'ground', density: 0.5, color: '#4f8c84', scale: 0.02, speed: 0.05, steps: 48, seed: 7 },
    { kind: 'sprites', parallax: 0.2, fog: 0.12, tint: [0.62, 0.74, 0.74, 1], items: [
      { type: 'tower', x: at(262, 0.2), y: 282, w: 250, h: 330, seed: 4 },
    ] },
    { kind: 'fog', parallax: 0.3, y: 196, h: 46, density: 0.75, color: '#62a49a', scale: 0.025, speed: 0.06, steps: 48, seed: 11,
      glow: { x: at(420, 0.3), y: 190, r: 200, strength: 0.6, color: '#7fd8c6' } },
    { kind: 'sprites', parallax: 0.45, fog: 0.22, tint: [0.62, 0.72, 0.72, 1], items: [
      { type: 'midstack', x: at(140, 0.45), y: 250, w: 90, h: 270, seed: 21, cols: [[8, 22], [38, 34], [78, 10]] },
      { type: 'midstack', x: at(392, 0.45), y: 250, w: 70, h: 270, seed: 23, cols: [[4, 30], [44, 18]] },
    ] },
    { kind: 'fog', parallax: 0.55, y: 165, h: 60, mode: 'ground', density: 0.6, color: '#5d9c92', scale: 0.03, speed: 0.08, steps: 48, seed: 5,
      glow: { x: at(410, 0.55), y: 185, r: 170, strength: 0.7, color: '#8ae6d2' } },
    { kind: 'steam', parallax: 0.75, x: at(250, 0.75), y: 82, w: 240, h: 128, src: [at(470, 0.75), 205], srcR: 230, scale: 38, density: 1.1, speed: 0.08,
      drift: [0.5, 0.18], light: [0.8, -0.6], seed: 2, bright: 1.22, ramp: ['#24484a', '#3f7672', '#6eaea2', '#a6e0d2', '#dcfaf0'] },
  ],
  front: [
    { kind: 'steam', parallax: 1, x: at(330, 1), y: 150, w: 120, h: 48, src: [at(470, 1), 200], srcR: 150, scale: 14, density: 0.7, speed: 0.18,
      drift: [0.7, 0.2], light: [0.8, -0.6], seed: 9, bright: 1.0, ramp: ['#2e5a58', '#4e8a84', '#80c0b2', '#b6e8da', '#e4fcf4'] },
    { kind: 'fog', parallax: 1, y: 222, h: 14, density: 0.4, color: '#4a8a80', scale: 0.03, speed: 0.1, steps: 5, seed: 13 },
  ],
  fg: [
    { kind: 'sprites', parallax: 1.35, items: [
      { type: 'foliage', x: at(70, 1.35), y: 284, w: 220, h: 84, seed: 71 },
      { type: 'foliage', x: at(250, 1.35), y: 286, w: 150, h: 48, seed: 72, blobs: 4 },
      { type: 'foliage', x: at(430, 1.35), y: 284, w: 170, h: 56, seed: 73 },
      { type: 'foliage', x: at(-90, 1.35), y: 282, w: 160, h: 60, seed: 74 },
      { type: 'foliage', x: at(600, 1.35), y: 282, w: 180, h: 60, seed: 75 },
    ] },
  ],
  props: [
    // great arch overhead + left mass
    { type: 'arch', x: at(282, 1), y: -6, w: 380, h: 52, apex: 16, seed: 81, z: -24, anchor: 'tc' },
    { type: 'colossus', x: at(98, 1), y: 192, w: 112, h: 200, seed: 31, z: -20 },
    { type: 'darkpillar', x: at(16, 1), y: 192, w: 46, h: 210, seed: 41, z: -14 },
    { type: 'rockpile', x: at(52, 1), y: 192, w: 96, h: 128, seed: 51, shape: 'left', count: 26, rmin: 8, rmax: 20, z: -8 },
    { type: 'rockpile', x: at(124, 1), y: 193, w: 56, h: 26, seed: 52, count: 6, rmin: 5, rmax: 10, z: -6 },
    { type: 'lamp', x: at(160, 1), y: 192, h: 46 },
    // right mass
    { type: 'colossus', x: at(466, 1), y: 192, w: 92, h: 200, seed: 33, z: -22, pilaster: 12 },
    { type: 'rockpile', x: at(440, 1), y: 193, w: 124, h: 120, seed: 55, shape: 'right', count: 30, rmin: 9, rmax: 22, z: -8 },
    // chains
    { type: 'chain', x: at(206, 1), y: -6, len: 196, sway: 18 },
    { type: 'chain', x: at(404, 1), y: 84, len: 104, sway: 10 },
    { type: 'chain', x: at(300, 1), y: -6, len: 60, sway: 25 },
    // bridge-top rubble
    { type: 'rubble', x: at(236, 1), y: 192, w: 30, count: 3, seed: 61 },
    { type: 'rubble', x: at(372, 1), y: 192, w: 36, count: 4, seed: 62 },
    // outside the hero view (camera tests)
    { type: 'colossus', x: 96, y: 192, w: 100, h: 200, seed: 35, z: -20 },
    { type: 'lamp', x: 180, y: 192 },
    { type: 'colossus', x: 880, y: 192, w: 100, h: 200, seed: 37, z: -20 },
    { type: 'lamp', x: 770, y: 192, color: '#7ff2ff' },
  ],
  lights: [
    { type: 'dir', dir: [1, -0.3], color: '#a6f0e0', intensity: 0.38, z: 0.12, range: 56, shadow: true, k: 8 },
    { type: 'dir', dir: [-0.55, -1], color: '#ffd29a', intensity: 0.72, z: 0.35, shadow: false },
    { x: at(410, 1), y: 168, color: '#9ff0de', radius: 230, intensity: 0.38, z: 40, halo: 0, k: 10 },
    { x: at(18, 1), y: 98, color: '#7ff2ff', radius: 40, intensity: 0.8, z: 10, halo: 0.6, shadow: false },
  ],
  emitters: [
    { preset: 'mote', x: at(330, 1), y: 140, w: 300, h: 100, rate: 3 },
    { preset: 'ember', x: at(160, 1), y: 152, w: 4, h: 2, rate: 1.5 },
  ],
};
