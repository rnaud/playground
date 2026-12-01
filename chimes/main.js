import { CHIMES, noteName, pitchClasses } from './data.js';
import { ChimeSynth } from './synth.js';

const $ = (s) => document.querySelector(s);
const cvs = $('#stage');
const g = cvs.getContext('2d');
const params = new URLSearchParams(location.search);

let W = 0, H = 0, DPR = 1;
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  W = innerWidth;
  H = innerHeight;
  cvs.width = Math.round(W * DPR);
  cvs.height = Math.round(H * DPR);
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
}
addEventListener('resize', resize);
resize();

// ---------- helpers ----------
const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;
function hash(i) { const s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }
function noise(x) { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return lerp(hash(i), hash(i + 1), u); }
function hexRgb(h) { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
const rgb = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
function hslRgb(h, s, l) {
  s /= 100; l /= 100;
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0) * 255, f(8) * 255, f(4) * 255];
}
function paletteOf(c) {
  return {
    top: hexRgb(c.bg[0]),
    bottom: hexRgb(c.bg[1]),
    accent: hexRgb(c.accent),
    rods: c.rods.map((_, i) => hslRgb(lerp(c.hues[0], c.hues[1], i / 7), c.sat, 66)),
  };
}
function mixPalette(a, b, t) {
  const m = (x, y) => x.map((v, i) => lerp(v, y[i], t));
  return { top: m(a.top, b.top), bottom: m(a.bottom, b.bottom), accent: m(a.accent, b.accent), rods: a.rods.map((r, i) => m(r, b.rods[i])) };
}

// ---------- state ----------
let chimeIndex = Math.max(0, CHIMES.findIndex((c) => c.id === params.get('chime')));
let chime = CHIMES[chimeIndex];
let palFrom = paletteOf(chime), palTo = palFrom, palT = 1, pal = palFrom;

let synth = null;
let breeze = 0.45;
let volume = 0.75;

const N = 8;
const rods = Array.from({ length: N }, (_, i) => ({ angle: (i / N) * TAU, energy: 0, swing: 0, swingV: 0, last: -1, label: 0 }));
const clapper = { x: 0, y: 0, vx: 0, vy: 0 };
const sail = { x: 0, y: 0, vx: 0, vy: 0 };
let rot = 0.35;
let sway = 0, swayV = 0;
const userWind = { x: 0, y: 0 };
let time = 19; // starts inside a gusty stretch of the wind noise

const motes = [];
const ripples = [];
const dust = Array.from({ length: 70 }, () => ({ x: Math.random(), y: Math.random(), z: 0.3 + Math.random() * 0.7, p: Math.random() * TAU }));
let glow = 0;

// ---------- geometry ----------
// Chime frame: ring radius 1, x/y horizontal, h downward in screen px.
function layout() {
  const s = Math.min(W, H * 1.05);
  const rx = s * 0.15;
  const ry = rx * 0.46;
  const capY = H * 0.17;
  const Lmax = H * 0.4;
  const fmin = Math.min(...chime.rods);
  const lengths = chime.rods.map((f) => Lmax * Math.pow(fmin / f, 0.33));
  const hC = Math.min(...lengths) * 0.6;
  const cx = W / 2 + sway * rx * 0.25;
  return { rx, ry, capY, lengths, hC, cx, floorY: H * 0.8, rodW: Math.max(4, rx * 0.085) };
}
function project(L, x, y, h) {
  const c = Math.cos(rot), s = Math.sin(rot);
  const X = x * c - y * s;
  const Z = x * s + y * c;
  return { x: L.cx + X * L.rx, y: L.capY + Z * L.ry + h, z: Z };
}
function rodGeom(L, i) {
  const r = rods[i];
  const ca = Math.cos(r.angle), sa = Math.sin(r.angle);
  const top = project(L, ca, sa, 0);
  const sw = r.swing;
  const bot = project(L, ca * (1 + sw), sa * (1 + sw), L.lengths[i]);
  return { top, bot, z: top.z };
}

