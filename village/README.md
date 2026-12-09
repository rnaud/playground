# Village life

Open `/village/` on the local server. The page is texgen's world player showing Gullwind Coast (the Wind Waker study
island), with a village running on top of it. Nothing is added to the world: its seven people are the island's own cast.

Everything an islander says, how they sound and how they move comes from a model running in the page. Nothing is animated
by hand. The loading screen only waits for the world, the voice and the five motions every body needs (a few seconds);
the language model keeps loading after you go in, and until it is in everyone lives the plain day of their trade.

| Part | File | What it does |
| --- | --- | --- |
| Language model | `planner.js`, `llm-worker.js` | Plans the whole village's day in one request at dawn, and writes every conversation turn: their words, your reply options, what they do next. Runs in a worker. |
| Days | `day.js` | The plain day of each islander's trade (no model), and the clean-up of the model's day plan. |
| Motion model | `../texgen/sprong.js` | Makes every motion from words with SprongMotion-14M, at the moment a body needs it, and fits it to the figure. |
| Voice model | `voice.js`, `voice-worker.js` | Speaks every line with KittenTTS. |
| Props | `props.js` | Builds the thing an islander works at (a cart, an anvil) from texgen's own props; the language model picks which. |
| Scheduler | `life.js` | The plain part: the loading gate, the clock, who follows which day, walking people between places, the panel. |

`coast.js` names the places on the island, who the islanders are (name, role, nature, dream, voice: the facts the language
model is told), and the way between the meadow, the hill and the jetty. `index.html` borrows texgen's page (styles, import
map, markup) at load time. Texgen carries three small hooks for this: an actor with a `script` function is told where to go,
which clip to play and what to say (its stock gestures and lines are then switched off), and a text field marked `data-live`
does not pause the world while you type. A third lets a page frame the camera itself after the
player has moved (`walk.after`): during a conversation the village uses it for a shot over your shoulder that puts the
islander's face above the conversation band, and eases back when you leave. The visitor you walk as is texgen's own character and is not part of the village.

## The language model

