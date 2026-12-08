// Condemned: the contracts. Each level builds its structure out of members, places the neighbours that
// must not be touched, marks the drop zone, and sets the budget and what counts as a job well done.

import { Structure, KIND, MAT, quatAxis } from './structure.js';

const lin = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255].map((c) => Math.pow(c, 2.2));
const C = {
  render: lin(0xd8d0c2), cream: lin(0xe9dfc8), brick: lin(0x9a4a35), slate: lin(0x4a4f57), tile: lin(0x8c3b2c), green: lin(0x4f6b3a), white: lin(0xe8e8e2),
  stone: lin(0xb5ab98), red: lin(0xb3261e), blue: lin(0x2d5b8a), yellow: lin(0xd9a520), black: lin(0x1a1a1c), wood: lin(0x7a5536), barnRed: lin(0x8e2d22),
  leaf: lin(0x4d6a2e), leaf2: lin(0x6b7d35), bark: lin(0x4a3726), conc: lin(0x9c988f), rail: lin(0x3a3532), loco: lin(0x2f5d3a), teal: lin(0x2f7f8f), orange: lin(0xd8642a),
};

// ---- neighbours -------------------------------------------------------------------------------------------------
class Site {
  constructor() { this.parts = []; this.props = []; this.det = [14, 0, 14]; }
  prop(name, protect, value, boxes, parts, extra = {}) {
    const id = this.props.length;
    this.props.push({ id, name, protect, value, boxes, centre: extra.centre || boxes[0].c, ...extra });
    for (const p of parts) this.parts.push({ ...p, id });
    return id;
  }
  decor(parts) { for (const p of parts) this.parts.push({ ...p, id: -1 }); }
  // y-rotation of a local offset
  static R(x, z, r) { return [x * Math.cos(r) + z * Math.sin(r), -x * Math.sin(r) + z * Math.cos(r)]; }

