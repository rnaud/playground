// game/districts/B/dress.js — room-dressing helpers for district B rooms (owner: district-B).
// Rooms spread their generated .base.js and add props/lights built with these helpers.
import { ENVS } from '../B.js';
export { ENVS };

// Cyan wall lamps at the compiler's `markers` (kind 'walllamp'; wall L/R = tube on that wall, U = hanging cage).
// o.kinds: { [index]: 'tube'|'sconce'|'hang'|'engine' } to vary fixtures; o.skip: [indices].
export function lampsAt(markers, o = {}) {
  const out = [];
  (markers || []).filter((m) => m.kind === 'walllamp').forEach((m, i) => {
    if ((o.skip || []).includes(i)) return;
    const kind = (o.kinds || {})[i] || (m.wall === 'U' ? 'hang' : 'tube');
    if (kind === 'hang') out.push({ type: 'B_hanglamp', x: m.x, y: (o.ceil ?? m.y - 44), len: Math.max(8, m.y - 12 - (o.ceil ?? m.y - 44)) });
    else if (kind === 'engine') out.push({ type: 'B_lamp_engine', x: m.wall === 'R' ? m.x - 40 : m.x + 40, y: m.y - 40, w: 96, seed: 31 + i, anchor: 'tc', flipX: m.wall === 'R' });
    else if (kind === 'sconce') out.push({ type: 'B_walllamp', x: m.x, y: m.y + 3, kind: 'sconce' });
    else out.push({ type: 'B_walllamp', x: m.x, y: m.y + 15, h: 30 });
  });
  return out;
}

// Vault back wall between x0..x1, y0..y1 (world px), split into <= 480 px segments. windows/pilasters/cables
// are given in WORLD x and converted per segment. windows: [x, w, top, bottom]; pilasters: [x, w].
export function backwall(x0, x1, y0, y1, o = {}) {
  const out = [], seg = o.seg || 480;
  for (let sx = x0, k = 0; sx < x1; sx += seg, k++) {
    const w = Math.min(seg, x1 - sx);
    const loc = (arr, n) => (arr || []).filter((a) => a[0] + (a[1] > 0 && n === 'w' ? a[1] : 0) > sx - 40 && a[0] < sx + w + 40).map((a) => [a[0] - sx, ...a.slice(1)]);
    out.push({ type: 'B_backwall', x: sx, y: y0, w, h: y1 - y0, seed: (o.seed || 81) + k, anchor: 'tl', z: o.z ?? -40,
      windows: loc(o.windows, 'w').map(([x, ww, t, b]) => [x, ww, t - y0, b - y0]),
      pilasters: loc(o.pilasters, 'w'),
      friezes: (o.friezes || []).map((f) => f - y0),
      cables: (o.cables || []).filter((c) => c[0] >= sx && c[0] < sx + w).map(([a, b, c, d, e]) => [a - sx, b - y0, c - sx, d - y0, e]) });
  }
  return out;
}

// A colossal banded column standing on a corbelled pedestal (ref2), floor at fy, column top at ty.
export function colonnade(x, fy, ty, o = {}) {
  const ph = o.ph || 84, pw = o.pw || 84, cw = o.cw || 56, ch = fy - ph + 15 - ty;
  const bands = o.bands || [12, Math.round(ch * 0.5), ch - 10];
  return [
    { type: 'B_pedestal', x, y: fy, w: pw, h: ph, colW: cw, seed: (o.seed || 11) },
    { type: 'B_column', x, y: fy - ph + 15, w: cw, h: ch, seed: (o.seed || 11) + 3, bands, bandH: 9, panels: 5 },
  ];
}

export const motes = (x, y, w, h, rate = 1.2) => ({ preset: 'mote', x, y, w, h, rate, over: { color: [0.5, 1, 0.9] } });
export const dripSteam = (x, y, rate = 3) => ({ preset: 'steam', x, y, w: 6, h: 2, rate, over: { vy: [-30, -14], life: [1.2, 2.2], color: [0.4, 0.7, 0.62] } });
