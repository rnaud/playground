// game/player/test.js — standalone harness: engine + game/testroom.js + Wren with a stub `game`.
// URL: ?abilities=all | dash,hook,cling,flare,updraft (default all)  ?x=&y= spawn
//      ?demo=run|jump|attack|combo|dash|wall|hook|flare|pogo|hurt|updraft &at=<s>  scripted input,
//        simulated synchronously to `at` seconds then frozen (deterministic screenshots)
//      ?lineup=1  row of Wrens frozen in key poses (in-game lighting check)   ?shot=1 no HUD
import { Renderer } from '../../engine/renderer.js';
import { Loop } from '../../engine/loop.js';
import { Input } from '../../engine/input.js';
import { Audio } from '../../engine/audio.js';
import { Camera } from '../../engine/camera.js';
import { Scene } from '../../engine/scene.js';
import '../props.js';
import { testroom } from '../testroom.js';
import { Wren } from './wren.js';

const Q = new URLSearchParams(location.search);
const SHOT = Q.get('shot') === '1';
const canvas = document.getElementById('game'), hud = document.getElementById('hud'), flashEl = document.getElementById('flash');
const errBox = document.getElementById('err');
const showErr = (m) => { errBox.style.display = 'block'; errBox.textContent += m + '\n'; document.title = 'ERR ' + m.slice(0, 80); };
window.addEventListener('error', (e) => showErr(String(e.message || e.error) + ' @' + (e.filename || '').split('/').pop() + ':' + e.lineno));
window.addEventListener('unhandledrejection', (e) => showErr('Promise: ' + (e.reason && e.reason.stack || e.reason)));

const renderer = new Renderer(canvas, { width: 480, height: 270, debug: Q.get('debug') || null });
const input = new Input(), audio = new Audio(), camera = new Camera(480, 270), scene = new Scene(renderer);
input.onFirstInput = () => audio.unlock();
scene.load(testroom);

const ALL = ['dash', 'hook', 'cling', 'flare', 'updraft'];
const ab = Q.get('abilities') || 'all';
const abilities = Object.fromEntries(ALL.map((k) => [k, ab === 'all' || ab.split(',').includes(k)]));
const state = { abilities, hp: 5, maxHp: 5, embers: 0, heartShards: 0, visited: new Set(), flags: {}, wayflame: null };
const game = {
  gl: renderer.gl, renderer, scene, input, audio, camera, state, hitstopFrames: 0, flares: [],
  get particles() { return scene.particles; },
  hitstop(n) { this.hitstopFrames = Math.max(this.hitstopFrames, n | 0); },
  shake(t) { camera.addTrauma(t); },
  spawnEmbers(x, y, n) { scene.particles.emit('ember', x, y, n); },
  flash(color, t) { flashEl.style.transition = 'none'; flashEl.style.background = color; flashEl.style.opacity = 0.3; requestAnimationFrame(() => { flashEl.style.transition = `opacity ${Math.max(0.05, t) * 3}s`; flashEl.style.opacity = 0; }); },
  flareAt(x, y, r) { this.flares.push([x, y, r]); console.log('flareAt', x | 0, y | 0, r); },
  grantAbility(n) { state.abilities[n] = true; },
  bossStart() {}, bossDefeated() {},
  onPlayerDeath() { setTimeout(() => { state.hp = state.maxHp; player.respawn(...scene.spawns.default); }, 600); },
};

