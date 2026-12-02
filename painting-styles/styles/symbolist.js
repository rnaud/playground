import * as THREE from 'three';
import {
  PainterlyPipeline,
  fitHeroCamZ,
  makeCraquelureTexture,
  makeFbmTexture,
  makeGoldLeafTexture,
  makeTubeLine3D,
  mulberry32,
} from '../lib/common.js';

/**
 * Gustave Moreau Symbolist Jeweled Oil Impasto — "Sanctum of Radiance"
 * 100% True 3D Sculpted Baroque Temple Sanctum & Enthroned Mythic Figures at native 3:4 portrait aspect (600x800):
 * - Towering 3D lapis-and-bronze flanking temple columns, stepped Hindu/Byzantine turrets & scalloped baldachin dome
 * - Blazing 3D radiating crimson-and-gold sunburst spikes behind Jupiter's head
 * - Real 3D sculpted enthroned Jupiter (wavy hair, diadem, jeweled cuirass, white lily, ornate 3D curved TubeGeometry lyre,
 *   haloed flame maiden), reclining 3D alabaster Semele with golden hair & crimson-winged Eros,
 *   coiled 3D emerald TorusGeometry Ouroboros serpent & jewel-encrusted foreground pedestals!
 */
export function createDemo(api) {
  const { renderer, input, audio, setStatus, captureMode } = api;
  const rand = mulberry32(1895);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#3b7ec2');

  const FOV = 36;
  const ASPECT = 0.75;
  const H = 10.0;
  const W = H * ASPECT; // 7.5
  const HERO_Z = fitHeroCamZ(H, ASPECT, ASPECT, FOV, 1.0);

  const camera = new THREE.PerspectiveCamera(FOV, window.innerWidth / window.innerHeight, 0.2, 120);
  const fbmTex = makeFbmTexture(256, 1895);
  const goldTex = makeGoldLeafTexture(512, 95);
  const crackTex = makeCraquelureTexture(512, 36, 404);
  const sharedTime = { value: 0 };
  const radianceUniform = { value: 0.45 };

  const uvToWorld = (u, v, z = 0) => {
    const p = (HERO_Z - z) / HERO_Z;
    return new THREE.Vector3((u - 0.5) * W * p, (0.5 - v) * H * p, z);
  };

  /* ---- Gilded Impasto Specular 3D Material ---- */
  function makeImpastoMat(colorHex, shadowHex = '#2a180d', goldAmt = 0.35) {
    return new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(colorHex) },
        uShadow: { value: new THREE.Color(shadowHex) },
        uGoldAmt: { value: goldAmt },
        uGoldTex: { value: goldTex },
        uFbm: { value: fbmTex },
        uRadiance: radianceUniform,
      },
      vertexShader: /* glsl */ `
        varying vec3 vNormal;
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform vec3 uShadow;
        uniform float uGoldAmt;
        uniform sampler2D uGoldTex;
        uniform sampler2D uFbm;
        uniform float uRadiance;
        varying vec3 vNormal;
        varying vec3 vWorldPos;
        void main() {
          vec3 N = normalize(vNormal);
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 L = normalize(vec3(-0.2, 0.45, 0.88));
          float ndl = dot(N, L) * 0.5 + 0.5;
          vec4 n = texture2D(uFbm, vWorldPos.xy * 1.3);
          vec4 leaf = texture2D(uGoldTex, vWorldPos.xy * 0.7);
          vec3 col = mix(uShadow, uColor, smoothstep(0.14, 0.86, ndl));
          float glint = pow(max(0.0, sin(V.x * 5.0 + vWorldPos.x * 1.2 + leaf.r * 5.0)), 4.0);
          col += vec3(1.0, 0.84, 0.42) * uGoldAmt * glint * (0.35 + uRadiance * 0.45);
          col *= (0.90 + 0.20 * n.r);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
  }

  const bronzeMat = makeImpastoMat('#8c6132', '#331f10', 0.48);
  const roseGoldMat = makeImpastoMat('#c48468', '#522c20', 0.42);
  const lapisMat = makeImpastoMat('#364d6b', '#192233', 0.22);
  const goldMat = makeImpastoMat('#e0b052', '#6b4518', 0.65);
  const skinJupMat = makeImpastoMat('#d69c6a', '#6e4022', 0.08);
  const skinSemMat = makeImpastoMat('#faebd0', '#ba926a', 0.04);
  const ivoryMat = makeImpastoMat('#f2e6cf', '#8c7e66', 0.15);
  const crimsonMat = makeImpastoMat('#e62b1c', '#6e100a', 0.18);
  const turquoiseMat = makeImpastoMat('#328a7c', '#143d38', 0.25);
  const emeraldMat = makeImpastoMat('#2d6b44', '#122e1d', 0.22);
  const darkHairMat = makeImpastoMat('#261710', '#0e0805', 0.06);

  /* ---- 1. Cracked Cerulean-Cobalt Oil Sky Backdrop ---- */
  const skyPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(30, 32),
    new THREE.ShaderMaterial({
      uniforms: { uTime: sharedTime, uFbm: { value: fbmTex }, uCrack: { value: crackTex } },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform sampler2D uFbm;
        uniform sampler2D uCrack;
        varying vec2 vUv;
        void main() {
          vec4 n1 = texture2D(uFbm, vUv * vec2(2.6, 3.0) + vec2(uTime * 0.002, 0.0));
          vec4 n2 = texture2D(uFbm, vUv * vec2(6.5, 7.5));
          float crack = texture2D(uCrack, vUv * 3.0).r;
          vec3 col = mix(vec3(0.56, 0.78, 0.94), vec3(0.24, 0.48, 0.78), smoothstep(0.2, 0.92, vUv.y + (n1.r - 0.5) * 0.15));
          col = mix(col, vec3(0.84, 0.90, 0.96), smoothstep(0.45, 0.8, n1.g * 0.6 + n2.r * 0.4) * 0.35);
          col = mix(col, col * 0.65, crack * 0.32);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
  );
  skyPlane.position.set(0, 0, -6.5);
  scene.add(skyPlane);

  /* ---- 2. True 3D Carved Temple Architecture (Flanking Piers, Stepped Turrets, Domed Baldachin & Pedestals!) ---- */
  // Towering far-left & far-right lapis-bronze piers (u=0..0.11 & u=0.89..1.0)
  for (const su of [0.04, 0.96]) {
    const col = new THREE.Mesh(new THREE.BoxGeometry(1.15, 11.5, 1.4), lapisMat);
    col.position.copy(uvToWorld(su, 0.5, -2.0));
    scene.add(col);
    for (let k = 0; k < 10; k++) {
      const ledge = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.16, 1.55), bronzeMat);
      ledge.position.copy(uvToWorld(su, 0.08 + k * 0.095, -1.9));
      scene.add(ledge);
    }
  }

  // Monumental Domed Rose-Gold Baldachin Arch behind Jupiter (u=0.49, v=0.22)
  const archCenter = uvToWorld(0.49, 0.22, -2.2);
  const archBack = new THREE.Mesh(new THREE.CylinderGeometry(2.15, 2.15, 0.4, 32, 1, false, 0, Math.PI), makeImpastoMat('#3d2922', '#1a100c', 0.25));
  archBack.rotation.z = Math.PI / 2;
  archBack.rotation.y = Math.PI / 2;
  archBack.position.copy(archCenter);
  scene.add(archBack);

  for (const [rad, tube, mat] of [[2.15, 0.14, roseGoldMat], [1.85, 0.09, goldMat], [1.58, 0.08, bronzeMat]]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(rad, tube, 10, 36, Math.PI), mat);
    ring.position.set(archCenter.x, archCenter.y, -1.95);
    scene.add(ring);
  }
  // Scalloped baroque cresting orbs around the dome
  for (let i = 0; i <= 18; i++) {
    const a = (i / 18) * Math.PI;
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), goldMat);
    orb.position.set(archCenter.x + Math.cos(a) * 2.26, archCenter.y + Math.sin(a) * 2.26, -1.9);
    scene.add(orb);
  }

  // Symmetrical Stepped Hindu/Byzantine Temple Turrets flanking the throne (u=0.22 & u=0.77)
  for (const tu of [0.22, 0.77]) {
    const tp = uvToWorld(tu, 0.45, -1.8);
    const tower = new THREE.Mesh(new THREE.BoxGeometry(1.38, 4.6, 1.1), bronzeMat);
    tower.position.copy(tp);
    scene.add(tower);
    for (let tier = 0; tier < 4; tier++) {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.25 - tier * 0.22, 0.34, 1.0 - tier * 0.16), tier % 2 === 0 ? goldMat : bronzeMat);
      cap.position.set(tp.x, tp.y + 2.45 + tier * 0.34, tp.z);
      scene.add(cap);
    }
  }

  // Lower Grand Tapestry Steps & Flanking Jewel-Encrusted Corner Pedestals (v=0.78..1.0)
  const steps = new THREE.Mesh(new THREE.BoxGeometry(3.8, 2.3, 1.4), bronzeMat);
  steps.position.copy(uvToWorld(0.49, 0.89, -1.2));
  scene.add(steps);

  for (const pu of [0.14, 0.85]) {
    const pp = uvToWorld(pu, 0.89, 0.15);
    const ped = new THREE.Mesh(new THREE.BoxGeometry(1.75, 2.2, 1.35), bronzeMat);
    ped.position.copy(pp);
    scene.add(ped);
    // 5 3D Cabochon Jewels set in Gold Bezels along top of each pedestal!
    for (let j = 0; j < 5; j++) {
      const jx = pp.x - 0.64 + j * 0.32;
      const bez = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.035, 8, 16), goldMat);
      bez.position.set(jx, pp.y + 0.62, pp.z + 0.68);
      scene.add(bez);
      const gem = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), j % 2 === 0 ? crimsonMat : emeraldMat);
      gem.position.set(jx, pp.y + 0.62, pp.z + 0.70);
      scene.add(gem);
    }
  }

  /* ---- 3. Blazing 3D Radiating Crimson-and-Gold Sunburst Crown behind Jupiter (u=0.49, v=0.18) ---- */
  const sunGroup = new THREE.Group();
  sunGroup.position.copy(uvToWorld(0.49, 0.18, -1.1));
  scene.add(sunGroup);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const isUp = Math.sin(a) > 0;
    const len = (i % 2 === 0 ? 1.55 : 1.05) + (isUp ? Math.sin(a) * 0.55 : 0);
    const ray = new THREE.Mesh(new THREE.ConeGeometry(0.13, len, 4), i % 3 === 0 ? goldMat : crimsonMat);
    ray.position.set(Math.cos(a) * len * 0.48, Math.sin(a) * len * 0.48, 0);
    ray.rotation.z = a - Math.PI / 2;
    sunGroup.add(ray);
  }

  /* ---- 4. True 3D Sculpted Enthroned Jupiter, Lyre, Flame Maiden, Semele, Eros & Serpent ---- */
  const jupPos = uvToWorld(0.49, 0.46, -0.35);
  const jupGroup = new THREE.Group();
  jupGroup.position.copy(jupPos);
  scene.add(jupGroup);

  // Imperial jeweled robe & sculpted golden cuirass torso
  const robe = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 1.65, 5.2, 20), bronzeMat);
  robe.position.set(0, -1.25, -0.2);
  robe.scale.set(1.0, 1.0, 0.62);
  jupGroup.add(robe);

  const cuirass = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.68, 2.35, 20), goldMat);
  cuirass.position.set(0, 0.45, 0.05);
  cuirass.scale.set(1.05, 1.0, 0.68);
  jupGroup.add(cuirass);

  // Turquoise-and-gold Byzantine pectoral collar & central emerald amulet
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.12, 10, 24, Math.PI), turquoiseMat);
  collar.position.set(0, 1.52, 0.48);
  collar.rotation.z = Math.PI;
  jupGroup.add(collar);
  const amulet = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 12), turquoiseMat);
  amulet.position.set(0, 1.05, 0.62);
  amulet.scale.set(0.85, 1.15, 0.5);
  jupGroup.add(amulet);

  // Jupiter's 3D sculpted classical head, shoulder-length wavy dark hair & pearl diadem!
  const jNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.30, 0.65, 14), skinJupMat);
  jNeck.position.set(0, 1.85, 0.08);
  jupGroup.add(jNeck);

  const jHead = new THREE.Mesh(new THREE.SphereGeometry(0.46, 22, 18), skinJupMat);
  jHead.position.set(0, 2.48, 0.12);
  jHead.scale.set(0.86, 1.12, 0.92);
  jupGroup.add(jHead);

  const jHair = new THREE.Mesh(new THREE.SphereGeometry(0.56, 18, 14), darkHairMat);
  jHair.position.set(0, 2.52, -0.08);
  jHair.scale.set(1.18, 1.32, 0.88);
  jupGroup.add(jHair);

  const diadem = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.04, 8, 20, Math.PI), goldMat);
  diadem.position.set(0, 2.58, 0.36);
  jupGroup.add(diadem);

  // Muscular 3D right arm holding white symbolic 3D lily (u=0.37, v=0.25)
  const armR = new THREE.Mesh(new THREE.CapsuleGeometry(0.21, 1.1, 8, 12), skinJupMat);
  armR.position.set(-0.98, 0.85, 0.22);
  armR.rotation.z = -0.28;
  jupGroup.add(armR);

  const lilyStem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.2, 6), goldMat);
  lilyStem.position.set(-1.02, 1.72, 0.35);
  lilyStem.rotation.z = 0.12;
  jupGroup.add(lilyStem);
  for (let p = 0; p < 5; p++) {
    const a = (p / 5) * Math.PI * 2;
    const petal = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), ivoryMat);
    petal.position.set(-1.08 + Math.cos(a) * 0.14, 2.28 + Math.sin(a) * 0.14, 0.38);
    petal.scale.set(1.4, 0.55, 0.5);
    petal.rotation.z = a;
    jupGroup.add(petal);
  }

  // Haloed Crimson-Flame Spirit Maiden behind Jupiter's left shoulder (u=0.63, v=0.28)
  const maidenPos = uvToWorld(0.63, 0.28, -0.5);
  const mHalo = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.07, 8, 22), goldMat);
  mHalo.position.copy(maidenPos);
  scene.add(mHalo);
  const mHead = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 12), skinSemMat);
  mHead.position.set(maidenPos.x, maidenPos.y - 0.04, maidenPos.z + 0.08);
  scene.add(mHead);
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.65, 10), crimsonMat);
  flame.position.set(maidenPos.x + 0.48, maidenPos.y + 0.04, maidenPos.z + 0.15);
  scene.add(flame);

  // Ornate 3D Curved Ivory-and-Crimson Carved Lyre (TubeGeometry + taut golden strings!)
  const lyrePos = uvToWorld(0.67, 0.42, 0.15);
  const lyreGroup = new THREE.Group();
  lyreGroup.position.copy(lyrePos);
  scene.add(lyreGroup);
  lyreGroup.add(makeTubeLine3D([
    [-0.45, 0.78, 0], [-0.66, -0.15, 0], [-0.46, -0.78, 0], [0, -0.95, 0],
    [0.46, -0.78, 0], [0.66, -0.15, 0], [0.45, 0.78, 0],
  ], 0.12, '#efe2c4', 28));
  for (let s = -2; s <= 2; s++) {
    const str = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.55, 6), goldMat);
    str.position.set(s * 0.11, 0, 0);
    lyreGroup.add(str);
  }

  // Reclining 3D Alabaster Semele Draped Gracefully Across Jupiter's Lap (u=0.11..0.53, v=0.38..0.75)
  const semGroup = new THREE.Group();
  semGroup.position.copy(uvToWorld(0.36, 0.52, 0.35));
  scene.add(semGroup);

  const semTorso = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 1.25, 10, 16), skinSemMat);
  semTorso.rotation.z = 0.72;
  semGroup.add(semTorso);
  const semHead = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 12), skinSemMat);
  semHead.position.set(-0.62, 0.62, 0.08);
  semGroup.add(semHead);
  // Outstretched left arm reaching horizontally to u=0.11
  const semArmL = new THREE.Mesh(new THREE.CapsuleGeometry(0.10, 1.15, 8, 10), skinSemMat);
  semArmL.position.set(-1.18, 0.38, 0.05);
  semArmL.rotation.z = Math.PI / 2 - 0.18;
  semGroup.add(semArmL);
  // Raised right arm curving behind head
  const semArmR = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.72, 8, 10), skinSemMat);
  semArmR.position.set(-0.46, 0.86, 0.02);
  semArmR.rotation.z = -0.65;
  semGroup.add(semArmR);
  // Draped ivory silk & bent alabaster leg cascading down toward serpent
  const semLeg = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 1.45, 10, 14), ivoryMat);
  semLeg.position.set(0.75, -0.82, 0.06);
  semLeg.rotation.z = 0.14;
  semGroup.add(semLeg);
  // Flowing 3D golden hair tendrils streaming leftward
  for (let h = 0; h < 5; h++) {
    semGroup.add(makeTubeLine3D([
      [-0.75, 0.45 - h * 0.08, -0.05], [-1.35, 0.25 - h * 0.1, -0.08], [-1.95, 0.12 - h * 0.08, -0.1],
    ], 0.032, '#e2be68', 12));
  }

  // Crimson-Winged 3D Eros supporting Semele from below (u=0.24, v=0.59)
  const erosPos = uvToWorld(0.26, 0.59, 0.12);
  const erosBody = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.58, 8, 10), skinJupMat);
  erosBody.position.copy(erosPos);
  erosBody.rotation.z = 1.25;
  scene.add(erosBody);
  for (const [wx, wy, rot] of [[-0.45, 0.12, 0.5], [0.22, 0.42, -0.45]]) {
    const wing = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.95, 6), crimsonMat);
    wing.position.set(erosPos.x + wx, erosPos.y + wy, erosPos.z - 0.1);
    wing.rotation.z = rot;
    wing.scale.set(1, 1, 0.25);
    scene.add(wing);
  }

  // Coiled 3D Emerald Ouroboros Serpent Beneath Jupiter's Foot (u=0.47, v=0.81)
  const serpPos = uvToWorld(0.47, 0.81, 0.35);
  const serpent = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.14, 12, 28), emeraldMat);
  serpent.position.copy(serpPos);
  scene.add(serpent);
  const jFoot = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), skinSemMat);
  jFoot.position.set(serpPos.x - 0.05, serpPos.y + 0.46, serpPos.z + 0.08);
  jFoot.scale.set(0.85, 1.35, 0.7);
  scene.add(jFoot);

  /* ---- 5. Interactive Flying Celestial Spark & 6 Cabochon Shrines ---- */
  const jewelDefs = [
    { u: 0.14, v: 0.84, color: '#e6222e', name: 'Ruby Pedestal' },
    { u: 0.85, v: 0.84, color: '#1ea374', name: 'Emerald Pedestal' },
    { u: 0.22, v: 0.35, color: '#3b92e6', name: 'Sapphire Turret' },
    { u: 0.67, v: 0.42, color: '#ffb82e', name: 'Golden Lyre' },
    { u: 0.47, v: 0.81, color: '#5be095', name: 'Ouroboros Coil' },
    { u: 0.49, v: 0.16, color: '#ff4824', name: 'Sunburst Crown' },
  ];
  const jewelNodes = jewelDefs.map((j, idx) => {
    const g = new THREE.Group();
    g.position.copy(uvToWorld(j.u, j.v, 0.95));
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 1), new THREE.MeshBasicMaterial({ color: j.color }));
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.028, 8, 20), new THREE.MeshBasicMaterial({ color: '#f5d076' }));
    g.add(gem, halo);
    scene.add(g);
    if (captureMode) g.visible = false;
    return { group: g, gem, halo, lit: false, name: j.name, note: 330 * Math.pow(1.12246, idx * 2) };
  });

  const spark = new THREE.Group();
  spark.add(
    new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), new THREE.MeshBasicMaterial({ color: '#fff2b0' })),
    new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.025, 8, 22), new THREE.MeshBasicMaterial({ color: '#ff6430' }))
  );
  spark.position.set(0, -0.5, 1.35);
  scene.add(spark);
  if (captureMode) spark.visible = false;

  let litCount = 0;
  let pulseWave = 0;
  let yaw = 0;
  let pitch = 0;
  let curAspect = window.innerWidth / window.innerHeight;

  function awakenJewel(j) {
    if (j.lit) return;
    j.lit = true;
    litCount++;
    pulseWave = 1.0;
    audio.chord([j.note, j.note * 1.25, j.note * 1.5], 0.85, 'triangle', 0.055);
    setStatus(litCount === jewelNodes.length
      ? 'Sanctum Illuminated! The 3D Crimson Sunburst blazes at full radiance'
      : `Awakened ${j.name} (${litCount}/${jewelNodes.length}) · Fly spark to remaining shrines`);
  }

  function triggerChime() {
    pulseWave = 1.0;
    audio.chime(587.33, 0.6, 'sine', 0.055);
    for (const j of jewelNodes) {
      if (!j.lit && Math.hypot(spark.position.x - j.group.position.x, spark.position.y - j.group.position.y) < 1.8) awakenJewel(j);
    }
  }
  const raycaster = new THREE.Raycaster();
  const hitPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -1.2);
  input.onAction = triggerChime;
  input.onClick = (ndc) => {
    raycaster.setFromCamera(ndc, camera);
    const pt = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(hitPlane, pt)) {
      spark.position.set(THREE.MathUtils.clamp(pt.x, -W * 0.45, W * 0.45), THREE.MathUtils.clamp(pt.y, -H * 0.45, H * 0.45), 1.35);
      triggerChime();
    }
  };
  setStatus('Fly the 3D golden spark (WASD) & Space or Click to awaken 6 shrines · Drag to orbit the 3D temple');

  const postFrag = /* glsl */ `
    uniform sampler2D uColorTex;
    uniform sampler2D uFbm;
    uniform sampler2D uCrack;
    varying vec2 vUv;
    void main() {
      vec3 c = texture2D(uColorTex, vUv).rgb;
      float crack = texture2D(uCrack, vUv * vec2(3.2, 4.0)).r;
      vec4 grain = texture2D(uFbm, vUv * vec2(8.0, 10.0));
      c = mix(c, c * 0.8, crack * 0.22);
      c += (grain.a - 0.5) * 0.025;
      gl_FragColor = vec4(c, 1.0);
    }
  `;
  const pipeline = new PainterlyPipeline(renderer, scene, camera, postFrag, {
    uFbm: { value: fbmTex },
    uCrack: { value: crackTex },
  });

  function update(dt, elapsed) {
    sharedTime.value = elapsed;
    pulseWave = Math.max(0, pulseWave - dt * 1.6);
    radianceUniform.value = 0.45 + (litCount / jewelNodes.length) * 0.55 + pulseWave * 0.35;

    const drag = input.consumeDrag();
    yaw = THREE.MathUtils.clamp(yaw - drag.dx * 0.0045, -0.68, 0.68);
    pitch = THREE.MathUtils.clamp(pitch + drag.dy * 0.0038, -0.32, 0.32);

    const ax = input.axis();
    spark.position.x = THREE.MathUtils.clamp(spark.position.x + ax.x * dt * 4.8, -W * 0.45, W * 0.45);
    spark.position.y = THREE.MathUtils.clamp(spark.position.y + ax.y * dt * 4.8, -H * 0.45, H * 0.45);
    spark.children[1].rotation.x = elapsed * 2.0;
    spark.children[1].rotation.y = elapsed * 1.6;

    if (!captureMode) {
      sunGroup.rotation.z = Math.sin(elapsed * 0.35) * 0.06;
      sunGroup.scale.setScalar(1.0 + Math.sin(elapsed * 2.2) * 0.025 + pulseWave * 0.08);
      for (const j of jewelNodes) {
        j.gem.rotation.y = elapsed * (j.lit ? 2.4 : 0.8);
        if (!j.lit && Math.hypot(spark.position.x - j.group.position.x, spark.position.y - j.group.position.y) < 0.9) awakenJewel(j);
      }
    }

    const baseZ = captureMode ? HERO_Z : fitHeroCamZ(H, ASPECT, curAspect, FOV, 1.06);
    const cx = captureMode ? 0 : Math.sin(yaw) * baseZ;
    const cy = captureMode ? 0 : Math.sin(pitch) * baseZ * 0.52;
    const cz = captureMode ? baseZ : Math.cos(yaw) * baseZ;
    camera.position.lerp(new THREE.Vector3(cx, cy, cz), captureMode ? 1 : Math.min(1, dt * 6));
    camera.lookAt(0, 0, 0);
  }

  return {
    update,
    render(t) {
      pipeline.render(t);
    },
    resize(w, h, dpr) {
      curAspect = w / h;
      camera.aspect = curAspect;
      camera.updateProjectionMatrix();
      pipeline.resize(w, h, dpr);
    },
  };
}
