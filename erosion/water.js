// Erosion: water you can see. The surface is the same grid as the land, lifted by the depth field:
// colour and opacity from depth and from the silt in suspension, ripples carried along the velocity
// field (two flow-map phases cross-faded), foam where shallow water runs fast, sky reflection and sun
// glint. Rain is a few thousand streaks falling where the sim is being rained on, under a soft cloud.
import * as THREE from 'three/webgpu';
import {
  Fn, float, vec2, vec3, vec4, texture, uniform, select, sin, cos, exp, pow, max, min, mix, clamp, smoothstep, dot,
  normalize, length, abs, fract, reflect, positionGeometry, positionWorld, cameraPosition, screenUV, Discard,
  instanceIndex, hash, uint, varying, uv,
} from 'three/tsl';
import { WORLD } from './sim.js';
import { U, noiseTex, skyColor, haze } from './terrain.js';

const lin = (hex) => { const c = new THREE.Color(hex); return vec3(c.r, c.g, c.b); };

export class Water {
  constructor(sim, terrain) {
    this.sim = sim;
    const N = sim.N, cw = WORLD / N, e = 1 / N, { T0, T1, TL } = sim;
    const mat = new THREE.MeshBasicNodeMaterial({ fog: false, transparent: true, depthWrite: false });
    mat.positionNode = Fn(() => {
      const t = texture(T0, positionGeometry.xz.div(WORLD)).level(0);
      // dry vertices sink a little under the land so the sheet never z-fights with it
      return vec3(positionGeometry.x, t.x.add(t.y).add(t.z).sub(smoothstep(0.06, 0.0, t.z).mul(0.3)), positionGeometry.z);
    })();
    const S = (p) => { const t = texture(T0, p); return t.x.add(t.y).add(t.z); };
    mat.colorNode = Fn(() => {
      Discard(screenUV.x.lessThan(U.wipe));
      const w = positionWorld.xz.toVar();
      const uvw = w.div(WORLD).toVar();
      const t0 = texture(T0, uvw).toVar();
      const d = t0.z.toVar();
      Discard(d.lessThan(0.02));
      const t1 = texture(T1, uvw).toVar();
      const vel = t1.xy.toVar(), speed = length(vel).toVar();
      const lm = texture(TL, uvw).toVar();
      const toCam = cameraPosition.sub(positionWorld);
      const dist = length(toCam), V = toCam.div(dist);

      // --- ripples carried by the flow
      const ph = U.time.mul(0.45);
      const p0 = fract(ph), p1 = fract(ph.add(0.5));
      const flow = vel.mul(1.1);
      const sc = 0.11;
      const rA = texture(noiseTex, w.mul(sc).sub(flow.mul(p0).mul(sc))).toVar();
      const rB = texture(noiseTex, w.mul(sc).add(0.43).sub(flow.mul(p1).mul(sc))).toVar();
      const wA = abs(p0.mul(2).sub(1)).oneMinus();
      const rip = mix(rB, rA, wA).toVar();
      const breeze = texture(noiseTex, w.mul(0.05).add(vec2(U.time.mul(0.011), U.time.mul(0.007)))).gb.sub(0.5)
        .add(texture(noiseTex, w.mul(0.19).sub(vec2(U.time.mul(0.017), U.time.mul(-0.012)))).gb.sub(0.5));
      const ripAmp = smoothstep(0.1, 5, speed).mul(0.5).add(0.02);
      // the surface's own slope, flattened where the film is thin and hugs the ground
      const g = vec2(S(uvw.sub(vec2(e, 0))).sub(S(uvw.add(vec2(e, 0)))), S(uvw.sub(vec2(0, e))).sub(S(uvw.add(vec2(0, e))))).div(2 * cw).mul(smoothstep(0.02, 0.4, d));
      const Nn = normalize(vec3(g.x.add(rip.g.sub(0.5).mul(ripAmp)).add(breeze.x.mul(0.07)), 1, g.y.add(rip.b.sub(0.5).mul(ripAmp)).add(breeze.y.mul(0.07)))).toVar();
      const NdV = max(dot(Nn, V), 0);

      // --- body: clear over shallows, deep blue-green with depth, brown with silt
      const silt = clamp(t1.z.div(max(d, 0.03)).mul(0.35), 0, 1).toVar();
      const trans = exp(d.mul(-0.33));
      const clear = mix(lin('#0e4266'), lin('#49b0aa'), trans);
      const sunUp = max(U.sunDir.y, 0.05);
      const bodyLight = U.sunColor.mul(sunUp.mul(lm.x).mul(0.75)).add(U.ambient.mul(lm.y.mul(0.6).add(0.9)));
      const body = mix(clear, lin('#b39468'), silt.mul(0.8)).mul(bodyLight);

      // --- reflection and glint
      const F = pow(float(1).sub(NdV), 5).mul(0.9).add(0.1);
      const R = reflect(V.negate(), Nn).toVar(); R.y.assign(abs(R.y));
      const sky = skyColor(normalize(R), 0).mul(lm.y.mul(0.35).add(0.65));
      const Hh = normalize(U.sunDir.add(V));
      const glint = pow(max(dot(Nn, Hh), 0), 700).mul(5).add(pow(max(dot(Nn, Hh), 0), 120).mul(0.02)).mul(lm.x);

      // --- foam: fast, shallow, broken water
      const fm = mix(rB.r, rA.r, wA);
      const rough = smoothstep(3.4, 10, speed.mul(smoothstep(2.0, 0.2, d).mul(0.6).add(0.4))).mul(smoothstep(0.06, 0.25, d));
      const foam = smoothstep(0.62, 0.3, fm.add(float(1).sub(rough).mul(0.6))).mul(rough).mul(0.8).toVar();
      const foamCol = U.sunColor.mul(sunUp.mul(lm.x).mul(0.85)).add(U.ambient.mul(0.95));

      const edge = smoothstep(0.02, 0.1, d);
      const opacity = mix(float(1).sub(exp(d.mul(-1.6)).mul(0.9)), float(0.97), silt.mul(0.8));
      const col = mix(body, sky, F).add(U.sunColor.mul(glint)).toVar();
      const alpha = max(max(opacity, F), glint.min(1)).toVar();
      col.assign(mix(col, foamCol, foam.mul(0.9)));
      alpha.assign(max(alpha, foam.mul(0.9)).mul(edge));

      const bd = length(w.sub(U.brush.xy));
      const ring = float(1).sub(smoothstep(U.ringW.mul(0.5), U.ringW, abs(bd.sub(U.brush.z)))).mul(U.brush.w);
      col.assign(mix(col, U.brushColor, ring.mul(0.85)));
      return vec4(haze(col, positionWorld), max(alpha, ring.mul(0.85)));
    })();
    this.mesh = new THREE.Mesh(terrain.geometry, mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 2;

    // the sea and any lake cut by the rim, seen in section
    const wall = new THREE.MeshBasicNodeMaterial({ fog: false, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    wall.positionNode = Fn(() => {
      const t = texture(T0, positionGeometry.xz.div(WORLD)).level(0);
      return vec3(positionGeometry.x, t.x.add(t.y).add(t.z.mul(positionGeometry.y)), positionGeometry.z);
    })();
    wall.colorNode = Fn(() => {
      Discard(screenUV.x.lessThan(U.wipe));
      const t = texture(T0, positionWorld.xz.div(WORLD));
      Discard(t.z.lessThan(0.05));
      const below = t.x.add(t.y).add(t.z).sub(positionWorld.y);
      const col = mix(lin('#3c9a96'), lin('#0c3048'), float(1).sub(exp(below.mul(-0.09)))).mul(U.sunColor.mul(max(U.sunDir.y, 0.05).mul(0.7)).add(U.ambient));
      return vec4(haze(col, positionWorld), 0.86);
    })();
    this.walls = new THREE.Mesh(terrain.walls.geometry, wall);
    this.walls.frustumCulled = false; this.walls.renderOrder = 3;

    this.rain = this._rain(T0);
    this.cloud = this._cloud(T0);
    this.group = new THREE.Group();
    this.group.add(this.mesh, this.walls, this.rain, this.cloud);
  }

  _rain(T0) {
    const COUNT = 7000;
    this.rainU = { right: uniform(new THREE.Vector3(1, 0, 0)), nAll: uniform(0), nCloud: uniform(0) };
    const R = this.rainU;
    const mat = new THREE.MeshBasicNodeMaterial({ fog: false, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const fi = float(instanceIndex);
    const r1 = hash(instanceIndex), r2 = hash(instanceIndex.add(uint(7919))), r3 = hash(instanceIndex.add(uint(104729)));
    const HALF = COUNT / 2;                               // first half falls from the cloud, second half everywhere
    const inCloud = fi.lessThan(HALF);
    const live = select(inCloud, fi.lessThan(R.nCloud), fi.sub(HALF).lessThan(R.nAll));
    const fall = fract(r3.add(U.time.mul(r1.mul(0.25).add(0.95))));
    const vFall = varying(fall, 'vFall');
    mat.positionNode = Fn(() => {
      const ang = r1.mul(6.2832), rad = pow(r2, 0.5).mul(U.cloud.z).mul(1.05);
      const xz = select(inCloud, U.cloud.xy.add(vec2(cos(ang), sin(ang)).mul(rad)), vec2(r1, r2).mul(WORLD)).toVar();
      const t = texture(T0, xz.div(WORLD)).level(0);
      const ground = t.x.add(t.y).add(t.z);
      const top = select(inCloud, ground.add(150), float(330));
      const y = mix(top, ground, fall);
      const scale = select(live, float(1), float(0));
      return vec3(xz.x, y, xz.y).add(R.right.mul(positionGeometry.x.mul(scale))).add(vec3(0.05, 1, 0.02).mul(positionGeometry.y.mul(scale)));
    })();
    mat.colorNode = Fn(() => {
      Discard(screenUV.x.lessThan(U.wipe));
      const a = smoothstep(0.0, 0.08, vFall).mul(smoothstep(1.0, 0.9, vFall)).mul(float(1).sub(abs(uv().x.sub(0.5)).mul(2)));
      return vec4(U.ambient.add(U.sunColor.mul(0.5)).mul(vec3(0.85, 0.92, 1.0)), a.mul(0.26));
    })();
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 10), mat);
    m.count = COUNT; m.frustumCulled = false; m.renderOrder = 6;
    this.rainCount = HALF;
    return m;
  }

  _cloud(T0) {
    const mat = new THREE.MeshBasicNodeMaterial({ fog: false, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    mat.positionNode = Fn(() => {
      const t = texture(T0, U.cloud.xy.div(WORLD)).level(0);
      const c = vec3(U.cloud.x, t.x.add(t.y).add(t.z).add(150), U.cloud.y);
      return c.add(vec3(positionGeometry.x.mul(U.cloud.z).mul(1.5), positionGeometry.y.mul(8), positionGeometry.z.mul(U.cloud.z).mul(1.5)));
    })();
    mat.colorNode = Fn(() => {
      Discard(screenUV.x.lessThan(U.wipe));
      const p = uv().sub(0.5).mul(2);
      const n = texture(noiseTex, uv().mul(0.9).add(vec2(U.time.mul(0.02), 0))).r.add(texture(noiseTex, uv().mul(2.3).sub(vec2(0, U.time.mul(0.03)))).a.mul(0.5));
      const a = smoothstep(1.0, 0.25, length(p).add(n.sub(0.75).mul(0.5))).mul(U.cloud.w);
      const col = mix(vec3(0.34, 0.37, 0.43), vec3(0.8, 0.82, 0.86), n.sub(0.4)).mul(U.ambient.mul(1.6).add(U.sunColor.mul(0.5)));
      return vec4(col, a.mul(0.82));
    })();
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), mat);
    m.frustumCulled = false; m.renderOrder = 7;
    return m;
  }

  // rainAll and cloud are 0..1
  update(camera, rainAll, cloud) {
    this.rainU.right.value.setFromMatrixColumn(camera.matrixWorld, 0);
    this.rainU.nAll.value = Math.round(this.rainCount * Math.min(1, rainAll * 1.4));
    this.rainU.nCloud.value = Math.round(this.rainCount * 0.5 * cloud);
    this.rain.visible = rainAll > 0 || cloud > 0.01;
    this.cloud.visible = cloud > 0.01;
  }
}
