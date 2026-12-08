// Village life: the clock, who is where, and what their bodies do.
// Everything a villager says, how they sound and how they move comes from a model running in this page:
//   planner.js   a small language model decides what each villager does next, and speaks for them when you talk
//   voice.js     KittenTTS speaks every line
//   sprong.js    SprongMotion makes every motion from words, when a body needs it: each action, each reaction in a
//                conversation, and walking, standing, talking, sleeping
// This file is the plain part: it waits for the three models, then keeps the clock and walks people between places.
// Nothing is written or animated by hand, so the village does not start until all three models are in.
import * as THREE from 'three';
import { CLIPS } from '../texgen/anim.js';
import { sprongEngine, retarget, makeClip } from '../texgen/sprong.js';
import { PLACES, VILLAGERS, route, zoneOf } from './coast.js';
import { MODELS, DEFAULT_MODEL, GATHER, PACE, makePlanner, hasWebGPU, placeFor } from './planner.js';
import { makeVoice } from './voice.js';
import { buildProp, tidyProp } from './props.js';

const $ = (id) => document.getElementById(id), T = window.__texgen, Q = new URLSearchParams(location.search);
const DAWN = 6, DUSK = 22, HOUR = 36; // seconds of real time per village hour by day; the night goes by eight times faster
const STORE = 'village-life-v4', wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const clock = { day: 1, hour: 7.5, speed: 1, started: false };
const people = VILLAGERS.map((v, i) => ({ ...v, i, gesture: null, gestureUntil: 0, then: null, log: [], coming: null, deciding: false, reroute: true, actor: null, entry: null, state: 'idle', walking: 0, detour: null, way: [], side: i % 2 ? 1 : -1, history: [], prompt: '' }));
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };

// ---- the language model: days and answers
const mind = { planner: null, busy: false, note: '', model: Q.get('model') || localStorage.getItem(STORE + ':model2') || DEFAULT_MODEL, log: [] };
const modelName = () => MODELS[mind.model] || mind.model;
const thinker = () => (mind.planner ||= makePlanner({ model: mind.model, onStatus: (text, f) => gate.set('mind', f < 1 ? `${Math.round(f * 100)}%` : 'ready', f) }));
// ---- the one thing the whole village does today, invented by the language model each morning: it gives the day a shape you can see
const today = { event: null, planning: false, greeter: null };
const eventLine = () => { const e = today.event; return e ? `${e.title}, at ${PLACES[e.place].label} from ${hhmm(e.hour)}. ${e.what}` : ''; };
const eventOn = (lead = 0) => { const e = today.event; return !!e && clock.hour >= e.hour - lead && clock.hour < e.hour + 2; };
// What the event needs: each thing is one islander's job (state todo → doing → done). One gets seen to on its own; the others wait until somebody says something: you, with an errand or a word in passing. What was ready and what was not is what the gathering talks about, and what tomorrow remembers.
const who = (id) => people.find((p) => p.id === id), needOf = (p, states = ['todo']) => (today.event?.needs || []).find((n) => n.who === p.id && states.includes(n.state));
const needEntry = (p, n) => ({ prop: n.prop || undefined, place: placeFor(n.action, p) || today.event.place, action: n.action, thought: `I had better see to ${n.thing} for ${today.event.title}.`, mood: 'neutral', hours: 1.2, need: n.thing, fromTalk: true });
/** Somebody has told this islander to get on with it: they start as soon as they are free (at once, if they are not in a conversation). */
function nudge(p, by) { const n = needOf(p); if (!n || asleep(p) || eventOn()) return null; n.by = by; n.state = 'doing'; if (talk.open && talk.who === p) p.then = needEntry(p, n); else { p.coming = needEntry(p, n); if (p.entry) p.entry.until = clock.hour; } showToday(); save(); return n; }
function outcome() { const ns = today.event?.needs || []; if (!ns.length) return ''; const ready = ns.filter((n) => n.state === 'done'), not = ns.filter((n) => n.state !== 'done'), say = (n) => `${n.thing} (${who(n.who).name}'s job${n.by === 'you' ? ', got going by the visitor' : ''})`;
  return `${ready.length ? `Ready: ${ready.map(say).join('; ')}.` : 'Nothing is ready yet.'}${not.length ? ` ${eventOn() ? 'Not ready in time' : 'Not ready yet'}: ${not.map(say).join('; ')}.` : ''}`; }
/** Today's event and how its preparations stand, and what happened yesterday: what everyone on the island knows. */
/** Their own part in yesterday, which they have not forgotten. */
const own = (p) => { const n = (today.pastNeeds || []).find((x) => x.who === p.id), t = (today.event?.needs || []).find((x) => x.who === p.id);
  return [!n ? (today.past ? `Yesterday: ${today.past}` : '') : n.state !== 'done' ? `Yesterday ${n.thing} was your job, and you did not have it ready in time for ${n.title}. Everyone noticed. You are still sore about it and admit it when asked.` : n.by === 'you' ? `Yesterday you only had ${n.thing} ready for ${n.title} because the visitor came and told you to.` : `Yesterday you had ${n.thing} ready in good time for ${n.title}, and you are pleased about it.`,
    !t || !today.event ? '' : t.state === 'done' ? `Today ${t.thing} was your job for ${today.event.title}, and you have it ready.` : t.state === 'doing' ? `Today ${t.thing} is your job for ${today.event.title}, and you are getting on with it.` : `Today ${t.thing} is your job for ${today.event.title}, and you have not started on it.`].filter(Boolean).join(' '); };
const news = () => [eventLine(), outcome(), today.past ? `Yesterday: ${today.past}` : ''].filter(Boolean).join(' ');
function showToday() { const e = today.event, n = $('lifeToday'); n.hidden = !e; try { layOut(); } catch (err) { console.warn(err); } if (!e) return;
  n.replaceChildren(el('b', null, eventOn() ? 'Now' : 'Today'), ` ${e.title} · ${PLACES[e.place].label} · ${hhmm(e.hour)}`, el('small', null, e.what));
  for (const x of e.needs || []) n.append(el('span', `need ${x.state}`, `${x.state === 'done' ? '✓' : x.state === 'doing' ? '…' : '○'} ${who(x.who).name}: ${x.thing}${x.by === 'you' ? ' · thanks to you' : ''}`)); }
