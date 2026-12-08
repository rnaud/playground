// Mycelia: how the growth is drawn.
//
//   sculpture   the dense mesh, displaced along its normal by the growth's height, shaded with the normal
//               of that displaced surface (both from the finalize kernel), coloured from the fields it
//               carries on its vertices: wet glowing slime, crusted lichen with lit cores, pale stone
//   tubes       one instanced capsule per hyphal segment, thickening with age and lifted to lie on the form
//   blooms      a ruffled funnel that unfurls where a hypha came to rest
import * as THREE from 'three/webgpu';
import {
  Fn, attribute, vertexIndex, instanceIndex, uniform, float, uint, vec2, vec3, vec4, positionGeometry, positionWorld, positionView, cameraPosition,
  transformNormalToView, normalGeometry, normalize, cross, dot, mix, max, min, exp, sin, cos, pow, abs, smoothstep, clamp, length, select, floor,
  dFdx, dFdy, mx_noise_float, time, frontFacing, sqrt, log, fract, varyingProperty, modelNormalMatrix,
} from 'three/tsl';
import { octDec, TIPS, FRUITS } from './sim.js';

const col = (hex) => new THREE.Color(hex);

// perturb a view-space normal by the screen-space gradient of a height (metres)
const bump = (N, h) => {
  const sx = dFdx(positionView), sy = dFdy(positionView);
  const r1 = cross(sy, N), r2 = cross(N, sx);
  const det = dot(sx, r1);
  const g = r1.mul(dFdx(h)).add(r2.mul(dFdy(h))).mul(select(det.lessThan(0), float(-1), float(1)));
  const n = N.mul(abs(det)).sub(g);
  return select(abs(det).greaterThan(1e-12).and(dot(n, n).greaterThan(1e-20)), normalize(n), N);
};

