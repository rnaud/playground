// Planetfall: the ground and the sea. A quadtree over the six faces of a cube, blown out to a sphere.
//
// Each node owns three layers of three array textures (height, normal, colour) written by a worker.
// Nodes split by distance; the visible leaves are drawn as instances of ONE grid mesh, whose vertex
// shader rebuilds each vertex's place on the sphere relative to the chunk's centre (so float32 never
// sees the planet's radius), lifts it by the height texture and morphs it towards its parent's shape
// with distance, so levels of detail slide into each other instead of popping. The sea is the same
// grid at height zero.

import * as THREE from 'three/webgpu';
import {
  Fn, If, Discard, instancedArray, instanceIndex, positionGeometry, positionWorld, varyingProperty, textureLoad, texture, texture3D, uniform,
  float, int, ivec2, vec2, vec3, vec4, tan, sqrt, cross, dot, length, normalize, mix, max, min, floor, saturate, smoothstep, abs, exp, pow, sin, select, reflect, clamp,
} from 'three/tsl';
import { R, TEX, GRID, FACES, FACE_ANGLE, FACE_ARC, MAX_LEVEL, CLOUD_BASE } from './planet.js';
import { U, sunLight, skyIrradiance, sunE, cloudShadow, ringShadow, texGrad, PI, sst } from './atmo.js';

const MIN_LEVEL = 2, OCEAN_LEVEL = 10, MAX_INST = 1280, STRIDE = 20;
const G1 = GRID + 1, T1 = TEX + 1;

export const cellSeed = (face, level, ix, iy) => ((Math.imul(ix, 73856093) ^ Math.imul(iy, 19349663) ^ Math.imul(level * 6 + face, 83492791)) >>> 0) % 65536;

class Node {
  constructor(face, level, ix, iy, parent) {
    this.face = face; this.level = level; this.ix = ix; this.iy = iy; this.parent = parent;
    this.children = null; this.layer = -1; this.state = 0; this.alive = true; this.stamp = 0; this.split = false;
    this.minH = -4000; this.maxH = 6000;
    const F = FACES[face], Ua = F[0], Va = F[1], Na = F[2];
    const n = 2 ** level, du = 2 / n, uc = -1 + (ix + 0.5) * du, vc = -1 + (iy + 0.5) * du;
    this.tu = Math.tan(FACE_ANGLE * uc); this.tv = Math.tan(FACE_ANGLE * vc); this.half = FACE_ANGLE * du / 2;
    this.size = FACE_ARC / n;
    const dirOf = (u, v, o) => {
      const tu = Math.tan(FACE_ANGLE * u), tv = Math.tan(FACE_ANGLE * v);
      const x = Na[0] + tu * Ua[0] + tv * Va[0], y = Na[1] + tu * Ua[1] + tv * Va[1], z = Na[2] + tu * Ua[2] + tv * Va[2], l = 1 / Math.hypot(x, y, z);
      o[0] = x * l; o[1] = y * l; o[2] = z * l; return o;
    };
    const d = this.dir = dirOf(uc, vc, [0, 0, 0]);
    this.cx = d[0] * R; this.cy = d[1] * R; this.cz = d[2] * R;
    const dt = Ua[0] * d[0] + Ua[1] * d[1] + Ua[2] * d[2];
    let tx = Ua[0] - d[0] * dt, ty = Ua[1] - d[1] * dt, tz = Ua[2] - d[2] * dt; const tl = 1 / Math.hypot(tx, ty, tz); tx *= tl; ty *= tl; tz *= tl;
    this.T = [tx, ty, tz]; this.B = [d[1] * tz - d[2] * ty, d[2] * tx - d[0] * tz, d[0] * ty - d[1] * tx];
    let hx = 0, hy = 0, sag = 0; const c = [0, 0, 0];
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      if (!i && !j) continue;
      dirOf(uc + i * du / 2, vc + j * du / 2, c);
      const rx = (c[0] - d[0]) * R, ry = (c[1] - d[1]) * R, rz = (c[2] - d[2]) * R;
      hx = Math.max(hx, Math.abs(rx * tx + ry * ty + rz * tz)); hy = Math.max(hy, Math.abs(rx * this.B[0] + ry * this.B[1] + rz * this.B[2]));
      sag = Math.max(sag, -(rx * d[0] + ry * d[1] + rz * d[2]));
    }
    this.hx = hx * 1.02; this.hy = hy * 1.02; this.sag = sag; this.flat = Math.hypot(hx, hy);
    this.seed = cellSeed(face, level, ix, iy);
  }
  get radius() { return this.flat + this.sag + Math.max(Math.abs(this.minH), Math.abs(this.maxH)); }
  // closest distance from the camera to the box this chunk lives in
  dist(px, py, pz) {
    const vx = px - this.cx, vy = py - this.cy, vz = pz - this.cz;
    if (this.level < 3) return Math.max(0, Math.hypot(vx, vy, vz) - this.radius);
    const T = this.T, B = this.B, d = this.dir;
    const x = Math.abs(vx * T[0] + vy * T[1] + vz * T[2]) - this.hx, y = Math.abs(vx * B[0] + vy * B[1] + vz * B[2]) - this.hy;
    const z = vx * d[0] + vy * d[1] + vz * d[2], zmin = this.minH - this.sag, zmax = Math.max(this.maxH, 0);
    const dz = z > zmax ? z - zmax : z < zmin ? zmin - z : 0;
    return Math.hypot(x > 0 ? x : 0, y > 0 ? y : 0, dz);
  }
}

