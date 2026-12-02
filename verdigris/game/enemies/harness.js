// game/enemies/harness.js — shared bootstrap for the enemy test page and lineup (owner: enemies).
// Builds renderer/loop/input/audio/camera/scene, a stub `game` object matching docs/CONTRACTS.md,
// a controllable test dummy (placeholder player + attack + hurt) and a tiny combat bus.

import { Renderer } from '../../engine/renderer.js';
import { Loop } from '../../engine/loop.js';
import { Input } from '../../engine/input.js';
import { Audio } from '../../engine/audio.js';
import { Camera } from '../../engine/camera.js';
import { Scene } from '../../engine/scene.js';
import { overlap } from '../../engine/physics.js';
import '../props.js';
import { PlaceholderPlayer } from '../placeholder-player.js';
import { Wren } from '../player/wren.js';

export const Q = new URLSearchParams(location.search);

// ---------------------------------------------------------------- test dummy (Wren stand-in)
export class TestPlayer extends PlaceholderPlayer {
  constructor(gl, x, y, game) {
    super(gl, x, y); this.game = game; this.hp = this.maxHp = 5; this.invuln = 0; this.atkT = -1; this.combo = 0; this.swing = 0; this.lock = 0;
    this.lanternRadius = 70; this.god = Q.get('god') === '1';
  }
  update(dt, scene) {
    const g = this.game, inp = g.input;
    if (this.invuln > 0) this.invuln -= dt;
    if (this.lock > 0) { this.lock -= dt; const b = this.body; b.vy = Math.min(330, b.vy + 1280 * dt); scene.physics.moveBody(b, dt); b.vx *= 0.9; return; }
    if (Q.get('autohit')) { // walk to the nearest hurt box, jump if it is above
      let best = null, bd = 1e9; const c = this.center;
      for (const e of scene.entities) if (e !== this && e.hurtBoxes) for (const h of e.hurtBoxes) { const d = Math.abs(h.x + h.w / 2 - c.x) + Math.abs(h.y + h.h / 2 - c.y) * 0.5; if (d < bd) { bd = d; best = h; } }
      inp.keys.left = inp.keys.right = false;
      if (best) { const gap = c.x < best.x ? best.x - c.x : c.x > best.x + best.w ? c.x - best.x - best.w : 0; if (gap > 12) inp.keys[c.x < best.x ? 'right' : 'left'] = true; if (best.y + best.h < this.body.y - 4 && this.body.onGround && Math.random() < 0.05) inp.pressTime.jump = inp.time; inp.keys.jump = best.y + best.h < this.body.y; }
    }
    super.update(dt, scene, inp, g.audio);
    if (this.atkT >= 0) { this.atkT += dt; if (this.atkT > 0.3) this.atkT = -1; }
    if (Q.get('autohit') && this.atkT < 0 && (this.autoT = (this.autoT || 0) + dt) > 0.3) { this.autoT = 0; inp.pressTime.attack = inp.time + 0.05; const e = scene.entities.find((q) => q !== this && !q.dead); if (e) this.facing = Math.sign(e.cx - this.center.x) || 1; }
    if (inp.pressed('attack', 0.1) && this.atkT < 0) { this.atkT = 0; this.swing++; this.combo = (this.combo + 1) % 3; g.audio.sfx('slash'); }
  }
  get attackBoxes() {
    if (this.atkT < 0.05 || this.atkT > 0.12) return [];
    const b = this.body, f = this.facing;
    return [{ x: f > 0 ? b.x + b.w : b.x - 22, y: b.y - 2, w: 22, h: 18, damage: 1, kind: this.combo === 2 ? 'finisher' : 'slash', id: this.swing }];
  }
  get hurtBox() { const b = this.body; return { x: b.x + 1, y: b.y + 4, w: 6, h: 14 }; }
  hurt(amount, fromX) {
    if (this.invuln > 0 || this.god) return false;
    this.hp -= amount; this.invuln = 1.0; this.lock = 0.2;
    const d = Math.sign(this.center.x - fromX) || 1; this.body.vx = 160 * d; this.body.vy = -140;
    this.game.audio.sfx('hurt'); this.game.hitstop(10); this.game.shake(0.4); this.game.flash([1, 0.3, 0.2], 0.05);
    if (this.hp <= 0) this.hp = this.maxHp;
    return true;
  }
  draw(r, alpha) {
    if (this.invuln > 0 && Math.floor(this.invuln * 15) % 2) return;
    super.draw(r, alpha);
    if (this.atkT >= 0.03 && this.atkT < 0.16) { // slash arc
      const b = this.body, f = this.facing, cx = b.x + 4 + f * 12, cy = b.y + 7;
      for (let i = 0; i < 9; i++) { const a = -1.2 + i * 0.3; r.rect(Math.round(cx + f * Math.cos(a) * 11), Math.round(cy + Math.sin(a) * 10), 1, 1, [0.9, 0.95, 0.95, 1], { emissive: 1.5, z: 12 }); }
    }
  }
}

