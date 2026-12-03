// Planetfall: what grows on the ground. Grass, calyx trees and stones.
//
// Nothing here is kept. Every blade, tree and stone is a slot in a cell of the terrain quadtree. Each frame
// a compute pass visits every slot in view once: it hashes the slot's place, size and colour from the
// cell's seed, reads the ground's height, normal and cover out of the same chunk textures the terrain is
// drawn from, bends it in the wind and lights it. The vertex shaders then only have to hang a shape on
// the few numbers that pass leaves behind. So the meadow is exactly as steady as the ground, and is the
// same every time you come back to it.
//
// Grass rides the terrain's own leaves and thins with them: in the outer part of each level's range
// three blades in four shrink away while the fourth widens, which is what the next level out draws.
// Trees and stones belong to cells of one fixed level, so they never move when the ground refines;
// trees past a few hundred metres are drawn with a tenth of the triangles.

import * as THREE from 'three/webgpu';
import {
  Fn, If, instancedArray, instanceIndex, positionGeometry, attribute, varyingProperty, frontFacing, textureLoad, texture3D, hash, uniform,
  float, int, ivec2, vec2, vec3, vec4, cross, dot, length, normalize, mix, max, min, floor, clamp, saturate, abs, sin, cos, sqrt, pow, select,
} from 'three/tsl';
import { R, TEX, GRID, FACES, FACE_ANGLE, FACE_ARC, MAX_LEVEL, faceDir } from './planet.js';
import { U, sunLight, skyIrradiance, sunE, cloudShadow, ringShadow, texGrad, PI, sst } from './atmo.js';
import { cellSeed } from './terrain.js';

const ES = 6, STRIDE = ES * 4, GK = 5, TK = 6, RK = 5;   // GK, TK, RK: vec4s worked out per blade, tree and stone                       // vec4s per entry: the chunk's five, then (u0, v0, scale | flags, seed)
const GRASS_MIN = MAX_LEVEL - 2, MAX_GRASS = 128;
const TREE_LEVEL = 13, TREE_SLOTS = 256, TREE_SIDE = 16, MAX_TREES = 420, TREE_RANGE = 3200, TREE_NEAR = 420;
const ROCK_LEVEL = 15, ROCK_SLOTS = 36, ROCK_SIDE = 6, MAX_ROCKS = 256, ROCK_RANGE = 260;

