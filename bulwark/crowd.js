// Bulwark: drawing the horde (adapted from festival/crowd.js). Three instanced draws read the three
// lists the simulation fills each frame, through indirect draws so the counts never leave the GPU:
//   near    the full body, two clips blended, two bones per vertex
//   middle  the reduced body, one bone per vertex
//   far     a card with the figure drawn on it analytically (lying flat once they have fallen)
// Lighting is per vertex from the light field (braziers, torches, fire), its slope, the attacker's own
// torch, and the flames on them if they are burning. A fourth draw puts a flame on everyone alight.

import * as THREE from 'three/webgpu';
import {
  Fn, If, Discard, attribute, instanceIndex, positionGeometry, normalGeometry, texture, uniformArray, varyingProperty, screenCoordinate, interleavedGradientNoise,
  vec2, vec3, vec4, float, int, select, mix, clamp, max, min, abs, sin, cos, exp, floor, fract, dot, cross, normalize, length, smoothstep, cameraPosition, hash, uint,
} from 'three/tsl';
import { buildBody, bakeClips, FRAMES, ROWS, NB, B, PART, MAT, CLIP } from './rig.js';
import { env, sampleLit, sampleFlux, fogged, ambient } from './env.js';
import { SCRIPTED, NMAX } from './sim.js';

const fall = (hi, lo, x) => smoothstep(lo, hi, x).oneMinus();
const sel = (c, a, b) => select(c, typeof a === 'number' ? float(a) : a, typeof b === 'number' ? float(b) : b);
const qrot = (q, v) => v.add(cross(q.xyz, cross(q.xyz, v).add(v.mul(q.w))).mul(2));
const lin = (h) => { const c = new THREE.Color(h); return new THREE.Vector3(c.r, c.g, c.b); };

