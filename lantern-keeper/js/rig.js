// Assembles the Forma-built parts into a jointed character.
// Every part's origin is its pivot (see model/build.mjs), so the rig is only a list of where
// each pivot sits on its parent. Bendy parts (body, ears, tail, antenna, scarf) are skinned
// to short bone chains at load time: weights come straight from how far along the part a vertex is.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

const NAMES = ['body', 'head', 'eye', 'glint', 'nose', 'ear', 'ear_tip', 'antenna', 'antenna_ball',
  'upper_arm', 'forearm', 'mitten', 'thigh', 'shin', 'boot', 'tail', 'tail_ball', 'scarf', 'scarf_end'];

// Chunky knit for the scarf: a tile of V stitches used as both bump and a slight tint.
function knitTexture() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 48;
  const g = c.getContext('2d');
  g.fillStyle = '#8f8f8f'; g.fillRect(0, 0, 64, 48);
  g.strokeStyle = '#fff'; g.lineWidth = 5.5; g.lineCap = 'round';
  for (let col = 0; col < 4; col++) for (let row = -1; row < 4; row++) {
    const x = col * 16, y = row * 12 + 2;
    g.beginPath(); g.moveTo(x + 2.5, y); g.lineTo(x + 8, y + 11); g.lineTo(x + 13.5, y); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
// UVs for a non-indexed geometry from a per-vertex function; triangles that straddle a wrap are unwrapped.
function setUV(geo, fn) {
  const pos = geo.attributes.position, uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i += 3) {
    const t = [0, 1, 2].map((k) => fn(pos.getX(i + k), pos.getY(i + k), pos.getZ(i + k)));
    for (const a of [0, 1]) {
      const hi = Math.max(t[0][a], t[1][a], t[2][a]);
      for (const p of t) if (hi - p[a] > 0.5) p[a] += 1;
    }
    t.forEach((p, k) => { uv[(i + k) * 2] = p[0]; uv[(i + k) * 2 + 1] = p[1]; });
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

export const DIM = {
  hipH: 0.295, hipW: 0.09, thigh: 0.12, shin: 0.1, ankle: 0.085,
  upperArm: 0.095, forearm: 0.07,
};

async function loadParts(base) {
  const loader = new GLTFLoader();
  const out = {};
  await Promise.all(NAMES.map(async (name) => {
    const gltf = await loader.loadAsync(`${base}${name}.glb`);
    let mesh = null;
    gltf.scene.traverse((o) => { if (o.isMesh && !mesh) mesh = o; });
    let geo = mesh.geometry.clone();
    geo.deleteAttribute('uv');
    geo.deleteAttribute('normal');
    geo = toCreasedNormals(mergeVertices(geo, 1e-5), Math.PI * 0.3);
    const mat = mesh.material.clone();
    mat.side = THREE.FrontSide;
    out[name] = { geo, mat };
  }));
  // knit the scarf: stitches run around the neck ring and down the hanging end
  const knit = knitTexture(), TAU = Math.PI * 2;
  setUV(out.scarf.geo, (x, y, z) => [Math.atan2(y, Math.hypot(x, z) - 0.132) / TAU + 0.5, Math.atan2(z, x) / TAU + 0.5]);
  setUV(out.scarf_end.geo, (x, y, z) => [x / 0.14 + (z > 0 ? 0 : 0.5), y / 0.25]);
  for (const [name, ru, rv] of [['scarf', 2, 9], ['scarf_end', 1.25, 3]]) {
    const m = out[name].mat, tex = knit.clone();
    tex.repeat.set(ru, rv); tex.needsUpdate = true;
    m.map = tex; m.bumpMap = tex; m.bumpScale = 6; m.color.multiplyScalar(1.25);
  }
  return out;
}

// Weights for a part modelled along Y: bone i owns the i-th segment, blended across each joint.
function skinAlongY(geo, n, len, dir) {
  const pos = geo.attributes.position;
  const idx = new Uint16Array(pos.count * 4);
  const wgt = new Float32Array(pos.count * 4);
  for (let i = 0; i < pos.count; i++) {
    const s = (pos.getY(i) * dir) / len * n - 0.5;
    const f = Math.min(n - 1, Math.max(0, s));
    const i0 = Math.min(n - 1, Math.floor(f));
    const i1 = Math.min(n - 1, i0 + 1);
    const w1 = i1 === i0 ? 0 : f - i0;
    idx[i * 4] = i0; idx[i * 4 + 1] = i1;
    wgt[i * 4] = 1 - w1; wgt[i * 4 + 1] = w1;
  }
  const g = geo.clone();
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(idx, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(wgt, 4));
  return g;
}

export async function buildRig(base = 'assets/parts/') {
  const parts = await loadParts(base);
  const binds = [];
  const mesh = (name) => {
    const m = new THREE.Mesh(parts[name].geo, parts[name].mat);
    m.castShadow = true; m.receiveShadow = true;
    return m;
  };
  const joint = (parent, x = 0, y = 0, z = 0) => {
    const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g;
  };
  // A bone chain along Y carrying one or more skinned meshes.
  const chain = (parent, names, { n, len, dir = 1, pos = [0, 0, 0], rot = [0, 0, 0] }) => {
    const root = joint(parent, ...pos);
    root.rotation.set(...rot);
    const seg = len / n, bones = [];
    for (let i = 0; i < n; i++) {
      const b = new THREE.Bone();
      if (i) b.position.y = dir * seg;
      (i ? bones[i - 1] : root).add(b);
      bones.push(b);
    }
    const tip = new THREE.Object3D();
    tip.position.y = dir * seg;
    bones[n - 1].add(tip);
    const skeleton = new THREE.Skeleton(bones);
    const meshes = names.map((name) => {
      const sm = new THREE.SkinnedMesh(skinAlongY(parts[name].geo, n, len, dir), parts[name].mat);
      sm.castShadow = true; sm.receiveShadow = true; sm.frustumCulled = false;
      root.add(sm);
      binds.push([sm, skeleton]);
      return sm;
    });
    return { root, bones, tip, seg, dir, meshes, skeleton };
  };

  const root = new THREE.Group();
  const hips = joint(root, 0, DIM.hipH, 0);

  // body + spine
  const spine = chain(hips, ['body'], { n: 3, len: 0.36, dir: 1 });
  const [s0, s1, s2] = spine.bones;

  // head
  const neck = joint(s2, 0, 0.085, 0);
  const head = joint(neck);
  const headMesh = mesh('head'); head.add(headMesh);
  const eyes = [1, -1].map((side) => {
    const e = joint(head, side * 0.118, 0.178, 0.208);
    e.rotation.y = side * 0.5;
    const ball = mesh('eye'); e.add(ball);
    const glint = mesh('glint'); glint.position.set(0.009, 0.022, 0.016); glint.castShadow = false; e.add(glint);
    return { joint: e, ball, glint, home: e.position.clone(), side };
  });
  const nose = mesh('nose'); nose.position.set(0, 0.146, 0.236); head.add(nose);
  const ears = [1, -1].map((side) => chain(head, ['ear', 'ear_tip'],
    { n: 4, len: 0.6, pos: [side * 0.14, 0.355, -0.02], rot: [-0.05, 0, -side * 2.5] }));
  const antenna = chain(head, ['antenna'], { n: 3, len: 0.12, pos: [0, 0.395, 0], rot: [0, 0, 0] });
  const antennaBall = mesh('antenna_ball'); antenna.tip.add(antennaBall);
  antennaBall.material.emissive = new THREE.Color(1.0, 0.33, 0.02);
  antennaBall.material.emissiveIntensity = 0.5;
  const glow = new THREE.PointLight(0xffb040, 0.35, 1.6, 2); antenna.tip.add(glow);

  // scarf
  const scarf = mesh('scarf'); scarf.position.set(0, 0.035, 0); s2.add(scarf);
  const scarfEnd = chain(s2, ['scarf_end'], { n: 3, len: 0.25, dir: -1, pos: [0.035, 0.045, 0.135], rot: [-0.3, 0, 0.03] });

  // tail
  const tail = chain(s0, ['tail'], { n: 4, len: 0.2, pos: [0, -0.06, -0.155], rot: [-1.85, 0, 0] });
  const tailBall = mesh('tail_ball'); tail.tip.add(tailBall);

  // arms: shoulder -> elbow -> wrist
  const arms = [1, -1].map((side) => {
    const shoulder = joint(s2, side * 0.15, -0.035, 0);
    shoulder.add(mesh('upper_arm'));
    const elbow = joint(shoulder, 0, -DIM.upperArm, 0);
    elbow.add(mesh('forearm'));
    const wrist = joint(elbow, 0, -DIM.forearm, 0);
    const mitt = mesh('mitten'); mitt.scale.x = side; wrist.add(mitt);
    return { side, shoulder, elbow, wrist };
  });

  // legs: hip -> knee -> ankle, solved with two-bone IK in motion.js
  const legs = [1, -1].map((side) => {
    const hip = joint(hips, side * DIM.hipW, 0, 0);
    hip.add(mesh('thigh'));
    const knee = joint(hip, 0, -DIM.thigh, 0);
    knee.add(mesh('shin'));
    const ankle = joint(knee, 0, -DIM.shin, 0);
    ankle.add(mesh('boot'));
    return { side, hip, knee, ankle };
  });

  root.updateMatrixWorld(true);
  for (const [sm, skeleton] of binds) sm.bind(skeleton);

  // resting curl of the floppy parts (applied after binding so the mesh follows)
  ears.forEach((ear, k) => ear.bones.forEach((b, i) => { if (i) b.rotation.set(-0.05, 0, (k ? 1 : -1) * 0.2); }));
  tail.bones.forEach((b, i) => { if (i) b.rotation.x = 0.55; });
  scarfEnd.bones.forEach((b, i) => { if (i) b.rotation.x = 0.1; });

  return { root, hips, spine: [s0, s1, s2], neck, head, headMesh, eyes, nose, ears, antenna, antennaBall, glow,
    scarf, scarfEnd, tail, tailBall, arms, legs, parts };
}
