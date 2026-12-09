// Gullwind Isles: the hand-made Gullwind Coast, unchanged, at the head of a bay in a much bigger island laid out from a number
// (isles-plan.js). This file only draws what the plan says: the land, the roads, the ways up and across, the buildings, the dressing.
// Everything static is merged into one batch per texture (solid batches also split into 64 m squares, so walking's ray casts stay
// cheap), which keeps the whole island to a few hundred draw calls however many houses it has.
import * as T from 'three';
import { ASSETS, box, cyl, at, mapWorld } from './assets.js';
import { COAST_DEF } from './waker-world.js';
import { BUILDING_MODEL } from './waker-isles-models.js';
import { planIsles, CORE, Y } from './isles-plan.js';
export { planIsles, validatePlan, planData, TRADES } from './isles-plan.js';

// #asset=waker_isles with no number: a new island every visit (app.js reads the address after this runs)
if (typeof location !== 'undefined' && typeof history !== 'undefined' && location.hash) {
  const h = new URLSearchParams(location.hash.slice(1));
  if (h.get('asset') === 'waker_isles' && !h.get('wseed')) { h.set('wseed', String(1 + Math.floor(Math.random() * 99999))); history.replaceState(null, '', location.pathname + location.search + '#' + h.toString()); }
}

const flat = (c) => ({ material: 'flatcolor', colorA: c });
const BEACH_Y = 0.22; // a little under the old coast's sand, so where the two meet the old one shows
const CHUNK = 64;
const shade = (c, k) => c.map((v) => Math.max(0, Math.min(1, v * k)));
const paint = (material, c) => ({ material, colorA: c, colorB: shade(c, 0.78), colorC: shade(c, 1.12) });

/** Geometry gathered by texture and merged at the end; solid pieces also by 64 m square. */
class Batches {
  constructor() { this.map = new Map(); this.tris = 0; }
  add(g, spec, o = {}) {
    if (g.index) g = g.toNonIndexed(); if (!g.attributes.normal) g.computeVertexNormals();
    let chunk = ''; if (!o.nonsolid) { g.computeBoundingBox(); const b = g.boundingBox; chunk = Math.floor((b.min.x + b.max.x) / 2 / CHUNK) + ',' + Math.floor((b.min.z + b.max.z) / 2 / CHUNK); }
    const key = JSON.stringify(spec) + (o.nonsolid ? '|n' : '|s') + (o.double ? 'd' : '') + '|' + chunk;
    let e = this.map.get(key); if (!e) this.map.set(key, (e = { spec, nonsolid: !!o.nonsolid, double: !!o.double, list: [] }));
    e.list.push(g); this.tris += g.attributes.position.count / 3;
  }
  flush(w) {
    for (const e of this.map.values()) {
      let n = 0; for (const g of e.list) n += g.attributes.position.count;
      const P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2); let o = 0;
      for (const g of e.list) { const c = g.attributes.position.count; P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3); if (g.attributes.uv) U.set(g.attributes.uv.array, o * 2); o += c; g.dispose(); }
      const m = new T.BufferGeometry(); m.setAttribute('position', new T.BufferAttribute(P, 3)); m.setAttribute('normal', new T.BufferAttribute(N, 3)); m.setAttribute('uv', new T.BufferAttribute(U, 2));
      w.add(m, e.spec, { nonsolid: e.nonsolid, double: e.double });
    }
    this.map.clear();
  }
}
/** Each model built once, then copied: placed with a turn, a size and its own paints. */
const MODEL_CACHE = new Map();
function modelParts(name) { if (!MODEL_CACHE.has(name)) MODEL_CACHE.set(name, ASSETS[name].build(1)); return MODEL_CACHE.get(name); }
function place(batches, name, x, y, z, ry = 0, s = 1, over = {}) {
  const a = ASSETS[name]; for (const p of modelParts(name)) { const g = p.geometry.clone(); if (s !== 1) g.scale(s, s, s); if (ry) g.rotateY(ry); g.translate(x, y, z); batches.add(g, over[p.slot] ?? a.slots[p.slot], { nonsolid: !!p.nonsolid, double: !!(p.double || p.geometry.userData.double) }); }
}

