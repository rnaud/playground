// Planetfall: sound, all synthesised. A cabin hum in vacuum, a wind roar that rises with air density
// and speed, and a quiet living meadow once you are down.

export class Sound {
  constructor() { this.ctx = null; this.muted = false; this.t = 0; this.nextChirp = 2; }

  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = this.ctx = new AC();
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.8; this.master.connect(c.destination);
    const len = c.sampleRate * 4, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    let b0 = 0, b1 = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b0 = 0.985 * b0 + 0.015 * w; b1 = 0.9 * b1 + 0.1 * w; d[i] = w * 0.5 + b1 * 0.8 + b0 * 6; }
    for (let i = 0; i < 2000; i++) { const k = i / 2000; d[i] = d[i] * k + d[len - 2000 + i] * (1 - k); }
    const noise = (rate) => { const s = c.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate; s.start(0, Math.random() * 3); return s; };
    const chain = (src, type, f, q, g) => { const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const gn = c.createGain(); gn.gain.value = g; src.connect(fl); fl.connect(gn); gn.connect(this.master); return { f: fl, g: gn }; };

    // orbit: two beating drones and a breath of air handling
    this.hum = c.createGain(); this.hum.gain.value = 0; this.hum.connect(this.master);
    for (const [f, g] of [[54.5, 0.5], [55.3, 0.5], [82.1, 0.22], [109.6, 0.1], [164.0, 0.04]]) { const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f; const gn = c.createGain(); gn.gain.value = g; o.connect(gn); gn.connect(this.hum); o.start(); }
    const hiss = noise(0.5); const hf = c.createBiquadFilter(); hf.type = 'bandpass'; hf.frequency.value = 900; hf.Q.value = 0.4; const hg = c.createGain(); hg.gain.value = 0.012; hiss.connect(hf); hf.connect(hg); hg.connect(this.hum);

    // the fall: a low body and a tearing upper band
    this.roarLo = chain(noise(0.7), 'lowpass', 220, 0.6, 0);
    this.roarHi = chain(noise(1.3), 'bandpass', 900, 0.7, 0);
    // the ground: a soft wind in grass, far surf
    this.breeze = chain(noise(0.9), 'bandpass', 520, 0.5, 0);
    this.surf = chain(noise(0.45), 'lowpass', 300, 0.3, 0);
  }

  setMuted(m) { this.muted = m; if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.08); }

  chirp(day) {
    const c = this.ctx, t = c.currentTime + 0.02;
    const pan = c.createStereoPanner ? c.createStereoPanner() : null; const out = c.createGain(); out.gain.value = 0.05 + Math.random() * 0.05;
    if (pan) { pan.pan.value = Math.random() * 1.6 - 0.8; out.connect(pan); pan.connect(this.master); } else out.connect(this.master);
    const base = day ? 1900 + Math.random() * 1900 : 3100 + Math.random() * 500, n = day ? 2 + (Math.random() * 4 | 0) : 5;
    for (let i = 0; i < n; i++) {
      const o = c.createOscillator(), g = c.createGain(), t0 = t + i * (day ? 0.11 + Math.random() * 0.05 : 0.055);
      o.type = 'sine'; o.frequency.setValueAtTime(base * (day ? 1 + 0.12 * Math.sin(i * 1.7) : 1), t0);
      if (day) o.frequency.exponentialRampToValueAtTime(base * (0.75 + Math.random() * 0.6), t0 + 0.08);
      g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(1, t0 + 0.012); g.gain.exponentialRampToValueAtTime(0.001, t0 + (day ? 0.1 : 0.04));
      o.connect(g); g.connect(out); o.start(t0); o.stop(t0 + 0.14);
    }
  }

  // alt: metres above ground, speed: m/s, density: 0..1 air density, day: 0..1, shore: 0..1 closeness to the sea
  update(dt, { alt, speed, density, day, shore }) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const c = this.ctx, now = c.currentTime, set = (p, v, tc = 0.25) => p.setTargetAtTime(v, now, tc);
    this.t += dt;
    const space = Math.min(1, Math.max(0, 1 - density * 40));
    set(this.hum.gain, 0.16 * space, 0.6);
    const q = density * speed * speed;                           // dynamic pressure, roughly
    const roar = Math.min(1, Math.sqrt(q) / 900);
    set(this.roarLo.g.gain, roar * 0.75); set(this.roarLo.f.frequency, 110 + roar * 420);
    set(this.roarHi.g.gain, roar * roar * 0.3); set(this.roarHi.f.frequency, 500 + roar * 2400);
    const ground = Math.min(1, Math.max(0, 1 - alt / 400)) * density;
    const gust = 0.6 + 0.4 * Math.sin(this.t * 0.37) * Math.sin(this.t * 0.11 + 1);
    set(this.breeze.g.gain, ground * 0.05 * gust * (1 - roar), 0.5); set(this.breeze.f.frequency, 380 + 260 * gust, 0.5);
    set(this.surf.g.gain, ground * shore * (0.09 + 0.07 * Math.sin(this.t * 0.55)) * (1 - roar), 0.4);
    if (ground > 0.6 && roar < 0.2 && this.t > this.nextChirp) {
      this.chirp(day > 0.3);
      this.nextChirp = this.t + (day > 0.3 ? 1.5 + Math.random() * 6 : 0.5 + Math.random() * 2.5);
    }
  }
}
