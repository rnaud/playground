// @ts-check
// Gloamhollow — palette, plane stack, the baked world and its light. Albedo holds material only; the engine lights it.
import {
  setFrame, bakeScene, layerStack, Z, OCC_CAST, mergeEnv, withUrlEnv, keyLight,
  rampFrom, buildPalette, registerPalette, hexToLinear, mixRamps, hash1,
  shapeRect, shapePoly, shapeOp, shapeEdge, shapeFill, shapeFn, shapeMask, shapeProfile, shapeCurve,
  formPlane, formBevel, formRelief, patternOf, patternSum, paintSurface, bakeOcclusion,
  skyGradient, starField, lampTones, createSprite,
} from './engine/pixelcore.js';
import { TILE_PX, floorY } from './level.js';
import { loadImg, loadAtlas, pixelAt } from './sprites.js';

// ---- the painted art (Nano Banana 3 → tools/build.sh): backdrops, the ground swatch, props, the actors' atlases ---
// the figures carry the normal maps Nano Banana 3 drew for every frame (art/prompts/normals_figure.txt); ?fignormals=0
// draws them flat, as before
const FIGS = ['hero_run8', 'hero_climb', 'hero_acts', 'hero_hurt', 'gloam', 'gloam_rise', 'gloam_melt'];
const FIG_N = typeof location === 'undefined' || new URLSearchParams(location.search).get('fignormals') !== '0';
export const ART = Object.fromEntries(await Promise.all([
  ...['bg_sky', 'bg_far', 'bg_mid', 'bg_mid2', 'bg_mid3', 'ground'].map(async (n) => [n, await loadImg(n)]),
  ...[...FIGS, 'thorns_l', 'thorns_s', 'post', 'plinth', 'wall', 'slab', 'lantern'].map(async (n) => [n, await loadAtlas(n, { normals: FIG_N && FIGS.includes(n) })]),
]));
/** the mist banks: density (grey) per px, one bank per frame (tools/mist.py) */
export const MIST = { img: await loadImg('mist'), frames: /** @type {{ x: number, y: number, w: number, h: number }[]} */ ((await (await fetch(new URL('./assets/mist.json', import.meta.url))).json()).frames) };
/** mist tones, thin → thick: a step or two over the mid formations' slate, so the mist veils them and is no object */
const MIST_TONES = [0x34505c, 0x3f5d68, 0x4b6a74, 0x587880];
/**
 * One mist bank as a sprite for the mid layer (live/painted.js createPainted), drawn as pixel-art cloud: solid bands of
 * tone by density, one checker band at the thin edge (an ordered dither over the whole bank read as a screen door),
 * normals tipped up a little on its billowing top. Drawn at `z` (just in front of the mid paintings).
 * @param {number} i bank @param {number} z
 */
export function mistArt(i, z) {
  const f = MIST.frames[i], d = MIST.img.data, A = createSprite(f.w, f.h, { z, occ: 0 });
  const den = (/** @type {number} */ x, /** @type {number} */ y) => (y < 0 || y >= f.h ? 0 : d[((f.y + y) * MIST.img.w + f.x + x) * 4] / 255);
  for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) {
    const v = den(x, y);
    if (v < 0.24 || (v < 0.36 && (x + y) & 1)) continue;
    A.put(x, y, MIST_TONES[v < 0.36 ? 0 : v < 0.52 ? 1 : v < 0.72 ? 2 : 3]);
    const up = den(x, y - 2) - den(x, y + 2);                     // thinning upward = the top of a billow
    A.setNormal(x, y, 0, Math.max(-0.6, Math.min(0.6, -up * 1.5)));
  }
  return A;
}
const ART_COLORS = /** @type {number[]} */ (await (await fetch(new URL('./assets/palette.json', import.meta.url))).json());
// where the painted art's normals come from (A/B on the URL): gen = the normal maps Nano Banana 3 drew for each painting
// (art/prompts/normals.txt, fitted by tools/align.py) · lum = read from the painting's own brightness · shape = none,
// only the engine's shape normals. Things with no generated map (the thorns and arcs drawn on the play plane) use lum.
const Q = typeof location === 'undefined' ? new URLSearchParams() : new URLSearchParams(location.search);
export const NORMALS = Q.get('bump') === '0' ? 'shape' : Q.get('normals') || 'gen';
const BUMP = NORMALS !== 'shape';
/** the mean slope every drawn map is brought to (?ngain=): the model draws some maps gentle (the ground, 0.33) and some
 * steep (the thorns and mid paintings, 0.57). One gain for all either left the ground flat or drove the steep ones into
 * the tilt cap, where the moon and the spark turned whole arches into cyan glare */
