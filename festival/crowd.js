// Festival: drawing the crowd. Three instanced draws read the three lists the simulation fills each
// frame (near, middle, far), each through an indirect draw so the instance count never leaves the GPU.
//   near    the full body, two clips blended, two bones per vertex, frames interpolated
//   middle  the reduced body, same skeleton and clips, one bone per vertex
//   far     a camera-facing card with the figure drawn on it analytically
// Bands overlap and cross-fade with complementary screen-door dither. All lighting is done per vertex
// from the light field (what the lamps and everybody's lanterns add up to where this person stands),
// the direction that field slopes in, and the person's own lantern, which is what warms the face.

import * as THREE from 'three/webgpu';
import {
  Fn, If, Discard, attribute, instanceIndex, positionGeometry, normalGeometry, texture, uniformArray, varyingProperty, screenCoordinate, interleavedGradientNoise,
  vec2, vec3, vec4, float, int, select, mix, clamp, max, min, abs, sin, cos, exp, floor, fract, dot, cross, normalize, length, smoothstep, cameraPosition,
} from 'three/tsl';
import { buildBody, bakeClips, FRAMES, ROWS, NB, B, PART, MAT, CLIP } from './rig.js';
import { env, sampleLit, sampleFlux, fogged, ambient } from './env.js';
import { LANTERN_COLS } from './town.js';
import { SCRIPTED } from './sim.js';
const fall = (hi, lo, x) => smoothstep(lo, hi, x).oneMinus();          // 1 below lo, 0 above hi (smoothstep with its edges the wrong way round is undefined)

const sel = (c, a, b) => select(c, typeof a === 'number' ? float(a) : a, typeof b === 'number' ? float(b) : b);
const hsv = (h, s, v) => mix(vec3(1), clamp(abs(fract(h.add(vec3(0, 2 / 3, 1 / 3))).mul(6).sub(3)).sub(1), 0, 1), s).mul(v);
const qrot = (q, v) => v.add(cross(q.xyz, cross(q.xyz, v).add(v.mul(q.w))).mul(2));

