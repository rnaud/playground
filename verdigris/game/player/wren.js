// game/player/wren.js — Wren, the lamplighter: controller, combat, abilities, procedural pixel rig.
// Contract (docs/CONTRACTS.md):  new Wren(gl, x, y, game)  — x,y = feet position.
//   body (8x18 physics body) · center · facing · hp/maxHp (-> game.state) · invuln · abilities
//   update(dt, scene) · draw(alpha, scene) (also accepts the engine entity form draw(r, alpha, scene))
//   hurt(amount, fromX) · attackBoxes [{x,y,w,h,damage,kind,id}]
// Extra API (optional for systems): hurtBox, isDead, kneel()/stand(), abilityGet(name), respawn(x,y),
//   onAttackHit(target, box, killed), lanternLight, debugClip(name, tick) (pose sheet / screenshots).
// Hit resolution: unless `game.combatBus` is truthy, Wren applies its own attackBoxes to every
//   scene entity exposing `hurtBoxes` + `hit(dmg, fromX, kind)` (once per swing per target).
// Buttons: jump, attack (+up = up-slash, +down in air = pogo slash), dash (Ember Dash),
//   special = Hook Chain when a ring is in range, otherwise Flare.

import { makeBody, T as TILE_T } from '../../engine/physics.js';
import { PixelCanvas, canvasSet, updateSet } from '../../engine/pixel.js';
import { solvePose, WrenSecondary, paintWren, makeMatBuffer, COL } from './rig.js';
import { CLIPS, clipFrame } from './clips.js';
import { Afterimages, FX, sfx, RectUploader, deleteSet } from './fx.js';

// research §8.2 / §8.3 constants (px, px/s, px/s², s)
export const K = {
  run: 120, accel: 1500, decel: 2400, air: 0.7, jump: 289, gRise: 800, gFall: 1280, apexHang: 0.5, apexVy: 40,
  cut: 0.38, maxFall: 330, fastFall: 420, coyote: 7 / 60 /* = 6 airborne frames: first airborne tick already decrements */, buffer: 7 / 60, actBuffer: 6 / 60, corner: 4,
  dashV: 400, dashT: 0.16, dashCd: 0.25, dashExit: 120, dashIframes: 4 / 60, dashFreeze: 2, ledgePop: 4,
  wallSlide: 60, wallStick: 0.1, wjX: 150, wjXn: 90, wjY: 270, wjLock: 0.15, wallCoyote: 0.1,
  updraft: 250, pogo: 260, recoil: 80, recoilT: 5 / 60,
  hookRange: 136, hookCone: 50, ropeMax: 128, ropeMin: 20, hookSpeed: 640, swingG: 900, swingPump: 240, reel: 70,
  releaseBoost: 1.05, releaseUp: 60,
  hurtKx: 160, hurtKy: 140, hurtLock: 0.2, iframes: 1.0, hurtStop: 10,
  flareR0: 70, flareR1: 200, flareUp: 0.25, flareHold: 1.5, flareDown: 0.6, flareCd: 3, flareDmg: 2, flareStun: 1.5,
  attackDmg: 1, chainAfterActive: 4 / 60, comboCd: 12 / 60, lunge: 80, lungeT: 3 / 60, hurtDrag: 0.97, minJumpT: 4 / 60, minJumpFresh: 2 / 60, ledgeNudge: 3,
  inputLockRespawn: 0.25,
};
const CW = 80, CH = 72, OX = 40, OY = 54;    // rig canvas and feet position inside it

export class Wren {
  constructor(gl, x, y, game = {}) {
    this.gl = gl; this.game = game;
    this.body = makeBody(Math.round(x) - 4, Math.round(y) - 18, 8, 18);
    this.facing = 1; this.px = this.body.x; this.py = this.body.y;
    this.state = 'normal'; this.t = 0;
    this.coyote = 0; this.jumpHeld = false; this.airDashes = 1; this.airJumps = 1;
    this.dashT = 0; this.dashCd = 0; this.dashDir = 1; this.ghostTick = 0;
    this.wallDir = 0; this.wallStickT = 0; this.wallCoyote = 0; this.lastWall = 0; this.wjLock = 0; this.wjDir = 0; this.wjT = 0;
    this.attack = null; this.comboStep = -1; this.comboWin = 0; this.attackQueued = false; this.attackSeq = 0;
    this.recoilT = 0; this.recoilDir = 0; this.hurtT = 0; this.invuln = 0;
    this.landT = 0; this.turnT = 0; this.dashEndT = 0; this.flareCd = 0; this.flareT = -1; this.flareAt = null;
    this.hook = null; this.cutscene = null; this.isDead = false; this.deathT = 0;
    this.lastSafe = { x: this.body.x, y: this.body.y };
    this.clip = 'idle'; this.ticks = 0; this.frameIdx = -1; this.pose = CLIPS.idle.frames[0];
    this.sec = new WrenSecondary();
    this.pc = new PixelCanvas(CW, CH); this.mat = makeMatBuffer(this.pc);
    this.set = gl ? canvasSet(gl, this.pc) : null;
    this.sprite = this.set ? { set: this.set, x: 0, y: 0, w: CW, h: CH } : null;
    this.ghosts = new Afterimages(gl, CW, CH, 5);
    this.uploader = new RectUploader(CW, CH);
    this.lanternWorld = [x, y - 8]; this.handWorld = [x, y - 8];
    this.J = solvePose(this.pose);
    this.lightScale = 1; this._vel = [0, 0];
    this.usesHazardRespawn = true;   // Wren calls game.hazardRespawn() herself (systems skips its wrapper)
    this.jumpT = 1; this.airT = 0; this.lungeT = 0; this.atkCd = 0; this.inputLock = 0; this.dirty = true; this.sig = '';
  }

  // ---------------------------------------------------------------- contract accessors
  get abilities() { const s = this.game.state; return (s && s.abilities) || this._abil || (this._abil = {}); }
  get hp() { return this.game.state ? this.game.state.hp : (this._hp ?? (this._hp = 5)); }
  set hp(v) { if (this.game.state) this.game.state.hp = v; else this._hp = v; }
  get maxHp() { return this.game.state ? this.game.state.maxHp : 5; }
  get center() { return { x: this.body.x + 4, y: this.body.y + 9 }; }
  get feet() { return { x: this.body.x + 4, y: this.body.y + 18 }; }
  get hurtBox() { const b = this.body; return { x: b.x + 1, y: b.y + 4, w: 6, h: 14 }; }   // research §8.1: 6x14, lower
  get attackBoxes() {
    const a = this.attack; if (!a || !a.box) return [];
    return [a.box];
  }
  get lanternLight() { return { x: this.lanternWorld[0], y: this.lanternWorld[1], radius: this._lightR || K.flareR0 }; }

