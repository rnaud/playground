// @ts-check
// Gloamhollow — the painted art: Nano Banana 3 sheets sliced into pixel atlases (tools/build.sh), decoded once here.
// Sprites go through the lit batch as runs of one colour, so the moon and the lanterns still light them.

/** @typedef {{ w: number, h: number, data: Uint8ClampedArray }} Img */
/** @typedef {{ w: number, h: number, ax: number, ay: number, fl: number, fr: number, tx: number, ty: number, x: number, y: number }} Frame */
/** @typedef {{ img: Img, frames: Frame[], runs: Int32Array[][] }} Atlas */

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

/**
 * runs of one colour per row of a frame: [dx, dy, len, color] relative to the anchor (ax, ay), for both facings
 * @param {Img} im @param {Frame} f @param {boolean} flip
 */
function frameRuns(im, f, flip) {
  const out = [];
  for (let y = 0; y < f.h; y++) {
    let x = 0;
    while (x < f.w) {
      const c = pixelAt(im, f.x + (flip ? f.w - 1 - x : x), f.y + y);
      if (c < 0) { x++; continue; }
      let n = 1;
      while (x + n < f.w && pixelAt(im, f.x + (flip ? f.w - 1 - x - n : x + n), f.y + y) === c) n++;
      const ax = flip ? f.w - 1 - f.ax : f.ax;
      out.push(x - ax, y - f.ay, n, c);
      x += n;
    }
  }
  return Int32Array.from(out);
}

/** @param {string} name @returns {Promise<Atlas>} */
export async function loadAtlas(name) {
  const [img, meta] = await Promise.all([loadImg(name), fetch(new URL(`${name}.json`, base)).then((r) => r.json())]);
  const frames = /** @type {Frame[]} */ (meta.frames);
  return { img, frames, runs: frames.map((f) => [frameRuns(img, f, false), frameRuns(img, f, true)]) };
}

/**
 * Draw one frame, anchored at (x, y) = head-centre column, foot row. `clip` = no px drawn below this world y
 * (a body still coming up out of the ground). `drop` = px the whole sprite sits lower.
 * @param {any} b batch @param {Atlas} A @param {number} i @param {number} x @param {number} y @param {boolean} flip
 * @param {{ clip?: number, drop?: number }} [o]
 */
export function drawSprite(b, A, i, x, y, flip, o = {}) {
  const r = A.runs[i][flip ? 1 : 0], clip = o.clip ?? Infinity, dy0 = o.drop ?? 0;
  x = Math.round(x); y = Math.round(y);
  for (let k = 0; k < r.length; k += 4) {
    const py = y + r[k + 1] + dy0;
    if (py >= clip) continue;
    b.rect(x + r[k], py, r[k + 2], 1, r[k + 3]);
  }
}
