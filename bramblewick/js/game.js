// Bramblewick: the game. 256x144 internal canvas, integer-scaled. Fixed 60 Hz simulation.
// Animation follows Disney's 12 principles (docs/ANIMATION.md): every action has anticipation, contact and
// recovery frames; impacts get hit-stop and shake; squash/stretch are authored pixel frames; the scarf and
// reeds carry follow-through; hops, drops and knockbacks travel on arcs; movement eases in and out.
import { P } from './palette.js?v=11';
import { Bmp, grid, ellipse, bayer, textBmp, textWidth, hash, line } from './pix.js?v=11';
import { T, tileBmp, gbcTile } from './tiles.js?v=11';
import * as GB from './art/gbc.js?v=11';
import { buildOverworld, buildDungeon, TILE, ROOM_W, ROOM_H, doorCells, OPP } from './world.js?v=11';
import { HERO } from './art/hero.js?v=11';
import { TOADSTOOL, WISP, BEETLE, SLUGS, MOTH, MATRIARCH, EMBER, SPORE } from './art/foes.js?v=11';
import * as PR from './art/props.js?v=11';
import { initAudio, sfx, playMusic, toggleMute } from './sfx.js?v=11';

const W = 256, H = 144, HUD = 16;
const cvs = document.getElementById('screen'), ctx = cvs.getContext('2d');
cvs.width = W; cvs.height = H; ctx.imageSmoothingEnabled = false;
const Q = new URLSearchParams(location.search);
const SEED = +(Q.get('seed') || 7);

// ---------- integer scaling ----------
function fit() {
  const dpr = window.devicePixelRatio || 1;
  const s = Math.max(1, Math.floor(Math.min(innerWidth * dpr / W, innerHeight * dpr / H)));
  cvs.style.width = (W * s / dpr) + 'px'; cvs.style.height = (H * s / dpr) + 'px';
}
addEventListener('resize', fit); fit();

// ---------- sprite caches ----------
const cc = new WeakMap(), fl = new WeakMap(), sil = new WeakMap();
const C = b => { let c = cc.get(b); if (!c) { c = b.toCanvas(); cc.set(b, c); } return c; };
const flashOf = b => { let c = fl.get(b); if (!c) { c = b.recolor(h => h === P.ink ? null : P.egg); fl.set(b, c); } return c; };
const silOf = b => { let c = sil.get(b); if (!c) { c = new Bmp(b.w, b.h); for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) if (b.on(x, y) && (!b.on(x - 1, y) || !b.on(x + 1, y) || !b.on(x, y - 1) || !b.on(x, y + 1))) c.set(x, y, P.teal[3]); sil.set(b, c); } return c; };
const cam = { x: 0, y: 0 };
function spr(b, x, y, o = {}) {
  if (!b) return;
  const img = o.flash ? flashOf(b) : b;
  ctx.drawImage(C(o.flip ? flipOf(img) : img), Math.round(x - cam.x), Math.round(y - cam.y));
}
const fc = new WeakMap(); const flipOf = b => { let c = fc.get(b); if (!c) { c = b.flipX(); fc.set(b, c); } return c; };
const px = (x, y, hex) => { if (!hex) return; ctx.fillStyle = hex; ctx.fillRect(Math.round(x - cam.x), Math.round(y - cam.y), 1, 1); };
const text = (s, x, y, hex = P.egg, scale = 1, tiny = false) => ctx.drawImage(C(textCached(s, hex, scale, tiny)), Math.round(x), Math.round(y));
const tcache = new Map(); function textCached(s, hex, scale, tiny) { const k = s + hex + scale + tiny; let b = tcache.get(k); if (!b) { b = textBmp(s, hex, scale, tiny); tcache.set(k, b); } return b; }
const textOutlined = (s, x, y, hex, scale = 1) => { const k = 'o' + s + hex + scale; let b = tcache.get(k); if (!b) { b = textBmp(s, hex, scale); const o = new Bmp(b.w + 2, b.h + 2); o.blit(b, 1, 1); b = o.outline(P.ink); tcache.set(k, b); } ctx.drawImage(C(b), Math.round(x - 1), Math.round(y - 1)); };

// shadows: 50% checker ellipses (never alpha)
const shadowBmp = (rx, ry) => { const b = new Bmp(rx * 2, ry * 2); ellipse(b, rx, ry, rx, ry, P.ink2); return b; };   // solid blob, as in Mina
const SH = { s: shadowBmp(4, 2), m: shadowBmp(6, 2), l: shadowBmp(16, 5) };

// door art, built here from palette pixels
function doorArt() {
  const N = (kind) => {
    const b = new Bmp(32, 32);
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      const nx = (x + 0.5 - 16) / 14, ny = (y + 0.5 - 18) / 16, inArch = y > 18 ? Math.abs(nx) < 1 : nx * nx + ny * ny < 1;
      const nx2 = (x + 0.5 - 16) / 11, ny2 = (y + 0.5 - 19) / 13, inside = y > 19 ? Math.abs(nx2) < 1 : nx2 * nx2 + ny2 * ny2 < 1;
      if (inside) b.set(x, y, P.ink);
      else if (inArch) b.set(x, y, (x + (y >> 2)) % 6 === 0 ? P.stone[0] : nx < -0.3 ? P.stone[3] : nx > 0.4 ? P.stone[1] : P.stone[2]);
    }
    if (kind === 'key' || kind === 'boss') {
      for (let y = 8; y < 32; y++) for (let x = 6; x < 26; x++) if (b.hex(x, y) === P.ink) b.set(x, y, (x - 6) % 5 === 0 ? P.bark[0] : (x - 6) % 5 === 1 ? P.bark[3] : P.bark[2]);
      const c = kind === 'boss' ? P.violet : P.gold;
      for (let x = 5; x < 27; x++) { b.set(x, 15, P.stone[1]); b.set(x, 16, P.stone[0]); }
      ellipse(b, 16, 20, 4, 3, (x, y, nx, ny) => ny < -0.4 ? null : nx + ny < -0.3 ? c[3] : c[2]);
      b.rect(14, 15, 1, 3, P.stone[3]); b.rect(17, 15, 1, 3, P.stone[3]); b.set(15, 14, P.stone[3]); b.set(16, 14, P.stone[3]);
      b.set(16, 20, P.ink); b.set(16, 21, P.ink);
    }
    if (kind === 'shutter') for (let y = 8; y < 32; y++) for (let x = 6; x < 26; x++) if ((x - 6) % 4 === 1) b.set(x, y, x % 8 === 3 ? P.stone[3] : P.stone[2]); else if ((x - 6) % 4 === 2 && b.hex(x, y) === P.ink) b.set(x, y, P.stone[0]);
    return b.outline();
  };
  const bars = (w, h, kind) => {
    const b = new Bmp(w, h), c = kind === 'boss' ? P.violet : P.gold;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (kind === 'shutter') b.set(x, y, (w > h ? x : y) % 4 === 1 ? P.stone[3] : (w > h ? x : y) % 4 === 2 ? P.stone[1] : P.brick[0]);
      else b.set(x, y, (w > h ? x : y) % 5 === 0 ? P.bark[0] : (w > h ? x : y) % 5 === 1 ? P.bark[3] : P.bark[2]);
    }
    if (kind !== 'shutter') { const cx = w >> 1, cy = h >> 1; ellipse(b, cx, cy, 3, 3, (x, y, nx, ny) => nx + ny < -0.3 ? c[3] : c[2]); b.set(cx, cy, P.ink); }
    return b.outline();
  };
  const out = {};
  for (const k of ['open', 'key', 'boss', 'shutter']) out['N' + k] = N(k);
  for (const k of ['key', 'boss', 'shutter']) { out['S' + k] = bars(32, 14, k); out['E' + k] = bars(14, 32, k); out['W' + k] = out['E' + k]; }
  return out;
}
const DOOR = doorArt();

// dither fade patterns (17 levels) for iris / fade transitions
const FADE = []; function fadeCanvas(l) {
  if (!FADE[l]) { const b = new Bmp(W, H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (bayer(x, y) < l) b.set(x, y, P.ink); FADE[l] = b.toCanvas(); }
  return FADE[l];
}

// ---------- input ----------
const KEYMAP = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  KeyJ: 'attack', KeyZ: 'attack', Space: 'attack', KeyK: 'roll', KeyX: 'roll', ShiftLeft: 'roll', ShiftRight: 'roll', Enter: 'start', Escape: 'start', KeyM: 'mute' };
const held = new Set(), pressed = new Set();
addEventListener('keydown', e => {
  const a = KEYMAP[e.code]; if (!a) return;
  e.preventDefault(); initAudio();
  if (!held.has(a)) pressed.add(a); held.add(a);
});
addEventListener('keyup', e => { const a = KEYMAP[e.code]; if (a) held.delete(a); });
let padPrev = {};
function pollPad() {
  const pads = navigator.getGamepads ? navigator.getGamepads() : []; const p = pads && [...pads].find(Boolean); if (!p) return;
  const b = i => p.buttons[i] && p.buttons[i].pressed, ax = p.axes[0] || 0, ay = p.axes[1] || 0;
  const st = { up: b(12) || ay < -0.4, down: b(13) || ay > 0.4, left: b(14) || ax < -0.4, right: b(15) || ax > 0.4, attack: b(0) || b(2), roll: b(1) || b(5) || b(7), start: b(9) };
  for (const [k, v] of Object.entries(st)) { if (v && !padPrev[k]) { pressed.add(k); initAudio(); } if (v) held.add(k); else if (padPrev[k]) held.delete(k); }
  padPrev = st;
}

// ---------- state ----------
const G = window.G = {
  mode: 'title', t: 0, shake: 0, hitstop: 0, banner: null, dialog: null, trans: null,
  over: buildOverworld(SEED), dun: buildDungeon(SEED), area: null,
  hero: null, foes: [], items: [], shots: [], fx: [], slime: [],
  save: { hp: 6, max: 6, seeds: 0, keys: 0, bossKey: false, wickstone: false, opened: new Set(), time: 0 },
};

function newHero(x, y) {
  return { x, y, vx: 0, vy: 0, z: 0, vz: 0, face: 'down', state: 'idle', st: 0, walk: 0, inv: 0, idle: 0, blinkAt: 150, swing: 0,
    rdx: 0, rdy: 1, carry: null, scarf: [{ x, y }, { x, y }, { x, y }, { x, y }] };
}

