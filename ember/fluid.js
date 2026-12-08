// Ember: the air above the fire.
//
// An Eulerian fluid on a staggered (MAC) grid, all of it in WebGPU compute. One step is:
//   curl      : vorticity at cell centres (for confinement)
//   advect    : MacCormack advection of each face velocity, then buoyancy from temperature, steam and soot,
//               vorticity confinement, wind (a relaxation that is stiff at the open walls), the breath jet
//   divergence: face differences minus the expansion of burning gas
//   pressure  : red-black Gauss-Seidel with over-relaxation, in place, warm-started from the last frame;
//               solid faces are Neumann, the side walls and the roof are open (p = 0)
//   project   : subtract the pressure gradient; faces that touch a solid are held at zero
//   scalars   : MacCormack advection (a semi-Lagrangian predictor, then a corrector clamped to the cells the
//               predictor read) of temperature, fuel gas, soot and steam, and the chemistry: wood surfaces
//               give off gas, gas burns where it is hot enough, burning releases heat and soot, heat is lost
//               by radiation (T^4) and mixing
// Solids (logs, stones, the pot) are voxelised from analytic shapes whenever they change.
// A half-resolution light volume (moonlight and firelight through the smoke) and a coarse probe grid that
// is read back to the CPU (how much is burning, and where) are refreshed for the renderer.
import * as THREE from 'three/webgpu';
import {
  Fn, If, Loop, float, int, uint, vec3, vec4, ivec3, globalId, instanceIndex, instancedArray, storageTexture3D, texture3D,
  uniform, uniformArray, select, sin, exp, sqrt, max, min, mix, clamp, smoothstep, dot, cross, normalize, length, abs, floor, fract,
  bitAnd,
} from 'three/tsl';

export const SIZE = new THREE.Vector3(2.4, 3.6, 2.4);     // metres; the box stands on the ground, centred on the fire
export const BOX_MIN = new THREE.Vector3(-SIZE.x / 2, 0, -SIZE.z / 2);
export const MAX_LOGS = 14, MAX_STONES = 12;
export const PG = [8, 12, 8];                              // probe grid
export const T_IGN = 0.22;

const h3 = (p) => fract(sin(dot(p, vec3(127.1, 311.7, 74.7))).mul(43758.5453));
export const vnoise = (p) => {
  const i = floor(p), f = fract(p), u = f.mul(f).mul(f.mul(-2).add(3));
  const n = (x, y, z) => h3(i.add(vec3(x, y, z)));
  return mix(mix(mix(n(0, 0, 0), n(1, 0, 0), u.x), mix(n(0, 1, 0), n(1, 1, 0), u.x), u.y),
    mix(mix(n(0, 0, 1), n(1, 0, 1), u.x), mix(n(0, 1, 1), n(1, 1, 1), u.x), u.y), u.z);
};
const sdCapsule = (p, a, b, r) => {
  const pa = p.sub(a), ba = b.sub(a);
  const t = clamp(dot(pa, ba).div(max(dot(ba, ba), 1e-6)), 0, 1);
  return length(pa.sub(ba.mul(t))).sub(r);
};

