// Undermine: how things are lit and what the ground looks like.
//
// One lighting function serves everything: the helmet lamp (shadowed), the small lights (street lamps, the cellar
// bulb, prop lanterns, the vault's red bulb; occluded by stepping through the ground), moonlight and the night sky
// only where there is sky, and a flat x-ray fill when the cutaway is on. Nothing uses three's lights.
import * as THREE from 'three/webgpu';
import {
  Fn, If, Discard, float, int, vec2, vec3, vec4, ivec3, vertexIndex, varying, positionWorld, normalWorld, cameraPosition, texture, texture3D, texture3DLoad,
  normalize, dot, max, min, mix, pow, abs, smoothstep, clamp, floor, fract, sin, length, select, exp, step, uniform, attribute,
} from 'three/tsl';
import { U, CELL, NX, NY, NZ, OX, OY, OZ, MAX_STRAIN, STREET, KERB } from './env.js';
import { sampleVol, volTex, noiseTex, projTex } from './world.js';
import { lampLight, smallLights } from './light.js';

const lum = (c) => dot(c, vec3(0.3, 0.55, 0.15));
export const hash2 = (p) => fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453));

// P world position, N unit normal. o: { ao, spec, gloss, wrap, soft, emissive, noSmall }
export const shade = (P, N, albedo, o = {}) => {
  const ao = o.ao ?? float(1);
  const lamp = lampLight(P, N, o.soft !== false);
  const la = lamp.amount.toVar();
  const ldl = o.wrap ? dot(N, lamp.l).mul(1 - o.wrap).add(o.wrap).max(0) : dot(N, lamp.l).max(0);
  const sky = smoothstep(-0.5, 0.25, P.y).toVar();                       // only the street sees the sky
  const moon = U.moonColor.mul(dot(N, U.moonDir).max(0)).mul(sky);
  const amb = mix(U.skyLow.mul(1.6), U.skyTop.mul(5), N.y.mul(0.5).add(0.5)).mul(sky).mul(ao).add(vec3(0.0035, 0.003, 0.0026).mul(ao));
  const small = o.noSmall ? vec3(0) : smallLights(P, N, true);
  const xr = vec3(0.17, 0.18, 0.21).mul(N.y.mul(0.25).add(0.75)).mul(U.xray).mul(ao.mul(0.5).add(0.5));
  const light = U.lampColor.mul(la.mul(ldl).mul(U.lampPower)).add(moon).add(amb).add(small.mul(ao.mul(0.6).add(0.4))).add(xr).toVar();
  const col = albedo.mul(light).toVar();
  if (o.spec) {
    const V = normalize(cameraPosition.sub(P));
    const H = normalize(lamp.l.add(V));
    col.addAssign(U.lampColor.mul(la.mul(pow(dot(N, H).max(0), o.gloss ?? float(40))).mul(U.lampPower)).mul(o.spec));
    col.addAssign(small.mul(pow(float(1).sub(dot(N, V).max(0)), 4)).mul(o.spec).mul(0.6));
  }
  if (o.emissive) col.addAssign(o.emissive);
  return col;
};

const triplanar = (P, N, s, k) => {
  const w = pow(abs(N), vec3(4)).toVar(); w.divAssign(w.x.add(w.y).add(w.z).max(1e-4));
  const t = (uv) => texture3D(noiseTex, vec3(uv.mul(s), k)).level(0);
  return t(P.zy).mul(w.x).add(t(P.xz).mul(w.y)).add(t(P.xy).mul(w.z));
};

