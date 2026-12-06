import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
registerHooks({ resolve(name, context, next) { return next(name === 'three' ? new URL('../vendor/three.module.js', import.meta.url).href : name, context); } });
const T = await import('../vendor/three.module.js');
const { CHARACTERS } = await import('../characters.js');
const { makeRig, makeState, update, play } = await import('../anim.js');
const { sampleRun, RUN_FRAMES, RUN_CADENCE } = await import('../sm64-run.js');
const hero = (knobs) => makeRig(CHARACTERS.hero.build(1, 0, knobs).rig);
const pos = (st, name) => new T.Vector3().setFromMatrixPosition(st.M[name]);

test('the hero has articulated knees and elbows with separate limb segments', () => {
  const parts = CHARACTERS.hero.build(1, 0), R = makeRig(parts.rig);
  assert.equal(R.originalRun, true);
  for (const S of ['R', 'L']) {
    assert.ok(R.leg[S].l1 > 0.05 && R.leg[S].l2 > 0.05);
    assert.ok(R.arm[S].l1 > 0.05 && R.arm[S].l2 > 0.05);
    assert.ok(parts.some((p) => p.bone === 'arm' + S));
    assert.ok(parts.some((p) => p.bone === 'fore' + S));
    assert.ok(parts.some((p) => p.bone === 'thigh' + S));
    assert.ok(parts.some((p) => p.bone === 'shin' + S));
  }
  assert.equal(makeRig(CHARACTERS.sprout.build(1, 0).rig).originalRun, false);
  for (const part of parts) part.geometry.dispose();
});

test('source run sampling closes the loop without quaternion flips', () => {
  assert.equal(RUN_FRAMES, 72);
  for (const phase of [0, 0.13, 0.5, 0.9999]) {
    const a = sampleRun(phase), b = sampleRun(phase + 1);
    assert.ok(Math.abs(a.height - b.height) < 1e-10);
    for (const name in a.rotations) assert.ok(a.rotations[name].angleTo(b.rotations[name]) < 1e-6);
  }
  const a = sampleRun(1 - 1e-6), b = sampleRun(1e-6);
  for (const name in a.rotations) assert.ok(a.rotations[name].angleTo(b.rotations[name]) < 0.0003, name);
});

test('the entire run preserves bone lengths and bends both knees across hero proportions', () => {
  for (const knobs of [undefined, { height: 1.4, legs: 1.5, arms: 0.7 }, { height: 0.8, legs: 0.8, arms: 1.3 }]) {
    const R = hero(knobs), st = makeState('run', R), angles = { R: [], L: [] };
    for (let i = 0; i < 144; i++) {
      update(R, st, 0, { at: i / 144 / RUN_CADENCE });
      for (const S of ['R', 'L']) {
        for (const [a, b] of [['arm', 'fore'], ['fore', 'hand'], ['thigh', 'shin'], ['shin', 'foot']]) {
          assert.ok(Math.abs(pos(st, a + S).distanceTo(pos(st, b + S)) - R.o[a + S].distanceTo(R.o[b + S])) < 1e-7);
        }
        const hip = pos(st, 'thigh' + S), knee = pos(st, 'shin' + S), ankle = pos(st, 'foot' + S);
        angles[S].push(knee.clone().sub(hip).angleTo(ankle.clone().sub(knee)));
        for (const z of [R.sole[0], -R.sole[1]]) assert.ok(new T.Vector3(0, -R.sole[2], z).applyMatrix4(st.M['foot' + S]).y >= -1e-8);
      }
      assert.ok(Object.values(st.M).every((m) => m.elements.every(Number.isFinite)));
    }
    for (const S of ['R', 'L']) assert.ok(Math.max(...angles[S]) - Math.min(...angles[S]) > 0.7, 'knees articulate rather than translating rigid legs');
  }
});

test('rapid stop/restart retains run weight, and a jump releases it within 60 ms', () => {
  const R = hero(), st = makeState('run', R);
  update(R, st, 0.3, { speed: 7.2 }); play(st, 'idle'); update(R, st, 1 / 60);
  const weight = st.runWeight; play(st, 'run'); update(R, st, 1 / 60, { speed: 7.2 });
  assert.ok(st.runWeight >= weight, 'restarting must not reset the pose to the procedural run');
  play(st, 'jump');
  for (let i = 0; i < 4; i++) update(R, st, 1 / 60, { air: i / 30 });
  assert.equal(st.runWeight, 0); assert.equal(st.ground, false);
});