export class Fluid {
  constructor(renderer, nx = 128, ny = 192, nz = 128) {
    this.renderer = renderer;
    this.N = [nx, ny, nz];
    const NN = nx * ny * nz, h = SIZE.y / ny;
    this.h = h; this.NN = NN;
    const WG = [4, 4, 4];
    this.disp = [nx / 4, ny / 4, nz / 4];
    this.dispHalf = [nx / 8, ny / 4, nz / 4];
    const LX = nx / 2, LY = ny / 2, LZ = nz / 2;
    this.dispLight = [LX / 4, LY / 4, LZ / 4];

    const mk3 = (x, y, z) => {
      const t = new THREE.Storage3DTexture(x, y, z);
      t.type = THREE.HalfFloatType;
      t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping;
      t.magFilter = t.minFilter = THREE.LinearFilter;
      t.generateMipmaps = false;
      return t;
    };
    const VelA = mk3(nx, ny, nz), VelB = mk3(nx, ny, nz), VelC = mk3(nx, ny, nz), Curl = mk3(nx, ny, nz);
    const ScalA = mk3(nx, ny, nz), ScalB = mk3(nx, ny, nz), ScalT = mk3(nx, ny, nz);
    const Obs = mk3(nx, ny, nz), Light = mk3(LX, LY, LZ);
    this.tex = { VelA, VelB, VelC, Curl, ScalA, ScalB, ScalT, Obs, Light };
    this.vel = VelA; this.scal = ScalA; this.obs = Obs; this.light = Light;
    const divB = instancedArray(NN, 'float').setName('div');
    const prs = instancedArray(NN, 'float').setName('prs');
    const mask = instancedArray(NN, 'uint').setName('mask');
    this.probeOut = instancedArray(PG[0] * PG[1] * PG[2], 'vec4').setName('probe');
    this.statOut = instancedArray(PG[0] * PG[1] * PG[2], 'vec4').setName('stat');

    // the scalar field ping-pongs; every reader goes through this node, whose texture is swapped
    const scalNode = texture3D(ScalA);
    this.scalNode = scalNode;

    this.logA = []; this.logB = []; this.logS = []; this.stones = [];
    for (let i = 0; i < MAX_LOGS; i++) { this.logA.push(new THREE.Vector4(0, -9, 0, 0)); this.logB.push(new THREE.Vector4(0, -9, 0, 0)); this.logS.push(new THREE.Vector4()); }
    for (let i = 0; i < MAX_STONES; i++) this.stones.push(new THREE.Vector4(0, -9, 0, 0));
    const logA = uniformArray(this.logA), logB = uniformArray(this.logB), logS = uniformArray(this.logS), stones = uniformArray(this.stones);

    const u = this.u = {
      dt: uniform(1 / 60), time: uniform(0),
      buoy: uniform(13), buoySteam: uniform(2.2), weight: uniform(0.35), conf: uniform(3), drag: uniform(0.12), drag2: uniform(0.12),
      wind: uniform(new THREE.Vector3()), gust: uniform(0),
      blowO: uniform(new THREE.Vector3(0, 0.3, 2)), blowD: uniform(new THREE.Vector3(0, 0, -1)), blow: uniform(0),
      flare: uniform(new THREE.Vector4(0, 0.2, 0, 0)),          // xyz, strength
      douse: uniform(0),
      burn: uniform(8), heat: uniform(5), soot: uniform(0.1), expand: uniform(1.5),
      coolLin: uniform(1.5), coolRad: uniform(5),
      sootDecay: uniform(0.22), steamDecay: uniform(0.5),
      pot: uniform(new THREE.Vector4(0, -9, 0, 0)),             // xyz, radius
      mac: uniform(1), omega: uniform(1.25), omegaC: uniform(1.2), mgDamp: uniform(1),
      moonDir: uniform(new THREE.Vector3(0.4, 0.7, 0.3).normalize()),
      fireC: uniform(new THREE.Vector3(0, 0.3, 0)), firePow: uniform(0),
      jit: uniform(new THREE.Vector3()),
    };

    const Nv = vec3(nx, ny, nz);
    const cellOf = () => ivec3(globalId).toVar();
    const S = (tex, q) => (tex.isNode ? tex.sample(q.div(Nv)) : texture3D(tex, q.div(Nv))).level(0);
    const velAt = (tex, q) => vec3(S(tex, q.add(vec3(0.5, 0, 0))).x, S(tex, q.add(vec3(0, 0.5, 0))).y, S(tex, q.add(vec3(0, 0, 0.5))).z);
    const store = (tex, c, v) => storageTexture3D(tex, c, v).toStack();
    const idxOf = (c) => c.x.add(c.y.mul(nx)).add(c.z.mul(nx * ny));
    const worldOf = (q) => q.mul(h).add(vec3(BOX_MIN.x, BOX_MIN.y, BOX_MIN.z));
    const bit = (m, d) => bitAnd(m, uint(1 << d)).notEqual(uint(0));
    const k = u.dt.div(h);                                    // metres per second -> cells per step

    // ---- solids
    this.cVoxel = Fn(() => {
      const c = cellOf();
      const p = worldOf(vec3(c).add(0.5)).toVar();
      const dLog = float(1e3).toVar(), iLog = float(0).toVar(), dOther = float(1e3).toVar();
      for (let i = 0; i < MAX_LOGS; i++) {
        const a = logA.element(i), b = logB.element(i);
        If(a.w.greaterThan(0), () => {
          const d = sdCapsule(p, a.xyz, b.xyz, a.w);
          If(d.lessThan(dLog), () => { dLog.assign(d); iLog.assign(i + 1); });
        });
      }
      for (let i = 0; i < MAX_STONES; i++) {
        const s = stones.element(i);
        dOther.assign(min(dOther, length(p.sub(s.xyz).mul(vec3(1, 1.35, 1))).sub(s.w)));
      }
      // the pot: a squat sphere with a flat lid
      const pp = p.sub(u.pot.xyz);
      dOther.assign(min(dOther, max(length(pp.mul(vec3(1, 1.15, 1))).sub(u.pot.w), pp.y.sub(u.pot.w.mul(0.55)))));
      const solid = select(min(dLog, dOther).lessThan(0), 1, 0);
      const shell = dLog.greaterThanEqual(0).and(dLog.lessThan(h * 2.3)).and(dOther.greaterThan(0));
      store(Obs, c, vec4(solid, select(shell, iLog, 0), min(dLog, dOther), 0));
    })().computeKernel([4, 4, 4]).setName('voxel');

    this.cMask = Fn(() => {
      const c = cellOf();
      const q = vec3(c).add(0.5).toVar();
      const m = uint(0).toVar();
      const OFF = [[-1, 0, 0], [1, 0, 0], [0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1]];
      OFF.forEach((o, d) => { If(S(Obs, q.add(vec3(...o))).x.greaterThan(0.5), () => { m.addAssign(uint(1 << d)); }); });
      If(c.y.equal(0).and(bit(m, 2).not()), () => { m.addAssign(uint(4)); });
      // the outermost layer on the four sides and under the roof is outside: pressure is held at zero there
      If(c.x.equal(0).or(c.x.equal(nx - 1)).or(c.y.equal(ny - 1)).or(c.z.equal(0)).or(c.z.equal(nz - 1)), () => { m.addAssign(uint(128)); });
      If(S(Obs, q).x.greaterThan(0.5), () => { m.addAssign(uint(64)); });
      mask.element(idxOf(c)).assign(m);
    })().computeKernel([4, 4, 4]).setName('mask');

    // ---- 1. vorticity
    this.cCurl = Fn(() => {
      const c = cellOf();
      const q = vec3(c).add(0.5).toVar();
      const L = S(VelA, q.sub(vec3(1, 0, 0))), R = S(VelA, q.add(vec3(1, 0, 0)));
      const D = S(VelA, q.sub(vec3(0, 1, 0))), U = S(VelA, q.add(vec3(0, 1, 0)));
      const B = S(VelA, q.sub(vec3(0, 0, 1))), F = S(VelA, q.add(vec3(0, 0, 1)));
      const w = vec3(U.z.sub(D.z).sub(F.y.sub(B.y)), F.x.sub(B.x).sub(R.z.sub(L.z)), R.y.sub(L.y).sub(U.x.sub(D.x))).div(2 * h).toVar();
      store(Curl, c, vec4(w, length(w)));
    })().computeKernel([4, 4, 4]).setName('curl');

    // ---- 2. advect the velocity (MacCormack: a semi-Lagrangian predictor, then a corrector from tracing it
    // forward again, clamped to the faces the predictor read) and push it
    const faceVel = (self, q) => {
      const qu = q.sub(vec3(0.5, 0, 0)).toVar(), qv = q.sub(vec3(0, 0.5, 0)).toVar(), qw = q.sub(vec3(0, 0, 0.5)).toVar();
      const vu = vec3(self.x, S(VelA, qu.add(vec3(0, 0.5, 0))).y, S(VelA, qu.add(vec3(0, 0, 0.5))).z).toVar();
      const vv = vec3(S(VelA, qv.add(vec3(0.5, 0, 0))).x, self.y, S(VelA, qv.add(vec3(0, 0, 0.5))).z).toVar();
      const vw = vec3(S(VelA, qw.add(vec3(0.5, 0, 0))).x, S(VelA, qw.add(vec3(0, 0.5, 0))).y, self.z).toVar();
      return { qu, qv, qw, vu, vv, vw };
    };
    const traced = (tex, f, sign) => vec3(
      S(tex, f.qu.add(f.vu.mul(k).mul(sign)).add(vec3(0.5, 0, 0))).x,
      S(tex, f.qv.add(f.vv.mul(k).mul(sign)).add(vec3(0, 0.5, 0))).y,
      S(tex, f.qw.add(f.vw.mul(k).mul(sign)).add(vec3(0, 0, 0.5))).z);
    this.cPredictV = Fn(() => {
      const c = cellOf();
      const q = vec3(c).add(0.5).toVar();
      const self = S(VelA, q).toVar();
      store(VelB, c, vec4(traced(VelA, faceVel(self, q), -1), 0));
    })().computeKernel([4, 4, 4]).setName('predictV');
    this.cAdvect = Fn(() => {
      const c = cellOf();
      const q = vec3(c).add(0.5).toVar();
      const self = S(VelA, q).toVar();
      const m = mask.element(idxOf(c)).toVar();
      const f = faceVel(self, q);
      const qv = f.qv;
      const hat = S(VelB, q).xyz.toVar();
      const corr = self.xyz.sub(traced(VelB, f, 1)).mul(0.5);
      // the corrected value may not leave the range of the eight faces the predictor interpolated between
      const bound = (qf, vf, off, pick) => {
        const b0 = floor(qf.sub(vf.mul(k)).add(off).sub(0.5)).add(0.5).toVar();
        const lo = float(1e4).toVar(), hi = float(-1e4).toVar();
        for (let n = 0; n < 8; n++) { const t = pick(S(VelA, b0.add(vec3(n & 1, (n >> 1) & 1, (n >> 2) & 1)))); lo.assign(min(lo, t)); hi.assign(max(hi, t)); }
        return { lo, hi };
      };
      const bx = bound(f.qu, f.vu, vec3(0.5, 0, 0), (t) => t.x), by = bound(f.qv, f.vv, vec3(0, 0.5, 0), (t) => t.y), bz = bound(f.qw, f.vw, vec3(0, 0, 0.5), (t) => t.z);
      const v = clamp(hat.add(corr.mul(u.mac)), vec3(bx.lo, by.lo, bz.lo), vec3(bx.hi, by.hi, bz.hi)).toVar();

      // buoyancy: hot gas and steam rise, soot is a little heavy
      const sc = S(scalNode, qv).toVar();
      v.y.addAssign(u.dt.mul(u.buoy.mul(sc.x).add(u.buoySteam.mul(sc.w)).sub(u.weight.mul(sc.z))));

      // vorticity confinement
      const w = S(Curl, q).toVar();
      const g = vec3(
        S(Curl, q.add(vec3(1, 0, 0))).w.sub(S(Curl, q.sub(vec3(1, 0, 0))).w),
        S(Curl, q.add(vec3(0, 1, 0))).w.sub(S(Curl, q.sub(vec3(0, 1, 0))).w),
        S(Curl, q.add(vec3(0, 0, 1))).w.sub(S(Curl, q.sub(vec3(0, 0, 1))).w)).toVar();
      const gl = length(g);
      // only where there is flame or smoke to curl: confinement adds energy, and in clear air nothing takes it away
      const live = clamp(sc.x.mul(4).add(sc.w.mul(0.5)), 0, 1);
      v.addAssign(cross(g.div(gl.add(1e-4)), w.xyz).mul(u.conf.mul(h).mul(u.dt)).mul(smoothstep(0.0, 0.5, gl)).mul(live));

      // wind: the ambient air pulls the box along with it, firmly at the open walls
      const p = worldOf(q).toVar();
      const edge = min(min(float(c.x), float(nx - 1).sub(float(c.x))), min(float(c.z), float(nz - 1).sub(float(c.z))));
      const gn = vnoise(vec3(p.x.mul(0.9), p.y.mul(0.9), p.z.mul(0.9)).add(u.wind.mul(u.time.mul(-0.9))).add(vec3(0, u.time.mul(0.23), 0)));
      const wv = u.wind.mul(smoothstep(-0.2, 1.4, p.y).mul(0.75).add(0.25)).mul(gn.mul(1.1).add(0.45).add(u.gust));
      const kw = mix(float(0.5), float(14), smoothstep(7, 0, edge));
      v.addAssign(wv.sub(v).mul(float(1).sub(exp(kw.mul(u.dt).negate()))).mul(vec3(1, 0.15, 1)));

      // breath
      const rel = p.sub(u.blowO).toVar();
      const along = dot(rel, u.blowD).toVar();
      const perp = length(rel.sub(u.blowD.mul(along)));
      const rad = along.mul(0.16).add(0.05);
      const jet = exp(perp.mul(perp).div(rad.mul(rad)).negate()).mul(smoothstep(0, 0.08, along)).mul(exp(along.mul(-0.55))).mul(u.blow);
      v.addAssign(u.blowD.mul(jet.mul(u.dt)));

      v.divAssign(float(1).add(u.dt.mul(u.drag.add(length(v).mul(u.drag2)))));          // still air resists, faster air more so
      v.assign(clamp(v, vec3(-14), vec3(14)));
      const solid = bit(m, 6);
      If(solid.or(bit(m, 0)), () => { v.x.assign(0); });
      If(solid.or(bit(m, 2)), () => { v.y.assign(0); });
      If(solid.or(bit(m, 4)), () => { v.z.assign(0); });
      store(VelC, c, vec4(v, 0));
    })().computeKernel([4, 4, 4]).setName('advect');

    // ---- 3. divergence (in face-difference units), less what burning gas wants to expand by
    const expansion = (q) => { const s = S(scalNode, q); return select(s.x.greaterThan(T_IGN), s.y, 0).mul(u.burn).mul(u.expand).mul(h); };
    this.cDiv = Fn(() => {
      const c = cellOf();
      const q = vec3(c).add(0.5).toVar();
      const a = S(VelC, q);
      const d = S(VelC, q.add(vec3(1, 0, 0))).x.sub(a.x).add(S(VelC, q.add(vec3(0, 1, 0))).y.sub(a.y)).add(S(VelC, q.add(vec3(0, 0, 1))).z.sub(a.z));
      // the roof face of the top row does not exist: let the air out at the speed it arrives
      divB.element(idxOf(c)).assign(d.sub(expansion(q)));
    })().computeKernel([4, 4, 4]).setName('div');

    // ---- 4. pressure: a multigrid V-cycle. Every level is smoothed by red-black Gauss-Seidel in place; the
    // residual is averaged down to a grid of half the resolution, solved there the same way, and the
    // correction is interpolated back up. Only the finest level knows about the solids.
    // Walls: the floor is closed; the sides and the roof are open. On the finest grid the outermost layer of
    // cells is held at p = 0; the coarse grids put p = 0 on the wall itself, so every level agrees about
    // where the outside begins (if they do not, the coarse correction overshoots at the walls and the
    // cycle diverges).
    const levels = [{ n: [nx, ny, nz], P: prs, R: divB }];
    for (;;) {
      const [ax, ay, az] = levels[levels.length - 1].n;
      if (ax % 2 || ay % 2 || az % 2 || Math.min(ax, ay, az) / 2 < 4) break;
      const n = [ax / 2, ay / 2, az / 2], cnt = n[0] * n[1] * n[2];
      levels.push({ n, P: instancedArray(cnt, 'float'), R: instancedArray(cnt, 'float') });
    }
    this.levels = levels;
    for (const L of levels) L.disp = L.n.map((v) => Math.ceil(v / 4));
    // sum of the neighbours that count, and how many do
    const lap = (L, c, i, m) => {
      const [lx, ly, lz] = L.n, cnt = lx * ly * lz;
      const sum = float(0).toVar(), n = float(0).toVar();
      const P = (off) => L.P.element(clamp(i.add(off), 0, cnt - 1));
      if (m) {
        const nb = (d, off, inRange) => {
          const open = bit(m, d).not();
          n.addAssign(select(open, 1, 0));
          sum.addAssign(select(inRange === true ? open : open.and(inRange), P(off), 0));
        };
        nb(0, -1, true); nb(1, 1, true); nb(2, -lx, true); nb(3, lx, true); nb(4, -lx * ly, true); nb(5, lx * ly, true);
      } else {
        // open all round (p = 0 on the wall itself, so a wall face counts twice), closed underneath
        n.addAssign(select(c.y.greaterThan(0), 6, 5));
        for (const cond of [c.x.equal(0), c.x.equal(lx - 1), c.z.equal(0), c.z.equal(lz - 1), c.y.equal(ly - 1)]) n.addAssign(select(cond, 1, 0));
        const add = (cond, off) => { sum.addAssign(select(cond, P(off), 0)); };
        add(c.x.greaterThan(0), -1); add(c.x.lessThan(lx - 1), 1); add(c.y.greaterThan(0), -lx); add(c.y.lessThan(ly - 1), lx); add(c.z.greaterThan(0), -lx * ly); add(c.z.lessThan(lz - 1), lx * ly);
      }
      return { sum, n };
    };
    const lidx = (L, c) => c.x.add(c.y.mul(L.n[0])).add(c.z.mul(L.n[0] * L.n[1]));
    const inGrid = (L, c) => c.x.lessThan(L.n[0]).and(c.y.lessThan(L.n[1])).and(c.z.lessThan(L.n[2]));
    const mkSmooth = (L, li, colour) => Fn(() => {
      const g = ivec3(globalId).toVar();
      const c = (li === 0 ? ivec3(g.x.mul(2).add(bitAnd(g.y.add(g.z).add(colour), int(1))), g.y, g.z) : g).toVar();
      const go = li === 0 ? null : inGrid(L, c).and(bitAnd(c.x.add(c.y).add(c.z), int(1)).equal(colour));
      const body = () => {
        const i = lidx(L, c).toVar();
        const m = li === 0 ? mask.element(i).toVar() : null;
        const work = () => {
          const { sum, n } = lap(L, c, i, m);
          const p0 = L.P.element(i).toVar();
          const pg = sum.sub(L.R.element(i)).div(max(n, 1));
          L.P.element(i).assign(p0.add(pg.sub(p0).mul(li === 0 ? u.omega : u.omegaC)));
        };
        if (m) If(bitAnd(m, uint(192)).equal(uint(0)), work); else work();
      };
      if (go) If(go, body); else body();
    })().computeKernel([4, 4, 4]).setName(`smooth${li}_${colour}`);
    const mkRestrict = (Lf, Lc, li) => Fn(() => {
      const c = ivec3(globalId).toVar();
      If(inGrid(Lc, c), () => {
        const acc = float(0).toVar();
        for (let o = 0; o < 8; o++) {
          const cf = c.shiftLeft(ivec3(1)).add(ivec3(o & 1, (o >> 1) & 1, (o >> 2) & 1)).toVar();
          const i = lidx(Lf, cf).toVar();
          const m = li === 0 ? mask.element(i).toVar() : null;
          const { sum, n } = lap(Lf, cf, i, m);
          const r = Lf.R.element(i).sub(sum.sub(n.mul(Lf.P.element(i))));
          acc.addAssign(m ? select(bitAnd(m, uint(192)).equal(uint(0)), r, 0) : r);
        }
        const ic = lidx(Lc, c);
        Lc.R.element(ic).assign(acc.mul(0.5));                  // mean of eight, times four for the doubled spacing
        Lc.P.element(ic).assign(0);
      });
    })().computeKernel([4, 4, 4]).setName('restrict' + li);
    const mkProlong = (Lf, Lc, li) => Fn(() => {
      const c = ivec3(globalId).toVar();
      If(inGrid(Lf, c), () => {
        const i = lidx(Lf, c).toVar();
        const odd = bitAnd(c, ivec3(1)).toVar();
        const base = c.shiftRight(ivec3(1)).sub(ivec3(1).sub(odd)).toVar();     // even 2m -> m-1, odd 2m+1 -> m
        const f = mix(vec3(0.75), vec3(0.25), vec3(odd)).toVar();
        const e = float(0).toVar();
        const hi = ivec3(Lc.n[0] - 1, Lc.n[1] - 1, Lc.n[2] - 1);
        for (let o = 0; o < 8; o++) {
          const ox = o & 1, oy = (o >> 1) & 1, oz = (o >> 2) & 1;
          const cr = base.add(ivec3(ox, oy, oz)).toVar();
          const cc = clamp(cr, ivec3(0), hi);
          // beyond an open wall the correction mirrors to minus itself (zero on the wall); under the floor it is flat
          const sgn = select(cr.x.notEqual(cc.x), -1, 1).mul(select(cr.z.notEqual(cc.z), -1, 1)).mul(select(cr.y.greaterThan(hi.y), -1, 1));
          const w = (ox ? f.x : f.x.oneMinus()).mul(oy ? f.y : f.y.oneMinus()).mul(oz ? f.z : f.z.oneMinus());
          e.addAssign(Lc.P.element(lidx(Lc, cc)).mul(w).mul(sgn));
        }
        const add = () => { Lf.P.element(i).addAssign(e.mul(u.mgDamp)); };
        if (li === 0) If(bitAnd(mask.element(i), uint(192)).equal(uint(0)), add); else add();
      });
    })().computeKernel([4, 4, 4]).setName('prolong' + li);
    levels.forEach((L, li) => {
      L.smooth = [mkSmooth(L, li, 0), mkSmooth(L, li, 1)];
      L.dispSmooth = li === 0 ? this.dispHalf : L.disp;
      if (li < levels.length - 1) { L.restrict = mkRestrict(L, levels[li + 1], li); L.prolong = mkProlong(L, levels[li + 1], li); }
    });
    this.cRB = levels[0].smooth;

    // ---- 5. projection
    this.cProject = Fn(() => {
      const c = cellOf();
      const q = vec3(c).add(0.5).toVar();
      const i = idxOf(c).toVar();
      const m = mask.element(i).toVar();
      const v = S(VelC, q).xyz.toVar();
      const p0 = prs.element(i).toVar();
      const pn = (off, inRange) => select(inRange, prs.element(clamp(i.add(off), 0, NN - 1)), 0);
      v.subAssign(vec3(p0.sub(pn(-1, c.x.greaterThan(0))), p0.sub(pn(-nx, c.y.greaterThan(0))), p0.sub(pn(-nx * ny, c.z.greaterThan(0)))));
      const solid = bit(m, 6);
      If(solid.or(bit(m, 0)), () => { v.x.assign(0); });
      If(solid.or(bit(m, 2)), () => { v.y.assign(0); });
      If(solid.or(bit(m, 4)), () => { v.z.assign(0); });
      store(VelA, c, vec4(v, 0));
    })().computeKernel([4, 4, 4]).setName('project');

    // ---- 6. scalars: predictor
    const mkPredict = (X) => Fn(() => {
      const c = cellOf();
      const q = vec3(c).add(0.5).toVar();
      const v = velAt(VelA, q);
      store(ScalT, c, S(X, q.sub(v.mul(k))));
    })().computeKernel([4, 4, 4]);
    // corrector and chemistry
    const mkScalar = (X, Y) => Fn(() => {
      const c = cellOf();
      const q = vec3(c).add(0.5).toVar();
      const v = velAt(VelA, q).toVar();
      const hat = S(ScalT, q).toVar();
      const fwd = S(ScalT, q.add(v.mul(k)));
      const s = hat.add(S(X, q).sub(fwd).mul(0.5)).toVar();
      // keep the corrector inside what the predictor interpolated from
      const qb = q.sub(v.mul(k)).sub(0.5).toVar();
      const b0 = floor(qb).add(0.5).toVar();
      const lo = vec4(1e4).toVar(), hi = vec4(-1e4).toVar();
      for (let n = 0; n < 8; n++) {
        const t = S(X, b0.add(vec3(n & 1, (n >> 1) & 1, (n >> 2) & 1)));
        lo.assign(min(lo, t)); hi.assign(max(hi, t));
      }
      s.assign(clamp(s, lo, hi));

      const T = s.x.toVar(), fuel = s.y.toVar(), soot = s.z.toVar(), steam = s.w.toVar();
      const ob = S(Obs, q).toVar();
      const p = worldOf(q).toVar();
      const dt = u.dt;

      // wood surfaces: gas where the log is burning, a glow where it is only coals, smoke and steam where it is wet
      If(ob.y.greaterThan(0.5), () => {
        const ls = logS.element(int(ob.y.sub(0.5))).toVar();      // gas rate, surface heat, smoulder, steam
        const n1 = vnoise(p.mul(17).add(vec3(0, u.time.mul(-2.3), u.time.mul(0.7))));
        const n2 = vnoise(p.mul(6.5).add(vec3(u.time.mul(0.45), u.time.mul(-0.9), 3.1)));
        const patch = smoothstep(0.42, 0.7, n1.mul(0.5).add(n2.mul(0.65)));
        const up = smoothstep(-0.4, 0.5, p.y.mul(4));              // the underside in the ash gives less
        fuel.addAssign(ls.x.mul(patch).mul(up).mul(dt));
        T.assign(max(T, ls.y.mul(patch.mul(0.7).add(0.3))));
        soot.addAssign(ls.z.mul(n2).mul(dt));
        steam.addAssign(ls.w.mul(n1.mul(0.7).add(0.3)).mul(dt));
      });
      // thrown kindling: a pocket of gas and a spark
      If(u.flare.w.greaterThan(0), () => {
        const d = p.sub(u.flare.xyz);
        const g = exp(dot(d, d).div(-0.018)).mul(vnoise(p.mul(22).add(u.time.mul(5))).mul(0.8).add(0.4));
        fuel.addAssign(g.mul(u.flare.w).mul(dt));
        T.assign(max(T, g.mul(1.1).min(1.2)));
      });
      // combustion
      const burned = select(T.greaterThan(T_IGN), fuel.mul(float(1).sub(exp(u.burn.mul(dt).negate()))), 0).toVar();
      fuel.subAssign(burned);
      T.addAssign(burned.mul(u.heat));
      soot.addAssign(burned.mul(u.soot));
      // gas that never lit drifts off as pale smoke
      const lost = fuel.mul(float(1).sub(exp(dt.mul(-0.8))));
      fuel.subAssign(lost); soot.addAssign(lost.mul(0.25));
      // water: quenches the base of the fire
      const dz = exp(dot(p.xz, p.xz).div(-0.5)).mul(smoothstep(1.3, 0.2, p.y)).mul(u.douse);
      T.mulAssign(exp(dz.mul(dt).mul(-9)));
      fuel.mulAssign(exp(dz.mul(dt).mul(-6)));
      // cooling: radiation and mixing
      T.assign(T.div(float(1).add(dt.mul(u.coolLin.add(u.coolRad.mul(T).mul(T).mul(T))))));
      soot.mulAssign(exp(u.sootDecay.mul(dt).negate()));
      steam.mulAssign(exp(u.steamDecay.mul(dt).negate()));

      const out = vec4(clamp(T, 0, 3), clamp(fuel, 0, 4), clamp(soot, 0, 6), clamp(steam, 0, 6)).toVar();
      const wall = c.x.equal(0).or(c.x.equal(nx - 1)).or(c.z.equal(0)).or(c.z.equal(nz - 1)).or(c.y.equal(ny - 1));
      If(wall.or(ob.x.greaterThan(0.5)), () => { out.assign(vec4(0)); });
      store(Y, c, out);
    })().computeKernel([4, 4, 4]);
    this.cPredict = [mkPredict(ScalA).setName('predictA'), mkPredict(ScalB).setName('predictB')];
    this.cScalar = [mkScalar(ScalA, ScalB).setName('scalarAB'), mkScalar(ScalB, ScalA).setName('scalarBA')];
    this.cur = 0;

    // ---- light through the smoke, at half resolution: moonlight from above, firelight from the fire's heart
    const LN = vec3(LX, LY, LZ);
    this.sigma = uniform(new THREE.Vector2(9, 5));            // extinction per metre for unit soot, unit steam
    this.cLight = Fn(() => {
      const c = cellOf();
      const p = vec3(c).add(0.5).div(LN).mul(vec3(SIZE.x, SIZE.y, SIZE.z)).toVar();   // metres inside the box
      const dens = (pm) => { const s = scalNode.sample(pm.div(vec3(SIZE.x, SIZE.y, SIZE.z))).level(0); return s.z.mul(this.sigma.x).add(s.w.mul(this.sigma.y)); };
      const odM = float(0).toVar();
      let st = 0.035, t = 0.02;
      for (let i = 0; i < 7; i++) { odM.addAssign(dens(p.add(u.moonDir.mul(t + st * 0.5))).mul(st)); t += st; st *= 1.55; }
      const fc = u.fireC.sub(vec3(BOX_MIN.x, BOX_MIN.y, BOX_MIN.z));
      const d = fc.sub(p).toVar(), r = length(d).toVar();
      const odF = float(0).toVar();
      for (let i = 0; i < 6; i++) odF.addAssign(dens(p.add(d.mul((i + 0.5) / 6))));
      odF.mulAssign(r.div(6));
      const fire = exp(odF.negate()).div(r.mul(r).add(0.05)).mul(u.firePow);
      store(Light, c, vec4(exp(odM.negate()), fire, 0, 0));
    })().computeKernel([4, 4, 4]).setName('light');

    // ---- probes: what is burning, and where
    const PN = PG[0] * PG[1] * PG[2];
    this.cProbe = Fn(() => {
      const ix = instanceIndex.mod(uint(PG[0])), iy = instanceIndex.div(uint(PG[0])).mod(uint(PG[1])), iz = instanceIndex.div(uint(PG[0] * PG[1]));
      const base = vec3(float(ix), float(iy), float(iz));
      const acc = vec4(0).toVar();
      for (let n = 0; n < 8; n++) {
        const o = vec3((n & 1) * 0.5 + 0.25, ((n >> 1) & 1) * 0.5 + 0.25, ((n >> 2) & 1) * 0.5 + 0.25);
        const uvw = base.add(fract(o.add(u.jit))).div(vec3(...PG));
        const s = scalNode.sample(uvw).level(0);
        const T = s.x;
        acc.addAssign(vec4(T.mul(T).mul(T).mul(T), select(T.greaterThan(T_IGN), s.y, 0), s.z, T));
      }
      this.probeOut.element(instanceIndex).assign(acc.div(8));
    })().compute(PN).setName('probe');
    this.probes = new Float32Array(PN * 4);
    this.fire = { power: 0, burn: 0, soot: 0, cx: 0, cy: 0.3, cz: 0, hot: 0 };

    // ---- diagnostics: divergence that is left, speeds, totals (same block layout as the probes, exact sums)
    const bx = nx / PG[0], by = ny / PG[1], bz = nz / PG[2];
    this.cStat = Fn(() => {
      const ix = int(instanceIndex.mod(uint(PG[0]))), iy = int(instanceIndex.div(uint(PG[0])).mod(uint(PG[1]))), iz = int(instanceIndex.div(uint(PG[0] * PG[1])));
      const acc = vec4(0).toVar();
      const step = 2;
      Loop(bz / step, ({ i: z }) => {
        Loop({ start: 0, end: by / step, name: 'jy' }, ({ jy }) => {
          Loop({ start: 0, end: bx / step, name: 'jx' }, ({ jx }) => {
            const c = ivec3(ix.mul(bx).add(jx.mul(step)), iy.mul(by).add(jy.mul(step)), iz.mul(bz).add(z.mul(step))).toVar();
            const q = vec3(c).add(0.5).toVar();
            const a = S(VelA, q).toVar();
            const d = S(VelA, q.add(vec3(1, 0, 0))).x.sub(a.x).add(S(VelA, q.add(vec3(0, 1, 0))).y.sub(a.y)).add(S(VelA, q.add(vec3(0, 0, 1))).z.sub(a.z)).sub(expansion(q));
            const fluid = select(bitAnd(mask.element(idxOf(c)), uint(192)).equal(uint(0)), 1, 0);
            acc.addAssign(vec4(abs(d).mul(fluid), length(a.xyz), abs(divB.element(idxOf(c))).mul(fluid), max(max(abs(a.x), abs(a.y)), abs(a.z))));
          });
        });
      });
      const n = (bx * by * bz) / (step * step * step);
      this.statOut.element(instanceIndex).assign(vec4(acc.x.div(n), acc.y.div(n), acc.z.div(n), acc.w.div(n)));
    })().compute(PN).setName('stat');

    this.cClear = [Fn(() => {
      const c = cellOf();
      store(VelA, c, vec4(0)); store(VelB, c, vec4(0)); store(VelC, c, vec4(0)); store(Curl, c, vec4(0));
      const i = idxOf(c);
      prs.element(i).assign(0); divB.element(i).assign(0);
    })().computeKernel([4, 4, 4]).setName('clearV'), Fn(() => {
      const c = cellOf();
      store(ScalA, c, vec4(0)); store(ScalB, c, vec4(0)); store(ScalT, c, vec4(0));
    })().computeKernel([4, 4, 4]).setName('clearS')];

    this.cycles = 1; this.pre = 1; this.post = 2; this.coarse = 8;
    this.solidsDirty = true;
    this.frame = 0;
    this._reading = false;
    this.clear();
  }

