import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
registerHooks({ resolve(name, context, next) { return next(name === 'three' ? new URL('../vendor/three.module.js', import.meta.url).href : name, context); } });
const { PLAYABLE, playerClip, playerScale, playerAnimationSpeed } = await import('../playable.js');
const { makeRig, makeState, play, update } = await import('../anim.js');

test('every character has a valid playable rig and finite poses for the controller actions', () => {
  const actions = ['idle', 'walk', 'run', 'jump', 'double', 'triple', 'sideflip', 'backflip', 'fall', 'land', 'crouch', 'crawl', 'punch', 'dive', 'pound', 'swim', 'ladder', 'hurt', 'carry'];
  assert.equal(Object.keys(PLAYABLE).length, 27);
  for (const [name, asset] of Object.entries(PLAYABLE)) {
    const parts = asset.build(1, 0), rig = makeRig(parts.rig), state = makeState('idle', rig), scale = playerScale(rig.H);
    assert.ok(rig.H * scale >= 0.8 - 1e-9 && rig.H * scale <= 1.5 + 1e-9, name);
    for (const action of actions) {
      const clip = playerClip(rig, action, true);
      assert.ok(rig.clips[clip], `${name}: ${action}`);
      play(state, clip, false, rig.clips);
      for (let frame = 0; frame < 10; frame++) update(rig, state, 1 / 30, { speed: playerAnimationSpeed(rig, 7.2, scale), air: action === 'jump' ? frame / 10 : null });
      for (const matrix of Object.values(state.M)) assert.ok(matrix.elements.every(Number.isFinite), `${name}: ${action} has a valid transform`);
    }
    for (const part of parts) part.geometry.dispose();
  }
});

test('small creature animation clocks remain readable at full player speed', () => {
  for (const asset of Object.values(PLAYABLE)) {
    const parts = asset.build(1, 0), rig = makeRig(parts.rig), scale = playerScale(rig.H);
    if (rig.beast) {
      assert.equal(playerAnimationSpeed(rig, 0, scale), 0);
      const speed = playerAnimationSpeed(rig, 7.2, scale);
      assert.ok(speed > 0 && speed / rig.H <= 1.25);
      assert.ok(playerAnimationSpeed(rig, 0.2, scale) < speed);
    }
    for (const part of parts) part.geometry.dispose();
  }
});