  // ---------------------------------------------------------------- public actions (systems)
  hurt(amount = 1, fromX = null, opts = {}) {
    if (this.isDead || (this.invuln > 0 && !opts.force) || this.cutscene) return false;
    const g = this.game, b = this.body;
    this.hp = Math.max(0, this.hp - amount);
    this.invuln = K.iframes; this.hurtT = K.hurtLock;
    this.attack = null; this.state = this.hook ? 'normal' : this.state === 'dash' ? 'normal' : this.state; this.hook = null;
    if (this.state !== 'normal') this.state = 'normal';
    if (!opts.hazard) {
      const dir = fromX === null ? -this.facing : Math.sign(b.x + 4 - fromX) || -this.facing;
      b.vx = dir * K.hurtKx; b.vy = -K.hurtKy; this.facing = -dir;
    }
    g.hitstop && g.hitstop(K.hurtStop);
    g.shake && g.shake(0.4);
    g.flash && g.flash('#ff5a3a', 0.05);
    sfx(g.audio, 'hurt');
    FX.sparks(this.particles, b.x + 4, b.y + 8, -this.facing, 6);
    this.setClip('hurt', true);
    if (this.hp <= 0) this.die();
    return true;
  }
  die() {
    if (this.isDead) return;
    this.isDead = true; this.state = 'dead'; this.deathT = 0; this.hook = null; this.attack = null;
    sfx(this.game.audio, 'death'); this.setClip('death', true);
  }
  respawn(x, y) {
    const b = this.body; b.x = Math.round(x) - 4; b.y = Math.round(y) - 18; b.vx = b.vy = 0; this.px = b.x; this.py = b.y;
    this.isDead = false; this.state = 'normal'; this.hurtT = 0; this.invuln = 0.5; this.cutscene = null; this.hook = null; this.attack = null;
    this.sec.init = false; this.setClip('idle', true);
  }
  kneel() { this.cutscene = 'kneel'; this.cutT = 0; this.body.vx = 0; this.attack = null; this.setClip('kneel', true); }
  stand() { if (this.cutscene) { this.cutscene = null; this.setClip('idle', true); } }
  abilityGet(name, dur = 2.2) { this.cutscene = 'abilityGet'; this.cutT = 0; this.cutDur = dur; this.body.vx = 0; this.attack = null; this.gotAbility = name; this.setClip('abilityGet', true); }
  debugClip(name, tick = 0) { this.forced = { name, tick }; }

  get particles() { return (this.scene && this.scene.particles) || this.game.particles || null; }

  // ---------------------------------------------------------------- update
  update(dt, scene) {
    this._update(dt, scene);
    // contextual outline: full outline only when the scene reports a bright backdrop behind her (systems hook)
    const bl = scene && scene.backdropLum; const c = this.center;
    this.brightBackdrop = typeof bl === 'function' ? bl.call(scene, c.x, c.y) > 0.35 : false;
    this.repaint();
  }
  _update(dt, scene) {
    this.scene = scene;
    const g = this.game, inp = g.input || NULL_INPUT, b = this.body, ph = scene.physics, A = this.abilities;
    this.px = b.x; this.py = b.y; this.t += dt;
    this.jumpT += dt;
    for (const k of ['dashCd', 'wallStickT', 'wallCoyote', 'wjLock', 'wjT', 'recoilT', 'hurtT', 'invuln', 'landT', 'turnT', 'dashEndT', 'flareCd', 'comboWin', 'lungeT', 'atkCd', 'inputLock'])
      if (this[k] > 0) this[k] = Math.max(0, this[k] - dt);
    this.ghosts.update(dt);
    if (this.forced) { this.animateForced(dt); return; }

    this.jAge = inp.pressTime && inp.pressTime.jump !== undefined ? inp.time - inp.pressTime.jump : 1e9;
    const locked = this.hurtT > 0 || this.isDead || !!this.cutscene || this.inputLock > 0;
    let ax = locked ? 0 : inp.axisX();
    const ay = locked ? 0 : inp.axisY();
    if (this.wjLock > 0) ax = this.wjDir;
    const ground = b.onGround;
    const P = this.particles;

    if (this.isDead) { this.deathT += dt; this.gravity(dt, false); this.moveAndCollide(dt, ph); b.vx *= 0.85; if (this.deathT > 1.4 && !this.deathReported) { this.deathReported = true; g.onPlayerDeath && g.onPlayerDeath(); } this.animate(dt, scene); return; }
    if (this.cutscene) {
      this.cutT += dt; b.vx = 0; this.gravity(dt, false); this.moveAndCollide(dt, ph);
      if (this.cutscene === 'kneel' && this.cutT > 0.4 && (inp.axisX() || inp.down('jump'))) this.stand();
      if (this.cutscene === 'abilityGet' && this.cutT > this.cutDur) this.stand();
      this.animate(dt, scene); return;
    }

    // ---- special: hook if a ring is in reach, else flare
    if ((this.state === 'normal') && !locked && (A.hook || A.flare) && inp.pressed('special', K.actBuffer)) {
      const ring = A.hook ? this.findHook(scene, ax, ay) : null;
      if (ring) this.startHook(ring);
      else if (A.flare && this.flareCd <= 0) this.startFlare();
    }
    // ---- dash
    if ((this.state === 'normal') && !locked && A.dash && this.dashCd <= 0 && (ground || this.airDashes > 0) && inp.pressed('dash', K.actBuffer)) this.startDash(ax);

    if (this.state === 'dash') this.updateDash(dt, ph, P);
    else if (this.state === 'hookThrow' || this.state === 'swing') this.updateHook(dt, scene, inp, ax, ay);
    else if (this.state === 'flare') this.updateFlareState(dt, ph);
    else this.updateNormal(dt, scene, inp, ax, ay, locked);

    // ---- attacks progress + hits
    this.updateAttack(dt, scene);
    // ---- flare light timeline
    if (this.flareT >= 0) { this.flareT += dt; if (this.flareT > K.flareUp + K.flareHold + K.flareDown) this.flareT = -1; }

    // ---- hazards: hurt + respawn on last safe ground
    // Spikes respawn even during i-frames (damage only when not invulnerable). Systems' game.hazardRespawn
    // owns the fade + input lock + safe-tile placement; the fallback teleports with a short input lock.
    const hz = g.hazardLock ? null : ph.hazardAt(b);
    if (hz && !this.isDead) {
      const safe = this.lastSafe;
      if (this.invuln <= 0 || hz === 'pit' || hz === 'water') this.hurt(1, null, { hazard: true, force: true });
      if (!this.isDead) {
        this.state = 'normal'; this.hook = null; this.attack = null;
        if (g.hazardRespawn) g.hazardRespawn({ damage: false });
        else { b.x = safe.x; b.y = safe.y; b.vx = b.vy = 0; this.px = b.x; this.py = b.y; this.sec.init = false; this.inputLock = K.inputLockRespawn; }
      }
    }
    if (this.coyote > 0 && !b.onGround) this.coyote = Math.max(0, this.coyote - dt);   // after the jump check: exactly 6 airborne frames
    this.animate(dt, scene);
  }