const NSLOPE = +(Q.get('ngain') || 0.5);
const NMAP = Object.fromEntries(NORMALS !== 'gen' ? [] : await Promise.all(
  ['bg_far', 'bg_mid', 'bg_mid2', 'bg_mid3', 'ground', 'post', 'plinth', 'wall', 'thorns_l', 'thorns_s'].map(async (n) => {
    const N = /** @type {any} */ (await loadImg(`${n}_n`)), d = N.data;
    let sum = 0, cnt = 0;
    for (let j = 0; j < d.length; j += 4) if (d[j + 3] > 127) { sum += Math.hypot(d[j] - 128, d[j + 1] - 128) / 127; cnt++; }
    N.gain = NSLOPE / Math.max(0.1, sum / Math.max(1, cnt));
    return [n, N];
  })));
/**
 * Set one px's normal from a normal map (OpenGL: r = right, g = up; the engine's y points down), on top of `keep` ×
 * the normal already there (the silhouette bevel, the ground's relief). @param {any} P @param {number} x @param {number} y
 * @param {import('./sprites.js').Img} N @param {number} nx0 @param {number} ny0 px in the map @param {number} keep
 */
function mapNormal(P, x, y, N, nx0, ny0, keep, flipX = false) {
  if (nx0 < 0 || ny0 < 0 || nx0 >= N.w || ny0 >= N.h || !P.has(x, y)) return;
  const j = (ny0 * N.w + nx0) * 4, d = N.data; if (d[j + 3] < 128) return;
  const i = (y * P.w + x) * 4, U = P.aux;
  const g = /** @type {any} */ (N).gain ?? 1;
  let nx = keep * (U[i + 2] - 128) / 127 + g * (flipX ? 128 - d[j] : d[j] - 128) / 127, ny = keep * (U[i + 3] - 128) / 127 - g * (d[j + 1] - 128) / 127;
  const m = Math.hypot(nx, ny); if (m > 0.92) { nx *= 0.92 / m; ny *= 0.92 / m; }
  U[i + 2] = Math.round(nx * 127 + 128); U[i + 3] = Math.round(ny * 127 + 128);
}
/**
 * Per-pixel normals from the painting itself: its luminance is read as height (blurred 3×3 so the pixel grain does
 * not boil), the slope of that height tilts each px's normal, and it is ADDED to the normal already there (the relief
 * of the ground mass, the bevel computeNormals gives a silhouette). So the moon and the lantern pools catch each stone's
 * edge and course, not only the outline of the mass. Neighbours that are empty count as level (the silhouette keeps
 * the bevel it has). @param {any} P @param {number} x0 @param {number} y0 @param {number} w @param {number} h
 * @param {number} k slope gain @param {number} [keep] share of the normal already there
 */
function bumpNormals(P, x0, y0, w, h, k, keep = 1, only = (/** @type {number} */ _x, /** @type {number} */ _y) => true) {
  if (!BUMP) return;
  const W = P.w, A = P.albedo, U = P.aux;
  x0 = Math.max(0, x0 | 0); y0 = Math.max(0, y0 | 0);
  const x1 = Math.min(P.w, x0 + w), y1 = Math.min(P.h, y0 + h), bw = x1 - x0, bh = y1 - y0;
  if (bw < 3 || bh < 3) return;
  const L = new Float32Array(bw * bh).fill(-1), B = new Float32Array(bw * bh);
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
    const i = ((y0 + y) * W + x0 + x) * 4;
    if (U[i]) L[y * bw + x] = (0.3 * A[i] + 0.59 * A[i + 1] + 0.11 * A[i + 2]) / 255;
  }
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
    const c = L[y * bw + x]; if (c < 0) continue;
    let s = 0, n = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= bw || yy >= bh) continue;
      const v = L[yy * bw + xx]; if (v >= 0) { s += v; n++; }
    }
    B[y * bw + x] = s / n;
  }
  const at = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ c) => (x < 0 || y < 0 || x >= bw || y >= bh || L[y * bw + x] < 0 ? c : B[y * bw + x]);
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
    if (L[y * bw + x] < 0 || !only(x0 + x, y0 + y)) continue;
    const c = B[y * bw + x], i = ((y0 + y) * W + x0 + x) * 4;
    let nx = keep * (U[i + 2] - 128) / 127 - k * (at(x + 1, y, c) - at(x - 1, y, c));
    let ny = keep * (U[i + 3] - 128) / 127 - k * (at(x, y + 1, c) - at(x, y - 1, c));
    const m = Math.hypot(nx, ny); if (m > 0.92) { nx *= 0.92 / m; ny *= 0.92 / m; }
    U[i + 2] = Math.round(nx * 127 + 128); U[i + 3] = Math.round(ny * 127 + 128);
  }
}
/** a mirror-tiled column of an image: the edges always meet @param {number} x @param {number} w */
const mirror = (x, w) => { const m = ((x % (2 * w)) + 2 * w) % (2 * w); return m < w ? m : 2 * w - 1 - m; };
/** paint an image across a whole layer, bottom-aligned and mirror-tiled, then give its silhouette a lit bevel
 * @param {any} L @param {import('./sprites.js').Img} im @param {number} [shift] */
