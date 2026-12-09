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
  let meter = null, heardNow = null;
  /** How open a mouth should be right now, 0..1, from the sound that is playing this instant: the loudness of the last 20 ms, so the mouth opens on each syllable and closes in the gaps between words. */
  const level = () => { if (!meter || !playing) return 0; meter.getFloatTimeDomainData(heardNow); let sum = 0; const n = 480; for (let i = heardNow.length - n; i < heardNow.length; i++) sum += heardNow[i] * heardNow[i]; const rms = Math.sqrt(sum / n); return Math.min(1, Math.max(0, (rms - 0.01) * 9) ** 0.75); }; // normal speech opens the mouth wide; the gaps between words still close it
  let line = null; // the line being spoken: a newer one, or stop(), cuts it short
  const stop = () => { line = null; if (playing) { try { playing.source.stop(); } catch (e) { /* already ended */ } playing.done(); playing = null; } };
  const samples = (text, voice, speed) => { const key = `${voice}|${speed}|${text}`; if (!cache.has(key)) { cache.set(key, load().then(() => ask({ type: 'speak', text, voice, speed })).then((r) => r.audio)); if (cache.size > 80) cache.delete(cache.keys().next().value); } return cache.get(key); };
  const play = (audio, volume, onStart, pitch = 1) => new Promise((done) => {
    const buffer = ctx.createBuffer(1, audio.length, 24000); buffer.copyToChannel(audio, 0);
    const source = ctx.createBufferSource(), gain = ctx.createGain(); gain.gain.value = volume; source.buffer = buffer; source.playbackRate.value = pitch; if (!meter) { meter = ctx.createAnalyser(); meter.fftSize = 1024; meter.smoothingTimeConstant = 0; heardNow = new Float32Array(meter.fftSize); } source.connect(meter); source.connect(gain).connect(ctx.destination); // the meter hears the voice before its volume is set, so a quiet voice still moves a mouth
    playing = { source, done }; source.onended = () => { if (playing?.source === source) playing = null; done(); }; source.start(); onStart?.(audio.length / 24000 / pitch);
  });
  /** A line spoken as it is written: push(sentence) each sentence as soon as it exists, then end(). Every sentence is synthesized at once and played in order, so the first is heard while the rest are still being made. onStart(seconds) fires as each sentence begins. end() resolves when the line has been heard or cut short. */
  // pitch: the same voice from a bigger or a smaller body. The sound is played that much slower or faster (0.9 is deeper, 1.1 lighter), and written that much faster or slower to make up for it, so the pace stays what speed says.
  function stream({ voice = 'Leo', speed = 1, pitch = 1, volume = 1, onStart } = {}) {
    unlock(); stop(); const mine = line = {}; let tail = Promise.resolve();
    const push = (text) => { text = String(text || '').trim(); if (!text) return; const audio = samples(text, voice, +(speed / pitch).toFixed(3)).catch(() => null); tail = tail.then(async () => { const a = await audio; if (line === mine && a?.length) await play(a, volume, onStart, pitch); }); };
    return { push, end: () => tail.then(() => { if (line === mine) line = null; }) };
  }
  /** Speak a whole line; resolves when it has been heard (or cut short by the next one). */
  async function say(text, o = {}) { await load(); const s = stream(o); for (const piece of String(text).match(/[^.!?…]+[.!?…]*/g) || [text]) s.push(piece); await s.end(); }
  /** The samples alone, for checking: { audio, rate, ms }. */
  const synth = (text, o = {}) => load().then(() => ask({ type: 'speak', text, ...o }));
  return { load, say, stream, synth, stop, unlock, level, get speaking() { return !!playing; }, get ready() { return !!loaded; } };
}
