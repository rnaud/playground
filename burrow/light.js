// Burrow: what light reaches where.
//
// Three things, all rebuilt as the ground changes:
//   light volume   256 x 64 x 256 (1.5 m), rgba16f. a = how much sky reaches a place: it pours straight down open
//                  air undimmed, loses a little per metre down a narrow shaft, and fades quickly sideways, so a
//                  tunnel goes properly dark a few metres in and brightens again under a hole you dig to the
//                  surface. rgb = glow from crystals and lanterns, flooded through open space the same way.
//                  One relaxation pass over a block around the player every frame.
//   sun shadow map 2048^2 orthographic, 140 m around the player, rendered every frame from the live meshes.
//   lamp shadow map 1024^2 perspective from the headlamp.
// The shadow maps are sampled by the materials and, step by step, by the volumetric pass: that is what turns a
// shaft dug into a cavern into a beam.
import * as THREE from 'three/webgpu';
import { Fn, If, float, int, vec2, vec3, vec4, ivec2, ivec3, uvec3, instanceIndex, uniform, texture3D, texture3DLoad, textureLoad, textureStore, select, clamp, max, min, mix, smoothstep, length, floor, fract, dot, normalize } from 'three/tsl';
import { U, UF, MAX_EMIT, LX, LY, LZ, CELL, OX, OY, OZ, NX, NY, NZ } from './env.js';
import { volTex, volUVW, heightTex } from './world.js';

const mkL = (name) => { const t = new THREE.Storage3DTexture(LX, LY, LZ); t.type = THREE.HalfFloatType; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping; t.name = name; return t; };
export const lightTex = mkL('lightA');
const lightTexB = mkL('lightB');
// rgb glow, a sky. The light volume shares the ground volume's uvw.
export const sampleLight = (p) => texture3D(lightTex, volUVW(p)).level(0);

const SUN_SIZE = 2048, LAMP_SIZE = 1024;
const mkShadow = (size) => { const rt = new THREE.RenderTarget(size, size, { depthBuffer: true, samples: 0 }); rt.depthTexture = new THREE.DepthTexture(size, size); rt.depthTexture.minFilter = rt.depthTexture.magFilter = THREE.NearestFilter; return rt; };
export const sunRT = mkShadow(SUN_SIZE), lampRT = mkShadow(LAMP_SIZE);

const pcf = (depthTex, size, uv, z) => {
  const tc = uv.mul(size).sub(0.5), b = floor(tc), f = fract(tc), bi = ivec2(b);
  const s = (ox, oy) => select(textureLoad(depthTex, clamp(bi.add(ivec2(ox, oy)), ivec2(0), ivec2(size - 1))).r.greaterThanEqual(z), float(1), float(0));
  return mix(mix(s(0, 0), s(1, 0), f.x), mix(s(0, 1), s(1, 1), f.x), f.y);
};
// 1 where the sun reaches p. Outside the map, fall back on how much sky the light volume sees there.
export const sunShadow = (p, n, sky, soft = true) => {
  const q = p.add(n.mul(0.16));
  const c = U.sunVP.mul(vec4(q, 1));
  const uv = vec2(c.x.mul(0.5).add(0.5), c.y.mul(-0.5).add(0.5));
  const edge = max(max(uv.x.sub(0.5).abs(), uv.y.sub(0.5).abs()).mul(2), c.z.mul(2).sub(1).abs());
  const z = c.z.sub(0.0012);
  const inMap = soft ? pcf(sunRT.depthTexture, SUN_SIZE, uv, z)
    : select(textureLoad(sunRT.depthTexture, clamp(ivec2(uv.mul(SUN_SIZE)), ivec2(0), ivec2(SUN_SIZE - 1))).r.greaterThanEqual(z), float(1), float(0));
  return mix(inMap, smoothstep(0.35, 0.8, sky), smoothstep(0.86, 0.98, edge));
};
// the headlamp: returns light arriving at p along (toLight), cone, falloff and shadow included
export const lampLight = (p, n, soft = true) => {
  const toL = U.lampPos.sub(p), d = length(toL).max(0.05), l = toL.div(d);
  const cone = smoothstep(0.72, 0.93, dot(l.negate(), U.lampDir));
  const att = float(1).div(d.mul(d).mul(0.035).add(1)).mul(smoothstep(46, 30, d));
  const c = U.lampVP.mul(vec4(p.add(n.mul(0.07)), 1));
  const ndc = c.xyz.div(c.w.max(1e-4));
  const uv = vec2(ndc.x.mul(0.5).add(0.5), ndc.y.mul(-0.5).add(0.5));
  const z = ndc.z.sub(0.0006);
  const sh = soft ? pcf(lampRT.depthTexture, LAMP_SIZE, uv, z)
    : select(textureLoad(lampRT.depthTexture, clamp(ivec2(uv.mul(LAMP_SIZE)), ivec2(0), ivec2(LAMP_SIZE - 1))).r.greaterThanEqual(z), float(1), float(0));
  return { l, amount: cone.mul(att).mul(sh).mul(U.lampOn), d };
};

