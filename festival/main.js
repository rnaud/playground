// Festival: the evening itself. Boots WebGPU, lays out the town, seats the crowd for whatever time of
// the evening it is, and then each frame: moves the clock, tells the simulation what the hour wants
// (where people are drawn to, whether the bell has rung), scripts the few who are not free agents
// (you, the performers, the Tidewyrm's carriers), runs the compute passes and draws.

import * as THREE from 'three/webgpu';
import { Fn, pass, uniform, float, vec2, vec3, vec4, screenUV, screenCoordinate, interleavedGradientNoise, acesFilmicToneMapping, sRGBTransferOETF, length, smoothstep, mix, dot } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { dof } from 'three/addons/tsl/display/DepthOfFieldNode.js';
import { planTown, HALF, H, G, CELL, NF, F, STAGE, DRUMS, FIRE, MONUMENT, BELL, EXITS, bridgeY, riverZ, RIVER_HALF, WATER_Y } from './town.js';
import { createSim, NMAX, SCRIPTED, NREP, NEMIT, CAP0, CAP1 } from './sim.js';
import { createCrowd } from './crowd.js';
import { createWorld, SHELLS } from './world.js';
import { createFieldView } from './debug.js';
import { createAudio } from './audio.js';
import { env } from './env.js';
import { CLIP, CLIPS } from './rig.js';
const fall = (hi, lo, x) => smoothstep(lo, hi, x).oneMinus();          // 1 below lo, 0 above hi (smoothstep with its edges the wrong way round is undefined)

const $ = (id) => document.getElementById(id);
const title = $('title');
const fail = (msg) => { title.classList.add('fail'); $('blurb').innerHTML = msg; document.querySelector('#title .over').textContent = 'this one needs WebGPU'; $('loading').style.display = 'none'; };
const params = new URLSearchParams(location.search);
const clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp;
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const EVENING = Number(params.get('cycle')) || 240;                       // seconds
const QUALITY = { low: { ratio: 1, bloom: true, dof: false, d0: 20, d1: 60 }, high: { ratio: 1.5, bloom: true, dof: true, d0: 26, d1: 85 }, ultra: { ratio: 2, bloom: true, dof: true, d0: 34, d1: 110 } };

// the evening: [from, name]
const PHASES = [[0, 'Dusk, and the town gathers'], [0.2, 'The performers'], [0.565, 'The Tide Bell'], [0.62, 'The release'], [0.72, 'Fireworks'], [0.86, 'Homeward']];
const T_BELL = 0.572, T_RELEASE = 0.62, T_FW0 = 0.72, T_FW1 = 0.855, T_HOLD1 = 0.85, T_HOME = 0.86;
//                stage drums fire  mktA  mktB  bank  far   wander exit
const TIDES = [
  [0.00, [0.08, 0.07, 0.03, 0.2, 0.2, 0.12, 0.12, 0.18, 0]],
  [0.18, [0.16, 0.1, 0.08, 0.16, 0.16, 0.1, 0.1, 0.14, 0]],
  [0.26, [0.3, 0.13, 0.15, 0.09, 0.09, 0.07, 0.07, 0.1, 0]],
  [0.48, [0.26, 0.12, 0.14, 0.08, 0.1, 0.12, 0.08, 0.1, 0]],
  [0.55, [0.08, 0.04, 0.03, 0.04, 0.08, 0.42, 0.2, 0.11, 0]],
  [0.86, [0.05, 0.03, 0.02, 0.1, 0.14, 0.3, 0.18, 0.18, 0]],
  [1.00, [0.08, 0.07, 0.03, 0.2, 0.2, 0.12, 0.12, 0.18, 0]],
];
const DWELL = [70, 55, 55, 28, 28, 60, 40, 22, 5];                        // seconds people stay, roughly
const FACE = [0, 0, 0, 1, 1, 2, 3, 3, 3];
const PACK = [1.9, 1.6, 1.6, 1.1, 1.1, 1.0, 0.55, 0.45, 1];                 // how tightly the first arrivals are seated, people per m2
const tides = (t) => { let k = 0; while (k < TIDES.length - 2 && t >= TIDES[k + 1][0]) k++; const a = TIDES[k], b = TIDES[k + 1], u = clamp((t - a[0]) / (b[0] - a[0]), 0, 1); return a[1].map((v, i) => lerp(v, b[1][i], u)); };
const presentAt = (t) => (t < T_HOME ? 0.8 + 0.2 * ss(0, 0.3, t) : 1 - 0.5 * ss(T_HOME, 1, t));

