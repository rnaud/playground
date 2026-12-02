// game/placeholder-player.js — TEMPORARY test character used by the vertical-slice room
// to exercise physics, camera, the rig rasteriser and verlet secondary motion.
// The real player (Wren) is built separately; replace this module then.

import { makeBody } from '../engine/physics.js';
import { Rig, Animator, VerletChain } from '../engine/anim.js';
import { PixelCanvas, canvasSet, updateSet, hex } from '../engine/pixel.js';

const C = { run: 120, accel: 1500, decel: 2400, airMul: 0.7, jump: 289, gRise: 800, gFall: 1280, apexHang: 0.5, apexVy: 40, cut: 0.45, maxFall: 330, coyote: 0.1, buffer: 0.117 };
const PI = Math.PI;

function makeRig() {
  return new Rig({
    outline: '#060708',
    bones: [
      { name: 'hip', len: 0, x: 0, y: -10 },
      { name: 'torso', parent: 'hip', len: 7, angle: -PI / 2 },
      { name: 'head', parent: 'torso', len: 3, angle: 0 },
      { name: 'thighB', parent: 'hip', len: 5, angle: PI / 2, at: 0 },
      { name: 'shinB', parent: 'thighB', len: 5, angle: 0 },
      { name: 'thighF', parent: 'hip', len: 5, angle: PI / 2, at: 0 },
      { name: 'shinF', parent: 'thighF', len: 5, angle: 0 },
      { name: 'armB', parent: 'torso', len: 4, angle: PI, at: 0.85 },
      { name: 'foreB', parent: 'armB', len: 4, angle: 0 },
      { name: 'armF', parent: 'torso', len: 4, angle: PI, at: 0.85 },
      { name: 'foreF', parent: 'armF', len: 4, angle: 0 },
    ],
    parts: [
      { bone: 'thighB', shape: 'capsule', r: 1.3, color: '#1c1c22', z: 0 },
      { bone: 'shinB', shape: 'capsule', r: 1.1, r2: 1.3, color: '#18181c', z: 0 },
      { bone: 'armB', shape: 'capsule', r: 1, color: '#22222a', z: 1 },
      { bone: 'foreB', shape: 'capsule', r: 1, color: '#22222a', z: 1 },
      { bone: 'torso', shape: 'poly', pts: [[-1, -3], [8, -3], [9, 0], [8, 3], [-1, 4]], color: '#2c2c34', z: 2 }, // cloak body
      { bone: 'torso', shape: 'capsule', r: 2.4, r2: 2.0, color: '#34343e', z: 3 },
      { bone: 'head', shape: 'circle', r: 2.8, color: '#2a2a32', z: 4 },
      { bone: 'head', shape: 'fn', z: 5, draw(pc, b, X, Y, flip) { // hood point + eye glints
        pc.set(X(b.ex - 3), Y(b.ey - 3), hex('#2a2a32')); pc.set(X(b.ex - 4), Y(b.ey - 4), hex('#24242a'));
        pc.set(X(b.ex + 1), Y(b.ey), hex('#d8f4f0'), { e: [120, 200, 190] });
      } },
      { bone: 'thighF', shape: 'capsule', r: 1.3, color: '#26262c', z: 6 },
      { bone: 'shinF', shape: 'capsule', r: 1.1, r2: 1.3, color: '#202026', z: 6 },
      { bone: 'armF', shape: 'capsule', r: 1, color: '#30303a', z: 7 },
      { bone: 'foreF', shape: 'capsule', r: 1, color: '#30303a', z: 7 },
    ],
  });
}

const clips = {
  idle: { fps: 6, duration: 2, keys: [
    { t: 0, pose: { thighB: 0.15, thighF: -0.15, shinB: 0, armB: -2.9 + PI, armF: 2.9 - PI, foreB: -0.3, foreF: -0.3 }, root: [0, 0] },
    { t: 1, pose: { thighB: 0.15, thighF: -0.15, armB: -2.95 + PI, armF: 2.95 - PI, foreB: -0.35, foreF: -0.35, torso: 0.05 }, root: [0, 1] },
  ] },
  run: { fps: 12, duration: 0.66, keys: [
    { t: 0, pose: { thighF: -0.9, shinF: 0.3, thighB: 0.7, shinB: 0.9, armF: 0.9, armB: -0.8, foreF: -0.8, foreB: -0.6, torso: 0.25 }, root: [0, 0] },
    { t: 0.165, pose: { thighF: -0.2, shinF: 0.5, thighB: 0.1, shinB: 1.4, armF: 0.2, armB: -0.2, foreF: -0.7, foreB: -0.7, torso: 0.25 }, root: [0, -1] },
    { t: 0.33, pose: { thighF: 0.7, shinF: 0.9, thighB: -0.9, shinB: 0.3, armF: -0.8, armB: 0.9, foreF: -0.6, foreB: -0.8, torso: 0.25 }, root: [0, 0] },
    { t: 0.495, pose: { thighF: 0.1, shinF: 1.4, thighB: -0.2, shinB: 0.5, armF: -0.2, armB: 0.2, foreF: -0.7, foreB: -0.7, torso: 0.25 }, root: [0, -1] },
  ] },
  jump: { fps: 12, loop: false, duration: 0.2, keys: [
    { t: 0, pose: { thighF: -0.9, shinF: 1.2, thighB: 0.3, shinB: 0.6, armF: -2.2, armB: -1.6, foreF: -0.4, foreB: -0.4, torso: 0.1 } },
  ] },
  fall: { fps: 12, loop: true, duration: 0.33, keys: [
    { t: 0, pose: { thighF: -0.5, shinF: 0.9, thighB: 0.4, shinB: 0.4, armF: -2.5, armB: -2.0, foreF: 0.3, foreB: 0.3, torso: 0.05 } },
    { t: 0.17, pose: { thighF: -0.4, shinF: 1.0, thighB: 0.5, shinB: 0.5, armF: -2.6, armB: -2.1, foreF: 0.4, foreB: 0.4, torso: 0.05 } },
  ] },
};

