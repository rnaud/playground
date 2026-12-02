// engine/audio.js — WebAudio procedural SFX + generative ambient per district.
// No audio files. audio.unlock() must be called from a user gesture (first key).
// audio.sfx(name) -> true if the name is known (see SFX table at the bottom; Audio.SFX_NAMES lists them)
// audio.ambient('causeway'|'vault'|'lantern'|'rustfall'|null)

const DISTRICTS = {
  causeway: { root: 49, scale: [0, 3, 5, 7, 10], drone: 0.06, wind: 0.05, bell: 0.05, tempo: 3.2, filter: 700 },
  vault: { root: 44, scale: [0, 1, 5, 7, 8], drone: 0.07, wind: 0.02, bell: 0.04, tempo: 4.5, filter: 450 },
  lantern: { root: 52, scale: [0, 2, 3, 7, 9], drone: 0.05, wind: 0.04, bell: 0.06, tempo: 2.4, filter: 900 },
  rustfall: { root: 47, scale: [0, 3, 6, 7, 10], drone: 0.07, wind: 0.06, bell: 0.03, tempo: 3.8, filter: 600 },
};
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

export class Audio {
  constructor() { this.ctx = null; this.master = null; this.amb = null; this.volume = 0.6; this.muted = false; }
  unlock() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = this.ctx = new AC();
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : this.volume;
    const comp = c.createDynamicsCompressor(); this.master.connect(comp); comp.connect(c.destination);
    // shared reverb (generated impulse)
    this.verb = c.createConvolver();
    const len = c.sampleRate * 2.2, ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
    this.verb.buffer = ir; this.verbGain = c.createGain(); this.verbGain.gain.value = 0.35;
    this.verb.connect(this.verbGain); this.verbGain.connect(this.master);
    this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const nd = this.noise.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    if (this.pendingAmbient !== undefined) this.ambient(this.pendingAmbient);
  }
  setMuted(m) { this.muted = m; if (this.master) this.master.gain.value = m ? 0 : this.volume; }
  _env(g, t, a, peak, d) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
  _osc(type, f0, f1, dur, peak, { a = 0.005, verb = 0.2, delay = 0 } = {}) {
    const c = this.ctx, t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    this._env(g, t, a, peak, dur); o.connect(g); g.connect(this.master);
    if (verb) { const s = c.createGain(); s.gain.value = verb; g.connect(s); s.connect(this.verb); }
    o.start(t); o.stop(t + a + dur + 0.05);
  }
  _noise(dur, peak, filt, f0, f1, { a = 0.003, q = 1, verb = 0.2, delay = 0 } = {}) {
    const c = this.ctx, t = c.currentTime + delay, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; f.type = filt; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    this._env(g, t, a, peak, dur); s.connect(f); f.connect(g); g.connect(this.master);
    if (verb) { const v = c.createGain(); v.gain.value = verb; g.connect(v); v.connect(this.verb); }
    s.start(t, Math.random() * 0.5); s.stop(t + a + dur + 0.05);
  }
  // Returns true when `name` is a known sound (even before unlock / while muted), so callers can fall back.
  sfx(name, vol = 1) {
    const f = SFX[name]; if (!f) return false;
    if (!this.ctx || this.muted) return true;
    const now = this.ctx.currentTime, last = this._last || (this._last = {});
    if (last[name] && now - last[name] < 0.03) return true; // de-dupe same-frame repeats
    last[name] = now; this._vol = vol;
    f(this);
    return true;
  }
  has(name) { return !!SFX[name]; }
  // Generative ambient: detuned drone + filtered wind + sparse bell notes on a scale.
  ambient(name) {
    if (!this.ctx) { this.pendingAmbient = name; return; }
    if (this.amb) { const a = this.amb; a.out.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.8); setTimeout(() => a.stop(), 4000); this.amb = null; }
    const d = DISTRICTS[name]; if (!d) return;
    const c = this.ctx, out = c.createGain(); out.gain.value = 0.0001; out.gain.setTargetAtTime(1, c.currentTime, 1.5); out.connect(this.master);
    const nodes = [];
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = d.filter; lp.connect(out);
    const lfo = c.createOscillator(), lfoG = c.createGain(); lfo.frequency.value = 0.07; lfoG.gain.value = d.filter * 0.4; lfo.connect(lfoG); lfoG.connect(lp.frequency); lfo.start(); nodes.push(lfo);
    for (const [m, det] of [[d.root - 12, -6], [d.root - 12, 5], [d.root - 5, 0], [d.root, 3]]) {
      const o = c.createOscillator(), g = c.createGain(); o.type = 'sawtooth'; o.frequency.value = mtof(m); o.detune.value = det; g.gain.value = d.drone / 4;
      o.connect(g); g.connect(lp); o.start(); nodes.push(o);
    }
    const ns = c.createBufferSource(); ns.buffer = this.noise; ns.loop = true;
    const nf = c.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 500; nf.Q.value = 0.7;
    const ng = c.createGain(); ng.gain.value = d.wind; ns.connect(nf); nf.connect(ng); ng.connect(out); ns.start(); nodes.push(ns);
    const wl = c.createOscillator(), wlg = c.createGain(); wl.frequency.value = 0.11; wlg.gain.value = 300; wl.connect(wlg); wlg.connect(nf.frequency); wl.start(); nodes.push(wl);
    let alive = true;
    const bell = () => {
      if (!alive) return;
      const m = d.root + 12 + d.scale[Math.floor(Math.random() * d.scale.length)] + (Math.random() < 0.3 ? 12 : 0);
      const t = c.currentTime, o = c.createOscillator(), o2 = c.createOscillator(), g = c.createGain();
      o.type = 'sine'; o2.type = 'sine'; o.frequency.value = mtof(m); o2.frequency.value = mtof(m) * 2.76;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(d.bell, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 3);
      const g2 = c.createGain(); g2.gain.value = 0.25; o2.connect(g2); g2.connect(g);
      o.connect(g); g.connect(this.verb); g.connect(out); o.start(t); o2.start(t); o.stop(t + 3.1); o2.stop(t + 3.1);
      setTimeout(bell, (d.tempo * (0.5 + Math.random())) * 1000);
    };
    setTimeout(bell, 1500);
    this.amb = { out, stop: () => { alive = false; nodes.forEach((n) => { try { n.stop(); } catch (e) { /* stopped */ } }); out.disconnect(); } };
  }
}

