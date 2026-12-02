// C2 Lantern Rooftops — dressed by district-C/D. The vista room for C (ref3): slate roofs at night, the city
// layered behind, a deep smog-filled street gap, the east rail bridge with a catenary lamp string, the C6 chimney.
import base from './C2_lantern_rooftops.base.js';
import { layersC, fgC, cMarkers, smokeLayer, smogBank } from '../../districts/C.js';

const SMOG = { top: '#2a7a66', bot: '#6ad8c2', hi: '#b4fbe8' };
const layers = [
  ...layersC(base, { seed: 211 }),
  // east rail bridge silhouette over the last third, with its own lamp string
  { kind: 'sprites', parallax: 0.82, fog: 0.18, lit: 0.5, items: [
    { type: 'C_bridge', x: 1060 * 0.82 + 300, y: 150, w: 520, h: 110, deck: 18, span: 72, colW: 8, seed: 77, lampEvery: 40, rise: 14, sag: 7, offset: 20 },
  ] },
  // rooftop chimney plumes (world-aligned, behind the playfield), drifting right with the wind
  smokeLayer(206, 162, { parallax: 1, h: 120, w: 50, seed: 11, drift: [0.4], ramp: ['#0d3f35', '#14503f', '#1f6656', '#2f7c68', '#4d9e88'] }),
  smokeLayer(1192, 0, { parallax: 1, h: 90, w: 44, seed: 12, drift: [0.5], ramp: ['#0d3f35', '#14503f', '#1f6656', '#2f7c68', '#4d9e88'] }),
  smokeLayer(1330, 170, { parallax: 1, h: 110, w: 46, seed: 13, drift: [0.45], ramp: ['#0d3f35', '#14503f', '#1f6656', '#2f7c68', '#4d9e88'] }),
  // smog welling up out of the street gap and the spike gap
  smogBank({ parallax: 1, y: 222, h: 30, edge: 9, puff: 30, density: 0.85, maxA: 0.88, ...SMOG, scale: 0.04, speed: 0.07, seed: 31, floor: 0.4, x0: 448, x1: 768 }),
  smogBank({ parallax: 1, y: 236, h: 22, edge: 7, puff: 26, density: 0.8, maxA: 0.85, ...SMOG, scale: 0.04, speed: 0.07, seed: 32, floor: 0.4, x0: 912, x1: 1008 }),
];

