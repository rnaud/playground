// Undermine: the rules of the job.
//
//   you        a 1.5 m capsule walking on the CPU density field; carrying bags slows you, water slows you more
//   digging    the pick bites soft ground in strokes; rock and concrete need the drill, which is loud. Facing level,
//              the bite is shaped like a tunnel you can walk into; looking up or down it is a ball, for shafts/ramps
//   ceilings   every metre of tunnel you open under soft ground gathers strain (faster in gravel, wider spans and
//              wet ground; clay barely, rock and brick never). A prop holds ~2.3 m around it. Strain shows as
//              cracks, trickling grit and groans; at 1 the ceiling comes down as rubble (and opens into the street
//              if it is shallow). Under it, you are done
//   water      one bathtub per tunnel network: the table seeps in below its level, a burst main pours, pumps drain
//              while their intakes are under. Your head under water for too long and you are done
//   noise      every stroke, the drill, collapses, pumps and the cart are sources with a loudness; a watchman hears
//              loudness / (1 + (d / 5 m)^2). Over his threshold suspicion climbs: at 35% he stops and listens, at
//              100% he blows his whistle. Out of earshot it ebbs away
//   the job    bring at least the quota back to the cellar and climb the stairs before dawn
import * as THREE from 'three/webgpu';
import { U, CELL, NX, NY, NZ, OX, OY, OZ, MAT, MAT_NAMES, STRAIN_PTS, MAX_STRAIN, KERB } from './env.js';
import { idx, wx, wy, wz, ix, iy, iz } from './world.js';
import { LOOT_VALUE } from './levels.js';
import { makeGuard, makeMiner, makeProp, makePump, makeCart, makeRails } from './scene.js';

const R = 0.28, H = 1.45, EYE = 1.3;
const CX = NX >> 1, CY = NY >> 1, CZ = NZ >> 1;
const STRAIN_RATE = [0, 1 / 20, 1 / 95, 1 / 8, 0, 0, 0, 1 / 10, 0, 1 / 20];
const NOISE = { pick: [0, 0.22, 0.26, 0.3, 0.35, 0.4, 0.4, 0.18, 0.5, 0.24], drill: 0.7, quietDrill: 0.35, collapse: 1.0, burst: 0.7, pump: 0.11, cart: 0.14, prop: 0.2 };
export const HAND_CAP = 3, CART_CAP = 8;
const V = () => new THREE.Vector3();
const fmtClock = (m) => { const h = Math.floor(m / 60) % 24, mm = Math.floor(m % 60); return String(h).padStart(2, '0') + ':' + String(mm).padStart(2, '0'); };
export { fmtClock };

export class Game {
  constructor(world, opts) {
    this.world = world; this.fx = opts.fx; this.sound = opts.sound; this.root = opts.root; this.on = opts.on || (() => {});
    this.pos = V(); this.vel = V(); this.yaw = 0; this.pitch = 0; this.aim = new THREE.Vector3(0, 0, -1);
    this.eye = V(); this._a = V(); this._b = V(); this._c = V(); this._g = V(); this._d = V();
    this.miner = makeMiner(); this.root.add(this.miner);
    this.rails = makeRails(); this.root.add(this.rails);
    this.objRoot = new THREE.Group(); this.root.add(this.objRoot);
  }

  // ---------------------------------------------------------------- a fresh job
  load(L, levelIndex, kit, street) {
    this.L = L; this.level = levelIndex; this.kit = { ...kit }; this.street = street;
    this.phase = 'play'; this.t = 0; this.clock = L.clock.start; this.failure = null; this.result = null;
    const C = this.world.cellarBox;
    this.pos.set(C.c[0] + 0.8, L.cellar.floor + 0.02, C.c[2]); this.vel.set(0, 0, 0);
    const dx = L.vault.x - this.pos.x, dz = L.vault.z - this.pos.z;
    this.yaw = Math.atan2(-dx, -dz); this.pitch = -0.05;
    this.grounded = false; this.breath = 1; this.inWater = 0; this.headUnder = false;
    this.carried = []; this.tool = 'pick'; this.swingT = 0; this.strokeT = 0; this.drilling = false; this.drillT = 0; this.shake = 0; this.hurt = 0;
    this.props = []; this.pumps = []; this.objRoot.clear();
    this.strain = new Map(); this.strainT = 0; this.creakT = 0;
    this.water = { vol: 0, level: -100, bursts: [] };
    this.emitters = []; this.noise = 0; this.noiseSrc = V(); this.heardMax = 0; this.threshold = 1;
    this.banked = 0; this.lootTaken = 0;
    this.stats = { collapses: 0, dug: 0, listened: 0, peakNoise: 0, propsUsed: 0, drillSec: 0, maxWater: 0 };
    this.log = []; this.noiseTrace = []; this.traceT = 0;
    this.leaveArmed = 0; this.prompt = ''; this.hint = null; this.hintT = 0;
    this.trail = [this.pos.clone()]; this.rails.userData.clear();
    this.cart = null;
    if (kit.cart) { const m = makeCart(); this.objRoot.add(m); this.cart = { mesh: m, pos: this.pos.clone().add(new THREE.Vector3(-0.8, 0, 0.6)), loot: [], trailI: 0, moving: 0 }; m.position.copy(this.cart.pos); }
    this.guards = L.guards.map((gd, i) => {
      const mesh = makeGuard(!!gd.dog); this.objRoot.add(mesh);
      const p = new THREE.Vector3(gd.route[0][0], 0, gd.route[0][1]);
      return { i, def: gd, mesh, pos: p, wp: 1, dirW: 1, pause: 1 + i * 2, state: 'walk', susp: 0, stepT: 0, phase: 0, face: 0, heard: 0, listenT: 0, name: gd.dog ? 'the dog' : i === 0 ? 'the watchman' : L.guards.length > 2 && i === 2 ? 'the night porter' : 'the porter' };
    });
    // the tutorial
    this.tut = L.tutorial ? { step: 0, t: 0, done: [] } : null;
    this.lastVaultOpen = false;
    this.event('Down the cellar steps. ' + fmtClock(this.clock) + '.');
    this.miner.visible = false;
  }

  event(text, pos = null, kind = 'info') { this.log.push({ t: this.clock, text, pos: pos ? pos.clone() : null, kind }); this.on('event', { text, kind }); }
  say(text, ms = 3000) { this.hint = text; this.hintT = ms / 1000; }

