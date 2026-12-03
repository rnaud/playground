// Erosion: sound, all synthesised from noise. Rain on the land, water running, rock being moved.
export class Sound {
  constructor() { this.ctx = null; this.muted = false; this.ready = false; }

  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.gain.value = this.muted ? 0 : 0.8;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 4;
    this.master.connect(comp); comp.connect(ctx.destination);

    const len = ctx.sampleRate * 4;
    const white = ctx.createBuffer(1, len, ctx.sampleRate), brown = ctx.createBuffer(1, len, ctx.sampleRate);
    const w = white.getChannelData(0), b = brown.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { w[i] = Math.random() * 2 - 1; last = (last + 0.02 * w[i]) / 1.02; b[i] = last * 3.5; }
    for (let i = 0; i < 2000; i++) { const t = i / 2000; b[len - 2000 + i] = b[len - 2000 + i] * (1 - t) + b[i] * t; }
    const loop = (buf, rate = 1) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate; s.start(); return s; };
    const chain = (src, ...nodes) => { let n = src; for (const x of nodes) { n.connect(x); n = x; } n.connect(this.master); return n; };
    const filt = (type, f, q = 0.7) => { const x = ctx.createBiquadFilter(); x.type = type; x.frequency.value = f; x.Q.value = q; return x; };
    const gain = (v = 0) => { const g = ctx.createGain(); g.gain.value = v; return g; };

    // rain: a high hiss and a softer patter underneath
    this.rainG = gain(); chain(loop(white, 1.3), filt('highpass', 4800, 0.4), this.rainG);
    this.patterG = gain(); chain(loop(white, 0.6), filt('bandpass', 1500, 0.6), this.patterG);
    // water: a brook's chatter and a river's low body
    this.brookF = filt('bandpass', 1100, 1.4); this.brookG = gain(); chain(loop(white, 0.85), this.brookF, this.brookG);
    this.riverF = filt('lowpass', 380, 0.6); this.riverG = gain(); chain(loop(brown, 1.1), this.riverF, this.riverG);
    // rock: a rumble while sculpting
    this.rumbleG = gain(); chain(loop(brown, 0.45), filt('lowpass', 110, 1.2), this.rumbleG);
    this.gritG = gain(); chain(loop(white, 0.35), filt('bandpass', 320, 2.5), this.gritG);
    // air: so silence is never dead
    this.airG = gain(0.012); chain(loop(brown, 0.8), filt('bandpass', 500, 0.3), this.airG);
    this.ready = true;
  }

  setMuted(m) { this.muted = m; if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.05); }

  // all 0..1: rain falling, water running near the camera, rock being pushed about
  update(time, rain, flow, sculpt) {
    if (!this.ready) return;
    const t = this.ctx.currentTime, set = (p, v, k = 0.15) => p.setTargetAtTime(v, t, k);
    set(this.rainG.gain, 0.11 * rain);
    set(this.patterG.gain, 0.07 * rain * (0.85 + 0.15 * Math.sin(time * 2.3)));
    const burble = 0.8 + 0.2 * Math.sin(time * 3.1) * Math.sin(time * 1.7 + 1);
    set(this.brookG.gain, 0.16 * Math.sqrt(flow) * burble);
    set(this.brookF.frequency, 800 + 700 * flow + 120 * Math.sin(time * 0.9));
    set(this.riverG.gain, 0.55 * flow);
    set(this.riverF.frequency, 260 + 320 * flow);
    set(this.rumbleG.gain, 0.9 * sculpt, 0.08);
    set(this.gritG.gain, 0.1 * sculpt * (0.7 + 0.3 * Math.sin(time * 17)), 0.05);
  }
}
