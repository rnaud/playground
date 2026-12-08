// Firebreak: drawing the valley. The land (scorched, cut and glowing from the fire state), a ring of hills
// beyond the map, the sky, a quarter of a million trees that char, drop their needles and fall, and the town.
// Lighting is done by hand in TSL: sun with heightfield shadows from a compute pass, sky and bounce light,
// the fire's own light from the blurred glow map, and haze that goes brown as the smoke builds.
import * as THREE from 'three/webgpu';
import {
  Fn, If, Loop, Break, float, int, uint, vec2, vec3, vec4, ivec2, texture, textureLoad, uniform, select, sin, cos, exp, pow, max, min, mix,
  clamp, smoothstep, dot, normalize, length, abs, floor, fract, hash, positionGeometry, positionWorld, cameraPosition, attribute,
  instanceIndex, instancedArray, varying, storageTexture, textureStore, NodeAccess, fwidth,
} from 'three/tsl';
import { N, CELL, WORLD, F, MAX_TREES, MAX_HOUSES } from './world.js?v=6';

const lin = (hex) => { const c = new THREE.Color(hex); return vec3(c.r, c.g, c.b); };

export const U = {
  sunDir: uniform(new THREE.Vector3(0.4, 0.7, 0.3).normalize()),
  sunColor: uniform(new THREE.Color(1, 0.92, 0.8)),
  sky: uniform(new THREE.Color(0.35, 0.45, 0.6)),
  skyTop: uniform(new THREE.Color(0.2, 0.35, 0.6)),
  horizon: uniform(new THREE.Color(0.75, 0.7, 0.6)),
  bounce: uniform(new THREE.Color(0.25, 0.2, 0.14)),
  fog: uniform(new THREE.Color(0.7, 0.62, 0.5)),
  fogDensity: uniform(0.00022),
  time: uniform(0),
  overlay: uniform(0),
  smoke: uniform(0),                         // 0..1, how much the sky has gone brown
  cursor: uniform(new THREE.Vector4(0, 0, 0, 0)),
};

