// Floodgate: the river as an opponent.
//
// Adapted from Erosion's solver (erosion/sim.js): virtual-pipe shallow water on an N x N grid in storage
// buffers, two compute passes a step.
//   1. flux : each cell accelerates an outflow towards its four neighbours from the difference in water
//             surface height. The "ground" a cell offers the water is bedrock + loose earth + a wall: sandbags,
//             quay walls and closed sluice gates are walls that stand on the earth but are never scoured.
//   2. land : depths from the flux divergence; suspended sediment rides the same fluxes (upwind, conserved).
//             Stream power sets how much earth the water can carry. Fresh earth (anything the player heaped
//             above the natural topsoil) scours fast, grassed ground slowly, paving and walls not at all, so
//             water pouring over a levee digs into its back slope and the breach widens by itself. Loose earth
//             also slumps to its angle of repose, which helps a notch become a gap. Then rain, soak-away, the
//             upstream gauges (inflow cells held to a stage) and the outfall (cells held to the tide).
// Once a frame the state is published to filterable textures, debris is carried on the flow, pumps move
// water, and a census pass measures every house, field and the square plus a tile grid of scour so the game
// can tell when a levee lets go. Those results come back to the CPU asynchronously.
import * as THREE from 'three/webgpu';
import {
  Fn, If, Loop, float, int, uint, vec2, vec4, ivec2, instanceIndex, instancedArray, storageTexture,
  textureStore, texture, uniform, uniformArray, select, sin, pow, max, min, mix, clamp, smoothstep, length, abs, floor,
  fract, hash, NodeAccess,
} from 'three/tsl';

export const N = 384;                 // cells a side; one cell is one world unit
export const MAX_GATES = 12;          // gate ids 1..MAX_GATES
export const MAX_PUMPS = 8;
export const MAX_INFLOWS = 4;
export const MAX_ZONES = 192;
export const TILE = 16, TILES = N / TILE;
export const DEBRIS = 384;
export const FRIC = 0.15, GRAV = 10;
export const SP_OUTLET = -1, SP_INFLOW = 100;   // Str.y codes: 1..12 gate id, -1 outfall, 100+k inflow k

