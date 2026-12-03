// Erosion: the simulation.
//
// Everything lives in storage buffers of N x N cells, and one step is two compute passes:
//   1. flux : virtual pipes. Each cell accelerates an outflow towards each of its four neighbours from the
//             difference in water surface height, with friction that bites hardest on thin films, and the
//             four outflows are scaled so a cell can never give away more water than it holds.
//   2. land : depths from the flux divergence; suspended sediment rides the same fluxes (upwind, so it is
//             conserved exactly). Stream power (discharge x water-surface slope) sets how much sediment the
//             water can carry: below capacity it picks up loose sediment first and then bedrock, at a rate
//             set by the rock's hardness; above capacity it drops its load as soft sediment (deltas, fans,
//             bars). In the same pass, talus slippage over 8 neighbours: loose sediment rests at a shallow
//             angle, bedrock at a steep one that depends on its hardness, and rock that slips becomes scree.
//             Then rain, evaporation and the sea at the rim. The pass reads one state buffer and writes the
//             other, so nothing is ever read while it is being written.
// Once per frame plants and soil moisture are moved on and the state is published to filterable textures
// (in world units), a half-resolution pass ray-marches the heightfield for soft sun shadows and horizon
// ambient occlusion, and a tiny probe pass finds where the pointer's ray meets the land and listens for
// running water near the camera.
import * as THREE from 'three/webgpu';
import {
  Fn, If, Loop, Break, float, int, uint, vec2, vec3, vec4, ivec2, instanceIndex, instancedArray, storageTexture,
  textureStore, texture, uniform, uniformArray, select, sin, cos, exp, sqrt, pow, max, min, mix, clamp, smoothstep,
  dot, normalize, length, abs, floor, fract, atan, mx_noise_float, NodeAccess,
} from 'three/tsl';

export const WORLD = 1024;            // the slab is always 1024 world units across, whatever the grid
export const BASE = -64;              // underside of the slab, world units
export const MAX_SPRINGS = 16;
export const PROBE_G = 8;             // flow is listened to on a PROBE_G x PROBE_G lattice
export const PRESETS = ['range', 'volcano', 'mesa', 'dunes', 'slab'];

// ---- rock strata: beds of differing hardness, gently folded and tilted. Shared by the sim and the shaders.
export const BAND = 8.5;
const TALUS = [1.25, 3.0];           // slope at which the softest and the hardest rock start to crumble
const h1 = (i) => fract(sin(i.mul(12.9898).add(4.1)).mul(43758.5453));
export const strataWarp = (x, z) => sin(x.mul(0.0113).add(z.mul(0.0041))).mul(9).add(sin(z.mul(0.0171).sub(x.mul(0.0063)).add(1.7)).mul(6)).add(x.mul(0.035));
export const strataBand = (y, warp) => { const t = y.add(warp).div(BAND); return t.add(sin(t.mul(1.7)).mul(0.35)); };
export const strataHard = (t) => { const i = floor(t), f = fract(t); return mix(h1(i), h1(i.add(1)), smoothstep(0.78, 1.0, f)); };
export const strataHue = (t) => { const i = floor(t), f = fract(t); return mix(h1(i.add(57.3)), h1(i.add(58.3)), smoothstep(0.78, 1.0, f)); };

