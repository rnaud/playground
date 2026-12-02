import * as THREE from 'three';
import {
  GLSL_NOISE,
  PainterlyPipeline,
  addOutlinedMesh,
  fitHeroCamZ,
  makeFbmTexture,
  makeInkOutlineMat,
  makeTubeLine3D,
} from '../lib/common.js';

/**
 * Japanese Risograph & Picture-Book Pastel Gouache — "Scooter Breeze"
 * 100% True 3D sculpted retro scooter, wide-eyed cat, fluffy puppy, cumulus clouds & coastal hills
 * shaded with grainy pastel risograph gouache + BackSide inverted-hull 3D ink outlines & 3D TubeGeometry linework!
 * Framed natively at 1:1 aspect (world W=10, H=10 -> u in [0,1] maps x in [-5,5], v in [0,1] maps y in [5,-5]).
 */
export function createDemo(api) {
  const { renderer, input, audio, setStatus, captureMode } = api;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#5ba3cf');

  const FOV = 38;
  const camera = new THREE.PerspectiveCamera(FOV, window.innerWidth / window.innerHeight, 0.2, 120);
  const fbmTex = makeFbmTexture(256, 2026);
  const sharedTime = { value: 0 };

  // Helper: map reference normalized (u, v) at depth z -> exact perspective-aligned 3D world coords
  const HERO_Z = fitHeroCamZ(10.0, 1.0, 1.0, FOV, 1.0);
  const uvToWorld = (u, v, z = 0) => {
    const p = (HERO_Z - z) / HERO_Z;
    return new THREE.Vector3((u - 0.5) * 10.0 * p, (0.5 - v) * 10.0 * p, z);
  };

  /* ---- Risograph Pastel Gouache Cel-Shader (Warm Paper Tooth + Flat Shadow Step) ---- */
  function makeRisoMat(baseHex, shadowHex, rimHex = null, grainAmt = 0.055) {
    return new THREE.ShaderMaterial({
      uniforms: {
        uBase: { value: new THREE.Color(baseHex) },
        uShadow: { value: new THREE.Color(shadowHex) },
        uRim: { value: new THREE.Color(rimHex || baseHex) },
        uHasRim: { value: rimHex ? 1.0 : 0.0 },
        uGrain: { value: grainAmt },
        uFbm: { value: fbmTex },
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
        uniform vec3 uBase;
        uniform vec3 uShadow;
        uniform vec3 uRim;
        uniform float uHasRim;
        uniform float uGrain;
        uniform sampler2D uFbm;
        varying vec3 vNormal;
        varying vec3 vWorldPos;
        void main() {
          vec3 N = normalize(vNormal);
          vec3 L = normalize(vec3(0.45, 0.72, 0.78));
          vec3 V = normalize(cameraPosition - vWorldPos);
          float ndl = dot(N, L);
          float lit = smoothstep(-0.22, 0.18, ndl);
          vec3 col = mix(uShadow, uBase, lit);
          if (uHasRim > 0.5) {
            float rim = smoothstep(0.52, 0.85, 1.0 - max(dot(N, V), 0.0)) * smoothstep(0.0, 0.5, N.x + N.y);
            col = mix(col, uRim, rim * 0.72);
          }
          // Authentic grainy risograph soy-ink speckle tooth
          vec4 g = texture2D(uFbm, gl_FragCoord.xy * 0.022);
          vec4 g2 = texture2D(uFbm, vWorldPos.xy * 1.4);
          col += (g.a - 0.5) * uGrain + (g2.r - 0.5) * (uGrain * 0.5);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
  }

  const inkThick = makeInkOutlineMat({ color: '#241a15', thickness: 0.052, wobble: 0.14 });
  const inkThin = makeInkOutlineMat({ color: '#241a15', thickness: 0.036, wobble: 0.14 });
  const inkTiny = makeInkOutlineMat({ color: '#241a15', thickness: 0.024, wobble: 0.1 });

  const redScooterMat = makeRisoMat('#ee5b42', '#d44432', '#f7dfd0', 0.06);
  const redDarkMat = makeRisoMat('#d84a36', '#b53628', null, 0.055);
  const creamCatMat = makeRisoMat('#f5e5d6', '#e6d2c0', null, 0.05);
  const creamDogMat = makeRisoMat('#f5ebdc', '#e5d8c8', null, 0.05);
  const chromeMat = makeRisoMat('#a8c4d4', '#7a98ad', '#edf4f8', 0.05);
  const lensMat = makeRisoMat('#efe8d6', '#d6d8cc', null, 0.05);
  const gripMat = makeRisoMat('#615e58', '#42403c', null, 0.055);
  const amberMat = makeRisoMat('#ee983e', '#cc7624', null, 0.05);
  const whiteMat = makeRisoMat('#fcf8f2', '#ebe4da', null, 0.03);
  const inkBasicMat = new THREE.MeshBasicMaterial({ color: '#241a15' });
  const pinkNoseMat = makeRisoMat('#df8676', '#ba6658', null, 0.04);

  /* ---- 1. Dusty Cerulean Risograph Sky Backdrop ---- */
  const skyPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(46, 38),
    new THREE.ShaderMaterial({
      uniforms: { uFbm: { value: fbmTex } },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uFbm;
        varying vec2 vUv;
        void main() {
          vec3 topBlue = vec3(0.34, 0.63, 0.81);
          vec3 midBlue = vec3(0.39, 0.67, 0.83);
          vec3 col = mix(midBlue, topBlue, smoothstep(0.25, 0.9, vUv.y));
          vec4 n1 = texture2D(uFbm, gl_FragCoord.xy * 0.025);
          vec4 n2 = texture2D(uFbm, vUv * 8.0);
          col += (n1.a - 0.5) * 0.065 + (n2.r - 0.5) * 0.025;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
  );
  skyPlane.position.set(0, 0, -9.5);
  scene.add(skyPlane);

  /* ---- 2. True 3D Sunlit Cumulus Cloud Banks (Left & Right Clusters) ---- */
  const cloudMat = makeRisoMat('#f4e8d9', '#a6cee0', null, 0.055);
  const cloudsGroup = new THREE.Group();
  scene.add(cloudsGroup);

  const cloudPuffs = [
    // Left sunlit cumulus bank (u=0..0.35, v=0.18..0.58)
    { u: 0.11, v: 0.30, r: 1.85, sx: 1.12, sy: 0.95, z: -5.2 },
    { u: 0.21, v: 0.35, r: 1.45, sx: 1.05, sy: 0.92, z: -5.0 },
    { u: 0.04, v: 0.43, r: 1.55, sx: 1.15, sy: 0.88, z: -4.9 },
    { u: 0.26, v: 0.45, r: 1.25, sx: 1.0, sy: 0.85, z: -4.8 },
    { u: 0.14, v: 0.48, r: 1.4, sx: 1.2, sy: 0.8, z: -4.7 },
    // Right dramatic sunlit cumulus bank cresting high (u=0.49..1.0, v=0.10..0.60)
    { u: 0.91, v: 0.23, r: 1.95, sx: 1.1, sy: 0.98, z: -5.4 },
    { u: 0.79, v: 0.31, r: 1.65, sx: 1.12, sy: 0.92, z: -5.2 },
    { u: 0.67, v: 0.39, r: 1.45, sx: 1.1, sy: 0.88, z: -5.0 },
    { u: 0.56, v: 0.49, r: 1.18, sx: 1.1, sy: 0.8, z: -4.9 },
    { u: 0.95, v: 0.42, r: 1.8, sx: 1.15, sy: 0.95, z: -5.0 },
    { u: 0.84, v: 0.47, r: 1.55, sx: 1.2, sy: 0.85, z: -4.8 },
  ];
  for (const c of cloudPuffs) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(c.r, 22, 18), cloudMat);
    m.position.copy(uvToWorld(c.u, c.v, c.z));
    m.scale.set(c.sx, c.sy, 0.55);
    cloudsGroup.add(m);
  }

  /* ---- 3. True 3D Rolling Mint-Teal Coastal Hills ---- */
  const hillGroup = new THREE.Group();
  scene.add(hillGroup);
  const hillMat = makeRisoMat('#6cc2a6', '#56a88f', null, 0.055);
  for (const [u, v, rx, ry] of [[0.84, 0.87, 4.6, 2.0], [0.55, 0.91, 3.8, 1.75], [0.18, 0.93, 4.0, 1.65]]) {
    const h = new THREE.Mesh(new THREE.SphereGeometry(1.0, 26, 18), hillMat);
    h.position.copy(uvToWorld(u, v, -3.5));
    h.scale.set(rx, ry, 1.6);
    hillGroup.add(h);
  }

  /* ---- 4. Master Scooter + Cat + Puppy 3D Assembly ---- */
  const rideGroup = new THREE.Group();
  scene.add(rideGroup);

  // ---- 4A. True 3D Fluffy Cream Puppy Sitting on Rear Seat (u=0.51..0.94, v=0.40..0.93) ----
  const puppyGroup = new THREE.Group();
  const puppyRoot = uvToWorld(0.71, 0.72, 0.0);
  puppyGroup.position.copy(puppyRoot);
  rideGroup.add(puppyGroup);

  // Plump sculpted 3D sitting torso
  const dogBodyGeo = new THREE.SphereGeometry(1.42, 28, 22);
  const dbp = dogBodyGeo.attributes.position;
  for (let i = 0; i < dbp.count; i++) {
    let x = dbp.getX(i), y = dbp.getY(i), z = dbp.getZ(i);
    const ny = y / 1.42;
    const widen = 1.0 + Math.max(0, -ny) * 0.22;
    x *= 1.06 * widen;
    y *= 1.38;
    z *= 0.88 * widen;
    dbp.setXYZ(i, x, y, z);
  }
  dogBodyGeo.computeVertexNormals();
  const dogBody = addOutlinedMesh(puppyGroup, dogBodyGeo, creamDogMat, inkThick);
  dogBody.position.set(0.0, -0.1, -0.15);

  // Tucked right hind haunch
  const haunch = addOutlinedMesh(puppyGroup, new THREE.SphereGeometry(0.95, 20, 16), creamDogMat, inkThick);
  haunch.position.set(0.75, -0.95, -0.2);
  haunch.scale.set(1.05, 1.15, 0.85);

  // Wagging stubby 3D tail poking out bottom-right (u=0.90, v=0.90)
  const dogTail = addOutlinedMesh(puppyGroup, new THREE.CapsuleGeometry(0.22, 0.55, 8, 12), creamDogMat, inkThin);
  dogTail.position.set(1.78, -1.72, -0.35);
  dogTail.rotation.z = -1.18;

  // Two chunky 3D front legs & paws resting cleanly on the red seat (v=0.91)
  for (const lx of [-0.72, 0.14]) {
    const leg = addOutlinedMesh(puppyGroup, new THREE.CapsuleGeometry(0.36, 0.95, 10, 14), creamDogMat, inkThin);
    leg.position.set(lx, -1.15, 0.58);
    leg.rotation.z = lx < 0 ? -0.05 : 0.04;

    const paw = addOutlinedMesh(puppyGroup, new THREE.SphereGeometry(0.42, 16, 12), creamDogMat, inkThin);
    paw.position.set(lx - 0.12, -1.82, 0.72);
    paw.scale.set(1.25, 0.56, 1.1);

    // Toe divider 3D ink ticks
    for (const tx of [-0.14, 0.08]) {
      puppyGroup.add(makeTubeLine3D([[lx - 0.1 + tx, -1.75, 1.14], [lx - 0.12 + tx, -1.98, 1.14]], 0.022, '#241a15', 6));
    }
  }
  // Back right paw
  const hindPaw = addOutlinedMesh(puppyGroup, new THREE.SphereGeometry(0.42, 16, 12), creamDogMat, inkThin);
  hindPaw.position.set(0.95, -1.82, 0.45);
  hindPaw.scale.set(1.28, 0.54, 1.0);

  // Expressive 3D ink fur contour lines on chest & flank
  puppyGroup.add(makeTubeLine3D([[-0.98, -0.15, 0.95], [-0.88, -0.62, 1.02], [-0.95, -1.15, 0.95]], 0.024, '#241a15', 10));
  puppyGroup.add(makeTubeLine3D([[0.58, -0.68, 0.95], [0.54, -1.25, 0.95]], 0.022, '#241a15', 8));
  puppyGroup.add(makeTubeLine3D([[-0.42, 0.78, 1.08], [-0.28, 0.68, 1.12]], 0.02, '#241a15', 6));

  // Puppy Head Group (rotates/bobs with scooter!)
  const puppyHead = new THREE.Group();
  puppyHead.position.set(-0.02, 2.02, 0.12);
  puppyGroup.add(puppyHead);

  const dogSkullGeo = new THREE.SphereGeometry(1.12, 26, 20);
  const dsp = dogSkullGeo.attributes.position;
  for (let i = 0; i < dsp.count; i++) {
    let x = dsp.getX(i), y = dsp.getY(i), z = dsp.getZ(i);
    // Slight chubby muzzle swelling right & lower cheeks
    x *= 1.12 + (x > 0 ? 0.08 : 0);
    y *= 0.96;
    z *= 0.94;
    dsp.setXYZ(i, x, y, z);
  }
  dogSkullGeo.computeVertexNormals();
  addOutlinedMesh(puppyHead, dogSkullGeo, creamDogMat, inkThick);

  // Left big floppy drooping 3D ear (u=0.52..0.65, v=0.43..0.56)
  const earLGeo = new THREE.CapsuleGeometry(0.46, 0.85, 10, 14);
  const earL = addOutlinedMesh(puppyHead, earLGeo, creamDogMat, inkThick);
  earL.position.set(-1.12, 0.04, 0.35);
  earL.rotation.set(0.1, 0.25, -0.78);
  earL.scale.set(0.95, 1.05, 0.42);

  // Right wind-perked floppy 3D ear (u=0.76..0.85, v=0.41..0.47)
  const earR = addOutlinedMesh(puppyHead, new THREE.CapsuleGeometry(0.32, 0.56, 10, 14), creamDogMat, inkThick);
  earR.position.set(0.88, 0.72, -0.15);
  earR.rotation.set(0.05, -0.18, -1.25);
  earR.scale.set(0.95, 1.0, 0.45);

  // Puppy eyes, glossy button nose & cute inverted-V mouth
  for (const [ex, ey, ez] of [[-0.12, 0.22, 1.02], [0.76, 0.30, 0.86]]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 10), inkBasicMat);
    eye.position.set(ex, ey, ez);
    puppyHead.add(eye);
  }
  const dogNose = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 10), inkBasicMat);
  dogNose.position.set(0.55, 0.08, 1.12);
  dogNose.scale.set(1.22, 0.82, 0.8);
  puppyHead.add(dogNose);

  // Inverted-V puppy mouth (true 3D TubeGeometry!)
  puppyHead.add(makeTubeLine3D([[0.42, -0.34, 1.10], [0.56, -0.18, 1.14], [0.70, -0.36, 1.06]], 0.028, '#241a15', 10));

  // ---- 4B. True 3D Wide-Eyed Cream Cat Steering Handlebars (u=0.16..0.48, v=0.43..0.74) ----
  const catGroup = new THREE.Group();
  catGroup.position.copy(uvToWorld(0.34, 0.57, 0.52));
  rideGroup.add(catGroup);

  // Chubby cream shoulders/body tucked behind red handlebars
  const catTorso = addOutlinedMesh(catGroup, new THREE.SphereGeometry(1.08, 22, 18), creamCatMat, inkThick);
  catTorso.position.set(0.12, -1.05, -0.18);
  catTorso.scale.set(1.05, 1.25, 0.82);

  // Plump rounded 3D cat head
  const catHead = new THREE.Group();
  catHead.position.set(0.0, 0.28, 0.05);
  catGroup.add(catHead);

  const catSkullGeo = new THREE.SphereGeometry(0.92, 26, 20);
  const csp = catSkullGeo.attributes.position;
  for (let i = 0; i < csp.count; i++) {
    let x = csp.getX(i), y = csp.getY(i), z = csp.getZ(i);
    x *= 1.12 + Math.max(0, -y / 0.92) * 0.14;
    y *= 0.86;
    z *= 0.86;
    csp.setXYZ(i, x, y, z);
  }
  catSkullGeo.computeVertexNormals();
  addOutlinedMesh(catHead, catSkullGeo, creamCatMat, inkThick);

  // Two pointed triangular 3D cat ears (peaking at u=0.27 & u=0.42, v=0.44!)
  for (const [ex, rotZ] of [[-0.64, 0.16], [0.64, -0.16]]) {
    const ear = addOutlinedMesh(catHead, new THREE.ConeGeometry(0.36, 0.78, 12), creamCatMat, inkThick);
    ear.position.set(ex, 0.72, -0.04);
    ear.rotation.z = rotZ;
    ear.scale.set(1.05, 1.0, 0.55);
  }

  // Wide alert saucer eyes (white sclera + 3D ink Torus ring + black pupils locked to REF!)
  for (const [ex, ey] of [[-0.48, 0.14], [0.24, 0.14]]) {
    const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.165, 14, 12), whiteMat);
    sclera.position.set(ex, ey, 0.72);
    sclera.scale.set(0.95, 1.08, 0.45);
    catHead.add(sclera);

    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.024, 8, 22), inkBasicMat);
    ring.position.set(ex, ey, 0.79);
    catHead.add(ring);

    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), inkBasicMat);
    pupil.position.set(ex - 0.015, ey + 0.01, 0.82);
    catHead.add(pupil);
  }

  // Cute tiny coral-pink cat nose
  const catNose = new THREE.Mesh(new THREE.SphereGeometry(0.062, 10, 8), pinkNoseMat);
  catNose.position.set(-0.14, 0.02, 0.81);
  catNose.scale.set(1.25, 0.72, 0.6);
  catHead.add(catNose);

  // True 3D ink cat whiskers on both cheeks!
  catHead.add(makeTubeLine3D([[-0.82, -0.14, 0.55], [-1.34, -0.16, 0.52]], 0.024, '#241a15', 6));
  catHead.add(makeTubeLine3D([[-0.82, -0.24, 0.55], [-1.26, -0.34, 0.52]], 0.024, '#241a15', 6));
  catHead.add(makeTubeLine3D([[0.82, -0.14, 0.55], [1.26, -0.18, 0.52]], 0.024, '#241a15', 6));
  catHead.add(makeTubeLine3D([[0.82, -0.26, 0.55], [1.22, -0.34, 0.52]], 0.024, '#241a15', 6));

  // Two adorable 3D cream paws gripping the top of the red handlebar cowl!
  for (const [px, py, rot] of [[-1.38, -0.45, 0.12], [0.22, -0.58, -0.08]]) {
    const paw = addOutlinedMesh(catGroup, new THREE.SphereGeometry(0.36, 16, 12), creamCatMat, inkThin);
    paw.position.set(px, py, 0.72);
    paw.scale.set(1.22, 0.78, 0.9);
    paw.rotation.z = rot;
    for (const tx of [-0.11, 0.11]) {
      catGroup.add(makeTubeLine3D([[px + tx, py - 0.02, 1.04], [px + tx * 1.1, py - 0.22, 1.04]], 0.022, '#241a15', 6));
    }
  }

  // ---- 4C. True 3D Vermilion-Red Retro Scooter (Fairing, Headlight, Handlebars, Seat & Rack!) ----
  const scooterGroup = new THREE.Group();
  rideGroup.add(scooterGroup);

  // Sculpted 3D Front Vermilion Leg-Shield Fairing (u=0.0..0.52, v=0.70..1.0)
  const shieldShape = new THREE.Shape();
  shieldShape.moveTo(-5.2, -5.2);
  shieldShape.lineTo(-5.2, -1.9);
  shieldShape.bezierCurveTo(-4.6, -1.75, -1.5, -2.05, -0.25, -2.55);
  shieldShape.bezierCurveTo(0.28, -2.85, 0.35, -3.75, -0.15, -5.2);
  shieldShape.closePath();

  const shieldGeo = new THREE.ExtrudeGeometry(shieldShape, {
    depth: 1.55,
    bevelEnabled: true,
    bevelThickness: 0.34,
    bevelSize: 0.24,
    bevelSegments: 5,
  });
  const shieldPos = uvToWorld(0.5, 0.5, 1.05);
  const shield = addOutlinedMesh(scooterGroup, shieldGeo, redScooterMat, inkThick);
  shield.position.set(shieldPos.x, shieldPos.y, 0.12);
  shield.scale.setScalar((HERO_Z - 1.15) / HERO_Z);

  // Sculpted 3D center fairing nose crease & trim lines (sits cleanly in front of fairing surface!)
  scooterGroup.add(makeTubeLine3D([
    uvToWorld(0.26, 0.725, 2.02),
    uvToWorld(0.19, 0.85, 2.05),
    uvToWorld(0.11, 1.0, 2.05),
  ], 0.032, '#241a15', 16));
  scooterGroup.add(makeTubeLine3D([
    uvToWorld(0.04, 0.718, 2.00),
    uvToWorld(0.28, 0.738, 2.02),
    uvToWorld(0.46, 0.775, 1.98),
  ], 0.028, '#241a15', 14));
  // Bright sunlit cream highlight stripe along the right curved cheek of the red fairing
  scooterGroup.add(makeTubeLine3D([
    uvToWorld(0.478, 0.785, 2.02),
    uvToWorld(0.488, 0.88, 2.02),
    uvToWorld(0.468, 0.99, 2.00),
  ], 0.055, '#f6e4d2', 12));

  // 3D Chrome-Rimmed Circular Retro Headlight (u=0.0..0.095, v=0.71..0.92, visible cleanly in front!)
  const headLightGroup = new THREE.Group();
  headLightGroup.position.copy(uvToWorld(0.032, 0.825, 1.95));
  headLightGroup.rotation.y = -0.32;
  scooterGroup.add(headLightGroup);

  const bezel = addOutlinedMesh(headLightGroup, new THREE.CylinderGeometry(0.96, 1.02, 0.55, 24), chromeMat, inkThick);
  bezel.rotation.z = Math.PI / 2;
  const lens = addOutlinedMesh(headLightGroup, new THREE.SphereGeometry(0.84, 20, 16), lensMat, inkThin);
  lens.position.set(0.22, 0, 0);
  lens.scale.set(0.32, 0.98, 0.98);
  // Subtle vertical glass reflection ticks on lens
  headLightGroup.add(makeTubeLine3D([[0.48, 0.25, 0.16], [0.48, -0.18, 0.16]], 0.022, '#241a15', 6));
  headLightGroup.add(makeTubeLine3D([[0.48, 0.15, -0.02], [0.48, -0.28, -0.02]], 0.02, '#241a15', 6));

  // 3D Red Handlebar Nacelle (u=0.0..0.50, v=0.61..0.71) + Amber Turn Signals + Chrome Collar + Charcoal Grip!
  const barPos = uvToWorld(0.24, 0.665, 1.35);
  const barBody = addOutlinedMesh(scooterGroup, new THREE.CapsuleGeometry(0.42, 4.2, 10, 18), redScooterMat, inkThick);
  barBody.position.copy(barPos);
  barBody.rotation.z = Math.PI / 2 + 0.035;
  barBody.scale.set(0.95, 1.0, 0.85);

  // Raised speedometer hump between cat's paws
  const speedo = addOutlinedMesh(scooterGroup, new THREE.SphereGeometry(0.55, 18, 12), redDarkMat, inkThin);
  speedo.position.copy(uvToWorld(0.245, 0.625, 1.25));
  speedo.scale.set(1.45, 0.55, 0.85);

  // Small amber turn-signal lenses on left & right of handlebar cowl
  for (const [tu, tv] of [[0.03, 0.675], [0.415, 0.66]]) {
    const sig = addOutlinedMesh(scooterGroup, new THREE.BoxGeometry(0.46, 0.22, 0.22), amberMat, inkTiny);
    sig.position.copy(uvToWorld(tu, tv, 1.65));
  }

  // Metallic collar + ribbed dark-charcoal rubber handlebar grip (u=0.49..0.68, v=0.665) + brake lever
  const collar = addOutlinedMesh(scooterGroup, new THREE.CylinderGeometry(0.27, 0.28, 0.34, 16), chromeMat, inkThin);
  collar.position.copy(uvToWorld(0.485, 0.662, 1.38));
  collar.rotation.z = Math.PI / 2;

  const grip = addOutlinedMesh(scooterGroup, new THREE.CapsuleGeometry(0.25, 1.48, 10, 16), gripMat, inkThick);
  grip.position.copy(uvToWorld(0.585, 0.665, 1.42));
  grip.rotation.z = Math.PI / 2 - 0.03;

  const lever = addOutlinedMesh(scooterGroup, new THREE.CapsuleGeometry(0.085, 1.25, 8, 10), gripMat, inkTiny);
  lever.position.copy(uvToWorld(0.56, 0.695, 1.56));
  lever.rotation.z = Math.PI / 2 - 0.14;

  // Curving left rear-view mirror stem (u=0.0..0.045, v=0.56..0.65)
  scooterGroup.add(makeTubeLine3D([
    uvToWorld(0.04, 0.65, 1.32),
    uvToWorld(0.035, 0.59, 1.30),
    uvToWorld(-0.02, 0.55, 1.28),
  ], 0.085, '#3b3935', 10));

  // 3D Vermilion-Red Rear Seat Cushion under puppy's paws (u=0.49..0.93, v=0.91..1.0)
  const seat = addOutlinedMesh(scooterGroup, new THREE.CapsuleGeometry(0.65, 3.6, 12, 18), redScooterMat, inkThick);
  seat.position.copy(uvToWorld(0.70, 0.96, 0.55));
  seat.rotation.z = Math.PI / 2 - 0.03;
  seat.scale.set(0.9, 1.0, 1.25);

  // Chrome rear luggage rack bars poking out bottom-right (u=0.90..0.98, v=0.92..1.0)
  for (const ry of [0.935, 0.975]) {
    const rackBar = addOutlinedMesh(scooterGroup, new THREE.CylinderGeometry(0.08, 0.08, 1.1, 10), chromeMat, inkTiny);
    rackBar.position.copy(uvToWorld(0.94, ry, 0.35));
    rackBar.rotation.z = Math.PI / 2 - 0.1;
  }

  /* ---- Subtle Full-Screen Risograph Paper Grain Post-Processing ---- */
  const postFrag = /* glsl */ `
    ${GLSL_NOISE}
    uniform sampler2D uColorTex;
    uniform sampler2D uFbm;
    varying vec2 vUv;
    void main() {
      vec3 c = texture2D(uColorTex, vUv).rgb;
      vec4 g = texture2D(uFbm, vUv * vec2(26.0, 26.0));
      c += (g.a - 0.5) * 0.042;
      gl_FragColor = vec4(c, 1.0);
    }
  `;
  const pipeline = new PainterlyPipeline(renderer, scene, camera, postFrag, {
    uFbm: { value: fbmTex },
  });

  /* ---- Playable Scooter Breeze Controls ---- */
  let rev = 0;
  let steer = 0;
  let honks = 0;
  let yaw = 0;
  let pitch = 0;
  let curAspect = window.innerWidth / window.innerHeight;

  const puffs = [];
  function honkAndRev() {
    rev = 1.0;
    honks++;
    audio.chime(587.33, 0.13, 'triangle', 0.06);
    setTimeout(() => audio.chime(698.46, 0.2, 'triangle', 0.06), 110);
    // Spawn cute 3D exhaust puff behind scooter!
    const puff = addOutlinedMesh(scene, new THREE.SphereGeometry(0.24, 12, 10), whiteMat, inkTiny);
    puff.position.copy(uvToWorld(0.95, 0.94, 0.2));
    puff.userData = { life: 1.0 };
    puffs.push(puff);
    setStatus(`Beep-beep! (${honks}) · Steer the 3D scooter with A/D · Drag to orbit 360° around cat & puppy`);
  }

  input.onAction = honkAndRev;
  input.onClick = honkAndRev;
  setStatus('Steer the 3D scooter (A/D or Arrows) · Space or Click to beep-beep & rev · Drag to orbit in true 3D');

  function update(dt, elapsed) {
    sharedTime.value = elapsed;
    rev = Math.max(0, rev - dt * 1.8);

    const drag = input.consumeDrag();
    yaw = THREE.MathUtils.clamp(yaw - drag.dx * 0.005, -1.2, 1.2);
    pitch = THREE.MathUtils.clamp(pitch + drag.dy * 0.004, -0.45, 0.45);

    const ax = input.axis();
    steer = THREE.MathUtils.lerp(steer, ax.x, Math.min(1, dt * 6));

    if (!captureMode) {
      const buzz = Math.sin(elapsed * (24 + rev * 16)) * (0.015 + rev * 0.045);
      rideGroup.position.y = buzz;
      rideGroup.rotation.z = -steer * 0.085;
      rideGroup.rotation.y = steer * 0.1;

      catHead.rotation.y = steer * 0.25 + Math.sin(elapsed * 1.3) * 0.06;
      catHead.rotation.z = -steer * 0.1 + Math.sin(elapsed * 2.1) * 0.03;
      puppyHead.rotation.y = Math.sin(elapsed * 0.9) * 0.08 + steer * 0.14;
      puppyHead.rotation.x = Math.sin(elapsed * 4.2) * 0.03 + rev * 0.06;
      earL.rotation.z = -0.78 + Math.sin(elapsed * 6.5) * 0.06 + rev * 0.12;
      earR.rotation.z = -1.25 - Math.sin(elapsed * 7.2) * 0.08 - rev * 0.15;
      dogTail.rotation.z = -1.18 + Math.sin(elapsed * (9 + rev * 10)) * 0.24;

      cloudsGroup.position.x = Math.sin(elapsed * 0.25) * 0.8 - steer * 0.4;
      hillGroup.position.x = -steer * 0.35;
    }

    for (let i = puffs.length - 1; i >= 0; i--) {
      const p = puffs[i];
      p.userData.life -= dt * 1.4;
      p.position.x += dt * 1.8;
      p.position.y += dt * 0.9;
      p.scale.setScalar(1 + (1 - p.userData.life) * 1.4);
      if (p.userData.life <= 0) {
        scene.remove(p);
        puffs.splice(i, 1);
      }
    }

    const baseZ = captureMode ? HERO_Z : fitHeroCamZ(10.0, 1.0, curAspect, FOV, 1.06);
    const cx = captureMode ? 0 : Math.sin(yaw) * baseZ;
    const cy = captureMode ? 0 : Math.sin(pitch) * baseZ * 0.55;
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