  // ---------------------------------------------------------------- helpers
  get capacity() { return HAND_CAP + (this.cart ? CART_CAP : 0); }
  get loadCount() { return this.carried.length; }
  aimDir(out = this.aim) { const cp = Math.cos(this.pitch); return out.set(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp); }
  eyePos(out = this.eye) { return out.set(this.pos.x, this.pos.y + EYE, this.pos.z); }
  depth() { return -(this.pos.y); }
  inCellar(p = this.pos, pad = 0.1) { return this.world.inRoom(p.x, p.y + 0.5, p.z, pad) === 1; }
  addNoise(pos, level, tau = 0.3, kind = '') { this.emitters.push({ p: pos.clone(), l: level, tau, kind }); }

  // ---------------------------------------------------------------- one step
  update(dt, input) {
    if (this.phase !== 'play') { this._animate(dt); return; }
    this.t += dt;
    this.clock += dt / this.L.clock.rate;
    U.dawn.value = Math.max(0, Math.min(1, (this.clock - (this.L.clock.dawn - 35)) / 35));
    this.hintT -= dt; if (this.hintT <= 0) this.hint = null;
    this.aimDir(); this.eyePos();
    this._move(dt, input);
    this._tools(dt, input);
    this._water(dt);
    this.strainT += dt; if (this.strainT >= 0.1) { this._strain(this.strainT); this.strainT = 0; }
    this._noise(dt);
    this._guards(dt);
    this._cart(dt);
    this._loot(dt, input);
    this._tutorial(dt);
    this._animate(dt);
    if (this.world.dirtyHi[0] >= 0) {
      const r = this.world.connect();
      this.world.flush();
      if (r.vaultJustOpened) { this.sound.vault(); this.event('Into the vault.', this.pos, 'good'); this.on('toast', { a: 'The vault is open', b: 'E takes a bag · each one slows you' }); this.shake = Math.max(this.shake, 0.3); }
    }
    // dawn
    const left = this.L.clock.dawn - this.clock;
    if (left < 30 && !this._warned30) { this._warned30 = true; this.on('toast', { a: 'Half an hour to dawn', b: 'the day shift comes on at ' + fmtClock(this.L.clock.dawn) }); this.sound.deny(); }
    if (left <= 0) this.lose('dawn', 'Dawn. The day shift found the hole.', this.pos);
  }

  // ---------------------------------------------------------------- moving
  _move(dt, input) {
    const w = this.world, p = this.pos, v = this.vel;
    const load = this.carried.length, cartLoad = this.cart ? this.cart.loot.length : 0;
    const handLoad = Math.max(0, load - cartLoad);
    const wade = Math.max(0, Math.min(1, (this.water.level - p.y) / 1.2));
    this.inWater = wade;
    const speed = 2.7 * Math.max(0.35, 1 - 0.15 * handLoad - 0.03 * cartLoad) * (1 - 0.5 * wade) * (input.run ? 1.35 : 1);
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    // right = (cos yaw, 0, -sin yaw)
    let wxv = fx * input.z + Math.cos(this.yaw) * input.x, wzv = fz * input.z - Math.sin(this.yaw) * input.x;
    const l = Math.hypot(wxv, wzv); if (l > 1) { wxv /= l; wzv /= l; }
    const acc = this.grounded ? 14 : 4;
    v.x += (wxv * speed - v.x) * Math.min(1, acc * dt); v.z += (wzv * speed - v.z) * Math.min(1, acc * dt);
    const swim = wade > 0.75;
    v.y -= (swim ? 3 : 15) * dt;
    if (swim) { v.y *= Math.exp(-2.5 * dt); if (input.jump) v.y = Math.min(v.y + 12 * dt, 1.6); }
    else if (input.jump && this.grounded) { v.y = 4.4; this.grounded = false; }
    // integrate in small steps against the density field
    const n = Math.max(1, Math.ceil(Math.hypot(v.x, v.y, v.z) * dt / 0.08));
    const h = dt / n;
    let ground = false;
    for (let s = 0; s < n; s++) {
      p.addScaledVector(v, h);
      for (let it = 0; it < 3; it++) {
        for (const oy of [0.6, 0.95, H - R]) {
          const cy = p.y + oy, d = w.density(p.x, cy, p.z);
          let out = (0.5 - d) * 2 * CELL;                           // distance from the surface, outward (rough)
          if (out < R) {
            w.gradient(p.x, cy, p.z, this._g, 0.2); const gl = this._g.length();
            if (gl < 1e-5) continue;
            // a half-dug face has a shallow field: measure the real distance with the slope
            out = (0.5 - d) / Math.max(0.5, Math.min(2.5, gl / 0.4));
            if (out >= R) continue;
            this._g.multiplyScalar(-1 / gl);
            const push = Math.min(0.25, R - out);
            p.addScaledVector(this._g, push);
            const vn = v.dot(this._g); if (vn < 0) v.addScaledVector(this._g, -vn);
            if (oy === R && this._g.y > 0.45) ground = true;
          }
          // water mains are solid iron
          const pd = w.pipeDist(p.x, cy, p.z) - R;
          if (pd < 0) for (const pm of this.L.mains) { const dy = cy - pm.y, dz = p.z - pm.z, dl = Math.hypot(dy, dz); if (dl - pm.r - R < 0 && dl > 1e-4) { const k = (pm.r + R - dl); p.y += dy / dl * k; p.z += dz / dl * k; if (dy > 0.2) ground = true; } }
        }
      }
    }
    // feet: find the floor in a short column under (and just above) the boots; lips up to half a metre are stepped onto
    if (v.y <= 0.5) {
      const col = (y) => Math.max(w.density(p.x, y, p.z), w.density(p.x + 0.12, y, p.z), w.density(p.x - 0.12, y, p.z), w.density(p.x, y, p.z + 0.12), w.density(p.x, y, p.z - 0.12));
      let floor = null;
      if (col(p.y + 0.5) < 0.5) for (let h = 0.45; h >= -0.12; h -= 0.04) { if (col(p.y + h) >= 0.5) { floor = p.y + h + 0.04; break; } }
      if (floor !== null && floor >= p.y - 0.12) {
        if (floor > p.y) p.y += Math.min(floor - p.y, 4 * dt + 0.02); else p.y = floor;
        ground = true;
      }
    }
    if (ground && v.y < 0) v.y = 0;
    this.grounded = ground;
    // stay in the block, below the street
    p.x = Math.max(OX + 1.5, Math.min(OX + (NX - 3) * CELL, p.x)); p.z = Math.max(OZ + 1.5, Math.min(OZ + (NZ - 3) * CELL, p.z));
    if (p.y < OY + 2) { p.y = OY + 2; v.y = 0; }
    if (p.y > 0.2) { p.y = 0.2; v.y = Math.min(v.y, 0); }
    // breath
    this.eyePos();
    const under = this.water.level > this.eye.y + 0.05;
    if (under && !this.headUnder) { this.sound.splash(); }
    if (!under && this.headUnder && this.breath < 0.7) this.sound.gasp();
    this.headUnder = under;
    const lungs = this.kit.lung ? 20 : 8;
    if (under) { this.breath -= dt / lungs; if (this.breath <= 0) this.lose('drowned', 'Drowned in the tunnel. The water came up faster than you could pump it.', this.pos); }
    else this.breath = Math.min(1, this.breath + dt / 3);
    // the trail (for the cart, and for the autopilot coming home)
    const last = this.trail[this.trail.length - 1];
    if (last.distanceTo(p) > 0.5 && this.grounded) this.trail.push(p.clone());
    if (this.trail.length > 4000) this.trail.splice(0, 1000);
  }

