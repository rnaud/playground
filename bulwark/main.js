// Bulwark: the game. Boots WebGPU, builds a night's ground, and runs the siege: planning between waves
// (spend gold on barricades, caltrops, cauldrons, ballistae, catapults; move champions), then the wave
// itself (pour oil, drop the portcullis, rally, steer champions) while the GPU runs the horde. The
// readback of a few hundred counters every few frames is how the game learns what the horde did:
// barricade damage, caltrop wear, champions surrounded, kills by cause, breaches, where they are thick.

import * as THREE from 'three/webgpu';
import { Fn, pass, uniform, float, vec2, vec4, screenUV, screenCoordinate, interleavedGradientNoise, acesFilmicToneMapping, sRGBTransferOETF, length, smoothstep } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { LEVELS, TOOLS, HALF, H, RW, WALLZ, WALL_T, WALL_H, GATE_W, planLevel, KINDS } from './levels.js';
import { createSim, NMAX, SCRIPTED, NBAR, NCAL, NIMP, NBOLT, NSLICK, NEMIT, CAP0, CAP1, ST, CAUSES } from './sim.js';
import { createCrowd } from './crowd.js';
import { createWorld } from './world.js';
import { createFlowView } from './flow.js';
import { createAudio } from './audio.js';
import { env } from './env.js';
import { CLIP, CLIPS } from './rig.js';
const fall = (hi, lo, x) => smoothstep(lo, hi, x).oneMinus();

// keep the first few warnings where a test can read them (the console only buffers the latest)
window.__log = [];
for (const k of ['error', 'warn']) { const f = console[k].bind(console); console[k] = (...a) => { if (window.__log.length < 40) window.__log.push(k + ': ' + a.map(String).join(' ').slice(0, 3000)); f(...a); }; }
const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp;
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const fail = (msg) => { $('title').classList.add('fail', 'ready'); $('blurb').innerHTML = msg; $('loading').style.display = 'none'; };
const HEROES = [{ name: 'Aldric Thane', col: '#7fa2ff' }, { name: 'Wren of the Marsh', col: '#ff7f7f' }, { name: 'Brother Osk', col: '#8fe0a0' }];
const OIL_R = 50;
const BAR_HP = 120 * 300, GATE_HP = 120 * 600, CAL_WEAR = 1600, HERO_HP = 100;
const STORE = 'bulwark.v1.';

