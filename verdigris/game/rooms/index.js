// Lead-owned room registry. Room modules live in game/rooms/<X>/<id>.js and are listed in manifest.js.
import { DISTRICTS } from '../districts/index.js';
import { MANIFEST as GLOBAL } from './manifest.js';
export const ROOMS = {};
// Per-district manifests (game/rooms/<X>/manifest.js) avoid concurrent-edit races on one shared file.
const per = await Promise.all(['A', 'B', 'C', 'D', 'E', 'F'].map(async (x) => {
  try { return (await import(`./${x}/manifest.js`)).MANIFEST; } catch { return []; }
}));
const MANIFEST = [...new Set([...GLOBAL, ...per.flat()])];
await Promise.all(MANIFEST.map(async (path) => {
  try { const m = await import(`./${path}`); const r = m.default || m.room; ROOMS[r.id] = r; }
  catch (e) { console.error(`room ${path}:`, e); }
}));
// Merge district defaults under room overrides.
const _merged = new WeakMap();
export function withDistrict(room) {
  const d = DISTRICTS[room.district];
  if (!d) return room;
  if (_merged.has(room)) return _merged.get(room);
  const env = { ...(d.env || {}), ...(room.env || {}) };
  const out = {
    ...room, env,
    tileStyle: room.tileStyle || d.tileStyle,
    layers: room.layers || (d.layers ? d.layers(room) : []),
    fg: room.fg || (d.fg ? d.fg(room) : []),
    music: room.music || d.music || room.district,
  };
  _merged.set(room, out);
  return out;
}
