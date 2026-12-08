// Burrow: how things are lit and what the ground looks like.
//
// One lighting function serves everything (ground, creature, trees, props): sun through the shadow map, sky and
// crystal glow from the light volume, the headlamp through its own shadow map. Nothing uses three's lights.
import * as THREE from 'three/webgpu';
import {
  Fn, If, Discard, float, vec2, vec3, vec4, vertexIndex, varying, positionWorld, cameraPosition, texture3D, normalize, dot, max, min, mix, pow, abs,
  smoothstep, clamp, floor, fract, sin, length, select, reflect, exp,
} from 'three/tsl';
import { U, CELL, WATER_Y } from './env.js';
import { strata, sampleVol, noiseTex } from './world.js';
import { sampleLight, sunShadow, lampLight } from './light.js';

export const LAMP_I = 5.5;
const lum = (c) => dot(c, vec3(0.3, 0.55, 0.15));

// P: world position, N: unit normal, albedo: vec3. o: { ao, spec, gloss, wrap, soft, emissive, back }
export const shade = (P, N, albedo, o = {}) => {
  const V = normalize(cameraPosition.sub(P));
  const lv = sampleLight(P.add(N.mul(1.15))).toVar();
  const sky = lv.a, ao = o.ao ?? float(1);
  const ndl = dot(N, U.sunDir);
  const dif = o.wrap ? ndl.mul(1 - o.wrap).add(o.wrap).max(0) : ndl.max(0);
  const sh = sunShadow(P, N, sky, o.soft !== false).toVar();
  const hemi = mix(U.ambient.mul(vec3(0.42, 0.34, 0.24)), U.ambient, N.y.mul(0.5).add(0.5));
  const lamp = lampLight(P, N, o.soft !== false);
  const lampA = lamp.amount.toVar();
  const ldl = o.wrap ? dot(N, lamp.l).mul(1 - o.wrap).add(o.wrap).max(0) : dot(N, lamp.l).max(0);
  const light = U.sunColor.mul(dif.mul(sh))
    .add(hemi.mul(sky).mul(ao))
    .add(lv.rgb.mul(ao))
    .add(U.lampColor.mul(lampA.mul(ldl).mul(LAMP_I)))
    .add(vec3(0.0026, 0.003, 0.0038).mul(ao))
    .add(vec3(0.16, 0.17, 0.2).mul(U.xray)).toVar();
  if (o.back) light.addAssign(U.sunColor.mul(ndl.negate().max(0).mul(sh).mul(o.back)));
  const col = albedo.mul(light).toVar();
  if (o.spec) {
    const gloss = o.gloss ?? float(40);
    const Hs = normalize(U.sunDir.add(V)), Hl = normalize(lamp.l.add(V));
    const s = U.sunColor.mul(sh.mul(pow(dot(N, Hs).max(0), gloss)).mul(ndl.max(0)))
      .add(U.lampColor.mul(lampA.mul(pow(dot(N, Hl).max(0), gloss)).mul(LAMP_I)))
      .add(lv.rgb.mul(pow(float(1).sub(dot(N, V).max(0)), 3)).mul(0.6));
    col.addAssign(s.mul(o.spec));
  }
  if (o.emissive) col.addAssign(o.emissive);
  return col;
};

// three slices of the noise volume, blended by the normal
const triplanar = (P, N, s, k) => {
  const w = pow(abs(N), vec3(4)).toVar(); w.divAssign(w.x.add(w.y).add(w.z).max(1e-4));
  const t = (uv) => texture3D(noiseTex, vec3(uv.mul(s), k)).level(0);
  return t(P.zy).mul(w.x).add(t(P.xz).mul(w.y)).add(t(P.xy).mul(w.z));
};
const h1 = (x) => fract(sin(x.mul(12.9898)).mul(43758.5453));

