// LIBÉRATION — Paris, août 1944. An original run-and-gun: two Resistance fighters, seven missions, Montmartre to the Eiffel Tower.
import { G, W, H, GROUND, propTop, addScore } from './world.js?v=17';
import { selectHero, setupRush, nextMission, recordRun, tourInput, drawTour } from './tour.js?v=17';
import { loadAll, spr } from './assets.js?v=17';
import { initAudio, music, stopMusic, toggleMute, voice, setRoom, sfx, audioState, tapMix } from './audio.js?v=17';
import { IN, poll, sys, setP2, p2Joined, setupTouch } from './input.js?v=17';
import { TYPES } from './types.js?v=17';
import { updateParts, drawParts, shadow } from './fx.js?v=17';
import { updateProps, drawProps } from './props.js?v=17';
import { updatePending, updateBullets, drawBullets } from './combat.js?v=17';
import { newPlayer, updatePlayer, drawPlayer } from './player.js?v=17';
import { drawMachinery } from './enemies.js?v=17';
import { MISSIONS, buildMission, spawn, drawBackground } from './missions.js?v=17';
import { drawHUD, drawTitle, drawTally, drawOver, drawEnding } from './hud.js?v=17';
import { drawTextC } from './font.js?v=17';
import { holdSummit, drawWater } from './events.js?v=17';
import { prepareStage, tickStage, drawStage, drawCrowd, lineUp } from './stage.js?v=17';
import { finishMission, saveAlbum, updateDoor, roomStep, drawRoom, roomLabels, drawDoor, doorLabel } from './album.js?v=17';
import { Dual, initGL, present, lightCount } from './lighting.js?v=17';

// the world is drawn into albedo + normal canvases and lit in WebGL; HUD and screens go to an unlit ui canvas.
// ?light=0 (or no WebGL) draws straight to the page canvas as before.
const cv = document.getElementById('game'); cv.width = W; cv.height = H;
const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); x.imageSmoothingEnabled = false; return x; };
let lit = false;
try { lit = !/[?&]light=0/.test(location.search) && initGL(cv); } catch (e) { console.warn('lighting off:', e); }
let actx, nctx, ui, world;
if (lit) { actx = mk(); nctx = mk(); ui = mk(); world = new Dual(actx, nctx); }
else { actx = ui = world = cv.getContext('2d'); actx.imageSmoothingEnabled = false; }
const ctx = ui; G.ctx = world;
function fit() {
  const r = Math.min(innerWidth / W, innerHeight / H), s = Math.floor(r);
  const fs = s >= 1 && s / r > 0.8 ? s : r; // whole-pixel scale unless it would waste the screen
  cv.style.width = W * fs + 'px'; cv.style.height = H * fs + 'px';
}
addEventListener('resize', fit); fit();

const SHEETS = ['stride', 'pageant', 'encore', 'cast', 'city', 'street', 'motion', 'lucien', 'josette', 'lucien_heavy', 'lucien_shotgun', 'lucien_rocket', 'josette_heavy', 'josette_shotgun', 'josette_rocket', 'soldier', 'sidecar', 'truck', 'traction', 'traction_empty', 'draisine', 'destr', 'items2', 'fire', 'portraits',
  'enemy_b', 'officer', 'hostage', 'tank', 'items', 'props', 'enemy_run', 'decks', 'pedestrians', 'bursts', 'smoke', 'dust', 'impact', 'muzzle'];
const IMAGES = ['station', 'shaft', 'notes', 'plan', 'summit', 'room0', 'room1', 'room2', 'room3', 'room4', 'room5', 'room6', 'roofs', 'yard', 'vault', 'tour', 'cellar', 'bg_far', 'bg_street', 'seine', 'wharf', 'ground2', 'metro_bg', 'metro_ground', 'title'];

let mode = 'title', titleT = 0, paused = false;
// Preserve press edges through impact freezes. Held inputs still come from the latest poll.
const frozenPresses = [{}, {}];
function discardPresses() {
  for (const p of G.players) p.jumpBuffer = 0;
  frozenPresses[0] = {}; frozenPresses[1] = {};
}
const T = { clear: 0, tally: 0, over: 0, cont: 0, win: 0 };

function saveHi() { saveAlbum(); }

