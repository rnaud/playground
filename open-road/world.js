'use strict';
// Open Road's endless map. Nothing is stored: the ground, its hills, the roads and every tree are worked out from
// their coordinates, so the same place always looks the same and you can drive in any direction for as long as you like.
const OR_CH = 256, OR_GRID = 720, OR_RSTEP = 8;
const orHash = (x, y, s) => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s, 1274126177); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
const orNoise = (x, y, size, salt) => {                              // smooth noise: random values on a lattice, blended in between
  x /= size; y /= size;
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const a = orHash(ix, iy, salt), b = orHash(ix + 1, iy, salt), c = orHash(ix, iy + 1, salt), d = orHash(ix + 1, iy + 1, salt);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
};
const orFbm = (x, y, size, salt) => orNoise(x, y, size, salt) * 0.65 + orNoise(x, y, size * 0.43, salt + 50) * 0.35;

// ---------- biomes: three slow fields (warmth, rain, height) decide what grows where ----------
const OR_BIOMES = ['Meadow', 'Forest', 'Desert', 'Snowfield', 'Beach', 'Lake'];
const orFields = (x, y) => [orFbm(x, y, 2600, 1), orFbm(x, y, 2100, 2), orFbm(x, y, 1000, 3)];
const orPick = (warm, wet, high) => high < 0.275 ? 5 : high < 0.3 ? 4 : warm < 0.375 ? 3 : warm > 0.56 && wet < 0.56 ? 2 : wet > 0.54 ? 1 : 0;
const orBiome = (x, y) => { const f = orFields(x, y); return orPick(f[0], f[1], f[2]); };
// Within a biome a second, slower noise picks out stranger country: lavender and sunflower fields in the meadows, a wood
// of giant toadstools and a bamboo grove in the forest, a canyon of crystals in the desert, lily marsh on the lakes.
const OR_KINDS = [['Meadow', 'Lavender fields', 'Sunflower fields', 'Tea terraces'], ['Forest', 'Toadstool wood', 'Bamboo grove'], ['Desert', 'Crystal canyon', 'Lava field'], ['Snowfield', 'Cloud sea'], ['Beach'], ['Lake', 'Lily marsh']];
const orVar = (x, y) => orNoise(x, y, 1100, 61);
const orVariant = (b, v) => b < 2 ? (v > 0.63 ? 1 : v < 0.31 ? 2 : b === 0 && v > 0.44 && v < 0.53 ? 3 : 0) : b === 2 ? (v > 0.6 ? 1 : v < 0.32 ? 2 : 0) : b === 3 ? (v > 0.64 ? 1 : 0) : b === 5 ? (v > 0.6 ? 1 : 0) : 0;
const orBiomeName = (x, y) => { const b = orBiome(x, y); return OR_KINDS[b][orVariant(b, orVar(x, y))]; };

// ---------- the lie of the land ----------
// Height in px above the lakes. Land rises away from the water, cold country is mountainous, and dry country is cut
// into flat terraces with cliffs between them. `f` is orFields at the spot; `flat` (0 to 1) is how close a road is:
// roads run on a smoothed version of the land, in a cutting or on a bank.
function orHeight(x, y, f, flat) {
  const land = clamp((f[2] - 0.275) * 9, 0, 1), mount = clamp((0.43 - f[0]) * 7, 0, 1);
  const smooth = Math.max(0, f[2] - 0.275) * 520 + orNoise(x, y, 380, 31) * (50 + mount * 150) * land;
  if (flat >= 1) return smooth;
  let h = smooth + orNoise(x, y, 130, 32) * (10 + mount * 32) * land;
  const dry = clamp((f[0] - 0.55) * 9, 0, 1) * clamp((0.57 - f[1]) * 9, 0, 1);
  if (dry > 0) { const t = h / 44, k = Math.floor(t); h += ((k + clamp((t - k - 0.5) * 7 + 0.5, 0, 1)) * 44 - h) * dry; }
  return h + (smooth - h) * flat;
}