export function createCrowd(sim, scene) {
  const anim = bakeClips();
  const HUES = uniformArray([0.01, 0.065, 0.115, 0.47, 0.6, 0.8, 0.3, 0.95], 'float');
  const LCOL = uniformArray(LANTERN_COLS.map((c) => new THREE.Vector3(c[0], c[1], c[2])), 'vec3');
  const u = sim.u;

  // everything that makes one person themselves, from one random number
  const look = (a) => {
    const S = sim.seed.element(a), s = S.z;
    const r = (k) => fract(s.mul(k));
    const kind = sim.helpers.kindOf(s), scale = sim.helpers.scaleOf(s);
    const style = floor(r(13.7).mul(5));
    const hue = HUES.element(int(r(29.3).mul(8))).add(r(211.3).sub(0.5).mul(0.05));
    const top = hsv(hue, r(47.9).mul(0.35).add(0.42), r(71.3).mul(0.36).add(0.16));
    const bottom = hsv(hue.add(r(97.1).mul(0.3).add(0.4)), 0.35, r(113.9).mul(0.14).add(0.05));
    const accent = hsv(hue.add(0.45), 0.75, 0.62);
    const skin = mix(vec3(0.82, 0.56, 0.4), vec3(0.3, 0.17, 0.1), r(131.7).pow(1.4));
    const hairT = r(151.3);
    const hair = sel(kind.equal(2), mix(vec3(0.5), vec3(0.8), hairT), sel(hairT.lessThan(0.5), vec3(0.02, 0.018, 0.02), sel(hairT.lessThan(0.8), vec3(0.09, 0.05, 0.03), vec3(0.22, 0.09, 0.04))));
    const hatT = r(173.9);
    const hat = sel(hatT.lessThan(0.5), vec3(0.5, 0.38, 0.18), sel(hatT.lessThan(0.75), vec3(0.3, 0.05, 0.05), vec3(0.06, 0.09, 0.22)));
    const lantern = LCOL.element(int(r(191.1).mul(LANTERN_COLS.length)));
    const girth = mix(-0.012, 0.05, r(233.1).pow(1.6)).add(sel(kind.equal(1), -0.008, 0));
    const headScale = sel(kind.equal(1), 1.3, r(251.9).mul(0.1).add(1.02));
    return { S, kind, scale, style, top, bottom, accent, skin, hair, hat, lantern, girth, headScale, hatR: r(57.3), r2: r(83.1), r5: r(271.7) };
  };

  // one bone of one clip: rotation and offset, sampled at this person's phase
  const vRow = (clip, row) => clip.mul(ROWS).add(row).add(0.5).div(anim.rows);
  const sampleBone = (clip, bone, uPhase) => ({
    q: texture(anim.tex, vec2(uPhase, vRow(clip, bone.mul(2)))).level(0),
    t: texture(anim.tex, vec2(uPhase, vRow(clip, bone.mul(2).add(1)))).level(0).xyz,
  });

  function bodyMaterial(lod) {
    const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, fog: false });
    const vCol = varyingProperty('vec3', 'vCol'), vFade = varyingProperty('float', 'vFade');
    const skin = attribute('skin', 'vec4'), aux = attribute('aux', 'vec4');

    mat.positionNode = Fn(() => {
      const a = sim.lists[lod].element(instanceIndex).toConst();
      const P = sim.pos.element(a).toConst(), V = sim.vel.element(a).toConst(), Gm = sim.gl.element(a).toConst();
      const L = look(a);
      const carried = sim.lp.element(a).w.lessThan(0);
      const clipA = floor(V.w.mod(32)).toConst(), clipB = floor(V.w.div(32)).toConst(), blend = Gm.z.toConst();
      const uPh = V.z.add(0.5 / FRAMES).toConst();
      const out = vec3(0, -500, 0).toVar();

      // which optional pieces this person wears
      const pid = aux.w, st = L.style, hr = L.hatR;
      const robe = st.equal(0).or(st.equal(3)), elder = L.kind.equal(2), child = L.kind.equal(1);
      let vis = float(1);
      const part = (id, cond) => { vis = sel(abs(pid.sub(id)).lessThan(0.5), sel(cond, 1, 0), vis); };
      part(PART.robe, robe); part(PART.tails, st.equal(1).or(st.equal(4)));
      part(PART.hat, hr.lessThan(0.2)); part(PART.cap, hr.greaterThan(0.2).and(hr.lessThan(0.36)));
      part(PART.bun, hr.greaterThan(0.36).and(hr.lessThan(0.52))); part(PART.longHair, hr.greaterThan(0.52).and(hr.lessThan(0.74)));
      part(PART.scarf, st.equal(4).or(L.r2.greaterThan(0.8))); part(PART.cape, st.equal(3).and(L.r2.lessThan(0.65)));
      part(PART.sleeves, robe.and(L.r2.greaterThan(0.3))); part(PART.beard, elder.and(L.r5.lessThan(0.55)));
      part(PART.stick, elder.and(a.greaterThanEqual(SCRIPTED))); part(PART.lantern, carried);

      const camD = length(vec3(P.x, P.y.add(0.9), P.z).sub(u.cam)).toConst();
      const s0 = smoothstep(u.d0, u.d0.mul(1.15), camD), s1 = smoothstep(u.d1, u.d1.mul(1.15), camD);
      vFade.assign(lod === 0 ? s0.oneMinus() : s0.mul(s1.oneMinus()));
      vCol.assign(vec3(0));

      If(vis.greaterThan(0.5), () => {
        // rest shape: girth pushes the surface out, a child's head is large
        const p = positionGeometry.add(vec3(aux.x, 0, aux.z).mul(L.girth)).toVar();
        const isHead = abs(skin.x.sub(B.head)).lessThan(0.5).and(skin.z.greaterThan(0.99));
        p.assign(sel(isHead, p.sub(vec3(0, 1.53, 0)).mul(L.headScale).add(vec3(0, 1.53, 0)), p));
        const n = normalGeometry.toVar();

        // skinning: quaternion and offset per bone, blended between the two clips, then between the two bones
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
        // where this person's lantern hangs, for the light it throws on them
        const lrow = float(NB * 2);
        const lanA = texture(anim.tex, vec2(uPh, vRow(clipA, lrow))).level(0).xyz, lanB = texture(anim.tex, vec2(uPh, vRow(clipB, lrow))).level(0).xyz;
        const lan = mix(lanB, lanA, blend).toConst();

        // into the world
        const ch = cos(P.w), sh = sin(P.w);
        const turn = (v) => vec3(v.x.mul(ch).add(v.z.mul(sh)), v.y, v.z.mul(ch).sub(v.x.mul(sh)));
        const wp = turn(sp.mul(L.scale)).add(vec3(P.x, P.y, P.z)).toConst();
        const wn = normalize(turn(sn)).toConst();

        // colour
        const m = skin.w;
        const is = (id) => abs(m.sub(id)).lessThan(0.5);
        const lanternCol = sel(a.equal(0), vec3(1.0, 0.72, 0.36), L.lantern);
        let alb = L.top;
        alb = sel(is(MAT.skin), L.skin, alb); alb = sel(is(MAT.hair), L.hair, alb); alb = sel(is(MAT.bottom), L.bottom, alb);
        alb = sel(is(MAT.shoe), vec3(0.03, 0.025, 0.025), alb); alb = sel(is(MAT.accent), L.accent, alb); alb = sel(is(MAT.hat), L.hat, alb);
        alb = sel(is(MAT.dark), vec3(0.012), alb); alb = sel(is(MAT.robe), sel(robe, L.top.mul(0.8), L.bottom), alb);

        // light: the field where they stand, leaning towards where it is brighter; their own lantern; the night
        const F = sampleLit(wp.xz).rgb, X = sampleFlux(wp.xz);
        const fl = length(X.xy);
        const ldir = normalize(vec3(X.x, mix(1.2, 0.35, fl), X.y));
        const wrap = clamp(dot(wn, ldir).mul(0.62).add(0.48), 0.05, 1.1);
        const heightK = mix(1.0, 0.72, smoothstep(0.2, 1.7, sp.y));                     // the field is the light near the ground
        const lit = F.mul(wrap).mul(heightK).mul(env.lightK).add(ambient(wn, wp)).toVar();
        const dl = lan.sub(sp), d2 = dot(dl, dl);
        const own = clamp(dot(sn, dl.div(max(length(dl), 1e-3))).mul(0.65).add(0.4), 0, 1).div(d2.mul(3.2).add(0.12)).mul(sel(carried, 0.2, 0));
        lit.addAssign(lanternCol.mul(own));
        const flicker = sin(env.time.mul(9).add(L.S.z.mul(80))).mul(0.12).add(sin(env.time.mul(23).add(L.S.z.mul(31))).mul(0.06)).add(1);
        const col = alb.mul(lit).toVar();
        col.assign(sel(is(MAT.paper), lanternCol.mul(flicker).mul(mix(2.7, 1.5, smoothstep(-0.09, 0.09, sp.y.sub(lan.y)))), col));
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
    mesh.frustumCulled = false; mesh.name = 'people' + lod;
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
    const vSkin = varyingProperty('vec3', 'vSkin'), vHair = varyingProperty('vec3', 'vHair'), vLan = varyingProperty('vec3', 'vLan'), vPose = varyingProperty('vec4', 'vPose'), vFog = varyingProperty('float', 'vFog');
    const WID = 0.26, TOP = 1.22;                 // card half-width and height, in body heights
    mat.positionNode = Fn(() => {
      const a = sim.lists[2].element(instanceIndex).toConst();
      const P = sim.pos.element(a).toConst(), V = sim.vel.element(a).toConst();
      const L = look(a);
      const carried = sim.lp.element(a).w.lessThan(0);
      const clip = floor(V.w.mod(32));
      const base = vec3(P.x, P.y, P.z);
      const toCam = u.cam.sub(base).toConst(), dist = length(toCam).toConst();
      const flat = normalize(vec3(toCam.x, 0, toCam.z));
      const right = vec3(flat.z, 0, flat.x.negate());
      // seen from high above an upright card would vanish: lean it back towards the camera
      const elev = toCam.y.div(dist);
      const up = normalize(vec3(0, 1, 0).add(flat.mul(smoothstep(0.45, 0.95, elev).mul(1.6))));
      const sitting = clip.equal(CLIP.sit);
      const hgt = L.scale.mul(1.76).mul(sel(sitting, 0.6, 1));
      const g = positionGeometry;
      const wp = base.add(right.mul(g.x.mul(WID).mul(hgt))).add(up.mul(g.y.mul(TOP).mul(hgt)));
      vUV.assign(vec2(g.x.mul(WID), g.y.mul(TOP)));
      vFade.assign(smoothstep(u.d1, u.d1.mul(1.15), length(base.add(vec3(0, 0.9, 0)).sub(u.cam))));
      const F = sampleLit(base.xz).rgb, X = sampleFlux(base.xz);
      const toward = clamp(dot(normalize(vec3(X.x, 0.6, X.y)), normalize(vec3(flat.x, 0.5, flat.z))).mul(0.5).add(0.62), 0.25, 1.1);
      const lit = F.mul(toward).mul(0.72).mul(env.lightK).add(ambient(normalize(vec3(flat.x, 0.6, flat.z)), base)).toConst();
      const robe = L.style.equal(0).or(L.style.equal(3));
      vTop.assign(L.top.mul(lit)); vBot.assign(sel(robe, L.top.mul(0.8), L.bottom).mul(lit)); vSkin.assign(L.skin.mul(lit));
      vHair.assign(sel(L.hatR.lessThan(0.36), L.hat, L.hair).mul(lit));
      const flicker = sin(env.time.mul(9).add(L.S.z.mul(80))).mul(0.15).add(1);
      vLan.assign(L.lantern.mul(flicker).mul(sel(carried, 1, 0)));
      const up2 = clip.equal(CLIP.raise).or(clip.equal(CLIP.cheer)).or(clip.equal(CLIP.release)).or(clip.equal(CLIP.pole));
      vPose.assign(vec4(sel(robe, 1, 0), sin(V.z.mul(6.2832)).mul(sel(clip.equal(CLIP.walk).or(clip.equal(CLIP.brisk)).or(clip.equal(CLIP.carry)), 1, sel(clip.equal(CLIP.shuffle).or(clip.equal(CLIP.elder)), 0.4, 0))), sel(up2, 1, 0), sel(L.hatR.lessThan(0.2), 1, 0)));
      vFog.assign(exp(dist.mul(env.fogK).negate()).oneMinus());
      return wp;
    })();
    mat.colorNode = Fn(() => {
      const n = interleavedGradientNoise(screenCoordinate.xy);
      Discard(n.greaterThan(vFade));
      const x = vUV.x, y = vUV.y, ax = abs(x);
      const robe = vPose.x, swing = vPose.y, armUp = vPose.z, hat = vPose.w;
      const head = length(vec2(x, y.sub(0.925)).mul(vec2(1, 0.92))).sub(0.066);
      const torso = max(ax.sub(mix(0.1, 0.085, smoothstep(0.52, 0.84, y))), max(float(0.5).sub(y), y.sub(0.86)));
      const skirt = max(ax.sub(mix(0.155, 0.095, smoothstep(0.08, 0.56, y))), max(float(0.07).sub(y), y.sub(0.56)));
      const lx = ax.sub(0.05).sub(swing.mul(x.sign()).mul(float(0.5).sub(y)).mul(0.16));
      const legs = max(abs(lx).sub(0.036), max(y.negate(), y.sub(0.54)));
      const lower = mix(legs, skirt, robe);
      const arm = max(abs(x.add(0.105)).sub(0.026), max(float(0.8).sub(y), y.sub(1.1))).add(armUp.oneMinus());
      const brim = max(ax.sub(0.17), abs(y.sub(1.0)).sub(0.016)).add(hat.oneMinus());
      const body = min(min(head, torso), min(lower, min(arm, brim)));
      // the lantern: at the hip, or held up
      const lp2 = mix(vec2(-0.16, 0.36), vec2(-0.105, 1.13), armUp);
      const ld = length(vec2(x, y).sub(lp2));
      const lanOn = dot(vLan, vec3(1)).greaterThan(0.01);
      const lanBody = ld.sub(0.04);
      Discard(body.greaterThan(0).and(lanBody.greaterThan(0).or(lanOn.not())));
      const col = sel(y.greaterThan(0.86), sel(y.greaterThan(0.94), vHair, vSkin), sel(y.greaterThan(0.52), vTop, vBot)).toVar();
      col.assign(sel(brim.lessThan(0), vHair, col));
      col.assign(sel(arm.lessThan(0), sel(y.greaterThan(1.04), vSkin, vTop), col));
      // their own lantern's glow on them
      col.addAssign(vLan.mul(sel(y.greaterThan(0.86), vSkin, vTop).add(0.05)).mul(float(0.02).div(ld.mul(ld).add(0.012))));
      col.assign(sel(lanBody.lessThan(0).and(lanOn), vLan.mul(1.5), col));
      return mix(col, env.fogCol, vFog);
    })();
    const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.name = 'peopleFar';
    scene.add(mesh); meshes.push(mesh);
  }

  // ---- shadows: a soft dark shape on the ground under everyone, drawn out away from the light
  {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, -0.35, 1, 0, -0.35, 1, 0, 1, -1, 0, 1]), 3));
    geo.setIndex([0, 2, 1, 0, 3, 2]);
    const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });
    mat.polygonOffset = true; mat.polygonOffsetFactor = -2; mat.polygonOffsetUnits = -2;
    const vS = varyingProperty('vec3', 'vShadow');
    mat.positionNode = Fn(() => {
      const a = instanceIndex;
      const P = sim.pos.element(a).toConst(), Gm = sim.gl.element(a);
      const S = sim.seed.element(a);
      const scale = sim.helpers.scaleOf(S.z);
      const out = vec3(0, -500, 0).toVar();
      const dist = length(vec3(P.x, P.y, P.z).sub(u.cam)).toConst();
      vS.assign(vec3(0));
      If(a.lessThan(u.activeN).and(Gm.w.lessThan(1.5)).and(dist.lessThan(150)), () => {
        const X = sampleFlux(P.xz).toConst(), F = sampleLit(P.xz).rgb;
        const fl = length(X.xy).toConst();
        const away = sel(fl.greaterThan(0.02), X.xy.div(max(fl, 1e-4)).negate(), vec2(0, 1));
        const len = mix(0.5, 3.4, smoothstep(0.1, 0.9, fl)).mul(scale);
        const g = positionGeometry;
        const side = vec2(away.y, away.x.negate());
        const xz = P.xz.add(side.mul(g.x.mul(0.42).mul(scale))).add(away.mul(g.z.mul(len)));
        vS.assign(vec3(g.x, g.z, clamp(dot(F, vec3(0.4, 0.4, 0.2)).mul(0.9), 0, 1).mul(fall(150, 110, dist))));
        out.assign(vec3(xz.x, P.y.add(0.03), xz.y));
      });
      return out;
    })();
    mat.colorNode = vec3(0);
    mat.opacityNode = Fn(() => {
      const x = vS.x, t = vS.y;
      const blob = exp(dot(vec2(x, t.mul(3)), vec2(x, t.mul(3))).mul(-2.4)).mul(0.6);
      const streak = fall(1, 0.2, abs(x)).mul(fall(1, 0.1, t)).mul(smoothstep(-0.3, 0.05, t)).mul(0.34);
      return max(blob, streak).mul(vS.z);
    })();
    const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.count = 100000; mesh.renderOrder = 2; mesh.name = 'shadows';
    scene.add(mesh); meshes.push(mesh);
  }

  return { meshes, anim, setCount(n) { meshes[3].count = n; } };
}