// ---------- striking ----------
let strikeCount = 0;
function strike(i, vel) {
  const r = rods[i];
  if (time - r.last < 0.045) return;
  r.last = time;
  strikeCount++;
  vel = clamp(vel, 0.03, 1);
  r.energy = Math.min(1.3, r.energy + vel * 0.8);
  r.swingV += vel * 0.9;
  r.label = 1;
  glow = Math.min(1.4, glow + vel * 0.35);

  const L = layout();
  const hit = project(L, Math.cos(r.angle), Math.sin(r.angle), L.hC);
  const col = pal.rods[i];
  const count = Math.round(4 + vel * 14);
  for (let k = 0; k < count; k++) {
    const a = Math.random() * TAU;
    const sp = 20 + Math.random() * 90 * vel;
    motes.push({ x: hit.x, y: hit.y + (Math.random() - 0.5) * L.lengths[i] * 0.5, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.5 - 20, life: 0, max: 2.5 + Math.random() * 3.5, col, size: 1 + Math.random() * 2.2 });
  }
  if (motes.length > 900) motes.splice(0, motes.length - 900);
  ripples.push({ x: hit.x, r: L.rx * 0.15, life: 0, max: 3.5 + vel * 2, col, a: 0.25 + vel * 0.5 });
  if (ripples.length > 60) ripples.shift();

  if (synth) synth.strike(chime, i, vel, (hit.x - L.cx) / (L.rx * 1.6));
}

// ---------- physics ----------
const CONTACT = 0.74;
function windAt(t) {
  const gust = (0.08 + Math.max(0, noise(t * 0.18) * 1.35 - 0.35)) * (0.55 + 0.45 * noise(t * 1.1 + 40));
  const dir = (noise(t * 0.04 + 9) - 0.5) * 2.6;
  return { x: Math.cos(dir) * gust * breeze, y: Math.sin(dir) * gust * breeze * 0.6, gust: gust * breeze };
}

function step(dt) {
  time += dt;
  const w = windAt(time);
  const wx = w.x + userWind.x, wy = w.y + userWind.y;
  userWind.x *= Math.exp(-dt * 1.6);
  userWind.y *= Math.exp(-dt * 1.6);
  const strength = Math.hypot(wx, wy);

  // Whole chime sways a little and turns slowly.
  swayV += (-sway * 4 + wx * 2.5 - swayV * 1.2) * dt;
  sway += swayV * dt;
  rot += dt * (0.05 + wx * 0.05);

  // Wind in the chime's rotating frame.
  const c = Math.cos(-rot), s = Math.sin(-rot);
  const fx = wx * c - wy * s, fy = wx * s + wy * c;

  // Sail catches the wind and drags the clapper through its thread. The steady
  // push only leans it against the rods; the turbulence is what makes it ring.
  const tx = ((noise(time * 1.7 + 3) - 0.5) * 1.4 + (noise(time * 4.1 + 70) - 0.5)) * strength * 80;
  const ty = ((noise(time * 1.5 + 33) - 0.5) * 1.4 + (noise(time * 3.7 + 90) - 0.5)) * strength * 80;
  sail.vx += (fx * 8 + tx - (sail.x - clapper.x * 1.6) * 6 - sail.vx * 1.4) * dt;
  sail.vy += (fy * 8 + ty - (sail.y - clapper.y * 1.6) * 6 - sail.vy * 1.4) * dt;
  sail.x += sail.vx * dt;
  sail.y += sail.vy * dt;

  const ax = -clapper.x * 8 - clapper.vx * 0.6 + (sail.x - clapper.x * 1.6) * 6;
  const ay = -clapper.y * 8 - clapper.vy * 0.6 + (sail.y - clapper.y * 1.6) * 6;
  clapper.vx += ax * dt;
  clapper.vy += ay * dt;
  clapper.x += clapper.vx * dt;
  clapper.y += clapper.vy * dt;

  const d = Math.hypot(clapper.x, clapper.y);
  if (d > CONTACT) {
    const nx = clapper.x / d, ny = clapper.y / d;
    const vn = clapper.vx * nx + clapper.vy * ny;
    if (vn > 0) {
      const a = Math.atan2(ny, nx);
      const seg = TAU / N;
      const k = ((Math.round(a / seg) % N) + N) % N;
      let off = a - k * seg;
      off = Math.atan2(Math.sin(off), Math.cos(off));
      const centred = 1 - Math.abs(off) / (seg / 2);
      if (vn > 0.15) strike(k, (vn / 1.8) * (0.55 + 0.45 * centred));
      clapper.vx -= 1.6 * vn * nx;
      clapper.vy -= 1.6 * vn * ny;
      // A glancing blow nudges the clapper sideways along the ring.
      const tx = -ny, ty = nx;
      const kick = -off * vn * 0.6;
      clapper.vx += tx * kick;
      clapper.vy += ty * kick;
    }
    clapper.x = nx * CONTACT;
    clapper.y = ny * CONTACT;
  }

  for (const r of rods) {
    r.swingV += (-r.swing * 60 - r.swingV * 3) * dt;
    r.swing += r.swingV * dt * 0.06;
    r.energy *= Math.exp(-dt * 0.9);
    r.label *= Math.exp(-dt * 0.7);
  }
  glow *= Math.exp(-dt * 0.5);

  for (const m of motes) {
    m.life += dt;
    m.vx += (wx * 40 - m.vx * 0.8) * dt;
    m.vy += (-14 - m.vy * 0.6) * dt;
    m.x += m.vx * dt;
    m.y += m.vy * dt;
  }
  for (let i = motes.length - 1; i >= 0; i--) if (motes[i].life > motes[i].max) motes.splice(i, 1);
  for (const r of ripples) r.life += dt;
  for (let i = ripples.length - 1; i >= 0; i--) if (ripples[i].life > ripples[i].max) ripples.splice(i, 1);

  for (const p of dust) {
    p.x += (wx * 0.08 + 0.004) * dt * p.z;
    p.y += (Math.sin(time * 0.3 + p.p) * 0.004 - 0.003) * dt * p.z;
    if (p.x > 1.05) p.x -= 1.1;
    if (p.x < -0.05) p.x += 1.1;
    if (p.y < -0.05) p.y += 1.1;
  }
}