// tileable noise: r = fbm, g/b = its slopes, a = a coarser fbm
export const noiseTex = (() => {
  const S = 256; let seed = 99;
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const layer = (period) => {
    const g = new Float32Array(period * period); for (let i = 0; i < g.length; i++) g[i] = rnd();
    return (x, y) => {
      const fx = x * period / S, fy = y * period / S, x0 = Math.floor(fx), y0 = Math.floor(fy);
      let tx = fx - x0, ty = fy - y0; tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
      const P = period, a = g[(y0 % P) * P + (x0 % P)], b = g[(y0 % P) * P + ((x0 + 1) % P)], c = g[((y0 + 1) % P) * P + (x0 % P)], d = g[((y0 + 1) % P) * P + ((x0 + 1) % P)];
      return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
    };
  };
  const field = (periods) => {
    const ls = periods.map(layer), f = new Float32Array(S * S); let amp = 1, norm = 0;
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

// albedo of each fuel type in the real view, and in the fire-map view (linear RGB)
const toLin = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const ALB = {
  [F.NONE]: toLin('#8a7d68'), [F.GRASS]: toLin('#a68d52'), [F.SHRUB]: toLin('#6e6a3c'), [F.FOREST]: toLin('#2c3418'),
  [F.HOUSE]: toLin('#6f6a5d'), [F.RIPARIAN]: toLin('#5b6e30'), [F.WATER]: toLin('#2f4a52'), [F.ROAD]: toLin('#5d5850'),
  [F.ROCK]: toLin('#6e665a'), [F.GARDEN]: toLin('#6e7f3a'),
};
const MAPC = {
  [F.NONE]: toLin('#d8cfb8'), [F.GRASS]: toLin('#e3d49a'), [F.SHRUB]: toLin('#b9be7c'), [F.FOREST]: toLin('#6f9a5c'),
  [F.HOUSE]: toLin('#4a4038'), [F.RIPARIAN]: toLin('#8fbf86'), [F.WATER]: toLin('#5aa7c9'), [F.ROAD]: toLin('#a59a88'),
  [F.ROCK]: toLin('#cdc3b2'), [F.GARDEN]: toLin('#a9c98a'),
};

const sunLight = (n, shade) => U.sunColor.mul(max(dot(n, U.sunDir), 0).mul(shade));
const skyLight = (n, ao) => mix(U.bounce, U.sky, n.y.mul(0.5).add(0.5)).mul(ao);
export const haze = (col, world) => {
  const d = length(cameraPosition.sub(world));
  const f = float(1).sub(exp(d.mul(U.fogDensity).negate())).mul(0.95);
  return mix(col, U.fog, f);
};
// fire light from below: the glow map, falling off with height above the ground
const fireLight = (glowTex, w, above) => {
  const g = texture(glowTex, w.div(WORLD)).level(0);
  return vec3(1.0, 0.36, 0.09).mul(g.x.mul(5)).mul(exp(above.div(-40)));
};

export class Land {
  constructor(renderer, sim) {
    this.renderer = renderer; this.sim = sim;
    this.group = new THREE.Group();
    const NN = N * N;
    // albedo and fire-map colours, per cell
    this.albedo = new THREE.DataTexture(new Uint8Array(NN * 4), N, N, THREE.RGBAFormat);
    this.mapCol = new THREE.DataTexture(new Uint8Array(NN * 4), N, N, THREE.RGBAFormat);
    for (const t of [this.albedo, this.mapCol]) { t.magFilter = t.minFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; }
    // height for the shadow pass, half floats
    this.hTex = new THREE.DataTexture(new Uint16Array(NN), N, N, THREE.RedFormat, THREE.HalfFloatType);
    this.hTex.magFilter = this.hTex.minFilter = THREE.LinearFilter;
    // sun shadow + sky occlusion, from a compute pass
    const LN = 256; this.LN = LN;
    this.light = new THREE.StorageTexture(LN, LN);
    this.light.type = THREE.HalfFloatType; this.light.magFilter = this.light.minFilter = THREE.LinearFilter;
    this.cLight = Fn(() => {
      const lx = instanceIndex.mod(uint(LN)), ly = instanceIndex.div(uint(LN));
      const uv = vec2(float(lx).add(0.5), float(ly).add(0.5)).div(LN).toVar();
      const H = (p) => texture(this.hTex, p).level(0).x;
      const h0 = H(uv).toVar();
      const p0 = vec3(uv.x.mul(WORLD), h0.add(2), uv.y.mul(WORLD)).toVar();
      const res = float(1).toVar(), t = float(6).toVar();
      Loop(48, () => {
        const p = p0.add(U.sunDir.mul(t)).toVar();
        const q = p.xz.div(WORLD).toVar();
        If(q.x.lessThan(0).or(q.x.greaterThan(1)).or(q.y.lessThan(0)).or(q.y.greaterThan(1)).or(res.lessThan(0)), () => { Break(); });
        res.assign(min(res, p.y.sub(H(q)).mul(6).div(t)));
        t.addAssign(max(float(6), t.mul(0.09)));
      });
      const occ = float(0).toVar();
      for (let k = 0; k < 8; k++) {
        const a = k * Math.PI / 4 + 0.4, dx = Math.cos(a), dy = Math.sin(a);
        const hor = float(0).toVar();
        for (const r of [10, 26, 60, 130]) hor.assign(max(hor, H(uv.add(vec2(dx * r / WORLD, dy * r / WORLD))).sub(h0).div(r)));
        occ.addAssign(hor.div(hor.mul(hor).add(1).sqrt()));
      }
      textureStore(storageTexture(this.light).setAccess(NodeAccess.WRITE_ONLY), ivec2(int(lx), int(ly)),
        vec4(smoothstep(0, 1, res.clamp(0, 1)), pow(float(1).sub(occ.div(8)).clamp(0, 1), 1.5), 0, 1));
    })().compute(LN * LN).setName('landLight');

    // the land mesh: one vertex per cell
    const pos = new Float32Array(NN * 3), nrm = new Float32Array(NN * 3);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = (j * N + i) * 3; pos[k] = (i + 0.5) * CELL; pos[k + 2] = (j + 0.5) * CELL; }
    const idx = new Uint32Array((N - 1) * (N - 1) * 6); let p = 0;
    for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) {
      const a = j * N + i, b = a + 1, c = a + N, d = c + 1;
      idx[p++] = a; idx[p++] = c; idx[p++] = b; idx[p++] = b; idx[p++] = c; idx[p++] = d;
    }
    const g = this.geometry = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(WORLD / 2, 100, WORLD / 2), WORLD);
    this.mesh = new THREE.Mesh(g, this._landMaterial());
    this.mesh.frustumCulled = false;
    this.group.add(this.mesh);

    this.outer = this._outer();
    this.group.add(this.outer);
    this.sky = this._sky();
    this.group.add(this.sky);
  }

  load(world) {
    const NN = N * N, pos = this.geometry.attributes.position.array;
    for (let k = 0; k < NN; k++) pos[k * 3 + 1] = world.height[k];
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.normal.array.set(world.normals);
    this.geometry.attributes.normal.needsUpdate = true;
    const a = this.albedo.image.data, m = this.mapCol.image.data, h = this.hTex.image.data;
    for (let k = 0; k < NN; k++) {
      const t = world.type[k], c = ALB[t], mc = MAPC[t];
      const j = Math.floor(k / N), i = k % N;
      const v = 0.86 + 0.28 * (((i * 7919 + j * 104729) % 97) / 97) * (t === F.GRASS ? 0.6 : 0.4);
      const moistTint = Math.min(1, world.moist[k] * 1.4);
      const gr = t === F.GRASS ? [c[0] * (1 - 0.35 * moistTint), c[1] * (1 - 0.05 * moistTint), c[2] * (1 - 0.35 * moistTint)] : c;
      a[k * 4] = Math.min(255, gr[0] * v * 255); a[k * 4 + 1] = Math.min(255, gr[1] * v * 255); a[k * 4 + 2] = Math.min(255, gr[2] * v * 255);
      a[k * 4 + 3] = t === F.WATER ? 255 : (t === F.ROAD ? 160 : (t === F.HOUSE ? 120 : 0));
      m[k * 4] = mc[0] * 255; m[k * 4 + 1] = mc[1] * 255; m[k * 4 + 2] = mc[2] * 255; m[k * 4 + 3] = t === F.HOUSE ? 255 : 0;
      h[k] = THREE.DataUtils.toHalfFloat(world.height[k]);
    }
    this.albedo.needsUpdate = this.mapCol.needsUpdate = this.hTex.needsUpdate = true;
    this._loadOuter(world);
    this.lightDirty = true;
  }

  updateLight() { this.renderer.compute(this.cLight); this.lightDirty = false; }

  _landMaterial() {
    const sim = this.sim;
    const mat = new THREE.MeshBasicNodeMaterial({ fog: false });
    mat.colorNode = Fn(() => {
      const w = positionWorld.xz.toVar(), uv = w.div(WORLD).toVar();
      const s = texture(sim.tex, uv).toVar();                 // fuel, fire, ignition/burnt/cut, water
      const al = texture(this.albedo, uv).toVar();
      const lt = texture(this.light, uv).toVar();
      const nA = texture(noiseTex, w.mul(0.0061)).toVar(), nB = texture(noiseTex, vec2(w.x.mul(0.92).sub(w.y.mul(0.39)), w.y.mul(0.92).add(w.x.mul(0.39))).mul(0.047)).toVar();
      const nC = texture(noiseTex, w.mul(0.31)).toVar();
      const n = normalize(attribute('normal', 'vec3').add(vec3(nC.g.sub(0.5), 0, nC.b.sub(0.5)).mul(0.25))).toVar();
      const water = smoothstep(0.5, 0.9, al.a);
      const albedo = al.rgb.mul(nA.r.mul(0.4).add(0.8)).mul(nB.r.mul(0.3).add(0.85)).mul(nC.r.mul(0.25).add(0.88)).toVar();
      // cut lines: raw earth, scored by the blade
      const cut = smoothstep(-0.25, -0.75, s.z).toVar();
      const dirt = mix(lin('#8d6b48'), lin('#6e5236'), nB.r).mul(nC.a.mul(0.3).add(0.85)).mul(sin(w.x.add(w.y).mul(1.6)).mul(0.06).add(1));
      albedo.assign(mix(albedo, dirt, cut));
      // burnt: scorched brown where it was singed, black char, then grey-white ash where it burnt out
      const burnable = smoothstep(0.85, 0.6, al.a).mul(float(1).sub(cut)).mul(float(1).sub(water));
      const scorch = clamp(float(1).sub(s.x).mul(1.4), 0, 1).mul(burnable).mul(smoothstep(0.3, 0.6, s.z)).toVar();
      const ash = mix(lin('#171412'), lin('#6a655e'), smoothstep(0.55, 0.85, nC.r.add(nB.a.mul(0.3))).mul(smoothstep(0.02, 0.0, s.y)).mul(0.65));
      albedo.assign(mix(albedo, mix(lin('#3e2c1c'), ash, smoothstep(0.35, 0.8, scorch)), smoothstep(0.0, 0.3, scorch)));
      // wet: darker, a little cooler
      const wet = clamp(s.w, 0, 1);
      albedo.mulAssign(mix(vec3(1), vec3(0.55, 0.6, 0.68), wet.mul(burnable.add(cut).min(1))));
      // light
      const ao = lt.y;
      const light = sunLight(n, lt.x).add(skyLight(n, ao)).add(fireLight(sim.glow, w, float(0)).mul(0.35)).toVar();
      const col = albedo.mul(light).toVar();
      // water: dark, with a sky sheen
      const V = normalize(cameraPosition.sub(positionWorld));
      const fres = pow(float(1).sub(max(V.y, 0)), 4).mul(0.6).add(0.05);
      col.assign(mix(col, mix(lin('#1d3036').mul(light), U.horizon.mul(0.9), fres), water));
      // fire: hot where it burns, a dull red where it smoulders
      const flick = texture(noiseTex, w.mul(0.05).add(vec2(U.time.mul(0.31), U.time.mul(-0.23)))).r.mul(texture(noiseTex, w.mul(0.13).sub(vec2(U.time.mul(0.5), 0))).r).mul(2.6).add(0.3);
      const f = s.y.toVar();
      const emberGlow = smoothstep(0.003, 0.08, f).mul(smoothstep(0.55, 0.95, scorch)).mul(nC.r.mul(nC.r).mul(1.5));
      // kept well under 1 so the tone curve leaves it orange; the flicker gives the bed its pattern of hot spots
      const fk = flick.min(1.6).mul(0.62);
      const hot = vec3(0.95, 0.17, 0.02).mul(smoothstep(0.02, 0.5, f).mul(fk.mul(0.55).add(0.08))).add(vec3(1.0, 0.42, 0.08).mul(smoothstep(0.6, 1.0, f).mul(fk.mul(fk)).mul(0.45)));
      col.addAssign(hot.add(vec3(0.7, 0.12, 0.02).mul(emberGlow.mul(1.4))));

      // ---- the fire map: plain colours, contour lines, burning in red, burnt in grey, breaks in yellow
      const mc = texture(this.mapCol, uv).toVar();
      const mapLight = max(dot(n, normalize(vec3(-0.4, 0.8, -0.5))), 0).mul(0.45).add(0.62);
      const h = positionWorld.y;
      const cl = (v, wd) => float(1).sub(smoothstep(0, wd, abs(fract(v.sub(0.5)).sub(0.5)).div(fwidth(v).max(1e-5))));
      const contour = max(cl(h.div(10), 0.9).mul(0.3), cl(h.div(50), 1.4).mul(0.6));
      const mapc = mc.rgb.mul(mapLight).mul(float(1).sub(contour.mul(0.35))).toVar();
      const hatch = smoothstep(0.35, 0.5, abs(fract(w.x.add(w.y).mul(0.06)).sub(0.5)));
      mapc.assign(mix(mapc, mix(vec3(0.16, 0.15, 0.15), vec3(0.3, 0.28, 0.27), hatch), smoothstep(0.25, 0.6, scorch)));
      mapc.assign(mix(mapc, vec3(1.0, 0.82, 0.05), cut));
      mapc.assign(mix(mapc, mix(vec3(0.15, 0.45, 0.95), mapc, hatch.mul(0.6)), smoothstep(0.08, 0.4, s.w).mul(float(1).sub(cut))));
      const pulse = sin(U.time.mul(6)).mul(0.2).add(0.8);
      mapc.assign(mix(mapc, mix(vec3(1.4, 0.12, 0.02), vec3(2.2, 1.1, 0.1), smoothstep(0.6, 1.0, f)).mul(pulse), smoothstep(0.005, 0.06, f)));
      mapc.assign(mix(mapc, vec3(0.9, 0.25, 0.1), smoothstep(0.3, 0.9, s.z).mul(smoothstep(0.99, 0.9, s.z)).mul(smoothstep(0.01, 0.0, f)).mul(0.5)));   // about to catch
      mapc.assign(mix(mapc, vec3(0.08, 0.06, 0.06), mc.a));
      const out = mix(haze(col, positionWorld), mapc, U.overlay).toVar();
      // the pointer: a ring
      const cd = length(w.sub(U.cursor.xy));
      const ring = float(1).sub(smoothstep(0.0, U.cursor.z.mul(0.12).add(0.6), abs(cd.sub(U.cursor.z)))).mul(U.cursor.w);
      out.assign(mix(out, vec3(1.0, 0.85, 0.3), ring.mul(0.9)));
      return vec4(out, 1);
    })();
    return mat;
  }

  // hills beyond the map, so the valley sits in country rather than on a table
  _outer() {
    const M = 160, S = WORLD * 5, o = -WORLD * 2;
    const pos = new Float32Array(M * M * 3);
    for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { const k = (j * M + i) * 3; pos[k] = o + S * i / (M - 1); pos[k + 2] = o + S * j / (M - 1); }
    const idx = []; for (let j = 0; j < M - 1; j++) for (let i = 0; i < M - 1; i++) { const a = j * M + i; idx.push(a, a + M, a + 1, a + 1, a + M, a + M + 1); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(M * M * 3), 3));
    g.setIndex(idx);
    this.outerM = M;
    const mat = new THREE.MeshBasicNodeMaterial({ fog: false });
    mat.colorNode = Fn(() => {
      const w = positionWorld.xz;
      const n = normalize(attribute('normal', 'vec3'));
      const nz = texture(noiseTex, w.mul(0.0011)).r, nz2 = texture(noiseTex, w.mul(0.007)).a;
      const alb = mix(mix(lin('#2c3119'), lin('#3f4224'), nz2), lin('#8a7a4c'), smoothstep(0.62, 0.75, nz.add(nz2.mul(0.15))).mul(0.6)).mul(nz2.mul(0.25).add(0.88));
      const col = alb.mul(sunLight(n, float(1)).add(skyLight(n, float(0.9))));
      const mapc = vec3(0.78, 0.74, 0.66).mul(max(dot(n, normalize(vec3(-0.4, 0.8, -0.5))), 0).mul(0.3).add(0.7));
      return vec4(mix(haze(col, positionWorld), mapc, U.overlay.mul(0.85)), 1);
    })();
    const m = new THREE.Mesh(g, mat);
    m.frustumCulled = false; m.renderOrder = -2;
    return m;
  }
  _loadOuter(world) {
    const M = this.outerM, g = this.outer.geometry, pos = g.attributes.position.array, nrm = g.attributes.normal.array;
    const edgeH = (x, z) => {
      const i = Math.min(N - 1, Math.max(0, Math.floor(x / CELL))), j = Math.min(N - 1, Math.max(0, Math.floor(z / CELL)));
      return world.height[j * N + i];
    };
    const s = world.L.seed;
    const hill = (x, z) => {
      let v = 0, a = 1, f = 1 / 900;
      for (let o = 0; o < 5; o++) { v += (Math.sin(x * f * 1.3 + s + o * 1.7) * Math.cos(z * f + s * 0.7 + o * 2.3) * 0.5 + 0.5) * a; a *= 0.5; f *= 2.1; }
      return v;
    };
    for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
      const k = (j * M + i) * 3, x = pos[k], z = pos[k + 2];
      const dx = Math.max(0, -x, x - WORLD), dz = Math.max(0, -z, z - WORLD), d = Math.hypot(dx, dz);
      const inside = d === 0;
      const e = edgeH(x, z), far = 60 + hill(x, z) * 230;
      const t = Math.min(1, d / 900);
      pos[k + 1] = inside ? e - 30 : e + (far - e) * (t * t * (3 - 2 * t)) + Math.sin(x * 0.013) * Math.cos(z * 0.011) * 8 * t;
    }
    for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
      const k = (j * M + i) * 3;
      const l = pos[(j * M + Math.max(0, i - 1)) * 3 + 1], r = pos[(j * M + Math.min(M - 1, i + 1)) * 3 + 1];
      const d = pos[(Math.max(0, j - 1) * M + i) * 3 + 1], u = pos[(Math.min(M - 1, j + 1) * M + i) * 3 + 1];
      const step = 2 * WORLD * 5 / (M - 1);
      const nx = (l - r) / step, nz = (d - u) / step, ln = Math.hypot(nx, 1, nz);
      nrm[k] = nx / ln; nrm[k + 1] = 1 / ln; nrm[k + 2] = nz / ln;
    }
    g.attributes.position.needsUpdate = true; g.attributes.normal.needsUpdate = true;
  }

  _sky() {
    const mat = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.BackSide, depthWrite: false });
    mat.colorNode = Fn(() => {
      const d = normalize(positionWorld.sub(cameraPosition));
      const up = max(d.y, 0);
      const grad = mix(U.horizon, U.skyTop, pow(up, 0.45));
      const s = max(dot(d, U.sunDir), 0);
      const sunc = U.sunColor.mul(pow(s, 8).mul(0.25).add(pow(s, 300).mul(2)).add(smoothstep(0.9993, 0.9996, s).mul(mix(30, 6, U.smoke))));
      const col = grad.add(sunc);
      return vec4(mix(col, U.fog, smoothstep(0.08, -0.02, d.y)), 1);
    })();
    const m = new THREE.Mesh(new THREE.SphereGeometry(30000, 32, 16), mat);
    m.frustumCulled = false; m.renderOrder = -10;
    return m;
  }
}

