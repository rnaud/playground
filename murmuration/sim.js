// Murmuration: the flock, simulated on the GPU.
//
// Neighbours are never searched for. Every frame the birds are binned into a 3D grid (atomic adds of
// count and momentum), the grid is smoothed into density, mean-velocity and density-gradient fields,
// and each bird reads those fields at its own position (trilinear, 8 cells). Alignment is the pull to
// the local mean velocity, cohesion and separation are a climb up or down the density gradient towards
// a preferred density. A damped wave equation runs on the same grid, only where there are birds: the
// falcon (or a click) excites it, and the alarm travels through the flock several times faster than a
// starling flies. Birds that feel it bank, speed up and turn away, which is the dark ripple you see.

import * as THREE from 'three/webgpu';
import {
  Fn, If, Loop, instancedArray, instanceIndex, uniform, struct, int, uint, ivec3, vec2, vec3, vec4, float,
  atomicAdd, atomicLoad, atomicStore, clamp, max, min, mix, sin, cos, abs, exp, floor, atan, normalize, length, dot, cross,
  smoothstep, hash, saturate,
} from 'three/tsl';

export const GX = 128, GY = 64, GZ = 128, CELL = 10;
export const ORIGIN = new THREE.Vector3(-GX * CELL / 2, -20, -GZ * CELL / 2);
export const ROOST = new THREE.Vector3(150, 0, -40);          // the reed bed the flock sleeps in
const CELLS = GX * GY * GZ, CELL_VOL = CELL * CELL * CELL, FP = 256;   // fixed point for the atomic momentum sums
const PROBE_N = 768;

