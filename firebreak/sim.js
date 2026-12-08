// Firebreak: the fire, as a grid of 512 x 512 cells of 4 m in WebGPU compute.
//
// Each cell holds (fuel left 0..1, fire intensity 0..1, ignition 0..1 or burnt >= 1 or cleared -1, water).
// One step reads one buffer and writes the other:
//   - a burning cell grows towards its fuel's peak intensity, eats its fuel, and dies down when it is gone;
//     water quenches it, and a quenched cell with fuel left can catch again later.
//   - an unburnt cell gathers heat from the burning cells around it, out to two cells away. Each neighbour
//     counts for more when the wind blows from it to here and when it lies downhill (fire runs uphill);
//     the second ring only counts for a crowning fire, so a narrow hand-cut line stops a grass fire but not
//     a pine fire with the wind behind it. Moisture (the ground's own, the afternoon's, and any water
//     dropped on it) slows all of this. When the heat gathered reaches 1, the cell catches.
//   - spotting: now and then an unburnt cell looks a random distance upwind; if a crown fire is burning
//     there, an ember lands here and it catches, wherever the breaks are.
// Orders from the crews are applied once per frame as capsules: cut (clear the fuel), light, or water.
// Once per frame the state is published to a filterable texture, a coarse glow map is blurred from it for
// lighting the smoke and the ground, and a small statistics pass (8 x 8 blocks + every house) is read back.
import * as THREE from 'three/webgpu';
import {
  Fn, If, Loop, float, int, uint, vec2, vec4, ivec2, instanceIndex, instancedArray, storageTexture, textureStore,
  uniform, uniformArray, select, max, min, clamp, smoothstep, length, dot, hash, NodeAccess,
} from 'three/tsl';
import { N, CELL, FUEL_PARAMS, MAX_HOUSES } from './world.js?v=6';

export const BLK = 8, BN = N / BLK;          // statistics blocks: 64 x 64 of 8 x 8 cells
export const GN = 128;                       // glow map
export const MAX_OPS = 24;
const OFFS = [];
for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (dx || dy) OFFS.push([dx, dy]);