// ---------- areas ----------
function enterArea(area, x, y, face) {
  G.area = area; G.foes = []; G.items = []; G.shots = []; G.slime = []; G.amb = []; G.fx = G.fx.filter(f => f.keep);
  const h = G.hero || (G.hero = newHero(x, y));
  h.x = x; h.y = y; if (face) h.face = face; h.vx = h.vy = 0;
  for (const s of h.scarf) { s.x = x; s.y = y; }
  if (!(area.kind === 'room' && area.cleared)) for (const s of area.spawns) G.foes.push(newFoe(s.kind, s.x, s.y));
  if (area.kind === 'room') {
    // a fight room seals its shutters while foes live
    if (G.foes.length && !area.cleared) for (const d of Object.values(area.doors)) if (d.lock === 'shutter') { d.open = false; }
    playMusic(area.def.kind === 'boss' && !area.cleared ? 'boss' : 'warren');
  } else playMusic('fen');
  if (area.name && area.name !== G.lastName) { G.banner = { text: area.name, t: 0 }; G.lastName = area.name; }
  snapCamera();
}
function snapCamera() {
  const a = G.area, h = G.hero;
  if (a.kind === 'room') { cam.x = 0; cam.y = 0; return; }
  const [sx, sy] = screenOf(h); cam.x = sx * W; cam.y = sy * SCR_H - HUD; G.scroll = null;
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// flip-screens (Zelda): the overworld is a grid of 256x128 screens; the camera never follows, it slides a whole
// screen when Tansy crosses an edge, and the world holds still while it does
const SCR_H = 128;
const screenOf = h => [clamp(Math.floor(h.x / W), 0, G.area.w * TILE / W - 1), clamp(Math.floor((h.y - 2) / SCR_H), 0, Math.ceil(G.area.h * TILE / SCR_H) - 1)];
const ease = t => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;   // slow in, slow out (sprites only; the camera is linear)
const SCROLL_SPEED = 4;   // px per frame for every screen/room transition, as in Zelda

// ---------- collision ----------
function doorAt(a, tx, ty) {
  if (a.kind !== 'room') return null;
  for (const d of Object.values(a.doors)) if (doorCells(d.dir).some(([x, y]) => x === tx && y === ty)) return d;
  return null;
}
function solidAt(a, px, py, flying) {
  const tx = Math.floor(px / TILE), ty = Math.floor(py / TILE);
  if (a.kind === 'room') {
    const d = doorAt(a, tx, ty);
    if (d) return !d.open || flying;
    if (tx < 0 || ty < 0 || tx >= ROOM_W || ty >= ROOM_H) return true;
  }
  if (flying) { const t = a.get(tx, ty); return t === T.WALL || t === T.WALLTOP || (a.kind === 'over' && (tx < 0 || ty < 0 || tx >= a.w || ty >= a.h)); }
  return a.solid(tx, ty);
}
function boxFree(a, x, y, hw, hh, flying) {
  return !solidAt(a, x - hw, y - hh, flying) && !solidAt(a, x + hw - 0.01, y - hh, flying) && !solidAt(a, x - hw, y + hh - 0.01, flying) && !solidAt(a, x + hw - 0.01, y + hh - 0.01, flying);
}
// axis-separated move with corner nudging (slides you around corners you clip by a few pixels)
function move(e, dx, dy, hw, hh, flying, nudge = false) {
  const a = G.area; let hitX = false, hitY = false;
  const steps = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 4) || 1;
  for (let i = 0; i < steps; i++) {
    const sx = dx / steps, sy = dy / steps;
    if (sx) { if (boxFree(a, e.x + sx, e.y, hw, hh, flying)) e.x += sx; else { hitX = true; if (nudge && !sy) for (const o of [1, -1, 2, -2, 3, -3, 4, -4, 5, -5]) if (boxFree(a, e.x + sx, e.y + o, hw, hh, flying)) { e.y += Math.sign(o) * 0.75; break; } } }
    if (sy) { if (boxFree(a, e.x, e.y + sy, hw, hh, flying)) e.y += sy; else { hitY = true; if (nudge && !sx) for (const o of [1, -1, 2, -2, 3, -3, 4, -4, 5, -5]) if (boxFree(a, e.x + o, e.y + sy, hw, hh, flying)) { e.x += Math.sign(o) * 0.75; break; } } }
  }
  return { hitX, hitY };
}
const overlap = (a, b) => Math.abs(a.x - b.x) < a.hw + b.hw && Math.abs(a.y - b.y) < a.hh + b.hh;

// ---------- foes ----------
const FOE = {
  toadstool: { hp: 2, hw: 6, hh: 4 }, slug: { hp: 3, hw: 7, hh: 3 }, moth: { hp: 1, hw: 5, hh: 4, fly: true },
  wisp: { hp: 2, hw: 5, hh: 4, fly: true }, beetle: { hp: 3, hw: 6, hh: 4 }, matriarch: { hp: 12, hw: 13, hh: 6 },
};
function newFoe(kind, x, y) {
  return { kind, x, y, hx: x, hy: y, vx: 0, vy: 0, kx: 0, ky: 0, z: 0, hp: FOE[kind].hp, hw: FOE[kind].hw, hh: FOE[kind].hh, fly: FOE[kind].fly,
    mode: 'idle', st: Math.floor(Math.random() * 40), t: Math.random() * 100, hurt: 0, inv: 0, face: 'down', lastSwing: -1, cycle: 0 };
}
function setMode(f, m) { f.mode = m; f.st = 0; }
const towardHero = (f, s = 1) => { const h = G.hero, dx = h.x - f.x, dy = h.y - f.y, d = Math.hypot(dx, dy) || 1; return [dx / d * s, dy / d * s, d]; };

function updateFoe(f) {
  const h = G.hero; f.st++; f.t++;
  if (f.hurt > 0) f.hurt--; if (f.inv > 0) f.inv--;
  // knockback decays (slow out)
  if (f.kx || f.ky) { move(f, f.kx, f.ky, f.hw, f.hh, f.fly); f.kx *= 0.78; f.ky *= 0.78; if (Math.abs(f.kx) + Math.abs(f.ky) < 0.05) f.kx = f.ky = 0; }
  const [tx, ty, dist] = towardHero(f);
  switch (f.kind) {
    case 'toadstool': {
      if (f.mode === 'idle') {
        if (f.st % 60 === 1) { const a = Math.random() * Math.PI * 2; f.vx = Math.cos(a) * 0.25; f.vy = Math.sin(a) * 0.25; }
        if (f.st % 60 > 30) f.vx = f.vy = 0;
        move(f, f.vx, f.vy, f.hw, f.hh);
        if (dist < 96 && f.st > 50) setMode(f, 'crouch');
      } else if (f.mode === 'crouch') { if (f.st >= 16) { setMode(f, 'air'); const j = Math.min(dist, 44); f.jx = tx * j / 28; f.jy = ty * j / 28; sfx.hop(); } }
      else if (f.mode === 'air') {
        const t = f.st / 28; f.z = 14 * 4 * t * (1 - t);                  // parabolic arc
        move(f, f.jx, f.jy, f.hw, f.hh);
        if (f.st >= 28) { f.z = 0; setMode(f, 'land'); dust(f.x, f.y, 3); }
      } else if (f.mode === 'land') { if (f.st >= 10) setMode(f, 'idle'); }
      break;
    }
    case 'slug': {
      if (f.hurt) break;
      const s = dist < 110 ? 0.14 : 0.05;
      const pulse = (f.t % 40) < 20 ? 1.6 : 0.4;                               // crawl in pulses (stretch / gather)
      move(f, tx * s * pulse, ty * s * pulse, f.hw, f.hh);
      if (f.t % 26 === 0) G.slime.push({ x: f.x - tx * 6, y: f.y - ty * 3, life: 360 });
      break;
    }
    case 'moth': {
      f.z = 9 + Math.sin(f.t * 0.15) * 2;
      if (f.mode === 'idle') {
        const ax = Math.cos(f.t * 0.05) * 0.6 + (dist < 120 ? tx * 0.35 : (f.hx - f.x) * 0.01), ay = Math.sin(f.t * 0.083) * 0.5 + (dist < 120 ? ty * 0.25 : (f.hy - f.y) * 0.01);
        f.vx += (ax - f.vx) * 0.08; f.vy += (ay - f.vy) * 0.08; move(f, f.vx, f.vy, f.hw, f.hh, true);
        if (dist < 80 && f.st > 120) setMode(f, 'tell');
      } else if (f.mode === 'tell') { if (f.st === 1) { f.dx = tx * 1.9; f.dy = ty * 1.9; } if (f.st >= 22) setMode(f, 'dive'); }
      else if (f.mode === 'dive') { f.z = 3; move(f, f.dx, f.dy, f.hw, f.hh, true); f.dx *= 0.975; f.dy *= 0.975; if (f.st >= 30) setMode(f, 'idle'); }
      break;
    }
    case 'wisp': {
      f.z = 6 + Math.sin(f.t * 0.08) * 2;
      const want = dist < 52 ? -0.45 : dist > 92 ? 0.35 : 0;
      f.vx += (tx * want + Math.cos(f.t * 0.03) * 0.2 - f.vx) * 0.05; f.vy += (ty * want + Math.sin(f.t * 0.041) * 0.2 - f.vy) * 0.05;
      if (f.mode !== 'flare') move(f, f.vx, f.vy, f.hw, f.hh, true);
      if (f.mode === 'idle' && f.st > 130 && dist < 150) setMode(f, 'flare');
      if (f.mode === 'flare' && f.st >= 26) { G.shots.push({ kind: 'ember', x: f.x, y: f.y - 2, vx: tx * 1.25, vy: ty * 1.25, life: 220, hw: 2, hh: 2 }); sfx.ember(); setMode(f, 'idle'); }
      break;
    }
    case 'beetle': {
      if (f.mode === 'idle') {
        if (f.st % 90 === 1 || !f.dir) f.dir = ['up', 'down', 'left', 'right'][Math.floor(Math.random() * 4)];
        const [dx, dy] = DV[f.dir]; f.face = f.dir;
        const r = move(f, dx * 0.4, dy * 0.4, f.hw, f.hh); if (r.hitX || r.hitY) f.dir = null;
        const ax = Math.abs(h.x - f.x), ay = Math.abs(h.y - f.y);
        if (dist < 120 && f.st > 30 && (ax < 8 || ay < 8)) { f.face = ax < 8 ? (h.y > f.y ? 'down' : 'up') : (h.x > f.x ? 'right' : 'left'); setMode(f, 'tell'); }
      } else if (f.mode === 'tell') { if (f.st >= 22) setMode(f, 'charge'); }
      else if (f.mode === 'charge') {
        const [dx, dy] = DV[f.face], r = move(f, dx * 2.4, dy * 2.4, f.hw, f.hh);
        if (f.st % 4 === 0) dust(f.x, f.y + 2, 1);
        if (r.hitX || r.hitY || f.st > 90) { setMode(f, 'stun'); sfx.bump(); spark(f.x + dx * 8, f.y + dy * 6 - 6); }
      } else if (f.mode === 'stun') { if (f.st >= 60) setMode(f, 'idle'); }
      break;
    }
    case 'matriarch': {
      const fast = f.hp <= 6;
      if (f.mode === 'idle') { if (f.st >= (fast ? 30 : 50)) setMode(f, 'crouch'); }
      else if (f.mode === 'crouch') {
        if (f.st >= (fast ? 20 : 28)) {
          setMode(f, 'air'); sfx.hop();
          f.ax = f.x; f.ay = f.y; f.bx = clamp(h.x, 40, W - 40); f.by = clamp(h.y, 52, H - 26);
        }
      } else if (f.mode === 'air') {
        const D = 46, t = f.st / D; f.z = 4 * 46 * t * (1 - t);
        f.x = f.ax + (f.bx - f.ax) * ease(t); f.y = f.ay + (f.by - f.ay) * ease(t);
        if (f.st >= D) {
          f.z = 0; setMode(f, 'land'); G.shake = 14; G.hitstop = 3; sfx.land(); f.cycle++;
          G.fx.push({ kind: 'ring', x: f.x, y: f.y, r: 4, life: 26, max: 26 });
          dust(f.x - 12, f.y, 4); dust(f.x + 12, f.y, 4);
          if (fast || f.cycle % 2 === 0) for (const a of [-0.6, 0.6, Math.PI - 0.6, Math.PI + 0.6]) G.shots.push({ kind: 'spore', x: f.x, y: f.y - 14, vx: Math.cos(a) * 0.9, vy: Math.sin(a) * 0.6 + 0.3, life: 160, hw: 2, hh: 2 });
        }
      } else if (f.mode === 'land') { if (f.st >= 70) setMode(f, 'idle'); }
      else if (f.mode === 'dying') {
        f.hurt = f.st % 8 < 4 ? 2 : 0;
        if (f.st % 7 === 0) { G.fx.push({ kind: 'puff', x: f.x + (Math.random() - 0.5) * 34, y: f.y - Math.random() * 30, life: 20, max: 20 }); sfx.hit(); }
        if (f.st >= 100) {
          f.dead = true; for (let i = 0; i < 10; i++) G.fx.push({ kind: 'puff', x: f.x + (Math.random() - 0.5) * 40, y: f.y - Math.random() * 30, life: 24, max: 24 });
          drop('wickstone', f.x, f.y - 6); roomCleared(); G.hitstop = 8; G.shake = 20;
        }
      }
      break;
    }
  }
  if (f.kind !== 'matriarch' || f.mode !== 'air') { f.x = clamp(f.x, 4, G.area.w * TILE - 4); f.y = clamp(f.y, 4, G.area.h * TILE - 4); }
  // contact damage (not while airborne high or dying)
  if (f.mode !== 'dying' && f.z < 8 && overlap(f, heroBox())) hurtHero(f.kind === 'matriarch' ? 2 : 1, f.x, f.y);
}
const DV = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

