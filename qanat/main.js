// Qanat: a small top-down adventure in the desert of Hiraeth.
import { ROOMS, NPCS, FOES, TALK, SIGNS, DOORS, TILE, COLS, ROWS, WALK } from './world.js?v=1';
import { MAPS } from './maps.js?v=1';
import { drawText, drawTextC, textW, wrap } from './font.js?v=1';
import { init as audioInit, sfx, music, tick as musicTick, toggleMute } from './audio.js?v=1';

const W = 512, PH = 384, HUD = 48, H = PH + HUD;
const cv = document.getElementById('game'), ctx = cv.getContext('2d');
cv.width = W; cv.height = H; ctx.imageSmoothingEnabled = false;
const Q = new URLSearchParams(location.search);

// ------------------------------------------------------------------ assets
const SHEETS = ['hero', 'hero_acts', 'npcs', 'foes', 'boss', 'props'];
const A = {}, IMG = {};
const AX = { hero_acts: { 0: 24, 1: 14, 2: 26, 3: 17, 4: 20, 6: 13, 7: 20 }, hero: { 7: 24 }, boss: { 1: 61, 3: 57 } };
function load(src) { return new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; }); }
async function loadAll() {
  for (const s of SHEETS) {
    IMG[s] = await load(`assets/${s}.png?v=1`);
    A[s] = (await (await fetch(`assets/${s}.json?v=1`)).json()).frames;
    for (const [k, v] of Object.entries(AX[s] || {})) A[s][k].ax = v;
  }
  for (const id of [...Object.keys(ROOMS), 'o:1,0_lit', 'c:1,1_wet']) IMG['room:' + id] = await load(`assets/rooms/${id.replace(/[:,]/g, '_')}.png?v=1`);
}
function spr(sheet, i, x, y, flip = false) {
  const f = A[sheet][i]; if (!f) return;
  x = Math.round(x); y = Math.round(y);
  if (flip) { ctx.save(); ctx.translate(x, 0); ctx.scale(-1, 1); ctx.drawImage(IMG[sheet], f.x, f.y, f.w, f.h, -(f.w - f.ax), y - f.ay, f.w, f.h); ctx.restore(); }
  else ctx.drawImage(IMG[sheet], f.x, f.y, f.w, f.h, x - f.ax, y - f.ay, f.w, f.h);
}
function sprC(sheet, i, cx, cy) { const f = A[sheet][i]; ctx.drawImage(IMG[sheet], f.x, f.y, f.w, f.h, Math.round(cx - f.w / 2), Math.round(cy - f.h / 2), f.w, f.h); }
function shadow(x, y, rx, ry = rx * 0.4) { // a crisp pixel ellipse
  ctx.fillStyle = 'rgba(70,30,60,0.32)'; x = Math.round(x); y = Math.round(y);
  for (let j = -ry; j <= ry; j++) { const w = Math.round(rx * Math.sqrt(1 - (j / (ry + 0.5)) ** 2)); ctx.fillRect(x - w, y + Math.round(j), w * 2, 1); }
}