// ---------- roads: a lattice of junctions, each nudged off its spot, joined by curves that pass straight through ----------
// Some whole rows and columns of the lattice are highways, so they run on for ever; the rest are roads or dirt tracks.
const OR_HW = [20, 30, 44];                                           // half-width of a dirt track, a road, a highway
const orNode = (ix, iy) => ({ x: (ix + (orHash(ix, iy, 5) - 0.5) * 0.5) * OR_GRID, y: (iy + (orHash(ix, iy, 6) - 0.5) * 0.5) * OR_GRID });
const orLean = (ix, iy, d) => (orHash(ix, iy, 7 + d) - 0.5) * 0.9 + (d ? Math.PI / 2 : 0);      // the way the east-west (or north-south) road points at this junction
const orHighway = (i, d) => orHash(i, d, 14) < 0.2;
const orHasEdge = (ix, iy, d) => orHighway(d ? ix : iy, d) || orHash(ix, iy, 10 + d) < 0.84;
const orTown = n => orHash(n[0], n[1], 20) < 0.34;
const OR_NAME_A = ['Bramble', 'Ash', 'Clover', 'Dun', 'Elm', 'Fox', 'Gold', 'Hazel', 'Iron', 'Juniper', 'King', 'Lark', 'Mill', 'North', 'Oak', 'Pine', 'Quarry', 'Red', 'Stone', 'Thorn', 'Under', 'Vale', 'West', 'Yarrow'];
const OR_NAME_B = ['ford', 'wick', 'ham', 'ton', 'field', 'bridge', 'mere', 'stead', 'combe', 'haven', 'cross', 'gate'];
const orName = n => OR_NAME_A[orHash(n[0], n[1], 21) * 24 | 0] + OR_NAME_B[orHash(n[0], n[1], 22) * 12 | 0];
const orEdges = new Map();
// The road leaving junction (ix, iy) east (d = 0) or south (d = 1): points every OR_RSTEP px, each with its direction.
function orEdge(ix, iy, d) {
  if (!orHasEdge(ix, iy, d)) return null;
  const key = ix + ',' + iy + ',' + d; let e = orEdges.get(key);
  if (e) return e;
  const jx = ix + (d ? 0 : 1), jy = iy + (d ? 1 : 0), a = orNode(ix, iy), b = orNode(jx, jy), sa = orLean(ix, iy, d), sb = orLean(jx, jy, d), L = OR_GRID * 0.42;
  const type = orHighway(d ? ix : iy, d) ? 2 : orHash(ix, iy, 12 + d) < 0.3 ? 0 : 1;
  const P = [a, { x: a.x + Math.cos(sa) * L, y: a.y + Math.sin(sa) * L }, { x: b.x - Math.cos(sb) * L, y: b.y - Math.sin(sb) * L }, b];
  // in the mountains anything smaller than a highway winds its way across in switchbacks
  const chord = Math.hypot(b.x - a.x, b.y - a.y), nx = -(b.y - a.y) / chord, ny = (b.x - a.x) / chord, cold = clamp((0.43 - orFields((a.x + b.x) / 2, (a.y + b.y) / 2)[0]) * 7, 0, 1), wind = type < 2 && cold > 0.3 ? 62 * cold : 0;
  const at = t => { const u = 1 - t, k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t], w = wind * Math.sin(t * Math.PI * 5) * Math.pow(Math.sin(t * Math.PI), 2);
    return { x: P[0].x * k[0] + P[1].x * k[1] + P[2].x * k[2] + P[3].x * k[3] + nx * w, y: P[0].y * k[0] + P[1].y * k[1] + P[2].y * k[2] + P[3].y * k[3] + ny * w }; };
  const pts = []; let carry = 0, prev = at(0);
  for (let i = 1; i <= 600; i++) {                                    // walk the curve finely, dropping a point every OR_RSTEP px of road
    const p = at(i / 600), len = Math.hypot(p.x - prev.x, p.y - prev.y);
    for (; carry <= len; carry += OR_RSTEP) pts.push({ x: prev.x + (p.x - prev.x) * carry / len, y: prev.y + (p.y - prev.y) * carry / len });
    carry -= len; prev = p;
  }
  const n = pts.length;
  e = { key, ix, iy, d, a: [ix, iy], b: [jx, jy], pts, type, hw: OR_HW[type], windy: wind > 0, x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9, wet: null,
    trap: type > 0 && orHash(ix, iy, 50 + d) < 0.26 ? n >> 1 : -1,                                // a speed camera half-way along
    zone: type < 2 && orHash(ix, iy, 52 + d) < (wind ? 0.5 : 0.14) ? [n * 0.22 | 0, n * 0.78 | 0] : null,
    rainbow: type < 2 && orHash(ix, iy, 80 + d) < 0.55 };                                           // where it crosses water, some do it on a rainbow   // a stretch scored for drifting
  pts.forEach((p, i) => {
    const q = pts[Math.max(0, i - 1)], r = pts[Math.min(n - 1, i + 1)], l = Math.hypot(r.x - q.x, r.y - q.y) || 1;
    p.tx = (r.x - q.x) / l; p.ty = (r.y - q.y) / l;
    e.x0 = Math.min(e.x0, p.x); e.y0 = Math.min(e.y0, p.y); e.x1 = Math.max(e.x1, p.x); e.y1 = Math.max(e.y1, p.y);
  });
  if (orEdges.size > 4000) { let k = 0; for (const old of orEdges.keys()) { orEdges.delete(old); if (++k > 1000) break; } }
  orEdges.set(key, e);
  return e;
}
// The roads meeting at a junction, each as [road, true if driving away from here follows its points in order].
const orNodeEdges = (ix, iy) => [[orEdge(ix, iy, 0), true], [orEdge(ix - 1, iy, 0), false], [orEdge(ix, iy, 1), true], [orEdge(ix, iy - 1, 1), false]].filter(o => o[0]);

// ---------- places worth finding ----------
const OR_MARKS = [[['castle', 'Castle ruins'], ['windmill', 'Windmill'], ['stones', 'Stone circle'], ['elder', 'Elder Tree'], ['wizard', "Wizard's tower"]], [['watchtower', 'Lookout'], ['elder', 'Elder Tree'], ['shrooms', 'Toadstool ring'], ['wizard', "Wizard's tower"], ['castle', 'Castle ruins']],
  [['rockarch', 'Arch'], ['mesa', 'Butte'], ['spire', 'Crystal spire']], [['snowman', 'Frost Giant'], ['spire', 'Crystal spire'], ['wizard', "Wizard's tower"]], [['lighthouse', 'Lighthouse'], ['spire', 'Crystal spire']]];
const orMarks = new Map();
// The landmark beside junction (ix, iy), if it has one: set back from the first road leaving it, never in water.
function orLandmark(ix, iy) {
  const key = ix + ',' + iy;
  if (orMarks.has(key)) return orMarks.get(key);
  let m = null; const es = orHash(ix, iy, 56) < 0.42 && !orTown([ix, iy]) ? orNodeEdges(ix, iy) : [];
  if (es.length) {
    const e = es[0][0], p = e.pts[es[0][1] ? 15 : e.pts.length - 16];
    for (const side of orHash(ix, iy, 57) < 0.5 ? [1, -1] : [-1, 1]) {
      let x = p.x - p.ty * side * (e.hw + 74), y = p.y + p.tx * side * (e.hw + 74);
      x = clamp(x, Math.floor(x / OR_CH) * OR_CH + 46, Math.floor(x / OR_CH) * OR_CH + OR_CH - 46); y = clamp(y, Math.floor(y / OR_CH) * OR_CH + 46, Math.floor(y / OR_CH) * OR_CH + OR_CH - 46);   // keep it inside one chunk
      const b = orBiome(x, y);
      if (b === 5 || [[40, 0], [-40, 0], [0, 40], [0, -40]].some(o => orBiome(x + o[0], y + o[1]) === 5)) continue;
      const pick = OR_MARKS[b][orHash(ix, iy, 58) * OR_MARKS[b].length | 0];
      m = { key, x, y, kind: pick[0], name: OR_NAME_A[orHash(ix, iy, 59) * 24 | 0] + ' ' + pick[1], rot: Math.atan2(-side * p.ty, -side * p.tx) };
      { const d = Math.hypot(p.x - x, p.y - y); m.px = x + (p.x - x) / d * 46; m.py = y + (p.y - y) / d * 46; }   // its portal stands between it and the road
      break;
    }
  }
  orMarks.set(key, m);
  return m;
}
// Every village has a letter box: beside the first road out of it, a little way from the junction.
function orMailbox(ix, iy) {
  if (!orTown([ix, iy])) return null;
  const o = orNodeEdges(ix, iy)[0]; if (!o) return null;
  const e = o[0], p = e.pts[o[1] ? 12 : e.pts.length - 13], x = p.x + p.ty * (e.hw + 8), y = p.y - p.tx * (e.hw + 8);
  return orBiome(x, y) === 5 ? null : { key: ix + ',' + iy, x, y, name: orName([ix, iy]) };
}
// The race that starts at junction (ix, iy), if there is one: where its start line is and which way it sets off.
function orRace(ix, iy) {
  if (orHash(ix, iy, 54) >= 0.11) return null;
  const o = orNodeEdges(ix, iy).find(o => o[0].type > 0);
  if (!o) return null;
  const e = o[0], fwd = o[1], i = fwd ? 9 : e.pts.length - 10, p = e.pts[i], s = fwd ? 1 : -1;
  return { key: ix + ',' + iy, ix, iy, e, fwd, i, x: p.x, y: p.y, heading: Math.atan2(p.ty * s, p.tx * s) };
}

