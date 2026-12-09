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
  assert.ok(!/WRITTEN|writtenPlan/.test(planner + life), 'no hand-written days'); // a day is the model's plan, or the islander's own trade shuffled (day.js); never a schedule written out by hand
});

test('an activity from the model is cleaned, and refused when it names no real place or action', () => {
  const e = tidyEntry(JSON.parse(jsonIn('<think>\n\n</think>\nSure!\n' + JSON.stringify({ place: 'jetty', action: 'Pulls a rope, hard.', thought: ' Heave! ', mood: 'giddy', hours: 9, prop: 'Barrel' }))));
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
  const t = tidyTurn({ say: 'Mira: "Come to the feast!"', does: 'Claps Hands.', options: ['"I will come."', 'i will come.', 'What is on the menu?', 'Let us dance', 'extra'], asked: 'yes', then: { place: 'meadow', action: 'Dances happily', thought: 'A feast needs dancing.' } }, 'Mira');
  assert.equal(t.say, 'Come to the feast!'); assert.equal(t.does, 'claps hands'); assert.equal(t.options.length, 3); assert.deepEqual(t.then, { place: 'meadow', action: 'dances happily', thought: 'A feast needs dancing.', mood: 'neutral' });
  const here = tidyTurn({ say: 'Gladly.', asked: 'yes', then: { place: 'here', action: 'waters the plants', thought: 'They were thirsty.' } }).then; assert.deepEqual([here.place, here.action], [null, 'waters the plants']); // asked for, done right here
  assert.equal(tidyTurn({ say: 'Fine day.', asked: 'no', then: { place: 'jetty', action: 'rows a boat', thought: '', prop: 'nothing' } }).then, null); // nothing was asked: they carry on assert.equal(tidyTurn({ say: 'Ha!', mood: 'amused' }).mood, 'amused'); assert.equal(tidyTurn({ say: 'Ha!', mood: 'giddy' }).mood, 'neutral');
  assert.equal(tidyTurn({ say: 'Hm.', does: '', options: [], then: { place: 'stay', action: 'sits', thought: '' } }).then, null);
  assert.equal(tidyTurn({ say: 'Hm.', then: { place: 'moon', action: 'flies away', thought: '' } }).then, null);
});

test('an object from the model is a stack of layers the builder can place', async () => {
  const { tidyObject, layOut, buildObject, OBJECT_SCHEMA, objectMessages } = await import('../maker.js');
  const spec = tidyObject({ object: 'Small Table.', layers: [{ name: 'leg', shape: 'box', color: 'darkwood', w: 6, h: 60, d: 6, count: 'four', rests: 'on top' }, { name: 'top', shape: 'box', color: 'mauve', w: 84, h: 5, d: 580, count: 'one', rests: 'on top' }, { shape: 'blob' }, { name: 'wheel', shape: 'wheel', color: 'iron', w: 6, h: 40, d: 40, count: 'pair', rests: 'on the ground' }] });
  assert.equal(spec.object, 'small table'); assert.equal(spec.layers.length, 3); assert.equal(spec.layers[1].color, 'wood'); assert.equal(spec.layers[1].d, 200);
  const at = layOut(spec), legs = at.filter((p) => p.name === 'leg'), top = at.find((p) => p.name === 'top'), wheels = at.filter((p) => p.name === 'wheel');
  assert.equal(legs.length, 4); assert.deepEqual(legs.map((p) => [p.x, p.z, p.up])[0], [39, 97, 0]); assert.equal(top.up, 60); // legs under the corners of the top, the top on the legs
  assert.deepEqual(wheels.map((p) => [p.x, p.up]), [[45, 0], [-45, 0]]); // wheels stand on the ground, outside the top's edges
  const mesh = buildObject(spec); assert.ok(mesh.userData.triangles > 40); assert.ok(mesh.userData.size[1] <= 2.4 && mesh.userData.size[0] <= 2.01);
  assert.throws(() => tidyObject({ layers: [{ shape: 'box' }] })); assert.ok(objectMessages('a barrel').at(-1).content.includes('a barrel')); assert.equal(OBJECT_SCHEMA.properties.layers.maxItems, 7);
});

