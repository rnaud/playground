// Synth sound effects and a small plucked desert tune (Hijaz-flavoured), all WebAudio, no files.
let ac = null, master = null, musicGain = null, muted = false, musicOn = null, nextNote = 0, step = 0;
export function init() {
  if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
  ac = new (window.AudioContext || window.webkitAudioContext)();
  master = ac.createGain(); master.gain.value = 0.5; master.connect(ac.destination);
  musicGain = ac.createGain(); musicGain.gain.value = 0.16; musicGain.connect(master);
}
export function toggleMute() { muted = !muted; if (master) master.gain.value = muted ? 0 : 0.5; return muted; }

function tone(f, d, type = 'square', vol = 0.2, slide = 0, when = 0, dest = master) {
  if (!ac) return;
  const t = ac.currentTime + when, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, f + slide), t + d);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + d);
  o.connect(g); g.connect(dest); o.start(t); o.stop(t + d + 0.02);
}
function noise(d, vol = 0.2, freq = 1200, when = 0) {
  if (!ac) return;
  const t = ac.currentTime + when, n = ac.sampleRate * d, b = ac.createBuffer(1, n, ac.sampleRate), c = b.getChannelData(0);
  for (let i = 0; i < n; i++) c[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  f.type = 'bandpass'; f.frequency.value = freq; g.gain.value = vol;
  s.buffer = b; s.connect(f); f.connect(g); g.connect(master); s.start(t);
}
export const sfx = {
  swing: () => noise(0.12, 0.25, 2200),
  hit: () => { tone(180, 0.12, 'square', 0.2, -120); noise(0.08, 0.3, 900); },
  clank: () => { tone(900, 0.15, 'triangle', 0.2, -300); tone(1350, 0.1, 'square', 0.08); },
  hurt: () => tone(300, 0.3, 'sawtooth', 0.2, -220),
  kill: () => { noise(0.3, 0.3, 600); tone(500, 0.25, 'square', 0.12, -400); },
  shoot: () => { tone(600, 0.18, 'sine', 0.25, 500); tone(900, 0.12, 'triangle', 0.1, 300, 0.03); },
  splash: () => noise(0.18, 0.25, 1800),
  blip: alien => alien ? tone(300 + Math.random() * 260, 0.06, 'triangle', 0.07, -60) : tone(820, 0.03, 'square', 0.05),
  open: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.25, 'triangle', 0.18, 0, i * 0.09)),
  item: () => [392, 494, 587, 784, 988].forEach((f, i) => tone(f, 0.35, 'triangle', 0.18, 0, i * 0.11)),
  heart: () => tone(880, 0.12, 'triangle', 0.15, 200),
  rumble: () => { noise(0.9, 0.35, 120); tone(55, 0.9, 'sawtooth', 0.15, -20); },
  creak: () => tone(140, 0.35, 'sawtooth', 0.12, 60),
  seal: () => { tone(330, 0.5, 'sine', 0.2, 330); noise(0.4, 0.15, 400); },
  fire: () => { noise(1.4, 0.3, 500); [262, 330, 392, 523, 659].forEach((f, i) => tone(f, 0.8, 'triangle', 0.12, 0, i * 0.15)); },
  hum: () => { tone(110, 1.6, 'sine', 0.3, 110); tone(165, 1.6, 'sine', 0.15, 165, 0.2); },
  stamp: () => { noise(0.5, 0.45, 90); tone(60, 0.4, 'square', 0.2, -30); },
};

// The tune: a slow pluck over a drone. D Hijaz: D Eb F# G A Bb C D.
const SC = [0, 1, 4, 5, 7, 8, 10, 12];
const TUNES = {
  desert: [0, -1, 2, 3, 4, 3, 2, -1, 1, 2, 1, 0, -1, -1, 0, -1, 4, 5, 6, 5, 4, -1, 3, 2, 3, 2, 1, -1, 0, -1, -1, -1],
  cave: [0, -1, -1, 1, -1, -1, 0, -1, 4, -1, -1, 3, -1, -1, 1, -1],
  feast: [0, 2, 4, 5, 4, 2, 4, 5, 7, 5, 4, 2, 3, 2, 1, 0, 4, 5, 6, 7, 6, 5, 4, 2, 3, 4, 3, 2, 1, 2, 0, -1],
};
function pluck(f, t, vol) {
  const o = ac.createOscillator(), o2 = ac.createOscillator(), g = ac.createGain(), fl = ac.createBiquadFilter();
  o.type = 'sawtooth'; o2.type = 'triangle'; o.frequency.value = f; o2.frequency.value = f * 2.003;
  fl.type = 'lowpass'; fl.frequency.setValueAtTime(2400, t); fl.frequency.exponentialRampToValueAtTime(300, t + 0.5);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
  o.connect(fl); o2.connect(fl); fl.connect(g); g.connect(musicGain); o.start(t); o2.start(t); o.stop(t + 1); o2.stop(t + 1);
}
export function music(name) {
  if (musicOn === name) return; musicOn = name; step = 0; if (ac) nextNote = ac.currentTime + 0.1;
}
export function tick() {
  if (!ac || !musicOn) return;
  const tune = TUNES[musicOn], beat = musicOn === 'cave' ? 0.5 : musicOn === 'feast' ? 0.2 : 0.34, base = musicOn === 'cave' ? 146.8 : 293.7;
  while (nextNote < ac.currentTime + 0.2) {
    const n = tune[step % tune.length];
    if (n >= 0) pluck(base * 2 ** (SC[n % 8] / 12) * (n >= 8 ? 2 : 1), nextNote, 0.5);
    if (step % 8 === 0) pluck(base / 2, nextNote, 0.35);
    if (musicOn === 'feast' && step % 2 === 0) { const t = nextNote; const s = ac.createOscillator(), g = ac.createGain(); s.frequency.setValueAtTime(120, t); s.frequency.exponentialRampToValueAtTime(50, t + 0.12); g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.15); s.connect(g); g.connect(musicGain); s.start(t); s.stop(t + 0.2); }
    nextNote += beat; step++;
  }
}