// ---------- drawing ----------
function drawBackground(L) {
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, rgb(pal.top));
  bg.addColorStop(1, rgb(pal.bottom));
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);

  const cy = L.capY + L.hC;
  const R = Math.max(W, H) * 0.6;
  const rg = g.createRadialGradient(L.cx, cy, 0, L.cx, cy, R);
  rg.addColorStop(0, rgb(pal.accent, 0.1 + glow * 0.16));
  rg.addColorStop(0.35, rgb(pal.accent, 0.035 + glow * 0.05));
  rg.addColorStop(1, rgb(pal.accent, 0));
  g.fillStyle = rg;
  g.fillRect(0, 0, W, H);

  // Floor plane
  const fl = g.createLinearGradient(0, L.floorY - 40, 0, H);
  fl.addColorStop(0, rgb(pal.bottom, 0));
  fl.addColorStop(1, rgb([0, 0, 0], 0.35));
  g.fillStyle = fl;
  g.fillRect(0, L.floorY - 40, W, H);

  g.save();
  g.globalCompositeOperation = 'lighter';
  for (const p of dust) {
    const x = p.x * W, y = p.y * H;
    const a = 0.06 + 0.1 * p.z * (0.6 + 0.4 * Math.sin(time * 0.8 + p.p));
    g.fillStyle = rgb(pal.accent, a);
    g.beginPath();
    g.arc(x, y, 0.6 + p.z * 1.3, 0, TAU);
    g.fill();
  }
  g.restore();
}

function drawRipples(L) {
  g.save();
  g.globalCompositeOperation = 'lighter';
  for (const r of ripples) {
    const t = r.life / r.max;
    const rad = r.r + t * L.rx * 3.2;
    const a = r.a * (1 - t) * (1 - t);
    g.strokeStyle = rgb(r.col, a);
    g.lineWidth = 1.5;
    g.beginPath();
    g.ellipse(r.x, L.floorY, rad, rad * 0.16, 0, 0, TAU);
    g.stroke();
    g.strokeStyle = rgb(r.col, a * 0.4);
    g.beginPath();
    g.ellipse(r.x, L.floorY, rad * 0.7, rad * 0.7 * 0.16, 0, 0, TAU);
    g.stroke();
  }
  g.restore();
}

