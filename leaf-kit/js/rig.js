// Assembles the Forma-built parts into a jointed character.
// Every part's origin is its pivot (see model/build.mjs), so the rig is only a list of where
// each pivot sits on its parent. Bendy parts (body, ears, tail) are skinned to short bone
// chains at load time: weights come straight from how far along the part a vertex is.
// Shading is flat toon colour with one shadow tone and an ink outline, after model/concept.jpg.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

// part -> colour name
const PARTS = {
  body: 'orange', belly: 'cream', head: 'orange', mask: 'cream', eye: 'ink', glint: 'white', nose: 'ink', smile: 'ink',
  tuft: 'orange', ear: 'orange', ear_tip: 'brown', ear_in: 'cream', leaf: 'leaf',
  upper_arm: 'orange', forearm: 'orange', paw: 'brown', thigh: 'orange', shin: 'orange', foot: 'brown',
  tail: 'orange', tail_tip: 'cream',
};
// sampled from the concept sheet
const COLORS = { orange: 0xe07e43, cream: 0xf9d8ae, brown: 0x80492f, ink: 0x2a1a14, white: 0xffffff, leaf: 0x8aa24c };
const LINE = 0x6b3a26, LINE_W = 0.0045;

export const DIM = {
  hipH: 0.19, hipW: 0.115, thigh: 0.09, shin: 0.08, ankle: 0.05,
  upperArm: 0.08, forearm: 0.06,
  eye: 0.6, look: 0.6,          // eye height, for look-at
};

