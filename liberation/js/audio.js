// Sound. Music and voices were generated (Lyria 3.5 and Gemini TTS) and live in assets/audio; effects are synthesised
// at runtime from layered noise and oscillators, with a reverb send that gets bigger in the Métro tunnels.
const MUS = 0.75; // music bus level: the Lyria tracks sit under the effects but stay audible in a firefight
let ac, master, comp, sfxBus, musBus, voxBus, verb, verbSend, noiseBuf, muted = false;
const V = 4;
const MUSIC = ['title', 'm1', 'm2', 'm3', 'boss', 'clear', 'over', 'win'];
const VOICES = ['heavy', 'shotgun', 'rocket', 'bombs', 'm1', 'm2', 'm3', 'go', 'clear', 'danger', 'win', 'over', 'cont', 'car',
  'merci_f', 'merci_m', 'josette', 'lucien', 'hurt_m', 'hurt_f', 'die1', 'die2', 'die3', 'alert'];
const raw = {}, buf = {};
// fetch the files straight away; decoding waits for the AudioContext (first key press)
const fetched = Promise.all([...MUSIC, ...VOICES.map(v => 'v_' + v)].map(n =>
  fetch(`assets/audio/${n}.mp3?v=${V}`).then(r => r.ok ? r.arrayBuffer() : null).then(b => { if (b) raw[n] = b; }).catch(() => {})));

