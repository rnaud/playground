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
/** The faces texgen's expression engine can show (texgen/emotions.js). */
export const MOODS = ['neutral', 'happy', 'amused', 'curious', 'surprised', 'worried', 'sad', 'angry', 'scared', 'shy', 'sleepy', 'proud'];
const tidyMood = (m) => (MOODS.includes(m) ? m : 'neutral');

const SCHEMA = { type: 'object', properties: { day: { type: 'array', minItems: 6, maxItems: 8, items: { type: 'object',
  properties: { hour: { type: 'integer', minimum: 6, maximum: 21 }, place: { type: 'string', enum: PLACE_IDS }, action: { type: 'string', maxLength: 40 }, thought: { type: 'string', maxLength: 90 }, mood: { type: 'string', enum: MOODS } },
  required: ['hour', 'place', 'action', 'thought', 'mood'] } } }, required: ['day'] };

const SYSTEM = `You write one day in the life of one villager on a small island with a harbour. Reply with JSON only.
"day" is a list of 6 to 8 entries in order of time, spread from early morning to night. Each entry has:
- "hour": a whole hour from 6 to 21, later than the entry before it.
- "place": one of ${PLACE_IDS.join(', ')}. Use at least four different places. The first and last entries are at home.
- "action": what their body does there, 2 to 5 words starting with a verb, something a mime could act out. Pick what fits their work and mood, from movements like: sweeps, hammers, saws, digs, rows, pulls a rope, lifts a box, carries a basket, picks flowers, stirs a pot, waves, bows, dances, stretches, sits down, kneels, crouches, climbs, throws a stone, points ahead, looks around, claps, jumps, marches. No names, no speech. Do not repeat an action.
- "mood": how they feel then, one of ${MOODS.join(', ')}. Vary it through the day.
- "thought": one short sentence they might say out loud, in their own voice, about their work, a neighbour, the weather or their dream. Each thought is different.`;

const line = { type: 'string', maxLength: 90 };
const OPTIONS = { type: 'object', properties: { react: line, ask: line, suggest: line }, required: ['react', 'ask', 'suggest'] };
const STAGE = { type: 'object', properties: { mood: { type: 'string', enum: MOODS }, does: { type: 'string', maxLength: 40 },
  then: { type: 'object', properties: { place: { type: 'string', enum: [...PLACE_IDS, 'stay'] }, action: { type: 'string', maxLength: 40 }, thought: { type: 'string', maxLength: 90 } }, required: ['place', 'action', 'thought'] } }, required: ['mood', 'does', 'then'] };

export const hasWebGPU = () => typeof navigator !== 'undefined' && !!navigator.gpu;

