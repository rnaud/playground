// Village life: the clock, who is where, and what their bodies do. It is a game, Festival eve (eve.js): the structure is
// written by hand, the words are generated. Everything a villager says, how they sound and how they move comes from a model running in this page:
//   planner.js   a small language model (in a worker) plans the village's day and speaks for them when you talk
//   voice.js     KittenTTS speaks every line
//   sprong.js    SprongMotion makes every motion from words, when a body needs it: each action, each reaction in a
//                conversation, and walking, standing, talking, sleeping
// This file is the plain part: it keeps the clock and walks people between places. You can go in once the world, the
// voice and the five motions every body needs are there; until the language model has loaded (and for anyone far from
// you or out of sight) an islander lives the plain day of their trade (day.js), with no model asked.
import * as THREE from 'three';
import { CLIPS } from '../texgen/anim.js';
import { sprongEngine, retarget, makeClip } from '../texgen/sprong.js';
import { PLACES, VILLAGERS, route, zoneOf, WORLD, island, setIsland, newSeed } from './coast.js';
import { MODELS, DEFAULT_MODEL, GATHER, PACE, STATS, pace, makePlanner, hasWebGPU, placeFor, performOf } from './planner.js';
import { tradeDay, tidyDayPlan, entryAt, propOf, HOME_AT } from './day.js';
import { makeVoice } from './voice.js';
import { buildProp, tidyProp } from './props.js';
import { makeTiers, TIER } from './population.js';
import { makeCrowd, CROWD_CLIPS } from './crowd.js';
import { whereAt, circleOf, TRADE_INFO } from './people.js';
import { makeBackstories, storyLore } from './backstory.js';
import { reverses, chip, verdictOf, EVE, SCENARIOS, scenarioFor, jobOf, evening, meet, rejoin, jobFor, OTHERS, newEvening, standing, isCold, attends, feuding, applyLine, deliverable, deliver, pickUp, judgeMessages, options as eveOptions, facts as eveFacts, scoreEvening, welcome } from './eve.js';

const $ = (id) => document.getElementById(id), T = window.__texgen, Q = new URLSearchParams(location.search);
if (T.state.asset === WORLD) setIsland(T.state.wseed); // the bigger island round the coast: its walk graph is how people get about
const DAWN = 6, DUSK = 22, HOUR = EVE.HOUR; // seconds of real time per village hour by day (the evening from 14:00 to dusk at 19:00 is about 17 minutes); the night goes by eight times faster. DUSK here is bedtime; the gathering is at EVE.DUSK
const STORE = 'village-life-v5', OLD_STORE = 'village-life-v4', wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const clock = { day: 1, hour: EVE.START, speed: 1, started: false };
// ---- the game: which evening this is (eve.js SCENARIOS) and how it stands (attitudes, favours asked, who is cold). ?eve=0 is the old open village, with the event and its jobs made up by the model.
const game = { on: Q.get('eve') !== '0', sc: null, st: null, card: false, judged: [], memory: null };
const people = VILLAGERS.map((v, i) => ({ ...v, i, gesture: null, gestureUntil: 0, then: null, log: [], coming: null, deciding: false, reroute: true, actor: null, entry: null, state: 'idle', walking: 0, detour: null, way: [], side: i % 2 ? 1 : -1, history: [], prompt: '' }));
// ---- the rest of the island (population.js): hundreds of people, most of them drawn as a crowd; the nearest few are full figures like the seven, in extras while they are
const extras = [], talkable = () => (extras.length ? people.concat(extras) : people);
const isle = { tiers: null, crowd: null, stories: null, seed: null, saved: {} }; // saved: what the island's people remember of you, by id (from the save)
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };

// ---- the language model: days and answers
const mind = { planner: null, busy: false, note: '', model: Q.get('model') || localStorage.getItem(STORE + ':model3') || DEFAULT_MODEL, log: [], state: 'loading', progress: 0 };
const modelName = () => MODELS[mind.model] || mind.model;
const thinker = () => (mind.planner ||= makePlanner({ model: mind.model, onStatus: (text, f) => { mind.progress = f; gate.set('mind', f < 1 ? `${Math.round(f * 100)}% · you can go in before it is done` : 'starting', Math.min(0.99, f)); showMind(); } }));
/** The small note in the corner while the language model is loading or planning the day, and the line in a conversation that is waiting for it. */
function showMind() {
  const pct = `${Math.round(mind.progress * 100)}%`, text = mind.state === 'loading' ? `Language model loading · ${pct}` : mind.state === 'planning' ? 'Language model: planning the day…' : mind.state === 'failed' ? 'The language model did not load' : '';
  const n = $('lifeMind'); if (n && n.textContent !== text) { n.textContent = text; n.hidden = !text; }
  for (const w of document.querySelectorAll('#lifeTalkLog p.wait.model')) { if (mind.planner?.ready) { w.classList.remove('model'); w.textContent = `${w.dataset.who} is thinking…`; } else w.textContent = `${w.dataset.who} will answer once the language model has loaded (${pct})…`; }
}
// ---- the one thing the whole village does today, invented by the language model each morning: it gives the day a shape you can see
const today = { event: null, planning: false, greeter: null };
// ---- each islander's day. Nobody near you and in sight costs the model nothing: they live the plain day of their trade (day.js tradeDay). Who is near and in sight, or talking with you, follows the day the model planned for everyone at dawn (planner.plan), from the end of what they are doing now, so coming into view changes nothing mid-task.
const days = { day: 0, trade: {}, plan: null, planning: false };
const tradeOf = (p) => { if (days.day !== clock.day) { days.day = clock.day; days.trade = {}; } return (days.trade[p.id] ||= tradeDay(p, clock.day)); };
const plannedFor = (p) => (days.plan?.day === clock.day ? days.plan.byId[p.id] || null : null);
/** Whether the model works for this islander now: you are talking with them, or they are within 20 m and on screen. */
const awake = (p) => (talk.open && talk.who === p) || ((p.near ?? 99) < 20 && !!p.seen);
/** What this islander does next, from their day: the step on now, or the one after it if the step on now is what they have just been doing. No model is asked. */
function nextUp(p) {
  const planned = awake(p) ? plannedFor(p) : null, list = planned || tradeOf(p), src = planned ? 'plan' : 'trade', h = clock.hour, keyOf = (i) => `${src}/${clock.day}/${list[i].from}`;
  let k = entryAt(list, h).index; if (p.entry?.key === keyOf(k) || (list[k + 1] && list[k + 1].from - h < 0.3)) k = Math.min(k + 1, list.length - 1);
  const e = list[k], until = list[k + 1]?.from ?? DUSK, entry = { place: h >= HOME_AT ? 'home' : e.place, action: e.action, thought: e.thought, mood: e.mood, prop: e.prop || '', hours: Math.max(0.5, until - h), key: keyOf(k), from: src };
  const job = today.event && h < today.event.hour - 0.4 ? (today.event.needs || []).find((x) => x.who === p.id && x.state !== 'done' && x.by && p.entry?.need !== x.thing) : null; // theirs to see to, and they have a reason to (it is the first, or someone has told them), and they are not at it
  if (job) Object.assign(entry, needEntry(p, job), { fromTalk: false });
  return entry;
}
const eventLine = () => { const e = today.event; return e ? `${e.title}, at ${PLACES[e.place].label} from ${hhmm(e.hour)}. ${e.what}` : ''; };
const eventOn = (lead = 0) => { const e = today.event; return !!e && clock.hour >= e.hour - lead && clock.hour < e.hour + 2; };
// What the event needs: each thing is one islander's job (state todo → doing → done). One gets seen to on its own; the others wait until somebody says something: you, with an errand or a word in passing. What was ready and what was not is what the gathering talks about, and what tomorrow remembers.
const who = (id) => people.find((p) => p.id === id) || extras.find((p) => p.id === id) || isle.tiers?.pop.byId.get(id), needOf = (p, states = ['todo']) => (today.event?.needs || []).find((n) => n.who === p.id && states.includes(n.state));
const needEntry = (p, n) => ({ prop: n.prop || undefined, place: placeFor(n.action, p) || today.event.place, action: n.action, thought: `I had better see to ${n.thing} for ${today.event.title}.`, mood: 'neutral', hours: 1.2, need: n.thing, fromTalk: true });
/** Somebody has told this islander to get on with it: they start as soon as they are free (at once, if they are not in a conversation). */
function nudge(p, by) { const n = needOf(p); if (!n || asleep(p) || eventOn()) return null; n.by = by; n.state = 'doing'; n.since = clock.hour; if (talk.open && talk.who === p) p.then = needEntry(p, n); else { p.coming = needEntry(p, n); if (p.entry) p.entry.until = clock.hour; } showToday(); save(); return n; }
function outcome() { const ns = today.event?.needs || []; if (!ns.length) return ''; const ready = ns.filter((n) => n.state === 'done'), not = ns.filter((n) => n.state !== 'done'), say = (n) => `${n.thing} (${who(n.who).name}'s job${n.by === 'you' ? ', got going by the visitor' : ''})`;
  return `${ready.length ? `Ready: ${ready.map(say).join('; ')}.` : 'Nothing is ready yet.'}${not.length ? ` ${eventOn() ? 'Not ready in time' : 'Not ready yet'}: ${not.map(say).join('; ')}.` : ''}`; }
/** Today's event and how its preparations stand, and what happened yesterday: what everyone on the island knows. */
/** Their own part in yesterday, which they have not forgotten. */
const own = (p) => { const n = (today.pastNeeds || []).find((x) => x.who === p.id), t = (today.event?.needs || []).find((x) => x.who === p.id);
  return [!n ? (today.past ? `Yesterday: ${today.past}` : '') : n.state !== 'done' ? `Yesterday ${n.thing} was your job, and you did not have it ready in time for ${n.title}. Everyone noticed. You are still sore about it and admit it when asked.` : n.by === 'you' ? `Yesterday you only had ${n.thing} ready for ${n.title} because the visitor came and told you to.` : `Yesterday you had ${n.thing} ready in good time for ${n.title}, and you are pleased about it.`,
    !t || !today.event ? '' : t.state === 'done' ? `Today ${t.thing} was your job for ${today.event.title}, and you have it ready.` : t.state === 'doing' ? `Today ${t.thing} is your job for ${today.event.title}, and you are getting on with it.` : `Today ${t.thing} is your job for ${today.event.title}, and you have not started on it.`].filter(Boolean).join(' '); };