  // ---------------------------------------------------------------- tools
  setTool(t) {
    if (this.tool === t) return;
    if ((t === 'prop' && this.kit.props <= 0) || (t === 'pump' && this.pumpsLeft() <= 0)) { this.sound.deny(); this.say(t === 'prop' ? 'No props left' : 'No pumps left'); return; }
    this.tool = t; this.sound.ui(); this.swingT = 0.25;
  }
  pumpsLeft() { return (this.kit.pumps || 0) - this.pumps.length; }
  target(max = 2.4) {
    const t = this.world.ray(this.eye, this.aim, max, 0.06, 0.4);   // a touch short of the face, so a half-cut lip still counts
    return t < max ? t : -1;
  }
  _tools(dt, input) {
    this.strokeT -= dt; this.swingT = Math.max(0, this.swingT - dt);
    this.drilling = false;
    if (input.alt && !this._altWas) this.placeProp();
    this._altWas = input.alt;
    if (!input.use) { this._useWas = false; this.sound.drill(false); return; }
    const first = !this._useWas; this._useWas = true;
    if (this.tool === 'pick') { if (this.strokeT <= 0) { this.strokeT = 0.42; this.swingT = 0.42; this.stroke('pick'); } }
    else if (this.tool === 'drill') {
      this.drilling = true; this.stats.drillSec += dt;
      this.drillT -= dt;
      const q = this.kit.quiet ? NOISE.quietDrill : NOISE.drill;
      const t = this.target(2.2);
      const hit = t > 0;
      if (this.drillT <= 0) { this.drillT = 0.12; this.stroke('drill'); }        // (a lip at the knees counts, as with the pick)
      this.addNoise(hit ? this._d.copy(this.eye).addScaledVector(this.aim, t) : this.eye, hit ? q : q * 0.4, 0.15, 'drill');
      this.sound.drill(true, this._lastMat || 4, this.kit.quiet);
      this.shake = Math.max(this.shake, hit ? 0.05 : 0.015);
    } else if (this.tool === 'prop' && first) this.placeProp();
    else if (this.tool === 'pump' && first) this.placePump();
  }
  // one bite at what the eye is on
  stroke(tool) {
    let t = this.target(tool === 'drill' ? 2.2 : 2.4);
    if (t < 0 && Math.abs(this.aim.y) < 0.5) {
      // nothing at eye level: take the lip at your knees, the way anyone swinging a pick would
      const save = this.aim.clone();
      const hz = Math.hypot(save.x, save.z) || 1;
      this.aim.set(save.x / hz * 0.7, -(EYE - 0.55), save.z / hz * 0.7).normalize();
      t = this.target(1.9);
      if (t < 0) this.aim.copy(save);
    }
    if (t < 0) { if (tool === 'pick') this.sound.swing(); return null; }
    const hit = this._a.copy(this.eye).addScaledVector(this.aim, t);
    const op = this.brush(hit, tool);
    const res = this.world.dig(op);
    let m = 1, best = 0; for (let i = 0; i < 10; i++) if (res.mats[i] > best) { best = res.mats[i]; m = i; }
    this._lastMat = m;
    const back = this._c.copy(this.aim).multiplyScalar(-1);
    if (res.moved > 0.002) {
      this.stats.dug += res.moved;
      if (tool === 'pick') { this.sound.pick(m, res.moved / 0.3); this.addNoise(hit, NOISE.pick[m] || 0.25, 0.35, 'pick'); this.shake = Math.max(this.shake, 0.06); }
      this.fx.puff(hit, 2 + Math.min(4, Math.round(res.moved * 6)), m, 0.6, 0.7);
      if (Math.random() < 0.7) this.fx.chunks(hit, 1 + (res.moved > 0.2 ? 2 : 0), m, back.setY(0.4), 2.2, 0.4);
      if (m === MAT.ROCK || m === MAT.CONCRETE || m === MAT.BRICK) this.fx.sparks(hit, tool === 'drill' ? 3 : 5, back);
      U.dust.value = Math.min(3, U.dust.value + res.moved * 1.4);
      for (const i of res.opened) this._openCoarse(i);
    }
    if (res.blocked >= 0 && res.moved < 0.01) {
      if (tool === 'pick') {
        this.sound.clink(); this.fx.sparks(hit, 6, back); this.addNoise(hit, 0.3, 0.3, 'pick'); this.shake = Math.max(this.shake, 0.1);
        this.say(MAT_NAMES[res.blocked].replace(/^./, (c) => c.toUpperCase()) + ': the pick just rings off it. Drill [2]');
        this.blockedT = this.t;
      }
    }
    if (res.crust) this.say('Any higher and you are in the road. Stay under the crust.');
    if (res.burst) this.burstMain(res.burst);
    return res;
  }
  brush(hit, tool) {
    const a = this.aim, p = this.pos;
    const flat = Math.abs(a.y) < 0.55;
    const h = Math.hypot(a.x, a.z) || 1;
    const cx = hit.x + a.x / h * 0.14, cz = hit.z + a.z / h * 0.14;
    if (flat) {
      // a tunnel-sized bite centred on your line of sight: look level and the floor stays where your boots are,
      // look a little down (or up) and the tunnel ramps down (or up) at that slope
      const fl = Math.abs(a.y) < 0.1 ? 0 : a.y / h;
      const dh = Math.max(0.6, Math.hypot(cx - p.x, cz - p.z));
      const yc = p.y + 0.95 + fl * dh * 0.9;
      // always leave a tunnel you can stand up in: floor no higher than your boots (unless you are aiming up a ramp),
      // roof clear of your hat
      const lo = a.y > 0.1 ? yc - 0.22 : Math.min(yc - 0.22, p.y + 0.74), hi = Math.max(yc + 0.28, p.y + 1.12);
      return { a: new THREE.Vector3(cx, lo, cz), b: new THREE.Vector3(cx, hi, cz), r: 0.86, tool };
    }
    const c = hit.clone().addScaledVector(a, 0.3);
    return { a: c, b: c.clone(), r: 0.78, tool };
  }

