// F1 Spire Lift (dresser: district-F, R3 rebuild). The hollow spire is open to the sky on its far side: through
// a stacked arcade of tall arches the climb runs from Causeway fog teal (bottom) through verdigris copper to the
// sunset (top). Far spires stand in the cloud sea; buttress silhouettes in two depths; a spiral stair winds up
// the far wall; the lift winch sits in the crown chamber with its cables down to the broken cage.
// 480 x 816; crown shaft x 192-256 at the top, entry shaft from A3 at the bottom.
import base from './F1_spire_lift.base.js';
import { ENVS } from '../../districts/F.js';

const H = 816, LH = (f) => Math.round(270 + (H - 270) * f);
const stairs = [];
for (let k = 0; k < 6; k++) stairs.push({ type: 'F_stair', x: k % 2 ? 300 : 180, y: LH(0.7) - 20 - k * 104, w: 210, h: 96, flipX: k % 2 === 1 });
const layers = [
  { kind: 'sprites', parallax: 0.35, items: [{ type: 'F_skypanel', x: 240, y: LH(0.35) + 6, w: 480, h: LH(0.35) + 12, stops: ['#ff785b', '#ed7672', '#c8636c', '#7a6a6a', '#4f9a80', '#2f6a5a', '#425956', '#284b51'] }] },
  { kind: 'sprites', parallax: 0.35, items: [0, 320].map((x, i) => ({ type: 'F_skyclouds', x: x + 160, y: 150, w: 320, h: 120, seed: 601, count: 10 })) },
  { kind: 'sprites', parallax: 0.4, fog: 0.35, fogColor: '#4f8a7c', items: [[70, 220, 46], [200, 280, 70], [390, 240, 54]].map(([x, h, w], i) => ({ type: 'F_farspire', x, y: LH(0.4) - 20, w, h, seed: 611 + i })) },
  { kind: 'sprites', parallax: 0.4, items: [0, 320].map((x, i) => ({ type: 'F_cloudsea', x: x + 160, y: LH(0.4) + 10, w: 320, h: 110, seed: 621 + i, low: 1, rmin: 6, rmax: 14, depth: 12, rimColor: '#8fd6b8' })) },
  { kind: 'sprites', parallax: 0.45, tint: [0.4, 0.36, 0.38, 1], rim: { color: '#ffb08a', dir: [-0.8, -0.5], k: 0.5 }, items: [
    { type: 'F_buttress', x: -10, y: 120, w: 110, h: 230, seed: 631, anchor: 'tl' }, { type: 'F_buttress', x: 380, y: 260, w: 110, h: 230, seed: 632, flip: true, anchor: 'tl' }] },
  { kind: 'sprites', parallax: 0.55, lit: 1.3, rim: { color: '#ffb08a', dir: [-0.8, -0.5], k: 0.3 }, items: [0, 1, 2, 3].map((r) => ({ type: 'F_arcadewall', x: 0, y: r * 150, w: 480, h: 150, bay: 160, pier: 34, top: 14, sill: 22, off: r % 2 ? 80 : 0, seed: 641 + r, anchor: 'tl' })) },
  { kind: 'sprites', parallax: 0.7, lit: 1.2, fog: 0.25, fogColor: '#3a4a48', tint: [0.55, 0.55, 0.56, 1], items: stairs },   // background stair: muted so real decks (mint lip) stand out
  { kind: 'sprites', parallax: 0.8, tint: [0.22, 0.2, 0.22, 1], rim: { color: '#ffb08a', dir: [-0.8, -0.5], k: 0.4 }, items: [
    { type: 'F_buttress', x: -30, y: 380, w: 90, h: 260, seed: 651, anchor: 'tl' }, { type: 'F_buttress', x: 420, y: 80, w: 90, h: 240, seed: 652, flip: true, anchor: 'tl' }] },
  { kind: 'fog', parallax: 0.75, y: LH(0.75) - 70, h: 70, mode: 'ground', density: 0.5, color: '#3a6e66', scale: 0.03, speed: 0.04, steps: 4, seed: 17 },
];
export default {
  ...base,
  zone: 'interior',
  env: { ...ENVS.interior, ambient: { sky: '#ffd0b0', ground: '#5a8a80', strength: 0.75 } },
  tileStyle: { kind: 'F_spire', seed: 9, bh: 8, bw: 16, copper: true },
  layers,
  wind: [0, -4],
  props: [
    // lift machinery: winch in the crown chamber, cables down to the broken cage, counterweight chain
    { type: 'F_winch', x: 360, y: 18, w: 120, h: 90, seed: 5 },
    { type: 'F_chain', x: 350, y: 70, len: 362 },
    { type: 'F_chain', x: 370, y: 70, len: 350 },
    { type: 'F_brokencage', x: 360, y: 470, w: 44, h: 40, seed: 3 },
    { type: 'F_chain', x: 420, y: 70, len: 170 },
    { type: 'F_bell', x: 420, y: 240, w: 22, h: 26 },
    // copper ribs hugging the walls
    { type: 'F_spire_rib', x: 34, y: 640, w: 30, h: 300, seed: 11, bend: 14, z: -20 },
    { type: 'F_spire_rib', x: 446, y: 560, w: 30, h: 300, seed: 12, bend: 14, flipX: true, z: -20 },
    { type: 'F_slit', x: 40, y: 90, w: 8, h: 40, warm: 1 }, { type: 'F_slit', x: 430, y: 760, w: 8, h: 30, warm: 0 },
    ...base.markers.filter((m) => m.kind === 'walllamp').map((m) => ({ type: 'F_lantern', x: m.wall === 'L' ? m.x + 4 : m.x - 4, y: m.y - 22, len: 10, radius: 90, intensity: 1.1 })),
  ],
  lights: [
    { x: 240, y: -40, color: '#ffb08a', radius: 380, intensity: 0.8, z: 120, halo: 0.1, shadow: false },
    { x: 240, y: 840, color: '#5aa494', radius: 340, intensity: 0.6, z: 120, halo: 0, shadow: false },
  ],
  emitters: [
    { preset: 'mote', x: 240, y: 200, w: 440, h: 300, rate: 1.2, over: { color: [1, 0.8, 0.6] } },
    { preset: 'mote', x: 240, y: 600, w: 440, h: 300, rate: 1, over: { color: [0.6, 1, 0.9] } },
  ],
};
