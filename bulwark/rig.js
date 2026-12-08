// Bulwark: the attackers' bodies. One low-poly body built in code, with every optional piece of kit in
// the mesh (tabard, mail skirt, kettle helm, nasal helm, hood, long hair, fur collar, war-axe, torch,
// shield, beard, fur mantle), so one instanced draw can arm tens of thousands of raiders differently by
// switching parts per instance. 18 bones; every clip is a function of phase solved with two-bone leg IK
// and baked into a half-float texture of bone rotations and offsets (adapted from festival/rig.js).

import * as THREE from 'three/webgpu';

export const NB = 18;                       // bones
export const FRAMES = 48;                   // samples per clip (the texture filters linearly along time and wraps)
export const ROWS = NB * 2 + 1;             // per clip: a quaternion row and an offset row per bone, then the lantern's position
export const B = { pelvis: 0, spine: 1, chest: 2, neck: 3, head: 4, lArm: 5, lFore: 6, lHand: 7, rArm: 8, rFore: 9, rHand: 10, lThigh: 11, lShin: 12, lFoot: 13, rThigh: 14, rShin: 15, rFoot: 16, prop: 17 };
export const PART = { body: 0, robe: 1, tails: 2, hat: 3, cap: 4, bun: 5, longHair: 6, scarf: 7, stick: 8, lantern: 9, shield: 10, beard: 11, cape: 12 };
export const MAT = { skin: 0, hair: 1, top: 2, bottom: 3, shoe: 4, accent: 5, hat: 6, paper: 7, dark: 8, robe: 9 };

const HIP_Y = 0.96, L1 = 0.44, L2 = 0.44, ANKLE = 0.08, HIP_X = 0.095;
const REST = [
  [0, HIP_Y, 0], [0, 1.08, 0], [0, 1.24, 0], [0, 1.46, 0], [0, 1.53, 0],
  [0.2, 1.42, 0], [0.225, 1.14, 0], [0.245, 0.88, 0],
  [-0.2, 1.42, 0], [-0.225, 1.14, 0], [-0.245, 0.88, 0],
  [HIP_X, HIP_Y, 0], [HIP_X, HIP_Y - L1, 0], [HIP_X, ANKLE, 0],
  [-HIP_X, HIP_Y, 0], [-HIP_X, HIP_Y - L1, 0], [-HIP_X, ANKLE, 0],
  [0.245, 0.86, 0.02],
];
const PARENT = [-1, 0, 1, 2, 3, 2, 5, 6, 2, 8, 9, 0, 11, 12, 0, 14, 15, 7];

// name, seconds per loop (0 = driven by distance walked), stride in metres per loop, one-shot
export const CLIPS = [
  ['brace', 2.2, 0], ['march', 0, 1.3], ['run', 0, 1.9], ['chop', 0.8, 0], ['climb', 0, 0.75], ['flail', 0.65, 0],
  ['flung', 0.9, 0], ['die', 1.1, 0, 1], ['fall', 1.0, 0, 1], ['cheer', 1.2, 0], ['slash', 0.7, 0], ['idle', 5.0, 0],
];
export const CLIP = Object.fromEntries(CLIPS.map((c, i) => [c[0], i]));

