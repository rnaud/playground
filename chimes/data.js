// Tunings measured from Koshi's own recordings (koshi.fr/en/koshi-chimes).
// Each recording was decoded, averaged into a 32k-point spectrum and the peaks
// grouped by shared onsets, which separates the eight rods from their overtones.
//
// What the analysis showed, and what the synth reproduces:
//  - every rod rings a fundamental plus inharmonic partials at ~2.78x, ~5.45x
//    and ~8.97x — the free-bar series (2.756 / 5.404 / 8.933);
//  - the four "Elements" chimes sit roughly 30 cents flat of A=440 with a much
//    louder second partial (brighter, glassier) and a strong low body hum
//    around 100–290 Hz from the bamboo tube;
//  - the four "Earth" chimes are tuned to A=440, darker (second partial
//    ~12 dB down) and have almost no body hum.
//
//   rods      fundamentals in Hz, low to high
//   p2        level of the 2.78x partial relative to the fundamental
//   hum       body resonances excited on each strike, humGain their level
//   hues      rod colour hue ramp (low rod -> high rod)

export const CHIMES = [
  {
    id: 'terra', name: 'Terra', family: 'Elements', element: 'Earth',
    rods: [382, 515, 645, 684, 773, 1040, 1320, 1580],
    hum: [110, 125, 167, 213, 254], humGain: 0.10, p2: 0.6, sustain: 1.0,
    hues: [40, 12], sat: 72, bg: ['#3b2517', '#100906'], accent: '#f2a65a',
  },
  {
    id: 'aqua', name: 'Aqua', family: 'Elements', element: 'Water',
    rods: [429, 577, 684, 767, 867, 1170, 1397, 1771],
    hum: [110, 124, 140, 188, 223, 284], humGain: 0.12, p2: 0.65, sustain: 1.0,
    hues: [172, 205], sat: 65, bg: ['#0f3542', '#03111a'], accent: '#5fd4d0',
  },
  {
    id: 'aria', name: 'Aria', family: 'Elements', element: 'Air',
    rods: [320, 428, 513, 642, 868, 984, 1044, 1318],
    hum: [104, 140, 157, 168, 213], humGain: 0.09, p2: 0.55, sustain: 1.0,
    hues: [255, 195], sat: 60, bg: ['#2d2d4f', '#0c0d1b'], accent: '#bab8ff',
  },
  {
    id: 'ignis', name: 'Ignis', family: 'Elements', element: 'Fire',
    rods: [384, 483, 576, 768, 980, 1167, 1568, 1775],
    hum: [124, 157, 188, 252, 284], humGain: 0.10, p2: 0.9, sustain: 1.0,
    hues: [6, 46], sat: 86, bg: ['#40170d', '#110504'], accent: '#ff7a3d',
  },
  {
    id: 'forest', name: 'Forest', family: 'Earth', element: 'Forest',
    rods: [366, 415, 439, 553, 742, 832, 882, 1113],
    hum: [113, 195], humGain: 0.025, p2: 0.24, sustain: 1.1,
    hues: [92, 150], sat: 52, bg: ['#173320', '#050e07'], accent: '#93d47c',
  },
  {
    id: 'mountain', name: 'Mountain', family: 'Earth', element: 'Mountain',
    rods: [413, 439, 494, 661, 833, 882, 988, 1322],
    hum: [100, 161, 213], humGain: 0.025, p2: 0.26, sustain: 1.15,
    hues: [200, 232], sat: 32, bg: ['#2b3443', '#0a0d13'], accent: '#cbd8ec',
  },
  {
    id: 'ocean', name: 'Ocean', family: 'Earth', element: 'Ocean',
    rods: [369, 493, 553, 624, 740, 989, 1112, 1246],
    hum: [121, 160, 179, 201], humGain: 0.025, p2: 0.22, sustain: 1.1,
    hues: [188, 226], sat: 72, bg: ['#0b2848', '#030915'], accent: '#52a9ff',
  },
  {
    id: 'river', name: 'River', family: 'Earth', element: 'River',
    rods: [415, 464, 493, 622, 829, 934, 991, 1246],
    hum: [114, 135, 152, 163, 201], humGain: 0.025, p2: 0.22, sustain: 1.1,
    hues: [158, 196], sat: 48, bg: ['#173337', '#051012'], accent: '#80e1c9',
  },
];

const NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];

export function noteName(f) {
  const m = Math.round(69 + 12 * Math.log2(f / 440));
  return NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);
}

export function pitchClasses(rods) {
  const seen = [];
  for (const f of rods) {
    const n = noteName(f).replace(/\d+$/, '');
    if (!seen.includes(n)) seen.push(n);
  }
  return seen;
}
