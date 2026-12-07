// Village life: the clock, who is where, and what their bodies do.
// Three parts work together, each doing only what it is good at:
//   planner.js   a small language model writes each villager's day (or the days written by hand, until it has)
//   this file    a plain scheduler walks them from place to place as the hours pass
//   voice.js     KittenTTS gives them a voice when you walk up, and when you talk with them
//   sprong.js    SprongMotion turns each action's few words ("kneels and digs") into a motion, retargeted to the figure
import * as THREE from 'three';
import { CLIPS } from '../texgen/anim.js';
import { sprongEngine, makeClip } from '../texgen/sprong.js';
import { PLACES, VILLAGERS, route, zoneOf } from './coast.js';
import { MODELS, DEFAULT_MODEL, makePlanner, writtenPlan, hasWebGPU } from './planner.js';
import { makeVoice } from './voice.js';

const $ = (id) => document.getElementById(id), T = window.__texgen, Q = new URLSearchParams(location.search);
const DAWN = 6, DUSK = 22, HOUR = 36; // seconds of real time per village hour by day; the night goes by eight times faster
const STORE = 'village-life-v1', WALK = 1.45, wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const clock = { day: 1, hour: 7.5, speed: 1 };
const people = VILLAGERS.map((v, i) => ({ ...v, i, plan: writtenPlan(v.id), by: 'hand', next: null, actor: null, entry: null, state: 'idle', walking: 0, detour: null, way: [], side: i % 2 ? 1 : -1, history: [] }));

// ---- what was saved: the day reached and the days the model wrote
try {
  const saved = JSON.parse(localStorage.getItem(STORE) || 'null');
  if (saved) { clock.day = saved.day || 1; for (const p of people) { const s = saved.people?.[p.id]; if (s?.plan?.length) { p.plan = s.plan; p.by = s.by || 'hand'; p.history = s.history || []; } } }
} catch (e) { /* nothing saved, or not readable: start fresh */ }
const save = () => { try { localStorage.setItem(STORE, JSON.stringify({ day: clock.day, people: Object.fromEntries(people.map((p) => [p.id, { plan: p.plan, by: p.by, history: p.history.slice(-3) }])) })); } catch (e) { /* storage full or off */ } };

// ---- actions become motions: one generated clip per distinct action, shared by everyone who does it
const clipName = (action) => 'life:' + action, STANDIN = [[/sleep|lies|nap/, 'sleep'], [/sit|rest/, 'sit'], [/wave|greet/, 'wave'], [/talk|chat|tell/, 'talk'], [/look|watch|stand|think/, 'idle']];
const standIn = (action) => { for (const [re, name] of STANDIN) if (re.test(action) && CLIPS[name]) return name; return CLIPS.work ? 'work' : 'idle'; };
const motions = { engine: null, queue: [], asked: new Set(), made: 0, failed: 0, busy: false, note: '' };
function wantMotion(action) { if (motions.asked.has(action)) return; motions.asked.add(action); motions.queue.push(action); pump(); }
async function pump() {
  if (motions.busy || Q.has('nomotion')) return; motions.busy = true;
  try {
    motions.engine ||= sprongEngine((p) => { motions.note = p.stage === 'download' ? `Downloading the motion model: ${Math.round((100 * p.got) / p.total)}%` : 'Starting the motion model…'; status(); });
    await motions.engine.load();
    while (motions.queue.length) {
      const action = motions.queue.shift(); motions.note = `Animating “${action}”…`; status();
      try { // the model was trained on plain descriptions of a person, so the action is phrased as one
        const motion = await motions.engine.generate({ prompt: `a person ${action}`, seconds: 4, seed: 1 + (hash(action) % 9973), loop: true });
        CLIPS[clipName(action)] = makeClip(motion, { label: action, loop: true }); motions.made++;
      } catch (e) { motions.failed++; console.warn('No motion for', action, e); }
    }
    motions.note = '';
  } catch (e) { motions.note = `The motion model did not load (${e.message}); villagers use their built-in gestures.`; motions.queue.length = 0; }
  motions.busy = false; status();
}
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };

