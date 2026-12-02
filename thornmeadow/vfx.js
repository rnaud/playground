// Thornmeadow — effects for attacks and for the mood of the world.
// Shapes and techniques adapted from gokayfem/glsl-studies (MIT): the slash arc and combo flurry,
// the charge-and-release nova, the ground-slam sigil cracks, the hex shield barrier, rain rings and
// the damped-spring gust. Rebuilt here as small flat meshes with hard colour steps so they sit in
// the game's low-resolution pixel look. See THIRD_PARTY_NOTICES.md.
import * as THREE from 'three';
import { U } from './world.js?v=20261202f';

let scene, camera;
const live = [];
export function initVfx(s, c) { scene = s; camera = c; }
export function updateVfx(dt) {
  for (let i = live.length - 1; i >= 0; i--) {
    const f = live[i];
    if (f.update(dt) === false) { scene.remove(f.mesh); f.mesh.geometry.dispose?.(); f.mesh.material.dispose(); live.splice(i, 1); }
  }
}
function add(mesh, update) { scene.add(mesh); const f = { mesh, update }; live.push(f); return f; }
const col = (hex) => new THREE.Color(hex);
const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
const NOISE = `
float hh(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float vn2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(hh(i),hh(i+vec2(1,0)),f.x), mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x), f.y); }
float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }`;

// ---------- sword slash ribbons ----------
// A strip of quads along an arc. uv.x runs along the sweep, uv.y from inner to outer edge.
function arcGeo(phi0, phi1, r0, r1, vertical = false, segs = 28) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs, a = phi0 + (phi1 - phi0) * t;
    for (const [r, v] of [[r0, 0], [r1, 1]]) {
      if (vertical) pos.push(0, 1.05 + r * Math.sin(a), r * Math.cos(a));
      else pos.push(Math.sin(a) * r, 0, Math.cos(a) * r);
      uv.push(t, v);
    }
    if (i < segs) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}