export class Lighting {
  constructor(renderer) {
    this.renderer = renderer;
    const W = this.W = { ox: uniform(0), oz: uniform(0), wx: uniform(LX), wz: uniform(LZ) };
    const mkPass = (src, dst, name) => Fn(() => {
      const i = int(instanceIndex), wx = int(W.wx), wz = int(W.wz);
      const c = ivec3(int(W.ox).add(i.mod(wx)), i.div(wx.mul(wz)), int(W.oz).add(i.div(wx).mod(wz))).toVar();
      If(c.y.lessThan(int(LY)).and(c.x.lessThan(int(LX))).and(c.z.lessThan(int(LZ))), () => {
        const uvw = vec3(c).add(0.5).div(vec3(LX, LY, LZ));
        const p = uvw.mul(vec3(NX, NY, NZ)).sub(0.5).mul(CELL).add(vec3(OX, OY, OZ)).toVar();
        const open = smoothstep(0.62, 0.3, texture3D(volTex, uvw).level(0).r).toVar();
        const L = (dx, dy, dz) => texture3DLoad(src, clamp(c.add(ivec3(dx, dy, dz)), ivec3(0), ivec3(LX - 1, LY - 1, LZ - 1)));
        const up = L(0, 1, 0), dn = L(0, -1, 0), a = L(1, 0, 0), b = L(-1, 0, 0), e = L(0, 0, 1), f = L(0, 0, -1);
        const latMax = max(max(a, b), max(e, f)), latAvg = a.a.add(b.a).add(e.a).add(f.a).mul(0.25);
        const sky = max(max(up.a.mul(mix(0.87, 1.0, smoothstep(0.1, 0.9, latAvg))), latMax.a.mul(0.66)), dn.a.mul(0.5)).mul(open).toVar();
        sky.assign(select(c.y.greaterThanEqual(int(LY - 2)), float(1), sky));
        const glow = max(max(up.rgb, dn.rgb), latMax.rgb).mul(0.79).mul(open).toVar();
        // sunlight landing on a surface is handed on as glow: one bounce, then it floods like the rest
        const dn0 = texture3D(volTex, uvw).level(0).r;
        const surf = smoothstep(0.04, 0.22, dn0).mul(smoothstep(0.7, 0.45, dn0));
        const lit = sunShadow(p, vec3(0), float(0), false);
        glow.assign(max(glow, U.sunColor.mul(vec3(0.5, 0.4, 0.28)).mul(surf.mul(lit).mul(U.bounce).mul(smoothstep(0.95, 0.55, sky)))));
        for (let k = 0; k < MAX_EMIT; k++) {
          const ep = UF.emitPos.element(k), ec = UF.emitCol.element(k);
          const d = length(p.sub(ep.xyz)).div(ep.w);
          glow.assign(max(glow, ec.rgb.mul(smoothstep(1.6, 0.2, d))));
        }
        textureStore(dst, uvec3(c), vec4(glow, sky));
      });
    })().compute(LX * LY * LZ).setName(name);
    this.kAB = mkPass(lightTex, lightTexB, 'lightAB');
    this.kBA = mkPass(lightTexB, lightTex, 'lightBA');
    // start from the height map: open sky above the land, dark below
    this.kInit = Fn(() => {
      const i = int(instanceIndex);
      const c = ivec3(i.mod(int(LX)), i.div(int(LX * LZ)), i.div(int(LX)).mod(int(LZ)));
      const uvw = vec3(c).add(0.5).div(vec3(LX, LY, LZ));
      const y = uvw.y.mul(NY).sub(0.5).mul(CELL).add(OY);
      const h = texture3D(volTex, uvw).level(0).r;
      const land = textureLoad(heightTex, ivec2(c.x.mul(int(2)), c.z.mul(int(2)))).r;
      const v = vec4(0, 0, 0, select(y.greaterThan(land).and(h.lessThan(0.5)), float(1), float(0)));
      textureStore(lightTex, uvec3(c), v);
    })().compute(LX * LY * LZ).setName('lightInit');
    this.kInitB = Fn(() => {
      const i = int(instanceIndex);
      const c = ivec3(i.mod(int(LX)), i.div(int(LX * LZ)), i.div(int(LX)).mod(int(LZ)));
      textureStore(lightTexB, uvec3(c), texture3DLoad(lightTex, c));
    })().compute(LX * LY * LZ).setName('lightInitB');
    this.flip = false;
    this.winX = 112; this.winZ = 112;

    // ---- shadow cameras
    this.sunCam = new THREE.OrthographicCamera(-70, 70, 70, -70, 1, 420);
    this.lampCam = new THREE.PerspectiveCamera(84, 1, 0.22, 70);
    for (const c of [this.sunCam, this.lampCam]) { c.coordinateSystem = THREE.WebGPUCoordinateSystem; c.updateProjectionMatrix(); }
    this.sunCam.layers.set(1); this.sunCam.layers.enable(2);
    this.lampCam.layers.set(1);
    this.depthMat = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    this.depthMat.colorNode = vec4(0, 0, 0, 1);
    this._m = new THREE.Matrix4(); this._v = new THREE.Vector3(); this._r = new THREE.Vector3(); this._u = new THREE.Vector3();
    this.range = 70;
  }

