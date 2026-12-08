// Burrow: the hill itself.
//
// The ground is one 512 x 128 x 512 volume (0.75 m between samples), an rgba8 3D texture that the GPU owns:
//   r  how full of earth the sample is (0.5 is the surface)      g  tint of loose earth (0 soil .. 1 sand)
//   b  how full of water                                         a  1 where the earth is loose (fallen or piled)
// What KIND of earth a sample is does not need storing: strata() works it out from the position (depth under
// the original surface, a few warping noises, the buried features), and the same function colours the walls,
// decides what slumps, how fast the claws get through it, and what the CPU is told.
//
// Every change goes through two small dispatches over a block of cells: read the volume and write the new
// values to a scratch buffer, then copy the scratch back (a texture cannot be read and written in one pass).
//   edit   a capsule brush: dig (slowly through rock unless drilling) or pile loose earth
//   sim    granular relaxation and water in the 64^3 block around the player: sand and loose earth fall and
//          spread to an angle of repose, soil above a cavity crumbles from its unsupported edges, clay and
//          rock hold; water falls, levels, and seeps into anything dug below the water table
//   window a 48^3 block around the player is read back to the CPU every few frames for collision; the CPU
//          applies its own edits to that copy at once so nothing waits for the readback
import * as THREE from 'three/webgpu';
import {
  Fn, If, float, int, uint, vec2, vec3, vec4, ivec3, uvec3, instanceIndex, instancedArray, uniform, texture, texture3D, texture3DLoad,
  textureStore, select, clamp, max, min, mix, smoothstep, abs, floor, length, dot, sqrt, hash, atomicAdd,
} from 'three/tsl';
import { CELL, NX, NY, NZ, OX, OY, OZ, CH, CNX, CNY, CNZ, WATER_Y, FEAT, UF, GEODE_COLORS, emitPos, emitCol } from './env.js';

// ------------------------------------------------------------------ small deterministic noise for the CPU
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const h2 = (x, y) => { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
function vnoise(x, y) { const xi = Math.floor(x), yi = Math.floor(y), u = fade(x - xi), v = fade(y - yi); const a = h2(xi, yi), b = h2(xi + 1, yi), c = h2(xi, yi + 1), d = h2(xi + 1, yi + 1); return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1; }
function fbm(x, y, o = 4) { let s = 0, a = 0.5, f = 1; for (let i = 0; i < o; i++) { s += a * vnoise(x * f + i * 17.3, y * f - i * 9.1); a *= 0.5; f *= 2.03; } return s; }
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ------------------------------------------------------------------ textures made once on the CPU
function makeNoiseTexture() {
  const N = 64, data = new Uint8Array(N * N * N * 4), r = rng(90210);
  for (let ch = 0; ch < 4; ch++) {
    const L1 = new Float32Array(512), L2 = new Float32Array(4096);
    for (let i = 0; i < 512; i++) L1[i] = r(); for (let i = 0; i < 4096; i++) L2[i] = r();
    const samp = (L, n, x, y, z) => {
      const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), u = fade(x - xi), v = fade(y - yi), w = fade(z - zi), m = n - 1;
      const at = (a, b, c) => L[((a & m) + (b & m) * n + (c & m) * n * n)];
      const x00 = at(xi, yi, zi) + (at(xi + 1, yi, zi) - at(xi, yi, zi)) * u, x10 = at(xi, yi + 1, zi) + (at(xi + 1, yi + 1, zi) - at(xi, yi + 1, zi)) * u;
      const x01 = at(xi, yi, zi + 1) + (at(xi + 1, yi, zi + 1) - at(xi, yi, zi + 1)) * u, x11 = at(xi, yi + 1, zi + 1) + (at(xi + 1, yi + 1, zi + 1) - at(xi, yi + 1, zi + 1)) * u;
      const y0 = x00 + (x10 - x00) * v, y1 = x01 + (x11 - x01) * v; return y0 + (y1 - y0) * w;
    };
    let o = ch;
    for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, o += 4) {
      const v = (samp(L1, 8, x / 8, y / 8, z / 8) + 0.5 * samp(L2, 16, x / 4, y / 4, z / 4)) / 1.5;
      data[o] = Math.max(0, Math.min(255, Math.round((0.5 + (v - 0.5) * 1.55) * 255)));
    }
  }
  const t = new THREE.Data3DTexture(data, N, N, N);
  t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true;
  return t;
}