test('every prop the model may pick is one texgen can build', async () => {
  const { PROPS, PROP_NAMES, tidyProp } = await import('../props.js'), { ASSETS } = await import('../../texgen/assets.js');
  assert.ok(PROP_NAMES.length >= 30); for (const [word, name] of Object.entries(PROPS)) { assert.ok(ASSETS[name], `${word} -> ${name}`); assert.ok(ASSETS[name].build(1).length > 0); }
  assert.equal(tidyProp(' Hand Cart '), 'hand cart'); assert.equal(tidyProp('nothing'), ''); assert.equal(tidyProp('a spaceship'), '');
  assert.equal(tidyProp('a wooden boat'), 'rowing boat'); assert.equal(tidyProp('Firewood.'), 'wood pile'); assert.equal(tidyProp('cooking pot'), 'clay pot'); assert.equal(tidyProp('the plants'), 'flower box');
});

test('where a thing is done follows from the action: the villager\'s own trade first, then what the words are about', async () => {
  const { placeFor } = await import('../planner.js'), { VILLAGERS, PLACES } = await import('../coast.js'), who = (id) => VILLAGERS.find((v) => v.id === id);
  for (const v of VILLAGERS) { assert.ok(v.trade.length >= 6, `${v.name} has a trade`); for (const [words, place] of v.trade) { assert.ok(PLACES[place], `${words}: ${place}`); assert.equal(placeFor(words, v), place); } }
  assert.equal(placeFor('sweeps floor', who('mira')), 'cottage');
  assert.equal(placeFor('mends the nets', who('kit')), 'jetty');
  assert.equal(placeFor('adjusts telescope', who('rowan')), 'lookout');
  assert.equal(placeFor('collects flowers', who('bram')), 'flowers');
  assert.equal(placeFor('yawns widely', who('pip')), null);
});

test('stage directions are told apart from words said out loud', async () => {
  const { narrated } = await import('../planner.js');
  assert.ok(narrated('Bram steps up with a steady stride, hammer in hand.', 'Bram'));
  assert.ok(narrated('Bram nods gently, a warm smile on his face.', 'Bram'));
  assert.ok(narrated('She looks up, a smile on her face.', 'Mira'));
  assert.ok(narrated('smiling brightly', 'Mira'));
  assert.ok(!narrated('Greetings, traveler.', 'Bram'));
  assert.ok(!narrated('Bram, what about the jetty?', 'Bram'));
  assert.ok(!narrated('They say a storm is coming.', 'Bram'));
});

test('a request becomes the action in the visitor\'s own words', async () => {
  const { asAction } = await import('../planner.js');
  assert.equal(asAction('Can you dance for me?'), 'dances');
  assert.equal(asAction('water your plants please'), 'waters the plants');
  assert.equal(asAction("Let's sing together!"), 'sings');
  assert.equal(asAction('Pip, do a cartwheel'), 'does a cartwheel');
  assert.equal(asAction('Could you please catch a fish'), 'catches a fish');
  assert.equal(asAction('Can you come to the jetty with me?'), null);
  assert.equal(asAction('What are you making?'), null);
  assert.equal(asAction('I am a sailor from the north.'), null);
});

test('actions lose the padding a small model adds', async () => {
  const { tidyAction } = await import('../planner.js');
  assert.equal(tidyAction('tightens ropes firmly quickly'), 'tightens ropes');
  assert.equal(tidyAction('kneads dough vigorously now'), 'kneads dough');
  assert.equal(tidyAction('points ahead keenly towards'), 'points ahead');
  assert.equal(tidyAction('paints a boat'), 'paints a boat');
});

test('a job names the thing that will stand at the gathering', async () => {
  const { tidyProp } = await import('../props.js');
  assert.equal(tidyProp('the fishing boats'), 'rowing boat');
  assert.equal(tidyProp('prepares the food'), 'clay pot');
  assert.equal(tidyProp('the lookout post'), 'flagpole');
});