  placeProp() {
    if (this.kit.props <= 0) { this.sound.deny(); this.say('No props left. Buy more between jobs.'); return false; }
    const w = this.world, h = Math.hypot(this.aim.x, this.aim.z) || 1;
    const base = this._b.set(this.pos.x + this.aim.x / h * 0.9, this.pos.y + 0.9, this.pos.z + this.aim.z / h * 0.9);
    if (w.density(base.x, base.y, base.z) > 0.45) base.set(this.pos.x, this.pos.y + 0.9, this.pos.z);
    const dn = w.ray(base, new THREE.Vector3(0, -1, 0), 3), up = w.ray(base, new THREE.Vector3(0, 1, 0), 3.5);
    if (dn >= 3 || up >= 3.5) { this.sound.deny(); this.say('Nothing above to hold up here'); return false; }
    const y0 = base.y - dn, y1 = base.y + up, ht = y1 - y0;
    if (ht < 0.9) { this.sound.deny(); this.say('Too low for a prop'); return false; }
    // the legs go out against the walls, as far as there is room
    const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw), down = new THREE.Vector3(0, -1, 0), legs = [];
    for (const sg of [-1, 1]) {
      let off = 0.7;
      while (off > 0.2 && w.density(base.x + rx * off * sg, base.y, base.z + rz * off * sg) > 0.3) off -= 0.1;
      const lb = new THREE.Vector3(base.x + rx * off * sg, base.y, base.z + rz * off * sg);
      const ly = Math.min(ht - 0.9, Math.max(-0.5, (lb.y - w.ray(lb, down, 2.5)) - y0));
      legs.push({ off: off * sg, y: ly });
    }
    const m = makeProp(ht + 0.05, this.yaw, legs); m.position.set(base.x, y0 - 0.02, base.z); this.objRoot.add(m);
    this.props.push({ p: new THREE.Vector3(base.x, y0, base.z), y0, y1, mesh: m });
    this.kit.props--; this.stats.propsUsed++;
    this.sound.knock(); this.addNoise(base, NOISE.prop, 0.3, 'prop');
    this.fx.puff(this._c.set(base.x, y1 - 0.1, base.z), 4, MAT.LOAM, 0.6, 0.4);
    this.on('placed', 'prop');
    if (this.kit.props <= 0 && this.tool === 'prop') this.tool = 'pick';
    return true;
  }
  placePump() {
    if (this.pumpsLeft() <= 0) { this.sound.deny(); this.say('No pumps left'); return false; }
    const w = this.world, h = Math.hypot(this.aim.x, this.aim.z) || 1;
    const base = this._b.set(this.pos.x + this.aim.x / h * 0.8, this.pos.y + 0.6, this.pos.z + this.aim.z / h * 0.8);
    if (w.density(base.x, base.y, base.z) > 0.45) base.set(this.pos.x, this.pos.y + 0.6, this.pos.z);
    const dn = w.ray(base, new THREE.Vector3(0, -1, 0), 3);
    if (dn >= 3) { this.sound.deny(); return false; }
    const m = makePump(); m.position.set(base.x, base.y - dn, base.z); m.rotation.y = this.yaw; this.objRoot.add(m);
    this.pumps.push({ p: m.position.clone(), mesh: m, running: false });
    this.sound.clunk(); this.on('placed', 'pump');
    if (this.pumpsLeft() <= 0 && this.tool === 'pump') this.tool = 'pick';
    return true;
  }

  burstMain(at) {
    this.water.bursts.push({ p: at.clone(), age: 0 });
    this.sound.burst(); this.shake = 0.35;
    this.addNoise(at, NOISE.burst, 1.5, 'burst');
    this.event('Burst the water main!', at, 'bad');
    this.on('toast', { a: 'You burst the main', b: 'get clear, or get pumping' });
  }

  // ---------------------------------------------------------------- water
  _water(dt) {
    const w = this.world, W = this.water, L = this.L;
    let inflow = 0, outflow = 0;
    const below = w.volumeBelow(L.wt);
    inflow += 0.012 * below * Math.max(0, Math.min(1, (L.wt - W.level) / 0.5 + (W.level < -50 ? 1 : 0)));
    let hiss = 0;
    for (const b of W.bursts) { b.age += dt; const f = 1.7 * Math.exp(-b.age / 45); inflow += f; hiss = Math.max(hiss, f / 1.7); if (Math.random() < dt * 30 * f) this.fx.spray(b.p, this._c.set(this.pos.x - b.p.x, 0.3, this.pos.z - b.p.z).normalize(), 2); }
    W.bursts = W.bursts.filter((b) => b.age < 160);
    if (W.level > L.wt) outflow += 0.03 * Math.max(0, W.vol - below);
    let running = 0;
    for (const pm of this.pumps) {
      pm.running = W.level > pm.p.y + 0.15 && W.vol > 0.05;
      if (pm.running) { outflow += 0.45; running++; this.addNoise(pm.p, NOISE.pump, 0.1, 'pump'); }
      pm.mesh.userData.wheel.rotation.x += (pm.running ? 14 : 0) * dt;
      pm.mesh.userData.lightOn.visible = pm.running;
    }
    W.vol = Math.max(0, W.vol + (inflow - outflow) * dt);
    const cap = w.volumeBelow(-0.8); W.vol = Math.min(W.vol, cap);
    W.level = W.vol > 0.02 ? w.levelFor(W.vol) : -100;
    W.inflow = inflow; W.outflow = outflow; W.pumping = running; W.hiss = hiss;
    this.stats.maxWater = Math.max(this.stats.maxWater, W.level > -50 ? W.level - w.lowestOpen() : 0);
    U.waterY.value = W.level;
  }

  // ---------------------------------------------------------------- ceilings
  _openCoarse(i) {
    const x = i % NX, y = Math.floor(i / NX) % NY, z = Math.floor(i / (NX * NY));
    const k = (x >> 1) + (y >> 1) * CX + (z >> 1) * CX * CY;
    if (!this.strain.has(k)) {
      const c = this._coarseCenter(k, this._d);
      if (this.world.inRoom(c.x, c.y, c.z, -0.2)) return;
      this.strain.set(k, 0);
    }
  }
  _coarseCenter(k, out) { const cx = k % CX, cy = Math.floor(k / CX) % CY, cz = Math.floor(k / (CX * CY)); return out.set(wx(cx * 2 + 0.5), wy(cy * 2 + 0.5), wz(cz * 2 + 0.5)); }
  _coarseOpen(cx, cy, cz) {
    const w = this.world; let s = 0;
    for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) for (let c = 0; c < 2; c++) s += w.densAt(cx * 2 + a, cy * 2 + b, cz * 2 + c);
    return s / 8 < 128;
  }
  supported(x, y, z) {
    for (const p of this.props) if (Math.hypot(p.p.x - x, p.p.z - z) < 2.3 && y > p.y0 - 0.5 && y < p.y1 + 0.6) return p;
    return null;
  }
  _strain(dt) {
    const w = this.world, L = this.L, c = this._d;
    const pts = [];
    let creak = null, creakS = 0;
    for (const [k, s0] of this.strain) {
      const cx = k % CX, cy = Math.floor(k / CX) % CY, cz = Math.floor(k / (CX * CY));
      if (!this._coarseOpen(cx, cy, cz)) { this.strain.delete(k); continue; }
      // the ceiling: the first solid sample above the middle of this metre
      let mat = -1, cyl = 0;
      for (let j = cy * 2 + 2; j <= cy * 2 + 3; j++) { const d0 = w.densAt(cx * 2, j, cz * 2), d1 = w.densAt(cx * 2 + 1, j, cz * 2 + 1); if (d0 >= 128 || d1 >= 128) { mat = w.d[idx(cx * 2 + (d0 >= 128 ? 0 : 1), j, cz * 2 + (d0 >= 128 ? 0 : 1)) * 4 + 1] >> 4; cyl = j; break; } }
      this._coarseCenter(k, c);
      if (mat < 0) { if (s0 > 0) this.strain.set(k, Math.max(0, s0 - dt * 0.2)); continue; }
      const rate = STRAIN_RATE[mat] || 0;
      if (rate <= 0) { if (s0 > 0) this.strain.set(k, 0); continue; }
      const sup = this.supported(c.x, c.y, c.z);
      if (sup) { if (s0 > 0) this.strain.set(k, Math.max(0, s0 - dt * 0.35)); continue; }
      let span = 0;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if ((a || b) && this._coarseOpen(cx + a, cy, cz + b)) span++;
      const wet = c.y < L.wt ? 1.5 : 1;
      const s = s0 + rate * (0.45 + 0.14 * span) * wet * (L.strainMul || 1) * dt;
      if (s >= 1) { this.collapse(k, mat); continue; }
      this.strain.set(k, s);
      if (s > 0.25) {
        const ceil = new THREE.Vector3(c.x, wy(cyl) - CELL * 0.6, c.z);
        const dp = ceil.distanceTo(this.pos);
        if (dp < 22) pts.push({ p: ceil, s, d: dp });
        if (s > 0.5 && dp < 14) {
          if (Math.random() < (s - 0.4) * dt * 30) this.fx.trickle(ceil, 1 + Math.floor(s * 3), mat);
          if (s > creakS) { creakS = s; creak = ceil; }
        }
      }
    }
    // the worst ceilings near you go to the shader as cracks
    pts.sort((a, b) => b.s - a.s);
    for (let i = 0; i < MAX_STRAIN; i++) { const q = pts[i]; if (q) STRAIN_PTS[i].set(q.p.x, q.p.y, q.p.z, q.s); else STRAIN_PTS[i].set(0, -500, 0, 0); }
    this.worstStrain = pts.length ? pts[0] : null;
    this.creakT -= dt;
    if (creak && this.creakT <= 0) {
      this.creakT = 2.6 - creakS * 1.8;
      this.sound.creak(Math.min(1, creakS * 1.2) * Math.max(0.2, 1 - creak.distanceTo(this.pos) / 14));
      if (creakS > 0.55 && !this._warnedCreak) { this._warnedCreak = true; this.on('toast', { a: 'The ceiling is groaning', b: 'set a prop under it · right click' }); }
      if (creakS > 0.75 && creak.distanceTo(this.pos) < 6) this.say('That ceiling is going! Prop it (right click) or get out from under it');
    }
  }
  collapse(k, mat) {
    const w = this.world, c = this._coarseCenter(k, new THREE.Vector3());
    this.strain.delete(k);
    this.stats.collapses++;
    const a = new THREE.Vector3(c.x, c.y - 0.55, c.z), b = new THREE.Vector3(c.x, c.y + 0.6, c.z);
    // under it?
    const dxz = Math.hypot(this.pos.x - c.x, this.pos.z - c.z);
    const under = dxz < 1.05 && this.pos.y < c.y + 1.2 && this.pos.y + H > c.y - 1.4;
    w.fill(a, b, 1.15, MAT.RUBBLE);
    const shallow = c.y > -2.6;
    if (shallow) {
      // the hole runs up into the street
      w.carve(new THREE.Vector3(c.x, c.y + 0.9, c.z), new THREE.Vector3(c.x, 0.6, c.z), 0.9);
      w.fill(new THREE.Vector3(c.x, c.y - 0.3, c.z), new THREE.Vector3(c.x, c.y + 0.6, c.z), 1.15, MAT.RUBBLE);
      for (const g of this.guards) if (Math.hypot(g.pos.x - c.x, g.pos.z - c.z) < 28) g.susp = Math.max(g.susp, 0.75);
      this.event('A sinkhole opened in the street!', c, 'bad');
      this.on('toast', { a: 'Sinkhole!', b: 'the street fell in: every watchman nearby is looking' });
    } else this.event('Ceiling came down (' + MAT_NAMES[mat] + ').', c, 'bad');
    // the ones round it take the load
    const cx = k % CX, cy = Math.floor(k / CX) % CY, cz = Math.floor(k / (CX * CY));
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const kk = (cx + i) + cy * CX + (cz + j) * CX * CY; if (this.strain.has(kk)) this.strain.set(kk, this.strain.get(kk) + 0.3); }
    this.addNoise(c, NOISE.collapse, 0.9, 'collapse');
    this.sound.collapse(Math.max(0.25, 1 - c.distanceTo(this.pos) / 25));
    this.shake = Math.max(this.shake, Math.max(0.1, 1.1 - c.distanceTo(this.pos) / 12));
    U.dust.value = 3;
    for (let i = 0; i < 4; i++) { this.fx.puff(this._c.set(c.x + (Math.random() - 0.5) * 2, c.y + Math.random(), c.z + (Math.random() - 0.5) * 2), 8, mat, 1.4, 1.6); }
    this.fx.chunks(c, 16, mat, this._c.set(0, -0.5, 0), 3, 1.4);
    this.on('collapse', { pos: c, dist: c.distanceTo(this.pos) });
    if (under) this.lose('cave-in', 'Buried. The ' + MAT_NAMES[mat] + ' ceiling came down on you: no prop within reach.', c);
  }

  // ---------------------------------------------------------------- noise and watchmen
  _noise(dt) {
    let near = 0;
    for (const e of this.emitters) { e.l *= Math.exp(-dt / e.tau); }
    this.emitters = this.emitters.filter((e) => e.l > 0.01);
    if (this.emitters.length > 60) this.emitters.splice(0, this.emitters.length - 60);
    for (const e of this.emitters) if (e.l > near) { near = e.l; this.noiseSrc.copy(e.p); }
    this.noise = near;
    this.stats.peakNoise = Math.max(this.stats.peakNoise, near);
    this.traceT += dt;
    if (this.traceT > 0.5) { this.traceT = 0; this.noiseTrace.push([this.clock, near, this.threshold]); if (this.noiseTrace.length > 1200) this.noiseTrace.shift(); }
  }
  hear(g, p) { const d = Math.hypot(g.pos.x - p.x, (g.pos.y + 0.2) - p.y, g.pos.z - p.z); return 1 / (1 + (d / (5 * g.def.sens)) ** 2); }
  _guards(dt) {
    let tension = 0, thr = 1, foot = 0;
    for (const g of this.guards) {
      // what he hears this instant
      let heard = 0, src = null;
      for (const e of this.emitters) { const h = e.l * this.hear(g, e.p); if (h > heard) { heard = h; src = e.p; } }
      g.heard = heard;
      if (heard > 0.1) g.susp += (heard - 0.1) * 2.1 * dt;
      else g.susp = Math.max(0, g.susp - dt * (g.state === 'listen' ? 0.06 : 0.1));
      // the line on the meter: how loud you can be, here, right now
      thr = Math.min(thr, 0.1 / this.hear(g, this.eye));
      if (g.susp >= 1) {
        this.lose('heard', (g.def.dog ? 'The dog' : g.name.replace(/^./, (c) => c.toUpperCase())) + ' heard you' + (src ? ' (' + this._noiseName(src) + ')' : '') + ' and blew the whistle.', g.pos, g);
        return;
      }
      if (g.susp > 0.35 && g.state !== 'listen') {
        g.state = 'listen'; g.listenT = 0; this.stats.listened++;
        this.sound.deny(); if (g.def.dog) this.sound.bark();
        this.event((g.def.dog ? 'The dog' : g.name.replace(/^./, (c) => c.toUpperCase())) + ' stopped to listen.', g.pos, 'warn');
        this.on('toast', { a: (g.def.dog ? 'The dog' : g.name.replace(/^./, (c) => c.toUpperCase())) + ' is listening', b: 'freeze. let it pass.' });
        if (src) g.face = Math.atan2(src.x - g.pos.x, src.z - g.pos.z);
      }
      if (g.state === 'listen') {
        g.listenT += dt;
        if (g.susp < 0.18 && g.listenT > 2.5) { g.state = 'walk'; }
      } else if (g.pause > 0) { g.pause -= dt; g.state = 'pause'; if (g.pause <= 0) g.state = 'walk'; }
      else {
        const r = g.def.route, tgt = r[g.wp];
        const dx = tgt[0] - g.pos.x, dz = tgt[1] - g.pos.z, d = Math.hypot(dx, dz), sp = g.def.speed;
        if (d < 0.05) {
          g.pause = tgt[2] || 0;
          if (g.wp + g.dirW >= r.length || g.wp + g.dirW < 0) g.dirW *= -1;
          g.wp += g.dirW;
        } else {
          const s = Math.min(d, sp * dt); g.pos.x += dx / d * s; g.pos.z += dz / d * s; g.face = Math.atan2(dx, dz);
          g.phase += s * 2.4;
          g.stepT += s;
          if (g.stepT > (g.def.dog ? 0.45 : 0.75)) {
            g.stepT = 0;
            // footsteps through the ceiling: louder the shallower and closer
            const dd = Math.hypot(g.pos.x - this.pos.x, g.pos.y - this.eye.y, g.pos.z - this.pos.z);
            const gain = 0.35 / (1 + (dd / 4) ** 2);
            this.sound.step(gain, !!g.def.dog);
            const hz = Math.hypot(g.pos.x - this.pos.x, g.pos.z - this.pos.z);
            if (hz < 2.2 && this.eye.y > -6 && this.eye.y < -0.5) {
              const up = this.world.ray(this.eye, new THREE.Vector3(0, 1, 0), 3);
              if (up < 3) { this.fx.trickle(this._c.set(this.pos.x, this.eye.y + up - 0.05, this.pos.z), 4, 1); this.shake = Math.max(this.shake, 0.03); }
            }
          }
        }
      }
      tension = Math.max(tension, g.susp);
      foot = Math.max(foot, 1 / (1 + (Math.hypot(g.pos.x - this.pos.x, g.pos.y - this.eye.y, g.pos.z - this.pos.z) / 5) ** 2));
    }
    this.tension = tension; this.threshold = Math.min(1, thr); this.overhead = foot;
    U.alarm.value += ((tension > 0.35 ? Math.min(1, (tension - 0.2) * 1.6) : 0) - U.alarm.value) * Math.min(1, dt * 4);
  }
  _noiseName(p) {
    const e = this.emitters.find((q) => q.p.equals(p));
    return e ? { pick: 'the pick', drill: 'the drill', collapse: 'a cave-in', burst: 'a burst main', pump: 'a pump', cart: 'the cart', prop: 'a prop going in' }[e.kind] || 'digging' : 'digging';
  }

  // ---------------------------------------------------------------- the cart
  _cart(dt) {
    const c = this.cart; if (!c) return;
    // follows your trail, two metres back, laying rail as it goes
    const tr = this.trail;
    let target = null, acc = 0;
    for (let i = tr.length - 1; i > 0; i--) { acc += tr[i].distanceTo(tr[i - 1]); if (acc > 2.0) { target = tr[i - 1]; break; } }
    if (!target) return;
    const d = c.pos.distanceTo(target);
    if (d > 0.05) {
      const prev = c.pos.clone();
      c.pos.lerp(target, Math.min(1, dt * 4));
      const moved = prev.distanceTo(c.pos);
      c.moving = moved / dt;
      c.laid = (c.laid || 0) + moved;
      if (!c.lastRail) c.lastRail = prev.clone();
      if (c.pos.distanceTo(c.lastRail) > 0.8) { this.rails.userData.add(c.lastRail, c.pos); c.lastRail = c.pos.clone(); }
      if (c.loot.length && c.moving > 0.3) this.addNoise(c.pos, NOISE.cart, 0.15, 'cart');
      const yaw = Math.atan2(target.x - prev.x, target.z - prev.z);
      if (moved > 0.01) c.mesh.rotation.y += ((yaw - c.mesh.rotation.y + Math.PI * 3) % (Math.PI * 2) - Math.PI) * Math.min(1, dt * 6);
    } else c.moving = 0;
    c.mesh.position.copy(c.pos);
    c.mesh.userData.sacks.forEach((s, i) => { s.visible = i < c.loot.length; });
  }

  // ---------------------------------------------------------------- loot, banking, leaving
  nearestLoot(maxD = 1.8) {
    let best = null, bd = maxD;
    for (const it of this.street.loot) {
      if (it.taken) continue;
      const p = this._c.copy(it.pos); p.y += 0.2;
      const d = Math.min(p.distanceTo(this.eye), p.distanceTo(this._d.copy(this.pos).setY(this.pos.y + 0.5)));
      if (d < bd) { bd = d; best = it; }
    }
    return best;
  }
  interact() {
    if (this.phase !== 'play') return;
    const it = this.nearestLoot();
    if (it) return this.take(it);
    const pm = this.pumps.find((q) => q.p.distanceTo(this.pos) < 1.4);
    if (pm) { this.objRoot.remove(pm.mesh); this.pumps.splice(this.pumps.indexOf(pm), 1); this.sound.clunk(); this.say('Pump picked up'); return true; }
    if (this.atStairs()) return this.leave();
    return false;
  }
  take(it) {
    if (this.carried.length >= this.capacity) { this.sound.deny(); this.say('You cannot carry any more. Take it home first.'); return false; }
    it.taken = true; it.group.visible = false;
    const toCart = this.cart && this.cart.pos.distanceTo(this.pos) < 5 && this.cart.loot.length < CART_CAP;
    this.carried.push(it.kind);
    if (toCart) this.cart.loot.push(it.kind);
    this.lootTaken++;
    this.sound.coin(); this.on('loot', it.kind);
    this.say((it.kind === 'gold' ? 'Gold bars' : 'A bag of notes') + ' · $' + LOOT_VALUE[it.kind] + (toCart ? ' · in the cart' : ''));
    return true;
  }
  _loot(dt) {
    // bank what reaches the cellar
    if (this.carried.length && this.inCellar()) {
      const cartHome = !this.cart || this.inCellar(this.cart.pos, 1.5) || this.cart.pos.distanceTo(this.pos) < 3;
      const bank = cartHome ? this.carried.slice() : this.carried.filter((k, i) => i >= (this.cart ? this.cart.loot.length : 0));
      if (bank.length) {
        let v = 0; for (const k of bank) v += LOOT_VALUE[k];
        this.banked += v;
        if (cartHome) { this.carried = []; if (this.cart) this.cart.loot = []; } else this.carried = this.carried.slice(0, this.cart.loot.length);
        this.sound.till(); this.on('banked', v);
        this.event('Banked $' + v + ' in the cellar.', null, 'good');
        this.on('toast', { a: '+$' + v.toLocaleString(), b: this.banked >= this.L.quota ? 'that’s the quota · up the stairs (E) whenever you like' : '$' + (this.L.quota - this.banked).toLocaleString() + ' more for the quota' });
      }
    }
    // the prompt under the crosshair
    let pr = '';
    const it = this.nearestLoot();
    if (it) pr = this.carried.length >= this.capacity ? 'full · take it home first' : '<kbd>E</kbd> take ' + (it.kind === 'gold' ? 'gold bars' : 'a bag of notes') + ' · $' + LOOT_VALUE[it.kind];
    else if (this.atStairs()) pr = this.banked >= this.L.quota ? '<kbd>E</kbd> up the stairs and away · $' + this.banked.toLocaleString() : (this.leaveArmed > 0 ? 'press <kbd>E</kbd> again to abandon the job' : '<kbd>E</kbd> leave · short of the quota');
    else if (this.pumps.find((q) => q.p.distanceTo(this.pos) < 1.4)) pr = '<kbd>E</kbd> pick up the pump';
    this.prompt = pr;
    this.leaveArmed = Math.max(0, this.leaveArmed - dt);
  }
  atStairs() { const s = this.street.stairs; return Math.hypot(this.pos.x - s.x, this.pos.z - (s.z + 0.6)) < 1.5 && this.pos.y < s.y + 1; }
  leave() {
    if (this.banked >= this.L.quota) { this.win(); return true; }
    if (this.leaveArmed > 0) { this.lose('abandoned', 'You walked away with $' + this.banked.toLocaleString() + ', short of the $' + this.L.quota.toLocaleString() + ' the job needed.', this.pos); return true; }
    this.leaveArmed = 3; this.sound.deny(); return true;
  }

  // ---------------------------------------------------------------- endings
  win() {
    if (this.phase !== 'play') return;
    this.phase = 'won';
    const minutesLeft = Math.max(0, Math.floor(this.L.clock.dawn - this.clock));
    const bonus = { time: minutesLeft * 3, clean: this.stats.collapses === 0 ? 250 : 0, ghost: this.stats.listened === 0 ? 250 : 0 };
    const score = this.banked + bonus.time + bonus.clean + bonus.ghost;
    this.result = { win: true, banked: this.banked, bonus, score, minutesLeft };
    this.sound.drill(false); this.sound.win();
    this.event('Up the stairs at ' + fmtClock(this.clock) + ' with $' + this.banked.toLocaleString() + '.', null, 'good');
    this.on('end', this.result);
  }
  lose(reason, text, pos, guard = null) {
    if (this.phase !== 'play') return;
    this.phase = 'lost';
    this.failure = { reason, text, pos: pos ? pos.clone() : this.pos.clone(), guard: guard ? guard.i : -1 };
    this.result = { win: false, reason, text, banked: this.banked, score: 0 };
    this.sound.drill(false);
    if (reason === 'heard') { this.sound.whistle(); if (guard && guard.def.dog) this.sound.bark(); if (guard) { guard.state = 'alert'; } }
    else this.sound.lose();
    this.event(text, pos, 'bad');
    this.hurt = reason === 'cave-in' ? 1 : 0;
    this.on('end', this.result);
  }

  // ---------------------------------------------------------------- tutorial
  _tutorial(dt) {
    const T = this.tut; if (!T) return;
    T.t += dt;
    const steps = this.tutSteps || (this.tutSteps = [
      { text: 'Hold <kbd>LMB</kbd> facing the wall towards the bank (the way you are looking) to break through the cellar’s brick.', done: () => this.stats.dug > 2.5 },
      { text: 'Keep digging towards the bank, under the street. Look a little down to go deeper: the water main runs shallow.', done: () => this.stats.dug > 14 || this.T_x },
      { text: 'Press <kbd>X</kbd> for the cutaway: your tunnel, the street, the pipes, the vault.', done: () => this.T_x || T.t - (T.since || 0) > 14 || this.world.vaultOpen },
      { text: 'Loam slumps. Set a timber prop under the ceiling every few metres: <kbd>RMB</kbd>. Groans and falling grit mean hurry.', done: () => this.props.length >= 2 || this.world.vaultOpen },
      { text: 'Footsteps overhead: the watchman. The needle is your noise, the red line is what he can hear. Stay under it.', done: () => this.stats.dug > 40 || this.world.vaultOpen },
      { text: 'Break into the vault. It is brick: the pick will do.', done: () => this.world.vaultOpen },
      { text: 'Take the bags with <kbd>E</kbd>. You can carry three; each one slows you.', done: () => this.lootTaken >= 1 },
      { text: 'Carry it back into the cellar to bank it. The quota is $' + this.L.quota.toLocaleString() + '.', done: () => this.banked >= this.L.quota },
      { text: 'Up the stairs with <kbd>E</kbd>: before the milk float comes round.', done: () => false },
    ]);
    while (T.step < steps.length - 1 && steps[T.step].done()) { T.step++; T.since = T.t; this.sound.ui(); }
    this.tutText = steps[T.step].text;
  }

  // ---------------------------------------------------------------- moving the figures
  _animate(dt) {
    for (const g of this.guards || []) {
      const m = g.mesh, P = m.userData.parts;
      m.position.copy(g.pos);
      let dy = g.face - m.rotation.y; dy = ((dy + Math.PI * 3) % (Math.PI * 2)) - Math.PI; m.rotation.y += dy * Math.min(1, dt * 6);
      const walking = g.state === 'walk';
      const sw = walking ? Math.sin(g.phase) * 0.5 : 0;
      P.legs.forEach((l, i) => { l.rotation.x += ((i % 2 ? sw : -sw) * (i >= 2 ? -1 : 1) - l.rotation.x) * Math.min(1, dt * 12); });
      if (P.arms) { P.arms[0].rotation.x = -sw * 0.6; P.arms[1].rotation.x += ((g.state === 'listen' ? 0.4 : g.state === 'alert' ? -1.3 : -0.9) - P.arms[1].rotation.x) * Math.min(1, dt * 5); }
      if (P.tail) P.tail.rotation.y = Math.sin(this.t * (g.state === 'listen' ? 2 : 9)) * 0.5;
      const showMark = g.state === 'listen' || g.state === 'alert' || g.susp > 0.15;
      P.mark.visible = showMark && U.xray.value > 0.5 || g.state === 'alert';
      if (showMark) P.mark.userData.draw(g.state === 'alert' ? '!' : '?', g.state === 'alert' ? '#ff5a3c' : g.susp > 0.35 ? '#ffb347' : '#e8dcc0');
    }
    if (this.street) for (const it of this.street.loot) if (!it.taken) it.group.rotation.y = Math.sin(this.t * 0.3 + it.pos.x) * 0.05;
    for (const p of this.props || []) { const l = p.mesh.userData.lantern; if (l) l.rotation.z = Math.sin(this.t * 1.3 + p.p.x) * 0.06; }
    // you, for the cutaway
    const mn = this.miner;
    mn.position.copy(this.pos); mn.rotation.y = this.yaw + Math.PI;
    const P = mn.userData.parts, sp = Math.hypot(this.vel.x, this.vel.z);
    this._mphase = (this._mphase || 0) + sp * dt * 3;
    P.legs.forEach((l, i) => { l.rotation.x = Math.sin(this._mphase) * (i ? 0.5 : -0.5) * Math.min(1, sp); });
    const handN = (this.carried || []).length - (this.cart ? this.cart.loot.length : 0);
    P.sacks.forEach((s, i) => { s.visible = i < handN; });
    this.shake = Math.max(0, this.shake - dt * 1.6);
    this.hurt = Math.max(0, (this.hurt || 0) - dt * 0.3);
    U.dust.value += (1 - U.dust.value) * Math.min(1, dt * 0.35);
  }

  // lights that matter this frame: nearest street lamps, the bulb, the vault, the nearest lanterns
  lights(cam, LIGHT_POS, LIGHT_COL) {
    const S = this.street.lights;
    const street = S.filter((l) => l.kind === 'street').sort((a, b) => a.p.distanceToSquared(cam) - b.p.distanceToSquared(cam)).slice(0, 5);
    const fixed = S.filter((l) => l.kind !== 'street');
    const lan = this.props.map((p) => ({ p: p.mesh.userData.lantern.getWorldPosition(new THREE.Vector3()), r: 5.5, c: new THREE.Color(1.0, 0.62, 0.3).multiplyScalar(0.55) }))
      .sort((a, b) => a.p.distanceToSquared(cam) - b.p.distanceToSquared(cam)).slice(0, LIGHT_POS.length - street.length - fixed.length);
    const all = [...street, ...fixed, ...lan];
    for (let i = 0; i < LIGHT_POS.length; i++) {
      const l = all[i];
      if (l) { LIGHT_POS[i].set(l.p.x, l.p.y, l.p.z, l.r); LIGHT_COL[i].set(l.c.r, l.c.g, l.c.b, 1); }
      else { LIGHT_POS[i].set(0, -500, 0, 0.001); LIGHT_COL[i].set(0, 0, 0, 0); }
    }
  }
}
void iz; void ix; void iy; void OY; void KERB;
