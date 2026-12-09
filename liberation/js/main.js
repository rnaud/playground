// LIBÉRATION — Paris, août 1944. An original run-and-gun: one Resistance fighter, Montmartre to the Seine.
import { drawText, drawTextC, textWidth } from './font.js?v=2';
import { initAudio, sfx, startMusic, stopMusic, victoryTune, toggleMute } from './audio.js?v=2';

const W = 480, H = 270, GROUND = 236, GRAV = 0.3;
const cv = document.getElementById('game'), ctx = cv.getContext('2d');
cv.width = W; cv.height = H; ctx.imageSmoothingEnabled = false;
function fit() {
  const r = Math.min(innerWidth / W, innerHeight / H), s = Math.floor(r);
  const fs = s >= 1 && s / r > 0.8 ? s : r; // whole-pixel scale unless it would waste the screen
  cv.style.width = W * fs + 'px'; cv.style.height = H * fs + 'px';
}
addEventListener('resize', fit); fit();

// ---------- assets
const SHEETS = ['hero_idle', 'hero_run', 'hero_air', 'hero_die', 'enemy_a', 'enemy_b', 'officer', 'hostage', 'tank', 'boom', 'items', 'props', 'hero_run8', 'enemy_run', 'muzzle', 'impact', 'dust', 'boom2', 'smoke'];
const S = {}, IMG = {};
const loadImg = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
function whiteOf(img) {
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const x = c.getContext('2d'); x.drawImage(img, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); return c;
}
async function load() {
  await Promise.all(SHEETS.map(async n => {
    const [img, meta] = await Promise.all([loadImg(`assets/${n}.png?v=2`), fetch(`assets/${n}.json?v=2`).then(r => r.json())]);
    S[n] = { img, white: whiteOf(img), f: meta.frames };
  }));
  for (const n of ['bg_far', 'bg_street', 'bg_quai', 'ground2']) IMG[n] = await loadImg(`assets/${n}.png?v=2`);
}

// draw frame i of sheet at feet position (x,y). flip mirrors around the anchor.
function spr(name, i, x, y, flip = false, opt = {}) {
  const sh = S[name], f = sh.f[i]; if (!f) return;
  const ax = opt.anchor === 'rear' ? f.fr : opt.anchor === 'foot' ? (f.fl + f.fr) / 2 : f.ax;
  ctx.save(); ctx.translate(Math.round(x - cam.x), Math.round(y - cam.y + (opt.dy || 0))); if (flip) ctx.scale(-1, 1);
  if (opt.alpha != null) ctx.globalAlpha = opt.alpha;
  ctx.drawImage(sh.img, f.x, f.y, f.w, f.h, -Math.round(ax), -f.ay, f.w, f.h);
  if (opt.white) { ctx.globalAlpha = (opt.alpha ?? 1) * 0.6; ctx.drawImage(sh.white, f.x, f.y, f.w, f.h, -Math.round(ax), -f.ay, f.w, f.h); }
  ctx.restore();
}

// ---------- input
const keys = {}, pressed = {};
const MAP = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
  KeyJ: 'fire', KeyZ: 'fire', KeyK: 'jump', KeyX: 'jump', Space: 'jump', KeyL: 'bomb', KeyC: 'bomb', Enter: 'start', KeyP: 'pause', KeyM: 'mute' };
addEventListener('keydown', e => { const k = MAP[e.code]; if (!k) return; e.preventDefault(); if (!keys[k]) pressed[k] = true; keys[k] = true; initAudio(); });
addEventListener('keyup', e => { const k = MAP[e.code]; if (k) keys[k] = false; });
let padPrev = {};
function pollPad() {
  const p = navigator.getGamepads?.()[0]; if (!p) return;
  const b = i => p.buttons[i]?.pressed, ax = p.axes[0] || 0, ay = p.axes[1] || 0;
  const st = { left: ax < -0.4 || b(14), right: ax > 0.4 || b(15), up: ay < -0.5 || b(12), down: ay > 0.5 || b(13), fire: b(2) || b(1), jump: b(0), bomb: b(3) || b(5), start: b(9) };
  for (const k in st) { if (st[k] && !padPrev[k]) { pressed[k] = true; initAudio(); } if (st[k] !== padPrev[k]) keys[k] = st[k]; }
  padPrev = st;
}

// ---------- world state
let cam, P, ents, bullets, parts, popups, props, spawns, state, score, hiscore = +(localStorage.getItem('liberation.hi') || 0);
let hitstop = 0, quake = 0, frame = 0, banner = null, boss = null, lockX = null, rescued = 0, kills = 0;
const LEVEL_END = 5600, BOSS_X = 5120, SEINE_X = 2940;
const rnd = (a, b) => a + Math.random() * (b - a);
const overlap = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

// props: [frameIndex, x, solid top offset from frame top (null = decor), behind]
const PROP = { barricade: 0, car: 1, lamp: 2, column: 3, crates: 4, stall: 5, metro: 6, sand: 7 };
const TOP = { 0: 18, 1: 22, 4: 6, 5: 14 }; // sandbags (7) are machine-gun nests: walls, not platforms
function makeProps() {
  const L = [
    ['lamp', 120], ['column', 300], ['crates', 760], ['stall', 1040], ['barricade', 1200], ['lamp', 1380], ['sand', 1520],
    ['car', 1960], ['lamp', 2200], ['crates', 2420], ['column', 2640], ['sand', 2820], ['metro', SEINE_X - 50],
    ['lamp', 3150], ['barricade', 3380], ['crates', 3700], ['sand', 3960], ['lamp', 4150], ['car', 4400], ['column', 4600], ['sand', 4820],
    ['barricade', 5000], ['lamp', 5260],
  ];
  return L.map(([n, x]) => {
    const fi = PROP[n], f = S.props.f[fi], top = TOP[fi];
    return { n, fi, x, w: f.w, h: f.h, solid: top != null, y0: GROUND - f.h + (top || 0), x0: x - f.w / 2 + 6, x1: x + f.w / 2 - 6 };
  });
}
const surfaceAt = (x, yPrev, yNow) => {
  for (const p of props) if (p.solid && x > p.x0 && x < p.x1 && yPrev <= p.y0 + 1 && yNow >= p.y0) return p.y0;
  return GROUND;
};
const propTop = x => { let y = GROUND; for (const p of props) if (p.solid && x > p.x0 && x < p.x1) y = Math.min(y, p.y0); return y; };

// spawn script, triggered as the camera's left edge passes `at`
function makeSpawns() {
  const s = [];
  const add = (at, type, x, o = {}) => s.push({ at, type, x, ...o });
  add(0, 'soldier', 430); add(0, 'hostage', 560, { drop: 'medal' });
  add(140, 'soldier', 700, { enter: true }); add(140, 'soldier', 740, { enter: true, delay: 40 });
  add(380, 'soldier', 760, { onTop: true }); add(380, 'officer', 900); add(380, 'soldier', 940);
  add(640, 'grenadier', 1200, { onTop: true }); add(700, 'soldier', 1260, { enter: true }); add(700, 'soldier', 1300, { enter: true, delay: 50 });
  add(1000, 'mg', 1532); add(1000, 'hostage', 1650, { drop: 'heavy' });
  add(1250, 'soldier', 1800, { enter: true }); add(1250, 'soldier', 1830, { enter: true, delay: 30 }); add(1250, 'grenadier', 1870, { enter: true, delay: 60 });
  add(1550, 'soldier', 1960, { onTop: true }); add(1550, 'grenadier', 2060); add(1600, 'soldier', 2100, { enter: true, delay: 20 });
  add(1850, 'officer', 2300); add(1850, 'soldier', 2340); add(1850, 'soldier', 2380, { delay: 30, enter: true }); add(1850, 'hostage', 2470, { drop: 'bombs' });
  add(2150, 'soldier', 2420, { onTop: true }); add(2300, 'mg', 2832); add(2350, 'soldier', 2900, { enter: true, delay: 60 });
  add(2600, 'hostage', 3050, { drop: 'bread' }); add(2650, 'soldier', 3100, { enter: true }); add(2650, 'grenadier', 3150, { enter: true, delay: 40 });
  add(2900, 'grenadier', 3380, { onTop: true }); add(2900, 'soldier', 3440); add(2950, 'soldier', 3500, { enter: true, delay: 30 });
  add(3200, 'officer', 3720, { onTop: true }); add(3200, 'soldier', 3780); add(3200, 'soldier', 3640); add(3250, 'hostage', 3860, { drop: 'heavy' });
  add(3500, 'mg', 3972); add(3550, 'soldier', 4050, { enter: true, delay: 50 }); add(3550, 'grenadier', 4100, { enter: true, delay: 90 });
  add(3850, 'soldier', 4400, { onTop: true }); add(3850, 'soldier', 4460); add(3900, 'officer', 4520, { enter: true, delay: 40 }); add(3900, 'hostage', 4650, { drop: 'bombs' });
  add(4200, 'mg', 4832); add(4250, 'soldier', 4900, { enter: true }); add(4250, 'soldier', 4940, { enter: true, delay: 40 }); add(4250, 'grenadier', 5000, { onTop: true });
  add(4550, 'hostage', 4960, { drop: 'medal' });
  add(BOSS_X, 'tank', BOSS_X + W + 140);
  return s.sort((a, b) => a.at - b.at);
}

