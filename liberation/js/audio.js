// Synthesised arcade sound: SFX from oscillators and noise, a looping march, and a victory phrase.
let ac, master, sfxBus, musBus, noiseBuf, musicTimer = null, muted = false;

export function initAudio() {
  if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
  ac = new (window.AudioContext || window.webkitAudioContext)();
  master = ac.createGain(); master.gain.value = 0.55; master.connect(ac.destination);
  const comp = ac.createDynamicsCompressor(); comp.connect(master);
  sfxBus = ac.createGain(); sfxBus.gain.value = 0.9; sfxBus.connect(comp);
  musBus = ac.createGain(); musBus.gain.value = 0.32; musBus.connect(comp);
  noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}
export function toggleMute() { muted = !muted; if (master) master.gain.value = muted ? 0 : 0.55; return muted; }

function env(g, t, a, peak, dec) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); }
function tone(type, f0, f1, dur, vol, bus = sfxBus, t = ac.currentTime) {
  const o = ac.createOscillator(), g = ac.createGain(); o.type = type;
  o.frequency.setValueAtTime(f0, t); if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  env(g, t, 0.004, vol, dur); o.connect(g); g.connect(bus); o.start(t); o.stop(t + dur + 0.05);
}
function noise(dur, vol, freq, q = 1, bus = sfxBus, t = ac.currentTime, type = 'lowpass', f1) {
  const s = ac.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
  const f = ac.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
  if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = ac.createGain(); env(g, t, 0.003, vol, dur);
  s.connect(f); f.connect(g); g.connect(bus); s.start(t, Math.random()); s.stop(t + dur + 0.05);
}

export const sfx = {
  shot() { if (!ac) return; noise(0.07, 0.35, 2600, 0.8); tone('square', 520, 140, 0.06, 0.08); },
  heavy() { if (!ac) return; noise(0.09, 0.45, 1500, 0.9); tone('sawtooth', 300, 70, 0.08, 0.12); },
  enemyShot() { if (!ac) return; noise(0.1, 0.25, 1200, 1.2); tone('square', 260, 90, 0.08, 0.05); },
  hit() { if (!ac) return; noise(0.05, 0.25, 3500, 2, sfxBus, ac.currentTime, 'bandpass'); },
  clank() { if (!ac) return; tone('square', 1300, 900, 0.05, 0.06); noise(0.04, 0.15, 5000, 3, sfxBus, ac.currentTime, 'bandpass'); },
  boom(big = 1) { if (!ac) return; noise(0.6 * big, 0.9, 900, 0.7, sfxBus, ac.currentTime, 'lowpass', 60); tone('sine', 120, 30, 0.5 * big, 0.6); },
  cannon() { if (!ac) return; noise(0.8, 1, 600, 0.7, sfxBus, ac.currentTime, 'lowpass', 40); tone('sine', 90, 25, 0.7, 0.8); },
  jump() { if (!ac) return; tone('square', 220, 440, 0.09, 0.05); },
  land() { if (!ac) return; noise(0.05, 0.12, 400); },
  throw() { if (!ac) return; noise(0.12, 0.15, 900, 1, sfxBus, ac.currentTime, 'bandpass', 2400); },
  swing() { if (!ac) return; noise(0.14, 0.25, 700, 1, sfxBus, ac.currentTime, 'bandpass', 3000); },
  thwack() { if (!ac) return; tone('square', 180, 60, 0.12, 0.2); noise(0.08, 0.3, 1200); },
  yelp() { if (!ac) return; const t = ac.currentTime, f = 500 + Math.random() * 250; tone('sawtooth', f, f * 1.6, 0.08, 0.06, sfxBus, t); tone('sawtooth', f * 1.6, f * 0.7, 0.18, 0.06, sfxBus, t + 0.08); },
  hurt() { if (!ac) return; const t = ac.currentTime; tone('square', 600, 200, 0.25, 0.12, sfxBus, t); tone('square', 300, 80, 0.4, 0.12, sfxBus, t + 0.2); },
  glass() { if (!ac) return; const t = ac.currentTime; noise(0.12, 0.3, 6000, 4, sfxBus, t, 'bandpass'); [2400, 3100, 2700].forEach((f, i) => tone('triangle', f, f * 0.8, 0.07, 0.04, sfxBus, t + i * 0.025)); },
  shotgun() { if (!ac) return; noise(0.22, 0.7, 1800, 0.7, sfxBus, ac.currentTime, 'lowpass', 300); tone('square', 160, 50, 0.15, 0.2); },
  rocket() { if (!ac) return; noise(0.5, 0.4, 900, 1, sfxBus, ac.currentTime, 'bandpass', 3000); tone('sawtooth', 120, 400, 0.3, 0.06); },
  engine() { if (!ac) return; tone('sawtooth', 70, 90, 0.08, 0.03); },
  crunch() { if (!ac) return; noise(0.18, 0.4, 700, 1); tone('square', 110, 40, 0.15, 0.15); },
  pickup() { if (!ac) return; const t = ac.currentTime; [523, 659, 784, 1046].forEach((f, i) => tone('square', f, 0, 0.08, 0.07, sfxBus, t + i * 0.06)); },
  free() { if (!ac) return; const t = ac.currentTime; [392, 523, 659].forEach((f, i) => tone('triangle', f, 0, 0.12, 0.12, sfxBus, t + i * 0.08)); },
  coin() { if (!ac) return; const t = ac.currentTime; tone('square', 988, 0, 0.06, 0.07, sfxBus, t); tone('square', 1318, 0, 0.3, 0.07, sfxBus, t + 0.06); },
  alarm() { if (!ac) return; const t = ac.currentTime; for (let i = 0; i < 4; i++) { tone('square', 660, 0, 0.18, 0.06, sfxBus, t + i * 0.4); tone('square', 520, 0, 0.18, 0.06, sfxBus, t + i * 0.4 + 0.2); } },
};