// ---------- chunks: a 256px square of the world with its stretch of road and its scenery ----------
const orChunks = new Map();
function orChunk(cx, cy) {
  const key = cx + ',' + cy; let c = orChunks.get(key);
  if (c) return c;
  c = { cx, cy, x: cx * OR_CH, y: cy * OR_CH, road: [], edges: [], nodes: [], objs: [], ramps: [], marks: [], races: [], boxes: [], ground: null, lat: null, gv: -1 };
  const m = 64, X0 = c.x - m, Y0 = c.y - m, X1 = c.x + OR_CH + m, Y1 = c.y + OR_CH + m, inside = p => p.x >= c.x && p.x < c.x + OR_CH && p.y >= c.y && p.y < c.y + OR_CH;
  for (let iy = Math.floor(Y0 / OR_GRID) - 1; iy <= Math.floor(Y1 / OR_GRID) + 1; iy++) for (let ix = Math.floor(X0 / OR_GRID) - 1; ix <= Math.floor(X1 / OR_GRID) + 1; ix++) {
    for (let d = 0; d < 2; d++) {
      const e = orEdge(ix, iy, d);
      if (!e || e.x1 < X0 || e.x0 > X1 || e.y1 < Y0 || e.y0 > Y1) continue;
      c.edges.push(e);
      e.pts.forEach((p, i) => { if (p.x >= X0 && p.x < X1 && p.y >= Y0 && p.y < Y1) c.road.push({ x: p.x, y: p.y, tx: p.tx, ty: p.ty, e, i }); });
    }
    const n = orNode(ix, iy), es = orNodeEdges(ix, iy);
    if (n.x >= X0 && n.x < X1 && n.y >= Y0 && n.y < Y1 && es.length) c.nodes.push({ x: n.x, y: n.y, r: Math.max(...es.map(o => o[0].hw)), dirt: es.every(o => o[0].type === 0) });
    const mark = orLandmark(ix, iy), race = orRace(ix, iy), box = orMailbox(ix, iy);
    if (box && inside(box)) c.boxes.push(box);
    if (mark && inside(mark)) c.marks.push(mark);
    if (race && race.x >= X0 && race.x < X1 && race.y >= Y0 && race.y < Y1) c.races.push(race);
  }
  orPopulate(c);
  orChunks.set(key, c);
  return c;
}
function orTrim(x, y) {                                               // forget chunks far behind you
  if (orChunks.size < 110) return;
  for (const [k, c] of orChunks) if (Math.hypot(c.x + OR_CH / 2 - x, c.y + OR_CH / 2 - y) > 1500) orChunks.delete(k);
}
// Nearest road point to (x, y), if one is within about 60px: { d: distance to its centre line, s: the point }.
function orRoadNear(x, y) {
  const c = orChunk(Math.floor(x / OR_CH), Math.floor(y / OR_CH)); let best = 1e9, s = null;
  for (const p of c.road) { const d = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y); if (d < best) { best = d; s = p; } }
  return { d: Math.sqrt(best), s };
}
const orFlat = rn => rn.s ? clamp((rn.s.e.hw + 44 - rn.d) / 30, 0, 1) : 0;                         // how much a road has levelled the land here
const orHeightAt = (x, y) => orHeight(x, y, orFields(x, y), orFlat(orRoadNear(x, y)));

// What each biome builds (the last one once per village) and what grows there, with how common each is.
const OR_VILLAGE = [[['cottage', 'plum', 'slate', 'thatch', 'burrow', 'shop'], 'church'], [['logcabin', 'treehouse', 'thatch', 'treehouse'], 'sawmill'], [['adobe', 'adobe', 'pueblo'], 'watertower'],
  [['slodge', 'slogcabin', 'slogcabin', 'sigloo'], 'schurch'], [['hut_a', 'stilt', 'hut_c', 'stilt', 'hut_b'], 'shop']];
const OR_VILLAGE_V = { '1,1': [['shroomhouse', 'shroomhouse', 'burrow'], 'shroomhouse'], '2,1': [['tent', 'tent', 'adobe'], 'watertower'], '0,1': [['thatch', 'burrow', 'plum'], 'church'], '0,3': [['thatch', 'thatch', 'burrow'], 'shop'], '2,2': [['tent', 'adobe'], 'watertower'] };
const OR_YARD = [['flowers', 'apple', 'blossom'], ['logpile', 'stump', 'shroom'], ['barrel', 'agave'], ['logpile', 'ssnag'], ['umbrella', 'reeds']];
const OR_FLORA = [
  [['oak', 28], ['birch', 12], ['blossom', 12], ['apple', 8], ['poplar', 8], ['bush', 12], ['flowers', 14], ['rock', 5], ['fir', 4], ['stump', 2]],
  [['oak', 26], ['fir', 20], ['spruce', 14], ['birch', 10], ['wisteria', 7], ['fern', 10], ['shroom', 6], ['shroom_b', 3], ['bush', 4], ['stump', 3], ['rock', 3], ['logpile', 1]],
  [['cactus', 24], ['barrel', 14], ['yucca', 12], ['agave', 14], ['scrub', 16], ['snag', 6], ['rock_sand', 10], ['crystal_p', 3]],
  [['sfir', 42], ['sspruce', 24], ['srock', 16], ['ssnag', 10], ['crystal', 5], ['geyser', 2]],
  [['palm', 40], ['reeds', 20], ['scrub', 12], ['umbrella', 14], ['rock_sand', 14]],
];
const OR_FLORA_V = { '0,1': [['lavender', 70], ['poplar', 10], ['blossom', 8], ['flowers', 8]], '0,2': [['sunflower', 75], ['apple', 8], ['bush', 6], ['poplar', 6]],
  '1,1': [['bigshroom', 14], ['bigshroom_b', 8], ['shroom', 30], ['shroom_b', 24], ['wisteria', 14], ['fern', 14]], '1,2': [['bamboo', 80], ['fern', 10], ['rock', 5], ['blossom', 5]],
  '2,1': [['crystal_p', 40], ['crystal', 22], ['rock_sand', 16], ['snag', 8], ['geyser', 8]],
  '0,3': [['teabush', 78], ['blossom', 12], ['poplar', 10]], '2,2': [['basalt', 46], ['ember', 22], ['snag', 22], ['geyser', 10]], '3,1': [['cloudpuff', 100]] };
