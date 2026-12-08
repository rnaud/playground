// Bulwark: sound, all synthesised. The horde is noise shaped into a roar through vowel formants, swelling
// with how many are on their feet and how many are hacking; under it their war drums, faster as the night
// goes on. Fire is crackle over a low burn. Everything you do has its own voice: the thunk of a stake,
// the twang of a ballista, the creak and whump of a stone, the whoosh of oil, the portcullis chains,
// the rally horn, the alarm bell when they get through, and a chord when dawn comes.

export function createAudio() {
  let ctx = null, master, comp, muted = false, white, brown, verb, verbIn;
  let roar, roarLP, roarBands = [], fireG, fireLP, crackBus, drumBus;
  let nextBeat = 0, beat = 0, tempo = 1.6, drumLevel = 0, crackAcc = 0, chopAcc = 0, screamAcc = 0;

  const noise = (seconds, kind) => {
    const b = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate), d = b.getChannelData(0); let last = 0;
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; if (kind) { last = (last + 0.03 * w) / 1.03; d[i] = last * 3.2; } else d[i] = w; }
    return b;
  };
  const loop = (buf, rate = 1) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate; s.start(0, Math.random() * buf.duration); return s; };
  const env = (g, t, a, peak, d) => { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); };

  function start() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ctx = new AC();
    comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 6; comp.attack.value = 0.003; comp.release.value = 0.25;
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.8; comp.connect(master).connect(ctx.destination);
    white = noise(3, 0); brown = noise(4, 1);
    // a stone courtyard's reverb: decaying noise as an impulse
    verb = ctx.createConvolver(); const ir = ctx.createBuffer(2, ctx.sampleRate * 2.2, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3.2); }
    verb.buffer = ir; verbIn = ctx.createGain(); verbIn.gain.value = 0.25; verbIn.connect(verb).connect(comp);

    const wf = ctx.createBiquadFilter(); wf.type = 'lowpass'; wf.frequency.value = 260; const wg = ctx.createGain(); wg.gain.value = 0.06;
    loop(brown).connect(wf).connect(wg).connect(comp);

    // the roar: formant bands on noise, a slow surge
    roar = ctx.createGain(); roar.gain.value = 0; roarLP = ctx.createBiquadFilter(); roarLP.type = 'lowpass'; roarLP.frequency.value = 900;
    roar.connect(roarLP).connect(comp); roarLP.connect(verbIn);
    for (const [f, q, g, rate] of [[240, 2.2, 1.0, 0.31], [520, 2.6, 0.8, 0.43], [880, 3, 0.45, 0.57], [1500, 3, 0.2, 0.71]]) {
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q;
      const vg = ctx.createGain(); vg.gain.value = g;
      const l1 = ctx.createOscillator(); l1.frequency.value = rate; const d1 = ctx.createGain(); d1.gain.value = g * 0.35; l1.connect(d1).connect(vg.gain); l1.start();
      const l2 = ctx.createOscillator(); l2.frequency.value = rate * 1.7; const d2 = ctx.createGain(); d2.gain.value = f * 0.1; l2.connect(d2).connect(bp.frequency); l2.start();
      loop(brown, 0.7 + Math.random() * 0.4).connect(bp); loop(white, 0.8).connect(bp); bp.connect(vg).connect(roar); roarBands.push(bp);
    }
    // fire: a low rush plus crackles scheduled by how much is burning
    fireG = ctx.createGain(); fireG.gain.value = 0; fireLP = ctx.createBiquadFilter(); fireLP.type = 'lowpass'; fireLP.frequency.value = 700;
    loop(brown, 1.4).connect(fireLP).connect(fireG).connect(comp);
    crackBus = ctx.createGain(); crackBus.gain.value = 0.5; crackBus.connect(comp);
    drumBus = ctx.createGain(); drumBus.gain.value = 0; drumBus.connect(comp); drumBus.connect(verbIn);
    nextBeat = ctx.currentTime + 0.1;
  }

  function burst(t, { freq = 800, q = 0.8, type = 'lowpass', dur = 0.06, gain = 0.2, dest = comp, pan = 0, rate = 1 }) {
    const s = ctx.createBufferSource(); s.buffer = white; s.playbackRate.value = rate;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); env(g, t, 0.003, gain, dur);
    const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan));
    s.connect(f).connect(g).connect(p).connect(dest); s.start(t, Math.random() * 2, dur + 0.1);
  }
  function tone(t, f0, f1, dur, gain, { type = 'sine', dest = comp, a = 0.003, pan = 0 } = {}) {
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur * 0.8);
    const g = ctx.createGain(); env(g, t, a, gain, dur);
    const p = ctx.createStereoPanner(); p.pan.value = pan;
    o.connect(g).connect(p).connect(dest); o.start(t); o.stop(t + a + dur + 0.1);
  }

  // the horde's drums: a heavy two-beat with rattles between
  function schedule() {
    while (nextBeat < ctx.currentTime + 0.15) {
      const k = beat % 8;
      if (drumLevel > 0.01) {
        if (k === 0 || k === 3) { tone(nextBeat, 90, 42, 0.5, 0.9, { dest: drumBus }); burst(nextBeat, { freq: 300, dur: 0.12, gain: 0.25, dest: drumBus }); }
        if (k === 6) tone(nextBeat, 120, 60, 0.3, 0.5, { dest: drumBus });
        if (k % 2 === 1) burst(nextBeat, { freq: 1800, type: 'bandpass', q: 1.2, dur: 0.03, gain: 0.06, dest: drumBus });
      }
      nextBeat += 0.6 / tempo; beat++;
    }
  }

  function update(dt, s) {
    if (!ctx) return;
    const t = ctx.currentTime;
    const near = Math.min(1, s.near / 1500), hack = Math.min(1, s.hacking / 300);
    roar.gain.setTargetAtTime(Math.min(0.75, 0.04 + near * 0.45 + hack * 0.25) * (s.paused ? 0.3 : 1), t, 0.5);
    roarLP.frequency.setTargetAtTime(500 + 1600 * Math.min(1, near + hack * 0.5), t, 0.6);
    fireG.gain.setTargetAtTime(Math.min(0.5, s.burning / 300) * (s.paused ? 0.3 : 1), t, 0.3);
    fireLP.frequency.setTargetAtTime(400 + Math.min(1200, s.burning * 3), t, 0.3);
    drumLevel = s.drums; drumBus.gain.setTargetAtTime(s.drums * 0.9, t, 0.5); tempo = 1.3 + s.urgency * 0.9;
    if (!s.paused) {
      crackAcc += dt * Math.min(40, s.burning * 0.25);
      while (crackAcc > 1) { crackAcc -= 1; const tt = t + Math.random() * 0.05; burst(tt, { freq: 2500 + Math.random() * 3000, type: 'highpass', dur: 0.015 + Math.random() * 0.02, gain: 0.05 + Math.random() * 0.12, dest: crackBus, pan: Math.random() * 1.6 - 0.8 }); }
      chopAcc += dt * Math.min(14, s.hackNear * 0.08);
      while (chopAcc > 1) { chopAcc -= 1; const tt = t + Math.random() * 0.06; tone(tt, 180 + Math.random() * 80, 90, 0.08, 0.16, { type: 'triangle', pan: Math.random() - 0.5 }); burst(tt, { freq: 900, type: 'bandpass', q: 2, dur: 0.05, gain: 0.12 }); }
      screamAcc += dt * Math.min(8, s.dyingRate * 0.15);
      while (screamAcc > 1) { screamAcc -= 1; scream(t + Math.random() * 0.1, Math.random()); }
    }
    schedule();
  }
  // a cry: a short downward vowel
  function scream(t, r) {
    const o = ctx.createOscillator(); o.type = 'sawtooth'; const f = 260 + r * 260; o.frequency.setValueAtTime(f * 1.3, t); o.frequency.exponentialRampToValueAtTime(f * 0.6, t + 0.5);
    const b = ctx.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = 800 + r * 500; b.Q.value = 4;
    const g = ctx.createGain(); env(g, t, 0.03, 0.05, 0.45); const p = ctx.createStereoPanner(); p.pan.value = r * 1.6 - 0.8;
    o.connect(b).connect(g).connect(p).connect(comp); g.connect(verbIn); o.start(t); o.stop(t + 0.6);
  }

  const now = () => ctx.currentTime;
  const fx = {
    click() { if (!ctx) return; tone(now(), 1400, 900, 0.04, 0.08, { type: 'triangle' }); },
    place() { if (!ctx) return; const t = now(); tone(t, 140, 60, 0.18, 0.7); burst(t, { freq: 600, dur: 0.09, gain: 0.35 }); burst(t + 0.05, { freq: 2200, type: 'bandpass', dur: 0.03, gain: 0.1 }); },
    deny() { if (!ctx) return; const t = now(); tone(t, 140, 120, 0.16, 0.25, { type: 'square' }); tone(t + 0.09, 110, 95, 0.16, 0.2, { type: 'square' }); },
    coin() { if (!ctx) return; const t = now(); tone(t, 1800, 1800, 0.12, 0.08, { type: 'triangle' }); tone(t + 0.06, 2400, 2400, 0.2, 0.07, { type: 'triangle' }); },
    horn(len = 2.2, low = 1) {
      if (!ctx) return; const t = now();
      for (const [m, g] of [[1, 0.22], [2, 0.12], [3, 0.06], [1.005, 0.12]]) {
        const o = ctx.createOscillator(); o.type = 'sawtooth'; const f = 98 * low * m; o.frequency.setValueAtTime(f * 0.94, t); o.frequency.linearRampToValueAtTime(f, t + 0.35);
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(300, t); lp.frequency.linearRampToValueAtTime(1300, t + 0.5);
        const gg = ctx.createGain(); gg.gain.setValueAtTime(0.0001, t); gg.gain.linearRampToValueAtTime(g, t + 0.3); gg.gain.setValueAtTime(g, t + len - 0.4); gg.gain.exponentialRampToValueAtTime(0.0001, t + len);
        o.connect(lp).connect(gg).connect(comp); gg.connect(verbIn); o.start(t); o.stop(t + len + 0.1);
      }
    },
    twang(pan = 0) { if (!ctx) return; const t = now(); tone(t, 220, 180, 0.35, 0.3, { type: 'sawtooth', pan }); tone(t, 90, 50, 0.2, 0.5, { pan }); burst(t + 0.02, { freq: 3000, type: 'highpass', dur: 0.25, gain: 0.08, pan }); },
    thud(gain = 0.5, pan = 0) { if (!ctx) return; const t = now(); tone(t, 110, 45, 0.25, gain, { pan }); burst(t, { freq: 400, dur: 0.1, gain: gain * 0.5, pan }); },
    launch(pan = 0) { if (!ctx) return; const t = now(); for (let k = 0; k < 5; k++) tone(t + k * 0.04, 300 + k * 40, 200, 0.06, 0.06, { type: 'square', pan }); tone(t + 0.25, 70, 40, 0.4, 0.8, { pan }); burst(t + 0.25, { freq: 500, dur: 0.6, gain: 0.25, pan, rate: 0.6 }); },
    impact(dist = 50, pan = 0) {
      if (!ctx) return; const t = now() + dist / 343, k = 1 / (1 + dist / 120);
      tone(t, 75, 28, 0.9, 1.0 * k, { pan }); burst(t, { freq: 220, dur: 0.9, gain: 0.8 * k, pan }); burst(t + 0.02, { freq: 1200, type: 'bandpass', q: 0.6, dur: 0.3, gain: 0.35 * k, pan, dest: verbIn });
      for (let i = 0; i < 10; i++) burst(t + 0.05 + Math.random() * 0.5, { freq: 1500 + Math.random() * 2500, type: 'bandpass', q: 3, dur: 0.03, gain: 0.08 * k * Math.random(), pan: pan + Math.random() - 0.5 });
    },
    whoosh(pan = 0) { if (!ctx) return; const t = now(); const s = ctx.createBufferSource(); s.buffer = brown; const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 0.8; f.frequency.setValueAtTime(200, t); f.frequency.exponentialRampToValueAtTime(1600, t + 0.6); const g = ctx.createGain(); env(g, t, 0.15, 1.2, 1.4); const p = ctx.createStereoPanner(); p.pan.value = pan; s.connect(f).connect(g).connect(p).connect(comp); s.start(t); s.stop(t + 2); tone(t + 0.1, 60, 40, 1.2, 0.5, { pan }); },
    pour() { if (!ctx) return; const t = now(); for (let k = 0; k < 8; k++) burst(t + k * 0.05, { freq: 500 + Math.random() * 300, type: 'bandpass', q: 3, dur: 0.08, gain: 0.12 }); },
    gate(down) {
      if (!ctx) return; const t = now();
      for (let k = 0; k < 14; k++) burst(t + k * 0.045, { freq: 3000 + Math.random() * 2000, type: 'bandpass', q: 4, dur: 0.03, gain: 0.12 });
      if (down) { tone(t + 0.65, 70, 30, 0.8, 1.0); burst(t + 0.65, { freq: 300, dur: 0.5, gain: 0.6 }); for (const f of [310, 470, 820]) tone(t + 0.65, f, f * 0.98, 1.4, 0.08, { type: 'triangle', dest: verbIn }); }
    },
    rally() { fx.horn(1.6, 1.5); if (!ctx) return; const t = now() + 0.4; const s = ctx.createBufferSource(); s.buffer = white; const b = ctx.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = 1100; b.Q.value = 0.7; const g = ctx.createGain(); env(g, t, 0.3, 0.3, 2.2); s.connect(b).connect(g).connect(comp); s.start(t); s.stop(t + 3); },
    alarm() { if (!ctx) return; const t = now(); for (const [m, a, d] of [[1, 0.5, 2.2], [2.4, 0.25, 1.4], [3.9, 0.15, 0.9]]) tone(t, 420 * m, 420 * m, d, a * 0.4, { type: 'sine', dest: verbIn }); tone(t, 420, 420, 1, 0.12); },
    clang(pan = 0) { if (!ctx) return; const t = now(); for (const f of [900, 1340, 2210]) tone(t, f, f * 0.99, 0.3, 0.05, { type: 'triangle', pan }); burst(t, { freq: 4000, type: 'highpass', dur: 0.05, gain: 0.08, pan }); },
    crash(pan = 0) { if (!ctx) return; const t = now(); tone(t, 90, 40, 0.6, 0.7, { pan }); for (let i = 0; i < 16; i++) { const tt = t + Math.random() * 0.4; tone(tt, 200 + Math.random() * 300, 80, 0.07, 0.15, { type: 'triangle', pan }); } burst(t, { freq: 700, dur: 0.5, gain: 0.5, pan }); },
    dawn() { if (!ctx) return; const t = now(); [196, 247, 294, 392, 494].forEach((f, k) => { const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = f; const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t + k * 0.25); g.gain.linearRampToValueAtTime(0.07, t + k * 0.25 + 1.2); g.gain.exponentialRampToValueAtTime(0.0001, t + 7); o.connect(g).connect(comp); g.connect(verbIn); o.start(t + k * 0.25); o.stop(t + 7.2); }); },
    lose() { if (!ctx) return; const t = now(); [220, 207, 175, 147].forEach((f, k) => tone(t + k * 0.45, f, f * 0.98, 1.4, 0.14, { type: 'sawtooth', dest: verbIn })); tone(t, 60, 30, 3, 0.6); },
    hit(pan = 0) { if (!ctx) return; const t = now(); tone(t, 160, 70, 0.12, 0.35, { pan }); burst(t, { freq: 1200, type: 'bandpass', dur: 0.06, gain: 0.15, pan }); },
  };

  return {
    start, update, ...fx,
    get muted() { return muted; },
    setMuted(m) { muted = m; if (ctx) master.gain.setTargetAtTime(m ? 0 : 0.8, ctx.currentTime, 0.08); },
  };
}