  step(dt, time) {
    const r = this.renderer, u = this.u, D = this.disp;
    u.dt.value = dt; u.time.value = time;
    if (this.solidsDirty) { r.compute(this.cVoxel, D); r.compute(this.cMask, D); this.solidsDirty = false; }
    r.compute(this.cCurl, D);
    r.compute(this.cPredictV, D);
    r.compute(this.cAdvect, D);
    r.compute(this.cDiv, D);
    this.solve();
    r.compute(this.cProject, D);
    if (this.measure) { r.compute(this.cStat); this.measure = false; }
    r.compute(this.cPredict[this.cur], D);
    r.compute(this.cScalar[this.cur], D);
    this.cur = 1 - this.cur;
    this.scal = this.cur ? this.tex.ScalB : this.tex.ScalA;
    this.scalNode.value = this.scal;
    this.frame++;
  }

  // V-cycles: `pre` and `post` smoothing sweeps on each level, `coarse` on the last
  solve() {
    const r = this.renderer, Ls = this.levels, last = Math.min(Ls.length, this.maxLevels || 99) - 1;
    const smooth = (L, n) => { for (let i = 0; i < n; i++) { r.compute(L.smooth[0], L.dispSmooth); r.compute(L.smooth[1], L.dispSmooth); } };
    for (let cyc = 0; cyc < this.cycles; cyc++) {
      for (let l = 0; l < last; l++) { smooth(Ls[l], this.pre); r.compute(Ls[l].restrict, Ls[l + 1].disp); }
      smooth(Ls[last], this.coarse);
      for (let l = last - 1; l >= 0; l--) { r.compute(Ls[l].prolong, Ls[l].disp); smooth(Ls[l], this.post); }
    }
  }

