// Tidewater: the sea.
//
// A Tessendorf ocean run entirely in WebGPU compute through TSL:
//   1. spectrum  : for 3 cascades of 256x256, evaluate a JONSWAP wind sea plus a swell at time t straight from
//                  gaussian noise (so the weather can change every frame), and write the packed spectra of
//                  displacement and its derivatives, bit-reversed, into a storage buffer
//   2. IFFT      : 8 horizontal + 8 vertical radix-2 butterfly passes, ping-ponging between two buffers
//                  (all three cascades and both packs transform in the same dispatch)
//   3. assemble  : write displacement / derivative textures (mip-mapped, repeating) per cascade
//   4. foam      : a 1024x1024 map over the largest tile; the Jacobian of the summed cascades marks where the
//                  surface folds, and foam is left behind there and decays
//   5. probes    : sample the finished surface at a few world points (hull, buoys, camera) for buoyancy;
//                  read back asynchronously by the CPU
// The surface is drawn as nested square rings of doubling cell size that follow the camera to the horizon.
import * as THREE from 'three/webgpu';
import {
  Fn, float, uint, vec2, vec3, vec4, uvec2, instanceIndex, instancedArray, storageTexture, textureStore, texture,
  uniform, uniformArray, select, sin, cos, exp, sqrt, pow, max, min, mix, clamp, smoothstep, dot, normalize, length,
  abs, log2, positionGeometry, positionWorld, cameraPosition, varying, reflect, Loop, NodeAccess,
} from 'three/tsl';
import { U, G } from './env.js';
import { skyReflect, skyGradient, noiseTexFlat as noiseTex } from './sky.js';

export const N = 256, LOGN = 8, NN = N * N, CASC = 3;
export const LEN = [937, 131, 19];                       // tile size of each cascade, metres
const CUT = [0, 2 * Math.PI / LEN[1] * 6, 2 * Math.PI / LEN[2] * 6, 1e6];   // wavenumber bands, so no wave is counted twice
const FOAM_N = 1024;
export const MAX_PROBES = 48;

const cmul = (a, b) => vec2(a.x.mul(b.x).sub(a.y.mul(b.y)), a.x.mul(b.y).add(a.y.mul(b.x)));
const bitrev8 = (v) => {
  let r = v.bitAnd(uint(0xF0)).shiftRight(uint(4)).bitOr(v.bitAnd(uint(0x0F)).shiftLeft(uint(4)));
  r = r.bitAnd(uint(0xCC)).shiftRight(uint(2)).bitOr(r.bitAnd(uint(0x33)).shiftLeft(uint(2)));
  r = r.bitAnd(uint(0xAA)).shiftRight(uint(1)).bitOr(r.bitAnd(uint(0x55)).shiftLeft(uint(1)));
  return r;
};

