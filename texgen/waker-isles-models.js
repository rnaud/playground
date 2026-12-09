// Gullwind Isles model kit: the buildings, boats and odds and ends of a bigger island, in the coast kit's toon style
// (waker-models.js): few, deliberate silhouettes, painted textures, colour that varies by paint not by noise.
// Every model is original and built from primitives here. The island (waker-isles.js) builds each one once per look,
// then copies it into merged batches; each is also an ordinary asset, so the viewer shows it on its own.
import * as T from 'three';
import { ASSETS, box, cyl, card, at, mapWorld } from './assets.js';
import { MATERIALS, rgb2hsv } from './core.js';
import './waker-models.js';

const TAU = Math.PI * 2;
const part = (geometry, slot = 0, extra = {}) => ({ geometry, slot, ...extra });
const flat = (c) => ({ material: 'flatcolor', colorA: c });
const crown = (x, y, z, rx, ry, rz, w = 10, h = 6) => { const g = new T.SphereGeometry(1, w, h).toNonIndexed(); g.scale(rx, ry, rz); g.translate(x, y, z); return g; };
const tube = (points, radius, segments = 6) => new T.TubeGeometry(new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p))), 10, radius, segments, false).toNonIndexed();
const lathe = (pts, seg = 10) => new T.LatheGeometry(pts.map((p) => new T.Vector2(...p)), seg).toNonIndexed();
function geo(P, UV) { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(UV, 2)); g.computeVertexNormals(); return g; }

// ---- a few more painted textures in the coast's manner (waker-art.js): flat colour, a handful of drawn marks
const hsv = (hex) => rgb2hsv(...[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255));
const inPoly = (p, x, y) => { let r = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) r = !r; return r; };
const onLine = (p, x, y, w) => { for (let i = 1; i < p.length; i++) { const [a, b] = p[i - 1], [c, d] = p[i], dx = c - a, dy = d - b, t = Math.max(0, Math.min(1, ((x - a) * dx + (y - b) * dy) / (dx * dx + dy * dy))); if (Math.hypot(x - a - t * dx, y - b - t * dy) < w / 2) return true; } return false; };
const L = (points, width = 0.02, tone = 1) => ({ points, width, tone }), F = (points, tone = 1) => ({ points, tone });
export const ISLES_ART = {
  ww_thatch: { label: 'Isles · combed thatch', colors: ['#d9b45a', '#a9803a', '#f0d585'], marks: [...[0.1, 0.3, 0.52, 0.71, 0.9].map((x, i) => L([[x, 0], [x + 0.03, 0.45], [x - 0.02, 1]], 0.022, i % 2 ? 2 : 1)), L([[0, 0.5], [0.25, 0.47], [0.5, 0.52], [0.75, 0.48], [1, 0.5]], 0.03)] },
  ww_crop: { label: 'Isles · crop rows', colors: ['#9cbc45', '#6f9a35', '#d6d06a'], marks: [...[0.12, 0.37, 0.62, 0.87].map((y) => L([[0, y], [1, y]], 0.09)), ...[0.2, 0.55, 0.85].map((x, i) => F([[x, 0.2 + i * 0.25], [x + 0.04, 0.17 + i * 0.25], [x + 0.08, 0.21 + i * 0.25], [x + 0.04, 0.26 + i * 0.25]], 2))] },
  ww_awning: { label: 'Isles · striped awning', colors: ['#f2e8c8', '#c2463a', '#8a2d26'], marks: [F([[0, 0], [0.25, 0], [0.25, 1], [0, 1]]), F([[0.5, 0], [0.75, 0], [0.75, 1], [0.5, 1]]), L([[0, 0.06], [1, 0.06]], 0.05, 2)] },
  ww_planks: { label: 'Isles · deck planks', colors: ['#b78a52', '#8a5f36', '#d7b077'], marks: [...[0.25, 0.5, 0.75, 1].map((x) => L([[x, 0], [x, 1]], 0.025)), L([[0.12, 0.2], [0.12, 0.32]], 0.03, 2), L([[0.62, 0.66], [0.62, 0.78]], 0.03, 2), F([[0.37, 0.4], [0.4, 0.38], [0.42, 0.42], [0.39, 0.44]], 1)] },
  ww_stonewall: { label: 'Isles · harbour stones', colors: ['#c9bb98', '#9a8a6c', '#e4d8b4'], marks: [L([[0, 0.33], [1, 0.33]], 0.03), L([[0, 0.67], [1, 0.67]], 0.03), L([[0, 0.99], [1, 0.99]], 0.03), ...[[0.2, 0], [0.62, 0], [0.4, 0.34], [0.85, 0.34], [0.15, 0.68], [0.58, 0.68]].map(([x, y]) => L([[x, y], [x, y + 0.32]], 0.028)), F([[0.3, 0.12], [0.36, 0.1], [0.38, 0.16]], 2), F([[0.7, 0.8], [0.76, 0.78], [0.77, 0.84]], 2)] },
  ww_cobble: { label: 'Isles · town cobbles', colors: ['#cdb98f', '#a8936b', '#e6d7ae'], marks: [...[[0.15, 0.15], [0.45, 0.12], [0.78, 0.18], [0.28, 0.45], [0.62, 0.42], [0.9, 0.5], [0.12, 0.75], [0.45, 0.78], [0.76, 0.8]].map(([x, y], i) => L([[x - 0.1, y], [x - 0.06, y - 0.08], [x + 0.06, y - 0.08], [x + 0.1, y], [x + 0.06, y + 0.08], [x - 0.06, y + 0.08], [x - 0.1, y]], 0.022, i % 3 === 1 ? 2 : 1))] },
};
for (const [name, art] of Object.entries(ISLES_ART)) MATERIALS[name] = { label: art.label, cat: 'Nature', A: hsv(art.colors[0]), B: hsv(art.colors[1]), C: hsv(art.colors[2]), bevel: 0, contrast: 0, grain: 0, speckle: 0, lum: 1, make() { return (u, v, o) => { o.h = 0.5; o.t = 0.5; o.m = 0; o.k = 0; for (const m of art.marks) if (m.width ? onLine(m.points, u, v, m.width) : inPoly(m.points, u, v)) { o.m = m.tone === 1 ? 1 : 0; o.k = m.tone === 2 ? 1 : 0; } }; } };

