// game/rooms/F/showcase.js — District F showcase: recreates references/locked/district-F-spire.png —
// a brick bridge above a sea of teal cloud, rusted needle spires, and the cold Heartlamp (dark iron
// sphere-cage with one glowing slit) on its buttressed hourglass tower, under a sunset sky.
// Authored in screen space for camera x = V. ?lit=1 in the viewer is not supported; see F_heart for the lit state.
import { ENVS } from '../../districts/F.js';
const V = 48;
const at = (X, f = 1) => X + V * f;

export default {
  id: 'F_showcase',
  district: 'F',
  zone: 'upper',
  env: ENVS.upper,
  view: [V, 0],
  // 36 x 17: bridge deck rows 14-15 ending at screen x ~304, open sky/cloud elsewhere.
  tiles: [...Array(14).fill('.'.repeat(36)), ...Array(2).fill('#'.repeat(22) + '.'.repeat(14)), '.'.repeat(36)],
  height: 272,
  spawns: { default: [at(150), 224] },
  wind: [-8, 0],
  props: [
    { type: 'F_bridgearches', x: 0, y: 256, w: 352, h: 40, span: 48, seed: 31, anchor: 'tl' },
    { type: 'F_tower', x: at(328), y: 300, w: 200, h: 212, seed: 7, waist: 0.38, chains: [0.04, 0.12, 0.84, 0.94] },
    { type: 'F_heartlamp', x: at(320), y: 122, r: 46, state: 'dark', seed: 3, z: -21 },
    { type: 'rubble', x: at(96), y: 224, w: 22, count: 2, seed: 61 },
    { type: 'rubble', x: at(214), y: 224, w: 18, count: 2, seed: 62 },
  ],
  lights: [
    { type: 'dir', dir: [-0.8, -0.45], color: '#ffb08a', intensity: 0.55, z: 0.35, shadow: false },
    { type: 'dir', dir: [0.6, 0.3], color: '#5ab0a4', intensity: 0.25, z: 0.3, shadow: false },
  ],
  front: [
    { kind: 'sprites', parallax: 1.05, items: [0, 330].map((x, i) => ({ type: 'F_cloudsea', x: at(x + 165, 1.05), y: 306, w: 330, h: 50, seed: 501 + i, rmin: 4, rmax: 11, depth: 10, spread: 0.5 })) },
  ],
  emitters: [
    { preset: 'mote', x: at(240), y: 160, w: 460, h: 120, rate: 1, over: { color: [1, 0.8, 0.6] } },
  ],
};
