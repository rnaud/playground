// Burrow: what flies when the claws go in. Dust puffs (camera-facing, lit where they hang) and chunks of
// debris that tumble and bounce off the same density field the digger walks on.
import * as THREE from 'three/webgpu';
import { Fn, vec3, vec4, float, attribute, positionGeometry, positionWorld, normalWorld, varying, normalize, smoothstep, length } from 'three/tsl';
import { U } from './env.js';
import { shade } from './materials.js';

export const MAT_COLORS = [[0.105, 0.07, 0.042], [0.25, 0.16, 0.09], [0.44, 0.21, 0.1], [0.65, 0.52, 0.3], [0.2, 0.2, 0.21], [0.75, 0.42, 0.13], [0.3, 0.8, 1.0], [0.19, 0.125, 0.075]];

export class FX {
  constructor(world) {
    this.world = world; this.group = new THREE.Group();
    // ---- dust
    const ND = this.ND = 260;
    this.d = { p: new Float32Array(ND * 4), c: new Float32Array(ND * 4), v: new Float32Array(ND * 3), life: new Float32Array(ND), max: new Float32Array(ND), size: new Float32Array(ND), next: 0 };
    const dg = new THREE.PlaneGeometry(2, 2);
    this.dPos = new THREE.InstancedBufferAttribute(this.d.p, 4); this.dCol = new THREE.InstancedBufferAttribute(this.d.c, 4);
    this.dPos.setUsage(THREE.DynamicDrawUsage); this.dCol.setUsage(THREE.DynamicDrawUsage);
    dg.setAttribute('ipos', this.dPos); dg.setAttribute('icol', this.dCol);
    const dm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
    const ip = attribute('ipos', 'vec4'), ic = attribute('icol', 'vec4');
    dm.positionNode = ip.xyz.add(U.camRot.mul(vec3(positionGeometry.xy, 0)).mul(ip.w));
    const vLit = varying(shade(ip.xyz, vec3(0, 1, 0), ic.rgb, { wrap: 1, soft: false }), 'vDustLit');
    const vUV = varying(positionGeometry.xy, 'vDustUV'), vA = varying(ic.a, 'vDustA');
    dm.colorNode = vLit; dm.opacityNode = smoothstep(1, 0.15, length(vUV)).mul(vA);
    const dust = this.dust = new THREE.Mesh(dg, dm); dust.count = ND; dust.frustumCulled = false; dust.renderOrder = 8;
    this.group.add(dust);
    // ---- debris
    const NB = this.NB = 150;
    this.b = { p: new Float32Array(NB * 3), v: new Float32Array(NB * 3), w: new Float32Array(NB * 3), q: [], life: new Float32Array(NB), size: new Float32Array(NB), next: 0 };
    for (let i = 0; i < NB; i++) this.b.q.push(new THREE.Quaternion());
    const bg = new THREE.IcosahedronGeometry(1, 0);
    const pa = bg.getAttribute('position'); for (let i = 0; i < pa.count; i++) { const k = 0.75 + Math.abs(Math.sin(i * 12.3)) * 0.5; pa.setXYZ(i, pa.getX(i) * k, pa.getY(i) * k * 0.8, pa.getZ(i) * k); } bg.computeVertexNormals();
    this.bCol = new THREE.InstancedBufferAttribute(new Float32Array(NB * 3), 3); this.bCol.setUsage(THREE.DynamicDrawUsage); bg.setAttribute('icol', this.bCol);
    const bm = new THREE.MeshBasicNodeMaterial({ fog: false });
    bm.colorNode = Fn(() => vec4(shade(positionWorld, normalize(normalWorld), attribute('icol', 'vec3'), { soft: false }), 1))();
    const deb = this.debris = new THREE.InstancedMesh(bg, bm, NB); deb.frustumCulled = false; deb.layers.enable(1);
    this._M = new THREE.Matrix4(); this._s = new THREE.Vector3(); this._p = new THREE.Vector3(); this._g = new THREE.Vector3(); this._dq = new THREE.Quaternion();
    for (let i = 0; i < NB; i++) { this._M.makeScale(0, 0, 0); deb.setMatrixAt(i, this._M); }
    this.group.add(deb);
  }

