// F2 Buttress Bridge (dresser: district-F). The district-F-spire.png vista: brick viaduct over the teal
// cloud sea, rusted tiered spires, the cold Heartlamp on its hourglass tower drifting past right-of-centre
// (parallax 0.3), verdigris lamp posts, broken span ends, the floating spire top with the heart shard.
import base from './F2_buttress_bridge.base.js';
import { ENVS, layers as Flayers } from '../../districts/F.js';

const room = { ...base, zone: 'upper' };
const L = Flayers(room);
// insert the Heartlamp tower between the 0.2 and 0.4 cloud banks
const iCloud = L.findIndex((l) => l.parallax === 0.4);
L.splice(iCloud, 0, { kind: 'sprites', parallax: 0.3, rim: { color: '#ffb08a', dir: [-0.8, -0.5], k: 0.35 }, items: [
  { type: 'F_tower', x: 600, y: 306, w: 200, h: 212, seed: 7, waist: 0.38, chains: [0.04, 0.12, 0.84, 0.94] },
  { type: 'F_heartlamp', x: 592, y: 128, r: 46, state: 'dark', seed: 3 },
] });
const DECK = 240;
const arches = (x, w, seed) => ({ type: 'F_bridgearches', x, y: DECK, w, h: 32, span: 48, seed, anchor: 'tl' });
export default {
  ...room,
  env: ENVS.upper,
  layers: L,
  wind: [-10, 0],
  props: [
    arches(16, 304, 31), arches(496, 304, 32), arches(896, 256, 33), arches(1232, 208, 34),
    // buttresses under the span ends
    { type: 'F_buttress', x: 280, y: DECK, w: 40, h: 32, seed: 4 },
    { type: 'F_buttress', x: 496, y: DECK, w: 40, h: 32, seed: 5, flip: true },
    { type: 'F_buttress', x: 760, y: DECK, w: 40, h: 32, seed: 6 },
    { type: 'F_buttress', x: 896, y: DECK, w: 40, h: 32, seed: 7, flip: true },
    // broken span ends
    { type: 'rubble', x: 306, y: 208, w: 18, count: 2, seed: 61 },
    { type: 'rubble', x: 512, y: 208, w: 16, count: 2, seed: 62 },
    { type: 'rubble', x: 786, y: 208, w: 18, count: 3, seed: 63 },
    { type: 'rubble', x: 180, y: 208, w: 14, count: 1, seed: 64 },
    { type: 'rubble', x: 1010, y: 208, w: 14, count: 1, seed: 65 },
    // railings (broken in places)
    { type: 'F_railing', x: 120, y: 208, w: 96 }, { type: 'F_railing', x: 600, y: 208, w: 120 },
    { type: 'F_railing', x: 960, y: 208, w: 72 }, { type: 'F_railing', x: 1320, y: 208, w: 96 },
    // lamp posts at the markers
    ...base.markers.filter((m) => m.kind === 'lamp').map((m) => ({ type: 'F_lamppost', x: m.x, y: m.y, h: 46 })),
    // floating spire top (tiles x 1344-1440, y 48-64): shaft below + needles
    { type: 'F_spire_rib', x: 1392, y: 280, w: 40, h: 216, seed: 21, bend: 6, z: -14 },
    { type: 'F_farspire', x: 1352, y: 48, w: 18, h: 40, seed: 71, tiers: 2 },
    { type: 'F_farspire', x: 1430, y: 48, w: 16, h: 32, seed: 72, tiers: 2 },
    // the F1 shaft mouth: chains down into the tower
    { type: 'F_chain', x: 1160, y: 240, len: 40 }, { type: 'F_chain', x: 1208, y: 240, len: 36 },
  ],
  lights: [
    { type: 'dir', dir: [-0.8, -0.45], color: '#ffb08a', intensity: 0.55, z: 0.35, shadow: false },
    { type: 'dir', dir: [0.6, 0.3], color: '#5ab0a4', intensity: 0.25, z: 0.3, shadow: false },
  ],
  emitters: [{ preset: 'mote', x: 720, y: 150, w: 1400, h: 140, rate: 2, over: { color: [1, 0.8, 0.6] } }],
};