function reset(full = true) {
  cam = { x: 0, y: 0 }; ents = []; bullets = []; parts = []; popups = [];
  props = makeProps(); spawns = makeSpawns(); boss = null; lockX = null; banner = { text: 'MISSION 1', sub: 'MONTMARTRE - AOUT 1944', t: 0 };
  if (full) { score = 0; rescued = 0; kills = 0; }
  updateHUDOnce.seine = false;
  P = newPlayer(60);
  P.lives = 3; state = 'play'; startMusic(false);
}
function newPlayer(x) {
  return { x, y: GROUND - 60, vx: 0, vy: 0, face: 1, ground: false, crouch: false, up: false, anim: 0, shootT: 0, throwT: 0, meleeT: 0,
    fireCd: 0, heavy: 0, bombs: 10, dead: 0, inv: 120, lives: P ? P.lives : 3, land: 0, flash: 0 };
}

// ---------- particles & effects
function boom(x, y, big = 1) {
  parts.push({ k: 'boom', x, y, t: 0, big });
  for (let i = 0; i < 2 + big * 2; i++) parts.push({ k: 'smoke', x: x + rnd(-14, 14) * big, y: y - rnd(20, 50) * big, vx: rnd(-0.3, 0.3), vy: rnd(-0.7, -0.3), t: -rnd(10, 22), life: rnd(50, 80), sc: big * rnd(0.8, 1.3) });
  for (let i = 0; i < 6 * big; i++) parts.push({ k: 'debris', x, y: y - 10, vx: rnd(-2.5, 2.5) * big, vy: rnd(-4, -1.5) * big, t: 0, life: rnd(30, 60), c: Math.random() < 0.5 ? '#3a2f2a' : '#8a7a6a' });
  quake = Math.max(quake, big > 1.5 ? 14 : 8); sfx.boom(big);
}
function sparks(x, y, n = 4, c = '#ffe27a') { for (let i = 0; i < n; i++) parts.push({ k: 'spark', x, y, vx: rnd(-2, 2), vy: rnd(-2.5, 0.5), t: 0, life: rnd(8, 16), c }); }
function dust(x, y, n = 4) {
  // one authored puff per side, flipped, drifting outward
  const k = n >= 5 ? 2 : 1;
  for (let i = 0; i < k; i++) parts.push({ k: 'dust', x: x + (i ? 6 : -6), y: y + 1, vx: i ? 0.25 : -0.25, vy: 0, t: 0, life: 15, flip: !i, sc: n >= 6 ? 1.3 : 1 });
}
function impact(x, y) { parts.push({ k: 'impact', x, y, t: 0, life: 10 }); }
function popup(x, y, text, c = '#ffe27a') { popups.push({ x, y, text, c, t: 0 }); }
function addScore(n, x, y) { score += n; if (x != null) popup(x, y, String(n)); }

