// Gullwind Isles: the plan (isles-plan.js) is pure data, the same for the same number, and every island it makes can be walked.
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
registerHooks({ resolve(n, c, next) { return next(n === 'three' ? new URL('../vendor/three.module.js', import.meta.url).href : n, c); } });
const T = await import('../vendor/three.module.js');
const { planIsles, validatePlan, planData, contour, CORE, TRADES, BUILDINGS } = await import('../isles-plan.js');
const { COAST_ROUTE } = await import('../waker-world.js');

const SEEDS = [1, 2, 3, 7, 11, 19, 23, 42, 77, 101, 256, 999, 1234, 4044, 31337, 77777];

test('the plan keeps the hand-made coast exactly where waker-world.js builds it', () => {
  assert.deepEqual(CORE.route, COAST_ROUTE);
  const curve = new T.CatmullRomCurve3(CORE.coast.map(([x, z]) => new T.Vector3(x, 0, z)), true, 'catmullrom', 0.25).getPoints(CORE.coast.length * 4).slice(0, -1);
  const mine = contour(CORE.coast); assert.equal(mine.length, curve.length);
  for (let i = 0; i < mine.length; i++) { assert.ok(Math.abs(mine[i][0] - curve[i].x) < 1e-9 && Math.abs(mine[i][1] - curve[i].z) < 1e-9, `contour point ${i}`); }
});

test('the same number gives the same island, another number another one', () => {
  const a = JSON.stringify(planData(planIsles(4044))), b = JSON.stringify(planData(planIsles(4044)));
  assert.equal(a, b);
  const c = planIsles(4045); assert.notEqual(JSON.stringify(c.homes), JSON.stringify(planIsles(4044).homes));
  assert.doesNotThrow(() => JSON.parse(a)); assert.ok(!/function/.test(a.slice(0, 2000)));
});

test('every island is connected: each home, workplace and gathering place is reachable on foot from the spawn', () => {
  for (const seed of SEEDS) {
    const p = planIsles(seed), v = validatePlan(p);
    assert.ok(v.ok, `seed ${seed}: ${v.errors.slice(0, 4).join('; ')}`);
    assert.ok(p.homes.length >= 120 && p.homes.length <= 250, `seed ${seed}: ${p.homes.length} homes`);
    for (const d of ['harbour', 'market', 'green', 'cove', 'fields', 'orchard', 'headland', 'islet', 'core']) assert.ok(p.places.some((q) => q.district === d), `seed ${seed}: ${d} has somewhere to be`);
    for (const q of p.places) { assert.ok(q.spots.length >= 1 && q.capacity >= 1, `${q.id} has standing room`); for (const t of q.trades) assert.ok(TRADES.includes(t), `${q.id}: trade ${t}`); }
    for (const b of p.buildings) assert.ok(b.authored || BUILDINGS[b.type], b.type);
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const [x, z] of p.beach) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    assert.ok(Math.max(x1 - x0, z1 - z0) > 160 && Math.max(x1 - x0, z1 - z0) < 240, `seed ${seed}: ${Math.round(x1 - x0)} x ${Math.round(z1 - z0)} m`);
  }
});

test('the baked height grid agrees with the shapes it was made from, and is empty over the sea', () => {
  const p = planIsles(77); let n = 0, ok = 0, r = 12345; const rnd = () => ((r = (r * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (let i = 0; i < 4000; i++) { const x = (rnd() - 0.5) * 260, z = (rnd() - 0.5) * 260, a = p.heightAt(x, z), b = p.surfaceAt(x, z); if (b == null) { assert.ok(a == null || [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5], [0.5, 0.5], [-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5]].some(([dx, dz]) => p.surfaceAt(x + dx, z + dz) != null), `sea at ${x},${z}`); continue; } n++; if (a != null && Math.abs(a - b) < 0.05) ok++; }
  assert.ok(ok / n > 0.97, `${ok} of ${n} samples agree`);
  assert.equal(p.heightAt(0, 140), null); assert.ok(Math.abs(p.heightAt(-5, 5) - 1.6) < 1e-6); assert.ok(Math.abs(p.heightAt(-3.2, -9.2) - 7.6) < 0.01);
});

test('the walk graph routes from the old village to every district and back up to its lookout', () => {
  const p = planIsles(23), from = { x: -6.6, y: 1.6, z: 6.6 };
  for (const q of p.places) { const way = p.route(from, { x: q.at[0], y: q.y, z: q.at[1] }); assert.ok(way.length > 0, `to ${q.id}`); }
  const up = p.route(from, { x: -3.2, y: 7.6, z: -9.2 }); assert.ok(up.some(([, y]) => y > 4 && y < 7) && up[up.length - 1][1] > 7, 'up the graded path');
});

test('Gullwind Isles builds as a world in a few hundred pieces, with the coast and its seven people at its middle', async () => {
  const { WORLDS } = await import('../worlds.js'); const W = WORLDS.waker_isles; W.seed = 42;
  const parts = W.build(42, 0.5), statics = parts.filter((q) => q.ent == null && q.char == null && !q.shadow && !q.sky);
  assert.ok(statics.length < 260, `${statics.length} static meshes`);
  assert.equal(parts.half, 150);
  const names = new Set(parts.ents.filter((e) => e.kind === 'npc').map((e) => e.personName)); for (const n of ['Mira', 'Finn', 'Rowan', 'Pip', 'Ash', 'Bram', 'Kit']) assert.ok(names.has(n), n);
  for (const q of parts) q.geometry?.dispose();
});