// ------------------------------------------------------------------------------------------- the mesh
export function buildBody(lod) {
  const P = [], Nn = [], SK = [], AX = [], I = [];
  const hi = lod === 0;
  const vtx = (p, n, b0, b1, w, mat, part, fat) => {
    P.push(p[0], p[1], p[2]); Nn.push(n[0], n[1], n[2]);
    SK.push(b0, b1, w, mat); AX.push(n[0] * fat, 0, n[2] * fat, part);
    return P.length / 3 - 1;
  };
  // a tube lofted through rings. ring: { c, rx, rz, b0, b1, w, mat? }. axis 'y' (rings in xz) or 'z' (rings in xy)
  function tube(rings, sides, { mat, part = 0, fat = 0, cap0 = true, cap1 = true, axis = 'y', twist = 0, flip = false }) {
    const base = [];
    rings.forEach((r, k) => {
      const prev = rings[Math.max(0, k - 1)], next = rings[Math.min(rings.length - 1, k + 1)];
      // slope of the profile, so normals lean with a flare
      const dA = axis === 'y' ? next.c[1] - prev.c[1] : next.c[2] - prev.c[2];
      const dR = (next.rx + next.rz - prev.rx - prev.rz) * 0.5;
      const sl = Math.atan2(-dR, Math.abs(dA) + 1e-6) * Math.sign(dA || 1);
      const start = P.length / 3;
      for (let s = 0; s < sides; s++) {
        const a = (s / sides) * Math.PI * 2 + twist;
        const ca = Math.cos(a), sa = Math.sin(a);
        let p, n;
        if (axis === 'y') { p = [r.c[0] + ca * r.rx, r.c[1], r.c[2] + sa * r.rz]; n = [ca * Math.cos(sl), Math.sin(sl), sa * Math.cos(sl)]; }
        else { p = [r.c[0] + ca * r.rx, r.c[1] + sa * r.rz, r.c[2]]; n = [ca * Math.cos(sl), sa * Math.cos(sl), Math.sin(sl)]; }
        // a ring may ask for side-dependent weights (robes swing with whichever leg is on that side)
        let b0 = r.b0, b1 = r.b1 ?? r.b0, w = r.w ?? 1;
        if (r.side) { const sd = r.side(ca, sa); b0 = sd[0]; b1 = sd[1]; w = sd[2]; }
        P.push(p[0], p[1], p[2]); Nn.push(n[0], n[1], n[2]); SK.push(b0, b1, w, r.mat ?? mat);
        AX.push(ca * fat * (r.fat ?? 1), 0, (axis === 'y' ? sa : 0) * fat * (r.fat ?? 1), part);
      }
      base.push(start);
    });
    const last = rings.length - 1;
    const along = axis === 'y' ? rings[last].c[1] - rings[0].c[1] : rings[last].c[2] - rings[0].c[2];
    const rev = ((along < 0) !== (axis === 'z')) !== flip;
    const emit = (a, b, c) => { if (rev) I.push(a, c, b); else I.push(a, b, c); };
    for (let k = 0; k < last; k++) for (let s = 0; s < sides; s++) {
      const a = base[k] + s, b = base[k] + (s + 1) % sides, c = base[k + 1] + s, d = base[k + 1] + (s + 1) % sides;
      emit(a, c, b); emit(b, c, d);
    }
    const cap = (k, dir) => {
      const r = rings[k], sg = dir * Math.sign(along || 1);
      const n = axis === 'y' ? [0, sg, 0] : [0, 0, sg];
      const c = vtx(r.c, n, r.b0, r.b1 ?? r.b0, r.w ?? 1, r.mat ?? mat, part, 0);
      for (let s = 0; s < sides; s++) { const a = base[k] + s, b = base[k] + (s + 1) % sides; if (dir > 0) emit(c, b, a); else emit(c, a, b); }
    };
    if (cap0) cap(0, -1); if (cap1) cap(rings.length - 1, 1);
  }
  const ring = (c, rx, rz, b0, b1, w, extra) => ({ c, rx, rz, b0, b1, w, ...extra });

  // every tube names the rings the reduced body keeps, and a side count for each level of detail
  const T = (rings, sides, keep, opt) => tube(hi || !keep ? rings : rings.filter((_, k) => keep.includes(k)), sides[lod], opt);

  // torso: pelvis to the base of the neck
  T([
    ring([0, 0.9, 0], 0.155, 0.115, B.pelvis, B.pelvis, 1, { mat: MAT.bottom }),
    ring([0, 1.0, 0], 0.165, 0.12, B.pelvis, B.spine, 0.6, { mat: MAT.bottom }),
    ring([0, 1.06, 0], 0.16, 0.115, B.spine, B.pelvis, 0.7, { mat: MAT.accent }),
    ring([0, 1.11, 0], 0.155, 0.112, B.spine, B.chest, 0.7),
    ring([0, 1.27, 0], 0.18, 0.12, B.chest, B.spine, 0.8),
    ring([0, 1.41, 0], 0.185, 0.105, B.chest),
    ring([0, 1.47, 0], 0.075, 0.07, B.chest, B.neck, 0.5),
  ], [6, 4], [0, 2, 3, 5, 6], { mat: MAT.top, fat: 1, twist: hi ? 0 : Math.PI / 4 });
  // neck and head
  if (hi) tube([ring([0, 1.45, 0], 0.052, 0.052, B.neck), ring([0, 1.56, 0.005], 0.05, 0.052, B.head)], 5, { mat: MAT.skin, cap0: false, cap1: false });
  const hs = [6, 4], hc = [0, 1.665, 0.012];
  const headRings = (hi ? [-1, -0.7, -0.2, 0.35, 0.8, 1] : [-1.1, -0.35, 0.45, 1]).map((t) => {
    const r = Math.sqrt(Math.max(hi ? 0.02 : 0.12, 1 - t * t));
    const jaw = t < 0 ? 0.86 + 0.14 * (1 + t) : 1;
    return ring([hc[0], hc[1] + t * 0.128, hc[2] + (t < 0 ? 0.008 * -t : 0)], 0.105 * r * jaw + 0.004, 0.115 * r * jaw + 0.004, B.head, B.head, 1, { mat: t > 0.3 ? MAT.hair : MAT.skin });
  });
  tube(headRings, hs[lod], { mat: MAT.skin, fat: 0.15, twist: hi ? Math.PI / 6 : Math.PI / 4 });
  // hair: a shell over the back and top
  if (hi) tube([-0.25, 0.3, 0.75, 1.02].map((t, k) => {
    const r = Math.sqrt(Math.max(0.03, 1.06 - t * t));
    return ring([0, hc[1] + t * 0.132, hc[2] - 0.022 + k * 0.004], 0.112 * r, 0.118 * r, B.head);
  }), 6, { mat: MAT.hair, cap0: false, twist: Math.PI / 6 });
  if (hi) {
    // nose and eyes: tiny, but they give a face a direction
    const nz = hc[2] + 0.112, ny = hc[1] - 0.012;
    const a = vtx([0, ny + 0.03, nz - 0.012], [0, 0.4, 0.9], B.head, B.head, 1, MAT.skin, 0, 0), b = vtx([-0.018, ny - 0.02, nz - 0.012], [-0.6, -0.3, 0.7], B.head, B.head, 1, MAT.skin, 0, 0);
    const c = vtx([0.018, ny - 0.02, nz - 0.012], [0.6, -0.3, 0.7], B.head, B.head, 1, MAT.skin, 0, 0), d = vtx([0, ny - 0.012, nz + 0.022], [0, -0.1, 1], B.head, B.head, 1, MAT.skin, 0, 0);
    I.push(a, b, d, a, d, c, b, c, d);
    for (const sx of [-1, 1]) {
      const ex = sx * 0.043, ey = hc[1] + 0.022, ez = hc[2] + 0.104;
      const q = [[ex - 0.014, ey, ez], [ex, ey - 0.017, ez + 0.004], [ex + 0.014, ey, ez], [ex, ey + 0.017, ez + 0.004]].map((p) => vtx(p, [sx * 0.2, 0, 1], B.head, B.head, 1, MAT.dark, 0, 0));
      I.push(q[0], q[1], q[2], q[0], q[2], q[3]);
    }
  }
  // arms and legs
  for (const s of [1, -1]) {
    const arm = s > 0 ? B.lArm : B.rArm, fore = s > 0 ? B.lFore : B.rFore, hand = s > 0 ? B.lHand : B.rHand;
    const A = REST[arm], F = REST[fore], Hd = REST[hand];
    T([
      ring([A[0] - s * 0.005, A[1] + 0.03, 0], 0.058, 0.06, arm),
      ring([F[0], F[1] + 0.02, 0], 0.046, 0.048, arm, fore, 0.6),
      ring([F[0], F[1] - 0.03, 0], 0.045, 0.046, fore),
      ring([Hd[0], Hd[1] + 0.03, 0], 0.036, 0.038, fore),
    ], [5, 3], [0, 1, 3], { mat: MAT.top, fat: 0.35, cap1: !hi });
    T([ring([Hd[0], Hd[1] + 0.03, 0], 0.03, 0.036, hand), ring([Hd[0], Hd[1] - 0.03, 0.004], 0.03, 0.044, hand), ring([Hd[0], Hd[1] - 0.085, 0.008], 0.02, 0.032, hand)], [4, 3], [0, 2], { mat: MAT.skin, cap0: false });
    // a round shield strapped to the left forearm, face outward
    if (s > 0) {
      const cx = F[0] + 0.075, cy = (F[1] + Hd[1]) / 2 + 0.02;
      const sh = (r, dx, m) => ({ c: [cx + dx, cy, 0.02], rx: r, rz: r, b0: fore, b1: fore, w: 1, mat: m });
      const rings = [sh(0.31, -0.02, MAT.dark), sh(0.3, 0.0, MAT.accent), sh(0.12, 0.035, MAT.accent), sh(0.06, 0.06, MAT.hat), sh(0.01, 0.07, MAT.hat)];
      // rings in the yz plane: reuse axis 'z' by swapping afterwards
      const start = P.length / 3; tube(rings.map((r) => ({ ...r, c: [r.c[2], r.c[1], r.c[0]] })), [10, 6][lod], { mat: MAT.accent, part: PART.shield, axis: 'z', cap0: true, cap1: false });
      for (let v = start; v < P.length / 3; v++) { const x = P[v * 3], z = P[v * 3 + 2]; P[v * 3] = z; P[v * 3 + 2] = x; const nx = Nn[v * 3], nz = Nn[v * 3 + 2]; Nn[v * 3] = nz; Nn[v * 3 + 2] = nx; }
      for (let t = I.length - 1; t >= 0 && I[t] >= start; t -= 3) { const a = I[t - 1]; I[t - 1] = I[t]; I[t] = a; }
    }

    const th = s > 0 ? B.lThigh : B.rThigh, sh = s > 0 ? B.lShin : B.rShin, ft = s > 0 ? B.lFoot : B.rFoot;
    const Th = REST[th], K = REST[sh], An = REST[ft];
    T([
      ring([Th[0], Th[1] + 0.02, 0], 0.082, 0.088, th, B.pelvis, 0.7),
      ring([K[0], K[1] + 0.025, 0], 0.058, 0.062, th, sh, 0.6),
      ring([K[0], K[1] - 0.03, 0], 0.056, 0.06, sh),
      ring([An[0], An[1] + 0.03, 0], 0.04, 0.044, sh),
    ], [5, 3], [0, 1, 3], { mat: MAT.bottom, fat: 0.5, cap1: false });
    T([ring([An[0], 0.055, -0.065], 0.04, 0.05, ft), ring([An[0], 0.052, 0.03], 0.046, 0.05, ft), ring([An[0], 0.035, 0.15], 0.04, 0.032, ft)], [4, 3], [0, 2], { mat: MAT.shoe, axis: 'z' });
  }
  // long robe: hangs from the waist, and each side follows the leg under it
  const robeSide = (y) => (ca) => {
    const k = Math.min(1, (0.98 - y) / 0.6) * 0.75, leg = ca > 0 ? B.lThigh : B.rThigh;
    return [B.pelvis, leg, 1 - k * Math.min(1, Math.abs(ca) * 1.6)];
  };
  T([[1.07, 0.165, 0.122], [0.9, 0.2, 0.165], [0.7, 0.225, 0.2], [0.5, 0.24, 0.215]].map(([y, rx, rz]) => ring([0, y, 0], rx, rz, B.pelvis, B.pelvis, 1, { side: robeSide(y) })), [8, 5], [0, 2, 3], { mat: MAT.robe, part: PART.robe, fat: 0.8, cap0: false, cap1: false });
  T([[1.07, 0.168, 0.125], [0.92, 0.205, 0.165], [0.7, 0.225, 0.19]].map(([y, rx, rz]) => ring([0, y, 0], rx, rz, B.pelvis, B.pelvis, 1, { side: robeSide(y + 0.2) })), [8, 5], [0, 2], { mat: MAT.top, part: PART.tails, fat: 0.9, cap0: false, cap1: false });
  // the moon hat: a wide shallow disc with a small crown; and the reed cap: tall and soft, leaning back
  T([ring([0, 1.7, 0.01], 0.2, 0.2, B.head), ring([0, 1.72, 0.01], 0.205, 0.205, B.head), ring([0, 1.74, 0.01], 0.125, 0.13, B.head), ring([0, 1.83, 0.01], 0.1, 0.105, B.head), ring([0, 1.875, 0.01], 0.03, 0.03, B.head)], [8, 6], [0, 2, 3, 4], { mat: MAT.hat, part: PART.hat, cap0: true, cap1: true });
  T([ring([0, 1.69, 0.008], 0.118, 0.128, B.head), ring([0, 1.75, 0.008], 0.116, 0.126, B.head), ring([0, 1.86, 0.0], 0.07, 0.075, B.head), ring([0, 1.95, -0.01], 0.012, 0.012, B.head)], [6, 4], [0, 2, 3], { mat: MAT.hat, part: PART.cap, cap0: false });
  if (hi) tube([ring([0, 1.72, 0.125], 0.014, 0.008, B.head), ring([0, 1.6, 0.13], 0.012, 0.007, B.head)], 3, { mat: MAT.hat, part: PART.cap });
  // bun, long hair, beard
  T([ring([0, 1.42, -0.01], 0.2, 0.15, B.chest), ring([0, 1.52, -0.02], 0.13, 0.125, B.neck), ring([0, 1.66, -0.01], 0.13, 0.136, B.head), ring([0, 1.78, -0.03], 0.11, 0.12, B.head), ring([0, 1.83, -0.08], 0.04, 0.05, B.head)], [7, 5], [0, 2, 3, 4], { mat: MAT.robe, part: PART.bun, cap0: false });
  T([ring([0, 1.7, -0.045], 0.112, 0.095, B.head), ring([0, 1.56, -0.06], 0.118, 0.075, B.head, B.chest, 0.5), ring([0, 1.36, -0.085], 0.1, 0.04, B.chest)], [6, 4], [0, 2], { mat: MAT.hair, part: PART.longHair, cap0: false });
  T([ring([0, 1.6, 0.085], 0.06, 0.035, B.head), ring([0, 1.5, 0.1], 0.045, 0.025, B.head), ring([0, 1.4, 0.105], 0.012, 0.01, B.head)], [4, 3], [0, 2], { mat: MAT.hair, part: PART.beard, cap0: false });
  // scarf with a tail down the back, and a short shoulder cape
  T([ring([0, 1.44, 0], 0.115, 0.1, B.chest), ring([0, 1.5, 0], 0.1, 0.095, B.neck), ring([0, 1.535, 0], 0.085, 0.085, B.neck)], [6, 4], [0, 2], { mat: MAT.accent, part: PART.scarf, cap0: false, cap1: false });
  if (hi) tube([ring([0.07, 1.46, -0.1], 0.045, 0.02, B.chest), ring([0.085, 1.2, -0.13], 0.05, 0.016, B.chest, B.spine, 0.5), ring([0.09, 1.02, -0.14], 0.055, 0.012, B.spine)], 4, { mat: MAT.accent, part: PART.scarf });
  T([ring([0, 1.48, 0], 0.1, 0.09, B.chest), ring([0, 1.42, 0], 0.235, 0.15, B.chest), ring([0, 1.26, 0], 0.285, 0.175, B.chest)], [8, 5], [0, 2], { mat: MAT.accent, part: PART.cape, fat: 0.8, cap0: false, cap1: false });
  // a war-axe in the right hand, the haft forward along the forearm, the blade up
  const HR = REST[B.rHand];
  T([ring([HR[0], HR[1] - 0.06, -0.28], 0.017, 0.017, B.rHand), ring([HR[0], HR[1] - 0.06, 0.62], 0.015, 0.015, B.rHand)], [4, 3], [0, 1], { mat: MAT.shoe, part: PART.stick, axis: 'z' });
  {
    const bz = 0.58, by = HR[1] - 0.06, bx = HR[0];
    const v = (x, y, z, n) => vtx([x, y, z], n, B.rHand, B.rHand, 1, MAT.hat, PART.stick, 0);
    for (const sx of [-1, 1]) {
      const a = v(bx + sx * 0.012, by + 0.02, bz - 0.06, [sx, 0, 0]), b = v(bx + sx * 0.012, by + 0.02, bz + 0.06, [sx, 0, 0]), c = v(bx + sx * 0.004, by + 0.2, bz + 0.12, [sx, 0, 0]), d = v(bx + sx * 0.004, by + 0.17, bz - 0.13, [sx, 0, 0]);
      if (sx > 0) I.push(a, b, c, a, c, d); else I.push(a, c, b, a, d, c);
    }
  }
  // a torch in the left hand, held upright
  const PR = REST[B.prop], ly = PR[1];
  T([ring([PR[0], ly - 0.28, 0.02], 0.02, 0.02, B.prop), ring([PR[0], ly + 0.36, 0.02], 0.026, 0.026, B.prop), ring([PR[0], ly + 0.44, 0.02], 0.045, 0.045, B.prop, B.prop, 1, { mat: MAT.dark })], [4, 3], [0, 2], { mat: MAT.shoe, part: PART.lantern, cap0: false });
  T([ring([PR[0], ly + 0.44, 0.02], 0.06, 0.06, B.prop), ring([PR[0], ly + 0.56, 0.02], 0.075, 0.075, B.prop), ring([PR[0], ly + 0.74, 0.02], 0.04, 0.04, B.prop), ring([PR[0], ly + 0.86, 0.02], 0.005, 0.005, B.prop)], [5, 4], [0, 1, 3], { mat: MAT.paper, part: PART.lantern, cap0: false });

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(Nn), 3));
  geo.setAttribute('skin', new THREE.BufferAttribute(new Float32Array(SK), 4));
  geo.setAttribute('aux', new THREE.BufferAttribute(new Float32Array(AX), 4));
  geo.setIndex(new THREE.BufferAttribute(new Uint16Array(I), 1));
  geo.userData = { tris: I.length / 3, verts: P.length / 3 };
  return geo;
}

