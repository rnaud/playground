// KittenTTS in a worker: text in, 24 kHz speech out. The steps are the ones in KittenTTS's own Python
// (kittenml/kittentts_legacy/onnx_model.py): eSpeak phonemes -> symbol ids -> the ONNX model with a voice's style row.
// The runtime (ONNX Runtime Web, phonemizer.js) is vendored; the model is fetched from Hugging Face once and cached.
import * as ort from './vendor/ort/ort.wasm.min.mjs';
import { phonemize } from './vendor/phonemizer/phonemizer.js';

const REPO = 'https://huggingface.co/KittenML/kitten-tts-nano-0.8-int8/resolve/main/', CACHE = 'kitten-tts-nano-0.8-int8';
const SYMBOLS = "$;:,.!?¡¿—…\"«»\"\" ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyzɑɐɒæɓʙβɔɕçɗɖðʤəɘɚɛɜɝɞɟʄɡɠɢʛɦɧħɥʜɨɪʝɭɬɫɮʟɱɯɰŋɳɲɴøɵɸθœɶʘɹɺɾɻʀʁɽʂʃʈʧʉʊʋⱱʌɣɤʍχʎʏʑʐʒʔʡʕʢǀǁǂǃˈˌːˑʼʴʰʱʲʷˠˤ˞↓↑→↗↘'̩'ᵻ";
const IDS = new Map(); { let i = 0; for (const ch of SYMBOLS) IDS.set(ch, i++); } // a symbol listed twice keeps its later place, as in the original
ort.env.wasm.wasmPaths = new URL('./vendor/ort/', import.meta.url).href; ort.env.wasm.numThreads = 1;
let session = null, voices = null, config = null, loading = null;

async function fetchCached(name, onProgress) {
  const url = REPO + name, cache = typeof caches !== 'undefined' ? await caches.open(CACHE).catch(() => null) : null, hit = cache && (await cache.match(url));
  if (hit) return new Uint8Array(await hit.arrayBuffer());
  const res = await fetch(url); if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  const total = +res.headers.get('content-length') || 0, reader = res.body.getReader(), parts = []; let got = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); got += value.length; if (onProgress && total) onProgress(got, total); }
  const bytes = new Uint8Array(got); let at = 0; for (const p of parts) { bytes.set(p, at); at += p.length; }
  if (cache) await cache.put(url, new Response(bytes, { headers: { 'content-type': 'application/octet-stream' } })).catch(() => {});
  return bytes;
}

/** voices.npz is a zip of uncompressed .npy arrays, one per voice: name -> { rows, width, data }. */
export function readVoices(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), out = {}, text = new TextDecoder(); let at = 0;
  while (at + 30 < bytes.length && view.getUint32(at, true) === 0x04034b50) {
    const method = view.getUint16(at + 8, true), nameLen = view.getUint16(at + 26, true), extraLen = view.getUint16(at + 28, true), name = text.decode(bytes.subarray(at + 30, at + 30 + nameLen)).replace(/\.npy$/, '');
    if (method !== 0) throw new Error('voices.npz is compressed; expected stored arrays.');
    const npy = at + 30 + nameLen + extraLen, major = bytes[npy + 6], headLen = major === 1 ? view.getUint16(npy + 8, true) : view.getUint32(npy + 8, true), body = npy + (major === 1 ? 10 : 12) + headLen;
    const head = text.decode(bytes.subarray(body - headLen, body)), shape = /'shape':\s*\(([^)]*)\)/.exec(head)[1].split(',').map((s) => +s.trim()).filter((n) => n > 0);
    if (!/'descr':\s*'<f4'/.test(head)) throw new Error('voices.npz: expected float32 arrays.');
    const count = shape.reduce((a, b) => a * b, 1), data = new Float32Array(bytes.slice(body, body + count * 4).buffer);
    out[name] = { rows: shape[0], width: count / shape[0], data }; at = body + count * 4;
  }
  return out;
}

/** Text -> the phoneme string the model was trained on: punctuation kept, each mark a word of its own. */
export async function toPhonemes(text) {
  const parts = text.split(/([;:,.!?¡¿—…"«»“”()])/), out = [];
  for (const part of parts) { if (!part.trim()) continue; out.push(/^[;:,.!?¡¿—…"«»“”()]$/.test(part) ? part : (await phonemize(part.trim(), 'en-us')).join(' ')); }
  return (out.join(' ').match(/[\p{L}\p{N}_]+|[^\p{L}\p{N}_\s]/gu) || []).join(' ');
}
export const toIds = (phonemes) => { const ids = [0]; for (const ch of phonemes) { const id = IDS.get(ch); if (id !== undefined) ids.push(id); } ids.push(10, 0); return ids; };

const load = (onProgress) => (loading ||= (async () => {
  config = JSON.parse(new TextDecoder().decode(await fetchCached('config.json')));
  voices = readVoices(await fetchCached(config.voices));
  const model = await fetchCached(config.model_file, onProgress);
  session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
  await phonemize('hello', 'en-us'); // starts eSpeak now rather than on the first line spoken
})().catch((e) => { loading = null; throw e; }));

async function speak({ text, voice = 'Leo', speed = 1 }) {
  const name = config.voice_aliases?.[voice] || voice, v = voices[name]; if (!v) throw new Error(`No voice called ${voice}.`);
  const pieces = text.match(/[^.!?…]+[.!?…]*/g) || [text], chunks = []; let total = 0; // a sentence at a time keeps each run short
  for (const piece of pieces) {
    const clean = piece.trim(); if (!clean) continue;
    const ids = toIds(await toPhonemes(clean)), row = Math.min(clean.length, v.rows - 1);
    const feeds = { input_ids: new ort.Tensor('int64', BigInt64Array.from(ids, (n) => BigInt(n)), [1, ids.length]), style: new ort.Tensor('float32', v.data.slice(row * v.width, (row + 1) * v.width), [1, v.width]), speed: new ort.Tensor('float32', [speed * (config.speed_priors?.[name] ?? 1)], [1]) };
    const out = await session.run(feeds), wave = out[session.outputNames[0]].data, keep = wave.subarray(0, Math.max(0, wave.length - 5000)); // the model pads the end; the original trims the same 5000 samples
    let a = 0, b = keep.length; while (a < b && Math.abs(keep[a]) < 0.012) a++; while (b > a && Math.abs(keep[b - 1]) < 0.012) b--; // quiet before and after each sentence is cut to a short breath
    const cut = keep.subarray(Math.max(0, a - 1200), Math.min(keep.length, b + 4800)); chunks.push(cut); total += cut.length;
  }
  const audio = new Float32Array(total); let at = 0; for (const c of chunks) { audio.set(c, at); at += c.length; }
  return audio;
}

let queue = Promise.resolve(); // one request at a time, in the order asked: sentences of a line are sent one by one and must come back in order
if (typeof self !== 'undefined' && typeof self.postMessage === 'function' && typeof window === 'undefined') self.onmessage = ({ data }) => { queue = queue.then(() => handle(data)); };
async function handle(data) {
  try {
    if (data.type === 'load') { await load((got, total) => self.postMessage({ type: 'progress', got, total })); self.postMessage({ type: 'done', id: data.id, voices: Object.keys(config.voice_aliases || voices) }); }
    else if (data.type === 'speak') { await load(); const started = performance.now(), audio = await speak(data); self.postMessage({ type: 'done', id: data.id, audio, rate: 24000, ms: performance.now() - started }, [audio.buffer]); }
  } catch (e) { self.postMessage({ type: 'error', id: data.id, message: String(e?.message || e) }); }
}
