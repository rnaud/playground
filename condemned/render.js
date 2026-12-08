// Condemned: drawing the site. Every piece of the building is one mesh whose vertices place themselves
// from storage buffers the physics writes (position, rotation); the same mesh draws the gritty real view
// and the blueprint (flat drafting blue, member outlines from per-triangle edge masks, load paths in amber),
// blended by one uniform. Neighbours, ground, water, charges, dust, chips, flashes and shock rings round it out.

import * as THREE from 'three/webgpu';
import {
  Fn, float, vec2, vec3, vec4, uint, instanceIndex, instancedArray, positionGeometry, normalGeometry, normalLocal, attribute, uniform,
  mix, smoothstep, step, abs, max, min, floor, fract, dot, length, cross, sin, cos, pow, clamp, select, mx_noise_float, positionWorld,
  screenUV, pass, varying, uv, normalize, exp, fwidth, normalView, time, screenCoordinate, interleavedGradientNoise, acesFilmicToneMapping, sRGBTransferOETF, mod, atan,
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';

const MAX_DUST = 3200, MAX_CHIP = 1400, MAX_CHARGE = 24, MAX_FLASH = 12, MAX_PROPS = 64;
const lin = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255].map((c) => Math.pow(c, 2.2));
const fall = (hi, lo, x) => smoothstep(lo, hi, x).oneMinus();            // 1 below lo, 0 above hi

