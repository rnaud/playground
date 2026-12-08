// Condemned: every sound is synthesised at start-up from arithmetic into buffers, then played from a pool.
// A blast is a crack, a chest-deep boom and a long rolling tail, arriving a beat late from far away; falling
// masonry is a rumble bed whose loudness follows how much is moving, plus thuds and cracks per event.
// The struck-object partials and the thud are adapted from Topple.

const VOICES = {                // partial frequencies (Hz), decay (s), noise amount, noise decay (s)
  0: { f: [190, 470, 880], d: 0.06, n: 1.0, nd: 0.03 },            // concrete
  1: { f: [260, 610, 1130], d: 0.05, n: 1.0, nd: 0.025 },          // brick
  2: { f: [520, 1230, 2210, 3400], d: 0.45, n: 0.4, nd: 0.006 },   // steel
  3: { f: [2900, 4700, 7300], d: 0.12, n: 0.5, nd: 0.005 },        // facade glass
  4: { f: [300, 690, 1270, 1900], d: 0.6, n: 0.5, nd: 0.01 },      // tank plate
  5: { f: [150, 380], d: 0.05, n: 1.2, nd: 0.04 },                 // deck
  6: { f: [420, 910, 1480], d: 0.07, n: 0.6, nd: 0.012 },          // timber
};