// ---------------------------------------------------------------- shapes
function bladeGeometry() {
  const pos = [[-1, 0], [1, 0], [-0.82, 0.4], [0.82, 0.4], [-0.5, 0.75], [0.5, 0.75], [0, 1]].flatMap(p => [p[0], p[1], 0]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setIndex([0, 1, 3, 0, 3, 2, 2, 3, 5, 2, 5, 4, 4, 5, 6]);
  return g;
}

// a calyx tree: a pale leaning trunk carrying three flat-bottomed parasols, one unit tall
function treeGeometry(SEG = 8, RINGS = 4, SIDES = 5) {
  const pos = [], nrm = [], aux = [], idx = [];
  const bend = (y) => [0.05 * Math.sin(y * 2.6), 0.035 * Math.sin(y * 3.3 + 1)];
  const LV = SEG > 6 ? [0, 0.3, 0.6, 0.8] : [0, 0.8];
  LV.forEach((y, j) => {
    const r = 0.02 * (1 - y * 0.6) + (j === 0 ? 0.01 : 0), [bx, bz] = bend(y);
    for (let i = 0; i < SIDES; i++) { const a = i / SIDES * 2 * Math.PI; pos.push(bx + Math.cos(a) * r, y, bz + Math.sin(a) * r); nrm.push(Math.cos(a), 0.1, Math.sin(a)); aux.push(0, 0.55 + 0.35 * y); }
  });
  for (let j = 0; j < LV.length - 1; j++) for (let i = 0; i < SIDES; i++) { const a = j * SIDES + i, b = j * SIDES + (i + 1) % SIDES, c = a + SIDES, d = b + SIDES; idx.push(a, c, b, b, c, d); }
  const lobe = (cx, cy, cz, rx, ry, kind, ph) => {
    const base = pos.length / 3;
    const [bx, bz] = bend(cy);
    for (let j = 0; j <= RINGS; j++) {
      const v = j / RINGS, phi = v * Math.PI, sy = Math.cos(phi), sr = Math.sin(phi);
      for (let i = 0; i < SEG; i++) {
        const a = (i + (j % 2) * 0.5) / SEG * 2 * Math.PI + ph;
        const lump = 1 + 0.2 * Math.sin(a * 3 + ph * 5 + j) + 0.1 * Math.sin(a * 5 - ph * 3);
        const x = Math.cos(a) * sr * rx * lump, z = Math.sin(a) * sr * rx * lump, y = sy * ry * (sy < 0 ? 0.55 : 1) * (0.9 + 0.2 * Math.sin(a * 2 + ph));
        pos.push(cx + bx + x, cy + y, cz + bz + z);
        const nx = x / (rx * rx), ny = y / (ry * ry) * (sy < 0 ? 2.5 : 1) + 0.6, nz = z / (rx * rx), l = 1 / Math.hypot(nx, ny, nz);
        nrm.push(nx * l, ny * l, nz * l);
        aux.push(kind, 0.42 + 0.58 * Math.pow(1 - v, 0.7));
      }
    }
    for (let j = 0; j < RINGS; j++) for (let i = 0; i < SEG; i++) { const a = base + j * SEG + i, b = base + j * SEG + (i + 1) % SEG, c = a + SEG, d = b + SEG; idx.push(a, c, b, b, c, d); }
  };
  lobe(0.02, 0.74, 0.0, 0.27, 0.17, 2, 0.3);
  lobe(0.2, 0.64, 0.1, 0.2, 0.12, 1, 1.7);
  lobe(-0.17, 0.66, 0.13, 0.19, 0.12, 1, 3.9);
  lobe(-0.04, 0.62, -0.21, 0.18, 0.11, 1, 5.2);
  lobe(0.05, 0.9, -0.03, 0.17, 0.11, 3, 2.6);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nrm), 3));
  g.setAttribute('aux', new THREE.BufferAttribute(new Float32Array(aux), 2));
  g.setIndex(idx);
  return g;
}

