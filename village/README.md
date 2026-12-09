# Village life: Festival eve

Open `/village/` on the local server. The page is texgen's world player showing Gullwind Coast (the Wind Waker study
island), with a village running on top of it. Nothing is added to the world: its seven people are the island's own cast.

It is a game. The structure is written, the words are generated. Each evening has a gathering at dusk and five things
that must be ready for it, each one islander's job, and every islander has a want, a grudge and a secret for the evening.
You have to talk them round. What an islander says, how they take what you say, how they sound and how they move comes
from a model running in the page; what happens because of it is decided by plain rules in `eve.js`. The loading screen
only waits for the world, the voice and the five motions every body needs (a few seconds); the language model keeps
loading after you go in.

## Festival eve

You arrive at two in the afternoon. The evening's greeter walks up and says what tonight is, the five jobs and whose they
are, and that people need talking round, starting with them (they are always an easy first yes). Dusk is at seven: the
corner bar counts down to it and lists the five jobs (○ not started, … being done, ✓ ready) with how each owner feels
about you. Five village hours take about 17 minutes at 1×; Pause stops the clock.

**The evenings** (`eve.js` `SCENARIOS`) are written by hand: Lantern Night (the meadow), The Launch (the jetty), Harvest
Supper (the big cottage), The Kite Contest (the hilltop), The Welcome Night (the jetty). They come round in turn, one a
day, so the next evening is a different one, with different owners and different favours. For each of the seven
islanders an evening says:

- how they feel about you at the start (from -1 to 3), and who their friend is;
- what they want tonight, their grudge (against whom and why; some grudges are feuds), and a secret;
- for the five with a job: the **door** (the words that win them over at once, as groups of words that must all be in what
  you type) and the **price** (the favour they ask in exchange): fetch something from a neighbour or a place, carry word to
  someone, make up with the one they are feuding with, or find out what someone knows.

Doors are found by talking: asking someone what they want often gives theirs away, and one islander's secret is often
another's door ("Pip lost the bench bolts overboard" opens Pip).

**Talking.** Walk up and press E. Two or three lines are offered each turn, chosen from the evening's facts: ask them to
see to their job, ask what they make of their rival, ask what would make tonight good for them, pay a compliment (their own,
written for them), ask for news, ask them to make up; and Goodbye from your second line. These move things by the rules
alone and never contain a door: only words you type can open one. Whatever you type is judged by the model (below) and
then by the rules.

**Attitude.** Each islander's feeling toward you runs from -5 to 5 and is shown over their head (hostile, wary, neutral,
friendly, warm, devoted). Asking someone who likes you (2 or more) gets a yes, unless they are feuding and their price is
making up; someone neutral or friendly names their price; someone who dislikes you says no, and asking again is pushy
(-1). Compliments work once, count for nothing the second time and annoy the third; kind words of your own wear thin
after three. Typed lines that hit the door get a yes straight away; said nastily, the right words open nothing.

**Favours** appear in the corner bar as tasks, and whoever they lead to is starred. Walking up to them, what you owe is the
first thing said (as with the old errands): the neighbour hands the thing over if they do not dislike you, a place gives it
up when you walk within a few metres, word is passed on (word of an apology settles that quarrel too), a feud ends if the
other one does not dislike you. Bringing it back, or reporting back, gets the job done.

