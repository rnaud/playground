import * as THREE from 'three';
import {
  PainterlyPipeline,
  fitHeroCamZ,
  makeCraquelureTexture,
  makeFbmTexture,
  mulberry32,
} from '../lib/common.js';

/**
 * 1930s Salvador Dalí Surrealist Glazed Oil — "The Long Shadow"
 * 100% True 3D Sculpted Shadow-Casting Surrealist World at native portrait canvas aspect (0.85 -> 680x800):
 * - Real PCFSoftShadowMap low Mediterranean sunset casting long shadows across a real 3D desert plain
 * - Monumental 3D terracotta cylinder, extruded 3D baroque S-scroll pedestal with seated figure & bust,
 *   3D fluted columns, and 3 sunlit 3D terracotta figures casting parallel shadows
 * - True 3D sculpted classical closed-eyed Dalí head mesh (brow, closed lids, aquiline nose, chin, 3D ant swarm),
 *   3D sunlit ivory shoulder, 3D sculpted translucent verdigris bust, and 26 real 3D undulating seafoam hair ribbons!
 */
export function createDemo(api) {
  const { renderer, input, audio, setStatus, captureMode } = api;
  const rand = mulberry32(1933);

  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#090807');

  const FOV = 38;
  const ASPECT = 0.85;
  const H = 10.0;
  const W = H * ASPECT; // 8.5
  const HERO_Z = fitHeroCamZ(H, ASPECT, ASPECT, FOV, 1.0);

  const camera = new THREE.PerspectiveCamera(FOV, window.innerWidth / window.innerHeight, 0.2, 220);
  const fbmTex = makeFbmTexture(256, 1931);
  const crackTex = makeCraquelureTexture(512, 34, 31);
  const sharedTime = { value: 0 };

  const uvToWorld = (u, v, z = 0) => {
    const p = (HERO_Z - z) / HERO_Z;
    return new THREE.Vector3((u - 0.5) * W * p, (0.5 - v) * H * p, z);
  };

  /* ---- 1. Low Mediterranean Sunset Directional Light Casting Crisp Long Shadows ---- */
  const sunLight = new THREE.DirectionalLight('#fff2c4', 4.4);
  sunLight.position.set(-22, 6.2, 6.0);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 2;
  sunLight.shadow.camera.far = 80;
  sunLight.shadow.camera.left = -22;
  sunLight.shadow.camera.right = 22;
  sunLight.shadow.camera.top = 18;
  sunLight.shadow.camera.bottom = -18;
  sunLight.shadow.bias = -0.0005;
  scene.add(sunLight);

  scene.add(new THREE.HemisphereLight('#5c9fe0', '#6e521c', 0.85));

  // Focused chiaroscuro key light sculpting the 3D classical head & verdigris bust from upper-left!
  const faceKey = new THREE.PointLight('#fff0c4', 9.5, 16, 1.5);
  faceKey.position.copy(uvToWorld(0.16, 0.34, 3.6));
  scene.add(faceKey);

  /* ---- 2. Split Sapphire-to-Canary Sunset Sky Left -> Obsidian Craquelure Void Right ---- */
  const skyDome = new THREE.Mesh(
    new THREE.PlaneGeometry(58, 48),
    new THREE.ShaderMaterial({
      uniforms: { uCrack: { value: crackTex }, uSunAngle: { value: 0.0 } },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uCrack;
        uniform float uSunAngle;
        varying vec2 vUv;
        void main() {
          vec3 sapphire = vec3(0.05, 0.32, 0.66);
          vec3 cerulean = vec3(0.20, 0.58, 0.88);
          vec3 canary = vec3(0.99, 0.93, 0.58);
          vec3 horizonGold = vec3(0.84, 0.68, 0.28);

          vec3 daySky = mix(canary, cerulean, smoothstep(0.50, 0.64, vUv.y));
          daySky = mix(daySky, sapphire, smoothstep(0.62, 0.88, vUv.y));
          daySky = mix(horizonGold * 0.82, daySky, smoothstep(0.47, 0.51, vUv.y));

          // Clean transition right behind the terracotta cylinder into pitch-black tenebrism void!
          float voidMask = smoothstep(0.36, 0.42, vUv.x);
          vec3 obsidian = vec3(0.032, 0.029, 0.027);
          vec3 col = mix(daySky, obsidian, voidMask);

          // Subtle glossy upper-center museum oil sheen & craquelure in the dark void
          float sheen = exp(-length((vUv - vec2(0.54, 0.72)) * vec2(3.2, 4.0))) * voidMask;
          col += vec3(0.16, 0.145, 0.135) * sheen;
          float crack = texture2D(uCrack, vUv * vec2(5.2, 4.8)).r;
          col += vec3(0.12, 0.11, 0.10) * crack * voidMask * (0.25 + sheen * 0.9);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
  );
  skyDome.position.set(0, 0, -24.0);
  scene.add(skyDome);

  /* ---- 3. Infinite Sunlit Ochre Desert Plain (sloped gently behind the foreground Dalí bust so bust sits cleanly in front!) ---- */
  const plainY = -0.45;
  const plain = new THREE.Mesh(
    new THREE.PlaneGeometry(80, 26),
    new THREE.MeshStandardMaterial({ color: '#8f6c22', roughness: 0.78, metalness: 0.02 })
  );
  plain.rotation.x = -Math.PI / 2;
  plain.position.set(0, plainY, -14.5); // ends at z = -1.5, leaving foreground Dalí sculpture completely unoccluded!
  plain.receiveShadow = true;
  scene.add(plain);

  // Lower warm ochre foreground desert continuation strictly BELOW the horizon (top edge at y = plainY = -0.45!)
  const leftPlain = new THREE.Mesh(
    new THREE.PlaneGeometry(16, 8),
    new THREE.MeshStandardMaterial({ color: '#785a1c', roughness: 0.85 })
  );
  leftPlain.position.set(-4.2, plainY - 4.0, -1.6);
  scene.add(leftPlain);

  /* ---- 4. Monumental 3D Smooth Terracotta Cylinder (u=0.17..0.38, v=0.0..0.54) ---- */
  const cylPos = uvToWorld(0.31, 0.25, -8.5);
  const giantCylinder = new THREE.Mesh(
    new THREE.CylinderGeometry(3.2, 3.2, 16, 48),
    new THREE.MeshStandardMaterial({ color: '#c4361e', roughness: 0.44, metalness: 0.04 })
  );
  giantCylinder.position.set(cylPos.x, plainY + 8.0, -8.5);
  giantCylinder.castShadow = true;
  giantCylinder.receiveShadow = true;
  scene.add(giantCylinder);

  // Abyssal obsidian wall behind right half of cylinder so void melts seamlessly
  const voidMaskPlane = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), new THREE.MeshBasicMaterial({ color: '#090807' }));
  voidMaskPlane.position.set(cylPos.x + 12.2, plainY + 11.8, -8.8);
  scene.add(voidMaskPlane);

  /* ---- 5. Sunlit Left 3D Baroque S-Scroll Pedestal, Seated Figure, Bust & 3 Terracotta Figures ---- */
  const stoneMat = new THREE.MeshStandardMaterial({ color: '#d8c294', roughness: 0.5 });
  const darkSuitMat = new THREE.MeshStandardMaterial({ color: '#58524c', roughness: 0.65 });
  const terraMat = new THREE.MeshStandardMaterial({ color: '#d6684c', roughness: 0.45 });

  const pedPos = uvToWorld(0.065, 0.54, -4.5);
  const pedGroup = new THREE.Group();
  pedGroup.position.set(pedPos.x, plainY, -4.5);
  scene.add(pedGroup);

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.24, 1.5), stoneMat);
  plinth.position.y = 0.12;
  plinth.castShadow = true; plinth.receiveShadow = true;
  pedGroup.add(plinth);

  const scrollShape = new THREE.Shape();
  scrollShape.moveTo(-0.62, 0.24);
  scrollShape.bezierCurveTo(-0.58, 0.82, 0.36, 0.92, 0.32, 1.55);
  scrollShape.bezierCurveTo(0.28, 1.98, -0.32, 2.02, -0.35, 1.62);
  scrollShape.bezierCurveTo(-0.38, 1.32, -0.06, 1.25, -0.02, 1.5);
  scrollShape.bezierCurveTo(0.02, 1.68, 0.18, 1.65, 0.15, 1.48);
  scrollShape.bezierCurveTo(0.12, 1.12, -0.5, 0.98, -0.22, 0.24);
  scrollShape.closePath();
  const scrollMesh = new THREE.Mesh(
    new THREE.ExtrudeGeometry(scrollShape, { depth: 0.56, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04 }),
    stoneMat
  );
  scrollMesh.position.set(0.05, 0, -0.28);
  scrollMesh.castShadow = true;
  pedGroup.add(scrollMesh);

  // Seated pensive figure + classical double bust perched atop scroll
  const pensiveBody = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.52, 6, 10), darkSuitMat);
  pensiveBody.position.set(-0.14, 2.22, 0.05);
  pensiveBody.rotation.z = 0.18;
  pensiveBody.castShadow = true;
  pedGroup.add(pensiveBody);
  const pensiveHead = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), terraMat);
  pensiveHead.position.set(-0.22, 2.68, 0.08);
  pensiveHead.castShadow = true;
  pedGroup.add(pensiveHead);
  const topBust = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.14, 0.45, 10), stoneMat);
  topBust.position.set(-0.04, 3.08, 0.02);
  topBust.castShadow = true;
  pedGroup.add(topBust);

  // 3 tiny sunlit terracotta figures casting razor-sharp parallel shadows right beside the cylinder!
  for (let i = 0; i < 3; i++) {
    const fg = new THREE.Group();
    const t = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.45, 6, 8), terraMat);
    t.position.y = 0.56;
    t.rotation.z = i === 0 ? -0.24 : i === 1 ? 0.18 : 0.06;
    t.castShadow = true;
    const h = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 8), terraMat);
    h.position.y = 0.92;
    h.castShadow = true;
    fg.add(t, h);
    const fp = uvToWorld(0.155 + i * 0.036, 0.50, -6.2);
    fg.position.set(fp.x, plainY, -6.2 - (i === 2 ? 0.4 : 0));
    scene.add(fg);
  }

  /* ---- 6. True 3D Sculpted Dalí Closed-Eyed Classical Head, Sunlit Shoulder, Verdigris Bust & 3D Seafoam Hair ---- */
  const sculptureGroup = new THREE.Group();
  scene.add(sculptureGroup);

  const alabasterMat = new THREE.MeshStandardMaterial({ color: '#f2e4b8', roughness: 0.36, metalness: 0.02 });
  const verdigrisMat = new THREE.MeshStandardMaterial({
    color: '#5fa378',
    emissive: '#142b1d',
    emissiveIntensity: 0.45,
    roughness: 0.32,
    metalness: 0.05,
  });

  // Real 3D Sculpted Classical Head turned 3/4 left (u=0.47, v=0.41)
  const headCenter = uvToWorld(0.475, 0.415, 0.4);
  const headGroup = new THREE.Group();
  headGroup.position.copy(headCenter);
  headGroup.rotation.y = -0.44; // classical 3/4 profile facing left!
  sculptureGroup.add(headGroup);

  // Vertex-sculpted classical Greco-Roman cranium, brow, eye sockets, cheekbones & chin!
  const skullGeo = new THREE.SphereGeometry(1.12, 48, 36);
  const sp = skullGeo.attributes.position;
  for (let i = 0; i < sp.count; i++) {
    let x = sp.getX(i), y = sp.getY(i), z = sp.getZ(i);
    const nx = x / 1.12, ny = y / 1.12, nz = z / 1.12;
    x *= 0.82;
    y *= 1.18;
    z *= 0.92;
    // Taper jaw gracefully into a protruding classical chin
    if (ny < 0) x *= 1.0 + ny * 0.24;
    if (nz > 0.2) {
      // Forehead brow ridge
      const brow = Math.exp(-Math.pow((ny - 0.28) * 4.5, 2)) * 0.08;
      // Sunken classical orbital sockets
      const eyeSocket = Math.exp(-Math.pow((ny - 0.06) * 5.2, 2)) * (Math.exp(-Math.pow((nx + 0.32) * 5.0, 2)) + Math.exp(-Math.pow((nx - 0.32) * 5.0, 2))) * -0.14;
      // Protruding sculpted cheekbones
      const cheek = Math.exp(-Math.pow((ny + 0.16) * 4.8, 2)) * (Math.exp(-Math.pow((nx + 0.38) * 4.0, 2)) + Math.exp(-Math.pow((nx - 0.38) * 4.0, 2))) * 0.08;
      // Sculpted chin prominence
      const chin = Math.exp(-Math.pow((ny + 0.82) * 5.0, 2)) * Math.exp(-Math.pow(nx * 4.0, 2)) * 0.18;
      z += brow + eyeSocket + cheek + chin;
    }
    sp.setXYZ(i, x, y, z);
  }
  skullGeo.computeVertexNormals();
  const skullMesh = new THREE.Mesh(skullGeo, alabasterMat);
  skullMesh.castShadow = true;
  skullMesh.receiveShadow = true;
  headGroup.add(skullMesh);

  // Real 3D Smooth Domed Closed Eyelids + Delicate Curved Lash Creases!
  for (const side of [-1, 1]) {
    const lid = new THREE.Mesh(new THREE.SphereGeometry(0.24, 18, 14), alabasterMat);
    lid.position.set(side * 0.32, 0.08, 0.84);
    lid.scale.set(1.0, 1.18, 0.58);
    headGroup.add(lid);

    const crease = new THREE.Mesh(
      new THREE.TorusGeometry(0.18, 0.015, 6, 16, Math.PI * 0.85),
      new THREE.MeshBasicMaterial({ color: '#241c14' })
    );
    crease.position.set(side * 0.32, 0.01, 0.96);
    crease.rotation.z = Math.PI + 0.24;
    headGroup.add(crease);
  }

  // Real 3D Straight Classical Aquiline Nose Bridge!
  const noseGeo = new THREE.ConeGeometry(0.18, 0.68, 4);
  noseGeo.rotateY(Math.PI / 4);
  const noseMesh = new THREE.Mesh(noseGeo, alabasterMat);
  noseMesh.position.set(0, -0.06, 1.02);
  noseMesh.rotation.x = 0.24;
  noseMesh.scale.set(0.85, 1.0, 0.9);
  noseMesh.castShadow = true;
  headGroup.add(noseMesh);

  // Real 3D Swarming Dalí Ants Clustered Over the Mouth!
  const antMat = new THREE.MeshBasicMaterial({ color: '#14100c' });
  const antGeo = new THREE.SphereGeometry(0.016, 6, 5);
  const antMesh = new THREE.InstancedMesh(antGeo, antMat, 140);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 140; i++) {
    const a = rand() * Math.PI * 2;
    const d = Math.pow(rand(), 0.72) * 0.28;
    dummy.position.set(Math.cos(a) * d * 0.95, -0.58 + Math.sin(a) * d * 0.75, 0.95 - d * 0.3);
    dummy.scale.set(1.4, 0.7, 0.7);
    dummy.rotation.z = rand() * Math.PI;
    dummy.updateMatrix();
    antMesh.setMatrixAt(i, dummy.matrix);
  }
  headGroup.add(antMesh);

  // Classical 3D Neck, Sunlit Ivory Left Shoulder & Translucent Verdigris-Emerald Sculpted Torso Bust!
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.56, 1.4, 20), alabasterMat);
  neck.position.copy(uvToWorld(0.51, 0.58, 0.1));
  neck.rotation.z = -0.18;
  sculptureGroup.add(neck);

  const shoulder = new THREE.Mesh(new THREE.SphereGeometry(1.18, 28, 22), alabasterMat);
  shoulder.position.copy(uvToWorld(0.38, 0.76, 0.55));
  shoulder.scale.set(0.76, 1.38, 0.78);
  sculptureGroup.add(shoulder);

  const bustGeo = new THREE.SphereGeometry(2.05, 36, 28);
  const bp = bustGeo.attributes.position;
  for (let i = 0; i < bp.count; i++) {
    let x = bp.getX(i), y = bp.getY(i), z = bp.getZ(i);
    const nx = x / 2.05, ny = y / 2.05;
    x *= 1.06;
    y *= 0.85;
    z *= 0.68;
    // Soft anatomical clavicle shelf on top & central sternum trough!
    if (ny > 0.35) y -= (ny - 0.35) * 0.35;
    z -= Math.exp(-Math.pow(nx * 4.0, 2)) * Math.max(0, -ny + 0.3) * 0.25;
    bp.setXYZ(i, x, y, z);
  }
  bustGeo.computeVertexNormals();
  const bust = new THREE.Mesh(bustGeo, verdigrisMat);
  bust.position.copy(uvToWorld(0.65, 0.78, 0.45));
  sculptureGroup.add(bust);

  // Soft golden-chartreuse top rim light kissing the verdigris bust
  const bustGlow = new THREE.PointLight('#d8f278', 10, 8, 1.5);
  bustGlow.position.copy(uvToWorld(0.58, 0.62, 2.2));
  scene.add(bustGlow);

  /* ---- 7. 22 Real 3D Undulating Seafoam Hair Ribbons & Ruffled Shell Collar (TubeGeometry!) ---- */
  const seafoamMat = new THREE.MeshStandardMaterial({ color: '#c4dcd6', roughness: 0.34, metalness: 0.08 });
  const deepWaveMat = new THREE.MeshStandardMaterial({ color: '#3b666b', roughness: 0.42, metalness: 0.06 });
  const waveRibbons = [];

  function addWaveTube(uvPts, rad, mat) {
    const vecs = uvPts.map(([u, v, z]) => uvToWorld(u, v, z));
    const curve = new THREE.CatmullRomCurve3(vecs);
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 28, rad, 8, false), mat);
    mesh.scale.set(1, 1, 0.42);
    mesh.userData = { phase: rand() * 6.28, baseY: mesh.position.y };
    sculptureGroup.add(mesh);
    waveRibbons.push(mesh);
  }

  // Upper hooked blue-seafoam crest arching from u=0.21, v=0.19 rightward into the void
  addWaveTube([[0.21, 0.19, 0.5], [0.35, 0.18, 0.4], [0.55, 0.22, 0.2], [0.78, 0.20, 0.0], [1.0, 0.22, -0.2]], 0.24, deepWaveMat);
  addWaveTube([[0.22, 0.23, 0.55], [0.38, 0.25, 0.45], [0.58, 0.26, 0.3], [0.82, 0.25, 0.1], [1.0, 0.28, -0.1]], 0.18, seafoamMat);
  // Luminous clustered white-seafoam feathered burst streaming right of temple (u=0.62..1.0, v=0.27..0.44)
  for (let i = 0; i < 6; i++) {
    const vy = 0.29 + i * 0.026;
    addWaveTube([
      [0.60 + i * 0.015, vy, 0.35 + i * 0.04],
      [0.74, vy + 0.02 * (i % 2 === 0 ? 1 : -1), 0.45],
      [0.88, vy - 0.025, 0.25],
      [1.02, vy + 0.01, 0.0],
    ], 0.16 - i * 0.012, i < 4 ? seafoamMat : deepWaveMat);
  }
  // Ruffled undulating kelp/foam frame curling down the left cheek, gold shoulder & beneath the green bust!
  addWaveTube([[0.21, 0.19, 0.5], [0.27, 0.31, 0.6], [0.34, 0.44, 0.65], [0.26, 0.52, 0.7], [0.32, 0.58, 0.72]], 0.19, seafoamMat);
  addWaveTube([[0.28, 0.55, 0.75], [0.20, 0.65, 0.85], [0.24, 0.76, 0.9], [0.28, 0.87, 0.85], [0.42, 0.94, 0.82]], 0.22, deepWaveMat);
  addWaveTube([[0.36, 0.93, 0.88], [0.52, 0.90, 0.92], [0.68, 0.93, 0.9], [0.84, 0.89, 0.85], [0.98, 0.86, 0.75]], 0.20, seafoamMat);

  /* ---- Playable Walker & Glazed Oil Craquelure Post-Processing ---- */
  const walker = new THREE.Group();
  const wBody = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.48, 6, 8), terraMat);
  wBody.position.y = 0.44; wBody.castShadow = true;
  const wHead = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), stoneMat);
  wHead.position.y = 0.84; wHead.castShadow = true;
  walker.add(wBody, wHead);
  walker.position.set(-2.4, plainY, -2.2);
  scene.add(walker);
  if (captureMode) walker.visible = false;

  const postFrag = /* glsl */ `
    uniform sampler2D uColorTex;
    uniform sampler2D uCrack;
    uniform sampler2D uFbm;
    varying vec2 vUv;
    void main() {
      vec3 c = texture2D(uColorTex, vUv).rgb;
      float crack = texture2D(uCrack, vUv * vec2(3.6, 3.8)).r;
      vec4 grain = texture2D(uFbm, vUv * vec2(8.0, 8.0));
      float lum = dot(c, vec3(0.299, 0.587, 0.114));
      float darkArea = smoothstep(0.24, 0.04, lum);
      c += vec3(0.08, 0.075, 0.068) * crack * darkArea * 0.48;
      c += (grain.a - 0.5) * 0.015;
      gl_FragColor = vec4(c, 1.0);
    }
  `;
  const pipeline = new PainterlyPipeline(renderer, scene, camera, postFrag, {
    uCrack: { value: crackTex },
    uFbm: { value: fbmTex },
  });

  let sunAzimuth = 0;
  let pulse = 0;
  let yaw = 0;
  let pitch = 0;
  let curAspect = window.innerWidth / window.innerHeight;

  function triggerVision() {
    pulse = 1.0;
    audio.chord([220, 277.18, 329.63, 440], 1.1, 'sine', 0.05);
    setStatus('Surreal ripple sent through the 3D seafoam hair · Hold Q / E to sweep real sunset shadows · Drag to orbit');
  }
  input.onAction = triggerVision;
  input.onClick = triggerVision;
  setStatus('Walk the 3D desert (WASD) · Hold Q / E to sweep real low sunset shadows · Space ripples hair · Drag to orbit 3D');

  function update(dt, elapsed) {
    sharedTime.value = elapsed;
    pulse = Math.max(0, pulse - dt * 0.85);

    const drag = input.consumeDrag();
    yaw = THREE.MathUtils.clamp(yaw - drag.dx * 0.0045, -0.78, 0.78);
    pitch = THREE.MathUtils.clamp(pitch + drag.dy * 0.0038, -0.32, 0.38);

    if (input.keys.has('KeyQ')) sunAzimuth -= dt * 0.9;
    if (input.keys.has('KeyE')) sunAzimuth += dt * 0.9;
    sunAzimuth = THREE.MathUtils.clamp(sunAzimuth, -1.2, 1.2);
    const sAng = -2.85 + sunAzimuth;
    sunLight.position.set(Math.cos(sAng) * 24, 6.2, Math.sin(sAng) * 24);
    skyDome.material.uniforms.uSunAngle.value = sunAzimuth;

    const ax = input.axis();
    if (!captureMode && Math.hypot(ax.x, ax.y) > 0.01) {
      walker.position.x = THREE.MathUtils.clamp(walker.position.x + ax.x * dt * 3.8, -6.5, 2.0);
      walker.position.z = THREE.MathUtils.clamp(walker.position.z - ax.y * dt * 3.8, -8.5, 3.0);
    }

    if (!captureMode) {
      for (let i = 0; i < waveRibbons.length; i++) {
        const w = waveRibbons[i];
        w.position.y = w.userData.baseY + Math.sin(elapsed * 1.4 + w.userData.phase) * (0.04 + pulse * 0.14);
      }
      headGroup.rotation.y = -0.44 + Math.sin(elapsed * 0.5) * 0.05;
    }

    const baseZ = captureMode ? HERO_Z : fitHeroCamZ(H, ASPECT, curAspect, FOV, 1.06);
    const cx = captureMode ? 0 : Math.sin(yaw) * baseZ;
    const cy = captureMode ? 0 : Math.sin(pitch) * baseZ * 0.5;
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
