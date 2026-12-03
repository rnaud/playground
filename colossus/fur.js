// Colossus: hide + shell-and-fin fur materials.
// All three materials ride the same procedural skeleton (three.js skinning chunks) and share
// one uniform block, so the hide, the instanced shells and the silhouette fins deform together.
import * as THREE from 'three';

export const furUniforms = {
  uTime: { value: 0 },
  uWind: { value: new THREE.Vector3(0.5, 0, 0.3) },
  uInertia: { value: [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] },
  uJig: { value: [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] },
  uFurTex: { value: null },
  uGlow: { value: 1 },
  uShellN: { value: 24 },
  uFlare: { value: 0 },
  uPlayer: { value: new THREE.Vector4(0, -999, 0, 0) },
};

// Worley-style strand map: R = strand height, G = distance to strand centre, B = soft value noise.
export function makeFurTexture() {
  const S = 256, C = 32, cs = S / C;
  const data = new Uint8Array(S * S * 4);
  const rnd = (i, j, k) => { let h = Math.imul(i + 1, 374761393) ^ Math.imul(j + 1, 668265263) ^ Math.imul(k + 1, 2246822519); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const sm = (i, j) => rnd(((i % 8) + 8) % 8, ((j % 8) + 8) % 8, 9);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const cx = Math.floor(x / cs), cy = Math.floor(y / cs);
    let best = 1e9, bh = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const ci = cx + i, cj = cy + j, wi = (ci + C) % C, wj = (cj + C) % C;
      const px = (ci + 0.2 + 0.6 * rnd(wi, wj, 1)) * cs, py = (cj + 0.2 + 0.6 * rnd(wi, wj, 2)) * cs;
      const d = Math.hypot(px - x - 0.5, py - y - 0.5);
      if (d < best) { best = d; bh = rnd(wi, wj, 3); }
    }
    const fx = x / S * 8, fy = y / S * 8, ix = Math.floor(fx), iy = Math.floor(fy);
    let ux = fx - ix, uy = fy - iy; ux = ux * ux * (3 - 2 * ux); uy = uy * uy * (3 - 2 * uy);
    const n = sm(ix, iy) * (1 - ux) * (1 - uy) + sm(ix + 1, iy) * ux * (1 - uy) + sm(ix, iy + 1) * (1 - ux) * uy + sm(ix + 1, iy + 1) * ux * uy;
    const k = (y * S + x) * 4;
    data[k] = 255 * bh; data[k + 1] = 255 * Math.min(1, best / (cs * 0.62)); data[k + 2] = 255 * n; data[k + 3] = 255;
  }
  const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

const PARS_V = /* glsl */`
  attribute vec4 aFur;   // length (m), moss, droop, jiggle weight
  attribute vec3 aZone;  // hind / mid / front girdle influence
  attribute vec4 aBody;  // theta, z along the bind spine, local radius, kind
  attribute vec2 aUv;    // fur-space uv in metres
  uniform float uTime; uniform vec3 uWind; uniform vec3 uInertia[3]; uniform vec3 uJig[3];
  uniform float uShellN; uniform float uFlare; uniform vec4 uPlayer;
  varying vec4 vFur; varying vec4 vBody; varying vec2 vFurUv; varying float vShell;
`;
const PARS_F = /* glsl */`
  uniform sampler2D uFurTex; uniform float uTime; uniform float uGlow;
  varying vec4 vFur; varying vec4 vBody; varying vec2 vFurUv; varying float vShell;
  // lantern markings: rows of soft amber discs laid out in bind space
  float lanternMask(vec4 b){
    if (b.w > 0.5) return b.w > 2.5 ? 1.0 : 0.0;
    float a = abs(b.x), L = 0.0;
    if (b.y > -18.5 && b.y < 18.5) {
      float d1 = length(vec2(mod(b.y + 2.5, 5.0) - 2.5, (a - 1.78) * b.z * 0.85));
      L = smoothstep(1.3, 0.55, d1);
      float d2 = length(vec2(mod(b.y, 5.0) - 2.5, (a - 1.30) * b.z));
      L = max(L, smoothstep(0.62, 0.22, d2));
    }
    if (b.y > 21.0 && b.y < 43.0) {
      float d3 = length(vec2(mod(b.y, 3.6) - 1.8, (a - 1.62) * b.z));
      L = max(L, smoothstep(0.62, 0.25, d3));
    }
    if (b.y < -21.0 && b.y > -44.0) {
      float d4 = length(vec2(mod(b.y, 3.2) - 1.6, (a - 1.57) * b.z));
      L = max(L, smoothstep(0.5, 0.2, d4));
    }
    if (b.y > 44.0 && b.y < 49.5) {
      float d5 = length(vec2(b.y - 46.2, (a - 1.05) * b.z));
      L = max(L, smoothstep(0.75, 0.3, d5));
    }
    return L;
  }
  vec3 lanternGlow(vec4 b){
    float L = lanternMask(b);
    float pulse = 0.6 + 0.4 * sin(uTime * 1.25 - b.y * 0.2);
    return (vec3(1.0, 0.46, 0.10) * L + vec3(0.9, 0.7, 0.35) * L * L * L * 0.5) * pulse * uGlow;
  }
`;
const JIGGLE = /* glsl */`
  transformed += (uJig[0]*aZone.x + uJig[1]*aZone.y + uJig[2]*aZone.z) * aFur.w;
`;