export class Sim {
  constructor(renderer) {
    this.renderer = renderer;
    const NN = N * N;
    this.steps = 0;

    // ---- state
    const A = instancedArray(NN, 'vec4').setName('stateA');     // bedrock, loose earth, water, suspended sediment
    const B = instancedArray(NN, 'vec4').setName('stateB');
    const F = instancedArray(NN, 'vec4').setName('flux');       // outflow to -x, +x, -z, +z
    const Vel = instancedArray(NN, 'vec4').setName('vel');      // velocity xz, churn, discharge
    const Str = instancedArray(NN, 'vec4').setName('str');      // wall height, special code, armour, natural topsoil
    const Wf = instancedArray(NN, 'float').setName('wallEff');  // the wall the water sees this frame
    const Aux = instancedArray(NN, 'vec4').setName('aux');      // wetness, max depth this storm, earth at storm start, -
    const Up = instancedArray(NN, 'vec4').setName('upload');    // CPU -> GPU: bedrock, earth, water, -
    const Zones = instancedArray(MAX_ZONES, 'vec4').setName('zones');   // rects x0, z0, x1, z1 (cells)
    const Out = instancedArray(MAX_ZONES + TILES * TILES, 'vec4').setName('census');
    const DP = instancedArray(DEBRIS, 'vec4').setName('debrisP');       // x, z, y, alive
    const DV = instancedArray(DEBRIS, 'vec4').setName('debrisV');       // heading, spin, kind, wobble phase
    Object.assign(this, { A, B, F, Vel, Str, Wf, Aux, Up, Zones, Out, DP, DV });
    this.bufs = [A, B]; this.cur = 0;

    const mkTex = () => {
      const t = new THREE.StorageTexture(N, N);
      t.type = THREE.HalfFloatType;
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      t.magFilter = t.minFilter = THREE.LinearFilter;
      t.generateMipmaps = false;
      return t;
    };
    this.T0 = mkTex(); this.T1 = mkTex(); this.T2 = mkTex();
    const { T0, T1, T2 } = this;

    // ---- uniforms
    this.gates = []; for (let i = 0; i <= MAX_GATES; i++) this.gates.push(new THREE.Vector4(1, 0, 0, 0));      // x: how shut
    this.stages = []; for (let i = 0; i < MAX_INFLOWS; i++) this.stages.push(new THREE.Vector4(0, 0, 0, 0));    // x: inflow per inflow cell (depth / time)
    this.pumpA = []; this.pumpB = [];
    for (let i = 0; i < MAX_PUMPS; i++) { this.pumpA.push(new THREE.Vector4(0, 0, 0, 0)); this.pumpB.push(new THREE.Vector4(0, 0, 0, 0)); }
    const u = this.u = {
      dt: uniform(0.15), grav: uniform(10), fric: uniform(FRIC), fricThin: uniform(0.02),
      rain: uniform(0), evap: uniform(0.0004), ero: uniform(0), ks: uniform(0.05), kc: uniform(5), kd: uniform(0.25),
      thermal: uniform(0), tide: uniform(-50), applyMode: uniform(0),
      frameT: uniform(0), time: uniform(0), wetDecay: uniform(0.995),
      spawn: uniform(new THREE.Vector4(0, 0, 0, 0)), spawnFrom: uniform(0), spawnKind: uniform(0), spawnR: uniform(4),
    };
    const gateU = uniformArray(this.gates), stageU = uniformArray(this.stages);
    const pumpAU = uniformArray(this.pumpA), pumpBU = uniformArray(this.pumpB);

    const cellXY = () => ({ ix: int(instanceIndex.mod(uint(N))).toVar(), iy: int(instanceIndex.div(uint(N))).toVar() });
    const at = (ix, iy, dx, dy) => clamp(ix.add(int(dx)), int(0), int(N - 1)).add(clamp(iy.add(int(dy)), int(0), int(N - 1)).mul(int(N)));
    const N4 = [[-1, 0], [1, 0], [0, -1], [0, 1]];

    // ---- 0. the wall each cell presents this frame: sandbags always, gates as far as they are shut
    this.cWall = Fn(() => {
      const st = Str.element(instanceIndex).toVar();
      const g = int(st.y).toVar();
      const isGate = g.greaterThanEqual(1).and(g.lessThanEqual(MAX_GATES));
      const shut = select(isGate, gateU.element(clamp(g, int(0), int(MAX_GATES))).x, float(1));
      Wf.element(instanceIndex).assign(st.x.mul(shut));
    })().compute(NN).setName('wall');

    // ---- 1. outflow flux
    const mkFlux = (X) => Fn(() => {
      const { ix, iy } = cellXY();
      const a = X.element(instanceIndex).toVar();
      const H = a.x.add(a.y).add(a.z).add(Wf.element(instanceIndex)).toVar();
      const Hn = (dx, dy) => { const j = at(ix, iy, dx, dy); const n = X.element(j); return n.x.add(n.y).add(n.z).add(Wf.element(j)); };
      const f = F.element(instanceIndex).toVar();
      const damp = float(1).div(u.dt.mul(u.fric.add(u.fricThin.div(a.z.add(0.004)))).add(1));
      const dH = vec4(H.sub(Hn(-1, 0)), H.sub(Hn(1, 0)), H.sub(Hn(0, -1)), H.sub(Hn(0, 1)));
      const nf = max(f.mul(damp).add(dH.mul(u.dt.mul(u.grav))), vec4(0)).toVar();
      const sum = nf.x.add(nf.y).add(nf.z).add(nf.w);
      const K = min(a.z.div(sum.mul(u.dt).add(1e-9)), 1);
      F.element(instanceIndex).assign(nf.mul(K));
    })().compute(NN);

    // ---- 2. water, sediment, scour and slump, weather and the boundaries. Reads X, writes Y.
    const mkLand = (X, Y, withVel) => Fn(() => {
      const { ix, iy } = cellXY();
      const a = X.element(instanceIndex).toVar(), f = F.element(instanceIndex).toVar();
      const st = Str.element(instanceIndex).toVar();
      const iL = at(ix, iy, -1, 0).toVar(), iR = at(ix, iy, 1, 0).toVar(), iD = at(ix, iy, 0, -1).toVar(), iU = at(ix, iy, 0, 1).toVar();
      const aL = X.element(iL).toVar(), aR = X.element(iR).toVar(), aD = X.element(iD).toVar(), aU = X.element(iU).toVar();
      const inL = select(ix.greaterThan(0), F.element(iL).y, 0).toVar();
      const inR = select(ix.lessThan(N - 1), F.element(iR).x, 0).toVar();
      const inD = select(iy.greaterThan(0), F.element(iD).w, 0).toVar();
      const inU = select(iy.lessThan(N - 1), F.element(iU).z, 0).toVar();
      const out = f.x.add(f.y).add(f.z).add(f.w).toVar();
      const dt = u.dt;
      const d = max(a.z.add(inL.add(inR).add(inD).add(inU).sub(out).mul(dt)), 0).toVar();

      const frac = (n, fl) => n.w.mul(clamp(fl.mul(dt).div(max(n.z, 1e-7)), 0, 1));
      const m = a.w.mul(float(1).sub(clamp(out.mul(dt).div(max(a.z, 1e-7)), 0, 1)))
        .add(frac(aL, inL)).add(frac(aR, inR)).add(frac(aD, inD)).add(frac(aU, inU)).toVar();

      const q = vec2(inL.sub(f.x).add(f.y).sub(inR), inD.sub(f.z).add(f.w).sub(inU)).mul(0.5).toVar();
      const qLen = length(q).toVar();
      const wl = Wf.element(instanceIndex).toVar();
      const Hs = (n, j) => n.x.add(n.y).add(n.z).add(Wf.element(j));
      const S = length(vec2(Hs(aR, iR).sub(Hs(aL, iL)), Hs(aU, iU).sub(Hs(aD, iD)))).mul(0.5).toVar();
      const cap = min(u.kc.mul(pow(qLen.add(1e-6), 0.6)).mul(min(S, 1.0).add(0.002)), d.mul(3)).toVar();

      const h = a.x.add(a.y).toVar();
      const hL = aL.x.add(aL.y), hR = aR.x.add(aR.y), hD = aD.x.add(aD.y), hU = aU.x.add(aU.y);
      const hMin = min(min(hL, hR), min(hD, hU));
      // what can be scoured here: nothing under a wall or paving; fresh earth readily, grassed ground grudgingly
      const open = select(wl.greaterThan(0.01), float(0), st.z.oneMinus()).toVar();
      const fresh = max(a.y.sub(st.w), 0).toVar();
      const ds = float(0).toVar(), churn = float(0).toVar();
      If(m.lessThan(cap), () => {
        const want = min(cap.sub(m).mul(u.ks).mul(dt).mul(u.ero).mul(open), max(h.sub(hMin), 0).mul(0.5).add(0.0003)).toVar();
        const fe = min(fresh.mul(0.5), want.mul(0.45)).toVar();     // compacted fresh earth: quick to go, but not instant
        const nat = min(max(a.y.sub(fresh), 0).mul(0.25), want.sub(fe).mul(0.1)).toVar();
        ds.subAssign(fe.add(nat)); m.addAssign(fe.add(nat)); churn.addAssign(fe.add(nat));
      }).Else(() => {
        const dep = min(m.sub(cap).mul(u.kd).mul(dt), m).toVar();
        ds.addAssign(dep); m.subAssign(dep); churn.addAssign(dep);
      });

      // slump: loose earth above its angle of repose slides to the lower neighbour (wet earth slides sooner)
      const rest = select(d.greaterThan(0.05), float(0.55), float(0.85));
      const kS = u.thermal.mul(0.12);
      const n4 = [aL, aR, aD, aU], h4 = [hL, hR, hD, hU], j4 = [iL, iR, iD, iU];
      N4.forEach((_, k) => {
        const n = n4[k], hn = h4[k];
        const sn = Str.element(j4[k]);
        const openN = select(Wf.element(j4[k]).greaterThan(0.01), float(0), sn.z.oneMinus());
        const diff = h.sub(hn).toVar();
        If(diff.greaterThan(0), () => {
          const qs = min(max(a.y.sub(st.w.mul(0.6)), 0).mul(0.1), max(diff.sub(rest), 0).mul(kS)).mul(open).mul(openN);
          ds.subAssign(qs); churn.addAssign(qs);
        }).Else(() => {
          const restN = select(n.z.greaterThan(0.05), float(0.55), float(0.85));
          const qs = min(max(n.y.sub(sn.w.mul(0.6)), 0).mul(0.1), max(diff.negate().sub(restN), 0).mul(kS)).mul(open).mul(openN);
          ds.addAssign(qs);
        });
      });
      const s = max(a.y.add(ds), 0).toVar();
      const b = a.x.toVar();

      // rain, and the ground drinking what lies thin on it
      d.assign(max(d.add(u.rain.mul(dt)).sub(u.evap.mul(dt).mul(smoothstep(0.0, 0.6, d).oneMinus().mul(0.8).add(0.2))), 0));
      // boundaries: the upstream gauges and the outfall hold their water level
      const sp = st.y;
      If(sp.greaterThanEqual(SP_INFLOW - 0.5), () => {
        const rate = stageU.element(clamp(int(sp).sub(SP_INFLOW), int(0), int(MAX_INFLOWS - 1))).x;
        d.addAssign(rate.mul(dt)); m.assign(0);
      });
      If(sp.lessThan(-0.5), () => { d.assign(max(u.tide.sub(b.add(s)), 0)); m.assign(0); });
      const drop = max(m.sub(d.mul(3).mul(1.25)), 0).toVar();
      s.addAssign(drop); m.subAssign(drop);

      Y.element(instanceIndex).assign(vec4(b, s, d, m));
      if (withVel) {
        const v = q.div(max(a.z.add(d).mul(0.5), 0.05));
        Vel.element(instanceIndex).assign(vec4(v, churn.div(dt), qLen));
        const ax = Aux.element(instanceIndex).toVar();
        const wetNow = smoothstep(0.02, 0.12, d);
        Aux.element(instanceIndex).assign(vec4(max(ax.x.mul(u.wetDecay), wetNow), max(ax.y, select(sp.equal(0), d, float(0))), ax.z, ax.w));
      }
    })().compute(NN);

    this.cFlux = [mkFlux(A).setName('fluxA'), mkFlux(B).setName('fluxB')];
    this.cLand = [mkLand(A, B, false).setName('landAB'), mkLand(B, A, false).setName('landBA')];
    this.cLandV = [mkLand(A, B, true).setName('landABv'), mkLand(B, A, true).setName('landBAv')];

    // ---- the CPU's terrain arrives: 0 keeps the water, 1 replaces everything, 2 drops the silt where it is
    const mkApply = (X) => Fn(() => {
      const a = X.element(instanceIndex).toVar(), up = Up.element(instanceIndex).toVar();
      If(u.applyMode.equal(0), () => { X.element(instanceIndex).assign(vec4(up.x, up.y, a.z, a.w)); });
      If(u.applyMode.equal(1), () => {
        X.element(instanceIndex).assign(vec4(up.x, up.y, up.z, 0));
        F.element(instanceIndex).assign(vec4(0)); Vel.element(instanceIndex).assign(vec4(0));
        Aux.element(instanceIndex).assign(vec4(select(up.z.greaterThan(0.05), float(1), float(0)), 0, up.y, up.w));
      });
      If(u.applyMode.equal(2), () => { X.element(instanceIndex).assign(vec4(a.x, a.y.add(a.w), a.z, 0)); });
      If(u.applyMode.equal(3), () => {      // a storm begins: remember the earth, forget the old high-water marks
        const ax = Aux.element(instanceIndex);
        Aux.element(instanceIndex).assign(vec4(ax.x, 0, a.y, ax.w));
      });
    })().compute(NN);
    this.cApply = [mkApply(A).setName('applyA'), mkApply(B).setName('applyB')];

    // ---- pumps: one thread each lifts water from a 7x7 sump and drops it at a 5x5 outfall
    const mkPumps = (X) => Fn(() => {
      const pa = pumpAU.element(instanceIndex).toVar(), pb = pumpBU.element(instanceIndex).toVar();
      If(pa.z.greaterThan(0), () => {
        const want = pa.z.mul(u.frameT).div(49).toVar();
        const got = float(0).toVar();
        Loop(7, 7, ({ i, j }) => {
          const cx = clamp(int(floor(pa.x)).add(i).sub(3), int(0), int(N - 1)), cy = clamp(int(floor(pa.y)).add(j).sub(3), int(0), int(N - 1));
          const k = cx.add(cy.mul(int(N))).toVar();
          const c = X.element(k).toVar();
          const take = min(max(c.z.sub(0.02), 0), want).toVar();
          X.element(k).assign(vec4(c.x, c.y, c.z.sub(take), c.w));
          got.addAssign(take);
        });
        Loop(5, 5, ({ i, j }) => {
          const cx = clamp(int(floor(pb.x)).add(i).sub(2), int(0), int(N - 1)), cy = clamp(int(floor(pb.y)).add(j).sub(2), int(0), int(N - 1));
          const k = cx.add(cy.mul(int(N))).toVar();
          const c = X.element(k).toVar();
          X.element(k).assign(vec4(c.x, c.y, c.z.add(got.div(25)), c.w));
        });
      });
    })().compute(MAX_PUMPS);
    this.cPumps = [mkPumps(A).setName('pumpsA'), mkPumps(B).setName('pumpsB')];

    // ---- publish to textures, in the shapes the materials want
    const xyOf = () => ivec2(int(instanceIndex.mod(uint(N))), int(instanceIndex.div(uint(N))));
    const split = (h) => { const hi = floor(h.mul(4)).div(4); return vec2(hi, h.sub(hi)); };
    const mkPublish = (X) => Fn(() => {
      const a = X.element(instanceIndex).toVar(), st = Str.element(instanceIndex).toVar(), ax = Aux.element(instanceIndex).toVar();
      const v = Vel.element(instanceIndex).toVar();
      const bag = select(st.y.equal(0), st.x, float(0)).toVar();         // sandbags and quay walls are drawn by the land
      const h = a.x.add(a.y).add(bag);
      const xy = xyOf();
      textureStore(storageTexture(T0).setAccess(NodeAccess.WRITE_ONLY), xy, vec4(split(h), a.z, a.y.sub(st.w)));
      textureStore(storageTexture(T1).setAccess(NodeAccess.WRITE_ONLY), xy, vec4(v.xy, a.w, v.z));
      textureStore(storageTexture(T2).setAccess(NodeAccess.WRITE_ONLY), xy, vec4(ax.x, ax.y, bag, ax.w));
    })().compute(NN);
    this.cPublish = [mkPublish(A).setName('publishA'), mkPublish(B).setName('publishB')];

    // ---- census: every zone (house, field, the square) and a tile grid of levee scour
    const mkCensus = (X) => Fn(() => {
      const z = Zones.element(instanceIndex).toVar();
      const sum = float(0).toVar(), mx = float(0).toVar(), wetN = float(0).toVar(), surf = float(0).toVar();
      If(z.z.greaterThan(z.x), () => {
        Loop(12, 12, ({ i, j }) => {
          const fx = mix(z.x, z.z, float(i).add(0.5).div(12)), fz = mix(z.y, z.w, float(j).add(0.5).div(12));
          const k = clamp(int(fx), int(0), int(N - 1)).add(clamp(int(fz), int(0), int(N - 1)).mul(int(N)));
          const cc = X.element(k); const dd = cc.z;
          surf.addAssign(cc.x.add(cc.y).add(cc.z));
          sum.addAssign(dd); mx.assign(max(mx, dd)); wetN.addAssign(select(dd.greaterThan(0.12), float(1), float(0)));
        });
      });
      Out.element(instanceIndex).assign(vec4(sum.div(144), mx, wetN.div(144), surf.div(144)));
    })().compute(MAX_ZONES);
    this.cCensus = [mkCensus(A).setName('censusA'), mkCensus(B).setName('censusB')];
    const mkTiles = (X) => Fn(() => {
      const tx = int(instanceIndex.mod(uint(TILES))), ty = int(instanceIndex.div(uint(TILES)));
      const lost = float(0).toVar(), cx = float(0).toVar(), cz = float(0).toVar(), over = float(0).toVar();
      Loop(TILE, TILE, ({ i, j }) => {
        const x = tx.mul(TILE).add(i), y = ty.mul(TILE).add(j);
        const k = x.add(y.mul(int(N))).toVar();
        const c = X.element(k), s0 = Aux.element(k).z, snat = Str.element(k).w;
        const sn = select(snat.greaterThan(2.2), float(1.0), snat);      // grassed embankments count as earthworks
        const levee = smoothstep(0.6, 1.0, s0.sub(sn));          // earthworks (fresh or grassed above natural)
        const e = max(s0.sub(c.y), 0).mul(select(s0.greaterThan(sn.add(0.8)), float(1), float(0))).toVar();
        lost.addAssign(e); cx.addAssign(e.mul(float(x))); cz.addAssign(e.mul(float(y)));
        over.addAssign(levee.mul(smoothstep(0.03, 0.2, c.z)));
      });
      Out.element(uint(MAX_ZONES).add(instanceIndex)).assign(vec4(lost, cx.div(max(lost, 1e-6)), cz.div(max(lost, 1e-6)), over));
    })().compute(TILES * TILES);
    this.cTiles = [mkTiles(A).setName('tilesA'), mkTiles(B).setName('tilesB')];
    this.census = new Float32Array((MAX_ZONES + TILES * TILES) * 4);
    this.censusReady = false; this._reading = false; this.censusFrame = 0;

    // ---- debris: planks, crates and barrels on the current; stranded when the water leaves them
    this.cDebris = Fn(() => {
      const p = DP.element(instanceIndex).toVar(), v = DV.element(instanceIndex).toVar();
      const fi = float(instanceIndex);
      // spawn: a run of indices starting at spawnFrom, count spawn.z, around spawn.xy
      const rel = fi.sub(u.spawnFrom).add(DEBRIS).mod(DEBRIS);
      If(rel.lessThan(u.spawn.z), () => {
        const r1 = hash(instanceIndex.add(uint(u.time.mul(977)))), r2 = hash(instanceIndex.add(uint(u.time.mul(613)).add(uint(7919))));
        const ang = r1.mul(6.2832), rad = r2.sqrt().mul(u.spawnR);
        p.assign(vec4(u.spawn.x.add(ang.cos().mul(rad)), u.spawn.y.add(ang.sin().mul(rad)), 0, 1));
        v.assign(vec4(r1.mul(6.28), r2.sub(0.5).mul(2), select(u.spawnKind.lessThan(0), floor(r2.mul(2.999)), u.spawnKind), r1.mul(10)));
      });
      If(p.w.greaterThan(0.5), () => {
        const uv = p.xy.div(N).toVar();
        const t0 = texture(T0, uv).level(0), t1 = texture(T1, uv).level(0);
        const dep = t0.z.toVar();
        const vel = t1.xy.toVar();
        const afloat = smoothstep(0.08, 0.25, dep);
        const step = vel.mul(u.frameT).mul(afloat).toVar();
        const sl = length(step);
        step.assign(step.mul(min(sl, 2.5).div(max(sl, 1e-5))));
        const np = p.xy.add(step).clamp(1, N - 2);
        const spin = v.y.mul(afloat).mul(length(vel)).mul(0.04);
        // leaves the board at the outfall edge
        const gone = select(p.x.lessThan(2).or(p.x.greaterThan(N - 3)).or(p.y.lessThan(2)).or(p.y.greaterThan(N - 3)), float(0), float(1));
        p.assign(vec4(np, t0.x.add(t0.y).add(dep), gone));
        v.assign(vec4(v.x.add(spin), v.y, v.z, v.w.add(u.frameT.mul(0.4))));
      });
      DP.element(instanceIndex).assign(p);
      DV.element(instanceIndex).assign(v);
    })().compute(DEBRIS).setName('debris');
    this.debrisNext = 0;
  }

