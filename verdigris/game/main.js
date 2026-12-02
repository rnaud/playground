// game/main.js — Verdigris game bootstrap + systems layer (owner: systems).
// Builds renderer/loop/input/audio/camera/scene and the `game` object (docs/CONTRACTS.md), loads rooms from
// game/rooms/index.js, spawns room content, runs room transitions, combat bus, save/Wayflames, abilities,
// HUD, map, title / pause / death screens.
//
// URL params: ?room=<id> ?x=&y= spawn  ?shot=1 (no HUD/title)  ?debug=1|albedo|normal|light|sdf|fog|emissive|occ|bg
//   ?bench=N  ?autoplay=1  ?abilities=all|dash,hook  ?title=1 (force title)  ?map=1 / ?pause=1 (open at start)
//   ?fresh=1 (ignore + clear localStorage save)  ?hp=N  ?embers=N

import { Renderer } from '../engine/renderer.js';
import { Loop } from '../engine/loop.js';
import { Input } from '../engine/input.js';
import { Audio } from '../engine/audio.js';
import { Camera } from '../engine/camera.js';
import { Scene } from '../engine/scene.js';
import { T } from '../engine/physics.js';
import './props.js';
import { testroom } from './testroom.js';
import { TEST_ROOMS } from './systems/test/rooms.js';
import { newState, loadState, saveState, hasSave, clearSave, ABILITIES, ABILITY_INFO } from './systems/state.js';
import { Wayflame, AbilityShrine, HeartShard, LoreTablet, EmberCache, LostEmbers, Ember, HookRing, Gate } from './systems/entities.js';
import { CombatBus } from './systems/combat.js';
import { HUD } from './systems/hud.js';
import { MapScreen, buildWorldMap, DISTRICT_NAME } from './systems/map.js';
import { TitleScreen, PauseMenu } from './systems/screens.js';
import { drawText } from './systems/font.js';
import { FallbackPlayer, DummyEnemy } from './systems/fallback.js';

const Q = new URLSearchParams(location.search);
const SHOT = Q.get('shot') === '1';
const DEBUG = Q.get('debug');
const VIEWS = [null, 'albedo', 'normal', 'light', 'sdf', 'occ', 'emissive', 'fog', 'bg'];

const canvas = document.getElementById('game');
const hudEl = document.getElementById('hud');
const errBox = document.getElementById('err');
function showErr(msg) { errBox.style.display = 'block'; errBox.textContent += msg + '\n'; document.title = 'ERR ' + msg.slice(0, 80); }
window.addEventListener('error', (e) => showErr(String(e.message || e.error) + (e.filename ? ` @ ${e.filename.split('/').slice(-2).join('/')}:${e.lineno}` : '') + (e.error && e.error.stack ? '\n' + e.error.stack.split('\n').slice(1, 6).join('\n') : '')));
window.addEventListener('unhandledrejection', (e) => showErr('Promise: ' + (e.reason && (e.reason.stack || e.reason.message) || e.reason)));
const cerr = console.error.bind(console);
console.error = (...a) => { cerr(...a); showErr(a.map((x) => (x && x.stack) || String(x)).join(' ').slice(0, 2000)); };

// ------------------------------------------------------------------ modules from other builders (optional)
const ROOMS = { testroom, ...TEST_ROOMS };
let withDistrict = (r) => r;
try { const m = await import('./rooms/index.js'); Object.assign(ROOMS, m.ROOMS); withDistrict = m.withDistrict || withDistrict; }
catch (e) { console.warn('rooms/index.js unavailable', e); }
let PlayerClass = FallbackPlayer, ENEMIES = {}, BOSSES = {};
try { const m = await import('./player/wren.js'); if (m.Wren) PlayerClass = m.Wren; }
catch (e) { if (!/Failed to fetch|Importing a module script failed|404/.test(String(e.message))) console.error('player/wren.js:', e); }
try { const m = await import('./enemies/index.js'); ENEMIES = m.ENEMIES || {}; BOSSES = m.BOSSES || {}; }
catch (e) { if (!/Failed to fetch|Importing a module script failed|404/.test(String(e.message))) console.error('enemies/index.js:', e); }

// ------------------------------------------------------------------ core
const renderer = new Renderer(canvas, { width: 480, height: 270, debug: DEBUG && DEBUG !== '1' ? DEBUG : null });
const input = new Input();
const audio = new Audio();
const camera = new Camera(480, 270);
const scene = new Scene(renderer);
const MUSIC = { A: 'causeway', B: 'vault', C: 'lantern', D: 'rustfall', E: 'vault', F: 'causeway', causeway: 'causeway' };
input.onFirstInput = () => { audio.unlock(); audio.ambient(MUSIC[scene.def?.music] || MUSIC[scene.def?.district] || scene.def?.music || null); };