test('in a conversation, a sentence about a neighbour is an answer, not narration', async () => {
  const { narrated, moodOf, gestureOf } = await import('../planner.js');
  assert.ok(!narrated('She keeps the big cottage where the sea air settles.', 'Ash', true));
  assert.ok(narrated('She looks up, a smile on her face.', 'Ash', true));
  assert.ok(narrated('Ash nods slowly.', 'Ash', true));
  assert.equal(moodOf('It was a disaster. The lanterns were not ready.'), 'sad');
  assert.equal(moodOf('What colours do you use?'), 'curious');
  assert.equal(gestureOf('Goodbye, and safe travels.'), 'waves a hand');
  assert.equal(gestureOf('Yes, I will do it now.'), 'nods');
});

test('the trade day: the same for the same day, different the next, every step from the trade, home at eight', async () => {
  const { tradeDay, entryAt, DAY_START, HOME_AT } = await import('../day.js');
  for (const v of VILLAGERS) {
    const a = tradeDay(v, 3), b = tradeDay(v, 3), c = tradeDay(v, 4);
    assert.deepEqual(a, b); assert.notDeepEqual(a.map((e) => e.action), c.map((e) => e.action));
    assert.equal(a[0].from, DAY_START); const last = a[a.length - 1]; assert.equal(last.from, HOME_AT); assert.equal(last.place, 'home');
    for (let i = 0; i < a.length - 1; i++) {
      const e = a[i]; assert.ok(v.trade.some(([w, at]) => w === e.action && at === e.place), `${v.id}: ${e.action} at ${e.place}`);
      assert.ok(a[i + 1].from > e.from && a[i + 1].from - e.from <= 2.5); assert.ok(e.thought.length > 5); if (i) assert.notEqual(e.action, a[i - 1].action);
    }
    assert.equal(entryAt(a, 12).entry, a.filter((e) => e.from <= 12).pop()); assert.equal(entryAt(a, 21).until, 24);
  }
  assert.equal(tradeDay(VILLAGERS[1], 1).find((e) => e.action === 'casts a fishing line')?.prop ?? '', ''); // a fishing line is not a washing line
});

test('the day plan from the model is cleaned: real places, plain actions, in order, home at eight; a thin plan is left out', async () => {
  const { tidyDayPlan } = await import('../day.js');
  const out = tidyDayPlan({
    Mira: [{ from: 14, place: 'meadow', action: 'Stirs a pot, slowly.', mood: 'giddy', thought: ' "Soup!" ', prop: 'a big cauldron' }, { from: 5, place: 'moon', action: 'kneads dough', mood: 'happy', thought: 'Bread first.', prop: 'nothing' },
      { from: 9, place: 'cottage', action: 'thinks about bread', mood: 'happy', thought: '', prop: '' }, { from: 14, place: 'cottage', action: 'beats a rug', mood: 'happy', thought: 'Dust!', prop: '' }, { from: 16, place: 'flowers', action: 'picks flowers', mood: 'proud', thought: 'For the table.', prop: 'flowers' }],
    Finn: [{ from: 8, place: 'jetty', action: 'mends a net', mood: 'happy', thought: '', prop: '' }], // only one usable step: Finn keeps his trade day
    Nobody: [{ from: 8, place: 'jetty', action: 'mends a net' }],
  });
  assert.deepEqual(Object.keys(out), ['mira']);
  const model = out.mira.filter((e) => !e.trade), filled = out.mira.filter((e) => e.trade);
  assert.deepEqual(model.map((e) => [e.from, e.place, e.action, e.mood, e.prop]), [[6, 'cottage', 'kneads dough', 'happy', ''], [14, 'cottage', 'stirs a pot', 'neutral', 'clay pot'], [16, 'flowers', 'picks flowers', 'proud', 'flowers'], [20, 'home', 'sits down', 'sleepy', '']]); // the place follows the action (her trade); 'thinks about bread' is no movement; the second step at 14 is dropped
  assert.ok(filled.some((e) => e.from > 7 && e.from < 14) && filled.every((e) => VILLAGERS[0].trade.some(([w]) => w === e.action))); // eight hours of kneading: her trade fills the middle
  for (let i = 1; i < out.mira.length; i++) assert.ok(out.mira[i].from > out.mira[i - 1].from && out.mira[i].action !== out.mira[i - 1].action);
  assert.equal(model[1].thought, 'Soup!');
  assert.deepEqual(tidyDayPlan(null), {}); assert.deepEqual(tidyDayPlan({ Mira: 'soon' }), {});
});