  // ---- driving it
  step(n = 1) {
    const r = this.renderer;
    r.compute(this.cWall);
    for (let i = 0; i < n; i++) {
      const c = this.cur;
      r.compute(this.cFlux[c]);
      r.compute((i === n - 1 ? this.cLandV : this.cLand)[c]);
      this.cur = 1 - c;
    }
    this.steps += n;
  }

  // once per drawn frame: pumps, debris, textures, census and its readback
  frame(simTime, time) {
    const r = this.renderer, u = this.u;
    u.frameT.value = simTime; u.time.value = time;
    if (this.pumpCount) r.compute(this.cPumps[this.cur]);
    r.compute(this.cDebris);
    u.spawn.value.z = 0;
    r.compute(this.cPublish[this.cur]);
    r.compute(this.cCensus[this.cur]);
    r.compute(this.cTiles[this.cur]);
    this.censusFrame++;
    if (!this._reading) {
      this._reading = true;
      const stamp = this.censusFrame, epoch = this.epoch | 0;
      r.getArrayBufferAsync(this.Out.value).then((buf) => {
        // a reading taken before the board changed (new level, a storm starting) describes another world: drop it
        if (epoch !== (this.epoch | 0)) { this._reading = false; return; }
        this.census.set(new Float32Array(buf, 0, this.census.length));
        this._reading = false; this.censusReady = true; this.censusStamp = stamp;
      }).catch(() => { this._reading = false; });
    }
  }

