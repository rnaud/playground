import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
registerHooks({ resolve(name, context, next) { return next(name === 'three' ? new URL('../../texgen/vendor/three.module.js', import.meta.url).href : name, context); } });
const { PLACES, VILLAGERS, route, zoneOf } = await import('../coast.js');
const { tidyReply, tidyPlan, jsonIn, WRITTEN, writtenPlan, MODELS, DEFAULT_MODEL } = await import('../planner.js');

test('every villager has a hand-written day that only uses real places, in order', () => {
  for (const v of VILLAGERS) {
    const plan = writtenPlan(v.id); assert.ok(WRITTEN[v.id], v.id); assert.ok(plan.length >= 5);
    plan.forEach((e, i) => { assert.ok(PLACES[e.place], e.place); assert.ok(e.hour >= 6 && e.hour <= 21); if (i) assert.ok(e.hour > plan[i - 1].hour); });
    assert.equal(plan.at(-1).place, 'home');
  }
});

test('a model reply is cleaned: thinking stripped, unknown places dropped, hours rising, day stretched, home last', () => {
  const reply = '<think>\n\n</think>\nSure!\n' + JSON.stringify({ day: [
    { hour: 6, place: 'home', action: 'Stretches.', thought: 'Morning.' }, { hour: 7, place: 'moon', action: 'flies', thought: 'no' },
    { hour: 7, place: 'jetty', action: 'pulls a rope', thought: 'Heave.' }, { hour: 7, place: 'meadow', action: 'dances', thought: 'La.' },
    { hour: 9, place: 'meadow', action: 'dances', thought: 'Again.' }, { hour: 10, place: 'lookout', action: 'looks around', thought: 'Far.' }] });
  const plan = tidyPlan(JSON.parse(jsonIn(reply)));
  assert.deepEqual(plan.map((e) => e.place), ['home', 'jetty', 'meadow', 'home']);
  assert.equal(plan[0].action, 'stretches'); assert.equal(plan.at(-1).hour, 20);
  for (let i = 1; i < plan.length; i++) assert.ok(plan[i].hour > plan[i - 1].hour);
  assert.throws(() => tidyPlan({ day: [{ hour: 6, place: 'home', action: 'sits', thought: '' }] }));
});

test('routes join the meadow, the hill and the jetty both ways', () => {
  assert.equal(zoneOf(1.6), 'low'); assert.equal(zoneOf(7.6), 'high'); assert.equal(zoneOf(0.56), 'dock'); assert.equal(zoneOf(4.4), 'ramp');
  assert.deepEqual(route('low', 'low'), []);
  const up = route('low', 'high'), down = route('high', 'low'); assert.equal(up.length, 4); assert.deepEqual(down, [...up].reverse());
  assert.deepEqual(route('high', 'dock'), [...down, ...route('low', 'dock')]);
  assert.equal(route('dock', 'high').length, 5); assert.ok(route('ramp', 'low').length >= 1);
  assert.ok(MODELS[DEFAULT_MODEL]);
});

test('a spoken reply loses thinking, name tags, stage directions and quotes, and stops on a sentence', () => {
  assert.equal(tidyReply('<think>hmm</think>Mira: "Hello there! *waves* Lovely day."', 'Mira'), 'Hello there! Lovely day.');
  const long = tidyReply('One sentence here. '.repeat(30)); assert.ok(long.length <= 220 && long.endsWith('.'));
  assert.equal(tidyReply('  '), 'Hm.');
});