export class Sound {
  constructor() { this.ctx = null; this.muted = false; this.budget = 0; this.last = 0; this.rumble = 0; }

  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const ctx = this.ctx = new AC(), sr = ctx.sampleRate;
    this.out = ctx.createGain(); this.out.gain.value = this.muted ? 0 : 0.85;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 6; comp.attack.value = 0.003; comp.release.value = 0.2;
    this.out.connect(comp); comp.connect(ctx.destination);
    let seed = 11; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2147483648 - 1; };
    const make = (secs, fn) => { const len = Math.ceil(sr * secs), b = ctx.createBuffer(1, len, sr), a = b.getChannelData(0); fn(a, len, sr); return b; };
    this.bufs = {};
    for (const k in VOICES) {
      const v = VOICES[k];
      this.bufs[k] = make(Math.min(1.6, v.d * 7 + 0.03), (a, len) => {
        for (let i = 0; i < len; i++) {
          const t = i / sr; let s = rnd() * v.n * Math.exp(-t / v.nd);
          v.f.forEach((f, j) => { s += Math.sin(t * f * 6.2832 + j) * Math.exp(-t / (v.d / (1 + j * 0.6))) / (1 + j * 0.7); });
          a[i] = s * 0.4 * Math.min(1, i / 8);
        }
      });
    }
    this.thud = make(0.6, (a, len) => { let ph = 0, lp = 0; for (let i = 0; i < len; i++) { const t = i / sr; ph += (40 + 60 * Math.exp(-t / 0.05)) / sr * 6.2832; lp += (rnd() - lp) * 0.03; a[i] = (Math.sin(ph) * Math.exp(-t / 0.16) + lp * 3 * Math.exp(-t / 0.07)) * 0.9 * Math.min(1, i / 30); } });
    // the blast: a supersonic crack, a body of low noise and a falling sine, and a long rolling tail with echoes
    this.boom = make(4.2, (a, len) => {
      let ph = 0, l1 = 0, l2 = 0, b1 = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr, x = rnd();
        l1 += (x - l1) * 0.02; l2 += (l1 - l2) * 0.05; b1 += (x - b1) * 0.25;
        ph += (28 + 70 * Math.exp(-t / 0.09)) / sr * 6.2832;
        const crack = (x - b1) * Math.exp(-t / 0.012) * 1.6;
        const body = l2 * 9 * (Math.exp(-t / 0.35) + 0.25 * Math.exp(-t / 1.6));
        const sub = Math.sin(ph) * (Math.exp(-t / 0.5)) * 1.1;
        const roll = l1 * 2.2 * Math.exp(-t / 1.3) * (0.6 + 0.4 * Math.sin(t * 7 + Math.sin(t * 2.3) * 3));
        a[i] = (crack + body + sub + roll) * 0.55 * Math.min(1, i / 6);
      }
      for (const [d, g] of [[0.33, 0.35], [0.71, 0.22], [1.25, 0.14]]) { const o = (d * sr) | 0; for (let i = len - 1; i >= o; i--) a[i] += a[i - o] * g * 0.6; }
    });
    // a crack: masonry or concrete letting go
    this.crack = make(0.5, (a, len) => { let b1 = 0, lp = 0; for (let i = 0; i < len; i++) { const t = i / sr, x = rnd(); b1 += (x - b1) * 0.35; lp += (x - lp) * 0.06; a[i] = ((x - b1) * Math.exp(-t / 0.008) * 1.4 + lp * 2.2 * Math.exp(-t / 0.08)) * Math.min(1, i / 4); } });
    // the plunger: a ratchet and a snap
    this.plunger = make(0.35, (a, len) => { for (let i = 0; i < len; i++) { const t = i / sr; let s = 0; for (let k = 0; k < 5; k++) { const t0 = k * 0.035; if (t > t0) s += rnd() * Math.exp(-(t - t0) / 0.003) * 0.5; } if (t > 0.2) s += (rnd() * 0.8 + Math.sin(t * 900)) * Math.exp(-(t - 0.2) / 0.01); a[i] = s * 0.7; } });
    // the site horn: two notes on a reedy, slightly beating saw
    this.horn = make(1.1, (a, len) => { let p1 = 0, p2 = 0, lp = 0; for (let i = 0; i < len; i++) { const t = i / sr; p1 += 233 / sr; p2 += 235.5 / sr; const s = (p1 % 1) * 2 - 1 + (p2 % 1) * 2 - 1; lp += (s - lp) * 0.12; a[i] = lp * 0.35 * Math.min(1, t / 0.04) * Math.min(1, (1.0 - t) / 0.08); } });
    // a little clack for placing a charge, a tick for the timeline
    this.clack = make(0.12, (a, len) => { for (let i = 0; i < len; i++) { const t = i / sr; a[i] = (Math.sin(t * 2 * Math.PI * 1800) * 0.4 + rnd() * 0.6) * Math.exp(-t / 0.012) * 0.6; } });
    this.tick = make(0.05, (a, len) => { for (let i = 0; i < len; i++) { const t = i / sr; a[i] = Math.sin(t * 2 * Math.PI * 3200) * Math.exp(-t / 0.006) * 0.35; } });
    // something you were paid not to hit: a crunch and a falling alarm chirp
    this.alarm = make(0.9, (a, len) => { let ph = 0; for (let i = 0; i < len; i++) { const t = i / sr; const f = 1400 - 500 * ((t * 5) % 1); ph += f / sr; a[i] = (Math.sign(Math.sin(ph * 6.2832)) * 0.16 * (t > 0.08 ? 1 : 0) + rnd() * Math.exp(-t / 0.04) * 0.8) * Math.min(1, (0.9 - t) / 0.1); } });
    // stings
    const chord = (notes, secs, down) => make(secs, (a, len) => { for (let i = 0; i < len; i++) { const t = i / sr; let s = 0; notes.forEach((f, j) => { const t0 = j * (down ? 0.16 : 0.09); if (t > t0) { const tt = t - t0; s += (Math.abs(((tt * f) % 1) * 4 - 2) - 1) * Math.exp(-tt / 0.6) * 0.22; } }); a[i] = s * Math.min(1, (secs - t) / 0.2); } });
    this.win = chord([392, 494, 587, 784], 2.0);
    this.lose = chord([392, 370, 311, 233], 2.0, true);
    // the rumble bed: looping brown noise, loudness from how much is falling
    const bed = make(3, (a, len) => { let b = 0; for (let i = 0; i < len; i++) { b = (b + rnd() * 0.05) * 0.995; a[i] = b * 6; } });
    const src = ctx.createBufferSource(); src.buffer = bed; src.loop = true;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 220; lp.Q.value = 0.5;
    const g = ctx.createGain(); g.gain.value = 0;
    src.connect(lp); lp.connect(g); g.connect(this.out); src.start();
    this.bed = { src, lp, g };
    // wind over the site, very quiet
    const wsrc = ctx.createBufferSource(); wsrc.buffer = make(4, (a, len) => { let b = 0; for (let i = 0; i < len; i++) { b += (rnd() - b) * 0.02; a[i] = b * (0.7 + 0.3 * Math.sin(i / len * 6.2832 * 2)); } }); wsrc.loop = true;
    const wbp = ctx.createBiquadFilter(); wbp.type = 'bandpass'; wbp.frequency.value = 500; wbp.Q.value = 0.4;
    const wg = ctx.createGain(); wg.gain.value = 0.05; wsrc.connect(wbp); wbp.connect(wg); wg.connect(this.out); wsrc.start();
  }

  setMuted(m) { this.muted = m; if (this.out) this.out.gain.setTargetAtTime(m ? 0 : 0.85, this.ctx.currentTime, 0.03); }
  get on() { return this.ctx && this.ctx.state === 'running'; }

  play(buf, gain, rate = 1, pan = 0, delay = 0) {
    if (!this.on || !buf) return;
    const ctx = this.ctx, s = ctx.createBufferSource(), g = ctx.createGain();
    s.buffer = buf; s.playbackRate.value = Math.max(0.06, Math.min(4, rate)); g.gain.value = Math.min(1.5, gain);
    s.connect(g);
    if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan || 0)); g.connect(p); p.connect(this.out); } else g.connect(this.out);
    s.start(ctx.currentTime + Math.max(0, delay));
  }
  ui(name, gain = 0.5, rate = 1) { this.play(this[name], gain, rate); }

  // ev: 8 floats per event (see physics-core). speed: playback speed (1 live). listen(x, y, z) -> { gain, pan, delay }
  events(ev, ne, speed, listen) {
    if (!this.on) return;
    const slow = Math.pow(Math.max(0.05, Math.min(1, Math.abs(speed))), 0.6);
    const now = performance.now(); this.budget = Math.min(10, this.budget + (now - this.last) * 0.2); this.last = now;
    let heavy = 0;
    for (let k = 0; k < ne; k++) {
      const o = k * 8, a = ev[o + 3], type = ev[o + 4] | 0, b = ev[o + 5], c = ev[o + 6], e = ev[o + 7];
      const l = listen(ev[o], ev[o + 1], ev[o + 2]);
      if (type === 2) {                                              // BLAST
        this.play(this.boom, 1.1 * Math.max(0.5, l.gain), (0.92 + Math.random() * 0.12) * slow, l.pan * 0.5, l.delay / slow);
        this.rumble = Math.min(1, this.rumble + 0.5);
        continue;
      }
      if (type === 3) { this.play(this.alarm, 0.5 * l.gain, slow, l.pan, l.delay); continue; }   // DAMAGE
      if (type === 1 || type === 4) {                                // BREAK / CRUSH
        if (this.budget < 1) continue; this.budget -= 1;
        this.play(this.crack, 0.55 * l.gain, (0.7 + Math.random() * 0.5) * slow / (0.6 + e), l.pan, l.delay);
        this.play(this.bufs[b | 0] || this.bufs[0], 0.5 * l.gain, 0.6 * slow, l.pan, l.delay);
        continue;
      }
      if (type === 6) { heavy += a * 0.004; continue; }              // DUST
      if (type === 0) {                                              // IMPACT
        heavy += Math.min(0.15, e * 0.00006);
        if (this.budget < 1) continue;
        const gain = Math.min(1, a * a * 0.03 * (0.3 + c)) * l.gain;
        if (gain < 0.01) continue;
        this.budget -= 1;
        const pitch = Math.pow(0.4 / Math.max(0.1, c), 0.45) * (0.9 + Math.random() * 0.2);
        this.play(this.bufs[b | 0] || this.bufs[0], gain, pitch * slow, l.pan, l.delay);
        if (c > 0.5 && e > 120) this.play(this.thud, Math.min(1, e * 0.0015) * l.gain, (1.2 - Math.min(0.6, c * 0.3)) * slow, l.pan, l.delay);
      }
    }
    this.rumble = Math.min(1, this.rumble + heavy);
  }
  // called every frame with how much mass is moving (0..1)
  bedLevel(moving, speed = 1) {
    if (!this.on) return;
    const t = this.ctx.currentTime;
    this.rumble *= 0.96;
    const v = Math.min(1, Math.max(this.rumble, moving));
    this.bed.g.gain.setTargetAtTime(v * 0.9, t, 0.08);
    this.bed.src.playbackRate.setTargetAtTime(0.4 + 0.6 * Math.pow(Math.max(0.05, Math.min(1, speed)), 0.5), t, 0.1);
    this.bed.lp.frequency.setTargetAtTime(140 + v * 260, t, 0.1);
  }
  quiet() { if (this.on) { this.rumble = 0; this.bed.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.15); } }
}
