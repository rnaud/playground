// Mycelia: wiring. Renderer, the six sculptures and their settings, the step scheduler, camera, tools, HUD.
import * as THREE from 'three/webgpu';
import { Fn, pass, uniform, float, vec2, vec3, vec4, screenUV, screenCoordinate, length, smoothstep, mix, fract, sin, cos, dot, time, lights, clamp as tclamp, abs, max, select, sqrt, cameraNear, cameraFar, perspectiveDepthToViewZ, convertToTexture } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { createSim, NS, TIPS, FRUITS } from './sim.js';
import { makeSculpture, makeHyphae } from './look.js';
import { createRoom, PLINTH, SCALE, ROOM } from './room.js';
import { bakeSampler } from './mesher.js';
import { Sound } from './audio.js';

const $ = (id) => document.getElementById(id);
window.__log = [];                                  // shader and TSL complaints, kept where a test can read them
for (const k of ['error', 'warn']) { const f = console[k].bind(console); console[k] = (...a) => { if (window.__log.length < 60) window.__log.push(a.map(String).join(' ').slice(0, 700)); f(...a); }; }
window.addEventListener('error', (e) => window.__log.push('uncaught: ' + e.message + ' @' + (e.filename || '').split('/').pop() + ':' + e.lineno));
window.addEventListener('unhandledrejection', (e) => window.__log.push('rejected: ' + (e.reason && (e.reason.stack || e.reason.message) || e.reason)));
const qs = new URLSearchParams(location.search);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI'];

function fail(msg) { $('title').classList.add('fail'); $('err').innerHTML = msg; throw new Error('Mycelia: ' + msg.replace(/<[^>]+>/g, '')); }
if (!navigator.gpu) fail('These growths are computed with <b>WebGPU</b>, which this browser does not offer. Try a current Chrome, Edge or Safari on a recent machine.');

// ---------------------------------------------------------------- settings
const QUALITY = {
  low: { target: 150000, sdfRes: 80, ratio: 1.25, pixels: 1.7e6, segs: 32768, agents: 2.5, budget: 10, msaa: 1 },
  med: { target: 330000, sdfRes: 96, ratio: 2, pixels: 2.6e6, segs: 65536, agents: 10, budget: 9, msaa: 4 },
  high: { target: 760000, sdfRes: 112, ratio: 2, pixels: 4.2e6, segs: 65536, agents: 10, budget: 8, msaa: 4 },
};
const quality = QUALITY[qs.get('q')] ? qs.get('q') : 'med';
const Q = QUALITY[quality];
const agentsM = [1, 2.5, 5, 10].includes(parseFloat(qs.get('agents'))) ? parseFloat(qs.get('agents')) : Q.agents;
$('quality').value = quality; $('agents').value = String(agentsM);
const reloadWith = (k, v) => { const p = new URLSearchParams(location.search); p.set(k, v); p.set('skip', ''); location.search = p.toString().replace(/=(&|$)/g, '$1'); };
$('quality').addEventListener('change', (e) => reloadWith('q', e.target.value));
$('agents').addEventListener('change', (e) => reloadWith('agents', e.target.value));

// what each system starts from; a sculpture's own settings and the presets are laid over this
const BASE = {
  slime: { species: 1, sa: [0.5, 0.75, 0.32], sd: [8, 11, 6], ra: [0.5, 0.65, 0.38], sp: [1.0, 1.0, 0.85], dep: 0.1, decay: 0.925, diff: 0.11, cross: -0.6, crowd: 7, wFood: 5, wLight: 8, wRD: 0, wHy: 0, jitter: 0.22, initUniform: 1, initAlive: 1, birth: 0.03, glow: 1.5, relief: 0.0026, colors: ['#ffcf4a', '#42f5d1', '#ff5f9e'] },
  rd: { Du: 0.2, Dv: 0.1, f0: 0.03, f1: 0.044, k0: 0.0585, k1: 0.0615, fShift: 0, kShift: 0, rate: 1, kTrail: 0, kHy: 0, light: 1, specks: 0.003, relief: 0.004, glow: 1, colA: '#3b4b3a', colB: '#b9c46b', glowCol: '#c0ff6a' },
  hy: { speed: 0.6, segLen: 0.0042, wander: 0.5, steer: 1.3, branchP: 0.17, branchA: 0.72, photo: 0.8, grav: 0.45, sd: 4.5, taper: 0.05, maxTips: 500, starve: 0.3, life: 300, fruitP: 0.2, eat: 0.3, regen: 0.0003, r0: 0.0011, tipSeeds: 28, glow: 1.2, body: '#d4c9a2', glowCol: '#9dffb0', bloomA: '#f2e6c8', bloomB: '#ffb060', bloomSize: 0.017 },
};
const PRESETS = {
  lichen: { sys: 'rd', set: { f0: 0.03, f1: 0.044, k0: 0.0585, k1: 0.0615, fShift: 0, kShift: 0, relief: 0.0036, specks: 0.004, colA: '#3b4b3a', colB: '#b9c46b', glowCol: '#c0ff6a' } },
  coral: { sys: 'rd', set: { f0: 0.05, f1: 0.058, k0: 0.0612, k1: 0.063, fShift: 0, kShift: 0, relief: 0.0062, specks: 0.002, colA: '#7c2c3c', colB: '#ff9c84', glowCol: '#ff7a5e' } },
  brain: { sys: 'rd', set: { f0: 0.0275, f1: 0.031, k0: 0.0552, k1: 0.0578, fShift: 0, kShift: 0, relief: 0.0052, specks: 0.0012, colA: '#59384f', colB: '#eab8cb', glowCol: '#ff8fd0' } },
  veins: { sys: 'slime', set: { species: 1, cross: -0.6, decay: 0.925, colors: ['#ffcf4a', '#42f5d1', '#ff5f9e'] } },
  rivals: { sys: 'slime', set: { species: 3, cross: -1.1, decay: 0.93, colors: ['#ffb84a', '#38f0e0', '#ff4f9a'] } },
  frost: { sys: 'hy', set: { speed: 0.75, wander: 0.05, steer: 0.22, branchP: 0.34, branchA: 1.047, photo: 0, grav: 0, fruitP: 0.03, r0: 0.0008, taper: 0.02, maxTips: 1500, starve: 0.22, life: 150, eat: 0.2, body: '#e4f3ff', glowCol: '#8fcfff', bloomA: '#eef8ff', bloomB: '#9fd0ff', bloomSize: 0.008 } },
  ivy: { sys: 'hy', set: { speed: 0.6, wander: 0.5, steer: 1.3, branchP: 0.17, branchA: 0.72, photo: 0.8, grav: 0.45, fruitP: 0.2, r0: 0.0011, taper: 0.05, maxTips: 500, starve: 0.3, life: 300, eat: 0.3, body: '#d4c9a2', glowCol: '#9dffb0', bloomA: '#f2e6c8', bloomB: '#ffb060', bloomSize: 0.017 } },
};
// the six: name, what it is made of, what grows on it at first, where the first colonies sit (turn around the axis, height)
const CFG = [
  { name: 'Ouroboros', sub: 'slime mould on a plaster knot', stone: '#8f877a', rough: 0.7, on: { slime: 1 }, presets: ['veins'], seeds: [[0.1, 0.75], [0.6, 0.3], [0.35, 0.5]], over: { slime: { initUniform: 1, initAlive: 1 } } },
  { name: 'Thicket', sub: 'ivy-like hyphae in a coral of limbs', stone: '#7d7a76', rough: 0.62, on: { hy: 1 }, presets: ['ivy'], seeds: [[0.2, 0.06], [0.7, 0.08]], over: {} },
  { name: 'Cairn', sub: 'lichen on balanced river stones', stone: '#77736c', rough: 0.55, on: { rd: 1 }, presets: ['lichen'], seeds: [[0.15, 0.2], [0.55, 0.5], [0.85, 0.75], [0.4, 0.9]], over: {} },
  { name: 'Whorl', sub: 'three rival moulds on a horn shell', stone: '#9b8f80', rough: 0.5, on: { slime: 1 }, presets: ['rivals'], seeds: [[0.05, 0.3], [0.38, 0.7], [0.72, 0.45]], over: { slime: { initUniform: 0, initAlive: 0.004 } } },
  { name: 'Veil', sub: 'frost hyphae on a draped figure', stone: '#6f6c6a', rough: 0.66, on: { hy: 1 }, presets: ['frost'], seeds: [[0.25, 0.5], [0.6, 0.2], [0.9, 0.7]], over: {} },
  { name: 'Oracle', sub: 'brain coral on an abstract head', stone: '#8b8378', rough: 0.6, on: { rd: 1 }, presets: ['brain'], seeds: [[0.25, 0.72], [0.75, 0.5], [0.5, 0.25]], over: {} },
];
const SYS = ['slime', 'rd', 'hy'];
const SYSNAME = { slime: 'Slime mould', rd: 'Lichen', hy: 'Hyphae' };