// ------------------------------------------------------------------------------------- the animation
const Q = THREE.Quaternion, V3 = THREE.Vector3, E = THREE.Euler;
const TAU = Math.PI * 2, sin = Math.sin, cos = Math.cos;
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const DOWN = new V3(0, -1, 0);

// A pose: pelvis position and rotation, local Euler angles for the upper body, ankle targets for the legs.
function blank() {
  return {
    pelvis: [0, HIP_Y, 0], prot: [0, 0, 0], spine: [0, 0, 0], chest: [0, 0, 0], neck: [0, 0, 0], head: [0, 0, 0],
    lArm: [0, 0, 0.1], lFore: [-0.15, 0, 0], lHand: [0, 0, 0], rArm: [0, 0, -0.1], rFore: [-0.15, 0, 0], rHand: [0, 0, 0],
    lFootP: [HIP_X + 0.01, ANKLE, 0.0], rFootP: [-HIP_X - 0.01, ANKLE, 0.0], lFootR: [0, 0.12, 0], rFootR: [0, -0.12, 0],
    pole: [0, 0, 1],
  };
}
// legs for a walking gait: front reach, rear reach, lift, hip drop
function gait(o, p, { front = 0.3, rear = 0.38, lift = 0.11, drop = 0.055, bob = 0.022, sway = 0.022, width = 0.085, ds = 0.6 }) {
  const foot = (q, sx) => {
    q = ((q % 1) + 1) % 1;
    let z, y, pitch;
    if (q < ds) {
      const u = q / ds; z = front - (front + rear) * u;
      const off = ss(0.62, 1, u);                         // heel peels off towards toe-off
      y = ANKLE + off * 0.075; pitch = off * 0.55 - (1 - ss(0, 0.16, u)) * 0.28;
    } else {
      const u = (q - ds) / (1 - ds); const e = u * u * (3 - 2 * u);
      z = -rear + (front + rear) * e;
      y = ANKLE + 0.075 * (1 - ss(0, 0.35, u)) + lift * sin(Math.PI * Math.min(1, u * 1.08)) ** 1.3;
      pitch = 0.55 * (1 - ss(0, 0.5, u)) - 0.28 * ss(0.55, 1, u);
    }
    return { p: [sx * width, y, z], pitch };
  };
  const L = foot(p, 1), R = foot(p + 0.5, -1);
  o.lFootP = L.p; o.rFootP = R.p; o.lFootR = [L.pitch, 0.1, 0]; o.rFootR = [R.pitch, -0.1, 0];
  o.pelvis = [sin(TAU * p + 0.6) * sway, HIP_Y - drop + bob * cos(TAU * 2 * (p - 0.06)), 0];
  o.prot = [0, sin(TAU * p) * 0.1, sin(TAU * p + 0.6) * -0.04];
  return o;
}