// ---------- player
const HERO_H = 52;
function playerBox() { const h = P.crouch && P.ground ? 34 : HERO_H; return { x0: P.x - 9, x1: P.x + 9, y0: P.y - h, y1: P.y }; }
function killPlayer() {
  if (P.dead || P.inv > 0 || P.god || state !== 'play') return;
  P.dead = 1; P.vy = -4.5; P.vx = -1.6 * P.face; P.ground = false; P.heavy = 0; sfx.hurt(); hitstop = 6; quake = 8;
}
function updatePlayer() {
  if (P.inv > 0) P.inv--;
  if (P.dead) {
    P.dead++; P.vy += GRAV; P.x += P.vx; P.y += P.vy;
    if (P.y >= GROUND) { P.y = GROUND; P.vy = 0; P.vx *= 0.8; if (!P.ground) { dust(P.x, P.y, 6); sfx.land(); } P.ground = true; }
    if (P.dead > 130) {
      P.lives--;
      if (P.lives < 0) { state = 'over'; stopMusic(); P.overT = 0; return; }
      const lives = P.lives; P = newPlayer(cam.x + 80); P.lives = lives; P.y = -20; P.ground = false;
      for (const e of ents) if (e.enemy && Math.abs(e.x - P.x) < 120 && !e.boss) e.x += 90; // breathing room
    }
    return;
  }
  if (state === 'win') { P.vx = 0; P.vy += GRAV; P.y = Math.min(GROUND, P.y + P.vy); return; }
  const L = keys.left, R = keys.right;
  P.up = keys.up; P.crouch = keys.down && P.ground;
  const speed = P.crouch ? 0.8 : 1.7;
  P.vx = (R ? speed : 0) - (L ? speed : 0);
  if (P.vx) P.face = Math.sign(P.vx);
  if (P.meleeT > 0 || P.throwT > 6) P.vx *= 0.3;
  if (pressed.jump && P.ground) { P.vy = -6.6; P.ground = false; P.jumpDir = P.vx; sfx.jump(); dust(P.x, P.y, 3); P.stretch = 6; }
  P.vy += GRAV; if (!keys.jump && P.vy < -2.5) P.vy += 0.25; // short hop
  const prevY = P.y; P.x += P.vx; P.y += P.vy;
  const minX = cam.x + 10, maxX = (lockX != null ? lockX + W - 14 : cam.x + W - 14);
  P.x = Math.max(minX, Math.min(maxX, P.x));
  for (const e of ents) if (e.mgnest && !e.dying && P.x > e.x - 40 && P.x < e.x + 20) P.x = e.x - 40;
  if (boss && !boss.dying && P.x > boss.x + 2) P.x = boss.x + 2; // the tank is a wall: you can't get behind it
  const wasGround = P.ground; P.ground = false;
  if (P.vy >= 0) { const sy = surfaceAt(P.x, prevY, P.y); if (P.y >= sy) { P.y = sy; P.vy = 0; P.ground = true; } }
  else if (P.y > GROUND) { P.y = GROUND; }
  if (P.ground && !wasGround) { P.land = 6; dust(P.x, P.y, 4); sfx.land(); }
  if (P.ground && P.y < GROUND && propTop(P.x) > P.y + 2) P.ground = false; // walked off a prop
  if (P.land > 0) P.land--; if (P.stretch > 0) P.stretch--;

  // shooting: tap to fire, hold for auto. Close enemies get the baguette.
  if (P.fireCd > 0) P.fireCd--;
  const wantFire = pressed.fire || (keys.fire && P.fireCd <= 0 && (P.heavy > 0 || P.autoT > 0));
  if (keys.fire) P.autoT = (P.autoT || 0) + 1; else P.autoT = 0;
  if (wantFire && P.fireCd <= 0 && P.meleeT <= 0) {
    const near = ents.find(e => e.enemy && !e.dying && !e.boss && !(e.delay > 0) && Math.abs(e.x - (P.x + P.face * 18)) < (e.mgnest ? 34 : 22) && Math.abs(e.y - P.y) < 30);
    if (near && !P.up) { P.meleeT = 16; P.fireCd = 18; sfx.swing(); P.meleeHit = near; }
    else fireGun();
  }
  if (P.meleeT > 0) {
    if (P.meleeT === 11 && P.meleeHit && !P.meleeHit.dying) { damage(P.meleeHit, 4, P.face, 'melee'); sfx.thwack(); hitstop = 5; sparks(P.meleeHit.x, P.y - 30, 6, '#fff3c0'); }
    P.meleeT--;
  }
  if (P.shootT > 0) P.shootT--;
  if (pressed.bomb && P.bombs > 0 && P.throwT <= 0 && ents.filter(e => e.k === 'grenade' && e.mine).length < 2) {
    P.throwT = 14; P.bombs--; sfx.throw();
    ents.push({ k: 'grenade', mine: true, x: P.x + P.face * 8, y: P.y - 40, vx: 3.1 * P.face + P.vx * 0.4, vy: -3.6, t: 0, bounces: 0 });
  }
  if (P.throwT > 0) P.throwT--;
  P.anim++;
}
function fireGun() {
  const heavy = P.heavy > 0;
  P.fireCd = heavy ? 5 : 9; P.shootT = 8;
  if (!pressed.fire && !heavy) P.fireCd = 12; // held fire with the Sten is slower than tapping
  let dx = P.face, dy = 0, ox = P.face * 26, oy = P.crouch ? -20 : -33, baked = !P.crouch;
  if (P.up) { dx = 0; dy = -1; ox = P.face * 4; oy = -78; }
  else if (keys.down && !P.ground) { dx = 0; dy = 1; ox = 0; oy = -10; baked = false; }
  else if (isRunning()) { const t = gunTip('hero_run8', runFrame()); ox = t.x - P.x; oy = t.y - P.y; baked = false; }
  else if (P.crouch) { const t = gunTip('hero_air', 3); ox = t.x - P.x; oy = t.y - P.y; }
  const sp = heavy ? 8 : 7, spread = heavy ? rnd(-0.06, 0.06) : 0;
  const vx = dx * sp + (dy ? spread * sp : 0), vy = dy * sp + (dx ? spread * sp : 0);
  bullets.push({ mine: true, x: P.x + ox, y: P.y + oy, vx, vy, dmg: 1, heavy, life: 70 });
  if (heavy) { P.heavy--; sfx.heavy(); } else sfx.shot();
  // standing and aiming-up frames already have a flash painted in; everything else gets the authored muzzle sprite
  if (!baked || heavy) parts.push({ k: 'muzzle', x: P.x + ox, y: P.y + oy, t: 0, life: heavy ? 4 : 6, dir: dy ? (dy < 0 ? 'up' : 'down') : (dx > 0 ? 'r' : 'l'), big: heavy });
  parts.push({ k: 'shell', x: P.x, y: P.y + oy + 4, vx: -P.face * rnd(0.6, 1.4), vy: rnd(-2.5, -1.5), t: 0, life: 50 });
}
const runFrame = () => Math.floor(P.anim / 4) % 6;
const isRunning = () => P.ground && P.vx && !P.crouch && !P.up && P.meleeT <= 0 && P.throwT <= 4;
// world position of the gun muzzle in the current authored frame
function gunTip(sheet, i) {
  const f = S[sheet].f[i]; return { x: P.x + (f.tx - f.ax + 1) * P.face, y: P.y - (f.ay - f.ty) };
}
// soft pixel blob shadow on whatever surface is below, shrinking with height
function shadow(x, y, rx, air = 0) {
  const gy = propTop(x), k = Math.max(0.35, 1 - (gy - y) / 120), r = Math.round(rx * k), ry = Math.max(2, Math.round(r * 0.28));
  ctx.fillStyle = `rgba(14,10,24,${0.42 * k})`;
  const cx = Math.round(x - cam.x), cy = Math.round(gy - cam.y);
  for (let j = -ry; j <= ry; j++) { const w = Math.round(r * Math.sqrt(1 - (j / (ry + 0.5)) ** 2)); ctx.fillRect(cx - w, cy + j, w * 2, 1); }
  void air;
}
function drawShadows() {
  if (!P.dead || P.dead < 120) shadow(P.x, P.y, P.ground && P.dead ? 22 : 14);
  for (const e of ents) {
    if (e.delay > 0 || e.mgnest) continue;
    if (e.boss) shadow(e.x + 104, e.y, 104);
    else if (e.enemy) shadow(e.x, e.y, e.dying && e.ground ? 24 : 13);
    else if (e.k === 'hostage') shadow(e.x, e.y + (e.st === 'freed' ? 0 : 0), 13);
    else if (e.k === 'item') shadow(e.x, e.y, 9);
    else if (e.k === 'grenade') shadow(e.x, e.y, 4);
  }
}
function drawPlayer() {
  if (P.inv > 0 && !P.dead && (frame >> 2) % 2) return;
  const f = P.face < 0;
  let sh = 'hero_idle', i = Math.floor(P.anim / 30) % 2, dy = 0;
  if (P.dead) {
    sh = 'hero_die'; i = P.ground ? (P.dead > 40 ? 2 : 1) : (P.vy < -1 ? 0 : 1);
    if (P.ground && P.dead < 50) i = 2;
  } else if (state === 'win') { sh = 'hero_die'; i = 4; }
  else if (P.meleeT > 0) { sh = 'hero_die'; i = 3; }
  else if (P.throwT > 4) { sh = 'hero_air'; i = 4; }
  else if (!P.ground) {
    sh = 'hero_air';
    if (P.up) { sh = 'hero_idle'; i = 4; }
    else if (P.shootT > 0) { sh = 'hero_idle'; i = 2 + (P.shootT > 4 ? 0 : 1); }
    else i = P.vy < -1.5 ? 0 : (P.vy < 1.5 && Math.abs(P.jumpDir) > 0.1 ? 1 : 2);
  }
  else if (P.crouch) { sh = 'hero_air'; i = 3; }
  else if (P.up) { sh = 'hero_idle'; i = 4; }
  else if (P.vx) { sh = 'hero_run8'; i = runFrame(); }
  else if (P.shootT > 0) { sh = 'hero_idle'; i = 2 + (P.shootT > 4 ? 0 : 1); }
  if (P.land > 3 && P.ground && !P.dead) { sh = 'hero_air'; i = 3; }
  // muzzle push-back: one pixel recoil
  const rx = P.shootT > 5 ? -P.face : 0;
  spr(sh, i, P.x + rx, P.y, f, { dy });
}

