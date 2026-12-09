import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
registerHooks({ resolve(name, context, next) { return next(name === 'three' ? new URL('../../texgen/vendor/three.module.js', import.meta.url).href : name, context); } });
const { planIsles } = await import('../../texgen/isles-plan.js');
const { VILLAGERS } = await import('../coast.js');
const { makePopulation, whereAt, scheduleFor, festivalSlots, circleOf, relation, blocked, FAMILIES } = await import('../people.js');

const plans = new Map(), planOf = (seed) => { if (!plans.has(seed)) plans.set(seed, planIsles(seed)); return plans.get(seed); };

test('the same island always has the same people, and different islands different ones', () => {
  const a = makePopulation(planOf(7), { core: VILLAGERS }), b = makePopulation(planOf(7), { core: VILLAGERS }), c = makePopulation(planOf(42), { core: VILLAGERS });
  const key = (pop) => pop.people.map((p) => [p.id, p.name, p.surname, p.age, p.trade, p.workplace, p.home, p.look.family, p.look.k.mainColor.join()].join('|')).join('\n');
  assert.equal(key(a), key(b)); assert.notEqual(key(a), key(c));
  assert.deepEqual(scheduleFor(a, a.people[5], 2), scheduleFor(b, b.people[5], 2));
});

test('hundreds of islanders, every name used once, none of them one of the seven', () => {
  for (const seed of [1, 7, 42, 99]) {
    const pop = makePopulation(planOf(seed), { core: VILLAGERS }), names = pop.people.map((p) => p.name);
    assert.ok(pop.people.length >= 250 && pop.people.length <= 450, `${seed}: ${pop.people.length} people`);
    assert.equal(new Set(names).size, names.length, `${seed}: names are unique`);
    for (const v of VILLAGERS) assert.ok(!names.includes(v.name), `${seed}: ${v.name} is one of the seven`);
    for (const p of pop.people) { assert.ok(FAMILIES.includes(p.look.family)); assert.ok(p.voice && p.role && p.nature); }
  }
});

test('households hang together: spouses point at each other, parents and children both ways, everyone lives at their household home', () => {
  const pop = makePopulation(planOf(7), { core: VILLAGERS }), core = new Set(planOf(7).homes.filter((h) => planOf(7).buildings[h.building].type === 'core').map((h) => h.id));
  for (const p of pop.people) {
    assert.ok(!core.has(p.home), 'the old village houses stay the seven\'s');
    for (const id of p.household) { const o = pop.byId.get(id); assert.equal(o.home, p.home); assert.deepEqual(o.household, p.household); }
    if (p.family.spouse) { const s = pop.byId.get(p.family.spouse); assert.equal(s.family.spouse, p.id); assert.equal(s.home, p.home); assert.equal(relation(pop, p, s), s.gender === 'f' ? 'wife' : 'husband'); }
    for (const c of p.family.children) { const k = pop.byId.get(c); assert.ok(k.family.parents.includes(p.id)); assert.ok(k.age < p.age, `${k.name} younger than ${p.name}`); }
    for (const id of p.neighbours) assert.ok(pop.byId.get(id) && pop.byId.get(id).home !== p.home);
    assert.ok(circleOf(pop, p).every((o) => o.rel));
  }
});

test('everyone who works has a trade their workplace offers, and children do not work', () => {
  const plan = planOf(7), pop = makePopulation(plan, { core: VILLAGERS }), places = new Map(plan.places.map((p) => [p.id, p]));
  for (const p of pop.people) {
    if (p.band === 'child') assert.equal(p.workplace, null);
    if (p.workplace) { const w = places.get(p.workplace); assert.ok(w && w.kind === 'work'); assert.ok(w.trades.includes(p.trade), `${p.name}: ${p.trade} at ${w.label}`); }
  }
  assert.ok(pop.people.filter((p) => p.workplace).length > pop.people.length * 0.4, 'most grown-ups go out to work');
});