// running-bond brick in world space on whichever plane faces the normal. Returns { col, mortar }
export const brickPattern = (P, N, base0, base1, bw = 0.23, bh = 0.075) => {
  const an = abs(N);
  const uv = select(an.y.greaterThan(max(an.x, an.z)), P.xz, select(an.x.greaterThan(an.z), vec2(P.z, P.y), P.xy)).toVar();
  const row = floor(uv.y.div(bh));
  const u = uv.x.div(bw).add(row.mul(0.5)), id = vec2(floor(u), row);
  const fu = fract(u), fv = fract(uv.y.div(bh));
  const mw = 0.012;
  const mortar = float(1).sub(smoothstep(mw / bw, mw / bw + 0.03, fu).mul(smoothstep(1 - mw / bw, 1 - mw / bw - 0.03, fu)).mul(smoothstep(mw / bh, mw / bh + 0.08, fv)).mul(smoothstep(1 - mw / bh, 1 - mw / bh - 0.08, fv)));
  const h = hash2(id), h2 = hash2(id.add(17.1));
  const col = mix(base0, base1, h).mul(h2.mul(0.35).add(0.8));
  return { col, mortar, h };
};

// what the ground is at P, from the nearest sample just behind the surface (jittered so boundaries are ragged)
export const ground = (P, N0, flat = false) => {
  const g1 = triplanar(P, N0, 1.15, 0.13).toVar(), g2 = triplanar(P, N0, 0.27, 0.61).toVar();
  const q = P.sub(N0.mul(0.3)).add(g2.rgb.sub(0.5).mul(0.45));
  const c = ivec3(floor(q.sub(vec3(OX, OY, OZ)).div(CELL).add(0.5)));
  const s = texture3DLoad(volTex, clamp(c, ivec3(0), ivec3(NX - 1, NY - 1, NZ - 1)));
  const id = floor(s.g.mul(255 / 16).add(0.5)).toVar();
  const near = flat ? float(1) : smoothstep(40, 12, length(cameraPosition.sub(P)));
  const grain = g1.r.sub(0.5).mul(near), blot = g2.g.sub(0.5);

  const loam = vec3(0.17, 0.105, 0.06).mul(blot.mul(0.6).add(1)).mul(grain.mul(0.6).add(1)).toVar();
  const g3 = triplanar(P, N0, 3.7, 0.37).toVar();
  loam.assign(mix(loam, vec3(0.3, 0.27, 0.23).mul(g3.g.add(0.5)), smoothstep(0.8, 0.84, g3.b).mul(near).mul(0.6)));   // small stones
  loam.assign(mix(loam, vec3(0.08, 0.05, 0.03), smoothstep(0.3, 0.2, g3.r).mul(0.5)));                                 // dark crumbs
  loam.assign(mix(loam, vec3(0.3, 0.21, 0.13), smoothstep(0.008, 0.0, abs(g2.b.sub(0.5))).mul(0.6).mul(near)));       // rootlets
  const streak = sin(P.y.mul(15).add(g2.b.mul(7))).mul(0.5).add(0.5);
  const clay = mix(vec3(0.3, 0.16, 0.085), vec3(0.47, 0.29, 0.17), streak.mul(0.55).add(blot)).mul(grain.mul(0.3).add(1))
    .mul(float(1).sub(smoothstep(0.5, 0.85, g3.r).mul(0.14).mul(near))).mul(mix(0.9, 1.06, g3.g));                     // pick-smeared, mottled
  const peb = smoothstep(0.55, 0.62, g1.r), pebD = smoothstep(0.42, 0.36, g1.g);
  const gravel = mix(mix(vec3(0.36, 0.33, 0.28), vec3(0.6, 0.55, 0.46), peb), vec3(0.17, 0.16, 0.15), pebD).mul(blot.mul(0.3).add(1));
  const bed = P.y.add(P.x.mul(0.12)).add(g2.b.sub(0.5).mul(3)).mul(1 / 0.9);
  const rock = mix(vec3(0.15, 0.17, 0.2), vec3(0.27, 0.27, 0.27), smoothstep(0.3, 0.7, hash2(vec2(floor(bed), 3.1)))).mul(mix(0.6, 1, smoothstep(0.0, 0.1, fract(bed)))).mul(grain.mul(0.45).add(1)).toVar();
  rock.mulAssign(float(1).sub(smoothstep(0.015, 0.0, abs(g1.a.sub(0.5))).mul(0.6)));
  const bk = brickPattern(P, N0, vec3(0.4, 0.13, 0.08), vec3(0.56, 0.24, 0.13));
  const brick = mix(bk.col.mul(grain.mul(0.3).add(1)), vec3(0.42, 0.39, 0.34).mul(grain.mul(0.4).add(1)), bk.mortar);
  const board = smoothstep(0.03, 0.0, abs(fract(P.y.div(0.3)).sub(0.5)).sub(0.47));
  const conc = vec3(0.47, 0.46, 0.43).mul(blot.mul(0.35).add(1)).mul(grain.mul(0.35).add(1)).mul(float(1).sub(board.mul(0.18))).add(smoothstep(0.75, 0.8, g1.b).mul(0.06));
  const rubble = mix(loam.mul(1.1), mix(vec3(0.45, 0.17, 0.1), vec3(0.3, 0.29, 0.28), g2.r), smoothstep(0.6, 0.66, g1.g));
  const pipe = mix(vec3(0.14, 0.1, 0.07), vec3(0.4, 0.2, 0.08), g2.r);
  // the road: asphalt, a dashed centre line, kerb stones, paving slabs
  const az = abs(P.z);
  const asph = vec3(0.055, 0.055, 0.06).mul(grain.mul(0.8).add(1)).add(smoothstep(0.7, 0.8, g1.g).mul(0.03)).toVar();
  asph.assign(mix(asph, vec3(0.55, 0.5, 0.35), step(az, 0.07).mul(step(fract(P.x.div(4)), 0.5)).mul(0.7)));
  const kerb = vec3(0.4, 0.39, 0.37).mul(grain.mul(0.3).add(1));
  const slab = vec3(0.24, 0.235, 0.23).mul(hash2(floor(P.xz.div(0.9))).mul(0.25).add(0.85)).mul(float(1).sub(smoothstep(0.03, 0.0, min(fract(P.x.div(0.9)), fract(P.z.div(0.9)))).mul(0.5)));
  const top = select(az.lessThan(STREET), asph, select(az.lessThan(STREET + 0.35), kerb, slab));
  const roadBed = mix(vec3(0.12, 0.11, 0.1), vec3(0.25, 0.23, 0.2), peb);
  const road = select(N0.y.greaterThan(0.6).and(P.y.greaterThan(-0.3)), top, roadBed);

  const col = select(id.lessThan(1.5), loam, select(id.lessThan(2.5), clay, select(id.lessThan(3.5), gravel, select(id.lessThan(4.5), rock,
    select(id.lessThan(5.5), brick, select(id.lessThan(6.5), conc, select(id.lessThan(7.5), rubble, select(id.lessThan(8.5), pipe, road)))))))).toVar();
  // pavement under the buildings is just ground
  If(P.y.greaterThan(-0.3).and(N0.y.greaterThan(0.6)).and(az.greaterThan(KERB)), () => { col.assign(vec3(0.1, 0.09, 0.08)); });
  // damp below the water table, wet where the water is
  const wet = max(smoothstep(U.waterTable.add(0.8), U.waterTable.sub(0.3), P.y).mul(0.7), smoothstep(U.waterY.add(0.25), U.waterY.sub(0.05), P.y).mul(select(s.b.greaterThan(0.5), float(1), float(0.4)))).toVar();
  col.mulAssign(mix(1, 0.5, wet));
  const hard = select(id.greaterThan(3.5).and(id.lessThan(6.5)), float(1), float(0));
  const bumpAmt = mix(float(0.5), float(0.85), hard).mul(select(id.lessThan(2.5).and(id.greaterThan(1.5)), float(0.7), float(1)));
  const Nb = flat ? N0 : normalize(N0.add(g1.rgb.sub(0.5).mul(bumpAmt).mul(near)).add(g2.rgb.sub(0.5).mul(0.3)).add(g3.rgb.sub(0.5).mul(0.35).mul(near)));
  const spec = max(wet.mul(0.6), select(id.greaterThan(1.5).and(id.lessThan(2.5)), float(0.25), float(0.04)));
  // stress: cracks open in a ceiling that is about to go
  const crack = float(0).toVar();
  for (let k = 0; k < MAX_STRAIN; k++) {
    const sp = U.strain.element(k);
    crack.assign(max(crack, sp.w.mul(smoothstep(2.6, 0.4, length(P.sub(sp.xyz))))));
  }
  const lines = smoothstep(0.03, 0.0, abs(g1.a.sub(0.5))).max(smoothstep(0.02, 0.0, abs(g2.r.sub(0.5))));
  col.mulAssign(float(1).sub(lines.mul(smoothstep(0.25, 0.9, crack)).mul(0.85)));
  return { albedo: col, N: Nb, spec, wet, id, crack, lines, conn: s.b };
};