// ---- the house builder: walls, the coast cottage's swept roof over them, doors, windows, trim; every size the island needs
const prof = (base, rise, t) => base + rise * (1 - t) ** 1.35 + 0.18 * t ** 8;
/** The swept roof with its ridge along z: half-width hw over x, half-length hd along z. */
function roofGeo(hw, hd, base, rise, n = 8) {
  const P = [], UV = [];
  for (const side of [-1, 1]) for (let j = 0; j < n; j++) {
    const t0 = j / n, t1 = (j + 1) / n, y0 = prof(base, rise, t0), y1 = prof(base, rise, t1), x0 = side * t0 * hw, x1 = side * t1 * hw, v0 = (t0 * hw) / 1.4, v1 = (t1 * hw) / 1.4;
    const q = [[x0, y0, -hd, -hd / 1.6, v0], [x0, y0, hd, hd / 1.6, v0], [x1, y1, -hd, -hd / 1.6, v1], [x1, y1, hd, hd / 1.6, v1]], o = side === 1 ? [0, 1, 2, 2, 1, 3] : [0, 2, 1, 2, 3, 1];
    for (const k of o) { P.push(q[k][0], q[k][1], q[k][2]); UV.push(q[k][3], q[k][4]); }
  }
  return geo(P, UV);
}
/** The wall under one end of the roof, closed against the roof's own curve. */
function gableGeo(ww, hw, base, rise, z, back) {
  const s = new T.Shape(); s.moveTo(-ww, base); for (let j = 0; j <= 16; j++) { const x = -ww + (2 * ww * j) / 16; s.lineTo(x, prof(base, rise, Math.abs(x) / hw) - 0.035); } s.lineTo(ww, base); s.closePath();
  const g = new T.ShapeGeometry(s).toNonIndexed(); if (back) g.rotateY(Math.PI); g.translate(0, 0, z); return mapWorld(g, 4);
}
const HOUSE_SLOTS = ['ww_plaster', 'ww_roof', 'ww_timber', 'ww_border', flat([0.12, 0.32, 0.35]), flat([0.16, 0.41, 0.5]), 'ww_awning', 'ww_stonewall'];
/** A house as parts. o: w, d (footprint incl. plinth), h (eaves), rise, ridge 'z' (gable to the front) or 'x', doors [x], porch depth,
 *  awning, chimney, storeys (windows), slots as HOUSE_SLOTS. Front is +z, the footprint is centred on the origin. */