// height of the hill (r) and of the land before the quarry and the gully were cut into it (g): strata follow the second
function makeHeights() {
  const h = new Float32Array(NX * NZ), h0 = new Float32Array(NX * NZ);
  const g = (x, z, cx, cz, s) => Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / (2 * s * s));
  for (let k = 0; k < NZ; k++) for (let i = 0; i < NX; i++) {
    const x = OX + i * CELL, z = OZ + k * CELL;
    const edge = sstep(186, 138, Math.max(Math.abs(x), Math.abs(z)));
    let b = 15.5 * g(x, z, 18, -12, 62) + 8.5 * g(x, z, -88, 58, 40) + 6 * g(x, z, 92, 96, 36) + 4.5 * g(x, z, -70, -95, 44) + 1.2;
    b += fbm(x / 70, z / 70, 4) * 4.2 + fbm(x / 19 + 40, z / 19, 3) * 0.9 + fbm(x / 6 + 9, z / 6, 2) * 0.16;
    const land = Math.max(b, 0.35 + fbm(x / 30, z / 30, 2) * 0.3) * edge;
    // an old quarry bitten out of the east flank: a flat floor and steep walls
    const qd = Math.hypot((x - 66) / 27, (z + 26) / 21) + fbm(x / 13, z / 13, 2) * 0.12;
    const quarry = sstep(1.0, 0.86, qd) * Math.min(9.5, Math.max(0, land - 2.6));
    // and a gully winding down the north side
    const gz = 46 + (x + 30) * 0.42 + Math.sin(x * 0.055) * 11, gw = Math.abs(z - gz);
    const gully = sstep(7, 1.5, gw) * 2.6 * sstep(-120, -60, x) * sstep(60, 10, x) * edge;
    h0[k * NX + i] = land; h[k * NX + i] = land - quarry - gully;
  }
  return { h, h0 };
}

