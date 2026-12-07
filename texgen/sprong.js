// Text-to-motion clips. A SprongMotion clip is 22 joint positions at 20 fps on a human skeleton (metres, y up,
// facing +z). It is not played on that skeleton: each frame is turned into the same pose a hand-written clip in
// anim.js fills in (hips and chest turned, hands in arm lengths, feet in leg lengths), so the solver fits it to
// any figure, lanky or round, and still keeps hands out of bellies, skirts over knees and soles on the floor.
import * as T from 'three';

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z), Q = () => new T.Quaternion(), UP = V(0, 1, 0);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;
// anim.js calls a figure's +x side R. The source faces +z with y up, so its left side is the +x one.
const SIDES = [['R', 'l', 1], ['L', 'r', -1]];
const E = new T.Euler();
// How SprongMotion's skeleton stands at ease, from its "stands still" clips: the directions pelvis to spine1, spine2 to neck and
// neck to head; the ankle's height, the toe joint's height and how far the ankle is behind the pelvis, in toe-bone lengths; and
// how far apart the ankles are, in hip widths. A frame like this maps to a figure standing as it was built.
const STAND = { spine: [0, 0.982, -0.19], chest: [0, 1, 0], neck: [0, 0.948, 0.319], ankle: 0.5, toe: 0.04, back: -0.3, width: 1.2 };

/** Orientation with y along up and x as near to across as that allows. */
function frameOf(across, up) {
  const y = up.clone().normalize(), x = across.clone().addScaledVector(y, -across.dot(y)).normalize(), z = V().crossVectors(x, y);
  return Q().setFromRotationMatrix(new T.Matrix4().makeBasis(x, y, z));
}

/** What one frame of joints says about the body, in the terms of anim.js poses. get(name) is a joint, in metres. */
function describe(get, rest, lengths, state) {
  const out = {}, pelvis = get('pelvis');
  const qh = frameOf(get('l_hip').sub(get('r_hip')), get('spine1').sub(pelvis)).multiply(rest.hips);
  const qc = frameOf(get('l_shoulder').sub(get('r_shoulder')), get('neck').sub(get('spine2'))).multiply(rest.chest);
  const nod = Q().setFromUnitVectors(rest.neck.clone().applyQuaternion(qc), get('head').sub(get('neck')).normalize());
  // Heading: where the hips face on the ground. A body lying down faces the sky; it keeps the heading it had.
  const fwd = V(0, 0, 1).applyQuaternion(qh);
  if (Math.hypot(fwd.x, fwd.z) > 0.35) { const yaw = Math.atan2(fwd.x, fwd.z); state.yaw = yaw + Math.PI * 2 * Math.round((state.yaw - yaw) / (Math.PI * 2)); }
  const qy = Q().setFromAxisAngle(UP, state.yaw), back = qy.clone().invert(), chestBack = qc.clone().invert();
  out.yaw = state.yaw; out.tx = pelvis.x / lengths.leg; out.tz = pelvis.z / lengths.leg; out.hy = (pelvis.y - rest.pelvisY) / lengths.leg;
  out.hips = back.clone().multiply(qh); out.chest = qh.clone().invert().multiply(qc); out.head = chestBack.clone().multiply(nod).multiply(qc);
  const ground = V(pelvis.x, 0, pelvis.z); let lowest = 1e9;
  for (const [S, side, s] of SIDES) {
    const hip = get(side + '_hip'), knee = get(side + '_knee'), ankle = get(side + '_ankle'), toe = get(side + '_foot'), r = rest[S];
    const a = ankle.clone().sub(ground).applyQuaternion(back), t = toe.clone().sub(ankle).applyQuaternion(back).normalize();
    const flat = Math.hypot(t.x, t.z), turn = flat > 0.3 ? Math.atan2(t.x, t.z) - r.toeYaw : 0;
    const leg = ankle.clone().sub(hip), bend = knee.clone().sub(hip); bend.addScaledVector(leg, -bend.dot(leg) / Math.max(1e-9, leg.lengthSq()));
    const n = bend.length(); bend.applyQuaternion(back).applyAxisAngle(UP, -turn);
    out['f' + S] = [s * (a.x - r.ankle.x) / lengths.leg, (a.y - r.ankle.y) / lengths.leg, (a.z - r.ankle.z) / lengths.leg,
      Math.asin(clamp(-t.y, -1, 1)) - r.toePitch, s * turn, n > 0.02 ? clamp((s * bend.x) / Math.max(0.3 * n, bend.z), -1.5, 1.5) : 0];
    lowest = Math.min(lowest, a.y - r.ankle.y);
    const shoulder = get(side + '_shoulder'), elbow = get(side + '_elbow'), wrist = get(side + '_wrist');
    const reach = wrist.clone().sub(shoulder), fold = elbow.clone().sub(shoulder); fold.addScaledVector(reach, -fold.dot(reach) / Math.max(1e-9, reach.lengthSq()));
    if (fold.length() > 0.015) state['pole' + S] = fold.applyQuaternion(chestBack).normalize(); // a straight arm has no elbow direction: it keeps the last one
    reach.applyQuaternion(chestBack).divideScalar(lengths.arm);
    const pole = state['pole' + S];
    out['a' + S] = [s * reach.x, reach.y, reach.z, s * pole.x, pole.y, pole.z];
  }
  out.lowest = lowest * lengths.leg; // metres the lower ankle is above where it stands
  return out;
}

