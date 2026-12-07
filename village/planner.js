// A villager's day, written by a small language model running in the browser (WebLLM on WebGPU; the library is
// vendored in vendor/web-llm, the model is fetched from Hugging Face on first use and cached by the browser).
// The model only writes: who goes where at what hour, doing what, thinking what. The output is held to a JSON
// schema while it is generated, then checked again here, because a model this small still wanders.
import { PLACES } from './coast.js';

export const MODELS = {
  'LFM2.5-1.2B-Instruct-q4f16_1-MLC': 'LFM2.5 1.2B',
  'Qwen3-0.6B-q4f16_1-MLC': 'Qwen3 0.6B',
  'LFM2.5-350M-q4f16_1-MLC': 'LFM2.5 350M',
  'Qwen3.5-0.8B-q4f16_1-MLC': 'Qwen3.5 0.8B',
  'gemma3-1b-it-q4f16_1-MLC': 'Gemma 3 1B',
  'Llama-3.2-1B-Instruct-q4f16_1-MLC': 'Llama 3.2 1B',
};
export const DEFAULT_MODEL = 'LFM2.5-1.2B-Instruct-q4f16_1-MLC'; // of those tried, the most varied days, about 3 s each
const PLACE_IDS = Object.keys(PLACES);

const SCHEMA = { type: 'object', properties: { day: { type: 'array', minItems: 6, maxItems: 8, items: { type: 'object',
  properties: { hour: { type: 'integer', minimum: 6, maximum: 21 }, place: { type: 'string', enum: PLACE_IDS }, action: { type: 'string', maxLength: 40 }, thought: { type: 'string', maxLength: 90 } },
  required: ['hour', 'place', 'action', 'thought'] } } }, required: ['day'] };

const SYSTEM = `You write one day in the life of one villager on a small island with a harbour. Reply with JSON only.
"day" is a list of 6 to 8 entries in order of time, spread from early morning to night. Each entry has:
- "hour": a whole hour from 6 to 21, later than the entry before it.
- "place": one of ${PLACE_IDS.join(', ')}. Use at least four different places. The first and last entries are at home.
- "action": what their body does there, 2 to 5 words starting with a verb, something a mime could act out. Pick what fits their work and mood, from movements like: sweeps, hammers, saws, digs, rows, pulls a rope, lifts a box, carries a basket, picks flowers, stirs a pot, waves, bows, dances, stretches, sits down, kneels, crouches, climbs, throws a stone, points ahead, looks around, claps, jumps, marches. No names, no speech. Do not repeat an action.
- "thought": one short sentence they might say out loud, in their own voice, about their work, a neighbour, the weather or their dream. Each thought is different.`;

export const hasWebGPU = () => typeof navigator !== 'undefined' && !!navigator.gpu;

