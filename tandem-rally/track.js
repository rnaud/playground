// Meadowloop Circuit: an original track laid over rolling hills.
// The track is a closed Catmull-Rom spline sampled every metre; a heightmap
// stores the ground everywhere, and on the road the exact banked surface is used.
import * as THREE from 'three';

export const HALF = 7.5;            // half the asphalt width
export const CURB = 1.4;
export const WALL = HALF + 13;       // invisible barrier distance from the centreline
const CELL = 1.25;

const CTRL = [
  [0, -120], [0, -20], [2, 60], [30, 150], [110, 172], [172, 122], [160, 42],
  [104, 12], [84, -60], [140, -118], [204, -178], [152, -252], [62, -246], [18, -196],
];

// rolling hills, used for the track's own height too
export function hills(x, z) {
  return 6.5 * Math.sin(x * 0.012 + 1.1) * Math.cos(z * 0.0105 - 0.4)
    + 2.6 * Math.sin(x * 0.029 + z * 0.019)
    + 1.1 * Math.sin(x * 0.085 + 2) * Math.sin(z * 0.07);
}

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function buildTrack() {
  const curve = new THREE.CatmullRomCurve3(CTRL.map(p => new THREE.Vector3(p[0], 0, p[1])), true, 'centripetal');
  const L = curve.getLength();
  const N = Math.round(L);
  const ds = L / N;
  const px = new Float32Array(N), pz = new Float32Array(N), cy = new Float32Array(N);
  const tx = new Float32Array(N), tz = new Float32Array(N), bank = new Float32Array(N), ramp = new Float32Array(N);
  const heading = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const p = curve.getPointAt(i / N), t = curve.getTangentAt(i / N);
    px[i] = p.x; pz[i] = p.z;
    const l = Math.hypot(t.x, t.z); tx[i] = t.x / l; tz[i] = t.z / l;
    heading[i] = Math.atan2(tx[i], tz[i]);
  }
  // centreline height: the hills, smoothed along the track
  const raw = new Float32Array(N);
  for (let i = 0; i < N; i++) raw[i] = hills(px[i], pz[i]);
  for (let pass = 0; pass < 3; pass++) {
    const src = pass === 0 ? raw : cy.slice();
    for (let i = 0; i < N; i++) {
      let s = 0; for (let k = -18; k <= 18; k++) s += src[(i + k + N) % N];
      cy[i] = s / 37;
    }
  }
  // bank from curvature (positive curvature = turning left; raise the right side)
  const curv = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    let d = heading[(i + 1) % N] - heading[(i - 1 + N) % N];
    while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
    curv[i] = d / (2 * ds);
  }
  for (let i = 0; i < N; i++) {
    let s = 0; for (let k = -10; k <= 10; k++) s += curv[(i + k + N) % N];
    bank[i] = Math.max(-0.16, Math.min(0.16, (s / 21) * 9));
  }

  const nearest = (x, z) => { let b = 0, bd = 1e18; for (let i = 0; i < N; i++) { const d = (px[i] - x) ** 2 + (pz[i] - z) ** 2; if (d < bd) { bd = d; b = i; } } return b; };

  // the jump: a kicker ramp, then a gap
  const rampAt = nearest(96, -14);
  const RAMP_LEN = 16;
  for (let k = 0; k < RAMP_LEN; k++) ramp[(rampAt + k) % N] = 2.3 * Math.pow((k + 1) / RAMP_LEN, 1.4);
  for (let k = -12; k <= RAMP_LEN + 10; k++) bank[(rampAt + k + N) % N] *= 0.2;

  const trackH = (i, lat) => cy[i] + ramp[i] - bank[i] * Math.min(HALF + CURB, Math.max(-HALF - CURB, lat));

  // ---- heightmap ----
  let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
  for (let i = 0; i < N; i++) { minX = Math.min(minX, px[i]); maxX = Math.max(maxX, px[i]); minZ = Math.min(minZ, pz[i]); maxZ = Math.max(maxZ, pz[i]); }
  const M = 120;
  minX -= M; maxX += M; minZ -= M; maxZ += M;
  const GX = Math.ceil((maxX - minX) / CELL) + 1, GZ = Math.ceil((maxZ - minZ) / CELL) + 1;
  const near = new Int32Array(GX * GZ).fill(-1), nd = new Float32Array(GX * GZ).fill(1e9);
  const RAD = WALL + 12, rc = Math.ceil(RAD / CELL);
  for (let i = 0; i < N; i++) {
    const cx = Math.round((px[i] - minX) / CELL), cz = Math.round((pz[i] - minZ) / CELL);
    for (let a = -rc; a <= rc; a++) for (let b = -rc; b <= rc; b++) {
      const gx = cx + a, gz = cz + b;
      if (gx < 0 || gz < 0 || gx >= GX || gz >= GZ) continue;
      const x = minX + gx * CELL, z = minZ + gz * CELL;
      const d = (x - px[i]) ** 2 + (z - pz[i]) ** 2;
      const k = gz * GX + gx;
      if (d < nd[k]) { nd[k] = d; near[k] = i; }
    }
  }
  const berm = lat => smooth(WALL - 5, WALL + 3, Math.abs(lat)) * 3.2;
  const H = new Float32Array(GX * GZ);
  const latOf = (i, x, z) => (x - px[i]) * tz[i] - (z - pz[i]) * tx[i];
  for (let gz = 0; gz < GZ; gz++) for (let gx = 0; gx < GX; gx++) {
    const k = gz * GX + gx, x = minX + gx * CELL, z = minZ + gz * CELL;
    const far = hills(x, z) + 3.2;
    const i = near[k];
    if (i < 0) { H[k] = far; continue; }
    const lat = latOf(i, x, z);
    const al = Math.abs(lat);
    const tH = trackH(i, lat) - (al > HALF + CURB ? 0.25 : 0);
    const out = hills(x, z) * 0.4 + cy[i] * 0.6 + berm(lat);
    let h = tH + (out - tH) * smooth(HALF + CURB + 1, HALF + 12, al);
    h = h + (far - h) * smooth(WALL + 3, RAD, Math.sqrt(nd[k]));
    H[k] = h;
  }

  const heightAt = (x, z) => {
    const fx = (x - minX) / CELL, fz = (z - minZ) / CELL;
    const ix = Math.max(0, Math.min(GX - 2, Math.floor(fx))), iz = Math.max(0, Math.min(GZ - 2, Math.floor(fz)));
    const u = Math.min(1, Math.max(0, fx - ix)), v = Math.min(1, Math.max(0, fz - iz));
    const k = iz * GX + ix;
    return (H[k] * (1 - u) + H[k + 1] * u) * (1 - v) + (H[k + GX] * (1 - u) + H[k + GX + 1] * u) * v;
  };
  const nearAt = (x, z) => {
    const gx = Math.round((x - minX) / CELL), gz = Math.round((z - minZ) / CELL);
    if (gx < 0 || gz < 0 || gx >= GX || gz >= GZ) return -1;
    return near[gz * GX + gx];
  };
  // exact height and surface; the road uses the banked spline surface
  const surf = (x, z) => {
    const i = nearAt(x, z);
    if (i >= 0) {
      const lat = latOf(i, x, z);
      if (Math.abs(lat) < HALF + CURB) {
        const along = (x - px[i]) * tx[i] + (z - pz[i]) * tz[i];
        const j = (along >= 0 ? i + 1 : i - 1 + N) % N;
        const a = Math.min(1, Math.abs(along) / ds);
        // the ramp lip is a cliff: don't blend across it
        let h0 = trackH(i, lat), h1 = trackH(j, lat);
        if (Math.abs(h1 - h0) > 0.5) h1 = h0;
        return { h: h0 + (h1 - h0) * a, surface: Math.abs(lat) < HALF ? 'road' : 'curb', i, lat };
      }
      return { h: heightAt(x, z), surface: 'grass', i, lat };
    }
    return { h: heightAt(x, z), surface: 'grass', i: -1, lat: 1e9 };
  };
  const G = { h: 0, nx: 0, ny: 1, nz: 0, surface: 'road' };
  const ground = (x, z) => {
    const s = surf(x, z);
    const e = 0.35;
    const hx1 = surf(x + e, z).h, hx0 = surf(x - e, z).h, hz1 = surf(x, z + e).h, hz0 = surf(x, z - e).h;
    let nx = -(hx1 - hx0) / (2 * e), nz = -(hz1 - hz0) / (2 * e), ny = 1;
    // across the ramp lip the finite difference sees a cliff; keep the normal sane
    if (Math.abs(nx) > 1.2 || Math.abs(nz) > 1.2) { nx = 0; nz = 0; }
    const l = Math.hypot(nx, ny, nz);
    G.h = s.h; G.nx = nx / l; G.ny = ny / l; G.nz = nz / l; G.surface = s.surface;
    return G;
  };

  // per-kart progress tracking along the samples
  const track = {
    N, L, ds, px, pz, cy, tx, tz, bank, ramp, heading, curv, rampAt, RAMP_LEN,
    minX, minZ, GX, GZ, CELL, H, near, trackH, heightAt, surf, ground, nearest, latOf,
    point(i, lat = 0, out = new THREE.Vector3()) {
      i = ((i % N) + N) % N;
      return out.set(px[i] + tz[i] * lat, trackH(i, lat), pz[i] - tx[i] * lat);
    },
    follow(obj) {
      // obj.si: sample index, updated by a local search
      if (obj.si == null) obj.si = nearest(obj.pos.x, obj.pos.z);
      let b = obj.si, bd = 1e18;
      for (let k = -25; k <= 45; k++) {
        const i = (obj.si + k + N) % N;
        const d = (px[i] - obj.pos.x) ** 2 + (pz[i] - obj.pos.z) ** 2;
        if (d < bd) { bd = d; b = i; }
      }
      obj.si = b;
      obj.lat = latOf(b, obj.pos.x, obj.pos.z);
      return b;
    },
    walls(k) {
      const i = track.follow(k);
      const lat = k.lat;
      if (Math.abs(lat) <= WALL) return;
      const sgn = Math.sign(lat);
      // inward wall normal
      const n = new THREE.Vector3(-tz[i] * sgn, 0, tx[i] * sgn);
      const depth = Math.abs(lat) - WALL;
      const vn = k.vel.dot(n);
      // WallReflection: spring push + damping on the incoming velocity
      const dv = depth * 12 - 1.55 * vn;
      if (dv > 0) {
        k.vel.addScaledVector(n, dv);
        // wall friction
        const t = new THREE.Vector3(tx[i], 0, tz[i]);
        const vt = k.vel.dot(t);
        k.vel.addScaledVector(t, -vt * 0.12);
        k.pos.addScaledVector(n, depth * 0.6);
        if (vn < -3) { k.events.push('wall'); k.wallHit = -vn; }
        if (k.driftDir) { k.driftDir = 0; k.mtCharge = 0; }
      }
    },
  };
  return track;
}
