// A5 Warden Vestibule — the boss Wayflame in a closed vaulted hall: dark façades left and right leave one tall
// slit that frames the distant Spire behind the altar; banners on the piers; the boss door (E) is an iron
// portcullis frame with a cold cyan bar of Warden lamplight leaking through.
import base from './A5_warden_vestibule.base.js';
import { A_LIGHTS } from '../../districts/A.js';
import { lamps, wayflame, motes, FLOOR as F } from '../../districts/A/dress.js';

const room = { ...base, env: { ambient: { sky: '#4f6a66', ground: '#1e1712', strength: 0.52 } } };
room.backdrop = { towersW: [240], holesW: [240], glowW: 240, noSteam: true };
room.props = [
  { type: 'A_facade', x: 104, y: F, w: 132, h: 230, seed: 47, cornice: 60, z: -26, rimSide: 'right' },
  { type: 'A_facade', x: 376, y: F, w: 132, h: 230, seed: 48, cornice: 60, z: -26, rimSide: 'left' },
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
