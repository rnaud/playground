// The language model runs here, in a worker, so the page never waits for it: planner.js talks to this through WebLLM's
// own worker engine (CreateWebWorkerMLCEngine). The graphics card is still shared with the picture, though, so writing is
// paced: after each step of work (a word written, or a piece of a prompt read) the worker rests for a while in proportion
// to how long that step took. share is the part of the card's time the model may take: all of it for a conversation
// while the page is hidden, most of it for a conversation on screen, a small slice for everything in the background.
import { WebWorkerMLCEngineHandler } from './vendor/web-llm/index.js?v=4';

const pace = { share: 1, size: 48 }; // size: how many words of a prompt are read in one piece when the model may not have the whole card
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); // a worker's timers are not held back the way a hidden page's are
let mark = performance.now();
/** Rest after a step of work, so that the model's share of the card's time stays near pace.share. */
async function rest() {
  const took = performance.now() - mark, share = Math.max(0.05, Math.min(1, pace.share));
  if (share < 1 && took > 0) await sleep(Math.min(400, took * (1 / share - 1)));
  mark = performance.now();
}
// The local patch in vendor/web-llm/index.js reads a prompt in pieces of `size` words and calls `breathe` between them
// (after the card has finished the piece): here that is a rest measured in time. size 0: the library's own piece size.
globalThis.__llmPrefill = { get size() { return pace.share < 1 ? pace.size : 0; }, breathe: rest };

const handler = new WebWorkerMLCEngineHandler(), engine = handler.engine, complete = engine.chatCompletion.bind(engine);
engine.chatCompletion = async (request) => { // a streamed answer is handed out a word at a time, with a rest after each
  const out = await complete(request); if (!request.stream) return out;
  return (async function* paced() { for (;;) { mark = performance.now(); const { value, done } = await out.next(); if (done) return value; await rest(); yield value; } })();
};
self.onmessage = (event) => {
  const msg = event.data;
  if (msg?.kind === 'village:pace') { Object.assign(pace, msg.content); return; } // the page says how much of the card the model may take now
  handler.onmessage(event);
};