function startGame(two) {
  initAudio(); mode = 'game'; setP2(two);
  G.players = [newPlayer(0, 60)]; if (two) G.players.push(newPlayer(1, 90));
  G.stats = { rescued: 0, kills: 0 };
  G.players.forEach(selectHero);
  startMission(G.run ? 0 : G.selected);
  voice(two ? 'josette' : 'lucien');
}
function startMission(i) {
  Object.assign(G, { ents: [], bullets: [], parts: [], popups: [], pendingBlasts: [], cam: { x: 0, y: 0 }, boss: null, lockX: null, state: 'play', flash: 0, quake: 0, hitstop: 0 });
  discardPresses(); G.lastVolley = -99; G.shakeLock = 0;
  buildMission(i); prepareStage();
  const m = MISSIONS[i];
  G.banner = { text: m.name, sub: m.sub, t: 0 }; G.mstart = { ...G.stats };
  for (const p of G.players) Object.assign(p, { finishX:null, liftPrize:false, wading:false, kills:0, rescues:0, streak:0, vault:0, dodge:0, x: 60 + p.id * 34, y: -30 - p.id * 20, vx: 0, vy: 0, ground: false, veh: null, dead: 0, inv: 120, winT: 0, moving: false, crouch: false, grace: 0, land: 0, brake: 0, turn: 0, exitT: 0, exitHeld:false, spawnFall:false, jumpBuffer:0, downShot: 0, meleeT: 0, throwT: 0, shootT: 0, fireCd: 0 });
  if(G.run===2)setupRush();
  music(['m1', 'm2', 'm3'][m.sound ?? i]); setRoom(!!m.dark); G.missionT = 0;
}
G.save=saveAlbum;
G.onExtraLife = () => sfx.coin();
G.onBossDown = () => {
  recordRun();
  finishMission(MISSIONS.length);
  if (G.mi === MISSIONS.length - 1) { G.state = 'win'; lineUp(); T.win = 0; music('win'); voice('win'); G.banner = { text: 'PARIS LIBEREE!', sub: '25 AOUT 1944', t: 0, win: true }; saveHi(); }
  else { G.state = 'clear'; T.clear = 0; music('clear'); voice('clear'); }
};
function joinP2() {
  setP2(true);
  const p = newPlayer(1, G.cam.x + 70); G.players.push(selectHero(p));
  G.banner = { text: (p.alt||p.ch)+' REJOINT!', t: 0, small: true }; voice('josette');
}

function updateCamera() {
  const live = G.players.filter(p => p.active && !p.out && !p.dead);
  if (G.state === 'play' && live.length) {
    const lead = Math.max(...live.map(p => p.veh ? p.x + 40 : p.x)), rear = Math.min(...live.map(p => p.x));
    let target = Math.min(G.mission.end - W, lead - (live.some(p => p.vx > 0) ? 176 : 190), rear - 30);
    if (target > G.cam.x) G.cam.x = Math.min(target, G.cam.x + (live.some(p=>p.veh?.model)?3.4:2.2));
  }
  if (G.lockX != null) G.cam.x = G.lockX;
}

