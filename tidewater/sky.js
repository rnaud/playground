// Tidewater: the sky. One gradient-and-cloud function is shared by the dome and by the sea's reflections,
// so the water always mirrors the weather that is actually overhead. Also rain and lightning.
import * as THREE from 'three/webgpu';
import {
  Fn, float, vec2, vec3, vec4, texture, attribute, cameraPosition, positionWorld,
  normalize, dot, max, mix, smoothstep, pow, exp, cross, mod, clamp, length,
} from 'three/tsl';
import { U } from './env.js';

// ---- a small tileable noise texture: R,G = two fbm fields, B = worley (bubbles), A = fine grain
function makeNoise(size = 256) {
  let seed = 1337;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const lattice = (period) => { const a = new Float32Array(period * period); for (let i = 0; i < a.length; i++) a[i] = rnd(); return a; };
  const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
  const value = (lat, period, x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = fade(x - xi), fy = fade(y - yi);
    const x0 = ((xi % period) + period) % period, x1 = (x0 + 1) % period, y0 = ((yi % period) + period) % period, y1 = (y0 + 1) % period;
    const a = lat[y0 * period + x0], b = lat[y0 * period + x1], c = lat[y1 * period + x0], d = lat[y1 * period + x1];
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
  const fbm = (base) => {
    const lats = [], out = new Float32Array(size * size);
    for (let o = 0; o < 5; o++) lats.push(lattice(base << o));
    let lo = 1e9, hi = -1e9;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      let v = 0, amp = 0.5;
      for (let o = 0; o < 5; o++) { const p = base << o; v += amp * value(lats[o], p, x / size * p, y / size * p); amp *= 0.5; }
      out[y * size + x] = v; lo = Math.min(lo, v); hi = Math.max(hi, v);
    }
    for (let i = 0; i < out.length; i++) out[i] = (out[i] - lo) / (hi - lo);
    return out;
  };
  const worley = (cells) => {
    const pts = new Float32Array(cells * cells * 2), out = new Float32Array(size * size);
    for (let i = 0; i < pts.length; i++) pts[i] = rnd();
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const px = x / size * cells, py = y / size * cells, cx = Math.floor(px), cy = Math.floor(py);
      let best = 9;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const gx = cx + i, gy = cy + j, wx = ((gx % cells) + cells) % cells, wy = ((gy % cells) + cells) % cells;
        const qx = gx + pts[(wy * cells + wx) * 2], qy = gy + pts[(wy * cells + wx) * 2 + 1];
        best = Math.min(best, Math.hypot(qx - px, qy - py));
      }
      out[y * size + x] = Math.min(1, best);
    }
    return out;
  };
  const r = fbm(4), g = fbm(5), b = worley(14), b2 = worley(31);
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    data[i * 4] = r[i] * 255; data[i * 4 + 1] = g[i] * 255;
    data[i * 4 + 2] = Math.min(1, b[i] * 0.75 + b2[i] * 0.5) * 255; data[i * 4 + 3] = rnd() * 255;
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}
export const noiseTex = makeNoise();
// the same noise, sampled anisotropically: for patterns lying on the water, seen at a grazing angle
export const noiseTexFlat = new THREE.DataTexture(noiseTex.image.data, 256, 256, THREE.RGBAFormat);
noiseTexFlat.wrapS = noiseTexFlat.wrapT = THREE.RepeatWrapping;
noiseTexFlat.magFilter = THREE.LinearFilter; noiseTexFlat.minFilter = THREE.LinearMipmapLinearFilter; noiseTexFlat.generateMipmaps = true; noiseTexFlat.anisotropy = 4;
noiseTexFlat.needsUpdate = true;

const FLASH_TINT = vec3(0.72, 0.80, 1.0);

// the clear-air part of the sky: gradient, warmth round the sun, a lightning glow on the horizon
export const skyGradient = Fn(([dir]) => {
  const y = max(dir.y, 0.0);
  const g = mix(U.horizon, U.zenith, float(1).sub(exp(y.mul(-4.6))));
  const sd = max(dot(dir, U.sunDir), 0.0);
  const low = float(1).sub(y).pow(3);
  const warm = U.sunColor.mul(pow(sd, 5).mul(0.07).add(pow(sd, 28).mul(0.16)).add(pow(sd, 240).mul(0.5))).mul(low.mul(0.8).add(0.2)).add(U.sunColor.mul(pow(sd, 1800).mul(0.9)));
  const fl = FLASH_TINT.mul(U.flash).mul(pow(max(dot(dir, U.flashDir), 0.0), 3).mul(0.3).add(0.025));
  return g.add(warm).add(fl);
});