// colour of the ground at P. Returns { albedo, spec, gloss, emissive, N (bumped), wet }
export const ground = (P, N0, flat = false) => {
  const st = strata(P);
  const vol = sampleVol(P.add(N0.mul(0.2))).toVar();
  const loose = smoothstep(0.16, 0.4, vol.a).toVar();
  const dist = length(cameraPosition.sub(P));
  const near = flat ? float(1) : smoothstep(70, 22, dist);
  const g1 = triplanar(P, N0, 0.9, 0.13).toVar(), g2 = triplanar(P, N0, 0.19, 0.61).toVar();
  const grain = g1.r.sub(0.5).mul(near), blot = g2.g.sub(0.5);

  // --- each material
  const soilC = vec3(0.105, 0.07, 0.042).mul(blot.mul(0.5).add(1)).mul(grain.mul(0.7).add(1));
  const pebble = smoothstep(0.7, 0.78, g1.b).mul(near);
  const earthC = mix(vec3(0.2, 0.125, 0.07), vec3(0.3, 0.2, 0.115), g2.r).mul(grain.mul(0.5).add(1)).add(pebble.mul(vec3(0.12, 0.11, 0.1)));
  const streak = sin(P.y.mul(9).add(g2.b.mul(8))).mul(0.5).add(0.5);
  const clayC = mix(vec3(0.38, 0.165, 0.075), vec3(0.5, 0.27, 0.13), streak.mul(0.6).add(blot)).mul(grain.mul(0.25).add(1));
  const sandC = mix(vec3(0.55, 0.42, 0.22), vec3(0.72, 0.6, 0.36), g2.a).mul(grain.mul(0.35).add(1));
  // rock: beds of three stones, a dark seam at the base of each, fine lamination inside
  const bi = floor(st.bed), bf = fract(st.bed), hb = h1(bi), hb2 = h1(bi.add(17.3));
  const slate = vec3(0.115, 0.13, 0.16), lime = vec3(0.36, 0.34, 0.285), sandst = vec3(0.33, 0.2, 0.12);
  const rockC = mix(mix(slate, lime, smoothstep(0.3, 0.42, hb)), sandst, smoothstep(0.72, 0.8, hb)).mul(hb2.mul(0.5).add(0.75)).toVar();
  rockC.mulAssign(mix(0.5, 1, smoothstep(0.0, 0.07, bf)));
  rockC.mulAssign(sin(st.bed.mul(31)).mul(0.07).add(1).add(grain.mul(0.5)).add(blot.mul(0.3)));
  const glint = pow(g1.a, 6).mul(3).mul(near);
  const oreC = vec3(0.5, 0.27, 0.07).mul(g1.g.mul(0.8).add(0.6));
  const oreW = st.ore.mul(smoothstep(0.42, 0.6, g2.a.add(g1.r.sub(0.5).mul(0.4)))).toVar();
  const looseC = mix(vec3(0.17, 0.11, 0.065), vec3(0.62, 0.5, 0.29), vol.g).mul(g1.g.sub(0.5).mul(0.7).mul(near).add(1)).mul(blot.mul(0.4).add(1));

  const col = earthC.toVar();
  col.assign(mix(col, clayC, st.clay));
  col.assign(mix(col, rockC, st.rock));
  col.assign(mix(col, sandC, st.sand));
  col.assign(mix(col, soilC, st.top));
  // turf: on the original surface, where it still faces up
  const turf = st.top.mul(smoothstep(0.45, 0.75, N0.y)).mul(smoothstep(0.9, 0.3, st.hh.g.sub(st.hh.r))).toVar();
  const grassC = mix(vec3(0.05, 0.11, 0.022), vec3(0.11, 0.17, 0.03), g2.b).mul(grain.mul(0.5).add(1));
  col.assign(mix(col, grassC, turf));
  col.assign(mix(col, oreC, oreW));
  col.assign(mix(col, vec3(0.05, 0.06, 0.08), st.cry.mul(0.85)));
  col.assign(mix(col, looseC, loose));

  // --- water: anything under the water table is damp, anything next to water is wet
  const wet = max(smoothstep(0.02, 0.3, sampleVol(P.add(N0.mul(0.5)).add(vec3(0, -0.35, 0))).b), smoothstep(WATER_Y + 1.5, WATER_Y - 0.5, P.y).mul(0.75)).toVar();
  col.mulAssign(mix(1, 0.42, wet));

  const hard = max(st.rock, st.cry).mul(loose.oneMinus());
  const bumpAmt = mix(float(0.42), float(0.7), hard).mul(mix(1, 0.4, max(st.sand, st.clay)));
  const N = flat ? N0 : normalize(N0.add(g1.rgb.sub(0.5).mul(bumpAmt).mul(near)).add(g2.rgb.sub(0.5).mul(0.25)));
  const spec = max(max(oreW.mul(glint.add(0.9)), wet.mul(0.35)), st.cry.mul(0.9)).mul(loose.oneMinus().max(wet.mul(0.5)));
  const gloss = mix(float(24), float(70), max(oreW, st.cry));
  const sparkle = pow(g2.a.mul(g1.a.mul(0.3).add(0.85)), 3).mul(2.6).add(0.25);
  const emissive = st.cryCol.mul(st.cry).mul(sparkle).mul(0.42).mul(loose.oneMinus());
  return { albedo: col, N, spec, gloss, emissive, wet, st, vol, loose };
};

