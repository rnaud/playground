// Tidewater: sound, all synthesised. Wind, wash, rain, bells and thunder; nothing is loaded.
export class Sound {
  constructor() { this.ctx = null; this.muted = false; this.ready = false; }

  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.gain.value = this.muted ? 0 : 0.9;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
    this.master.connect(comp); comp.connect(ctx.destination);

    const len = ctx.sampleRate * 4;
    const white = ctx.createBuffer(1, len, ctx.sampleRate), brown = ctx.createBuffer(1, len, ctx.sampleRate);
    const w = white.getChannelData(0), b = brown.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { w[i] = Math.random() * 2 - 1; last = (last + 0.02 * w[i]) / 1.02; b[i] = last * 3.5; }
    // make the brown loop seamless
    for (let i = 0; i < 2000; i++) { const t = i / 2000; b[len - 2000 + i] = b[len - 2000 + i] * (1 - t) + b[i] * t; }
    this.white = white; this.brown = brown;
    const loop = (buf, rate = 1) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate; s.start(); return s; };
    const chain = (src, ...nodes) => { let n = src; for (const x of nodes) { n.connect(x); n = x; } n.connect(this.master); return n; };
    const filt = (type, f, q = 0.7) => { const x = ctx.createBiquadFilter(); x.type = type; x.frequency.value = f; x.Q.value = q; return x; };
    const gain = (v = 0) => { const g = ctx.createGain(); g.gain.value = v; return g; };

    // wind: a broad rush and a narrow howl
    this.windF = filt('bandpass', 420, 0.6); this.windG = gain();
    chain(loop(white), this.windF, this.windG);
    this.howlF = filt('bandpass', 620, 9); this.howlG = gain();
    chain(loop(white, 0.9), this.howlF, this.howlG);
    this.howl2F = filt('bandpass', 940, 14); this.howl2G = gain();
    chain(loop(white, 1.1), this.howl2F, this.howl2G);
    // sea: a low wash that breathes
    this.seaF = filt('lowpass', 420, 0.5); this.seaG = gain();
    chain(loop(brown), this.seaF, this.seaG);
    this.hissF = filt('bandpass', 2400, 0.5); this.hissG = gain();
    chain(loop(white, 0.8), this.hissF, this.hissG);
    // rain
    this.rainG = gain();
    chain(loop(white, 1.3), filt('highpass', 5200, 0.4), this.rainG);
    // hull: water along the planks
    this.hullF = filt('bandpass', 900, 1.1); this.hullG = gain();
    chain(loop(white, 0.7), this.hullF, this.hullG);
    this.ready = true;
  }

  setMuted(m) { this.muted = m; if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.05); }

  update(time, storm, wn, speed, slam) {
    if (!this.ready) return;
    const t = this.ctx.currentTime, set = (p, v) => p.setTargetAtTime(v, t, 0.12);
    const gust = 0.5 + 0.5 * Math.sin(time * 0.37) * Math.sin(time * 0.13 + 1.3) + 0.25 * Math.sin(time * 1.1);
    set(this.windG.gain, 0.02 + (0.05 + 0.3 * wn) * (0.75 + 0.35 * gust));
    set(this.windF.frequency, 300 + 500 * wn + 160 * gust);
    set(this.howlG.gain, Math.pow(storm, 2.2) * 0.42 * (0.5 + 0.6 * gust));
    set(this.howlF.frequency, 520 + 240 * gust + 120 * Math.sin(time * 0.71));
    set(this.howl2G.gain, Math.pow(storm, 3) * 0.2 * (0.4 + 0.6 * Math.max(0, Math.sin(time * 0.23))));
    set(this.howl2F.frequency, 860 + 300 * Math.sin(time * 0.5 + gust));
    const swell = 0.6 + 0.4 * Math.sin(time * (0.55 + storm * 0.3));
    set(this.seaG.gain, (0.16 + 0.5 * storm) * swell);
    set(this.seaF.frequency, 300 + 500 * storm);
    set(this.hissG.gain, (0.012 + 0.07 * storm) * (1.1 - swell) + slam * 0.12);
    set(this.rainG.gain, Math.max(0, storm - 0.45) * 0.2);
    set(this.hullG.gain, Math.min(0.11, speed * 0.008) + slam * 0.1);
    set(this.hullF.frequency, 600 + speed * 70);
  }

  // an inharmonic struck bell
  bell(pitch = 1, vol = 0.5, long = 1) {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime, f0 = 392 * pitch;
    const out = ctx.createGain(); out.gain.value = vol; out.connect(this.master);
    for (const [r, a, d] of [[0.5, 0.35, 3.2], [1, 1, 2.6], [1.19, 0.5, 2.0], [1.5, 0.35, 1.7], [2.0, 0.6, 1.5], [2.51, 0.3, 1.1], [2.66, 0.25, 0.9], [3.01, 0.2, 0.7], [4.1, 0.14, 0.45]]) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = f0 * r * (1 + (Math.random() - 0.5) * 0.002);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a * 0.22, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + d * long);
      o.connect(g); g.connect(out); o.start(t); o.stop(t + d * long + 0.05);
    }
    // the clapper's knock
    const n = ctx.createBufferSource(), ng = ctx.createGain(), nf = ctx.createBiquadFilter();
    n.buffer = this.white; nf.type = 'bandpass'; nf.frequency.value = 2600; nf.Q.value = 1.5;
    ng.gain.setValueAtTime(0.5, t); ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    n.connect(nf); nf.connect(ng); ng.connect(out); n.start(t, Math.random() * 2, 0.08);
  }

  chime() { [1, 1.26, 1.5, 2].forEach((p, i) => setTimeout(() => this.bell(p, 0.4, 1.4), i * 240)); }

  thunder(delay = 0, close = 0.5) {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime + delay, dur = 4.5 + Math.random() * 3;
    const n = ctx.createBufferSource(); n.buffer = this.brown; n.loop = true; n.playbackRate.value = 0.6 + Math.random() * 0.3;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 0.4;
    f.frequency.setValueAtTime(300 + 1400 * close, t); f.frequency.exponentialRampToValueAtTime(70, t + dur);
    const g = ctx.createGain(), peak = 0.9 + 1.6 * close;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + 0.05);
    // rolling: a few swells on the way down
    let tt = t + 0.05, lvl = peak;
    for (let i = 0; i < 5; i++) { tt += dur / 7; lvl *= 0.45 + Math.random() * 0.45; g.gain.exponentialRampToValueAtTime(Math.max(0.001, lvl * (i % 2 ? 1.5 : 0.6)), tt); }
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    n.connect(f); f.connect(g); g.connect(this.master); n.start(t, Math.random() * 3); n.stop(t + dur + 0.1);
    if (close > 0.55) {                                    // the crack of a near strike
      const c = ctx.createBufferSource(), cg = ctx.createGain(), cf = ctx.createBiquadFilter();
      c.buffer = this.white; cf.type = 'highpass'; cf.frequency.value = 900;
      cg.gain.setValueAtTime(0.0001, t); cg.gain.exponentialRampToValueAtTime(0.5 * close, t + 0.01); cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
      c.connect(cf); cf.connect(cg); cg.connect(this.master); c.start(t, Math.random() * 2, 0.4);
    }
  }
}