// ---------------------------------------------------------------- renderer
const canvas = $('scene');
let limits = {};
try {
  const ad = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (ad) limits = { maxStorageBufferBindingSize: Math.min(ad.limits.maxStorageBufferBindingSize, 1 << 30), maxBufferSize: Math.min(ad.limits.maxBufferSize, 1 << 30) };
} catch (e) { /* the renderer will say why */ }
const renderer = new THREE.WebGPURenderer({ canvas, antialias: false, powerPreference: 'high-performance', requiredLimits: limits });
try { await renderer.init(); } catch (e) { fail('WebGPU could not be started here (' + (e.message || e) + ').'); }
if (!renderer.backend.isWebGPUBackend) fail('These growths are computed with <b>WebGPU</b> compute shaders, and only WebGL is available here. Try a current Chrome, Edge or Safari.');
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
const device = renderer.backend.device;

// ---------------------------------------------------------------- mesh the six forms (in workers, side by side)
const loadEls = CFG.map((c) => { const d = document.createElement('div'); d.innerHTML = `<i></i><span class="caps">${c.name}</span>`; $('loadlist').appendChild(d); return d; });
const maxBind = limits.maxStorageBufferBindingSize || (128 << 20);
let target = Q.target;
while (target * 6 * 32 > maxBind * 0.95) target *= 0.8;                    // the neighbour table is the largest per-vertex buffer
const meshes = await Promise.all(CFG.map((c, id) => new Promise((res, rej) => {
  const w = new Worker(new URL('./mesher.worker.js', import.meta.url), { type: 'module' });
  w.onmessage = (e) => { loadEls[id].classList.add('done'); w.terminate(); res(e.data); };
  w.onerror = (e) => rej(new Error('mesher: ' + e.message));
  w.postMessage({ id, opt: { target, sdfRes: Q.sdfRes, lod: 4 } });
}))).catch((e) => fail('The sculptures could not be made (' + e.message + ').'));
$('go').textContent = 'Lighting the room…';

let NA = agentsM * 1e6;
NA = Math.min(NA, Math.floor(maxBind * 0.95 / 16));
const sim = createSim(renderer, meshes, { agents: NA, segCap: Q.segs });
const { U, k: K } = sim;

// ---------------------------------------------------------------- scene
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x050505);
const camera = new THREE.PerspectiveCamera(38, 1, 0.05, 60);
const room = createRoom(scene);

const deep = (o) => JSON.parse(JSON.stringify(o));
const S = CFG.map((c, i) => {
  const m = meshes[i], l = sim.lay[i], pp = room.P[i];
  const p = deep(BASE);
  for (const name of c.presets) Object.assign(p[PRESETS[name].sys], deep(PRESETS[name].set));
  for (const s in c.over) Object.assign(p[s], c.over[s]);
  const root = new THREE.Group();
  root.position.set(pp.x, PLINTH.h, pp.z); root.scale.setScalar(SCALE); root.rotation.y = Math.atan2(-pp.x, -pp.z);
  scene.add(root); root.updateMatrixWorld(true);

  // geometry: the fine mesh draws straight from the simulation's vertex buffer
  const tris = m.tris; for (let t = 0; t < tris.length; t++) tris[t] += l.vOff;
  const lodIdx = m.lodIdx; for (let t = 0; t < lodIdx.length; t++) lodIdx[t] += l.vOff;
  const fineGeo = new THREE.BufferGeometry();
  fineGeo.setAttribute('position', sim.attr.pos); fineGeo.setAttribute('normal', sim.nrmAttr);
  fineGeo.setIndex(new THREE.BufferAttribute(tris, 1));
  const lodGeo = new THREE.BufferGeometry();
  lodGeo.setAttribute('position', new THREE.BufferAttribute(m.lodPos, 3)); lodGeo.setAttribute('normal', new THREE.BufferAttribute(m.lodNrm, 3));
  lodGeo.setAttribute('fineIdx', new THREE.BufferAttribute(lodIdx, 1)); lodGeo.setIndex(new THREE.BufferAttribute(m.lodTris, 1));
  const bs = new THREE.Sphere(new THREE.Vector3(0, 0.5, 0), 0.9);
  fineGeo.boundingSphere = bs; lodGeo.boundingSphere = bs; fineGeo.boundingBox = lodGeo.boundingBox = new THREE.Box3(new THREE.Vector3(-0.5, 0, -0.5), new THREE.Vector3(0.5, 1, 0.5));

  const spot = room.spots[i];
  const lightsNode = lights([spot, room.lamp, room.fill]);
  const sc = makeSculpture(sim, i, { fineGeo, lodGeo }, lightsNode);
  const hy = makeHyphae(sim, i, lightsNode);
  const shadow = new THREE.Mesh(lodGeo, new THREE.MeshBasicMaterial());
  shadow.castShadow = true; shadow.layers.set(1);
  root.add(sc.fine, sc.lod, hy.near, hy.far, hy.blooms, shadow);
  sc.lod.visible = false; hy.far.visible = false;
  for (const uu of [sc.u, hy.u]) { uu.spot.value.copy(spot.position); }

  const centre = new THREE.Vector3(pp.x, PLINTH.h + m.ymax * SCALE * 0.5, pp.z);
  return {
    i, name: c.name, cfg: c, p, on: { slime: !!c.on.slime, rd: !!c.on.rd, hy: !!c.on.hy }, live: { slime: !!c.on.slime, hy: !!c.on.hy },
    root, sc, hy, mesh: m, lay: l, centre, sdf: bakeSampler(m.sdf, m.sdfRes),
    step: 0, credit: 0, brush: null, foods: [], lampOn: false, lampLocal: new THREE.Vector3(0.5, 0.8, 0.5), seedsLocal: [],
    stats: { trail: [0, 0, 0], act: 0, v: 0, cover: 0, tips: 0, segs: 0, fruits: 0, rdAct: 0 }, snap: null, dirty: true,
  };
});

// food markers and the lamp
const foodGeo = new THREE.SphereGeometry(0.006, 12, 8);
const foodMat = new THREE.MeshBasicNodeMaterial(); foodMat.colorNode = vec4(vec3(2.6, 1.5, 0.45), 1);
const foodMeshes = S.map((s) => Array.from({ length: 8 }, () => { const m = new THREE.Mesh(foodGeo, foodMat); m.visible = false; s.root.add(m); return m; }));
const lampOrb = new THREE.Mesh(new THREE.SphereGeometry(0.014, 16, 12), (() => { const m = new THREE.MeshBasicNodeMaterial(); m.colorNode = vec4(vec3(3.2, 4.2, 5), 1); return m; })());
lampOrb.visible = false; scene.add(lampOrb);

