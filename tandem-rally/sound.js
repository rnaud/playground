// Small WebAudio kit: engine hum, drift hiss, effects and a bouncy loop.
export class Sound {
  constructor() { this.ctx = null; this.musicOn = true; this.musicPlaying = false; }

  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return;
    const ctx = this.ctx = new C();
    this.master = ctx.createGain(); this.master.gain.value = 0.55; this.master.connect(ctx.destination);
    this.sfx = ctx.createGain(); this.sfx.connect(this.master);
    this.mus = ctx.createGain(); this.mus.gain.value = 0.22; this.mus.connect(this.master);
    // engine: two detuned oscillators through a lowpass
    this.engF = ctx.createBiquadFilter(); this.engF.type = 'lowpass'; this.engF.frequency.value = 900;
    this.engG = ctx.createGain(); this.engG.gain.value = 0;
    this.o1 = ctx.createOscillator(); this.o1.type = 'sawtooth';
    this.o2 = ctx.createOscillator(); this.o2.type = 'square';
    this.o1.connect(this.engF); this.o2.connect(this.engF); this.engF.connect(this.engG); this.engG.connect(this.sfx);
    this.o1.start(); this.o2.start();
    // drift hiss: looping noise through a bandpass
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;
    const n = ctx.createBufferSource(); n.buffer = buf; n.loop = true;
    this.hissF = ctx.createBiquadFilter(); this.hissF.type = 'bandpass'; this.hissF.frequency.value = 2600; this.hissF.Q.value = 1.5;
    this.hissG = ctx.createGain(); this.hissG.gain.value = 0;
    n.connect(this.hissF); this.hissF.connect(this.hissG); this.hissG.connect(this.sfx); n.start();
    if (this.wantMusic) this.startMusic();
  }

  setPaused(p) { if (this.ctx) this.master.gain.setTargetAtTime(p ? 0 : 0.55, this.ctx.currentTime, 0.05); }
  toggleMusic() { this.musicOn = !this.musicOn; if (this.mus) this.mus.gain.setTargetAtTime(this.musicOn ? 0.22 : 0, this.ctx.currentTime, 0.1); }

  engine(k, state) {
    if (!this.ctx || !k) return;
    const t = this.ctx.currentTime;
    const sp = Math.abs(k.speed);
    const f = 58 + sp * 4.2 + (k.boost > 0 ? 40 : 0) + (state === 'countdown' && k.input.throttle ? 30 : 0);
    this.o1.frequency.setTargetAtTime(f, t, 0.05);
    this.o2.frequency.setTargetAtTime(f * 0.501, t, 0.05);
    this.engF.frequency.setTargetAtTime(500 + sp * 40, t, 0.1);
    this.engG.gain.setTargetAtTime(state === 'title' ? 0 : 0.06 + Math.min(0.06, sp * 0.002), t, 0.1);
    const drifting = k.driftDir !== 0 && k.touch > 0;
    this.hissG.gain.setTargetAtTime(drifting ? (k.mtCharge >= 1 ? 0.09 : 0.05) : 0, t, 0.04);
    this.hissF.frequency.setTargetAtTime(k.mtCharge >= 1 ? 4200 : 2600, t, 0.05);
  }

  tone(freq, dur, type = 'square', vol = 0.15, slide = 0, delay = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.sfx); o.start(t); o.stop(t + dur + 0.02);
  }
  noise(dur, freq, vol = 0.2, delay = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(freq * 0.3, t + dur);
    const g = this.ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.sfx); s.start(t, Math.random()); s.stop(t + dur + 0.02);
  }
  beep(go) { this.tone(go ? 880 : 440, go ? 0.6 : 0.25, 'square', 0.18); }
  boost() { this.noise(0.6, 1800, 0.25); this.tone(300, 0.4, 'sawtooth', 0.08, 2.5); }
  hop() { this.tone(520, 0.1, 'square', 0.06, 1.6); }
  land(x) { this.noise(0.12, 300, 0.12 + x * 0.2); }
  bump(p) { this.noise(0.15, 500, Math.min(0.35, 0.08 + p * 0.02)); this.tone(110, 0.15, 'triangle', 0.2, 0.5); }
  pickup() { [660, 880, 1320].forEach((f, i) => this.tone(f, 0.12, 'triangle', 0.12, 0, i * 0.06)); }
  throw() { this.tone(700, 0.2, 'triangle', 0.12, 0.4); }
  swap() { this.tone(400, 0.08, 'triangle', 0.1, 1.5); this.tone(600, 0.08, 'triangle', 0.1, 1.5, 0.08); }
  hit() { this.tone(600, 0.6, 'square', 0.12, 0.25); this.noise(0.3, 1200, 0.2); }
  lap() { [523, 659, 784].forEach((f, i) => this.tone(f, 0.18, 'square', 0.1, 0, i * 0.1)); }
  rescue() { this.tone(300, 0.5, 'sine', 0.15, 2); }
  finish() { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => this.tone(f, 0.25, 'square', 0.12, 0, i * 0.13)); }

  // a cheerful 16-step loop: bass, chords and a pentatonic lead
  startMusic() {
    this.wantMusic = true;
    if (!this.ctx || this.musicPlaying) return;
    this.musicPlaying = true;
    const bpm = 148, step = 60 / bpm / 2;
    const roots = [0, 0, 5, 5, 7, 7, 3, 4];           // I I IV IV V V iii-ish IV-ish (semitones from C)
    const lead = [12, 16, 19, 16, 21, 19, 16, 14, 12, 14, 16, 19, 16, 14, 12, -1];
    let n = 0, next = this.ctx.currentTime + 0.1;
    const note = (midi, t, dur, type, vol) => {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = type; o.frequency.value = 440 * Math.pow(2, (midi - 69) / 12);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g); g.connect(this.mus); o.start(t); o.stop(t + dur + 0.05);
    };
    const tick = () => {
      while (next < this.ctx.currentTime + 0.25) {
        const bar = Math.floor(n / 16) % roots.length, s = n % 16, r = 48 + roots[bar];
        if (s % 4 === 0) note(r - 12, next, step * 3, 'triangle', 0.5);
        if (s % 4 === 2) note(r - 5, next, step * 1.5, 'triangle', 0.3);
        if (s % 4 === 2) for (const iv of [12, 16, 19]) note(r + iv, next, step * 0.9, 'square', 0.05);
        const l = lead[(s + (bar % 2) * 3) % 16];
        if (l >= 0 && (s % 2 === 0 || bar % 4 === 3)) note(60 + roots[bar] % 12 + l, next, step * 1.4, 'square', 0.07);
        if (s % 4 === 0) { const src = this.ctx.createBufferSource(); src.buffer = this.noiseBuf; const g = this.ctx.createGain(); g.gain.setValueAtTime(0.12, next); g.gain.exponentialRampToValueAtTime(0.001, next + 0.05); const f = this.ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 6000; src.connect(f); f.connect(g); g.connect(this.mus); src.start(next, Math.random()); src.stop(next + 0.06); }
        next += step; n++;
      }
    };
    this.musicTimer = setInterval(tick, 60);
  }
}