// ---------- enemies
function spawn(s) {
  if (s.type === 'hostage') { ents.push({ k: 'hostage', x: s.x, y: propTop(s.x), t: 0, st: 'tied', drop: s.drop }); return; }
  if (s.type === 'tank') { spawnTank(s.x); return; }
  const e = { k: s.type, enemy: true, x: s.x, y: GROUND, vx: 0, vy: 0, t: 0, st: 'idle', hp: 1, face: -1, cd: rnd(30, 90), flash: 0, delay: s.delay || 0, anim: 0 };
  if (s.enter) { e.x = cam.x + W + 20 + (s.x - cam.x - W) * 0.2; e.st = 'advance'; e.targetX = s.x; }
  if (s.onTop) e.y = propTop(s.x);
  if (s.type === 'officer') e.hp = 3;
  if (s.type === 'mg') { e.mgnest = true; e.hp = 14; e.y = GROUND - 4; e.cd = 60; }
  ents.push(e);
}
function damage(e, n, dir, how) {
  if (e.dying) return;
  e.hp -= n; e.flash = 4;
  if (e.boss) { addScore(10); if (e.hp <= 0) killTank(e); return; }
  if (e.hp > 0) { if (e.k === 'officer') sfx.yelp(); return; }
  e.dying = 1; e.vx = (dir || 1) * (how === 'boom' ? 3 : how === 'melee' ? 3.4 : 1.6); e.vy = how === 'boom' ? -5 : how === 'melee' ? -3.5 : -2.6;
  e.ground = false; kills++;
  const pts = e.k === 'officer' ? 500 : e.mgnest ? 800 : how === 'melee' ? 300 : 100;
  addScore(pts, e.x, e.y - 60); sfx.yelp();
  if (e.mgnest) {
    boom(e.x, e.y - 10, 1.6); boom(e.x + 18, e.y - 30, 1);
    props = props.filter(p => !(p.n === 'sand' && Math.abs(p.x - e.x) < 30));
    for (let i = 0; i < 14; i++) parts.push({ k: 'debris', x: e.x + rnd(-20, 20), y: e.y - 20, vx: rnd(-3, 3), vy: rnd(-5, -2), t: 0, life: rnd(40, 70), c: Math.random() < 0.5 ? '#c8a060' : '#8a6a3a' });
  }
  if (e.k === 'officer') for (const o of ents) if (o.enemy && !o.dying && !o.mgnest && !o.boss && Math.abs(o.x - e.x) < 200 && Math.random() < 0.7) { o.st = 'panic'; o.t = 0; o.pdir = Math.sign(o.x - P.x) || 1; }
}
function enemyShoot(e, x, y, vx, vy, big = false) {
  bullets.push({ mine: false, x, y, vx, vy, life: 260, big });
  sfx.enemyShot();
}
function updateEnemy(e) {
  e.t++; e.anim++; if (e.flash > 0) e.flash--;
  if (e.delay > 0) { e.delay--; return; }
  if (e.dying) {
    e.dying++; e.vy += GRAV; e.x += e.vx; e.y += e.vy;
    const gy = propTop(e.x);
    if (e.y >= gy && e.vy > 0) { if (!e.ground) dust(e.x, gy, 5); e.y = gy; e.vy = 0; e.vx *= 0.7; e.ground = true; }
    if (e.dying > 110) e.dead = true;
    return;
  }
  const dx = P.x - e.x, adx = Math.abs(dx);
  if (state === 'win' && e.st !== 'panic' && !e.mgnest) { e.st = 'panic'; e.t = 0; }
  if (!e.mgnest && e.st !== 'panic') e.face = dx < 0 ? -1 : 1;
  const onScreen = e.x < cam.x + W + 10 && e.x > cam.x - 30;
  // gravity for those who fall off props
  const gy = propTop(e.x); if (e.y < gy - 1 && !e.mgnest) { e.vy += GRAV; e.y = Math.min(gy, e.y + e.vy); } else e.vy = 0;
  if (e.mgnest) {
    if (!onScreen || P.dead) return;
    e.cd--;
    if (e.cd < 0) { e.burst = 6; e.cd = 130; }
    if (e.burst > 0 && e.t % 7 === 0) { e.burst--; enemyShoot(e, e.x - 26, e.y - 44 + (e.burst % 2), -3, 0.35 + rnd(-0.05, 0.05)); }
    e.shooting = e.burst > 0;
    return;
  }
  switch (e.st) {
    case 'idle':
      if (!onScreen) break;
      if (adx < 60 && !e.startled && !P.dead) { e.st = 'startled'; e.t = 0; e.startled = true; e.vy = -2.5; e.y -= 1; break; }
      if (--e.cd < 0 && !P.dead) {
        const r = Math.random();
        if (e.k === 'grenadier' && adx > 60 && adx < 260) { e.st = 'throw'; e.t = 0; }
        else if (e.k === 'officer') { e.st = r < 0.3 ? 'order' : 'shoot'; e.t = 0; e.shots = 3; }
        else if (adx > 210 || (r < 0.3 && adx > 90)) { e.st = 'advance'; e.t = 0; e.targetX = P.x - e.face * rnd(110, 170); }
        else { e.st = 'shoot'; e.t = 0; }
      }
      break;
    case 'startled': if (e.t > 34) { e.st = 'retreat'; e.t = 0; e.targetX = e.x - e.face * 80; } break;
    case 'advance': case 'retreat': {
      const tx = e.targetX ?? e.x; const d = tx - e.x;
      e.runFace = Math.sign(d) || e.face;
      e.x += Math.sign(d) * Math.min(Math.abs(d), e.st === 'retreat' ? 1.7 : 1.3);
      if (Math.abs(d) < 2 || e.t > 200) { e.st = 'idle'; e.cd = rnd(10, 50); }
      break;
    }
    case 'shoot':
      if (e.t === 28) enemyShoot(e, e.x + e.face * 30, e.y - 36, e.face * 2.3, 0);
      if (e.t > 60) { e.st = 'idle'; e.cd = rnd(50, 110); }
      break;
    case 'order':
      if (e.t > 50) { e.st = 'shoot'; e.t = 0; e.shots = 3; for (const o of ents) if (o.enemy && o !== e && o.st === 'idle') o.cd = Math.min(o.cd, 10); }
      break;
    case 'throw':
      if (e.t === 22) ents.push({ k: 'grenade', mine: false, x: e.x + e.face * 6, y: e.y - 56, vx: e.face * Math.min(3.2, adx / 46), vy: -3.8, t: 0, bounces: 0 });
      if (e.t > 40) { e.st = 'idle'; e.cd = rnd(70, 130); }
      break;
    case 'panic':
      e.pdir = e.pdir || (Math.sign(e.x - P.x) || 1); e.x += 1.9 * e.pdir; if (e.t > 260 || e.x > cam.x + W + 40 || e.x < cam.x - 40) e.dead = true;
      break;
  }
  if (e.st === 'panic') return;
  if (e.k === 'officer' && e.st === 'shoot' && e.t > 0 && e.t % 16 === 0 && e.shots-- > 0) enemyShoot(e, e.x + e.face * 30, e.y - 40, e.face * 2.8, 0);
  if (e.k === 'officer' && e.st === 'shoot' && e.shots <= 0 && e.t > 60) { e.st = 'idle'; e.cd = rnd(60, 120); }
  // contact with the player is harmless (they don't bayonet) but they block a little
}
function drawEnemy(e) {
  if (e.delay > 0) return;
  if (e.dying && e.dying > 80 && (e.dying >> 2) % 2) return;
  const fl = e.face > 0, w = e.flash > 0 && (e.flash % 2 === 0);
  if (e.mgnest) {
    // gunner peeks over the sandbags: drawn first, the wall is drawn over him in drawProps
    if (!e.dying) spr('enemy_a', e.shooting && (e.t % 7) < 3 ? 1 : 0, e.x + 6, e.y - 18 + (e.shooting ? 0 : 3), false, { white: w });
    return;
  }
  if (e.k === 'officer') {
    let i = 0; if (e.dying) i = e.ground ? 3 : 2; else if (e.st === 'shoot') i = 1;
    spr('officer', i, e.x, e.y, fl, { white: w }); return;
  }
  let sh = 'enemy_a', i = 0, dy = 0;
  if (e.dying) { sh = 'enemy_b'; i = e.ground ? 4 : (e.vy < 0 ? 1 : 2); }
  else if (e.st === 'startled') { i = 5; }
  else if (e.st === 'advance' || e.st === 'retreat') { return spr('enemy_run', Math.floor(e.anim / (e.st === 'retreat' ? 4 : 5)) % 6, e.x, e.y, (e.runFace || e.face) > 0, { white: w }); }
  else if (e.st === 'shoot') i = e.t < 28 ? 1 : (e.t < 34 ? 1 : 0);
  else if (e.st === 'throw') { sh = 'enemy_b'; i = 0; }
  else if (e.st === 'panic') { sh = 'enemy_b'; i = 3; dy = -Math.abs(Math.sin(e.t * 0.35)) * 4; return spr(sh, i, e.x, e.y, (e.pdir || 1) > 0, { white: w, dy }); }
  spr(sh, i, e.x, e.y, fl, { white: w, dy });
}
function enemyBox(e) {
  if (e.mgnest) return { x0: e.x - 26, x1: e.x + 28, y0: e.y - 62, y1: e.y };
  if (e.boss) return { x0: e.x + 10, x1: e.x + 190, y0: e.y - 110, y1: e.y };
  return { x0: e.x - 11, x1: e.x + 11, y0: e.y - 54, y1: e.y };
}

