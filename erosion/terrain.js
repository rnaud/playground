// Erosion: the land as a physical model on a drafting table.
//
// One dense grid, displaced in the vertex shader from the published height texture; everything else is
// decided per pixel from the simulation's own fields: bedrock beds (the same strata function the sim
// erodes by), loose sediment and scree, plants, snow, wet banks, the light map. The slab has cut sides
// that show the beds in section, and sits on a sheet of survey paper under a simple sky.
import * as THREE from 'three/webgpu';
import {
  Fn, float, int, vec2, vec3, vec4, texture, uniform, uniformArray, select, sin, exp, pow, max, min, mix, clamp,
  smoothstep, dot, normalize, length, abs, floor, fract, positionGeometry, positionWorld, cameraPosition, screenUV,
  Discard, fwidth, attribute,
} from 'three/tsl';
import { WORLD, BASE, strataWarp, strataBand, strataHard } from './sim.js';

const lin = (hex) => { const c = new THREE.Color(hex); return vec3(c.r, c.g, c.b); };
const h1 = (i) => fract(sin(i.mul(12.9898).add(4.1)).mul(43758.5453));

// ---- light, air and view, shared by every material
export const U = {
  sunDir: uniform(new THREE.Vector3(0.5, 0.6, 0.3).normalize()),
  sunColor: uniform(new THREE.Color(1, 0.95, 0.85)),
  skyZenith: uniform(new THREE.Color(0.2, 0.4, 0.8)),
  skyHorizon: uniform(new THREE.Color(0.8, 0.85, 0.9)),
  ambient: uniform(new THREE.Color(0.3, 0.38, 0.5)),
  ground: uniform(new THREE.Color(0.2, 0.17, 0.13)),
  fogDensity: uniform(0.00016),
  time: uniform(0),
  view: uniform(0),                                       // 0 beauty, 1 depth, 2 speed, 3 sediment, 4 change, 5 hardness
  wipe: uniform(-1),                                      // screen x of the then/now divide; -1 when not wiping
  contours: uniform(0.5),
  brush: uniform(new THREE.Vector4(512, 512, 40, 0)),     // world x, z, radius, visibility
  brushColor: uniform(new THREE.Color(1, 1, 1)),
  ringW: uniform(1.5),
  cloud: uniform(new THREE.Vector4(512, 512, 40, 0)),     // rain cloud: x, z, radius, amount
  rainAll: uniform(0),
};

// tileable noise: fbm value, its gradient (for bumps and ripples), and a second, coarser fbm
export const noiseTex = (() => {
  const S = 256, rnd = (() => { let s = 1234567; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); })();
  const layer = (period) => {
    const g = new Float32Array(period * period); for (let i = 0; i < g.length; i++) g[i] = rnd();
    return (x, y) => {
      const fx = x * period / S, fy = y * period / S, x0 = Math.floor(fx), y0 = Math.floor(fy);
      let tx = fx - x0, ty = fy - y0; tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
      const a = g[(y0 % period) * period + (x0 % period)], b = g[(y0 % period) * period + ((x0 + 1) % period)];
      const c = g[((y0 + 1) % period) * period + (x0 % period)], d = g[((y0 + 1) % period) * period + ((x0 + 1) % period)];
      return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
    };
  };
  const field = (periods) => {
    const ls = periods.map(layer), f = new Float32Array(S * S);
    let amp = 1, norm = 0;
    ls.forEach((l) => { for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) f[y * S + x] += l(x, y) * amp; norm += amp; amp *= 0.55; });
    for (let i = 0; i < f.length; i++) f[i] /= norm;
    return f;
  };
  const a = field([8, 16, 32, 64, 128]), b = field([4, 8, 16, 32]);
  const data = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x, xp = y * S + (x + 1) % S, xm = y * S + (x + S - 1) % S, yp = ((y + 1) % S) * S + x, ym = ((y + S - 1) % S) * S + x;
    data[i * 4] = Math.max(0, Math.min(255, (a[i] - 0.5) * 2.2 * 255 + 128));
    data[i * 4 + 1] = Math.max(0, Math.min(255, (a[xp] - a[xm]) * 900 + 128));
    data[i * 4 + 2] = Math.max(0, Math.min(255, (a[yp] - a[ym]) * 900 + 128));
    data[i * 4 + 3] = Math.max(0, Math.min(255, (b[i] - 0.5) * 2.4 * 255 + 128));
  }
  const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
})();