// rotate a body-space offset by a tilt about x (the whole body pitching forward or back)
const tilt = (a, v) => [v[0], v[1] * cos(a) - v[2] * sin(a), v[1] * sin(a) + v[2] * cos(a)];
const lerpA = (a, b, t) => a.map((x, k) => x + (b[k] - x) * t);
// lying flat after a fall: backward (dir -1) or on the face (dir 1)
function fallPose(p, dir) {
  const o = blank();
  const k = ss(0.04, 0.72, p), bump = Math.sin(Math.PI * ss(0, 0.62, p)), settle = ss(0.72, 1, p);
  const a = dir * 1.47 * ss(0.08, 0.78, p) ** 1.15;
  o.pelvis = [0.03 * bump, 0.96 + (0.15 - 0.96) * k + 0.03 * Math.sin(Math.PI * settle), dir * 0.55 * k];
  o.prot = [a, 0.2 * bump * dir, 0.12 * k];
  const hip = (sx) => [sx * HIP_X + o.pelvis[0], o.pelvis[1], o.pelvis[2]];
  for (const sx of [1, -1]) {
    const lying = tilt(a, [sx * (0.13 + 0.04 * sx), -0.86, 0.02]), h = hip(sx);
    const stand = [sx * (HIP_X + 0.01), ANKLE, sx * 0.08];
    const t = ss(0.25, 0.85, p);
    const P = lerpA(stand, [h[0] + lying[0], Math.max(ANKLE, h[1] + lying[1]), h[2] + lying[2]], t);
    if (sx > 0) { o.lFootP = P; o.lFootR = [dir * 0.9 * t, 0.2, 0]; } else { o.rFootP = P; o.rFootR = [dir * 0.9 * t, -0.2, 0]; }
  }
  o.pole = [0, dir > 0 ? -1 : 1, dir > 0 ? 0.1 : 0.3];
  o.spine = [-dir * 0.25 * bump, 0, 0.1 * bump]; o.chest = [-dir * 0.15 * bump, 0.1, 0];
  o.neck = [dir > 0 ? -0.3 * k : 0.4 * k - 0.4 * bump, 0.5 * settle, 0]; o.head = [0, 0.4 * settle, 0.2 * settle];
  o.lArm = [-1.6 * bump - (dir > 0 ? 0.2 : 0.4) * k, 0, 0.15 + 1.15 * k]; o.lFore = [-0.3 - 0.4 * bump, 0, 0];
  o.rArm = [-1.9 * bump - 0.3 * k, 0, -0.15 - 0.9 * k]; o.rFore = [-0.4 - 0.5 * bump * (1 - k), 0, 0];
  return o;
}
const armed = (o, a = 0) => {          // shield forward on the left, axe carried on the right
  o.lArm = [-0.55 + 0.08 * a, 0, 0.32]; o.lFore = [-0.9, 0.25, 0];
  o.rArm = [-0.2 - 0.25 * a, 0, -0.12]; o.rFore = [-0.75, 0, 0];
  return o;
};
const POSES = {
  idle(p) {
    const o = blank(), s = sin(TAU * p), s2 = sin(TAU * 2 * p + 1);
    o.pelvis = [0.03 * s, HIP_Y - 0.02, 0]; o.prot = [0.02, 0.05 * s, -0.04 * s];
    o.spine = [0.04, 0.04 * s2, 0.04 * s]; o.chest = [0.02, 0, 0.015 * s];
    o.neck = [0.02, 0.35 * sin(TAU * p + 1), 0]; o.head = [0.04 * s2, 0.2 * sin(TAU * p + 1.3), 0];
    o.lFootP = [0.15, ANKLE, 0.05]; o.rFootP = [-0.15, ANKLE, -0.05];
    armed(o, s2 * 0.3);
    return o;
  },
  brace(p) {
    // shoving at the back of a press: weight forward, shield up, rocking
    const o = blank(), s = sin(TAU * p), b = sin(TAU * p * 2);
    o.pelvis = [0.02 * s, HIP_Y - 0.09 + 0.015 * b, -0.04]; o.prot = [0.28 + 0.05 * s, 0.1 * s, 0];
    o.lFootP = [0.14, ANKLE, 0.3]; o.rFootP = [-0.13, ANKLE, -0.36]; o.lFootR = [0, 0.15, 0]; o.rFootR = [0.2, -0.3, 0];
    o.spine = [0.1, -0.1 * s, 0]; o.chest = [0.06, -0.15, 0]; o.neck = [-0.35, 0.1 * s, 0];
    o.lArm = [-1.25, 0, 0.25]; o.lFore = [-0.9, 0.4, 0]; o.rArm = [-0.9 - 0.2 * b, 0, -0.25]; o.rFore = [-1.2, 0, 0];
    return o;
  },
  march(p) {
    const o = gait(blank(), p, { front: 0.32, rear: 0.4, lift: 0.12 });
    const a = sin(TAU * p);
    o.prot[0] = 0.08; o.spine = [0.06, -a * 0.07, 0]; o.chest = [0.03, -a * 0.09, 0]; o.neck = [-0.08, a * 0.08, 0];
    armed(o, a); o.rArm[0] += -0.25 * a;
    return o;
  },
  run(p) {
    const o = gait(blank(), p, { front: 0.42, rear: 0.5, lift: 0.18, drop: 0.1, bob: 0.04, ds: 0.45 });
    const a = sin(TAU * p);
    o.prot[0] = 0.22; o.spine = [0.12, -a * 0.12, 0]; o.chest = [0.06, -a * 0.14, 0]; o.neck = [-0.25, a * 0.1, 0];
    o.lArm = [0.5 * a - 0.5, 0, 0.3]; o.lFore = [-1.1, 0.2, 0]; o.rArm = [-0.6 * a - 0.3, 0, -0.15]; o.rFore = [-1.0, 0, 0];
    return o;
  },
  chop(p) {
    // axe overhead, down hard, wrench it free
    const o = blank();
    const up = ss(0, 0.42, p) * (1 - ss(0.46, 0.58, p)), hit = ss(0.46, 0.58, p) * (1 - ss(0.72, 1, p));
    o.pelvis = [0, HIP_Y - 0.08 - 0.06 * hit, 0.02]; o.prot = [0.12 + 0.25 * hit - 0.08 * up, -0.25 * up + 0.2 * hit, 0];
    o.lFootP = [0.15, ANKLE, 0.28]; o.rFootP = [-0.14, ANKLE, -0.3]; o.rFootR = [0.2, -0.3, 0];
    o.spine = [0.08 + 0.3 * hit - 0.15 * up, -0.2 * up, 0]; o.chest = [0.1 * hit - 0.12 * up, -0.2 * up + 0.15 * hit, 0]; o.neck = [-0.3 * hit + 0.1 * up, 0, 0];
    o.rArm = [-0.6 - 2.45 * up + 0.2 * hit, 0, -0.2 - 0.2 * up]; o.rFore = [-0.9 * up - 0.25 - 0.3 * (1 - up - hit), 0, 0];
    o.lArm = [-1.0 + 0.3 * hit, 0, 0.3]; o.lFore = [-0.9, 0.3, 0];
    return o;
  },
  climb(p) {
    const o = gait(blank(), p, { front: 0.3, rear: 0.25, lift: 0.32, drop: 0.16, bob: 0.03, ds: 0.5 });
    const a = sin(TAU * p);
    o.prot[0] = 0.5; o.spine = [0.2, -a * 0.12, 0]; o.chest = [0.1, -a * 0.1, 0]; o.neck = [-0.6, 0, 0];
    o.lArm = [-1.5 - 0.6 * a, 0, 0.3]; o.lFore = [-0.4, 0, 0]; o.rArm = [-1.5 + 0.6 * a, 0, -0.3]; o.rFore = [-0.5, 0, 0];
    return o;
  },
  flail(p) {
    const o = gait(blank(), p, { front: 0.36, rear: 0.42, lift: 0.16, drop: 0.08, bob: 0.04, ds: 0.48 });
    const a = sin(TAU * p), b = sin(TAU * 2 * p + 1), c = sin(TAU * 3 * p + 2);
    o.prot[0] = 0.1; o.spine = [-0.1, 0.25 * a, 0.1 * b]; o.chest = [-0.15, 0.2 * b, 0]; o.neck = [-0.4 + 0.2 * c, 0.5 * a, 0.2 * b];
    o.lArm = [-2.4 + 0.5 * b, 0, 0.6 + 0.4 * a]; o.lFore = [-0.6 + 0.5 * c, 0, 0];
    o.rArm = [-2.2 - 0.5 * c, 0, -0.6 + 0.4 * b]; o.rFore = [-0.5 + 0.4 * a, 0, 0];
    return o;
  },
  flung(p) {
    const o = blank(), a = -TAU * p * 0.75;
    o.prot = [a, 0.3, 0.2];
    for (const sx of [1, -1]) { const v = tilt(a, [sx * 0.3, -0.78, 0.15]); const P = [o.pelvis[0] + v[0], o.pelvis[1] + v[1], v[2]]; if (sx > 0) o.lFootP = P; else o.rFootP = P; }
    o.pole = [0, 0, 1];
    o.spine = [-0.2, 0, 0]; o.neck = [-0.4, 0.3 * sin(TAU * p * 2), 0];
    o.lArm = [-1.2, 0, 1.4 + 0.3 * sin(TAU * p * 3)]; o.lFore = [-0.3, 0, 0]; o.rArm = [-1.4, 0, -1.3 - 0.3 * sin(TAU * p * 3)]; o.rFore = [-0.4, 0, 0];
    return o;
  },
  die(p) { return fallPose(p, -1); },
  fall(p) { return fallPose(p, 1); },
  cheer(p) {
    const o = blank(), b = Math.abs(sin(TAU * p)), s = sin(TAU * 2 * p);
    o.pelvis = [0, HIP_Y - 0.06 + 0.05 * b, 0]; o.lFootP = [0.15, ANKLE, 0.05]; o.rFootP = [-0.15, ANKLE, -0.05];
    o.spine = [-0.08, 0, 0]; o.chest = [-0.1, 0.08 * sin(TAU * p), 0]; o.neck = [-0.35, 0, 0];
    o.rArm = [-2.75 - 0.2 * s, 0, -0.3]; o.rFore = [-0.3 + 0.2 * s, 0, 0];
    o.lArm = [-0.9, 0, 0.5]; o.lFore = [-0.8, 0.3, 0];
    return o;
  },
  slash(p) {
    // a champion's wide sweep, then back the other way
    const o = blank(), s = sin(TAU * p), c = cos(TAU * p);
    o.pelvis = [0.04 * s, HIP_Y - 0.12, 0]; o.prot = [0.12, 0.5 * s, 0];
    o.lFootP = [0.2, ANKLE, 0.25]; o.rFootP = [-0.2, ANKLE, -0.25];
    o.spine = [0.1, 0.4 * s, 0]; o.chest = [0.05, 0.35 * s, 0]; o.neck = [-0.1, -0.6 * s, 0];
    o.rArm = [-1.45, 0, -0.5 + 0.9 * s]; o.rFore = [-0.3 - 0.3 * c, 0, 0];
    o.lArm = [-0.9, 0, 0.45]; o.lFore = [-1.0, 0.3, 0];
    return o;
  },
};