// ---------------------------------------------------------------- bootstrap
export function boot(room, { onFrame, fixedCam, noPlayer, spawn } = {}) {
  const canvas = document.getElementById('game');
  const errBox = document.getElementById('err');
  const showErr = (m) => { if (!errBox) return; errBox.style.display = 'block'; errBox.textContent += m + '\n'; document.title = 'ERR ' + m.slice(0, 80); };
  window.addEventListener('error', (e) => showErr(String(e.message || e.error) + ' ' + (e.filename || '') + ':' + (e.lineno || '')));
  window.addEventListener('unhandledrejection', (e) => showErr('Promise: ' + (e.reason && (e.reason.stack || e.reason.message) || e.reason)));
  const renderer = new Renderer(canvas, { width: 480, height: 270, debug: Q.get('debug') && Q.get('debug') !== '1' ? Q.get('debug') : null });
  const input = new Input(), audio = new Audio(), camera = new Camera(480, 270), scene = new Scene(renderer);
  input.onFirstInput = () => audio.unlock();
  scene.load(room);
  let hitstop = 0, flashT = 0, flashC = [1, 1, 1];
  const bossBar = document.getElementById('boss');
  const game = {
    gl: renderer.gl, renderer, scene, input, audio, camera, particles: scene.particles,
    state: { abilities: { dash: true, hook: true, cling: true, flare: true, updraft: true }, hp: 5, maxHp: 5, embers: 0, heartShards: 0, visited: new Set(), flags: {}, wayflame: null },
    hitstop(f) { hitstop = Math.max(hitstop, f); }, shake(t) { camera.addTrauma(t); },
    spawnEmbers(x, y, n) { scene.particles.emit('ember', x, y, n * 3, { vy: [-60, -20], spread: 6 }); game.state.embers += n; },
    boss: null, bossStart(b) { game.boss = b; if (bossBar) bossBar.style.display = 'block'; },
    bossDefeated(id) { game.state.flags['boss:' + id] = true; setTimeout(() => { if (bossBar) bossBar.style.display = 'none'; }, 1500); },
    grantAbility() {}, flash(c, t) { flashC = c; flashT = t; },
    debugBoxes: Q.get('hb') === '1',
  };
  const sp = spawn || scene.spawns.default;
  // the REAL Wren is the default player / scale bar; the stick TestPlayer is kept for ?autohit=1 and ?wren=0
  const useWren = !Q.get('autohit') && Q.get('wren') !== '0';
  if (!noPlayer) {
    const P = useWren ? new Wren(renderer.gl, sp[0], sp[1], game) : new TestPlayer(renderer.gl, sp[0], sp[1], game);
    if (useWren && Q.get('god') === '1') { const h = P.hurt.bind(P); P.hurt = (a, x, o) => { const r = h(0, x, o); return r; }; }
    game.player = scene.player = scene.addEntity(P);
  }
  game.isWren = useWren;
  camera.setBounds(scene.bounds.x, scene.bounds.y, scene.bounds.w, scene.bounds.h);
  const camTarget = () => fixedCam ? { x: fixedCam[0], y: fixedCam[1], vx: 0, vy: 0, facing: 1, onGround: true }
    : { ...game.player.center, vx: game.player.body.vx, vy: game.player.body.vy, facing: game.player.facing, onGround: game.player.body.onGround };
  camera.snap(camTarget());
  if (fixedCam) { camera.update = function () { this.x = fixedCam[0] - 240; this.y = fixedCam[1] - 135; }; camera.x = fixedCam[0] - 240; camera.y = fixedCam[1] - 135; Object.defineProperty(camera, 'view', { get() { return { x: this.x, y: this.y }; } }); }

  const hitLog = new Map();
  function combat() {
    const p = game.player; if (!p) return;
    if (p.isDead && p.deathT > 1.5 && p.respawn) { p.respawn(sp[0], sp[1]); game.state.hp = game.state.maxHp; }
    const atk = game.isWren ? [] : p.attackBoxes; // Wren resolves her own hits
    for (const e of scene.entities) {
      if (e === p || !e.hurtBoxes) continue;
      if (atk.length && !e.dying) {
        for (const a of atk) {
          if (hitLog.get(e) === a.id) continue;
          const hb = e.hurtBoxes.find((h) => overlap(a, h));
          if (hb) { hitLog.set(e, a.id); e.hit(a.damage, p.center.x, a.kind, hb); break; }
        }
      }
      if (e.attackBoxes && p.hurt) {
        const hb = p.hurtBox;
        for (const a of e.attackBoxes) if (overlap(a, hb)) { p.hurt(a.damage || 1, a.x + a.w / 2, {}); break; }
      }
    }
  }
  function step(dt) {
    input.update(dt);
    if (hitstop > 0) { hitstop--; scene.particles.update(dt, scene.t); return; }
    scene.update(dt);
    combat();
    camera.update(camTarget(), dt);
    if (flashT > 0) flashT -= dt;
  }
  function render(alpha) {
    renderer.begin(camera.view, scene.t);
    scene.draw(alpha);
    if (flashT > 0) renderer.rect(camera.view.x - 2, camera.view.y - 2, 490, 280, [flashC[0], flashC[1], flashC[2], 0.3], { pass: 'fg', z: 99, emissive: 0.5 });
    renderer.render();
    if (bossBar && game.boss) {
      const b = game.boss;
      bossBar.innerHTML = `<div class="nm">${b.name}${b.phase ? ' · phase ' + b.phase : ''}</div><div class="bar"><i style="width:${Math.max(0, b.hp / b.maxHp * 100)}%"></i></div>`;
    }
    onFrame && onFrame(game);
  }
  function resize() { const dpr = window.devicePixelRatio || 1; canvas.width = Math.floor(window.innerWidth * dpr); canvas.height = Math.floor(window.innerHeight * dpr); }
  window.addEventListener('resize', resize); resize();
  const loop = new Loop({ update: step, render });
  loop.noBlurPause = true;
  game.loop = loop; game.step = step;
  window.__verdigris = game;
  return game;
}

// Pre-simulate `sec` seconds synchronously (deterministic screenshots), then optionally freeze.
export function presim(game, sec, freeze) {
  for (let i = 0; i < Math.round(sec * 60); i++) game.step(1 / 60);
  if (freeze) game.loop.update = () => {};
}
