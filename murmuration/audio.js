// Murmuration: sound, all synthesised. Wind over the marsh, the soft rushing roar of a great many wings
// (its loudness and pitch follow how much flock is near and how alarmed it is), and the falcon's own
// air in a stoop.

export function createAudio() {
  let ctx = null, master, wind, windF, flock, flockF, flockHi, flockHiG, trem, tremDepth, rush, rushF, muted = false;

  function noiseBuffer(seconds, brown) {
    const b = ctx.createBuffer(2, ctx.sampleRate * seconds, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c); let last = 0;
      for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; if (brown) { last = (last + 0.03 * w) / 1.03; d[i] = last * 3.2; } else d[i] = w; }
    }
    return b;
  }
  const loop = (buf) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.start(); return s; };

  function start() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.9; master.connect(ctx.destination);
    const white = noiseBuffer(3, false), brown = noiseBuffer(4, true);

    // wind: brown noise through a slowly breathing low-pass
    windF = ctx.createBiquadFilter(); windF.type = 'lowpass'; windF.frequency.value = 380; windF.Q.value = 0.4;
    wind = ctx.createGain(); wind.gain.value = 0.0;
    loop(brown).connect(windF).connect(wind).connect(master);
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.08; const lfoG = ctx.createGain(); lfoG.gain.value = 110; lfo.connect(lfoG).connect(windF.frequency); lfo.start();

    // the flock: a band of noise with a fast flutter on it, plus an airy top
    flockF = ctx.createBiquadFilter(); flockF.type = 'bandpass'; flockF.frequency.value = 900; flockF.Q.value = 0.55;
    flock = ctx.createGain(); flock.gain.value = 0;
    const tremG = ctx.createGain(); tremG.gain.value = 1;
    trem = ctx.createOscillator(); trem.type = 'triangle'; trem.frequency.value = 11.5; tremDepth = ctx.createGain(); tremDepth.gain.value = 0.18; trem.connect(tremDepth).connect(tremG.gain); trem.start();
    loop(white).connect(flockF).connect(tremG).connect(flock).connect(master);
    flockHi = ctx.createBiquadFilter(); flockHi.type = 'highpass'; flockHi.frequency.value = 3200; flockHiG = ctx.createGain(); flockHiG.gain.value = 0;
    loop(white).connect(flockHi).connect(flockHiG).connect(master);

    // falcon: tight band of rushing air
    rushF = ctx.createBiquadFilter(); rushF.type = 'bandpass'; rushF.frequency.value = 600; rushF.Q.value = 1.1;
    rush = ctx.createGain(); rush.gain.value = 0;
    loop(white).connect(rushF).connect(rush).connect(master);
  }

  // near: 0..1 how much flock is around the listener; alarm: 0..1; speed: m/s of the falcon (0 when watching)
  function set({ near, alarm, speed, evening }) {
    if (!ctx) return;
    const t = ctx.currentTime, k = 0.25;
    wind.gain.setTargetAtTime(0.16 + evening * 0.05, t, 1.5);
    flock.gain.setTargetAtTime(Math.min(0.75, near * 0.42 * (1 + alarm * 0.9)), t, k);
    flockF.frequency.setTargetAtTime(650 + near * 450 + alarm * 1300, t, k);
    flockHiG.gain.setTargetAtTime(Math.min(0.2, near * 0.07 + alarm * near * 0.12), t, k);
    trem.frequency.setTargetAtTime(10.5 + alarm * 6, t, k);
    tremDepth.gain.setTargetAtTime(0.12 + near * 0.2, t, k);
    const s = Math.max(0, (speed - 20) / 76);
    rush.gain.setTargetAtTime(Math.min(0.6, Math.pow(s, 1.4) * 0.7 + (speed > 0 ? 0.03 : 0)), t, 0.12);
    rushF.frequency.setTargetAtTime(480 + s * 1700, t, 0.12);
  }

  return {
    start, set,
    get muted() { return muted; },
    setMuted(m) { muted = m; if (ctx) master.gain.setTargetAtTime(m ? 0 : 0.9, ctx.currentTime, 0.08); },
  };
}