// ---- the scheduler
const entryAt = (plan, hour) => { let e = null; for (const x of plan) if (x.hour <= hour) e = x; return e; };
const asleep = (p) => clock.hour >= DUSK || !entryAt(p.plan, clock.hour); // in bed until the first thing they planned
/** Where this villager stands at a place: their own door at home, else a spot of their own in a row there so nobody shares one. */
function spot(p, place) {
  if (place === 'home') return { x: p.home[0], z: p.home[1], ry: p.home[2], zone: p.home[3] };
  const P = PLACES[place], k = (p.i - (people.length - 1) / 2) * (P.spread || 0.85), side = P.ry + Math.PI / 2;
  return { x: P.at[0] + Math.sin(side) * k, z: P.at[1] + Math.cos(side) * k, ry: P.ry, zone: P.zone };
}
function script(p, a, dt, ctx) {
  if (talk.open && talk.who === p) return { speed: 0, yaw: Math.atan2(ctx.dx, ctx.dz), clip: p.speaking && CLIPS.talk ? 'talk' : 'idle', speaking: !!p.speaking }; // in conversation: stand and face you
  const night = asleep(p), entry = night ? null : entryAt(p.plan, clock.hour), place = entry ? entry.place : 'home', to = spot(p, place);
  if (entry !== p.entry) { // something new to do: work out the way there from where they are
    p.entry = entry; p.walking = 0; p.way = route(zoneOf(a.y), to.zone).map(([x, z]) => ({ x: x + (p.i - 3) * 0.3, z }));
    if (entry) { wantMotion(entry.action); p.history.push(`${entry.action} at ${PLACES[entry.place].label}`); if (p.history.length > 8) p.history.shift(); } paint();
  }
  const next = p.way[0] || to, dx = next.x - a.x, dz = next.z - a.z, far = Math.hypot(dx, dz);
  if (p.way.length && far < 0.7) { p.way.shift(); p.walking = 0; return { speed: WALK, yaw: a.yaw }; }
  if ((p.way.length || far > (p.state === 'walk' ? 0.3 : 0.9)) && p.walking < 40) { // on the way; after 40 s of not getting anywhere they do it where they stand
    p.state = 'walk'; p.walking += dt; let yaw = Math.atan2(dx, dz);
    if (a.blocked) { a.blocked = false; if (p.detour) p.side = -p.side; p.detour = { yaw: a.yaw + p.side * 1.25, t: 0.9 + Math.random() * 0.5 }; } // something in the way: go round it, the other way if that failed
    if (p.detour) { if ((p.detour.t -= dt) <= 0) p.detour = null; else yaw = p.detour.yaw; }
    return { speed: Math.abs(wrapA(yaw - a.yaw)) > 1.2 ? 0.01 : WALK * (p.id === 'ash' ? 0.75 : p.id === 'pip' ? 1.2 : 1), yaw };
  }
  p.detour = null; p.way = []; p.state = night ? 'sleep' : 'act';
  if (night) return { speed: 0, yaw: to.ry, clip: CLIPS.sleep ? 'sleep' : 'idle', say: `${p.name} is asleep.` };
  const name = clipName(entry.action);
  return { speed: 0, yaw: to.ry, clip: CLIPS[name] ? name : standIn(entry.action), say: `${p.name}: ${entry.thought}`, speaking: !!p.speaking };
}

// ---- the language model
const mind = { planner: null, busy: false, note: '', model: Q.get('model') || localStorage.getItem(STORE + ':model') || DEFAULT_MODEL, log: [] };
const thinker = () => (mind.planner ||= makePlanner({ model: mind.model, onStatus: (text, f) => { mind.note = f < 1 ? `Fetching ${MODELS[mind.model] || mind.model}: ${Math.round(f * 100)}%` : ''; status(); } }));
async function writeDays(day, into) {
  if (mind.busy) return; mind.busy = true; paint();
  try {
    await thinker().load(); localStorage.setItem(STORE + ':model', mind.model);
    for (const p of people) {
      mind.note = `${MODELS[mind.model] || mind.model} is writing ${p.name}'s day ${day}…`; status();
      for (let tries = 0; tries < 2; tries++) {
        try {
          const out = await mind.planner.plan(p, { day: day + tries * 1000, yesterday: p.history.slice(-4).join('; ') || null });
          mind.log.push({ who: p.id, day, ok: true, seconds: +out.seconds.toFixed(1), tokens: out.tokens, entries: out.entries.length, raw: out.raw });
          if (into === 'today') { p.plan = out.entries; p.by = 'model'; p.entry = undefined; } else p.next = out.entries;
          for (const e of out.entries) wantMotion(e.action);
          break;
        } catch (e) { mind.log.push({ who: p.id, day, ok: false, error: String(e.message || e) }); }
      }
      paint(); save();
    }
    mind.note = '';
  } catch (e) { mind.note = `The language model did not load: ${e.message}`; console.warn(e); }
  mind.busy = false; status(); paint();
}