const OR_GHOSTS = new Set(['geyser', 'lily', 'cloudpuff']);                        // scenery you drive over, not into
const orWeighted = (table, u) => { let t = 0; for (const k of table) t += k[1]; u *= t; for (const k of table) if ((u -= k[1]) < 0) return k[0]; return table[0][0]; };
// Nothing in a wood is all one size: saplings and giants, pebbles and boulders. Sizes come in a few steps, so each is baked once.
const OR_TREES = new Set(['oak', 'birch', 'poplar', 'apple', 'blossom', 'wisteria', 'fir', 'sfir', 'spruce', 'sspruce', 'palm', 'yucca', 'bamboo', 'snag', 'ssnag', 'cactus']);
const OR_ROCKS = new Set(['rock', 'srock', 'rock_sand', 'basalt', 'crystal', 'crystal_p']), OR_HERBS = new Set(['bush', 'fern', 'scrub', 'flowers', 'agave', 'barrel', 'reeds', 'shroom', 'shroom_b', 'lavender', 'sunflower', 'teabush', 'stump', 'bigshroom', 'bigshroom_b', 'logpile', 'bale']);
const OR_SIZES = { tree: [0.6, 0.8, 0.8, 1, 1, 1, 1.3, 1.3, 1.3, 1.7, 1.7, 2.2], rock: [0.6, 0.6, 1, 1, 1.3, 1.7, 2.2, 3], herb: [0.6, 0.8, 1, 1, 1.3, 1.7], house: [1, 1, 1.3, 1.3, 1.7] };
const orSize = (kind, x, y) => { const t = OR_TREES.has(kind) ? OR_SIZES.tree : OR_ROCKS.has(kind) ? OR_SIZES.rock : OR_HERBS.has(kind) ? OR_SIZES.herb : null; return t ? t[orHash(Math.round(x), Math.round(y), 71) * t.length | 0] : 1; };
function orPopulate(c) {
  const r = mulberry32((orHash(c.cx, c.cy, 99) * 4294967296) | 0), N = OR_CH, inside = (x, y) => x >= c.x && y >= c.y && x < c.x + N && y < c.y + N;
  const verge = (x, y) => { let b = 1e9; for (const s of c.road) { const d = Math.hypot(s.x - x, s.y - y) - s.e.hw; if (d < b) b = d; } return b; };   // distance to the edge of the nearest road
  // `big` things keep others `big` px away; `ghost` things are scenery you cannot hit
  const put = (kind, x, y, rot, big, ghost, size) => {
    const k = size || orSize(kind, x, y), f0 = !ghost && groundShape(orLookName(kind, 1)), f = f0 && k !== 1 ? { cx: f0.cx * k, cy: f0.cy * k, r: f0.r && f0.r * k, hw: f0.hw && f0.hw * k, hl: f0.hl && f0.hl * k } : f0;
    const o = { kind, x, y, rot, s: k, big: big || 0, shape: f ? placeShape(f, x, y, rot) : null, breakable: OR_SOFT.has(kind), fall: null, ghost: false };
    c.objs.push(o); return o;
  };
  const crowded = (x, y, gap) => c.objs.some(o => o.big && Math.hypot(o.x - x, o.y - y) < o.big + gap);
  const steep = (x, y) => { const h = orHeight(x, y, orFields(x, y), 0); return [[14, 0], [-14, 0], [0, 14], [0, -14]].some(o => Math.abs(orHeight(x + o[0], y + o[1], orFields(x + o[0], y + o[1]), 0) - h) > 11); };
  // landmarks first, so nothing else is planted on top of them
  for (const m of c.marks) {
    if (m.kind === 'stones') { for (let i = 0; i < 9; i++) put('menhir', m.x + Math.cos(i * 0.698) * 30, m.y + Math.sin(i * 0.698) * 30, i * 0.698 + 1.57, 4); put('rock', m.x, m.y, 0, 44); }
    else if (m.kind === 'shrooms') { for (let i = 0; i < 5; i++) put(i & 1 ? 'bigshroom_b' : 'bigshroom', m.x + Math.cos(i * 1.257) * 30, m.y + Math.sin(i * 1.257) * 30, i, 12); for (let i = 0; i < 6; i++) put('shroom_b', m.x + Math.cos(i * 1.05 + 0.5) * 14, m.y + Math.sin(i * 1.05 + 0.5) * 14, i); c.objs.push({ kind: null, x: m.x, y: m.y, rot: 0, big: 46, shape: null, breakable: false, fall: null, ghost: true }); }
    else if (m.kind === 'rockarch') {                                 // drawn as one piece, but only its two legs are solid
      put('rockarch', m.x, m.y, m.rot, 52, true);
      for (const s of [-21.5, 21.5]) c.objs.push({ kind: null, x: m.x, y: m.y, rot: 0, big: 0, shape: { x: m.x + Math.cos(m.rot) * s, y: m.y + Math.sin(m.rot) * s, r: 7, br: 7 }, breakable: false, fall: null, ghost: false });
    } else { put(m.kind, m.x, m.y, m.rot, 50); if (m.kind === 'snowman') for (const a of [2.2, 4.1]) put('sigloo', m.x + Math.cos(m.rot + a) * 34, m.y + Math.sin(m.rot + a) * 34, m.rot + a + 1.57, 16); }
  }
  for (const m of c.marks) put('portal', m.px, m.py, Math.atan2(m.py - m.y, m.px - m.x) + Math.PI / 2, 14, true);   // every landmark has a portal beside it
  for (const b of c.boxes) put('mailbox', b.x, b.y, 0);
  for (const race of c.races) if (inside(race.x, race.y)) put('arch', race.x, race.y, race.heading + Math.PI / 2, 0, true);     // the start gantry
  // villages: each biome's own buildings facing the road either side of some junctions, with yards and street lamps
  for (const s of c.road) {
    const e = s.e, n = e.pts.length, k = Math.min(s.i, n - 1 - s.i), end = s.i < n / 2 ? e.a : e.b, along = Math.atan2(s.ty, s.tx);
    if (s.i === e.trap) { const x = s.x - s.ty * (e.hw + 5), y = s.y + s.tx * (e.hw + 5); if (inside(x, y)) put('speedcam', x, y, along + Math.PI / 2); }
    if (s.i % 44 === 22 && k > 40 && orHash(e.ix * 3 + s.i, e.iy, 58 + e.d) < 0.34) {              // a jump beside the road, pointing along it
      const side = orHash(s.i, e.ix + e.iy, 61) < 0.5 ? 1 : -1, way = orHash(s.i, e.ix - e.iy, 62) < 0.5 ? 1 : -1, x = s.x - s.ty * side * (e.hw + 18), y = s.y + s.tx * side * (e.hw + 18), dx = s.tx * way, dy = s.ty * way;
      if (inside(x, y) && orBiome(x, y) < 5 && verge(x, y) > 8 && !crowded(x, y, 20)) { put('ramp', x, y, Math.atan2(-dx, dy), 20, true); c.ramps.push({ x: x - dx * 13, y: y - dy * 13, c: dx, s: dy }); }
    }
    if (e.type === 2 || k >= 36 || k < 6 || !orTown(end)) continue;
    if (k % 6 === 0) for (const side of [-1, 1]) {
      const b0 = orBiome(s.x - s.ty * side * (e.hw + 26), s.y + s.tx * side * (e.hw + 26));
      if (b0 === 5) continue;
      const first = orNodeEdges(end[0], end[1])[0][0] === e, style = OR_VILLAGE_V[b0 + ',' + orVariant(b0, orVar(s.x, s.y))] || OR_VILLAGE[b0], kind = first && k === 18 && side === 1 ? style[1] : style[0][orHash(e.ix * 31 + s.i, e.iy * 17 + e.d, 30 + side) * style[0].length | 0];
      const big = kind === style[1] ? 1.7 : OR_SIZES.house[orHash(e.ix * 31 + s.i, e.iy * 17 + e.d, 72 + side) * OR_SIZES.house.length | 0];   // cottages beside halls; the village's own building is always the grandest
      const deep = MODEL_DEFS[orLookName(kind, 1)].L / 2 * big, x = s.x - s.ty * side * (e.hw + 9 + deep), y = s.y + s.tx * side * (e.hw + 9 + deep);
      if (!inside(x, y) || orHash(e.ix * 31 + s.i, e.iy * 17 + e.d, 33 + side) > 0.8 || verge(x, y) < deep + 3 || crowded(x, y, 20 + 10 * big) || steep(x, y)) continue;
      put(kind, x, y, Math.atan2(-side * s.ty, -side * s.tx), 14 * big, false, big);
      if (r() < 0.6) { const yx = x + s.tx * 22 - s.ty * side * 4, yy = y + s.ty * 22 + s.tx * side * 4; if (inside(yx, yy) && verge(yx, yy) > 10 && !crowded(yx, yy, 4)) put(OR_YARD[b0][r() * OR_YARD[b0].length | 0], yx, yy, r() * 6.28); }
    }
    if (s.i % 34 === 17 && orHash(e.ix + s.i, e.iy, 83 + e.d) < 0.6 && orBiome(s.x, s.y) === 5) for (let q = 0; q < 6; q++) {   // a floating market moored beside the bridge
      const a = q * 1.05 + orHash(s.i, q, 84) * 0.6, d = e.hw + 22 + orHash(q, s.i, 85) * 26, x = s.x + Math.cos(a) * d, y = s.y + Math.sin(a) * d;
      if (inside(x, y) && orBiome(x, y) === 5 && verge(x, y) > 12) put('market' + q % 3, x, y, a + 1.57, 0, true);
    }
    if (k % 12 === 3) {
      const side = s.i % 24 < 12 ? 1 : -1, x = s.x - s.ty * side * (e.hw + 7), y = s.y + s.tx * side * (e.hw + 7);
      if (inside(x, y) && verge(x, y) > 4 && orBiome(x, y) < 5) put('lantern', x, y, along + (side > 0 ? Math.PI : 0));
    }
  }
  if (!c.road.length && orHash(c.cx, c.cy, 41) < 0.16 && orBiome(c.x + 128, c.y + 128) === 0 && !crowded(c.x + 128, c.y + 120, 40)) {   // a farm out in the fields
    put('barn', c.x + 128, c.y + 120, (r() * 4 | 0) * Math.PI / 2, 16);
    for (let i = 0; i < 6; i++) put('bale', c.x + 70 + r() * 120, c.y + 160 + r() * 50, r() * 6.28);
  }
  if (orHash(c.cx, c.cy, 43) < 0.2) { const x = c.x + 30 + r() * 196, y = c.y + 30 + r() * 196; if (orBiome(x, y) < 5 && verge(x, y) > 14 && !crowded(x, y, 14)) put('board', x, y, r() * 6.28, 10); }   // a bonus board to smash, somewhere off the road
  if (orHash(c.cx, c.cy, 44) < (orVariant(3, orVar(c.x + 128, c.y + 128)) && orBiome(c.x + 128, c.y + 128) === 3 ? 0.75 : 0.09)) { const x = c.x + 50 + r() * 156, y = c.y + 50 + r() * 156; if (verge(x, y) > 30 && !crowded(x, y, 30)) { const o = put('isle', x, y, r() * 6.28, 1, true); o.float = 30 + r() * 16; } }   // now and then an island hangs in the air
  // plants and rocks: one roll per small cell, thicker where a slow noise says there is a grove
  for (let gy = 0; gy < 12; gy++) for (let gx = 0; gx < 12; gx++) {
    const x = c.x + (gx + r()) * N / 12, y = c.y + (gy + r()) * N / 12, roll = r(), pick = r(), b = orBiome(x, y);
    if (b === 5) { if (roll < 0.014 && verge(x, y) > 40 && [[50, 0], [-50, 0], [0, 50], [0, -50]].every(o => orBiome(x + o[0], y + o[1]) === 5)) put('sailboat', x, y, pick * 6.28, 0, true); else if (roll < 0.3 && orVar(x, y) > 0.6 && verge(x, y) > 6) put('lily', x, y, pick * 6.28, 0, true); continue; }
    const vr = orVariant(b, orVar(x, y)), table = OR_FLORA_V[b + ',' + vr], grove = orNoise(x, y, 260, 40), dens = table ? [0, 0.16, 0.2, 0.3][vr] + (b === 1 ? 0.14 : 0) : [0.07 + (grove > 0.5 ? 0.34 : 0), 0.2 + grove * 0.55, 0.06, 0.08 + (grove > 0.5 ? 0.24 : 0), 0.07][b];
    if (roll > dens || verge(x, y) < 14 || crowded(x, y, 12)) continue;
    if (roll < 0.0035 && b !== 1 && b !== 3) { const a = pick * 6.28; put('ramp', x, y, Math.atan2(-Math.cos(a), Math.sin(a)), 20, true); c.ramps.push({ x: x - Math.cos(a) * 13, y: y - Math.sin(a) * 13, c: Math.cos(a), s: Math.sin(a) }); continue; }
    const kind = orWeighted(table || OR_FLORA[b], pick);
    put(kind, x, y, r() * 6.28, kind.startsWith('bigshroom') ? 6 : 0, OR_GHOSTS.has(kind));
  }
}

