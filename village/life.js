// Village life: the clock, who is where, and what their bodies do.
// Everything a villager says, how they sound and how they move comes from a model running in this page:
//   planner.js   a small language model writes each villager's day, and answers when you talk to them
//   voice.js     KittenTTS speaks every line
//   sprong.js    SprongMotion makes every motion from words, when a body needs it: each action, each reaction in a
//                conversation, and walking, standing, talking, sleeping
// This file is the plain part: it waits for the three models, then keeps the clock and walks people between places.
// Nothing is written or animated by hand, so the village does not start until all three models are in.
import * as THREE from 'three';
import { CLIPS } from '../texgen/anim.js';
import { sprongEngine, retarget, makeClip } from '../texgen/sprong.js';
import { PLACES, VILLAGERS, route, zoneOf } from './coast.js';
import { MODELS, DEFAULT_MODEL, makePlanner, hasWebGPU } from './planner.js';
import { makeVoice } from './voice.js';

const $ = (id) => document.getElementById(id), T = window.__texgen, Q = new URLSearchParams(location.search);
const DAWN = 6, DUSK = 22, HOUR = 36; // seconds of real time per village hour by day; the night goes by eight times faster
const STORE = 'village-life-v3', wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const clock = { day: 1, hour: 7.5, speed: 1, started: false };
const people = VILLAGERS.map((v, i) => ({ ...v, i, gesture: null, gestureUntil: 0, then: null, plan: null, next: null, actor: null, entry: null, state: 'idle', walking: 0, detour: null, way: [], side: i % 2 ? 1 : -1, history: [], prompt: '' }));
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };

// ---- the language model: days and answers
const mind = { planner: null, busy: false, note: '', model: Q.get('model') || localStorage.getItem(STORE + ':model') || DEFAULT_MODEL, log: [] };
const modelName = () => MODELS[mind.model] || mind.model;
const thinker = () => (mind.planner ||= makePlanner({ model: mind.model, onStatus: (text, f) => gate.set('mind', f < 1 ? `${Math.round(f * 100)}%` : 'ready', f) }));
/** One villager's day from the model, trying again with another seed when a reply cannot be used. */
async function writeDay(p, day, tries = 5) {
  let error;
  for (let n = 0; n < tries; n++) {
    try {
      const out = await thinker().plan(p, { day: day + n * 1000, yesterday: p.history.slice(-4).join('; ') || null });
      mind.log.push({ who: p.id, day, ok: true, seconds: +out.seconds.toFixed(1), tokens: out.tokens, entries: out.entries.length, raw: out.raw });
      return out.entries;
    } catch (e) { error = e; mind.log.push({ who: p.id, day, ok: false, error: String(e.message || e) }); }
  }
  throw new Error(`${modelName()} could not write a day for ${p.name}: ${error?.message || error}`);
}
/** Everyone's day: into 'today' (takes over at once) or 'next' (waits for dawn). A villager whose day cannot be written keeps the one the model wrote before. */
async function writeDays(day, into) {
  if (mind.busy) return; mind.busy = true; paint();
  for (const p of people) {
    mind.note = `${modelName()} is writing ${p.name}'s day ${day}…`; status();
    try { const plan = await writeDay(p, day, 3); if (into === 'today') { p.plan = plan; p.entry = undefined; } else p.next = plan; } catch (e) { console.warn(e); }
    paint(); save();
  }
  mind.note = ''; mind.busy = false; status(); paint();
}
const save = () => { try { localStorage.setItem(STORE, JSON.stringify({ day: clock.day, model: mind.model, people: Object.fromEntries(people.map((p) => [p.id, { plan: p.plan, history: p.history.slice(-4) }])) })); } catch (e) { /* storage full or off */ } };