/** A body movement as the motion model likes it: a few plain lower-case words. */
export const tidyAction = (text) => String(text || '').split(/[,;]/)[0].replace(/["“”.!*]/g, '').replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 40);

/** Make what the model wrote safe to act on: real places, rising hours over the whole day, short plain actions, home at the end. Throws if too little is left. */
export function tidyPlan(raw) {
  const list = Array.isArray(raw?.day) ? raw.day : [], out = []; let last = 5;
  for (const e of list) {
    if (!e || !PLACES[e.place]) continue;
    const hour = Math.max(last + 1, Math.min(21, Math.round(+e.hour) || last + 1)); if (hour > 21) break;
    const action = tidyAction(e.action), thought = String(e.thought || '').replace(/\s+/g, ' ').trim().slice(0, 110);
    if (!/^[a-z]{3,}/.test(action) || out.some((o) => o.action === action && o.place === e.place)) continue;
    out.push({ hour, place: e.place, action, thought, mood: tidyMood(e.mood) }); last = hour;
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

/** A conversation turn made safe to act on: say (spoken), does (a body movement, or null), options (up to three different things you could say back), then ({ place, action, thought } to go and do afterwards, or null to carry on). */
export function tidyTurn(raw, name = '') {
  const say = tidyReply(raw?.say ?? '', name), does = tidyAction(raw?.does), options = [];
  for (const o of Array.isArray(raw?.options) ? raw.options : []) { const t = String(o || '').replace(/^["“'\-\s]+|["”'\s]+$/g, '').replace(/\s+/g, ' ').slice(0, 80); if (t.length > 1 && !options.some((x) => x.toLowerCase() === t.toLowerCase())) options.push(t); }
  const t = raw?.then, action = tidyAction(t?.action), then = t && t.place !== 'stay' && PLACES[t.place] && /^[a-z]{3,}/.test(action) ? { place: t.place, action, thought: String(t.thought || '').replace(/\s+/g, ' ').trim().slice(0, 110), mood: tidyMood(raw?.mood) } : null;
  return { say, mood: tidyMood(raw?.mood), does: /^[a-z]{3,}/.test(does) ? does : null, options: options.slice(0, 3), then };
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
  /** One turn of a conversation, as { say, does, options, then } (see tidyTurn). doing: what they are in the middle of; neighbours: who else lives here; history: [{ who: 'you' | 'them', text }]; text: what was just said to them, or null when the visitor has only just walked up.
   *  Three small requests, because a model this size does one thing well at a time: the words, as plain speech (onSay hears them at once, so they can be shown and spoken while the rest is made);
   *  then what the visitor might answer, written from the visitor's side; then what the body does and what happens afterwards. */
  async function answer(v, { doing = '', time = '', neighbours = 'the other islanders', history = [], text = null, onSay = () => {} }) {
    await load();
    const who = `${v.name}, ${v.role} on a small island with a harbour. ${v.name} is ${v.nature}; their dream is ${v.dream}. Neighbours: ${neighbours}. It is ${time}.`, tail = /^Qwen3/.test(model) ? ' /no_think' : '';
    const heard = text ?? '(The visitor walks up to you and waits. Greet them and say what you are doing.)';
    const spoken = await engine.chat.completions.create({ temperature: 0.8, top_p: 0.9, max_tokens: 90, messages: [
      { role: 'system', content: `You are ${who} ${doing} A visitor is talking with you. Reply as ${v.name}, speaking in the first person, with one or two short friendly sentences that answer what the visitor just said.` },
      ...history.slice(-6).map((h) => ({ role: h.who === 'you' ? 'user' : 'assistant', content: h.text })), { role: 'user', content: heard + tail }] });
    const say = tidyReply(spoken.choices[0].message.content, v.name); onSay(say);
    const json = async (schema, system, user, max_tokens) => JSON.parse(jsonIn((await engine.chat.completions.create({ temperature: 0.8, top_p: 0.95, max_tokens, response_format: { type: 'json_object', schema: JSON.stringify(schema) }, messages: [{ role: 'system', content: system }, { role: 'user', content: user + tail }] })).choices[0].message.content));
    const talk = [...history.slice(-3).map((h) => `${h.who === 'you' ? 'Visitor' : v.name}: ${h.text}`), ...(text == null ? [] : [`Visitor: ${text}`]), `${v.name}: ${say}`].join('\n');
    let options = [], staged = {};
    try { // the visitor's side: three ways to answer the line just spoken
      const o = await json(OPTIONS, `You are a visitor on a small island, in a conversation with ${v.name}, ${v.role}. Write three different things you could say next. Each one answers ${v.name}'s last line directly and picks up something ${v.name} just mentioned. Reply with JSON only:
"react": a warm reaction to what ${v.name} just said.
"ask": a question about one detail ${v.name} just mentioned.
"suggest": you proposing something the two of you could do about it.
Each is one short sentence in your own voice, speaking to ${v.name}.`, `${talk}\n\nYour three possible replies to ${v.name}'s last line:`, 160);
      options = [o.react, o.ask, o.suggest];
    } catch (e) { /* no suggestions this turn: the visitor can still write their own */ }
    try {
      staged = await json(STAGE, `You stage a short scene between a visitor and ${who} ${doing} Reply with JSON only:
"mood": how ${v.name} feels saying the last line, one of ${MOODS.join(', ')}.
"does": the one thing ${v.name}'s body does while saying the last line, 2 to 4 words starting with a verb, that a mime could act out and that fits the mood of the line.
"then": what ${v.name} goes and does when the talk ends. If the visitor asked ${v.name} to do something or go somewhere, it is that. "place" is one of ${PLACE_IDS.join(', ')}, or "stay" to carry on as before. "action" is a body movement of 2 to 4 words starting with a verb. "thought" is one short sentence ${v.name} might say about it.`, talk, 140);
    } catch (e) { /* no reaction this turn */ }
    return tidyTurn({ say, mood: staged.mood, does: staged.does, options, then: staged.then }, v.name);
  }
  return { model, load, plan, chat, get ready() { return !!engine; } };
}
