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

// ---- Festival eve: the game written by hand (eve.js)
const eve = await import('../eve.js');
const { tidyProp: propName } = await import('../props.js');
const ids = VILLAGERS.map((v) => v.id);

test('every evening is complete: five jobs with different owners, facts for all seven, and every name and place real', () => {
  assert.ok(eve.SCENARIOS.length >= 5); assert.equal(new Set(eve.SCENARIOS.map((s) => s.id)).size, eve.SCENARIOS.length);
  for (const sc of eve.SCENARIOS) {
    const at = `${sc.id}`; assert.ok(PLACES[sc.place] && sc.place !== 'home', at); assert.ok(sc.title && sc.what, at); assert.ok(propName(sc.prop), `${at} prop`);
    assert.equal(sc.jobs.length, 5, at); assert.equal(new Set(sc.jobs.map((j) => j.who)).size, 5, `${at}: five owners`);
    for (const j of sc.jobs) { assert.ok(ids.includes(j.who), `${at} ${j.who}`); assert.equal(propName(j.prop), j.prop, `${at} ${j.thing}: ${j.prop}`); assert.match(j.action, /^[a-z]+( [a-z]+){0,3}$/); assert.ok(j.thing.length > 5); }
    assert.deepEqual(Object.keys(sc.people).sort(), [...ids].sort(), `${at}: all seven`);
    const greeter = sc.people[sc.greeter]; assert.ok(eve.jobOf(sc, sc.greeter) && greeter.start >= eve.EVE.AGREE_AT, `${at}: the greeter is the easy first job`);
    for (const id of ids) {
      const f = sc.people[id], who = `${at}/${id}`; assert.ok(f.want && f.secret?.text && f.praise, who); assert.ok(Number.isInteger(f.start) && f.start > eve.EVE.COLD_AT && f.start <= 3, who);
      assert.ok(ids.includes(f.grudge.with) && f.grudge.with !== id && f.grudge.why, `${who} grudge`); assert.ok(ids.includes(f.friend) && f.friend !== id && f.friend !== f.grudge.with, `${who} friend`);
      if (f.secret.opens) { assert.ok(eve.jobOf(sc, f.secret.opens), `${who} secret opens a job owner`); assert.notEqual(f.secret.opens, id); }
      if (!eve.jobOf(sc, id)) continue;
      assert.ok(f.door?.words?.length && f.door.words.every((g) => g.length), `${who} door`); assert.ok(f.price, `${who} price`);
      const p = f.price; if (p.kind === 'fetch') { assert.ok(p.item && (PLACES[p.from] || (ids.includes(p.from) && p.from !== id)), `${who} fetch`); }
      else if (p.kind === 'word') assert.ok(ids.includes(p.to) && p.to !== id && p.says, `${who} word`);
      else if (p.kind === 'makeup') { assert.equal(p.with, f.grudge.with, `${who} makes up with whom they quarrel`); assert.ok(f.grudge.feud, `${who} the quarrel is a feud`); }
      else { assert.equal(p.kind, 'gossip'); assert.ok(ids.includes(p.from) && p.from !== id, `${who} gossip`); }
    }
    const kinds = new Set(sc.jobs.map((j) => sc.people[j.who].price.kind)); assert.ok(kinds.size >= 3, `${at}: a mix of favours`);
    assert.ok(eve.welcome(sc).includes(sc.title) && sc.jobs.every((j) => eve.welcome(sc).includes(j.thing)));
  }
  assert.equal(eve.scenarioFor(1), 0); assert.equal(eve.scenarioFor(eve.SCENARIOS.length + 2), 1);
  const lists = eve.SCENARIOS.map((s) => s.jobs.map((j) => j.who).sort().join()); assert.ok(new Set(lists).size >= 4, 'different mixes of owners');
});