// ---- every motion is made from words: one clip per distinct description, shared by everyone who does it
const clipName = (words) => 'life:' + words, promptFor = (words) => `a person ${words}`; // the model was trained on plain descriptions of a person, so the words are phrased as one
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
const entryAt = (plan, hour) => { let e = null; for (const x of plan || []) if (x.hour <= hour) e = x; return e; };
const asleep = (p) => clock.hour >= DUSK || !entryAt(p.plan, clock.hour); // in bed until the first thing they planned
/** Where this villager stands at a place: their own door at home, else a spot of their own in a row there so nobody shares one. */
function spot(p, place) {
  if (place === 'home') return { x: p.home[0], z: p.home[1], ry: p.home[2], zone: p.home[3] };
  const P = PLACES[place], k = (p.i - (people.length - 1) / 2) * (P.spread || 0.85), side = P.ry + Math.PI / 2;
  return { x: P.at[0] + Math.sin(side) * k, z: P.at[1] + Math.cos(side) * k, ry: P.ry, zone: P.zone };
}
/** Told to texgen every frame for each villager: where to go, which clip, what to say. Their mouth moves whenever their voice is heard, and their face shows the mood the language model gave the moment. */
function script(p, a, dt, ctx) {
  const told = act(p, a, dt, ctx); told.speaking = !!p.speaking;
  told.emotion = talk.open && talk.who === p ? p.mood || 'neutral' : p.state === 'sleep' ? 'sleepy' : p.entry?.mood || 'neutral';
  return told;
}
function act(p, a, dt, ctx) {
  if (!clock.started) return { speed: 0, clip: moving(p, BODY.stand) };
  if (talk.open && talk.who === p) { // in conversation: face you; the body does what the model said it does with this line, then listens
    const reacting = p.gesture && performance.now() < p.gestureUntil, words = reacting && CLIPS[clipName(p.gesture)] ? p.gesture : p.speaking ? BODY.talk : BODY.listen;
    return { speed: 0, yaw: Math.atan2(ctx.dx, ctx.dz), clip: moving(p, words), speaking: !!p.speaking };
  }
  const night = asleep(p), entry = night ? null : entryAt(p.plan, clock.hour), place = entry ? entry.place : 'home', to = spot(p, place);
  if (entry !== p.entry) { // something new to do: work out the way there from where they are
    p.entry = entry; p.walking = 0; p.way = route(zoneOf(a.y), to.zone).map(([x, z]) => ({ x: x + (p.i - 3) * 0.3, z }));
    if (entry) { wantMotion(entry.action); p.history.push(`${entry.action} at ${PLACES[entry.place].label}`); if (p.history.length > 8) p.history.shift(); } paint();
  }
  const next = p.way[0] || to, dx = next.x - a.x, dz = next.z - a.z, far = Math.hypot(dx, dz);
  const pace = Math.min(2.2, Math.max(0.5, motions.stride * (a.fig?.R.L || 0.8))); // metres a second for this body, so the feet do not slide
  if (p.way.length && far < 0.7) { p.way.shift(); p.walking = 0; return { speed: pace, yaw: a.yaw, clip: moving(p, BODY.walk) }; }
  if ((p.way.length || far > (p.state === 'walk' ? 0.3 : 0.9)) && p.walking < 40) { // on the way; after 40 s of not getting anywhere they do it where they stand
    p.state = 'walk'; p.walking += dt; let yaw = Math.atan2(dx, dz);
    if (a.blocked) { a.blocked = false; if (p.detour) p.side = -p.side; p.detour = { yaw: a.yaw + p.side * 1.25, t: 0.9 + Math.random() * 0.5 }; } // something in the way: go round it, the other way if that failed
    if (p.detour) { if ((p.detour.t -= dt) <= 0) p.detour = null; else yaw = p.detour.yaw; }
    return { speed: Math.abs(wrapA(yaw - a.yaw)) > 1.2 ? 0.01 : pace, yaw, clip: moving(p, BODY.walk) };
  }
  p.detour = null; p.way = []; p.state = night ? 'sleep' : 'act';
  if (night) return { speed: 0, yaw: to.ry, clip: moving(p, BODY.sleep) };
  return { speed: 0, yaw: to.ry, clip: moving(p, entry.action), say: `${p.name}: ${entry.thought}`, speaking: !!p.speaking };
}

