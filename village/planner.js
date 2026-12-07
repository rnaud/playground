// What each villager does next and says, written by a small language model running in the browser (WebLLM on WebGPU; the library is
// vendored in vendor/web-llm, the model is fetched from Hugging Face on first use and cached by the browser).
// The model only writes: who goes where at what hour, doing what, thinking what. The output is held to a JSON
// schema while it is generated, then checked again here, because a model this small still wanders.
import { PLACES } from './coast.js';
import { PROP_NAMES, tidyProp } from './props.js';
import { VILLAGERS } from './coast.js';

export const MODELS = {
  'gemma-4-E2B-it-q4f16_1-MLC': 'Gemma 4 E2B · richest talk, about 5 s a turn',
  'LFM2.5-1.2B-Instruct-q4f16_1-MLC': 'LFM2.5 1.2B · fastest, about 2 s a turn',
  'Qwen3-0.6B-q4f16_1-MLC': 'Qwen3 0.6B',
  'LFM2.5-350M-q4f16_1-MLC': 'LFM2.5 350M',
  'Qwen3.5-0.8B-q4f16_1-MLC': 'Qwen3.5 0.8B',
  'gemma3-1b-it-q4f16_1-MLC': 'Gemma 3 1B',
  'Llama-3.2-1B-Instruct-q4f16_1-MLC': 'Llama 3.2 1B',
  'Qwen3.5-2B-q4f16_1-MLC': 'Qwen3.5 2B',
  'Hermes-3-Llama-3.2-3B-q4f16_1-MLC': 'Hermes 3 (Llama 3.2 3B)',
  'Llama-3.2-3B-Instruct-q4f16_1-MLC': 'Llama 3.2 3B',
  'Qwen3.5-4B-q4f16_1-MLC': 'Qwen3.5 4B',
};
export const DEFAULT_MODEL = 'gemma-4-E2B-it-q4f16_1-MLC'; // of those tried in real conversations, the one whose islanders have particulars and talk back; LFM2.5 1.2B is three times faster and much flatter
const PLACE_IDS = Object.keys(PLACES);
/** The faces texgen's expression engine can show (texgen/emotions.js). */
export const MOODS = ['neutral', 'happy', 'amused', 'curious', 'surprised', 'worried', 'sad', 'angry', 'scared', 'shy', 'sleepy', 'proud'];
const tidyMood = (m) => (MOODS.includes(m) ? m : 'neutral');

const NEXT = { type: 'object', properties: { place: { type: 'string', enum: PLACE_IDS }, action: { type: 'string', pattern: '^[a-z]+( [a-z]+){1,3}$' }, thought: { type: 'string', maxLength: 110 }, mood: { type: 'string', enum: MOODS }, hours: { type: 'integer', minimum: 1, maximum: 3 }, },
  required: ['place', 'action', 'thought', 'mood', 'hours'] };
const DECIDE = `You decide the next thing one villager does, on a small island with a harbour. Reply with JSON only:
- "place": where they go now, one of ${PLACE_IDS.join(', ')}. Usually somewhere other than where they just were; it can be where a neighbour is, to join them.
- "action": what their body does there, 2 to 5 words starting with a verb, something a mime could act out. Pick what fits their work, their mood and the place. No names, no speech. Never something they have already done today, and not what a neighbour is doing unless they go to join them.
- "thought": one short sentence they might say out loud, in their own voice, about their work, a neighbour, the weather or their dream.
- "mood": how they feel, one of ${MOODS.join(', ')}.
- "hours": how long they stay at it, 1 to 3.`;

// Movements the motion model acts out well. A few, in a different order each time, go with each request as a nudge: a small model handed one fixed list picks its first word every time.
const MOVES = ['sweeps the floor', 'hammers a nail', 'saws a plank', 'digs with a shovel', 'rows a boat', 'pulls a rope', 'lifts a heavy box', 'carries a basket', 'picks flowers', 'stirs a pot', 'waves both arms', 'bows deeply', 'dances', 'stretches both arms', 'sits down', 'kneels down', 'crouches low', 'climbs a ladder', 'throws a stone', 'points ahead', 'looks around', 'claps hands', 'jumps up and down', 'casts a fishing line', 'wipes a table', 'scrubs the ground', 'paints a wall', 'kicks a ball', 'balances on one leg', 'spins around', 'chops wood', 'pushes a cart', 'drinks from a cup', 'plays a drum', 'shades eyes and looks far', 'skips along', 'swings a sword'];
export const GATHER = ['claps both hands', 'dances on the spot', 'raises a cup', 'waves both arms', 'sings out loud', 'eats from a bowl', 'cheers with raised fists', 'bows low', 'sways side to side', 'beats a drum', 'hands out food', 'points out to sea', 'stamps both feet', 'spins around'];
function shuffled(list, seed) { const all = list.slice(), out = []; let x = (seed >>> 0) || 1; while (all.length) { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; out.push(all.splice(x % all.length, 1)[0]); } return out; }
function someMoves(seed, n = 7, from = MOVES) { const all = from.slice(), out = []; let x = (seed >>> 0) || 1; while (out.length < n) { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; out.push(all.splice(x % all.length, 1)[0]); } return out.join(', '); }

const line = { type: 'string', maxLength: 90 };
// After the islander has spoken, one request stages the rest of the turn: how they feel, what their body does, whether the visitor asked for something (and then what they go and do), and three things the visitor might say back.
const AFTER = { type: 'object', properties: { mood: { type: 'string', enum: MOODS }, does: { type: 'string', pattern: '^[a-z]+( [a-z]+){1,3}$' }, asked: { type: 'string', enum: ['yes', 'no'] }, place: { type: 'string', enum: [...PLACE_IDS, 'here'] }, action: { type: 'string', pattern: '^[a-z]+( [a-z]+){1,3}$' }, thought: { type: 'string', maxLength: 90 },
  }, required: ['mood', 'does', 'asked', 'place', 'action', 'thought'] };