export const skyColor = (dir, sunDisc = 1) => {
  const up = max(dir.y, 0);
  const grad = mix(U.skyHorizon, U.skyZenith, pow(up, 0.5));
  const s = max(dot(dir, U.sunDir), 0);
  const glow = U.sunColor.mul(pow(s, 10).mul(0.035).add(pow(s, 180).mul(0.5 * sunDisc)).add(smoothstep(0.99955, 0.9997, s).mul(18 * sunDisc)));
  return mix(grad.add(glow), U.skyHorizon, smoothstep(0.0, -0.12, dir.y).mul(0.6));
};
export const haze = (col, world) => {
  const d = length(cameraPosition.sub(world));
  return mix(col, U.skyHorizon, float(1).sub(exp(d.mul(U.fogDensity).negate())).mul(0.92));
};

const PALETTE = ['#b59a7e', '#8a705c', '#c9b79f', '#a3745c', '#7d7872', '#d3c4a6', '#93796a', '#b08e6a'].map((h) => new THREE.Color(h));
const palU = uniformArray(PALETTE);
// colour of the bed at band coordinate t, with thin laminations inside each bed
const bedColor = (t, y, grain) => {
  const i = floor(t), f = smoothstep(0.78, 1.0, fract(t));
  const ca = palU.element(int(h1(i.add(57.3)).mul(7.999))), cb = palU.element(int(h1(i.add(58.3)).mul(7.999)));
  const hard = mix(h1(i), h1(i.add(1)), f);
  const lam = sin(y.mul(2.6).add(grain.mul(5))).mul(0.5).add(0.5);
  return mix(ca, cb, f).mul(mix(1.12, 0.74, hard)).mul(lam.mul(0.16).add(0.9));
};
const ramp = (x) => {       // dark blue, cyan, yellow, red
  const t = clamp(x, 0, 1);
  return mix(mix(vec3(0.03, 0.06, 0.25), vec3(0.0, 0.55, 0.7), smoothstep(0, 0.33, t)), mix(vec3(0.95, 0.85, 0.2), vec3(0.85, 0.1, 0.05), smoothstep(0.66, 1, t)), smoothstep(0.33, 0.66, t));
};

function grid(M, N) {
  const cw = WORLD / N, span = WORLD - cw;
  const pos = new Float32Array(M * M * 3);
  let p = 0;
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { pos[p++] = cw / 2 + span * i / (M - 1); pos[p++] = 0; pos[p++] = cw / 2 + span * j / (M - 1); }
  const idx = new Uint32Array((M - 1) * (M - 1) * 6);
  p = 0;
  for (let j = 0; j < M - 1; j++) for (let i = 0; i < M - 1; i++) {
    const a = j * M + i, b = a + 1, c = a + M, d = c + 1;
    if ((i + j) & 1) { idx[p++] = a; idx[p++] = c; idx[p++] = b; idx[p++] = b; idx[p++] = c; idx[p++] = d; }
    else { idx[p++] = a; idx[p++] = c; idx[p++] = d; idx[p++] = a; idx[p++] = d; idx[p++] = b; }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(WORLD / 2, 60, WORLD / 2), WORLD);
  return g;
}

// four walls around the rim: position.y is 1 at the top edge and 0 at the foot
function skirt(M, N) {
  const cw = WORLD / N, lo = cw / 2, hi = WORLD - cw / 2;
  const pos = [], nrm = [], idx = [];
  const side = (fx, nx, nz) => {
    const base = pos.length / 3;
    for (let i = 0; i < M; i++) {
      const [x, z] = fx(lo + (hi - lo) * i / (M - 1));
      pos.push(x, 1, z, x, 0, z); nrm.push(nx, 0, nz, nx, 0, nz);
      if (i < M - 1) { const a = base + i * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
    }
  };
  side((t) => [t, lo], 0, -1); side((t) => [t, hi], 0, 1); side((t) => [lo, t], -1, 0); side((t) => [hi, t], 1, 0);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('nrm', new THREE.BufferAttribute(new Float32Array(nrm), 3));
  g.setIndex(idx);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(WORLD / 2, 0, WORLD / 2), WORLD);
  return g;
}