test('wherever someone is in their day they are on the ground and on the walk graph or at a spot of their day, and they move on a walk without jumps', () => {
  const plan = planOf(7), pop = makePopulation(plan, { core: VILLAGERS });
  for (const p of pop.people.filter((_, i) => i % 7 === 0)) {
    const list = scheduleFor(pop, p, 1); let last = null;
    for (let h = 5; h < 23; h += 1 / 30) {
      const w = whereAt(pop, p, 1, h);
      assert.ok(Math.abs(w.y - plan.heightAt(w.x, w.z)) < 1e-6, 'feet on the height grid');
      if (w.mode !== 'walk') assert.ok(list.some((e) => Math.hypot(e.spot.x - w.x, e.spot.z - w.z) < 1e-6), 'standing at one of the day\'s spots');
      if (last && w.mode === 'walk' && last.mode === 'walk' && w.index === last.index) assert.ok(Math.hypot(w.x - last.x, w.z - last.z) < p.pace * 200 / 30 + 1.2, 'no jumps on a walk');
      last = w;
    }
  }
});

test('the dusk gathering gives everyone going a place of their own round it, on the same ground, clear of buildings and each other', () => {
  const plan = planOf(7), pop = makePopulation(plan, { core: VILLAGERS }), centre = [-4, 16.5], slots = festivalSlots(pop, centre, pop.people.map((p) => p.id)), y = plan.heightAt(...centre);
  assert.equal(slots.size, pop.people.length); const all = [...slots.values()];
  for (const s of all) { assert.ok(Math.abs(s.y - y) < 0.46); assert.ok(!blocked(plan, s.x, s.z, 0.25)); assert.ok(Math.hypot(s.x - centre[0], s.z - centre[1]) >= 3.5); }
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) assert.ok(Math.hypot(all[i].x - all[j].x, all[i].z - all[j].z) > 0.6, 'nobody stands in someone else');
  const fest = { key: 'test', place: 'meadow', hour: 19, until: 21.5, slots };
  const there = pop.people.filter((p) => { const w = whereAt(pop, p, 1, 19.3, fest); return w.mode !== 'walk' && Math.hypot(w.x - centre[0], w.z - centre[1]) < 40; });
  assert.ok(there.length > pop.people.length * 0.8, `${there.length} of ${pop.people.length} at the gathering by 19:18`);
});

test('a backstory from the model is checked field by field, and the code has words for anyone', async () => {
  const { skeleton, fallbackStory, tidyStory } = await import('../backstory.js');
  const pop = makePopulation(planOf(7), { core: VILLAGERS }), p = pop.people.find((x) => x.trade === 'baking'), sk = skeleton(pop, p, VILLAGERS);
  assert.ok(VILLAGERS.some((v) => v.id === sk.askTo) && pop.byId.get(sk.rival) || VILLAGERS.some((v) => v.id === sk.rival));
  const fb = fallbackStory(pop, p, sk); assert.deepEqual(fb, fallbackStory(pop, p, sk)); for (const k of ['want', 'grudge', 'secret', 'manner', 'ask']) assert.ok(fb[k].length > 5, k); assert.ok(fb.grudge.includes(sk.rivalName));
  const good = tidyStory({ want: 'to win the pie contest', grudge: 'they argue about the oven', secret: `${p.name} burns every third loaf`, manner: 'brisk and floury', ask: `that ${p.name} has fresh rolls for the gathering` }, p, sk, pop);
  assert.equal(good.from, 'model'); assert.equal(good.kept, 5); assert.ok(good.grudge.includes(sk.rivalName), 'the grudge is about the one code chose');
  const odd = tidyStory({ want: 'What do you want tonight?', grudge: `${sk.rivalName} took the bench`, secret: 'I hate eels', manner: 'I talk like a baker', ask: 'that you bring me a drink? Please' }, p, sk, pop);
  assert.equal(odd, null, 'three fields that will not do: the code writes the story');
  const mixed = tidyStory({ want: 'What now?', grudge: `${sk.rivalName} took the bench`, secret: 'Hates eels', manner: 'slow and kind', ask: 'that you bring me a drink' }, p, sk, pop);
  assert.equal(mixed.want, fb.want); assert.equal(mixed.ask, fb.ask); assert.equal(mixed.manner, 'slow and kind');
});
