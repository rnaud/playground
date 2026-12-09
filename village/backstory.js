// A backstory for each of the island's people, written when you first come near them: what they want, a grudge, a secret,
// how they talk, and one thing they would ask of a visitor. The parts that matter to the game are chosen here by code
// (whom the grudge is against, whom the favour is for), from the person's family, neighbours and trade (people.js); the
// language model only puts them into words, as a short JSON answer that is checked here. A model that has not loaded, is
// busy, or answers badly leaves the words to plain templates, so everyone always has a story.
// Stories are kept in the browser (IndexedDB 'village-backstories', one per island and person) so a person is the same
// person when you come back. Asking is background work: the model's queue lets a conversation go first (planner.js inTurn).
import { circleOf, hashOf, TRADE_INFO } from './people.js';

export const STORY = { type: 'object', properties: {
  want: { type: 'string', maxLength: 110 }, grudge: { type: 'string', maxLength: 110 }, secret: { type: 'string', maxLength: 120 },
  manner: { type: 'string', maxLength: 70 }, ask: { type: 'string', maxLength: 100 } }, required: ['want', 'grudge', 'secret', 'manner', 'ask'] };
const pick = (list, key) => list[hashOf(key) % list.length];

/** The bones of someone's story, chosen by code: rival (an id, someone they know), askTo (one of the seven: whom the favour is for), and the plain facts the words are built from. */
export function skeleton(pop, p, core) {
  const circle = circleOf(pop, p), near = circle.filter((o) => o.rel === 'neighbour'), kin = circle.filter((o) => o.rel && o.rel !== 'neighbour');
  const rivalPool = near.length ? near : kin.length ? kin : core.map((v) => ({ id: v.id, name: v.name, rel: 'islander' }));
  const rival = pick(rivalPool, `rival/${pop.seed}/${p.id}`), ask = pick(core, `ask/${pop.seed}/${p.id}`);
  return { rival: rival.id, rivalName: rival.name, rivalRel: rival.rel || 'neighbour', askTo: ask.id, askName: ask.name, family: kin.map((o) => `${o.name} (${o.rel})`).join(', '), circle };
}
/** Words for a story without the model: plain templates picked by the person's own numbers, so the same person always gets the same ones. */
export function fallbackStory(pop, p, sk) {
  const k = `${pop.seed}/${p.id}`, trade = TRADE_INFO[p.trade]?.who?.replace(/^an? /, '') || 'islander', work = p.trade ? (TRADE_INFO[p.trade].acts[0]) : 'keeps the house';
  const want = pick([`to hear someone say their ${p.trade ? 'work' : 'house'} is the best on the island`, 'a quiet hour by the water before the gathering', `to see ${sk.family.split(' (')[0] || 'the family'} dance tonight`, `a new pair of boots before the cold comes`, 'to sit near the bonfire, not at the back for once', `to be asked their opinion, just once`], `w/${k}`);
  const grudge = pick([`${sk.rivalName} borrowed a good knife last spring and never gave it back`, `${sk.rivalName} laughed when their cart lost a wheel on the hill`, `${sk.rivalName} always takes the best spot by the water`, `${sk.rivalName} said their singing frightens the gulls`, `${sk.rivalName} lets the goats into their garden`], `g/${k}`);
  const secret = pick([`${p.name} is afraid of deep water, and never says so`, `${p.name} keeps a letter never dared sent`, `${p.name} cannot read, and hides it well`, `${p.name} was the one who broke the old well bucket`, `${p.name} has been saving coins in a teapot for a trip to the mainland`, `${p.name} once got lost on the headland for a whole night`], `s/${k}`);
  const manner = pick(['short sentences, and a dry joke now and then', 'chatty, and ends questions with "eh?"', 'slow and careful, thinks before speaking', 'warm, calls people "love"', 'brisk, always half on the way somewhere', 'soft-spoken and a little shy', 'loud and cheerful', 'formal and a bit old-fashioned'], `m/${k}`);
  const ask = pick([`that the ${trade} has not forgotten the favour from last winter`, `that ${p.name} would like a word before dusk`, `that the ${trade} saved the last of the good rope`, `that ${p.name} is sorry about the noise`, `that ${p.name} found the lost ladle`], `a/${k}`);
  return { want, grudge, secret, manner, ask, from: 'code', work };
}
const clean = (t, n) => String(t ?? '').replace(/["“”]/g, '').replace(/\s+/g, ' ').trim().replace(/[.!]+$/, '').slice(0, n);
/** The model's answer made safe, field by field: a field that is a question, talks to the visitor, or is not what was asked for is replaced by the
 *  code's own words for it; more than two such and the whole answer is refused (null). The grudge is always about the one code chose; the ask is
 *  word to carry about the speaker ("that Wenna has mended the net"), never a request of the visitor. */
export function tidyStory(raw, p, sk, pop) {
  if (!raw || typeof raw !== 'object') return null; const fb = fallbackStory(pop, p, sk), out = {}; let bad = 0;
  const odd = (t) => /\?|^(what|why|how|ah|oh|hey|let'?s)\b|\b(you|your|visitor|wenna|tobin)\b|mended the old net/i.test(t); // a question, a greeting, or said to someone
  for (const [key, n, min] of [['want', 110, 6], ['grudge', 120, 10], ['secret', 120, 10], ['manner', 70, 4], ['ask', 100, 8]]) {
    let t = clean(raw[key], n);
    if (key === 'want') t = t.replace(/^(i want|i'?d like|wants?|they want)\s+/i, '');
    if (key === 'manner' && /\b(i|i'?m|my|me)\b/i.test(t)) t = ''; // "I talk like..." is them talking, not how they talk
    if (key === 'ask') { t = t.replace(new RegExp(`^(please )?(tell|say to|let) ${sk.askName}( know)?,?\\s*`, 'i'), '').replace(/^to /i, '').replace(/[?!*)(]+.*$/, '').trim(); if (t && !/^that /i.test(t)) t = `that ${t.charAt(0).toLowerCase()}${t.slice(1)}`; if (/\b(you|your|me|my|i|please|carry|bring|starting)\b/i.test(t.slice(5)) || /^that that\b/i.test(t)) t = ''; }
    if (t.length < min || (key !== 'secret' && key !== 'grudge' && odd(t)) || (key === 'grudge' && /\?/.test(t))) { t = fb[key]; bad++; }
    out[key] = t;
  }
  if (bad > 2) return null;
  if (!new RegExp(`\\b${sk.rivalName}\\b`, 'i').test(out.grudge)) out.grudge = `${sk.rivalName}: ${out.grudge.charAt(0).toLowerCase()}${out.grudge.slice(1)}`;
  return { ...out, from: 'model', kept: 5 - bad };
}
export function storyMessages(pop, p, sk) {
  const trade = p.trade ? TRADE_INFO[p.trade].who : p.band === 'child' ? 'a child' : 'retired';
  const system = `You write the private backstory of one person on a small island with a harbour, for a story game. Plain, concrete and a little funny; never grand. Reply with JSON only:
"want": what they want tonight, a short phrase.
"grudge": one small running quarrel with the neighbour named, and what it is about, one sentence.
"secret": one small secret they keep, one sentence about them by name.
"manner": how they talk, a few words.
"ask": a short piece of news about themselves they would ask a visitor to pass on to the person named, starting with "that" and calling themselves by name.`;
  const user = `${p.name} ${p.surname}, ${p.age}, ${trade}${p.workplace ? ` (${p.role})` : ''}. ${p.nature}. Dreams ${p.dream.replace(/^to /, 'of ')}. Family: ${sk.family || 'lives alone'}. Quarrels with: ${sk.rivalName} (${sk.rivalRel}). The message is for ${sk.askName}.`;
  return [{ role: 'system', content: system }, { role: 'user', content: user }];
}
/** The story as the lines a conversation is told ("Things about your life"). */
export const storyLore = (s, p) => `You talk like this: ${s.manner}. Tonight you want ${s.want}. Your running quarrel: ${s.grudge}. A secret you keep unless a note tells you to share it: ${s.secret}.`;

/** The store and the queue. json: the planner's json(messages, schema, opts) (background priority), or null while there is no model. */
export function makeBackstories({ seed, pop, core, json = () => null, db = 'village-backstories' }) {
  const mem = new Map(), pending = new Set(), stats = { stored: 0, model: 0, code: 0, failed: 0, asked: 0, ms: 0, fromDisk: 0 };
  let idb = null; const open = () => (idb ||= new Promise((ok) => { try { const r = indexedDB.open(db, 1); r.onupgradeneeded = () => r.result.createObjectStore('stories'); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); } catch (e) { ok(null); } }));
  const tx = async (mode, fn) => { const d = await open(); if (!d) return null; return new Promise((ok) => { try { const t = d.transaction('stories', mode), s = t.objectStore('stories'), r = fn(s); t.oncomplete = () => ok(r?.result ?? null); t.onerror = () => ok(null); } catch (e) { ok(null); } }); };
  const key = (id) => `${seed}/${id}`;
  // what is already on disk for this island, read once
  const ready = (async () => { const d = await open(); if (!d) return; await new Promise((ok) => { try { const t = d.transaction('stories', 'readonly'), r = t.objectStore('stories').openCursor(IDBKeyRange.bound(`${seed}/`, `${seed}/￿`)); r.onsuccess = () => { const c = r.result; if (!c) return ok(); if (c.value?.v === 3) { mem.set(c.key.slice(String(seed).length + 1), c.value); stats.fromDisk++; } c.continue(); }; r.onerror = () => ok(); } catch (e) { ok(); } }); stats.stored = mem.size; })();
  const put = (id, s) => { mem.set(id, s); stats.stored = mem.size; tx('readwrite', (st) => st.put(s, key(id))); };
  /** The story now: the stored one, or the code's own words (not stored, so the model can still write it later). */
  function now(p) { return mem.get(p.id) || { ...fallbackStory(pop, p, skeleton(pop, p, core)), ...skeleton(pop, p, core), provisional: true }; }
  /** Write someone's story in the background (once). useModel false: the code's words straight away. */
  async function ask(p, useModel = true) {
    if (mem.has(p.id) || pending.has(p.id)) return mem.get(p.id) || null; pending.add(p.id); stats.asked++;
    const sk = skeleton(pop, p, core), t0 = performance.now(); let s = null;
    if (useModel) { try { const q = json(storyMessages(pop, p, sk), STORY, { seed: hashOf(key(p.id)), temperature: 0.8, max_tokens: 220 }); const out = q && (await q); s = out ? tidyStory(out.value, p, sk, pop) : null; if (!s && q) stats.failed++; } catch (e) { stats.failed++; } }
    if (!s) s = fallbackStory(pop, p, sk);
    s = { ...s, v: 3, rival: sk.rival, rivalName: sk.rivalName, askTo: sk.askTo, askName: sk.askName, ms: Math.round(performance.now() - t0) };
    stats[s.from === 'model' ? 'model' : 'code']++; stats.ms += s.ms; put(p.id, s); pending.delete(p.id); return s;
  }
  const clear = () => { mem.clear(); stats.stored = 0; return tx('readwrite', (st) => st.delete(IDBKeyRange.bound(`${seed}/`, `${seed}/￿`))); };
  return { ready, now, ask, has: (id) => mem.has(id), busy: (id) => pending.has(id), pending, stats: () => ({ ...stats, pending: pending.size, avgMs: stats.model + stats.code ? Math.round(stats.ms / (stats.model + stats.code)) : 0 }), clear, mem };
}
