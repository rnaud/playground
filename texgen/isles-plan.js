// Gullwind Isles: a much bigger island grown round the hand-made Gullwind Coast, laid out from a number.
// Plain arithmetic, no three.js: node tests and the village run it as it is, and the world (waker-isles.js) draws exactly what it says.
//
// The order of work follows worldgen.js: the land first (one outline, the old village's shore at the head of a bay, shelves and
// terraces, an islet), then the ways between levels (graded ramps, a footbridge, jetties), then the roads (A* over a 1 m grid in which
// a level can only be left by a ramp), then the buildings along those roads, then the places people work and gather, and only then
// the dressing, which may never stand on a road. Three named random streams (layout, buildings, dressing) keep the stages apart.
// Last, a validator walks the finished plan: every home, workplace and gathering place must be reachable on foot from the spawn,
// over edges whose ground is continuous and clear of every obstacle. A plan that fails is thrown away and the next attempt tried.
import { stream } from './worldgen.js';

const TAU = Math.PI * 2, DEG = Math.PI / 180;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), mix = (a, b, t) => a + (b - a) * t, smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b)), polar = (r, th, c = [0, 0]) => [c[0] + r * Math.sin(th), c[1] + r * Math.cos(th)];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), bump = (a, c, w) => { const d = Math.abs(angDiff(a, c)) / w; return d < 1 ? 0.5 + 0.5 * Math.cos(Math.PI * d) : 0; };

export const Y = { sea: -0.3, beach: 0.25, meadow: 1.6, upland: 7.6, path: 0.025 };
/** What a workplace or gathering place can be used for: the follow-up gives islanders trades from this list. */
export const TRADES = ['fishing', 'boats', 'farming', 'baking', 'market', 'carpentry', 'smithing', 'herding', 'lookout', 'crafts', 'milling', 'woodcutting', 'orchard', 'weaving', 'brewing', 'washing', 'water', 'gathering', 'keeping'];

// ---- the hand-made coast, as waker-world.js builds it (copied because that file needs three.js to load; a test keeps them equal)
export const CORE = {
  coast: [[-24, 12], [-26, 1], [-22, -12], [-12, -20], [0, -24], [12, -22], [24, -13], [28, 0], [22, 14], [10, 21], [-5, 23], [-17, 20]],
  upland: [[-21, -5], [-18, -14], [-8, -20], [3, -19], [10, -13], [10, -8], [3, -5], [-8, -3]],
  route: [[0, 1.6, 14], [0, 1.6, 7], [9, 1.6, 5], [19, 1.6, 0], [20, 4.4, -8], [15, 7.6, -14], [7, 7.6, -14], [-1, 7.6, -9]],
  branches: [[[0, 7], [-4, 7], [-8.5, 6]], [[4, 6], [6, 4], [6.1, 1.3]], [[0, 13], [-5, 14], [-12.2, 13.8]]],
  houses: [[-9, 1.6, 3, 0.18, 1.2], [7, 1.6, -1, -0.38, 1.05], [-13, 1.6, 12, 0.4, 0.85]],
  lookout: [-5, 7.6, -12, 0, 1.15],
  trees: [[-18, 1, 1.25], [-19, 13, 1.2], [16, 11, 1.1], [13, 16, 1], [-15, -9, 1.1], [-9, -17, 1.15], [4, -15, 1]],
  palms: [[-24, 7, 1], [-16, 23, 1.15], [17, 20, 1.15], [26, 2, 1], [-26, -1, 0.9]],
  jars: [[-6, 6], [8, 3], [-15, 13.6], [6, -2], [-7, -9]],
  flowers: [[-6, 4], [-6.7, 3.4], [-11.3, 6], [-12, 6.7], [9, 1], [9.6, 1.4], [-11.5, 15.5], [-10.7, 15.8], [-3, 9], [-3.6, 9.4], [12, 7], [12.7, 6.5], [-16, -8], [-15.3, -7.5], [2, -16], [2.7, -15.5]],
  // the named places of village/coast.js, with what each is good for
  places: [
    ['crossroads', 'the crossroads', [0.5, 9.5], 0, 'gathering', ['gathering', 'market']], ['cottage', 'the big cottage', [-6.6, 6.6], -2.2, 'work', ['keeping', 'baking', 'washing', 'crafts']],
    ['eastcottage', 'the east cottage', [5.6, 2.6], 2.6, 'work', ['carpentry', 'crafts']], ['flowers', 'the flower patch', [12.4, 8.6], Math.PI, 'work', ['farming', 'gathering']],
    ['oldtree', 'the old tree', [-15.5, 3.5], -1.9, 'gathering', ['woodcutting', 'gathering', 'crafts']], ['meadow', 'the south meadow', [-4, 16.5], 0.4, 'gathering', ['herding', 'gathering']],
    ['jetty', 'the jetty', [2, 30], Math.PI / 2, 'work', ['fishing', 'boats']], ['lookout', 'the wind lookout', [-3.2, -9.2], -2.4, 'work', ['lookout']],
    ['hilltop', 'the hilltop', [3.5, -12.5], Math.PI / 2, 'work', ['lookout', 'woodcutting']],
  ],
  spawn: [0, 15, 0],
};
/** A closed Catmull-Rom contour, point for point what three.js CatmullRomCurve3(points, true, 'catmullrom', .25).getPoints(4n) gives (less the repeated last point). */
export function contour(points, tension = 0.25) {
  const l = points.length, n = l * 4, out = [], cubic = (x0, x1, x2, x3, t) => { const t0 = tension * (x2 - x0), t1 = tension * (x3 - x1), c2 = -3 * x1 + 3 * x2 - 2 * t0 - t1, c3 = 2 * x1 - 2 * x2 + t0 + t1; return x1 + t0 * t + c2 * t * t + c3 * t * t * t; };
  for (let d = 0; d < n; d++) { const p = (l * d) / n; let i = Math.floor(p); const w = p - i; if (i <= 0) i += l; const a = points[(i - 1) % l], b = points[i % l], c = points[(i + 1) % l], e = points[(i + 2) % l]; out.push([cubic(a[0], b[0], c[0], e[0], w), cubic(a[1], b[1], c[1], e[1], w)]); }
  return out;
}
const CORE_COAST = contour(CORE.coast), CORE_UPLAND = contour(CORE.upland);
/** How far the old village's shore is from the middle, in direction th (the coast is star-shaped about the origin). */
function rcore(th) { const dx = Math.sin(th), dz = Math.cos(th); let best = 0; for (let i = 0; i < CORE_COAST.length; i++) { const a = CORE_COAST[i], b = CORE_COAST[(i + 1) % CORE_COAST.length], ex = b[0] - a[0], ez = b[1] - a[1], den = dx * ez - dz * ex; if (Math.abs(den) < 1e-9) continue; const t = (a[0] * ez - a[1] * ex) / den, u = (a[0] * dz - a[1] * dx) / den; if (u >= -1e-9 && u <= 1 + 1e-9 && t > best) best = t; } return best; }

