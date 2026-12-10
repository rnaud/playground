// node tools/rooms.mjs : validates the room maps and writes art/guides/<room>.json (map + paint text) for guide.py
import fs from 'node:fs'; import { ROOMS, COLS, ROWS } from '../world.js';
fs.mkdirSync('art/guides', { recursive: true }); let bad = 0;
for (const [id, r] of Object.entries(ROOMS)) {
  if (r.map.length !== ROWS || r.map.some(l => l.length !== COLS)) { bad++; console.log('BAD', id, r.map.map(l => l.length)); }
  fs.writeFileSync(`art/guides/${id.replace(/[:,]/g, '_')}.json`, JSON.stringify(r));
}
console.log(Object.keys(ROOMS).length, 'rooms', bad ? bad + ' bad' : 'ok');
