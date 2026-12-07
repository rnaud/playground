import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
registerHooks({ resolve(name, context, next) { return next(name === 'three' ? new URL('../../texgen/vendor/three.module.js', import.meta.url).href : name, context); } });
const { PLACES, VILLAGERS, route, zoneOf } = await import('../coast.js');
const { tidyTurn, tidyReply, tidyEntry, jsonIn, MODELS, DEFAULT_MODEL } = await import('../planner.js');

test('every villager has a home, a voice and the facts the language model is told about them', () => {
  for (const v of VILLAGERS) { assert.equal(v.home.length, 4); assert.ok(v.voice && v.rate > 0.5); for (const key of ['name', 'role', 'nature', 'dream']) assert.ok(v[key], `${v.id}.${key}`); }
  const planner = readFileSync(new URL('../planner.js', import.meta.url), 'utf8'), life = readFileSync(new URL('../life.js', import.meta.url), 'utf8');
  assert.ok(!/WRITTEN|writtenPlan|tidyPlan/.test(planner + life), 'no hand-written or pre-written days'); // every line a villager says comes from the model
});

test('an activity from the model is cleaned, and refused when it names no real place or action', () => {
  const e = tidyEntry(JSON.parse(jsonIn('<think>\n\n</think>\nSure!\n' + JSON.stringify({ place: 'jetty', action: 'Pulls a rope, hard.', thought: ' Heave! ', mood: 'giddy', hours: 9 }))));
  assert.deepEqual(e, { place: 'jetty', action: 'pulls a rope', thought: 'Heave!', mood: 'neutral', hours: 3 });
  assert.throws(() => tidyEntry({ place: 'moon', action: 'flies', thought: '', mood: 'happy', hours: 1 })); assert.throws(() => tidyEntry({ place: 'home', action: '', thought: '', mood: 'happy', hours: 1 }));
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

test('a conversation turn is cleaned: reaction, three distinct options, and a change of plan only to a real place', () => {
  const t = tidyTurn({ say: 'Mira: "Come to the feast!"', does: 'Claps Hands.', options: ['"I will come."', 'i will come.', 'What is on the menu?', 'Let us dance', 'extra'], then: { place: 'meadow', action: 'Dances happily', thought: 'A feast needs dancing.' } }, 'Mira');
  assert.equal(t.say, 'Come to the feast!'); assert.equal(t.does, 'claps hands'); assert.equal(t.options.length, 3); assert.deepEqual(t.then, { place: 'meadow', action: 'dances happily', thought: 'A feast needs dancing.', mood: 'neutral' }); assert.equal(tidyTurn({ say: 'Ha!', mood: 'amused' }).mood, 'amused'); assert.equal(tidyTurn({ say: 'Ha!', mood: 'giddy' }).mood, 'neutral');
  assert.equal(tidyTurn({ say: 'Hm.', does: '', options: [], then: { place: 'stay', action: 'sits', thought: '' } }).then, null);
  assert.equal(tidyTurn({ say: 'Hm.', then: { place: 'moon', action: 'flies away', thought: '' } }).then, null);
});