function hitFoe(f, dmg, fromX, fromY, roll) {
  if (f.inv > 0 || f.mode === 'dying') return false;
  // beetle shield: blocks blows from the front unless it is stunned
  if (f.kind === 'beetle' && f.mode !== 'stun') {
    const [dx, dy] = DV[f.face], fx = fromX - f.x, fy = fromY - f.y;
    if (dx * fx + dy * fy > 0) { sfx.clank(); spark(f.x + dx * 7, f.y + dy * 5 - 5); f.inv = 10; G.hitstop = 2; const h = G.hero, [kx, ky] = norm(h.x - f.x, h.y - f.y); h.kx = kx * 2.4; h.ky = ky * 2.4; return false; }
  }
  f.hp -= dmg; f.hurt = 10; f.inv = 14; G.fx.push({ kind: 'impact', x: (f.x + fromX) / 2 + (f.x - fromX) * 0.3, y: f.y - 6 - f.z, life: 9, max: 9 }); if (f.kind === 'matriarch') G.flash = 3; G.hitstop = Math.max(G.hitstop, f.hp <= 0 ? 6 : 3);
  const [kx, ky] = norm(f.x - fromX, f.y - fromY), kb = f.kind === 'matriarch' ? 0 : roll ? 3.4 : 2.6;
  f.kx = kx * kb; f.ky = ky * kb; sfx.hit();
  if (f.kind === 'beetle') setMode(f, 'stun');
  if (f.hp <= 0) {
    if (f.kind === 'matriarch') { setMode(f, 'dying'); sfx.bossDie(); f.z = 0; return true; }
    f.dead = true; G.fx.push({ kind: 'puff', x: f.x, y: f.y - 6 - f.z, life: 16, max: 16 }, { kind: 'puff', x: f.x - 7, y: f.y - 2 - f.z, life: 20, max: 20 }, { kind: 'puff', x: f.x + 7, y: f.y - 3 - f.z, life: 18, max: 18 }, { kind: 'pop', x: f.x, y: f.y - 4, life: 12, max: 12 });
    for (let i = 0; i < 6; i++) bit(f.x, f.y - 6, foeColor(f.kind));
    const r = Math.random(), s = G.save;
    if (r < 0.3 && s.hp < s.max) drop('heart', f.x, f.y); else if (r < 0.75) drop('seed', f.x, f.y);
  }
  return true;
}
const foeColor = k => ({ toadstool: P.red[2], slug: P.leaf[2], moth: P.cream[1], wisp: P.flame[2], beetle: P.leaf[1] })[k] || P.egg;
const norm = (x, y) => { const d = Math.hypot(x, y) || 1; return [x / d, y / d]; };

// ---------- hero ----------
const heroBox = () => ({ x: G.hero.x, y: G.hero.y, hw: 5, hh: 3 });
const ATK = { windup: 4, strike: 6, recover: 9 };      // frames: anticipation, active, recovery
const ROLL = { curl: 3, roll: 17, uncurl: 7 };

function setState(h, s) { h.state = s; h.st = 0; }
function updateHero() {
  const h = G.hero, s = G.save; h.st++;
  if (h.inv > 0) h.inv--;
  let ix = (held.has('right') ? 1 : 0) - (held.has('left') ? 1 : 0), iy = (held.has('down') ? 1 : 0) - (held.has('up') ? 1 : 0);
  if (G.dialog || G.trans) ix = iy = 0;
  const moving = ix || iy, [nx, ny] = moving ? norm(ix, iy) : [0, 0];
  const slowed = G.slime.some(p => Math.abs(p.x - h.x) < 8 && Math.abs(p.y - h.y) < 4);
  const canAct = h.state === 'idle' || h.state === 'walk';

  if (canAct && !G.dialog && !G.trans) {
    if (pressed.has('attack')) { if (!interact()) { setState(h, 'windup'); h.vx *= 0.3; h.vy *= 0.3; } }
    else if (pressed.has('roll')) { setState(h, 'curl'); h.rdx = moving ? nx : DV[h.face][0]; h.rdy = moving ? ny : DV[h.face][1]; sfx.roll(); }
  }
  // facing: keep the current facing on diagonals when it is one of the two pressed directions (feels steady)
  if (canAct && moving) {
    const want = Math.abs(ix) > Math.abs(iy) ? (ix > 0 ? 'right' : 'left') : (iy > 0 ? 'down' : 'up');
    const holds = (h.face === 'left' && ix < 0) || (h.face === 'right' && ix > 0) || (h.face === 'up' && iy < 0) || (h.face === 'down' && iy > 0);
    if (!(ix && iy && holds)) h.face = want;
  }

  const max = (slowed ? 0.55 : 1) * 1.2;   // px/frame (72 px/s)
  switch (h.state) {
    case 'idle': case 'walk': {
      // slow in / slow out: accelerate toward the input velocity, decelerate faster than you speed up
      const k = moving ? 0.22 : 0.3;
      h.vx += (nx * max - h.vx) * k; h.vy += (ny * max - h.vy) * k;
      h.state = moving ? 'walk' : (Math.abs(h.vx) + Math.abs(h.vy) > 0.15 ? h.state : 'idle');
      if (moving) { h.walk += Math.hypot(h.vx, h.vy) / 1.2; h.idle = 0; } else h.idle++;
      break;
    }
    case 'windup': h.vx *= 0.6; h.vy *= 0.6; if (h.st >= ATK.windup) { setState(h, 'strike'); h.swing++; sfx.swing(); } break;
    case 'strike': {
      h.vx *= 0.6; h.vy *= 0.6;
      if (h.st === 1) { const [dx, dy] = DV[h.face]; h.vx += dx * 0.8; h.vy += dy * 0.8; }   // lunge into the blow
      strikeHits(h);
      if (h.st >= ATK.strike) setState(h, 'recover');
      break;
    }
    case 'recover': h.vx *= 0.7; h.vy *= 0.7; if (h.st >= ATK.recover) setState(h, 'idle'); break;
    case 'curl': h.vx *= 0.5; h.vy *= 0.5; if (h.st >= ROLL.curl) { setState(h, 'roll'); h.rollHit = new Set(); } break;
    case 'roll': {
      const t = h.st / ROLL.roll, sp = 3.1 * Math.pow(1 - t, 0.6) + 0.6;   // fast out, eased stop
      h.vx = h.rdx * sp; h.vy = h.rdy * sp;
      if (h.st % 3 === 0) dust(h.x - h.rdx * 4, h.y + 1, 1);
      for (const f of G.foes) if (!f.dead && f.z < 8 && !h.rollHit.has(f) && overlap(f, { x: h.x, y: h.y - 2, hw: 7, hh: 6 })) { h.rollHit.add(f); if (hitFoe(f, 1, h.x, h.y, true)) { h.rdx *= -0.6; h.rdy *= -0.6; } }
      if (h.st >= ROLL.roll) setState(h, 'uncurl');
      break;
    }
    case 'uncurl': h.vx *= 0.75; h.vy *= 0.75; if (h.st >= ROLL.uncurl) setState(h, 'idle'); break;
    case 'hurt': h.vx *= 0.85; h.vy *= 0.85; if (h.st >= 16) setState(h, 'idle'); break;
    case 'item': h.vx = h.vy = 0; if (h.st >= 70 && !G.dialog) { setState(h, 'idle'); h.carry = null; } break;
    case 'dead': h.vx = h.vy = 0; if (h.st === 120) { G.mode = 'gameover'; G.goT = 0; } break;
  }
  if (h.z > 0 || h.vz) { h.z += h.vz; h.vz -= 0.35; if (h.z <= 0) { h.z = 0; h.vz = 0; } }
  if (h.kx || h.ky) { h.vx += h.kx; h.vy += h.ky; h.kx = h.ky = 0; }
  const r = move(h, h.vx, h.vy, 5, 3, false, h.state === 'walk');
  if (h.state === 'roll' && (r.hitX || r.hitY)) {
    // wall bounce: smash cracked stone first, then rebound with a squash and a shake
    const bx = h.x + h.rdx * 10, by = h.y + h.rdy * 8;
    const cracked = G.area.props.find(p => p.type === 'cracked' && Math.abs(p.x - bx) < 14 && Math.abs(p.y - 6 - by) < 12);
    if (cracked) smash(cracked);
    else { sfx.bump(); spark(bx, by - 4); }
    if (r.hitX) h.rdx = -h.rdx * 0.5; if (r.hitY) h.rdy = -h.rdy * 0.5;
    setState(h, 'uncurl'); h.vx = h.rdx * 1.4; h.vy = h.rdy * 1.4; h.z = 0.1; h.vz = 1.6;
  }
  // locked doors: push into one while holding the key
  if (G.area.kind === 'room' && (h.state === 'walk')) tryUnlock(h);
  // hazards
  if (h.state !== 'roll' && h.state !== 'dead') for (const p of G.area.props) if (p.hazard && Math.abs(p.x - h.x) < 7 && Math.abs(p.y - 8 - h.y) < 6) hurtHero(1, p.x, p.y - 8);
  // scarf follow-through: a chain that trails the neck with lag and droops when still
  const [ax, ay] = h.face === 'down' ? [h.x + 4, h.y - 3] : h.face === 'up' ? [h.x + 1, h.y - 4] : [h.x + (h.face === 'right' ? -4 : 4), h.y - 4];
  h.scarf[0].x = ax; h.scarf[0].y = ay;
  const sp = Math.hypot(h.vx, h.vy), back = norm(-h.vx - (h.face === 'right' ? 0.6 : h.face === 'left' ? -0.6 : 0), -h.vy + 0.001);
  for (let i = 1; i < h.scarf.length; i++) {
    const p = h.scarf[i], q = h.scarf[i - 1];
    const tx = q.x + back[0] * (sp > 0.3 ? 2 : 0.5), ty = q.y + (sp > 0.3 ? back[1] * 2 : 1.6) + Math.sin(G.t * 0.3 + i) * (sp > 0.3 ? 0.6 : 0);
    p.x += (tx - p.x) * 0.45; p.y += (ty - p.y) * 0.45;
  }
}

function strikeHits(h) {
  const [dx, dy] = DV[h.face];
  const box = { x: h.x + dx * 11, y: h.y - 5 + dy * 10, hw: dx ? 9 : 11, hh: dy ? 8 : 9 };
  for (const f of G.foes) if (!f.dead && f.lastSwing !== h.swing && f.z < 14 && Math.abs(f.x - box.x) < f.hw + box.hw && Math.abs(f.y - f.z * 0.5 - box.y) < f.hh + box.hh + 3) { f.lastSwing = h.swing; hitFoe(f, 1, h.x, h.y); }
  for (const s of G.shots) if (Math.abs(s.x - box.x) < box.hw + 3 && Math.abs(s.y - box.y) < box.hh + 3) { s.life = 0; spark(s.x, s.y); sfx.clank(); }
  for (const p of [...G.area.props]) {
    if (Math.abs(p.x - box.x) > box.hw + 6 || Math.abs(p.y - 8 - box.y) > box.hh + 6) continue;
    if (p.cut) cutProp(p);
    else if (p.type === 'candle' && p.puzzle && !p.lit) { p.lit = true; sfx.light(); for (let i = 0; i < 8; i++) bit(p.x, p.y - 14, P.flame[2 + (i % 2)], -1.5); checkCandles(); }
  }
}
function cutProp(p) {
  G.area.remove(p);
  const col = p.type === 'bush' ? P.leaf : p.type === 'pot' ? P.bark : P.olive;
  for (let i = 0; i < 8; i++) bit(p.x, p.y - 7, col[1 + (i % 3)]);
  if (p.type === 'bush') G.area.add({ type: 'bushstub', x: p.x, y: p.y, tx: p.tx, ty: p.ty, deco: true });
  else if (p.type === 'reeds') G.area.add({ type: 'reedstub', x: p.x, y: p.y, tx: p.tx, ty: p.ty, deco: true });
  sfx.cut();
  const r = Math.random(), s = G.save;
  if (r < 0.12 && s.hp < s.max) drop('heart', p.x, p.y - 6); else if (r < (p.type === 'pot' ? 0.6 : 0.3)) drop('seed', p.x, p.y - 6);
}
function smash(p) {
  G.area.remove(p); sfx.smash(); G.shake = 8; G.hitstop = 5;
  for (let i = 0; i < 14; i++) bit(p.x, p.y - 7, P.stone[i % 4], -2.2);
  G.fx.push({ kind: 'puff', x: p.x, y: p.y - 8, life: 18, max: 18 });
}