const cutSide = (P) => dot(P.sub(U.cutPoint), U.cutNormal);

export function makeTerrainMaterial(pool) {
  const m = new THREE.MeshBasicNodeMaterial({ fog: false });
  const P = pool.element(vertexIndex).xyz;
  m.positionNode = P;
  const e = CELL * 0.9, g = (o) => sampleVol(P.add(o)).r;
  const vN = varying(vec3(g(vec3(-e, 0, 0)).sub(g(vec3(e, 0, 0))), g(vec3(0, -e, 0)).sub(g(vec3(0, e, 0))), g(vec3(0, 0, -e)).sub(g(vec3(0, 0, e)))), 'vGroundN');
  m.colorNode = Fn(() => {
    const Pw = positionWorld;
    If(U.xray.greaterThan(0.5).and(cutSide(Pw).greaterThan(0)), () => { Discard(); });
    const N0 = normalize(vN.add(vec3(0, 1e-5, 0))).toVar();
    const G = ground(Pw, N0);
    // contact shadowing from the volume itself: how much earth is a little way off the surface
    const occ = sampleVol(Pw.add(N0.mul(1.0))).r.mul(0.55).add(sampleVol(Pw.add(N0.mul(2.6))).r.mul(0.45));
    const ao = float(1).sub(smoothstep(0.08, 0.85, occ).mul(0.8));
    const col = shade(Pw, G.N, G.albedo, { ao, spec: G.spec, gloss: G.gloss, emissive: G.emissive }).toVar();
    // sonar: a ring travelling through the ground
    const pd = length(Pw.sub(U.pingPos)), front = U.pingT.mul(34);
    const ring = smoothstep(3.2, 0, abs(pd.sub(front))).mul(smoothstep(2.6, 0.2, U.pingT)).mul(smoothstep(0, 4, pd));
    col.addAssign(vec3(0.35, 0.9, 0.75).mul(ring.mul(0.22)).mul(G.albedo.add(0.25)));
    return vec4(col, 1);
  })();
  return m;
}