function update() {
  poll();
  if (sys.mute) { sys.mute = false; toggleMute(); }
  if (mode === 'title') {
    titleT++; music('title');
    if(!tourInput())return;
    if (titleT > 20 && IN[1].hit.start) startGame(true);
    else if (titleT > 20 && (IN[0].hit.start || IN[0].hit.fire || IN[0].hit.jump)) startGame(false);
    return;
  }
  if (sys.pause) { sys.pause = false; if (G.state === 'play') paused = !paused; }
  if (paused) { discardPresses(); return; }
  if (G.stage.room) { roomStep(); return; }
  // Never swallow alternate input edges on the continue screen if the
  // final player fell during the first beats of a boss defeat.
  const slow = G.state==='play' && !G.reduced && G.boss?.dying>0 && G.boss.dying<32 && (G.slowTick=!G.slowTick);
  if (G.hitstop > 0 || slow) {
    for (const p of G.players) if (!p.dead && !p.out)
      for (const a of ['jump', 'bomb', 'fire', 'exit']) if (IN[p.id].hit[a]) frozenPresses[p.id][a] = true;
    if(G.hitstop)G.hitstop--; return;
  }
  for (let i = 0; i < 2; i++) { Object.assign(IN[i].hit, frozenPresses[i]); frozenPresses[i] = {}; }
  if (G.banner && ++G.banner.t > (G.banner.small ? 65 : G.banner.win ? 190 : 120)) G.banner = null;
  if (G.flash > 0) G.flash--;
  G.frame++;
  const anyFire = IN[0].hit.fire || IN[0].hit.start || IN[1].hit.fire || IN[1].hit.start;

  if (G.state === 'play' && !G.players[1] && IN[1].hit.start) joinP2();
  if (G.state === 'play' && G.players.every(p => p.out)) { G.state = 'over'; T.over = 0; T.cont = G.run ? 0 : 600; recordRun(); music('over'); voice('over'); saveHi(); }
  if (G.state === 'over') {
    T.over++; if (T.cont > 0) T.cont--; if (T.over === 150) voice('cont');
    if (T.over > 40 && T.cont > 0 && anyFire) { // insert coin: back in, score reset
      G.stage.continues = (G.stage.continues || 0) + 1;
      G.state = 'play';
      for (const p of G.players) Object.assign(p, { out: false, lives: 3, score: 0, dead: 0, x: G.cam.x + 70 + p.id * 30, y: -30, vy: 0, spawnFall:true, inv: 150, bombs: 10, weapon: 'smg' });
      music(G.boss ? 'boss' : ['m1', 'm2', 'm3'][G.mission.sound ?? G.mi]);
    } else if (T.cont <= 0 && T.over > 120) { mode = 'title'; titleT = 0; }
    return;
  }
  if (G.state === 'clear') { if (++T.clear > 112 || (T.clear > 24 && anyFire)) { G.state = 'tally'; T.tally = 0; const st = G.mstart; const bonus = (G.stats.rescued - st.rescued) * 500 + (G.stats.kills - st.kills) * 50; for (const p of G.players) if (!p.out) addScore(p, bonus); saveHi(); } }
  if (G.state === 'tally') { T.tally++; if (anyFire || (G.run && T.tally>155)) { if (T.tally > 100) startMission(nextMission()); else T.tally = 145; } return; }
  if (G.state === 'win') { T.win++; if (T.win > 300 && anyFire) { mode = 'title'; titleT = 0; stopMusic(); } }

  updateCamera();
  if (G.state === 'play' && ++G.missionT === 150) voice('go');
  if(!holdSummit())while (G.spawns.length && G.spawns[0].at <= G.cam.x) spawn(G.spawns.shift());
  // a mission without a boss ends when its locked final wave is gone
  if (G.state === 'play' && G.mission.final === 'wave' && G.lockX != null && !G.spawns.length && !G.ents.some(e => TYPES[e.k]?.enemy && !e.dying)) G.onBossDown();

  updateDoor();
  if (G.stage.room) return;
  tickStage(T.win);
  for (const p of G.players) updatePlayer(p);
  for (const e of G.ents) {
    TYPES[e.k]?.update?.(e);
    if (!TYPES[e.k]?.boss && e.x < G.cam.x - 160 && !e.rider && !e.trainGuard) e.dead = true;
  }
  G.ents = G.ents.filter(e => !e.dead);
  updatePending(); updateProps(); updateBullets(); updateParts();
  for (const p of G.popups) p.t++; G.popups = G.popups.filter(p => p.t < 50);
  if (G.quake > 0) G.quake--;
  G.cam.y = !G.reduced && G.quake > 0 ? ((G.quake >> 1) % 2 ? 2 : -1) : 0; // fixed vertical jolt, no random shake
}