export function createCrowd(sim, scene, U) {
  const anim = bakeClips();
  const u = sim.u;
  // the horde's cloth: undyed wool, peat browns, rust, moss, slate; and the paint on their shields
  const CLOTH = uniformArray(['#5e4b38', '#6e5840', '#4f4b3e', '#7e6a52', '#5e4234', '#4b5240', '#4a4b4f', '#725c48'].map(lin), 'vec3');
  const PAINT = uniformArray(['#8a2a1c', '#b08a3a', '#1c1c1e', '#c9b89a', '#6a1e18'].map(lin), 'vec3');
  const HERO = uniformArray(['#2a4a9a', '#9a2430', '#3a7a4a', '#7a5aa0'].map(lin), 'vec3');

  const look = (a) => {
    const S = sim.seed.element(a), w = S.w, s = sim.helpers.look(w);
    const r = (k) => fract(s.mul(k).add(0.123));
    const hero = a.lessThan(SCRIPTED);
    const kind = sim.helpers.kindOf(w), torch = sim.helpers.torchOf(w).and(hero.not());
    const scale = sim.helpers.scaleOf(w, a);
    const style = floor(r(13.7).mul(5));
    const top = CLOTH.element(int(r(29.3).mul(8))).mul(r(47.9).mul(0.5).add(0.75));
    const bottom = CLOTH.element(int(r(97.1).mul(8))).mul(0.6);
    const heroC = HERO.element(int(a).mod(4));
    const accent = sel(hero, heroC, PAINT.element(int(r(61.7).mul(5))));
    const skin = mix(vec3(0.7, 0.48, 0.34), vec3(0.32, 0.19, 0.12), r(131.7).pow(1.3)).mul(sel(hero, 1.1, 0.85));
    const hair = mix(vec3(0.05, 0.035, 0.025), vec3(0.32, 0.16, 0.06), r(151.3).pow(2));
    const metal = sel(hero, vec3(0.75, 0.72, 0.66), mix(vec3(0.22, 0.22, 0.24), vec3(0.38, 0.33, 0.28), r(173.9)));
    return { S, w, hero, kind, torch, scale, style, top: sel(hero, vec3(0.5, 0.5, 0.52), top), bottom: sel(hero, heroC.mul(0.5), bottom), accent, skin, hair, metal, hatR: sel(hero, 0.1, r(57.3)), r2: r(83.1), r5: r(271.7) };
  };

  const vRow = (clip, row) => clip.mul(ROWS).add(row).add(0.5).div(anim.rows);
  const sampleBone = (clip, bone, uPhase) => ({
    q: texture(anim.tex, vec2(uPhase, vRow(clip, bone.mul(2)))).level(0),
    t: texture(anim.tex, vec2(uPhase, vRow(clip, bone.mul(2).add(1)))).level(0).xyz,
  });
  const fireCol = (t) => mix(vec3(1.0, 0.25, 0.04), vec3(1.0, 0.75, 0.3), t);

  function bodyMaterial(lod) {
    const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, fog: false });
    const vCol = varyingProperty('vec3', 'vCol'), vFade = varyingProperty('float', 'vFade');
    const skin = attribute('skin', 'vec4'), aux = attribute('aux', 'vec4');

    mat.positionNode = Fn(() => {
      const a = sim.lists[lod].element(instanceIndex).toConst();
      const P = sim.pos.element(a).toConst(), V = sim.vel.element(a).toConst(), Sm = sim.st.element(a).toConst(), X = sim.seed.element(a).toConst();
      const L = look(a);
      const clipA = floor(V.w.mod(32)).toConst(), clipB = floor(V.w.div(32)).toConst(), blend = Sm.z.toConst();
      const uPh = V.z.add(0.5 / FRAMES).toConst();
      const out = vec3(0, -500, 0).toVar();
      const pid = aux.w, st = L.style, hr = L.hatR;
      const robe = st.equal(0).or(st.equal(3));
      let vis = float(1);
      const part = (id, cond) => { vis = sel(abs(pid.sub(id)).lessThan(0.5), sel(cond, 1, 0), vis); };
      part(PART.robe, robe.and(L.hero.not())); part(PART.tails, st.equal(1).or(st.equal(4)).or(L.hero));
      part(PART.hat, hr.lessThan(0.28)); part(PART.cap, hr.greaterThan(0.28).and(hr.lessThan(0.55)));
      part(PART.bun, hr.greaterThan(0.55).and(hr.lessThan(0.78))); part(PART.longHair, hr.greaterThan(0.78).and(hr.lessThan(0.92)));
      part(PART.scarf, L.r2.greaterThan(0.72).or(L.hero)); part(PART.cape, L.kind.equal(1).or(L.r2.lessThan(0.12)).or(L.hero));
      part(PART.shield, L.torch.not().and(L.r5.lessThan(0.72)).and(L.hero.not())); part(PART.beard, L.r5.greaterThan(0.45));
      part(PART.lantern, L.torch);

      const camD = length(vec3(P.x, P.y.add(0.9), P.z).sub(u.cam)).toConst();
      const s0 = smoothstep(u.d0, u.d0.mul(1.15), camD), s1 = smoothstep(u.d1, u.d1.mul(1.15), camD);
      vFade.assign(lod === 0 ? s0.oneMinus() : s0.mul(s1.oneMinus()));
      vCol.assign(vec3(0));

      If(vis.greaterThan(0.5), () => {
        const p = positionGeometry.add(vec3(aux.x, 0, aux.z).mul(sel(L.kind.equal(1), 0.06, 0.0))).toVar();
        const n = normalGeometry.toVar();
        const bone = (b) => {
          const A = sampleBone(clipA, b, uPh);
          const q = A.q.toVar(), t = A.t.toVar();
          If(blend.lessThan(0.995), () => {
            const Bq = sampleBone(clipB, b, uPh);
            const qb = Bq.q.mul(sel(dot(A.q, Bq.q).lessThan(0), -1, 1));
            q.assign(mix(qb, A.q, blend)); t.assign(mix(Bq.t, A.t, blend));
          });
          return { q: normalize(q), t };
        };
        const b0 = bone(skin.x);
        const sp = qrot(b0.q, p).add(b0.t).toVar();
        const sn = qrot(b0.q, n).toVar();
        if (lod === 0) {
          If(skin.z.lessThan(0.995), () => {
            const b1 = bone(skin.y);
            sp.assign(mix(qrot(b1.q, p).add(b1.t), sp, skin.z));
            sn.assign(normalize(mix(qrot(b1.q, n), sn, skin.z)));
          });
        }
        const lrow = float(NB * 2);
        const lanA = texture(anim.tex, vec2(uPh, vRow(clipA, lrow))).level(0).xyz, lanB = texture(anim.tex, vec2(uPh, vRow(clipB, lrow))).level(0).xyz;
        const lan = mix(lanB, lanA, blend).toConst();

        const ch = cos(P.w), sh = sin(P.w);
        const turn = (v) => vec3(v.x.mul(ch).add(v.z.mul(sh)), v.y, v.z.mul(ch).sub(v.x.mul(sh)));
        const wp = turn(sp.mul(L.scale)).add(vec3(P.x, P.y, P.z)).toConst();
        const wn = normalize(turn(sn)).toConst();

        const m = skin.w;
        const is = (id) => abs(m.sub(id)).lessThan(0.5);
        let alb = L.top;
        alb = sel(is(MAT.skin), L.skin, alb); alb = sel(is(MAT.hair), L.hair, alb); alb = sel(is(MAT.bottom), L.bottom, alb);
        alb = sel(is(MAT.shoe), vec3(0.07, 0.045, 0.03), alb); alb = sel(is(MAT.accent), L.accent, alb); alb = sel(is(MAT.hat), L.metal, alb);
        alb = sel(is(MAT.dark), vec3(0.02), alb); alb = sel(is(MAT.robe), sel(robe, L.accent.mul(0.55), L.bottom), alb);

        const F = sampleLit(wp.xz).rgb, Xf = sampleFlux(wp.xz);
        const fl = length(Xf.xy);
        const ldir = normalize(vec3(Xf.x, mix(1.2, 0.35, fl), Xf.y));
        const wrap = clamp(dot(wn, ldir).mul(0.62).add(0.48), 0.05, 1.1);
        const heightK = mix(1.0, 0.75, smoothstep(0.2, 1.7, sp.y));
        const lit = F.mul(wrap).mul(heightK).mul(env.lightK).add(ambient(wn, wp)).toVar();
        const dl = lan.sub(sp), d2 = dot(dl, dl);
        const flick = sin(env.time.mul(13).add(L.r2.mul(80))).mul(0.15).add(sin(env.time.mul(29).add(L.r5.mul(31))).mul(0.08)).add(1);
        const own = clamp(dot(sn, dl.div(max(length(dl), 1e-3))).mul(0.65).add(0.4), 0, 1).div(d2.mul(2.5).add(0.15)).mul(sel(L.torch, 0.35, 0)).mul(flick);
        lit.addAssign(vec3(1.0, 0.55, 0.2).mul(own));
        // the champions catch the light: a cold rim so they read in the press
        const view = normalize(cameraPosition.sub(wp));
        const rim = clamp(dot(wn, view).oneMinus(), 0, 1).pow(2).mul(sel(L.hero, 1.6, 0.55));
        const burnK = X.x.toConst();
        const col = alb.mul(lit).add(vec3(0.55, 0.7, 1.0).mul(rim).mul(sel(L.hero, 0.35, env.moon.x.mul(0.9)))).toVar();
        col.addAssign(fireCol(sin(env.time.mul(17).add(sp.y.mul(6))).mul(0.5).add(0.5)).mul(burnK.mul(burnK).mul(smoothstep(0.2, 1.6, sp.y).mul(0.8).add(0.3)).mul(1.4)));
        col.assign(sel(is(MAT.paper), vec3(1.0, 0.6, 0.22).mul(flick).mul(mix(3.2, 1.2, smoothstep(0.45, 0.85, sp.y.sub(lan.y).add(0.62)))), col));
        // the fallen are darker, the pile takes their colour
        col.mulAssign(sel(Sm.x.greaterThan(4.5), 0.55, 1));
        vCol.assign(fogged(col, length(wp.sub(cameraPosition))));
        out.assign(wp);
      });
      return out;
    })();

    mat.colorNode = Fn(() => {
      const n = interleavedGradientNoise(screenCoordinate.xy);
      Discard((lod === 0 ? n : n.oneMinus()).greaterThan(vFade));
      return vCol;
    })();
    return mat;
  }

  const meshes = [];
  for (const lod of [0, 1]) {
    const geo = buildBody(lod);
    const d = sim.draws[lod].attr; d.array[0] = geo.index.count; d.needsUpdate = true;
    geo.setIndirect(d);
    const mesh = new THREE.Mesh(geo, bodyMaterial(lod));
    mesh.frustumCulled = false; mesh.name = 'horde' + lod;
    scene.add(mesh); meshes.push(mesh);
  }

  // ---- far: a card with a small figure drawn on it
  {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    const d = sim.draws[2].attr; d.array[0] = 6; d.needsUpdate = true; geo.setIndirect(d);
    const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, fog: false });
    const vUV = varyingProperty('vec2', 'vUV'), vFade = varyingProperty('float', 'vFadeF'), vTop = varyingProperty('vec3', 'vTop'), vBot = varyingProperty('vec3', 'vBot');
    const vSkin = varyingProperty('vec3', 'vSkin'), vHair = varyingProperty('vec3', 'vHair'), vLan = varyingProperty('vec4', 'vLan'), vPose = varyingProperty('vec4', 'vPose'), vFog = varyingProperty('float', 'vFog');
    const WID = 0.3, TOP = 1.22;
    mat.positionNode = Fn(() => {
      const a = sim.lists[2].element(instanceIndex).toConst();
      const P = sim.pos.element(a).toConst(), V = sim.vel.element(a).toConst(), Sm = sim.st.element(a).toConst(), X = sim.seed.element(a).toConst();
      const L = look(a);
      const clip = floor(V.w.mod(32));
      const base = vec3(P.x, P.y, P.z);
      const toCam = u.cam.sub(base).toConst(), dist = length(toCam).toConst();
      const flat = normalize(vec3(toCam.x, 0, toCam.z));
      const right = vec3(flat.z, 0, flat.x.negate()).toVar();
      const elev = toCam.y.div(dist);
      const up = normalize(vec3(0, 1, 0).add(flat.mul(smoothstep(0.45, 0.95, elev).mul(1.6)))).toVar();
      // fallen: the card lies along the body on the ground
      const down = Sm.x.greaterThan(4.5).or(Sm.x.greaterThan(3.5).and(V.z.greaterThan(0.6)));
      If(down, () => {
        const hd = vec3(sin(P.w), 0, cos(P.w)).mul(sel(clip.equal(CLIP.die), -1, 1));
        up.assign(normalize(hd.add(vec3(0, 0.05, 0)))); right.assign(vec3(hd.z, 0, hd.x.negate()));
      });
      const hgt = L.scale.mul(1.76);
      const g = positionGeometry;
      const wp = base.add(right.mul(g.x.mul(WID).mul(hgt))).add(up.mul(g.y.mul(TOP).mul(hgt))).add(vec3(0, sel(down, 0.12, 0), 0));
      vUV.assign(vec2(g.x.mul(WID), g.y.mul(TOP)));
      vFade.assign(smoothstep(u.d1, u.d1.mul(1.15), length(base.add(vec3(0, 0.9, 0)).sub(u.cam))));
      const F = sampleLit(base.xz).rgb, Xf = sampleFlux(base.xz);
      const toward = clamp(dot(normalize(vec3(Xf.x, 0.6, Xf.y)), normalize(vec3(flat.x, 0.5, flat.z))).mul(0.5).add(0.62), 0.25, 1.1);
      const lit = F.mul(toward).mul(0.8).mul(env.lightK).add(ambient(normalize(vec3(flat.x, 0.6, flat.z)), base)).add(env.moon.mul(0.35)).mul(sel(down, 0.55, 1)).toConst();
      const robe = L.style.equal(0).or(L.style.equal(3));
      vTop.assign(L.top.mul(lit)); vBot.assign(sel(robe, L.accent.mul(0.55), L.bottom).mul(lit)); vSkin.assign(L.skin.mul(lit));
      vHair.assign(sel(L.hatR.lessThan(0.55), L.metal, sel(L.hatR.lessThan(0.78), L.accent.mul(0.55), L.hair)).mul(lit));
      const flick = sin(env.time.mul(13).add(L.r2.mul(80))).mul(0.15).add(1);
      vLan.assign(vec4(vec3(1.0, 0.58, 0.22).mul(flick).mul(sel(L.torch.and(Sm.x.lessThan(3.5)), 1, 0)), X.x));
      const up2 = clip.equal(CLIP.chop).or(clip.equal(CLIP.flail)).or(clip.equal(CLIP.cheer)).or(clip.equal(CLIP.climb));
      vPose.assign(vec4(sel(robe, 1, 0), sin(V.z.mul(6.2832)).mul(sel(clip.equal(CLIP.march).or(clip.equal(CLIP.run)).or(clip.equal(CLIP.flail)), 1, 0)), sel(up2, sin(V.z.mul(6.2832)).mul(0.5).add(0.5), 0), sel(L.hero, 1, 0)));
      vFog.assign(exp(dist.mul(env.fogK).negate()).oneMinus());
      return wp;
    })();
    mat.colorNode = Fn(() => {
      const n = interleavedGradientNoise(screenCoordinate.xy);
      Discard(n.greaterThan(vFade));
      const x = vUV.x, y = vUV.y, ax = abs(x);
      const robe = vPose.x, swing = vPose.y, armUp = vPose.z, hero = vPose.w;
      const head = length(vec2(x, y.sub(0.925)).mul(vec2(1, 0.92))).sub(0.07);
      const torso = max(ax.sub(mix(0.11, 0.09, smoothstep(0.52, 0.84, y))), max(float(0.5).sub(y), y.sub(0.86)));
      const skirt = max(ax.sub(mix(0.15, 0.1, smoothstep(0.25, 0.56, y))), max(float(0.28).sub(y), y.sub(0.56)));
      const lx = ax.sub(0.05).sub(swing.mul(x.sign()).mul(float(0.5).sub(y)).mul(0.16));
      const legs = max(abs(lx).sub(0.038), max(y.negate(), y.sub(0.54)));
      const lower = min(legs, skirt.add(robe.oneMinus().mul(0.06)));
      const arm = max(abs(x.add(0.11)).sub(0.03), max(mix(float(0.5), float(0.8), armUp).sub(y), y.sub(mix(float(0.86), float(1.15), armUp))));
      const shield = length(vec2(x.sub(0.14), y.sub(0.68))).sub(0.12).add(hero.mul(9));
      const body = min(min(head, torso), min(lower, min(arm, shield)));
      const lp2 = vec2(0.15, 1.0);
      const ld = length(vec2(x, y).sub(lp2));
      const lanOn = dot(vLan.rgb, vec3(1)).greaterThan(0.01);
      const lanBody = ld.sub(0.06);
      Discard(body.greaterThan(0).and(lanBody.greaterThan(0).or(lanOn.not())));
      const col = sel(y.greaterThan(0.86), sel(y.greaterThan(0.9), vHair, vSkin), sel(y.greaterThan(0.52), vTop, vBot)).toVar();
      col.assign(sel(shield.lessThan(0), vBot.mul(1.4), col));
      col.addAssign(vLan.rgb.mul(vTop.add(0.04)).mul(float(0.03).div(ld.mul(ld).add(0.015))));
      col.assign(sel(lanBody.lessThan(0).and(lanOn), vLan.rgb.mul(2.2), col));
      const bk = vLan.w;
      col.addAssign(fireCol(fract(y.mul(3).add(n))).mul(bk.mul(bk).mul(1.5)));
      col.addAssign(vec3(0.5, 0.65, 1.0).mul(hero).mul(0.15));
      return mix(col, env.fogCol, vFog);
    })();
    const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.name = 'hordeFar';
    scene.add(mesh); meshes.push(mesh);
  }

  // ---- flames on everyone who is alight
  {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    g.instanceCount = NMAX;
    const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide });
    const vUV = varyingProperty('vec2', 'vFlUV'), vK = varyingProperty('vec2', 'vFlK');
    mat.positionNode = Fn(() => {
      const a = instanceIndex;
      const P = sim.pos.element(a), Sm = sim.st.element(a), X = sim.seed.element(a);
      const o = vec3(0, -500, 0).toVar();
      vUV.assign(positionGeometry.xy); vK.assign(vec2(0));
      If(X.x.greaterThan(0.04).and(Sm.x.greaterThan(0.5)).and(Sm.x.lessThan(5.5)).and(a.lessThan(u.activeN)), () => {
        const h = hash(a.add(uint(5)));
        const dead = Sm.x.greaterThan(3.5);
        const c = vec3(P.x, P.y.add(sel(dead, 0.05, 0.25)), P.z);
        const s = X.x.mul(sel(dead, 0.75, 1.0)).mul(h.mul(0.4).add(0.8));
        const lick = sin(env.time.mul(h.mul(6).add(9)).add(h.mul(40))).mul(0.15).add(1);
        vK.assign(vec2(X.x, h));
        o.assign(c.add(U.camRight.mul(positionGeometry.x.mul(s).mul(0.55))).add(vec3(0, positionGeometry.y.mul(s).mul(sel(dead, 1.3, 2.3)).mul(lick), 0)));
      });
      return o;
    })();
    mat.colorNode = Fn(() => {
      const x = vUV.x, y = vUV.y, t = env.time, h = vK.y;
      const n1 = sin(y.mul(9).sub(t.mul(11)).add(x.mul(5)).add(h.mul(30))).mul(0.5).add(0.5);
      const w = mix(0.95, 0.12, y.pow(0.8)).mul(n1.mul(0.35).add(0.75));
      const shape = smoothstep(0, 0.35, w.sub(abs(x))).mul(fall(1.0, 0.55, y)).mul(smoothstep(0, 0.12, y));
      const core = smoothstep(0.2, 0.7, w.sub(abs(x)).mul(1.5)).mul(fall(0.7, 0.1, y));
      return mix(vec3(1.0, 0.22, 0.03), vec3(1.0, 0.82, 0.4), core).mul(shape).mul(vK.x.mul(2.2));
    })();
    const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = 8; mesh.name = 'hordeFlames';
    scene.add(mesh); meshes.push(mesh);
  }

  return { meshes, anim };
}