export const noiseTex = makeNoiseTexture();
const H = makeHeights();
const hbi = (arr, x, z) => {
  const fx = Math.min(NX - 1.001, Math.max(0, (x - OX) / CELL)), fz = Math.min(NZ - 1.001, Math.max(0, (z - OZ) / CELL));
  const i = Math.floor(fx), k = Math.floor(fz), u = fx - i, v = fz - k, o = k * NX + i;
  return (arr[o] * (1 - u) + arr[o + 1] * u) * (1 - v) + (arr[o + NX] * (1 - u) + arr[o + NX + 1] * u) * v;
};
export const heightAt = (x, z) => hbi(H.h, x, z);
export const landAt = (x, z) => hbi(H.h0, x, z);
export const heightTex = (() => {
  const d = new Uint16Array(NX * NZ * 2);
  for (let i = 0; i < NX * NZ; i++) { d[i * 2] = THREE.DataUtils.toHalfFloat(H.h[i]); d[i * 2 + 1] = THREE.DataUtils.toHalfFloat(H.h0[i]); }
  const t = new THREE.DataTexture(d, NX, NZ, THREE.RGFormat, THREE.HalfFloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true;
  return t;
})();

// ------------------------------------------------------------------ where the buried things are
(function placeFeatures() {
  FEAT.hollow.set(-20, heightAt(-20, -40) - 17.5, -40);
  FEAT.lake.set(58, WATER_Y - 1.2, 74);
  const cx = 44, cz = 22;
  FEAT.cellar.set(cx, heightAt(cx, cz) - 3.3, cz);
  const spots = [[-52, 6, 15], [96, -62, 21], [-118, -44, 30], [12, 104, 26], [-74, 122, 42]];
  spots.forEach(([x, z, d], i) => FEAT.geodes[i].set(x, landAt(x, z) - d, z, 2.5));
  const E = [];
  FEAT.geodes.forEach((g, i) => E.push([g.x, g.y, g.z, 3.2, GEODE_COLORS[i], 0.7]));
  E.push([FEAT.cellar.x - 1.6, FEAT.cellar.y + 0.4, FEAT.cellar.z + 0.9, 1.4, new THREE.Color(1.0, 0.62, 0.25), 1.5]);
  E.push([FEAT.lake.x - 9, WATER_Y - 2.5, FEAT.lake.z + 3, 4.5, new THREE.Color(0.1, 0.85, 0.75), 0.6]);
  E.push([FEAT.lake.x + 10, WATER_Y - 3, FEAT.lake.z - 5, 4.5, new THREE.Color(0.15, 0.6, 1.0), 0.6]);
  E.push([FEAT.hollow.x + 5, FEAT.hollow.y - 2.2, FEAT.hollow.z + 2, 2.2, new THREE.Color(0.55, 0.95, 0.5), 0.3]);
  E.forEach((e, i) => { emitPos[i].set(e[0], e[1], e[2], e[3]); emitCol[i].set(e[4].r * e[5], e[4].g * e[5], e[4].b * e[5], 1); });
  FEAT.emitters = E;
})();

// ------------------------------------------------------------------ the volume and the TSL that reads it
export const volTex = new THREE.Storage3DTexture(NX, NY, NZ);
volTex.generateMipmaps = false; volTex.minFilter = volTex.magFilter = THREE.LinearFilter;
volTex.wrapS = volTex.wrapT = volTex.wrapR = THREE.ClampToEdgeWrapping; volTex.name = 'ground';

const ORG = vec3(OX, OY, OZ);
export const cellPos = (c) => vec3(c).mul(CELL).add(ORG);
export const volUVW = (p) => p.sub(ORG).div(CELL).add(0.5).div(vec3(NX, NY, NZ));
export const sampleVol = (p) => texture3D(volTex, volUVW(p)).level(0);
export const heightUV = (p) => p.xz.sub(vec2(OX, OZ)).div(CELL).add(0.5).div(vec2(NX, NZ));
export const sampleHeight = (p) => texture(heightTex, heightUV(p)).level(0);
export const nz = (p, s) => texture3D(noiseTex, p.mul(s)).level(0);
const cMax = ivec3(NX - 1, NY - 1, NZ - 1);
const ld = (c) => texture3DLoad(volTex, clamp(c, ivec3(0), cMax)).mul(255).add(0.5).floor();
const pack = (v) => uint(v.x).bitOr(uint(v.y).shiftLeft(uint(8))).bitOr(uint(v.z).shiftLeft(uint(16))).bitOr(uint(v.w).shiftLeft(uint(24)));
const unpack = (u) => vec4(float(u.bitAnd(uint(255))), float(u.shiftRight(uint(8)).bitAnd(uint(255))), float(u.shiftRight(uint(16)).bitAnd(uint(255))), float(u.shiftRight(uint(24)).bitAnd(uint(255))));

// what the ground is made of at p. Everything is a weight in 0..1 so that the picture can blend them.
export const strata = (p) => {
  const hh = sampleHeight(p);
  const n1 = nz(p, 1 / 41).toVar(), n2 = nz(p.mul(vec3(1, 2.3, 1)).add(vec3(11.3, 0, 4.1)), 1 / 66).toVar();
  const dpt = hh.g.sub(p.y).add(n1.r.sub(0.5).mul(2.6)).toVar();
  const top = smoothstep(0.95, 0.5, dpt);
  const rock = smoothstep(7.3, 8.5, dpt).toVar();
  const clay = smoothstep(3.9, 4.8, dpt).mul(rock.oneMinus());
  // keep sand away from the rooms that must stand
  const dC = length(p.sub(UF.cellar)), dH = length(p.sub(UF.hollow).div(UF.hollowR));
  const keep = smoothstep(7, 11, dC).mul(smoothstep(1.3, 1.7, dH));
  const sand = smoothstep(0.615, 0.65, n2.a.add(n1.b.sub(0.5).mul(0.25))).mul(smoothstep(1.7, 2.5, dpt)).mul(smoothstep(11.5, 9.5, dpt)).mul(keep).toVar();
  const vein = abs(n1.g.sub(0.5).add(n2.r.sub(0.5).mul(0.35)));
  const ore = smoothstep(0.013, 0.007, vein).mul(rock).mul(sand.oneMinus()).toVar();
  // crystal: the shells of the geodes, and thin veins far down
  const cry = float(0).toVar(), cryCol = vec3(0).toVar();
  for (let i = 0; i < 5; i++) {
    const g = UF.geodes.element(i), d = length(p.sub(g.xyz));
    const s = smoothstep(g.w.add(1.15), g.w.add(0.55), d);
    cry.assign(max(cry, s)); cryCol.addAssign(vec3(GEODE_COLORS[i].r, GEODE_COLORS[i].g, GEODE_COLORS[i].b).mul(s));
  }
  const deepVein = smoothstep(0.012, 0.005, abs(n2.g.sub(0.5).add(n1.a.sub(0.5).mul(0.3)))).mul(smoothstep(26, 34, dpt)).mul(smoothstep(0.5, 0.6, n1.b)).mul(0.45);
  cryCol.addAssign(vec3(0.3, 0.8, 1.0).mul(deepVein).mul(cry.oneMinus()));
  cry.assign(max(cry, deepVein));
  // tilted, warped beds in the rock
  const bed = p.y.add(p.x.mul(0.16)).add(p.z.mul(-0.09)).add(n2.b.sub(0.5).mul(9)).mul(1 / 2.7);
  const rockOnly = rock.mul(sand.oneMinus());
  const softness = select(sand.greaterThan(0.5), float(2), select(rock.greaterThan(0.5).or(clay.greaterThan(0.5)), float(0), float(1)));
  const id = select(cry.greaterThan(0.5), float(6), select(ore.greaterThan(0.5), float(5), select(sand.greaterThan(0.5), float(3),
    select(rock.greaterThan(0.5), float(4), select(clay.greaterThan(0.5), float(2), select(top.greaterThan(0.5), float(0), float(1)))))));
  return { hh, dpt, top, clay, sand, rock: rockOnly, ore, cry, cryCol, bed, softness, id, n1, n2 };
};
export const DIG_RATE = [64, 64, 34, 80, 7, 5, 4, 110];      // density lost per bite, by material id
export const MAT_NAMES = ['topsoil', 'earth', 'clay', 'sand', 'rock', 'ore', 'crystal', 'loose earth'];
const rateOf = (id) => select(id.lessThan(1.5), float(64), select(id.lessThan(2.5), float(34), select(id.lessThan(3.5), float(80),
  select(id.lessThan(4.5), float(7), select(id.lessThan(5.5), float(5), float(4))))));

const WN = 48, SN = 64;

export class World {
  constructor(renderer) {
    this.renderer = renderer;
    this.onDirty = () => {};
    this.frame = 0;

    // ---------------------------------------------------------- generation, in slabs of 16 layers
    const slabY = uniform(0);
    this._slabY = slabY;
    this.kGen = Fn(() => {
      const i = int(instanceIndex);
      const c = ivec3(i.mod(int(NX)), i.div(int(NX * NZ)).add(int(slabY)), i.div(int(NX)).mod(int(NZ))).toVar();
      const p = cellPos(c).toVar();
      const hC = texture(heightTex, vec2(float(c.x).add(0.5).div(NX), float(c.z).add(0.5).div(NZ))).level(0);
      const e = vec2(1 / NX, 0);
      const uv = vec2(float(c.x).add(0.5).div(NX), float(c.z).add(0.5).div(NZ));
      const gx = texture(heightTex, uv.add(e.xy)).level(0).r.sub(texture(heightTex, uv.sub(e.xy)).level(0).r).div(2 * CELL);
      const gz = texture(heightTex, uv.add(e.yx)).level(0).r.sub(texture(heightTex, uv.sub(e.yx)).level(0).r).div(2 * CELL);
      const s = hC.r.sub(p.y).div(sqrt(gx.mul(gx).add(gz.mul(gz)).add(1))).toVar();
      const dpt0 = hC.g.sub(p.y);
      // wandering tunnels where two noises cross zero, only in the rock, widening into chambers here and there
      const q = p.mul(vec3(1, 1.7, 1));
      const w1 = nz(q, 1 / 168), w2 = nz(q.add(vec3(31, 7, 19)), 1 / 61), w3 = nz(p, 1 / 260);
      const a = w1.r.sub(0.5), b = w1.g.sub(0.5);
      const rad = float(0.03).add(smoothstep(0.6, 0.82, w2.r).mul(0.045));
      const worm = length(vec2(a, b)).sub(rad).mul(52).add(max(float(0.66).sub(w3.b), 0).mul(520)).toVar();
      worm.assign(max(worm, float(14.5).sub(dpt0)));
      worm.assign(max(worm, float(OY + 5).sub(p.y)));
      s.assign(min(s, worm));
      // the Hollow: a broad cavern with a flat floor
      const bump = nz(p, 1 / 23).b.sub(0.5);
      const hol = length(p.sub(UF.hollow).div(UF.hollowR)).sub(1).mul(6.5).add(bump.mul(3.2)).toVar();
      hol.assign(max(hol, UF.hollow.y.sub(UF.hollowR.y.mul(0.52)).sub(p.y).add(bump.mul(1.2))));
      s.assign(min(s, hol));
      // the lake cavern, low enough that the water table half fills it
      const lak = length(p.sub(UF.lake).div(UF.lakeR)).sub(1).mul(8.5).add(bump.mul(4)).toVar();
      s.assign(min(s, lak));
      // the cellar: a room somebody dug
      const cq = abs(p.sub(UF.cellar)).sub(UF.cellarH);
      s.assign(min(s, max(cq.x, max(cq.y, cq.z))));
      // geodes
      for (let k = 0; k < 5; k++) { const g = UF.geodes.element(k); s.assign(min(s, length(p.sub(g.xyz)).sub(g.w))); }
      // never open the bottom or the sides of the world
      s.assign(select(c.y.lessThan(int(3)), float(4), s));
      const d = clamp(s.div(2 * CELL).add(0.5), 0, 1).mul(255).add(0.5).floor().toVar();
      d.assign(select(c.y.greaterThan(int(NY - 3)), float(0), d));
      const wet = clamp(float(WATER_Y).sub(p.y).div(CELL).add(0.5), 0, 1);
      const w = float(255).sub(d).mul(wet).floor();
      textureStore(volTex, uvec3(c), vec4(d, 0, w, 0).div(255));
    })().compute(NX * NZ * 16).setName('generate');

    // ---------------------------------------------------------- edits
    const E = this.E = {
      origin: uniform(new THREE.Vector3()), a: uniform(new THREE.Vector3()), b: uniform(new THREE.Vector3()), r: uniform(1),
      mode: uniform(0), drill: uniform(0), power: uniform(1), tint: uniform(0), frame: uniform(0),
    };
    const scratch = instancedArray(CH * CH * CH, 'uint').setName('editScratch');
    const inWorld = (c) => c.x.greaterThan(int(1)).and(c.x.lessThan(int(NX - 2))).and(c.z.greaterThan(int(1))).and(c.z.lessThan(int(NZ - 2))).and(c.y.greaterThan(int(2))).and(c.y.lessThan(int(NY - 3)));
    this.kEditA = Fn(() => {
      const i = int(instanceIndex);
      const c = ivec3(E.origin).add(ivec3(i.bitAnd(int(31)), i.shiftRight(int(5)).bitAnd(int(31)), i.shiftRight(int(10)).bitAnd(int(31)))).toVar();
      const v = ld(c).toVar();
      If(inWorld(c), () => {
        const p = cellPos(c).toVar();
        const pa = p.sub(E.a), ba = E.b.sub(E.a);
        const t = clamp(dot(pa, ba).div(max(dot(ba, ba), 1e-5)), 0, 1);
        const rough = nz(p, 1 / 9).r.sub(0.5).mul(0.5);
        const dist = length(pa.sub(ba.mul(t))).sub(E.r).add(rough.mul(min(E.r.mul(0.5), 1)));
        const brush = clamp(dist.div(2 * CELL).add(0.5), 0, 1).mul(255).toVar();          // how full the brush leaves a sample
        If(E.mode.lessThan(0.5), () => {
          If(brush.lessThan(v.x), () => {
            const st = strata(p);
            const rate = max(select(v.w.greaterThan(127), float(110), rateOf(st.id)).mul(E.power), E.drill.mul(255));
            v.x.assign(max(brush, v.x.sub(rate)).add(0.5).floor());
            If(v.x.lessThan(1), () => { v.w.assign(0); });
          });
        }).Else(() => {
          const solid = float(255).sub(brush).floor();
          If(solid.greaterThan(v.x), () => {
            v.x.assign(solid); v.w.assign(255); v.y.assign(E.tint); v.z.assign(min(v.z, float(255).sub(solid)));
          });
        });
      });
      scratch.element(instanceIndex).assign(pack(v));
    })().compute(CH * CH * CH).setName('editA');
    this.kEditB = Fn(() => {
      const i = int(instanceIndex);
      const c = ivec3(E.origin).add(ivec3(i.bitAnd(int(31)), i.shiftRight(int(5)).bitAnd(int(31)), i.shiftRight(int(10)).bitAnd(int(31))));
      If(c.x.greaterThanEqual(int(0)).and(c.y.greaterThanEqual(int(0))).and(c.z.greaterThanEqual(int(0))).and(c.x.lessThan(int(NX))).and(c.y.lessThan(int(NY))).and(c.z.lessThan(int(NZ))), () => {
        textureStore(volTex, uvec3(c), unpack(scratch.element(instanceIndex)).div(255));
      });
    })().compute(CH * CH * CH).setName('editB');

    // ---------------------------------------------------------- slump and water
    const S = this.S = { origin: uniform(new THREE.Vector3()), dir: uniform(new THREE.Vector3(0, -1, 0)), frame: uniform(0), theta: uniform(84) };
    const simScratch = instancedArray(SN * SN * SN, 'uint').setName('simScratch');
    this.stats = instancedArray(4, 'uint').toAtomic().setName('simStats');
    const stats = this.stats;
    const softAt = (p, a) => select(a.greaterThan(127), float(2), strata(p).softness);
    const cellHash = (c) => hash(uint(c.x).add(uint(c.y).mul(uint(517))).add(uint(c.z).mul(uint(263243))).add(uint(S.frame).mul(uint(7919))));
    const lat = [ivec3(1, 0, 0), ivec3(-1, 0, 0), ivec3(0, 0, 1), ivec3(0, 0, -1)];
    const THETA = S.theta;
    this.kSimA = Fn(() => {
      const i = int(instanceIndex);
      const l = ivec3(i.bitAnd(int(63)), i.shiftRight(int(6)).bitAnd(int(63)), i.shiftRight(int(12)).bitAnd(int(63))).toVar();
      const c = ivec3(S.origin).add(l).toVar();
      const me = ld(c).toVar(), out = vec4(me).toVar();
      const live = (q, cc) => q.x.greaterThan(int(0)).and(q.x.lessThan(int(SN - 1))).and(q.y.greaterThan(int(0))).and(q.y.lessThan(int(SN - 1))).and(q.z.greaterThan(int(0))).and(q.z.lessThan(int(SN - 1))).and(inWorld(cc));
      If(live(l, c), () => {
        const p = cellPos(c).toVar();
        const D = ivec3(S.dir).toVar();
        const nF = ld(c.add(D)).toVar(), nB = ld(c.sub(D)).toVar();
        const okF = select(live(l.add(D), c.add(D)), float(1), float(0)), okB = select(live(l.sub(D), c.sub(D)), float(1), float(0));
        const outS = float(0).toVar(), inS = float(0).toVar(), outW = float(0).toVar(), inW = float(0).toVar(), tintIn = float(0).toVar();
        const sideSolid = float(0).toVar();
        // hard ground that has been bitten into does not soak up rubble: it would turn the rubble to stone, or the stone to rubble
        const takes = (v, q) => select(v.w.greaterThan(127).or(v.x.lessThan(48)).or(strata(q).softness.greaterThan(0.5)), float(1), float(0));
        const accF = takes(nF, p.add(vec3(D).mul(CELL))).toVar(), accC = takes(me, p).toVar();
        If(D.y.lessThan(int(0)), () => {
          // falling. nF is below, nB above
          const cntC = float(0).toVar(), cntU = float(0).toVar();
          for (const o of lat) { cntC.addAssign(select(ld(c.add(o)).x.greaterThan(128), float(1), float(0))); cntU.addAssign(select(ld(c.add(o).add(ivec3(0, 1, 0))).x.greaterThan(128), float(1), float(0))); }
          sideSolid.assign(cntC);
          const softC = softAt(p, me.w).toVar(), softU = softAt(p.add(vec3(0, CELL, 0)), nB.w).toVar();
          const canC = me.x.greaterThan(0).and(softC.greaterThan(1.5).or(softC.greaterThan(0.5).and(me.x.greaterThan(150)).and(nF.x.lessThan(48)).and(cntC.lessThan(3.5)).and(cellHash(c).lessThan(0.3))));
          const canU = nB.x.greaterThan(0).and(softU.greaterThan(1.5).or(softU.greaterThan(0.5).and(nB.x.greaterThan(150)).and(me.x.lessThan(48)).and(cntU.lessThan(3.5)).and(cellHash(c.add(ivec3(0, 1, 0))).lessThan(0.3))));
          const spF = float(255).sub(nF.x), spC = float(255).sub(me.x);
          outS.assign(select(canC.and(spF.greaterThanEqual(6)), min(me.x, spF), float(0)).mul(okF).mul(accF));
          inS.assign(select(canU.and(spC.greaterThanEqual(6)), min(nB.x, spC), float(0)).mul(okB).mul(accC));
          tintIn.assign(select(nB.w.greaterThan(127), nB.y, select(softU.greaterThan(1.5), float(235), float(40))));
          outW.assign(min(me.z, max(spF.sub(nF.z), 0)).mul(okF));
          inW.assign(min(nB.z, max(spC.sub(me.z), 0)).mul(okB));
        }).Else(() => {
          // spreading sideways: only what is resting on something, and only down a slope steeper than the angle of repose
          const under = ld(c.add(ivec3(0, -1, 0))).toVar(), underB = ld(c.sub(D).add(ivec3(0, -1, 0))).toVar();
          const softC = softAt(p, me.w), softB = softAt(p.sub(vec3(D).mul(CELL)), nB.w).toVar();
          const spF = float(255).sub(nF.x), spC = float(255).sub(me.x);
          outS.assign(select(softC.greaterThan(1.5).and(under.x.greaterThan(200)), clamp(me.x.sub(nF.x).sub(THETA).mul(0.5).floor(), 0, spF), float(0)).mul(okF).mul(accF));
          inS.assign(select(softB.greaterThan(1.5).and(underB.x.greaterThan(200)), clamp(nB.x.sub(me.x).sub(THETA).mul(0.5).floor(), 0, spC), float(0)).mul(okB).mul(accC));
          tintIn.assign(select(nB.w.greaterThan(127), nB.y, float(235)));
          outW.assign(clamp(me.z.sub(nF.z).mul(0.5).floor(), 0, max(spF.sub(nF.z), 0)).mul(okF));
          inW.assign(clamp(nB.z.sub(me.z).mul(0.5).floor(), 0, max(spC.sub(me.z), 0)).mul(okB));
        });
        const d = me.x.sub(outS).add(inS).toVar();
        If(inS.greaterThan(0), () => { out.w.assign(255); out.y.assign(tintIn); });
        If(d.lessThan(1), () => { out.w.assign(0); out.y.assign(0); });
        const w = min(me.z.sub(outW).add(inW), float(255).sub(d)).toVar();
        // ground water seeps into whatever is open below the water table
        If(D.y.lessThan(int(0)).and(p.y.lessThan(WATER_Y - 0.3)).and(d.lessThan(128)).and(nF.x.greaterThan(128).or(sideSolid.greaterThan(0.5))), () => {
          w.assign(min(w.add(3), float(255).sub(d)));
        });
        out.x.assign(d); out.z.assign(max(w, 0));
        If(out.x.notEqual(me.x).or(out.z.notEqual(me.z)), () => { atomicAdd(stats.element(0), uint(1)); });
      });
      simScratch.element(instanceIndex).assign(pack(out));
    })().compute(SN * SN * SN).setName('simA');
    this.kSimB = Fn(() => {
      const i = int(instanceIndex);
      const c = ivec3(S.origin).add(ivec3(i.bitAnd(int(63)), i.shiftRight(int(6)).bitAnd(int(63)), i.shiftRight(int(12)).bitAnd(int(63))));
      textureStore(volTex, uvec3(c), unpack(simScratch.element(instanceIndex)).div(255));
    })().compute(SN * SN * SN).setName('simB');
    this.sim = { origin: new THREE.Vector3(-1, -1, -1), ttl: 0, phase: 0, lastStat: 0, reading: false, changed: 0, steps: 0, enabled: true };

    // ---------------------------------------------------------- the CPU's window
    const Wn = this.Wn = { origin: uniform(new THREE.Vector3()) };
    this.winBuf = instancedArray(WN * WN * WN, 'uint').setName('window');
    const winBuf = this.winBuf;
    this.kWin = Fn(() => {
      const i = int(instanceIndex);
      const c = ivec3(Wn.origin).add(ivec3(i.mod(int(WN)), i.div(int(WN)).mod(int(WN)), i.div(int(WN * WN)))).toVar();
      const v = ld(c).toVar();
      const id = select(v.w.greaterThan(127), float(7), strata(cellPos(c)).id);
      winBuf.element(instanceIndex).assign(uint(v.x).bitOr(uint(id).shiftLeft(uint(8))).bitOr(uint(v.z).shiftLeft(uint(16))).bitOr(uint(v.w).shiftLeft(uint(24))));
    })().compute(WN * WN * WN).setName('window');
    this.win = { o: [0, 0, 0], d: new Uint8Array(WN ** 3), m: new Uint8Array(WN ** 3), w: new Uint8Array(WN ** 3), ready: false, pending: null, lastReq: -99, serial: 0 };
    this.editSerial = 0; this.editLog = [];
  }

  async generate(progress) {
    const r = this.renderer, dev = r.backend.device;
    for (let s = 0; s < NY / 16; s++) {
      this._slabY.value = s * 16;
      r.compute(this.kGen);
      await dev.queue.onSubmittedWorkDone();
      progress && progress((s + 1) / (NY / 16));
    }
  }

  // ---------------------------------------------------------------- edits
  // op: { mode: 0 dig | 1 fill, a, b (Vector3), r, drill, power, tint }. Returns cubic metres moved (within the CPU's window).
  edit(op) {
    const r = this.renderer, E = this.E, pad = op.r + CELL * 2.2;
    const lo = [Math.min(op.a.x, op.b.x) - pad, Math.min(op.a.y, op.b.y) - pad, Math.min(op.a.z, op.b.z) - pad];
    const hi = [Math.max(op.a.x, op.b.x) + pad, Math.max(op.a.y, op.b.y) + pad, Math.max(op.a.z, op.b.z) + pad];
    const c0 = [Math.max(0, Math.floor((lo[0] - OX) / CELL)), Math.max(0, Math.floor((lo[1] - OY) / CELL)), Math.max(0, Math.floor((lo[2] - OZ) / CELL))];
    const c1 = [Math.min(NX - 1, Math.ceil((hi[0] - OX) / CELL)), Math.min(NY - 1, Math.ceil((hi[1] - OY) / CELL)), Math.min(NZ - 1, Math.ceil((hi[2] - OZ) / CELL))];
    if (c1[0] < c0[0] || c1[1] < c0[1] || c1[2] < c0[2]) return 0;
    E.a.value.copy(op.a); E.b.value.copy(op.b); E.r.value = op.r; E.mode.value = op.mode; E.drill.value = op.drill ? 1 : 0;
    E.power.value = op.power ?? 1; E.tint.value = op.tint ?? 40;
    for (let z = c0[2]; z <= c1[2]; z += CH) for (let y = c0[1]; y <= c1[1]; y += CH) for (let x = c0[0]; x <= c1[0]; x += CH) {
      E.origin.value.set(x, y, z);
      r.compute(this.kEditA); r.compute(this.kEditB);
    }
    this.onDirty(c0, c1);
    const moved = this._mirror(op);
    this.editLog.push({ serial: ++this.editSerial, op: { ...op, a: op.a.clone(), b: op.b.clone() } });
    if (this.editLog.length > 40) this.editLog.shift();
    this.wake(40);
    return moved;
  }

  // the same brush on the CPU's copy
  _mirror(op, dry = false) {
    const W = this.win; if (!W.ready) return 0;
    const pad = op.r + CELL * 2.2, o = W.o;
    const x0 = Math.max(0, Math.floor((Math.min(op.a.x, op.b.x) - pad - OX) / CELL) - o[0]), x1 = Math.min(WN - 1, Math.ceil((Math.max(op.a.x, op.b.x) + pad - OX) / CELL) - o[0]);
    const y0 = Math.max(0, Math.floor((Math.min(op.a.y, op.b.y) - pad - OY) / CELL) - o[1]), y1 = Math.min(WN - 1, Math.ceil((Math.max(op.a.y, op.b.y) + pad - OY) / CELL) - o[1]);
    const z0 = Math.max(0, Math.floor((Math.min(op.a.z, op.b.z) - pad - OZ) / CELL) - o[2]), z1 = Math.min(WN - 1, Math.ceil((Math.max(op.a.z, op.b.z) + pad - OZ) / CELL) - o[2]);
    const bax = op.b.x - op.a.x, bay = op.b.y - op.a.y, baz = op.b.z - op.a.z, bb = Math.max(1e-5, bax * bax + bay * bay + baz * baz);
    let moved = 0; const power = op.power ?? 1; this.lastMat = this.lastMat || new Float32Array(8); if (!dry) this.lastMat.fill(0);
    for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const cx = x + o[0], cy = y + o[1], cz = z + o[2];
      if (cx < 2 || cx > NX - 3 || cz < 2 || cz > NZ - 3 || cy < 3 || cy > NY - 4) continue;
      const px = OX + cx * CELL - op.a.x, py = OY + cy * CELL - op.a.y, pz = OZ + cz * CELL - op.a.z;
      const t = Math.min(1, Math.max(0, (px * bax + py * bay + pz * baz) / bb));
      const dist = Math.hypot(px - bax * t, py - bay * t, pz - baz * t) - op.r;
      const brush = Math.min(1, Math.max(0, dist / (2 * CELL) + 0.5)) * 255;
      const k = x + y * WN + z * WN * WN, d = W.d[k];
      if (op.mode < 0.5) {
        if (brush < d) {
          const rate = Math.max(DIG_RATE[W.m[k]] * power, op.drill ? 255 : 0);
          const nd = Math.floor(Math.max(brush, d - rate) + 0.5);
          moved += d - nd; if (!dry) { this.lastMat[W.m[k]] += d - nd; W.d[k] = nd; }
        }
      } else {
        const solid = Math.floor(255 - brush);
        if (solid > d) { moved += solid - d; if (!dry) { W.d[k] = solid; W.m[k] = 7; W.w[k] = Math.min(W.w[k], 255 - solid); } }
      }
    }
    return moved / 255 * CELL ** 3;
  }
  dryRun(op) { return this._mirror(op, true); }

  wake(n) { this.sim.ttl = Math.max(this.sim.ttl, n); }

  // ---------------------------------------------------------------- every frame
  update(pos) {
    this.frame++;
    const r = this.renderer;
    // --- the sim block follows the player in whole chunks
    const S = this.sim;
    const sx = Math.min(CNX - 2, Math.max(0, Math.round((pos.x - OX) / CELL / CH) - 1)) * CH;
    const sy = Math.min(CNY - 2, Math.max(0, Math.round((pos.y - OY) / CELL / CH) - 1)) * CH;
    const sz = Math.min(CNZ - 2, Math.max(0, Math.round((pos.z - OZ) / CELL / CH) - 1)) * CH;
    if (sx !== S.origin.x || sy !== S.origin.y || sz !== S.origin.z) { S.origin.set(sx, sy, sz); this.wake(20); }
    if (S.enabled && S.ttl > 0) {
      S.ttl--; S.steps++;
      const ph = S.phase++ % 16;
      const dir = ph % 2 === 0 ? [0, -1, 0] : [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [1, 0, 1], [-1, 0, -1], [1, 0, -1], [-1, 0, 1]][(ph - 1) / 2];
      this.S.origin.value.copy(S.origin); this.S.dir.value.set(dir[0], dir[1], dir[2]); this.S.frame.value = this.frame;
      this.S.theta.value = ph > 8 ? 112 : 84;
      r.compute(this.kSimA); r.compute(this.kSimB);
      this.onDirty([sx, sy, sz], [sx + SN - 1, sy + SN - 1, sz + SN - 1], true);
      if (!S.reading && this.frame - S.lastStat >= 5) {
        S.reading = true; S.lastStat = this.frame;
        r.getArrayBufferAsync(this.stats.value).then((buf) => {
          const n = new Uint32Array(buf)[0];
          if (n !== S.changed) { S.delta = (n - S.changed) >>> 0; S.changed = n; this.wake(26); } else S.delta = 0;
          S.reading = false;
        }).catch(() => { S.reading = false; });
      }
    }
    // --- the window
    const W = this.win;
    if (!W.pending && (this.frame - W.lastReq >= 3 || !W.ready)) this.requestWindow(pos);
  }

  requestWindow(pos) {
    const W = this.win, r = this.renderer;
    const snap = (v, o, n) => Math.min(n - WN, Math.max(0, Math.round(((v - o) / CELL - WN / 2) / 4) * 4));
    const o = [snap(pos.x, OX, NX), snap(pos.y, OY, NY), snap(pos.z, OZ, NZ)];
    this.Wn.origin.value.set(o[0], o[1], o[2]);
    r.compute(this.kWin);
    const serial = this.editSerial;
    W.lastReq = this.frame;
    W.pending = r.getArrayBufferAsync(this.winBuf.value).then((buf) => {
      const u = new Uint32Array(buf), n = WN ** 3;
      for (let i = 0; i < n; i++) { const v = u[i]; W.d[i] = v & 255; W.m[i] = (v >>> 8) & 255; W.w[i] = (v >>> 16) & 255; }
      W.o = o; W.ready = true; W.pending = null;
      for (const e of this.editLog) if (e.serial > serial) this._mirror(e.op);
    }).catch(() => { W.pending = null; });
    return W.pending;
  }
  async refresh(pos) { if (this.win.pending) await this.win.pending; await this.requestWindow(pos); }

  // ---------------------------------------------------------------- CPU queries (0..1, 0.5 is the surface)
  _tri(arr, x, y, z, fallback) {
    const W = this.win, fx = (x - OX) / CELL - W.o[0], fy = (y - OY) / CELL - W.o[1], fz = (z - OZ) / CELL - W.o[2];
    if (!W.ready || fx < 0 || fy < 0 || fz < 0 || fx >= WN - 1 || fy >= WN - 1 || fz >= WN - 1) return fallback;
    const i = fx | 0, j = fy | 0, k = fz | 0, u = fx - i, v = fy - j, w = fz - k, o = i + j * WN + k * WN * WN, Y = WN, Z = WN * WN;
    const a = arr[o] + (arr[o + 1] - arr[o]) * u, b = arr[o + Y] + (arr[o + Y + 1] - arr[o + Y]) * u;
    const c = arr[o + Z] + (arr[o + Z + 1] - arr[o + Z]) * u, d = arr[o + Y + Z] + (arr[o + Y + Z + 1] - arr[o + Y + Z]) * u;
    const e = a + (b - a) * v, f = c + (d - c) * v;
    return (e + (f - e) * w) / 255;
  }
  density(x, y, z) {
    const v = this._tri(this.win.d, x, y, z, -1);
    return v >= 0 ? v : Math.min(1, Math.max(0, (heightAt(x, z) - y) / (2 * CELL) + 0.5));
  }
  water(x, y, z) { const v = this._tri(this.win.w, x, y, z, -1); return v >= 0 ? v : 0; }
  matAt(x, y, z) {
    const W = this.win, i = Math.round((x - OX) / CELL) - W.o[0], j = Math.round((y - OY) / CELL) - W.o[1], k = Math.round((z - OZ) / CELL) - W.o[2];
    if (!W.ready || i < 0 || j < 0 || k < 0 || i >= WN || j >= WN || k >= WN) return 1;
    return W.m[i + j * WN + k * WN * WN];
  }
  gradient(x, y, z, out, e = 0.3) {
    out.set(this.density(x + e, y, z) - this.density(x - e, y, z), this.density(x, y + e, z) - this.density(x, y - e, z), this.density(x, y, z + e) - this.density(x, y, z - e));
    return out;
  }
  // march a ray through the CPU copy; returns the distance to solid, or max
  ray(o, d, max, step = 0.25, thresh = 0.5) {
    for (let t = step; t <= max; t += step) if (this.density(o.x + d.x * t, o.y + d.y * t, o.z + d.z * t) > thresh) return t;
    return max;
  }
}
export { WN, SN, CNX, CNY, CNZ };
