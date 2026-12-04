// @ts-check
// Gloamhollow — palette, plane stack, the baked world and its light. Albedo holds material only; the engine lights it.
import {
  setFrame, bakeScene, layerStack, Z, OCC_CAST, mergeEnv, withUrlEnv, keyLight,
  rampFrom, buildPalette, registerPalette, hexToLinear, mixRamps, valueNoise, hash1,
  shapeRect, shapePoly, shapeEllipse, shapeOp, shapeEdge, shapeFill, shapeFn, shapeMask, shapeProfile, shapeCurve,
  formFlat, formPlane, formRound, formBevel, formRelief, patternOf, patternSum, paintSurface, bakeOcclusion,
  skyGradient, starField, discBody, lampTones,
} from './engine/pixelcore.js';
import { TILE_PX, floorY } from './level.js';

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
  colors: [EYE, ...lampTones(LAMP_HEX)],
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

/**
 * A stone thorn: a tapered profile that leans, a cone form, streaks along its length. The one recurring mass of this
 * world, varied in height, width and lean per instance.
 * @param {any} pb @param {number} cx foot centre @param {number} footY @param {number} h @param {number} w foot width
 * @param {number} lean px the tip is off the foot (+ = right) @param {number} seed @param {any} mat @param {number} [z]
 */
function thorn(pb, cx, footY, h, w, lean, seed, mat, z) {
  const half = (/** @type {number} */ t) => 1 + (w / 2) * t ** 1.4;
  const sh = shapeEdge(shapeProfile(cx, footY - h, h, half, { lean: (t) => lean * (1 - t) ** 1.8 }), { kind: 'wobble', amp: 1, seed });
  paintSurface(pb, sh, formRound({ of: 'cone', box: [sh.x, sh.y, sh.w, sh.h] }), mat, { z });
}

/**
 * A bramble arc: a tapered stroke that springs from the ground, bows over and comes down again, with a few spurs.
 * @param {any} pb @param {number} x0 @param {number} footY @param {number} span @param {number} rise @param {number} th
 * @param {number} seed @param {any} mat @param {number} [z]
 */
function arc(pb, x0, footY, span, rise, th, seed, mat, z) {
  const skew = (hash1(seed, 3) - 0.5) * 0.3, pts = [];
  for (let i = 0; i <= 6; i++) { const t = i / 6; pts.push([x0 + span * (t + skew * Math.sin(t * Math.PI)), footY + 4 - rise * Math.sin(t * Math.PI) ** 0.8]); }
  let sh = shapeCurve(pts, { width: (t) => Math.max(2, th * (1 - 0.75 * t)) });
  for (let k = 0; k < 4; k++) {                                     // spurs along its back, leaning the way it grows
    const t = 0.18 + 0.18 * k + 0.06 * hash1(seed + k, 5), bx = x0 + span * (t + skew * Math.sin(t * Math.PI)), by = footY + 4 - rise * Math.sin(t * Math.PI) ** 0.8;
    const len = th * (2.2 - 1.2 * t), w = Math.max(2, th * 0.5 * (1 - 0.5 * t));
    sh = shapeOp(sh, shapePoly([bx - w, by, bx + w, by, bx + w * 1.5 * Math.sign(span), by - len]), 'or');
  }
  paintSurface(pb, sh, formRelief({ shape: sh, round: Math.max(2, th * 0.5), seed }), mat, { z });
}

