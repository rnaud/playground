// What each villager does next and says, written by a small language model running in the browser (WebLLM on WebGPU; the library is
// vendored in vendor/web-llm, the model is fetched from Hugging Face on first use and cached by the browser).
// The model only writes: who goes where at what hour, doing what, thinking what. The output is held to a JSON
// schema while it is generated, then checked again here, because a model this small still wanders.
import { PLACES } from './coast.js';
import { PROP_NAMES, tidyProp } from './props.js';
import { VILLAGERS } from './coast.js';
import { JUDGE } from './eve.js';

export const MODELS = {
  'LFM2.5-1.2B-Instruct-q4f16_1-MLC': 'LFM2.5 1.2B · fastest, about 2 s a turn',
  'gemma-4-E2B-it-q4f16_1-MLC': 'Gemma 4 E2B · richest talk, about 5 s a turn',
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
export const DEFAULT_MODEL = 'LFM2.5-1.2B-Instruct-q4f16_1-MLC'; // one engine does everything (two engines answering at once break each other): LFM2.5 1.2B, three times faster than Gemma 4 E2B, so the background work it does is small; Gemma 4 E2B talks better and stays in the menu
const PLACE_IDS = Object.keys(PLACES);
/** The faces texgen's expression engine can show (texgen/emotions.js). */
export const MOODS = ['neutral', 'happy', 'amused', 'curious', 'surprised', 'worried', 'sad', 'angry', 'scared', 'shy', 'sleepy', 'proud'];
const tidyMood = (m) => (MOODS.includes(m) ? m : 'neutral');


export const GATHER = ['claps both hands', 'dances on the spot', 'raises a cup', 'waves both arms', 'sings out loud', 'eats from a bowl', 'cheers with raised fists', 'bows low', 'sways side to side', 'beats a drum', 'hands out food', 'points out to sea', 'stamps both feet', 'spins around'];
// The whole village's day in one request: for each islander, by name, four or five things in order, each from an hour.
const STEP = { type: 'object', properties: { from: { type: 'integer', minimum: 6, maximum: 19 }, place: { type: 'string', enum: PLACE_IDS.filter((id) => id !== 'home') }, action: { type: 'string', pattern: '^[a-z]+( [a-z]+){1,3}$' }, mood: { type: 'string', enum: MOODS }, thought: { type: 'string', maxLength: 80 }, prop: { type: 'string', maxLength: 20 } }, required: ['from', 'place', 'action', 'mood', 'thought', 'prop'] };
const planSchema = (bounded) => ({ type: 'object', properties: Object.fromEntries(VILLAGERS.map((v) => [v.name, { type: 'array', items: STEP, ...(bounded ? { minItems: 3, maxItems: 5 } : {}) }])), required: VILLAGERS.map((v) => v.name) });
function shuffled(list, seed) { const all = list.slice(), out = []; let x = (seed >>> 0) || 1; while (all.length) { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; out.push(all.splice(x % all.length, 1)[0]); } return out; }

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
export function narrated(piece, name = '', talking = false) { const t = String(piece).replace(/^[\s"“'*(]+/, ''), third = /^(he|she|they) (is|was|\w+s|\w+ed)\b/i.test(t) || /^(he|she)('s| has| is)\b/i.test(t); // talking: in a conversation "She keeps the big cottage" is an answer about a neighbour, and only counts as narration when it describes a face or a body
  return (!!name && new RegExp(`^${name}\\b(?!\\s*[,!?.:])`, 'i').test(t)) || (third && (!talking || /\b(smil\w+|nod\w*|grin\w*|sigh\w*|gaz\w+|glanc\w+|looks? (up|down|at|away|over)|leans?|eyes|face|brow|voice|shoulders?|steps? (up|back|forward|closer))\b/i.test(t))) || (!!name && new RegExp(`\\b${name}'s\\b`, 'i').test(t)) || /^(smil|nodd?|grinn?|laugh|sigh|look|lean|wav|chuckl|paus)\w*ing\b/i.test(t) || /\b(here to (chat|help|assist)|how (can|may) I (help|assist)|happy to (help|assist)|glad to (help|assist) you|assist you|let me know if|as an AI)\b/i.test(t); } // or the voice of an assistant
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
/** A request to act something out on the spot, as a body movement for the motion model, or null: "act like you're shooting a gun" → "shooting a gun",
 *  "pretend to be a chicken" → "pretends to be a chicken", "can you do a cartwheel?" → "does a cartwheel", "dance for me" → "dances". Not about going somewhere,
 *  and not about anyone's job (a request that names the job is weighed by the game's rules). */
export function performOf(text, job = '') {
  const parts = (String(text || '').match(/[^.!?]+[.!?]*/g) || [String(text || '')]).map((x) => x.trim()).filter(Boolean).reverse();
  for (const part of parts) {
    let t = part.toLowerCase().replace(/[^a-z' ]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^(hey|oh|ok|okay|well|so|and|now|go on)\b ?/, '').replace(/^\w+ (?=(can|could|will|would|please|act|pretend|show)\b)/, '');
    t = t.replace(/^(can|could|will|would) you (please )?(just )?/, '').replace(/^(please|i want you to|i would like you to|i'd like you to|you should|why don't you|how about you) /, '').replace(/^(please|now|just) /, '').replace(/ (for|with|to) (me|us)\b.*$/, '').replace(/ (please|now|right now|again|for a bit|for a while)$/g, '').trim();
    let m = t.match(/^(?:act|behave|move) (?:like|as if|as though) (?:you(?:'re| are| were)|a|an) (.+)$/) || t.match(/^pretend (?:you(?:'re| are)|that you(?:'re| are)) (.+)$/);
    let act = null;
    if (m) act = /^(a|an) /.test(m[1]) || !/ing\b/.test(m[1].split(' ')[0]) ? `acts like ${/^(a|an) /.test(m[1]) ? m[1] : 'a ' + m[1]}` : m[1]; // "shooting a gun" stays as it is: "a person shooting a gun"
    else if ((m = t.match(/^pretend to (be )?(.+)$/))) act = m[1] ? `pretends to be ${m[2]}` : asAction(m[2]);
    else if ((m = t.match(/^show (?:me|us) how (?:you|to) (.+)$/))) act = asAction(m[1]);
    else if ((m = t.match(/^(?:do|perform) (a|an|your|the) (.+)$/))) act = `does ${m[1] === 'your' ? 'a' : m[1]} ${m[2]}`;
    else if (/^(dance|sing|jump|spin|wave|clap|bow|kneel|salute|cheer|laugh|cry|juggle|march|stretch|hop|skip|cartwheel|shout|whistle|pray|flex|shoot|fight|box|punch|kick|fly|swim|crawl|tiptoe|sneak|stomp|limp|sit down|lie down|stand on|balance|celebrate|mime|shiver|yawn|sneeze|point|throw|play|strike|swing|fall|faint|roar|growl|howl|scream)\b/.test(t)) act = asAction(t);
    if (!act) continue;
    const words = act.split(' ');
    if (words.length < 1 || words.length > 9) continue;
    if (job && words.some((w) => w.length > 3 && new RegExp(`\\b${w}`, 'i').test(job))) return null; // asking for their job is the game's business
    return act.replace(/\b(your|my|our)\b/g, 'the').replace(/\s+/g, ' ').trim();
  }
  return null;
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
/** How a line sounds, read from its own words: the face it is said with. One of MOODS. */
export function moodOf(text) { const t = String(text || '').toLowerCase();
  for (const [mood, re] of [['angry', /\b(furious|angry|cross with|how dare|fed up|sick of|ruined|curse|damn)\b/], ['scared', /\b(afraid|scared|frighten|terrified|dread)\b/], ['sad', /\b(sad|sorry|miss(ed)? (him|her|them|it)|lost|alas|pity|disaster|not ready|sore about|ashamed|grief|lonely)\b/], ['worried', /\b(worr(y|ied)|trouble|afraid not|storm|late|behind|hope it|careful|risk|leak|broken)\b/], ['proud', /\b(proud|my own|built (it|her|that) myself|finest|best on the island|never failed)\b/], ['amused', /\b(ha+|laugh|funny|joke|silly|imagine that|cheeky)\b/], ['surprised', /(\b(really|truly|never heard|goodness|my word|well i never|what on earth)\b|\?!|!\?)/], ['happy', /(\b(glad|love|lovely|wonderful|delight|happy|welcome|good to see|thank you|thanks|of course|gladly|yes)\b|!)/], ['curious', /\?/]]) if (re.test(t)) return mood;
  return 'neutral'; }
/** What the body does while a line is said, from its own words: one of a handful of small gestures, so each is animated once and is there at once the next time. */
export function gestureOf(text) { const t = String(text || '').toLowerCase();
  for (const [does, re] of [['waves a hand', /\b(hello|goodbye|farewell|see you|welcome|safe travels|good (morning|day|evening))\b/], ['nods', /^\W*(yes|aye|of course|gladly|certainly|sure|i will|that i (do|can|will)|right)\b/], ['shakes head', /^\W*(no|not|never|i (do not|don't|cannot|can't))\b/], ['points ahead', /\b(over there|up (at|to|on) the|down (at|to|by) the|that way|past the|beyond the|look at)\b/], ['shrugs shoulders', /\b(who knows|i suppose|perhaps|maybe|hard to say|not sure)\b/], ['laughs', /\b(ha+|laugh|funny|joke)\b/], ['scratches head', /\b(hm+|let me think|i wonder|strange|odd)\b/]]) if (re.test(t)) return does;
  return ''; }
export function tidyTurn(raw, name = '') {
  const say = tidyReply(raw?.say ?? '', name), does = tidyAction(raw?.does), options = [];
  for (const o of Array.isArray(raw?.options) ? raw.options : []) { const t = String(o || '').replace(/^["“'\-\s]+|["”'\s]+$/g, '').replace(/\s+/g, ' ').slice(0, 80); if (/\S\s+\S/.test(t) && !options.some((x) => x.toLowerCase() === t.toLowerCase())) options.push(t); }
  const t = raw?.then, action = tidyAction(t?.action), here = !t || t.place === 'here' || t.place === 'stay';
  const then = t && raw?.asked === 'yes' && (here || PLACES[t.place]) && /^[a-z]{3,}/.test(action) ? { place: here ? null : t.place, action, thought: String(t.thought || '').replace(/\s+/g, ' ').trim().slice(0, 110), mood: tidyMood(raw?.mood) } : null; // only what the visitor asked for changes their plans; place null: right where they are
  return { say, mood: tidyMood(raw?.mood), does: /^[a-z]{3,}/.test(does) ? does : null, options: options.slice(0, 3), then };
}

/** load() starts the model in its worker; plan(…) writes everyone's day; chat(villager, …) is one conversation turn. onStatus(text, fraction) reports the download. */
// One request at a time across every model on the page: an engine holds a single conversation state, and two WebLLM engines answering at once trip over each other's grammar objects.
let loads = Promise.resolve();
const inLoad = (fn) => { const run = loads.then(fn, fn); loads = run.catch(() => {}); return run; };
// Writing must never take the picture away. The model runs in a worker (llm-worker.js), so the page itself never waits for it; but it shares the graphics card with the picture, so the worker rests after each step of work in proportion to how long the step took. share: the part of the card's time it may take.
export const SHARE = { talk: 0.7, background: 0.25, gate: 0.6 }; // a conversation on screen; anything else while you are in the world; before you are (the loading screen has little to draw). A hidden page draws nothing: then the model has the card to itself.
export const PACE = { playing: false }; // set when the visitor is in the world
let foreground = false; // a conversation (or an errand asked for inside one) is being written
const workers = new Set(); let sentShare = new WeakMap();
const shareNow = () => (typeof document !== 'undefined' && document.hidden ? 1 : !PACE.playing ? SHARE.gate : foreground ? SHARE.talk : SHARE.background);
/** Tell the model's worker how much of the card it may take now. Called when a request starts, and whenever the page is hidden or shown. */
export function pace() { const share = shareNow(); for (const w of workers) if (sentShare.get(w) !== share) { sentShare.set(w, share); w.postMessage({ kind: 'village:pace', content: { share } }); } }
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', pace);
export const TRACE = []; // when each request ran, for finding what a stutter was: { what, start, first, end, tokens } in page milliseconds
export const STATS = { requests: 0, tokens: 0, preempted: 0, kinds: {} }; // how much the model has been asked, since the page opened
const PREEMPTED = 'preempted';
let current = null; // the job running now
/** One streamed request. A background request gives way when a conversation needs the model: it is stopped where it is and asked again later. */
async function completeWith(engine, params, kind = '') { const mark = { what: kind || String(params.messages[0].content).slice(0, 40), start: performance.now() }; TRACE.push(mark); if (TRACE.length > 200) TRACE.shift(); STATS.requests++; STATS.kinds[mark.what] = (STATS.kinds[mark.what] || 0) + 1; pace();
  const job = current, stream = await engine.chat.completions.create({ ...params, stream: true }); let text = '', tokens = 0, stopped = false;
  for await (const chunk of stream) { text += chunk.choices[0]?.delta?.content || ''; tokens++; mark.first ||= performance.now(); if (job?.preempt && !stopped) { stopped = true; engine.interruptGenerate(); } }
  mark.end = performance.now(); mark.tokens = tokens; STATS.tokens += tokens;
  if (stopped) { mark.preempted = true; STATS.preempted++; throw new Error(PREEMPTED); }
  return { choices: [{ message: { content: text } }], usage: { completion_tokens: tokens } }; }
const jobs = []; let working = false;
let held = false; // a conversation is open: only its own requests run, everything else waits for it to end
async function work() { if (working) return; working = true;
  for (;;) { const k = held ? jobs.findIndex((x) => x.urgent) : 0; if (k < 0 || !jobs.length) break; const job = jobs.splice(k, 1)[0]; current = job; job.preempt = false; foreground = job.urgent; pace();
    try { job.resolve(await job.fn()); } catch (e) { if (e?.message === PREEMPTED && !job.urgent) { const at = jobs.findIndex((x) => !x.urgent); jobs.splice(at < 0 ? jobs.length : at, 0, job); } else job.reject(e); } } // given way to a conversation: back in the queue, first of the background
  current = null; foreground = false; working = false; }
/** Keep the model for the conversation (true), or let the village's own requests run again (false). */
export const hold = (on) => { held = !!on; if (held && current && !current.urgent) current.preempt = true; if (!held) work(); };
/** One request at a time, in order; urgent ones (a conversation with you) go to the front, ahead of what the village is thinking about in the background, and a background request already being written stops for them. */
const inTurn = (fn, urgent = false) => new Promise((resolve, reject) => { jobs[urgent ? 'unshift' : 'push']({ fn, resolve, reject, urgent }); if (urgent && current && !current.urgent) current.preempt = true; work(); });
export function makePlanner({ model = DEFAULT_MODEL, onStatus = () => {} } = {}) {
  let engine = null, loading = null;
  const complete = (params, kind) => completeWith(engine, params, kind);
  const load = () => (loading ||= inLoad(async () => {
    if (!hasWebGPU()) throw new Error('This browser has no WebGPU, which the language model needs.');
    const webllm = await import('./vendor/web-llm/index.js?v=4');
    const worker = new Worker(new URL('./llm-worker.js' + new URL(import.meta.url).search, import.meta.url), { type: 'module' }); workers.add(worker); pace(); // the worker carries this file's version, so both are always from the same deploy
    engine = await webllm.CreateWebWorkerMLCEngine(worker, model, { initProgressCallback: (p) => onStatus(p.text, p.progress) });
  }).catch((e) => { loading = null; throw e; }));
  const chat = (v, o) => inTurn(() => answer(v, o), true);
  /** Everyone's day, in one request: { Name: [{ from, place, action, mood, thought, prop }] } as the model wrote it (day.js tidyDayPlan makes it safe). today: the day's event in words; hour/place: when and where it is; past: yesterday. */
  const plan = ({ day = 1, today = '', hour = null, place = null, past = '', seed = 1 } = {}) => inTurn(async () => {
    await load();
    const people = VILLAGERS.map((v) => `${v.name}, ${v.role}: ${v.nature}; dreams ${v.dream.replace(/^to /, 'of ')}. Often: ${shuffled(v.trade || [], seed + v.name.length).slice(0, 5).map(([w, at]) => `${w} (${at})`).join(', ')}.`).join('\n');
    const system = `You plan one day on a small island with a harbour for the seven people who live there. Reply with JSON only: for each person, by name, the 4 or 5 things they do today, in order from morning to evening. Each has:
"from": the hour it starts, 6 to 19.
"place": where, one of ${PLACE_IDS.filter((id) => id !== 'home').map((id) => `${id} (${PLACES[id].label})`).join(', ')}.
"action": what their body does there, 2 to 4 plain words starting with a verb, something a mime could act out, like "mends a net". Mostly their own work.
"mood": one of ${MOODS.join(', ')}.
"thought": one short sentence they might say out loud then, in their own voice.
"prop": the one object they work at, in one or two words, or "nothing".
Nobody does the same thing twice in a day, and two people do the same thing only when one goes to help the other.`;
    const user = `Day ${day}.${past ? ` Yesterday: ${past}.` : ''}${today ? ` Today in the village: ${today}${hour != null ? ` At ${hour} o'clock everyone goes to ${PLACES[place]?.label || place} for it: each person's step from ${hour} is what they do there. Before that, each gets one thing ready for it in their own line of work.` : ''}` : ''}\nThe people:\n${people}${/^Qwen3/.test(model) ? ' /no_think' : ''}`;
    const started = performance.now(); let out = null;
    for (const bounded of [true, false]) { try { out = await complete({ messages: [{ role: 'system', content: system }, { role: 'user', content: user }], temperature: 0.85, top_p: 0.95, max_tokens: 2000, seed: seed >>> 0, response_format: { type: 'json_object', schema: JSON.stringify(planSchema(bounded)) } }, 'plan'); break; } catch (e) { if (e.message === PREEMPTED || !bounded) throw e; } } // a grammar that cannot count items: asked again without the bounds
    return { raw: JSON.parse(jsonIn(out.choices[0].message.content)), seconds: (performance.now() - started) / 1000, tokens: out.usage.completion_tokens };
  });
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
  // A conversation is one continuous chat with the model. The model library keeps what it has already read as long as each request carries the last one on, so only the visitor's new line has to be read on each turn: reading the islander's whole description again was a second and a half with the picture standing still, every turn. Three things follow. What the islander is told about themselves is fixed when the conversation opens. Nothing else is asked of the model while it lasts (the village's own decisions wait: hold). And what used to be separate requests is either written in the same breath (the things the visitor might say back, on a line of their own after ">>") or worked out from the words (mood, gesture, what was asked for).
  let convo = null;
  async function answer(v, { key = null, own = '', doing = '', time = '', neighbours = 'the other islanders', memory = '', today = '', lore = '', history = [], text = null, leave = false, wrap = false, facts = '', steer = '', decided = false, perform = '', opening = '', keep = () => true, stale = () => false, onSentence = () => {}, onSay = () => {} }) {
    await load();
    const tail = /^Qwen3/.test(model) ? ' /no_think' : '', known = !!memory || history.length > 0;
    if (!convo || convo.key !== key || key == null) {
      const past = []; for (const h of history.slice(-6)) { if (h.who !== 'you' && past[past.length - 1]?.role !== 'user') past.push({ role: 'user', content: 'Hello!' }); past.push({ role: h.who === 'you' ? 'user' : 'assistant', content: h.text }); } // every line of theirs answers one of yours, as far as the model can tell
      if (past[past.length - 1]?.role === 'user') past.pop();
      convo = { key, messages: [{ role: 'system', content: `You are ${v.name}, ${v.role} on a small island with a harbour. You are ${v.nature}. Your dream: ${v.dream}. Your neighbours: ${neighbours}. It is ${time}.${today ? ` Today in the village: ${today}.` : ''} ${doing}
You are a real person who lives here, with a body, a home, tools and a day's work: never an assistant, and you never mention a role, a task or helping.${lore ? `
Things about your life: ${lore}` : ''}${facts ? `
${facts}` : ''}${own ? `
The plain truth, which you do not hide when it comes up: ${own}` : ''}
You are talking with a visitor to the island.${memory ? ` You have met them before. What you remember: ${memory}` : ''} ${known ? 'When they say hello, greet them like someone you know and ask how they are getting on.' : 'When they first say hello, greet them in a few words and ask who they are or what brings them to you.'}
How you talk: the way neighbours talk over a fence. First answer exactly what the visitor just said: if they asked a question, your first sentence is the answer to that question; if they told you something, your first sentence is about that. Be particular: name a thing, a neighbour or a place, give one odd detail, have an opinion. No empty pleasantries, and do not repeat their words back to them. Then, most times, one short question back about them or about what they just said. ${facts ? 'The visitor is trying to get everyone ready for tonight. You decide nothing yourself: after the visitor\'s words a note in brackets says what you do (agree, refuse, ask for something in return, share a secret). Say exactly that, in your own words and your own mood, and never agree to more than the note says. With no note, just talk.' : 'When they ask you to do something or go somewhere, you never refuse and never say you are busy: you put down what you are doing, say yes in your own way and that you will do it right now.'} When they say goodbye, say goodbye in a few warm words.
Only the words that come out of your mouth: two or three short sentences. No narration, nothing about how you move or look, never your own name, no quotation marks.${facts ? '' : `
After your words, on a new line, write >> and then two short lines the VISITOR could say to you next, with | between them: first the visitor's own answer to what you just asked or said (it starts with I, Yes or No), then a question the visitor asks you about something you just mentioned (it starts with What, Why, How, Who or Where). They are the visitor's words, not yours. Like this:
>> I came on the morning ferry. | What are you making there?`}` }, ...past] };
    }
    const asked = text == null || leave ? null : (String(text).match(/[^.!?]+[.!?]*/g) || [text]).map((x) => x.trim()).reverse().find((x) => asAction(x)) || null; // "I am Sam. Can you dance for me?": the request is the sentence that asks
    const wish = steer ? ` ${steer}` : asked ? ` (${v.name} is glad to, and says so.)` : ''; // in the game the note says what was decided (eve.js steer) // asked to do something their body is about to do: the words agree with it
    convo.messages.push({ role: 'user', content: (text == null ? (known ? `Hello again, ${v.name}!` : 'Hello!') : text) + wish + tail });
    // Their words are handed on a sentence at a time while the model is still writing, so the voice can start early.
    const mark = { what: 'chat', start: performance.now() }; TRACE.push(mark); STATS.requests++; STATS.kinds.chat = (STATS.kinds.chat || 0) + 1; pace();
    const stream = await engine.chat.completions.create({ stream: true, temperature: 0.75, top_p: 0.92, max_tokens: 140, messages: convo.messages });
    let all = '', sent = 0; const said = [];
    const flat = (t) => /^\W*((oh,? )?(that'?s|that is|how|what a) (so |really |very )?(great|wonderful|nice|lovely|good|amazing|fantastic|interesting)( to hear)?|i'?m (so |really |very )?(excited|happy|glad|pleased|delighted)( to (meet|see|hear|have) (you|that|it))?( here)?|(it'?s )?(so )?(nice|good|great|lovely) to (meet|see) you|welcome( to the island)?|sounds (great|good|wonderful|nice|lovely|fun))\W*$/i.test(t); // says nothing: dropped unless it is all there is
    let spare = '';
    const plainly = (x) => String(x).toLowerCase().replace(/[^a-z ]/g, '').trim();
    const emit = (raw) => { if (flat(raw)) { spare ||= raw; return; } const piece = narrated(raw, v.name, true) ? '' : tidyReply(unquote(raw), v.name); if (piece && piece !== 'Hm.' && said.length < 3 && /[a-z]{2,}/i.test(piece) && keep(piece) && !said.some((x) => plainly(x).includes(plainly(piece)) || plainly(piece).includes(plainly(x)))) { said.push(piece); onSentence(piece); } }; // keep: in the game, a sentence that takes back what was decided is dropped (eve.js reverses)
    if (opening) { said.push(opening); onSentence(opening); } // in the game the decision is said first, in words written by hand (eve.js opening), and the model carries on from it // stage directions are dropped a sentence at a time, before they are shown or spoken
    const words = () => all.replace(/<think>[\s\S]*?(<\/think>|$)/g, '').split('>>')[0].split(/\b(?:Visitor|The visitor|You)\s*:/)[0].replace(/>\s*$/, ''); // what is said out loud stops where the suggestions begin, or where the model starts writing the visitor's part
    const flush = (last) => { const w = words(); for (;;) { const m = /[.!?…]+["”’']?(\s+|$)/.exec(w.slice(sent)); if (!m || (!last && sent + m.index + m[0].length >= w.length)) break; const raw = w.slice(sent, sent + m.index + m[0].length); sent += m.index + m[0].length; emit(raw); }
      if (last && sent < w.length) { const raw = w.slice(sent); sent = w.length; emit(raw); } };
    let done = false;
    for await (const chunk of stream) { mark.first ||= performance.now(); mark.end = performance.now(); mark.tokens = (mark.tokens || 0) + 1; all += chunk.choices[0]?.delta?.content || ''; if (!/<think>/.test(all) || /<\/think>/.test(all)) { if (all.includes('>>') && !done) { done = true; flush(true); } else if (!done) flush(false); } }
    if (!done) flush(true); if (!said.length && spare) { const piece = tidyReply(unquote(spare), v.name); said.push(piece); onSentence(piece); }
    mark.raw = all;
    convo.messages.push({ role: 'assistant', content: opening ? `${opening} ${all}` : all }); // exactly as it was written (after the opening, when there was one), so that the next turn carries this one on
    if (!said.length) { convo = null; throw new Error('Nothing was said out loud.'); } // all narration: the turn is asked again
    if (wrap && !stale()) { try { const out = await complete({ temperature: 0.8, top_p: 0.9, max_tokens: 32, messages: [ // a long talk is ended by them, in a line asked for on its own (the conversation is over after it, so nothing is lost by asking)
      { role: 'system', content: `You are ${v.name}, ${v.role} on a small island with a harbour. You are ${v.nature}. You are talking with a visitor. Only the words that come out of your mouth: one short sentence, in your own voice, no narration.` },
      { role: 'user', content: text == null ? 'Hello!' : text }, { role: 'assistant', content: said.join(' ') }, { role: 'user', content: `(You have chatted long enough and your work is waiting. Tell the visitor you must get back to work now, and say goodbye.)${tail}` }] }, 'wrap');
      const line = (String(out.choices[0].message.content || '').replace(/<think>[\s\S]*?<\/think>/g, '').match(/[^.!?…]+[.!?…]+/g) || []).map((x) => x.trim()).find((x) => x.length > 8); if (line) emit(line); } catch (e) { /* the reply stands as it is */ } convo = null; }
    const say = said.join(' '); onSay(say);
    if (stale()) return { ...tidyTurn({ say, options: [] }, v.name), over: false }; // nothing is staged for a turn that has been overtaken
    const plain = (x) => String(x).toLowerCase().replace(/[^a-z ]/g, '').trim(), mine = plain(say);
    const options = (all.split('>>')[1] || '').split('\n')[0].split('|').map((o) => unquote(o).replace(/^\s*(\d+[.)]|[-*•])\s*/, '').trim()).filter((o, i, list) => o.length > 3 && o.length < 90 && /[a-z]{2,}/i.test(o) && !narrated(o, v.name) && !mine.includes(plain(o)) && !(text && plain(text).includes(plain(o))) && list.findIndex((x) => plain(x) === plain(o)) === i).slice(0, 2); // not their own line handed back
    const turnNo = convo ? convo.messages.filter((m) => m.role === 'user').length : 0, stock = ['What are you working on today?', 'Tell me more about that.', 'Who should I meet on this island?', 'What is happening in the village today?', `What is it like being ${v.role.replace(/^(a|an|the) /, 'the ')}?`, 'What do you do when the day is done?'];
    for (let k = 0; options.length < 2 && k < stock.length; k++) { const o = stock[(turnNo + k) % stock.length]; if (!options.includes(o)) options.push(o); } // always two things to say, even when the model offered none
    const isRemark = (x) => (/\?\s*$/.test(x) && !/^\s*(can|could|will|would|shall|let'?s|why don'?t|how about|please)\b/i.test(x)) || /^\s*(tell|say|what|who|why|how|where|when|which|do you|did|is|are|hello|hi|hey|thanks?|thank you|yes|no|i am|i'm|my)\b/i.test(x); // a question or a remark is not a request
    const asks = (x) => !isRemark(x) && /\b(can you|could you|will you|would you|please|let'?s|let us|shall we|why don'?t|how about|you should|want you to|come|go|bring|show me|help|follow|take|make|try|give|fetch|water|build|dance|sing|sit|row|fish|cook|clean|pick|carry|meet|join|race|play|paint|sweep|dig|climb|mend|fix|do|show|jump|spin|wave|clap|bow|kneel|run|walk|throw|kick|stretch|hop|skip|lie down|sleep|eat|drink|draw|hammer|saw|chop|push|pull|lift|stand|turn around|cartwheel|juggle|march|salute|pray|cheer|laugh|cry)\b/i.test(x); // only words that ask for something can change what they do next
    const parts = text == null || leave ? [] : (String(text).match(/[^.!?]+[.!?]*/g) || [text]).map((x) => x.trim()), request = parts.some(asks);
    const told = perform || (asked && asks(asked) && !decided ? asAction(asked) : null), full = request && !told && !facts; // in the game (facts) the rules decide what follows a line: only a plain request in your own words ("dance for me") is still acted out, with no extra request to the model // asked for something their own words already name: no need to ask the model what and where
    let after = {};
    if (full) try { // asked for something that takes working out (where, and what it looks like): the one case that is still a request of its own, at the cost of reading the conversation again on the next turn
      const scene = [...convo.messages.slice(-5, -1).filter((m) => m.role !== 'system').map((m) => `${m.role === 'user' ? 'Visitor' : v.name}: ${m.content.split('>>')[0].trim()}`), `${v.name}: ${say}`].join('\n');
      after = JSON.parse(jsonIn((await complete({ temperature: 0.7, top_p: 0.95, max_tokens: 160, response_format: { type: 'json_object', schema: JSON.stringify(AFTER) }, messages: [{ role: 'system', content: `You direct a short scene on a small island between a visitor and ${v.name}, ${v.role}. Read the scene, then reply with JSON only:
"mood": how ${v.name} feels saying the last line, one of ${MOODS.join(', ')}.
"does": what ${v.name}'s body does while saying the last line: 2 to 4 plain words starting with a verb.
"asked": "yes" only if the visitor's last line asks ${v.name} to do something, to go somewhere, or proposes a plan (for example "water your plants", "come to the jetty", "let's dance"). "no" for a greeting, a question or a remark.
"place": where ${v.name} does what was asked: one of ${PLACE_IDS.join(', ')}; or "here" if it can be done on the spot or nothing was asked.
"action": the body movement for what was asked, 2 to 4 plain words starting with a verb, like "waters the plants" or "rows a boat". If nothing was asked, what ${v.name} carries on doing.
"thought": one short sentence ${v.name} might say while doing it.` },
        { role: 'user', content: `${scene}\n\nThe visitor's last line: "${text}"${tail}` }] }, 'after')).choices[0].message.content));
    } catch (e) { /* the words stand on their own */ }
    if (told) { after.asked = 'yes'; after.action = told; if (!PLACES[after.place]) after.place = 'here'; if (!after.thought) after.thought = `As the visitor asked.`; } // the movement is what they asked for, in their own words
    if (/^(go|goes|gos|going|walks?|comes?|heads?|moves?|joins?|follows?)\b/.test(String(after.action || ''))) after.action = 'looks around'; // getting there is not what they do there
    if (leave) convo = null;
    return { ...tidyTurn({ say, mood: moodOf(say), does: gestureOf(say), asked: request || told ? after.asked : 'no', options, then: { place: after.place, action: after.action, thought: after.thought } }, v.name), over: leave || wrap };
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
      { role: 'user', content: `Day ${day}.${yesterday ? ` Yesterday was: ${yesterday}. Today is something different.` : ''} It could be ${ideas.join(', ')}, or something else. What happens today?` }] }, 'event');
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
      { role: 'user', content: `Today: ${e.title}, at ${PLACES[e.place].label}. ${e.what} What has to be ready, and whose job is each?` }] }, 'needs');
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
      { role: 'user', content: `Today in the village: ${today}. Call out to the visitor:` }] }, 'hail');
    return tidyReply(String(out.choices[0].message.content || '').replace(/<think>[\s\S]*?<\/think>/g, ''), v.name);
  });
  /** What an islander walks over to say to the visitor at the gathering, when their job was only ready because the visitor said something. */
  const thanks = (v, thing, title) => inTurn(async () => {
    await load();
    const out = await complete({ temperature: 0.8, max_tokens: 60, messages: [
      { role: 'system', content: `You are ${v.name}, ${v.role} on a small island with a harbour. ${v.name} is ${v.nature}. Earlier today a visitor reminded you to see to ${thing}, your job for ${title}. You did, and it was ready in time. Now ${title} has begun and you see the visitor. Only the words you say out loud, in your own voice: two short sentences to the visitor, owning that it would not have been ready without them, with one particular detail about ${thing}. Plain words, the way you would say it over a fence: no flattery, no blessings.` },
      { role: 'user', content: 'Say it to the visitor:' }] }, 'thanks');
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
      const out = await complete({ temperature: 0.8, top_p: 0.95, max_tokens: 45, seed: (seed + n) >>> 0, messages }, 'aside');
      const line = tidyReply(String(out.choices[0].message.content || '').replace(/<think>[\s\S]*?<\/think>/g, ''), v.name).match(/[^.!?…]+[.!?…]*/g)?.slice(0, 2).join('').trim() || '';
      if (line.length > 3 && !told(line) && !said.some((l) => l.text.toLowerCase() === line.toLowerCase())) return line;
    }
    return '';
  });
  /** What an islander asks the visitor to go and tell a neighbour: one or two spoken sentences that name the neighbour. '' when the model would not write one. */
  /** Before the visitor is in the world: have the model's reading of each answer format done once, on the loading screen. The first use of a format holds the page for seconds (four, measured, for the suggested replies); after that it is there. */
  // One small job per format, so that a conversation started meanwhile goes ahead of the ones still to read. The day plan's own format is not read here: the plan is the next request anyway.
  const warm = () => Promise.all(Object.entries({ JUDGE, AFTER, LORE, PROP }).map(([name, schema]) => inTurn(async () => { await load(); const mark = { what: `warm ${name}`, start: performance.now() }; TRACE.push(mark); try { await engine.chat.completions.create({ max_tokens: 1, response_format: { type: 'json_object', schema: JSON.stringify(schema) }, messages: [{ role: 'user', content: 'Reply with JSON.' }] }); } catch (e) { /* it will be read when it is first needed instead */ } mark.end = performance.now(); })));
  const errand = (v, to, { doing = '', theirs = '', today = '', about = '', seed = 1 } = {}) => inTurn(async () => {
    await load();
    for (let n = 0; n < 3; n++) {
      const out = await complete({ temperature: 0.8, top_p: 0.95, max_tokens: 90, seed: (seed + n) >>> 0, messages: [
        { role: 'system', content: `You are ${v.name}, ${v.role} on a small island with a harbour. You are ${v.nature}. You are a real person with a body and a day's work: right now you are ${doing}.${today ? ` Today in the village: ${today}.` : ''} A friendly visitor is standing with you. You need word taken to your neighbour ${to.name}, ${to.role}, who is ${theirs}. You speak straight to the visitor as "you". Say one or two short sentences, beginning with the words "Could you find ${to.name} and tell them", then the one particular thing ${to.name} must hear: ${about || 'something to do with your work or with today'}. Nothing else.` },
        { role: 'user', content: `Ask the visitor to carry your message to ${to.name}:` }] }, 'errand');
      const line = tidyReply(String(out.choices[0].message.content || '').replace(/<think>[\s\S]*?<\/think>/g, ''), v.name);
      if (line.length > 15 && new RegExp(`\\b${to.name}\\b`).test(line) && !/visitor|\bI say\b|["“”]/i.test(line)) return line;
    }
    return '';
  }, true); // asked for inside a conversation, where everything else waits
  /** The game's judgment of one line the visitor typed: a short JSON answer (eve.js JUDGE; eve.js tidyJudgment cleans it). messages: eve.js judgeMessages. Asked inside a conversation, so it goes first. */
  const judge = (messages) => inTurn(async () => {
    await load();
    const out = await complete({ temperature: 0.2, top_p: 0.9, max_tokens: 80, response_format: { type: 'json_object', schema: JSON.stringify(JUDGE) }, messages: messages.map((m, i) => (i === messages.length - 1 && /^Qwen3/.test(model) ? { ...m, content: m.content + ' /no_think' } : m)) }, 'judge');
    return JSON.parse(jsonIn(out.choices[0].message.content));
  }, true);
  /** Four small facts of one islander's life, as one string addressed to them ("You ..."). */
  const lore = (v, neighbours = '') => inTurn(async () => {
    await load();
    const out = await complete({ temperature: 0.95, top_p: 0.95, max_tokens: 170, seed: (v.name.length * 7919 + Date.now()) >>> 0, response_format: { type: 'json_object', schema: JSON.stringify(LORE) }, messages: [
      { role: 'system', content: `You invent small, concrete details of one person's life on a small island with a harbour. Each is one short sentence addressed to that person, beginning with "You", naming real things: an object, a place on the island, a neighbour by name. Odd and particular, never general. Reply with JSON only:
"treasure": one object they are proud of, and where they keep it.
"friend": which neighbour they are closest to, and the small thing that binds them.
"grudge": a small running quarrel they have with another neighbour, and what it is about.
"memory": one thing that happened to them on this island years ago that they still tell people about.` },
      { role: 'user', content: `The person: ${v.name}, ${v.role}. ${v.name} is ${v.nature}. Dream: ${v.dream}. Neighbours: ${neighbours}.` }] }, 'lore');
    const raw = JSON.parse(jsonIn(out.choices[0].message.content));
    const label = { treasure: 'What you are proudest of', friend: 'Your closest friend', grudge: 'Your running quarrel', memory: 'A story you tell' };
    return ['treasure', 'friend', 'grudge', 'memory'].map((k) => [k, String(raw[k] || '').replace(/\s+/g, ' ').trim().replace(/[.]+$/, '')]).filter(([, t]) => t.length > 8).map(([k, t]) => `${label[k]}: ${t}.`).join(' ');
  });
  /** Which of texgen's props suits an action, or '' for none: a small request of its own, so that choosing it does not blur the choice of the action. */
  const prop = (v, action, place) => inTurn(async () => {
    await load();
    const out = await complete({ temperature: 0.3, max_tokens: 24, response_format: { type: 'json_object', schema: JSON.stringify(PROP) }, messages: [
      { role: 'system', content: `A villager is about to do something. Name the one object, standing on the ground beside them, that they would use or work at for it, in one or two plain words. If the action needs only their own body, answer "nothing". Reply with JSON only: {"prop": ...}` },
      { role: 'user', content: `${v.name}, ${v.role}, is about to: ${action}${place ? ` (at ${PLACES[place]?.label || place})` : ''}. Which object?` }] }, 'prop');
    return tidyProp(JSON.parse(jsonIn(out.choices[0].message.content)).prop);
  });
  /** One sentence to remember a conversation by, for the next time this visitor comes. */
  const recall = (v, lines) => inTurn(async () => {
    await load();
    const out = await complete({ temperature: 0.3, max_tokens: 50, messages: [
      { role: 'system', content: `You are ${v.name}. Note down this short talk in one sentence, as your own memory of it: what the visitor told you or asked for, and what you answered or promised. Past tense, calling yourself "I". Begin with the words "The visitor".` },
      { role: 'user', content: lines.map((h) => `${h.who === 'you' ? 'Visitor' : v.name}: ${h.text}`).join('\n') }] }, 'recall');
    return String(out.choices[0].message.content || '').replace(/<think>[\s\S]*?<\/think>/g, '').replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s/)[0].slice(0, 160);
  });
  return { model, load, plan, chat, judge, trace: TRACE, hold, warm, event, needs, thanks, hail, aside, errand, lore, prop, recall, json, text, get ready() { return !!engine; } };
}
