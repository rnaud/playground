// engine/audio.js — WebAudio procedural SFX + generative ambient per district.
// No audio files. audio.unlock() must be called from a user gesture (first key).
// audio.sfx('jump'|'land'|'slash'|'hit'|'dash'|'pickup'|'door'|'death'|'step')
// audio.ambient('causeway'|'vault'|'lantern'|'rustfall'|null)

const DISTRICTS = {
  causeway: { root: 49, scale: [0, 3, 5, 7, 10], drone: 0.06, wind: 0.05, bell: 0.05, tempo: 3.2, filter: 700 },
  vault: { root: 44, scale: [0, 1, 5, 7, 8], drone: 0.07, wind: 0.02, bell: 0.04, tempo: 4.5, filter: 450 },
  lantern: { root: 52, scale: [0, 2, 3, 7, 9], drone: 0.05, wind: 0.04, bell: 0.06, tempo: 2.4, filter: 900 },
  rustfall: { root: 47, scale: [0, 3, 6, 7, 10], drone: 0.07, wind: 0.06, bell: 0.03, tempo: 3.8, filter: 600 },
};
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

export class Audio {
  constructor() { this.ctx = null; this.master = null; this.amb = null; this.volume = 0.6; this.muted = false; }
  unlock() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = this.ctx = new AC();
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : this.volume;
    const comp = c.createDynamicsCompressor(); this.master.connect(comp); comp.connect(c.destination);
    // shared reverb (generated impulse)
    this.verb = c.createConvolver();
    const len = c.sampleRate * 2.2, ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
    this.verb.buffer = ir; this.verbGain = c.createGain(); this.verbGain.gain.value = 0.35;
    this.verb.connect(this.verbGain); this.verbGain.connect(this.master);
    this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const nd = this.noise.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    if (this.pendingAmbient !== undefined) this.ambient(this.pendingAmbient);
  }
  setMuted(m) { this.muted = m; if (this.master) this.master.gain.value = m ? 0 : this.volume; }
  _env(g, t, a, peak, d) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
  _osc(type, f0, f1, dur, peak, { a = 0.005, verb = 0.2, delay = 0 } = {}) {
    const c = this.ctx, t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    this._env(g, t, a, peak, dur); o.connect(g); g.connect(this.master);
    if (verb) { const s = c.createGain(); s.gain.value = verb; g.connect(s); s.connect(this.verb); }
    o.start(t); o.stop(t + a + dur + 0.05);
  }
  _noise(dur, peak, filt, f0, f1, { a = 0.003, q = 1, verb = 0.2, delay = 0 } = {}) {
    const c = this.ctx, t = c.currentTime + delay, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; f.type = filt; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    this._env(g, t, a, peak, dur); s.connect(f); f.connect(g); g.connect(this.master);
    if (verb) { const v = c.createGain(); v.gain.value = verb; g.connect(v); v.connect(this.verb); }
    s.start(t, Math.random() * 0.5); s.stop(t + a + dur + 0.05);
  }
  sfx(name) {
    if (!this.ctx || this.muted) return;
    switch (name) {
      case 'jump': this._osc('square', 180, 420, 0.09, 0.05); this._noise(0.08, 0.05, 'highpass', 2000, 5000); break;
      case 'land': this._noise(0.09, 0.12, 'lowpass', 900, 120); this._osc('sine', 110, 50, 0.08, 0.12, { verb: 0 }); break;
      case 'step': this._noise(0.03, 0.03, 'bandpass', 1400, 600, { q: 2, verb: 0 }); break;
      case 'slash': this._noise(0.14, 0.14, 'bandpass', 5000, 900, { q: 3 }); this._osc('sawtooth', 900, 200, 0.08, 0.02); break;
      case 'hit': this._noise(0.12, 0.2, 'lowpass', 3000, 200); this._osc('square', 220, 60, 0.12, 0.09); break;
      case 'dash': this._noise(0.22, 0.12, 'bandpass', 600, 3000, { q: 1.5 }); this._osc('sine', 300, 900, 0.15, 0.04); break;
      case 'pickup': [0, 4, 7, 12].forEach((s, i) => this._osc('triangle', mtof(76 + s), mtof(76 + s), 0.18, 0.06, { delay: i * 0.05, verb: 0.5 })); break;
      case 'door': this._noise(0.6, 0.15, 'lowpass', 400, 80, { a: 0.05 }); this._osc('sawtooth', 70, 40, 0.5, 0.05, { a: 0.05 }); break;
      case 'death': this._noise(0.5, 0.2, 'lowpass', 2500, 100); this._osc('square', 300, 40, 0.45, 0.07); break;
      case 'hurt': this._osc('square', 400, 90, 0.2, 0.1); this._noise(0.15, 0.15, 'highpass', 1500, 400); break;
    }
  }
  // Generative ambient: detuned drone + filtered wind + sparse bell notes on a scale.
  ambient(name) {
    if (!this.ctx) { this.pendingAmbient = name; return; }
    if (this.amb) { const a = this.amb; a.out.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.8); setTimeout(() => a.stop(), 4000); this.amb = null; }
    const d = DISTRICTS[name]; if (!d) return;
    const c = this.ctx, out = c.createGain(); out.gain.value = 0.0001; out.gain.setTargetAtTime(1, c.currentTime, 1.5); out.connect(this.master);
    const nodes = [];
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = d.filter; lp.connect(out);
    const lfo = c.createOscillator(), lfoG = c.createGain(); lfo.frequency.value = 0.07; lfoG.gain.value = d.filter * 0.4; lfo.connect(lfoG); lfoG.connect(lp.frequency); lfo.start(); nodes.push(lfo);
    for (const [m, det] of [[d.root - 12, -6], [d.root - 12, 5], [d.root - 5, 0], [d.root, 3]]) {
      const o = c.createOscillator(), g = c.createGain(); o.type = 'sawtooth'; o.frequency.value = mtof(m); o.detune.value = det; g.gain.value = d.drone / 4;
      o.connect(g); g.connect(lp); o.start(); nodes.push(o);
    }
    const ns = c.createBufferSource(); ns.buffer = this.noise; ns.loop = true;
    const nf = c.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 500; nf.Q.value = 0.7;
    const ng = c.createGain(); ng.gain.value = d.wind; ns.connect(nf); nf.connect(ng); ng.connect(out); ns.start(); nodes.push(ns);
    const wl = c.createOscillator(), wlg = c.createGain(); wl.frequency.value = 0.11; wlg.gain.value = 300; wl.connect(wlg); wlg.connect(nf.frequency); wl.start(); nodes.push(wl);
    let alive = true;
    const bell = () => {
      if (!alive) return;
      const m = d.root + 12 + d.scale[Math.floor(Math.random() * d.scale.length)] + (Math.random() < 0.3 ? 12 : 0);
      const t = c.currentTime, o = c.createOscillator(), o2 = c.createOscillator(), g = c.createGain();
      o.type = 'sine'; o2.type = 'sine'; o.frequency.value = mtof(m); o2.frequency.value = mtof(m) * 2.76;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(d.bell, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 3);
      const g2 = c.createGain(); g2.gain.value = 0.25; o2.connect(g2); g2.connect(g);
      o.connect(g); g.connect(this.verb); g.connect(out); o.start(t); o2.start(t); o.stop(t + 3.1); o2.stop(t + 3.1);
      setTimeout(bell, (d.tempo * (0.5 + Math.random())) * 1000);
    };
    setTimeout(bell, 1500);
    this.amb = { out, stop: () => { alive = false; nodes.forEach((n) => { try { n.stop(); } catch (e) { /* stopped */ } }); out.disconnect(); } };
  }
}