// ---- trees
function treeGeometry() {
  // normalised: height 1. A four-sided trunk, then two six-sided cones of foliage.
  const P = [], Nn = [], part = [], I = [];
  const ring = (y, r, sides, rot, prt) => {
    const base = P.length / 3;
    for (let k = 0; k < sides; k++) { const a = rot + k / sides * Math.PI * 2; P.push(Math.cos(a) * r, y, Math.sin(a) * r); Nn.push(Math.cos(a), 0.35, Math.sin(a)); part.push(prt); }
    return base;
  };
  const tip = (y, prt) => { P.push(0, y, 0); Nn.push(0, 1, 0); part.push(prt); return P.length / 3 - 1; };
  // trunk
  const t0 = ring(0, 0.03, 4, 0.4, 0), t1 = ring(0.42, 0.018, 4, 0.4, 0);
  for (let k = 0; k < 4; k++) { const a = t0 + k, b = t0 + (k + 1) % 4, c = t1 + k, d = t1 + (k + 1) % 4; I.push(a, c, b, b, c, d); }
  // cones
  const cone = (y0, y1, r, sides, rot) => {
    const b = ring(y0, r, sides, rot, 1), tp = tip(y1, 1);
    for (let k = 0; k < sides; k++) I.push(b + k, tp, b + (k + 1) % sides);
    const c = tip(y0 + 0.02, 1);
    for (let k = 0; k < sides; k++) I.push(b + k, b + (k + 1) % sides, c);
  };
  cone(0.16, 0.74, 0.3, 6, 0);
  cone(0.46, 1.0, 0.21, 6, 0.5);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3));
  g.setAttribute('part', new THREE.Float32BufferAttribute(part, 1));
  g.setIndex(I);
  return g;
}

