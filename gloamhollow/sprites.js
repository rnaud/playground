// @ts-check
// Gloamhollow — the painted art: Nano Banana 3 sheets sliced into pixel atlases (tools/build.sh), decoded once here.
// Sprites go through the lit batch as runs of one colour, so the moon and the lanterns still light them; an atlas with
// a drawn normal map (the figures) goes as runs of one colour and one normal (Batch.rectN), so they light across their form.

/** @typedef {{ w: number, h: number, data: Uint8ClampedArray }} Img */
/** @typedef {{ w: number, h: number, ax: number, ay: number, fl: number, fr: number, tx: number, ty: number, x: number, y: number }} Frame */
/** @typedef {{ img: Img, frames: Frame[], stride: number, runs: Int32Array[][] }} Atlas */

const base = new URL('./assets/', import.meta.url);

/** @param {string} name @returns {Promise<Img>} */
export async function loadImg(name) {
  const blob = await (await fetch(new URL(`${name}.png`, base))).blob();
  const bm = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const c = new OffscreenCanvas(bm.width, bm.height), g = /** @type {OffscreenCanvasRenderingContext2D} */ (c.getContext('2d'));
  g.drawImage(bm, 0, 0);
  return { w: bm.width, h: bm.height, data: g.getImageData(0, 0, bm.width, bm.height).data };
}

/** colour of an opaque px, or -1 @param {Img} im @param {number} x @param {number} y */
export function pixelAt(im, x, y) {
  if (x < 0 || y < 0 || x >= im.w || y >= im.h) return -1;
  const i = (y * im.w + x) * 4, d = im.data;
  return d[i + 3] < 128 ? -1 : (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
}

/** the mean slope a figure's drawn normals are brought to (as the world's maps: art.js NSLOPE), and the step they are
 * rounded to so a run of one colour stays one run across a gently curving surface */
const FIG_SLOPE = 0.5, NQ = 0.125;
/**
 * runs of one colour (and one normal, when the atlas has a map) per row of a frame, relative to the anchor (ax, ay),
 * for both facings: [dx, dy, len, color] or [dx, dy, len, color, nx·1000, ny·1000] (y down; mirrored = nx negated)
 * @param {Img} im @param {Img | null} N @param {number} gain @param {Frame} f @param {boolean} flip
 */
function frameRuns(im, N, gain, f, flip) {
  const out = [], q = (/** @type {number} */ v) => Math.round(v / NQ) * NQ;
  const nrm = (/** @type {number} */ x, /** @type {number} */ y) => {
    if (!N) return 0;
    const j = (y * N.w + x) * 4, d = N.data;
    let nx = gain * (d[j] - 128) / 127, ny = -gain * (d[j + 1] - 128) / 127;
    const m = Math.hypot(nx, ny); if (m > 0.92) { nx *= 0.92 / m; ny *= 0.92 / m; }
    return (Math.round(q(flip ? -nx : nx) * 1000) & 0xffff) << 16 | (Math.round(q(ny) * 1000) & 0xffff);
  };
  const ax = flip ? f.w - 1 - f.ax : f.ax;
  for (let y = 0; y < f.h; y++) {
    let x = 0;
    while (x < f.w) {
      const sx = (/** @type {number} */ i) => f.x + (flip ? f.w - 1 - i : i);
      const c = pixelAt(im, sx(x), f.y + y);
      if (c < 0) { x++; continue; }
      const n = nrm(sx(x), f.y + y);
      let len = 1;
      while (x + len < f.w && pixelAt(im, sx(x + len), f.y + y) === c && nrm(sx(x + len), f.y + y) === n) len++;
      if (N) out.push(x - ax, y - f.ay, len, c, (n >> 16) << 16 >> 16, (n << 16) >> 16);
      else out.push(x - ax, y - f.ay, len, c);
      x += len;
    }
  }
  return Int32Array.from(out);
}

/** mean |xy| of a drawn normal map over its opaque px (OpenGL: r right, g up) @param {Img} N */
function slopeOf(N) {
  let s = 0, n = 0;
  for (let j = 0, d = N.data; j < d.length; j += 4) if (d[j + 3] > 127) { s += Math.hypot(d[j] - 128, d[j + 1] - 128) / 127; n++; }
  return s / Math.max(1, n);
}

/** @param {string} name @param {{ normals?: boolean }} [o] normals: also load <name>_n.png (tools/slice.py --normals) */
export async function loadAtlas(name, o = {}) {
  const [img, meta, N] = await Promise.all([loadImg(name), fetch(new URL(`${name}.json`, base)).then((r) => r.json()),
    o.normals ? loadImg(`${name}_n`) : null]);
  const frames = /** @type {Frame[]} */ (meta.frames), gain = N ? FIG_SLOPE / Math.max(0.1, slopeOf(N)) : 0;
  return { img, frames, stride: N ? 6 : 4, runs: frames.map((f) => [frameRuns(img, N, gain, f, false), frameRuns(img, N, gain, f, true)]) };
}

/**
 * Draw one frame, anchored at (x, y) = head-centre column, foot row. `clip` = no px drawn below this world y
 * (a body still coming up out of the ground). `drop` = px the whole sprite sits lower.
 * @param {any} b batch @param {Atlas} A @param {number} i @param {number} x @param {number} y @param {boolean} flip
 * @param {{ clip?: number, drop?: number, sway?: (row: number) => number }} [o]
 */
export function drawSprite(b, A, i, x, y, flip, o = {}) {
  const r = A.runs[i][flip ? 1 : 0], clip = o.clip ?? Infinity, dy0 = o.drop ?? 0;
  x = Math.round(x); y = Math.round(y);
  if (A.stride === 6) {                                              // with its drawn normals
    // sway: what hangs off the back of the figure (runs wholly outside its body edge f.fl, below the shoulders: the
    // scarf end) moves away from the body by sway(row) px, the row counted down from the shoulders
    const f = A.frames[i], sw = o.sway, top = f.ty - 6 - f.ay, edge = flip ? f.ax - f.fl + 1 : f.fl - f.ax, dir = flip ? 1 : -1;
    for (let k = 0; k < r.length; k += 6) {
      const py = y + r[k + 1] + dy0;
      if (py >= clip) continue;
      const hang = sw && r[k + 1] >= top && (flip ? r[k] >= edge : r[k] + r[k + 2] <= edge) ? dir * sw(r[k + 1] - top) : 0;
      b.rectN(x + r[k] + hang, py, r[k + 2], 1, r[k + 3], r[k + 4] / 1000, r[k + 5] / 1000);
    }
    return;
  }
  for (let k = 0; k < r.length; k += 4) {
    const py = y + r[k + 1] + dy0;
    if (py >= clip) continue;
    b.rect(x + r[k], py, r[k + 2], 1, r[k + 3]);
  }
}