function hurtHero(n, fx, fy) {
  const h = G.hero; if (h.inv > 0 || h.state === 'roll' || h.state === 'dead' || G.trans) return;
  if (Q.has('god')) n = 0;
  G.save.hp -= n; h.inv = 70; setState(h, 'hurt'); sfx.hurt(); G.hitstop = 5;
  const [kx, ky] = norm(h.x - fx, h.y - fy); h.vx = kx * 2.8; h.vy = ky * 2.8; h.z = 0.1; h.vz = 2;   // knocked back on an arc
  if (G.save.hp <= 0) { G.save.hp = 0; setState(h, 'dead'); sfx.die(); playMusic(null); }
}

// pressing attack next to a chest / sign / shrine uses it instead of swinging
function interact() {
  const h = G.hero, [dx, dy] = DV[h.face], fx = h.x + dx * 12, fy = h.y + dy * 10 - 2;
  for (const p of G.area.props) {
    if (Math.abs(p.x - fx) > 12 || Math.abs(p.y - 8 - fy) > 12) continue;
    if (p.type === 'sign') { say(p.text); return true; }
    if (p.type === 'chest' && !p.open) { openChest(p); return true; }
    if (p.type === 'shrine') {
      if (G.save.wickstone) { ending(); return true; }
      say(['THE WICK SHRINE IS COLD AND DARK.', 'ITS WICKSTONE IS MISSING.']); return true;
    }
  }
  return false;
}
function openChest(p) {
  p.open = true; G.save.opened.add(p.id || p.tx + ',' + p.ty); sfx.chest(); give(p.item || 'seed', true);
}
const ITEM_TEXT = {
  key: ['A SMALL KEY. IT OPENS ONE LOCKED', 'DOOR IN THE ROOTWARREN.'],
  bossKey: ['THE MATRIARCH\'S KEY! IT OPENS THE', 'DOOR WITH THE VIOLET LOCK.'],
  heartContainer: ['A HEART CONTAINER!', 'YOUR LIFE GROWS BY ONE HEART.'],
  wickstone: ['THE WICKSTONE! BRING IT HOME', 'TO THE WICK SHRINE IN THE FEN.'],
  seed: ['A HANDFUL OF GOLD SEEDS.'],
  seedPile: ['A STASH OF TWENTY GOLD SEEDS!'],
};
function give(item, fanfare) {
  const s = G.save, h = G.hero;
  if (item === 'key') s.keys++; else if (item === 'bossKey') s.bossKey = true;
  else if (item === 'heartContainer') { s.max += 2; s.hp = s.max; } else if (item === 'wickstone') s.wickstone = true; else if (item === 'seed') s.seeds += 5; else if (item === 'seedPile') s.seeds += 20;
  if (fanfare) { setState(h, 'item'); h.carry = item; h.face = 'down'; sfx.key(); say(ITEM_TEXT[item]); }
}
function say(lines) { G.dialog = { lines, n: 0, t: 0 }; }

function tryUnlock(h) {
  const a = G.area;
  for (const d of Object.values(a.doors)) {
    if (d.open || !(d.lock === 'key' || d.lock === 'boss')) continue;
    const [cx, cy] = d.dir === 'N' ? [128, 30] : d.dir === 'S' ? [128, 128] : d.dir === 'W' ? [18, 80] : [238, 80];
    if (Math.abs(h.x - cx) > 14 || Math.abs(h.y - cy) > 12) continue;
    const pushing = (d.dir === 'N' && held.has('up')) || (d.dir === 'S' && held.has('down')) || (d.dir === 'W' && held.has('left')) || (d.dir === 'E' && held.has('right'));
    if (!pushing) continue;
    if (d.lock === 'key' && G.save.keys > 0) G.save.keys--;
    else if (d.lock === 'boss' && G.save.bossKey) G.save.bossKey = false;
    else { if (!G.lockMsg || G.t - G.lockMsg > 200) { G.lockMsg = G.t; say([d.lock === 'boss' ? 'A VIOLET LOCK. IT NEEDS A SPECIAL KEY.' : 'LOCKED. YOU NEED A SMALL KEY.']); } continue; }
    d.open = true; sfx.unlock();
    const nb = G.dun.rooms[d.to]; if (nb && nb.doors[OPP[d.dir]]) nb.doors[OPP[d.dir]].open = true;
    for (let i = 0; i < 8; i++) bit(cx, cy - 8, P.gold[2]);
  }
}

function roomCleared() {
  const a = G.area; if (a.kind !== 'room' || a.cleared) return;
  a.cleared = true;
  let opened = false;
  for (const d of Object.values(a.doors)) if (d.lock === 'shutter' && !d.open) { d.open = true; opened = true; }
  if (opened) sfx.door();
  if (a.def.reward && a.def.kind === 'fight') spawnChest(a, a.def.reward);
  if (a.def.kind === 'boss') playMusic('warren');
}
function spawnChest(a, item) {
  const p = a.add({ type: 'chest', x: 8 * TILE, y: 5 * TILE + 14, tx: 7, ty: 5, solid: [[7, 5]], item, id: a.id + '-chest', appear: 30 });
  sfx.solve(); G.fx.push({ kind: 'puff', x: p.x, y: p.y - 8, life: 18, max: 18 });
}
function checkCandles() {
  const a = G.area, c = a.props.filter(p => p.puzzle);
  if (c.length && c.every(p => p.lit) && !a.cleared) { a.cleared = true; spawnChest(a, a.def.reward); }
}

// ---------- pickups / fx ----------
function drop(kind, x, y) {
  const a = Math.random() * Math.PI * 2;
  G.items.push({ kind, x, y, z: 2, vz: 2.2, vx: Math.cos(a) * 0.5, vy: Math.sin(a) * 0.3, life: kind === 'wickstone' ? Infinity : 540, bounce: 0, hw: 4, hh: 4 });
}
function updateItems() {
  const h = G.hero, hb = heroBox();
  for (const it of G.items) {
    it.life--;
    if (it.z > 0 || it.vz) { it.z += it.vz; it.vz -= 0.18; move(it, it.vx, it.vy, 2, 2); if (it.z <= 0) { it.z = 0; if (it.vz < -0.8) { it.vz = -it.vz * 0.45; it.bounce = 6; } else { it.vz = 0; it.vx = it.vy = 0; } } }
    if (it.bounce > 0) it.bounce--;
    if (it.z < 4 && h.state !== 'dead' && overlap(it, hb)) {
      it.life = 0;
      if (it.kind === 'heart') { G.save.hp = Math.min(G.save.max, G.save.hp + 2); sfx.heart(); }
      else if (it.kind === 'seed') { G.save.seeds++; sfx.seed(); }
      else { give(it.kind, true); sfx.fanfare(); }
      G.fx.push({ kind: 'sparkle', x: it.x, y: it.y - 4, life: 12, max: 12 });
    }
  }
  G.items = G.items.filter(i => i.life > 0);
}
function updateShots() {
  for (const s of G.shots) {
    s.life--; s.x += s.vx; s.y += s.vy;
    if (s.kind === 'spore') { s.vx *= 0.985; s.vy *= 0.985; }
    if (solidAt(G.area, s.x, s.y, true) || (s.kind === 'ember' && solidAt(G.area, s.x, s.y + 4, false) && G.area.get(Math.floor(s.x / 16), Math.floor((s.y + 4) / 16)) !== T.PIT && G.area.get(Math.floor(s.x / 16), Math.floor((s.y + 4) / 16)) !== T.WATER)) { s.life = 0; spark(s.x, s.y); }
    if (overlap(s, { x: G.hero.x, y: G.hero.y - 6, hw: 5, hh: 6 })) { hurtHero(1, s.x - s.vx * 4, s.y - s.vy * 4); if (G.hero.state !== 'roll') s.life = 0; }
    if (G.t % 3 === 0) G.fx.push({ kind: 'pix', x: s.x, y: s.y, vx: 0, vy: -0.1, z: 0, vz: 0, life: 10, max: 10, color: s.kind === 'ember' ? P.flame[1] : P.violet[2], noGrav: true });
  }
  G.shots = G.shots.filter(s => s.life > 0);
}
function bit(x, y, color, up = -1.6) {
  const a = Math.random() * Math.PI * 2, s = 0.4 + Math.random() * 0.9;
  G.fx.push({ kind: 'pix', x, y, z: 4, vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.5, vz: -up * (0.6 + Math.random() * 0.6), life: 30 + Math.random() * 20 | 0, max: 50, color });
}
function dust(x, y, n) { for (let i = 0; i < n; i++) G.fx.push({ kind: 'dust', x: x + (Math.random() - 0.5) * 6, y: y + (Math.random() - 0.5) * 2, vx: (Math.random() - 0.5) * 0.4, vy: -0.1, life: 18, max: 18 }); }
function spark(x, y) { G.fx.push({ kind: 'spark', x, y, life: 8, max: 8 }); }
function updateFx() {
  for (const f of G.fx) {
    f.life--;
    if (f.kind === 'pix') { f.x += f.vx; f.y += f.vy; if (!f.noGrav) { f.z += f.vz; f.vz -= 0.15; if (f.z < 0) { f.z = 0; f.vz *= -0.4; f.vx *= 0.6; f.vy *= 0.6; } } }
    if (f.kind === 'dust') { f.x += f.vx; f.y += f.vy; }
    if (f.kind === 'ring') {
      f.r = 4 + (1 - f.life / f.max) * 74;
      const h = G.hero, d = Math.hypot((h.x - f.x), (h.y - f.y) * 1.8);
      if (Math.abs(d - f.r) < 5 && h.z < 2) hurtHero(1, f.x, f.y);
    }
  }
  G.fx = G.fx.filter(f => f.life > 0);
  for (const s of G.slime) s.life--; G.slime = G.slime.filter(s => s.life > 0);
}

// ---------- transitions ----------
function checkExits() {
  const h = G.hero, a = G.area;
  if (G.trans || h.state === 'dead') return;
  if (a.kind === 'over') {
    const cd = a.caveDoor;
    if (Math.floor(h.x / 16) === cd.tx && h.y < cd.ty * 16 + 12 && held.has('up')) fadeTo(() => enterArea(G.dun.rooms['1,3'], 128, 8 * 16 - 4, 'up'));
    return;
  }
  let dir = null;
  if (h.y < 10) dir = 'N'; else if (h.y > ROOM_H * 16 - 6) dir = 'S'; else if (h.x < 7) dir = 'W'; else if (h.x > ROOM_W * 16 - 7) dir = 'E';
  if (!dir) return;
  const d = a.doors[dir]; if (!d) return;
  if (d.to === 'over') { const cd = G.over.caveDoor; fadeTo(() => enterArea(G.over, cd.tx * 16 + 8, (cd.ty + 1) * 16 + 6, 'down')); return; }
  const to = G.dun.rooms[d.to];
  const entry = dir === 'N' ? [h.x, ROOM_H * 16 - 22] : dir === 'S' ? [h.x, 38] : dir === 'W' ? [ROOM_W * 16 - 24, h.y] : [24, h.y];
  G.trans = { type: 'slide', dir, from: a, to, t: 0, dur: (dir === 'N' || dir === 'S' ? H : W) / SCROLL_SPEED, hx0: h.x, hy0: h.y, hx1: entry[0], hy1: entry[1] };
}
function fadeTo(mid) { G.trans = { type: 'fade', t: 0, dur: 44, mid, done: false }; }
function updateTrans() {
  const tr = G.trans; tr.t++;
  if (tr.type === 'fade' && tr.t === tr.dur >> 1 && !tr.done) { tr.done = true; tr.mid(); }
  if (tr.type === 'slide') {
    const h = G.hero, e = tr.t / tr.dur, [dx, dy] = DV[{ N: 'up', S: 'down', W: 'left', E: 'right' }[tr.dir]];
    // hero glides from the exit to the entry in screen space while the rooms slide
    h.x = tr.hx0 + (tr.hx1 + dx * W - tr.hx0) * e - dx * W * e; h.y = tr.hy0 + (tr.hy1 + dy * H - tr.hy0) * e - dy * H * e;
    if (G.t % 8 === 0) h.walk += 1;
    if (tr.t >= tr.dur) { G.trans = null; enterArea(tr.to, tr.hx1, tr.hy1); h.state = 'walk'; }
    return;
  }
  if (tr.t >= tr.dur) G.trans = null;
}