// ---- ground: faces, cliff walls, grassy lips, foam, strips
function face(points, y, rep = 8) { const s = new T.Shape(points.map(([x, z]) => new T.Vector2(x, -z))), g = new T.ShapeGeometry(s).toNonIndexed(); g.rotateX(-Math.PI / 2); g.translate(0, y, 0); return mapWorld(g, rep); }
/** A wall quad [top a, top b, foot a, foot b] turned so its face looks along (ox, oz): walls are drawn one side only. */
function orient(q, ox, oz) { const tx = q[1].p[0] - q[0].p[0], tz = q[1].p[2] - q[0].p[2]; return tz * ox - tx * oz >= 0 ? q : [q[1], q[0], q[3], q[2]]; }
function quads(list) { const P = [], U = []; for (const q of list) for (const k of [0, 1, 2, 1, 3, 2]) { P.push(...q[k].p); U.push(...q[k].uv); } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); g.computeVertexNormals(); return g; }
/** Cliff walls along a run of points (open or closed), from top down to bottom, the foot pushed out by spread metres away from c. */
function walls(points, top, bottom, spread, c, closed = true) {
  const list = []; let run = 0; const out = (p, k) => { const dx = p[0] - c[0], dz = p[1] - c[1], l = Math.hypot(dx, dz) || 1; return [p[0] + (dx / l) * k, p[1] + (dz / l) * k]; };
  const n = closed ? points.length : points.length - 1;
  for (let i = 0; i < n; i++) { const a = points[i], b = points[(i + 1) % points.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]), a2 = out(a, spread), b2 = out(b, spread), h = (top - bottom) / 4;
    list.push(orient([{ p: [a[0], top, a[1]], uv: [run / 9, h] }, { p: [b[0], top, b[1]], uv: [(run + len) / 9, h] }, { p: [a2[0], bottom, a2[1]], uv: [run / 9, 0] }, { p: [b2[0], bottom, b2[1]], uv: [(run + len) / 9, 0] }], (a[0] + b[0]) / 2 - c[0], (a[1] + b[1]) / 2 - c[1])); run += len; }
  return quads(list);
}
function lip(points, y, c, closed = true) {
  const list = []; const n = closed ? points.length : points.length - 1;
  for (let i = 0; i < n; i++) { const a = points[i], b = points[(i + 1) % points.length], o = (p, k) => { const dx = p[0] - c[0], dz = p[1] - c[1], l = Math.hypot(dx, dz) || 1; return [p[0] + (dx / l) * k, p[1] + (dz / l) * k]; }, d = 0.25 + 0.2 * (0.5 + 0.5 * Math.sin(i * 2.7)), a1 = o(a, 0.02), b1 = o(b, 0.02), a2 = o(a, 0.06), b2 = o(b, 0.06);
    list.push(orient([{ p: [a1[0], y + 0.01, a1[1]], uv: [0, 1] }, { p: [b1[0], y + 0.01, b1[1]], uv: [1, 1] }, { p: [a2[0], y - d, a2[1]], uv: [0, 0] }, { p: [b2[0], y - 0.22, b2[1]], uv: [1, 0] }], (a[0] + b[0]) / 2 - c[0], (a[1] + b[1]) / 2 - c[1])); }
  return quads(list);
}
/** A flat band along a polyline, mitred at the bends, mapped by world position (so overlapping bands of one texture meet seamlessly). */
function ribbon(points, width, rep = 3) {
  const P = [], U = [];
  const side = points.map((p, i) => { const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)]; let dx = b[0] - a[0], dz = b[2] - a[2]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; let m = 1; if (i > 0 && i < points.length - 1) { const ex = p[0] - a[0], ez = p[2] - a[2], el = Math.hypot(ex, ez) || 1; m = 1 / Math.max(0.6, Math.abs(-dz * (-ez / el) + dx * (ex / el))); } return [-dz * (width / 2) * m, dx * (width / 2) * m]; });
  for (let i = 0; i < points.length - 1; i++) { const a = points[i], b = points[i + 1], sa = side[i], sb = side[i + 1], v = [[a[0] + sa[0], a[1], a[2] + sa[1]], [a[0] - sa[0], a[1], a[2] - sa[1]], [b[0] + sb[0], b[1], b[2] + sb[1]], [b[0] - sb[0], b[1], b[2] - sb[1]]];
    for (const k of [0, 2, 1, 1, 2, 3]) { P.push(...v[k]); U.push(v[k][0] / rep, v[k][2] / rep); } }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); g.computeVertexNormals();
  // a band laid the wrong way round faces down: turn it over
  if (g.attributes.normal.getY(0) < 0) { const p = g.attributes.position; for (let i = 0; i < p.count; i += 3) for (const k of [0, 1, 2]) { const t = p.getComponent(i + 1, k); p.setComponent(i + 1, k, p.getComponent(i + 2, k)); p.setComponent(i + 2, k, t); } g.computeVertexNormals(); }
  return g;
}
const disc = (x, y, z, r, rep = 3, seg = 10) => { const P = [], U = []; for (let i = 0; i < seg; i++) { const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2, v = [[x, y, z], [x + Math.sin(a1) * r, y, z + Math.cos(a1) * r], [x + Math.sin(a0) * r, y, z + Math.cos(a0) * r]]; for (const q of v) { P.push(...q); U.push(q[0] / rep, q[2] / rep); } } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); g.computeVertexNormals(); return g; };
/** Side walls under a ramp or causeway, from its edges down to the ground it climbs from. */
function rampSides(pts, w, bottom) {
  const list = [];
  for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1, nx = (-dz / l) * (w / 2), nz = (dx / l) * (w / 2);
    for (const sd of [1, -1]) { const A = [a[0] + sd * nx, a[2] + sd * nz], Bq = [b[0] + sd * nx, b[2] + sd * nz], q = [{ p: [A[0], a[1], A[1]], uv: [0, a[1] / 4] }, { p: [Bq[0], b[1], Bq[1]], uv: [l / 8, b[1] / 4] }, { p: [A[0], bottom, A[1]], uv: [0, bottom / 4] }, { p: [Bq[0], bottom, Bq[1]], uv: [l / 8, bottom / 4] }]; list.push(orient(q, sd * nx, sd * nz)); } }
  return quads(list);
}
const subdivideLine = (pts, step) => { const out = [pts[0]]; for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], l = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(1, Math.ceil(l / step)); for (let k = 1; k <= n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n, a[2] + ((b[2] - a[2]) * k) / n]); } return out; };