// ---- voices and conversation
const voice = { on: true, note: '', engine: null }, talk = { open: false, who: null, busy: false, logs: new Map() };
voice.engine = makeVoice((note) => { const m = /(\d+)%/.exec(note); gate.set('voice', m ? m[0] : 'starting', m ? +m[1] / 100 : 0.99); });
async function speak(p, text) {
  if (!voice.on) return;
  try { await voice.engine.say(text, { voice: p.voice, speed: p.rate, onStart: (seconds) => { for (const o of people) o.speaking = o === p; p.gestureUntil = Math.max(p.gestureUntil || 0, performance.now() + seconds * 1000 + 600); } }); }
  catch (e) { voice.note = `No voice: ${e.message}`; status(); }
  if (p.speaking) p.speaking = false;
}
function setVoice(on) { voice.on = on; $('lifeVoice').checked = on; if (!on) voice.engine.stop(); } // voices are on at every start; the box mutes for this visit only
const nearest = () => { let best = null; for (const p of people) if (p.actor && (p.near ?? 99) < 3.2 && (!best || p.near < best.near)) best = p; return best; };
function line(who, text, cls) { const log = talk.logs.get(talk.who.id); log.push({ who, text }); const row = el('p', cls); row.append(el('b', null, who === 'you' ? 'You' : talk.who.name), document.createTextNode(' ' + text)); $('lifeTalkLog').append(row); $('lifeTalkLog').scrollTop = 1e6; return row; }
function openTalk(p) {
  talk.open = true; talk.who = p; if (!talk.logs.has(p.id)) talk.logs.set(p.id, []);
  $('lifeTalk').classList.add('open'); document.body.classList.add('talking'); $('lifeTalkWho').textContent = `${p.name}, ${p.role}`; $('lifeTalkLog').textContent = ''; $('lifeTalkOptions').textContent = '';
  for (const h of talk.logs.get(p.id).slice(-6)) { const row = el('p', h.who === 'you' ? 'you' : ''); row.append(el('b', null, h.who === 'you' ? 'You' : p.name), document.createTextNode(' ' + h.text)); $('lifeTalkLog').append(row); }
  $('lifeTalkInput').value = ''; $('lifeTalkInput').focus(); voice.engine.unlock(); voice.engine.stop();
  turn(null); // they speak first, and offer you things to say
}
function closeTalk() {
  const p = talk.who; talk.open = false; $('lifeTalk').classList.remove('open'); document.body.classList.remove('talking'); $('lifeTalkInput').blur(); T.renderer.domElement.focus?.();
  if (p?.then && !asleep(p)) { // what was said changes what they do: a new entry in their day, from now until the next thing they had planned
    const at = p.plan.findIndex((e) => e.hour > clock.hour), entry = { hour: clock.hour, ...p.then, fromTalk: true };
    p.plan.splice(at < 0 ? p.plan.length : at, 0, entry); p.heard = entry; save(); paint();
  }
  if (p) { p.then = null; p.gesture = null; p.mood = null; }
}
const sayTo = (text) => { text = String(text).trim(); return text ? turn(text) : null; };
/** One turn: what you said (null when you have only just walked up) goes to the language model; back come their words, what their body does, what you might say next, and what they will go and do. */
async function turn(text) {
  const p = talk.who; if (talk.busy || !p) return;
  talk.busy = true; $('lifeTalkInput').value = ''; $('lifeTalkOptions').textContent = ''; const history = talk.logs.get(p.id).slice(); if (text != null) line('you', text, 'you');
  const waiting = el('p', 'wait', `${p.name} is thinking…`); $('lifeTalkLog').append(waiting); $('lifeTalkLog').scrollTop = 1e6;
  let reply = null, said = false;
  const onSay = (say) => { // their words are shown and spoken at once; the reaction and your options follow
    said = true; waiting.textContent = 'Thinking of what you might say…'; talk.logs.get(p.id).push({ who: 'them', text: say });
    if (talk.who === p && talk.open) { const row = el('p'); row.append(el('b', null, p.name), document.createTextNode(' ' + say)); $('lifeTalkLog').insertBefore(row, waiting); $('lifeTalkLog').scrollTop = 1e6; }
    speak(p, say);
  };
  for (let tries = 0; tries < 3 && !reply && !said; tries++) {
    try {
      reply = await thinker().chat(p, { doing: p.state === 'sleep' || !p.entry ? 'You were asleep at home.' : `Right now you are at ${PLACES[p.entry.place].label}: ${p.entry.action}. On your mind: "${p.entry.thought}"`,
        time: partOfDay(clock.hour), neighbours: people.filter((o) => o !== p).map((o) => `${o.name} (${o.role})`).join(', '), history, text, onSay });
    } catch (e) { console.warn(e); }
  }
  waiting.remove(); talk.busy = false; mind.lastTurn = reply;
  if (!reply) { if (!said) $('lifeTalkLog').append(el('p', 'wait', `${p.name} did not answer (the language model failed). Try again.`)); return; } // no stand-in words: a line is the model's or it is not said
  if (reply.does) { wantMotion(reply.does, { first: true }); p.gesture = reply.does; p.gestureUntil = Math.max(p.gestureUntil || 0, performance.now() + 5000); } // their reaction is animated now, from the words the model just chose
  p.mood = reply.mood; if (reply.then) p.then = reply.then;
  if (talk.who !== p || !talk.open) return;
  $('lifeTalkLog').append(el('p', 'does', `${p.name} feels ${reply.mood}${reply.does ? ` · ${reply.does}` : ''}`)); if (reply.then) $('lifeTalkLog').append(el('p', 'does', `afterwards: ${reply.then.action} at ${PLACES[reply.then.place].label}`)); $('lifeTalkLog').scrollTop = 1e6;
  for (const option of reply.options) { const b = el('button', null, option); b.onclick = () => turn(option); $('lifeTalkOptions').append(b); }
}