function ending() {
  G.save.wickstone = false; G.won = true; sfx.fanfare(); playMusic('win');
  G.area.props.find(p => p.type === 'shrine').lit = true;
  for (let i = 0; i < 20; i++) bit(G.area.shrine.x, G.area.shrine.y - 20, P.flame[1 + (i % 3)], -2.5);
  say(['THE WICKSTONE SETTLES INTO THE ALTAR.', 'THREE FLAMES CATCH. THE FEN GLOWS', 'WARM AGAIN. WELL DONE, TANSY!']);
  G.dialog.then = () => { G.mode = 'win'; G.winT = 0; };
}

// ---------- update ----------
function update() {
  G.t++;
  if (pressed.has('mute')) toggleMute();
  if (G.mode === 'title') {
    if (pressed.has('start') || pressed.has('attack')) { initAudio(); startGame(); }
    return;
  }
  if (G.mode === 'gameover') {
    G.goT++;
    if (G.goT > 40 && (pressed.has('start') || pressed.has('attack'))) respawn();
    return;
  }
  if (G.mode === 'win') { G.winT++; if (G.winT > 90 && (pressed.has('start') || pressed.has('attack'))) location.reload(); updateFx(); return; }
  G.save.time++;
  if (G.hitstop > 0) { G.hitstop--; return; }     // impact freeze frames
  if (G.dialog) updateDialog();
  if (G.trans) { updateTrans(); if (G.trans && G.trans.type === 'slide') return; }
  if (G.scroll) {
    const sc = G.scroll, e = ++sc.t / sc.dur, h = G.hero;   // linear: the camera never eases or sways
    cam.x = Math.round(sc.x0 + (sc.x1 - sc.x0) * e); cam.y = Math.round(sc.y0 + (sc.y1 - sc.y0) * e);
    h.x += sc.dx * 16 / sc.dur; h.y += sc.dy * 16 / sc.dur; if (sc.t % 8 === 0) h.walk++;   // the hero walks one tile in at an even pace
    if (sc.t >= sc.dur) G.scroll = null;
    return;
  }
  updateHero();
  if (!G.dialog) {
    for (const f of G.foes) if (!f.dead) updateFoe(f);
    G.foes = G.foes.filter(f => !f.dead);
    if (G.area.kind === 'room' && !G.area.cleared && G.area.spawns.length && G.foes.length === 0 && G.area.def.kind !== 'boss') roomCleared();
    updateItems(); updateShots();
  }
  updateFx(); updateAmbient(); checkExits();
  if (G.banner) { G.banner.t++; if (G.banner.t > 150) G.banner = null; }
  for (const p of G.area.props) if (p.appear) p.appear--;
  if (G.area.kind === 'over' && !G.trans && !G.scroll) {
    const [sx, sy] = screenOf(G.hero), x1 = sx * W, y1 = sy * SCR_H - HUD;
    if (x1 !== cam.x || y1 !== cam.y) G.scroll = { x0: cam.x, y0: cam.y, x1, y1, t: 0, dur: Math.round(Math.max(Math.abs(x1 - cam.x), Math.abs(y1 - cam.y)) / SCROLL_SPEED), dx: Math.sign(x1 - cam.x), dy: Math.sign(y1 - cam.y) };
  }
  if (G.shake > 0) G.shake--;   // frames of quake left
}
function updateDialog() {
  const d = G.dialog, total = d.lines.join('').length;
  d.t++;
  if (d.n < total) { d.n += 1; if (d.n % 3 === 0) sfx.text(); if (pressed.has('attack') || pressed.has('start')) d.n = total; }
  else if (d.t > 10 && (pressed.has('attack') || pressed.has('start'))) { const then = d.then; G.dialog = null; pressed.clear(); if (then) then(); }
}

function startGame() {
  G.mode = 'play'; G.save.time = 0;
  const room = Q.get('room');
  if (room && G.dun.rooms[room]) { G.save.keys = 2; G.save.bossKey = Q.has('bosskey'); enterArea(G.dun.rooms[room], 128, 100, 'up'); }
  else enterArea(G.over, G.over.start.x, G.over.start.y, 'down');
}
function respawn() {
  G.save.hp = G.save.max; G.mode = 'play'; const h = G.hero; setState(h, 'idle'); h.inv = 60;
  if (G.area.kind === 'room') { for (const r of Object.values(G.dun.rooms)) if (r.def.kind === 'boss' || r.def.kind === 'fight') for (const d of Object.values(r.doors)) if (d.lock === 'shutter') d.open = true; enterArea(G.dun.rooms['1,3'], 128, 100, 'up'); }
  else enterArea(G.over, G.over.start.x, G.over.start.y, 'down');
}

// ---------- drawing ----------
function drawGround(a, ox, oy) {
  const f = Math.floor(G.t / 16) % 4;
  const x0 = Math.floor((cam.x - ox) / TILE) - 1, y0 = Math.floor((cam.y - oy) / TILE) - 1;
  for (let ty = y0; ty < y0 + H / TILE + 3; ty++) for (let tx = x0; tx < x0 + W / TILE + 3; tx++) {
    if (tx < 0 || ty < 0 || tx >= a.w || ty >= a.h) continue;
    const t = a.get(tx, ty);
    const m = t === T.WATER ? a.mask(tx, ty, u => u === T.WATER || u === T.BRIDGE) : t === T.PATH ? a.mask(tx, ty, u => u === T.PATH || u === T.BRIDGE)
      : t === T.WALLTOP ? a.mask(tx, ty, u => u === T.WALLTOP || u === T.WALL || u === T.DOORWAY)
      : t === T.CLIFF || t === T.STAIRS ? a.mask(tx, ty, u => u === T.CLIFF || u === T.STAIRS)
      : t === T.RIM ? a.mask(tx, ty, u => u === T.HIGH || u === T.RIM || u === T.CLIFF || u === T.STAIRS) : a.mask(tx, ty);
    const above = a.get(tx, ty - 1), extra = (t === T.CLIFF || t === T.STAIRS) ? (above === T.HIGH || above === T.RIM ? 1 : 0) : 0;
    if (a.kind === 'over' && t !== T.STAIRS) { drawGbcTile(a, t, tx, ty, ox, oy); continue; }
    if (t === T.BRIDGE) ctx.drawImage(tileBmp(T.WATER, 15, tx, ty, f), tx * TILE + ox - cam.x, ty * TILE + oy - cam.y);
    let nb = null;
    if (a.kind === 'over' && (t === T.GRASS || t === T.PATH || t === T.DIRT)) {
      let e = 0, c = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const u = a.get(tx + dx, ty + dy), bit = 1 << ((dy + 1) * 3 + (dx + 1));
        if (u === T.PATH || u === T.DIRT || u === T.BRIDGE) e |= bit;
        if (u === T.PATH || u === T.BRIDGE) c |= bit;
      }
      nb = { e, c, z: a.zone ? a.zone[ty * a.w + tx] : 0, fl: (G.t >> 5) & 1 };
    }
    ctx.drawImage(tileBmp(t, m, tx, ty, f, extra, nb), tx * TILE + ox - cam.x, ty * TILE + oy - cam.y);
    if (t === T.BRIDGE) { ctx.fillStyle = P.bark[0]; const wl = a.get(tx, ty - 1) === T.WATER; if (wl) ctx.fillRect(tx * TILE + ox - cam.x, ty * TILE + oy - cam.y, 16, 1); }
  }
}
// GBC overworld ground (Link's Awakening DX construction): sand, scalloped grass patches, flowers, wave water,
// banded cliffs. Grass treats water and cliffs as its own kind so no sand seam shows along banks.
function drawGbcTile(a, t, tx, ty, ox, oy) {
  const X = tx * TILE + ox - cam.x, Y = ty * TILE + oy - cam.y, wf = (G.t >> 4) % 8;
  const cls = (x, y) => { const u = a.get(x, y); if (u === T.WATER || u === T.BRIDGE) return 'w'; if (u === T.CLIFF || u === T.STAIRS) return 'c'; const g = a.ground ? a.ground[y * a.w + x] : 0; return x < 0 || y < 0 || x >= a.w || y >= a.h ? 'g' : g === 2 ? 'f' : g === 1 ? 'g' : 's'; };
  const D8 = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0], ne: [1, -1], nw: [-1, -1], se: [1, 1], sw: [-1, 1] };
  const flags = test => Object.fromEntries(Object.entries(D8).map(([k, [dx, dy]]) => [k, test(cls(tx + dx, ty + dy), tx + dx, ty + dy)]));
  if (t === T.WATER || t === T.BRIDGE) {
    ctx.drawImage(gbcTile('w', tx, ty, flags(c => c === 'w'), wf & 3), X, Y);
    if (t === T.BRIDGE) ctx.drawImage(tileBmp(T.BRIDGE, 0, tx, ty, 0), X, Y);
    return;
  }
  if (t === T.CLIFF) { const up = a.get(tx, ty - 1); ctx.drawImage(gbcTile('c', tx, ty, null, 0, up === T.HIGH || up === T.RIM ? 1 : 0), X, Y); return; }
  const k = cls(tx, ty);
  if (k === 's') { ctx.drawImage(gbcTile('s', tx, ty), X, Y); return; }
  const nb = flags(c => c !== 's');
  if (t === T.RIM) { const drop = (dx, dy) => { const u = a.get(tx + dx, ty + dy); return u !== T.HIGH && u !== T.RIM && u !== T.CLIFF && u !== T.STAIRS; }; if (drop(0, -1)) nb.n = false; if (drop(1, 0)) nb.e = false; if (drop(-1, 0)) nb.w = false; }
  ctx.drawImage(gbcTile(k, tx, ty, nb, (G.t >> 5) & 1), X, Y);
}
const GBX = { tree: GB.tree(), fall: GB.tree(GB.C.fall), bush: GB.bush(), fallBush: GB.bush(GB.C.fall), rock: GB.rock(), stump: GB.stump(), sign: GB.sign(), fence: GB.fence(), burrow: GB.burrow(), lily: GB.lily(),
  cattails: [0, 1, 0, -1].map(d => { const b = GB.cattails(); if (!d) return b; const o = new Bmp(16, 16); o.blit(b, d, 0); return o; }) };   // sway: a 1 px lean
