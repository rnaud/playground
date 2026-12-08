// Undermine: what flies. Dust puffs (camera-facing, lit where they hang), chunks of debris that bounce off the
// same density field you walk on, sparks off rock and concrete, and water: spray from a burst main, drips.
// (Adapted from Burrow's fx.)
import * as THREE from 'three/webgpu';
import { Fn, If, Discard, vec3, vec4, attribute, positionGeometry, positionWorld, normalWorld, varying, normalize, smoothstep, length } from 'three/tsl';
import { U, MAT_COLORS } from './env.js';
import { shade } from './materials.js';

export class FX {
  constructor(world) {
    this.world = world; this.group = new THREE.Group();
    const ND = this.ND = 420;
    this.d = { p: new Float32Array(ND * 4), c: new Float32Array(ND * 4), v: new Float32Array(ND * 3), life: new Float32Array(ND), max: new Float32Array(ND), size: new Float32Array(ND), grav: new Float32Array(ND), glow: new Uint8Array(ND), next: 0 };
    const dg = new THREE.PlaneGeometry(2, 2);
    this.dPos = new THREE.InstancedBufferAttribute(this.d.p, 4); this.dCol = new THREE.InstancedBufferAttribute(this.d.c, 4);
    this.dPos.setUsage(THREE.DynamicDrawUsage); this.dCol.setUsage(THREE.DynamicDrawUsage);
    dg.setAttribute('ipos', this.dPos); dg.setAttribute('icol', this.dCol);
    const dm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
    const ip = attribute('ipos', 'vec4'), ic = attribute('icol', 'vec4');
    dm.positionNode = ip.xyz.add(U.camRot.mul(vec3(positionGeometry.xy, 0)).mul(ip.w));
    const lit = shade(ip.xyz, vec3(0, 0, 0), ic.rgb, { soft: false, wrap: 1 });
    // sparks carry their own light: icol.a above 1 marks them
    const vLit = varying(ic.a.greaterThan(1.5).select(ic.rgb.mul(6), lit.add(ic.rgb.mul(0.02))), 'vDustLit');
    const vUV = varying(positionGeometry.xy, 'vDustUV'), vA = varying(ic.a.greaterThan(1.5).select(ic.a.sub(2), ic.a), 'vDustA');
    dm.colorNode = vLit; dm.opacityNode = smoothstep(1, 0.1, length(vUV)).mul(vA);
    const dust = this.dust = new THREE.Mesh(dg, dm); dust.count = ND; dust.frustumCulled = false; dust.renderOrder = 8;
    this.group.add(dust);
    const NB = this.NB = 160;
    this.b = { p: new Float32Array(NB * 3), v: new Float32Array(NB * 3), w: new Float32Array(NB * 3), q: [], life: new Float32Array(NB), size: new Float32Array(NB), next: 0 };
    for (let i = 0; i < NB; i++) this.b.q.push(new THREE.Quaternion());
    const bg = new THREE.IcosahedronGeometry(1, 0);
    const pa = bg.getAttribute('position'); for (let i = 0; i < pa.count; i++) { const k = 0.75 + Math.abs(Math.sin(i * 12.3)) * 0.5; pa.setXYZ(i, pa.getX(i) * k, pa.getY(i) * k * 0.8, pa.getZ(i) * k); } bg.computeVertexNormals();
    this.bCol = new THREE.InstancedBufferAttribute(new Float32Array(NB * 3), 3); this.bCol.setUsage(THREE.DynamicDrawUsage); bg.setAttribute('icol', this.bCol);
    const bm = new THREE.MeshBasicNodeMaterial({ fog: false });
    bm.colorNode = Fn(() => { If(U.xray.greaterThan(0.5).and(positionWorld.z.lessThan(U.cutZ)), () => { Discard(); }); return vec4(shade(positionWorld, normalize(normalWorld), attribute('icol', 'vec3'), { soft: false }), 1); })();
    const deb = this.debris = new THREE.InstancedMesh(bg, bm, NB); deb.frustumCulled = false;
    this._M = new THREE.Matrix4(); this._s = new THREE.Vector3(); this._p = new THREE.Vector3(); this._g = new THREE.Vector3(); this._dq = new THREE.Quaternion();
    for (let i = 0; i < NB; i++) { this._M.makeScale(0, 0, 0); deb.setMatrixAt(i, this._M); }
    this.group.add(deb);
    this.jets = [];
  }

