// Colossus: synthesised sound. Everything is WebAudio oscillators and filtered noise.
export class Sound {
  constructor() { this.ctx = null; this.muted = false; }

  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.gain.value = this.muted ? 0 : 0.9;
    const comp = ctx.createDynamicsCompressor();
    this.master.connect(comp); comp.connect(ctx.destination);
    // a long valley echo for the call and the footfalls
    this.echo = ctx.createDelay(1.5); this.echo.delayTime.value = 0.47;
    const fb = ctx.createGain(); fb.gain.value = 0.36;
    const ef = ctx.createBiquadFilter(); ef.type = 'lowpass'; ef.frequency.value = 900;
    this.echo.connect(ef); ef.connect(fb); fb.connect(this.echo); ef.connect(this.master);
    // noise
    const len = ctx.sampleRate * 3, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    let b0 = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b0 = 0.97 * b0 + 0.03 * w; d[i] = w * 0.5 + b0 * 4; }
    this.noiseBuf = buf;
    const loop = () => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.start(0, Math.random() * 2); return s; };
    // wind
    this.windF = ctx.createBiquadFilter(); this.windF.type = 'bandpass'; this.windF.frequency.value = 380; this.windF.Q.value = 0.5;
    this.windG = ctx.createGain(); this.windG.gain.value = 0.02;
    loop().connect(this.windF); this.windF.connect(this.windG); this.windG.connect(this.master);
    // breath
    this.breathF = ctx.createBiquadFilter(); this.breathF.type = 'bandpass'; this.breathF.frequency.value = 300; this.breathF.Q.value = 0.9;
    this.breathG = ctx.createGain(); this.breathG.gain.value = 0;
    loop().connect(this.breathF); this.breathF.connect(this.breathG); this.breathG.connect(this.master);
  }

  setMuted(m) { this.muted = m; if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.05); }

  burst(freq, q, dur, gain, pan, type = 'lowpass') {
    const ctx = this.ctx, t = ctx.currentTime;
    const s = ctx.createBufferSource(); s.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const p = ctx.createStereoPanner(); p.pan.value = pan;
    s.connect(f); f.connect(g); g.connect(p); p.connect(this.master);
    s.start(t, Math.random() * 2, dur + 0.05);
    return g;
  }

  thump(dist, pan, strength = 1) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const att = strength / (1 + (dist / 55) ** 2), near = 1 / (1 + (dist / 18) ** 2);
    if (att < 0.01) return;
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(68, t); o.frequency.exponentialRampToValueAtTime(27, t + 0.45);
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.95 * att, t + 0.014); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.15);
    const p = ctx.createStereoPanner(); p.pan.value = pan * 0.8;
    o.connect(g); g.connect(p); p.connect(this.master);
    const eg = ctx.createGain(); eg.gain.value = 0.25; g.connect(eg); eg.connect(this.echo);
    o.start(t); o.stop(t + 1.3);
    this.burst(140, 0.7, 0.5, 0.7 * att, pan);
    if (near > 0.05) this.burst(1100, 0.8, 0.28, 0.22 * near * strength, pan, 'bandpass');
  }

  step() { if (this.ctx) this.burst(1700, 1.2, 0.07, 0.035, 0, 'bandpass'); }
  land(v) { if (this.ctx) this.burst(300, 0.8, 0.22, Math.min(0.5, v * 0.02), 0); }

  rumble() {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const s = ctx.createBufferSource(); s.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(70, t); f.frequency.linearRampToValueAtTime(240, t + 1.3); f.frequency.linearRampToValueAtTime(90, t + 4.2);
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.75, t + 1.2); g.gain.setValueAtTime(0.75, t + 3.4); g.gain.linearRampToValueAtTime(0, t + 4.4);
    const lfo = ctx.createOscillator(); lfo.frequency.value = 4.4; const lg = ctx.createGain(); lg.gain.value = 0.35; lfo.connect(lg); lg.connect(g.gain);
    s.connect(f); f.connect(g); g.connect(this.master);
    s.loop = true; s.start(t); s.stop(t + 4.5); lfo.start(t); lfo.stop(t + 4.5);
  }

  call(dist = 30) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime, D = 5.2;
    const att = 1 / (1 + (dist / 160) ** 2);
    const out = ctx.createGain();
    out.gain.setValueAtTime(0, t); out.gain.linearRampToValueAtTime(0.42 * att, t + 0.7); out.gain.setValueAtTime(0.42 * att, t + D - 1.9); out.gain.linearRampToValueAtTime(0, t + D);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 2.5;
    lp.frequency.setValueAtTime(260, t); lp.frequency.linearRampToValueAtTime(1150, t + 1.6); lp.frequency.linearRampToValueAtTime(520, t + D);
    const form = ctx.createBiquadFilter(); form.type = 'peaking'; form.frequency.value = 640; form.Q.value = 3; form.gain.value = 9;
    const vib = ctx.createOscillator(); vib.frequency.value = 4.6; const vg = ctx.createGain(); vg.gain.value = 0; vg.gain.linearRampToValueAtTime(2.6, t + 2.5);
    vib.connect(vg); vib.start(t); vib.stop(t + D);
    for (const [mult, type, gain] of [[1, 'sawtooth', 0.5], [1.498, 'sawtooth', 0.25], [2.003, 'triangle', 0.32], [0.5, 'sine', 0.55]]) {
      const o = ctx.createOscillator(); o.type = type;
      const f = o.frequency;
      f.setValueAtTime(69 * mult, t); f.exponentialRampToValueAtTime(110 * mult, t + 1.3); f.setValueAtTime(110 * mult, t + 2.5);
      f.exponentialRampToValueAtTime(98 * mult, t + 3.3); f.exponentialRampToValueAtTime(62 * mult, t + D);
      vg.connect(f);
      const g = ctx.createGain(); g.gain.value = gain;
      o.connect(g); g.connect(lp); o.start(t); o.stop(t + D + 0.1);
    }
    lp.connect(form); form.connect(out); out.connect(this.master);
    const eg = ctx.createGain(); eg.gain.value = 0.6; out.connect(eg); eg.connect(this.echo);
    this.burst(500, 0.6, D, 0.05 * att, 0, 'bandpass');
  }

  chime(n = 0) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const base = [392, 440, 523.25, 587.33, 659.25][n % 5];
    [1, 2, 3.01, 4.2].forEach((m, i) => {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = base * m;
      const g = ctx.createGain(); g.gain.setValueAtTime(0, t + i * 0.05); g.gain.linearRampToValueAtTime(0.16 / (i + 1), t + i * 0.05 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.4 - i * 0.3);
      o.connect(g); g.connect(this.master); g.connect(this.echo); o.start(t); o.stop(t + 2.5);
    });
  }

  // per-frame: wind follows altitude, breath follows the beast's ribcage
  update(height, breath, distChest, speed) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, h = Math.min(1, Math.max(0, height) / 34);
    const gust = 0.75 + 0.25 * Math.sin(t * 0.7) + 0.15 * Math.sin(t * 1.9);
    this.windG.gain.setTargetAtTime((0.018 + 0.2 * h * h + 0.004 * speed) * gust, t, 0.2);
    this.windF.frequency.setTargetAtTime(330 + 750 * h + 120 * Math.sin(t * 0.4), t, 0.3);
    const s = Math.sin(breath), inh = Math.max(0, s), exh = Math.max(0, -s);
    const att = 1 / (1 + (distChest / 34) ** 2);
    this.breathG.gain.setTargetAtTime((0.1 * inh * inh + 0.22 * Math.pow(exh, 1.4)) * att, t, 0.08);
    this.breathF.frequency.setTargetAtTime(s > 0 ? 430 : 230, t, 0.25);
  }
}