// ---- polygons: generated ones are star-shaped about a centre and listed by increasing angle, so inside is a binary search and one cross product
function poly(pts, c = null) {
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (const [x, z] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  const ang = c ? pts.map(([x, z]) => Math.atan2(x - c[0], z - c[1])) : null; if (ang && ang.length > 1 && ang[0] > ang[1]) ang[0] -= TAU;
  return { pts, c, box: [x0, z0, x1, z1], ang };
}
function inside(P, x, z) {
  if (x < P.box[0] || x > P.box[2] || z < P.box[1] || z > P.box[3]) return false;
  const pts = P.pts, n = pts.length;
  if (!P.c) { let r = false; for (let i = 0, j = n - 1; i < n; j = i++) if ((pts[i][1] > z) !== (pts[j][1] > z) && x < ((pts[j][0] - pts[i][0]) * (z - pts[i][1])) / (pts[j][1] - pts[i][1]) + pts[i][0]) r = !r; return r; }
  const [cx, cz] = P.c, f = Math.atan2(x - cx, z - cz), A = P.ang; let lo = 0, hi = n - 1, i = n - 1;
  if (f >= A[0]) { while (lo < hi) { const m = (lo + hi + 1) >> 1; if (A[m] <= f) lo = m; else hi = m - 1; } i = lo; }
  const a = pts[i], b = pts[(i + 1) % n], ex = b[0] - a[0], ez = b[1] - a[1];
  return (ex * (z - a[1]) - ez * (x - a[0])) * (ex * (cz - a[1]) - ez * (cx - a[0])) >= 0;
}
function edgeDist(P, x, z) { let d = 1e9; const pts = P.pts, n = pts.length; for (let i = 0; i < n; i++) d = Math.min(d, segDist(x, z, pts[i], pts[(i + 1) % n])); return d; }
function segDist(x, z, a, b) { const ex = b[0] - a[0], ez = b[1] - a[1], l = ex * ex + ez * ez, t = l ? clamp(((x - a[0]) * ex + (z - a[1]) * ez) / l, 0, 1) : 0; return Math.hypot(x - a[0] - ex * t, z - a[1] - ez * t); }
/** A rounded blob about c: radius R, gently uneven. */
const wobble = (rnd, amp = 0.07) => [2, 3, 4].map((k) => [k, (amp * (0.5 + rnd())) / (k - 1), rnd() * TAU]);
function blob(c, R, rnd, n = 72, amp = 0.07, h = wobble(rnd, amp)) { const pts = []; for (let i = 0; i < n; i++) { const th = -Math.PI + (i * TAU) / n; pts.push(polar(R * (1 + h.reduce((t, [k, a, p]) => t + a * Math.sin(k * th + p), 0)), th, c)); } return poly(pts, c); }

class Retry extends Error {}
/** What the last attempt had got to, for drawing a failed attempt while debugging. */
export const SNAP = {};
const fail = (why) => { throw new Retry(why); };

// ---- the 1 m grid the roads are laid on: cell centres sit on whole metres
const GO = -145.5, GN = 291, cellOf = (x, z) => { const i = Math.floor(x - GO), j = Math.floor(z - GO); return i < 0 || j < 0 || i >= GN || j >= GN ? -1 : j * GN + i; }, cxOf = (c) => (c % GN) - 145, czOf = (c) => Math.floor(c / GN) - 145;
const EDGE = 1, ROAD = 2, BUILD = 4, RESV = 8, PLAZA = 16, NOROAD = 32, PROP = 64, NEAR = 128, OLD = 256;
const NO_ROAD = EDGE | BUILD | RESV | NOROAD | PROP, NO_BUILD = EDGE | ROAD | BUILD | RESV | PLAZA | NOROAD | PROP | OLD;
// ---- the baked height grid: 0.5 m
const HO = -145, HS = 0.5, HN = 581;

/** Building kinds: footprint (w across the front, d deep), doors along the front (x from the middle), whether people live there. The world draws each to these sizes. */
export const BUILDINGS = {
  cottage: { w: 4.1, d: 4.6, doors: [0], home: true }, porch: { w: 4.6, d: 5.8, doors: [0], home: true, inset: 1.8 }, tall: { w: 3.8, d: 4.4, doors: [0], home: true },
  row2: { w: 6.8, d: 4.6, doors: [-1.7, 1.7], home: true }, row3: { w: 10.2, d: 4.6, doors: [-3.4, 0, 3.4], home: true }, row4: { w: 13.6, d: 4.6, doors: [-5.1, -1.7, 1.7, 5.1], home: true },
  shop: { w: 4.8, d: 5.4, doors: [0], home: true, work: ['market', 'crafts'] }, bakery: { w: 4.8, d: 5.0, doors: [0], home: true, work: ['baking'] }, inn: { w: 7.2, d: 5.6, doors: [-1.6], home: true, work: ['brewing', 'gathering'] },
  smithy: { w: 5.2, d: 4.6, doors: [], work: ['smithing'] }, barn: { w: 7.4, d: 6.4, doors: [0], work: ['farming', 'herding'] }, boatshed: { w: 6, d: 7, doors: [0], work: ['boats', 'carpentry'] },
  fishhut: { w: 3, d: 3, doors: [0], work: ['fishing', 'crafts'] }, workshop: { w: 5, d: 4.4, doors: [0], home: true, work: ['carpentry', 'crafts', 'woodcutting'] },
};
const HOME_MIX = { town: [['row3', 3], ['row4', 2], ['row2', 2], ['tall', 3], ['shop', 1.2], ['cottage', 0.6]], village: [['cottage', 4], ['porch', 3], ['tall', 1.5], ['row2', 2.2], ['row3', 0.8]], farm: [['porch', 3], ['cottage', 2]] };

/** The plan for this number: always the same for the same number; a number with no plan tries again with the next attempt. */
const CACHE = new Map();
export function _attempt(seed, k) { return attempt(seed, k); }
export function planIsles(seed) {
  seed = Math.max(1, Math.floor(+seed) || 1); if (CACHE.has(seed)) return CACHE.get(seed);
  let why = ''; const tally = {};
  for (let k = 0; k < 60; k++) {
    try { const p = attempt(seed, k), v = validatePlan(p); if (v.ok) { if (CACHE.size > 6) CACHE.delete(CACHE.keys().next().value); CACHE.set(seed, p); return p; } why = 'invalid: ' + v.errors.slice(0, 3).join('; '); }
    catch (e) { if (!(e instanceof Retry)) throw e; why = e.message; }
    tally[why.split(':')[0]] = (tally[why.split(':')[0]] || 0) + 1;
  }
  throw new Error(`no island for seed ${seed}: ${why} ${JSON.stringify(tally)}`);
}

function attempt(seed, k) {
  const L = stream(seed, `isles:layout:${k}`), B = stream(seed, `isles:buildings:${k}`), D = stream(seed, `isles:dressing:${k}`), t0 = Date.now();
  // ================= the land
  const s = L() < 0.5 ? 1 : -1, beta = (37 + L() * 6) * DEG, R0 = 90 + L() * 10; // harbour side (+1 east), half-width of the bay, size
  const sig = (psi) => s * psi, psiOf = (th) => s * th; // ψ: angle with the harbour side positive
  const harm = [2, 3, 4, 5, 6].map((kk, i) => ({ k: kk, a: (0.03 + L() * 0.035) / (i + 1), p: L() * TAU }));
  const span = TAU - 2 * beta - 138 * DEG, trioC = [beta + 60 * DEG + span / 6, beta + 60 * DEG + span / 2, beta + 60 * DEG + (5 * span) / 6].map((a) => angDiff(a, 0));
  const roles = ['fields', 'headland', 'orchard']; for (let i = 2; i > 0; i--) { const j = Math.floor(L() * (i + 1)); [roles[i], roles[j]] = [roles[j], roles[i]]; }
  const PSI = { harbour: beta + 30 * DEG, cove: -(beta + 52 * DEG), green: -(beta + 18 * DEG) }; roles.forEach((r, i) => { PSI[r] = trioC[i] + (L() - 0.5) * 8 * DEG; });
  const lobes = [0, 1].map(() => ({ c: sig((L() < 0.5 ? 1 : -1) * (95 + L() * 70) * DEG), w: (12 + L() * 10) * DEG, a: 4 + L() * 6 }));
  const wp = [L() * TAU, L() * TAU];
  const Rout = (th) => { const ps = psiOf(th); let r = R0 * (1 + harm.reduce((t, h) => t + h.a * Math.sin(h.k * th + h.p), 0)); for (const l of lobes) r += l.a * bump(th, l.c, l.w); return r + 7 * bump(ps, PSI.headland, 16 * DEG) - 9 * bump(ps, PSI.cove, 15 * DEG); };
  const bayK = (th) => smooth((Math.abs(th) - beta) / (9 * DEG)), rOut = (th) => { const kk = bayK(th); return kk >= 1 ? Rout(th) : mix(rcore(th), Rout(th), kk); };
  const harbourZone = (ps) => 1 - smooth((Math.abs(ps - (beta + 30 * DEG)) - 31 * DEG) / (5 * DEG)), headZone = (ps) => 1 - smooth((Math.abs(angDiff(ps, PSI.headland)) - 20 * DEG) / (6 * DEG)), coveZone = (ps) => 1 - smooth((Math.abs(angDiff(ps, PSI.cove)) - 15 * DEG) / (6 * DEG));
  const wOf = (th) => { const ps = psiOf(th); let w = 2.2 + 2.6 * (0.5 + 0.5 * Math.sin(3 * th + wp[0])) * (0.5 + 0.5 * Math.sin(7 * th + wp[1])); w *= (1 - harbourZone(ps)) * (1 - headZone(ps)); return mix(w, 11, coveZone(ps)); };
  const rBeach = (th) => { const kk = bayK(th), r = rOut(th); return mix(r * 1.12, r + wOf(th), psiOf(th) > 0 ? smooth(kk * 3) : kk); };
  // sample the outline by angle, finer where it turns fast (the sides of the bay)
  let ths = Array.from({ length: 400 }, (_, i) => -Math.PI + (i * TAU) / 400);
  for (let pass = 0; pass < 5; pass++) { const out = []; for (let i = 0; i < ths.length; i++) { const a = ths[i], b = i + 1 < ths.length ? ths[i + 1] : ths[0] + TAU; out.push(a); if (dist(polar(rOut(a), a), polar(rOut(b), b)) > 1.8) { const m = (a + b) / 2; out.push(m >= Math.PI ? m - TAU : m); } } ths = out.sort((x, y) => x - y); }
  const outline = ths.map((th) => ({ th, r: rOut(th), rb: rBeach(th), w: wOf(th) }));
  const MAIN = poly(outline.map((o) => polar(o.r, o.th)), [0, 0]), BEACH = poly(outline.map((o) => polar(o.rb, o.th)), [0, 0]);
  for (const k2 of Object.keys(SNAP)) delete SNAP[k2]; Object.assign(SNAP, { MAIN, BEACH, PSI, s, beta });
  for (const o of outline) if (bayK(o.th) >= 1 && o.r < 58) fail('outline too small');
  const inMainBy = (x, z, m) => { const th = Math.atan2(x, z); return Math.hypot(x, z) <= rOut(th) - m; }, nearCore = (x, z, m) => Math.hypot(x, z) < rcore(Math.atan2(x, z)) + m;

  // levels: 0 sea, 1 beach, 2 meadow, 3 the old upland, then the generated shelves
  const LV = SNAP.LV = [{ kind: 'sea', y: null }, { kind: 'beach', y: Y.beach }, { kind: 'meadow', y: Y.meadow }, { kind: 'upland', y: Y.upland, poly: poly(CORE_UPLAND), district: 'core', parent: 2, authored: true }];
  const lands = [MAIN], beaches = [BEACH], links = [], causeways = [], decks = []; Object.assign(SNAP, { lands, beaches, links, causeways, decks });
  const shelfOk = (P, parent, district) => { for (let i = 3; i < LV.length; i++) if (LV[i].district !== district && overlaps(P, LV[i].poly, 7)) return false; for (const [x, z] of P.pts) { if (!inMainBy(x, z, 5) || nearCore(x, z, 9)) return false; if (parent > 2 && (!inside(LV[parent].poly, x, z) || edgeDist(LV[parent].poly, x, z) < 2.5)) return false; } return true; };
  /** A shelf as big as fits, up to R: shrunk step by step until it is clear of the coast, the old village and the other shelves. */
  const shelf = (centre, R, y, parent, district, min = 0.55) => { const h = wobble(L); for (let sc = 1; sc >= min - 1e-6; sc -= 0.06) { const P = blob(centre(R * sc), R * sc, L, 72, 0.07, h); if (shelfOk(P, parent, district)) { LV.push({ kind: 'shelf', y, poly: P, parent, district, scale: sc }); return LV.length - 1; } } fail(`no room for the ${district} shelf at ${y}`); };
  const overlaps = (A, Bp, m) => A.pts.some(([x, z]) => inside(Bp, x, z) || edgeDist(Bp, x, z) < m) || Bp.pts.some(([x, z]) => inside(A, x, z));
  const levelAt = (x, z) => { for (let i = LV.length - 1; i >= 3; i--) if (inside(LV[i].poly, x, z)) return i; for (const P of lands) if (inside(P, x, z)) return 2; for (const P of beaches) if (inside(P, x, z)) return 1; return 0; };
  const dir = (th) => [Math.sin(th), Math.cos(th)];

  // the islet, off a coast that is neither harbour, bay nor headland
  const isletPsi = PSI[L() < 0.5 ? 'fields' : 'orchard'] + (L() - 0.5) * 18 * DEG, thI = sig(isletPsi), ri = 9 + L() * 3, gapI = 9 + L() * 4;
  const CI = polar(rBeach(thI) + gapI + ri + 3, thI), ISLET = blob(CI, ri, L, 56, 0.06), ISLET_BEACH = poly(ISLET.pts.map(([x, z]) => { const a = Math.atan2(x - CI[0], z - CI[1]), r = Math.hypot(x - CI[0], z - CI[1]); return polar(r + 3, a, CI); }), CI);
  for (const [x, z] of ISLET_BEACH.pts) if (inside(BEACH, x, z) || edgeDist(BEACH, x, z) < 5) fail('islet touches the island');
  lands.push(ISLET); beaches.push(ISLET_BEACH);

  // shelves: the headland (two tiers above the sea cliffs) and the terraced fields (three tiers)
  const thH = sig(PSI.headland), dH = dir(thH), out = (th, gap) => (r) => polar(rOut(th) - r - gap, th);
  const H1 = shelf(out(thH, 7.5), 18 + L() * 4, 5.6, 2, 'headland'), cH = LV[H1].poly.c, rh1 = 20 * LV[H1].scale;
  const optShelf = (...a) => { try { return shelf(...a); } catch (e) { if (e instanceof Retry) return -1; throw e; } };
  const H2o = optShelf((r) => [cH[0] + dH[0] * Math.min(4.5, rh1 - r - 4), cH[1] + dH[1] * Math.min(4.5, rh1 - r - 4)], Math.min(8.5 + L() * 2, rh1 * 0.55), 8.6, H1, 'headland', 0.7);
  const thF = sig(PSI.fields), dF = dir(thF);
  const F1 = shelf(out(thF, 9), 21 + L() * 5, 3.2, 2, 'fields'), cF = LV[F1].poly.c, rf1 = Math.min(...LV[F1].poly.pts.map((q) => dist(q, cF)));
  const F2 = shelf((r) => [cF[0] + dF[0] * (rf1 - r) * 0.4, cF[1] + dF[1] * (rf1 - r) * 0.4], rf1 * 0.64, 4.8, F1, 'fields', 0.7), cF2 = LV[F2].poly.c, rf2 = Math.min(...LV[F2].poly.pts.map((q) => dist(q, cF2)));
  const F3o = optShelf((r) => [cF2[0] + dF[0] * (rf2 - r) * 0.4, cF2[1] + dF[1] * (rf2 - r) * 0.4], Math.max(7, rf2 * 0.5), 6.4, F2, 'fields', 0.8);

  // ================= the ways between levels
  const segAt = (pts, x, z, wide) => { let h = null; for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1], ex = b[0] - a[0], ez = b[2] - a[2], l2 = ex * ex + ez * ez; if (!l2) continue; const t = ((x - a[0]) * ex + (z - a[2]) * ez) / l2; if (t < 0 || t > 1) continue; if (Math.abs((x - a[0]) * ez - (z - a[2]) * ex) / Math.sqrt(l2) > wide) continue; const y = mix(a[1], b[1], t); if (h == null || y > h) h = y; } if (h == null) for (let i = 1; i < pts.length - 1; i++) if (Math.hypot(x - pts[i][0], z - pts[i][2]) <= wide) h = Math.max(h ?? -1e9, pts[i][1]); return h; };
  const causewayAt = (x, z) => { let h = null; for (const c of causeways) { if (x < c.box[0] || x > c.box[2] || z < c.box[1] || z > c.box[3]) continue; const y = segAt(c.pts, x, z, c.w / 2); if (y != null && (h == null || y > h)) h = y; } return h; };
  const deckAt = (x, z) => { let h = null; for (const d of decks) { const dx = x - d.x, dz = z - d.z, c = Math.cos(d.ry), sn = Math.sin(d.ry), lx = dx * c - dz * sn, lz = dx * sn + dz * c; if (Math.abs(lx) <= d.hw && Math.abs(lz) <= d.hl && (h == null || d.top > h)) h = d.top; } return h; };
  const addCauseway = (pts, w, kind) => { let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (const p of pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[2]); z1 = Math.max(z1, p[2]); } const c = { pts, w, kind, box: [x0 - w, z0 - w, x1 + w, z1 + w] }; causeways.push(c); return c; };
  const snap = ([x, z]) => [Math.round(x), Math.round(z)];
  const addLink = (kind, pts, w, aEnd, bEnd, extra = {}) => { const l = { id: links.length, kind, pts, w, a: aEnd, b: bEnd, ...extra }; links.push(l); return l; };
  /** A graded ramp up onto a shelf, running along its edge like the old village's path and turning in over the cliff top. */
  function ramp(child, prefer, grade = 0.32) {
    const C = LV[child], P = C.poly, H = C.y, parent = C.parent, h0 = LV[parent].y, len = (H - h0) / grade, w = 3.4, off = w / 2 + 1.6, n = P.pts.length;
    const order = P.pts.map((p, i) => [i, dist(p, prefer)]).sort((a, b) => a[1] - b[1]);
    for (const [i] of order) for (const sd of [1, -1]) {
      const p = P.pts[i], a = P.pts[(i - 1 + n) % n], b = P.pts[(i + 1) % n]; let tx = b[0] - a[0], tz = b[1] - a[1]; const tl = Math.hypot(tx, tz); tx /= tl; tz /= tl;
      let nx = tz, nz = -tx; if ((p[0] - P.c[0]) * nx + (p[1] - P.c[1]) * nz < 0) { nx = -nx; nz = -nz; }
      const P1 = [p[0] + nx * off, p[1] + nz * off], P0 = snap([P1[0] + sd * tx * (len + w / 2 + 0.4), P1[1] + sd * tz * (len + w / 2 + 0.4)]), P2 = snap([p[0] - nx * 3.6, p[1] - nz * 3.6]);
      let ok = true; const why = (w2) => { SNAP.rampWhy = SNAP.rampWhy || {}; SNAP.rampWhy[w2] = (SNAP.rampWhy[w2] || 0) + 1; };
      for (let t = 0; t <= len + w / 2 + 0.41 && ok; t += 0.5) for (const lat of [-(w / 2 + 0.5), 0, w / 2 + 0.5]) { const x = P1[0] + sd * tx * t + nx * lat, z = P1[1] + sd * tz * t + nz * lat; if (levelAt(x, z) !== parent || causewayAt(x, z) != null) { ok = false; why(levelAt(x, z) !== parent ? 'run off ' + levelAt(x, z) : 'run causeway'); break; } }
      for (let t = 1; t <= 5 && ok; t++) for (const lat of [-1.5, 0, 1.5]) { const x = P0[0] + sd * tx * t + nx * lat, z = P0[1] + sd * tz * t + nz * lat; if (levelAt(x, z) !== parent || causewayAt(x, z) != null) { if (ok) why('foot'); ok = false; } }
      if (ok && (levelAt(...P2) !== child || edgeDist(P, ...P2) < 2.4)) why('landing');
      if (!ok || levelAt(...P2) !== child || edgeDist(P, ...P2) < 2.4 || levelAt(P2[0] + tx * 1.7, P2[1] + tz * 1.7) !== child || levelAt(P2[0] - tx * 1.7, P2[1] - tz * 1.7) !== child) continue;
      if (P.pts.some(([x, z]) => segDist(x, z, P0, P1) < 1.9)) continue;
      const Pa = [P1[0] + sd * tx * (w / 2 + 0.4), P1[1] + sd * tz * (w / 2 + 0.4)]; // the slope stops short of the turn: the corner is flat
      const pts = [[P0[0], h0 + Y.path, P0[1]], [Pa[0], H + Y.path, Pa[1]], [P1[0], H + Y.path, P1[1]], [P2[0], H + Y.path, P2[1]]];
      addCauseway(pts, w, 'ramp'); return addLink('ramp', pts, w, { cell: cellOf(...P0), level: parent }, { cell: cellOf(...P2), level: child }, { district: C.district });
    }
    // no room along the edge: straight up the slope instead
    const clear = (x, z, lv) => levelAt(x, z) === lv && causewayAt(x, z) == null;
    for (const [i] of order) {
      const p = P.pts[i], a = P.pts[(i - 2 + n) % n], b = P.pts[(i + 2) % n]; let tx = b[0] - a[0], tz = b[1] - a[1]; const tl = Math.hypot(tx, tz); tx /= tl; tz /= tl;
      let nx = tz, nz = -tx; if ((p[0] - P.c[0]) * nx + (p[1] - P.c[1]) * nz < 0) { nx = -nx; nz = -nz; }
      const Pe = [p[0] + nx * 0.5, p[1] + nz * 0.5], P0 = snap([p[0] + nx * (len + 0.5), p[1] + nz * (len + 0.5)]), P2 = snap([p[0] - nx * 3.8, p[1] - nz * 3.8]);
      let ok = true;
      for (let t = 1.2; t <= len + 4.5 && ok; t += 0.5) for (const lat of [-(w / 2 + 0.5), 0, w / 2 + 0.5]) if (!clear(p[0] + nx * t + tx * lat, p[1] + nz * t + tz * lat, parent)) { ok = false; break; }
      for (let t = -3.8; t <= -0.6 && ok; t += 0.5) for (const lat of [-(w / 2 + 0.3), 0, w / 2 + 0.3]) if (!clear(p[0] + nx * t + tx * lat, p[1] + nz * t + tz * lat, child)) { ok = false; break; }
      if (!ok || edgeDist(P, ...P2) < 2.4) continue;
      const pts = [[P0[0], h0 + Y.path, P0[1]], [Pe[0], H + Y.path, Pe[1]], [P2[0], H + Y.path, P2[1]]];
      addCauseway(pts, w, 'ramp'); return addLink('ramp', pts, w, { cell: cellOf(...P0), level: parent }, { cell: cellOf(...P2), level: child }, { district: C.district, straight: true });
    }
    fail(`no room for a ramp onto ${C.district} ${H}`);
  }
  const toward = (P, c) => { const d = dist(P.c, c) || 1; return [P.c[0] + ((c[0] - P.c[0]) / d) * 40, P.c[1] + ((c[1] - P.c[1]) / d) * 40]; };
  // the old village's own: the graded path up to the lookout and the ramp down to its jetty, exactly as authored
  const coreRampPts = CORE.route.slice(3).map(([x, y, z]) => [x, y + Y.path, z]); addCauseway(coreRampPts, 3.4, 'ramp');
  addLink('ramp', coreRampPts, 3.4, { cell: cellOf(19, 0), level: 2 }, { cell: cellOf(-1, -9), level: 3 }, { district: 'core', authored: true });
  addCauseway([[2, 1.6, 20], [2, 0.3, 27]], 3.2, 'jetty-ramp'); decks.push({ x: 2, z: 30, hw: 1.65, hl: 4.5, ry: 0, top: 0.56, kind: 'dock' });
  const coreJetty = addLink('jetty', [[2, 1.6, 20], [2, 0.58, 25.5], [2, 0.56, 30], [2, 0.56, 33]], 3.2, { cell: cellOf(2, 20), level: 2 }, null, { district: 'core', authored: true });
  const turn = (P, l, deg) => { const e = [cxOf(l.b.cell), czOf(l.b.cell)], a = Math.atan2(e[0] - P.c[0], e[1] - P.c[1]) + deg * DEG; return polar(40, a, P.c); };
  const rH1 = ramp(H1, toward(LV[H1].poly, [0, 0]), 0.3), rF1 = ramp(F1, toward(LV[F1].poly, [0, 0])), rF2 = ramp(F2, turn(LV[F2].poly, rF1, 90 * (L() < 0.5 ? 1 : -1)));
  // the top tiers only if a ramp fits; otherwise the shelf is taken away again and the tier below is the top
  const optRamp = (T, prefer, grade) => { if (T < 0) return null; try { return ramp(T, prefer, grade); } catch (e) { if (!(e instanceof Retry)) throw e; LV[T].poly = poly([]); LV[T].gone = true; return null; } };
  const sg1 = L() < 0.5 ? 1 : -1, sg2 = L() < 0.5 ? 1 : -1;
  const rH2 = optRamp(H2o, H2o < 0 ? null : turn(LV[H2o].poly, rH1, 80 * sg1), 0.3), rF3 = optRamp(F3o, F3o < 0 ? null : turn(LV[F3o].poly, rF2, 90 * sg2));
  const H2 = rH2 ? H2o : H1, F3 = rF3 ? F3o : F2, topH = rH2 || rH1, topF = rF3 || rF2;
  // the cove: two graded paths down to the sand
  const thC = sig(PSI.cove), coveRamps = [];
  for (const dth of [-5 * DEG, 5 * DEG]) { const th = thC + dth, r = rOut(th), A = snap(polar(r - 3, th)), Bp = snap(polar(r + 5.4, th)), dA = dist(A, Bp), E = [mix(A[0], Bp[0], 3.4 / dA), mix(A[1], Bp[1], 3.4 / dA)]; if (levelAt(...A) !== 2 || levelAt(...Bp) !== 1 || rBeach(th) - r < 8.5) continue; const pts = [[A[0], Y.meadow + Y.path, A[1]], [E[0], Y.meadow + Y.path, E[1]], [Bp[0], Y.beach + Y.path, Bp[1]]]; addCauseway(pts, 3.2, 'ramp'); coveRamps.push(addLink('ramp', pts, 3.2, { cell: cellOf(...A), level: 2 }, { cell: cellOf(...Bp), level: 1 }, { district: 'cove' })); }
  if (!coveRamps.length) fail('no way down to the cove');
  // the footbridge to the islet: a low arch over the channel
  const dI = dir(thI), Am = snap(polar(rOut(thI) - 2.6, thI)); let tI = 0; while (tI < 60 && !inside(ISLET, Am[0] + dI[0] * tI, Am[1] + dI[1] * tI)) tI += 0.25;
  const Bi = snap([Am[0] + dI[0] * (tI + 2.6), Am[1] + dI[1] * (tI + 2.6)]); SNAP.bridge = { Am, Bi, tI, lv: levelAt(...Am), inI: inside(ISLET, ...Bi), ed: edgeDist(ISLET, ...Bi) }; if (levelAt(...Am) !== 2 || !inside(ISLET, ...Bi) || edgeDist(ISLET, ...Bi) < 2) fail('no footbridge');
  SNAP.bridge = { Am, Bi, tI, lv: levelAt(...Am), inI: inside(ISLET, ...Bi), ed: edgeDist(ISLET, ...Bi) };
  const bLen = dist(Am, Bi), bridgePts = Array.from({ length: 9 }, (_, i) => { const t = i / 8; return [mix(Am[0], Bi[0], t), Y.meadow + 0.05 + 0.6 * Math.sin(Math.PI * t), mix(Am[1], Bi[1], t)]; });
  addCauseway(bridgePts, 2.4, 'bridge'); const bridge = addLink('bridge', bridgePts, 2.4, { cell: cellOf(...Am), level: 2 }, { cell: cellOf(...Bi), level: 2 }, { district: 'islet', length: bLen });

  // ================= the grids: level of every cell, and what stands on it
  const N2 = GN * GN, lev = new Int8Array(N2), occ = new Uint16Array(N2), linkEnd = new Set();
  for (let c = 0; c < N2; c++) { lev[c] = levelAt(cxOf(c), czOf(c)); if (nearCore(cxOf(c), czOf(c), 4)) occ[c] |= OLD; } // nothing new is built in the old village
  for (let c = 0; c < N2; c++) { const i = c % GN, j = (c / GN) | 0, l = lev[c]; for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const ii = i + a, jj = j + b; if (ii < 0 || jj < 0 || ii >= GN || jj >= GN) continue; if (lev[jj * GN + ii] !== l) { occ[c] |= Math.max(Math.abs(a), Math.abs(b)) <= 1 ? EDGE | NEAR : NEAR; } } }
  for (const cw of causeways) for (let z = Math.floor(cw.box[1]); z <= cw.box[3]; z++) for (let x = Math.floor(cw.box[0]); x <= cw.box[2]; x++) { const c = cellOf(x, z); if (c < 0) continue; const h = segAt(cw.pts, x, z, cw.w / 2 + 0.7), ly = LV[lev[c]].y; if (h != null && (ly == null || h - ly > 0.3)) occ[c] |= NOROAD; }
  const linkAt = new Map(); for (const l of links) for (const e of [l.a, l.b]) if (e) { linkEnd.add(e.cell); occ[e.cell] &= ~(EDGE | NOROAD); }
  for (const l of links) if (l.a && l.b) { const len = l.pts.reduce((t, p, i) => t + (i ? Math.hypot(p[0] - l.pts[i - 1][0], p[1] - l.pts[i - 1][1], p[2] - l.pts[i - 1][2]) : 0), 0); for (const [u, v, fwd] of [[l.a.cell, l.b.cell, true], [l.b.cell, l.a.cell, false]]) { if (!linkAt.has(u)) linkAt.set(u, []); linkAt.get(u).push({ to: v, link: l, fwd, cost: len }); } }
  const mark = (x, z, r, flag, only = null) => { for (let b = Math.floor(z - r); b <= Math.ceil(z + r); b++) for (let a = Math.floor(x - r); a <= Math.ceil(x + r); a++) { if (Math.hypot(a - x, b - z) > r) continue; const c = cellOf(a, b); if (c >= 0 && (only == null || lev[c] === only)) occ[c] |= flag; } };
  const passable = (c, l) => c >= 0 && lev[c] === l && (!(occ[c] & NO_ROAD) || linkEnd.has(c));
  // the old village keeps its houses, lookout and trees where they were: nothing new may go there
  const obstacles = [];
  const clearObstacles = (a, b, pad) => { const l = dist(a, b), n = Math.max(1, Math.ceil(l / 0.4)); for (let i = 0; i <= n; i++) { const x = mix(a[0], b[0], i / n), z = mix(a[1], b[1], i / n); if (obstacles.some((o) => hitObstacle(o, x, z, pad))) return false; } return true; };
  const obb = (x, z, w, d, ry, pad = 0) => ({ kind: 'box', x, z, hw: w / 2 + pad, hd: d / 2 + pad, ry });
  const blockBox = (o, flag = BUILD, extra = 0.6) => { const R = Math.hypot(o.hw, o.hd) + extra + 1, c = Math.cos(o.ry), sn = Math.sin(o.ry); for (let b = Math.floor(o.z - R); b <= Math.ceil(o.z + R); b++) for (let a = Math.floor(o.x - R); a <= Math.ceil(o.x + R); a++) { const dx = a - o.x, dz = b - o.z, lx = dx * c - dz * sn, lz = dx * sn + dz * c; if (Math.abs(lx) <= o.hw + extra && Math.abs(lz) <= o.hd + extra) { const cc = cellOf(a, b); if (cc >= 0) occ[cc] |= flag; } } };
  for (const [x, , z, ry, sc] of CORE.houses) { const o = obb(x + Math.sin(ry) * 0.3 * sc, z + Math.cos(ry) * 0.3 * sc, 4.2 * sc, 4.6 * sc, ry); obstacles.push({ ...o, what: 'house' }); blockBox(o); }
  { const [x, , z, , sc] = CORE.lookout; obstacles.push({ kind: 'circle', x, z, r: 2.15 * sc, what: 'lookout' }); mark(x, z, 2.15 * sc + 0.6, BUILD); }
  for (const [x, z, sc] of CORE.trees) { obstacles.push({ kind: 'circle', x, z, r: 0.35 * sc, what: 'tree' }); mark(x, z, 0.9, PROP); }
  for (const [x, z] of CORE.jars) { obstacles.push({ kind: 'circle', x, z, r: 0.32, what: 'jar' }); mark(x, z, 0.5, PROP); }
  for (const [x, z, sc] of CORE.palms) { obstacles.push({ kind: 'circle', x, z, r: 0.25 * sc, what: 'palm' }); mark(x, z, 0.7, PROP); }
  obstacles.push({ kind: 'circle', x: 7, z: 29, r: 1.8, what: 'boat' });

  // ================= roads: A* over the grid, where a level is left only by a ramp, a bridge or a jetty
  const heapG = new Float64Array(N2), from = new Int32Array(N2), via = new Int32Array(N2), seen = new Uint8Array(N2);
  function astar(a, b, opt = {}) {
    if (a < 0 || b < 0) return null; if (a === b) return [{ c: a }];
    heapG.fill(Infinity); seen.fill(0); from.fill(-1); via.fill(-1); heapG[a] = 0; const hx = cxOf(b), hz = czOf(b), H = (c) => Math.hypot(cxOf(c) - hx, czOf(c) - hz) * 0.45;
    const heap = [[H(a), a]], push = (f, c) => { heap.push([f, c]); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    let n = 0;
    while (heap.length && n++ < 120000) {
      const [, c] = pop(); if (seen[c]) continue; seen[c] = 1; if (c === b) break; const i = c % GN, j = (c / GN) | 0, l = lev[c];
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { if (!di && !dj) continue; const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= GN || jj >= GN) continue; const nc = jj * GN + ii; if (seen[nc] || !passable(nc, l)) continue; if (di && dj && (!passable(j * GN + ii, l) || !passable(jj * GN + i, l))) continue;
        const g = heapG[c] + (di && dj ? 1.4142 : 1) * (occ[nc] & ROAD ? 0.45 : 1) + (occ[nc] & NEAR ? 0.5 : 0) + (occ[nc] & PLAZA ? 0.3 : 0); if (g < heapG[nc]) { heapG[nc] = g; from[nc] = c; via[nc] = -1; push(g + H(nc), nc); } }
      for (const e of linkAt.get(c) || []) { if (seen[e.to] || (opt.noLinks && e.link.kind !== 'ramp')) continue; const g = heapG[c] + e.cost * 0.8; if (g < heapG[e.to]) { heapG[e.to] = g; from[e.to] = c; via[e.to] = e.link.id * 2 + (e.fwd ? 0 : 1); push(g + H(e.to), e.to); } }
    }
    if (!seen[b]) return null; const path = []; for (let c = b; c !== -1; c = from[c]) path.unshift({ c, via: via[c] >= 0 ? via[c] : null }); return path;
  }
  // the walk graph, first as cells: nodes keyed 'c<cell>' or 'L<link>:<k>', merged where roads share cells
  const GNodes = new Map(), GAdj = new Map(), roadsRaw = [], authoredKeys = new Set();
  const node = (key, x, z, extra = {}) => { if (!GNodes.has(key)) { GNodes.set(key, { key, x, z, ...extra }); GAdj.set(key, new Set()); } else Object.assign(GNodes.get(key), extra); return GNodes.get(key); };
  const join = (a, b) => { if (a === b) return; GAdj.get(a).add(b); GAdj.get(b).add(a); };
  const cellNode = (c, extra) => node('c' + c, cxOf(c), czOf(c), { level: lev[c], ...extra });
  function addSteps(steps, meta) {
    // four-connected: a diagonal step goes round by a side cell, so two roads that cross always share a cell
    const st4 = []; for (const st of steps) { const q = st4[st4.length - 1]; if (q && st.via == null) { const di = (st.c % GN) - (q.c % GN), dj = Math.floor(st.c / GN) - Math.floor(q.c / GN); if (di && dj) { const l0 = lev[q.c], s1 = q.c + di, s2 = q.c + dj * GN; if (passable(s1, l0)) st4.push({ c: s1 }); else if (passable(s2, l0)) st4.push({ c: s2 }); } } st4.push(st); } steps = st4;
    if (meta.authored) for (const st of steps) authoredKeys.add('c' + st.c);
    let prev = null; const raw = [];
    for (const st of steps) {
      if (st.via != null && prev) { const l = links[st.via >> 1], fwd = !(st.via & 1), inner = l.pts.slice(1, -1).map((p, k) => [p, k]); if (!fwd) inner.reverse(); for (const [p, kk] of inner) { const nd = node(`L${l.id}:${kk + 1}`, p[0], p[2], { link: l.id, y: p[1] }); join(prev, nd.key); prev = nd.key; } }
      const nd = cellNode(st.c); if (prev) join(prev, nd.key); prev = nd.key; raw.push([cxOf(st.c), czOf(st.c), st.via != null]);
    }
    roadsRaw.push({ cells: steps.map((s2) => s2.c), meta, raw }); return steps;
  }
  const road = (a, b, meta, opt) => { const p = astar(typeof a === 'number' ? a : cellOf(...a), typeof b === 'number' ? b : cellOf(...b), opt); if (!p) return null; return addSteps(p, meta); };
  const cross = (l, meta) => addSteps([{ c: l.a.cell }, { c: l.b.cell, via: 2 * l.id }], { district: l.district, kind: l.kind, ...meta });
  const mustRoad = (a, b, meta, opt) => road(a, b, meta, opt) || fail(`no road ${meta.kind} ${meta.district}`);
  /** A straight street laid by hand: the cells under it, checked one by one; it stops at the first one it cannot use. */
  function street(pts, meta, level = 2, minLen = 8) {
    const cells = [], push = (c) => { if (cells[cells.length - 1] !== c) cells.push(c); };
    for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1], l = dist(a, b); for (let t = 0; t <= l; t += 0.3) { const c = cellOf(mix(a[0], b[0], t / l), mix(a[1], b[1], t / l)); if (!passable(c, level)) { i = pts.length; break; } push(c); } }
    if (cells.length < minLen) return null;
    return addSteps(cells.map((c) => ({ c })), meta);
  }
  /** The same along a line that may be broken: every usable run of it long enough becomes a street. */
  function streetRuns(pts, meta, level = 2, minLen = 10, ok = () => true) {
    const runs = []; let cur = []; const push = (c) => { if (cur[cur.length - 1] !== c) cur.push(c); };
    for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1], l = dist(a, b); for (let t = 0; t <= l; t += 0.3) { const x = mix(a[0], b[0], t / l), z = mix(a[1], b[1], t / l), c = cellOf(x, z); if (passable(c, level) && ok(x, z, c)) push(c); else if (cur.length) { if (cur.length >= minLen) runs.push(cur); cur = []; } } }
    if (cur.length >= minLen) runs.push(cur);
    return runs.map((cells) => addSteps(cells.map((c) => ({ c })), meta));
  }
  // nearest usable cell to a point, on a level
  const near = (p, level, r = 8, flags = NO_ROAD) => { let best = -1, bd = 1e9; for (let b = Math.floor(p[1] - r); b <= p[1] + r; b++) for (let a = Math.floor(p[0] - r); a <= p[0] + r; a++) { const c = cellOf(a, b); if (c < 0 || lev[c] !== level || (occ[c] & flags && !linkEnd.has(c))) continue; const d = Math.hypot(a - p[0], b - p[1]); if (d < bd) { bd = d; best = c; } } return best; };

  // the old village's paths, as authored: the walk to the ramp foot and its three side paths
  street(CORE.route.slice(0, 4).map(([x, , z]) => [x, z]), { district: 'core', kind: 'core', authored: true }, 2, 2);
  for (const br of CORE.branches) street(br, { district: 'core', kind: 'core', authored: true }, 2, 2);
  addSteps([{ c: cellOf(19, 0) }, { c: cellOf(-1, -9), via: 2 * links.findIndex((l) => l.district === 'core' && l.kind === 'ramp') }], { district: 'core', kind: 'core', authored: true }); // up the graded path
  street([[-1, -9], [-3, -9.2]], { district: 'core', kind: 'core', authored: true }, 3, 1); street([[-1, -9], [3.5, -12.5]], { district: 'core', kind: 'core', authored: true }, 3, 1);
  street([[0, 14], [1, 17], [2, 20]], { district: 'core', kind: 'core', authored: true }, 2, 2); // to the jetty ramp
  street([[-8.5, 6.4], [-12.5, 6.8], [-15, 4.6]], { district: 'core', kind: 'core', authored: true }, 2, 2); // past the big cottage to the old tree
  const CROSS = cellOf(0, 7);

  // ---- the harbour town: a long quay along the bay's side, jetties into the bay, lanes inland and a market square
  const districts = []; const district = (id, label, at, trades) => districts.push({ id, label, at, trades });
  const hSide = outline.filter((o) => psiOf(o.th) >= beta - 1 * DEG && psiOf(o.th) <= beta + 12 * DEG).sort((a, b) => a.r - b.r).filter((o) => o.r > rcore(o.th) + 13 && o.r < Rout(o.th) - 9).map((o) => polar(o.r, o.th));
  if (hSide.length < 12) fail('no harbour wall');
  const inland = (i, pts, m = 3) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], tl = dist(a, b) || 1, tx = (b[0] - a[0]) / tl, tz = (b[1] - a[1]) / tl, p = pts[i]; let nx = -tz, nz = tx; if (levelAt(p[0] + nx * m, p[1] + nz * m) !== 2) { nx = -nx; nz = -nz; } return [nx, nz, tx, tz]; };
  const resample = (pts, step) => { const out = [pts[0]]; let acc = 0; for (let i = 1; i < pts.length; i++) { let a = pts[i - 1]; const b = pts[i]; let l = dist(a, b); while (acc + l >= step) { const t = (step - acc) / l; a = [mix(a[0], b[0], t), mix(a[1], b[1], t)]; out.push(a); l = dist(a, b); acc = 0; } acc += l; } if (dist(out[out.length - 1], pts[pts.length - 1]) > step * 0.4) out.push(pts[pts.length - 1]); return out; };
  const wall = resample(hSide, 2), quay = wall.map((p, i) => { const [nx, nz] = inland(i, wall); return [p[0] + nx * 5.5, p[1] + nz * 5.5]; });
  let qa = 0, qb = quay.length - 1; while (qa < qb && !passable(cellOf(...quay[qa]), 2)) qa++; while (qb > qa && !passable(cellOf(...quay[qb]), 2)) qb--;
  const QS = resample(quay.slice(qa, qb + 1), 3); if (QS.length < 10) fail('quay too short');
  const qsCells = street(QS, { district: 'harbour', kind: 'quay' }, 2, 20) || fail('quay street');
  const qsEnd = qsCells[qsCells.length - 1].c, QSpts = qsCells.map((st) => [cxOf(st.c), czOf(st.c)]);
  // the market square, inland of the middle of the quay
  let Mc = null, Rm = 10 + L() * 2;
  for (const f of [0.45, 0.35, 0.55, 0.62, 0.28]) { const i = Math.floor(QS.length * f), [nx, nz] = inland(i, QS, 6), c = [QS[i][0] + nx * (Rm + 16), QS[i][1] + nz * (Rm + 16)]; let ok = true; for (let a = 0; a < 24 && ok; a++) for (const r of [Rm + 3, Rm * 0.5]) { const p = polar(r, (a * TAU) / 24, c), cc = cellOf(...p); if (cc < 0 || lev[cc] !== 2 || occ[cc] & (EDGE | NOROAD | ROAD)) ok = false; } if (ok && !nearCore(...c, Rm + 10)) { Mc = c; break; } }
  if (!Mc) fail('no room for the market square');
  mark(...Mc, Rm, PLAZA, 2);
  const ringR = Rm * 0.78, ring = Array.from({ length: 21 }, (_, i) => polar(ringR, (i * TAU) / 20, Mc)); street(ring, { district: 'market', kind: 'ring' }, 2, 10) || fail('market ring');
  // lanes from the quay inland, one of them to the square
  const lanes = [], laneEvery = 15 + L() * 4;
  const qLen = QS.reduce((t, p, i) => t + (i ? dist(p, QS[i - 1]) : 0), 0);
  const qsAt = (u) => { let acc = 0; for (let i = 1; i < QS.length; i++) { const l = dist(QS[i - 1], QS[i]); if (acc + l >= u) { const t = (u - acc) / l; return { p: [mix(QS[i - 1][0], QS[i][0], t), mix(QS[i - 1][1], QS[i][1], t)], i }; } acc += l; } return { p: QS[QS.length - 1], i: QS.length - 1 }; };
  { let best = null; for (let u = 4; u < qLen - 4; u += 1) { const { p } = qsAt(u), d = dist(p, Mc); if (!best || d < best.d) best = { u, p, d }; } const toRing = polar(ringR, Math.atan2(best.p[0] - Mc[0], best.p[1] - Mc[1]), Mc); const hs = street([best.p, toRing], { district: 'market', kind: 'high street' }, 2, 6); if (!hs) fail('no high street'); lanes.push({ pts: [best.p, toRing], u: best.u, high: true }); }
  for (let u = 8 + L() * 4; u < qLen - 8; u += laneEvery) {
    if (lanes.some((l) => Math.abs(l.u - u) < 9)) continue; const { p, i } = qsAt(u), [nx, nz] = inland(i, QS, 6), len = 26 + L() * 16, pts = [p];
    let tEnd = 0; for (let t = 1; t <= len; t++) { const q = [p[0] + nx * t, p[1] + nz * t], c = cellOf(...q); if (c < 0 || !passable(c, 2) || occ[c] & PLAZA || nearCore(...q, 4)) break; tEnd = t; }
    if (tEnd < 12) continue; const end = [p[0] + nx * tEnd, p[1] + nz * tEnd]; pts.push(end); if (street(pts, { district: 'harbour', kind: 'lane' }, 2, 10)) lanes.push({ pts, u, end, len: tEnd });
  }
  // back streets parallel to the quay, a double row of houses apart, joined to the lanes they cross (or to the nearest road at their ends)
  const backs = [], qn = QS.map((_, i) => inland(i, QS, 6));
  for (const off of [14.5, 29, 43.5]) {
    const pts = QS.map((q, i) => [q[0] + qn[i][0] * off, q[1] + qn[i][1] * off]);
    for (const run of streetRuns(pts, { district: 'harbour', kind: 'back street' }, 2, 14, (x, z, c) => !(occ[c] & PLAZA) && !nearCore(x, z, 5) && dist([x, z], Mc) > Rm + 2)) {
      backs.push(run); const mine = new Set(run.map((st) => st.c));
      for (const end of [run[0].c, run[run.length - 1].c]) { let best = -1, bd = 22; for (const [k2, nd] of GNodes) { if (nd.link != null || nd.level !== 2 || mine.has(+k2.slice(1))) continue; const d = Math.hypot(nd.x - cxOf(end), nd.z - czOf(end)); if (d < bd) { bd = d; best = +k2.slice(1); } } if (best >= 0 && bd > 1.5) road(end, best, { district: 'harbour', kind: 'back street' }); }
    }
  }
  district('harbour', 'the harbour town', QS[Math.floor(QS.length / 2)], ['fishing', 'boats', 'market', 'crafts', 'smithing', 'baking', 'brewing', 'carpentry']);
  district('market', 'the market square', Mc, ['market', 'baking', 'crafts', 'gathering', 'water']);
  // jetties out into the bay from the quay wall
  const jetties = []; { let lastU = -99, acc = 0; const wl = wall.map((p, i) => { if (i) acc += dist(p, wall[i - 1]); return acc; });
    for (let i = 3; i < wall.length - 3 && jetties.length < 5; i++) { const u = wl[i]; if (u - lastU < 11 + L() * 4 || u < 6) continue; const p = wall[i], [nx, nz, tx, tz] = inland(i, wall); const ox = -nx, oz = -nz; let Lj = 9 + L() * 6, ok = false;
      for (; Lj >= 7 && !ok; Lj -= 1) { ok = true; for (let t = 1.5; t <= Lj + 3 && ok; t += 0.5) for (const lat of [-2.6, 0, 2.6]) if (levelAt(p[0] + ox * t + tx * lat, p[1] + oz * t + tz * lat) !== 0) { ok = false; break; } }
      if (!ok) continue; Lj += 1; lastU = u; const ry = Math.atan2(ox, oz), q = QSpts.reduce((b2, c) => (dist(c, p) < dist(b2, p) ? c : b2), QSpts[0]);
      decks.push({ x: p[0] + ox * (Lj / 2 - 0.35), z: p[1] + oz * (Lj / 2 - 0.35), hw: 1.3, hl: Lj / 2 + 0.35, ry, top: Y.meadow + 0.03, kind: 'jetty' });
      const pts = [[q[0], Y.meadow, q[1]], [p[0] - ox * 0.6, Y.meadow, p[1] - oz * 0.6], [p[0] + ox * (Lj * 0.5), Y.meadow + 0.03, p[1] + oz * (Lj * 0.5)], [p[0] + ox * (Lj - 0.9), Y.meadow + 0.03, p[1] + oz * (Lj - 0.9)]];
      jetties.push(addLink('jetty', pts, 2.6, { cell: cellOf(...q), level: 2 }, null, { district: 'harbour', base: p, out: [ox, oz], length: Lj, along: [tx, tz] })); } }
  if (jetties.length < 2) fail('harbour has too few jetties');
  // ---- the green, beside the old village
  let thG = sig(PSI.green), Gc = null; for (const [dps, dr] of [[0, 16], [8, 18], [0, 21], [14, 18], [8, 24], [20, 20], [-4, 18], [14, 26]]) { if (Gc) break; thG = sig(PSI.green - dps * DEG); const c = snap(polar(rcore(thG) + dr, thG)); let ok = true; for (let a = 0; a < 16 && ok; a++) { const cc = cellOf(...polar(11, (a * TAU) / 16, c)); if (cc < 0 || lev[cc] !== 2 || occ[cc] & (EDGE | NOROAD | BUILD)) { ok = false; (SNAP.gw = SNAP.gw || []).push([dr, a, lev[cc], occ[cc]]); } } if (ok) { Gc = c; break; } }
  SNAP.thG = thG; SNAP.rc = rcore(thG); if (!Gc) fail('no room for the green'); const greenR = 7.5; street(Array.from({ length: 19 }, (_, i) => polar(greenR, (i * TAU) / 18, Gc)), { district: 'green', kind: 'ring' }, 2, 10) || fail('green ring'); mark(...Gc, 5.5, RESV, 2);
  district('green', 'the village green', Gc, ['gathering', 'washing', 'herding']);
  // ---- trunk roads from the old crossroads out to every district
  mustRoad(CROSS, qsCells[0].c, { district: 'harbour', kind: 'trunk' }); mustRoad(CROSS, near(polar(ringR, 0, Mc), 2, 4), { district: 'market', kind: 'trunk' });
  mustRoad(CROSS, near(polar(greenR, Math.atan2(-Gc[0], -Gc[1]), Gc), 2, 4), { district: 'green', kind: 'trunk' });
  // the cove: a road to the top of the paths down, and on the sand from one to the other
  const coveTop = coveRamps[0].a.cell, ctp = [cxOf(coveTop), czOf(coveTop)]; mustRoad(near(polar(greenR, Math.atan2(ctp[0] - Gc[0], ctp[1] - Gc[1]), Gc), 2, 4), coveTop, { district: 'cove', kind: 'trunk' });
  for (const cr of coveRamps) cross(cr);
  if (coveRamps[1]) { road(coveRamps[0].a.cell, coveRamps[1].a.cell, { district: 'cove', kind: 'lane' }); road(coveRamps[0].b.cell, coveRamps[1].b.cell, { district: 'cove', kind: 'beach' }); }
  district('cove', 'the cove', polar(rOut(thC) + 5, thC), ['fishing', 'boats', 'crafts', 'weaving']);
  // the fields: a farmyard on the meadow below the terraces, a track up through every tier
  const fy = near(polar(Math.max(rcore(thF) + 14, dist([0, 0], cF) - rf1 - 9), thF), 2, 10); if (fy < 0) fail('no farmyard');
  mustRoad(CROSS, fy, { district: 'fields', kind: 'trunk' }); mustRoad(fy, rF1.a.cell, { district: 'fields', kind: 'track' }); cross(rF1); cross(rF2); if (rF3) cross(rF3); mustRoad(rF1.b.cell, rF2.a.cell, { district: 'fields', kind: 'track' }); if (rF3) mustRoad(rF2.b.cell, rF3.a.cell, { district: 'fields', kind: 'track' });
  const towardLanding = (T, l) => { const c = LV[T].poly.c, e = [cxOf(l.b.cell), czOf(l.b.cell)], d = dist(c, e) || 1; return [(e[0] - c[0]) / d, (e[1] - c[1]) / d]; };
  const dF3 = towardLanding(F3, topF), F3c = near([LV[F3].poly.c[0] + dF3[0] * 4, LV[F3].poly.c[1] + dF3[1] * 4], F3, 3); if (F3c < 0) fail('fields top'); mustRoad(topF.b.cell, F3c, { district: 'fields', kind: 'track' });
  district('fields', 'the terraced fields', [cxOf(fy), czOf(fy)], ['farming', 'herding', 'milling', 'baking']);
  // the orchard and woods
  const thO = sig(PSI.orchard), Oc = near(polar(rOut(thO) - 30, thO), 2, 10); if (Oc < 0) fail('no orchard');
  mustRoad(CROSS, Oc, { district: 'orchard', kind: 'trunk' }); district('orchard', 'the orchard', [cxOf(Oc), czOf(Oc)], ['orchard', 'farming', 'woodcutting', 'carpentry', 'crafts']);
  // the headland: up both tiers to the top
  const hy = rH1.a.cell;
  const nearestHub = (c) => [Oc, fy, qsEnd, CROSS].sort((a, b) => Math.hypot(cxOf(a) - cxOf(c), czOf(a) - czOf(c)) - Math.hypot(cxOf(b) - cxOf(c), czOf(b) - czOf(c)));
  { let ok = false; for (const h of nearestHub(hy)) if (road(h, hy, { district: 'headland', kind: 'trunk' })) { ok = true; break; } if (!ok) fail('no road to the headland'); }
  cross(rH1); if (rH2) cross(rH2);
  if (rH2) mustRoad(rH1.b.cell, rH2.a.cell, { district: 'headland', kind: 'track' }); const dH2 = towardLanding(H2, topH), H2c = near([LV[H2].poly.c[0] + dH2[0] * 4.5, LV[H2].poly.c[1] + dH2[1] * 4.5], H2, 3); if (H2c < 0) fail('headland top'); mustRoad(topH.b.cell, H2c, { district: 'headland', kind: 'track' });
  district('headland', 'the headland', [cxOf(H2c), czOf(H2c)], ['lookout', 'herding']);
  // the islet: to the bridge from the nearest road, and over it
  { let ok = false; for (const h of nearestHub(bridge.a.cell)) if (road(h, bridge.a.cell, { district: 'islet', kind: 'trunk' })) { ok = true; break; } if (!ok) fail('no road to the bridge'); }
  cross(bridge); const Ic = near(CI, 2, 5); mustRoad(bridge.b.cell, Ic, { district: 'islet', kind: 'lane' }); district('islet', 'the islet', CI, ['lookout', 'fishing', 'crafts']);
  // a ring road between the outer districts, so not every walk goes back through the village
  road(Oc, fy, { district: 'fields', kind: 'ring road' }); road(qsEnd, nearestHub(qsEnd).find((c) => c !== qsEnd && c !== CROSS), { district: 'harbour', kind: 'ring road' });
  district('core', 'the old village', [0, 5], ['gathering', 'keeping', 'fishing', 'lookout', 'carpentry']);
  // jetties end in the water: their decks join the graph from the road at their foot
  for (const l of links) if (!l.b) { let prev = 'c' + l.a.cell; if (!GNodes.has(prev)) { const r = road(nearestRoadCell(l.a.cell), l.a.cell, { district: l.district, kind: 'jetty foot' }); if (!r) fail('jetty foot off the road'); } for (let kk = 1; kk < l.pts.length; kk++) { const q = l.pts[kk], nd = node(`L${l.id}:${kk}`, q[0], q[2], { link: l.id, y: q[1] }); join(prev, nd.key); prev = nd.key; } }
  function nearestRoadCell(c) { let best = -1, bd = 1e9; for (const [k2, nd] of GNodes) { if (nd.link != null || nd.level !== lev[c]) continue; const d = Math.hypot(nd.x - cxOf(c), nd.z - czOf(c)); if (d < bd) { bd = d; best = +k2.slice(1); } } return best; }

  // ================= the graph: string-pulled, then the road bands marked so nothing is built on them
  const keep = new Set([...linkEnd].map((c) => 'c' + c)); for (const c of [CROSS, qsEnd, fy, Oc, F3c, H2c, Ic, cellOf(0, 15)]) keep.add('c' + c);
  const clearCells = (a, b, level, flags) => { const l = dist(a, b), n = Math.max(1, Math.ceil(l / 0.35)); for (let i = 0; i <= n; i++) { const c = cellOf(mix(a[0], b[0], i / n), mix(a[1], b[1], i / n)); if (c < 0 || lev[c] !== level || (occ[c] & flags && !linkEnd.has(c))) return false; } return true; };
  const P2 = new Map(), A2 = new Map(), n2 = (nd) => { if (!P2.has(nd.key)) { P2.set(nd.key, { ...nd }); A2.set(nd.key, new Set()); } return nd.key; }, j2 = (a, b) => { if (a !== b) { A2.get(a).add(b); A2.get(b).add(a); } };
  const fixed = (k2) => GAdj.get(k2).size !== 2 || keep.has(k2) || GNodes.get(k2).link != null;
  const done = new Set(), chains = [];
  for (const [k2] of GNodes) if (fixed(k2)) for (const nb of GAdj.get(k2)) { const ek = k2 < nb ? k2 + '|' + nb : nb + '|' + k2; if (done.has(ek)) continue; const ch = [k2]; let prev = k2, cur = nb; done.add(ek); while (!fixed(cur)) { ch.push(cur); const nx = [...GAdj.get(cur)].find((q) => q !== prev); const e2 = cur < nx ? cur + '|' + nx : nx + '|' + cur; done.add(e2); prev = cur; cur = nx; } ch.push(cur); chains.push(ch); }
  // a closed ring with no fixed node: fix its first cell and walk it
  for (const [k2] of GNodes) { if (fixed(k2)) continue; const nb = [...GAdj.get(k2)]; const ek = k2 < nb[0] ? k2 + '|' + nb[0] : nb[0] + '|' + k2; if (done.has(ek)) continue; keep.add(k2); const ch = [k2]; let prev = k2, cur = nb[0]; done.add(ek); while (cur !== k2) { ch.push(cur); const nx = [...GAdj.get(cur)].find((q) => q !== prev); done.add(cur < nx ? cur + '|' + nx : nx + '|' + cur); prev = cur; cur = nx; } ch.push(k2); chains.push(ch); }
  const pulled = [];
  for (const ch of chains) {
    const N0 = ch.map((k2) => GNodes.get(k2)), linkEdge = N0.length === 2 && (N0[0].link != null || N0[1].link != null);
    if (linkEdge || N0.some((q) => q.link != null)) { for (let i = 1; i < N0.length; i++) j2(n2(N0[i - 1]), n2(N0[i])); continue; }
    const level = N0[0].level, out = [N0[0]]; let i = 0;
    while (i < N0.length - 1) { let j = i + 1; for (let k3 = N0.length - 1; k3 > i + 1; k3--) { if (dist([N0[i].x, N0[i].z], [N0[k3].x, N0[k3].z]) <= 10 && clearCells([N0[i].x, N0[i].z], [N0[k3].x, N0[k3].z], level, NO_ROAD & ~PROP) && clearObstacles([N0[i].x, N0[i].z], [N0[k3].x, N0[k3].z], 0.4)) { j = k3; break; } } out.push(N0[j]); i = j; }
    for (let q = 1; q < out.length; q++) j2(n2(out[q - 1]), n2(out[q])); pulled.push({ pts: out.map((q) => [q.x, q.z]), level, authored: N0.every((q) => authoredKeys.has(q.key)) });
  }
  // road bands: 1.3 m either side of every pulled road, a little wider on the quay
  for (const r of pulled) for (let i = 1; i < r.pts.length; i++) { const a = r.pts[i - 1], b = r.pts[i], l = dist(a, b); for (let t = 0; t <= l; t += 0.5) mark(mix(a[0], b[0], t / l), mix(a[1], b[1], t / l), 1.35, ROAD, r.level); }
  for (const l of links) for (let i = 1; i < l.pts.length; i++) { const a = l.pts[i - 1], b = l.pts[i], len = Math.hypot(b[0] - a[0], b[2] - a[2]); for (let t = 0; t <= len; t += 0.5) mark(mix(a[0], b[0], t / len), mix(a[2], b[2], t / len), l.w / 2 + 0.4, ROAD); }

  // node ids and a bucket index for attaching
  const NODES = [], idOf = new Map(); for (const [k2, nd] of P2) { idOf.set(k2, NODES.length); NODES.push({ id: NODES.length, x: nd.x, z: nd.z, y: nd.y, level: nd.level ?? null, link: nd.link ?? null }); }
  const EDGES = new Set(); for (const [k2, adj] of A2) for (const b2 of adj) { const a = idOf.get(k2), b = idOf.get(b2); if (a < b) EDGES.add(a * 100000 + b); }
  const BK = 8, bucket = new Map(), bkey = (x, z) => Math.floor(x / BK) + ',' + Math.floor(z / BK);
  const indexEdge = (a, b) => { const A = NODES[a], Bn = NODES[b], l = Math.hypot(Bn.x - A.x, Bn.z - A.z); for (let t = 0; t <= l + 0.01; t += 2) { const k3 = bkey(mix(A.x, Bn.x, t / (l || 1)), mix(A.z, Bn.z, t / (l || 1))); if (!bucket.has(k3)) bucket.set(k3, new Set()); bucket.get(k3).add(a * 100000 + b); } };
  for (const e of EDGES) indexEdge(Math.floor(e / 100000), e % 100000);
  const addNode = (x, z, extra = {}) => { const nd = { id: NODES.length, x, z, y: null, level: null, link: null, ...extra }; NODES.push(nd); return nd.id; };
  const addEdge = (a, b) => { if (a === b) return; const e = Math.min(a, b) * 100000 + Math.max(a, b); if (!EDGES.has(e)) { EDGES.add(e); indexEdge(Math.min(a, b), Math.max(a, b)); } };
  /** Join a standing point to the nearest road it can walk straight to: the road is split there. Returns the new node, or -1. */
  function attach(p, level, kind, maxD = 14, flags = EDGE | BUILD | PROP | NOROAD | RESV) {
    const cands = []; const r = Math.ceil(maxD / BK); const bx = Math.floor(p[0] / BK), bz = Math.floor(p[1] / BK);
    for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) for (const e of bucket.get(bx + a + ',' + (bz + b)) || []) { if (!EDGES.has(e)) continue; const A = NODES[Math.floor(e / 100000)], Bn = NODES[e % 100000]; if (A.link != null && Bn.link != null) continue; if ((A.level ?? level) !== level && (Bn.level ?? level) !== level) continue; const ex = Bn.x - A.x, ez = Bn.z - A.z, l2 = ex * ex + ez * ez || 1, t = clamp(((p[0] - A.x) * ex + (p[1] - A.z) * ez) / l2, 0, 1), q = [A.x + ex * t, A.z + ez * t], d = dist(p, q); if (d <= maxD) cands.push({ e, A, Bn, t, q, d }); }
    cands.sort((a, b) => a.d - b.d);
    for (const c of cands.slice(0, 10)) {
      if (levelAt(...c.q) !== level) continue; if (!clearCells(p, c.q, level, flags)) continue; if (!clearObstacles(p, c.q, 0.35)) continue;
      let at; if (c.t < 0.05 || dist(c.q, [c.A.x, c.A.z]) < 0.6) at = c.A.id; else if (c.t > 0.95 || dist(c.q, [c.Bn.x, c.Bn.z]) < 0.6) at = c.Bn.id; else { at = addNode(c.q[0], c.q[1], { level }); EDGES.delete(c.e); addEdge(c.A.id, at); addEdge(at, c.Bn.id); }
      const me = addNode(p[0], p[1], { level, kind }); addEdge(me, at); const l = dist(p, c.q); for (let t = 0; t <= l; t += 0.5) mark(mix(p[0], c.q[0], t / (l || 1)), mix(p[1], c.q[1], t / (l || 1)), 0.6, ROAD, level); return me;
    }
    return -1;
  }

  // ================= buildings along the roads
  const buildings = [], homes = [], places = [], props = [];
  const palette = makePalette(B);
  const pickW = (list) => { const t = list.reduce((a, [, w]) => a + w, 0); let r = B() * t; for (const [v, w] of list) if ((r -= w) <= 0) return v; return list[0][0]; };
  const fitBox = (cx, cz, w, d, ry, level, pad = 0.45) => { const R = Math.hypot(w, d) / 2 + pad + 1, c = Math.cos(ry), sn = Math.sin(ry); for (let b = Math.floor(cz - R); b <= Math.ceil(cz + R); b++) for (let a = Math.floor(cx - R); a <= Math.ceil(cx + R); a++) { const dx = a - cx, dz = b - cz, lx = dx * c - dz * sn, lz = dx * sn + dz * c; if (Math.abs(lx) > w / 2 + pad || Math.abs(lz) > d / 2 + pad) continue; const cc = cellOf(a, b); if (cc < 0 || lev[cc] !== level || occ[cc] & NO_BUILD) { const F = (SNAP.fitWhy = SNAP.fitWhy || {}), k = cc < 0 ? 'out' : lev[cc] !== level ? 'lev' + lev[cc] : 'occ' + (occ[cc] & NO_BUILD); F[k] = (F[k] || 0) + 1; return false; } } return true; };
  const local = (b, lx, lz) => { const c = Math.cos(b.ry), sn = Math.sin(b.ry); return [b.x + lx * c + lz * sn, b.z - lx * sn + lz * c]; };
  /** Put a building with its front (+z) facing the way ry says; its doors become homes (and its trade a workplace) if each door can be joined to a road. */
  function build(type, cx, cz, ry, level, dist2, extra = {}) {
    const T0 = BUILDINGS[type]; const W = (SNAP.build = SNAP.build || { fit: 0, attach: 0, ok: 0 }); if (!fitBox(cx, cz, T0.w, T0.d, ry, level)) { W.fit++; return null; }
    const y = LV[level].y, b = { id: buildings.length, type, x: cx, y, z: cz, ry, w: T0.w, d: T0.d, district: dist2, look: lookFor(type, palette, B), doors: [], ...extra };
    const o = obb(cx, cz, T0.w, T0.d, ry); obstacles.push({ ...o, what: type, building: b.id }); blockBox(o, BUILD, 0.3);
    const stands = T0.doors.map((dx) => ({ dx, door: local(b, dx, T0.d / 2), at: local(b, dx, T0.d / 2 + 0.95) })); const nodes = [];
    for (const st of stands) { const nd = attach(st.at, level, 'door', 9); if (nd < 0) { W.attach++; obstacles.pop(); unblockBox(o); return null; } nodes.push(nd); }
    if (!T0.doors.length) { const at = local(b, 0, T0.d / 2 + 1.2), nd = attach(at, level, 'door', 9); if (nd < 0) { obstacles.pop(); unblockBox(o); return null; } nodes.push(nd); stands.push({ dx: 0, door: local(b, 0, T0.d / 2), at }); }
    buildings.push(b); W.ok++;
    stands.forEach((st, i) => { if (T0.home && T0.doors.length) { const h = { id: homes.length, building: b.id, door: i, x: st.at[0], y, z: st.at[1], ry: b.ry + Math.PI, doorAt: st.door, district: dist2, node: nodes[i] }; homes.push(h); b.doors.push(h.id); } });
    if (T0.work) workplace(`${type}${b.id}`, labelFor(type, dist2), stands[0].at, b.ry + Math.PI, 'work', dist2, T0.work, nodes[0], level, { building: b.id, capacity: Math.max(2, Math.round(T0.w / 2)) });
    return b;
  }
  const unblockBox = (o) => { const R = Math.hypot(o.hw, o.hd) + 2, c = Math.cos(o.ry), sn = Math.sin(o.ry); for (let b = Math.floor(o.z - R); b <= Math.ceil(o.z + R); b++) for (let a = Math.floor(o.x - R); a <= Math.ceil(o.x + R); a++) { const dx = a - o.x, dz = b - o.z, lx = dx * c - dz * sn, lz = dx * sn + dz * c; if (Math.abs(lx) <= o.hw + 0.3 && Math.abs(lz) <= o.hd + 0.3) { const cc = cellOf(a, b); if (cc >= 0) occ[cc] &= ~BUILD; } } };
  /** Buildings along one side of a road: front to the road, a yard's width back from it, gaps between. */
  function frontage(pts, side, mixList, dist2, level = 2, o = {}) {
    const total = pts.reduce((t, p, i) => t + (i ? dist(p, pts[i - 1]) : 0), 0); let u = o.start ?? 2.5 + B() * 2, made = 0;
    const at = (v) => { let acc = 0; for (let i = 1; i < pts.length; i++) { const l = dist(pts[i - 1], pts[i]); if (acc + l >= v) { const t = (v - acc) / l; return [[mix(pts[i - 1][0], pts[i][0], t), mix(pts[i - 1][1], pts[i][1], t)], [(pts[i][0] - pts[i - 1][0]) / l, (pts[i][1] - pts[i - 1][1]) / l]]; } acc += l; } return null; };
    while (u < total - 2 && (o.max == null || made < o.max) && homes.length < o.cap) {
      const type = typeof mixList === 'string' ? mixList : pickW(mixList), T0 = BUILDINGS[type], here = at(u + T0.w / 2); if (!here) break;
      const [[px, pz], [tx, tz]] = here, nx = -tz * side, nz = tx * side, back = 1.35 + (o.yard ?? 1.5) + T0.d / 2, cx = px + nx * back, cz = pz + nz * back, ry = Math.atan2(-nx, -nz);
      if (build(type, cx, cz, ry, level, dist2)) { made++; u += T0.w + (o.gap ?? 0.8) + B() * (o.spread ?? 1.6); } else u += 1.5;
    }
    return made;
  }
  function workplace(id, label, at, ry, kind, dist2, trades, nodeId, level, extra = {}) {
    const spots = []; const cap = extra.capacity || 3; const y = levelY(at[0], at[1]);
    for (let i = 0; i < cap * 3 && spots.length < cap; i++) { const a = ry + Math.PI + (i % 6 - 2.5) * 0.55, r = 0.4 + Math.floor(i / 6) * 0.9 + (i % 2) * 0.3, p = [at[0] + Math.sin(a) * r, at[1] + Math.cos(a) * r]; const h = surface(...p); if (h == null || Math.abs(h - y) > 0.3 || obstacles.some((ob) => hitObstacle(ob, p[0], p[1], 0.3)) || !clearObstacles(at, p, 0.2)) continue; if (spots.some((q) => Math.hypot(q[0] - p[0], q[2] - p[1]) < 0.75)) continue; spots.push([+p[0].toFixed(2), +h.toFixed(3), +p[1].toFixed(2), +(Math.atan2(at[0] - p[0], at[1] - p[1]) || ry).toFixed(3)]); }
    if (!spots.length) spots.push([+at[0].toFixed(2), +y.toFixed(3), +at[1].toFixed(2), +ry.toFixed(3)]);
    const pl = { id, label, at: [+at[0].toFixed(2), +at[1].toFixed(2)], y, ry: +ry.toFixed(3), kind, district: dist2, trades, capacity: spots.length, spots, node: nodeId, ...extra }; places.push(pl); return pl;
  }
  const levelY = (x, z) => surface(x, z) ?? Y.meadow;
  const surface = (x, z) => { const l = levelAt(x, z); let y = LV[l].y; const c = causewayAt(x, z); if (c != null && (y == null || c > y)) y = c; const d = deckAt(x, z); if (d != null && (y == null || d > y)) y = d; return y; };
  const placeAt = (id, label, p, ry, kind, dist2, trades, level, extra = {}, maxD = 14) => { const nd = attach(p, level, kind, maxD); if (nd < 0) return null; return workplace(id, label, p, ry, kind, dist2, trades, nd, level, extra); };
  const cap = 190 + Math.floor(B() * 55);

  // the old village's homes and places, as they are
  for (const [x, , z, ry, sc] of CORE.houses) { const door = [x + Math.sin(ry) * 1.91 * sc, z + Math.cos(ry) * 1.91 * sc], st = [x + Math.sin(ry) * (2.75 * sc + 1.0), z + Math.cos(ry) * (2.75 * sc + 1.0)], nd = attach(st, 2, 'door', 12); if (nd < 0) fail('core house unreachable'); const b = { id: buildings.length, type: 'core', x, y: Y.meadow, z, ry, w: 4.1 * sc, d: 3.8 * sc, district: 'core', authored: true, doors: [] }; buildings.push(b); const h = { id: homes.length, building: b.id, door: 0, x: st[0], y: Y.meadow, z: st[1], ry: ry + Math.PI, doorAt: door, district: 'core', node: nd }; homes.push(h); b.doors.push(h.id); }
  for (const [id, label, at, ry, kind, trades] of CORE.places) { const level = id === 'lookout' || id === 'hilltop' ? 3 : 2, nd = id === 'jetty' ? idOf.get(`L${coreJetty.id}:2`) : attach(at, level, kind, 12); if (nd == null || nd < 0) fail('core place unreachable: ' + id); workplace(id, label, at, ry, kind, 'core', trades, nd, level, { capacity: 4, core: true }); }

  // harbour: houses along the land side of the quay, both sides of each lane, and the back streets; shops face the square
  const side = (pts) => { const a = pts[0], b = pts[pts.length - 1], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], tl = dist(a, b) || 1, nx = -(b[1] - a[1]) / tl, nz = (b[0] - a[0]) / tl; return levelAt(m[0] + nx * 6, m[1] + nz * 6) === 2 && !(levelAt(m[0] - nx * 6, m[1] - nz * 6) === 2) ? 1 : levelAt(m[0] - nx * 6, m[1] - nz * 6) === 2 && levelAt(m[0] + nx * 6, m[1] + nz * 6) !== 2 ? -1 : 0; };
  const qSide = side(QSpts) || 1;
  const special = ['bakery', 'smithy', 'inn', 'shop', 'shop', 'workshop'];
  { const Lq = QS; let u = 3; const total = Lq.reduce((t, p, i) => t + (i ? dist(p, Lq[i - 1]) : 0), 0); for (const sp of special.slice(0, 3)) { frontage(Lq, qSide, sp, 'harbour', 2, { start: u + B() * 6, max: 1, cap }); u += total / 4; } frontage(Lq, qSide, HOME_MIX.town, 'harbour', 2, { cap, gap: 0.4, spread: 1.2 }); }
  for (const l of lanes) for (const sd of [1, -1]) frontage(l.pts, sd, l.high ? [['shop', 3], ['tall', 1], ['row2', 1]] : HOME_MIX.town, l.high ? 'market' : 'harbour', 2, { cap, gap: 0.3, spread: 1.0, start: 6 });
  for (const r of backs) { const pts = r.map((st) => [cxOf(st.c), czOf(st.c)]); for (const sd of [1, -1]) frontage(smoothPts(pts), sd, HOME_MIX.town, 'harbour', 2, { cap, gap: 0.4, spread: 1.0, start: 3 }); }
  // round the square: shops looking in
  { let made = 0; for (let a0 = B() * TAU, i = 0; i < 14 && made < 6; i++) { const a = a0 + (i * TAU) / 14, type = made % 3 === 2 ? 'bakery' : 'shop', T0 = BUILDINGS[type], r = Rm + 1.4 + T0.d / 2, c = polar(r, a, Mc); if (build(type, c[0], c[1], a + Math.PI, 2, 'market')) made++; } }
  // ---- the market square: stalls round a well, people on the ring
  const stallN = 4 + Math.floor(B() * 3), stallR = Rm * 0.42; for (let i = 0; i < stallN; i++) { const a = (i * TAU) / stallN + 0.3, c = polar(stallR, a, Mc), ry = a, trades = [['market', 'baking'], ['market', 'fishing'], ['market', 'farming'], ['market', 'crafts'], ['market', 'weaving'], ['market', 'orchard']][i % 6]; props.push({ t: 'stall', x: c[0], y: Y.meadow, z: c[1], ry, s: 1, v: Math.floor(B() * 6) }); obstacles.push({ ...obb(c[0], c[1], 2.4, 1.5, ry, 0.05), what: 'stall' }); const front = polar(stallR + 1.9, a, Mc); placeAt(`stall${i}`, `the ${['bread', 'fish', 'vegetable', 'pottery', 'cloth', 'fruit'][i % 6]} stall`, front, a + Math.PI, 'work', 'market', trades, 2, { capacity: 3 }, 6); }
  props.push({ t: 'well', x: Mc[0], y: Y.meadow, z: Mc[1], ry: B() * TAU, s: 1.1, v: 0 }); obstacles.push({ kind: 'circle', x: Mc[0], z: Mc[1], r: 1.3, what: 'well' });
  { const sp = Array.from({ length: 10 }, (_, i) => polar(ringR, (i * TAU) / 10, Mc)); const nd = attach(sp[0], 2, 'gathering', 6); places.push({ id: 'square', label: 'the market square', at: [+Mc[0].toFixed(2), +Mc[1].toFixed(2)], y: Y.meadow, ry: 0, kind: 'gathering', district: 'market', trades: ['gathering', 'market'], capacity: 40, spots: sp.map((p, i) => [+p[0].toFixed(2), Y.meadow, +p[1].toFixed(2), +((i * TAU) / 10 + Math.PI).toFixed(3)]), node: nd, radius: Rm }); }
  // ---- the quay: fish stalls, net racks, crates and bollards on the apron; each jetty a workplace
  { const nd0 = attach(QSpts[Math.floor(QSpts.length / 2)], 2, 'gathering', 4); const sp = QSpts.filter((_, i) => i % 4 === 2).slice(0, 16); places.push({ id: 'quay', label: 'the quay', at: QSpts[Math.floor(QSpts.length / 2)], y: Y.meadow, ry: 0, kind: 'gathering', district: 'harbour', trades: ['gathering', 'fishing', 'boats', 'market'], capacity: sp.length * 3, spots: sp.map((p) => [p[0], Y.meadow, p[1], 0]), node: nd0 }); }
  jetties.forEach((j, i) => { const end = j.pts[3], nid = idOf.get(`L${j.id}:3`) ?? null; const pl = workplace(`jetty${i + 1}`, `jetty ${i + 1}`, [end[0], end[2]], Math.atan2(j.out[0], j.out[1]), 'work', 'harbour', ['fishing', 'boats'], nid, 2, { capacity: 4 }); pl.spots = [0.2, 0.45, 0.7, 0.92].map((t) => { const p = [j.base[0] + j.out[0] * j.length * t + j.along[0] * 0.6 * (t < 0.5 ? 1 : -1), j.base[1] + j.out[1] * j.length * t + j.along[1] * 0.6 * (t < 0.5 ? 1 : -1)]; return [+p[0].toFixed(2), Y.meadow + 0.03, +p[1].toFixed(2), +Math.atan2(j.along[0], j.along[1]).toFixed(3)]; }); for (const sd of [1, -1]) if (B() < 0.8) props.push({ t: ['rowboat', 'skiff', 'sailboat', 'fishingboat'][Math.floor(B() * 4)], x: j.base[0] + j.out[0] * j.length * (0.45 + B() * 0.3) + j.along[0] * sd * 3.1, y: 0, z: j.base[1] + j.out[1] * j.length * (0.45 + B() * 0.3) + j.along[1] * sd * 3.1, ry: Math.atan2(j.out[0], j.out[1]) + (B() - 0.5) * 0.3, s: 1, v: Math.floor(B() * 6) }); });
  // ---- the green: cottages round it, a big tree in the middle
  props.push({ t: 'tree', x: Gc[0], y: Y.meadow, z: Gc[1], ry: B() * TAU, s: 1.55, v: 0 }); obstacles.push({ kind: 'circle', x: Gc[0], z: Gc[1], r: 0.6, what: 'tree' });
  { let made = 0; for (let a0 = B() * TAU, i = 0; i < 16 && made < 7; i++) { const a = a0 + (i * TAU) / 16, type = pickW(HOME_MIX.village), T0 = BUILDINGS[type], c = polar(greenR + 1.35 + 1.1 + T0.d / 2, a, Gc); if (build(type, c[0], c[1], a + Math.PI, 2, 'green')) made++; }
    const sp = Array.from({ length: 10 }, (_, i) => polar(greenR - 2.2, (i * TAU) / 10, Gc)); places.push({ id: 'green', label: 'the village green', at: Gc, y: Y.meadow, ry: 0, kind: 'gathering', district: 'green', trades: ['gathering', 'herding'], capacity: 30, spots: sp.map((p, i) => [+p[0].toFixed(2), Y.meadow, +p[1].toFixed(2), +((i * TAU) / 10 + Math.PI).toFixed(3)]), node: attach(polar(greenR, 0.4, Gc), 2, 'gathering', 3), radius: greenR }); }
  // ---- the fields: crop plots on every tier, a windmill on the top one, a farmyard with a barn below
  const plots = [];
  { const P = LV[F3].poly, c = [P.c[0] - dF3[0] * 1.2, P.c[1] - dF3[1] * 1.2]; if (fitBox(c[0], c[1], 4.4, 4.4, 0, F3, 0.2)) { const ry = B() * TAU; props.push({ t: 'windmill', x: c[0], y: LV[F3].y, z: c[1], ry, s: 1.15, v: Math.floor(B() * 4) }); const o = { kind: 'circle', x: c[0], z: c[1], r: 2.3, what: 'windmill' }; obstacles.push(o); mark(c[0], c[1], 2.9, BUILD, F3); placeAt('windmill', 'the windmill', polar(3.3, ry, c), ry + Math.PI, 'work', 'fields', ['milling', 'baking', 'farming'], F3, { capacity: 3 }, 10); } }
  const tiers = [...new Set([F1, F2, F3])];
  for (let ti = 0; ti < tiers.length; ti++) {
    const T = tiers[ti], P = LV[T].poly, c = P.c; let a = B() * TAU; const a1 = a + TAU;
    while (a < a1) {
      let r0 = null, r1 = null; for (let r = 0; r < 40; r += 0.5) { const q = polar(r, a, c); if (levelAt(...q) === T) { if (r0 == null) r0 = r; r1 = r; } else if (r0 != null) break; }
      if (r0 == null || r1 - r0 < 6.5) { a += 0.15; continue; }
      const d = Math.min(7.5, r1 - r0 - 3.4), rm = (r0 + r1) / 2, w = 6 + B() * 5, pc = polar(rm, a, c), ry = a;
      if (!fitBox(pc[0], pc[1], w, d, ry, T, 0.3)) { a += 0.12; continue; }
      blockBox(obb(pc[0], pc[1], w, d, ry), RESV, 0.2); const crop = Math.floor(B() * 4); plots.push({ x: pc[0], z: pc[1], w, d, ry, y: LV[T].y, crop, level: T });
      const label = `the ${['wheat', 'cabbage', 'barley', 'flax'][crop]} field`, trades = ['farming', ...(crop === 3 ? ['weaving'] : [])];
      placeAt(`field${plots.length}`, label, local({ x: pc[0], z: pc[1], ry }, 0, -d / 2 - 0.9), ry, 'work', 'fields', trades, T, { capacity: 4 }, 18) || placeAt(`field${plots.length}`, label, local({ x: pc[0], z: pc[1], ry }, 0, d / 2 + 0.9), ry + Math.PI, 'work', 'fields', trades, T, { capacity: 4 }, 18);
      a += (w + 2.6) / rm;
    }
  }
  const fyp = [cxOf(fy), czOf(fy)];
  { const toC = Math.atan2(-fyp[0], -fyp[1]); let barn = null; for (let i = 0; i < 48 && !barn; i++) { const a = toC + Math.PI / 2 + i * 0.5, c = polar(8 + (i % 4) * 2.5, a, fyp); barn = build('barn', c[0], c[1], Math.atan2(fyp[0] - c[0], fyp[1] - c[1]), 2, 'fields'); }
    const trunkF = roadsRaw.find((r) => r.meta.district === 'fields' && r.meta.kind === 'track'); if (trunkF) for (const sd of [1, -1]) frontage(smoothPts(trunkF.raw.filter((q) => !q[2]).map((q) => [q[0], q[1]])), sd, HOME_MIX.farm, 'fields', 2, { cap, max: 2, gap: 4, spread: 6 });
    for (let i = 0; i < 6; i++) { const a = B() * TAU, c = polar(5 + B() * 6, a, fyp); if (fitBox(c[0], c[1], 2.4, 2.4, 0, 2, 0.4)) { props.push({ t: 'haystack', x: c[0], y: Y.meadow, z: c[1], ry: B() * TAU, s: 0.9 + B() * 0.4, v: 0 }); obstacles.push({ kind: 'circle', x: c[0], z: c[1], r: 1.2, what: 'haystack' }); mark(c[0], c[1], 1.6, PROP, 2); } }
    // a pasture beside the farmyard, fenced
    for (let i = 0; i < 10; i++) { const a = B() * TAU, c = polar(14 + B() * 6, a, fyp), ry = B() * TAU, w = 11, d = 8; if (!fitBox(c[0], c[1], w + 1, d + 1, ry, 2, 0.3)) continue; const o = obb(c[0], c[1], w, d, ry); blockBox(o, RESV, 0.2); props.push({ t: 'pasture', x: c[0], y: Y.meadow, z: c[1], ry, s: 1, v: 0, w, d }); const gate = local({ x: c[0], z: c[1], ry }, 0, d / 2 + 1); placeAt('pasture', 'the pasture', gate, ry + Math.PI, 'work', 'fields', ['herding'], 2, { capacity: 3 }, 16); break; } }
  // ---- the headland: a lookout on the top, cottages on the lower tier
  { const p = LV[H2].poly.c, at2 = [p[0] - dH2[0] * 1.6, p[1] - dH2[1] * 1.6]; props.push({ t: 'lighthouse', x: at2[0], y: LV[H2].y, z: at2[1], ry: thH + Math.PI, s: 1.3, v: Math.floor(B() * 3) }); obstacles.push({ kind: 'circle', x: at2[0], z: at2[1], r: 2.4 * 1.3 * 0.95, what: 'lighthouse' }); mark(at2[0], at2[1], 3.6, BUILD, H2);
    placeAt('headlandlookout', 'the headland lookout', [at2[0] + dH2[0] * 4.2, at2[1] + dH2[1] * 4.2], Math.atan2(-dH2[0], -dH2[1]), 'work', 'headland', ['lookout'], H2, { capacity: 3 }, 8);
    const bc = [p[0] + dH[0] * 5.5 - dH2[0] * 1.5, p[1] + dH[1] * 5.5 - dH2[1] * 1.5]; if (levelAt(...bc) === H2) { props.push({ t: 'beacon', x: bc[0], y: LV[H2].y, z: bc[1], ry: 0, s: 1, v: 0 }); obstacles.push({ kind: 'circle', x: bc[0], z: bc[1], r: 0.9, what: 'beacon' }); mark(bc[0], bc[1], 1.4, PROP, H2); }
    const track = roadsRaw.find((r) => r.meta.district === 'headland' && r.meta.kind === 'track'); if (track) for (const sd of [1, -1]) frontage(smoothPts(track.raw.filter((q) => !q[2]).map((q) => [q[0], q[1]])), sd, HOME_MIX.village, 'headland', H1, { cap, max: 2, gap: 2, spread: 3 });
    for (let i = 0; i < 12; i++) { const a = B() * TAU, c2 = polar(B() * 10, a, LV[H1].poly.c), ry = B() * TAU, w = 9, d = 7; if (!fitBox(c2[0], c2[1], w + 1, d + 1, ry, H1, 0.3)) continue; blockBox(obb(c2[0], c2[1], w, d, ry), RESV, 0.2); props.push({ t: 'pasture', x: c2[0], y: LV[H1].y, z: c2[1], ry, s: 1, v: 1, w, d }); placeAt('goats', 'the goat pen', local({ x: c2[0], z: c2[1], ry }, 0, d / 2 + 1), ry + Math.PI, 'work', 'headland', ['herding'], H1, { capacity: 2 }, 16); break; } }
  // ---- the orchard: rows of fruit trees, a woodcutter's yard, a hamlet along the lane
  const Op = [cxOf(Oc), czOf(Oc)]; let orchardRect = null;
  { const ry0 = thO + (B() - 0.5) * 0.6; for (let n = 0; n < 30 && !orchardRect; n++) { const c = polar(4 + B() * 14, B() * TAU, Op), w = 22 + B() * 8, d = 16 + B() * 6; if (fitBox(c[0], c[1], w, d, ry0, 2, 0.4)) { orchardRect = { x: c[0], z: c[1], w, d, ry: ry0 }; blockBox(obb(c[0], c[1], w, d, ry0), RESV, 0.1); } }
    if (orchardRect) { const o = orchardRect; for (let a = -o.w / 2 + 2; a <= o.w / 2 - 2; a += 4.6) for (let b = -o.d / 2 + 2; b <= o.d / 2 - 2; b += 4.6) { const p = local(o, a, b); props.push({ t: 'fruittree', x: p[0], y: Y.meadow, z: p[1], ry: B() * TAU, s: 0.85 + B() * 0.3, v: Math.floor(B() * 3) }); obstacles.push({ kind: 'circle', x: p[0], z: p[1], r: 0.3, what: 'fruit tree' }); } placeAt('orchard', 'the orchard', local(o, 0, o.d / 2 + 1), o.ry + Math.PI, 'work', 'orchard', ['orchard', 'farming'], 2, { capacity: 6 }, 16); }
    const lane = roadsRaw.find((r) => r.meta.district === 'orchard' && r.meta.kind === 'trunk'); if (lane) { const pts = smoothPts(lane.raw.map((q) => [q[0], q[1]])).slice(-40); frontage(pts, 1, 'workshop', 'orchard', 2, { cap, max: 1, start: 2 }) || frontage(pts, -1, 'workshop', 'orchard', 2, { cap, max: 1, start: 2 }); for (const sd of [1, -1]) frontage(pts, sd, [['cottage', 3], ['porch', 2]], 'orchard', 2, { cap, max: 4, gap: 2.5, spread: 4 }); } }
  // ---- the cove: fishing huts and boats on the sand
  { for (const cr of coveRamps) { const bp = [cxOf(cr.b.cell), czOf(cr.b.cell)]; for (let i = 0; i < 6; i++) { const th = thC + (B() - 0.5) * 22 * DEG, r = rOut(th) + 5.6 + B() * 1.2, c = polar(r, th), ry = th + Math.PI; if (dist(c, bp) < 4) continue; if (build('fishhut', c[0], c[1], ry, 1, 'cove')) break; } }
    for (let i = 0; i < 5; i++) { const th = thC + (B() - 0.5) * 26 * DEG, r = rOut(th) + 8.5 + B() * 1.5, c = polar(r, th); if (levelAt(...c) !== 1 || occ[cellOf(...c)] & (ROAD | BUILD)) continue; props.push({ t: 'rowboat', x: c[0], y: Y.beach, z: c[1], ry: th + (B() - 0.5) * 0.8, s: 0.9, v: Math.floor(B() * 6), beached: true }); obstacles.push({ kind: 'circle', x: c[0], z: c[1], r: 1.4, what: 'boat' }); mark(c[0], c[1], 1.8, PROP, 1); }
    const bp = [cxOf(coveRamps[0].b.cell), czOf(coveRamps[0].b.cell)]; places.push({ id: 'cove', label: 'the cove beach', at: bp, y: Y.beach, ry: thC, kind: 'gathering', district: 'cove', trades: ['gathering', 'fishing', 'boats'], capacity: 12, spots: [0, 1, 2, 3, 4, 5].map((i) => { const th = thC + (i - 2.5) * 2.2 * DEG, p = polar(rOut(th) + 5, th); return [+p[0].toFixed(2), Y.beach, +p[1].toFixed(2), +(th + Math.PI).toFixed(3)]; }).filter((q) => levelAt(q[0], q[2]) === 1), node: idOf.get('c' + coveRamps[0].b.cell) ?? attach(bp, 1, 'gathering', 4) });
    const coveRoad = roadsRaw.find((r) => r.meta.district === 'cove' && r.meta.kind === 'trunk'); if (coveRoad) for (const sd of [1, -1]) frontage(smoothPts(coveRoad.raw.map((q) => [q[0], q[1]])).slice(-36), sd, HOME_MIX.village, 'cove', 2, { cap, max: 3, gap: 3, spread: 4 }); }
  // ---- the islet: a beacon, a fishing hut, a couple of cottages
  { const icp = [cxOf(Ic), czOf(Ic)]; props.push({ t: 'beacon', x: icp[0] + dI[0] * 3.5, y: Y.meadow, z: icp[1] + dI[1] * 3.5, ry: 0, s: 1.2, v: 0 }); obstacles.push({ kind: 'circle', x: icp[0] + dI[0] * 3.5, z: icp[1] + dI[1] * 3.5, r: 1.1, what: 'beacon' }); mark(icp[0] + dI[0] * 3.5, icp[1] + dI[1] * 3.5, 1.6, PROP, 2);
    placeAt('isletbeacon', 'the islet beacon', [icp[0] + dI[0] * 1.6, icp[1] + dI[1] * 1.6], thI, 'work', 'islet', ['lookout', 'gathering'], 2, { capacity: 3 }, 6);
    const ir = roadsRaw.find((r) => r.meta.district === 'islet' && r.meta.kind === 'lane'); if (ir) for (const sd of [1, -1]) frontage(smoothPts(ir.raw.map((q) => [q[0], q[1]])), sd, [['cottage', 2], ['fishhut', 1.2], ['porch', 1]], 'islet', 2, { cap, max: 2, gap: 1.5, spread: 2 }); }
  // ---- hamlets: a small grid of lanes wherever a wide stretch of meadow is still empty, each joined to the nearest road
  const BLOCK = BUILD | RESV | PLAZA | EDGE | NOROAD | PROP | OLD;
  const openness = (x, z, r) => { let n = 0, f = 0; for (let b = -r; b <= r; b += 2) for (let a = -r; a <= r; a += 2) { if (a * a + b * b > r * r) continue; n++; const c = cellOf(x + a, z + b); if (c >= 0 && lev[c] === 2 && !(occ[c] & BLOCK)) f += occ[c] & ROAD ? 0.6 : 1; } return f / n; };
  const edgeClear = (a, b) => { const l = dist(a, b); for (let t = 0; t <= l; t += 0.5) { const x = mix(a[0], b[0], t / l), z = mix(a[1], b[1], t / l), c = cellOf(x, z); if (c < 0 || lev[c] !== 2 || occ[c] & BLOCK) return false; } return clearObstacles(a, b, 0.5); };
  function hamlet(c, ang, district) {
    const S = 14.5 + B() * 1.5, Lh = 18 + B() * 8, u = [Math.sin(ang), Math.cos(ang)], v = [u[1], -u[0]], at = (i, j) => [c[0] + u[0] * i * Lh + v[0] * j * S, c[1] + u[1] * i * Lh + v[1] * j * S];
    const keys = [], P = new Map(); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const k2 = i + ',' + j; P.set(k2, at(i, j)); keys.push(k2); }
    const E = []; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { if (i < 1) E.push([i + ',' + j, i + 1 + ',' + j]); if (j < 1) E.push([i + ',' + j, i + ',' + (j + 1)]); }
    const ok = E.filter(([a, b]) => edgeClear(P.get(a), P.get(b)));
    if (ok.length < 3) return 0;
    // the biggest connected piece
    const adjH = new Map(keys.map((k2) => [k2, []])); for (const [a, b] of ok) { adjH.get(a).push(b); adjH.get(b).push(a); }
    let best = []; const seenH = new Set(); for (const k2 of keys) { if (seenH.has(k2) || !adjH.get(k2).length) continue; const comp = [], q = [k2]; seenH.add(k2); while (q.length) { const x = q.pop(); comp.push(x); for (const y of adjH.get(x)) if (!seenH.has(y)) { seenH.add(y); q.push(y); } } if (comp.length > best.length) best = comp; }
    if (best.length < 3) return 0; const inComp = new Set(best), edges = ok.filter(([a]) => inComp.has(a));
    const ids = new Map(); const order = best.slice().sort((a, b) => { const pa = P.get(a), pb = P.get(b); return dist(pa, [cxOf(CROSS), czOf(CROSS)]) - dist(pb, [cxOf(CROSS), czOf(CROSS)]); });
    for (const k2 of order) { const nd = attach(P.get(k2), 2, 'road', 26, BLOCK); if (nd >= 0) { ids.set(k2, nd); NODES[nd].kind = null; break; } }
    if (!ids.size) return 0;
    for (const k2 of best) if (!ids.has(k2)) ids.set(k2, addNode(...P.get(k2), { level: 2 }));
    for (const [a, b] of edges) { addEdge(ids.get(a), ids.get(b)); const pa = P.get(a), pb = P.get(b), l = dist(pa, pb); for (let t = 0; t <= l; t += 0.5) mark(mix(pa[0], pb[0], t / l), mix(pa[1], pb[1], t / l), 1.35, ROAD, 2); pulled.push({ pts: [pa, pb], level: 2 }); }
    const mixH = district === 'harbour' || district === 'market' ? HOME_MIX.town : HOME_MIX.village; let made = 0;
    for (const [a, b] of edges) for (const sd of [1, -1]) made += frontage([P.get(a), P.get(b)], sd, mixH, district, 2, { cap, gap: 0.6, spread: 1.6, start: 2.2 });
    return made;
  }
  const tried = new Set();
  for (let n = 0; n < 26 && homes.length < cap; n++) {
    let site = null; for (let z = -100; z <= 100; z += 6) for (let x = -100; x <= 100; x += 6) { const c = cellOf(x, z); if (c < 0 || lev[c] !== 2 || nearCore(x, z, 12)) continue; const o = openness(x, z, 17); if (o > 0.6 && !tried.has(x + ',' + z) && (!site || o > site.o)) site = { x, z, o }; }
    if (!site) break;
    // line it up with the nearest road
    let ang = B() * TAU, bd = 1e9; for (const [, list] of bucket) for (const e of list) { if (!EDGES.has(e)) continue; const A = NODES[Math.floor(e / 100000)], Bn = NODES[e % 100000], d = segDist(site.x, site.z, [A.x, A.z], [Bn.x, Bn.z]); if (d < bd) { bd = d; ang = Math.atan2(Bn.x - A.x, Bn.z - A.z); } }
    const made = hamlet([site.x, site.z], ang, districtNear([site.x, site.z]));
    tried.add(site.x + ',' + site.z); // don't try here again
    if (made) (SNAP.hamlets = SNAP.hamlets || []).push([site.x, site.z, made]);
  }
  // ---- more homes along the trunk roads, until the island has its number of doors
  const ribbon = roadsRaw.filter((r) => ['trunk', 'ring road', 'track'].includes(r.meta.kind) && r.raw.length > 14);
  for (let pass = 0; pass < 3 && homes.length < cap; pass++) for (const r of ribbon) { if (homes.length >= cap) break; const segs = []; let cur = []; for (const q of r.raw) { if (q[2]) { if (cur.length > 6) segs.push(cur); cur = []; } else cur.push([q[0], q[1]]); } if (cur.length > 6) segs.push(cur); for (const sg of segs) { const lv = lev[cellOf(...sg[0])]; if (lv !== 2) continue; for (const sd of [1, -1]) frontage(smoothPts(sg), sd, HOME_MIX.village, districtNear(sg[Math.floor(sg.length / 2)]), 2, { cap, gap: 1.2, spread: 2.6 - pass * 0.8, start: 2 + B() * 3 }); } }
  function districtNear(p) { if (nearCore(p[0], p[1], 4)) return 'core'; let best = 'core', bd = 1e9; for (const d of districts) { if (d.id === 'core') continue; const dd = dist(p, d.at); if (dd < bd) { bd = dd; best = d.id; } } return best; }
  if (homes.length < 120 && !globalThis.ISLES_LENIENT) fail(`only ${homes.length} homes`);

  // ================= dressing (its own stream): never on a road, a plaza, a field, or too near a door
  const free = (x, z, r, level) => { const c = cellOf(x, z); if (c < 0 || (level != null && lev[c] !== level) || lev[c] < 1) return false; for (let b = Math.floor(z - r); b <= Math.ceil(z + r); b++) for (let a = Math.floor(x - r); a <= Math.ceil(x + r); a++) { const cc = cellOf(a, b); if (cc < 0 || lev[cc] !== lev[c] || occ[cc] & (EDGE | ROAD | BUILD | RESV | PLAZA | NOROAD | PROP)) return false; } return true; };
  const put = (t, x, z, ry, s2, v, r, extra = {}) => { const c = cellOf(x, z), y = LV[lev[c]].y; props.push({ t, x: +x.toFixed(2), y, z: +z.toFixed(2), ry: +ry.toFixed(3), s: +s2.toFixed(3), v, ...extra }); if (r) { obstacles.push({ kind: 'circle', x, z, r, what: t }); mark(x, z, r + 0.6, PROP, lev[c]); } };
  // woods: trees in clumps over the open meadow, thicker in the orchard's sector and out on the headland's slopes
  const woodC = polar(rOut(thO) - 14, thO + (D() - 0.5) * 0.3);
  for (let n = 0; n < 4200; n++) {
    const th = D() * TAU, r = Math.sqrt(D()) * 100, x = Math.sin(th) * r, z = Math.cos(th) * r; const c = cellOf(x, z); if (c < 0) continue; const lv = lev[c]; if (lv < 2 || nearCore(x, z, 2)) continue;
    const woods = Math.max(0, 1 - dist([x, z], woodC) / 26), clump = 0.5 + 0.5 * Math.sin(x * 0.13 + wp[0]) * Math.sin(z * 0.11 + wp[1]), want = woods > 0 ? 0.55 + woods * 0.4 : lv >= 4 ? 0.2 : clump > 0.72 ? 0.45 : 0.12;
    if (D() > want) continue; const coast = Math.hypot(x, z) > rOut(Math.atan2(x, z)) - 9 || lv === 2 && inside(ISLET, x, z), pine = woods > 0.3 && D() < 0.5;
    const t = coast && D() < 0.7 ? 'palm' : pine ? 'pine' : D() < 0.25 ? 'bush' : 'tree', rr = t === 'bush' ? 0.9 : t === 'palm' ? 0.3 : 0.4, room = t === 'bush' ? 1.4 : 2.4;
    if (!free(x, z, room, lv)) continue; put(t, x, z, D() * TAU, t === 'bush' ? 0.8 + D() * 0.6 : 0.85 + D() * 0.45, Math.floor(D() * 3), rr);
  }
  // rocks on the headland and along the shore, bushes by houses, flowers at doors
  for (let n = 0; n < 500; n++) { const th = D() * TAU, ok = D(); const r = rOut(th) - 1.5 - D() * 4, x = Math.sin(th) * r, z = Math.cos(th) * r; if (nearCore(x, z, 2) || ok > 0.5) continue; if (!free(x, z, 1.1)) continue; put('rock', x, z, D() * TAU, 0.6 + D() * 0.9, Math.floor(D() * 4), 0.7); }
  for (const P of [LV[H1].poly, LV[H2].poly].filter((q, i, a) => a.indexOf(q) === i)) for (let n = 0; n < 30; n++) { const a = D() * TAU, p = polar(D() * 16, a, P.c); if (free(p[0], p[1], 1.2)) put('rock', p[0], p[1], D() * TAU, 0.7 + D() * 0.8, Math.floor(D() * 4), 0.75); }
  for (const b of buildings) { if (b.authored || !BUILDINGS[b.type]?.home) continue; const T0 = BUILDINGS[b.type]; for (const sd of [-1, 1]) { if (D() < 0.45) continue; const p = local(b, sd * (T0.w / 2 + 0.9), T0.d / 2 - 0.6); if (free(p[0], p[1], 0.6)) put(D() < 0.6 ? 'flowers' : 'bush', p[0], p[1], D() * TAU, 0.8 + D() * 0.3, Math.floor(D() * 4), 0); }
    if (D() < 0.35) { const p = local(b, (D() < 0.5 ? -1 : 1) * (T0.w / 2 + 1.1), -T0.d / 2 + 0.8); if (free(p[0], p[1], 0.8)) put(D() < 0.5 ? 'barrel' : 'crate', p[0], p[1], D() * TAU, 0.8 + D() * 0.3, Math.floor(D() * 4), 0.45); }
    if (D() < 0.22) { const a = local(b, 0, -T0.d / 2 - 2.4), ry = b.ry + Math.PI / 2; if (free(a[0], a[1], 2.2)) put('washing', a[0], a[1], ry, 1, Math.floor(D() * 6), 0.2, { posts: 1.8 }); } }
  // the quay apron: bollards, crates, nets; lamps along the quay and round the square; benches; signposts where roads meet
  for (let i = 0; i < wall.length; i += 3) { const [nx, nz] = inland(i, wall), p = [wall[i][0] + nx * 1.1, wall[i][1] + nz * 1.1]; const lv = lev[cellOf(...p)]; if (lv !== 2) continue; const k = D(); if (k < 0.3 && !(occ[cellOf(...p)] & ROAD)) put('bollard', p[0], p[1], 0, 1, 0, 0.25); else if (k < 0.45) { const q = [wall[i][0] + nx * 2.6, wall[i][1] + nz * 2.6]; if (free(q[0], q[1], 0.7)) put(D() < 0.5 ? 'crates' : 'barrels', q[0], q[1], D() * TAU, 0.9, Math.floor(D() * 4), 0.7); } else if (k < 0.55) { const q = [wall[i][0] + nx * 2.4, wall[i][1] + nz * 2.4]; if (free(q[0], q[1], 1.3)) { put('netrack', q[0], q[1], Math.atan2(nx, nz) + Math.PI / 2, 1, 0, 0.3); placeAt(`nets${i}`, 'the net racks', [q[0] + nx * 1.4, q[1] + nz * 1.4], Math.atan2(-nx, -nz), 'work', 'harbour', ['fishing', 'weaving', 'crafts'], 2, { capacity: 2 }, 5); } } }
  for (let i = 2; i < QSpts.length; i += 7) { const [nx, nz] = inland(Math.min(i, QSpts.length - 2), QSpts, 4), p = [QSpts[i][0] - nx * 1.9, QSpts[i][1] - nz * 1.9], c = cellOf(...p); if (c >= 0 && lev[c] === 2 && !(occ[c] & (ROAD | BUILD | PROP | EDGE))) put('lamp', p[0], p[1], 0, 1, 0, 0.18); }
  for (let i = 0; i < 8; i++) { const p = polar(Rm - 0.6, (i * TAU) / 8 + 0.2, Mc); if (free(p[0], p[1], 0.3) || occ[cellOf(...p)] & PLAZA && !(occ[cellOf(...p)] & (ROAD | BUILD | PROP))) put(i % 2 ? 'lamp' : 'bench', p[0], p[1], (i * TAU) / 8 + 0.2 + Math.PI, 1, 0, i % 2 ? 0.18 : 0.6); }
  for (let i = 0; i < 4; i++) { const p = polar(greenR - 3.3, (i * TAU) / 4 + 0.6, Gc); put('bench', p[0], p[1], (i * TAU) / 4 + 0.6 + Math.PI, 1, 0, 0.6); }
  const degree = new Uint16Array(NODES.length); for (const e of EDGES) { degree[Math.floor(e / 100000)]++; degree[e % 100000]++; }
  for (const nd of NODES) { if (nd.level !== 2 || degree[nd.id] < 3 || D() > 0.5) continue; const a = D() * TAU, p = [nd.x + Math.sin(a) * 2.2, nd.z + Math.cos(a) * 2.2]; if (free(p[0], p[1], 0.5)) put('signpost', p[0], p[1], D() * TAU, 1, Math.floor(D() * 3), 0.2); }
  // carts and woodpiles by work buildings, beehives at the orchard's edge
  for (const b of buildings) { if (b.authored) continue; const T0 = BUILDINGS[b.type]; if (!T0.work || D() < 0.4) continue; const p = local(b, T0.w / 2 + 1.6, 0.4); if (free(p[0], p[1], 1.1)) put(b.type === 'workshop' ? 'woodpile' : 'cart', p[0], p[1], b.ry + Math.PI / 2, 1, Math.floor(D() * 4), 0.9); }
  if (orchardRect) for (let i = 0; i < 4; i++) { const p = local(orchardRect, -orchardRect.w / 2 - 2, -orchardRect.d / 2 + 2 + i * 1.6); if (free(p[0], p[1], 0.5)) put('beehive', p[0], p[1], 0, 1, 0, 0.35); }

  // ================= what the village needs: places, homes and their nodes; the height grid; the graph
  const nodesOut = NODES.map((nd) => ({ id: nd.id, x: +nd.x.toFixed(2), y: 0, z: +nd.z.toFixed(2), kind: nd.kind || (nd.link != null ? links[nd.link].kind : 'road') }));
  const edgesOut = [...EDGES].map((e) => [Math.floor(e / 100000), e % 100000]);
  const heights = new Float32Array(HN * HN); for (let j = 0; j < HN; j++) for (let i = 0; i < HN; i++) { const y = surface(HO + i * HS, HO + j * HS); heights[j * HN + i] = y == null ? NaN : y; }
  for (const nd of nodesOut) { const src = NODES[nd.id]; nd.y = +(src.y ?? surface(nd.x, nd.z) ?? Y.meadow).toFixed(3); }
  for (const e of edgesOut) e.push(+Math.hypot(nodesOut[e[0]].x - nodesOut[e[1]].x, nodesOut[e[0]].y - nodesOut[e[1]].y, nodesOut[e[0]].z - nodesOut[e[1]].z).toFixed(2));
  const roadsOut = pulled.filter((r) => r.pts.length > 1).map((r) => { const m = r.pts[Math.floor(r.pts.length / 2)], m0 = r.pts[Math.floor((r.pts.length - 1) / 2)]; return { pts: r.pts.map(([x, z]) => [x, LV[r.level].y, z]), level: r.level, w: 2.4, authored: !!r.authored, district: districtNear([(m[0] + m0[0]) / 2, (m[1] + m0[1]) / 2]) }; });
  const spawnNode = nearestOf(nodesOut, CORE.spawn[0], CORE.spawn[1]);
  return finish({
    seed, attempt: k, side: s, beta, radius: R0, ms: Date.now() - t0,
    outline: outline.map((o) => ({ th: +o.th.toFixed(5), r: +o.r.toFixed(3), rb: +o.rb.toFixed(3), own: bayK(o.th) > 0 })), main: MAIN.pts, beach: BEACH.pts, islet: { c: CI, pts: ISLET.pts, beach: ISLET_BEACH.pts, r: ri },
    shelves: LV.slice(3).map((l, i) => ({ id: i + 3, y: l.y, parent: l.parent, district: l.district, pts: l.poly.pts, c: l.poly.c, authored: !!l.authored })),
    links: links.map((l) => ({ id: l.id, kind: l.kind, pts: l.pts, w: l.w, district: l.district, authored: !!l.authored, length: l.length, base: l.base, out: l.out, along: l.along })), causeways: causeways.map((c) => ({ pts: c.pts, w: c.w, kind: c.kind })), decks,
    quay: { wall, street: QSpts, side: qSide }, market: { at: Mc, r: Rm, ring: ringR }, green: { at: Gc, r: greenR }, plots, orchard: orchardRect,
    districts, buildings, homes, places, props, obstacles, roads: roadsOut, palette,
    graph: { nodes: nodesOut, edges: edgesOut, spawn: spawnNode }, spawn: CORE.spawn,
    heights: { x0: HO, z0: HO, step: HS, n: HN, data: heights },
    _levelAt: levelAt, _surface: surface, _lev: lev, _occ: occ, _LV: LV.map((l) => ({ kind: l.kind, y: l.y, district: l.district })), _districtNear: districtNear,
  });
}
const smooth1 = (pts) => pts.map((p, i) => { if (!i || i === pts.length - 1) return p; const a = pts[Math.max(0, i - 2)], b = pts[Math.min(pts.length - 1, i + 2)]; return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4]; });
const smoothPts = (pts) => smooth1(smooth1(smooth1(smooth1(pts))));
function hitObstacle(o, x, z, pad = 0) { if (o.kind === 'circle') return Math.hypot(x - o.x, z - o.z) < o.r + pad; const dx = x - o.x, dz = z - o.z, c = Math.cos(o.ry), s = Math.sin(o.ry), lx = dx * c - dz * s, lz = dx * s + dz * c; return Math.abs(lx) < o.hw + pad && Math.abs(lz) < o.hd + pad; }
const nearestOf = (nodes, x, z) => { let best = 0, bd = 1e9; for (const n of nodes) { const d = Math.hypot(n.x - x, n.z - z); if (d < bd) { bd = d; best = n.id; } } return best; };
const labelFor = (type, d) => ({ shop: 'the shop', bakery: 'the bakery', inn: 'the inn', smithy: 'the smithy', barn: 'the barn', boatshed: 'the boat shed', fishhut: 'the fishing hut', workshop: "the woodcutter's workshop" }[type] || type) + (d && d !== 'harbour' && d !== 'market' ? ` (${d})` : '');

