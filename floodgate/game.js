// Floodgate: the rules. The CPU keeps an exact copy of the land (bedrock, earth, walls and gates) so every
// earthwork can be costed before it is made, undone during planning, and uploaded to the simulation in one
// go. Storms are hydrographs: river flow, rain and tide rising to a forecast peak and falling away. The
// census that comes back from the GPU tells us which houses and fields got wet, whether the square is
// under water, and where earthworks are being scoured away.
import { N, MAX_GATES, MAX_PUMPS, MAX_ZONES, TILES, TILE } from './sim.js?v=28';
import { LEVELS, build, paint, nearest, pointAt } from './maps.js?v=28';

const NN = N * N;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export const STEPS = 8;               // sim steps per frame at 1x
export const SIM_DT = 0.15;
export const RAIN_SCALE = 0.025;
export const PRICES = { earth: 0.15, dig: 0.07, bags: 2.2, gate: 140, pump: 180, rush: 1.6 };
export const TOOLS = {
  levee: { key: '1', name: 'Levee', levels: [2, 3, 4.2], unit: 'high' },
  dig: { key: '2', name: 'Channel', levels: [1.5, 2.5, 3.5], unit: 'deep' },
  bags: { key: '3', name: 'Sandbags', levels: [1.0, 1.0, 1.0] },
  gate: { key: '4', name: 'Sluice gate' },
  pump: { key: '5', name: 'Pump' },
};
const SQUARE_FAIL = 0.22, SQUARE_GRACE = 2.5, HOUSE_WET = 0.3, FIELD_WET = 0.18;
const PLAN_TIME = 150;
const BEST_KEY = 'floodgate.best.v1';

export function loadBest() { try { return JSON.parse(localStorage.getItem(BEST_KEY)) || {}; } catch (e) { return {}; } }
function saveBest(b) { try { localStorage.setItem(BEST_KEY, JSON.stringify(b)); } catch (e) { /* private mode */ } }

export class Game {
  constructor(sim, world, fx) {
    this.sim = sim; this.world = world; this.fx = fx;          // fx: { emit(type, data) }
    this.phase = 'intro';
    this.level = 0; this.stormIx = 0;
    this.tool = null; this.toolLevel = 1;
    this.undoStack = [];
    this.events = [];
    this.best = loadBest();
    this.speed = 1; this.paused = false;
    this.tut = null;
  }

  // ------------------------------------------------------------------------------------------ levels
  load(ix) {
    ix = clamp(ix | 0, 0, LEVELS.length - 1);
    this.level = ix; this.def = LEVELS[ix];
    const W = this.W = build(this.def);
    W.paint = paint(W);
    this.b = W.b; this.s = W.s; this.str = W.str;
    this.budget = this.def.budget; this.spoil = 0; this.spent = 0;
    this.stormIx = 0; this.stormT = 0; this.events = []; this.undoStack = [];
    this.gates = []; this.pumps = [];
    this.houseState = W.houses.map(() => ({ wet: false, ruined: false, level: -100, max: 0 }));
    this.fieldState = W.fields.map(() => ({ wet: false, lost: false }));
    this.breaches = []; this.tileLost = new Float32Array(TILES * TILES); this.tileFlag = new Uint8Array(TILES * TILES);
    this.squareT = 0; this.squareMax = 0; this.lostReason = null;
    // the gauge: the river beside the town
    const sq = W.square;
    const nr0 = nearest(W.rivers[0].info, sq.x, sq.z);
    const nr = pointAt(W.rivers[0].info, Math.max(0.02, nr0.t - 0.07));
    this.gauge = { x: nr.x, z: nr.z };
    this.zones = [...W.zones, { x0: nr.x - 2, z0: nr.z - 2, x1: nr.x + 2, z1: nr.z + 2, kind: 'gauge' }];
    this.gaugeZone = this.zones.length - 1;
    this.sim.uploadZones(this.zones);
    this.sim.uploadStr(this.str);
    this.sim.upload(this.b, this.s, W.water, 1);
    this.sim.u.tide.value = W.tide;
    this.sim.u.ero.value = 0; this.sim.u.thermal.value = 0; this.sim.u.rain.value = 0;
    this.sim.clearDebris();
    this.world.buildTown(W, (x, z) => this.groundAt(x, z));
    for (const g of W.prebuilt) this.placeGate([g.a[0], g.a[1]], [g.b[0], g.b[1]], { sill: g.sill, top: g.top, free: true });
    this.setFlow(0);
    this.phase = 'plan'; this.planT = 0; this.stormT = 0;
    this.normalStage = null;
    this.tut = this.def.tutorial ? { step: 0, t: 0 } : null;
    this.fx.emit('level', { ix });
    return W;
  }

