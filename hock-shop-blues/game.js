'use strict';
// Hock Shop Blues — a tiny cartoon-modern RPG, New York 1934.
// Everything is drawn with wobbly ink paths that "boil" a few times a second,
// flat off-register colour fills, and a mottled paper texture multiplied on top.
(() => {
const cv = document.getElementById('game');
const g = cv.getContext('2d');
const W = 960, H = 540, FLOOR = 452;
const INK = '#3a2117';
const C = {
  cream:'#f7e8cf', peach:'#f2c6a0', blue:'#8db6e8', coral:'#e6603f', red:'#e2553c', mustard:'#e5b14e',
  teal:'#5fa79b', mint:'#b9dcc5', brown:'#6b3d2a', choc:'#4a2a1e', plum:'#8a5068', skin:'#f4cba7',
  skinD:'#c48a5e', skinDD:'#8a5538', olive:'#a3a25f', green:'#6f9a5a', lilac:'#b6a2cc', white:'#fbf3e4',
  gold:'#e9b949', black:'#2a1912', pink:'#f0a7a0', navy:'#3c4f7a', sky:'#f5d6a4',
};
const FONT = '"Futura","Futura PT","Century Gothic","Avenir Next","Trebuchet MS",sans-serif';

// ---------- seeded random + boiling jitter ----------
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
let boil = 0;
function hh(a, b) { const s = Math.sin(a * 12.9898 + b * 78.233 + boil * 4.123) * 43758.5453; return s - Math.floor(s); }
function J(x, y, a) { return [x + (hh(x, y) - .5) * 2 * a, y + (hh(y + 7.7, x + 3.3) - .5) * 2 * a]; }

function poly(pts, closed = true, smooth = false, amp = 1.2) {
  g.beginPath();
  const n = pts.length;
  if (smooth) {
    const p = pts.map(q => J(q[0], q[1], amp));
    if (closed) {
      g.moveTo((p[n - 1][0] + p[0][0]) / 2, (p[n - 1][1] + p[0][1]) / 2);
      for (let i = 0; i < n; i++) { const a = p[i], b = p[(i + 1) % n]; g.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); }
      g.closePath();
    } else {
      g.moveTo(p[0][0], p[0][1]);
      for (let i = 1; i < n - 1; i++) { const a = p[i], b = p[i + 1]; g.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); }
      g.lineTo(p[n - 1][0], p[n - 1][1]);
    }
    return;
  }
  const segs = closed ? n : n - 1;
  const s = J(pts[0][0], pts[0][1], amp); g.moveTo(s[0], s[1]);
  for (let i = 0; i < segs; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    const k = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 28));
    for (let j = 1; j <= k; j++) { const t = j / k; const q = J(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, amp); g.lineTo(q[0], q[1]); }
  }
  if (closed) g.closePath();
}
// flat fill printed slightly off-register from its ink line
function shape(pts, fill, o = {}) {
  const amp = o.amp ?? 1.2, smooth = !!o.smooth;
  if (fill) {
    g.save(); g.translate(o.ox ?? 2.4, o.oy ?? -1.4);
    poly(pts, true, smooth, amp * .5);
    g.globalAlpha = o.alpha ?? 1; g.fillStyle = fill; g.fill(); g.restore();
  }
  if (o.line !== false) {
    poly(pts, true, smooth, amp);
    g.strokeStyle = o.stroke || INK; g.lineWidth = o.lw || 2; g.lineJoin = 'round'; g.lineCap = 'round'; g.stroke();
  }
}
function flat(pts, fill, smooth = false, alpha = 1) { poly(pts, true, smooth, .8); g.globalAlpha = alpha; g.fillStyle = fill; g.fill(); g.globalAlpha = 1; }
function ell(cx, cy, rx, ry, n = 12) { const p = []; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; p.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]); } return p; }
function rect(x, y, w, h) { return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]; }
function line(x1, y1, x2, y2, lw = 2, col = INK, amp = 1) { poly([[x1, y1], [x2, y2]], false, false, amp); g.strokeStyle = col; g.lineWidth = lw; g.lineCap = 'round'; g.stroke(); }
function curve(pts, lw = 2, col = INK, amp = 1) { poly(pts, false, true, amp); g.strokeStyle = col; g.lineWidth = lw; g.lineCap = 'round'; g.lineJoin = 'round'; g.stroke(); }
function limb(pts, col, w) { poly(pts, false, true, .8); g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = INK; g.lineWidth = w + 3.4; g.stroke(); g.strokeStyle = col; g.lineWidth = w; g.stroke(); }
function txt(s, x, y, size, col = INK, align = 'left', weight = 700) { g.font = `${weight} ${size}px ${FONT}`; g.textAlign = align; g.textBaseline = 'alphabetic'; g.fillStyle = col; g.fillText(s, x, y); }
// lettering with an off-register colour shadow, like a title card
function letter(s, x, y, size, col, shadow, align = 'center', spacing = 0) {
  g.save(); g.font = `800 ${size}px ${FONT}`; g.textAlign = align; if ('letterSpacing' in g) g.letterSpacing = spacing + 'px';
  g.fillStyle = shadow; g.fillText(s, x + size * .06, y + size * .05);
  g.fillStyle = col; g.fillText(s, x, y); g.restore();
}
function wrap(s, maxW, size) {
  g.font = `600 ${size}px ${FONT}`; const out = []; let cur = '';
  for (const w of s.split(' ')) { const t = cur ? cur + ' ' + w : w; if (g.measureText(t).width > maxW && cur) { out.push(cur); cur = w; } else cur = t; }
  if (cur) out.push(cur); return out;
}
const rand = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const pick = a => a[Math.floor(Math.random() * a.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const money = c => (c < 0 ? '-$' : '$') + (Math.abs(c) / 100).toFixed(2);

// ---------- paper + vignette ----------
const paper = (() => {
  const c = document.createElement('canvas'); c.width = W; c.height = H; const p = c.getContext('2d'); const r = mulberry(11);
  p.fillStyle = '#fff'; p.fillRect(0, 0, W, H);
  for (let i = 0; i < 320; i++) {
    const x = r() * W, y = r() * H, rad = 12 + r() * 70; const gr = p.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, `rgba(150,85,55,${.04 + r() * .08})`); gr.addColorStop(1, 'rgba(150,85,55,0)'); p.fillStyle = gr; p.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  for (let i = 0; i < 700; i++) {
    const x = r() * W, y = r() * H, l = 8 + r() * 60; p.strokeStyle = `rgba(120,65,40,${.03 + r() * .07})`; p.lineWidth = .5 + r() * 2.5;
    p.beginPath(); p.moveTo(x, y); p.lineTo(x + l, y + (r() - .5) * 8); p.stroke();
  }
  for (let i = 0; i < 6000; i++) { p.fillStyle = `rgba(90,45,25,${r() * .2})`; p.fillRect(r() * W, r() * H, 1 + r() * 1.6, 1 + r() * 1.6); }
  return c;
})();
const vignette = (() => {
  const c = document.createElement('canvas'); c.width = W; c.height = H; const p = c.getContext('2d');
  const gr = p.createRadialGradient(W / 2, H / 2, H * .35, W / 2, H / 2, H * .95);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(150,110,95,1)'); p.fillStyle = gr; p.fillRect(0, 0, W, H); return c;
})();
function paperPass(off) {
  g.globalCompositeOperation = 'multiply';
  const o = ((off % W) + W) % W; g.drawImage(paper, -o, 0); g.drawImage(paper, W - o, 0);
  g.drawImage(vignette, 0, 0);
  g.globalCompositeOperation = 'source-over';
}

// ---------- audio: walking bass, brushes, piano stabs ----------
let AC = null, master = null, noiseBuf = null, musicOn = true, nextBeat = 0, step = 0, tempo = 120;
const mtof = n => 440 * Math.pow(2, (n - 69) / 12);
const BASS = [41, 45, 48, 51, 46, 50, 53, 50, 41, 43, 45, 48, 48, 46, 45, 43];
const CHORDS = [[57, 60, 63], [56, 62, 65], [57, 60, 63], [58, 64, 67]];
function audioInit() {
  if (AC) return;
  try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
  master = AC.createGain(); master.gain.value = .45; master.connect(AC.destination);
  noiseBuf = AC.createBuffer(1, AC.sampleRate * .5, AC.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  nextBeat = AC.currentTime + .1;
}
function tone(f, t, dur, type, gain, attack = .006) {
  const o = AC.createOscillator(), v = AC.createGain(); o.type = type; o.frequency.value = f;
  v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(gain, t + attack); v.gain.exponentialRampToValueAtTime(.0001, t + dur);
  o.connect(v).connect(master); o.start(t); o.stop(t + dur + .05); return o;
}
function noise(t, dur, gain, freq, type = 'highpass') {
  const s = AC.createBufferSource(); s.buffer = noiseBuf; const f = AC.createBiquadFilter(); f.type = type; f.frequency.value = freq;
  const v = AC.createGain(); v.gain.setValueAtTime(gain, t); v.gain.exponentialRampToValueAtTime(.0001, t + dur);
  s.connect(f).connect(v).connect(master); s.start(t); s.stop(t + dur + .02);
}
function horn(n, t, dur, gain = .07) {
  const o = AC.createOscillator(), f = AC.createBiquadFilter(), v = AC.createGain(), lfo = AC.createOscillator(), lg = AC.createGain();
  o.type = 'sawtooth'; o.frequency.value = mtof(n); f.type = 'lowpass'; f.frequency.value = 1800; f.Q.value = 3;
  lfo.frequency.value = 5.5; lg.gain.value = mtof(n) * .012; lfo.connect(lg).connect(o.frequency);
  v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(gain, t + .03); v.gain.setValueAtTime(gain, t + dur * .7); v.gain.exponentialRampToValueAtTime(.0001, t + dur);
  o.connect(f).connect(v).connect(master); o.start(t); lfo.start(t); o.stop(t + dur + .05); lfo.stop(t + dur + .05);
}
function music() {
  if (!AC || !musicOn) { if (AC) nextBeat = AC.currentTime + .05; return; }
  const spb = 60 / tempo;
  if (nextBeat < AC.currentTime) nextBeat = AC.currentTime + .02;
  while (nextBeat < AC.currentTime + .2) {
    const t = nextBeat, b = step % 4;
    tone(mtof(BASS[step % 16]), t, spb * .9, 'triangle', .32);
    tone(mtof(BASS[step % 16] + 12), t, spb * .4, 'sine', .06);
    noise(t, b % 2 ? .1 : .16, b % 2 ? .05 : .035, 7000);
    if (b % 2) {
      noise(t + spb * 2 / 3, .08, .03, 8000);
      noise(t, .18, .025, 2500, 'bandpass');
      for (const n of CHORDS[Math.floor(step / 4) % 4]) tone(mtof(n), t, .22, 'sine', .035);
    }
    nextBeat += spb; step++;
  }
}
const sfx = {
  blip() { if (AC && musicOn) tone(900 + Math.random() * 200, AC.currentTime, .03, 'square', .012); },
  coin() { if (!AC) return; const t = AC.currentTime; tone(1318, t, .12, 'square', .05); tone(1760, t + .09, .25, 'square', .05); },
  hit() { if (!AC) return; const t = AC.currentTime; noise(t, .18, .25, 400, 'lowpass'); tone(110, t, .15, 'sine', .2); },
  miss() { if (!AC) return; const t = AC.currentTime; tone(300, t, .2, 'triangle', .1); tone(220, t + .12, .3, 'triangle', .1); },
  heal() { if (!AC) return; const t = AC.currentTime; [72, 76, 79].forEach((n, i) => tone(mtof(n), t + i * .07, .25, 'sine', .07)); },
  door() { if (!AC) return; const t = AC.currentTime; noise(t, .25, .12, 900, 'bandpass'); },
  fanfare() { if (!AC) return; const t = AC.currentTime + .05; [[65, 0, .2], [69, .2, .2], [72, .4, .2], [77, .6, .7], [76, 1.35, .15], [77, 1.5, 1.2]].forEach(([n, s, d]) => horn(n, t + s, d, .08)); },
  lick() { if (!AC) return; const t = AC.currentTime; [[72, 0, .12], [75, .12, .12], [77, .24, .12], [79, .36, .4]].forEach(([n, s, d]) => horn(n, t + s, d, .06)); },
};

// ---------- characters ----------
const BODY = {
  pear: { hip: -52, smooth: true, pts: [[-6, -142], [8, -142], [22, -112], [31, -76], [25, -50], [-24, -48], [-31, -78], [-20, -114]], head: [4, -160], sh: [4, -132] },
  tall: { hip: -74, smooth: false, pts: [[-9, -152], [10, -152], [15, -118], [14, -76], [-13, -74], [-15, -118]], head: [2, -170], sh: [3, -144] },
  round: { hip: -34, smooth: true, pts: ell(0, -80, 32, 48, 14), head: [4, -142], sh: [6, -114] },
  dress: { hip: -40, smooth: false, pts: [[-7, -120], [7, -120], [11, -98], [34, -40], [30, -35], [-30, -35], [-34, -40], [-11, -98]], head: [3, -138], sh: [3, -114] },
};
const MO = { type: 'pear', coat: C.blue, skin: C.skin, nose: 'long', hat: 'fedora', hatC: C.coral, hand: C.coral, eyes: 'closed', sc: 1, lapel: true };
const DOT = { type: 'dress', coat: C.red, top: C.black, legs: C.black, skin: C.skin, nose: 'button', hat: 'wide', hatC: C.coral, hair: C.black, eyes: 'closed', cheek: true, sc: .95 };
const RUDY = { type: 'pear', coat: C.mustard, pants: C.brown, skin: C.skinDD, nose: 'round', hat: 'none', hair: C.black, hand: C.skinDD, eyes: 'closed', sc: 1, lapel: true };
const SAL = { type: 'pear', coat: C.olive, pants: C.brown, skin: C.skin, nose: 'button', hat: 'cap', hatC: C.brown, eyes: 'dot', sc: .66, prop: 'papers' };
const MRSK = { type: 'round', coat: C.plum, legs: C.black, skin: C.skin, nose: 'round', hat: 'scarf', hatC: C.mustard, eyes: 'closed', cheek: true, sc: .88, apron: C.cream };
const EDDIE = { type: 'tall', coat: C.green, skin: C.skin, nose: 'hook', hat: 'fedora', hatC: C.black, eyes: 'dot', sc: 1.02, prop: 'toothpick', stripes: true };
const GUS = { type: 'round', coat: C.white, legs: C.choc, skin: C.skinD, nose: 'round', hat: 'chef', eyes: 'closed', sc: 1.05, apron: C.cream, hand: C.skinD };
const LOU = { type: 'tall', coat: C.lilac, skin: C.skin, nose: 'long', hat: 'visor', hatC: C.green, eyes: 'dot', sc: .98, prop: 'cards' };
const PINKUS = { type: 'pear', coat: C.navy, pants: C.choc, skin: C.skin, nose: 'hook', hat: 'fedora', hatC: C.brown, eyes: 'dot', glasses: true, sc: .9, prop: 'paper' };
const FELD = { type: 'pear', coat: C.brown, pants: C.choc, skin: C.skin, nose: 'long', hat: 'bald', hair: C.white, eyes: 'dot', glasses: true, sc: .92 };
const AUGIE = { type: 'round', coat: C.coral, legs: C.navy, skin: C.skinDD, nose: 'round', hat: 'fedora', hatC: C.mustard, hand: C.skinDD, eyes: 'closed', sc: 1.08, prop: 'trumpet' };
const PAIR2A = { type: 'pear', coat: C.teal, pants: C.choc, skin: C.skinD, nose: 'long', hat: 'none', hair: C.black, hand: C.skinD, eyes: 'closed', sc: .95 };
const PAIR2B = { type: 'dress', coat: C.mustard, top: C.navy, legs: C.black, skin: C.skinDD, nose: 'button', hat: 'none', hair: C.black, eyes: 'closed', cheek: true, sc: .9 };

function person(s, x, y, dir, t, pose = 'idle', moving = false) {
  const B = BODY[s.type]; const T = Math.floor(t * 8) / 8; // animate "on twos"
  g.save(); g.translate(x, y);
  g.fillStyle = 'rgba(80,35,20,.22)'; g.beginPath(); g.ellipse(0, 2, 36 * s.sc, 6 * s.sc, 0, 0, 7); g.fill();
  g.scale(dir * s.sc, s.sc);
  const ph = T * Math.PI * 2 * 1.8, dph = T * Math.PI * 2 * (tempo / 60) / 2;
  const bob = moving ? -Math.abs(Math.sin(ph)) * 4 : pose === 'dance' ? -Math.abs(Math.sin(dph)) * 9 : pose === 'play' ? Math.sin(T * 5) * 2 : Math.sin(T * 3) * 1.2;
  const legC = s.legs || s.pants || s.coat;
  for (const i of [0, 1]) {
    const hx = i ? 7 : -5; const o = i ? Math.PI : 0;
    const sw = moving ? Math.sin(ph + o) * 16 : pose === 'dance' ? Math.sin(dph + o) * 13 : 0;
    const lift = moving ? Math.max(0, Math.cos(ph + o)) * 7 : pose === 'dance' ? Math.max(0, Math.sin(dph + o)) * 15 : 0;
    const fx = hx + sw, fy = -lift, hy = B.hip + bob;
    limb([[hx, hy], [(hx + fx) / 2 + 6, (hy + fy) / 2], [fx, fy]], legC, s.type === 'dress' ? 2.4 : 5.5);
    flat([[fx - 4, fy - 5], [fx + 13, fy], [fx - 4, fy + 1]], INK);
  }
  g.translate(0, bob);
  arm(s, B, T, pose, moving, ph, 0);
  shape(B.pts, s.coat, { smooth: B.smooth, lw: 2.2 });
  if (s.top) shape([[-8, -121], [8, -121], [12, -95], [-12, -95]], s.top, { amp: .6 });
  if (s.stripes) for (const sx of [-7, 0, 7]) line(sx, -146, sx * 1.1, -80, 1, 'rgba(58,33,23,.55)', .6);
  if (s.apron) shape(s.type === 'round' ? [[4, -105], [26, -100], [28, -48], [2, -40]] : [[0, -110], [20, -105], [24, -55], [2, -50]], s.apron, { amp: .7, lw: 1.6 });
  if (s.lapel) { curve([[-2, -140], [6, -120], [10, -98]], 1.5); curve([[10, -140], [12, -122]], 1.5); g.fillStyle = INK; g.beginPath(); g.arc(14, -92, 1.8, 0, 7); g.arc(16, -78, 1.8, 0, 7); g.fill(); }
  head(s, B.head[0], B.head[1], T, pose);
  arm(s, B, T, pose, moving, ph, 1);
  if (s.prop === 'papers' && pose !== 'talk') { shape(rect(4, -110, 26, 30), C.cream, { amp: .6, lw: 1.6 }); line(8, -100, 26, -100, 1); line(8, -94, 22, -94, 1); }
  if (s.prop === 'paper') { shape([[10, -150], [44, -146], [42, -100], [8, -104]], C.cream, { amp: .6, lw: 1.6 }); for (let k = 0; k < 4; k++) line(14, -140 + k * 9, 38, -137 + k * 9, 1); }
  if (s.prop === 'cards' && pose !== 'talk') for (let k = 0; k < 4; k++) { g.save(); g.translate(28, -96); g.rotate(-.5 + k * .3); shape(rect(-5, -20, 10, 16), k % 2 ? C.white : C.cream, { amp: .3, lw: 1.2 }); g.restore(); }
  if (pose === 'play' || (s.prop === 'trumpet' && pose !== 'talk' && pose !== 'clap')) trumpet(B.head[0] + 10, B.head[1] + 9, pose === 'play' ? -.18 + Math.sin(T * 4) * .05 : .9, pose === 'play' ? 1 : .8);
  g.restore();
}
function handPos(B, T, pose, moving, ph, i) {
  const [sx, sy] = B.sh;
  if (pose === 'play') return i ? [sx + 30, sy - 4] : [sx + 20, sy + 2];
  if (pose === 'talk' && i) return [sx + 30, sy - 2 + Math.sin(T * 5) * 9];
  if (pose === 'clap') return [sx + 24 + (i ? 0 : 6) * Math.abs(Math.sin(T * 9)), sy + 4 + (i ? 0 : -3)];
  if (pose === 'dance') return i ? [sx + 32, sy - 22 + Math.sin(T * 6) * 6] : [sx - 28, sy - 10 - Math.sin(T * 6) * 6];
  if (pose === 'hold' && i) return [sx + 24, sy + 26];
  const sw = moving ? Math.sin(ph + (i ? Math.PI : 0)) * 14 : 0;
  return [sx + 4 + sw, sy + 50];
}
function arm(s, B, T, pose, moving, ph, i) {
  const [sx, sy] = B.sh; const [hx, hy] = handPos(B, T, pose, moving, ph, i);
  limb([[sx, sy], [(sx + hx) / 2 - 5, (sy + hy) / 2 + 7], [hx, hy]], s.coat, s.type === 'dress' ? 3.5 : 5);
  shape(ell(hx, hy, 5.5, 5.5, 8), s.hand || s.skin, { smooth: true, lw: 1.6, amp: .5, ox: 1.5, oy: -1 });
}
function head(s, hx, hy, T) {
  if (s.hair && s.type === 'dress') shape([[hx - 13, hy - 12], [hx + 6, hy - 15], [hx - 4, hy + 18], [hx - 20, hy + 30], [hx - 22, hy + 4]], s.hair, { smooth: true, lw: 1.6 });
  shape(ell(hx, hy, 13, 16, 12), s.skin, { smooth: true, lw: 2 });
  if (s.hat === 'bald' && s.hair) shape(ell(hx - 11, hy - 1, 5, 8, 8), s.hair, { smooth: true, lw: 1.4 });
  if (s.nose === 'long') shape([[hx + 9, hy - 5], [hx + 33, hy + 5], [hx + 9, hy + 6]], s.skin, { amp: .5, lw: 1.8 });
  else if (s.nose === 'hook') shape([[hx + 9, hy - 7], [hx + 24, hy + 1], [hx + 19, hy + 9], [hx + 9, hy + 6]], s.skin, { amp: .5, lw: 1.8 });
  else if (s.nose === 'round') shape(ell(hx + 14, hy + 2, 6, 5, 8), s.skin, { smooth: true, amp: .4, lw: 1.8 });
  else shape(ell(hx + 12, hy + 1, 3.5, 3, 8), s.skin, { smooth: true, amp: .3, lw: 1.6 });
  const blink = s.eyes === 'dot' && Math.floor(T * 8) % 29 === 0;
  g.strokeStyle = INK; g.lineWidth = 1.8; g.fillStyle = INK;
  if (s.eyes === 'closed' || blink) { g.beginPath(); g.arc(hx + 5, hy - 6, 3.6, Math.PI * .15, Math.PI * .85); g.stroke(); }
  else { g.beginPath(); g.arc(hx + 5, hy - 4, 2.2, 0, 7); g.fill(); }
  if (s.glasses) { g.beginPath(); g.arc(hx + 5, hy - 4, 5.5, 0, 7); g.stroke(); line(hx - 1, hy - 5, hx - 12, hy - 7, 1.4); }
  g.beginPath(); g.arc(hx + 6, hy + 7, 4.5, Math.PI * .15, Math.PI * .8); g.stroke();
  if (s.cheek) { g.fillStyle = 'rgba(230,96,63,.45)'; g.beginPath(); g.arc(hx + 1, hy + 4, 4.5, 0, 7); g.fill(); }
  if (s.prop === 'toothpick') line(hx + 10, hy + 9, hx + 22, hy + 6, 1.6, C.mustard);
  switch (s.hat) {
    case 'fedora': shape([[hx - 12, hy - 11], [hx + 13, hy - 11], [hx + 10, hy - 27], [hx + 1, hy - 23], [hx - 10, hy - 27]], s.hatC, { amp: .7 }); shape(ell(hx + 1, hy - 11, 23, 3.5, 10), s.hatC, { smooth: true, amp: .5 }); break;
    case 'cap': shape(ell(hx - 1, hy - 11, 15, 8, 10), s.hatC, { smooth: true }); shape([[hx + 8, hy - 13], [hx + 25, hy - 8], [hx + 8, hy - 6]], s.hatC, { amp: .4 }); break;
    case 'wide': g.save(); g.translate(hx + 3, hy - 13); g.rotate(-.2); shape(ell(0, -6, 11, 8, 10), s.hatC, { smooth: true }); shape(ell(0, 0, 33, 5, 12), s.hatC, { smooth: true }); g.restore(); break;
    case 'chef': shape(ell(hx - 1, hy - 30, 16, 15, 10), C.white, { smooth: true }); shape(rect(hx - 11, hy - 22, 22, 10), C.white, { amp: .5 }); break;
    case 'scarf': shape([[hx - 17, hy + 8], [hx - 16, hy - 12], [hx, hy - 19], [hx + 12, hy - 13], [hx + 10, hy - 7], [hx - 4, hy - 7], [hx - 8, hy + 14]], s.hatC, { smooth: true }); break;
    case 'visor': shape(ell(hx - 2, hy - 12, 12, 5, 8), C.black, { smooth: true, lw: 1.5 }); shape([[hx - 10, hy - 13], [hx + 27, hy - 11], [hx + 12, hy - 6], [hx - 10, hy - 8]], s.hatC, { amp: .4, alpha: .85 }); break;
    case 'none': if (s.hair) shape(ell(hx - 2, hy - 11, 13, 6, 10), s.hair, { smooth: true, lw: 1.6 }); break;
  }
}
function trumpet(x, y, ang, sc) {
  g.save(); g.translate(x, y); g.rotate(ang); g.scale(sc, sc);
  limb([[0, 0], [46, 0]], C.gold, 3);
  for (const vx of [16, 22, 28]) line(vx, -1, vx, -9, 2.2);
  shape(rect(14, 1, 18, 6), C.gold, { amp: .3, lw: 1.4 });
  shape([[44, -3], [62, -13], [64, 13], [44, 3]], C.gold, { amp: .4, lw: 1.8 });
  g.restore();
}

// ---------- props ----------
function chair(x, y, s = 1, dir = 1) {
  g.save(); g.translate(x, y); g.scale(s * dir, s);
  flat([[-22, 4], [24, 4], [30, -4], [-28, -4]], 'rgba(74,42,30,.25)');
  flat([[-14, -46], [14, -46], [14, -40], [-14, -40]], C.choc);
  flat([[-14, -46], [-8, -46], [-8, 0], [-14, 0]], C.choc); flat([[10, -46], [15, -46], [15, 0], [10, 0]], C.choc);
  flat([[-14, -90], [-6, -92], [-6, -46], [-14, -46]], C.choc); flat([[-14, -92], [-2, -94], [-2, -86], [-14, -84]], C.choc);
  g.restore();
}
function table(x, y, w = 90, col = C.choc) {
  flat([[x - w / 2 - 10, y + 4], [x + w / 2 + 14, y + 4], [x + w / 2 + 20, y - 4], [x - w / 2 - 14, y - 4]], 'rgba(74,42,30,.25)');
  flat(rect(x - w / 2, y - 62, w, 10), col);
  flat(rect(x - w / 2 + 6, y - 54, 7, 54), col); flat(rect(x + w / 2 - 13, y - 54, 7, 54), col);
}
function lamppost(x) {
  flat(rect(x - 4, 250, 8, 200), C.choc); flat([[x - 10, 452], [x + 10, 452], [x + 6, 420], [x - 6, 420]], C.choc);
  shape([[x - 13, 230], [x + 13, 230], [x + 9, 254], [x - 9, 254]], '#f8e1a3', { lw: 2 }); flat([[x - 16, 230], [x + 16, 230], [x, 216]], C.choc);
}

// ---------- the city ----------
const rng = mulberry(1934);
const BLD = []; { let x = -20; const cols = ['#e49a7a', '#d98e6e', '#e8ad7a', '#cf8a74', '#e7a283', '#d99a65', '#dc8c7f'];
  while (x < 2500) { const w = 260 + Math.floor(rng() * 140); const b = { x, w, top: 112 + Math.floor(rng() * 60), c: cols[BLD.length % cols.length], fire: rng() < .6, win: [] };
    const fl = Math.floor((300 - b.top) / 58) + 1, cols2 = Math.max(2, Math.floor((w - 40) / 64));
    for (let f = 0; f < fl; f++) for (let c = 0; c < cols2; c++) b.win.push({ f, c, k: rng(), face: rng() < .07 });
    b.cols = cols2; b.fl = fl; BLD.push(b); x += w; } }
const SKY = []; { const r = mulberry(5); let x = -40; while (x < 1500) { const w = 40 + r() * 80, h = 80 + r() * 160; SKY.push({ x, w, h, kind: r() < .15 ? 'spire' : r() < .3 ? 'step' : 'box' }); x += w + r() * 20; } }

function drawBuilding(b) {
  const bot = 400;
  shape(rect(b.x, b.top, b.w, bot - b.top + 6), b.c, { lw: 2.2, ox: 0, oy: 0 });
  shape(rect(b.x - 6, b.top - 12, b.w + 12, 14), C.choc, { lw: 1.8, ox: 0, oy: 0 });
  const gap = (b.w - 60) / Math.max(1, b.cols - 1);
  for (const w of b.win) {
    const wx = b.x + 30 + w.c * gap - 14, wy = b.top + 26 + w.f * 58;
    if (wy > 300) continue;
    const col = w.k < .25 ? '#f8e3a8' : w.k < .55 ? C.choc : w.k < .75 ? C.blue : '#f3d7b5';
    shape(rect(wx, wy, 28, 40), col, { lw: 1.6, amp: .8 });
    if (w.k > .55 && w.k < .75) flat(rect(wx + 2, wy + 2, 24, 14), C.coral);
    line(wx + 14, wy, wx + 14, wy + 40, 1.2); line(wx, wy + 20, wx + 28, wy + 20, 1.2);
    if (w.face) { shape(ell(wx + 14, wy + 26, 7, 8, 8), C.skin, { smooth: true, lw: 1.3 }); g.fillStyle = INK; g.beginPath(); g.arc(wx + 16, wy + 24, 1.4, 0, 7); g.fill(); }
    if (b.fire && w.c === b.cols - 1) {
      const fx = wx - 18, fy = wy + 44;
      line(fx, fy, fx + 70, fy, 2.4); line(fx, fy - 14, fx + 70, fy - 14, 1.3);
      for (let k = 0; k <= 70; k += 10) line(fx + k, fy, fx + k, fy - 14, 1);
      if (w.f < b.fl - 1 && wy + 58 <= 300) line(fx + 8, fy, fx + 60, fy + 58, 1.6);
    }
  }
}
function drawSkyline(cam) {
  g.save(); g.translate(-cam * .18, 0);
  for (const s of SKY) {
    const x = s.x, b = 300, top = b - s.h;
    let pts;
    if (s.kind === 'spire') pts = [[x, b], [x, top + 40], [x + s.w * .2, top + 30], [x + s.w * .35, top + 6], [x + s.w * .5, top - 40], [x + s.w * .65, top + 6], [x + s.w * .8, top + 30], [x + s.w, top + 40], [x + s.w, b]];
    else if (s.kind === 'step') pts = [[x, b], [x, top + 40], [x + s.w * .15, top + 40], [x + s.w * .15, top + 15], [x + s.w * .35, top + 15], [x + s.w * .35, top - 10], [x + s.w * .48, top - 10], [x + s.w * .5, top - 50], [x + s.w * .52, top - 10], [x + s.w * .65, top - 10], [x + s.w * .65, top + 15], [x + s.w * .85, top + 15], [x + s.w * .85, top + 40], [x + s.w, top + 40], [x + s.w, b]];
    else pts = rect(x, top, s.w, s.h);
    shape(pts, '#ebb796', { lw: 1.5, amp: .8, ox: 4, oy: -3 });
  }
  g.restore();
}
let trainX = -2000, trainWait = 3;
function drawEl(cam, dt) {
  g.save(); g.translate(-cam * .45, 0);
  const x0 = Math.floor(cam * .45 / 80) * 80 - 80;
  for (let x = x0; x < cam * .45 + W + 80; x += 80) { flat(rect(x, 104, 10, 60), C.brown, false, .8); line(x, 104, x + 80, 92, 1.2); line(x, 92, x + 80, 104, 1.2); }
  shape(rect(x0, 88, W + 240, 6), C.brown, { lw: 1.6, ox: 0, oy: 0 }); shape(rect(x0, 102, W + 240, 6), C.brown, { lw: 1.6, ox: 0, oy: 0 });
  g.restore();
  trainWait -= dt;
  if (trainWait <= 0) { trainX += dt * 520; if (trainX > W + 200) { trainX = -900; trainWait = 7 + Math.random() * 6; } }
  if (trainX > -900) {
    for (let k = 0; k < 4; k++) {
      const x = trainX + k * 175;
      shape([[x, 86], [x + 166, 86], [x + 166, 50], [x + 160, 44], [x + 6, 44], [x, 50]], k ? C.green : C.mustard, { lw: 2 });
      for (let j = 0; j < 5; j++) shape(rect(x + 12 + j * 30, 54, 20, 16), '#f8e3a8', { lw: 1.2, amp: .5 });
    }
  }
}

// ---------- scenes ----------
const SCENES = {
  street: {
    title: 'Orchard Street, Lower East Side', w: 2400, music: 118,
    doors: [{ x: 760, to: 'automat', label: 'The Nickel Automat', spawn: 160 }, { x: 1400, to: 'pawn', label: "Feld's Pawn & Loan", spawn: 160 }, { x: 2270, to: 'subway', label: 'Subway · Uptown' }],
    npcs: [
      { id: 'sal', x: 430, spec: SAL, dir: 1, name: 'Sal the Newsie', pose: 'hold' },
      { id: 'mrsk', x: 1080, spec: MRSK, dir: -1, name: 'Mrs. Kowalski' },
      { id: 'eddie', x: 1760, spec: EDDIE, dir: -1, name: 'Slick Eddie' },
    ],
    draw(cam, dt) {
      g.fillStyle = C.sky; g.fillRect(0, 0, W, H);
      g.fillStyle = '#f7e2b8'; g.beginPath(); g.arc(760 - cam * .05, 70, 44, 0, 7); g.fill();
      drawSkyline(cam); drawEl(cam, dt);
      g.save(); g.translate(-cam, 0);
      for (const b of BLD) if (b.x + b.w > cam - 20 && b.x < cam + W + 20) drawBuilding(b);
      // laundry lines
      for (const [x1, x2, y] of [[180, 520, 214], [930, 1260, 200], [1860, 2150, 220]]) {
        if (x2 < cam - 50 || x1 > cam + W + 50) continue;
        const sag = 26; curve([[x1, y], [(x1 + x2) / 2, y + sag], [x2, y]], 1.4);
        for (let k = 1; k < 7; k++) {
          const t = k / 7, x = x1 + (x2 - x1) * t, yy = y + sag * 4 * t * (1 - t) * .5 + 2 + Math.sin(time * 2 + k) * 1.5;
          const col = [C.blue, C.cream, C.coral, C.mustard, C.white, C.pink][k % 6];
          if (k % 2) shape([[x - 12, yy], [x + 12, yy], [x + 14, yy + 8], [x + 9, yy + 8], [x + 9, yy + 30], [x - 9, yy + 30], [x - 9, yy + 8], [x - 14, yy + 8]], col, { lw: 1.4, amp: .6 });
          else shape([[x - 7, yy], [x + 7, yy], [x + 8, yy + 34], [x + 1, yy + 34], [x, yy + 12], [x - 1, yy + 34], [x - 8, yy + 34]], col, { lw: 1.4, amp: .6 });
        }
      }
      // sidewalk & street
      g.fillStyle = '#f1d4ad'; g.fillRect(cam, 400, W, 82); g.fillStyle = '#c79473'; g.fillRect(cam, 486, W, 60);
      shape(rect(cam - 10, 480, W + 20, 8), '#d9b28d', { lw: 2, ox: 0, oy: 0 });
      for (let x = Math.floor(cam / 140) * 140; x < cam + W + 140; x += 140) line(x, 404, x - 30, 478, 1, 'rgba(58,33,23,.35)');
      for (let x = Math.floor(cam / 230) * 230; x < cam + W + 230; x += 230) line(x + 40, 512, x + 100, 512, 2.5, 'rgba(247,232,207,.6)');
      // automat front
      shape(rect(640, 252, 240, 150), C.teal, { lw: 2.2 }); shape(rect(630, 236, 260, 26), C.cream, { lw: 2 });
      letter('AUTOMAT', 760, 257, 20, C.choc, C.coral, 'center', 4);
      shape(rect(658, 280, 70, 90), '#f8e3a8', { lw: 1.6 }); shape(rect(792, 280, 70, 90), '#f8e3a8', { lw: 1.6 });
      for (let k = 0; k < 3; k++) shape(ell(672 + k * 22, 352, 8, 6, 8), C.mustard, { smooth: true, lw: 1.2 });
      shape(rect(736, 290, 48, 112), C.choc, { lw: 2 });
      // Mrs K's stoop
      for (let k = 0; k < 4; k++) shape(rect(1010 + k * 6, 360 + k * 12, 120 - k * 12, 12), '#c98b6e', { lw: 1.6, ox: 0, oy: 0 });
      shape(rect(1040, 300, 60, 60), C.choc, { lw: 2 }); line(1000, 300, 1000, 410, 2); line(1140, 300, 1140, 410, 2);
      // pawn front + three balls
      shape(rect(1290, 262, 220, 140), C.mustard, { lw: 2.2 }); shape(rect(1282, 244, 236, 26), C.choc, { lw: 2 });
      letter('FELD · LOANS', 1400, 264, 17, C.cream, C.coral, 'center', 2);
      shape(rect(1306, 288, 64, 84), '#f3d7b5', { lw: 1.6 }); shape(rect(1430, 288, 64, 84), '#f3d7b5', { lw: 1.6 });
      for (let k = 0; k < 4; k++) line(1306 + k * 21, 288, 1306 + k * 21, 372, 1.1);
      shape(rect(1378, 296, 44, 106), C.choc, { lw: 2 });
      line(1520, 236, 1560, 236, 2.5); line(1548, 236, 1548, 250, 1.4);
      for (const [bx, by] of [[1538, 262], [1558, 262], [1548, 282]]) shape(ell(bx, by, 10, 10, 10), C.gold, { smooth: true });
      // subway kiosk
      shape([[2170, 402], [2170, 300], [2370, 300], [2370, 402]], 'rgba(111,154,90,.5)', { lw: 2 });
      for (let x = 2180; x < 2370; x += 16) line(x, 330, x, 400, 1.4, C.choc);
      shape(rect(2190, 270, 160, 28), C.green, { lw: 2 }); letter('SUBWAY', 2270, 291, 18, C.cream, C.choc, 'center', 3);
      for (const lx of [2176, 2364]) { line(lx, 300, lx, 250, 3, C.choc); shape(ell(lx, 242, 11, 11, 10), '#9fdc8f', { smooth: true }); }
      line(2185, 320, 2355, 320, 2.5, C.choc);
      for (const lx of [300, 1220, 1960]) if (lx > cam - 40 && lx < cam + W + 40) lamppost(lx);
      // hydrant & pushcart
      shape([[586, 452], [606, 452], [604, 420], [596, 412], [588, 420]], C.red, { lw: 1.8 }); line(582, 430, 610, 430, 3);
      if (cam < 1100 + W) { table(1200, 452, 80, C.brown); for (let k = 0; k < 7; k++) shape(ell(1170 + k * 10, 386 - (k % 2) * 6, 6, 6, 8), C.red, { smooth: true, lw: 1.2 }); shape(ell(1200, 432, 18, 18, 10), C.mustard, { smooth: true }); }
      g.restore();
    },
    fg(cam) {
      g.save(); g.translate(-cam * 1.3, 0);
      for (const cx of [520, 1500, 2600]) {
        flat([[cx - 120, 540], [cx - 116, 506], [cx - 80, 486], [cx - 40, 470], [cx + 40, 466], [cx + 70, 484], [cx + 120, 490], [cx + 140, 512], [cx + 140, 540]], C.choc, true);
        flat(ell(cx - 66, 532, 26, 26, 12), C.black, true); flat(ell(cx + 86, 532, 26, 26, 12), C.black, true);
      }
      g.restore();
    },
  },
  automat: {
    title: 'The Nickel Automat, Delancey St.', w: 1400, music: 122,
    doors: [{ x: 90, to: 'street', label: 'Out to Orchard St.', spawn: 760 }],
    npcs: [
      { id: 'pinkus', x: 400, spec: PINKUS, dir: 1, name: 'Mr. Pinkus' },
      { id: 'gus', x: 760, spec: GUS, dir: -1, name: 'Gus the Cook' },
      { id: 'lou', x: 1150, spec: LOU, dir: -1, name: 'Lucky Lou' },
    ],
    draw(cam) {
      g.fillStyle = '#aed6c3'; g.fillRect(0, 0, W, H);
      g.save(); g.translate(-cam, 0);
      shape(rect(-10, 320, 1420, 84), C.teal, { lw: 2, ox: 0, oy: 0 }); line(-10, 340, 1420, 340, 1.4);
      g.fillStyle = '#efe0c4'; g.fillRect(cam, 404, W, 140);
      for (let x = Math.floor(cam / 90) * 90; x < cam + W + 90; x += 90) { line(x, 404, x - 60, 540, 1, 'rgba(58,33,23,.3)'); line(x, 404, x + 60, 540, 1, 'rgba(58,33,23,.3)'); }
      // big front window with backwards letters
      shape(rect(120, 70, 300, 200), '#f6e6c8', { lw: 2.2 }); for (let k = 1; k < 3; k++) line(120 + k * 100, 70, 120 + k * 100, 270, 1.6);
      g.save(); g.translate(270, 0); g.scale(-1, 1); letter('AUTOMAT', 0, 122, 34, 'rgba(95,167,155,.8)', 'rgba(230,96,63,.4)', 'center', 6); g.restore();
      // the wall of little windows
      shape(rect(500, 120, 520, 210), C.gold, { lw: 2.2 });
      for (let r = 0; r < 4; r++) for (let c = 0; c < 9; c++) {
        const x = 512 + c * 56, y = 130 + r * 49;
        shape(rect(x, y, 46, 40), '#f8ecd0', { lw: 1.5, amp: .6 });
        const k = (r * 9 + c) * 37 % 5;
        if (k === 0) shape([[x + 10, y + 32], [x + 36, y + 32], [x + 30, y + 16]], C.mustard, { lw: 1.2, amp: .4 });
        else if (k === 1) shape(ell(x + 23, y + 26, 13, 7, 10), C.coral, { smooth: true, lw: 1.2 });
        else if (k === 2) shape(rect(x + 10, y + 18, 26, 14), C.cream, { lw: 1.2, amp: .4 });
        g.fillStyle = INK; g.beginPath(); g.arc(x + 40, y + 8, 2, 0, 7); g.fill();
      }
      letter('PIES 5¢ · SANDWICHES 5¢ · COFFEE 5¢', 760, 110, 16, C.choc, C.coral, 'center', 2);
      // coffee urn + counter
      shape([[690, 300], [830, 300], [840, 404], [680, 404]], C.choc, { lw: 2 });
      shape([[730, 300], [790, 300], [800, 236], [786, 220], [734, 220], [720, 236]], C.gold, { lw: 2 });
      line(800, 270, 820, 272, 3);
      // hanging lamps
      for (const lx of [260, 620, 960, 1250]) { line(lx, 0, lx, 50, 1.4); shape([[lx - 28, 70], [lx + 28, 70], [lx + 14, 50], [lx - 14, 50]], C.coral, { lw: 1.8 }); }
      // clock
      shape(ell(1180, 140, 46, 46, 16), C.cream, { smooth: true, lw: 2.4 }); line(1180, 140, 1180, 110, 2.6); line(1180, 140, 1200, 150, 2.6);
      // door
      shape(rect(50, 230, 84, 174), C.choc, { lw: 2.2 }); shape(rect(62, 246, 60, 60), '#f8e3a8', { lw: 1.4 });
      table(420, 452, 90); chair(340, 452, 1, 1); table(1060, 452, 100); chair(1000, 452, 1, 1); chair(1250, 452, 1, -1);
      g.restore();
    },
    fg(cam) { g.save(); g.translate(-cam * 1.3, 0); chair(300, 560, 1.5, 1); table(1500, 580, 220); g.restore(); },
  },
  pawn: {
    title: "Feld's Pawn & Loan", w: 1100, music: 108,
    doors: [{ x: 90, to: 'street', label: 'Out to Orchard St.', spawn: 1400 }],
    npcs: [{ id: 'feld', x: 770, spec: FELD, dir: -1, name: 'Mr. Feld' }],
    draw(cam) {
      g.fillStyle = '#e9bd66'; g.fillRect(0, 0, W, H);
      g.save(); g.translate(-cam, 0);
      g.fillStyle = '#f0d7b0'; g.fillRect(cam, 404, W, 140);
      shape(rect(-10, 398, 1120, 8), C.brown, { lw: 1.6, ox: 0, oy: 0 });
      // shelves of other people's lives
      for (const [x0, x1] of [[170, 560], [920, 1080]]) for (const y of [170, 260, 350]) shape(rect(x0, y, x1 - x0, 8), C.brown, { lw: 1.6, ox: 0, oy: 0 });
      const things = [
        [200, 170, 'clock'], [270, 170, 'radio'], [360, 170, 'vase'], [430, 170, 'cage'], [510, 170, 'vase'],
        [210, 260, 'typer'], [320, 260, 'banjo'], [420, 260, 'clock'], [500, 260, 'radio'],
        [220, 350, 'boots'], [320, 350, 'vase'], [400, 350, 'typer'], [500, 350, 'clock'],
        [950, 170, 'clock'], [1030, 170, 'vase'], [960, 260, 'radio'], [1040, 260, 'cage'], [980, 350, 'boots'],
      ];
      for (const [x, y, k] of things) shelfThing(x, y, k);
      // counter cage
      shape(rect(600, 180, 300, 30), C.choc, { lw: 2 }); letter('LOANS', 750, 203, 20, C.gold, C.coral, 'center', 6);
      for (let x = 610; x <= 890; x += 18) line(x, 210, x, 330, 1.5, C.choc);
      // the trumpet on the wall
      if (!F.trumpet) { trumpet(830, 120, 0, 1.3); shape(rect(860, 148, 40, 22), C.cream, { lw: 1.4, amp: .5 }); txt('$' + (price / 100).toFixed(2), 880, 164, 12, INK, 'center'); }
      // window with three balls
      shape(rect(60, 70, 90, 120), '#f6e6c8', { lw: 2 }); for (const [bx, by] of [[90, 120], [120, 120], [105, 146]]) shape(ell(bx, by, 11, 11, 10), C.gold, { smooth: true });
      shape(rect(48, 230, 84, 174), C.choc, { lw: 2.2 });
      g.restore();
    },
    mid(cam) { g.save(); g.translate(-cam, 0); shape(rect(600, 330, 300, 124), C.brown, { lw: 2.2 }); line(600, 344, 900, 344, 1.4); for (const px of [640, 750, 860]) shape(rect(px - 34, 364, 68, 70), null, { lw: 1.4 }); g.restore(); },
    fg(cam) { g.save(); g.translate(-cam * 1.3, 0); chair(1100, 560, 1.4, -1); g.restore(); },
  },
  ballroom: {
    title: 'The Blue Lantern Ballroom, Harlem', w: 1500, music: 136,
    doors: [{ x: 90, to: 'street', label: 'Downtown train', spawn: 2200 }],
    npcs: [
      { id: 'pair2a', x: 470, spec: PAIR2A, dir: 1, pose: 'dance', name: '', quiet: true },
      { id: 'pair2b', x: 528, spec: PAIR2B, dir: -1, pose: 'dance', name: '', quiet: true },
      { id: 'rudy', x: 760, spec: RUDY, dir: 1, pose: 'dance', name: 'Rudy', quiet: true },
      { id: 'dot', x: 822, spec: DOT, dir: -1, pose: 'dance', name: 'Dot' },
      { id: 'augie', x: 1240, spec: AUGIE, dir: -1, name: 'Big Augie' },
    ],
    draw(cam) {
      g.fillStyle = '#f2b99d'; g.fillRect(0, 0, W, H);
      g.save(); g.translate(-cam, 0);
      g.fillStyle = '#f6d6bb'; g.fillRect(cam, 330, W, 220);
      // arched windows
      for (let k = 0; k < 4; k++) {
        const x = 900 + k * 120, top = 60;
        const arch = [[x, 300], [x, top + 40], [x + 10, top + 12], [x + 40, top], [x + 70, top + 12], [x + 80, top + 40], [x + 80, 300]];
        shape(arch, '#f7dcc0', { lw: 2 });
        for (let j = 1; j < 4; j++) line(x + j * 20, top + 10, x + j * 20, 300, 1.2);
        for (let yy = top + 60; yy < 300; yy += 40) line(x, yy, x + 80, yy, 1.2);
      }
      // balcony crowd
      const beat = time * tempo / 60 * Math.PI * (ending ? 2 : 1);
      for (let i = 0; i < 26; i++) {
        const x = 40 + i * 34 + (i % 2) * 6, row = i % 2, y = 150 + row * 22 + Math.sin(beat + i * 1.3) * (ending ? 6 : 2);
        const col = [C.choc, C.brown, '#9b5d3f', '#d99b78', '#e9c19c'][i % 5];
        line(x, y + 12, x, 236, 1.4); line(x - 8, 236, x - 3, y + 30, 1.2); line(x + 8, 236, x + 3, y + 30, 1.2);
        shape(ell(x, y, 12, 13, 10), col, { smooth: true, lw: 1.6 });
        g.strokeStyle = i % 5 > 2 ? INK : C.cream; g.lineWidth = 1.4; g.beginPath(); g.arc(x + 3, y + 3, 4, .2, 2.8); g.stroke();
        g.beginPath(); g.arc(x - 3, y - 3, 2, .2, 2.8); g.arc(x + 5, y - 3, 2, .2, 2.8); g.stroke();
        if (ending && i % 3 === 0) { line(x - 10, y + 10, x - 18, y - 16 - Math.abs(Math.sin(beat + i)) * 8, 1.6); }
      }
      shape(rect(10, 234, 880, 16), C.choc, { lw: 2 });
      for (let x = 30; x < 890; x += 130) flat(rect(x, 250, 12, 80), C.choc);
      // blue lanterns
      for (const lx of [200, 520, 840, 1160, 1400]) { line(lx, 0, lx, 30, 1.4); shape(ell(lx, 52, 20, 24, 12), C.blue, { smooth: true, lw: 2 }); line(lx - 18, 52, lx + 18, 52, 1); line(lx - 12, 36, lx + 12, 36, 1); }
      // bandstand
      shape(rect(1120, 380, 380, 24), C.choc, { lw: 2 });
      shape(ell(1430, 330, 46, 46, 14), C.cream, { smooth: true, lw: 2.2 }); txt('BLUE', 1430, 326, 14, C.navy, 'center', 800); txt('LANTERN', 1430, 344, 12, C.navy, 'center', 800);
      for (const mx of [1170, 1320]) { line(mx, 380, mx, 300, 2, C.choc); shape([[mx - 26, 300], [mx + 26, 300], [mx + 20, 270], [mx - 20, 270]], C.navy, { lw: 1.8 }); txt('BL', mx, 292, 14, C.cream, 'center', 800); }
      shape([[1020, 404], [1110, 404], [1110, 300], [1020, 300]], C.choc, { lw: 2 }); flat(rect(1028, 290, 76, 12), C.black);
      // chairs & tables like a stage set
      chair(180, 452, 1, 1); table(80, 452, 60); chair(1000, 452, .9, -1);
      shape(rect(40, 240, 84, 164), C.choc, { lw: 2.2 });
      g.restore();
    },
    fg(cam) { g.save(); g.translate(-cam * 1.3, 0); flat([[460, 540], [470, 488], [640, 480], [660, 540]], C.choc); flat(rect(480, 480, 150, 14), C.choc); chair(1240, 580, 1.6, -1); chair(-60, 560, 1.4, 1); g.restore(); },
  },
};
function shelfThing(x, y, k) {
  switch (k) {
    case 'clock': shape(ell(x, y - 22, 18, 18, 12), C.cream, { smooth: true }); line(x, y - 22, x, y - 34, 1.6); line(x, y - 22, x + 8, y - 18, 1.6); break;
    case 'radio': shape([[x - 22, y], [x - 22, y - 30], [x - 12, y - 46], [x + 12, y - 46], [x + 22, y - 30], [x + 22, y]], C.brown); shape(ell(x, y - 26, 10, 10, 10), C.cream, { smooth: true, lw: 1.4 }); break;
    case 'vase': shape([[x - 8, y], [x - 14, y - 20], [x - 6, y - 36], [x - 8, y - 46], [x + 8, y - 46], [x + 6, y - 36], [x + 14, y - 20], [x + 8, y]], C.teal, { smooth: true }); break;
    case 'cage': curve([[x - 20, y], [x - 20, y - 36], [x, y - 54], [x + 20, y - 36], [x + 20, y]], 1.6); for (let k = -12; k <= 12; k += 8) line(x + k, y, x + k * .7, y - 44, 1); shape(ell(x, y - 18, 6, 5, 8), C.mustard, { smooth: true, lw: 1.2 }); break;
    case 'typer': shape([[x - 26, y], [x + 26, y], [x + 18, y - 22], [x - 18, y - 22]], C.black, { lw: 1.6 }); shape(rect(x - 20, y - 34, 40, 10), C.choc, { lw: 1.4 }); break;
    case 'banjo': shape(ell(x - 10, y - 20, 18, 18, 12), C.cream, { smooth: true }); line(x + 6, y - 28, x + 50, y - 64, 4, C.brown); break;
    case 'boots': shape([[x - 20, y], [x - 20, y - 30], [x - 8, y - 30], [x - 6, y - 8], [x + 10, y - 6], [x + 12, y]], C.choc); shape([[x + 4, y], [x + 4, y - 26], [x + 14, y - 26], [x + 16, y - 8], [x + 28, y - 6], [x + 30, y]], C.choc); break;
  }
}

// ---------- state ----------
const F = { trumpet: false, knish: false, dishes: false, eddie: false, lou: false, haggled: false, met: {}, intro: false };
let price = 200;
const P = { cents: 15, nerve: 20, max: 20, sw: 0, lv: 1, xp: 0, items: { knish: 0, coffee: 0 } };
const LV = [0, 10, 24, 42, 70];
let scene = 'street', camX = 0, time = 0, mode = 'title', ending = false, endT = 0, banner = { t: 0, s: '' };
const player = { x: 200, dir: 1, moving: false, walk: 0, pose: 'idle' };
let dlg = null, trans = null, battle = null, card = null, toast = { t: 0, s: '' };
const hits = []; // clickable rects for mouse/touch

function sceneNpcs() { return SCENES[scene].npcs; }
function objective() {
  if (ending) return '';
  if (!F.trumpet) return P.cents >= price ? `Redeem your trumpet at Feld's — ${money(price)}` : `Raise ${money(price - P.cents)} more to get your trumpet out of hock`;
  if (scene !== 'ballroom') return 'Take the subway uptown (east end of Orchard St.) — fare 5¢';
  return 'Find Big Augie by the bandstand';
}
function addCents(c) { P.cents += c; showToast((c > 0 ? '+' : '') + money(c)); if (c > 0) sfx.coin(); }
function showToast(s) { toast = { t: 2.2, s }; }
function gainXP(n) {
  P.xp += n; const lines = [];
  while (P.lv < LV.length && P.xp >= LV[P.lv]) { P.lv++; P.max += 4; P.sw += 1; lines.push(`MOXIE UP! Level ${P.lv}: nerve ${P.max}, swagger +${P.sw}.`); }
  P.nerve = P.max; return lines;
}

// ---------- dialogue ----------
// say([[who, text], ...], done) ; a step may also be {who, ask, opts:[[label, fn], ...]}
function say(steps, done) { dlg = { steps: steps.map(s => Array.isArray(s) ? { who: s[0], text: s[1] } : s), i: 0, shown: 0, sel: 0, done }; mode = 'talk'; }
function dlgStep() { return dlg && dlg.steps[dlg.i]; }
function dlgAdvance() {
  const s = dlgStep(); const full = (s.text || s.ask).length;
  if (dlg.shown < full) { dlg.shown = full; return; }
  if (s.opts) { const o = s.opts[dlg.sel]; const d = dlg; dlg = null; mode = 'walk'; o[1](); if (!dlg && !battle && !trans && mode === 'walk' && d.done) d.done(); return; }
  dlg.i++; dlg.shown = 0; dlg.sel = 0;
  if (dlg.i >= dlg.steps.length) { const d = dlg.done; dlg = null; mode = 'walk'; if (d) d(); }
}

// ---------- conversations ----------
const TALK = {
  sal() {
    if (!F.met.sal) { F.met.sal = true; return say([
      ['Sal the Newsie', 'EXTRA! EXTRA! Bread up a penny, hemlines down an inch! Read all about it!'],
      ['Mo', 'Sal, I need two bucks by tonight. Got any leads?'],
      ['Sal the Newsie', 'Slick Eddie\'s by the lamppost past the pushcart. Out-jaw him and he pays six bits. That\'s his rule.'],
      ['Sal the Newsie', 'And Gus at the Automat is drownin\' in dishes since Pearl quit. Go ask him.'],
    ]); }
    if (F.trumpet) return say([['Sal the Newsie', 'You got the horn! Go knock \'em dead uptown, Mo. Subway\'s at the east end.']]);
    return say([['Sal the Newsie', pick(['Eddie talks big, but he can\'t take a joke about his hat.', 'Lucky Lou plays cards at the Automat. He rattles easy if you play it cool.', 'Old man Feld\'ll haggle if you got the nerve. He\'s soft on sob stories.'])]]);
  },
  mrsk() {
    if (F.trumpet && P.cents < 5) return say([['Mrs. Kowalski', 'No nickel for the train? Here. Don\'t tell my husband.']], () => addCents(5));
    if (!F.knish) { F.knish = true; return say([
      ['Mrs. Kowalski', 'Moishe! Look at you, skin and bones. Here, a potato knish. Still warm.'],
      ['Mo', 'Mrs. K, you\'re a saint.'],
      ['Narrator', 'Got a KNISH. Eat it in a duel to steady your nerve.'],
    ], () => { P.items.knish++; sfx.heal(); }); }
    return say([['Mrs. Kowalski', F.trumpet ? 'Go, go, play your music. Play one for me.' : pick(['The rent man comes Thursday. Everybody\'s scraping, sweetheart.', 'You should eat more. And practice more. And call your mother.'])]]);
  },
  eddie() {
    if (F.eddie) return say([['Slick Eddie', pick(['Don\'t spend it all on one horn, wise guy.', 'Next time I\'m bringin\' my A material.'])]]);
    say([
      ['Slick Eddie', 'Well, if it ain\'t the trumpet player without a trumpet. What\'s that make you, a player?'],
      { who: 'Slick Eddie', ask: 'Six bits says you can\'t out-jaw me. You in?', opts: [
        ['"You\'re on, Eddie."', () => startBattle('eddie')],
        ['"Not now."', () => say([['Slick Eddie', 'Figures. Run along.']])],
      ] },
    ]);
  },
  pinkus() {
    say([['Mr. Pinkus', pick([
      'It says here Mayor La Guardia wants to smash every slot machine in the city. Good. Leave the pie windows alone.',
      'A nickel for coffee. In my day a nickel bought coffee AND a cruller. Also my day was last year.',
      'Shh. I\'m reading about the Yankees. It\'s a tragedy, every page.',
    ])]]);
  },
  gus() {
    if (F.dishes) return say([['Gus the Cook', 'Them dishes never looked so good. Anytime you need a job, kid.']]);
    say([
      ['Gus the Cook', 'Pearl quit and the dishes are stacked to the ceiling. I got pie in the windows and nothin\' to put it on.'],
      { who: 'Gus the Cook', ask: 'Four bits if you scrub \'em. Deal?', opts: [
        ['"Roll up my sleeves."', () => transition(() => { F.dishes = true; card = { t: 1.6, title: 'ONE SOAPY HOUR LATER', sub: 'scrub · rinse · stack · repeat', col: C.mint }; }, () => say([
          ['Gus the Cook', 'Spotless! Here\'s your fifty cents. And a cup of joe, on the house.'],
          ['Narrator', 'Got a COFFEE. Drink it in a duel for nerve and a stronger next move.'],
        ], () => { addCents(50); P.items.coffee++; }))],
        ['"Maybe later."', () => say([['Gus the Cook', 'The dishes ain\'t goin\' anywhere. Believe me.']])],
      ] },
    ]);
  },
  lou() {
    if (F.lou) return say([['Lucky Lou', 'Luck\'s a lady, and tonight she ain\'t mine. Go on, scram.']]);
    say([
      ['Lucky Lou', 'Sit, sit. Gin rummy. I play, I talk. I talk, you sweat.'],
      { who: 'Lucky Lou', ask: 'A buck says I rattle you before you rattle me.', opts: [
        ['"Deal the cards."', () => startBattle('lou')],
        ['"I\'ll pass."', () => say([['Lucky Lou', 'Smart. Smart and broke.']])],
      ] },
    ]);
  },
  feld() {
    if (F.trumpet) return say([['Mr. Feld', 'Play it well, Moishe. And don\'t bring it back here, God willing.']]);
    const opts = [];
    if (P.cents >= price) opts.push([`"Here's ${money(price)}."`, buyTrumpet]);
    if (!F.haggled) opts.push(['"Let\'s talk price."', () => startBattle('feld')]);
    opts.push(['"I\'ll be back."', () => say([['Mr. Feld', 'It\'ll be here. Unless somebody with money walks in.']])]);
    say([
      ...(F.met.feld ? [] : [['Mr. Feld', 'Ah, the trumpet. A beauty. Your ticket says two dollars, plus interest I\'m generously forgetting.']]),
      { who: 'Mr. Feld', ask: `${money(price)} and she's yours. You have ${money(P.cents)}.`, opts },
    ]);
    F.met.feld = true;
  },
  dot() {
    if (ending) return say([['Dot', 'Now THAT\'S a horn!']]);
    say([['Dot', 'Mo! Augie\'s been tellin\' the whole room you sold your horn for a bowl of soup.'], ['Dot', 'Go up there and cut him. The crowd decides who plays the late set.']]);
  },
  augie() {
    if (ending) return say([['Big Augie', 'Awright, awright. You earned it. Swing it, kid.']]);
    say([
      ['Big Augie', 'Well, look who crawled out of the hock shop. Didn\'t think you\'d make it past Fourteenth Street.'],
      { who: 'Big Augie', ask: 'You wanna play the late set? Cut me. Right here, right now.', opts: [
        ['"Count it off, Augie."', () => startBattle('augie')],
        ['"Gimme a minute."', () => say([['Big Augie', 'Take all night. I\'ll be playin\' it.']])],
      ] },
    ]);
  },
};
function buyTrumpet() {
  addCents(-price); F.trumpet = true; sfx.fanfare();
  say([['Mr. Feld', 'There. Wipe the bell, it\'s been crying.'], ['Mo', 'Hello, sweetheart. Missed me?'], ['Narrator', 'Got your TRUMPET back! Now get uptown — the subway is at the east end of Orchard Street.']]);
}
function useDoor(d) {
  if (d.to === 'subway') {
    if (!F.trumpet) return say([['Mo', 'No horn, no gig. I\'m not goin\' uptown empty-handed.']]);
    if (P.cents < 5) return say([['Mo', 'Nickel fare and I\'m busted. Maybe Mrs. Kowalski...']]);
    return say([{ who: 'Narrator', ask: 'Drop a nickel and ride the uptown express to Harlem?', opts: [
      ['"Uptown, baby."', () => { addCents(-5); transition(() => { card = { t: 2, title: 'UPTOWN EXPRESS', sub: '116th Street · Harlem', col: C.mustard, train: true }; enter('ballroom', 160); }); }],
      ['"Not yet."', () => {}],
    ] }]);
  }
  sfx.door(); transition(() => enter(d.to, d.spawn));
}
function enter(id, x) {
  scene = id; player.x = x; player.dir = 1; tempo = SCENES[id].music; banner = { t: 3, s: SCENES[id].title };
  camX = clamp(player.x - W / 2, 0, SCENES[id].w - W);
}

// ---------- battle ----------
const MOVES = {
  duel: [['Wisecrack', 'hit'], ['Big Talk', 'risk'], ['Play It Cool', 'cool'], ['Pockets', 'item']],
  cards: [['Needle Him', 'hit'], ['Big Bluff', 'risk'], ['Poker Face', 'cool'], ['Pockets', 'item']],
  haggle: [['Lowball', 'hit'], ['Sob Story', 'risk'], ['Walk Away…', 'cool'], ['Pockets', 'item']],
  cutting: [['Hot Lick', 'hit'], ['High C', 'risk'], ['Sweet Ballad', 'cool'], ['Pockets', 'item']],
};
const FOES = {
  eddie: { spec: EDDIE, name: 'Slick Eddie', set: 'duel', nerve: 16, atk: [3, 5], bg: C.coral, xp: 10, title: 'WISECRACK DUEL',
    mine: { hit: ['Nice hat, Eddie. Did it come with the head?', 'You\'re so slick, they mop the floor with you.', 'Eddie, your suit\'s louder than my horn.'], risk: ['I\'ve heard better comebacks from the El train!'], cool: ['*leans on the lamppost, unbothered*'] },
    his: ['You\'re so broke your shadow pawned itself.', 'Nice coat. Your grandpa want it back?', 'You play trumpet like a goose with a cold.', 'I\'d insult your horn, but you ain\'t got one.'],
    win: [['Slick Eddie', 'Awright, awright! Six bits. Fair and square. Don\'t tell nobody.']], reward: 75, after() { F.eddie = true; } },
  lou: { spec: LOU, name: 'Lucky Lou', set: 'cards', nerve: 22, atk: [4, 6], bg: C.lilac, xp: 14, title: 'GIN RUMMY STARE-DOWN',
    mine: { hit: ['Your left eye twitches when you\'ve got a bad hand, Lou.', 'Is that a king up your sleeve or are you happy to see me?', 'Gin. Oh wait — not yet. Made you look.'], risk: ['I\'m all in. Every penny. Look at me, Lou.'], cool: ['*studies cards, says nothing, sips nothing*'] },
    his: ['Knock knock. That\'s me knockin\'. Ten points.', 'You hold your cards like a man holdin\' a fish.', 'I can see your hand in the pie window reflection, pal.', 'Gin! …Nah, I\'m kiddin\'. Or am I?'],
    win: [['Lucky Lou', 'Sweat\'s in my eyes, I can\'t see the spots. Take the buck. Take it!']], reward: 100, after() { F.lou = true; } },
  feld: { spec: FELD, name: 'Mr. Feld', set: 'haggle', nerve: 18, atk: [3, 6], bg: C.mustard, xp: 10, title: 'THE HAGGLE',
    mine: { hit: ['A dollar. It\'s got a dent, Mr. Feld. A big one.', 'The valves stick. I should know, I stuck \'em.', 'A dollar ten and I\'ll throw in a smile.'], risk: ['My mother\'s sick, my landlord\'s mean, and my dog left me for a cat.'], cool: ['*turns toward the door, slowly, very slowly*'] },
    his: ['Two dollars. I have rent too, you know.', 'Feel that brass. That\'s REAL brass.', 'Haggling hurts my heart. My heart is worth extra.', 'You know who else wanted this trumpet? Nobody. But they COULD.'],
    win: [['Mr. Feld', 'Oy. You\'d talk the stripes off a zebra. A dollar and a quarter, and not a penny less.']], reward: 0, after() { F.haggled = true; price = 125; } },
  augie: { spec: AUGIE, name: 'Big Augie', set: 'cutting', nerve: 28, atk: [4, 7], bg: C.navy, xp: 20, title: 'CUTTING CONTEST',
    mine: { hit: ['*rips a fast, hot run up the horn*', '*bends a blue note till the lanterns sway*', '*trades eight bars and steals the last word*'], risk: ['*goes for the high C, eyes closed…*'], cool: ['*lays back into a slow, sweet ballad*'] },
    his: ['*blows a growling low note that rattles the chairs*', '*plays twice as fast, grinning*', '*quotes your own riff back at you, louder*', '*holds one note for sixteen bars*'],
    win: [['Big Augie', 'I can\'t follow that. Nobody can follow that.'], ['Narrator', 'The crowd roars. The late set is yours.']], reward: 0, after() { startEnding(); } },
};
function startBattle(id) {
  const f = FOES[id];
  transition(() => {
    battle = { id, f, fn: f.nerve, fShow: f.nerve, pShow: P.nerve, sel: 0, phase: 'intro', q: [], cur: null, curT: 0, guard: false, fGuard: false, boost: 0, shake: [0, 0], pops: [], introT: 1.6, sub: null };
    mode = 'battle'; tempo = 168; P.nerve = P.max;
  });
}
function bq(list, then) { battle.q.push(...list); battle.then = then; battle.phase = 'msg'; nextMsg(); }
function nextMsg() {
  const b = battle; b.cur = b.q.shift(); b.curT = 0; b.shown = 0;
  if (!b.cur) { b.phase = 'wait'; const t = b.then; b.then = null; if (t) t(); return; }
  if (b.cur.fx) b.cur.fx();
}
function pop(side, s, col) { battle.pops.push({ x: side ? 670 : 290, y: 250, s, col, t: 1.2 }); }
function hurtFoe(d) { const b = battle; if (b.fGuard) { d = Math.ceil(d / 2); b.fGuard = false; } b.fn = Math.max(0, b.fn - d); b.shake[1] = .35; pop(1, '-' + d, C.red); sfx.hit(); }
function hurtMo(d) { const b = battle; if (b.guard) { d = Math.ceil(d / 2); b.guard = false; } P.nerve = Math.max(0, P.nerve - d); b.shake[0] = .35; pop(0, '-' + d, C.red); sfx.hit(); }
function playerMove(i) {
  const b = battle, [label, kind] = MOVES[b.f.set][i];
  if (kind === 'item') { b.phase = 'items'; b.sel = 0; return; }
  const ln = pick(b.f.mine[kind]);
  const msgs = [{ who: 'Mo', t: ln, fx: () => { if (b.f.set === 'cutting') sfx.lick(); } }];
  if (kind === 'hit') { const d = rand(3, 6) + P.sw + b.boost; b.boost = 0; msgs.push({ t: `${label}! It lands.`, fx: () => hurtFoe(d) }); }
  if (kind === 'risk') {
    if (Math.random() < .6) { const d = rand(8, 12) + P.sw + b.boost; msgs.push({ t: `${label} — a knockout! ${b.f.name} reels.`, fx: () => hurtFoe(d) }); }
    else msgs.push({ t: `${label} falls flat. Somebody coughs.`, fx: () => { sfx.miss(); P.nerve = Math.max(1, P.nerve - 2); pop(0, '-2', C.red); } });
    b.boost = 0;
  }
  if (kind === 'cool') { const h = 3 + P.lv; msgs.push({ t: `Mo keeps it cool. +${h} nerve, and the next hit is halved.`, fx: () => { P.nerve = Math.min(P.max, P.nerve + h); b.guard = true; pop(0, '+' + h, C.green); sfx.heal(); } }); }
  turnEnd(msgs);
}
function useItem(k) {
  const b = battle; P.items[k]--;
  const msgs = k === 'knish'
    ? [{ who: 'Mo', t: '*eats Mrs. Kowalski\'s knish* Mmf. Still warm.', fx: () => { P.nerve = Math.min(P.max, P.nerve + 12); pop(0, '+12', C.green); sfx.heal(); } }]
    : [{ who: 'Mo', t: '*gulps the Automat coffee* Now I\'m awake.', fx: () => { P.nerve = Math.min(P.max, P.nerve + 6); b.boost = 4; pop(0, '+6', C.green); sfx.heal(); } }, { t: 'Next move hits harder.' }];
  turnEnd(msgs);
}
function turnEnd(msgs) {
  const b = battle;
  b.phase = 'msg';
  bq(msgs, () => {
    if (b.fn <= 0) return winBattle();
    const f = b.f, d = rand(f.atk[0], f.atk[1]);
    const r = Math.random();
    if (r < .15 && !b.fGuard) bq([{ who: f.name, t: '*takes a breath and steadies up*', fx: () => { b.fGuard = true; b.fn = Math.min(f.nerve, b.fn + 3); pop(1, '+3', C.green); } }], back);
    else bq([{ who: f.name, t: pick(f.his), fx: () => hurtMo(d) }], back);
  });
  function back() { if (P.nerve <= 0) return loseBattle(); b.phase = 'menu'; b.sel = 0; }
}
function winBattle() {
  const b = battle, f = b.f;
  const lv = gainXP(f.xp);
  bq([...f.win.map(([w, t]) => ({ who: w, t })), ...(f.reward ? [{ t: `Won ${money(f.reward)}!`, fx: () => addCents(f.reward) }] : []), ...lv.map(t => ({ t, fx: sfx.heal }))], () => {
    b.phase = 'done';
    transition(() => { battle = null; mode = 'walk'; tempo = SCENES[scene].music; f.after(); });
  });
}
function loseBattle() {
  const b = battle;
  bq([{ t: 'Mo\'s nerve is shot. He tips his hat and backs away.' }, { t: 'Shake it off — catch your breath and try again.' }], () => {
    b.phase = 'done';
    transition(() => { battle = null; mode = 'walk'; tempo = SCENES[scene].music; P.nerve = P.max; });
  });
}

// ---------- ending ----------
function startEnding() {
  ending = true; endT = 0; mode = 'end';
  const aug = SCENES.ballroom.npcs.find(n => n.id === 'augie'); aug.x = 1130; aug.dir = 1; aug.pose = 'clap';
  player.x = 1330; player.dir = -1; player.pose = 'play'; tempo = 160; sfx.fanfare();
}

// ---------- transitions (iris) ----------
function transition(mid, after) { trans = { phase: 'close', t: 0, mid, after }; }
function updTrans(dt) {
  if (!trans) return;
  if (trans.phase === 'card') { if (!card || (card.t -= dt) <= 0) { card = null; trans.phase = 'open'; trans.t = 0; trans.cardDone = true; } return; }
  trans.t += dt * 2.4;
  if (trans.t >= 1) {
    if (trans.phase === 'close') { trans.mid && trans.mid(); if (card) { trans.phase = 'card'; return; } trans.phase = 'open'; trans.t = 0; }
    else { const a = trans.after; trans = null; if (a) a(); }
  }
}
function drawTrans() {
  if (!trans || trans.phase === 'card') return;
  const r = (trans.phase === 'close' ? 1 - trans.t : trans.t);
  const cx = battle ? W / 2 : player.x - camX, cy = battle ? H / 2 : FLOOR - 90;
  g.fillStyle = INK; g.beginPath(); g.rect(0, 0, W, H); g.arc(cx, cy, Math.max(0, r) * 1100, 0, Math.PI * 2, true); g.fill('evenodd');
}

// ---------- input ----------
const keys = new Set(), hit = new Set();
const MAP = { a: 'ArrowLeft', d: 'ArrowRight', w: 'ArrowUp', s: 'ArrowDown', e: 'Enter', ' ': 'Enter', A: 'ArrowLeft', D: 'ArrowRight', W: 'ArrowUp', S: 'ArrowDown', E: 'Enter' };
addEventListener('keydown', e => {
  const k = MAP[e.key] || e.key;
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter'].includes(k)) e.preventDefault();
  if (!keys.has(k)) hit.add(k); keys.add(k); audioInit();
  if (e.key === 'm' || e.key === 'M') { musicOn = !musicOn; showToast(musicOn ? 'Music on' : 'Music off'); }
});
addEventListener('keyup', e => keys.delete(MAP[e.key] || e.key));
addEventListener('blur', () => keys.clear());
for (const b of document.querySelectorAll('#pad button')) {
  const k = b.dataset.k;
  b.addEventListener('pointerdown', e => { e.preventDefault(); audioInit(); keys.add(k); hit.add(k); b.classList.add('down'); });
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, () => { keys.delete(k); b.classList.remove('down'); });
}
cv.addEventListener('pointerdown', e => {
  audioInit();
  const r = cv.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * W, y = (e.clientY - r.top) / r.height * H;
  for (const h of hits) if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) { h.fn(); return; }
  if (mode === 'walk') { const t = x + camX; const near = nearest(); if (near && Math.abs(t - near.x) < 70) { interact(near); return; } walkTo = t; return; }
  hit.add('Enter');
});
let walkTo = null;

function nearest() {
  let best = null, bd = 1e9;
  for (const n of sceneNpcs()) { if (n.quiet) continue; const d = Math.abs(n.x - player.x); if (d < 80 && d < bd) { bd = d; best = { kind: 'npc', n, x: n.x }; } }
  for (const d of SCENES[scene].doors) { const dd = Math.abs(d.x - player.x); if (dd < 60 && dd < bd) { bd = dd; best = { kind: 'door', d, x: d.x }; } }
  return best;
}
function interact(t) {
  walkTo = null;
  if (t.kind === 'door') return useDoor(t.d);
  const n = t.n; if (n.x !== player.x) player.dir = n.x > player.x ? 1 : -1;
  if (!ending || n.id === 'dot' || n.id === 'augie') TALK[n.id]();
}

// ---------- update ----------
function update(dt) {
  time += dt; boil = Math.floor(time * 7) % 6;
  music(); updTrans(dt);
  if (toast.t > 0) toast.t -= dt; if (banner.t > 0) banner.t -= dt;
  if (card && trans && trans.phase === 'card') { /* card counts down in updTrans */ }
  if (trans) { hit.clear(); return; }
  const ok = hit.has('Enter');
  if (mode === 'title') { if (ok) { audioInit(); transition(() => { mode = 'walk'; enter('street', 200); }, () => intro()); } }
  else if (mode === 'talk' && dlg) {
    const s = dlgStep(); const full = (s.text || s.ask).length;
    const before = Math.floor(dlg.shown); dlg.shown = Math.min(full, dlg.shown + dt * 55); if (Math.floor(dlg.shown) > before && before % 3 === 0) sfx.blip();
    if (s.opts) { if (hit.has('ArrowUp')) dlg.sel = (dlg.sel + s.opts.length - 1) % s.opts.length; if (hit.has('ArrowDown')) dlg.sel = (dlg.sel + 1) % s.opts.length; }
    if (ok) dlgAdvance();
  } else if (mode === 'walk') {
    let vx = (keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0);
    if (vx) walkTo = null;
    if (walkTo !== null) { const d = walkTo - player.x; if (Math.abs(d) < 6) walkTo = null; else vx = Math.sign(d); }
    player.moving = vx !== 0; if (vx) player.dir = vx;
    player.x = clamp(player.x + vx * 190 * dt, 50, SCENES[scene].w - 50);
    const near = nearest();
    if (near && (ok || (hit.has('ArrowUp') && near.kind === 'door'))) interact(near);
  } else if (mode === 'battle' && battle) updBattle(dt, ok);
  else if (mode === 'end') {
    endT += dt; player.moving = false;
    if (endT > 9 && ok) location.reload();
  }
  const tw = mode === 'end' ? player.x - W * .62 : player.x - W / 2;
  camX += (clamp(tw, 0, SCENES[scene].w - W) - camX) * Math.min(1, dt * 5);
  if (mode !== 'walk') player.moving = false;
  hit.clear();
}
function intro() {
  say([
    ['Narrator', 'New York City, 1934. Money\'s tight, the El rattles all night, and somewhere somebody\'s always playing a horn.'],
    ['Mo', 'Tonight I play the Blue Lantern up in Harlem. Biggest gig of my life.'],
    ['Mo', 'One problem. My trumpet\'s sittin\' in Feld\'s pawn shop. Two bucks to get it out. I got fifteen cents.'],
    ['Narrator', 'Walk with ← →. Talk and open doors with E, Space or Enter.'],
  ]);
}
function updBattle(dt, ok) {
  const b = battle;
  b.fShow += (b.fn - b.fShow) * Math.min(1, dt * 6); b.pShow += (P.nerve - b.pShow) * Math.min(1, dt * 6);
  b.shake[0] = Math.max(0, b.shake[0] - dt); b.shake[1] = Math.max(0, b.shake[1] - dt);
  for (const p of b.pops) { p.t -= dt; p.y -= dt * 40; } b.pops = b.pops.filter(p => p.t > 0);
  if (b.phase === 'intro') { b.introT -= dt; if (b.introT <= 0 || ok) { b.phase = 'msg'; bq([{ who: b.f.name, t: pick(b.f.his) }, { t: 'Your move. Pick with ← → or 1–4.' }], () => { b.phase = 'menu'; }); } return; }
  if (b.phase === 'msg' && b.cur) {
    b.curT += dt; b.shown = Math.min(b.cur.t.length, (b.shown || 0) + dt * 70);
    if (ok) { if (b.shown < b.cur.t.length) b.shown = b.cur.t.length; else nextMsg(); }
    return;
  }
  if (b.phase === 'menu') {
    if (hit.has('ArrowLeft') || hit.has('ArrowUp')) b.sel = (b.sel + 3) % 4;
    if (hit.has('ArrowRight') || hit.has('ArrowDown')) b.sel = (b.sel + 1) % 4;
    for (let i = 0; i < 4; i++) if (hit.has(String(i + 1))) { b.sel = i; playerMove(i); return; }
    if (ok) playerMove(b.sel);
    return;
  }
  if (b.phase === 'items') {
    const list = itemList();
    if (hit.has('ArrowLeft') || hit.has('ArrowUp')) b.sel = (b.sel + list.length - 1) % list.length;
    if (hit.has('ArrowRight') || hit.has('ArrowDown')) b.sel = (b.sel + 1) % list.length;
    if (ok) chooseItem(list[b.sel]);
  }
}
function itemList() { const l = []; if (P.items.knish) l.push(['knish', `Knish ×${P.items.knish}  (+12 nerve)`]); if (P.items.coffee) l.push(['coffee', `Coffee ×${P.items.coffee}  (+6, next move +4)`]); l.push(['back', 'Back']); return l; }
function chooseItem(it) { if (it[0] === 'back') { battle.phase = 'menu'; battle.sel = 3; } else useItem(it[0]); }

// ---------- draw ----------
function drawWorld() {
  const sc = SCENES[scene];
  sc.draw(camX, dt);
  g.save(); g.translate(-camX, 0);
  for (const n of sc.npcs) {
    if (n.x < camX - 100 || n.x > camX + W + 100) continue;
    let x = n.x, pose = n.pose || 'idle';
    if (pose === 'dance') x += Math.sin(time * 1.3 + n.x) * 10;
    const near = mode === 'walk' && Math.abs(n.x - player.x) < 80 && !n.quiet;
    if (near && !n.pose) pose = 'talk';
    if (mode === 'talk' && dlg && dlgStep().who === n.name) pose = 'talk';
    const dir = n.pose === 'dance' || n.pose === 'clap' ? n.dir : (Math.abs(player.x - n.x) < 300 ? Math.sign(player.x - n.x) || n.dir : n.dir);
    person(n.spec, x, FLOOR - (scene === 'pawn' && n.id === 'feld' ? 0 : 0), dir, time + n.x * .01, pose);
  }
  g.restore();
  if (sc.mid) sc.mid(camX);
  g.save(); g.translate(-camX, 0);
  const pose = mode === 'end' ? 'play' : (mode === 'talk' && dlg && dlgStep().who === 'Mo') ? 'talk' : 'idle';
  person(MO, player.x, FLOOR, player.dir, time, pose, player.moving);
  if (F.trumpet && pose !== 'play' && mode !== 'end') { /* horn tucked under the arm */ g.save(); g.translate(player.x, FLOOR); g.scale(player.dir, 1); trumpet(-6, -104, 0, .55); g.restore(); }
  // interaction hint
  const near = mode === 'walk' ? nearest() : null;
  if (near) {
    const y = near.kind === 'door' ? 210 : FLOOR - 205 - (near.n.spec.sc < .8 ? -50 : 0);
    const label = near.kind === 'door' ? near.d.label : near.n.name;
    g.font = `700 14px ${FONT}`; const w = g.measureText(label).width + 52;
    shape(rect(near.x - w / 2, y - 22, w, 30), C.cream, { lw: 2, amp: .8 });
    shape(ell(near.x - w / 2 + 16, y - 7, 10, 10, 10), C.coral, { smooth: true, lw: 1.6, amp: .5 });
    txt('E', near.x - w / 2 + 16, y - 2, 13, C.cream, 'center', 800);
    txt(label, near.x - w / 2 + 32, y - 2, 14, INK, 'left', 700);
  }
  g.restore();
  sc.fg(camX);
}
function drawHUD() {
  shape(rect(14, 12, 190, 36), C.cream, { lw: 2 });
  shape(ell(34, 30, 10, 10, 10), C.gold, { smooth: true, lw: 1.6, amp: .5 }); txt('¢', 34, 35, 13, INK, 'center');
  txt(money(P.cents), 52, 38, 22, INK, 'left', 800);
  txt(`MOXIE ${P.lv}`, 128, 36, 12, C.coral, 'left', 800);
  const it = []; if (P.items.knish) it.push(`knish ×${P.items.knish}`); if (P.items.coffee) it.push(`coffee ×${P.items.coffee}`); if (F.trumpet) it.push('trumpet');
  if (it.length) txt(it.join(' · '), 22, 66, 12, INK, 'left', 700);
  const o = objective();
  if (o) { g.font = `700 14px ${FONT}`; const w = g.measureText(o).width + 30; shape(rect(W - w - 14, 12, w, 30), C.coral, { lw: 2, amp: .8 }); txt(o, W - w / 2 - 14, 32, 14, C.cream, 'center', 700); }
  if (banner.t > 0) {
    const a = clamp(banner.t, 0, 1) * clamp((3 - banner.t) * 3, 0, 1); g.globalAlpha = a;
    g.font = `800 22px ${FONT}`; const bw = g.measureText(banner.s.toUpperCase()).width + 70; shape(rect(W / 2 - bw / 2, 66, bw, 42), C.cream, { lw: 2.4, ox: 5, oy: 4 }); letter(banner.s.toUpperCase(), W / 2, 95, 22, C.coral, INK, 'center', 2); g.globalAlpha = 1;
  }
  if (toast.t > 0) { g.globalAlpha = clamp(toast.t, 0, 1); letter(toast.s, 214, 40 - (2.2 - toast.t) * 6, 20, C.coral, INK, 'left'); g.globalAlpha = 1; }
}
function drawDialogue() {
  const s = dlgStep(); if (!s) return;
  const lines = wrap((s.text || s.ask).slice(0, Math.floor(dlg.shown)), 820, 21);
  const full = wrap(s.text || s.ask, 820, 21);
  const h = 44 + full.length * 28 + (s.opts ? s.opts.length * 32 + 6 : 0);
  const y = H - 18 - h;
  shape(rect(40, y, 880, h), C.cream, { lw: 2.6, ox: 5, oy: 4 });
  if (s.who) {
    g.font = `800 15px ${FONT}`; const w = g.measureText(s.who.toUpperCase()).width + 28;
    shape(rect(58, y - 16, w, 28), s.who === 'Mo' ? C.blue : s.who === 'Narrator' ? C.mustard : C.coral, { lw: 2, amp: .6 });
    txt(s.who.toUpperCase(), 72, y + 4, 15, s.who === 'Narrator' ? INK : C.cream, 'left', 800);
  }
  lines.forEach((l, i) => txt(l, 66, y + 40 + i * 28, 21, INK, 'left', s.who === 'Narrator' ? 500 : 600));
  const done = dlg.shown >= (s.text || s.ask).length;
  if (s.opts && done) {
    s.opts.forEach((o, i) => {
      const oy = y + 40 + full.length * 28 + 4 + i * 32, sel = i === dlg.sel;
      if (sel) shape(rect(60, oy - 4, 600, 30), C.peach, { lw: 1.6, amp: .6 });
      txt((sel ? '▸ ' : '   ') + o[0], 74, oy + 18, 19, sel ? INK : C.brown, 'left', sel ? 800 : 600);
      hits.push({ x: 60, y: oy - 4, w: 600, h: 30, fn: () => { if (dlg && dlg.steps[dlg.i] === s) { dlg.sel = i; dlgAdvance(); } } });
    });
  } else if (done && Math.floor(time * 3) % 2) txt('▼', 892, y + h - 12, 14, C.coral, 'center');
}
function bar(x, y, w, v, max, col, label) {
  shape(rect(x, y, w, 18), C.cream, { lw: 2, amp: .6, ox: 0, oy: 0 });
  if (v > 0) flat(rect(x + 3, y + 3, (w - 6) * clamp(v / max, 0, 1), 12), col);
  txt(label, x, y - 6, 14, C.cream, 'left', 800); txt(`${Math.ceil(v)}/${max}`, x + w, y - 6, 13, C.cream, 'right', 700);
}
function drawBattle() {
  const b = battle, f = b.f;
  g.fillStyle = f.bg; g.fillRect(0, 0, W, H);
  // spotlights & stage
  flat(ell(290, 410, 220, 60, 18), 'rgba(255,240,215,.35)', true); flat(ell(670, 410, 220, 60, 18), 'rgba(255,240,215,.35)', true);
  flat([[220, 0], [360, 0], [470, 420], [110, 420]], 'rgba(255,240,215,.12)'); flat([[600, 0], [740, 0], [850, 420], [490, 420]], 'rgba(255,240,215,.12)');
  shape(rect(-10, 452, W + 20, 100), 'rgba(58,33,23,.25)', { lw: 2, ox: 0, oy: 0 });
  for (let k = 0; k < 12; k++) { const x = 40 + k * 80; shape(ell(x, 520 + (k % 2) * 8, 20, 22, 10), [C.choc, C.brown, '#9b5d3f'][k % 3], { smooth: true, lw: 1.6 }); }
  const sx0 = b.shake[0] > 0 ? Math.sin(time * 80) * 8 : 0, sx1 = b.shake[1] > 0 ? Math.sin(time * 80) * 8 : 0;
  const acting = b.cur && b.phase === 'msg' ? b.cur.who : null;
  g.save(); g.translate(290 + sx0, 446); g.scale(1.3, 1.3); person(MO, 0, 0, 1, time, f.set === 'cutting' ? (acting === 'Mo' ? 'play' : 'idle') : (acting === 'Mo' ? 'talk' : 'idle')); g.restore();
  g.save(); g.translate(670 + sx1, 446); g.scale(1.3, 1.3); person(f.spec, 0, 0, -1, time + 3, f.set === 'cutting' && acting === f.name ? 'play' : acting === f.name ? 'talk' : 'idle'); g.restore();
  if (b.guard) txt('COOL', 290, 196, 14, C.cream, 'center', 800);
  if (b.fGuard) txt('STEADY', 670, 196, 14, C.cream, 'center', 800);
  bar(60, 40, 300, b.pShow, P.max, C.blue, 'MO — NERVE'); bar(600, 40, 300, b.fShow, f.nerve, C.red, f.name.toUpperCase() + ' — NERVE');
  for (const p of b.pops) { g.globalAlpha = clamp(p.t * 2, 0, 1); letter(p.s, p.x, p.y, 34, p.col, INK); g.globalAlpha = 1; }
  if (b.phase === 'intro') {
    const k = clamp((1.6 - b.introT) * 3, 0, 1);
    g.save(); g.translate(W / 2, 170); g.scale(k, k); g.rotate(-.05);
    shape(rect(-260, -50, 520, 80), C.cream, { lw: 3, ox: 6, oy: 5 }); letter(f.title, 0, 8, 38, C.coral, INK, 'center', 3); g.restore();
  }
  if ((b.phase === 'msg' || b.phase === 'wait' || b.phase === 'done') && b.cur) {
    const lines = wrap(b.cur.t.slice(0, Math.floor(b.shown)), 760, 20);
    const h = 30 + Math.max(1, wrap(b.cur.t, 760, 20).length) * 26;
    shape(rect(80, 92, 800, h), C.cream, { lw: 2.4, ox: 5, oy: 4 });
    let x0 = 104;
    if (b.cur.who) { const col = b.cur.who === 'Mo' ? C.blue : C.coral; txt(b.cur.who.toUpperCase(), 104, 112, 12, col === C.blue ? C.navy : C.coral, 'left', 800); }
    lines.forEach((l, i) => txt(l, x0, 134 + i * 26, 20, INK, 'left', 600));
    if (b.shown >= b.cur.t.length && Math.floor(time * 3) % 2) txt('▼', 860, 92 + h - 8, 13, C.coral, 'center');
  }
  if (b.phase === 'menu' || b.phase === 'items') {
    const opts = b.phase === 'menu' ? MOVES[f.set].map(m => [m[1], m[0]]) : itemList().map(i => [i[0], i[1]]);
    const n = opts.length, bw = b.phase === 'menu' ? 200 : 280, gap = 16, tot = n * bw + (n - 1) * gap, x0 = (W - tot) / 2;
    const hints = { hit: 'steady', risk: '60% big hit', cool: 'heal + guard', item: 'use a snack' };
    opts.forEach((o, i) => {
      const x = x0 + i * (bw + gap), y = 460, sel = i === b.sel;
      shape(rect(x, y + (sel ? -6 : 0), bw, 58), sel ? C.cream : '#e8d5b8', { lw: sel ? 2.8 : 2, ox: 4, oy: 3 });
      if (b.phase === 'menu') { txt(`${i + 1}  ${o[1]}`, x + 14, y + 26 + (sel ? -6 : 0), 19, INK, 'left', 800); txt(hints[o[0]] + (o[0] === 'item' && !P.items.knish && !P.items.coffee ? ' (empty)' : ''), x + 14, y + 46 + (sel ? -6 : 0), 12, C.brown, 'left', 600); }
      else txt(o[1], x + 14, y + 34 + (sel ? -6 : 0), 16, INK, 'left', 700);
      hits.push({ x, y: y - 6, w: bw, h: 64, fn: () => { if (!battle) return; if (b.phase === 'menu') { b.sel = i; playerMove(i); } else if (b.phase === 'items') chooseItem(itemList()[i]); } });
    });
  }
}
function drawTitle() {
  g.fillStyle = '#f2b99d'; g.fillRect(0, 0, W, H);
  drawSkyline(120);
  shape(rect(-10, 300, W + 20, 260), '#f6d6bb', { lw: 2, ox: 0, oy: 0 });
  for (const lx of [120, 480, 840]) { line(lx, 0, lx, 30, 1.4); shape(ell(lx, 52, 20, 24, 12), C.blue, { smooth: true, lw: 2 }); }
  g.save(); g.translate(W / 2, 150); g.rotate(-.04);
  shape([[-330, -70], [330, -86], [350, 50], [-345, 62]], C.cream, { lw: 3, ox: 8, oy: 6 });
  letter('HOCK SHOP BLUES', 0, 10, 64, C.coral, INK, 'center', 4);
  txt('A LITTLE MANHATTAN RPG · 1934', 0, 44, 16, C.navy, 'center', 800);
  g.restore();
  person(MO, 300, 470, 1, time, 'play');
  person(RUDY, 600, 470, 1, time + .3, 'dance'); person(DOT, 662, 470, -1, time + .3, 'dance');
  chair(800, 470, 1.1, -1); chair(150, 500, 1.3, 1);
  if (Math.floor(time * 2) % 2) { shape(rect(W / 2 - 150, 494, 300, 36), C.coral, { lw: 2 }); txt('PRESS ENTER / TAP TO START', W / 2, 518, 15, C.cream, 'center', 800); }
}
function drawCard() {
  g.fillStyle = card.col; g.fillRect(0, 0, W, H);
  if (card.train) {
    for (let k = 0; k < 14; k++) line(0, 120 + k * 30, W, 120 + k * 30, 1.2, 'rgba(58,33,23,.25)');
    const x = ((time * 900) % (W + 900)) - 700;
    for (let k = 0; k < 4; k++) { const cx = x + k * 180; shape([[cx, 410], [cx + 170, 410], [cx + 170, 340], [cx + 160, 330], [cx + 10, 330], [cx, 340]], k ? C.green : C.coral, { lw: 2.4 }); for (let j = 0; j < 5; j++) shape(rect(cx + 14 + j * 30, 346, 20, 24), '#f8e3a8', { lw: 1.3, amp: .5 }); }
    for (let k = 0; k < 8; k++) line(x - 40 - k * 50, 360 + k * 6, x - 120 - k * 70, 360 + k * 6, 2, INK);
  } else {
    for (let k = 0; k < 6; k++) shape(ell(200 + k * 110, 380 + Math.sin(time * 4 + k) * 12, 30, 22, 10), C.white, { smooth: true, lw: 1.6 });
    shape(ell(480, 420, 110, 30, 16), C.cream, { smooth: true });
  }
  letter(card.title, W / 2, 210, 54, C.cream, INK, 'center', 6);
  txt(card.sub, W / 2, 256, 20, INK, 'center', 700);
}
function drawEnd() {
  if (endT < 3.5) return;
  const k = clamp((endT - 3.5) * 1.5, 0, 1);
  g.save(); g.translate(W / 2, 128); g.scale(k * .78, k * .78); g.rotate(.03);
  shape([[-300, -90], [300, -80], [310, 110], [-310, 100]], C.cream, { lw: 3, ox: 8, oy: 6 });
  letter('THE END', 0, -10, 70, C.coral, INK, 'center', 8);
  txt('Mo played the late set till four in the morning.', 0, 34, 18, INK, 'center', 600);
  txt('Nobody went home broke — not in spirit, anyway.', 0, 60, 18, INK, 'center', 600);
  if (endT > 9 && Math.floor(time * 2) % 2) txt('PRESS ENTER TO PLAY AGAIN', 0, 92, 14, C.coral, 'center', 800);
  g.restore();
}

let last = performance.now(), dt = 0;
function frame(now) {
  dt = Math.min(.05, (now - last) / 1000); last = now;
  update(dt);
  hits.length = 0;
  g.setTransform(1, 0, 0, 1, 0, 0);
  if (trans && trans.phase === 'card' && card) drawCard();
  else if (mode === 'title') drawTitle();
  else if (battle) drawBattle();
  else {
    drawWorld();
    if (mode !== 'end') drawHUD();
    if (mode === 'talk' && dlg) drawDialogue();
    if (mode === 'end') drawEnd();
  }
  paperPass(mode === 'title' || battle ? 0 : camX * .5);
  drawTrans();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.__hsb = { F, P, get mode() { return mode; }, get scene() { return scene; }, enter, player, startBattle, get battle() { return battle; }, get trans() { return !!trans; } };
})();