function startRoomId() {
  const start = Object.values(ROOMS).find((r) => r.start);
  return start ? start.id : ROOMS.A_causeway ? 'A_causeway' : 'testroom';
}

if (Q.get('fresh') === '1') clearSave();
const game = {
  gl: renderer.gl, renderer, scene, input, audio, camera,
  state: newState(startRoomId()),
  player: null, boss: null, mode: 'play', roomId: null, hooks: [], enemies: [], prompt: null, flareEvents: [], playerDead: false,
  world: { rooms: ROOMS, cells: buildWorldMap(ROOMS) },
  get particles() { return scene.particles; },
  hitstop(frames) { hitstopF = Math.max(hitstopF, frames | 0); },
  shake(trauma) { camera.addTrauma(trauma); },
  flash(color, t = 0.05) { flash = { c: Array.isArray(color) ? color.slice(0, 3) : hexf(color), t, dur: t }; },
  spawnEmbers(x, y, n, exact) {
    n = Math.max(0, Math.round(n)); if (!n) return;
    const count = Math.min(n, exact ? 30 : 18), base = Math.floor(n / count); let rem = n - base * count;
    for (let i = 0; i < count; i++) { const v = base + (rem-- > 0 ? 1 : 0); scene.addEntity(new Ember(game, x, y, v)); }
  },
  addEmbers(v) { game.state.embers += v; if (scene.t - lastEmberSfx > 0.12) { lastEmberSfx = scene.t; audio.sfx('step'); } },
  bossStart(b) { game.boss = b; if (!b.maxHp) b.hp0 = b.hp; },
  bossDefeated(id) {
    const st = game.state; if (st.flags[id] && st.flags['boss:' + id]) return;
    st.flags[id] = true; st.flags['boss:' + id] = true;
    if (game.boss && (game.boss.bossId === id || game.boss.id === id || game.boss.dead || game.boss.dying || game.boss.hp <= 0)) game.boss = null;
    game.hud.showToast('THE FLAME REMEMBERS');
    game.save();
  },
  grantAbility(name, at) {
    if (!ABILITIES.includes(name)) return;
    game.state.abilities[name] = true;
    if (SHOT) return;
    const info = ABILITY_INFO[name];
    cine = { t: 0, dur: 2.6, x: at?.x ?? game.player?.center.x ?? 0, y: at?.y ?? game.player?.center.y ?? 0, bloom: renderer.env.bloom };
    game.mode = 'cinematic';
    if (game.player && game.player.abilityGet) game.player.abilityGet(name, 2.2);
    game.flash([1, 0.95, 0.85], 0.35); game.shake(0.3); audio.sfx('pickup');
    game.hud.showAbility(info.name, info.hint);
    game.save();
  },
  flareAt(x, y, r = 120) { game.flareEvents.push({ x, y, r, t: 0.2 }); },
  restAt(wf) {
    const st = game.state;
    st.hp = st.maxHp; if (game.player) { try { game.player.hp = st.maxHp; } catch { /* getter */ } if (game.player.kneel) game.player.kneel(); }
    st.wayflame = { room: game.roomId, x: wf.x + 14, y: wf.y };
    game.save(); game.hud.showToast(st.lit.size > 0 ? 'THE WAYFLAME BURNS - PROGRESS SAVED' : 'SAVED');
  },
  collectHeartShard() {
    const st = game.state; st.heartShards++; audio.sfx('pickup'); game.flash([1, 0.6, 0.3], 0.1);
    if (st.heartShards >= 4) {
      st.heartShards -= 4; st.maxHp++; st.hp = st.maxHp;
      if (game.player) { try { game.player.maxHp = st.maxHp; } catch { /* getter */ } try { game.player.hp = st.maxHp; } catch { /* getter */ } }
      game.hud.showAbility('EMBER HEART', 'YOUR FLAME GROWS STRONGER');
    } else game.hud.showToast(`EMBER HEART SHARD ${st.heartShards}/4`);
    game.save();
  },
  showText(text, title) { textBox = { text, title, t: 0 }; game.mode = 'textbox'; audio.sfx('step'); },
  damagePlayer(dmg, fromX) {
    const p = game.player; if (!p || game.playerDead || Q.get('god') === '1') return;
    let ok = true;
    if (p.hurt) ok = p.hurt(dmg, fromX) !== false; else p.hp -= dmg;
    if (!ok) return;
    if (typeof p.hp === 'number') game.state.hp = p.hp;
    if (!p.hurt) { game.flash([1, 0.25, 0.2], 2 / 60); game.shake(0.4); game.hitstop(10); }
    if (game.state.hp <= 0) die();
  },
  save() { if (!SHOT) saveState(game.state); },
  loadRoom: (id, entry) => loadRoom(id, entry),
};
const hexf = (h) => { const n = parseInt(String(h).replace('#', ''), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
game.hud = new HUD(game);
const combat = new CombatBus(game);
const mapScreen = new MapScreen(game);
const title = new TitleScreen(game);
const pause = new PauseMenu(game);

let hitstopF = 0, flash = null, fade = null, cine = null, textBox = null, death = null, lastEmberSfx = 0;
let lastSafe = null, doorCooldown = 0, titleT = 0;

function applyUrlState(st) {
  const ab = Q.get('abilities');
  if (ab) for (const a of (ab === 'all' ? ABILITIES : ab.split(','))) if (ABILITIES.includes(a)) st.abilities[a] = true;
  if (Q.has('hp')) st.hp = Math.min(st.maxHp, +Q.get('hp'));
  if (Q.has('embers')) st.embers = +Q.get('embers');
  if (Q.has('room') && ROOMS[Q.get('room')] && (!st.wayflame || !st.lit.size)) st.wayflame = { room: Q.get('room'), x: null, y: null };
}

// ------------------------------------------------------------------ player / entity adapters
// Entities whose draw takes (r, alpha, scene) (Wren, enemies/base.js) go into the scene as-is so the
// player's own hit resolver / flare can find enemies in scene.entities; CONTRACTS-style draw(alpha, scene)
// objects get a thin wrapper.
function adapt(e) {
  if (e.draw.length >= 3) return e;
  return {
    src: e,
    get body() { return e.body; },
    get dead() { return e.dead && !(e.cfg && e.cfg.boss && !e.gone && e.dying); },
    update(dt, s) { e.update(dt, s); },
    // CONTRACTS: draw(alpha, scene); Scene entities / enemies/base.js also accept draw(r, alpha, scene)
    draw(r, a, s) { if (e.draw.length >= 3) e.draw(r, a, s); else e.draw(a, s); },
  };
}
function makePlayer(x, y) {
  const st = game.state;
  let p;
  try { p = new PlayerClass(renderer.gl, x, y, game); }
  catch (e) { console.error('player constructor failed, using fallback:', e); p = new FallbackPlayer(renderer.gl, x, y, game); }
  const setw = (k, v) => { try { p[k] = v; } catch { /* getter-only (Wren maps hp/maxHp onto game.state) */ } };
  setw('hp', st.hp); setw('maxHp', st.maxHp);
  if (!p.abilities) setw('abilities', st.abilities);
  return p;
}
function setPlayerPos(p, feetX, feetY) {
  const b = p.body; b.x = Math.round(feetX - b.w / 2); b.y = Math.round(feetY - b.h); b.rx = b.ry = 0;
  for (const k of ['px', 'py']) if (k in p) p[k] = k === 'px' ? b.x : b.y;
  if (p.prev && typeof p.prev === 'object' && 'x' in p.prev) { p.prev.x = b.x; p.prev.y = b.y; }
  teleported(p);
}
// After systems moves the player body: reset interpolation, secondary motion and the player's own safe spot.
function teleported(p) {
  const b = p.body;
  if ('px' in p) { p.px = b.x; p.py = b.y; }
  if ('lastSafe' in p) p.lastSafe = { x: b.x, y: b.y };
  if (p.sec && 'init' in p.sec) p.sec.init = false;
  if (p.onTeleport) p.onTeleport();
}

// ------------------------------------------------------------------ rooms
function loadRoom(id, entry = {}) {
  const t0 = performance.now();
  const raw = ROOMS[id] || ROOMS[startRoomId()] || testroom;
  const def = withDistrict(raw);
  // embers still flying toward the player are banked before the old room is dropped
  for (const e of scene.entities || []) if (e instanceof Ember && !e.dead && game.player && !game.playerDead) game.state.embers += e.value;
  scene.load(def);
  const rid = game.roomId = def.id || id;
  const st = game.state;
  game.enemies = []; game.boss = null; game.prompt = null; combat.reset();
  game.hooks = (def.hooks || []).map((h) => ({ x: h.x, y: h.y }));
  scene.hooks = game.hooks;
  // --- player
  if (!entry.noPlayer) {
    let fx, fy;
    if (entry.x !== undefined) { fx = entry.x; fy = entry.y; }
    else { const sp = scene.spawns[entry.spawn] || scene.spawns.default || [64, 64]; fx = sp[0]; fy = sp[1]; }
    if (!game.player || entry.newPlayer) game.player = makePlayer(fx, fy);
    setPlayerPos(game.player, fx, fy);
    if (entry.door) placeAtDoor(entry.door, entry.carry);
    scene.player = game.player;
    scene.addEntity(adapt(game.player));
    lastSafe = { x: game.player.body.x, y: game.player.body.y };
  } else { scene.player = null; }
  // --- wayflame
  if (def.wayflame) scene.addEntity(new Wayflame(game, def.wayflame.x, def.wayflame.y, rid));
  // --- pickups
  (def.pickups || []).forEach((pk, i) => {
    const key = `${rid}:${pk.kind}:${pk.id ?? i}`;
    if (pk.kind !== 'lore' && pk.kind !== 'ability' && st.collected.has(key)) return;
    const E = { ability: AbilityShrine, heart: HeartShard, lore: LoreTablet, embers: EmberCache }[pk.kind];
    if (E) scene.addEntity(new E(game, pk, key));
  });
  if (st.lostEmbers && st.lostEmbers.room === rid) scene.addEntity(new LostEmbers(game, st.lostEmbers.x, st.lostEmbers.y, st.lostEmbers.n));
  // --- gates (after the player so their push-out runs on the post-move position)
  (def.gates || []).forEach((g, i) => scene.addEntity(new Gate(game, g, scene, `${rid}:${i}`)));
  for (const h of game.hooks) scene.addEntity(new HookRing(game, h.x, h.y));
  // --- enemies + bosses
  for (const en of def.entities || []) {
    const isBoss = !!BOSSES[en.kind];
    if (isBoss && (st.flags[en.kind] || st.flags['boss:' + en.kind] || (en.opts && en.opts.flag && st.flags[en.opts.flag]))) continue;
    const C = BOSSES[en.kind] || ENEMIES[en.kind] || DummyEnemy;
    try {
      const e = new C(renderer.gl, en.x, en.y, game, { ...(en.opts || {}), kind: en.kind });
      if (isBoss) { e.isBoss = true; e.bossId = en.kind; }
      if (!e.kind) e.kind = en.kind;
      game.enemies.push(e); scene.addEntity(adapt(e));
    } catch (err) { console.error(`enemy ${en.kind}:`, err); }
  }
  // --- camera
  camera.setBounds(scene.bounds.x, scene.bounds.y, scene.bounds.w, scene.bounds.h);
  if (game.player) camera.snap(camTarget());
  // --- bookkeeping
  const first = !st.visited.has(rid);
  st.visited.add(rid);
  if (first && def.name && !SHOT && !entry.noPlayer) game.hud.showRoomName(def.name, DISTRICT_NAME[def.district]);
  audio.ambient(MUSIC[def.music] || MUSIC[def.district] || def.music || null);
  if (!entry.noPlayer) game.save();
  scene.loadMs = performance.now() - t0;
  doorCooldown = 0.25;
}
function camTarget() {
  const p = game.player, c = p.center, b = p.body;
  return { x: c.x, y: c.y, vx: b.vx, vy: b.vy, facing: p.facing || 1, onGround: b.onGround };
}

// Place the player at door `d` of the freshly loaded room (sides: L R U D), carrying momentum.
function placeAtDoor(d, carry = {}) {
  const m = scene.map, S = m.size, b = game.player.body;
  const passable = (tx, ty) => { const t = m.t[ty * m.w + tx]; return t !== T.SOLID; };
  if (d.side === 'L' || d.side === 'R') {
    const col = d.side === 'L' ? 0 : m.w - 1;
    let at = Math.max(0, Math.min(m.h - 1, d.at | 0));
    // nearest passable row in the edge column
    for (let k = 0; k < m.h; k++) { if (at + k < m.h && passable(col, at + k)) { at += k; break; } if (at - k >= 0 && passable(col, at - k)) { at -= k; break; } }
    let top = at, bot = at;
    while (top > 0 && passable(col, top - 1)) top--;
    while (bot < m.h - 1 && passable(col, bot + 1)) bot++;
    const floor = (bot + 1) * S;
    let feet = floor;
    if (carry.airborne) feet = Math.max(top * S + b.h + 1, Math.min(floor, (d.at * S + 8) + (carry.dy || 0) + b.h / 2));
    b.y = Math.round(feet - b.h);
    b.x = d.side === 'L' ? 3 : m.pw - b.w - 3;
  } else {
    const row = d.side === 'U' ? 0 : m.h - 1;
    let at = Math.max(0, Math.min(m.w - 1, d.at | 0));
    for (let k = 0; k < m.w; k++) { if (at + k < m.w && passable(at + k, row)) { at += k; break; } if (at - k >= 0 && passable(at - k, row)) { at -= k; break; } }
    let l = at, r = at;
    while (l > 0 && passable(l - 1, row)) l--;
    while (r < m.w - 1 && passable(r + 1, row)) r++;
    const cx = Math.max(l * S + b.w / 2 + 1, Math.min((r + 1) * S - b.w / 2 - 1, d.at * S + 8 + (carry.dx || 0)));
    b.x = Math.round(cx - b.w / 2);
    if (d.side === 'D') { b.y = m.ph - b.h - 2; b.vy = Math.min(b.vy, -340); } // entering from below: jump boost to grab the ledge
    else { b.y = 1; b.vy = Math.max(b.vy, 40); }
  }
  if (game.player.prev && 'x' in game.player.prev) { game.player.prev.x = b.x; game.player.prev.y = b.y; }
  teleported(game.player);
}

const OPP = { L: 'R', R: 'L', U: 'D', D: 'U' };
function checkDoors() {
  if (doorCooldown > 0 || fade) return false;
  const p = game.player, b = p.body, m = scene.map;
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  const side = cx < 0 ? 'L' : cx > m.pw ? 'R' : cy < 0 ? 'U' : b.y > m.ph ? 'D' : null;
  if (!side) return false;
  const doors = (scene.def.doors || []).filter((d) => d.side === side);
  const along = side === 'L' || side === 'R' ? Math.floor(cy / 16) : Math.floor(cx / 16);
  let door = null, best = 1e9;
  for (const d of doors) { const k = Math.abs(d.at - along); if (k < best) { best = k; door = d; } }
  if (!door || !ROOMS[door.to]) {
    if (side === 'L') { b.x = -b.w / 2; b.vx = Math.max(0, b.vx); }
    if (side === 'R') { b.x = m.pw - b.w / 2; b.vx = Math.min(0, b.vx); }
    if (door && !ROOMS[door.to]) console.warn('door to missing room', door.to);
    return false;
  }
  const tgt = ROOMS[door.to], from = game.roomId;
  const td = (tgt.doors || [])[door.toDoor] || (tgt.doors || []).find((d) => d.to === from && d.side === OPP[side]) || (tgt.doors || []).find((d) => d.to === from);
  const carry = { airborne: !b.onGround, dy: cy - (door.at * 16 + 8), dx: cx - (door.at * 16 + 8) };
  audio.sfx('door');
  startFade(0.12, 0.18, () => {
    if (td) loadRoom(door.to, { door: td, carry });
    else loadRoom(door.to, {});
  }, 0);
  return true;
}

// ------------------------------------------------------------------ fades / death / hazards
function startFade(out, inn, mid, hold = 0, color = [0, 0, 0]) { fade = { phase: 'out', t: 0, out, inn, mid, hold, color }; renderer.fadeColor = color; }
function updateFade(dt) {
  if (!fade) { renderer.fade = 0; return; }
  fade.t += dt;
  if (fade.phase === 'out') { renderer.fade = Math.min(1, fade.t / fade.out); if (fade.t >= fade.out) { fade.mid && fade.mid(); fade.phase = fade.hold > 0 ? 'hold' : 'in'; fade.t = 0; } }
  else if (fade.phase === 'hold') { renderer.fade = 1; if (fade.t >= fade.hold) { fade.phase = 'in'; fade.t = 0; } }
  else { renderer.fade = Math.max(0, 1 - fade.t / fade.inn); if (fade.t >= fade.inn) fade = null; }
}
const fadeBlocksSim = () => fade && fade.phase !== 'in';

function die() {
  if (game.playerDead) return;
  const st = game.state, p = game.player;
  game.playerDead = true; game.mode = 'dying'; death = { t: 0 };
  audio.sfx('death'); game.hitstop(14); game.shake(0.6);
  if (st.embers > 0) { st.lostEmbers = { room: game.roomId, x: Math.round(lastSafe ? lastSafe.x + p.body.w / 2 : p.center.x), y: Math.round(lastSafe ? lastSafe.y + p.body.h : p.body.y + p.body.h), n: st.embers }; st.embers = 0; }
  scene.particles.emit('ember', p.center.x, p.center.y, 40, { vx: [-50, 50], vy: [-90, -10] });
  startFade(1.1, 0.6, () => respawnAtWayflame(), 0.9);
}
function respawnAtWayflame() {
  const st = game.state;
  st.hp = st.maxHp; game.playerDead = false; death = null;
  const wf = st.wayflame;
  if (wf && wf.room && ROOMS[wf.room]) loadRoom(wf.room, wf.x != null ? { x: wf.x, y: wf.y, newPlayer: true } : { newPlayer: true });
  else loadRoom(startRoomId(), { newPlayer: true });
  game.mode = 'play'; game.save();
}
function hazardRespawn() {
  const p = game.player, b = p.body, st = game.state;
  p.hp = (p.hp ?? st.hp) - 1; st.hp = p.hp;
  audio.sfx('hurt'); game.flash([1, 0.25, 0.2], 3 / 60); game.shake(0.35);
  if (st.hp <= 0) { die(); return; }
  game.hazardLock = true;
  startFade(0.12, 0.18, () => {
    const s = lastSafe || { x: scene.spawns.default[0] - b.w / 2, y: scene.spawns.default[1] - b.h };
    b.x = s.x; b.y = s.y; b.vx = 0; b.vy = 0; b.rx = b.ry = 0;
    setPlayerPos(p, b.x + b.w / 2, b.y + b.h);
    p.invuln = Math.max(p.invuln || 0, 0.8);
    camera.snap(camTarget()); game.hazardLock = false;
  }, 0.08);
}
function checkHazards() {
  if (fade || game.playerDead) return;
  const p = game.player, b = p.body, ph = scene.physics;
  const hz = ph.hazardAt(b);
  const pit = b.y > scene.map.ph + 8 && !(scene.def.doors || []).some((d) => d.side === 'D');
  if (hz === 'spike' || hz === 'water' || pit) { hazardRespawn(); return; }
  // remember last safe ground: standing on solid tiles (not a moving platform) with no spikes adjacent
  if (b.onGround && !b.platform) {
    const m = scene.map, fy = Math.floor((b.y + b.h + 1) / 16), l = Math.floor(b.x / 16), r = Math.floor((b.x + b.w - 1) / 16);
    const ok = [l, r].every((tx) => { const t = m.get(tx, fy); return t === T.SOLID || t === T.ONEWAY; })
      && [l - 1, l, r, r + 1].every((tx) => m.get(tx, fy - 1) !== T.SPIKE && m.get(tx, fy) !== T.SPIKE);
    if (ok && b.x > 4 && b.x + b.w < m.pw - 4) lastSafe = { x: b.x, y: b.y };
  }
}

// ------------------------------------------------------------------ session flow
function newGame() {
  game.state = newState(startRoomId()); applyUrlState(game.state);
  game.player = null; game.playerDead = false;
  loadRoom(startRoomId(), { newPlayer: true });
  game.mode = 'play'; game.save();
}
function continueGame() {
  const st = loadState(); if (!st) return newGame();
  game.state = st; applyUrlState(st); game.player = null; game.playerDead = false;
  respawnAtWayflame();
}
function toTitle() {
  game.mode = 'title'; titleT = 0; game.player = null; game.boss = null;
  const id = ROOMS[startRoomId()] ? startRoomId() : 'testroom';
  loadRoom(id, { noPlayer: true });
  title.open(hasSave());
}

// ------------------------------------------------------------------ boot
applyUrlState(game.state);
const wantTitle = Q.get('title') === '1' || (!SHOT && !Q.has('room') && !Q.has('x') && !Q.get('autoplay') && !Q.get('bench') && Q.get('title') !== '0');
if (wantTitle) toTitle();
else {
  loadRoom(Q.get('room') || startRoomId(), Q.has('x') ? { x: +Q.get('x'), y: +Q.get('y'), newPlayer: true } : { newPlayer: true });
  game.mode = 'play';
  if (Q.get('map') === '1') { game.mode = 'map'; mapScreen.open(); }
  if (Q.get('pause') === '1') { game.mode = 'pause'; pause.open(); }
}

let viewIdx = Math.max(0, VIEWS.indexOf(renderer.debugView));
window.addEventListener('keydown', (e) => { if (e.code === 'Backquote') { viewIdx = (viewIdx + 1) % VIEWS.length; renderer.debugView = VIEWS[viewIdx]; } });
function resize() { const dpr = window.devicePixelRatio || 1; canvas.width = Math.floor(window.innerWidth * dpr); canvas.height = Math.floor(window.innerHeight * dpr); }
window.addEventListener('resize', resize); resize();

// ------------------------------------------------------------------ per-step update
function simStep(dt) {
  game.prompt = null;
  if (hitstopF > 0) { hitstopF--; scene.particles.update(dt, scene.t); return; }
  scene.update(dt);
  game.enemies = game.enemies.filter((e) => !e.dead || (e.cfg && e.cfg.boss && e.dying && !e.gone));
  if (game.player && !game.playerDead) {
    combat.step(game.enemies);
    if (typeof game.player.hp === 'number' && !game.playerDead) { game.state.hp = Math.min(game.player.hp, game.state.maxHp); if (game.state.hp <= 0) die(); }
    if (!game.playerDead && !checkDoors()) checkHazards();
  }
  for (const f of game.flareEvents) f.t -= dt;
  game.flareEvents = game.flareEvents.filter((f) => f.t > 0);
  if (game.boss && (game.boss.dead && !game.boss.dying)) game.boss = null;
  game.state.playTime += dt;
}

function update(dt) {
  input.update(dt);
  doorCooldown -= dt;
  updateFade(dt);
  if (flash) { flash.t -= dt; renderer.flash = flash.t > 0 ? 0.35 : 0; renderer.flashColor = flash.c; if (flash.t <= 0) flash = null; } else renderer.flash = 0;
  game.hud.update(dt);
  renderer.dim += ((game.mode === 'pause' ? 1 : 0) - renderer.dim) * Math.min(1, dt * 12);
  switch (game.mode) {
    case 'title': {
      titleT += dt;
      scene.update(dt);
      const b = scene.bounds, sp = scene.spawns.default || [b.w / 2, b.h];
      const u = 0.5 - 0.5 * Math.cos(titleT * 0.045);
      camera.x = b.x + Math.max(0, b.w - 480) * u; camera.y = Math.max(b.y, Math.min(b.y + b.h - 270, sp[1] - 190));
      if (fade) break;
      const act = title.update(dt, input);
      if (act === 'new') { audio.sfx('pickup'); startFade(0.6, 0.5, newGame, 0.2); }
      if (act === 'continue') { audio.sfx('pickup'); startFade(0.6, 0.5, continueGame, 0.2); }
      return;
    }
    case 'pause': {
      const act = pause.update(dt, input);
      if (act === 'resume') game.mode = 'play';
      if (act === 'map') { game.mode = 'map'; mapScreen.open(); }
      if (act === 'quit') { game.save(); startFade(0.4, 0.5, toTitle, 0.1); game.mode = 'play-frozen'; }
      return;
    }
    case 'play-frozen': return;
    case 'map': {
      mapScreen.update(dt, input);
      if (input.pressed('map') || input.pressed('pause') || input.pressed('confirm')) game.mode = 'play';
      return;
    }
    case 'textbox': {
      textBox.t += dt;
      if (input.pressed('up') || input.pressed('confirm') || input.pressed('jump') || input.pressed('attack')) {
        if (!textBox.done) textBox.t = 1e3; else { textBox = null; game.mode = 'play'; }
      }
      scene.particles.update(dt, scene.t);
      return;
    }
    case 'cinematic': {
      cine.t += dt;
      const k = Math.sin(Math.min(1, cine.t / cine.dur) * Math.PI);
      renderer.env.bloom = { threshold: cine.bloom.threshold * (1 - 0.25 * k), strength: cine.bloom.strength + 0.5 * k };
      scene.particles.update(dt, scene.t); scene.t += dt;
      if (game.player) game.player.update(dt, scene);
      if (Math.random() < 0.6) scene.particles.emit('ember', cine.x + (Math.random() - 0.5) * 30, cine.y + 10, 1, { vy: [-70, -30] });
      if (cine.t >= cine.dur) { renderer.env.bloom = cine.bloom; cine = null; game.mode = 'play'; }
      camera.update(camTarget(), dt);
      return;
    }
    case 'dying': {
      death.t += dt;
      if (hitstopF > 0) hitstopF--; else scene.update(dt);
      camera.update(camTarget(), dt);
      return;
    }
  }
  // ---- play
  if (!fade && input.pressed('pause')) { game.mode = 'pause'; pause.open(); return; }
  if (!fade && input.pressed('map')) { game.mode = 'map'; mapScreen.open(); return; }
  if (fadeBlocksSim()) { scene.particles.update(dt, scene.t); return; }
  simStep(dt);
  if (game.player) camera.update(camTarget(), dt);
}

// ------------------------------------------------------------------ render
function render(alpha) {
  renderer.begin(camera.view, scene.t);
  scene.draw(game.mode === 'play' && hitstopF > 0 ? 1 : alpha);
  if (cine) {
    const k = Math.sin(Math.min(1, cine.t / cine.dur) * Math.PI);
    renderer.light({ x: cine.x, y: cine.y, color: [1, 0.85, 0.6], radius: 50 + 120 * k, intensity: 0.8 * k, z: 30, halo: 0.6, shadow: true, k: 12 });
  }
  const ui = !SHOT || Q.get('title') === '1' || Q.get('hud') === '1';
  if (ui) {
    const m = game.mode;
    if (m === 'title') title.draw(renderer);
    else {
      if (game.player && m !== 'map' && !game.playerDead) game.hud.draw(renderer);
      if (m === 'pause') pause.draw(renderer);
      if (m === 'map') mapScreen.draw(renderer);
      if (m === 'textbox' && textBox) textBox.done = game.hud.drawTextBox(renderer, textBox);
      if (m === 'dying' && death && death.t > 0.7) {
        const a = Math.min(1, (death.t - 0.7) / 0.5);
        drawText(renderer, 'THE FLAME GUTTERS', 240, 124, { scale: 2, align: 'center', color: [0.9, 0.55, 0.3, a], shadow: [0, 0, 0, a] });
      }
    }
  }
  renderer.render();
  if (!SHOT && DEBUG) {
    const s = loop.stats, r = renderer.stats;
    hudEl.textContent = `${s.fps.toFixed(0)} fps  cpu ${s.frameMs.toFixed(2)} ms (upd ${s.updateMs.toFixed(2)} / rnd ${s.renderMs.toFixed(2)})\n` +
      `draws ${r.drawCalls}  quads ${r.quads}  lights ${r.lights}  particles ${scene.particles.list.length}\n` +
      `view ${renderer.debugView || 'final'} (\` to cycle)  scale ${renderer.scale}x  load ${scene.loadMs.toFixed(0)} ms  atlas ${renderer.atlas.pages.length}p\n` +
      `room ${game.roomId}  mode ${game.mode}  ` + (game.player ? `player ${game.player.body.x},${game.player.body.y}  ` : '') + `cam ${camera.x.toFixed(1)},${camera.y.toFixed(1)}  enemies ${game.enemies.length}`;
  }
}

const loop = new Loop({ update, render });
if (SHOT) { loop.noBlurPause = true; hudEl.style.display = 'none'; }
if (!DEBUG) hudEl.textContent = '';

// ?bench=N : synchronous GPU-timed benchmark of N rendered frames (gl.finish per frame)
if (Q.get('bench')) {
  const N = +Q.get('bench') > 1 ? +Q.get('bench') : 120, gl = renderer.gl;
  for (let i = 0; i < 10; i++) { renderer.begin(camera.view, i / 60); scene.draw(1); renderer.render(); }
  gl.finish();
  const t0 = performance.now(); let tu = 0;
  for (let i = 0; i < N; i++) {
    const a = performance.now(); scene.update(1 / 60); tu += performance.now() - a;
    render(1); gl.finish();
  }
  const ms = (performance.now() - t0) / N;
  const msg = `BENCH ${N} frames: ${ms.toFixed(2)} ms/frame (update ${(tu / N).toFixed(2)} ms) draws ${renderer.stats.drawCalls} quads ${renderer.stats.quads} lights ${renderer.stats.lights} canvas ${canvas.width}x${canvas.height}`;
  console.log(msg); document.title = msg; hudEl.style.display = 'block'; hudEl.textContent = msg;
}
// ?autoplay=1 : deterministic scripted-input smoke test (run right, jump, run left) stepped at 60 Hz.
if (Q.get('autoplay')) {
  const script = [[0, 'right', true], [0.5, 'jump', true], [0.75, 'jump', false], [1.6, 'right', false], [1.7, 'left', true], [2.0, 'jump', true], [2.1, 'jump', false], [2.6, 'left', false]];
  let k = 0, minY = 1e9, maxX = -1e9, lands = 0, wasG = true;
  const b = game.player.body, y0 = b.y, x0 = b.x;
  for (let i = 0; i < 60 * 3.2; i++) {
    const t = i / 60;
    while (k < script.length && script[k][0] <= t) { const [, a2, v] = script[k++]; if (v && !input.keys[a2]) input.pressTime[a2] = input.time + 1 / 60; input.keys[a2] = v; }
    update(1 / 60);
    const bb = game.player.body;
    minY = Math.min(minY, bb.y); maxX = Math.max(maxX, bb.x);
    if (bb.onGround && !wasG) lands++; wasG = bb.onGround;
  }
  const bb = game.player.body;
  const msg = `AUTOPLAY start=${x0},${y0} end=${bb.x},${bb.y} maxX=${maxX} jumpH=${y0 - minY} lands=${lands} ground=${bb.onGround} room=${game.roomId} hp=${game.state.hp} cam=${camera.x.toFixed(1)},${camera.y.toFixed(1)}`;
  document.title = msg; console.log(msg); hudEl.style.display = 'block'; hudEl.textContent = msg;
}
// ?warp=T : run T seconds of simulation synchronously at boot (headless Chrome barely ticks rAF), optionally
// driven by ?script=action@t0-t1,... (e.g. right@0-2,jump@0.5-0.7,up@3-3.1). Reports into document.title.
if (Q.get('warp')) {
  const T = +Q.get('warp'), script = (Q.get('script') || '').split(',').filter(Boolean).map((s) => { const [a, r] = s.split('@'); const [t0, t1] = r.split('-').map(Number); return { a, t0, t1 }; });
  for (let i = 0; i < Math.round(T * 60); i++) {
    const t = i / 60;
    for (const a of new Set(script.map((sc) => sc.a))) {
      const on = script.some((sc) => sc.a === a && t >= sc.t0 && t < sc.t1);
      if (on && !input.keys[a]) input.pressTime[a] = input.time + 1 / 60;
      input.keys[a] = on;
    }
    update(1 / 60);
  }
  const p = game.player;
  document.title = `WARP ${T}s room=${game.roomId} mode=${game.mode} psel=${pause.sel} hp=${game.state.hp}/${game.state.maxHp} embers=${game.state.embers} ` + (p ? `pos=${p.body.x},${p.body.y} ` : '') + `abil=${Object.entries(game.state.abilities).filter(([, v]) => v).map(([k]) => k).join('+')} visited=${[...game.state.visited].join('+')}`;
}
if (Q.get('probe')) setInterval(() => { document.title = `PROBE t=${scene.t.toFixed(2)} frames=${loop.frame} mode=${game.mode} paused=${loop.paused} room=${game.roomId}`; }, 250);
window.__verdigris = { game, renderer, scene, camera, loop, input, audio, loadRoom, ROOMS, update, render };
loop.start();