  house(x, z, o = {}) {
    const w = o.w || 8, d = o.d || 7, h = o.h || 6, r = o.rot || 0, rh = o.roof || 2.6, col = o.color || C.render;
    const q = quatAxis(0, 1, 0, r);
    return this.prop(o.name || 'house', o.protect ?? true, o.value ?? 5,
      [{ c: [x, h / 2, z], h: [w / 2, h / 2, d / 2], q }, { c: [x, h + rh / 2, z], h: [w / 2, rh / 2, d / 4], q }],
      [{ type: 'box', c: [x, h / 2, z], h: [w / 2, h / 2, d / 2], rot: r, color: col, style: 1 },
        { type: 'roof', c: [x, h + rh / 2, z], h: [w / 2 + 0.3, rh / 2, d / 2 + 0.4], rot: r, color: o.roofColor || C.tile, style: 2, gable: col, gableStyle: 0 },
        { type: 'box', c: [x + Site.R(w * 0.25, 0, r)[0], h + rh * 0.7, z + Site.R(w * 0.25, 0, r)[1]], h: [0.4, rh * 0.6, 0.4], rot: r, color: C.brick, style: 0 }], { kind: 'house' });
  }
  barn(x, z, o = {}) {
    const w = o.w || 12, d = o.d || 8, h = o.h || 5, r = o.rot || 0, q = quatAxis(0, 1, 0, r);
    return this.prop(o.name || 'barn', o.protect ?? true, o.value ?? 3,
      [{ c: [x, h / 2, z], h: [w / 2, h / 2, d / 2], q }, { c: [x, h + 1.6, z], h: [w / 2, 1.6, d / 4], q }],
      [{ type: 'box', c: [x, h / 2, z], h: [w / 2, h / 2, d / 2], rot: r, color: C.barnRed, style: 0 },
        { type: 'roof', c: [x, h + 1.7, z], h: [w / 2 + 0.3, 1.7, d / 2 + 0.4], rot: r, color: C.slate, style: 2, gable: C.barnRed }], { kind: 'barn' });
  }
  car(x, z, o = {}) {
    const r = o.rot || 0, col = o.color || C.blue, q = quatAxis(0, 1, 0, r);
    const parts = [{ type: 'box', c: [x, 0.62, z], h: [0.92, 0.36, 2.15], rot: r, color: col, style: 4 }, { type: 'box', c: [x + Site.R(0, -0.2, r)[0], 1.2, z + Site.R(0, -0.2, r)[1]], h: [0.82, 0.3, 1.1], rot: r, color: C.black, style: 4 }];
    for (const [a, b] of [[-0.85, 1.35], [0.85, 1.35], [-0.85, -1.35], [0.85, -1.35]]) { const [u, v] = Site.R(a, b, r); parts.push({ type: 'box', c: [x + u, 0.33, z + v], h: [0.14, 0.33, 0.33], rot: r, color: C.black, style: 0 }); }
    return this.prop('car', o.protect ?? true, o.value ?? 7, [{ c: [x, 0.8, z], h: [0.95, 0.75, 2.2], q }], parts, { kind: 'car' });
  }
  tree(x, z, s = 1) {
    this.decor([{ type: 'cyl', c: [x, 1.6 * s, z], h: [0.22 * s, 1.6 * s, 0.22 * s], color: C.bark, style: 6, seg: 7 },
      { type: 'blob', c: [x, 4.2 * s, z], h: [2.2 * s, 2.4 * s, 2.2 * s], color: (x * 7 + z) % 2 > 1 ? C.leaf : C.leaf2, style: 5 }]);
    this.props.push({ id: this.props.length, name: 'tree', protect: false, value: 0, boxes: [{ c: [x, 3 * s, z], h: [0.9 * s, 3 * s, 0.9 * s] }], centre: [x, 0, z] });
  }
  church(x, z, o = {}) {
    const r = o.rot || 0, q = quatAxis(0, 1, 0, r), L = 16, W = 9, H = 8;
    const t = Site.R(-L / 2 - 2.2, 0, r);
    return this.prop('church', true, 12,
      [{ c: [x, H / 2, z], h: [L / 2, H / 2, W / 2], q }, { c: [x, H + 2.5, z], h: [L / 2, 2.5, W / 4], q }, { c: [x + t[0], 9, z + t[1]], h: [2.2, 9, 2.2], q }],
      [{ type: 'box', c: [x, H / 2, z], h: [L / 2, H / 2, W / 2], rot: r, color: C.stone, style: 7 },
        { type: 'roof', c: [x, H + 2.6, z], h: [L / 2 + 0.3, 2.6, W / 2 + 0.5], rot: r, color: C.slate, style: 2, gable: C.stone, gableStyle: 7 },
        { type: 'box', c: [x + t[0], 8, z + t[1]], h: [2.2, 8, 2.2], rot: r, color: C.stone, style: 7 },
        { type: 'cone', c: [x + t[0], 20.5, z + t[1]], h: [2.4, 4.5, 2.4], color: C.slate, style: 0, seg: 4 }], { kind: 'church' });
  }
  hospital(x, z, o = {}) {
    const r = o.rot || 0, q = quatAxis(0, 1, 0, r), w = o.w || 14, d = o.d || 16, h = o.h || 17;
    const f = Site.R(-w / 2 - 0.05, 0, r);
    return this.prop('hospital', true, 14, [{ c: [x, h / 2, z], h: [w / 2, h / 2, d / 2], q }],
      [{ type: 'box', c: [x, h / 2, z], h: [w / 2, h / 2, d / 2], rot: r, color: C.white, style: 3 },
        { type: 'box', c: [x, h + 0.5, z], h: [w / 2 - 2, 0.5, d / 2 - 2], rot: r, color: C.conc, style: 0 },
        { type: 'box', c: [x + f[0], h - 2.6, z + f[1]], h: [0.12, 1.6, 0.5], rot: r, color: C.red, style: 0 },
        { type: 'box', c: [x + f[0], h - 2.6, z + f[1]], h: [0.12, 0.5, 1.6], rot: r, color: C.red, style: 0 }], { kind: 'hospital' });
  }
  block(x, z, o = {}) {          // a plain neighbouring building
    const r = o.rot || 0, q = quatAxis(0, 1, 0, r), w = o.w || 10, d = o.d || 10, h = o.h || 12;
    return this.prop(o.name || 'building', o.protect ?? true, o.value ?? 6, [{ c: [x, h / 2, z], h: [w / 2, h / 2, d / 2], q }],
      [{ type: 'box', c: [x, h / 2, z], h: [w / 2, h / 2, d / 2], rot: r, color: o.color || C.cream, style: o.style ?? 1 },
        { type: 'box', c: [x, h + 0.3, z], h: [w / 2 + 0.15, 0.3, d / 2 + 0.15], rot: r, color: C.conc, style: 0 }], { kind: 'building' });
  }
  shed(x, z, o = {}) {
    const r = o.rot || 0, q = quatAxis(0, 1, 0, r);
    return this.prop(o.name || 'site hut', o.protect ?? false, o.value ?? 2, [{ c: [x, 1.3, z], h: [3, 1.3, 1.3], q }],
      [{ type: 'box', c: [x, 1.3, z], h: [3, 1.3, 1.3], rot: r, color: o.color || C.yellow, style: 0 }, { type: 'box', c: [x, 2.7, z], h: [3.1, 0.1, 1.4], rot: r, color: C.conc, style: 0 }], { kind: 'shed' });
  }
  detonator(x, z) {
    this.det = [x, 0, z];
    this.decor([{ type: 'box', c: [x, 0.3, z], h: [0.35, 0.3, 0.25], color: C.yellow, style: 0 }, { type: 'box', c: [x, 0.85, z], h: [0.04, 0.3, 0.04], color: C.black, style: 0 }, { type: 'box', c: [x, 1.15, z], h: [0.32, 0.05, 0.05], color: C.black, style: 0 }]);
  }
  fence(x0, z0, x1, z1) {
    const n = Math.max(2, Math.round(Math.hypot(x1 - x0, z1 - z0) / 2.4)), r = Math.atan2(-(z1 - z0), x1 - x0);
    for (let k = 0; k <= n; k++) { const t = k / n; this.decor([{ type: 'box', c: [x0 + (x1 - x0) * t, 0.6, z0 + (z1 - z0) * t], h: [0.06, 0.6, 0.06], color: C.wood, style: 0 }]); }
    const L = Math.hypot(x1 - x0, z1 - z0) / 2;
    for (const y of [0.45, 0.95]) this.decor([{ type: 'box', c: [(x0 + x1) / 2, y, (z0 + z1) / 2], h: [L, 0.05, 0.03], rot: r, color: C.wood, style: 0 }]);
  }
}

