// Undermine: a burglar who plays the job through the same controls you have (aim, hold the tool, walk, props,
// pumps, E), used to check that every job can be won. It is not clever: it plans a line from the cellar under the
// mains to the vault, digs it, props it as it goes, waits whenever a watchman would hear the next stroke, pumps
// when wet, fills its arms in the vault, walks home along its own trail, and leaves when the quota is banked.
import * as THREE from 'three/webgpu';
import { MAT } from './env.js';

const SOFT = new Set([MAT.LOAM, MAT.GRAVEL, MAT.RUBBLE, MAT.ROAD]);

export class Autopilot {
  constructor(game, world) { this.game = game; this.world = world; this.on = false; this.state = 'off'; }
  stop() { this.on = false; this.state = 'off'; }
  start(opts = {}) {
    const g = this.game, L = g.L, C = L.cellar, V = L.vault;
    this.opts = { careful: true, ...opts };
    let ty = Math.min(C.floor, V.floor);
    for (const m of L.mains) ty = Math.min(ty, m.y - m.r - 2.45);
    // out through the north wall, down a ramp, along under the street, up to the vault's south wall
    const exitX = Math.max(C.x - C.w / 2 + 1, Math.min(C.x + C.w / 2 - 1, V.x));
    const e0 = new THREE.Vector3(exitX, C.floor, C.z + C.d / 2 + 1.1);
    const vf = new THREE.Vector3(V.x, V.floor, V.z - V.d / 2 - V.thick - 0.9);
    const dir = new THREE.Vector3(vf.x - e0.x, 0, vf.z - e0.z).normalize();
    const drop = C.floor - ty, run = Math.max(2, drop * 1.7);
    const d0 = e0.clone().addScaledVector(dir, run); d0.y = ty;
    const into = new THREE.Vector3(V.x, V.floor, V.z);
    this.plan = [new THREE.Vector3(exitX, C.floor, C.z), e0, d0, new THREE.Vector3(vf.x, ty, vf.z), new THREE.Vector3(vf.x, V.floor, vf.z), into];
    this.wp = 1; this.on = true; this.state = 'tunnel'; this.lastProp = g.pos.clone(); this.stuckT = 0; this.lastPos = g.pos.clone(); this.waitT = 0;
    this.path = null; this.pi = 0; this.t = 0; this.log = []; this.propT = -9;
    return this.plan.map((p) => p.toArray().map((v) => +v.toFixed(1)));
  }
  _face(p, pitchBias = null) {
    const g = this.game; g.eyePos();
    const dx = p.x - g.pos.x, dz = p.z - g.pos.z;
    g.yaw = Math.atan2(-dx, -dz);
    if (pitchBias !== null) g.pitch = pitchBias;
  }
  // would the next bite be heard?
  _risky(tool) {
    const g = this.game; g.eyePos(); g.aimDir();
    const lvl = tool === 'drill' ? (g.kit.quiet ? 0.35 : 0.7) : 0.4;
    const p = g.eye.clone().addScaledVector(g.aim, 1.2);
    for (const gd of g.guards) { if (gd.susp > 0.12) return true; if (lvl * g.hear(gd, p) > 0.095) return true; }
    return false;
  }
  drive(dt, input) {
    const g = this.game, w = this.world; if (g.phase !== 'play') { this.on = false; return; }
    this.t += dt;
    input.x = 0; input.z = 0; input.use = false; input.alt = false; input.jump = false; input.run = false;
    g.eyePos(); g.aimDir();
    // stuck detection
    if (this.t % 1 < dt) { this.stuck = Math.hypot(this.lastPos.x - g.pos.x, this.lastPos.z - g.pos.z) < 0.15 && Math.abs(this.lastPos.y - g.pos.y) < 0.3; this.lastPos.copy(g.pos); }
    // breathe
    if (g.water.level > g.eye.y - 0.2) input.jump = true;
    if (this.state === 'tunnel') return this._tunnel(dt, input);
    if (this.state === 'loot') return this._loot(dt, input);
    if (this.state === 'home' || this.state === 'back') return this._follow(dt, input);
    if (this.state === 'leave') {
      const s = g.street.stairs; this._face(new THREE.Vector3(s.x, 0, s.z + 0.6), -0.1);
      if (Math.hypot(g.pos.x - s.x, g.pos.z - (s.z + 0.6)) > 1.0) input.z = 1; else g.interact();
    }
  }
  _tunnel(dt, input) {
    const g = this.game, w = this.world, tgt = this.plan[this.wp];
    const hd = Math.hypot(tgt.x - g.pos.x, tgt.z - g.pos.z), vd = tgt.y - g.pos.y;
    if (w.inRoom(g.pos.x, g.pos.y + 0.5, g.pos.z) === 2 || (w.vaultOpen && this.wp >= this.plan.length - 1 && hd < 2.5)) {
      this.state = 'loot'; this.toVault = g.trail.slice(); return;
    }
    if (hd < 0.6 && Math.abs(vd) < 0.9) { this.wp = Math.min(this.plan.length - 1, this.wp + 1); return; }
    // never sink a shaft you cannot climb back out of: carry the ramp on towards the next mark instead
    let nw = this.wp + 1;
    while (nw < this.plan.length && Math.hypot(this.plan[nw].x - tgt.x, this.plan[nw].z - tgt.z) < 1) nw++;
    if (hd < 1.4 && vd < -0.4 && nw < this.plan.length) { this.wp = nw; return; }
    // look along the line; down a ramp, up a ramp, or level
    let pitch = Math.abs(vd) < 0.3 ? -0.05 : vd < 0 ? -0.42 : 0.4;
    if (hd < 1.4 && vd < -0.4) pitch = -1.25;                // right over it: dig straight down
    if (hd < 1.4 && vd > 0.5) pitch = 0.9;
    this._face(tgt, pitch);
    g.eyePos(); g.aimDir();
    // props: every couple of metres under soft ground, and at once under anything groaning
    const above = w.matAt(g.pos.x, g.pos.y + 2.2, g.pos.z);
    const ws = g.worstStrain;
    const gap = SOFT.has(above) ? 2.1 : above === MAT.CLAY ? 3.6 : 1e9;
    const near = ws && Math.hypot(ws.p.x - g.pos.x, ws.p.z - g.pos.z) < 1.8;
    const groan = near && ws.s > 0.55 && !g.supported(ws.p.x, ws.p.y - 0.6, ws.p.z);
    if (!g.inCellar() && this.t - (this.propT || -9) > 1.5 && ((g.pos.distanceTo(this.lastProp) > gap && g.supported(g.pos.x, g.pos.y + 1.2, g.pos.z) === null) || groan)) {
      if (groan) { this._face(ws.p, -0.2); g.aimDir(); }          // put it under the ceiling that is groaning
      if (g.kit.props > 0 && g.placeProp()) { this.lastProp.copy(g.pos); this.propT = this.t; return; }
    }
    // pumps: put one down at the low point when the water is over the boots
    if (g.water.level > g.pos.y + 0.25 && g.pumpsLeft() > 0 && !g.pumps.some((p) => p.p.distanceTo(g.pos) < 3)) { g.placePump(); return; }
    // the way ahead: open enough to walk?
    const fx = -Math.sin(g.yaw), fz = -Math.cos(g.yaw);
    let ahead = 0, hi = -1;
    // (the body is a stack of 0.28 m spheres: anything over ~0.3 a stride ahead stops it)
    for (const h of [1.4, 1.15, 0.9, 0.6, 0.35]) for (const s of [0.3, 0.5, 0.7]) {
      const d = w.density(g.pos.x + fx * s, g.pos.y + h, g.pos.z + fz * s);
      if (h > 0.5 && s > 0.4) ahead = Math.max(ahead, d);
      if (d >= (s < 0.4 ? 0.32 : 0.45)) hi = h;                // the lowest thing in the way
    }
    let t = g.target(2.0);
    // something in the way between knee and head that the line of sight misses: look at it and dig it out
    if (this.stuck && (t < 0 || t > 1.6) && hi > 0 && pitch > -1) {
      g.pitch = Math.max(vd < -0.3 ? -1.2 : -0.35, Math.min(0.6, Math.atan2(g.pos.y + hi - g.eye.y, 0.6)));
      g.aimDir(); t = g.target(2.0);
    }
    const m = t > 0 ? w.matAt(g.eye.x + g.aim.x * (t + 0.1), g.eye.y + g.aim.y * (t + 0.1), g.eye.z + g.aim.z * (t + 0.1)) : -1;
    const hard = m === MAT.ROCK || m === MAT.CONCRETE || (g.blockedT && g.t - g.blockedT < 0.6);
    const tool = hard ? 'drill' : 'pick';
    if (g.tool !== tool) g.setTool(tool);
    const face = t > 0 && t < (pitch < -1 ? 2.3 : 1.6);
    if (face || ahead > 0.45 || hi > 0) {
      if (this.opts.careful && this._risky(tool)) { this.waitT += dt; return; }
      input.use = true;
    }
    // going down: wait until the floor in front has actually been cut lower before stepping onto it
    const sd = t > 0 ? Math.min(1.5, Math.max(0.8, t * Math.cos(g.pitch) + 0.3)) : 0.8;
    const fm = w.matAt(g.pos.x + fx * sd, g.pos.y - 0.3, g.pos.z + fz * sd);
    const hardFloor = fm === MAT.ROCK || fm === MAT.CONCRETE;
    const sunk = vd > -0.3 || (hardFloor && vd > -0.6) || w.density(g.pos.x + fx * sd, g.pos.y - 0.2, g.pos.z + fz * sd) < 0.5;
    if (!sunk) {
      if (t < 0) { g.pitch = Math.atan2(-1.45, sd); g.aimDir(); }     // nothing in the line of sight: hack at the lip in front
      if (hardFloor && g.tool !== 'drill') g.setTool('drill');
      if (this.opts.careful && this._risky(g.tool)) { input.use = false; this.waitT += dt; return; }
      input.use = true;
    }
    if ((ahead < 0.5 || (vd < -0.3 && t < 0)) && sunk && pitch > -1) input.z = 1;
    if (pitch < -1 && (t < 0 || t > 2.3) && hd > 0.35) input.z = 0.6;   // the pit is dug: step down into it
    if (this.trace && this.t % 0.5 < dt) this.trace.push([g.pos.x, g.pos.y, g.pos.z, g.pitch, t, hi, ahead, input.use ? 1 : 0, input.z].map((v) => +(+v).toFixed(2)).join(' '));
    if (this.stuck && input.z && !this._risky(g.tool)) {
      input.use = true;
      input.jump = hi > 0 && hi <= 0.6 && w.density(g.pos.x, g.pos.y + 1.75, g.pos.z) < 0.3;
      // nothing to hit and still not moving: the roof is low; look up at it and take it down
      if (hi < 0 && this.t % 2 < 1) { g.pitch = 0.5; g.aimDir(); }
    }
  }
  _loot(dt, input) {
    const g = this.game;
    const left = g.street.loot.filter((i) => !i.taken);
    const need = g.L.quota - g.banked - g.carried.reduce((s, k) => s + (k === 'gold' ? 450 : 300), 0);
    if (g.carried.length >= g.capacity || !left.length || need <= 0) {
      this.state = 'home'; this.path = (this.toVault || g.trail).slice().reverse(); this.pi = 0; return;
    }
    // gold first
    left.sort((a, b) => (a.kind === b.kind ? a.pos.distanceTo(g.pos) - b.pos.distanceTo(g.pos) : a.kind === 'gold' ? -1 : 1));
    const it = left[0];
    const it2 = g.nearestLoot();
    if (it2) { g.interact(); return; }
    const p = it.pos.clone(); g.eyePos();
    this._face(p, Math.atan2(p.y + 0.2 - g.eye.y, Math.max(0.3, Math.hypot(p.x - g.pos.x, p.z - g.pos.z))));
    input.z = 1;
    if (this.stuck) this._unstick(input, g.pos);
  }
  _unstick(input, tgt) {
    const g = this.game;
    // something has come down across the way (or the way was always tight): find it, look at it, dig it
    const w = this.world, fx = -Math.sin(g.yaw), fz = -Math.cos(g.yaw);
    let hi = -1;
    for (const h of [1.4, 1.15, 0.9, 0.6, 0.35]) for (const s of [0.3, 0.5, 0.7]) if (w.density(g.pos.x + fx * s, g.pos.y + h, g.pos.z + fz * s) >= (s < 0.4 ? 0.32 : 0.45)) hi = h;
    // the way goes up: cut a ramp up into it; otherwise clear what is in front, but never dig the floor out from under you
    if (tgt.y - g.pos.y > 0.4) g.pitch = 0.45;
    else if (hi > 0) g.pitch = Math.max(-0.35, Math.min(0.6, Math.atan2(hi - 1.3, 0.6)));
    g.eyePos(); g.aimDir();
    const t = g.target(2.2);
    const m = t > 0 ? w.matAt(g.eye.x + g.aim.x * (t + 0.1), g.eye.y + g.aim.y * (t + 0.1), g.eye.z + g.aim.z * (t + 0.1)) : -1;
    const tool = m === MAT.ROCK || m === MAT.CONCRETE || (g.blockedT && g.t - g.blockedT < 0.6) ? 'drill' : 'pick';
    if (g.tool !== tool) g.setTool(tool);
    if (!(this.opts.careful && this._risky(tool))) input.use = true;
    input.jump = hi > 0 && hi <= 0.6;
  }
  _follow(dt, input) {
    const g = this.game, P = this.path;
    if (this.state === 'home' && g.inCellar(g.pos, -0.3) && g.carried.length === 0) {
      if (g.banked >= g.L.quota) { this.state = 'leave'; return; }
      this.state = 'back'; this.path = this.toVault.slice(); this.pi = 0; return;
    }
    if (this.state === 'back' && (this.world.inRoom(g.pos.x, g.pos.y + 0.5, g.pos.z) === 2 || this.pi >= P.length - 2)) { this.state = 'loot'; return; }
    while (this.pi < P.length - 1 && P[this.pi].distanceTo(g.pos) < 0.9) this.pi++;
    // skip ahead to the furthest point we are close to
    for (let k = this.pi + 1; k < Math.min(P.length, this.pi + 8); k++) if (P[k].distanceTo(g.pos) < 0.8) this.pi = k;
    let ti = Math.min(P.length - 1, this.pi);
    while (ti < P.length - 1 && Math.hypot(P[ti].x - g.pos.x, P[ti].z - g.pos.z) < 0.8) ti++;   // something to face, not a point overhead
    const tgt = P[ti];
    if (this.state === 'home' && this.pi >= P.length - 1) { const C = g.world.cellarBox.c; this._face(new THREE.Vector3(C[0], 0, C[2]), -0.1); input.z = 1; return; }
    this._face(tgt, Math.max(-0.6, Math.min(0.5, Math.atan2(tgt.y - g.pos.y, Math.max(0.6, Math.hypot(tgt.x - g.pos.x, tgt.z - g.pos.z))))));
    input.z = 1; input.run = !g.carried.length;
    // a groaning ceiling on the way: shore it
    const ws = g.worstStrain;
    if (ws && ws.s > 0.5 && Math.hypot(ws.p.x - g.pos.x, ws.p.z - g.pos.z) < 1.8 && g.kit.props > 0 && !g.inCellar() && this.t - (this.propT || -9) > 1.5 && !g.supported(ws.p.x, ws.p.y - 0.6, ws.p.z)) { g.eyePos(); g.aimDir(); if (g.placeProp()) this.propT = this.t; }
    if (this.stuck) this._unstick(input, tgt);
    else if (g.tool !== 'pick') g.setTool('pick');
  }
}