function drawShadows() {
  for (const p of G.players) if (p.active && !p.out && !(p.dead > 80) && p.veh?.model!=='launch') shadow(p.x, p.y, p.veh ? 50 : p.ground && p.dead ? 22 : 14, p.veh?GROUND:p.ground?p.y:propTop(p.x,p.y));
  for (const e of G.ents) {
    if (e.delay > 0 || e.k === 'mg') continue;
    const T0 = TYPES[e.k];
    if (T0?.shadow) { const [x, r] = T0.shadow(e); shadow(x, e.y, r, GROUND); }
    else if (e.k === 'sidecar') shadow(e.x, e.y, 46, GROUND + 2);
    else if (e.k === 'truck') shadow(e.x, e.y, 76, GROUND + 2);
    else if (e.k === 'traction' && !e.rider && e.model!=='launch') shadow(e.x, e.y, 50, GROUND);
    else if (T0?.enemy) shadow(e.x, e.y, e.dying && e.ground ? 24 : 13, propTop(e.x, e.y - 4));
    else if (e.k === 'hostage') shadow(e.x, e.y, 13, propTop(e.x, e.y - 4));
    else if (e.k === 'item') shadow(e.x, e.y, 9, propTop(e.x, e.y - 4));
    else if (e.k === 'grenade' || e.k === 'molotov') shadow(e.x, e.y, 4, propTop(e.x, e.y - 4));
  }
}
// troops climbing out of a truck walk behind it until they come round its bonnet
const behindTruck = e => e.behind && !e.behind.dead && !e.dying && e.x > e.behind.x - 92 && e.x < e.behind.x + 96;
const isBack = e => { const t = TYPES[e.k]; return t?.back || t?.behindProps || t?.boss || e.k === 'truck'; };
function render() {
  if (lit) { nctx.setTransform(1, 0, 0, 1, 0, 0); nctx.globalAlpha = 1; nctx.fillStyle = '#8080ff'; nctx.fillRect(0, 0, W, H); ui.clearRect(0, 0, W, H); }
  if (mode === 'title') { G.ctx = ui; drawTitle(titleT); drawTour(titleT); G.ctx = world; if (lit) present(actx.canvas, nctx.canvas, ui.canvas, 'unlit'); return; }
  G.ctx = world;
  if (G.stage.room) {
    drawRoom(); G.ctx = ui; roomLabels(ui);
    if (lit) present(actx.canvas,nctx.canvas,ui.canvas,'day');
    return;
  }
  drawBackground(); drawStage(); drawDoor();
  drawProps(true);
  drawParts(false);

  for (const e of G.ents) if (behindTruck(e)) TYPES[e.k].draw(e);
  for (const e of G.ents) if (isBack(e)) TYPES[e.k].draw(e);
  if(G.boss&&!G.boss.dead)drawMachinery(G.boss);
  drawProps(false);
  drawShadows();
  for (const e of G.ents) if (!isBack(e) && !behindTruck(e) && TYPES[e.k]?.draw && !(e.k === 'traction' && (e.rider||e.model==='launch'))) TYPES[e.k].draw(e);
  if(G.state==='win')drawCrowd();
  // On overlapping jumps the nearer pair of feet belongs in front.
  const players=G.players.length===2 && G.players[0].y>G.players[1].y?[G.players[1],G.players[0]]:G.players;
  for(const p of players){if(p.veh && p.veh.model!=='launch')TYPES.traction.draw(p.veh);drawPlayer(p)}
  for(const v of G.ents)if(v.model==='launch')TYPES.traction.draw(v);
  drawWater(); drawBullets(); drawParts(true);
  G.ctx = ui;
  if (!G.reduced && G.flash > 0) { ctx.fillStyle = `rgba(255,244,214,${0.18 * G.flash})`; ctx.fillRect(0, 0, W, H); }
  drawHUD(T.clear); doorLabel(ui);
  if (G.state === 'tally') drawTally(T.tally, G.mission, MISSIONS[nextMission()]?.name);
  if (G.state === 'over') drawOver(T.over, T.cont);
  if (G.state === 'win') drawEnding(T.win);
  if (paused) drawTextC(ctx, 'PAUSE', W / 2, 120, '#fff', 3);
  G.ctx = world;
  if (lit) present(actx.canvas, nctx.canvas, ui.canvas, window.__lib.scene || G.mission.light || 'day');
}

let last = 0, acc = 0;
function loop(t) {
  const k = window.__lib.speed || 1; // tests can fast-forward
  acc += Math.min(100, t - last) * k; last = t;
  while (acc >= 1000 / 60) { update(); acc -= 1000 / 60; }
  render();
  requestAnimationFrame(loop);
}

// test hooks for automated checks
window.__lib = {
  G, get players() { return G.players; }, get ents() { return G.ents; }, get cam() { return G.cam; }, get state() { return G.state; }, get mode() { return mode; },
  start(two = false) { startGame(two); }, mission(i) { startMission(i); },
  warp(x) { G.cam.x = x; G.spawns = G.spawns.filter(s => s.at >= x - 60 || s.lock || s.type === 'mill' || s.type === 'walker' || s.type === 'tank' || s.type === 'draisine'); for (const p of G.players) { p.x = x + 80 + p.id * 30; p.y = -20; } },
  god() { for (const p of G.players) { p.god = true; p.inv = 0; } },
  get p2() { return p2Joined; }, speed: 1, get lit() { return lit; }, lights: () => lightCount(), scene: null, audio: () => audioState(),
  record(ms) { return new Promise(ok => { const r = new MediaRecorder(tapMix()), ch = []; r.ondataavailable = e => ch.push(e.data); r.onstop = () => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.readAsDataURL(new Blob(ch, { type: r.mimeType })); }; r.start(); setTimeout(() => r.stop(), ms); }); },
};

G.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches || new URLSearchParams(location.search).has('calm');
setupTouch();
loadAll(SHEETS, IMAGES).then(() => { G.mission = MISSIONS[0]; requestAnimationFrame(t => { last = t; loop(t); }); })
  .catch(err => { ctx.fillStyle = '#fff'; ctx.font = '10px monospace'; ctx.fillText('Failed to load: ' + err.message, 10, 20); console.error(err); });
