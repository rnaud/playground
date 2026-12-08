// Floodgate: the model village. A displaced terrain lit by the sun with real shadows, painted fields and
// lanes, fresh earth where you have dug or heaped, sandbags, silt left by the water and darkened wet ground;
// a water sheet with flow-carried ripples, streaks and foam that turns brown when it leaves the river;
// houses, a church, a mill, bridges and trees as little instanced models; gates, pumps, rain, debris.
import * as THREE from 'three/webgpu';
import {
  Fn, float, int, vec2, vec3, vec4, texture, uniform, select, sin, cos, exp, pow, max, min, mix, clamp,
  smoothstep, dot, normalize, length, abs, fract, floor, reflect, positionGeometry, positionWorld, positionLocal,
  cameraPosition, Discard, instanceIndex, hash, uint, varying, uv, attribute, instancedBufferAttribute,
  transformNormalToView, normalGeometry, normalLocal, fwidth,
} from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { N, DEBRIS } from './sim.js?v=28';
import { WALLS, ROOFS } from './maps.js?v=28';

const lin = (hex) => { const c = new THREE.Color(hex); return vec3(c.r, c.g, c.b); };
export const BASE = -6;             // underside of the board

export const U = {
  sunDir: uniform(new THREE.Vector3(-0.45, 0.75, 0.35).normalize()),
  sunColor: uniform(new THREE.Color(1, 0.95, 0.86)),
  ambient: uniform(new THREE.Color(0.55, 0.62, 0.72)),
  skyTop: uniform(new THREE.Color('#5d8fc4')), skyHorizon: uniform(new THREE.Color('#cfe0ea')),
  storm: uniform(0), flash: uniform(0), time: uniform(0), overlay: uniform(0),
  ring: uniform(new THREE.Vector4(0, 0, 4, 0)), ringColor: uniform(new THREE.Color('#ffffff')),
  wind: uniform(new THREE.Vector2(0.4, 0.15)),
};

// tileable noise: value fbm in r, its gradient in gb, a coarser field in a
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

export const skyColor = (dir) => {
  const up = max(dir.y, 0);
  const grad = mix(U.skyHorizon, U.skyTop, pow(up, 0.6));
  const s = max(dot(dir, U.sunDir), 0);
  return grad.add(U.sunColor.mul(pow(s, 12).mul(0.08).add(pow(s, 300).mul(0.6)))).add(vec3(0.7, 0.75, 0.9).mul(U.flash.mul(0.5)));
};

function grid(M) {
  const span = N - 1;
  const pos = new Float32Array(M * M * 3);
  let p = 0;
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { pos[p++] = 0.5 + span * i / (M - 1); pos[p++] = 0; pos[p++] = 0.5 + span * j / (M - 1); }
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
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(N / 2, 10, N / 2), N);
  return g;
}
function skirt(M) {
  const lo = 0.5, hi = N - 0.5;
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
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(N / 2, 0, N / 2), N);
  return g;
}

export class World {
  constructor(sim, scene) {
    this.sim = sim; this.scene = scene;
    this.group = new THREE.Group(); scene.add(this.group);
    this.paintTex = new THREE.CanvasTexture(document.createElement('canvas'));
    this.geometry = grid(N);
    this.skirtGeo = skirt(N);
    this._lights();
    this.land = new THREE.Mesh(this.geometry, this._landMaterial());
    this.land.castShadow = this.land.receiveShadow = true; this.land.frustumCulled = false;
    this.walls = new THREE.Mesh(this.skirtGeo, this._wallMaterial()); this.walls.frustumCulled = false;
    this.water = new THREE.Mesh(this.geometry, this._waterMaterial()); this.water.frustumCulled = false; this.water.renderOrder = 2;
    this.waterWalls = new THREE.Mesh(this.skirtGeo, this._waterWallMaterial()); this.waterWalls.frustumCulled = false; this.waterWalls.renderOrder = 3;
    this.table = this._table();
    this.sky = this._sky();
    this.rain = this._rain();
    this.debris = this._debris();
    this.group.add(this.land, this.walls, this.water, this.waterWalls, this.table, this.sky, this.rain, this.debris);
    this.props = new THREE.Group(); this.group.add(this.props);
    this.gates = []; this.pumps = [];
    this.ghost = this._ghost(); this.group.add(this.ghost.mesh);
    this.target = this._ghost(true); this.group.add(this.target.mesh);
  }

