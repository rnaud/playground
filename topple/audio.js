// Topple: every sound is made here from arithmetic. Each material has a short struck-object recording
// rendered once at start-up (a few decaying partials plus a click of noise); collisions play those from a
// pool, pitched by the size of the body, loud by how hard it hit, and limited to a budget per frame so
// that thousands of dominoes become a rattle instead of a wall of noise.

const VOICES = {                // partial frequencies (Hz), decay (s), noise amount, noise decay (s)
  0: { f: [2100, 3350, 5200], d: 0.035, n: 0.9, nd: 0.006 },        // ivory: a dry tick
  1: { f: [420, 910, 1480], d: 0.07, n: 0.6, nd: 0.012 },           // wood: a knock
  2: { f: [260, 610, 1130], d: 0.05, n: 1.0, nd: 0.02 },            // brick: a clunk
  3: { f: [2900, 4700, 7300, 9100], d: 0.16, n: 0.35, nd: 0.004 },  // glass: a tink
  4: { f: [820, 1730, 2960, 4410], d: 0.5, n: 0.3, nd: 0.004 },     // steel: a ring
  5: { f: [330, 700], d: 0.035, n: 1.2, nd: 0.03 },                 // plaster: a crumbly thump
  6: { f: [1500, 2650, 4200], d: 0.11, n: 0.5, nd: 0.006 },         // ceramic: a clink
  7: { f: [190, 470, 880], d: 0.06, n: 1.0, nd: 0.025 },            // stone: a knock with weight
  8: { f: [900, 2400], d: 0.012, n: 1.4, nd: 0.01 },                // card: a flick of paper
};