export class Terrain {
  constructor(renderer, { layers = 1024, workers = 4 } = {}) {
    this.renderer = renderer;
    this.K = 2.0;                       // a node splits when the camera is closer than K times its size
    this.maxLevel = MAX_LEVEL;
    this.layers = layers; this.free = []; for (let i = layers - 1; i >= 0; i--) this.free.push(i);
    this.frame = 0; this.live = new Set(); this.byId = new Map(); this.nextId = 1;
    this.roots = FACES.map((_, f) => new Node(f, 0, 0, 0, null));
    this.wanted = []; this.results = []; this.inFlight = 0;
    this.stats = { nodes: 0, drawn: 0, water: 0, pending: 0, generated: 0, level: 0 };
    this.leaves = [];

    // ---- textures
    const arr = (w, ch, type, format, filter) => {
      const t = new THREE.DataArrayTexture(new (type === THREE.FloatType ? Float32Array : Uint8Array)(w * w * ch), w, w, layers);
      t.format = format; t.type = type; t.minFilter = t.magFilter = filter; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.generateMipmaps = false;
      t.colorSpace = THREE.NoColorSpace; t.addLayerUpdate(0); t.needsUpdate = true;
      return t;
    };
    this.texH = arr(G1, 1, THREE.FloatType, THREE.RedFormat, THREE.NearestFilter);
    this.texN = arr(T1, 2, THREE.UnsignedByteType, THREE.RGFormat, THREE.LinearFilter);
    this.texA = arr(G1, 4, THREE.UnsignedByteType, THREE.RGBAFormat, THREE.LinearFilter);
    for (const t of [this.texH, this.texN, this.texA]) renderer.initTexture(t);

    // ---- workers
    this.pool = [];
    for (let i = 0; i < workers; i++) {
      const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
      w.busy = 0; w.onmessage = (e) => { if (e.data.type === 'chunk') { w.busy--; this.inFlight--; this.results.push(e.data); } else { w.busy -= 2; this.onAux?.(e.data); } };
      this.pool.push(w);
    }

    // ---- one grid, with a skirt
    const pos = [], idx = [];
    for (let j = 0; j <= GRID; j++) for (let i = 0; i <= GRID; i++) pos.push(i, j, 0);
    for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) { const a = j * G1 + i, b = a + 1, c = a + G1, d = c + 1; idx.push(a, b, d, a, d, c); }
    const skirt = (list) => {
      const base = pos.length / 3;
      for (const [i, j] of list) pos.push(i, j, 1);
      for (let k = 0; k < list.length - 1; k++) { const a = list[k][1] * G1 + list[k][0], b = list[k + 1][1] * G1 + list[k + 1][0]; idx.push(a, base + k, base + k + 1, a, base + k + 1, b); }
    };
    const e = []; for (let i = 0; i <= GRID; i++) e.push(i);
    skirt(e.map(i => [i, 0])); skirt(e.map(i => [GRID, i])); skirt(e.map(i => [GRID - i, GRID])); skirt(e.map(i => [0, GRID - i]));
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    geo.setIndex(idx);
    this.geometry = geo;

