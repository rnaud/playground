// F1 Spire Lift (dresser: district-F). Hollow verdigris tower: copper inner wall + spiral ribs behind,
// chains hanging the full height, the broken lift cage, sunset slit windows warming toward the top.
// 480 x 816; crown shaft x 192-256 at the top, entry shaft from A3 at the bottom.
import base from './F1_spire_lift.base.js';
import { ENVS } from '../../districts/F.js';

const slit = (x, y, h = 36) => ({ type: 'F_slit', x, y, w: 8, h, warm: Math.max(0, Math.min(1, 1.15 - y / 640)), radius: 60, intensity: 0.55 + 0.4 * (1 - y / 816) });
export default {
  ...base,
  zone: 'interior',
  env: ENVS.interior,
  wind: [0, -4],
  props: [
    // slit windows up both walls (warm sunset near the crown, teal fog light low down)
    slit(40, 90), slit(330, 70, 44), slit(420, 128),
    slit(40, 300, 44), slit(430, 296, 30),
    slit(250, 440, 44), slit(424, 520),
    slit(60, 620), slit(400, 760, 30),
    // spiral copper ribs on the inner wall (world plane, behind tiles)
    { type: 'F_spire_rib', x: 40, y: 640, w: 30, h: 310, seed: 11, bend: 14, z: -20 },
    { type: 'F_spire_rib', x: 444, y: 560, w: 30, h: 330, seed: 12, bend: 14, flipX: true, z: -20 },
    { type: 'F_spire_rib', x: 300, y: 224, w: 26, h: 200, seed: 13, bend: 10, z: -22 },
    // chains hanging the full height + the broken lift cage on two of them
    { type: 'F_chain', x: 136, y: 0, len: 316 },
    { type: 'F_chain', x: 316, y: 240, len: 196 },
    { type: 'F_chain', x: 348, y: 240, len: 182 },
    { type: 'F_brokencage', x: 332, y: 470, w: 44, h: 40, seed: 3 },
    { type: 'F_chain', x: 230, y: 0, len: 150, z: -21 },
    { type: 'F_chain', x: 214, y: 660, len: 140, z: -21 },
    { type: 'F_chain', x: 100, y: 330, len: 280 },
    { type: 'F_bell', x: 410, y: 240, w: 26, h: 30 },
    // lamps at the markers (iron lanterns on short wall brackets)
    ...base.markers.filter((m) => m.kind === 'walllamp').map((m) => ({ type: 'F_lantern', x: m.wall === 'L' ? m.x + 4 : m.x - 4, y: m.y - 22, len: 10, radius: 90, intensity: 1.1 })),
  ],
  lights: [
    { x: 240, y: -40, color: '#ffb08a', radius: 360, intensity: 0.7, z: 120, halo: 0.1, shadow: false },   // sunset spilling down the crown shaft
    { x: 240, y: 840, color: '#5aa494', radius: 320, intensity: 0.5, z: 120, halo: 0, shadow: false },     // fog light from below
  ],
  front: [{ kind: 'fog', parallax: 1, y: 600, h: 60, density: 0.18, color: '#2a5a52', scale: 0.03, speed: 0.05, steps: 5, seed: 41 }],
  emitters: [
    { preset: 'mote', x: 240, y: 200, w: 440, h: 300, rate: 1.2, over: { color: [1, 0.8, 0.6] } },
    { preset: 'mote', x: 240, y: 600, w: 440, h: 300, rate: 1, over: { color: [0.6, 1, 0.9] } },
  ],
};
