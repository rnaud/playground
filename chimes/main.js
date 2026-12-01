import { CHIMES, noteName, pitchClasses } from './data.js';
import { ChimeSynth } from './synth.js';
import { ChimePhysics, DIM, windAt } from './physics.js';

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
// Real rods differ in length less than pitch alone would suggest (wall
// thickness does part of the tuning), so lengths follow f^-1/3, 10–16 cm.
const rodLengths = (c) => { const f0 = Math.min(...c.rods); return c.rods.map((f) => 0.16 * Math.pow(f0 / f, 0.33)); };
const phys = new ChimePhysics(rodLengths(chime));
const rods = Array.from({ length: N }, () => ({ energy: 0, last: -1, label: 0 }));
const userWind = { x: 0, y: 0, z: 0 };
const wind = { x: 0, y: 0, z: 0 };
let windTime = 19; // starts inside a gusty stretch of the wind noise
let time = 0;

const motes = [];
const ripples = [];
const dust = Array.from({ length: 70 }, () => ({ x: Math.random(), y: Math.random(), z: 0.3 + Math.random() * 0.7, p: Math.random() * TAU }));
let glow = 0;

// ---------- camera ----------
// A fixed camera a little above the chime, orbiting slowly so it reads as 3D.
const cam = { yaw: 0.4, pitch: 0.36, dist: 1.1 };
let S = 1, F = 1;
const SINP = () => Math.sin(cam.pitch);
function frameCamera() {
  S = Math.min(H * 2.05, W * 3.6); // px per metre at the chime
  F = S * cam.dist;
}
const anchorY = () => H * 0.2;
const FLOOR_Y = -DIM.Lh - 0.33;

function project(x, y, z) {
  const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
  const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  const X = x, Y = y + DIM.Lh, Z = z;
  const x1 = X * cy - Z * sy;
  const z1 = X * sy + Z * cy;
  const up = Y * cp - z1 * sp;
  const depth = cam.dist - Y * sp - z1 * cp;
  const s = F / depth;
  return { x: W / 2 + x1 * s, y: anchorY() - up * s, d: depth, s };
}
const P = (v) => project(v.x, v.y, v.z);
// Camera right and toward-camera directions on the ground plane.
const camRight = () => ({ x: Math.cos(cam.yaw), z: -Math.sin(cam.yaw) });
const camToward = () => ({ x: Math.sin(cam.yaw), z: Math.cos(cam.yaw) });

function rodEnds(i) {
  const a = phys.attach(i);
  const r = phys.rods[i];
  const k = r.len / r.rp;
  return { a, e: { x: a.x + (r.x.x - a.x) * k, y: a.y + (r.x.y - a.y) * k, z: a.z + (r.x.z - a.z) * k } };
}

// ---------- striking ----------
let strikeCount = 0;
function strike(i, vel, at) {
  const r = rods[i];
  if (time - r.last < 0.045) return;
  r.last = time;
  strikeCount++;
  vel = clamp(vel, 0.03, 1);
  r.energy = Math.min(1.3, r.energy + vel * 0.8);
  r.label = 1;
  glow = Math.min(1.4, glow + vel * 0.35);

  const p = at ? project(at.x, at.y, at.z) : P(phys.rodAt(i, phys.clapper.x.y));
  const col = pal.rods[i];
  const count = Math.round(1 + vel * 16);
  for (let k = 0; k < count; k++) {
    const a = Math.random() * TAU;
    const sp = 20 + Math.random() * 90 * vel;
    motes.push({ x: p.x, y: p.y + (Math.random() - 0.5) * 40, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.5 - 20, life: 0, max: 2.5 + Math.random() * 3.5, col, size: 1 + Math.random() * 2.2 });
  }
  if (motes.length > 900) motes.splice(0, motes.length - 900);
  const fx = at ? at.x : phys.rods[i].x.x, fz = at ? at.z : phys.rods[i].x.z;
  if (vel > 0.12) ripples.push({ x: fx, z: fz, life: 0, max: 3 + vel * 2.5, col, a: 0.1 + vel * 0.55 });
  if (ripples.length > 60) ripples.shift();

  if (synth) synth.strike(chime, i, vel, clamp((p.x - W / 2) / (DIM.R * S * 2.5), -1, 1));
}
// Impact speeds run from a few mm/s (a graze) to ~15 cm/s (a gust slam).
phys.onStrike = (i, speed, at) => strike(i, Math.pow(speed / 0.1, 0.7), at);

