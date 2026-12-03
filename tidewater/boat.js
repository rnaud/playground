// Tidewater: the boat. A small gaff-less sloop built from three.js geometry, floated on heights probed from
// the simulated sea, with a wake stamped into a texture the water shader reads, and spray off the bow.
import * as THREE from 'three/webgpu';
import { Fn, float, vec2, vec3, vec4, uv, attribute, uniform, positionLocal, normalLocal, sin, smoothstep, length, max } from 'three/tsl';
import { U } from './env.js';

const lerp = (a, b, t) => a + (b - a) * t;
const sat = x => Math.min(1, Math.max(0, x));
const smooth = (a, b, x) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- wake: foam stamps drawn top-down into a texture
export class Wake {
  constructor(renderer) {
    this.renderer = renderer;
    this.size = 180; this.res = 512; this.max = 900;
    this.rt = new THREE.RenderTarget(this.res, this.res, { depthBuffer: false });
    this.rt.texture.minFilter = THREE.LinearFilter; this.rt.texture.magFilter = THREE.LinearFilter;
    this.rt.texture.wrapS = this.rt.texture.wrapT = THREE.ClampToEdgeWrapping;
    this.scene = new THREE.Scene(); this.scene.background = new THREE.Color(0, 0, 0);
    const h = this.size / 2;
    this.cam = new THREE.OrthographicCamera(-h, h, h, -h, 0.1, 100);
    this.cam.up.set(0, 0, -1); this.cam.position.set(0, 50, 0); this.cam.lookAt(0, 0, 0);
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(this.max * 12); this.uvs = new Float32Array(this.max * 8); this.al = new Float32Array(this.max * 4);
    const idx = new Uint32Array(this.max * 6);
    for (let i = 0; i < this.max; i++) {
      this.uvs.set([0, 0, 1, 0, 0, 1, 1, 1], i * 8);
      idx.set([i * 4, i * 4 + 2, i * 4 + 1, i * 4 + 1, i * 4 + 2, i * 4 + 3], i * 6);
    }
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(this.uvs, 2));
    g.setAttribute('alpha', new THREE.BufferAttribute(this.al, 1));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
    const d = length(uv().sub(0.5)).mul(2);
    m.colorNode = vec3(1, 1, 1);
    m.opacityNode = smoothstep(1.0, 0.25, d).mul(attribute('alpha', 'float'));
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
    this.stamps = [];
    this.center = new THREE.Vector2();
  }
  add(x, z, r, grow, life, alpha, vx = 0, vz = 0) {
    if (this.stamps.length >= this.max) this.stamps.shift();
    this.stamps.push({ x, z, r, grow, life, age: 0, alpha, vx, vz });
  }
  update(dt, cx, cz) {
    const texel = this.size / this.res;
    this.center.set(Math.round(cx / texel) * texel, Math.round(cz / texel) * texel);
    this.cam.position.set(this.center.x, 50, this.center.y);
    this.cam.updateMatrixWorld();
    let n = 0;
    const st = this.stamps;
    for (let i = st.length - 1; i >= 0; i--) { st[i].age += dt; if (st[i].age > st[i].life) st.splice(i, 1); }
    for (const s of st) {
      s.x += s.vx * dt; s.z += s.vz * dt; s.vx *= 1 - dt * 0.9; s.vz *= 1 - dt * 0.9;
      const t = s.age / s.life, r = s.r + s.grow * Math.sqrt(s.age);
      const a = s.alpha * Math.min(1, s.age * 6) * (1 - t) * (1 - t);
      const o = n * 12;
      this.pos[o] = s.x - r; this.pos[o + 2] = s.z - r; this.pos[o + 3] = s.x + r; this.pos[o + 5] = s.z - r;
      this.pos[o + 6] = s.x - r; this.pos[o + 8] = s.z + r; this.pos[o + 9] = s.x + r; this.pos[o + 11] = s.z + r;
      this.al[n * 4] = this.al[n * 4 + 1] = this.al[n * 4 + 2] = this.al[n * 4 + 3] = a;
      n++;
    }
    const g = this.mesh.geometry;
    g.setDrawRange(0, n * 6); this.mesh.visible = n > 0;
    g.attributes.position.needsUpdate = true; g.attributes.alpha.needsUpdate = true;
    const r = this.renderer, prev = r.getRenderTarget();
    r.setRenderTarget(this.rt); r.render(this.scene, this.cam); r.setRenderTarget(prev);
  }
}