/** @param {import('./sprites.js').Img | null} [N] its normal map */
function paintBackdrop(L, im, shift = 0, N = null) {
  const y0 = L.h - im.h;
  for (let y = 0; y < im.h; y++) for (let x = 0; x < L.w; x++) {
    const c = pixelAt(im, mirror(x + shift, im.w), y);
    if (c >= 0) L.put(x, y0 + y, c);
  }
  L.computeNormals(0, 0, L.w, L.h, 2);
  if (!N) { bumpNormals(L, 0, y0, L.w, im.h, 3); return; }
  for (let y = 0; y < im.h; y++) for (let x = 0; x < L.w; x++) {
    const sx = mirror(x + shift, im.w), fl = (((x + shift) % (2 * im.w)) + 2 * im.w) % (2 * im.w) >= im.w;
    mapNormal(L, x, y0 + y, N, sx, y, 0.3);
    if (fl) { const i = ((y0 + y) * L.w + x) * 4; L.aux[i + 2] = 256 - L.aux[i + 2]; }   // a mirrored tile faces the other way
  }
}
/** recolour what is already painted (depth, normal, occluder stay) from the ground swatch: the crust at the top,
 * then the rock courses repeating down. `depth(x, y)` = px under the open air above. @param {any} P @param {(x: number, y: number) => number} depth
 * @param {number} x0 @param {number} y0 @param {number} w @param {number} h @param {number} [rockOnly] skip the crust rows */
function tintGround(P, depth, x0, y0, w, h, rockOnly = 0, normals = false) {
  const T = ART.ground, crust = 14, N = normals ? NMAP.ground : null;
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
    if (!P.has(x, y)) continue;
    let d = depth(x, y);
    if (d < 0) continue;
    d += rockOnly;
    if (d >= T.h) d = crust + ((d - crust) % (T.h - crust));
    const tx = ((x % T.w) + T.w) % T.w, c = pixelAt(T, tx, d);
    if (c >= 0) P.tint(x, y, c);
    if (N) mapNormal(P, x, y, N, tx, d, 0.3);                      // the drawn normals, on a third of the relief
  }
}
/** 0xRRGGBB a → b by t */
const mixHex = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ t) => {
  const ch = (/** @type {number} */ s) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t) << s;
  return ch(16) | ch(8) | ch(0);
};
/**
 * The pit edges: the ground comes off the collision grid as a ruler-straight wall with one rim line down it. Below
 * the crust each face takes a ragged rock profile (slate courses that jut out up to 6 px or step in up to 4: the collision is unchanged, and the top
 * the kid stands on is never cut), the moss crust spills a lip over the edge and drips down the face, and a 3 px band
 * along the new edge sits in shade with its normals turned out of the face, so the moon picks out the knuckles.
 * The blocks that jut out are painted with occ 0 (they are no wall to the light), and none juts where `keep(x)` (a ladder
 * shaft: the climber's spark would sit inside the rock).
 * @param {any} P @param {{ w: number, h: number, solid: Uint8Array | number[], up: Uint8Array | number[] }} s @param {number} seed
 */