// Circular spectrum around the chime: real analyser data once audio runs,
// otherwise a picture of the same partials built from rod energy.
const HALO_BARS = 144;
const haloVals = new Float32Array(HALO_BARS);
function drawHalo(L) {
  const cx = L.cx, cy = L.capY + L.hC;
  const R0 = L.rx * 2.3;
  const fLo = 250, fHi = 8000;
  let spec = null;
  if (synth) spec = synth.readSpectrum();
  for (let b = 0; b < HALO_BARS; b++) {
    const f = fLo * Math.pow(fHi / fLo, b / (HALO_BARS - 1));
    let v = 0;
    if (spec) {
      const bin = Math.round(f * synth.analyser.fftSize / synth.ctx.sampleRate);
      v = Math.max(0, (spec[bin] - 70) / 185);
    } else {
      for (let i = 0; i < N; i++) {
        const e = rods[i].energy;
        if (e < 0.01) continue;
        for (const [r, a] of [[1, 1], [2.785, chime.p2 * 0.8], [5.45, 0.3]]) {
          const d = Math.log2(f / (chime.rods[i] * r)) * 24;
          v += e * a * Math.exp(-d * d);
        }
      }
      v = Math.min(1, v * 0.7);
    }
    haloVals[b] = lerp(haloVals[b], v, 0.35);
  }
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.lineCap = 'round';
  for (let b = 0; b < HALO_BARS; b++) {
    const v = haloVals[b];
    const a = -Math.PI / 2 + (b / HALO_BARS) * TAU;
    const len = 3 + v * L.rx * 1.3;
    const ca = Math.cos(a), sa = Math.sin(a);
    const col = pal.rods[Math.min(7, Math.floor((b / HALO_BARS) * 8))];
    g.strokeStyle = rgb(col, 0.12 + v * 0.6);
    g.lineWidth = 1.6;
    g.beginPath();
    g.moveTo(cx + ca * R0, cy + sa * R0);
    g.lineTo(cx + ca * (R0 + len), cy + sa * (R0 + len));
    g.stroke();
  }
  g.strokeStyle = rgb(pal.accent, 0.08);
  g.lineWidth = 1;
  g.beginPath();
  g.arc(cx, cy, R0 - 6, 0, TAU);
  g.stroke();
  g.restore();
}

function drawRod(L, i, geo) {
  const r = rods[i];
  const depth = (geo.z + 1) / 2; // 0 back, 1 front
  const w = L.rodW * (0.85 + depth * 0.25);
  const shimmer = Math.sin(time * 70 + i * 3) * r.energy * 0.7;
  const x0 = geo.top.x, y0 = geo.top.y, x1 = geo.bot.x + shimmer, y1 = geo.bot.y;
  const col = pal.rods[i];
  const shade = 0.45 + depth * 0.55;

  const grad = g.createLinearGradient(x0 - w / 2, 0, x0 + w / 2, 0);
  const base = col.map((c) => c * 0.35 + 55);
  grad.addColorStop(0, rgb(base.map((c) => c * 0.5 * shade)));
  grad.addColorStop(0.32, rgb(base.map((c) => Math.min(255, c * 2.4 * shade + 30))));
  grad.addColorStop(0.5, rgb(base.map((c) => c * 1.3 * shade)));
  grad.addColorStop(1, rgb(base.map((c) => c * 0.35 * shade)));
  g.strokeStyle = grad;
  g.lineWidth = w;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(x0, y0);
  g.lineTo(x1, y1);
  g.stroke();

  if (r.energy > 0.01) {
    g.save();
    g.globalCompositeOperation = 'lighter';
    const e = Math.min(1, r.energy);
    g.shadowColor = rgb(col, 0.9);
    g.shadowBlur = 10 + 30 * e;
    g.strokeStyle = rgb(col, 0.25 + 0.6 * e);
    g.lineWidth = w * 0.7;
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
    g.stroke();
    g.shadowBlur = 0;
    g.strokeStyle = rgb([255, 255, 255], 0.5 * e);
    g.lineWidth = w * 0.22;
    g.stroke();
    g.restore();
  }

  if (r.label > 0.03) {
    g.save();
    g.font = '500 12px system-ui, -apple-system, sans-serif';
    g.textAlign = 'center';
    g.fillStyle = rgb(col, r.label * 0.9);
    g.fillText(noteName(chime.rods[i]), x1, y1 + 20);
    g.restore();
  }
}

