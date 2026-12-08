// Floodgate: every sound synthesised. The river and the rain are filtered noise beds that follow the
// simulation; everything that happens (earth thrown down, gates winched, levees going, houses flooding,
// the siren, the bell on the square, thunder) is a one-shot built from oscillators and noise.
export class Sound {
  constructor() { this.ctx = null; this.muted = false; this.ready = false; }

  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.gain.value = this.muted ? 0 : 0.85;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5;
    this.master.connect(comp); comp.connect(ctx.destination);
    const len = ctx.sampleRate * 3;
    const white = ctx.createBuffer(1, len, ctx.sampleRate), brown = ctx.createBuffer(1, len, ctx.sampleRate);
    const w = white.getChannelData(0), b = brown.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { w[i] = Math.random() * 2 - 1; last = (last + 0.02 * w[i]) / 1.02; b[i] = last * 3.5; }
    for (let i = 0; i < 2000; i++) { const t = i / 2000; b[len - 2000 + i] = b[len - 2000 + i] * (1 - t) + b[i] * t; }
    this.white = white; this.brown = brown;
    const loop = (buf, rate = 1) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate; s.start(); return s; };
    const filt = (type, f, q = 0.7) => { const x = ctx.createBiquadFilter(); x.type = type; x.frequency.value = f; x.Q.value = q; return x; };
    const gain = (v = 0) => { const g = ctx.createGain(); g.gain.value = v; return g; };
    const chain = (src, ...nodes) => { let n = src; for (const x of nodes) { n.connect(x); n = x; } n.connect(this.master); return n; };
    this.filt = filt; this.gain = gain;
    this.riverF = filt('lowpass', 300, 0.5); this.riverG = gain(); chain(loop(brown, 1.0), this.riverF, this.riverG);
    this.brookF = filt('bandpass', 900, 1.2); this.brookG = gain(); chain(loop(white, 0.8), this.brookF, this.brookG);
    this.rainG = gain(); chain(loop(white, 1.2), filt('highpass', 4200, 0.4), this.rainG);
    this.patterG = gain(); chain(loop(white, 0.55), filt('bandpass', 1400, 0.7), this.patterG);
    this.windF = filt('bandpass', 400, 2.5); this.windG = gain(); chain(loop(white, 0.4), this.windF, this.windG);
    this.airG = gain(0.02); chain(loop(brown, 0.7), filt('bandpass', 600, 0.4), this.airG);
    this.birdT = 0;
    this.ready = true;
  }
  setMuted(m) { this.muted = m; if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.85, this.ctx.currentTime, 0.05); }

  // continuous beds: flow 0..1 (river loudness), rain 0..1, storm 0..1
  update(time, flow, rain, storm) {
    if (!this.ready) return;
    const t = this.ctx.currentTime, set = (p, v, k = 0.25) => p.setTargetAtTime(v, t, k);
    set(this.riverG.gain, 0.12 + 0.5 * flow);
    set(this.riverF.frequency, 220 + 500 * flow);
    set(this.brookG.gain, (0.03 + 0.1 * flow) * (0.8 + 0.2 * Math.sin(time * 3.1)));
    set(this.rainG.gain, 0.12 * rain);
    set(this.patterG.gain, 0.08 * rain);
    set(this.windG.gain, 0.06 * storm * (0.6 + 0.4 * Math.sin(time * 0.37)));
    set(this.windF.frequency, 300 + 260 * Math.sin(time * 0.23) + 200 * storm);
    // birds in fair weather
    if (storm < 0.2 && time > this.birdT) { this.birdT = time + 2 + Math.random() * 5; this.chirp(); }
  }

  // ---- one-shots
  _env(node, t0, a, d, peak) { node.gain.setValueAtTime(0.0001, t0); node.gain.exponentialRampToValueAtTime(peak, t0 + a); node.gain.exponentialRampToValueAtTime(0.0001, t0 + a + d); }
  _noise(buf, f0, f1, q, dur, peak, type = 'bandpass', delay = 0, rate = 1) {
    if (!this.ready) return;
    const ctx = this.ctx, t0 = ctx.currentTime + delay;
    const s = ctx.createBufferSource(); s.buffer = buf; s.playbackRate.value = rate;
    const f = this.filt(type, f0, q); f.frequency.setValueAtTime(f0, t0); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    const g = this.gain(0); this._env(g, t0, 0.008, dur, peak);
    s.connect(f); f.connect(g); g.connect(this.master);
    s.start(t0, Math.random() * 2); s.stop(t0 + dur + 0.1);
  }
  _tone(type, f0, f1, dur, peak, delay = 0, a = 0.005) {
    if (!this.ready) return;
    const ctx = this.ctx, t0 = ctx.currentTime + delay;
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t0); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    const g = this.gain(0); this._env(g, t0, a, dur, peak);
    o.connect(g); g.connect(this.master); o.start(t0); o.stop(t0 + a + dur + 0.05);
  }
  click() { this._tone('triangle', 1400, 900, 0.05, 0.08); }
  deny() { this._tone('square', 180, 150, 0.12, 0.05); this._tone('square', 140, 120, 0.14, 0.05, 0.1); }
  earth(size = 1) { this._noise(this.brown, 600, 120, 0.8, 0.35, 0.5 * size, 'lowpass'); this._tone('sine', 90, 45, 0.25, 0.35 * size); this._noise(this.white, 2500, 800, 1.2, 0.18, 0.06, 'bandpass', 0.05); }
  dig() { for (let k = 0; k < 3; k++) this._noise(this.white, 3000, 1200, 2, 0.1, 0.09, 'bandpass', k * 0.09); this._tone('sine', 120, 60, 0.2, 0.2); }
  bags() { for (let k = 0; k < 3; k++) this._noise(this.brown, 900, 200, 1, 0.15, 0.3, 'lowpass', k * 0.07); }
  clank(open) {
    [1, 2.76, 5.4, 8.9].forEach((m, k) => this._tone('triangle', 220 * m, 220 * m * 0.98, 0.5 - k * 0.08, 0.05 / (k + 1)));
    for (let k = 0; k < 6; k++) this._tone('square', open ? 600 + k * 40 : 900 - k * 40, 500, 0.03, 0.02, 0.1 + k * 0.06);
  }
  pump() { this._tone('sawtooth', 55, 70, 0.6, 0.08); this._noise(this.white, 800, 400, 1, 0.5, 0.05); }
  splash(big = 1) { this._noise(this.white, 2400, 300, 0.8, 0.6 * big, 0.25 * big, 'bandpass'); this._noise(this.brown, 400, 60, 0.7, 1.0 * big, 0.5 * big, 'lowpass'); }
  breach() { this._tone('sine', 70, 30, 1.2, 0.6); this._noise(this.brown, 300, 40, 0.7, 2.2, 0.8, 'lowpass'); this.splash(1.4); }
  glug() { for (let k = 0; k < 4; k++) this._tone('sine', 300 + Math.random() * 200, 120, 0.12, 0.1, k * 0.11); this._noise(this.white, 1200, 300, 3, 0.4, 0.08, 'bandpass', 0.05); }
  thunder(dist = 0.5) {
    const d = 0.3 + dist * 1.5;
    this._noise(this.white, 3000, 200, 0.5, 0.3, 0.2 * (1 - dist) + 0.03, 'lowpass', d);
    this._noise(this.brown, 220, 40, 0.6, 3.5, 0.9 - dist * 0.4, 'lowpass', d + 0.05, 0.6);
    this._noise(this.brown, 160, 30, 0.6, 2.5, 0.5, 'lowpass', d + 0.7, 0.5);
  }
  siren() {
    if (!this.ready) return;
    const ctx = this.ctx, t0 = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = 'sawtooth';
    const f = this.filt('lowpass', 1400, 0.5); const g = this.gain(0);
    o.frequency.setValueAtTime(330, t0);
    for (let k = 0; k < 2; k++) { o.frequency.linearRampToValueAtTime(620, t0 + 1.1 + k * 2.2); o.frequency.linearRampToValueAtTime(330, t0 + 2.2 + k * 2.2); }
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.07, t0 + 0.6); g.gain.setValueAtTime(0.07, t0 + 3.8); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 4.6);
    o.connect(f); f.connect(g); g.connect(this.master); o.start(t0); o.stop(t0 + 4.7);
  }
  bell() { [1, 2.0, 2.76, 5.4].forEach((m, k) => this._tone('sine', 520 * m, 520 * m, 1.4 - k * 0.25, 0.09 / (k + 1), 0, 0.002)); }
  chirp() { const f = 2600 + Math.random() * 1400; for (let k = 0; k < 2 + Math.random() * 3; k++) this._tone('sine', f, f * 1.3, 0.06, 0.015, k * 0.09); }
  fanfare() { [523, 659, 784, 1046].forEach((f, k) => { this._tone('triangle', f, f, 0.5, 0.12, k * 0.13); this._tone('sine', f / 2, f / 2, 0.6, 0.06, k * 0.13); }); }
  dirge() { [392, 349, 311, 262].forEach((f, k) => { this._tone('triangle', f, f * 0.99, 0.7, 0.1, k * 0.32); this._tone('sawtooth', f / 2, f / 2, 0.8, 0.025, k * 0.32); }); }
  coin() { this._tone('square', 1320, 1320, 0.06, 0.03); this._tone('square', 1760, 1760, 0.12, 0.03, 0.06); }
}