// ---- voices and conversation
const voice = { on: false, note: '', engine: null }, talk = { open: false, who: null, busy: false, logs: new Map() };
voice.engine = makeVoice((note) => { voice.note = note; status(); });
async function speak(p, text) {
  if (!voice.on) return;
  try { await voice.engine.say(text, { voice: p.voice, speed: p.rate, onStart: () => { for (const o of people) o.speaking = o === p; } }); }
  catch (e) { voice.note = `No voice: ${e.message}`; status(); }
  if (p.speaking) p.speaking = false;
}
function setVoice(on) {
  voice.on = on; $('lifeVoice').checked = on; localStorage.setItem(STORE + ':voice', on ? '1' : '');
  if (on) { voice.note = 'Starting the voice model…'; status(); voice.engine.load().then(() => { voice.note = ''; status(); }, (e) => { voice.note = `The voice model did not load: ${e.message}`; voice.on = false; $('lifeVoice').checked = false; status(); }); } else voice.engine.stop();
}
const nearest = () => { let best = null; for (const p of people) if (p.actor && p.state !== 'walk' && (p.near ?? 99) < 3.2 && (!best || p.near < best.near)) best = p; return best; };
function line(who, text, cls) { const log = talk.logs.get(talk.who.id); log.push({ who, text }); const row = el('p', cls); row.append(el('b', null, who === 'you' ? 'You' : talk.who.name), document.createTextNode(' ' + text)); $('lifeTalkLog').append(row); $('lifeTalkLog').scrollTop = 1e6; return row; }
function openTalk(p) {
  talk.open = true; talk.who = p; if (!talk.logs.has(p.id)) talk.logs.set(p.id, []);
  $('lifeTalk').classList.add('open'); document.body.classList.add('talking'); $('lifeTalkWho').textContent = `${p.name}, ${p.role}`; $('lifeTalkLog').textContent = '';
  for (const h of talk.logs.get(p.id).slice(-6)) { const row = el('p', h.who === 'you' ? 'you' : ''); row.append(el('b', null, h.who === 'you' ? 'You' : p.name), document.createTextNode(' ' + h.text)); $('lifeTalkLog').append(row); }
  $('lifeTalkLoad').hidden = !!mind.planner?.ready || !hasWebGPU(); $('lifeTalkInput').value = ''; $('lifeTalkInput').focus(); voice.engine.unlock?.();
}
function closeTalk() { talk.open = false; $('lifeTalk').classList.remove('open'); document.body.classList.remove('talking'); $('lifeTalkInput').blur(); T.renderer.domElement.focus?.(); }
async function sayTo(text) {
  const p = talk.who; text = text.trim(); if (!text || talk.busy || !p) return;
  talk.busy = true; $('lifeTalkInput').value = ''; const history = talk.logs.get(p.id).slice(); line('you', text, 'you');
  const waiting = el('p', 'wait', `${p.name} is thinking…`); $('lifeTalkLog').append(waiting);
  let reply;
  try {
    if (mind.planner?.ready) reply = await mind.planner.chat(p, { doing: p.state === 'sleep' || !p.entry ? 'You were asleep at home.' : `Right now you are at ${PLACES[p.entry.place].label}: ${p.entry.action}. On your mind: "${p.entry.thought}"`, time: partOfDay(clock.hour), neighbours: people.filter((o) => o !== p).map((o) => `${o.name} (${o.role})`).join(', '), history, text });
    else reply = p.entry && p.state !== 'sleep' ? p.entry.thought : 'Mmm… let me sleep.'; // without the language model they can only say what is on their mind
  } catch (e) { reply = p.entry?.thought || 'Hm.'; console.warn(e); }
  waiting.remove(); talk.busy = false;
  if (talk.who === p) line('them', reply, ''); else talk.logs.get(p.id).push({ who: 'them', text: reply });
  speak(p, reply);
}