function drawCap(L) {
  // Drawn after the rods behind it, so it hides their tops.
  const cy = L.capY - 6;
  const rx = L.rx * 1.18, ry = L.ry * 1.18;
  {
    g.strokeStyle = rgb(pal.accent, 0.35);
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(L.cx, 0);
    g.lineTo(L.cx, cy - ry - 6);
    g.stroke();
    const top = g.createLinearGradient(L.cx - rx, 0, L.cx + rx, 0);
    const wood = pal.bottom.map((c, k) => c * 0.6 + pal.accent[k] * 0.12 + 18);
    top.addColorStop(0, rgb(wood.map((c) => c * 0.8)));
    top.addColorStop(0.45, rgb(wood.map((c) => c * 2)));
    top.addColorStop(1, rgb(wood.map((c) => c * 0.7)));
    g.fillStyle = top;
    g.beginPath();
    g.ellipse(L.cx, cy - 10, rx, ry, 0, 0, TAU);
    g.fill();
    g.fillStyle = rgb(wood.map((c) => c * 0.55));
    g.fillRect(L.cx - rx, cy - 10, rx * 2, 10);
    g.beginPath();
    g.ellipse(L.cx, cy, rx, ry, 0, 0, Math.PI);
    g.fill();
    g.strokeStyle = rgb(pal.accent, 0.35 + glow * 0.3);
    g.lineWidth = 1.2;
    g.beginPath();
    g.ellipse(L.cx, cy - 10, rx, ry, 0, Math.PI, TAU);
    g.stroke();
    g.fillStyle = rgb(pal.accent, 0.6);
    g.beginPath();
    g.arc(L.cx, cy - ry - 6, 2.5, 0, TAU);
    g.fill();
  }
}

function drawClapperAndSail(L) {
  const p = project(L, clapper.x, clapper.y, L.hC);
  const sm = Math.hypot(sail.x, sail.y);
  const sk = sm > 1e-6 ? (1.3 * Math.tanh(sm / 1.3)) / sm : 1;
  const sp = project(L, sail.x * sk, sail.y * sk, Math.max(...L.lengths) + H * 0.03);
  const capC = project(L, 0, 0, -6);

  g.strokeStyle = rgb(pal.accent, 0.4);
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(capC.x, capC.y);
  g.lineTo(p.x, p.y);
  g.lineTo(sp.x, sp.y);
  g.stroke();

  // Clapper: a faceted crystal disc.
  const cr = L.rx * 0.24;
  const grd = g.createLinearGradient(p.x - cr, p.y - cr, p.x + cr, p.y + cr);
  grd.addColorStop(0, rgb(pal.accent.map((c) => Math.min(255, c * 0.6 + 120)), 0.95));
  grd.addColorStop(0.5, rgb(pal.accent.map((c) => c * 0.5), 0.9));
  grd.addColorStop(1, rgb(pal.accent.map((c) => Math.min(255, c * 0.8 + 60)), 0.95));
  g.fillStyle = grd;
  g.beginPath();
  g.ellipse(p.x, p.y, cr, cr * 0.42, 0, 0, TAU);
  g.fill();
  g.fillStyle = rgb([255, 255, 255], 0.22);
  g.beginPath();
  g.ellipse(p.x - cr * 0.2, p.y - cr * 0.12, cr * 0.55, cr * 0.16, -0.15, 0, TAU);
  g.fill();

  // Sail: a leaf that turns in the wind.
  const flutter = Math.sin(time * 3.1) * 0.25 + (noise(time * 1.7) - 0.5) * 0.8;
  const ang = Math.atan2(sp.x - p.x, sp.y - p.y);
  const sw = L.rx * 0.38 * (0.55 + 0.45 * Math.abs(Math.cos(time * 1.3 + flutter)));
  const sh = H * 0.11;
  g.save();
  g.translate(sp.x, sp.y);
  g.rotate(-ang * 0.6 + flutter * 0.15);
  const sg = g.createLinearGradient(-sw, 0, sw, 0);
  sg.addColorStop(0, rgb(pal.accent.map((c) => c * 0.35)));
  sg.addColorStop(0.5, rgb(pal.accent.map((c) => c * 0.75)));
  sg.addColorStop(1, rgb(pal.accent.map((c) => c * 0.3)));
  g.fillStyle = sg;
  g.beginPath();
  g.moveTo(0, 0);
  g.bezierCurveTo(sw, sh * 0.25, sw * 0.8, sh * 0.8, 0, sh);
  g.bezierCurveTo(-sw * 0.8, sh * 0.8, -sw, sh * 0.25, 0, 0);
  g.fill();
  g.strokeStyle = rgb(pal.accent, 0.35);
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(0, 2);
  g.lineTo(0, sh - 4);
  g.stroke();
  g.restore();
  return p.z;
}