  async init() {
    const r = this.renderer, dev = r.backend.device;
    const b0 = U.bounce.value; U.bounce.value = 0;
    r.compute(this.kInit); r.compute(this.kInitB);
    this.W.ox.value = 0; this.W.oz.value = 0; this.W.wx.value = LX; this.W.wz.value = LZ;
    this.kAB.count = this.kBA.count = LX * LY * LZ;
    for (let i = 0; i < 14; i++) { r.compute(this.kAB); r.compute(this.kBA); if (i % 4 === 3) await dev.queue.onSubmittedWorkDone(); }
    await dev.queue.onSubmittedWorkDone();
    U.bounce.value = b0;
  }

  // one relaxation pass over the block around pos (two with n = 2, which leaves the result in the texture the materials read)
  relax(pos, n = 1) {
    const r = this.renderer, W = this.W;
    const cx = Math.floor((pos.x - OX) / CELL / 2), cz = Math.floor((pos.z - OZ) / CELL / 2);
    W.ox.value = Math.min(LX - this.winX, Math.max(0, cx - this.winX / 2)); W.oz.value = Math.min(LZ - this.winZ, Math.max(0, cz - this.winZ / 2));
    W.wx.value = this.winX; W.wz.value = this.winZ;
    this.kAB.count = this.kBA.count = this.winX * LY * this.winZ;
    for (let i = 0; i < n; i++) { r.compute(this.flip ? this.kBA : this.kAB); this.flip = !this.flip; }
  }
  settle(pos, n = 24) { if (this.flip) this.relax(pos, 1); this.relax(pos, n * 2); }

  // render both shadow maps
  shadows(scene, focus, sunDir, lampPos, lampDir) {
    const r = this.renderer, cam = this.sunCam, R = this.range;
    // sun: snap the centre to whole texels so the map does not swim
    const up = Math.abs(sunDir.y) > 0.98 ? this._u.set(1, 0, 0) : this._u.set(0, 1, 0);
    cam.position.set(0, 0, 0); cam.up.copy(up); cam.lookAt(this._v.copy(sunDir).negate()); cam.updateMatrixWorld();
    const texel = (2 * R) / SUN_SIZE;
    this._r.setFromMatrixColumn(cam.matrixWorld, 0); this._u.setFromMatrixColumn(cam.matrixWorld, 1);
    const fx = Math.round(focus.dot(this._r) / texel) * texel, fy = Math.round(focus.dot(this._u) / texel) * texel, fz = focus.dot(sunDir);
    cam.position.copy(this._r).multiplyScalar(fx).addScaledVector(this._u, fy).addScaledVector(sunDir, fz + 210);
    cam.left = -R; cam.right = R; cam.top = R; cam.bottom = -R; cam.updateProjectionMatrix();
    cam.updateMatrixWorld(); cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    U.sunVP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    const lc = this.lampCam;
    lc.position.copy(lampPos); lc.up.set(0, 1, 0); if (Math.abs(lampDir.y) > 0.97) lc.up.set(1, 0, 0);
    lc.lookAt(this._v.copy(lampPos).add(lampDir)); lc.updateMatrixWorld(); lc.matrixWorldInverse.copy(lc.matrixWorld).invert();
    U.lampVP.value.multiplyMatrices(lc.projectionMatrix, lc.matrixWorldInverse);
    U.lampPos.value.copy(lampPos); U.lampDir.value.copy(lampDir);

    const prev = scene.overrideMaterial, bg = scene.background;
    scene.overrideMaterial = this.depthMat; scene.background = null;
    r.setRenderTarget(sunRT); r.render(scene, cam);
    if (U.lampOn.value > 0.01) { r.setRenderTarget(lampRT); r.render(scene, lc); }
    r.setRenderTarget(null);
    scene.overrideMaterial = prev; scene.background = bg;
  }
}