export function houseParts(o) {
  const W = o.w - 0.1, D0 = o.d - 0.1 - (o.porch || 0), zc = -(o.porch || 0) / 2, H = o.h ?? 2.7, rise = o.rise ?? 1.75, ridgeX = o.ridge === 'x', out = [];
  const add = (g, slot, extra) => out.push(part(g, slot, extra));
  // walls, plinth, corner posts
  add(at(box(W - 0.05, H, D0 - 0.05, 4), 0, H / 2, zc), 0); add(at(box(W + 0.05, 0.38, D0 + 0.05, 4, 0.38), 0, 0.19, zc), 3, { nonsolid: true });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(at(box(0.16, H + 0.1, 0.18), sx * (W / 2 - 0.04), (H + 0.1) / 2, zc + sz * (D0 / 2 - 0.04)), 2, { nonsolid: true });
  // roof: ridge along z means gables front and back
  const hwR = (ridgeX ? D0 : W) / 2 + 0.62, hdR = (ridgeX ? W : D0) / 2 + 0.38, wallHalf = (ridgeX ? D0 : W) / 2, along = (ridgeX ? W : D0) / 2;
  const roofParts = [[roofGeo(hwR, hdR, H, rise), 1, { double: true, nonsolid: true }], [gableGeo(wallHalf - 0.02, hwR, H, rise, along - 0.02, false), 0, { nonsolid: true }], [gableGeo(wallHalf - 0.02, hwR, H, rise, -along + 0.02, true), 0, { nonsolid: true }]];
  for (const [g, slot, extra] of roofParts) { if (ridgeX) g.rotateY(Math.PI / 2); g.translate(0, 0, zc); add(g, slot, extra); }
  if (o.storeys > 1) add(at(box(W + 0.12, 0.16, D0 + 0.12), 0, H * 0.52, zc), 2, { nonsolid: true }); // a beam between the floors
  // doors on the front, each with a lintel and a step; windows between and on the sides
  const zf = zc + D0 / 2, doors = o.doors || [0];
  for (const dx of doors) { add(at(box(0.95, 1.95, 0.13, 1, 2), dx, 1.0, zf + 0.04), 4, { nonsolid: true }); add(at(box(1.25, 0.14, 0.22), dx, 2.04, zf + 0.06), 2, { nonsolid: true }); add(at(box(1.4, 0.18, 0.7), dx, 0.09, zf + 0.33), 2, { nonsolid: true }); }
  const win = (x, y, z, ry) => { const g1 = box(0.74, 0.84, 0.12), g2 = box(0.92, 0.12, 0.2), g3 = box(0.07, 0.84, 0.17); for (const [g, oy, sl] of [[g1, 0, 5], [g2, -0.46, 2], [g3, 0, 2]]) { g.translate(0, oy, 0); g.rotateY(ry); g.translate(x, y, z); add(g, sl, { nonsolid: true }); } };
  const rows = o.storeys > 1 ? [1.45, H * 0.52 + 1.05] : [1.52];
  const slotsX = []; for (let x = -W / 2 + 0.9; x <= W / 2 - 0.9; x += 1.7) if (doors.every((dx) => Math.abs(dx - x) > 1.1)) slotsX.push(x);
  for (const y of rows) { for (const x of slotsX) win(x, y, zf + 0.0, 0); if (o.storeys > 1 && y > 2) for (const dx of doors) win(dx, y, zf, 0); }
  for (const sx of [-1, 1]) for (let z = zc - D0 / 2 + 1.2; z <= zc + D0 / 2 - 1.1; z += 2) if (!o.noSide) for (const y of rows) win(sx * (W / 2), y, z, sx * Math.PI / 2);
  if (o.chimney) { const cx = (ridgeX ? 1 : 0.55) * (W / 2 - 0.7) * (o.chimney > 0 ? 1 : -1), top = H + rise + 0.7; add(at(box(0.7, top, 0.7, 2), cx, top / 2, zc - (ridgeX ? 0.4 : D0 * 0.22)), 7); add(at(box(0.86, 0.16, 0.86), cx, top, zc - (ridgeX ? 0.4 : D0 * 0.22)), 3, { nonsolid: true }); }
  if (o.awning) { const g = card(W - 0.4, 1.3, 2, 1); g.rotateX(-1.0); g.translate(0, 2.55, zf + 0.5); add(g, 6, { double: true, nonsolid: true }); add(at(box(W * 0.6, 0.9, 0.5), 0, 0.45, zf + 0.6), 2); for (const sx of [-1, 1]) add(at(box(0.09, 2.1, 0.09), sx * (W / 2 - 0.3), 1.05, zf + 1.0), 2, { nonsolid: true }); }
  if (o.porch) { const zp = zf + o.porch / 2; add(at(box(W - 0.2, 0.22, o.porch, 3), 0, 0.11, zp), 2); for (const sx of [-1, 1]) add(at(box(0.16, 2.35, 0.16), sx * (W / 2 - 0.35), 1.2, zf + o.porch - 0.25), 2, { nonsolid: true }); const pr = box(W + 0.1, 0.12, o.porch + 0.35, 2); pr.rotateX(0.2); pr.translate(0, 2.42, zp + 0.05); add(pr, 1, { nonsolid: true }); }
  if (o.open) { add(at(box(W * 0.62, 1.9, 0.1), 0, 1.15, zf + 0.04), 4, { nonsolid: true }); }
  return out;
}
const HOUSE_KINDS = {
  waker_cottage: { label: 'Isles · small cottage', w: 4.1, d: 4.6, h: 2.6, rise: 1.6 },
  waker_house_porch: { label: 'Isles · cottage with porch', w: 4.6, d: 5.8, h: 2.6, rise: 1.65, porch: 1.8, chimney: 1 },
  waker_house_tall: { label: 'Isles · tall town house', w: 3.8, d: 4.4, h: 4.6, rise: 1.55, storeys: 2, chimney: -1 },
  waker_row2: { label: 'Isles · pair of row houses', w: 6.8, d: 4.6, h: 3.0, rise: 1.5, ridge: 'x', doors: [-1.7, 1.7], chimney: 1 },
  waker_row3: { label: 'Isles · terrace of three', w: 10.2, d: 4.6, h: 3.0, rise: 1.5, ridge: 'x', doors: [-3.4, 0, 3.4], chimney: -1 },
  waker_row4: { label: 'Isles · terrace of four', w: 13.6, d: 4.6, h: 4.4, rise: 1.4, ridge: 'x', doors: [-5.1, -1.7, 1.7, 5.1], storeys: 2 },
  waker_shop: { label: 'Isles · shop front', w: 4.8, d: 5.4, h: 3.2, rise: 1.6, awning: true },
  waker_bakery: { label: 'Isles · bakery', w: 4.8, d: 5.0, h: 3.0, rise: 1.6, awning: true, chimney: 1 },
  waker_inn: { label: 'Isles · inn', w: 7.2, d: 5.6, h: 4.6, rise: 1.7, ridge: 'x', doors: [-1.6], storeys: 2, chimney: 1 },
  waker_smithy: { label: 'Isles · smithy', w: 5.2, d: 4.6, h: 2.8, rise: 1.3, ridge: 'x', doors: [], open: true, chimney: -1, noSide: true },
  waker_barn: { label: 'Isles · barn', w: 7.4, d: 6.4, h: 3.4, rise: 2.4, doors: [0], noSide: true },
  waker_boatshed: { label: 'Isles · boat shed', w: 6, d: 7, h: 3.0, rise: 2.0, doors: [0], noSide: true },
  waker_fishhut: { label: 'Isles · fishing hut', w: 3, d: 3, h: 2.1, rise: 1.3, doors: [0], noSide: true },
  waker_workshop: { label: "Isles · woodcutter's workshop", w: 5, d: 4.4, h: 2.7, rise: 1.5, ridge: 'x', doors: [0.9], chimney: -1 },
};
for (const [name, o] of Object.entries(HOUSE_KINDS)) ASSETS[name] = { label: o.label, slots: HOUSE_SLOTS, build: () => houseParts(o) };
/** Which model draws each building kind of the plan. */
export const BUILDING_MODEL = { cottage: 'waker_cottage', porch: 'waker_house_porch', tall: 'waker_house_tall', row2: 'waker_row2', row3: 'waker_row3', row4: 'waker_row4', shop: 'waker_shop', bakery: 'waker_bakery', inn: 'waker_inn', smithy: 'waker_smithy', barn: 'waker_barn', boatshed: 'waker_boatshed', fishhut: 'waker_fishhut', workshop: 'waker_workshop' };

