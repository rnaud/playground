import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { inflateSync, crc32 } from 'node:zlib';
import { generate, MATERIALS, STYLES, FORMATS } from '../texgen.js';
import { BIOMES, planOutdoor, planIndoor } from '../worldgen.js';

function decodePNG(bytes) {
  assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  const data = []; let width, height;
  for (let off = 8; off < bytes.length;) {
    const length = bytes.readUInt32BE(off), type = bytes.toString('ascii', off + 4, off + 8), body = bytes.subarray(off + 8, off + 8 + length);
    assert.equal(crc32(bytes.subarray(off + 4, off + 8 + length)), bytes.readUInt32BE(off + 8 + length));
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); }
    if (type === 'IDAT') data.push(body);
    off += length + 12;
  }
  const raw = inflateSync(Buffer.concat(data)), pixels = Buffer.alloc(width * height * 4);
  assert.equal(raw.length, (width * 4 + 1) * height);
  for (let y = 0; y < height; y++) { const off = y * (width * 4 + 1); assert.equal(raw[off], 0); raw.copy(pixels, y * width * 4, off + 1, off + 1 + width * 4); }
  return { width, height, pixels };
}

test('every material generates in every look, with normal maps', () => {
  for (const style of Object.keys(STYLES)) for (const material of Object.keys(MATERIALS)) {
    const t = generate({ style, material, seed: 27 });
    assert.ok(t.width > 0 && t.height > 0, `${style}/${material}`);
    assert.equal(t.data.length, t.width * t.height * 4);
    assert.equal(t.normal.length, t.data.length);
    assert.ok(t.meta.tint.every(Number.isFinite));
  }
});

test('seeded texture output is reproducible in every pixel format', () => {
  for (const format of Object.keys(FORMATS)) {
    const spec = { style: 'oot', material: 'brick', seed: 72, format, overlay: 'moss', overlayAmount: 0.5 };
    assert.deepEqual(generate(spec).data, generate(spec).data);
    assert.notDeepEqual(generate(spec).data, generate({ ...spec, seed: 73 }).data);
  }
});

test('CLI works from another directory and exports matching PNGs, normals and manifest', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'texgen-port-'));
  try {
    const out = join(dir, 'export'), cli = fileURLToPath(new URL('../cli.mjs', import.meta.url));
    execFileSync(process.execPath, [cli, '--style', 'ge', '--material', 'brick,realface', '--seed', '27', '--normal', '--sheet', '--out', out], { cwd: dir });
    const manifest = JSON.parse(await readFile(join(out, 'manifest.json')));
    assert.equal(manifest.length, 2); assert.equal((await readdir(out)).length, 6);
    for (const item of manifest) {
      const expected = generate({ style: 'ge', material: item.material, seed: 27 });
      assert.deepEqual(decodePNG(await readFile(join(out, item.file))).pixels, Buffer.from(expected.data));
      assert.deepEqual(decodePNG(await readFile(join(out, item.file.replace('.png', '_n.png')))).pixels, Buffer.from(expected.normal));
    }
    assert.equal(decodePNG(await readFile(join(out, 'sheet.png'))).width, 528);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('generated outdoor plans preserve routes, reachable destinations and repeatable seeds', () => {
  for (const [name, biome] of Object.entries(BIOMES)) for (const seed of [1, 2, 3, 7, 12, 27, 42, 99, 1000, 99999]) {
    const p = planOutdoor(seed, biome);
    assert.deepEqual(p, planOutdoor(seed, biome), `${name}/${seed}`);
    for (const c of Object.values(p.sites)) {
      assert.ok(p.out.has(c.join(',')) && p.back.has(c.join(',')), `return route: ${name}/${seed}/${c}`);
      assert.ok(!p.wet.has(c.join(',')) && !p.rim.has(c.join(',')));
    }
    assert.equal(p.rows.length, p.N); assert.ok(p.rows.every(r => r.length === p.N));
    assert.ok(p.out.size >= p.land * 0.6);
    assert.ok(p.off.get(p.sites.secret.join(',')) >= 3);
  }
});

test('generated indoor layouts put the store switch before the locked store', () => {
  for (let seed = 1; seed <= 100; seed++) {
    const p = planIndoor(seed); assert.deepEqual(p, planIndoor(seed));
    assert.ok(p.sw !== p.locked && p.sw.switch && !p.sw.flag);
    assert.ok(p.sw.depth < p.locked.depth);
    assert.ok(p.rooms.every(r => r.z1 < r.door - 0.75 && r.door + 0.75 < r.z0));
    for (const sx of [-1, 1]) {
      const rooms = p.rooms.filter(r => r.sx === sx);
      assert.equal(rooms[0].z0, 6); assert.equal(rooms.at(-1).z1, p.back);
      rooms.slice(1).forEach((r, i) => assert.equal(rooms[i].z1, r.z0));
    }
  }
});