// ---- structures ---------------------------------------------------------------------------------------------------
// a concrete frame: a grid of columns, slab panels per bay, optional facade panels round the outside
function frame(s, o) {
  const { x0, z0, nx, nz, bx, bz, storeys, h } = o, col = o.col || 0.55, slab = o.slab || 0.3, wt = o.wallT || 0.2;
  for (let k = 0; k < storeys; k++) {
    const y0 = k * h, y1 = y0 + h - slab;
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
      const x = x0 + i * bx, z = z0 + j * bz;
      s.box(KIND.COLUMN, MAT.CONCRETE, [x, (y0 + y1) / 2, z], [col / 2, (y1 - y0) / 2, col / 2], { cells: o.colCells ?? 2, base: k === 0, name: k === 0 ? 'ground-floor column' : `column, floor ${k + 1}`, tag: `col ${i},${j},${k}` });
    }
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      s.box(KIND.SLAB, MAT.CONCRETE, [x0 + (i + 0.5) * bx, y1 + slab / 2, z0 + (j + 0.5) * bz], [bx / 2, slab / 2, bz / 2], { cells: o.slabCells ?? 5, name: `floor slab, level ${k + 1}` });
    }
    if (o.walls) {
      const wh = (y1 - y0) / 2, yc = (y0 + y1) / 2;
      for (let i = 0; i < nx; i++) for (const j of [0, nz]) {
        const xc = x0 + (i + 0.5) * bx, z = z0 + j * bz + (j ? 1 : -1) * (col / 2 - wt / 2);
        s.box(KIND.WALL, MAT.FACADE, [xc, yc, z], [(bx - col) / 2, wh, wt / 2], { cells: o.wallCells ?? 3, name: 'facade panel', flat: 2 });
      }
      for (let j = 0; j < nz; j++) for (const i of [0, nx]) {
        const zc = z0 + (j + 0.5) * bz, x = x0 + i * bx + (i ? 1 : -1) * (col / 2 - wt / 2);
        s.box(KIND.WALL, MAT.FACADE, [x, yc, zc], [wt / 2, wh, (bz - col) / 2], { cells: o.wallCells ?? 3, name: 'facade panel', flat: 0 });
      }
    }
    if (o.parapet && k > 0) {
      const ph = 0.55, yc = y0 + ph;
      for (let i = 0; i < nx; i++) for (const j of [0, nz]) s.box(KIND.WALL, MAT.CONCRETE, [x0 + (i + 0.5) * bx, yc, z0 + j * bz + (j ? -0.12 : 0.12)], [bx / 2 - 0.3, ph, 0.12], { cells: 2, name: 'parapet', flat: 2 });
      for (let j = 0; j < nz; j++) for (const i of [0, nx]) s.box(KIND.WALL, MAT.CONCRETE, [x0 + i * bx + (i ? -0.12 : 0.12), yc, z0 + (j + 0.5) * bz], [0.12, ph, bz / 2 - 0.3], { cells: 2, name: 'parapet', flat: 0 });
    }
  }
}