  // light volume and probes for the frame about to be drawn
  publish() {
    const r = this.renderer, u = this.u;
    if (this.frame % 2 === 0) r.compute(this.cLight, this.dispLight);
    u.jit.value.set(Math.random(), Math.random(), Math.random());
    r.compute(this.cProbe);
    if (!this._reading) {
      this._reading = true;
      r.getArrayBufferAsync(this.probeOut.value).then((buf) => { this.probes.set(new Float32Array(buf, 0, this.probes.length)); this._reading = false; this.digest(); })
        .catch(() => { this._reading = false; });
    }
  }

  digest() {
    const P = this.probes, f = this.fire;
    let e = 0, ex = 0, ey = 0, ez = 0, burn = 0, soot = 0, hot = 0;
    const [gx, gy, gz] = PG;
    for (let z = 0, i = 0; z < gz; z++) for (let y = 0; y < gy; y++) for (let x = 0; x < gx; x++, i += 4) {
      const w = P[i];
      e += w; ex += w * (x + 0.5); ey += w * (y + 0.5); ez += w * (z + 0.5);
      burn += P[i + 1]; soot += P[i + 2]; if (P[i + 3] > hot) hot = P[i + 3];
    }
    const cellV = (SIZE.x / gx) * (SIZE.y / gy) * (SIZE.z / gz);
    f.power = e * cellV * 1000;                 // arbitrary units: about 1 for a small flame, tens for a blaze
    f.burn = burn * cellV * 1000; f.soot = soot * cellV * 1000; f.hot = hot;
    if (e > 1e-7) {
      f.cx = BOX_MIN.x + ex / e * SIZE.x / gx; f.cy = ey / e * SIZE.y / gy; f.cz = BOX_MIN.z + ez / e * SIZE.z / gz;
    }
  }

