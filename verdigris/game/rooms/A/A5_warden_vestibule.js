// A5 Warden Vestibule — the boss Wayflame in a vaulted hall whose upper wall is an open three-bay arcade onto the
// fog-lit Spire behind the altar; banners on the piers; the boss door (E) is an iron
// portcullis frame with a cold cyan bar of Warden lamplight leaking through.
import base from './A5_warden_vestibule.base.js';
import { A_LIGHTS } from '../../districts/A.js';
import { lamps, wayflame, motes, FLOOR as F } from '../../districts/A/dress.js';

const room = { ...base, env: { ambient: { sky: '#4f6a66', ground: '#1e1712', strength: 0.52 } } };
room.backdrop = { towersW: [240], holesW: [110, 240, 370], glowW: 240, noSteam: true };
room.props = [
  // R2-style #12: the upper wall is an open arcade onto the fog-hole backlight (was two black façades)
  { type: 'A_arch', x: 109, y: 32, w: 150, h: 70, apex: 30, thick: 13, seed: 141, lit: 1, z: -26 },
  { type: 'A_arch', x: 240, y: 32, w: 112, h: 56, apex: 24, thick: 12, seed: 142, lit: 1, z: -27 },
  { type: 'A_arch', x: 371, y: 32, w: 150, h: 70, apex: 30, thick: 13, seed: 143, lit: 1, z: -26 },
  { type: 'A_column', x: 40, y: F, w: 26, h: 176, seed: 55, z: -24, dark: 0.6, rimSide: 'right' },
  { type: 'A_column', x: 440, y: F, w: 26, h: 176, seed: 57, z: -24, dark: 0.6, rimSide: 'left' },
  { type: 'A_chain', x: 100, y: 60, len: 70, sway: 8 }, { type: 'A_chain', x: 380, y: 60, len: 54, sway: 8 },
  { type: 'A_banner', x: 360, y: 64, w: 14, h: 40, seed: 24 },
  { type: 'A_column', x: 178, y: F, w: 30, h: 190, seed: 51, z: -18, rimSide: 'right' },
  { type: 'A_column', x: 302, y: F, w: 30, h: 190, seed: 53, z: -18, rimSide: 'left' },
  { type: 'A_banner', x: 178, y: 46, w: 18, h: 60, seed: 21, color: 'red' },
  { type: 'A_banner', x: 302, y: 46, w: 18, h: 60, seed: 22, color: 'red' },
  { type: 'A_banner', x: 120, y: 32, w: 14, h: 40, seed: 23 },
  ...wayflame(base),
  { type: 'A_door_gate', x: 466, y: F, w: 32, h: 56, open: 1, z: -2 },
  { type: 'A_chain', x: 240, y: 30, len: 50, sway: 6 },
  { type: 'A_rubble', x: 120, y: F, w: 30, count: 3, seed: 91 },
  ...lamps(base).map((l) => l.x === 88 ? { ...l, x: 40 } : l),   // keep the W plank (x 80-144) clear
];
room.lights = [
  A_LIGHTS[0], { ...A_LIGHTS[1], intensity: 0.6 },
  { x: 474, y: 182, color: '#7ff2ff', radius: 96, intensity: 0.7, z: 20, halo: 0.5, k: 10 },
  { x: 240, y: 70, color: '#7fd8c6', radius: 120, intensity: 0.25, z: 50, halo: 0, shadow: false },
];
room.emitters = [motes(60, 40, 360, 150, 2)];
export default room;