test('the model\'s judgment is cleaned and clamped', () => {
  assert.deepEqual(eve.tidyJudgment({ why: ' "Nice!" ', attitude: 7, verdict: 'AGREE', wants: 'tar', tells: 'yes' }), { why: 'Nice!', tone: '', insult: false, attitude: 2, verdict: 'agree', wants: '', tells: true });
  assert.deepEqual(eve.tidyJudgment({ attitude: '-9', verdict: 'counter-offer', wants: ' a coil of rope ', tells: 'no' }), { why: '', tone: '', insult: false, attitude: -2, verdict: 'counter', wants: 'a coil of rope', tells: false });
  assert.equal(eve.tidyJudgment({ tone: 'Insulting' }).attitude, -2); assert.equal(eve.tidyJudgment({ tone: 'winning', attitude: -2 }).attitude, 2); assert.equal(eve.tidyJudgment({ tone: 'polite' }).attitude, 1); assert.equal(eve.tidyJudgment({ tone: 'sarcastic' }).tone, '');
  assert.equal(eve.tidyJudgment({ insult: 'yes', tone: 'plain' }).attitude, -2); assert.equal(eve.tidyJudgment({ insult: 'yes', tone: 'kind' }).attitude, 0); assert.equal(eve.tidyJudgment({ insult: 'yes', tone: 'pushy' }).attitude, -1); // a put-down the tone missed; a disagreement counts for nothing
  assert.deepEqual(eve.tidyJudgment(null), { why: '', tone: '', insult: false, attitude: 0, verdict: 'refuse', wants: '', tells: false });
  assert.equal(eve.tidyJudgment({ attitude: '+1.4', verdict: 'maybe' }).attitude, 1); assert.equal(eve.tidyJudgment({ attitude: 'lots' }).attitude, 0); assert.equal(eve.tidyJudgment({ verdict: 'maybe' }).verdict, 'refuse');
  const m = eve.judgeMessages(eve.newEvening(0), eve.SCENARIOS[0], 'pip', 'You lazy fool'); assert.equal(m.length, 2); assert.ok(m[1].content.includes('You lazy fool') && m[1].content.includes('the benches'));
  assert.deepEqual(eve.JUDGE.required, ['insult', 'tone', 'verdict', 'wants', 'tells', 'why']); assert.ok(m[0].content.includes('"tone":"insulting"'));
});