export class Trees {
  constructor(sim, land) {
    this.data = instancedArray(MAX_TREES, 'vec4').setName('treeData');
    this.sim = sim;
    const mat = new THREE.MeshBasicNodeMaterial({ fog: false });
    const d = this.data.element(instanceIndex);
    const species = floor(d.w.div(4)), scale = d.w.sub(species.mul(4));
    const cell = ivec2(clamp(int(d.x.div(CELL)), int(0), int(N - 1)), clamp(int(d.y.div(CELL)), int(0), int(N - 1)));
    const s = textureLoad(sim.tex, cell).level(0);
    const hid = hash(instanceIndex.add(uint(17)));
    const burned = select(s.z.greaterThan(0.4), float(1).sub(s.x), float(0)).mul(hid.mul(0.3).add(0.85)).min(1);
    const foliage = float(1).sub(smoothstep(0.3, 0.75, burned));
    const fall = smoothstep(0.86, 0.99, burned).mul(select(hid.lessThan(0.5), float(1), float(0)));
    const part = attribute('part', 'float');
    const isCon = species.equal(0), isOak = species.equal(1);
    const H = select(isCon, float(13), select(isOak, float(8.5), float(2.4))).mul(scale);
    const Wd = select(isCon, float(0.62), select(isOak, float(1.45), float(1.5)));
    const yaw = hash(instanceIndex.add(uint(911))).mul(6.283);
    mat.positionNode = Fn(() => {
      const l = positionGeometry.toVar();
      // the crown shrinks to a bare black snag; the trunk thins
      const crownK = mix(float(1), foliage.mul(0.86).add(0.14), part);
      const xz = l.xz.mul(Wd).mul(crownK).mul(mix(float(1), float(0.75), burned.mul(float(1).sub(part)))).toVar();
      const y = l.y.toVar();
      // sway in the wind, more for the tops
      const sway = sin(U.time.mul(1.7).add(hid.mul(40))).mul(0.012).mul(y.mul(y)).mul(foliage);
      const c = cos(yaw), sn = sin(yaw);
      const rx = xz.x.mul(c).sub(xz.y.mul(sn)).add(sway), rz = xz.x.mul(sn).add(xz.y.mul(c));
      // falling: tip the whole tree over about its foot
      const fa = hid.mul(37.1).mul(6.283), fd = vec2(cos(fa), sin(fa));
      const along = rx.mul(fd.x).add(rz.mul(fd.y)), perpX = rx.sub(fd.x.mul(along)), perpZ = rz.sub(fd.y.mul(along));
      const th = fall.mul(1.45), ct = cos(th), st = sin(th);
      const yy = y.mul(H);
      const al2 = along.mul(H).mul(ct).add(yy.mul(st)), y2 = along.mul(H).mul(st).negate().add(yy.mul(ct));
      return vec3(d.x.add(perpX.mul(H)).add(fd.x.mul(al2)), d.z.add(y2), d.y.add(perpZ.mul(H)).add(fd.y.mul(al2)));
    })();
    // colour, worked out per vertex
    const lt = texture(land.light, vec2(d.x, d.y).div(WORLD)).level(0);
    const tone = hash(instanceIndex.add(uint(5))).toVar();
    const green = select(isCon, mix(lin('#1d2a14'), lin('#2c3818'), tone), select(isOak, mix(lin('#34461c'), lin('#4c5a22'), tone), mix(lin('#4a4a22'), lin('#5c5428'), tone)));
    const scorched = mix(lin('#3e1e0c'), lin('#553012'), tone);
    const crownCol = mix(mix(green, scorched, smoothstep(0.02, 0.25, burned)), lin('#0e0c0b'), smoothstep(0.3, 0.6, burned));
    const bark = mix(lin('#3a2c22'), lin('#0d0b0a'), smoothstep(0.1, 0.5, burned));
    const albedo = varying(mix(bark, crownCol, part), 'vTreeAlb');
    const nW = normalize(vec3(attribute('normal', 'vec3').x.mul(cos(yaw)).sub(attribute('normal', 'vec3').z.mul(sin(yaw))), attribute('normal', 'vec3').y, attribute('normal', 'vec3').x.mul(sin(yaw)).add(attribute('normal', 'vec3').z.mul(cos(yaw)))));
    const ao = positionGeometry.y.mul(0.55).add(0.45);
    const lightV = varying(sunLight(nW, lt.x).mul(0.9).add(skyLight(nW, lt.y.mul(ao))).add(U.sunColor.mul(lt.x).mul(0.08)), 'vTreeLight');
    const glowV = varying(fireLight(sim.glow, vec2(d.x, d.y), positionGeometry.y.mul(H).add(4)).mul(0.45), 'vTreeFire');
    const flick = sin(U.time.mul(13).add(hid.mul(70))).mul(0.3).add(sin(U.time.mul(29).add(hid.mul(13))).mul(0.2)).add(0.8);
    const burnV = varying(mix(vec3(0.85, 0.12, 0.02), vec3(1.0, 0.38, 0.06), flick.sub(0.3)).mul(smoothstep(0.05, 0.4, s.y).mul(foliage.add(0.2)).mul(flick).mul(mix(0.25, 0.8, part))), 'vTreeBurn');
    const burnedV = varying(burned, 'vTreeBurned');
    mat.colorNode = Fn(() => {
      const col = albedo.mul(lightV.add(glowV)).add(burnV);
      const mapc = mix(vec3(0.27, 0.42, 0.22), vec3(0.15, 0.14, 0.13), smoothstep(0.3, 0.6, burnedV));
      return vec4(mix(haze(col, positionWorld), mapc, U.overlay.mul(0.9)), 1);
    })();
    this.material = mat;
    this.mesh = new THREE.Mesh(treeGeometry(), mat);
    this.mesh.count = 1; this.mesh.frustumCulled = false;
  }
  load(world, sim, quality = 1) {
    sim.upload(this.data, world.trees);
    this.full = world.treeCount;
    this.mesh.count = Math.max(1, Math.floor(world.treeCount * quality));
  }
}