  _spawn(x, y, z, vx, vy, vz, life, size, r, g, b, a, grav = 0) {
    const d = this.d, i = d.next; d.next = (d.next + 1) % this.ND;
    d.p[i * 4] = x; d.p[i * 4 + 1] = y; d.p[i * 4 + 2] = z; d.v[i * 3] = vx; d.v[i * 3 + 1] = vy; d.v[i * 3 + 2] = vz;
    d.max[i] = d.life[i] = life; d.size[i] = size; d.grav[i] = grav;
    d.c[i * 4] = r; d.c[i * 4 + 1] = g; d.c[i * 4 + 2] = b; d.glow[i] = a > 1.5 ? 1 : 0; d.c[i * 4 + 3] = 0;
  }
  puff(pos, n, mat, spread = 0.6, speed = 1) {
    const c = MAT_COLORS[mat] || MAT_COLORS[1];
    for (let k = 0; k < n; k++) {
      const l = 1.3 + Math.random() * 0.5;
      this._spawn(pos.x + (Math.random() - 0.5) * spread, pos.y + (Math.random() - 0.5) * spread, pos.z + (Math.random() - 0.5) * spread,
        (Math.random() - 0.5) * 1.4 * speed, (Math.random() * 0.8 + 0.05) * speed, (Math.random() - 0.5) * 1.4 * speed,
        1.4 + Math.random() * 2.0, 0.18 + Math.random() * 0.32, c[0] * l + 0.04, c[1] * l + 0.04, c[2] * l + 0.04, 1);
    }
  }
  // a thin fall of grit from a ceiling: footsteps overhead, a ceiling about to go
  trickle(pos, n, mat = 1) {
    const c = MAT_COLORS[mat] || MAT_COLORS[1];
    for (let k = 0; k < n; k++) this._spawn(pos.x + (Math.random() - 0.5) * 0.9, pos.y, pos.z + (Math.random() - 0.5) * 0.9, 0, -0.2, 0, 1.4, 0.035 + Math.random() * 0.04, c[0] * 1.6, c[1] * 1.6, c[2] * 1.6, 1, 6);
  }
  sparks(pos, n, dir) {
    for (let k = 0; k < n; k++) this._spawn(pos.x, pos.y, pos.z, dir.x * 3 + (Math.random() - 0.5) * 4, dir.y * 3 + Math.random() * 3, dir.z * 3 + (Math.random() - 0.5) * 4, 0.25 + Math.random() * 0.3, 0.02 + Math.random() * 0.02, 1.0, 0.6, 0.25, 3, 9);
  }
  spray(pos, dir, n) {
    for (let k = 0; k < n; k++) this._spawn(pos.x, pos.y, pos.z, dir.x * 4 + (Math.random() - 0.5) * 1.5, dir.y * 4 + (Math.random() - 0.2) * 2, dir.z * 4 + (Math.random() - 0.5) * 1.5, 0.6 + Math.random() * 0.5, 0.05 + Math.random() * 0.06, 0.5, 0.6, 0.62, 1.8, 9);
  }
  chunks(pos, n, mat, dir, speed = 3, spread = 0.4) {
    const b = this.b, c = MAT_COLORS[mat] || MAT_COLORS[1];
    for (let k = 0; k < n; k++) {
      const i = b.next; b.next = (b.next + 1) % this.NB;
      b.p[i * 3] = pos.x + (Math.random() - 0.5) * spread; b.p[i * 3 + 1] = pos.y + (Math.random() - 0.5) * spread; b.p[i * 3 + 2] = pos.z + (Math.random() - 0.5) * spread;
      b.v[i * 3] = dir.x * speed + (Math.random() - 0.5) * speed; b.v[i * 3 + 1] = dir.y * speed + Math.random() * speed * 0.6; b.v[i * 3 + 2] = dir.z * speed + (Math.random() - 0.5) * speed;
      b.w[i * 3] = (Math.random() - 0.5) * 14; b.w[i * 3 + 1] = (Math.random() - 0.5) * 14; b.w[i * 3 + 2] = (Math.random() - 0.5) * 14;
      b.life[i] = 2.5 + Math.random() * 2.5; b.size[i] = 0.04 + Math.random() * Math.random() * 0.14;
      const l = 0.8 + Math.random() * 0.5; this.bCol.setXYZ(i, c[0] * l, c[1] * l, c[2] * l);
    }
    this.bCol.needsUpdate = true;
  }
  clear() { this.d.life.fill(0); this.b.life.fill(0); this.jets.length = 0; }