export function createSim(N) {
  // ---- birds: position.xyz + flap phase, velocity.xyz + agitation, aux (bank, landed, last wave, seed)
  const posA = new Float32Array(N * 4), velA = new Float32Array(N * 4), auxA = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) {
    const a = Math.random() * Math.PI * 2, r = 70 + 250 * Math.sqrt(Math.random()), o = i * 4;
    posA[o] = Math.cos(a) * r - 40; posA[o + 1] = 150 + (Math.random() - 0.5) * 90 + Math.sin(a * 2) * 40; posA[o + 2] = Math.sin(a) * r * 0.7;
    posA[o + 3] = Math.random() * 6.283;
    velA[o] = -Math.sin(a) * 13; velA[o + 1] = (Math.random() - 0.5) * 2; velA[o + 2] = Math.cos(a) * 13;
    auxA[o + 3] = Math.random();
  }
  const pos = instancedArray(posA, 'vec4').setName('birdPos');
  const vel = instancedArray(velA, 'vec4').setName('birdVel');
  const aux = instancedArray(auxA, 'vec4').setName('birdAux');

  // ---- grid
  const cellStruct = struct({ x: { type: 'int', atomic: true }, y: { type: 'int', atomic: true }, z: { type: 'int', atomic: true }, n: { type: 'int', atomic: true } });
  const cells = instancedArray(CELLS, cellStruct).setName('cells');
  const raw = instancedArray(CELLS, 'vec4').setName('rawField');      // momentum sum, count
  const field = instancedArray(CELLS, 'vec4').setName('field');       // momentum density, bird density
  const grad = instancedArray(CELLS, 'vec4').setName('gradField');    // density gradient, alarm wave
  const wave = instancedArray(CELLS, 'vec2').setName('wave');         // alarm now, alarm one step ago
  const probe = instancedArray(4, 'vec4').setName('probe');

  const u = {
    dt: uniform(1 / 60), time: uniform(0),
    rho0: uniform(N / (28e6 * (N / 1e6) ** 0.6)),                        // preferred density, birds per cubic metre
    speed: uniform(13),
    align: uniform(1.3), coh: uniform(60), cohIn: uniform(0.14), cohMax: uniform(5), flat: uniform(2.0), noise: uniform(4.0), jitter: uniform(1.6),
    attr: uniform(new THREE.Vector3(0, 160, 0)), attrK: uniform(3.0), swirl: uniform(1),
    yMin: uniform(45), yMax: uniform(400),
    pred: uniform(new THREE.Vector3(0, -500, 0)), predVel: uniform(new THREE.Vector3(0, 0, 1)), predPower: uniform(0), predR: uniform(45),
    pulse: uniform(new THREE.Vector3(0, -500, 0)), pulsePower: uniform(0),
    waveK: uniform(0.0136), waveDamp: uniform(0.99), waveGain: uniform(1.0), frontGain: uniform(0.12), waveForce: uniform(16),
    roost: uniform(0), launch: uniform(-1), cam: uniform(new THREE.Vector3()), probeAt: uniform(new THREE.Vector3()),
  };
  const uOrigin = vec3(ORIGIN.x, ORIGIN.y, ORIGIN.z);
  const gMax = ivec3(GX - 1, GY - 1, GZ - 1);
  const cellIndex = (c) => { const k = clamp(c, ivec3(0), gMax); return k.x.add(k.y.mul(int(GX))).add(k.z.mul(int(GX * GY))); };

  // ---- 1. bin the birds
  const deposit = Fn(() => {
    If(aux.element(instanceIndex).y.lessThan(0.5), () => {
      const c = ivec3(floor(pos.element(instanceIndex).xyz.sub(uOrigin).div(CELL))).toConst();
      const cell = cells.element(cellIndex(c));
      const v = vel.element(instanceIndex).xyz.mul(FP).toConst();
      atomicAdd(cell.get('x'), int(v.x));
      atomicAdd(cell.get('y'), int(v.y));
      atomicAdd(cell.get('z'), int(v.z));
      atomicAdd(cell.get('n'), int(1));
    });
  })().compute(N).setName('deposit');

  // ---- 2. atomics to floats, clear them, and step the wave's history
  const resolve = Fn(() => {
    const cell = cells.element(instanceIndex);
    const m = vec3(float(atomicLoad(cell.get('x'))), float(atomicLoad(cell.get('y'))), float(atomicLoad(cell.get('z')))).div(FP);
    raw.element(instanceIndex).assign(vec4(m, float(atomicLoad(cell.get('n')))));
    atomicStore(cell.get('x'), int(0)); atomicStore(cell.get('y'), int(0)); atomicStore(cell.get('z'), int(0)); atomicStore(cell.get('n'), int(0));
    const was = wave.element(instanceIndex).x.toVar();
    wave.element(instanceIndex).assign(vec2(grad.element(instanceIndex).w, was));
  })().compute(CELLS).setName('resolve');

  // ---- 3. smooth into fields (3x3x3 tent), take the density gradient, advance the alarm wave
  const tent = (d) => (d === 0 ? 0.5 : 0.25);
  const blur = Fn(() => {
    const i = int(instanceIndex);
    const c = ivec3(i.mod(int(GX)), i.div(int(GX)).mod(int(GY)), i.div(int(GX * GY))).toConst();
    const S = vec4(0).toVar(), G = vec3(0).toVar();
    for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const r = raw.element(cellIndex(c.add(ivec3(dx, dy, dz)))).toConst();
      S.addAssign(r.mul(tent(dx) * tent(dy) * tent(dz)));
      if (dx) G.x.addAssign(r.w.mul(dx * tent(dy) * tent(dz)));
      if (dy) G.y.addAssign(r.w.mul(dy * tent(dx) * tent(dz)));
      if (dz) G.z.addAssign(r.w.mul(dz * tent(dx) * tent(dy)));
    }
    const rho = S.w.div(CELL_VOL).toConst();
    field.element(instanceIndex).assign(vec4(S.xyz.div(CELL_VOL), rho));

    const w = wave.element(instanceIndex).toConst(), a = w.x, ap = w.y;
    const sum = float(0).toVar();
    for (const d of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) sum.addAssign(wave.element(cellIndex(c.add(ivec3(...d)))).x);
    const an = a.add(a.sub(ap).mul(u.waveDamp)).add(sum.sub(a.mul(6)).mul(u.waveK)).toVar();
    const inFlock = smoothstep(0, u.rho0.mul(0.03), rho);
    an.mulAssign(mix(0.86, 0.9985, inFlock));
    const wp = vec3(c).add(0.5).mul(CELL).add(uOrigin).toConst();
    const d1 = wp.sub(u.pred), d2 = wp.sub(u.pulse);
    const r1 = u.predR.mul(0.8);
    an.addAssign(exp(dot(d1, d1).div(r1.mul(r1)).negate()).mul(u.predPower).mul(sin(u.time.mul(3.9))).mul(u.dt).mul(5).mul(inFlock));
    an.addAssign(exp(dot(d2, d2).div(900).negate()).mul(u.pulsePower).mul(u.dt).mul(9).mul(inFlock));
    grad.element(instanceIndex).assign(vec4(G.div(2 * CELL * CELL_VOL), clamp(an, -2.5, 2.5)));
  })().compute(CELLS).setName('fields');

  // trilinear read of both field buffers at a world position
  const sample = (p) => {
    const g = p.sub(uOrigin).div(CELL).sub(0.5).toVar();
    const b = floor(g).toVar(), f = g.sub(b).toVar(), bi = ivec3(b).toVar();
    const F = vec4(0).toVar(), Gd = vec4(0).toVar();
    for (let dz = 0; dz < 2; dz++) for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
      const w = (dx ? f.x : f.x.oneMinus()).mul(dy ? f.y : f.y.oneMinus()).mul(dz ? f.z : f.z.oneMinus());
      const idx = cellIndex(bi.add(ivec3(dx, dy, dz))).toConst();
      F.addAssign(field.element(idx).mul(w)); Gd.addAssign(grad.element(idx).mul(w));
    }
    return { F, Gd };
  };

  // ---- 4. fly
  const update = Fn(() => {
    const P4 = pos.element(instanceIndex).toVar(), V4 = vel.element(instanceIndex).toVar(), A4 = aux.element(instanceIndex).toVar();
    const p = P4.xyz.toVar(), v = V4.xyz.toVar(), phase = P4.w.toVar(), ag = V4.w.toVar();
    const bank = A4.x.toVar(), landed = A4.y.toVar(), wprev = A4.z.toVar(), seed = A4.w.toConst();
    const dt = u.dt;
    const toR = vec3(ROOST.x, 0, ROOST.z).sub(p).toVar(); toR.y.assign(0);
    const dR = length(toR).max(0.01).toConst();

    If(landed.greaterThan(0.5), () => {
      // asleep in the reeds, until the next evening lifts the flock off in a spreading wave
      p.y.assign(mix(p.y, seed.mul(1.4).add(0.5), dt.mul(2).min(1)));
      v.mulAssign(exp(dt.mul(-4)));
      ag.assign(0);
      If(u.launch.greaterThan(seed.mul(5).add(dR.mul(0.035))), () => {
        landed.assign(0);
        const a = hash(instanceIndex.add(uint(977))).mul(6.283);
        v.assign(vec3(cos(a).mul(4), seed.mul(4).add(7), sin(a).mul(4)).add(normalize(u.attr.sub(p)).mul(6)));
        ag.assign(0.8);
      });
    }).Else(() => {
      const { F, Gd } = sample(p);
      const rho = F.w.toConst(), acc = vec3(0).toVar();
      const speed = length(v).max(0.01).toConst(), fwd = v.div(speed).toConst();

      // alignment: towards the mean velocity of the birds around
      const avgV = F.xyz.div(max(rho, 1e-6));
      acc.addAssign(avgV.sub(v).mul(u.align).mul(smoothstep(0, u.rho0.mul(0.04), rho)));

      // cohesion and separation: up the density gradient when sparse, down it when crowded
      const kk = rho.div(u.rho0).oneMinus().toConst();
      const k = max(kk, 0).mul(u.cohIn).add(clamp(kk, -3, 0));
      const fd = Gd.xyz.div(rho.add(u.rho0.mul(0.08))).mul(k).mul(u.coh).toVar();
      fd.y.mulAssign(u.flat);
      fd.mulAssign(min(1, u.cohMax.div(length(fd).max(1e-4))));
      acc.addAssign(fd);

      // slow divergence-free air, two scales: this is what stretches and folds the sheet
      const q = p.mul(0.0052), t = u.time.mul(0.12);
      const n1 = vec3(
        sin(q.y.mul(2.3).add(t)).add(sin(q.z.mul(1.7).sub(t.mul(1.3)))),
        sin(q.z.mul(1.9).add(t.mul(0.8))).add(sin(q.x.mul(2.1).add(t.mul(1.1)))).mul(0.55),
        sin(q.x.mul(1.6).sub(t.mul(0.9))).add(sin(q.y.mul(2.9).add(t.mul(1.2)))));
      const q2 = p.mul(0.019), t2 = u.time.mul(0.31);
      const n2 = vec3(sin(q2.y.add(t2)).mul(sin(q2.z.mul(1.3).sub(t2))), sin(q2.z.sub(t2.mul(0.7))).mul(sin(q2.x.mul(1.2).add(t2))).mul(0.6), sin(q2.x.add(t2.mul(1.4))).mul(sin(q2.y.mul(1.1).sub(t2))));
      acc.addAssign(n1.add(n2.mul(0.8)).mul(u.noise));

      // the place the flock is drawn to wanders; birds far from it turn back, with a little shared swirl
      const toA = u.attr.sub(p).toConst(), dA = length(toA).max(1).toConst();
      const pull = smoothstep(40, 380, dA).mul(1.5).add(0.15).add(clamp(dA.sub(380).div(160), 0, 2));
      acc.addAssign(toA.div(dA).mul(vec3(1, 1.7, 1)).mul(pull).mul(u.attrK));
      acc.addAssign(cross(vec3(0, 1, 0), toA.div(dA)).mul(u.swirl).mul(smoothstep(30, 200, dA)).mul(1.3));

      // altitude and the edge of the marsh
      acc.y.addAssign(smoothstep(u.yMin.add(35), u.yMin.sub(5), p.y).mul(11).sub(smoothstep(u.yMax.sub(50), u.yMax.add(20), p.y).mul(11)));
      const rh = length(p.xz).max(1).toConst();
      const edge = smoothstep(430, 570, rh).mul(13);
      acc.x.subAssign(p.x.div(rh).mul(edge)); acc.z.subAssign(p.z.div(rh).mul(edge));

      // the falcon, close: get out of its way, sideways off its line of flight
      const dp = p.sub(u.pred).toConst(), dpl = length(dp).max(0.1).toConst();
      const near = smoothstep(u.predR, u.predR.mul(0.2), dpl).mul(u.predPower).toConst();
      const pv = normalize(u.predVel.add(vec3(0, 1e-4, 0)));
      const lateral = dp.sub(pv.mul(dot(dp, pv)));
      const flee = normalize(dp.div(dpl).add(normalize(lateral.add(vec3(1e-4, 0, 0))).mul(0.9)));
      acc.addAssign(flee.mul(near).mul(34));

      // the alarm wave: felt as it arrives, and it leaves the bird agitated for a moment
      const wv = Gd.w.toConst();
      const exc = saturate(smoothstep(0.1, 0.8, abs(wv).mul(u.waveGain)).add(abs(wv.sub(wprev)).div(dt.max(1e-3)).mul(u.frontGain))).toConst();
      wprev.assign(wv);
      ag.assign(max(ag.mul(exp(dt.mul(-2.2))), max(exc, saturate(near))));
      const src = mix(u.pulse, u.pred, saturate(u.predPower.mul(4)));
      acc.addAssign(normalize(p.sub(src)).mul(exc).mul(u.waveForce));

      // each bird's own restlessness
      const jt = floor(u.time.mul(1.7).add(seed.mul(9))).toUint();
      const hs = instanceIndex.mul(uint(3)).add(jt.mul(uint(7919)));
      acc.addAssign(vec3(hash(hs), hash(hs.add(uint(1))), hash(hs.add(uint(2)))).sub(0.5).mul(2).mul(u.jitter));

      // evening: spiral in over the reed bed, then pour down the middle of it
      If(u.roost.greaterThan(0.001), () => {
        const inward = toR.div(dR);
        acc.addAssign(inward.mul(u.roost).mul(smoothstep(25, 220, dR)).mul(7));
        const col = smoothstep(150, 50, dR);
        acc.y.subAssign(u.roost.mul(col).mul(9).mul(smoothstep(0.35, 0.7, u.roost)));
        If(p.y.lessThan(5).and(dR.lessThan(190)).and(u.roost.greaterThan(0.45)), () => { landed.assign(1); });
      });

      // bank into the turn (and flare when alarmed): this is what flashes the wings at the viewer
      const right = normalize(cross(fwd, vec3(0, 1, 0)).add(vec3(1e-5, 0, 0)));
      const lat = dot(acc, right);
      const want = clamp(atan(lat.div(9.8)).mul(1.15).add(sin(phase.mul(0.13).add(seed.mul(40))).mul(ag).mul(0.9)), -1.45, 1.45);
      bank.assign(mix(bank, want, dt.mul(6).min(1)));

      v.addAssign(acc.mul(dt));
      const sp = length(v).max(0.01).toConst();
      const target = u.speed.mul(seed.mul(0.16).add(0.92)).mul(ag.mul(0.6).add(1));
      const nsp = mix(sp, target, dt.mul(2.5).min(1)).toConst();
      v.assign(v.div(sp).mul(nsp));
      v.y.assign(clamp(v.y, nsp.mul(-0.6), nsp.mul(0.5)));
      p.addAssign(v.mul(dt));
      p.assign(clamp(p, uOrigin.add(CELL * 1.5), uOrigin.add(vec3(GX, GY, GZ).mul(CELL)).sub(CELL * 1.5)));
      p.y.assign(max(p.y, 1.5));
      phase.assign(phase.add(dt.mul(seed.mul(14).add(62).add(ag.mul(34)))).mod(628.318));
    });

    pos.element(instanceIndex).assign(vec4(p, phase));
    vel.element(instanceIndex).assign(vec4(v, ag));
    aux.element(instanceIndex).assign(vec4(bank, landed, wprev, seed));
  })().compute(N).setName('fly');

  // ---- a few numbers for the CPU: where the flock is, how dense it is at the falcon and at the camera
  const stride = Math.max(1, Math.floor(N / PROBE_N));
  const probeK = Fn(() => {
    const sum = vec3(0).toVar(), cnt = float(0).toVar(), top = float(0).toVar();
    Loop({ start: uint(0), end: uint(PROBE_N), type: 'uint', condition: '<' }, ({ i }) => {
      const j = i.mul(uint(stride));
      If(aux.element(j).y.lessThan(0.5), () => { const q = pos.element(j).xyz; sum.addAssign(q); cnt.addAssign(1); top.assign(max(top, q.y)); });
    });
    const c = sum.div(max(cnt, 1)).toConst();
    const dev = float(0).toVar();
    Loop({ start: uint(0), end: uint(PROBE_N), type: 'uint', condition: '<' }, ({ i }) => {
      const j = i.mul(uint(stride));
      If(aux.element(j).y.lessThan(0.5), () => { dev.addAssign(length(pos.element(j).xyz.sub(c))); });
    });
    probe.element(0).assign(vec4(c, cnt.div(PROBE_N)));
    const a = sample(u.probeAt), b = sample(u.cam);
    probe.element(1).assign(vec4(a.F.w, b.F.w, length(b.F.xyz).div(max(b.F.w, 1e-6)), abs(b.Gd.w)));
    probe.element(2).assign(vec4(dev.div(max(cnt, 1)), top, abs(a.Gd.w), 0));
  })().compute(1).setName('probe');

  return { N, pos, vel, aux, u, probe, steps: [deposit, resolve, blur, update], probeK };
}
