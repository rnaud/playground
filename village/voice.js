// Voices for the village: KittenTTS (voice-worker.js) speaks, the Web Audio API plays, one line at a time.
export function makeVoice(onStatus = () => {}) {
  let worker = null, next = 1, ctx = null, playing = null, loaded = null; const waiting = new Map(), cache = new Map();
  const ask = (message) => new Promise((resolve, reject) => {
    if (!worker) {
      worker = new Worker(new URL('./voice-worker.js' + new URL(import.meta.url).search, import.meta.url), { type: 'module' }) /* the worker carries this file's version, so both are always from the same deploy */;
      worker.onmessage = ({ data }) => { if (data.type === 'progress') return onStatus(`Fetching the voice model: ${Math.round((100 * data.got) / data.total)}%`); const w = waiting.get(data.id); if (!w) return; waiting.delete(data.id); if (data.type === 'error') w.reject(new Error(data.message)); else w.resolve(data); };
      worker.onerror = (e) => { for (const w of waiting.values()) w.reject(new Error(e.message || 'The voice worker failed to start.')); waiting.clear(); worker = null; loaded = null; };
    }
    const id = next++; waiting.set(id, { resolve, reject }); worker.postMessage({ ...message, id });
  });
  /** Browsers only let sound start after a click or a key: call this from one. */
  const unlock = () => { ctx ||= new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state === 'suspended') ctx.resume(); };
  const load = () => (loaded ||= ask({ type: 'load' }).then((r) => { onStatus(''); return r.voices; }, (e) => { loaded = null; throw e; }));
  const stop = () => { if (playing) { try { playing.source.stop(); } catch (e) { /* already ended */ } playing.done(); playing = null; } };
  /** Speak a line; resolves when it has been heard (or cut short by the next one). onStart fires when sound begins. */
  async function say(text, { voice = 'Leo', speed = 1, volume = 1, onStart } = {}) {
    await load(); const key = `${voice}|${speed}|${text}`;
    let audio = cache.get(key); if (!audio) { audio = (await ask({ type: 'speak', text, voice, speed })).audio; cache.set(key, audio); if (cache.size > 60) cache.delete(cache.keys().next().value); }
    unlock(); stop(); if (!audio.length) return;
    const buffer = ctx.createBuffer(1, audio.length, 24000); buffer.copyToChannel(audio, 0);
    const source = ctx.createBufferSource(), gain = ctx.createGain(); gain.gain.value = volume; source.buffer = buffer; source.connect(gain).connect(ctx.destination);
    await new Promise((done) => { playing = { source, done }; source.onended = () => { if (playing?.source === source) playing = null; done(); }; source.start(); onStart?.(audio.length / 24000); });
  }
  /** The samples alone, for checking: { audio, rate, ms }. */
  const synth = (text, o = {}) => load().then(() => ask({ type: 'speak', text, ...o }));
  return { load, say, synth, stop, unlock, get speaking() { return !!playing; }, get ready() { return !!loaded; } };
}