export class Sound {
  constructor() { this.ctx = null; this.muted = false; this.rate = 1; this.budget = 0; this.rattle = 0; this.last = 0; }

  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const ctx = this.ctx = new AC(), sr = ctx.sampleRate;
    this.out = ctx.createGain(); this.out.gain.value = this.muted ? 0 : 0.9;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 5; comp.attack.value = 0.002; comp.release.value = 0.12;
    this.out.connect(comp); comp.connect(ctx.destination);
    let seed = 7; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2147483648 - 1; };
    this.bufs = {};
    for (const k in VOICES) {
      const v = VOICES[k], len = Math.ceil(sr * Math.min(1.6, v.d * 7 + 0.03)), buf = ctx.createBuffer(1, len, sr), a = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        const t = i / sr; let s = rnd() * v.n * Math.exp(-t / v.nd);
        v.f.forEach((f, j) => { s += Math.sin(t * f * 6.2832 + j) * Math.exp(-t / (v.d / (1 + j * 0.6))) / (1 + j * 0.7); });
        a[i] = s * 0.4 * Math.min(1, i / 8);
      }
      this.bufs[k] = buf;
    }
    { // a thud: a sine that drops, with a soft thump of noise
      const len = Math.ceil(sr * 0.5), buf = ctx.createBuffer(1, len, sr), a = buf.getChannelData(0); let ph = 0, lp = 0;
      for (let i = 0; i < len; i++) { const t = i / sr; ph += (48 + 70 * Math.exp(-t / 0.04)) / sr * 6.2832; lp += (rnd() - lp) * 0.04; a[i] = (Math.sin(ph) * Math.exp(-t / 0.13) + lp * 2.5 * Math.exp(-t / 0.05)) * 0.9 * Math.min(1, i / 30); }
      this.thud = buf;
    }
    { // a shatter: a burst of bright noise with a scatter of tinks in it
      const len = Math.ceil(sr * 1.1), buf = ctx.createBuffer(1, len, sr), a = buf.getChannelData(0); let hp = 0, prev = 0;
      for (let i = 0; i < len; i++) { const t = i / sr, x = rnd(); hp = 0.86 * (hp + x - prev); prev = x; a[i] = hp * (Math.exp(-t / 0.035) * 0.9 + Math.exp(-t / 0.3) * 0.12); }
      for (let k = 0; k < 46; k++) { const t0 = Math.abs(rnd()) ** 1.7 * 0.8, f = 3200 + Math.abs(rnd()) * 7500, amp = 0.2 * (1 - t0) * Math.abs(rnd()), i0 = (t0 * sr) | 0; for (let i = 0; i < sr * 0.12 && i0 + i < len; i++) { const t = i / sr; a[i0 + i] += Math.sin(t * f * 6.2832) * Math.exp(-t / 0.025) * amp; } }
      this.shatter = buf;
    }
    { // the rattle bed: looping band-passed noise whose loudness follows how many collisions went unheard
      const len = sr * 2, buf = ctx.createBuffer(1, len, sr), a = buf.getChannelData(0);
      for (let i = 0; i < len; i++) a[i] = rnd() * (0.6 + 0.4 * Math.abs(rnd()));
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2600; bp.Q.value = 0.7;
      const g = ctx.createGain(); g.gain.value = 0;
      src.connect(bp); bp.connect(g); g.connect(this.out); src.start();
      this.bed = { src, bp, g };
    }
  }

  setMuted(m) { this.muted = m; if (this.out) this.out.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.03); }

  play(buf, gain, rate, pan) {
    const ctx = this.ctx, s = ctx.createBufferSource(), g = ctx.createGain();
    s.buffer = buf; s.playbackRate.value = Math.max(0.08, Math.min(4, rate)); g.gain.value = Math.min(1.2, gain);
    s.connect(g);
    if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan || 0)); g.connect(p); p.connect(this.out); } else g.connect(this.out);
    s.start();
  }

  // ev: 8 floats per event (see physics-core). `speed` is the playback speed (1 live), `listen(x, y, z)` gives { gain, pan }.
  events(ev, ne, heard, speed, listen) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const slow = Math.pow(Math.max(0.05, Math.min(1, Math.abs(speed))), 0.55);
    const now = performance.now(); this.budget = Math.min(14, this.budget + (now - this.last) * 0.25); this.last = now;
    let missed = Math.max(0, heard - ne);
    for (let k = 0; k < ne; k++) {
      const o = k * 8, st = ev[o + 3], mat = ev[o + 4] | 0, size = ev[o + 6], type = ev[o + 7];
      const l = listen(ev[o], ev[o + 1], ev[o + 2]);
      if (type === 1) {                                         // something broke
        if (mat === 3) this.play(this.shatter, 0.5 * l.gain * Math.min(1.5, 0.5 + ev[o + 5] * 0.05), (0.85 + Math.random() * 0.3) * slow, l.pan);
        else { this.play(this.bufs[mat] || this.bufs[5], 0.9 * l.gain, 0.6 * slow, l.pan); this.play(this.thud, 0.5 * l.gain, (mat === 7 ? 0.9 : 1.5) * slow, l.pan); }
        continue;
      }
      if (this.budget < 1) { missed++; continue; }
      const gain = Math.min(1, st * st * 0.02 * (0.4 + size)) * l.gain;
      if (gain < 0.004) continue;
      this.budget -= 1;
      const pitch = Math.pow(0.24 / Math.max(0.08, size), 0.45) * (0.92 + Math.random() * 0.16);
      this.play(this.bufs[mat] || this.bufs[1], gain, pitch * slow, l.pan);
      if (size > 0.45 && st > 1.5) this.play(this.thud, Math.min(1, st * 0.05 * size) * l.gain, (1.3 - Math.min(0.7, size * 0.35)) * slow, l.pan);
    }
    this.rattle = Math.max(this.rattle * 0.9, Math.min(1, missed / 60));
    const t = this.ctx.currentTime;
    this.bed.g.gain.setTargetAtTime(this.rattle * 0.22, t, 0.05);
    this.bed.src.playbackRate.setTargetAtTime(0.5 + 0.5 * slow, t, 0.05);
  }
  quiet() { if (this.ctx) { this.rattle = 0; this.bed.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08); } }
}
