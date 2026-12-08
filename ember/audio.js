// Ember: sound, all of it synthesised. Crackle and pops follow how fast the gas is burning, a low roar
// follows the size of the fire, water makes it hiss, the wind moves through the trees, and now and then an owl.
export class Sound {
  constructor() { this.muted = false; this.ctx = null; this.popDebt = 0; this.owlIn = 9; }
  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    const ctx = this.ctx = new C(), sr = ctx.sampleRate;
    const master = this.master = ctx.createGain(); master.gain.value = this.muted ? 0 : 0.9;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5;
    master.connect(comp).connect(ctx.destination);
    // noise beds
    const white = this.white = ctx.createBuffer(1, sr * 3, sr), brown = ctx.createBuffer(1, sr * 4, sr);
    const w = white.getChannelData(0), b = brown.getChannelData(0);
    let last = 0;
    for (let i = 0; i < w.length; i++) w[i] = Math.random() * 2 - 1;
    for (let i = 0; i < b.length; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; b[i] = last * 3.5; }
    const loop = (buf, rate = 1) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate; s.start(); return s; };
    const chain = (src, type, f, q, gain) => { const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = ctx.createGain(); g.gain.value = gain; src.connect(fl).connect(g).connect(master); return { fl, g }; };
    this.roar = chain(loop(brown), 'lowpass', 260, 0.4, 0);
    this.flutter = chain(loop(brown, 1.7), 'bandpass', 520, 0.8, 0);
    this.hiss = chain(loop(white), 'highpass', 3200, 0.5, 0);
    this.wind = chain(loop(white, 0.7), 'bandpass', 420, 0.7, 0);
    this.wind2 = chain(loop(white, 0.9), 'bandpass', 1500, 1.4, 0);
    this.breath = chain(loop(white, 1.1), 'bandpass', 900, 0.9, 0);
    // a little room for the owl
    const delay = ctx.createDelay(1); delay.delayTime.value = 0.31; const fb = ctx.createGain(); fb.gain.value = 0.36; const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
    delay.connect(lp).connect(fb).connect(delay); lp.connect(master); this.echo = delay;
  }
  setMuted(m) { this.muted = m; if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.05); }

  pop(gain, bright = 1) {
    const ctx = this.ctx, t = ctx.currentTime + Math.random() * 0.03;
    const s = ctx.createBufferSource(); s.buffer = this.white; s.loopStart = 0; s.playbackRate.value = 0.5 + Math.random() * 1.5;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = (700 + Math.random() * Math.random() * 5200) * bright; f.Q.value = 0.7 + Math.random() * 2.5;
    const g = ctx.createGain(); const d = 0.003 + Math.random() * Math.random() * 0.03;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.0008); g.gain.exponentialRampToValueAtTime(0.0002, t + d);
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null; if (pan) pan.pan.value = (Math.random() - 0.5) * 0.7;
    s.connect(f).connect(g); (pan ? g.connect(pan) : g).connect(this.master);
    s.start(t, Math.random() * 2.5, d + 0.02);
  }
  thunk(g = 0.5) {
    if (!this.ctx) return; const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator(); o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(52, t + 0.12);
    const og = ctx.createGain(); og.gain.setValueAtTime(g, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    o.connect(og).connect(this.master); o.start(t); o.stop(t + 0.25);
    for (let i = 0; i < 14; i++) this.pop(0.25 * g + Math.random() * 0.3 * g, 0.6);
  }
  whoosh(g = 0.5) {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    this.flutter.g.gain.cancelScheduledValues(t); this.flutter.g.gain.setTargetAtTime(g, t, 0.04); this.flutter.g.gain.setTargetAtTime(0, t + 0.3, 0.5);
    for (let i = 0; i < 20; i++) this.pop(0.2 + Math.random() * 0.4);
  }
  sizzle() {
    if (!this.ctx) return; const t = this.ctx.currentTime, g = this.hiss.g.gain;
    g.cancelScheduledValues(t); g.setTargetAtTime(0.75, t, 0.03); g.setTargetAtTime(0.16, t + 0.5, 0.7); g.setTargetAtTime(0, t + 3, 1.6);
    this.hiss.fl.frequency.setValueAtTime(2200, t); this.hiss.fl.frequency.exponentialRampToValueAtTime(5200, t + 2.5);
    this.steamT = 5;
  }
  owl() {
    const ctx = this.ctx, t0 = ctx.currentTime + 0.1, base = 330 + Math.random() * 50, far = 0.05 + Math.random() * 0.07;
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain(); if (pan.pan) pan.pan.value = Math.random() * 1.6 - 0.8;
    pan.connect(this.master); pan.connect(this.echo);
    const notes = Math.random() < 0.5 ? [[0, 0.22], [0.42, 0.12], [0.6, 0.12], [0.86, 0.5]] : [[0, 0.3], [0.55, 0.14], [0.78, 0.55]];
    for (const [at, len] of notes) {
      const o = ctx.createOscillator(), g = ctx.createGain(), t = t0 + at;
      o.type = 'sine'; o.frequency.setValueAtTime(base * 1.06, t); o.frequency.exponentialRampToValueAtTime(base * 0.93, t + len);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(far, t + 0.05); g.gain.setTargetAtTime(0, t + len * 0.6, len * 0.25);
      o.connect(g).connect(pan); o.start(t); o.stop(t + len + 0.6);
    }
  }
  // burn: gas burning now (0..~3); power: size of the fire (0..1+); coals 0..1; wind speed m/s with gust; blow 0..1
  update(dt, burn, power, coals, wind, blow) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    this.roar.g.gain.setTargetAtTime(Math.min(0.6, power * 0.42), t, 0.08);
    this.roar.fl.frequency.setTargetAtTime(160 + 260 * Math.min(1.5, power), t, 0.1);
    this.flutter.g.gain.setTargetAtTime(Math.min(0.22, power * 0.12), t, 0.05);
    this.wind.g.gain.setTargetAtTime(Math.min(0.5, 0.025 + wind * 0.07), t, 0.4);
    this.wind.fl.frequency.setTargetAtTime(300 + wind * 90, t, 0.5);
    this.wind2.g.gain.setTargetAtTime(Math.min(0.2, wind * wind * 0.008), t, 0.4);
    this.breath.g.gain.setTargetAtTime(blow * 0.3, t, 0.06);
    // pops: more and louder with more burning; coals tick quietly
    const rate = burn * 26 + coals * 2.2 + (this.steamT > 0 ? 18 : 0);
    this.steamT = Math.max(0, (this.steamT || 0) - dt);
    const lam = rate * dt;
    const n = Math.min(6, Math.floor(lam) + (Math.random() < lam % 1 ? 1 : 0));
    for (let i = 0; i < n; i++) {
      const big = Math.random() < 0.05;
      this.pop((big ? 0.5 : 0.05 + Math.random() * 0.16) * Math.min(1, 0.35 + burn * 0.5), big ? 0.5 : 1);
    }
    this.owlIn -= dt;
    if (this.owlIn <= 0) { this.owl(); this.owlIn = 18 + Math.random() * 30; }
  }
}