// the Tidewyrm's road through the square
const ROAD = new THREE.CatmullRomCurve3([[-104, -178], [-70, -150], [-86, -112], [-48, -92], [-60, -58], [-24, -30], [14, -62], [46, -26], [22, 8], [44, 40]].map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
const ROAD_LEN = ROAD.getLength();

async function boot() {
  const adapter = !params.has('nogpu') && navigator.gpu ? await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }).catch(() => null) : null;
  if (!adapter) { fail('Festival simulates and animates its whole crowd in WebGPU compute and vertex shaders, and this browser has no WebGPU. It works in current Chrome, Edge and Safari; in Firefox it may need to be switched on.'); return; }
  const canvas = $('scene');
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: false, powerPreference: 'high-performance', requiredLimits: { maxStorageBuffersPerShaderStage: Math.min(adapter.limits.maxStorageBuffersPerShaderStage, 10) } });
  let quality = params.get('q') in QUALITY ? params.get('q') : 'high';
  await renderer.init();
  if (!renderer.backend.isWebGPUBackend) { fail('WebGPU could not be started on this device, and the crowd cannot be simulated without it.'); return; }

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.15, 4000);
  const plan = planTown();
  const sim = createSim(plan, renderer);
  env.lit = sim.litTex; env.flux = sim.fluxTex;
  const world = createWorld(plan, sim, scene);
  const crowd = createCrowd(sim, scene);
  const fields = createFieldView(sim, scene);
  const audio = createAudio();
  const u = sim.u;

  // ---------------------------------------------------------------------------------------- post
  const pipeline = new THREE.RenderPipeline(renderer);
  pipeline.outputColorTransform = false;
  const scenePass = pass(scene, camera);
  const sceneColor = scenePass.getTextureNode('output'), viewZ = scenePass.getViewZNode();
  const P = { exposure: uniform(1.15), focus: uniform(6), range: uniform(16), bokeh: uniform(2.6), bloom: uniform(1), time: uniform(0) };
  const finish = (src) => {
    const b = bloom(src, 0.4, 0.7, 1.0);
    return Fn(() => {
      const hdr = src.rgb.add(b.rgb.mul(P.bloom)).mul(P.exposure);
      const uvc = screenUV.sub(0.5);
      const vig = fall(0.95, 0.25, length(uvc.mul(vec2(1.0, 0.82)))).mul(0.55).add(0.45);
      const ldr = sRGBTransferOETF(acesFilmicToneMapping(hdr.mul(vig), float(1)).rgb.clamp(0, 1));
      const n = interleavedGradientNoise(screenCoordinate.add(P.time.mul(60).mod(64))).sub(0.5).div(160);
      return vec4(ldr.add(n), 1);
    })();
  };
  const outPlain = finish(sceneColor);
  let outDof = null, dofOn = false;
  function setDof(on) {
    on = on && QUALITY[quality].dof;
    if (on === dofOn && pipeline.outputNode === (on ? outDof : outPlain)) return;
    dofOn = on;
    if (on && !outDof) outDof = finish(dof(sceneColor, viewZ, P.focus, P.range, P.bokeh));
    pipeline.outputNode = on ? outDof : outPlain; pipeline.needsUpdate = true;
  }
  setDof(false);

  function resize() {
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, QUALITY[quality].ratio, 2));
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize); resize();

  // ---------------------------------------------------------------------------------------- state
  let mode = 'intro';                                    // intro | walk | fly
  let evening = clamp(Number(params.get('t')) || 0.11, 0, 0.999), scrubbing = false, wrapping = false;
  let simTime = 0, frames = 0, lastT = performance.now(), fps = 60, activeN = clamp(Math.round(Number(params.get('n')) || 100000), 1000, NMAX);
  let cheer = 0, bellSwing = -1, bellRings = 0, lastPhase = '', released = false, oohed = false;
  const applause = [0, 0, 0];
  const st = { agents: 0, meanDensity: 0, maxDensity: 0, overlaps: 0, aloft: 0, moving: 0, here: 0, hereSpeed: 0, lod: [0, 0, 0] };
  const keys = new Set();
  const player = { x: 10, z: 30, heading: Math.PI, speed: 0, phase: 0, clip: CLIP.idle, stepAcc: 0 };
  const cam = { yaw: 0, pitch: 0.2, dist: 5.2, pos: new THREE.Vector3(-40, 48, 128), fyaw: 0, fpitch: -0.3, vel: new THREE.Vector3(), tour: 0, idle: 0 };
  const orbit = { on: false, az: 0, el: 0.5, dist: 100, target: new THREE.Vector3() };
  const shells = [], flash = new THREE.Vector3();
  let nextShell = 0, shellIdx = 0;
  u.activeN.value = activeN;
  u.centres.array.forEach((v, f) => {
    const c = [[STAGE.x, STAGE.z], [DRUMS.x, DRUMS.z], [FIRE.x, FIRE.z]][f] || [0, 0];
    v.set(c[0], c[1], FACE[f], DWELL[f]);
  });

  // ---------------------------------------------------------------------------------------- seating the crowd
  // Cells of each destination's field in order of distance, so the first to arrive get the front.
  const order = [];
  for (let f = 0; f < NF; f++) {
    const o = f * G * G, cells = [];
    for (let k = 0; k < G * G; k++) if (plan.cw[k] && plan.phi[o + k] < 9000) cells.push(k);
    cells.sort((a, b) => plan.phi[o + a] - plan.phi[o + b]); order.push(Int32Array.from(cells));
  }
  const allCells = order[F.wander];
  const walkable = (x, z) => { const i = Math.floor(x + HALF), j = Math.floor(z + HALF); return i > 1 && j > 1 && i < H - 2 && j < H - 2 && plan.sdf[j * H + i] > 0.35; };
  function seat(t) {
    const posA = sim.pos.value.array, velA = sim.vel.value.array, glA = sim.gl.value.array, sd = sim.seed.value.array;
    const W = tides(t), cum = []; W.reduce((a, w, i) => (cum[i] = a + w), 0);
    const present = presentAt(t), holding = t > T_BELL && t < T_HOLD1, counter = new Float64Array(NF);
    let lead = null;
    for (let i = 0; i < NMAX; i++) {
      const o = i * 4;
      posA[o] = 0; posA[o + 1] = -50; posA[o + 2] = 900; posA[o + 3] = Math.random() * 6.28;
      velA[o] = velA[o + 1] = 0; velA[o + 2] = Math.random(); velA[o + 3] = 0;
      glA[o] = F.wander; glA[o + 1] = 0; glA[o + 2] = 1; glA[o + 3] = 2;
      if (i < SCRIPTED || i >= activeN || sd[o] >= present) continue;
      const member = sd[o + 3];
      if (member === 0 || !lead) {
        lead = null;
        const r = Math.random() * cum[NF - 1]; let g = 0; while (g < NF - 1 && r > cum[g]) g++;
        const stay = holding || Math.random() < 0.7;
        let x = 0, z = 0, ok = false;
        for (let tries = 0; tries < 12 && !ok; tries++) {
          let cell;
          if (stay) { const list = order[g], rank = (counter[g] + tries * 3) / (PACK[g] * CELL * CELL) * (0.75 + Math.random() * 0.5); cell = list[Math.min(list.length - 1, Math.floor(rank))]; }
          else cell = allCells[Math.floor(Math.random() * allCells.length)];
          x = (cell % G) * CELL - HALF + Math.random() * CELL; z = Math.floor(cell / G) * CELL - HALF + Math.random() * CELL;
          ok = walkable(x, z);
        }
        if (!ok) continue;
        if (stay) counter[g]++;
        lead = { x, z, g, stay, h: Math.random() * 6.28, timer: stay ? Math.random() * DWELL[g] * 1.4 : 60 + Math.random() * 140 };
        posA[o] = x; posA[o + 2] = z;
      } else {
        let x = lead.x, z = lead.z;
        for (let tries = 0; tries < 6; tries++) { x = lead.x + (Math.random() - 0.5) * 1.6; z = lead.z + (Math.random() - 0.5) * 1.6; if (walkable(x, z)) break; }
        if (!walkable(x, z)) { x = lead.x; z = lead.z; }
        posA[o] = x; posA[o + 2] = z; if (lead.stay) counter[lead.g]++;
      }
      posA[o + 1] = bridgeY(posA[o], posA[o + 2]); posA[o + 3] = lead.h;
      glA[o] = lead.g; glA[o + 1] = lead.timer; glA[o + 3] = lead.stay ? 1 : 0;
      if (i + 1 < NMAX && sd[o + 7] === 0) lead = null;
    }
    sim.pos.value.needsUpdate = true; sim.vel.value.needsUpdate = true; sim.gl.value.needsUpdate = true;
  }

  // ---------------------------------------------------------------------------------------- the hour
  function hour(dt) {
    const t = evening;
    const W = tides(t); let acc = 0; const total = W.reduce((a, b) => a + b, 0);
    for (let f = 0; f < NF; f++) { acc += W[f] / total; u.weights.array[f] = acc; }
    u.present.value = presentAt(t);
    u.hold.value = t > T_BELL && t < T_HOLD1 ? 1 : 0;
    u.raiseT.value = t >= T_BELL ? (t - T_BELL) * EVENING : -1;
    u.releaseT.value = t >= T_RELEASE ? (t - T_RELEASE) * EVENING : -1;
    const dusk = 1 - ss(0, 0.2, t);
    env.dusk.value = dusk;
    env.ambSky.value.setRGB(lerp(0.016, 0.11, dusk), lerp(0.023, 0.12, dusk), lerp(0.052, 0.19, dusk));
    env.ambGnd.value.setRGB(lerp(0.008, 0.05, dusk), lerp(0.007, 0.04, dusk), lerp(0.01, 0.05, dusk));
    env.fogCol.value.setRGB(lerp(0.02, 0.13, dusk), lerp(0.018, 0.09, dusk), lerp(0.032, 0.12, dusk));
    // a hundred thousand lanterns overhead are a sky of their own: warm light from above until they thin out
    const glow = ss(T_RELEASE + 0.004, T_RELEASE + 0.05, t) * (1 - ss(0.9, 0.995, t));
    env.ambSky.value.r += 0.11 * glow; env.ambSky.value.g += 0.075 * glow; env.ambSky.value.b += 0.04 * glow;
    env.ambGnd.value.r += 0.02 * glow; env.ambGnd.value.g += 0.013 * glow; env.ambGnd.value.b += 0.008 * glow;
    env.fogCol.value.r += 0.035 * glow; env.fogCol.value.g += 0.022 * glow; env.fogCol.value.b += 0.01 * glow;
    // going home there are no lanterns left in anybody's hand: the moon does a little more of the work
    const late = ss(0.82, 0.9, t);
    env.ambSky.value.r += 0.04 * late; env.ambSky.value.g += 0.05 * late; env.ambSky.value.b += 0.085 * late;
    env.ambGnd.value.r += 0.012 * late; env.ambGnd.value.g += 0.014 * late; env.ambGnd.value.b += 0.02 * late;
    // the town turns its lamps down for the release
    const dim = ss(T_BELL, T_RELEASE - 0.01, t) * (1 - ss(0.7, 0.8, t));
    u.lampGain.value = lerp(0.4, 1, ss(0, 0.13, t)) * (1 - 0.62 * dim);
    const showOn = ss(0.1, 0.16, t) * (1 - ss(T_BELL - 0.02, T_BELL, t));
    const beatT = (simTime * 2) % 1;
    u.stageGain.value = showOn * (0.85 + 0.25 * Math.exp(-beatT * 5)) + 0.12;
    const hue = simTime * 0.05; u.stageTint.value.set(1 + 0.25 * Math.sin(hue * 6.28), 1 + 0.2 * Math.sin(hue * 6.28 + 2.1), 1 + 0.25 * Math.sin(hue * 6.28 + 4.2));
    u.lanternGain.value = 0.6;

    // applause comes and goes at each show; cheering after the release and with every shell
    for (let k = 0; k < 3; k++) { const wave = Math.sin(simTime * (0.21 + k * 0.05) + k * 2.1); applause[k] = showOn * ss(0.55, 0.95, wave) * 0.8; u.applause.array[k] = applause[k]; }
    cheer = Math.max(0, cheer - dt * 0.22);
    u.cheer.value = cheer;

    // the bell: three strokes, then the release
    if (t >= T_BELL && t < T_RELEASE) { const k = Math.floor((t - T_BELL) * EVENING / 3.4); if (k >= bellRings && k < 3) { bellRings = k + 1; strike(); } }
    else if (t < T_BELL) bellRings = 0;
    if (t >= T_RELEASE && !released) { released = true; if (!oohed) { oohed = true; audio.ooh(1); audio.cheer(1, 4.2); } cheer = 0; }
    if (t < T_RELEASE) { released = false; oohed = false; }
    if (released && t < T_RELEASE + 0.06) cheer = Math.max(cheer, ss(T_RELEASE + 0.022, T_RELEASE + 0.04, t) * 0.75);

    // fireworks
    if (t > T_FW0 && t < T_FW1) { nextShell -= dt; if (nextShell <= 0) { launch(); nextShell = 0.25 + Math.random() * Math.random() * 2.2; } }
    flash.multiplyScalar(Math.exp(-dt * 2.4));
    for (const s of shells) if (!s.burst && simTime >= s.t0 + 1.3) {
      s.burst = true; flash.add(new THREE.Vector3(s.col[0], s.col[1], s.col[2]).multiplyScalar(0.16)); env.flashPos.value.set(s.x, s.y, s.z);
      audio.firework(camera.position.distanceTo(new THREE.Vector3(s.x, s.y, s.z)), 1); cheer = Math.min(0.6, cheer + 0.16);
    }
    env.flash.value.copy(flash);
    world.u.fwTime.value = simTime;

    // the bell's swing and glow
    if (bellSwing >= 0) { bellSwing += dt; world.bell.rotation.x = 0.22 * Math.sin(bellSwing * 2.2) * Math.exp(-bellSwing * 0.35); world.u.bellGlow.value = Math.exp(-bellSwing * 0.9); if (bellSwing > 14) bellSwing = -1; }
    else world.u.bellGlow.value = 0;

    const name = PHASES.reduce((a, p) => (t >= p[0] ? p[1] : a), PHASES[0][1]);
    if (name !== lastPhase) { lastPhase = name; $('phase').textContent = name; if (mode !== 'intro') toast(name, t >= T_RELEASE && t < T_FW0 ? 'a hundred thousand lights' : ''); }
    const mins = Math.floor(t * EVENING / 60), secs = Math.floor(t * EVENING % 60);
    $('clock').textContent = mins + ':' + String(secs).padStart(2, '0') + ' / ' + Math.floor(EVENING / 60) + ':' + String(EVENING % 60).padStart(2, '0');
    return { showOn };
  }
  function strike() { audio.bell(1); bellSwing = 0; cheer = Math.max(cheer, 0.12); }
  const FW_COLS = [[1.0, 0.45, 0.2], [1.0, 0.8, 0.4], [0.35, 1.0, 0.75], [1.0, 0.3, 0.55], [0.55, 0.6, 1.0], [1.0, 0.95, 0.85], [0.8, 0.4, 1.0]];
  function launch(x, y, z) {
    const s = { x: x ?? (Math.random() - 0.5) * 420, y: y ?? 80 + Math.random() * 70, z: z ?? riverZ(0) + (Math.random() - 0.5) * 60, t0: simTime, col: FW_COLS[Math.floor(Math.random() * FW_COLS.length)], type: Math.floor(Math.random() * 4), burst: false };
    const k = shellIdx++ % SHELLS;
    world.u.shell.array[k].set(s.x, s.y, s.z, s.t0); world.u.shellCol.array[k].set(s.col[0], s.col[1], s.col[2], s.type);
    shells.push(s); if (shells.length > SHELLS) shells.shift();
  }

  // ---------------------------------------------------------------------------------------- the scripted few
  const scr = u.scr.array, setS = (i, x, y, z, h, clip, rate, on) => { scr[i * 2].set(x, y, z, h); scr[i * 2 + 1].set(clip, rate, on ? 1 : 0, 0); };
  const v3 = new THREE.Vector3(), v3b = new THREE.Vector3();
  function script(dt, showOn) {
    const t = evening, T = simTime;
    // you
    setS(0, player.x, bridgeY(player.x, player.z), player.z, player.heading, player.clip, player.clip === CLIP.idle || player.clip === CLIP.raise || player.clip === CLIP.release ? 0.2 : player.speed / (CLIPS[player.clip][2] || 1), true);
    u.player.value.set(player.x, 0, player.z);
    let e = 0, r = 0;
    const emit = (x, z, rad, power, col) => { if (e < NEMIT) { u.emit.array[e].set(x, z, rad, power); u.emitCol.array[e].set(col[0], col[1], col[2], 0); e++; } };
    const rep = (x, z, rad, power) => { if (r < NREP) u.rep.array[r++].set(x, z, rad, power); };
    rep(player.x, player.z, 1.15, 0.5);
    // fire-spinners circle inside their ring
    const fireOn = ss(0.19, 0.22, t) * (1 - ss(0.545, 0.56, t));
    for (let k = 0; k < 6; k++) {
      const a = k / 6 * Math.PI * 2 + T * 0.11 * (k % 2 ? 1 : -1), rad = 3.2 + 2.2 * (k % 2), x = FIRE.x + Math.cos(a) * rad, z = FIRE.z + Math.sin(a) * rad;
      setS(1 + k, x, 0, z, Math.atan2(x - FIRE.x, z - FIRE.z) + Math.sin(T * 0.4 + k) * 0.6, fireOn > 0.5 ? CLIP.spin : CLIP.idle, fireOn > 0.5 ? 0.5 : 0.17, t > 0.15 && t < 0.6);
      if (fireOn > 0.01) emit(x, z, 3.2, fireOn * (1.3 + 0.5 * Math.sin(T * 9 + k * 2)), [1.0, 0.42, 0.1]);
    }
    world.u.spinOn.value = fireOn;
    // drummers
    const drumOn = ss(0.09, 0.11, t) * (1 - ss(T_BELL - 0.012, T_BELL, t));
    for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2, x = DRUMS.x + Math.cos(a) * 5.45, z = DRUMS.z + Math.sin(a) * 5.45; setS(7 + k, x, 0.25, z, Math.atan2(DRUMS.x - x, DRUMS.z - z), drumOn > 0.5 ? CLIP.drum : CLIP.idle, drumOn > 0.5 ? 1 : 0.17, t > 0.06 && t < 0.63); }
    // the Tidewyrm and its carriers
    const wOn = t > 0.235 && t < 0.6, N = world.wyrmSegments, SP = 2.25, speed = 1.55;
    const head = 30 + (t - 0.235) * EVENING * speed, wy = world.u.wyrm.array;
    let carrier = 15;
    for (let k = 0; k < N; k++) {
      const s = head - k * SP, inside = wOn && s > 2 && s < ROAD_LEN - 2;
      if (!inside) { wy[k * 2].set(0, -500, 0, 0); wy[k * 2 + 1].set(0, 0, 1, 0); if (k % 2 === 1 && carrier < 28) setS(carrier++, 0, -50, 900, 0, CLIP.pole, 0, false); continue; }
      ROAD.getPointAt(s / ROAD_LEN, v3); ROAD.getTangentAt(s / ROAD_LEN, v3b);
      const yaw = Math.atan2(v3b.x, v3b.z), wave = Math.sin(T * 2.1 - k * 0.62), y = 4.0 + 0.55 * wave + (k === 0 ? 0.5 : 0);
      const sc = k === 0 ? 1.55 : k >= N - 3 ? 0.95 - (k - (N - 3)) * 0.2 : 1.12 - 0.012 * k + 0.12 * Math.sin(k * 0.9);
      const side = Math.sin(T * 1.3 - k * 0.5) * 0.45;
      const px = v3.x + v3b.z * side, pz = v3.z - v3b.x * side;
      wy[k * 2].set(px, y, pz, yaw + Math.cos(T * 1.3 - k * 0.5) * 0.14); wy[k * 2 + 1].set(sc, -Math.cos(T * 2.1 - k * 0.62) * 0.16, (y - 2.08) / 1.95, 1);
      if (k % 2 === 1 && carrier < 28) setS(carrier++, px, 0, pz, yaw, CLIP.pole, speed / 1.1, true);
      if (k % 3 === 0) rep(px + v3b.x * (k === 0 ? 3 : 0), pz + v3b.z * (k === 0 ? 3 : 0), k === 0 ? 4.6 : 3.4, 1);
      if (k % 4 === 1) { const al = k / (N - 1); emit(px, pz, 4.5, 2.0, al < 0.4 ? [0.25, 1.0, 0.8] : al < 0.75 ? [1.0, 0.7, 0.25] : [1.0, 0.3, 0.32]); }
    }
    while (carrier < 28) setS(carrier++, 0, -50, 900, 0, CLIP.pole, 0, false);
    // dancers on the main stage: two lines that cross
    for (let k = 0; k < 12; k++) {
      const row = k % 2, c = Math.floor(k / 2) - 2.5, x = STAGE.x + c * 4.2 + Math.sin(T * 0.25 + row * Math.PI) * 3.2, z = STAGE.z + 1.5 + row * 3.2;
      setS(28 + k, x, STAGE.h, z, Math.sin(T * 0.5 + k) * 0.35, showOn > 0.5 ? CLIP.dance : CLIP.wave, showOn > 0.5 ? 0.5 : 0.4, t > 0.1 && t < 0.62);
    }
    for (let k = 40; k < SCRIPTED; k++) setS(k, 0, -50, 900, 0, 0, 0, false);
    // the drum circle's fire and the bell throw light too
    emit(DRUMS.x, DRUMS.z, 6, drumOn * (0.7 + 0.9 * Math.exp(-((T * 2) % 1) * 6)), [1.0, 0.5, 0.15]);
    emit(BELL.x, BELL.z, 14, world.u.bellGlow.value * 1.5, [1.0, 0.75, 0.4]);
    emit(player.x, player.z, 2.2, mode === 'walk' ? 0.55 : 0, [1.0, 0.7, 0.35]);
    while (e < NEMIT) u.emit.array[e++].set(0, 0, 1, 0);
    while (r < NREP) u.rep.array[r++].set(0, 0, 1, 0);
    return { drumOn, fireOn };
  }

  // ---------------------------------------------------------------------------------------- you and the camera
  const sdfAt = (x, z) => { const i = clamp(Math.floor(x + HALF), 1, H - 2), j = clamp(Math.floor(z + HALF), 1, H - 2); return plan.sdf[j * H + i]; };
  function movePlayer(dt) {
    let mx = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) + touch.x;
    let mz = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) + touch.y;
    const run = keys.has('ShiftLeft') || keys.has('ShiftRight');
    const len = Math.hypot(mx, mz);
    let target = 0;
    if (len > 0.05 && u.hold.value < 0.5 || len > 0.05 && evening > T_RELEASE + 0.03) {
      mx /= Math.max(1, len); mz /= Math.max(1, len);
      const fx = -Math.sin(cam.yaw), fz = -Math.cos(cam.yaw);                    // camera looks along -dir
      const dx = fx * mz - fz * mx, dz = fz * mz + fx * mx;
      const want = Math.atan2(dx, dz);
      let d = want - player.heading; d -= Math.round(d / 6.2832) * 6.2832; player.heading += d * Math.min(1, dt * 9);
      // a crowd slows you like anybody else
      target = (run ? 2.5 : 1.45) * Math.min(1, len) * (1 - 0.6 * ss(1.5, 4.5, st.here));
    }
    player.speed += (target - player.speed) * Math.min(1, dt * 6);
    const nx = player.x + Math.sin(player.heading) * player.speed * dt, nz = player.z + Math.cos(player.heading) * player.speed * dt;
    if (sdfAt(nx, nz) > 0.4) { player.x = nx; player.z = nz; } else if (sdfAt(nx, player.z) > 0.4) player.x = nx; else if (sdfAt(player.x, nz) > 0.4) player.z = nz;
    const raising = u.raiseT.value > 1.5 && u.releaseT.value < 0.5, letGo = u.releaseT.value >= 0.5 && u.releaseT.value < 7.5;
    player.clip = player.speed > 0.2 ? (player.speed > 1.9 ? CLIP.brisk : CLIP.carry) : raising ? CLIP.raise : letGo ? CLIP.release : CLIP.idle;
    if (player.speed > 0.2) { player.stepAcc += player.speed * dt / 0.6; if (player.stepAcc > 1) { player.stepAcc -= 1; if (mode === 'walk') audio.step(); } }
  }
  const aim = (px, py, pz, tx, ty, tz) => { const dx = tx - px, dy = ty - py, dz = tz - pz; return [px, py, pz, Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz))]; };
  const CAMS = {
    crane: aim(-40, 48, 128, 10, 0, -40), stage: aim(24, 8, -120, 0, 4, -176), top: aim(0, 300, -30, 0, 0, -40), bridge: aim(30, 10, 50, 0, 2, 98), river: aim(-80, 3, 100, 40, 12, 96),
    drums: aim(-108, 6, -32, -125, 1.5, -55), fire: aim(100, 3.6, -52, 120, 1.8, -70), square: aim(-70, 24, 0, 0, 2, -60), release: aim(40, 5, 30, 10, 30, 130), wyrm: aim(-20, 7, -40, -50, 3, -70),
  };
  const TOUR = [CAMS.crane, CAMS.square, aim(60, 20, -90, -10, 2, -175), aim(-170, 34, 50, -40, 0, 90), aim(120, 60, 200, 0, 0, 60)];
  function moveCamera(dt, real) {
    if (orbit.on) {
      const ce = Math.cos(orbit.el);
      camera.position.set(orbit.target.x + Math.sin(orbit.az) * ce * orbit.dist, orbit.target.y + Math.sin(orbit.el) * orbit.dist, orbit.target.z + Math.cos(orbit.az) * ce * orbit.dist);
      camera.lookAt(orbit.target);
    } else if (mode === 'walk') {
      const ty = bridgeY(player.x, player.z) + 1.55, cp = Math.cos(cam.pitch);
      v3.set(player.x + Math.sin(cam.yaw) * cp * cam.dist, ty + Math.sin(cam.pitch) * cam.dist + 0.25, player.z + Math.cos(cam.yaw) * cp * cam.dist);
      v3.y = Math.max(v3.y, bridgeY(v3.x, v3.z) + 0.5);
      camera.position.lerp(v3, 1 - Math.exp(-real * 12));
      camera.lookAt(player.x, ty + 0.1, player.z);
      P.focus.value = camera.position.distanceTo(v3b.set(player.x, ty, player.z)) + 0.5; P.range.value = 9 + P.focus.value * 1.4;
    } else {
      // free flight; left alone at the title it drifts from one view of the town to the next
      if (mode === 'intro') {
        cam.tour += real / 16; const k = Math.floor(cam.tour) % TOUR.length, a = TOUR[k], b = TOUR[(k + 1) % TOUR.length], f = ss(0.72, 1, cam.tour % 1), drift = (cam.tour % 1) * 16;
        cam.pos.set(lerp(a[0], b[0], f) + Math.cos(a[3]) * drift * 0.6 * (1 - f), lerp(a[1], b[1], f), lerp(a[2], b[2], f) - Math.sin(a[3]) * drift * 0.6 * (1 - f));
        let dy = b[3] - a[3]; dy -= Math.round(dy / 6.2832) * 6.2832; cam.fyaw = a[3] + dy * f; cam.fpitch = lerp(a[4], b[4], f);
      } else {
        const sp = (keys.has('ShiftLeft') || keys.has('ShiftRight') ? 70 : 24) * (0.4 + cam.pos.y / 60);
        const fx = -Math.sin(cam.fyaw) * Math.cos(cam.fpitch), fy = Math.sin(cam.fpitch), fz = -Math.cos(cam.fyaw) * Math.cos(cam.fpitch);
        const mz = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) + touch.y, mx = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) + touch.x;
        const my = (keys.has('KeyE') || keys.has('Space') ? 1 : 0) - (keys.has('KeyQ') ? 1 : 0);
        v3.set(fx * mz + Math.cos(cam.fyaw) * mx, fy * mz + my, fz * mz - Math.sin(cam.fyaw) * mx).multiplyScalar(sp);
        cam.vel.lerp(v3, 1 - Math.exp(-real * 4)); cam.pos.addScaledVector(cam.vel, real);
        cam.pos.y = clamp(cam.pos.y, 1.2, 320); cam.pos.x = clamp(cam.pos.x, -420, 420); cam.pos.z = clamp(cam.pos.z, -420, 420);
      }
      camera.position.copy(cam.pos);
      camera.rotation.set(cam.fpitch, cam.fyaw, 0, 'YXZ');
    }
    camera.updateMatrixWorld();
  }

  // ---------------------------------------------------------------------------------------- interface
  const hints = {
    walk: '<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> walk &middot; <kbd>Shift</kbd> hurry &middot; drag to look round &middot; scroll closer &middot; <kbd>B</kbd> ring the bell &middot; <kbd>F</kbd> fly &middot; <kbd>G</kbd> fields &middot; <kbd>M</kbd> sound &middot; <kbd>H</kbd> hide',
    fly: '<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> fly &middot; <kbd>Q</kbd><kbd>E</kbd> down and up &middot; <kbd>Shift</kbd> fast &middot; drag to look &middot; <kbd>B</kbd> ring the bell &middot; <kbd>F</kbd> walk &middot; <kbd>G</kbd> fields &middot; <kbd>M</kbd> sound &middot; <kbd>H</kbd> hide',
  };
  function setMode(m) {
    if (m === 'fly' && mode === 'walk') { cam.pos.copy(camera.position); cam.pos.y += 6; cam.fyaw = cam.yaw; cam.fpitch = -cam.pitch - 0.1; cam.vel.set(0, 0, 0); }
    mode = m; orbit.on = false;
    document.body.classList.remove('intro');
    $('fly').setAttribute('aria-pressed', m === 'fly'); $('hint').innerHTML = hints[m] || '';
    setDof(m === 'walk');
  }
  let toastT = 0;
  const toast = (big, small) => { const t = $('toast'); t.firstElementChild.textContent = big; t.lastElementChild.textContent = small || ''; t.classList.add('on'); toastT = 3.4; };
  function ringBell() {
    audio.start();
    if (evening < T_BELL || evening > T_HOME) { evening = T_BELL - 0.0005; bellRings = 0; } else strike();
  }
  const LEGEND = ['', 'density and the crowd\'s mean velocity', ...['the main stage', 'the drum circle', 'the fire-spinners', 'the west market', 'the quay market', 'the riverbank', 'the far bank', 'the open square', 'the way home'].map((n) => 'density and the way to <b>' + n + '</b>')];
  let fieldMode = 0;
  function setFields(m) { fieldMode = ((m % (NF + 2)) + NF + 2) % (NF + 2); fields.set(fieldMode); $('fields').setAttribute('aria-pressed', fieldMode > 0); const L = $('legend'); L.style.display = fieldMode ? 'block' : 'none'; L.innerHTML = fieldMode ? '<span class="caps">Fields</span><br>' + LEGEND[fieldMode] + '<br>indigo 0 &rarr; teal 1 &rarr; gold 2.5 &rarr; red 3.5 &rarr; white 5 people / m&sup2; &middot; <b>G</b> next' : ''; }
  function setCount(n) { activeN = clamp(Math.round(n), 1000, NMAX); u.activeN.value = activeN; crowd.setCount(activeN); $('n').value = [...$('n').options].some((o) => Number(o.value) === activeN) ? String(activeN) : $('n').value; seat(evening); return settleNow(40); }
  $('walk').onclick = () => { audio.start(); title.classList.add('gone'); setMode('walk'); };
  $('watch').onclick = () => { audio.start(); title.classList.add('gone'); cam.pos.set(CAMS.crane[0], CAMS.crane[1], CAMS.crane[2]); cam.fyaw = CAMS.crane[3]; cam.fpitch = CAMS.crane[4]; setMode('fly'); };
  $('fly').onclick = () => { audio.start(); setMode(mode === 'fly' ? 'walk' : 'fly'); };
  $('bell').onclick = ringBell;
  $('fields').onclick = () => setFields(fieldMode + 1);
  $('mute').onclick = () => { audio.start(); audio.setMuted(!audio.muted); $('mute').textContent = audio.muted ? 'Muted' : 'Sound'; };
  $('n').value = String(activeN); $('n').onchange = (e) => { setCount(Number(e.target.value)); e.target.blur(); };
  $('quality').value = quality; $('quality').onchange = (e) => { quality = e.target.value; resize(); setDof(mode === 'walk'); u.d0.value = QUALITY[quality].d0; u.d1.value = QUALITY[quality].d1; e.target.blur(); };
  const slider = $('time');
  slider.addEventListener('input', () => { evening = Number(slider.value); scrubbing = true; });
  slider.addEventListener('change', () => { scrubbing = false; slider.blur(); jump(Number(slider.value)); });
  addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (mode === 'intro') { if (e.code === 'Enter') $('walk').click(); return; }
    keys.add(e.code);
    if (e.code === 'KeyF') $('fly').click();
    if (e.code === 'KeyB') ringBell();
    if (e.code === 'KeyG') setFields(fieldMode + (e.shiftKey ? -1 : 1));
    if (e.code === 'KeyM') $('mute').click();
    if (e.code === 'KeyH') document.body.classList.toggle('quiet');
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());
  // pointers: one finger or the mouse looks round; on a touch screen the left third is a walking stick
  const touch = { x: 0, y: 0, id: null, x0: 0, y0: 0 }, ptrs = new Map();
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    audio.start(); canvas.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (e.pointerType === 'touch' && e.clientX < innerWidth * 0.36 && touch.id === null) { touch.id = e.pointerId; touch.x0 = e.clientX; touch.y0 = e.clientY; }
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = ptrs.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    if (touch.id === e.pointerId) { touch.x = clamp((e.clientX - touch.x0) / 60, -1, 1); touch.y = clamp(-(e.clientY - touch.y0) / 60, -1, 1); return; }
    orbit.on = false;
    if (mode === 'walk') { cam.yaw -= dx * 0.005; cam.pitch = clamp(cam.pitch + dy * 0.004, -0.12, 1.25); }
    else if (mode === 'fly') { cam.fyaw -= dx * 0.0035; cam.fpitch = clamp(cam.fpitch - dy * 0.0035, -1.5, 1.2); }
  });
  const up = (e) => { ptrs.delete(e.pointerId); if (touch.id === e.pointerId) { touch.id = null; touch.x = touch.y = 0; } };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); if (mode === 'walk') cam.dist = clamp(cam.dist * Math.exp(e.deltaY * 0.0012), 2.4, 16); else if (mode === 'fly') { const k = -e.deltaY * 0.04; cam.pos.x += -Math.sin(cam.fyaw) * Math.cos(cam.fpitch) * k; cam.pos.y += Math.sin(cam.fpitch) * k; cam.pos.z += -Math.cos(cam.fyaw) * Math.cos(cam.fpitch) * k; } }, { passive: false });

  // ---------------------------------------------------------------------------------------- readback
  let reading = false;
  async function readStats() {
    if (reading) return; reading = true;
    try {
      u.probe.value.copy(mode === 'walk' ? v3.set(player.x, 0, player.z) : camera.position);
      renderer.compute(sim.statsReset); renderer.compute(sim.statsPass);
      const s = new Uint32Array(await renderer.getArrayBufferAsync(sim.stats.value));
      const l = new Uint32Array(await renderer.getArrayBufferAsync(sim.lodOut.value));
      st.agents = s[0]; st.meanDensity = s[0] ? s[1] / s[0] / 1000 : 0; st.maxDensity = s[2] / 1000; st.overlaps = s[3] / 2; st.aloft = s[4]; st.moving = s[5]; st.here = s[6] / 1000; st.hereSpeed = s[7] / 1000;
      st.lod = [l[0], l[1], l[2]];
      // keep the two detailed bands inside their budgets
      const q = QUALITY[quality], want0 = CAP0 * 0.7, want1 = CAP1 * (quality === 'low' ? 0.3 : quality === 'high' ? 0.5 : 0.8);
      if (l[0] > want0) u.d0.value *= 0.94; else if (l[0] < want0 * 0.7 && u.d0.value < q.d0) u.d0.value = Math.min(q.d0, u.d0.value * 1.04);
      if (l[1] > want1) u.d1.value *= 0.94; else if (l[1] < want1 * 0.7 && u.d1.value < q.d1) u.d1.value = Math.min(q.d1, u.d1.value * 1.04);
      u.d1.value = Math.max(u.d1.value, u.d0.value * 1.3);
    } catch (e) { /* a lost readback is not worth stopping for */ }
    reading = false;
  }

  // ---------------------------------------------------------------------------------------- one frame
  const vp = new THREE.Matrix4();
  function step(dt, real) {
    simTime += dt;
    if (!scrubbing && !wrapping && mode !== 'intro') evening += real / EVENING;
    if (evening >= 0.9999 && !wrapping) { wrapping = true; $('night').classList.add('on'); setTimeout(async () => { await jump(0); setTimeout(() => { $('night').classList.remove('on'); wrapping = false; }, 300); }, 1500); }
    evening = Math.min(evening, 0.9999);
    if (!scrubbing) slider.value = evening;
    const { showOn } = hour(dt);
    if (mode === 'walk') movePlayer(dt); else { player.speed = 0; player.clip = CLIP.idle; }
    const sc = script(dt, showOn);
    moveCamera(dt, real);
    u.dt.value = dt; u.time.value = simTime; env.time.value = simTime; P.time.value = simTime;
    camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    u.viewProj.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); u.cam.value.copy(camera.position);
    world.u.camRight.value.setFromMatrixColumn(camera.matrixWorld, 0); world.u.camUp.value.setFromMatrixColumn(camera.matrixWorld, 1);
    world.u.px.value = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / (innerHeight * renderer.getPixelRatio());
    void vp;
    audio.update(real, { density: st.here, moving: st.hereSpeed * Math.min(2, st.here), height: camera.position.y, drums: sc.drumOn, hush: u.hold.value > 0.5 && evening < T_RELEASE }, { px: camera.position.x, py: camera.position.y, pz: camera.position.z, fx: -camera.matrixWorld.elements[8], fy: -camera.matrixWorld.elements[9], fz: -camera.matrixWorld.elements[10] });
    if (toastT > 0 && (toastT -= real) <= 0) $('toast').classList.remove('on');
  }
  function frame(_, __, forced) {
    const now = performance.now(), real = forced || Math.min(0.25, (now - lastT) / 1000); lastT = now;
    const dt = Math.min(real, 1 / 30);
    fps += (1 / Math.max(real, 1e-4) - fps) * 0.05;
    step(dt, real);
    renderer.compute(sim.frame);
    renderer.compute(sim.lod);
    pipeline.render();
    if (++frames % 20 === 0) {
      readStats();
      $('fps').textContent = Math.round(fps); $('count').textContent = st.agents.toLocaleString('en-US');
      $('dens').textContent = st.here.toFixed(1) + ' / m²'; $('aloft').textContent = st.aloft.toLocaleString('en-US');
    }
  }
  // run the simulation alone for a moment, so a freshly seated crowd has shuffled apart before it is seen
  async function settleNow(n) {
    u.dt.value = 1 / 30;
    for (let i = 0; i < n; i++) { simTime += 1 / 30; u.time.value = simTime; renderer.compute(sim.frame); if (i % 12 === 11) await renderer.backend.device.queue.onSubmittedWorkDone(); }
  }
  async function jump(t, reseat = true) {
    evening = clamp(t, 0, 0.9999); bellRings = evening > T_BELL ? 3 : 0; released = evening >= T_RELEASE; oohed = released; cheer = 0; shells.length = 0;
    for (let k = 0; k < SHELLS; k++) world.u.shell.array[k].w = -100;
    hour(0); script(0, 0);
    if (reseat) seat(evening);
    // lanterns: back in hand, then let the time since the release run
    const rel = u.releaseT.value; u.releaseT.value = -1; u.hold.value = evening > T_BELL && evening < T_HOLD1 ? 1 : 0;
    if (reseat) { const h = u.hold.value; u.hold.value = 0; await settleNow(240); u.hold.value = h; }
    await settleNow(reseat ? 30 : 1);
    if (rel > 0) { const n = Math.min(240, Math.ceil(rel / 0.5)); u.dt.value = 0.5; for (let i = 0; i < n; i++) { u.releaseT.value = rel - (n - 1 - i) * 0.5; renderer.compute(sim.frame[sim.frame.length - 1]); if (i % 30 === 29) await renderer.backend.device.queue.onSubmittedWorkDone(); } }
    u.releaseT.value = rel;
  }

  // ---------------------------------------------------------------------------------------- start
  u.d0.value = QUALITY[quality].d0; u.d1.value = QUALITY[quality].d1; crowd.setCount(activeN);
  hour(0); script(0, 0); seat(evening);
  moveCamera(0, 0);
  await settleNow(420);
  if (evening >= T_RELEASE) await jump(evening, false);
  step(1 / 60, 0); renderer.compute(sim.frame); renderer.compute(sim.lod);
  await renderer.compileAsync(scene, camera).catch(() => {});
  lastT = performance.now();
  renderer.setAnimationLoop(frame);
  title.classList.add('ready');
  if (params.has('skip')) { title.classList.add('gone'); title.style.display = 'none'; setMode(params.get('mode') === 'fly' ? 'fly' : 'walk'); }

  // ---------------------------------------------------------------------------------------- hooks
  // onSubmittedWorkDone alone resolves before the queue has really drained here, so a tiny readback is chained on:
  // mapAsync cannot resolve until everything submitted before it has run.
  const sync = async () => {
    const dev = renderer.backend.device;
    const src = dev.createBuffer({ size: 16, usage: GPUBufferUsage.COPY_SRC }), dst = dev.createBuffer({ size: 16, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const e = dev.createCommandEncoder(); e.copyBufferToBuffer(src, 0, dst, 0, 16); dev.queue.submit([e.finish()]);
    await dev.queue.onSubmittedWorkDone(); await dst.mapAsync(GPUMapMode.READ); dst.unmap(); dst.destroy(); src.destroy();
  };
  let msFrame = null;
  window.__shot = async () => {
    renderer.compute(sim.lod); pipeline.render();
    const c = document.createElement('canvas'); c.width = 960; c.height = 540;
    const sw = canvas.width, sh = canvas.height, k = Math.max(960 / sw, 540 / sh), w = 960 / k, h = 540 / k;
    c.getContext('2d').drawImage(canvas, (sw - w) / 2, (sh - h) / 2, w, h, 0, 0, 960, 540);
    return new Promise((res) => c.toBlob(res, 'image/jpeg', 0.92));
  };
  window.__dbg = {
    async run(seconds = 1) { renderer.setAnimationLoop(null); const n = Math.round(seconds * 60); for (let i = 0; i < n; i++) { frame(0, 0, 1 / 60); if (i % 6 === 5) await sync(); } await sync(); await readStats(); },
    async bench(n = 60) { renderer.setAnimationLoop(null); await sync(); let best = 1e9; for (let r = 0; r < 3; r++) { const t = performance.now(); for (let i = 0; i < n; i++) frame(0, 0, 1 / 60); await sync(); best = Math.min(best, (performance.now() - t) / n); } msFrame = Math.round(best * 100) / 100; return best; },
    info() { return { n: activeN, msFrame, evening, phase: lastPhase, mode, quality, px: [canvas.width, canvas.height], d0: u.d0.value, d1: u.d1.value, ...st, player: { x: player.x, z: player.z }, cam: camera.position.toArray().map((v) => Math.round(v * 10) / 10) }; },
    async stats() { renderer.setAnimationLoop(null); await readStats(); return { agents: st.agents, meanDensity: st.meanDensity, maxDensity: st.maxDensity, overlaps: st.overlaps, lanternsAloft: st.aloft, moving: st.moving, lod: st.lod }; },
    async time(t) { renderer.setAnimationLoop(null); await jump(t); },
    async count(n) { renderer.setAnimationLoop(null); await setCount(n); },
    camera(a, el, dist, target) {
      if (typeof a === 'string') {
        if (a === 'player') { setMode('walk'); return; }
        const c = CAMS[a]; if (!c) return Object.keys(CAMS);
        if (mode !== 'fly') setMode('fly'); orbit.on = false; cam.pos.set(c[0], c[1], c[2]); cam.fyaw = c[3]; cam.fpitch = c[4]; cam.vel.set(0, 0, 0);
      } else { if (mode === 'intro') setMode('fly'); orbit.on = true; orbit.az = a; orbit.el = el; orbit.dist = dist; orbit.target.fromArray(target || [0, 0, 0]); }
      moveCamera(0, 0);
    },
    release() { evening = Math.max(evening, T_RELEASE); if (evening > T_FW0) evening = T_RELEASE; },
    bell: ringBell,
    fireworks(n = 6) { for (let i = 0; i < n; i++) launch(); },
    fields: setFields, quality(q) { $('quality').value = q; $('quality').onchange({ target: $('quality') }); },
    player(x, z, heading = player.heading) { player.x = x; player.z = z; player.heading = heading; cam.yaw = heading + Math.PI; },
    look(yaw, pitch, dist) { cam.yaw = yaw; cam.pitch = pitch; if (dist) cam.dist = dist; },
    play() { renderer.setAnimationLoop(frame); lastT = performance.now(); },
    hud(on) { document.body.classList.toggle('quiet', !on); },
    sim, world, crowd, plan, renderer, cameraObj: camera, cam, P, env, u, st, keys, setMode, seat, launch, pipeline, scene, audio,
  };
}

boot().catch((e) => { console.error(e); fail('Something went wrong while starting WebGPU: ' + (e && e.message ? e.message : e)); });