// ---------- the boss: a heavy tank that rolls into the quay
function spawnTank(x) {
  boss = { k: 'tank', enemy: true, boss: true, x, y: GROUND + 2, hp: 320, max: 320, t: 0, st: 'enter', cd: 90, flash: 0, anim: 0 };
  ents.push(boss); sfx.alarm(); startMusic(true); banner = { text: 'DANGER!', sub: 'CHAR LOURD', t: 0, warn: true };
}
function updateTank(e) {
  e.t++; e.anim++; if (e.flash > 0) e.flash--;
  if (e.dying) {
    e.dying++;
    if (e.dying % 9 === 0 && e.dying < 120) boom(e.x + rnd(20, 180), e.y - rnd(20, 110), rnd(0.8, 1.4));
    if (e.dying === 120) { boom(e.x + 100, e.y - 60, 2.2); hitstop = 10; }
    if (e.dying === 170) { state = 'win'; P.winT = 0; victoryTune(); banner = { text: 'PARIS LIBEREE!', sub: '25 AOUT 1944', t: 0, win: true }; }
    if (e.dying % 5 === 0) parts.push({ k: 'smoke', x: e.x + rnd(60, 150), y: e.y - rnd(80, 110), vx: rnd(-0.2, 0.3), vy: rnd(-0.9, -0.5), t: 0, life: 90, r: rnd(5, 9) });
    return;
  }
  const minX = BOSS_X + 200, maxX = BOSS_X + W - 200;
  if (e.st === 'enter') { e.x -= 0.8; if (e.x <= maxX) { e.st = 'fight'; e.dir = -1; } if (P.x > e.x - 10) P.x = e.x - 10; }
  else {
    const rage = e.hp < e.max * 0.4;
    e.x += e.dir * (rage ? 0.7 : 0.45); if (e.x < minX) e.dir = 1; if (e.x > maxX) e.dir = -1;
    if (--e.cd <= 0) {
      const r = Math.random();
      if (r < 0.55) { e.st = 'cannon'; e.ct = 0; } else { e.st = 'mg'; e.ct = 0; }
      e.cd = rage ? 95 : 140;
    }
    if (e.st === 'cannon') {
      e.ct++;
      if (e.ct === 24) {
        const tx = P.x, dist = Math.max(40, e.x - 6 - tx), vy = -4.2, tf = 2 * -vy / GRAV;
        bullets.push({ mine: false, shell: true, x: e.x - 6, y: e.y - 102, vx: -dist / tf, vy, life: 400 });
        sfx.cannon(); quake = 10; e.recoil = 8;
      }
      if (e.ct > 40) e.st = 'fight';
    }
    if (e.st === 'mg') {
      e.ct++;
      if (e.ct % 6 === 0 && e.ct < 60) enemyShoot(e, e.x + 18, e.y - 46, -3.2, rnd(-0.1, 0.25));
      if (e.ct > 70) e.st = 'fight';
    }
    if (e.recoil > 0) e.recoil--;
    if (e.t % 4 === 0) parts.push({ k: 'smoke', x: e.x + 190, y: e.y - 70, vx: 0.3, vy: -0.6, t: 0, life: 40, r: 3, light: true });
    if (rage && e.t % 6 === 0) parts.push({ k: 'smoke', x: e.x + rnd(80, 160), y: e.y - rnd(80, 100), vx: rnd(-0.2, 0.3), vy: rnd(-0.9, -0.4), t: 0, life: 70, r: rnd(4, 7) });
    // running into it hurts
    if (!P.dead && overlap(playerBox(), { x0: e.x + 14, x1: e.x + 190, y0: e.y - 60, y1: e.y })) killPlayer();
  }
}
function killTank(e) { e.dying = 1; addScore(10000, e.x + 100, e.y - 120); hitstop = 8; stopMusic(); }
function drawTank(e) {
  const fire = e.st === 'cannon' && e.ct >= 24 && e.ct < 32;
  const i = e.dying ? 2 : fire ? 1 : (e.hp < e.max * 0.4 ? 2 : 0);
  const f = S.tank.f[i];
  // tank faces left; anchor on the rear of its tracks so the hull doesn't jump between frames
  const rearX = e.x + 200 + (e.recoil > 0 ? 3 : 0), bob = (e.anim >> 3) % 2;
  const w = e.flash > 0 && e.flash % 2 === 0;
  spr('tank', i, rearX, e.y + (e.st === 'enter' || e.st === 'fight' ? bob * 0 : 0), false, { anchor: 'rear', white: w });
  if (e.dying > 120) { ctx.globalAlpha = 0.35; spr('tank', 2, rearX, e.y, false, { anchor: 'rear', white: false }); ctx.globalAlpha = 1; }
  void f;
}

// ---------- hostages & items
const ITEM = { heavy: 0, bombs: 1, flag: 3, medal: 4, bread: 5 };
function updateHostage(h) {
  h.t++;
  if (h.st === 'tied') {
    const box = { x0: h.x - 14, x1: h.x + 14, y0: h.y - 40, y1: h.y };
    if (!P.dead && overlap(playerBox(), box)) freeHostage(h);
  } else if (h.st === 'freed') { if (h.t > 30) { h.st = 'salute'; h.t = 0; } }
  else if (h.st === 'salute') { if (h.t === 20) { ents.push({ k: 'item', type: h.drop, x: h.x + 14, y: h.y - 20, vy: -3, t: 0 }); } if (h.t > 50) { h.st = 'run'; h.t = 0; } }
  else if (h.st === 'run') { h.x -= 2.2; if (h.x < cam.x - 40) h.dead = true; }
}
function freeHostage(h) { if (h.st !== 'tied') return; h.st = 'freed'; h.t = 0; rescued++; sfx.free(); addScore(200, h.x, h.y - 50); popup(h.x, h.y - 62, 'MERCI!', '#9fd8ff'); }
function drawHostage(h) {
  const i = { tied: 0, freed: 1, salute: 2, run: 3 }[h.st];
  const dy = h.st === 'run' ? -Math.abs(Math.sin(h.t * 0.4)) * 3 : h.st === 'freed' ? -Math.max(0, Math.sin(h.t / 30 * Math.PI)) * 10 : 0;
  spr('hostage', i, h.x, h.y, h.st === 'run', { dy });
  if (h.st === 'tied' && (frame >> 4) % 2) drawText(ctx, '!', Math.round(h.x - cam.x - 2), Math.round(h.y - cam.y - 52), '#ffe27a');
}
function updateItem(it) {
  it.t++; it.vy = (it.vy || 0) + GRAV; it.y += it.vy; const gy = propTop(it.x); if (it.y > gy) { it.y = gy; it.vy = 0; }
  if (!P.dead && overlap(playerBox(), { x0: it.x - 12, x1: it.x + 12, y0: it.y - 24, y1: it.y })) {
    it.dead = true; sfx.pickup();
    if (it.type === 'heavy') { P.heavy = 200; banner = { text: 'MITRAILLEUSE!', t: 0, small: true }; }
    if (it.type === 'bombs') { P.bombs += 10; popup(it.x, it.y - 30, 'GRENADES +10', '#9fe29a'); }
    if (it.type === 'medal') { addScore(1000, it.x, it.y - 30); sfx.coin(); }
    if (it.type === 'bread') { addScore(500, it.x, it.y - 30); }
  }
  if (it.t > 900) it.dead = true;
}
function updateGrenade(g) {
  g.t++; g.vy += GRAV; g.x += g.vx; g.y += g.vy;
  const gy = propTop(g.x);
  if (g.y >= gy && g.vy > 0) {
    g.y = gy;
    if (g.bounces++ < 1) { g.vy = -g.vy * 0.4; g.vx *= 0.6; sfx.clank(); } else g.fuse = true;
  }
  let hit = g.fuse;
  const gb = { x0: g.x - 4, x1: g.x + 4, y0: g.y - 4, y1: g.y + 4 };
  if (g.mine) { for (const e of ents) if (e.enemy && !e.dying && !(e.delay > 0) && overlap(gb, enemyBox(e))) hit = true; }
  else if (!P.dead && overlap(gb, playerBox())) hit = true;
  if (hit) {
    g.dead = true; boom(g.x, g.y, 1);
    const R = 38;
    if (g.mine) {
      for (const e of ents) if (e.enemy && !e.dying) { const b = enemyBox(e); const cx = Math.max(b.x0, Math.min(g.x, b.x1)), cy = Math.max(b.y0, Math.min(g.y - 10, b.y1)); if (Math.hypot(cx - g.x, cy - g.y + 10) < R) damage(e, e.boss ? 14 : 10, Math.sign(e.x - g.x) || 1, 'boom'); }
      for (const h of ents) if (h.k === 'hostage' && Math.abs(h.x - g.x) < R) freeHostage(h);
    } else if (!P.dead && Math.abs(P.x - g.x) < R - 8 && Math.abs(P.y - g.y) < 40) killPlayer();
  }
}
function drawGrenade(g) {
  const f = S.items.f[2];
  ctx.save(); ctx.translate(Math.round(g.x - cam.x), Math.round(g.y - cam.y - 6));
  ctx.rotate(Math.round(g.t * (g.vx > 0 ? 0.35 : -0.35) / (Math.PI / 4)) * (Math.PI / 4));
  ctx.drawImage(S.items.img, f.x, f.y, f.w, f.h, -6, -6, 12, 12); ctx.restore();
}