test('attitudes: the right words open a door, offered lines move slowly, kind words wear thin, rudeness costs', () => {
  const sc = eve.SCENARIOS[0]; let st = eve.newEvening(0);
  assert.equal(st.att.pip, -1); assert.equal(st.rel.bram.rowan, -2); assert.equal(st.rel.mira.ash, 2);
  let o = eve.applyLine(st, sc, 'mira', { tag: 'ask', hour: 14 }); assert.equal(o.verdict, 'agree'); assert.equal(st.agreed.mira, 14); assert.match(o.steer, /Say yes: Mira will see to the fish soup/); assert.match(o.opening, /^(Yes|All right)/); assert.ok(o.opening.toLowerCase().includes('the fish soup')); // the greeter is easy
  o = eve.applyLine(st, sc, 'pip', { tag: 'ask' }); assert.equal(o.verdict, 'refuse'); assert.equal(st.att.pip, -1); o = eve.applyLine(st, sc, 'pip', { tag: 'ask' }); assert.equal(st.att.pip, -2); // asking twice is pushy
  st = eve.newEvening(0); o = eve.applyLine(st, sc, 'pip', { tag: 'say', line: 'I know about the bolts. Your secret is safe with me.', judgment: { attitude: 0, verdict: 'refuse', tells: 'no' } });
  assert.equal(o.door, true); assert.equal(o.verdict, 'agree'); assert.equal(st.att.pip, 0); // a typed line on the right fact: no favour needed
  assert.equal(eve.applyLine(eve.newEvening(0), sc, 'mira', { tag: 'say', line: 'Your soup is the best joke on the coast, you fool.', judgment: { tone: 'kind' } }).door, false); // said nastily, the right words open nothing
  o = eve.applyLine(st, sc, 'rowan', { tag: 'ask' }); assert.equal(o.verdict, 'counter'); assert.equal(o.task.kind, 'fetch'); assert.equal(o.task.to, 'kit'); assert.match(o.steer, /dry kindling/);
  o = eve.applyLine(st, sc, 'rowan', { tag: 'ask' }); assert.equal(o.remind, st.tasks[0]); assert.equal(st.tasks.length, 1); // asked again: reminded, no second task
  for (let k = 0; k < 3; k++) eve.applyLine(st, sc, 'finn', { tag: 'flatter' }); assert.equal(st.att.finn, 1 + 1 + 0 - 1);
  st = eve.newEvening(0); for (let k = 0; k < 5; k++) eve.applyLine(st, sc, 'finn', { tag: 'say', line: 'You are lovely', judgment: { attitude: 2 } }); assert.equal(st.att.finn, eve.EVE.MAX); st.att.finn = 1; eve.applyLine(st, sc, 'finn', { tag: 'say', line: 'You are lovely', judgment: { attitude: 2 } }); assert.equal(st.att.finn, 1); // clamped, and the fourth compliment counts for nothing
  st = eve.newEvening(0); o = eve.applyLine(st, sc, 'kit', { tag: 'say', line: 'you are useless', judgment: { attitude: 1, verdict: 'agree' } }); assert.equal(o.delta, -2); // the rules catch what the model let through
  st = eve.newEvening(0); o = eve.applyLine(st, sc, 'bram', { tag: 'say', line: 'Rowan is right, your boat was crooked.', judgment: { tone: 'polite' } }); assert.equal(o.delta, -1); assert.equal(eve.applyLine(eve.newEvening(0), sc, 'rowan', { tag: 'say', line: 'Light the bonfire now. I do not care about your wind.', judgment: { tone: 'polite' } }).delta, -1); assert.ok(eve.pushy('Light it now.'));
  assert.equal(eve.applyLine(eve.newEvening(0), sc, 'mira', { tag: 'say', line: 'Your soup smells like old boots.', judgment: { insult: 'yes', tone: 'rude', verdict: 'counter' } }).verdict, 'refuse'); // no bargaining straight after a dig assert.ok(eve.sides('Rowan has a point', 'Rowan') && !eve.sides('Rowan is lovely', 'Rowan'));
  st = eve.newEvening(0); o = eve.applyLine(st, sc, 'bram', { tag: 'say', line: 'Will you make the poles now?', judgment: { attitude: 2, verdict: 'agree' } }); assert.equal(o.verdict, 'counter'); assert.equal(o.task.kind, 'makeup'); // a quarrel comes first, however charming
  assert.equal(eve.applyLine(st, sc, 'ash', { tag: 'news' }).reveal, null); eve.applyLine(st, sc, 'ash', { tag: 'want' }); assert.equal(eve.applyLine(st, sc, 'ash', { tag: 'news' }).reveal, 'secret'); assert.ok(st.known.includes('ash'));
  assert.ok(!eve.asksJob('What would make tonight special for you?', 'the flower garlands') && eve.asksJob('Could you do the garlands?', 'the flower garlands') && eve.asksJob('Are the garlands coming along?', 'the flower garlands'));
  assert.ok(eve.options(st, sc, 'ash').every((x) => !eve.hits(x.text, sc.people.ash.door.words)), 'offered lines never open the door');
});

