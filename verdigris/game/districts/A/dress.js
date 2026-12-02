// game/districts/A/dress.js — shared helpers for dressing WORLD rooms of districts A and E (owner: room dresser A/E).
// (Lives in the kit, not game/rooms/, because compile.py lists every rooms/<X>/*.js in the manifest.)
export const T = (n) => n * 16;                       // tile -> px
export const FLOOR = 208;                             // floor y of a 1-cell-high room (row 13)
// Iron lamp posts at WORLD `markers` (kind 'lamp'); A lamps stay cold until the A2 Wayflame is lit.
export const lamps = (room, o = {}) => (room.markers || []).filter((m) => m.kind === 'lamp')
  .map((m) => ({ type: 'A_lamp', x: m.x, y: m.y, h: 46, litBy: 'A2_lamplighters_rest', ...o }));
// Wayflame prop on the systems Wayflame spot (systems links it within 64 px and drives setLit).
export const wayflame = (room) => room.wayflame ? [{ type: 'A_wayflame', x: room.wayflame.x, y: room.wayflame.y }] : [];
// Faint drifting motes / spores across a rect.
export const motes = (x, y, w, h, rate = 3, over) => ({ preset: 'mote', x, y, w, h, rate, ...(over ? { over } : {}) });