function ragEdges(P, s, seed, keep = (/** @type {number} */ _x) => false) {
  const W = s.w, H = s.h, sol = (/** @type {number} */ x, /** @type {number} */ y) => x >= 0 && x < W && y >= 0 && y < H && !!s.solid[y * W + x];
  const n1 = (/** @type {number} */ t, /** @type {number} */ k) => { const i = Math.floor(t), f = t - i, u = f * f * (3 - 2 * f); return hash1(i, k) * (1 - u) + hash1(i + 1, k) * u; };
  const DARK = ROCK[1];
  P.brush({ z: Z.SURFACE, occ: 255, emis: 0 });
  for (let x = 0; x < W; x++) for (const dir of [-1, 1]) {
    let top = -1;
    for (let y = 0; y < H; y++) if (sol(x, y) && !sol(x + dir, y)) { top = y; break; }
    if (top < 0 || s.up[top * W + x] > 1) continue;                     // a face that starts at the walking surface
    const k = seed + x * 7 + (dir > 0 ? 3 : 0), drip = 3 + Math.round(hash1(x, k) * 6), lip = 1 + (hash1(x + 1, k) < 0.6 ? 1 : 0);
    let cStart = 0, cEnd = 6, cOut = 0;
    const nearLadder = keep(x + dir * 3);
    for (let y = top; y < H && sol(x, y) && !sol(x + dir, y); y++) {
      const d = y - top;
      if (d < 3) {                                                     // the moss lip over the edge
        const c = P.colorAt(x, y);
        for (let o = 1; o <= (d === 0 ? lip : d === 1 ? lip - 1 : 0); o++) { P.put(x + dir * o, y, c); P.setNormal(x + dir * o, y, dir * 0.5, -0.5); }
        continue;
      }
      // the rock profile: slate courses 5–11 px tall, each jutting out or stepping in as one block, with a chipped corner
      while (d >= cEnd) { cStart = cEnd; cEnd += 5 + Math.floor(hash1(cEnd, k + 5) * 7); cOut = Math.round((hash1(cEnd, k + 6) - 0.4) * 9); }
      const chip = (d === cStart || d === cEnd - 1) && cOut > 0 ? 1 : 0;
      const r = d < 6 ? 0 : Math.max(-4, Math.min(nearLadder ? 0 : 6, cOut - chip));
      if (r > 0) { P.brush({ occ: 0 }); for (let o = 1; o <= r; o++) P.put(x + dir * o, y, P.colorAt(x - dir * o, y)); P.brush({ occ: 255 }); }
      else for (let o = 0; o < -r; o++) P.erase(x - dir * o, y);
      const e = x + dir * r;                                           // the new edge px
      const ledge = d === cStart && cOut > 0, under = d === cEnd - 1 && cOut > 0;   // a block's lit top, its shaded underside
      for (let o = 0; o < 5; o++) {
        const q = e - dir * o;
        if (!P.has(q, y)) continue;
        let c = P.colorAt(q, y);
        if (d < 3 + drip && o < 2) c = P.colorAt(q, top + 1);          // the moss dripping down the face
        P.tint(q, y, mixHex(c, DARK, ledge ? 0 : under ? 0.6 : [0.1, 0.25, 0.4, 0.3, 0.15][o]));
        P.setNormal(q, y, ledge ? dir * 0.3 : dir * [0.85, 0.7, 0.5, 0.3, 0.15][o], ledge ? -0.8 : under ? 0.7 : (n1(d / 3, k + 2) - 0.5) * 0.5);
      }
    }
  }
}
/** a sliced prop, its foot at (cx, footY); `bump` false when a later pass over the layer gives it its normals
 * @param {any} P @param {any} A @param {number} cx @param {number} footY @param {boolean} [bump] */
function paintProp(P, A, cx, footY, N = null, o = {}) {
  // o.i = frame, o.scale ≤ 1 = drawn smaller (nearest px of the cell it covers), o.flip = mirrored (its normals too)
  const f = A.frames[o.i ?? 0], k = Math.min(1, o.scale ?? 1), w = Math.max(1, Math.round(f.w * k)), h = Math.max(1, Math.round(f.h * k));
  const x0 = Math.round(cx - w / 2), y0 = footY - h, fl = !!o.flip;
  const sx = (/** @type {number} */ x) => f.x + Math.min(f.w - 1, Math.floor(((fl ? w - 1 - x : x) + 0.5) / k)), sy = (/** @type {number} */ y) => f.y + Math.min(f.h - 1, Math.floor((y + 0.5) / k));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = pixelAt(A.img, sx(x), sy(y)); if (c >= 0) P.put(x0 + x, y0 + y, c); }
  P.computeNormals(x0 - 1, y0 - 1, w + 2, h + 2, 2);
  if (!N) { bumpNormals(P, x0, y0, w, h, 4.5, 0.6); return; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) mapNormal(P, x0 + x, y0 + y, N, sx(x), sy(y), 0.3, fl);
}
/**
 * Several paintings of one layer side by side across it, each cut at its emptiest column near either end (a gap
 * between clusters), so the joins fall where there is only sky and the rubble along the bottom.
 * @param {any} L @param {import('./sprites.js').Img[]} ims @param {(import('./sprites.js').Img | null)[]} Ns
 */