export class Ocean {
  constructor(renderer, { gridN = 96, wakeTexture } = {}) {
    this.renderer = renderer;
    this.wakeTexture = wakeTexture;
    // ---- uniforms that shape the sea
    const P = this.params = {
      time: uniform(0), dt: uniform(0.016),
      wp: uniform(3), alpha: uniform(0.01),               // JONSWAP peak frequency and level (from wind, fetch)
      swellWp: uniform(1.08), swellAlpha: uniform(0.0016),
      swellDir: uniform(new THREE.Vector2(0.6, 0.8)),
      amp: uniform(1), chop: uniform(0.9),
      foamBias: uniform(0.6), foamDecay: uniform(0.35),
      origin: uniform(new THREE.Vector2()),               // where the grid is centred
      wakeCenter: uniform(new THREE.Vector2()), wakeSize: uniform(200),
    };

    // ---- storage
    const noise = new Float32Array(CASC * NN * 2);
    for (let i = 0; i < noise.length; i += 2) {           // Box-Muller
      const u = Math.max(1e-7, Math.random()), v = Math.random(), r = Math.sqrt(-2 * Math.log(u));
      noise[i] = r * Math.cos(6.2831853 * v); noise[i + 1] = r * Math.sin(6.2831853 * v);
    }
    const noiseBuf = instancedArray(noise, 'vec2');
    const bufA = instancedArray(CASC * 2 * NN, 'vec4');
    const bufB = instancedArray(CASC * 2 * NN, 'vec4');
    const foamBuf = instancedArray(FOAM_N * FOAM_N, 'float');

    const mkTex = (n) => {
      const t = new THREE.StorageTexture(n, n);
      t.type = THREE.HalfFloatType;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
      t.generateMipmaps = true; t.mipmapsAutoUpdate = true; t.anisotropy = 4;
      return t;
    };
    this.texD = LEN.map(() => mkTex(N));                  // xyz displacement (already scaled by chop), w = chop * dDx/dz
    this.texN = LEN.map(() => mkTex(N));                  // dh/dx, dh/dz, chop*dDx/dx, chop*dDz/dz
    this.texFoam = mkTex(FOAM_N);
    const texD = this.texD, texN = this.texN, texFoam = this.texFoam;

    // ---- 1. spectrum at time t
    const cascadeOf = (c, a) => select(c.equal(uint(0)), float(a[0]), select(c.equal(uint(1)), float(a[1]), float(a[2])));
    const jonswap = (w, wp, alpha, gamma) => {
      const sigma = select(w.lessThanEqual(wp), float(0.07), float(0.09));
      const r = exp(w.sub(wp).pow(2).div(sigma.mul(sigma).mul(wp).mul(wp).mul(2)).negate());
      return alpha.mul(G * G).div(pow(w, 5)).mul(exp(pow(wp.div(w), 4).mul(-1.25))).mul(pow(float(gamma), r));
    };
    // sqrt(variance in one cell of k-space)/2: the size of a(k), the wave travelling along +k
    const amplitude = (kx, kz, k, w, dk, lo, hi) => {
      const cw = kx.mul(U.windDir.x).add(kz.mul(U.windDir.y)).div(k);
      const cs = kx.mul(P.swellDir.x).add(kz.mul(P.swellDir.y)).div(k);
      // cos^2s(theta/2) spreading; broader for waves shorter than the peak
      const sWind = mix(float(2.2), float(7.0), exp(w.div(P.wp).sub(1).max(0).mul(-0.9)));
      const dWind = pow(cw.mul(0.5).add(0.5).max(0), sWind).mul(sqrt(sWind.add(0.25)).div(3.5449));
      const dSwell = pow(cs.mul(0.5).add(0.5).max(0), 24).mul(Math.sqrt(24.25) / 3.5449);
      const S = jonswap(w, P.wp, P.alpha, 3.3).mul(dWind).add(jonswap(w, P.swellWp, P.swellAlpha, 7.0).mul(dSwell));
      const Sk = S.mul(G).div(w.mul(2)).div(k);                       // S(w) D(theta) dw/dk / k
      const band = select(k.greaterThanEqual(lo).and(k.lessThan(hi)), float(1), float(0));
      const ripple = smoothstep(1.5, 12, k).mul(0.3).add(1);                // a little extra life in the short waves
      return sqrt(Sk.max(0)).mul(dk).mul(0.5).mul(band).mul(P.amp).mul(ripple).mul(exp(k.mul(k).mul(-0.00012)));
    };
    this.cSpectrum = Fn(() => {
      const c = instanceIndex.div(uint(NN));
      const loc = instanceIndex.mod(uint(NN));
      const x = bitrev8(loc.mod(uint(N))), y = bitrev8(loc.div(uint(N)));        // the frequency this slot holds
      const dk = float(2 * Math.PI).div(cascadeOf(c, LEN));
      const lo = cascadeOf(c, CUT), hi = cascadeOf(c, CUT.slice(1));
      const kx = select(x.lessThan(uint(N / 2)), float(x), float(x).sub(N)).mul(dk);
      const kz = select(y.lessThan(uint(N / 2)), float(y), float(y).sub(N)).mul(dk);
      const k = max(length(vec2(kx, kz)), 1e-6);
      const w = sqrt(k.mul(G));
      const xm = uint(N).sub(x).mod(uint(N)), ym = uint(N).sub(y).mod(uint(N));
      const base = c.mul(uint(NN));
      const xiK = noiseBuf.element(base.add(y.mul(uint(N))).add(x));
      const xiM = noiseBuf.element(base.add(ym.mul(uint(N))).add(xm));
      const aK = xiK.mul(amplitude(kx, kz, k, w, dk, lo, hi));
      const aM = xiM.mul(amplitude(kx.negate(), kz.negate(), k, w, dk, lo, hi));
      const ph = w.mul(P.time), cs = cos(ph), sn = sin(ph);
      // h(k,t) = a(k) e^{-iwt} + conj(a(-k)) e^{+iwt}
      const valid = select(x.equal(uint(N / 2)).or(y.equal(uint(N / 2))).or(x.add(y).equal(uint(0))), float(0), float(1));
      const h = vec2(
        aK.x.mul(cs).add(aK.y.mul(sn)).add(aM.x.mul(cs)).add(aM.y.mul(sn)),
        aK.y.mul(cs).sub(aK.x.mul(sn)).add(aM.x.mul(sn)).sub(aM.y.mul(cs)),
      ).mul(valid).toVar();
      const ih = vec2(h.y.negate(), h.x);
      const ook = float(1).div(k);
      const Dx = ih.mul(kx.mul(ook)), Dz = ih.mul(kz.mul(ook));
      const Hx = ih.mul(kx), Hz = ih.mul(kz);
      const Dxx = h.mul(kx.mul(kx).mul(ook).negate()), Dzz = h.mul(kz.mul(kz).mul(ook).negate()), Dxz = h.mul(kx.mul(kz).mul(ook).negate());
      // two real fields ride in each complex slot: (A + iB)
      bufA.element(instanceIndex).assign(vec4(Dx.x.sub(Dz.y), Dx.y.add(Dz.x), h.x.sub(Dxz.y), h.y.add(Dxz.x)));
      bufA.element(instanceIndex.add(uint(CASC * NN))).assign(vec4(Hx.x.sub(Hz.y), Hx.y.add(Hz.x), Dxx.x.sub(Dzz.y), Dxx.y.add(Dzz.x)));
    })().compute(CASC * NN);

    // ---- 2. inverse FFT, one butterfly stage per dispatch
    const butterfly = (src, dst, stage, vertical) => Fn(() => {
      const i = instanceIndex;
      const x = i.mod(uint(N)), y = i.div(uint(N)).mod(uint(N));
      const p = vertical ? y : x;
      const half = 1 << stage, m = half * 2;
      const j = p.bitAnd(uint(m - 1));
      const kk = j.bitAnd(uint(half - 1));
      const start = i.sub(j.mul(uint(vertical ? N : 1)));
      const ia = start.add(kk.mul(uint(vertical ? N : 1)));
      const ib = ia.add(uint(half * (vertical ? N : 1)));
      const a = src.element(ia), b = src.element(ib);
      const ang = float(kk).mul(2 * Math.PI / m);
      const tw = vec2(cos(ang), sin(ang));
      const t = vec4(cmul(tw, b.xy), cmul(tw, b.zw));
      dst.element(i).assign(select(j.lessThan(uint(half)), a.add(t), a.sub(t)));
    })().compute(CASC * 2 * NN);
    this.cFFT = [];
    let src = bufA, dst = bufB;
    for (let pass = 0; pass < 2; pass++) for (let s = 0; s < LOGN; s++) {
      this.cFFT.push(butterfly(src, dst, s, pass === 1));
      [src, dst] = [dst, src];
    }
    // 16 swaps: the result is back in bufA

    // ---- 3. assemble textures
    this.cAssemble = LEN.map((L, c) => Fn(() => {
      const idx = instanceIndex.add(uint(c * NN));
      const p0 = bufA.element(idx), p1 = bufA.element(idx.add(uint(CASC * NN)));
      const xy = uvec2(instanceIndex.mod(uint(N)), instanceIndex.div(uint(N)));
      textureStore(storageTexture(texD[c]).setAccess(NodeAccess.WRITE_ONLY), xy, vec4(p0.x.mul(P.chop), p0.z, p0.y.mul(P.chop), p0.w.mul(P.chop)));
      textureStore(storageTexture(texN[c]).setAccess(NodeAccess.WRITE_ONLY), xy, vec4(p1.x, p1.y, p1.z.mul(P.chop), p1.w.mul(P.chop)));
    })().compute(NN));

    const uvOf = (p, c) => p.div(LEN[c]).add(0.5 / N);
    const sumD = (p) => texture(texD[0], uvOf(p, 0)).level(0).add(texture(texD[1], uvOf(p, 1)).level(0)).add(texture(texD[2], uvOf(p, 2)).level(0));
    const sumN = (p) => texture(texN[0], uvOf(p, 0)).level(0).add(texture(texN[1], uvOf(p, 1)).level(0)).add(texture(texN[2], uvOf(p, 2)).level(0));

    // ---- 4. foam from the Jacobian of the whole surface
    this.cFoam = Fn(() => {
      const xy = uvec2(instanceIndex.mod(uint(FOAM_N)), instanceIndex.div(uint(FOAM_N)));
      const p = vec2(xy).mul(LEN[0] / FOAM_N);
      const d = sumD(p), n = sumN(p);
      const J = n.z.add(1).mul(n.w.add(1)).sub(d.w.mul(d.w));
      const prev = foamBuf.element(instanceIndex);
      const fresh = clamp(P.foamBias.sub(J).mul(3.2), 0, 1);
      const next = max(prev.mul(exp(P.dt.mul(P.foamDecay).negate())).sub(P.dt.mul(0.012)), fresh).clamp(0, 1.5).toVar();
      foamBuf.element(instanceIndex).assign(next);
      textureStore(storageTexture(texFoam).setAccess(NodeAccess.WRITE_ONLY), xy, vec4(next, J, 0, 1));
    })().compute(FOAM_N * FOAM_N);

    // ---- 5. probes
    this.probePos = [];
    for (let i = 0; i < MAX_PROBES; i++) this.probePos.push(new THREE.Vector2());
    const probeU = uniformArray(this.probePos);
    this.probeOut = instancedArray(MAX_PROBES, 'vec4');
    const probeOut = this.probeOut;
    this.cProbe = Fn(() => {
      const target = probeU.element(instanceIndex);
      const q = vec2(target).toVar();
      Loop(4, () => { q.assign(target.sub(sumD(q).xz)); });      // undo the horizontal displacement
      const d = sumD(q), n = sumN(q);
      probeOut.element(instanceIndex).assign(vec4(d.y, n.x.div(n.z.add(1).max(0.3)), n.y.div(n.w.add(1).max(0.3)), 1));
    })().compute(MAX_PROBES);
    this.probes = new Float32Array(MAX_PROBES * 4);
    this._reading = false;

    // ---- surface mesh and material
    this.gridN = gridN;
    this.cell0 = 0.25; this.levels = 10;
    this.material = this._makeMaterial();
    this.mesh = new THREE.Mesh(buildGrid(gridN, this.cell0, this.levels), this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -10;
  }

  setGrid(gridN) {
    if (gridN === this.gridN) return;
    this.gridN = gridN;
    this.mesh.geometry.dispose();
    this.mesh.geometry = buildGrid(gridN, this.cell0, this.levels);
    this.gridHalf.value = gridN * this.cell0 * 0.5;
  }

  _makeMaterial() {
    const P = this.params, texD = this.texD, texN = this.texN;
    const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, fog: false });
    this.gridHalf = uniform(this.gridN * this.cell0 * 0.5);
    this.lanterns = [];
    for (let i = 0; i < 8; i++) this.lanterns.push(new THREE.Vector4(0, -100, 0, 0));
    const lanternU = uniformArray(this.lanterns);