// ---- what you see: the panel, the names over heads, the night
const partOfDay = (h) => (h < 6 ? 'the middle of the night' : h < 9 ? 'early morning' : h < 12 ? 'late morning' : h < 14 ? 'midday' : h < 18 ? 'the afternoon' : h < 21 ? 'the evening' : 'night');
const hhmm = (h) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;
const labels = new Map(), opened = new Set();
const debug = { prompts: localStorage.getItem(STORE + ':prompts') !== '0' }; // show the motion prompt each body is playing
function status() { $('lifeStatus').textContent = [mind.note, voice.note, motions.note].filter(Boolean).join(' · '); }
function paint() {
  const list = $('lifePeople'); list.textContent = '';
  for (const p of people) {
    if (!p.plan) continue;
    const card = el('details', 'person'); card.open = opened.has(p.id); card.ontoggle = () => (card.open ? opened.add(p.id) : opened.delete(p.id));
    const head = el('summary'), doing = p.state === 'sleep' || !p.entry ? 'asleep at home' : p.state === 'walk' ? `walking to ${PLACES[p.entry.place].label}` : `${p.entry.action} · ${PLACES[p.entry.place].label} · ${p.entry.mood || 'neutral'}`;
    head.append(el('b', null, p.name), el('span', 'role', p.role), el('span', 'doing', doing)); if (p.entry && p.state !== 'sleep') head.append(el('q', null, p.entry.thought));
    if (debug.prompts && p.prompt) head.append(el('code', 'prompt', `motion: ${p.prompt}`));
    card.append(head); const day = el('ol', 'plan');
    for (const e of p.plan) { const li = el('li', e === p.entry ? 'now' : '', `${hhmm(e.hour)}  ${PLACES[e.place].label}: ${e.action}`); li.title = e.thought; day.append(li); }
    card.append(day, el('small', null, `Dream: ${p.dream}.`)); list.append(card);
  }
  $('lifeWrite').disabled = mind.busy; $('lifeWrite').textContent = mind.busy ? 'Writing…' : 'Write new days';
}
const _v = new THREE.Vector3();
function placeLabels() {
  const canvas = T.renderer.domElement, box = canvas.getBoundingClientRect();
  for (const p of people) {
    let tag = labels.get(p.id); if (!tag) { tag = el('div', 'nametag'); tag.append(el('b', null, p.name), el('code')); $('lifeTags').append(tag); labels.set(p.id, tag); }
    const a = p.actor; if (!a) { tag.style.display = 'none'; continue; }
    const code = tag.lastChild, text = debug.prompts ? p.prompt : ''; if (code.textContent !== text) code.textContent = text;
    _v.set(a.x, a.y + (a.fig?.R.H || a.tall || 1.6) + 0.3, a.z).project(T.camera);
    const seen = _v.z < 1 && Math.abs(_v.x) < 1.05 && Math.abs(_v.y) < 1.05; tag.style.display = seen ? '' : 'none';
    if (seen) tag.style.transform = `translate(-50%, -100%) translate(${box.left + (_v.x * 0.5 + 0.5) * box.width}px, ${box.top + (0.5 - _v.y * 0.5) * box.height}px)`;
  }
}

