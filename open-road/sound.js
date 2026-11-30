'use strict';
// Open Road's sound, all synthesised: an engine that climbs through gears, tyres that squeal when they slide, rain,
// sirens, a horn, and one-shot thuds and chimes. Nothing plays until the first key or click (browsers require that).
function OrSound() {
  let ctx = null, on = true, master, eng, noise;
  const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
  const osc = (type, f, dst) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.connect(dst); o.start(); return o; };
  const gain = (v, dst) => { const n = ctx.createGain(); n.gain.value = v; n.connect(dst); return n; };
  const filter = (type, f, q, dst) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; n.connect(dst); return n; };
  const hiss = dst => { const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true; s.connect(dst); s.start(0, Math.random()); return s; };
  const to = (p, v, t = 0.06) => p.setTargetAtTime(v, ctx.currentTime, t);
  function start() {
    if (ctx || !AC) { if (ctx && ctx.state === 'suspended') ctx.resume(); return; }
    ctx = new AC(); master = gain(on ? 0.7 : 0, ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); { const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    eng = { out: gain(0, master) }; eng.lp = filter('lowpass', 400, 1.2, eng.out);
    eng.a = osc('sawtooth', 50, eng.lp); eng.b = osc('square', 25, gain(0.5, eng.lp)); eng.c = osc('sawtooth', 50.7, gain(0.5, eng.lp));   // two saws a hair apart beat like cylinders
    eng.squeal = gain(0, master); hiss(filter('bandpass', 1900, 6, eng.squeal));
    eng.gravel = gain(0, master); hiss(filter('lowpass', 500, 0.7, eng.gravel));
    eng.rain = gain(0, master); hiss(filter('highpass', 3000, 0.5, eng.rain));
    eng.siren = gain(0, master); eng.sirenOsc = osc('square', 700, filter('lowpass', 1800, 1, eng.siren));
    eng.horn = gain(0, master); osc('sawtooth', 392, eng.horn); osc('sawtooth', 494, eng.horn);
    // a little music box that never plays the same tune twice: a wandering pentatonic melody over slow bass notes, with an echo
    const echo = ctx.createDelay(1), back = gain(0.38, echo), tune = gain(0.5, master); echo.delayTime.value = 0.36; echo.connect(back); echo.connect(tune);
    const SCALE = [196, 220, 261.6, 293.7, 329.6, 392, 440, 523.3, 587.3, 659.3, 784]; let at = 5, beat = 0, next = ctx.currentTime + 0.5;
    const pluck = (hz, t, peak, dur, type) => { const g = ctx.createGain(), o = ctx.createOscillator(); o.type = type; o.frequency.value = hz; o.connect(g); g.connect(tune); g.connect(echo); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.start(t); o.stop(t + dur + 0.05); };
    setInterval(() => {
      while (ctx.state === 'running' && next < ctx.currentTime + 0.3) {
        if (Math.random() < (beat % 2 ? 0.45 : 0.8)) { at = Math.max(0, Math.min(SCALE.length - 1, at + [-2, -1, -1, 1, 1, 2, 3, -3][Math.random() * 8 | 0])); pluck(SCALE[at], next, 0.07, 1.4, 'triangle'); if (Math.random() < 0.2) pluck(SCALE[Math.min(SCALE.length - 1, at + 2)], next + 0.14, 0.04, 1.2, 'sine'); }
        if (beat % 8 === 0) pluck(SCALE[[2, 0, 3, 1][(beat >> 3) % 4]] / 2, next, 0.09, 2.6, 'sine');
        beat++; next += 0.3;
      }
    }, 100);
  }
  // One-shots: a burst of filtered noise and/or a tone with a quick attack and an exponential tail.
  const burst = (peak, dur, f0, f1) => { const g = gain(0, master), f = filter('lowpass', f0, 0.8, g), s = hiss(f), t = ctx.currentTime; f.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(peak, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.stop(t + dur + 0.05); };
  const ping = (peak, dur, type, f0, f1, delay = 0) => { const g = gain(0, master), o = osc(type, f0, g), t = ctx.currentTime + delay; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.stop(t + dur + 0.05); };
  return {
    start,
    toggle() { on = !on; if (ctx) to(master.gain, on ? 0.7 : 0); return on; },
    // called every frame with what the player's car is doing
    frame(s) {
      if (!ctx) return;
      const r = Math.min(1, s.speed / s.top) * 5, gear = Math.min(4, r | 0), rev = s.dead ? 0 : 0.25 + (r - gear) * 0.75, hz = 46 + rev * 95 + gear * 7;   // five gears: the note climbs, drops, climbs again
      to(eng.a.frequency, hz); to(eng.b.frequency, hz / 2); to(eng.c.frequency, hz * 1.012);
      to(eng.lp.frequency, 260 + rev * 900 + s.gas * 700 + (s.boost ? 900 : 0)); to(eng.out.gain, s.dead ? 0 : 0.028 + s.gas * 0.03 + rev * 0.016 + (s.boost ? 0.03 : 0));   // kept low, under the music
      to(eng.squeal.gain, s.road ? s.slide * 0.1 : 0); to(eng.gravel.gain, s.boost ? 0.1 : s.road ? 0 : Math.min(0.12, s.speed / 1500 + s.slide * 0.08));
      to(eng.rain.gain, s.rain * 0.05);
      to(eng.siren.gain, s.siren * 0.07, 0.2); eng.sirenOsc.frequency.setTargetAtTime((ctx.currentTime * 1.6 | 0) & 1 ? 880 : 660, ctx.currentTime, 0.02);
      to(eng.horn.gain, s.horn ? 0.07 : 0, 0.015);
    },
    crash(j) { if (!ctx) return; const k = Math.min(1, j / 220); burst(0.25 + k * 0.5, 0.25 + k * 0.3, 1600 + k * 1800, 90); ping(0.3 + k * 0.4, 0.22, 'sine', 110, 38); },
    knock() { if (ctx) { burst(0.22, 0.14, 2600, 300); ping(0.15, 0.1, 'triangle', 240, 90); } },
    cash() { if (ctx) { ping(0.14, 0.18, 'sine', 988, 988); ping(0.14, 0.3, 'sine', 1319, 1319, 0.09); } },
    door() { if (ctx) { burst(0.25, 0.09, 900, 120); ping(0.2, 0.08, 'sine', 150, 70); } },
  };
}
