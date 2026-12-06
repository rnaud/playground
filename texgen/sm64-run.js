import * as T from 'three';
import { SM64_RUN as DATA } from './motion/sm64-run-data.js';

const V = (...a) => new T.Vector3(...a), Q = () => new T.Quaternion();
const BODY = new T.Quaternion(0.5, 0.5, 0.5, 0.5).invert();
// The source shoe points along +X, whereas our shoe points along +Z.
const SHOE = Q().setFromAxisAngle(V(0, 1, 0), Math.PI / 2);
export const RUN_FRAMES = DATA.frames;
export const RUN_CADENCE = 2;

/** Periodic quaternion sampling, including the final frame's full interval.
 * Keep source poses; interpolate rotations instead of stepping or averaging Euler angles. */
export function sampleRun(phase) {
  const frame = ((phase % 1 + 1) % 1) * DATA.frames, a = Math.floor(frame), b = (a + 1) % DATA.frames, t = frame - a;
  const rotations = {};
  for (const [name, values] of Object.entries(DATA.rotations)) {
    rotations[name] = Q().fromArray(values, a * 4).slerp(Q().fromArray(values, b * 4), t).normalize();
    // The source's last and first rotations differ noticeably. At our slower
    // clock, joining them in one source frame produces a wrist flick. Bridge
    // three frames on either side of the seam; retain the other 66 source poses.
    if (frame > DATA.frames - 3 || frame < 3) {
      const u = (frame < 3 ? frame + 3 : frame - (DATA.frames - 3)) / 6, ease = u * u * (3 - 2 * u);
      rotations[name].fromArray(values, (DATA.frames - 3) * 4).slerp(Q().fromArray(values, 3 * 4), ease).normalize();
    }
  }
  return { rotations, height: T.MathUtils.lerp(DATA.height[a], DATA.height[b], t) };
}

function corrections(R) {
  const fix = { hips: BODY, chest: BODY, head: BODY, footR: SHOE, footL: SHOE };
  for (const S of ['R', 'L']) for (const [bone, end] of [['arm', 'fore'], ['fore', 'hand'], ['thigh', 'shin'], ['shin', 'foot']]) {
    fix[bone + S] = Q().setFromUnitVectors(R.o[end + S].clone().sub(R.o[bone + S]).normalize(), V(1, 0, 0));
  }
  for (const S of ['R', 'L']) fix['hand' + S] = fix['fore' + S];
  return fix;
}

/** Retarget the original run onto the hero, after the procedural solver. Rotation
 * blending is local to each joint so limbs retain their lengths during transitions.
 * Physics still owns world translation, facing and jump height. */
export function applyOriginalRun(R, st, inp) {
  if (!R.originalRun) return;
  const running = st.clip === 'run', smooth = (x) => x * x * (3 - 2 * x);
  if (running) { st.runPhase = inp.at != null ? inp.at * RUN_CADENCE : st.ph; st.runWeight = st.from ? T.MathUtils.lerp(st.runExitWeight || 0, 1, smooth(st.fade)) : 1; }
  else st.runWeight = (st.runExitWeight || 0) * (1 - smooth(st.fade));
  const weight = st.runWeight;
  if (!weight) return;
  const sample = sampleRun(st.runPhase || 0), fix = R.runCorrections ||= corrections(R), target = { root: Q() };
  for (const [name, q] of Object.entries(sample.rotations)) target[name] = q.multiply(fix[name]);
  const old = {}, posed = {}, one = V(1, 1, 1);
  for (const name of Object.keys(R.parent)) {
    const position = V(), rotation = Q(), scale = V(); st.M[name].decompose(position, rotation, scale);
    old[name] = { position, rotation, scale };
  }
  for (const [name, parent] of Object.entries(R.parent)) {
    const prev = old[name], parentOld = old[parent], parentNew = posed[parent];
    if (!target[name]) target[name] = target[parent].clone().multiply(parentOld.rotation.clone().invert()).multiply(prev.rotation);
    const q = parent ? parentOld.rotation.clone().invert().multiply(prev.rotation) : prev.rotation.clone();
    const want = parent ? target[parent].clone().invert().multiply(target[name]) : target[name];
    // Never drag an airborne root back toward a grounded run during takeoff.
    if (name !== 'root' || st.ground) q.slerp(want, weight);
    if (parent) q.premultiply(parentNew.rotation);
    const p = parent ? prev.position.clone().sub(parentOld.position).applyQuaternion(parentOld.rotation.clone().invert()) : prev.position.clone();
    if (!parent && st.ground) p.multiplyScalar(1 - weight);
    if (parent) {
      const rest = R.o[name].clone().sub(R.o[parent]);
      if (name === 'hips') rest.y += (sample.height - DATA.neutralHipHeight) * R.L / DATA.legLength;
      p.lerp(rest, weight).applyQuaternion(parentNew.rotation).add(parentNew.position);
    }
    posed[name] = { position: p, rotation: q };
    st.M[name].compose(p, q, name.startsWith('prop') ? prev.scale : one);
  }
  // A pose fit changes limb lengths: lift the visual skeleton just enough to keep
  // both soles above the floor. app.js also checks the actual shoe vertices.
  if (st.ground) {
    let low = 0;
    for (const S of ['R', 'L']) for (const z of [R.sole[0], -R.sole[1]]) low = Math.min(low, V(0, -R.sole[2], z).applyMatrix4(st.M['foot' + S]).y);
    if (low < 0) for (const m of Object.values(st.M)) m.elements[13] -= low;
  }
}