**What you can see.** An islander who agrees goes and works at their job with its prop, and when it is ready it stands in
its ring at the gathering place (five rings now). Two who make it up work side by side for a while ("planes a board with
Rowan"), and talk about having made it up when they meet. Someone pushed to -3 turns **cold**: they tell you to go away,
will not talk to you for an hour (their tag turns blue and says until when), and badmouth you: their friend, and anyone who
counts them as a friend, likes you one point less. Cold islanders, and anyone still in a feud, stay at home at dusk.

**The score.** When the gathering starts it is scored: 20 for each job ready, 10 for each islander who came, and twice the
sum of everyone's feeling toward you (at most 240). Forty seconds or so into the gathering the clock stops and a card shows
the score, a rating, one line per islander on what went right or wrong and why ("the benches not ready: still waiting for
you to bring a bag of spare bolts to Pip; came; neutral (0)"), and your best (kept in `localStorage`). **Next evening**
moves to the next day and scenario; tomorrow remembers how tonight went (the day's outcome in everyone's talk, each
islander their own part in it, and anyone you treated very well or badly remembers that). **Try again** replays the same
evening from the start.

### What the model does in the game

Two things, and nothing that decides the evening on its own.

- **It judges a typed line** (`planner.judge`, a short JSON request held to `eve.js` `JUDGE`): whether it is an insult,
  its tone in words (insulting, rude, pushy, plain, polite, kind, flattering, winning), whether the islander would agree,
  ask for something or refuse, whether they would share gossip, and why. `tidyJudgment` cleans it: tone becomes -2 to 2, an
  insult the tone missed counts as rude, a disagreement between the two counts for nothing. Then `applyLine` applies the
  rules: a line with an insult word or one taking their rival's side ("Rowan is right about you") is rude whatever the
  model said, a bossy one is pushy, no bargaining straight after a dig, the door, the thresholds above. Asked for a number
  from -2 to 2, LFM2.5 1.2B answered -1 to everything; asked for a tone with no examples, it called nearly everything rude;
  asked for a tone with worked examples, it called subtle digs "kind"; a plain yes/no "is this an insult" question catches
  those, so the judgment has both. It takes about 1.5 s, while your own line is being spoken.
- **It says the rest of the reply.** The conversation is the same streamed chat as before, but the islander is told
  tonight's facts when it opens. When something was decided, the reply starts with an opening written in `eve.js`
  (`opening`, a few per verdict, filled from the facts: "Only if Rowan and I make up first.", "Not tonight, not after
  what you said.", "Yes, I will see to the fish soup."), which is shown and spoken first; the model is told it has said
  that and carries on. Any sentence of its own that takes the decision back (a yes after a no or an only-if, unless it is
  itself conditional) is dropped before it is shown or spoken (`reverses`). Left to a note alone, a model this small
  softened a no into "I'll make sure the boat's ready". A chip beside the reply says the outcome (agreed, wants: rope
  from Pip, refused, cold for an hour), and the rows under it say the rest (liked that, new task, you heard…).

Offered lines cost only the reply; nothing else in the game asks the model anything. Islanders far away keep their trade
day as before but act on the game: they go to their job when someone agreed, help whoever they made up with, and stay at
home at dusk when cold or feuding.

`window.__village.eve` has hooks for testing: `state()`, `judge(id, line)` (a preview: nothing changes), `say(id, line,
tag)` (for real, without the panel), `deliver(id)`, `skipTo(hour)`, `frames(n)` (steps the village by hand: a hidden tab
draws no frames), `scenario(n)`, `next()`, `again()`, `card()`, and `judged` (every judgment so far, raw and applied).
`?eve=0` opens the old village without the game, where the model makes up the day's event and its three jobs.

| Part | File | What it does |
| --- | --- | --- |
| The game | `eve.js` | The evenings, written by hand, and the rules: attitudes, favours, cold and feuds, the score. No page and no model in it. |
| Language model | `planner.js`, `llm-worker.js` | Judges what you type, says every conversation turn, plans the whole village's day in one request. Runs in a worker. |
| Days | `day.js` | The plain day of each islander's trade (no model), and the clean-up of the model's day plan. |
| Motion model | `../texgen/sprong.js` | Makes every motion from words with SprongMotion-14M, at the moment a body needs it, and fits it to the figure. |
| Voice model | `voice.js`, `voice-worker.js` | Speaks every line with KittenTTS. |
| Props | `props.js` | Builds the thing an islander works at (a cart, an anvil) from texgen's own props; the language model picks which. |
| Scheduler | `life.js` | The plain part: the loading gate, the clock, who follows which day, walking people between places, the panel, and where the game's rules meet the bodies (jobs, the card). |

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

In the game, asking someone to act something out ("act like you're shooting a gun", "pretend to be a chicken", "do a cartwheel": `performOf`) is not weighed as a request for their job. Anyone who does not dislike you (standing above -2, not cold) does it at once, the reply opens with a written yes and the chip reads "does it"; someone who has turned against you says no.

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

In the game the day's event is the evening's gathering and its jobs are written (above); the greeter is written too. What
follows is how it works with `?eve=0`. Each morning the language model invents one thing the whole village does together (`planner.event`: a title, a sentence, a place, an hour between 11 and 17), then its three jobs, then the day plan, which is told about it (so mornings are spent getting ready for it). It is shown in the corner bar and told to whoever you talk to. An hour ahead, each islander's own part in it is set aside (`joinFor` → `p.joining`: one of the gathering movements, no two the same, and the thought their plan gave that hour); when the hour comes they all set off for the place together and stay for two hours.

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

`node --test village/tests/*.test.mjs` covers the islanders' facts, the clean-up of activities and conversation turns, the routes, the trade day and the clean-up of the day plan, and the game: every evening complete and consistent (five owners, every name, place and prop real, a door and a price for each job, the greeter an easy yes), the clean-up and clamping of a judgment, attitudes (doors, worn-out compliments, rudeness caught by the rules), each kind of favour, cold and badmouthing, who stays away, and the score with a reason for every islander. The voice was checked in the browser by its numbers (length, level, no NaN) and its phonemes, not by ear.
`window.__village` exposes the clock, the people and the model log for inspection.

## A day adds up (`?eve=0`)

In the game the jobs are five and need persuading (above). Without it, the day's event needs three things to be ready, each one islander's job, made up by the language model to suit the event and their trades (`planner.needs`). They are listed under the event in the corner: ○ not started, … being seen to, ✓ ready.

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
- **Mouths open wide enough to see.** Ordinary speech opens the mouth about two thirds of the way and loud syllables fully, closing in the gaps between words (`voice.level()` maps loudness as `((rms − 0.01) × 9)^0.75`), and texgen's face draws a fully open mouth at twice the old height.
- **Voices are cast to bodies.** The eight KittenTTS voices were measured (Bruno 106 Hz to Kiki 270 Hz) and given out by who is speaking: the shipwright the deepest, the old lookout a low slow one, the grandmother a lowered one. Each islander also has a `pitch` (the same voice from a bigger or smaller body: played slower or faster, and written faster or slower to keep the pace).
- **The mouse is never captured.** You drag to look, and can click the page at any time (`walk.free` in texgen).

## Standing on the ground

On Gullwind Isles the ground is the plan's height grid (`plan.heightAt`, about 0.02 µs a call): placing anyone, the seven walking, the rings at the gathering and the crowd all read it, and no rays are cast for people any more (the seven are moved along their way by `life.js` itself, so texgen's two rays a step for a walking actor are gone too). On the plain coast the old raycasts below still apply.

A villager placed in front of you stands on the surface nearest your own height (`groundNear`), not on a layer buried under it. Walking only follows the ground within half a metre, so someone placed on a buried layer would stay inside the ground for good; as a safety net, twice a second anyone with a walkable surface just above their feet is lifted onto it (`unbury`).

## Gullwind Isles (`#asset=waker_isles&wseed=N`)

The village now opens on a generated island round the old coast (see `texgen/WIND_WAKER.md`, "Gullwind Isles").

- **Choosing the island.** `index.html` uses the island number the saved day was lived on (`isle` in `village-life-v5`, or the old `village-life-v4` once), or a new random one. `#asset=waker_coast` still opens the plain coast.
- **Changing the island.** A new evening and Start over each roll a new island. `life.js` `newIsland()` rebuilds the world with `T.setAsset`, and the seven islanders come back with it.
- **Getting about.**
  - `coast.js` `setIsland(seed)` loads the plan.
  - `route(from, to)` with spot objects (`{x,y,z}`) walks the island's walk graph. With zone names, or with no island, it falls back to the coast's three zones.
  - `zoneOf(y, x, z)` names `district:level` outside the old village and `low`/`high`/`dock` inside it.
  The named places and the seven villagers are where they always were, in the middle.

## The island's people (`people.js`, `population.js`, `crowd.js`, `backstory.js`)

Besides the seven, Gullwind Isles has a few hundred islanders (250 to 450, about 370 on island 7), made from the plan and the same every time for the same island number.

- **Who they are** (`people.js`, plain data, tested in `tests/people.test.mjs`).
  - Every home in the plan holds one household, sized by the kind of house: a married couple, children, sometimes a grandparent, or someone living alone. Spouses, parents, children and siblings point at each other.
  - Names are never used twice on an island and never one of the seven's.
  - Grown-ups take a trade from the island's own workplaces, nearest first, each workplace taking a share by its capacity, so a baker works at a bakery or a bread stall.
  - Each has the three nearest households as neighbours, one of texgen's coastal body families with their own colours (children smaller), a voice, a nature and a dream.
  - The seven keep their homes and work in the old village.
- **Their day** (`scheduleFor`, `whereAt`).
  - The day is a short list: at home, at work (the place's own spots, then rings round it), lunch at home or at their gathering place, back to work, then the gathering place in the evening.
  - On a festival evening they set off in time to reach their place in the crowd by dusk.
  - Where someone is at any hour is a pure function of the hour. They walk the walk graph between steps at their own pace, with a sideways lane so a street is not one file, feet on the height grid.
  - Nobody indoors is drawn or moved.
- **Three levels of detail** (`population.js`).
  - **Dormant:** indoors. Nothing is drawn for them.
  - **Crowd:** everyone outdoors who is not near, at any distance and whichever way you look, so the island is always seen peopled and nobody appears as you turn or walk up. They are drawn by `crowd.js`, one instanced draw per body family, from vertex-animation textures baked on the loading screen from real texgen figures playing the village's own generated motions (stand, walk, talk, works with both hands, claps both hands).
    - Clothes, hair and skin multiply each vertex's colour by its role.
    - The face is texgen's painted face.
    - Lighting is the same two toon bands. They cast no shadows, only an instanced soft blob under each.
    - The bake takes about 75 ms a family and the textures about 13.5 MB of video memory. A crowd body is about 900 to 1200 triangles.
  - **Full:** the nearest nine (within 24 m in, 32 m out) become real texgen figures (`__texgen.spawnActor`), with the existing face, voice and conversation machinery. With the seven that is 16 full figures at most.
    - The swap is a 0.4 s ordered-dither cross-fade: texgen's `fade` uniform, with the exact complement drawn by the crowd copy.
    - Everyone is placed every frame; a few hundred schedule lookups cost well under a millisecond.
  - `__village.pop.counts` gives counts per level and the update time. `__village.pop.crowd()` gives draws and triangles. `__village.pop.TIER` holds the thresholds.
- **Backstories** (`backstory.js`).
  - Code chooses the bones: a rival from their neighbours or family, and one of the seven for the favour they ask.
  - The language model writes the words as short JSON (want, grudge, secret, manner, ask). It is checked field by field (`tidyStory`): questions, lines spoken to the visitor and asks that are not word to carry are replaced by the code's own templates, and more than two such and the code writes it all.
  - Written for whoever is nearest within 60 m, one at a time, in the model's background queue, so a conversation always goes first. Until the model is in, a conversation uses the code's words without storing them.
  - Kept in IndexedDB (`village-backstories`, `seed/id`). `__village.pop.stories()` gives counts (from the model, from code, from disk, pending).
- **In the game.**
  - Any full islander can be talked to (E). The first conversation brings them into tonight's evening (`eve.js` `meet`): their facts come from the backstory, and their favour is word to carry to one of the seven.
  - Each scenario job lists the trades that suit it (`trades`). An islander of a matching trade who agrees to help (asked, flattered, or paid with their favour) starts that job going, or speeds it up if it already is, credited on the card.
  - Islanders you win over (warm or better) add 5 each to the score, up to 30. `max` grows by 30 once you have met one.
  - The model's daily plan still covers only the seven. An islander's day is their schedule, so the plan never grows with the island.
  - A conversation ends with them walking back into their day from where they stood (`detour`).
- **Saves.** `village-life-v5` keeps the island number, clock, day, tonight's game (including the facts of islanders you met) and, per islander, only what they remember of you. `village-life-v4` is read once for its island number and then removed.