function propSprite(p) {
  const f = Math.floor(G.t / 20);
  switch (p.type) {
    case 'tree': return [p.variant === 'autumn' ? GBX.fall : GBX.tree, 16, 31];
    case 'bush': return [G.area && G.area.kind === 'room' ? PR.BUSH : GBX.bush, 8, 15];
    case 'bushstub': return [PR.BUSH_STUB, 8, 14];
    case 'shrub': return [PR.SHRUB, 8, 14];
    case 'reeds': { const near = G.hero && Math.abs(G.hero.x - p.x) < 10 && Math.abs(G.hero.y - p.y + 4) < 8; const i = near ? (Math.floor(G.t / 5) % 4) : (Math.floor((G.t + p.tx * 13) / 28) % 4); return [p.v ? GBX.bush : GBX.cattails[i], 8, 15]; }
    case 'reedstub': return [PR.REED_STUB, 8, 15];
    case 'rock': return [GBX.rock, 8, 15];
    case 'stump': return [GBX.stump, 8, 15];
    case 'cracked': return [PR.BOULDER_CRACKED, 8, 14];
    case 'pot': return [PR.POT, 8, 14];
    case 'chest': return [p.open ? PR.CHEST_OPEN : PR.CHEST, 8, 14];
    case 'sign': return [GBX.sign, 8, 15];
    case 'candle': return [p.lit ? PR.CANDLE.lit[(f + p.tx) % 2] : PR.CANDLE.unlit, 8, 15];
    case 'spikes': return [PR.SPIKES, 8, 15];
    case 'mushrooms': return [PR.MUSHROOMS, 8, 15];
    case 'flowers': return [PR.FLOWERS, 8, 15];
    case 'pebbles': return [PR.PEBBLES, 8, 15];
    case 'lily': return [GBX.lily, 8, 12];
    case 'shrine': return [p.lit ? PR.SHRINE.lit[f % 2] : PR.SHRINE.dark, 24, 30];
    case 'cave': return [PR.CAVE, 24, 31];
    case 'burrow': return [GBX.burrow, 24, 31];
    case 'patch': return [PR.PATCHES[p.v], 24, 14];
    case 'fence': return [GBX.fence, 8, 15];
    case 'statue': return [PR.STATUE, 8, 31];
    case 'log': return [PR.LOG, 16, 14];
    case 'post': return [PR.POST, 4, 9];
    case 'pillar': return [PR.PILLAR, 8, 30];
    case 'roots': return [PR.ROOTS[p.v], p.v === 'tl' ? 0 : 48, 0];
    case 'mushroom1': return [PR.MUSHROOM1, 3, 6];
  }
  return [null, 0, 0];
}
function drawArea(a, ox, oy, live) {
  drawGround(a, ox, oy);
  if (live) drawAmbient('ground');
  if (a.kind === 'room') for (const p of a.props) if (p.type === 'candle' && p.lit) {   // warm light pools on the floor
    for (const [rx, ry, al] of [[34, 18, 0.10], [22, 12, 0.10], [12, 7, 0.12]]) {
      ctx.globalAlpha = al; ctx.fillStyle = P.flame[2];
      for (let dy = -ry; dy <= ry; dy++) { const w = Math.round(rx * Math.sqrt(1 - (dy / ry) ** 2)); ctx.fillRect(Math.round(p.x + ox - cam.x - w), Math.round(p.y + oy - cam.y + dy), w * 2, 1); }
    }
    ctx.globalAlpha = 1;
  }
  // flat things under everyone
  for (const s of live ? G.slime : []) { const k = s.life > 60 || (s.life >> 2) % 2; if (k) { px(s.x - 2, s.y, P.leaf[3]); px(s.x - 1, s.y, P.leaf[2]); px(s.x, s.y, P.leaf[2]); px(s.x + 1, s.y + 1, P.leaf[1]); } }
  const list = [];
  for (const p of a.props) {
    if (p.x + ox < cam.x - 40 || p.x + ox > cam.x + W + 40 || p.y + oy < cam.y - 10 || p.y + oy > cam.y + H + 50) continue;
    if (p.flat || p.deco) { const [b, ax, ay] = propSprite(p); spr(b, p.x + ox - ax, p.y + oy - ay); }
    else list.push({ y: p.y + oy, draw: () => { const [b, ax, ay] = propSprite(p); if (p.appear && (p.appear >> 1) % 2) return; spr(b, p.x + ox - ax, p.y + oy - ay); } });
  }
  if (a.kind === 'room') drawDoors(a, ox, oy);
  if (live) {
    for (const it of G.items) list.push({ y: it.y, draw: () => drawItem(it) });
    for (const f of G.foes) list.push({ y: f.y, draw: () => drawFoe(f) });
  }
  return list;
}
function drawDoors(a, ox, oy) {
  for (const d of Object.values(a.doors)) {
    if (d.lock === 'exit') continue;
    const k = d.open ? 'open' : d.lock === 'cracked' ? 'open' : d.lock;
    if (d.dir === 'N') spr(DOOR['N' + k] || DOOR.Nopen, 112 + ox, 0 + oy);
    else if (!d.open && DOOR[d.dir + k]) {
      if (d.dir === 'S') spr(DOOR['S' + k], 112 + ox, 129 + oy);
      else spr(DOOR[d.dir + k], (d.dir === 'W' ? 1 : 241) + ox, 64 + oy);
    }
  }
}
function drawItem(it) {
  if (it.life < 120 && (it.life >> 2) % 2) return;
  const b = it.kind === 'heart' ? PR.HEART_PICKUP : it.kind === 'seed' ? PR.SEED[(G.t >> 4) % 2] : it.kind === 'wickstone' ? PR.WICKSTONE : it.kind === 'key' ? PR.KEY : PR.HEART_CONTAINER;
  spr(SH.s, it.x - 4, it.y - 1);
  const bob = it.kind === 'wickstone' && !it.z ? Math.round(Math.sin(G.t * 0.08) * 2) - 3 : 0;
  spr(it.bounce > 3 && b.h > 4 ? squashSmall(b) : b, it.x - (b.w >> 1), it.y - b.h - it.z + bob);
  if (it.kind === 'wickstone' && G.t % 10 === 0) G.fx.push({ kind: 'pix', x: it.x + (Math.random() - 0.5) * 10, y: it.y - 8 + bob, vx: 0, vy: -0.3, z: 0, vz: 0, life: 20, max: 20, color: P.violet[3], noGrav: true });
}
const sq = new WeakMap(); function squashSmall(b) { let c = sq.get(b); if (!c) { c = new Bmp(b.w + 2, b.h); for (let y = 1; y < b.h; y++) for (let x = 0; x < b.w; x++) { const h = b.hex(x, y); if (h) c.set(x + (x >= b.w >> 1 ? 2 : 0), y, h); } for (let y = 1; y < b.h; y++) { const h1 = b.hex((b.w >> 1) - 1, y), h2 = b.hex(b.w >> 1, y); if (h1) c.set(b.w >> 1, y, h1); if (h2) c.set((b.w >> 1) + 1, y, h2); } sq.set(b, c); } return c; }

function drawFoe(f) {
  const flash = f.hurt > 0 && (f.hurt >> 1) % 2 === 0, z = Math.round(f.z);
  const sh = f.kind === 'matriarch' ? SH.l : f.kind === 'slug' || f.kind === 'beetle' ? SH.m : SH.s;
  if (f.kind !== 'matriarch' || f.z < 60) spr(sh, f.x - sh.w / 2, f.y - sh.h / 2 + 1);
  let b, ax = 8, ay = 15, flip = false;
  switch (f.kind) {
    case 'toadstool': b = f.mode === 'crouch' ? TOADSTOOL.crouch : f.mode === 'air' ? (f.st < 14 ? TOADSTOOL.air : TOADSTOOL.fall) : f.mode === 'land' ? (f.st < 4 ? TOADSTOOL.impact : TOADSTOOL.land) : TOADSTOOL.idle[(f.t >> 3) % 4]; ay = 16; break;
    case 'slug': b = SLUGS[(f.t >> 3) % 6]; ay = 13; flip = G.hero.x > f.x; break;
    case 'moth': b = MOTH[(f.t >> (f.mode === 'dive' ? 1 : 2)) % 4]; ay = 14; break;
    case 'wisp': b = WISP[f.mode === 'flare' ? 4 : (f.t >> 3) % 4]; ay = 16; break;
    case 'beetle': b = f.mode === 'tell' ? BEETLE[4] : BEETLE[(f.t >> (f.mode === 'charge' ? 1 : 3)) % 4]; ay = 17; flip = f.face === 'left'; break;
    case 'matriarch': {
      const m = f.mode; b = m === 'crouch' ? MATRIARCH.crouch : m === 'air' ? MATRIARCH.air : m === 'land' ? (f.st < 10 ? MATRIARCH.land : MATRIARCH.stand) : MATRIARCH.stand;
      if (f.hurt > 6) b = MATRIARCH.hurt;
      ax = 20; ay = 43; break;
    }
  }
  let jx = 0;
  if (f.mode === 'tell' || f.mode === 'crouch') jx = (f.st >> 1) % 2 ? 1 : -1;     // anticipation: a shiver before the action
  if (f.kind === 'matriarch' && f.mode === 'dying') jx = (f.st % 4 < 2 ? 1 : -1) * 2;
  const telling = (f.mode === 'tell' && f.kind === 'moth' && (f.st >> 2) % 2);
  spr(b, f.x - ax + jx, f.y - ay - z, { flash: flash || telling, flip });
  if (f.mode === 'stun' && f.kind === 'beetle') for (let i = 0; i < 3; i++) { const a = G.t * 0.15 + i * 2.1; px(f.x + Math.cos(a) * 7, f.y - 16 + Math.sin(a) * 2, P.gold[3]); }
}

function drawHero() {
  const h = G.hero, flick = h.inv > 0 && h.state !== 'hurt' && (h.inv >> 1) % 2 === 0;
  spr(h.state === 'roll' || h.state === 'curl' ? SH.m : SH.s, h.x - (h.state === 'roll' ? 6 : 4), h.y);
  if (flick && h.state !== 'dead') return;
  const z = Math.round(h.z), dir = h.face;
  let b;
  if (h.state === 'roll') b = HERO.roll[Math.floor(h.st / 2) % 4];
  else if (h.state === 'curl' || (h.state === 'uncurl' && h.st < 3)) b = HERO.curl;
  else if (h.state === 'uncurl') b = HERO.breath[dir];
  else if (h.state === 'windup') b = HERO.windup[dir];
  else if (h.state === 'strike' || (h.state === 'recover' && h.st < 4)) b = HERO.strike[dir];
  else if (h.state === 'walk') b = HERO[dir][1 + Math.floor(h.walk / 6) % 4];
  else if (h.state === 'item') b = HERO.down[0];
  else if (h.state === 'dead') b = h.st < 60 ? HERO[['down', 'left', 'up', 'right'][Math.floor(h.st / 6) % 4]][0] : HERO.roll[0];
  else if (h.state === 'hurt') b = HERO.windup[dir];
  else {   // idle appeal: breathing and blinking
    const t = h.idle;
    b = (t % 80) > 62 ? HERO.breath[dir] : HERO[dir][0];
    if (t > 0 && (t % 190) > 182) b = HERO.blink[dir];
  }
  const needleBehind = dir === 'up';
  const showNeedle = h.state === 'windup' || h.state === 'strike' || h.state === 'recover';
  const scarfBehind = dir !== 'up';
  if (showNeedle && needleBehind) drawNeedle(h);
  if (scarfBehind && h.state !== 'roll' && h.state !== 'curl') drawScarf(h, z);
  spr(b, h.x - 8, h.y - b.h + 3 - z, { flash: h.state === 'hurt' && (h.st >> 1) % 2 === 0 });
  if (!scarfBehind && h.state !== 'roll' && h.state !== 'curl') drawScarf(h, z);
  if (showNeedle && !needleBehind) drawNeedle(h);
  if (h.state === 'item' && h.carry) { const ib = h.carry === 'key' ? PR.KEY : h.carry === 'bossKey' ? PR.BOSS_KEY : h.carry === 'wickstone' ? PR.WICKSTONE : h.carry === 'heartContainer' ? PR.HEART_CONTAINER : PR.SEED[0]; spr(ib, h.x - (ib.w >> 1), h.y - 19 - ib.h - Math.min(4, h.st >> 2)); }
}
function drawScarf(h, z) {
  const s = h.scarf;
  for (let i = 1; i < s.length; i++) {
    const p = s[i]; px(p.x, p.y - z, P.teal[2]); px(p.x, p.y + 1 - z, P.ink);
  }
}
// The needle: a 12 px blade swept on an arc around the hand, with a smear on the active frames that lingers
// two frames into recovery (follow-through), then breaks into a checker dither and is gone.
const FACE_A = { right: 0, down: Math.PI / 2, left: Math.PI, up: -Math.PI / 2 };
function drawNeedle(h) {
  const a0 = FACE_A[h.face], cx = h.x + (h.face === 'up' ? 3 : h.face === 'down' ? -3 : 0), cy = h.y - 4;
  const sweep = Math.PI * 0.75, start = a0 - sweep / 2, dirS = h.face === 'left' || h.face === 'up' ? -1 : 1;
  let a;
  if (h.state === 'windup') a = a0 - dirS * (sweep / 2 + 0.35);               // drawn back
  else if (h.state === 'strike') a = a0 - dirS * sweep / 2 + dirS * sweep * Math.min(1, ease(h.st / ATK.strike) * 1.1);
  else a = a0 + dirS * (sweep / 2 + 0.15 * Math.max(0, 1 - h.st / 4));       // overshoot, then settle
  // smear arc
  if (h.state === 'strike' || (h.state === 'recover' && h.st < 4)) {
    const done = h.state === 'strike' ? Math.min(1, h.st / ATK.strike * 1.1) : 1, fade = h.state === 'recover' ? h.st : 0;
    // a fat crescent: thickest just behind the blade tip, tapering to a hairline at the tail
    for (let r = 7; r <= 16; r++) for (let i = 0; i <= 40; i++) {
      const t = i / 40; if (t > done) break;
      const lag = done - t, th = Math.max(1, Math.round(9 * Math.sin(Math.PI * Math.min(1, t / Math.max(0.01, done)) * 0.95)));
      if (16 - r >= th) continue;
      const aa = a0 - dirS * sweep / 2 + dirS * sweep * t, x = Math.round(cx + Math.cos(aa) * r), y = Math.round(cy + Math.sin(aa) * r * 0.85);
      if (fade >= 2 && (x + y) % 2) continue; if (fade >= 3 && (x + y) % 4) continue;
      px(x, y, r >= 15 ? P.egg : r >= 16 - th * 0.5 ? P.teal[3] : lag < 0.25 ? P.teal[2] : P.teal[3]);
    }
  }
  const ca = Math.cos(a), sa = Math.sin(a) * 0.85;
  for (let r = 3; r <= 14; r++) { const x = Math.round(cx + ca * r), y = Math.round(cy + sa * r); px(x, y, r < 5 ? P.gold[1] : r === 14 ? P.egg : P.stone[3]); if (r > 4 && r < 13) px(x + (Math.abs(sa) > 0.7 ? 1 : 0), y + (Math.abs(sa) > 0.7 ? 0 : 1), P.stone[1]); }
}