// hook rings (test room has none): drawn as small iron rings with a faint cyan glint
scene.hooks = [{ x: 560, y: 118 }, { x: 690, y: 104 }, { x: 330, y: 112 }];
scene.addEntity({
  draw(r) {
    for (const h of scene.hooks) {
      const c = [0.42, 0.46, 0.46, 1], d = [0.16, 0.17, 0.18, 1], hi = [0.75, 0.95, 0.92, 1];
      r.rect(h.x - 2, h.y - 3, 5, 1, c, { z: 5 }); r.rect(h.x - 2, h.y + 3, 5, 1, d, { z: 5 });
      r.rect(h.x - 3, h.y - 2, 1, 5, c, { z: 5 }); r.rect(h.x + 3, h.y - 2, 1, 5, d, { z: 5 });
      r.rect(h.x, h.y - 9, 1, 6, d, { z: 5 }); r.rect(h.x - 2, h.y - 3, 1, 1, hi, { z: 6, emissive: 0.6 });
    }
  },
});
// training dummy: a lamp-post target with hurtBoxes + hit()
class Dummy {
  constructor(x, y) { this.body = { x: x - 5, y: y - 22, w: 10, h: 22 }; this.hp = 4; this.flashT = 0; this.kx = 0; this.dead = false; this.hits = 0; }
  get hurtBoxes() { return [this.body]; }
  get center() { return { x: this.body.x + 5, y: this.body.y + 11 }; }
  hit(dmg, fromX, kind) { this.hp -= dmg; this.hits++; this.flashT = 0.08; this.kx = Math.sign(this.body.x + 5 - fromX) * 3; if (this.hp <= 0) { this.hp = 4; game.spawnEmbers(this.body.x + 5, this.body.y + 4, 4); return true; } return false; }
  update(dt) { this.flashT -= dt; this.kx *= 0.8; }
  draw(r) {
    const b = this.body, x = Math.round(b.x + this.kx), f = this.flashT > 0;
    const c = f ? [1, 1, 1, 1] : [0.2, 0.17, 0.14, 1], c2 = f ? [1, 1, 1, 1] : [0.33, 0.26, 0.18, 1];
    r.rect(x + 4, b.y + 6, 3, 16, c, { z: 4 }); r.rect(x, b.y + 8, 11, 3, c2, { z: 4 }); r.rect(x + 2, b.y, 7, 7, c2, { z: 4 });
    r.rect(x + 4, b.y + 2, 1, 1, [1, 0.5, 0.3, 1], { z: 5, emissive: 2 });
  }
}
const dummy = scene.addEntity(new Dummy(410, 192));

const sp = scene.spawns.default;
const px = Q.has('x') ? +Q.get('x') : sp[0], py = Q.has('y') ? +Q.get('y') : sp[1];
const player = new Wren(renderer.gl, px, py, game);
game.player = player;
scene.addEntity(player);
camera.setBounds(scene.bounds.x, scene.bounds.y, scene.bounds.w, scene.bounds.h);
const camTarget = () => { const c = player.center; return { x: c.x, y: c.y, vx: player.body.vx, vy: player.body.vy, facing: player.facing, onGround: player.body.onGround }; };
camera.snap(camTarget());

// lineup: frozen poses along the bridge
const LINEUP = [['idle', 0], ['run', 0], ['run', 10], ['jump', 6], ['apex', 0], ['fall', 0], ['atk1', 4], ['atk2', 4], ['atk3', 7], ['dash', 0], ['wall', 0], ['hurt', 4], ['flare', 14], ['kneel', 9], ['abilityGet', 30]];
let lineupWrens = [];
if (Q.get('lineup')) {
  player.body.x = 2000; // park the real player off-screen
  LINEUP.forEach(([name, tick], i) => {
    const w = new Wren(renderer.gl, 300 + i * 26, 192, game);
    w.debugClip(name, tick); w.lightScale = name === 'flare' ? 0.3 : 0.12; scene.addEntity(w); lineupWrens.push(w);
  });
}