test('favours: fetching, carrying word, making up and finding out each finish what was asked', () => {
  const sc = eve.SCENARIOS[0], st = eve.newEvening(0);
  eve.applyLine(st, sc, 'rowan', { tag: 'ask', hour: 14 }); let d = eve.deliverable(st, sc, 'kit'); assert.match(d.line, /Rowan needs an armful of dry kindling/);
  let o = eve.deliver(st, sc, 'kit', d.task, 14.2); assert.equal(o.gave, 'an armful of dry kindling'); assert.ok(st.have.includes(o.gave)); d = eve.deliverable(st, sc, 'rowan'); assert.match(d.line, /Here is/);
  o = eve.deliver(st, sc, 'rowan', d.task, 14.5); assert.equal(o.verdict, 'agree'); assert.equal(st.agreed.rowan, 14.5); assert.equal(st.have.length, 0); assert.match(st.how.rowan, /kindling/);
  eve.applyLine(st, sc, 'mira', { tag: 'want' }); st.att.mira = 0; eve.applyLine(st, sc, 'mira', { tag: 'ask' }); assert.equal(eve.pickUp(st, 'jetty'), null); assert.ok(eve.pickUp(st, 'flowers')); assert.equal(eve.deliver(st, sc, 'mira', eve.deliverable(st, sc, 'mira').task, 15).verdict, 'agree'); // picked up at a place
  eve.applyLine(st, sc, 'ash', { tag: 'ask' }); d = eve.deliverable(st, sc, 'kit'); assert.match(d.line, /sorry for scolding/); o = eve.deliver(st, sc, 'kit', d.task, 15); assert.deepEqual(o.settled, ['ash', 'kit']); assert.ok(eve.attends(st, sc, 'kit', 19)); // word that settles a feud
  assert.equal(eve.deliver(st, sc, 'ash', eve.deliverable(st, sc, 'ash').task, 15.2).verdict, 'agree');
  eve.applyLine(st, sc, 'bram', { tag: 'ask' }); d = eve.deliverable(st, sc, 'rowan'); assert.match(d.line, /Bram would like to make up/); o = eve.deliver(st, sc, 'rowan', d.task, 16); assert.deepEqual(o.settled, ['bram', 'rowan']); assert.equal(st.agreed.bram, 16); assert.ok(!eve.feuding(st, sc, 'bram') && !eve.feuding(st, sc, 'rowan'));
  const s2 = eve.SCENARIOS[1], t2 = eve.newEvening(1); t2.att.rowan = 0; eve.applyLine(t2, s2, 'rowan', { tag: 'ask' }); assert.equal(eve.deliverable(t2, s2, 'rowan'), null); t2.att.mira = 3; assert.equal(eve.applyLine(t2, s2, 'mira', { tag: 'news' }).reveal, 'secret');
  d = eve.deliverable(t2, s2, 'rowan'); assert.match(d.line, /plum wine/); assert.equal(eve.deliver(t2, s2, 'rowan', d.task, 17).verdict, 'agree'); // found out what Mira knew
  const t3 = eve.newEvening(0); t3.att.kit = -1; eve.applyLine(t3, sc, 'rowan', { tag: 'ask' }); assert.equal(eve.deliver(t3, sc, 'kit', eve.deliverable(t3, sc, 'kit').task).gave, null); // someone who dislikes you will not hand it over
});