function paintStrip(L, ims, Ns) {
  const cuts = ims.map((im) => {
    const occ = new Float32Array(im.w), top = Math.round(im.h * 0.72);
    for (let x = 0; x < im.w; x++) for (let y = 0; y < top; y++) if (pixelAt(im, x, y) >= 0) occ[x]++;
    const best = (/** @type {number} */ a, /** @type {number} */ b) => { let m = a; for (let x = a; x < b; x++) if (occ[x] < occ[m]) m = x; return m; };
    return [best(0, Math.round(im.w * 0.2)), best(Math.round(im.w * 0.8), im.w)];
  });
  for (let k = 0, X = 0; X < L.w; k++) {
    const n = k % ims.length, im = ims[n], N = Ns[n], [c0, c1] = cuts[n], y0 = L.h - im.h;
    for (let x = c0; x < c1 && X + x - c0 < L.w; x++) for (let y = 0; y < im.h; y++) {
      const c = pixelAt(im, x, y); if (c >= 0) L.put(X + x - c0, y0 + y, c);
    }
    X += c1 - c0;
  }
  L.computeNormals(0, 0, L.w, L.h, 2);
  for (let k = 0, X = 0; X < L.w; k++) {
    const n = k % ims.length, im = ims[n], N = Ns[n], [c0, c1] = cuts[n], y0 = L.h - im.h;
    if (!N) bumpNormals(L, X, y0, c1 - c0, im.h, 3);
    else for (let x = c0; x < c1 && X + x - c0 < L.w; x++) for (let y = 0; y < im.h; y++) mapNormal(L, X + x - c0, y0 + y, N, x, y, 0.3);
    X += c1 - c0;
  }
}

export const FRAME = { width: 400, height: 300 };
export const S = setFrame(FRAME.width, FRAME.height), px = S.px;

// ---- palette: ramps dark → light --------------------------------------------------------------------------------
export const ROCK = rampFrom([0x070a12, 0x1a2634, 0x3a5060, 0x7c96a0, 0xcfe0e0], 20);   // teal slate: everything solid
export const LICHEN = rampFrom([0x0e1a18, 0x2c5046, 0x5c9276, 0xa8d4a8], 8);            // the living crust on rock tops
export const WARM = rampFrom([0x8a4a20, 0xe89a50, 0xffd9a0, 0xfff6e8], 5);              // lantern light
export const SKYT = rampFrom([0x05071a, 0x0c1434, 0x182a54, 0x285068, 0x468480], 9);    // night: indigo → a teal horizon
export const MOON = rampFrom([0x5c6478, 0x9aa0a8, 0xd2d2c8, 0xf4f0e0], 6);
export const STAR = [0x5a6480, 0x9aa4c0, 0xe8ecff];
export const SHADE = rampFrom([0x08040e, 0x1a0e2e, 0x382052, 0x664088], 6);             // gloamling hide: violet ink
export const BOLT = rampFrom([0x1a6a8a, 0x5ad0e8, 0xd8fbff], 4);                        // the spark
export const EYE = 0xff4fa0;
/** a rift's seam: a jagged crack of violet light along the ground, [dx, dy, len] runs, and its two tones */
export const RIFT = { glow: 0x7a3cc8, hot: 0xc78aff,
  seam: [-7, 0, 2, -5, 1, 3, -2, 0, 2, 0, 1, 4, 4, 0, 2, 6, 1, 2, -3, 2, 1, 2, 2, 1, 1, 0, 1] };
export const SKIN = rampFrom([0x4a2a20, 0x9a6648, 0xdcaa80, 0xf8e0c0], 6);
export const COAT = rampFrom([0x2a0a16, 0x761832, 0xc02c4a, 0xf06a78], 6);              // crimson: off the rock AND off lamplit skin
export const LEGS = rampFrom([0x161c2a, 0x38465e, 0x66789a, 0x9cb0cc], 5);
export const HAIR = rampFrom([0x5a6a84, 0xa8b8d0, 0xe4eef8], 4);                       // moon-white hair: cool against warm skin
export const SCARF = rampFrom([0x6a644a, 0xb8b08a, 0xf0e8c8], 4);
export const LAMP_HEX = 0xffb060, LAMP_COLOR = hexToLinear(LAMP_HEX), BOLT_COLOR = hexToLinear(0x60d8ff);
// what lamplight makes of the rock and the lichen: without these steps the snap turns each pool into rings
const FILL = [0.045, 0.06, 0.09];
const LIT = mixRamps([ROCK.slice(5, 16), LICHEN.slice(2, 8)], [0.7, 1.5].map((k) => LAMP_COLOR.map((c) => c * k)), { fill: FILL, steps: 8 });
registerPalette('gloam', buildPalette({
  ramps: [ROCK, LICHEN, WARM, SKYT, MOON, STAR, SHADE, BOLT, SKIN, COAT, LEGS, HAIR, SCARF, ...LIT],
  colors: [EYE, RIFT.glow, RIFT.hot, ...lampTones(LAMP_HEX), ...ART_COLORS],
}));