const SLASH_FRAG = `
uniform float uHead, uTail, uFade; uniform vec3 uCore, uMid, uEdge; varying vec2 vUv;
void main(){
  float tail = uHead - vUv.x;
  if (tail < 0.0 || tail > uTail) discard;
  float k = 1.0 - tail / uTail;
  float thick = 0.3 + 0.7 * sin(clamp(vUv.x, 0.0, 1.0) * 3.14159);   // a crescent: thin at both tips
  float d = abs(vUv.y - 0.62) / (0.42 * thick);
  float v = floor(clamp((1.0 - d) * (0.35 + 0.65 * k), 0.0, 1.0) * 4.0) / 4.0;
  if (v <= 0.0) discard;
  vec3 c = v > 0.7 ? uCore : v > 0.45 ? uMid : uEdge;
  gl_FragColor = vec4(c * uFade * (0.55 + 0.6 * v), 1.0);
}`;
const SLASH_KINDS = {
  0: { phi: [-1.5, 1.4], r: [0.5, 1.95], y: 0.95, tail: 0.55, c: [0xfffaf0, 0xffe2a0, 0xc8904a] },
  1: { phi: [1.4, -1.5], r: [0.5, 1.95], y: 0.95, tail: 0.55, c: [0xfffaf0, 0xffe2a0, 0xc8904a] },
  2: { phi: [2.2, -0.45], r: [0.7, 2.35], vertical: true, tail: 0.6, c: [0xffffff, 0xffd060, 0xe07a30] },
  spin: { phi: [0, Math.PI * 2], r: [0.55, 2.45], y: 0.9, tail: 0.45, c: [0xffffff, 0xa8f0ff, 0x4aa8e0] },
};
// follow: { x, z, face } read every frame; progress: () => 0..1 while the swing lasts
export function slash(follow, kind, progress) {
  const K = SLASH_KINDS[kind];
  const mat = new THREE.ShaderMaterial({
    uniforms: { uHead: { value: 0 }, uTail: { value: K.tail }, uFade: { value: 1 }, uCore: { value: col(K.c[0]) }, uMid: { value: col(K.c[1]) }, uEdge: { value: col(K.c[2]) } },
    vertexShader: VERT, fragmentShader: SLASH_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(arcGeo(K.phi[0], K.phi[1], K.r[0], K.r[1], K.vertical), mat);
  mesh.renderOrder = 3;
  const face0 = follow.face;
  let after = 0;
  return add(mesh, (dt) => {
    let p = progress();
    if (p >= 1 || p < 0) { after += dt; p = 1 + after * 4; }
    const e = p < 1 ? 1 - Math.pow(1 - p, 3) : p;
    mat.uniforms.uHead.value = e;
    mesh.position.set(follow.x, K.vertical ? 0 : K.y, follow.z);
    mesh.rotation.y = face0;
    return e < 1 + K.tail;
  });
}

// ---------- ground decals: shock rings, cracks, charge nova, glow pools ----------
const plane = () => new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
function decal(frag, uniforms, additive = true) {
  const mat = new THREE.ShaderMaterial({
    uniforms, vertexShader: VERT, fragmentShader: NOISE + frag, transparent: true, depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const m = new THREE.Mesh(plane(), mat); m.renderOrder = 2; return m;
}
const RING_FRAG = `
uniform float uR, uW, uFade; uniform vec3 uColor; varying vec2 vUv;
void main(){
  float r = length(vUv - 0.5) * 2.0;
  float v = 1.0 - abs(r - uR) / uW;
  v = floor(clamp(v, 0.0, 1.0) * 3.0) / 3.0;
  if (v <= 0.0 || r > 1.0) discard;
  gl_FragColor = vec4(uColor * v * uFade, 1.0);
}`;
// An expanding ring on the ground: spin release, landings, impacts.
export function shockwave(x, z, radius, color = 0xbfefff, dur = 0.38, width = 0.16) {
  const u = { uR: { value: 0.1 }, uW: { value: width }, uFade: { value: 1 }, uColor: { value: col(color) } };
  const m = decal(RING_FRAG, u); m.position.set(x, 0.09, z); m.scale.setScalar(radius);
  let t = 0;
  return add(m, (dt) => {
    t += dt; const p = t / dur;
    u.uR.value = 0.15 + 0.85 * (1 - Math.pow(1 - Math.min(1, p), 2)); u.uW.value = width * (1.2 - p * 0.8); u.uFade.value = 1 - p;
    return p < 1;
  });
}
const CRACK_FRAG = `
uniform float uReach, uFade, uSeed; uniform vec3 uColor; varying vec2 vUv;
void main(){
  vec2 p = (vUv - 0.5) * 2.0; float r = length(p);
  if (r > 1.0) discard;
  float a = atan(p.y, p.x) / 6.28318 + 0.5;
  const float N = 9.0;
  float s = a * N + (vn2(vec2(r * 4.0, floor(a * N) + uSeed)) - 0.5) * 0.9 * r;   // jagged spokes
  float d = abs(fract(s) - 0.5) * 6.28318 * r / N;
  float w = 0.05 * (1.0 - r) + 0.012;
  float crack = step(d, w) * step(r, uReach) * step(0.5, hh(vec2(floor(s), uSeed)) + 0.35);
  float pit = step(r, 0.2 * uReach) * step(0.35, vn2(p * 9.0 + uSeed));
  float v = max(crack, pit);
  if (v <= 0.0) discard;
  gl_FragColor = vec4(uColor, 0.75 * uFade);
}`;
// Radiating cracks and a pitted crater that linger and fade.
export function cracks(x, z, radius, life = 3, color = 0x2a2016) {
  const u = { uReach: { value: 0 }, uFade: { value: 1 }, uSeed: { value: Math.random() * 50 }, uColor: { value: col(color) } };
  const m = decal(CRACK_FRAG, u, false); m.position.set(x, 0.08, z); m.scale.setScalar(radius); m.rotation.y = Math.random() * 6.28;
  let t = 0;
  return add(m, (dt) => {
    t += dt;
    u.uReach.value = Math.min(1, t / 0.12);
    u.uFade.value = Math.min(1, (life - t) / 0.8);
    return t < life;
  });
}
const NOVA_FRAG = `
uniform float uT, uCharge, uReady; uniform vec3 uColor; varying vec2 vUv;
void main(){
  float r = length(vUv - 0.5) * 2.0;
  if (r > 1.0) discard;
  float v = 0.0;
  for (int i = 0; i < 3; i++) {
    float ri = fract(-uT * (1.1 + uReady) + float(i) / 3.0);       // rings closing in
    v = max(v, (1.0 - abs(r - ri) / 0.05) * ri);
  }
  v *= uCharge;
  v = max(v, uReady * step(0.9, r) * (0.6 + 0.4 * sin(uT * 30.0)));  // a bright rim once charged
  v = floor(clamp(v, 0.0, 1.0) * 3.0) / 3.0;
  if (v <= 0.0) discard;
  gl_FragColor = vec4(uColor * v, 1.0);
}`;
// The charge-up for the spin: call set() every frame, it hides itself at charge 0.
export function makeNova() {
  const u = { uT: { value: 0 }, uCharge: { value: 0 }, uReady: { value: 0 }, uColor: { value: col(0x9fe8ff) } };
  const m = decal(NOVA_FRAG, u); m.scale.setScalar(2.2); m.visible = false; scene.add(m);
  return {
    set(x, z, charge, ready, t) {
      m.visible = charge > 0.02; m.position.set(x, 0.09, z);
      u.uCharge.value = charge; u.uReady.value = ready ? 1 : 0; u.uT.value = t;
    },
  };
}
const GLOW_FRAG = `
uniform float uI; uniform vec3 uColor; varying vec2 vUv;
void main(){
  float r = length(vUv - 0.5) * 2.0;
  float v = (1.0 - r); v = v * v * uI;
  v = floor(v * 4.0) / 4.0;     // a few hard steps
  if (v <= 0.0 || r > 1.0) discard;
  gl_FragColor = vec4(uColor * v, 1.0);
}`;
// A warm pool of light on the ground around a fire.
export function glowPool(x, z, radius, color = 0xff9a40) {
  const u = { uI: { value: 0.5 }, uColor: { value: col(color).multiplyScalar(0.55) } };
  const m = decal(GLOW_FRAG, u); m.position.set(x, 0.1, z); m.scale.setScalar(radius); scene.add(m);
  return { set(i) { u.uI.value = i; }, mesh: m };
}

// ---------- the perfect block: a flash of hexagon cells in front of the shield ----------
const HEX_FRAG = `
uniform float uFade; uniform vec3 uColor, uCore; varying vec2 vUv;
float hexd(vec2 p){ p = abs(p); return max(dot(p, normalize(vec2(1.0, 1.73))), p.x); }
void main(){
  vec2 h = vUv * vec2(6.0, 3.6);
  vec2 r = vec2(1.0, 1.73), hr = r * 0.5;
  vec2 a = mod(h, r) - hr, b = mod(h - hr, r) - hr;
  vec2 g = dot(a, a) < dot(b, b) ? a : b;
  float edge = step(0.4, hexd(g));
  float fill = step(hh(floor(h - g) + 3.0), uFade * 0.6);
  float v = max(edge, fill * 0.6) * uFade;
  float sideFade = 1.0 - abs(vUv.x - 0.5) * 1.6;
  v *= step(0.0, sideFade);
  v = floor(clamp(v, 0.0, 1.0) * 3.0) / 3.0;
  if (v <= 0.0) discard;
  gl_FragColor = vec4(mix(uColor, uCore, edge) * v, 1.0);
}`;
export function parryHex(follow) {
  const u = { uFade: { value: 1 }, uColor: { value: col(0xffb840) }, uCore: { value: col(0xfff6d8) } };
  const mat = new THREE.ShaderMaterial({ uniforms: u, vertexShader: VERT, fragmentShader: NOISE + HEX_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const m = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 1.8, 18, 1, true, -0.85, 1.7), mat); m.renderOrder = 3;
  let t = 0;
  return add(m, (dt) => {
    t += dt; const p = t / 0.36;
    m.position.set(follow.x, 0.95, follow.z); m.rotation.y = follow.face;
    m.scale.setScalar(0.85 + 0.3 * Math.min(1, p * 2));
    u.uFade.value = 1 - p;
    return p < 1;
  });
}

// ---------- hit flashes: a four-point star that pops at the point of impact ----------
const STAR_FRAG = `
uniform float uFade; uniform vec3 uColor, uCore; varying vec2 vUv;
void main(){
  vec2 p = (vUv - 0.5) * 2.0; vec2 a = abs(p);
  float star = 1.0 - (a.x * a.y) * 22.0 - length(p) * 0.9;
  float v = floor(clamp(star * uFade * 1.4, 0.0, 1.0) * 3.0) / 3.0;
  if (v <= 0.0) discard;
  gl_FragColor = vec4(mix(uColor, uCore, step(0.6, v)) * v, 1.0);
}`;
export function hitStar(x, y, z, size = 1.1, color = 0xffd060) {
  const u = { uFade: { value: 1 }, uColor: { value: col(color) }, uCore: { value: col(0xffffff) } };
  const mat = new THREE.ShaderMaterial({ uniforms: u, vertexShader: VERT, fragmentShader: STAR_FRAG, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat); m.renderOrder = 4;
  m.position.set(x, y, z); m.rotation.z = Math.random();
  let t = 0;
  return add(m, (dt) => {
    t += dt; const p = t / 0.16;
    m.quaternion.copy(camera.quaternion); m.rotateZ(0.4);
    m.scale.setScalar(size * (0.7 + 0.6 * p));
    u.uFade.value = 1 - p * p;
    return p < 1;
  });
}

// ---------- attack warnings: striped, filling marks instead of a flat pulse ----------
export function markMaterial(kind) {
  return new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uFill: { value: 0 }, uLen: { value: 1 }, uKind: { value: kind === 'circle' ? 0 : 1 }, uColor: { value: col(0xff3a2a) }, uFade: { value: 1 } },
    vertexShader: VERT,
    fragmentShader: `
      uniform float uT, uFill, uLen, uKind, uFade; uniform vec3 uColor; varying vec2 vUv;
      void main(){
        float a;
        if (uKind < 0.5) {
          float r = length(vUv - 0.5) * 2.0;
          if (r > 1.0) discard;
          float border = step(0.82, r);
          float fill = step(r, uFill);
          float stripe = step(0.5, fract((vUv.x + vUv.y) * 5.0 - uT * 2.5));
          a = max(border * 0.9, max(fill * 0.55, stripe * 0.22));
        } else {
          float across = abs(vUv.x - 0.5) * 2.0, along = 1.0 - vUv.y;
          float border = step(0.8, across);
          float fill = step(along, uFill);
          float chevron = step(0.5, fract((along * uLen - across * 0.35) / 0.7 - uT * 3.0));
          a = max(border * 0.9, max(fill * 0.5, chevron * 0.25));
        }
        a *= (0.85 + 0.15 * sin(uT * 30.0)) * uFade;
        gl_FragColor = vec4(uColor, a);
      }`,
    transparent: true, depthWrite: false,
  });
}

// =====================================================================================
// Mood
// =====================================================================================

// ---------- low mist: two drifting layers, dithered to a few steps ----------
export function makeMist() {
  const layers = [];
  for (const [y, off, sp] of [[0.25, 0, 1], [0.65, 17.3, 1.6]]) {
    const u = { uTime: U.uTime, uRain: U.uRain, uMist: { value: 0.5 }, uOff: { value: off }, uSp: { value: sp } };
    const mat = new THREE.ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false,
      vertexShader: 'varying vec3 vWorld; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `uniform float uTime, uRain, uMist, uOff, uSp; varying vec3 vWorld;
        ${NOISE}
        void main(){
          vec2 p = vWorld.xz * 0.055 + vec2(uTime * 0.03 * uSp, uTime * 0.012) + uOff;
          float n = vn2(p) * 0.6 + vn2(p * 2.3 + 4.1) * 0.3 + vn2(p * 5.1) * 0.1;
          float a = smoothstep(0.48, 0.85, n) * uMist;
          a = floor(a * 4.0) / 4.0 * 0.1;   // light: a heavy drifting haze hides the ground detail
          if (a <= 0.0) discard;
          gl_FragColor = vec4(mix(vec3(0.78, 0.84, 0.86), vec3(0.6, 0.66, 0.7), uRain), a);
        }`,
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(70, 70).rotateX(-Math.PI / 2), mat);
    m.position.y = y; m.renderOrder = 5; scene.add(m); layers.push({ m, u });
  }
  return { update(x, z, density) { for (const l of layers) { l.m.position.x = Math.round(x); l.m.position.z = Math.round(z); l.u.uMist.value = density; } } };
}

// ---------- rain: falling streaks around the camera ----------
export function makeRain() {
  const N = 320, mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.025, 0.7, 0.025),
    new THREE.MeshBasicMaterial({ color: 0xb8c8d0, transparent: true, opacity: 0, depthWrite: false }), N);
  mesh.frustumCulled = false; scene.add(mesh);
  const drops = [], o = new THREE.Object3D();
  for (let i = 0; i < N; i++) drops.push({ x: Math.random() * 40 - 20, y: Math.random() * 14, z: Math.random() * 40 - 20, s: 16 + Math.random() * 6 });
  return {
    update(dt, cx, cz, amount, wind, splash) {
      mesh.visible = amount > 0.01; mesh.material.opacity = 0.55 * amount;
      if (!mesh.visible) return;
      const active = Math.floor(N * amount);
      for (let i = 0; i < N; i++) {
        const d = drops[i];
        d.y -= d.s * dt; d.x += wind[0] * 4 * dt; d.z += wind[1] * 4 * dt;
        if (d.y < 0) {
          if (i < active && Math.random() < 0.25) splash(cx + d.x, cz + d.z);
          d.y = 10 + Math.random() * 4; d.x = Math.random() * 40 - 20; d.z = Math.random() * 40 - 20;
        }
        o.position.set(cx + d.x, i < active ? d.y : -50, cz + d.z);
        o.rotation.set(wind[1] * 0.25, 0, -wind[0] * 0.25); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

// ---------- a dust devil: a swirling translucent funnel that wanders the meadow ----------
export function makeDustDevil() {
  const u = { uT: { value: 0 }, uA: { value: 0 } };
  const mat = new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: VERT,
    fragmentShader: `uniform float uT, uA; varying vec2 vUv;
      ${NOISE}
      void main(){
        float sw = vn2(vec2(vUv.x * 7.0 - uT * 3.0 + vUv.y * 5.0, vUv.y * 3.0 - uT));
        float a = smoothstep(0.45, 0.8, sw) * (1.0 - vUv.y) * uA * smoothstep(0.0, 0.15, vUv.y + 0.05);
        a = floor(a * 4.0) / 4.0 * 0.55;
        if (a <= 0.0) discard;
        gl_FragColor = vec4(vec3(0.74, 0.66, 0.5), a);
      }`,
  });
  const m = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 0.35, 4.2, 14, 1, true), mat);
  m.visible = false; m.renderOrder = 4; scene.add(m);
  return {
    set(x, z, a, t) { m.visible = a > 0.01; m.position.set(x, 2.1, z); m.rotation.y = -t * 5; u.uT.value = t; u.uA.value = a; },
  };
}

// ---------- sun shafts: slanted additive planes that turn to face the camera ----------
export function makeShaft(x, z, sunDir) {
  const u = { uI: { value: 0 }, uT: U.uTime, uSeed: { value: Math.random() * 10 } };
  const mat = new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, vertexShader: VERT,
    fragmentShader: `uniform float uI, uT, uSeed; varying vec2 vUv;
      ${NOISE}
      void main(){
        float across = 1.0 - abs(vUv.x - 0.5) * 2.0;
        float flick = 0.7 + 0.3 * vn2(vec2(vUv.x * 3.0 + uSeed, uT * 0.4));
        float v = across * across * smoothstep(0.0, 0.25, vUv.y) * (0.4 + 0.6 * vUv.y) * flick * uI;
        v = floor(v * 4.0) / 4.0 * 0.22;
        if (v <= 0.0) discard;
        gl_FragColor = vec4(vec3(1.0, 0.86, 0.58) * v, 1.0);
      }`,
  });
  const len = 9, m = new THREE.Mesh(new THREE.PlaneGeometry(1.8, len), mat); m.renderOrder = 4; scene.add(m);
  const base = new THREE.Vector3(x, 0, z), center = base.clone().addScaledVector(sunDir, len / 2);
  const tmp = new THREE.Vector3(), xAxis = new THREE.Vector3(), mtx = new THREE.Matrix4();
  return {
    base, center,
    update(intensity) {
      u.uI.value = intensity; m.visible = intensity > 0.02;
      // billboard around the sun axis
      tmp.copy(camera.position).sub(center).normalize();
      tmp.addScaledVector(sunDir, -tmp.dot(sunDir)).normalize();
      xAxis.crossVectors(sunDir, tmp).normalize();
      mtx.makeBasis(xAxis, sunDir, tmp); m.quaternion.setFromRotationMatrix(mtx); m.position.copy(center);
    },
  };
}

// ---------- a lightning bolt: a jagged ribbon from the sky to the ground ----------
export function bolt(x, z, height = 9, color = 0xd8f4ff) {
  const pos = [], idx = [], uv = [];
  let px = x, pz = z;
  const n = 9;
  for (let i = 0; i <= n; i++) {
    const t = i / n, y = height * (1 - t);
    if (i > 0 && i < n) { px = x + (Math.random() - 0.5) * 1.2; pz = z + (Math.random() - 0.5) * 0.6; } else { px = x; pz = z; }
    const w = 0.12 + (1 - t) * 0.08;
    pos.push(px - w, y, pz, px + w, y, pz); uv.push(0, t, 1, t);
    if (i < n) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  const u = { uFade: { value: 1 }, uColor: { value: col(color) } };
  const mat = new THREE.ShaderMaterial({
    uniforms: u, vertexShader: VERT, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    fragmentShader: `uniform float uFade; uniform vec3 uColor; varying vec2 vUv;
      void main(){ float c = 1.0 - abs(vUv.x - 0.5) * 2.0; float v = floor(clamp(c * 1.6 * uFade, 0.0, 1.0) * 3.0) / 3.0; if (v <= 0.0) discard;
        gl_FragColor = vec4(mix(uColor, vec3(1.0), step(0.6, v)) * v * 1.4, 1.0); }`,
  });
  const m = new THREE.Mesh(g, mat); m.renderOrder = 4;
  let t = 0;
  return add(m, (dt) => { t += dt; u.uFade.value = (1 - t / 0.22) * (0.6 + 0.4 * Math.sin(t * 90)); return t < 0.22; });
}

// ---------- a travelling crescent wave (the evolved sword's flying slash) ----------
export function crescent(follow, life, color = 0xffe8a0, rad = 1.7) {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uHead: { value: 1.05 }, uTail: { value: 1.2 }, uFade: { value: 1 }, uCore: { value: col(0xffffff) }, uMid: { value: col(color) }, uEdge: { value: col(color).multiplyScalar(0.6) } },
    vertexShader: VERT, fragmentShader: SLASH_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(arcGeo(-1.1, 1.1, rad * 0.55, rad), mat); mesh.renderOrder = 3;
  let t = 0;
  return add(mesh, (dt) => {
    t += dt; mat.uniforms.uFade.value = Math.min(1, (life - t) * 4);
    mesh.position.set(follow.x, 0.9, follow.z); mesh.rotation.y = follow.face;
    return t < life && !follow.done;
  });
}