test('cold and feuds: an hour of silence, friends told, and who stays away from the gathering', () => {
  const sc = eve.SCENARIOS[0], st = eve.newEvening(0);
  assert.ok(!eve.attends(st, sc, 'bram', 19) && !eve.attends(st, sc, 'rowan', 19) && !eve.attends(st, sc, 'kit', 19) && eve.attends(st, sc, 'mira', 19)); // three feud tonight
  const finnBefore = st.att.finn, kitBefore = st.att.kit; st.att.pip = -1;
  const o = eve.applyLine(st, sc, 'pip', { tag: 'say', line: 'Shut up, you idiot', judgment: { attitude: -2, verdict: 'refuse' }, hour: 15 });
  assert.ok(o.cold); assert.equal(st.att.pip, -3); assert.ok(eve.isCold(st, 'pip', 15.5)); assert.ok(!eve.isCold(st, 'pip', 16.01)); assert.match(o.opening, /Go away|Leave me be|Off with you/); assert.ok(o.steer.includes(o.opening));
  assert.deepEqual(o.badmouthed.sort(), ['bram', 'finn']); assert.equal(st.att.finn, finnBefore - 1); assert.equal(st.att.kit, kitBefore); // his friend Finn, and Bram whose friend he is
  st.cold.pip = 19.5; assert.ok(!eve.attends(st, sc, 'pip', 19));
  const s2 = eve.newEvening(0); s2.att.bram = -2; s2.asked.bram = { ask: 1 }; assert.ok(eve.applyLine(s2, sc, 'bram', { tag: 'ask', hour: 16 }).cold); assert.ok(eve.isCold(s2, 'bram', 16.5)); // nagging can do it too
  assert.equal(eve.standing(-3), 'hostile'); assert.equal(eve.standing(0), 'neutral'); assert.equal(eve.standing(2), 'warm');
});

test('the evening\'s score: jobs, guests and goodwill, with a reason for every islander', () => {
  const sc = eve.SCENARIOS[0], st = eve.newEvening(0), all = Object.fromEntries(ids.map((id) => [id, true]));
  for (const id of ids) st.att[id] = 5; const best = eve.scoreEvening(st, sc, all, all); assert.equal(best.total, best.max); assert.equal(best.total, 5 * 20 + 7 * 10 + 7 * 5 * 2); assert.equal(best.rating, 'A night the coast will talk about');
  const flop = eve.newEvening(0); flop.att.pip = -4; flop.cold.pip = 19.5; flop.asked.bram = { ask: 1 }; eve.applyLine(flop, sc, 'rowan', { tag: 'ask' });
  const came = { mira: true, ash: true, finn: true }, s = eve.scoreEvening(flop, sc, { mira: true }, came);
  assert.equal(s.jobs, 1); assert.equal(s.guests, 3); assert.equal(s.goodwill, 3 + 0 + 0 + 1 - 4 + 1 + 0); assert.equal(s.total, 20 + 30 + 2 * s.goodwill); assert.equal(s.rating, 'A sorry evening');
  const line = (id) => s.lines.find((l) => l.id === id).text;
  assert.match(line('pip'), /turned them against you.*cold toward you/); assert.match(line('rowan'), /waiting for you to get an armful of dry kindling/); assert.match(line('bram'), /never won over; stayed away, still feuding with Rowan/); assert.match(line('ash'), /nobody asked/); assert.match(line('finn'), /^Finn: came/);
  assert.equal(s.lines.length, 7); assert.ok(s.lines.find((l) => l.id === 'mira').good && !s.lines.find((l) => l.id === 'pip').good);
});

