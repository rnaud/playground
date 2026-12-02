// game/rooms/B/showcase.js — District B showcase: recreates references/user/ref2-vault-gate.png in the
// 16:9 framing of references/locked/district-B-reliquary.png: tall arched barred gate between two huge
// banded columns on corbelled pedestals, cyan wall lamps, grille, gargoyle machinery, stone relic with a
// cyan core, a lone warm candle, black under-floor void. Authored in screen space for camera x = V.
const V = 48;
const at = (X, f = 1) => X + V * f;

export default {
  id: 'B_showcase',
  district: 'B',
  view: [V, 0],
  // 36 x 17 (576 x 272). Floor top at y = 224; rows below fade into the black void.
  tiles: [...Array(14).fill('##' + '.'.repeat(32) + '##'), ...Array(3).fill('#'.repeat(36))],
  height: 272,
  spawns: { default: [at(240), 224] },
  wind: [0, 0],
  props: [
    // back wall with tall lit slits (the far hall shows through them)
    { type: 'B_backwall', x: 0, y: -8, w: 576, h: 232, seed: 81, anchor: 'tl',
      windows: [[at(64), 32, -20, 100], [at(384), 32, -20, 100], [at(216), 48, -40, 6]],
      pilasters: [[at(40), 14], [at(110), 14], [at(200), 10], [at(282), 10], [at(352), 14], [at(426), 14], [at(500), 14]],
      friezes: [104], cables: [[at(98), 52, at(150), 44, 20], [at(330), 46, at(382), 56, 20]] },
    // gate + columns
    { type: 'B_gate', x: at(240), y: 224, w: 98, h: 206, seed: 21 },
    { type: 'B_pedestal', x: at(166), y: 224, w: 84, h: 106, colW: 58, seed: 11 },
    { type: 'B_pedestal', x: at(314), y: 224, w: 84, h: 106, colW: 58, seed: 12 },
    { type: 'B_column', x: at(166), y: 119, w: 58, h: 132, seed: 7, bands: [14, 70, 124], bandH: 9, panels: 5 },
    { type: 'B_column', x: at(314), y: 119, w: 58, h: 132, seed: 8, bands: [14, 70, 124], bandH: 9, panels: 5 },
    // left side: machinery tower, gargoyle, grille, lamps
    { type: 'B_machinetower', x: at(26), y: 226, w: 52, h: 240, seed: 71, side: 'L' },
    { type: 'B_gargoyle_machine', x: at(56), y: 6, w: 100, seed: 31, anchor: 'tc' },
    { type: 'B_walllamp', x: at(46), y: 70, h: 30 },
    { type: 'B_walllamp', x: at(84), y: 118, kind: 'sconce' },
    { type: 'B_grille', x: at(102), y: 224, w: 44, h: 110, seed: 5 },
    // right side
    { type: 'B_machinetower', x: at(454), y: 226, w: 52, h: 240, seed: 73, side: 'R' },
    { type: 'B_gargoyle_machine', x: at(426), y: 4, w: 92, seed: 33, anchor: 'tc', flipX: true },
    { type: 'B_walllamp', x: at(434), y: 112, h: 30 },
    { type: 'B_walllamp', x: at(396), y: 118, kind: 'sconce' },
    { type: 'B_pipes', x: at(414), y: 224, w: 22, h: 100, count: 3, seed: 51 },
    { type: 'B_relic', x: at(364), y: 224, w: 96, h: 54, seed: 41 },
    // the lone warm accent
    { type: 'B_candle', x: at(176), y: 224 },
  ],
  lights: [
    // soft cold fill from the upper hall so the columns read (ref2 is dim, not black)
    { x: at(240), y: -60, color: '#58c8b0', radius: 400, intensity: 0.75, z: 140, halo: 0, shadow: false },
  ],
  front: [
    { kind: 'fog', parallax: 1, y: 214, h: 16, density: 0.22, color: '#1f5a4c', scale: 0.03, speed: 0.06, steps: 4, seed: 13 },
  ],
  emitters: [
    { preset: 'mote', x: at(240), y: 130, w: 420, h: 160, rate: 1.5, over: { color: [0.5, 1, 0.9] } },
  ],
};