// ---- colours: each island has its own few paints, and each building picks from them
const PAINTS = { plaster: [[0.94, 0.89, 0.71], [0.96, 0.84, 0.78], [0.82, 0.9, 0.93], [0.93, 0.93, 0.86], [0.88, 0.93, 0.8], [0.98, 0.9, 0.62], [0.9, 0.82, 0.9]], roof: [[0.73, 0.35, 0.23], [0.29, 0.42, 0.6], [0.24, 0.5, 0.45], [0.78, 0.55, 0.22], [0.56, 0.3, 0.42], [0.45, 0.32, 0.25]], trim: [[0.12, 0.32, 0.35], [0.45, 0.16, 0.14], [0.17, 0.25, 0.45], [0.2, 0.38, 0.18], [0.5, 0.36, 0.12]], cloth: [[0.78, 0.25, 0.22], [0.2, 0.45, 0.65], [0.25, 0.55, 0.3], [0.85, 0.65, 0.2], [0.55, 0.3, 0.6], [0.9, 0.9, 0.85]], hull: [[0.75, 0.3, 0.2], [0.2, 0.42, 0.6], [0.9, 0.88, 0.8], [0.25, 0.5, 0.35], [0.85, 0.7, 0.25], [0.3, 0.3, 0.38]] };
function makePalette(B) { const pick = (list, n) => { const l = list.slice(); for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(B() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l.slice(0, n); }; return { plaster: pick(PAINTS.plaster, 4), roof: pick(PAINTS.roof, 3), trim: pick(PAINTS.trim, 3), cloth: pick(PAINTS.cloth, 4), hull: pick(PAINTS.hull, 4) }; }
function lookFor(type, pal, B) { const n = (l) => Math.floor(B() * l.length); return { wall: n(pal.plaster), wall2: n(pal.plaster), roof: n(pal.roof), trim: n(pal.trim), cloth: n(pal.cloth) }; }

/** Add the lookups to a finished plan: the baked height grid, the district map, the walk graph's own route finder. */
function finish(p) {
  const H = p.heights, d = H.data, n = H.n;
  /** The walkable surface at x, z from the baked grid (blended between samples on one surface, the nearest sample across an edge); null over water. */
  p.heightAt = (x, z) => { const fx = (x - H.x0) / H.step, fz = (z - H.z0) / H.step, i = Math.floor(fx), j = Math.floor(fz); if (i < 0 || j < 0 || i >= n - 1 || j >= n - 1) return null; const u = fx - i, v = fz - j, a = d[j * n + i], b = d[j * n + i + 1], c = d[(j + 1) * n + i], e = d[(j + 1) * n + i + 1]; if (Math.max(a, b, c, e) - Math.min(a, b, c, e) <= 0.45) return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + e * u) * v; const q = u < 0.5 ? (v < 0.5 ? a : c) : v < 0.5 ? b : e; return Number.isNaN(q) ? null : q; };
  /** The same surface worked out exactly from the shapes (slower). */
  p.surfaceAt = (x, z) => p._surface(x, z);
  p.levelAt = (x, z) => p._LV[p._levelAt(x, z)];
  p.districtAt = (x, z) => p._districtNear([x, z]);
  const adj = p.graph.nodes.map(() => []); for (const [a, b, l] of p.graph.edges) { adj[a].push([b, l]); adj[b].push([a, l]); } p.graph.adj = adj;
  /** The node to start from at x, y, z: the nearest one on the same ground that can be walked to in a straight line. */
  p.nearestNode = (x, y, z, maxD = 25) => { const cs = []; for (const nd of p.graph.nodes) { const dd = Math.hypot(nd.x - x, nd.z - z); if (dd < maxD && (y == null || Math.abs(nd.y - y) < 1)) cs.push([dd, nd.id]); } cs.sort((a, b) => a[0] - b[0]); for (const [, id] of cs.slice(0, 8)) if (walkable(p, x, z, p.graph.nodes[id].x, p.graph.nodes[id].z)) return id; return cs.length ? cs[0][1] : nearestOf(p.graph.nodes, x, z); };
  /** Node ids from a to b over the walk graph (A*), or null. */
  p.path = (a, b) => { const N = p.graph.nodes, g = new Float64Array(N.length).fill(Infinity), prev = new Int32Array(N.length).fill(-1), done = new Uint8Array(N.length), h = (i) => Math.hypot(N[i].x - N[b].x, N[i].z - N[b].z), open = [[h(a), a]]; g[a] = 0;
    while (open.length) { let m = 0; for (let i = 1; i < open.length; i++) if (open[i][0] < open[m][0]) m = i; const [, c] = open.splice(m, 1)[0]; if (done[c]) continue; done[c] = 1; if (c === b) break; for (const [nb, l] of adj[c]) { const ng = g[c] + l; if (ng < g[nb]) { g[nb] = ng; prev[nb] = c; open.push([ng + h(nb), nb]); } } }
    if (!done[b]) return null; const out = []; for (let c = b; c !== -1; c = prev[c]) out.unshift(c); return out; };
  /** The points to walk through, in order, from one spot to another: [[x, y, z], ...], the destination itself left out. */
  p.route = (from, to) => { const a = p.nearestNode(from.x, from.y, from.z), b = p.nearestNode(to.x, to.y ?? null, to.z), ids = p.path(a, b); if (!ids) return []; return ids.map((i) => [p.graph.nodes[i].x, p.graph.nodes[i].y, p.graph.nodes[i].z]); };
  p.workplaces = p.places.filter((q) => q.kind === 'work'); p.gatherings = p.places.filter((q) => q.kind === 'gathering');
  return p;
}
/** Straight from one point to another without a step of more than 35 cm in any half metre, never over water, never through an obstacle. */
function walkable(p, x0, z0, x1, z1, pad = 0.2) { const l = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(l / 0.5)); let last = null; for (let i = 0; i <= n; i++) { const x = x0 + ((x1 - x0) * i) / n, z = z0 + ((z1 - z0) * i) / n, y = p.heightAt(x, z); if (y == null) return false; if (last != null && Math.abs(y - last) > 0.5) return false; last = y; if (p.obstacles.some((o) => hitObstacle(o, x, z, pad))) return false; } return true; }