export class Terrain {
  constructor(sim, { mesh = 1024 } = {}) {
    const N = sim.N, M = Math.min(N, mesh);
    this.sim = sim;
    this.group = new THREE.Group();
    this.geometry = grid(M, N);
    const skirtGeo = skirt(Math.min(M, 1024), N);

    this.land = new THREE.Mesh(this.geometry, this._landMaterial(sim.T0, sim.T2, sim.TL, false));
    this.then = new THREE.Mesh(this.geometry, this._landMaterial(sim.S0, sim.S2, sim.SL, true));
    this.then.visible = false;
    this.walls = new THREE.Mesh(skirtGeo, this._wallMaterial(sim.T0, false));
    this.wallsThen = new THREE.Mesh(skirtGeo, this._wallMaterial(sim.S0, true));
    this.wallsThen.visible = false;
    this.table = this._table();
    this.sky = this._sky();
    for (const m of [this.land, this.then, this.walls, this.wallsThen]) { m.frustumCulled = false; this.group.add(m); }
    this.group.add(this.table, this.sky);
  }

  _landMaterial(T0, T2, TL, then) {
    const sim = this.sim, N = sim.N, cw = WORLD / N, e = 1 / N;
    const mat = new THREE.MeshBasicNodeMaterial({ fog: false });
    const H = (uv) => { const t = texture(T0, uv); return t.x.add(t.y); };
    mat.positionNode = Fn(() => {
      const t = texture(T0, positionGeometry.xz.div(WORLD)).level(0);
      return vec3(positionGeometry.x, t.x.add(t.y), positionGeometry.z);
    })();

    mat.colorNode = Fn(() => {
      Discard(then ? screenUV.x.greaterThanEqual(U.wipe) : screenUV.x.lessThan(U.wipe));
      const w = positionWorld.xz.toVar();
      const uv = w.div(WORLD).toVar();
      const t0 = texture(T0, uv).toVar();
      const h = t0.x.add(t0.y).toVar(), d = t0.z.toVar(), s = t0.w.toVar();
      const n = normalize(vec3(H(uv.sub(vec2(e, 0))).sub(H(uv.add(vec2(e, 0)))), 2 * cw, H(uv.sub(vec2(0, e))).sub(H(uv.add(vec2(0, e)))))).toVar();
      const bio = texture(T2, uv).toVar();
      const lm = texture(TL, uv).toVar();
      // three scales, each turned a different way so the tile never shows
      const nzA = texture(noiseTex, vec2(w.x.mul(0.8).add(w.y.mul(0.6)), w.y.mul(0.8).sub(w.x.mul(0.6))).mul(0.0043)).toVar();
      const nzB = texture(noiseTex, vec2(w.x.mul(0.92).sub(w.y.mul(0.39)), w.y.mul(0.92).add(w.x.mul(0.39))).mul(0.037)).toVar(), nzC = texture(noiseTex, w.mul(0.37)).toVar();
      const slope = float(1).sub(n.y).toVar();
      const L = U.sunDir;

      // --- bedrock
      const warp = strataWarp(w.x, w.y);
      const yb = h.sub(s).add(nzA.r.sub(0.5).mul(2.5)).toVar();
      const tb = strataBand(yb, warp).toVar();
      const rock = bedColor(tb, yb, nzB.r).mul(nzC.r.mul(0.24).add(0.88)).toVar();

      // --- loose cover: sand where it lies flat, grey scree where it hangs on a slope, pale gravel in the channels
      const cover = smoothstep(0.04, 0.55, s.add(nzB.r.sub(0.5).mul(0.25)));
      const soil = mix(mix(lin('#b9a379'), lin('#a5916c'), nzA.a), lin('#85807a'), smoothstep(0.07, 0.2, slope)).mul(nzC.r.mul(0.34).add(0.83)).mul(nzB.a.mul(0.2).add(0.9));
      const bed = smoothstep(0.02, 0.5, bio.w);
      const albedo = mix(rock, mix(soil, lin('#b9b3a3'), bed.mul(0.6)), cover).toVar();

      // --- plants
      const vegAmt = smoothstep(0.12, 0.62, bio.x.add(nzB.a.sub(0.5).mul(0.3)).add(nzC.r.sub(0.5).mul(0.12))).mul(smoothstep(0.42, 0.2, slope));
      const forest = smoothstep(0.55, 0.95, bio.x.add(nzA.a.sub(0.5).mul(0.6)));
      const vegCol = mix(mix(lin('#8a8d4a'), lin('#5c7a3a'), smoothstep(0.3, 0.9, bio.y)), lin('#33502c'), forest.mul(0.8)).mul(nzC.r.mul(0.35).add(0.82));
      albedo.assign(mix(albedo, vegCol, vegAmt.mul(0.94)));

      // --- snow, wet ground, the bed of lakes and rivers
      const snow = smoothstep(176, 206, h.add(nzA.r.sub(0.5).mul(40))).mul(smoothstep(0.5, 0.22, slope)).mul(smoothstep(0.05, 0.0, d)).toVar();
      albedo.assign(mix(albedo, lin('#f3f5f8'), snow));
      albedo.mulAssign(mix(float(1), float(0.6), bio.z.mul(snow.oneMinus())));
      albedo.mulAssign(exp(vec3(0.42, 0.13, 0.07).mul(d.mul(-0.55))).mul(mix(1.0, 0.72, smoothstep(0.0, 0.6, d))));

      // --- light
      const nb = normalize(n.add(vec3(nzC.g.sub(0.5), 0, nzC.b.sub(0.5)).mul(mix(0.5, 0.15, max(vegAmt, snow))))).toVar();
      const ndl = max(dot(nb, L), 0);
      const cloud = float(1).sub(U.cloud.w.mul(0.32).mul(smoothstep(U.cloud.z.mul(1.25), U.cloud.z.mul(0.5), length(w.sub(U.cloud.xy))))).mul(float(1).sub(U.rainAll.mul(0.14)));
      const light = U.sunColor.mul(ndl.mul(lm.x).mul(cloud)).add(mix(U.ground, U.ambient, nb.y.mul(0.5).add(0.5)).mul(lm.y)).add(U.sunColor.mul(0.035).mul(lm.y));
      const col = albedo.mul(light).toVar();

      // --- survey contours every 10, index contours every 50
      const line = (v, wd) => float(1).sub(smoothstep(0, wd, abs(fract(v.sub(0.5)).sub(0.5)).div(fwidth(v).max(1e-5))));
      const cont = max(line(h.div(10), 1.0).mul(0.55), line(h.div(50), 1.6)).mul(U.contours).mul(smoothstep(0.08, 0.0, d)).mul(smoothstep(0.35, 0.02, fwidth(h.div(10))));
      col.assign(mix(col, col.mul(vec3(0.42, 0.3, 0.24)), cont.mul(0.7)));

      // --- the other ways of looking
      const sh = ndl.mul(lm.x).mul(0.75).add(0.3).mul(lm.y).toVar();
      const grey = vec3(0.6, 0.58, 0.54).mul(sh).toVar();
      const wetMask = smoothstep(0.004, 0.05, d);
      const vDepth = mix(grey, mix(vec3(0.35, 0.75, 0.85), vec3(0.02, 0.1, 0.42), float(1).sub(exp(d.mul(-0.22)))).mul(sh.mul(0.5).add(0.6)), wetMask);
      const hard = strataHard(tb);
      const vHard = mix(vec3(0.93, 0.88, 0.76), vec3(0.2, 0.17, 0.2), hard).mul(sh.add(0.15));
      let vSpeed = grey, vSed = grey, vChange = grey;
      if (!then) {
        const t1 = texture(sim.T1, uv).toVar();
        vSpeed = mix(grey, ramp(length(t1.xy).div(7)).mul(sh.mul(0.4).add(0.7)), wetMask);
        const susp = clamp(t1.z.mul(0.6), 0, 1);
        vSed = mix(mix(grey, vec3(0.86, 0.72, 0.3).mul(sh.add(0.1)), smoothstep(0.1, 4, s)), vec3(0.75, 0.2, 0.05), susp.mul(wetMask));
        const dh = h.sub(H2(sim.S0, uv)).toVar();
        vChange = mix(mix(grey, vec3(0.85, 0.12, 0.08).mul(sh.add(0.25)), smoothstep(0.2, 14, dh.negate())), vec3(0.1, 0.3, 0.9).mul(sh.add(0.25)), smoothstep(0.2, 7, dh));
      }
      const v = U.view;
      const outc = select(v.lessThan(0.5), col, select(v.lessThan(1.5), vDepth, select(v.lessThan(2.5), vSpeed, select(v.lessThan(3.5), vSed, select(v.lessThan(4.5), vChange, vHard))))).toVar();

      // --- brush ring
      const bd = length(w.sub(U.brush.xy));
      const ring = float(1).sub(smoothstep(U.ringW.mul(0.5), U.ringW, abs(bd.sub(U.brush.z)))).add(float(1).sub(smoothstep(U.ringW.mul(0.4), U.ringW.mul(0.8), bd)));
      outc.assign(mix(outc, U.brushColor, ring.clamp(0, 1).mul(U.brush.w).mul(0.85)));

      return vec4(haze(outc, positionWorld), 1);
    })();
    return mat;
  }