// ---- boats: a hull from a drawn outline, in several sizes
function hull(len, beam, depth, sheer = 0.12) {
  const s = new T.Shape(), h = len / 2, b = beam / 2; s.moveTo(0, h); s.bezierCurveTo(-b * 1.2, h * 0.62, -b * 1.1, -h * 0.72, -b * 0.45, -h); s.lineTo(b * 0.45, -h); s.bezierCurveTo(b * 1.1, -h * 0.72, b * 1.2, h * 0.62, 0, h);
  const g = new T.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSegments: 2, steps: 1, bevelSize: sheer, bevelThickness: sheer, curveSegments: 8 }); g.rotateX(Math.PI / 2); g.translate(0, depth + 0.1, 0); return mapWorld(g, 2);
}
const seat = (w, z, y) => at(box(w, 0.08, 0.32), 0, y, z);
ASSETS.waker_rowboat = { label: 'Isles · rowing boat', slots: [flat([0.75, 0.3, 0.2]), 'ww_planks', 'ww_timber'], build: () => [part(hull(3.2, 1.25, 0.42)), part(at(box(1.0, 0.06, 2.2), 0, 0.2, 0), 1, { nonsolid: true }), part(seat(1.0, 0.4, 0.42), 2, { nonsolid: true }), part(seat(0.9, -0.6, 0.42), 2, { nonsolid: true }), ...[-1, 1].map((sx) => part(at(box(0.05, 0.05, 2.1), sx * 0.55, 0.5, 0.2, 0.2 * sx), 2, { nonsolid: true }))] };
ASSETS.waker_skiff = { label: 'Isles · harbour skiff', slots: [flat([0.2, 0.42, 0.6]), 'ww_planks', 'ww_timber', 'ww_sail'], build: () => [part(hull(4.2, 1.5, 0.5)), part(at(box(1.2, 0.06, 3), 0, 0.24, 0), 1, { nonsolid: true }), part(seat(1.2, 0.6, 0.5), 2, { nonsolid: true }), part(at(box(0.09, 2.6, 0.09), 0, 1.6, 0.9), 2, { nonsolid: true }), part(at(card(1.2, 1.9), 0.6, 1.9, 0.9, Math.PI / 2), 3, { double: true, nonsolid: true })] };
ASSETS.waker_fishingboat = { label: 'Isles · fishing boat with wheelhouse', slots: [flat([0.9, 0.88, 0.8]), 'ww_planks', 'ww_timber', 'ww_roof', flat([0.16, 0.41, 0.5])], build: () => [part(hull(6.2, 2.2, 0.75, 0.16)), part(at(box(1.8, 0.06, 4.6), 0, 0.42, 0), 1, { nonsolid: true }), part(at(box(1.3, 1.1, 1.4, 2), 0, 1.25, -1.1), 2), part(at(box(1.55, 0.14, 1.7), 0, 1.86, -1.1), 3), part(at(box(1.0, 0.4, 0.05), 0, 1.4, -0.38), 4, { nonsolid: true }), part(at(box(0.1, 2.8, 0.1), 0, 1.9, 1.2), 2, { nonsolid: true }), part(at(box(1.6, 0.07, 0.07), 0, 2.6, 1.2), 2, { nonsolid: true })] };

