// Additive model of a tuned aluminium rod struck by a clapper, plus the tube's
// body hum and the click of the strike. Everything is synthesised; no samples.

export class ChimeSynth {
  constructor(ctx) {
    const C = this.ctx = ctx || new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });

    this.bus = C.createGain();
    this.dry = C.createGain();
    this.dry.gain.value = 0.8;
    this.wet = C.createGain();
    this.wet.gain.value = 0.5;
    this.verb = C.createConvolver();
    this.verb.buffer = this.makeImpulse(5.5);

    const comp = C.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 14;
    comp.ratio.value = 3;
    comp.attack.value = 0.004;
    comp.release.value = 0.35;

    this.master = C.createGain();
    this.master.gain.value = 0.75;

    this.bus.connect(this.dry);
    this.bus.connect(this.verb);
    this.verb.connect(this.wet);
    this.dry.connect(comp);
    this.wet.connect(comp);
    comp.connect(this.master);
    this.master.connect(C.destination);

    this.analyser = C.createAnalyser();
    this.analyser.fftSize = 4096;
    this.analyser.smoothingTimeConstant = 0.82;
    this.master.connect(this.analyser);
    this.spectrum = new Uint8Array(this.analyser.frequencyBinCount);

    const n = Math.floor(C.sampleRate * 0.1);
    this.noise = C.createBuffer(1, n, C.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  }

  // Stereo noise tail that darkens as it decays: an airy garden, not a hall.
  makeImpulse(seconds) {
    const C = this.ctx;
    const sr = C.sampleRate;
    const n = Math.floor(sr * seconds);
    const buf = C.createBuffer(2, n, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        const dark = Math.min(1, t / seconds);
        lp += (Math.random() * 2 - 1 - lp) * (0.9 - dark * 0.78);
        const fadeIn = t < 0.015 ? t / 0.015 : 1;
        d[i] = lp * Math.exp(-t * 1.2) * fadeIn;
      }
    }
    return buf;
  }

  setVolume(v) {
    this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
  }

  frequencyHz(bin) {
    return bin * this.ctx.sampleRate / this.analyser.fftSize;
  }

  readSpectrum() {
    this.analyser.getByteFrequencyData(this.spectrum);
    return this.spectrum;
  }

  strike(chime, index, velocity, pan = 0, when = null) {
    const C = this.ctx;
    const t = (when ?? C.currentTime) + 0.004;
    const f = chime.rods[index];
    const v = Math.max(0.02, Math.min(1, velocity));

    const out = C.createGain();
    // Short low rods radiate less: in the recordings the lowest rods sit 5-10 dB down.
    out.gain.value = 0.17 * v * Math.min(1.15, Math.pow(f / 700, 0.75));
    let tail = out;
    if (C.createStereoPanner) {
      const p = C.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      out.connect(p);
      tail = p;
    }
    tail.connect(this.bus);

    // Lower rods sustain longer; harder hits bring out the upper partials.
    const T = Math.min(14, Math.max(4.5, 9.5 * Math.sqrt(600 / f))) * chime.sustain;
    const b = Math.pow(v, 0.8);
    const partials = [
      [1, 1, T],
      [1 + (0.5 + Math.random() * 0.9) / f, 0.32, T * 0.9], // near-doublet: slow shimmer
      [2.785, chime.p2 * b, T * 0.42],
      [2.785 + 1.3 / f, chime.p2 * b * 0.25, T * 0.38],
      [5.45, 0.09 * b * b, T * 0.17],
      [8.97, 0.035 * b * b, T * 0.08],
    ];
    if (f < 450) partials.push([6.22, 0.05 * b, T * 0.15]);

    let end = t;
    for (const [ratio, amp, dur] of partials) {
      const fr = f * ratio;
      if (fr > C.sampleRate * 0.45 || amp < 0.002) continue;
      const o = C.createOscillator();
      o.frequency.value = fr * (1 + (Math.random() - 0.5) * 0.0005);
      const g = C.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(amp, t + 0.0015);
      g.gain.setTargetAtTime(0, t + 0.0015, dur / 6.9);
      o.connect(g);
      g.connect(out);
      o.start(t);
      o.stop(t + dur * 1.05);
      end = Math.max(end, t + dur * 1.05);
    }

    // The clapper's tick.
    const ns = C.createBufferSource();
    ns.buffer = this.noise;
    const bp = C.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 2800 + Math.random() * 3200;
    bp.Q.value = 1.4;
    const ng = C.createGain();
    ng.gain.setValueAtTime(0.3 * v * v, t);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.022);
    ns.connect(bp);
    bp.connect(ng);
    ng.connect(out);
    ns.start(t);
    ns.stop(t + 0.05);

    // Body hum of the tube.
    if (chime.humGain > 0) {
      const hf = chime.hum[Math.floor(Math.random() * chime.hum.length)];
      const o = C.createOscillator();
      o.frequency.value = hf;
      const g = C.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(chime.humGain * 5 * v / Math.min(1.15, Math.pow(f / 700, 0.75)), t + 0.012);
      g.gain.setTargetAtTime(0, t + 0.012, 0.32);
      o.connect(g);
      g.connect(out);
      o.start(t);
      o.stop(t + 2.6);
    }

    if (C instanceof OfflineAudioContext) return;
    setTimeout(() => {
      out.disconnect();
      if (tail !== out) tail.disconnect();
    }, (end - t + 0.6) * 1000);
  }
}