// in the cutaway: everything nearer than the slice goes, and the near row of shops is lifted off the street
const cutAway = (P) => U.xray.greaterThan(0.5).and(P.z.lessThan(U.cutZ).or(P.y.greaterThan(0.05).and(P.z.lessThan(-KERB + 0.3))));

export function makeTerrainMaterial(pool) {
  const m = new THREE.MeshBasicNodeMaterial({ fog: false });
  const P = pool.element(vertexIndex).xyz;
  m.positionNode = P;
  const e = CELL * 0.9, g = (o) => sampleVol(P.add(o)).r;
  const vN = varying(vec3(g(vec3(-e, 0, 0)).sub(g(vec3(e, 0, 0))), g(vec3(0, -e, 0)).sub(g(vec3(0, e, 0))), g(vec3(0, 0, -e)).sub(g(vec3(0, 0, e)))), 'vGroundN');
  m.colorNode = Fn(() => {
    const Pw = positionWorld;
    If(cutAway(Pw), () => { Discard(); });
    const N0 = normalize(vN.add(vec3(0, 1e-5, 0))).toVar();
    const G = ground(Pw, N0);
    const occ = sampleVol(Pw.add(N0.mul(0.7))).r.mul(0.6).add(sampleVol(Pw.add(N0.mul(1.6))).r.mul(0.4));
    const ao = float(1).sub(smoothstep(0.1, 0.8, occ).mul(0.75));
    const col = shade(Pw, G.N, G.albedo, { ao, spec: G.spec, gloss: float(30) }).toVar();
    // in the cutaway a ceiling about to go glows
    col.addAssign(vec3(1.0, 0.18, 0.05).mul(G.crack.mul(G.crack)).mul(G.lines.mul(0.8).add(0.2)).mul(U.xray.mul(0.9).add(0.1)).mul(sin(U.time.mul(9)).mul(0.3).add(0.7)).mul(0.6));
    return vec4(col, 1);
  })();
  return m;
}