// ---- the windmill, the lighthouse, the beacon
ASSETS.waker_windmill = { label: 'Isles · windmill', slots: ['ww_plaster', 'ww_roof', 'ww_timber', 'ww_border', 'ww_sail', flat([0.12, 0.32, 0.35])], build: () => {
  const out = [part(at(cyl(1.35, 2.0, 6.2, 12, 4, 2), 0, 3.1, 0)), part(at(cyl(2.1, 2.1, 0.5, 12, 4, 0.5), 0, 0.25, 0), 3), part(at(cyl(1.5, 1.5, 0.22, 12, 4, 1), 0, 6.25, 0), 2), part(at(cyl(0.05, 1.75, 1.7, 12, 3, 2), 0, 7.2, 0), 1), part(at(box(0.85, 1.75, 0.12), 0, 0.88, 1.95, 0, -0.09), 5, { nonsolid: true }), part(at(box(0.55, 0.65, 0.1), 0, 4.1, 1.62, 0, -0.1), 5, { nonsolid: true })];
  out.push(part(at(cyl(0.22, 0.22, 0.9, 8, 1, 1), 0, 6.6, 1.65, 0, Math.PI / 2), 2));
  for (let i = 0; i < 4; i++) { const a = (i * TAU) / 4 + 0.35, arm = box(0.16, 4.6, 0.12); arm.translate(0, 2.3, 0); arm.rotateZ(a); arm.translate(0, 6.6, 2.12); out.push(part(arm, 2, { nonsolid: true })); const sail = card(1.15, 3.6, 1, 2); sail.translate(0.66, 2.75, 0); sail.rotateZ(a); sail.translate(0, 6.6, 2.06); out.push(part(sail, 4, { double: true, nonsolid: true })); }
  return out;
} };
ASSETS.waker_lighthouse = { label: 'Isles · headland lighthouse', slots: ['ww_plaster', 'ww_roof', 'ww_timber', 'ww_border', flat([1, 0.86, 0.45]), flat([0.12, 0.32, 0.35])], build: () => {
  const out = []; for (let i = 0; i < 4; i++) { const r0 = 1.9 - i * 0.22, r1 = 1.9 - (i + 1) * 0.22; out.push(part(at(cyl(r1, r0, 2, 12, 3, 1), 0, 1 + i * 2, 0), i % 2 ? 3 : 0)); }
  out.push(part(at(cyl(1.55, 1.55, 0.25, 12, 3, 1), 0, 8.1, 0), 2), part(at(cyl(0.85, 0.85, 1.2, 10, 2, 1), 0, 8.8, 0), 4), part(at(cyl(0.05, 1.15, 1.2, 12, 3, 1), 0, 10.0, 0), 1));
  for (let i = 0; i < 10; i++) out.push(part(at(box(0.07, 0.6, 0.07), Math.sin((i * TAU) / 10) * 1.45, 8.5, Math.cos((i * TAU) / 10) * 1.45), 2, { nonsolid: true }));
  out.push(part(at(cyl(1.47, 1.47, 0.06, 12, 3, 1, true), 0, 8.8, 0), 2, { nonsolid: true, double: true }), part(at(box(0.85, 1.8, 0.12), 0, 0.9, 1.86, 0, -0.11), 5, { nonsolid: true }));
  return out;
} };
ASSETS.waker_beacon = { label: 'Isles · signal beacon', slots: ['ww_stonewall', 'ww_timber', flat([0.95, 0.55, 0.2])], build: () => [part(at(cyl(0.75, 0.9, 0.9, 10, 3, 1), 0, 0.45, 0)), part(at(cyl(0.85, 0.55, 0.35, 10, 3, 1), 0, 1.05, 0), 1), ...[0, 1, 2].map((i) => part(at(box(0.12, 1.1, 0.12), Math.sin(i * 2.1) * 0.3, 1.45, Math.cos(i * 2.1) * 0.3, 0, 0.3), 1, { nonsolid: true })), part(crown(0, 1.4, 0, 0.42, 0.4, 0.42, 8, 5), 2, { nonsolid: true })] };