// ---- planes -----------------------------------------------------------------------------------------------------
export const STACK = layerStack({
  planes: [{ name: 'mid', z: 0.78 }, { name: 'far', z: 0.92 }],
  near: 1, sky: true,
  haze: { color: [0.05, 0.11, 0.13], near: [0.02, 0.035, 0.05], to: 0.7 },
});
const ZBACK = Z.WALL;                                             // things behind the action on the play plane (occ 0)

/** a rock material on a ramp step @param {number} body @param {string} kind @param {number[]} cell @param {number} seed @param {Record<string, any>} [more] */
const rock = (body, kind, cell, seed, more) => ({ ramp: ROCK, body, pattern: patternOf(kind, { cell, seed }), wear: 0.25, seed, ...more });

/** @param {ReturnType<typeof import('./level.js').makeLevel>} L @param {number} seed @param {[number, number]} view */
export function bake(L, seed, view) {
  /** @type {number[]} */ let stars = [];
  const baked = bakeScene({
    seed, view, grid: L.grid, layers: STACK.layers,
    stages: [
      { name: 'sky', paint(ctx) {
        const K = ctx.layers.sky;
        skyGradient(K, 0, 0, K.w, K.h, SKYT, { seam: 4, warp: 6, curve: 1.3, glow: { x: K.w * 0.68, y: K.h * 0.2, r: K.h * 0.6, ry: K.h * 0.4, steps: 2 }, seed });
        const mx = Math.round(K.w * 0.68), my = Math.round(K.h * 0.2), mr = px(24);   // the painted moon's place: no stars on it
        stars = starField(K, 0, 0, K.w, Math.round(K.h * 0.6), STAR, { density: 9, emis: 50, seed,
          mask: (x, y) => (x - mx) ** 2 + (y - my) ** 2 > (mr * 2.4) ** 2 });
        const SK = ART.bg_sky;                                      // the painted night: its moon, clouds and stars
        for (let y = 0; y < K.h; y++) for (let x = 0; x < K.w; x++) { const c = pixelAt(SK, Math.min(SK.w - 1, x + 150), Math.min(SK.h - 1, y)); if (c >= 0) K.tint(x, y, c); }
      } },
      { name: 'far', paint(ctx) { paintBackdrop(ctx.layers.far, ART.bg_far, 160, NMAP.bg_far); } },   // the painted ridge of spires and arches
      { name: 'mid', paint(ctx) {                                  // the painted giant thorns and bramble arches
        const M = ctx.layers.mid;
        M.brush({ occ: 0 }); paintStrip(M, [ART.bg_mid, ART.bg_mid2, ART.bg_mid3], [NMAP.bg_mid, NMAP.bg_mid2, NMAP.bg_mid3].map((n) => n ?? null));
      } },
      { name: 'surface', paint(ctx) {
        const P = ctx.layers.surface, s = /** @type {NonNullable<typeof ctx.surface>} */ (ctx.surface);
        // back thorns on the play plane (painted: thorns.jpg; occ 0: lantern light lands on them), kept off the lantern
        // and beacon posts. Each picks one of five thorns, a height, a facing, and the smaller cut when it fits it
        P.brush({ z: ZBACK, occ: 0 });
        const prop = (/** @type {number} */ i, /** @type {number} */ want, /** @type {'h'|'w'} */ by) => {   // the cut that is not scaled up
          const sm = ART.thorns_s.frames[i], big = by === 'h' ? sm.h : sm.w;
          return want <= big ? [ART.thorns_s, NMAP.thorns_s, want / big] : [ART.thorns_l, NMAP.thorns_l, want / (by === 'h' ? ART.thorns_l.frames[i].h : ART.thorns_l.frames[i].w)];
        };
        for (let i = 0, x = px(60); x < s.w - px(30); i++) {
          const col = Math.floor(x / TILE_PX), fy = floorY(col);
          const clear = L.lanterns.every((q) => Math.abs(q.x - x) > px(34)) && Math.abs(L.beacon.x - x) > px(60);
          if (fy === fy && clear) {
            const fi = Math.floor(hash1(i + 3, seed + 9) * 5), h = px(50) + Math.round(hash1(i, seed + 9) * px(110));
            const [A, N, k] = prop(fi, h, 'h');
            paintProp(P, A, x, fy + 3, N, { i: fi, scale: k, flip: hash1(i + 8, seed) < 0.5 });
          }
          x += px(70) + Math.round(hash1(i + 2, seed + 9) * px(120));
        }
        for (let i = 0, x = px(120); x < s.w - px(80); i++) {        // low bramble arcs behind the path
          const col = Math.floor(x / TILE_PX), fy = floorY(col), span = px(60) + Math.round(hash1(i, seed + 80) * px(70));
          if (fy === fy && floorY(Math.floor((x + span) / TILE_PX)) === fy && L.lanterns.every((q) => Math.abs(q.x - x - span / 2) > span / 2 + px(20))) {
            const fi = 5 + (i % 2), [A, N, k] = prop(fi, span, 'w');
            paintProp(P, A, x + span / 2, fy + 3, N, { i: fi, scale: k, flip: hash1(i + 4, seed + 80) < 0.5 });
          }
          x += span + px(90) + Math.round(hash1(i + 2, seed + 80) * px(220));
        }
        for (const q of L.lanterns) {                                // a broken waystone wall behind each lantern: its light lands here
          paintProp(P, ART.wall, q.x - 2, q.y + 3, NMAP.wall);
        }
        // the ground from the grid: a relief body in its own shade, an up-facing lichen crust on top
        const body = shapeMask(s.solid, s.w, s.h);
        const crust = shapeFn(0, 0, s.w, s.h, (x, y) => (s.solid[y * s.w + x] && s.up[y * s.w + x] <= 2 + (hash1(x >> 2, seed + 77) < 0.35 ? 1 : 0) ? 1 : 0));
        paintSurface(P, body, formRelief({ surface: s, round: px(8), bumps: [[0.02 / S.k, S.len(9)], [0.06 / S.k, S.len(4)]], seed }),
          { ramp: ROCK, body: 7, pattern: patternSum(patternOf('courses', { cell: [px(46), px(13)], jitter: 0.45, tall: 0.3, seed: seed + 2 }), patternOf('grain', { cell: [px(30), px(7)], seed: seed + 1 })), wear: 0.35, vary: 0.5, occ: 255, seed: seed + 1 }, { z: Z.SURFACE });
        paintSurface(P, crust, formPlane({ pitch: 60 }), { ramp: LICHEN, body: 5, pattern: patternOf('clumps', { cell: px(6), seed }), occ: 255 }, { z: Z.SURFACE, ztest: false });
        tintGround(P, (x, y) => (s.solid[y * s.w + x] ? s.up[y * s.w + x] : -1), 0, 0, s.w, s.h, 0, !!NMAP.ground);   // the painted moss crust and slate courses
        if (!NMAP.ground) bumpNormals(P, 0, 0, s.w, s.h, 5, 0.35, (x, y) => !!s.solid[y * s.w + x]);   // each block, course and tuft takes the light
        ragEdges(P, s, seed, (x) => L.ladders.some((d) => x >= d.x - 4 && x < d.x + 12));
        // one-way ledges: a bevelled slab on two thin back posts
        for (const g of L.ledges) {
          const slab = shapeEdge(shapeRect(g.x, g.y, g.w, 4), { kind: 'chip', sides: 'bottom', seed: seed + g.x });
          paintSurface(P, slab, formBevel(slab, { width: 1 }), rock(9, 'none', [8, 8], seed, { occ: 0 }), { z: Z.PROP });
          tintGround(P, (x, y) => (y - g.y >= 0 && y - g.y < 6 && x >= g.x && x < g.x + g.w ? y - g.y : -1), g.x, g.y, g.w, 6, 6, !!NMAP.ground);
          P.brush({ z: ZBACK, occ: 0 });
          for (const q of [g.x + 4, g.x + g.w - 6]) P.rect(q, g.y + 4, 2, g.floor - g.y - 4, ROCK[5]);
        }
        // the ladder: two rails and rungs, behind the climber
        P.brush({ z: ZBACK - 0.02, occ: 0 });
        for (const d of L.ladders) {
          P.rect(d.x + 1, d.y - 2, 1, d.h + 2, ROCK[5]); P.rect(d.x + 6, d.y - 2, 1, d.h + 2, ROCK[5]);
          for (let y = d.y + 2; y < d.y + d.h; y += 5) P.rect(d.x + 1, y, 6, 1, ROCK[6]);
        }
        // lantern crook posts (fixtures: occ 0, or the post casts a black wedge)
        P.brush({ z: Z.PROP, occ: 0 });
        for (const q of L.lanterns) paintProp(P, ART.post, q.x + 5, q.y, NMAP.post);   // the painted iron crook: its curl ends over the lantern
        // the beacon: the painted stepped plinth and its fire bowl
        P.brush({ z: Z.PROP, occ: 0 }); paintProp(P, ART.plinth, L.beacon.x, L.beacon.y + 1, NMAP.plinth);
        P.brush({ z: Z.SURFACE, occ: 255, emis: 0 });
        bakeOcclusion(P); bakeOcclusion(ctx.layers.mid);
      } },
      { name: 'fore', paint(ctx) {                                 // framing ink: thorn tips along the bottom edge only
        const N = ctx.layers.fore;
        for (let i = 0, x = px(40); x < N.w; i++) {
          const h = px(20) + Math.round(hash1(i, seed + 3) * px(34)), w = px(14) + Math.round(hash1(i + 4, seed) * px(18));
          const lean = Math.round((hash1(i + 9, seed) - 0.5) * h);
          shapeFill(N, shapeProfile(x, N.h - h, h, (t) => 1 + (w / 2) * t ** 1.3, { lean: (t) => lean * (1 - t) ** 1.6 }), ROCK[1]);
          x += hash1(i + 6, seed) < 0.55 ? px(16) + Math.round(hash1(i + 1, seed) * px(20)) : px(190) + Math.round(hash1(i + 2, seed) * px(180));
        }
        for (let i = 0, x = px(160); x < N.w; i++) {                 // and a bramble bough across the top, now and then
          const span = px(150) + Math.round(hash1(i, seed + 5) * px(120)), drop = px(16) + Math.round(hash1(i + 1, seed + 5) * px(22));
          const pts = []; for (let k = 0; k <= 5; k++) pts.push([x + span * k / 5, -6 + drop * Math.sin(k / 5 * Math.PI)]);
          let sh = shapeCurve(pts, { width: (t) => px(9) - px(4) * Math.abs(t - 0.5) });
          for (let k = 1; k < 5; k++) { const bx = x + span * (k + hash1(i + k, seed) * 0.5) / 5.5, by = drop * Math.sin((bx - x) / span * Math.PI) - 2;
            sh = shapeOp(sh, shapePoly([bx - 3, by, bx + 3, by, bx + (k % 2 ? 5 : -4), by + px(9) + hash1(k, seed + i) * px(10)]), 'or'); }
          shapeFill(N, sh, ROCK[1]);
          x += span + px(260) + Math.round(hash1(i + 2, seed + 5) * px(300));
        }
      } },
    ],
  });
  return { baked, stars };
}