// the face of the cutaway: the cross-section of the ground at z = cutZ, with the whole tunnel network projected
// onto it in blueprint lines, the pipes dashed, the rooms outlined, the water table marked
export function makeCutMaterial() {
  const m = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide, transparent: true, depthWrite: true });
  const out = Fn(() => {
    const Pw = positionWorld;
    const v = sampleVol(Pw).toVar();
    const res = vec4(0).toVar();
    If(Pw.y.greaterThan(-0.02), () => { Discard(); });
    const puv = vec2(Pw.x.sub(OX).div(CELL).add(0.5).div(NX), Pw.y.sub(OY).div(CELL).add(0.5).div(NY));
    const pr = texture(projTex, puv).level(0).toVar();
    const blue = vec3(0.35, 0.75, 1.0);
    If(v.r.lessThan(0.5), () => {
      // open here: water if the network is flooded this high, otherwise see straight into the tunnel
      If(v.b.greaterThan(0.4).and(Pw.y.lessThan(U.waterY)), () => {
        const surf = smoothstep(0.06, 0.0, U.waterY.sub(Pw.y));
        res.assign(vec4(mix(vec3(0.02, 0.09, 0.13), vec3(0.3, 0.6, 0.75), surf), mix(0.6, 0.95, surf)));
      }).Else(() => { Discard(); });
    }).Else(() => {
      const G = ground(Pw, vec3(0, 0, -1), true);
      const depth = Pw.y.negate();
      const lit = exp(depth.mul(-0.03)).mul(0.5).add(0.25);
      const rim = smoothstep(0.5, 0.6, v.r);
      const col = G.albedo.mul(lit).mul(mix(0.25, 1, rim)).toVar();
      // tunnels anywhere behind or in front of the slice
      const t = smoothstep(0.02, 0.2, pr.r);
      const e = vec2(1 / NX, 1 / NY).mul(0.6);
      const tn = (o) => smoothstep(0.02, 0.2, texture(projTex, puv.add(o)).level(0).r);
      const edge = abs(tn(vec2(e.x, 0)).sub(tn(vec2(e.x.negate(), 0)))).add(abs(tn(vec2(0, e.y)).sub(tn(vec2(0, e.y.negate())))));
      const hatch = step(0.75, fract(Pw.x.add(Pw.y).mul(3.2)));
      const wetT = select(Pw.y.lessThan(U.waterY), float(1), float(0));
      col.assign(mix(col, mix(vec3(0.03, 0.06, 0.1), vec3(0.08, 0.2, 0.4), wetT), t.mul(hatch.mul(0.3).add(0.6))));
      col.addAssign(blue.mul(smoothstep(0.35, 0.9, edge)).mul(0.4));
      // pipes, dashed
      // the main, end on through the slice: an iron band with a dashed line down its middle
      col.assign(mix(col, vec3(0.07, 0.08, 0.1), smoothstep(0.4, 0.5, pr.g).mul(0.85)));
      col.addAssign(vec3(0.9, 0.42, 0.18).mul(smoothstep(0.86, 0.95, pr.g)).mul(step(0.5, fract(Pw.x.mul(0.9)))).mul(0.5));
      // rooms: an outline
      const re = abs(texture(projTex, puv.add(vec2(e.x, 0))).level(0).a.sub(texture(projTex, puv.sub(vec2(e.x, 0))).level(0).a))
        .add(abs(texture(projTex, puv.add(vec2(0, e.y))).level(0).a.sub(texture(projTex, puv.sub(vec2(0, e.y))).level(0).a)));
      col.assign(mix(col, vec3(0.09, 0.06, 0.04), smoothstep(0.3, 0.7, pr.a).mul(0.55)));
      col.addAssign(vec3(1.0, 0.75, 0.3).mul(smoothstep(0.2, 0.5, re)).mul(0.45));
      // the water table
      col.assign(mix(col, blue.mul(0.7), smoothstep(0.04, 0.0, abs(Pw.y.sub(U.waterTable))).mul(step(0.6, fract(Pw.x.mul(0.7)))).mul(float(1).sub(t)).mul(0.6)));
      // ceilings about to go
      col.addAssign(vec3(1.0, 0.15, 0.05).mul(G.crack.mul(G.crack)).mul(sin(U.time.mul(9)).mul(0.3).add(0.7)).mul(0.7));
      res.assign(vec4(col, 1));
    });
    return res;
  })();
  m.colorNode = out.rgb; m.opacityNode = out.a;
  return m;
}

