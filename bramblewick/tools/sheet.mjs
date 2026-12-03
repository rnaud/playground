#!/usr/bin/env node
// Render every authored sprite to one upscaled PNG for review: node tools/sheet.mjs out.png [scale]
// Lays out each art module's exports on a mid-grey and a dark strip so outlines and highlights both read.
import fs from 'node:fs'; import zlib from 'node:zlib';
import { Bmp } from '../js/pix.js?v=10';
import { P } from '../js/palette.js?v=10';

const out = process.argv[2] || 'sheet.png', S = +(process.argv[3] || 4);
const items = [];
const collect = (name, v) => {
  if (v instanceof Bmp) items.push([name, v]);
  else if (Array.isArray(v)) v.forEach((x, i) => collect(`${name}${i}`, x));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) collect(`${name}.${k}`, x);
};
for (const m of (process.argv[4] || 'hero,foes,props').split(',')) {
  try { const mod = await import(`../js/art/${m}.js?v=10`); for (const [k, v] of Object.entries(mod)) collect(k, v); }
  catch (e) { if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e; }
}
if (!process.argv[4]) try { const t = await import('../js/tiles.js?v=10'); if (t.sampleTiles) collect('tiles', t.sampleTiles()); } catch (e) { if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e; }

// shelf packing, 512 px wide at 1x
const W = 400, pad = 3; let x = pad, y = pad, rowH = 0; const pos = [];
for (const [, b] of items) {
  if (x + b.w + pad > W) { x = pad; y += rowH + pad; rowH = 0; }
  pos.push([x, y]); x += b.w + pad; rowH = Math.max(rowH, b.h);
}
const H = y + rowH + pad;
const sheet = new Bmp(W, H);
sheet.rect(0, 0, W, H, P.grass[3]);
sheet.rect(0, H >> 1, W, H - (H >> 1), P.brick[1]);
items.forEach(([, b], i) => sheet.blit(b, pos[i][0], pos[i][1]));

// upscale + PNG encode
const w = W * S, h = H * S, raw = Buffer.alloc((w * 4 + 1) * h);
for (let j = 0; j < h; j++) {
  raw[j * (w * 4 + 1)] = 0;
  for (let i = 0; i < w; i++) {
    const s = ((j / S | 0) * W + (i / S | 0)) * 4, o = j * (w * 4 + 1) + 1 + i * 4;
    raw[o] = sheet.d[s]; raw[o + 1] = sheet.d[s + 1]; raw[o + 2] = sheet.d[s + 2]; raw[o + 3] = 255;
  }
}
const crcT = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc = b => { let c = -1; for (const v of b) c = crcT[(c ^ v) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
fs.writeFileSync(out, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
console.log(`${items.length} sprites -> ${out} (${w}x${h})`);
for (const [n, b] of items) if (b.w > 64 || b.h > 64) console.log('  large', n, b.w, b.h);
