#!/usr/bin/env node
// Compose one hand-designed 256x144 screen from js/art/gbc.js and write it as an upscaled PNG.
//   node tools/mock-gbc.mjs out.png [scale=4]
import fs from 'node:fs'; import zlib from 'node:zlib';
import { Bmp, textBmp } from '../js/pix.js?v=10';
import { HERO } from '../js/art/hero.js?v=10';
import * as G from '../js/art/gbc.js?v=10';

const out = process.argv[2] || 'mock.png', S = +(process.argv[3] || 4);
const scr = new Bmp(256, 144);

// terrain, 16x8 tiles under a 16 px HUD: s sand, g grass, f flowers, w water, c/C cliff face (top/bottom row)
const MAP = [
  'wwwssgggggsssggg',
  'wwwssgggggsssggg',
  'wwwsssgfggssgggg',
  'wwwssssggsssssgg',
  'wwssggsssssssggg',
  'wwsggggfgsssgggg',
  'wsggggggggsssggg',
  'wsgggggggggsssgg',
];
const at = (x, y) => (MAP[y] && MAP[y][x]) || (x < 0 ? 'w' : 's');
const isG = c => c === 'g' || c === 'f';
for (let ty = 0; ty < 8; ty++) for (let tx = 0; tx < 16; tx++) {
  const c = at(tx, ty), nb = k => { const [dx, dy] = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0], ne: [1, -1], nw: [-1, -1], se: [1, 1], sw: [-1, 1] }[k]; return at(tx + dx, ty + dy); };
  const flags = f => Object.fromEntries(['n', 'e', 's', 'w', 'ne', 'nw', 'se', 'sw'].map(k => [k, f(nb(k))]));
  const t = c === 'w' ? G.water(tx, ty, 0, flags(x => x === 'w')) : c === 'f' ? G.flowers(tx, ty, flags(isG)) : c === 'g' ? G.grass(tx, ty, flags(isG)) : G.sand(tx, ty);
  scr.blit(t, tx * 16, 16 + ty * 16);
}
// objects, placed on whole tiles (x, y = top-left tile)
const put = (b, tx, ty) => scr.blit(b, tx * 16, 16 + ty * 16);
const TREE = G.tree(), FALL = G.tree(G.C.fall), BUSH = G.bush();
for (const [x, y, t] of [[12, -1, TREE], [14, -1, TREE], [14, 1, FALL], [5, 6, TREE], [3, 6, TREE], [14, 6, TREE]]) put(t, x, y);
put(G.burrow(), 7, -0.25);
for (const x of [5, 6]) put(BUSH, x, 3);
put(G.sign(), 10, 2); put(G.rock(), 11, 4); put(G.rock(), 12, 4); put(G.stump(), 3, 0); put(G.stump(), 3, 1);
for (const x of [9, 10, 11]) put(G.fence(), x, 6);
for (const [x, y] of [[3, 3], [3, 4], [2, 5], [1, 6]]) put(G.cattails(), x, y);
for (const [x, y] of [[1, 1], [0, 3]]) put(G.lily(), x, y);
// Tansy on the path
scr.blit(HERO.down[0], 8 * 16, 16 + 3 * 16 - 4);

// LA-style HUD: a cream bar with B[ ] A[ ] brackets, a seed counter and hearts
scr.rect(0, 0, 256, 16, G.C.hud[0]);
const txt = (s, x, y) => scr.blit(textBmp(s, G.C.k), x, y);
txt('B', 4, 4); txt('A', 52, 4); txt('000', 108, 8);
const bracket = (x, open) => { for (let y = 2; y < 14; y++) scr.set(x + (open ? 0 : 1), y, G.C.k); for (const y of [2, 13]) scr.set(x + (open ? 1 : 0), y, G.C.k); };
bracket(11, true); bracket(40, false); bracket(59, true); bracket(88, false);
scr.blit(G.sword ? G.sword() : new Bmp(1, 1), 16, 4);
for (let i = 0; i < 3; i++) { const x = 200 + i * 10; for (const [dx, dy] of [[1, 0], [2, 0], [5, 0], [6, 0], [0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [5, 1], [6, 1], [7, 1], [0, 2], [1, 2], [2, 2], [3, 2], [4, 2], [5, 2], [6, 2], [7, 2], [1, 3], [2, 3], [3, 3], [4, 3], [5, 3], [6, 3], [2, 4], [3, 4], [4, 4], [5, 4], [3, 5], [4, 5]]) scr.set(x + dx, 4 + dy, dx < 2 && dy < 2 ? '#f8a0a0' : '#e02020'); }

// PNG
const w = 256 * S, h = 144 * S, raw = Buffer.alloc((w * 4 + 1) * h);
for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const s = ((j / S | 0) * 256 + (i / S | 0)) * 4, o = j * (w * 4 + 1) + 1 + i * 4; raw[o] = scr.d[s]; raw[o + 1] = scr.d[s + 1]; raw[o + 2] = scr.d[s + 2]; raw[o + 3] = 255; }
const crcT = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc = b => { let c = -1; for (const v of b) c = crcT[(c ^ v) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
fs.writeFileSync(out, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
console.log('mock ->', out);