  puff(pos, n, mat, spread = 0.6, speed = 1, dir = null) {
    const d = this.d, c = MAT_COLORS[mat] || MAT_COLORS[1];
    for (let k = 0; k < n; k++) {
      const i = d.next; d.next = (d.next + 1) % this.ND;
      d.p[i * 4] = pos.x + (Math.random() - 0.5) * spread; d.p[i * 4 + 1] = pos.y + (Math.random() - 0.5) * spread; d.p[i * 4 + 2] = pos.z + (Math.random() - 0.5) * spread;
      d.v[i * 3] = (Math.random() - 0.5) * 1.6 * speed + (dir ? dir.x * speed : 0); d.v[i * 3 + 1] = (Math.random() * 0.9 + 0.1) * speed + (dir ? dir.y * speed : 0); d.v[i * 3 + 2] = (Math.random() - 0.5) * 1.6 * speed + (dir ? dir.z * speed : 0);
      d.max[i] = d.life[i] = 1.1 + Math.random() * 1.6; d.size[i] = 0.16 + Math.random() * 0.3;
      const l = 1.25 + Math.random() * 0.5; d.c[i * 4] = c[0] * l + 0.03; d.c[i * 4 + 1] = c[1] * l + 0.03; d.c[i * 4 + 2] = c[2] * l + 0.03;
    }
  }
  chunks(pos, n, mat, dir, speed = 4, spread = 0.5) {
    const b = this.b, c = MAT_COLORS[mat] || MAT_COLORS[1];
    for (let k = 0; k < n; k++) {
      const i = b.next; b.next = (b.next + 1) % this.NB;
      b.p[i * 3] = pos.x + (Math.random() - 0.5) * spread; b.p[i * 3 + 1] = pos.y + (Math.random() - 0.5) * spread; b.p[i * 3 + 2] = pos.z + (Math.random() - 0.5) * spread;
      b.v[i * 3] = dir.x * speed + (Math.random() - 0.5) * speed * 0.9; b.v[i * 3 + 1] = dir.y * speed + Math.random() * speed * 0.7; b.v[i * 3 + 2] = dir.z * speed + (Math.random() - 0.5) * speed * 0.9;
      b.w[i * 3] = (Math.random() - 0.5) * 14; b.w[i * 3 + 1] = (Math.random() - 0.5) * 14; b.w[i * 3 + 2] = (Math.random() - 0.5) * 14;
      b.life[i] = 2.2 + Math.random() * 2.2; b.size[i] = (0.05 + Math.random() * Math.random() * 0.16) * (mat >= 4 && mat <= 6 ? 1.25 : 1);
      const l = 0.8 + Math.random() * 0.5; this.bCol.setXYZ(i, c[0] * l, c[1] * l, c[2] * l);
    }
    this.bCol.needsUpdate = true;
  }

  update(dt) {
    const d = this.d, w = this.world;
    for (let i = 0; i < this.ND; i++) {
      if (d.life[i] <= 0) { d.p[i * 4 + 3] = 0; d.c[i * 4 + 3] = 0; continue; }
      d.life[i] -= dt; const t = 1 - d.life[i] / d.max[i];
      const k = Math.exp(-2.2 * dt); d.v[i * 3] *= k; d.v[i * 3 + 1] = d.v[i * 3 + 1] * k + 0.12 * dt; d.v[i * 3 + 2] *= k;
      d.p[i * 4] += d.v[i * 3] * dt; d.p[i * 4 + 1] += d.v[i * 3 + 1] * dt; d.p[i * 4 + 2] += d.v[i * 3 + 2] * dt;
      d.p[i * 4 + 3] = d.size[i] * (0.6 + t * 2.4);
      d.c[i * 4 + 3] = Math.min(1, t * 8) * (1 - t) * (1 - t) * 0.55;
    }
    this.dPos.needsUpdate = true; this.dCol.needsUpdate = true;
    const b = this.b, M = this._M, p = this._p, g = this._g;
    for (let i = 0; i < this.NB; i++) {
      if (b.life[i] <= 0) continue;
      b.life[i] -= dt;
      b.v[i * 3 + 1] -= 16 * dt;
      p.set(b.p[i * 3] + b.v[i * 3] * dt, b.p[i * 3 + 1] + b.v[i * 3 + 1] * dt, b.p[i * 3 + 2] + b.v[i * 3 + 2] * dt);
      const dn = w.density(p.x, p.y, p.z);
      if (dn > 0.5) {
        w.gradient(p.x, p.y, p.z, g, 0.3); const l = g.length();
        if (l > 1e-4) {
          g.multiplyScalar(-1 / l);
          p.addScaledVector(g, (dn - 0.5) * 1.2);
          const vn = b.v[i * 3] * g.x + b.v[i * 3 + 1] * g.y + b.v[i * 3 + 2] * g.z;
          if (vn < 0) { b.v[i * 3] -= g.x * vn * 1.35; b.v[i * 3 + 1] -= g.y * vn * 1.35; b.v[i * 3 + 2] -= g.z * vn * 1.35; }
          b.v[i * 3] *= 0.82; b.v[i * 3 + 1] *= 0.82; b.v[i * 3 + 2] *= 0.82; b.w[i * 3] *= 0.8; b.w[i * 3 + 1] *= 0.8; b.w[i * 3 + 2] *= 0.8;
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