[WebLLM](https://github.com/mlc-ai/web-llm) 0.2.89 (vendored in `vendor/web-llm`, Apache-2.0) on WebGPU, in a Web Worker
(`llm-worker.js`, through WebLLM's own `CreateWebWorkerMLCEngine`); the model comes from Hugging Face and is cached by the browser.

**What they do.** Each islander follows a day: a list of steps, each with the hour it starts, a place, an action, a mood, a
thought and the thing they work at. There are two kinds of day.

- **The trade day** (`day.js` `tradeDay`) is plain code, no model: the islander's own trade from `coast.js`, shuffled by the
  day number (so the same day is always the same, and the next one is different), an hour to two and a half at each thing
  from six in the morning, home at eight in the evening, with a short thought from a handful of patterns.
- **The day plan** is one request at dawn (`planner.plan`): for all seven islanders at once, four or five steps each
  (`{ from, place, action, mood, thought, prop }`), held to a JSON schema. It is told who they are, part of their trade, the
  day's event and when and where it is (so everyone's step at that hour is their part in it), and yesterday. `tidyDayPlan`
  cleans it: a real place, following the action where the trade says (`placeFor`), a short plain action that a body can
  do (not "thinks about bread", not two things at once), steps in order and at least half an hour apart, no thing twice
  running, the morning covered from six, home at eight, and a step left more than three hours long gets the islander's own
  trade in the middle. An islander whose plan is too thin keeps their trade day. It takes about 40 s with LFM2.5 1.2B while
  the loading screen is up and about two minutes in the background (it is paced, see below); everyone lives their trade day
  meanwhile.

**Who the model works for.** An islander more than 20 m from you, or off screen, follows their trade day and costs the
model nothing: no requests at all. One who is near and in sight, or talking with you, follows the day plan, and only they
talk with each other, get their particulars written (`planner.lore`), or come over to greet you. The switch happens when the
step they are on ends (`nextUp` in `life.js`), so coming into view never changes what someone is doing mid-task. What a
conversation asks of them (do something on the spot, go somewhere, see to their job for the event, help or fetch for a
neighbour) is done on top of the day, and when it is over they go back to the day's step for that hour. From eight in the
evening they go home and sleep through the night.

The day number, today's event and plan, and each islander's last few doings are kept in `localStorage`.

**Conversations.** Nobody speaks to you because you walk past: an islander talks when you talk to them (E), and islanders talk to each other. The reply is prompted as one side of a conversation, not a self-portrait: the islander is told to talk with the visitor, to answer in a few words, and each turn to turn it back a different way (a question about you, your opinion, an invitation, a tease, a bit of news); a first greeting asks who you are instead of saying what they are doing. Sentences that come back as stage directions or in the third person (`narrated`) are dropped before they are shown or spoken, and a turn with nothing left is asked again. What you might say next is written in a request of its own, as the visitor, because asked of the scene's "director" it came back as narration or in the islander's voice; and only words that ask for something can change what the islander does next. Each turn is three short requests, and a fourth when a question back or a goodbye is added.

A model this small answers and stops, so two things are asked for on their own and said in the same breath: a question back to you (with a greeting, and every other turn if the reply had none) and the goodbye. A conversation ends: say goodbye (or pick it, it is offered from your second line on) and they say theirs and the panel closes; after four or five of your lines they say they must get back to work. Esc leaves at once and never opens texgen's menu (with the pointer locked a browser gives Esc to the lock, not the page, so losing the lock is what closes the talk, and texgen is told through `walk.quiet` not to open its menu then).

When you ask for something that can be done on the spot ("can you dance for me?"), they do it in front of you: the movement is taken from your own words (`asAction`: "dances", "waters the plants"), made by the motion model, and the log shows the switch ("▶ Mira dances"); they carry on with it after you leave. Asked to go somewhere, they say yes, the talk closes and they set off.

Mouths move for as long as a voice is heard, whatever clip the body plays. First the spoken reply, as plain text and streamed: every sentence is shown
and handed to the voice the moment the model has written it, so they start speaking in well under a second. The islander is
told they are a person who lives here (never an assistant) and that they gladly do what a visitor asks. Then one request
stages the rest: their mood, what their body does, whether you asked for something (and if so where they go and what they
do), and three things you could say back. You can always type your own line instead. When the talk ends, what you asked
for becomes what they are doing, at once. Each islander also keeps one sentence about each of your last three talks
(another small request when you leave) and is told it the next time you come by.

**Which model.** One engine does everything, because two WebLLM engines answering at once break each other: running
Gemma for conversations next to LFM2.5 for the background would have meant two engines in one worker, taking turns and
holding both in memory. LFM2.5 1.2B is the default (it was Gemma 4 E2B; the saved choice is kept under a new key, so
everyone starts on the new default once). Gemma 4 E2B talks with more particulars and stays in the menu.

Tried through this page on an Apple laptop, seven islanders each (an earlier version, one decision at a time):

| Model | Time for a whole day (earlier version) | Notes |
| --- | --- | --- |
| LFM2.5 1.2B (default) | about 3 s | Most varied places and thoughts; 2 of 9 replies needed a second try. |
| Gemma 4 E2B | | Richest talk, about 5 s a turn; three times slower in the background. |
| Qwen3 0.6B | 3 to 9 s | Always valid, but repeats the same few actions and flat thoughts. |
| Gemma 3 1B | 7 to 17 s | Slower; days often start at noon and stay in one place. |

Pick another with the menu (the page reloads and waits for it), or `?model=<WebLLM model id>`.

**Objects.** Each step of the day plan names the object it is done with, in the model's own words (asked to choose from a
list, a small model picks the first entry every time); a trade-day step, or anything asked for in a conversation, takes the
object its own words name ("chops wood": a wood pile; `propOf`). `props.js` matches the words to one of 38 props texgen
already knows how to build (hand cart, anvil, market stall, washing line, wood pile, rowing boat…), or to none. Only the
day's event still asks the model for its object, when its title names nothing. `props.js` builds the chosen one with texgen's own geometry
and procedural textures, shades each surface as sunlit or in shadow, and stands it in front of the islander while they
work; it is cleared away when they move on.

Having a small model design the objects was tried first and dropped. `objects.html` keeps the experiment: 30 prompts
through LFM2.5 1.2B and Qwen2.5-Coder 0.5B, 1.5B and 3B, as stacked layers held to a schema (`maker.js`), as plain three.js
code, and as SVG drawings. At these sizes the models name sensible parts but cannot size or place them: a handful of the
30 are recognisable in any column, and several of those are the worked examples coming back. All requests to language
models take turns in one queue, because two WebLLM engines answering at once break each other.

**Moods.** Every activity and every conversation line also carries a mood from the twelve faces of texgen's expression
engine (happy, curious, worried, proud…). The face shows it, and the mouth moves whenever that islander's voice is playing.

## The day's event, and how a visit opens

Each morning the language model invents one thing the whole village does together (`planner.event`: a title, a sentence, a place, an hour between 11 and 17), then its three jobs, then the day plan, which is told about it (so mornings are spent getting ready for it). It is shown in the corner bar and told to whoever you talk to. An hour ahead, each islander's own part in it is set aside (`joinFor` → `p.joining`: one of the gathering movements, no two the same, and the thought their plan gave that hour); when the hour comes they all set off for the place together and stay for two hours.