const PROP_MODEL = { stall: 'waker_stall', well: 'waker_well', tree: 'waker_tree', pine: 'waker_pine', palm: 'waker_palm', bush: 'waker_bush', rock: 'waker_rock', flowers: 'waker_flowers', barrel: 'waker_barrels', barrels: 'waker_barrels', crate: 'waker_crates', crates: 'waker_crates', washing: 'waker_washing', bollard: 'waker_bollard', netrack: 'waker_netrack', lamp: 'waker_lamp', bench: 'waker_bench', signpost: 'waker_signpost', woodpile: 'waker_woodpile', cart: 'waker_cart', beehive: 'waker_beehive', haystack: 'waker_haystack', windmill: 'waker_windmill', lighthouse: 'waker_lighthouse', beacon: 'waker_beacon', fruittree: 'waker_fruittree', rowboat: 'waker_rowboat', skiff: 'waker_skiff', sailboat: 'waker_boat', fishingboat: 'waker_fishingboat' };
const PROP_SCALE = { barrel: 0.75, crate: 0.8 };
const CROP = [[0.86, 0.76, 0.36], [0.5, 0.7, 0.3], [0.78, 0.72, 0.4], [0.55, 0.62, 0.75]];

export const ISLES_DEF = {
  label: 'Gullwind Isles · generated island round the coast', style: 'ww', hero: 'wayfarer', sky: 0x59b7d6, fog: [150, 390], seeded: true,
  view: [[150, 150, 190], [0, 0, 0]], spawn: CORE.spawn, light: { sun: [1, 1, 0.9], shade: [0.4, 0.5, 0.6] },
  build(w) {
    const t0 = Date.now(), plan = planIsles(w.seed), B = new Batches(), pal = plan.palette;
    w.extent?.(150);
    // the old village first, exactly as authored; its own meadow face is left out (the island's covers it) and its far-off islands too (the island is there now)
    const core = new Proxy(w, { get(target, k) {
      if (k === 'add') return (g, spec, o = {}) => { g.computeBoundingBox(); const b = g.boundingBox; if (spec === 'ww_meadow' && !o.nonsolid && b.min.y === 1.6 && b.max.y === 1.6) return; if (Math.hypot((b.min.x + b.max.x) / 2, (b.min.z + b.max.z) / 2) > 70) return; B.add(g, spec, o); };
      // its houses, trees and jars go into the batches too; only the people and the gems stay pieces of their own. A palm the island's meadow buried stands on it.
      if (k === 'put') return (name, x, y, z, ry = 0, s = 1, over = {}, ent = null) => { const h = plan.surfaceAt(x, z); if (h != null && h > y + 0.3) y = h; if (ent) return target.put(name, x, y, z, ry, s, over, ent); place(B, name, x, y, z, ry, s, over); };
      return target[k];
    } });
    COAST_DEF.build(core);

    // ---- land: the island's meadow (one face, the old village's ground inside it), its cliffs and quay walls, the beach, the foam
    const O = plan.outline, n = O.length, pt = (r, th) => [Math.sin(th) * r, Math.cos(th) * r], own = O.map((o) => o.own);
    B.add(face(plan.main, Y.meadow), 'ww_meadow');
    const runs = (flags) => { const out = []; let cur = null; const start = flags.findIndex((f, i) => f && !flags[(i - 1 + n) % n]); if (start < 0) return flags.every(Boolean) ? [[...Array(n).keys(), 0]] : []; for (let k = 0; k <= n; k++) { const i = (start + k) % n; if (flags[i]) { if (!cur) cur = []; cur.push(i); } else if (cur) { out.push(cur); cur = null; } } if (cur) out.push(cur); return out; };
    const quay = (o) => o.rb - o.r < 0.3;
    for (const run of runs(own)) {
      const pts = run.map((i) => pt(O[i].r, O[i].th)), bpts = run.map((i) => pt(O[i].rb, O[i].th));
      // the meadow's edge: a cliff to the sand, or a stone quay wall straight into the sea
      let seg = [run[0]]; const flush = (q) => { if (seg.length > 1) { const P = seg.map((i) => pt(O[i].r, O[i].th)); B.add(walls(P, Y.meadow, q ? -3 : BEACH_Y, q ? 0.05 : 0.4, [0, 0], false), q ? 'ww_stonewall' : 'ww_cliff'); B.add(lip(P, Y.meadow + 0.005, [0, 0], false), 'ww_meadow', { nonsolid: true }); } };
      for (let k = 1; k < run.length; k++) { const i = run[k], prev = run[k - 1]; seg.push(i); if (quay(O[i]) !== quay(O[prev])) { flush(quay(O[prev])); seg = [i]; } } flush(quay(O[run[run.length - 1]]));
      // the sand: a strip between the meadow's foot and the beach's edge, then the beach's own wall down to the sea floor, and the surf
      const list = []; for (let k = 1; k < run.length; k++) { const a = run[k - 1], b = run[k]; if (O[a].rb - O[a].r < 0.1 && O[b].rb - O[b].r < 0.1) continue; const A0 = pt(O[a].r + 0.3, O[a].th), B0 = pt(O[b].r + 0.3, O[b].th), A1 = pt(O[a].rb, O[a].th), B1 = pt(O[b].rb, O[b].th); list.push([{ p: [A0[0], BEACH_Y, A0[1]], uv: [A0[0] / 8, -A0[1] / 8] }, { p: [B0[0], BEACH_Y, B0[1]], uv: [B0[0] / 8, -B0[1] / 8] }, { p: [A1[0], BEACH_Y, A1[1]], uv: [A1[0] / 8, -A1[1] / 8] }, { p: [B1[0], BEACH_Y, B1[1]], uv: [B1[0] / 8, -B1[1] / 8] }]); }
      if (list.length) { const g = quads(list); if (g.attributes.normal.getY(0) < 0) { const p = g.attributes.position; for (let i = 0; i < p.count; i += 3) for (const c of [0, 1, 2]) { const t = p.getComponent(i + 1, c); p.setComponent(i + 1, c, p.getComponent(i + 2, c)); p.setComponent(i + 2, c, t); } g.computeVertexNormals(); } B.add(g, 'sand'); }
      B.add(walls(bpts, BEACH_Y, -3, 1.2, [0, 0], false), 'ww_cliff');
      B.add(ribbon(bpts.map(([x, z]) => { const l = Math.hypot(x, z); return [x * (1 + 0.3 / l), -0.23, z * (1 + 0.3 / l)]; }), 0.36, 6), flat([0.92, 0.98, 0.88]), { nonsolid: true });
    }
    // the islet
    const I = plan.islet; B.add(face(I.pts, Y.meadow), 'ww_meadow'); B.add(walls(I.pts, Y.meadow, BEACH_Y, 0.4, I.c), 'ww_cliff'); B.add(lip(I.pts, Y.meadow + 0.005, I.c), 'ww_meadow', { nonsolid: true });
    B.add(face(I.beach, BEACH_Y), 'sand'); B.add(walls(I.beach, BEACH_Y, -3, 1.2, I.c), 'ww_cliff');
    B.add(ribbon([...I.beach, I.beach[0]].map(([x, z]) => { const dx = x - I.c[0], dz = z - I.c[1], l = Math.hypot(dx, dz); return [x + (dx / l) * 0.3, -0.23, z + (dz / l) * 0.3]; }), 0.36, 6), flat([0.92, 0.98, 0.88]), { nonsolid: true });
    // shelves: the headland's tiers, the terraces
    for (const sh of plan.shelves) { if (sh.authored || !sh.pts.length) continue; const below = plan.shelves.find((q) => q.id === sh.parent)?.y ?? Y.meadow; B.add(face(sh.pts, sh.y), 'ww_meadow'); B.add(walls(sh.pts, sh.y, below - 0.05, 0.25, sh.c), 'ww_cliff'); B.add(lip(sh.pts, sh.y + 0.005, sh.c), 'ww_meadow', { nonsolid: true }); }
    // sea floor beyond the old village's own
    B.add(at(box(420, 0.15, 420), 0, -4.1, 0), 'sand', { nonsolid: true });

    // ---- roads: sandy lanes in the country, cobbles in the harbour town; the old village keeps its own paths
    const cob = (d) => d === 'harbour' || d === 'market';
    for (const r of plan.roads) { if (r.authored) continue; const pts = r.pts.map(([x, y, z]) => [x, y + 0.03, z]), c = cob(r.district), spec = c ? 'ww_cobble' : 'sand', rep = c ? 1.6 : 3; B.add(ribbon(pts, r.w, rep), spec, { nonsolid: true }); for (const p of [pts[0], pts[pts.length - 1]]) B.add(disc(p[0], p[1] + 0.002, p[2], r.w / 2, rep), spec, { nonsolid: true }); }
    const N = plan.graph.nodes; for (const [a, b] of plan.graph.edges) { const A = N[a], Bn = N[b]; if (A.kind !== 'door' && Bn.kind !== 'door') continue; if (Math.hypot(A.x, A.z) < 26 && plan.districtAt(A.x, A.z) === 'core') continue; B.add(ribbon([[A.x, A.y + 0.026, A.z], [Bn.x, Bn.y + 0.026, Bn.z]], 1.1), 'sand', { nonsolid: true }); }
    // the market square's paving, the quay's apron
    { const m = plan.market; B.add(disc(m.at[0], Y.meadow + 0.035, m.at[1], m.r, 1.6, 28), 'ww_cobble', { nonsolid: true }); }
    { const W = plan.quay.wall, ap = W.map((p, i) => { const a = W[Math.max(0, i - 1)], b = W[Math.min(W.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; let nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l; if (plan.surfaceAt(p[0] + nx * 3, p[1] + nz * 3) == null) { nx = -nx; nz = -nz; } return [p[0] + nx * 2.75, Y.meadow + 0.028, p[1] + nz * 2.75]; });
      B.add(ribbon(ap, 5.4, 1.6), 'ww_cobble', { nonsolid: true }); } // the quay's paved apron, from the wall to the street
    // ---- ways between levels: ramps with cliff sides, the cove's paths, the footbridge, the jetties
    for (const l of plan.links) {
      if (l.authored) continue;
      if (l.kind === 'ramp') { B.add(ribbon(l.pts, l.w), 'sand'); const lo = Math.min(...l.pts.map((p) => p[1])) - 0.03; B.add(rampSides(l.pts, l.w, lo - 0.05), 'ww_cliff', { nonsolid: true }); }
      if (l.kind === 'bridge') {
        const pts = subdivideLine(l.pts, 1); B.add(ribbon(pts.map(([x, y, z]) => [x, y + 0.02, z]), l.w), 'ww_planks'); B.add(rampSides(pts.map(([x, y, z]) => [x, y + 0.02, z]), l.w, Math.min(...pts.map((p) => p[1])) - 0.25), 'ww_timber', { nonsolid: true });
        const a = l.pts[0], b = l.pts[l.pts.length - 1], dx = b[0] - a[0], dz = b[2] - a[2], len = Math.hypot(dx, dz), nx = -dz / len, nz = dx / len;
        for (const sd of [1, -1]) { const rail = pts.map(([x, y, z]) => [x + nx * sd * (l.w / 2 - 0.08), y + 0.9, z + nz * sd * (l.w / 2 - 0.08)]); for (let i = 1; i < rail.length; i++) { const p = rail[i - 1], q = rail[i], g = box(0.08, 0.08, Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) + 0.04); g.lookAt(new T.Vector3(q[0] - p[0], q[1] - p[1], q[2] - p[2])); g.translate((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2); B.add(g, 'ww_timber', { nonsolid: true }); }
          for (let i = 0; i < pts.length; i += 2) { const [x, y, z] = pts[i]; B.add(at(box(0.12, 0.95, 0.12), x + nx * sd * (l.w / 2 - 0.08), y + 0.47, z + nz * sd * (l.w / 2 - 0.08)), 'ww_timber', { nonsolid: true }); } }
        for (const t of [0.3, 0.5, 0.7]) { const [x, y, z] = pts[Math.round(t * (pts.length - 1))]; B.add(at(box(0.35, y + 3, 0.35), x, (y - 3) / 2, z), 'ww_timber', { nonsolid: true }); }
      }
    }
    for (const d of plan.decks) { if (d.kind === 'dock') continue; const g = box(d.hw * 2, 0.26, d.hl * 2, 3); g.rotateY(d.ry); g.translate(d.x, d.top - 0.13, d.z); B.add(mapWorld(g, 2), 'ww_planks'); const c = Math.cos(d.ry), s = Math.sin(d.ry);
      for (let lz = -d.hl + 1; lz <= d.hl; lz += 2.6) for (const lx of [-d.hw + 0.1, d.hw - 0.1]) { const x = d.x + lx * c + lz * s, z = d.z - lx * s + lz * c; B.add(at(box(0.24, d.top + 2.4, 0.24), x, (d.top + 0.25 - 2.4) / 2 + 0.0, z), 'ww_timber', { nonsolid: true }); } }

    // ---- fields and pastures
    for (const p of plan.plots) { const g = new T.PlaneGeometry(p.w, p.d, 1, 1).toNonIndexed(); g.rotateX(-Math.PI / 2); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * p.w / 2.5, uv.getY(i) * p.d / 2.5); g.rotateY(p.ry); g.translate(p.x, p.y + 0.04, p.z); B.add(g, paint('ww_crop', CROP[p.crop]), { nonsolid: true }); }
    const fence = (cx, y, cz, w2, d2, ry, gate = true) => { const c = Math.cos(ry), s = Math.sin(ry), L = (lx, lz) => [cx + lx * c + lz * s, cz - lx * s + lz * c]; const sides = [[[-w2 / 2, -d2 / 2], [w2 / 2, -d2 / 2]], [[w2 / 2, -d2 / 2], [w2 / 2, d2 / 2]], [[w2 / 2, d2 / 2], [-w2 / 2, d2 / 2]], [[-w2 / 2, d2 / 2], [-w2 / 2, -d2 / 2]]];
      sides.forEach(([a, b], si) => { const len = Math.hypot(b[0] - a[0], b[1] - a[1]), nb = Math.max(1, Math.round(len / 2)); for (let k = 0; k < nb; k++) { const t = (k + 0.5) / nb; if (gate && si === 2 && Math.abs(t - 0.5) < 0.6 / nb) { const [x, z] = L(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t); place(B, 'waker_pasture_gate', x, y, z, ry, 1); continue; } const [x, z] = L(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t); place(B, 'waker_fence', x, y, z, ry + (si % 2 ? Math.PI / 2 : 0), len / nb / 2); } }); };

    // ---- buildings: each kind's model, in the island's paints
    for (const b of plan.buildings) {
      if (b.authored) continue; const model = BUILDING_MODEL[b.type], L = b.look;
      const wallC = b.type === 'barn' || b.type === 'boatshed' || b.type === 'fishhut' ? { material: 'ww_planks', colorA: b.type === 'barn' ? [0.62, 0.27, 0.2] : [0.62, 0.5, 0.36] } : paint('ww_plaster', pal.plaster[(b.id % 3 === 0 ? L.wall2 : L.wall)]);
      const roofC = b.type === 'barn' || b.type === 'fishhut' ? 'ww_thatch' : b.type === 'smithy' ? paint('ww_roof', [0.4, 0.38, 0.42]) : paint('ww_roof', pal.roof[L.roof]);
      place(B, model, b.x, b.y, b.z, b.ry, 1, { 0: wallC, 1: roofC, 4: flat(pal.trim[L.trim]), 6: paint('ww_awning', pal.cloth[L.cloth]) });
    }
    // ---- dressing
    for (const p of plan.props) {
      if (p.t === 'pasture') { fence(p.x, p.y, p.z, p.w, p.d, p.ry); continue; }
      const m = PROP_MODEL[p.t]; if (!m) continue; const over = {};
      if (['rowboat', 'skiff', 'fishingboat'].includes(p.t)) over[0] = flat(pal.hull[p.v % pal.hull.length]);
      if (p.t === 'stall') over[1] = paint('ww_awning', pal.cloth[p.v % pal.cloth.length]);
      if (p.t === 'washing') { over[1] = flat(pal.cloth[p.v % pal.cloth.length]); over[3] = flat(pal.cloth[(p.v + 1) % pal.cloth.length]); }
      if (p.t === 'windmill') over[4] = 'ww_sail';
      if (p.t === 'tree' || p.t === 'fruittree' || p.t === 'bush') { const g = [[0.31, 0.59, 0.24], [0.36, 0.62, 0.22], [0.27, 0.55, 0.28]][p.v % 3]; over[p.t === 'bush' ? 0 : 1] = paint('ww_canopy', g); }
      if ((m === 'waker_tree' || m === 'waker_palm' || m === 'waker_flowers') && p.t !== 'tree') { place(B, m, p.x, p.y, p.z, p.ry, p.s, over); continue; }
      place(B, m, p.x, p.y, p.z, p.ry, p.s * (PROP_SCALE[p.t] || 1), over);
    }
    // ---- far off: a few islands on the horizon, beyond the bay
    const far = [[-250, 150, 1.6], [230, 210, 1.2], [-40, 300, 1.0], [290, -60, 0.9], [-300, -120, 1.3], [60, -310, 1.1]];
    for (const [x, z, s] of far) { const pts = []; for (let i = 0; i < 18; i++) { const a = (i / 18) * Math.PI * 2, r = (14 + 4 * Math.sin(i * 1.7 + x)) * s; pts.push([x + Math.sin(a) * r, z + Math.cos(a) * r * 0.7]); } B.add(face(pts, 8 * s), 'ww_meadow', { nonsolid: true }); B.add(walls(pts, 8 * s, -2, 1.5, [x, z]), 'ww_cliff', { nonsolid: true }); }
    const tris = B.tris; this.batchKeys = [...B.map.keys()]; B.flush(w);
    this.stats = { seed: plan.seed, attempt: plan.attempt, planMs: plan.ms, buildMs: Date.now() - t0, tris, homes: plan.homes.length, buildings: plan.buildings.length };
  },
};
