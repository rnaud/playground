// F4 Keeper Arena (dresser: district-F). Heartlamp chamber: the giant cold sphere-cage fills the middle
// depth (parallax 0.6, lit by the arena) on its hourglass tower, iron ribs and dusk clouds behind, a corona
// of floating lanterns, tiered catwalks. The Heartlamp ignites when the Keeper falls (flag 'keeper').
import base from './F4_keeper_arena.base.js';
import { ENVS, layers as Flayers } from '../../districts/F.js';

const room = { ...base, zone: 'heart' };
const L = Flayers(room).map((l) => (l.items && l.items.some((it) => it.type === 'F_spire_rib') ? { ...l, tint: l.parallax < 0.4 ? [0.5, 0.42, 0.44, 1] : [0.36, 0.3, 0.32, 1], lit: 1.4 } : l));

const lanterns = [[120, 40], [250, 90], [380, 30], [600, 60], [720, 110], [840, 44], [480, 140]];
export default {
  ...room,
  layers: L,
  env: { ...ENVS.heartDark, ambient: { sky: '#a07a88', ground: '#22282a', strength: 0.6 } },
  props: [
    { type: 'F_tower', x: 320, y: 600, w: 300, h: 330, seed: 9, waist: 0.4, parallax: 0.3, z: -32, fog: 0.3, chains: [0.06, 0.16, 0.8, 0.92] },
    { type: 'F_heartlamp_live', x: 312, y: 290, r: 92, seed: 5, parallax: 0.3, z: -31, flag: 'keeper', fog: 0.22 },
    { type: 'F_spire_rib', x: 40, y: 480, w: 34, h: 440, seed: 31, bend: 18, z: -20 },
    { type: 'F_spire_rib', x: 920, y: 480, w: 34, h: 440, seed: 32, bend: 18, z: -20, flipX: true },
    ...lanterns.map(([x, len], i) => ({ type: 'F_lantern', x, y: 16, len, cold: true, radius: 50, intensity: 0.5 + (i % 2) * 0.2 })),
    ...base.markers.filter((m) => m.kind === 'walllamp').map((m) => ({ type: 'F_lantern', x: m.wall === 'L' ? m.x + 4 : m.x - 4, y: m.y - 22, len: 10, radius: 90, intensity: 1.0 })),
    { type: 'F_railing', x: 784, y: 208, w: 150 },
    { type: 'F_brazier', x: 880, y: 208, radius: 70 },
  ],
  lights: [
    { x: 480, y: -60, color: '#c86a5a', radius: 420, intensity: 0.4, z: 150, halo: 0, shadow: false },
    { x: 480, y: 420, color: '#a0605a', radius: 420, intensity: 0.4, z: 150, halo: 0, shadow: false },
  ],
  front: [{ kind: 'fog', parallax: 1, y: 456, h: 30, density: 0.25, color: '#3a1e1e', scale: 0.03, speed: 0.05, steps: 5, seed: 61 }],
  emitters: [{ preset: 'ember', x: 380, y: 300, w: 300, h: 120, rate: 1.5 }, { preset: 'mote', x: 480, y: 280, w: 900, h: 400, rate: 1, over: { color: [1, 0.7, 0.5] } }],
};