// two flat tones: light, and one soft shadow
function toonRamp() {
  const t = new THREE.DataTexture(new Uint8Array([160, 160, 160, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255]), 5, 1, THREE.RGBAFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true;
  return t;
}
// Inverted hull: back faces pushed out along the normal, drawn in ink.
function outlineMaterial(width) {
  const m = new THREE.MeshBasicMaterial({ color: LINE, side: THREE.BackSide });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = position + normalize(normal) * ${width.toFixed(4)};`);
  };
  m.customProgramCacheKey = () => 'outline' + width;
  return m;
}

async function loadParts(base) {
  const loader = new GLTFLoader(), ramp = toonRamp();
  const mats = Object.fromEntries(Object.entries(COLORS).map(([k, c]) => [k, new THREE.MeshToonMaterial({ color: c, gradientMap: ramp })]));
  const out = {};
  await Promise.all(Object.keys(PARTS).map(async (name) => {
    const gltf = await loader.loadAsync(`${base}${name}.glb`);
    let mesh = null;
    gltf.scene.traverse((o) => { if (o.isMesh && !mesh) mesh = o; });
    let geo = mesh.geometry.clone();
    geo.deleteAttribute('uv');
    geo.deleteAttribute('normal');
    geo = mergeVertices(geo, 1e-5);
    geo.computeVertexNormals();                  // fully smooth: the outline hull must not split at edges
    out[name] = { geo, mat: mats[PARTS[name]] };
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
  const lineMat = outlineMaterial(LINE_W), fineMat = outlineMaterial(LINE_W * 0.5);
  const NO_LINE = new Set(['eye', 'glint', 'nose', 'smile']);
  const FINE = new Set(['leaf', 'tuft', 'ear_in']);
  const lineFor = (name) => (NO_LINE.has(name) ? null : FINE.has(name) ? fineMat : lineMat);
  const mesh = (name) => {
    const m = new THREE.Mesh(parts[name].geo, parts[name].mat);
    m.castShadow = true;                        // no self-shadowing: the toon ramp is the only shadow tone
    const lm = lineFor(name);
    if (lm) m.add(new THREE.Mesh(parts[name].geo, lm));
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
    const meshes = [];
    for (const name of names) {
      const g = skinAlongY(parts[name].geo, n, len, dir);
      for (const mat of [parts[name].mat, lineFor(name)]) {
        if (!mat) continue;
        const sm = new THREE.SkinnedMesh(g, mat);
        sm.castShadow = mat === parts[name].mat; sm.frustumCulled = false;
        root.add(sm);
        binds.push([sm, skeleton]);
        meshes.push(sm);
      }
    }
    return { root, bones, tip, seg, dir, meshes, skeleton };
  };

  const root = new THREE.Group();
  const hips = joint(root, 0, DIM.hipH, 0);

  // body + spine
  const spine = chain(hips, ['body', 'belly'], { n: 3, len: 0.36, dir: 1 });
  const [s0, s1, s2] = spine.bones;

  // head: centre 0.1 above the neck
  const HC = 0.1;
  const neck = joint(s2, 0, 0.06, 0);
  const head = joint(neck);                       // animated: turn, tilt, squash
  const hd = joint(head); hd.scale.setScalar(1.1); // everything on the head hangs off this
  const headMesh = mesh('head'); hd.add(headMesh);
  hd.add(mesh('mask'));
  const eyes = [1, -1].map((side) => {
    const e = joint(hd, side * 0.112, HC + 0.03, 0.213);
    e.rotation.y = side * 0.42;
    const ball = mesh('eye'); e.add(ball);
    const glint = mesh('glint'); glint.position.set(0.004, 0.006, 0.007); glint.castShadow = false; e.add(glint);
    return { joint: e, ball, glint, home: e.position.clone(), glintHome: glint.position.clone(), side };
  });
  const nose = mesh('nose'); nose.position.set(0, HC + 0.004, 0.262); hd.add(nose);
  const smile = mesh('smile'); smile.position.set(0, HC - 0.01, 0.268); smile.rotation.x = 0.2; hd.add(smile);
  // cheek fur: three tufts fanned out and down on each side
  for (const side of [1, -1]) {
    for (const [x, y, z, a, s] of [[0.2, 0.02, 0.03, 1.75, 0.95], [0.2, -0.035, 0.05, 2.1, 1.1], [0.175, -0.085, 0.07, 2.45, 0.9]]) {
      const t = mesh('tuft'); t.position.set(side * x, HC + y, z); t.rotation.set(0.15, 0, -side * a); t.scale.setScalar(s); hd.add(t);
    }
  }
  const ears = [1, -1].map((side) => chain(hd, ['ear', 'ear_tip', 'ear_in'],
    { n: 3, len: 0.36, pos: [side * 0.165, HC + 0.09, -0.015], rot: [0.04, side * 0.3, -side * 0.27] }));
  // the leaf rides a short springy stalk so it bobs and flutters behind the head's motion
  const antenna = chain(hd, [], { n: 2, len: 0.05, pos: [0.01, HC + 0.17, 0.03], rot: [0.1, 0, 0] });
  const antennaBall = mesh('leaf');
  antennaBall.rotation.set(-1.15, 0, 2.05); antennaBall.position.set(0.12, 0.05, 0.03);
  antenna.tip.add(antennaBall);

  // tail: a big brush on the low back, leaning to one side so it shows from the front
  const tailRest = [-0.95, 0, -0.55];
  const tail = chain(s0, ['tail', 'tail_tip'], { n: 4, len: 0.46, pos: [-0.03, -0.01, -0.2], rot: tailRest });

  // arms: shoulder -> elbow -> wrist
  const arms = [1, -1].map((side) => {
    const shoulder = joint(s2, side * 0.255, 0.035, 0.0);
    shoulder.add(mesh('upper_arm'));
    const elbow = joint(shoulder, 0, -DIM.upperArm, 0);
    elbow.add(mesh('forearm'));
    const wrist = joint(elbow, 0, -DIM.forearm, 0);
    wrist.add(mesh('paw'));
    return { side, shoulder, elbow, wrist };
  });

  // legs: hip -> knee -> ankle, solved with two-bone IK in motion.js
  const legs = [1, -1].map((side) => {
    const hip = joint(hips, side * DIM.hipW, 0, 0);
    hip.add(mesh('thigh'));
    const knee = joint(hip, 0, -DIM.thigh, 0);
    knee.add(mesh('shin'));
    const ankle = joint(knee, 0, -DIM.shin, 0);
    ankle.add(mesh('foot'));
    return { side, hip, knee, ankle };
  });

  root.updateMatrixWorld(true);
  for (const [sm, skeleton] of binds) sm.bind(skeleton);

  // resting curl of the floppy parts (applied after binding so the mesh follows)
  tail.bones.forEach((b, i) => { if (i) b.rotation.x = 0.2; });

  return { root, hips, spine: [s0, s1, s2], neck, head, headMesh, eyes, nose, ears, antenna, antennaBall,
    tail, tailRest, arms, legs, parts };
}