export function makeHideMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, furUniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + PARS_V)
      .replace('#include <skinning_vertex>', '#include <skinning_vertex>\n' + JIGGLE + '\nvFur = aFur; vBody = aBody; vFurUv = aUv; vShell = 0.0;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + PARS_F)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float mott = texture2D(uFurTex, vFurUv * 0.06).b;
        float plate = texture2D(uFurTex, vFurUv * 0.21 + 0.3).g;
        diffuseColor.rgb *= mix(0.78 + 0.4*mott - 0.18*smoothstep(0.75,1.0,plate), 0.34, smoothstep(0.02, 0.35, vFur.x));`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += lanternGlow(vBody) * 1.4;');
  };
  return m;
}

// fin = true builds the silhouette-fin variant (per-vertex shell height, fades away from grazing angles)
export function makeFurMaterial(fin) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: fin ? THREE.DoubleSide : THREE.FrontSide });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, furUniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + PARS_V + (fin ? 'attribute vec2 aFin;\n' : ''))
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>
        ${JIGGLE}
        float h = ${fin ? 'aFin.x' : '(float(gl_InstanceID) + 1.0) / uShellN'};
        vec3 fn = normalize(objectNormal);
        float len = aFur.x * ${fin ? '1.12' : '1.0'};
        len *= 1.0 - 0.8 * uPlayer.w * smoothstep(1.7, 0.5, distance(transformed, uPlayer.xyz));
        vec3 iner = uInertia[0]*aZone.x + uInertia[1]*aZone.y + uInertia[2]*aZone.z;
        float gust = 0.5*sin(dot(transformed.xz, vec2(0.11,0.07)) + uTime*1.1)
                   + 0.3*sin(dot(transformed.xz, vec2(-0.23,0.31)) + uTime*2.3)
                   + 0.14*sin(transformed.y*0.9 + transformed.x*1.3 + uTime*5.2);
        vec3 grav = vec3(0.0, -1.0, 0.0);
        vec3 gt = grav - fn * dot(grav, fn);
        float limp = aFur.z * (1.0 - 0.75*uFlare);
        vec3 force = gt * 2.1 * limp + uWind * (0.55 + gust) * (0.35 + 0.65*aFur.z) + iner * (0.3 + 0.7*aFur.z);
        force -= fn * min(dot(force, fn), 0.0) * 0.6;
        vec3 fdir = normalize(fn + force * h);
        transformed += fdir * len * h;
        vFur = aFur; vBody = aBody; vShell = h;
        vFurUv = ${fin ? 'vec2(aFin.y, 0.31)' : 'aUv'};`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + PARS_F)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float h = clamp(vShell, 0.0, 1.0);
        if (vFur.x < 0.04) discard;
        vec2 fuv = vFurUv * 0.345;
        vec4 ts = texture2D(uFurTex, fuv);
        vec4 tc = texture2D(uFurTex, ${fin ? 'vec2(vFurUv.x * 0.04, vBody.y * 0.04 + 0.1)' : 'fuv * 0.105 + 0.37'});
        float sH = (0.4 + 0.6*ts.r) * (0.42 + 0.58*tc.r);
        ${fin ? 'sH *= 0.92;' : ''}
        if (h > sH) discard;
        float taper = 1.0 - h / sH;
        if (ts.g > taper * 1.2 + 0.1) discard;
        ${fin ? `
        float facing = abs(dot(normalize(vNormal), normalize(vViewPosition)));
        if (facing > 0.5 - 0.3 * ts.b) discard;` : ''}
        float tipw = pow(h, 0.75);
        diffuseColor.rgb *= (0.72 + 0.56*tc.b) * mix(0.30, 1.22, tipw);
        diffuseColor.rgb += vFur.y * tipw * vec3(0.05, 0.075, 0.0);`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal);')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        vec3 lg = lanternGlow(vBody);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.45, 0.12) * (0.4 + 0.6*h), clamp(lg.r, 0.0, 1.0) * 0.85);
        totalEmissiveRadiance += lg * (0.5 + 1.3*h);
        #if NUM_DIR_LIGHTS > 0
          float rim = pow(clamp(1.0 - abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 2.6);
          float back = 0.35 + 0.65 * clamp(dot(directionalLights[0].direction, -normalize(vViewPosition)) * 0.5 + 0.5, 0.0, 1.0);
          totalEmissiveRadiance += vec3(1.0, 0.72, 0.42) * diffuseColor.rgb * rim * back * (0.3 + h) * 1.7;
        #endif`);
  };
  return m;
}
