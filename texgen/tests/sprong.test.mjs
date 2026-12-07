import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
registerHooks({ resolve(name, context, next) { return next(name === 'three' ? new URL('../vendor/three.module.js', import.meta.url).href : name, context); } });
const THREE = await import('../vendor/three.module.js');
const { CHARACTERS } = await import('../characters.js');
const { makeRig, makeState, update, play, CLIPS } = await import('../anim.js');
const { retarget, makeClip } = await import('../sprong.js');

// The 22 joints SprongMotion names, as a plain T-pose in metres: facing +z, so its left side is +x.
const NAMES = ['pelvis', 'l_hip', 'r_hip', 'spine1', 'l_knee', 'r_knee', 'spine2', 'l_ankle', 'r_ankle', 'spine3', 'l_foot', 'r_foot', 'neck', 'l_collar', 'r_collar', 'head', 'l_shoulder', 'r_shoulder', 'l_elbow', 'r_elbow', 'l_wrist', 'r_wrist'];
const PARENTS = [-1, 0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 9, 9, 12, 13, 14, 16, 17, 18, 19];
// As the model's skeleton stands at ease: the lower spine leans back a little, the head sits forward of the neck, toes point down to the floor.
const OFFSETS = [[0, 0, 0], [0.09, 0, 0], [-0.09, 0, 0], [0, 0.1277, -0.0247], [0.018, -0.4, -0.042], [-0.018, -0.4, -0.042], [0, 0.13, 0.0247], [0, -0.42, 0], [0, -0.42, 0], [0, 0.06, 0], [0, -0.0644, 0.1241], [0, -0.0644, 0.1241],
  [0, 0.2, 0], [0.07, -0.09, 0], [-0.07, -0.09, 0], [0, 0.0948, 0.0319], [0.11, 0.02, 0], [-0.11, 0.02, 0], [0.26, 0, 0], [-0.26, 0, 0], [0.25, 0, 0], [-0.25, 0, 0]];
const LEG = Math.hypot(0.018, 0.4, 0.042) + 0.42, PELVIS = 0.07 + 0.42 + 0.4; // toe bone 0.14: the ankle stands 0.07 up
const id = Object.fromEntries(NAMES.map((n, i) => [n, i]));

/** A motion of `frames` frames; pose(f) returns { root: [x, y, z], yaw, set: { joint: [x, y, z] offsets to add in the body's frame } }. */
function motion(frames, pose = () => ({})) {
  const joints = new Float32Array(frames * 22 * 3), contacts = new Uint8Array(frames * 4).fill(1);
  for (let f = 0; f < frames; f++) {
    const { root = [0, 0, 0], yaw = 0, set = {}, air = false } = pose(f), local = [];
    for (let j = 0; j < 22; j++) local.push(PARENTS[j] < 0 ? new THREE.Vector3(0, PELVIS, 0) : local[PARENTS[j]].clone().add(new THREE.Vector3(...OFFSETS[j])));
    for (const [name, d] of Object.entries(set)) local[id[name]].add(new THREE.Vector3(...d));
    local.forEach((p, j) => { p.applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw).add(new THREE.Vector3(...root)); joints.set([p.x, p.y, p.z], (f * 22 + j) * 3); });
    if (air) contacts.fill(0, f * 4, f * 4 + 4);
  }
  return { frames, fps: 20, names: NAMES, parents: PARENTS, joints, offsets: new Float32Array(OFFSETS.flat()), contacts };
}
const at = (m) => new THREE.Vector3().setFromMatrixPosition(m);
const figures = ['hero', 'woman', 'guard'].filter((n) => CHARACTERS[n]);
const rigOf = (name) => makeRig(CHARACTERS[name].build(1, 0).rig);
const pose = (R, clip, t) => { CLIPS.sprongTest = clip; const st = makeState('sprongTest', R); update(R, st, 0, { at: t }); delete CLIPS.sprongTest; return st; };

test('the standing skeleton maps to a standing figure with arms out to its sides', () => {
  const clip = makeClip(motion(4));
  for (const name of figures) {
    const R = rigOf(name), st = pose(R, clip, 0.05), P = st.last;
    for (const key of ['ry', 'hy', 'hrx', 'hry', 'hrz', 'cx', 'cy', 'cz', 'nx', 'ny', 'nz', 'fRx', 'fRy', 'fRz', 'fLx', 'fLy', 'fLz', 'fRp', 'fLp', 'fRw', 'fLw']) assert.ok(Math.abs(P[key]) < 4e-3, `${name} ${key} = ${P[key]}`);
    assert.equal(P.gr, 1);
    assert.ok(P.aRx > 0.95 && P.aLx > 0.95 && Math.abs(P.aRy) < 0.05, 'both hands straight out');
    assert.ok(at(st.M.handR).x > at(st.M.armR).x && at(st.M.handL).x < at(st.M.armL).x, `${name}: hands on their own sides`);
  }
});