// ---- houses
function houseGeometry() {
  const P = [], Nn = [], part = [], I = [];
  const quad = (a, b, c, d, n, prt) => { const o = P.length / 3; P.push(...a, ...b, ...c, ...d); for (let k = 0; k < 4; k++) { Nn.push(...n); part.push(prt); } I.push(o, o + 1, o + 2, o, o + 2, o + 3); };
  const tri = (a, b, c, n, prt) => { const o = P.length / 3; P.push(...a, ...b, ...c); for (let k = 0; k < 3; k++) { Nn.push(...n); part.push(prt); } I.push(o, o + 1, o + 2); };
  const w = 4.5, dd = 3.4, h = 3.2, r = 5.6;
  // walls
  quad([-w, 0, dd], [w, 0, dd], [w, h, dd], [-w, h, dd], [0, 0, 1], 0);
  quad([w, 0, -dd], [-w, 0, -dd], [-w, h, -dd], [w, h, -dd], [0, 0, -1], 0);
  quad([w, 0, dd], [w, 0, -dd], [w, h, -dd], [w, h, dd], [1, 0, 0], 0);
  quad([-w, 0, -dd], [-w, 0, dd], [-w, h, dd], [-w, h, -dd], [-1, 0, 0], 0);
  tri([w, h, dd], [w, h, -dd], [w, r, 0], [1, 0, 0], 0);
  tri([-w, h, -dd], [-w, h, dd], [-w, r, 0], [-1, 0, 0], 0);
  // roof, with eaves
  const e = 0.5, ny = 0.86, nz = 0.5;
  quad([-w - e, h - 0.3, dd + e], [w + e, h - 0.3, dd + e], [w + e, r, 0], [-w - e, r, 0], [0, ny, nz], 1);
  quad([w + e, h - 0.3, -dd - e], [-w - e, h - 0.3, -dd - e], [-w - e, r, 0], [w + e, r, 0], [0, ny, -nz], 1);
  // chimney
  quad([2, 3.8, 1], [2.8, 3.8, 1], [2.8, 6.4, 1], [2, 6.4, 1], [0, 0, 1], 2);
  quad([2.8, 3.8, 0.2], [2, 3.8, 0.2], [2, 6.4, 0.2], [2.8, 6.4, 0.2], [0, 0, -1], 2);
  quad([2.8, 3.8, 1], [2.8, 3.8, 0.2], [2.8, 6.4, 0.2], [2.8, 6.4, 1], [1, 0, 0], 2);
  quad([2, 6.4, 1], [2.8, 6.4, 1], [2.8, 6.4, 0.2], [2, 6.4, 0.2], [0, 1, 0], 2);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3));
  g.setAttribute('part', new THREE.Float32BufferAttribute(part, 1));
  g.setIndex(I);
  return g;
}

