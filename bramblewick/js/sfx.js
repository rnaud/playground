// Chiptune sound: square / triangle / noise voices, like a handheld's sound chip. Sound effects are timed to
// the animation's key frame (the hit lands on the contact frame, not the wind-up). Music is a tiny sequencer.
let ac = null, master = null, musicGain = null, muted = false, noiseBuf = null;

export function initAudio() {
  if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
  ac = new (window.AudioContext || window.webkitAudioContext)();
  master = ac.createGain(); master.gain.value = 0.5; master.connect(ac.destination);
  musicGain = ac.createGain(); musicGain.gain.value = 0.32; musicGain.connect(master);
  noiseBuf = ac.createBuffer(1, ac.sampleRate * 0.5, ac.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}
export function toggleMute() { muted = !muted; if (master) master.gain.value = muted ? 0 : 0.5; return muted; }

function tone(f0, f1, dur, type = 'square', vol = 0.2, at = 0, dest = master) {
  if (!ac) return;
  const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.02);
}
function noise(dur, vol = 0.2, at = 0, hp = 800, lp = 8000) {
  if (!ac) return;
  const t = ac.currentTime + at, s = ac.createBufferSource(), g = ac.createGain(), f1 = ac.createBiquadFilter(), f2 = ac.createBiquadFilter();
  s.buffer = noiseBuf; f1.type = 'highpass'; f1.frequency.value = hp; f2.type = 'lowpass'; f2.frequency.value = lp;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f1); f1.connect(f2); f2.connect(g); g.connect(master); s.start(t); s.stop(t + dur + 0.02);
}

export const sfx = {
  swing: () => noise(0.09, 0.18, 0, 2500, 9000),
  hit: () => { tone(420, 90, 0.12, 'square', 0.22); noise(0.06, 0.2, 0, 400, 3000); },
  clank: () => { tone(1400, 1300, 0.08, 'square', 0.12); tone(2100, 2000, 0.06, 'square', 0.08, 0.02); },
  cut: () => noise(0.12, 0.16, 0, 1200, 6000),
  roll: () => { noise(0.18, 0.12, 0, 300, 1500); tone(180, 120, 0.1, 'triangle', 0.15); },
  bump: () => tone(110, 60, 0.12, 'square', 0.18),
  smash: () => { noise(0.35, 0.3, 0, 100, 2500); tone(90, 40, 0.3, 'square', 0.2); },
  hurt: () => { tone(300, 120, 0.2, 'square', 0.22); tone(240, 90, 0.2, 'square', 0.15, 0.05); },
  die: () => [523, 392, 330, 262, 196].forEach((f, i) => tone(f, f * 0.98, 0.18, 'square', 0.16, i * 0.12)),
  pickup: () => [880, 1175, 1568].forEach((f, i) => tone(f, f, 0.08, 'square', 0.12, i * 0.05)),
  seed: () => { tone(1568, 1568, 0.05, 'square', 0.1); tone(2093, 2093, 0.08, 'square', 0.1, 0.05); },
  heart: () => [660, 880].forEach((f, i) => tone(f, f, 0.1, 'triangle', 0.25, i * 0.07)),
  key: () => [784, 988, 1175, 1568].forEach((f, i) => tone(f, f, 0.1, 'square', 0.12, i * 0.06)),
  unlock: () => { tone(200, 200, 0.06, 'square', 0.2); tone(300, 300, 0.1, 'square', 0.2, 0.08); noise(0.1, 0.15, 0.08, 500, 3000); },
  door: () => { tone(80, 120, 0.25, 'square', 0.15); noise(0.25, 0.12, 0, 200, 1200); },
  chest: () => [392, 494, 587, 784, 988].forEach((f, i) => tone(f, f, i === 4 ? 0.5 : 0.12, 'square', 0.12, i * 0.1)),
  light: () => { noise(0.3, 0.12, 0, 2000, 8000); tone(660, 1320, 0.25, 'triangle', 0.15); },
  ember: () => tone(900, 300, 0.15, 'triangle', 0.14),
  hop: () => tone(200, 500, 0.12, 'triangle', 0.15),
  land: () => { tone(120, 50, 0.2, 'square', 0.22); noise(0.2, 0.25, 0, 80, 900); },
  text: () => tone(1200, 1200, 0.02, 'square', 0.05),
  solve: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.14, 'square', 0.13, i * 0.09)),
  bossDie: () => { for (let i = 0; i < 8; i++) noise(0.2, 0.25, i * 0.12, 100, 3000); [392, 523, 659, 784].forEach((f, i) => tone(f, f, 0.3, 'square', 0.12, 1 + i * 0.15)); },
  fanfare: () => [523, 523, 523, 659, 784, 659, 784, 1047].forEach((f, i) => tone(f, f, i === 7 ? 0.8 : 0.14, 'square', 0.14, [0, .12, .24, .36, .6, .84, .96, 1.2][i])),
};

// ---- music: patterns of [note, length] in 16ths; 0 = rest. Notes as semitones from A4. ----
const SONGS = {
  fen: { bpm: 104, lead: [[3, 2], [7, 2], [10, 4], [8, 2], [7, 2], [5, 4], [3, 2], [5, 2], [7, 4], [0, 4], [3, 2], [7, 2], [12, 4], [10, 2], [8, 2], [7, 6], [0, 2], [5, 2], [3, 2], [2, 4], [0, 4], [-2, 2], [0, 2], [3, 8], [0, 4]],
    bass: [[-21, 8], [-16, 8], [-14, 8], [-16, 8], [-21, 8], [-16, 8], [-14, 8], [-9, 8]] },
  warren: { bpm: 84, lead: [[0, 6], [3, 2], [2, 4], [-2, 4], [0, 8], [0, 8], [3, 6], [5, 2], [3, 4], [2, 4], [-2, 8], [0, 8]],
    bass: [[-24, 16], [-22, 16], [-20, 16], [-22, 16]] },
  boss: { bpm: 150, lead: [[0, 2], [0, 2], [3, 2], [0, 2], [5, 2], [3, 2], [7, 4], [0, 2], [0, 2], [3, 2], [0, 2], [8, 2], [7, 2], [5, 4]],
    bass: [[-24, 2], [-12, 2], [-24, 2], [-12, 2], [-22, 2], [-10, 2], [-22, 2], [-10, 2]] },
  win: { bpm: 96, lead: [[3, 4], [7, 4], [10, 4], [15, 8], [14, 4], [12, 4], [10, 8], [7, 4], [8, 4], [10, 4], [12, 12], [0, 4]],
    bass: [[-21, 16], [-16, 16], [-14, 16], [-9, 16]] },
};
let song = null, timer = null;
const hz = n => 440 * Math.pow(2, n / 12);
export function playMusic(name) {
  if (!ac || song === name) return;
  song = name; clearInterval(timer);
  if (!name) return;
  const S = SONGS[name], step = 60 / S.bpm / 4;
  const parts = [{ notes: S.lead, i: 0, left: 0, type: 'square', vol: 0.09, oct: 0 }, { notes: S.bass, i: 0, left: 0, type: 'triangle', vol: 0.2, oct: 0 }];
  let next = ac.currentTime + 0.05;
  timer = setInterval(() => {
    while (next < ac.currentTime + 0.2) {
      for (const p of parts) {
        if (p.left <= 0) {
          const [n, len] = p.notes[p.i]; p.i = (p.i + 1) % p.notes.length; p.left = len;
          if (n !== 0) tone(hz(n), hz(n), len * step * 0.9, p.type, p.vol, next - ac.currentTime, musicGain);
        }
        p.left--;
      }
      next += step;
    }
  }, 50);
}