  update(dt) {
    const d = this.d, w = this.world;
    for (let i = 0; i < this.ND; i++) {
      if (d.life[i] <= 0) { d.p[i * 4 + 3] = 0; d.c[i * 4 + 3] = 0; continue; }
      d.life[i] -= dt; const t = 1 - d.life[i] / d.max[i];
      const k = d.grav[i] > 0 ? 1 : Math.exp(-2.2 * dt);
      d.v[i * 3] *= k; d.v[i * 3 + 1] = d.v[i * 3 + 1] * k + (d.grav[i] > 0 ? -d.grav[i] * dt : 0.1 * dt); d.v[i * 3 + 2] *= k;
      d.p[i * 4] += d.v[i * 3] * dt; d.p[i * 4 + 1] += d.v[i * 3 + 1] * dt; d.p[i * 4 + 2] += d.v[i * 3 + 2] * dt;
      if (d.grav[i] > 0 && w.density(d.p[i * 4], d.p[i * 4 + 1], d.p[i * 4 + 2]) > 0.55) d.life[i] = Math.min(d.life[i], 0.05);
      if (d.grav[i] > 0) { d.p[i * 4 + 3] = d.size[i]; const a = Math.min(1, t * 10) * (1 - t); d.c[i * 4 + 3] = d.glow[i] ? 2 + a : a * 0.9; }
      else { d.p[i * 4 + 3] = d.size[i] * (0.6 + t * 2.6); d.c[i * 4 + 3] = Math.min(1, t * 8) * (1 - t) * (1 - t) * 0.5; }
    }
    this.dPos.needsUpdate = true; this.dCol.needsUpdate = true;
    const b = this.b, M = this._M, p = this._p, g = this._g;
    for (let i = 0; i < this.NB; i++) {
      if (b.life[i] <= 0) continue;
      b.life[i] -= dt; b.v[i * 3 + 1] -= 14 * dt;
      p.set(b.p[i * 3] + b.v[i * 3] * dt, b.p[i * 3 + 1] + b.v[i * 3 + 1] * dt, b.p[i * 3 + 2] + b.v[i * 3 + 2] * dt);
      const dn = w.density(p.x, p.y, p.z);
      if (dn > 0.5) {
        w.gradient(p.x, p.y, p.z, g, 0.25); const l = g.length();
        if (l > 1e-4) {
          g.multiplyScalar(-1 / l); p.addScaledVector(g, (dn - 0.5) * 1.0);
          const vn = b.v[i * 3] * g.x + b.v[i * 3 + 1] * g.y + b.v[i * 3 + 2] * g.z;
          if (vn < 0) { b.v[i * 3] -= g.x * vn * 1.35; b.v[i * 3 + 1] -= g.y * vn * 1.35; b.v[i * 3 + 2] -= g.z * vn * 1.35; }
          b.v[i * 3] *= 0.75; b.v[i * 3 + 1] *= 0.75; b.v[i * 3 + 2] *= 0.75; b.w[i * 3] *= 0.75; b.w[i * 3 + 1] *= 0.75; b.w[i * 3 + 2] *= 0.75;
        }
      }
      b.p[i * 3] = p.x; b.p[i * 3 + 1] = p.y; b.p[i * 3 + 2] = p.z;
      const wl = Math.hypot(b.w[i * 3], b.w[i * 3 + 1], b.w[i * 3 + 2]);
      if (wl > 0.01) { this._dq.setFromAxisAngle(g.set(b.w[i * 3] / wl, b.w[i * 3 + 1] / wl, b.w[i * 3 + 2] / wl), wl * dt); b.q[i].premultiply(this._dq); }
      const s = b.life[i] > 0 ? b.size[i] * Math.min(1, b.life[i] * 2.5) : 0;
      M.compose(p, b.q[i], this._s.set(s, s, s)); this.debris.setMatrixAt(i, M);
    }
    this.debris.instanceMatrix.needsUpdate = true;
  }
}
void Discard; void If;