  // mean temperature of the air around a point (from the probe grid)
  heatAt(x, y, z) {
    const [gx, gy, gz] = PG;
    const ix = Math.min(gx - 1, Math.max(0, Math.floor((x - BOX_MIN.x) / SIZE.x * gx))), iy = Math.min(gy - 1, Math.max(0, Math.floor(y / SIZE.y * gy))), iz = Math.min(gz - 1, Math.max(0, Math.floor((z - BOX_MIN.z) / SIZE.z * gz)));
    return this.probes[(ix + gx * (iy + gy * iz)) * 4 + 3];
  }

  async stats() {
    this.measure = true; this.step(this.u.dt.value, this.u.time.value + this.u.dt.value);
    const a = new Float32Array(await this.renderer.getArrayBufferAsync(this.statOut.value));
    let div = 0, speed = 0, div0 = 0, vmax = 0, bad = 0;
    const n = a.length / 4;
    for (let i = 0; i < a.length; i += 4) {
      if (!Number.isFinite(a[i]) || !Number.isFinite(a[i + 1])) { bad++; continue; }
      div += a[i]; speed += a[i + 1]; div0 += a[i + 2]; vmax = Math.max(vmax, a[i + 3]);
    }
    // divergences are per-cell face sums (m/s); over h they are 1/s
    return { divAfter: div / n / this.h, divBefore: div0 / n / this.h, meanSpeed: speed / n, maxBlockSpeed: vmax, bad };
  }

  clear() { for (const c of this.cClear) this.renderer.compute(c, this.disp); this.cur = 0; this.scal = this.tex.ScalA; this.scalNode.value = this.scal; }
}