export function makeSculpture(sim, i, mesh, lightsNode) {
  const { posBuf, outBuf, TA, RA, sdfSlot } = sim.nodes;
  const u = {
    stone: uniform(col('#8d8577')), stoneRough: uniform(0.72),
    c0: uniform(col('#ffd34d')), c1: uniform(col('#4dffd0')), c2: uniform(col('#ff5fa2')),
    rdA: uniform(col('#3d5a3a')), rdB: uniform(col('#c9d46a')), rdGlow: uniform(col('#a6ff7a')),
    glowS: uniform(1.6), glowR: uniform(1.0), wet: uniform(1),
    spot: uniform(new THREE.Vector3(0, 3, 0)), spotI: uniform(1),
    lamp: uniform(new THREE.Vector3()), lampI: uniform(0),
    micro: uniform(1),
  };

  const build = (lod) => {
    const mat = new THREE.MeshStandardNodeMaterial({ metalness: 0 });
    mat.lightsNode = lightsNode;
    const idx = lod ? attribute('fineIdx', 'uint') : vertexIndex;
    const O = outBuf.element(idx);
    const nBase = lod ? normalGeometry : Fn(() => octDec(posBuf.element(idx).w))();
    mat.positionNode = positionGeometry.add(nBase.mul(O.w));
    const vT = TA.element(idx).toVarying('vT'), vR = RA.element(idx).toVarying('vR'), vN = O.xyz.toVarying('vN'), vH = O.w.toVarying('vH');
    const vP = positionGeometry.toVarying('vP');

    // what is growing here
    const amt = (t) => float(1).sub(exp(max(t.sub(0.5), 0).mul(-0.42)));
    const a0 = amt(vT.x), a1 = amt(vT.y), a2 = amt(vT.z);
    const aSum = a0.add(a1).add(a2).max(1e-4);
    const slimeC = u.c0.mul(a0).add(u.c1.mul(a1)).add(u.c2.mul(a2)).div(aSum);
    const slimeA = float(1).sub(float(1).sub(a0).mul(float(1).sub(a1)).mul(float(1).sub(a2)));
    const pulse = sin(vT.w).mul(0.5).add(0.5);
    const rdA = smoothstep(0.04, 0.2, vR.y), rdCore = smoothstep(0.15, 0.33, vR.y);
    const ts = vT.x.add(vT.y).add(vT.z);
    const grow = max(slimeA, rdA);

    // grain: fine pores on stone, areoles on lichen, ripples under the slime
    const n1 = mx_noise_float(vP.mul(340)), n2 = mx_noise_float(vP.mul(1300).add(7.3)), n3 = mx_noise_float(vP.mul(95).add(3.1));
    // protoplasm: granules streaming inside the veins (this is what you find when you go in close)
    const gran = mx_noise_float(vP.mul(2300).add(vec3(0, time.mul(0.5), time.mul(0.23)))).mul(0.5).add(0.5);
    const core = smoothstep(0.3, 0.9, slimeA);
    const microH = n1.mul(0.00012).add(n2.mul(0.00005)).mul(mix(0.6, 2.4, rdA)).mul(mix(1, 0.3, slimeA)).add(gran.mul(slimeA).mul(0.00016)).mul(u.micro);

    const lichen = mix(u.rdA, u.rdB, rdCore).mul(n1.mul(0.18).add(0.9)).mul(mix(1, 0.55, smoothstep(0, 0.45, rdA).mul(smoothstep(0.9, 0.45, rdA))));
    const stone = u.stone.mul(n3.mul(0.07).add(n1.mul(0.04)).add(0.95)).mul(mix(0.62, 1, smoothstep(0.35, 0.95, vR.w)));
    const alb = mix(mix(stone, lichen, rdA.mul(0.94)), mix(slimeC.mul(slimeC).mul(0.34), slimeC.mul(0.6), core), slimeA.mul(0.92));
    mat.colorNode = vec4(alb, 1);
    mat.roughnessNode = mix(mix(u.stoneRough, float(0.88), rdA), float(0.24), slimeA.mul(u.wet)).add(n2.mul(0.04));

    const Nv = transformNormalToView(normalize(vN));
    mat.normalNode = bump(normalize(Nv), microH);

    // occlusion from the distance field: how much room is there above this point?
    const ao = Fn(() => {
      const nl = normalize(vN);
      const d1 = sdfSlot(vP.add(nl.mul(0.02)), float(i)).w, d2 = sdfSlot(vP.add(nl.mul(0.06)), float(i)).w;
      return clamp(d1.div(0.02).mul(0.5).add(d2.div(0.06).mul(0.5)), 0, 1).mul(0.75).add(0.25);
    })();
    mat.aoNode = ao;

    // bioluminescence, and light let through the thin wet body of the growth
    mat.emissiveNode = Fn(() => {
      const nW = normalize(modelNormalMatrix.mul(vN));
      const V = normalize(cameraPosition.sub(positionWorld));
      const veins = slimeC.mul(slimeA).mul(pulse.mul(0.75).add(0.25)).mul(gran.mul(core).mul(1.1).add(0.45)).mul(u.glowS)
        .add(slimeC.mul(float(1).sub(exp(ts.mul(-2.2)))).mul(0.05));
      const cores = u.rdGlow.mul(rdCore.mul(rdCore)).mul(u.glowR).mul(n1.mul(0.25).add(0.85));
      const food = vec3(1.0, 0.62, 0.2).mul(smoothstep(0.05, 1.5, vR.z)).mul(0.5);
      const L = normalize(u.spot.sub(positionWorld));
      const back = pow(clamp(dot(V, L.add(nW.mul(0.45)).normalize().negate()), 0, 1), 3).mul(u.spotI).mul(0.5)
        .add(pow(clamp(dot(nW, L).mul(0.5).add(0.5), 0, 1), 2).mul(0.05));
      const thin = slimeC.mul(slimeA).add(lichen.mul(rdA).mul(0.5)).mul(back);
      const rim = pow(float(1).sub(clamp(dot(nW, V), 0, 1)), 3).mul(grow).mul(0.25);
      return veins.add(cores).add(food).add(thin).add(veins.add(cores).mul(rim)).mul(ao.mul(0.5).add(0.5));
    })();
    return mat;
  };

  const fine = new THREE.Mesh(mesh.fineGeo, build(false));
  const lod = new THREE.Mesh(mesh.lodGeo, build(true));
  fine.receiveShadow = lod.receiveShadow = true;
  fine.frustumCulled = lod.frustumCulled = false;
  return { fine, lod, u };
}