export class FireSim {
  constructor(renderer) {
    this.renderer = renderer;
    const NN = N * N;
    const S = [instancedArray(NN, 'vec4').setName('fireA'), instancedArray(NN, 'vec4').setName('fireB')];
    const ST = instancedArray(NN, 'vec4').setName('cellStatic');      // height, type, moisture, fuel load
    const HB = instancedArray(NN, 'float').setName('cellHeight');
    const HC = instancedArray(MAX_HOUSES, 'float').setName('houseCells');
    const OUT = instancedArray(BN * BN + MAX_HOUSES, 'vec4').setName('statsOut');
    this.S = S; this.ST = ST; this.HB = HB; this.HC = HC; this.OUT = OUT;
    this.cur = 0; this.steps = 0;

    const mkTex = (n) => {
      const t = new THREE.StorageTexture(n, n);
      t.type = THREE.HalfFloatType; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      t.magFilter = t.minFilter = THREE.LinearFilter; t.generateMipmaps = false;
      return t;
    };
    this.tex = mkTex(N); this.glow = mkTex(GN);

    this.windW = new Float32Array(24);
    this.windWv = []; for (let i = 0; i < 6; i++) this.windWv.push(new THREE.Vector4());
    this.opsA = []; this.opsB = [];
    for (let i = 0; i < MAX_OPS; i++) { this.opsA.push(new THREE.Vector4()); this.opsB.push(new THREE.Vector4()); }
    this.pending = [];
    const u = this.u = {
      wind: uniform(new THREE.Vector2(1, 0)), windSpd: uniform(0.3),
      dry: uniform(0.85), rate: uniform(0.24), spotP: uniform(0), evap: uniform(0.004), step: uniform(0),
      opCount: uniform(0, 'int'), houses: uniform(0, 'int'),
    };
    const WW = uniformArray(this.windWv);
    const OA = uniformArray(this.opsA), OB = uniformArray(this.opsB);
    const P = uniformArray(FUEL_PARAMS.map((p) => new THREE.Vector4(...p)));
    const ww = (k) => WW.element(int(k >> 2))[['x', 'y', 'z', 'w'][k & 3]];

    const at = (ix, iy, dx, dy) => clamp(ix.add(int(dx)), int(0), int(N - 1)).add(clamp(iy.add(int(dy)), int(0), int(N - 1)).mul(int(N)));
    const rnd = (k) => hash(instanceIndex.add(uint(u.step).mul(uint(7919))).add(uint(k * 104729)));

    // ---- one step of the fire
    const mkStep = (X, Y) => Fn(() => {
      const i = instanceIndex;
      const ix = int(i.mod(uint(N))).toVar(), iy = int(i.div(uint(N))).toVar();
      const s = X.element(i).toVar(), st = ST.element(i).toVar();
      const fuel = s.x.toVar(), fire = s.y.toVar(), z = s.z.toVar(), wet = s.w.toVar();
      const p = P.element(int(st.y)).toVar();
      const dry = clamp(u.dry.sub(st.z.mul(0.6)).sub(wet), 0, 1).toVar();
      If(fire.greaterThan(0), () => {
        const target = p.y.mul(clamp(fuel.mul(5), 0, 1)).mul(dry.mul(0.45).add(0.55));
        fire.addAssign(target.sub(fire).mul(0.1));
        fuel.assign(max(fuel.sub(p.z.mul(fire.add(0.35))), 0));
        fire.mulAssign(float(1).sub(clamp(wet, 0, 1).mul(0.1)));
        If(fuel.lessThanEqual(0.001), () => { fire.mulAssign(0.86); });
        If(fire.lessThan(0.012), () => {
          fire.assign(0);
          If(fuel.greaterThan(0.2), () => { z.assign(0.5); });        // put out, not burnt out: it can catch again
        });
      }).ElseIf(z.greaterThanEqual(0).and(z.lessThan(1)).and(fuel.greaterThan(0.02)), () => {
        const h0 = HB.element(i).toVar();
        const heat = float(0).toVar();
        OFFS.forEach(([dx, dy], k) => {
          const j = at(ix, iy, dx, dy);
          const nf = X.element(j).y;
          const d = Math.hypot(dx, dy);
          const up = clamp(h0.sub(HB.element(j)).div(d * CELL).mul(2.6), -0.75, 2.2).add(1);   // uphill from it: faster
          const ring2 = Math.max(Math.abs(dx), Math.abs(dy)) > 1;
          heat.addAssign(nf.mul(ww(k)).mul(up).mul(ring2 ? smoothstep(0.6, 0.92, nf) : 1));
        });
        const jit = rnd(3).mul(0.5).add(0.75).mul(hash(i.add(uint(55555))).mul(0.9).add(0.55));
        z.assign(max(z.sub(0.004), 0).add(heat.mul(p.x).mul(dry.mul(dry)).mul(u.rate).mul(jit)));
        // embers from a crown fire upwind
        If(rnd(5).lessThan(u.spotP.mul(p.x).mul(dry)), () => {
          const dist = rnd(7).mul(rnd(7)).mul(46).add(7);
          const perp = vec2(u.wind.y.negate(), u.wind.x);
          const src = vec2(float(ix), float(iy)).sub(u.wind.mul(dist)).add(perp.mul(rnd(9).sub(0.5).mul(dist).mul(0.55)));
          const sx = clamp(int(src.x), int(0), int(N - 1)), sy = clamp(int(src.y), int(0), int(N - 1));
          const sf = X.element(sx.add(sy.mul(int(N)))).y;
          If(sf.greaterThan(0.7), () => { z.assign(1); });
        });
        If(z.greaterThanEqual(1), () => { z.assign(1); fire.assign(0.06); });
      });
      wet.assign(max(wet.sub(u.evap.mul(dry.add(0.4))), 0));
      Y.element(i).assign(vec4(fuel, fire, z, wet));
    })().compute(NN);
    this.cStep = [mkStep(S[0], S[1]).setName('stepAB'), mkStep(S[1], S[0]).setName('stepBA')];

    // ---- orders: capsules of cut, light or water, applied to the current state in place
    const mkOps = (X) => Fn(() => {
      const i = instanceIndex;
      const pc = vec2(float(i.mod(uint(N))).add(0.5), float(i.div(uint(N))).add(0.5)).toVar();
      const s = X.element(i).toVar(), st = ST.element(i);
      const fuel = s.x.toVar(), fire = s.y.toVar(), z = s.z.toVar(), wet = s.w.toVar();
      Loop({ start: int(0), end: u.opCount, type: 'int' }, ({ i: k }) => {
        const a = OA.element(k), b = OB.element(k);
        const pa = pc.sub(a.xy), ba = a.zw.sub(a.xy);
        const h = clamp(dot(pa, ba).div(dot(ba, ba).add(1e-4)), 0, 1);
        const d = length(pa.sub(ba.mul(h))).toVar();
        const r = b.x, mode = b.y;
        If(d.lessThan(r), () => {
          If(mode.equal(1).and(fire.lessThan(0.03)).and(st.w.greaterThan(0)).and(st.y.notEqual(4)), () => { fuel.assign(0); z.assign(-1); });
          If(mode.equal(2).and(fuel.greaterThan(0.05)).and(z.greaterThanEqual(0)).and(z.lessThan(1)), () => { fire.assign(0.14); z.assign(1); });
          If(mode.equal(3), () => {
            const w = float(1).sub(smoothstep(r.mul(0.55), r, d));
            wet.assign(max(wet, b.z.mul(w)));
            fire.mulAssign(float(1).sub(w.mul(0.6)));
            If(z.greaterThanEqual(0).and(z.lessThan(1)), () => { z.assign(min(z, 0.2)); });
          });
        });
      });
      X.element(i).assign(vec4(fuel, fire, z, wet));
    })().compute(NN);
    this.cOps = [mkOps(S[0]).setName('opsA'), mkOps(S[1]).setName('opsB')];

    // ---- fresh state from the static data
    this.cInit = Fn(() => {
      const st = ST.element(instanceIndex);
      S[0].element(instanceIndex).assign(vec4(st.w, 0, 0, 0));
      S[1].element(instanceIndex).assign(vec4(st.w, 0, 0, 0));
      HB.element(instanceIndex).assign(st.x);
    })().compute(NN).setName('init');

    // ---- publish to a texture for drawing
    const mkPub = (X) => Fn(() => {
      const xy = ivec2(int(instanceIndex.mod(uint(N))), int(instanceIndex.div(uint(N))));
      textureStore(storageTexture(this.tex).setAccess(NodeAccess.WRITE_ONLY), xy, X.element(instanceIndex));
    })().compute(NN);
    this.cPub = [mkPub(S[0]).setName('pubA'), mkPub(S[1]).setName('pubB')];

    // ---- glow: fire intensity blurred over ~60 m, for lighting smoke and land from below
    const R = N / GN;
    const mkGlow = (X) => Fn(() => {
      const gx = int(instanceIndex.mod(uint(GN))), gy = int(instanceIndex.div(uint(GN)));
      const sum = float(0).toVar(), mx = float(0).toVar();
      for (let dy = -5; dy <= 5; dy++) for (let dx = -5; dx <= 5; dx++) {
        const w = Math.exp(-(dx * dx + dy * dy) / 12);
        const cx = clamp(gx.mul(R).add(R / 2).add(dx * 2), int(0), int(N - 1)), cy = clamp(gy.mul(R).add(R / 2).add(dy * 2), int(0), int(N - 1));
        const f = X.element(cx.add(cy.mul(int(N)))).y;
        sum.addAssign(f.mul(w)); mx.assign(max(mx, f));
      }
      textureStore(storageTexture(this.glow).setAccess(NodeAccess.WRITE_ONLY), ivec2(gx, gy), vec4(sum.mul(0.12), mx, 0, 1));
    })().compute(GN * GN);
    this.cGlow = [mkGlow(S[0]).setName('glowA'), mkGlow(S[1]).setName('glowB')];

    // ---- statistics: per 8x8 block (burning cells, intensity, burnt cells, untouched vegetation), and the houses
    const mkStats = (X) => Fn(() => {
      const k = instanceIndex;
      If(k.lessThan(uint(BN * BN)), () => {
        const bx = int(k.mod(uint(BN))).mul(BLK), by = int(k.div(uint(BN))).mul(BLK);
        const burning = float(0).toVar(), heat = float(0).toVar(), burnt = float(0).toVar(), green = float(0).toVar();
        Loop({ start: int(0), end: int(BLK * BLK), type: 'int' }, ({ i: q }) => {
          const j = bx.add(q.mod(BLK)).add(by.add(q.div(BLK)).mul(int(N)));
          const s = X.element(j), f0 = ST.element(j).w;
          burning.addAssign(select(s.y.greaterThan(0.02), float(1), float(0)));
          heat.addAssign(s.y);
          burnt.addAssign(select(s.z.greaterThanEqual(1).or(s.x.lessThan(0.6).and(s.z.greaterThanEqual(0))), f0, float(0)));
          green.addAssign(select(s.z.lessThan(1).and(s.x.greaterThan(0.6)), f0, float(0)));
        });
        OUT.element(k).assign(vec4(burning, heat, burnt, green));
      }).Else(() => {
        const h = k.sub(uint(BN * BN));
        If(int(h).lessThan(u.houses), () => {
          const c = int(HC.element(h));
          const s = X.element(c);
          OUT.element(k).assign(s);
        });
      });
    })().compute(BN * BN + MAX_HOUSES);
    this.cStats = [mkStats(S[0]).setName('statsA'), mkStats(S[1]).setName('statsB')];
    this.stats = new Float32Array((BN * BN + MAX_HOUSES) * 4);
    this.reading = false;
  }