// ---- time
function adopt() { // the world is rebuilt whenever it is shown again: find the villagers' actors each time
  for (const p of people) { const a = T.actors.find((x) => x.def.kind === 'npc' && x.def.personName === p.name); if (a && a !== p.actor) { p.actor = a; p.entry = undefined; a.script = (actor, dt, ctx) => script(p, actor, dt, ctx); } else if (!a) p.actor = null; }
}
let last = performance.now(), painted = 0, wroteFor = 0;
function tick(now) {
  requestAnimationFrame(tick);
  const dt = Math.min(0.1, (now - last) / 1000); last = now; adopt(); if (!clock.started) return;
  const night = clock.hour >= DUSK || clock.hour < DAWN;
  if (people.some((p) => p.actor)) clock.hour += (dt * clock.speed * (night ? 8 : 1)) / HOUR;
  if (clock.hour >= 24) clock.hour -= 24;
  if (night && !wroteFor && clock.hour >= DUSK) { wroteFor = clock.day + 1; writeDays(clock.day + 1, 'next'); } // tomorrow is written overnight
  if (clock.hour >= DAWN && clock.hour < DAWN + 0.2 && tick.was > DAWN + 1) { clock.day++; wroteFor = 0; for (const p of people) { if (p.next) { p.plan = p.next; p.next = null; } p.entry = undefined; } save(); paint(); }
  tick.was = clock.hour;
  const dark = clock.hour < 5 || clock.hour >= 22 ? 1 : clock.hour < 7 ? (7 - clock.hour) / 2 : clock.hour > 19.5 ? (clock.hour - 19.5) / 2.5 : 0;
  $('lifeNight').style.opacity = (dark * 0.55).toFixed(3); $('lifeClock').textContent = `Day ${clock.day} · ${hhmm(clock.hour)}`;
  for (const p of people) { // how far each is from you; walk up and they say what is on their mind, once
    const a = p.actor, f = T.walk.feet; p.near = a && T.walk.on && Math.abs(f.y - a.y) < 2 ? Math.hypot(f.x - a.x, f.z - a.z) : 99;
    if (p.near < 2.7 && p.state === 'act' && p.entry && p.heard !== p.entry && !talk.open) { p.heard = p.entry; speak(p, p.entry.thought); }
  }
  const by = talk.open ? null : nearest(); $('lifeTalkHint').textContent = by ? `Press E (or click here) to talk to ${by.name}` : ''; $('lifeTalkHint').hidden = !by;
  if (talk.open && (talk.who.near ?? 99) > 5) closeTalk(); // walked away
  placeLabels(); if (now - painted > 1000) { painted = now; paint(); }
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
  await thinker().load(); gate.set('mind', 'ready', 1); localStorage.setItem(STORE + ':model', mind.model);
  let saved = null; try { saved = JSON.parse(localStorage.getItem(STORE) || 'null'); } catch (e) { /* unreadable: write new days */ }
  const kept = saved && saved.model === mind.model && people.every((p) => saved.people?.[p.id]?.plan?.length >= 4); // days this same model wrote before are picked up where they were left
  if (kept) clock.day = saved.day || 1;
  for (const [n, p] of people.entries()) {
    gate.set('days', `${p.name} (${n + 1} of ${people.length})`, n / people.length);
    if (kept) { p.plan = saved.people[p.id].plan; p.history = saved.people[p.id].history || []; } else p.plan = await writeDay(p, clock.day);
  }
  gate.set('days', 'written', 1); save();
  await voiceIn; await settled(); if (motions.error) throw new Error(`The motion model did not load: ${motions.error.message}`);
  for (const words of Object.values(BODY)) if (!CLIPS[clipName(words)]) throw new Error(`The motion model could not animate “${words}”.`);
  gate.set('moves', `${motions.made} made`, 1);
  $('lifeGateGo').hidden = false; $('lifeGateGo').focus();
}
$('lifeGateGo').onclick = () => { voice.engine.unlock(); clock.started = true; $('lifeGate').remove(); paint(); status(); }; // the click is also what lets the browser play sound
$('lifeGateRetry').onclick = () => location.reload();