export async function createView(canvas) {
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  await renderer.init();
  if (!renderer.backend.isWebGPUBackend) throw new Error('WebGPU is not available');
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.5, 900);
  const U = {
    bp: uniform(1),                // 0 real view .. 1 blueprint
    hoverMember: uniform(-1), selMember: uniform(-1),
    storey: uniform(3.2),
    t: uniform(0),
    sunDir: uniform(new THREE.Vector3(0.55, 0.62, 0.32).normalize()),
    zoneA: uniform(new THREE.Vector4(0, 0, 0, 0)), zoneB: uniform(new THREE.Vector4(0, 0, 0, 0)), zoneN: uniform(0),
    site: uniform(new THREE.Vector4(0, 0, 20, 20)),
    roadA: uniform(new THREE.Vector4(0, 0, 0, 0)), roadB: uniform(new THREE.Vector4(0, 0, 0, 0)),
    hole: uniform(new THREE.Vector4(0, 0, 0, 0)),
    flash: uniform(0), exposure: uniform(1.0), result: uniform(0),
    grassTint: uniform(new THREE.Color(0.2, 0.26, 0.1)),
  };

  // ---- sky and light ---------------------------------------------------------------------------------------
  scene.backgroundNode = Fn(() => {
    const y = screenUV.y.oneMinus(), x = screenUV.x;
    const real = mix(vec3(0.62, 0.66, 0.66), vec3(0.3, 0.42, 0.55), smoothstep(0.35, 1.0, y)).add(vec3(0.08, 0.06, 0.03).mul(fall(0.55, 0.25, y)));
    const haze = mx_noise_float(vec3(x.mul(3), y.mul(6), U.t.mul(0.02))).mul(0.03);
    const bpc = mix(vec3(0.02, 0.1, 0.22), vec3(0.05, 0.17, 0.33), y);
    return mix(real.add(haze), bpc, U.bp);
  })();
  const sun = new THREE.DirectionalLight(0xfff0dc, 3.1);
  sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.06; sun.shadow.radius = 2;
  scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight(0xcfdbe6, 0x5a4a38, 1.25); scene.add(hemi);
  const fill = new THREE.DirectionalLight(0xa8c0dc, 0.5); fill.position.set(-40, 25, -30); scene.add(fill);
  const blastLight = new THREE.PointLight(0xffb060, 0, 90, 1.6); scene.add(blastLight);

  // ---- pieces ------------------------------------------------------------------------------------------------
  let NP = 1;
  let sP, sQ, sR, sI, sF, pieceMesh = null, PA, QA, FA;
  const qrot = (v, q) => { const t = cross(q.xyz, v).mul(2); return v.add(t.mul(q.w)).add(cross(q.xyz, t)); };

  // a blueprint line from barycentrics and per-edge weights
  const edgeLine = (bary, mask, wpx) => {
    const fw = fwidth(bary).max(vec3(1e-5));
    const d = bary.div(fw.mul(wpx));
    const l = (k) => smoothstep(0.5, 1.6, k).oneMinus();
    return max(max(l(d.x).mul(mask.x), l(d.y).mul(mask.y)), l(d.z).mul(mask.z));
  };

  const MATCOL = [lin(0x9a968e), lin(0x8e4a33), lin(0x6b3a2a), lin(0xb4ada2), lin(0xc9d3d6), lin(0x8d8a84), lin(0x8a6a48)];

  function buildPieces(st) {
    if (pieceMesh) { scene.remove(pieceMesh); pieceMesh.geometry.dispose(); }
    const P = st.pieces; NP = Math.max(1, P.length);
    sP = instancedArray(new Float32Array(NP * 4), 'vec4'); sQ = instancedArray(new Float32Array(NP * 4), 'vec4');
    sR = instancedArray(new Float32Array(NP * 4), 'vec4'); sI = instancedArray(new Float32Array(NP * 4), 'vec4'); sF = instancedArray(new Float32Array(NP * 4), 'vec4');
    PA = sP.value.array; QA = sQ.value.array; FA = sF.value.array;
    const R = sR.value.array, I = sI.value.array;
    let nv = 0; for (const p of P) nv += p.pos.length / 3;
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), aux = new Float32Array(nv * 2), bar = new Float32Array(nv * 3), em = new Float32Array(nv * 3);
    let at = 0;
    P.forEach((p, i) => {
      const k = p.pos.length / 3;
      pos.set(p.pos, at * 3); nor.set(p.nor, at * 3); bar.set(p.bary, at * 3); em.set(p.emask, at * 3);
      for (let v = 0; v < k; v++) { aux[(at + v) * 2] = i; aux[(at + v) * 2 + 1] = p.inner[v]; }
      at += k;
      PA[i * 4] = p.c[0]; PA[i * 4 + 1] = p.c[1]; PA[i * 4 + 2] = p.c[2]; PA[i * 4 + 3] = 1; QA[i * 4 + 3] = 1;
      R[i * 4] = p.c[0]; R[i * 4 + 1] = p.c[1]; R[i * 4 + 2] = p.c[2]; R[i * 4 + 3] = ((i * 2654435761) % 1000) / 1000;
      I[i * 4] = p.mat; I[i * 4 + 1] = p.kind; I[i * 4 + 2] = st.loadNorm[i]; I[i * 4 + 3] = p.member;
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('aux', new THREE.BufferAttribute(aux, 2)); geo.setAttribute('bary', new THREE.BufferAttribute(bar, 3)); geo.setAttribute('emask', new THREE.BufferAttribute(em, 3));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);

    const a = attribute('aux', 'vec2'), bid = uint(a.x.add(0.5));
    const vIn = varying(a.y), vBar = varying(attribute('bary', 'vec3')), vEm = varying(attribute('emask', 'vec3'));
    const vI = varying(sI.element(bid)), vF = varying(sF.element(bid)), vR = varying(sR.element(bid));
    const vRest = varying(positionGeometry.add(sR.element(bid).xyz)), vN = varying(normalGeometry);
    const m = new THREE.MeshStandardNodeMaterial({ side: THREE.FrontSide });
    m.positionNode = Fn(() => {
      const p = sP.element(bid), q = sQ.element(bid);
      normalLocal.assign(qrot(normalGeometry, q));
      const vis = select(p.y.lessThan(-50), float(0), p.w);
      return qrot(positionGeometry, q).mul(vis).add(p.xyz);
    })();

    const mat = vI.x, kind = vI.y, load = vI.z, member = vI.w, seed = vR.w;
    const is = (x, id) => abs(x.sub(id)).lessThan(0.5);
    const rp = vRest, an = abs(vN);
    const inner = smoothstep(0.5, 0.9, vIn);
    // a horizontal coordinate along the face (whichever axis the face does not face)
    const u = select(an.x.greaterThan(an.z), rp.z, rp.x), vy = rp.y;
    const n1 = mx_noise_float(rp.mul(0.55)).mul(0.5).add(0.5), n2 = mx_noise_float(rp.mul(3.1)).mul(0.5).add(0.5), n3 = mx_noise_float(rp.mul(13)).mul(0.5).add(0.5);
    // concrete: weathered, board-formed, streaked under every ledge
    const streak = mx_noise_float(vec3(u.mul(2.4), vy.mul(0.15), seed)).mul(0.5).add(0.5);
    const board = smoothstep(0.42, 0.5, abs(fract(vy.div(0.3)).sub(0.5))).mul(an.y.lessThan(0.5).select(float(1), float(0))).mul(0.06);
    const conc = vec3(...MATCOL[0]).mul(n1.mul(0.25).add(0.82)).mul(streak.mul(0.22).add(0.86)).mul(n3.mul(0.12).add(0.94)).sub(board);
    // brick: running bond, the courses following the face
    const bu = u.div(0.46).add(floor(vy.div(0.21)).mul(0.5)), bv = vy.div(0.21);
    const mortar = max(smoothstep(0.43, 0.48, abs(fract(bu).sub(0.5))), smoothstep(0.38, 0.46, abs(fract(bv).sub(0.5))));
    const bid2 = fract(sin(dot(floor(vec2(bu, bv)), vec2(12.9898, 78.233))).mul(43758.5453));
    const soot = smoothstep(0.55, 1.0, vy.div(28)).mul(0.55);
    const brick = mix(vec3(...MATCOL[1]).mul(bid2.mul(0.35).add(0.75)).mul(n3.mul(0.2).add(0.85)), vec3(0.42, 0.4, 0.37), mortar.mul(0.8)).mul(soot.oneMinus());
    // steel: red oxide primer with rust
    const rust = smoothstep(0.45, 0.8, mx_noise_float(rp.mul(1.7)).mul(0.5).add(0.5).add(n3.mul(0.2)));
    const steel = mix(vec3(...MATCOL[2]), vec3(0.22, 0.09, 0.04), rust.mul(0.7));
    // facade: panels with a grid of windows per storey
    const fy = fract(vy.div(U.storey)), fu = fract(u.div(1.7));
    const win = smoothstep(0.26, 0.29, fy).mul(fall(0.8, 0.77, fy)).mul(smoothstep(0.12, 0.15, fu)).mul(fall(0.88, 0.85, fu)).mul(an.y.lessThan(0.5).select(float(1), float(0)));
    const frame = smoothstep(0.24, 0.26, fy).mul(fall(0.82, 0.8, fy)).mul(smoothstep(0.1, 0.12, fu)).mul(fall(0.9, 0.88, fu)).mul(an.y.lessThan(0.5).select(float(1), float(0)));
    const sky = mix(vec3(0.05, 0.07, 0.09), vec3(0.2, 0.26, 0.3), n1).add(mx_noise_float(vec3(floor(u.div(1.7)), floor(vy.div(U.storey)), 3)).mul(0.06));
    const facadeWall = mix(vec3(...MATCOL[3]).mul(n1.mul(0.18).add(0.86)).mul(streak.mul(0.15).add(0.9)), vec3(0.82, 0.8, 0.76), frame.sub(win).clamp(0, 1));
    const facade = mix(facadeWall, sky, win);
    // tank: pale painted plate with a band and drips
    const band = smoothstep(0.02, 0.0, abs(fract(vy.div(6)).sub(0.55)).sub(0.06)).mul(0.6);
    const tank = mix(vec3(...MATCOL[4]).mul(n1.mul(0.1).add(0.92)), vec3(0.17, 0.32, 0.45), band).mul(streak.mul(0.25).add(0.8)).mul(rust.mul(-0.25).add(1));
    // deck: road surface on top, concrete under
    const top = vN.y.greaterThan(0.7);
    const lane = smoothstep(0.08, 0.06, abs(rp.z)).mul(step(0.5, fract(rp.x.div(4)))).mul(0.8);
    const deck = select(top, mix(vec3(0.07, 0.07, 0.075).mul(n3.mul(0.4).add(0.8)), vec3(0.85, 0.8, 0.55), lane), conc);
    const timber = vec3(...MATCOL[6]).mul(mx_noise_float(vec3(u.mul(0.6), vy.mul(14), seed)).mul(0.2).add(0.8));
    const surf = select(is(mat, 1), brick, select(is(mat, 2), steel, select(is(mat, 3), facade, select(is(mat, 4), tank, select(is(mat, 5), deck, select(is(mat, 6), timber, conc))))));
    const broken = mix(vec3(0.62, 0.6, 0.56), vec3(0.78, 0.76, 0.7), n3).mul(n2.mul(0.25).add(0.75)).mul(select(is(mat, 1), vec3(1.1, 0.75, 0.6), vec3(1, 1, 1)));
    const realCol = mix(surf, broken, inner);
    const outside = vF.x;                                                    // 1 for pieces that ended outside the drop zone
    const realOut = mix(realCol, mix(realCol, vec3(0.9, 0.15, 0.08), 0.55), outside.mul(U.result));

    // blueprint: drafting blue fill, edges in white, load in amber, the member under the cursor lit
    const shade = dot(normalize(vN), normalize(vec3(0.4, 0.8, 0.3))).mul(0.5).add(0.5);
    const hot = smoothstep(0.35, 1.0, load);
    const fillBp = mix(vec3(0.05, 0.22, 0.42), vec3(0.95, 0.55, 0.12), hot.mul(0.85)).mul(shade.mul(0.45).add(0.65));
    const hov = is(member, U.hoverMember).select(float(1), float(0)), sel = is(member, U.selMember).select(float(1), float(0)), charged = vF.z;
    const line = edgeLine(vBar, vEm, float(1.15));
    const isWall = is(kind, 3).or(is(kind, 12));
    let bpCol = mix(fillBp, vec3(0.75, 0.9, 1.0), hov.mul(0.45));
    bpCol = mix(bpCol, vec3(1.0, 0.42, 0.12), max(charged, sel).mul(0.7));
    bpCol = mix(bpCol, vec3(1.0, 0.2, 0.15), outside.mul(U.result).mul(0.8));
    const lineCol = mix(vec3(0.82, 0.93, 1.0), vec3(1, 1, 1), hov);
    const bpFinal = mix(bpCol, lineCol, line);
    // in the blueprint the facade is drawn as outlines only, so the frame behind it shows
    const keep = select(isWall, max(line, hov.mul(0.0)), float(1));
    m.colorNode = mix(realOut, vec3(0), U.bp);
    m.emissiveNode = mix(vec3(0), bpFinal, U.bp).add(vec3(1.0, 0.45, 0.1).mul(charged.mul(sin(U.t.mul(8)).mul(0.5).add(0.5)).mul(0.25).mul(U.bp.oneMinus())));
    m.roughnessNode = select(is(mat, 3).and(win.greaterThan(0.5)), float(0.12), select(is(mat, 2).or(is(mat, 4)), float(0.55), float(0.9)));
    m.metalnessNode = select(is(mat, 4), float(0.15), float(0));
    m.opacityNode = mix(float(1), keep, step(0.5, U.bp));
    m.alphaTest = 0.5;
    pieceMesh = new THREE.Mesh(geo, m);
    pieceMesh.castShadow = true; pieceMesh.receiveShadow = true; pieceMesh.frustumCulled = false;
    scene.add(pieceMesh);
  }

  // ---- neighbours and props: static boxes, roofs, cylinders merged into one mesh ---------------------------
  const sD = instancedArray(new Float32Array(MAX_PROPS * 4), 'vec4');      // damage, flash, protected, value
  const DA = sD.value.array;
  let propMesh = null;
  function buildProps(parts) {
    if (propMesh) { scene.remove(propMesh); propMesh.geometry.dispose(); }
    const pos = [], nor = [], col = [], aux = [], bar = [], em = [];
    const quad = (a, b, c, d, n, color, id, style) => {
      for (const [p, k] of [[a, 0], [b, 1], [c, 2], [a, 0], [c, 1], [d, 2]]) { pos.push(...p); nor.push(...n); col.push(...color); aux.push(id, style); }
      bar.push(1, 0, 0, 0, 1, 0, 0, 0, 1, 1, 0, 0, 0, 1, 0, 0, 0, 1);
      em.push(1, 0, 1, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1);
    };
    const tri = (a, b, c, n, color, id, style) => { for (const p of [a, b, c]) { pos.push(...p); nor.push(...n); col.push(...color); aux.push(id, style); } bar.push(1, 0, 0, 0, 1, 0, 0, 0, 1); em.push(1, 1, 1, 1, 1, 1, 1, 1, 1); };
    const R = (x, z, r) => [x * Math.cos(r) + z * Math.sin(r), -x * Math.sin(r) + z * Math.cos(r)];
    for (const p of parts) {
      const [cx, cy, cz] = p.c, [hx, hy, hz] = p.h, r = p.rot || 0, color = p.color, id = p.id ?? -1, st = p.style || 0;
      const W = (x, y, z) => { const [a, b] = R(x, z, r); return [cx + a, cy + y, cz + b]; };
      const N = (x, y, z) => { const [a, b] = R(x, z, r); return [a, y, b]; };
      if (p.type === 'box') {
        quad(W(hx, -hy, -hz), W(hx, hy, -hz), W(hx, hy, hz), W(hx, -hy, hz), N(1, 0, 0), color, id, st);
        quad(W(-hx, -hy, hz), W(-hx, hy, hz), W(-hx, hy, -hz), W(-hx, -hy, -hz), N(-1, 0, 0), color, id, st);
        quad(W(-hx, hy, -hz), W(-hx, hy, hz), W(hx, hy, hz), W(hx, hy, -hz), N(0, 1, 0), color, id, st);
        quad(W(-hx, -hy, hz), W(hx, -hy, hz), W(hx, hy, hz), W(-hx, hy, hz), N(0, 0, 1), color, id, st);
        quad(W(hx, -hy, -hz), W(-hx, -hy, -hz), W(-hx, hy, -hz), W(hx, hy, -hz), N(0, 0, -1), color, id, st);
      } else if (p.type === 'roof') {                                  // a gable along x: ridge at cy+hy
        const s = Math.hypot(hz, hy);
        quad(W(-hx, -hy, hz), W(hx, -hy, hz), W(hx, hy, 0), W(-hx, hy, 0), N(0, hz / s, hy / s), color, id, st);
        quad(W(hx, -hy, -hz), W(-hx, -hy, -hz), W(-hx, hy, 0), W(hx, hy, 0), N(0, hz / s, -hy / s), color, id, st);
        tri(W(hx, -hy, hz), W(hx, -hy, -hz), W(hx, hy, 0), N(1, 0, 0), p.gable || color, id, p.gableStyle ?? 0);
        tri(W(-hx, -hy, -hz), W(-hx, -hy, hz), W(-hx, hy, 0), N(-1, 0, 0), p.gable || color, id, p.gableStyle ?? 0);
      } else if (p.type === 'cyl' || p.type === 'cone') {
        const seg = p.seg || 14, rt = p.type === 'cone' ? 0.001 : hx;
        for (let k = 0; k < seg; k++) {
          const a0 = k / seg * 6.2832, a1 = (k + 1) / seg * 6.2832, am = (a0 + a1) / 2;
          const sl = (hx - rt) / (2 * hy), nl = Math.hypot(1, sl);
          quad([cx + Math.cos(a0) * hx, cy - hy, cz + Math.sin(a0) * hx], [cx + Math.cos(a0) * rt, cy + hy, cz + Math.sin(a0) * rt], [cx + Math.cos(a1) * rt, cy + hy, cz + Math.sin(a1) * rt], [cx + Math.cos(a1) * hx, cy - hy, cz + Math.sin(a1) * hx], [Math.cos(am) / nl, sl / nl, Math.sin(am) / nl], color, id, st);
          if (p.type === 'cyl') tri([cx, cy + hy, cz], [cx + Math.cos(a1) * hx, cy + hy, cz + Math.sin(a1) * hx], [cx + Math.cos(a0) * hx, cy + hy, cz + Math.sin(a0) * hx], [0, 1, 0], color, id, st);
        }
      } else if (p.type === 'blob') {                                   // a lumpy crown of a tree
        const g = new THREE.IcosahedronGeometry(1, 1).toNonIndexed(), a = g.attributes.position.array;
        for (let k = 0; k < a.length; k += 9) {
          const v = [0, 1, 2].map((j) => { const x = a[k + j * 3], y = a[k + j * 3 + 1], z = a[k + j * 3 + 2], w = 1 + 0.18 * Math.sin(x * 5 + z * 3 + cx) * Math.cos(y * 4 + cz); return [cx + x * hx * w, cy + y * hy * w, cz + z * hz * w]; });
          const e1 = v[1].map((t, j) => t - v[0][j]), e2 = v[2].map((t, j) => t - v[0][j]), n = cross3(e1, e2), l = Math.hypot(...n) || 1;
          tri(v[0], v[1], v[2], n.map((t) => t / l), color, id, st);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('pcol', new THREE.Float32BufferAttribute(col, 3)); geo.setAttribute('aux', new THREE.Float32BufferAttribute(aux, 2));
    geo.setAttribute('bary', new THREE.Float32BufferAttribute(bar, 3)); geo.setAttribute('emask', new THREE.Float32BufferAttribute(em, 3));
    const m = new THREE.MeshStandardNodeMaterial();
    const a = attribute('aux', 'vec2'), pid = a.x, style = a.y, c = attribute('pcol', 'vec3');
    const dmg = sD.element(uint(max(pid, 0).add(0.5))), vD = varying(select(pid.lessThan(0), vec4(0, 0, 0, 0), dmg)), vSt = varying(style), vC = varying(c);
    const vBar = varying(attribute('bary', 'vec3')), vEm = varying(attribute('emask', 'vec3')), vNo = varying(normalGeometry);
    const wp = positionWorld, an = abs(vNo), u = select(an.x.greaterThan(an.z), wp.z, wp.x);
    const is = (x, id) => abs(x.sub(id)).lessThan(0.5);
    const n1 = mx_noise_float(wp.mul(0.7)).mul(0.5).add(0.5), n3 = mx_noise_float(wp.mul(9)).mul(0.5).add(0.5);
    const wall = an.y.lessThan(0.5).select(float(1), float(0));
    // windows: houses in a loose grid, the hospital in long bands, the church in tall arches
    const wy = fract(wp.y.div(3)), wu = fract(u.div(2.6));
    const house = smoothstep(0.3, 0.33, wy).mul(fall(0.75, 0.72, wy)).mul(smoothstep(0.3, 0.33, wu)).mul(fall(0.7, 0.67, wu)).mul(wall).mul(step(0.6, wp.y));
    const hy = fract(wp.y.div(3.4)), hos = smoothstep(0.3, 0.33, hy).mul(fall(0.72, 0.69, hy)).mul(smoothstep(0.08, 0.1, fract(u.div(1.4)))).mul(wall).mul(step(1.0, wp.y));
    const cy2 = wp.y.sub(1.5), arch = smoothstep(0.42, 0.38, abs(fract(u.div(3.2)).sub(0.5))).mul(smoothstep(0.0, 0.2, cy2)).mul(fall(4.6, 4.4, cy2.add(abs(fract(u.div(3.2)).sub(0.5)).mul(4)))).mul(wall);
    const glassC = mix(vec3(0.06, 0.08, 0.1), vec3(0.24, 0.3, 0.34), n1);
    const tile = vC.mul(smoothstep(0.35, 0.5, abs(fract(wp.y.div(0.28)).sub(0.5))).mul(-0.18).add(1)).mul(n3.mul(0.15).add(0.9));
    const stone = vC.mul(mx_noise_float(vec3(floor(u.div(0.7)), floor(wp.y.div(0.4)), 1)).mul(0.12).add(0.92)).mul(n3.mul(0.1).add(0.92));
    const leaf = vC.mul(mx_noise_float(wp.mul(2.3)).mul(0.35).add(0.75));
    let base = vC.mul(n1.mul(0.15).add(0.88));
    base = select(is(vSt, 1), mix(base, glassC, house), base);
    base = select(is(vSt, 2), tile, base);
    base = select(is(vSt, 3), mix(base, glassC.mul(1.2), hos), base);
    base = select(is(vSt, 7), mix(stone, vec3(0.2, 0.25, 0.4).mul(n1.add(0.4)), arch), base);
    base = select(is(vSt, 5), leaf, base);
    const hurt = vD.x.clamp(0, 1), flashP = vD.y;
    const scorch = smoothstep(0.3, 0.7, mx_noise_float(wp.mul(1.3)).mul(0.5).add(0.5).add(hurt.mul(0.4)).sub(0.4)).mul(hurt);
    const realC = mix(base, vec3(0.08, 0.07, 0.06), scorch.mul(0.75)).add(vec3(0.9, 0.12, 0.05).mul(flashP));
    const prot = vD.z;
    const line = edgeLine(vBar, vEm, float(1.1));
    const bpFill = mix(vec3(0.05, 0.16, 0.3), vec3(0.32, 0.08, 0.14), prot.mul(0.8)).mul(dot(vNo, vec3(0.35, 0.8, 0.3)).mul(0.25).add(0.75));
    const bpLine = mix(vec3(0.45, 0.6, 0.75), vec3(1.0, 0.45, 0.5), prot);
    const bpC = mix(mix(bpFill, bpLine, line), vec3(1, 0.2, 0.15), max(hurt.mul(0.6), flashP));
    m.colorNode = mix(realC, vec3(0), U.bp);
    m.emissiveNode = mix(vec3(0.9, 0.12, 0.05).mul(flashP).mul(0.6), bpC, U.bp);
    m.roughnessNode = select(is(vSt, 4), float(0.25), select(is(vSt, 3).and(hos.greaterThan(0.5)).or(is(vSt, 1).and(house.greaterThan(0.5))), float(0.15), float(0.88)));
    m.metalnessNode = select(is(vSt, 4), float(0.3), float(0));
    propMesh = new THREE.Mesh(geo, m);
    propMesh.castShadow = true; propMesh.receiveShadow = true;
    scene.add(propMesh);
  }

  // ---- ground: grass, the site, roads, the drop zone, a blueprint grid ---------------------------------------
  const ground = (() => {
    const m = new THREE.MeshStandardNodeMaterial();
    const wp = positionWorld, x = wp.x, z = wp.z;
    const rectD = (r) => { const d = vec2(abs(x.sub(r.x)).sub(r.z), abs(z.sub(r.y)).sub(r.w)); return length(max(d, vec2(0))).add(min(max(d.x, d.y), 0)); };
    const n1 = mx_noise_float(vec3(x.mul(0.08), 0, z.mul(0.08))).mul(0.5).add(0.5), n2 = mx_noise_float(vec3(x.mul(0.6), 3, z.mul(0.6))).mul(0.5).add(0.5), n3 = mx_noise_float(vec3(x.mul(5), 7, z.mul(5))).mul(0.5).add(0.5);
    const grass = mix(vec3(U.grassTint), vec3(0.32, 0.3, 0.15), n1.mul(0.6)).mul(n2.mul(0.3).add(0.8)).mul(n3.mul(0.2).add(0.88));
    const dSite = rectD(U.site);
    const dirt = mix(vec3(0.36, 0.31, 0.25), vec3(0.47, 0.43, 0.37), n2).mul(n3.mul(0.3).add(0.78));
    const siteK = fall(1.5, -1.5, dSite.add(n2.sub(0.5).mul(3)));
    const dRoad = min(rectD(U.roadA), rectD(U.roadB));
    const asphalt = vec3(0.09, 0.09, 0.095).mul(n3.mul(0.35).add(0.8)).mul(n1.mul(0.2).add(0.9));
    const roadK = fall(0.05, -0.05, dRoad);
    const curb = smoothstep(-0.25, -0.15, dRoad).mul(fall(0.0, -0.08, dRoad));
    let col = mix(grass, dirt, siteK);
    col = mix(col, asphalt, roadK);
    col = mix(col, vec3(0.55, 0.53, 0.5), curb);
    // the drop zone: a striped hazard border and a faint wash inside
    const dz = select(U.zoneN.greaterThan(1.5), min(rectD(U.zoneA), rectD(U.zoneB)), rectD(U.zoneA));
    const inZone = fall(0.0, -0.05, dz).mul(step(0.5, U.zoneN));
    const borderK = smoothstep(-0.75, -0.7, dz).mul(fall(0.0, -0.05, dz)).mul(step(0.5, U.zoneN));
    const stripes = step(0.5, fract(x.add(z).div(1.1)));
    const tape = mix(vec3(0.04, 0.035, 0.03), vec3(0.85, 0.62, 0.05), stripes).mul(n3.mul(0.25).add(0.8));
    col = mix(col, col.mul(vec3(1.12, 1.05, 0.82)), inZone.mul(0.6));
    col = mix(col, tape, borderK);
    // blueprint: grid lines, the zone dashed in amber
    const g1 = abs(fract(vec2(x, z)).sub(0.5)).div(fwidth(vec2(x, z)).max(vec2(1e-4))), l1 = fall(1.2, 0.4, min(g1.x, g1.y).sub(0));
    const g5 = abs(fract(vec2(x, z).div(5)).sub(0.5)).div(fwidth(vec2(x, z).div(5)).max(vec2(1e-4))), l5 = fall(1.4, 0.5, min(g5.x, g5.y));
    const dist = length(vec2(x, z));
    const fade = fall(120, 40, dist);
    const dash = step(0.5, fract(x.add(z).div(1.6)));
    const zl = fall(1.2, 0.0, abs(dz).div(fwidth(dz).max(1e-4))).mul(step(0.5, U.zoneN));
    let bp = vec3(0.03, 0.13, 0.27).add(vec3(0.1, 0.2, 0.3).mul(l1.mul(0.35).add(l5.mul(0.7))).mul(fade));
    bp = mix(bp, vec3(0.08, 0.2, 0.33), inZone.mul(0.6));
    bp = mix(bp, vec3(1.0, 0.75, 0.2), zl.mul(dash.mul(0.7).add(0.3)));
    bp = mix(bp, vec3(0.06, 0.06, 0.08), roadK.mul(0.5));
    m.colorNode = mix(col, vec3(0), U.bp);
    m.emissiveNode = mix(vec3(0), bp, U.bp);
    m.roughnessNode = mix(float(0.95), float(0.75), roadK);
    // a hole where a river runs
    const hd = rectD(U.hole);
    m.opacityNode = select(U.hole.z.greaterThan(0).and(hd.lessThan(0)), float(0), float(1));
    m.alphaTest = 0.5;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(700, 700, 1, 1).rotateX(-Math.PI / 2), m);
    mesh.receiveShadow = true; scene.add(mesh);
    return mesh;
  })();

  // terrain boxes (river banks and bed) and water
  let terrainMesh = null, waterMesh = null;
  function buildTerrain(t) {
    if (terrainMesh) { scene.remove(terrainMesh); terrainMesh = null; }
    if (waterMesh) { scene.remove(waterMesh); waterMesh = null; }
    if (t.boxes && t.boxes.length) {
      const g = new THREE.Group();
      const m = new THREE.MeshStandardNodeMaterial();
      const wp = positionWorld, n = mx_noise_float(wp.mul(0.9)).mul(0.5).add(0.5), n3 = mx_noise_float(wp.mul(6)).mul(0.5).add(0.5);
      const strata = sin(wp.y.mul(2.4).add(n.mul(3))).mul(0.5).add(0.5);
      const real = mix(vec3(0.3, 0.26, 0.2), vec3(0.45, 0.4, 0.33), strata.mul(0.6).add(n.mul(0.4))).mul(n3.mul(0.25).add(0.8));
      const top = smoothstep(0.6, 0.9, normalWorldY());
      m.colorNode = mix(mix(real, vec3(U.grassTint).mul(n.add(0.6)), top.mul(step(-0.2, wp.y))), vec3(0), U.bp);
      m.emissiveNode = mix(vec3(0), vec3(0.04, 0.15, 0.3).mul(n.mul(0.3).add(0.8)), U.bp);
      m.roughnessNode = float(0.95);
      for (const b of t.boxes) { if (b.hidden) continue; const mesh = new THREE.Mesh(new THREE.BoxGeometry(b.h[0] * 2, b.h[1] * 2 - 0.04, b.h[2] * 2), m); mesh.position.set(b.c[0], b.c[1] - 0.02, b.c[2]); mesh.receiveShadow = true; mesh.castShadow = true; g.add(mesh); }
      scene.add(g); terrainMesh = g;
    }
    if (t.water) {
      const w = t.water, m = new THREE.MeshStandardNodeMaterial({ transparent: true, depthWrite: false });
      const wp = positionWorld, ripple = mx_noise_float(vec3(wp.x.mul(0.4).add(U.t.mul(0.5)), U.t.mul(0.3), wp.z.mul(1.2))).mul(0.5).add(0.5);
      m.colorNode = mix(mix(vec3(0.08, 0.14, 0.13), vec3(0.18, 0.26, 0.24), ripple), vec3(0), U.bp);
      m.emissiveNode = mix(vec3(0), vec3(0.1, 0.35, 0.6).mul(ripple.mul(0.4).add(0.6)), U.bp);
      m.roughnessNode = float(0.08); m.metalnessNode = float(0.1);
      m.opacityNode = mix(float(0.82), float(0.55), U.bp);
      waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(w.h[0] * 2, w.h[1] * 2, 1, 1).rotateX(-Math.PI / 2), m);
      waterMesh.position.set(w.c[0], w.y, w.c[1]); waterMesh.renderOrder = 3; scene.add(waterMesh);
    }
  }
  function normalWorldY() { return normalGeometry.y; }

  // ---- charges: little red packs with a blinking lamp, and their wires ----------------------------------------
  const cP = instancedArray(new Float32Array(MAX_CHARGE * 4), 'vec4'), cN = instancedArray(new Float32Array(MAX_CHARGE * 4), 'vec4');   // pos+scale | facing + state
  const chargeMesh = (() => {
    const m = new THREE.MeshStandardNodeMaterial();
    const p = cP.element(instanceIndex), nn = cN.element(instanceIndex);
    m.positionNode = Fn(() => {
      const f = normalize(vec3(nn.x, 0, nn.z).add(vec3(0.0001, 0, 0))), side = vec3(f.z.negate(), 0, f.x);
      const lp = positionGeometry.mul(vec3(0.32, 0.5, 0.22)).mul(p.w);
      return side.mul(lp.x).add(vec3(0, lp.y, 0)).add(f.mul(lp.z)).add(p.xyz);
    })();
    const vS = varying(nn.w), lp = varying(positionGeometry);
    const lamp = smoothstep(0.55, 0.75, lp.y).mul(step(0.6, lp.z));
    const blink = step(0.5, fract(U.t.mul(1.6).add(float(instanceIndex).mul(0.13))));
    const sel = step(0.5, vS);
    const body = mix(vec3(0.55, 0.06, 0.03), vec3(0.85, 0.75, 0.1), step(0.2, abs(fract(lp.y.mul(2.2)).sub(0.5))).oneMinus().mul(0.0).add(smoothstep(0.08, 0.02, abs(lp.y.sub(0.1))).mul(0.8)));
    m.colorNode = mix(body, vec3(0), U.bp);
    m.emissiveNode = mix(vec3(1, 0.1, 0.05).mul(lamp).mul(blink).mul(3), mix(vec3(1, 0.45, 0.12), vec3(1, 1, 1), sel.mul(0.6)), U.bp).add(vec3(1, 0.6, 0.2).mul(sel).mul(0.35));
    m.roughnessNode = float(0.6);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), m); mesh.count = 0; mesh.frustumCulled = false; mesh.castShadow = true; mesh.renderOrder = 4;
    scene.add(mesh); return mesh;
  })();
  const wireGeo = new THREE.BufferGeometry(); wireGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX_CHARGE * 12 * 3), 3)); wireGeo.setDrawRange(0, 0);
  const wireMat = new THREE.LineBasicNodeMaterial(); wireMat.colorNode = mix(vec3(0.12, 0.1, 0.02), vec3(1.0, 0.7, 0.25), U.bp);
  const wires = new THREE.LineSegments(wireGeo, wireMat); wires.frustumCulled = false; scene.add(wires);
  // blast radius rings around charges, blueprint only
  const ringGeo = new THREE.RingGeometry(0.96, 1.0, 48).rotateX(-Math.PI / 2);
  const rP = instancedArray(new Float32Array(MAX_CHARGE * 4), 'vec4');
  const rings = (() => {
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const p = rP.element(instanceIndex);
    m.positionNode = positionGeometry.mul(p.w).add(p.xyz);
    m.colorNode = vec3(1.0, 0.55, 0.15); m.opacityNode = U.bp.mul(0.85);
    const mesh = new THREE.Mesh(ringGeo, m); mesh.count = 0; mesh.frustumCulled = false; mesh.renderOrder = 6; scene.add(mesh); return mesh;
  })();

  // ---- dust, chips, flashes, shock rings ----------------------------------------------------------------------
  const dP = instancedArray(new Float32Array(MAX_DUST * 4), 'vec4'), dC = instancedArray(new Float32Array(MAX_DUST * 4), 'vec4');
  const dust = (() => {
    const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false });
    const p = dP.element(instanceIndex), c = dC.element(instanceIndex);
    m.positionNode = p.xyz; m.scaleNode = p.w;
    const r = length(uv().sub(0.5)).mul(2), n = mx_noise_float(vec3(uv().mul(2.6), float(instanceIndex).mul(0.37).add(U.t.mul(0.05)))).mul(0.5).add(0.5);
    const lit = uv().y.mul(0.45).add(0.7);
    m.colorNode = mix(c.xyz.mul(lit), vec3(0.6, 0.75, 0.9).mul(0.5), U.bp.mul(0.7));
    m.opacityNode = fall(1.0, 0.1, r.add(n.mul(0.5))).mul(c.w).mul(U.bp.mul(-0.6).add(1));
    const mesh = new THREE.Sprite(m); mesh.count = MAX_DUST; mesh.frustumCulled = false; mesh.renderOrder = 9;
    scene.add(mesh); return mesh;
  })();
  const kP = instancedArray(new Float32Array(MAX_CHIP * 4), 'vec4'), kQ = instancedArray(new Float32Array(MAX_CHIP * 4), 'vec4'), kC = instancedArray(new Float32Array(MAX_CHIP * 4), 'vec4');
  const chips = (() => {
    const m = new THREE.MeshStandardNodeMaterial();
    m.positionNode = Fn(() => { const p = kP.element(instanceIndex), q = kQ.element(instanceIndex); normalLocal.assign(qrot(normalGeometry, q)); return qrot(positionGeometry.mul(p.w).mul(vec3(1, 0.55, 0.75)), q).add(p.xyz); })();
    m.colorNode = mix(varying(kC.element(instanceIndex)).xyz, vec3(0), U.bp); m.emissiveNode = mix(vec3(0), vec3(0.6, 0.8, 1), U.bp); m.roughnessNode = float(0.85);
    const mesh = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), m); mesh.count = MAX_CHIP; mesh.frustumCulled = false; mesh.castShadow = true;
    scene.add(mesh); return mesh;
  })();
  const fP = instancedArray(new Float32Array(MAX_FLASH * 4), 'vec4'), fC = instancedArray(new Float32Array(MAX_FLASH * 4), 'vec4');   // pos size | age, kind
  const flashes = (() => {
    const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const p = fP.element(instanceIndex), c = fC.element(instanceIndex);
    m.positionNode = p.xyz; m.scaleNode = p.w;
    const r = length(uv().sub(0.5)).mul(2), a = c.x;
    m.colorNode = mix(vec3(6, 3.6, 1.6), vec3(2.5, 0.7, 0.15), a).mul(fall(1, 0, r).pow(2.2)).mul(fall(1, 0, a));
    m.opacityNode = float(1);
    const mesh = new THREE.Sprite(m); mesh.count = MAX_FLASH; mesh.frustumCulled = false; mesh.renderOrder = 10; scene.add(mesh); return mesh;
  })();
  const shocks = (() => {
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const p = fP.element(instanceIndex), c = fC.element(instanceIndex);
    const a = c.x;
    m.positionNode = positionGeometry.mul(a.sqrt().mul(p.w).mul(4.5).add(0.5)).add(vec3(p.x, 0.15, p.z));
    const r = length(positionGeometry.xz);
    m.colorNode = mix(vec3(1, 0.9, 0.75), vec3(1, 0.6, 0.3), U.bp);
    m.opacityNode = smoothstep(0.7, 0.97, r).mul(fall(1.0, 0.98, r)).mul(fall(1, 0, a)).mul(0.55).mul(step(0.001, a));
    const mesh = new THREE.Mesh(new THREE.CircleGeometry(1, 64).rotateX(-Math.PI / 2), m); mesh.count = MAX_FLASH; mesh.frustumCulled = false; mesh.renderOrder = 8; scene.add(mesh); return mesh;
  })();

  // ---- post: bloom for the flashes, a filmic grade, a little grain ------------------------------------------
  const pipeline = new THREE.RenderPipeline(renderer);
  pipeline.outputColorTransform = false;
  const scenePass = pass(scene, camera, { samples: 4 });
  const sceneColor = scenePass.getTextureNode('output');
  const bl = bloom(sceneColor, 0.55, 0.5, 1.4);
  pipeline.outputNode = Fn(() => {
    const hdr = sceneColor.rgb.add(bl.rgb.mul(mix(float(1), float(0.35), U.bp))).mul(U.exposure).add(vec3(1, 0.85, 0.6).mul(U.flash));
    const d = screenUV.sub(0.5), vig = fall(0.95, 0.3, length(d.mul(vec2(1.0, 0.8)))).mul(0.45).add(0.55);
    const graded = mix(hdr.mul(vig).mul(vec3(1.02, 1.0, 0.96)), hdr.mul(mix(float(1), vig, 0.4)), U.bp);
    const ldr = sRGBTransferOETF(acesFilmicToneMapping(graded, float(1)).rgb.clamp(0, 1));
    const n = interleavedGradientNoise(screenCoordinate.add(U.t.mul(60).mod(64))).sub(0.5).div(mix(float(90), float(220), U.bp));
    return vec4(ldr.add(n), 1);
  })();

  // ---- the api ---------------------------------------------------------------------------------------------------
  const view = {
    THREE, renderer, scene, camera, U, pipeline, sun,
    quality: 'high',
    fx: { dP: dP.value, dC: dC.value, kP: kP.value, kQ: kQ.value, kC: kC.value, fP: fP.value, fC: fC.value, MAX_DUST, MAX_CHIP, MAX_FLASH },
    blastLight,
    setLevel(st, level) {
      buildPieces(st);
      buildProps(level.parts);
      buildTerrain(level.terrain || {});
      const z = level.zone.rects;
      U.zoneN.value = z.length;
      U.zoneA.value.set(z[0].c[0], z[0].c[1], z[0].h[0], z[0].h[1]);
      if (z[1]) U.zoneB.value.set(z[1].c[0], z[1].c[1], z[1].h[0], z[1].h[1]); else U.zoneB.value.set(0, 0, 0, 0);
      const s = level.site || { c: [0, 0], h: [18, 18] }; U.site.value.set(s.c[0], s.c[1], s.h[0], s.h[1]);
      const rd = level.roads || [];
      U.roadA.value.set(...(rd[0] ? [rd[0].c[0], rd[0].c[1], rd[0].h[0], rd[0].h[1]] : [0, 0, -1, -1]));
      U.roadB.value.set(...(rd[1] ? [rd[1].c[0], rd[1].c[1], rd[1].h[0], rd[1].h[1]] : [0, 0, -1, -1]));
      const h = level.terrain && level.terrain.hole; U.hole.value.set(...(h ? [h.c[0], h.c[1], h.h[0], h.h[1]] : [0, 0, -1, -1]));
      U.storey.value = level.storey || 3.2;
      U.grassTint.value.setRGB(...(level.grass || [0.2, 0.26, 0.1]));
      DA.fill(0); for (const p of level.props) if (p.id < MAX_PROPS) DA[p.id * 4 + 2] = p.protect ? 1 : 0;
      sD.value.needsUpdate = true;
      view.lo = 0; view.hi = NP;
      FA.fill(0); sF.value.needsUpdate = true;
    },
    get P() { return PA; }, get Q() { return QA; }, get F() { return FA; },
    lo: 0, hi: 0,
    dirty(a, b) { if (a < view.lo) view.lo = a; if (b > view.hi) view.hi = b; },
    flagsDirty() { sF.value.needsUpdate = true; },
    flush() {
      if (view.hi > view.lo) {
        const lo = view.lo * 4, n = (view.hi - view.lo) * 4;
        sP.value.addUpdateRange(lo, n); sP.value.needsUpdate = true; sQ.value.addUpdateRange(lo, n); sQ.value.needsUpdate = true;
        view.lo = NP; view.hi = 0;
      }
    },
    setDamage(id, dmg, flash) { if (id < MAX_PROPS) { DA[id * 4] = dmg; DA[id * 4 + 1] = flash; sD.value.needsUpdate = true; } },
    // charges: [{ x, y, z, nx, nz, sel, r }]
    setCharges(list, det) {
      const p = cP.value.array, n = cN.value.array, rr = rP.value.array, w = wireGeo.attributes.position.array;
      let k = 0, wn = 0;
      for (const c of list.slice(0, MAX_CHARGE)) {
        p[k * 4] = c.x; p[k * 4 + 1] = c.y; p[k * 4 + 2] = c.z; p[k * 4 + 3] = c.hidden ? 0 : 1;
        n[k * 4] = c.nx; n[k * 4 + 1] = 0; n[k * 4 + 2] = c.nz; n[k * 4 + 3] = c.sel ? 1 : 0;
        rr[k * 4] = c.x; rr[k * 4 + 1] = c.ry ?? 0.08; rr[k * 4 + 2] = c.z; rr[k * 4 + 3] = c.hidden ? 0 : c.r;
        if (!c.hidden && det) {
          const pts = [[c.x, c.y - 0.2, c.z], [c.x + c.nx * 0.3, Math.max(0.05, (c.gy ?? 0) + 0.05), c.z + c.nz * 0.3], [det[0], 0.05, det[2]]];
          for (let s = 0; s < 2; s++) { w.set(pts[s], wn * 3); w.set(pts[s + 1], wn * 3 + 3); wn += 2; }
        }
        k++;
      }
      chargeMesh.count = k; rings.count = k;
      cP.value.needsUpdate = cN.value.needsUpdate = rP.value.needsUpdate = true;
      wireGeo.attributes.position.needsUpdate = true; wireGeo.setDrawRange(0, wn);
    },
    aimLight(target, radius) {
      const r = Math.max(20, Math.min(110, radius)), cam = sun.shadow.camera, dir = U.sunDir.value;
      const texel = (2 * r) / sun.shadow.mapSize.x;
      const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize(), up = new THREE.Vector3().crossVectors(right, dir).normalize();
      const a = Math.round(target.dot(right) / texel) * texel, b = Math.round(target.dot(up) / texel) * texel, c = target.dot(dir);
      const snapped = right.clone().multiplyScalar(a).addScaledVector(up, b).addScaledVector(dir, c);
      sun.target.position.copy(snapped); sun.position.copy(snapped).addScaledVector(dir, 200);
      if (cam.right !== r) { cam.left = -r; cam.right = r; cam.top = r; cam.bottom = -r; cam.near = 50; cam.far = 380; cam.updateProjectionMatrix(); }
    },
    setQuality(q) {
      view.quality = q;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q === 'low' ? 1 : q === 'medium' ? 1.5 : 2));
      const s = q === 'low' ? 2048 : 4096; sun.shadow.mapSize.set(s, s); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
      view.resize();
    },
    resize() { const w = window.innerWidth, h = window.innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); },
    render() {
      view.flush();
      const nf = renderer._nodes && renderer._nodes.nodeFrame; if (nf) nf.update();
      pipeline.render();
    },
  };
  return view;
}

function cross3(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