export function initAudio() {
  if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
  ac = new (window.AudioContext || window.webkitAudioContext)();
  master = ac.createGain(); master.gain.value = muted ? 0 : 0.8; master.connect(ac.destination);
  comp = ac.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.15; comp.connect(master);
  sfxBus = ac.createGain(); sfxBus.gain.value = 0.7; sfxBus.connect(comp);
  musBus = ac.createGain(); musBus.gain.value = MUS; musBus.connect(comp);
  voxBus = ac.createGain(); voxBus.gain.value = 1.0; voxBus.connect(comp);
  noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  // small synthetic room: exponentially decaying stereo noise
  verb = ac.createConvolver(); const len = ac.sampleRate * 1.6, ir = ac.createBuffer(2, len, ac.sampleRate);
  for (let c = 0; c < 2; c++) { const x = ir.getChannelData(c); for (let i = 0; i < len; i++) x[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
  verb.buffer = ir; verbSend = ac.createGain(); verbSend.gain.value = 0.12; sfxBus.connect(verbSend); voxBus.connect(verbSend); verbSend.connect(verb); verb.connect(comp);
  fetched.then(() => Promise.all(Object.entries(raw).map(([n, b]) => ac.decodeAudioData(b.slice(0)).then(x => { buf[n] = x; if (n === wanted) music(wanted, true); }).catch(() => {}))));
}
export function toggleMute() { muted = !muted; if (master) master.gain.setTargetAtTime(muted ? 0 : 0.8, ac.currentTime, 0.02); return muted; }
export function setRoom(big) { if (verbSend) verbSend.gain.setTargetAtTime(big ? 0.38 : 0.12, ac.currentTime, 0.3); }

// ---------- music: crossfaded loops and one-shot stingers
const ONESHOT = new Set(['clear', 'over']);
let cur = null, wanted = null, loopTimer = null;
export function music(name, force = false) {
  wanted = name;
  if (!ac || (!force && cur && cur.name === name)) return;
  const b = buf[name]; if (!b) return; // still decoding: plays as soon as it is ready
  stopMusic(0.8); wanted = name;
  const startAt = (t) => {
    const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = b; s.connect(g); g.connect(musBus);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(1, t + (t > ac.currentTime + 0.05 ? 3 : 0.4));
    s.start(t); return { s, g, t };
  };
  const me = { name, voices: [] }; cur = me;
  const XF = 3, body = Math.max(10, b.duration - 6); // skip each track's own fade-out, crossfade into a fresh copy
  const schedule = (t) => {
    const v = startAt(t); me.voices.push(v);
    if (ONESHOT.has(name)) return;
    const next = t + body - XF;
    v.g.gain.setValueAtTime(1, next); v.g.gain.exponentialRampToValueAtTime(0.0001, next + XF); v.s.stop(next + XF + 0.1);
    loopTimer = setTimeout(() => { if (cur === me) { me.voices = me.voices.filter(x => x !== v); schedule(next); } }, Math.max(0, (next - ac.currentTime - 1) * 1000));
  };
  schedule(ac.currentTime + 0.05);
}
export function stopMusic(fade = 0.6) {
  wanted = null; clearTimeout(loopTimer);
  if (!cur || !ac) { cur = null; return; }
  const t = ac.currentTime;
  for (const v of cur.voices) { try { v.g.gain.cancelScheduledValues(t); v.g.gain.setValueAtTime(Math.max(0.0001, v.g.gain.value), t); v.g.gain.exponentialRampToValueAtTime(0.0001, t + fade); v.s.stop(t + fade + 0.05); } catch { /* already stopped */ } }
  cur = null;
}
// legacy names used around the game
export const startMusic = name => music(typeof name === 'string' ? name : name ? 'boss' : 'm1');
export const victoryTune = () => music('win');

// ---------- voices: ducks the music a little; the same line never stacks on itself
const lastVoice = {};
let duckUntil = 0;
export function voice(name, { vol = 1, minGap = 0.25, chance = 1 } = {}) {
  if (!ac || Math.random() > chance) return;
  const b = buf['v_' + name]; if (!b) return;
  const t = ac.currentTime; if (t - (lastVoice[name] ?? -9) < Math.max(minGap, b.duration * 0.8)) return; lastVoice[name] = t;
  const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = b; g.gain.value = vol; s.playbackRate.value = name.startsWith('die') ? 0.94 + Math.random() * 0.14 : 1;
  s.connect(g); g.connect(voxBus); s.start(t);
  if (vol > 0.6 && !name.startsWith('die') && !name.startsWith('hurt')) { duckUntil = t + b.duration; musBus.gain.setTargetAtTime(MUS * 0.5, t, 0.03); setTimeout(() => { if (ac.currentTime >= duckUntil - 0.01) musBus.gain.setTargetAtTime(MUS, ac.currentTime, 0.25); }, b.duration * 1000 + 30); }
}
let lastScream = 0;
export function scream() { if (!ac || ac.currentTime - lastScream < 0.35) return false; lastScream = ac.currentTime; voice(['die1', 'die2', 'die3'][Math.floor(Math.random() * 3)], { vol: 0.55, minGap: 0 }); return true; }

// ---------- synthesised effects
const rp = (a = 0.06) => 1 + (Math.random() * 2 - 1) * a; // per-shot pitch variation so repeats don't machine-gun the ear
function env(g, t, a, peak, dec) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); }
function tone(type, f0, f1, dur, vol, t = ac.currentTime, bus = sfxBus) {
  const o = ac.createOscillator(), g = ac.createGain(); o.type = type;
  o.frequency.setValueAtTime(f0, t); if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  env(g, t, 0.003, vol, dur); o.connect(g); g.connect(bus); o.start(t); o.stop(t + dur + 0.05);
}
function noise(dur, vol, freq, q = 1, type = 'lowpass', f1, t = ac.currentTime, a = 0.002) {
  const s = ac.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
  const f = ac.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
  if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = ac.createGain(); env(g, t, a, vol, dur);
  s.connect(f); f.connect(g); g.connect(sfxBus); s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
}
const on = () => !!ac;
export const sfx = {
  accordion() {
    if(!on())return;
    const phrase=[392,494,587,659,587,494,440,523,659,784,698,659];
    phrase.forEach((f,i)=>{
      const t=ac.currentTime+i*.18,v=.022*Math.sin(Math.PI*(i+1)/13);
      for(const offset of [-2,2])tone('sawtooth',f+offset,f+offset,.25,v,t);
      tone('triangle',i%3?330:196,i%3?330:196,.2,v*1.3,t);
    });
  },
  street(mi) {
    if (!on()) return;
    noise(2.4, .065, [620, 245, 1250][mi], .8, 'bandpass', [340, 120, 670][mi], ac.currentTime, .35);
    if (mi === 2) tone('sine', 165, 157, .86, .045);
    if (mi === 0) tone('sine', 765, 1020, .15, .03);
  },
  step(mi, raised) {
    if (!on()) return;
    const pitch = (raised ? 310 : [190, 460, 240][mi]) * rp(0.09);
    noise(0.055, 0.07, pitch * 4, 1.4, 'bandpass');
    tone('sine', pitch, pitch / 2, 0.055, 0.06);
  },
  bell() { if (on()) for (const hz of [880, 1320]) tone('sine', hz, hz, .42, .15); },
  rumble() { if (on()) { noise(1.7, .29, 185, 1, 'lowpass', 70); tone('sine', 72, 36, 1.2, .12); } },
  shot() { if (!on()) return; const p = rp(0.09); noise(0.01, 0.3, 5000 * p, 0.7, 'highpass'); noise(0.08, 0.3, (1800 + Math.random() * 1200) * p, 0.9, 'lowpass', 420); tone('sine', 150 * p, 55, 0.07, 0.3); },
  heavy() { if (!on()) return; const p = rp(0.08); noise(0.012, 0.35, 4500 * p, 0.7, 'highpass'); noise(0.12, 0.4, (1300 + Math.random() * 700) * p, 0.8, 'lowpass', 220); tone('sine', 100 * p, 40, 0.12, 0.5); },
  enemyShot() { if (!on()) return; const p = rp(0.1); noise(0.11, 0.2, 1300 * p, 1.1, 'bandpass', 600); tone('square', 230 * p, 90, 0.06, 0.035); },
  hit() { if (!on()) return; noise(0.05, 0.28, 2600 * rp(0.2), 1.6, 'bandpass'); tone('sine', 190, 90, 0.05, 0.12); },
  clank() { if (!on()) return; const p = rp(0.15); tone('square', 1500 * p, 1100 * p, 0.05, 0.05); tone('triangle', 2900 * p, 2600 * p, 0.12, 0.04); noise(0.04, 0.16, 5200, 3, 'bandpass'); },
  boom(big = 1) {
    if (!on()) return; const t = ac.currentTime, p = rp(0.1);
    noise(0.03, 0.9, 3000, 0.6, 'lowpass', 800, t);
    noise(0.9 * big, 0.95, 1100 * p, 0.6, 'lowpass', 50, t, 0.005);
    noise(1.4 * big, 0.35, 400, 0.6, 'lowpass', 40, t + 0.08, 0.05);
    tone('sine', 95 * p, 28, 0.7 * big, 0.9, t);
    for (let i = 0; i < 3; i++) noise(0.05, 0.12, 3000 + i * 900, 2, 'bandpass', 0, t + 0.2 + Math.random() * 0.5); // falling debris
  },
  cannon() { if (!on()) return; const t = ac.currentTime; noise(0.05, 1, 2500, 0.6, 'lowpass', 600, t); noise(1.1, 1, 700, 0.7, 'lowpass', 35, t); tone('sine', 75, 22, 0.9, 1, t); },
  jump() { if (!on()) return; noise(0.06, 0.1, 900, 1, 'bandpass', 2000); tone('triangle', 260, 420, 0.06, 0.05); },
  land() { if (!on()) return; noise(0.06, 0.18, 380, 0.8); tone('sine', 120, 60, 0.05, 0.12); },
  throw() { if (!on()) return; noise(0.16, 0.2, 700, 1.2, 'bandpass', 2600); },
  swing() { if (!on()) return; noise(0.16, 0.3, 600, 1.4, 'bandpass', 3200); },
  thwack() { if (!on()) return; tone('sine', 220, 70, 0.12, 0.5); noise(0.07, 0.45, 1600, 0.9); noise(0.02, 0.3, 5000, 1, 'highpass'); },
  yelp() { if (!on()) return; if (!scream()) { const t = ac.currentTime, f = 480 + Math.random() * 240; tone('sawtooth', f, f * 1.5, 0.07, 0.035, t); tone('sawtooth', f * 1.5, f * 0.7, 0.16, 0.035, t + 0.07); } },
  hurt(ch) { if (!on()) return; voice(ch === 'josette' ? 'hurt_f' : 'hurt_m', { vol: 0.9 }); tone('sine', 160, 50, 0.25, 0.35); noise(0.12, 0.3, 900); },
  glass() { if (!on()) return; const t = ac.currentTime; noise(0.16, 0.4, 6500, 3, 'bandpass', 0, t); [2600, 3400, 2900, 4100].forEach((f, i) => tone('triangle', f * rp(0.1), f * 0.85, 0.09, 0.05, t + i * 0.02)); noise(0.5, 0.25, 900, 1, 'bandpass', 300, t + 0.03, 0.03); },
  shotgun() { if (!on()) return; const p = rp(); noise(0.02, 0.8, 4500, 0.6, 'highpass'); noise(0.3, 0.85, 1900 * p, 0.7, 'lowpass', 180); tone('sine', 90 * p, 32, 0.22, 0.7); },
  rocket() { if (!on()) return; const t = ac.currentTime; noise(0.05, 0.6, 1500, 0.7, 'lowpass', 400, t); noise(0.7, 0.42, 700, 1, 'bandpass', 3200, t + 0.02, 0.03); tone('sawtooth', 110, 380, 0.4, 0.04, t); },
  engine() { if (!on()) return; const p = rp(0.08); tone('sawtooth', 62 * p, 78 * p, 0.12, 0.05); noise(0.12, 0.06, 300, 1); },
  crunch() { if (!on()) return; noise(0.2, 0.5, 800, 1); tone('sine', 120, 38, 0.16, 0.45); noise(0.08, 0.2, 3000, 2, 'bandpass'); },
  pickup() { if (!on()) return; const t = ac.currentTime; [659, 880, 1046, 1318].forEach((f, i) => tone('square', f, 0, 0.07, 0.045, t + i * 0.05)); },
  free() { if (!on()) return; const t = ac.currentTime; [392, 523, 659, 784].forEach((f, i) => tone('triangle', f, 0, 0.13, 0.11, t + i * 0.07)); voice(Math.random() < 0.5 ? 'merci_f' : 'merci_m', { vol: 0.85 }); },
  coin() { if (!on()) return; const t = ac.currentTime; tone('square', 988, 0, 0.06, 0.06, t); tone('square', 1318, 0, 0.3, 0.06, t + 0.06); },
  alarm() { if (!on()) return; const t = ac.currentTime; for (let i = 0; i < 3; i++) { tone('square', 660, 0, 0.2, 0.05, t + i * 0.44); tone('square', 520, 0, 0.2, 0.05, t + i * 0.44 + 0.22); } },
  alert() { if (!on()) return; voice('alert', { vol: 0.6, minGap: 0.6 }); },
};
export const audioState = () => ({ ctx: ac?.state, decoded: Object.keys(buf).length, playing: cur?.name || null, wanted });
// tests: tap the final mix into a MediaStream (to record it)
export function tapMix() { const d = ac.createMediaStreamDestination(); master.connect(d); return d.stream; }
