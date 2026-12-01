'use strict';
// Hock Shop Blues — a cartoon-modern RPG set in New York, 1934.
// Visual direction modeled 100% on UPA's "Rooty Toot Toot" (1951, John Hubley & Paul Julian):
// luminous gouache washes, pitted gelatin-roller textures, steady hand-inked architecture,
// dry-brush burgundy woodwork, Picasso/Steinberg modernist crowds, deep indigo/plum foreground
// silhouettes, and crisp color-keyed / lineless Technicolor cel characters animated on twos.
(() => {
const {
  W, H, PAL: C, FONT,
  mulberry, tracePath, shape, ellPts, rectPts,
  inkLine, inkCurve,
  stampRollerZone, stampRollerPatch, filmPass,
  dryBrushPoly, dryBrushPost,
  upaChairLeft, upaFgChair, upaFgPodium,
  buildCrowd, drawSpectator,
  drawPerson, drawTrumpet,
  txt, titleLetter, uiCard,
} = window.UPA;

const cv = document.getElementById('game');
const g = cv.getContext('2d');
// The picture fills the window, so it is drawn at the screen's own pixels (up to twice the 960x540 it is laid out in).
let SCALE = 1;
function fitCanvas() {
  const k = Math.min(2, Math.max(1, Math.ceil(cv.clientWidth * (window.devicePixelRatio || 1) / 960 * 2) / 2));
  if (k !== SCALE) { SCALE = k; cv.width = 960 * k; cv.height = 540 * k; }
}
addEventListener('resize', fitCanvas); fitCanvas();
const FLOOR = 448;

const rand = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const pick = a => a[Math.floor(Math.random() * a.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const money = c => (c < 0 ? '-$' : '$') + (Math.abs(c) / 100).toFixed(2);

function wrap(s, maxW, size) {
  g.font = `600 ${size}px ${FONT}`;
  const out = []; let cur = '';
  for (const w of s.split(' ')) {
    const t = cur ? cur + ' ' + w : w;
    if (g.measureText(t).width > maxW && cur) { out.push(cur); cur = w; }
    else cur = t;
  }
  if (cur) out.push(cur);
  return out;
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
  noiseBuf = AC.createBuffer(1, AC.sampleRate * .5, AC.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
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

// ---------- cast (100% Rooty Toot Toot / UPA Technicolor Cel Designs) ----------
// Mo wears the iconic electric cerulean-blue suit with cobalt ink, vermilion caricature head,
// splayed 5-finger coral-red hand, and tiny pointed dark-indigo shoes!
const MO = {
  arch: 'honest', coat: C.celBlue, coatInk: C.inkBlue,
  skin: C.celRedHead, hand: C.celRed, handInk: C.inkRed,
  nose: 'long', hat: 'none', hair: C.celHair, eyes: 'closed', sc: 1.04,
};
// Dot matches Nelly Bly 100%: blazing lineless vermilion-red A-line dress, sweeping wide red hat,
// sleek black hair, cream-peach skin with razor-thin ink limbs & flat black slippers!
const DOT = {
  arch: 'nelly', coat: C.celRed, top: C.celRed, skin: C.celSkin,
  hat: 'wide', hatC: C.celRed, hair: C.celHair, sc: 0.98,
};
// Rudy: golden-ochre UPA swooping suit with burnt-ochre ink dancing with Dot
const RUDY = {
  arch: 'honest', coat: C.celMustard, coatInk: C.inkGold, pants: C.celMustard, pantsInk: C.inkGold,
  skin: C.celSkinDeep, hand: C.celSkinDeep, nose: 'round', hat: 'none', hair: C.celHair, eyes: 'closed', sc: 1.0,
};
// Second dancing couple in Harlem Ballroom (iconic blue/red echo in teal & gold!)
const PAIR2A = {
  arch: 'honest', coat: C.celTeal, coatInk: C.inkTeal, pants: C.celTeal, pantsInk: C.inkTeal,
  skin: C.celSkinWarm, hand: C.celSkinWarm, nose: 'long', hat: 'none', hair: C.celHair, eyes: 'closed', sc: 0.96,
};
const PAIR2B = {
  arch: 'nelly', coat: C.celMustard, top: C.celNavy, skin: C.celSkinDeep,
  hat: 'none', hair: C.celHair, sc: 0.92,
};
// Lower East Side cast
const SAL = {
  arch: 'compact', coat: C.celOlive, coatInk: C.inkGreen, pants: C.fgPlumDark,
  skin: C.celSkin, nose: 'button', hat: 'cap', hatC: C.railingWine, hatInk: C.inkArch, sc: 0.72, prop: 'papers',
};
const MRSK = {
  arch: 'plump', coat: C.celPlum, coatInk: C.inkPlum, legs: C.fgPlumDark,
  skin: C.celSkin, hat: 'scarf', hatC: C.celMustard, eyes: 'closed', cheek: true, sc: 0.9, apron: C.celCream,
};
const EDDIE = {
  arch: 'slick', coat: C.celGreen, coatInk: C.inkGreen, tie: C.celRed,
  skin: C.celSkin, nose: 'hook', hat: 'fedora', hatC: C.fgIndigo, hatBand: C.celRed, sc: 1.02, prop: 'toothpick', stripes: true,
};
const GUS = {
  arch: 'plump', coat: C.celWhite, coatInk: C.inkArch, legs: C.fgIndigo,
  skin: C.celSkinWarm, hand: C.celSkinWarm, hat: 'chef', eyes: 'closed', sc: 1.06, apron: C.celCream,
};
const LOU = {
  arch: 'slick', coat: C.celLilac, coatInk: C.inkPlum, tie: C.celMustard,
  skin: C.celSkin, nose: 'long', hat: 'visor', hatC: C.celGreen, sc: 0.98, prop: 'cards',
};
const PINKUS = {
  arch: 'compact', coat: C.celNavy, coatInk: C.inkNavy, pants: C.fgPlumDark,
  skin: C.celSkin, nose: 'hook', hat: 'fedora', hatC: C.railingWine, glasses: true, sc: 0.92, prop: 'paper',
};
const FELD = {
  arch: 'honest', coat: C.fgPlum, coatInk: C.inkPlum, pants: C.fgPlumDark, pantsInk: C.inkFine,
  skin: C.celSkin, skinInk: C.inkFine, hand: C.celSkin, nose: 'long', hat: 'bald', hair: C.celWhite, eyes: 'dot', glasses: true, sc: 0.94,
};
const AUGIE = {
  arch: 'plump', coat: C.celRed, coatInk: C.inkRed, legs: C.fgIndigo,
  skin: C.celSkinDeep, hand: C.celSkinDeep, hat: 'porkpie', hatC: C.celMustard, hatBand: C.fgIndigo, eyes: 'closed', sc: 1.1, prop: 'trumpet',
};

// Pre-generated Picasso / Steinberg modernist spectator crowds
const BALLROOM_CROWD = buildCrowd(34, 8, 838, 1951);
const TITLE_CROWD = buildCrowd(22, -6, 470, 1951);
const BATTLE_CROWD = buildCrowd(14, 30, 900, 1953);

// ---------- Shared Architectural & Background Helpers ----------
// Luminous Paul Julian multi-stop peach-apricot courtroom/ballroom wash
function drawPeachBackdrop(coreX = W * 0.5, coreY = H * 0.62) {
  const bg = g.createRadialGradient(coreX, coreY, 40, coreX, coreY, W * 0.78);
  bg.addColorStop(0, C.creamCore);
  bg.addColorStop(0.45, C.peachMid);
  bg.addColorStop(1, C.salmonEdge);
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);

  // Subtle warmer apricot floor glow & paler creamy-pink upper wall wash
  const wallGrad = g.createLinearGradient(0, 0, 0, 260);
  wallGrad.addColorStop(0, 'rgba(255, 240, 228, 0.45)');
  wallGrad.addColorStop(1, 'rgba(255, 240, 228, 0)');
  g.fillStyle = wallGrad;
  g.fillRect(0, 0, W, 260);
}

// Hand-inked tilted arched courtroom/ballroom windows + scalloped wainscoting
// (EXACT match to the right half of the reference image: NO solid fill inside panes,
// Paul Julian pitted rose-terracotta gelatin-roller wash shines straight through!)
function drawArchedWindowWall(xStart, count, spacing, yBase = 232, slope = 0.045) {
  // Wainscoting paneling below the windows (slanted in gentle UPA perspective!)
  const totalW = count * spacing + 80;
  const xEnd = xStart + totalW;
  const yR = yBase + totalW * slope;

  // Main upper wainscoting rail + dentil/scallop molding + recessed panels
  inkLine(g, xStart - 20, yBase - 8, xEnd, yR - 8, 1.8, C.inkArch, 0.5);
  inkLine(g, xStart - 20, yBase + 2, xEnd, yR + 2, 1.3, C.inkArch, 0.5);
  inkLine(g, xStart - 20, yBase + 16, xEnd, yR + 16, 1.3, C.inkArch, 0.5);
  // Subtle scalloped/crenellated trim along the wainscoting edge (just like reference!)
  g.strokeStyle = C.inkArch;
  g.lineWidth = 1.25;
  g.beginPath();
  for (let x = xStart; x < xEnd - 16; x += 28) {
    const yy = yBase + (x - xStart) * slope;
    g.moveTo(x, yy + 3);
    g.lineTo(x, yy + 10);
    g.lineTo(x + 7, yy + 10);
    g.lineTo(x + 7, yy + 3);
  }
  g.stroke();

  // Recessed wainscoting vertical panels below sill
  for (let i = 0; i < count + 1; i++) {
    const px = xStart + i * spacing;
    const py = yBase + (px - xStart) * slope + 22;
    const pw = spacing - 18;
    const ph = 78;
    const drop = pw * slope;
    inkLine(g, px, py, px + pw, py + drop, 1.3, C.inkArch, 0.4);
    inkLine(g, px, py, px - 2, py + ph, 1.3, C.inkArch, 0.4);
    inkLine(g, px + pw, py + drop, px + pw - 2, py + drop + ph, 1.3, C.inkArch, 0.4);
    // Inner panel inset
    inkLine(g, px + 8, py + 8, px + pw - 8, py + drop + 8, 1.0, C.inkArch, 0.35);
    inkLine(g, px + 8, py + 8, px + 6, py + ph - 6, 1.0, C.inkArch, 0.35);
    inkLine(g, px + pw - 8, py + drop + 8, px + pw - 10, py + drop + ph - 6, 1.0, C.inkArch, 0.35);
  }

  // Tall arched hand-inked windows (NO opaque fill — wall & gelatin roller show through!)
  for (let k = 0; k < count; k++) {
    const wx = xStart + k * spacing;
    const wy = yBase + (wx - xStart) * slope - 10;
    const ww = spacing - 26;
    const wh = 220;
    const topY = wy - wh;
    const drop = ww * slope;

    // Outer frame (slightly tapered, hand-inked)
    inkLine(g, wx, wy, wx - 3, topY + 46, 1.7, C.inkArch, 0.5);
    inkLine(g, wx + ww, wy + drop, wx + ww - 2, topY + drop + 46, 1.7, C.inkArch, 0.5);
    // Arch curve at top
    inkCurve(g, [
      [wx - 3, topY + 46],
      [wx + ww * 0.18, topY + 12],
      [wx + ww * 0.5, topY - 4],
      [wx + ww * 0.82, topY + drop + 12],
      [wx + ww - 2, topY + drop + 46],
    ], 1.7, C.inkArch, 0.45);
    // Subtle inner frame double-line
    inkLine(g, wx + 6, wy - 2, wx + 4, topY + 48, 1.0, C.inkArch, 0.4);
    inkLine(g, wx + ww - 6, wy + drop - 2, wx + ww - 8, topY + drop + 48, 1.0, C.inkArch, 0.4);

    // Hand-inked vertical mullions (3 panes across)
    for (let j = 1; j <= 2; j++) {
      const mx = wx + (ww * j) / 3;
      const myTop = topY + 8 + (j === 1 ? 4 : 4 + drop * 0.5);
      const myBot = wy + (drop * j) / 3;
      inkLine(g, mx, myTop, mx + 1, myBot, 1.25, C.inkArch, 0.5);
    }
    // Hand-inked horizontal transoms (slight perspective slant!)
    for (let r = 1; r <= 5; r++) {
      const ry = topY + 34 + r * 35;
      if (ry > wy - 12) break;
      inkLine(g, wx - 1, ry, wx + ww - 2, ry + drop, 1.2, C.inkArch, 0.55);
    }
  }
}

// Dry-brush mahogany-burgundy railing & feathered vertical posts (left half of reference!)
function drawRailing(xStart, xEnd, yTop, postStep = 72) {
  // Main horizontal bar (dry-brush wine-mahogany with subtle perspective slant)
  dryBrushPoly(g, [
    [xStart, yTop],
    [xEnd, yTop - 6],
    [xEnd + 6, yTop + 14],
    [xStart, yTop + 16],
  ], C.railingWine, '#8c3d3f', C.railingDark, 77, false);

  // Feathered vertical posts fading softly into the luminous peach floor
  let idx = 0;
  for (let x = xStart + 28; x < xEnd - 12; x += postStep) {
    const t = (x - xStart) / Math.max(1, xEnd - xStart);
    const py = yTop + 14 - t * 6;
    dryBrushPost(g, x, py, 86 + (idx % 2) * 8, 13, C.railingWine, 200 + idx * 13);
    idx++;
  }
}

// Mid-century flat-gouache table with cast shadow
function upaTable(x, y, w = 96, col = C.fgPlumDark) {
  g.fillStyle = C.fgShadow;
  tracePath(g, [[x - w * 0.55, y + 4], [x + w * 0.62, y + 4], [x + w * 0.72, y - 5], [x - w * 0.45, y - 5]], true, false, 0.4, x);
  g.fill();
  shape(g, [[x - w / 2, y - 62], [x + w / 2, y - 60], [x + w / 2 - 2, y - 50], [x - w / 2 + 2, y - 52]], col, { amp: 0.35 });
  shape(g, [[x - w / 2 + 10, y - 52], [x - w / 2 + 17, y - 52], [x - w / 2 + 14, y], [x - w / 2 + 9, y]], col, { amp: 0.3 });
  shape(g, [[x + w / 2 - 17, y - 50], [x + w / 2 - 10, y - 50], [x + w / 2 - 9, y], [x + w / 2 - 14, y]], col, { amp: 0.3 });
}

function lamppost(x) {
  // Slender dark-indigo silhouette lamppost + luminous cream globe
  shape(g, [[x - 3.5, 246], [x + 3.5, 246], [x + 5, 452], [x - 5, 452]], C.fgIndigo, { amp: 0.3 });
  shape(g, [[x - 11, 452], [x + 11, 452], [x + 6, 422], [x - 6, 422]], C.fgIndigo, { amp: 0.3 });
  // Soft warm glow halo
  const gr = g.createRadialGradient(x, 236, 4, x, 236, 44);
  gr.addColorStop(0, 'rgba(255, 244, 210, 0.55)');
  gr.addColorStop(1, 'rgba(255, 244, 210, 0)');
  g.fillStyle = gr; g.beginPath(); g.arc(x, 236, 44, 0, Math.PI * 2); g.fill();
  shape(g, [[x - 13, 224], [x + 13, 224], [x + 8, 248], [x - 8, 248]], C.creamCore, { stroke: C.inkArch, lw: 1.4, amp: 0.3 });
  shape(g, [[x - 16, 224], [x + 16, 224], [x, 210]], C.fgIndigo, { amp: 0.25 });
}

// ---------- Orchard Street procedural city data ----------
const cityRng = mulberry(1934);
const BLD = [];
{
  let x = -20;
  // Luminous Paul Julian warm peach / blush / soft ochre / dusty rose washes!
  const cols = ['#f4c3a7', '#f0b69c', '#f5cfa8', '#e9ae9a', '#f3c1a2', '#ecc098', '#eeb4a2'];
  while (x < 2520) {
    const w = 250 + Math.floor(cityRng() * 145);
    const tilt = (cityRng() - 0.5) * 9;
    const b = {
      x, w, top: 108 + Math.floor(cityRng() * 56), tilt,
      c: cols[BLD.length % cols.length], fire: cityRng() < 0.6, win: [], seed: BLD.length * 19 + 5,
    };
    const fl = Math.floor((298 - b.top) / 56) + 1;
    const cols2 = Math.max(2, Math.floor((w - 44) / 64));
    for (let f = 0; f < fl; f++) for (let c = 0; c < cols2; c++) b.win.push({ f, c, k: cityRng(), face: cityRng() < 0.08 });
    b.cols = cols2; b.fl = fl; BLD.push(b); x += w;
  }
}
const SKY = [];
{
  const r = mulberry(51);
  let x = -40;
  while (x < 1560) {
    const w = 44 + r() * 78, h = 84 + r() * 165;
    SKY.push({ x, w, h, kind: r() < 0.2 ? 'spire' : r() < 0.38 ? 'step' : 'box', tint: r() < 0.5 ? '#e7a998' : '#dca5a6' });
    x += w + r() * 18;
  }
}

function drawBuilding(b) {
  const bot = 398;
  // Slightly slanted, airy UPA gouache facade with fine architectural pen line
  shape(g, [
    [b.x + b.tilt * 0.4, b.top],
    [b.x + b.w + b.tilt * 0.4, b.top + b.tilt * 0.3],
    [b.x + b.w, bot + 4],
    [b.x, bot + 4],
  ], b.c, { stroke: C.inkArch, lw: 1.5, amp: 0.5, seed: b.seed });

  // Dry-brush burgundy/plum cornice along roof
  dryBrushPoly(g, [
    [b.x - 6 + b.tilt * 0.4, b.top - 11],
    [b.x + b.w + 6 + b.tilt * 0.4, b.top - 11 + b.tilt * 0.3],
    [b.x + b.w + 4, b.top + 3 + b.tilt * 0.3],
    [b.x - 4, b.top + 3],
  ], C.railingWine, '#8c3d3f', C.railingDark, b.seed, false);

  // Delicate architectural window frames (open luminous panes + occasional cerulean/vermilion shade!)
  const gap = (b.w - 64) / Math.max(1, b.cols - 1);
  for (const w of b.win) {
    const wx = b.x + 32 + w.c * gap - 14;
    const wy = b.top + 26 + w.f * 56;
    if (wy > 296) continue;
    // Open cream or translucent indigo interior
    const col = w.k < 0.3 ? C.creamCore : w.k < 0.58 ? 'rgba(46, 36, 66, 0.72)' : w.k < 0.78 ? 'rgba(91, 196, 248, 0.45)' : null;
    shape(g, rectPts(wx, wy, 28, 38), col, { stroke: C.inkArch, lw: 1.25, amp: 0.4, seed: wx + wy });
    if (w.k > 0.58 && w.k < 0.78) shape(g, rectPts(wx + 2, wy + 2, 24, 12), C.celRed, { amp: 0.2 }); // lineless vermilion shade!
    inkLine(g, wx + 14, wy, wx + 14, wy + 38, 0.9, C.inkArch, 0.3);
    inkLine(g, wx, wy + 19, wx + 28, wy + 19, 0.9, C.inkArch, 0.3);
    if (w.face) {
      // Tiny Steinberg neighbor peeking out!
      shape(g, ellPts(wx + 14, wy + 25, 6.5, 7.5, 8), C.celSkin, { smooth: true, stroke: C.inkArch, lw: 1.1 });
      g.fillStyle = C.inkFine; g.beginPath(); g.arc(wx + 16, wy + 23, 1.3, 0, Math.PI * 2); g.fill();
    }
    if (b.fire && w.c === b.cols - 1) {
      const fx = wx - 16, fy = wy + 42;
      inkLine(g, fx, fy, fx + 66, fy, 2.0, C.fgPlumDark, 0.4);
      inkLine(g, fx, fy - 14, fx + 66, fy - 14, 1.1, C.fgPlumDark, 0.4);
      for (let k = 0; k <= 66; k += 11) inkLine(g, fx + k, fy, fx + k, fy - 14, 0.9, C.fgPlumDark, 0.3);
      if (w.f < b.fl - 1 && wy + 56 <= 296) inkLine(g, fx + 8, fy, fx + 58, fy + 56, 1.4, C.fgPlumDark, 0.4);
    }
  }
}

function drawSkyline(cam) {
  g.save();
  g.translate(-cam * 0.16, 0);
  for (const s of SKY) {
    const x = s.x, b = 300, top = b - s.h;
    let pts;
    if (s.kind === 'spire') pts = [[x, b], [x, top + 40], [x + s.w * .2, top + 30], [x + s.w * .36, top + 6], [x + s.w * .5, top - 42], [x + s.w * .64, top + 6], [x + s.w * .8, top + 30], [x + s.w, top + 40], [x + s.w, b]];
    else if (s.kind === 'step') pts = [[x, b], [x, top + 40], [x + s.w * .15, top + 40], [x + s.w * .15, top + 14], [x + s.w * .36, top + 14], [x + s.w * .36, top - 12], [x + s.w * .48, top - 12], [x + s.w * .5, top - 52], [x + s.w * .52, top - 12], [x + s.w * .64, top - 12], [x + s.w * .64, top + 14], [x + s.w * .85, top + 14], [x + s.w * .85, top + 40], [x + s.w, top + 40], [x + s.w, b]];
    else pts = rectPts(x, top, s.w, s.h);
    shape(g, pts, s.tint, { stroke: 'rgba(74, 33, 37, 0.45)', lw: 1.1, amp: 0.4, seed: x });
  }
  g.restore();
}

let trainX = -2000, trainWait = 3;
function drawEl(cam, dt) {
  g.save();
  g.translate(-cam * 0.45, 0);
  const x0 = Math.floor(cam * 0.45 / 80) * 80 - 80;
  for (let x = x0; x < cam * 0.45 + W + 80; x += 80) {
    dryBrushPost(g, x + 5, 102, 58, 9, C.railingWine, x);
    inkLine(g, x, 102, x + 80, 90, 1.1, C.inkArch, 0.35);
    inkLine(g, x, 90, x + 80, 102, 1.1, C.inkArch, 0.35);
  }
  dryBrushPoly(g, rectPts(x0, 86, W + 240, 6), C.railingWine, '#8a3d3f', C.railingDark, 11, false);
  dryBrushPoly(g, rectPts(x0, 100, W + 240, 6), C.railingWine, '#8a3d3f', C.railingDark, 12, false);
  g.restore();

  trainWait -= dt;
  if (trainWait <= 0) {
    trainX += dt * 520;
    if (trainX > W + 200) { trainX = -900; trainWait = 7 + Math.random() * 6; }
  }
  if (trainX > -900) {
    for (let k = 0; k < 4; k++) {
      const x = trainX + k * 175;
      // Sleek lineless / color-keyed UPA train cars!
      shape(g, [[x, 86], [x + 166, 86], [x + 166, 50], [x + 160, 44], [x + 6, 44], [x, 50]], k ? C.celTeal : C.celRed, { stroke: k ? C.inkTeal : C.inkRed, lw: 1.3, amp: 0.3 });
      for (let j = 0; j < 5; j++) shape(g, rectPts(x + 12 + j * 30, 54, 20, 15), C.creamCore, { stroke: C.inkArch, lw: 1.0, amp: 0.2 });
    }
  }
}

// ---------- scenes ----------
const SCENES = {
  street: {
    title: 'Orchard Street, Lower East Side', w: 2400, music: 118,
    doors: [
      { x: 760, to: 'automat', label: 'The Nickel Automat', spawn: 160 },
      { x: 1400, to: 'pawn', label: "Feld's Pawn & Loan", spawn: 160 },
      { x: 2270, to: 'subway', label: 'Subway · Uptown' },
    ],
    npcs: [
      { id: 'sal', x: 430, spec: SAL, dir: 1, name: 'Sal the Newsie', pose: 'hold' },
      { id: 'mrsk', x: 1080, spec: MRSK, dir: -1, name: 'Mrs. Kowalski' },
      { id: 'eddie', x: 1760, spec: EDDIE, dir: -1, name: 'Slick Eddie' },
    ],
    draw(cam, dt) {
      // Luminous peach-apricot sky wash + Paul Julian pitted gelatin-roller upper clouds
      drawPeachBackdrop(W * 0.55, 190);
      stampRollerZone(g, 0, 0, W, 240, C.rollerRose, 0.32, cam * 0.25, 0);

      // Luminous sunlit disc
      g.fillStyle = 'rgba(255, 246, 224, 0.72)';
      g.beginPath(); g.arc(760 - cam * 0.05, 72, 46, 0, Math.PI * 2); g.fill();

      drawSkyline(cam);
      drawEl(cam, dt);

      g.save();
      g.translate(-cam, 0);
      for (const b of BLD) if (b.x + b.w > cam - 20 && b.x < cam + W + 20) drawBuilding(b);

      // Selective Paul Julian gelatin-roller plaster texture over upper building facades
      g.restore();
      stampRollerZone(g, 0, 110, W, 210, C.rollerOchre, 0.26, cam, 1);
      g.save();
      g.translate(-cam, 0);

      // Laundry lines with pure lineless gouache clothes
      for (const [x1, x2, y] of [[180, 520, 212], [930, 1260, 198], [1860, 2150, 218]]) {
        if (x2 < cam - 50 || x1 > cam + W + 50) continue;
        const sag = 24;
        inkCurve(g, [[x1, y], [(x1 + x2) / 2, y + sag], [x2, y]], 1.2, C.inkArch, 0.35);
        for (let k = 1; k < 7; k++) {
          const t = k / 7, x = x1 + (x2 - x1) * t;
          const yy = y + sag * 4 * t * (1 - t) * 0.5 + 2 + Math.sin(Math.floor(time * 8) / 4 + k) * 1.6;
          const col = [C.celBlue, C.creamCore, C.celRed, C.celMustard, C.celWhite, C.celPink][k % 6];
          if (k % 2) shape(g, [[x - 11, yy], [x + 11, yy], [x + 13, yy + 7], [x + 8, yy + 7], [x + 8, yy + 28], [x - 8, yy + 28], [x - 8, yy + 7], [x - 13, yy + 7]], col, { amp: 0.25 });
          else shape(g, [[x - 6, yy], [x + 6, yy], [x + 7, yy + 32], [x + 1, yy + 32], [x, yy + 12], [x - 1, yy + 32], [x - 7, yy + 32]], col, { amp: 0.25 });
        }
      }

      // Luminous warm sidewalk & blush-rose avenue
      const swGrad = g.createLinearGradient(0, 396, 0, H);
      swGrad.addColorStop(0, C.creamCore);
      swGrad.addColorStop(0.55, C.peachMid);
      swGrad.addColorStop(1, '#d99886');
      g.fillStyle = swGrad;
      g.fillRect(cam, 398, W, 150);
      dryBrushPoly(g, rectPts(cam - 10, 478, W + 20, 7), C.railingWine, '#8c3d3f', C.railingDark, 33, false);
      for (let x = Math.floor(cam / 140) * 140; x < cam + W + 140; x += 140) {
        inkLine(g, x, 400, x - 34, 476, 1.0, 'rgba(74, 33, 37, 0.35)', 0.4);
      }

      // Automat storefront (sleek UPA teal & cream + bold display lettering)
      shape(g, [[636, 252], [884, 248], [882, 400], [638, 400]], C.celTeal, { stroke: C.inkTeal, lw: 1.6, amp: 0.4 });
      shape(g, [[626, 234], [892, 230], [890, 258], [628, 260]], C.creamCore, { stroke: C.inkArch, lw: 1.5, amp: 0.35 });
      titleLetter(g, 'AUTOMAT', 760, 252, 20, C.fgIndigo, C.celRed, 'center', 4);
      shape(g, rectPts(656, 278, 70, 90), C.creamCore, { stroke: C.inkArch, lw: 1.4, amp: 0.35 });
      shape(g, rectPts(792, 276, 70, 90), C.creamCore, { stroke: C.inkArch, lw: 1.4, amp: 0.35 });
      for (let k = 0; k < 3; k++) shape(g, ellPts(670 + k * 22, 350, 8, 5.5, 10), C.celMustard, { smooth: true });
      dryBrushPoly(g, rectPts(736, 286, 48, 114), C.fgPlum, C.fgPlumLight, C.fgPlumDark, 55, true);

      // Mrs. Kowalski's stoop
      for (let k = 0; k < 4; k++) {
        shape(g, rectPts(1010 + k * 6, 358 + k * 12, 120 - k * 12, 12), '#dca088', { stroke: C.inkArch, lw: 1.2, amp: 0.3 });
      }
      dryBrushPoly(g, rectPts(1040, 296, 60, 62), C.fgPlumDark, C.fgPlum, C.celHair, 56, true);
      inkLine(g, 1002, 298, 1002, 408, 1.8, C.fgPlumDark);
      inkLine(g, 1138, 298, 1138, 408, 1.8, C.fgPlumDark);

      // Feld's Pawn & Loan storefront + gleaming three lineless gold spheres
      shape(g, [[1288, 262], [1512, 258], [1510, 400], [1290, 400]], C.celMustard, { stroke: C.inkGold, lw: 1.6, amp: 0.4 });
      dryBrushPoly(g, rectPts(1280, 240, 240, 28), C.fgPlum, C.fgPlumLight, C.fgPlumDark, 57, false);
      titleLetter(g, 'FELD · LOANS', 1400, 261, 17, C.creamCore, C.celRed, 'center', 2);
      shape(g, rectPts(1304, 286, 66, 84), C.creamCore, { stroke: C.inkArch, lw: 1.3, amp: 0.3 });
      shape(g, rectPts(1430, 284, 66, 84), C.creamCore, { stroke: C.inkArch, lw: 1.3, amp: 0.3 });
      for (let k = 0; k < 4; k++) inkLine(g, 1304 + k * 22, 286, 1304 + k * 22, 370, 1.1, C.inkArch);
      dryBrushPoly(g, rectPts(1378, 292, 44, 108), C.fgIndigo, C.fgIndigoHi, C.celHair, 58, true);
      inkLine(g, 1516, 234, 1560, 234, 2.2, C.fgPlumDark);
      inkLine(g, 1548, 234, 1548, 248, 1.3, C.fgPlumDark);
      for (const [bx, by] of [[1538, 260], [1558, 260], [1548, 280]]) {
        shape(g, ellPts(bx, by, 10, 10, 12), C.celGold, { smooth: true, stroke: C.inkGold, lw: 1.1 });
      }

      // Subway kiosk
      shape(g, [[2170, 400], [2172, 298], [2368, 296], [2370, 400]], 'rgba(74, 163, 154, 0.32)', { stroke: C.inkArch, lw: 1.6, amp: 0.4 });
      for (let x = 2180; x < 2368; x += 16) inkLine(g, x, 326, x, 398, 1.2, C.fgIndigo, 0.3);
      shape(g, rectPts(2190, 268, 160, 28), C.fgIndigo, { amp: 0.3 });
      titleLetter(g, 'SUBWAY', 2270, 289, 18, C.creamCore, C.celRed, 'center', 3);
      for (const lx of [2176, 2364]) {
        inkLine(g, lx, 298, lx, 248, 2.8, C.fgIndigo);
        shape(g, ellPts(lx, 240, 11, 11, 12), C.celGreen, { smooth: true });
      }
      inkLine(g, 2185, 318, 2355, 318, 2.2, C.fgIndigo);

      for (const lx of [300, 1220, 1960]) if (lx > cam - 40 && lx < cam + W + 40) lamppost(lx);

      // Vermilion hydrant & fruit pushcart
      shape(g, [[586, 448], [606, 448], [604, 416], [596, 408], [588, 416]], C.celRed, { amp: 0.25 });
      inkLine(g, 582, 426, 610, 426, 2.6, C.inkRed);
      if (cam < 1100 + W) {
        upaTable(1200, 448, 84, C.railingWine);
        for (let k = 0; k < 7; k++) shape(g, ellPts(1168 + k * 10, 382 - (k % 2) * 5, 6, 5.5, 8), C.celRed, { smooth: true });
        shape(g, ellPts(1200, 430, 18, 18, 12), C.celMustard, { smooth: true, stroke: C.inkGold, lw: 1.4 });
      }
      g.restore();

      // Subtle gelatin-roller floor texture patches along lower foreground
      stampRollerPatch(g, 190, 505, 220, 58, C.rollerRose, 0.28, 0, cam, 0);
      stampRollerPatch(g, 760, 515, 240, 56, C.rollerPlum, 0.22, 1, cam, 0);
    },
    fg(cam) {
      // Deep Prussian-indigo / charcoal-plum 1934 coupe silhouettes framing the bottom!
      g.save();
      g.translate(-cam * 1.3, 0);
      for (const [idx, cx] of [[0, 500], [1, 1520], [2, 2600]]) {
        const col = idx % 2 === 0 ? C.fgIndigo : C.fgPlumDark;
        shape(g, [
          [cx - 122, 544], [cx - 118, 504], [cx - 82, 484], [cx - 42, 466],
          [cx + 42, 462], [cx + 72, 482], [cx + 122, 488], [cx + 142, 510], [cx + 142, 544],
        ], col, { smooth: true, amp: 0.4 });
        // Crisp negative-space car window slit
        shape(g, [[cx - 32, 474], [cx + 36, 472], [cx + 50, 488], [cx - 44, 490]], C.peachMid, { alpha: 0.72, amp: 0.2 });
        shape(g, ellPts(cx - 68, 534, 24, 24, 12), C.celHair, { smooth: true });
        shape(g, ellPts(cx + 88, 534, 24, 24, 12), C.celHair, { smooth: true });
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
      // Luminous cool-cream & warm ivory Paul Julian gouache wash
      const bg = g.createRadialGradient(W * 0.5, H * 0.55, 60, W * 0.5, H * 0.5, W * 0.78);
      bg.addColorStop(0, '#faf2e0');
      bg.addColorStop(0.55, '#dce9de');
      bg.addColorStop(1, '#bdd6cb');
      g.fillStyle = bg;
      g.fillRect(0, 0, W, H);

      // Paul Julian pitted seafoam-teal gelatin-roller texture on upper walls & window
      stampRollerZone(g, 0, 0, W, 310, C.rollerTeal, 0.34, cam, 0);

      g.save();
      g.translate(-cam, 0);
      // Wainscoting dado band in muted teal-wash + fine ink trim
      shape(g, rectPts(-10, 316, 1420, 84), 'rgba(74, 163, 154, 0.42)', { stroke: C.inkArch, lw: 1.4, amp: 0.4 });
      inkLine(g, -10, 332, 1420, 332, 1.1, C.inkArch);

      // Luminous warm ivory tile floor with crisp diagonal perspective lines
      const fl = g.createLinearGradient(0, 400, 0, H);
      fl.addColorStop(0, '#f9ebd2');
      fl.addColorStop(1, '#ebd0ae');
      g.fillStyle = fl;
      g.fillRect(cam, 400, W, 150);
      for (let x = Math.floor(cam / 96) * 96; x < cam + W + 96; x += 96) {
        inkLine(g, x, 400, x - 64, 540, 0.9, 'rgba(74, 33, 37, 0.25)', 0.3);
        inkLine(g, x, 400, x + 64, 540, 0.9, 'rgba(74, 33, 37, 0.25)', 0.3);
      }

      // Big arched/divided front window (open hand-inked mullions, backwards AUTOMAT!)
      inkLine(g, 118, 272, 116, 68, 1.8, C.inkArch);
      inkLine(g, 422, 276, 424, 72, 1.8, C.inkArch);
      inkLine(g, 116, 68, 424, 72, 1.8, C.inkArch);
      inkLine(g, 118, 272, 422, 276, 1.8, C.inkArch);
      for (let k = 1; k < 3; k++) inkLine(g, 118 + k * 102, 70, 118 + k * 102, 274, 1.2, C.inkArch);
      inkLine(g, 118, 172, 422, 174, 1.2, C.inkArch);
      g.save();
      g.translate(270, 0); g.scale(-1, 1);
      titleLetter(g, 'AUTOMAT', 0, 126, 36, 'rgba(31, 51, 92, 0.55)', 'rgba(242, 67, 58, 0.32)', 'center', 6);
      g.restore();

      // Wall of little gleaming brass/gold Automat pie windows
      shape(g, [[498, 118], [1024, 114], [1022, 332], [500, 332]], C.celGold, { stroke: C.inkGold, lw: 1.8, amp: 0.4 });
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 9; c++) {
          const x = 512 + c * 56, y = 128 + r * 49;
          shape(g, rectPts(x, y, 46, 40), C.creamCore, { stroke: C.inkArch, lw: 1.2, amp: 0.25 });
          const k = (r * 9 + c) * 37 % 5;
          if (k === 0) shape(g, [[x + 10, y + 32], [x + 36, y + 32], [x + 30, y + 16]], C.celMustard, { amp: 0.2 });
          else if (k === 1) shape(g, ellPts(x + 23, y + 26, 13, 6.5, 10), C.celRed, { smooth: true });
          else if (k === 2) shape(g, rectPts(x + 10, y + 18, 26, 13), C.celCream, { stroke: C.inkArch, lw: 0.9, amp: 0.2 });
          g.fillStyle = C.fgIndigo; g.beginPath(); g.arc(x + 40, y + 8, 2.0, 0, Math.PI * 2); g.fill();
        }
      }
      titleLetter(g, 'PIES 5¢ · SANDWICHES 5¢ · COFFEE 5¢', 760, 104, 15, C.fgIndigo, C.celRed, 'center', 2);

      // Coffee urn & dry-brush plum counter
      dryBrushPoly(g, [[690, 298], [832, 298], [840, 402], [682, 402]], C.fgPlum, C.fgPlumLight, C.fgPlumDark, 61, true);
      shape(g, [[730, 298], [790, 298], [800, 234], [786, 218], [734, 218], [720, 234]], C.celGold, { stroke: C.inkGold, lw: 1.5, amp: 0.3 });
      inkLine(g, 800, 268, 822, 270, 2.8, C.inkGold);

      // Hanging lineless vermilion pendant lamps
      for (const lx of [260, 620, 960, 1250]) {
        inkLine(g, lx, 0, lx, 48, 1.3, C.inkArch);
        shape(g, [[lx - 28, 70], [lx + 28, 70], [lx + 14, 48], [lx - 14, 48]], C.celRed, { amp: 0.25 });
      }

      // Minimalist mid-century wall clock
      shape(g, ellPts(1180, 142, 46, 46, 18), C.creamCore, { smooth: true, stroke: C.inkArch, lw: 1.8 });
      inkLine(g, 1180, 142, 1180, 110, 2.4, C.fgIndigo);
      inkLine(g, 1180, 142, 1204, 150, 2.2, C.celRed);

      // Door & mid-century dark plum/indigo furniture
      dryBrushPoly(g, rectPts(48, 228, 84, 172), C.fgPlum, C.fgPlumLight, C.fgPlumDark, 62, true);
      shape(g, rectPts(60, 244, 60, 62), C.creamCore, { stroke: C.inkArch, lw: 1.2 });
      upaTable(430, 448, 92, C.fgPlumDark);
      upaChairLeft(g, 336, 448, 0.92, C.fgPlumDark);
      upaTable(1062, 448, 102, C.fgPlumDark);
      upaChairLeft(g, 996, 448, 0.92, C.fgPlumDark);
      upaChairLeft(g, 1252, 448, 0.92, C.fgIndigo);
      g.restore();
    },
    fg(cam) {
      g.save();
      g.translate(-cam * 1.3, 0);
      upaFgChair(g, 320, 520, 1.15, C.fgIndigo);
      upaFgPodium(g, 1440, 540, 160, 180, -0.06);
      g.restore();
    },
  },

  pawn: {
    title: "Feld's Pawn & Loan", w: 1100, music: 108,
    doors: [{ x: 90, to: 'street', label: 'Out to Orchard St.', spawn: 1400 }],
    npcs: [{ id: 'feld', x: 770, spec: FELD, dir: -1, name: 'Mr. Feld' }],
    draw(cam) {
      // Luminous warm amber-peach gouache backdrop
      const bg = g.createRadialGradient(W * 0.56, H * 0.52, 50, W * 0.5, H * 0.5, W * 0.78);
      bg.addColorStop(0, '#fbe5be');
      bg.addColorStop(0.55, '#f2c78c');
      bg.addColorStop(1, '#df9e6e');
      g.fillStyle = bg;
      g.fillRect(0, 0, W, H);

      // Paul Julian burnt-amber & rose gelatin-roller texture pooling around shelves
      stampRollerZone(g, 0, 0, W, 355, C.rollerAmber, 0.35, cam, 1);

      g.save();
      g.translate(-cam, 0);
      const fl = g.createLinearGradient(0, 400, 0, H);
      fl.addColorStop(0, '#fae5c6');
      fl.addColorStop(1, '#e8be96');
      g.fillStyle = fl;
      g.fillRect(cam, 400, W, 150);
      dryBrushPoly(g, rectPts(-10, 394, 1120, 8), C.railingWine, '#8c3d3f', C.railingDark, 68, false);

      // Dry-brush floating shelves of other people's lives
      for (const [x0, x1] of [[168, 562], [918, 1082]]) {
        for (const y of [168, 258, 348]) {
          dryBrushPoly(g, rectPts(x0, y, x1 - x0, 8), C.railingWine, '#8c3d3f', C.railingDark, y, false);
        }
      }
      const things = [
        [200, 168, 'clock'], [274, 168, 'radio'], [360, 168, 'vase'], [432, 168, 'cage'], [512, 168, 'vase'],
        [212, 258, 'typer'], [320, 258, 'banjo'], [422, 258, 'clock'], [502, 258, 'radio'],
        [220, 348, 'boots'], [322, 348, 'vase'], [402, 348, 'typer'], [502, 348, 'clock'],
        [952, 168, 'clock'], [1030, 168, 'vase'], [960, 258, 'radio'], [1040, 258, 'cage'], [984, 348, 'boots'],
      ];
      for (const [x, y, k] of things) shelfThing(x, y, k);

      // Pawn cage header & fine hand-inked iron bars
      dryBrushPoly(g, [[598, 178], [904, 174], [902, 208], [600, 210]], C.fgPlum, C.fgPlumLight, C.fgPlumDark, 70, false);
      titleLetter(g, 'LOANS', 750, 200, 20, C.celGold, C.celRed, 'center', 7);
      for (let x = 610; x <= 890; x += 18) inkLine(g, x, 208, x, 330, 1.5, C.fgPlumDark, 0.35);

      // Mo's gleaming trumpet mounted cleanly on the wall with crisp price tag
      if (!F.trumpet) {
        drawTrumpet(g, 818, 118, -0.04, 1.35);
        inkLine(g, 878, 124, 878, 144, 1.1, C.inkArch);
        uiCard(g, 854, 144, 48, 22, C.creamCore, null, 0.04);
        txt(g, '$' + (price / 100).toFixed(2), 878, 160, 12, C.fgIndigo, 'center', 800);
      }

      // Front window with three gleaming gold pawn spheres
      shape(g, rectPts(58, 68, 92, 122), C.creamCore, { stroke: C.inkArch, lw: 1.6 });
      for (const [bx, by] of [[88, 118], [120, 118], [104, 146]]) {
        shape(g, ellPts(bx, by, 11, 11, 12), C.celGold, { smooth: true, stroke: C.inkGold, lw: 1.1 });
      }
      dryBrushPoly(g, rectPts(48, 228, 84, 172), C.fgPlum, C.fgPlumLight, C.fgPlumDark, 71, true);
      g.restore();
    },
    mid(cam) {
      // Carved plum-burgundy counter with scalloped dentil molding (echoes the reference podium!)
      g.save();
      g.translate(-cam, 0);
      dryBrushPoly(g, [[598, 326], [904, 324], [902, 452], [600, 452]], C.fgPlum, C.fgPlumLight, C.fgPlumDark, 72, true);
      inkLine(g, 594, 326, 908, 324, 2.0, C.fgPlumDark);
      inkLine(g, 598, 340, 904, 338, 1.4, C.fgPlumDark);
      for (const px of [645, 750, 855]) {
        inkLine(g, px - 36, 356, px + 36, 356, 1.3, C.fgPlumDark);
        inkLine(g, px - 36, 356, px - 36, 434, 1.3, C.fgPlumDark);
        inkLine(g, px + 36, 356, px + 36, 434, 1.3, C.fgPlumDark);
        inkLine(g, px - 36, 434, px + 36, 434, 1.3, C.fgPlumDark);
      }
      g.restore();
    },
    fg(cam) {
      g.save();
      g.translate(-cam * 1.3, 0);
      upaFgPodium(g, 1120, 540, 150, 210, -0.08);
      g.restore();
    },
  },

  // ---------- THE BLUE LANTERN BALLROOM (100% ROOTY TOOT TOOT COURTROOM HOMAGE!) ----------
  ballroom: {
    title: 'The Blue Lantern Ballroom, Harlem', w: 1500, music: 136,
    doors: [{ x: 90, to: 'street', label: 'Downtown train', spawn: 2200 }],
    npcs: [
      { id: 'pair2a', x: 430, spec: PAIR2A, dir: 1, pose: 'dance', name: '', quiet: true },
      { id: 'pair2b', x: 496, spec: PAIR2B, dir: -1, pose: 'dance', name: '', quiet: true },
      { id: 'rudy', x: 750, spec: RUDY, dir: 1, pose: 'dance', name: 'Rudy', quiet: true },
      { id: 'dot', x: 828, spec: DOT, dir: -1, pose: 'dance', name: 'Dot' },
      { id: 'augie', x: 1260, spec: AUGIE, dir: -1, name: 'Big Augie' },
    ],
    draw(cam) {
      // 1) Exact luminous peach-apricot-cream wash from the reference photo!
      drawPeachBackdrop(W * 0.48, H * 0.58);

      // 2) Paul Julian's pitted terracotta-rose gelatin-roller paint texture:
      //    Strong & reticulated across upper walls, behind crowd, and straight through the arched windows!
      //    Clean & luminous in the central dancing pool, with organic mottled patches near the bottom edge!
      stampRollerZone(g, 0, 0, W, 255, C.rollerRose, 0.44, cam, 0);
      stampRollerPatch(g, 620, 115, 290, 130, C.rollerRose, 0.28, 1, cam, 0);
      stampRollerPatch(g, 150, 470, 240, 95, C.rollerRose, 0.22, 1, cam, 0);
      stampRollerPatch(g, 640, 485, 260, 88, C.rollerPlum, 0.20, 0, cam, 0);

      g.save();
      g.translate(-cam, 0);

      // 3) Tall slanted hand-inked arched courtroom/ballroom windows + scalloped wainscoting (right side!)
      drawArchedWindowWall(852, 5, 128, 224, 0.042);

      // 4) Picasso / Klee / Steinberg modernist spectator crowd behind the dry-brush railing!
      const beat = (time * tempo) / 60 * Math.PI * (ending ? 2 : 1);
      for (const s of BALLROOM_CROWD) {
        drawSpectator(g, s, 218, beat, ending);
      }

      // 5) Dry-brush burgundy-mahogany railing with feathery vertical posts fading into floor!
      drawRailing(-10, 845, 212, 74);

      // 6) Sculpted bandstand & vintage upright piano (right end)
      dryBrushPoly(g, [[1115, 384], [1510, 380], [1510, 412], [1110, 414]], C.fgPlum, C.fgPlumLight, C.fgPlumDark, 81, false);
      // Upright piano in deep plum-indigo gouache
      dryBrushPoly(g, [[1012, 296], [1106, 294], [1104, 404], [1014, 404]], C.fgPlumDark, C.fgPlum, C.celHair, 82, true);
      shape(g, rectPts(1024, 344, 72, 10), C.creamCore, { stroke: C.inkArch, lw: 1.0 });
      // Crisp graphic Blue Lantern bass drum
      shape(g, ellPts(1430, 326, 46, 46, 18), C.creamCore, { smooth: true, stroke: C.fgIndigo, lw: 2.2 });
      txt(g, 'BLUE', 1430, 322, 14, C.fgIndigo, 'center', 800, 2);
      txt(g, 'LANTERN', 1430, 340, 12, C.celRed, 'center', 800, 2);
      // Music stands in Prussian indigo
      for (const mx of [1170, 1320]) {
        inkLine(g, mx, 384, mx, 298, 2.2, C.fgIndigo);
        shape(g, [[mx - 26, 298], [mx + 26, 298], [mx + 20, 268], [mx - 20, 268]], C.fgIndigo, { amp: 0.3 });
        txt(g, 'BL', mx, 290, 14, C.creamCore, 'center', 800, 2);
      }

      // 7) Iconic dark charcoal-plum silhouette chair on the left (EXACT match to reference!)
      upaChairLeft(g, 268, 372, 1.06, C.fgPlumDark, false);
      // Small side table & exit door on far left
      dryBrushPoly(g, rectPts(36, 236, 78, 162), C.fgPlumDark, C.fgPlum, C.celHair, 83, true);
      upaTable(128, 444, 62, C.fgPlumDark);
      g.restore();
    },
    fg(cam) {
      // EXACT foreground framing from the Rooty Toot Toot reference photo:
      // - Deep Prussian-indigo chair silhouette with cast shadow bottom-center
      // - Carved dry-brush plum-burgundy wooden podium with dentil trim bottom-right
      // - Dark table edge peeking bottom-left
      g.save();
      g.translate(-cam * 1.18, 0);
      // Far-left foreground table edge
      dryBrushPoly(g, [[-40, 405], [75, 412], [68, 495], [-40, 495]], C.fgPlumDark, C.fgPlum, C.celHair, 84, true);
      // Bottom-center Prussian-blue chair silhouettes
      upaFgChair(g, 790, 514, 1.05, C.fgIndigo);
      upaFgChair(g, 1420, 520, 1.05, C.fgIndigo);
      // Carved plum-burgundy wooden jury-box / podium on the right!
      upaFgPodium(g, 1020, 542, 148, 224, -0.09);
      g.restore();
    },
  },
};

function shelfThing(x, y, k) {
  switch (k) {
    case 'clock':
      shape(g, ellPts(x, y - 22, 18, 18, 14), C.creamCore, { smooth: true, stroke: C.inkArch, lw: 1.4 });
      inkLine(g, x, y - 22, x, y - 34, 1.5, C.fgIndigo);
      inkLine(g, x, y - 22, x + 8, y - 18, 1.5, C.celRed);
      break;
    case 'radio':
      shape(g, [[x - 22, y], [x - 22, y - 30], [x - 12, y - 46], [x + 12, y - 46], [x + 22, y - 30], [x + 22, y]], C.fgPlum, { amp: 0.3 });
      shape(g, ellPts(x, y - 26, 10, 10, 10), C.creamCore, { smooth: true });
      break;
    case 'vase':
      shape(g, [[x - 8, y], [x - 14, y - 20], [x - 6, y - 36], [x - 8, y - 46], [x + 8, y - 46], [x + 6, y - 36], [x + 14, y - 20], [x + 8, y]], C.celBlue, { smooth: true, stroke: C.inkBlue, lw: 1.2 });
      break;
    case 'cage':
      inkCurve(g, [[x - 20, y], [x - 20, y - 36], [x, y - 54], [x + 20, y - 36], [x + 20, y]], 1.4, C.inkArch);
      for (let j = -12; j <= 12; j += 8) inkLine(g, x + j, y, x + j * 0.7, y - 44, 0.9, C.inkArch);
      shape(g, ellPts(x, y - 18, 6, 5, 8), C.celRed, { smooth: true });
      break;
    case 'typer':
      shape(g, [[x - 26, y], [x + 26, y], [x + 18, y - 22], [x - 18, y - 22]], C.fgIndigo, { amp: 0.3 });
      shape(g, rectPts(x - 20, y - 34, 40, 10), C.fgPlumDark, { amp: 0.2 });
      break;
    case 'banjo':
      shape(g, ellPts(x - 10, y - 20, 18, 18, 12), C.creamCore, { smooth: true, stroke: C.inkGold, lw: 1.4 });
      inkLine(g, x + 6, y - 28, x + 50, y - 64, 3.6, C.railingWine);
      break;
    case 'boots':
      shape(g, [[x - 20, y], [x - 20, y - 30], [x - 8, y - 30], [x - 6, y - 8], [x + 10, y - 6], [x + 12, y]], C.fgPlumDark);
      shape(g, [[x + 4, y], [x + 4, y - 26], [x + 14, y - 26], [x + 16, y - 8], [x + 28, y - 6], [x + 30, y]], C.fgIndigo);
      break;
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
const hits = [];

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
        ['"Roll up my sleeves."', () => transition(() => { F.dishes = true; card = { t: 1.6, title: 'ONE SOAPY HOUR LATER', sub: 'scrub · rinse · stack · repeat', col: '#d6e6dc' }; }, () => say([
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
      ['"Uptown, baby."', () => { addCents(-5); transition(() => { card = { t: 2, title: 'UPTOWN EXPRESS', sub: '116th Street · Harlem', col: '#f4c88c', train: true }; enter('ballroom', 160); }); }],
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
  eddie: { spec: EDDIE, name: 'Slick Eddie', set: 'duel', nerve: 16, atk: [3, 5], bg: '#e88b76', roller: C.railingWine, xp: 10, title: 'WISECRACK DUEL',
    mine: { hit: ['Nice hat, Eddie. Did it come with the head?', 'You\'re so slick, they mop the floor with you.', 'Eddie, your suit\'s louder than my horn.'], risk: ['I\'ve heard better comebacks from the El train!'], cool: ['*leans on the lamppost, unbothered*'] },
    his: ['You\'re so broke your shadow pawned itself.', 'Nice coat. Your grandpa want it back?', 'You play trumpet like a goose with a cold.', 'I\'d insult your horn, but you ain\'t got one.'],
    win: [['Slick Eddie', 'Awright, awright! Six bits. Fair and square. Don\'t tell nobody.']], reward: 75, after() { F.eddie = true; } },
  lou: { spec: LOU, name: 'Lucky Lou', set: 'cards', nerve: 22, atk: [4, 6], bg: '#b69cc4', roller: C.fgPlum, xp: 14, title: 'GIN RUMMY STARE-DOWN',
    mine: { hit: ['Your left eye twitches when you\'ve got a bad hand, Lou.', 'Is that a king up your sleeve or are you happy to see me?', 'Gin. Oh wait — not yet. Made you look.'], risk: ['I\'m all in. Every penny. Look at me, Lou.'], cool: ['*studies cards, says nothing, sips nothing*'] },
    his: ['Knock knock. That\'s me knockin\'. Ten points.', 'You hold your cards like a man holdin\' a fish.', 'I can see your hand in the pie window reflection, pal.', 'Gin! …Nah, I\'m kiddin\'. Or am I?'],
    win: [['Lucky Lou', 'Sweat\'s in my eyes, I can\'t see the spots. Take the buck. Take it!']], reward: 100, after() { F.lou = true; } },
  feld: { spec: FELD, name: 'Mr. Feld', set: 'haggle', nerve: 18, atk: [3, 6], bg: '#ecc07a', roller: C.rollerAmber, xp: 10, title: 'THE HAGGLE',
    mine: { hit: ['A dollar. It\'s got a dent, Mr. Feld. A big one.', 'The valves stick. I should know, I stuck \'em.', 'A dollar ten and I\'ll throw in a smile.'], risk: ['My mother\'s sick, my landlord\'s mean, and my dog left me for a cat.'], cool: ['*turns toward the door, slowly, very slowly*'] },
    his: ['Two dollars. I have rent too, you know.', 'Feel that brass. That\'s REAL brass.', 'Haggling hurts my heart. My heart is worth extra.', 'You know who else wanted this trumpet? Nobody. But they COULD.'],
    win: [['Mr. Feld', 'Oy. You\'d talk the stripes off a zebra. A dollar and a quarter, and not a penny less.']], reward: 0, after() { F.haggled = true; price = 125; } },
  augie: { spec: AUGIE, name: 'Big Augie', set: 'cutting', nerve: 28, atk: [4, 7], bg: '#323f68', roller: C.fgPlum, xp: 20, title: 'CUTTING CONTEST',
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
function pop(side, s, col) { battle.pops.push({ x: side ? 670 : 290, y: 240, s, col, t: 1.2 }); }
function hurtFoe(d) { const b = battle; if (b.fGuard) { d = Math.ceil(d / 2); b.fGuard = false; } b.fn = Math.max(0, b.fn - d); b.shake[1] = .35; pop(1, '-' + d, C.celRed); sfx.hit(); }
function hurtMo(d) { const b = battle; if (b.guard) { d = Math.ceil(d / 2); b.guard = false; } P.nerve = Math.max(0, P.nerve - d); b.shake[0] = .35; pop(0, '-' + d, C.celRed); sfx.hit(); }
function playerMove(i) {
  const b = battle, [label, kind] = MOVES[b.f.set][i];
  if (kind === 'item') { b.phase = 'items'; b.sel = 0; return; }
  const ln = pick(b.f.mine[kind]);
  const msgs = [{ who: 'Mo', t: ln, fx: () => { if (b.f.set === 'cutting') sfx.lick(); } }];
  if (kind === 'hit') { const d = rand(3, 6) + P.sw + b.boost; b.boost = 0; msgs.push({ t: `${label}! It lands.`, fx: () => hurtFoe(d) }); }
  if (kind === 'risk') {
    if (Math.random() < .6) { const d = rand(8, 12) + P.sw + b.boost; msgs.push({ t: `${label} — a knockout! ${b.f.name} reels.`, fx: () => hurtFoe(d) }); }
    else msgs.push({ t: `${label} falls flat. Somebody coughs.`, fx: () => { sfx.miss(); P.nerve = Math.max(1, P.nerve - 2); pop(0, '-2', C.celRed); } });
    b.boost = 0;
  }
  if (kind === 'cool') { const h = 3 + P.lv; msgs.push({ t: `Mo keeps it cool. +${h} nerve, and the next hit is halved.`, fx: () => { P.nerve = Math.min(P.max, P.nerve + h); b.guard = true; pop(0, '+' + h, C.celGreen); sfx.heal(); } }); }
  turnEnd(msgs);
}
function useItem(k) {
  P.items[k]--;
  const msgs = k === 'knish'
    ? [{ who: 'Mo', t: '*eats Mrs. Kowalski\'s knish* Mmf. Still warm.', fx: () => { P.nerve = Math.min(P.max, P.nerve + 12); pop(0, '+12', C.celGreen); sfx.heal(); } }]
    : [{ who: 'Mo', t: '*gulps the Automat coffee* Now I\'m awake.', fx: () => { P.nerve = Math.min(P.max, P.nerve + 6); battle.boost = 4; pop(0, '+6', C.celGreen); sfx.heal(); } }, { t: 'Next move hits harder.' }];
  turnEnd(msgs);
}
function turnEnd(msgs) {
  const b = battle;
  b.phase = 'msg';
  bq(msgs, () => {
    if (b.fn <= 0) return winBattle();
    const f = b.f, d = rand(f.atk[0], f.atk[1]);
    const r = Math.random();
    if (r < .15 && !b.fGuard) bq([{ who: f.name, t: '*takes a breath and steadies up*', fx: () => { b.fGuard = true; b.fn = Math.min(f.nerve, b.fn + 3); pop(1, '+3', C.celGreen); } }], back);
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
  bq([{ t: 'Mo\'s nerve is shot. He tips his cap and backs away.' }, { t: 'Shake it off — catch your breath and try again.' }], () => {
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
  g.fillStyle = C.fgPlumDark; g.beginPath(); g.rect(0, 0, W, H); g.arc(cx, cy, Math.max(0, r) * 1100, 0, Math.PI * 2, true); g.fill('evenodd');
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
  time += dt;
  music(); updTrans(dt);
  if (toast.t > 0) toast.t -= dt; if (banner.t > 0) banner.t -= dt;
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
  g.save();
  g.translate(-camX, 0);
  for (const n of sc.npcs) {
    if (n.x < camX - 110 || n.x > camX + W + 110) continue;
    let x = n.x, pose = n.pose || 'idle';
    if (pose === 'dance') x += Math.sin(time * 1.3 + n.x) * 8;
    const near = mode === 'walk' && Math.abs(n.x - player.x) < 80 && !n.quiet;
    if (near && !n.pose) pose = 'talk';
    if (mode === 'talk' && dlg && dlgStep().who === n.name) pose = 'talk';
    const dir = n.pose === 'dance' || n.pose === 'clap' ? n.dir : (Math.abs(player.x - n.x) < 300 ? Math.sign(player.x - n.x) || n.dir : n.dir);
    drawPerson(g, n.spec, x, FLOOR - (scene === 'pawn' && n.id === 'feld' ? 16 : 0), dir, time + n.x * 0.01, pose, false, tempo);
  }
  g.restore();

  if (sc.mid) sc.mid(camX);

  g.save();
  g.translate(-camX, 0);
  const pose = mode === 'end' ? 'play' : (mode === 'talk' && dlg && dlgStep().who === 'Mo') ? 'talk' : 'idle';
  drawPerson(g, MO, player.x, FLOOR, player.dir, time, pose, player.moving, tempo);
  if (F.trumpet && pose !== 'play' && mode !== 'end') {
    g.save(); g.translate(player.x, FLOOR); g.scale(player.dir, 1);
    drawTrumpet(g, -4, -104, 0.1, 0.58);
    g.restore();
  }

  // Crisp mid-century interaction tag
  const near = mode === 'walk' ? nearest() : null;
  if (near) {
    const y = near.kind === 'door' ? 208 : FLOOR - 210 - (near.n.spec.sc < 0.8 ? -46 : 0);
    const label = near.kind === 'door' ? near.d.label : near.n.name;
    g.font = `700 13px ${FONT}`;
    const w = g.measureText(label).width + 50;
    uiCard(g, near.x - w / 2, y - 22, w, 28, C.creamCore, null);
    shape(g, ellPts(near.x - w / 2 + 16, y - 8, 9, 9, 12), C.celRed, { smooth: true });
    txt(g, 'E', near.x - w / 2 + 16, y - 3.5, 12, C.creamCore, 'center', 800);
    txt(g, label, near.x - w / 2 + 32, y - 3.5, 13, C.fgIndigo, 'left', 700);
  }
  g.restore();

  sc.fg(camX);
}

function drawHUD() {
  // Sleek 1951 UPA graphic HUD badges (clean gouache cards, razor hairline border, indigo shadow)
  uiCard(g, 14, 12, 188, 34, C.creamCore, C.celBlue);
  shape(g, ellPts(38, 29, 9.5, 9.5, 12), C.celGold, { smooth: true, stroke: C.inkGold, lw: 1.1 });
  txt(g, '¢', 38, 33.5, 12, C.fgIndigo, 'center', 800);
  txt(g, money(P.cents), 54, 36, 20, C.fgIndigo, 'left', 800);
  txt(g, `MOXIE ${P.lv}`, 128, 34, 11, C.celRed, 'left', 800, 1);

  const it = [];
  if (P.items.knish) it.push(`knish ×${P.items.knish}`);
  if (P.items.coffee) it.push(`coffee ×${P.items.coffee}`);
  if (F.trumpet) it.push('trumpet');
  if (it.length) {
    uiCard(g, 14, 52, Math.max(96, it.join(' · ').length * 7.5 + 20), 22, C.creamCore, C.celGold);
    txt(g, it.join(' · '), 28, 67, 11, C.fgIndigo, 'left', 700);
  }

  const o = objective();
  if (o) {
    g.font = `700 13px ${FONT}`;
    const w = g.measureText(o).width + 32;
    uiCard(g, W - w - 14, 12, w, 30, C.celRed, C.fgIndigo);
    txt(g, o, W - w / 2 - 11, 31.5, 13, C.creamCore, 'center', 700);
  }

  if (banner.t > 0) {
    const a = clamp(banner.t, 0, 1) * clamp((3 - banner.t) * 3, 0, 1);
    g.save();
    g.globalAlpha = a;
    g.font = `800 20px ${FONT}`;
    const bw = g.measureText(banner.s.toUpperCase()).width + 76;
    uiCard(g, W / 2 - bw / 2, 62, bw, 40, C.creamCore, C.celRed, -0.015);
    titleLetter(g, banner.s.toUpperCase(), W / 2, 89, 20, C.fgIndigo, 'rgba(242, 67, 58, 0.35)', 'center', 2.5);
    g.restore();
  }

  if (toast.t > 0) {
    g.save();
    g.globalAlpha = clamp(toast.t, 0, 1);
    titleLetter(g, toast.s, 214, 38 - (2.2 - toast.t) * 6, 20, C.celRed, C.fgIndigo, 'left', 1);
    g.restore();
  }
}

function drawDialogue() {
  const s = dlgStep(); if (!s) return;
  const lines = wrap((s.text || s.ask).slice(0, Math.floor(dlg.shown)), 820, 20);
  const full = wrap(s.text || s.ask, 820, 20);
  const h = 44 + full.length * 28 + (s.opts ? s.opts.length * 32 + 6 : 0);
  const y = H - 18 - h;

  const accent = s.who === 'Mo' ? C.celBlue : s.who === 'Narrator' ? C.celMustard : C.celRed;
  uiCard(g, 40, y, 880, h, C.creamCore, accent);

  if (s.who) {
    g.font = `800 13px ${FONT}`;
    const w = g.measureText(s.who.toUpperCase()).width + 32;
    uiCard(g, 58, y - 16, w, 26, accent, null);
    txt(g, s.who.toUpperCase(), 74, y + 2, 13, s.who === 'Narrator' || s.who === 'Mo' ? C.fgIndigo : C.creamCore, 'left', 800, 1.5);
  }
  lines.forEach((l, i) => txt(g, l, 68, y + 38 + i * 28, 20, C.inkFine, 'left', s.who === 'Narrator' ? 500 : 600));

  const done = dlg.shown >= (s.text || s.ask).length;
  if (s.opts && done) {
    s.opts.forEach((o, i) => {
      const oy = y + 38 + full.length * 28 + 4 + i * 32, sel = i === dlg.sel;
      if (sel) uiCard(g, 62, oy - 4, 600, 28, '#f8dbc4', C.celRed);
      txt(g, (sel ? '▸ ' : '   ') + o[0], 78, oy + 16, 18, sel ? C.fgIndigo : C.inkArch, 'left', sel ? 800 : 600);
      hits.push({ x: 62, y: oy - 4, w: 600, h: 28, fn: () => { if (dlg && dlg.steps[dlg.i] === s) { dlg.sel = i; dlgAdvance(); } } });
    });
  } else if (done && Math.floor(time * 3) % 2) {
    txt(g, '▼', 892, y + h - 12, 13, C.celRed, 'center', 800);
  }
}

function bar(x, y, w, v, max, col, label) {
  uiCard(g, x, y, w, 18, C.creamCore, null);
  if (v > 0) {
    g.fillStyle = col;
    g.fillRect(x + 3, y + 3, (w - 6) * clamp(v / max, 0, 1), 12);
  }
  txt(g, label, x, y - 7, 13, C.creamCore, 'left', 800, 1.5);
  txt(g, `${Math.ceil(v)}/${max}`, x + w, y - 7, 12, C.creamCore, 'right', 700);
}

function drawBattle() {
  const b = battle, f = b.f;
  // Dramatic Rooty Toot Toot theatrical courtroom spotlight stage
  const bg = g.createRadialGradient(W * 0.5, H * 0.58, 60, W * 0.5, H * 0.5, W * 0.72);
  bg.addColorStop(0, C.peachMid);
  bg.addColorStop(0.55, f.bg);
  bg.addColorStop(1, C.fgPlumDark);
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);

  // Paul Julian pitted gelatin-roller mottling on upper stage & wings
  stampRollerZone(g, 0, 0, W, 320, f.roller, 0.42, 0, 0);

  // Crisp graphic spotlight cones + floor pools
  g.fillStyle = 'rgba(255, 245, 228, 0.14)';
  tracePath(g, [[220, 0], [360, 0], [470, 428], [110, 428]], true, false, 0); g.fill();
  tracePath(g, [[600, 0], [740, 0], [850, 428], [490, 428]], true, false, 0); g.fill();
  g.fillStyle = 'rgba(255, 242, 224, 0.36)';
  g.beginPath(); g.ellipse(290, 426, 175, 42, 0, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.ellipse(670, 426, 175, 42, 0, 0, Math.PI * 2); g.fill();

  // Stage rail + Picasso/Steinberg audience silhouettes along bottom edge
  dryBrushPoly(g, rectPts(-10, 456, W + 20, 90), C.fgPlumDark, C.fgPlum, C.celHair, 90, false);

  const sx0 = b.shake[0] > 0 ? Math.sin(time * 80) * 8 : 0;
  const sx1 = b.shake[1] > 0 ? Math.sin(time * 80) * 8 : 0;
  const acting = b.cur && b.phase === 'msg' ? b.cur.who : null;

  g.save(); g.translate(290 + sx0, 440); g.scale(1.26, 1.26);
  drawPerson(g, MO, 0, 0, 1, time, f.set === 'cutting' ? (acting === 'Mo' ? 'play' : 'idle') : (acting === 'Mo' ? 'talk' : 'idle'), false, tempo);
  g.restore();

  g.save(); g.translate(670 + sx1, 440); g.scale(1.26, 1.26);
  drawPerson(g, f.spec, 0, 0, -1, time + 3, f.set === 'cutting' && acting === f.name ? 'play' : acting === f.name ? 'talk' : 'idle', false, tempo);
  g.restore();

  if (b.guard) txt(g, 'COOL', 290, 186, 14, C.creamCore, 'center', 800, 2);
  if (b.fGuard) txt(g, 'STEADY', 670, 186, 14, C.creamCore, 'center', 800, 2);

  bar(60, 40, 300, b.pShow, P.max, C.celBlue, 'MO — NERVE');
  bar(600, 40, 300, b.fShow, f.nerve, C.celRed, f.name.toUpperCase() + ' — NERVE');

  for (const p of b.pops) {
    g.save(); g.globalAlpha = clamp(p.t * 2, 0, 1);
    titleLetter(g, p.s, p.x, p.y, 34, p.col, C.fgIndigo, 'center', 1);
    g.restore();
  }

  if (b.phase === 'intro') {
    const k = clamp((1.6 - b.introT) * 3, 0, 1);
    g.save(); g.translate(W / 2, 170); g.scale(k, k); g.rotate(-0.035);
    uiCard(g, -260, -46, 520, 76, C.creamCore, C.celRed);
    titleLetter(g, f.title, 0, 8, 36, C.fgIndigo, C.celRed, 'center', 3);
    g.restore();
  }

  if ((b.phase === 'msg' || b.phase === 'wait' || b.phase === 'done') && b.cur) {
    const lines = wrap(b.cur.t.slice(0, Math.floor(b.shown)), 760, 19);
    const h = 32 + Math.max(1, wrap(b.cur.t, 760, 19).length) * 26;
    uiCard(g, 80, 86, 800, h, C.creamCore, b.cur.who === 'Mo' ? C.celBlue : C.celRed);
    if (b.cur.who) txt(g, b.cur.who.toUpperCase(), 106, 108, 12, b.cur.who === 'Mo' ? C.inkBlue : C.celRed, 'left', 800, 1.5);
    lines.forEach((l, i) => txt(g, l, 106, 130 + i * 26, 19, C.inkFine, 'left', 600));
    if (b.shown >= b.cur.t.length && Math.floor(time * 3) % 2) txt(g, '▼', 860, 86 + h - 10, 13, C.celRed, 'center', 800);
  }

  if (b.phase === 'menu' || b.phase === 'items') {
    const opts = b.phase === 'menu' ? MOVES[f.set].map(m => [m[1], m[0]]) : itemList().map(i => [i[0], i[1]]);
    const n = opts.length, bw = b.phase === 'menu' ? 200 : 280, gap = 16, tot = n * bw + (n - 1) * gap, x0 = (W - tot) / 2;
    const hints = { hit: 'steady', risk: '60% big hit', cool: 'heal + guard', item: 'use a snack' };
    opts.forEach((o, i) => {
      const x = x0 + i * (bw + gap), y = 462, sel = i === b.sel;
      uiCard(g, x, y + (sel ? -6 : 0), bw, 56, sel ? C.creamCore : '#ebd7be', sel ? C.celRed : C.fgIndigo);
      if (b.phase === 'menu') {
        txt(g, `${i + 1}  ${o[1]}`, x + 18, y + 25 + (sel ? -6 : 0), 18, C.fgIndigo, 'left', 800);
        txt(g, hints[o[0]] + (o[0] === 'item' && !P.items.knish && !P.items.coffee ? ' (empty)' : ''), x + 18, y + 44 + (sel ? -6 : 0), 11.5, C.inkArch, 'left', 600);
      } else {
        txt(g, o[1], x + 18, y + 34 + (sel ? -6 : 0), 15, C.fgIndigo, 'left', 700);
      }
      hits.push({ x, y: y - 6, w: bw, h: 64, fn: () => { if (!battle) return; if (b.phase === 'menu') { b.sel = i; playerMove(i); } else if (b.phase === 'items') chooseItem(itemList()[i]); } });
    });
  }
}

// ---------- TITLE SCREEN (100% ROOTY TOOT TOOT REFERENCE COMPOSITION!) ----------
function drawTitle() {
  // 1) Exact luminous peach-apricot gouache wash
  drawPeachBackdrop(W * 0.46, H * 0.56);

  // 2) Paul Julian's pitted terracotta-rose gelatin-roller mottling on upper wall & arched windows!
  stampRollerZone(g, 0, 0, W, 255, C.rollerRose, 0.45, 0, 0);
  stampRollerPatch(g, 660, 125, 280, 140, C.rollerRose, 0.30, 1, 0, 0);
  stampRollerPatch(g, 560, 485, 250, 88, C.rollerPlum, 0.22, 0, 0, 0);

  // 3) Slanted hand-inked arched windows + scalloped wainscoting on the right!
  drawArchedWindowWall(516, 3, 146, 214, 0.048);

  // 4) Picasso / Steinberg geometric spectators behind the dry-brush railing on the left!
  const beat = time * 2.1 * Math.PI;
  for (const s of TITLE_CROWD) drawSpectator(g, s, 216, beat, false);

  // 5) Dry-brush burgundy-mahogany railing with feathery vertical posts!
  drawRailing(-10, 472, 206, 70);

  // 6) Dark charcoal-plum arched chair silhouette left (exact reference placement!)
  upaChairLeft(g, 142, 366, 1.06, C.fgPlumDark, false);

  // 7) CENTERPIECE DANCERS — EXACT ROOTY TOOT TOOT SILHOUETTE & PALETTE!
  //    Mo (electric powder-blue suit, cobalt ink, vermilion head, splayed 5-finger red hand)
  //    dancing hand-in-hand with Dot (blazing lineless vermilion-red A-line dress & wide red hat)!
  g.save();
  g.translate(468, 412);
  g.scale(1.16, 1.16);
  drawPerson(g, MO, 0, 0, 1, time, 'dance', false, 128);
  g.restore();

  g.save();
  g.translate(588, 418);
  g.scale(1.14, 1.14);
  drawPerson(g, DOT, 0, 0, 1, time + 0.15, 'dance', false, 128);
  g.restore();

  // 8) Foreground dark framing pieces (EXACT match to reference photo!)
  dryBrushPoly(g, [[-12, 388], [52, 396], [46, 510], [-12, 510]], C.fgPlumDark, C.fgPlum, C.celHair, 91, true);
  upaFgChair(g, 608, 512, 1.08, C.fgIndigo);
  upaFgPodium(g, 796, 544, 174, 240, -0.095);

  // 9) Authentic 1951 UPA theatrical title card lettering (clean, bold, graphic, sitting high!)
  g.save();
  g.translate(W * 0.5, 68);
  g.rotate(-0.018);
  shape(g, [[-296, -46], [302, -52], [310, 34], [-302, 39]], 'rgba(252, 234, 215, 0.86)', { amp: 0.5 });
  inkLine(g, -292, 37, 300, 32, 2.0, C.fgIndigo, 0.35);
  titleLetter(g, 'HOCK SHOP BLUES', 0, 4, 54, C.celRed, C.fgIndigo, 'center', 4);
  txt(g, 'NEW YORK · 1934  —  A CARTOON-MODERN RPG', 0, 27, 13, C.fgIndigo, 'center', 800, 3);
  g.restore();

  // Start prompt pill in sleek UPA crimson & cream
  if (Math.floor(time * 2) % 2 || time < 1.2) {
    uiCard(g, W / 2 - 148, 492, 296, 34, C.celRed, C.fgIndigo);
    txt(g, 'PRESS ENTER / TAP TO START', W / 2 + 2, 514, 14, C.creamCore, 'center', 800, 1.5);
  }
}

function drawCard() {
  g.fillStyle = card.col; g.fillRect(0, 0, W, H);
  stampRollerZone(g, 0, 0, W, H, C.rollerRose, 0.25, 0, 0);
  if (card.train) {
    for (let k = 0; k < 14; k++) inkLine(g, 0, 120 + k * 30, W, 120 + k * 30, 1.0, 'rgba(74, 33, 37, 0.22)');
    const x = ((time * 900) % (W + 900)) - 700;
    for (let k = 0; k < 4; k++) {
      const cx = x + k * 180;
      shape(g, [[cx, 410], [cx + 170, 410], [cx + 170, 340], [cx + 160, 330], [cx + 10, 330], [cx, 340]], k ? C.celTeal : C.celRed, { stroke: k ? C.inkTeal : C.inkRed, lw: 1.5 });
      for (let j = 0; j < 5; j++) shape(g, rectPts(cx + 14 + j * 30, 346, 20, 24), C.creamCore, { stroke: C.inkArch, lw: 1.0 });
    }
    for (let k = 0; k < 8; k++) inkLine(g, x - 40 - k * 50, 360 + k * 6, x - 120 - k * 70, 360 + k * 6, 1.6, C.fgIndigo);
  } else {
    for (let k = 0; k < 6; k++) shape(g, ellPts(200 + k * 110, 380 + Math.sin(time * 4 + k) * 12, 30, 22, 12), C.celWhite, { smooth: true, stroke: C.inkArch, lw: 1.2 });
    shape(g, ellPts(480, 420, 110, 28, 16), C.creamCore, { smooth: true, stroke: C.inkArch, lw: 1.4 });
  }
  titleLetter(g, card.title, W / 2, 210, 52, C.fgIndigo, C.celRed, 'center', 5);
  txt(g, card.sub, W / 2, 256, 18, C.inkArch, 'center', 700, 2);
}

function drawEnd() {
  if (endT < 3.5) return;
  const k = clamp((endT - 3.5) * 1.5, 0, 1);
  g.save();
  g.translate(W / 2, 134); g.scale(k * 0.82, k * 0.82); g.rotate(0.02);
  uiCard(g, -300, -86, 600, 196, C.creamCore, C.celRed);
  titleLetter(g, 'THE END', 0, -10, 68, C.celRed, C.fgIndigo, 'center', 7);
  txt(g, 'Mo played the late set till four in the morning.', 0, 34, 17, C.inkFine, 'center', 600);
  txt(g, 'Nobody went home broke — not in spirit, anyway.', 0, 60, 17, C.inkFine, 'center', 600);
  if (endT > 9 && Math.floor(time * 2) % 2) txt(g, 'PRESS ENTER TO PLAY AGAIN', 0, 92, 13, C.celRed, 'center', 800, 2);
  g.restore();
}

let last = performance.now(), dt = 0;
function frame(now) {
  dt = Math.min(0.05, (now - last) / 1000); last = now;
  update(dt);
  hits.length = 0;
  g.setTransform(SCALE, 0, 0, SCALE, 0, 0);
  if (trans && trans.phase === 'card' && card) drawCard();
  else if (mode === 'title') drawTitle();
  else if (battle) drawBattle();
  else {
    drawWorld();
    if (mode !== 'end') drawHUD();
    if (mode === 'talk' && dlg) drawDialogue();
    if (mode === 'end') drawEnd();
  }
  // Subtle 35mm Technicolor film grain (preserves crisp cel blue & vermilion!)
  filmPass(g, time);
  drawTrans();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

window.__hsb = {
  F, P,
  get mode() { return mode; },
  setMode(m) { mode = m; trans = null; battle = null; dlg = null; card = null; },
  get scene() { return scene; },
  enter(id, x) { mode = 'walk'; trans = null; battle = null; dlg = null; banner.t = 0; enter(id, x); banner.t = 0; },
  player,
  startBattle(id) {
    const f = FOES[id];
    battle = { id, f, fn: f.nerve, fShow: f.nerve, pShow: P.nerve, sel: 0, phase: 'menu', q: [], cur: null, curT: 0, guard: false, fGuard: false, boost: 0, shake: [0, 0], pops: [], introT: 0, sub: null };
    mode = 'battle'; trans = null; P.nerve = P.max;
  },
  get battle() { return battle; },
  get trans() { return !!trans; },
};

// Optional URL jump for direct scene inspection / preview capture
const sp = new URLSearchParams(location.search);
if (sp.get('canvas') === '1') {
  document.body.innerHTML = '';
  document.body.style.cssText = 'margin:0;overflow:hidden;background:#000';
  cv.style.cssText = 'display:block;width:960px;height:540px';
  document.body.appendChild(cv);
}
const jump = sp.get('scene');
if (jump) {
  if (jump.startsWith('battle:')) window.__hsb.startBattle(jump.slice(7));
  else if (SCENES[jump]) window.__hsb.enter(jump, Number(sp.get('x')) || 420);
}
})();