// ---- the market and the yards
ASSETS.waker_well = { label: 'Isles · square well', slots: ['ww_stonewall', 'ww_roof', 'ww_timber', flat([0.2, 0.45, 0.62])], build: () => [part(at(cyl(1.05, 1.1, 0.85, 14, 4, 1), 0, 0.42, 0)), part(at(cyl(0.88, 0.88, 0.05, 14, 3, 1), 0, 0.72, 0), 3, { nonsolid: true }), ...[-1, 1].map((s) => part(at(box(0.14, 2.0, 0.14), s * 0.85, 1.4, 0), 2, { nonsolid: true })), part(at(box(1.9, 0.1, 0.12), 0, 2.2, 0), 2, { nonsolid: true }), part(at(cyl(0.05, 1.3, 0.75, 4, 2, 1), 0, 2.6, 0, Math.PI / 4), 1, { nonsolid: true }), part(at(cyl(0.16, 0.13, 0.25, 8, 1, 1), 0, 1.5, 0), 2, { nonsolid: true })] };
ASSETS.waker_stall = { label: 'Isles · market stall', slots: ['ww_timber', 'ww_awning', 'ww_planks', flat([0.85, 0.55, 0.2]), flat([0.4, 0.62, 0.25]), flat([0.8, 0.25, 0.2])], build: () => {
  const out = [part(at(box(2.3, 0.85, 1.0, 2), 0, 0.43, 0.15)), part(at(box(2.4, 0.07, 1.1), 0, 0.88, 0.15), 2, { nonsolid: true })];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) out.push(part(at(box(0.08, 2.2, 0.08), sx * 1.12, 1.1, 0.15 + sz * 0.62), 0, { nonsolid: true }));
  const aw = card(2.6, 1.6, 2.6, 1); aw.rotateX(-1.3); aw.translate(0, 2.25, 0.2); out.push(part(aw, 1, { double: true, nonsolid: true }));
  for (let i = 0; i < 6; i++) out.push(part(crown(-0.85 + i * 0.34, 0.98, 0.25 + (i % 2) * 0.2, 0.15, 0.1, 0.15, 6, 4), 3 + (i % 3), { nonsolid: true }));
  return out;
} };
ASSETS.waker_crates = { label: 'Isles · stacked crates', slots: ['ww_planks', 'ww_timber'], build: () => [part(at(box(0.8, 0.8, 0.8), 0, 0.4, 0)), part(at(box(0.7, 0.7, 0.7), 0.85, 0.35, 0.1, 0.3)), part(at(box(0.7, 0.7, 0.7), 0.2, 1.15, 0.05, 0.6), 0, { nonsolid: true }), ...[0, 1].map((i) => part(at(box(0.84, 0.08, 0.84), 0, 0.2 + i * 0.4, 0), 1, { nonsolid: true }))] };
ASSETS.waker_barrels = { label: 'Isles · barrels', slots: ['ww_planks', 'ww_border'], build: () => { const b = (x, z, y = 0, r = 0) => { const g = lathe([[0, 0], [0.32, 0], [0.4, 0.45], [0.32, 0.9], [0, 0.9]], 10); g.rotateZ(r); g.translate(x, y, z); return g; }; return [part(b(0, 0)), part(b(0.78, 0.15)), part(b(0.35, -0.6), 0, { nonsolid: true }), ...[0.15, 0.75].map((y) => part(at(cyl(0.37, 0.37, 0.06, 10, 2, 1, true), 0, y, 0), 1, { double: true, nonsolid: true }))]; } };
ASSETS.waker_cart = { label: 'Isles · hand cart', slots: ['ww_planks', 'ww_timber', 'ww_thatch'], build: () => [part(at(box(1.4, 0.45, 2.1), 0, 0.85, 0)), ...[-1, 1].map((s) => part(at(cyl(0.48, 0.48, 0.1, 12, 2, 1), s * 0.8, 0.48, -0.2, Math.PI / 2, Math.PI / 2), 1, { nonsolid: true })), ...[-1, 1].map((s) => part(at(box(0.07, 0.07, 1.4), s * 0.45, 0.8, 1.6, 0, -0.25), 1, { nonsolid: true })), part(crown(0, 1.1, 0, 0.55, 0.3, 0.8, 8, 5), 2, { nonsolid: true })] };
ASSETS.waker_washing = { label: 'Isles · washing line', slots: ['ww_timber', 'ww_sail', flat([0.85, 0.85, 0.8]), flat([0.78, 0.25, 0.22]), flat([0.25, 0.48, 0.66])], build: () => {
  const out = [...[-1, 1].map((s) => part(at(box(0.09, 2, 0.09), s * 1.8, 1, 0), 0)), part(at(box(3.6, 0.025, 0.025), 0, 1.92, 0), 0, { nonsolid: true })];
  [[-1.2, 0.6, 0.8], [-0.35, 0.5, 0.55], [0.45, 0.55, 0.7], [1.2, 0.45, 0.5]].forEach(([x, w, h], i) => out.push(part(at(card(w, h), x, 1.9 - h / 2, 0), 1 + (i % 4), { double: true, nonsolid: true })));
  return out;
} };
ASSETS.waker_fence = { label: 'Isles · fence run (one bay)', slots: ['ww_timber'], build: () => [part(at(box(0.12, 1.0, 0.12), -1, 0.5, 0)), part(at(box(2.0, 0.09, 0.06), 0, 0.75, 0), 0, { nonsolid: true }), part(at(box(2.0, 0.09, 0.06), 0, 0.4, 0), 0, { nonsolid: true })] };
ASSETS.waker_lamp = { label: 'Isles · harbour lamp post', slots: ['ww_border', flat([1, 0.9, 0.55]), 'ww_timber'], build: () => [part(at(cyl(0.07, 0.1, 2.6, 6, 1, 2), 0, 1.3, 0)), part(at(cyl(0.18, 0.18, 0.2, 6, 1, 1), 0, 0.1, 0)), part(at(box(0.36, 0.42, 0.36), 0, 2.78, 0), 1, { nonsolid: true }), part(at(cyl(0.02, 0.32, 0.22, 4, 1, 1), 0, 3.1, 0, Math.PI / 4), 0, { nonsolid: true })] };
ASSETS.waker_haystack = { label: 'Isles · haystack', slots: ['ww_thatch', 'ww_timber'], build: () => [part(lathe([[0, 0], [1.05, 0], [1.15, 0.5], [1.0, 1.15], [0.6, 1.65], [0.12, 1.9], [0, 1.92]], 12)), part(at(box(0.07, 0.6, 0.07), 0, 2.0, 0), 1, { nonsolid: true })] };
ASSETS.waker_signpost = { label: 'Isles · signpost', slots: ['ww_timber', 'ww_planks', flat([0.12, 0.32, 0.35])], build: () => [part(at(box(0.13, 2.2, 0.13), 0, 1.1, 0)), part(at(box(1.0, 0.24, 0.06), 0.42, 1.85, 0, 0.2), 1, { nonsolid: true }), part(at(box(0.9, 0.24, 0.06), -0.35, 1.5, 0, 2.3), 1, { nonsolid: true }), part(at(box(0.8, 0.22, 0.06), 0.3, 1.18, 0, -1.4), 1, { nonsolid: true }), part(at(cyl(0.02, 0.12, 0.16, 4, 1, 1), 0, 2.28, 0, Math.PI / 4), 2, { nonsolid: true })] };
ASSETS.waker_bench = { label: 'Isles · bench', slots: ['ww_planks', 'ww_timber'], build: () => [part(at(box(1.8, 0.08, 0.45), 0, 0.46, 0)), part(at(box(1.8, 0.4, 0.06), 0, 0.75, -0.22, 0, -0.15), 0, { nonsolid: true }), ...[-1, 1].map((s) => part(at(box(0.08, 0.46, 0.45), s * 0.8, 0.23, 0), 1))] };
ASSETS.waker_bollard = { label: 'Isles · mooring bollard', slots: ['ww_border'], build: () => [part(lathe([[0, 0], [0.22, 0], [0.18, 0.5], [0.28, 0.62], [0.2, 0.7], [0, 0.7]], 8))] };
ASSETS.waker_netrack = { label: 'Isles · net rack', slots: ['ww_timber', flat([0.55, 0.6, 0.45]), flat([0.9, 0.55, 0.2])], build: () => [...[-1, 1].map((s) => part(at(box(0.1, 1.8, 0.1), s * 1.1, 0.9, 0), 0)), part(at(box(2.4, 0.08, 0.08), 0, 1.75, 0), 0, { nonsolid: true }), part(at(card(2.1, 1.3), 0, 1.05, 0, 0, 0.12), 1, { double: true, nonsolid: true }), ...[-0.6, 0.1, 0.7].map((x) => part(crown(x, 0.6, 0.12, 0.09, 0.09, 0.09, 6, 4), 2, { nonsolid: true }))] };
ASSETS.waker_beehive = { label: 'Isles · straw beehive', slots: ['ww_thatch', 'ww_timber'], build: () => [part(lathe([[0, 0], [0.35, 0], [0.38, 0.25], [0.3, 0.55], [0.12, 0.72], [0, 0.75]], 10), 0), part(at(box(0.6, 0.35, 0.6), 0, -0.17, 0), 1)].map((p) => { p.geometry.translate(0, 0.35, 0); return p; }) };
ASSETS.waker_woodpile = { label: 'Isles · woodpile', slots: ['ww_timber'], build: () => { const out = []; for (let r = 0; r < 3; r++) for (let i = 0; i < 4 - r; i++) out.push(part(at(cyl(0.16, 0.16, 1.4, 6, 1, 1), -0.5 + i * 0.33 + r * 0.16, 0.16 + r * 0.29, 0, 0, Math.PI / 2), 0, { nonsolid: r > 0 })); return out; } };
ASSETS.waker_pasture_gate = { label: 'Isles · field gate', slots: ['ww_timber'], build: () => [...[-1, 1].map((s) => part(at(box(0.14, 1.1, 0.14), s * 1.2, 0.55, 0), 0)), ...[0.35, 0.65, 0.95].map((y) => part(at(box(2.3, 0.08, 0.06), 0, y, 0), 0, { nonsolid: true })), part(at(box(0.07, 0.8, 0.06), 0, 0.65, 0, 0, 0.6), 0, { nonsolid: true })] };