// ---------- simulation ----------
const H_STEP = 1 / 480;
let acc = 0;
function simulate(dt) {
  time += dt;
  windTime += dt;
  acc += dt;
  while (acc >= H_STEP) {
    acc -= H_STEP;
    windAt(windTime, breeze, wind);
    wind.x += userWind.x;
    wind.z += userWind.z;
    phys.step(H_STEP, wind);
  }
  const ud = Math.exp(-dt * 1.4);
  userWind.x *= ud;
  userWind.z *= ud;
  cam.yaw += dt * 0.035;

  for (const r of rods) {
    r.energy *= Math.exp(-dt * 0.9);
    r.label *= Math.exp(-dt * 0.7);
  }
  glow *= Math.exp(-dt * 0.5);

  // Screen-space wind for particles.
  const rt = camRight();
  const wsx = wind.x * rt.x + wind.z * rt.z;
  for (const m of motes) {
    m.life += dt;
    m.vx += (wsx * 12 - m.vx * 0.8) * dt;
    m.vy += (-14 - m.vy * 0.6) * dt;
    m.x += m.vx * dt;
    m.y += m.vy * dt;
  }
  for (let i = motes.length - 1; i >= 0; i--) if (motes[i].life > motes[i].max) motes.splice(i, 1);
  for (const r of ripples) r.life += dt;
  for (let i = ripples.length - 1; i >= 0; i--) if (ripples[i].life > ripples[i].max) ripples.splice(i, 1);
  for (const p of dust) {
    p.x += (wsx * 0.025 + 0.003) * dt * p.z;
    p.y += (Math.sin(time * 0.3 + p.p) * 0.004 - 0.003) * dt * p.z;
    if (p.x > 1.05) p.x -= 1.1;
    if (p.x < -0.05) p.x += 1.1;
    if (p.y < -0.05) p.y += 1.1;
  }
}

// ---------- drawing ----------
function haloCentre() {
  const c = phys.cap.x;
  return project(c.x, c.y - DIM.capT / 2 - DIM.Lc, c.z);
}

function drawBackground(hc) {
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, rgb(pal.top));
  bg.addColorStop(1, rgb(pal.bottom));
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);

  const R = Math.max(W, H) * 0.6;
  const rg = g.createRadialGradient(hc.x, hc.y, 0, hc.x, hc.y, R);
  rg.addColorStop(0, rgb(pal.accent, 0.1 + glow * 0.16));
  rg.addColorStop(0.35, rgb(pal.accent, 0.035 + glow * 0.05));
  rg.addColorStop(1, rgb(pal.accent, 0));
  g.fillStyle = rg;
  g.fillRect(0, 0, W, H);

  const fy = project(0, FLOOR_Y, 0).y;
  const fl = g.createLinearGradient(0, fy - 40, 0, H);
  fl.addColorStop(0, rgb(pal.bottom, 0));
  fl.addColorStop(1, rgb([0, 0, 0], 0.35));
  g.fillStyle = fl;
  g.fillRect(0, fy - 40, W, H);

  g.save();
  g.globalCompositeOperation = 'lighter';
  for (const p of dust) {
    const a = 0.06 + 0.1 * p.z * (0.6 + 0.4 * Math.sin(time * 0.8 + p.p));
    g.fillStyle = rgb(pal.accent, a);
    g.beginPath();
    g.arc(p.x * W, p.y * H, 0.6 + p.z * 1.3, 0, TAU);
    g.fill();
  }
  g.restore();
}

function drawRipples() {
  g.save();
  g.globalCompositeOperation = 'lighter';
  const sp = SINP();
  for (const r of ripples) {
    const t = r.life / r.max;
    const c = project(r.x, FLOOR_Y, r.z);
    const rad = (0.01 + t * 0.2) * c.s;
    const a = r.a * (1 - t) * (1 - t);
    g.strokeStyle = rgb(r.col, a);
    g.lineWidth = 1.5;
    g.beginPath();
    g.ellipse(c.x, c.y, rad, rad * sp, 0, 0, TAU);
    g.stroke();
    g.strokeStyle = rgb(r.col, a * 0.4);
    g.beginPath();
    g.ellipse(c.x, c.y, rad * 0.7, rad * 0.7 * sp, 0, 0, TAU);
    g.stroke();
  }
  g.restore();
}