  _wallMaterial(T0, then) {
    const mat = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide });
    const top = Fn(() => { const t = texture(T0, positionGeometry.xz.div(WORLD)).level(0); return t.x.add(t.y); });
    mat.positionNode = Fn(() => vec3(positionGeometry.x, mix(float(BASE), top(), positionGeometry.y), positionGeometry.z))();
    mat.colorNode = Fn(() => {
      Discard(then ? screenUV.x.greaterThanEqual(U.wipe) : screenUV.x.lessThan(U.wipe));
      const w = positionWorld.xz, y = positionWorld.y;
      const t0 = texture(T0, w.div(WORLD));
      const hTop = t0.x.add(t0.y), s = t0.w;
      const along = w.x.add(w.y);
      const nz = texture(noiseTex, vec2(along.mul(0.02), y.mul(0.02))).toVar(), nf = texture(noiseTex, vec2(along.mul(0.17), y.mul(0.17))).toVar();
      const yb = y.add(nz.r.sub(0.5).mul(2.5));
      const rock = bedColor(strataBand(yb, strataWarp(w.x, w.y)), yb, nf.r).mul(nf.r.mul(0.2).add(0.9));
      const soil = lin('#b7a47f').mul(nf.r.mul(0.3).add(0.85));
      const albedo = mix(rock, soil, select(y.greaterThan(hTop.sub(s)), float(1), float(0))).toVar();
      const view = U.view;
      const hardCol = mix(vec3(0.93, 0.88, 0.76), vec3(0.2, 0.17, 0.2), strataHard(strataBand(yb, strataWarp(w.x, w.y))));
      albedo.assign(select(view.greaterThan(4.5), hardCol, select(view.greaterThan(0.5), vec3(0.5, 0.48, 0.45), albedo)));
      const nrm = attribute('nrm', 'vec3');
      const ndl = max(dot(nrm, U.sunDir), 0);
      const depth = smoothstep(BASE, BASE + 70, y).mul(0.35).add(0.65);
      const col = albedo.mul(U.sunColor.mul(ndl.mul(0.85)).add(mix(U.ground, U.ambient, 0.55).mul(2.0))).mul(depth);
      return vec4(haze(col, positionWorld), 1);
    })();
    return mat;
  }

  _table() {
    const mat = new THREE.MeshBasicNodeMaterial({ fog: false });
    mat.colorNode = Fn(() => {
      const w = positionWorld.xz;
      const paper = lin('#d6caae').mul(texture(noiseTex, w.mul(0.004)).r.mul(0.1).add(0.95));
      const gl = (sc, wd) => { const g = w.div(sc); const a = abs(fract(g.sub(0.5)).sub(0.5)).div(fwidth(g).max(1e-5)); return float(1).sub(smoothstep(0, wd, min(a.x, a.y))); };
      const fade = exp(length(w.sub(WORLD / 2)).mul(-0.0007));
      const ink = max(gl(64, 1.0).mul(0.22), gl(512, 1.5).mul(0.42)).mul(fade);
      // the slab's own shadow, thrown away from the sun
      const off = U.sunDir.xz.div(max(U.sunDir.y, 0.2)).mul(-85);
      const q = abs(w.sub(WORLD / 2).sub(off)).sub(WORLD / 2);
      const sd = length(max(q, 0)).add(min(max(q.x, q.y), 0));
      const shade = smoothstep(70, -30, sd).mul(0.45).add(smoothstep(260, -60, sd).mul(0.12));
      const light = U.sunColor.mul(max(U.sunDir.y, 0)).add(U.ambient.mul(0.9));
      const col = mix(paper, lin('#5a4634'), ink).mul(light).mul(float(1).sub(shade));
      return vec4(haze(col, positionWorld), 1);
    })();
    const m = new THREE.Mesh(new THREE.PlaneGeometry(40000, 40000).rotateX(-Math.PI / 2), mat);
    m.position.set(WORLD / 2, BASE - 0.5, WORLD / 2);
    m.renderOrder = -5;
    return m;
  }

  _sky() {
    const mat = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.BackSide, depthWrite: false });
    mat.colorNode = Fn(() => vec4(skyColor(normalize(positionWorld.sub(cameraPosition))), 1))();
    const m = new THREE.Mesh(new THREE.SphereGeometry(15000, 32, 16), mat);
    m.frustumCulled = false; m.renderOrder = -10;
    return m;
  }

  setWipe(on) { this.then.visible = this.wallsThen.visible = on; }
}

const H2 = (tex, uv) => { const t = texture(tex, uv); return t.x.add(t.y); };
