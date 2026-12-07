# Village life

Open `/village/` on the local server. The page is texgen's world player showing Gullwind Coast (the Wind Waker study
island), with a village running on top of it. Nothing is added to the world: its seven people are the island's own cast.

Everything an islander says, how they sound and how they move comes from a model running in the page. Nothing is written
or animated by hand, so the village waits behind a loading screen until all four models are in and the
first few body motions exist.

| Part | File | What it does |
| --- | --- | --- |
| Language model | `planner.js` | Decides what each islander does next, and writes every conversation turn: their words, their reaction, your reply options, what they do next. |
| Motion model | `../texgen/sprong.js` | Makes every motion from words with SprongMotion-14M, at the moment a body needs it, and fits it to the figure. |
| Voice model | `voice.js`, `voice-worker.js` | Speaks every line with KittenTTS. |
| Object model | `maker.js` | Builds the thing an islander works at (a cart, a workbench) from a few stacked pieces a second small language model lists. |
| Scheduler | `life.js` | The plain part: the loading gate, the clock, walking people between places, the panel. |

`coast.js` names the places on the island, who the islanders are (name, role, nature, dream, voice: the facts the language
model is told), and the way between the meadow, the hill and the jetty. `index.html` borrows texgen's page (styles, import
map, markup) at load time. Texgen carries two small hooks for this: an actor with a `script` function is told where to go,
which clip to play and what to say (its stock gestures and lines are then switched off), and a text field marked `data-live`
does not pause the world while you type. The visitor you walk as is texgen's own character and is not part of the village.

## The language model

[WebLLM](https://github.com/mlc-ai/web-llm) 0.2.89 (vendored in `vendor/web-llm`, Apache-2.0) on WebGPU; the model comes
from Hugging Face and is cached by the browser.

**What they do.** Nobody has a day written in advance. Shortly before an islander finishes what they are doing, one
request asks what they do next: a place, an action, a thought, a mood and how many hours it lasts, held to a JSON schema and
cleaned afterwards (`tidyEntry`). The request says who they are, their dream, the time of day, what they have done so far
today and what the others are doing right now, plus a handful of movement ideas in a different order each time. An answer
that is one bare word, repeats something from today or copies a neighbour elsewhere is asked for again. From eight in the
evening they are sent home; they sleep through the night and decide afresh after dawn. Each decision takes under a second.
Only the day number and each islander's last few doings are kept in `localStorage`.

**Conversations.** Each turn is three small requests: the spoken reply as plain text (shown and spoken at once); then, written
from the visitor's side, three things you could say back to that line (a reaction, a question, a suggestion); then what the
body does and what the islander goes and does when the talk ends. You can always type your own line instead. When the talk ends that last part
becomes what they are doing, at once, so asking someone up to the lookout sends them there.

Tried through this page on an Apple laptop, seven islanders each:

| Model | Time for a whole day (earlier version) | Notes |
| --- | --- | --- |
| LFM2.5 1.2B (default) | about 3 s | Most varied places and thoughts; 2 of 9 replies needed a second try. |
| Qwen3 0.6B | 3 to 9 s | Always valid, but repeats the same few actions and flat thoughts. |
| Gemma 3 1B | 7 to 17 s | Slower; days often start at noon and stay in one place. |

Pick another with the menu (the page reloads and waits for it), or `?model=<WebLLM model id>`.

**Objects.** Each activity also names a prop, or none. Qwen2.5-Coder 0.5B (276 MB, a second WebLLM model) is asked to
build it and replies, held to a schema, with 2 to 7 layers from the ground up: shape (box, cylinder, sphere, cone, pyramid,
ring, log, wheel), colour from a fixed palette, size in centimetres, how many (one, a pair at the edges, four at the corners,
one along the back) and whether it rests on the layer before or on the ground. `maker.js` works out the positions and
builds one mesh, each flat face coloured as sunlit or shaded. Each palette colour wears one of texgen's procedural
textures (wood is planks, stone is cobble, clay is pottery, rope is weave…), generated once with texgen's own `generate`
and reduced to light and dark so the palette sets the colour. All requests to the two language models take turns in one
queue: two WebLLM engines answering at once break each other. The prop stands in front of the islander while they work and
is cleared away when they move on; the same words always give the same object. Two formats were tried on a dozen prompts
with both LFM2.5 and Qwen-Coder: asking for x/z coordinates gave heaps of unrelated pieces from both; stacked layers hold
together, and Qwen-Coder's were the more recognisable. They are still toy-block sketches (a crate, a stool and a post read
well; a boat or a broom often does not), made in 2 to 7 seconds each.

**Moods.** Every activity and every conversation line also carries a mood from the twelve faces of texgen's expression
engine (happy, curious, worried, proud…). The face shows it, and the mouth moves whenever that islander's voice is playing.

## Motions

Every clip a villager plays is `a person <words>` sent to SprongMotion and retargeted. Five are made at the loading screen
because every body needs them at once: stands still, walks forward, talks while gesturing with both hands, stands and nods,
lies down on the ground. Walking speed is taken from the generated walk (its stride times the figure's leg length), so feet
do not slide. Everything else is made when it is needed: an action when the islander sets off towards it (about a second;
they stand until it is ready), a reaction the moment the language model names it in a conversation. A clip is kept and
shared by everyone who does the same thing.

**Motion prompts** (on by default, tick box in the panel) shows over each head, and in the panel, the exact prompt the body
is playing, to judge how well the motion matches.

## Voices

[KittenTTS](https://github.com/KittenML/KittenTTS) nano 0.8 (15 M parameters, 25 MB int8 ONNX, Apache-2.0) runs in a worker
on ONNX Runtime Web; each islander has one of its eight voices and their own pace. The steps follow KittenTTS's own Python:
eSpeak phonemes (phonemizer.js), the model's symbol table, the voice's style row chosen by the line's length, and the same
5000-sample trim. A sentence is synthesised about four times faster than it plays. Islanders say what is on their mind when
you walk up, and speak every conversation reply. The runtimes are vendored in `vendor/ort` (MIT) and `vendor/phonemizer`
(Apache-2.0, containing eSpeak NG, GPL-3.0-or-later). Voices are on at every start; the Voices box mutes for that visit.

Talking back: E beside someone (or Enter, or click the hint) opens the conversation. Speak, where shown, uses the browser's own
speech recognition, which is not a model in this page.

## Checks

`node --test village/tests/*.test.mjs` covers the islanders' facts, the clean-up of activities and conversation turns, and the routes. The voice was checked in the browser by its numbers (length, level, no NaN) and its phonemes, not by ear.
`window.__village` exposes the clock, the people and the model log for inspection.
