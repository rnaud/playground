// D6 Foundry Matron — dressed by district-C/D. Boss arena inside the furnace: a firebrick furnace wall with
// three roaring mouths and two pour spouts, iron ribs and arches; above it a riveted roof wall broken open
// onto the sunset (arched gaps), crane rails with trolleys, red lamps. Ambient 0.35 so the furnace light
// carries the fight. Parallax is a slim sunset set (perf: one haze bank only).
import base from './D6_foundry_matron.base.js';
import { dMarkers, haze, blackSmoke, floorHaze } from '../../districts/D.js';

const layers = [
  { kind: 'sprites', parallax: 0.02, fog: 0.1, items: [
    { type: 'D_cloud', x: 200, y: 90, w: 160, h: 40, seed: 1, puffs: 12 },
    { type: 'D_cloud', x: 420, y: 60, w: 130, h: 36, seed: 2, puffs: 10, bright: -0.1 },
    { type: 'D_cloud', x: 620, y: 110, w: 150, h: 30, seed: 3, puffs: 12, bright: 0.1 },
  ] },
  { kind: 'sprites', parallax: 0.1, fog: 0.3, items: [
    { type: 'D_refinery', x: 200, y: 260, w: 300, h: 140, seed: 1801, base: 0.3 },
    { type: 'D_refinery', x: 500, y: 250, w: 300, h: 130, seed: 1802, base: 0.3 },
    { type: 'D_refinery', x: 800, y: 260, w: 300, h: 140, seed: 1803, base: 0.3 },
  ] },
  haze({ parallax: 0.16, y: 220, h: 60, density: 0.5, maxA: 0.6, top: '#a8606e', bot: '#d87c88', seed: 5 }),
  blackSmoke(560, 150, { parallax: 0.3, w: 70, h: 140, seed: 1804 }),
];

const props = [
  ...dMarkers(base),
  // broken roof: riveted wall with three ragged arched gaps onto the sunset
  { type: 'D_backwall', x: 16, y: 16, w: 928, h: 200, seed: 1811, ribEvery: 155, girderY: 150,
    windows: [[60, 20, 70, 120], [170, 24, 90, 120], [430, 10, 110, 130], [600, 20, 60, 120], [730, 30, 80, 110], [850, 24, 50, 110]], greeble: 0.2, z: -46 },
  { type: 'D_shaft', x: 170, y: 140, w: 110, h: 200, bars: 2, slope: 0.45, z: 5 },
  { type: 'D_shaft', x: 460, y: 130, w: 120, h: 210, bars: 2, slope: 0.45, z: 5 },
  { type: 'D_shaft', x: 740, y: 140, w: 90, h: 190, bars: 2, slope: 0.45, z: 5 },
  floorHaze(480, 16, 192, { seed: 61 }), floorHaze(480, 256, 944, { seed: 62 }),
  // the furnace wall (arena back)
  { type: 'D_furnace_wall', x: 16, y: 176, w: 928, h: 304, mouths: 3, spouts: 0, ribEvery: 155, seed: 1812, heat: 0.6, runnels: false, z: -45 },
  // plug the sky behind the floor-gate pit and the D5 doorway
  { type: 'D_backwall', x: 192, y: 480, w: 64, h: 64, seed: 1815, ribEvery: 0, girder: false, dark: 0.1, z: -45 },
  { type: 'D_backwall', x: 944, y: 432, w: 16, h: 48, seed: 1816, ribEvery: 0, girder: false, dark: 0.1, z: -45 },
  // distant slag pours between the furnace mouths (thin, dim, fogged: background, not a hazard)
  { type: 'D_pour', x: 326, y: 196, len: 262, k: 0.6, fog: 0.25 },
  { type: 'D_pour', x: 640, y: 210, len: 248, k: 0.5, fog: 0.3 },
  // crane rails + trolleys over the arena
  { type: 'D_crane', x: 16, y: 56, w: 928, trolleyX: 300, len: 40, z: -26 },
  { type: 'D_crane', x: 16, y: 230, w: 928, trolleyX: 700, len: 30, z: -27 },
  { type: 'D_ladle', x: 700, y: 296, w: 30, h: 24, molten: true, z: -25 },
  { type: 'D_chain', x: 90, y: 16, len: 150, seed: 16 },
  { type: 'D_chain', x: 880, y: 16, len: 120, seed: 17, hook: false },
  // floor kit (kept off the arena centre)
  { type: 'D_bucket', x: 60, y: 480, molten: true },
  { type: 'D_bucket', x: 900, y: 432 },
  { type: 'D_pipe_rack', x: 760, y: 340, w: 180, n: 2, seed: 1813, z: -30 },
  { type: 'D_pipe_rack', x: 20, y: 340, w: 150, n: 2, seed: 1814, z: -30 },
];

const lights = [
  { x: 171, y: 410, color: '#ff7030', radius: 170, intensity: 0.9, z: 24, halo: 0.45, shadow: false, flicker: 0.12, flickerHz: 1.7 },
  { x: 480, y: 410, color: '#ff7030', radius: 200, intensity: 1.0, z: 24, halo: 0.5, shadow: false, flicker: 0.12, flickerHz: 1.3 },
  { x: 789, y: 410, color: '#ff7030', radius: 170, intensity: 0.9, z: 24, halo: 0.45, shadow: false, flicker: 0.12, flickerHz: 2.1 },
  { x: 485, y: 60, color: '#ffb08a', radius: 220, intensity: 0.45, z: 50, halo: 0.25, shadow: false },
];
const emitters = [
  { preset: 'ember', x: 480, y: 440, w: 800, h: 20, rate: 3 },
  { preset: 'mote', x: 480, y: 100, w: 700, h: 80, rate: 1, over: { color: ['#ffc0a0', '#ff9a8a'] } },
  { preset: 'spark', x: 700, y: 300, w: 20, h: 4, rate: 0.4 },
];

export default { ...base, layers, fg: [], props, lights, emitters,
  env: { ...(base.env || {}), ambient: { sky: '#9a8aa8', ground: '#8a4a40', strength: 0.6 } } };