export function makeWaterMaterial() {
  const m = new THREE.MeshBasicNodeMaterial({ fog: false, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const out = Fn(() => {
    const Pw = positionWorld;
    If(cutAway(Pw), () => { Discard(); });
    const v = sampleVol(Pw).toVar();
    If(v.b.lessThan(0.35).or(v.r.greaterThan(0.6)), () => { Discard(); });
    const t = U.time;
    const r1 = texture3D(noiseTex, vec3(Pw.xz.mul(0.5).add(vec2(t.mul(0.03), t.mul(0.017))), t.mul(0.05))).level(0);
    const r2 = texture3D(noiseTex, vec3(Pw.xz.mul(1.7).sub(vec2(t.mul(0.05), t.mul(-0.03))), t.mul(0.07).add(0.5))).level(0);
    const N = normalize(vec3(r1.r.sub(0.5).add(r2.g.sub(0.5).mul(0.5)).mul(0.35), 1, r1.b.sub(0.5).add(r2.a.sub(0.5).mul(0.5)).mul(0.35))).toVar();
    const V = normalize(cameraPosition.sub(Pw)).toVar();
    const fres = pow(float(1).sub(abs(dot(N, V))), 4).mul(0.9).add(0.08);
    const lamp = lampLight(Pw, N, false);
    const small = smallLights(Pw, N, false);
    const body = vec3(0.02, 0.06, 0.06).mul(U.lampColor.mul(lamp.amount.mul(U.lampPower).mul(0.35)).add(small.mul(0.5)).add(0.02));
    const Hl = normalize(lamp.l.add(V));
    const spec = U.lampColor.mul(lamp.amount.mul(pow(dot(N, Hl).max(0), 160)).mul(U.lampPower).mul(3)).add(small.mul(fres).mul(0.8));
    const edge = smoothstep(0.35, 0.5, v.r);                  // foam where it meets the wall
    const col = body.add(spec).add(vec3(0.25, 0.22, 0.18).mul(edge).mul(lamp.amount.mul(2).add(0.05)));
    return vec4(col, mix(0.7, 0.96, fres).add(U.xray.mul(0.1)).min(1));
  })();
  m.colorNode = out.rgb; m.opacityNode = out.a;
  return m;
}

// plain lit materials for the props, figures, furniture. opts: { spec, gloss, emissive, wrap, cutB (building style cut), noCut }
export function litMat(color, opts = {}) {
  const m = new THREE.MeshBasicNodeMaterial({ fog: false, side: opts.side ?? THREE.FrontSide });
  const c = color.isNode ? color : uniform(new THREE.Color(color));
  m.colorNode = Fn(() => {
    const Pw = positionWorld;
    if (!opts.noCut) If(cutAway(Pw), () => { Discard(); });
    const N = normalize(normalWorld).toVar();
    const alb = opts.albedo ? opts.albedo(Pw, N, c) : c;
    const col = shade(Pw, N, alb, { spec: opts.spec ? float(opts.spec) : null, gloss: float(opts.gloss ?? 40), wrap: opts.wrap ?? 0.15 });
    return vec4(opts.emissive ? col.add(opts.emissive) : col, 1);
  })();
  return m;
}

// emissive (glows, bulbs, lit windows) that still respects the cut
export function glowMat(color, k = 1, opts = {}) {
  const m = new THREE.MeshBasicNodeMaterial({ fog: false, transparent: !!opts.transparent, depthWrite: !opts.transparent, blending: opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending, side: opts.side ?? THREE.FrontSide });
  const c = uniform(new THREE.Color(color).multiplyScalar(k));
  m.colorNode = Fn(() => { If(cutAway(positionWorld), () => { Discard(); }); return vec4(c, 1); })();
  if (opts.opacity !== undefined) m.opacityNode = typeof opts.opacity === 'number' ? float(opts.opacity) : opts.opacity;
  m.userData.c = c;
  return m;
}

// building fronts: brick or dressed stone, rows of windows (some lit), a shopfront at street level, slate roof
// one material for all the houses and one for banks; each building's box carries bdata = (seed, tone, side)
const FAC = {};
export function facadeMat(kind) {
  const bank = kind === 'bank';
  if (FAC[kind]) return FAC[kind];
  const m = FAC[kind] = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide });
  const bd = varying(attribute('bdata', 'vec3'), 'vBData');
  const seed = bd.x, b = { tone: bd.y };
  m.colorNode = Fn(() => {
    const Pw = positionWorld;
    // the near row is lifted off entirely in the cutaway; the far row is sliced like the ground
    If(U.xray.greaterThan(0.5).and(Pw.z.lessThan(max(U.cutZ, select(bd.z.lessThan(0), float(1e3), float(-1e3))))), () => { Discard(); });
    const N = normalize(normalWorld).toVar();
    const inside = dot(N, cameraPosition.sub(Pw)).lessThan(0);                // looking at the back of a wall: interior
    const an = abs(N);
    const u = select(an.x.greaterThan(an.z), Pw.z, Pw.x), y = Pw.y;
    const roof = an.y.greaterThan(0.6);
    const fl = floor(y.div(2.9)), cellU = floor(u.div(2.1).add(seed));
    const fu = fract(u.div(2.1).add(seed)), fv = fract(y.div(2.9));
    const win = smoothstep(0.22, 0.25, fu).mul(smoothstep(0.78, 0.75, fu)).mul(smoothstep(0.25, 0.28, fv)).mul(smoothstep(0.85, 0.82, fv)).mul(step(1, fl)).toVar();
    // the ground floor: one long shop window and a door
    const shop = step(fl, 0.5).mul(smoothstep(0.2, 0.25, fv)).mul(smoothstep(0.82, 0.78, fv)).mul(step(0.08, fract(u.div(6.3).add(seed)))).mul(step(fract(u.div(6.3).add(seed)), 0.7));
    win.assign(max(win, shop.mul(bank ? 0 : 1)));
    const h = hash2(vec2(cellU, fl.add(seed)));
    const lit = step(bank ? 0.8 : 0.72, h).mul(win);
    const wall = bank
      ? mix(vec3(0.42, 0.4, 0.36), vec3(0.5, 0.48, 0.43), hash2(floor(vec2(u.div(0.9), y.div(0.45))))).mul(float(1).sub(smoothstep(0.03, 0.0, min(fract(u.div(0.9)), fract(y.div(0.45)))).mul(0.4)))
      : (() => { const bk = brickPattern(Pw, N, vec3(b.tone.mul(0.12).add(0.3), 0.12, 0.08), vec3(0.42, b.tone.mul(0.06).add(0.2), 0.12)); return mix(bk.col, vec3(0.34, 0.32, 0.29), bk.mortar); })();
    const glass = vec3(0.02, 0.025, 0.03);
    const alb = select(roof, vec3(0.07, 0.075, 0.085), mix(wall, glass, win)).toVar();
    // a band of stone at each floor, and the cornice
    alb.assign(mix(alb, vec3(0.45, 0.43, 0.38), smoothstep(0.03, 0.0, abs(fv.sub(0.02))).mul(step(an.y, 0.5))));
    const col = shade(Pw, N, alb, { spec: float(0.3), gloss: float(60) }).toVar();
    const warm = mix(vec3(1.0, 0.62, 0.28), vec3(0.95, 0.8, 0.55), hash2(vec2(cellU.add(3.3), fl)));
    col.addAssign(warm.mul(lit).mul(0.9).mul(select(roof, float(0), float(1))));
    // a shop's night light inside the ground floor
    col.addAssign(vec3(0.5, 0.35, 0.2).mul(shop).mul(step(0.5, hash2(vec2(cellU, seed)))).mul(0.25));
    col.assign(select(inside, vec3(0.025, 0.022, 0.02).add(U.xray.mul(0.03)), col));
    return vec4(col, 1);
  })();
  return m;
}
void lum; void int; void clamp; void min; void length;