function drawMotes() {
  g.save();
  g.globalCompositeOperation = 'lighter';
  for (const m of motes) {
    const t = m.life / m.max;
    const a = (t < 0.1 ? t / 0.1 : 1 - (t - 0.1) / 0.9) * 0.8;
    g.fillStyle = rgb(m.col, a);
    g.beginPath();
    g.arc(m.x, m.y, m.size * (1 - t * 0.4), 0, TAU);
    g.fill();
  }
  g.restore();
}

function draw() {
  const L = layout();
  drawBackground(L);
  drawRipples(L);
  drawHalo(L);

  const geos = rods.map((_, i) => rodGeom(L, i));
  const clapZ = project(L, clapper.x, clapper.y, 0).z;
  const order = [...rods.keys()].sort((a, b) => geos[a].z - geos[b].z);
  let clapDrawn = false;
  let capDrawn = false;
  for (const i of order) {
    if (!capDrawn && geos[i].z >= -0.2) {
      drawCap(L);
      capDrawn = true;
    }
    if (!clapDrawn && geos[i].z > clapZ * CONTACT + 0.02 && geos[i].z > -0.05) {
      drawClapperAndSail(L);
      clapDrawn = true;
    }
    drawRod(L, i, geos[i]);
  }
  if (!clapDrawn) drawClapperAndSail(L);
  drawMotes();
}

// ---------- loop ----------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (palT < 1) {
    palT = Math.min(1, palT + dt / 1.2);
    pal = mixPalette(palFrom, palTo, palT * palT * (3 - 2 * palT));
  }
  const sub = 4;
  for (let k = 0; k < sub; k++) step(dt / sub);
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---------- UI ----------
const chipsEl = $('#chips');
function renderChips() {
  chipsEl.innerHTML = '';
  for (const fam of ['Elements', 'Earth']) {
    const grp = document.createElement('div');
    grp.className = 'family';
    grp.innerHTML = `<span class="fam">${fam}</span>`;
    CHIMES.forEach((c, i) => {
      if (c.family !== fam) return;
      const b = document.createElement('button');
      b.className = 'chip' + (i === chimeIndex ? ' on' : '');
      b.style.setProperty('--c', c.accent);
      b.innerHTML = `<i></i>${c.name}`;
      b.title = `${c.name}: ${pitchClasses(c.rods).join(' · ')}`;
      b.addEventListener('click', () => selectChime(i));
      grp.appendChild(b);
    });
    chipsEl.appendChild(grp);
  }
}
function selectChime(i) {
  chimeIndex = (i + CHIMES.length) % CHIMES.length;
  chime = CHIMES[chimeIndex];
  palFrom = pal;
  palTo = paletteOf(chime);
  palT = 0;
  renderChips();
  $('#name').textContent = chime.name;
  $('#notes').textContent = pitchClasses(chime.rods).join(' · ');
  document.documentElement.style.setProperty('--accent', chime.accent);
  const u = new URL(location.href);
  u.searchParams.set('chime', chime.id);
  history.replaceState(null, '', u);
}
renderChips();
selectChime(chimeIndex);