function rockGeometry() {
  const SEG = 9, RINGS = 6, pos = [], idx = [];
  const lump = (x, y, z) => 1 + 0.22 * Math.sin(x * 2.3 + y * 1.7 + 0.6) + 0.17 * Math.sin(z * 2.9 - x * 1.3 + 2.1) + 0.12 * Math.sin(y * 4.1 + z * 3.3 + 4.0) + 0.07 * Math.sin(x * 6.7 - y * 5.9 + z * 7.3);
  for (let j = 0; j <= RINGS; j++) for (let i = 0; i < SEG; i++) {
    const phi = j / RINGS * Math.PI, a = (i + (j % 2) * 0.5) / SEG * 2 * Math.PI;
    const x = Math.sin(phi) * Math.cos(a), y = Math.cos(phi), z = Math.sin(phi) * Math.sin(a), k = lump(x, y, z);
    pos.push(x * k, Math.max(y * k * 0.74, -0.3), z * k);
  }
  for (let j = 0; j < RINGS; j++) for (let i = 0; i < SEG; i++) { const a = j * SEG + i, b = j * SEG + (i + 1) % SEG, c = a + SEG, d = b + SEG; idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export class Flora {
  constructor(terrain, renderer) {
    this.terrain = terrain; this.renderer = renderer;
    this.side = uniform(48, 'int');                    // grass blades along one edge of a chunk
    const inst = (n, name) => instancedArray(new Float32Array(n * STRIDE), 'vec4').setName(name);
    this.bufGrass = inst(MAX_GRASS, 'grassCells'); this.bufTree = inst(MAX_TREES, 'treeCells'); this.bufRock = inst(MAX_ROCKS, 'rockCells');
    // what the compute passes work out for each blade, tree and stone, once, for every vertex of it to share
    this.outGrass = instancedArray(MAX_GRASS * 64 * 64 * GK, 'vec4').setName('grassOut');
    this.outTree = instancedArray(MAX_TREES * TREE_SLOTS * TK, 'vec4').setName('treeOut');
    this.outRock = instancedArray(MAX_ROCKS * ROCK_SLOTS * RK, 'vec4').setName('rockOut');
    this.cGrass = this.grassCompute(); this.cTree = this.treeCompute(); this.cRock = this.rockCompute();
    this.grass = new THREE.Mesh(bladeGeometry(), this.grassMaterial());
    this.treeSkip = uniform(0, 'int');                 // the far trees start this many instances in
    this.trees = new THREE.Mesh(treeGeometry(), this.treeMaterial(false));
    this.treesFar = new THREE.Mesh(treeGeometry(5, 2, 4), this.treeMaterial(true));
    this.rocks = new THREE.Mesh(rockGeometry(), this.rockMaterial());
    this.group = new THREE.Group();
    for (const m of [this.grass, this.trees, this.treesFar, this.rocks]) { m.frustumCulled = false; m.count = 0; m.visible = false; m.matrixAutoUpdate = false; this.group.add(m); }
    this.stats = { grass: 0, trees: 0, rocks: 0 };
    this.tmp = [0, 0, 0];
  }

  setDensity(side) { this.side.value = side; }

  // ------------------------------------------------------------------ shaders
  // where slot `slot` of entry `entry` stands, and what the ground is like there
  spot(buf, slotsNode, sideNode) {
    const T = this.terrain;
    const idx = int(instanceIndex).toVar(), entry = idx.div(slotsNode).toVar(), slot = idx.sub(entry.mul(slotsNode)).toVar();
    const X = buf.element(entry.mul(ES).add(5));
    const s0 = slot.add(int(X.w).mul(8191)).toVar();
    const rnd = (k) => hash(s0.add(k * 7001).toUint());
    const cy = slot.div(sideNode), cx = slot.sub(cy.mul(sideNode));
    const f = vec2(float(cx), float(cy)).add(vec2(rnd(1), rnd(2))).div(float(sideNode));
    const sub = X.z.mod(8);                                     // z carries the cell's share of the chunk, plus flags in steps of 8
    const g = X.xy.add(f.mul(sub)).mul(GRID).toVar();
    const { A, B, C, D, dd, dir } = T.chunkNodes(buf, entry, g.x, g.y, ES);
    const layer = int(A.w).toVar();
    const gi = ivec2(clamp(floor(g), 0, GRID - 1)).toVar(), fr = g.sub(vec2(gi)).toVar();
    const H = (i, j) => textureLoad(T.texH, gi.add(ivec2(i, j))).depth(layer).r;
    const h = mix(mix(H(0, 0), H(1, 0), fr.x), mix(H(0, 1), H(1, 1), fr.x), fr.y).toVar();
    const a4 = textureLoad(T.texA, ivec2(g.add(0.5))).depth(layer).toVar();
    const cover = floor(a4.a.mul(255).add(0.5)).toVar();
    const up = normalize(dir).toVar();
    const Tn = normalize(D.xyz.sub(up.mul(dot(D.xyz, up)))).toVar(), Bn = cross(up, Tn).toVar();
    const base = A.xyz.add(dd.mul(R)).add(dir.mul(h)).toVar();
    // the ground's own normal there, read only by whoever asks
    const normal = () => {
      const e = textureLoad(T.texN, ivec2(g.mul(TEX / GRID).add(0.5))).depth(layer).rg.mul(2).sub(1).toVar();
      const nx = e.x.mul(abs(e.x)), ny = e.y.mul(abs(e.y));
      return normalize(Tn.mul(nx).add(Bn.mul(ny)).add(up.mul(sqrt(max(float(1).sub(nx.mul(nx)).sub(ny.mul(ny)), 0.0004))))).toVar();
    };
    return {
      idx, X, C, slot, rnd, h, up, Tn, Bn, normal, base, flags: floor(X.z.div(8)),
      alb: a4.rgb.mul(a4.rgb).toVar(), grassN: floor(cover.div(16)).div(15).toVar(), forestN: cover.mod(16).div(15).toVar(),
    };
  }

  // sun and sky reaching a point `p` (camera-relative) at height h
  light(p, h, up) {
    const pAbs = U.camPos.add(p), hc = max(h, 0), mus = dot(up, U.sunDir);
    const sun = sunLight(hc, mus).mul(sunE).mul(cloudShadow(pAbs, U.camMod32k.add(p), hc)).mul(ringShadow(pAbs)).toVar();
    return { sun, sky: skyIrradiance(mus).toVar(), mus };
  }

  // the air moving over the meadow: a direction that is the same everywhere nearby, and a gust 0..1 that rolls along it
  wind(p, up) {
    const dirW = normalize(cross(up, vec3(0.31, 0.9, 0.3))).toVar();
    const pw = U.camMod1k.add(p);
    const g1 = texture3D(texGrad, pw.div(41).sub(dirW.mul(U.time.mul(0.11)))).level(0).a;
    const g2 = texture3D(texGrad, pw.div(9.5).sub(dirW.mul(U.time.mul(0.23)))).level(0).a;
    return { dirW, gust: g1.mul(0.75).add(g2.mul(0.25)).toVar() };
  }

  // ---- grass
  grassCompute() {
    const side = this.side, slots = side.mul(side), out = this.outGrass;
    return Fn(() => {
      const s = this.spot(this.bufGrass, slots, side);
      const O = (k) => out.element(s.idx.mul(GK).add(k));
      const dist = length(s.base);
      const m = saturate(dist.div(s.C.w).sub(0.66).div(0.27)).toVar();
      const lvl = s.X.x, outer = s.X.y, extra = s.flags;      // 1, 2, 4 by level; 1 if nothing coarser carries grass; 1 for a chunk's second helping
      const keep = s.slot.mod(4).equal(0).and(extra.lessThan(0.5));
      const present = s.rnd(3).lessThan(s.grassN.mul(1.2)).and(s.h.greaterThan(0.3));
      const live = select(present, select(keep, float(1), m.oneMinus()), 0).mul(outer.mul(m).oneMinus()).mul(sst(0.3, 0.9, dist)).toVar();
      O(0).assign(vec4(s.base, 0));
      If(live.greaterThan(0.002), () => {
        const k = float(64).div(float(side));                  // fewer blades are wider blades
        const tall = s.rnd(4), Hb = tall.mul(tall).mul(0.5).add(0.2).mul(s.grassN.mul(0.5).add(0.6)).mul(lvl.pow(0.22)).mul(live);
        const Wb = float(0.017).mul(k).mul(lvl).mul(select(keep, m.add(1), 1)).mul(live.min(1));
        const flower = select(s.rnd(9).lessThan(s.grassN.mul(0.013)).and(lvl.lessThan(3)), float(1), float(0)).toVar();
        // which way it faces and leans
        const th = s.rnd(5).mul(6.2832), sd = s.Tn.mul(cos(th)).add(s.Bn.mul(sin(th))).toVar();
        const viewP = normalize(cross(s.up, s.base));
        const face = normalize(sd.add(viewP.mul(select(dot(sd, viewP).lessThan(0), -0.7, 0.7))));
        const { dirW, gust } = this.wind(s.base, s.up);
        const flutter = sin(U.time.mul(5.1).add(s.rnd(6).mul(40))).mul(0.035);
        const lean = cross(s.up, sd).mul(s.rnd(7).mul(0.5).add(0.12)).add(dirW.mul(gust.sub(0.3).mul(0.95).add(flutter))).toVar();
        // colour: the ground's own, dark at the root, sun through the tips
        const v = s.rnd(8), N = s.normal();
        const lum = dot(s.alb, vec3(0.3, 0.6, 0.1));
        const albR = s.alb.mul(v.mul(0.5).add(0.78)).toVar();
        const petal = select(s.rnd(10).lessThan(0.45), vec3(0.72, 0.12, 0.30), select(s.rnd(10).lessThan(0.8), vec3(0.85, 0.80, 0.66), vec3(0.9, 0.52, 0.08)));
        const albT = mix(mix(s.alb, vec3(1.3, 1.12, 0.5).mul(lum), v.mul(v).mul(0.55)).mul(v.mul(0.5).add(0.78)), petal, flower).toVar();
        const { sun, sky } = this.light(s.base, s.h, s.up);
        const shade = s.forestN.mul(0.5).oneMinus();           // under the trees
        const nT = normalize(N.add(lean.mul(0.5)));
        const lit = (n) => sun.mul(shade).mul(max(dot(n, U.sunDir), 0).mul(0.85).add(0.12)).add(sky.mul(dot(n, s.up).mul(0.5).add(0.5)));
        const through = pow(max(dot(normalize(s.base), U.sunDir), 0), 3).mul(0.9).mul(flower.oneMinus());
        const ao = mix(0.3, 0.6, saturate(lvl.sub(1).div(3)));
        O(0).assign(vec4(s.base, Hb.mul(flower.mul(0.12).add(1))));
        O(1).assign(vec4(face.mul(Wb), flower));
        O(2).assign(vec4(lean, 0));
        O(3).assign(vec4(albR.div(PI).mul(lit(N)).mul(ao), 0));
        O(4).assign(vec4(albT.div(PI).mul(lit(nT)).add(albT.mul(vec3(1.25, 1.2, 0.5)).div(PI).mul(sun).mul(shade).mul(through)), 0));
      });
    })().compute(1);
  }

  grassMaterial() {
    const mat = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide });
    const vCol = varyingProperty('vec3', 'gCol'), out = this.outGrass;
    mat.positionNode = Fn(() => {
      const p = positionGeometry, t = p.y, i = int(instanceIndex).mul(GK);
      const g0 = out.element(i), g1 = out.element(i.add(1)), lean = out.element(i.add(2)).xyz;
      const up = normalize(U.camPos.add(g0.xyz)), flower = g1.w;
      const head = sst(0.5, 0.75, t).mul(flower);
      const rise = t.mul(float(1).sub(t.mul(0.3).mul(min(dot(lean, lean), 1))));
      vCol.assign(mix(out.element(i.add(3)).rgb, out.element(i.add(4)).rgb, mix(t, sst(0.4, 0.75, t), flower)));
      return g0.xyz.add(g1.xyz.mul(p.x.mul(head.mul(1.5).add(1)))).add(up.mul(rise).add(lean.mul(t.mul(t))).mul(g0.w));
    })();
    mat.colorNode = vec4(vCol, 1);
    return mat;
  }

  // ---- trees
  treeCompute() {
    const out = this.outTree;
    return Fn(() => {
      const s = this.spot(this.bufTree, int(TREE_SLOTS), int(TREE_SIDE));
      const O = (k) => out.element(s.idx.mul(TK).add(k));
      const dist = length(s.base);
      const present = s.rnd(3).lessThan(s.forestN.mul(1.05)).and(s.h.greaterThan(1.5));
      const fade = sst(TREE_RANGE, TREE_RANGE * 0.7, dist);
      const big = s.rnd(4), S = big.mul(big).mul(13).add(8.5).mul(select(present, fade, 0)).toVar();
      O(0).assign(vec4(s.base, 0));
      If(S.greaterThan(0.01), () => {
        const th = s.rnd(5).mul(6.2832);
        const ax = s.Tn.mul(cos(th)).add(s.Bn.mul(sin(th)));
        const { dirW, gust } = this.wind(s.base, s.up);
        const v = s.rnd(7);
        const leaf = mix(mix(vec3(0.02, 0.085, 0.04), vec3(0.055, 0.14, 0.035), v), s.alb.mul(1.15), 0.45).mul(1.35);
        const { sun, sky } = this.light(s.base, s.h.add(S.mul(0.7)), s.up);
        O(0).assign(vec4(s.base.sub(s.up.mul(0.6)), S));
        O(1).assign(vec4(ax, s.rnd(6).mul(0.5).add(0.85)));
        O(2).assign(vec4(sun, s.rnd(11)));
        O(3).assign(vec4(sky, pow(max(dot(normalize(s.base), U.sunDir), 0), 4).mul(0.25)));
        O(4).assign(vec4(leaf, select(s.rnd(8).lessThan(0.07), float(1), float(0))));
        O(5).assign(vec4(dirW.mul(gust.sub(0.4).mul(0.028).mul(S)), s.rnd(9)));
      });
    })().compute(1);
  }

  treeMaterial(far) {
    const mat = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide });
    const vCol = varyingProperty('vec3', 'tCol'), vLoc = varyingProperty('vec3', 'tLoc'), vLeaf = varyingProperty('vec2', 'tLeaf'), out = this.outTree;
    mat.positionNode = Fn(() => {
      const p = positionGeometry, nG = attribute('normal', 'vec3'), aux = attribute('aux', 'vec2'), i = (far ? int(instanceIndex).add(this.treeSkip) : int(instanceIndex)).mul(TK);
      const t0 = out.element(i), t1 = out.element(i.add(1)), t2 = out.element(i.add(2)), t3 = out.element(i.add(3)), t4 = out.element(i.add(4)), t5 = out.element(i.add(5));
      const S = t0.w, up = normalize(U.camPos.add(t0.xyz)).toVar(), ax = t1.xyz, az = cross(up, ax).toVar();
      const crown = saturate(aux.x), tip = saturate(aux.x.sub(1.0).mul(0.5));
      const n = normalize(ax.mul(nG.x).add(az.mul(nG.z)).add(up.mul(nG.y)));
      const blossom = select(t5.w.lessThan(0.65), vec3(0.42, 0.13, 0.19), vec3(0.50, 0.33, 0.08));
      const alb = mix(vec3(0.34, 0.29, 0.25), mix(t4.rgb, blossom, t4.w.mul(tip.mul(0.6).add(0.3))), crown);
      const wrap = saturate(dot(n, U.sunDir).add(0.3).div(1.3)), hemi = dot(n, up).mul(0.5).add(0.5);
      vCol.assign(alb.div(PI).mul(t2.rgb.mul(wrap.add(t3.w.mul(crown))).add(t3.rgb.mul(hemi))).mul(aux.y));
      vLoc.assign(p.mul(S).add(vec3(t2.w, t2.w.mul(7.31).fract(), t2.w.mul(13.7).fract()).mul(41)));
      const dist = length(t0.xyz);
      vLeaf.assign(vec2(sst(190, 70, dist), sst(520, 160, dist)).mul(crown));       // how far in the leaves are cut out, and textured
      return t0.xyz.add(ax.mul(p.x).add(az.mul(p.z)).mul(S.mul(mix(1, t1.w, crown)))).add(up.mul(p.y.mul(S))).add(t5.xyz.mul(p.y.mul(p.y)));
    })();
    // the crown is a shell: holes are punched through it by noise up close, and the inside shows darker through them
    const leafN = texture3D(texGrad, vLoc.div(3.4)).level(0).a.add(texture3D(texGrad, vLoc.div(0.9)).level(0).a.sub(0.5).mul(0.35));
    mat.colorNode = vec4(vCol.mul(mix(1, leafN.mul(1.5).add(0.25), vLeaf.y)).mul(select(frontFacing, 1, mix(1, 0.45, vLeaf.x))), 1);
    if (!far) { mat.opacityNode = select(leafN.lessThan(vLeaf.x.mul(0.46)), 0, 1); mat.alphaTest = 0.5; }
    return mat;
  }

  // ---- stones
  rockCompute() {
    const out = this.outRock;
    return Fn(() => {
      const s = this.spot(this.bufRock, int(ROCK_SLOTS), int(ROCK_SIDE));
      const O = (k) => out.element(s.idx.mul(RK).add(k));
      const dist = length(s.base);
      const bare = s.grassN.oneMinus().mul(s.forestN.oneMinus());
      const present = s.rnd(3).lessThan(bare.mul(0.5).add(0.16)).and(s.h.greaterThan(-0.6));
      const big = s.rnd(4), S = big.mul(big).mul(big).mul(1.5).add(0.14).mul(select(present, sst(ROCK_RANGE, ROCK_RANGE * 0.7, dist), 0)).toVar();
      O(0).assign(vec4(s.base, 0));
      If(S.greaterThan(0.001), () => {
        const th = s.rnd(5).mul(6.2832), v = s.rnd(8);
        const stone = mix(mix(vec3(0.40, 0.38, 0.35), vec3(0.25, 0.235, 0.225), v), s.alb, mix(0.2, 0.6, bare)).mul(v.mul(0.3).add(0.85));
        const { sun, sky } = this.light(s.base, s.h, s.up);
        O(0).assign(vec4(s.base, S));
        O(1).assign(vec4(s.Tn.mul(cos(th)).add(s.Bn.mul(sin(th))), s.rnd(6).mul(0.7).add(0.75)));
        O(2).assign(vec4(sun.mul(s.forestN.mul(0.5).oneMinus()), s.rnd(7).mul(0.6).add(0.55)));
        O(3).assign(vec4(sky, s.grassN.mul(0.75)));
        O(4).assign(vec4(stone, 0));
      });
    })().compute(1);
  }

  rockMaterial() {
    const mat = new THREE.MeshBasicNodeMaterial({ fog: false });
    const vCol = varyingProperty('vec3', 'rCol'), out = this.outRock;
    mat.positionNode = Fn(() => {
      const p = positionGeometry, nG = attribute('normal', 'vec3'), i = int(instanceIndex).mul(RK);
      const r0 = out.element(i), r1 = out.element(i.add(1)), r2 = out.element(i.add(2)), r3 = out.element(i.add(3)), r4 = out.element(i.add(4));
      const up = normalize(U.camPos.add(r0.xyz)).toVar(), ax = r1.xyz, az = cross(up, ax).toVar(), sx = r1.w, sy = r2.w;
      const n = normalize(ax.mul(nG.x.div(sx)).add(az.mul(nG.z)).add(up.mul(nG.y.div(sy)))).toVar();
      const topness = saturate(dot(n, up).sub(0.5).mul(3));
      const alb = mix(r4.rgb, vec3(0.085, 0.15, 0.05), topness.mul(r3.w));                // moss where grass would be
      const ao = saturate(p.y.mul(0.8).add(0.7));
      vCol.assign(alb.div(PI).mul(r2.rgb.mul(max(dot(n, U.sunDir), 0)).add(r3.rgb.mul(dot(n, up).mul(0.5).add(0.5)))).mul(ao));
      return r0.xyz.add(ax.mul(p.x.mul(sx)).add(az.mul(p.z)).add(up.mul(p.y.mul(sy).add(0.1))).mul(r0.w));
    })();
    mat.colorNode = vec4(vCol, 1);
    return mat;
  }

  // ------------------------------------------------------------------ which cells to draw
  seen(cx, cy, cz, rad) {
    const P = this.terrain.planes;
    for (let i = 0; i < P.length; i++) if (P[i][0] * cx + P[i][1] * cy + P[i][2] * cz < -rad) return false;
    return true;
  }

  // entries for things that belong to cells of level `anchor`: the cell's own node where the ground is finer than that,
  // a share of a coarser leaf where it is not
  scatter(buf, anchor, max, range, tall, from = 0, start = 0) {
    const T = this.terrain, cam = T.cam, a = buf.value.array, done = new Set(), d = this.tmp;
    let n = start;
    const cell = FACE_ARC / 2 ** anchor;
    for (const leaf of T.leaves) {
      if (n >= max) break;
      if (leaf.level >= anchor) {
        let c = leaf; while (c.level > anchor) c = c.parent;
        if (done.has(c)) continue; done.add(c);
        const cd = c.dist(cam.x, cam.y, cam.z);
        if (c.maxH < -1 || c.state !== 2 || cd > range || cd < from) continue;
        const mid = (c.minH + c.maxH) * 0.5;
        if (!this.seen(c.cx + c.dir[0] * mid - cam.x, c.cy + c.dir[1] * mid - cam.y, c.cz + c.dir[2] * mid - cam.z, c.radius + tall)) continue;
        const o = n++ * STRIDE; T.writeInst(a, o, c);
        a[o + 20] = 0; a[o + 21] = 0; a[o + 22] = 1; a[o + 23] = c.seed;
      } else {
        const sh = anchor - leaf.level; if (sh > 3 || leaf.maxH < -1) continue;
        if (leaf.dist(cam.x, cam.y, cam.z) > range) continue;
        const k = 1 << sh, du = 2 / 2 ** leaf.level, mid = Math.max(0, (leaf.minH + leaf.maxH) * 0.5);
        for (let j = 0; j < k && n < max; j++) for (let i = 0; i < k && n < max; i++) {
          faceDir(leaf.face, -1 + (leaf.ix + (i + 0.5) / k) * du, -1 + (leaf.iy + (j + 0.5) / k) * du, d);
          const x = d[0] * (R + mid) - cam.x, y = d[1] * (R + mid) - cam.y, z = d[2] * (R + mid) - cam.z;
          const rad = cell * 0.75 + (leaf.maxH - leaf.minH) * 0.5 + tall;
          const cd = Math.max(0, Math.hypot(x, y, z) - rad);
          if (cd > range || (cd < from) || !this.seen(x, y, z, rad)) continue;
          const o = n++ * STRIDE; T.writeInst(a, o, leaf);
          a[o + 20] = i / k; a[o + 21] = j / k; a[o + 22] = 1 / k; a[o + 23] = cellSeed(leaf.face, anchor, leaf.ix * k + i, leaf.iy * k + j);
        }
      }
    }
    buf.value.needsUpdate = true;
    return n;
  }

  // call after terrain.update
  update(clear) {
    const T = this.terrain, st = this.stats;
    // grass: the fine leaves themselves, nearest first
    let ng = 0;
    if (clear < 1500) {
      const a = this.bufGrass.value.array;
      for (const n of T.leaves) {
        if (ng >= MAX_GRASS) break;
        if (n.level < GRASS_MIN || !n.visible || n.maxH < 0.3) continue;
        const helpings = n.level === MAX_LEVEL ? 2 : 1;
        for (let hpg = 0; hpg < helpings && ng < MAX_GRASS; hpg++) {
          const o = ng++ * STRIDE; T.writeInst(a, o, n);
          a[o + 20] = 2 ** (MAX_LEVEL - n.level); a[o + 21] = n.level === GRASS_MIN ? 1 : 0; a[o + 22] = 1 + 8 * hpg; a[o + 23] = (n.seed + hpg * 977) % 65536;
        }
      }
      this.bufGrass.value.needsUpdate = true;
    }
    const side = this.side.value, run = [];
    const set = (mesh, c, count) => { mesh.count = count; mesh.visible = count > 0; if (count > 0) { c.count = count; run.push(c); } };
    set(this.grass, this.cGrass, ng * side * side);
    // trees: the near cells first, drawn in full; the rest after them, drawn with a tenth of the triangles
    let nNear = 0, nt = 0;
    if (clear < 9000) { nNear = this.scatter(this.bufTree, TREE_LEVEL, MAX_TREES, TREE_NEAR, 30); nt = this.scatter(this.bufTree, TREE_LEVEL, MAX_TREES, TREE_RANGE, 30, TREE_NEAR, nNear); }
    set(this.trees, this.cTree, nt * TREE_SLOTS);
    this.trees.count = nNear * TREE_SLOTS; this.trees.visible = nNear > 0;
    this.treesFar.count = (nt - nNear) * TREE_SLOTS; this.treesFar.visible = nt > nNear; this.treeSkip.value = nNear * TREE_SLOTS;
    const nr = clear < 1200 ? this.scatter(this.bufRock, ROCK_LEVEL, MAX_ROCKS, ROCK_RANGE, 3) : 0;
    set(this.rocks, this.cRock, nr * ROCK_SLOTS);
    if (run.length) this.renderer.compute(run);
    st.grass = ng; st.trees = nt; st.rocks = nr;
  }
}