"Enter the village" comes as soon as the world, the voice and the five body motions are ready; each islander is stood at their spot already at work on their trade day (`arrive()` finds the ground there by raycast). The language model loads in its worker meanwhile (a small line under the clock says how far it has got and when it is planning the day). Once it is in and the day is planned, the first islander within 12 m of you walks up, waves and tells you the news of the day in a line the model wrote for them (`planner.hail`), with word for you to carry. If you walk away before they reach you, the errand still shows in the corner. Talk to someone before the model is in and the conversation says it will answer once the model has loaded, with the percentage, and answers then.

Over every head is the name, what they are doing in plain words (`→ the jetty` while walking, the action once there) and, for a few seconds as they set off, the thought behind it. The motion prompt and object lines stay under the debug box.

## Trades and places

Each islander has a `trade` in `coast.js`: seven or eight things their work consists of, each with the place it is done (Finn mends a net at the jetty, Mira kneads dough at the big cottage). It is a repertoire, not a schedule: shuffled by the day it is the trade day, and five of them, shuffled, are offered to the model for the day plan, which may still think of something else. The place then follows from the action (`placeFor`: the trade first, then what the words are about), because the model is vague about where things are on this island.

## Villagers talking to each other

When two islanders are at work within a few steps of each other, both within 20 m of you and on screen, and the model is in, they talk: silently by default, as a bubble over the speaker one sentence at a time with the mouth moving, because nothing is spoken aloud unless you started it; the settings have a box to hear them. Who speaks first is given one thing to bring up (`opener` in `life.js`): the other's work, their own, an offer of a hand, a call for help, something to fetch, the day's event, what a third islander is doing right now, or you. Each of the four lines is then written by its speaker (`planner.aside`), who knows what both are doing and with which prop and answers the line before; the next is written while the last is being said. They face one another, speak in their own voices (quieter from further off) with the line in a bubble, and their tags read "talking with …".

Talk has consequences: after an offer of help one takes up the other's work beside them; after "fetch me…" the other walks off to another place and comes back; unless the answer was a no. Each remembers what the other said, so you can ask them about it.

## The gathering

At the event's hour each islander does one of the things people do at a gathering (clapping, dancing, raising a cup: `GATHER`, no two the same), standing in a ring around a prop the model picked for the event, each taking the free place nearest the side they came from. On the jetty, which is too narrow for a ring, they stand in a row.

## Errands

There is always word for you to carry. The islander who meets you asks you to find a neighbour and tell them something (`planner.errand`); it is shown in the corner bar and the neighbour's tag is starred. Walking up and pressing E delivers it as the first thing you say; they answer, often go and act on it, remember that you brought it, and then, still in the conversation, give you word of their own for someone else. The errand you are on is saved with the day.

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
5000-sample trim. A sentence is synthesised about four times faster than it plays. Only one voice is ever heard at a time: lines outside a conversation queue behind one another, and are dropped when you start talking to someone.
Islanders speak every conversation reply. The runtimes are vendored in `vendor/ort` (MIT) and `vendor/phonemizer`
(Apache-2.0, containing eSpeak NG, GPL-3.0-or-later). Voices are on at every start; the Voices box mutes for that visit.

Talking back: E beside someone (or Enter, or click the hint) opens the conversation. Speak, where shown, uses the browser's own
speech recognition, which is not a model in this page.

## Checks

`node --test village/tests/*.test.mjs` covers the islanders' facts, the clean-up of activities and conversation turns, the routes, the trade day and the clean-up of the day plan. The voice was checked in the browser by its numbers (length, level, no NaN) and its phonemes, not by ear.
`window.__village` exposes the clock, the people and the model log for inspection.

## A day adds up

The day's event needs three things to be ready, each one islander's job, made up by the language model to suit the event and their trades (`planner.needs`). They are listed under the event in the corner: ○ not started, … being seen to, ✓ ready.

- The first job is started on without anyone asking. The other two wait until somebody says something.
- That somebody is you. An errand is sent first to whoever has not started ("tell Bram the ropes must be ready before the launch"), and delivering it sets them to work. So does saying it yourself: one of the offered lines is "Shouldn't you be seeing to …?", and any words of your own about getting ready, starting or hurrying do the same. The conversation shows "Bram will see to the ropes, thanks to you".
- A job is ready once they have been at it for half an hour of village time. When the event starts, whatever is not ready is not ready.
- The gathering knows: people there praise what was ready, grumble about what was not and whose job it was, and say so when it was you who got someone going. Every conversation that day knows how things stand, and each islander knows the plain truth of their own job.
- Tomorrow remembers: the next day's talk carries yesterday's result, each islander their own part in it, and whoever you got going remembers that you did.