// ---- hyphae: instanced capsules
function capsuleGeo(radial, cap) {
  const pos = [], idx = [];
  const ring = (y, s) => { for (let k = 0; k < radial; k++) { const a = k / radial * Math.PI * 2; pos.push(Math.cos(a) * s, y, Math.sin(a) * s); } };
  ring(0, 1); ring(1, 1);
  const quad = (r0, r1) => { for (let k = 0; k < radial; k++) { const a = r0 * radial + k, b = r0 * radial + (k + 1) % radial, c = r1 * radial + k, d = r1 * radial + (k + 1) % radial; idx.push(a, c, b, b, c, d); } };
  quad(0, 1);
  if (cap) {
    ring(1 + Math.sin(0.8), Math.cos(0.8)); quad(1, 2);
    const apex = pos.length / 3; pos.push(0, 2, 0);
    for (let k = 0; k < radial; k++) idx.push(2 * radial + k, apex, 2 * radial + (k + 1) % radial);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  return g;
}

export function makeHyphae(sim, i, lightsNode) {
  const { segs, fruits, sdfSlot } = sim.nodes, SEGS = sim.SEGS;
  const u = {
    step: uniform(0), r0: uniform(0.0011), body: uniform(col('#d9cfb4')), glow: uniform(col('#9dffc0')), glowI: uniform(1.2),
    bloomA: uniform(col('#f2e6c8')), bloomB: uniform(col('#ffb060')), bloomSize: uniform(0.016), bloomGlow: uniform(1.4),
    spot: uniform(new THREE.Vector3(0, 3, 0)), spotI: uniform(1),
  };
  const grad = (p) => normalize(sdfSlot(p, float(i)).xyz);

  const tube = (geo) => {
    const mat = new THREE.MeshStandardNodeMaterial({ metalness: 0, roughness: 0.42 });
    mat.lightsNode = lightsNode;
    const sa = instanceIndex.add(uint(i * SEGS)).mul(uint(2));
    const A = segs.element(sa), B = segs.element(sa.add(uint(1)));
    const age = max(u.step.sub(A.w), 0);
    const live = select(B.w.greaterThan(0), float(1), float(0));
    // young tips are thin; the cord goes on thickening for as long as it lives
    const r = u.r0.mul(B.w).mul(float(0.3).add(float(0.7).mul(float(1).sub(exp(age.mul(-0.012))))).add(log(age.mul(0.0012).add(1)).mul(0.55))).mul(live);
    const g = positionGeometry;
    const along = min(g.y, 1), capUp = max(g.y.sub(1), 0);
    const vNrm = varyingProperty('vec3', 'vTubeN'), vAge = varyingProperty('float', 'vTubeAge'), vBirth = varyingProperty('float', 'vTubeBirth');
    mat.positionNode = Fn(() => {
      const p0 = A.xyz.add(grad(A.xyz).mul(r.mul(0.7))), p1 = B.xyz.add(grad(B.xyz).mul(r.mul(0.7)));
      const ax = normalize(p1.sub(p0).add(vec3(0, 1e-6, 0))).toVar();
      const X = normalize(cross(ax, vec3(0.37, 0.89, 0.27))).toVar(), Z = cross(ax, X).toVar();
      const rad = X.mul(g.x).add(Z.mul(g.z)).toVar();
      vNrm.assign(normalize(rad.add(ax.mul(capUp))));
      vAge.assign(age); vBirth.assign(A.w);
      return mix(p0, p1, along).add(rad.mul(r)).add(ax.mul(capUp.mul(r)));
    })();
    const young = exp(vAge.mul(-0.01));
    mat.colorNode = vec4(mix(u.body, u.glow.mul(0.5).add(0.5), young.mul(0.6)).mul(mix(0.55, 1, exp(vAge.mul(-0.0006)))), 1);
    mat.normalNode = transformNormalToView(normalize(vNrm));
    mat.emissiveNode = Fn(() => {
      const wave = pow(sin(vBirth.mul(0.035).sub(time.mul(2.2))).mul(0.5).add(0.5), 6);
      const V = normalize(cameraPosition.sub(positionWorld)), L = normalize(u.spot.sub(positionWorld));
      const back = pow(clamp(dot(V, L.negate()), 0, 1), 2).mul(u.spotI).mul(0.25);
      return u.glow.mul(young.mul(1.6).add(wave.mul(0.5)).add(0.06).mul(u.glowI)).add(u.body.mul(back));
    })();
    const m = new THREE.Mesh(geo, mat);
    m.count = 1; m.frustumCulled = false; m.receiveShadow = true;
    return m;
  };
  const near = tube(capsuleGeo(7, true)), far = tube(capsuleGeo(4, false));

  // ---- blooms
  const NR = 9, NT = 30, bp = [], bi = [];
  for (let a = 0; a <= NR; a++) for (let b = 0; b <= NT; b++) bp.push(a / NR, b / NT * Math.PI * 2, 0);
  for (let a = 0; a < NR; a++) for (let b = 0; b < NT; b++) { const q = a * (NT + 1) + b; bi.push(q, q + NT + 1, q + 1, q + 1, q + NT + 1, q + NT + 2); }
  const bgeo = new THREE.BufferGeometry();
  bgeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(bp), 3)); bgeo.setIndex(bi);
  const bmat = new THREE.MeshStandardNodeMaterial({ metalness: 0, roughness: 0.5, side: THREE.DoubleSide });
  bmat.lightsNode = lightsNode;
  const fa = instanceIndex.add(uint(i * FRUITS)).mul(uint(2));
  const FA = fruits.element(fa), FB = fruits.element(fa.add(uint(1)));
  const vBN = varyingProperty('vec3', 'vBloomN'), vBr = varyingProperty('float', 'vBloomR'), vBs = varyingProperty('float', 'vBloomS');
  bmat.positionNode = Fn(() => {
    const seed = FB.w, age = max(u.step.sub(FA.w), 0);
    const s = float(1).sub(exp(age.mul(-0.0035))).mul(select(seed.greaterThan(0), float(1), float(0))).toVar();
    const R = u.bloomSize.mul(seed.mul(0.9).add(0.45)).mul(s).toVar();
    const n = normalize(FB.xyz.add(vec3(0, 1e-5, 0))).toVar();
    const X = normalize(cross(n, vec3(0.31, 0.2, 0.93))).toVar(), Z = cross(n, X).toVar();
    const n1 = floor(seed.mul(41).mod(4)).add(4), ph = seed.mul(60);
    const shape = (r, th) => {
      const rho = r.mul(0.1).add(pow(r, 3).mul(0.9)).mul(R);
      const ruff = sin(th.mul(n1).add(ph)).mul(pow(r, 4)).mul(s.mul(s)).mul(0.24)
        .add(sin(th.mul(n1.mul(2).add(1)).sub(ph.mul(1.7))).mul(pow(r, 7)).mul(s.mul(s).mul(s)).mul(0.13));
      const y = pow(r, 0.8).mul(float(1).sub(s.mul(0.3))).mul(0.95).add(ruff).mul(R);
      const rr = rho.mul(float(1).add(ruff.mul(0.6)));
      return FA.xyz.add(X.mul(cos(th).mul(rr))).add(Z.mul(sin(th).mul(rr))).add(n.mul(y.sub(R.mul(0.04))));
    };
    const r = positionGeometry.x, th = positionGeometry.y;
    const p = shape(r, th).toVar(), pr = shape(r.add(0.02), th), pt = shape(r, th.add(0.03));
    vBN.assign(normalize(cross(pt.sub(p), pr.sub(p)).add(n.mul(1e-7))));
    vBr.assign(r); vBs.assign(seed);
    return p;
  })();
  const gill = sin(positionGeometry.y.toVarying('vBloomTh').mul(46)).mul(0.5).add(0.5);
  bmat.colorNode = vec4(mix(u.bloomA, u.bloomB, smoothstep(0.35, 1, vBr)).mul(gill.mul(0.25).mul(vBr).oneMinus()), 1);
  bmat.normalNode = transformNormalToView(normalize(vBN)).mul(select(frontFacing, float(1), float(-1)));
  bmat.emissiveNode = Fn(() => {
    const V = normalize(cameraPosition.sub(positionWorld)), L = normalize(u.spot.sub(positionWorld));
    const back = pow(clamp(dot(V, L.negate()).mul(0.5).add(0.5), 0, 1), 2).mul(u.spotI).mul(0.22);
    const breathe = sin(time.mul(1.3).add(vBs.mul(40))).mul(0.25).add(0.75);
    return u.bloomB.mul(pow(vBr, 2.5).mul(u.bloomGlow).mul(breathe)).add(u.bloomA.mul(back)).add(u.glow.mul(float(1).sub(vBr).mul(0.25)));
  })();
  const blooms = new THREE.Mesh(bgeo, bmat);
  blooms.count = FRUITS; blooms.frustumCulled = false;

  return { near, far, blooms, u };
}