// Circular spectrum around the chime: real analyser data once audio runs,
// otherwise a picture of the same partials built from rod energy.
const HALO_BARS = 144;
const haloVals = new Float32Array(HALO_BARS);
function drawHalo(hc) {
  const R0 = Math.min(W, H) * 0.3;
  const fLo = 250, fHi = 8000;
  const spec = synth ? synth.readSpectrum() : null;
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
    const len = 3 + v * R0 * 0.55;
    const ca = Math.cos(a), sa = Math.sin(a);
    const col = pal.rods[Math.min(7, Math.floor((b / HALO_BARS) * 8))];
    g.strokeStyle = rgb(col, 0.12 + v * 0.6);
    g.lineWidth = 1.6;
    g.beginPath();
    g.moveTo(hc.x + ca * R0, hc.y + sa * R0);
    g.lineTo(hc.x + ca * (R0 + len), hc.y + sa * (R0 + len));
    g.stroke();
  }
  g.strokeStyle = rgb(pal.accent, 0.08);
  g.lineWidth = 1;
  g.beginPath();
  g.arc(hc.x, hc.y, R0 - 6, 0, TAU);
  g.stroke();
  g.restore();
}

function drawRod(i, A, E) {
  const r = rods[i];
  const depthT = clamp((cam.dist + DIM.R - (A.d + E.d) / 2) / (2 * DIM.R), 0, 1); // 0 back, 1 front
  const w = Math.max(3, DIM.rr * 2 * (A.s + E.s) / 2);
  const shimmer = Math.sin(time * 70 + i * 3) * r.energy * 0.7;
  const x0 = A.x, y0 = A.y, x1 = E.x + shimmer, y1 = E.y;
  const col = pal.rods[i];
  const shade = 0.5 + depthT * 0.5;

  // Metallic shading across the tube, perpendicular to its screen direction.
  const len = Math.hypot(x1 - x0, y1 - y0) || 1;
  const nx = -(y1 - y0) / len, ny = (x1 - x0) / len;
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  const grad = g.createLinearGradient(mx - nx * w / 2, my - ny * w / 2, mx + nx * w / 2, my + ny * w / 2);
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

function drawCap() {
  const c = phys.cap.x;
  const T = project(c.x, c.y + DIM.capT / 2, c.z);
  const B = project(c.x, c.y - DIM.capT / 2, c.z);
  const sp = SINP();
  const rxT = DIM.capR * T.s, rxB = DIM.capR * B.s;
  const wood = pal.bottom.map((v, k) => v * 0.6 + pal.accent[k] * 0.12 + 18);

  g.fillStyle = rgb(wood.map((v) => v * 0.55));
  g.beginPath();
  g.ellipse(B.x, B.y, rxB, rxB * sp, 0, 0, Math.PI);
  g.lineTo(T.x - rxT, T.y);
  g.ellipse(T.x, T.y, rxT, rxT * sp, 0, Math.PI, 0, true);
  g.closePath();
  g.fill();

  const top = g.createLinearGradient(T.x - rxT, 0, T.x + rxT, 0);
  top.addColorStop(0, rgb(wood.map((v) => v * 1.6 + 10)));
  top.addColorStop(0.45, rgb(wood.map((v) => v * 3.2 + 25)));
  top.addColorStop(1, rgb(wood.map((v) => v * 1.3 + 8)));
  g.fillStyle = top;
  g.beginPath();
  g.ellipse(T.x, T.y, rxT, rxT * sp, 0, 0, TAU);
  g.fill();
  g.strokeStyle = rgb(pal.accent, 0.35 + glow * 0.3);
  g.lineWidth = 1.2;
  g.beginPath();
  g.ellipse(T.x, T.y, rxT, rxT * sp, 0, 0, TAU);
  g.stroke();
}

function drawCord() {
  const c = phys.cap.x;
  const T = project(c.x, c.y + DIM.capT / 2, c.z);
  const hook = project(0, 0, 0);
  // Extend the cord past the hook so it leaves the top of the screen.
  const dx = hook.x - T.x, dy = hook.y - T.y;
  const k = dy < 0 ? (T.y + 10) / -dy : 1;
  g.strokeStyle = rgb(pal.accent, 0.35);
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(T.x, T.y);
  g.lineTo(T.x + dx * k, T.y + dy * k);
  g.stroke();
}

function drawClapper() {
  const c = phys.cap.x;
  const hang = project(c.x, c.y - DIM.capT / 2, c.z);
  const cl = phys.clapper.x;
  const top = project(cl.x, cl.y + DIM.clapT / 2, cl.z);
  const bot = project(cl.x, cl.y - DIM.clapT / 2, cl.z);
  const sp = SINP();

  g.strokeStyle = rgb(pal.accent, 0.45);
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(hang.x, hang.y);
  g.lineTo(top.x, top.y);
  g.stroke();

  // A faceted crystal disc.
  const r = DIM.rc * top.s;
  const ac = pal.accent;
  g.fillStyle = rgb(ac.map((v) => v * 0.45), 0.95);
  g.beginPath();
  g.ellipse(bot.x, bot.y, r, r * sp, 0, 0, Math.PI);
  g.lineTo(top.x - r, top.y);
  g.ellipse(top.x, top.y, r, r * sp, 0, Math.PI, 0, true);
  g.closePath();
  g.fill();
  const grd = g.createLinearGradient(top.x - r, top.y - r * sp, top.x + r, top.y + r * sp);
  grd.addColorStop(0, rgb(ac.map((v) => Math.min(255, v * 0.6 + 120)), 0.95));
  grd.addColorStop(0.5, rgb(ac.map((v) => v * 0.55), 0.9));
  grd.addColorStop(1, rgb(ac.map((v) => Math.min(255, v * 0.8 + 60)), 0.95));
  g.fillStyle = grd;
  g.beginPath();
  g.ellipse(top.x, top.y, r, r * sp, 0, 0, TAU);
  g.fill();
  g.fillStyle = rgb([255, 255, 255], 0.22);
  g.beginPath();
  g.ellipse(top.x - r * 0.2, top.y - r * sp * 0.25, r * 0.55, r * sp * 0.35, -0.15, 0, TAU);
  g.fill();
}

function drawSail() {
  const cl = P(phys.clapper.x);
  const s = phys.sail.x;
  const top = P(s);
  g.strokeStyle = rgb(pal.accent, 0.45);
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(cl.x, cl.y);
  g.lineTo(top.x, top.y);
  g.stroke();

  // The leaf hangs on in the line of its thread and turns about it.
  const ang = Math.atan2(top.x - cl.x, top.y - cl.y);
  const facing = Math.cos(phys.sailYaw - cam.yaw);
  const sw = DIM.sailW * 0.5 * top.s * (0.2 + 0.8 * Math.abs(facing));
  const sh = DIM.sailH * top.s;
  g.save();
  g.translate(top.x, top.y);
  g.rotate(-ang);
  const ac = pal.accent;
  const lit = facing > 0 ? 0.8 : 0.5;
  const sg = g.createLinearGradient(-sw, 0, sw, 0);
  sg.addColorStop(0, rgb(ac.map((v) => v * 0.35 * lit)));
  sg.addColorStop(0.5, rgb(ac.map((v) => v * 0.95 * lit)));
  sg.addColorStop(1, rgb(ac.map((v) => v * 0.3 * lit)));
  g.fillStyle = sg;
  g.beginPath();
  g.moveTo(0, 0);
  g.bezierCurveTo(sw, sh * 0.25, sw * 0.8, sh * 0.8, 0, sh);
  g.bezierCurveTo(-sw * 0.8, sh * 0.8, -sw, sh * 0.25, 0, 0);
  g.fill();
  g.strokeStyle = rgb(ac, 0.35);
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(0, 2);
  g.lineTo(0, sh - 3);
  g.stroke();
  g.restore();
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

let rodScreen = [];
function draw() {
  frameCamera();
  const hc = haloCentre();
  drawBackground(hc);
  drawRipples();
  drawHalo(hc);
  drawCord();

  // Everything under the cap, far to near; the cap goes on top since all of
  // it hangs beneath it.
  const items = [];
  rodScreen = [];
  for (let i = 0; i < N; i++) {
    const { a, e } = rodEnds(i);
    const A = P(a), E = P(e);
    rodScreen[i] = { A, E };
    items.push({ d: (A.d + E.d) / 2, draw: () => drawRod(i, A, E) });
  }
  items.push({ d: P(phys.clapper.x).d, draw: drawClapper });
  items.push({ d: P(phys.sail.x).d - 1, draw: drawSail }); // below everything: always on top
  items.sort((a, b) => b.d - a.d);
  for (const it of items) it.draw();
  drawCap();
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
  simulate(dt);
  draw();
  requestAnimationFrame(frame);
}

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
  const changed = i !== chimeIndex;
  chimeIndex = (i + CHIMES.length) % CHIMES.length;
  chime = CHIMES[chimeIndex];
  if (changed) phys.setLengths(rodLengths(chime));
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

// Let the chime settle on its strings before anything is shown.
for (let k = 0; k < 480; k++) phys.step(H_STEP, { x: 0, y: 0, z: 0 });
if (params.has('shot')) {
  // Headless capture: no intro, and a few seconds of breeze already played.
  $('#intro').style.display = 'none';
  breeze = 0.6;
  frameCamera();
  for (let k = 0; k < 600; k++) simulate(1 / 60);
  document.body.dataset.strikes = strikeCount;
  breeze = 0.45;
}
requestAnimationFrame(frame);

// ---------- pointer ----------
// Tap a rod to strike it, drag to blow, sweep across rods to brush them.
function rodAt(x, y, x2 = x, y2 = y) {
  let best = -1, bestD = Infinity;
  for (let i = 0; i < N; i++) {
    const rs = rodScreen[i];
    if (!rs) continue;
    const w = Math.max(10, DIM.rr * 2 * rs.A.s * 1.8);
    const hit = x === x2 && y === y2
      ? distToSeg(x, y, rs.A.x, rs.A.y, rs.E.x, rs.E.y) < w
      : segCross(x, y, x2, y2, rs.A.x, rs.A.y, rs.E.x, rs.E.y);
    const d = (rs.A.d + rs.E.d) / 2;
    if (hit && d < bestD) { best = i; bestD = d; }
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
// Push a rod outward from the ring, as a finger flicking it would.
function flickRod(i, speed) {
  const a = phys.attach(i), c = phys.cap.x;
  const dx = a.x - c.x, dz = a.z - c.z, d = Math.hypot(dx, dz) || 1;
  phys.impulseRod(i, (dx / d) * speed, (dz / d) * speed);
}

let drag = null;
cvs.addEventListener('pointerdown', (e) => {
  startAudio();
  cvs.setPointerCapture(e.pointerId);
  const i = rodAt(e.clientX, e.clientY);
  if (i >= 0) { strike(i, 0.75); flickRod(i, 0.12); }
  drag = { x: e.clientX, y: e.clientY, t: performance.now() };
});
cvs.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const now = performance.now();
  const dt = Math.max(8, now - drag.t) / 1000;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  const vx = dx / dt, vy = dy / dt;
  const speed = Math.hypot(vx, vy);
  const rt = camRight(), tw = camToward();
  // Screen motion -> world direction: right is camera-right, down is toward the camera.
  const wx = rt.x * vx + tw.x * vy, wz = rt.z * vx + tw.z * vy;
  const i = rodAt(drag.x, drag.y, e.clientX, e.clientY);
  if (i >= 0) {
    strike(i, clamp(speed / 1800, 0.15, 1));
    const k = Math.min(0.25, speed / 6000) / (speed || 1);
    phys.impulseRod(i, wx * k, wz * k);
  }
  // A brisk drag is a gust of a few m/s.
  const gk = 0.0035;
  userWind.x = clamp(userWind.x + wx * gk * dt * 8, -7, 7);
  userWind.z = clamp(userWind.z + wz * gk * dt * 8, -7, 7);
  drag = { x: e.clientX, y: e.clientY, t: now };
});
const endDrag = () => { drag = null; };
cvs.addEventListener('pointerup', endDrag);
cvs.addEventListener('pointercancel', endDrag);

let savedBreeze = breeze || 0.45;
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' && e.key !== ' ') return;
  if (e.key >= '1' && e.key <= '8') { startAudio(); strike(+e.key - 1, 0.8); flickRod(+e.key - 1, 0.12); }
  else if (e.key === 'ArrowRight') selectChime(chimeIndex + 1);
  else if (e.key === 'ArrowLeft') selectChime(chimeIndex - 1);
  else if (e.key === ' ') {
    e.preventDefault();
    startAudio();
    if (breeze > 0) { savedBreeze = breeze; breeze = 0; } else breeze = savedBreeze;
    breezeEl.value = breeze * 100;
  }
});