    this.bufLand = instancedArray(new Float32Array(MAX_INST * STRIDE), 'vec4').setName('landInst');
    this.bufSea = instancedArray(new Float32Array(MAX_INST * STRIDE), 'vec4').setName('seaInst');
    this.land = new THREE.Mesh(geo, this.material(this.bufLand, false));
    this.sea = new THREE.Mesh(geo, this.material(this.bufSea, true));
    for (const m of [this.land, this.sea]) { m.frustumCulled = false; m.count = 0; m.matrixAutoUpdate = false; }
    this.sea.renderOrder = 1;
    this.group = new THREE.Group(); this.group.add(this.land, this.sea);
  }

  // ------------------------------------------------------------------ shaders
  // nodes shared by anything drawn on a chunk: where a grid vertex sits relative to the chunk's centre
  chunkNodes(buf, index, gx, gy, stride = 5) {
    const I = (k) => buf.element(index.mul(stride).add(k));
    const A = I(0), B = I(1), C = I(2), D = I(3), E = I(4);
    const half = C.z, tuC = C.x, tvC = C.y;
    const tU = tan(gx.div(GRID).mul(2).sub(1).mul(half)), tV = tan(gy.div(GRID).mul(2).sub(1).mul(half));
    // tan(a + e) - tan(a), without the cancellation
    const dU = tU.mul(tuC.mul(tuC).add(1)).div(tuC.mul(tU).oneMinus()), dV = tV.mul(tvC.mul(tvC).add(1)).div(tvC.mul(tV).oneMinus());
    const Ua = D.xyz, Va = E.xyz, Na = cross(Ua, Va);
    const wC = Na.add(Ua.mul(tuC)).add(Va.mul(tvC)), delta = Ua.mul(dU).add(Va.mul(dV));
    const lenC2 = tuC.mul(tuC).add(tvC.mul(tvC)).add(1), lenC = sqrt(lenC2);
    const len2 = lenC2.add(dot(wC, delta).mul(2)).add(dot(delta, delta)), len = sqrt(len2);
    // unit direction minus the centre's unit direction, again without cancellation
    const dd = delta.div(len).add(wC.mul(lenC2.sub(len2).div(len.mul(lenC).mul(len.add(lenC)))));
    return { A, B, C, D, E, X: stride > 5 ? I(5) : null, dd, dir: B.xyz.add(dd) };
  }

  material(buf, sea) {
    const mat = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide });
    const vUV = varyingProperty('vec2', 'vUV'), vLay = varyingProperty('vec4', 'vLay'), vAxis = varyingProperty('vec3', 'vAxis');
    const vH = varyingProperty('float', 'vH'), vRange = varyingProperty('float', 'vRange');
    const texH = this.texH, texN = this.texN, texA = this.texA;

    mat.positionNode = Fn(() => {
      const g = positionGeometry;
      const { A, B, C, D, E, dd, dir } = this.chunkNodes(buf, instanceIndex, g.x, g.y);
      const gi = ivec2(int(g.x), int(g.y)).toVar(), layer = int(A.w).toVar();
      const h = textureLoad(texH, gi).depth(layer).r.toVar();
      const odd = ivec2(int(g.x.mod(2)), int(g.y.mod(2))).toVar();
      const hm = textureLoad(texH, gi.sub(odd)).depth(layer).r.add(textureLoad(texH, gi.add(odd)).depth(layer).r).mul(0.5);
      const flat = A.xyz.add(dd.mul(R)).toVar();
      const range = C.w;
      const m = saturate(length(flat.add(dir.mul(h))).div(range).sub(0.68).div(0.26));
      const hh = mix(h, hm, m).toVar();
      vUV.assign(vec2(g.x, g.y).div(GRID));
      vLay.assign(vec4(A.w, B.w, D.w, E.w));
      vAxis.assign(D.xyz);
      vH.assign(hh);
      vRange.assign(range);
      const lift = sea ? float(0) : hh;
      return flat.add(dir.mul(lift.sub(g.z.mul(range.mul(0.025).add(sea ? 0 : 0.5)))));
    })();

    const P = positionWorld;                                   // camera-relative, planet axes
    const dist = length(P);
    const pAbs = U.camPos.add(P);
    const up = normalize(pAbs);
    const morph = saturate(dist.div(vRange).sub(0.68).div(0.26));
    const layer = int(vLay.x.add(0.5)), player = int(vLay.y.add(0.5));
    const uvP = vUV.mul(0.5).add(vLay.zw);
    const sN = (uv, l) => texture(texN, uv.mul(TEX / T1).add(0.5 / T1)).depth(l).level(0).rg;
    const sA = (uv, l) => texture(texA, uv.mul(GRID / G1).add(0.5 / G1)).depth(l).level(0);
    const pw = U.camMod1k.add(P), pwc = U.camMod32k.add(P);

    const light = (h) => {
      const mus = dot(up, U.sunDir);
      const sun = sunLight(max(h, 0), mus).mul(sunE).mul(cloudShadow(pAbs, pwc, max(h, 0))).mul(ringShadow(pAbs));
      const sky = skyIrradiance(mus);
      return { mus, sun, sky };
    };

    // Land under the sea and sea under the land are never seen (the water is opaque), and between them they
    // would shade most of the planet twice. Each gives up at once where the other one covers it.
    if (!sea) {
      mat.colorNode = Fn(() => {
        const col = vec3(0).toVar();
        If(vH.lessThan(-0.45), () => { Discard(); }).Else(() => {
          const e = mix(sN(vUV, layer), sN(uvP, player), morph).mul(2).sub(1).toVar();
          const nx = e.x.mul(abs(e.x)), ny = e.y.mul(abs(e.y));
          const T = normalize(vAxis.sub(up.mul(dot(vAxis, up)))).toVar(), Bt = cross(up, T);
          const a4 = mix(sA(vUV, layer), sA(uvP, player), morph);
          const alb = a4.rgb.mul(a4.rgb).toVar();
          const n = T.mul(nx).add(Bt.mul(ny)).add(up.mul(sqrt(max(float(1).sub(nx.mul(nx)).sub(ny.mul(ny)), 0.0004)))).toVar();
          // close-up grain: two octaves of tiling noise, read in a frame that is exact near the camera
          If(dist.lessThan(260), () => {
            const near = sst(260, 10, dist), nearer = sst(26, 2, dist);
            const g1 = texture3D(texGrad, pw.div(8)).level(0), g2 = texture3D(texGrad, pw.div(1.0)).level(0);
            const gr = g1.rgb.sub(0.5).mul(near.mul(0.9)).add(g2.rgb.sub(0.5).mul(nearer.mul(0.8)));
            n.addAssign(gr.sub(up.mul(dot(gr, up))).mul(0.6));
            alb.mulAssign(float(1).add(g1.a.sub(0.5).mul(near).mul(0.5)).add(g2.a.sub(0.5).mul(nearer).mul(0.45)));
          });
          n.assign(normalize(n));
          const { sun, sky } = light(vH);
          const ndl = max(dot(n, U.sunDir), 0);
          const hemi = dot(n, up).mul(0.5).add(0.5);
          // a little light bounced back up off the ground itself keeps shaded slopes from going dead
          col.assign(alb.div(PI).mul(sun.mul(ndl).add(sky.mul(hemi)).add(sun.mul(max(dot(up, U.sunDir), 0)).mul(0.06).mul(hemi.oneMinus().add(0.3))).add(vec3(0.004, 0.005, 0.008))));
        });
        return vec4(col, 1);
      })();
    } else {
      mat.colorNode = Fn(() => {
        const col = vec3(0).toVar();
        If(vH.greaterThan(0.45), () => { Discard(); }).Else(() => {
          const depth = vH.negate().toVar();
          const V = normalize(P).negate().toVar();
          // waves: three scales of the gradient noise sliding past each other; each fades before it would alias, and is not read past that
          const t = U.time;
          const calm = sst(0.0, 6.0, depth).mul(0.75).add(0.25);
          // how much sea one pixel covers along the line of sight: waves smaller than that are left to the roughness instead
          const foot = dist.mul(0.0011).div(max(dot(up, V), 0.03)).toVar();
          const gsum = vec3(0).toVar();
          If(foot.lessThan(12), () => {
            gsum.addAssign(texture3D(texGrad, pw.div(96).add(vec3(t.mul(0.011), t.mul(0.004), t.mul(0.007)))).level(0).rgb.sub(0.5).mul(sst(12, 3, foot).mul(0.5)));
            If(foot.lessThan(2.4), () => {
              gsum.addAssign(texture3D(texGrad, pw.div(19).add(vec3(t.mul(-0.03), t.mul(0.02), t.mul(0.026)))).level(0).rgb.sub(0.5).mul(sst(2.4, 0.6, foot).mul(0.42)));
              If(foot.lessThan(0.55), () => {
                gsum.addAssign(texture3D(texGrad, pw.div(4.3).add(vec3(t.mul(0.09), t.mul(-0.05), t.mul(-0.07)))).level(0).rgb.sub(0.5).mul(sst(0.55, 0.14, foot).mul(0.34)));
              });
            });
          });
          gsum.mulAssign(calm);
          const N = normalize(up.add(gsum.sub(up.mul(dot(gsum, up))).mul(0.55))).toVar();
          const { mus, sun, sky } = light(float(0));
          const NV = max(dot(N, V), 0.02);
          const F = pow(float(1).sub(NV), 5).mul(0.98).add(0.02);
          // the bed, seen through water that swallows red first
          const a4 = mix(sA(vUV, layer), sA(uvP, player), morph);
          const bed = a4.rgb.mul(a4.rgb);
          const dW = max(depth, 0);
          const path = dW.mul(float(1).add(float(1).div(max(NV, 0.25))).mul(0.5));
          const absorb = exp(vec3(-0.42, -0.085, -0.06).mul(path));
          const lit = sun.mul(max(mus, 0)).add(sky);
          const scat = vec3(0.004, 0.034, 0.05).mul(lit).mul(float(1).sub(exp(dW.mul(-0.06))).mul(0.75).add(0.25));
          const body = bed.div(PI).mul(lit).mul(absorb).add(scat.mul(absorb.g.oneMinus().mul(0.9).add(0.1)));
          // reflection: sky by irradiance, brighter towards the horizon, plus the sun's glitter path
          const Rv = reflect(V.negate(), N);
          const skyR = sky.div(PI).mul(float(1).add(pow(float(1).sub(max(dot(Rv, up), 0)), 3).mul(1.6)));
          const rough = mix(0.04, 0.22, sst(0.1, 14, foot));
          const Hh = normalize(U.sunDir.add(V)), nh = max(dot(N, Hh), 0), a2 = rough.mul(rough).mul(rough).mul(rough);
          const dn = nh.mul(nh).mul(a2.sub(1)).add(1);
          const spec = a2.div(dn.mul(dn).mul(PI)).mul(F).mul(max(dot(N, U.sunDir), 0)).mul(0.25).div(max(NV.mul(max(dot(N, U.sunDir), 0.05)), 0.02)).min(60);
          col.assign(mix(body, skyR, F).add(sun.mul(spec)));
          // surf: a band of foam where the bed comes up, breathing with the swell
          If(dist.lessThan(3000).and(dW.lessThan(3)), () => {
            const fn = texture3D(texGrad, pw.div(7).add(vec3(t.mul(0.02), 0, t.mul(-0.015)))).level(0).a;
            const surge = sin(t.mul(0.9).add(fn.mul(9)).sub(dW.mul(4.5))).mul(0.5).add(0.5);
            const foam = sst(1.1, 0.0, dW.sub(surge.mul(0.35)).add(fn.sub(0.5).mul(0.9))).mul(sst(-0.25, 0.02, depth)).mul(sst(3000, 300, dist));
            col.assign(mix(col, lit.mul(0.22), foam.mul(0.85)));
          });
        });
        return vec4(col, 1);
      })();
    }
    return mat;
  }

  // ------------------------------------------------------------------ quadtree
  request(node, pri) { if (node.state === 0) this.wanted.push(node, pri); }

  ensureChildren(n) {
    if (n.children) return;
    const l = n.level + 1, x = n.ix * 2, y = n.iy * 2;
    n.children = [new Node(n.face, l, x, y, n), new Node(n.face, l, x + 1, y, n), new Node(n.face, l, x, y + 1, n), new Node(n.face, l, x + 1, y + 1, n)];
  }

  visit(n) {
    n.stamp = this.frame;
    const cam = this.cam;
    let split = false;
    if (n.level < MIN_LEVEL) { this.ensureChildren(n); split = true; }
    else if (n.state !== 2) { this.request(n, n.dist(cam.x, cam.y, cam.z) / n.size - 100); return; }
    else if (n.level < this.maxLevel) {
      // full detail where the camera looks, less (not none: turning must not be a wait) behind and beside it
      const d = n.dist(cam.x, cam.y, cam.z);
      let focus = 1;
      if (d > n.size * 0.25) {
        const vx = n.cx - cam.x, vy = n.cy - cam.y, vz = n.cz - cam.z, l = Math.hypot(vx, vy, vz);
        const ang = Math.acos(Math.max(-1, Math.min(1, (vx * this.fwd.x + vy * this.fwd.y + vz * this.fwd.z) / l))) - Math.asin(Math.min(1, n.flat / l));
        const t = Math.max(0, Math.min(1, (ang - this.cone - 0.14) / 0.5));
        focus = 1 - 0.66 * t * t * (3 - 2 * t);
      }
      const k = d / (this.K * focus * n.size);
      const deep = n.maxH < -80 && n.level >= OCEAN_LEVEL;
      if (k < 1.2 && !deep && !this.hidden(n)) {
        this.ensureChildren(n);
        let ready = true;
        for (const c of n.children) { c.stamp = this.frame; if (c.state !== 2) { ready = false; this.request(c, k + (k < 1 ? 0 : 5)); } }
        if (ready && k < (n.split ? 1.12 : 1)) split = true;
      }
    }
    n.split = split;
    if (split) for (const c of n.children) this.visit(c);
    else this.leaves.push(n);
  }

  hidden(n) {
    const cam = this.cam, dn = Math.hypot(cam.x - n.cx, cam.y - n.cy, cam.z - n.cz) - n.radius;
    const top = Math.max(n.maxH, 0);
    return dn > this.horizon + Math.sqrt(top * (2 * R + top)) + 1;
  }

  // cam: camera position in planet space (float64). planes: [nx, ny, nz] x4, camera-relative, pointing inwards.
  update(cam, planes, fwd, cone) {
    this.frame++; this.cam = cam; this.fwd = fwd; this.cone = cone; this.planes = planes;
    const camR = cam.length();
    this.horizon = Math.sqrt(Math.max(camR * camR - R * R, 0));

    // take in finished chunks
    const dev = this.renderer.backend.device, gpu = (t) => this.renderer.backend.get(t).texture;
    let budget = 12;
    while (this.results.length && budget-- > 0) {
      const r = this.results.shift(), n = this.byId.get(r.id);
      this.byId.delete(r.id);
      if (!n || !n.alive || !this.free.length) { if (n) n.state = 0; continue; }
      const layer = this.free.pop();
      dev.queue.writeTexture({ texture: gpu(this.texH), origin: { x: 0, y: 0, z: layer } }, r.hgt, { bytesPerRow: G1 * 4, rowsPerImage: G1 }, { width: G1, height: G1, depthOrArrayLayers: 1 });
      dev.queue.writeTexture({ texture: gpu(this.texN), origin: { x: 0, y: 0, z: layer } }, r.nrm, { bytesPerRow: T1 * 2, rowsPerImage: T1 }, { width: T1, height: T1, depthOrArrayLayers: 1 });
      dev.queue.writeTexture({ texture: gpu(this.texA), origin: { x: 0, y: 0, z: layer } }, r.alb, { bytesPerRow: G1 * 4, rowsPerImage: G1 }, { width: G1, height: G1, depthOrArrayLayers: 1 });
      n.layer = layer; n.minH = r.minH; n.maxH = r.maxH; n.state = 2; this.live.add(n); this.stats.generated++;
    }

    // walk the tree
    this.leaves.length = 0; this.wanted.length = 0;
    for (const r of this.roots) this.visit(r);

    // hand out work, nearest first
    const W = this.wanted, order = [];
    for (let i = 0; i < W.length; i += 2) order.push(i);
    order.sort((a, b) => W[a + 1] - W[b + 1]);
    let oi = 0;
    for (const w of this.pool) {
      while (w.busy < 2 && oi < order.length && this.free.length - this.inFlight > 4) {
        const n = W[order[oi++]]; if (n.state !== 0) continue;
        const id = this.nextId++; this.byId.set(id, n); n.state = 1; w.busy++; this.inFlight++;
        w.postMessage({ type: 'chunk', id, face: n.face, level: n.level, ix: n.ix, iy: n.iy });
      }
    }
    this.stats.pending = order.length - oi + this.inFlight;

    // forget what has not been looked at for a while
    if (this.frame % 20 === 0) {
      const ttl = this.free.length < 80 ? 20 : 240;
      for (const n of this.live) if (n.stamp < this.frame - ttl && !n.children) {
        this.free.push(n.layer); n.layer = -1; n.state = 0; this.live.delete(n);
        const p = n.parent;
        if (p && p.children && p.children.every(c => c.state === 0 && !c.children)) { for (const c of p.children) c.alive = false; p.children = null; }
      }
    }

    // fill the instance buffers, near to far
    const L = this.leaves;
    for (const n of L) n.d = Math.hypot(cam.x - n.cx, cam.y - n.cy, cam.z - n.cz);
    L.sort((a, b) => a.d - b.d);
    const la = this.bufLand.value.array, sa = this.bufSea.value.array;
    let nl = 0, ns = 0, deepest = 0;
    for (const n of L) {
      if (n.level > deepest) deepest = n.level;
      const ox = n.cx - cam.x, oy = n.cy - cam.y, oz = n.cz - cam.z, rad = n.radius;
      let out = this.hidden(n);
      const mid = (n.minH + n.maxH) * 0.5, mx = ox + n.dir[0] * mid, my = oy + n.dir[1] * mid, mz = oz + n.dir[2] * mid;
      for (let p = 0; p < planes.length && !out; p++) if (planes[p][0] * mx + planes[p][1] * my + planes[p][2] * mz < -rad) out = true;
      n.visible = !out;
      if (out) continue;
      if (n.maxH > -60 && nl < MAX_INST) this.writeInst(la, nl++ * STRIDE, n);
      if (n.minH < 1.5 && ns < MAX_INST) this.writeInst(sa, ns++ * STRIDE, n);
    }
    this.land.count = nl; this.sea.count = ns;
    this.land.visible = nl > 0; this.sea.visible = ns > 0;
    this.bufLand.value.needsUpdate = true; this.bufSea.value.needsUpdate = true;
    const s = this.stats; s.nodes = this.live.size; s.drawn = nl; s.water = ns; s.level = deepest; s.leaves = L.length;
  }

  // the 5 vec4 that place one chunk relative to the camera
  writeInst(a, o, n) {
    const cam = this.cam, par = n.level > MIN_LEVEL ? n.parent : null, F = FACES[n.face];
    a[o] = n.cx - cam.x; a[o + 1] = n.cy - cam.y; a[o + 2] = n.cz - cam.z; a[o + 3] = n.layer;
    a[o + 4] = n.dir[0]; a[o + 5] = n.dir[1]; a[o + 6] = n.dir[2]; a[o + 7] = par ? par.layer : n.layer;
    a[o + 8] = n.tu; a[o + 9] = n.tv; a[o + 10] = n.half; a[o + 11] = par ? this.K * 2 * n.size : 1e30;
    a[o + 12] = F[0][0]; a[o + 13] = F[0][1]; a[o + 14] = F[0][2]; a[o + 15] = (n.ix & 1) * 0.5;
    a[o + 16] = F[1][0]; a[o + 17] = F[1][1]; a[o + 18] = F[1][2]; a[o + 19] = (n.iy & 1) * 0.5;
  }

  // true once every chunk the current view asks for has arrived
  get settled() { return this.stats.pending === 0 && this.results.length === 0; }
}