// ---- scripted demos (deterministic)
const DEMOS = {
  run: [[0, 'right', true]],
  jump: [[0, 'right', true], [0.3, 'jump', true], [0.7, 'jump', false]],
  attack: [[0.1, 'attack', true], [0.12, 'attack', false]],
  combo: [[0.1, 'attack', true], [0.12, 'attack', false], [0.32, 'attack', true], [0.34, 'attack', false], [0.6, 'attack', true], [0.62, 'attack', false]],
  dash: [[0, 'right', true], [0.4, 'dash', true], [0.42, 'dash', false]],
  updraft: [[0.1, 'jump', true], [0.3, 'jump', false], [0.45, 'jump', true], [0.7, 'jump', false]],
  wall: [[0, 'left', true], [0.05, 'jump', true], [0.5, 'jump', false], [0.9, 'jump', true], [1.1, 'jump', false]],
  hook: [[0, 'right', true], [0.2, 'jump', true], [0.4, 'special', true], [0.42, 'special', false], [0.6, 'right', true]],
  flare: [[0.1, 'special', true], [0.12, 'special', false]],
  pogo: [[0.05, 'jump', true], [0.5, 'down', true], [0.55, 'attack', true], [0.57, 'attack', false]],
  hurt: [[0.1, '!hurt', true]],
  death: [[0.1, '!kill', true]],
  kneel: [[0.1, '!kneel', true]],
  ability: [[0.1, '!ability', true]],
  up: [[0.1, 'up', true], [0.12, 'attack', true], [0.14, 'attack', false]],
};
const loop = new Loop({
  update(dt) {
    input.update(dt);
    if (frozen) return;
    if (game.hitstopFrames > 0) { game.hitstopFrames--; scene.particles.update(dt, scene.t); camera.update(camTarget(), dt); return; }
    scene.update(dt);
    if (lineupWrens.length) camera.update({ x: 482, y: 160, vx: 0, vy: 0, facing: 1, onGround: true }, dt);
    else camera.update(camTarget(), dt);
  },
  render(alpha) {
    renderer.begin(camera.view, scene.t);
    scene.draw(frozen ? 1 : alpha);
    renderer.render();
    if (!SHOT) {
      const b = player.body;
      hud.textContent = `Wren test · ${Object.entries(state.abilities).filter(([, v]) => v).map(([k]) => k).join(',')}\n` +
        `arrows move · Z jump · X attack (+up/+down air) · C dash · Shift hook/flare\n` +
        `hp ${state.hp}/${state.maxHp} state ${player.state} clip ${player.clip} pos ${b.x},${b.y} v ${b.vx.toFixed(0)},${b.vy.toFixed(0)} ground ${b.onGround} dummy hits ${dummy.hits} flares ${game.flares.length}`;
    }
  },
});
let frozen = false;
if (Q.get('demo')) {
  const script = (DEMOS[Q.get('demo')] || []).slice(), at = +(Q.get('at') || 1);
  if (Q.get('demo') === 'hurt') { player.body.x = 400; player.px = 400; }
  let k = 0;
  for (let i = 0; i < Math.round(at * 60); i++) {
    const t = i / 60;
    while (k < script.length && script[k][0] <= t) {
      const [, a, v] = script[k++];
      if (a === '!hurt') { player.hurt(1, player.body.x + 20); continue; }
      if (a === '!kill') { state.hp = 1; player.hurt(1, player.body.x + 20); continue; }
      if (a === '!kneel') { player.kneel(); continue; }
      if (a === '!ability') { player.abilityGet('dash'); continue; }
      if (v && !input.keys[a]) input.pressTime[a] = input.time + 1 / 60;
      input.keys[a] = v;
    }
    loop.update(1 / 60);
  }
  frozen = true;
  document.title = `DEMO ${Q.get('demo')} t=${at} state=${player.state} clip=${player.clip} pos=${player.body.x},${player.body.y} v=${player.body.vx | 0},${player.body.vy | 0} hits=${dummy.hits} cam=${Math.round(camera.view.x)},${Math.round(camera.view.y)}`;
}
if (SHOT) { hud.style.display = 'none'; loop.noBlurPause = true; }
function resize() { const d = window.devicePixelRatio || 1; canvas.width = Math.floor(innerWidth * d); canvas.height = Math.floor(innerHeight * d); }
addEventListener('resize', resize); resize();
window.__wren = { player, game, scene, camera, loop, input };
loop.start();
