// Assembles the Forma-built parts into a jointed character.
// Every part's origin is its pivot (see model/build.mjs), so the rig is only a list of where
// each pivot sits on its parent. Bendy parts (body, ears, tail, antenna, scarf) are skinned
// to short bone chains at load time: weights come straight from how far along the part a vertex is.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

const NAMES = ['body', 'head', 'eye', 'glint', 'nose', 'ear', 'ear_tip', 'antenna', 'antenna_ball',
  'upper_arm', 'forearm', 'mitten', 'thigh', 'shin', 'boot', 'tail', 'tail_ball', 'scarf', 'scarf_end'];

export const DIM = {
  hipH: 0.295, hipW: 0.085, thigh: 0.12, shin: 0.1, ankle: 0.085,
  upperArm: 0.115, forearm: 0.085,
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
    const e = joint(head, side * 0.088, 0.172, 0.207);
    e.rotation.y = side * 0.38;
    const ball = mesh('eye'); e.add(ball);
    const glint = mesh('glint'); glint.position.set(0.012, 0.02, 0.023); glint.castShadow = false; e.add(glint);
    return { joint: e, ball, glint, home: e.position.clone(), side };
  });
  const nose = mesh('nose'); nose.position.set(0, 0.112, 0.226); head.add(nose);
  const ears = [1, -1].map((side) => chain(head, ['ear', 'ear_tip'],
    { n: 4, len: 0.36, pos: [side * 0.185, 0.305, -0.02], rot: [-0.3, 0, -side * 2.15] }));
  const antenna = chain(head, ['antenna'], { n: 3, len: 0.2, pos: [0, 0.4, 0], rot: [-0.12, 0, 0] });
  const antennaBall = mesh('antenna_ball'); antenna.tip.add(antennaBall);
  antennaBall.material.emissive = new THREE.Color(0.95, 0.42, 0.04);
  antennaBall.material.emissiveIntensity = 0.6;
  const glow = new THREE.PointLight(0xffb040, 0.35, 1.6, 2); antenna.tip.add(glow);

  // scarf
  const scarf = mesh('scarf'); scarf.position.set(0, 0.075, 0); s2.add(scarf);
  const scarfEnd = chain(s2, ['scarf_end'], { n: 3, len: 0.24, dir: -1, pos: [0.07, 0.085, 0.142], rot: [-0.5, 0, 0.14] });

  // tail
  const tail = chain(s0, ['tail'], { n: 4, len: 0.26, pos: [0, 0.07, -0.16], rot: [-1.15, 0, 0] });
  const tailBall = mesh('tail_ball'); tail.tip.add(tailBall);

  // arms: shoulder -> elbow -> wrist
  const arms = [1, -1].map((side) => {
    const shoulder = joint(s2, side * 0.15, 0.025, 0);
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
  ears.forEach((ear, k) => ear.bones.forEach((b, i) => { if (i) b.rotation.set(-0.05, 0, (k ? 1 : -1) * 0.3); }));
  tail.bones.forEach((b, i) => { if (i) b.rotation.x = 0.42; });
  scarfEnd.bones.forEach((b, i) => { if (i) b.rotation.x = 0.2; });

  return { root, hips, spine: [s0, s1, s2], neck, head, headMesh, eyes, nose, ears, antenna, antennaBall, glow,
    scarf, scarfEnd, tail, tailBall, arms, legs, parts };
}