// rgb = colour of the sky in direction `dir` (y >= 0 expected), with a cloud deck; `detail` adds octaves and the sun's disc
function skyWithClouds(dir, detail) {
  const y = max(dir.y, 0.0);
  const base = skyGradient(dir).toVar();
  const sd = max(dot(dir, U.sunDir), 0.0);
  const p = dir.xz.div(y.add(0.14)).mul(0.085);
  const drift = U.windDir.mul(U.time.mul(0.0035));
  let n = texture(noiseTex, p.add(drift)).r.mul(0.62).add(texture(noiseTex, p.mul(2.9).add(drift.mul(1.8))).g.mul(0.28));
  if (detail) n = n.add(texture(noiseTex, p.mul(8.3).add(drift.mul(3.1))).r.mul(0.13)).add(texture(noiseTex, p.mul(21).add(drift.mul(5))).g.mul(0.05).sub(0.04));
  else n = n.add(0.05);
  const thr = mix(float(0.74), float(0.10), U.cloudCover);
  const dens = smoothstep(thr, thr.add(0.24), n);
  // light: thinner toward the sun = brighter edge
  const sp = normalize(U.sunDir.xz).mul(0.035);
  const n2 = texture(noiseTex, p.add(drift).add(sp)).r.mul(0.62).add(texture(noiseTex, p.mul(2.9).add(drift.mul(1.8)).add(sp.mul(2.9))).g.mul(0.28)).add(0.05);
  const shade = clamp(n.sub(n2).mul(4.0).add(0.5), 0, 1);
  const thick = smoothstep(thr, thr.add(0.62), n);
  const dark = clamp(thick.mul(0.75).add(float(1).sub(shade).mul(0.45)), 0, 1);
  const ccol = mix(U.cloudLit, U.cloudDark, dark).toVar();
  ccol.addAssign(U.sunColor.mul(pow(sd, 10).mul(float(1).sub(thick)).mul(0.22)));
  ccol.addAssign(FLASH_TINT.mul(U.flash).mul(pow(max(dot(dir, U.flashDir), 0.0), 4).mul(0.9).add(0.06)).mul(float(1.2).sub(thick.mul(0.7))));
  const a = dens.mul(smoothstep(0.0, 0.2, y));
  // distant cloud sinks into the haze
  const hazed = mix(base, ccol, float(1).sub(exp(y.mul(-9.0))).mul(0.85).add(0.15));
  const col = mix(base, hazed, a).toVar();
  if (detail) {
    const disc = smoothstep(0.99988, 0.99996, sd).mul(float(1).sub(a.mul(0.97)));
    col.addAssign(U.sunColor.mul(disc).mul(22));
  }
  return col;
}
export const skyFull = Fn(([dir]) => skyWithClouds(dir, true));
export const skyReflect = Fn(([dir]) => skyWithClouds(dir, false));