  updateNormal(dt, scene, inp, ax, ay, locked) {
    const b = this.body, ph = scene.physics, A = this.abilities, g = this.game, P = this.particles;
    const ground = b.onGround;
    const atk = this.attack;
    // facing + turn skid
    if (ax && !atk) {
      if (ground && Math.sign(b.vx) === -ax && Math.abs(b.vx) > K.run * 0.8) { this.turnT = 8 / 60; FX.dust(P, b.x + 4 - ax * 3, b.y + 18, 4, -ax); }
      this.facing = ax;
    }
    // horizontal
    const airK = ground ? 1 : K.air;
    let target = ax * K.run;
    if (atk && ground) target *= 0.7;                   // swings keep ~70% run speed
    if (this.hurtT > 0 && !this.isDead) b.vx *= K.hurtDrag;            // keep the knockback (~30 px), no decel
    else if (this.lungeT > 0 && ground) b.vx = this.facing * K.lunge;   // 4 px step-forward on combo hits 2/3
    else if (this.recoilT > 0) b.vx = this.recoilDir * K.recoil;
    else if (ax && Math.sign(b.vx) === -ax && b.vx !== 0) b.vx += ax * (K.accel + K.decel) * dt * airK;
    else { const acc = (ax ? K.accel : K.decel) * airK; if (b.vx < target) b.vx = Math.min(target, b.vx + acc * dt); else if (b.vx > target) b.vx = Math.max(target, b.vx - acc * dt); }

    // wall slide (Cling)
    const touching = b.onWall;
    let sliding = false;
    if (A.cling && !ground && touching && b.vy > 0 && !atk) {
      if (ax === touching) { sliding = true; this.wallStickT = K.wallStick; }
      else if (this.wallStickT > 0) { sliding = true; if (ax === -touching) b.vx = 0; }
    }
    if (sliding) {
      this.wallDir = touching; this.facing = touching; this.wallCoyote = K.wallCoyote; this.lastWall = touching;
      this.airDashes = 1;
      if ((this.t * 60 | 0) % 5 === 0) { FX.wallSpeck(P, b.x + 4 + touching * 5, b.y + 1); FX.wallSpeck(P, b.x + 4 + touching * 5, b.y + 12); }   // hand + boot contact
    } else this.wallDir = 0;
    this.sliding = sliding;

    // jumps: ground (coyote) > wall > updraft. Only poll the buffer when a jump is possible.
    if (!locked) {
      const onOneway = ground && this.standingOnOneway(ph);
      if (ground && ay > 0 && onOneway && inp.pressed('jump', K.buffer)) { b.dropThrough = 0.22; b.onGround = false; this.coyote = 0; }
      else if (this.coyote > 1e-4 && inp.pressed('jump', K.buffer)) this.doJump(-K.jump, 'jump');
      else if (A.cling && !ground && (sliding || this.wallCoyote > 0) && inp.pressed('jump', K.buffer)) this.wallJump(ax);
      else if (A.updraft && !ground && this.airJumps > 0 && this.coyote <= 1e-4 && inp.pressed('jump', 0)) {
        this.airJumps--; this.doJump(-K.updraft, 'jump');
        FX.ring(P, b.x + 4, b.y + 18, ['#c3fddc', '#8fd6b8', '#fff0c0'], 12, 80);
      }
    }
    if (this.jumpHeld && !inp.down('jump') && b.vy < 0 && this.jumpT >= (this.minJT ?? K.minJumpT)) { b.vy *= K.cut; this.jumpHeld = false; }
    if (b.vy >= 0) this.jumpHeld = false;

    // attack start / chain
    if (!locked) {
      // presses during startup/active (+4 f) are ignored; later ones queue and fire at the end of recovery
      if (atk && atk.chainOpen && inp.pressed('attack', K.actBuffer)) this.attackQueued = true;
      const can = atk ? atk.chainGo : this.atkCd <= 0;
      if (can && (this.attackQueued || (!atk && inp.pressed('attack', K.actBuffer)))) { this.attackQueued = false; this.startAttack(ay, ground); }
    }

    this.gravity(dt, sliding, inp, ay);
    this.moveAndCollide(dt, ph);
  }

  gravity(dt, sliding, inp, ay = 0) {
    const b = this.body;
    let gr = b.vy < 0 ? K.gRise : K.gFall;
    if (inp && Math.abs(b.vy) < K.apexVy && inp.down('jump') && !b.onGround) gr *= K.apexHang;
    b.vy += gr * dt;
    const maxF = sliding ? K.wallSlide : ay > 0 ? K.fastFall : K.maxFall;
    if (b.vy > maxF) b.vy = sliding ? Math.max(maxF, b.vy - 1600 * dt) : maxF;
  }