/** A motion from the worker ({ frames, fps, names, parents, joints, offsets, contacts }) as frames the solver understands. */
export function retarget(motion) {
  const { frames, fps, names, parents, joints, offsets, contacts } = motion, count = names.length, id = Object.fromEntries(names.map((n, i) => [n, i]));
  for (const name of ['pelvis', 'spine1', 'spine2', 'neck', 'head', ...SIDES.flatMap(([, s]) => ['hip', 'knee', 'ankle', 'foot', 'shoulder', 'elbow', 'wrist'].map((j) => `${s}_${j}`))]) if (id[name] == null) throw new Error(`The motion has no ${name} joint.`);
  // The clip's skeleton gives the bone lengths. Its zero pose is not a person standing (the head and toe bones point forward), so
  // "standing" is the model's own upright stance, measured from its output: see STAND.
  const off = (name) => V(offsets[id[name] * 3], offsets[id[name] * 3 + 1], offsets[id[name] * 3 + 2]), bone = (name) => off(name).length();
  const lengths = { leg: (bone('l_knee') + bone('l_ankle') + bone('r_knee') + bone('r_ankle')) / 2, arm: (bone('l_elbow') + bone('l_wrist') + bone('r_elbow') + bone('r_wrist')) / 2 };
  if (!(lengths.leg > 0.05 && lengths.arm > 0.05)) throw new Error('The motion has no usable skeleton.');
  const toe = (bone('l_foot') + bone('r_foot')) / 2, ankleY = toe * STAND.ankle, X = V(1, 0, 0);
  const rest = { pelvisY: lengths.leg + ankleY - (off('l_hip').y + off('r_hip').y) / 2,
    hips: frameOf(X, V(...STAND.spine)).invert(), chest: frameOf(X, V(...STAND.chest)).invert(), neck: V(...STAND.neck).normalize() };
  lengths.height = rest.pelvisY + ['spine1', 'spine2', 'spine3', 'neck', 'head'].reduce((sum, n) => sum + bone(n), 0) + 0.1; // to the top of the head
  for (const [S, side, s] of SIDES) rest[S] = { ankle: V(s * Math.abs(off(side + '_hip').x) * STAND.width, ankleY, toe * STAND.back), toePitch: Math.asin(clamp(STAND.ankle - STAND.toe, -1, 1)), toeYaw: 0 };
  const state = { yaw: 0, poleR: V(0.5, -0.3, -1).normalize(), poleL: V(-0.5, -0.3, -1).normalize() }, track = [];
  for (let f = 0; f < frames; f++) {
    const get = (name) => { const i = (f * count + id[name]) * 3; return V(joints[i], joints[i + 1], joints[i + 2]); }, d = describe(get, rest, lengths, state);
    const planted = contacts[f * 4] || contacts[f * 4 + 1] || contacts[f * 4 + 2] || contacts[f * 4 + 3];
    d.gr = d.hy > -0.4 && d.lowest > (planted ? 0.12 : 0.05) ? 0 : 1; d.clear = d.lowest / lengths.leg; d.lift = d.hy > -0.4 ? Math.max(0, d.lowest - 0.05) / lengths.height : 0; track.push(d); // in the air: both ankles well clear of the floor with the body up (not lying with the feet raised). Contact flags lag a jump by a frame or two.
  }
  return { frames, fps, track, lengths };
}