// ---- planting and stone
ASSETS.waker_bush = { label: 'Isles · round bush', slots: ['ww_canopy'], build: () => [part(crown(0, 0.45, 0, 0.75, 0.55, 0.7, 9, 5), 0, { nonsolid: true }), part(crown(0.45, 0.35, 0.2, 0.5, 0.4, 0.5, 8, 5), 0, { nonsolid: true }), part(crown(-0.4, 0.32, -0.15, 0.45, 0.35, 0.45, 8, 5), 0, { nonsolid: true })] };
ASSETS.waker_pine = { label: 'Isles · dark pine', slots: ['ww_timber', { material: 'ww_canopy', colorA: [0.2, 0.42, 0.26], colorB: [0.13, 0.3, 0.2], colorC: [0.36, 0.56, 0.3] }], build: () => [part(at(cyl(0.16, 0.24, 1.6, 6, 1, 1), 0, 0.8, 0)), ...[[1.6, 1.5, 1.2], [1.25, 1.4, 2.3], [0.85, 1.3, 3.3]].map(([r, h, y]) => part(at(cyl(0.05, r, h, 9, 3, 1), 0, y, 0), 1))] };
ASSETS.waker_fruittree = { label: 'Isles · orchard tree', slots: ['ww_timber', 'ww_canopy', flat([0.9, 0.3, 0.2]), flat([0.95, 0.75, 0.25])], build: () => {
  const out = [part(tube([[0, 0, 0], [0.05, 0.9, 0.04], [-0.05, 1.6, 0]], 0.13)), part(crown(0, 2.15, 0, 1.15, 0.85, 1.1), 1), part(crown(0.55, 1.9, 0.3, 0.7, 0.55, 0.7), 1)];
  for (let i = 0; i < 7; i++) { const a = i * 2.4, r = 0.95; out.push(part(crown(Math.sin(a) * r, 1.85 + (i % 3) * 0.25, Math.cos(a) * r, 0.11, 0.11, 0.11, 6, 4), 2 + (i % 2), { nonsolid: true })); }
  return out;
} };
ASSETS.waker_rock = { label: 'Isles · shore rock', slots: ['ww_cliff'], build: () => { const g = new T.IcosahedronGeometry(1, 0), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + 0.18 * Math.sin(x * 3.1 + z * 2.3); p.setXYZ(i, x * 1.2 * k, Math.max(-0.2, y) * 0.75 * k + 0.25, z * k); } g.computeVertexNormals(); return [part(mapWorld(g, 2))]; } };