  moveAndCollide(dt, ph) {
    const b = this.body, P = this.particles;
    const vy0 = b.vy, vx0 = b.vx, wasGround = b.onGround;
    // landing-edge forgiveness, tested BEFORE moving: if this step's fall would carry her bottom past a ledge
    // top that she misses by <= 3 px horizontally, shift onto it (real falls only; never against vx).
    if (!b.onGround && b.vy > 0 && this.airT > 10 / 60) {
      const ny = b.y + Math.max(1, b.vy * dt + 1), pb = b.y + b.h;
      if (!ph.blocked(b, b.x, ny, 1, pb)) {
        let done = false;
        for (let d = 1; d <= K.ledgeNudge + 1 && !done; d++)   /* miss by 3 px -> shift 4 so 1 px of boot is on the lip */ for (const sx of [1, -1]) {
          if (b.vx * sx < -1) continue;
          const nx = b.x + sx * d;
          if (!ph.blocked(b, nx, b.y, 0, 0) && ph.blocked(b, nx, ny, 1, pb)) { b.x = nx; done = true; break; }
        }
      }
      // hugging a wall with the bottom <= 3 px under its top: pop up onto the ledge
      const wd = b.onWall || 0;
      if (wd && b.vy > -40) for (let k = 1; k <= K.ledgeNudge; k++) {
        if (!ph.blocked(b, b.x, b.y - k, -1, 0) && !ph.blocked(b, b.x + wd, b.y - k, 0, 0) && ph.blocked(b, b.x + wd, b.y - k + 1, 1, b.y + b.h - k)) { b.y -= k; b.x += wd; b.vy = 0; break; }
      }
    }
    ph.moveBody(b, dt);
    // ceiling corner correction (4 px)
    if (b.hitCeiling && vy0 < 0) {
      for (let d = 1; d <= K.corner; d++) {
        let done = false;
        for (const s of [1, -1]) if (!ph.blocked(b, b.x + s * d, b.y - 1, -1, 0) && !ph.blocked(b, b.x + s * d, b.y, 0, 0)) { b.x += s * d; b.vy = vy0; done = true; break; }
        if (done) break;
      }
    }
    if (!b.onGround) this.airT += dt; else this.airT = 0;
    if (b.onGround) {
      this.coyote = K.coyote; this.airDashes = 1; this.airJumps = 1; this.lastWall = 0;
      if (!wasGround) this.onLand(vy0, vx0);
      // last safe ground: both bottom corners on solid tiles, not hazardous
      const m = ph.map, s = m.size, yb = Math.floor((b.y + b.h) / s);
      const solidAt = (x) => m.get(Math.floor(x / s), yb) === TILE_T.SOLID;
      if (solidAt(b.x - s) && solidAt(b.x) && solidAt(b.x + b.w - 1) && solidAt(b.x + b.w - 1 + s) && !ph.hazardAt(b)) { this.lastSafe.x = b.x; this.lastSafe.y = b.y; }
    }
    void P;
  }

  onLand(vy, vx) {
    const b = this.body, P = this.particles;
    if (vy > 120) {
      this.landT = Math.abs(vx) > 20 ? 4 / 60 : 10 / 60;
      sfx(this.game.audio, 'land');
      FX.dust(P, b.x + 4, b.y + 18, vy > 200 ? 6 : 3);
      if (vy > 280 && this.game.shake) this.game.shake(0.08);
    } else sfx(this.game.audio, 'step');
    if (this.state === 'swing' || this.state === 'hookThrow') { this.state = 'normal'; this.hook = null; }
  }

  doJump(v, clip) {
    const b = this.body;
    const inp = this.game.input || NULL_INPUT;
    // fresh press (this frame): variable jump, cuttable after 2 f even if released inside the frame.
    // buffered press still held: cuttable after 4 f. Buffered press already released before take-off: full jump.
    const fresh = this.jAge <= (inp.lastDt || 1 / 60) + 1e-6;
    b.vy = v; this.coyote = 0; b.onGround = false; this.jumpT = 0;
    this.jumpHeld = fresh || inp.down('jump'); this.minJT = fresh ? K.minJumpFresh : K.minJumpT;
    sfx(this.game.audio, 'jump');
    FX.dust(this.particles, b.x + 4, b.y + 18, 3);
    this.setClip(clip, true);
  }

  wallJump(ax) {
    const b = this.body, dir = -(this.wallDir || this.lastWall || -this.facing);
    const neutral = ax !== dir;
    b.vx = dir * (neutral && ax === 0 ? K.wjXn : K.wjX); b.vy = -K.wjY;
    this.wjLock = K.wjLock; this.wjDir = dir; this.wjT = 0.3; this.facing = dir; this.jumpHeld = true; this.jumpT = 0;
    this.wallDir = 0; this.wallCoyote = 0; this.wallStickT = 0;
    sfx(this.game.audio, 'jump');
    FX.dust(this.particles, b.x + 4 - dir * 5, b.y + 10, 4, dir);
    this.setClip('wallJump', true);
  }

  standingOnOneway(ph) {
    const b = this.body, m = ph.map, s = m.size, yb = Math.floor((b.y + b.h) / s);
    const l = m.get(Math.floor(b.x / s), yb), r = m.get(Math.floor((b.x + b.w - 1) / s), yb);
    return (l === TILE_T.ONEWAY || l === TILE_T.EMPTY) && (r === TILE_T.ONEWAY || r === TILE_T.EMPTY) && (l === TILE_T.ONEWAY || r === TILE_T.ONEWAY);
  }

  // ---------------------------------------------------------------- dash
  startDash(ax) {
    const b = this.body, g = this.game;
    this.state = 'dash'; this.dashT = K.dashT; this.dashDir = ax || this.facing; this.facing = this.dashDir;
    if (!b.onGround) this.airDashes--;
    b.vx = this.dashDir * K.dashV; b.vy = 0; this.attack = null; this.ghostTick = 0;
    this.invuln = Math.max(this.invuln, K.dashIframes);
    g.hitstop && g.hitstop(K.dashFreeze);
    sfx(g.audio, 'dash');
    this.setClip('dash', true);
  }
  updateDash(dt, ph, P) {
    const b = this.body;
    this.dashT -= dt;
    // afterimage every 2 f, captured before moving so rig + strands are consistent
    if ((this.ghostTick++ % 2) === 0) this.ghosts.capture(this.rasterize(), b.x + 4 - OX, b.y + 18 - OY, 0.22, this.dashDir);
    b.vx = this.dashDir * K.dashV; b.vy = 0;
    // ledge pop: blocked ahead but free up to 4 px higher
    if (ph.blocked(b, b.x + this.dashDir, b.y, 0, 0)) {
      for (let k = 1; k <= K.ledgePop; k++) if (!ph.blocked(b, b.x + this.dashDir, b.y - k, 0, 0) && !ph.blocked(b, b.x, b.y - k, -1, 0)) { b.y -= k; break; }
    }
    this.moveAndCollide(dt, ph);
    FX.flame(P, b.x + 4 - this.dashDir * 4, b.y + 17, this.dashDir);
    const inp = this.game.input || NULL_INPUT;
    if ((b.onGround || this.coyote > 1e-4) && inp.pressed('jump', K.buffer)) {   // jump out of a dash
      this.state = 'normal'; this.dashCd = K.dashCd; b.vx = this.dashDir * K.dashExit * 1.2; this.doJump(-K.jump, 'jump'); return;
    }

    if (this.dashT <= 0) {
      this.state = 'normal'; b.vx = this.dashDir * K.dashExit; this.dashCd = K.dashCd;
      if (b.onGround) { this.dashEndT = 10 / 60; FX.sparks(P, b.x + 4 + this.dashDir * 5, b.y + 17, this.dashDir, 5); }
    }
  }