// ------------------------------------------------------------------ input
const keys = {}, pressed = {};
const KMAP = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  KeyZ: 'a', KeyJ: 'a', Space: 'a', KeyX: 'b', KeyK: 'b', Enter: 'start', KeyM: 'mute' };
addEventListener('keydown', e => { const k = KMAP[e.code]; if (!k) return; e.preventDefault(); audioInit(); if (!keys[k]) pressed[k] = true; keys[k] = true; });
addEventListener('keyup', e => { const k = KMAP[e.code]; if (k) keys[k] = false; });
let padPrev = {};
function pollPad() {
  const p = navigator.getGamepads?.()[0]; if (!p) return;
  const st = { up: p.axes[1] < -0.5 || p.buttons[12]?.pressed, down: p.axes[1] > 0.5 || p.buttons[13]?.pressed, left: p.axes[0] < -0.5 || p.buttons[14]?.pressed,
    right: p.axes[0] > 0.5 || p.buttons[15]?.pressed, a: p.buttons[0]?.pressed, b: p.buttons[2]?.pressed || p.buttons[1]?.pressed, start: p.buttons[9]?.pressed };
  for (const k in st) { if (st[k] && !padPrev[k]) { pressed[k] = true; audioInit(); } if (st[k] !== padPrev[k]) keys[k] = st[k]; }
  padPrev = st;
}
// touch: a d-pad on the left half, A/B on the right
const touches = new Map();
function touchKeys() {
  const r = cv.getBoundingClientRect(), st = {};
  for (const t of touches.values()) {
    const x = (t.x - r.left) / r.width, y = (t.y - r.top) / r.height;
    if (x < 0.5) { const dx = x - t.ox, dy = y - t.oy; if (Math.hypot(dx, dy) > 0.03) st[Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up')] = true; }
    else st[x > 0.78 ? 'a' : 'b'] = true;
  }
  return st;
}
let tPrev = {};
for (const ev of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) cv.addEventListener(ev, e => {
  e.preventDefault(); audioInit(); const r = cv.getBoundingClientRect();
  for (const t of e.changedTouches) {
    if (ev === 'touchend' || ev === 'touchcancel') touches.delete(t.identifier);
    else { const o = touches.get(t.identifier); touches.set(t.identifier, { x: t.clientX, y: t.clientY, ox: o ? o.ox : (t.clientX - r.left) / r.width, oy: o ? o.oy : (t.clientY - r.top) / r.height }); }
  }
  const st = touchKeys(); for (const k of ['up', 'down', 'left', 'right', 'a', 'b']) { if (st[k] && !tPrev[k]) pressed[k] = true; keys[k] = !!st[k] || keys[k] && !tPrev[k]; if (!st[k] && tPrev[k]) keys[k] = false; }
  tPrev = st;
}, { passive: false });

// ------------------------------------------------------------------ state
const SAVE = 'qanat.save.v1';
let F = {};                       // story flags
const P = { x: 0, y: 0, dir: 'down', hp: 6, maxhp: 6, walkT: 0, act: null, actT: 0, inv: 0, kbx: 0, kby: 0, magic: 0, lastUse: 0, hold: null };
let room = null, map = null, ents = [], parts = [], shots = [], orbs = [];
let mode = 'title', T = 0, hitstop = 0, quake = 0, fade = 0, fadeTo = 0, banner = null, scene = null, waitT = 0, dialog = null;
let scroll = null, entryPos = null, endT = 0, startTime = 0, deaths = 0;

const DIRV = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const AREA_NAME = { desert: 'The desert', city: 'Qanat', cave: 'Inside the giant', hearth: "The Givers' Hearth" };
const MUSIC = { desert: 'desert', city: 'desert', cave: 'cave', hearth: 'cave' };

function rid(p, x, y) { return `${p}:${x},${y}`; }
function parse(id) { const [p, xy] = id.split(':'); const [x, y] = xy.split(',').map(Number); return { p, x, y }; }

// ------------------------------------------------------------------ the map
function tileAt(tx, ty) { return map[ty]?.[tx]; }
function solidTile(tx, ty) {
  if (tx < 0 || ty < 0 || tx >= COLS || ty >= ROWS) {
    const { p, x, y } = parse(room);
    const n = rid(p, x + (tx < 0 ? -1 : tx >= COLS ? 1 : 0), y + (ty < 0 ? -1 : ty >= ROWS ? 1 : 0));
    if (MAPS[n]) return false;
    return !(DOORS[room] || []).some(d => d.y === ROWS - 1 && ty >= ROWS && tx >= d.x && tx < d.x + d.w);
  }
  const c = tileAt(tx, ty);
  if (WALK.has(c)) return c === 'd' ? !F.hearthOpen : false;
  if (c === 'g') return !F.shortcut;
  if (c === 'G') return !F.grille;
  if (room === 'h:0,0' && ty === ROWS - 1 && tx >= 7 && tx <= 8 && bossAlive()) return true;
  return true;
}
function boxFree(x0, y0, x1, y1, self) {
  for (let ty = Math.floor(y0 / TILE); ty <= Math.floor((y1 - 0.01) / TILE); ty++)
    for (let tx = Math.floor(x0 / TILE); tx <= Math.floor((x1 - 0.01) / TILE); tx++) if (solidTile(tx, ty)) return false;
  for (const e of ents) if (e.solid && e !== self && !e.dead) { const b = e.solid; if (x1 > e.x + b[0] && x0 < e.x + b[2] && y1 > e.y + b[1] && y0 < e.y + b[3]) return false; }
  return true;
}
const PB = [-8, -10, 8, 0]; // the hero's feet box
function free(o, x, y, b = PB) { return boxFree(x + b[0], y + b[1], x + b[2], y + b[3], o); }
function moveBody(o, dx, dy, b = PB, nudge = false) {
  let hit = false;
  if (dx) { const s = Math.sign(dx); for (let i = 0; i < Math.abs(dx); i += 1) { const st = Math.min(1, Math.abs(dx) - i) * s; if (free(o, o.x + st, o.y, b)) o.x += st; else { hit = true; if (nudge && !dy) slide(o, st, 0, b); break; } } }
  if (dy) { const s = Math.sign(dy); for (let i = 0; i < Math.abs(dy); i += 1) { const st = Math.min(1, Math.abs(dy) - i) * s; if (free(o, o.x, o.y + st, b)) o.y += st; else { hit = true; if (nudge && !dx) slide(o, 0, st, b); break; } } }
  return hit;
}
function slide(o, sx, sy, b) { // round corners, the way the classics do
  for (let k = 1; k <= 12; k++) for (const s of [1, -1]) {
    if (sx && free(o, o.x, o.y + k * s, b) && free(o, o.x + sx, o.y + k * s, b)) { o.y += s; return; }
    if (sy && free(o, o.x + k * s, o.y, b) && free(o, o.x + k * s, o.y + sy, b)) { o.x += s; return; }
  }
}

// ------------------------------------------------------------------ entities
function foe(kind, tx, ty) {
  const e = { type: 'foe', kind, x: tx * TILE + 16, y: ty * TILE + 24, t: Math.random() * 60 | 0, st: 'walk', dir: 'down', vx: 0, vy: 0, flash: 0, stun: 0, kb: 0 };
  if (kind === 'skitter') Object.assign(e, { hp: 2, body: [-14, -22, 14, 0], foot: [-10, -8, 10, 0] });
  if (kind === 'moth') Object.assign(e, { hp: 1, body: [-12, -34, 12, -12], foot: [-6, -6, 6, 0], z: 14, fly: true });
  if (kind === 'warden') Object.assign(e, { hp: 3, body: [-15, -30, 15, 0], foot: [-12, -8, 12, 0] });
  if (kind === 'boss') Object.assign(e, { hp: 6, body: [-46, -100, 46, -10], foot: [-40, -18, 40, 0], st: 'wake', t: 0, solid: [-40, -24, 40, 0] });
  return e;
}
function bossAlive() { return ents.some(e => e.kind === 'boss' && !e.dead); }
function prop(id, i, tx, ty, extra = {}) { return { type: 'prop', id, i, x: tx * TILE, y: ty * TILE, ...extra }; }

function enterRoom(id, x, y, dir) {
  room = id; map = MAPS[id].slice(); ents = []; shots = []; orbs = []; parts = [];
  P.x = x; P.y = y; if (dir) P.dir = dir; entryPos = { id, x, y, dir: P.dir };
  for (const n of NPCS[id] || []) ents.push({ type: 'npc', ...n, x: n.x * TILE, y: n.y * TILE, solid: [-10, -10, 10, 2], hop: 0, ph: Math.random() * 90 | 0 });
  if (id === 'o:1,2' && F.treeLit) for (const [nid, fr, tx, ty] of [['nour', 0, 7.2, 8.6], ['ama', 1, 8.4, 8.8], ['hessa', 3, 9.6, 8.6]]) ents.push({ type: 'npc', id: nid + 'Ship', frame: fr, x: tx * TILE, y: ty * TILE, solid: [-10, -10, 10, 2], hop: 0, ph: tx * 9 | 0, name: { nour: 'Nour', ama: 'Ama', hessa: 'Hessa' }[nid] });
  for (const [k, tx, ty] of FOES[id] || []) if (!(k === 'boss' && F.bossDead)) ents.push(foe(k, tx, ty));
  // things
  if (id === 'o:1,0') ents.push(prop('chest', F.battery ? 1 : 0, 11.6, 4.85, { solid: [-13, -14, 13, 0] }));
  if (id === 'o:0,2') ents.push(prop('heartchest', F.heart1 ? 1 : 0, 8.5, 9.7, { solid: [-13, -14, 13, 0] }));
  if (id === 'o:0,0' && !F.drum) ents.push(prop('drum', 9, 7.5, 4.7, { solid: [-12, -12, 12, 0] }));
  if (id === 'c:0,0' && !F.pole) ents.push(prop('pole', 6, 7.5, 2.95));
  if (id === 'c:1,1') {
    ents.push(prop('post', 10, 11.5, 4.85, { solid: [-6, -8, 6, 0] }));
    if (!F.wet) ents.push(prop('rib', 12, 13.05, 4.95, { solid: [-30, -14, 30, 0], heave: 0, shake: 0 }));
    else ents.push(prop('ribdone', 12, 12.6, 2.2));
  }
  if (id === 'h:0,1' && !F.grille) ents.push(prop('ball', 8, 3.5, 3.85, { solid: [-11, -18, 11, 0], vx: 0, wob: 0 }));
  if (id === 'h:0,0' && F.bossDead && !F.spark) ents.push(prop('spark', 7, 8, 3.55));
  if (id === 'o:1,1') { ents.push(prop('fire', 13, 4.5, 4.75)); ents.push(prop('fire', 13, 11.5, 4.75)); }
  const area = ROOMS[id].area;
  music(F.treeLit && (area === 'city' || id === 'o:1,1') ? 'feast' : MUSIC[area]);
  if (!banner || banner.area !== area) banner = { area, t: 150 };
  if (id === 'h:0,0' && !F.bossDead) startScene(bossIntro());
  if (id === 'o:1,0' && F.filled && !F.wellFull) startScene(wellRises());
  save();
}

// ------------------------------------------------------------------ dialogue and scenes
function say(name, lines) { // lines: string or array; returns when closed
  const pages = [];
  for (const l of [].concat(lines)) { const ws = wrap(l, W - 72); for (let i = 0; i < ws.length; i += 3) pages.push(ws.slice(i, i + 3)); }
  dialog = { name, pages, i: 0, ch: 0 };
}
function* talk(name, lines) { say(name, lines); while (dialog) yield 1; }
function* wait(n) { for (let i = 0; i < n; i++) yield 1; }
function startScene(g) { scene = g; }
function* hold(item, i, name, lines) { P.act = 'hold'; P.hold = [item, i]; sfx.item(); yield* wait(20); yield* talk(name, lines); P.act = null; P.hold = null; }

function* intro() {
  fade = 1; fadeTo = 0; yield* wait(50);
  yield* talk('A recording', ['"...We haven\'t heard from you in so long, son."', '"Make us proud. Don\'t come home until you bring back something of value."']);
  yield* talk(null, ['The old recording ends. In the night a singing light passed close to the ship, and drank its power, and you came down in the desert.', 'North of the landing, the dark shape of a great tree stands over a city.']);
  yield* talk(null, ['Arrows to walk, Z to talk and act.']);
}
function* bossIntro() {
  yield* wait(30); quake = 20; sfx.stamp(); yield* wait(30);
  yield* talk(null, ['Something old and enormous unfolds in the middle of the hall. Its one great lens opens, and turns to you.']);
}
function* wellRises() {
  yield* wait(20); sfx.rumble(); quake = 30; yield* wait(40); F.wellFull = true; sfx.splash();
  for (let i = 0; i < 20; i++) parts.push(part(242 + Math.random() * 28, 250, 'water'));
  yield* talk(null, ['Water climbs the roots under the plaza and comes up into the well while you watch. The great tree drinks... and stays cold.']);
}
function* openChest(e) {
  P.dir = 'up'; yield* wait(10); e.i = 1; sfx.open();
  for (let i = 0; i < 24; i++) parts.push(part(e.x + (Math.random() - 0.5) * 20, e.y - 16, 'jade'));
  yield* wait(40); F.battery = true;
  yield* hold('props', 3, null, ["The makers' battery! A turquoise glass cylinder with cream caps, made for a hip. It clicks onto yours.", 'But it is dry glass. Not a drop.']);
  yield* talk('Nour', ['Sixty years I guarded an empty jar.', 'Where the water is, it fills. Find the water first. It rises from beneath the giants.']);
}
function* heave(rib) {
  P.dir = 'right'; P.act = 'swing'; P.actT = 0; sfx.creak(); rib.shake = 14; rib.heave++; quake = 4;
  yield* wait(22);
  if (rib.heave < 3) { yield* talk(null, rib.heave === 1 ? ['You set the pole in the notch under the rib and lean on it. It shifts.'] : ['Again. The rib groans.']); return; }
  sfx.rumble(); quake = 30;
  for (let k = 0; k < 40; k++) { rib.x += 0.2; rib.y -= 1.1; if (k % 4 === 0) parts.push(part(rib.x, rib.y, 'dust')); yield 1; }
  rib.dead = true; ents.push(prop('ribdone', 12, 12.6, 2.2)); F.wet = true; sfx.splash();
  for (let i = 0; i < 40; i++) parts.push(part(13.5 * TILE, 4 * TILE + i * 3, 'water'));
  yield* wait(20);
  yield* talk(null, ['The rib tips out over the rim and rolls clear. Water! It runs down the gutter, and the pool fills with light.']);
}
function* fill() {
  F.filled = true; P.magic = 3; P.dir = 'down';
  for (let i = 0; i < 30; i++) parts.push(part(P.x + (Math.random() - 0.5) * 30, P.y - 10, 'water'));
  yield* hold('props', 2, null, ['You wade into the pool, and the battery fills for the first time: cyan, violet, and the coral of the giant\'s pool.', 'X to throw the fluid. It wakes the things the makers marked.']);
}
function* lightTree() {
  P.dir = 'up'; F.spark = false; F.stoneSet = true;
  yield* talk(null, ['You set the spark-stone in the water. It sinks, glowing...']);
  const path = [[255, 250], [255, 200], [250, 150], [262, 100], [240, 60], [270, 30]];
  for (let s = 0; s < path.length - 1; s++) for (let k = 0; k < 14; k++) {
    const u = k / 14, x = path[s][0] + (path[s + 1][0] - path[s][0]) * u, y = path[s][1] + (path[s + 1][1] - path[s][1]) * u;
    parts.push(part(x, y, 'ember')); parts.push(part(x, y, 'spark')); yield 1;
  }
  sfx.fire(); quake = 24; F.treeLit = true; flash = 30; music('feast');
  yield* wait(50);
  yield* talk('The Speaker', ['It burns! The fire was carried, and the fire was carried home!']);
  yield* talk('Nour', ['You gave us back our light, child, before you saw to your own ship.', 'Qanat pays its debts. Go down to your ship. We will meet you there.']);
}
function* ending() {
  yield* talk('Ama', ['Here. The camps\' share of the drinking.']); pour(8.4);
  yield* talk('Hessa', ['The well\'s first water. Grandmother says it should go to you.']); pour(9.6);
  yield* talk('Nour', ['So Qanat gives your ship its own.', 'Now go, and follow yours.']); pour(7.2);
  sfx.hum(); shipGlow = 1; quake = 20; yield* wait(90);
  yield* talk('The ship', ['Power restored. The trace of the singing light leads on, beyond this world.']);
  fadeTo = 1; yield* wait(70); mode = 'end'; endT = 0; music('feast'); localStorage.removeItem(SAVE);
}
let shipGlow = 0, flash = 0;
function pour(tx) { sfx.splash(); for (let i = 0; i < 30; i++) parts.push(part(tx * TILE, 8 * TILE, 'pour')); }
function part(x, y, kind) {
  const p = { x, y, kind, t: 0, life: 40 + Math.random() * 30, vx: (Math.random() - 0.5) * 1.6, vy: -Math.random() * 1.8 };
  if (kind === 'pour') { p.tx = 4.2 * TILE + Math.random() * 30; p.ty = 5.4 * TILE; p.life = 50; }
  if (kind === 'flame') { p.vx = (Math.random() - 0.5) * 0.6; p.vy = -0.5 - Math.random() * 0.8; p.life = 40 + Math.random() * 40; }
  return p;
}

// ------------------------------------------------------------------ interaction
function front(d = 20) { const [dx, dy] = DIRV[P.dir]; return [P.x + dx * d, P.y - 6 + dy * d]; }
function near(e, d = 26) { const [fx, fy] = front(16); return Math.abs(e.x - fx) < d && Math.abs(e.y - 6 - fy) < d; }
function lineFor(id) {
  for (const [cond, lines, act] of TALK[id] || []) if (!cond || cond(F)) return [lines, act];
  return [['...'], null];
}
function interact() {
  for (const e of ents) {
    if (e.dead || !near(e)) continue;
    if (e.type === 'npc') {
      e.hop = 8;
      if (e.id.endsWith('Ship')) { startScene(ending()); return true; }
      const [lines, act] = lineFor(e.id);
      if (e.id === 'nour' && !F.battery) { startScene((function* () { yield* talk('Nour', lines); })()); return true; }
      startScene((function* () {
        yield* talk(e.name, lines);
        if (act === 'knowHearth') F.knowHearth = true;
        if (act === 'giveDrum' && !F.drumBack) { F.drumBack = true; P.maxhp += 2; P.hp = P.maxhp; yield* hold('props', 5, null, ['A heart container! Your life grows by one heart.']); }
      })());
      return true;
    }
    if (e.id === 'chest' && e.i === 0) { startScene(openChest(e)); return true; }
    if (e.id === 'heartchest' && e.i === 0) { startScene((function* () { e.i = 1; sfx.open(); yield* wait(30); F.heart1 = true; P.maxhp += 2; P.hp = P.maxhp; yield* hold('props', 5, null, ['The makers\' chest opens for one who fell from the sky. Inside: a heart container! Your life grows by one heart.']); })()); return true; }
    if (e.id === 'drum') { startScene((function* () { e.dead = true; F.drum = true; yield* hold('props', 9, null, ['Teo\'s drum! The wind rolled it into the ribcage, like a wheel.']); })()); return true; }
    if (e.id === 'pole') { startScene((function* () { e.dead = true; F.pole = true; yield* hold('props', 6, null, ['The old keepers\' pole: bone, two people long, shod in bronze, the makers\' mark burned into its grip.', 'Z to strike with it.']); })()); return true; }
    if (e.id === 'spark') { startScene((function* () { e.dead = true; F.spark = true; yield* hold('props', 7, null, ['The spark-stone! Warm, light... breathing. It lights your way at your side.', 'Carry it home to the well of Qanat.']); })()); return true; }
    if (e.id === 'post') {
      if (!F.pole) { startScene(talk(null, ['A carved post with a notch worn in its top, beside a giant\'s rib that has fallen across the gutter. The rib is far too heavy for arms.'])); return true; }
      const rib = ents.find(r => r.id === 'rib' && !r.dead); if (rib) { startScene(heave(rib)); return true; }
    }
    if (e.id === 'rib') { startScene(talk(null, [F.pole ? 'The rib blocks the gutter. The notched post beside it might take the pole.' : 'A fallen rib of the giant lies across the dry gutter. Far too heavy for arms.'])); return true; }
    if (e.id === 'ball') { startScene(talk(null, ['A heavy stone ball in a groove. Hands can\'t move it. A shove of something stronger might.'])); return true; }
  }
  // tiles in front
  const [fx, fy] = front(18), c = tileAt(Math.floor(fx / TILE), Math.floor(fy / TILE));
  if (c === 'S') {
    for (const [cond, lines, act] of SIGNS.ship) if (!cond || cond(F)) { startScene(act === 'ending' ? talk(null, ['Nour, Ama and Hessa are waiting beside the ship. Talk to them.']) : talk(null, lines)); return true; }
  }
  if (c === 'W') {
    if (F.spark && !F.treeLit) { startScene(lightTree()); return true; }
    startScene(talk(null, [F.treeLit ? 'The water in the well glows with the fire above it.' : F.wellFull ? 'The well is full of living water.' : 'The well is dry. Far below, nothing glints.'])); return true;
  }
  if (c === 'd' && !F.hearthOpen) { startScene(talk(null, ['A round stone door, carved with three dots over an arc: the makers\' mark. It does not move for hands.'])); return true; }
  if (c === 'g' && !F.shortcut) { startScene(talk(null, ['A round seal of stone set in the bone, marked with three dots over an arc.'])); return true; }
  if (c === 'T') { startScene(talk(null, [F.treeLit ? 'The fire burns cool on the bark. It does not burn you.' : 'The great tree. Its bark is cold and grey. Somewhere high up, a bell rings slowly.'])); return true; }
  return false;
}

// ------------------------------------------------------------------ the hero
function hurt(dmg, sx, sy) {
  if (P.inv > 0 || Q.has('god') || scene || dialog) return;
  P.hp -= dmg; P.inv = 70; sfx.hurt(); hitstop = 3;
  const d = Math.hypot(P.x - sx, P.y - sy) || 1; P.kbx = (P.x - sx) / d * 5; P.kby = (P.y - sy) / d * 5;
  P.act = 'hurt'; P.actT = 0;
  if (P.hp <= 0) startScene(die());
}
function* die() {
  deaths++; fadeTo = 1; yield* wait(50);
  P.hp = P.maxhp; P.act = null; const e = entryPos; enterRoom(e.id, e.x, e.y, e.dir); fadeTo = 0;
  yield* wait(30); yield* talk(null, ['You wake where you came in, sand in your hair.']);
}
function attackBox() {
  const x = P.x, y = P.y;
  return { down: [x - 12, y - 10, x + 12, y + 26], up: [x - 12, y - 78, x + 12, y - 40], left: [x - 44, y - 34, x - 6, y - 8], right: [x + 6, y - 34, x + 44, y - 8] }[P.dir];
}
function updateHero() {
  if (P.inv > 0) P.inv--;
  if (P.act === 'hurt') { P.actT++; moveBody(P, Math.round(P.kbx), Math.round(P.kby)); P.kbx *= 0.8; P.kby *= 0.8; if (P.actT > 12) P.act = null; checkExits(); return; }
  if (P.act === 'hold') return;
  // magic refills: a second after the last use, then the whole bar in three
  if (F.filled && T - P.lastUse > 60) P.magic = Math.min(3, P.magic + 3 / 180);
  if (P.act === 'swing') {
    P.actT++;
    if (P.actT >= 5 && P.actT <= 12) {
      const [x0, y0, x1, y1] = attackBox();
      for (const e of ents) {
        if (e.dead || e.hitT > 0) continue;
        if (e.type === 'foe') { const b = e.body; if (x1 > e.x + b[0] && x0 < e.x + b[2] && y1 > e.y + b[1] - (e.z || 0) && y0 < e.y + b[3] - (e.z || 0)) strike(e); }
        if (e.id === 'ball' && x1 > e.x - 12 && x0 < e.x + 12 && y1 > e.y - 20 && y0 < e.y) { e.wob = 12; e.hitT = 20; sfx.clank(); }
      }
      for (const o of orbs) if (!o.dead && o.x > x0 && o.x < x1 && o.y > y0 - 10 && o.y < y1) { o.dead = true; sfx.clank(); burst(o.x, o.y, 'jade', 8); }
    }
    if (P.actT > 18) P.act = null;
    return;
  }
  if (P.act === 'cast') { P.actT++; if (P.actT === 4) fire(); if (P.actT > 14) P.act = null; return; }
  let dx = 0, dy = 0;
  if (keys.left) dx--; if (keys.right) dx++; if (keys.up) dy--; if (keys.down) dy++;
  if (dx || dy) {
    if (dx && !dy) P.dir = dx < 0 ? 'left' : 'right'; else if (dy && !dx) P.dir = dy < 0 ? 'up' : 'down';
    else if (!((P.dir === 'left' && dx < 0) || (P.dir === 'right' && dx > 0) || (P.dir === 'up' && dy < 0) || (P.dir === 'down' && dy > 0))) P.dir = dy < 0 ? 'up' : 'down';
    const sp = 2.5, n = dx && dy ? 0.7071 : 1;
    P.fx = (P.fx || 0) + dx * sp * n; P.fy = (P.fy || 0) + dy * sp * n;
    const mx = Math.trunc(P.fx), my = Math.trunc(P.fy); P.fx -= mx; P.fy -= my;
    moveBody(P, mx, my, PB, true); P.walkT++;
    if (P.walkT % 16 === 1) parts.push({ ...part(P.x, P.y - 1, 'dust'), life: 14, vy: -0.2 });
  } else P.walkT = 0;
  if (pressed.a) { if (!interact() && F.pole) { P.act = 'swing'; P.actT = 0; sfx.swing(); } }
  else if (pressed.b) {
    if (F.filled && P.magic >= 1) { P.act = 'cast'; P.actT = 0; P.magic -= 1; P.lastUse = T; }
    else if (F.filled) sfx.blip();
  }
  checkExits();
}
function strike(e) {
  e.hitT = 14;
  if (e.kind === 'boss') {
    if (e.st !== 'stun') { sfx.clank(); burst(P.x + DIRV[P.dir][0] * 30, P.y - 30, 'spark', 6); P.kbx = -DIRV[P.dir][0] * 4; P.kby = -DIRV[P.dir][1] * 4; P.act = 'hurt'; P.actT = 6; return; }
    e.hp--; e.flash = 12; hitstop = 5; sfx.hit(); burst(e.x, e.y - 60, 'spark', 10);
    if (e.hp <= 0) { e.st = 'die'; e.t = 0; }
    return;
  }
  e.hp--; e.flash = 10; hitstop = 4; sfx.hit();
  const [dx, dy] = DIRV[P.dir]; e.kb = 8; e.kvx = dx * 5; e.kvy = dy * 5;
  if (e.hp <= 0) kill(e);
}
function kill(e) {
  e.dead = true; sfx.kill(); burst(e.x, e.y - 14, 'dust', 14); burst(e.x, e.y - 14, 'spark', 6);
  if (Math.random() < 0.3) ents.push({ type: 'pickup', id: 'heart', x: e.x, y: e.y, t: 0 });
}
function fire() {
  const [dx, dy] = DIRV[P.dir]; sfx.shoot();
  shots.push({ x: P.x + dx * 18, y: P.y - 22 + dy * 14, vx: dx * 5, vy: dy * 5, t: 0 });
}
function burst(x, y, kind, n) { for (let i = 0; i < n; i++) { const p = part(x, y, kind); p.vx = (Math.random() - 0.5) * 4; p.vy = (Math.random() - 0.5) * 4; p.life = 20 + Math.random() * 15; parts.push(p); } }

const SEALS = { 'c:0,1': [446, 156, 52, 70], 'c:1,1': [18, 156, 50, 90], 'o:2,2': [226, 110, 62, 52] };
function updateShots() {
  for (const s of shots) {
    s.x += s.vx; s.y += s.vy; s.t++;
    if (s.t % 2 === 0) parts.push({ ...part(s.x, s.y, 'fluid'), life: 14, vx: 0, vy: 0 });
    // seals
    const sr = SEALS[room];
    if (sr && s.x > sr[0] && s.x < sr[0] + sr[2] && s.y > sr[1] && s.y < sr[1] + sr[3]) {
      if (room === 'o:2,2' && !F.hearthOpen) { s.dead = true; startScene(openSeal('hearthOpen')); continue; }
      if (room !== 'o:2,2' && !F.shortcut) { s.dead = true; startScene(openSeal('shortcut')); continue; }
    }
    for (const e of ents) {
      if (e.dead) continue;
      if (e.type === 'foe') {
        const b = e.body, z = e.z || 0;
        if (s.x > e.x + b[0] && s.x < e.x + b[2] && s.y > e.y + b[1] - z && s.y < e.y + b[3] - z) {
          s.dead = true; burst(s.x, s.y, 'fluid', 10); sfx.splash();
          if (e.kind === 'boss') { if (e.st === 'lens' && Math.abs(s.x - e.x) < 26) { e.st = 'stun'; e.t = 0; sfx.clank(); quake = 8; } else sfx.clank(); }
          else if (e.kind === 'moth') kill(e);
          else { e.stun = e.kind === 'warden' ? 200 : 150; e.flash = 8; e.hp -= e.kind === 'skitter' ? 1 : 0; if (e.hp <= 0) kill(e); }
          break;
        }
      }
      if (e.id === 'ball' && !e.rolling && Math.abs(s.x - e.x) < 14 && s.y > e.y - 24 && s.y < e.y + 4) {
        s.dead = true; burst(s.x, s.y, 'fluid', 10); sfx.splash();
        if (s.vx > 0) { e.rolling = true; e.solid = null; sfx.rumble(); } else e.wob = 14;
      }
    }
    const tx = Math.floor(s.x / TILE), ty = Math.floor(s.y / TILE);
    if (!s.dead && (s.t > 70 || s.x < 0 || s.y < 0 || s.x > W || s.y > PH || (tileAt(tx, ty) && !WALK.has(tileAt(tx, ty)) && !'~vT'.includes(tileAt(tx, ty)) && solidTile(tx, ty) && s.t > 3))) {
      s.dead = true; burst(s.x, s.y, 'fluid', 8); sfx.splash();
    }
  }
  shots = shots.filter(s => !s.dead);
}
function* openSeal(flag) {
  F[flag] = true; sfx.seal(); quake = 16; flash = 10;
  const sr = SEALS[room]; burst(sr[0] + sr[2] / 2, sr[1] + sr[3] / 2, 'jade', 30);
  yield* wait(30);
  yield* talk(null, [flag === 'hearthOpen' ? 'The fluid runs into the carved mark, and the mark lights. The round door grinds aside into the rock.' : 'The fluid fills the mark on the seal. It glows... and rolls away into the bone. A way back to the jaw.']);
}

// ------------------------------------------------------------------ foes
function updateFoes() {
  for (const e of ents) {
    if (e.type === 'pickup') { e.t++; if (Math.abs(e.x - P.x) < 14 && Math.abs(e.y - P.y) < 16) { e.dead = true; P.hp = Math.min(P.maxhp, P.hp + 2); sfx.heart(); } if (e.t > 600) e.dead = true; continue; }
    if (e.type === 'npc') { if (e.hop > 0) e.hop--; continue; }
    if (e.id === 'ball' && e.rolling) {
      e.vx = Math.min(3, e.vx + 0.1); e.x += e.vx; e.rot = (e.rot || 0) + e.vx;
      if (T % 6 === 0) parts.push(part(e.x - 8, e.y - 2, 'dust'));
      if (e.x >= 12.5 * TILE) { e.dead = true; startScene(ballDrops()); }
      continue;
    }
    if (e.wob > 0) e.wob--;
    if (e.shake > 0) e.shake--;
    if (e.type !== 'foe' || e.dead) continue;
    e.t++; if (e.flash > 0) e.flash--; if (e.hitT > 0) e.hitT--;
    if (e.kind === 'boss') { updateBoss(e); continue; }
    if (e.kb > 0) { e.kb--; moveBody(e, Math.round(e.kvx), Math.round(e.kvy), e.foot); e.kvx *= 0.8; e.kvy *= 0.8; continue; }
    if (e.stun > 0) { e.stun--; continue; }
    const dx = P.x - e.x, dy = P.y - e.y, dist = Math.hypot(dx, dy);
    if (e.kind === 'skitter') {
      if (e.st === 'walk') {
        if (e.t % 50 === 0) { const d = ['up', 'down', 'left', 'right'][Math.random() * 4 | 0]; e.vx = DIRV[d][0] * 0.8; e.vy = DIRV[d][1] * 0.8; }
        if (moveBody(e, e.vx, e.vy, e.foot)) { e.vx = -e.vx; e.vy = -e.vy; }
        if (dist < 170 && (Math.abs(dx) < 12 || Math.abs(dy) < 12) && e.t > 40) { e.st = 'rear'; e.t = 0; e.cvx = Math.abs(dx) < 12 ? 0 : Math.sign(dx) * 4; e.cvy = Math.abs(dx) < 12 ? Math.sign(dy) * 4 : 0; }
      } else if (e.st === 'rear') { if (e.t > 26) { e.st = 'charge'; e.t = 0; } }
      else if (e.st === 'charge') { if (moveBody(e, e.cvx, e.cvy, e.foot) || e.t > 50) { e.st = 'walk'; e.t = 0; e.vx = e.vy = 0; } }
    }
    if (e.kind === 'moth') {
      const a = e.t * 0.05; const tx = P.x + Math.cos(a) * 50, ty = P.y + Math.sin(a * 1.3) * 30;
      e.x += Math.sign(tx - e.x) * 0.7 + Math.cos(e.t * 0.2) * 0.6; e.y += Math.sign(ty - e.y) * 0.5;
      e.x = Math.max(40, Math.min(W - 40, e.x)); e.y = Math.max(60, Math.min(PH - 30, e.y));
    }
    if (e.kind === 'warden') {
      if (e.st === 'walk') {
        if (e.t % 70 === 0) { e.vx = Math.sign(dx) * 0.5 * (Math.random() < 0.7 ? 1 : -1); e.vy = Math.sign(dy) * 0.5 * (Math.random() < 0.7 ? 1 : -1); }
        moveBody(e, e.vx * (e.t % 2), e.vy * (e.t % 2), e.foot);
        if (e.t > 150 && dist < 300) { e.st = 'aim'; e.t = 0; sfx.blip(); }
      } else if (e.st === 'aim' && e.t > 40) {
        const d = dist || 1; orbs.push({ x: e.x, y: e.y - 18, vx: dx / d * 2.3, vy: dy / d * 2.3, t: 0 }); sfx.shoot();
        e.st = 'walk'; e.t = 0;
      }
    }
    // touch
    const b = e.body, z = e.z || 0;
    if (P.x + 8 > e.x + b[0] && P.x - 8 < e.x + b[2] && P.y > e.y + b[1] - z + 8 && P.y - 40 < e.y + b[3] - z) hurt(1, e.x, e.y);
  }
  for (const o of orbs) {
    o.x += o.vx; o.y += o.vy; o.t++;
    if (Math.abs(o.x - P.x) < 10 && o.y > P.y - 40 && o.y < P.y) { o.dead = true; hurt(1, o.x, o.y); }
    const tx = Math.floor(o.x / TILE), ty = Math.floor(o.y / TILE); if (o.t > 300 || o.x < 0 || o.x > W || o.y < 0 || o.y > PH || (o.t > 10 && solidTile(tx, ty) && tileAt(tx, ty) !== '~')) o.dead = true;
  }
  orbs = orbs.filter(o => !o.dead);
  ents = ents.filter(e => !e.dead || e.kind === 'boss' && e.st !== 'gone');
}
function* ballDrops() {
  sfx.rumble(); quake = 30; burst(12.5 * TILE, 3.7 * TILE, 'dust', 20);
  yield* wait(30); yield* talk(null, ['The ball drops into the hole. Somewhere a chain runs, clattering up the wall...']);
  F.grille = true; sfx.seal(); quake = 20; burst(8 * TILE, 1.5 * TILE, 'dust', 30);
  yield* wait(20); yield* talk(null, ['...and the stone grille grinds up into the rock.']);
}
function updateBoss(e) {
  const dx = P.x - e.x, dy = P.y - e.y;
  if (e.st === 'wake') { if (!scene) { e.st = 'walk'; e.t = 0; } return; }
  if (e.st === 'die') {
    if (e.t % 6 === 0) { burst(e.x + (Math.random() - 0.5) * 80, e.y - Math.random() * 90, 'spark', 8); sfx.hit(); }
    if (e.t === 120) { e.dead = true; e.st = 'gone'; F.bossDead = true; quake = 30; sfx.kill(); flash = 20; burst(e.x, e.y - 50, 'jade', 60); ents.push(prop('spark', 7, 8, 3.55)); startScene(talk(null, ['The old guardian sinks down and its lens goes dark. On the shelf above, a light breathes.'])); }
    return;
  }
  if (e.st === 'walk') {
    if (e.t % 3 !== 0) moveBody(e, Math.sign(dx) * (Math.abs(dx) > 8 ? 1 : 0), Math.sign(dy) * (Math.abs(dy) > 30 ? 1 : 0), e.foot);
    if (e.t % 30 === 0) { sfx.creak(); quake = 2; }
    if (e.t > (e.hp > 3 ? 120 : 80)) { e.st = 'raise'; e.t = 0; }
  } else if (e.st === 'raise') { if (e.t > 40) { e.st = 'stamp'; e.t = 0; sfx.stamp(); quake = 14; e.ring = 0; const n = e.hp > 3 ? 6 : 10; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; orbs.push({ x: e.x, y: e.y - 10, vx: Math.cos(a) * 2, vy: Math.sin(a) * 2, t: 0 }); } } }
  else if (e.st === 'stamp') {
    e.ring = e.t * 4;
    const d = Math.hypot(dx, (dy) * 1.6); if (e.ring < 150 && Math.abs(d - e.ring) < 12) hurt(1, e.x, e.y);
    if (e.t > 40) { e.st = 'lens'; e.t = 0; }
  } else if (e.st === 'lens') { if (e.t > 110) { e.st = 'walk'; e.t = 0; } }
  else if (e.st === 'stun') { if (e.t > 200) { e.st = 'walk'; e.t = 0; } }
  const b = e.body;
  if (e.st !== 'stun' && P.x + 8 > e.x + b[0] + 12 && P.x - 8 < e.x + b[2] - 12 && P.y > e.y - 30 && P.y - 30 < e.y) hurt(1, e.x, e.y - 20);
}

// ------------------------------------------------------------------ exits
function checkExits() {
  const { p, x, y } = parse(room);
  for (const d of DOORS[room] || []) {
    const tx = Math.floor(P.x / TILE), ty = Math.floor((P.y - 4) / TILE);
    if (d.needs && !F[d.needs]) continue;
    const inX = P.x >= d.x * TILE + 2 && P.x <= (d.x + d.w) * TILE - 2;
    if (d.y === ROWS - 1 ? (inX && P.y > ROWS * TILE - 6) : (inX && ty === d.y && keys.up)) { doorTo(d); return; }
    void tx;
  }
  const dirs = [[P.x < 6 && keys.left || P.x < 2, -1, 0], [P.x > W - 6 && keys.right || P.x > W - 2, 1, 0], [P.y < 14 && keys.up || P.y < 10, 0, -1], [P.y > PH - 2 && keys.down || P.y > PH, 0, 1]];
  for (const [c, dx, dy] of dirs) if (c && MAPS[rid(p, x + dx, y + dy)]) { startScroll(rid(p, x + dx, y + dy), dx, dy); return; }
  P.x = Math.max(8, Math.min(W - 8, P.x)); P.y = Math.max(12, Math.min(PH, P.y));
}
function doorTo(d) {
  startScene((function* () { fadeTo = 1; yield* wait(22); enterRoom(d.to, d.at[0] * TILE, d.at[1] * TILE, d.dir); fadeTo = 0; yield* wait(10); })());
}
function startScroll(to, dx, dy) {
  const oldImg = roomImg(), oldEnts = ents, oldParts = parts;
  const nx = dx ? (dx > 0 ? 10 : W - 10) : P.x, ny = dy ? (dy > 0 ? 26 : PH - 6) : P.y;
  const sx = P.x, sy = P.y;
  enterRoom(to, nx, ny);
  scroll = { dx, dy, t: 0, n: dx ? 64 : 48, oldImg, oldEnts, oldParts, sx, sy, nx, ny };
  mode = 'scroll';
}
function roomImg() { return IMG['room:' + room + (room === 'o:1,0' && F.treeLit ? '_lit' : room === 'c:1,1' && F.wet ? '_wet' : '')]; }

// ------------------------------------------------------------------ save
function save() { if (mode === 'end') return; try { localStorage.setItem(SAVE, JSON.stringify({ F, room, x: P.x, y: P.y, dir: P.dir, maxhp: P.maxhp, t: T - startTime })); } catch (e) { } }
function loadSave() { try { return JSON.parse(localStorage.getItem(SAVE)); } catch (e) { return null; } }

// ------------------------------------------------------------------ update
function update() {
  pollPad(); musicTick(); T++;
  if (pressed.mute) toggleMute();
  if (fade < fadeTo) fade = Math.min(fadeTo, fade + 0.05); else if (fade > fadeTo) fade = Math.max(fadeTo, fade - 0.05);
  if (mode === 'title') { if (pressed.a || pressed.start) startGame(loadSave()); else if (pressed.b) startGame(null); return; }
  if (mode === 'end') { endT++; if (endT > 240 && (pressed.a || pressed.start)) { mode = 'title'; fade = 0; fadeTo = 0; } return; }
  if (mode === 'scroll') {
    scroll.t++; if (scroll.t >= scroll.n) { mode = 'play'; scroll = null; }
    return;
  }
  if (hitstop > 0) { hitstop--; return; }
  if (quake > 0) quake--; if (flash > 0) flash--; if (banner && banner.t > 0) banner.t--;
  if (shipGlow > 0 && shipGlow < 60) shipGlow++;
  if (dialog) {
    const pg = dialog.pages[dialog.i], len = pg.join(' ').length;
    if (dialog.ch < len) { dialog.ch += keys.a ? 3 : 1; if (T % 3 === 0) sfx.blip(); if (pressed.a && dialog.ch > 2) dialog.ch = len; }
    else if (pressed.a || pressed.b) { dialog.i++; dialog.ch = 0; if (dialog.i >= dialog.pages.length) dialog = null; }
  } else if (scene) { const r = scene.next(); if (r.done) scene = null; }
  if (!dialog && !scene) updateHero();
  else if (P.act === 'swing' || P.act === 'hurt') { P.actT++; if (P.actT > 18) P.act = null; }
  if (!dialog && (!scene || bossAlive() || room === 'h:0,1')) { updateFoes(); updateShots(); }
  // wading in the filled pool
  if (!scene && room === 'c:1,1' && F.wet && !F.filled && tileAt(Math.floor(P.x / TILE), Math.floor((P.y - 4) / TILE)) === 'v') startScene(fill());
  // ambient life
  const area = ROOMS[room].area;
  if (area === 'desert' && T % 9 === 0) parts.push({ x: -4, y: Math.random() * PH, kind: 'wind', t: 0, life: 200, vx: 2.5 + Math.random() * 2, vy: 0.2 });
  if (area === 'cave' && T % 14 === 0) parts.push({ x: Math.random() * W, y: Math.random() * PH, kind: 'mote', t: 0, life: 120, vx: 0.1, vy: -0.15 });
  if (area === 'hearth' && T % 10 === 0) parts.push({ x: Math.random() * W, y: PH, kind: 'ember', t: 0, life: 160, vx: (Math.random() - 0.5) * 0.4, vy: -1 - Math.random() });
  if (room === 'o:1,0' && F.treeLit && T % 2 === 0) parts.push(part(120 + Math.random() * 280, 10 + Math.random() * 120, 'flame'));
  if (F.spark && T % 5 === 0) parts.push({ ...part(P.x + Math.cos(T * 0.05) * 18, P.y - 30 + Math.sin(T * 0.1) * 6, 'ember'), life: 20 });
  for (const p of parts) {
    p.t++;
    if (p.kind === 'pour') { p.x += (p.tx - p.x) * 0.06; p.y += (p.ty - p.y) * 0.06 - Math.sin(p.t / p.life * Math.PI) * 1.2; }
    else { p.x += p.vx; p.y += p.vy; if (p.kind === 'water' || p.kind === 'jade') p.vy += 0.05; }
  }
  parts = parts.filter(p => p.t < p.life && p.x > -10 && p.x < W + 10);
  if (T % 300 === 0) save();
}
function startGame(s) {
  mode = 'play'; T = 0; startTime = 0; deaths = 0; F = {}; P.maxhp = 6; P.magic = 0; P.act = null;
  if (s && s.room) { F = s.F; P.maxhp = s.maxhp; P.hp = P.maxhp; if (F.filled) P.magic = 3; startTime = -s.t; enterRoom(s.room, s.x, s.y, s.dir); }
  else { P.hp = P.maxhp; const st = Q.get('room'); enterRoom(st || 'o:1,2', 6.8 * TILE, 6.7 * TILE, 'down'); if (!st) startScene(intro()); }
  if (Q.has('flags')) for (const f of Q.get('flags').split(',')) F[f] = true;
  if (F.filled) P.magic = 3;
}

// ------------------------------------------------------------------ draw
function drawRoomLayer(img, ox, oy) {
  ctx.drawImage(img, ox, oy + HUD);
  const r = room;
  ctx.save(); ctx.translate(ox, oy + HUD);
  // opened seals, doors, grilles
  if (r === 'o:2,2' && F.hearthOpen) darkArch(232, 116, 50, 42);
  if ((r === 'c:0,1' || r === 'c:1,1') && F.shortcut) { const s = SEALS[r]; darkArch(s[0] + 6, s[1] + 8, s[2] - 12, s[3] - 14); }
  if (r === 'h:0,1' && F.grille) { ctx.fillStyle = '#2a1424'; ctx.fillRect(226, 14, 62, 50); ctx.fillStyle = '#4a2434'; ctx.fillRect(226, 14, 62, 4); }
  if (r === 'o:1,0' && F.wellFull) { // water in the well
    const g = 0.5 + 0.5 * Math.sin(T * 0.08);
    ctx.fillStyle = F.treeLit ? '#9ef2e4' : '#5fd6d0'; pixEll(254, 255, 17, 9); ctx.fillStyle = `rgba(255,255,255,${0.3 + g * 0.3})`; ctx.fillRect(246 + (T / 8 | 0) % 12, 252, 4, 1);
  }
  if (r === 'o:1,2' && shipGlow) { ctx.globalAlpha = Math.min(1, shipGlow / 40) * (0.6 + 0.2 * Math.sin(T * 0.2)); ctx.fillStyle = '#9ef8ff'; pixEll(119, 173, 11, 12); ctx.globalAlpha = 1; }
  ctx.restore();
}
function darkArch(x, y, w, h) { ctx.fillStyle = '#1e0e1c'; pixEll(x + w / 2, y + h / 2, w / 2, h / 2); ctx.fillRect(x, y + h / 2, w, h / 2); }
function pixEll(cx, cy, rx, ry) { for (let j = -ry; j <= ry; j++) { const w = Math.round(rx * Math.sqrt(Math.max(0, 1 - (j / ry) ** 2))); ctx.fillRect(Math.round(cx - w), Math.round(cy + j), w * 2, 1); } }

function heroFrame() {
  const d = P.dir, fl = d === 'left';
  if (P.act === 'hold') return ['hero', 6, false];
  if (P.act === 'hurt') return ['hero', 7, P.kbx > 0];
  if (P.act === 'swing') {
    const early = P.actT < 5;
    if (d === 'down') return ['hero_acts', early ? 0 : 1, false];
    if (d === 'up') return early ? ['hero', 2, false] : ['hero_acts', 2, false];
    return early ? ['hero', 4, fl] : ['hero_acts', 3, fl];
  }
  if (P.act === 'cast') return ['hero_acts', d === 'down' ? 4 : d === 'up' ? 5 : 6, fl];
  const step = P.walkT ? (P.walkT >> 3) % 4 : 0;
  if (d === 'down') return ['hero', step % 2 ? 1 : 0, step === 3];
  if (d === 'up') return ['hero', step % 2 ? 3 : 2, step === 3];
  return ['hero', step % 2 ? 5 : 4, fl];
}
function drawEnts(list, ox, oy, withHero) {
  const items = list.filter(e => !e.dead || e.kind === 'boss' && e.st === 'die').map(e => ({ y: e.y, e }));
  if (withHero) items.push({ y: P.y, hero: true });
  items.sort((a, b) => a.y - b.y);
  ctx.save(); ctx.translate(ox, oy + HUD);
  for (const it of items) {
    if (it.hero) { drawHero(); continue; }
    const e = it.e;
    if (e.type === 'npc') {
      const bob = ((T + e.ph) % 80 < 40 ? 0 : 1) + (e.hop > 4 ? 2 : e.hop > 0 ? 1 : 0);
      shadow(e.x, e.y - 1, 11); spr('npcs', e.frame, e.x, e.y - bob);
    } else if (e.type === 'pickup') { if (e.t < 500 || T % 8 < 4) { shadow(e.x, e.y, 6); spr('props', 4, e.x, e.y - 2 - Math.abs(Math.sin(e.t * 0.1)) * 4); } }
    else if (e.type === 'prop') drawProp(e);
    else if (e.type === 'foe') drawFoe(e);
  }
  ctx.restore();
}
function drawHero() {
  if (P.inv > 0 && P.act !== 'hurt' && (T >> 2) % 2) return;
  shadow(P.x, P.y - 1, 10);
  const [sh, i, fl] = heroFrame(); spr(sh, i, P.x, P.y, fl);
  if (P.act === 'hold' && P.hold) { const f = A[P.hold[0]][P.hold[1]]; spr(P.hold[0], P.hold[1], P.x, P.y - 62 - (f.h > 26 ? 4 : 0)); }
}
function drawProp(e) {
  const id = e.id;
  if (id === 'fire') { spr('props', 13 + ((T >> 3) % 2), e.x, e.y + (F.treeLit ? 0 : 0)); return; }
  if (id === 'spark') { const g = 0.5 + 0.5 * Math.sin(T * 0.07); ctx.fillStyle = `rgba(255,210,120,${0.25 + g * 0.25})`; pixEll(e.x, e.y - 8, 16 + g * 4, 12 + g * 3); spr('props', 7, e.x, e.y - 2 - Math.round(g * 2)); return; }
  if (id === 'pole') { spr('props', 6, e.x, e.y); return; }
  const sx = e.shake ? ((e.shake >> 1) % 2 ? 2 : -2) : e.wob ? ((e.wob >> 1) % 2 ? 1 : -1) : 0;
  if (id !== 'ribdone') shadow(e.x, e.y - 1, id === 'rib' ? 30 : 12);
  if (id === 'chest' || id === 'heartchest') {
    spr('props', e.i, e.x, e.y);
    if (e.i === 0 && (T % 120) < 30) { ctx.fillStyle = 'rgba(200,255,230,0.7)'; const k = (T % 120); ctx.fillRect(e.x - 12 + k, e.y - 16, 2, 2); }
    return;
  }
  spr('props', e.i, e.x + sx, e.y);
}
function drawFoe(e) {
  const flashOn = e.flash > 0 && (e.flash >> 1) % 2;
  if (e.kind === 'boss') {
    const f = e.st === 'raise' ? 1 : e.st === 'lens' ? 2 : e.st === 'stun' || e.st === 'die' ? 3 : 0;
    const bob = e.st === 'walk' && (e.t % 30) < 15 ? 1 : 0;
    shadow(e.x, e.y - 2, 46, 14);
    if (e.st === 'stamp' && e.ring < 150) { ctx.strokeStyle = 'rgba(255,230,190,0.8)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(e.x, e.y - 4, e.ring, e.ring / 1.6, 0, 0, 7); ctx.stroke(); }
    if (e.st === 'die' && (e.t >> 2) % 2) return;
    spr('boss', f, e.x, e.y - bob - (e.st === 'raise' ? Math.min(6, e.t / 5 | 0) : 0));
    if (e.st === 'lens') { const g = (T >> 2) % 2; ctx.fillStyle = g ? 'rgba(180,255,220,0.5)' : 'rgba(120,255,200,0.3)'; pixEll(e.x, e.y - 58, 20, 18); }
    if (flashOn) { ctx.globalCompositeOperation = 'lighter'; spr('boss', f, e.x, e.y); ctx.globalCompositeOperation = 'source-over'; }
    return;
  }
  let fr = 0, fl = P.x < e.x;
  if (e.kind === 'skitter') fr = e.stun > 0 ? 3 : e.st === 'rear' ? 2 : (e.t >> 3) % 2;
  if (e.kind === 'moth') fr = 4 + [0, 1, 2, 1][(e.t >> 2) % 4];
  if (e.kind === 'warden') fr = e.stun > 0 ? 10 : e.st === 'aim' ? 9 : 7 + (e.t >> 4) % 2;
  const z = e.z ? e.z + Math.round(Math.sin(e.t * 0.12) * 3) : 0;
  shadow(e.x, e.y - 1, e.kind === 'moth' ? 8 : 14);
  const sx = e.stun > 0 && e.stun < 40 ? ((e.stun >> 1) % 2 ? 1 : -1) : 0;
  const rise = e.st === 'rear' ? 2 : 0;
  spr('foes', fr, e.x + sx, e.y - z - rise, fl);
  if (flashOn) { ctx.globalCompositeOperation = 'lighter'; spr('foes', fr, e.x, e.y - z, fl); ctx.globalCompositeOperation = 'source-over'; }
}
const PCOL = { dust: '#f3d6ae', water: '#7ae8e0', jade: '#9effc8', spark: '#fff2b0', ember: '#ffb860', fluid: '#a6f0ff', wind: 'rgba(255,240,215,0.55)', mote: 'rgba(230,200,255,0.6)', pour: '#8ff0ff' };
const FLAME = ['#7ff3ea', '#b48cff', '#ffe49a', '#ff9ed2', '#c8fff6'];
function drawParts(list, ox, oy) {
  ctx.save(); ctx.translate(ox, oy + HUD);
  for (const p of list) {
    const k = 1 - p.t / p.life;
    if (p.kind === 'wind') { ctx.fillStyle = PCOL.wind; ctx.fillRect(p.x | 0, p.y | 0, 6, 1); continue; }
    if (p.kind === 'flame') { ctx.fillStyle = FLAME[(p.x * 7 | 0) % 5]; const s = k > 0.6 ? 3 : k > 0.3 ? 2 : 1; ctx.fillRect(p.x | 0, p.y | 0, s, s + 1); continue; }
    ctx.fillStyle = p.kind === 'fluid' ? FLAME[(p.t + (p.x | 0)) % 3 ? 0 : 1] : PCOL[p.kind] || '#fff';
    const s = k > 0.5 ? 2 : 1; ctx.fillRect(p.x | 0, p.y | 0, s, s);
  }
  for (const s of shots) { const wob = (T >> 2) % 2; spr('props', 11, s.x, s.y + 9 + wob); }
  for (const o of orbs) { ctx.fillStyle = '#c8ffe4'; pixEll(o.x, o.y, 5, 5); ctx.fillStyle = '#4fe0a8'; pixEll(o.x, o.y, 3, 3); }
  ctx.restore();
}
function drawHUD() {
  ctx.fillStyle = '#2a1830'; ctx.fillRect(0, 0, W, HUD);
  ctx.fillStyle = '#f4e3c4'; ctx.fillRect(0, HUD - 3, W, 1); ctx.fillStyle = '#c98a6a'; ctx.fillRect(0, HUD - 2, W, 2);
  drawText(ctx, 'LIFE', 12, 6, '#f4b6a0', 1);
  for (let i = 0; i < P.maxhp / 2; i++) {
    const x = 12 + i * 18, y = 16, v = P.hp - i * 2;
    ctx.globalAlpha = v <= 0 ? 0.25 : 1; spr('props', 4, x + 8, y + 14);
    if (v === 1) { ctx.globalAlpha = 1; ctx.fillStyle = '#2a1830'; ctx.fillRect(x + 8, y, 9, 15); ctx.globalAlpha = 0.25; spr('props', 4, x + 8, y + 14); }
    ctx.globalAlpha = 1;
  }
  if (F.battery) {
    const bx = 214; drawText(ctx, 'FLUID', bx, 6, '#a8f0ec', 1);
    spr('props', F.filled ? 2 : 3, bx + 8, 44);
    for (let i = 0; i < 3; i++) {
      const x = bx + 20 + i * 22, v = Math.max(0, Math.min(1, P.magic - i));
      ctx.fillStyle = '#4a3050'; ctx.fillRect(x, 20, 20, 12); ctx.fillStyle = '#1c1020'; ctx.fillRect(x + 1, 21, 18, 10);
      if (v > 0) { ctx.fillStyle = v >= 1 ? FLAME[i] : '#5a8a98'; ctx.fillRect(x + 1, 21, Math.round(18 * v), 10); }
    }
  }
  const box = (x, key, sheet, i) => {
    ctx.fillStyle = '#c98a6a'; ctx.fillRect(x, 8, 36, 34); ctx.fillStyle = '#1c1020'; ctx.fillRect(x + 2, 10, 32, 30);
    if (sheet) sprC(sheet, i, x + 18, 25);
    drawText(ctx, key, x - 10, 26, '#f4e3c4', 1);
  };
  box(412, 'Z', F.pole ? 'props' : null, 6); box(462, 'X', F.filled ? 'props' : null, 11);
  if (F.spark) { sprC('props', 7, 378, 25); }
}
function drawDialog() {
  if (!dialog) return;
  const pg = dialog.pages[dialog.i]; const y0 = PH + HUD - 96;
  ctx.fillStyle = '#1c1020'; ctx.fillRect(16, y0, W - 32, 84); ctx.fillStyle = '#f4e3c4'; ctx.fillRect(18, y0 + 2, W - 36, 2); ctx.fillRect(18, y0 + 80, W - 36, 2); ctx.fillRect(18, y0 + 2, 2, 80); ctx.fillRect(W - 20, y0 + 2, 2, 80);
  if (dialog.name) { const w = textW(dialog.name, 1) + 14; ctx.fillStyle = '#c98a6a'; ctx.fillRect(28, y0 - 10, w, 14); drawText(ctx, dialog.name, 35, y0 - 7, '#1c1020', 1); }
  let left = dialog.ch;
  pg.forEach((line, i) => { const s = line.slice(0, Math.max(0, left)); left -= line.length + 1; drawText(ctx, s, 34, y0 + 14 + i * 22, '#fbf1dc', 2, '#5a3050'); });
  if (dialog.ch >= pg.join(' ').length && (T >> 4) % 2) { ctx.fillStyle = '#f4b6a0'; ctx.fillRect(W - 40, y0 + 68, 8, 4); ctx.fillRect(W - 38, y0 + 72, 4, 2); }
}
function draw() {
  ctx.fillStyle = '#140a14'; ctx.fillRect(0, 0, W, H);
  if (mode === 'title') return drawTitle();
  if (mode === 'end') return drawEnd();
  const qy = quake > 0 ? ((quake >> 1) % 2 ? 1 : -1) * (quake > 10 ? 2 : 1) : 0;
  ctx.save(); ctx.beginPath(); ctx.rect(0, HUD, W, PH); ctx.clip();
  if (mode === 'scroll') {
    const s = scroll, u = s.t / s.n, ox = -s.dx * W * u, oy = -s.dy * PH * u;
    const nr = room;
    ctx.drawImage(s.oldImg, ox, oy + HUD);
    drawEnts(s.oldEnts, ox, oy, false);
    drawRoomLayer(roomImg(), ox + s.dx * W, oy + s.dy * PH);
    drawEnts(ents, ox + s.dx * W, oy + s.dy * PH, false);
    // the hero walks across the seam
    const hx = s.sx + (s.nx + s.dx * W - s.sx) * u + ox, hy = s.sy + (s.ny + s.dy * PH - s.sy) * u + oy;
    ctx.save(); ctx.translate(hx - P.x, hy - P.y + HUD); P.walkT = s.t * 2 + 1; drawHero(); ctx.restore();
    void nr;
  } else {
    drawRoomLayer(roomImg(), 0, qy);
    drawEnts(ents, 0, qy, true);
    drawParts(parts, 0, qy);
  }
  if (flash > 0) { ctx.fillStyle = `rgba(255,250,235,${flash / 40})`; ctx.fillRect(0, HUD, W, PH); }
  if (banner && banner.t > 0 && mode === 'play') {
    const a = Math.min(1, banner.t / 30); ctx.globalAlpha = a; const s = AREA_NAME[banner.area], w = textW(s, 2) + 28;
    ctx.fillStyle = 'rgba(28,16,32,0.8)'; ctx.fillRect(W / 2 - w / 2, HUD + 16, w, 26); drawTextC(ctx, s, W / 2, HUD + 22, '#fbe7c0', 2, '#5a3050'); ctx.globalAlpha = 1;
  }
  ctx.restore();
  drawHUD(); drawDialog();
  if (fade > 0) { ctx.fillStyle = `rgba(20,10,20,${fade})`; ctx.fillRect(0, 0, W, H); }
}
function drawTitle() {
  const img = IMG['room:o:1,0_lit']; ctx.drawImage(img, 0, HUD / 2);
  ctx.fillStyle = 'rgba(20,10,24,0.45)'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(28,16,32,0.85)'; ctx.fillRect(56, 120, W - 112, 150);
  ctx.fillStyle = '#f4e3c4'; ctx.fillRect(60, 124, W - 120, 2); ctx.fillRect(60, 264, W - 120, 2);
  drawTextC(ctx, 'QANAT', W / 2, 140, '#ffd98a', 6, '#7a3040');
  drawTextC(ctx, 'The Tree That Drinks', W / 2, 200, '#bff2ec', 2, '#2a4050');
  drawTextC(ctx, 'a small tale from the world of Hiraeth', W / 2, 226, '#f4c8b4', 1);
  const sv = loadSave();
  if ((T >> 5) % 2) drawTextC(ctx, sv ? 'Z: continue    X: new journey' : 'press Z to begin', W / 2, 300, '#fbf1dc', 2, '#5a3050');
  drawTextC(ctx, 'arrows move   Z talk / strike   X throw fluid   M mute', W / 2, H - 24, '#d8b8c8', 1);
  for (let i = 0; i < 40; i++) { const x = (i * 97 + T * 0.6) % W, y = 40 + (i * 53 % 140) - (T * 0.4 + i * 20) % 60; ctx.fillStyle = FLAME[i % 5]; ctx.fillRect(x | 0, y | 0, 2, 2); }
}
function drawEnd() {
  const a = Math.min(1, endT / 60);
  ctx.globalAlpha = a;
  ctx.drawImage(IMG['room:o:1,0_lit'], 0, HUD / 2); ctx.fillStyle = 'rgba(20,10,24,0.7)'; ctx.fillRect(0, 0, W, H);
  drawTextC(ctx, 'Something of value', W / 2, 70, '#ffd98a', 3, '#7a3040');
  const lines = ['You came down in the desert looking for power for your ship.', 'You found it in what you gave away.', '',
    'Keepsake: Nour\'s words.', '"You gave us back our light, child,', 'before you saw to your own ship."', '',
    'A small tale from the world of Hiraeth.', 'Art painted by Nano Banana 3.'];
  lines.forEach((l, i) => { if (endT > 60 + i * 20) drawTextC(ctx, l, W / 2, 130 + i * 22, i >= 3 && i <= 5 ? '#bff2ec' : '#fbf1dc', i === 7 || i === 8 ? 1 : 2, '#4a2840'); });
  const secs = Math.floor((T - startTime) / 60);
  if (endT > 260) drawTextC(ctx, `time ${Math.floor(secs / 60)}m${String(secs % 60).padStart(2, '0')}s   falls ${deaths}   hearts ${P.maxhp / 2}`, W / 2, 360, '#d8b8c8', 1);
  if (endT > 240 && (T >> 5) % 2) drawTextC(ctx, 'press Z', W / 2, 390, '#fbf1dc', 2);
  for (let i = 0; i < 60; i++) { const x = (i * 97 + T * 0.4) % W, y = (H - (i * 37 + T * (0.5 + i % 3 * 0.3)) % H); ctx.fillStyle = FLAME[i % 5]; ctx.fillRect(x | 0, y | 0, 2, 2); }
  ctx.globalAlpha = 1;
}

// ------------------------------------------------------------------ loop
function fit() {
  const d = devicePixelRatio || 1, m = Math.min(innerWidth / W, innerHeight / H);
  let sc = Math.floor(m * d) / d;                  // whole device pixels per game pixel
  if (sc < 1 || sc < m * 0.8) sc = m;              // too much lost: fill the window instead
  cv.style.width = Math.floor(W * sc) + 'px'; cv.style.height = Math.floor(H * sc) + 'px';
}
addEventListener('resize', fit); fit();
let last = 0, acc = 0;
function frame(t) {
  acc += Math.min(100, t - (last || t)); last = t;
  while (acc >= 1000 / 60) { update(); for (const k in pressed) pressed[k] = false; acc -= 1000 / 60; }
  draw(); requestAnimationFrame(frame);
}
loadAll().then(() => {
  document.getElementById('loading')?.remove();
  setInterval(() => { const b = document.querySelector('.back'); if (b) b.style.display = mode === 'title' || mode === 'end' ? '' : 'none'; }, 500);
  if (Q.has('play') || Q.has('room')) startGame(null);
  requestAnimationFrame(frame);
}).catch(e => { document.getElementById('loading').textContent = 'Could not load: ' + e.message; });
window.__qanat = { get F() { return F; }, P, get room() { return room; }, get mode() { return mode; }, get ents() { return ents; }, setFlags: o => Object.assign(F, o), go: (id, x, y) => enterRoom(id, x * TILE, y * TILE) };