/** @param {ReturnType<typeof import('./level.js').makeLevel>} L @param {number} seed @param {[number, number]} view */
export function bake(L, seed, view) {
  /** @type {number[]} */ let stars = [];
  const baked = bakeScene({
    seed, view, grid: L.grid, layers: STACK.layers,
    stages: [
      { name: 'sky', paint(ctx) {
        const K = ctx.layers.sky;
        skyGradient(K, 0, 0, K.w, K.h, SKYT, { seam: 4, warp: 6, curve: 1.3, glow: { x: K.w * 0.68, y: K.h * 0.2, r: K.h * 0.6, ry: K.h * 0.4, steps: 2 }, seed });
        const mx = Math.round(K.w * 0.68), my = Math.round(K.h * 0.2), mr = px(24);
        stars = starField(K, 0, 0, K.w, Math.round(K.h * 0.6), STAR, { density: 9, emis: 50, seed,
          mask: (x, y) => (x - mx) ** 2 + (y - my) ** 2 > (mr * 2.4) ** 2 });
        discBody(K, mx, my, mr, MOON, { light: [-0.5, -0.4], phase: 0.18, spots: 5, seed });
      } },
      { name: 'far', paint(ctx) {                                  // a ridge of spires, in the far layer's own px
        const F = ctx.layers.far, top = new Int16Array(F.w);
        for (let x = 0; x < F.w; x++) {
          const n = valueNoise((x * 0.035) / S.k, 1, seed), spire = Math.max(0, 1 - Math.abs(2 * n - 1) * 2.6) ** 1.5;
          const h = 0.3 + 0.16 * valueNoise((x * 0.008) / S.k, 0, seed) + 0.22 * spire * valueNoise((x * 0.004) / S.k, 7, seed);
          top[x] = Math.round(F.h * (1 - h));
        }
        const ridge = shapeFn(0, 0, F.w, F.h, (x, y) => (y >= top[x] ? 1 : 0));
        paintSurface(F, ridge, formRelief({ shape: ridge, round: px(30), bumps: [[0.014 / S.k, S.len(12)], [0.05 / S.k, S.len(5)]], seed }),
          { ramp: ROCK, body: 10, pattern: patternOf('streaks', { cell: [px(4), px(40)], along: 'v', seed: seed + 5 }), detail: STACK.planes[1].detail, seed });
        for (let i = 0, x = px(40); x < F.w; i++) {                 // far bramble arcs against the sky
          const span = px(120) + Math.round(hash1(i, seed + 40) * px(140)), dir = hash1(i + 1, seed + 40) < 0.5 ? 1 : -1;
          arc(F, dir > 0 ? x : x + span, F.h * 0.7, span * dir, F.h * (0.3 + 0.2 * hash1(i + 2, seed + 40)), px(7), seed + 40 + i,
            { ramp: ROCK, body: 9, detail: STACK.planes[1].detail, seed: seed + i });
          x += span + px(60) + Math.round(hash1(i + 3, seed + 40) * px(160));
        }
      } },
      { name: 'mid', paint(ctx) {                                  // giant leaning thorns; calm gaps between clusters
        const M = ctx.layers.mid, detail = STACK.planes[0].detail;
        for (let i = 0, x = px(30); x < M.w; i++) {
          const big = hash1(i + 3, seed) < 0.4, h = Math.round(M.h * (big ? 0.62 + 0.25 * hash1(i, seed) : 0.25 + 0.2 * hash1(i, seed)));
          const w = Math.round(h * (0.2 + 0.1 * hash1(i + 11, seed))), lean = Math.round((hash1(i + 20, seed) - 0.35) * h * 0.5);
          thorn(M, x, M.h, h, w, lean, seed + i, rock(big ? 6 : 7, 'streaks', [px(4), px(30)], seed + i, { detail, occ: 0 }));
          if (big && hash1(i + 31, seed) < 0.6)                     // a smaller one crossing its foot the other way
            thorn(M, x + Math.round(w * 0.5), M.h, Math.round(h * 0.45), Math.round(w * 0.6), -Math.round(lean * 0.8) - px(10), seed + i + 500,
              rock(7, 'streaks', [px(4), px(30)], seed + i + 500, { detail, occ: 0 }));
          x += w + px(30) + Math.round(hash1(i + 7, seed) * px(110));
        }
        for (let i = 0, x = px(10); x < M.w; i++) {                 // great arcs that bow across the sky
          const span = px(170) + Math.round(hash1(i, seed + 60) * px(190)), dir = hash1(i + 1, seed + 60) < 0.5 ? 1 : -1;
          arc(M, dir > 0 ? x : x + span, M.h, span * dir, M.h * (0.45 + 0.4 * hash1(i + 2, seed + 60)), px(13), seed + 60 + i,
            rock(6, 'streaks', [px(4), px(30)], seed + 60 + i, { detail, occ: 0 }));
          x += Math.round(span * 0.7) + px(80) + Math.round(hash1(i + 3, seed + 60) * px(200));
        }
      } },
      { name: 'surface', paint(ctx) {
        const P = ctx.layers.surface, s = /** @type {NonNullable<typeof ctx.surface>} */ (ctx.surface);
        // back thorns on the play plane (occ 0: lantern light lands on them), kept off the lantern and beacon posts
        for (let i = 0, x = px(60); x < s.w - px(30); i++) {
          const col = Math.floor(x / TILE_PX), fy = floorY(col);
          const clear = L.lanterns.every((q) => Math.abs(q.x - x) > px(34)) && Math.abs(L.beacon.x - x) > px(60);
          if (fy === fy && clear) {
            const h = px(50) + Math.round(hash1(i, seed + 9) * px(110)), w = Math.round(h * (0.16 + 0.1 * hash1(i + 5, seed)));
            thorn(P, x, fy + 2, h, w, Math.round((hash1(i + 8, seed) - 0.4) * h * 0.45), seed + 900 + i,
              rock(9, 'streaks', [px(3), px(26)], seed + 900 + i, { occ: 0 }), ZBACK);
          }
          x += px(70) + Math.round(hash1(i + 2, seed + 9) * px(120));
        }
        for (let i = 0, x = px(120); x < s.w - px(80); i++) {        // low bramble arcs behind the path
          const col = Math.floor(x / TILE_PX), fy = floorY(col), span = px(60) + Math.round(hash1(i, seed + 80) * px(70));
          if (fy === fy && floorY(Math.floor((x + span) / TILE_PX)) === fy && L.lanterns.every((q) => Math.abs(q.x - x - span / 2) > span / 2 + px(20)))
            arc(P, x, fy, span, px(30) + Math.round(hash1(i + 1, seed + 80) * px(50)), px(6), seed + 80 + i, rock(8, 'none', [8, 8], seed + i, { occ: 0 }), ZBACK);
          x += span + px(90) + Math.round(hash1(i + 2, seed + 80) * px(220));
        }
        for (const q of L.lanterns) {                                // a broken waystone wall behind each lantern: its light lands here
          const w = px(84), h = px(50) + Math.round(hash1(q.x, seed) * px(16)), x0 = q.x - px(30);
          const wall = shapeEdge(shapeEdge(shapeRect(x0, q.y - h, w, h + 2), { kind: 'chip', sides: 'top', amp: px(14), cell: px(12), share: 0.7, seed: seed + q.x }), { kind: 'wobble', sides: 'left', amp: 2, seed });
          paintSurface(P, wall, formFlat({ origin: [x0, q.y - h] }), rock(10, 'courses', [px(16), px(8)], seed + q.x, { occ: 0, wear: 0.4 }), { z: ZBACK });
        }
        // the ground from the grid: a relief body in its own shade, an up-facing lichen crust on top
        const body = shapeMask(s.solid, s.w, s.h);
        const crust = shapeFn(0, 0, s.w, s.h, (x, y) => (s.solid[y * s.w + x] && s.up[y * s.w + x] <= 2 + (hash1(x >> 2, seed + 77) < 0.35 ? 1 : 0) ? 1 : 0));
        paintSurface(P, body, formRelief({ surface: s, round: px(8), bumps: [[0.02 / S.k, S.len(9)], [0.06 / S.k, S.len(4)]], seed }),
          { ramp: ROCK, body: 7, pattern: patternSum(patternOf('courses', { cell: [px(46), px(13)], jitter: 0.45, tall: 0.3, seed: seed + 2 }), patternOf('grain', { cell: [px(30), px(7)], seed: seed + 1 })), wear: 0.35, vary: 0.5, occ: 255, seed: seed + 1 }, { z: Z.SURFACE });
        paintSurface(P, crust, formPlane({ pitch: 60 }), { ramp: LICHEN, body: 5, pattern: patternOf('clumps', { cell: px(6), seed }), occ: 255 }, { z: Z.SURFACE, ztest: false });
        // one-way ledges: a bevelled slab on two thin back posts
        for (const g of L.ledges) {
          const slab = shapeEdge(shapeRect(g.x, g.y, g.w, 4), { kind: 'chip', sides: 'bottom', seed: seed + g.x });
          paintSurface(P, slab, formBevel(slab, { width: 1 }), rock(9, 'none', [8, 8], seed, { occ: 0 }), { z: Z.PROP });
          P.brush({ z: ZBACK, occ: 0 });
          for (const q of [g.x + 4, g.x + g.w - 6]) P.rect(q, g.y + 4, 2, g.floor - g.y - 4, ROCK[5]);
        }
        // the ladder: two rails and rungs, behind the climber
        P.brush({ z: ZBACK - 0.02, occ: 0 });
        for (const d of L.ladders) {
          P.rect(d.x + 1, d.y - 2, 1, d.h + 2, ROCK[9]); P.rect(d.x + 6, d.y - 2, 1, d.h + 2, ROCK[9]);
          for (let y = d.y + 2; y < d.y + d.h; y += 5) P.rect(d.x + 1, y, 6, 1, ROCK[8]);
        }
        // lantern crook posts (fixtures: occ 0, or the post casts a black wedge)
        P.brush({ z: Z.PROP, occ: 0 });
        for (const q of L.lanterns) { P.rect(q.x - 1, q.y - 46, 2, 46, ROCK[4]); P.rect(q.x - 1, q.y - 46, 12, 2, ROCK[4]); P.rect(q.x + 1, q.y - 44, 2, 2, ROCK[4]); }
        // the beacon: a stepped plinth and a bowl (form casters: they throw a shadow on what is behind)
        const b = L.beacon, step = (/** @type {number} */ w, /** @type {number} */ y, /** @type {number} */ h) => {
          const r = shapeRect(b.x - w / 2, y, w, h);
          paintSurface(P, r, formBevel(r, { width: 2 }), rock(8, 'courses', [px(14), px(7)], seed + w, { occ: OCC_CAST }), { z: Z.PROP });
        };
        step(44, b.y - 8, 8); step(30, b.y - 24, 16);
        const bowl = shapeOp(shapeEllipse(b.x, b.y - 30, 15, 9), shapeRect(b.x - 16, b.y - 40, 32, 10), 'sub');
        paintSurface(P, bowl, formRound({ of: 'dome', box: [bowl.x, bowl.y, bowl.w, bowl.h] }), rock(9, 'none', [8, 8], seed, { occ: 0, light: { gloss: 0.4 } }), { z: Z.PROP });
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
  ambient: { near: FILL, far: [0.07, 0.1, 0.13], form: 0.6 },
  sun: { color: [0.62, 0.78, 1.0], intensity: 0.5, face: 0.45, wrap: 1, cast: { floor: 0.2, floorFar: 0.5 } },
  gi: { sky: [0.05, 0.08, 0.11], skyBelow: 0.15, emissiveGain: 2 },
  rim: { plane: true, width: 2, color: [0.5, 0.68, 0.9], gain: 1.2 },
  areas: [],
  bloom: { threshold: 0.9, intensity: 1.4, radius: S.len(8), halo: 0.1, quant: 0.05, glow: { gain: 1.2, radius: S.len(7), window: S.len(9) } },
  lights: { wobble: 0.2, dither: 0.02 },
  grade: { dither: 0.04, ditherFar: 0 },
  frame: [0.012, 0.016, 0.026], toe: [0.02, 0.022, 0.03, 5], actorLight: [0.14, 0.16, 0.2],
  litClamp: 0.65, emissiveGain: 0.5,
}, KEY)));