const news = () => [eventLine(), outcome(), today.past ? `Yesterday: ${today.past}` : ''].filter(Boolean).join(' ');
function showToday() { const e = today.event, n = $('lifeToday'); n.hidden = !e; try { layOut(); } catch (err) { console.warn(err); } if (!e) return;
  if (game.on && game.st) return showEve(n, e);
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
    for (let k = 0; k < 40 && !at; k++) { const ang = P.ry + 0.9 + i * ((Math.PI * 2) / Math.max(3, e.needs.length)) + (k % 8) * 0.785, r = (dock ? 1.4 : e.needs.length > 3 ? 1.6 : 2.6) + Math.floor(k / 8) * 0.7, x = cx + Math.sin(ang) * r, z = cz + Math.cos(ang) * r, y = groundAt(x, z, on, dock); if (y != null && Math.abs(y - cy) < 0.5 && !used.some((u) => Math.hypot(u.x - x, u.z - z) < 1.3)) at = { x, y, z, ang }; }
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
  if (game.on) { startEvening(scenarioFor(clock.day)); save(); showToday(); return; } // the evening is written (eve.js): nothing to ask the model
  if (today.planning) return; today.planning = true; const before = today.event?.title || ''; today.event = null; showToday();
  for (let n = 0; n < 3 && !today.event; n++) try { today.event = { ...(await thinker().event({ day: clock.day, yesterday: before, seed: hash(`${clock.day}/${n}/${Math.random()}`) })), day: clock.day }; } catch (e) { console.warn(e); }
  if (today.event) today.event.prop = tidyProp(today.event.title) || await thinker().prop({ name: 'The village', role: 'everyone together', nature: 'festive' }, `gathers for ${today.event.title}: ${today.event.what}`, today.event.place).catch(() => null); // named by the title when it names something we can build
  if (today.event) { try { today.event.needs = (await thinker().needs(today.event)).map((n, i) => ({ ...n, state: 'todo', by: i === 0 ? 'self' : null })); } catch (e) { console.warn(e); today.event.needs = []; } } // the first is seen to without being asked
  for (const n of today.event?.needs || []) { const plain = (t) => tidyProp(t) || tidyProp(String(t).replace(/s\b/g, '')); try { n.prop = plain(n.thing) || plain(n.action) || await thinker().prop(who(n.who), `${n.action}, to get ${n.thing} ready`, today.event.place) || 'crate'; } catch (e) { console.warn(e); } } // named by the job's own words where they name something we can build // the thing each job makes: what they work at, and what stands at the gathering when it is ready
  today.planning = false; save(); showToday();
}
/** When the event starts, whoever only had their thing ready because of you thinks of what to say, and walks over to say it when you come by. */
async function owe() { for (const n of today.event?.needs || []) if (n.state === 'done' && n.by === 'you' && !n.thanks) { try { n.thanks = await thinker().thanks(who(n.who), n.thing, today.event.title); save(); } catch (e) { console.warn(e); } } }
/** Everyone's day, in one request to the model at dawn (and as soon as it has loaded on the first day). Until it is in, and for anyone it leaves out, the trade day stands. */
async function planPeople() {
  if (days.planning || days.plan?.day === clock.day) return; days.planning = true; const day = clock.day; mind.state = 'planning'; showMind();
  for (let n = 0; n < 2 && days.plan?.day !== day && day === clock.day; n++) {
    try { const out = await thinker().plan({ day, today: eventLine(), hour: today.event?.hour ?? null, place: today.event?.place ?? null, past: today.past || '', seed: hash(`${day}/${n}/${Math.random()}`) }), byId = tidyDayPlan(out.raw, VILLAGERS, day);
      mind.log.push({ plan: Object.keys(byId).length, seconds: +out.seconds.toFixed(1), tokens: out.tokens }); if (Object.keys(byId).length && day === clock.day) { days.plan = { day, byId }; save(); } }
    catch (e) { console.warn(e); mind.log.push({ plan: 0, error: String(e.message || e) }); }
  }
  days.planning = false; if (mind.state === 'planning') mind.state = ''; showMind(); paint();
}
/** The model's part of a new day: the event and its jobs, then everyone's day. */
async function modelDay() { if (!mind.planner?.ready) return; mind.state = 'planning'; showMind(); if (!(today.event && today.event.day === clock.day)) await planDay(); await planPeople(); }
// What is on someone's mind as the gathering starts, when the model's plan has not said.
const CHEER = [(e) => `${e.title} at last!`, (e) => `Everyone is here for ${e.title}.`, (e) => `What a day for ${e.title}.`, (e) => `I would not miss ${e.title} for anything.`, (e) => `Look at us all, here for ${e.title}.`, (e) => `This is what the whole day was for.`, (e) => `I hope ${e.title} goes on till dark.`];
/** Their part in today's event, worked out ahead of it and kept in p.joining until it starts: one of the things people do at a gathering (no two the same), and the thought the day plan gave them for that hour. */
function joinFor(p) {
  const ev = today.event, taken = people.map((o) => o.joining?.action), mine = GATHER.filter((w) => !taken.includes(w)), planned = plannedFor(p), step = planned && entryAt(planned, ev.hour).entry;
  const thought = step && !step.trade && step.from >= ev.hour - 0.5 && step.thought ? step.thought : CHEER[hash(p.id + clock.day) % CHEER.length](ev);
  p.joining = { place: ev.place, action: mine[hash(p.id + clock.day) % mine.length], thought, mood: 'happy', hours: 2, event: true };
}
/** Begin an activity now: it lasts the hours the model gave it. Its motion is asked for here, as they set off. */
function begin(p, e) {
  const was = p.entry?.need && (today.event?.needs || []).find((n) => n.thing === p.entry.need && n.who === p.id); if (was && was.state === 'doing' && clock.hour - p.entry.hour > 0.5) { was.state = 'done'; if (was.by === 'you') p.memory = [...(p.memory || []), `The visitor got you going on ${was.thing} for ${today.event.title}, and it was ready in time.`].slice(-3); } // what they were getting ready is ready
  const now = e.need && (today.event?.needs || []).find((n) => n.thing === e.need && n.who === p.id); if (now && now.state !== 'done') now.state = 'doing';
  p.entry = { ...e, hour: clock.hour, until: clock.hour + (e.hours || 1.5) }; p.coming = null; p.reroute = true; wantMotion(e.action); if (!e.event && !e.prop) p.entry.prop = propOf(e.action); // the thing they work at: the day's own, or the one the action's words name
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
// What is kept: the island's number, the clock, tonight's game, and per person only what changed (the seven: what they did and remember; anyone else on the island: what they remember of you, only if anything). Their backstories are in IndexedDB (backstory.js).
const save = () => { try {
  const gen = { ...isle.saved }; for (const p of extras) if (p.memory?.length) gen[p.id] = { memory: p.memory.slice(-3) };
  localStorage.setItem(STORE, JSON.stringify({ v: 5, isle: island()?.seed ?? null, eve: game.on ? game.st : null, hour: +clock.hour.toFixed(3), day: clock.day, model: mind.model, event: today.event, plan: days.plan, past: today.past || '', pastNeeds: today.pastNeeds || [], quest: quest.ask ? { from: quest.from.id, to: quest.to.id, ask: quest.ask, done: quest.done } : { done: quest.done }, people: Object.fromEntries(people.map((p) => [p.id, { history: p.history.slice(-5), memory: p.memory || [], lore: p.lore || '' }])), gen }));
} catch (e) { /* storage full or off */ } };

// ---- every motion is made from words: one clip per distinct description, shared by everyone who does it
const clipName = (words) => 'life:' + words, promptFor = (words) => `a person ${words}`; // the model was trained on plain descriptions of a person, so the words are phrased as one
const WAVE = 'waves hello with one raised hand';
const BODY = { walk: 'walks forward', stand: 'stands still', talk: 'talks while gesturing with both hands', listen: 'stands and nods', sleep: 'lies down on the ground' }; // what a body does between actions, in the motion model's words
const motions = { engine: null, queue: [], asked: new Set(), gave: new Set(), made: 0, failed: 0, busy: false, note: '', stride: 1, idle: null };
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
      } catch (e) { motions.failed++; motions.gave.add(words); console.warn('No motion for', words, e); }
    }
    motions.note = '';
  } catch (e) { motions.error = e; motions.queue.length = 0; }
  motions.busy = false; if (motions.idle) { motions.idle(); motions.idle = null; } status(); gate.count();
}
/** Once the five motions every body needs have been made (or could not be). */
const baseMade = () => new Promise((done) => { const look = () => (motions.error || Object.values(BODY).every((w) => CLIPS[clipName(w)] || motions.gave.has(w)) ? done() : setTimeout(look, 100)); look(); });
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
  else if (!p.entry || clock.hour >= p.entry.until) begin(p, p.coming || nextUp(p)); // what someone asked of them, else the next step of their day
  const entry = p.entry; if (!night && !entry) { p.state = 'idle'; return { speed: 0, clip: moving(p, BODY.stand) }; } // just up, making up their mind
  const to = spot(p, entry ? entry.place : 'home', entry); if (p.thing && p.thing.entry !== entry) propFor(p, a, null, 0); // moving on: what they were working at is cleared away
  if (p.reroute) { p.reroute = false; p.walking = 0; p.way = (island() ? route(a, to) : route(zoneOf(a.y), to.zone)).map(([x, z]) => ({ x: x + (p.i - 3) * 0.3, z })); } // somewhere new to be: work out the way there from where they are
  const next = p.way[0] || to, dx = next.x - a.x, dz = next.z - a.z, far = Math.hypot(dx, dz);
  const pace = Math.min(2.2, Math.max(0.5, motions.stride * (a.fig?.R.L || 0.8))); // metres a second for this body, so the feet do not slide
  if (p.way.length && far < 0.7) { p.way.shift(); p.walking = 0; return { speed: island() ? 0 : pace, yaw: a.yaw, clip: moving(p, BODY.walk) }; }
  if ((p.way.length || far > (p.state === 'walk' ? 0.3 : 0.9)) && p.walking < 40) { // on the way; after 40 s of not getting anywhere they do it where they stand
    p.state = 'walk'; p.walking += dt; let yaw = Math.atan2(dx, dz);
    if (a.blocked) { a.blocked = false; if (p.detour) p.side = -p.side; p.detour = { yaw: a.yaw + p.side * 1.25, t: 0.9 + Math.random() * 0.5 }; } // something in the way: go round it, the other way if that failed
    if (p.detour) { if ((p.detour.t -= dt) <= 0) p.detour = null; else yaw = p.detour.yaw; }
    const I = island(); if (I) { const go = Math.abs(wrapA(yaw - a.yaw)) > 1.2 ? 0 : Math.min(far, pace * dt); if (far > 1e-4 && go) { const nx = a.x + Math.sin(yaw) * go, nz = a.z + Math.cos(yaw) * go, ny = I.heightAt(nx, nz); if (Math.abs(ny - a.y) < 0.6) { a.x = nx; a.z = nz; a.y = ny; } else a.blocked = true; } return { speed: 0, yaw, clip: moving(p, BODY.walk) }; } // on the island the walk graph keeps them clear of walls, and the height grid is the ground: no rays cast
    return { speed: Math.abs(wrapA(yaw - a.yaw)) > 1.2 ? 0.01 : pace, yaw, clip: moving(p, BODY.walk) };
  }
  p.detour = null; p.way = []; p.state = night ? 'sleep' : 'act'; propFor(p, a, night ? null : entry, to.ry);
  if (night) return { speed: 0, yaw: to.ry, clip: moving(p, BODY.sleep) };
  const g = gossip.on; if (g?.ready && (g.a === p || g.b === p)) { const o = (g.a === p ? g.b : g.a).actor; if (o) return { speed: 0, yaw: Math.atan2(o.x - a.x, o.z - a.z), clip: moving(p, p.speaking ? BODY.talk : BODY.listen), speaking: !!p.speaking }; } // turned to a neighbour, mid-conversation
  return { speed: 0, yaw: to.ry, clip: moving(p, entry.action), speaking: !!p.speaking };
}