  // base flow (x = 0) or the storm's flow at x in 0..1
  setFlow(x, storm) {
    const W = this.W;
    W.inflows.forEach((inf, k) => {
      let mult = 1;
      if (storm) {
        const pk = storm.peaks ? storm.peaks[k] : storm.peak;
        mult = 1 + (storm.surge[k] ?? 0) * this.shape(x, pk);
      }
      this.sim.stages[k].x = inf.q0 * mult / Math.max(1, inf.cells);
    });
    let tideRise = storm && storm.tide ? storm.tide * this.shape(x, storm.peak) : 0;
    // the reach below the board rises with the flood too
    if (storm) tideRise += (this.def.backwater ?? 0.7) * Math.max(...storm.surge) * this.shape(x, storm.peak ?? Math.max(...storm.peaks));
    this.sim.u.tide.value = W.tide + tideRise;
    this.sim.u.rain.value = storm ? storm.rain * RAIN_SCALE * this.shape(x, Math.max(0.15, (storm.peak ?? 0.5) - 0.12)) : 0;
  }
  shape(x, pk) { return x < pk ? sstep(0.04, pk, x) : 1 - sstep(pk + 0.06, 0.97, x); }
  get storm() { return this.def.storms[this.stormIx]; }

  // ----------------------------------------------------------------------------------------- the land
  groundAt(x, z, raw = false) {
    x = clamp(x - 0.5, 0, N - 1.001); z = clamp(z - 0.5, 0, N - 1.001);
    const x0 = x | 0, z0 = z | 0, tx = x - x0, tz = z - z0;
    const g = (i) => this.b[i] + this.s[i] + (!raw && this.str[i * 4 + 1] === 0 ? this.str[i * 4] : 0);
    const i = z0 * N + x0;
    return lerp(lerp(g(i), g(i + 1), tx), lerp(g(i + N), g(i + N + 1), tx), tz);
  }
  gi(i) { return this.b[i] + this.s[i]; }
  allowed(i, digging) {
    const code = this.str[i * 4 + 1], arm = this.str[i * 4 + 2];
    if (code !== 0) return false;
    if (arm > 0.95) return false;
    if (!digging && (this.W.CH[i] || this.W.sea?.[i])) return false;      // no heaping earth into the river
    return true;
  }
  // cells near a polyline with their distance and the interpolated per-vertex value
  _alongPath(pts, vals, reach, fn) {
    let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
    for (const p of pts) { x0 = Math.min(x0, p.x); z0 = Math.min(z0, p.z); x1 = Math.max(x1, p.x); z1 = Math.max(z1, p.z); }
    x0 = Math.max(0, Math.floor(x0 - reach)); z0 = Math.max(0, Math.floor(z0 - reach)); x1 = Math.min(N - 1, Math.ceil(x1 + reach)); z1 = Math.min(N - 1, Math.ceil(z1 + reach));
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const X = x + 0.5, Z = z + 0.5;
      let best = 1e9, bv = 0;
      for (let k = 0; k < pts.length - 1; k++) {
        const a = pts[k], b = pts[k + 1];
        const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1;
        const t = clamp(((X - a.x) * dx + (Z - a.z) * dz) / l2, 0, 1);
        const d = Math.hypot(X - a.x - dx * t, Z - a.z - dz * t);
        if (d < best) { best = d; bv = lerp(vals[k], vals[k + 1], t); }
      }
      if (pts.length === 1) { best = Math.hypot(X - pts[0].x, Z - pts[0].z); bv = vals[0]; }
      if (best <= reach) fn(z * N + x, best, bv);
    }
  }
  _vertexGround(p, mode) {
    let v = mode === 'min' ? 1e9 : -1e9;
    for (let dz = -1.5; dz <= 1.5; dz += 1.5) for (let dx = -1.5; dx <= 1.5; dx += 1.5) {
      const g = this.groundAt(p.x + dx, p.z + dz, true);
      v = mode === 'min' ? Math.min(v, g) : Math.max(v, g);
    }
    return v;
  }

  // what a stroke of the current tool would do: { cells: Map(i -> [b, s, wall]), volume, cost, ok, ribbon, width }
  plan(tool, pts, lvl = this.toolLevel) {
    const res = { tool, cost: 0, volume: 0, cells: new Map(), ok: true, why: '', ribbon: [], width: 2 };
    if (!pts || pts.length < 1) { res.ok = false; return res; }
    const T = TOOLS[tool];
    if (tool === 'levee') {
      const H = T.levels[lvl], halfTop = 1.3, slope = 0.62;
      const base = pts.map((p) => this._vertexGround(p, 'max'));
      const crest = base.map((_, i) => { let m = -1e9; for (let k = Math.max(0, i - 2); k <= Math.min(base.length - 1, i + 2); k++) m = Math.max(m, base[k]); return m + H; });
      if (pts.length === 1) { pts = [pts[0], { x: pts[0].x + 0.01, z: pts[0].z }]; crest.push(crest[0]); }
      this._alongPath(pts, crest, halfTop + H / slope + 1, (i, d, c) => {
        if (!this.allowed(i)) return;
        const tgt = c - Math.max(0, d - halfTop) * slope;
        const g = this.gi(i);
        if (tgt > g + 0.01) { res.cells.set(i, [this.b[i], this.s[i] + (tgt - g), this.str[i * 4]]); res.volume += tgt - g; }
      });
      const fromSpoil = Math.min(this.spoil, res.volume);
      res.cost = (res.volume - fromSpoil) * PRICES.earth;
      res.spoilUsed = fromSpoil;
      res.ribbon = pts.map((p, k) => ({ x: p.x, z: p.z, y: crest[k] ?? crest[crest.length - 1] }));
      res.width = halfTop * 2 + 1.5;
      res.label = `${T.name} · ${H} high`;
    } else if (tool === 'dig') {
      const D = T.levels[lvl], halfBot = 1.6, slope = 1.0;
      const bed = pts.map((p) => this._vertexGround(p, 'min') - D);
      if (pts.length === 1) { pts = [pts[0], { x: pts[0].x + 0.01, z: pts[0].z }]; bed.push(bed[0]); }
      this._alongPath(pts, bed, halfBot + D / slope + 3, (i, d, bd) => {
        if (!this.allowed(i, true)) return;
        const tgt = bd + Math.max(0, d - halfBot) * slope;
        const g = this.gi(i);
        if (tgt < g - 0.01) {
          const cut = g - tgt;
          const fromS = Math.min(this.s[i], cut);
          res.cells.set(i, [this.b[i] - (cut - fromS), this.s[i] - fromS, this.str[i * 4]]);
          res.volume += cut;
        }
      });
      res.cost = res.volume * PRICES.dig;
      res.ribbon = pts.map((p, k) => ({ x: p.x, z: p.z, y: (bed[k] ?? bed[bed.length - 1]) + D + 0.3 }));
      res.width = halfBot * 2 + D * 2;
      res.label = `${T.name} · ${D} deep`;
    } else if (tool === 'bags') {
      const add = 1.1;
      const vals = pts.map(() => 0);
      if (pts.length === 1) { pts = [pts[0], { x: pts[0].x + 0.01, z: pts[0].z }]; vals.push(0); }
      this._alongPath(pts, vals, 1.05, (i) => {
        if (!this.allowed(i)) return;
        const w = this.str[i * 4];
        const nw = Math.min(2.2, w + add);
        if (nw > w + 0.01) { res.cells.set(i, [this.b[i], this.s[i], nw]); res.volume += nw - w; }
      });
      res.cost = res.volume * PRICES.bags * (this.phase === 'play' ? PRICES.rush : 1);
      res.ribbon = pts.map((p) => ({ x: p.x, z: p.z, y: this.groundAt(p.x, p.z) + 1.2 }));
      res.width = 2.2;
      res.label = this.phase === 'play' ? 'Sandbags · rush price' : 'Sandbags';
    } else if (tool === 'gate') {
      const a = pts[0], b = pts[pts.length - 1];
      let L = Math.hypot(b.x - a.x, b.z - a.z);
      if (L > 16) { const k = 16 / L; b.x = a.x + (b.x - a.x) * k; b.z = a.z + (b.z - a.z) * k; L = 16; }
      res.gate = this._gateGeom(a, b);
      res.ok = L >= 4 && this.gates.length < MAX_GATES && res.gate.ok;
      res.why = L < 4 ? 'Drag across a bank or channel (at least 4 wide)' : this.gates.length >= MAX_GATES ? 'No more gates' : res.gate.why;
      res.cost = PRICES.gate;
      res.ribbon = [{ x: a.x, z: a.z, y: res.gate.top }, { x: b.x, z: b.z, y: res.gate.top }];
      res.width = 2.2;
      res.label = `Sluice gate · sill ${(res.gate.sill - (this.W.tide)).toFixed(1)}`;
    } else if (tool === 'pump') {
      const a = pts[0], b = pts[pts.length - 1];
      const L = Math.hypot(b.x - a.x, b.z - a.z);
      res.ok = L >= 6 && L <= 90 && this.pumps.length < MAX_PUMPS;
      res.why = L < 6 ? 'Drag from the water to where it should go' : L > 90 ? 'Too far: 90 at most' : 'No more pumps';
      res.cost = PRICES.pump;
      res.ribbon = [{ x: a.x, z: a.z, y: this.groundAt(a.x, a.z) + 1.5 }, { x: b.x, z: b.z, y: this.groundAt(b.x, b.z) + 1.5 }];
      res.width = 1.2;
      res.label = 'Pump';
    }
    if (res.cost > this.budget + 0.5) { res.ok = false; res.why = 'Not enough money'; }
    if ((tool === 'levee' || tool === 'dig' || tool === 'bags') && res.cells.size === 0) { res.ok = false; res.why = res.why || 'Nothing to do here'; }
    if (this.phase === 'play' && tool !== 'bags') { res.ok = false; res.why = 'During a storm only sandbags can be laid'; }
    return res;
  }

  _gateGeom(a, b, o = {}) {
    const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz) || 1;
    const ux = dx / L, uz = dz / L, nx = -uz, nz = ux;
    const line = [];
    for (let t = 0; t <= L; t += 0.5) line.push({ x: a.x + ux * t, z: a.z + uz * t });
    let sill = 1e9, top = -1e9, ok = true, why = '';
    for (const p of line) {
      const i = Math.floor(clamp(p.z, 0, N - 1)) * N + Math.floor(clamp(p.x, 0, N - 1));
      const code = this.str[i * 4 + 1], arm = this.str[i * 4 + 2];
      if ((code !== 0) || arm > 0.95) { ok = false; why = 'Something is in the way'; }
      sill = Math.min(sill, this.b[i] + Math.min(this.s[i], this.str[i * 4 + 3]));
      top = Math.max(top, this.gi(i) + this.str[i * 4]);
    }
    // the sill: as low as the lower side of whatever the gate stands across, but never below the river's normal level
    const cx = (a.x + b.x) / 2, cz = (a.z + b.z) / 2;
    let side = 1e9;
    for (const k of [-9, -6, 6, 9]) side = Math.min(side, this.groundAt(cx + nx * k, cz + nz * k, true));
    const wl = this.W.WL[Math.floor(clamp(cz, 0, N - 1)) * N + Math.floor(clamp(cx, 0, N - 1))];
    sill = Math.min(sill, Math.max(side, wl + 0.4));
    if (o.sill !== undefined) sill = o.sill;
    top = o.top !== undefined ? o.top : Math.max(top + 0.4, sill + 1.6);
    return { ax: a.x, az: a.z, bx: b.x, bz: b.z, ux, uz, nx, nz, L, line, sill, top, ok, why };
  }

  commit(res) {
    if (!res.ok) { this.fx.emit('deny', { why: res.why }); return false; }
    this.pushUndo();
    if (res.tool === 'gate') { this.placeGate([res.gate.ax, res.gate.az], [res.gate.bx, res.gate.bz]); this.budget -= res.cost; this.spent += res.cost; }
    else if (res.tool === 'pump') {
      const r = res.ribbon;
      const p = { ax: r[0].x, az: r[0].z, bx: r[1].x, bz: r[1].z, rate: 4.0, on: true };
      this.pumps.push(p); this.world.addPump(p, (x, z) => this.groundAt(x, z));
      this.sim.setPumps(this.pumps);
      this.budget -= res.cost; this.spent += res.cost;
    } else {
      for (const [i, [b, s, w]] of res.cells) { this.b[i] = b; this.s[i] = s; this.str[i * 4] = w; }
      if (res.tool === 'levee') this.spoil -= res.spoilUsed;
      if (res.tool === 'dig') this.spoil += res.volume;
      this.budget -= res.cost; this.spent += res.cost;
      this.syncLand();
    }
    this.fx.emit('built', { tool: res.tool, cost: res.cost, x: res.ribbon[0]?.x, z: res.ribbon[0]?.z, volume: res.volume });
    return true;
  }

  placeGate(a, b, o = {}) {
    const id = this.gates.length + 1;
    const g = this._gateGeom({ x: a[0], z: a[1] }, { x: b[0], z: b[1] }, o);
    // cut a culvert through whatever earth the gate stands in, down to its sill, and line it
    const cutTo = (i) => {
      const gnd = this.gi(i);
      if (gnd > g.sill) { const cut = gnd - g.sill; const fs = Math.min(this.s[i], cut); this.s[i] -= fs; this.b[i] -= cut - fs; }
      this.str[i * 4 + 2] = Math.max(this.str[i * 4 + 2], 0.97);
      this.str[i * 4] = 0;
    };
    for (let t = -1; t <= g.L + 1; t += 0.5) {
      for (const dir of [-1, 1]) {
        // walk out from the gate line until the ground has been at or below the sill for a few cells
        let lowRun = 0, last = -1;
        for (let k = 0; k <= 40; k += 0.5) {
          const x = g.ax + g.ux * t + g.nx * k * dir, z = g.az + g.uz * t + g.nz * k * dir;
          if (x < 1 || z < 1 || x > N - 2 || z > N - 2) break;
          const i = Math.floor(z) * N + Math.floor(x);
          if (i === last) continue;
          last = i;
          if (this.str[i * 4 + 1] !== 0 && this.str[i * 4 + 1] !== id) break;
          if (this.str[i * 4 + 2] > 0.99 && this.str[i * 4 + 1] === 0 && k > 1) break;
          if (this.gi(i) <= g.sill + 0.05) { if (++lowRun >= 3) break; } else lowRun = 0;
          if (t >= 0 && t <= g.L) cutTo(i);
        }
      }
    }
    // masonry abutments: the earth either side of the gate is faced so the water cannot work round its ends
    for (let t = -4; t <= g.L + 4; t += 0.5) for (let off = -3; off <= 3; off += 0.5) {
      const x = g.ax + g.ux * t + g.nx * off, z = g.az + g.uz * t + g.nz * off;
      if (x < 1 || z < 1 || x > N - 2 || z > N - 2) continue;
      const i = Math.floor(z) * N + Math.floor(x);
      if (this.str[i * 4 + 1] === 0 || this.str[i * 4 + 1] === id) this.str[i * 4 + 2] = Math.max(this.str[i * 4 + 2], 0.97);
    }
    // the gate itself spans the whole cut, one cell past each end
    for (let t = -1.5; t <= g.L + 1.5; t += 0.5) for (const off of [-0.5, 0, 0.5]) {
      const x = g.ax + g.ux * t + g.nx * off, z = g.az + g.uz * t + g.nz * off;
      const i = Math.floor(clamp(z, 0, N - 1)) * N + Math.floor(clamp(x, 0, N - 1));
      if (this.str[i * 4 + 1] !== 0 && this.str[i * 4 + 1] !== id) continue;
      this.str[i * 4] = Math.max(0, g.top - this.gi(i)); this.str[i * 4 + 1] = id; this.str[i * 4 + 2] = 1;
    }
    const gate = { id, ...g, open: 0, prebuilt: !!o.free };
    this.gates.push(gate);
    this.sim.gates[id].x = 1;
    this.world.addGate(gate);
    this.syncLand();
    return gate;
  }
  toggleGate(i, open) {
    const g = this.gates[i]; if (!g) return;
    // a sluice opens in thirds: each click lifts it another third, a click when fully open shuts it
    if (open === undefined) g.open = g.open >= 0.99 ? 0 : Math.min(1, Math.round(g.open * 3 + 1) / 3);
    else g.open = open === true ? 1 : open === false ? 0 : clamp(+open, 0, 1);
    this.fx.emit('gate', { g, open: g.open });
  }
  updateGates(dt) {
    for (const g of this.gates) {
      const want = 1 - g.open, v = this.sim.gates[g.id];
      v.x += Math.sign(want - v.x) * Math.min(Math.abs(want - v.x), dt * 0.9);
    }
  }

  syncLand() {
    this.sim.uploadStr(this.str);
    this.sim.upload(this.b, this.s, null, 0);
  }

  pushUndo() {
    if (this.phase !== 'plan') return;
    this.undoStack.push({ b: this.b.slice(), s: this.s.slice(), str: this.str.slice(), budget: this.budget, spoil: this.spoil, spent: this.spent, gates: this.gates.length, pumps: this.pumps.length });
    if (this.undoStack.length > 16) this.undoStack.shift();
  }
  undo() {
    if (this.phase !== 'plan') return false;
    const u = this.undoStack.pop(); if (!u) return false;
    this.b.set(u.b); this.s.set(u.s); this.str.set(u.str);
    this.budget = u.budget; this.spoil = u.spoil; this.spent = u.spent;
    while (this.gates.length > u.gates) { const g = this.gates.pop(); this.sim.gates[g.id].x = 1; const r = this.world.gates.pop(); this.world.props.remove(r.grp); }
    while (this.pumps.length > u.pumps) { this.pumps.pop(); const r = this.world.pumps.pop(); this.world.props.remove(r.grp); }
    this.sim.setPumps(this.pumps);
    this.syncLand();
    this.fx.emit('undo', {});
    return true;
  }

  // ------------------------------------------------------------------------------------------ storms
  startStorm() {
    if (this.phase !== 'plan') return;
    this.phase = 'play'; this.stormT = 0; this.undoStack = [];
    this.sim.markStormStart();
    this.sim.u.ero.value = 1; this.sim.u.thermal.value = 1;
    this.tileLost.fill(0); this.tileFlag.fill(0); this.tileBase = null;
    this.squareT = 0; this.squareMax = 0;
    this.stormEvents = [];
    this.stageMax = 0;
    this.houseState.forEach((h) => { h.stormMax = 0; });
    this.fx.emit('storm', { ix: this.stormIx, storm: this.storm });
  }

  // called every frame with the real dt; returns sim steps to run this frame
  update(dt) {
    this.updateGates(dt);
    if (this.phase === 'plan') {
      this.planT += dt;
      this.setFlow(0);
      if (this.tut) this.tutorial(dt);
      if (!this.tut && this.planLimit() && this.planT > this.planLimit()) this.startStorm();
      return STEPS;
    }
    if (this.phase === 'play') {
      const st = this.storm;
      this.stormT += dt * this.speed;
      const x = clamp(this.stormT / st.dur, 0, 1);
      this.setFlow(x, st);
      this.readCensus(dt * this.speed);
      if (this.tut) this.tutorial(dt);
      // driftwood comes down the river with the flood
      this._debrisT = (this._debrisT || 0) + dt * this.speed * (0.4 + 2.5 * this.shape(x, st.peak));
      if (this._debrisT > 1) {
        this._debrisT = 0;
        const inf = this.W.inflows[Math.floor(Math.random() * this.W.inflows.length)];
        this.sim.spawnDebris(clamp(inf.x, 4, N - 4), clamp(inf.z, 4, N - 4), 2, 0, 5);
      }
      if (this.phase === 'play' && this.stormT >= st.dur + 6) this.endStorm();
      return STEPS * this.speed;
    }
    // won/lost: the water keeps moving, slowly
    if (this.phase === 'won' || this.phase === 'lost') { this.setFlow(0); return STEPS; }
    return STEPS;
  }
  planLimit() { return this.def.tutorial ? 0 : PLAN_TIME; }

  readCensus(dt) {
    const sim = this.sim;
    if (!sim.censusReady || sim.censusStamp === this._lastStamp || this.stormT < 0.5) return;
    this._lastStamp = sim.censusStamp;
    const c = sim.census, W = this.W;
    // the square
    const sq = c[0];
    this.squareDepth = sq; this.squareMax = Math.max(this.squareMax, sq);
    if (sq > SQUARE_FAIL) {
      this.squareT += dt;
      if (!this._squareWarned) { this._squareWarned = true; this.fx.emit('squareWarn', {}); }
      if (this.squareT > SQUARE_GRACE) { this.lose('The market square went under.'); return; }
    } else { this.squareT = Math.max(0, this.squareT - dt * 0.5); if (sq < SQUARE_FAIL * 0.5) this._squareWarned = false; }
    // the river gauge
    const gz = c[this.gaugeZone * 4 + 3];
    if (this.normalStage === null || this.phase === 'plan') this.normalStage = gz;
    this.stage = gz - (this.normalStage ?? gz); this.stageMax = Math.max(this.stageMax || 0, this.stage);
    // houses
    W.houses.forEach((h, k) => {
      const z = h.zone * 4, mean = c[z], mx = c[z + 1];
      const st = this.houseState[k];
      if (st.ruined) return;
      st.max = Math.max(st.max, mx);
      if (mean > HOUSE_WET || mx > HOUSE_WET * 1.6) {
        if (!st.wet) {
          st.wet = true; st.level = h.y + mx;
          this.logEvent('house', h.x, h.z, `${h.name || 'A house'} flooded`);
          this.sim.spawnDebris(h.x, h.z, 6, -1, Math.max(h.w, h.d) * 0.6);
          this.fx.emit('houseFlood', { h, k, value: h.value });
        }
        st.level = Math.max(st.level, h.y + mx);
        this.world.setHouseFlood(k, st.level, false);
      }
    });
    W.fields.forEach((f, k) => {
      const z = f.zone * 4;
      const st = this.fieldState[k];
      if (st.lost) return;
      if (c[z] > FIELD_WET && c[z + 2] > 0.4 && !st.wet) { st.wet = true; this.logEvent('field', f.x, f.z, 'A field went under'); this.fx.emit('fieldFlood', { f, value: f.value }); }
    });
    // scour on earthworks: a tile losing earth fast while water runs over it is a breach
    for (let t = 0; t < TILES * TILES; t++) {
      const o = (MAX_ZONES + t) * 4;
      const lost = c[o], over = c[o + 3];
      const prev = this.tileLost[t]; this.tileLost[t] = lost;
      // count only earth lost in this storm: old scars from earlier storms are not new breaches
      if (!this.tileBase) continue;
      if (!this.tileFlag[t] && lost - this.tileBase[t] > 16 && over > 2 && lost - prev >= 0) {
        this.tileFlag[t] = 1;
        const x = c[o + 1], z = c[o + 2];
        // one breach per stretch of bank: merge with any this storm within 28 cells
        if (this.breaches.some((b) => b.storm === this.stormIx && Math.hypot(b.x - x, b.z - z) < 28)) continue;
        // the reservoir floor shifting under deep water is not a breach either
        if (this.def.lake && z < this.def.lake.zMax) continue;
        // water running through an open culvert is the gate working, not a breach
        if (this.gates.some((g) => Math.hypot((g.ax + g.bx) / 2 - x, (g.az + g.bz) / 2 - z) < 16 + g.L / 2)) continue;
        this.breaches.push({ x, z, t: this.stormT, storm: this.stormIx });
        this.logEvent('breach', x, z, 'Earthwork breached');
        this.sim.spawnDebris(x, z, 8, 0, 4);
        this.fx.emit('breach', { x, z });
      }
    }
    if (!this.tileBase) this.tileBase = this.tileLost.slice();
  }

  logEvent(type, x, z, text) {
    const e = { type, x, z, text, t: this.stormT, storm: this.stormIx };
    this.events.push(e); (this.stormEvents || []).push(e);
    return e;
  }

  endStorm() {
    // tally this storm: wet houses are ruined, wet fields lost
    const lostH = [], lostF = [];
    this.houseState.forEach((st, k) => { if (st.wet && !st.ruined) { st.ruined = true; lostH.push(this.W.houses[k]); this.world.setHouseFlood(k, st.level, true); } });
    this.fieldState.forEach((st, k) => { if (st.wet && !st.lost) { st.lost = true; lostF.push(this.W.fields[k]); } });
    this.sim.settle();
    this.sim.u.ero.value = 0; this.sim.u.thermal.value = 0;
    const report = { storm: this.storm, ix: this.stormIx, lostH, lostF, events: this.stormEvents, stageMax: this.stageMax, squareMax: this.squareMax };
    this.lastReport = report;
    this.stormIx++;
    // read the land back: scour and silt are now the board's truth
    this._syncing = this.sim.read().then((a) => {
      for (let i = 0; i < NN; i++) { this.b[i] = a[i * 4]; this.s[i] = a[i * 4 + 1]; }
      this._syncing = null;
    });
    if (this.stormIx >= this.def.storms.length) { this.win(); return; }
    this.phase = 'plan'; this.planT = 0;
    this.budget += this.def.grant; report.grant = this.def.grant;
    this.fx.emit('stormEnd', report);
  }

  score() {
    let kept = 0, total = 0, fields = 0, fieldsTotal = 0;
    this.W.houses.forEach((h, k) => { total += h.value; if (!this.houseState[k].ruined && !this.houseState[k].wet) kept += h.value; });
    this.W.fields.forEach((f, k) => { fieldsTotal += f.value; if (!this.fieldState[k].lost && !this.fieldState[k].wet) fields += f.value; });
    const money = Math.round(Math.max(0, this.budget) * 0.5);
    const storms = Math.min(this.stormIx, this.def.storms.length) * 150;
    const sum = kept + fields + money + (this.phase === 'lost' ? 0 : storms);
    const ratio = (kept + fields) / Math.max(1, total + fieldsTotal);
    const stars = this.phase === 'lost' ? 0 : ratio >= 0.95 ? 3 : ratio >= 0.75 ? 2 : 1;
    return { kept, total, fields, fieldsTotal, money, storms, sum, ratio, stars, housesLost: this.houseState.filter((s) => s.ruined || s.wet).length, houses: this.W.houses.length };
  }

  win() {
    this.phase = 'won';
    const sc = this.score();
    const id = this.def.id, prev = this.best[id];
    this.newBest = !prev || sc.sum > prev.score;
    if (this.newBest) this.best[id] = { score: sc.sum, stars: Math.max(sc.stars, prev?.stars || 0) };
    else this.best[id].stars = Math.max(sc.stars, prev.stars || 0);
    this.best.unlocked = Math.max(this.best.unlocked || 0, this.level + 1);
    saveBest(this.best);
    this.fx.emit('won', { score: sc });
  }
  lose(reason) {
    if (this.phase !== 'play') return;
    this.phase = 'lost'; this.lostReason = reason;
    const q = this.W.square;
    this.logEvent('square', q.x, q.z, 'The square flooded');
    this.houseState.forEach((st, k) => { if (st.wet) this.world.setHouseFlood(k, st.level, true); });
    this.sim.u.ero.value = 0.5;
    this.fx.emit('lost', { reason, score: this.score() });
  }

  // ------------------------------------------------------------------------------------------ tutorial
  // coverage of the tutorial line by earth or sandbags at least 1.2 above the natural ground
  lineCovered(line, need = 1.2) {
    let ok = 0, n = 0;
    for (let k = 0; k < line.length - 1; k++) for (let t = 0; t < 1; t += 0.1) {
      const x = lerp(line[k][0], line[k + 1][0], t), z = lerp(line[k][1], line[k + 1][1], t);
      let best = 0;
      for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
        const i = Math.floor(z + dz) * N + Math.floor(x + dx);
        best = Math.max(best, this.s[i] - this.str[i * 4 + 3] + (this.str[i * 4 + 1] === 0 ? this.str[i * 4] : 0));
      }
      n++; if (best >= need) ok++;
    }
    return ok / Math.max(1, n);
  }
  tutorial(dt) {
    const T = this.tut, W = this.W;
    T.t += dt;
    const go = (s) => { T.step = s; T.t = 0; this.fx.emit('tutorial', { step: s }); };
    switch (T.step) {
      case 0: if (T.t > 0.2) go(1); break;                       // welcome, look around
      case 1: if (T.moved && T.t > 1.5) go(2); break;
      case 2: if (this.tool === 'levee') go(3); break;
      case 3: if (this.lineCovered(W.tutorialLine) > 0.8) go(4); break;
      case 4: if (this.phase === 'play') go(5); else if (this.lineCovered(W.tutorialLine) < 0.5) go(3); break;   // undone: back to the levee          // start the storm
      case 5: if (this.phase === 'plan' && this.stormIx === 1) go(6); break;
      case 6: if (this.gates.some((g) => !g.prebuilt && Math.hypot((g.ax + g.bx) / 2 - (W.gateHint[0][0] + W.gateHint[1][0]) / 2, (g.az + g.bz) / 2 - (W.gateHint[0][1] + W.gateHint[1][1]) / 2) < 30)) go(7); break;
      case 7: if (this.phase === 'play') go(8); break;
      case 8: if (this.storm && this.stormT / this.storm.dur > 0.3 && this.gates.some((g) => g.open < 0.99)) go(9); break;
      case 9: if (this.gates.every((g) => g.open >= 0.99) || (this.storm && this.stormT / this.storm.dur > 0.7) || this.phase !== 'play') go(10); break;
      default: break;
    }
  }

  // ------------------------------------------------------------------------------------------ state
  state() {
    const sc = this.def ? this.score() : null;
    return {
      level: this.level, levelId: this.def?.id, phase: this.phase, storm: this.stormIx, storms: this.def?.storms.length,
      stormT: this.stormT, planT: this.planT, budget: Math.round(this.budget), spoil: Math.round(this.spoil), score: sc?.sum ?? 0, stars: sc?.stars ?? 0,
      housesLost: sc?.housesLost ?? 0, houses: sc?.houses ?? 0, squareDepth: this.squareDepth ?? 0, squareMax: this.squareMax ?? 0,
      stage: this.stage ?? 0, stageMax: this.stageMax ?? 0, gates: this.gates.map((g) => +g.open.toFixed(2)), pumps: this.pumps.length,
      breaches: this.breaches.length, events: this.events.length, tutorial: this.tut?.step ?? null, reason: this.lostReason,
    };
  }
}
