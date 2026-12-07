// What each villager does next and says, written by a small language model running in the browser (WebLLM on WebGPU; the library is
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

const NEXT = { type: 'object', properties: { place: { type: 'string', enum: PLACE_IDS }, action: { type: 'string', pattern: '^[a-z]+( [a-z]+){1,4}$' }, thought: { type: 'string', maxLength: 90 }, mood: { type: 'string', enum: MOODS }, hours: { type: 'integer', minimum: 1, maximum: 3 }, prop: { type: 'string', maxLength: 24 } },
  required: ['place', 'action', 'thought', 'mood', 'hours', 'prop'] };
const DECIDE = `You decide the next thing one villager does, on a small island with a harbour. Reply with JSON only:
- "place": where they go now, one of ${PLACE_IDS.join(', ')}. Usually somewhere other than where they just were; it can be where a neighbour is, to join them.
- "action": what their body does there, 2 to 5 words starting with a verb, something a mime could act out. Pick what fits their work, their mood and the place. No names, no speech. Never something they have already done today, and not what a neighbour is doing unless they go to join them.
- "thought": one short sentence they might say out loud, in their own voice, about their work, a neighbour, the weather or their dream.
- "mood": how they feel, one of ${MOODS.join(', ')}.
- "hours": how long they stay at it, 1 to 3.
- "prop": the one object the action is done with or at, standing beside them, named in 1 to 3 words; "nothing" for an action done with the body alone.`;

// Movements the motion model acts out well. A few, in a different order each time, go with each request as a nudge: a small model handed one fixed list picks its first word every time.
const MOVES = ['sweeps the floor', 'hammers a nail', 'saws a plank', 'digs with a shovel', 'rows a boat', 'pulls a rope', 'lifts a heavy box', 'carries a basket', 'picks flowers', 'stirs a pot', 'waves both arms', 'bows deeply', 'dances', 'stretches both arms', 'sits down', 'kneels down', 'crouches low', 'climbs a ladder', 'throws a stone', 'points ahead', 'looks around', 'claps hands', 'jumps up and down', 'marches', 'casts a fishing line', 'wipes a table', 'scrubs the ground', 'paints a wall', 'knocks on a door', 'kicks a ball', 'balances on one leg', 'spins around', 'chops wood', 'pushes a cart', 'drinks from a cup', 'plays a drum', 'shades eyes and looks far', 'tiptoes', 'skips along', 'swings a sword'];
function someMoves(seed, n = 7) { const all = MOVES.slice(), out = []; let x = (seed >>> 0) || 1; while (out.length < n) { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; out.push(all.splice(x % all.length, 1)[0]); } return out.join(', '); }

const line = { type: 'string', maxLength: 90 };
const OPTIONS = { type: 'object', properties: { react: line, ask: line, suggest: line }, required: ['react', 'ask', 'suggest'] };
const STAGE = { type: 'object', properties: { mood: { type: 'string', enum: MOODS }, does: { type: 'string', maxLength: 40 },
  then: { type: 'object', properties: { place: { type: 'string', enum: [...PLACE_IDS, 'stay'] }, action: { type: 'string', maxLength: 40 }, thought: { type: 'string', maxLength: 90 } }, required: ['place', 'action', 'thought'] } }, required: ['mood', 'does', 'then'] };

export const hasWebGPU = () => typeof navigator !== 'undefined' && !!navigator.gpu;