  // ---------------------------------------------------------------- hook chain
  hooksOf(scene) { return scene.hooks || (scene.def && scene.def.hooks) || this.game.hooks || []; }
  findHook(scene, ax, ay) {
    const c = this.center, cx = c.x, cy = c.y - 4;
    let dx = ax || this.facing, dy = ay < 0 ? -1.3 : ay > 0 ? 0.3 : -1;
    if (!ax && ay < 0) dx = this.facing * 0.25;
    const dl = Math.hypot(dx, dy); dx /= dl; dy /= dl;
    let best = null, bestS = Infinity;
    for (const h of this.hooksOf(scene)) {
      const vx = h.x - cx, vy = h.y - cy, d = Math.hypot(vx, vy);
      if (d > K.hookRange || d < 6) continue;
      const cos = (vx * dx + vy * dy) / d;
      const inCone = cos >= Math.cos(K.hookCone * Math.PI / 180);
      if (!inCone && !(vy < -8)) continue;                     // fallback: any ring above within range
      const ray = scene.physics.raycast(cx, cy, vx, vy, d);
      if (ray.hit && ray.dist < d - 6) continue;
      const score = d * (inCone ? 1 : 1.6);
      if (score < bestS) { bestS = score; best = h; }
    }
    return best;
  }
  startHook(ring) {
    const hw = this.handWorld;
    this.state = 'hookThrow'; this.attack = null;
    this.hook = { ring, x: hw[0], y: hw[1], t: 0, L: 0 };
    if (ring.x !== this.center.x) this.facing = Math.sign(ring.x - this.center.x) || this.facing;
    sfx(this.game.audio, 'hook', 'slash');
    this.setClip('hookThrow', true);
  }
  updateHook(dt, scene, inp, ax, ay) {
    const b = this.body, h = this.hook, ph = scene.physics;
    if (!h) { this.state = 'normal'; return; }
    h.t += dt;
    if (this.state === 'hookThrow') {
      const dx = h.ring.x - h.x, dy = h.ring.y - h.y, d = Math.hypot(dx, dy), step = K.hookSpeed * dt;
      if (d <= step) {
        h.x = h.ring.x; h.y = h.ring.y; this.state = 'swing';
        const c = this.center; h.L = Math.max(K.ropeMin, Math.min(K.ropeMax, Math.hypot(c.x - h.x, c.y - h.y)));
        sfx(this.game.audio, 'hookhit', 'hit');
        FX.sparks(this.particles, h.x, h.y, this.facing, 4);
        this.airDashes = 1; this.airJumps = 1;
      } else { h.x += dx / d * step; h.y += dy / d * step; }
      if (h.t > 0.45) { this.state = 'normal'; this.hook = null; return; }
      // keep falling while the chain flies
      this.gravity(dt, false, inp, ay); this.moveAndCollide(dt, ph);
      return;
    }
    // swing: pendulum as a distance constraint on the body centre
    b.vy += K.swingG * dt;
    const c0 = this.center, rx = c0.x - h.x, ry = c0.y - h.y, rl = Math.hypot(rx, ry) || 1;
    const tx = -ry / rl, ty = rx / rl;                          // tangent
    if (ax) { b.vx += tx * ax * Math.sign(tx || 1) * K.swingPump * dt; b.vy += ty * ax * Math.sign(tx || 1) * K.swingPump * dt; }
    if (ay) h.L = Math.max(K.ropeMin, Math.min(K.ropeMax, h.L + ay * K.reel * dt));
    ph.moveBody(b, dt);
    const c = this.center, ex = c.x - h.x, ey = c.y - h.y, el = Math.hypot(ex, ey) || 1;
    if (el > h.L) {
      const nx = ex / el, ny = ey / el, over = el - h.L;
      ph.moveX(b, -nx * over); ph.moveY(b, -ny * over);
      const vr = b.vx * nx + b.vy * ny;
      if (vr > 0) { b.vx -= vr * nx; b.vy -= vr * ny; }
    }
    if (Math.abs(b.vx) > 20) this.facing = Math.sign(b.vx);
    if (b.onGround) { this.state = 'normal'; this.hook = null; return; }
    if (inp.pressed('jump', K.buffer) || inp.pressed('special', 0)) {
      b.vx *= K.releaseBoost; b.vy = b.vy * K.releaseBoost - K.releaseUp;
      this.state = 'normal'; this.hook = null; this.jumpHeld = false;
      sfx(this.game.audio, 'jump'); this.setClip('jump', true);
    }
  }

  // ---------------------------------------------------------------- flare
  startFlare() {
    this.state = 'flare'; this.attack = null; this.flareCd = K.flareCd; this.flareFired = false;
    this.setClip('flare', true);
  }
  updateFlareState(dt, ph) {
    const b = this.body;
    b.vx *= 0.8; this.gravity(dt, false); if (!b.onGround) b.vy *= 0.92;
    this.moveAndCollide(dt, ph);
    if (this.clipDone) this.state = 'normal';
  }
  fireFlare() {
    if (this.flareFired) return; this.flareFired = true;
    const g = this.game, [x, y] = this.lanternWorld, R = K.flareR1;
    this.flareT = 0; this.flareAt = [x, y];
    g.flareAt && g.flareAt(x, y, R);
    g.flash && g.flash('#fff0c0', 0.04);
    g.shake && g.shake(0.25);
    sfx(g.audio, 'flare', 'pickup');
    FX.flareBurst(this.particles, x, y);
    const sc = this.scene;
    if (sc) for (const e of sc.entities) {
      if (e === this || e.dead || !e.hit) continue;
      const c = e.center || (e.body ? { x: e.body.x + e.body.w / 2, y: e.body.y + e.body.h / 2 } : null);
      if (!c || Math.hypot(c.x - x, c.y - y) > R * 0.6) continue;
      e.stunned = Math.max(e.stunned || 0, K.flareStun);
      const killed = e.hit(K.flareDmg, x, 'flare');
      if (killed && g.spawnEmbers) { /* enemies drop their own embers on death */ }
    }
  }