const breezeEl = $('#breeze');
breezeEl.value = breeze * 100;
breezeEl.addEventListener('input', () => { breeze = breezeEl.value / 100; });
const volEl = $('#volume');
volEl.value = volume * 100;
volEl.addEventListener('input', () => { volume = volEl.value / 100; if (synth) synth.setVolume(volume); });

function startAudio() {
  if (!synth) {
    synth = new ChimeSynth();
    synth.setVolume(volume);
  }
  if (synth.ctx.state === 'suspended') synth.ctx.resume();
  $('#intro').classList.add('gone');
}
$('#intro').addEventListener('click', startAudio);
if (params.has('shot')) {
  // Headless capture: no intro, and a few seconds of breeze already played.
  $('#intro').style.display = 'none';
  breeze = 0.85;
  for (let k = 0; k < 2400; k++) step(1 / 240);
  document.body.dataset.strikes = strikeCount;
  breeze = 0.45;
}

// Pointer: tap a rod to strike it, drag to blow, sweep across rods to brush them.
let drag = null;
function rodAt(x, y, x2 = x, y2 = y) {
  const L = layout();
  let best = -1, bestZ = -9;
  for (let i = 0; i < N; i++) {
    const geo = rodGeom(L, i);
    const hit = x === x2 && y === y2
      ? distToSeg(x, y, geo.top.x, geo.top.y, geo.bot.x, geo.bot.y) < L.rodW * 1.6
      : segCross(x, y, x2, y2, geo.top.x, geo.top.y, geo.bot.x, geo.bot.y);
    if (hit && geo.z > bestZ) { best = i; bestZ = geo.z; }
  }
  return best;
}
function distToSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy), 0, 1);
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}
function segCross(ax, ay, bx, by, cx, cy, dx, dy) {
  const d = (bx - ax) * (dy - cy) - (by - ay) * (dx - cx);
  if (Math.abs(d) < 1e-9) return false;
  const t = ((cx - ax) * (dy - cy) - (cy - ay) * (dx - cx)) / d;
  const u = ((cx - ax) * (by - ay) - (cy - ay) * (bx - ax)) / d;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1;
}
cvs.addEventListener('pointerdown', (e) => {
  startAudio();
  cvs.setPointerCapture(e.pointerId);
  const i = rodAt(e.clientX, e.clientY);
  if (i >= 0) strike(i, 0.75);
  drag = { x: e.clientX, y: e.clientY, t: performance.now() };
});
cvs.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const now = performance.now();
  const dt = Math.max(8, now - drag.t) / 1000;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  const speed = Math.hypot(dx, dy) / dt;
  const i = rodAt(drag.x, drag.y, e.clientX, e.clientY);
  if (i >= 0) strike(i, clamp(speed / 1800, 0.15, 1));
  const k = 1 / Math.max(W, 600);
  userWind.x = clamp(userWind.x + (dx / dt) * k * 0.08, -3, 3);
  userWind.y = clamp(userWind.y + (dy / dt) * k * 0.05, -3, 3);
  drag = { x: e.clientX, y: e.clientY, t: now };
});
const endDrag = () => { drag = null; };
cvs.addEventListener('pointerup', endDrag);
cvs.addEventListener('pointercancel', endDrag);

let savedBreeze = breeze || 0.45;
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' && e.key !== ' ') return;
  if (e.key >= '1' && e.key <= '8') { startAudio(); strike(+e.key - 1, 0.8); }
  else if (e.key === 'ArrowRight') selectChime(chimeIndex + 1);
  else if (e.key === 'ArrowLeft') selectChime(chimeIndex - 1);
  else if (e.key === ' ') {
    e.preventDefault();
    startAudio();
    if (breeze > 0) { savedBreeze = breeze; breeze = 0; } else breeze = savedBreeze;
    breezeEl.value = breeze * 100;
  }
});