/** A body movement as the motion model likes it: a few plain lower-case words. */
export const tidyAction = (text) => String(text || '').split(/[,;]/)[0].replace(/["“”.!*]/g, '').replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 40);

/** The object an activity calls for, as plain words ("a workbench"), or '' for none. */
export const tidyProp = (text) => { const t = String(text || '').replace(/["“”.!*]/g, '').replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 24); return !/[a-z]{3,}/.test(t) || /^(nothing|none|no |n\/a)/.test(t) ? '' : t; };

/** One activity made safe to act on: a real place, a short plain action, a mood the face can show, 1 to 3 hours. Throws if it cannot be used. */
export function tidyEntry(raw) {
  const action = tidyAction(raw?.action);
  if (!raw || !PLACES[raw.place] || !/^[a-z]{3,}/.test(action)) throw new Error('The activity could not be used.');
  return { place: raw.place, action, thought: String(raw.thought || '').replace(/\s+/g, ' ').trim().slice(0, 110), mood: tidyMood(raw.mood), hours: Math.max(1, Math.min(3, Math.round(+raw.hours) || 1)), prop: tidyProp(raw.prop) };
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

/** load() fetches the model; next(villager, …) decides what they do now; chat(villager, …) is one conversation turn. onStatus(text, fraction) reports the download. */
// One request at a time across every model on the page: an engine holds a single conversation state, and two WebLLM engines answering at once trip over each other's grammar objects.
let turns = Promise.resolve(), loads = Promise.resolve();
const inLoad = (fn) => { const run = loads.then(fn, fn); loads = run.catch(() => {}); return run; };
const inTurn = (fn) => { const run = turns.then(fn, fn); turns = run.catch(() => {}); return run; };
export function makePlanner({ model = DEFAULT_MODEL, onStatus = () => {} } = {}) {
  let engine = null, loading = null;
  const load = () => (loading ||= inLoad(async () => {
    if (!hasWebGPU()) throw new Error('This browser has no WebGPU, which the language model needs.');
    const webllm = await import('./vendor/web-llm/index.js');
    engine = await webllm.CreateMLCEngine(model, { initProgressCallback: (p) => onStatus(p.text, p.progress) });
  }).catch((e) => { loading = null; throw e; }));
  const next = (v, o) => inTurn(() => decide(v, o)), chat = (v, o) => inTurn(() => answer(v, o));
  /** What this villager does now. time: the time of day in words; done: what they have done so far today; around: what the others are doing right now; late: the day is ending. */
  async function decide(v, { day = 1, time = '', done = '', around = '', late = false, seed = 1 } = {}) {
    await load();
    const user = `Villager: ${v.name}, ${v.role}. Nature: ${v.nature}. Their dream: ${v.dream}. It is ${time} on day ${day}.${done ? ` So far today they: ${done}.` : ' They have just got up.'}${around ? ` Right now on the island: ${around}.` : ''}${late ? ' The day is ending: they go home.' : ''} Movements that could suit, or think of another: ${someMoves(seed)}. What does ${v.name} do next?${/^Qwen3/.test(model) ? ' /no_think' : ''}`;
    const started = performance.now(), out = await engine.chat.completions.create({ messages: [{ role: 'system', content: DECIDE }, { role: 'user', content: user }], temperature: 0.9, top_p: 0.95, max_tokens: 160, seed: seed >>> 0, response_format: { type: 'json_object', schema: JSON.stringify(NEXT) } });
    const entry = tidyEntry(JSON.parse(jsonIn(out.choices[0].message.content))); if (late) entry.place = 'home';
    return { entry, seconds: (performance.now() - started) / 1000 };
  }
  /** One reply held to a JSON schema, for other makers that share this model (maker.js builds objects with it). Returns the parsed reply and how long it took. */
  const json = (messages, schema, { seed = 1, temperature = 0.5, max_tokens = 700 } = {}) => inTurn(async () => {
    await load();
    const started = performance.now(), out = await engine.chat.completions.create({ messages, temperature, top_p: 0.95, max_tokens, seed: seed >>> 0, response_format: { type: 'json_object', schema: JSON.stringify(schema) } });
    return { value: JSON.parse(jsonIn(out.choices[0].message.content)), seconds: (performance.now() - started) / 1000, tokens: out.usage?.completion_tokens || 0 };
  });
  /** One plain reply, not held to any schema (the object comparison page uses it to ask for code). */
  const text = (messages, { seed = 1, temperature = 0.3, max_tokens = 700 } = {}) => inTurn(async () => {
    await load();
    const started = performance.now(), out = await engine.chat.completions.create({ messages, temperature, top_p: 0.95, max_tokens, seed: seed >>> 0 });
    return { value: out.choices[0].message.content || '', seconds: (performance.now() - started) / 1000 };
  });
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
  return { model, load, next, chat, json, text, get ready() { return !!engine; } };
}