    // vertex: displace, taking from each cascade only what this ring's cell size can carry
    const cheb = max(abs(positionGeometry.x), abs(positionGeometry.z));
    const cell = max(float(this.cell0), cheb.div(this.gridHalf).mul(this.cell0));
    const base = positionGeometry.xz.add(P.origin);
    mat.positionNode = Fn(() => {
      const d = vec3(0).toVar();
      for (let c = 0; c < CASC; c++) {
        const lod = log2(cell.mul(1.6).div(LEN[c] / N)).max(0);
        d.addAssign(texture(texD[c], base.div(LEN[c]).add(0.5 / N)).level(lod).xyz);
      }
      // nothing may move at the very rim, so the sea meets the sky on a straight line
      d.mulAssign(float(1).sub(smoothstep(4000, 9000, cheb)));
      return vec3(base.x.add(d.x), d.y, base.y.add(d.z));
    })();

    const vBase = varying(base, 'vBase');
    const vHeight = positionWorld.y;

    mat.colorNode = Fn(() => {
      const toCam = cameraPosition.sub(positionWorld);
      const dist = length(toCam);
      const V = toCam.div(dist);
      const n = texture(texN[0], vBase.div(LEN[0]).add(0.5 / N))
        .add(texture(texN[1], vBase.div(LEN[1]).add(0.5 / N)))
        .add(texture(texN[2], vBase.div(LEN[2]).add(0.5 / N)).mul(float(1).sub(smoothstep(60, 260, dist))));
      const jxx = n.z.add(1), jzz = n.w.add(1);
      const Nn = normalize(vec3(n.x.div(jxx.max(0.25)).negate(), 1, n.y.div(jzz.max(0.25)).negate())).toVar();
      // seen from below (a fold, or the camera dipping): flip
      const NdV = dot(Nn, V).toVar();
      const L = U.sunDir;

      // --- reflection of the sky; far water is rougher than its filtered normals know
      const rough = smoothstep(30, 2500, dist).mul(0.16).add(0.05).add(U.storm.mul(0.05));
      const fres = pow(float(1).sub(NdV.max(0)), float(5).mul(exp(rough.mul(-2.69)))).div(rough.pow(1.5).mul(22.7).add(1));
      const F = fres.mul(0.98).add(0.02);
      const R = reflect(V.negate(), Nn).toVar();
      R.y.assign(abs(R.y).add(rough.mul(0.5)));
      const sky = skyReflect(normalize(R));

      // --- light scattered back out of the water
      const sunFacing = pow(max(dot(L, V.negate()), 0), 4);
      const h = max(vHeight, 0);
      const k1 = h.mul(0.42).mul(sunFacing).mul(pow(float(0.5).sub(dot(L, Nn).mul(0.5)), 3));
      const k2 = pow(NdV.max(0), 2).mul(0.20);
      const k3 = max(dot(L, Nn), 0).mul(0.10);
      const ambientLum = U.ambient.add(vec3(0.7, 0.8, 1.0).mul(U.flash).mul(0.16));
      const body = U.waterDeep.mul(ambientLum.mul(2.2).add(U.sunColor.mul(0.12)))
        .add(U.waterScatter.mul(U.sunColor).mul(k1.add(k2).add(k3)))
        .add(U.waterScatter.mul(ambientLum).mul(float(0.16).add(h.mul(0.11).min(0.7))));

      const relief = smoothstep(-2.5, 2.5, positionWorld.y).mul(0.5).add(0.72);        // troughs sit in shadow, crests catch the sky
      const col = mix(body.mul(relief), sky.mul(relief.min(1.0)), F).toVar();

      // --- sun glitter
      const H = normalize(L.add(V));
      const shin = mix(float(900), float(90), smoothstep(20, 3000, dist));
      const spec = pow(max(dot(Nn, H), 0), shin).mul(shin.add(8).div(25.1)).mul(F.mul(0.9).add(0.1));
      col.addAssign(U.sunColor.mul(spec.min(7)).mul(U.sunVis.mul(U.sunVis)));

      // --- lanterns glinting on the water
      const lg = vec3(0).toVar();
      for (let i = 0; i < 8; i++) {
        const lp = lanternU.element(i);
        const toL = lp.xyz.sub(positionWorld);
        const dl = length(toL);
        const ld = toL.div(dl);
        const att = lp.w.div(dl.mul(dl).mul(0.02).add(1));
        const hs = pow(max(dot(Nn, normalize(ld.add(V))), 0), 260).mul(7).add(max(dot(Nn, ld), 0).mul(0.05));
        lg.addAssign(vec3(1.0, 0.62, 0.22).mul(hs.mul(att)));
      }
      col.addAssign(lg);

      // --- foam: what the folds left behind, broken up by bubbles; plus the boat's wake
      const fm = texture(this.texFoam, vBase.div(LEN[0]).add(0.5 / FOAM_N));
      const wk = texture(this.wakeTexture, positionWorld.xz.sub(P.wakeCenter).div(P.wakeSize).add(0.5)).r;
      const bub = texture(noiseTex, vBase.mul(0.11)).b;
      const bub2 = texture(noiseTex, vBase.mul(0.031).add(vec2(0.37, 0.11))).b;
      const grain = texture(noiseTex, vBase.mul(0.41)).r;
      const crest = clamp(float(0.62).add(U.storm.mul(0.2)).sub(jxx.mul(jzz)).mul(2.2), 0, 1);       // sharp, instantaneous
      const cover = fm.r.mul(1.05).add(crest.mul(0.5));
      const pattern = smoothstep(0.38, 1.0, bub.mul(0.4).add(bub2.mul(0.6)).add(grain.sub(0.5).mul(0.25)));
      const foam = smoothstep(0.0, 0.32, cover.sub(float(1).sub(pattern).mul(0.95))).max(smoothstep(0.0, 0.3, wk.mul(1.5).min(0.8).sub(float(1).sub(pattern).mul(0.85))));
      const foamLit = ambientLum.mul(1.15).add(U.sunColor.mul(max(dot(Nn, L), 0).mul(0.55).add(0.12))).mul(vec3(0.93, 0.96, 0.97)).mul(grain.mul(0.3).add(0.78));
      col.assign(mix(col, foamLit, foam.mul(0.92)));

      // --- distance: into the haze, and exactly the horizon's colour by the rim
      const flat = normalize(vec3(V.x.negate(), 0.0, V.z.negate()));
      const fogCol = skyGradient(flat);
      const fog = float(1).sub(exp(dist.mul(U.fogDensity).negate())).max(smoothstep(3500, 9000, dist));
      return vec4(mix(col, fogCol, fog), 1);
    })();
    return mat;
  }

  // run the whole simulation for this frame
  simulate(dt, time, storm) {
    const P = this.params, r = this.renderer;
    P.time.value = time; P.dt.value = Math.min(dt, 0.05);
    // wind sea from wind speed and fetch (JONSWAP relations)
    const Uw = U.windSpeed.value, fetch = (6 + 84 * Math.pow(storm, 1.2)) * 1000;
    P.alpha.value = 0.076 * Math.pow(Uw * Uw / (fetch * G), 0.22);
    P.wp.value = 22 * Math.pow(G * G / (Uw * fetch), 1 / 3);
    P.chop.value = 0.82 + 0.14 * storm;
    P.amp.value = 0.92 + 0.12 * storm;
    P.swellAlpha.value = 0.0017 + 0.001 * storm;
    P.foamBias.value = 0.42 + 0.36 * Math.min(1, storm * 1.25);
    P.foamDecay.value = 0.42 - 0.2 * storm;
    r.compute(this.cSpectrum);
    for (const c of this.cFFT) r.compute(c);
    for (const c of this.cAssemble) r.compute(c);
    r.compute(this.cFoam);
    r.compute(this.cProbe);
    if (!this._reading) {
      this._reading = true;
      r.getArrayBufferAsync(this.probeOut.value).then((buf) => {
        this.probes.set(new Float32Array(buf, 0, MAX_PROBES * 4));
        this._reading = false; this.probesReady = true;
      }).catch(() => { this._reading = false; });
    }
  }

  // keep the grid under the camera, snapped so the near rings never slide across the waves
  follow(camera) {
    const snap = this.cell0 * 16;
    this.params.origin.value.set(Math.round(camera.position.x / snap) * snap, Math.round(camera.position.z / snap) * snap);
  }

  setProbe(i, x, z) { this.probePos[i].set(x, z); }
  height(i) { return this.probes[i * 4]; }
  slope(i, out) { out.x = this.probes[i * 4 + 1]; out.y = this.probes[i * 4 + 2]; return out; }
}

// nested square rings; each ring doubles the cell size, and odd rim vertices are welded so there are no cracks
function buildGrid(n, c0, levels) {
  const W = 2 * n + 1;
  const pos = new Float32Array(levels * W * W * 3);
  const idx = [];
  let p = 0;
  for (let l = 0; l < levels; l++) {
    const c = c0 * 2 ** l, base = l * W * W, last = l === levels - 1;
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
      let x = i - n, z = j - n;
      if (!last) {
        if ((i === 0 || i === W - 1) && (j & 1)) z -= 1;
        if ((j === 0 || j === W - 1) && (i & 1)) x -= 1;
      }
      pos[p++] = x * c; pos[p++] = 0; pos[p++] = z * c;
    }
    const h0 = n - n / 2, h1 = n + n / 2;
    for (let j = 0; j < W - 1; j++) for (let i = 0; i < W - 1; i++) {
      if (l > 0 && i >= h0 && i < h1 && j >= h0 && j < h1) continue;
      const a = base + j * W + i, b = a + 1, cc = a + W, d = cc + 1;
      idx.push(a, cc, b, b, cc, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1));
  return g;
}