  // ---------------------------------------------------------------- combat
  startAttack(ay, ground) {
    let name, kind = 'slash', dmg = K.attackDmg;
    if (ay < 0) { name = 'atkUp'; kind = 'up'; }
    else if (ay > 0 && !ground) { name = 'atkDown'; kind = 'down'; }
    else {
      this.comboStep = (this.attack && this.attack.combo !== undefined) || this.comboWin > 0 ? (this.comboStep + 1) % 3 : 0;
      name = ['atk1', 'atk2', 'atk3'][this.comboStep];
      if (this.comboStep === 2) { kind = 'finisher'; dmg = K.attackDmg + 1; }
      if (this.comboStep > 0 && ground) this.lungeT = K.lungeT;
    }
    const isCombo = name.startsWith('atk') && name.length === 4;
    this.attack = { name, t: 0, kind, dmg, id: ++this.attackSeq, hits: new Set(), box: null, chainOpen: false, combo: isCombo ? this.comboStep : undefined };
    if (!isCombo) this.comboStep = -1;
    sfx(this.game.audio, 'slash');
    this.setClip(name, true);
  }
  updateAttack(dt, scene) {
    const a = this.attack; if (!a) return;
    const clip = CLIPS[a.name];
    const ticks = Math.floor(a.t * 60 + 1e-6);
    const total = clip.frames.reduce((s, f) => s + f.d, 0);
    a.t += dt;
    const { frame, done } = clipFrame(clip, ticks);
    // chain window: last 8 f of recovery (combo only); also lets up/down chain after recovery starts
    if (a.hitEnd === undefined) { let acc = 0; a.hitEnd = 0; for (const f of clip.frames) { acc += f.d; if (f.hit) a.hitEnd = acc; } }
    a.chainOpen = ticks >= a.hitEnd + K.chainAfterActive * 60 - 6;   // with the 6 f input buffer -> presses after active+~4
    a.chainGo = ticks >= total - 1 && a.combo !== 2;   // after the finisher: comboCd before atk1
    if (frame.hit) {
      const f = this.feet, h = frame.hit, F = this.facing;
      const x0 = F > 0 ? f.x + h[0] : f.x - h[2], x1 = F > 0 ? f.x + h[2] : f.x - h[0];
      a.box = { x: Math.round(x0), y: Math.round(f.y + h[1]), w: Math.round(x1 - x0), h: Math.round(h[3] - h[1]), damage: a.dmg, kind: a.kind, id: a.id };
      if (!this.game.combatBus) this.resolveHits(scene, a);
    } else a.box = null;
    if (done || ticks >= total) {
      if (a.combo !== undefined) this.comboWin = 12 / 60;
      if (a.combo === 2) { this.atkCd = K.comboCd; this.comboWin = 0; this.attackQueued = false; }
      this.attack = null;
    }
  }
  resolveHits(scene, a) {
    const box = a.box, ov = (p, q) => p.x < q.x + q.w && p.x + p.w > q.x && p.y < q.y + q.h && p.y + p.h > q.y;
    for (const e of scene.entities) {
      if (e === this || e.dead || !e.hurtBoxes || !e.hit || a.hits.has(e)) continue;
      const hb = typeof e.hurtBoxes === 'function' ? e.hurtBoxes() : e.hurtBoxes;
      if (!hb) continue;
      let part = null; for (let i = 0; i < hb.length; i++) if (ov(box, hb[i])) { part = hb[i]; if (part.weak) break; }
      if (!part) continue;
      a.hits.add(e);
      const killed = e.hit(box.damage, this.feet.x, box.kind, part);
      this.onAttackHit(e, box, killed);
    }
    // pogo off spikes with the down slash
    if (box.kind === 'down' && !a.pogoed) {
      const m = scene.physics.map, s = m.size;
      for (let y = box.y; y < box.y + box.h; y += 4) for (let x = box.x; x < box.x + box.w; x += 4) if (m.get(Math.floor(x / s), Math.floor(y / s)) === TILE_T.SPIKE) { a.pogoed = true; this.pogo(); return; }
    }
  }
  // Called by Wren's own resolver, or by systems when game.combatBus handles collisions.
  onAttackHit(target, box, killed) {
    const g = this.game, b = this.body, a = this.attack;
    const fin = box.kind === 'finisher' || box.kind === 'heavy';
    const stop = killed ? 8 : fin ? 6 : 3;
    g.hitstop && g.hitstop(stop);
    g.shake && g.shake(killed ? 0.3 : fin ? 0.25 : 0.15);
    sfx(g.audio, 'hit');
    const tc = target && (target.center || (target.body && { x: target.body.x + target.body.w / 2, y: target.body.y + target.body.h / 2 }));
    const hx = tc ? Math.max(box.x, Math.min(box.x + box.w, tc.x)) : box.x + box.w / 2, hy = tc ? Math.max(box.y, Math.min(box.y + box.h, tc.y)) : box.y + box.h / 2;
    FX.sparks(this.particles, hx, hy, this.facing, killed ? 12 : 8);
    if (box.kind === 'down') { if (a && !a.pogoed) { a.pogoed = true; this.pogo(); } }
    else if (box.kind !== 'up' && (fin || killed || (target && target.cfg && target.cfg.kb === 0))) { this.recoilT = K.recoilT; this.recoilDir = -this.facing; }
    void b;
  }
  pogo() {
    const b = this.body;
    b.vy = -K.pogo; this.airDashes = 1; this.airJumps = 1; this.jumpHeld = false; this.dashCd = 0;
    FX.ring(this.particles, b.x + 4, b.y + 20, ['#f4fdff', '#a8e8f0'], 8, 60);
  }