const eq = (e) => new Q().setFromEuler(new E(e[0], e[1], e[2], 'YXZ'));
function solve(pose) {
  const rot = new Array(NB), pos = new Array(NB);
  const local = [pose.prot, pose.spine, pose.chest, pose.neck, pose.head, pose.lArm, pose.lFore, pose.lHand, pose.rArm, pose.rFore, pose.rHand];
  rot[0] = eq(pose.prot); pos[0] = new V3(...pose.pelvis);
  const child = (b) => {
    const par = PARENT[b];
    const off = new V3(REST[b][0] - REST[par][0], REST[b][1] - REST[par][1], REST[b][2] - REST[par][2]);
    pos[b] = off.applyQuaternion(rot[par]).add(pos[par]);
  };
  for (let b = 1; b <= 10; b++) { child(b); rot[b] = rot[PARENT[b]].clone().multiply(eq(local[b])); }
  for (const [th, sh, ft, tgt, fr] of [[B.lThigh, B.lShin, B.lFoot, pose.lFootP, pose.lFootR], [B.rThigh, B.rShin, B.rFoot, pose.rFootP, pose.rFootR]]) {
    child(th);
    const hip = pos[th], ank = new V3(...tgt), d = ank.clone().sub(hip);
    let len = d.length(); const maxLen = (L1 + L2) * 0.999;
    if (len > maxLen) { d.multiplyScalar(maxLen / len); len = maxLen; ank.copy(hip).add(d); }
    const dir = d.clone().normalize();
    const cosA = (L1 * L1 + len * len - L2 * L2) / (2 * L1 * len), a = Math.acos(Math.min(1, Math.max(-1, cosA)));
    const pole = new V3(...pose.pole); pole.addScaledVector(dir, -pole.dot(dir)).normalize();
    const knee = hip.clone().addScaledVector(dir, L1 * Math.cos(a)).addScaledVector(pole, L1 * Math.sin(a));
    rot[th] = new Q().setFromUnitVectors(DOWN, knee.clone().sub(hip).normalize());
    pos[sh] = knee; rot[sh] = new Q().setFromUnitVectors(DOWN, ank.clone().sub(knee).normalize());
    pos[ft] = ank; rot[ft] = eq(fr);
  }
  // the torch: held in the left hand, kept near upright whatever the arm does
  child(B.prop); rot[B.prop] = rot[B.lHand].clone().slerp(new Q(), 0.75);
  return { rot, pos };
}