  upload(node, data) {
    const attr = node.value, be = this.renderer.backend.get(attr);
    if (be && be.buffer) this.renderer.backend.device.queue.writeBuffer(be.buffer, 0, data.buffer, data.byteOffset, data.byteLength);
    else { attr.array.set(data); attr.needsUpdate = true; }
  }

  load(world) {
    this.upload(this.ST, world.stat);
    const hc = new Float32Array(MAX_HOUSES);
    world.houses.forEach((h, k) => { hc[k] = h.j * N + h.i; });
    this.upload(this.HC, hc);
    this.u.houses.value = world.houses.length;
    this.renderer.compute(this.cInit);
    this.cur = 0; this.steps = 0; this.pending.length = 0; this.gen = (this.gen || 0) + 1;
    this.publish();
  }

  // wind: unit vector the wind blows towards (cells), strength 0..1
  setWind(dx, dz, spd) {
    this.u.wind.value.set(dx, dz); this.u.windSpd.value = spd;
    const K = 0.4 + spd * 3.6;
    OFFS.forEach(([ox, oy], k) => {
      const d = Math.hypot(ox, oy), ring2 = Math.max(Math.abs(ox), Math.abs(oy)) > 1;
      const al = (-ox * dx - oy * dz) / d;                 // from that neighbour towards this cell, along the wind
      const base = ring2 ? 0.32 / d : 1 / d;
      this.windW[k] = base * Math.exp(al * K) * (ring2 ? Math.max(0, al) * (0.4 + spd) : 1);
    });
    for (let i = 0; i < 6; i++) this.windWv[i].set(this.windW[i * 4], this.windW[i * 4 + 1], this.windW[i * 4 + 2], this.windW[i * 4 + 3]);
  }