export class Houses {
  constructor(sim, land) {
    this.data = instancedArray(MAX_HOUSES, 'vec4').setName('houseData');
    this.arr = new Float32Array(MAX_HOUSES * 4);
    const d = this.data.element(instanceIndex);
    const mat = new THREE.MeshBasicNodeMaterial({ fog: false });
    const cell = ivec2(int(d.x.div(CELL)), int(d.y.div(CELL)));
    const s = textureLoad(sim.tex, cell).level(0);
    const burned = select(s.z.greaterThan(0.4), float(1).sub(s.x), float(0));
    const rot = fract(d.w).mul(6.2832), v = floor(d.w).div(16);
    const part = attribute('part', 'float');
    mat.positionNode = Fn(() => {
      const l = positionGeometry.toVar();
      // the roof falls in as the house burns
      const sag = smoothstep(0.35, 0.8, burned);
      const y = select(part.greaterThan(0.5), mix(l.y, l.y.mul(0.35), sag), mix(l.y, l.y.mul(0.6), sag.mul(smoothstep(0.7, 1, burned))));
      const c = cos(rot), sn = sin(rot);
      return vec3(d.x.add(l.x.mul(c).sub(l.z.mul(sn))), d.z.add(y), d.y.add(l.x.mul(sn).add(l.z.mul(c))));
    })();
    const walls = mix(mix(lin('#d8cdb4'), lin('#b9c4c8'), smoothstep(0.3, 0.6, v)), lin('#cf9f7a'), smoothstep(0.7, 0.9, v));
    const roof = mix(lin('#8a3a2a'), lin('#4a4e55'), smoothstep(0.4, 0.6, fract(v.mul(3.7))));
    const alb = mix(mix(walls, roof, part.min(1)), lin('#5a514a'), part.sub(1).max(0));
    const albedo = mix(alb, lin('#121010'), smoothstep(0.1, 0.6, burned));
    const nrm = attribute('normal', 'vec3');
    const nW = vec3(nrm.x.mul(cos(rot)).sub(nrm.z.mul(sin(rot))), nrm.y, nrm.x.mul(sin(rot)).add(nrm.z.mul(cos(rot))));
    const lt = texture(land.light, vec2(d.x, d.y).div(WORLD)).level(0);
    const lightV = varying(sunLight(nW, lt.x).add(skyLight(nW, lt.y)).add(fireLight(sim.glow, vec2(d.x, d.y), positionGeometry.y.add(2))), 'vHouseLight');
    const albV = varying(albedo, 'vHouseAlb');
    const flick = sin(U.time.mul(11).add(d.x)).mul(0.3).add(0.8);
    const burnV = varying(vec3(1.0, 0.35, 0.06).mul(smoothstep(0.05, 0.4, s.y).mul(flick).mul(2.5)), 'vHouseBurn');
    const lostV = varying(burned, 'vHouseLost');
    mat.colorNode = Fn(() => {
      const col = albV.mul(lightV).add(burnV);
      const mapc = select(lostV.greaterThan(0.25), vec3(0.6, 0.08, 0.05), vec3(0.98, 0.96, 0.9));
      return vec4(mix(haze(col, positionWorld), mapc, U.overlay), 1);
    })();
    this.mesh = new THREE.Mesh(houseGeometry(), mat);
    this.mesh.count = 1; this.mesh.frustumCulled = false;
  }
  load(world, sim) {
    this.arr.fill(0);
    world.houses.forEach((h, k) => { this.arr.set([h.x, h.z, h.y - 0.2, Math.floor(h.v * 15.99) + ((h.rot / (Math.PI * 2)) % 1 + 1) % 1 * 0.999], k * 4); });
    sim.upload(this.data, this.arr);
    this.mesh.count = Math.max(1, world.houses.length);
    this.mesh.visible = world.houses.length > 0;
  }
}