  _lights() {
    const sun = this.sunLight = new THREE.DirectionalLight(0xffffff, 2.6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const c = sun.shadow.camera; c.left = -240; c.right = 240; c.top = 240; c.bottom = -240; c.near = 10; c.far = 900;
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.25;
    sun.target.position.set(N / 2, 0, N / 2);
    this.hemi = new THREE.HemisphereLight(0xcfe3ff, 0x5b5340, 1.1);
    this.group.add(sun, sun.target, this.hemi);
  }
  setSun(dir, storm) {
    U.sunDir.value.copy(dir);
    this.sunLight.position.set(N / 2 + dir.x * 400, dir.y * 400, N / 2 + dir.z * 400);
    const s = storm;
    this.sunLight.intensity = THREE.MathUtils.lerp(2.7, 0.75, s);
    this.sunLight.color.setRGB(1, THREE.MathUtils.lerp(0.95, 0.93, s), THREE.MathUtils.lerp(0.86, 0.95, s));
    this.hemi.intensity = THREE.MathUtils.lerp(1.45, 1.15, s);
    this.hemi.color.set(s > 0.5 ? 0xa9b6c6 : 0xcfe3ff).lerp(new THREE.Color(0xb7c4d4), s);
    U.sunColor.value.copy(this.sunLight.color).multiplyScalar(this.sunLight.intensity * 0.45);
    U.ambient.value.set(0x9fb2c8).multiplyScalar(THREE.MathUtils.lerp(0.75, 0.62, s));
    U.skyTop.value.set('#5d8fc4').lerp(new THREE.Color('#4a5462'), s);
    U.skyHorizon.value.set('#d7e6ee').lerp(new THREE.Color('#8e98a3'), s);
  }

  // ---------------------------------------------------------------------------------------------- land
  _landMaterial() {
    const sim = this.sim, e = 1 / N;
    const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0 });
    const H = (p) => { const t = texture(sim.T0, p); return t.x.add(t.y); };
    mat.positionNode = Fn(() => {
      const t = texture(sim.T0, positionGeometry.xz.div(N)).level(0);
      return vec3(positionGeometry.x, t.x.add(t.y), positionGeometry.z);
    })();
    const nrmW = Fn(() => {
      const uvw = positionWorld.xz.div(N);
      return normalize(vec3(H(uvw.sub(vec2(e, 0))).sub(H(uvw.add(vec2(e, 0)))), 2, H(uvw.sub(vec2(0, e))).sub(H(uvw.add(vec2(0, e))))));
    });
    mat.normalNode = Fn(() => transformNormalToView(nrmW()))();
    const paint = this.paintTex;
    mat.colorNode = Fn(() => {
      const w = positionWorld.xz.toVar();
      const uvw = w.div(N).toVar();
      const t0 = texture(sim.T0, uvw).toVar(), t2 = texture(sim.T2, uvw).toVar();
      const d = t0.z.toVar(), fresh = t0.w.toVar();
      const n = nrmW().toVar();
      const slope = float(1).sub(n.y).toVar();
      const nzA = texture(noiseTex, w.mul(0.031)).toVar(), nzB = texture(noiseTex, w.mul(0.23)).toVar(), nzC = texture(noiseTex, w.mul(0.9)).toVar();
      const pc = texture(paint, uvw).toVar();
      const alb = pc.rgb.mul(nzB.r.mul(0.16).add(0.92)).toVar();
      // banks and steep ground show earth through the grass
      alb.assign(mix(alb, lin('#8f7656').mul(nzC.r.mul(0.2).add(0.9)), smoothstep(0.25, 0.5, slope).mul(0.7)));
      // fresh earth heaped by the player; darker, clodded ground where they dug
      const earth = mix(lin('#9a7349'), lin('#b48a58'), nzB.r).mul(nzC.r.mul(0.3).add(0.82));
      alb.assign(mix(alb, earth, smoothstep(0.12, 0.45, fresh.add(nzC.r.sub(0.5).mul(0.15)))));
      alb.assign(mix(alb, lin('#6c5238').mul(nzC.r.mul(0.25).add(0.85)), smoothstep(-0.15, -0.5, fresh)));
      // sandbags: rows of pillows
      const bag = t2.z.toVar();
      const bp = fract(w.mul(vec2(1.4, 1.4)).add(vec2(floor(w.y.mul(1.4)).mul(0.5), 0)));
      const pillow = smoothstep(0.0, 0.2, bp.x).mul(smoothstep(1.0, 0.8, bp.x)).mul(smoothstep(0.0, 0.25, bp.y)).mul(smoothstep(1.0, 0.75, bp.y));
      alb.assign(mix(alb, lin('#cdb98a').mul(pillow.mul(0.35).add(0.62)), smoothstep(0.05, 0.25, bag)));
      // riverbed and pond floors
      alb.assign(mix(alb, mix(lin('#6f6b4e'), lin('#5d6247'), nzA.r), smoothstep(0.15, 0.9, d).mul(t2.w.mul(0.6).add(0.4))));
      // silt left by this storm's water, once it has gone
      const silt = smoothstep(0.08, 0.6, t2.y).mul(smoothstep(0.2, 0.02, d));
      alb.assign(mix(alb, lin('#a08d68').mul(nzB.r.mul(0.2).add(0.88)), silt.mul(0.55)));
      // wet ground darkens
      alb.mulAssign(mix(float(1), float(0.58), t2.x.mul(0.85).add(U.storm.mul(0.12)).clamp(0, 1)));
      // passing cloud shadows in a storm
      const cl = texture(noiseTex, w.mul(0.004).add(U.wind.mul(U.time.mul(0.01)))).a;
      alb.mulAssign(mix(float(1), smoothstep(0.25, 0.75, cl).mul(0.35).add(0.65), U.storm));
      // after-action: everything the water reached this storm, hatched
      const hatch = smoothstep(0.35, 0.5, abs(fract(w.x.add(w.y).mul(0.35)).sub(0.5)));
      const reached = smoothstep(0.05, 0.2, t2.y).mul(t2.w.oneMinus());
      alb.assign(mix(alb, mix(lin('#2b6fb0'), lin('#8fc6ec'), hatch), reached.mul(U.overlay).mul(0.75)));
      // pointer ring
      const rd = length(w.sub(U.ring.xy));
      const ring = smoothstep(0.35, 0.0, abs(rd.sub(U.ring.z)).sub(0.15)).mul(U.ring.w);
      alb.assign(mix(alb, U.ringColor, ring.mul(0.85)));
      return vec4(alb, 1);
    })();
    mat.roughnessNode = Fn(() => {
      const t2 = texture(sim.T2, positionWorld.xz.div(N));
      return mix(float(0.95), float(0.45), t2.x.mul(0.8));
    })();
    return mat;
  }

  _wallMaterial() {
    const sim = this.sim;
    const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.95, side: THREE.DoubleSide });
    const top = Fn(() => { const t = texture(sim.T0, positionGeometry.xz.div(N)).level(0); return t.x.add(t.y); });
    mat.positionNode = Fn(() => vec3(positionGeometry.x, mix(float(BASE), top(), positionGeometry.y), positionGeometry.z))();
    mat.normalNode = Fn(() => transformNormalToView(attribute('nrm', 'vec3')))();
    mat.colorNode = Fn(() => {
      const w = positionWorld;
      const t0 = texture(sim.T0, w.xz.div(N));
      const hTop = t0.x.add(t0.y);
      const below = hTop.sub(w.y);
      const along = w.x.add(w.z);
      const nz = texture(noiseTex, vec2(along.mul(0.05), w.y.mul(0.05))).r;
      const band = fract(w.y.mul(0.32).add(nz.mul(0.8)));
      const soil = mix(lin('#7a5a3c'), lin('#8e6b48'), smoothstep(0.3, 0.7, band));
      const rock = mix(lin('#8a8178'), lin('#a29a8c'), smoothstep(0.4, 0.6, band));
      const turf = lin('#5f8a3b');
      const col = mix(mix(turf, soil, smoothstep(0.15, 0.35, below)), rock, smoothstep(3.5, 5.5, below));
      return vec4(col, 1);
    })();
    const m = mat;
    return m;
  }

  _table() {
    const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.7 });
    mat.colorNode = Fn(() => {
      const w = positionWorld.xz;
      const grain = texture(noiseTex, vec2(w.x.mul(0.004), w.y.mul(0.05))).r;
      const plank = fract(w.y.div(46));
      const seam = smoothstep(0.0, 0.01, plank).mul(smoothstep(1.0, 0.99, plank));
      return vec4(mix(lin('#5a3f2b'), lin('#7a573b'), grain).mul(seam.mul(0.3).add(0.7)), 1);
    })();
    const m = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2), mat);
    m.position.set(N / 2, BASE - 0.05, N / 2);
    m.receiveShadow = true;
    return m;
  }

  _sky() {
    const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
    mat.colorNode = Fn(() => vec4(skyColor(normalize(positionWorld.sub(cameraPosition))), 1))();
    const m = new THREE.Mesh(new THREE.SphereGeometry(4000, 32, 16), mat);
    m.frustumCulled = false; m.renderOrder = -10;
    return m;
  }

  // --------------------------------------------------------------------------------------------- water
  _waterMaterial() {
    const sim = this.sim, e = 1 / N;
    const { T0, T1, T2 } = sim;
    const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    mat.positionNode = Fn(() => {
      const t = texture(T0, positionGeometry.xz.div(N)).level(0);
      return vec3(positionGeometry.x, t.x.add(t.y).add(t.z).sub(smoothstep(0.05, 0.0, t.z).mul(0.25)), positionGeometry.z);
    })();
    const S = (p) => { const t = texture(T0, p); return t.x.add(t.y).add(t.z); };
    mat.colorNode = Fn(() => {
      const w = positionWorld.xz.toVar();
      const uvw = w.div(N).toVar();
      const t0 = texture(T0, uvw).toVar();
      const d = t0.z.toVar();
      Discard(d.lessThan(0.015));
      const t1 = texture(T1, uvw).toVar(), t2 = texture(T2, uvw).toVar();
      const vel = t1.xy.toVar(), speed = length(vel).toVar();
      const toCam = cameraPosition.sub(positionWorld);
      const V = normalize(toCam);

      // ripples and streaks carried along the flow: two phases of a flow map, cross-faded
      const ph = U.time.mul(0.6);
      const p0 = fract(ph), p1 = fract(ph.add(0.5));
      const dir = vel.div(max(speed, 1e-4)).toVar();
      const perp = vec2(dir.y.negate(), dir.x);
      const stretch = smoothstep(0.1, 1.2, speed);
      const flow = vel.mul(2.2);
      const frame = (q) => mix(q, vec2(dot(q, perp), dot(q, dir).mul(0.18)), stretch);
      const qA = w.sub(flow.mul(p0)), qB = w.sub(flow.mul(p1)).add(17.3);
      const rA = texture(noiseTex, frame(qA).mul(0.21)).toVar(), rB = texture(noiseTex, frame(qB).mul(0.21)).toVar();
      const wA = abs(p0.mul(2).sub(1)).oneMinus();
      const rip = mix(rB, rA, wA).toVar();
      const breeze = texture(noiseTex, w.mul(0.07).add(U.wind.mul(U.time.mul(0.05)))).gb.sub(0.5)
        .add(texture(noiseTex, w.mul(0.31).sub(U.wind.mul(U.time.mul(0.09)))).gb.sub(0.5));
      const ripAmp = smoothstep(0.05, 1.5, speed).mul(0.6).add(0.05).add(U.storm.mul(0.12));
      const g = vec2(S(uvw.sub(vec2(e, 0))).sub(S(uvw.add(vec2(e, 0)))), S(uvw.sub(vec2(0, e))).sub(S(uvw.add(vec2(0, e))))).div(2).mul(smoothstep(0.02, 0.3, d));
      const Nn = normalize(vec3(g.x.add(rip.g.sub(0.5).mul(ripAmp)).add(breeze.x.mul(0.06)), 1, g.y.add(rip.b.sub(0.5).mul(ripAmp)).add(breeze.y.mul(0.06)))).toVar();
      const NdV = max(dot(Nn, V), 0);

      // body: green-teal river; floodwater on land runs brown with silt
      const flood = t2.w.oneMinus().mul(0.75).add(U.storm.mul(0.25)).add(clamp(t1.z.mul(2), 0, 0.4)).clamp(0, 1);
      const trans = exp(d.mul(-0.55));
      const clear = mix(lin('#1f5a5e'), lin('#5fa79a'), trans);
      const muddy = mix(lin('#6e5a3c'), lin('#a88d62'), trans);
      const body = mix(clear, muddy, flood).mul(U.sunColor.mul(max(U.sunDir.y, 0.1).mul(0.9)).add(U.ambient.mul(0.9))).toVar();

      const F = pow(float(1).sub(NdV), 5).mul(0.8).add(0.04);
      const R = reflect(V.negate(), Nn).toVar(); R.y.assign(abs(R.y));
      const sky = skyColor(normalize(R));
      const Hh = normalize(U.sunDir.add(V));
      const glint = pow(max(dot(Nn, Hh), 0), 500).mul(4).mul(U.storm.oneMinus().mul(0.85).add(0.15));

      // foam: fast water, broken water, the leading edge of a flood, the foot of an overtopped bank
      const fm = mix(rB.r, rA.r, wA);
      const churn = smoothstep(0.3, 2.0, t1.w).mul(smoothstep(0.3, 1.0, speed));
      const rough = smoothstep(0.7, 2.5, speed).max(churn).max(smoothstep(0.12, 0.03, d).mul(smoothstep(0.2, 0.8, speed)));
      const streak = smoothstep(0.66, 0.8, fm).mul(smoothstep(0.5, 2.0, speed)).mul(0.45).mul(smoothstep(0.15, 0.5, d));
      const foam = smoothstep(0.62, 0.32, fm.add(rough.oneMinus().mul(0.55))).mul(rough).max(streak).toVar();
      const foamCol = mix(lin('#e9e4d6'), lin('#d9cdb2'), flood).mul(U.sunColor.mul(max(U.sunDir.y, 0.1)).add(U.ambient.mul(0.95)));

      const edge = smoothstep(0.015, 0.08, d);
      const opacity = mix(float(1).sub(exp(d.mul(-2.2)).mul(0.85)), float(0.97), flood.mul(0.7));
      const col = mix(body, sky, F).add(U.sunColor.mul(glint)).toVar();
      const alpha = max(max(opacity, F), glint.min(1)).toVar();
      col.assign(mix(col, foamCol, foam.mul(0.85)));
      alpha.assign(max(alpha, foam.mul(0.9)).mul(edge));
      // rain rings
      const rr = texture(noiseTex, w.mul(0.9).add(vec2(U.time.mul(3.1), U.time.mul(-2.3)))).r;
      col.addAssign(vec3(smoothstep(0.78, 0.92, rr).mul(U.storm).mul(0.12)));
      col.addAssign(vec3(0.6, 0.65, 0.8).mul(U.flash.mul(0.25)));
      // pointer ring
      const rd = length(w.sub(U.ring.xy));
      const ring = smoothstep(0.35, 0.0, abs(rd.sub(U.ring.z)).sub(0.15)).mul(U.ring.w);
      col.assign(mix(col, U.ringColor, ring.mul(0.8)));
      return vec4(col, max(alpha, ring.mul(0.8)));
    })();
    return mat;
  }

  _waterWallMaterial() {
    const sim = this.sim;
    const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
    mat.positionNode = Fn(() => {
      const t = texture(sim.T0, positionGeometry.xz.div(N)).level(0);
      return vec3(positionGeometry.x, t.x.add(t.y).add(t.z.mul(positionGeometry.y)), positionGeometry.z);
    })();
    mat.colorNode = Fn(() => {
      const t = texture(sim.T0, positionWorld.xz.div(N));
      Discard(t.z.lessThan(0.05));
      const below = t.x.add(t.y).add(t.z).sub(positionWorld.y);
      const col = mix(lin('#4d9a8f'), lin('#173c44'), float(1).sub(exp(below.mul(-0.4)))).mul(U.sunColor.mul(0.6).add(U.ambient));
      return vec4(col, 0.85);
    })();
    return mat;
  }

  // ----------------------------------------------------------------------------------------------- rain
  _rain() {
    const COUNT = 9000;
    this.rainU = { right: uniform(new THREE.Vector3(1, 0, 0)), n: uniform(0) };
    const R = this.rainU, sim = this.sim;
    const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const fi = float(instanceIndex);
    const r1 = hash(instanceIndex), r2 = hash(instanceIndex.add(uint(7919))), r3 = hash(instanceIndex.add(uint(104729)));
    const fall = fract(r3.add(U.time.mul(r1.mul(0.3).add(1.1))));
    const vFall = varying(fall, 'vFall');
    mat.positionNode = Fn(() => {
      const xz = vec2(r1, r2).mul(N + 60).sub(30).toVar();
      const t = texture(sim.T0, xz.div(N).clamp(0, 1)).level(0);
      const ground = max(t.x.add(t.y).add(t.z), float(BASE));
      const top = ground.add(70);
      const y = mix(top, ground, fall);
      const drift = U.wind.mul(float(1).sub(fall).mul(18));
      const scale = select(fi.lessThan(R.n), float(1), float(0));
      return vec3(xz.x.add(drift.x), y, xz.y.add(drift.y)).add(R.right.mul(positionGeometry.x.mul(scale))).add(vec3(U.wind.x.mul(-0.25), 1, U.wind.y.mul(-0.25)).mul(positionGeometry.y.mul(scale)));
    })();
    mat.colorNode = Fn(() => {
      const a = smoothstep(0.0, 0.08, vFall).mul(smoothstep(1.0, 0.92, vFall)).mul(float(1).sub(abs(uv().x.sub(0.5)).mul(2)));
      return vec4(vec3(0.78, 0.84, 0.92).mul(U.ambient.mul(0.9).add(0.35)).add(U.flash.mul(0.6)), a.mul(0.32));
    })();
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 3.4), mat);
    m.count = COUNT; m.frustumCulled = false; m.renderOrder = 6;
    this.rainCount = COUNT;
    return m;
  }

  // --------------------------------------------------------------------------------------------- debris
  _debris() {
    const sim = this.sim;
    const mat = new THREE.MeshBasicNodeMaterial();
    const p = sim.DP.element(instanceIndex), v = sim.DV.element(instanceIndex);
    const kind = v.z;
    const scl = select(kind.lessThan(0.5), vec3(1.9, 0.22, 0.4), select(kind.lessThan(1.5), vec3(0.75, 0.7, 0.75), vec3(0.55, 0.8, 0.55)));
    const rotY = (q, a) => vec3(q.x.mul(cos(a)).sub(q.z.mul(sin(a))), q.y, q.x.mul(sin(a)).add(q.z.mul(cos(a))));
    const vN = varying(rotY(normalGeometry, v.x), 'vDebN');
    mat.positionNode = Fn(() => {
      const alive = select(p.w.greaterThan(0.5), float(1), float(0));
      const bob = sin(v.w.mul(2.3)).mul(0.08);
      const local = rotY(positionGeometry.mul(scl), v.x);
      return vec3(p.x, p.z.add(bob).add(scl.y.mul(0.2)), p.y).add(local).mul(alive).add(vec3(0, -500, 0).mul(alive.oneMinus()));
    })();
    mat.colorNode = Fn(() => {
      const base = select(kind.lessThan(0.5), lin('#7a5636'), select(kind.lessThan(1.5), lin('#b08a55'), lin('#5b4a3a')));
      const lit = max(dot(normalize(vN), U.sunDir), 0).mul(0.6).add(0.45);
      return vec4(base.mul(lit).mul(U.sunColor.mul(0.5).add(U.ambient.mul(0.6))), 1);
    })();
    const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat);
    m.count = DEBRIS; m.frustumCulled = false;
    return m;
  }

  // ------------------------------------------------------------------------------- placement preview ribbon
  _ghost(dashed = false) {
    const MAXP = 1200;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(MAXP * 2 * 3), uvs = new Float32Array(MAXP * 2 * 2);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    const idx = []; for (let i = 0; i < MAXP - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
    geo.setIndex(idx);
    geo.setDrawRange(0, 0);
    const col = uniform(new THREE.Color('#ffffff'));
    const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
    mat.colorNode = Fn(() => {
      const u = uv();
      const edge = smoothstep(0.0, 0.12, u.y).mul(smoothstep(1.0, 0.88, u.y));
      const dash = dashed ? smoothstep(0.45, 0.55, fract(u.x.mul(0.25).sub(U.time.mul(0.8)))) : float(1);
      const stripe = smoothstep(0.4, 0.6, fract(u.x.mul(0.5).add(u.y.mul(0.8)).sub(U.time.mul(0.5))));
      return vec4(col.mul(stripe.mul(0.15).add(0.9)), edge.mul(dashed ? 0.9 : 0.55).mul(dash).add(0.0));
    })();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false; mesh.renderOrder = 8; mesh.visible = false;
    return { mesh, geo, pos, uvs, col, MAXP };
  }
  // pts: [{x, z, y}] centre line; width
  setRibbon(g, pts, width, color) {
    if (!pts || pts.length < 2) { g.geo.setDrawRange(0, 0); g.mesh.visible = false; return; }
    g.mesh.visible = true;
    g.col.value.set(color);
    const n = Math.min(pts.length, g.MAXP);
    let L = 0;
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
      let dx = b.x - a.x, dz = b.z - a.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      if (i > 0) L += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
      const px = -dz * width / 2, pz = dx * width / 2;
      g.pos.set([pts[i].x + px, pts[i].y + 0.25, pts[i].z + pz, pts[i].x - px, pts[i].y + 0.25, pts[i].z - pz], i * 6);
      g.uvs.set([L, 0, L, 1], i * 4);
    }
    g.geo.attributes.position.needsUpdate = true; g.geo.attributes.uv.needsUpdate = true;
    g.geo.setDrawRange(0, (n - 1) * 6);
  }

  // ------------------------------------------------------------------------------------------ the town
  clearProps() {
    for (const c of [...this.props.children]) { this.props.remove(c); c.traverse?.((o) => { if (o.geometry && !o.userData.shared) o.geometry.dispose?.(); }); }
    this.gates = []; this.pumps = []; this.houseMesh = null; this.wheels = [];
  }

  buildTown(W, groundAt) {
    this.clearProps();
    this.paintTex.image = W.paint; this.paintTex.colorSpace = THREE.SRGBColorSpace;
    this.paintTex.wrapS = this.paintTex.wrapT = THREE.ClampToEdgeWrapping;
    this.paintTex.anisotropy = 8; this.paintTex.flipY = false; this.paintTex.needsUpdate = true;

    // houses: one instanced model, walls and roof coloured per instance, flood stains per instance
    const hs = W.houses;
    const body = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    const roofShape = new THREE.Shape(); roofShape.moveTo(-0.56, 0); roofShape.lineTo(0.56, 0); roofShape.lineTo(0, 0.55); roofShape.lineTo(-0.56, 0);
    const roof = new THREE.ExtrudeGeometry(roofShape, { depth: 1.08, bevelEnabled: false }).translate(0, 1, -0.54);
    const chim = new THREE.BoxGeometry(0.12, 0.4, 0.12).translate(0.25, 1.35, 0.2);
    const part = (g, v) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); g.setAttribute('part', new THREE.Float32BufferAttribute(new Array(g.attributes.position.count).fill(v), 1)); return g; };
    const houseGeo = mergeGeometries([part(body, 0), part(roof, 1), part(chim, 2)]);
    const n = hs.length;
    const iWall = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3), iRoof = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
    const iFlood = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2);
    const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.85 });
    const wallC = instancedBufferAttribute(iWall), roofC = instancedBufferAttribute(iRoof), flood = instancedBufferAttribute(iFlood);
    const pt = attribute('part', 'float');
    mat.colorNode = Fn(() => {
      const pg = positionGeometry;
      const facade = abs(normalGeometry.z).greaterThan(0.5).and(pt.lessThan(0.5));
      const side = abs(normalGeometry.x).greaterThan(0.5).and(pt.lessThan(0.5));
      const wx = fract(pg.x.add(0.5).mul(2)), wz = fract(pg.z.add(0.5).mul(2));
      const winF = smoothstep(0.28, 0.3, wx).mul(smoothstep(0.72, 0.7, wx)).mul(smoothstep(0.5, 0.52, pg.y)).mul(smoothstep(0.82, 0.8, pg.y));
      const winS = smoothstep(0.3, 0.32, wz).mul(smoothstep(0.7, 0.68, wz)).mul(smoothstep(0.5, 0.52, pg.y)).mul(smoothstep(0.82, 0.8, pg.y));
      const door = smoothstep(0.12, 0.1, abs(pg.x)).mul(smoothstep(0.42, 0.4, pg.y)).mul(select(normalGeometry.z.greaterThan(0.5), float(1), float(0)));
      const win = select(facade, winF, select(side, winS, float(0)));
      const wall = wallC.mul(texture(noiseTex, positionWorld.xz.mul(0.7).add(pg.y)).r.mul(0.12).add(0.94));
      const roofTiles = roofC.mul(fract(pg.y.mul(9)).mul(0.18).add(0.86));
      const col = select(pt.lessThan(0.5), wall, select(pt.lessThan(1.5), roofTiles, lin('#7c5a48'))).toVar();
      col.assign(mix(col, lin('#26303a'), win.mul(0.85)));
      col.assign(mix(col, lin('#5a3a28'), door));
      // the tide mark of the worst water, and a muddy wash below it
      const below = smoothstep(0.05, -0.05, positionWorld.y.sub(flood.x));
      col.assign(mix(col, col.mul(lin('#8a7354')), below.mul(0.75)));
      col.assign(mix(col, col.mul(0.55), flood.y.mul(0.6)));
      return vec4(col, 1);
    })();
    const mesh = new THREE.InstancedMesh(houseGeo, mat, Math.max(1, n));
    mesh.castShadow = mesh.receiveShadow = true;
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color();
    hs.forEach((h, i) => {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -h.rot);
      m4.compose(new THREE.Vector3(h.x, h.y - 0.25, h.z), q, new THREE.Vector3(h.w, h.h + 0.25, h.d));
      mesh.setMatrixAt(i, m4);
      c.set(WALLS[h.wall % WALLS.length]).convertSRGBToLinear(); iWall.setXYZ(i, c.r, c.g, c.b);
      c.set(ROOFS[h.roof % ROOFS.length]).convertSRGBToLinear(); iRoof.setXYZ(i, c.r, c.g, c.b);
      iFlood.setXY(i, -100, 0);
    });
    houseGeo.setAttribute('iWall', iWall); houseGeo.setAttribute('iRoof', iRoof); houseGeo.setAttribute('iFlood', iFlood);
    mesh.count = n; mesh.visible = n > 0;
    this.props.add(mesh);
    this.houseMesh = mesh; this.iFlood = iFlood;

    // the church gets a tower and spire, the mill a wheel, the hall a cupola
    const stone = new THREE.MeshStandardNodeMaterial({ roughness: 0.9, color: 0xcfc4b0 });
    const slate = new THREE.MeshStandardNodeMaterial({ roughness: 0.7, color: 0x4f5866 });
    const timber = new THREE.MeshStandardNodeMaterial({ roughness: 0.9, color: 0x5a3c26 });
    this.wheels = [];
    for (const h of hs) {
      const cs = Math.cos(-h.rot), sn = Math.sin(-h.rot);
      const place = (o, lx, ly, lz) => { o.position.set(h.x + lx * cs + lz * sn, h.y + ly, h.z - lx * sn + lz * cs); o.rotation.y = -h.rot; o.castShadow = o.receiveShadow = true; this.props.add(o); return o; };
      if (h.kind === 'church') {
        place(new THREE.Mesh(new THREE.BoxGeometry(2.6, h.h * 1.9, 2.6).translate(0, h.h * 0.95, 0), stone), 0, 0, -h.d / 2 - 1.1);
        place(new THREE.Mesh(new THREE.ConeGeometry(1.9, 4.6, 4).rotateY(Math.PI / 4).translate(0, h.h * 1.9 + 2.3, 0), slate), 0, 0, -h.d / 2 - 1.1);
      } else if (h.kind === 'hall') {
        place(new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.3, 1.4).translate(0, h.h + 0.9, 0), stone), 0, 0, 0);
        place(new THREE.Mesh(new THREE.ConeGeometry(1.1, 1.4, 4).rotateY(Math.PI / 4).translate(0, h.h + 2.2, 0), slate), 0, 0, 0);
      } else if (h.kind === 'mill') {
        const wh = new THREE.Group();
        const rim = new THREE.Mesh(new THREE.TorusGeometry(1.8, 0.18, 6, 18), timber);
        wh.add(rim);
        for (let k = 0; k < 8; k++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.6, 0.7), timber); b.rotation.z = k * Math.PI / 8; wh.add(b); }
        const pivot = place(new THREE.Group(), h.w / 2 + 0.6, 1.4, 0);
        wh.rotation.y = Math.PI / 2; pivot.add(wh);
        this.wheels.push({ obj: wh, x: h.x + (h.w / 2 + 2) * cs, z: h.z - (h.w / 2 + 2) * sn });
      }
    }

    // trees: a trunk and two blobs, instanced, tinted per tree
    const trunk = new THREE.CylinderGeometry(0.16, 0.22, 1.6, 5).translate(0, 0.8, 0);
    const crownA = new THREE.IcosahedronGeometry(1.25, 0).translate(0, 2.4, 0), crownB = new THREE.IcosahedronGeometry(0.9, 0).translate(0.45, 3.2, 0.2);
    const treeGeo = mergeGeometries([part(trunk, 0), part(crownA, 1), part(crownB, 1)]);
    const tn = W.trees.length;
    const tCol = new THREE.InstancedBufferAttribute(new Float32Array(tn * 3), 3);
    treeGeo.setAttribute('tCol', tCol);
    const tmat = new THREE.MeshStandardNodeMaterial({ roughness: 0.95, flatShading: true });
    const tc = instancedBufferAttribute(tCol), tp = attribute('part', 'float');
    tmat.colorNode = Fn(() => vec4(select(tp.lessThan(0.5), lin('#5b4330'), tc), 1))();
    const trees = new THREE.InstancedMesh(treeGeo, tmat, Math.max(1, tn));
    trees.castShadow = trees.receiveShadow = true;
    W.trees.forEach((t, i) => {
      const y = groundAt(t.x, t.z);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.k * 6.28);
      m4.compose(new THREE.Vector3(t.x, y - 0.1, t.z), q, new THREE.Vector3(t.s, t.s * (0.9 + t.k * 0.4), t.s));
      trees.setMatrixAt(i, m4);
      c.set(['#4f7a32', '#5e8a3a', '#3f6a2e', '#6d8f3c', '#7a8f3a'][Math.floor(t.k * 5)]).convertSRGBToLinear();
      tCol.setXYZ(i, c.r, c.g, c.b);
    });
    trees.count = tn; trees.visible = tn > 0;
    this.props.add(trees);

    // bridges: a stone deck on piers with parapets
    for (const b of W.bridges) {
      const g = new THREE.Group();
      const cs = Math.cos(b.rot), sn = Math.sin(b.rot);
      const ya = groundAt(b.x - cs * b.len / 2, b.z - sn * b.len / 2), yb = groundAt(b.x + cs * b.len / 2, b.z + sn * b.len / 2);
      const deck = Math.max(ya, yb) + 0.9;
      g.add(new THREE.Mesh(new THREE.BoxGeometry(b.len, 0.7, b.w).translate(0, deck, 0), stone));
      for (const s of [-1, 1]) g.add(new THREE.Mesh(new THREE.BoxGeometry(b.len, 0.6, 0.3).translate(0, deck + 0.6, s * (b.w / 2 - 0.15)), stone));
      for (const k of [-0.25, 0.25]) {
        const px = b.x + cs * b.len * k, pz = b.z + sn * b.len * k;
        const gy = groundAt(px, pz);
        const hgt = deck - gy + 1;
        g.add(new THREE.Mesh(new THREE.BoxGeometry(1.4, hgt, b.w * 0.9).translate(b.len * k, deck - hgt / 2, 0), stone));
      }
      g.position.set(b.x, 0, b.z); g.rotation.y = -b.rot;
      g.traverse((o) => { o.castShadow = o.receiveShadow = true; });
      this.props.add(g);
    }

    // the square: a market cross and the town's staff gauge
    if (W.square) {
      const sq = W.square;
      const cross = new THREE.Group();
      cross.add(new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.9, 0.5, 8).translate(0, 0.25, 0), stone));
      cross.add(new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.3, 3.2, 6).translate(0, 2, 0), stone));
      cross.add(new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.25, 0.25).translate(0, 3.1, 0), stone));
      cross.position.set(sq.x, sq.y, sq.z);
      cross.traverse((o) => { o.castShadow = o.receiveShadow = true; });
      this.props.add(cross);
      // staff gauge: red and white blocks, the same as the one on the board
      const gauge = new THREE.Group();
      const cv = document.createElement('canvas'); cv.width = 32; cv.height = 256;
      const gx = cv.getContext('2d'); gx.fillStyle = '#f4efe2'; gx.fillRect(0, 0, 32, 256);
      for (let k = 0; k < 8; k++) { gx.fillStyle = k % 2 ? '#e4572e' : '#13263f'; gx.fillRect(0, k * 32, 14, 16); gx.fillRect(0, k * 32 + 16, 6, 16); gx.fillRect(14, k * 32 + 7, 10, 3); }
      const gt = new THREE.CanvasTexture(cv); gt.colorSpace = THREE.SRGBColorSpace;
      gauge.add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 4, 0.12).translate(0, 2, 0), new THREE.MeshStandardMaterial({ map: gt, roughness: 0.6 })));
      gauge.position.set(sq.x + sq.w / 2 - 1.2, sq.y, sq.z - sq.d / 2 + 1.2);
      gauge.traverse((o) => { o.castShadow = true; });
      this.props.add(gauge);
    }
    this.mats = { stone, slate, timber };
  }

  // flood stains on houses: level is world y of the worst water, ruined 0/1
  setHouseFlood(i, level, ruined) {
    if (!this.iFlood) return;
    this.iFlood.setXY(i, level, ruined ? 1 : 0); this.iFlood.needsUpdate = true;
  }

  // ------------------------------------------------------------------------------------------ gates
  addGate(g) {
    const grp = new THREE.Group();
    const dx = g.bx - g.ax, dz = g.bz - g.az, len = Math.hypot(dx, dz);
    const ang = Math.atan2(dz, dx);
    const h = g.top - g.sill;
    const postMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.8, color: 0x3b3e44 });
    const panelMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.6, color: 0xe4572e });
    for (const s of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.9, h + 2.2, 1.4).translate(s * (len / 2 + 0.45), g.sill + (h + 2.2) / 2 - 0.2, 0), postMat);
      grp.add(p);
    }
    grp.add(new THREE.Mesh(new THREE.BoxGeometry(len + 1.8, 0.5, 1.6).translate(0, g.top + 1.9, 0), postMat));
    const panel = new THREE.Mesh(new THREE.BoxGeometry(len + 0.2, h, 0.5).translate(0, g.sill + h / 2, 0), panelMat);
    grp.add(panel);
    // a winch wheel on the top beam
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.09, 6, 14), postMat);
    wheel.position.set(0, g.top + 2.75, 0); grp.add(wheel);
    grp.position.set((g.ax + g.bx) / 2, 0, (g.az + g.bz) / 2); grp.rotation.y = -ang;
    grp.traverse((o) => { o.castShadow = o.receiveShadow = true; });
    this.props.add(grp);
    const rec = { g, grp, panel, wheel, h, panelMat, open: 0 };
    this.gates.push(rec);
    return rec;
  }
  updateGates(dt) {
    for (const r of this.gates) {
      const want = r.g.open;
      r.open += Math.sign(want - r.open) * Math.min(Math.abs(want - r.open), dt * 0.9);
      r.panel.position.y = r.open * (r.h + 0.4);
      r.wheel.rotation.z = r.open * 12;
      r.panelMat.color.set(r.g.open > 0 ? 0x3aa6b9 : 0xe4572e);
    }
  }

  // ------------------------------------------------------------------------------------------ pumps
  addPump(p, groundAt) {
    const grp = new THREE.Group();
    const shed = new THREE.Mesh(new THREE.BoxGeometry(3, 2.2, 2.6).translate(0, 1.1, 0), new THREE.MeshStandardNodeMaterial({ color: 0x2f5d7c, roughness: 0.7 }));
    const roof = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.3, 3).translate(0, 2.35, 0), new THREE.MeshStandardNodeMaterial({ color: 0x23272d, roughness: 0.7 }));
    const ya = groundAt(p.ax, p.az);
    shed.position.set(p.ax, ya, p.az); roof.position.set(p.ax, ya, p.az);
    grp.add(shed, roof);
    const pts = [];
    const L = Math.hypot(p.bx - p.ax, p.bz - p.az);
    const steps = Math.max(4, Math.ceil(L / 3));
    for (let k = 0; k <= steps; k++) {
      const t = k / steps, x = p.ax + (p.bx - p.ax) * t, z = p.az + (p.bz - p.az) * t;
      pts.push(new THREE.Vector3(x, groundAt(x, z) + 1.0 + Math.sin(t * Math.PI) * 0.8, z));
    }
    const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), steps * 3, 0.32, 6, false), new THREE.MeshStandardNodeMaterial({ color: 0x4a4f57, roughness: 0.5, metalness: 0.3 }));
    grp.add(tube);
    grp.traverse((o) => { o.castShadow = o.receiveShadow = true; });
    this.props.add(grp);
    const rec = { p, grp };
    this.pumps.push(rec);
    return rec;
  }

  update(camera, dt, rain) {
    this.rainU.right.value.setFromMatrixColumn(camera.matrixWorld, 0);
    this.rainU.n.value = Math.round(this.rainCount * Math.min(1, rain));
    this.rain.visible = rain > 0.01;
    this.sky.position.copy(camera.position);
    this.updateGates(dt);
    for (const w of this.wheels) w.obj.rotation.x += dt * (0.6 + (w.speed || 0) * 2);
  }
}