// ---- the island's other people, as full figures (population.js makes them so when you come near). Their day is their
// schedule (people.js): the figure stands exactly where it says, on the height grid, so the crowd copy and the figure never
// disagree. In a conversation they behave like the seven; afterwards they walk back into their day from where they stood.
const GEN_WORDS = { walk: BODY.walk, talk: BODY.talk, cheer: CROWD_CLIPS.cheer, play: 'skips along', stand: BODY.stand };
const festival = () => { const e = today.event; if (!e || !island()) return null; const P = PLACES[e.place]; return { key: `${clock.day}/${e.place}/${island().seed}`, place: e.place, centre: P.at, hour: e.hour, until: e.hour + 2.5 }; };
function genScript(p, a, dt, ctx) {
  let told;
  if (!clock.started) told = { speed: 0, clip: moving(p, BODY.stand) };
  else if (talk.open && talk.who === p) { const reacting = p.gesture && performance.now() < p.gestureUntil, words = p.perform && CLIPS[clipName(p.perform)] ? p.perform : reacting && CLIPS[clipName(p.gesture)] ? p.gesture : p.speaking ? BODY.talk : BODY.listen; p.state = 'talk'; told = { speed: 0, yaw: Math.atan2(ctx.dx, ctx.dz), clip: moving(p, words) }; }
  else {
    const w = whereAt(isle.tiers.pop, p, clock.day, clock.hour, isle.tiers.fest); a.x = w.x; a.y = w.y; a.z = w.z; p.w = w;
    const action = w.mode === 'work' ? w.entry.action : '', words = action ? action : GEN_WORDS[w.mode] || BODY.stand; if (action && !motions.asked.has(action)) wantMotion(action); // their work, made by the motion model the first time anyone near does it
    p.state = w.mode === 'walk' ? 'walk' : 'act'; p.doing = w.mode === 'walk' ? `→ ${placeName(w.entry.place)}` : w.mode === 'work' ? action : w.mode === 'cheer' ? `at ${today.event?.title || 'the gathering'}` : w.mode === 'talk' ? `chatting at ${placeName(w.entry.place)}` : w.mode === 'play' ? 'playing' : 'standing about';
    told = { speed: 0, yaw: w.yaw, clip: CLIPS[clipName(words)] ? moving(p, words) : moving(p, w.mode === 'work' ? CROWD_CLIPS.work : BODY.stand) };
  }
  told.speaking = !!p.speaking; told.mouth = p.silent || !voice.on || !p.speaking ? null : voice.engine.level(); told.emotion = talk.open && talk.who === p ? p.mood || 'neutral' : 'neutral';
  return told;
}
const placeName = (id) => (id === 'home' ? 'home' : PLACES[id]?.label || isle.tiers?.pop.placeById.get(id)?.label || id);
/** Someone on the island has become a full figure: they join the talkable people (extras) with what life.js keeps on each villager. */
function genFull(p, a) {
  Object.assign(p, { gen: true, i: 100 + p.idx, gesture: null, gestureUntil: 0, then: null, log: [], history: p.history || [], memory: p.memory || isle.saved[p.id]?.memory?.slice() || [], state: 'act', bubble: null, mood: null, perform: null, speaking: false });
  a.script = (actor, dt, ctx) => genScript(p, actor, dt, ctx); if (!extras.includes(p)) extras.push(p);
}
function genGone(p) { const i = extras.indexOf(p); if (i >= 0) extras.splice(i, 1); if (talk.open && talk.who === p) closeTalk(); if (p.memory?.length) isle.saved[p.id] = { memory: p.memory.slice(-3) }; }
/** One of the island's people comes into tonight's game the first time you talk to them: their facts come from their backstory (the model's words, or the code's), a job to help with if their trade suits one of tonight's. */
function meetGen(p) {
  if (!game.on || !game.st || game.sc.people[p.id]) return; const s = isle.stories.now(p), trade = p.trade && TRADE_INFO[p.trade], tw = trade ? trade.who.replace(/^an? /, '') : 'islander';
  const f = { start: (p.idx % 3) - 1 + (p.band === 'elder' ? 1 : 0), friend: null, want: s.want, grudge: { with: s.rival, why: s.grudge, feud: false }, secret: { text: new RegExp(`\\b${p.name}\\b`).test(s.secret) ? s.secret : `${p.name}: ${s.secret}`, opens: null },
    praise: trade ? `Nobody on this island ${trade.acts[0]} like you do.` : 'You know everyone on this island, I can tell.', door: trade ? { words: [[p.trade.slice(0, 4), tw.slice(0, 4), 'work'], ['best', 'finest', 'love', 'wonderful', 'admire', 'proud']] } : null,
    price: { kind: 'word', to: s.askTo, says: s.ask } };
  meet(game.st, game.sc, p.id, f, p.trade ? jobFor(game.sc, p.trade) : null); save();
}
/** A helper agreed: the owner's job is under way (or quicker, if it already was), and done half an hour on (finishJobs). Returns the line to show. */
function helpJob(o) {
  const j = jobOf(game.sc, o.id), n = j?.helps && today.event?.needs.find((x) => x.who === j.helps); if (!n) return ''; if (eventOn()) return 'Too late: the gathering has begun';
  if (n.state === 'done') return `${o.name} would have helped, but ${n.thing} is already ready`;
  const owner = who(n.who); if (n.state === 'todo') { n.state = 'doing'; n.by = 'you'; n.since = clock.hour; } else n.since = Math.min(n.since ?? clock.hour, clock.hour - EVE.JOB_HOURS); // two at it: done sooner
  n.helper = o.name; game.st.how[n.who] = `${o.name} the ${TRADE_INFO[o.trade]?.who.replace(/^an? /, '') || 'islander'} helped, because you asked`; game.st.news = `${o.name} is helping ${owner.name} with ${n.thing}.`; showToday(); save();
  return `${o.name} will help ${owner.name} get ${n.thing} ready`;
}