// ---------------------------------------------------------------- post: depth of field, bloom, a little vignette and grain
const pipeline = new THREE.RenderPipeline(renderer);
const scenePass = pass(scene, camera, Q.msaa > 1 ? { samples: Q.msaa } : {});
const sceneColor = scenePass.getTextureNode('output');
const PU = { focus: uniform(6), range: uniform(6), bokeh: uniform(1), aspectInv: uniform(1), near: uniform(0.05), far: uniform(40) };
const grade = (c) => {
  const d = length(screenUV.sub(0.5).mul(vec2(1.0, 0.85)));
  const g = fract(sin(dot(screenUV.mul(vec2(1920, 1080)).add(time.mul(60)), vec2(12.9898, 78.233))).mul(43758.5453)).sub(0.5);
  return c.mul(mix(1, 0.42, smoothstep(0.32, 0.86, d))).add(g.mul(0.012));
};
// a light depth of field: sixteen taps on a spiral, each counted only if its own blur (or, for things behind, ours) reaches us
const depthTex = scenePass.getTextureNode('depth');
const dofNode = convertToTexture(Fn(() => {
  const viewZ = (uv) => perspectiveDepthToViewZ(depthTex.sample(uv).r, PU.near, PU.far);
  const cocOf = (z) => tclamp(z.negate().sub(PU.focus).div(PU.range), -1, 1);
  const zc = viewZ(screenUV).toVar(), cc = abs(cocOf(zc)).toVar();
  const rad = vec2(PU.aspectInv, 1).mul(PU.bokeh.mul(0.0042)).toVar();
  const rot = fract(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715))).mul(52.9829189)).mul(6.2831853).toVar();
  const acc = sceneColor.sample(screenUV).rgb.toVar(), ws = float(1).toVar();
  const N = 16;
  for (let k = 0; k < N; k++) {
    const r = Math.sqrt((k + 0.5) / N), a = rot.add(k * 2.39996323);
    const uvS = screenUV.add(vec2(cos(a), sin(a)).mul(rad).mul(r)).toVar();
    const zs = viewZ(uvS).toVar();
    const reach = max(abs(cocOf(zs)), select(zs.lessThan(zc), cc, float(0)));
    const w = smoothstep(r - 0.14, r + 0.02, reach);
    acc.addAssign(sceneColor.sample(uvS).rgb.mul(w)); ws.addAssign(w);
  }
  return vec4(acc.div(ws), 1);
})());
const outPlain = grade(sceneColor.add(bloom(sceneColor, 0.36, 0.5, 0.95)));
const outDof = grade(dofNode.add(bloom(dofNode, 0.36, 0.5, 0.95)));
let dofOn = false;
pipeline.outputNode = outPlain;
function setDof(on) { if (on === dofOn) return; dofOn = on; pipeline.outputNode = on ? outDof : outPlain; pipeline.needsUpdate = true; }

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  const ratio = Math.min(window.devicePixelRatio || 1, Q.ratio, Math.sqrt(Q.pixels / (w * h)));
  renderer.setPixelRatio(Math.max(0.5, ratio)); renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix(); PU.aspectInv.value = h / w;
}
window.addEventListener('resize', resize); resize();

// ---------------------------------------------------------------- settings -> uniforms
const C3 = new THREE.Color();
function applyParams(s) {
  const p = s.p, l = s.lay, h = l.h, a = p.slime, r = p.rd, y = p.hy;
  U.nSpecies.value = a.species; U.slimeOn.value = s.on.slime ? 1 : 0;
  for (let k = 0; k < 3; k++) sim.specArr[k].set(a.sa[k], a.sd[k] * h, a.ra[k], a.sp[k] * h);
  U.depAmt.value = a.dep * l.nv / Math.max(1, l.na);
  U.decayT.value = a.decay; U.diffT.value = a.diff; U.cross.value = a.cross; U.crowd.value = a.crowd; U.wFood.value = a.wFood;
  U.wLight.value = s.lampOn ? a.wLight : 0; U.wRD.value = a.wRD; U.wHy.value = a.wHy; U.jitter.value = a.jitter; U.birth.value = a.birth; U.birthCap.value = a.crowd * 0.7;
  U.rdOn.value = s.on.rd ? 1 : 0; U.Du.value = r.Du; U.Dv.value = r.Dv;
  U.feed.value.set(r.f0 + r.fShift, r.f1 + r.fShift); U.kill.value.set(r.k0 + r.kShift, r.k1 + r.kShift);
  U.rate.value = r.rate; U.kTrail.value = r.kTrail; U.kHy.value = r.kHy; U.rdLight.value = s.lampOn ? r.light : 0;
  U.hyOn.value = s.on.hy ? 1 : 0; U.tipStep.value = y.speed * h; U.segLen.value = y.segLen; U.wander.value = y.wander; U.steer.value = y.steer;
  U.branchP.value = y.branchP; U.branchA.value = y.branchA; U.photo.value = s.lampOn ? y.photo : 0; U.grav.value = y.grav; U.tipSD.value = y.sd * h;
  U.taper.value = y.taper; U.maxTips.value = y.maxTips; U.starve.value = y.starve; U.life.value = y.life; U.fruitP.value = y.fruitP; U.eat.value = y.eat; U.regen.value = y.regen;
  U.lamp.value.copy(s.lampLocal); U.lampI.value = s.lampOn ? 1 : 0;
  for (let k = 0; k < 8; k++) { const f = s.foods[k]; if (f) sim.foodArr[k].set(f.x, f.y, f.z, 0.6); else sim.foodArr[k].set(0, -9, 0, 0); }
  U.rdH.value = r.relief; U.slH.value = a.relief;
  U.initUniform.value = a.initUniform; U.initAlive.value = a.initAlive; U.specks.value = r.specks; U.tipSeeds.value = y.tipSeeds;
  const n = Math.max(1, Math.min(8, s.seedsLocal.length)); U.nSeeds.value = n;
  for (let k = 0; k < 8; k++) { const q = s.seedsLocal[k % n]; sim.seedArr[k].set(q.x, q.y, q.z, 0.028); }
  const b = s.brush;
  if (b) { U.bPos.value.copy(b.pos); U.bRad.value = b.rad; U.bMode.value = b.mode; U.bSpecies.value = b.species || 0; U.bAmt.value = b.amt; }
  else { U.bMode.value = 0; U.bAmt.value = 0; }
}
function syncLook(s) {
  const p = s.p, su = s.sc.u, hu = s.hy.u;
  su.stone.value.set(s.cfg.stone); su.stoneRough.value = s.cfg.rough;
  su.c0.value.set(p.slime.colors[0]); su.c1.value.set(p.slime.colors[1]); su.c2.value.set(p.slime.colors[2]);
  su.rdA.value.set(p.rd.colA); su.rdB.value.set(p.rd.colB); su.rdGlow.value.set(p.rd.glowCol);
  su.glowS.value = p.slime.glow; su.glowR.value = p.rd.glow;
  hu.r0.value = p.hy.r0; hu.body.value.set(p.hy.body); hu.glow.value.set(p.hy.glowCol); hu.glowI.value = p.hy.glow;
  hu.bloomA.value.set(p.hy.bloomA); hu.bloomB.value.set(p.hy.bloomB); hu.bloomSize.value = p.hy.bloomSize;
}

