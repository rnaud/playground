// Erosion: hands on the land. The pointer's ray is intersected with the heightfield on the GPU (the sim's
// probe pass) and read back a frame later; the brush follows that point. Springs are kept here and shown
// as survey pins that ride the surface as it wears down.
import * as THREE from 'three/webgpu';
import { Fn, float, vec3, vec4, texture, uniformArray, instanceIndex, positionGeometry, positionWorld, select, screenUV, Discard, max, dot, normalize } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WORLD, BASE, MAX_SPRINGS } from './sim.js';
import { U, haze } from './terrain.js';

export const TOOLS = {
  orbit: { mode: 0, color: '#ffffff', label: 'Look' },
  raise: { mode: 1, color: '#e0703a', label: 'Raise' },
  lower: { mode: 2, color: '#3a2a22', label: 'Lower' },
  smooth: { mode: 3, color: '#f3ead2', label: 'Smooth' },
  rain: { mode: 4, color: '#8fd0ee', label: 'Rain cloud' },
  spring: { mode: 0, color: '#35c5d8', label: 'Spring' },
  drain: { mode: 5, color: '#b58ad6', label: 'Drain' },
};
const SPRING_R = 3.2;

export class Tools {
  constructor(sim, camera) {
    this.sim = sim; this.camera = camera;
    this.tool = 'rain'; this.radius = 46; this.strength = 0.5;
    this.ndc = new THREE.Vector2(0, 0); this.pointerIn = false;
    this.pick = { x: WORLD / 2, y: 0, z: WORLD / 2, hit: false };
    this.down = false; this.state = 'idle'; this.downFrame = 0;      // idle | pending | brush | orbit
    this.frame = 0; this.probeFrame = -1;
    this.springs = [];                                               // { x, z, rate }
    this.sculpting = 0; this.raining = 0;
    this.onSprings = () => {};
    this.onOrbit = () => {};
    this._ray = new THREE.Raycaster();
    this._box = new THREE.Box3(new THREE.Vector3(0, BASE, 0), new THREE.Vector3(WORLD, 420, WORLD));
    this._v = new THREE.Vector3(); this._v2 = new THREE.Vector3();
    this.pins = this._pins();
  }

  _pins() {
    const pole = new THREE.CylinderGeometry(0.35, 0.35, 16, 6).translate(0, 8, 0);
    const head = new THREE.SphereGeometry(2.1, 14, 10).translate(0, 17.5, 0);
    const geo = mergeGeometries([pole, head]);
    const su = uniformArray(this.sim.springs);
    const hs = this.sim.hs;
    const mat = new THREE.MeshBasicNodeMaterial({ fog: false });
    const sp = su.element(instanceIndex);
    mat.positionNode = Fn(() => {
      const xz = sp.xy.div(hs);
      const t = texture(this.sim.T0, xz.div(WORLD)).level(0);
      const on = select(sp.z.greaterThan(0), float(1), float(0));
      return vec3(xz.x, t.x.add(t.y).add(t.z), xz.y).add(positionGeometry.mul(on));
    })();
    mat.colorNode = Fn(() => {
      Discard(screenUV.x.lessThan(U.wipe));
      const isHead = positionGeometry.y.greaterThan(15.2);
      const n = normalize(positionGeometry.sub(vec3(0, 17.5, 0)));
      const lit = max(dot(n, U.sunDir), 0).mul(0.8).add(0.45);
      const col = select(isHead, vec3(0.05, 0.55, 0.75).mul(lit).mul(U.sunColor.mul(0.45)), vec3(0.08, 0.07, 0.06));
      return vec4(haze(col, positionWorld), 1);
    })();
    const m = new THREE.Mesh(geo, mat);
    m.count = MAX_SPRINGS; m.frustumCulled = false;
    return m;
  }

  setTool(t) { if (TOOLS[t]) { this.tool = t; this.state = 'idle'; this.down = false; } }

