// Text to motion, off the main thread: SprongMotion-14M (Seger Endendijk, Apache-2.0) in its WebAssembly runtime.
// The 128 KB runtime is vendored (vendor/sprongmotion); the 33 MB model is fetched once from Hugging Face, checked
// against the published SHA-256 and kept in the Cache API. Nothing about the page or the prompt leaves the browser.
const MODEL_URL = 'https://huggingface.co/SegerEnd/SprongMotion-14M/resolve/main/SprongMotion-14M-v1.0-Q8_0.gguf';
const MODEL_SHA256 = '68fbd311a0d7d75f60508b35254171583c85880e7e124140457b57ac84c5de9d', MODEL_BYTES = 33337824;
const CACHE = 'sprongmotion-14m-v1.0';
// wasm32 passes these structs through memory (sprongmotion.h): sm_model 52 bytes, sm_motion 68, sm_options 68, sm_text 20
const MODEL_SIZE = 52, MOTION_SIZE = 68, OPTIONS_SIZE = 68, TEXT_SIZE = 20;

let ready, loaded = false;
const say = (stage, detail = {}) => postMessage({ type: 'progress', stage, ...detail });

async function modelBytes() {
  const cache = typeof caches === 'object' ? await caches.open(CACHE).catch(() => null) : null;
  const hit = cache && await cache.match(MODEL_URL);
  if (hit) { say('cached'); return new Uint8Array(await hit.arrayBuffer()); }
  const res = await fetch(MODEL_URL);
  if (!res.ok) throw new Error(`The model could not be downloaded (${res.status}).`);
  const total = +res.headers.get('content-length') || MODEL_BYTES, out = new Uint8Array(MODEL_BYTES), reader = res.body.getReader();
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read(); if (done) break;
    if (got + value.length > out.length) throw new Error('The downloaded model is larger than the published file.');
    out.set(value, got); got += value.length; say('download', { got, total });
  }
  if (got !== MODEL_BYTES) throw new Error('The downloaded model is incomplete.');
  const sum = [...new Uint8Array(await crypto.subtle.digest('SHA-256', out))].map((b) => b.toString(16).padStart(2, '0')).join('');
  if (sum !== MODEL_SHA256) throw new Error('The downloaded model does not match its published checksum.');
  if (cache) await cache.put(MODEL_URL, new Response(out, { headers: { 'content-type': 'application/octet-stream' } })).catch(() => {});
  return out;
}

async function load() {
  const stub = () => 0;
  const [wasm, file] = await Promise.all([fetch(new URL('./vendor/sprongmotion/sprongmotion.wasm', import.meta.url)).then((r) => r.arrayBuffer()), modelBytes()]);
  say('starting');
  const { instance } = await WebAssembly.instantiate(wasm, { env: { emscripten_notify_memory_growth: stub }, wasi_snapshot_preview1: { fd_close: stub, fd_write: stub, fd_read: stub, fd_seek: stub } });
  const sm = instance.exports; sm._initialize();
  const u8 = () => new Uint8Array(sm.memory.buffer), view = () => new DataView(sm.memory.buffer);
  const i32 = (p) => view().getInt32(p, true), f32 = (p) => view().getFloat32(p, true);
  const text = (p) => (p ? new TextDecoder().decode(u8().slice(p, u8().indexOf(0, p))) : '');
  const cstr = (s) => { const b = new TextEncoder().encode(s + '\0'), p = sm.malloc(b.length); u8().set(b, p); return p; };
  const fail = () => { throw new Error(text(sm.sm_get_error()) || 'SprongMotion failed.'); };
  const data = sm.malloc(file.length); u8().set(file, data);
  const model = sm.malloc(MODEL_SIZE), motion = sm.malloc(MOTION_SIZE), options = sm.malloc(OPTIONS_SIZE), encoded = sm.malloc(TEXT_SIZE);
  sm.sm_load_model_from_memory(model, data, file.length); sm.free(data);
  if (!sm.sm_is_model_valid(model)) fail();
  const joints = i32(model + 28), names = [], parents = [];
  for (let j = 0; j < joints; j++) { names.push(text(i32(i32(model + 32) + 4 * j))); parents.push(i32(i32(model + 36) + 4 * j)); }
  const info = { id: text(i32(model)), fps: i32(model + 4), maxSeconds: f32(model + 12), names, parents };

  function generate({ prompt, seconds = 4, seed = 0, loop = false }) {
    const started = performance.now(), p = cstr(prompt);
    let unknown = [];
    sm.sm_encode_text(encoded, model, p); // only to report the words the model has never seen
    if (sm.sm_is_text_valid(encoded)) { unknown = text(i32(encoded + 12)).split('\n').filter(Boolean); sm.sm_unload_text(encoded); }
    sm.sm_default_options(options, model);
    view().setFloat32(options, Math.min(info.maxSeconds, Math.max(0.5, seconds)), true); view().setInt32(options + 4, seed >>> 0 & 0x7fffffff, true);
    u8()[options + 34] = loop ? 1 : 0; // seconds 0, seed 4, ... foot_lock 32, in_place 33, loop 34
    sm.sm_generate_motion_ex(motion, model, p, options); sm.free(p);
    if (!sm.sm_is_motion_valid(motion)) fail();
    const frames = i32(motion), fps = i32(motion + 4), n = frames * joints;
    const copy = (ptr, len) => new Float32Array(sm.memory.buffer.slice(ptr, ptr + len * 4));
    const out = { frames, fps, names, parents, prompt, seconds: frames / fps, seed, loop, unknown, ms: 0,
      joints: copy(i32(motion + 12), n * 3), offsets: copy(i32(motion + 20), joints * 3), contacts: u8().slice(i32(motion + 32), i32(motion + 32) + frames * 4) };
    sm.sm_unload_motion(motion); out.ms = performance.now() - started;
    return out;
  }
  return { info, generate };
}

onmessage = async ({ data }) => {
  try {
    const runtime = await (ready ||= load()); loaded = true;
    if (data.type === 'load') return postMessage({ type: 'ready', id: data.id, info: runtime.info });
    const motion = runtime.generate(data);
    postMessage({ type: 'motion', id: data.id, motion }, [motion.joints.buffer, motion.offsets.buffer, motion.contacts.buffer]);
  } catch (error) { if (!loaded) ready = null; /* a failed download may be tried again */ postMessage({ type: 'error', id: data.id, message: String(error?.message || error) }); }
};