export function makeWaterMaterial(pool) {
  const m = new THREE.MeshBasicNodeMaterial({ fog: false, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  m.polygonOffset = true; m.polygonOffsetFactor = 2; m.polygonOffsetUnits = 8;
  const P = pool.element(vertexIndex).xyz;
  m.positionNode = P;
  const e = CELL * 0.9, g = (o) => { const v = sampleVol(P.add(o)); return min(v.r.add(v.b), 1); };
  const vN = varying(vec3(g(vec3(-e, 0, 0)).sub(g(vec3(e, 0, 0))), g(vec3(0, -e, 0)).sub(g(vec3(0, e, 0))), g(vec3(0, 0, -e)).sub(g(vec3(0, 0, e)))), 'vWaterN');
  const out = Fn(() => {
    const Pw = positionWorld;
    If(U.xray.greaterThan(0.5).and(cutSide(Pw).greaterThan(0)), () => { Discard(); });
    const t = U.time;
    const r1 = texture3D(noiseTex, vec3(Pw.xz.mul(0.21).add(vec2(t.mul(0.021), t.mul(0.013))), t.mul(0.017))).level(0);
    const r2 = texture3D(noiseTex, vec3(Pw.xz.mul(0.63).sub(vec2(t.mul(0.03), t.mul(-0.019))), t.mul(0.023).add(0.5))).level(0);
    const N = normalize(normalize(vN.add(vec3(0, 1e-4, 0))).add(vec3(r1.r.sub(0.5).add(r2.g.sub(0.5).mul(0.5)), 0, r1.b.sub(0.5).add(r2.a.sub(0.5).mul(0.5))).mul(0.3))).toVar();
    const V = normalize(cameraPosition.sub(Pw)).toVar();
    const ndv = abs(dot(N, V));
    const fres = pow(float(1).sub(ndv), 5).mul(0.94).add(0.04);
    const above = sampleLight(Pw.add(vec3(0, 1.6, 0))), below = sampleLight(Pw.add(vec3(0, -2.2, 0)));
    const lamp = lampLight(Pw, N, false);
    const sh = sunShadow(Pw, N, above.a, false);
    const body = vec3(0.012, 0.05, 0.055).mul(U.ambient.mul(above.a).add(U.sunColor.mul(sh).mul(0.3)).add(U.lampColor.mul(lamp.amount.mul(LAMP_I * 0.5))).add(0.01))
      .add(below.rgb.mul(vec3(0.5, 0.9, 0.9)).mul(0.4));
    const R = reflect(V.negate(), N);
    const refl = above.rgb.mul(0.9).add(mix(U.skyHorizon, U.skyZenith, R.y.max(0)).mul(above.a));
    const Hl = normalize(lamp.l.add(V)), Hs = normalize(U.sunDir.add(V));
    const spec = U.lampColor.mul(lamp.amount.mul(pow(dot(N, Hl).max(0), 180)).mul(LAMP_I * 3)).add(U.sunColor.mul(sh.mul(pow(dot(N, Hs).max(0), 300)).mul(4)));
    return vec4(mix(body, refl, fres).add(spec), mix(0.62, 0.97, fres));
  })();
  m.colorNode = out.rgb; m.opacityNode = out.a;
  return m;
}

// the face of the cross-section: wherever the slicing plane passes through earth, draw the earth
export function makeCutMaterial() {
  const m = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide });
  m.colorNode = Fn(() => {
    const Pw = positionWorld;
    const v = sampleVol(Pw).toVar();
    If(v.r.lessThan(0.5).and(v.b.lessThan(0.35)), () => { Discard(); });
    const G = ground(Pw, U.cutNormal, true);
    const rim = smoothstep(0.5, 0.66, v.r);
    const lv = sampleLight(Pw);
    const depthShade = exp(max(float(4).sub(Pw.y), 0).mul(-0.012)).mul(0.6).add(0.4);
    const day = lum(U.ambient).mul(0.9).add(0.25);
    const earth = G.albedo.mul(day).mul(depthShade).mul(mix(0.18, 1, rim)).add(G.emissive.mul(0.7)).add(lv.rgb.mul(G.albedo).mul(0.8));
    const water = vec3(0.02, 0.12, 0.14).mul(day).add(lv.rgb.mul(0.25));
    return vec4(select(v.r.lessThan(0.5), water, earth), 1);
  })();
  return m;
}
