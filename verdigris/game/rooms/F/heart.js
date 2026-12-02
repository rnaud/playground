// game/rooms/F/heart.js — Heartlamp chamber sample (district-F): the furnace sphere ignited (state 'lit')
// inside the iron crown of the Spire. Doubles as a check of the heartLit env + lit Heartlamp light.
import { ENVS } from '../../districts/F.js';
export default {
  id: 'F_heart',
  district: 'F',
  zone: 'heart',
  env: ENVS.heartLit,
  view: [0, 0],
  tiles: [...Array(14).fill('#' + '.'.repeat(28) + '#'), ...Array(3).fill('#'.repeat(30))],
  tileStyle: { kind: 'F_spire', seed: 19, copper: true },
  height: 272,
  spawns: { default: [120, 224] },
  props: [
    { type: 'F_spire_rib', x: 40, y: 224, w: 30, h: 230, seed: 3, bend: 14 },
    { type: 'F_spire_rib', x: 440, y: 224, w: 30, h: 230, seed: 4, bend: 14, flipX: true },
    { type: 'F_heartlamp', x: 240, y: 214, r: 56, state: 'lit', seed: 3 },
    { type: 'F_brazier', x: 110, y: 224 }, { type: 'F_brazier', x: 370, y: 224 },
    { type: 'F_bell', x: 400, y: 30, w: 30, h: 36 },
    { type: 'F_chain_lift', x: 70, y: 160, w: 36, top: 0, path: [[52, 155], [52, 60]], speed: 20 },
  ],
  emitters: [{ preset: 'ember', x: 240, y: 120, w: 120, h: 60, rate: 6 }],
};