let flashC; function flashCanvas() { if (!flashC) { const b = new Bmp(W, H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if ((x + y) % 2) b.set(x, y, P.egg); flashC = C(b); } return flashC; }
function drawFx() {
  for (const f of G.fx) {
    const t = 1 - f.life / f.max;
    if (f.kind === 'pix') { px(f.x, f.y - f.z, f.color); if (f.z > 0) px(f.x, f.y, (G.t % 2) ? P.ink : null); }
    else if (f.kind === 'dust') { const r = t < 0.4 ? 1 : t < 0.8 ? 2 : 0; if (r) { px(f.x, f.y, P.egg); if (r > 1) { px(f.x + 1, f.y, P.stone[3]); px(f.x, f.y - 1, P.stone[3]); } } }
    else if (f.kind === 'puff') spr(PR.PUFF[Math.min(3, Math.floor(t * 4))], f.x - 8, f.y - 8);
    else if (f.kind === 'spark') { const r = 1 + Math.floor(t * 4); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) px(f.x + dx * r, f.y + dy * r, t < 0.5 ? P.egg : P.gold[2]); px(f.x, f.y, P.egg); }
    else if (f.kind === 'impact') {       // an 8-point star: big on the contact frames, then it shrinks away
      const r = t < 0.25 ? 7 : t < 0.5 ? 5 : t < 0.75 ? 3 : 1, c = t < 0.35 ? P.egg : P.gold[2];
      for (let k = -r; k <= r; k++) { px(f.x + k, f.y, c); px(f.x, f.y + k, c); }
      const d = Math.round(r * 0.6); for (let k = -d; k <= d; k++) { px(f.x + k, f.y + k, c); px(f.x + k, f.y - k, c); }
      if (t < 0.5) { ctx.fillStyle = P.egg; ctx.fillRect(Math.round(f.x - cam.x) - 1, Math.round(f.y - cam.y) - 1, 3, 3); }
    }
    else if (f.kind === 'pop') { const r = 4 + t * 14, n = 16; for (let i = 0; i < n; i++) { if (t > 0.5 && i % 2) continue; const a = i / n * Math.PI * 2; px(f.x + Math.cos(a) * r, f.y + Math.sin(a) * r * 0.7, t < 0.4 ? P.egg : P.cream[0]); } }
    else if (f.kind === 'sparkle') { const r = Math.floor(t * 6); for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) px(f.x + dx * r, f.y + dy * r, P.egg); }
    else if (f.kind === 'ring') {
      const n = Math.ceil(f.r * 6);
      for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, x = f.x + Math.cos(a) * f.r, y = f.y + Math.sin(a) * f.r / 1.8; px(x, y, f.life > 8 ? P.egg : P.cream[0]); if (f.life > 14) px(x, y + 1, P.dirt[3]); }
    }
  }
}

// dithered darkness for dark rooms: light radii from the hero, lit candles, wisps and embers
const dark = document.createElement('canvas'); dark.width = W; dark.height = H; const dctx = dark.getContext('2d'); const dimg = dctx.createImageData(W, H);
const INK = [0x12, 0x0d, 0x1a];
function drawDarkness() {
  const lights = [{ x: G.hero.x - cam.x, y: G.hero.y - 6 - cam.y, r: 34 }];
  for (const p of G.area.props) if (p.type === 'candle' && p.lit) lights.push({ x: p.x - cam.x, y: p.y - 14 - cam.y, r: 42 + ((G.t >> 3) + p.tx) % 2 * 2 });
  for (const f of G.foes) if (f.kind === 'wisp') lights.push({ x: f.x - cam.x, y: f.y - 12 - f.z - cam.y, r: f.mode === 'flare' ? 34 : 24 });
  for (const s of G.shots) lights.push({ x: s.x - cam.x, y: s.y - cam.y, r: 12 });
  for (const it of G.items) if (it.kind === 'wickstone') lights.push({ x: it.x - cam.x, y: it.y - 8 - cam.y, r: 30 });
  for (const d of Object.values(G.area.doors || {})) { const [x, y] = d.dir === 'N' ? [128, 22] : d.dir === 'S' ? [128, 136] : d.dir === 'W' ? [8, 80] : [248, 80]; lights.push({ x, y, r: 10 }); }
  const d = dimg.data, TH = [0, 4, 8, 12, 16];
  for (let y = HUD; y < H; y++) for (let x = 0; x < W; x++) {
    let best = 99;
    for (const l of lights) { const dx = x - l.x, dy = (y - l.y) * 1.25, v = (Math.sqrt(dx * dx + dy * dy) - l.r) / 7; if (v < best) best = v; }
    const lvl = best < 0 ? 0 : Math.min(4, 1 + Math.floor(best)), i = (y * W + x) * 4;
    if (bayer(x, y) < TH[lvl]) { d[i] = INK[0]; d[i + 1] = INK[1]; d[i + 2] = INK[2]; d[i + 3] = 255; } else d[i + 3] = 0;
  }
  dctx.putImageData(dimg, 0, 0); ctx.drawImage(dark, 0, 0);
}

let hudIcons;
function hudIcon() {
  if (hudIcons) return hudIcons;
  const needle = new Bmp(10, 10);
  for (let i = 0; i < 8; i++) { needle.set(1 + i, 8 - i, i < 2 ? P.gold[1] : i === 7 ? P.egg : P.stone[3]); if (i > 1 && i < 7) needle.set(2 + i, 8 - i, P.stone[1]); }
  const ball = new Bmp(10, 10);
  ellipse(ball, 5, 5, 4.2, 4.2, (x, y, nx, ny) => nx * 0.7 + ny * 0.7 < -0.3 ? P.russet[3] : nx * 0.7 + ny * 0.7 < 0.4 ? P.russet[2] : P.russet[1]);
  for (const [x, y] of [[3, 3], [6, 2], [7, 5], [4, 6], [2, 5]]) ball.set(x, y, P.egg);
  hudIcons = { needle: C(needle.outline()), ball: C(ball.outline()) };
  return hudIcons;
}
// HUD after Link's Awakening DX: a cream bar, B[ ] and A[ ] item brackets in ink, a seed counter, hearts right.
function bracket(x, open) { ctx.fillStyle = GB.C.k; ctx.fillRect(x + (open ? 0 : 1), 2, 1, 12); ctx.fillRect(x, 2, 2, 1); ctx.fillRect(x, 13, 2, 1); }
function slot(x, label, icon) { text(label, x, 5, GB.C.k); bracket(x + 6, true); ctx.drawImage(icon, x + 9, 3); bracket(x + 20, false); }
function counter(n, digits, x, y, hex) { text(String(n).padStart(digits, '0'), x, y, hex); }
function drawHUD() {
  ctx.fillStyle = GB.C.hud[0]; ctx.fillRect(0, 0, W, HUD);
  ctx.fillStyle = GB.C.k; ctx.fillRect(0, HUD - 1, W, 1);
  const s = G.save, ic = hudIcon();
  slot(3, 'B', ic.needle); slot(30, 'A', ic.ball);
  ctx.drawImage(C(PR.SEED[0]), 60, 4); counter(s.seeds, 3, 70, 5, GB.C.k);
  let x = 94;
  if (G.area && G.area.kind === 'room') { ctx.drawImage(C(PR.KEY), x, 4); counter(s.keys, 1, x + 10, 5, GB.C.k); x += 20; if (s.bossKey) { ctx.drawImage(C(PR.BOSS_KEY), x, 4); x += 12; } }
  if (s.wickstone) ctx.drawImage(C(PR.WICKSTONE), x, 2);
  const n = s.max / 2, hx = W - 3 - n * 9;
  for (let i = 0; i < n; i++) {
    const v = s.hp - i * 2, b = v >= 2 ? PR.HEART.full : v === 1 ? PR.HEART.half : PR.HEART.empty;
    const beat = v > 0 && s.hp <= 2 && (G.t >> 4) % 2 && i === Math.ceil(s.hp / 2) - 1 ? -1 : 0;   // low-health heartbeat
    ctx.drawImage(C(b), hx + i * 9, 4 + beat);
  }
}
function drawBanner() {
  const b = G.banner; if (!b) return;
  const t = b.t, y = t < 16 ? -14 + ease(t / 16) * 32 : t > 130 ? 18 - ease((t - 130) / 20) * 32 : 18;
  const w = textWidth(b.text) + 16;
  ctx.fillStyle = P.ink; ctx.fillRect((W - w) >> 1, y, w, 15); ctx.fillStyle = P.teal[1]; ctx.fillRect(((W - w) >> 1) + 2, y + 13, w - 4, 1);
  text(b.text, (W - textWidth(b.text)) >> 1, y + 3, P.egg);
}
function drawDialog() {
  const d = G.dialog; if (!d) return;
  const h = 11 + d.lines.length * 10, y = H - h - 4;
  ctx.fillStyle = P.ink; ctx.fillRect(6, y, W - 12, h);
  ctx.fillStyle = P.egg; ctx.fillRect(7, y + 1, W - 14, 1); ctx.fillRect(7, y + h - 2, W - 14, 1); ctx.fillRect(7, y + 1, 1, h - 2); ctx.fillRect(W - 8, y + 1, 1, h - 2);
  let left = d.n;
  d.lines.forEach((l, i) => { const s = l.slice(0, Math.max(0, left)); left -= l.length; if (s) text(s, 12, y + 6 + i * 10, P.egg); });
  if (d.n >= d.lines.join('').length && (G.t >> 4) % 2) { ctx.fillStyle = P.teal[2]; ctx.fillRect(W - 16, y + h - 7, 3, 1); ctx.fillRect(W - 15, y + h - 6, 1, 1); }
}