// ---------- bullets
function updateBullets() {
  for (const b of bullets) {
    b.life--; if (b.shell) b.vy += GRAV;
    b.x += b.vx; b.y += b.vy;
    if (b.life <= 0 || b.x < cam.x - 20 || b.x > cam.x + W + 20 || b.y < -20) { b.dead = true; continue; }
    if (b.shell) { if (b.y >= GROUND - 4) { b.dead = true; boom(b.x, GROUND - 4, 1.4); if (!P.dead && Math.abs(P.x - b.x) < 30) killPlayer(); } else if (!P.dead && overlap({ x0: b.x - 6, x1: b.x + 6, y0: b.y - 6, y1: b.y + 6 }, playerBox())) { b.dead = true; boom(b.x, b.y, 1.4); killPlayer(); } continue; }
    const bb = { x0: b.x - 3, x1: b.x + 3, y0: b.y - 2, y1: b.y + 2 };
    if (b.mine) {
      for (const e of ents) {
        if (e.enemy && !e.dying && !(e.delay > 0) && overlap(bb, enemyBox(e))) { b.dead = true; damage(e, 1, Math.sign(b.vx) || P.face, 'gun'); impact(b.x, b.y); sparks(b.x, b.y, 2, e.boss || e.mgnest ? '#ffffff' : '#ffd27a'); if (e.boss || e.mgnest) sfx.clank(); else sfx.hit(); break; }
        if (e.k === 'hostage' && e.st === 'tied' && overlap(bb, { x0: e.x - 12, x1: e.x + 12, y0: e.y - 36, y1: e.y })) { b.dead = true; freeHostage(e); break; }
      }
      if (!b.dead && b.y > GROUND) { b.dead = true; impact(b.x, GROUND); }
    } else {
      if (!P.dead && overlap(bb, playerBox())) { b.dead = true; killPlayer(); }
      if (b.y > GROUND) b.dead = true;
    }
  }
  bullets = bullets.filter(b => !b.dead);
}
function drawBullets() {
  for (const b of bullets) {
    const x = Math.round(b.x - cam.x), y = Math.round(b.y - cam.y);
    if (b.shell) { ctx.fillStyle = '#2a2420'; ctx.fillRect(x - 4, y - 3, 8, 6); ctx.fillStyle = '#6a5a48'; ctx.fillRect(x - 3, y - 2, 3, 2); ctx.fillStyle = '#ffb040'; ctx.fillRect(x + 3, y - 1, 2, 2); continue; }
    if (b.mine) {
      if (b.vx) { ctx.fillStyle = b.heavy ? '#ff9a3a' : '#fff2a0'; ctx.fillRect(x - (b.vx > 0 ? 6 : 0), y - 1, 7, b.heavy ? 3 : 2); ctx.fillStyle = '#fff'; ctx.fillRect(x + (b.vx > 0 ? -1 : 0), y - 1, 2, 2); }
      else { ctx.fillStyle = b.heavy ? '#ff9a3a' : '#fff2a0'; ctx.fillRect(x - 1, y - (b.vy < 0 ? 0 : 6), b.heavy ? 3 : 2, 7); }
    } else {
      ctx.fillStyle = '#ff5030'; ctx.fillRect(x - 2, y - 2, 4, 4); ctx.fillStyle = '#ffe080'; ctx.fillRect(x - 1, y - 1, 2, 2);
    }
  }
}