async function boot() {
  const adapter = !params.has('nogpu') && navigator.gpu ? await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }).catch(() => null) : null;
  if (!adapter) { fail('Bulwark simulates every one of its attackers in WebGPU compute shaders, and this browser has no WebGPU. It runs in current Chrome, Edge and Safari; in Firefox it may need switching on.'); return; }
  const canvas = $('scene');
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: false, powerPreference: 'high-performance', requiredLimits: { maxStorageBuffersPerShaderStage: Math.min(adapter.limits.maxStorageBuffersPerShaderStage, 10) } });
  await renderer.init();
  if (!renderer.backend.isWebGPUBackend) { fail('WebGPU could not be started on this device, and the horde cannot be simulated without it.'); return; }

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.5, 3000);
  const sim = createSim(renderer);
  env.lit = sim.litTex; env.flux = sim.fluxTex;
  const world = createWorld(sim, scene);
  const crowd = createCrowd(sim, scene, world.u);
  const flow = createFlowView(sim, scene);
  const audio = createAudio();
  const u = sim.u;

  // ---------------------------------------------------------------------------------------- post
  const pipeline = new THREE.RenderPipeline(renderer);
  pipeline.outputColorTransform = false;
  const scenePass = pass(scene, camera);
  const sceneColor = scenePass.getTextureNode('output');
  const P = { exposure: uniform(1.45), time: uniform(0), red: uniform(0) };
  {
    const b = bloom(sceneColor, 0.55, 0.6, 0.85);
    pipeline.outputNode = Fn(() => {
      const hdr = sceneColor.rgb.add(b.rgb).mul(P.exposure);
      const uvc = screenUV.sub(0.5);
      const vig = fall(0.9, 0.3, length(uvc.mul(vec2(1.0, 0.8)))).mul(0.5).add(0.5);
      const ldr = sRGBTransferOETF(acesFilmicToneMapping(hdr.mul(vig), float(1)).rgb.clamp(0, 1));
      const n = interleavedGradientNoise(screenCoordinate.add(P.time.mul(60).mod(64))).sub(0.5).div(150);
      return vec4(ldr.add(n), 1);
    })();
  }
  const QUALITY = { low: 1, high: 1.5, ultra: 2 };
  let quality = params.get('q') in QUALITY ? params.get('q') : 'high';
  function resize() {
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, QUALITY[quality], 2));
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize); resize();

  // ---------------------------------------------------------------------------------------- game state
  const G = {
    phase: 'intro', level: 0, L: null, plan: null, wave: 0, gold: 0, clock: 0, waveStarts: [], total: 0, breached: 0, kills: 0, killsBy: new Array(8).fill(0),
    structures: [], heroes: [], sel: -1, tool: -1, rot: 0, gate: { state: 'up', hp: GATE_HP, dmg0: 0 }, rally: 0, rallyCd: 0, speed: 1, paused: false,
    routT: 0, timeline: [], waveKills: 0, score: 0, alive: 0, burning: 0, hacking: 0, waiting: 0, map: new Uint32Array(256), lostBars: 0, fallenHeroes: 0,
    slicks: [], projectiles: [], pendingImp: [], pendingBolt: [], tut: 0, tutDone: new Set(), dawn: 0, endT: 0, shake: 0, stopT: 0, aim: null, used: { oil: 0, gate: 0, rally: 0 },
  };
  let simTime = 0, frames = 0, lastT = performance.now(), stats = null, prevStats = new Uint32Array(ST.N), dyingRate = 0;
  const cam = { tx: 0, tz: 10, yaw: 0, pitch: 0.9, dist: 120, vx: 0, vz: 0, goal: null };
  const keys = new Set();

  // ---------------------------------------------------------------------------------------- loading a night
  function seedLevel(L) {
    const sd = sim.seed.value.array; sd.fill(0);
    const starts = []; let t = 0;
    for (const w of L.waves) { starts.push(t); t += w.len; }
    let i = SCRIPTED;
    const R = mulberry(L.seed * 31 + 7);
    L.waves.forEach((w, k) => {
      // warbands: each comes over the ridge together, at its own place along it
      let left = w.n;
      while (left > 0 && i < NMAX) {
        const n = Math.min(left, 40 + Math.floor(R() * 160));
        const bx = (R() - 0.5) * 200, bt = starts[k] + Math.pow(R(), 0.8) * w.spawn;
        for (let m = 0; m < n && i < NMAX; m++, i++) {
          const kr = R(), kind = kr < w.mix[0] ? 0 : kr < w.mix[0] + w.mix[1] ? 1 : 2;
          const torch = R() < w.torch ? 1 : 0;
          sd[i * 4] = bt + R() * 4; sd[i * 4 + 1] = clamp(bx + gauss(R) * 10, -HALF + 8, HALF - 8); sd[i * 4 + 2] = -76 + R() * 12;
          sd[i * 4 + 3] = kind + torch * 3 + R() * 0.999;
        }
        left -= n;
      }
    });
    for (let h = 0; h < SCRIPTED; h++) sd[h * 4 + 3] = 0.1 + h * 0.21;
    sim.seed.value.needsUpdate = true;
    G.waveStarts = starts; G.total = t;
    return i;
  }
  async function loadLevel(n) {
    G.level = n; const L = G.L = LEVELS[n];
    G.plan = planLevel(L);
    sim.load(G.plan, renderer);
    world.setLevel(G.plan);
    u.activeN.value = seedLevel(L);
    renderer.compute(sim.resetStats); renderer.compute(sim.resetPacc);
    prevStats.fill(0); stats = null;
    for (const s of G.structures) removeStructure(s, true);
    G.structures = []; G.slicks = []; G.projectiles.forEach((p) => scene.remove(p.mesh)); G.projectiles = []; world.clearParticles();
    for (let k = 0; k < NBAR * 2; k++) u.bars.array[k].set(0, 0, 0, 0);
    for (let k = 0; k < NCAL; k++) u.cal.array[k].set(0, 0, 0, 0);
    Object.assign(G, { wave: 0, gold: L.gold, clock: 0, breached: 0, kills: 0, killsBy: new Array(8).fill(0), sel: L.heroes ? 0 : -1, tool: -1, rally: 0, rallyCd: 0, speed: 1, timeline: [[0, 0]], waveT: 0, lostBars: 0, fallenHeroes: 0, dawn: 0, tut: 0, tutDone: new Set(), used: { oil: 0, gate: 0, rally: 0 }, aim: null, routT: 0, waveKills: 0 });
    G.gate = { state: 'up', hp: GATE_HP, dmg0: 0 };
    const gx = G.plan.gate;
    u.bars.array[0].set(gx - GATE_W / 2 - 0.5, WALLZ + 1.2, gx + GATE_W / 2 + 0.5, WALLZ + 1.2); u.bars.array[1].set(0.6, 7, 1, 0);
    heroRings.forEach((r) => { r.visible = false; });
    G.heroes = [];
    for (let k = 0; k < L.heroes; k++) { const x = gx + (k - (L.heroes - 1) / 2) * 7, z = WALLZ - 9; G.heroes.push({ k, x, z, tx: x, tz: z, heading: Math.PI, hp: HERO_HP, down: false, phase: 0, clip: CLIP.idle, fight: 0, contact0: 0, speed: 0, ring: heroRings[k] }); }
    buildHeroUI();
    u.arrowZ.value.set(-16, WALLZ - 1);
    simTime = 0; u.clock.value = 0; u.rout.value = 0;
    // run the empty field a moment so the fields settle
    for (let i = 0; i < 6; i++) { stepSim(1 / 60); }
    cam.tx = gx; cam.tz = 22; cam.yaw = 0; cam.pitch = 0.82; cam.dist = 118;
    setPhase('plan');
    $('lvl').textContent = (n + 1) + '. ' + L.name;
    drawNightTicks();
    if (n === 0) showTut(); else $('tut').style.display = 'none';
    toast(L.name, L.tag);
  }

  // ---------------------------------------------------------------------------------------- structures
  const ghost = new THREE.Group(); scene.add(ghost); let ghostType = -1;
  const rangeRing = world.ring(0.96, 1, '#ffb060', 0.5); rangeRing.visible = false;
  const aimRing = world.ring(0.85, 1, '#ff7a2a', 1); aimRing.visible = false;
  function canPlace(type, x, z) {
    const gx = G.plan.gate, i = Math.floor(x + HALF), j = Math.floor(z + HALF);
    const walk = i > 0 && j > 0 && i < H && j < H && G.plan.walk[j * H + i];
    if (type === 0 || type === 1) {
      if (!walk || z < -RW - 3 || z > WALLZ - 1.5) return 'Only on the bridge or the killing ground';
      if (Math.abs(x - gx) < GATE_W / 2 + 1 && z > WALLZ - 3) return 'Not in the gateway';
      for (const s of G.structures) if (s.type === type && Math.hypot(s.x - x, s.z - z) < (type === 0 ? 1.5 : 4)) return 'Too close to another';
      return null;
    }
    if (type === 2 || type === 3) {
      if (Math.abs(x) > HALF - 6) return 'Off the end of the wall';
      if (Math.abs(x - gx) < GATE_W / 2 + 8.5) return 'The gate towers are in the way';
      for (const s of G.structures) if ((s.type === 2 || s.type === 3) && Math.abs(s.x - x) < 3.5) return 'Too close to another';
      return null;
    }
    if (type === 4) {
      if (z < WALLZ + WALL_T + 5 || z > HALF - 6 || Math.abs(x) > HALF - 10) return 'Catapults go in the yard behind the wall';
      for (const s of G.structures) if (s.type === 4 && Math.hypot(s.x - x, s.z - z) < 7) return 'Too close to another';
      return null;
    }
    return 'No';
  }
  const snap = (type, x, z) => (type === 2 || type === 3 ? [x, WALLZ + 2.2, WALL_H] : [x, z, 0]);
  function placeStructure(type, x, z, rot = 0, free = false) {
    const T = TOOLS[type];
    if (!G.L.tools.includes(type)) return 'Not yet: this night does not have them';
    [x, z] = snap(type, x, z);
    const why = canPlace(type, x, z); if (why) return why;
    if (!free && G.gold < T.cost) return 'Not enough gold';
    if (!free) G.gold -= T.cost;
    const s = { type, x, z, rot, hp: BAR_HP, cd: 0, mesh: null, slot: -1, dmg0: 0, wear0: 0 };
    const m = world.build[T.id](); m.position.set(x, type === 2 || type === 3 ? WALL_H : 0, z); m.rotation.y = rot; world.structures.add(m); s.mesh = m;
    if (type === 0) {
      let slot = -1; for (let k = 1; k < NBAR; k++) if (!G.structures.some((o) => o.type === 0 && o.slot === k)) { slot = k; break; }
      if (slot < 0) { world.structures.remove(m); if (!free) G.gold += T.cost; return 'Too many barricades'; }
      s.slot = slot; const c = Math.cos(rot), sn = Math.sin(rot);
      u.bars.array[slot * 2].set(x - c * 3, z + sn * 3, x + c * 3, z - sn * 3); u.bars.array[slot * 2 + 1].set(0.55, 1.75, 0, 1);
      s.dmg0 = stats ? stats[slot] : 0;
    }
    if (type === 1) {
      let slot = -1; for (let k = 0; k < NCAL; k++) if (!G.structures.some((o) => o.type === 1 && o.slot === k)) { slot = k; break; }
      if (slot < 0) { world.structures.remove(m); if (!free) G.gold += T.cost; return 'Too many caltrop fields'; }
      s.slot = slot; u.cal.array[slot].set(x, z, 5, 1); s.wear0 = stats ? stats[ST.cal + slot] : 0;
    }
    if (type === 3) s.aim = Math.PI;
    G.structures.push(s);
    audio.place(); dust(x, type === 2 || type === 3 ? WALL_H : 0, z, 10);
    tutCheck(T.id);
    return null;
  }
  function removeStructure(s, silent) {
    world.structures.remove(s.mesh);
    if (s.type === 0 && s.slot > 0) u.bars.array[s.slot * 2 + 1].w = 0;
    if (s.type === 1 && s.slot >= 0) u.cal.array[s.slot].w = 0;
    G.structures = G.structures.filter((o) => o !== s);
    if (!silent) { splinters(s.x, s.z, 40); }
  }
  function sellAt(x, z) {
    let best = null, bd = 4;
    for (const s of G.structures) { const d = Math.hypot(s.x - x, s.z - z); if (d < bd) { bd = d; best = s; } }
    if (!best) return false;
    const refund = Math.round(TOOLS[best.type].cost * (best.type === 0 ? best.hp / BAR_HP : 1) * 0.75);
    G.gold += refund; removeStructure(best, false); audio.coin(); toast('Sold', '+' + refund + ' gold'); return true;
  }

  // ---------------------------------------------------------------------------------------- particles and juice
  const dust = (x, y, z, n, s = 1) => { for (let k = 0; k < n; k++) { const a = Math.random() * 6.28, r = Math.random() * 3 * s; world.emit(3, x + Math.cos(a) * r * 0.3, y + 0.3, z + Math.sin(a) * r * 0.3, Math.cos(a) * r * 2, 1 + Math.random() * 2, Math.sin(a) * r * 2, 1.5 + Math.random() * 1.5, 0.9 * s); } };
  const splinters = (x, z, n) => { for (let k = 0; k < n; k++) world.emit(4, x + (Math.random() - 0.5) * 5, 1 + Math.random(), z + (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 8, 3 + Math.random() * 6, (Math.random() - 0.5) * 8, 1.2, 0.09); };
  const sparks = (x, y, z, n, sp = 8) => { for (let k = 0; k < n; k++) { const a = Math.random() * 6.28, e = Math.random(); world.emit(0, x, y, z, Math.cos(a) * sp * e, 2 + Math.random() * sp, Math.sin(a) * sp * e, 0.5 + Math.random() * 0.6, 0.06); } };
  const embers = (x, y, z, n) => { for (let k = 0; k < n; k++) world.emit(1, x + (Math.random() - 0.5) * 4, y + Math.random(), z + (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 1.5, 1 + Math.random() * 2.5, (Math.random() - 0.5) * 1.5, 1.5 + Math.random() * 2, 0.07); };
  const shake = (k) => { G.shake = Math.min(1.6, G.shake + k); };
  const panOf = (x) => clamp((x - camera.position.x) / 80, -1, 1);
  let flashT = 0;
  const redFlash = () => { flashT = 0.5; };

  // ---------------------------------------------------------------------------------------- champions
  const heroRings = [];
  function buildHeroUI() {
    const el = $('heroes'); el.innerHTML = '';
    G.heroes.forEach((h, k) => {
      const d = document.createElement('div'); d.className = 'hero panel'; d.innerHTML = '<div class="nm"><span>' + HEROES[k].name + '</span><kbd>' + (k + 6) + '</kbd></div><div class="hp"><i></i></div>';
      d.onclick = () => selectHero(k); el.appendChild(d); h.el = d;
      if (!h.ring) { h.ring = heroRings[k] = world.ring(1.3, 1.55, HEROES[k].col, 0.7); }
      h.ring.visible = true;
    });
    for (let k = G.heroes.length; k < 3; k++) { /* unused rings stay hidden */ }
  }
  function selectHero(k) { if (k >= G.heroes.length) return; G.sel = k; audio.click(); setTool(-1); }
  function orderHero(x, z) {
    const h = G.heroes[G.sel]; if (!h || h.down) return;
    const i = Math.floor(x + HALF), j = Math.floor(z + HALF);
    const ok = i > 0 && j > 0 && i < H && j < H && (G.plan.walk[j * H + i] || z > WALLZ + WALL_T);
    if (!ok) { audio.deny(); return; }
    h.tx = x; h.tz = z; audio.click(); tutCheck('hero');
    const r = world.ring(0.2, 0.9, HEROES[G.sel].col, 1); r.position.set(x, 0.1, z); orderPings.push({ r, t: 0.6 });
  }
  const orderPings = [];
  const heroWalkable = (x, z) => { const i = Math.floor(x + HALF), j = Math.floor(z + HALF); if (i < 1 || j < 1 || i >= H - 1 || j >= H - 1) return false; return G.plan.walk[j * H + i] || (z > WALLZ + WALL_T && Math.abs(x) < HALF - 4); };
  function updateHeroes(dt) {
    const gx = G.plan.gate;
    G.heroes.forEach((h, k) => {
      const contacts = stats ? stats[ST.hero + k] : 0, dc = contacts - h.contact0; h.contact0 = contacts;
      // how many are on them at once: a champion's blows are shared among whoever is in reach
      h.frames = (h.frames || 0) + 1;
      if (stats !== h.statsRef) { h.statsRef = stats; h.press = dc / h.frames; h.frames = 0; }
      if (!h.down) {
        if (dc > 0) { h.hp -= dc * 0.006 * (G.rally > 0 ? 0.5 : 1); h.fight = 0.8; h.calm = 0; if (Math.random() < 0.3) audio.clang(panOf(h.x)); }
        else if ((h.calm = (h.calm || 0) + dt) > 3) h.hp = Math.min(HERO_HP, h.hp + dt * 4);   // wounds close only out of the press
        if (h.hp <= 0) { h.down = true; h.hp = 0; h.phase = 0; G.fallenHeroes++; toast(HEROES[k].name + ' has fallen', 'they will stand again at the next lull', true); audio.lose(); }
      }
      h.fight -= dt;
      const dx = h.tx - h.x, dz = h.tz - h.z, d = Math.hypot(dx, dz);
      let sp = 0;
      if (!h.down && d > 0.4) {
        sp = Math.min(d * 3, G.rally > 0 ? 6.5 : 4.8) * (h.fight > 0 ? 0.7 : 1);
        const nx = h.x + dx / d * sp * dt, nz = h.z + dz / d * sp * dt;
        if (heroWalkable(nx, nz)) { h.x = nx; h.z = nz; } else if (heroWalkable(nx, h.z)) h.x = nx; else if (heroWalkable(h.x, nz)) h.z = nz; else { h.tx = h.x; h.tz = h.z; }
        let a = Math.atan2(dx, dz) - h.heading; a -= Math.round(a / 6.2832) * 6.2832; h.heading += a * Math.min(1, dt * 10);
      } else if (!h.down) { let a = Math.PI - h.heading; a -= Math.round(a / 6.2832) * 6.2832; h.heading += a * Math.min(1, dt * 2); }
      h.speed = sp;
      const clip = h.down ? CLIP.die : G.rally > 8.8 ? CLIP.cheer : sp > 0.5 ? CLIP.run : h.fight > 0 ? CLIP.slash : G.phase === 'won' ? CLIP.cheer : CLIP.idle;
      if (clip !== h.clip) { h.clip = clip; if (clip === CLIP.die) h.phase = 0; }
      const rate = clip === CLIP.run ? sp / (CLIPS[CLIP.run][2]) : clip === CLIP.die ? 0 : 1 / CLIPS[clip][1];
      const y = 0;
      u.scr.array[k * 2].set(h.x, y, h.z, h.heading); u.scr.array[k * 2 + 1].set(clip, rate, 1, 0);
      u.heroZ.array[k].set(h.x, h.z, h.down ? 0 : 2.2, h.down ? 0 : (G.rally > 0 ? 2.4 : 1.2) * Math.min(1, 2.5 / Math.max(1, h.press || 0)));
      h.ring.position.set(h.x, 0.08, h.z); h.ring.userData.op.value = (k === G.sel ? 1 : 0.45) * (h.down ? 0.3 : 1);
      h.ring.scale.setScalar(k === G.sel ? 1 + 0.08 * Math.sin(simTime * 6) : 1);
      if (h.el) { h.el.classList.toggle('sel', k === G.sel); h.el.classList.toggle('down', h.down); h.el.querySelector('.hp i').style.width = (h.hp / HERO_HP * 100) + '%'; }
      void gx;
    });
    for (let k = G.heroes.length; k < SCRIPTED; k++) { u.scr.array[k * 2 + 1].set(0, 0, 0, 0); u.heroZ.array[k].set(0, 0, 0, 0); }
  }

  // ---------------------------------------------------------------------------------------- engines, oil, gate, rally
  const mapCell = (i) => [((i % 16) + 0.5) * 16 - HALF, (Math.floor(i / 16) + 0.5) * 16 - HALF];
  function pickTarget(x, z, rmin, rmax, minCount) {
    let best = -1, bv = minCount;
    for (let i = 0; i < 256; i++) {
      const [cx, cz] = mapCell(i); if (cz > WALLZ - 3) continue;
      const d = Math.hypot(cx - x, cz - z); if (d < rmin || d > rmax) continue;
      const v = G.map[i] * (1 + 0.004 * (cz + HALF));                 // prefer the ones closer to the wall
      if (v > bv) { bv = v; best = i; }
    }
    if (best < 0) return null;
    const [cx, cz] = mapCell(best); return [cx + (Math.random() - 0.5) * 8, cz + (Math.random() - 0.5) * 8];
  }
  function updateEngines(dt) {
    for (const s of G.structures) {
      s.cd -= dt;
      if (s.type === 3) {
        if (s.cd <= 0 && G.phase === 'play') {
          const t = pickTarget(s.x, s.z, 8, 85, 6);
          if (t) {
            s.cd = 3.5; const dx = t[0] - s.x, dz = t[1] - s.z, d = Math.hypot(dx, dz);
            s.aim = Math.atan2(dx, dz);
            const m = world.makeBolt(); m.position.set(s.x, WALL_H + 1.4, s.z);
            G.projectiles.push({ kind: 'bolt', mesh: m, from: [s.x, WALL_H + 1.4, s.z], to: [t[0], 0.4, t[1]], t: 0, T: d / 110, dir: [dx / d, dz / d] });
            audio.twang(panOf(s.x));
          }
        }
        if (s.aim !== undefined) { const top = s.mesh.userData.top; let a = s.aim - top.rotation.y; a -= Math.round(a / 6.2832) * 6.2832; top.rotation.y += a * Math.min(1, dt * 8); }
      }
      if (s.type === 4) {
        const arm = s.mesh.userData.arm;
        if (s.cd <= 0 && G.phase === 'play') {
          const t = pickTarget(s.x, s.z, 40, 150, 15);
          if (t) {
            s.cd = 7; s.fire = 0; s.mesh.rotation.y = Math.atan2(s.x - t[0], s.z - t[1]);
            const d = Math.hypot(t[0] - s.x, t[1] - s.z);
            setTimeout(() => {}, 0);
            s.pending = { t, d };
          }
        }
        if (s.pending) {
          s.fire += dt;
          arm.rotation.x = -Math.min(1, s.fire / 0.25) * 1.9;
          if (s.fire > 0.25 && !s.pending.go) {
            s.pending.go = true; s.mesh.userData.stone.visible = false;
            const fromV = new THREE.Vector3(); s.mesh.userData.stone.getWorldPosition(fromV);
            const m = world.makeStone(); m.position.copy(fromV);
            G.projectiles.push({ kind: 'stone', mesh: m, from: fromV.toArray(), to: [s.pending.t[0], 0, s.pending.t[1]], t: 0, T: s.pending.d / 45 + 1.3, h: 14 + s.pending.d * 0.22 });
            audio.launch(panOf(s.x));
          }
          if (s.fire > 1.5) { s.pending = null; }
        } else { arm.rotation.x *= Math.exp(-dt * 2); if (s.cd < 2) s.mesh.userData.stone.visible = true; }
      }
    }
    // projectiles in flight
    for (const p of G.projectiles) {
      p.t += dt; const f = Math.min(1, p.t / p.T);
      const x = lerp(p.from[0], p.to[0], f), z = lerp(p.from[2], p.to[2], f);
      const y = p.kind === 'stone' ? lerp(p.from[1], p.to[1], f) + p.h * 4 * f * (1 - f) : lerp(p.from[1], p.to[1], f);
      const prev = p.mesh.position.clone(); p.mesh.position.set(x, y, z);
      const vdir = p.mesh.position.clone().sub(prev); if (vdir.lengthSq() > 1e-6) p.mesh.lookAt(p.mesh.position.clone().add(vdir));
      if (p.kind === 'stone' && Math.random() < 0.7) world.emit(1, x, y, z, (Math.random() - 0.5), Math.random(), (Math.random() - 0.5), 0.8, 0.1);
      if (f >= 1 && !p.done) {
        p.done = true;
        if (p.kind === 'stone') {
          G.pendingImp.push([x, z, 6, 1]);
          dust(x, 0, z, 26, 1.8); sparks(x, 0.5, z, 20, 10); shake(0.5 * 60 / Math.max(30, camera.position.distanceTo(p.mesh.position)));
          audio.impact(camera.position.distanceTo(p.mesh.position), panOf(x));
          impactFlash = [x, z, 1];
          if (camera.position.distanceTo(p.mesh.position) < 90) G.stopT = 0.05;
        } else {
          G.pendingBolt.push([x - p.dir[0] * 6, z - p.dir[1] * 6, x + p.dir[0] * 16, z + p.dir[1] * 16]);
          audio.thud(0.3, panOf(x)); dust(x, 0, z, 5, 0.6);
          p.stuck = 8; p.mesh.position.set(x + p.dir[0] * 16, 0.6, z + p.dir[1] * 16);
        }
      }
      if (p.done) { p.life = (p.life || 0) + dt; if (p.kind === 'stone' || p.life > 6) p.dead = true; }
    }
    for (const p of G.projectiles) if (p.dead) scene.remove(p.mesh);
    G.projectiles = G.projectiles.filter((p) => !p.dead);
  }
  let impactFlash = null;
  function readyCauldrons() { return G.structures.filter((s) => s.type === 2 && s.cd <= 0); }
  function pourAt(x, z) {
    const cs = readyCauldrons(); let best = null, bd = OIL_R;
    for (const c of cs) { const d = Math.hypot(c.x - x, c.z - z); if (d < bd) { bd = d; best = c; } }
    if (!best) { audio.deny(); toast('Out of reach', cs.length ? 'within ' + OIL_R + ' m of a ready cauldron' : 'no cauldron is ready', true); return false; }
    best.cd = 16; G.used.oil++;
    G.slicks.push({ x, z, r: 7, t: 0, life: 15, from: [best.x, WALL_H + 1.4, best.z] });
    audio.pour(); setTimeout(() => audio.whoosh(panOf(x)), 450);
    tutCheck('oil'); return true;
  }
  function dropGate() {
    if (G.gate.state === 'broken') { audio.deny(); toast('The portcullis is broken', 'it will be mended at the next lull', true); return; }
    const down = G.gate.state === 'up';
    G.gate.state = down ? 'down' : 'up'; u.bars.array[1].w = down ? 1 : 0;
    if (down) { G.gate.dmg0 = stats ? stats[0] : 0; G.used.gate++; tutCheck('gate'); }
    audio.gate(down);
  }
  function rally() {
    if (G.rallyCd > 0 || G.phase !== 'play') { audio.deny(); return; }
    if (!G.heroes.some((h) => !h.down)) { audio.deny(); toast('No champion stands', '', true); return; }
    G.rally = 10; G.rallyCd = 45; G.used.rally++; audio.rally(); tutCheck('rally');
    toast('Rally!', 'champions strike twice as hard; the archers loose faster');
  }

  // ---------------------------------------------------------------------------------------- phases
  function setPhase(p) {
    G.phase = p;
    document.body.classList.toggle('intro', p === 'intro');
    buildBar(); updateHint();
  }
  function startWave() {
    if (G.phase !== 'plan') return;
    if (G.plan.gate !== undefined && G.gate.state === 'broken') G.gate.state = 'up';
    setTool(-1);
    setPhase('play'); u.rout.value = 0; G.waveKills = G.kills; G.waveT = 0; G.clock = G.waveStarts[G.wave];
    const w = G.L.waves[G.wave];
    toast('Wave ' + (G.wave + 1) + ' of ' + G.L.waves.length, w.n.toLocaleString('en-US') + ' come over the ridge');
    audio.horn(2.4, 0.75); setTimeout(() => audio.horn(1.6, 0.75), 2600);
    tutCheck('start');
  }
  function endWave() {
    G.clock = G.waveStarts[G.wave] + G.L.waves[G.wave].len;
    G.phase = 'rout'; u.rout.value = 1; G.routT = 0;
    toast('They fall back', G.wave + 1 < G.L.waves.length ? 'hold for the next wave' : 'the sky is greying');
    audio.horn(1.4, 0.6); buildBar();
  }
  function afterRout() {
    // stragglers keep falling back through the lull; the horn turns them round again
    if (G.wave + 1 >= G.L.waves.length) { win(); return; }
    G.wave++;
    const bounty = G.L.bounty + Math.round((G.kills - G.waveKills) * 0.05);
    G.gold += bounty; audio.coin();
    // the lull: champions stand again, the gate is mended
    G.heroes.forEach((h) => { if (h.down) { h.down = false; h.hp = HERO_HP * 0.6; } else h.hp = Math.max(h.hp, HERO_HP * 0.8); });
    if (G.gate.state === 'broken') { G.gate.state = 'up'; G.gate.hp = GATE_HP; }
    else G.gate.hp = Math.min(GATE_HP, G.gate.hp + GATE_HP * 0.5);
    if (G.gate.state === 'down') { G.gate.state = 'up'; u.bars.array[1].w = 0; audio.gate(false); }
    setPhase('plan');
    toast('A lull', '+' + bounty + ' gold · build, then sound the horn');
  }
  function scoreNow(won) {
    const heroes = G.heroes.filter((h) => !h.down).length;
    return G.kills + Math.max(0, G.L.limit - G.breached) * 10 + G.gold + heroes * 200 + (won ? 1000 * (G.level + 1) : 0);
  }
  function win() {
    setPhase('won'); G.endT = 0;
    audio.dawn();
    G.score = scoreNow(true);
    const best = Number(localStorage.getItem(STORE + 'best' + G.level) || 0);
    if (G.score > best) localStorage.setItem(STORE + 'best' + G.level, String(G.score));
    localStorage.setItem(STORE + 'unlocked', String(Math.max(unlocked(), G.level + 1)));
    toast('Dawn', 'the horde breaks and runs');
    u.rout.value = 1;
    setTimeout(() => showEnd(true, G.score > best), 3200);
  }
  function lose() {
    setPhase('lost'); G.endT = 0;
    audio.lose();
    G.score = scoreNow(false);
    const best = Number(localStorage.getItem(STORE + 'best' + G.level) || 0);
    toast('The gate is lost', G.breached.toLocaleString('en-US') + ' are inside the walls', true);
    cam.goal = { tx: G.plan.gate, tz: WALLZ - 14, dist: 70, pitch: 0.7, yaw: 0.35 };
    setTimeout(() => showEnd(false, false, best), 3200);
  }
  const unlocked = () => Number(localStorage.getItem(STORE + 'unlocked') || 0);
  function showEnd(won, record) {
    if (G.phase !== 'won' && G.phase !== 'lost') return;
    const L = G.L;
    $('eNum').textContent = 'Night ' + (G.level + 1) + ' · ' + L.name;
    const h = $('eTitle'); h.textContent = won ? 'You held until dawn' : 'The keep has fallen'; h.className = won ? 'win' : 'lose';
    $('eSub').textContent = won ? (G.breached ? G.breached + ' got through; it was not enough' : 'not one of them got through') : 'they came through the gate in the ' + ['first', 'second', 'third', 'fourth', 'fifth'][G.wave] + ' wave';
    const best = Number(localStorage.getItem(STORE + 'best' + G.level) || 0);
    $('score').innerHTML = G.score.toLocaleString('en-US') + '<small>' + (record ? 'a new best' : 'best ' + best.toLocaleString('en-US')) + '</small>';
    // what killed them, and why you lost
    const tot = Math.max(1, G.kills), rows = CAUSES.map((c, k) => [c, G.killsBy[k]]).filter((r) => r[1] > 0).sort((a, b) => b[1] - a[1]);
    let html = '<div class="l"><span>slain</span><em>' + G.kills.toLocaleString('en-US') + '</em></div>' + rows.map(([c, n]) => '<div class="l"><span>' + c + '</span><i style="width:' + Math.max(2, n / tot * 220) + 'px"></i><em>' + n.toLocaleString('en-US') + '</em></div>').join('');
    html += '<div class="l"><span>gold unspent</span><em>' + G.gold + '</em></div><div class="l"><span>champions fallen</span><em>' + G.fallenHeroes + '</em></div><div class="l"><span>barricades lost</span><em>' + G.lostBars + '</em></div>';
    html += '<div class="why">' + diagnose(won) + '</div>';
    $('report').innerHTML = html;
    drawSpark();
    $('eNext').style.display = won && G.level + 1 < LEVELS.length ? '' : 'none';
    $('eRetry').classList.toggle('main', !won);
    $('end').classList.remove('gone');
  }
  function diagnose(won) {
    const bars = G.structures.filter((s) => s.type === 0).length, fire = G.killsBy[1], stones = G.killsBy[2];
    const crossings = G.L.crossings.length;
    if (won && G.breached === 0) return 'A clean night. Try it with less gold spent: what you keep is score.';
    if (won) return 'They found a way through ' + G.breached + ' times. Watch where they bunch at the gate and put the oil there earlier.';
    if (G.lostBars > 2 && fire < G.kills * 0.1) return 'Your barricades held them, but nothing killed them while they hacked. A barricade buys time; oil, caltrops and stones make it pay.';
    if (bars === 0 && G.lostBars === 0) return 'Nothing stood between the bridge and the gate. Even one barricade at the bridge mouth makes them bunch, and bunched they burn.';
    if (crossings > 1) return 'You choked one crossing and they took another. The flow field (press V) shows the road they are taking.';
    if (G.used.gate === 0) return 'The portcullis was never dropped. G drops it; it holds the gate while they pile up outside it.';
    if (stones === 0 && G.L.tools.includes(4)) return 'No stones flew. A catapult behind the wall turns a crowd at a barricade into a crater.';
    return 'They came faster than they died. More caltrops in front of the barricades slow them where your oil can reach.';
  }
  function drawSpark() {
    const c = $('spark'), x = c.getContext('2d'); x.clearRect(0, 0, c.width, c.height);
    const T = Math.max(G.total, 1), lim = G.L.limit;
    x.strokeStyle = 'rgba(234,220,192,.25)'; x.setLineDash([3, 3]); x.beginPath(); x.moveTo(0, 6); x.lineTo(c.width, 6); x.stroke(); x.setLineDash([]);
    for (const s of G.waveStarts) { x.fillStyle = 'rgba(234,220,192,.15)'; x.fillRect(s / T * c.width, 0, 1, c.height); }
    x.strokeStyle = '#e2573b'; x.lineWidth = 2; x.beginPath();
    G.timeline.forEach(([t, b], k) => { const px = t / T * c.width, py = c.height - 4 - (b / lim) * (c.height - 10); if (k) x.lineTo(px, py); else x.moveTo(px, py); });
    x.stroke();
    x.fillStyle = 'rgba(234,220,192,.6)'; x.font = '10px sans-serif'; x.fillText('through the gate over the night · the dashed line is the limit (' + lim + ')', 4, 18);
  }

  // ---------------------------------------------------------------------------------------- UI: the bar
  const ICONS = [
    '<svg viewBox="0 0 30 24"><path d="M3 20 L7 5 M9 20 L12 4 M15 20 L17 4 M21 20 L22 5 M27 20 L27 6 M2 15 H28 M2 10 H28"/></svg>',
    '<svg viewBox="0 0 30 24"><path d="M6 18 l3 -5 l3 5 M8 13 v-3 M17 20 l3 -5 l3 5 M20 15 v-3 M13 10 l2 -4 l2 4"/></svg>',
    '<svg viewBox="0 0 30 24"><path d="M7 9 h16 l-2 9 h-12 z M10 9 c0 -4 10 -4 10 0 M12 21 l-3 2 M18 21 l3 2 M15 5 c-1 -2 1 -3 0 -4"/></svg>',
    '<svg viewBox="0 0 30 24"><path d="M15 3 v18 M4 8 q11 8 22 0 M4 8 L15 18 L26 8 M15 3 l-2 3 h4 z"/></svg>',
    '<svg viewBox="0 0 30 24"><path d="M3 21 h24 M7 21 l5 -9 l5 9 M12 12 L25 4 M25 4 m-2 0 a2 2 0 1 0 4 0 a2 2 0 1 0 -4 0"/></svg>',
  ];
  const AB = [
    { id: 'oil', name: 'Pour oil', key: 'Q', icon: '<svg viewBox="0 0 30 24"><path d="M5 6 h12 l-2 6 h-8 z M17 8 q6 2 7 9 M22 19 q2 3 0 4 q-2 -1 0 -4 M9 18 q-2 3 1 5 q4 -1 2 -5 q-1 -2 -3 0"/></svg>' },
    { id: 'gate', name: 'Portcullis', key: 'G', icon: '<svg viewBox="0 0 30 24"><path d="M5 22 V6 q10 -6 20 0 V22 M9 4 V22 M13 3 V22 M17 3 V22 M21 4 V22 M5 10 H25 M5 15 H25"/></svg>' },
    { id: 'rally', name: 'Rally', key: 'F', icon: '<svg viewBox="0 0 30 24"><path d="M8 22 V3 M8 3 h14 l-4 4 l4 4 h-14 M20 16 q4 0 6 -3 M20 19 q5 0 7 -4"/></svg>' },
    { id: 'speed', name: 'Speed', key: 'Space', icon: '<svg viewBox="0 0 30 24"><path d="M5 5 l9 7 l-9 7 z M15 5 l9 7 l-9 7 z"/></svg>' },
  ];
  function buildBar() {
    const el = $('bar'); el.innerHTML = '';
    if (G.phase === 'plan') {
      TOOLS.forEach((T, k) => {
        const d = document.createElement('div'); d.className = 'tool' + (G.L && !G.L.tools.includes(k) ? ' off' : '') + (G.tool === k ? ' on' : '');
        d.innerHTML = '<span class="kk">' + T.key + '</span>' + ICONS[k] + '<div class="n">' + T.name + '</div><div class="c">' + T.cost + ' gold</div>';
        d.onclick = () => setTool(G.tool === k ? -1 : k);
        d.onmouseenter = () => tip(G.L.tools.includes(k) ? T.tip : 'Not on this night.'); d.onmouseleave = () => tip('');
        el.appendChild(d);
      });
      const s = document.createElement('div'); s.className = 'sep'; el.appendChild(s);
      const go = document.createElement('div'); go.className = 'tool'; go.id = 'go';
      go.innerHTML = '<span class="kk">Space</span><svg viewBox="0 0 30 24"><path d="M3 14 q12 -12 24 -4 l-2 5 q-10 -5 -20 3 z M25 10 l3 -2"/></svg><div class="n">Sound the horn</div><div class="c">wave ' + (G.wave + 1) + ' of ' + (G.L ? G.L.waves.length : 0) + '</div>';
      go.onclick = startWave; el.appendChild(go);
    } else if (G.phase === 'play' || G.phase === 'rout') {
      AB.forEach((A) => {
        const d = document.createElement('div'); d.className = 'tool'; d.dataset.ab = A.id;
        d.innerHTML = '<span class="kk">' + A.key + '</span>' + A.icon + '<div class="n">' + A.name + '</div><div class="c"></div><span class="cd"></span>';
        d.onclick = () => ability(A.id);
        el.appendChild(d);
      });
    }
    el.style.display = el.children.length ? 'flex' : 'none';
  }
  function refreshBar() {
    if (G.phase === 'plan') { $('bar').querySelectorAll('.tool').forEach((d, k) => { if (k < TOOLS.length) { d.classList.toggle('on', G.tool === k); d.classList.toggle('off', !G.L.tools.includes(k) || G.gold < TOOLS[k].cost); } }); return; }
    for (const d of $('bar').querySelectorAll('[data-ab]')) {
      const id = d.dataset.ab, c = d.querySelector('.c'), cd = d.querySelector('.cd');
      if (id === 'oil') { const all = G.structures.filter((s) => s.type === 2), rd = all.filter((s) => s.cd <= 0); c.textContent = all.length ? rd.length + ' / ' + all.length + ' ready' : 'no cauldrons'; d.classList.toggle('ready', rd.length > 0); d.classList.toggle('on', G.aim === 'oil'); d.classList.toggle('off', !all.length); const m = all.length ? Math.min(...all.map((s) => Math.max(0, s.cd))) : 0; cd.style.width = (rd.length ? 0 : m / 16 * 100) + '%'; }
      if (id === 'gate') { c.textContent = G.gate.state === 'broken' ? 'broken' : G.gate.state === 'down' ? 'down · ' + Math.round(G.gate.hp / GATE_HP * 100) + '%' : 'raised'; d.classList.toggle('on', G.gate.state === 'down'); d.classList.toggle('off', G.gate.state === 'broken'); }
      if (id === 'rally') { c.textContent = G.rally > 0 ? 'rallying!' : G.rallyCd > 0 ? Math.ceil(G.rallyCd) + ' s' : 'ready'; d.classList.toggle('ready', G.rallyCd <= 0); cd.style.width = (G.rallyCd > 0 ? G.rallyCd / 45 * 100 : 0) + '%'; d.classList.toggle('on', G.rally > 0); }
      if (id === 'speed') { c.textContent = G.speed + '×'; d.classList.toggle('on', G.speed > 1); }
    }
  }
  function ability(id) {
    audio.start();
    if (id === 'oil') { if (!G.structures.some((s) => s.type === 2)) { audio.deny(); toast('No cauldrons', 'build them on the wall between waves', true); return; } G.aim = G.aim === 'oil' ? null : 'oil'; audio.click(); }
    if (id === 'gate') dropGate();
    if (id === 'rally') rally();
    if (id === 'speed') { G.speed = G.speed === 1 ? 2 : G.speed === 2 ? 3 : 1; audio.click(); }
    refreshBar();
  }
  function setTool(k) {
    if (k >= 0 && (!G.L.tools.includes(k))) { audio.deny(); tip('Not on this night.'); return; }
    G.tool = k; G.aim = null; audio.click();
    while (ghost.children.length) ghost.remove(ghost.children[0]);
    ghostType = k;
    if (k >= 0) { const m = world.build[TOOLS[k].id](); m.traverse((o) => { if (o.isMesh) o.material = world.ghostMat; }); ghost.add(m); }
    refreshBar(); updateHint();
  }
  let tipT = 0;
  const tip = (s) => { const t = $('tip'); t.textContent = s; t.classList.toggle('on', !!s); tipT = s ? 3 : 0; };
  let toastT = 0;
  const toast = (big, small, bad) => { const t = $('toast'); t.firstElementChild.textContent = big; t.lastElementChild.textContent = small || ''; t.classList.toggle('bad', !!bad); t.classList.add('on'); toastT = 2.8; };
  function updateHint() {
    const h = $('hint');
    if (G.phase === 'plan') h.innerHTML = '<kbd>1</kbd>&ndash;<kbd>5</kbd> build &middot; click to place &middot; scroll turns a barricade &middot; <kbd>X</kbd> sell under the cursor &middot; right-click moves a champion &middot; <kbd>Space</kbd> sound the horn &middot; drag/<kbd>WASD</kbd> pan &middot; right-drag turn &middot; <kbd>V</kbd> flow &middot; <kbd>P</kbd> pause &middot; <kbd>R</kbd> restart';
    else if (G.phase === 'play' || G.phase === 'rout') h.innerHTML = '<kbd>Q</kbd> pour oil &middot; <kbd>G</kbd> portcullis &middot; <kbd>F</kbd> rally &middot; <kbd>6</kbd><kbd>7</kbd><kbd>8</kbd> or click a champion, right-click to send &middot; <kbd>Space</kbd> speed &middot; <kbd>V</kbd> flow &middot; <kbd>P</kbd> pause &middot; <kbd>M</kbd> sound';
    else h.innerHTML = '';
  }
  function drawNightTicks() {
    const el = $('night'); el.querySelectorAll('.tick').forEach((t) => t.remove());
    for (const s of G.waveStarts.slice(1)) { const t = document.createElement('span'); t.className = 'tick'; t.style.left = 'calc(16px + (100% - 32px) * ' + (s / G.total) + ')'; el.appendChild(t); }
  }

  // ---------------------------------------------------------------------------------------- tutorial
  const TUT = [
    { id: 'barricade', h: 'Barricades', s: 'Press <kbd>1</kbd> and click on this bank where the bridge comes ashore. Scroll to turn it across their road.' },
    { id: 'caltrops', h: 'Caltrops', s: 'Press <kbd>2</kbd> and strew caltrops in front of it, on the bridge. They slow and bleed whoever crosses.' },
    { id: 'cauldron', h: 'Burning oil', s: 'Press <kbd>3</kbd> and set a cauldron on the wall top, above the killing ground.' },
    { id: 'start', h: 'Sound the horn', s: 'When you are ready, press <kbd>Space</kbd>. Hold the gate until dawn; the bar at the top left is the night.' },
    { id: 'oil', h: 'Pour', s: 'When they bunch up at your barricade, press <kbd>Q</kbd> and click among them. Packed close, the fire jumps from one to the next.' },
    { id: 'hero', h: 'Your champion', s: 'Click Aldric (or press <kbd>6</kbd>), then right-click the ground to send him where they are thickest. Keep him out of a full encirclement.' },
    { id: 'gate', h: 'The portcullis', s: 'If they reach the gate, press <kbd>G</kbd> to drop the portcullis. It holds until they hack through it; G raises it again.' },
    { id: 'rally', h: 'Rally', s: 'Press <kbd>F</kbd> to rally: your champion strikes harder and the archers loose faster, for a few seconds.' },
    { id: 'done', h: 'Hold', s: 'That is all of it. Hold until dawn: the horde falls back at the end of each wave, and you build again in the lull.' },
  ];
  function showTut() { $('tut').style.display = 'block'; renderTut(); }
  function renderTut() {
    if (G.level !== 0) return;
    while (G.tut < TUT.length - 1 && G.tutDone.has(TUT[G.tut].id)) G.tut++;
    const T = TUT[G.tut];
    $('tut').querySelector('.h').textContent = T.h; $('tut').querySelector('.s').innerHTML = T.s;
    $('tut').querySelector('.dots').innerHTML = TUT.slice(0, -1).map((t) => '<i class="' + (G.tutDone.has(t.id) ? 'd' : '') + '"></i>').join('');
  }
  function tutCheck(id) { if (G.level !== 0 || G.tutDone.has(id)) return; G.tutDone.add(id); renderTut(); if (G.tut === TUT.length - 1) setTimeout(() => { if (G.tut === TUT.length - 1) $('tut').style.display = 'none'; }, 9000); }

  // ---------------------------------------------------------------------------------------- input
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), mouse = { x: 0, y: 0, over: false, gx: 0, gz: 0 };
  function ground(cx, cy, h = 0) {
    ndc.set(cx / innerWidth * 2 - 1, -(cy / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera);
    const d = ray.ray.direction, o = ray.ray.origin; if (Math.abs(d.y) < 1e-4) return null;
    const t = (h - o.y) / d.y; if (t < 0) return null; return [o.x + d.x * t, o.z + d.z * t];
  }
  const drag = { on: false, btn: 0, x: 0, y: 0, moved: false };
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => { audio.start(); canvas.setPointerCapture(e.pointerId); drag.on = true; drag.btn = e.button; drag.x = e.clientX; drag.y = e.clientY; drag.moved = false; });
  canvas.addEventListener('pointermove', (e) => {
    mouse.x = e.clientX; mouse.y = e.clientY; mouse.over = true;
    if (!drag.on) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) > 6) drag.moved = true;
    if (!drag.moved) return;
    drag.x = e.clientX; drag.y = e.clientY;
    if (drag.btn === 2 || drag.btn === 1) { cam.yaw -= dx * 0.005; cam.pitch = clamp(cam.pitch + dy * 0.004, 0.35, 1.45); }
    else { const k = cam.dist / innerHeight * 1.3, c = Math.cos(cam.yaw), s = Math.sin(cam.yaw); cam.tx -= (dx * c - dy * s * 1.2) * k; cam.tz -= (-dx * s - dy * c * 1.2) * k; }
  });
  canvas.addEventListener('pointerup', (e) => {
    if (!drag.on) return; drag.on = false;
    if (drag.moved) return;
    click(e.clientX, e.clientY, e.button, e.shiftKey);
  });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (G.tool === 0 && G.phase === 'plan') { G.rot += Math.sign(e.deltaY) * Math.PI / 12; return; }
    cam.dist = clamp(cam.dist * Math.exp(e.deltaY * 0.0011), 25, 260);
  }, { passive: false });
  function click(cx, cy, btn) {
    if (G.paused || !['plan', 'play', 'rout'].includes(G.phase)) return;
    const g = ground(cx, cy, 0);
    if (btn === 2) {
      if (G.tool >= 0) { setTool(-1); return; }
      if (G.aim) { G.aim = null; refreshBar(); return; }
      if (g) orderHero(g[0], g[1]);
      return;
    }
    if (G.aim === 'oil' && g) { if (pourAt(g[0], g[1])) { G.aim = null; refreshBar(); } return; }
    if (G.tool >= 0 && G.phase === 'plan') {
      const h = G.tool === 2 || G.tool === 3 ? WALL_H : 0;
      const p = ground(cx, cy, h); if (!p) return;
      const why = placeStructure(G.tool, p[0], p[1], G.tool === 0 ? G.rot : 0);
      if (why) { audio.deny(); tip(why); } else if (G.gold < TOOLS[G.tool].cost) setTool(-1);
      refreshBar();
      return;
    }
    // a champion under the cursor?
    if (g) { let best = -1, bd = 3.5; G.heroes.forEach((h, k) => { const d = Math.hypot(h.x - g[0], h.z - g[1]); if (d < bd) { bd = d; best = k; } }); if (best >= 0) { selectHero(best); return; } }
  }
  addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    audio.start();
    if (G.phase === 'intro') return;
    keys.add(e.code);
    const k = e.code;
    if (k === 'KeyP' || k === 'Escape') { if (k === 'Escape' && (G.tool >= 0 || G.aim)) { setTool(-1); G.aim = null; refreshBar(); return; } togglePause(); return; }
    if (k === 'KeyR') { restart(); return; }
    if (k === 'KeyM') { $('mute').click(); return; }
    if (k === 'KeyH') document.body.classList.toggle('quiet');
    if (k === 'KeyV') { flow.toggle(); toast(flow.on ? 'The road they see' : 'Flow hidden', flow.on ? 'colour: how packed; arrows: which way they will go' : ''); }
    if (G.paused) return;
    if (G.phase === 'plan') {
      if (/^Digit[1-5]$/.test(k)) setTool(G.tool === Number(k[5]) - 1 ? -1 : Number(k[5]) - 1);
      if (k === 'Space') { e.preventDefault(); startWave(); }
      if (k === 'KeyX') { const g = ground(mouse.x, mouse.y, 0), gw = ground(mouse.x, mouse.y, WALL_H); if (!(g && sellAt(g[0], g[1])) && gw) sellAt(gw[0], WALLZ + 2.2); refreshBar(); }
      if (k === 'KeyE' && G.tool === 0) G.rot += Math.PI / 12;
    }
    if (G.phase === 'play' || G.phase === 'rout') {
      if (k === 'KeyQ') ability('oil');
      if (k === 'KeyG') ability('gate');
      if (k === 'KeyF') ability('rally');
      if (k === 'Space') { e.preventDefault(); ability('speed'); }
    }
    if (/^Digit[6-8]$/.test(k)) selectHero(Number(k[5]) - 6);
    if (k === 'Tab') { e.preventDefault(); if (G.heroes.length) selectHero((G.sel + 1) % G.heroes.length); }
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(k)) e.preventDefault();
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());
  function togglePause() {
    if (!['plan', 'play', 'rout'].includes(G.phase)) return;
    G.paused = !G.paused; $('pause').classList.toggle('gone', !G.paused); audio.click();
  }
  async function restart() { $('end').classList.add('gone'); $('pause').classList.add('gone'); G.paused = false; await loadLevel(G.level); }
  $('pResume').onclick = togglePause; $('pRestart').onclick = restart; $('pLevels').onclick = () => { $('pause').classList.add('gone'); G.paused = false; toTitle(); };
  $('pausebtn').onclick = togglePause;
  $('mute').onclick = () => { audio.start(); audio.setMuted(!audio.muted); $('mute').textContent = audio.muted ? 'Muted' : 'Snd'; };
  $('eRetry').onclick = restart; $('eLevels').onclick = () => { $('end').classList.add('gone'); toTitle(); };
  $('eNext').onclick = () => { $('end').classList.add('gone'); brief(G.level + 1); };
  $('bBack').onclick = () => { $('brief').classList.add('gone'); $('title').classList.remove('gone'); };
  $('bGo').onclick = async () => { audio.start(); $('brief').classList.add('gone'); await loadLevel(briefN); };
  let briefN = 0;
  function brief(n) {
    briefN = n; const L = LEVELS[n];
    $('bNum').textContent = 'Night ' + (n + 1); $('bName').textContent = L.name; $('bTag').textContent = L.tag; $('bText').textContent = L.blurb;
    $('bFoes').textContent = L.waves.reduce((a, w) => a + w.n, 0).toLocaleString('en-US'); $('bWaves').textContent = L.waves.length; $('bGold').textContent = L.gold; $('bLimit').textContent = L.limit; $('bHeroes').textContent = L.heroes;
    $('title').classList.add('gone'); $('brief').classList.remove('gone');
  }
  function toTitle() {
    setPhase('intro'); buildLevels(); $('title').classList.remove('gone');
  }
  function buildLevels() {
    const el = $('levels'); el.innerHTML = '';
    LEVELS.forEach((L, n) => {
      const best = Number(localStorage.getItem(STORE + 'best' + n) || 0), open = n <= unlocked() || params.has('all');
      const d = document.createElement('div'); d.className = 'lv panel' + (open ? '' : ' locked');
      d.innerHTML = '<div class="num">Night ' + ['I', 'II', 'III', 'IV', 'V'][n] + '</div><div class="nm">' + L.name + '</div><div class="tg">' + L.tag.split('·')[1] + '</div><div class="best">' + (best ? 'best ' + best.toLocaleString('en-US') : open ? L.waves.reduce((a, w) => a + w.n, 0).toLocaleString('en-US') + ' attackers' : 'locked') + '</div>';
      d.onclick = () => { audio.start(); if (!open) { audio.deny(); return; } audio.click(); brief(n); };
      el.appendChild(d);
    });
  }

  // ---------------------------------------------------------------------------------------- readback
  // one readback at a time; a caller that finds one in flight waits for that one
  let reading = null;
  function readStats() { if (!reading) reading = readStatsNow().finally(() => { reading = null; }); return reading; }
  async function readStatsNow() {
    try {
      const s = new Uint32Array(await renderer.getArrayBufferAsync(sim.stats.value));
      const l = new Uint32Array(await renderer.getArrayBufferAsync(sim.lodOut.value));
      prevStats = stats || new Uint32Array(ST.N); stats = s;
      G.alive = s[ST.alive]; G.burning = s[ST.burning]; G.hacking = s[ST.hacking]; G.waiting = s[ST.waiting];
      G.map.set(s.subarray(ST.map, ST.map + 256));
      let k = 0; for (let c = 0; c < 8; c++) { G.killsBy[c] = s[ST.kill + c]; k += s[ST.kill + c]; }
      dyingRate = Math.max(0, k - G.kills) * 10; G.kills = k;
      if (s[ST.breach] !== G.breached) { const nb = s[ST.breach]; if (G.phase === 'play' || G.phase === 'rout') { audio.alarm(); redFlash(); if (nb - G.breached > 3) shake(0.2); } G.breached = nb; G.timeline.push([G.clock, nb]); }
      // LOD budgets
      const want0 = CAP0 * 0.7, want1 = CAP1 * 0.5;
      if (l[0] > want0) u.d0.value *= 0.94; else if (l[0] < want0 * 0.7 && u.d0.value < 34) u.d0.value = Math.min(34, u.d0.value * 1.04);
      if (l[1] > want1) u.d1.value *= 0.94; else if (l[1] < want1 * 0.7 && u.d1.value < 100) u.d1.value = Math.min(100, u.d1.value * 1.04);
      u.d1.value = Math.max(u.d1.value, u.d0.value * 1.3);
      G.lod = [l[0], l[1], l[2]];
      consume();
    } catch (e) { /* a lost readback is not worth stopping for */ }
  }
  function consume() {
    // barricades
    for (const b of G.structures.filter((o) => o.type === 0)) {
      const dmg = stats[b.slot] - b.dmg0;
      const prevHp = b.hp; b.hp = BAR_HP - dmg;
      if (b.hp < prevHp && Math.random() < 0.6) splinters(b.x, b.z, Math.min(6, Math.ceil((prevHp - b.hp) / 300)));
      const f = b.hp / BAR_HP; b.mesh.rotation.z = (1 - f) * 0.12 * Math.sin(b.slot); b.mesh.rotation.x = -(1 - f) * 0.25; b.mesh.position.y = -(1 - f) * 0.4;
      if (b.hp <= 0) { removeStructure(b, false); G.lostBars++; audio.crash(panOf(b.x)); toast('A barricade is down', '', true); shake(0.15); }
    }
    // caltrops wear
    for (const c of G.structures.filter((o) => o.type === 1)) {
      const w = stats[ST.cal + c.slot] - c.wear0, str = 1 - w / CAL_WEAR;
      u.cal.array[c.slot].w = Math.max(0, str); c.mesh.scale.setScalar(0.4 + 0.6 * Math.max(0, str));
      if (str <= 0) removeStructure(c, true);
    }
    // the portcullis
    if (G.gate.state === 'down') {
      const d = stats[0] - G.gate.dmg0; G.gate.dmg0 = stats[0]; G.gate.hp -= d;
      if (d > 0 && Math.random() < 0.5) sparks(G.plan.gate + (Math.random() - 0.5) * GATE_W, 1 + Math.random() * 2, WALLZ + 0.8, 4, 5);
      if (G.gate.hp <= 0) { G.gate.state = 'broken'; u.bars.array[1].w = 0; audio.crash(0); audio.gate(false); toast('The portcullis is broken', 'they are in the gateway', true); shake(0.4); }
    }
  }

  // ---------------------------------------------------------------------------------------- one frame
  const emitters = [];
  function stepSim(dt) {
    u.dt.value = dt; u.time.value = simTime; u.frame.value = (u.frame.value + 1) >>> 0;
    // impacts and bolts land for exactly one step
    for (let k = 0; k < NIMP; k++) u.imp.array[k].set(0, 0, 0, 0);
    for (let k = 0; k < NBOLT; k++) u.bolt.array[k].set(0, 0, 0, 0);
    G.pendingImp.splice(0, NIMP).forEach((m, k) => u.imp.array[k].set(...m));
    G.pendingBolt.splice(0, NBOLT).forEach((b, k) => u.bolt.array[k].set(...b));
    renderer.compute(sim.frame);
  }
  function game(dt) {
    if (G.phase === 'play') {
      // a wave is over once all of it has come over the ridge and nearly all of that is dead or through,
      // or when it has gone on far too long (the rest then fall back)
      G.waveT += dt;
      const w = G.L.waves[G.wave], start = G.waveStarts[G.wave];
      G.clock = start + Math.min(G.waveT, w.len);
      const spawned = G.waveT > w.spawn + 6;
      if (G.breached >= G.L.limit) lose();
      else if ((spawned && G.alive <= Math.max(6, w.n * 0.05)) || G.waveT > w.len + 90) { G.endWhy = [Math.round(G.waveT), G.alive, G.waiting]; endWave(); }
    } else if (G.phase === 'rout') {
      G.routT += dt;
      if (G.breached >= G.L.limit) lose();
      else if ((G.routT > 4 && G.alive <= 3) || G.routT > 14) afterRout();
    }
    // the spawn clock never runs into the next wave's warbands
    u.clock.value = !G.L ? 0 : G.phase === 'play' || G.phase === 'rout' ? G.waveStarts[G.wave] + Math.min(G.waveT, G.L.waves[G.wave].spawn + 5) : G.phase === 'plan' ? G.waveStarts[G.wave] - 1 : G.clock;
    G.rally = Math.max(0, G.rally - dt); G.rallyCd = Math.max(0, G.rallyCd - dt);
    u.rally.value = G.rally > 0 ? 1 : 0;
    // archers: so many kills a second spread over whoever is in the killing ground
    let inZone = 0;
    for (let i = 0; i < 256; i++) { const z = mapCell(i)[1]; if (z > -16 && z < WALLZ) inZone += G.map[i]; }
    const rate = (G.phase === 'play' || G.phase === 'rout') ? G.L.arrows * (G.rally > 0 ? 2 : 1) : 0;
    u.arrowP.value = Math.min(0.8, rate / Math.max(1, inZone));
    // volleys you can see: streaks from the wall towards where they are thick
    if (rate > 0 && inZone > 0) {
      arrowAcc += dt * rate * 1.5;
      while (arrowAcc > 1) {
        arrowAcc -= 1; let r = Math.random() * inZone, i = 0; for (; i < 256; i++) { const z = mapCell(i)[1]; if (z > -16 && z < WALLZ) { r -= G.map[i]; if (r <= 0) break; } }
        if (i < 256) { const [tx, tz] = mapCell(i), sx = G.plan.gate + (Math.random() - 0.5) * 90, sy = WALL_H + 1.5, sz = WALLZ + 1; const T = 1.1, x = tx + (Math.random() - 0.5) * 14, z = tz + (Math.random() - 0.5) * 14; world.emit(2, sx, sy, sz, (x - sx) / T, (0 - sy) / T + 9.8 * T / 2, (z - sz) / T, T, 0.05); }
      }
    }
    updateHeroes(dt);
    updateEngines(dt);
    // oil: the stream from the cauldron, then the slick burning
    G.slicks.forEach((s) => { s.t += dt; if (s.t < 0.5) { for (let k = 0; k < 6; k++) { const f = Math.random(); world.emit(1, lerp(s.from[0], s.x, f), lerp(s.from[1], 0.5, f) + Math.sin(f * Math.PI) * 4, lerp(s.from[2], s.z, f), (Math.random() - 0.5) * 2, -2, (Math.random() - 0.5) * 2, 0.4, 0.12); } } else if (Math.random() < 0.5) embers(s.x, 0.5, s.z, 2); });
    G.slicks = G.slicks.filter((s) => s.t < s.life);
    for (let k = 0; k < NSLICK; k++) { const s = G.slicks[k]; u.slick.array[k].set(s ? s.x : 0, s ? s.z : 0, s ? s.r : 1, s && s.t > 0.5 ? Math.min(1, (s.life - s.t) / 4) * 1.2 : 0); }
    // moving lights
    emitters.length = 0;
    for (const p of G.projectiles) if (p.kind === 'stone' && !p.done) emitters.push([p.mesh.position.x, p.mesh.position.z, 6, 0.6, [1, 0.5, 0.2]]);
    if (impactFlash) { emitters.push([impactFlash[0], impactFlash[1], 14, impactFlash[2] * 3, [1, 0.6, 0.3]]); impactFlash[2] -= dt * 4; if (impactFlash[2] <= 0) impactFlash = null; }
    for (const h of G.heroes) if (!h.down) emitters.push([h.x, h.z, 4, G.rally > 0 ? 1.2 : 0.4, [0.55, 0.7, 1.0]]);
    for (const s of G.structures) if (s.type === 2) emitters.push([s.x, s.z - 2, 5, 0.5, [1, 0.45, 0.15]]);
    for (let k = 0; k < NEMIT; k++) { const e = emitters[k]; u.emit.array[k].set(e ? e[0] : 0, e ? e[1] : 0, e ? e[2] : 1, e ? e[3] : 0); if (e) u.emitCol.array[k].set(e[4][0], e[4][1], e[4][2], 0); }
    // dawn creeps up the sky as the night is held
    const night = G.total ? clamp(G.clock / G.total, 0, 1) : 0;
    G.dawn += ((G.phase === 'won' ? 1 : night * 0.55) - G.dawn) * Math.min(1, dt * (G.phase === 'won' ? 0.35 : 2));
    env.dawn.value = G.dawn;
    const dw = G.dawn;
    env.ambSky.value.setRGB(lerp(0.05, 0.22, dw ** 2), lerp(0.062, 0.19, dw ** 2), lerp(0.11, 0.22, dw ** 2));
    env.moon.value.setRGB(lerp(0.17, 0.5, dw ** 3), lerp(0.2, 0.32, dw ** 3), lerp(0.3, 0.2, dw ** 3));
    env.ambGnd.value.setRGB(lerp(0.02, 0.07, dw ** 2), lerp(0.018, 0.05, dw ** 2), lerp(0.022, 0.045, dw ** 2));
    env.fogCol.value.setRGB(lerp(0.016, 0.26, dw ** 2), lerp(0.018, 0.16, dw ** 2), lerp(0.032, 0.14, dw ** 2));
    u.lampGain.value = 1 - 0.5 * dw ** 2;
    // the portcullis mesh
    const py = G.gate.state === 'down' ? 0 : G.gate.state === 'broken' ? -9 : 6.2;
    if (world.portcullis) { world.portcullis.position.y += (py - world.portcullis.position.y) * Math.min(1, dt * (py < world.portcullis.position.y ? 14 : 2)); world.portcullis.visible = G.gate.state !== 'broken'; }
    for (const p of orderPings) { p.t -= dt; p.r.scale.setScalar(1 + (0.6 - p.t) * 2); p.r.userData.op.value = Math.max(0, p.t / 0.6); if (p.t <= 0) scene.remove(p.r); }
    for (let i = orderPings.length - 1; i >= 0; i--) if (orderPings[i].t <= 0) orderPings.splice(i, 1);
  }
  let arrowAcc = 0;
  function moveCamera(dt) {
    const sp = cam.dist * 0.9 * dt;
    const mz = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    const mx = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    const c = Math.cos(cam.yaw), s = Math.sin(cam.yaw);
    cam.tx += (mx * c - mz * s) * sp; cam.tz += (-mx * s - mz * c) * sp;
    if (keys.has('KeyZ')) cam.yaw += dt * 1.2; if (keys.has('KeyC')) cam.yaw -= dt * 1.2;
    if (cam.goal) { const g = cam.goal, k = Math.min(1, dt * 1.5); cam.tx = lerp(cam.tx, g.tx, k); cam.tz = lerp(cam.tz, g.tz, k); cam.dist = lerp(cam.dist, g.dist, k); cam.pitch = lerp(cam.pitch, g.pitch, k); cam.yaw = lerp(cam.yaw, g.yaw, k); if (Math.abs(cam.dist - g.dist) < 0.5) cam.goal = null; }
    if (G.phase === 'intro') { cam.yaw = Math.sin(simTime * 0.05) * 0.5; cam.pitch = 0.55; cam.dist = 150; cam.tx = 0; cam.tz = -10; }
    cam.tx = clamp(cam.tx, -HALF, HALF); cam.tz = clamp(cam.tz, -HALF, HALF);
    const cp = Math.cos(cam.pitch);
    const sh = G.shake * G.shake;
    camera.position.set(cam.tx + Math.sin(cam.yaw) * cp * cam.dist + (Math.random() - 0.5) * sh * 1.5, Math.sin(cam.pitch) * cam.dist + (Math.random() - 0.5) * sh * 1.5, cam.tz + Math.cos(cam.yaw) * cp * cam.dist);
    camera.lookAt(cam.tx, 0, cam.tz);
    G.shake = Math.max(0, G.shake - dt * 2.5);
    camera.updateMatrixWorld();
  }
  function updateGhost() {
    ghost.visible = false; rangeRing.visible = false; aimRing.visible = false;
    if (!mouse.over) return;
    if (G.tool >= 0 && G.phase === 'plan') {
      const h = G.tool === 2 || G.tool === 3 ? WALL_H : 0;
      const p = ground(mouse.x, mouse.y, h); if (!p) return;
      const [x, z] = snap(G.tool, p[0], p[1]);
      ghost.visible = true; ghost.position.set(x, h, z); ghost.rotation.y = G.tool === 0 ? G.rot : 0;
      const ok = !canPlace(G.tool, x, z) && G.gold >= TOOLS[G.tool].cost;
      world.ghostMat.userData.c.value.setRGB(ok ? 0.3 : 0.9, ok ? 0.8 : 0.15, ok ? 0.35 : 0.1);
      const range = G.tool === 2 ? OIL_R : G.tool === 3 ? 85 : G.tool === 4 ? 150 : 0;
      if (range) { rangeRing.visible = true; rangeRing.position.set(x, 0.15, z); rangeRing.scale.setScalar(range); }
    }
    if (G.aim === 'oil') {
      const p = ground(mouse.x, mouse.y, 0); if (!p) return;
      aimRing.visible = true; aimRing.position.set(p[0], 0.2, p[1]); aimRing.scale.setScalar(7);
      const ok = readyCauldrons().some((c) => Math.hypot(c.x - p[0], c.z - p[1]) < OIL_R);
      aimRing.userData.color.value.set(ok ? '#ff8a32' : '#ff2a1a');
    }
  }
  function hud() {
    $('gold').querySelector('.v').textContent = G.gold;
    $('slain').querySelector('.v').textContent = G.kills.toLocaleString('en-US');
    $('horde').querySelector('.v').textContent = G.alive.toLocaleString('en-US');
    $('breach').textContent = G.breached + ' / ' + (G.L ? G.L.limit : 0);
    $('keep').querySelector('.meter i').style.width = (G.L ? Math.max(0, 1 - G.breached / G.L.limit) * 100 : 100) + '%';
    $('night').querySelector('.fill').style.width = 'calc((100% - 32px) * ' + (G.total ? G.clock / G.total : 0) + ')';
    refreshBar();
  }
  const vp = new THREE.Matrix4();
  function syncCamera() {
    camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    u.viewProj.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); u.cam.value.copy(camera.position);
    world.u.camRight.value.setFromMatrixColumn(camera.matrixWorld, 0); world.u.camUp.value.setFromMatrixColumn(camera.matrixWorld, 1);
    world.u.px.value = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / (innerHeight * renderer.getPixelRatio());
  }
  // driven by hand (the debug hooks), the node system's frame has to be advanced the way the animation loop does it,
  // or every pass that updates once a frame (the scene pass among them) keeps the picture it already has
  function tickNodes() {
    if (renderer.info.autoReset) renderer.info.reset();
    renderer._nodes.nodeFrame.update(); renderer.info.frame = renderer._nodes.nodeFrame.frameId;
  }
  function frame(_, __, forced, draw = true) {
    if (forced) tickNodes();
    const now = performance.now(), real = forced || Math.min(0.1, (now - lastT) / 1000); lastT = now;
    let dt = Math.min(real, 1 / 30);
    if (G.stopT > 0) { G.stopT -= real; dt *= 0.1; }
    const running = !G.paused && G.phase !== 'intro';
    const steps = running && G.phase === 'play' ? G.speed : 1;
    moveCamera(real);
    syncCamera();
    if (G.L) {
      for (let s = 0; s < steps; s++) {
        const d = G.paused ? 0 : dt;
        simTime += d;
        if (running) game(d);
        stepSim(d);
      }
      world.updateParticles(G.paused ? 0 : dt * steps);
    }
    env.time.value = simTime; P.time.value = simTime;
    flashT = Math.max(0, flashT - real); $('flash').style.opacity = flashT > 0 ? String(flashT * 1.6) : '0';
    updateGhost();
    if (draw) { renderer.compute(sim.lod); pipeline.render(); }
    if (++frames % 6 === 0) { readStats(); hud(); }
    audio.update(real, { near: nearCount(), hacking: G.hacking, hackNear: G.hacking * clamp(120 / cam.dist, 0.2, 1.5), burning: G.burning, drums: G.phase === 'play' ? 1 : G.phase === 'rout' ? 0.3 : 0, urgency: G.L ? G.wave / Math.max(1, G.L.waves.length - 1) : 0, dyingRate, paused: G.paused || G.phase === 'intro' });
    if (toastT > 0 && (toastT -= real) <= 0) $('toast').classList.remove('on');
    if (tipT > 0 && (tipT -= real) <= 0) $('tip').classList.remove('on');
    void vp;
  }
  function nearCount() { let n = 0; for (let i = 0; i < 256; i++) { const [x, z] = mapCell(i); if (Math.hypot(x - cam.tx, z - cam.tz) < cam.dist * 0.6) n += G.map[i]; } return n; }

  // ---------------------------------------------------------------------------------------- start
  await loadLevel(0);
  setPhase('intro');
  moveCamera(0);
  await renderer.compileAsync(scene, camera).catch(() => {});
  lastT = performance.now();
  renderer.setAnimationLoop(frame);
  buildLevels();
  $('title').classList.add('ready');
  if (params.has('skip')) { $('title').classList.add('gone'); const n = clamp(Number(params.get('level')) || 1, 1, LEVELS.length) - 1; await loadLevel(n); }

  // ---------------------------------------------------------------------------------------- hooks
  const sync = async () => {
    const dev = renderer.backend.device;
    const src = dev.createBuffer({ size: 16, usage: GPUBufferUsage.COPY_SRC }), dst = dev.createBuffer({ size: 16, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const e = dev.createCommandEncoder(); e.copyBufferToBuffer(src, 0, dst, 0, 16); dev.queue.submit([e.finish()]);
    await dev.queue.onSubmittedWorkDone(); await dst.mapAsync(GPUMapMode.READ); dst.unmap(); dst.destroy(); src.destroy();
  };
  let msFrame = null;
  // the picture is copied straight out of the canvas texture: drawImage on a WebGPU canvas can hand back an older frame
  window.__shot = async () => {
    tickNodes(); syncCamera(); renderer.compute(sim.lod); pipeline.render();
    const dev = renderer.backend.device, tex = canvas.getContext('webgpu').getCurrentTexture();
    const W = tex.width, H = tex.height, bpr = Math.ceil(W * 4 / 256) * 256;
    const buf = dev.createBuffer({ size: bpr * H, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const e = dev.createCommandEncoder(); e.copyTextureToBuffer({ texture: tex }, { buffer: buf, bytesPerRow: bpr }, [W, H]); dev.queue.submit([e.finish()]);
    await buf.mapAsync(GPUMapMode.READ);
    const src = new Uint8Array(buf.getMappedRange()), img = new ImageData(W, H), d = img.data, bgr = tex.format.startsWith('bgra');
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * bpr + x * 4, o = (y * W + x) * 4; d[o] = src[i + (bgr ? 2 : 0)]; d[o + 1] = src[i + 1]; d[o + 2] = src[i + (bgr ? 0 : 2)]; d[o + 3] = 255; }
    buf.unmap(); buf.destroy();
    const full = document.createElement('canvas'); full.width = W; full.height = H; full.getContext('2d').putImageData(img, 0, 0);
    const c = document.createElement('canvas'); c.width = 960; c.height = 540;
    const k = Math.max(960 / W, 540 / H), w = 960 / k, h = 540 / k;
    const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(full, (W - w) / 2, (H - h) / 2, w, h, 0, 0, 960, 540);
    return new Promise((res) => c.toBlob(res, 'image/jpeg', 0.92));
  };
  const TOOL_IDS = Object.fromEntries(TOOLS.map((t, k) => [t.id, k]));
  window.__dbg = {
    async run(seconds = 1) {
      renderer.setAnimationLoop(null); const n = Math.round(seconds * 60);
      for (let i = 0; i < n; i++) { frame(0, 0, 1 / 60, i >= n - 2); if (i % 6 === 5) await readStats(); }   // only the last frames are drawn; the readback waits for the GPU
      await sync(); await readStats(); hud();
      return this.state();
    },
    async bench(n = 60) { renderer.setAnimationLoop(null); await sync(); let best = 1e9; for (let r = 0; r < 3; r++) { const t = performance.now(); for (let i = 0; i < n; i++) frame(0, 0, 1 / 60); await sync(); best = Math.min(best, (performance.now() - t) / n); } msFrame = Math.round(best * 100) / 100; return msFrame; },
    info() { return { msFrame, lod: G.lod, d0: u.d0.value, d1: u.d1.value, px: [canvas.width, canvas.height], cam: camera.position.toArray().map((v) => Math.round(v)), ...this.state() }; },
    state() { return { level: G.level, phase: G.phase === 'rout' ? 'play' : G.phase, sub: G.phase, wave: G.wave, clock: Math.round(G.clock * 10) / 10, score: G.phase === 'won' || G.phase === 'lost' ? G.score : scoreNow(false), gold: G.gold, kills: G.kills, killsBy: Object.fromEntries(CAUSES.map((c, k) => [c, G.killsBy[k]])), breached: G.breached, limit: G.L && G.L.limit, alive: G.alive, burning: G.burning, hacking: G.hacking, waiting: G.waiting, structures: G.structures.map((s) => [TOOLS[s.type].id, Math.round(s.x), Math.round(s.z), Math.round(s.hp)]), heroes: G.heroes.map((h) => [Math.round(h.x), Math.round(h.z), Math.round(h.hp), h.down]), gate: G.gate.state }; },
    async level(n) { renderer.setAnimationLoop(null); $('title').classList.add('gone'); $('end').classList.add('gone'); $('brief').classList.add('gone'); await loadLevel(n); return this.state(); },
    place(type, x, z, rot = 0) { const t = typeof type === 'string' ? TOOL_IDS[type] : type; return placeStructure(t, x, z, rot) || 'ok'; },
    sell(x, z) { return sellAt(x, z); },
    start: startWave, pour: pourAt, gate: dropGate, rally,
    hero(k, x, z) { G.sel = k; orderHero(x, z); },
    gold(n) { G.gold = n; },
    camera(tx, tz, yaw = 0, pitch = 0.86, dist = 120) { Object.assign(cam, { tx, tz, yaw, pitch, dist, goal: null }); moveCamera(0); },
    speed(s) { G.speed = s; },
    flow(on) { flow.set(on); },
    play() { renderer.setAnimationLoop(frame); lastT = performance.now(); },
    hud(on) { document.body.classList.toggle('quiet', !on); },
    // the preview picture in two steps (each well under 20 s): the last night's first wave packed against the bridge,
    // then the far bridgehead set alight and framed. Call preview(1), then preview(2), then __shot().
    async preview(step = 1) {
      if (step === 1) {
        await this.level(4);
        for (const x of [-5.4, 0, 5.4]) this.place('barricade', x, 15.5, 0);
        this.place('barricade', -78, 15.5, 0); this.place('barricade', 84, 15.5, 0);
        this.place('cauldron', -12, 0); this.place('cauldron', 12, 0); this.place('ballista', -30, 0); this.place('ballista', 30, 0);
        this.place('caltrops', 0, 24); this.place('catapult', 0, 80);
        this.start(); return this.run(62);
      }
      G.slicks.push({ x: 0, z: -19, r: 6, t: 0.6, life: 3, from: [0, -19, 0] });
      await this.run(7);
      this.camera(0, 0, 0.3, 0.55, 80); this.hud(false);
      return this.state();
    },
    G, sim, world, u, renderer, scene, pipeline, cameraObj: camera, audio, stats: () => stats, KINDS,
  };
}
function mulberry(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function gauss(R) { return (R() + R() + R() - 1.5) * 1.15; }

boot().catch((e) => { console.error(e); const t = document.getElementById('title'); t.classList.add('fail', 'ready'); document.getElementById('blurb').textContent = 'Something went wrong while starting WebGPU: ' + (e && e.message ? e.message : e); });