// --- music: a driving minor march, 4 bars per chord loop, scheduled ahead in small chunks.
const N = n => 440 * Math.pow(2, (n - 69) / 12);
const CH = [[57, 60, 64], [53, 57, 60], [55, 59, 62], [52, 56, 59]]; // Am F G E
const LEAD = [69, -1, 72, 71, 69, -1, 64, -1, 65, -1, 69, 67, 65, 64, 62, -1, 67, -1, 71, 69, 67, -1, 62, -1, 64, 68, 71, -1, 76, 74, 71, 68];
function playStep(step, t, bpm, boss) {
  const s16 = 60 / bpm / 4, bar = Math.floor(step / 16) % 4, i = step % 16, ch = CH[bar];
  if (i % 4 === 0) { tone('sine', 140, 40, 0.18, 0.7, musBus, t); }
  if (i === 4 || i === 12) noise(0.12, 0.35, 2200, 0.8, musBus, t, 'bandpass');
  if (i % 2 === 1) noise(0.03, 0.12, 8000, 1, musBus, t, 'highpass');
  if (boss && i % 4 === 2) tone('sine', 140, 40, 0.12, 0.4, musBus, t);
  const bn = ch[0] - 24 + ((i % 8 === 6) ? 12 : 0);
  if (i % 2 === 0) tone('square', N(bn), 0, s16 * 1.6, 0.13, musBus, t);
  if (i % 4 === 2) ch.forEach(n => tone('triangle', N(n), 0, s16 * 1.2, 0.035, musBus, t));
  const l = LEAD[(step % 32)];
  if (!boss && Math.floor(step / 64) % 2 === 1 && l > 0 && i % 2 === 0) tone('square', N(l), 0, s16 * 1.8, 0.045, musBus, t);
  if (boss && l > 0 && i % 2 === 0) tone('sawtooth', N(l - 12 + (bar === 3 ? 1 : 0)), 0, s16 * 1.5, 0.04, musBus, t);
}
export function startMusic(boss = false) {
  if (!ac) return; stopMusic();
  const bpm = boss ? 168 : 144, s16 = 60 / bpm / 4; let step = 0, next = ac.currentTime + 0.1;
  const tick = () => { while (next < ac.currentTime + 0.25) { playStep(step++, next, bpm, boss); next += s16; } };
  tick(); musicTimer = setInterval(tick, 60);
}
export function stopMusic() { if (musicTimer) clearInterval(musicTimer); musicTimer = null; }

// The opening phrase of La Marseillaise, for the liberation.
export function victoryTune() {
  if (!ac) return; stopMusic();
  const q = 0.42, seq = [[62, .75], [62, .25], [67, 1], [67, 1], [69, 1], [69, 1], [74, 1.5], [71, .5], [67, .75], [67, .25], [71, .75], [67, .25], [64, 1], [72, 2], [69, .75], [66, .25], [67, 3]];
  let t = ac.currentTime + 0.1;
  for (const [n, d] of seq) {
    tone('square', N(n), 0, d * q * 0.95, 0.09, musBus, t); tone('triangle', N(n - 12), 0, d * q * 0.95, 0.12, musBus, t);
    if (d >= 1) noise(0.1, 0.25, 2000, 0.8, musBus, t, 'bandpass');
    t += d * q;
  }
}