export function bakeClips() {
  const NC = CLIPS.length, Hh = NC * ROWS;
  const data = new Uint16Array(FRAMES * Hh * 4), hf = THREE.DataUtils.toHalfFloat;
  const prev = new Array(NB), tmp = new V3();
  for (let c = 0; c < NC; c++) {
    const fn = POSES[CLIPS[c][0]];
    for (let f = 0; f < FRAMES; f++) {
      const { rot, pos } = solve(fn(CLIPS[c][3] ? f / (FRAMES - 1) : f / FRAMES));
      for (let b = 0; b < NB; b++) {
        const q = rot[b];
        if (f > 0 && prev[b].dot(q) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
        prev[b] = q;
        tmp.set(...REST[b]).applyQuaternion(q); tmp.subVectors(pos[b], tmp);
        let o = ((c * ROWS + b * 2) * FRAMES + f) * 4;
        data[o] = hf(q.x); data[o + 1] = hf(q.y); data[o + 2] = hf(q.z); data[o + 3] = hf(q.w);
        o += FRAMES * 4;
        data[o] = hf(tmp.x); data[o + 1] = hf(tmp.y); data[o + 2] = hf(tmp.z); data[o + 3] = hf(1);
      }
      // where the torch flame is, in the body's own space
      tmp.set(0, 0.62, 0).applyQuaternion(rot[B.prop]).add(pos[B.prop]);
      const o = ((c * ROWS + NB * 2) * FRAMES + f) * 4;
      data[o] = hf(tmp.x); data[o + 1] = hf(tmp.y); data[o + 2] = hf(tmp.z); data[o + 3] = hf(1);
    }
  }
  const tex = new THREE.DataTexture(data, FRAMES, Hh, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.needsUpdate = true;
  return { tex, rows: Hh };
}