const props = [
  ...cMarkers(base),
  // --- left block (x 0-160, roof 144): gothic tower behind it rising into the skyline
  { type: 'C_building', x: 92, y: 150, w: 104, h: 150, seed: 2101, roof: 'spire', tiers: 2, floorH: 10, bay: 6, lit: 0.22, turret: true, tone: -0.04, z: -36, fog: 0.12, signs: 1 },
  { type: 'C_scaffold', x: 22, y: 146, w: 30, h: 70, seed: 2102, z: -35, fog: 0.1 },
  { type: 'C_chimney', x: 140, y: 146, w: 7, h: 22 },
  { type: 'C_crates', x: 40, y: 144, w: 22, h: 14, seed: 3 },
  { type: 'C_gutter', x: 0, y: 144, w: 160 },
  // --- roof R1 (x 160-448, roof 208): the next row of houses behind, chimneys, crates, string lights
  { type: 'C_building', x: 222, y: 214, w: 84, h: 92, seed: 2111, roof: 'mansard', floorH: 10, bay: 6, lit: 0.3, turret: false, z: -24, fog: 0.16, oriels: 1 },
  { type: 'C_building', x: 312, y: 214, w: 70, h: 122, seed: 2112, roof: 'gable', floorH: 10, bay: 6, lit: 0.26, turret: false, z: -26, fog: 0.2, chimneys: 2 },
  { type: 'C_building', x: 404, y: 214, w: 62, h: 84, seed: 2113, roof: 'mansard', floorH: 9, bay: 5, lit: 0.34, turret: true, z: -23, fog: 0.14 },
  { type: 'C_chimney', x: 206, y: 210, w: 9, h: 34 },
  { type: 'C_crates', x: 286, y: 208, w: 26, h: 16, seed: 7 },
  { type: 'C_railing', x: 380, y: 208, w: 56, h: 7, z: -3 },
  { type: 'C_gutter', x: 160, y: 208, w: 288 },
  { type: 'C_stringlights', x: 96, y: 118, w: 128, dy: 16, sag: 12 },
  // --- street gap (x 448-768): lamp string strung high across, a hanging sign on the far wall
  { type: 'C_stringlights', x: 450, y: 120, w: 316, dy: 26, sag: 22 },
  { type: 'C_laundry', x: 470, y: 150, w: 120, dy: 10, sag: 9, seed: 5 },
  { type: 'C_building', x: 610, y: 260, w: 120, h: 140, seed: 2121, roof: 'flat', tiers: 2, floorH: 11, bay: 7, lit: 0.34, turret: false, z: -40, fog: 0.42, signs: 2 },
  // --- block x 768-912 (roof 192): water tank, antenna, crates
  { type: 'C_building', x: 846, y: 198, w: 90, h: 74, seed: 2131, roof: 'gable', floorH: 9, bay: 6, lit: 0.3, turret: false, z: -22, fog: 0.14 },
  { type: 'C_scaffold', x: 790, y: 196, w: 26, h: 60, seed: 2132, z: -21, fog: 0.1 },
  { type: 'C_crates', x: 890, y: 192, w: 20, h: 12, seed: 9 },
  { type: 'C_gutter', x: 768, y: 192, w: 144 },
  // --- spike gap (x 912-1008): broken gutter, laundry line over the drop
  { type: 'C_laundry', x: 914, y: 138, w: 92, dy: -8, sag: 8, seed: 8 },
  // --- block x 1008-1120 (roof 176) and the covered east end under the eave (y 0-16)
  { type: 'C_crates', x: 1030, y: 176, w: 24, h: 14, seed: 13 },
  { type: 'C_gutter', x: 960, y: 16, w: 176 },
  { type: 'C_hang_lantern', x: 1012, y: 16, len: 26 },
  { type: 'C_hang_lantern', x: 1100, y: 16, len: 14, intensity: 0.7 },
  // alcove behind the chimney (x 1216-1424): interior wall with lit windows, hanging lantern, crates
  { type: 'C_backwall', x: 1216, y: 16, w: 208, h: 200, seed: 21, pil: 104, course: 48, windows: [[1240 - 1216, 60, 14, 40, 'lit'], [1300 - 1216, 50, 22, 60, 'green'], [1380 - 1216, 60, 14, 40, 'dark']], z: -45, fog: 0.08 },
  { type: 'C_hang_lantern', x: 1288, y: 16, len: 34 },
  { type: 'C_crates', x: 1240, y: 208, w: 30, h: 18, seed: 17 },
  { type: 'C_sign', x: 1360, y: 92, side: 'R', w: 16, h: 9, glow: '#62d5c0' },
  { type: 'C_stringlights', x: 1064, y: 140, w: 288, dy: 32, sag: 16 },
  { type: 'C_chimney', x: 1330, y: 210, w: 8, h: 30 },
];

const lights = [
  { type: 'dir', dir: [0.15, 1], color: '#62d5c0', intensity: 0.42, z: 0.25, shadow: false },
  { type: 'dir', dir: [-0.6, -1], color: '#9fd8c0', intensity: 0.1, z: 0.5, shadow: false },
  { x: 608, y: 300, color: '#62d5c0', radius: 220, intensity: 0.6, z: 30, halo: 0.25, shadow: false },
  { x: 960, y: 290, color: '#62d5c0', radius: 140, intensity: 0.5, z: 30, halo: 0.2, shadow: false },
  { x: 1310, y: 90, color: '#b4e09a', radius: 70, intensity: 0.45, z: 18, halo: 0.25, shadow: false },
];

const emitters = [
  { preset: 'drip', x: 80, y: 146, w: 150, h: 0, rate: 1.5 },
  { preset: 'drip', x: 300, y: 210, w: 280, h: 0, rate: 1.8 },
  { preset: 'drip', x: 1048, y: 18, w: 170, h: 0, rate: 2 },
  { preset: 'mote', x: 608, y: 200, w: 300, h: 80, rate: 1.5 },
  { preset: 'mote', x: 960, y: 210, w: 90, h: 50, rate: 0.8 },
  { preset: 'ember', x: 1192, y: 4, w: 30, h: 4, rate: 0.6, over: { color: ['#ffd890', '#e09a48'] } },
];

export default { ...base, layers, fg: fgC(base), props, lights, emitters, wind: [12, -2] };
