// Burrow: sound, all synthesised. Claws on soil, sand, clay and rock each have their own grain; everything
// passes through a low-pass and a generated reverb that open and close with how enclosed the digger is.
export class Sound {
  constructor() { this.ctx = null; this.muted = false; this.encl = 0; this.dripT = 2; this.stepPhase = 0; }

  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = this.ctx = new AC();
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.8; this.master.connect(c.destination);
    this.bus = c.createGain();
    this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 16000; this.lp.Q.value = 0.3;
    this.dry = c.createGain(); this.wet = c.createGain(); this.wet.gain.value = 0.08;
    this.rev = c.createConvolver(); this.rev.buffer = this._impulse(2.6);
    this.bus.connect(this.lp); this.lp.connect(this.dry); this.lp.connect(this.rev); this.rev.connect(this.wet);
    this.dry.connect(this.master); this.wet.connect(this.master);
    // noise that everything is carved out of
    const n = c.sampleRate * 2, buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    this.noise = buf;
    const loop = () => { const s = c.createBufferSource(); s.buffer = buf; s.loop = true; s.start(); return s; };
    // wind over the hill
    const w = loop(), wf = c.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 420; wf.Q.value = 0.5;
    this.windF = wf; this.windG = c.createGain(); this.windG.gain.value = 0; w.connect(wf); wf.connect(this.windG); this.windG.connect(this.bus);
    const w2 = loop(), wf2 = c.createBiquadFilter(); wf2.type = 'bandpass'; wf2.frequency.value = 1500; wf2.Q.value = 1.2;
    this.leafG = c.createGain(); this.leafG.gain.value = 0; w2.connect(wf2); wf2.connect(this.leafG); this.leafG.connect(this.bus);
    // the weight of the earth: a low room tone below ground
    const r = loop(), rf = c.createBiquadFilter(); rf.type = 'lowpass'; rf.frequency.value = 85;
    this.roomG = c.createGain(); this.roomG.gain.value = 0; r.connect(rf); rf.connect(this.roomG); this.roomG.connect(this.master);
    // the scrape of digging: a filtered noise voice whose gain is struck on every bite
    const s = loop(); this.scrF = c.createBiquadFilter(); this.scrF.type = 'bandpass'; this.scrG = c.createGain(); this.scrG.gain.value = 0;
    s.connect(this.scrF); this.scrF.connect(this.scrG); this.scrG.connect(this.bus);
  }
  _impulse(sec) {
    const c = this.ctx, n = Math.floor(c.sampleRate * sec), b = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let lp = 0; for (let i = 0; i < n; i++) { const t = i / n; lp += (Math.random() * 2 - 1 - lp) * (0.55 - 0.4 * t); d[i] = lp * Math.pow(1 - t, 2.4) * (i < 400 ? i / 400 : 1); } }
    return b;
  }
  setMuted(m) { this.muted = m; if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.05); }

  _blip(f0, f1, dur, gain, type = 'sine', dest = null, delay = 0) {
    const c = this.ctx, t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest || this.bus); o.start(t); o.stop(t + dur + 0.05);
  }
  _burst(freq, q, dur, gain, type = 'bandpass', delay = 0) {
    const c = this.ctx, t = c.currentTime + delay, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.bus); s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
  }

  // one bite of the claws into material id (see world.js MAT_NAMES); amount 0..1
  dig(mat, amount = 1) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime, rnd = 0.85 + Math.random() * 0.3, a = 0.25 + 0.75 * Math.min(1, amount);
    const P = [[520, 0.9, 0.22, 0.13], [430, 0.8, 0.26, 0.14], [240, 1.6, 0.3, 0.16], [3400, 0.6, 0.2, 0.16], [1700, 3.5, 0.2, 0.07], [2300, 5, 0.18, 0.06], [3000, 6, 0.12, 0.05], [600, 0.7, 0.2, 0.13]][mat] || [500, 1, 0.2, 0.12];
    this.scrF.frequency.setTargetAtTime(P[0] * rnd, t, 0.01); this.scrF.Q.setTargetAtTime(P[1], t, 0.01);
    this.scrG.gain.cancelScheduledValues(t); this.scrG.gain.setTargetAtTime(P[2] * a, t, 0.008); this.scrG.gain.setTargetAtTime(0, t + 0.035, P[3] * 0.45);
    if (mat === 2) this._blip(190 * rnd, 70, 0.13, 0.07 * a);                                   // clay: a wet give
    if (mat === 4) { this._blip(2100 * rnd, 1500, 0.05, 0.05 * a, 'triangle'); this._burst(240, 1, 0.12, 0.1 * a, 'lowpass'); }
    if (mat === 5) { this._blip(2900 * rnd, 2700, 0.16, 0.05 * a); this._blip(4350 * rnd, 4100, 0.12, 0.03 * a); }
    if (mat === 6) { const f = [1319, 1568, 1976, 2349][Math.floor(Math.random() * 4)]; this._blip(f, f * 0.995, 0.9, 0.06 * a); this._blip(f * 2.01, f * 2, 0.5, 0.025 * a); }
    if (mat <= 1 || mat === 7) this._burst(120, 1, 0.1, 0.09 * a, 'lowpass');
  }
  drill() {
    if (!this.ctx) return;
    this._blip(60, 190, 0.5, 0.14, 'sawtooth'); this._blip(91, 280, 0.5, 0.07, 'square');
    this._burst(900, 0.7, 0.6, 0.3); this._burst(140, 0.8, 0.9, 0.5, 'lowpass', 0.05);
  }
  thud(g = 1) { if (this.ctx) { this._burst(110, 0.8, 0.16, 0.22 * g, 'lowpass'); this._blip(90, 45, 0.12, 0.12 * g); } }
  pile() { if (this.ctx) { this._burst(300, 0.6, 0.3, 0.16); this._burst(2500, 0.5, 0.25, 0.04, 'highpass'); } }
  splash() { if (this.ctx) { this._burst(1200, 0.5, 0.5, 0.2); this._blip(500, 180, 0.25, 0.08); } }
  // a ping, and its echo coming back later and duller the further the nearest find is
  ping(dist) {
    if (!this.ctx) return;
    this._blip(1480, 1560, 0.35, 0.1, 'sine', this.master);
    if (dist !== null && dist < 400) { const d = 0.25 + dist / 110, g = 0.09 * Math.exp(-dist / 120); this._blip(1480 - Math.min(700, dist * 3), 1500 - Math.min(700, dist * 3), 0.5, g, 'sine', this.rev, d); this._blip(740, 760, 0.4, g * 0.5, 'triangle', this.master, d); }
  }
  found() { if (this.ctx) [659, 880, 1109, 1319].forEach((f, i) => { this._blip(f, f, 0.9, 0.07, 'sine', this.master, i * 0.11); this._blip(f * 2, f * 2, 0.5, 0.02, 'triangle', this.rev, i * 0.11); }); }

  // s: { enclosure 0..1, speed, grounded, wind 0..1 }
  update(dt, s) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    this.encl += (s.enclosure - this.encl) * Math.min(1, dt * 2.5);
    const e = this.encl, uw = s.underwater ? 1 : 0;
    this.lp.frequency.setTargetAtTime(uw ? 420 : 16000 * Math.pow(0.075, e), t, 0.08);
    this.wet.gain.setTargetAtTime(0.05 + 0.6 * e, t, 0.1); this.dry.gain.setTargetAtTime(1 - 0.3 * e, t, 0.1);
    const gust = 0.55 + 0.45 * Math.sin(t * 0.37) * Math.sin(t * 0.13 + 1);
    this.windG.gain.setTargetAtTime((1 - e) * (1 - e) * 0.2 * gust + 0.012 * e, t, 0.2);
    this.windF.frequency.setTargetAtTime(330 + 260 * gust, t, 0.3);
    this.leafG.gain.setTargetAtTime((1 - e) * (1 - e) * 0.03 * gust * gust, t, 0.3);
    this.roomG.gain.setTargetAtTime(e * 0.5, t, 0.3);
    if (e > 0.5) { this.dripT -= dt; if (this.dripT <= 0) { this.dripT = 0.8 + Math.random() * 4.5; const f = 900 + Math.random() * 900; this._blip(f, f * 1.9, 0.055, 0.035 + Math.random() * 0.03, 'sine', this.rev); } }
    if (s.grounded && s.speed > 0.8) { this.stepPhase += dt * s.speed * 1.5; if (this.stepPhase > 1) { this.stepPhase = 0; this._burst(e > 0.5 ? 180 : 700, 0.7, 0.07, 0.035, e > 0.5 ? 'lowpass' : 'bandpass'); } }
  }
}