// ---- what you see: the panel, the names over heads, the night
const partOfDay = (h) => (h < 6 ? 'the middle of the night' : h < 9 ? 'early morning' : h < 12 ? 'late morning' : h < 14 ? 'midday' : h < 18 ? 'the afternoon' : h < 21 ? 'the evening' : 'night');
const hhmm = (h) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const labels = new Map(), opened = new Set();
function status() { $('lifeStatus').textContent = [mind.note, voice.note, motions.note || (motions.asked.size ? `${motions.made} of ${motions.asked.size} actions animated from text` : '')].filter(Boolean).join(' · '); }
function paint() {
  const list = $('lifePeople'); list.textContent = '';
  for (const p of people) {
    const card = el('details', 'person'); card.open = opened.has(p.id); card.ontoggle = () => (card.open ? opened.add(p.id) : opened.delete(p.id));
    const head = el('summary'), doing = p.state === 'sleep' || !p.entry ? 'asleep at home' : p.state === 'walk' ? `walking to ${PLACES[p.entry.place].label}` : `${p.entry.action} · ${PLACES[p.entry.place].label}`;
    head.append(el('b', null, p.name), el('span', 'role', p.role), el('span', 'doing', doing)); if (p.entry && p.state !== 'sleep') head.append(el('q', null, p.entry.thought));
    card.append(head); const day = el('ol', 'plan');
    for (const e of p.plan) { const li = el('li', e === p.entry ? 'now' : '', `${hhmm(e.hour)}  ${PLACES[e.place].label}: ${e.action}`); li.title = e.thought; if (CLIPS[clipName(e.action)]) li.classList.add('moved'); day.append(li); }
    card.append(day, el('small', null, p.by === 'model' ? `Day written by ${MODELS[mind.model] || mind.model}. Dream: ${p.dream}.` : `Day written by hand. Dream: ${p.dream}.`)); list.append(card);
  }
  $('lifeWrite').disabled = mind.busy || !hasWebGPU(); $('lifeWrite').textContent = mind.busy ? 'Writing…' : people.some((p) => p.by === 'model') ? 'Write new days' : 'Let a language model write their days';
}
const _v = new THREE.Vector3();
function placeLabels() {
  const canvas = T.renderer.domElement, box = canvas.getBoundingClientRect();
  for (const p of people) {
    let tag = labels.get(p.id); if (!tag) { tag = el('div', 'nametag', p.name); $('lifeTags').append(tag); labels.set(p.id, tag); }
    const a = p.actor; if (!a) { tag.style.display = 'none'; continue; }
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
  const dt = Math.min(0.1, (now - last) / 1000); last = now; adopt();
  const night = clock.hour >= DUSK || clock.hour < DAWN;
  if (people.some((p) => p.actor)) clock.hour += (dt * clock.speed * (night ? 8 : 1)) / HOUR;
  if (clock.hour >= 24) clock.hour -= 24;
  if (night && !wroteFor && clock.hour >= DUSK && mind.planner?.ready) { wroteFor = clock.day + 1; writeDays(clock.day + 1, 'next'); } // tomorrow is written overnight
  if (clock.hour >= DAWN && clock.hour < DAWN + 0.2 && tick.was > DAWN + 1) { clock.day++; wroteFor = 0; for (const p of people) { if (p.next) { p.plan = p.next; p.next = null; p.by = 'model'; } p.entry = undefined; } save(); paint(); }
  tick.was = clock.hour;
  const dark = clock.hour < 5 || clock.hour >= 22 ? 1 : clock.hour < 7 ? (7 - clock.hour) / 2 : clock.hour > 19.5 ? (clock.hour - 19.5) / 2.5 : 0;
  $('lifeNight').style.opacity = (dark * 0.55).toFixed(3); $('lifeClock').textContent = `Day ${clock.day} · ${hhmm(clock.hour)}`;
  for (const p of people) { // how far each is from you; walk up and they say what is on their mind, once
    const a = p.actor, f = T.walk.feet; p.near = a && T.walk.on && Math.abs(f.y - a.y) < 2 ? Math.hypot(f.x - a.x, f.z - a.z) : 99;
    if (p.near < 2.7 && p.state === 'act' && p.entry && p.heard !== p.entry && voice.on && !talk.open) { p.heard = p.entry; speak(p, p.entry.thought); }
  }
  const by = talk.open ? null : nearest(); $('lifeTalkHint').textContent = by ? `Enter: talk to ${by.name}` : ''; $('lifeTalkHint').hidden = !by;
  if (talk.open && (talk.who.near ?? 99) > 5) closeTalk(); // walked away
  placeLabels(); if (now - painted > 1000) { painted = now; paint(); }
}

$('lifeModel').append(...Object.entries(MODELS).map(([id, label]) => { const o = el('option', null, label); o.value = id; return o; })); if (!MODELS[mind.model]) { const o = el('option', null, mind.model); o.value = mind.model; $('lifeModel').append(o); } $('lifeModel').value = mind.model;
$('lifeModel').onchange = () => { if (mind.busy) { $('lifeModel').value = mind.model; return; } mind.model = $('lifeModel').value; mind.planner = null; };
$('lifeWrite').onclick = () => writeDays(clock.day, 'today');
if (!hasWebGPU()) $('lifeWrite').title = 'This browser has no WebGPU, which the language model needs.';
for (const b of document.querySelectorAll('#lifeSpeed button')) b.onclick = () => { clock.speed = +b.dataset.speed; for (const o of document.querySelectorAll('#lifeSpeed button')) o.classList.toggle('on', o === b); };
// Walk among them, or watch the whole island from above (texgen's own orbit camera).
$('lifeView').onclick = () => { const above = T.walk.on; T.setWalk(!above); if (above) { T.camera.position.set(6, 36, 54); T.controls.target.set(0, 2, 8); T.controls.update(); } $('lifeView').textContent = above ? 'Walk' : 'From above'; };
$('lifeVoice').onchange = () => setVoice($('lifeVoice').checked);
if (localStorage.getItem(STORE + ':voice')) setVoice(true);
addEventListener('keydown', (e) => { // Enter beside someone starts a conversation
  if (e.key !== 'Enter' || talk.open || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(document.activeElement?.tagName || '') || document.querySelector('dialog[open]')) return;
  const p = nearest(); if (p) { e.preventDefault(); e.stopImmediatePropagation(); openTalk(p); }
}, true);
for (const type of ['keydown', 'keyup', 'keypress']) $('lifeTalkInput').addEventListener(type, (e) => { // typing must not walk the player about
  e.stopPropagation(); if (type !== 'keydown') return;
  if (e.key === 'Enter') sayTo($('lifeTalkInput').value); else if (e.key === 'Escape') closeTalk();
});
$('lifeTalkClose').onclick = closeTalk;
$('lifeTalkLoad').onclick = async () => { $('lifeTalkLoad').disabled = true; try { await thinker().load(); $('lifeTalkLoad').hidden = true; localStorage.setItem(STORE + ':model', mind.model); } catch (e) { mind.note = `The language model did not load: ${e.message}`; status(); } $('lifeTalkLoad').disabled = false; paint(); };
{ // speaking instead of typing, where the browser can listen (its own speech recognition, which may use an online service)
  const Hear = window.SpeechRecognition || window.webkitSpeechRecognition, mic = $('lifeTalkMic');
  if (!Hear) mic.hidden = true; else mic.onclick = () => { const r = new Hear(); r.lang = 'en-US'; r.interimResults = false; mic.classList.add('on'); r.onresult = (e) => sayTo(e.results[0][0].transcript); r.onend = r.onerror = () => mic.classList.remove('on'); r.start(); };
}
$('lifeReset').onclick = () => { localStorage.removeItem(STORE); location.reload(); };
for (const p of people) for (const e of p.plan) wantMotion(e.action);
paint(); status(); requestAnimationFrame(tick);
window.__village = { clock, people, motions, mind, voice, talk, writeDays, openTalk, sayTo, setVoice, PLACES };