  // ---- springs
  _syncSprings() {
    for (let i = 0; i < MAX_SPRINGS; i++) {
      const s = this.springs[i];
      if (s) this.sim.setSpring(i, s.x, s.z, s.rate, SPRING_R); else this.sim.setSpring(i, 0, 0, 0, 1);
    }
    this.onSprings(this.springs.length);
  }
  addSpring(x, z, rate = 0.5) { if (this.springs.length >= MAX_SPRINGS) this.springs.shift(); this.springs.push({ x, z, rate }); this._syncSprings(); }
  clearSprings() { this.springs.length = 0; this._syncSprings(); }
  toggleSpring(x, z) {
    const near = this.springs.findIndex((s) => Math.hypot(s.x - x, s.z - z) < Math.max(14, this.radius * 0.5));
    if (near >= 0) { this.springs.splice(near, 1); this._syncSprings(); return false; }
    this.addSpring(x, z, 0.5 + this.strength * 3.4); return true;
  }

  // ---- pointer
  pointerDown() { this.down = true; this.state = 'pending'; this.downFrame = this.frame; }
  pointerUp() { this.down = false; this.state = 'idle'; }

  // called once per frame before the sim's passes; dt in real seconds
  update(dt) {
    const sim = this.sim, cam = this.camera, u = sim.u;
    this.frame++;
    // the result of an earlier probe
    if (sim.probesReady) {
      const p = sim.probes;
      this.pick.hit = p[3] > 0.5;
      if (this.pick.hit) { this.pick.x = p[0]; this.pick.y = p[1]; this.pick.z = p[2]; }
      this.probeFrame = sim.probeStamp ?? this.frame;
    }
    // this frame's ray
    this._ray.setFromCamera(this.ndc, cam);
    const ray = this._ray.ray;
    u.rayO.value.copy(ray.origin); u.rayD.value.copy(ray.direction);
    const a = ray.intersectBox(this._box, this._v);
    if (a) {
      const t0 = ray.origin.distanceTo(a);
      const inside = this._box.containsPoint(ray.origin);
      // far side: march to where the ray leaves the box
      this._v2.copy(ray.direction).multiplyScalar(5000).add(ray.origin);
      const back = new THREE.Ray(this._v2.clone(), ray.direction.clone().negate()).intersectBox(this._box, new THREE.Vector3());
      const t1 = back ? ray.origin.distanceTo(back) : t0 + 2000;
      u.rayT.value.set(inside ? 0 : t0, Math.max(t1, (inside ? 0 : t0) + 1));
    } else u.rayT.value.set(0, 0.001);
    sim.probeStampNext = this.frame;

    if (this.state === 'pending' && this.probeFrame > this.downFrame) {
      if (this.tool === 'orbit' || !this.pick.hit) { this.state = 'orbit'; this.onOrbit(); }
      else {
        this.state = 'brush';
        if (this.tool === 'spring') this.toggleSpring(this.pick.x, this.pick.z);
      }
    }
    const T = TOOLS[this.tool];
    let sculpt = 0, rain = 0;
    if (this.state === 'brush' && this.pick.hit && T.mode) {
      const s = this.strength, k = Math.min(dt, 0.05);
      const amount = T.mode === 1 || T.mode === 2 ? s * 70 * k : T.mode === 3 ? Math.min(0.7, s * 22 * k) : T.mode === 4 ? s * 1.6 * k : Math.min(1, s * 14 * k);
      sim.brush(T.mode, this.pick.x, this.pick.z, this.radius, amount);
      if (T.mode <= 3) sculpt = 1; else if (T.mode === 4) rain = 1;
    }
    this.sculpting += (sculpt - this.sculpting) * Math.min(1, dt * 10);
    this.raining += (rain - this.raining) * Math.min(1, dt * 5);

    // what the shaders draw
    const show = this.tool !== 'orbit' && this.pick.hit && (this.pointerIn || this.state === 'brush') && this.state !== 'orbit';
    U.brush.value.set(this.pick.x, this.pick.z, this.tool === 'spring' ? 9 : this.radius, show ? 1 : 0);
    U.brushColor.value.set(T.color);
    if (rain || this.raining < 0.02) U.cloud.value.set(this.pick.x, this.pick.z, this.radius, this.raining);
    else U.cloud.value.w = this.raining;
  }
}
