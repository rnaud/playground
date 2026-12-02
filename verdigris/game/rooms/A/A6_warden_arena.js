// A6 Warden Arena — cathedral nave: an amber rose window high in the centre (warm backlight; cyan is kept for the Warden lamp),
// symmetric reeded columns, chains and banners, a fog band over the floor, cracked flagstones (rubble), the Ember
// Dash shrine niche at x52 and the one-way shortcut portcullis on the E door. Floor and perches kept clear.
import base from './A6_warden_arena.base.js';
import { A_LIGHTS, A_front } from '../../districts/A.js';
import { motes, FLOOR as F } from '../../districts/A/dress.js';

const room = { ...base, env: { ambient: { sky: '#4a625e', ground: '#1a1410', strength: 0.46 } } };
room.backdrop = { towersW: [480], holesW: [480], glowW: 480, noSteam: true };
room.front = A_front(room);
room.props = [
  { type: 'A_rosewindow', x: 480, y: 118, r: 62, seed: 5, z: -36, glass: 'amber' },
  { type: 'A_arch', x: 480, y: -10, w: 620, h: 64, apex: 20, thick: 16, seed: 88, z: -30 },
  { type: 'A_column', x: 330, y: F, w: 44, h: 220, seed: 61, z: -26, rimSide: 'right' },
  { type: 'A_column', x: 630, y: F, w: 44, h: 220, seed: 63, z: -26, rimSide: 'left' },
  { type: 'A_column', x: 110, y: F, w: 60, h: 250, seed: 65, z: -22, rimSide: 'right' },
  { type: 'A_column', x: 850, y: F, w: 60, h: 250, seed: 67, z: -22, rimSide: 'left' },
  { type: 'A_column', x: 220, y: F, w: 28, h: 220, seed: 69, dark: 0.5, z: -30 },
  { type: 'A_column', x: 740, y: F, w: 28, h: 220, seed: 71, dark: 0.5, z: -30 },
  { type: 'A_banner', x: 330, y: 40, w: 18, h: 64, seed: 31, color: 'red' },
  { type: 'A_banner', x: 630, y: 40, w: 18, h: 64, seed: 32, color: 'red' },
  { type: 'A_chain', x: 410, y: 16, len: 110, sway: 10 }, { type: 'A_chain', x: 550, y: 16, len: 90, sway: 10 },
  { type: 'A_chain', x: 170, y: 16, len: 60, sway: 14 }, { type: 'A_chain', x: 790, y: 16, len: 70, sway: 14 },
  { type: 'A_rubble', x: 420, y: F, w: 40, count: 4, seed: 93 }, { type: 'A_rubble', x: 560, y: F, w: 30, count: 3, seed: 94 },
  { type: 'A_ability_shrine', x: 840, y: F, relic: 'dash' },
  { type: 'A_door_gate', x: 936, y: F, w: 16, h: 48, gate: 'shortcut_A6' },
];
room.lights = [
  A_LIGHTS[0], { ...A_LIGHTS[1], intensity: 0.6 },
  { x: 480, y: 110, color: '#e8b878', radius: 260, intensity: 0.45, z: 50, halo: 0.25, k: 10 },   // warm rose-window backlight (Warden lamp stays the only cyan)
];
room.emitters = [motes(40, 40, 880, 160, 5)];
export default room;