test('the source left hand is the hand on the figure +x side, and a raised hand ends above the head', () => {
  const up = motion(3, () => ({ set: { l_elbow: [-0.2, 0.2, 0], l_wrist: [-0.4, 0.5, 0] } })), clip = makeClip(up);
  for (const name of figures) {
    const R = rigOf(name), st = pose(R, clip, 0.05);
    assert.ok(at(st.M.handR).y > at(st.M.armR).y + R.arm.R.len * 0.5, `${name}: +x hand raised`);
    assert.ok(at(st.M.handL).y < at(st.M.armL).y + R.arm.L.len * 0.3, `${name}: the other hand is not`);
  }
});

test('a crouch lowers the hips in leg lengths and keeps the soles on the floor', () => {
  const crouch = motion(3, () => ({ root: [0, -0.3, 0], set: { l_knee: [0, 0.15, 0.25], r_knee: [0, 0.15, 0.25], l_ankle: [0, 0.3, 0], r_ankle: [0, 0.3, 0], l_foot: [0, 0.3, 0], r_foot: [0, 0.3, 0] } })), clip = makeClip(crouch);
  for (const name of figures) {
    const R = rigOf(name), st = pose(R, clip, 0.05);
    assert.ok(Math.abs(st.last.hy + 0.3 / LEG) < 4e-3);
    assert.ok(at(st.M.hips).y < R.o.hips.y - R.L * 0.2, `${name}: hips dropped`);
    for (const S of ['R', 'L']) assert.ok(at(st.M['foot' + S]).y > -1e-6 && at(st.M['foot' + S]).y < R.o.footR.y + R.L * 0.15, `${name}: foot ${S} stays down`);
  }
});

test('travel and turning follow the root; without travel the figure stays over the spot', () => {
  const walk = motion(41, (f) => ({ root: [0.5 * f / 40, 0, 1.64 * f / 40], yaw: (Math.PI / 2) * f / 40 })), R = rigOf(figures[0]);
  const moving = pose(R, makeClip(walk, { travel: true }), 2), still = pose(R, makeClip(walk), 2);
  assert.ok(Math.abs(at(moving.M.root).z - (1.64 / LEG) * R.L) < 1e-4 && Math.abs(at(moving.M.root).x - (0.5 / LEG) * R.L) < 1e-4, 'two leg lengths forward, in the figure own scale');
  assert.ok(Math.hypot(at(still.M.root).x, at(still.M.root).z) < 1e-8);
  for (const st of [moving, still]) assert.ok(new THREE.Vector3(0, 0, 1).transformDirection(st.M.hips).x > 0.999, 'turned a quarter to +x');
});

test('an airborne frame releases the floor; a looped clip wraps without a seam in time', () => {
  const hop = motion(9, (f) => ({ root: [0, f === 4 ? 0.4 : 0, 0], air: f === 4 })), R = rigOf(figures[0]);
  const st = pose(R, makeClip(hop), 4 / 20); assert.equal(st.ground, false); assert.ok(at(st.M.footR).y > R.o.footR.y + R.L * 0.3);
  const loop = makeClip(motion(10, (f) => ({ yaw: 0.1 * f })), { loop: true }); assert.equal(loop.dur, 0);
  const a = {}, b = {}; loop.fn(a, 0.25, { R }); loop.fn(b, 0.25 + 10 / 20, { R }); assert.ok(Math.abs(a.ry - b.ry) < 1e-9);
});

test('a generated clip fades in from another clip and plays to its end', () => {
  const R = rigOf(figures[0]), st = makeState('idle', R); CLIPS.sprongTest = makeClip(motion(21, (f) => ({ set: { r_wrist: [0, 0.3 * Math.sin(f), 0.2] } })));
  update(R, st, 0.1); play(st, 'sprongTest');
  for (let f = 0; f < 90; f++) { update(R, st, 1 / 60, { show: true }); for (const m of Object.values(st.M)) assert.ok(m.elements.every(Number.isFinite)); }
  assert.equal(st.done, true); delete CLIPS.sprongTest;
});
