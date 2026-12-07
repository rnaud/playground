# Village life

Open `/village/` on the local server. The page is texgen's world player showing Gullwind Coast (the Wind Waker study
island), with a village running on top of it. Nothing is added to the world: its seven people are the island's own cast.

Three parts, each doing only what it is good at:

| Part | File | What it does |
| --- | --- | --- |
| Language model | `planner.js` | Writes one villager's day: 6 to 8 entries of hour, place, action, thought. |
| Scheduler | `life.js` | Keeps the clock, walks each villager to where their plan says, shows names and the panel. |
| Motion model | `../texgen/sprong.js` | Turns each action's words into a motion with SprongMotion-14M and fits it to the figure. |

`coast.js` names the places on the island, who the villagers are, and the way between the meadow, the hill and the jetty.
`index.html` borrows texgen's page (styles, import map, markup) at load time, so texgen itself carries nothing of the village
except one hook: an actor with a `script` function is told where to go and which clip to play.

## The language model

The model runs in the browser with [WebLLM](https://github.com/mlc-ai/web-llm) 0.2.89 (vendored in `vendor/web-llm`, Apache-2.0)
on WebGPU. It is fetched from Hugging Face only when you press the button, and cached by the browser. Until then the villagers
follow days written by hand (`WRITTEN` in `planner.js`), so the village is alive at once.

The reply is held to a JSON schema while it is generated and cleaned again afterwards (`tidyPlan`): unknown places are dropped,
hours are made to rise, a day that stops at lunch is stretched to the evening, and the last entry is at home. Each night the
next day is written, with what the villager did today and their dream in the prompt, so days follow from one another.

Tried through this page on an Apple laptop, seven villagers each:

| Model | Time per day | Notes |
| --- | --- | --- |
| LFM2.5 1.2B (default) | about 3 s | Most varied places and thoughts; 2 of 9 replies needed a second try. |
| Qwen3 0.6B | 3 to 9 s | Always valid, but repeats the same few actions and flat thoughts. |
| Gemma 3 1B | 7 to 17 s | Slower; days often start at noon and stay in one place. |

Pick another with the menu, or `?model=<WebLLM model id>`.

## Actions become motions

Each distinct action ("pulls a rope") is sent once to SprongMotion as `a person pulls a rope`, as a 4 second loop, and the
result is shared by everyone who does it. The 33 MB motion model loads when the page opens; the hand-written days' 25 actions
take under half a minute in all. Until an action's motion is ready the villager uses a built-in gesture. `?nomotion` skips
the motion model.

## Checks

`node --test village/tests/*.test.mjs` covers the hand-written days, the reply clean-up and the routes.
`window.__village` exposes the clock, the people and the model log for inspection.
