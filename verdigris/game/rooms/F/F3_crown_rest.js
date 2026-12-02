// F3 Crown Rest (dresser: district-F). Crown gallery: a brick arcade of pointed arches open to the sunset,
// the cold Heartlamp looming through the middle arches, the Keeper's confession on a lectern, lamp posts,
// hanging lanterns. Floor y 208, ceiling y 32.
import base from './F3_crown_rest.base.js';
import { ENVS, layers as Flayers } from '../../districts/F.js';

const room = { ...base, zone: 'upper' };
const L = Flayers(room).filter((l) => l.parallax !== 0.4);
L.push({ kind: 'sprites', parallax: 0.22, rim: { color: '#ffb08a', dir: [-0.8, -0.5], k: 0.35 }, items: [
  { type: 'F_tower', x: 300, y: 330, w: 200, h: 212, seed: 7, waist: 0.38 },
  { type: 'F_heartlamp', x: 292, y: 152, r: 46, state: 'dark', seed: 3 },
] });
L.push({ kind: 'sprites', parallax: 0.4, items: [0, 340].map((x, i) => ({ type: 'F_cloudsea', x: x + 170, y: 330, w: 340, h: 90, seed: 77 + i, rmin: 6, rmax: 16, depth: 14, spread: 0.35 })) });
export default {
  ...room,
  env: ENVS.upper,
  layers: L,
  props: [
    { type: 'F_arcadewall', x: 16, y: 32, w: 448, h: 176, bay: 112, pier: 30, top: 18, sill: 34, off: 0, seed: 9 },
    { type: 'F_lectern', x: 136, y: 208 },
    ...base.markers.filter((m) => m.kind === 'lamp').map((m) => ({ type: 'F_lamppost', x: m.x, y: m.y, h: 46 })),
    { type: 'F_lantern', x: 100, y: 32, len: 26 }, { type: 'F_lantern', x: 380, y: 32, len: 34 },
    { type: 'F_chain', x: 240, y: 32, len: 24 },
    { type: 'F_railing', x: 194, y: 174, w: 96, z: -29 },
  ],
  lights: [
    { type: 'dir', dir: [-0.9, -0.3], color: '#ffb08a', intensity: 0.5, z: 0.3, shadow: true, range: 200 },
    { x: 0, y: 180, color: '#ff9a6a', radius: 160, intensity: 0.6, z: 30, halo: 0.3, shadow: false },
  ],
  emitters: [{ preset: 'mote', x: 240, y: 140, w: 440, h: 120, rate: 1.2, over: { color: [1, 0.8, 0.6] } }],
};