$('lifeModel').append(...Object.entries(MODELS).map(([id, label]) => { const o = el('option', null, label); o.value = id; return o; })); if (!MODELS[mind.model]) { const o = el('option', null, mind.model); o.value = mind.model; $('lifeModel').append(o); } $('lifeModel').value = mind.model;
$('lifeModel').onchange = () => { localStorage.setItem(STORE + ':model', $('lifeModel').value); const u = new URL(location.href); u.searchParams.delete('model'); u.hash = ''; location.replace(u.href); }; // another model means another wait at the gate
$('lifeWrite').onclick = () => writeDays(clock.day, 'today');
for (const b of document.querySelectorAll('#lifeSpeed button')) b.onclick = () => { clock.speed = +b.dataset.speed; for (const o of document.querySelectorAll('#lifeSpeed button')) o.classList.toggle('on', o === b); };
// Walk among them, or watch the whole island from above (texgen's own orbit camera).
$('lifeView').onclick = () => { const above = T.walk.on; T.setWalk(!above); if (above) { T.camera.position.set(6, 36, 54); T.controls.target.set(0, 2, 8); T.controls.update(); } $('lifeView').textContent = above ? 'Walk' : 'From above'; };
$('lifeVoice').checked = voice.on; $('lifeVoice').onchange = () => setVoice($('lifeVoice').checked);
$('lifePrompts').checked = debug.prompts; $('lifePrompts').onchange = () => { debug.prompts = $('lifePrompts').checked; localStorage.setItem(STORE + ':prompts', debug.prompts ? '1' : '0'); paint(); };
addEventListener('keydown', (e) => { // E (or Enter) beside someone starts a conversation; away from people E is still texgen's own action key
  if ((e.code !== 'KeyE' && e.key !== 'Enter') || e.repeat || !clock.started || talk.open || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(document.activeElement?.tagName || '') || document.querySelector('dialog[open]')) return;
  const p = nearest(); if (p) { e.preventDefault(); e.stopImmediatePropagation(); openTalk(p); }
}, true);
$('lifeTalkHint').onclick = () => { const p = nearest(); if (p) openTalk(p); };
for (const type of ['keydown', 'keyup', 'keypress']) $('lifeTalkInput').addEventListener(type, (e) => { // typing must not walk the player about
  e.stopPropagation(); if (type !== 'keydown') return;
  if (e.key === 'Enter') sayTo($('lifeTalkInput').value); else if (e.key === 'Escape') closeTalk();
});
$('lifeTalkClose').onclick = closeTalk;
{ const keys = document.querySelector('#hud .keys'); if (keys) keys.textContent = keys.textContent.replace('E act', 'E talk / act'); }
{ // speaking instead of typing, where the browser can listen (its own speech recognition, which may use an online service)
  const Hear = window.SpeechRecognition || window.webkitSpeechRecognition, mic = $('lifeTalkMic');
  if (!Hear) mic.hidden = true; else mic.onclick = () => { const r = new Hear(); r.lang = 'en-US'; r.interimResults = false; mic.classList.add('on'); r.onresult = (e) => sayTo(e.results[0][0].transcript); r.onend = r.onerror = () => mic.classList.remove('on'); r.start(); };
}
$('lifeReset').onclick = () => { localStorage.removeItem(STORE); location.reload(); };
requestAnimationFrame(tick);
prepare().catch((e) => gate.fail(e));
window.__village = { clock, people, motions, mind, voice, talk, gate, writeDays, openTalk, closeTalk, sayTo, turn, setVoice, PLACES, BODY };
