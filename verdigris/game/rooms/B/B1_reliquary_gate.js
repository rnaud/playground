// B1 Reliquary Gate (dresser: district-B). West half = dark relic hall with the dormant golem, centre = the
// lattice gate hung from the ceiling block, east half = ref2's colonnaded gate hall with the lamp engine
// over the bone pit. Floor top y 208, ceiling y 32.
import base from './B1_reliquary_gate.base.js';
import { ENVS, lampsAt, backwall, colonnade, motes, dripSteam } from '../../districts/B/dress.js';

const F = 208, C = 32;
export default {
  ...base,
  env: { ...ENVS.gate, ambient: { sky: '#9ee4d8', ground: '#3a7068', strength: 0.62 } },
  bg: 'hall',
  props: [
    ...backwall(16, 944, C, F, {
      seed: 81,
      windows: [[52, 26, 44, 120], [214, 22, 40, 104], [470, 34, 40, 132], [742, 44, 30, 120], [880, 26, 50, 130]],
      pilasters: [[34, 12], [96, 10], [196, 12], [252, 10], [440, 14], [520, 12], [700, 12], [800, 12], [860, 10], [920, 12]],
      friezes: [140], cables: [[100, 50, 190, 46, 22], [522, 60, 690, 40, 30]],
    }),
    // --- west: dormant golem (Choir Engine foreshadow), grille, machinery stack on the wall
    { type: 'B_machinetower', x: 42, y: 112, w: 48, h: 80, seed: 74, side: 'L' },
    { type: 'B_relic', x: 76, y: F, w: 84, h: 74, seed: 43, golem: true, intensity: 0.5, radius: 34 },
    { type: 'B_grille', x: 232, y: F, w: 40, h: 96, seed: 6 },
    { type: 'B_pipes', x: 286, y: F, w: 20, h: 130, count: 2, seed: 52 },
    { type: 'B_ladder', x: 160, y: F + 48, w: 16, h: 48, z: -1 },
    // --- the lattice gate (room gate 0) under the ceiling block, with a cog lock on its east jamb
    { type: 'B_lattice_gate', x: 400, y: 64, w: 16, h: 144, gate: 0, cogSide: 'R' },
    ...colonnade(352, F, 70, { seed: 13, pw: 64, cw: 42, ph: 70 }),
    // --- east hall: ref2 pairing of columns around a tall window, lamp engine over the bone pit
    ...colonnade(568, F, C + 4, { seed: 15 }),
    ...colonnade(860, F, C + 4, { seed: 17, pw: 76, cw: 50 }),
    { type: 'B_lamp_engine', x: 684, y: C, w: 104, seed: 35, anchor: 'tc' },
    { type: 'B_chain', x: 612, y: C, len: 70 },
    { type: 'B_chain', x: 760, y: C, len: 44 },
    { type: 'B_relic', x: 790, y: F, w: 70, h: 44, seed: 47, intensity: 0.45 },
    { type: 'B_candles', x: 752, y: F, n: 2, w: 8, seed: 3 },
    { type: 'B_pipes', x: 932, y: 156, w: 14, h: 120, count: 2, valve: false, seed: 57 },
    ...lampsAt(base.markers, { kinds: { 0: 'sconce' } }),
  ],
  lights: [
    { x: 200, y: -40, color: '#3a9a88', radius: 300, intensity: 0.35, z: 140, halo: 0, shadow: false },    // faint fill in the dark west half
    { x: 700, y: -40, color: '#58c8b0', radius: 330, intensity: 0.55, z: 140, halo: 0, shadow: false },   // cold fill over the east hall
    { x: 640, y: 248, color: '#ff8a50', radius: 40, intensity: 0.5, z: 6, halo: 0.2, shadow: false },      // glints on the pit spikes
  ],
  front: [{ kind: 'fog', parallax: 1, y: 196, h: 16, density: 0.22, color: '#1f5a4c', scale: 0.03, speed: 0.06, steps: 4, seed: 13 }],
  emitters: [motes(480, 120, 900, 150), dripSteam(668, 96, 2)],
};