// ---------------------------------------------------------------- finding the surface from the CPU
const _o = new THREE.Vector3(), _d = new THREE.Vector3(), _m = new THREE.Matrix4(), _v = new THREE.Vector3();
function marchLocal(s, o, d, tMax = 3) {
  // into the unit box first
  let t = 0;
  for (let ax = 0; ax < 3; ax++) {
    const lo = ax === 1 ? 0 : -0.5, hi = ax === 1 ? 1 : 0.5, oc = o.getComponent(ax), dc = d.getComponent(ax);
    if (Math.abs(dc) < 1e-9) { if (oc < lo || oc > hi) return null; continue; }
    const t0 = (lo - oc) / dc, t1 = (hi - oc) / dc; t = Math.max(t, Math.min(t0, t1)); tMax = Math.min(tMax, Math.max(t0, t1));
  }
  for (let k = 0; k < 160 && t < tMax; k++) {
    const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t, dist = s.sdf(x, y, z);
    if (dist < 0.0006) return { t, p: new THREE.Vector3(x, y, z) };
    t += Math.max(dist * 0.8, 0.0008);
  }
  return null;
}
function normalLocal(s, p) {
  const e = 0.004;
  return new THREE.Vector3(s.sdf(p.x + e, p.y, p.z) - s.sdf(p.x - e, p.y, p.z), s.sdf(p.x, p.y + e, p.z) - s.sdf(p.x, p.y - e, p.z), s.sdf(p.x, p.y, p.z + e) - s.sdf(p.x, p.y, p.z - e)).normalize();
}
function surfaceAt(s, u, v) {                     // a point on the form: u turns around its axis, v climbs it
  const a = u * Math.PI * 2, y = clamp(v, 0.02, 0.98) * s.mesh.ymax;
  for (const yy of [y, s.mesh.ymax * 0.5, s.mesh.ymax * 0.3, s.mesh.ymax * 0.7]) {
    const hit = marchLocal(s, _o.set(Math.cos(a) * 0.7, yy, Math.sin(a) * 0.7), _d.set(-Math.cos(a), 0, -Math.sin(a)));
    if (hit) return hit.p;
  }
  return new THREE.Vector3(s.mesh.pos4[0], s.mesh.pos4[1], s.mesh.pos4[2]);
}
function projectLocal(s, p) {
  const q = p.clone();
  for (let k = 0; k < 8; k++) { const n = normalLocal(s, q); q.addScaledVector(n, -s.sdf(q.x, q.y, q.z)); }
  return q;
}
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
function pick(cx, cy) {
  const r = canvas.getBoundingClientRect();
  ndc.set((cx - r.left) / r.width * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  let best = null;
  for (const s of S) {
    _m.copy(s.root.matrixWorld).invert();
    const o = ray.ray.origin.clone().applyMatrix4(_m), d = ray.ray.direction.clone().transformDirection(_m);
    const hit = marchLocal(s, o, d, 40);
    if (hit) { const w = hit.p.clone().applyMatrix4(s.root.matrixWorld), dist = w.distanceTo(ray.ray.origin); if (!best || dist < best.dist) best = { s, local: hit.p, world: w, dist }; }
  }
  const ph = ray.intersectObjects(room.plinths, false)[0];
  if (ph && (!best || ph.distance < best.dist)) return { plinth: room.plinths.indexOf(ph.object) };
  return best;
}

// ---------------------------------------------------------------- stepping
let frameNo = 0, batchNo = 0, speed = 1, paused = false, focus = -1, simSteps = 0;
function reset(s) {
  if (!s.seedsLocal.length) s.seedsLocal = s.cfg.seeds.map(([u, v]) => surfaceAt(s, u, v));
  s.brush = null; s.foods.length = 0; s.step = 0; s.credit = 0;
  s.live.slime = s.on.slime; s.live.hy = s.on.hy;
  sim.select(s.i); applyParams(s); U.frame.value = (frameNo * 7 + s.i * 131 + 1) >>> 0; U.stepId.value = 0;
  renderer.compute([K.kInitV, K.kInitA, K.kInitH]);
  s.dirty = true; s.stats.segs = 0; s.stats.fruits = 0;
  syncFoods(s); syncLook(s);
}
function batch(s, n) {
  sim.select(s.i); applyParams(s);
  U.frame.value = (++batchNo * 2654435761 + s.i * 97) >>> 0; U.stepId.value = s.step;
  const list = [];
  for (let k = 0; k < n; k++) {
    list.push(K.kDiffuse, K.kReact);
    if (s.live.slime && s.on.slime) list.push(K.kAgents);
    if (s.live.hy && s.on.hy) list.push(K.kTips);
  }
  if (s.brush && s.brush.mode === 5) { list.push(K.kPrune); if (!s.on.slime && s.live.slime) list.push(K.kAgents); }
  renderer.compute(list);
  s.step += n; simSteps += n; s.dirty = true;
  if (s.brush && --s.brush.frames <= 0) s.brush = null;
}
function simulate() {
  // every sculpture earns steps at its own rate; what a frame can afford is counted in milliseconds, and the agents are most of it
  const rates = S.map((s) => (focus < 0 ? 0.5 : s.i === focus ? 1 : 0.25) * (paused ? 0 : speed));
  const cost = (s) => 0.8 + (s.live.slime && s.on.slime ? s.lay.na * 4.6e-6 * (s.stats.alive ?? 1) : 0);
  let want = 0; for (const s of S) { s.credit = Math.min(s.credit + rates[s.i], 64); want += Math.floor(s.credit) * cost(s); }
  const budget = Q.budget * (speed > 1 ? 1.3 : 1), scale = want > budget ? budget / want : 1;
  for (const s of S) {
    let n = Math.floor(Math.floor(s.credit) * scale + (scale < 1 ? Math.random() : 0));
    if (scale < 1) s.credit = Math.min(s.credit, 2);
    if (s.brush && n < 1) n = 1;
    if (n > 0) { s.credit = Math.max(0, s.credit - n); batch(s, n); }
  }
  for (const s of S) if (s.dirty) { s.dirty = false; sim.select(s.i); applyParams(s); renderer.compute(K.kFinal); }
}
let probing = false, probeTurn = 0;
function probe() {
  if (probing) return;
  const i = focus >= 0 && (probeTurn++ & 1) ? focus : (probeTurn >> 1) % NS;
  const s = S[i]; probing = true;
  sim.select(i); applyParams(s); U.stepId.value = s.step;
  renderer.compute(K.kProbe);
  renderer.getArrayBufferAsync(sim.attr.probe).then((buf) => {
    const f = new Float32Array(buf), t = S[Math.round(f[12])].stats;
    t.trail = [f[0], f[1], f[2]]; t.act = f[3]; t.v = f[4]; t.cover = f[5]; t.tips = f[6]; t.segs = Math.min(sim.SEGS, f[7]);
    t.fruits = Math.min(FRUITS, f[8]); t.food = f[9]; t.nutrient = f[10]; t.rdAct = f[11];
    probing = false;
  }).catch(() => { probing = false; });
}

// ---------------------------------------------------------------- snapshots: copy this sculpture's ranges of the big buffers aside
const gpuBuf = (a) => renderer.backend.get(a).buffer;
function ranges(s) {
  const l = s.lay, i = s.i;
  return [[sim.attr.TA, l.vOff * 16, l.nv * 16], [sim.attr.RA, l.vOff * 16, l.nv * 16], [sim.attr.agents, l.aOff * 16, l.na * 16],
    [sim.attr.tips, i * TIPS * 48, TIPS * 48], [sim.attr.segs, i * sim.SEGS * 32, sim.SEGS * 32], [sim.attr.fruits, i * FRUITS * 32, FRUITS * 32], [sim.attr.cnt, i * 16, 16]];
}
function snapshot(s) {
  const rs = ranges(s);
  if (!s.snap) s.snap = { bufs: rs.map(([, , size]) => device.createBuffer({ size, usage: GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST })) };
  const enc = device.createCommandEncoder();
  rs.forEach(([a, off, size], k) => enc.copyBufferToBuffer(gpuBuf(a), off, s.snap.bufs[k], 0, size));
  device.queue.submit([enc.finish()]);
  Object.assign(s.snap, { step: s.step, p: deep(s.p), on: { ...s.on }, live: { ...s.live }, foods: s.foods.map(f => f.clone()), lampOn: s.lampOn, lamp: s.lampLocal.clone() });
}
function restore(s) {
  if (!s.snap) return false;
  const enc = device.createCommandEncoder();
  ranges(s).forEach(([a, off, size], k) => enc.copyBufferToBuffer(s.snap.bufs[k], 0, gpuBuf(a), off, size));
  device.queue.submit([enc.finish()]);
  s.step = s.snap.step; s.p = deep(s.snap.p); s.on = { ...s.snap.on }; s.live = { ...s.snap.live }; s.foods = s.snap.foods.map(f => f.clone());
  s.lampOn = s.snap.lampOn; s.lampLocal.copy(s.snap.lamp); s.dirty = true; s.brush = null;
  syncFoods(s); syncLook(s);
  return true;
}
function syncFoods(s) { foodMeshes[s.i].forEach((m, k) => { const f = s.foods[k]; m.visible = !!f; if (f) m.position.copy(f).addScaledVector(normalLocal(s, f), 0.004); }); }

// ---------------------------------------------------------------- camera
const cam = { az: 0.32, el: 0.22, dist: 9.4, target: new THREE.Vector3(0, 1.1, 0) };
const goal = { az: 0.32, el: 0.22, dist: 9.4, target: new THREE.Vector3(0, 1.1, 0) };
let macro = false, lastPick = null, drift = 0;
function setFocus(i, snapNow = false) {
  focus = i; macro = false;
  if (i < 0) { goal.target.set(0, 1.1, 0); goal.dist = 9.4; goal.el = 0.22; }
  else {
    const s = S[i]; goal.target.copy(s.centre); goal.dist = 1.75; goal.el = 0.12;
    const want = Math.atan2(-s.centre.x, -s.centre.z);
    goal.az = cam.az + Math.atan2(Math.sin(want - cam.az), Math.cos(want - cam.az));
  }
  if (snapNow) { cam.az = goal.az; cam.el = goal.el; cam.dist = goal.dist; cam.target.copy(goal.target); }
  refreshUI();
}
function setMacro(on, at) {
  if (focus < 0) return;
  macro = on;
  const s = S[focus];
  if (on) {
    let w = at;
    if (!w) {                                   // the nearest surface in front of the camera, looked at square on
      _m.copy(s.root.matrixWorld).invert();
      const o = camera.position.clone().applyMatrix4(_m), c = new THREE.Vector3(0, s.mesh.ymax * 0.5, 0);
      let best = null;
      for (let k = 0; k < 25; k++) {
        const q = c.clone().add(new THREE.Vector3((k % 5 - 2) * 0.09, (Math.floor(k / 5) - 2) * 0.09 * s.mesh.ymax, ((k * 7) % 5 - 2) * 0.09));
        const hit = marchLocal(s, o, q.sub(o).normalize(), 40);
        if (hit && (!best || hit.t < best.t)) best = hit;
      }
      const pl = best ? best.p : projectLocal(s, o.clone().lerp(c, 0.7));
      w = pl.clone().applyMatrix4(s.root.matrixWorld);
      const n = normalLocal(s, pl).transformDirection(s.root.matrixWorld);
      const az = Math.atan2(n.x, n.z);
      goal.az = cam.az + Math.atan2(Math.sin(az - cam.az), Math.cos(az - cam.az)) * 0.8;
      goal.el = clamp(goal.el + (Math.asin(clamp(n.y, -1, 1)) - goal.el) * 0.8, -0.2, 1.2);
    }
    goal.target.copy(w); goal.dist = 0.24;
  } else { goal.target.copy(s.centre); goal.dist = 1.75; }
  refreshUI();
}
function updateCamera(dt) {
  const k = 1 - Math.exp(-dt * 3.2);
  cam.az += (goal.az - cam.az) * k; cam.el += (goal.el - cam.el) * k; cam.dist *= Math.exp(Math.log(goal.dist / cam.dist) * k);
  cam.target.lerp(goal.target, k);
  const ce = Math.cos(cam.el);
  camera.position.set(cam.target.x + Math.sin(cam.az) * ce * cam.dist, cam.target.y + Math.sin(cam.el) * cam.dist, cam.target.z + Math.cos(cam.az) * ce * cam.dist);
  camera.position.y = Math.max(0.08, camera.position.y);
  camera.near = clamp(cam.dist * 0.05, 0.003, 0.2); camera.far = 40; PU.near.value = camera.near; PU.far.value = camera.far;
  camera.fov = focus < 0 ? 2 * Math.atan(Math.tan(0.33) * Math.max(1, 1.6 / camera.aspect)) * 57.2958 : 32;
  camera.updateProjectionMatrix();
  camera.lookAt(cam.target); camera.updateMatrixWorld();
  // lens
  const close = focus >= 0;
  setDof(close);
  PU.focus.value = cam.dist; PU.range.value = cam.dist * (cam.dist < 0.6 ? 0.5 : 1.5); PU.bokeh.value = cam.dist < 0.6 ? 3.6 : 2.6;
  room.dustU.right.value.setFromMatrixColumn(camera.matrixWorld, 0); room.dustU.up.value.setFromMatrixColumn(camera.matrixWorld, 1);
}

// ---------------------------------------------------------------- tools and input
let tool = 'look', activeSys = 'slime', activeSpecies = 0, brushCm = 3;
const sound = new Sound();
const TOOLHINT = {
  look: 'drag to orbit · wheel to zoom · click a plinth · 1–6 plinths · 0 room · Z macro · space pause',
  seed: 'click or drag on a sculpture to start a colony of the selected growth',
  feed: 'click a sculpture to leave food there (up to eight) · growth is drawn to it',
  prune: 'drag on a sculpture to burn growth away',
  light: 'click a sculpture to hang a lamp over that spot · growth leans toward it · click the lamp tool again to put it out',
};
function setTool(t) {
  if (t === 'light' && tool === 'light' && focus >= 0 && S[focus].lampOn) { S[focus].lampOn = false; toast('The lamp is out'); }
  tool = t;
  document.querySelectorAll('#tools button').forEach(b => b.setAttribute('aria-pressed', b.dataset.tool === t));
  canvas.classList.toggle('tool', t !== 'look');
  $('hint').textContent = TOOLHINT[t];
}
function useTool(hit, first) {
  const s = hit.s, rad = brushCm / 100 / SCALE;
  if (focus !== s.i) { if (first) setFocus(s.i); return; }
  if (tool === 'seed') {
    if (!s.on[activeSys]) { s.on[activeSys] = true; refreshUI(); }
    if (activeSys === 'slime') { s.live.slime = true; s.brush = { mode: 1, pos: hit.local, rad: rad * 0.6, species: Math.min(activeSpecies, s.p.slime.species - 1), amt: Math.min(0.05, 900 * s.p.slime.species / s.lay.na), frames: 2 }; }
    else if (activeSys === 'rd') s.brush = { mode: 2, pos: hit.local, rad: rad * 0.7, amt: 1, frames: 2 };
    else { s.live.hy = true; s.brush = { mode: 3, pos: hit.local, rad, amt: first ? 0.004 : 0.0007, frames: 2 }; }
    if (first) sound.tone(hit.local.y, 0.8);
  } else if (tool === 'prune') {
    s.brush = { mode: 5, pos: hit.local, rad, amt: 1, frames: 2 };
    const before = s.foods.length; s.foods = s.foods.filter(f => f.distanceTo(hit.local) > rad); if (s.foods.length !== before) syncFoods(s);
  } else if (tool === 'feed' && first) {
    if (s.foods.length >= 8) s.foods.shift();
    s.foods.push(hit.local.clone()); syncFoods(s); sound.tone(0.2 + hit.local.y * 0.6, 1);
  } else if (tool === 'light') {
    s.lampLocal.copy(hit.local).addScaledVector(normalLocal(s, hit.local), 0.16); s.lampOn = true;
  }
}
const pointers = new Map(); let pinch = 0, dragging = null, moved = 0;
canvas.addEventListener('pointerdown', (e) => {
  sound.start(); stopAttract();
  pointers.set(e.pointerId, [e.clientX, e.clientY]); canvas.setPointerCapture(e.pointerId); pinch = 0; moved = 0;
  const hit = pick(e.clientX, e.clientY);
  dragging = 'orbit';
  if (e.button === 0 && tool !== 'look' && hit && hit.s && focus === hit.s.i) { dragging = 'tool'; useTool(hit, true); }
  canvas.style.cursor = dragging === 'orbit' ? 'grabbing' : '';
});
canvas.addEventListener('pointermove', (e) => {
  const p = pointers.get(e.pointerId); if (!p) return;
  const dx = e.clientX - p[0], dy = e.clientY - p[1]; moved += Math.abs(dx) + Math.abs(dy);
  if (pointers.size === 1) {
    if (dragging === 'tool') { const hit = pick(e.clientX, e.clientY); if (hit && hit.s) useTool(hit, false); }
    else { const k = macro ? 0.004 : 0.006; goal.az -= dx * k; goal.el = clamp(goal.el + dy * k * 0.8, -0.35, 1.35); }
  }
  p[0] = e.clientX; p[1] = e.clientY;
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (pinch) zoom(pinch / d);
    pinch = d;
  }
});
const drop = (e) => {
  if (!pointers.has(e.pointerId)) return;
  pointers.delete(e.pointerId); pinch = 0; canvas.style.cursor = '';
  if (moved < 6 && dragging === 'orbit') {                      // a click: go to what was clicked
    const hit = pick(e.clientX, e.clientY);
    if (hit && hit.plinth !== undefined) setFocus(hit.plinth);
    else if (hit && hit.s) { if (focus !== hit.s.i) setFocus(hit.s.i); else if (tool === 'look') { lastPick = hit.world; goal.target.copy(hit.world); if (goal.dist > 0.6) goal.dist = 0.6; macro = goal.dist < 0.4; } }
  }
  dragging = null;
};
canvas.addEventListener('pointerup', drop); canvas.addEventListener('pointercancel', drop);
function zoom(f) {
  const lo = focus < 0 ? 3.2 : 0.045, hi = focus < 0 ? 11 : 3.4;
  goal.dist = clamp(goal.dist * f, lo, hi);
  if (focus >= 0) macro = goal.dist < 0.4;
}
canvas.addEventListener('wheel', (e) => { zoom(Math.exp(e.deltaY * 0.0014)); stopAttract(); e.preventDefault(); }, { passive: false });
canvas.addEventListener('dblclick', (e) => { const hit = pick(e.clientX, e.clientY); if (hit && hit.s && focus === hit.s.i) setMacro(true, hit.world); });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  const k = e.key.toLowerCase();
  if (k >= '1' && k <= '6') { stopAttract(); setFocus(+k - 1); }
  else if (k === '0' || k === 'escape') { stopAttract(); setFocus(-1); }
  else if (k === 'v') setTool('look'); else if (k === 's') setTool('seed'); else if (k === 'f') setTool('feed'); else if (k === 'x') setTool('prune'); else if (k === 'l') setTool('light');
  else if (k === ' ') { togglePause(); e.preventDefault(); }
  else if (k === 'z') setMacro(!macro);
  else if (k === 'm') toggleMute();
  else if (k === 't') (attract.on ? stopAttract() : startAttract());
  else if (k === 'p') doSnap(); else if (k === 'r') doRestore(); else if (k === 'backspace') doReset();
  else if (k === ',') setSpeed(speed === 64 ? 8 : 1); else if (k === '.') setSpeed(speed === 1 ? 8 : 64);
  else if (k === 'arrowleft' || k === 'arrowright') { stopAttract(); setFocus(((focus < 0 ? 0 : focus) + (k === 'arrowright' ? 1 : NS - 1)) % NS); }
});