export class PlaceholderPlayer {
  constructor(gl, x, y) {
    this.body = makeBody(x - 4, y - 18, 8, 18);
    this.facing = 1; this.coyote = 0; this.jumpHeld = false;
    this.rig = makeRig(); this.anim = new Animator(this.rig, clips); this.anim.play('idle');
    this.pc = new PixelCanvas(40, 36); this.set = canvasSet(gl, this.pc); this.gl = gl;
    this.sprite = { set: this.set, x: 0, y: 0, w: 40, h: 36 };
    this.scarf = new VerletChain(7, 2, x, y - 16, { damping: 0.9, iterations: 3, gravity: 120, wind: 1 });
    this.lanternPhase = 0; this.px = this.body.x; this.py = this.body.y;
  }
  update(dt, scene, input, audio) {
    const b = this.body, ph = scene.physics;
    this.px = b.x; this.py = b.y;
    const ax = input.axisX();
    if (ax) this.facing = ax;
    const ground = b.onGround;
    const acc = (ax ? C.accel : C.decel) * (ground ? 1 : C.airMul);
    const target = ax * C.run;
    if (ax && Math.sign(b.vx) !== ax && b.vx !== 0) b.vx += ax * (C.accel + C.decel) * dt * (ground ? 1 : C.airMul);
    else if (b.vx < target) b.vx = Math.min(target, b.vx + acc * dt);
    else if (b.vx > target) b.vx = Math.max(target, b.vx - acc * dt);
    this.coyote = ground ? C.coyote : this.coyote - dt;
    if (this.coyote > 0 && input.pressed('jump', C.buffer)) { b.vy = -C.jump; this.coyote = 0; this.jumpHeld = true; audio && audio.sfx('jump'); }
    if (input.down('down') && input.pressed('jump', 0)) b.dropThrough = 0.2;
    if (this.jumpHeld && !input.down('jump') && b.vy < 0) { b.vy *= C.cut; this.jumpHeld = false; }
    let g = b.vy < 0 ? C.gRise : C.gFall;
    if (Math.abs(b.vy) < C.apexVy && input.down('jump')) g *= C.apexHang;
    b.vy = Math.min(C.maxFall, b.vy + g * dt);
    ph.moveBody(b, dt);
    if (b.onGround && !b.wasGround) { audio && audio.sfx('land'); scene.particles.emit('dust', b.x + 4, b.y + 18, 5); }
    const hz = ph.hazardAt(b);
    if (hz) { const s = scene.spawns.default; b.x = s[0] - 4; b.y = s[1] - 18; b.vx = b.vy = 0; this.px = b.x; this.py = b.y; }
    // anim state
    if (!b.onGround) this.anim.play(b.vy < 0 ? 'jump' : 'fall');
    else this.anim.play(Math.abs(b.vx) > 20 ? 'run' : 'idle');
    this.anim.update(dt);
    // scarf follows neck, wind blows it back
    this.rig.solve();
    const neck = this.rig.byName.torso;
    const nx = b.x + 4 + (this.facing > 0 ? neck.ex : -neck.ex), ny = b.y + 18 + neck.ey + 1;
    this.scarf.pin(0, nx, ny);
    this.scarf.update(dt, [-b.vx * 40 - this.facing * 400 + scene.particles.wind[0] * 10, -60], scene.t);
    this.lanternPhase += dt;
  }
  get center() { return { x: this.body.x + 4, y: this.body.y + 9 }; }
  draw(r, alpha) {
    const b = this.body;
    const x = Math.round(this.px + (b.x - this.px) * alpha), y = Math.round(this.py + (b.y - this.py) * alpha);
    // rasterise rig + scarf into the low-res canvas (origin = feet centre at (20, 33))
    const pc = this.pc; pc.clear();
    const ox = 20, oy = 33, wx = x + 4 - ox, wy = y + 18 - oy;
    this.scarf.rasterize(pc, (i, n) => hex(i < 2 ? '#3fae9e' : i < 5 ? '#2f8a80' : '#226a62'), wx + (b.x - x), wy + (b.y - y), { h: 0.7 });
    this.rig.rasterize(pc, ox, oy, this.facing < 0);
    // lantern on hip
    const hipX = ox + (this.facing > 0 ? -3 : 3), hipY = oy - 7 + Math.round(Math.sin(this.lanternPhase * 6) * 0.6);
    pc.set(hipX, hipY, hex('#6a4a22')); pc.set(hipX, hipY + 1, hex('#ffd890'), { e: [255, 190, 110] }); pc.set(hipX, hipY + 2, hex('#ffb060'), { e: [255, 150, 70] }); pc.set(hipX, hipY + 3, hex('#5a3a1a'));
    pc.computeNormals(1);
    updateSet(this.gl, this.set, pc);
    r.sprite(this.sprite, wx, wy, { z: 10, emissive: 1.6, occluder: false });
    r.light({ x: wx + hipX, y: wy + hipY + 1, color: [1, 0.7, 0.42], radius: 70, intensity: 0.9 * (1 - 0.1 * Math.sin(this.lanternPhase * 50)), z: 16, halo: 0.5, shadow: true, k: 10 });
  }
}
