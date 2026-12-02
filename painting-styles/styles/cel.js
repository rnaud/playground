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
 * 1960s Psychedelic Hand-Drawn Cel & Colored-Pencil Animation — "Carnival Boil"
 * 100% True 3D Sculpted Carnival Pods, Characters, Zigzag Totem, UFOs & Lime Creature
 * with authentic 12fps 3D vertex boil, inverted-hull 3D boiling ink lines & wax-pencil grain!
 * Framed at native 1.42 aspect (852x600, world W=14.2, H=10.0).
 */
export function createDemo(api) {
  const { renderer, input, audio, setStatus, captureMode } = api;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#dfe8f4');

  const FOV = 36;
  const ASPECT = 1.42;
  const H = 10.0;
  const W = H * ASPECT; // 14.2
  const HERO_Z = fitHeroCamZ(H, ASPECT, ASPECT, FOV, 1.0);

  const camera = new THREE.PerspectiveCamera(FOV, window.innerWidth / window.innerHeight, 0.2, 120);
  const fbmTex = makeFbmTexture(256, 1968);
  const sharedTime = { value: 0 };

  const uvToWorld = (u, v, z = 0) => {
    const p = (HERO_Z - z) / HERO_Z;
    return new THREE.Vector3((u - 0.5) * W * p, (0.5 - v) * H * p, z);
  };

  /* ---- 12fps Stepped Colored-Pencil Wax-Tooth Cel Shader ---- */
  function makePencilCelMat(colorHex, shadowHex = null, stripeHex = null, boilAmp = 0.032) {
    return new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(colorHex) },
        uShadow: { value: new THREE.Color(shadowHex || colorHex) },
        uStripe: { value: new THREE.Color(stripeHex || colorHex) },
        uHasStripe: { value: stripeHex ? 1.0 : 0.0 },
        uBoil: { value: captureMode ? 0.0 : boilAmp },
        uTime: sharedTime,
        uFbm: { value: fbmTex },
      },
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform float uBoil;
        varying vec3 vNormal;
        varying vec3 vWorldPos;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          float t = floor(uTime * 12.0) / 12.0;
          vec3 p = position;
          p.x += sin(position.y * 7.3 + t * 19.0) * uBoil;
          p.y += cos(position.x * 6.9 + t * 17.0) * uBoil;
          vec4 wp = modelMatrix * vec4(p, 1.0);
          vWorldPos = wp.xyz;
          vNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform vec3 uShadow;
        uniform vec3 uStripe;
        uniform float uHasStripe;
        uniform sampler2D uFbm;
        varying vec3 vNormal;
        varying vec3 vWorldPos;
        varying vec2 vUv;
        void main() {
          vec3 N = normalize(vNormal);
          vec3 L = normalize(vec3(-0.2, 0.55, 0.85));
          float lit = smoothstep(-0.15, 0.22, dot(N, L));
          vec3 base = uColor;
          if (uHasStripe > 0.5) {
            float band = step(0.5, fract(vUv.y * 5.0));
            base = mix(uColor, uStripe, band);
          }
          vec3 col = mix(uShadow, base, mix(0.65, 1.0, lit));
          // Authentic grainy colored-pencil wax paper tooth!
          vec4 g = texture2D(uFbm, gl_FragCoord.xy * 0.032);
          float tooth = smoothstep(0.18, 0.88, g.r * 0.65 + g.a * 0.35);
          col = mix(vec3(0.95, 0.96, 0.98), col, 0.72 + 0.28 * tooth);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
  }

  const boilInk = makeInkOutlineMat({ color: '#1b1615', thickness: 0.055, wobble: 0.22, boilFps: captureMode ? 0 : 12, timeUniform: sharedTime });
  const boilThin = makeInkOutlineMat({ color: '#1b1615', thickness: 0.035, wobble: 0.2, boilFps: captureMode ? 0 : 12, timeUniform: sharedTime });

  const orangeMat = makePencilCelMat('#ff7208', '#e65800');
  const redLipMat = makePencilCelMat('#f22414', '#cc180c');
  const whitePaperMat = makePencilCelMat('#edf2f8', '#d2dfee');
  const purpleMat = makePencilCelMat('#e6c2f0', '#cfa2dc');
  const mintHairMat = makePencilCelMat('#94f5ea', '#6adbd0');
  const blueBoothMat = makePencilCelMat('#5e8ef2', '#3d69d6');
  const limeMat = makePencilCelMat('#86e012', '#64ba08');
  const orangeFaceMat = makePencilCelMat('#ff7832', '#e05b1c');
  const yellowBlueStripeMat = makePencilCelMat('#f7d818', '#d6b60e', '#2680d4');
  const pinkHatMat = makePencilCelMat('#ee2c82', '#c41862');
  const tanCupMat = makePencilCelMat('#d9b68c', '#b59066');
  const darkInkMat = new THREE.MeshBasicMaterial({ color: '#1b1615' });
  const greenCuffMat = makePencilCelMat('#36693a', '#244a28');

  /* ---- 1. Pale Sky-Blue Paper Animation Backdrop ---- */
  const paperBg = new THREE.Mesh(
    new THREE.PlaneGeometry(36, 26),
    new THREE.ShaderMaterial({
      uniforms: { uFbm: { value: fbmTex } },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uFbm;
        varying vec2 vUv;
        void main() {
          vec4 g = texture2D(uFbm, gl_FragCoord.xy * 0.025);
          vec3 col = vec3(0.84, 0.89, 0.96) + (g.a - 0.5) * 0.055;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
  );
  paperBg.position.set(0, 0, -6.5);
  scene.add(paperBg);

  const bouncers = [];

  /* ---- 2. Giant Sweeping 3D Orange Spiral Smiling Booth (u=0..0.63, v=0..1.0) ---- */
  const orangeBooth = new THREE.Group();
  scene.add(orangeBooth);
  bouncers.push(orangeBooth);

  // Outer sweeping C-spiral arc extruded in true 3D (clean crisp white crescent gap!)
  const arcShape = new THREE.Shape();
  arcShape.absarc(0, 0, 5.75, Math.PI * 0.24, Math.PI * 1.68, false);
  arcShape.absarc(0.32, 0.08, 4.75, Math.PI * 1.62, Math.PI * 0.26, true);
  arcShape.closePath();
  const outerSpiral = addOutlinedMesh(
    orangeBooth,
    new THREE.ExtrudeGeometry(arcShape, { depth: 2.0, bevelEnabled: true, bevelSize: 0.1, bevelThickness: 0.12 }),
    orangeMat,
    null
  );
  outerSpiral.position.copy(uvToWorld(0.36, 0.46, -0.5));
  outerSpiral.position.z = -2.2;

  // Inner orange spiral ribbon framing the white booth interior + crimson lip curve!
  const innerArc = new THREE.Shape();
  innerArc.absarc(0, 0, 3.85, Math.PI * 0.26, Math.PI * 1.46, false);
  innerArc.absarc(0.28, 0.05, 3.12, Math.PI * 1.42, Math.PI * 0.28, true);
  innerArc.closePath();
  const innerSpiral = new THREE.Mesh(
    new THREE.ExtrudeGeometry(innerArc, { depth: 1.6, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08 }),
    orangeMat
  );
  innerSpiral.position.copy(uvToWorld(0.38, 0.48, -0.3));
  innerSpiral.position.z = -1.7;
  orangeBooth.add(innerSpiral);

  // Crimson-red smiling mouth lip framing the inner pod opening (true 3D TubeGeometry!)
  const lipPts = [];
  for (let i = 0; i <= 26; i++) {
    const a = Math.PI * 0.26 + (i / 26) * Math.PI * 1.18;
    const p = uvToWorld(0.39 + Math.cos(a) * 0.24, 0.45 - Math.sin(a) * 0.36, 0.15);
    lipPts.push(p);
  }
  orangeBooth.add(makeTubeLine3D(lipPts, 0.14, '#f22414', 32));

  // Two big 3D black oval eyes atop the giant orange booth (u=0.33, v=0.06 & u=0.52, v=0.04)
  for (const [eu, ev, rot] of [[0.33, 0.06, -0.22], [0.51, 0.04, -0.15]]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.52, 16, 12), darkInkMat);
    eye.position.copy(uvToWorld(eu, ev, 0.2));
    eye.scale.set(1.22, 0.72, 0.45);
    eye.rotation.z = rot;
    orangeBooth.add(eye);
  }

  // Curved 3D White Counter Table with Bright Red Lip (u=0.24..0.69, v=0.61..0.72)
  const counterGroup = new THREE.Group();
  const counterTop = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.0, 0.32, 32), whitePaperMat);
  counterTop.position.copy(uvToWorld(0.45, 0.65, 0.95));
  counterTop.scale.set(1.0, 1.0, 0.32);
  counterGroup.add(counterTop);
  const counterRim = new THREE.Mesh(new THREE.TorusGeometry(3.12, 0.16, 10, 36, Math.PI), redLipMat);
  counterRim.position.copy(uvToWorld(0.45, 0.66, 1.18));
  counterRim.rotation.x = Math.PI * 0.45;
  counterRim.scale.set(1.0, 0.35, 1.0);
  counterGroup.add(counterRim);
  orangeBooth.add(counterGroup);

  /* ---- 3. True 3D Purple Ice-Cream-Haired Character (u=0.22..0.41, v=0.14..0.64) ---- */
  const charA = new THREE.Group();
  charA.position.copy(uvToWorld(0.32, 0.48, 0.45));
  scene.add(charA);
  bouncers.push(charA);

  // Purple torso & muscular arm holding white cup
  const torsoA = addOutlinedMesh(charA, new THREE.CapsuleGeometry(0.92, 1.35, 10, 18), purpleMat, boilInk);
  torsoA.position.set(-0.05, -0.75, 0);
  torsoA.scale.set(1.05, 1.0, 0.72);

  // Head + protruding snout
  const headA = addOutlinedMesh(charA, new THREE.SphereGeometry(0.88, 22, 18), purpleMat, boilInk);
  headA.position.set(0.05, 0.65, 0.05);
  headA.scale.set(1.05, 0.92, 0.85);
  const snoutA = addOutlinedMesh(charA, new THREE.SphereGeometry(0.55, 16, 14), purpleMat, boilThin);
  snoutA.position.set(0.58, 0.52, 0.25);
  snoutA.scale.set(1.25, 0.72, 0.75);

  // Grinning white teeth strip
  const teeth = addOutlinedMesh(charA, new THREE.BoxGeometry(0.62, 0.18, 0.16), whitePaperMat, boilThin);
  teeth.position.set(0.74, 0.42, 0.62);

  // Bright Red Superhero Eye Mask + white eyes!
  const maskA = addOutlinedMesh(charA, new THREE.BoxGeometry(1.18, 0.34, 0.35), redLipMat, boilThin);
  maskA.position.set(0.28, 0.98, 0.58);
  maskA.rotation.z = 0.06;
  for (const ex of [0.06, 0.48]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), whitePaperMat);
    e.position.set(ex, 0.98, 0.78);
    charA.add(e);
    const p = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 8), darkInkMat);
    p.position.set(ex + 0.02, 0.98, 0.86);
    charA.add(p);
  }

  // Towering 3D Mint-Turquoise Soft-Serve Ice-Cream Hair Swirl (Lathe + stacked tiers + curled tip!)
  const swirlGroup = new THREE.Group();
  swirlGroup.position.set(0.02, 1.38, 0.0);
  charA.add(swirlGroup);
  for (const [sy, rad, sx] of [[0.0, 0.86, 1.1], [0.58, 0.68, 1.05], [1.08, 0.48, 0.95]]) {
    const tier = addOutlinedMesh(swirlGroup, new THREE.SphereGeometry(rad, 18, 14), mintHairMat, boilInk);
    tier.position.set(sy * 0.08, sy, 0);
    tier.scale.set(sx, 0.62, 0.88);
  }
  const swirlTip = addOutlinedMesh(swirlGroup, new THREE.ConeGeometry(0.32, 0.78, 14), mintHairMat, boilInk);
  swirlTip.position.set(-0.04, 1.56, 0);
  swirlTip.rotation.z = 0.22;

  // Beaded dark-purple pearl necklace!
  for (let i = 0; i < 11; i++) {
    const a = -0.2 + (i / 10) * (Math.PI + 0.4);
    const bead = addOutlinedMesh(charA, new THREE.SphereGeometry(0.12, 10, 8), makePencilCelMat('#4c3066', '#2e1b40'), boilThin);
    bead.position.set(Math.cos(a) * 0.68 + 0.08, -0.05 - Math.sin(a) * 0.36, 0.68);
  }

  // Green wrist cuff + white mug
  const cuff = addOutlinedMesh(charA, new THREE.CylinderGeometry(0.28, 0.28, 0.42, 14), greenCuffMat, boilThin);
  cuff.position.set(-0.22, -1.32, 0.72);
  cuff.rotation.z = 0.25;
  const mug = addOutlinedMesh(charA, new THREE.CylinderGeometry(0.26, 0.24, 0.56, 14), whitePaperMat, boilThin);
  mug.position.set(0.75, -1.18, 0.82);

  /* ---- 4. True 3D Striped-Shirt Character with Stacked-Cup Pink Hat (u=0.40..0.58, v=0.17..0.64) ---- */
  const charB = new THREE.Group();
  charB.position.copy(uvToWorld(0.495, 0.48, 0.45));
  scene.add(charB);
  bouncers.push(charB);

  const torsoB = addOutlinedMesh(charB, new THREE.CylinderGeometry(0.96, 0.86, 1.75, 20), yellowBlueStripeMat, boilInk);
  torsoB.position.set(0, -0.78, 0);
  torsoB.scale.set(1.05, 1.0, 0.72);

  // Orange rounded face + black hair cap + magenta dome cap
  const headB = addOutlinedMesh(charB, new THREE.SphereGeometry(0.74, 22, 18), orangeFaceMat, boilInk);
  headB.position.set(0, 0.72, 0.08);
  headB.scale.set(1.02, 1.1, 0.88);
  const hairB = addOutlinedMesh(charB, new THREE.SphereGeometry(0.78, 18, 14), darkInkMat, null);
  hairB.position.set(0, 0.84, -0.1);
  const capB = addOutlinedMesh(charB, new THREE.SphereGeometry(0.62, 18, 14), pinkHatMat, boilInk);
  capB.position.set(0, 1.38, 0.02);
  capB.scale.set(1.05, 0.82, 0.9);

  // 3 Stacked Tan Paper Cups balanced on top of pink hat!
  for (let c = 0; c < 3; c++) {
    const cup = addOutlinedMesh(charB, new THREE.CylinderGeometry(0.28 + c * 0.05, 0.22 + c * 0.04, 0.45, 12), tanCupMat, boilThin);
    cup.position.set(c * 0.04, 1.88 + c * 0.36, 0.05);
    cup.rotation.z = -0.06;
  }

  // Eyes, mustache-nose & red drink cup with black straw
  for (const ex of [-0.24, 0.22]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), darkInkMat);
    eye.position.set(ex, 0.92, 0.72);
    charB.add(eye);
  }
  charB.add(makeTubeLine3D([[-0.38, 0.56, 0.75], [-0.15, 0.46, 0.78], [0.0, 0.54, 0.78], [0.15, 0.46, 0.78], [0.38, 0.56, 0.75]], 0.032, '#1b1615', 14));
  const drink = addOutlinedMesh(charB, new THREE.CylinderGeometry(0.22, 0.20, 0.52, 12), redLipMat, boilThin);
  drink.position.set(-0.08, -1.25, 0.85);
  charB.add(makeTubeLine3D([[-0.08, -0.98, 0.85], [0.12, -0.35, 0.88]], 0.026, '#1b1615', 6));

  /* ---- 5. 3D Red-and-Black Zigzag Carnival Pole (u=0.63..0.67, v=0.0..0.52) ---- */
  const poleMat = makePencilCelMat('#ff5208', '#cc3800', '#1c1816');
  const pole = addOutlinedMesh(scene, new THREE.CylinderGeometry(0.32, 0.38, 6.2, 16), poleMat, boilThin);
  pole.position.copy(uvToWorld(0.645, 0.26, -1.4));

  /* ---- 6. 3D Hollow Blue Smiling Pod with 4 Real 3D Cone-Head Riders (u=0.63..0.98, v=0.28..0.72) ---- */
  const blueBooth = new THREE.Group();
  blueBooth.position.copy(uvToWorld(0.81, 0.49, -0.6));
  scene.add(blueBooth);
  bouncers.push(blueBooth);

  const bShape = new THREE.Shape();
  bShape.absarc(0, 0, 2.35, Math.PI * 0.16, Math.PI * 1.84, false);
  bShape.absarc(0.32, 0.0, 1.55, Math.PI * 1.78, Math.PI * 0.22, true);
  bShape.closePath();
  const bShell = addOutlinedMesh(
    blueBooth,
    new THREE.ExtrudeGeometry(bShape, { depth: 1.8, bevelEnabled: true, bevelSize: 0.1, bevelThickness: 0.1 }),
    blueBoothMat,
    null
  );
  bShell.position.z = -1.2;

  // Blue booth eyes & red smiling mouth rim
  for (const [ex, ey] of [[-0.52, 1.75], [0.82, 1.82]]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.34, 14, 10), darkInkMat);
    eye.position.set(ex, ey, 0.72);
    eye.scale.set(1.25, 0.65, 0.45);
    blueBooth.add(eye);
  }
  const bLipPts = [];
  for (let i = 0; i <= 18; i++) {
    const a = Math.PI * 0.22 + (i / 18) * Math.PI * 1.56;
    bLipPts.push(new THREE.Vector3(0.32 + Math.cos(a) * 1.56, Math.sin(a) * 1.38, 0.72));
  }
  blueBooth.add(makeTubeLine3D(bLipPts, 0.095, '#f22414', 24));

  // 4 Real 3D Orange Cone-Head Riders sitting inside the blue booth!
  const shirtCols = ['#ee4a28', '#349946', '#245ce0', '#ee4a28'];
  for (let i = 0; i < 4; i++) {
    const cg = new THREE.Group();
    cg.position.set(-1.15 + i * 0.88, -0.52, 0.1);
    const sc = i === 0 ? 0.66 : i === 2 ? 1.12 : 0.96;
    const cone = addOutlinedMesh(cg, new THREE.ConeGeometry(0.42 * sc, 1.32 * sc, 14), makePencilCelMat('#f29c52', '#d47c34'), boilThin);
    cone.position.y = 0.62 * sc;
    const body = addOutlinedMesh(cg, new THREE.CylinderGeometry(0.36 * sc, 0.48 * sc, 0.34, 12), makePencilCelMat(shirtCols[i]), boilThin);
    body.position.y = -0.05;
    for (const ex of [-0.11 * sc, 0.11 * sc]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 8), darkInkMat);
      eye.position.set(ex, 0.56 * sc, 0.34 * sc);
      cg.add(eye);
    }
    blueBooth.add(cg);
  }

  /* ---- 7. 3D Spinning Carnival Tower & Psychedelic Flying Saucers (u=0.73..1.0, v=0.0..0.28) ---- */
  const ufoGroup = new THREE.Group();
  scene.add(ufoGroup);

  const tower = addOutlinedMesh(ufoGroup, new THREE.CylinderGeometry(0.42, 0.34, 2.2, 14), makePencilCelMat('#ff5412', '#d43a04', '#2686c2'), boilThin);
  tower.position.copy(uvToWorld(0.79, 0.16, -2.2));
  for (const [su, sv, rot] of [[0.92, 0.15, -0.12], [0.95, 0.04, 0.08]]) {
    const ufo = new THREE.Group();
    ufo.position.copy(uvToWorld(su, sv, -1.8));
    ufo.rotation.set(0.35, 0, rot);
    addOutlinedMesh(ufo, new THREE.TorusGeometry(0.92, 0.24, 10, 22), makePencilCelMat('#8452d6', '#5e34ab'), boilThin);
    addOutlinedMesh(ufo, new THREE.SphereGeometry(0.68, 16, 12), redLipMat, boilThin).scale.set(1.2, 0.35, 1.2);
    ufoGroup.add(ufo);
    bouncers.push(ufo);
  }

  /* ---- 8. Foreground 3D Lime-Green Smiling Creature (u=0.67..1.0, v=0.59..1.0) ---- */
  const limeCreature = new THREE.Group();
  limeCreature.position.copy(uvToWorld(0.86, 0.89, 1.25));
  scene.add(limeCreature);
  bouncers.push(limeCreature);

  addOutlinedMesh(limeCreature, new THREE.SphereGeometry(2.55, 28, 22), limeMat, boilInk).scale.set(1.05, 1.12, 0.82);
  const limeEye = new THREE.Mesh(new THREE.SphereGeometry(0.46, 16, 12), darkInkMat);
  limeEye.position.set(0.45, 0.55, 1.98);
  limeEye.scale.set(0.75, 1.65, 0.45);
  limeEye.rotation.z = 0.55;
  limeCreature.add(limeEye);
  const limeMouth = addOutlinedMesh(limeCreature, new THREE.SphereGeometry(1.15, 20, 14), blueBoothMat, null);
  limeMouth.position.set(1.25, -0.68, 1.72);
  const limeLip = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.14, 10, 26), redLipMat);
  limeLip.position.set(1.25, -0.68, 1.95);
  limeCreature.add(limeLip);

  /* ---- Colored-Pencil Paper Grain Post-Processing ---- */
  const postFrag = /* glsl */ `
    ${GLSL_NOISE}
    uniform sampler2D uColorTex;
    uniform sampler2D uFbm;
    varying vec2 vUv;
    void main() {
      vec3 c = texture2D(uColorTex, vUv).rgb;
      vec4 g = texture2D(uFbm, vUv * vec2(32.0, 22.0));
      c += (g.a - 0.5) * 0.045;
      gl_FragColor = vec4(c, 1.0);
    }
  `;
  const pipeline = new PainterlyPipeline(renderer, scene, camera, postFrag, {
    uFbm: { value: fbmTex },
  });

  let bouncePulse = 0;
  let bounces = 0;
  let yaw = 0;
  let pitch = 0;
  let curAspect = window.innerWidth / window.innerHeight;
  const notes = [330, 392, 440, 523.25, 587.33];

  function triggerBounce() {
    bouncePulse = 1.0;
    bounces++;
    const n = notes[bounces % notes.length];
    audio.chord([n, n * 1.25, n * 1.5], 0.45, 'triangle', 0.055);
    setStatus(`12fps 3D Cel Boil! Bounced ${bounces} time${bounces === 1 ? '' : 's'} · Drag to orbit the 3D carnival pods`);
  }

  input.onAction = triggerBounce;
  input.onClick = triggerBounce;
  setStatus('12fps 3D boiling carnival pods · WASD / Drag to orbit in 3D · Space or Click to bounce & ring chimes');

  function update(dt, elapsed) {
    sharedTime.value = elapsed;
    bouncePulse = Math.max(0, bouncePulse - dt * 2.5);

    const drag = input.consumeDrag();
    yaw = THREE.MathUtils.clamp(yaw - drag.dx * 0.0045, -0.65, 0.65);
    pitch = THREE.MathUtils.clamp(pitch + drag.dy * 0.0038, -0.35, 0.35);

    const ax = input.axis();
    if (!captureMode && Math.hypot(ax.x, ax.y) > 0.01) {
      yaw = THREE.MathUtils.clamp(yaw + ax.x * dt * 1.0, -0.65, 0.65);
      pitch = THREE.MathUtils.clamp(pitch + ax.y * dt * 0.8, -0.35, 0.35);
    }

    if (!captureMode) {
      const stepped = Math.floor(elapsed * 12) / 12;
      for (let i = 0; i < bouncers.length; i++) {
        const b = bouncers[i];
        if (!b.userData.baseY) b.userData.baseY = b.position.y;
        b.position.y = b.userData.baseY + Math.sin(stepped * (3.2 + i * 0.5) + i) * 0.08 + Math.sin(bouncePulse * Math.PI) * 0.35;
      }
    }

    const baseZ = captureMode ? HERO_Z : fitHeroCamZ(H, ASPECT, curAspect, FOV, 1.06);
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