// ---------------------------------------------------------------- panel
let toastT = 0;
function toast(msg, ms = 2600) { const t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), ms); }
function togglePause() { paused = !paused; $('pause').setAttribute('aria-pressed', paused); $('pause').textContent = paused ? 'Paused' : 'Pause'; }
function setSpeed(x) { speed = x; if (paused) togglePause(); document.querySelectorAll('#time [data-speed]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.speed === x)); }
function toggleMute() { sound.setMuted(!sound.muted); $('mute').setAttribute('aria-pressed', sound.muted); $('mute').textContent = sound.muted ? 'Sound off' : 'Sound on'; }
function doSnap() { if (focus < 0) return toast('Stand at a plinth to keep its moment'); snapshot(S[focus]); $('restore').disabled = false; toast('This moment is kept'); }
function doRestore() { if (focus < 0 || !restore(S[focus])) return toast('Nothing kept here yet'); refreshUI(); toast('Back to the kept moment'); }
function doReset() { if (focus < 0) { S.forEach(reset); toast('The whole gallery starts again'); } else { reset(S[focus]); toast(S[focus].name + ' starts again from its seeds'); } }
function applyPreset(name) {
  const pr = PRESETS[name]; if (!pr) return false;
  const list = focus < 0 ? [] : [S[focus]];
  if (!list.length) { toast('Stand at a plinth to change what grows on it'); return false; }
  for (const s of list) {
    Object.assign(s.p[pr.sys], deep(pr.set));
    const was = s.on[pr.sys]; s.on[pr.sys] = true; activeSys = pr.sys;
    if (!was || (pr.sys === 'slime')) {          // start it from this sculpture's seeds without disturbing the rest
      if (pr.sys === 'slime') { s.live.slime = true; sim.select(s.i); applyParams(s); U.frame.value = frameNo + 17; renderer.compute(K.kInitA); }
      if (pr.sys === 'rd' && !was) seedAll(s, 2);
      if (pr.sys === 'hy' && !was) { s.live.hy = true; seedAll(s, 3); }
    }
    s.preset = name; syncLook(s); s.dirty = true;
  }
  refreshUI();
  return true;
}
function seedAll(s, mode) {                      // lay a brush stroke on each of the sculpture's seed points
  for (const q of s.seedsLocal) { s.brush = { mode, pos: q, rad: 0.03, amt: mode === 3 ? 0.003 : 1, frames: 1 }; batch(s, 2); }
}
const SLIDERS = {
  slime: [
    ['Sense angle', 0.15, 1.3, 0.01, (p, sp) => p.slime.sa[sp], (p, sp, v) => { p.slime.sa[sp] = v; }, v => Math.round(v * 57.3) + '°'],
    ['Sense reach', 3, 18, 0.5, (p, sp) => p.slime.sd[sp], (p, sp, v) => { p.slime.sd[sp] = v; }, v => v.toFixed(1) + ' cells'],
    ['Turn', 0.1, 1.3, 0.01, (p, sp) => p.slime.ra[sp], (p, sp, v) => { p.slime.ra[sp] = v; }, v => Math.round(v * 57.3) + '°'],
    ['Persistence', 0.8, 0.975, 0.005, p => p.slime.decay, (p, sp, v) => { p.slime.decay = v; }, v => v.toFixed(3)],
    ['Rivalry', -2, 1, 0.05, p => p.slime.cross, (p, sp, v) => { p.slime.cross = v; }, v => (v < 0 ? 'avoid ' : 'follow ') + Math.abs(v).toFixed(2)],
    ['Toward light', 0, 24, 0.5, p => p.slime.wLight, (p, sp, v) => { p.slime.wLight = v; }, v => v.toFixed(1)],
  ],
  rd: [
    ['Feed', -0.008, 0.008, 0.0002, p => p.rd.fShift, (p, sp, v) => { p.rd.fShift = v; }, (v, p) => ((p.rd.f0 + p.rd.f1) / 2 + v).toFixed(4)],
    ['Kill', -0.004, 0.004, 0.0001, p => p.rd.kShift, (p, sp, v) => { p.rd.kShift = v; }, (v, p) => ((p.rd.k0 + p.rd.k1) / 2 + v).toFixed(4)],
    ['Pace', 0.3, 1, 0.01, p => p.rd.rate, (p, sp, v) => { p.rd.rate = v; }, v => v.toFixed(2)],
    ['Relief', 0, 0.009, 0.0002, p => p.rd.relief, (p, sp, v) => { p.rd.relief = v; }, v => (v * 1000).toFixed(1) + ' mm'],
    ['Glow', 0, 3, 0.05, p => p.rd.glow, (p, sp, v) => { p.rd.glow = v; }, v => v.toFixed(2)],
  ],
  hy: [
    ['Branching', 0, 0.45, 0.005, p => p.hy.branchP, (p, sp, v) => { p.hy.branchP = v; }, v => v.toFixed(2)],
    ['Wander', 0, 1.3, 0.01, p => p.hy.wander, (p, sp, v) => { p.hy.wander = v; }, v => v.toFixed(2)],
    ['Toward light', 0, 2.5, 0.05, p => p.hy.photo, (p, sp, v) => { p.hy.photo = v; }, v => v.toFixed(2)],
    ['Climb', -0.8, 0.8, 0.02, p => p.hy.grav, (p, sp, v) => { p.hy.grav = v; }, v => v.toFixed(2)],
    ['Thickness', 0.0004, 0.0026, 0.00005, p => p.hy.r0, (p, sp, v) => { p.hy.r0 = v; }, v => (v * 1000).toFixed(2) + ' mm'],
    ['Blooms', 0, 0.9, 0.01, p => p.hy.fruitP, (p, sp, v) => { p.hy.fruitP = v; }, v => v.toFixed(2)],
  ],
};
let sliderKey = '';
function refreshUI() {
  const s = focus >= 0 ? S[focus] : null;
  $('pName').innerHTML = s ? `<i>${ROMAN[s.i]}</i>${s.name}` : '<i>·</i>Mycelia';
  $('pSub').textContent = s ? s.cfg.sub : 'A gallery, after closing.';
  $('pWhere').textContent = s ? s.name : 'the room';
  document.querySelectorAll('#systems .sys').forEach((b) => { b.dataset.on = s && s.on[b.dataset.sys] ? 1 : 0; b.setAttribute('aria-pressed', b.dataset.sys === activeSys); });
  const p = s ? s.p : BASE;
  document.querySelectorAll('#species button').forEach((b, k) => { b.hidden = activeSys !== 'slime' || k >= p.slime.species; b.style.setProperty('--c', p.slime.colors[k]); b.setAttribute('aria-pressed', k === activeSpecies); });
  $('species').style.display = activeSys === 'slime' && p.slime.species > 1 ? 'flex' : 'none';
  document.querySelectorAll('#presets .chip').forEach((b) => { b.hidden = PRESETS[b.dataset.preset].sys !== activeSys; b.setAttribute('aria-pressed', !!s && s.preset === b.dataset.preset); });
  $('restore').disabled = !(s && s.snap);
  const key = activeSys + ':' + focus + ':' + activeSpecies + ':' + (s ? s.preset : '');
  if (key !== sliderKey) {
    sliderKey = key;
    const box = $('sliders'); box.innerHTML = '';
    for (const [label, min, max, stepv, get, set, fmt] of SLIDERS[activeSys]) {
      const sp = Math.min(activeSpecies, p.slime.species - 1), l = document.createElement('label'); l.className = 'sl';
      const v = get(p, sp);
      l.innerHTML = `<span>${label}</span><output>${fmt(v, p)}</output><input type="range" min="${min}" max="${max}" step="${stepv}" value="${v}">`;
      l.querySelector('input').addEventListener('input', (e) => {
        if (focus < 0) return toast('Stand at a plinth to change what grows on it');
        const val = parseFloat(e.target.value); set(S[focus].p, sp, val); l.querySelector('output').textContent = fmt(val, S[focus].p); syncLook(S[focus]); S[focus].dirty = true;
      });
      box.appendChild(l);
    }
  }
}
document.querySelectorAll('#tools button').forEach(b => b.addEventListener('click', () => setTool(b.dataset.tool)));
document.querySelectorAll('#systems .sys').forEach(b => b.addEventListener('click', (e) => {
  const sys = b.dataset.sys;
  if (focus >= 0 && (activeSys === sys || e.target.classList.contains('dot'))) {          // a second click (or the dot) turns it on and off
    const s = S[focus]; s.on[sys] = !s.on[sys];
    if (s.on[sys] && sys === 'rd' && s.stats.v < 0.002) seedAll(s, 2);
    if (s.on[sys] && sys === 'hy' && !s.live.hy) { s.live.hy = true; seedAll(s, 3); }
    if (s.on[sys] && sys === 'slime' && !s.live.slime) { s.live.slime = true; sim.select(s.i); applyParams(s); renderer.compute(K.kInitA); }
    toast(SYSNAME[sys] + (s.on[sys] ? ' wakes on ' : ' rests on ') + s.name);
  }
  activeSys = sys; refreshUI();
}));
document.querySelectorAll('#species button').forEach((b, k) => b.addEventListener('click', () => { activeSpecies = k; refreshUI(); }));
document.querySelectorAll('#presets .chip').forEach(b => b.addEventListener('click', () => { if (applyPreset(b.dataset.preset)) toast(b.dataset.preset); }));
document.querySelectorAll('#time [data-speed]').forEach(b => b.addEventListener('click', () => setSpeed(+b.dataset.speed)));
$('pause').addEventListener('click', togglePause);
$('snap').addEventListener('click', doSnap); $('restore').addEventListener('click', doRestore); $('reset').addEventListener('click', doReset);
$('attract').addEventListener('click', () => (attract.on ? stopAttract() : startAttract()));
$('mute').addEventListener('click', toggleMute);
$('brush').addEventListener('input', (e) => { brushCm = parseFloat(e.target.value); $('brushOut').textContent = brushCm + ' cm'; });

// ---------------------------------------------------------------- let it run: a slow tour while everything grows, then begin again
const attract = { on: false, t: 0, leg: -1, total: 200 };
function startAttract() {
  attract.on = true; attract.t = 0; attract.leg = -1; document.body.classList.add('attract'); $('attract').setAttribute('aria-pressed', true);
  S.forEach(reset); setSpeed(8); setFocus(-1); setTool('look'); toast('Let it run', 3000);
}
function stopAttract() { if (!attract.on) return; attract.on = false; document.body.classList.remove('attract'); $('attract').setAttribute('aria-pressed', false); setSpeed(1); }
function updateAttract(dt) {
  if (!attract.on) return;
  attract.t += dt;
  const legLen = 26, intro = 14, leg = attract.t < intro ? -1 : Math.floor((attract.t - intro) / legLen);
  if (attract.t > attract.total - 2) $('fade').classList.add('on');
  if (attract.t > attract.total) { S.forEach(reset); attract.t = 0; attract.leg = -2; setFocus(-1); setTimeout(() => $('fade').classList.remove('on'), 300); return; }
  if (leg !== attract.leg) {
    attract.leg = leg;
    const order = [0, 5, 1, 3, 2, 4];
    if (leg < 0 || leg >= 7) setFocus(-1); else if (leg === 6) setFocus(-1); else setFocus(order[leg]);
  }
  goal.az += dt * (focus < 0 ? 0.05 : 0.11);
  if (focus >= 0) {
    const ph = ((attract.t - intro) % legLen) / legLen;
    goal.dist = ph < 0.4 ? 1.7 : ph < 0.85 ? 0.42 : 1.5; goal.el = 0.1 + 0.25 * Math.sin(ph * Math.PI);
    macro = goal.dist < 0.5;
  }
}

// ---------------------------------------------------------------- frame
let hudT = 0, fps = 60, lastT = performance.now(), stepRate = 0, lastSteps = 0, timeS = 0;
function frame(dt) {
  frameNo++; timeS += dt;
  updateAttract(dt);
  simulate();
  if (frameNo % 5 === 0) probe();
  updateCamera(dt);
  // which meshes to draw, and the uniforms that follow the sculptures
  let act = 0, near = 0;
  for (const s of S) {
    const d = camera.position.distanceTo(s.centre), far = quality === 'high' && d > 5;     // the fine mesh carries the growth; only the heaviest setting swaps it out across the room
    s.sc.fine.visible = !far; s.sc.lod.visible = far;
    const hasSeg = s.stats.segs > 0 || s.live.hy;
    s.hy.near.visible = hasSeg && d < 3.6; s.hy.far.visible = hasSeg && d >= 3.6;
    s.hy.near.count = s.hy.far.count = clamp(Math.ceil(s.stats.segs) + (s.live.hy ? 600 : 0), 1, sim.SEGS);
    s.hy.blooms.visible = s.stats.fruits > 0; s.hy.blooms.count = clamp(Math.ceil(s.stats.fruits) + 8, 1, FRUITS);
    s.hy.u.step.value = s.step;
    const st = s.stats, tr = st.trail[0] + st.trail[1] + st.trail[2];
    const g = room.glow[s.i];
    C3.set(s.p.slime.colors[0]).multiplyScalar(Math.min(1, tr * 0.25) * (s.on.slime ? 1 : 0.3));
    g.x = C3.r; g.y = C3.g; g.z = C3.b;
    C3.set(s.p.rd.glowCol).multiplyScalar(Math.min(1, st.v * 6)); g.x += C3.r; g.y += C3.g; g.z += C3.b;
    C3.set(s.p.hy.glowCol).multiplyScalar(Math.min(1, st.segs / 20000)); g.x += C3.r; g.y += C3.g; g.z += C3.b;
    g.w = 1;
    const w = 1 / (1 + d * d * 0.5), a = Math.min(1, st.act * 0.5 + st.rdAct * 220 + st.tips / 900);
    act += a * w * (paused ? 0 : 1); near = Math.max(near, 1 / (1 + d * 1.5));
  }
  const fs = focus >= 0 ? S[focus] : null;
  if (fs && fs.lampOn) {
    lampOrb.visible = true; lampOrb.position.copy(fs.lampLocal).applyMatrix4(fs.root.matrixWorld);
    room.lamp.position.copy(lampOrb.position); room.lamp.intensity = 0.55;
  } else { lampOrb.visible = false; room.lamp.intensity = 0; }
  sound.update(dt, clamp(act * (0.5 + Math.min(4, speed) * 0.25), 0, 1), near);
  pipeline.render();
}
function hud(dt) {
  hudT += dt; if (hudT < 0.25) return;
  stepRate += ((simSteps - lastSteps) / hudT - stepRate) * 0.5; lastSteps = simSteps; hudT = 0;
  const s = focus >= 0 ? S[focus] : null;
  const segs = S.reduce((a, q) => a + q.stats.segs, 0), fr = S.reduce((a, q) => a + q.stats.fruits, 0);
  let line = `<b>${(sim.NA / 1e6).toFixed(sim.NA % 1e6 ? 1 : 0)}M</b> agents · <b>${(sim.NV / 1e6).toFixed(2)}M</b> vertices · <b>${Math.round(segs).toLocaleString()}</b> hyphal segments · <b>${Math.round(fr)}</b> blooms`;
  if (s) line += `<br>${s.name}: <b>${Math.round(s.stats.cover * 100)}%</b> overgrown · step <b>${s.step.toLocaleString()}</b> · <b>${Math.round(s.stats.tips)}</b> growing tips`;
  line += `<br><b>${Math.round(stepRate)}</b> steps/s · <b>${fps.toFixed(0)}</b> fps`;
  $('stats').innerHTML = line;
  $('stepOut').textContent = paused ? 'held' : speed + '×';
}

// ---------------------------------------------------------------- begin
S.forEach(reset);
setFocus(-1, true); setTool('look'); refreshUI();
updateCamera(0.016);
let ready = false, started = false, warm = 0;
function begin() {
  if (started) return; started = true;
  sound.start(); $('title').classList.add('gone'); document.body.classList.remove('intro'); canvas.focus();
}
$('go').addEventListener('click', begin);
renderer.setAnimationLoop(() => {
  const now = performance.now(), raw = (now - lastT) / 1000; lastT = now;
  const dt = Math.min(raw, 0.05);
  if (raw > 0 && raw < 0.5) fps += (1 / raw - fps) * 0.05;
  frame(dt); hud(dt);
  if (!ready && ++warm > 3) {
    ready = true; $('go').disabled = false; $('go').textContent = 'Enter the gallery';
  }
});
if (qs.has('skip')) begin();

// ---------------------------------------------------------------- hooks for the preview card and for testing
window.__shot = async () => {
  pipeline.render();
  const c = document.createElement('canvas'); c.width = 960; c.height = 540;
  const g = c.getContext('2d'), sw = canvas.width, sh = canvas.height, k = Math.max(960 / sw, 540 / sh);
  g.drawImage(canvas, (sw - 960 / k) / 2, (sh - 540 / k) / 2, 960 / k, 540 / k, 0, 0, 960, 540);
  return new Promise(res => c.toBlob(res, 'image/jpeg', 0.9));
};
const sync = () => device.queue.onSubmittedWorkDone();
async function run(seconds = 1) {
  const n = Math.max(1, Math.round(seconds * 60)), t0 = performance.now();
  for (let i = 0; i < n; i++) { frame(1 / 60); if (i % 4 === 3) await sync(); }
  await sync();
  return (performance.now() - t0) / n;
}
async function timeKernel(s, list, reps = 8) {
  sim.select(s.i); applyParams(s); await sync();
  const t0 = performance.now();
  for (let k = 0; k < reps; k++) renderer.compute(list);
  await sync();
  return (performance.now() - t0) / reps;
}
window.__dbg = {
  run, S, sim, renderer, scene, cameraObj: camera, cam, goal, room, sound, PU, Q, pipeline, outs: { outPlain, outDof }, K, U, applyParams, batch,
  async info() {
    const a = await run(0.25), b = await run(0.25), c = await run(0.25);
    return { quality, agents: sim.NA, vertices: sim.NV, focus, speed, paused, macro, tool, activeSys, msPerFrame: +Math.min(a, b, c).toFixed(2), steps: S.map(s => s.step), pixels: [canvas.width, canvas.height], stats: S.map(s => ({ name: s.name, on: { ...s.on }, ...s.stats })) };
  },
  focus(i) { stopAttract(); setFocus(i == null ? -1 : i, true); return focus; },
  system(name, on) { if (!SYS.includes(name)) return false; activeSys = name; if (focus >= 0 && on !== undefined) { const b = document.querySelector(`#systems [data-sys=${name}]`); if (S[focus].on[name] !== !!on) { activeSys = name; b.click(); } } refreshUI(); return activeSys; },
  preset(name) { return applyPreset(name); },
  species(k) { activeSpecies = k; refreshUI(); },
  point(a, b, c) { const s = S[Math.max(0, focus)]; return c === undefined ? surfaceAt(s, a, b) : projectLocal(s, new THREE.Vector3(a, b, c)); },
  seed(a, b, c) {
    const s = S[Math.max(0, focus)], q = this.point(a, b, c), rad = brushCm / 100 / SCALE;
    s.on[activeSys] = true;
    if (activeSys === 'slime') { s.live.slime = true; s.brush = { mode: 1, pos: q, rad: rad * 0.6, species: Math.min(activeSpecies, s.p.slime.species - 1), amt: Math.min(0.2, 5000 * s.p.slime.species / s.lay.na), frames: 1 }; }
    else if (activeSys === 'rd') s.brush = { mode: 2, pos: q, rad: rad * 0.7, amt: 1, frames: 1 };
    else { s.live.hy = true; s.brush = { mode: 3, pos: q, rad, amt: 0.004, frames: 1 }; }
    batch(s, 4); refreshUI(); return q.toArray();
  },
  feed(a, b, c) { const s = S[Math.max(0, focus)], q = this.point(a, b, c); if (s.foods.length >= 8) s.foods.shift(); s.foods.push(q); syncFoods(s); return q.toArray(); },
  prune(a, b, c, rad = 0.05) { const s = S[Math.max(0, focus)], q = this.point(a, b, c); s.brush = { mode: 5, pos: q, rad, amt: 1, frames: 1 }; batch(s, 1); return q.toArray(); },
  light(a, b, c) { const s = S[Math.max(0, focus)]; if (a === false) { s.lampOn = false; return; } const q = this.point(a, b, c); s.lampLocal.copy(q).addScaledVector(normalLocal(s, q), 0.16); s.lampOn = true; return s.lampLocal.toArray(); },
  async steps(n = 100, i = focus) {                      // advance one sculpture (or all) by n steps, no rendering
    const list = i >= 0 ? [S[i]] : S;
    for (let k = 0; k < n; k += 8) { for (const s of list) batch(s, Math.min(8, n - k)); if ((k & 31) === 24) await sync(); }
    for (const s of list) { sim.select(s.i); applyParams(s); renderer.compute(K.kFinal); s.dirty = false; }
    await sync(); return list.map(s => s.step);
  },
  speed(x) { if (x === 0) { if (!paused) togglePause(); } else setSpeed(x); return speed; },
  camera(az, el, dist, snapNow = true) { if (az != null) goal.az = az; if (el != null) goal.el = el; if (dist != null) goal.dist = dist; if (snapNow) { cam.az = goal.az; cam.el = goal.el; cam.dist = goal.dist; cam.target.copy(goal.target); } },
  macro(on = true, a, b, c) { let at; if (a !== undefined && focus >= 0) at = this.point(a, b, c).applyMatrix4(S[focus].root.matrixWorld); setMacro(on, at); cam.dist = goal.dist; cam.az = goal.az; cam.el = goal.el; cam.target.copy(goal.target); return macro; },
  reset(i = focus) { if (i < 0) S.forEach(reset); else reset(S[i]); },
  snapshot() { doSnap(); }, restore() { doRestore(); },
  attract(on = true) { on ? startAttract() : stopAttract(); },
  async probe(i = Math.max(0, focus)) { while (probing) await sync(); const save = focus; probeTurn = i * 2; focus = -1; probe(); focus = save; while (probing) await new Promise(r => setTimeout(r, 5)); return S[i].stats; },
  async stats() {
    const s = S[Math.max(0, focus)], reps = 6;
    const ms = { fields: await timeKernel(s, [K.kDiffuse, K.kReact], reps), slime: await timeKernel(s, [K.kAgents], reps), hyphae: await timeKernel(s, [K.kTips], reps), finalize: await timeKernel(s, [K.kFinal], reps) };
    for (const q of S) await this.probe(q.i);
    const segs = S.reduce((a, q) => a + q.stats.segs, 0), fr = S.reduce((a, q) => a + q.stats.fruits, 0);
    return {
      agents: sim.NA, agentsHere: s.lay.na, vertices: sim.NV, verticesHere: s.lay.nv,
      growthSegments: segs, blooms: fr, growthVertices: Math.round(segs * 22 + fr * 310),
      msPerStep: Object.fromEntries(Object.entries(ms).map(([k, v]) => [k, +v.toFixed(3)])), sculpture: s.name,
    };
  },
  async read(name, offset, count) { const buf = await renderer.getArrayBufferAsync(sim.attr[name]); const A = name === 'dep' || name === 'cnt' || name === 'hash' || name === 'aux' ? Uint32Array : Float32Array; return Array.from(new A(buf, offset * 4, count)); },
};