// ------------------------------------------------------------------ SFX recipes
// o(type, f0, f1, dur, peak, opts) = pitched sweep; n(dur, peak, filter, f0, f1, opts) = filtered noise sweep.
const o = (A, ...a) => A._osc(...a), n = (A, ...a) => A._noise(...a);
const thud = (A, f = 90, pk = 0.14, d = 0.18) => { n(A, d, pk, 'lowpass', 700, 60, { verb: 0.15 }); o(A, 'sine', f, f * 0.45, d, pk, { verb: 0.1 }); };
const clank = (A, f = 900, pk = 0.08) => { o(A, 'square', f, f * 0.97, 0.18, pk * 0.5, { verb: 0.45 }); o(A, 'triangle', f * 1.51, f * 1.49, 0.3, pk * 0.6, { verb: 0.5 }); n(A, 0.06, pk, 'highpass', 3000, 1500, { verb: 0.2 }); };
const hiss = (A, d = 0.5, pk = 0.08, f0 = 3000, f1 = 1200) => n(A, d, pk, 'highpass', f0, f1, { a: 0.04, verb: 0.25 });
const windup = (A, f0 = 120, f1 = 360, d = 0.45, pk = 0.06) => { o(A, 'sawtooth', f0, f1, d, pk, { a: 0.08, verb: 0.3 }); n(A, d, pk * 0.6, 'bandpass', f0 * 4, f1 * 6, { a: 0.08, q: 2 }); };
const whoosh = (A, f0 = 600, f1 = 2400, d = 0.18, pk = 0.1) => n(A, d, pk, 'bandpass', f0, f1, { a: 0.02, q: 1.4 });
const rumble = (A, d = 1.2, pk = 0.14) => { n(A, d, pk, 'lowpass', 220, 50, { a: 0.15, verb: 0.3 }); o(A, 'sine', 48, 36, d, pk * 0.7, { a: 0.15 }); };
const chains = (A, k = 5, pk = 0.04) => { for (let i = 0; i < k; i++) o(A, 'square', 1800 + Math.random() * 1200, 1500, 0.05, pk, { delay: i * 0.045 + Math.random() * 0.02, verb: 0.3 }); };
const voice = (A, f0, f1, d, pk, type = 'sawtooth') => { o(A, type, f0, f1, d, pk, { a: 0.05, verb: 0.5 }); o(A, type, f0 * 1.01, f1 * 1.01, d, pk * 0.7, { a: 0.05, verb: 0.5 }); };
const chord = (A, root, iv, d, pk, type = 'triangle', gap = 0) => iv.forEach((s, i) => o(A, type, mtof(root + s), mtof(root + s), d, pk, { delay: i * gap, verb: 0.6, a: 0.03 }));
const SFX = {
  // core / player
  jump: (A) => { o(A, 'square', 180, 420, 0.09, 0.05); n(A, 0.08, 0.05, 'highpass', 2000, 5000); },
  land: (A) => { n(A, 0.09, 0.12, 'lowpass', 900, 120); o(A, 'sine', 110, 50, 0.08, 0.12, { verb: 0 }); },
  step: (A) => n(A, 0.03, 0.03, 'bandpass', 1400, 600, { q: 2, verb: 0 }),
  slash: (A) => { n(A, 0.14, 0.14, 'bandpass', 5000, 900, { q: 3 }); o(A, 'sawtooth', 900, 200, 0.08, 0.02); },
  hit: (A) => { n(A, 0.12, 0.2, 'lowpass', 3000, 200); o(A, 'square', 220, 60, 0.12, 0.09); },
  dash: (A) => { n(A, 0.22, 0.12, 'bandpass', 600, 3000, { q: 1.5 }); o(A, 'sine', 300, 900, 0.15, 0.04); },
  pickup: (A) => [0, 4, 7, 12].forEach((s, i) => o(A, 'triangle', mtof(76 + s), mtof(76 + s), 0.18, 0.06, { delay: i * 0.05, verb: 0.5 })),
  door: (A) => { n(A, 0.6, 0.15, 'lowpass', 400, 80, { a: 0.05 }); o(A, 'sawtooth', 70, 40, 0.5, 0.05, { a: 0.05 }); },
  death: (A) => { n(A, 0.5, 0.2, 'lowpass', 2500, 100); o(A, 'square', 300, 40, 0.45, 0.07); },
  hurt: (A) => { o(A, 'square', 400, 90, 0.2, 0.1); n(A, 0.15, 0.15, 'highpass', 1500, 400); },
  flare: (A) => { n(A, 0.35, 0.1, 'bandpass', 300, 4000, { a: 0.2, q: 1.2 }); o(A, 'sine', 200, 1200, 0.3, 0.05, { a: 0.2 }); n(A, 0.25, 0.18, 'lowpass', 6000, 400, { delay: 0.32, verb: 0.6 }); o(A, 'triangle', 1400, 700, 0.3, 0.06, { delay: 0.32, verb: 0.6 }); },
  hook: (A) => { chains(A, 7, 0.035); whoosh(A, 900, 2600, 0.2, 0.06); },
  hookhit: (A) => clank(A, 760, 0.1),
  lever: (A) => { clank(A, 420, 0.08); thud(A, 70, 0.1, 0.3); },
  // enemies (generic)
  enemy_hit: (A) => { n(A, 0.1, 0.18, 'lowpass', 2600, 300); o(A, 'square', 180, 70, 0.1, 0.07); },
  enemy_death: (A) => { n(A, 0.45, 0.16, 'bandpass', 2000, 200, { q: 0.8, verb: 0.4 }); o(A, 'triangle', 600, 80, 0.4, 0.06, { verb: 0.4 }); },
  clang: (A) => clank(A, 1100, 0.1),
  boss_crack: (A) => { n(A, 0.12, 0.2, 'highpass', 2500, 900); o(A, 'square', 1600, 400, 0.1, 0.05); },
  boss_shatter: (A) => { n(A, 1.4, 0.25, 'lowpass', 6000, 80, { verb: 0.7 }); rumble(A, 1.6, 0.16); chord(A, 64, [0, 7, 12, 19], 1.6, 0.05, 'sine', 0.08); },
  // husk
  husk_step: (A) => n(A, 0.05, 0.05, 'bandpass', 700, 300, { q: 2, verb: 0 }),
  husk_notice: (A) => voice(A, 160, 240, 0.25, 0.04),
  husk_telegraph: (A) => voice(A, 120, 300, 0.3, 0.05),
  husk_lunge: (A) => whoosh(A, 400, 1800, 0.18, 0.12),
  // lampmoth
  moth_telegraph: (A) => o(A, 'sine', 1200, 2400, 0.3, 0.04, { a: 0.1, verb: 0.4 }),
  moth_dart: (A) => whoosh(A, 1500, 4000, 0.12, 0.08),
  // sentry
  sentry_telegraph: (A) => { chains(A, 4, 0.03); windup(A, 200, 500, 0.35, 0.04); },
  sentry_swing: (A) => { whoosh(A, 300, 1500, 0.22, 0.12); chains(A, 3, 0.03); },
  // wraith
  wraith_phase: (A) => o(A, 'sine', 300, 900, 0.4, 0.04, { a: 0.15, verb: 0.7 }),
  wraith_telegraph: (A) => voice(A, 500, 220, 0.4, 0.03, 'triangle'),
  wraith_claw: (A) => { n(A, 0.12, 0.12, 'highpass', 5000, 2000); whoosh(A, 800, 3000, 0.12, 0.08); },
  // brute
  brute_step: (A) => thud(A, 60, 0.12, 0.16),
  brute_raise: (A) => windup(A, 80, 200, 0.5, 0.06),
  brute_slam: (A) => { thud(A, 50, 0.22, 0.35); n(A, 0.4, 0.12, 'lowpass', 1500, 100, { verb: 0.4 }); },
  brute_inhale: (A) => n(A, 0.6, 0.08, 'bandpass', 300, 1200, { a: 0.4, q: 1.5 }),
  brute_vent: (A) => hiss(A, 0.7, 0.14, 4000, 900),
  // drowned
  drowned_step: (A) => n(A, 0.08, 0.06, 'lowpass', 600, 150, { verb: 0.2 }),
  drowned_gurgle: (A) => { for (let i = 0; i < 4; i++) o(A, 'sine', 180 + Math.random() * 120, 90, 0.08, 0.05, { delay: i * 0.07 }); },
  drowned_grab: (A) => { n(A, 0.25, 0.14, 'lowpass', 1200, 200); voice(A, 140, 90, 0.3, 0.04); },
  // warden
  warden_step: (A) => thud(A, 45, 0.18, 0.25),
  warden_windup: (A) => windup(A, 70, 260, 0.6, 0.07),
  warden_slam: (A) => { thud(A, 40, 0.28, 0.45); clank(A, 300, 0.08); rumble(A, 0.8, 0.12); },
  warden_sweep: (A) => whoosh(A, 200, 1200, 0.4, 0.14),
  warden_beam: (A) => { o(A, 'sawtooth', 220, 230, 0.9, 0.05, { a: 0.1, verb: 0.5 }); o(A, 'sine', 880, 900, 0.9, 0.04, { a: 0.1 }); hiss(A, 0.9, 0.05); },
  warden_charge: (A) => { windup(A, 60, 300, 0.4, 0.08); thud(A, 50, 0.15, 0.3); },
  warden_chains: (A) => chains(A, 9, 0.045),
  warden_rumble: (A) => rumble(A, 1.4, 0.16),
  warden_roar: (A) => { voice(A, 90, 60, 0.9, 0.08); rumble(A, 0.9, 0.12); },
  // choir engine
  choir_hiss: (A) => hiss(A, 0.6, 0.1),
  choir_jet: (A) => { hiss(A, 0.5, 0.16, 5000, 2000); n(A, 0.5, 0.1, 'lowpass', 800, 200); },
  choir_inhale: (A) => n(A, 0.8, 0.1, 'bandpass', 200, 1400, { a: 0.6, q: 1.2 }),
  choir_sing: (A) => chord(A, 57, [0, 3, 7, 10], 1.2, 0.035, 'sawtooth', 0.06),
  choir_rumble: (A) => rumble(A, 1.2, 0.14),
  choir_stone: (A) => { thud(A, 70, 0.16, 0.3); n(A, 0.3, 0.1, 'bandpass', 1500, 400, { q: 1.5 }); },
  choir_roar: (A) => { chord(A, 45, [0, 1, 6, 7], 1.4, 0.05, 'sawtooth'); rumble(A, 1.2, 0.12); },
  // foundry matron
  matron_step: (A) => { thud(A, 50, 0.2, 0.3); clank(A, 260, 0.04); },
  matron_hook: (A) => { whoosh(A, 400, 2000, 0.25, 0.1); clank(A, 680, 0.08); },
  matron_chain: (A) => chains(A, 8, 0.05),
  matron_ladle: (A) => { whoosh(A, 200, 900, 0.35, 0.12); thud(A, 60, 0.14, 0.25); },
  matron_pour: (A) => { hiss(A, 1.0, 0.12, 2500, 600); n(A, 1.0, 0.08, 'lowpass', 500, 120, { a: 0.1 }); },
  matron_roar: (A) => { voice(A, 110, 70, 1.0, 0.08); hiss(A, 0.8, 0.08); },
  matron_birth: (A) => { n(A, 0.5, 0.12, 'lowpass', 900, 100); voice(A, 200, 120, 0.4, 0.04); },
  // keeper
  keeper_staff: (A) => { clank(A, 520, 0.08); thud(A, 80, 0.1, 0.2); },
  keeper_beam: (A) => { o(A, 'sine', 660, 640, 0.8, 0.05, { a: 0.1, verb: 0.6 }); o(A, 'sawtooth', 165, 160, 0.8, 0.03, { a: 0.1 }); },
  keeper_charge: (A) => windup(A, 100, 500, 0.5, 0.07),
  keeper_swing: (A) => whoosh(A, 300, 1600, 0.3, 0.13),
  keeper_fade: (A) => o(A, 'sine', 900, 200, 0.6, 0.04, { a: 0.1, verb: 0.8 }),
  keeper_call: (A) => chord(A, 50, [0, 5, 10], 1.2, 0.04, 'triangle', 0.1),
  keeper_summon: (A) => { chord(A, 38, [0, 6, 12], 1.0, 0.05, 'sawtooth'); hiss(A, 0.9, 0.06); },
  keeper_roar: (A) => { voice(A, 70, 50, 1.2, 0.08); rumble(A, 1.2, 0.12); },
};
for (const b of ['warden', 'choir', 'matron', 'keeper']) {
  SFX[b + '_stagger'] = (A) => { clank(A, 340, 0.1); n(A, 0.3, 0.14, 'lowpass', 1800, 150); };
  SFX[b + '_death'] = (A) => { SFX[b + '_roar'](A); n(A, 1.2, 0.12, 'bandpass', 2400, 200, { q: 0.7, verb: 0.7, delay: 0.3 }); };
}
Audio.SFX_NAMES = Object.keys(SFX);