  // ---------------------------------------------------------------- animation
  setClip(name, restart = false) {
    if (this.clip === name && !restart) return;
    this.clip = name; this.ticks = 0; this.frameIdx = -1; this.clipDone = false;
  }
  chooseClip() {
    const b = this.body;
    if (this.isDead) return 'death';
    if (this.cutscene) return this.cutscene;
    if (this.state === 'dash') return 'dash';
    if (this.state === 'hookThrow') return 'hookThrow';
    if (this.state === 'swing') return 'swing';
    if (this.state === 'flare') return 'flare';
    if (this.hurtT > 0) return 'hurt';
    if (this.attack) return this.attack.name;
    if (this.sliding) return 'wall';
    if (!b.onGround) {
      if (this.clip === 'hurt') return 'fall';
      if (this.wjT > 0 && b.vy < 0) return 'wallJump';
      if (b.vy < -K.apexVy) return this.clip === 'wallJump' ? 'wallJump' : 'jump';
      if (b.vy < 70) return 'apex';
      return 'fall';
    }
    if (this.dashEndT > 0) return 'dashEnd';
    if (this.landT > 0) return 'land';
    if (this.turnT > 0) return 'turn';
    if (Math.abs(b.vx) > 12 && (this.game.input || NULL_INPUT).axisX()) return 'run';
    return 'idle';
  }
  animate(dt, scene) {
    const name = this.chooseClip();
    if (name !== this.clip) this.setClip(name, name === 'land' || name === 'turn' || name === 'dashEnd');
    const clip = CLIPS[this.clip];
    const { frame, index, done } = clipFrame(clip, this.ticks);
    if (index !== this.frameIdx) { this.frameIdx = index; if (frame.ev) this.onEvent(frame.ev); }
    this.clipDone = done; this.ticks++;
    this.pose = this.decorate(frame);
    this.stepSecondary(dt, scene);
  }
  animateForced(dt) {
    const { name, tick } = this.forced, clip = CLIPS[name];
    if (this.clip !== name) this.setClip(name, true);
    const tt = clip.loop ? this.ticks : Math.min(this.ticks, tick);
    const { frame } = clipFrame(clip, tt); this.ticks++;
    this.pose = this.decorate(frame);
    this.stepSecondary(dt, this.scene);
  }
  decorate(frame) {
    const h = this.hook;
    if (h && (this.state === 'hookThrow' || this.state === 'swing') && !frame.windup) {
      const S = this.J ? this.J.S : [1, -14], f = this.feet;
      const dx = (h.x - (f.x + S[0] * this.facing)) * this.facing, dy = h.y - (f.y + S[1]);
      const aim = Math.atan2(dx, dy) * 180 / Math.PI;
      const out = { ...frame, fa: aim, ff: 0 };
      if (this.state === 'swing') { const c = this.center; out.lean = Math.max(-50, Math.min(50, Math.atan2((h.x - c.x) * this.facing, c.y - h.y) * 180 / Math.PI)); }
      return out;
    }
    return frame;
  }
  onEvent(ev) {
    const b = this.body, P = this.particles;
    if (ev === 'step') { sfx(this.game.audio, 'step'); if (Math.random() < 0.6) FX.dust(P, b.x + 4 - this.facing * 2, b.y + 18, 1, -this.facing); }
    else if (ev === 'flare') this.fireFlare();
    else if (ev === 'heavy' && this.game.shake) this.game.shake(0.1);
    else if (ev === 'skid') FX.dust(P, b.x + 4 + this.facing * 4, b.y + 18, 3, this.facing);
    else if (ev === 'brace') { FX.dust(P, b.x + 4 + this.facing * 6, b.y + 18, 2, this.facing); FX.sparks(P, b.x + 4 + this.facing * 6, b.y + 17, this.facing, 4); }
  }
  stepSecondary(dt, scene) {
    const J = this.J = solvePose(this.pose);
    const f = this.feet, F = this.facing;
    const W = (q) => [f.x + q[0] * F, f.y + q[1]];
    const pw = (scene && scene.particles && scene.particles.wind) || [0, 0];
    const wind = [pw[0] * 6, pw[1] * 6];
    this._vel[0] = this.body.vx; this._vel[1] = this.body.vy;
    this.sec.update(dt, J, W, F, wind, Math.hypot(this.body.vx, this.body.vy), this._vel);
    // world-space hand + lantern (for hook throw, flare and the light)
    this.handWorld = W(J.hand);
    const lp = W(J.lanPivot), le = this.sec.lantern.end(0, 0);
    this.lanternWorld = this.pose.lanUp ? [this.handWorld[0], this.handWorld[1] - 3.2] : [lp[0] + le[0], lp[1] + le[1] - 0.5];
  }