/** The checks every plan must pass: each home, workplace and gathering place joined to the spawn over walkable ground; enough homes; every district with somewhere to work. */
export function validatePlan(p) {
  const errors = [], N = p.graph.nodes, adj = N.map(() => []);
  for (const [a, b] of p.graph.edges) { adj[a].push(b); adj[b].push(a); }
  const bad = new Set(); for (const [a, b] of p.graph.edges) { const A = N[a], Bn = N[b]; if (!walkable(p, A.x, A.z, Bn.x, Bn.z, 0.15)) { bad.add(a * 1e6 + b); if (errors.length < 12) errors.push(`edge ${a}-${b} (${A.x},${A.z})->(${Bn.x},${Bn.z}) not walkable`); } }
  for (const nd of N) { const y = p.heightAt(nd.x, nd.z); if (y == null || Math.abs(y - nd.y) > 0.12) errors.push(`node ${nd.id} at (${nd.x},${nd.z}) height ${nd.y} vs ground ${y}`); }
  const seen = new Uint8Array(N.length), q = [p.graph.spawn]; seen[p.graph.spawn] = 1; while (q.length) { const c = q.pop(); for (const nb of adj[c]) if (!seen[nb] && !bad.has(Math.min(c, nb) * 1e6 + Math.max(c, nb))) { seen[nb] = 1; q.push(nb); } }
  for (const h of p.homes) if (h.node == null || h.node < 0 || !seen[h.node]) errors.push(`home ${h.id} (${h.district}) unreachable`);
  for (const pl of p.places) if (pl.node == null || pl.node < 0 || !seen[pl.node]) errors.push(`place ${pl.id} unreachable`);
  for (const d of p.districts) if (!p.places.some((pl) => pl.district === d.id)) errors.push(`district ${d.id} has no place`);
  if (p.homes.length < 120 || p.homes.length > 250) errors.push(`${p.homes.length} homes`);
  for (const pl of p.places) for (const sp of pl.spots) { const y = p.heightAt(sp[0], sp[2]); if (y == null || Math.abs(y - sp[1]) > 0.15) errors.push(`place ${pl.id} spot off the ground`); }
  return { ok: !errors.length, errors, reached: seen.reduce((t, v) => t + v, 0), nodes: N.length };
}
/** The plan without its functions and grids, for JSON. */
export function planData(p) { const out = {}; for (const [k, v] of Object.entries(p)) if (typeof v !== 'function' && !k.startsWith('_')) out[k] = v; out.heights = { ...p.heights, data: Array.from(p.heights.data, (v) => (Number.isNaN(v) ? null : +v.toFixed(3))) }; const g = { ...p.graph }; delete g.adj; out.graph = g; return out; }