// ---------- particles
function updateParts() {
  for (const p of parts) {
    p.t++;
    if (p.k === 'boom') { if (p.t >= 8 * 3) p.dead = true; continue; }
    if (p.k === 'muzzle') { if (p.t >= p.life) p.dead = true; continue; }
    if (p.t < 0) continue;
    if (p.k === 'flash') { if (p.t > 3) p.dead = true; continue; }
    if (p.k === 'muzzle') { if (p.t >= p.life) p.dead = true; continue; }
    p.x += p.vx || 0; p.y += p.vy || 0;
    if (p.k === 'debris' || p.k === 'spark' || p.k === 'shell') { p.vy += GRAV * 0.8; if (p.y > GROUND + 2 && p.vy > 0) { p.y = GROUND + 2; p.vy *= -0.35; p.vx *= 0.6; } }
    if (p.t > p.life) p.dead = true;
  }
  parts = parts.filter(p => !p.dead);
}
function drawParts(front) {
  for (const p of parts) {
    const x = Math.round(p.x - cam.x), y = Math.round(p.y - cam.y);
    if (p.k === 'smoke' && !front && p.t >= 0) {
      const sh = S.smoke, i = Math.min(3, Math.floor(p.t / p.life * 4)), f = sh.f[i], sc = p.sc || (p.r ? p.r / 6 : 1);
      ctx.globalAlpha = p.light ? 0.45 : Math.min(1, 1.6 * (1 - p.t / p.life));
      ctx.drawImage(sh.img, f.x, f.y, f.w, f.h, Math.round(x - f.w * sc / 2), Math.round(y - f.h * sc / 2), Math.round(f.w * sc), Math.round(f.h * sc)); ctx.globalAlpha = 1;
    }
    if (!front) continue;
    if (p.k === 'boom') { const i = Math.min(7, Math.floor(p.t / 3)); const f = S.boom2.f[i]; const sc = Math.round(p.big * 4) / 4; ctx.drawImage(S.boom2.img, f.x, f.y, f.w, f.h, Math.round(x - f.w * sc / 2), Math.round(y + 6 - f.h * sc), Math.round(f.w * sc), Math.round(f.h * sc)); }
    else if (p.k === 'muzzle') {
      const sh = S.muzzle, f = sh.f[Math.min(3, Math.floor(p.t * 4 / p.life))], sc = p.big ? 1.5 : 1;
      ctx.save(); ctx.translate(x, y); ctx.rotate({ r: 0, l: Math.PI, up: -Math.PI / 2, down: Math.PI / 2 }[p.dir]); if (p.dir === 'l') ctx.scale(1, -1);
      ctx.drawImage(sh.img, f.x, f.y, f.w, f.h, -2, Math.round(-f.h * sc / 2), Math.round(f.w * sc), Math.round(f.h * sc)); ctx.restore();
    }
    else if (p.k === 'impact') { const f = S.impact.f[Math.min(4, p.t >> 1)]; ctx.drawImage(S.impact.img, f.x, f.y, f.w, f.h, x - (f.w >> 1), y - (f.h >> 1), f.w, f.h); }
    else if (p.k === 'flash') {
      ctx.fillStyle = p.t < 2 ? '#fff' : '#ffd040'; const s = p.small ? 2 : p.big ? 5 : 4;
      if (p.dir === 'r' || p.dir === 'l') { const d = p.dir === 'r' ? 1 : -1; ctx.fillRect(x + (d > 0 ? 0 : -s * 3), y - s / 2, s * 3, s); ctx.fillRect(x + d * s, y - s, s, s * 2); }
      else { ctx.fillRect(x - s / 2, y + (p.dir === 'up' ? -s * 3 : 0), s, s * 3); ctx.fillRect(x - s, y - s, s * 2, s); }
    }
    else if (p.k === 'debris') { ctx.fillStyle = p.c; ctx.fillRect(x, y, 2, 2); }
    else if (p.k === 'spark') { ctx.fillStyle = p.c; ctx.fillRect(x, y, 1 + (p.t < 4), 1 + (p.t < 4)); }
    else if (p.k === 'shell') { ctx.fillStyle = '#e8b040'; ctx.fillRect(x, y, 2, 1); }
    else if (p.k === 'dust') {
      const f = S.dust.f[Math.min(4, Math.floor(p.t / 3))], sc = p.sc || 1, w = Math.round(f.w * sc * 0.8), h = Math.round(f.h * sc * 0.8);
      ctx.save(); ctx.translate(x, y); if (p.flip) ctx.scale(-1, 1); ctx.drawImage(S.dust.img, f.x, f.y, f.w, f.h, -(w >> 1), -h, w, h); ctx.restore();
    }
  }
}

// ---------- background & props
// every other tile is mirrored, so neighbouring edges always match even when the art doesn't wrap
function mirrorTile(img, sx, y, k) {
  if (k % 2 === 0) { ctx.drawImage(img, sx, y); return; }
  ctx.save(); ctx.translate(sx + img.width, y); ctx.scale(-1, 1); ctx.drawImage(img, 0, 0); ctx.restore();
}
function tileLayer(img, par, y) {
  const ox = cam.x * par, w = img.width;
  for (let k = Math.floor(ox / w); k * w < ox + W; k++) mirrorTile(img, Math.round(k * w - ox), y, k);
}
function drawBackground() {
  ctx.fillStyle = '#2a1a30'; ctx.fillRect(0, 0, W, H);
  tileLayer(IMG.bg_far, 0.12, -6);
  // mid layer: street front until the Seine, then the quays. Drawn by world-space tile index at parallax 0.55.
  const par = 0.55, ox = cam.x * par, seam = SEINE_X * par;
  for (const [img, a, b] of [[IMG.bg_street, -1e9, seam], [IMG.bg_quai, seam, 1e9]]) {
    const w = img.width;
    ctx.save(); ctx.beginPath(); ctx.rect(Math.round(a - ox), 0, Math.round(b - a), H); ctx.clip();
    const base = a < 0 ? 0 : a;
    for (let k = Math.floor((ox - base) / w); base + k * w < ox + W; k++) { const x = base + k * w; if (x + w > ox) mirrorTile(img, Math.round(x - ox), H - 70 + 8 - img.height, k); }
    ctx.restore();
  }
  // ground strip
  const g = IMG.ground2, gy = H - g.height;
  for (let k = Math.floor(cam.x / g.width); k * g.width < cam.x + W; k++) mirrorTile(g, Math.round(k * g.width - cam.x), gy, k);
}
function drawProps(layer) {
  for (const p of props) {
    if (p.x + p.w < cam.x - 10 || p.x - p.w > cam.x + W + 10) continue;
    const back = p.n === 'lamp' || p.n === 'column' || p.n === 'metro' || p.n === 'stall';
    if ((layer === 'back') !== back) continue;
    spr('props', p.fi, p.x, back ? H - 70 + 17 : GROUND + 2, false, { anchor: 'foot' }); // decor stands on the sidewalk, cover on the road
  }
}

// ---------- HUD
function drawHUD() {
  drawText(ctx, '1UP', 8, 6, '#ffe27a'); drawText(ctx, String(score).padStart(7, '0'), 30, 6, '#fff');
  drawText(ctx, 'HI ' + String(Math.max(hiscore, score)).padStart(7, '0'), W / 2 - 40, 6, '#c8c8d8');
  // arms / bombs panel
  ctx.fillStyle = 'rgba(20,14,24,0.7)'; ctx.fillRect(8, 17, 112, 13); ctx.fillStyle = '#ffe27a'; ctx.fillRect(8, 17, 112, 1); ctx.fillRect(8, 29, 112, 1);
  drawText(ctx, 'ARMS', 11, 20, '#ffcf5c'); drawText(ctx, P.heavy > 0 ? String(P.heavy) : '*', 40, 20, P.heavy > 0 ? '#ff9a3a' : '#fff');
  drawText(ctx, 'BOMB', 66, 20, '#ffcf5c'); drawText(ctx, String(P.bombs), 95, 20, '#fff');
  // lives: little berets
  for (let i = 0; i < Math.max(0, P.lives); i++) { const x = W - 16 - i * 13, y = 8; ctx.fillStyle = '#1a1020'; ctx.fillRect(x - 1, y + 1, 12, 6); ctx.fillStyle = '#2c2c34'; ctx.fillRect(x, y + 2, 10, 4); ctx.fillRect(x + 2, y + 1, 6, 1); ctx.fillStyle = '#c03028'; ctx.fillRect(x + 1, y + 6, 8, 2); }
  drawText(ctx, 'OTAGES ' + rescued, W - 70, 20, '#9fd8ff');
  if (boss && !boss.dying && boss.st !== 'enter') {
    const bw = 160, x = W / 2 - bw / 2, y = H - 14; ctx.fillStyle = '#1a1020'; ctx.fillRect(x - 2, y - 2, bw + 4, 8);
    ctx.fillStyle = '#5a2020'; ctx.fillRect(x, y, bw, 4); ctx.fillStyle = '#ff5030'; ctx.fillRect(x, y, Math.round(bw * boss.hp / boss.max), 4);
    drawText(ctx, 'CHAR', x - 30, y - 2, '#ffcf5c');
  }
  if (banner) {
    banner.t++;
    const b = banner, show = b.win ? Infinity : b.small ? 70 : 160;
    if (b.t > show) banner = null;
    else {
      const n = Math.min(b.text.length, Math.floor(b.t / 3));
      const txt = b.text.slice(0, n), sc = b.small ? 2 : 3, y = b.small ? 58 : 70;
      if (!b.warn || (b.t >> 3) % 2) drawTextC(ctx, txt, W / 2, y, b.warn ? '#ff5030' : b.win ? '#ffffff' : '#ffcf5c', sc, '#1a1020');
      if (b.sub && b.t > b.text.length * 3 + 10) drawTextC(ctx, b.sub, W / 2, y + 26, '#ffffff', 1);
    }
  }
  for (const p of popups) { drawTextC(ctx, p.text, Math.round(p.x - cam.x), Math.round(p.y - cam.y - p.t * 0.4), p.c, 1); }
}