/** What stands in the middle of the day's event while it is on: one of texgen's props, picked by the model from the event's name. */
// What the event needs is there to be seen where it will happen: a ring on the ground marks the place kept for each thing, and the thing itself stands there once it is ready. At the gathering a ring that is still empty is a job nobody did.
function layOut() {
  const e = today.event, sig = !e || !T.scene ? '' : `${e.day}/${e.place}/${(e.needs || []).map((n) => (n.state === 'done' ? n.prop || 'crate' : '-')).join()}`; if (sig === today.laidSig) return;
  today.laidSig = sig; for (const m of today.laid || []) m.removeFromParent(); today.laid = []; if (!sig) return;
  const P = PLACES[e.place], dock = P.zone === 'dock', cx = P.at[0] + (dock ? Math.sin(P.ry) * 1.6 : 0), cz = P.at[1] + (dock ? Math.cos(P.ry) * 1.6 : 0);
  const on = (h) => zoneOf(h) === P.zone, cy = groundAt(cx, cz, on, dock), used = []; if (cy == null) { today.laidSig = null; return; } // the world is not there yet
  (e.needs || []).forEach((n, i) => { let at = null; // a free place on the same ground as the middle: on a jetty that means on the planks, not the seabed beside them
    for (let k = 0; k < 40 && !at; k++) { const ang = P.ry + 0.9 + i * 2.1 + (k % 8) * 0.785, r = (dock ? 1.4 : 2.6) + Math.floor(k / 8) * 0.7, x = cx + Math.sin(ang) * r, z = cz + Math.cos(ang) * r, y = groundAt(x, z, on, dock); if (y != null && Math.abs(y - cy) < 0.5 && !used.some((u) => Math.hypot(u.x - x, u.z - z) < 1.3)) at = { x, y, z, ang }; }
    if (!at) return; used.push(at);
    const done = n.state === 'done', mesh = done ? buildProp(n.prop || 'crate') : new THREE.Mesh(new THREE.RingGeometry(0.36, 0.5, 32), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false })); if (!mesh) return;
    mesh.position.set(at.x, at.y + (done ? 0 : 0.05), at.z); if (done) mesh.rotation.y = at.ang + Math.PI; else mesh.rotation.x = -Math.PI / 2; T.scene.add(mesh); today.laid.push(mesh); });
}
function centrepiece(on) {
  today.thing?.removeFromParent(); today.thing = null; const e = today.event; if (!on || !e) return;
  const P = PLACES[e.place], dock = P.zone === 'dock', x = P.at[0] + (dock ? Math.sin(P.ry) * 1.6 : 0), z = P.at[1] + (dock ? Math.cos(P.ry) * 1.6 : 0), y = groundAt(x, z, (h) => zoneOf(h) === P.zone, dock);
  const mesh = y == null ? null : buildProp(e.prop || 'campfire'); if (!mesh) return;
  mesh.position.set(x, y, z); mesh.rotation.y = P.ry; T.scene.add(mesh); today.thing = mesh;
}
async function planDay() {
  if (today.planning) return; today.planning = true; const before = today.event?.title || ''; today.event = null; showToday();
  for (let n = 0; n < 3 && !today.event; n++) try { today.event = { ...(await thinker().event({ day: clock.day, yesterday: before, seed: hash(`${clock.day}/${n}/${Math.random()}`) })), day: clock.day }; } catch (e) { console.warn(e); }
  if (today.event) today.event.prop = await thinker().prop({ name: 'The village', role: 'everyone together', nature: 'festive' }, `gathers for ${today.event.title}: ${today.event.what}`, today.event.place).catch(() => null);
  if (today.event) { try { today.event.needs = (await thinker().needs(today.event)).map((n, i) => ({ ...n, state: 'todo', by: i === 0 ? 'self' : null })); } catch (e) { console.warn(e); today.event.needs = []; } } // the first is seen to without being asked
  for (const n of today.event?.needs || []) { const plain = (t) => tidyProp(t) || tidyProp(String(t).replace(/s\b/g, '')); try { n.prop = plain(n.thing) || plain(n.action) || await thinker().prop(who(n.who), `${n.action}, to get ${n.thing} ready`, today.event.place) || 'crate'; } catch (e) { console.warn(e); } } // named by the job's own words where they name something we can build // the thing each job makes: what they work at, and what stands at the gathering when it is ready
  today.planning = false; save(); showToday();
}
/** When the event starts, whoever only had their thing ready because of you thinks of what to say, and walks over to say it when you come by. */
async function owe() { for (const n of today.event?.needs || []) if (n.state === 'done' && n.by === 'you' && !n.thanks) { try { n.thanks = await thinker().thanks(who(n.who), n.thing, today.event.title); save(); } catch (e) { console.warn(e); } } }
/** What one villager does next, asked of the model shortly before the thing they are doing runs out. It is told who they are, what they have done today and what the others are doing right now, so days follow from what is happening and no two are alike. */
async function decide(p, forEvent = false) { // forEvent: their part in today's event, worked out ahead of it and kept in p.joining until it starts
  const flag = forEvent ? 'calling' : 'deciding', slot = forEvent ? 'joining' : 'coming'; if (p[flag]) return; p[flag] = true;
  const around = people.filter((o) => o !== p && o.entry && o.state !== 'sleep').map((o) => `${o.name} ${o.entry.action} at ${PLACES[o.entry.place].label}`).join('; ');
  const join = forEvent ? today.event.place : null;
  for (let n = 0; n < 3 && !p[slot]; n++) {
    try {
      const out = await thinker().next(p, { day: clock.day, time: forEvent ? `${partOfDay(today.event.hour)} (${hhmm(today.event.hour)})` : `${partOfDay(clock.hour)} (${hhmm(clock.hour)})`, late: !forEvent && clock.hour >= 20, today: `${eventLine()}${needOf(p) && !forEvent ? ` ${p.name}'s own job for it, not started yet: ${needOf(p).thing}.` : forEvent ? ` ${outcome()}` : ''}`, join, done: p.history.slice(-5).join('; '), around: n ? '' : around, seed: hash(`${p.id}/${clock.day}/${p.log.length}/${n}/${Math.random()}`) });
      const job = !forEvent && today.event && clock.hour < today.event.hour - 0.4 ? (today.event.needs || []).find((x) => x.who === p.id && x.state !== 'done' && x.by && p.entry?.need !== x.thing) : null; // theirs to see to, and they have a reason to (it is the first, or someone has told them), and they are not at it
      if (job) Object.assign(out.entry, needEntry(p, job), { fromTalk: false }); // their job for today, once they have a reason to start on it
      const act = out.entry.action, stale = !join && !job && (!/\s/.test(act) || /^(knows?|thinks?|hopes?|wants?|feels?|is|are|starts?|begins?|prepar\w+|explor\w+|observ\w+|adjusts?|gestures?|walks?|strides?|steps?|knocks?)\b/.test(act) || / and /.test(act) || p.log.some((e) => e.action === act) || people.some((o) => o !== p && (forEvent ? o.joining?.action === act : o.entry?.action === act)) || (!join && out.entry.place !== 'home' && people.filter((o) => o !== p && o.entry?.place === out.entry.place).length >= 4)); // one bare word, two things at once, a repeat, copying a neighbour, or crowding where four already are: ask again
      if (join) { out.entry.event = true; const taken = people.map((o) => o.joining?.action), mine = GATHER.filter((w) => !taken.includes(w)); out.entry.action = mine[hash(p.id + clock.day) % mine.length]; } // at the gathering each does one of the things people do at one, no two the same; the thought is the model's
      mind.log.push({ who: p.id, ok: true, kept: !stale || n === 2, seconds: +out.seconds.toFixed(1), entry: out.entry }); if ((!stale || n === 2) && (forEvent || !asleep(p))) p[slot] = out.entry; // an answer that comes back after bedtime is dropped
    } catch (e) { mind.log.push({ who: p.id, ok: false, error: String(e.message || e) }); }
  }
  p[flag] = false;
}
/** Begin an activity now: it lasts the hours the model gave it. Its motion is asked for here, as they set off. */
function begin(p, e) {
  const was = p.entry?.need && (today.event?.needs || []).find((n) => n.thing === p.entry.need && n.who === p.id); if (was && was.state === 'doing' && clock.hour - p.entry.hour > 0.5) { was.state = 'done'; if (was.by === 'you') p.memory = [...(p.memory || []), `The visitor got you going on ${was.thing} for ${today.event.title}, and it was ready in time.`].slice(-3); } // what they were getting ready is ready
  const now = e.need && (today.event?.needs || []).find((n) => n.thing === e.need && n.who === p.id); if (now && now.state !== 'done') now.state = 'doing';
  p.entry = { ...e, hour: clock.hour, until: clock.hour + (e.hours || 1.5) }; p.coming = null; p.reroute = true; wantMotion(e.action); const entry = p.entry; entry.propping = e.event || e.prop ? Promise.resolve() : thinker().prop(p, e.action, e.place).then((word) => { entry.prop = word; }).catch(() => {});
  if (!e.event) p.bubble = { text: brief(e.thought, 90), until: performance.now() + 7000 }; // (not all seven at once when the gathering starts) // setting off: what is on their mind shows over their head for a moment // the thing they work at is chosen next, on its own
  if (e.back) p.coming = { ...e.back, hours: Math.max(0.5, (e.back.until || 0) - clock.hour - e.hours), thought: `Back with it. ${e.back.thought}` }; // an errand for a neighbour: then back to what they were at
  if (was || now) showToday(); if (was?.state === 'done') owe(); // and if that was your doing, they think of what to say to you about it
  p.history.push(`${e.action} at ${PLACES[e.place].label}`); if (p.history.length > 8) p.history.shift(); p.log.push(p.entry); save(); paint();
}
/** Stand this villager's prop on the ground in front of them, once they are at their work; clear it away when they move on. The prop is one of texgen's own, picked by the language model along with the activity (props.js). */
function propFor(p, a, entry, ry) {
  if (p.thing && p.thing.entry !== entry) { p.thing.mesh?.removeFromParent(); p.thing = null; }
  if (!entry?.prop || p.thing) return;
  const mesh = buildProp(entry.prop); p.thing = { entry, mesh }; if (!mesh) return;
  const reach = 0.3 + mesh.userData.depth; // within arm's length
  mesh.position.set(a.x + Math.sin(ry) * reach, a.y, a.z + Math.cos(ry) * reach); mesh.rotation.y = ry + Math.PI; T.scene.add(mesh); // facing them
}
const save = () => { try { localStorage.setItem(STORE, JSON.stringify({ day: clock.day, model: mind.model, event: today.event, past: today.past || '', pastNeeds: today.pastNeeds || [], quest: quest.ask ? { from: quest.from.id, to: quest.to.id, ask: quest.ask, done: quest.done } : { done: quest.done }, people: Object.fromEntries(people.map((p) => [p.id, { history: p.history.slice(-5), memory: p.memory || [], lore: p.lore || '' }])) })); } catch (e) { /* storage full or off */ } };

// ---- every motion is made from words: one clip per distinct description, shared by everyone who does it
const clipName = (words) => 'life:' + words, promptFor = (words) => `a person ${words}`; // the model was trained on plain descriptions of a person, so the words are phrased as one
const WAVE = 'waves hello with one raised hand';
const BODY = { walk: 'walks forward', stand: 'stands still', talk: 'talks while gesturing with both hands', listen: 'stands and nods', sleep: 'lies down on the ground' }; // what a body does between actions, in the motion model's words
const motions = { engine: null, queue: [], asked: new Set(), made: 0, failed: 0, busy: false, note: '', stride: 1, idle: null };
/** Ask for a motion when a body needs it. Nothing is made ahead of time except what every body needs at once (BODY). first: jump the queue (a reaction in a conversation cannot wait). */
function wantMotion(words, o = {}) { if (motions.asked.has(words)) return; motions.asked.add(words); motions.queue[o.first ? 'unshift' : 'push']({ words, ...o }); pump(); }
async function pump() {
  if (motions.busy) return; motions.busy = true;
  try {
    motions.engine ||= sprongEngine((p) => gate.set('motion', p.stage === 'download' ? `${Math.round((100 * p.got) / p.total)}%` : 'starting', p.stage === 'download' ? p.got / p.total : 0.99));
    await motions.engine.load(); gate.set('motion', 'ready', 1);
    while (motions.queue.length) {
      const { words, loop = true, seconds = 4 } = motions.queue.shift(); motions.note = `Animating “${words}”…`; status(); gate.count();
      try {
        const track = retarget(await motions.engine.generate({ prompt: promptFor(words), seconds, seed: 1 + (hash(words) % 9973), loop }));
        CLIPS[clipName(words)] = makeClip(track, { label: words, loop }); motions.made++;
        if (words === BODY.walk) { const a = track.track[0], b = track.track[track.frames - 1]; motions.stride = Math.hypot(b.tx - a.tx, b.tz - a.tz) / ((track.frames - 1) / track.fps); } // leg lengths a second: villagers cover ground at the pace their legs move
      } catch (e) { motions.failed++; console.warn('No motion for', words, e); }
    }
    motions.note = '';
  } catch (e) { motions.error = e; motions.queue.length = 0; }
  motions.busy = false; if (motions.idle) { motions.idle(); motions.idle = null; } status(); gate.count();
}
const settled = () => (motions.busy || motions.queue.length ? new Promise((done) => { motions.idle = done; }) : Promise.resolve());
/** The clip for some words, noting on the villager which prompt their body is playing (shown over their head). A motion still being made: they stand, which is also a generated motion. */
function moving(p, words) { const ready = !!CLIPS[clipName(words)], shown = ready ? words : BODY.stand; p.prompt = promptFor(shown) + (ready ? '' : `  (still making: ${promptFor(words)})`); return clipName(shown); }

// ---- the scheduler
const asleep = (p) => clock.hour >= DUSK || clock.hour < DAWN + 0.5 + p.i * 0.15; // they do not all get up at once
/** Where this villager stands at a place: their own door at home, else a spot of their own in a row there so nobody shares one. */
function spot(p, place, entry) {
  if (entry?.event && PLACES[place].zone !== 'dock') { const P = PLACES[place], n = people.length;
    if (entry.slot == null) { const a = p.actor, want = a ? Math.atan2(a.x - P.at[0], a.z - P.at[1]) : 0, taken = people.map((o) => (o !== p && o.entry?.event ? o.entry.slot : null)); let best = 0, gap = 9; for (let k = 0; k < n; k++) { const d = Math.abs(wrapA((k / n) * Math.PI * 2 - want)); if (!taken.includes(k) && d < gap) { gap = d; best = k; } } entry.slot = best; } // the free place in the ring nearest the side they come from, so nobody has to cross the middle
    const t = (entry.slot / n) * Math.PI * 2; return { x: P.at[0] + Math.sin(t) * 2.6, z: P.at[1] + Math.cos(t) * 2.6, ry: t + Math.PI, zone: P.zone }; } // at the day's event they stand in a ring, facing what is in the middle
  if (place === 'home') return { x: p.home[0], z: p.home[1], ry: p.home[2], zone: p.home[3] };
  const P = PLACES[place], k = (p.i - (people.length - 1) / 2) * (P.spread || 0.85), side = P.ry + Math.PI / 2;
  return { x: P.at[0] + Math.sin(side) * k, z: P.at[1] + Math.cos(side) * k, ry: P.ry, zone: P.zone };
}
/** Told to texgen every frame for each villager: where to go, which clip, what to say. Their mouth moves whenever their voice is heard, and their face shows the mood the language model gave the moment. */
function script(p, a, dt, ctx) {
  const told = act(p, a, dt, ctx); told.speaking = !!p.speaking; told.mouth = p.silent || !voice.on || !p.speaking ? null : voice.engine.level(); // with a voice, the mouth follows the sound itself
  told.emotion = talk.open && talk.who === p ? p.mood || 'neutral' : p.state === 'sleep' ? 'sleepy' : p.entry?.mood || 'neutral';
  return told;
}
function act(p, a, dt, ctx) {
  if (!clock.started) return { speed: 0, clip: moving(p, BODY.stand) };
  if (talk.open && talk.who === p) { // in conversation: face you; the body does what the model said it does with this line, then listens
    const reacting = p.gesture && performance.now() < p.gestureUntil, words = p.perform && CLIPS[clipName(p.perform)] ? p.perform : reacting && CLIPS[clipName(p.gesture)] ? p.gesture : p.speaking ? BODY.talk : BODY.listen;
    return { speed: 0, yaw: Math.atan2(ctx.dx, ctx.dz), clip: moving(p, words), speaking: !!p.speaking };
  }
  if (p.greet) { // the one who meets you as you arrive: walks up, waves, tells you the news of the day, then goes back to work
    const g = p.greet, yaw = Math.atan2(ctx.dx, ctx.dz), now = performance.now(); g.t += dt; p.state = 'greet';
    if (!g.said && ctx.dist > 2.4 && g.t < 20) return { speed: Math.min(2.2, Math.max(0.5, motions.stride * (a.fig?.R.L || 0.8))), yaw, clip: moving(p, BODY.walk) };
    if (!g.said) { g.said = true; g.until = now + 90000; if (g.ask) { quest.from = p; quest.to = g.to; quest.ask = g.ask; showQuest(); save(); } sayOut(p, g.line).then(() => { g.until = performance.now() + 700; }); } // the welcome, the news and the errand, a sentence at a time
    if (now < g.until && !talk.open) return { speed: 0, yaw, clip: moving(p, p.speaking ? BODY.talk : CLIPS[clipName(WAVE)] ? WAVE : BODY.listen), speaking: !!p.speaking };
    p.greet = null; p.reroute = true;
  }
  const night = asleep(p);
  if (night) { if (p.entry) { p.entry = null; p.coming = null; p.reroute = true; paint(); } } // bedtime: home
  else if (p.coming && (!p.entry || clock.hour >= p.entry.until)) begin(p, p.coming); // the next thing, decided a little ahead
  else if (!p.coming && (!p.entry || clock.hour >= p.entry.until - 0.35)) decide(p);
  const entry = p.entry; if (!night && !entry) { p.state = 'idle'; return { speed: 0, clip: moving(p, BODY.stand) }; } // just up, making up their mind
  const to = spot(p, entry ? entry.place : 'home', entry); if (p.thing && p.thing.entry !== entry) propFor(p, a, null, 0); // moving on: what they were working at is cleared away
  if (p.reroute) { p.reroute = false; p.walking = 0; p.way = route(zoneOf(a.y), to.zone).map(([x, z]) => ({ x: x + (p.i - 3) * 0.3, z })); } // somewhere new to be: work out the way there from where they are
  const next = p.way[0] || to, dx = next.x - a.x, dz = next.z - a.z, far = Math.hypot(dx, dz);
  const pace = Math.min(2.2, Math.max(0.5, motions.stride * (a.fig?.R.L || 0.8))); // metres a second for this body, so the feet do not slide
  if (p.way.length && far < 0.7) { p.way.shift(); p.walking = 0; return { speed: pace, yaw: a.yaw, clip: moving(p, BODY.walk) }; }
  if ((p.way.length || far > (p.state === 'walk' ? 0.3 : 0.9)) && p.walking < 40) { // on the way; after 40 s of not getting anywhere they do it where they stand
    p.state = 'walk'; p.walking += dt; let yaw = Math.atan2(dx, dz);
    if (a.blocked) { a.blocked = false; if (p.detour) p.side = -p.side; p.detour = { yaw: a.yaw + p.side * 1.25, t: 0.9 + Math.random() * 0.5 }; } // something in the way: go round it, the other way if that failed
    if (p.detour) { if ((p.detour.t -= dt) <= 0) p.detour = null; else yaw = p.detour.yaw; }
    return { speed: Math.abs(wrapA(yaw - a.yaw)) > 1.2 ? 0.01 : pace, yaw, clip: moving(p, BODY.walk) };
  }
  p.detour = null; p.way = []; p.state = night ? 'sleep' : 'act'; propFor(p, a, night ? null : entry, to.ry);
  if (night) return { speed: 0, yaw: to.ry, clip: moving(p, BODY.sleep) };
  const g = gossip.on; if (g?.ready && (g.a === p || g.b === p)) { const o = (g.a === p ? g.b : g.a).actor; if (o) return { speed: 0, yaw: Math.atan2(o.x - a.x, o.z - a.z), clip: moving(p, p.speaking ? BODY.talk : BODY.listen), speaking: !!p.speaking }; } // turned to a neighbour, mid-conversation
  return { speed: 0, yaw: to.ry, clip: moving(p, entry.action), speaking: !!p.speaking };
}

// ---- voices and conversation
const voice = { on: true, mine: localStorage.getItem(STORE + ':myvoice') ?? 'Rosie', overheard: localStorage.getItem(STORE + ':overheard') === '1', note: '', engine: null, tail: Promise.resolve() }, talk = { open: false, who: null, busy: false, fresh: 0, said: 0, logs: new Map() };
voice.engine = makeVoice((note) => { const m = /(\d+)%/.exec(note); gate.set('voice', m ? m[0] : 'starting', m ? +m[1] / 100 : 0.99); });
const heard = (p) => (seconds) => { for (const o of people) o.speaking = o === p; p.gestureUntil = Math.max(p.gestureUntil || 0, performance.now() + seconds * 1000 + 600); };
async function speak(p, text, volume = 1) { // never two voices at once: a line outside a conversation waits for the one before it, and is dropped if you have started talking to someone
  if (!voice.on) return;
  const before = voice.tail; let free; voice.tail = new Promise((r) => { free = r; }); await before; if (talk.open) { free(); return; }
  try { await voice.engine.say(text, { voice: p.voice, speed: p.rate, pitch: p.pitch, volume, onStart: heard(p) }); }
  catch (e) { voice.note = `No voice: ${e.message}`; status(); }
  free(); if (p.speaking) p.speaking = false;
}
// ---- your part in it: someone always has word for you to carry to a neighbour. Delivering it is a conversation like any other, and the one you told gives you the next.
const quest = { from: null, to: null, ask: '', done: 0, asking: false };
function showQuest() { const n = $('lifeErrand'); n.hidden = !quest.ask && !quest.done; n.replaceChildren(el('b', null, 'Errand'), quest.ask ? ` find ${quest.to.name}` : ' none for now', ...(quest.done ? [el('i', null, ` · ${quest.done} carried`)] : []), ...(quest.ask ? [el('small', null, `${quest.from.name}: “${quest.ask}”`)] : [])); }
/** Have this islander think of word for you to carry. Returns the spoken request, or '' if there is none. */
async function askErrand(p) {
  if (quest.asking || quest.ask || !p.entry) return ''; quest.asking = true; let ask = '';
  const others = people.filter((o) => o !== p && o !== quest.from && o.entry && !asleep(o)), late = eventOn() ? [] : others.filter((o) => needOf(o) && !needOf(o).by), to = late[Math.floor(Math.random() * late.length)] || others[Math.floor(Math.random() * others.length)]; // first to whoever has not started on their job for today
  const n = to && !eventOn() ? needOf(to) : null, about = n ? `that ${n.thing} must be ready before ${today.event.title} at ${hhmm(today.event.hour)}, and to start on it now` : '';
  try { if (to) ask = await thinker().errand(p, to, { about, doing: `${p.entry.action} at ${PLACES[p.entry.place].label}`, theirs: `${to.entry.action} at ${PLACES[to.entry.place].label}`, today: eventLine(), seed: hash(`${p.id}/${to.id}/${Math.random()}`) }); if (ask.indexOf('Could you find') > 0) ask = ask.slice(ask.indexOf('Could you find')); } catch (e) { console.warn(e); } // no preamble
  quest.asking = false; if (ask && !quest.ask) { quest.from = p; quest.to = to; quest.ask = ask; showQuest(); save(); return ask; } return '';
}
// ---- villagers talk to each other: when two are at work side by side and you are near enough to hear, the model writes them a short exchange and they turn to one another and say it
const gossip = { on: null, next: 0, log: [] }, wait = (ms) => new Promise((r) => setTimeout(r, ms));
function mingle(now) {
  if (gossip.on || talk.open || now < gossip.next || people.some((o) => o.greet && (o.near ?? 99) < 14)) return;
  const free = people.filter((p) => p.actor && p.state === 'act' && p.entry && (p.near ?? 99) < 22 && now > (p.chatted || 0));
  for (const a of free) for (const b of free) if (a.i < b.i && Math.abs(a.actor.y - b.actor.y) < 1.5 && Math.hypot(a.actor.x - b.actor.x, a.actor.z - b.actor.z) < 4.2) return void chatter(Math.random() < 0.5 ? a : b, a, b);
}
/** What the one who speaks first brings up: always something about the work in front of them, the day's event, a neighbour, or you. Some have a consequence once the talk is over. */
function opener(a, b) {
  const others = people.filter((o) => o !== a && o !== b && o.entry && o.state !== 'sleep'), c = others[Math.floor(Math.random() * others.length)], ev = today.event, away = Object.keys(PLACES).filter((id) => id !== 'home' && id !== a.entry.place);
  const kinds = [
    { about: `${b.name}'s work`, say: `Ask ${b.name} something about what they are doing: ${b.entry.action}.` },
    { about: `${a.name}'s work`, say: `Grumble or boast a little about your own work: ${a.entry.action}.` },
    { about: 'lending a hand', say: `Offer ${b.name} a hand with what they are doing: ${b.entry.action}.`, then: () => join(a, b) },
    { about: 'asking for help', say: `Ask ${b.name} to stop and help you with your work: ${a.entry.action}.`, then: () => join(b, a) },
    { about: 'fetching something', say: `Ask ${b.name} to fetch you something you need for your work (${a.entry.action}) from ${PLACES[away[0]].label}.`, then: () => fetch(b, a, away[0]) },
  ];
  if (ev && clock.hour < ev.hour) kinds.push({ about: ev.title, say: `Tell ${b.name} what you still have to get ready for ${ev.title} at ${hhmm(ev.hour)}, and ask what they are bringing.` });
  if (ev && eventOn()) kinds.push({ about: ev.title, say: `Say what you think of ${ev.title} now that it is happening around you.` }, { about: ev.title, say: `Tease ${b.name} about how they are taking part in ${ev.title}: ${b.entry.action}.` });
  if (ev && eventOn()) for (const n of ev.needs || []) { const o = who(n.who); if (o === a) continue; kinds.push(n.state === 'done' ? { about: n.thing, say: n.by === 'you' ? `Tell ${b.name} that ${n.thing} was only ready because the visitor went and got ${o.name} started.` : `Say something admiring to ${b.name} about ${n.thing}, which ${o === b ? 'they' : o.name} got ready for today.` } : { about: n.thing, say: `Grumble to ${b.name} that ${n.thing} was not ready for ${ev.title}: that was ${o === b ? 'their own' : `${o.name}'s`} job.` }); }
  if (c) kinds.push({ about: c.name, say: `Tell ${b.name} what ${c.name} is up to right now (${c.entry.action} at ${PLACES[c.entry.place].label}) and what you make of it.` });
  if (a.memory?.length) kinds.push({ about: 'the visitor', say: `Tell ${b.name} about the visitor who has come ashore. ${a.memory.slice(-1)[0]}` });
  const fresh = kinds.filter((k) => k.about !== a.lastAbout && k.about !== b.lastAbout);
  return fresh[Math.floor(Math.random() * fresh.length)] || kinds[0];
}
/** After a talk: one stops what they were doing and does the other's work beside them. */
function join(helper, other) { if (helper.entry && other.entry) helper.coming = { place: other.entry.place, action: other.entry.action, thought: `Giving ${other.name} a hand, as I said I would.`, mood: 'happy', hours: 1, fromTalk: true }; helper.entry.until = clock.hour; }
/** After a talk: one goes off to fetch something for the other, then comes back to what they were doing. */
function fetch(runner, other, place) { if (!runner.entry) return; const back = { ...runner.entry }; runner.coming = { place, action: 'carries a basket', thought: `Fetching what ${other.name} asked for.`, mood: 'neutral', hours: 0.6, fromTalk: true, back }; runner.entry.until = clock.hour; }
async function chatter(first, x, y) {
  const a = first, b = first === x ? y : x, g = gossip.on = { a, b, ready: false }, ea = a.entry, eb = b.entry, still = () => gossip.on === g && !talk.open && a.entry === ea && b.entry === eb && a.state === 'act' && b.state === 'act';
  const said = [];
  try {
    const kind = opener(a, b), doing = (p) => `${p.entry.action} at ${PLACES[p.entry.place].label}${p.entry.prop ? `, with a ${p.entry.prop}` : ''}`, seed = hash(`${a.id}/${b.id}/${clock.day}/${Math.random()}`);
    const write = (n) => { const p = n % 2 ? b : a, o = n % 2 ? a : b; return thinker().aside(p, { to: o, doing: doing(p), theirs: doing(o), today: eventLine(), time: partOfDay(clock.hour), opener: kind.say, said: said.slice(), seed: seed + n * 7 }); }; // each line is written by its speaker, answering the last
    let next = write(0);
    const turns = 3 + (seed & 1); // three or four lines, then back to work
    for (let n = 0; n < turns; n++) {
      const p = n % 2 ? b : a, text = await next; if (!text || !still()) break;
      said.push({ who: p.name, text }); g.ready = true; if (n < turns - 1) next = write(n + 1); // the answer is written while this line is being said
      const volume = Math.max(0.12, Math.min(1, 1.15 - Math.min(a.near ?? 22, b.near ?? 22) / 18)); // quieter from further off
      await sayOut(p, text, volume, voice.overheard); await wait(300); // heard only if you have asked to hear them: otherwise a bubble and a moving mouth
    }
    gossip.log.push({ a: a.name, b: b.name, about: kind.about, said });
    if (said.length >= 2) {
      a.lastAbout = b.lastAbout = kind.about; a.history.push(`talked with ${b.name} about ${kind.about}`); b.history.push(`talked with ${a.name} about ${kind.about}`);
      a.overheard = `A little while ago you and ${b.name} talked about ${kind.about}; ${b.name} said: "${said[1].text}"`; b.overheard = `A little while ago you and ${a.name} talked about ${kind.about}; ${a.name} said: "${said[0].text}"`;
      if (kind.then && still() && !/\b(no|not now|can't|cannot|busy|later|too much)\b/i.test(said[1].text)) kind.then(); // unless they said no, what was agreed is done
    }
  } catch (e) { console.warn(e); }
  a.chatted = b.chatted = performance.now() + 75000; gossip.next = performance.now() + 25000 + Math.random() * 30000; if (gossip.on === g) gossip.on = null;
}
/** Say a line where it is said, a sentence at a time: the bubble over the speaker only ever holds the sentence being said. aloud false: no voice, only the bubble and a moving mouth. */
const brief = (t, n = 110) => (t.length > n ? t.slice(0, n).replace(/\s+\S*$/, '') + '…' : t);
async function sayOut(p, text, volume = 1, aloud = true) {
  for (const piece of String(text).match(/[^.!?…]+[.!?…]*/g) || [text]) {
    const t = piece.trim(); if (!t) continue; if (talk.open) break;
    p.bubble = { text: brief(t), until: performance.now() + 20000 };
    if (aloud && voice.on) await Promise.all([speak(p, t, volume), wait(900)]); else { p.speaking = p.silent = true; await wait(1100 + t.length * 55); p.speaking = p.silent = false; } // no sound: the mouth keeps its own rhythm
  }
  if (p.bubble) p.bubble.until = performance.now() + 600;
}
function setVoice(on) { voice.on = on; $('lifeVoice').checked = on; if (!on) voice.engine.stop(); } // voices are on at every start; the box mutes for this visit only
const nearest = () => { let best = null; for (const p of people) if (p.actor && (p.near ?? 99) < 3.2 && (!best || p.near < best.near)) best = p; return best; };
function line(who, text, cls) { const log = talk.logs.get(talk.who.id); log.push({ who, text }); const row = el('p', cls); row.append(el('b', null, who === 'you' ? 'You' : talk.who.name), document.createTextNode(' ' + text)); $('lifeTalkLog').append(row); $('lifeTalkLog').scrollTop = 1e6; return row; }
function openTalk(p) {
  talk.open = true; talk.who = p; talk.key = `${p.id}/${Date.now()}`; thinker().hold(true); // the model is this conversation's until it ends
  if (!talk.logs.has(p.id)) talk.logs.set(p.id, []); talk.fresh = 0; talk.said = 0; talk.ending = false; talk.busy = false; talk.limit = 5 + (Math.random() < 0.5 ? 1 : 0); talk.unlocking = true; document.exitPointerLock?.(); setTimeout(() => { talk.unlocking = false; }, 400); // the mouse is yours while you talk
  if (p.actor) T.walk.P.facing = Math.atan2(p.actor.x - T.walk.feet.x, p.actor.z - T.walk.feet.z); // you turn to them
  $('lifeTalk').classList.add('open'); document.body.classList.add('talking'); $('lifeTalkWho').textContent = `${p.name}, ${p.role}`; $('lifeTalkMood').textContent = ''; $('lifeTalkLog').textContent = ''; $('lifeTalkOptions').textContent = '';
  for (const h of talk.logs.get(p.id).slice(-6)) { const row = el('p', h.who === 'you' ? 'you' : ''); row.append(el('b', null, h.who === 'you' ? 'You' : p.name), document.createTextNode(' ' + h.text)); $('lifeTalkLog').append(row); }
  $('lifeTalkInput').value = ''; $('lifeTalkInput').focus(); voice.engine.unlock(); voice.engine.stop();
  if (quest.ask && quest.to === p) { // you have word for them: that is how this talk begins
    const from = quest.from, ask = quest.ask; quest.ask = ''; quest.done++; quest.told = p; showQuest();
    from.memory = [...(from.memory || []), `The visitor carried your message to ${p.name}.`].slice(-3); p.memory = [...(p.memory || []), `The visitor brought you word from ${from.name}.`].slice(-3); save();
    turn(/^Could you find \w+ and tell (him|her|them) /i.test(ask) ? `${from.name} sent me to tell you ${ask.replace(/^Could you find \w+ and tell (him|her|them) /i, '').replace(/\?\s*$/, '.')}` : `${from.name} sent me to find you. ${from.name} said: "${ask}"`).then(async () => { // once they have answered, they have word of their own for you to carry, said here in the conversation
      const got = nudge(p, 'you'); if (got && talk.open && talk.who === p) { $('lifeTalkLog').append(el('p', 'acts', `${p.name} will see to ${got.thing}, thanks to you`)); $('lifeTalkLog').scrollTop = 1e6; } // word delivered: they get on with their job for today
      const mine = await askErrand(p); await talk.speech; if (!mine || !talk.open || talk.who !== p) return;
      line('them', mine); talk.fresh++; if (voice.on) { const s = voice.engine.stream({ voice: p.voice, speed: p.rate, pitch: p.pitch, onStart: heard(p) }); s.push(mine); s.end().then(() => { if (p.speaking) p.speaking = false; }); }
    });
  } else turn(null); // they speak first, and offer you things to say
}
function closeTalk() {
  if (!talk.open) return; const p = talk.who; talk.open = false; thinker().hold(false); talk.closedAt = performance.now(); $('lifeTalk').classList.remove('open'); document.body.classList.remove('talking'); $('lifeTalkInput').blur(); T.renderer.domElement.focus?.();
  if (p?.then && !asleep(p)) { begin(p, { ...p.then, place: p.then.place || p.entry?.place || 'home', hours: 1.5, fromTalk: true }); p.heard = p.entry; } // what was said changes what they do: they go and do it now
  if (p && talk.said) { // they keep one sentence about this talk, for the next time you come by
    const lines = talk.logs.get(p.id).slice(-(talk.fresh + talk.said));
    thinker().recall(p, lines).then((note) => { if (note.length > 12) { p.memory = [...(p.memory || []), note].slice(-3); save(); } }).catch(() => {});
  }
  if (p) { p.then = null; p.gesture = null; p.mood = null; p.perform = null; }
  if (p && quest.told === p) quest.told = null;
}
const sayTo = (text) => { text = String(text).trim(); return text ? turn(text) : null; };
/** One turn: what you said (null when you have only just walked up) goes to the language model; back come their words, what their body does, what you might say next, and what they will go and do. */
async function turn(text) {
  const p = talk.who; if (talk.busy || talk.ending || !p) return;
  talk.busy = true; const id = talk.turnId = (talk.turnId || 0) + 1; $('lifeTalkInput').value = ''; $('lifeTalkOptions').textContent = ''; // the input is yours again as soon as they start to speak (below); a line sent then makes this turn the old one
  if (text != null) { const mine = el('p', 'you'); mine.append(el('b', null, 'You'), document.createTextNode(' ' + text)); $('lifeTalkLog').append(mine); talk.said++; }
  const waiting = el('p', 'wait', `${p.name} is thinking…`); $('lifeTalkLog').append(waiting); $('lifeTalkLog').scrollTop = 1e6;
  await talk.settled; if (id !== talk.turnId || talk.who !== p || !talk.open) { waiting.remove(); return; } // their line before this one may still be being written: it has to be in the record first
  const log = talk.logs.get(p.id), history = log.slice(); if (text != null) log.push({ who: 'you', text });
  let settle; talk.settled = new Promise((r) => { settle = r; }); const current = () => id === talk.turnId && talk.open && talk.who === p;
  let reply = null, said = false; const bye = text != null && /\b(bye|goodbye|farewell|see you|i must go|i have to go|i should go|take care|so long)\b/i.test(text);
  let row = null, real = null;
  // Your own line is said first, in your voice, while the model is already writing the answer; their voice follows when you have finished.
  const mine = text != null && voice.on && voice.mine ? voice.engine.say(text.replace(/["“”]/g, ''), { voice: voice.mine, speed: 1.05, onStart: (seconds) => { for (const o of people) o.speaking = false; const figs = [...(T.avatar.userData.figs || [])]; for (const f of figs) f.speaking = true; clearTimeout(talk.lips); talk.lips = setTimeout(() => { for (const f of figs) f.speaking = null; }, seconds * 1000); } }).catch(() => {}) : Promise.resolve();
  const ready = mine.then(() => { real = voice.on && talk.open && talk.who === p ? voice.engine.stream({ voice: p.voice, speed: p.rate, pitch: p.pitch, onStart: heard(p) }) : null; });
  const spoken = voice.on ? { push: (t) => ready.then(() => real?.push(t)), end: () => ready.then(() => real?.end()) } : null;
  const onSentence = (piece) => { // each sentence is shown and sent to the voice as soon as the model has written it
    said = true; waiting.textContent = '…'; if (current()) talk.busy = false; // they have started speaking: you may answer, or cut in
    if (talk.who === p && talk.open) { if (!row) { row = el('p'); row.append(el('b', null, p.name), document.createTextNode('')); $('lifeTalkLog').insertBefore(row, waiting); } row.lastChild.textContent += ' ' + piece; $('lifeTalkLog').scrollTop = 1e6; }
    spoken?.push(piece);
  };
  const onSay = (say) => { settle(); waiting.textContent = current() ? 'Thinking of what you might say…' : ''; talk.logs.get(p.id).push({ who: 'them', text: say }); talk.fresh++; talk.speech = spoken ? spoken.end().then(() => { if (p.speaking) p.speaking = false; }) : Promise.resolve(); };
  for (let tries = 0; tries < 3 && !reply && !said; tries++) {
    try {
      reply = await thinker().chat(p, { key: talk.key, doing: p.state === 'sleep' || !p.entry ? 'You were asleep at home.' : `Right now you are at ${PLACES[p.entry.place].label}; what you are busy with: ${p.entry.action}.${p.overheard ? ' ' + p.overheard : ''}`,
        time: partOfDay(clock.hour), today: [eventLine(), outcome()].filter(Boolean).join(' '), neighbours: people.filter((o) => o !== p).map((o) => `${o.name} (${o.role})`).join(', '), memory: (p.memory || []).join(' '), lore: p.lore || '', own: own(p), stale: () => !current(), history, text, leave: bye, wrap: !bye && text != null && talk.said >= talk.limit, busy: p.entry?.action || '', onSentence, onSay });
    } catch (e) { console.warn(e); }
  }
  settle(); waiting.remove(); if (!current()) return; // you have already said something else, or left: nothing more of this turn is shown
  talk.busy = false; mind.lastTurn = reply;
  if (!reply) { if (!said) $('lifeTalkLog').append(el('p', 'wait', `${p.name} did not answer (the language model failed). Try again.`)); return; } // no stand-in words: a line is the model's or it is not said
  if (reply.does) { wantMotion(reply.does, { first: true }); p.gesture = reply.does; p.gestureUntil = Math.max(p.gestureUntil || 0, performance.now() + 5000); } // their reaction is animated now, from the words the model just chose
  p.mood = reply.mood;
  if (text != null && needOf(p) && /\b(ready|prepar\w*|get on with|hurry|start\w*|job|finish\w*|see(ing)? to)\b/i.test(text)) { const got = nudge(p, 'you'); if (got) { reply.then = null; $('lifeTalkLog').append(el('p', 'acts', `${p.name} will see to ${got.thing}, thanks to you`)); } } // you reminded them of their job for today
  if (reply.then) { // you asked for something: they do it. Here and now if it can be done on the spot, with the change of movement shown; otherwise the talk ends and they set off
    p.then = reply.then; const here = !reply.then.place || reply.then.place === p.entry?.place, words = reply.then.action;
    if (talk.who === p && talk.open) {
      const row = el('p', 'acts', here ? `${p.name} ${words} (making the movement…)` : `${p.name} sets off for ${PLACES[reply.then.place].label}: ${words}`); $('lifeTalkLog').append(row); $('lifeTalkLog').scrollTop = 1e6;
      if (here) { p.perform = words; wantMotion(words, { first: true }); const seen = setInterval(() => { if (CLIPS[clipName(words)]) { row.textContent = `▶ ${p.name} ${words}`; clearInterval(seen); } else if (p.perform !== words) clearInterval(seen); }, 300); }
      else reply.over = true;
    }
  }
  if (talk.who !== p || !talk.open) return;
  if (reply.over) { talk.ending = true; $('lifeTalkOptions').textContent = ''; await talk.speech; await wait(900); if (talk.open && talk.who === p) closeTalk(); return; } // a conversation ends: they said goodbye, or had to get back to work
  $('lifeTalkLog').append(el('p', 'does', `${p.name} feels ${reply.mood}${reply.does ? ` · ${reply.does}` : ''}`)); if (reply.then) $('lifeTalkLog').append(el('p', 'does', `afterwards: ${reply.then.action} ${reply.then.place ? `at ${PLACES[reply.then.place].label}` : 'right here'}`)); $('lifeTalkLog').scrollTop = 1e6;
  $('lifeTalkMood').textContent = reply.mood === 'neutral' ? '' : reply.mood;
  const due = needOf(p) && !eventOn() ? needOf(p) : null, offered = reply.options.slice(0, talk.said >= 1 || due ? 2 : 3); if (due) offered[1] = `Shouldn't you be seeing to ${due.thing}?`; if (talk.said >= 1) offered.push('Goodbye.'); // if their job for today is not started, one thing you can say is so // from your second line on, one of the answers is to take your leave
  offered.forEach((option, i) => { const b = el('button'); b.append(el('kbd', null, String(i + 1)), option); b.onclick = () => { turn(option); $('lifeTalkInput').focus(); }; $('lifeTalkOptions').append(b); }); // keys 1 to 3 pick one while the text field is empty
}

// ---- what you see: the panel, the names over heads, the night
const partOfDay = (h) => (h < 6 ? 'the middle of the night' : h < 9 ? 'early morning' : h < 12 ? 'late morning' : h < 14 ? 'midday' : h < 18 ? 'the afternoon' : h < 21 ? 'the evening' : 'night');
const hhmm = (h) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;
const labels = new Map(), opened = new Set();
const debug = { prompts: localStorage.getItem(STORE + ':prompts') === '1' }; // show the motion prompt each body is playing
function status() { $('lifeStatus').textContent = [voice.note, motions.note].filter(Boolean).join(' · '); }
function paint() {
  const list = $('lifePeople'); list.textContent = '';
  for (const p of people) {
    const card = el('details', 'person'); card.open = opened.has(p.id); card.ontoggle = () => (card.open ? opened.add(p.id) : opened.delete(p.id));
    const head = el('summary'), doing = p.state === 'sleep' ? 'asleep at home' : !p.entry ? 'deciding what to do…' : p.state === 'greet' ? (p.greet?.said ? 'welcoming you' : 'coming to meet you') : p.state === 'walk' ? `walking to ${PLACES[p.entry.place].label}` : `${p.entry.action} · ${PLACES[p.entry.place].label} · ${p.entry.mood || 'neutral'}`;
    head.append(el('b', null, p.name), el('span', 'role', p.role), el('span', 'doing', doing)); if (p.entry && p.state !== 'sleep') head.append(el('q', null, p.entry.thought));
    if (debug.prompts && p.prompt) head.append(el('code', 'prompt', `motion: ${p.prompt}`));
    card.append(head); const day = el('ol', 'plan');
    for (const e of p.log) { const li = el('li', e === p.entry ? 'now' : '', `${hhmm(e.hour)}  ${PLACES[e.place].label}: ${e.action}`); li.title = e.thought; day.append(li); }
    card.append(day, el('small', null, `Dream: ${p.dream}.`)); list.append(card);
  }
}
const _v = new THREE.Vector3(), _w = new THREE.Vector3();
function placeLabels() {
  const canvas = T.renderer.domElement, box = canvas.getBoundingClientRect();
  for (const p of people) {
    let tag = labels.get(p.id); if (!tag) { tag = el('div', 'nametag'); tag.append(el('b', null, p.name), el('span'), el('q'), el('code')); $('lifeTags').append(tag); labels.set(p.id, tag); }
    const a = p.actor; if (!a) { tag.style.display = 'none'; continue; }
    const withWho = gossip.on?.ready && (gossip.on.a === p ? gossip.on.b : gossip.on.b === p ? gossip.on.a : null);
    const doing = withWho ? `talking with ${withWho.name}` : p.state === 'sleep' ? 'asleep' : p.state === 'greet' ? (p.greet?.said ? 'welcoming you' : 'coming to meet you') : !p.entry ? 'deciding…' : p.state === 'walk' ? `→ ${PLACES[p.entry.place].label}` : p.entry.action; // what they are up to, in plain words
    const says = p.bubble && performance.now() < p.bubble.until ? p.bubble.text : ''; if (tag.children[1].textContent !== doing) tag.children[1].textContent = doing; if (tag.children[2].textContent !== says) tag.children[2].textContent = says;
    const code = tag.lastChild, text = debug.prompts ? p.prompt + (p.entry?.prop && p.state === 'act' ? `\nobject · ${p.entry.prop}` : '') : ''; if (code.textContent !== text) code.textContent = text;
    _v.set(a.x, a.y + (a.fig?.R.H || a.tall || 1.6) + 0.3, a.z).project(T.camera);
    tag.classList.toggle('wanted', !!quest.ask && quest.to === p); const far = T.camera.position.distanceTo(_w.set(a.x, a.y, a.z)) > 30 && !(quest.ask && quest.to === p); // far-off tags are clutter, unless it is who you are looking for
    const seen = !far && _v.z < 1 && Math.abs(_v.x) < 1.05 && Math.abs(_v.y) < 1.05; tag.style.display = seen ? '' : 'none';
    if (seen) tag.style.transform = `translate(-50%, -100%) translate(${box.left + (_v.x * 0.5 + 0.5) * box.width}px, ${box.top + (0.5 - _v.y * 0.5) * box.height}px)`;
  }
}

// ---- time
function adopt() { // the world is rebuilt whenever it is shown again: find the villagers' actors each time
  for (const p of people) { const a = T.actors.find((x) => x.def.kind === 'npc' && x.def.personName === p.name); if (a && a !== p.actor) { p.actor = a; p.reroute = true; a.script = (actor, dt, ctx) => script(p, actor, dt, ctx); } else if (!a) p.actor = null; }
}
let last = performance.now(), painted = 0;
function tick(now) {
  requestAnimationFrame(tick);
  const dt = Math.min(0.1, (now - last) / 1000); last = now; adopt(); if (!clock.started) return;
  const night = clock.hour >= DUSK || clock.hour < DAWN;
  if (people.some((p) => p.actor)) clock.hour += (dt * clock.speed * (night ? 8 : 1)) / HOUR;
  if (clock.hour >= 24) { clock.hour -= 24; tick.night = true; }
  if (tick.night && clock.hour >= DAWN) { tick.night = false; // dawn after a midnight, however fast time is running
    if (today.event) { today.past = `${today.event.title}. ${outcome().replace(/Not ready (yet|in time)/, 'Never ready')}`; // what tomorrow remembers of today, and what each of them remembers of their own part in it
      today.pastNeeds = (today.event.needs || []).map((n) => ({ ...n, title: today.event.title })); }
    clock.day++; for (const p of people) p.log = []; save(); paint(); planDay(); } // a new day, and a new thing to do together
  tick.was = clock.hour;
  const ev = today.event; // an hour ahead everyone's part in it is worked out, one after another; when it starts they all set off together
  if (ev && today.called !== clock.day && clock.hour >= ev.hour - 1.2 && clock.hour < ev.hour + 1.5) { today.called = clock.day; (async () => { for (const p of people) await decide(p, true); })(); }
  if (eventOn()) for (const p of people) if (p.joining && p.actor && !asleep(p)) { const e = p.joining; p.joining = null; begin(p, { ...e, event: true, hours: Math.max(0.5, ev.hour + 2 - clock.hour) }); }
  if (eventOn() !== tick.on) { tick.on = eventOn(); if (tick.on) for (const n of today.event.needs || []) { const o = who(n.who); if (n.state === 'doing' && o?.entry?.need === n.thing && clock.hour - o.entry.hour > 0.5) n.state = 'done'; } showToday(); centrepiece(tick.on); save(); if (tick.on) owe(); } // the hour has come: what is ready is ready
  const dark = clock.hour < 5 || clock.hour >= 22 ? 1 : clock.hour < 7 ? (7 - clock.hour) / 2 : clock.hour > 19.5 ? (clock.hour - 19.5) / 2.5 : 0;
  $('lifeNight').style.opacity = (dark * 0.55).toFixed(3); $('lifeClock').textContent = `Day ${clock.day} · ${hhmm(clock.hour)}`;
  for (const p of people) { // how far each is from you; walk up and they say what is on their mind, once
    const a = p.actor, f = T.walk.feet; p.near = a && T.walk.on && Math.abs(f.y - a.y) < 2 ? Math.hypot(f.x - a.x, f.z - a.z) : 99;
    // nobody speaks to you because you walk past: only when you talk to them (E), or to each other
  }
  const by = talk.open ? null : nearest(); if (by !== tick.by) { tick.by = by; $('lifeTalkHint').replaceChildren(...(by ? [el('kbd', null, 'E'), `Talk to ${by.name}`] : [])); $('lifeTalkHint').hidden = !by; }
  if (talk.open && (talk.who.near ?? 99) > 5) closeTalk(); // walked away
  for (const p of people) if (p.greet && (asleep(p) || now - p.greet.at > 60000 || (!p.greet.said && p.near > 14))) { p.greet = null; p.reroute = true; } // you walked off, or it has gone on long enough: back to work
  if (eventOn() && !talk.open) for (const n of today.event.needs || []) { const o = who(n.who); if (n.thanks && !n.thanked && !o.greet && !asleep(o) && (o.near ?? 99) < 12 && !people.some((x) => x.greet)) { n.thanked = true; o.greet = { line: n.thanks, t: 0, said: false, at: now }; save(); } } // they come over to say it
  mingle(now); placeLabels(); if (now - painted > 1000) { painted = now; paint(); }
}

// ---- the gate: nothing starts until the three models are in, the days are written and their motions made
const gate = {
  set(key, text, fraction) { const row = $('gate-' + key); if (!row) return; row.querySelector('i').textContent = text; row.querySelector('progress').value = Math.max(0, Math.min(1, fraction ?? 0)); row.classList.toggle('done', fraction >= 1); },
  count() { if (!clock.started) this.set('moves', motions.asked.size ? `${motions.made + motions.failed} of ${motions.asked.size}` : 'waiting', motions.asked.size ? Math.min(0.99, (motions.made + motions.failed) / motions.asked.size) : 0); },
  fail(e) { console.error(e); $('lifeGateError').textContent = String(e?.message || e); $('lifeGateError').hidden = false; $('lifeGateRetry').hidden = false; },
};
async function prepare() {
  if (!hasWebGPU()) throw new Error('This browser has no WebGPU, which the language model needs. Try a recent Chrome, Edge or Safari on a computer.');
  $('gateModel').textContent = modelName();
  for (const [words, o] of [[BODY.stand], [BODY.walk], [BODY.talk], [BODY.listen], [BODY.sleep, { loop: false, seconds: 5 }]]) wantMotion(words, o);
  const voiceIn = voice.engine.load().then(() => gate.set('voice', 'ready', 1));
  await thinker().load(); gate.set('mind', 'ready', 1); localStorage.setItem(STORE + ':model2', mind.model);
  let saved = null; try { saved = JSON.parse(localStorage.getItem(STORE) || 'null'); } catch (e) { /* unreadable: write new days */ }
  if (saved && saved.model === mind.model) { clock.day = saved.day || 1; for (const p of people) { p.history = saved.people?.[p.id]?.history || []; p.memory = saved.people?.[p.id]?.memory || []; p.lore = saved.people?.[p.id]?.lore || ''; } } // the day count and what each did last carry over
  gate.set('day', 'planning', 0.05);
  try { await thinker().warm(); } catch (e) { console.warn(e); } // every answer format read once now, not as a freeze in the middle of the day
  if (saved?.model === mind.model && saved.event?.day === clock.day && PLACES[saved.event.place]) { today.event = saved.event; today.past = saved.past || ''; today.pastNeeds = saved.pastNeeds || []; } else { if (saved?.model === mind.model) { today.past = saved.past || ''; today.pastNeeds = saved.pastNeeds || []; } await planDay(); } // what the village does today
  showToday(); wantMotion(WAVE, { loop: false, seconds: 4 });
  for (const [i, p] of people.entries()) { gate.set('day', `${i} of ${people.length} villagers`, 0.1 + 0.8 * i / people.length); await decide(p); if (p.coming) begin(p, p.coming); } // everyone's morning, so that you walk into a village already at work
  adopt(); const f = T.walk.feet, host = people.filter((p) => p.actor && p.entry).sort((a, b) => Math.hypot(a.actor.x - f.x, a.actor.z - f.z) - Math.hypot(b.actor.x - f.x, b.actor.z - f.z))[0] || people[0];
  if (today.event) try { today.greeter = { p: host, line: await thinker().hail(host, [eventLine(), today.past ? `Yesterday: ${today.past}` : ''].filter(Boolean).join(' ')) }; } catch (e) { console.warn(e); }
  const kept = saved?.model === mind.model && saved.quest; if (kept) { quest.done = kept.done || 0; const from = people.find((p) => p.id === kept.from), to = people.find((p) => p.id === kept.to); if (from && to && kept.ask) { quest.from = from; quest.to = to; quest.ask = kept.ask; } showQuest(); } // the errand you were on is still yours
  if (today.greeter && !quest.ask) { const g = today.greeter, ask = await askErrand(g.p); if (ask) { g.ask = ask; g.to = quest.to; quest.ask = ''; quest.from = quest.to = null; showQuest(); } } // the one who meets you also has word for you to carry
  await Promise.all(people.map((p) => p.entry?.propping)); gate.set('day', 'ready', 1);
  await voiceIn; await settled(); if (motions.error) throw new Error(`The motion model did not load: ${motions.error.message}`);
  for (const words of Object.values(BODY)) if (!CLIPS[clipName(words)]) throw new Error(`The motion model could not animate “${words}”.`);
  gate.set('moves', `${motions.made} made`, 1);
  $('lifeGateGo').hidden = false; $('lifeGateGo').focus();
}
/** The lowest ground at a spot that belongs to a zone (so not a roof over it), or null. */
const caster = new THREE.Raycaster(), DOWN = new THREE.Vector3(0, -1, 0);
function groundAt(x, z, ok, top = false) { caster.set(_v.set(x, 60, z), DOWN); caster.far = 80; let y = null; for (const h of caster.intersectObjects(T.walk.solids, false)) if (h.object.visible && ok(h.point.y) && (y == null || !top)) y = h.point.y; return y; }
/** Put everyone where their morning has them, already at work, and send one to meet you. */
function arrive() {
  adopt(); const f = T.walk.feet, g = today.greeter;
  for (const p of people) {
    const a = p.actor; if (!a || !p.entry || p === g?.p) continue;
    const to = spot(p, p.entry.place, p.entry), y = groundAt(to.x, to.z, (h) => zoneOf(h) === to.zone, to.zone === 'dock'); // on the planks, not the seabed under them if (y == null) continue;
    a.x = to.x; a.z = to.z; a.y = y; a.yaw = to.ry; p.reroute = true;
  }
  if (g?.p.actor && g.line) {
    const a = g.p.actor, dir = T.camera.getWorldDirection(new THREE.Vector3()), base = Math.atan2(dir.x, dir.z);
    for (const turn of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.4, -2.4, Math.PI]) { // a few steps ahead of you, where there is ground to stand on
      const x = f.x + Math.sin(base + turn) * 5, z = f.z + Math.cos(base + turn) * 5, y = groundAt(x, z, (h) => Math.abs(h - f.y) < 0.5);
      if (y != null) { a.x = x; a.z = z; a.y = y; a.yaw = base + turn + Math.PI; break; }
    }
    g.p.greet = { line: (g.line.match(/[^.!?…]+[.!?…]*/g) || [g.line]).slice(0, 2).join('').trim() + (g.ask ? ` ${g.ask}` : ''), ask: g.ask, to: g.to, t: 0, said: false, at: performance.now() };
  }
}
/** Once you are in, each islander is given a few particulars of their own life, one after another in the background; they are kept from then on. */
async function fillLore() { for (const p of people) if (!p.lore) { try { p.lore = await thinker().lore(p, people.filter((o) => o !== p).map((o) => `${o.name} (${o.role})`).join(', ')); save(); } catch (e) { console.warn(e); } } }
$('lifeGateGo').onclick = () => { voice.engine.unlock(); arrive(); clock.started = true; PACE.playing = true; today.laidSig = null; showToday(); $('lifeGate').remove(); paint(); status(); setTimeout(fillLore, 4000); }; // the click is also what lets the browser play sound
$('lifeGateRetry').onclick = () => location.reload();

$('lifeModel').append(...Object.entries(MODELS).map(([id, label]) => { const o = el('option', null, label); o.value = id; return o; })); if (!MODELS[mind.model]) { const o = el('option', null, mind.model); o.value = mind.model; $('lifeModel').append(o); } $('lifeModel').value = mind.model;
$('lifeModel').onchange = () => { localStorage.setItem(STORE + ':model2', $('lifeModel').value); const u = new URL(location.href); u.searchParams.delete('model'); u.hash = ''; location.replace(u.href); }; // another model means another wait at the gate
$('lifeWrite').onclick = () => { for (const p of people) { p.coming = null; if (p.entry) p.entry.until = clock.hour; } }; // everyone makes up their mind afresh, now
for (const b of document.querySelectorAll('#lifeSpeed button')) b.onclick = () => { clock.speed = +b.dataset.speed; for (const o of document.querySelectorAll('#lifeSpeed button')) o.classList.toggle('on', o === b); };
// Walk among them, or watch the whole island from above (texgen's own orbit camera).
$('lifeView').onclick = () => { const above = T.walk.on; T.setWalk(!above); if (above) { T.camera.position.set(6, 36, 54); T.controls.target.set(0, 2, 8); T.controls.update(); } $('lifeView').textContent = above ? 'Walk around again' : 'Watch from above'; };
for (const [button, pane] of [['lifePeopleToggle', 'lifePeoplePane'], ['lifeSettingsToggle', 'lifeSettings']]) $(button).onclick = () => { const open = $(pane).hidden; for (const [b, q] of [['lifePeopleToggle', 'lifePeoplePane'], ['lifeSettingsToggle', 'lifeSettings']]) { $(q).hidden = !(open && q === pane); $(b).setAttribute('aria-expanded', String(open && q === pane)); } }; // one pane at a time, so the corner stays small
$('lifeVoice').checked = voice.on; $('lifeVoice').onchange = () => setVoice($('lifeVoice').checked);
$('lifeMyVoice').value = voice.mine; $('lifeMyVoice').onchange = () => { voice.mine = $('lifeMyVoice').value; localStorage.setItem(STORE + ':myvoice', voice.mine); if (voice.mine) { voice.engine.unlock(); voice.engine.say('This is how I sound.', { voice: voice.mine, speed: 1.05 }).catch(() => {}); } };
$('lifeOverheard').checked = voice.overheard; $('lifeOverheard').onchange = () => { voice.overheard = $('lifeOverheard').checked; localStorage.setItem(STORE + ':overheard', voice.overheard ? '1' : '0'); };
$('lifePrompts').checked = debug.prompts; document.body.classList.toggle('show-prompts', debug.prompts); $('lifePrompts').onchange = () => { debug.prompts = $('lifePrompts').checked; document.body.classList.toggle('show-prompts', debug.prompts); localStorage.setItem(STORE + ':prompts', debug.prompts ? '1' : '0'); paint(); };
addEventListener('keydown', (e) => { // E (or Enter) beside someone starts a conversation; away from people E is still texgen's own action key
  if ((e.code !== 'KeyE' && e.key !== 'Enter') || e.repeat || !clock.started || talk.open || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '') || (e.key === 'Enter' && document.activeElement?.tagName === 'BUTTON') || document.querySelector('dialog[open]')) return; // a button you clicked earlier must not swallow E; Enter on a focused button still presses that button
  const p = nearest(); if (p) { e.preventDefault(); e.stopImmediatePropagation(); openTalk(p); }
}, true);
$('lifeTalkHint').onclick = () => { const p = nearest(); if (p) openTalk(p); };
for (const type of ['keydown', 'keyup', 'keypress']) $('lifeTalkInput').addEventListener(type, (e) => { // typing must not walk the player about
  e.stopPropagation(); if (type !== 'keydown') return;
  if (e.key === 'Enter') sayTo($('lifeTalkInput').value);
  else if (/^[1-3]$/.test(e.key) && !$('lifeTalkInput').value) { const b = $('lifeTalkOptions').children[+e.key - 1]; if (b) { e.preventDefault(); b.click(); } } // a number picks an offered answer, unless you are typing
});
T.walk.free = true; // the mouse is never captured here: you drag to look, and can click anything on the page at any time
T.walk.quiet = () => talk.open || performance.now() < (talk.closedAt || 0) + 600; // texgen opens its menu when the pointer lock is lost (which is what Esc does first in a browser): not while a conversation has the screen
document.addEventListener('pointerlockchange', () => { if (talk.open && !talk.unlocking && !document.pointerLockElement) closeTalk(); }); // Esc with the pointer locked never reaches the page as a key: losing the lock is the signal
addEventListener('keydown', (e) => { // Esc in a conversation leaves the conversation and does nothing else (outside one it is still texgen's menu key). Caught first, wherever the focus is.
  if (e.key !== 'Escape' || !talk.open) return; e.preventDefault(); e.stopImmediatePropagation(); closeTalk();
}, true);
$('lifeTalkClose').onclick = closeTalk; $('lifeTalkSend').onclick = () => { sayTo($('lifeTalkInput').value); $('lifeTalkInput').focus(); };
// While you talk, the camera leaves its place behind you for a shot over your shoulder that puts their face above the conversation band; it eases back when you leave.
{ const shot = { k: 0, who: null, turn: 0.5, checked: 0, pos: new THREE.Vector3(), look: new THREE.Vector3() }, p0 = new THREE.Vector3(), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), head = new THREE.Vector3(), eye = new THREE.Vector3(), dir = new THREE.Vector3();
  // The shot is built around THEM, not around you: the camera stands a few steps from the islander, a little to one side of the line between you, at their eye level, so their face and body fill the picture above the conversation band. Of several places to stand it takes the first with nothing in the way: no wall, no roof, and not your own back.
  const place = (a, me, turn, far, tall) => { const ux = (me.x - a.x) / far, uz = (me.z - a.z) / far, c = Math.cos(turn), s = Math.sin(turn), D = Math.max(2.3, tall * 1.75); eye.set(a.x + (ux * c + uz * s) * D, a.y + tall * 0.92, a.z + (uz * c - ux * s) * D); return eye; };
  const clear = (a, me, tall) => { head.set(a.x, a.y + tall * 0.85, a.z); dir.subVectors(eye, head); const d = dir.length(); dir.multiplyScalar(1 / d); caster.set(head, dir); caster.far = d; if (caster.intersectObjects(T.scene.children, true).some((h) => h.distance > 0.7 && h.object.visible && h.object.parent?.visible !== false)) return false; // anything at all between their head and the camera: walls, props, floating things, other people
    const t = Math.max(0, Math.min(d, (me.x - head.x) * dir.x + (me.z - head.z) * dir.z)); return Math.hypot(head.x + dir.x * t - me.x, head.z + dir.z * t - me.z) > 0.75 || t > d - 0.2; }; // you are not standing in the line of sight
  T.walk.after = (camera, dt) => {
    for (const f of T.avatar.userData.figs || []) f.mouth = f.speaking && voice.on ? voice.engine.level() : null; // your own mouth follows your own voice
    const a = talk.open ? talk.who?.actor : null, me = T.avatar.position;
    if (a) { const far = Math.hypot(a.x - me.x, a.z - me.z) || 1, tall = a.fig?.R.H || a.tall || 1.6, now = performance.now();
      if (shot.who !== a || now - shot.checked > 700) { shot.checked = now; const keep = shot.who === a ? [shot.turn] : []; shot.who = a; // look again now and then: people and you move
        for (const turn of [...keep, 0.5, -0.5, 0.95, -0.95, 0.2, -0.2, 1.5, -1.5, 2.2, -2.2]) { place(a, me, turn, far, tall); if (clear(a, me, tall)) { shot.turn = turn; break; } } }
      shot.pos.copy(place(a, me, shot.turn, far, tall)); shot.look.set(a.x, a.y + tall * 0.56, a.z); } // aimed below the face, so the head sits in the upper part of the picture and the band covers only legs
    else shot.who = null;
    shot.k += ((a ? 1 : 0) - shot.k) * Math.min(1, dt * 4.5); if (shot.k < 0.004) { shot.k = 0; return; }
    p0.copy(camera.position); q0.copy(camera.quaternion); camera.position.copy(shot.pos); camera.lookAt(shot.look); q1.copy(camera.quaternion);
    const k = shot.k * shot.k * (3 - 2 * shot.k); camera.position.lerpVectors(p0, shot.pos, k); camera.quaternion.slerpQuaternions(q0, q1, k); camera.updateMatrixWorld();
  };
}
{ const keys = document.querySelector('#hud .keys'); if (keys) keys.textContent = keys.textContent.replace('E act', 'E talk / act').replace('Esc menu', 'Esc menu (in a conversation: leave)'); }
{ // speaking instead of typing, where the browser can listen (its own speech recognition, which may use an online service)
  const Hear = window.SpeechRecognition || window.webkitSpeechRecognition, mic = $('lifeTalkMic');
  if (!Hear) mic.hidden = true; else mic.onclick = () => { const r = new Hear(); r.lang = 'en-US'; r.interimResults = false; mic.classList.add('on'); r.onresult = (e) => sayTo(e.results[0][0].transcript); r.onend = r.onerror = () => mic.classList.remove('on'); r.start(); };
}
$('lifeReset').onclick = () => { localStorage.removeItem(STORE); location.reload(); };
requestAnimationFrame(tick);
prepare().catch((e) => gate.fail(e));
window.__village = { clock, people, nudge, outcome, news, quest, askErrand, gossip, chatter, today, planDay, arrive, motions, mind, voice, talk, gate, decide, buildProp, THREE, openTalk, closeTalk, sayTo, turn, setVoice, PLACES, BODY };
