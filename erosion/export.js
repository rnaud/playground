// Erosion: the heightmap as a 16-bit greyscale PNG, with a small JSON sidecar that says what the greys mean.
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (bytes) => { let c = 0xffffffff; for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

function chunk(type, data) {
  const out = new Uint8Array(12 + data.length), dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

// values: Uint16Array of w*h, row 0 first
export async function png16(values, w, h) {
  const raw = new Uint8Array(h * (1 + w * 2));
  for (let y = 0, p = 0; y < h; y++) {
    raw[p++] = 0;
    for (let x = 0; x < w; x++) { const v = values[y * w + x]; raw[p++] = v >> 8; raw[p++] = v & 255; }
  }
  const z = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
  const ihdr = new Uint8Array(13), dv = new DataView(ihdr.buffer);
  dv.setUint32(0, w); dv.setUint32(4, h); ihdr[8] = 16; ihdr[9] = 0;
  return new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', z), chunk('IEND', new Uint8Array(0))], { type: 'image/png' });
}

// state: what Sim.read() returns. Resolves to { png: Blob, json: Blob, meta }
export async function heightmap(state, extra = {}) {
  const { N, height, min, max } = state, span = Math.max(1e-6, max - min);
  const v = new Uint16Array(N * N);
  for (let i = 0; i < v.length; i++) v[i] = Math.round((height[i] - min) / span * 65535);
  const meta = {
    format: 'erosion-heightmap-1', image: 'erosion-heightmap.png', size: N, bits: 16,
    worldSize: 1024, cellSize: 1024 / N, minHeight: +min.toFixed(4), maxHeight: +max.toFixed(4),
    note: 'height = minHeight + (grey / 65535) * (maxHeight - minHeight), in the same units as worldSize. Row 0 is z = 0; x runs left to right.',
    ...extra,
  };
  return { png: await png16(v, N, N), json: new Blob([JSON.stringify(meta, null, 2)], { type: 'application/json' }), meta };
}

export function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