### You can see it

- Where the event will happen, a white ring on the ground marks the place kept for each thing. When a job is done the thing itself stands there: a boat, a pot, a flagpole, chosen from the job's own words (`tidyProp`), or by the model, or a crate. At the gathering an empty ring is a job nobody did.
- While someone is seeing to their job, that same object stands beside them where they work.
- If a thing was only ready because of you, its owner thinks of what to say (`planner.thanks`) and, once the event has started and you come within a dozen metres, walks over, waves and says it.

## Frame rate comes first

The picture itself is cheap (about 0.3 ms a frame, 252 draw calls, 47k triangles). What used to cost frames was the language model: it ran on the page's own thread, so every request was streamed and waited for a frame after each word, which held the frame rate to the model's speed whenever it was busy, and it was busy almost all the time (a decision and an object for each of seven islanders every hour or two, wherever they were).

- **The model runs in a worker** (`llm-worker.js`). The page never waits for it: words arrive as messages, and a conversation's sentences still go to the voice the moment they are written.
- **It shares the graphics card, so it is paced.** After each step of work (a word written, or a piece of a prompt read) the worker rests in proportion to how long that step took, so the model takes only its share of the card's time: 70% for a conversation, 25% for anything in the background once you are in the world, 60% behind the loading screen, all of it while the page is hidden (nothing is drawn then). The page tells the worker which (`pace()` in `planner.js`). A word takes about 17 to 20 ms of card time with LFM2.5 1.2B, so it can still cost the frame it lands in; pacing makes that one frame in four at most in the background.
- **Read a piece at a time.** `vendor/web-llm/index.js` carries a small local patch: in the background a prompt is read 48 words at a time, and the worker rests between pieces in the same way (`globalThis.__llmPrefill`, defined in the worker: a time-based rest, no frames).
- **Far less is asked.** One request plans everyone's day; nobody far away or out of sight asks the model for anything; objects come from the plan's own words. Before, every islander asked for a decision and an object every hour or two wherever they were (seven decisions in the first 1.8 village hours, with their objects and particulars behind them). Now a first day asks about eleven things in all (the event, its jobs and their objects, the day plan, the greeting and its errand, particulars for whoever is near), and then nothing until you talk to someone or two islanders near you start talking: measured, no requests at all in 2.1 village hours of standing at the landing.
- **In sooner.** The gate used to wait for the model, the event, every islander's first decision, object and motion and the greeting: 209 s from opening the page with Gemma 4 E2B. Now it waits for the world, the voice and five motions: about 7 s.
- **A conversation comes first.** A request for a conversation goes to the front of the queue, and a background request already being written is stopped where it is and asked again afterwards (`preempt`). While a conversation is open the village's own requests wait (`planner.hold`).
- **A conversation is one continuous chat.** The library keeps what the model has already read as long as each request carries the last one on. So what an islander knows about themselves is fixed when the conversation opens, and each turn is a single request: the islander's words, then on a line of their own after `>>` two things you might say back. Mood and gesture are read from the words (`moodOf`, `gestureOf`).
- **A hidden page keeps going.** The old pacing fell back to a timer when the page was hidden, which browsers slow to once a second: a decision took tens of seconds. The worker's rests are its own timers, which a hidden page does not slow, and the page thread no longer waits for anything.
- **Answer formats are read once** (`planner.warm`) when the model is in, so the first use of a format is not a pause in a conversation.

`planner.trace` records when every request started, when its first word came and when it ended, and `STATS` in `planner.js` (`__village.STATS`) counts them by kind, to match a stutter to its cause.

## Mouths, voices, mouse

- **Mouths follow the sound.** The voice that is playing goes through a meter (`voice.level()`: the loudness of the last 20 ms), and the speaker's mouth opens that far on that frame, so it opens on syllables and closes between words. This goes for your own character too. Lines with no sound keep the old rhythm. texgen's `stepExpression` takes `mouth` for this.
- **Voices are cast to bodies.** The eight KittenTTS voices were measured (Bruno 106 Hz to Kiki 270 Hz) and given out by who is speaking: the shipwright the deepest, the old lookout a low slow one, the grandmother a lowered one. Each islander also has a `pitch` (the same voice from a bigger or smaller body: played slower or faster, and written faster or slower to keep the pace).
- **The mouse is never captured.** You drag to look, and can click the page at any time (`walk.free` in texgen).
