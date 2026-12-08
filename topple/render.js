// Topple: drawing the table. Every rigid body's position, rotation, size and colour lives in four
// storage buffers that the physics writes into; each shape class (boxes, balls, cylinders, opaque
// shards, glass shards) is one draw that places itself from those buffers in the vertex shader.

import * as THREE from 'three/webgpu';
import {
  Fn, float, vec2, vec3, vec4, uint, instanceIndex, instancedArray, positionGeometry, normalGeometry, normalLocal, attribute, uniform,
  mix, smoothstep, step, abs, max, min, floor, fract, dot, length, cross, sin, pow, clamp, select, mx_noise_float, positionWorld,
  screenUV, pass, mrt, normalView, builtinAOContext, varying, round, uv, cameraPosition, normalize, exp,
} from 'three/tsl';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { dof } from 'three/addons/tsl/display/DepthOfFieldNode.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { MAX_BODIES, STRIDE, SHAPE, TABLE } from './materials.js';

const MAX_SHARD_VERTS = 1400000, MAX_GHOST = 6000, MAX_DUST = 1500, MAX_CHIP = 1200;

export async function createView(canvas) {
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  await renderer.init();
  if (!renderer.backend.isWebGPUBackend) throw new Error('WebGPU is not available');
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.3, 400);

  // ---- the room: a warm dark workshop that the table sits in ----------------------------------------------
  scene.backgroundNode = Fn(() => {
    const y = screenUV.y, x = screenUV.x.sub(0.5);
    const glow = exp(x.mul(x).mul(-3).sub(y.sub(0.25).mul(y.sub(0.25)).mul(6)));
    return mix(vec3(0.016, 0.012, 0.01), vec3(0.11, 0.075, 0.05), glow.mul(0.9)).add(vec3(0.02, 0.014, 0.01).mul(y.oneMinus()));
  })();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
  scene.environmentIntensity = 0.3;

  const sun = new THREE.DirectionalLight(0xffe2bf, 3.3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.035; sun.shadow.radius = 2.2;
  scene.add(sun, sun.target);
  const rim = new THREE.DirectionalLight(0x9db8ff, 0.55); rim.position.set(-30, 22, -42); scene.add(rim);
  scene.add(new THREE.HemisphereLight(0xfff1dc, 0x3a2a20, 0.55));
  const sunDir = new THREE.Vector3(0.52, 0.72, 0.36).normalize();

  // ---- body buffers -----------------------------------------------------------------------------------------
  const sP = instancedArray(new Float32Array(MAX_BODIES * 4), 'vec4');       // position, visible
  const sQ = instancedArray(new Float32Array(MAX_BODIES * 4), 'vec4');       // rotation
  const sH = instancedArray(new Float32Array(MAX_BODIES * 4), 'vec4');       // half extents, material
  const sC = instancedArray(new Float32Array(MAX_BODIES * 4), 'vec4');       // colour, seed
  const P = sP.value.array, Q = sQ.value.array, H = sH.value.array, C = sC.value.array;
  for (let i = 0; i < MAX_BODIES; i++) Q[i * 4 + 3] = 1;
  const lists = [0, 1, 2].map(() => instancedArray(new Uint32Array(MAX_BODIES), 'uint'));
  const counts = [0, 0, 0];

  const qrot = (v, q) => { const t = cross(q.xyz, v).mul(2); return v.add(t.mul(q.w)).add(cross(q.xyz, t)); };
  const hash1 = (p) => fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))).mul(43758.5453));

  // a material whose vertices are placed from the body buffers; `surface` returns { color, roughness, metalness, emissive, opacity }
  function bodyMaterial(bid, surface, opts = {}) {
    const m = new THREE.MeshStandardNodeMaterial(opts);
    const vL = varying(positionGeometry), vN = varying(normalGeometry), vH = varying(sH.element(bid)), vC = varying(sC.element(bid));
    m.positionNode = Fn(() => {
      const p = sP.element(bid), q = sQ.element(bid), h = sH.element(bid);
      normalLocal.assign(qrot(normalGeometry, q));
      return qrot(positionGeometry.mul(h.xyz), q).mul(p.w).add(p.xyz);
    })();
    const s = surface({ L: vL, N: vN, H: vH.xyz, mat: vH.w, col: vC.xyz, seed: vC.w });
    m.colorNode = s.color; m.roughnessNode = s.roughness; m.metalnessNode = s.metalness || float(0);
    if (s.emissive) m.emissiveNode = s.emissive;
    if (s.opacity) m.opacityNode = s.opacity;
    return m;
  }

  const IVORY = vec3(0.86, 0.79, 0.64), RAWWOOD = vec3(0.52, 0.33, 0.16);
  const is = (mat, id) => abs(mat.sub(id)).lessThan(0.5);

  // boxes: dominoes with pips, painted blocks with worn edges, bricks, cards, stone, steel
  const boxSurface = ({ L, N, H, mat, col, seed }) => {
    const an = abs(N);
    const u = select(an.x.greaterThan(0.5), L.z, L.x), v = select(an.y.greaterThan(0.5), L.z, L.y);
    const hu = select(an.x.greaterThan(0.5), H.z, H.x), hv = select(an.y.greaterThan(0.5), H.z, H.y);
    const edge = min(hu.mul(abs(u).oneMinus()), hv.mul(abs(v).oneMinus()));                   // distance to the nearest edge of this face
    const wp = positionWorld;
    const grain = mx_noise_float(vec3(u.mul(hu).mul(3), v.mul(hv).mul(26), seed.mul(40))).mul(0.5).add(0.5);
    const speck = mx_noise_float(wp.mul(9).add(seed.mul(17))).mul(0.5).add(0.5);
    const wear = smoothstep(0.045, 0.004, edge).mul(speck.mul(0.9).add(0.25)).clamp(0, 1);

    // painted wood
    const paint = mix(col.mul(grain.mul(0.16).add(0.9)), RAWWOOD.mul(grain.mul(0.5).add(0.7)), wear.mul(0.85));
    // domino: pips on the leading face, the picture colour on the back, ivory on the edges
    const face = an.x.greaterThan(0.5), front = N.x.greaterThan(0.5);
    const half = abs(L.y).mul(2).sub(1), g = vec2(L.z, half).div(0.52), cell = clamp(round(g), -1, 1);
    const d = length(g.sub(cell).mul(vec2(1, 1)));
    const n = select(L.y.greaterThan(0), floor(fract(seed).mul(7)), floor(fract(seed.mul(7)).mul(7)));
    const cxy = cell.x.mul(cell.y), centre = abs(cell.x).add(abs(cell.y)).lessThan(0.5);
    const has = select(centre, fract(n.mul(0.5)).greaterThan(0.25),
      select(cxy.lessThan(-0.5), n.greaterThan(1.5), select(cxy.greaterThan(0.5), n.greaterThan(3.5), abs(cell.y).lessThan(0.5).and(n.greaterThan(5.5)))));
    const pip = select(has, smoothstep(0.34, 0.27, d), float(0)).mul(smoothstep(0.02, 0.05, abs(L.y)));
    const bar = smoothstep(0.035, 0.02, abs(L.y)).mul(smoothstep(0.82, 0.78, abs(L.z)));
    const big = seed.greaterThan(1.5);                                                           // the oversized painted ones
    const ivory = IVORY.mul(speck.mul(0.08).add(0.95));
    const frontCol = mix(mix(ivory, col, select(big, float(1), float(0))), select(big, ivory, vec3(0.03, 0.03, 0.04)), max(pip, bar.mul(0.75)));
    const border = smoothstep(0.028, 0.018, edge);
    const backCol = col;
    const dom = select(face, select(front, frontCol, backCol), col).mul(speck.mul(0.1).add(0.93));
    // brick
    const pore = mx_noise_float(wp.mul(34)).mul(0.5).add(0.5);
    const brick = mix(col.mul(speck.mul(0.5).add(0.72)), vec3(0.75, 0.68, 0.6), smoothstep(0.03, 0.0, edge).mul(0.35)).mul(pore.mul(0.3).add(0.8));
    // card: a lattice on the back
    const lat = step(0.5, fract(u.mul(hu).add(v.mul(hv)).mul(7))).mul(step(0.5, fract(u.mul(hu).sub(v.mul(hv)).mul(7))).oneMinus()).mul(step(0.03, edge));
    const card = select(face.and(front.not()), mix(vec3(0.9, 0.88, 0.82), col, lat.mul(0.85).add(0.1)), vec3(0.93, 0.91, 0.86));
    const stone = col.mul(speck.mul(0.22).add(0.82)).mul(pore.mul(0.18).add(0.88));
    const steel = col.mul(speck.mul(0.2).add(0.9));

    const color = select(is(mat, 0), dom, select(is(mat, 2), brick, select(is(mat, 8), card, select(is(mat, 7), stone, select(is(mat, 4), steel, paint)))));
    const roughness = select(is(mat, 0), mix(float(0.36), float(0.55), pip), select(is(mat, 2), float(0.92), select(is(mat, 7), float(0.85), select(is(mat, 4), float(0.36), select(is(mat, 8), float(0.6), mix(float(0.38), float(0.8), wear))))));
    return { color, roughness, metalness: select(is(mat, 4), float(0.9), float(0)) };
  };

  // balls: glass marbles with a twist of colour inside, steel, painted wood
  const ballSurface = ({ L, mat, col, seed }) => {
    const sw = mx_noise_float(L.mul(2.2).add(vec3(seed.mul(31), 0, 0)));
    const band = smoothstep(0.1, 0.5, abs(sin(L.y.mul(5).add(sw.mul(5)).add(seed.mul(20)))));
    const marble = mix(col.mul(0.22), mix(col, vec3(1, 0.97, 0.9), 0.35), band.oneMinus().mul(0.85));
    const facing = normalView.z.clamp(0, 1);
    const speck = mx_noise_float(L.mul(5).add(seed.mul(9))).mul(0.5).add(0.5);
    const glass = is(mat, 3), steel = is(mat, 4);
    return {
      color: select(glass, marble, select(steel, vec3(0.62, 0.64, 0.68).mul(speck.mul(0.12).add(0.9)), col.mul(speck.mul(0.2).add(0.86)))),
      roughness: select(glass, float(0.07), select(steel, float(0.22), float(0.42))),
      metalness: select(steel, float(1), float(0)),
      emissive: select(glass, col.mul(pow(facing, 3)).mul(0.22), vec3(0)),
    };
  };

  const cylSurface = ({ L, N, H, mat, col, seed }) => {
    const speck = mx_noise_float(positionWorld.mul(8).add(seed.mul(13))).mul(0.5).add(0.5);
    void L; void N; void H;
    return { color: col.mul(speck.mul(0.2).add(0.86)), roughness: select(is(mat, 7), float(0.85), float(0.45)) };
  };

  const geos = [new THREE.BoxGeometry(2, 2, 2), new THREE.SphereGeometry(1, 28, 18), new THREE.CylinderGeometry(1, 1, 2, 28)];
  const surfaces = [boxSurface, ballSurface, cylSurface];
  const meshes = geos.map((g, k) => {
    const mesh = new THREE.Mesh(g, bodyMaterial(lists[k].element(instanceIndex), surfaces[k]));
    mesh.count = 0; mesh.visible = false; mesh.frustumCulled = false; mesh.castShadow = true; mesh.receiveShadow = true;
    scene.add(mesh); return mesh;
  });

  // ---- shards: every cell of every breakable thing, merged into two meshes ----------------------------------
  function shardMesh(glass) {
    const geo = new THREE.BufferGeometry();
    const pos = new THREE.BufferAttribute(new Float32Array(MAX_SHARD_VERTS * 3), 3), nor = new THREE.BufferAttribute(new Float32Array(MAX_SHARD_VERTS * 3), 3);
    const aux = new THREE.BufferAttribute(new Float32Array(MAX_SHARD_VERTS * 2), 2);                 // body index, inner-face flag
    geo.setAttribute('position', pos); geo.setAttribute('normal', nor); geo.setAttribute('aux', aux);
    geo.setDrawRange(0, 0);
    const a = attribute('aux', 'vec2'), bid = uint(a.x.add(0.5)), vIn = varying(a.y);
    const m = new THREE.MeshStandardNodeMaterial(glass ? { transparent: true, depthWrite: false, side: THREE.DoubleSide } : { side: THREE.DoubleSide });
    const vH = varying(sH.element(bid)), vC = varying(sC.element(bid)), loose = varying(step(1.5, sP.element(bid).w));   // w: 0 hidden, 1 in place, 2 knocked loose
    m.positionNode = Fn(() => {
      const p = sP.element(bid), q = sQ.element(bid);
      normalLocal.assign(qrot(normalGeometry, q));
      return qrot(positionGeometry, q).mul(min(p.w, 1)).add(p.xyz);
    })();
    const col = vC.xyz, mat = vH.w, speck = mx_noise_float(positionWorld.mul(11).add(vC.w.mul(7))).mul(0.5).add(0.5), cut = smoothstep(0.75, 0.95, vIn);
    if (glass) {
      const facing = abs(normalView.z).clamp(0, 1);
      m.colorNode = mix(col.mul(0.75), vec3(0.82, 0.95, 0.9), cut.mul(0.75));
      m.roughnessNode = mix(float(0.04), float(0.3), cut);
      m.opacityNode = mix(mix(float(0.62), float(0.2), pow(facing, 1.5)), loose.mul(0.8), cut);
      m.emissiveNode = col.mul(0.06);
    } else {
      const inside = smoothstep(0.25, 0.45, vIn).mul(cut.oneMinus());                                // the inner wall of a vase
      const plaster = mix(col.mul(speck.mul(0.08).add(0.94)), vec3(0.9, 0.88, 0.84).mul(speck.mul(0.3).add(0.75)), cut);
      const ceramic = mix(mix(col, col.mul(0.35), inside), vec3(0.72, 0.42, 0.28).mul(speck.mul(0.3).add(0.8)), cut);
      const stone = mix(col.mul(speck.mul(0.22).add(0.82)), vec3(0.88, 0.86, 0.8).mul(speck.mul(0.35).add(0.7)), cut);
      m.colorNode = select(is(mat, 5), plaster, select(is(mat, 6), ceramic, stone));
      m.roughnessNode = select(is(mat, 6), mix(float(0.16), float(0.9), cut), float(0.88));
    }
    const mesh = new THREE.Mesh(geo, m);
    mesh.frustumCulled = false; mesh.castShadow = !glass; mesh.receiveShadow = !glass; mesh.visible = false;
    if (glass) mesh.renderOrder = 5;
    scene.add(mesh);
    return { mesh, geo, pos, nor, aux, n: 0, sent: 0 };
  }
  const shards = [shardMesh(false), shardMesh(true)];

  // ---- the table --------------------------------------------------------------------------------------------
  {
    const m = new THREE.MeshStandardNodeMaterial();
    const p = positionWorld, plankW = 1.9;
    const row = floor(p.z.div(plankW)), off = hash1(vec3(row, 3, 1)).mul(11), along = p.x.add(off), plank = floor(along.div(9.5));
    const id = hash1(vec3(row, plank, 7));
    const gz = fract(p.z.div(plankW)), gx = fract(along.div(9.5));
    const seam = smoothstep(0.0, 0.012, min(gz, gz.oneMinus())).mul(smoothstep(0.0, 0.003, min(gx, gx.oneMinus())));
    const g1 = mx_noise_float(vec3(p.x.mul(0.35).add(id.mul(50)), p.z.mul(7), id.mul(9)));
    const g2 = mx_noise_float(vec3(p.x.mul(1.3), p.z.mul(42).add(g1.mul(3)), id.mul(5)));
    const tone = mix(vec3(0.17, 0.095, 0.05), vec3(0.27, 0.16, 0.085), id.mul(0.7).add(g1.mul(0.3).add(0.15))).mul(g2.mul(0.12).add(0.94));
    const top = step(0.5, normalGeometry.y);
    m.colorNode = mix(vec3(0.16, 0.095, 0.05), tone.mul(seam.mul(0.55).add(0.45)), top);
    m.roughnessNode = mix(float(0.48), float(0.72), g1.mul(0.5).add(0.5)).add(seam.oneMinus().mul(0.3));
    const table = new THREE.Mesh(new THREE.BoxGeometry(TABLE * 2, 3, TABLE * 2), m);
    table.position.y = -1.5; table.receiveShadow = true; table.castShadow = false;
    scene.add(table);
    const below = new THREE.Mesh(new THREE.CircleGeometry(400, 48), new THREE.MeshBasicNodeMaterial({ color: 0x050403 }));
    below.rotation.x = -Math.PI / 2; below.position.y = -34; scene.add(below);
  }

  // ---- ghosts (build previews), dust and chips ----------------------------------------------------------------
  const gP = instancedArray(new Float32Array(MAX_GHOST * 4), 'vec4'), gQ = instancedArray(new Float32Array(MAX_GHOST * 4), 'vec4'), gH = instancedArray(new Float32Array(MAX_GHOST * 4), 'vec4');
  const ghostTint = uniform(new THREE.Color(0xfff2d0));
  const ghost = (() => {
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    m.positionNode = Fn(() => qrot(positionGeometry.mul(gH.element(instanceIndex).xyz), gQ.element(instanceIndex)).add(gP.element(instanceIndex).xyz))();
    const vN = varying(normalGeometry);
    m.colorNode = ghostTint.mul(abs(vN.y).mul(0.25).add(0.75));
    m.opacityNode = float(0.42).add(abs(vN.x).mul(0.2));
    const mesh = new THREE.Mesh(geos[0], m); mesh.count = 0; mesh.visible = false; mesh.frustumCulled = false; mesh.renderOrder = 8;
    scene.add(mesh); return mesh;
  })();

  const dP = instancedArray(new Float32Array(MAX_DUST * 4), 'vec4'), dC = instancedArray(new Float32Array(MAX_DUST * 4), 'vec4');   // xyz size | rgb alpha
  const dust = (() => {
    const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false });
    const p = dP.element(instanceIndex), c = dC.element(instanceIndex);
    m.positionNode = p.xyz; m.scaleNode = p.w;
    const r = length(uv().sub(0.5)).mul(2), n = mx_noise_float(vec3(uv().mul(3.5), p.w.mul(3).add(float(instanceIndex).mul(0.37)))).mul(0.5).add(0.5);
    m.colorNode = c.xyz; m.opacityNode = smoothstep(1.0, 0.15, r.add(n.mul(0.35))).mul(c.w);
    const mesh = new THREE.Sprite(m); mesh.count = MAX_DUST; mesh.frustumCulled = false; mesh.renderOrder = 9;
    scene.add(mesh); return mesh;
  })();
  const cP = instancedArray(new Float32Array(MAX_CHIP * 4), 'vec4'), cQ = instancedArray(new Float32Array(MAX_CHIP * 4), 'vec4'), cC = instancedArray(new Float32Array(MAX_CHIP * 4), 'vec4');
  const chips = (() => {
    const m = new THREE.MeshStandardNodeMaterial();
    m.positionNode = Fn(() => { const p = cP.element(instanceIndex), q = cQ.element(instanceIndex); normalLocal.assign(qrot(normalGeometry, q)); return qrot(positionGeometry.mul(p.w).mul(vec3(1, 0.45, 0.7)), q).add(p.xyz); })();
    m.colorNode = varying(cC.element(instanceIndex)).xyz; m.roughnessNode = float(0.7);
    const mesh = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), m); mesh.count = MAX_CHIP; mesh.frustumCulled = false; mesh.castShadow = true;
    scene.add(mesh); return mesh;
  })();

  // ---- post: normals pre-pass -> GTAO -> lit scene -> depth of field -> grade ---------------------------------
  const pipeline = new THREE.RenderPipeline(renderer);
  const prePass = pass(scene, camera);
  prePass.setMRT(mrt({ output: normalView }));
  prePass.transparent = false;                                  // glass, dust and previews take no part in the occlusion
  const aoPass = ao(prePass.getTextureNode('depth'), prePass.getTextureNode(), camera);
  aoPass.resolutionScale = 0.5; aoPass.radius.value = 0.55; aoPass.thickness.value = 1.2; aoPass.distanceExponent.value = 1.4; aoPass.samples.value = 12; aoPass.scale.value = 1.25;
  const aoValue = aoPass.getTextureNode().sample(screenUV).r;
  const scenePass = pass(scene, camera, { samples: 4 });
  scenePass.contextNode = builtinAOContext(aoValue);
  const sceneColor = scenePass.getTextureNode('output');
  const focus = uniform(20), focal = uniform(14), bokeh = uniform(0), aoMix = uniform(0.45), fade = uniform(1);
  const grade = (c) => {
    const d = screenUV.sub(0.5), vig = smoothstep(0.95, 0.25, length(d.mul(vec2(1.05, 1.25))));
    const lit = c.rgb.mul(mix(float(1), aoValue, aoMix));
    return vec4(lit.mul(vig.mul(0.5).add(0.5)).mul(vec3(1.03, 1.0, 0.95)).mul(fade), 1);
  };
  const plain = grade(sceneColor);
  const withDof = grade(dof(sceneColor, scenePass.getViewZNode(), focus, focal, bokeh));
  let dofOn = false;
  pipeline.outputNode = plain;

  const view = {
    THREE, renderer, scene, camera, pipeline, P, Q, H, C, counts, sunDir, focus, focal, bokeh, fade, aoPass, aoMix, ghostTint,
    quality: 'high',

    setDof(on) { if (on === dofOn) return; dofOn = on; pipeline.outputNode = on ? withDof : plain; pipeline.needsUpdate = true; },
    setQuality(q) {
      view.quality = q;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q === 'low' ? 1 : q === 'medium' ? 1.5 : 2));
      sun.shadow.mapSize.set(q === 'low' ? 2048 : 4096, q === 'low' ? 2048 : 4096); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
      aoPass.samples.value = q === 'low' ? 8 : 12;
      view.resize();
    },
    resize() { const w = window.innerWidth, h = window.innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); },

    // static description of bodies first..first+count from a build (pose comes separately through setPose)
    describe(build, first, count) {
      for (let i = first; i < first + count; i++) {
        const o = i * STRIDE, D = build.D, shape = D[o];
        H[i * 4] = D[o + 1]; H[i * 4 + 1] = D[o + 2]; H[i * 4 + 2] = D[o + 3]; H[i * 4 + 3] = D[o + 11];
        if (shape === SHAPE.CYL) { H[i * 4] = D[o + 1]; H[i * 4 + 1] = D[o + 2]; H[i * 4 + 2] = D[o + 1]; }
        C[i * 4] = build.C[i * 4]; C[i * 4 + 1] = build.C[i * 4 + 1]; C[i * 4 + 2] = build.C[i * 4 + 2]; C[i * 4 + 3] = build.C[i * 4 + 3];
        P[i * 4 + 3] = 1;
        if (shape <= 2) { lists[shape].value.array[counts[shape]++] = i; }
      }
      for (let k = 0; k < 3; k++) { lists[k].value.needsUpdate = true; meshes[k].count = counts[k]; meshes[k].visible = counts[k] > 0; }
      sH.value.needsUpdate = true; sC.value.needsUpdate = true;
    },
    addShards(list) {
      for (const s of list) {
        const t = shards[s.glass ? 1 : 0], nv = s.pos.length / 3;
        if (t.n + nv > MAX_SHARD_VERTS) continue;
        t.pos.array.set(s.pos, t.n * 3); t.nor.array.set(s.nor, t.n * 3);
        for (let k = 0; k < nv; k++) { t.aux.array[(t.n + k) * 2] = s.i; t.aux.array[(t.n + k) * 2 + 1] = s.inner[k]; }
        t.n += nv;
      }
      for (const t of shards) {
        if (t.n > t.sent) { for (const a of [t.pos, t.nor, t.aux]) { a.addUpdateRange(t.sent * a.itemSize, (t.n - t.sent) * a.itemSize); a.needsUpdate = true; } t.sent = t.n; }
        t.geo.setDrawRange(0, t.n); t.mesh.visible = t.n > 0;
      }
    },
    shardMarks() { return [shards[0].n, shards[1].n]; },
    setShardMarks(m) { shards.forEach((t, k) => { t.n = t.sent = Math.min(t.n, m[k]); t.geo.setDrawRange(0, t.n); t.mesh.visible = t.n > 0; }); },
    clearBodies() {
      counts[0] = counts[1] = counts[2] = 0;
      for (const m of meshes) { m.count = 0; m.visible = false; }
      for (const t of shards) { t.n = t.sent = 0; t.geo.setDrawRange(0, 0); t.mesh.visible = false; }
      P.fill(0); view.dirty(0, MAX_BODIES);
    },
    // rebuild the per-shape lists after bodies were dropped from the end
    truncate(build, n) {
      counts[0] = counts[1] = counts[2] = 0;
      for (let i = 0; i < n; i++) { const shape = build.D[i * STRIDE]; if (shape <= 2) lists[shape].value.array[counts[shape]++] = i; }
      for (let k = 0; k < 3; k++) { lists[k].value.needsUpdate = true; meshes[k].count = counts[k]; meshes[k].visible = counts[k] > 0; }
    },
    lo: MAX_BODIES, hi: 0,
    dirty(a, b) { if (a < view.lo) view.lo = a; if (b > view.hi) view.hi = b; },
    flush() {
      if (view.hi <= view.lo) return;
      const lo = view.lo * 4, n = (view.hi - view.lo) * 4;
      sP.value.addUpdateRange(lo, n); sP.value.needsUpdate = true; sQ.value.addUpdateRange(lo, n); sQ.value.needsUpdate = true;
      view.lo = MAX_BODIES; view.hi = 0;
    },
    setGhosts(spots, n) {                                     // spots: Float32Array of [x y z, qx qy qz qw, hx hy hz] per ghost
      n = Math.min(n, MAX_GHOST);
      const p = gP.value.array, q = gQ.value.array, h = gH.value.array;
      for (let i = 0; i < n; i++) { const o = i * 10; p[i * 4] = spots[o]; p[i * 4 + 1] = spots[o + 1]; p[i * 4 + 2] = spots[o + 2]; q[i * 4] = spots[o + 3]; q[i * 4 + 1] = spots[o + 4]; q[i * 4 + 2] = spots[o + 5]; q[i * 4 + 3] = spots[o + 6]; h[i * 4] = spots[o + 7]; h[i * 4 + 1] = spots[o + 8]; h[i * 4 + 2] = spots[o + 9]; }
      gP.value.needsUpdate = gQ.value.needsUpdate = gH.value.needsUpdate = true;
      ghost.count = n; ghost.visible = n > 0;
    },
    fx: { dP: dP.value, dC: dC.value, cP: cP.value, cQ: cQ.value, cC: cC.value, MAX_DUST, MAX_CHIP },

    // keep the shadow map over whatever the camera is looking at
    aimLight(target, radius) {
      const r = Math.max(9, Math.min(TABLE * 1.15, radius)), cam = sun.shadow.camera;
      const texel = (2 * r) / sun.shadow.mapSize.x;
      const right = new THREE.Vector3().crossVectors(sunDir, new THREE.Vector3(0, 1, 0)).normalize(), up = new THREE.Vector3().crossVectors(right, sunDir).normalize();
      const a = Math.round(target.dot(right) / texel) * texel, b = Math.round(target.dot(up) / texel) * texel, c = target.dot(sunDir);
      const snapped = right.clone().multiplyScalar(a).addScaledVector(up, b).addScaledVector(sunDir, c);
      sun.target.position.copy(snapped); sun.position.copy(snapped).addScaledVector(sunDir, 120);
      if (cam.right !== r) { cam.left = -r; cam.right = r; cam.top = r; cam.bottom = -r; cam.near = 20; cam.far = 260; cam.updateProjectionMatrix(); }
      sun.shadow.radius = 2.2 * 30 / r < 1 ? 1 : Math.min(5, 2.2 * 30 / r);
    },
    // the passes of the pipeline redraw once per three.js frame, and three only counts frames in its own loop: count one here,
    // so that every call draws (the hooks render many times between two animation frames)
    render() { view.flush(); const nf = renderer._nodes && renderer._nodes.nodeFrame; if (nf) nf.update(); pipeline.render(); },
  };
  return view;
}