// ---------- painting a chunk's ground for the current season ----------
const OR_GROUND = [
  [0x6cbf4c, 0x57ad42, 0xbfa94a, 0xf1f4fb],                           // meadow
  [0x4a9c46, 0x3a8a3e, 0x8f7c3c, 0xe6ecf6],                           // forest floor
  [0xf2c888, 0xf5cc8a, 0xeebd80, 0xeedcb8],                           // desert: warm peach sand
  [0xf1f4fb, 0xc4d8b4, 0xecf0f8, 0xf7f9fd],                           // snowfield (thaws to tundra in summer)
  [0xf2d190, 0xf4d594, 0xecc888, 0xf2ecde],                           // beach
  [0x58cfcc, 0x4cc8c8, 0x52bcbc, 0xdcecf6],                           // lake at the shore (frozen in winter)
];
const OR_DEEP = [0x217cb8, 0x1e76b4, 0x226ca4];                       // and out in the middle
const OR_ROCK = [0xa89c94, 0x8f8a84, 0xd0704a, 0xa4a8bc, 0xd8c098];   // bare rock where the ground is too steep for anything to grow
// roads are paved with pale stone, not tarmac: cobbles for roads, broad flagstones edged in gold for the highways
const OR_ASPHALT = ['#4b4e58', '#4e515b', '#4a4b53', '#7d8290'], OR_LINE = ['#f1efe6', '#f3f1e8', '#ece8da', '#f6f8fc'], OR_WALK = ['#c6beb0', '#cac2b4', '#c0b6a4', '#e4e8f0'], OR_DIRT = ['#b08a5c', '#bd9664', '#a47c50', '#cfc8c0'];
const orPack = (c, k) => (255 << 24 | Math.min(255, (c & 255) * k) << 16 | Math.min(255, (c >> 8 & 255) * k) << 8 | Math.min(255, (c >> 16 & 255) * k)) >>> 0;
// Warmth, rain, lake-ness, height and a slow "brushstroke" noise on an 8px lattice over a chunk. It never changes, so it is
// worked out once and kept; painting (again each season) only has to blend between its corners.
function orLattice(c) {
  const Q = 8, M = OR_CH / Q + 2, F = new Float32Array(M * M * 6);
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
    const x = c.x + i * Q, y = c.y + j * Q, v = orFields(x, y), o = (j * M + i) * 6; let best = 1e9, hw = 0;
    for (const s of c.road) { const d = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y); if (d < best) { best = d; hw = s.e.hw; } }
    F[o] = v[0]; F[o + 1] = v[1]; F[o + 2] = v[2]; F[o + 3] = orHeight(x, y, v, clamp((hw + 44 - Math.sqrt(best)) / 30, 0, 1)); F[o + 4] = orNoise(x, y, 54, 45); F[o + 5] = orVar(x, y);
  }
  return F;
}
// Paving, drawn once per season as a tile and used as the 'paint' for a road: rows of stones, each its own shade.
const orPaving = {};
function orPave(colour, season, w, h) {
  const key = colour + season + w; if (orPaving[key]) return orPaving[key];
  const S = 48, t = mkCanvas(S, S), g = t.getContext('2d');
  g.fillStyle = colour; g.fillRect(0, 0, S, S); g.fillStyle = 'rgba(92,70,48,.34)'; g.fillRect(0, 0, S, S);         // the mortar between
  for (let row = 0; row * h < S; row++) for (let x = -w; x < S; ) {
    const ww = w - 2 + (orHash(x + 99, row, 86) * 5 | 0), x0 = x + (row & 1 ? w >> 1 : 0), tone = orHash(x, row, 87);
    for (const dx of [0, -S]) { g.fillStyle = colour; g.fillRect(x0 + dx, row * h, ww - 1, h - 1); g.fillStyle = tone > 0.5 ? `rgba(255,252,240,${(tone - 0.5) * 0.5})` : `rgba(90,66,44,${(0.5 - tone) * 0.36})`; g.fillRect(x0 + dx, row * h, ww - 1, h - 1); }   // and again one tile to the left, so the edges join
    x += ww;
  }
  return orPaving[key] = t;
}
// Tarmac: a dark tile with a fine grain of lighter and darker grit.
function orTarmac(colour, season) {
  const key = 'tar' + season; if (orPaving[key]) return orPaving[key];
  const S = 48, t = mkCanvas(S, S), g = t.getContext('2d'); g.fillStyle = colour; g.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const n = orHash(x, y, 88); if (n > 0.8) { g.fillStyle = `rgba(255,255,255,${(n - 0.8) * 0.5})`; g.fillRect(x, y, 1, 1); } else if (n < 0.22) { g.fillStyle = `rgba(0,0,0,${(0.22 - n) * 0.7})`; g.fillRect(x, y, 1, 1); } }
  return orPaving[key] = t;
}
const orMix = (a, b, t) => ((a >> 16 & 255) + ((b >> 16 & 255) - (a >> 16 & 255)) * t) << 16 | ((a >> 8 & 255) + ((b >> 8 & 255) - (a >> 8 & 255)) * t) << 8 | ((a & 255) + ((b & 255) - (a & 255)) * t);
function orPaint(c, season) { for (const step of orPaintJob(c, season)); }                         // all at once, when it cannot wait
// The ground is painted OR_RS pixels to the unit, which is a lot of pixels: so it is a job done a few rows at a time
// (it yields between bands), on a fresh canvas that only replaces the chunk's ground once it is finished.
function* orPaintJob(c, season) {
  const RS = OR_RS, N = OR_CH * RS + 1, cv = mkCanvas(N, N), g = cv.getContext('2d'), img = g.createImageData(N, N), px = new Uint32Array(img.data.buffer);
  const Q = 8, M = OR_CH / Q + 2, F = c.lat || (c.lat = orLattice(c));
  for (let y = 0; y < N; y += 2) { if (y && (y & 31) === 0) yield; for (let x = 0; x < N; x += 2) {     // in 2x2 blocks: one to the unit
    const xw = x / RS, yw = y / RS, i = xw >> 3, j = yw >> 3, u = (xw - i * 8) / 8, v = (yw - j * 8) / 8, o = (j * M + i) * 6, o2 = o + M * 6, wx = c.x + xw, wy = c.y + yw, n = orHash(c.x * RS + x, c.y * RS + y, 77), n2 = n * 61.7 % 1;
    const k00 = (1 - u) * (1 - v), k10 = u * (1 - v), k01 = (1 - u) * v, k11 = u * v, lat = k => F[o + k] * k00 + F[o + 6 + k] * k10 + F[o2 + k] * k01 + F[o2 + 6 + k] * k11;
    const lake = lat(2), b = orPick(lat(0) + (n - 0.5) * 0.012, lat(1) + (n - 0.5) * 0.012, lake + (n2 - 0.5) * 0.005), h = lat(3), brush = lat(4), vr = orVariant(b, lat(5) + (n - 0.5) * 0.02);
    const sx = (F[o + 9] - F[o + 3] + F[o2 + 9] - F[o2 + 3]) / (2 * Q), sy = (F[o2 + 3] - F[o + 3] + F[o2 + 9] - F[o + 9]) / (2 * Q);   // which way the ground slopes here
    // painted, not printed: the colour steps between a few tones in broad soft strokes, with only a little grain on top
    let col = OR_GROUND[b][season], k = 0.92 + ((brush + (n - 0.5) * 0.08) * 5 | 0) * 0.04 + n * 0.03;
    if (vr && (season < 3 || b === 3 || (b === 2 && vr === 2))) {     // the stranger country has its own ground
      if (b === 0 && vr === 1) { if (Math.sin((wx * 0.5 + wy * 0.87) / 4.4) > 0.15) col = n2 > 0.5 ? 0xb090e8 : 0x9a7ad8; }                       // rows of lavender
      else if (b === 0 && vr === 3) { col = ((h / 5 | 0) & 1) ? (n2 > 0.4 ? 0x3f9a5a : 0x56b05a) : 0xa8dc7a; }                                      // tea in rows that follow the hill
      else if (b === 0) { if (Math.sin((wx * 0.87 - wy * 0.5) / 4.4) > 0.3) col = n2 > 0.72 ? 0xf8d040 : 0x6cb858; }                                // rows of sunflowers
      else if (b === 1 && vr === 1) col = n2 > 0.97 ? 0xa8f0ff : orMix(col, 0x3a5f84, 0.55);                                                       // dusk-blue floor, glowing spores
      else if (b === 1) col = orMix(col, 0xc4e09a, 0.5);                                                                                           // pale bamboo litter
      else if (b === 2 && vr === 2) { const crack = Math.abs(orNoise(wx, wy, 38, 70) - 0.5); col = crack < 0.012 ? 0xfff0a0 : crack < 0.03 ? 0xf07a2a : crack < 0.05 ? 0x7a3028 : n2 > 0.5 ? 0x3a3038 : 0x453a44; k = 1; }   // black rock, and fire in the cracks
      else if (b === 2) col = orMix(col, 0xe090c0, 0.5);
      else if (b === 3) { col = ((brush * 7 | 0) & 1) ? 0xffffff : 0xe6eefc; k = 0.97 + n * 0.03; }                                                // the top of the clouds                                                                                           // rose sand
      else if (b === 5) col = orMix(col, 0x6ac8a0, 0.4);                                                                                           // green, still water
    }
    if (b < 5 && !(b === 3 && vr) && sx * sx + sy * sy > (b === 2 ? 0.62 : 1.15)) { col = season === 3 && n2 > 0.5 ? 0xf2f4fa : OR_ROCK[b]; k = (0.88 + n * 0.12) * ((h / 5 | 0) & 1 ? 0.93 : 1.05); }   // a cliff: banded rock
    else if (b < 2 && season < 2 && n2 < (b ? 0.012 : 0.03)) { col = [0xf8a8c8, 0xfff0a0, 0xffffff, 0xc8a8f8, 0xff9a6a][n * 5 | 0]; k = 1; }   // wildflowers
    else if (b < 2 && season === 2 && n2 < 0.04) { col = n > 0.5 ? 0xe0603a : 0xf0a040; k = 1; }                       // fallen leaves
    else if (b < 2 && n2 > 0.93) k *= 0.88;                                                                            // tufts of longer grass
    else if (b < 2 && n2 > 0.86) k *= 1.07;                                                                            // and blades that catch the light
    else if (b === 2) k += Math.sin((wx + wy * 0.6) / 7 + orNoise(wx, wy, 90, 8) * 6) * 0.03;                          // wind ripples in the sand
    else if (b === 5 && season < 3) {                                                                                  // water: pale and clear at the shore, deepening further out
      col = orMix(col, OR_DEEP[season], clamp((0.275 - lake) / 0.07, 0, 1)); k = 0.97 + n * 0.04;
      if (lake > 0.268 && n2 > 0.55) { col = 0xffffff; k = 1; } else if (n2 > 0.8 && (Math.floor(wy) + (orHash(wx >> 3, 0, 9) * 6 | 0)) % 6 === 0) k += 0.1;   // foam, and wavelets
    }
    else if (b === 5 && n2 < 0.012) k -= 0.08;                                                                         // cracks in the ice
    else if (b === 3 && n2 < 0.012) k = 1.06;
    if (b < 5) k *= clamp(1 + (sx + sy) * 0.42, 0.62, 1.2) * (1 + Math.min(0.07, h / 4000));                            // lit from the north-west, so hills and hollows show
    const p = orPack(col, k), at = y * N + x;
    px[at] = p; if (x + 1 < N) px[at + 1] = p;
    if (y + 1 < N) { px[at + N] = p; if (x + 1 < N) px[at + N + 1] = p; }
  } }
  g.setTransform(1, 0, 0, 1, 0, 0); g.putImageData(img, 0, 0);
  g.setTransform(RS, 0, 0, RS, -c.x * RS, -c.y * RS); g.lineCap = 'butt'; g.lineJoin = 'round';
  const fine = p => { p.setTransform(new DOMMatrix().scale(1 / RS)); return p; };                 // tiles are drawn a pixel to the pixel, not to the unit
  const line = (e, from, to, w, col, dash, off) => {                  // a stroke along a road, optionally `off` px to one side of its centre
    g.beginPath(); for (let i = from; i <= to; i++) { const p = e.pts[i]; g.lineTo(p.x - p.ty * (off || 0), p.y + p.tx * (off || 0)); }
    g.lineWidth = w; g.strokeStyle = col; g.setLineDash(dash || []); g.stroke();
  };
  const all = (t, fn) => { for (const e of c.edges) if (e.type === t) fn(e, e.pts.length - 1); }, tar = OR_ASPHALT[season];
  for (const e of c.edges) {                                          // bridges: planks wherever the road is over water
    if (!e.wet) e.wet = e.pts.map(p => orBiome(p.x, p.y) === 5);
    for (let i = 0; i < e.pts.length; i++) if (e.wet[i]) { let j = i; while (j + 1 < e.pts.length && e.wet[j + 1]) j++; line(e, Math.max(0, i - 1), Math.min(e.pts.length - 1, j + 1), e.hw * 2 + 12, '#8a6a4a'); i = j; }
  }
  all(0, (e, n) => { const w = e.hw * 2; line(e, 0, n, w + 6, 'rgba(46,38,26,.16)'); line(e, 0, n, w, OR_DIRT[season]); line(e, 0, n, w - 10, 'rgba(255,240,210,.1)'); for (const o of [-e.hw * 0.36, e.hw * 0.36]) line(e, 0, n, 3, 'rgba(40,28,16,.22)', [14, 5], o); });
  // roads are tarmac: a dashed white line down the middle, a solid one along each edge, and red and white kerbs round the bends
  const tarmac = fine(g.createPattern(orTarmac(tar, season), 'repeat')), walk = g.createPattern(orPave(OR_WALK[season], season, 9, 8), 'repeat'), white = OR_LINE[season];
  const under = (e, n, w) => { line(e, 0, n, w + 14, season === 3 ? 'rgba(255,255,255,.18)' : 'rgba(30,40,24,.12)'); line(e, 0, n, w + 6, season === 3 ? 'rgba(255,255,255,.35)' : 'rgba(30,40,24,.3)'); };
  all(1, (e, n) => under(e, n, e.hw * 2));
  all(1, (e, n) => {
    line(e, 0, n, e.hw * 2, tarmac);
    for (const o of [-e.hw / 2, e.hw / 2]) line(e, 0, n, 9, 'rgba(0,0,0,.07)', null, o);                              // where the wheels run
    line(e, 0, n, 2, white, [10, 10]); for (const o of [-e.hw + 4, e.hw - 4]) line(e, 0, n, 2, white, null, o);
    if (!e.bends) { e.bends = []; for (let i = 0, from = -1; i <= n; i++) { const p = e.pts[i], q = e.pts[Math.min(n, i + 4)], sharp = i < n && Math.abs(p.tx * q.ty - p.ty * q.tx) > 0.1; if (sharp && from < 0) from = i; else if (!sharp && from >= 0) { if (i - from > 5) e.bends.push([Math.max(0, from - 3), Math.min(n, i + 3)]); from = -1; } } }
    for (const [i0, i1] of e.bends) for (const o of [-e.hw + 1, e.hw - 1]) { line(e, i0, i1, 6, '#f2efe8', null, o); line(e, i0, i1, 6, '#d6343c', [9, 9], o); }
  });
  all(2, (e, n) => under(e, n, e.hw * 2));
  all(2, (e, n) => {                                                  // the highway: two lanes each way between paved walks
    const hw = e.hw - 8;
    line(e, 0, n, e.hw * 2, walk); line(e, 0, n, hw * 2 + 3, 'rgba(60,56,50,.55)'); line(e, 0, n, hw * 2, tarmac);
    for (const o of [-hw * 0.75, -hw * 0.25, hw * 0.25, hw * 0.75]) line(e, 0, n, 9, 'rgba(0,0,0,.06)', null, o);
    for (const o of [-1.5, 1.5]) line(e, 0, n, 1.5, season === 3 ? white : '#f0c850', null, o);
    for (const o of [-hw / 2, hw / 2]) line(e, 0, n, 2, white, [10, 12], o);
    for (const o of [-hw + 3, hw - 3]) line(e, 0, n, 2, white, null, o);
  });
  for (const e of c.edges) if (e.rainbow) for (let i = 0; i < e.pts.length; i++) if (e.wet[i]) {   // a rainbow instead of a bridge
    let j = i; while (j + 1 < e.pts.length && e.wet[j + 1]) j++;
    line(e, Math.max(0, i - 1), Math.min(e.pts.length - 1, j + 1), e.hw * 2 + 14, 'rgba(255,255,255,.9)');
    ['#f07a8a', '#f8a850', '#f8e060', '#7cd88a', '#6cc0f0', '#a890f0'].forEach((col, q) => line(e, Math.max(0, i - 1), Math.min(e.pts.length - 1, j + 1), e.hw * 2 / 6 + 0.6, col, null, (q - 2.5) * e.hw / 3));
    i = j;
  }
  for (const e of c.edges) if (e.zone) for (const o of [-e.hw, e.hw]) line(e, e.zone[0], e.zone[1], 3, '#ff8a3a', [6, 6], o);   // drift zone: orange kerbs
  g.setLineDash([]);
  for (const n of c.nodes) { g.fillStyle = n.dirt ? OR_DIRT[season] : tarmac; g.beginPath(); g.arc(n.x, n.y, n.r > 40 ? n.r - 8 : n.r, 0, 7); g.fill(); }
  for (const race of c.races) {                                       // a chequered start line
    const p = race.e.pts[race.i];
    for (let a = -race.e.hw; a < race.e.hw; a += 4) for (let b = 0; b < 2; b++) { g.fillStyle = ((a / 4 | 0) + b) & 1 ? '#f4f1e6' : '#1b1b22'; g.fillRect((p.x - p.ty * a + p.tx * (b * 4 - 4)) | 0, (p.y + p.tx * a + p.ty * (b * 4 - 4)) | 0, 4, 4); }
  }
  for (let i = 0; i < 900; i++) { const s = c.road[orHash(i, c.cx, 60 + c.cy) * c.road.length | 0]; if (!s) break; const o = (orHash(i, c.cy, 61) - 0.5) * (s.e.hw * 2 - 4); g.fillStyle = orHash(i, 3, 62) > 0.5 ? 'rgba(0,0,0,.14)' : 'rgba(255,255,255,.1)'; g.fillRect(s.x - s.ty * o | 0, s.y + s.tx * o | 0, 3, 2); }   // individual stones
  g.setTransform(1, 0, 0, 1, 0, 0);
  c.ground = cv; c.gv = season; c.pj = null;
}
