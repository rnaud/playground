import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
// The browser's import map uses the same vendored Three.js; no npm dependency.
registerHooks({ resolve(name, context, next) { return next(name === 'three' ? new URL('../vendor/three.module.js', import.meta.url).href : name, context); } });
const THREE = await import('../vendor/three.module.js');
const { CHARACTERS } = await import('../characters.js');
const { makeRig, makeState, update, play } = await import('../anim.js');
const { makePlayer, stepPlayer } = await import('../player.js');
const position = (m) => new THREE.Vector3().setFromMatrixPosition(m);
const hero = () => makeRig(CHARACTERS.hero.build(1, 0).rig);

for (const hz of [30, 60, 120]) test(`hero run cadence and continuous hands at ${hz} Hz`, () => {
  const R = hero(), st = makeState('run', R); let previous;
  for (let frame = 0; frame < hz * 3; frame++) {
    update(R, st, 1 / hz, { speed: 7.2 });
    const hands = ['handR', 'handL'].map((name) => position(st.M[name]));
    // The authored run has a wider, faster arm arc than the previous shoulder
    // swing. Bound displacement at its measured 2-cycle/s cadence; the source
    // sampler and transition tests separately catch discontinuities and resets.
    if (previous && frame > hz) hands.forEach((h, i) => assert.ok(h.distanceTo(previous[i]) < R.H * 0.11 * 60 / hz));
    previous = hands;
  }
  assert.ok(st.ph / 3 > 1.9 && st.ph / 3 <= 2);
});

for (const clip of ['jump', 'double', 'backflip', 'triple', 'sideflip']) test(`${clip} releases floor and leaves root height to the controller`, () => {
  const R = hero(), st = makeState('run', R);
  update(R, st, 0.1, { speed: 7.2 }); play(st, clip);
  for (let frame = 0; frame < 60; frame++) {
    update(R, st, 1 / 60, { air: frame / 59 });
    assert.equal(st.ground, false, 'no blended ground constraint after takeoff');
    const p = st.last, q = new THREE.Quaternion().setFromEuler(new THREE.Euler(p.rx, p.ry, p.rz, 'YXZ'));
    const pivot = new THREE.Vector3(0, p.mid * R.o.chest.y, 0);
    const expected = pivot.clone().negate().applyQuaternion(q).add(pivot).add(new THREE.Vector3(0, p.y * R.H, p.z * R.H));
    assert.ok(position(st.M.root).distanceTo(expected) < 1e-8, 'no extra vertical leg-reach correction in flight');
    if (frame === 3) assert.equal(st.fade, 1, 'takeoff pose is established within 60 ms');
  }
});

test('side flip rolls into travel and returns to the controller facing', () => {
  const R = hero(), st = makeState('sideflip', R);
  update(R, st, 0, { at: 0.05 + 0.72 / 4 });
  const up = new THREE.Vector3(0, 1, 0).transformDirection(st.M.root);
  assert.ok(up.z > 0.99, 'quarter-turn leans into local +Z travel, not sideways or backwards');
  update(R, st, 0, { air: 1, raw: true });
  assert.ok(new THREE.Vector3(0, 1, 0).transformDirection(st.M.root).y > 0.999);
  assert.ok(new THREE.Vector3(0, 0, 1).transformDirection(st.M.root).z > 0.999);
});

const floor = { STEP: 0.55, EYE: 1.05, RADIUS: 0.3, cast(x, y, z, dir, far) {
  if (dir.y >= 0 || y < 0 || y > far) return;
  return { point: new THREE.Vector3(x, 0, z), distance: y };
} };
function jump(hz, held) {
  const P = makePlayer(), pos = new THREE.Vector3(); let height = 0, landed = false;
  stepPlayer(P, pos, { mag: 0, yaw: 0 }, 1 / hz, floor);
  for (let i = 0; i < hz * 2; i++) {
    stepPlayer(P, pos, { mag: 0, yaw: 0, jump: held || i < 2 }, 1 / hz, floor);
    height = Math.max(height, pos.y);
    if (P.events.includes('land')) { landed = true; break; }
  }
  assert.ok(landed); assert.equal(pos.y, 0); return height;
}
for (const hz of [30, 60, 120]) test(`actual controller tap/held jump and reversal side flip at ${hz} Hz`, () => {
  const held = jump(hz, true), tap = jump(hz, false);
  assert.ok(held > 1.6 && held < 1.9); assert.ok(tap < held * 0.65);
  const P = makePlayer(), pos = new THREE.Vector3();
  for (let i = 0; i < hz * 1.4; i++) stepPlayer(P, pos, { mag: 1, yaw: Math.PI }, 1 / hz, floor);
  stepPlayer(P, pos, { mag: 1, yaw: 0 }, 1 / hz, floor); assert.ok(P.skid);
  stepPlayer(P, pos, { mag: 1, yaw: 0, jump: true }, 1 / hz, floor);
  assert.equal(P.action, 'side'); assert.equal(P.facing, 0); assert.ok(P.vy > 0);
});