/** A clip for anim.js CLIPS from a retargeted motion. travel: the figure covers ground as the motion does, else it stays over the spot (it still turns). */
export function makeClip(motion, { label, travel = false, loop = false } = {}) {
  const { frames, fps, track, lengths } = motion.track ? motion : retarget(motion), a = Q(), wrap = loop && frames > 2;
  const turn = (p, x, y, z, q0, q1, w) => { E.setFromQuaternion(a.copy(q0).slerp(q1, w), 'YXZ'); p[x] = E.x; p[y] = E.y; p[z] = E.z; };
  return { label: label || 'Text to motion', group: 'Text to motion', sprong: true, dur: wrap ? 0 : (frames - 1) / fps,
    fn(p, t, c) {
      const u = wrap ? (((t * fps) % frames) + frames) % frames : clamp(t * fps, 0, frames - 1), i = Math.floor(u), j = wrap ? (i + 1) % frames : Math.min(i + 1, frames - 1), w = u - i, A = track[i], B = track[j];
      p.ry = lerp(A.yaw, wrap && j < i ? A.yaw : B.yaw, w); p.hy = lerp(A.hy, B.hy, w); p.look = 0; p.use = 1; p.soft = 1; // use: a hand that carries something still follows the motion
      // Everything is measured in leg lengths, so a figure with short legs would hop a few centimetres. Height off the ground
      // is a matter of the whole body: what the legs' share leaves out is added as lift.
      p.y = lerp(A.lift, B.lift, w) * Math.max(0, 1 - (c.R.L / c.R.H) * (lengths.height / lengths.leg));
      p.gr = 1; // the floor always holds: it only ever lifts a sole or a body that would go under it, and one rule for every frame means nothing changes at take-off
      if (travel) { const k = c.R.L / c.R.H, seam = j < i; p.x = lerp(A.tx, seam ? A.tx : B.tx, w) * k; p.z = lerp(A.tz, seam ? A.tz : B.tz, w) * k; }
      turn(p, 'hrx', 'hry', 'hrz', A.hips, B.hips, w); turn(p, 'cx', 'cy', 'cz', A.chest, B.chest, w); turn(p, 'nx', 'ny', 'nz', A.head, B.head, w);
      for (const [S] of SIDES) {
        const f0 = A['f' + S], f1 = B['f' + S], a0 = A['a' + S], a1 = B['a' + S];
        ['x', 'y', 'z', 'p', 'w', 'k'].forEach((key, n) => { p[`f${S}${key}`] = lerp(f0[n], f1[n], w); });
        ['x', 'y', 'z', 'px', 'py', 'pz'].forEach((key, n) => { p[`a${S}${key}`] = lerp(a0[n], a1[n], w); });
        p[`a${S}w`] = 1;
        if (c.R.leg[S].l2 < 1e-5) p[`f${S}y`] = Math.min(p[`f${S}y`], p.hy + 0.5); // a one-piece leg only points at its foot: lifted up to the hip it would swing over the top, so the foot stays half a leg below
      }
    } };
}

/** The worker, with promises: load() fetches the runtime and model, generate({ prompt, seconds, seed, loop }) makes a motion. onProgress hears about the download. */
export function sprongEngine(onProgress = () => {}) {
  let worker, next = 1; const waiting = new Map();
  const ask = (message) => new Promise((resolve, reject) => {
    if (!worker) {
      worker = new Worker(new URL('./sprong-worker.js', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }) => { if (data.type === 'progress') return onProgress(data); const w = waiting.get(data.id); if (!w) return; waiting.delete(data.id); if (data.type === 'error') w.reject(new Error(data.message)); else w.resolve(data.motion || data.info); };
      worker.onerror = (e) => { for (const w of waiting.values()) w.reject(new Error(e.message || 'The motion worker failed to start.')); waiting.clear(); worker = null; };
    }
    const id = next++; waiting.set(id, { resolve, reject }); worker.postMessage({ ...message, id });
  });
  return { load: () => ask({ type: 'load' }), generate: (o) => ask({ type: 'generate', ...o }) };
}