// What the visitor might say next is written in its own request, as the visitor: asked of a "director" it came back as stage directions or in the islander's voice.
const REPLIES = { type: 'object', properties: { warm: { type: 'string', maxLength: 80 }, ask: { type: 'string', maxLength: 80 }, idea: { type: 'string', maxLength: 80 } }, required: ['warm', 'ask', 'idea'] };
// A conversation goes both ways: after answering, the islander turns it back to the visitor, a different way each turn.
const BACK = ['Answer in a few words, then ask the visitor something about themselves: that question begins with the words "And you".', 'Answer in a few words, then ask what the visitor makes of it: that question begins with the words "What do you think".', 'Answer in a few words, then invite the visitor to do one small thing with you right now: begin that with the word "Come".', 'Answer with a kind tease about the visitor.', 'Answer in a few words, then pass on one small piece of gossip about one neighbour: begin that with the words "Did you hear".', 'Just answer, warmly and briefly, with one detail only you would know.'];
// On an ordinary turn only the mood and the gesture are staged; the longer form is asked for when the visitor's words ask for something.
const MOODED = { type: 'object', properties: { mood: { type: 'string', enum: MOODS }, does: { type: 'string', pattern: '^[a-z]+( [a-z]+){1,3}$' } }, required: ['mood', 'does'] };
/** A sentence that is a stage direction or about the speaker in the third person, not something said. */
export function narrated(piece, name = '') { const t = String(piece).replace(/^[\s"“'*(]+/, ''); return (!!name && new RegExp(`^${name}\\b(?!\\s*[,!?.:])`, 'i').test(t)) || /^(he|she|they) (is|was|\w+s)\b/i.test(t) || /^(he|she)('s| has| is)\b/i.test(t) || (!!name && new RegExp(`\\b${name}'s\\b`, 'i').test(t)) || /^(smil|nodd?|grinn?|laugh|sigh|look|lean|wav|chuckl|paus)\w*ing\b/i.test(t) || /\b(here to (chat|help|assist)|how (can|may) I (help|assist)|happy to (help|assist)|glad to (help|assist) you|assist you|let me know if|as an AI)\b/i.test(t); } // or the voice of an assistant
/** What the visitor asked for, as an action in the words they used: "Can you dance for me?" → "dances", "water your plants please" → "waters the plants". null when the words are about going somewhere, or are no plain request. The model's own choice of movement drifted ("waves hands" for a dance). */
export function asAction(text) {
  let t = String(text || '').toLowerCase().replace(/^\s*\w+\s*,\s*/, '').replace(/[^a-z' ]/g, ' ').replace(/\s+/g, ' ').trim();
  t = t.replace(/^(hey|oh|ok|okay|well|so|and|now)\b ?/, '').replace(/^\w+, /, '').replace(/^(can|could|will|would) you (please )?(just )?/, '').replace(/^(please|i want you to|i would like you to|i'd like you to|you should|why don't you|how about you|let's|let us|shall we|go and|come and) /, '').replace(/^(please|now|just) /, '');
  t = t.replace(/ (for|with|to) (me|us)\b.*$/, '').replace(/ (please|now|together|right now|again|a little|a bit|for a while)$/g, '').replace(/\b(your|my|our)\b/g, 'the').trim();
  const words = t.split(' ').filter(Boolean); if (!words.length || words.length > 5) return null;
  const verb = words[0]; if (!/^[a-z]{2,}$/.test(verb) || /^(come|go|follow|walk|head|meet|join|tell|say|be|have|is|are|i|you|we|the|a|what|who|why|how|where|when|do|does|did|yes|no|hello|hi|thanks|thank|goodbye|bye)$/.test(verb) && !(verb === 'do' && words.length > 1)) return null;
  const s3 = verb === 'do' ? 'does' : /(s|sh|ch|x|z|o)$/.test(verb) ? verb + 'es' : /[^aeiou]y$/.test(verb) ? verb.slice(0, -1) + 'ies' : verb + 's';
  return [s3, ...words.slice(1)].join(' ');
}
/** Take the "I say" scaffolding out of a line, leaving the words said. */
const unquote = (t) => String(t).replace(/["“”]?,?\s*\bI (say|said|reply|replied|answer\w*|add\w*|call\w*|murmur\w*|whisper\w*)\b[^.!?"“”]*[,:]?\s*["“”]?/gi, ' ').replace(/["“”]/g, '').replace(/\s+/g, ' ').trim();
// One thing the whole village is doing today. Every islander is told about it, so a day has a shape you can see: people get ready, then gather.
const EVENT = { type: 'object', properties: { title: { type: 'string', maxLength: 40 }, what: { type: 'string', maxLength: 170 }, place: { type: 'string', enum: PLACE_IDS.filter((id) => id !== 'home') }, hour: { type: 'integer', minimum: 11, maximum: 17 } }, required: ['title', 'what', 'place', 'hour'] };
const HAPPENINGS = ['a feast', 'a boat launch', 'a market day', 'a storm on its way', 'a race', 'a wedding', 'a concert', 'a bonfire', 'a ship arriving', 'the harvest', 'a kite contest', 'mending the jetty', 'a treasure hunt', 'a day of remembrance', 'a dance', 'a fishing contest', 'a play', 'a birthday', 'spring cleaning', 'a big catch to share'];
// A few concrete things about one islander's life, invented once and kept: what makes their answers theirs and not anybody's.
const LORE = { type: 'object', properties: { treasure: { type: 'string', maxLength: 110 }, friend: { type: 'string', maxLength: 110 }, grudge: { type: 'string', maxLength: 110 }, memory: { type: 'string', maxLength: 110 } }, required: ['treasure', 'friend', 'grudge', 'memory'] };
// What has to be ready before the day's event: three things, each one islander's job. They are what a day is about: someone has to see to it that they get done.
const NAMES = VILLAGERS.map((v) => v.name), NEED = { type: 'object', properties: { who: { type: 'string', enum: NAMES }, thing: { type: 'string', maxLength: 50 }, action: { type: 'string', pattern: '^[a-z]+( [a-z]+){1,3}$' } }, required: ['who', 'thing', 'action'] };
const NEEDS = { type: 'object', properties: { first: NEED, second: NEED, third: NEED }, required: ['first', 'second', 'third'] };
const PROP = { type: 'object', properties: { prop: { type: 'string', maxLength: 20 } }, required: ['prop'] };

export const hasWebGPU = () => typeof navigator !== 'undefined' && !!navigator.gpu;

/** A body movement as the motion model likes it: a few plain lower-case words. */
export const tidyAction = (text) => { const words = String(text || '').split(/[,;]/)[0].replace(/["“”.!*]/g, '').replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 40).split(' '), plain = words.filter((w, i) => i < 2 || !/^(now|\w{3,}ly)$/.test(w)); // padding a small model adds to fill the pattern: "tightens ropes firmly quickly", "kneads dough vigorously now"
  while (plain.length > 2 && /^(towards?|across|around|into|onto|over|with|the|a|and|at|to|of)$/.test(plain[plain.length - 1])) plain.pop(); return plain.join(' '); };

/** One activity made safe to act on: a real place, a short plain action, a mood the face can show, 1 to 3 hours. Throws if it cannot be used. */
// Where a thing is done. The model is vague about this island's geography, so the place follows from the action: the villager's own trade first, then what the words are about.
const WHERE = [[/\b(fish\w*|nets?|boats?|rows?|sail\w*|ropes?|deck|anchor|ferry|oars?|crab\w*|shells?)\b/, 'jetty'], [/\b(flowers?|plants?|waters?|garden\w*|herbs?|seeds?|weeds?)\b/, 'flowers'], [/\b(telescope|horizon|ships?|wind|looks? far|watch\w*|notebook)\b/, 'lookout'], [/\b(flag|fire|kite|sky|clouds?)\b/, 'hilltop'], [/\b(floor|table|pot|cook\w*|bak\w*|wash\w*|dough|rug|tea|soup|bread|window)\b/, 'cottage'], [/\b(wood|chops?|logs?|tree|shade|knits?|naps?)\b/, 'oldtree'], [/\b(ball|danc\w*|skips?|runs?|kicks?|jumps?|cartwheels?|picnic)\b/, 'meadow'], [/\b(cart|sacks?|basket|birds?|map|sign\w*)\b/, 'crossroads']];
export function placeFor(action, v) {
  const a = String(action || '').toLowerCase(), own = (v?.trade || []).find(([words]) => words === a || a.includes(words.replace(/^(\w+?)s? /, '$1')) ) || (v?.trade || []).find(([words]) => words.split(' ').slice(-1)[0].length > 3 && a.includes(words.split(' ').slice(-1)[0]));
  if (own) return own[1];
  for (const [re, place] of WHERE) if (re.test(a)) return place;
  return null;
}
export function tidyEntry(raw) {
  const action = tidyAction(raw?.action);
  if (!raw || !PLACES[raw.place] || !/^[a-z]{3,}/.test(action)) throw new Error('The activity could not be used.');
  return { place: raw.place, action, thought: String(raw.thought || '').replace(/\s+/g, ' ').trim().slice(0, 110), mood: tidyMood(raw.mood), hours: Math.max(1, Math.min(3, Math.round(+raw.hours) || 1)) };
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
  for (const o of Array.isArray(raw?.options) ? raw.options : []) { const t = String(o || '').replace(/^["“'\-\s]+|["”'\s]+$/g, '').replace(/\s+/g, ' ').slice(0, 80); if (/\S\s+\S/.test(t) && !options.some((x) => x.toLowerCase() === t.toLowerCase())) options.push(t); }
  const t = raw?.then, action = tidyAction(t?.action), here = !t || t.place === 'here' || t.place === 'stay';
  const then = t && raw?.asked === 'yes' && (here || PLACES[t.place]) && /^[a-z]{3,}/.test(action) ? { place: here ? null : t.place, action, thought: String(t.thought || '').replace(/\s+/g, ' ').trim().slice(0, 110), mood: tidyMood(raw?.mood) } : null; // only what the visitor asked for changes their plans; place null: right where they are
  return { say, mood: tidyMood(raw?.mood), does: /^[a-z]{3,}/.test(does) ? does : null, options: options.slice(0, 3), then };
}

/** load() fetches the model; next(villager, …) decides what they do now; chat(villager, …) is one conversation turn. onStatus(text, fraction) reports the download. */
// One request at a time across every model on the page: an engine holds a single conversation state, and two WebLLM engines answering at once trip over each other's grammar objects.
let turns = Promise.resolve(), loads = Promise.resolve();
const inLoad = (fn) => { const run = loads.then(fn, fn); loads = run.catch(() => {}); return run; };
// Writing must never take the picture away. Asked for all at once, an answer holds the page still until it is whole (one frame in five seconds, measured); asked for a word at a time, the model only goes on to the next word when it is asked to, so between words the world gets its frames: one after each word of a conversation, two after each word of anything in the background.
const frame = () => new Promise((r) => { if (typeof requestAnimationFrame === 'function' && typeof document !== 'undefined' && !document.hidden) requestAnimationFrame(() => r()); else setTimeout(r, 0); });
export const PACE = { playing: false }; // until the visitor is in the world there is only a loading screen to keep moving: a frame every few words is enough
let foreground = false; // a conversation turn is being written: it gets the shorter pause
async function completeWith(engine, params) { const stream = await engine.chat.completions.create({ ...params, stream: true }); let text = '', tokens = 0;
  for await (const chunk of stream) { text += chunk.choices[0]?.delta?.content || ''; tokens++; if (!PACE.playing) { if (tokens % 6 === 0) await frame(); continue; } await frame(); if (!foreground) await frame(); }
  return { choices: [{ message: { content: text } }], usage: { completion_tokens: tokens } }; }
const jobs = []; let working = false;
async function work() { if (working) return; working = true; while (jobs.length) { const job = jobs.shift(); try { job.resolve(await job.fn()); } catch (e) { job.reject(e); } } working = false; }
/** One request at a time, in order; urgent ones (a conversation with you) go to the front, ahead of what the village is thinking about in the background. */
const inTurn = (fn, urgent = false) => new Promise((resolve, reject) => { jobs[urgent ? 'unshift' : 'push']({ fn, resolve, reject }); work(); });
export function makePlanner({ model = DEFAULT_MODEL, onStatus = () => {} } = {}) {
  let engine = null, loading = null;
  const complete = (params) => completeWith(engine, params);
  const load = () => (loading ||= inLoad(async () => {
    if (!hasWebGPU()) throw new Error('This browser has no WebGPU, which the language model needs.');
    const webllm = await import('./vendor/web-llm/index.js');
    engine = await webllm.CreateMLCEngine(model, { initProgressCallback: (p) => onStatus(p.text, p.progress) });
  }).catch((e) => { loading = null; throw e; }));
  const next = (v, o) => inTurn(() => decide(v, o)), chat = (v, o) => inTurn(async () => { foreground = true; try { return await answer(v, o); } finally { foreground = false; } }, true);
  /** What this villager does now. time: the time of day in words; done: what they have done so far today; around: what the others are doing right now; late: the day is ending. */
  async function decide(v, { day = 1, time = '', done = '', around = '', late = false, today = '', join = null, seed = 1 } = {}) {
    await load();
    const user = `Villager: ${v.name}, ${v.role}. Nature: ${v.nature}. Their dream: ${v.dream}. It is ${time} on day ${day}.${done ? ` So far today they: ${done}.` : ' They have just got up.'}${around ? ` Right now on the island: ${around}.` : ''}${today ? ` Today in the village: ${today}.${join ? ' It has begun and they are there with everyone. Their action is their own part in it: something a person does at such a gathering, with the others. Their thought is about the gathering itself and the people at it, not about their work or their dream.' : ' Until then they get one thing ready for it, in their own line of work, somewhere that suits the task.'}` : ''}${late ? ' The day is ending: they go home.' : ''}${join ? ' Movements people make at a gathering: ' + someMoves(seed, 5, GATHER) + '.' : ` Things ${v.name} often does: ${shuffled(v.trade || [], seed).slice(0, 4).map(([w, at]) => `${w} (${PLACES[at].label})`).join(', ')}. Or something else, like: ${someMoves(seed, 3)}.`} What does ${v.name} do next?${/^Qwen3/.test(model) ? ' /no_think' : ''}`;
    const started = performance.now(), out = await complete({ messages: [{ role: 'system', content: DECIDE }, { role: 'user', content: user }], temperature: 0.9, top_p: 0.95, max_tokens: 160, seed: seed >>> 0, response_format: { type: 'json_object', schema: JSON.stringify(NEXT) } });
    const entry = tidyEntry(JSON.parse(jsonIn(out.choices[0].message.content))); if (late) entry.place = 'home'; else if (join) entry.place = join; else entry.place = placeFor(entry.action, v) || entry.place;
    return { entry, seconds: (performance.now() - started) / 1000 };
  }
  /** One reply held to a JSON schema, for other makers that share this model (maker.js builds objects with it). Returns the parsed reply and how long it took. */
  const json = (messages, schema, { seed = 1, temperature = 0.5, max_tokens = 700 } = {}) => inTurn(async () => {
    await load();
    const started = performance.now(), out = await complete({ messages, temperature, top_p: 0.95, max_tokens, seed: seed >>> 0, response_format: { type: 'json_object', schema: JSON.stringify(schema) } });
    return { value: JSON.parse(jsonIn(out.choices[0].message.content)), seconds: (performance.now() - started) / 1000, tokens: out.usage?.completion_tokens || 0 };
  });
  /** One plain reply, not held to any schema (the object comparison page uses it to ask for code). */
  const text = (messages, { seed = 1, temperature = 0.3, max_tokens = 700 } = {}) => inTurn(async () => {
    await load();
    const started = performance.now(), out = await complete({ messages, temperature, top_p: 0.95, max_tokens, seed: seed >>> 0 });
    return { value: out.choices[0].message.content || '', seconds: (performance.now() - started) / 1000 };
  });
  /** One turn of a conversation, as { say, does, options, then } (see tidyTurn). doing: what they are in the middle of; neighbours: who else lives here; history: [{ who: 'you' | 'them', text }]; text: what was just said to them, or null when the visitor has only just walked up.
   *  Three small requests, because a model this size does one thing well at a time: the words, as plain speech (onSay hears them at once, so they can be shown and spoken while the rest is made);
   *  then what the visitor might answer, written from the visitor's side; then what the body does and what happens afterwards. */
  async function answer(v, { own = '', doing = '', time = '', neighbours = 'the other islanders', memory = '', today = '', lore = '', history = [], text = null, leave = false, wrap = false, busy = '', stale = () => false, onSentence = () => {}, onSay = () => {} }) {
    await load();
    const tail = /^Qwen3/.test(model) ? ' /no_think' : '', turnNo = history.filter((h) => h.who === 'you').length + (text == null ? 0 : 1);
    const known = !!memory || history.length > 0;
    const back = text == null ? (known ? 'The visitor has come back to you. Greet them like someone you know, in a few words, and ask them one thing: how they are getting on, or about what you remember of them.' : 'The visitor has just walked up to you for the first time. Greet them in a few words and ask them one thing: who they are, where they have come from, or what brings them to you.') : leave ? 'The visitor is saying goodbye. Say goodbye to them in a few warm words, nothing more.' : BACK[(turnNo + v.name.length) % BACK.length];
    // Their words come first, as plain text, and are handed on a sentence at a time while the model is still writing, so the voice can start early.
    const past = []; for (const h of history.slice(-6)) { if (h.who !== 'you' && past[past.length - 1]?.role !== 'user') past.push({ role: 'user', content: 'Hello!' }); past.push({ role: h.who === 'you' ? 'user' : 'assistant', content: h.text }); } // every line of theirs answers one of yours, as far as the model can tell
    const stream = await engine.chat.completions.create({ stream: true, temperature: 0.9, top_p: 0.92, max_tokens: 80, messages: [
      { role: 'system', content: `You are ${v.name}, ${v.role} on a small island with a harbour. You are ${v.nature}. Your dream: ${v.dream}. Your neighbours: ${neighbours}. It is ${time}.${today ? ` Today in the village: ${today}.` : ''} ${doing}
You are a real person who lives here, with a body, a home, tools and a day's work: never an assistant, and you never mention a role, a task or helping.${lore ? `
Things about your life: ${lore}` : ''}
You are in a conversation with a visitor to the island.${memory ? ` You have met them before. What you remember: ${memory}` : ''} Talk WITH them, the way neighbours talk over a fence: say "you", react to what they just said, keep it short. Do not describe yourself, the scenery or your work unless they ask.
When the visitor asks you to do something, go somewhere or try an idea, you are glad to: say yes in your own way and that you will go and do it now. You only refuse something cruel.
When the visitor asks a question, answer it in a few words from your own life and opinions. Be particular: name a thing, a neighbour or a place, give one odd detail, have an opinion. No empty pleasantries.${own ? `
The plain truth, which you do not hide when it comes up: ${own}` : ''}
${back}
Only the words that come out of your mouth: two short sentences at most. No narration, nothing about how you move or look, never your own name, no quotation marks.` },
      ...past, { role: 'user', content: (text == null ? (known ? `Hello again, ${v.name}!` : 'Hello!') : text) + tail }] });
    let all = '', sent = 0; const said = [];
    const flat = (t) => /^\W*((oh,? )?(that'?s|that is|how|what a) (so |really |very )?(great|wonderful|nice|lovely|good|amazing|fantastic|interesting)( to hear)?|i'?m (so |really |very )?(excited|happy|glad|pleased|delighted)( to (meet|see|hear|have) (you|that|it))?( here)?|(it'?s )?(so )?(nice|good|great|lovely) to (meet|see) you|welcome( to the island)?|sounds (great|good|wonderful|nice|lovely|fun))\W*$/i.test(t); // says nothing: dropped unless it is all there is
    let spare = '';
    const emit = (raw) => { if (flat(raw)) { spare ||= raw; return; } const piece = narrated(raw, v.name) ? '' : tidyReply(unquote(raw), v.name); if (piece && piece !== 'Hm.' && said.length < 3 && /[a-z]{2,}/i.test(piece)) { said.push(piece); onSentence(piece); } }; // stage directions are dropped a sentence at a time, before they are shown or spoken
    const flush = (last) => { for (;;) { const m = /[.!?…]+["”’']?(\s+|$)/.exec(all.slice(sent)); if (!m || (!last && sent + m.index + m[0].length >= all.length)) break; const raw = all.slice(sent, sent + m.index + m[0].length); sent += m.index + m[0].length; emit(raw); }
      if (last && sent < all.length) { const raw = all.slice(sent); sent = all.length; emit(raw); } };
    for await (const chunk of stream) { await frame(); all += chunk.choices[0]?.delta?.content || ''; if (!/<think>/.test(all) || /<\/think>/.test(all)) { if (/<\/think>/.test(all)) { all = all.replace(/<think>[\s\S]*?<\/think>/, ''); } flush(false); } }
    flush(true); if (!said.length && spare) { const piece = tidyReply(unquote(spare), v.name); said.push(piece); onSentence(piece); }
    if (!said.length) throw new Error('Nothing was said out loud.'); // all narration: the turn is asked again
    // A model this small answers and stops. So that it is a conversation, the question back (every other turn, and with a greeting) and the goodbye that ends a long talk are each asked for on their own and said in the same breath.
    const more = async (ask, ok) => { try { const out = await complete({ temperature: 0.8, top_p: 0.9, max_tokens: 32, messages: [
      { role: 'system', content: `You are ${v.name}, ${v.role} on a small island with a harbour. You are ${v.nature}. You are talking with a visitor. Only the words that come out of your mouth: one short sentence, in your own voice, no narration.` },
      ...past, { role: 'user', content: text == null ? 'Hello!' : text }, { role: 'assistant', content: said.join(' ') }, { role: 'user', content: `(${ask})${tail}` }] });
      const line = (String(out.choices[0].message.content || '').replace(/<think>[\s\S]*?<\/think>/g, '').match(/[^.!?…]+[.!?…]+/g) || []).map((x) => x.trim()).find(ok); if (line) emit(line); } catch (e) { /* the reply stands as it is */ } };
    if (stale()) { /* the visitor has already spoken again: say no more */ } else if (wrap) await more(`You have chatted long enough and your work is waiting. Tell the visitor you must get back to work now, and say goodbye.`, (x) => x.length > 8);
    else if (!leave && said.length < 3 && !/\?/.test(said.join(' ')) && (text == null || turnNo % 2 === 1)) await more('Now ask the visitor one short question: about themselves, or about what they just said. Only the question.', (x) => /\?$/.test(x) && x.length > 8);
    const say = said.join(' '); onSay(say);
    const talk = [...history.slice(-3).map((h) => `${h.who === 'you' ? 'Visitor' : v.name}: ${h.text}`), ...(text == null ? [] : [`Visitor: ${text}`]), `${v.name}: ${say}`].join('\n');
    if (stale()) return { ...tidyTurn({ say, options: [] }, v.name), over: false }; // nothing is staged for a turn that has been overtaken
    let after = {}, next = {};
    const remark = text != null && ((/\?\s*$/.test(text) && !/^\s*(can|could|will|would|shall|let'?s|why don'?t|how about|please)\b/i.test(text)) || /^\s*(tell|say|what|who|why|how|where|when|which|do you|did|is|are|hello|hi|hey|thanks?|thank you|yes|no|i am|i'm|my)\b/i.test(text)); // a question or a remark is not a request, whatever the staging says
    const request = text != null && !remark && !leave && /\b(can you|could you|will you|would you|please|let'?s|let us|shall we|why don'?t|how about|you should|want you to|come|go|bring|show me|help|follow|take|make|try|give|fetch|water|build|dance|sing|sit|row|fish|cook|clean|pick|carry|meet|join|race|play|paint|sweep|dig|climb|mend|fix|do|show|jump|spin|wave|clap|bow|kneel|run|walk|throw|kick|stretch|hop|skip|lie down|sleep|eat|drink|draw|hammer|saw|chop|push|pull|lift|stand|turn around|cartwheel|juggle|march|salute|pray|cheer|laugh|cry)\b/i.test(text); // only words that ask for something can change what they do next
    const told = request ? asAction(text) : null, full = request && !told; // asked for something that their own words already name: no need to ask the model what and where
    try { // one more request stages the islander's side: mood and gesture always, and what they go and do when something was asked
      after = JSON.parse(jsonIn((await complete({ temperature: 0.7, top_p: 0.95, max_tokens: full ? 160 : 40, response_format: { type: 'json_object', schema: JSON.stringify(full ? AFTER : MOODED) }, messages: [{ role: 'system', content: `You direct a short scene on a small island between a visitor and ${v.name}, ${v.role}. Read the scene, then reply with JSON only:
"mood": how ${v.name} feels saying the last line, one of ${MOODS.join(', ')}.
"does": what ${v.name}'s body does while saying the last line: 2 to 4 plain words starting with a verb, a small gesture that a mime could act out and that fits these very words and the mood.${full ? `
"asked": "yes" only if the visitor's last line asks ${v.name} to do something, to go somewhere, or proposes a plan (for example "water your plants", "come to the jetty", "let's dance"). "no" for a greeting, a question or a remark.
"place": where ${v.name} does what was asked: one of ${PLACE_IDS.join(', ')}; or "here" if it can be done on the spot or nothing was asked.
"action": the body movement for what was asked, 2 to 4 plain words starting with a verb, like "waters the plants" or "rows a boat". If nothing was asked, what ${v.name} carries on doing.
"thought": one short sentence ${v.name} might say while doing it.` : ''}` },
        { role: 'user', content: `${talk}\n\n${text == null ? 'The visitor has not said anything yet.' : `The visitor's last line: "${text}"`}${tail}` }] })).choices[0].message.content));
    } catch (e) { /* no staging this turn: the words stand on their own */ }
    if (!leave && !wrap && !stale()) try { // and one, written as the visitor, offers things to say back (not when the talk is ending)
      next = JSON.parse(jsonIn((await complete({ temperature: 0.8, top_p: 0.95, max_tokens: 110, response_format: { type: 'json_object', schema: JSON.stringify(REPLIES) }, messages: [{ role: 'system', content: `You are a friendly, curious visitor who has just come ashore on a small island, in the middle of a conversation with ${v.name}, ${v.role}. Write three different short things you could say to ${v.name} next. You speak as yourself ("I") straight to ${v.name} ("you"); each is one short spoken sentence. Reply with JSON only:
"warm": your own answer to what ${v.name} just said or asked you.
"ask": your question about one detail ${v.name} just mentioned.
"idea": something you suggest the two of you do right now.
Never describe anyone, never speak as ${v.name}, never talk about ${v.name}'s work as if it were yours.` },
        { role: 'user', content: `${talk}\n\nWhat could you, the visitor, say next?${tail}` }] })).choices[0].message.content));
    } catch (e) { /* no suggestions this turn: the visitor can still write a reply */ }
    const options = [next.warm, next.ask, next.idea].filter((o) => o && !narrated(o, v.name) && !/^\W*(she|he|they|it)\b/i.test(o) && !/^\W*\w+ing\b/i.test(o));
    if (told) { after.asked = 'yes'; after.action = told; if (!PLACES[after.place]) after.place = 'here'; if (!after.thought) after.thought = `As the visitor asked.`; } // the movement is what they asked for, in their own words
    if (/^(go|goes|gos|going|walks?|comes?|heads?|moves?|joins?|follows?)\b/.test(String(after.action || ''))) after.action = 'looks around'; // getting there is not what they do there
    return { ...tidyTurn({ say, mood: after.mood, does: after.does, asked: request ? after.asked : 'no', options, then: { place: after.place, action: after.action, thought: after.thought } }, v.name), over: leave || wrap };
  }
  /** What the village does today: { title, what, place, hour }. yesterday: the last one, so that it is something else. */
  const event = ({ day = 1, yesterday = '', seed = 1 } = {}) => inTurn(async () => {
    await load();
    const ideas = []; let x = (seed >>> 0) || 1; const all = HAPPENINGS.slice(); while (ideas.length < 5) { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; ideas.push(all.splice(x % all.length, 1)[0]); }
    const out = await complete({ temperature: 0.9, top_p: 0.95, max_tokens: 170, seed: seed >>> 0, response_format: { type: 'json_object', schema: JSON.stringify(EVENT) }, messages: [
      { role: 'system', content: `You plan one day in a small island village with a harbour. Seven people live here: ${VILLAGERS.map((v) => `${v.name} (${v.role})`).join(', ')}. Decide the one thing the whole village does together today. Reply with JSON only:
- "title": its name, 2 to 4 words.
- "what": one short sentence, under 25 words, saying what will happen and what needs doing before it.
- "place": where everyone gathers, the one that suits it: ${PLACE_IDS.filter((id) => id !== 'home').map((id) => `${id} (${PLACES[id].label})`).join(', ')}. Anything to do with boats, fish or the sea is at the jetty.
- "hour": the hour it starts, 11 to 17.` },
      { role: 'user', content: `Day ${day}.${yesterday ? ` Yesterday was: ${yesterday}. Today is something different.` : ''} It could be ${ideas.join(', ')}, or something else. What happens today?` }] });
    const e = JSON.parse(jsonIn(out.choices[0].message.content)), clean = (t, n) => String(t || '').replace(/["“”]/g, '').replace(/\s+/g, ' ').trim().slice(0, n);
    if (!PLACES[e.place] || clean(e.title, 40).length < 3) throw new Error('The day could not be planned.');
    if (/\b(boats?|fish\w*|ships?|sail\w*|sea|harbour|nets?|catch|tide)\b/i.test(`${e.title} ${e.what}`)) e.place = 'jetty'; // the model is vague about where the water is
    return { title: clean(e.title, 40).replace(/[.!]+$/, ''), what: clean(e.what, 170), place: e.place, hour: Math.max(11, Math.min(17, Math.round(+e.hour) || 15)) };
  });
  /** Three things that must be ready before the event: [{ who: villager id, thing, action }], three different islanders. */
  const needs = (e) => inTurn(async () => {
    await load();
    const out = await complete({ temperature: 0.8, top_p: 0.95, max_tokens: 200, response_format: { type: 'json_object', schema: JSON.stringify(NEEDS) }, messages: [
      { role: 'system', content: `A small island village with a harbour is getting ready for something. The islanders: ${VILLAGERS.map((v) => `${v.name} (${v.role})`).join(', ')}. Name the three things that have to be ready before it starts: each is the job of one islander, three different islanders, each suited to that person's trade. Reply with JSON only, with "first", "second" and "third", each holding:
"who": the islander's name.
"thing": what has to be ready, named plainly in 2 to 5 words, like "the painted boats", "bread for everyone" or "the long table".
"action": the body movement of getting it ready, 2 to 4 plain words beginning with a verb that ends in s, like "paints a boat" or "kneads dough".` },
      { role: 'user', content: `Today: ${e.title}, at ${PLACES[e.place].label}. ${e.what} What has to be ready, and whose job is each?` }] });
    const raw = JSON.parse(jsonIn(out.choices[0].message.content)), list = [];
    for (const k of ['first', 'second', 'third']) { const n = raw[k], v = VILLAGERS.find((x) => x.name === n?.who), thing = String(n?.thing || '').replace(/["“”.]/g, '').replace(/\s+/g, ' ').trim().toLowerCase().replace(/ (is |are )?(ready|prepared|set|done)$/, ''), action = tidyAction(n?.action);
      if (v && thing.length > 5 && /^[a-z]{3,} [a-z]/.test(action) && !list.some((x) => x.who === v.id)) list.push({ who: v.id, thing, action }); }
    return list;
  });
  /** What one islander calls out to a visitor who has just arrived: a welcome and the news of the day. */
  const hail = (v, today) => inTurn(async () => {
    await load();
    const out = await complete({ temperature: 0.8, max_tokens: 90, messages: [
      { role: 'system', content: `You are ${v.name}, ${v.role} on a small island with a harbour. ${v.name} is ${v.nature}. A visitor has just stepped ashore. Only the words you say out loud, in your own voice: two short sentences that welcome them and tell them what is happening in the village today, and where.` },
      { role: 'user', content: `Today in the village: ${today}. Call out to the visitor:` }] });
    return tidyReply(String(out.choices[0].message.content || '').replace(/<think>[\s\S]*?<\/think>/g, ''), v.name);
  });
  /** What an islander walks over to say to the visitor at the gathering, when their job was only ready because the visitor said something. */
  const thanks = (v, thing, title) => inTurn(async () => {
    await load();
    const out = await complete({ temperature: 0.8, max_tokens: 60, messages: [
      { role: 'system', content: `You are ${v.name}, ${v.role} on a small island with a harbour. ${v.name} is ${v.nature}. Earlier today a visitor reminded you to see to ${thing}, your job for ${title}. You did, and it was ready in time. Now ${title} has begun and you see the visitor. Only the words you say out loud, in your own voice: two short sentences to the visitor, owning that it would not have been ready without them, with one particular detail about ${thing}. Plain words, the way you would say it over a fence: no flattery, no blessings.` },
      { role: 'user', content: 'Say it to the visitor:' }] });
    return tidyReply(String(out.choices[0].message.content || '').replace(/<think>[\s\S]*?<\/think>/g, ''), v.name);
  });
  /** One line said by one islander to another in the middle of their work. said: the exchange so far, [{ who: name, text }]; opener: what the first line is to be about. Each line is written as its speaker, who knows what both of them are doing, so the talk stays on it. */
  const aside = (v, { to, doing = '', theirs = '', today = '', time = '', opener = '', said = [], seed = 1 } = {}) => inTurn(async () => {
    await load();
    const told = (t) => /^\W*(\w+'s\b|(he|she|they|\w+) (leans?|grins?|smiles?|nods?|looks?|laughs?|whispers?|sighs?|turns?)\b)/i.test(t) || new RegExp(`^\\W*${v.name}\\b(?!,)`, 'i').test(t) || /^\W*\(/.test(t); // a stage direction, not something said
    const system = `You are ${v.name}, ${v.role} on a small island with a harbour. You are ${v.nature}. You are a real person with a body and a day's work. Right now you are ${doing}. Next to you is your neighbour ${to.name}, ${to.role}, who is ${theirs}. You have known each other for years. It is ${time}.${today ? ` Today in the village: ${today}.` : ''} You are talking with ${to.name} while you both work. Only the words you say out loud: one short sentence, plain and warm, about the work in front of you both. No narration, no names in front, never repeat what was just said.`;
    const messages = [{ role: 'system', content: system }];
    if (!said.length) messages.push({ role: 'user', content: `(${opener} Say it to ${to.name} in your own words:)` });
    else { const mine = said[0].who === v.name; if (mine) messages.push({ role: 'user', content: `(${opener})` }); for (const l of said) messages.push({ role: l.who === v.name ? 'assistant' : 'user', content: l.text }); }
    for (let n = 0; n < 2; n++) {
      const out = await complete({ temperature: 0.8, top_p: 0.95, max_tokens: 45, seed: (seed + n) >>> 0, messages });
      const line = tidyReply(String(out.choices[0].message.content || '').replace(/<think>[\s\S]*?<\/think>/g, ''), v.name).match(/[^.!?…]+[.!?…]*/g)?.slice(0, 2).join('').trim() || '';
      if (line.length > 3 && !told(line) && !said.some((l) => l.text.toLowerCase() === line.toLowerCase())) return line;
    }
    return '';
  });
  /** What an islander asks the visitor to go and tell a neighbour: one or two spoken sentences that name the neighbour. '' when the model would not write one. */
  const errand = (v, to, { doing = '', theirs = '', today = '', about = '', seed = 1 } = {}) => inTurn(async () => {
    await load();
    for (let n = 0; n < 3; n++) {
      const out = await complete({ temperature: 0.8, top_p: 0.95, max_tokens: 90, seed: (seed + n) >>> 0, messages: [
        { role: 'system', content: `You are ${v.name}, ${v.role} on a small island with a harbour. You are ${v.nature}. You are a real person with a body and a day's work: right now you are ${doing}.${today ? ` Today in the village: ${today}.` : ''} A friendly visitor is standing with you. You need word taken to your neighbour ${to.name}, ${to.role}, who is ${theirs}. You speak straight to the visitor as "you". Say one or two short sentences, beginning with the words "Could you find ${to.name} and tell them", then the one particular thing ${to.name} must hear: ${about || 'something to do with your work or with today'}. Nothing else.` },
        { role: 'user', content: `Ask the visitor to carry your message to ${to.name}:` }] });
      const line = tidyReply(String(out.choices[0].message.content || '').replace(/<think>[\s\S]*?<\/think>/g, ''), v.name);
      if (line.length > 15 && new RegExp(`\\b${to.name}\\b`).test(line) && !/visitor|\bI say\b|["“”]/i.test(line)) return line;
    }
    return '';
  });
  /** Four small facts of one islander's life, as one string addressed to them ("You ..."). */
  const lore = (v, neighbours = '') => inTurn(async () => {
    await load();
    const out = await complete({ temperature: 0.95, top_p: 0.95, max_tokens: 170, seed: (v.name.length * 7919 + Date.now()) >>> 0, response_format: { type: 'json_object', schema: JSON.stringify(LORE) }, messages: [
      { role: 'system', content: `You invent small, concrete details of one person's life on a small island with a harbour. Each is one short sentence addressed to that person, beginning with "You", naming real things: an object, a place on the island, a neighbour by name. Odd and particular, never general. Reply with JSON only:
"treasure": one object they are proud of, and where they keep it.
"friend": which neighbour they are closest to, and the small thing that binds them.
"grudge": a small running quarrel they have with another neighbour, and what it is about.
"memory": one thing that happened to them on this island years ago that they still tell people about.` },
      { role: 'user', content: `The person: ${v.name}, ${v.role}. ${v.name} is ${v.nature}. Dream: ${v.dream}. Neighbours: ${neighbours}.` }] });
    const raw = JSON.parse(jsonIn(out.choices[0].message.content));
    const label = { treasure: 'What you are proudest of', friend: 'Your closest friend', grudge: 'Your running quarrel', memory: 'A story you tell' };
    return ['treasure', 'friend', 'grudge', 'memory'].map((k) => [k, String(raw[k] || '').replace(/\s+/g, ' ').trim().replace(/[.]+$/, '')]).filter(([, t]) => t.length > 8).map(([k, t]) => `${label[k]}: ${t}.`).join(' ');
  });
  /** Which of texgen's props suits an action, or '' for none: a small request of its own, so that choosing it does not blur the choice of the action. */
  const prop = (v, action, place) => inTurn(async () => {
    await load();
    const out = await complete({ temperature: 0.3, max_tokens: 24, response_format: { type: 'json_object', schema: JSON.stringify(PROP) }, messages: [
      { role: 'system', content: `A villager is about to do something. Name the one object, standing on the ground beside them, that they would use or work at for it, in one or two plain words. If the action needs only their own body, answer "nothing". Reply with JSON only: {"prop": ...}` },
      { role: 'user', content: `${v.name}, ${v.role}, is about to: ${action}${place ? ` (at ${PLACES[place]?.label || place})` : ''}. Which object?` }] });
    return tidyProp(JSON.parse(jsonIn(out.choices[0].message.content)).prop);
  });
  /** One sentence to remember a conversation by, for the next time this visitor comes. */
  const recall = (v, lines) => inTurn(async () => {
    await load();
    const out = await complete({ temperature: 0.3, max_tokens: 50, messages: [
      { role: 'system', content: `You are ${v.name}. Note down this short talk in one sentence, as your own memory of it: what the visitor told you or asked for, and what you answered or promised. Past tense, calling yourself "I". Begin with the words "The visitor".` },
      { role: 'user', content: lines.map((h) => `${h.who === 'you' ? 'Visitor' : v.name}: ${h.text}`).join('\n') }] });
    return String(out.choices[0].message.content || '').replace(/<think>[\s\S]*?<\/think>/g, '').replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s/)[0].slice(0, 160);
  });
  return { model, load, next, chat, event, needs, thanks, hail, aside, errand, lore, prop, recall, json, text, get ready() { return !!engine; } };
}