// ---------------------------------------------------------------- spray: camera-facing puffs
class Spray {
  constructor(scene) {
    this.max = 1600;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(this.max * 12); this.al = new Float32Array(this.max * 4);
    const uvs = new Float32Array(this.max * 8), idx = new Uint32Array(this.max * 6);
    for (let i = 0; i < this.max; i++) {
      uvs.set([0, 0, 1, 0, 0, 1, 1, 1], i * 8);
      idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3], i * 6);
    }
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    g.setAttribute('alpha', new THREE.BufferAttribute(this.al, 1));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const d = length(uv().sub(0.5)).mul(2);
    m.colorNode = U.ambient.mul(1.5).add(U.sunColor.mul(0.38)).add(vec3(0.7, 0.8, 1).mul(U.flash).mul(0.4));
    m.opacityNode = smoothstep(1.0, 0.1, d).mul(attribute('alpha', 'float'));
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 20;
    scene.add(this.mesh);
    this.parts = [];
  }
  emit(p, v, size, life) {
    if (this.parts.length >= this.max) this.parts.shift();
    this.parts.push({ x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y, vz: v.z, size, life, age: 0 });
  }
  update(dt, camera, wind) {
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    const ps = this.parts;
    for (let i = ps.length - 1; i >= 0; i--) { ps[i].age += dt; if (ps[i].age > ps[i].life || ps[i].y < -1.5) ps.splice(i, 1); }
    let n = 0;
    for (const p of ps) {
      p.vy -= 9.0 * dt;
      const drag = 1 - dt * 1.1;
      p.vx = p.vx * drag + wind.x * dt * 0.8; p.vz = p.vz * drag + wind.y * dt * 0.8; p.vy *= 1 - dt * 0.4;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      const t = p.age / p.life, s = p.size * (0.6 + 1.0 * t), a = 0.3 * (1 - t) * Math.min(1, p.age * 14);
      const o = n * 12;
      for (let c = 0; c < 4; c++) {
        const sx = (c % 2 ? 1 : -1) * s, sy = (c < 2 ? -1 : 1) * s;
        this.pos[o + c * 3] = p.x + right.x * sx + up.x * sy;
        this.pos[o + c * 3 + 1] = p.y + right.y * sx + up.y * sy;
        this.pos[o + c * 3 + 2] = p.z + right.z * sx + up.z * sy;
        this.al[n * 4 + c] = a;
      }
      n++;
    }
    const g = this.mesh.geometry;
    g.setDrawRange(0, n * 6); this.mesh.visible = n > 0;
    g.attributes.position.needsUpdate = true; g.attributes.alpha.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- geometry helpers
const HULL = { stern: -3.2, bow: 3.9, beam: 1.22 };
const hullHalfBeam = t => HULL.beam * Math.pow(Math.max(0, 1 - Math.pow(t, 2.3)), 0.72) * (0.74 + 0.26 * smooth(0, 0.4, t));
const hullSheer = t => 0.62 + 0.42 * t * t * t + 0.07 * (1 - t) * (1 - t);
const hullKeel = t => lerp(-0.42, 0.62 + 0.42, Math.pow(t, 5)) + 0.14 * Math.pow(1 - t, 3);

function buildHull() {
  const M = 30, K = 10;
  const pos = [], col = [], idx = [];
  const cBottom = new THREE.Color(0x7c1f1a), cStripe = new THREE.Color(0xf1ead8), cTop = new THREE.Color(0x1d3f63), cRail = new THREE.Color(0x8a5a2e);
  const tmp = new THREE.Color();
  for (let i = 0; i <= M; i++) {
    const t = i / M, x = lerp(HULL.stern, HULL.bow, t), b = hullHalfBeam(t), sh = hullSheer(t), kl = hullKeel(t);
    for (let side = -1; side <= 1; side += 2) for (let j = 0; j <= K; j++) {
      const u = j / K;
      const z = side * b * Math.pow(u, 0.5) * (1 - 0.06 * u);
      const y = kl + (sh - kl) * Math.pow(u, 1.55);
      pos.push(x, y, z);
      if (y < 0.1) tmp.copy(cBottom); else if (y < 0.19) tmp.copy(cStripe); else if (u > 0.93) tmp.copy(cRail); else tmp.copy(cTop);
      col.push(tmp.r, tmp.g, tmp.b);
    }
  }
  const row = (K + 1) * 2;
  for (let i = 0; i < M; i++) for (let s = 0; s < 2; s++) for (let j = 0; j < K; j++) {
    const a = i * row + s * (K + 1) + j, b = a + 1, c = a + row, d = c + 1;
    if (s === 0) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
  }
  // transom
  const base = pos.length / 3;
  const b0 = hullHalfBeam(0), sh0 = hullSheer(0), kl0 = hullKeel(0);
  pos.push(HULL.stern, (sh0 + kl0) / 2, 0); col.push(cTop.r, cTop.g, cTop.b);
  for (let side = -1; side <= 1; side += 2) for (let j = 0; j <= K; j++) {
    const u = j / K;
    pos.push(HULL.stern, kl0 + (sh0 - kl0) * Math.pow(u, 1.55), side * b0 * Math.pow(u, 0.5) * (1 - 0.06 * u));
    col.push(cTop.r, cTop.g, cTop.b);
  }
  for (let j = 0; j < K; j++) { idx.push(base, base + 1 + j + 1, base + 1 + j); idx.push(base, base + 1 + (K + 1) + j, base + 1 + (K + 1) + j + 1); }
  idx.push(base, base + 1 + K, base + 1 + K + K + 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function buildDeck() {
  // a lid a little below the rail, planked colour, with a darker cockpit well painted in
  const M = 30, pos = [], col = [], idx = [];
  const wood = new THREE.Color(0xb98a52), well = new THREE.Color(0x5a3d22);
  for (let i = 0; i <= M; i++) {
    const t = i / M, x = lerp(HULL.stern, HULL.bow, t), b = hullHalfBeam(t) * 0.93, y = hullSheer(t) - 0.07;
    for (let k = 0; k <= 6; k++) {
      const v = k / 6 * 2 - 1;
      const camber = 0.05 * (1 - v * v);
      pos.push(x, y + camber, v * b);
      const inWell = t > 0.08 && t < 0.36 && Math.abs(v) < 0.5;
      const c = inWell ? well : wood, sh = 0.9 + 0.1 * Math.sin(v * 22);
      col.push(c.r * sh, c.g * sh, c.b * sh);
    }
  }
  for (let i = 0; i < M; i++) for (let k = 0; k < 6; k++) { const a = i * 7 + k, b = a + 1, c = a + 7, d = c + 1; idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

// a triangular sail between three corners, bellied along +z; uv.x runs luff->leech, uv.y foot->head
function buildSail(tack, clew, head, belly, seg = 14) {
  const pos = [], uvs = [], idx = [];
  const P = new THREE.Vector3();
  for (let j = 0; j <= seg; j++) for (let i = 0; i <= seg; i++) {
    const v = j / seg, u = i / seg, a = u * (1 - v);
    P.copy(tack).addScaledVector(new THREE.Vector3().subVectors(clew, tack), a).addScaledVector(new THREE.Vector3().subVectors(head, tack), v);
    // a little roach on the leech
    const bz = belly * Math.sin(Math.PI * Math.min(1, u * 0.92 + 0.04)) * Math.sin(Math.PI * (0.12 + 0.8 * v)) * (1 - v * 0.4);
    pos.push(P.x, P.y, P.z + bz); uvs.push(u, v);
  }
  for (let j = 0; j < seg; j++) for (let i = 0; i < seg; i++) { const a = j * (seg + 1) + i, b = a + 1, c = a + seg + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------- the boat
export const HULL_PROBES = [[3.1, 0], [-2.7, 0], [0.3, -1.0], [0.3, 1.0], [0.4, 0], [1.8, -0.7], [1.8, 0.7], [-1.6, -0.8], [-1.6, 0.8]];

export class Boat {
  constructor(scene, wake) {
    this.wake = wake;
    this.root = new THREE.Group();       // position + heading
    this.tilt = new THREE.Group();       // pitch + roll
    this.root.add(this.tilt); scene.add(this.root);
    this.x = 0; this.z = 0; this.heading = 0.9; this.speed = 0; this.throttle = 0.7; this.rudder = 0;
    this.y = 0; this.vy = 0; this.pitch = 0; this.vPitch = 0; this.roll = 0; this.vRoll = 0;
    this.boomAngle = 0.4; this.side = 1; this.sideSmooth = 1; this.luff = 0; this.wakeDist = 0; this.slam = 0;
    this.pointOfSail = '';
    this.fwd = new THREE.Vector2(1, 0);

    const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.0, side: THREE.DoubleSide });
    const wood = new THREE.MeshStandardMaterial({ color: 0x8a5a2e, roughness: 0.7 });
    const spar = new THREE.MeshStandardMaterial({ color: 0xc79a5e, roughness: 0.6 });
    const cream = new THREE.MeshStandardMaterial({ color: 0xf1ead8, roughness: 0.6 });
    const brass = new THREE.MeshStandardMaterial({ color: 0xc9a24a, roughness: 0.35, metalness: 0.8 });
    const add = (geo, mat, x = 0, y = 0, z = 0, parent = this.tilt) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m; };

    add(buildHull(), paint);
    add(buildDeck(), paint);
    // keel fin and rudder
    const fin = add(new THREE.BoxGeometry(1.5, 0.75, 0.09), new THREE.MeshStandardMaterial({ color: 0x7c1f1a, roughness: 0.6 }), 0.2, -0.62, 0);
    fin.geometry.translate(0, 0, 0);
    this.rudderPivot = new THREE.Group(); this.rudderPivot.position.set(HULL.stern - 0.04, 0.2, 0); this.tilt.add(this.rudderPivot);
    add(new THREE.BoxGeometry(0.5, 1.15, 0.05), wood, -0.22, -0.3, 0, this.rudderPivot);
    const tiller = add(new THREE.CylinderGeometry(0.025, 0.035, 1.25, 8), spar, 0.62, 0.62, 0, this.rudderPivot);
    tiller.rotation.z = Math.PI / 2 - 0.12;
    // cabin trunk with portholes
    const deckY = hullSheer(0.6) - 0.05;
    const cabin = add(new THREE.BoxGeometry(1.7, 0.36, 1.05), cream, 1.35, deckY + 0.16, 0);
    add(new THREE.BoxGeometry(1.82, 0.05, 1.17), wood, 1.35, deckY + 0.365, 0);
    const glass = new THREE.MeshStandardMaterial({ color: 0x0c1a26, roughness: 0.1, metalness: 0.6, emissive: new THREE.Color(1.0, 0.62, 0.25), emissiveIntensity: 0 });
    this.glass = glass;
    for (const sx of [0.85, 1.35, 1.85]) for (const sz of [-1, 1]) {
      const p = add(new THREE.CylinderGeometry(0.085, 0.085, 0.03, 14), glass, sx, deckY + 0.2, sz * 0.53);
      p.rotation.x = Math.PI / 2;
    }
    // cockpit coaming
    for (const sz of [-1, 1]) add(new THREE.BoxGeometry(1.9, 0.14, 0.05), wood, -1.7, hullSheer(0.2) + 0.02, sz * 0.62);
    add(new THREE.BoxGeometry(0.05, 0.14, 1.28), wood, -0.75, hullSheer(0.3) + 0.02, 0);
    // bowsprit
    const sprit = add(new THREE.CylinderGeometry(0.035, 0.05, 1.5, 8), spar, HULL.bow + 0.35, hullSheer(1) + 0.02, 0);
    sprit.rotation.z = -Math.PI / 2 + 0.1;

    // mast, boom, sails
    const mastX = 0.55, mastBase = deckY + 0.3, mastH = 8.4;
    this.mastTop = new THREE.Vector3(mastX, mastBase + mastH, 0);
    add(new THREE.CylinderGeometry(0.045, 0.08, mastH, 10), spar, mastX, mastBase + mastH / 2, 0);
    add(new THREE.SphereGeometry(0.07, 10, 8), brass, mastX, mastBase + mastH + 0.03, 0);
    this.boomPivot = new THREE.Group(); this.boomPivot.position.set(mastX, mastBase + 0.95, 0); this.tilt.add(this.boomPivot);
    const boomLen = 3.5;
    const boom = add(new THREE.CylinderGeometry(0.04, 0.05, boomLen, 8), spar, -boomLen / 2, 0, 0, this.boomPivot);
    boom.rotation.z = Math.PI / 2;

    this.luffU = uniform(0); this.fillU = uniform(1);
    const sailMat = (tint) => {
      const m = new THREE.MeshStandardNodeMaterial({ color: tint, roughness: 0.85, side: THREE.DoubleSide });
      const flutter = sin(uv().x.mul(9).sub(U.time.mul(13)).add(uv().y.mul(5))).mul(uv().x).mul(float(1).sub(uv().y)).mul(this.luffU).mul(0.2);
      const breathe = sin(U.time.mul(1.7).add(uv().y.mul(3))).mul(0.03).mul(uv().x);
      m.positionNode = positionLocal.mul(vec3(1, 1, this.fillU)).add(vec3(0, 0, flutter.add(breathe)));
      // canvas glows a little when the sun is behind it
      m.emissiveNode = U.sunColor.mul(vec3(0.95, 0.86, 0.68)).mul(0.07);
      return m;
    };
    this.mainMat = sailMat(0xf3ead2);
    const main = add(buildSail(new THREE.Vector3(-0.06, 0.07, 0), new THREE.Vector3(-boomLen + 0.1, 0.07, 0), new THREE.Vector3(-0.06, mastH - 1.25, 0), 0.5), this.mainMat, 0, 0, 0, this.boomPivot);
    this.main = main;
    // a red band near the head, for character: a second small sail-shaped patch
    // jib on the forestay
    const tack = new THREE.Vector3(HULL.bow + 0.95, hullSheer(1) + 0.12, 0), head = new THREE.Vector3(mastX + 0.06, mastBase + mastH * 0.86, 0);
    const stay = new THREE.Vector3().subVectors(head, tack), stayLen = stay.length();
    this.jibTilt = new THREE.Group(); this.jibTilt.position.copy(tack);
    this.jibTilt.rotation.z = Math.atan2(-stay.x, stay.y);        // local +y along the stay
    this.jibSwing = new THREE.Group(); this.jibTilt.add(this.jibSwing); this.tilt.add(this.jibTilt);
    // clew in the stay frame: aft and down
    const c = Math.cos(-this.jibTilt.rotation.z), s = Math.sin(-this.jibTilt.rotation.z);
    const clewWorld = new THREE.Vector3(mastX + 0.25 - tack.x, mastBase + 0.75 - tack.y, 0);
    const clewLocal = new THREE.Vector3(clewWorld.x * c - clewWorld.y * s, clewWorld.x * s + clewWorld.y * c, 0);
    this.jibMat = sailMat(0xe9ddc0);
    add(buildSail(new THREE.Vector3(0, 0, 0), clewLocal, new THREE.Vector3(0, stayLen, 0), 0.42, 12), this.jibMat, 0, 0, 0, this.jibSwing);
    // stays (thin lines read well against the sky)
    const lineMat = new THREE.LineBasicMaterial({ color: 0x2a2620 });
    const lines = [tack, head, new THREE.Vector3(HULL.stern, hullSheer(0), 0), this.mastTop, new THREE.Vector3(mastX - 0.3, hullSheer(0.5), -1.1), new THREE.Vector3(mastX, mastBase + mastH * 0.8, 0), new THREE.Vector3(mastX - 0.3, hullSheer(0.5), 1.1), new THREE.Vector3(mastX, mastBase + mastH * 0.8, 0)];
    this.tilt.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(lines), lineMat));

    // pennant
    this.pennant = new THREE.Group(); this.pennant.position.copy(this.mastTop).add(new THREE.Vector3(0, 0.18, 0)); this.tilt.add(this.pennant);
    const pg = new THREE.BufferGeometry();
    const pp = [], pu = [], pi = [];
    for (let i = 0; i <= 10; i++) { const u = i / 10; pp.push(u * 1.15, 0.14 * (1 - u), 0, u * 1.15, -0.14 * (1 - u), 0); pu.push(u, 1, u, 0); }
    for (let i = 0; i < 10; i++) pi.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
    pg.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3)); pg.setAttribute('uv', new THREE.Float32BufferAttribute(pu, 2)); pg.setIndex(pi); pg.computeVertexNormals();
    const pm = new THREE.MeshStandardNodeMaterial({ color: 0xc8392b, roughness: 0.8, side: THREE.DoubleSide });
    pm.positionNode = positionLocal.add(vec3(0, sin(uv().x.mul(7).sub(U.time.mul(11))).mul(uv().x).mul(0.05), sin(uv().x.mul(8).sub(U.time.mul(14))).mul(uv().x).mul(0.16)));
    pm.emissiveNode = vec3(0.78, 0.22, 0.17).mul(U.sunColor).mul(0.05);
    add(pg, pm, 0, 0, 0, this.pennant);

    // the skipper, in oilskins
    const oil = new THREE.MeshStandardMaterial({ color: 0xe8b21e, roughness: 0.5 });
    this.skipper = new THREE.Group(); this.skipper.position.set(-1.75, hullSheer(0.2) - 0.02, 0.28); this.tilt.add(this.skipper);
    add(new THREE.CapsuleGeometry(0.2, 0.36, 4, 10), oil, 0, 0.42, 0, this.skipper);
    add(new THREE.SphereGeometry(0.15, 12, 10), new THREE.MeshStandardMaterial({ color: 0xe0a984, roughness: 0.8 }), 0.02, 0.9, 0, this.skipper);
    const hat = add(new THREE.ConeGeometry(0.24, 0.2, 12), oil, 0.0, 1.03, 0, this.skipper);
    hat.scale.set(1.15, 1, 1.0);
    const arm = add(new THREE.CapsuleGeometry(0.06, 0.4, 3, 8), oil, -0.2, 0.52, -0.2, this.skipper);
    arm.rotation.set(0.9, 0, 0.9);

    // stern lantern
    this.lampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.6, 0.2) });
    add(new THREE.CylinderGeometry(0.018, 0.018, 0.9, 6), brass, HULL.stern + 0.12, hullSheer(0) + 0.45, -0.5);
    const lamp = add(new THREE.SphereGeometry(0.085, 10, 8), this.lampMat, HULL.stern + 0.12, hullSheer(0) + 0.93, -0.5);
    lamp.castShadow = false; this.lamp = lamp;
    this.lampWorld = new THREE.Vector3();

    this.spray = new Spray(scene);
    this._v = new THREE.Vector3(); this._v2 = new THREE.Vector3();
  }

  // world position of a point given in hull coordinates (x forward, z starboard), ignoring tilt
  hullPoint(lx, lz, out) {
    const c = Math.cos(this.heading), s = Math.sin(this.heading);
    out.x = this.x + c * lx - s * lz; out.y = this.z + s * lx + c * lz;
    return out;
  }

  writeProbes(ocean, first) {
    const p = new THREE.Vector2();
    HULL_PROBES.forEach(([lx, lz], i) => { this.hullPoint(lx, lz, p); ocean.setProbe(first + i, p.x, p.y); });
  }

  update(dt, input, ocean, first, camera, storm) {
    const wind = U.windDir.value, wn = sat((U.windSpeed.value - 3) / 22);
    // --- helm and trim
    this.throttle = sat(this.throttle + input.trim * dt * 0.7);
    this.rudder += (input.steer - this.rudder) * (1 - Math.exp(-dt * 5));
    const c = Math.cos(this.heading), s = Math.sin(this.heading);
    this.fwd.set(c, s);
    const cosA = c * wind.x + s * wind.y;                 // +1 running before the wind, -1 head to wind
    const cross = -s * wind.x + c * wind.y;               // wind blowing toward starboard (+) or port (-)
    const eff = 0.42 + 0.63 * smooth(-1, -0.25, cosA) - 0.17 * smooth(0.45, 1, cosA);
    const top = (5.2 + 6.3 * wn) * eff;
    const target = this.throttle * top;
    this.speed += (target - this.speed) * (1 - Math.exp(-dt * (target > this.speed ? 0.55 : 0.8)));
    this.pointOfSail = cosA < -0.8 ? 'in irons' : cosA < -0.3 ? 'close-hauled' : cosA < 0.35 ? 'beam reach' : cosA < 0.85 ? 'broad reach' : 'running';

    // --- the sea under the hull
    const h = i => ocean.height(first + i);
    const hb = h(0), hs = h(1), hp = h(2), hst = h(3), hc = h(4);
    const hBowAvg = (hb * 2 + h(5) + h(6)) / 4, hSternAvg = (hs * 2 + h(7) + h(8)) / 4;
    const yT = (hb + hs + hp + hst + 2 * hc + h(5) + h(6) + h(7) + h(8)) / 10 - 0.02;
    const pitchT = Math.atan2(hBowAvg - hSternAvg, 4.6) * 0.92;
    const rollSea = -Math.atan2(hst - hp, 2.0) * 0.8;
    // surf down the faces a little
    this.speed += -Math.sin(pitchT) * 2.6 * dt;
    this.speed = Math.max(0, this.speed);
    const turn = this.rudder * (0.28 + 0.62 * sat(this.speed / 6)) * (1 - 0.2 * storm);
    this.heading += turn * dt;
    this.x += c * this.speed * dt; this.z += s * this.speed * dt;
    // a little leeway in a blow
    this.x += wind.x * wn * 0.25 * dt; this.z += wind.y * wn * 0.25 * dt;

    // heel: the wind in the sails, plus leaning out of a turn
    const sideT = cross >= 0 ? 1 : -1;
    if (Math.abs(cross) > 0.12) this.side = sideT;
    this.sideSmooth += (this.side - this.sideSmooth) * (1 - Math.exp(-dt * 3.5));
    const press = (1 - 0.75 * Math.abs(cosA)) * this.throttle * (0.5 + 0.5 * sat(this.speed / 4));
    const heel = this.sideSmooth * press * (0.07 + 0.24 * wn) - turn * sat(this.speed / 7) * 0.16;
    const rollT = rollSea + heel;

    const spring = (x, v, xT, k, d) => { const a = k * (xT - x) - d * v; return a; };
    const prevVy = this.vy;
    this.vy += spring(this.y, this.vy, yT, 46, 7.5) * dt; this.y += this.vy * dt;
    this.vPitch += spring(this.pitch, this.vPitch, pitchT, 34, 6.2) * dt; this.pitch += this.vPitch * dt;
    this.vRoll += spring(this.roll, this.vRoll, rollT, 24, 4.6) * dt; this.roll += this.vRoll * dt;
    this.root.position.set(this.x, this.y, this.z);
    this.root.rotation.y = -this.heading;
    this.tilt.rotation.set(this.roll, 0, this.pitch, 'YZX');

    // --- rig
    const ease = lerp(0.16, 1.38, Math.pow(sat((cosA + 1) / 2), 1.1)) + (1 - this.throttle) * 0.25;
    this.boomAngle += (this.sideSmooth * Math.min(1.45, ease) - this.boomAngle) * (1 - Math.exp(-dt * 3));
    this.boomPivot.rotation.y = this.boomAngle + Math.sin(U.time.value * 1.3) * 0.02;
    this.jibSwing.rotation.y = this.boomAngle * 0.8;
    const luff = sat(smooth(-0.72, -0.98, cosA) + (1 - smooth(0.05, 0.35, this.throttle)) + 0.04 + wn * 0.08);
    this.luff += (luff - this.luff) * (1 - Math.exp(-dt * 4));
    this.luffU.value = this.luff;
    this.fillU.value = this.sideSmooth * (1 - 0.6 * this.luff);
    this.rudderPivot.rotation.y = this.rudder * 0.5;
    // pennant streams downwind, in the boat's frame
    const relX = wind.x * c + wind.y * s, relZ = -wind.x * s + wind.y * c;
    this.pennant.rotation.y = -Math.atan2(relZ * (4 + wn * 10) - 0, relX * (4 + wn * 10) - this.speed);
    this.glass.emissiveIntensity = lerp(0.0, 2.2, smooth(0.35, 0.8, storm));
    this.lampMat.color.setRGB(1, 0.6, 0.2).multiplyScalar(lerp(0.9, 5, smooth(0.25, 0.75, storm)));
    this.root.updateMatrixWorld(true);
    this.lamp.getWorldPosition(this.lampWorld);

    // --- wake
    const stern = this._s2 || (this._s2 = new THREE.Vector2()), bow = this._b2 || (this._b2 = new THREE.Vector2());
    this.wakeDist += this.speed * dt;
    const sp = sat(this.speed / 8);
    if (this.wakeDist > 0.55 && this.speed > 0.4) {
      this.wakeDist = 0;
      this.hullPoint(-3.2, 0, stern);
      this.wake.add(stern.x + (Math.random() - 0.5) * 0.5, stern.y + (Math.random() - 0.5) * 0.5, 0.5, 0.55, 7 + sp * 7, 0.09 + sp * 0.1);
      for (const sd of [-1, 1]) {
        this.hullPoint(2.6, sd * 0.55, bow);
        const ox = -s * sd, oz = c * sd, out = 0.9 + sp * 1.6;
        this.wake.add(bow.x, bow.y, 0.32, 0.3, 4 + sp * 5, 0.08 + sp * 0.16, ox * out - c * 0.3, oz * out - s * 0.3);
        this.hullPoint(-0.5, sd * 1.05, bow);
        this.wake.add(bow.x, bow.y, 0.35, 0.25, 2.5, 0.07 + sp * 0.1, ox * 0.3, oz * 0.3);
      }
    }
    this.wake.update(dt, this.x, this.z);

    // --- spray: when the bow drives into a face
    const bowWorldY = this.y + Math.sin(this.pitch) * 3.1 + 0.1;
    const dig = hb - bowWorldY;                          // how deep the stem is buried
    const slam = Math.max(0, dig + 0.25) * sat(this.speed / 3) + Math.max(0, -(this.vPitch)) * 0.5 * sat(this.speed / 3);
    this.slam += (slam - this.slam) * (1 - Math.exp(-dt * 10));
    let nEmit = (this.speed * 2.6 * (0.08 + storm * 0.6) + this.slam * 240) * dt;
    const v = this._v, vel = this._v2;
    while (nEmit > 0) {
      if (nEmit < 1 && Math.random() > nEmit) break;
      nEmit -= 1;
      const sd = Math.random() < 0.5 ? -1 : 1, along = 2.3 + Math.random() * 1.4;
      const hp2 = this.hullPoint(along, sd * (0.15 + (3.9 - along) * 0.28), new THREE.Vector2());
      v.set(hp2.x, hb * 0.6 + hc * 0.4 + 0.05 + Math.random() * 0.2, hp2.y);
      const out = (1.2 + Math.random() * 2.6) * (0.5 + this.slam * 0.7), upv = (1.4 + Math.random() * 3.4) * (0.45 + Math.min(1.6, this.slam));
      vel.set(c * this.speed * 0.55 - s * sd * out, upv, s * this.speed * 0.55 + c * sd * out);
      this.spray.emit(v, vel, 0.035 + Math.random() * 0.08 + this.slam * 0.05, 0.6 + Math.random() * 0.8);
    }
    this.spray.update(dt, camera, { x: wind.x * U.windSpeed.value, y: wind.y * U.windSpeed.value });
  }
}