// ---------- screens
let titleT = 0;
function drawTitle() {
  titleT++;
  cam = cam || { x: 0, y: 0 }; const cx = cam.x; cam.x = titleT * 0.6; drawBackground(); cam.x = cx;
  ctx.fillStyle = 'rgba(16,10,20,0.45)'; ctx.fillRect(0, 0, W, H);
  // tricolour bar
  const bx = W / 2 - 120; ctx.fillStyle = '#1f3c9a'; ctx.fillRect(bx, 40, 80, 4); ctx.fillStyle = '#f4f0e8'; ctx.fillRect(bx + 80, 40, 80, 4); ctx.fillStyle = '#d02a2a'; ctx.fillRect(bx + 160, 40, 80, 4);
  drawTextC(ctx, 'LIBERATION', W / 2, 52, '#ffcf5c', 5, '#1a1020');
  drawTextC(ctx, 'PARIS 1944', W / 2, 94, '#ffffff', 2, '#1a1020');
  ctx.fillStyle = '#1f3c9a'; ctx.fillRect(bx, 114, 80, 4); ctx.fillStyle = '#f4f0e8'; ctx.fillRect(bx + 80, 114, 80, 4); ctx.fillStyle = '#d02a2a'; ctx.fillRect(bx + 160, 114, 80, 4);
  const sh = S.hero_run, i = Math.floor(titleT / 5) % 6, f = sh.f[i];
  ctx.drawImage(sh.img, f.x, f.y, f.w, f.h, Math.round(W / 2 - f.ax), Math.round(GROUND - f.ay), f.w, f.h);
  if ((titleT >> 5) % 2 === 0) drawTextC(ctx, 'PRESS ENTER', W / 2, 140, '#ffffff', 2);
  drawTextC(ctx, 'ARROWS MOVE   Z FIRE   X JUMP   C GRENADE', W / 2, 172, '#e8e0d0', 1);
  drawTextC(ctx, 'UP AIMS HIGH   DOWN CROUCH   FIRE UP CLOSE: BAGUETTE', W / 2, 184, '#e8e0d0', 1);
  drawTextC(ctx, 'FREE THE HOSTAGES - CRUSH THE CHAR AT THE SEINE', W / 2, 196, '#9fd8ff', 1);
  drawText(ctx, 'HI ' + String(hiscore).padStart(7, '0'), 8, 6, '#c8c8d8');
}

// ---------- main loop
let mode = 'title', paused = false;
function update() {
  pollPad();
  if (pressed.mute) toggleMute();
  if (mode === 'title') { if (pressed.start || pressed.fire || pressed.jump) { initAudio(); mode = 'game'; reset(true); } return; }
  if (pressed.pause && state === 'play') paused = !paused;
  if (paused) return;
  if (hitstop > 0) { hitstop--; return; }
  frame++;
  if (state === 'over') { P.overT++; if (P.overT > 60 && (pressed.start || pressed.fire)) { if (score > hiscore) { hiscore = score; localStorage.setItem('liberation.hi', hiscore); } reset(true); } return; }
  if (state === 'win') { P.winT++; if (P.winT === 1 && score > hiscore) { hiscore = score; localStorage.setItem('liberation.hi', hiscore); } if (P.winT > 300 && (pressed.start || pressed.fire)) { mode = 'title'; titleT = 0; stopMusic(); } }

  // camera: forward only, locked for the boss
  if (state === 'play' && !P.dead) {
    const target = Math.min(LEVEL_END - W, P.x - 190);
    if (target > cam.x) cam.x = Math.min(target, cam.x + 2.2);
  }
  if (cam.x >= BOSS_X && lockX == null) { lockX = BOSS_X; cam.x = BOSS_X; }
  if (lockX != null) cam.x = lockX;
  while (spawns.length && spawns[0].at <= cam.x) spawn(spawns.shift());
  // the river banner
  if (cam.x > SEINE_X - 200 && !updateHUDOnce.seine) { updateHUDOnce.seine = true; banner = { text: 'LA SEINE', sub: 'LES QUAIS', t: 0, small: true }; }

  updatePlayer();
  for (const e of ents) {
    if (e.k === 'tank') updateTank(e);
    else if (e.enemy) updateEnemy(e);
    else if (e.k === 'hostage') updateHostage(e);
    else if (e.k === 'item') updateItem(e);
    else if (e.k === 'grenade') updateGrenade(e);
    if (!e.boss && e.x < cam.x - 120) e.dead = true;
  }
  ents = ents.filter(e => !e.dead);
  updateBullets(); updateParts();
  for (const p of popups) p.t++; popups = popups.filter(p => p.t < 50);
  if (quake > 0) quake--;
  cam.y = quake > 0 ? ((quake >> 1) % 2 ? 2 : -1) : 0; // fixed vertical jolt, no random shake
}
const updateHUDOnce = {};
function render() {
  if (mode === 'title') { drawTitle(); return; }
  drawBackground();
  drawProps('back');
  drawParts(false);
  drawShadows();
  for (const e of ents) if (e.mgnest) drawEnemy(e);
  for (const e of ents) if (e.k === 'tank') drawTank(e);
  for (const e of ents) if (e.k === 'hostage') drawHostage(e);
  drawProps('front');
  for (const e of ents) if (e.enemy && !e.mgnest && !e.boss) drawEnemy(e);
  for (const e of ents) if (e.k === 'item') { const f = S.items.f[ITEM[e.type]]; spr('items', ITEM[e.type], e.x, e.y, false, { dy: Math.round(Math.sin(e.t * 0.12) * 1.5) - 1 }); void f; }
  drawPlayer();
  for (const e of ents) if (e.k === 'grenade') drawGrenade(e);
  drawBullets(); drawParts(true);
  if (state === 'win' && P.winT > 60) {
    // the flag goes up where the tank fell
    const fx = BOSS_X + W / 2 + 60, rise = Math.min(1, (P.winT - 60) / 90);
    spr('items', 3, fx, GROUND - 40 * rise + 10, false);
  }
  drawHUD();
  if (state === 'over') {
    ctx.fillStyle = 'rgba(10,6,14,0.6)'; ctx.fillRect(0, 0, W, H);
    drawTextC(ctx, 'GAME OVER', W / 2, 100, '#ff5030', 4); if (P.overT > 60 && (P.overT >> 5) % 2 === 0) drawTextC(ctx, 'PRESS ENTER', W / 2, 150, '#fff', 1);
  }
  if (state === 'win' && P.winT > 200) {
    drawTextC(ctx, 'SCORE ' + score + '   OTAGES ' + rescued + '   ENNEMIS ' + kills, W / 2, 128, '#ffe27a', 1);
    if (P.winT > 300 && (P.winT >> 5) % 2 === 0) drawTextC(ctx, 'PRESS ENTER', W / 2, 146, '#fff', 1);
  }
  if (paused) { drawTextC(ctx, 'PAUSE', W / 2, 120, '#fff', 3); }
}

let last = 0, acc = 0;
function loop(t) {
  acc += Math.min(100, t - last); last = t;
  while (acc >= 1000 / 60) { update(); for (const k in pressed) pressed[k] = false; acc -= 1000 / 60; }
  render();
  requestAnimationFrame(loop);
}
// test hooks for automated checks
window.__lib = { get P() { return P; }, get ents() { return ents; }, get cam() { return cam; }, get state() { return state; }, get mode() { return mode; }, keys, pressed,
  warp(x) { cam.x = x; P.x = x + 80; }, start() { initAudio(); mode = 'game'; reset(true); }, god() { P.god = true; P.inv = 0; } };

load().then(() => { cam = { x: 0, y: 0 }; requestAnimationFrame(t => { last = t; loop(t); }); })
  .catch(err => { ctx.fillStyle = '#fff'; ctx.fillText('Failed to load: ' + err, 10, 20); });
void textWidth;