// ---------- ambient life (references/gen2): the fen is never still ----------
// Leaves fall from crowns and settle on the ground, dragonflies dart and hover over water, butterflies
// flutter over flower beds, fireflies blink around the shrine, a frog sits on a lily pad and croaks, and
// rings spread from the posts in the water. All of it lives on the current screen only.
const inView = (x, y, m = 0) => x > cam.x - m && x < cam.x + W + m && y > cam.y - m && y < cam.y + H + m;
function updateAmbient() {
  const a = G.area; if (!G.amb) G.amb = [];
  if (a.kind !== 'over' || G.scroll) return;
  const A = G.amb, R = Math.random, count = k => A.filter(o => o.kind === k).length;
  if (G.t % 13 === 0 && count('leaf') < 16) {
    const trees = a.props.filter(p => p.type === 'tree' && inView(p.x, p.y - 30, 8));
    if (trees.length) { const t = trees[Math.floor(R() * trees.length)]; A.push({ kind: 'leaf', x: t.x + (R() - 0.5) * 26, y: t.y - 40 + R() * 12, gy: t.y + 2 + R() * 26, ph: R() * 6, c: t.variant === 'autumn' || R() < 0.5 ? P.orange[2 + (R() < 0.5 ? 1 : 0)] : P.olive[4], life: 360 }); }
  }
  if (G.t % 30 === 0) {
    const water = [], beds = [];
    for (let ty = Math.floor(cam.y / 16); ty < (cam.y + H) / 16; ty++) for (let tx = Math.floor(cam.x / 16); tx < (cam.x + W) / 16; tx++) {
      if (a.get(tx, ty) === T.WATER && a.mask(tx, ty) === 15) water.push([tx, ty]);
      if (a.zone && a.zone[ty * a.w + tx] === 2) beds.push([tx, ty]);
    }
    if (water.length > 3 && count('fly') < 2) { const [tx, ty] = water[Math.floor(R() * water.length)]; A.push({ kind: 'fly', x: tx * 16 + 8, y: ty * 16 + 4, tx: tx * 16 + 8, ty: ty * 16 + 4, st: 0, water }); }
    if (beds.length && count('bfly') < 2) { const [tx, ty] = beds[Math.floor(R() * beds.length)]; A.push({ kind: 'bfly', x: tx * 16 + 8, y: ty * 16, hx: tx * 16 + 8, hy: ty * 16, ph: R() * 6, c: R() < 0.5 ? P.egg : P.gold[3] }); }
    const shrine = a.props.find(p => p.type === 'shrine');
    if (shrine && inView(shrine.x, shrine.y, 0) && count('ffly') < 7) A.push({ kind: 'ffly', x: shrine.x + (R() - 0.5) * 90, y: shrine.y - 10 + (R() - 0.5) * 50, ph: R() * 6, life: 400 + R() * 300 });
    for (const p of a.props) if (p.type === 'post' && inView(p.x, p.y) && R() < 0.25) A.push({ kind: 'ring', x: p.x, y: p.y + 2, t: 0 });
    if (!A.some(o => o.kind === 'frog')) { const lily = a.props.find(p => p.type === 'lily' && inView(p.x, p.y, -8)); if (lily) A.push({ kind: 'frog', x: lily.x, y: lily.y - 3, t: 0 }); }
  }
  for (const o of A) {
    if (o.kind === 'leaf') {
      if (o.y < o.gy) { o.y += 0.28; o.x += Math.sin(G.t / 18 + o.ph) * 0.45; }   // swaying fall
      else o.life--;
    } else if (o.kind === 'fly') {   // dart, then hover with a tiny bob
      o.st++;
      if (o.st > 50 + (o.x % 30)) { const [tx, ty] = o.water[Math.floor(Math.random() * o.water.length)]; o.tx = tx * 16 + 8; o.ty = ty * 16 + 4; o.st = 0; }
      o.x += (o.tx - o.x) * 0.16; o.y += (o.ty - o.y) * 0.16;
    } else if (o.kind === 'bfly') { o.ph += 0.05; o.x = o.hx + Math.sin(o.ph) * 18; o.y = o.hy + Math.sin(o.ph * 2.3) * 8 - 6; }
    else if (o.kind === 'ffly') { o.ph += 0.03; o.x += Math.sin(o.ph) * 0.2; o.y += Math.cos(o.ph * 0.7) * 0.15; o.life--; }
    else if (o.kind === 'ring') o.t++;
    else if (o.kind === 'frog') o.t++;
  }
  G.amb = A.filter(o => !((o.kind === 'leaf' && o.life <= 0) || (o.kind === 'ring' && o.t > 40) || (o.kind === 'ffly' && o.life <= 0) || (o.kind !== 'frog' && !inView(o.x, o.y, 40))));
}
function drawAmbient(layer) {
  if (!G.amb || G.area.kind !== 'over') return;
  for (const o of G.amb) {
    const x = Math.round(o.x), y = Math.round(o.y);
    if (layer === 'ground') {
      if (o.kind === 'leaf' && o.y >= o.gy && (o.life > 60 || (o.life >> 2) % 2)) { px(x, y, o.c); px(x + 1, y, o.c); px(x + 1, y + 1, P.orange[1]); }
      if (o.kind === 'ring') { const r = 2 + (o.t >> 3); for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; px(x + Math.round(Math.cos(a) * r * 1.6), y + Math.round(Math.sin(a) * r * 0.6), o.t > 28 ? P.water[3] : P.water[4]); } }
      if (o.kind === 'frog') {   // 8x6 frog with big eyes; its throat swells every couple of seconds
        const croak = (o.t % 150) < 14 && (o.t >> 2) % 2;
        const F = [P.ink, P.moss[1], P.moss[2], P.moss[3]];
        for (const [dx, dy, c] of [[-3, -2, 0], [-2, -3, 0], [-1, -2, 0], [1, -2, 0], [2, -3, 0], [3, -2, 0], [-2, -2, 3], [2, -2, 3], [-4, 0, 0], [-3, -1, 2], [-2, -1, 2], [-1, -1, 3], [0, -1, 3], [1, -1, 3], [2, -1, 2], [3, -1, 2], [4, 0, 0],
          [-3, 0, 2], [-2, 0, 1], [-1, 0, 2], [0, 0, 2], [1, 0, 2], [2, 0, 1], [3, 0, 2], [-3, 1, 0], [-2, 1, 1], [2, 1, 1], [3, 1, 0], [-1, 1, 0], [0, 1, 0], [1, 1, 0]]) px(x + dx, y + dy, F[c]);
        px(x - 2, y - 3, P.ink); px(x + 2, y - 3, P.ink);
        if (croak) { px(x - 1, y + 1, P.egg); px(x, y + 1, P.egg); px(x + 1, y + 1, P.egg); }
      }
    } else {
      if (o.kind === 'leaf' && o.y < o.gy) { const f = (G.t >> 3) % 2; px(x, y, o.c); px(x + (f ? 1 : -1), y + f, o.c); }
      if (o.kind === 'fly') { const f = (G.t >> 1) % 2; for (let i = 0; i < 4; i++) px(x + i, y, i === 0 ? P.teal[3] : P.teal[1]); px(x + 1, y - 1 - f, P.egg); px(x + 2, y - 1 - f, P.egg); px(x + 1, y + 1 + f, P.water[5]); px(x + 2, y + 1 + f, P.water[5]); }
      if (o.kind === 'bfly') { const f = (G.t >> 3) % 2; px(x, y, P.ink); if (f) { px(x - 1, y - 1, o.c); px(x + 1, y - 1, o.c); px(x - 1, y, o.c); px(x + 1, y, o.c); } else { px(x - 1, y, o.c); px(x + 1, y, o.c); } }
      if (o.kind === 'ffly') { const on = Math.sin(G.t / 14 + o.ph * 5) > 0.2; if (on) { px(x, y, P.flame[3]); px(x + 1, y, P.flame[2]); px(x, y + 1, P.flame[2]); } else px(x, y, P.gold[1]); }
    }
  }
}

function render() {
  ctx.fillStyle = P.ink; ctx.fillRect(0, 0, W, H);
  if (G.mode === 'title') return drawTitle();
  // Zelda's quake: a fixed vertical 2-frame wobble that steps down, never random jitter, never horizontal
  const shx = 0, shy = G.shake ? ((G.shake >> 1) & 1 ? 1 : -1) * (G.shake > 8 ? 2 : 1) : 0;
  const bx = cam.x, by = cam.y; cam.x -= shx; cam.y -= shy;
  const tr = G.trans;
  let list;
  if (tr && tr.type === 'slide') {
    const e = tr.t / tr.dur, [dx, dy] = DV[{ N: 'up', S: 'down', W: 'left', E: 'right' }[tr.dir]];
    const ox = -dx * W * e, oy = -dy * H * e;
    list = [...drawArea(tr.from, ox, oy, false), ...drawArea(tr.to, ox + dx * W, oy + dy * H, false)];
  } else list = drawArea(G.area, 0, 0, true);
  list.push({ y: G.hero.y, draw: drawHero });
  list.sort((a, b) => a.y - b.y).forEach(o => o.draw());
  for (const s of G.shots) { const b = s.kind === 'ember' ? EMBER[(G.t >> 2) % 2] : SPORE[(G.t >> 3) % 2]; spr(b, s.x - (b.w >> 1), s.y - (b.h >> 1)); }
  drawFx(); if (!(tr && tr.type === 'slide')) drawAmbient('air');
  cam.x = bx; cam.y = by;
  if ((G.area.dark && !(tr && tr.type === 'slide')) && !G.won) drawDarkness();
  if (G.flash > 0) { G.flash--; ctx.drawImage(flashCanvas(), 0, 0); }   // big-hit flash: a checker of light, no alpha
  drawHUD(); drawBanner(); drawDialog();
  if (tr && tr.type === 'fade') { const half = tr.dur >> 1, l = tr.t < half ? Math.round(tr.t / half * 16) : Math.round((1 - (tr.t - half) / half) * 16); ctx.drawImage(fadeCanvas(clamp(l, 0, 16)), 0, 0); }
  if (G.mode === 'gameover') drawGameOver();
  if (G.mode === 'win') drawWin();
}

function drawTitle() {
  // the fen drifts by behind the title
  const a = G.over;
  cam.x = Math.floor(a.shrine.x / W) * W; cam.y = Math.floor(a.shrine.y / SCR_H) * SCR_H - HUD;   // a still screen, as the camera never drifts
  const list = drawArea(a, 0, 0, false); list.sort((p, q) => p.y - q.y).forEach(o => o.draw());
  ctx.drawImage(fadeCanvas(8), 0, 0);
  ctx.fillStyle = P.ink; ctx.fillRect(0, 22, W, 44);
  const title = 'BRAMBLEWICK', tw = textWidth(title) * 3;
  textOutlined(title, (W - tw) >> 1, 30, P.egg, 3);
  for (let x = (W - tw) >> 1; x < ((W + tw) >> 1); x++) if (x % 2) ctx.fillStyle = P.teal[1], ctx.fillRect(x, 48, 1, 1);
  text('A TALE OF THE FEN', (W - textWidth('A TALE OF THE FEN')) >> 1, 53, P.teal[2]);
  // Tansy idling with a blink
  const b = (G.t % 160) > 152 ? HERO.blink.down : (G.t % 70) > 54 ? HERO.breath.down : HERO.down[0];
  ctx.drawImage(C(SH.s), 124, 95); ctx.drawImage(C(b), 120, 98 - b.h);
  if ((G.t >> 5) % 2) text('PRESS ENTER', (W - textWidth('PRESS ENTER')) >> 1, 108, P.egg);
  ctx.fillStyle = P.ink; ctx.fillRect(0, 120, W, 24);
  for (const [i, l] of ['MOVE: ARROWS / WASD    STRIKE: J Z SPACE', 'ROLL: K X SHIFT    MUTE: M'].entries()) text(l, (W - textWidth(l, true)) >> 1, 125 + i * 8, P.stone[3], 1, true);
}
function drawGameOver() {
  ctx.drawImage(fadeCanvas(Math.min(12, G.goT >> 2)), 0, 0);
  if (G.goT > 20) { textOutlined('TANSY FAINTED...', (W - textWidth('TANSY FAINTED...')) >> 1, 60, P.egg); if ((G.t >> 5) % 2) text('PRESS ENTER', (W - textWidth('PRESS ENTER')) >> 1, 76, P.teal[2]); }
}
function drawWin() {
  ctx.drawImage(fadeCanvas(Math.min(10, G.winT >> 3)), 0, 0);
  if (G.winT < 30) return;
  ctx.fillStyle = P.ink; ctx.fillRect(40, 30, 176, 84);
  textOutlined('THE FEN IS BRIGHT AGAIN', (W - textWidth('THE FEN IS BRIGHT AGAIN')) >> 1, 40, P.flame[2]);
  const s = G.save, secs = Math.floor(s.time / 60);
  text(`TIME   ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`, 80, 60, P.egg);
  text(`SEEDS ${s.seeds}`, 80, 70, P.gold[2]);
  text(`HEARTS ${s.max / 2}`, 80, 80, P.red[3]);
  ctx.drawImage(C(HERO.down[0]), 160, 58); ctx.drawImage(C(PR.SHRINE.lit[(G.t >> 4) % 2]), 172, 50);
  if (G.winT > 90 && (G.t >> 5) % 2) text('PRESS ENTER', (W - textWidth('PRESS ENTER')) >> 1, 100, P.teal[2]);
}

// ---------- loop ----------
let last = performance.now(), acc = 0;
function frame(now) {
  acc += Math.min(100, now - last); last = now;
  pollPad();
  let steps = 0;
  while (acc >= 1000 / 60 && steps < 4) { update(); pressed.clear(); acc -= 1000 / 60; steps++; }
  render();
  requestAnimationFrame(frame);
}
if (Q.has('play')) startGame();
requestAnimationFrame(frame);
