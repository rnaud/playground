// Tidewater: bell buoys. Each rides the sea on its own probe, carries a lantern, and is rung by sailing close.
import * as THREE from 'three/webgpu';
import { uv, length, smoothstep, uniform, vec3, float } from 'three/tsl';

export const BUOY_COUNT = 8;
const RING_RADIUS = 7.5;

function buildBuoy() {
  const g = new THREE.Group();
  const red = new THREE.MeshStandardMaterial({ color: 0xb8332a, roughness: 0.5 });
  const white = new THREE.MeshStandardMaterial({ color: 0xece5d2, roughness: 0.55 });
  const iron = new THREE.MeshStandardMaterial({ color: 0x2b2f33, roughness: 0.6, metalness: 0.5 });
  const brass = new THREE.MeshStandardMaterial({ color: 0xc9a24a, roughness: 0.3, metalness: 0.85 });
  const add = (geo, mat, y, parent = g) => { const m = new THREE.Mesh(geo, mat); m.position.y = y; m.castShadow = true; parent.add(m); return m; };
  add(new THREE.CylinderGeometry(1.0, 0.8, 0.5, 20), red, -0.05);
  add(new THREE.CylinderGeometry(1.02, 1.02, 0.16, 20), white, 0.28);
  add(new THREE.CylinderGeometry(0.72, 1.0, 0.3, 20), red, 0.5);
  add(new THREE.CylinderGeometry(0.2, 0.3, 1.4, 8), iron, -0.9);                // counterweight stem
  for (let i = 0; i < 4; i++) {                                                  // cage
    const a = i / 4 * Math.PI * 2 + Math.PI / 4;
    const leg = add(new THREE.CylinderGeometry(0.035, 0.045, 2.15, 6), iron, 1.62);
    leg.position.x = Math.cos(a) * 0.36; leg.position.z = Math.sin(a) * 0.36;
    leg.rotation.z = Math.cos(a) * 0.24; leg.rotation.x = -Math.sin(a) * 0.24;
  }
  add(new THREE.CylinderGeometry(0.2, 0.2, 0.06, 12), iron, 2.66);
  const bell = new THREE.Group(); bell.position.y = 2.1; g.add(bell);
  const cup = add(new THREE.CylinderGeometry(0.1, 0.27, 0.42, 14, 1, true), brass, -0.28, bell); cup.material.side = THREE.DoubleSide;
  add(new THREE.SphereGeometry(0.11, 10, 8), brass, -0.07, bell);
  add(new THREE.SphereGeometry(0.06, 8, 6), iron, -0.52, bell);
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xff8030 });
  const lamp = add(new THREE.SphereGeometry(0.17, 12, 10), lampMat, 2.86); lamp.castShadow = false;
  add(new THREE.ConeGeometry(0.22, 0.18, 10), iron, 3.08);
  return { group: g, bell, lampMat };
}