  // queue an order: mode 1 cut, 2 light, 3 water; positions in world metres
  op(mode, x1, z1, x2, z2, radiusM, amount = 1) {
    if (this.pending.length >= MAX_OPS) return;
    this.pending.push([x1 / CELL, z1 / CELL, x2 / CELL, z2 / CELL, radiusM / CELL, mode, amount]);
  }
  applyOps() {
    if (!this.pending.length) return;
    const n = Math.min(MAX_OPS, this.pending.length);
    for (let k = 0; k < n; k++) { const o = this.pending[k]; this.opsA[k].set(o[0], o[1], o[2], o[3]); this.opsB[k].set(o[4], o[5], o[6], 0); }
    this.u.opCount.value = n;
    this.renderer.compute(this.cOps[this.cur]);
    this.pending.splice(0, n);
  }

  step(n) {
    for (let i = 0; i < n; i++) {
      this.u.step.value = this.steps & 0xffffff;
      this.renderer.compute(this.cStep[this.cur]);
      this.cur ^= 1; this.steps++;
    }
  }

  publish() {
    this.renderer.compute(this.cPub[this.cur]);
    this.renderer.compute(this.cGlow[this.cur]);
  }

  // statistics, read back without stalling; resolves with the array
  readStats() {
    if (this.reading) return this.reading;
    this.renderer.compute(this.cStats[this.cur]);
    const gen = this.gen;
    this.reading = this.renderer.getArrayBufferAsync(this.OUT.value).then((buf) => {
      if (gen !== this.gen) { this.reading = false; return null; }
      this.stats.set(new Float32Array(buf, 0, this.stats.length));
      this.reading = false; this.statsStamp = (this.statsStamp || 0) + 1;
      return this.stats;
    }).catch((e) => { this.reading = false; console.warn(e); });
    return this.reading;
  }
}