// ---- voices and conversation
const voice = { on: true, mine: localStorage.getItem(STORE + ':myvoice') ?? 'Rosie', overheard: localStorage.getItem(STORE + ':overheard') === '1', note: '', engine: null, tail: Promise.resolve() }, talk = { open: false, who: null, busy: false, fresh: 0, said: 0, logs: new Map() };
voice.engine = makeVoice((note) => { const m = /(\d+)%/.exec(note); gate.set('voice', m ? m[0] : 'starting', m ? +m[1] / 100 : 0.99); });
const heard = (p) => (seconds) => { for (const o of talkable()) o.speaking = o === p; p.gestureUntil = Math.max(p.gestureUntil || 0, performance.now() + seconds * 1000 + 600); };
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
  if (!mind.planner?.ready) return; const free = people.filter((p) => p.actor && p.state === 'act' && p.entry && awake(p) && now > (p.chatted || 0)); // only where you can see and hear it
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
  if (game.on && game.st) { const g = game.sc.people[a.id].grudge;
    if (isCold(game.st, a.id, clock.hour)) return { about: 'the visitor', say: `Tell ${b.name} how rude the visitor was to you just now, and that ${b.name} should not trust them.` }; // badmouthing you
    if (g.with === b.id) kinds.push(game.st.settled[a.id] ? { about: 'making up', say: `Tell ${b.name} you are glad the two of you have made it up.` } : { about: 'an old quarrel', say: `Have a dig at ${b.name} about this: ${g.why}.` }); }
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
const nearest = () => { let best = null; for (const p of talkable()) if (p.actor && (p.near ?? 99) < 3.2 && (!best || p.near < best.near)) best = p; return best; };
function line(who, text, cls) { const log = talk.logs.get(talk.who.id); log.push({ who, text }); const row = el('p', cls); row.append(el('b', null, who === 'you' ? 'You' : talk.who.name), document.createTextNode(' ' + text)); $('lifeTalkLog').append(row); $('lifeTalkLog').scrollTop = 1e6; return row; }
function openTalk(p) {
  if (game.on && game.st && isCold(game.st, p.id, clock.hour)) { p.bubble = { text: 'Not now. Not to you.', until: performance.now() + 4000 }; game.st.news = `${p.name} will not talk to you until ${hhmm(game.st.cold[p.id])}.`; showToday(); return; } // cold: they turn away
  if (game.card) return; if (p.gen) meetGen(p);
  talk.open = true; talk.who = p; talk.key = `${p.id}/${Date.now()}`; thinker().hold(true); // the model is this conversation's until it ends
  if (!talk.logs.has(p.id)) talk.logs.set(p.id, []); talk.fresh = 0; talk.said = 0; talk.ending = false; talk.busy = false; talk.limit = (game.on ? 8 : 5) + (Math.random() < 0.5 ? 1 : 0); talk.unlocking = true; document.exitPointerLock?.(); setTimeout(() => { talk.unlocking = false; }, 400); // the mouse is yours while you talk
  if (p.actor) T.walk.P.facing = Math.atan2(p.actor.x - T.walk.feet.x, p.actor.z - T.walk.feet.z); // you turn to them
  $('lifeTalk').classList.add('open'); document.body.classList.add('talking'); $('lifeTalkWho').textContent = `${p.name}, ${p.role}`; $('lifeTalkMood').textContent = ''; $('lifeTalkLog').textContent = ''; $('lifeTalkOptions').textContent = '';
  for (const h of talk.logs.get(p.id).slice(-6)) { const row = el('p', h.who === 'you' ? 'you' : ''); row.append(el('b', null, h.who === 'you' ? 'You' : p.name), document.createTextNode(' ' + h.text)); $('lifeTalkLog').append(row); }
  $('lifeTalkInput').value = ''; $('lifeTalkInput').focus(); voice.engine.unlock(); voice.engine.stop();
  const owed = game.on && game.st ? deliverable(game.st, game.sc, p.id) : null;
  if (owed) turn(owed.line, { tag: 'deliver', task: owed.task }); // something to hand over or tell them: that is how this talk begins
  else if (quest.ask && quest.to === p) { // you have word for them: that is how this talk begins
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
  if (p?.gen) { p.then = null; const w = whereAt(isle.tiers.pop, Object.assign(p, { detour: null }), clock.day, clock.hour, isle.tiers.fest), a = p.actor; if (a) p.detour = { day: clock.day, hour: clock.hour, entry: w.index, at: { x: a.x, y: a.y, z: a.z, node: island().nearestNode(a.x, a.y, a.z) } }; } // back into their day from where they stood
  if (p?.then && !p.gen && !asleep(p)) { begin(p, { ...p.then, place: p.then.place || p.entry?.place || 'home', hours: 1.5, fromTalk: true }); p.heard = p.entry; } // what was said changes what they do: they go and do it now
  if (p && talk.said) { // they keep one sentence about this talk, for the next time you come by
    const lines = talk.logs.get(p.id).slice(-(talk.fresh + talk.said));
    thinker().recall(p, lines).then((note) => { if (note.length > 12) { p.memory = [...(p.memory || []), note].slice(-3); save(); } }).catch(() => {});
  }
  if (p) { p.then = null; p.gesture = null; p.mood = null; p.perform = null; }
  if (p && quest.told === p) quest.told = null;
}
const sayTo = (text) => { text = String(text).trim(); return text ? turn(text) : null; };
/** One turn: what you said (null when you have only just walked up) goes to the language model; back come their words, what their body does, what you might say next, and what they will go and do. */
async function turn(text, pick = null) {
  const p = talk.who; if (talk.busy || talk.ending || !p) return;
  talk.busy = true; const id = talk.turnId = (talk.turnId || 0) + 1; $('lifeTalkInput').value = ''; $('lifeTalkOptions').textContent = ''; // the input is yours again as soon as they start to speak (below); a line sent then makes this turn the old one
  if (text != null) { const mine = el('p', 'you'); mine.append(el('b', null, 'You'), document.createTextNode(' ' + text)); $('lifeTalkLog').append(mine); talk.said++; }
  const waiting = el('p', 'wait', `${p.name} is thinking…`); $('lifeTalkLog').append(waiting); $('lifeTalkLog').scrollTop = 1e6;
  if (!mind.planner?.ready) { waiting.classList.add('model'); waiting.dataset.who = p.name; showMind(); } // the model is still loading: the turn waits for it, and says so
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
  // The game: what you said is weighed first (an offered line by the rules alone; your own words by a short judgment from the model, cleaned and clamped by the rules), and the reply is told the outcome to say.
  let ev = null;
  if (game.on && game.st && text != null && !bye) {
    const st = game.st, sc = game.sc;
    if (pick?.tag === 'deliver') ev = deliver(st, sc, p.id, pick.task, clock.hour);
    else if (pick?.tag && pick.tag !== 'bye') ev = applyLine(st, sc, p.id, { tag: pick.tag, line: text, hour: clock.hour });
    else if (performOf(text, jobOf(sc, p.id)?.thing || '')) { const act = performOf(text, jobOf(sc, p.id)?.thing || ''), no = isCold(st, p.id, clock.hour) || st.att[p.id] <= -2, pick1 = (list) => list[Math.floor(Math.random() * list.length)]; // asked to act something out on the spot: a small thing anyone does for a visitor they do not dislike, with no bearing on the evening's jobs
      ev = { delta: 0, verdict: no ? 'refuse' : 'none', reveal: null, task: null, remind: null, cold: false, badmouthed: [], settled: null, door: false, notes: no ? ['will not do that for you'] : [], perform: no ? '' : act,
        steer: no ? `(${p.name} will not do that for this visitor, and says so briefly.)` : `(${p.name} gladly does it right now: ${act}. One short line while doing it.)`,
        opening: no ? pick1(['Not for you, not now.', 'No. Ask someone who likes you.', 'I am not putting on a show for you.']) : pick1(['Ha, all right, watch this.', 'Go on then, just this once.', 'Like this?', 'Oh, why not.', 'Right, stand back.']) }; }
    else { let raw = null; const t0 = performance.now(); try { raw = await thinker().judge(judgeMessages(st, sc, p.id, text)); } catch (e) { console.warn(e); } ev = applyLine(st, sc, p.id, { tag: 'say', line: text, judgment: raw, hour: clock.hour });
      game.judged.push({ who: p.name, line: text, raw, verdict: ev.verdict, delta: ev.delta, door: ev.door, att: st.att[p.id], reveal: ev.reveal, ms: Math.round(performance.now() - t0) }); }
    save(); showToday();
  }
  for (let tries = 0; tries < 3 && !reply && !said; tries++) {
    try {
      reply = await thinker().chat(p, { facts: game.on && game.sc ? eveFacts(game.sc, p.id) : '', steer: ev?.steer || '', decided: !!pick || (!!ev && (ev.verdict !== 'none' || !!ev.reveal || !!ev.task)), perform: ev?.perform || '', opening: ev?.opening || '', keep: (piece) => !ev || !reverses(piece, verdictOf(ev)), key: talk.key, doing: p.gen ? `Right now you are ${p.w?.mode === 'walk' ? `on your way to ${placeName(p.w.entry.place)}` : `at ${placeName(p.w?.entry?.place || 'home')}`}${p.w?.mode === 'work' ? `; what you are busy with: ${p.w.entry.action}` : ''}.` : p.state === 'sleep' || !p.entry ? 'You were asleep at home.' : `Right now you are at ${PLACES[p.entry.place].label}; what you are busy with: ${p.entry.action}.${p.overheard ? ' ' + p.overheard : ''}`,
        time: partOfDay(clock.hour), today: [eventLine(), outcome()].filter(Boolean).join(' '), neighbours: p.gen ? [...circleOf(isle.tiers.pop, p).map((o) => `${o.name} (your ${o.rel}, ${o.role})`), ...people.map((o) => `${o.name} (${o.role})`)].join(', ') : people.filter((o) => o !== p).map((o) => `${o.name} (${o.role})`).join(', '), memory: (p.memory || []).join(' '), lore: p.gen ? storyLore(isle.stories.now(p), p) : p.lore || '', own: p.gen ? '' : own(p), stale: () => !current(), history, text, leave: bye, wrap: !bye && text != null && talk.said >= talk.limit, busy: p.entry?.action || '', onSentence, onSay });
    } catch (e) { console.warn(e); }
  }
  settle(); waiting.remove(); if (!current()) return; // you have already said something else, or left: nothing more of this turn is shown
  talk.busy = false; mind.lastTurn = reply;
  if (!reply && ev) outcomeOf(p, ev, true); // the words failed, but what was decided still stands
  if (!reply) { if (!said) $('lifeTalkLog').append(el('p', 'wait', `${p.name} did not answer (the language model failed). Try again.`)); return; } // no stand-in words: a line is the model's or it is not said
  if (reply.does) { wantMotion(reply.does, { first: true }); p.gesture = reply.does; p.gestureUntil = Math.max(p.gestureUntil || 0, performance.now() + 5000); } // their reaction is animated now, from the words the model just chose
  p.mood = reply.mood;
  if (ev && row) { const c = chip(game.st, game.sc, p.id, ev); if (c) row.append(el('span', `chip ${ev.cold ? 'cold' : ev.verdict}`, c)); } // the outcome, beside the words
  if (ev) { if (ev.verdict !== 'none' || ev.task || ev.cold) reply.then = null; if (ev.cold) reply.over = true; outcomeOf(p, ev, true); } // what was decided happens: shown in the conversation as it happens
  if (!game.on && text != null && needOf(p) && /\b(ready|prepar\w*|get on with|hurry|start\w*|job|finish\w*|see(ing)? to)\b/i.test(text)) { const got = nudge(p, 'you'); if (got) { reply.then = null; $('lifeTalkLog').append(el('p', 'acts', `${p.name} will see to ${got.thing}, thanks to you`)); } } // you reminded them of their job for today
  if (reply.then) { // you asked for something: they do it. Here and now if it can be done on the spot, with the change of movement shown; otherwise the talk ends and they set off
    p.then = reply.then; const here = p.gen || !reply.then.place || reply.then.place === p.entry?.place, words = reply.then.action;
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
  if (game.on && game.st) { const offered = eveOptions(game.st, game.sc, p.id); if (talk.said >= 1) offered.push({ tag: 'bye', text: 'Goodbye.' }); // the lines on offer come from the evening's facts: ask, flatter, ask about a grudge, news; never the words that open a door
    offered.forEach((o, i) => { const b = el('button', `opt ${o.tag}`); b.append(el('kbd', null, String(i + 1)), o.text); b.onclick = () => { turn(o.text, o); $('lifeTalkInput').focus(); }; $('lifeTalkOptions').append(b); }); return; }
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
  const canvas = T.renderer.domElement, box = canvas.getBoundingClientRect(), all = talkable();
  for (const [id, tag] of labels) if (!all.some((p) => p.id === id)) { tag.remove(); labels.delete(id); } // someone gone back into the crowd
  for (const p of all) {
    let tag = labels.get(p.id); if (!tag) { tag = el('div', 'nametag'); tag.append(el('b', null, p.name), el('span'), el('q'), el('code'), el('i')); $('lifeTags').append(tag); labels.set(p.id, tag); }
    const a = p.actor; if (!a) { tag.style.display = 'none'; continue; }
    const withWho = gossip.on?.ready && (gossip.on.a === p ? gossip.on.b : gossip.on.b === p ? gossip.on.a : null);
    const doing = p.gen ? (talk.open && talk.who === p ? 'talking with you' : p.doing || '') : withWho ? `talking with ${withWho.name}` : p.state === 'sleep' ? 'asleep' : p.state === 'greet' ? (p.greet?.said ? 'welcoming you' : 'coming to meet you') : !p.entry ? 'deciding…' : p.state === 'walk' ? `→ ${PLACES[p.entry.place].label}` : p.pair && p.pair.until > clock.hour ? `${p.entry.action} with ${p.pair.who}` : p.entry.action; // what they are up to, in plain words
    const says = p.bubble && performance.now() < p.bubble.until ? p.bubble.text : ''; if (tag.children[1].textContent !== doing) tag.children[1].textContent = doing; if (tag.children[2].textContent !== says) tag.children[2].textContent = says;
    if (game.on && game.st && p.gen && !game.sc.people[p.id]) { const i = tag.children[4], j = p.trade ? jobFor(game.sc, p.trade) : null, mood = `${TRADE_INFO[p.trade]?.who.replace(/^an? /, '') || (p.band === 'child' ? 'child' : 'islander')}${j != null ? ` · could help: ${game.sc.jobs[j].thing.replace(/^the /, '')}` : ''}`; if (i.textContent !== mood) i.textContent = mood; tag.dataset.att = ''; }
    else if (game.on && game.st) { const st = game.st, cold = isCold(st, p.id, clock.hour), n = needOf(p, ['todo', 'doing', 'done']), mood = cold ? `cold to you · until ${hhmm(st.cold[p.id])}` : `${standing(st.att[p.id])}${n ? ` · ${n.state === 'done' ? '✓' : n.state === 'doing' ? '…' : '○'} ${n.thing}` : ''}${feuding(st, game.sc, p.id) ? ` · feuding with ${who(game.sc.people[p.id].grudge.with).name}` : ''}`;
      const i = tag.children[4]; if (i.textContent !== mood) i.textContent = mood; tag.classList.toggle('cold', cold); tag.dataset.att = st.att[p.id] >= 2 ? 'warm' : st.att[p.id] < 0 ? 'wary' : ''; }
    const code = tag.children[3], text = debug.prompts ? p.prompt + (p.entry?.prop && p.state === 'act' ? `\nobject · ${p.entry.prop}` : '') : ''; if (code.textContent !== text) code.textContent = text;
    _v.set(a.x, a.y + (a.fig?.R.H || a.tall || 1.6) + 0.3, a.z).project(T.camera);
    const wanted = (!!quest.ask && quest.to === p) || (game.on && !!game.st?.tasks.some((t) => t.state !== 'done' && t.to === p.id)); // starred: someone you have something for
    tag.classList.toggle('wanted', wanted); const far = T.camera.position.distanceTo(_w.set(a.x, a.y, a.z)) > (p.gen ? 13 : 30) && !wanted; // the island's people only close to: there are a lot of them // far-off tags are clutter, unless it is who you are looking for
    const seen = !far && _v.z < 1 && Math.abs(_v.x) < 1.05 && Math.abs(_v.y) < 1.05; tag.style.display = seen ? '' : 'none';
    if (seen) tag.style.transform = `translate(-50%, -100%) translate(${box.left + (_v.x * 0.5 + 0.5) * box.width}px, ${box.top + (0.5 - _v.y * 0.5) * box.height}px)`;
  }
}

// ---- time
/** Someone whose feet are under a walkable surface is inside the ground (placed on a buried layer): lift them onto it. Walking only follows the ground within half a metre, so they would never climb out on their own. */
function unbury() { if (island()) return; for (const p of people) { const a = p.actor; if (!a) continue; caster.set(_v.set(a.x, a.y + 1.5, a.z), DOWN); caster.far = 1.5; for (const h of caster.intersectObjects(T.walk.solids, false)) if (h.object.visible && h.point.y > a.y + 0.3) { a.y = h.point.y; break; } } }
function adopt() { // the world is rebuilt whenever it is shown again: find the villagers' actors each time
  for (const p of people) { const a = T.actors.find((x) => x.def.kind === 'npc' && x.def.personName === p.name); if (a && a !== p.actor) { p.actor = a; p.reroute = true; a.script = (actor, dt, ctx) => script(p, actor, dt, ctx); } else if (!a) p.actor = null; }
}
let last = performance.now(), painted = 0; const _s = new THREE.Vector3();
function tick(now) { requestAnimationFrame(tick); frame(now); }
/** One frame of the village: the clock, the gathering, who is near, the labels. (eve.frames steps it by hand when the page draws no frames.) */
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now; adopt(); if ((tick.n = (tick.n || 0) + 1) % 30 === 0) unbury(); if (!clock.started) return;
  const night = clock.hour >= DUSK || clock.hour < DAWN;
  if (people.some((p) => p.actor)) clock.hour += (dt * clock.speed * (night ? 8 : 1)) / HOUR;
  if (clock.hour >= 24) { clock.hour -= 24; tick.night = true; }
  if (tick.night && clock.hour >= DAWN && game.on) { tick.night = false; nextEvening(); }
  if (tick.night && clock.hour >= DAWN) { tick.night = false; // dawn after a midnight, however fast time is running
    if (today.event) { today.past = `${today.event.title}. ${outcome().replace(/Not ready (yet|in time)/, 'Never ready')}`; // what tomorrow remembers of today, and what each of them remembers of their own part in it
      today.pastNeeds = (today.event.needs || []).map((n) => ({ ...n, title: today.event.title })); }
    clock.day++; days.plan = null; for (const p of people) p.log = []; save(); paint(); modelDay(); } // a new day, and a new thing to do together
  tick.was = clock.hour;
  const ev = today.event; // an hour ahead everyone's part in it is worked out, one after another; when it starts they all set off together
  if (ev && today.called !== clock.day && clock.hour >= ev.hour - 1.2 && clock.hour < ev.hour + 1.5) { today.called = clock.day; for (const p of people) joinFor(p); }
  if (eventOn()) for (const p of people) if (p.joining && p.actor && !asleep(p)) { const e = p.joining; p.joining = null; const away = game.on && game.st && !attends(game.st, game.sc, p.id, clock.hour), cold = away && isCold(game.st, p.id, clock.hour);
    begin(p, away ? { place: 'home', action: 'sits down', thought: cold ? 'Not with that visitor there.' : `Not while ${who(game.sc.people[p.id].grudge.with).name} is there.`, mood: cold ? 'angry' : 'sad', hours: 2 } : { ...e, event: true, hours: Math.max(0.5, ev.hour + 2 - clock.hour) }); } // cold or feuding: they stay at home
  if (game.on && game.st) eveTick(); // the evening's own clockwork: jobs getting done, the gathering scored, the card
  if (eventOn() !== tick.on) { tick.on = eventOn(); if (tick.on) { finishJobs(today.event.hour); for (const n of today.event.needs || []) { const o = who(n.who); if (n.state === 'doing' && o?.entry?.need === n.thing && clock.hour - o.entry.hour > 0.5) n.state = 'done'; } if (game.on && game.st && !game.st.result) scoreNow(); } showToday(); centrepiece(tick.on); save(); if (tick.on) owe(); } // the hour has come: what is ready is ready
  const dark = clock.hour < 5 || clock.hour >= 22 ? 1 : clock.hour < 7 ? (7 - clock.hour) / 2 : clock.hour > 18 ? (clock.hour - 18) / 4 : 0; // dusk comes on from six
  const left = EVE.DUSK - clock.hour, clockText = `Day ${clock.day} · ${hhmm(clock.hour)}${!game.on ? '' : left > 0 ? ` · dusk in ${Math.floor(left)}h ${String(Math.floor((left % 1) * 60)).padStart(2, '0')}m` : eventOn() ? ' · the gathering' : ''}`;
  $('lifeNight').style.opacity = (dark * 0.55).toFixed(3); if ($('lifeClock').textContent !== clockText) $('lifeClock').textContent = clockText; $('lifeClock').classList.toggle('late', game.on && left > 0 && left < 1);
  if (isle.tiers) isle.tiers.update(dt); // the rest of the island: who is a crowd, who a full figure (population.js)
  for (const p of talkable()) { // how far each is from you, and whether they are on screen: who the model works for (awake)
    const a = p.actor, f = T.walk.feet; p.near = a && T.walk.on && Math.abs(f.y - a.y) < 2 ? Math.hypot(f.x - a.x, f.z - a.z) : 99;
    if (a) { _s.set(a.x, a.y + 1, a.z).project(T.camera); p.seen = _s.z < 1 && Math.abs(_s.x) < 1.1 && Math.abs(_s.y) < 1.1; } else p.seen = false;
    // nobody speaks to you because you walk past: only when you talk to them (E), or to each other
  }
  const by = talk.open ? null : nearest(); if (by !== tick.by) { tick.by = by; $('lifeTalkHint').replaceChildren(...(by ? [el('kbd', null, 'E'), `Talk to ${by.name}`] : [])); $('lifeTalkHint').hidden = !by; }
  if (talk.open && (talk.who.near ?? 99) > 5) closeTalk(); // walked away
  for (const p of people) if (p.greet && (asleep(p) || now - p.greet.at > 60000 || (!p.greet.said && p.near > 14))) { const g = p.greet; p.greet = null; p.reroute = true; if (!g.said && g.ask && !quest.ask) { quest.from = p; quest.to = g.to; quest.ask = g.ask; showQuest(); save(); } } // you walked off, or it has gone on long enough: back to work (word they had for you is still yours: it shows in the corner)
  if (eventOn() && !talk.open) for (const n of today.event.needs || []) { const o = who(n.who); if (n.thanks && !n.thanked && !o.greet && !asleep(o) && (o.near ?? 99) < 12 && !people.some((x) => x.greet)) { n.thanked = true; o.greet = { line: n.thanks, t: 0, said: false, at: now }; save(); } } // they come over to say it
  if (now - (tick.slow || 0) > 1000) { tick.slow = now; // once a second: what only the model can give, and only to whoever is near and in sight
    if (mind.planner?.ready) for (const p of people) if (!p.lore && !p.loring && awake(p)) { p.loring = true; thinker().lore(p, people.filter((o) => o !== p).map((o) => `${o.name} (${o.role})`).join(', ')).then((t) => { p.lore = t; save(); }).catch((e) => console.warn(e)); } // a few particulars of their own life, kept from then on
    if (!game.on && mind.planner?.ready && today.event && !today.greeted && !today.greeting && !talk.open) { const host = people.filter((p) => p.entry && !p.greet && !asleep(p) && awake(p) && p.near < 12).sort((a, b) => a.near - b.near)[0]; if (host) greetBy(host); } // the first one near you comes over with the news of the day
    prefetch();
    showMind(); }
  mingle(now); placeLabels(); if (now - painted > 1000) { painted = now; paint(); }
}

/** Backstories for whoever on the island is nearest you within 60 m and has none yet: one at a time, in the background (a conversation goes first). Only with the model in: until then a conversation uses the code's words without keeping them. */
function prefetch() {
  const S = isle.stories, P = isle.tiers; if (!S || !P || talk.open || !mind.planner?.ready || S.pending.size) return;
  let best = null; for (const p of P.people) if (p.dist < 60 && !S.has(p.id) && (!best || p.dist < best.dist)) best = p;
  if (best) S.ask(best, true);
}
/** The rest of the island for this plan: its people, their crowd, their stories. Called once the crowd's motions are made, and again for every new island. */
function populate() {
  const I = island(); if (!I || !isle.crowd) return; if (isle.tiers) isle.tiers.reset(); extras.length = 0;
  isle.tiers = makeTiers({ T, plan: I, core: VILLAGERS, clock, crowd: isle.crowd, festival, onFull: genFull, onGone: genGone, held: (p) => talk.open && talk.who === p });
  OTHERS.clear(); for (const p of isle.tiers.people) OTHERS.set(p.id, { id: p.id, name: p.name, role: p.role, nature: p.nature });
  if (isle.seed !== I.seed) { isle.seed = I.seed; isle.stories = makeBackstories({ seed: I.seed, pop: isle.tiers.pop, core: VILLAGERS, json: (m, sc, o) => (mind.planner?.ready ? thinker().json(m, sc, o) : null) }); }
}
/** Every body family of the island's people, posed through the crowd's motions and baked (crowd.js): on the loading screen, about a tenth of a second each. */
async function bakeCrowd() {
  if (!island()) return; for (const w of Object.values(CROWD_CLIPS)) { if (!CLIPS[clipName(w)] && motions.gave.has(w)) CLIPS[clipName(w)] = CLIPS[clipName(w === CROWD_CLIPS.cheer ? BODY.talk : BODY.stand)]; } // a motion the model could not make: the nearest one it did
  isle.crowd ||= makeCrowd(T, { clipName, CLIPS }); for (const f of ['matron', 'dockhand', 'shipwright', 'reed', 'skipper', 'wayfarer', 'harbor_gran', 'sage']) { isle.crowd.bake(f); await wait(0); }
  populate();
}

// ---- the gate: you go in as soon as the world, the voice and the five motions every body needs are there. The language model loads behind it and after it, in its worker; until it is in, everyone lives the plain day of their trade.
const gate = {
  set(key, text, fraction) { const row = $('gate-' + key); if (!row) return; row.querySelector('i').textContent = text; row.querySelector('progress').value = Math.max(0, Math.min(1, fraction ?? 0)); row.classList.toggle('done', fraction >= 1); },
  count() { if (clock.started) return; const base = Object.values(BODY), made = base.filter((w) => CLIPS[clipName(w)]).length; this.set('moves', `${made} of ${base.length}`, made / base.length); },
  fail(e) { console.error(e); $('lifeGateError').textContent = String(e?.message || e); $('lifeGateError').hidden = false; $('lifeGateRetry').hidden = false; },
};
/** The model is in: read its answer formats once, then plan the day (the event and its jobs, and everyone's day). */
async function modelReady() {
  gate.set('mind', 'ready', 1); localStorage.setItem(STORE + ':model3', mind.model); mind.state = 'planning'; showMind();
  try { await thinker().warm(); } catch (e) { console.warn(e); }
  await modelDay(); mind.state = ''; showMind();
}
async function prepare() {
  if (!hasWebGPU()) throw new Error('This browser has no WebGPU, which the language model needs. Try a recent Chrome, Edge or Safari on a computer.');
  $('gateModel').textContent = modelName(); TIMES.prepare = performance.now();
  for (const [words, o] of [[BODY.stand], [BODY.walk], [BODY.talk], [BODY.listen], [BODY.sleep, { loop: false, seconds: 5 }], ...(island() ? [[CROWD_CLIPS.work], [CROWD_CLIPS.cheer]] : [])]) wantMotion(words, o); // and the two more the island's crowd needs
  const voiceIn = voice.engine.load().then(() => gate.set('voice', 'ready', 1));
  thinker().load().then(() => { TIMES.model = performance.now(); return modelReady(); }, (e) => { console.error(e); mind.state = 'failed'; gate.set('mind', `failed: ${e.message || e}`, 0); showMind(); }); // not waited for
  let saved = null; try { saved = JSON.parse(localStorage.getItem(STORE) || 'null'); } catch (e) { /* unreadable: write new days */ }
  localStorage.removeItem(OLD_STORE); // the old save kept everything for everyone; only its island number was worth keeping, and index.html has read it
  isle.saved = saved?.gen || {};
  const same = saved?.model === mind.model;
  if (same) { clock.day = saved.day || 1; for (const p of people) { p.history = saved.people?.[p.id]?.history || []; p.memory = saved.people?.[p.id]?.memory || []; p.lore = saved.people?.[p.id]?.lore || ''; } today.past = saved.past || ''; today.pastNeeds = saved.pastNeeds || []; } // the day count and what each did last carry over
  if (same && saved.event?.day === clock.day && PLACES[saved.event.place]) today.event = saved.event; // what the village does today, if it was already planned
  if (same && saved.plan?.day === clock.day && saved.plan.byId) days.plan = saved.plan; // and everyone's day
  if (game.on) { const n = scenarioFor(clock.day); if (same && saved.eve?.day === clock.day && saved.eve.n === n && today.event?.eve === SCENARIOS[n].id) { game.st = saved.eve; game.sc = rejoin(game.st, evening(n)); clock.hour = Math.max(EVE.START, Math.min(EVE.DUSK + 1, +saved.hour || EVE.START)); game.memory = people.map((p) => [p.id, (p.memory || []).slice()]); } else startEvening(n); } // the evening you were in the middle of, or tonight's
  const kept = same && saved.quest; if (kept) { quest.done = kept.done || 0; const from = people.find((p) => p.id === kept.from), to = people.find((p) => p.id === kept.to); if (from && to && kept.ask) { quest.from = from; quest.to = to; quest.ask = kept.ask; } showQuest(); } // the errand you were on is still yours
  gate.set('day', 'finding the islanders', 0.2);
  for (let t = 0; t < 600 && !people.every((p) => p.actor); t++) { adopt(); await wait(100); } // the world builds itself; the islanders are its own cast
  for (const p of people) if (!asleep(p)) begin(p, nextUp(p)); // everyone's morning, so that you walk into a village already at work
  showToday(); wantMotion(WAVE, { loop: false, seconds: 4 }); gate.set('day', 'ready', 1);
  await voiceIn; await baseMade(); if (motions.error) throw new Error(`The motion model did not load: ${motions.error.message}`);
  for (const words of Object.values(BODY)) if (!CLIPS[clipName(words)]) throw new Error(`The motion model could not animate “${words}”.`);
  if (island()) { await new Promise((done) => { const look = () => (motions.error || Object.values(CROWD_CLIPS).every((w) => CLIPS[clipName(w)] || motions.gave.has(w)) ? done() : setTimeout(look, 100)); look(); }); gate.set('day', 'the islanders', 0.9); await bakeCrowd(); gate.set('day', 'ready', 1); }
  gate.set('moves', '5 made', 1);
  $('lifeGateGo').hidden = false; $('lifeGateGo').focus(); TIMES.go = performance.now();
}
const TIMES = {}; // page milliseconds: when the gate opened, when the model was in
/** The lowest ground at a spot that belongs to a zone (so not a roof over it), or null. */
const caster = new THREE.Raycaster(), DOWN = new THREE.Vector3(0, -1, 0);
/** The surface at x, z nearest to height y (the one you are standing on), not a layer buried under it: within 0.6 m, or null. */
function groundNear(x, z, y) { if (island()) return island().heightAt(x, z); caster.set(_v.set(x, 60, z), DOWN); caster.far = 80; let best = null; for (const h of caster.intersectObjects(T.walk.solids, false)) if (h.object.visible && Math.abs(h.point.y - y) < 0.6 && (best == null || Math.abs(h.point.y - y) < Math.abs(best - y))) best = h.point.y; return best; }
function groundAt(x, z, ok, top = false) { if (island()) return island().heightAt(x, z); caster.set(_v.set(x, 60, z), DOWN); caster.far = 80; let y = null; for (const h of caster.intersectObjects(T.walk.solids, false)) if (h.object.visible && ok(h.point.y) && (y == null || !top)) y = h.point.y; return y; }
/** Put everyone where their morning has them, already at work, and send one to meet you. */
function arrive() {
  adopt();
  for (const p of people) {
    const a = p.actor; if (!a || !p.entry) continue;
    const to = spot(p, p.entry.place, p.entry), y = groundAt(to.x, to.z, (h) => zoneOf(h) === to.zone, to.zone === 'dock'); if (y == null) continue; // on the planks, not the seabed under them
    a.x = to.x; a.z = to.z; a.y = y; a.yaw = to.ry; p.reroute = true;
  }
}
/** The first islander near you once the model is in walks up, waves and tells you the news of the day, with word for you to carry. */
async function greetBy(p) {
  today.greeting = true;
  try {
    const line = await thinker().hail(p, [eventLine(), today.past ? `Yesterday: ${today.past}` : ''].filter(Boolean).join(' '));
    const ask = quest.ask ? '' : await askErrand(p), to = ask ? quest.to : null; if (ask) { quest.ask = ''; quest.from = quest.to = null; showQuest(); } // the errand is yours once they have said it
    if (line && !talk.open && !asleep(p) && (p.near ?? 99) < 14) { today.greeted = true; p.greet = { line: (line.match(/[^.!?…]+[.!?…]*/g) || [line]).slice(0, 2).join('').trim() + (ask ? ` ${ask}` : ''), ask, to, t: 0, said: false, at: performance.now() }; }
  } catch (e) { console.warn(e); }
  today.greeting = false;
}

// ---- Festival eve: the evening's clockwork. The rules themselves (attitudes, favours, cold, feuds, the score) are in eve.js; this is where they meet the bodies.
/** Tonight's evening from its scenario: the gathering at dusk, its five jobs (none started: everyone needs talking round), and a fresh state. */
function startEvening(n) {
  const sc = game.sc = evening(n); game.st = newEvening(n, clock.day); game.card = false; game.memory = people.map((p) => [p.id, (p.memory || []).slice()]);
  today.event = { title: sc.title, what: sc.what, place: sc.place, hour: EVE.DUSK, day: clock.day, prop: sc.prop, eve: sc.id, needs: sc.jobs.map((j) => ({ who: j.who, thing: j.thing, action: j.action, prop: j.prop, state: 'todo', by: null })) };
}
const setSpeed = (s) => { clock.speed = s; for (const o of document.querySelectorAll('#lifeSpeed button')) o.classList.toggle('on', +o.dataset.speed === s); };
/** Live on another island from now on: the world is rebuilt for its number (the seven come back with it: adopt finds them) and the address remembers it.
 *  The full path is written because this page's <base> would send a bare #hash to texgen/. */
function newIsland(seed) {
  const on = T.walk.on; setIsland(seed); T.state.wseed = seed; T.setAsset(WORLD); if (on) T.setWalk(true);
  history.replaceState(null, '', `${location.pathname}${location.search}#asset=${WORLD}&wseed=${seed}`); adopt(); isle.saved = {}; populate();
}
/** Everyone back to the start of an evening: nothing in hand, nobody on their way anywhere, each at their afternoon's work. */
function resetWorld() {
  if (talk.open) closeTalk(); $('lifeEnd').hidden = true; game.card = false; quest.ask = ''; showQuest();
  for (const p of people) { p.entry = null; p.coming = null; p.then = null; p.joining = null; p.greet = null; p.pair = null; p.bubble = null; p.perform = null; p.wasCold = false; p.reroute = true; if (p.thing) { p.thing.mesh?.removeFromParent(); p.thing = null; } }
  centrepiece(false); today.laidSig = null; tick.on = false; today.called = null; today.greeted = false;
  for (const p of people) if (!asleep(p)) begin(p, nextUp(p)); arrive(); setSpeed(1); showToday(); paint();
}
/** The next evening: tomorrow remembers how tonight went (the day's outcome, each villager their part in it and how you treated them), and a new scenario. */
function nextEvening() {
  const r = game.st?.result, e = today.event;
  if (e) { today.past = `${e.title}${r ? ` (the visitor's evening: ${r.rating.toLowerCase()})` : ''}. ${outcome().replace(/Not ready (yet|in time)/, 'Never ready')}`; today.pastNeeds = (e.needs || []).map((n) => ({ ...n, title: e.title }));
    for (const p of people) { const a = game.st?.att[p.id]; if (a >= 2 || a <= -2) p.memory = [...(p.memory || []), a >= 2 ? `At ${e.title} the visitor treated you well, and you liked them for it.` : `At ${e.title} the visitor was rude to you, and you have not forgotten it.`].slice(-3); } }
  clock.day++; clock.hour = EVE.START; days.plan = null; for (const p of people) p.log = [];
  if (island()) newIsland(newSeed()); // a new evening, a new island round the old village
  startEvening(scenarioFor(clock.day)); resetWorld(); greetEve(); save(); modelDay();
}
/** The same evening again, from the start, as if it had not happened. */
function tryAgain() { for (const [id, m] of game.memory || []) who(id).memory = m.slice(); clock.hour = EVE.START; startEvening(game.st.n); resetWorld(); greetEve(); save(); }
/** A job is ready once its owner has been at it for half an hour (or an hour after they agreed, wherever they got to). */
function finishJobs(at) {
  let changed = false;
  for (const n of today.event?.needs || []) if (n.state === 'doing' && n.since != null) { const o = who(n.who); if ((o.entry?.need === n.thing && at - o.entry.hour >= EVE.JOB_HOURS) || at - n.since >= EVE.JOB_HOURS * 2) { n.state = 'done'; changed = true; if (game.st) game.st.news = `${o.name} has ${n.thing} ready.`; } }
  if (changed) { showToday(); save(); }
}
/** Every frame while the game is on: jobs getting done, things picked up where you were sent for them, tempers cooling, and the card once the gathering has started. */
function eveTick() {
  const st = game.st, now = performance.now();
  if (!eventOn() && clock.hour < EVE.DUSK) finishJobs(clock.hour);
  if (eventOn() && st.result && !game.card && clock.hour >= EVE.DUSK + EVE.END) showCard();
  if (now - (eveTick.slow || 0) < 500) return; eveTick.slow = now;
  const f = T.walk.feet; if (T.walk.on) for (const t of st.tasks) if (t.place && t.step === 'get' && t.state !== 'done') { const P = PLACES[t.place]; if (Math.hypot(f.x - P.at[0], f.z - P.at[1]) < 5 && pickUp(st, t.place)) { st.news = `You picked up ${t.item}. Take it to ${who(t.owner).name}.`; showToday(); save(); } }
  for (const p of people) { const cold = isCold(st, p.id, clock.hour); if (p.wasCold && !cold) { st.att[p.id] = Math.max(st.att[p.id], EVE.COLD_AT + 1); st.news = `${p.name} has calmed down a little.`; showToday(); save(); } p.wasCold = cold; }
}
/** The gathering has started: what was ready, who came, and how everyone feels about you, scored (eve.js scoreEvening). The best score is kept. */
function scoreNow() {
  const st = game.st, sc = game.sc, done = {}, came = {};
  for (const n of today.event.needs) if (n.state === 'done') done[n.who] = true;
  for (const p of people) if (attends(st, sc, p.id, clock.hour)) came[p.id] = true;
  const r = st.result = scoreEvening(st, sc, done, came); let best = {}; try { best = JSON.parse(localStorage.getItem(STORE + ':best') || '{}') || {}; } catch (e) { /* unreadable */ }
  r.bestBefore = best.total ?? null; r.bestHere = best[sc.id] ?? null; if (!(best.total >= r.total)) best.total = r.total; if (!(best[sc.id] >= r.total)) best[sc.id] = r.total;
  try { localStorage.setItem(STORE + ':best', JSON.stringify(best)); } catch (e) { /* storage off */ } save();
}
/** The end of the evening: the score, a line per villager on what went right or wrong and why, the best score, and what next. Time stops while it is up. */
function showCard() {
  const r = game.st.result, sc = game.sc; game.card = true; if (talk.open) closeTalk(); setSpeed(0);
  $('lifeEndTitle').textContent = `${sc.title}: ${r.rating}`;
  $('lifeEndScore').replaceChildren(el('b', null, String(r.total)), ` of ${r.max}`, el('span', null, `${r.jobs} of 5 jobs ready · ${r.jobs * 20}`), el('span', null, `${r.guests} of 7 came · ${r.guests * 10}`), el('span', null, `goodwill ${r.goodwill > 0 ? '+' : ''}${r.goodwill} · ${r.goodwill * 2}`));
  $('lifeEndLines').replaceChildren(...r.lines.map((l) => el('li', l.good ? 'good' : 'bad', l.text)));
  $('lifeEndBest').textContent = r.bestBefore == null ? 'Your first evening, so this is your best so far.' : r.total > r.bestBefore ? `A new best: it was ${r.bestBefore}.` : `Your best is ${r.bestBefore}${r.bestHere != null ? `; at ${sc.title}, ${r.bestHere}` : ''}.`;
  $('lifeEnd').hidden = false; $('lifeEndNext').focus();
}
/** The corner bar during the game: the deadline, the five jobs and their owners' mood, your tasks, what you carry and what you have heard. */
function showEve(n, e) {
  const st = game.st, sc = game.sc, rows = [el('b', null, eventOn() ? 'Now' : 'Festival eve'), ` ${e.title} · ${PLACES[e.place].label} · at dusk, ${hhmm(e.hour)}`];
  if (clock.hour < EVE.START + 0.75 && !st.tasks.length) rows.push(el('small', null, `${e.what} Get all five ready by dusk. People need talking round: walk up and press E, pick a line or type your own.`));
  for (const x of e.needs) { const o = who(x.who); rows.push(el('span', `need ${x.state}`, `${x.state === 'done' ? '✓' : x.state === 'doing' ? '…' : '○'} ${o.name}: ${x.thing} · ${isCold(st, o.id, clock.hour) ? 'cold' : standing(st.att[o.id])}`)); }
  for (const t of st.tasks) if (t.state !== 'done') rows.push(el('span', 'task', `→ ${t.text}`));
  if (st.have.length) rows.push(el('span', 'task', `Carrying ${st.have.join(', ')}`));
  for (const id of st.known) rows.push(el('span', 'heard', `${who(id).name} told you: ${sc.people[id].secret.text}`));
  if (st.news) rows.push(el('span', 'news', st.news));
  n.replaceChildren(...rows);
}
/** Two who have made it up work side by side for a while: the one with a job on the go is helped by the other, and both tags say so. */
function workTogether(a, b) {
  const doing = (p) => (today.event?.needs || []).find((n) => n.who === p.id && n.state === 'doing'), owner = doing(a) ? a : doing(b) ? b : a, helper = owner === a ? b : a, n = doing(owner);
  owner.pair = { who: helper.name, until: clock.hour + 1.2 }; helper.pair = { who: owner.name, until: clock.hour + 1.2 }; if (doing(helper)) return; // busy with their own job: they only shake on it
  const at = n ? needEntry(owner, n) : owner.coming || owner.entry; if (!at) return;
  const help = { place: at.place, action: at.action, prop: at.prop, thought: `Giving ${owner.name} a hand. We have made it up.`, mood: 'happy', hours: 1, fromTalk: true };
  if (talk.open && talk.who === helper) helper.then = help; else { helper.coming = help; if (helper.entry) helper.entry.until = clock.hour; }
}
/** What was decided happens: jobs start, tasks appear, quarrels end, tempers flare. shown: also written into the open conversation. Returns the lines it would show. */
function outcomeOf(p, ev, shown) {
  const st = game.st, sc = game.sc, f = sc.people[p.id], rows = [];
  if (ev.delta) rows.push(`${p.name} ${ev.delta > 0 ? 'liked that' : 'did not like that'} · now ${standing(st.att[p.id])} (${ev.delta > 0 ? '+' : ''}${ev.delta})`);
  for (const id of new Set([ev.verdict === 'agree' ? p.id : null, ev.agreedOther, ev.agreedSelf].filter(Boolean))) { const o = who(id); if (o?.gen || o?.surname) { const h = helpJob(o); if (h) rows.push(h); continue; } const n = nudge(o, 'you'); if (n) rows.push(`${o.name} will see to ${n.thing}`); else if (eventOn()) rows.push('Too late: the gathering has begun'); }
  if (ev.task) rows.push(`New task: ${ev.task.text}`); if (ev.remind) rows.push(`Still to do: ${ev.remind.text}`); if (ev.gave) rows.push(`You now carry ${ev.gave}`);
  if (ev.reveal === 'secret') rows.push(`You heard: ${f.secret.text}`); if (ev.reveal === 'want') rows.push(`${p.name} wants ${f.want}`);
  if (ev.reveal === 'grudge') rows.push(`${p.name} has a grudge against ${who(f.grudge.with).name}${f.grudge.feud ? `, a real feud: ${p.name} will stay away from the gathering unless they make up` : ''}`);
  if (ev.settled) { const [a, b] = ev.settled.map(who); workTogether(a, b); rows.push(`${a.name} and ${b.name} have made it up`); }
  if (ev.cold) { rows.push(`${p.name} has turned cold: no talking to you until ${hhmm(st.cold[p.id])}`); const told = ev.badmouthed.map((id) => who(id).name);
    st.news = told.length ? `${p.name} is telling ${told.join(' and ')} what you said, and they like you less for it.` : `${p.name} has turned cold on you.`; setTimeout(() => { p.bubble = { text: told.length ? `Wait till ${told[0]} hears about that visitor.` : 'Some visitor!', until: performance.now() + 6000 }; }, 2500); }
  showToday(); save();
  if (shown && talk.open && talk.who === p) { for (const r of rows) $('lifeTalkLog').append(el('p', 'acts', r)); $('lifeTalkLog').scrollTop = 1e6; }
  return rows;
}
/** As you arrive, the evening's greeter comes up and says what tonight is: the goal, the five jobs, and that people need talking round. Written, not generated, so it is always clear. */
function greetEve() {
  const g = who(game.sc.greeter), a = g.actor, f = T.walk.feet; today.greeted = true; if (!a || !f) return;
  const ang = T.walk.P?.facing ?? 0, x = f.x + Math.sin(ang) * 3.2, z = f.z + Math.cos(ang) * 3.2, y = groundNear(x, z, f.y);
  if (y != null) { a.x = x; a.z = z; a.y = y; } g.reroute = true; g.greet = { line: welcome(game.sc), t: 0, said: false, at: performance.now() };
}
/** Debug hooks (window.__village.eve): read the evening, judge a line without it counting, say a line for real without the conversation panel, hand over what is owed, jump the clock, pick an evening. */
function eveHooks() {
  const L = SCENARIOS.length;
  return {
    state: () => { const st = game.st; return st && { scenario: game.sc.id, title: game.sc.title, day: clock.day, hour: +clock.hour.toFixed(2), att: { ...st.att }, cold: { ...st.cold }, agreed: { ...st.agreed }, settled: { ...st.settled }, tasks: st.tasks.map((t) => `${t.state === 'done' ? 'done' : t.step}: ${t.text}`), have: st.have.slice(), known: st.known.slice(), jobs: today.event.needs.map((n) => `${n.who} ${n.state}`), attending: people.filter((p) => attends(st, game.sc, p.id, clock.hour)).map((p) => p.id), result: st.result && { total: st.result.total, max: st.result.max, rating: st.result.rating, jobs: st.result.jobs, guests: st.result.guests, goodwill: st.result.goodwill }, card: game.card, news: st.news }; },
    judge: async (id, line) => { const raw = await thinker().judge(judgeMessages(game.st, game.sc, id, line)), out = applyLine(structuredClone(game.st), game.sc, id, { tag: 'say', line, judgment: raw, hour: clock.hour }); return { raw, verdict: out.verdict, delta: out.delta, door: out.door, reveal: out.reveal, steer: out.steer }; }, // a preview: nothing changes
    say: async (id, line, tag = 'say') => { const st = game.st, sc = game.sc; let raw = null; if (tag === 'say') raw = await thinker().judge(judgeMessages(st, sc, id, line)); const ev = applyLine(st, sc, id, { tag, line, judgment: raw, hour: clock.hour });
      if (tag === 'say') game.judged.push({ who: who(id).name, line, raw, verdict: ev.verdict, delta: ev.delta, door: ev.door, att: st.att[id], reveal: ev.reveal, hook: true }); return { raw, verdict: ev.verdict, delta: ev.delta, att: st.att[id], rows: outcomeOf(who(id), ev, false), steer: ev.steer }; },
    deliver: (id) => { const d = deliverable(game.st, game.sc, id); if (!d || isCold(game.st, id, clock.hour)) return null; const ev = deliver(game.st, game.sc, id, d.task, clock.hour); return { line: d.line, rows: outcomeOf(who(id), ev, false), steer: ev.steer }; },
    frames: (n = 1, ms = 100) => { for (let k = 0; k < n; k++) { last = performance.now() - ms; frame(performance.now()); } return +clock.hour.toFixed(3); }, // step the village by hand: a hidden tab draws no frames
    skipTo: (h) => { finishJobs(Math.min(h, EVE.DUSK)); clock.hour = h; showToday(); return clock.hour; },
    scenario: (n) => { clock.hour = EVE.START; startEvening(((n % L) + L) % L); resetWorld(); greetEve(); save(); return game.sc.id; },
    next: () => { nextEvening(); return game.sc.id; }, again: () => { tryAgain(); return game.sc.id; }, options: (id) => eveOptions(game.st, game.sc, id),
    card: () => ($('lifeEnd').hidden ? null : $('lifeEnd').innerText), judged: game.judged, SCENARIOS,
  };
}
$('lifeEndNext').onclick = () => nextEvening(); $('lifeEndAgain').onclick = () => tryAgain();
$('lifeGateGo').onclick = () => { voice.engine.unlock(); arrive(); if (game.on) greetEve(); clock.started = true; PACE.playing = true; pace(); today.laidSig = null; showToday(); $('lifeGate').remove(); paint(); status(); showMind(); }; // the click is also what lets the browser play sound
$('lifeGateRetry').onclick = () => location.reload();

$('lifeModel').append(...Object.entries(MODELS).map(([id, label]) => { const o = el('option', null, label); o.value = id; return o; })); if (!MODELS[mind.model]) { const o = el('option', null, mind.model); o.value = mind.model; $('lifeModel').append(o); } $('lifeModel').value = mind.model;
$('lifeModel').onchange = () => { localStorage.setItem(STORE + ':model3', $('lifeModel').value); const u = new URL(location.href); u.searchParams.delete('model'); u.hash = ''; location.replace(u.href); }; // another model means another wait at the gate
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
  else if (/^[1-4]$/.test(e.key) && !$('lifeTalkInput').value) { const b = $('lifeTalkOptions').children[+e.key - 1]; if (b) { e.preventDefault(); b.click(); } } // a number picks an offered answer, unless you are typing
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
$('lifeReset').onclick = () => { localStorage.removeItem(STORE); if (island()) history.replaceState(null, '', `${location.pathname}${location.search}#asset=${WORLD}&wseed=${newSeed()}`); location.reload(); }; // starting over rolls a new island too
requestAnimationFrame(tick);
prepare().catch((e) => gate.fail(e));
/** Debug hooks for the island's people: counts per level, the story store, and a few handles. */
const popHooks = () => ({ get counts() { const t = isle.tiers; return t ? { people: t.people.length, ...t.stats, extras: extras.length } : null; }, stories: () => isle.stories?.stats(), tiers: () => isle.tiers, crowd: () => isle.crowd?.stats(), TIER, extras, isle });
window.__village = { pop: popHooks(), eve: eveHooks(), game, clock, people, days, nextUp, awake, tradeOf, planPeople, STATS, TIMES, nudge, outcome, news, quest, askErrand, gossip, chatter, today, planDay, arrive, motions, mind, voice, talk, gate, buildProp, THREE, openTalk, closeTalk, sayTo, turn, setVoice, PLACES, BODY };
