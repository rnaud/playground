// Firebreak: sound, all synthesised. A roar and crackle that follow how much fire is near the camera,
// wind in proportion to the gale, the dozer's diesel and the bomber's props when they are near, and the
// radio: a squelch for every order, a two-tone for forecast warnings, a bell when a house goes.
export class Sound {
  constructor() { this.muted = false; this.ctx = null; this.crackDebt = 0; }
  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    const ctx = this.ctx = new C(), sr = ctx.sampleRate;
    const master = this.master = ctx.createGain(); master.gain.value = this.muted ? 0 : 0.8;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 4;
    master.connect(comp).connect(ctx.destination);
    const white = this.white = ctx.createBuffer(1, sr * 2, sr), brown = ctx.createBuffer(1, sr * 3, sr);
    const w = white.getChannelData(0), b = brown.getChannelData(0); let last = 0;
    for (let i = 0; i < w.length; i++) w[i] = Math.random() * 2 - 1;
    for (let i = 0; i < b.length; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; b[i] = last * 3.5; }
    const loop = (buf, rate = 1) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate; s.start(); return s; };
    const chain = (src, type, f, q) => { const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = ctx.createGain(); g.gain.value = 0; src.connect(fl).connect(g).connect(master); return { fl, g }; };
    this.roar = chain(loop(brown), 'lowpass', 240, 0.5);
    this.rush = chain(loop(white, 0.6), 'bandpass', 700, 0.6);
    this.wind = chain(loop(white, 0.8), 'bandpass', 380, 0.9);
    // diesel: a pulsed sawtooth
    const eng = ctx.createOscillator(); eng.type = 'sawtooth'; eng.frequency.value = 42;
    const engF = ctx.createBiquadFilter(); engF.type = 'lowpass'; engF.frequency.value = 300;
    const engG = ctx.createGain(); engG.gain.value = 0;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 11; const lfoG = ctx.createGain(); lfoG.gain.value = 0.3;
    eng.connect(engF).connect(engG).connect(master); lfo.connect(lfoG).connect(engG.gain); eng.start(); lfo.start();
    this.engine = { o: eng, g: engG };
    // props: two detuned buzzes
    const pg = ctx.createGain(); pg.gain.value = 0; const pf = ctx.createBiquadFilter(); pf.type = 'lowpass'; pf.frequency.value = 600;
    const p1 = ctx.createOscillator(), p2 = ctx.createOscillator(); p1.type = p2.type = 'sawtooth'; p1.frequency.value = 88; p2.frequency.value = 91.5;
    p1.connect(pf); p2.connect(pf); pf.connect(pg).connect(master); p1.start(); p2.start();
    this.props = { g: pg, a: p1, b: p2 };
  }
  setMuted(m) { this.muted = m; if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.05); }

  // fire: 0..1 near the ear; wind 0..1; dozer and plane: 0..1 loudness
  update(fire, wind, dozer, plane, planeDoppler = 1) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.roar.g.gain.setTargetAtTime(fire * 0.9, t, 0.3);
    this.rush.g.gain.setTargetAtTime(fire * 0.25, t, 0.3);
    this.wind.g.gain.setTargetAtTime(0.03 + wind * 0.18, t, 0.5);
    this.wind.fl.frequency.setTargetAtTime(300 + wind * 500, t, 0.5);
    this.engine.g.gain.setTargetAtTime(dozer * 0.16, t, 0.2);
    this.engine.o.frequency.setTargetAtTime(38 + dozer * 14, t, 0.3);
    this.props.g.gain.setTargetAtTime(plane * 0.13, t, 0.2);
    this.props.a.frequency.setTargetAtTime(88 * planeDoppler, t, 0.1); this.props.b.frequency.setTargetAtTime(91.5 * planeDoppler, t, 0.1);
    // crackle
    this.crackDebt += fire * fire * 0.9 + fire * 0.25;
    while (this.crackDebt > 1) { this.crackDebt -= 1; this.pop(0.08 + Math.random() * 0.25 * fire); }
  }
  pop(gain) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime + Math.random() * 0.05;
    const s = ctx.createBufferSource(); s.buffer = this.white; s.playbackRate.value = 0.6 + Math.random();
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900 + Math.random() * Math.random() * 4500; f.Q.value = 1 + Math.random() * 2;
    const g = ctx.createGain(); const d = 0.004 + Math.random() * Math.random() * 0.03;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.001); g.gain.exponentialRampToValueAtTime(0.0002, t + d);
    s.connect(f).connect(g).connect(this.master); s.start(t, Math.random() * 1.5, d + 0.02);
  }
  tone(freq, dur, type = 'sine', gain = 0.2, when = 0, slide = 0) {
    if (!this.ctx) return; const ctx = this.ctx, t = ctx.currentTime + when;
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  }
  noise(dur, f0, f1, gain = 0.3, when = 0, q = 0.8) {
    if (!this.ctx) return; const ctx = this.ctx, t = ctx.currentTime + when;
    const s = ctx.createBufferSource(); s.buffer = this.white; s.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    s.connect(f).connect(g).connect(this.master); s.start(t); s.stop(t + dur + 0.05);
  }
  // the radio: squelch, a chirp
  radio(pitch = 1) { this.noise(0.12, 2500, 1800, 0.12, 0, 0.6); this.tone(1240 * pitch, 0.07, 'square', 0.05, 0.1); this.tone(1650 * pitch, 0.07, 'square', 0.05, 0.18); }
  click() { this.tone(900, 0.04, 'triangle', 0.08); }
  deny() { this.tone(220, 0.16, 'square', 0.07); this.tone(180, 0.2, 'square', 0.07, 0.12); }
  warn() { for (let k = 0; k < 2; k++) { this.tone(880, 0.22, 'triangle', 0.14, k * 0.5); this.tone(660, 0.22, 'triangle', 0.14, k * 0.5 + 0.24); } }
  bell() { for (let k = 0; k < 3; k++) { this.tone(1046, 0.6, 'sine', 0.18, k * 0.22); this.tone(1568, 0.4, 'sine', 0.06, k * 0.22); } this.tone(70, 0.8, 'sine', 0.35, 0, 0.6); }
  whoosh() { this.noise(2.2, 300, 2400, 0.4, 0, 0.5); this.noise(2.5, 5000, 1200, 0.18, 0.2, 0.4); }
  ignite() { this.noise(0.6, 400, 1200, 0.25); for (let i = 0; i < 6; i++) this.pop(0.2); }
  win() { [523, 659, 784, 1046].forEach((f, k) => this.tone(f, 0.5, 'triangle', 0.16, k * 0.16)); }
  lose() { [392, 349, 311, 261].forEach((f, k) => this.tone(f, 0.7, 'sawtooth', 0.07, k * 0.28)); this.tone(60, 1.6, 'sine', 0.4, 0, 0.7); }
}