test('the decision is said first, in written words, and nothing the model adds may take it back', () => {
  const sc = eve.SCENARIOS[0], st = eve.newEvening(0);
  let o = eve.applyLine(st, sc, 'rowan', { tag: 'ask' }); assert.match(o.opening, /an armful of dry kindling from Kit/); assert.equal(eve.chip(st, sc, 'rowan', o), 'wants: armful of dry kindling from Kit');
  o = eve.applyLine(st, sc, 'rowan', { tag: 'ask' }); assert.match(o.opening, /^(Not until|I told you)/);
  o = eve.applyLine(st, sc, 'bram', { tag: 'ask' }); assert.match(o.opening, /Rowan and I make up/); assert.equal(eve.chip(st, sc, 'bram', o), 'wants: Rowan to make up');
  o = eve.applyLine(st, sc, 'ash', { tag: 'ask' }); assert.match(o.opening, /you tell Kit that I am sorry for scolding over the poppies/); // word in her own mouth
  o = eve.applyLine(st, sc, 'pip', { tag: 'ask' }); assert.equal(o.verdict, 'refuse'); assert.match(o.opening, /^(Not|No)/); assert.equal(eve.chip(st, sc, 'pip', o), 'refused');
  o = eve.applyLine(st, sc, 'mira', { tag: 'ask' }); assert.equal(eve.chip(st, sc, 'mira', o), 'agreed'); assert.equal(eve.applyLine(st, sc, 'finn', { tag: 'grudge' }).opening, ''); // nothing decided, nothing written
  for (const yes of ["I'll make sure the boat's ready.", 'Of course, right away.', 'Count on me.', 'It will be ready by dusk.']) { assert.ok(eve.reverses(yes, 'refuse'), yes); assert.ok(eve.reverses(yes, 'counter'), yes); }
  for (const fine of ['I will do it once you bring the rope.', 'Only if Pip says sorry first.', 'The wind is up today.', 'No, I will not do it.']) assert.ok(!eve.reverses(fine, 'counter') || /^No/.test(fine), fine);
  assert.ok(!eve.reverses('No, I will not do it.', 'refuse')); assert.ok(eve.reverses('No, I cannot do that.', 'agree')); assert.ok(!eve.reverses('I will start now.', 'agree'));
  assert.equal(eve.verdictOf({ cold: true, notes: [] }), 'cold'); assert.equal(eve.verdictOf({ verdict: 'none', gave: 'x', notes: [] }), 'agree');
});

test('asking someone to act something out is understood as a movement, and asking for their job is not', async () => {
  const { performOf } = await import('../planner.js');
  assert.equal(performOf('Can you act like you are shooting a gun?'), 'shooting a gun');
  assert.equal(performOf("act like you're shooting a gun"), 'shooting a gun');
  assert.equal(performOf('Bram, pretend to be a chicken please'), 'pretends to be a chicken');
  assert.equal(performOf('could you do a cartwheel for me?'), 'does a cartwheel');
  assert.equal(performOf('dance for me!'), 'dances');
  assert.equal(performOf('show me how you row a boat'), 'rows a boat');
  assert.equal(performOf('act like a monkey'), 'acts like a monkey');
  assert.equal(performOf('Hello there'), null);
  assert.equal(performOf('What do you make of Rowan?'), null);
  assert.equal(performOf('come to the jetty'), null);
  assert.equal(performOf('Will you see to the lantern poles before dusk?', 'the lantern poles'), null);
});

test('on Gullwind Isles the same places are reached over the island walk graph, and the rest of the island too', async () => {
  const { setIsland, island } = await import('../coast.js');
  const plan = setIsland(4044); assert.equal(island(), plan);
  try {
    for (const [a, b] of [['cottage', 'lookout'], ['jetty', 'hilltop'], ['lookout', 'jetty'], ['oldtree', 'flowers']]) {
      const A = PLACES[a], B = PLACES[b], y = (P) => (P.zone === 'high' ? 7.6 : P.zone === 'dock' ? 0.56 : 1.6);
      const way = route({ x: A.at[0], y: y(A), z: A.at[1] }, { x: B.at[0], y: y(B), z: B.at[1], zone: B.zone });
      assert.ok(way.length > 0 && way.every((p) => p.length === 2), `${a} to ${b}`);
      assert.ok(way.every(([x, z]) => Math.hypot(x, z) < 34), `${a} to ${b} stays in the old village`);
    }
    const quay = plan.places.find((q) => q.id === 'quay'), there = route({ x: -6.6, y: 1.6, z: 6.6 }, { x: quay.at[0], y: quay.y, z: quay.at[1] });
    assert.ok(there.length > 3 && Math.hypot(...there[there.length - 1]) > 30, 'out to the harbour');
    assert.equal(zoneOf(7.6, -3.2, -9.2), 'high'); assert.match(zoneOf(1.6, quay.at[0], quay.at[1]), /^(harbour|market):1\.6$/);
    assert.deepEqual(route('low', 'high').length, 4); // the coast's own way still works by zone
  } finally { setIsland(null); }
});