// ---- light: a moon key from the upper left, a low cold fill, teal haze per plane, bloom for emitters only ------------
const KEY = keyLight({ azimuth: 120, elevation: 55 });
export const ENV = withUrlEnv(STACK.apply(mergeEnv({
  palette: 'gloam',
  sky: { top: [0.004, 0.006, 0.02], bottom: [0.03, 0.08, 0.09] },
  // the painted albedo already holds the night (dark slate, moonlit rims): light it near neutral, cool, and let the
  // lanterns be what warms it
  ambient: { near: [0.3, 0.35, 0.46], far: [0.5, 0.57, 0.68], form: 0.5 },
  sun: { color: [0.62, 0.78, 1.0], intensity: 0.8, face: 0.45, wrap: 1, cast: { floor: 0.2, floorFar: 0.5 } },
  gi: { sky: [0.05, 0.08, 0.11], skyBelow: 0.15, emissiveGain: 2 },
  rim: { plane: true, width: 1, color: [0.5, 0.68, 0.9], gain: 0.4 },
  areas: [],
  bloom: { threshold: 0.9, intensity: 1.4, radius: S.len(8), halo: 0.1, quant: 0.05, glow: { gain: 1.2, radius: S.len(7), window: S.len(9) } },
  lights: { wobble: 0.2, dither: 0.02, normal: 0.75, pool: { normal: 0.75 } },   // light lands on the side that faces it
  grade: { dither: 0.04, ditherFar: 0 },
  frame: [0.012, 0.016, 0.026], toe: [0.02, 0.022, 0.03, 5], actorLight: [0.45, 0.47, 0.55],
  litClamp: 1.1, emissiveGain: 0.5,
}, KEY)));