  // ---------------------------------------------------------------- draw
  draw(a, b, c) {
    let r, alpha, scene;
    if (typeof a === 'number') { alpha = a; scene = b || this.scene; r = (this.game && this.game.renderer) || (scene && scene.r); }
    else { r = a; alpha = b ?? 1; scene = c || this.scene; }
    if (!r || !this.sprite) return;
    const body = this.body;
    const ix = Math.round(this.px + (body.x - this.px) * alpha), iy = Math.round(this.py + (body.y - this.py) * alpha);
    const jit = this.clip === 'wall' && ((this.ticks >> 2) & 1) ? -this.facing : 0;   // 1 px scrape jitter every 4 ticks
    const wx = ix + 4 - OX + jit, wy = iy + 18 - OY;
    const flick = this.t;
    const hookOut = this.hook && (this.state === 'hookThrow' || this.state === 'swing');
    if (!this.painted) this.repaint(true);
    if (this.dirty) { this.uploader.upload(this.gl, this.set, this.pc); this.dirty = false; }
    this.ghosts.draw(r);
    // i-frame blink: full-opacity pale flash (ordered alpha turned her into a dither square inside steam)
    const blinkOut = this.invuln > 0 && !this.isDead && this.state !== 'dash' && ((this.t * 15) | 0) % 2 === 0;
    r.sprite(this.sprite, wx, wy, { z: 10, emissive: blinkOut ? 2.4 : 1.5, occluder: false, tint: blinkOut ? BLINK_TINT : undefined });
    if (hookOut) this.drawHookChain(r, ix - body.x, iy - body.y);
    // lantern = real light: warm, flickering, soft shadows; Flare tweens the radius 70 -> 200
    let R = K.flareR0, I = 0.95;
    if (this.flareT >= 0) {
      const t = this.flareT, up = K.flareUp, hold = K.flareHold;
      const k = t < up ? t / up : t < up + hold ? 1 : 1 - (t - up - hold) / K.flareDown;
      R = K.flareR0 + (K.flareR1 - K.flareR0) * Math.max(0, k); I = 0.95 + 0.45 * Math.max(0, k) * (t < up ? 1.4 : 1);
    }
    if (this.isDead) I *= Math.max(0.15, 1 - this.deathT * 0.6);
    I *= this.lightScale;
    const fl = 1 - 0.1 * (0.5 + 0.5 * Math.sin(flick * 50.3) * Math.sin(flick * 17.1 + 1.3));
    this._lightR = R;
    const lx = this.lanternWorld[0] + (ix - body.x), ly = this.lanternWorld[1] + (iy - body.y);
    r.light({ x: lx, y: ly, color: [1, 0.70, 0.42], radius: R * (0.97 + 0.03 * fl), intensity: I * fl, z: 14, halo: 0.08, shadow: true, k: 10, falloff: 2 });
    // warm floor pool (STYLE R2 #14): a small shadowless fill at the feet so the floor under her always glows
    // (radius >= 24 px) even where the lantern's main light is occluded by her own cloak / a lip
    { const b = this.body, fy = iy + 18, pool = b.onGround ? 1 : Math.max(0, 1 - this.airT * 3);
      if (pool > 0) r.light({ x: lx, y: fy - 3, color: [1, 0.565, 0.19], radius: 30, intensity: 0.55 * pool * fl * this.lightScale * (this.isDead ? Math.max(0.15, 1 - this.deathT * 0.6) : 1), z: 4, halo: 0, shadow: false, falloff: 2 }); }
    if (this.flareT >= 0 && this.flareT < K.flareUp + 0.15) r.light({ x: lx, y: ly - 6, color: [1, 0.92, 0.75], radius: K.flareR1 * 0.6, intensity: 0.8 * (1 - this.flareT / (K.flareUp + 0.15)), z: 40, halo: 0.5, shadow: false });
  }
  // Repaint only from update() (never while paused / in hitstop / per draw) and only when something visible
  // changed: pose frame, facing, strand pixels, lantern/hook pendulum pixel, glow/flicker bucket.
  repaint(force = false) {
    if (!this.J) return;
    const b = this.body, ox = b.x + 4 - OX, oy = b.y + 18 - OY, sec = this.sec, p = this.pose;
    let h = 17;
    const mix = (v) => { h = (Math.imul(h, 31) + (v | 0)) | 0; };
    mix(this.facing); mix(this.frameIdx); mix(CLIP_ID[this.clip] || 0); mix(Math.round(p.fa || 0)); mix(Math.round(p.lean || 0));
    for (const q of sec.scarf.p) { mix(Math.round(q.x - ox)); mix(Math.round(q.y - oy)); }
    for (const s of sec.hem) for (const q of s.p) { mix(Math.round(q.x - ox)); mix(Math.round(q.y - oy)); }
    mix(Math.round(sec.lantern.a * 4)); mix(Math.round(sec.hook.a * 4)); mix(this.blinkEyes() ? 1 : 0);
    mix(this.flareT >= 0 ? 1 : 0); mix(this.brightBackdrop ? 1 : 0); mix(((this.t * 12) | 0) & 3);                     // lantern flicker at 12 fps
    if (!force && this.painted && h === this.sig) return;
    this.sig = h; this.painted = true;
    this.rasterize(); this.dirty = true;
  }
  dispose() {
    deleteSet(this.gl, this.set); this.set = null; this.sprite = null;
    this.ghosts.dispose();
  }
  // Paint the rig (current pose + secondary state, sim position) into this.pc.
  rasterize() {
    const pc = this.pc, body = this.body; pc.clear(); this.mat.fill(0);
    const hookOut = this.hook && (this.state === 'hookThrow' || this.state === 'swing');
    paintWren(pc, this.mat, this.J, this.sec, {
      ox: OX, oy: OY, wox: body.x + 4 - OX, woy: body.y + 18 - OY, facing: this.facing, rimSide: -1, t: this.t,
      lanternGlow: 1 + (this.flareT >= 0 ? 0.8 : 0), selfLit: true, fullOutline: this.brightBackdrop, noBlade: hookOut, blink: this.blinkEyes(),
    });
    pc.computeNormals(1.3);
    return pc;
  }
  blinkEyes() { const c = this.t % 4.2; return c > 4.05 && !this.attack; }
  drawHookChain(r, dx, dy) {
    const h = this.hook, a = [this.handWorld[0] + dx, this.handWorld[1] + dy], bpt = [h.x, h.y];
    const n = Math.max(1, Math.round(Math.hypot(bpt[0] - a[0], bpt[1] - a[1])));
    const sag = this.state === 'hookThrow' ? Math.min(6, n * 0.06) : 0;
    const cA = [COL.blade[1][0] / 255, COL.blade[1][1] / 255, COL.blade[1][2] / 255, 1], cB = [COL.blade[0][0] / 255, COL.blade[0][1] / 255, COL.blade[0][2] / 255, 1];
    let lx = null, ly = null;
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = Math.round(a[0] + (bpt[0] - a[0]) * t), y = Math.round(a[1] + (bpt[1] - a[1]) * t + Math.sin(t * Math.PI) * sag);
      if (x === lx && y === ly) continue; lx = x; ly = y;
      r.rect(x, y, 1, 1, (i >> 1) % 2 ? cA : cB, { z: 11 });
    }
    // hook head at the ring
    const hc = [COL.blade[2][0] / 255, COL.blade[2][1] / 255, COL.blade[2][2] / 255, 1];
    r.rect(Math.round(h.x) - 1, Math.round(h.y) - 1, 3, 1, hc, { z: 11, emissive: 0.3 });
    r.rect(Math.round(h.x) + (this.facing > 0 ? 1 : -1), Math.round(h.y), 1, 2, hc, { z: 11 });
  }
}

const BLINK_TINT = [1.9, 1.9, 2.1, 1];
const CLIP_ID = Object.fromEntries(Object.keys(CLIPS).map((k, i) => [k, i + 1]));
const NULL_INPUT = { axisX: () => 0, axisY: () => 0, down: () => false, pressed: () => false, released: () => false };