// ---- the contracts --------------------------------------------------------------------------------------------------
export const LEVELS = [
  {
    key: 'chimney', name: 'The Mill Chimney', client: 'Hartwell Mill Estates', blurb: 'A brick chimney in a field. Fell it along the strip.',
    budget: 3, maxStanding: 7, minContain: 0.55, maxDamage: 300, dustRef: 40, stars: [0, 950, 1120],
    cam: { target: [6, 8, 0], dist: 58, az: -0.55, el: 0.32 },
    brief: ['Fell the chimney along the striped strip.', 'Do not touch the barn or the cottage.'],
    tips: [
      { when: 'plan0', text: 'This chimney has to come down <b>along the striped strip</b>. Drag to look around, wheel to zoom.<br>Then <b>click the foot of the chimney on the side facing the strip</b> to fix a charge.' },
      { when: 'plan1', text: 'Good. That charge blows a notch in the brickwork; the chimney leans into the gap and falls that way.<br>Press <b>FIRE</b> (or <kbd>Space</kbd>).' },
    ],
    build(s, site) {
      s.ring(KIND.SHELL, MAT.BRICK, 0, 0, 0.8, 2.1, 0.55, 27, 12, 18, { base: true, taper: 0.55, name: 'chimney brickwork' });
      site.prop('plinth', false, 0, [{ c: [0, 0.4, 0], h: [2.8, 0.4, 2.8] }], [{ type: 'box', c: [0, 0.4, 0], h: [2.8, 0.4, 2.8], color: C.conc, style: 0 }]);
      site.barn(-17, 7, { rot: 0.25 }); site.house(3, -19, { rot: 0.1, name: 'cottage', w: 7, d: 6, h: 5 });
      site.tree(-12, -10, 1.1); site.tree(-20, -4, 0.9); site.tree(10, 14, 1.2); site.tree(26, 13, 1); site.tree(-6, 16, 0.8);
      site.fence(-26, 14, 36, 14); site.detonator(-9, -6); site.shed(-10, 2, { rot: 1.3 });
    },
    zone: { rects: [{ c: [14.5, 0], h: [19, 7.5] }] }, site: { c: [6, 0], h: [22, 10] },
  },
  {
    key: 'tower', name: 'Water Tower, Pell Farm', client: 'Pell Agricultural', blurb: 'Steel legs and a heavy tank. Tip it into the paddock.',
    budget: 4, maxStanding: 13, minContain: 0.75, maxDamage: 300, dustRef: 35, stars: [0, 1000, 1180],
    cam: { target: [0, 9, 8], dist: 56, az: 0.75, el: 0.3 },
    brief: ['Lay the tower down in the paddock to the south.', 'The farmhouse and the tractor shed stay standing.'],
    tips: [
      { when: 'plan0', text: 'Four legs. Take away the two on the paddock side and the tank has nothing to lean on but the gap.<br>Press <kbd>Tab</kbd> for the blueprint: the amber members are the ones carrying load.' },
      { when: 'plan', text: 'Every charge goes off at the time on the <b>timeline</b> below. Drag a chip to delay it; here they can all go at once.' },
    ],
    build(s, site) {
      const L = 3.2, top = 15;
      for (const [x, z] of [[-L, -L], [L, -L], [L, L], [-L, L]]) s.box(KIND.LEG, MAT.STEEL, [x, top / 2, z], [0.3, top / 2, 0.3], { cells: 7, base: true, name: 'tower leg' });
      for (const y of [5, 10]) {
        s.box(KIND.BRACE, MAT.STEEL, [0, y, -L], [L - 0.3, 0.15, 0.12], { cells: 2, name: 'ring brace' }); s.box(KIND.BRACE, MAT.STEEL, [0, y, L], [L - 0.3, 0.15, 0.12], { cells: 2, name: 'ring brace' });
        s.box(KIND.BRACE, MAT.STEEL, [-L, y, 0], [0.12, 0.15, L - 0.3], { cells: 2, name: 'ring brace' }); s.box(KIND.BRACE, MAT.STEEL, [L, y, 0], [0.12, 0.15, L - 0.3], { cells: 2, name: 'ring brace' });
      }
      s.disc(KIND.TANK, MAT.TANK, 0, 0, top + 0.2, 4.3, 0.4, 10, { name: 'tank floor' });
      s.ring(KIND.TANK, MAT.TANK, 0, 0, top + 0.4, 4.3, 0.32, 6, 10, 3, { name: 'tank wall' });
      s.disc(KIND.TANK, MAT.TANK, 0, 0, top + 6.6, 4.4, 0.25, 10, { rise: 1.6, name: 'tank roof' });
      site.house(-4, -20, { name: 'farmhouse', rot: 0.05, w: 10, d: 7 }); site.barn(-18, -4, { name: 'tractor shed', rot: 1.57, w: 10, d: 7 });
      site.car(13, -9, { rot: 0.4, color: C.red, name: 'pickup' });
      site.tree(15, -18, 1.1); site.tree(-14, -16, 1); site.tree(12, 8, 0.9); site.tree(-12, 12, 1.2);
      site.fence(-11, 1.5, 11, 1.5); site.fence(-11, 1.5, -11, 32); site.fence(11, 1.5, 11, 32); site.detonator(9, -6);
    },
    zone: { rects: [{ c: [0, 13], h: [9.5, 17.5] }] }, site: { c: [0, 0], h: [9, 9] }, roads: [{ c: [0, -28], h: [60, 3] }],
  },
  {
    key: 'block', name: 'Block C, Linden Road', client: 'Linden Housing Trust', blurb: 'Four floors of flats between two houses. Bring it straight down.',
    budget: 8, maxStanding: 5.5, minContain: 0.7, maxDamage: 600, dustRef: 140, stars: [0, 880, 1000], storey: 3.2,
    cam: { target: [0, 5, 0], dist: 50, az: 0.6, el: 0.36 },
    brief: ['Implode the block into its own footprint.', 'Houses either side, cars on the road.'],
    tips: [
      { when: 'plan0', text: 'Twelve ground-floor columns and only eight charges. You do not need them all: whatever is left has to carry the whole block, and it can\'t.<br>In the blueprint (<kbd>Tab</kbd>) the facade turns to outline so you can see the columns behind it.' },
      { when: 'plan', text: 'Stagger the timeline: blow the <b>middle</b> first and the outside a moment later, and the walls fall in on themselves.' },
    ],
    build(s, site) {
      frame(s, { x0: -7.5, z0: -5.5, nx: 3, nz: 2, bx: 5, bz: 5.5, storeys: 4, h: 3.2, walls: true, col: 0.55 });
      site.house(-19, -1, { rot: 1.57, w: 9, d: 8, h: 6.5 }); site.house(19, 1, { rot: -1.57, w: 9, d: 8, h: 6.5, color: C.cream });
      site.car(-6, 15.5, { rot: 1.57, color: C.blue }); site.car(5, 15.8, { rot: 1.57, color: C.red }); site.car(12, 15.3, { rot: 1.5, color: C.white });
      site.tree(-12, -14, 1.1); site.tree(11, -15, 1.0); site.tree(0, -18, 1.2); site.detonator(-10, 9); site.shed(9, -11, { rot: 0.2 });
    },
    zone: { rects: [{ c: [0, 0], h: [10.5, 8.5] }] }, site: { c: [0, 0], h: [12.5, 9.5] }, roads: [{ c: [0, 15.5], h: [60, 2.6] }],
  },
  {
    key: 'silos', name: 'Coldharbour Silos', client: 'Coldharbour Grain', blurb: 'Three concrete silos beside a live railway. Fell all three away from the line.',
    budget: 6, maxStanding: 6, minContain: 0.5, maxDamage: 600, dustRef: 60, stars: [0, 700, 900],
    cam: { target: [0, 8, 6], dist: 64, az: 0.35, el: 0.3 },
    brief: ['Fell the three silos south, into the yard.', 'A train is standing on the line to the north.'],
    tips: [
      { when: 'plan0', text: 'A silo is a fat chimney: one charge barely dents it. Put <b>two side by side</b> at the foot of each, on the yard side.' },
    ],
    build(s, site) {
      for (const x of [-9, 0, 9]) {
        s.ring(KIND.SHELL, MAT.CONCRETE, x, 0, 0, 3.2, 0.45, 19, 14, 13, { base: true, name: 'silo wall' });
        s.box(KIND.ROOF, MAT.CONCRETE, [x, 19.6, 0], [2.4, 0.6, 2.4], { cells: 3, name: 'silo head' });
      }
      for (const [x, c] of [[-14, C.loco], [-1, C.rail], [12, C.rail], [25, C.rail]]) {
        site.prop(c === C.loco ? 'locomotive' : 'wagon', true, 9, [{ c: [x, 2.2, -12], h: [6, 2.2, 1.6] }],
          [{ type: 'box', c: [x, 2.3, -12], h: [6, 1.9, 1.5], color: c, style: 0 }, { type: 'box', c: [x, 0.45, -12], h: [5.2, 0.45, 1.1], color: C.black, style: 0 }]);
      }
      site.decor([{ type: 'box', c: [0, 0.08, -12], h: [80, 0.08, 1.8], color: C.rail, style: 0 }]);
      site.shed(18, -4, { name: 'control hut', protect: true, value: 5, rot: 0.3, color: C.cream });
      site.tree(-22, 8, 1.1); site.tree(22, 12, 1); site.detonator(-16, 4);
    },
    zone: { rects: [{ c: [0, 17], h: [17, 13] }] }, site: { c: [0, 3], h: [17, 7] },
  },
  {
    key: 'garage', name: 'Westgate Car Park', client: 'Westgate Retail Park', blurb: 'A long, low deck of concrete with the shoppers\' cars still round it.',
    budget: 10, maxStanding: 5.5, minContain: 0.75, maxDamage: 600, dustRef: 160, stars: [0, 900, 1050], storey: 3,
    cam: { target: [0, 3, 0], dist: 62, az: 0.5, el: 0.42 },
    brief: ['Drop the car park inside the taped zone.', 'The shop and every parked car are someone else\'s.'],
    tips: [{ when: 'plan0', text: 'Long floors want to stay up: they can hang off whatever you leave. Cut whole lines of columns, and let the timeline pull the ends in after the middle.' }],
    build(s, site) {
      frame(s, { x0: -17.5, z0: -7.5, nx: 5, nz: 2, bx: 7, bz: 7.5, storeys: 3, h: 3.0, walls: false, parapet: true, col: 0.6, slab: 0.35, slabCells: 6 });
      site.block(31, 0, { name: 'shop', w: 9, d: 16, h: 6, color: C.white, style: 3, value: 8 });
      const cols = [C.red, C.blue, C.white, C.black, C.yellow, C.teal, C.orange];
      let k = 0; for (let x = -16; x <= 16; x += 4) { site.car(x, -14.5, { rot: 0, color: cols[k++ % 7] }); if (k % 3) site.car(x + 1.5, 14.5, { rot: Math.PI, color: cols[k++ % 7] }); }
      site.tree(-26, 10, 1); site.tree(-25, -11, 1.1); site.detonator(-23, 4);
    },
    zone: { rects: [{ c: [0, 0], h: [20.5, 10.5] }] }, site: { c: [0, 0], h: [21, 11] }, roads: [{ c: [0, -14.5], h: [40, 3] }, { c: [0, 14.5], h: [40, 3] }],
  },
  {
    key: 'bridge', name: 'Mill River Crossing', client: 'County Highways', blurb: 'An old road bridge. All of it goes into the river, none of it onto the banks.',
    budget: 6, maxStanding: 99, minContain: 0.6, maxDamage: 300, dustRef: 50, stars: [0, 880, 1000],
    cam: { target: [0, -2, 0], dist: 56, az: 0.15, el: 0.4 },
    brief: ['Put the bridge in the river.', 'Houses on both banks; a car waits at the barrier.'],
    tips: [{ when: 'plan0', text: 'Debris only counts once it is <b>in the river</b>. The deck rests on two piers and on the banks: cut what it hangs from.' }],
    terrain: {
      ground: false,
      boxes: [{ c: [-61, -3.5, 0], h: [47, 3.5, 70] }, { c: [61, -3.5, 0], h: [47, 3.5, 70] }, { c: [0, -8, 0], h: [14.5, 1, 70] }],
      render: true, hole: { c: [0, 0], h: [14, 400] }, water: { c: [0, 0], h: [14, 140], y: -3.2 },
    },
    build(s, site) {
      for (let i = 0; i < 12; i++) {
        const x0 = -18 + i * 3, end = i < 2 || i >= 10;
        s.box(KIND.DECK, MAT.DECK, [x0 + 1.5, 0.35, 0], [1.5, 0.35, 3.6], { cells: 3, base: end, name: end ? 'deck end (on the bank)' : 'road deck' });
        for (const z of [-3.45, 3.45]) s.box(KIND.WALL, MAT.CONCRETE, [x0 + 1.5, 1.15, z], [1.45, 0.45, 0.15], { cells: 1, name: 'parapet' });
      }
      for (const x of [-6, 6]) {
        s.box(KIND.BEAM, MAT.CONCRETE, [x, -0.25, 0], [0.7, 0.25, 4.0], { cells: 3, name: 'pier cap' });
        for (const z of [-2.4, 2.4]) s.box(KIND.PIER, MAT.CONCRETE, [x, -3.75, z], [0.55, 3.25, 0.55], { cells: 4, base: true, name: 'pier column' });
      }
      site.house(-24, 13, { rot: 0.2 }); site.house(25, -13, { rot: 3.3, color: C.cream }); site.house(27, 12, { rot: -0.2, w: 7, d: 6 });
      site.car(-23, -2, { rot: 1.57, color: C.yellow });
      site.decor([{ type: 'box', c: [-19.5, 0.6, 0], h: [0.1, 0.1, 4], color: C.red, style: 0 }, { type: 'box', c: [19.5, 0.6, 0], h: [0.1, 0.1, 4], color: C.red, style: 0 }]);
      site.tree(-20, -14, 1.1); site.tree(21, 16, 1); site.detonator(-17, -8);
    },
    zone: { rects: [{ c: [0, 0], h: [14, 10] }], maxY: -1.5 }, site: { c: [0, 0], h: [20, 9] }, roads: [{ c: [-45, 0], h: [27, 4] }, { c: [45, 0], h: [27, 4] }], grass: [0.17, 0.24, 0.09],
  },
  {
    key: 'office', name: 'Mercer House', client: 'Mercer Holdings', blurb: 'Nine storeys of offices hemmed in on three sides. There is one way out: the empty lot.',
    budget: 6, maxStanding: 7, minContain: 0.65, maxDamage: 1000, dustRef: 120, stars: [0, 800, 950], storey: 3.4,
    cam: { target: [6, 12, 0], dist: 78, az: 0.25, el: 0.3 },
    brief: ['Lay the tower down across the empty lot to the east.', 'Offices to the north, south and west.'],
    tips: [{ when: 'plan0', text: 'Too tall to implode into this footprint, too few charges to try. Take the lot side out first and keep a hinge on the far side, a fraction of a second later.' }],
    build(s, site) {
      frame(s, { x0: -6, z0: -6, nx: 2, nz: 2, bx: 6, bz: 6, storeys: 9, h: 3.4, walls: true, col: 0.7, wallCells: 3 });
      site.block(-20, 0, { w: 12, d: 20, h: 16, color: C.cream }); site.block(0, 19, { w: 16, d: 10, h: 13, color: C.render }); site.block(1, -19, { w: 18, d: 10, h: 18, color: C.white, style: 3 });
      site.block(-14, 19, { w: 8, d: 10, h: 9, color: C.brick, name: 'corner shop' });
      site.car(45, -12, { rot: 0.2, color: C.blue }); site.tree(38, 12, 1); site.detonator(12, -10);
    },
    zone: { rects: [{ c: [21, 0], h: [16, 9] }, { c: [0, 0], h: [7.5, 7.5] }] }, site: { c: [18, 0], h: [22, 10] }, roads: [{ c: [0, 30], h: [70, 4] }],
  },
  {
    key: 'wedged', name: 'St Anselm\'s Gap', client: 'Diocese & St Anselm\'s Hospital', blurb: 'Eight storeys wedged between a church and a hospital. Straight down, nothing else.',
    budget: 9, maxStanding: 6, minContain: 0.65, maxDamage: 6000, dustRef: 110, stars: [0, 800, 950], storey: 3.2,
    cam: { target: [0, 10, 0], dist: 70, az: 0.45, el: 0.28 },
    brief: ['Implode the tower into its own footprint.', 'The church and the hospital are inches away. Mind the dust: there are patients.'],
    tips: [{ when: 'plan0', text: 'Every charge you fire is dust over the hospital. Blow the core first and let the outside fall into the hole.' }],
    build(s, site) {
      frame(s, { x0: -5, z0: -5, nx: 2, nz: 2, bx: 5, bz: 5, storeys: 8, h: 3.2, walls: true, col: 0.6 });
      site.church(-19, 0, { rot: 0 }); site.hospital(18.5, 0, { w: 13, d: 20, h: 18 });
      site.block(0, -18, { w: 14, d: 8, h: 10, color: C.brick, name: 'terrace' });
      site.car(-4, 13, { rot: 1.57, color: C.white, name: 'ambulance' }); site.car(5, 13, { rot: 1.57, color: C.black });
      site.detonator(-6, 10);
    },
    zone: { rects: [{ c: [0, 0], h: [8.5, 8.5] }] }, site: { c: [0, 2], h: [9, 10] }, roads: [{ c: [0, 13], h: [60, 3] }],
  },
];

export function buildLevel(n) {
  const L = LEVELS[n], s = new Structure(1000 + n * 77), site = new Site();
  L.build(s, site);
  s.finish();
  const terrain = L.terrain || { ground: true, boxes: [] };
  return { L, s, site, level: { ...L, parts: site.parts, props: site.props, terrain, zone: L.zone, det: site.det } };
}
