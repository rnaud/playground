// Festival: sound, all synthesised. A crowd is noise shaped into vowels with a syllable's rhythm, so
// the murmur is three formant bands whose loudness wanders at speaking rates; how loud and how bright
// it is follows the density of people round the listener. On top: footsteps near the ground, the drum
// circle (positioned in space), the Tide Bell, the crowd's "ooh" and cheer when the lanterns go, and
// fireworks that arrive late by their distance.

export function createAudio() {
  let ctx = null, master, comp, muted = false, white, brown;
  let murmur, murmurLP, bands = [], drumBus, drumPan, bellPan, stepBus, windG;
  let nextBeat = 0, beat = 0, drumLevel = 0, state = { density: 0, moving: 0, height: 2, drums: 0 };

  const noise = (seconds, kind) => {
    const b = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate), d = b.getChannelData(0); let last = 0;
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; if (kind) { last = (last + 0.03 * w) / 1.03; d[i] = last * 3.2; } else d[i] = w; }
    return b;
  };
  const loop = (buf, rate = 1) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate; s.start(0, Math.random() * buf.duration); return s; };
  const env = (g, t, a, peak, d) => { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); };
  const panner = (x, y, z, ref = 12) => { const p = ctx.createPanner(); p.panningModel = 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = ref; p.rolloffFactor = 1.1; p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; return p; };

  function start() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ctx = new AC();
    comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.3;
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.85; comp.connect(master).connect(ctx.destination);
    white = noise(3, 0); brown = noise(4, 1);

    // night air
    const wf = ctx.createBiquadFilter(); wf.type = 'lowpass'; wf.frequency.value = 300; windG = ctx.createGain(); windG.gain.value = 0.05;
    loop(brown).connect(wf).connect(windG).connect(comp);

    // the murmur: formant bands, each breathing at its own syllable rate
    murmur = ctx.createGain(); murmur.gain.value = 0; murmurLP = ctx.createBiquadFilter(); murmurLP.type = 'lowpass'; murmurLP.frequency.value = 1800;
    murmur.connect(murmurLP).connect(comp);
    for (const [f, q, g, rate, r2] of [[280, 1.6, 1.0, 2.9, 0.23], [620, 1.8, 0.8, 4.3, 0.31], [1150, 2.2, 0.5, 5.7, 0.17], [2300, 2.5, 0.22, 7.1, 0.41]]) {
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q;
      const vg = ctx.createGain(); vg.gain.value = g * 0.6;
      const l1 = ctx.createOscillator(); l1.frequency.value = rate; const d1 = ctx.createGain(); d1.gain.value = g * 0.22; l1.connect(d1).connect(vg.gain); l1.start();
      const l2 = ctx.createOscillator(); l2.frequency.value = r2; const d2 = ctx.createGain(); d2.gain.value = f * 0.12; l2.connect(d2).connect(bp.frequency); l2.start();
      loop(brown, 0.8 + Math.random() * 0.5).connect(bp); loop(white, 0.9).connect(bp); bp.connect(vg).connect(murmur); bands.push(bp);
    }
    stepBus = ctx.createGain(); stepBus.gain.value = 0.5; stepBus.connect(comp);
    drumPan = panner(-125, 1.5, -55, 16); drumBus = ctx.createGain(); drumBus.gain.value = 0; drumBus.connect(drumPan).connect(comp);
    bellPan = panner(34, 40, 152, 60); bellPan.connect(comp);
    nextBeat = ctx.currentTime + 0.1;
  }

  function burst(t, { freq = 800, q = 0.8, type = 'lowpass', dur = 0.06, gain = 0.2, dest = comp, pan = 0 }) {
    const s = ctx.createBufferSource(); s.buffer = white;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); env(g, t, 0.004, gain, dur);
    const p = ctx.createStereoPanner(); p.pan.value = pan;
    s.connect(f).connect(g).connect(p).connect(dest); s.start(t, Math.random() * 2, dur + 0.1);
  }
  function thump(t, f0, f1, dur, gain, dest) {
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.7);
    const g = ctx.createGain(); env(g, t, 0.003, gain, dur); o.connect(g).connect(dest); o.start(t); o.stop(t + dur + 0.1);
  }

  // drums: 120 beats a minute, eight to the bar; a big drum on one and five, hands in between
  const PATTERN = [1, 0.25, 0.5, 0.25, 0.9, 0.3, 0.55, 0.45];
  function schedule() {
    while (nextBeat < ctx.currentTime + 0.15) {
      const k = beat % 16, acc = PATTERN[k % 8] * (k === 14 ? 1.3 : 1);
      if (drumLevel > 0.01) {
        if (k % 4 === 0) thump(nextBeat, 105, 48, 0.42, 0.9, drumBus);
        thump(nextBeat, 190 + (k % 3) * 35, 120, 0.16, 0.34 * acc, drumBus);
        burst(nextBeat, { freq: 2400, type: 'bandpass', q: 1.5, dur: 0.04, gain: 0.1 * acc, dest: drumBus });
        if (k % 2 === 1) thump(nextBeat + 0.125, 260, 170, 0.1, 0.14, drumBus);
      }
      nextBeat += 0.25; beat++;
    }
  }

  let stepAcc = 0;
  function update(dt, s, cam) {
    if (!ctx) return;
    Object.assign(state, s);
    const t = ctx.currentTime, low = Math.max(0, 1 - state.height / 70);
    const d = Math.min(1, state.density / 2.2);
    murmur.gain.setTargetAtTime(Math.min(0.62, (0.05 + d * 0.5) * (0.25 + 0.75 * low) * (state.hush ? 0.35 : 1)), t, 0.35);
    murmurLP.frequency.setTargetAtTime(600 + 2400 * low * (0.4 + 0.6 * d), t, 0.4);
    windG.gain.setTargetAtTime(0.04 + 0.1 * (1 - low), t, 0.8);
    drumLevel = state.drums; drumBus.gain.setTargetAtTime(state.drums * 1.1, t, 0.3);
    if (cam && ctx.listener.positionX) {
      const L = ctx.listener; L.positionX.value = cam.px; L.positionY.value = cam.py; L.positionZ.value = cam.pz;
      L.forwardX.value = cam.fx; L.forwardY.value = cam.fy; L.forwardZ.value = cam.fz; L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0;
    }
    // footsteps of the people within a few metres
    stepAcc += dt * Math.min(26, state.moving * 9) * low * low;
    while (stepAcc > 1) { stepAcc -= 1; burst(t + Math.random() * 0.03, { freq: 500 + Math.random() * 900, dur: 0.035 + Math.random() * 0.03, gain: 0.035 + Math.random() * 0.05, dest: stepBus, pan: Math.random() * 2 - 1 }); }
    schedule();
  }
  const step = () => { if (ctx) { burst(ctx.currentTime, { freq: 700, dur: 0.05, gain: 0.11, dest: stepBus }); thump(ctx.currentTime, 90, 60, 0.05, 0.05, stepBus); } };

  function bell(strength = 1) {
    if (!ctx) return;
    const t = ctx.currentTime, f0 = 73;
    for (const [m, a, d] of [[0.5, 0.5, 9], [1, 1, 7], [2.0, 0.55, 5], [2.41, 0.4, 3.6], [3.0, 0.3, 2.8], [4.2, 0.2, 1.8], [5.43, 0.14, 1.2], [6.8, 0.08, 0.8]]) {
      const o = ctx.createOscillator(); o.frequency.value = f0 * m * (1 + (Math.random() - 0.5) * 0.002);
      const g = ctx.createGain(); env(g, t, 0.006, 0.55 * a * strength, d); o.connect(g).connect(bellPan); o.start(t); o.stop(t + d + 0.3);
    }
    burst(t, { freq: 1500, type: 'bandpass', q: 0.7, dur: 0.12, gain: 0.5 * strength, dest: bellPan });
  }

  // the crowd as one voice: "ooh" is a low cluster through two formants; a cheer is bright ragged noise
  function ooh(size = 1) {
    if (!ctx) return;
    const t = ctx.currentTime, g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.3 * size, t + 1.6); g.gain.exponentialRampToValueAtTime(0.0001, t + 6.5);
    const f1 = ctx.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = 330; f1.Q.value = 5; const f2 = ctx.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 820; f2.Q.value = 6;
    f1.frequency.linearRampToValueAtTime(420, t + 3); f2.frequency.linearRampToValueAtTime(980, t + 3);
    const mix = ctx.createGain(); mix.connect(f1).connect(g); mix.connect(f2).connect(g); g.connect(comp);
    for (let k = 0; k < 9; k++) { const o = ctx.createOscillator(); o.type = 'sawtooth'; const f = (k < 5 ? 150 : 250) * (1 + (Math.random() - 0.5) * 0.16); o.frequency.setValueAtTime(f * 0.9, t); o.frequency.linearRampToValueAtTime(f * 1.12, t + 2.5); const og = ctx.createGain(); og.gain.value = 0.18; o.connect(og).connect(mix); o.start(t); o.stop(t + 7); }
    const s = ctx.createBufferSource(); s.buffer = brown; s.loop = true; const ng = ctx.createGain(); ng.gain.value = 1.3; s.connect(ng).connect(mix); s.start(t); s.stop(t + 7);
  }
  function cheer(size = 1, delay = 0) {
    if (!ctx) return;
    const t = ctx.currentTime + delay, g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.34 * size, t + 0.5); g.gain.exponentialRampToValueAtTime(0.0001, t + 5.5);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1500; bp.Q.value = 0.6; bp.frequency.linearRampToValueAtTime(2100, t + 1.2); bp.frequency.linearRampToValueAtTime(1300, t + 5);
    const s = ctx.createBufferSource(); s.buffer = white; s.loop = true;
    const wob = ctx.createOscillator(); wob.frequency.value = 6.3; const wd = ctx.createGain(); wd.gain.value = 0.25; const vg = ctx.createGain(); vg.gain.value = 0.8; wob.connect(wd).connect(vg.gain);
    s.connect(bp).connect(vg).connect(g).connect(comp); s.start(t); s.stop(t + 6); wob.start(t); wob.stop(t + 6);
    for (let k = 0; k < 7; k++) { const tt = t + 0.2 + Math.random() * 2.5, o = ctx.createOscillator(); o.type = 'triangle'; const f = 500 + Math.random() * 500; o.frequency.setValueAtTime(f, tt); o.frequency.exponentialRampToValueAtTime(f * 1.7, tt + 0.5); const og = ctx.createGain(); env(og, tt, 0.15, 0.03 * size, 0.6); const p = ctx.createStereoPanner(); p.pan.value = Math.random() * 2 - 1; o.connect(og).connect(p).connect(comp); o.start(tt); o.stop(tt + 1); }
  }
  // a shell bursting dist metres away: the sound sets off now and gets here at the speed of sound
  function firework(dist, big = 1) {
    if (!ctx) return;
    const t = ctx.currentTime + dist / 343, k = big / (1 + dist / 260);
    thump(t, 70, 30, 0.9, 0.95 * k, comp);
    burst(t, { freq: 160, dur: 1.1, gain: 0.9 * k });
    burst(t + 0.02, { freq: 900, type: 'bandpass', q: 0.5, dur: 0.25, gain: 0.3 * k });
    for (let i = 0; i < 16; i++) burst(t + 0.25 + Math.random() * 1.4, { freq: 3500 + Math.random() * 3000, type: 'highpass', dur: 0.02, gain: 0.07 * k * Math.random(), pan: Math.random() * 2 - 1 });
  }

  return {
    start, update, step, bell, ooh, cheer, firework,
    get muted() { return muted; }, get running() { return !!ctx; },
    setMuted(m) { muted = m; if (ctx) master.gain.setTargetAtTime(m ? 0 : 0.85, ctx.currentTime, 0.08); },
  };
}