export class Sim {
  constructor(renderer, N = 1024) {
    this.renderer = renderer;
    this.N = N;
    const NN = N * N, hs = N / WORLD, LN = Math.max(256, N / 2);
    this.hs = hs; this.LN = LN;
    this.steps = 0;

    // ---- state
    const A = instancedArray(NN, 'vec4').setName('stateA');     // bedrock, soft sediment, water, suspended sediment
    const B = instancedArray(NN, 'vec4').setName('stateB');
    const F = instancedArray(NN, 'vec4').setName('flux');       // outflow to -x, +x, -y, +y
    const Vel = instancedArray(NN, 'vec4').setName('vel');      // velocity xy, net deposition rate, moisture spreading in
    const Bio = instancedArray(NN, 'vec4').setName('bio');      // vegetation, moisture, surface wetness, mean discharge
    this.A = A; this.Bio = Bio;
    this.probeOut = instancedArray(1 + PROBE_G * PROBE_G, 'vec4').setName('probe');

    const mkTex = (n, half = true) => {
      const t = new THREE.StorageTexture(n, n);
      if (half) t.type = THREE.HalfFloatType;
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      t.magFilter = t.minFilter = THREE.LinearFilter;
      t.generateMipmaps = false;
      return t;
    };
    this.T0 = mkTex(N); this.T1 = mkTex(N); this.T2 = mkTex(N); this.TL = mkTex(LN, false);
    this.S0 = mkTex(N); this.S2 = mkTex(N); this.SL = mkTex(LN, false);     // the land as it was at the last preset
    const { T0, T1, T2, TL, S0, S2, SL } = this;

    // ---- uniforms (cell units unless noted)
    this.springs = [];
    for (let i = 0; i < MAX_SPRINGS; i++) this.springs.push(new THREE.Vector4(0, 0, 0, 1));
    const u = this.u = {
      dt: uniform(0.15), grav: uniform(10), fric: uniform(0.35), fricThin: uniform(0.012),
      rain: uniform(0), rainN: uniform(0.3), evap: uniform(0.0006), bioDt: uniform(0),
      kc: uniform(6), ks: uniform(0.014), kd: uniform(0.15), qexp: uniform(0.6), load: uniform(8), ero: uniform(1), thermal: uniform(1),
      sea: uniform(0), open: uniform(1),
      brush: uniform(new THREE.Vector4(0, 0, 40, 0)),      // x, y (cells), radius (cells), amount
      brushMode: uniform(0),
      seed: uniform(1), preset: uniform(0),
      sun: uniform(new THREE.Vector3(0.5, 0.6, 0.3).normalize()),
      rayO: uniform(new THREE.Vector3()), rayD: uniform(new THREE.Vector3(0, -1, 0)), rayT: uniform(new THREE.Vector2(0, 1)),
      listen: uniform(new THREE.Vector3(512, 512, 200)),   // world x, z and radius of the patch the ear is over
    };
    const springU = uniformArray(this.springs);

    const cellXY = () => {
      const ix = int(instanceIndex.mod(uint(N))).toVar(), iy = int(instanceIndex.div(uint(N))).toVar();
      return { ix, iy };
    };
    const at = (ix, iy, dx, dy) => clamp(ix.add(int(dx)), int(0), int(N - 1)).add(clamp(iy.add(int(dy)), int(0), int(N - 1)).mul(int(N)));
    const NB8 = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]];

    // ---- 1. outflow flux
    const mkFlux = (X) => Fn(() => {
      const { ix, iy } = cellXY();
      const a = X.element(instanceIndex).toVar();
      const H = a.x.add(a.y).add(a.z).toVar();
      const Hn = (dx, dy) => { const n = X.element(at(ix, iy, dx, dy)); return n.x.add(n.y).add(n.z); };
      const f = F.element(instanceIndex).toVar();
      const damp = float(1).div(u.dt.mul(u.fric.add(u.fricThin.div(a.z.add(0.004)))).add(1));
      const dH = vec4(H.sub(Hn(-1, 0)), H.sub(Hn(1, 0)), H.sub(Hn(0, -1)), H.sub(Hn(0, 1)));
      const nf = max(f.mul(damp).add(dH.mul(u.dt.mul(u.grav))), vec4(0)).toVar();
      const sum = nf.x.add(nf.y).add(nf.z).add(nf.w);
      const K = min(a.z.div(sum.mul(u.dt).add(1e-9)), 1);
      F.element(instanceIndex).assign(nf.mul(K));
    })().compute(NN);

    // ---- 2. water, sediment transport, erosion and deposition, talus, weather. Reads X, writes Y.
    const mkLand = (X, Y, withVel) => Fn(() => {
      const { ix, iy } = cellXY();
      const a = X.element(instanceIndex).toVar(), f = F.element(instanceIndex).toVar();
      const iL = at(ix, iy, -1, 0).toVar(), iR = at(ix, iy, 1, 0).toVar(), iD = at(ix, iy, 0, -1).toVar(), iU = at(ix, iy, 0, 1).toVar();
      const aL = X.element(iL).toVar(), aR = X.element(iR).toVar(), aD = X.element(iD).toVar(), aU = X.element(iU).toVar();
      const inL = select(ix.greaterThan(0), F.element(iL).y, 0).toVar();
      const inR = select(ix.lessThan(N - 1), F.element(iR).x, 0).toVar();
      const inD = select(iy.greaterThan(0), F.element(iD).w, 0).toVar();
      const inU = select(iy.lessThan(N - 1), F.element(iU).z, 0).toVar();
      const out = f.x.add(f.y).add(f.z).add(f.w).toVar();
      const dt = u.dt;
      const d = max(a.z.add(inL.add(inR).add(inD).add(inU).sub(out).mul(dt)), 0).toVar();

      // sediment leaves and arrives with the water that carries it
      const frac = (n, fl) => n.w.mul(clamp(fl.mul(dt).div(max(n.z, 1e-7)), 0, 1));
      const m = a.w.mul(float(1).sub(clamp(out.mul(dt).div(max(a.z, 1e-7)), 0, 1)))
        .add(frac(aL, inL)).add(frac(aR, inR)).add(frac(aD, inD)).add(frac(aU, inU)).toVar();

      // discharge through the cell and the velocity that goes with it
      const q = vec2(inL.sub(f.x).add(f.y).sub(inR), inD.sub(f.z).add(f.w).sub(inU)).mul(0.5).toVar();
      const qLen = length(q).toVar();

      // energy slope: of the water surface, so lakes and the sea carry nothing
      const Hs = (n) => n.x.add(n.y).add(n.z);
      const S = length(vec2(Hs(aR).sub(Hs(aL)), Hs(aU).sub(Hs(aD)))).mul(0.5).toVar();
      const cap = min(u.kc.mul(pow(qLen.add(1e-6), u.qexp)).mul(min(S, 1.2).add(0.004)), d.mul(u.load)).toVar();     // and never more than the water can hold

      const h = a.x.add(a.y).toVar();
      const hL = aL.x.add(aL.y).toVar(), hR = aR.x.add(aR.y).toVar(), hD = aD.x.add(aD.y).toVar(), hU = aU.x.add(aU.y).toVar();
      const hMin = min(min(hL, hR), min(hD, hU));
      const fx = float(ix).add(0.5).toVar(), fy = float(iy).add(0.5).toVar();
      const warp = strataWarp(fx.div(hs), fy.div(hs)).toVar();
      const hardOf = (b) => strataHard(strataBand(b.div(hs), warp));
      const hard = hardOf(a.x).toVar();
      const db = float(0).toVar(), ds = float(0).toVar(), churn = float(0).toVar();
      If(m.lessThan(cap), () => {
        // a river cannot dig a hole below every neighbour; loose cover goes first and shields the rock under it
        const want = min(cap.sub(m).mul(u.ks).mul(dt).mul(u.ero), max(h.sub(hMin), 0).mul(0.5).add(0.0004)).toVar();
        const soft = min(a.y.mul(0.5), want).toVar();
        const rock = want.sub(soft).mul(mix(0.7, 0.05, hard)).div(a.y.mul(24 / hs).add(1)).toVar();
        ds.subAssign(soft); db.subAssign(rock); m.addAssign(soft.add(rock)); churn.addAssign(soft.add(rock));
      }).Else(() => {
        const dep = min(m.sub(cap).mul(u.kd).mul(dt), m).toVar();
        ds.addAssign(dep); m.subAssign(dep); churn.addAssign(dep);
      });

      // talus: loose sediment rests at a shallow angle, bedrock at a steep one set by its hardness
      const talusSelf = mix(TALUS[0], TALUS[1], hard).toVar();
      const kS = u.thermal.mul(0.11).min(0.2), kB = u.thermal.mul(0.005).min(0.1);
      const softRest = float(0.65);
      const hn4 = [hL, hR, hD, hU], n4 = [aL, aR, aD, aU];
      NB8.forEach(([dx, dy], k) => {
        const L = dx && dy ? Math.SQRT2 : 1;
        const n = k < 4 ? n4[k] : X.element(at(ix, iy, dx, dy)).toVar();
        const hn = k < 4 ? hn4[k] : n.x.add(n.y).toVar();
        const diff = h.sub(hn).toVar();
        If(diff.greaterThan(0), () => {
          const qs = min(a.y.mul(0.0625), max(diff.sub(softRest.mul(L)), 0).mul(kS)).toVar();
          const qb = max(diff.sub(talusSelf.mul(L)), 0).mul(kB).toVar();
          ds.subAssign(qs); db.subAssign(qb); churn.addAssign(qs.add(qb));
        }).Else(() => {
          const qs = min(n.y.mul(0.0625), max(diff.negate().sub(softRest.mul(L)), 0).mul(kS));
          // the neighbour's own beds decide, exactly as it decides for itself, so what leaves there arrives here
          const hardN = strataHard(strataBand(n.x.div(hs), strataWarp(fx.add(dx).div(hs), fy.add(dy).div(hs))));
          const qb = max(diff.negate().sub(mix(TALUS[0], TALUS[1], hardN).mul(L)), 0).mul(kB);
          ds.addAssign(qs.add(qb));
        });
      });
      const b = a.x.add(db).toVar(), s = max(a.y.add(ds), 0).toVar();

      // rain and evaporation
      d.assign(max(d.add(u.rain.sub(u.evap).mul(dt)), 0));
      // the rim: open to the sea, or to the edge of the table
      const edge = ix.equal(0).or(ix.equal(N - 1)).or(iy.equal(0)).or(iy.equal(N - 1));
      If(edge.and(u.open.greaterThan(0.5)), () => { d.assign(max(u.sea.sub(b.add(s)), 0)); m.assign(0); });
      // water too thin to carry anything drops its load; a slurry cannot be more mud than water
      const drop = max(m.sub(d.mul(u.load).mul(1.25)), 0).toVar();
      s.addAssign(drop); m.subAssign(drop);
      b.assign(max(b, float(BASE + 6).mul(hs)));

      Y.element(instanceIndex).assign(vec4(b, s, d, m));
      if (withVel) {
        const v = q.div(max(a.z.add(d).mul(0.5), 0.03));
        Vel.element(instanceIndex).assign(vec4(v, churn.div(dt), qLen));
      }
    })().compute(NN);

    this.cFlux = [mkFlux(A).setName('fluxA'), mkFlux(B).setName('fluxB')];
    this.cLand = [mkLand(A, B, false).setName('landAB'), mkLand(B, A, false).setName('landBA')];
    this.cLandV = [mkLand(A, B, true).setName('landABv'), mkLand(B, A, true).setName('landBAv')];
    const bufs = [A, B];
    this.bufs = bufs; this.cur = 0;

    // ---- springs: a small patch of cells around each one
    const PATCH = 24;
    const mkSprings = (X) => Fn(() => {
      const k = instanceIndex.div(uint(PATCH * PATCH)), j = instanceIndex.mod(uint(PATCH * PATCH));
      const sp = springU.element(k).toVar();
      If(sp.z.greaterThan(0), () => {
        const cx = int(floor(sp.x)).add(int(j.mod(uint(PATCH)))).sub(PATCH / 2).toVar(), cy = int(floor(sp.y)).add(int(j.div(uint(PATCH)))).sub(PATCH / 2).toVar();
        If(cx.greaterThanEqual(0).and(cx.lessThan(N)).and(cy.greaterThanEqual(0)).and(cy.lessThan(N)), () => {
          const dd = vec2(float(cx).add(0.5), float(cy).add(0.5)).sub(sp.xy);
          const w = max(float(1).sub(dot(dd, dd).div(sp.w.mul(sp.w))), 0).toVar();
          const j = cx.add(cy.mul(int(N))).toVar();
          const cell = X.element(j).toVar();
          X.element(j).assign(vec4(cell.xy, cell.z.add(w.mul(w).mul(sp.z).mul(u.dt)), cell.w));
        });
      });
    })().compute(MAX_SPRINGS * PATCH * PATCH);
    this.cSprings = [mkSprings(A).setName('springsA'), mkSprings(B).setName('springsB')];
    this.springCount = 0;

    // ---- the brush works on the state directly, once per frame, so sculpting does not depend on sim speed
    const mkBrush = (X) => Fn(() => {
      const { ix, iy } = cellXY();
      const a = X.element(instanceIndex).toVar();
      const bd = vec2(float(ix).add(0.5), float(iy).add(0.5)).sub(u.brush.xy).toVar();
      const r2 = dot(bd, bd).div(u.brush.z.mul(u.brush.z)).toVar();
      If(r2.lessThan(1), () => {
        const w = float(1).sub(r2).toVar(); w.mulAssign(w);
        const amt = w.mul(u.brush.w).toVar();
        const b = a.x.toVar(), s = a.y.toVar(), d = a.z.toVar(), m = a.w.toVar();
        If(u.brushMode.equal(1), () => { b.addAssign(amt); });
        If(u.brushMode.equal(2), () => { const fs = min(s, amt).toVar(); s.subAssign(fs); b.subAssign(amt.sub(fs)); });
        If(u.brushMode.equal(3), () => {
          const hSum = float(0).toVar();
          for (const [dx, dy] of NB8) { const n = X.element(at(ix, iy, dx, dy)); hSum.addAssign(n.x.add(n.y)); }
          const delta = hSum.div(8).sub(b.add(s)).mul(min(amt, 0.7)).toVar();
          const fs = max(delta, s.negate()).toVar();             // loose material moves first
          s.addAssign(fs); b.addAssign(delta.sub(fs));
        });
        If(u.brushMode.equal(4), () => { d.addAssign(amt); });
        If(u.brushMode.equal(5), () => { const k = clamp(amt, 0, 1).toVar(); s.addAssign(m.mul(k)); m.mulAssign(k.oneMinus()); d.mulAssign(k.oneMinus()); });
        b.assign(clamp(b, float(BASE + 6).mul(hs), float(420).mul(hs)));
        X.element(instanceIndex).assign(vec4(b, s, d, m));
      });
    })().compute(NN);
    this.cBrush = [mkBrush(A).setName('brushA'), mkBrush(B).setName('brushB')];

    // ---- preset terrains
    const noise = (p, z) => mx_noise_float(vec3(p, z));
    const fbm = (p, z, oct, gain = 0.5) => {
      let s = float(0), a = 1, fq = 1, norm = 0;
      for (let o = 0; o < oct; o++) { s = s.add(noise(p.mul(fq), z.add(o * 7.31)).mul(a)); norm += a; a *= gain; fq *= 2.03; }
      return s.div(norm);
    };
    const ridged = (p, z, oct) => {
      let s = float(0), a = 1, fq = 1, norm = 0, prev = null;
      for (let o = 0; o < oct; o++) {
        let r = float(1).sub(abs(noise(p.mul(fq), z.add(o * 5.17)))); r = r.mul(r);
        const term = prev ? r.mul(a).mul(prev.mul(0.8).add(0.2)) : r.mul(a);
        s = s.add(term); prev = r; norm += a; a *= 0.5; fq *= 2.07;
      }
      return s.div(norm);
    };
    this.cInit = Fn(() => {
      const { ix, iy } = cellXY();
      const q = vec2(float(ix).add(0.5), float(iy).add(0.5)).div(N).toVar();
      const c = q.sub(0.5).toVar();
      const z = u.seed.mul(13.7).toVar();
      const warp = vec2(fbm(q.mul(2.3), z.add(40), 4), fbm(q.mul(2.3).add(7.7), z.add(80), 4)).toVar();
      const p = q.add(warp.mul(0.09)).toVar();
      const edge = min(min(q.x, q.x.oneMinus()), min(q.y, q.y.oneMinus())).toVar();
      const hgt = float(0).toVar(), soft = float(0.6).toVar();

      If(u.preset.equal(0), () => {                         // a mountain range between two seas
        const across = c.x.mul(0.42).add(c.y.mul(0.9)).add(warp.x.mul(0.06)).toVar();
        const mask = exp(across.mul(across).div(0.035).negate()).mul(smoothstep(0.0, 0.2, edge.add(warp.y.mul(0.05))));
        const rg = ridged(p.mul(3.4), z, 7).toVar();
        const hills = fbm(p.mul(5), z.add(11), 6).mul(0.5).add(0.5).toVar();
        const land = float(9).add(hills.mul(34)).add(mask.mul(pow(rg, 1.25).mul(215).add(22))).add(fbm(p.mul(1.3), z.add(3), 3).mul(18)).add(fbm(q.mul(90), z.add(61), 3).mul(mask.mul(2.2).add(0.5)));
        const coast = smoothstep(0.015, 0.13, edge.add(fbm(q.mul(4), z.add(21), 4).mul(0.06)));
        hgt.assign(mix(float(-22), land, coast));
        soft.assign(mix(float(2.4), float(0.0), smoothstep(0.02, 0.45, mask)));
      });
      If(u.preset.equal(1), () => {                         // a volcano island
        const r = length(c.add(warp.mul(0.035))).toVar();
        const ang = atan(c.y, c.x);
        const cone = pow(max(float(1).sub(r.div(0.36)), 0), 1.75).mul(255);
        const crater = exp(r.mul(r).div(0.0011).negate()).mul(95);
        const gull = ridged(vec2(ang.mul(2.2), r.mul(9)).add(warp.mul(1.5)), z, 5).sub(0.5).mul(smoothstep(0.03, 0.12, r)).mul(smoothstep(0.36, 0.1, r)).mul(34);
        const apron = smoothstep(0.47, 0.24, r.add(fbm(q.mul(5), z.add(9), 5).mul(0.05))).mul(24);
        hgt.assign(float(-24).add(apron).add(cone).sub(crater).add(gull).add(fbm(p.mul(9), z.add(5), 5).mul(7).mul(smoothstep(0.45, 0.3, r))));
        soft.assign(mix(float(0.4), float(3.0), smoothstep(0.05, 0.3, r)));    // ash on the lower slopes
      });
      If(u.preset.equal(2), () => {                         // tablelands
        const n = fbm(p.mul(2.1), z, 5).add(fbm(p.mul(7), z.add(17), 4).mul(0.14)).sub(length(c).mul(0.25)).add(0.06).toVar();
        const plain = float(30).sub(q.x.mul(18)).add(fbm(p.mul(4), z.add(31), 5).mul(7));
        const t1 = smoothstep(-0.06, -0.035, n), t2 = smoothstep(0.02, 0.04, n), t3 = smoothstep(0.13, 0.145, n);
        hgt.assign(plain.add(t1.mul(42)).add(t2.mul(58)).add(t3.mul(38)).add(fbm(p.mul(14), z.add(2), 4).mul(2.5)));
        soft.assign(float(0.9));
      });
      If(u.preset.equal(3), () => {                         // dunes falling to a river plain and the sea
        const down = q.x.toVar();
        const valley = exp(c.y.add(sin(q.x.mul(7)).mul(0.07)).pow(2).div(0.02).negate());
        const bed = float(66).sub(down.mul(84)).sub(valley.mul(9)).add(fbm(p.mul(3), z.add(4), 5).mul(9));
        const ph = q.x.mul(118).add(q.y.mul(31)).add(fbm(q.mul(3.5), z.add(13), 3).mul(9)).toVar();
        const saw = fract(ph.div(6.2832)).toVar();
        const dune = min(saw.div(0.72), saw.oneMinus().div(0.28)).mul(fbm(q.mul(5), z.add(50), 3).mul(0.6).add(0.75)).max(0);
        const field = smoothstep(0.82, 0.55, down).mul(smoothstep(0.02, 0.1, edge)).mul(float(1).sub(valley.mul(0.75)));
        hgt.assign(bed);
        soft.assign(float(1.6).add(dune.mul(field).mul(8.5)).add(fbm(q.mul(40), z.add(70), 3).mul(0.5).add(0.5).mul(field)));
      });
      If(u.preset.equal(4), () => {                         // a blank slab to sculpt
        hgt.assign(float(34).add(fbm(p.mul(6), z, 5).mul(0.7)));
        soft.assign(float(1.2));
      });

      const b = hgt.mul(hs).toVar(), s = soft.mul(hs).toVar();
      A.element(instanceIndex).assign(vec4(b, s, max(u.sea.sub(b.add(s)), 0), 0));
      F.element(instanceIndex).assign(vec4(0));
      Vel.element(instanceIndex).assign(vec4(0));
    })().compute(NN).setName('init');

    // first growth: plants wherever the fresh land is gentle and low
    this.cInitBio = Fn(() => {
      const { ix, iy } = cellXY();
      const a = A.element(instanceIndex).toVar();
      const h = a.x.add(a.y).toVar();
      const sl = float(0).toVar();
      for (const [dx, dy] of NB8.slice(0, 4)) { const n = A.element(at(ix, iy, dx, dy)); sl.assign(max(sl, abs(h.sub(n.x.add(n.y))))); }
      const q = vec2(float(ix), float(iy)).div(N);
      const patch = fbm(q.mul(9), u.seed.add(90), 4).mul(0.5).add(0.5);
      const dry = select(u.preset.equal(2), float(0.35), select(u.preset.equal(3), float(0.12), select(u.preset.equal(4), float(0.5), float(1))));
      const veg = smoothstep(0.9, 0.3, sl).mul(smoothstep(170, 90, h.div(hs))).mul(smoothstep(0.0, 0.5, h.sub(u.sea).div(hs))).mul(patch.mul(0.7).add(0.45)).mul(dry).clamp(0, 1);
      Bio.element(instanceIndex).assign(vec4(veg, 0.5, select(a.z.greaterThan(0), 1, 0), 0));
    })().compute(NN).setName('initBio');

    // ---- once per frame: plants and moisture move on, and the state is published to textures in world units
    const xyOf = () => ivec2(int(instanceIndex.mod(uint(N))), int(instanceIndex.div(uint(N))));
    const split = (h) => { const hi = floor(h.mul(4)).div(4); return vec2(hi, h.sub(hi)); };   // exact in half floats
    const mkPublish = (X, t0, t1, t2, live) => Fn(() => {
      const a = X.element(instanceIndex).toVar(), bio = Bio.element(instanceIndex).toVar();
      const xy = xyOf();
      const h = a.x.add(a.y).toVar();
      if (live) {
        const { ix, iy } = cellXY();
        const v = Vel.element(instanceIndex).toVar();
        const k = u.bioDt;                                    // sim steps since the last time
        // moisture creeps outward from wet ground and does not climb; rain wets everything
        const mo = (dx, dy) => { const j = at(ix, iy, dx, dy); const n = X.element(j); return Bio.element(j).y.sub(0.012).sub(max(h.sub(n.x.add(n.y)), 0).mul(0.02 / hs)); };
        const sl = (dx, dy) => { const n = X.element(at(ix, iy, dx, dy)); return abs(h.sub(n.x.add(n.y))); };
        const slope = max(max(sl(-1, 0), sl(1, 0)), max(sl(0, -1), sl(0, 1)));
        const wetNow = smoothstep(0.012, 0.04, a.z.div(hs)).toVar();
        const spread = max(max(mo(-1, 0), mo(1, 0)), max(mo(0, -1), mo(0, 1)));
        const moistT = max(max(spread, wetNow), select(u.rain.greaterThan(0), u.rainN.mul(1.5).add(0.12).min(0.85), float(0)));
        const moist = select(k.greaterThan(0), mix(bio.y, max(moistT, bio.y.sub(k.mul(0.0003))), 0.3), bio.y).toVar();
        // plants: grow on moist, stable, gentle ground; scoured, buried or drowned they die back
        const alt = h.div(hs), dw = a.z.div(hs);
        const fit = smoothstep(1.1, 0.45, slope).mul(smoothstep(200, 120, alt)).mul(smoothstep(0.35, 0.02, dw));
        const veg = bio.x.add(k.mul(moist.mul(moist).mul(fit).mul(bio.x.oneMinus()).mul(0.0009).sub(smoothstep(0.05, 0.6, dw).mul(0.01)).sub(fit.oneMinus().mul(0.001))))
          .sub(min(v.z.div(hs).mul(k).mul(0.35), 0.5)).clamp(0, 1);
        const wet = max(bio.z.mul(pow(float(0.994), k)), wetNow);
        const flow = mix(bio.w, v.w.div(hs * hs), min(k.mul(0.03), 1));
        bio.assign(vec4(veg, moist, wet, flow));
        Bio.element(instanceIndex).assign(bio);
        textureStore(storageTexture(t1).setAccess(NodeAccess.WRITE_ONLY), xy, vec4(v.xy.div(hs), a.w.div(hs), v.z.div(hs)));
      }
      textureStore(storageTexture(t0).setAccess(NodeAccess.WRITE_ONLY), xy, vec4(split(h.div(hs)), a.z.div(hs), a.y.div(hs)));
      textureStore(storageTexture(t2).setAccess(NodeAccess.WRITE_ONLY), xy, bio);
    })().compute(NN);
    this.cPublish = [mkPublish(A, T0, T1, T2, true).setName('publishA'), mkPublish(B, T0, T1, T2, true).setName('publishB')];
    this.cSnapshot = mkPublish(A, S0, null, S2, false).setName('snapshot');

    // ---- sun shadow and ambient occlusion from the heightfield
    const mkLight = (src, dst) => Fn(() => {
      const lx = instanceIndex.mod(uint(LN)), ly = instanceIndex.div(uint(LN));
      const uv = vec2(float(lx).add(0.5), float(ly).add(0.5)).div(LN).toVar();
      const H = (p) => { const t = texture(src, p).level(0); return t.x.add(t.y); };
      const t0 = texture(src, uv).level(0).toVar();
      const h0 = t0.x.add(t0.y).toVar();
      const p0 = vec3(uv.x.mul(WORLD), h0.add(t0.z).add(0.35), uv.y.mul(WORLD)).toVar();
      const L = u.sun;
      const res = float(1).toVar(), t = float(2.0).toVar();
      Loop(44, () => {
        const p = p0.add(L.mul(t)).toVar();
        const puv = p.xz.div(WORLD).toVar();
        If(puv.x.lessThan(0).or(puv.x.greaterThan(1)).or(puv.y.lessThan(0)).or(puv.y.greaterThan(1)).or(res.lessThan(0.0)), () => { Break(); });
        res.assign(min(res, p.y.sub(H(puv)).mul(11).div(t)));
        t.addAssign(max(float(1.6), t.mul(0.085)));
      });
      const shadow = smoothstep(0, 1, res.clamp(0, 1));
      const occ = float(0).toVar();
      for (let k = 0; k < 8; k++) {
        const a = k * Math.PI / 4 + 0.3, dx = Math.cos(a), dy = Math.sin(a);
        const hor = float(0).toVar();
        for (const r of [2.5, 6, 13, 28]) hor.assign(max(hor, H(uv.add(vec2(dx * r / WORLD, dy * r / WORLD))).sub(h0).div(r)));
        occ.addAssign(hor.div(sqrt(hor.mul(hor).add(1))));
      }
      const ao = pow(float(1).sub(occ.div(8)).clamp(0, 1), 1.6);
      textureStore(storageTexture(dst).setAccess(NodeAccess.WRITE_ONLY), ivec2(int(lx), int(ly)), vec4(shadow, ao, 0, 1));
    })().compute(LN * LN);
    this.cLight = mkLight(T0, TL).setName('light');
    this.cLightThen = mkLight(S0, SL).setName('lightThen');

    // ---- probes: where the pointer's ray lands, and how much water is running near the ear
    const probeOut = this.probeOut;
    this.cProbe = Fn(() => {
      const H = (x, z) => { const t = texture(T0, vec2(x, z).div(WORLD)).level(0); return t.x.add(t.y); };
      If(instanceIndex.equal(uint(0)), () => {
        const t = u.rayT.x.toVar(), tPrev = u.rayT.x.toVar(), hit = float(0).toVar();
        const dtm = u.rayT.y.sub(u.rayT.x).div(192);
        Loop(192, () => {
          const p = u.rayO.add(u.rayD.mul(t));
          If(p.y.lessThan(H(p.x, p.z)), () => { hit.assign(1); Break(); });
          tPrev.assign(t); t.addAssign(dtm);
        });
        Loop(7, () => {
          const tm = tPrev.add(t).mul(0.5).toVar();
          const p = u.rayO.add(u.rayD.mul(tm));
          If(p.y.lessThan(H(p.x, p.z)), () => { t.assign(tm); }).Else(() => { tPrev.assign(tm); });
        });
        const p = u.rayO.add(u.rayD.mul(t));
        probeOut.element(instanceIndex).assign(vec4(p.x, H(p.x, p.z), p.z, hit));
      }).Else(() => {
        const k = instanceIndex.sub(uint(1));
        const g = vec2(float(k.mod(uint(PROBE_G))), float(k.div(uint(PROBE_G)))).add(0.5).div(PROBE_G).sub(0.5);
        const uv = u.listen.xy.add(g.mul(u.listen.z).mul(2)).div(WORLD).clamp(0, 1);
        const a = texture(T0, uv).level(0), v = texture(T1, uv).level(0);
        probeOut.element(instanceIndex).assign(vec4(length(v.xy).mul(a.z), a.z, a.x.add(a.y), 0));
      });
    })().compute(1 + PROBE_G * PROBE_G).setName('probe');
    this.probes = new Float32Array((1 + PROBE_G * PROBE_G) * 4);
    this._reading = false;
  }

  // ---- driving it
  step(n = 1) {
    const r = this.renderer;
    for (let i = 0; i < n; i++) {
      const c = this.cur;
      if (this.springCount) r.compute(this.cSprings[c]);
      r.compute(this.cFlux[c]);
      r.compute((i === n - 1 ? this.cLandV : this.cLand)[c]);
      this.cur = 1 - c;
    }
    this.steps += n; this._since = (this._since || 0) + n;
  }

  // textures, light and probes for the frame about to be drawn
  publish(then = false) {
    const r = this.renderer;
    this.u.bioDt.value = this._since0 = this._since || 0; this._since = 0;
    r.compute(this.cPublish[this.cur]);
    this._frame = (this._frame || 0) + 1;
    if (this._frame % (this._since0 > 8 ? 4 : 2) === 0 || this.lightDirty) { r.compute(this.cLight); this.lightDirty = false; }     // shadows at half rate
    if (then) r.compute(this.cLightThen);
    r.compute(this.cProbe);
    if (!this._reading) {
      this._reading = true;
      const stamp = this.probeStampNext;
      r.getArrayBufferAsync(this.probeOut.value).then((buf) => {
        this.probes.set(new Float32Array(buf, 0, this.probes.length));
        this._reading = false; this.probesReady = true; this.probeStamp = stamp;
      }).catch(() => { this._reading = false; });
    }
  }

  preset(name, seed = 1) {
    const r = this.renderer, u = this.u;
    u.preset.value = Math.max(0, PRESETS.indexOf(name)); u.seed.value = seed;
    this.cur = 0;
    r.compute(this.cInit); r.compute(this.cInitBio);
    r.compute(this.cSnapshot);
    this.steps = 0; this._since = 0; this.lightDirty = true;
  }

  // one application of the brush. mode 1 raise, 2 lower, 3 smooth, 4 rain, 5 drain; x, z, radius and amount in world units
  // (amount is the change at the centre; for smooth and drain it is a 0..1 blend)
  brush(mode, x, z, radius, amount) {
    const u = this.u, hs = this.hs;
    u.brushMode.value = mode;
    u.brush.value.set(x * hs, z * hs, Math.max(1.5, radius * hs), mode === 3 || mode === 5 ? amount : amount * hs);
    this.renderer.compute(this.cBrush[this.cur]);
  }

  setSpring(i, x, z, rate, radius) {
    this.springs[i].set(x * this.hs, z * this.hs, rate * this.hs, Math.min(11.5, Math.max(1.5, radius * this.hs)));
    this.springCount = this.springs.reduce((n, s) => n + (s.z > 0 ? 1 : 0), 0);
  }

  // the whole state, for measuring and exporting. Heights come back in world units.
  async read() {
    const N = this.N, hs = this.hs;
    const a = new Float32Array(await this.renderer.getArrayBufferAsync(this.bufs[this.cur].value));
    let water = 0, susp = 0, soft = 0, rock = 0, lo = Infinity, hi = -Infinity, wet = 0, bad = 0;
    const height = new Float32Array(N * N);
    for (let i = 0, k = 0; i < N * N; i++, k += 4) {
      const h = (a[k] + a[k + 1]) / hs;
      if (!Number.isFinite(h) || !Number.isFinite(a[k + 2])) { bad++; continue; }
      height[i] = h; if (h < lo) lo = h; if (h > hi) hi = h;
      rock += a[k]; soft += a[k + 1]; water += a[k + 2]; susp += a[k + 3];
      if (a[k + 2] > 0.02 * hs) wet++;
    }
    const k3 = 1 / (hs * hs * hs);           // cell volumes to world volumes
    return { N, height, raw: a, min: lo, max: hi, water: water * k3, suspended: susp * k3, soft: soft * k3, rock: rock * k3, solid: (rock + soft + susp) * k3, wetCells: wet, bad };
  }
}
