// Pour: sound, all synthesised. A pour is band-passed noise whose pitch climbs as the glass fills (the
// air column above the liquid shortens), with bubbles: short sine chirps that sweep upwards. A tipped
// glass glugs. Glass rings with a few inharmonic partials when it is set down.

export class Sound {
  constructor() { this.muted = false; this.ctx = null; this.bubbleT = 0; this.glugT = 0; this.slow = false; this.dripT = []; }
  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = this.ctx = new AC();
    this.out = c.createGain(); this.out.gain.value = this.muted ? 0 : 0.8;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 5;
    this.out.connect(comp).connect(c.destination);
    // a little room
    const len = c.sampleRate * 1.1, ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
    this.verb = c.createConvolver(); this.verb.buffer = ir;
    const wet = c.createGain(); wet.gain.value = 0.16; this.verb.connect(wet).connect(this.out);
    const nb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), nd = nb.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    const noise = c.createBufferSource(); noise.buffer = nb; noise.loop = true; noise.start();
    // the stream: body and hiss
    this.body = c.createBiquadFilter(); this.body.type = 'bandpass'; this.body.Q.value = 1.6; this.body.frequency.value = 700;
    this.bodyG = c.createGain(); this.bodyG.gain.value = 0;
    this.hiss = c.createBiquadFilter(); this.hiss.type = 'highpass'; this.hiss.frequency.value = 3200;
    this.hissG = c.createGain(); this.hissG.gain.value = 0;
    noise.connect(this.body).connect(this.bodyG).connect(this.out); this.bodyG.connect(this.verb);
    noise.connect(this.hiss).connect(this.hissG).connect(this.out);
  }
  setMuted(m) { this.muted = m; if (this.ctx) this.out.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.05); }
  setSlow(s) { this.slow = s; }
  // a bubble: a sine that chirps upward and dies
  bubble(f, gain = 0.1, dur = 0.07, when = 0) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime + when, o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 1.9, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    o.connect(g).connect(this.out); g.connect(this.verb); o.start(t); o.stop(t + dur + 0.02);
  }
  drip() { if (!this.ctx) return; const k = this.slow ? 2.5 : 1; [0.16, 0.42, 0.95].forEach((d, i) => this.bubble(1250 - i * 130 + Math.random() * 200, 0.09 - i * 0.02, 0.05, d * k)); }
  ring(f0, gain, decay) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime;
    [[1, 1], [2.32, 0.55], [4.25, 0.3], [6.63, 0.14]].forEach(([m, a], i) => {
      const o = c.createOscillator(), g = c.createGain();
      o.frequency.value = f0 * m * (1 + (Math.random() - 0.5) * 0.004);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain * a, t + 0.002); g.gain.exponentialRampToValueAtTime(0.0004, t + decay / (1 + i * 0.7));
      o.connect(g).connect(this.out); g.connect(this.verb); o.start(t); o.stop(t + decay + 0.05);
    });
  }
  clink(v) {
    if (!this.ctx) return;
    const full = Math.min(1, v.fill || 0);
    this.ring(2600 * 11 / (v.radius + 2) * (1 - full * 0.35), 0.11, 0.5 - full * 0.25);       // a full glass rings lower and shorter
    this.thud(0.16);
  }
  lift(v) { if (this.ctx) this.ring(3400 * 11 / (v.radius + 2), 0.025, 0.25); }
  thud(gain) {
    const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(55, t + 0.09);
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.13);
    o.connect(g).connect(this.out); o.start(t); o.stop(t + 0.15);
  }
  chime() { if (!this.ctx) return; [0, 0.13, 0.26].forEach((d, i) => setTimeout(() => this.ring([1568, 1976, 2349][i], 0.07, 1.3), d * 1000)); }
  drainAll() { if (!this.ctx) return; for (let i = 0; i < 7; i++) this.bubble(300 + i * 60 + Math.random() * 80, 0.09, 0.11, i * 0.09 + Math.random() * 0.03); }
  // every frame: rate 0..1.5 of the stream, fill 0..1 of what it falls into, tip 0..1 of a tipped glass
  update(dt, s) {
    const c = this.ctx; if (!c || c.state !== 'running') return;
    const t = c.currentTime, sl = s.slow ? 0.55 : 1;
    const thin = 1 - s.visc * 0.75, flow = Math.max(s.rate, s.tip * 0.8);
    const fill = s.rate > 0 ? s.fill : 1 - s.tipFill;
    this.bodyG.gain.setTargetAtTime(Math.min(0.5, flow * 0.34 * thin), t, 0.06);
    this.body.frequency.setTargetAtTime((420 + 1500 * Math.min(1, fill) ** 1.4) * sl, t, 0.1);
    this.hissG.gain.setTargetAtTime(Math.min(0.12, flow * 0.05 * thin + s.splash * 0.1), t, 0.06);
    // bubbles in the stream's landing
    this.bubbleT -= dt * (flow * 26 * thin + s.splash * 10 + s.visc * s.rate * 2);
    if (this.bubbleT < 0) { this.bubbleT = 0.4 + Math.random(); this.bubble((380 + 900 * Math.min(1, fill) + Math.random() * 500) * sl, 0.035 + Math.random() * 0.05, 0.035 + Math.random() * 0.05); }
    // the glug of a tipped glass: air getting back in
    if (s.tip > 0.05) {
      this.glugT -= dt * (2.5 + s.tip * 5) * sl;
      if (this.glugT < 0) { this.glugT = 0.8 + Math.random() * 0.5; this.bubble((120 + 240 * (1 - s.tipFill) + Math.random() * 40) * sl, 0.2 * s.tip, 0.13); }
    }
  }
}
