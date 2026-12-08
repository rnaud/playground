// Undermine: sound, all synthesised. Every important event has a cue: each material answers the pick in its own
// voice, the drill screams, props knock home, ceilings groan before they go, footsteps thud overhead (and stop
// when a watchman listens), the heart picks up, mains hiss, pumps hum, gold clinks.
export class Sound {
  constructor() { this.ctx = null; this.muted = false; this.dripT = 2; this.beatT = 0; }
  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = this.ctx = new AC();
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.85; this.master.connect(c.destination);
    this.bus = c.createGain(); this.bus.connect(this.master);
    this.rev = c.createConvolver(); this.rev.buffer = this._impulse(1.6); this.revG = c.createGain(); this.revG.gain.value = 0.35;
    this.rev.connect(this.revG); this.revG.connect(this.master);
    this.bus.connect(this.rev);
    const n = c.sampleRate * 2, buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    this.noise = buf;
    const loop = (f, type, q, g0 = 0) => { const s = c.createBufferSource(); s.buffer = buf; s.loop = true; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = c.createGain(); g.gain.value = g0; s.connect(fl); fl.connect(g); g.connect(this.bus); s.start(0, Math.random()); return { f: fl, g }; };
    this.room = loop(70, 'lowpass', 0.5, 0.12);                        // the weight of the earth
    this.city = loop(300, 'bandpass', 0.4, 0.0);                       // the town at night, up top
    this.hiss = loop(2400, 'bandpass', 0.6, 0);                        // a burst main
    this.rush = loop(500, 'lowpass', 0.6, 0);                          // water pouring
    // the drill: a motor and its scream
    const o1 = c.createOscillator(), o2 = c.createOscillator(); o1.type = 'sawtooth'; o2.type = 'square'; o1.frequency.value = 95; o2.frequency.value = 143;
    this.drillG = c.createGain(); this.drillG.gain.value = 0; const df = c.createBiquadFilter(); df.type = 'lowpass'; df.frequency.value = 1800;
    o1.connect(df); o2.connect(df); df.connect(this.drillG); this.drillG.connect(this.bus); o1.start(); o2.start();
    this.drillO = [o1, o2]; this.drillN = loop(1400, 'bandpass', 1.2, 0);
    // pumps
    const p = c.createOscillator(); p.type = 'triangle'; p.frequency.value = 58; this.pumpG = c.createGain(); this.pumpG.gain.value = 0; p.connect(this.pumpG); this.pumpG.connect(this.bus); p.start();
    this.pumpO = p;
  }
  _impulse(sec) {
    const c = this.ctx, n = Math.floor(c.sampleRate * sec), b = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let lp = 0; for (let i = 0; i < n; i++) { const t = i / n; lp += (Math.random() * 2 - 1 - lp) * 0.4; d[i] = lp * Math.pow(1 - t, 3) * (i < 300 ? i / 300 : 1); } }
    return b;
  }
  setMuted(m) { this.muted = m; if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.85, this.ctx.currentTime, 0.05); }
  _blip(f0, f1, dur, gain, type = 'sine', delay = 0, dest = null) {
    const c = this.ctx, t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest || this.bus); o.start(t); o.stop(t + dur + 0.05);
  }
  _burst(freq, q, dur, gain, type = 'bandpass', delay = 0, attack = 0.008) {
    const c = this.ctx, t = c.currentTime + delay, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.bus); s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
  }
  // one stroke of the pick into material id (see env.js MAT)
  pick(mat, amt = 1) {
    if (!this.ctx) return;
    const r = 0.9 + Math.random() * 0.2, a = 0.4 + 0.6 * Math.min(1, amt);
    if (mat === 1 || mat === 7 || mat === 9) { this._burst(260 * r, 0.8, 0.18, 0.35 * a, 'lowpass'); this._blip(120 * r, 60, 0.12, 0.2 * a); }
    else if (mat === 2) { this._burst(180 * r, 1.2, 0.22, 0.3 * a, 'lowpass'); this._blip(160 * r, 70, 0.16, 0.16 * a); }
    else if (mat === 3) { this._burst(2600 * r, 0.6, 0.28, 0.22 * a); this._burst(400, 0.6, 0.2, 0.2 * a, 'lowpass'); }
    else if (mat === 5) { this._blip(1300 * r, 900, 0.08, 0.12 * a, 'triangle'); this._burst(700 * r, 1.4, 0.14, 0.3 * a); }
    else if (mat === 8) { this._blip(420 * r, 410, 0.6, 0.18, 'triangle'); this._blip(1020 * r, 1000, 0.4, 0.08); }
    else { this._burst(500, 1, 0.15, 0.25 * a, 'lowpass'); }
  }
  clink() { if (this.ctx) { this._blip(2300, 2200, 0.25, 0.12, 'triangle'); this._blip(3450, 3300, 0.18, 0.05); } }
  swing() { if (this.ctx) this._burst(900, 0.5, 0.12, 0.05, 'bandpass', 0, 0.05); }
  drill(on, mat = 4, quiet = false) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, k = quiet ? 0.45 : 1;
    this.drillG.gain.setTargetAtTime(on ? 0.11 * k : 0, t, on ? 0.03 : 0.08);
    this.drillN.g.gain.setTargetAtTime(on ? 0.3 * k : 0, t, 0.04);
    if (on) { const f = mat === 6 ? 2400 : mat === 4 ? 1700 : 900; this.drillN.f.frequency.setTargetAtTime(f * (0.95 + Math.random() * 0.1), t, 0.05); this.drillO[0].frequency.setTargetAtTime(95 + Math.random() * 12, t, 0.05); }
  }
  knock() { if (this.ctx) { this._blip(240, 120, 0.12, 0.3, 'triangle'); this._burst(400, 1.5, 0.1, 0.2); this._blip(240, 120, 0.1, 0.2, 'triangle', 0.13); } }
  clunk() { if (this.ctx) { this._blip(90, 50, 0.25, 0.35); this._burst(300, 1, 0.2, 0.2, 'lowpass'); } }
  creak(g = 1) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime, o = c.createOscillator(), gg = c.createGain(), f = c.createBiquadFilter();
    o.type = 'sawtooth'; const f0 = 70 + Math.random() * 60; o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f0 * (0.7 + Math.random() * 0.6), t + 0.9);
    f.type = 'bandpass'; f.frequency.value = 500 + Math.random() * 400; f.Q.value = 6;
    gg.gain.setValueAtTime(0.0001, t); gg.gain.exponentialRampToValueAtTime(0.12 * g, t + 0.25); gg.gain.exponentialRampToValueAtTime(0.0001, t + 1.0);
    o.connect(f); f.connect(gg); gg.connect(this.bus); o.start(t); o.stop(t + 1.1);
    this._burst(3000, 0.5, 0.6, 0.03 * g, 'highpass', 0.2, 0.2);
  }
  collapse(g = 1) { if (this.ctx) { this._burst(90, 0.7, 2.2, 0.9 * g, 'lowpass', 0, 0.02); this._burst(300, 0.5, 1.4, 0.4 * g, 'lowpass', 0.05); this._blip(55, 30, 1.5, 0.5 * g); for (let i = 0; i < 6; i++) this._burst(800 + Math.random() * 1500, 1, 0.12, 0.12 * g, 'bandpass', 0.2 + Math.random() * 1.2); } }
  step(g, dog = false) { if (this.ctx && g > 0.003) { if (dog) { this._burst(160, 1, 0.05, g * 0.7, 'lowpass'); this._burst(160, 1, 0.05, g * 0.5, 'lowpass', 0.09); } else { this._burst(110, 0.9, 0.14, g, 'lowpass'); this._blip(70, 45, 0.1, g * 0.6); } } }
  bark() { if (this.ctx) { for (let i = 0; i < 2; i++) { this._blip(520, 260, 0.12, 0.12, 'sawtooth', i * 0.22); this._burst(900, 2, 0.1, 0.1, 'bandpass', i * 0.22); } } }
  whistle() { if (!this.ctx) return; const c = this.ctx, t = c.currentTime, o = c.createOscillator(), l = c.createOscillator(), lg = c.createGain(), g = c.createGain(); o.type = 'sine'; o.frequency.value = 2900; l.frequency.value = 28; lg.gain.value = 240; l.connect(lg); lg.connect(o.frequency); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.2, t + 0.05); g.gain.setValueAtTime(0.2, t + 0.5); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6); g.gain.setValueAtTime(0.0001, t + 0.7); g.gain.exponentialRampToValueAtTime(0.2, t + 0.75); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6); o.connect(g); g.connect(this.master); o.start(t); l.start(t); o.stop(t + 1.7); l.stop(t + 1.7); }
  heart(g) { if (this.ctx && g > 0.01) { this._blip(60, 40, 0.12, 0.35 * g, 'sine', 0, this.master); this._blip(55, 38, 0.12, 0.25 * g, 'sine', 0.2, this.master); } }
  burst() { if (this.ctx) { this._blip(300, 120, 0.4, 0.3, 'triangle'); this._burst(1800, 0.5, 1.0, 0.5); } }
  splash() { if (this.ctx) { this._burst(1200, 0.5, 0.5, 0.25); this._blip(500, 180, 0.25, 0.1); } }
  bubble() { if (this.ctx) this._blip(300 + Math.random() * 300, 900, 0.08, 0.06); }
  gasp() { if (this.ctx) { this._burst(1500, 0.8, 0.5, 0.2, 'bandpass', 0, 0.05); } }
  coin() { if (this.ctx) { [1568, 2093, 2637].forEach((f, i) => this._blip(f, f, 0.3, 0.08, 'triangle', i * 0.06)); } }
  till() { if (this.ctx) { this._blip(2637, 2637, 0.9, 0.12, 'sine'); this._blip(3520, 3520, 0.6, 0.06, 'sine', 0.02); this._burst(4000, 1, 0.08, 0.1, 'highpass'); } }
  vault() { if (this.ctx) { this._blip(110, 70, 1.6, 0.4, 'triangle'); this._blip(165, 160, 1.4, 0.15); [523, 659, 784].forEach((f, i) => this._blip(f, f, 1.0, 0.06, 'sine', 0.3 + i * 0.1)); } }
  ui() { if (this.ctx) this._blip(880, 1100, 0.06, 0.05, 'triangle', 0, this.master); }
  deny() { if (this.ctx) { this._blip(200, 150, 0.15, 0.12, 'square', 0, this.master); } }
  win() { if (this.ctx) [392, 523, 659, 784, 1047].forEach((f, i) => { this._blip(f, f, 0.6, 0.09, 'triangle', i * 0.12, this.master); }); }
  lose() { if (this.ctx) [392, 370, 330, 247].forEach((f, i) => this._blip(f, f * 0.98, 0.7, 0.1, 'sawtooth', i * 0.22, this.master)); }
  // continuous state: { under 0..1 (how far below ground), hiss 0..1, rush 0..1, pumps n, underwater }
  update(dt, s) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.room.g.gain.setTargetAtTime(0.05 + 0.25 * s.under, t, 0.3);
    this.city.g.gain.setTargetAtTime(0.02 * (1 - s.under) + 0.004, t, 0.3);
    this.hiss.g.gain.setTargetAtTime(0.25 * s.hiss, t, 0.2);
    this.rush.g.gain.setTargetAtTime(0.4 * s.rush, t, 0.2);
    this.pumpG.gain.setTargetAtTime(Math.min(0.12, 0.05 * s.pumps), t, 0.2);
    this.pumpO.frequency.setTargetAtTime(58 + 3 * Math.sin(t * 9), t, 0.05);
    this.revG.gain.setTargetAtTime(0.15 + 0.35 * s.under, t, 0.3);
    if (s.under > 0.5) { this.dripT -= dt; if (this.dripT <= 0) { this.dripT = 1 + Math.random() * 5; const f = 900 + Math.random() * 900; this._blip(f, f * 1.9, 0.05, 0.03 + Math.random() * 0.03); } }
    if (s.underwater && Math.random() < dt * 3) this.bubble();
    // the heart, faster as a watchman's suspicion grows
    if (s.tension > 0.05) { this.beatT -= dt * (0.9 + s.tension * 1.6); if (this.beatT <= 0) { this.beatT = 1; this.heart(Math.min(1, s.tension * 1.4)); } }
  }
}