  spawnDebris(x, z, count, kind = -1, radius = 4) {
    const u = this.u;
    u.spawn.value.set(x, z, Math.min(count, 48), 0); u.spawnKind.value = kind; u.spawnR.value = radius;
    u.spawnFrom.value = this.debrisNext;
    this.debrisNext = (this.debrisNext + Math.min(count, 48)) % DEBRIS;
    this.renderer.compute(this.cDebris);
    u.spawn.value.z = 0;
  }
  clearDebris() {
    this.DP.value.array.fill(0); this.DP.value.needsUpdate = true;
  }

  // the CPU's world: b, s, w(ater) arrays and the structure array (wall, code, armour, natural topsoil)
  upload(b, s, water, mode) {
    if (mode === 1) { this.epoch = (this.epoch | 0) + 1; this.censusReady = false; }
    const up = this.Up.value.array;
    for (let i = 0, k = 0; i < b.length; i++, k += 4) { up[k] = b[i]; up[k + 1] = s[i]; up[k + 2] = water ? water[i] : 0; up[k + 3] = water && water[i] > 0.05 ? 1 : 0; }
    this.Up.value.needsUpdate = true;
    this.u.applyMode.value = mode;
    this.renderer.compute(this.cApply[this.cur]);
  }
  uploadStr(str) {
    this.Str.value.array.set(str); this.Str.value.needsUpdate = true;
  }
  uploadZones(zones) {
    const a = this.Zones.value.array; a.fill(0);
    zones.forEach((z, i) => { if (i < MAX_ZONES) a.set([z.x0, z.z0, z.x1, z.z1], i * 4); });
    this.Zones.value.needsUpdate = true;
  }
  settle() { this.u.applyMode.value = 2; this.renderer.compute(this.cApply[this.cur]); }
  markStormStart() { this.epoch = (this.epoch | 0) + 1; this.censusReady = false; this.u.applyMode.value = 3; this.renderer.compute(this.cApply[this.cur]); }
  setPumps(list) {
    for (let i = 0; i < MAX_PUMPS; i++) {
      const p = list[i];
      if (p && p.on) { this.pumpA[i].set(p.ax, p.az, p.rate, 0); this.pumpB[i].set(p.bx, p.bz, 0, 0); }
      else { this.pumpA[i].set(0, 0, 0, 0); this.pumpB[i].set(0, 0, 0, 0); }
    }
    this.pumpCount = list.filter((p) => p && p.on).length;
  }

  async read() {
    const a = new Float32Array(await this.renderer.getArrayBufferAsync(this.bufs[this.cur].value));
    return a;
  }
}