export class Buoys {
  constructor(scene, firstProbe) {
    this.first = firstProbe;
    this.list = [];
    this.rung = 0; this.rounds = 0;
    this.onRing = null; this.onToll = null; this.onAll = null;
    for (let i = 0; i < BUOY_COUNT; i++) {
      const b = buildBuoy();
      const col = uniform(new THREE.Vector3(1, 0.5, 0.2));
      const gm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
      const d = length(uv().sub(0.5)).mul(2);
      gm.colorNode = vec3(col);
      gm.opacityNode = smoothstep(1.0, 0.0, d).pow(2.6).add(smoothstep(0.22, 0.0, d).mul(0.8));
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), gm);
      glow.renderOrder = 30; glow.frustumCulled = false;
      scene.add(b.group); scene.add(glow);
      this.list.push({ ...b, glow, col, x: 0, z: 0, y: 0, rung: false, pulse: 0, swing: 0, vSwing: 0, phase: Math.random() * 6.28, toll: 2 + Math.random() * 6, ringAnim: 0, up: new THREE.Vector3(0, 1, 0) });
    }
    this.scatter(0, 0, 0.9);
    this._n = new THREE.Vector3(); this._q = new THREE.Quaternion(); this._up = new THREE.Vector3(0, 1, 0);
  }

  // lay a new field of buoys around a point, the first one close along the given heading
  scatter(cx, cz, heading) {
    this.rung = 0;
    this.list.forEach((b, i) => {
      const a = heading + (i === 0 ? 0.12 : (i / BUOY_COUNT) * Math.PI * 2 + (Math.random() - 0.5) * 0.5);
      const r = i === 0 ? 95 : 150 + Math.random() * 330;
      b.x = cx + Math.cos(a) * r; b.z = cz + Math.sin(a) * r;
      b.rung = false; b.ringAnim = 0;
    });
  }

  writeProbes(ocean) { this.list.forEach((b, i) => ocean.setProbe(this.first + i, b.x, b.z)); }

  nearest(x, z) {
    let best = null, bd = 1e9;
    for (const b of this.list) if (!b.rung) { const d = Math.hypot(b.x - x, b.z - z); if (d < bd) { bd = d; best = b; } }
    return best ? { buoy: best, dist: bd } : null;
  }

  update(dt, time, ocean, boat, camera, storm) {
    const slope = new THREE.Vector2();
    this.list.forEach((b, i) => {
      b.y = ocean.height(this.first + i);
      ocean.slope(this.first + i, slope);
      this._n.set(-slope.x, 1, -slope.y).normalize();
      b.up.lerp(this._n, 1 - Math.exp(-dt * 3)).normalize();
      this._q.setFromUnitVectors(this._up, b.up);
      b.group.position.set(b.x, b.y + 0.12, b.z);
      b.group.quaternion.copy(this._q);
      // the bell swings with the rocking
      b.vSwing += (-b.swing * 30 - b.vSwing * 1.2 + (slope.x + slope.y) * 14) * dt; b.swing += b.vSwing * dt;
      b.bell.rotation.z = Math.max(-0.6, Math.min(0.6, b.swing));
      const dist = Math.hypot(b.x - boat.x, b.z - boat.z);
      if (dist < 2.6 && dist > 0.01) {                    // fend off: the hull slides round the float
        const push = (2.6 - dist) / dist;
        boat.x -= (b.x - boat.x) * push; boat.z -= (b.z - boat.z) * push;
        boat.speed *= Math.exp(-dt * 2.5);
      }
      if (!b.rung && dist < RING_RADIUS) {
        b.rung = true; b.ringAnim = 1; this.rung++;
        if (this.onRing) this.onRing(b, i, this.rung);
        if (this.rung === BUOY_COUNT && this.onAll) this.onAll();
      }
      // unrung buoys toll now and then when the sea rocks them, quieter with distance
      b.toll -= dt * (0.5 + storm * 1.6 + Math.abs(b.vSwing) * 0.6);
      if (b.toll <= 0) { b.toll = 2.5 + Math.random() * 5; if (dist < 220 && this.onToll) this.onToll(b, i, dist); }
      b.ringAnim = Math.max(0, b.ringAnim - dt * 0.6);
      // lantern: a slow amber blink until rung, then a steady gold
      const blink = 0.35 + 0.65 * Math.pow(Math.max(0, Math.sin(time * 1.6 + b.phase)), 6);
      const k = b.rung ? 1.5 + b.ringAnim * 4 : blink;
      b.intensity = k;
      if (b.rung) { b.lampMat.color.setRGB(1.0 * k * 3, 0.78 * k * 3, 0.36 * k * 3); b.col.value.set(1.0, 0.74, 0.32).multiplyScalar(0.5 * k); }
      else { b.lampMat.color.setRGB(1.0 * k * 3.5, 0.34 * k * 3.5, 0.10 * k * 3.5); b.col.value.set(1.0, 0.36, 0.12).multiplyScalar(0.75 * k); }
      // a glow that stays findable from far off
      const cd = camera.position.distanceTo(b.group.position);
      const s = Math.max(2.4, cd * 0.03) * (1 + b.ringAnim * 2.5);
      b.glow.position.copy(b.group.position).addScaledVector(b.up, 2.86);
      b.glow.quaternion.copy(camera.quaternion);
      b.glow.scale.setScalar(s);
    });
  }

  // fill the water shader's lantern slots: nearest buoys first
  fillLanterns(slots, startIndex, camera) {
    const sorted = this.list.slice().sort((a, b) => camera.position.distanceToSquared(a.group.position) - camera.position.distanceToSquared(b.group.position));
    for (let i = startIndex; i < slots.length; i++) {
      const b = sorted[i - startIndex];
      if (b) slots[i].set(b.glow.position.x, b.glow.position.y, b.glow.position.z, (b.rung ? 0.4 : 0.5) * b.intensity);
      else slots[i].w = 0;
    }
  }
}
