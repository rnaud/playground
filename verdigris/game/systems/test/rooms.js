// game/systems/test/rooms.js — systems test rooms (?room=sys_a): doors L/R/U/D, Wayflame, shrine, heart shard,
// lore tablet, ember cache, gates (steam vent / fog veil / flag), hook rings, spikes, training dummies.
// Uses the Causeway test-room environment so they render without any district kit.
import { testroom } from '../../testroom.js';

const base = { env: testroom.env, layers: testroom.layers, fg: testroom.fg, front: testroom.front, wind: testroom.wind, tileStyle: testroom.tileStyle };
const W = '#'.repeat(30), E = '#' + '.'.repeat(28) + '#';

export const sys_a = {
  ...base, id: 'sys_a', name: 'Systems Test Hall', district: 'A', map: { x: 0, y: -10 }, debug: true,
  tiles: [W, E, E, E, E, E, E, E, E, E,
    '#...............====.........#',
    '#.............................',
    '#.............................',
    '#...........^^................',
    W, W, W],
  spawns: { default: [60, 224] },
  doors: [{ side: 'R', at: 12, to: 'sys_b', toDoor: 0 }],
  wayflame: { x: 104, y: 224 },
  pickups: [
    { kind: 'heart', id: 'h1', x: 288, y: 146 },
    { kind: 'lore', id: 'guild', x: 168, y: 224 },
    { kind: 'embers', id: 'c1', x: 380, y: 224, n: 40 },
  ],
  entities: [{ kind: 'husk', x: 430, y: 224 }],
  props: [{ type: 'lamp', x: 240, y: 224, h: 46 }],
  lights: testroom.lights.slice(0, 2),
};

const Eb = '#' + '.'.repeat(58) + '#', Wb = '#'.repeat(60);
const floorB = '#'.repeat(40) + '...' + '#'.repeat(17);
// sys_b exercises lit parallax layers (renderer: per-layer lit/rim)
const litLayers = (testroom.layers || []).map((L) => L.kind === 'sprites' ? { ...L, lit: 1.2, rim: { color: '#ffb36b', dir: [-0.6, -0.8], k: 0.35 } } : L);
export const sys_b = {
  ...base, layers: litLayers, id: 'sys_b', name: 'Gate Gallery', district: 'A', map: { x: 1, y: -10 }, debug: true,
  tiles: [Wb, Eb, Eb, Eb, Eb, Eb, Eb, Eb, Eb, Eb, Eb,
    '.' + '.'.repeat(58) + '#', '.' + '.'.repeat(58) + '#', '.' + '.'.repeat(58) + '#',
    floorB, floorB, floorB],
  spawns: { default: [40, 224] },
  doors: [{ side: 'L', at: 12, to: 'sys_a', toDoor: 0 }, { side: 'D', at: 41, to: 'sys_c', toDoor: 0 }],
  pickups: [{ kind: 'ability', id: 'dash', x: 120, y: 224 }],
  gates: [
    { x: 200, y: 16, w: 16, h: 208, need: 'dash' },
    { x: 400, y: 112, w: 24, h: 112, need: 'flare' },
    { x: 800, y: 128, w: 16, h: 96, need: 'flag:test' },
  ],
  hooks: [{ x: 300, y: 96 }, { x: 520, y: 80 }],
  entities: [{ kind: 'husk', x: 560, y: 224 }],
  props: [{ type: 'lamp', x: 330, y: 224, h: 46 }, { type: 'lamp', x: 720, y: 224, h: 46, color: '#7ff2ff' }],
  lights: testroom.lights.slice(0, 2),
};

const Ec = '#' + '.'.repeat(28) + '#';
export const sys_c = {
  ...base, id: 'sys_c', name: 'Undercroft', district: 'A', map: { x: 2, y: -9 }, debug: true,
  tiles: ['#############...##############',
    Ec,
    '#............====............#',
    Ec, Ec,
    '#........=====...............#',
    Ec, Ec,
    '#..............=====.........#',
    Ec, Ec,
    '#.......=====................#',
    Ec,
    '#..................^^^.......#',
    W, W, W],
  spawns: { default: [100, 224] },
  doors: [{ side: 'U', at: 14, to: 'sys_b', toDoor: 1 }],
  pickups: [{ kind: 'heart', id: 'h2', x: 420, y: 200 }],
  entities: [{ kind: 'dummy', x: 380, y: 224, opts: { boss: true, hp: 12, title: 'Training Warden', flag: 'test' } }],
  props: [{ type: 'lamp', x: 60, y: 224, h: 46 }],
  lights: testroom.lights.slice(0, 2),
};

export const TEST_ROOMS = { sys_a, sys_b, sys_c };