/** Make what the model wrote safe to act on: real places, rising hours over the whole day, short plain actions, home at the end. Throws if too little is left. */
export function tidyPlan(raw) {
  const list = Array.isArray(raw?.day) ? raw.day : [], out = []; let last = 5;
  for (const e of list) {
    if (!e || !PLACES[e.place]) continue;
    const hour = Math.max(last + 1, Math.min(21, Math.round(+e.hour) || last + 1)); if (hour > 21) break;
    const action = String(e.action || '').replace(/["“”.!]/g, '').replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 40), thought = String(e.thought || '').replace(/\s+/g, ' ').trim().slice(0, 110);
    if (!/^[a-z]{3,}/.test(action) || out.some((o) => o.action === action && o.place === e.place)) continue;
    out.push({ hour, place: e.place, action, thought }); last = hour;
  }
  if (out.length < 4) throw new Error('The plan had too few usable entries.');
  const first = out[0].hour, end = out[out.length - 1].hour;
  if (end < 19) for (const e of out) e.hour = Math.round(first + ((e.hour - first) * (20 - first)) / Math.max(1, end - first)); // a day that stops at lunch is stretched to the evening
  out[out.length - 1].place = 'home';
  return out;
}

/** The JSON object in a reply, without a thinking block or stray words round it. */
export const jsonIn = (text) => { const t = String(text).replace(/<think>[\s\S]*?(<\/think>|$)/g, ''), a = t.indexOf('{'), b = t.lastIndexOf('}'); return a >= 0 && b > a ? t.slice(a, b + 1) : t; };

/** A spoken reply from what the model wrote: no thinking block, name tag, stage directions or quotes, and it ends on a whole sentence. */
export function tidyReply(text, name = '') {
  let t = String(text).replace(/<think>[\s\S]*?(<\/think>|$)/g, '').replace(/\*[^*]*\*|\([^)]*\)|\[[^\]]*\]/g, ' ').replace(/\s+/g, ' ').trim();
  if (name) t = t.replace(new RegExp(`^${name}\\s*:\\s*`, 'i'), '');
  t = t.replace(/^["“']+|["”']+$/g, '').trim();
  if (t.length > 220) { const cut = t.slice(0, 220), end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? ')); t = end > 40 ? cut.slice(0, end + 1) : cut.replace(/\s+\S*$/, '') + '…'; }
  return t || 'Hm.';
}

/** load() fetches the model; plan(villager, { day, yesterday }) writes one day. onStatus(text, fraction) reports the download. */
export function makePlanner({ model = DEFAULT_MODEL, onStatus = () => {} } = {}) {
  let engine = null, loading = null, line = Promise.resolve();
  const inTurn = (fn) => { const run = line.then(fn, fn); line = run.catch(() => {}); return run; }; // one request at a time: the engine holds a single conversation state
  const load = () => (loading ||= (async () => {
    if (!hasWebGPU()) throw new Error('This browser has no WebGPU, which the language model needs.');
    const webllm = await import('./vendor/web-llm/index.js');
    engine = await webllm.CreateMLCEngine(model, { initProgressCallback: (p) => onStatus(p.text, p.progress) });
  })().catch((e) => { loading = null; throw e; }));
  const plan = (v, o) => inTurn(() => writePlan(v, o)), chat = (v, o) => inTurn(() => answer(v, o));
  async function writePlan(v, { day = 1, yesterday = null } = {}) {
    await load();
    const user = `Villager: ${v.name}, ${v.role}. Nature: ${v.nature}. Their dream: ${v.dream}. This is day ${day}.${yesterday ? ` Yesterday they: ${yesterday}.` : ''} Write today's entries.${/^Qwen3/.test(model) ? ' /no_think' : ''}`;
    const request = { messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: user }], temperature: 0.9, top_p: 0.95, max_tokens: 800, seed: (day * 7919 + v.name.length * 104729) >>> 0, response_format: { type: 'json_object', schema: JSON.stringify(SCHEMA) } };
    const started = performance.now(); let out;
    try { out = await engine.chat.completions.create({ ...request, extra_body: { enable_thinking: false } }); } // Qwen3 thinks aloud unless told not to; other models may refuse the field
    catch (e) { out = await engine.chat.completions.create(request); }
    const text = out.choices[0].message.content, entries = tidyPlan(JSON.parse(jsonIn(text)));
    return { entries, seconds: (performance.now() - started) / 1000, tokens: out.usage?.completion_tokens ?? null, raw: text };
  }
  /** What this villager says back. doing: what they are in the middle of; neighbours: who else lives here; history: [{ who: 'you' | 'them', text }]; text: what was just said to them. */
  async function answer(v, { doing = '', time = '', neighbours = 'the other islanders', history = [], text }) {
    await load();
    const system = `You are ${v.name}, ${v.role} on a small island with a harbour. You are ${v.nature}. Your dream is ${v.dream}. Your neighbours are ${neighbours}. It is ${time}. ${doing} A visitor walks up and talks to you. Reply as ${v.name}, speaking in the first person, with one or two short friendly sentences.`;
    const messages = [{ role: 'system', content: system }, ...history.slice(-6).map((h) => ({ role: h.who === 'you' ? 'user' : 'assistant', content: h.text })), { role: 'user', content: text + (/^Qwen3/.test(model) ? ' /no_think' : '') }];
    const out = await engine.chat.completions.create({ messages, temperature: 0.7, top_p: 0.9, max_tokens: 90 });
    return tidyReply(out.choices[0].message.content, v.name);
  }
  return { model, load, plan, chat, get ready() { return !!engine; } };
}

/** Days written by hand: what the village does before (or without) the model. */
export const WRITTEN = {
  mira: [[6, 'cottage', 'sweeps the floor', 'A clean step before anyone is up.'], [9, 'crossroads', 'waves with the right hand', 'Good morning! Have you heard about the boat?'], [11, 'flowers', 'bends down and picks something up', 'These will look lovely on the table.'], [14, 'cottage', 'stirs a big pot', 'Soup for seven, just in case.'], [17, 'meadow', 'sits down', 'Now, who was Ash talking to this morning?'], [20, 'home', 'stretches both arms', 'One day, a feast for the whole coast.']],
  finn: [[7, 'jetty', 'looks around', 'The wind is from the west today.'], [10, 'jetty', 'pulls a rope', 'She is ready whenever I am.'], [13, 'crossroads', 'sits down', 'Bread, and a look at the sea.'], [15, 'hilltop', 'points forward', 'There. Past that line. That is where I am going.'], [18, 'meadow', 'throws something forward', 'Seven skips, if the stone is flat.'], [21, 'home', 'yawns and stretches', 'Tomorrow, maybe.']],
  rowan: [[6, 'lookout', 'looks around', 'Low cloud. Rain by evening.'], [9, 'hilltop', 'walks slowly', 'The gulls are flying inland.'], [12, 'lookout', 'sits down', 'A sail? No. A wave.'], [15, 'crossroads', 'bows', 'I came down for the company.'], [18, 'lookout', 'stands with hands on hips', 'From here you can see the whole way home.'], [21, 'home', 'stretches both arms', 'The wind will tell me in the morning.']],
  pip: [[7, 'jetty', 'jumps up high', 'First on the dock again!'], [9, 'jetty', 'rows a boat', 'Faster. The race is in a month.'], [12, 'cottage', 'waves with both hands', 'Mira! Is there soup?'], [14, 'oldtree', 'climbs up', 'I can see the boat from up here.'], [16, 'meadow', 'runs in a circle', 'Catch me, Kit!'], [19, 'home', 'yawns and stretches', 'Not tired. Not at all.']],
  ash: [[8, 'home', 'stretches both arms', 'These old knees.'], [9, 'meadow', 'walks slowly', 'I wonder where that path leads.'], [11, 'crossroads', 'looks around', 'Someone always stops here to talk.'], [14, 'oldtree', 'sits down', 'Did I ever tell you about the winter of the big storm?'], [17, 'lookout', 'looks around', 'I made it. Look at that.'], [20, 'home', 'walks slowly', 'Tomorrow, then.']],
  bram: [[7, 'jetty', 'hammers something', 'This plank will hold, easily.'], [10, 'jetty', 'lifts a heavy box', 'One more, then the next.'], [12, 'crossroads', 'sits down', 'Bread, cheese, and quiet.'], [14, 'jetty', 'saws a plank of wood', 'A boat of my own, by spring.'], [18, 'flowers', 'stretches both arms', 'A good day of work.'], [20, 'home', 'yawns and stretches', 'Tomorrow, the mast.']],
  kit: [[8, 'crossroads', 'looks around', 'Which way today?'], [10, 'hilltop', 'marches forward', 'Up the hill, and count the steps.'], [12, 'lookout', 'points forward', 'Rowan, what is that island called?'], [15, 'flowers', 'crouches down', 'This path is not on my map.'], [17, 'meadow', 'dances happily', 'Nobody is watching. Good.'], [20, 'home', 'sits down', 'Twelve paths so far.']],
};
export const writtenPlan = (id) => (WRITTEN[id] || WRITTEN.mira).map(([hour, place, action, thought]) => ({ hour, place, action, thought }));
