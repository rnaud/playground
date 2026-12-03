// Colossus: the land. Analytic heightfield, warped-grid terrain mesh, sky dome,
// instanced trees / rocks / grass, the low sun and its shadow rig, footfall dust.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const SUN = new THREE.Vector3(-0.58, 0.235, -0.6).normalize();
const HT_SPAN = 1400;          // height texture covers [-700, 700]
const GRASS_TILE = 96;

// ---------------------------------------------------------------- noise
function hash(ix, iz) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function vnoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const uz = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const a = hash(ix, iz), b = hash(ix + 1, iz), c = hash(ix, iz + 1), d = hash(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function heightAt(x, z) {
  let h = (vnoise(x / 270 + 11.3, z / 270 + 4.7) - 0.5) * 24;
  h += (vnoise(x / 115 + 3.1, z / 115 + 9.2) - 0.5) * 8;
  h += (vnoise(x / 44 + 7.7, z / 44 + 1.9) - 0.5) * 2.0;
  h += (vnoise(x / 19 + 2.2, z / 19 + 5.5) - 0.5) * 0.36;
  const r = Math.hypot(x, z);
  if (r > 400) {
    const m = sstep(400, 1300, r);
    let rd = vnoise(x / 330 + 40.1, z / 330 + 17.3) * 0.65 + vnoise(x / 120 + 5.1, z / 120 + 77.3) * 0.35;
    rd = 1 - Math.abs(2 * rd - 1);
    h += m * m * (70 + 330 * rd * rd);
  }
  return h;
}
export function normalAt(x, z, out) {
  const e = 0.8;
  out.set(heightAt(x - e, z) - heightAt(x + e, z), 2 * e, heightAt(x, z - e) - heightAt(x, z + e));
  return out.normalize();
}

// ---------------------------------------------------------------- world
export function createWorld(scene, renderer) {
  const world = { heightAt, normalAt, obstacles: [], sun: SUN };

  // ---- fog that warms towards the sun: patched into three's fog chunks once, for every material
  const sv = `vec3(${SUN.x.toFixed(4)}, ${SUN.y.toFixed(4)}, ${SUN.z.toFixed(4)})`;
  THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\n varying float vFogDepth; varying float vFogSun;\n#endif';
  THREE.ShaderChunk.fog_vertex = `#ifdef USE_FOG\n vFogDepth = - mvPosition.z; vFogSun = dot(normalize(mvPosition.xyz) * mat3(viewMatrix), ${sv});\n#endif`;
  THREE.ShaderChunk.fog_pars_fragment = '#ifdef USE_FOG\n uniform vec3 fogColor; varying float vFogDepth; varying float vFogSun; uniform float fogDensity;\n#endif';
  THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
    float fogFactor = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
    vec3 fogC = mix(fogColor, vec3(0.86, 0.50, 0.22), pow(clamp(vFogSun * 0.5 + 0.5, 0.0, 1.0), 3.0));
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fogC, fogFactor);\n#endif`;

  // ---- lights
  const fogColor = new THREE.Color(0x93a7ca);
  scene.fog = new THREE.FogExp2(fogColor, 0.00082);
  scene.background = fogColor;

  const hemi = new THREE.HemisphereLight(0x8fb2ee, 0x7a6a44, 2.7);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffc78c, 5.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  const sc = sun.shadow.camera;
  sc.left = -95; sc.right = 95; sc.top = 95; sc.bottom = -95; sc.near = 10; sc.far = 800;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.22;
  scene.add(sun, sun.target);
  world.sunLight = sun;

  // keep the shadow box around the beast, snapped to texels so it does not swim
  const lightQ = new THREE.Quaternion();
  const lm = new THREE.Matrix4().lookAt(SUN, new THREE.Vector3(), new THREE.Vector3(0, 1, 0));
  lightQ.setFromRotationMatrix(lm);
  const lightQi = lightQ.clone().invert();
  const tmp = new THREE.Vector3();
  world.focusShadow = (center) => {
    const texel = 190 / 4096;
    tmp.copy(center).applyQuaternion(lightQi);
    tmp.x = Math.round(tmp.x / texel) * texel;
    tmp.y = Math.round(tmp.y / texel) * texel;
    tmp.z = Math.round(tmp.z / texel) * texel;
    tmp.applyQuaternion(lightQ);
    sun.target.position.copy(tmp);
    sun.position.copy(tmp).addScaledVector(SUN, 400);
    sun.target.updateMatrixWorld();
  };

  // ---- terrain (grid warped so cells are ~1.7 m at the centre, coarse far away)
  {
    const N = 380, E = 1500;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array((N + 1) * (N + 1) * 3);
    const col = new Float32Array((N + 1) * (N + 1) * 3);
    const warp = (u) => E * Math.sign(u) * (0.2 * Math.abs(u) + 0.8 * Math.abs(u) ** 3);
    const cA = new THREE.Color(0x56752f), cB = new THREE.Color(0x8c9340), cDry = new THREE.Color(0xb09a52),
      cRock = new THREE.Color(0x5c5468), cHigh = new THREE.Color(0xa0949c), c = new THREE.Color();
    let k = 0;
    for (let j = 0; j <= N; j++) {
      const z = warp(j / N * 2 - 1);
      for (let i = 0; i <= N; i++) {
        const x = warp(i / N * 2 - 1);
        const h = heightAt(x, z);
        pos[k] = x; pos[k + 1] = h; pos[k + 2] = z;
        const n1 = vnoise(x / 60 + 3, z / 60 + 8), n2 = vnoise(x / 13 + 31, z / 13 + 4), n3 = vnoise(x / 150 + 9, z / 150 + 2);
        c.copy(cA).lerp(cB, sstep(0.25, 0.8, n1 * 0.7 + n2 * 0.3));
        c.lerp(cDry, sstep(0.55, 0.85, n3) * 0.6);
        const sl = Math.abs(heightAt(x + 3, z) - h) + Math.abs(heightAt(x, z + 3) - h);
        c.lerp(cRock, sstep(1.6, 3.4, sl));
        c.lerp(cRock, sstep(50, 130, h));
        c.lerp(cHigh, sstep(210, 330, h));
        c.multiplyScalar(1.2 + 0.4 * n2);
        col[k] = c.r; col[k + 1] = c.g; col[k + 2] = c.b;
        k += 3;
      }
    }
    const idx = new Uint32Array(N * N * 6);
    k = 0;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const a = j * (N + 1) + i, b = a + 1, d = a + N + 1, e = d + 1;
      idx[k++] = a; idx[k++] = d; idx[k++] = b; idx[k++] = b; idx[k++] = d; idx[k++] = e;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const uv = new Float32Array((N + 1) * (N + 1) * 2);
    for (let i = 0, n = (N + 1) * (N + 1); i < n; i++) { uv[i * 2] = pos[i * 3] / 14; uv[i * 2 + 1] = pos[i * 3 + 2] / 14; }
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeVertexNormals();
    // tiling detail: mottled turf with the odd fleck of flowers, multiplied over the vertex colours
    const cv = document.createElement('canvas'); cv.width = cv.height = 256;
    const cx = cv.getContext('2d'), rr = mulberry(31);
    cx.fillStyle = '#c9c9c9'; cx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2600; i++) {
      const x = rr() * 256, y = rr() * 256, r = 2 + rr() * 9, v = 150 + rr() * 105 | 0;
      cx.fillStyle = `rgba(${v},${v + 8 | 0},${v - 30 | 0},0.22)`;
      for (const ox of [-256, 0, 256]) for (const oy of [-256, 0, 256]) { cx.beginPath(); cx.ellipse(x + ox, y + oy, r, r * (0.4 + rr() * 0.6), rr() * 3, 0, 6.3); cx.fill(); }
    }
    for (let i = 0; i < 260; i++) {
      cx.fillStyle = rr() < 0.5 ? 'rgba(255,250,215,0.95)' : (rr() < 0.5 ? 'rgba(255,214,120,0.95)' : 'rgba(235,190,230,0.9)');
      cx.fillRect(rr() * 256, rr() * 256, 1.3, 1.3);
    }
    const dt = new THREE.CanvasTexture(cv);
    dt.wrapS = dt.wrapT = THREE.RepeatWrapping; dt.colorSpace = THREE.SRGBColorSpace; dt.anisotropy = 8;
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, map: dt });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    scene.add(mesh);
    world.terrain = mesh;
  }

  // ---- far mountain silhouette ring
  {
    const S = 220, R = 2700;
    const g = new THREE.BufferGeometry();
    const p = new Float32Array((S + 1) * 2 * 3), cl = new Float32Array((S + 1) * 2 * 3);
    const top = new THREE.Color(0x5d6f9c), bot = new THREE.Color(0x8fa3c8);
    for (let i = 0; i <= S; i++) {
      const a = i / S * Math.PI * 2, ii = i % S;
      let hh = vnoise(ii / 9 + 3.3, 1.7) * 0.6 + vnoise(ii / 3.1 + 9.1, 6.2) * 0.3 + vnoise(ii / 1.3, 2.2) * 0.1;
      hh = 190 + 560 * hh * hh;
      p.set([Math.sin(a) * R, -80, Math.cos(a) * R, Math.sin(a) * R, hh, Math.cos(a) * R], i * 6);
      cl.set([bot.r, bot.g, bot.b, top.r, top.g, top.b], i * 6);
    }
    const ix = [];
    for (let i = 0; i < S; i++) { const a = i * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('color', new THREE.BufferAttribute(cl, 3));
    g.setIndex(ix);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide }));
    m.frustumCulled = false;
    scene.add(m);
  }

  // ---- sky dome
  const skyU = { uSun: { value: SUN }, uTime: { value: 0 } };
  {
    const mat = new THREE.ShaderMaterial({
      uniforms: skyU, side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); vec4 p = modelViewMatrix*vec4(position,1.0); gl_Position = projectionMatrix*p; gl_Position.z = gl_Position.w; }`,
      fragmentShader: `
        varying vec3 vD; uniform vec3 uSun; uniform float uTime;
        float h21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
        float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
          return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
        float fbm(vec2 p){ float a=0.5, s=0.0; for(int i=0;i<5;i++){ s+=a*n2(p); p=p*2.03+7.1; a*=0.5; } return s; }
        void main(){
          vec3 d = normalize(vD);
          float y = max(d.y, 0.0);
          vec3 zen = vec3(0.07,0.17,0.42), mid = vec3(0.26,0.42,0.66);
          float toSun = pow(clamp(dot(normalize(vec3(d.x, 0.0, d.z)), normalize(vec3(uSun.x, 0.0, uSun.z))) * 0.5 + 0.5, 0.0, 1.0), 3.0);
          vec3 hor = mix(vec3(0.292,0.386,0.585), vec3(0.86,0.50,0.22), toSun);
          vec3 c = mix(hor, mid, smoothstep(0.0,0.26,y));
          c = mix(c, zen, smoothstep(0.15,0.85,y));
          float sd = max(dot(d, uSun), 0.0);
          c += vec3(1.0,0.55,0.22) * pow(sd, 6.0) * 0.55 * (1.0 - y*0.8);
          c += vec3(1.0,0.80,0.52) * pow(sd, 60.0) * 0.8;
          c += vec3(1.0,0.95,0.82) * smoothstep(0.99965, 0.99985, sd) * 6.0;
          vec2 p = d.xz / (d.y + 0.16) * 1.25;
          float cl = fbm(p*vec2(0.7,1.6) + vec2(uTime*0.004, 0.0));
          cl = smoothstep(0.52, 0.80, cl) * smoothstep(0.015, 0.2, d.y);
          vec3 cc = mix(vec3(0.78,0.62,0.66), vec3(1.25,0.95,0.62), pow(sd,2.0));
          c = mix(c, cc, cl*0.75);
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(3400, 32, 16), mat);
    sky.frustumCulled = false;
    sky.renderOrder = -10;
    scene.add(sky);
    world.sky = sky;
  }

  // ---- trees and rocks (instanced)
  {
    const rnd = mulberry(1234);
    // canopy: three lumpy blobs with a darker underside
    const blobs = [];
    for (const [x, y, z, r] of [[0, 0.72, 0, 0.36], [0.2, 0.55, 0.12, 0.27], [-0.2, 0.58, -0.1, 0.25], [0.02, 0.9, -0.05, 0.22]]) {
      const g = new THREE.IcosahedronGeometry(r, 1);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const vx = p.getX(i), vy = p.getY(i), vz = p.getZ(i);
        const n = 1 + 0.22 * (vnoise(vx * 9 + x * 20, vz * 9 + vy * 7) - 0.5) * 2;
        p.setXYZ(i, vx * n + x, vy * n * 0.85 + y, vz * n + z);
      }
      blobs.push(g);
    }
    const canopy = mergeGeometries(blobs);
    canopy.computeVertexNormals();
    {
      const p = canopy.attributes.position, c = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) { const s = 0.55 + 0.6 * sstep(0.35, 1.0, p.getY(i)); c[i * 3] = s; c[i * 3 + 1] = s; c[i * 3 + 2] = s; }
      canopy.setAttribute('color', new THREE.BufferAttribute(c, 3));
    }
    const trunk = new THREE.CylinderGeometry(0.035, 0.07, 0.6, 7).translate(0, 0.3, 0);
    const spots = [];
    const inZone = (x, z) => Math.hypot(x, z) < 300;
    // lone saplings and bushes on the plain, forests further out
    for (let i = 0; i < 60; i++) {
      const a = rnd() * 6.283, r = 30 + rnd() * 250;
      spots.push({ x: Math.sin(a) * r, z: Math.cos(a) * r, s: 3.2 + rnd() * 3.5, small: true });
    }
    let guard = 0;
    while (spots.length < 760 && guard++ < 40000) {
      const a = rnd() * 6.283, r = 285 + rnd() * rnd() * 800;
      const x = Math.sin(a) * r, z = Math.cos(a) * r;
      if (vnoise(x / 150 + 20, z / 150 + 50) < 0.5) continue;
      if (heightAt(x, z) > 150) continue;
      spots.push({ x, z, s: 9 + rnd() * 11 });
    }
    const canopyMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const trunkMat = new THREE.MeshLambertMaterial({ color: 0x5a4636 });
    const cm = new THREE.InstancedMesh(canopy, canopyMat, spots.length);
    const tm = new THREE.InstancedMesh(trunk, trunkMat, spots.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s3 = new THREE.Vector3(), c = new THREE.Color();
    const up = new THREE.Vector3(0, 1, 0);
    spots.forEach((t, i) => {
      v.set(t.x, heightAt(t.x, t.z) - 0.2, t.z);
      q.setFromAxisAngle(up, rnd() * 6.283);
      s3.set(t.s * (0.85 + rnd() * 0.4), t.s, t.s * (0.85 + rnd() * 0.4));
      m4.compose(v, q, s3);
      cm.setMatrixAt(i, m4); tm.setMatrixAt(i, m4);
      c.setHSL(0.21 + rnd() * 0.09, 0.45 + rnd() * 0.2, 0.15 + rnd() * 0.08);
      if (rnd() < 0.12) c.setHSL(0.09 + rnd() * 0.04, 0.6, 0.26);
      cm.setColorAt(i, c);
      if (inZone(t.x, t.z)) world.obstacles.push({ x: t.x, z: t.z, r: 0.07 * t.s + 0.4, soft: t.s * 0.3 });
    });
    cm.castShadow = tm.castShadow = true;
    cm.receiveShadow = true;
    scene.add(cm, tm);

    // rocks
    const rock = new THREE.IcosahedronGeometry(1, 1);
    {
      const p = rock.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const vx = p.getX(i), vy = p.getY(i), vz = p.getZ(i);
        const n = 0.78 + 0.5 * vnoise(vx * 2.3 + 5, vy * 2.3 + vz * 1.7 + 9);
        p.setXYZ(i, vx * n, vy * n * 0.7, vz * n);
      }
      rock.computeVertexNormals();
    }
    const RN = 420;
    const rm = new THREE.InstancedMesh(rock, new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), RN);
    for (let i = 0; i < RN; i++) {
      const a = rnd() * 6.283, r = 12 + Math.sqrt(rnd()) * 620;
      const x = Math.sin(a) * r, z = Math.cos(a) * r;
      const big = rnd() < 0.08;
      const s = big ? 2.5 + rnd() * 4 : 0.3 + rnd() * rnd() * 1.8;
      v.set(x, heightAt(x, z) - s * 0.15, z);
      q.setFromEuler(new THREE.Euler(rnd() * 0.5, rnd() * 6.283, rnd() * 0.5));
      s3.set(s * (0.8 + rnd() * 0.6), s * (0.6 + rnd() * 0.5), s * (0.8 + rnd() * 0.6));
      m4.compose(v, q, s3);
      rm.setMatrixAt(i, m4);
      c.setHSL(0.07 + rnd() * 0.06, 0.08 + rnd() * 0.08, 0.36 + rnd() * 0.16);
      rm.setColorAt(i, c);
      if (s > 0.9 && inZone(x, z)) world.obstacles.push({ x, z, r: s * 0.85, soft: 0 });
    }
    rm.castShadow = rm.receiveShadow = true;
    scene.add(rm);
  }

  // ---- grass: one triangle per blade, wrapped around the camera in the vertex shader
  const grassU = { uCam: { value: new THREE.Vector3() }, uTime: { value: 0 }, uHeight: { value: null } };
  {
    const HN = 1024;
    const data = new Uint16Array(HN * HN);
    for (let j = 0; j < HN; j++) for (let i = 0; i < HN; i++) {
      data[j * HN + i] = THREE.DataUtils.toHalfFloat(heightAt((i + 0.5) / HN * HT_SPAN - HT_SPAN / 2, (j + 0.5) / HN * HT_SPAN - HT_SPAN / 2));
    }
    const ht = new THREE.DataTexture(data, HN, HN, THREE.RedFormat, THREE.HalfFloatType);
    ht.magFilter = ht.minFilter = THREE.LinearFilter;
    ht.needsUpdate = true;
    grassU.uHeight.value = ht;

    const COUNT = 230000;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.09, 0, 0, 0.09, 0, 0, 0, 1, 0]), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
    const off = new Float32Array(COUNT * 3);
    const rnd = mulberry(77);
    for (let i = 0; i < COUNT; i++) { off[i * 3] = rnd() * GRASS_TILE; off[i * 3 + 1] = rnd() * GRASS_TILE; off[i * 3 + 2] = rnd(); }
    g.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 3));
    g.instanceCount = COUNT;
    const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, grassU);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
          attribute vec3 aOff; uniform vec3 uCam; uniform float uTime; uniform sampler2D uHeight;
          varying float vBladeH; varying vec3 vTint;
          float gh(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
          float gn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
            return mix(mix(gh(i),gh(i+vec2(1,0)),f.x), mix(gh(i+vec2(0,1)),gh(i+vec2(1,1)),f.x), f.y); }`)
        .replace('#include <begin_vertex>', `
          float TILE = ${GRASS_TILE.toFixed(1)};
          vec2 w = aOff.xy + floor((uCam.xz - aOff.xy)/TILE + 0.5)*TILE;
          float dist = distance(w, uCam.xz);
          float fade = 1.0 - smoothstep(TILE*0.30, TILE*0.47, dist);
          float hgt = texture2D(uHeight, w/${HT_SPAN.toFixed(1)} + 0.5).r;
          float rnd = aOff.z, ang = rnd*6.2831;
          float ptc = gn(w*0.045);
          float sc = (0.45 + 0.75*fract(rnd*7.13)) * (0.55 + 0.9*ptc) * fade;
          vec3 transformed = vec3(position.x*cos(ang), position.y*sc, position.x*sin(ang));
          float wv = sin(uTime*1.5 + w.x*0.11 + w.y*0.08) + 0.5*sin(uTime*3.3 + w.x*0.37 - w.y*0.21);
          transformed.xz += vec2(0.75,0.45) * (wv*0.13 + 0.08) * position.y * sc;
          transformed += vec3(w.x, hgt - 0.03, w.y);
          vBladeH = position.y;
          vTint = mix(vec3(0.20,0.33,0.08), vec3(0.42,0.44,0.13), ptc) * (0.8 + 0.4*fract(rnd*3.7));
          vTint = mix(vTint, vec3(0.55,0.47,0.20), smoothstep(0.86,0.98,fract(rnd*11.3)));`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vBladeH; varying vec3 vTint;')
        .replace('#include <color_fragment>', 'diffuseColor.rgb = vTint * mix(0.42, 1.0, vBladeH);')
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
    };
    const grass = new THREE.Mesh(g, mat);
    grass.frustumCulled = false;
    grass.receiveShadow = true;
    scene.add(grass);
    world.grass = grass;
  }

  // ---- dust
  const DN = 700;
  const dust = { pos: new Float32Array(DN * 3), vel: new Float32Array(DN * 3), age: new Float32Array(DN), life: new Float32Array(DN), size: new Float32Array(DN), info: new Float32Array(DN * 2), next: 0 };
  {
    dust.life.fill(1); dust.age.fill(2);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(dust.pos, 3));
    g.setAttribute('aInfo', new THREE.BufferAttribute(dust.info, 2));
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uScale: { value: 600 }, uFog: { value: new THREE.Color(0xe0c8a8) } },
      vertexShader: `attribute vec2 aInfo; varying float vA; uniform float uScale;
        void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0); gl_Position = projectionMatrix*mv;
          float a = aInfo.x; vA = a >= 1.0 ? 0.0 : smoothstep(0.0,0.08,a)*(1.0-a)*(1.0-a);
          gl_PointSize = aInfo.y * (0.5 + 1.2*sqrt(a)) * uScale / max(-mv.z, 1.0); }`,
      fragmentShader: `varying float vA; uniform vec3 uFog;
        void main(){ vec2 p = gl_PointCoord*2.0-1.0; float d = dot(p,p); if(d>1.0) discard;
          float a = (1.0-d); a *= a;
          gl_FragColor = vec4(mix(vec3(0.80,0.66,0.46), uFog, 0.35), a*vA*0.34);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const pts = new THREE.Points(g, mat);
    pts.frustumCulled = false;
    pts.renderOrder = 5;
    scene.add(pts);
    dust.points = pts; dust.mat = mat;
  }
  world.puff = (p, strength = 1, n = 30) => {
    for (let i = 0; i < n; i++) {
      const k = dust.next; dust.next = (dust.next + 1) % DN;
      const a = Math.random() * 6.283, r = 2.2 + Math.random() * 1.2, sp = (3 + Math.random() * 6) * strength;
      dust.pos[k * 3] = p.x + Math.cos(a) * r; dust.pos[k * 3 + 1] = p.y + 0.3 + Math.random() * 0.6; dust.pos[k * 3 + 2] = p.z + Math.sin(a) * r;
      dust.vel[k * 3] = Math.cos(a) * sp; dust.vel[k * 3 + 1] = 0.6 + Math.random() * 2.2 * strength; dust.vel[k * 3 + 2] = Math.sin(a) * sp;
      dust.age[k] = 0; dust.life[k] = 1.3 + Math.random() * 1.6; dust.size[k] = (2.2 + Math.random() * 3.2) * Math.min(1.3, strength + 0.2);
    }
  };
  world.puffSmall = (p) => {
    for (let i = 0; i < 6; i++) {
      const k = dust.next; dust.next = (dust.next + 1) % DN;
      const a = Math.random() * 6.283;
      dust.pos[k * 3] = p.x; dust.pos[k * 3 + 1] = p.y + 0.15; dust.pos[k * 3 + 2] = p.z;
      dust.vel[k * 3] = Math.cos(a) * 1.5; dust.vel[k * 3 + 1] = 0.8; dust.vel[k * 3 + 2] = Math.sin(a) * 1.5;
      dust.age[k] = 0; dust.life[k] = 0.9; dust.size[k] = 0.7;
    }
  };

  world.update = (dt, time, camera) => {
    skyU.uTime.value = time;
    grassU.uTime.value = time;
    grassU.uCam.value.copy(camera.position);
    world.sky.position.copy(camera.position);
    dust.mat.uniforms.uScale.value = renderer.domElement.height / (2 * Math.tan(camera.fov * Math.PI / 360));
    const { pos, vel, age, life, size, info } = dust;
    for (let k = 0; k < DN; k++) {
      if (age[k] >= life[k]) { info[k * 2] = 1; continue; }
      age[k] += dt;
      const dr = Math.exp(-1.6 * dt);
      vel[k * 3] = vel[k * 3] * dr + 0.5 * dt; vel[k * 3 + 1] = vel[k * 3 + 1] * dr - 0.12 * dt; vel[k * 3 + 2] = vel[k * 3 + 2] * dr + 0.3 * dt;
      pos[k * 3] += vel[k * 3] * dt; pos[k * 3 + 1] += vel[k * 3 + 1] * dt; pos[k * 3 + 2] += vel[k * 3 + 2] * dt;
      info[k * 2] = Math.min(1, age[k] / life[k]); info[k * 2 + 1] = size[k];
    }
    dust.points.geometry.attributes.position.needsUpdate = true;
    dust.points.geometry.attributes.aInfo.needsUpdate = true;
  };
  return world;
}

export function mulberry(a) {
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
