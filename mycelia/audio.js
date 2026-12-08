// Mycelia: the sound of a closed gallery in which things are growing. A low room tone, and over it grains
// (ticks, crackles of wet growth) whose density follows how fast things are changing near the camera, and
// now and then a soft tone when a colony finds something.
export class Sound {
  constructor() { this.ctx = null; this.muted = false; this.grainDebt = 0; this.toneT = 3; }
  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = this.ctx = new AC();
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.9;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 3;
    this.master.connect(comp); comp.connect(c.destination);
    // a little space: two cross-fed delays
    const dl = c.createDelay(1), dr = c.createDelay(1), fb = c.createGain(), wet = c.createGain(), lp = c.createBiquadFilter();
    dl.delayTime.value = 0.31; dr.delayTime.value = 0.47; fb.gain.value = 0.42; wet.gain.value = 0.5; lp.type = 'lowpass'; lp.frequency.value = 2400;
    const merge = c.createChannelMerger(2);
    this.send = c.createGain(); this.send.connect(dl); dl.connect(dr); dr.connect(lp); lp.connect(fb); fb.connect(dl);
    dl.connect(merge, 0, 0); dr.connect(merge, 0, 1); merge.connect(wet); wet.connect(this.master);
    // noise
    const n = c.sampleRate * 2, buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
    let b = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; b = (b + 0.02 * w) / 1.02; d[i] = b * 3.2; }
    const white = c.createBuffer(1, n, c.sampleRate), wd = white.getChannelData(0);
    for (let i = 0; i < n; i++) wd[i] = Math.random() * 2 - 1;
    this.white = white;
    // room tone
    const src = c.createBufferSource(); src.buffer = buf; src.loop = true;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 180;
    this.roomGain = c.createGain(); this.roomGain.gain.value = 0.32;
    src.connect(f); f.connect(this.roomGain); this.roomGain.connect(this.master); src.start();
    for (const [hz, g] of [[54.6, 0.035], [55.3, 0.03], [82.1, 0.012]]) {
      const o = c.createOscillator(), og = c.createGain(); o.frequency.value = hz; og.gain.value = g;
      o.connect(og); og.connect(this.master); o.start();
    }
  }
  setMuted(m) { this.muted = m; if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.05); }
  grain(level, bright) {
    const c = this.ctx, t = c.currentTime + Math.random() * 0.05;
    const s = c.createBufferSource(); s.buffer = this.white; s.playbackRate.value = 0.5 + Math.random() * 1.5;
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = (900 + Math.random() * Math.random() * 6500) * (0.6 + bright * 0.8); f.Q.value = 3 + Math.random() * 14;
    const g = c.createGain(), dur = 0.004 + Math.random() * Math.random() * 0.05;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level * (0.25 + Math.random() * 0.75), t + 0.0015); g.gain.exponentialRampToValueAtTime(1e-4, t + dur);
    const p = c.createStereoPanner(); p.pan.value = Math.random() * 2 - 1;
    s.connect(f); f.connect(g); g.connect(p); p.connect(this.master);
    if (Math.random() < 0.3) p.connect(this.send);
    s.start(t, Math.random() * 1.5, dur + 0.02);
  }
  tone(pitch = Math.random(), level = 1) {
    if (!this.ctx || this.muted) return;
    const c = this.ctx, t = c.currentTime, scale = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22, 24];
    const hz = 146.83 * Math.pow(2, scale[Math.min(scale.length - 1, Math.floor(pitch * scale.length))] / 12);
    const o = c.createOscillator(), o2 = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner();
    o.type = 'sine'; o.frequency.value = hz; o2.type = 'triangle'; o2.frequency.value = hz * 2.005;
    const g2 = c.createGain(); g2.gain.value = 0.12;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.045 * level, t + 0.5); g.gain.exponentialRampToValueAtTime(1e-4, t + 4.5);
    p.pan.value = Math.random() * 1.4 - 0.7;
    o.connect(g); o2.connect(g2); g2.connect(g); g.connect(p); p.connect(this.master); p.connect(this.send);
    o.start(t); o2.start(t); o.stop(t + 4.6); o2.stop(t + 4.6);
  }
  // activity 0..1: how much is changing near the camera; near 0..1: how close the camera is
  update(dt, activity, near) {
    if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
    const rate = 1.5 + 70 * Math.pow(activity, 0.8) * (0.35 + 0.65 * near);
    this.grainDebt = Math.min(6, this.grainDebt + rate * dt);
    while (this.grainDebt >= 1) { this.grainDebt -= 1; this.grain(0.05 + 0.1 * near, near); }
    this.toneT -= dt * (0.4 + activity * 1.6);
    if (this.toneT <= 0) { this.toneT = 3 + Math.random() * 6; this.tone(Math.random() * (0.5 + 0.5 * near), 0.6 + 0.4 * activity); }
    this.roomGain.gain.setTargetAtTime(0.32 - 0.1 * near, this.ctx.currentTime, 0.5);
  }
}