export class Sky {
  constructor(scene) {
    // dome
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false });
    m.colorNode = skyFull(normalize(positionWorld.sub(cameraPosition)));
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 24), m);
    this.dome.renderOrder = -100; this.dome.frustumCulled = false;
    scene.add(this.dome);

    // rain: streaks living in a box that wraps around the camera
    const COUNT = 9000, pos = new Float32Array(COUNT * 12), seed = new Float32Array(COUNT * 12), corner = new Float32Array(COUNT * 8), idx = new Uint32Array(COUNT * 6);
    for (let i = 0; i < COUNT; i++) {
      const a = Math.random(), b = Math.random(), c = Math.random();
      for (let v = 0; v < 4; v++) {
        seed.set([a, b, c], i * 12 + v * 3);
        corner.set([v % 2 ? 1 : -1, v < 2 ? 0 : 1], i * 8 + v * 2);
      }
      idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3], i * 6);
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    rg.setAttribute('seed', new THREE.BufferAttribute(seed, 3));
    rg.setAttribute('corner', new THREE.BufferAttribute(corner, 2));
    rg.setIndex(new THREE.BufferAttribute(idx, 1));
    const rm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const sd = attribute('seed', 'vec3'), cn = attribute('corner', 'vec2');
    const box = vec3(46, 34, 46);
    const vel = vec3(U.windDir.x.mul(U.windSpeed.mul(0.55)), float(-19).sub(sd.z.mul(6)), U.windDir.y.mul(U.windSpeed.mul(0.55)));
    const local = mod(sd.mul(box).add(vel.mul(U.time)).sub(cameraPosition), box).sub(box.mul(0.5));
    const center = cameraPosition.add(local);
    const sdir = normalize(vel);
    const side = normalize(cross(sdir, local));
    const dist = length(local);
    rm.positionNode = center.add(sdir.mul(cn.y.sub(0.5).mul(float(0.5).add(sd.y.mul(0.5))))).add(side.mul(cn.x.mul(float(0.003).add(dist.mul(0.0007)))));
    const live = smoothstep(sd.x, sd.x.add(0.08), U.rain.mul(1.08));
    const edge = float(1).sub(smoothstep(14, 23, dist)).mul(smoothstep(1.5, 6, dist));
    rm.colorNode = U.ambient.mul(1.8).add(U.sunColor.mul(0.12)).add(FLASH_TINT.mul(U.flash).mul(0.5)).add(0.03);
    rm.opacityNode = live.mul(edge).mul(0.2);
    this.rain = new THREE.Mesh(rg, rm);
    this.rain.frustumCulled = false; this.rain.renderOrder = 50;
    scene.add(this.rain);

    // lightning bolt: a camera-facing ribbon rebuilt at each strike
    this.boltMax = 64;
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.boltMax * 2 * 3), 3));
    const bi = [];
    for (let i = 0; i < this.boltMax - 1; i++) bi.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
    bg.setIndex(bi);
    this.boltMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 10, 14), transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, blending: THREE.AdditiveBlending });
    this.bolt = new THREE.Mesh(bg, this.boltMat);
    this.bolt.frustumCulled = false; this.bolt.visible = false; this.bolt.renderOrder = -50;
    scene.add(this.bolt);

    this.nextStrike = 6; this.pulses = []; this.strikeAge = 99;
    this.onThunder = null;       // (delaySeconds, closeness 0..1) => void
  }

  strike(camera, forced) {
    const camDir = new THREE.Vector3(); camera.getWorldDirection(camDir);
    const base = Math.atan2(camDir.z, camDir.x);
    const ang = base + (Math.random() - 0.5) * (forced ? 0.7 : 2.6);
    const d = 900 + Math.random() * 2600;
    const foot = new THREE.Vector3(camera.position.x + Math.cos(ang) * d, 0, camera.position.z + Math.sin(ang) * d);
    const top = foot.clone().add(new THREE.Vector3((Math.random() - 0.5) * 500, 760, (Math.random() - 0.5) * 500));
    // jagged path, top to foot, with one fork (drawn by doubling back through degenerate quads)
    const pts = [];
    const jag = (a, b, n, amp) => {
      const out = [];
      for (let i = 0; i <= n; i++) {
        const t = i / n, p = a.clone().lerp(b, t), k = Math.sin(t * Math.PI) * amp + amp * 0.2;
        if (i > 0 && i < n) { p.x += (Math.random() - 0.5) * k; p.y += (Math.random() - 0.5) * k * 0.4; p.z += (Math.random() - 0.5) * k; }
        out.push(p);
      }
      return out;
    };
    const trunk = jag(top, foot, 30, 70);
    const forkAt = 8 + Math.floor(Math.random() * 10);
    const fEnd = trunk[forkAt].clone().add(new THREE.Vector3((Math.random() - 0.5) * 420, -240 - Math.random() * 160, (Math.random() - 0.5) * 420));
    const fork = jag(trunk[forkAt], fEnd, 12, 40);
    const widths = [];
    for (let i = 0; i <= forkAt; i++) { pts.push(trunk[i]); widths.push(1); }
    for (let i = 1; i < fork.length; i++) { pts.push(fork[i]); widths.push(0.45 * (1 - i / fork.length) + 0.1); }
    for (let i = fork.length - 1; i >= 0; i--) { pts.push(fork[i]); widths.push(0); }
    for (let i = forkAt + 1; i < trunk.length; i++) { pts.push(trunk[i]); widths.push(1); }
    const arr = this.bolt.geometry.attributes.position.array;
    const w = d * 0.0022, tmp = new THREE.Vector3(), sideV = new THREE.Vector3(), toCam = new THREE.Vector3();
    for (let i = 0; i < this.boltMax; i++) {
      const j = Math.min(i, pts.length - 1), p = pts[j], q = pts[Math.min(j + 1, pts.length - 1)], pr = pts[Math.max(j - 1, 0)];
      tmp.copy(q).sub(pr); toCam.copy(camera.position).sub(p);
      sideV.crossVectors(tmp, toCam).normalize().multiplyScalar(w * (i < pts.length ? widths[j] : 0));
      arr[i * 6] = p.x + sideV.x; arr[i * 6 + 1] = p.y + sideV.y; arr[i * 6 + 2] = p.z + sideV.z;
      arr[i * 6 + 3] = p.x - sideV.x; arr[i * 6 + 4] = p.y - sideV.y; arr[i * 6 + 5] = p.z - sideV.z;
    }
    this.bolt.geometry.attributes.position.needsUpdate = true;
    U.flashDir.value.set(top.x - camera.position.x, 500, top.z - camera.position.z).normalize();
    this.strikeAge = 0;
    this.pulses = [[0, 2.6], [0.09 + Math.random() * 0.05, 1.5], [0.2 + Math.random() * 0.1, 2.1]];
    if (Math.random() < 0.5) this.pulses.push([0.42 + Math.random() * 0.1, 1.0]);
    if (this.onThunder) this.onThunder(Math.min(4.5, d / 700), 1 - (d - 900) / 2600);
  }

  update(dt, camera, storm) {
    this.dome.position.copy(camera.position);
    this.rain.visible = U.rain.value > 0.01;
    // lightning
    this.strikeAge += dt;
    let f = 0;
    for (const [t0, a] of this.pulses) { const t = this.strikeAge - t0; if (t >= 0) f = Math.max(f, a * Math.exp(-t * 9)); }
    U.flash.value = f;
    this.bolt.visible = f > 0.22;
    this.boltMat.opacity = Math.min(1, f * 0.8);
    if (storm > 0.62) {
      this.nextStrike -= dt * (0.5 + (storm - 0.62) * 3.2);
      if (this.nextStrike <= 0) { this.strike(camera, false); this.nextStrike = 5 + Math.random() * 9; }
    }
  }
}
