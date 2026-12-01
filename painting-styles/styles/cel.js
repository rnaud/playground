import * as THREE from 'three';
import {
  GLSL_NOISE,
  PainterlyPipeline,
  makeFbmTexture,
  mulberry32,
} from '../lib/common.js';

/**
 * 1960s Psychedelic Hand-Drawn Cel Animation — "Carnival Boil"
 * 12fps stepped animation, boiling hand-inked contours (inverted-hull jitter),
 * colored-pencil / wax-crayon tooth fills on warm animation paper, giant smiling
 * orange-striped & fuzzy-blue open-mouthed carnival booths, goofy characters,
 * zigzag carousel pole, and polka-dotted flying saucers.
 */
export function createDemo(api) {
  const { renderer, input, audio, setStatus, captureMode } = api;
  const rand = mulberry32(1968);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#f2f0ea');

  const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.2, 120);
  camera.position.set(0.4, 3.2, 13.5);

  const fbmTex = makeFbmTexture(256, 1968);
  const steppedTime = { value: 0 };

  /* ---- Hand-Colored Crayon/Pencil Cel Material + Boiling Ink Hull Helper ---- */
  function makeCrayonCelMat({
    color = '#ff7300',
    stripeColor = null,
    stripeFreq = 0.0,
    stripeAxis = 0, // 0=none, 1=Y horizontal stripes, 2=spiral X+Y, 3=polka dots
    fuzziness = 0.16,
  }) {
    return new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: {
        uColor: { value: new THREE.Color(color) },
        uStripeColor: { value: new THREE.Color(stripeColor || color) },
        uStripeFreq: { value: stripeFreq },
        uStripeAxis: { value: stripeAxis },
        uFuzz: { value: fuzziness },
        uStepTime: steppedTime,
        uFbm: { value: fbmTex },
      },
      vertexShader: /* glsl */ `
        varying vec3 vNormal;
        varying vec3 vLocalPos;
        varying vec3 vWorldPos;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vLocalPos = position;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        ${GLSL_NOISE}
        uniform vec3 uColor;
        uniform vec3 uStripeColor;
        uniform float uStripeFreq;
        uniform int uStripeAxis;
        uniform float uFuzz;
        uniform float uStepTime;
        uniform sampler2D uFbm;
        varying vec3 vNormal;
        varying vec3 vLocalPos;
        varying vec3 vWorldPos;
        varying vec2 vUv;

        void main() {
          vec3 N = normalize(vNormal);
          vec3 L = normalize(vec3(0.3, 0.7, 0.9));

          // Colored-pencil / pastel tooth grain that gently boils at 10fps!
          vec2 paperUv = gl_FragCoord.xy * 0.012 + vec2(uStepTime * 0.037, uStepTime * 0.023);
          float tooth = texture2D(uFbm, paperUv * 2.2).r;
          float fine = texture2D(uFbm, paperUv * 7.0).a;

          vec3 col = uColor;
          if (uStripeAxis == 1) {
            float s = sin(vLocalPos.y * uStripeFreq + (tooth - 0.5) * 0.45);
            col = mix(uColor, uStripeColor, smoothstep(-0.08, 0.08, s));
          } else if (uStripeAxis == 2) {
            float s = sin((vLocalPos.x * 0.7 + vLocalPos.y * 0.85) * uStripeFreq + (tooth - 0.5) * 0.6);
            col = mix(uColor, uStripeColor, smoothstep(-0.1, 0.1, s));
          } else if (uStripeAxis == 3) {
            vec2 g = fract(vUv * vec2(uStripeFreq, uStripeFreq * 0.5)) - 0.5;
            float dotM = smoothstep(0.28, 0.22, length(g));
            col = mix(uColor, uStripeColor, dotM);
          }

          // Flat pop-art 2-step cel shade + grainy colored-pencil paper show-through
          float ndl = dot(N, L) * 0.5 + 0.5;
          float cel = mix(0.84, 1.04, smoothstep(0.35, 0.42, ndl + (tooth - 0.5) * 0.18));
          col *= cel;

          // Wax-crayon / colored-pencil tooth lets warm white paper peek through!
          vec3 paper = vec3(0.95, 0.94, 0.91);
          float grainSkip = smoothstep(0.55, 0.98, tooth * 0.65 + fine * 0.35) * uFuzz;
          col = mix(col, paper, grainSkip);

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
  }

  function makeBoilOutlineMat(thickness = 0.055, color = '#1c1614') {
    return new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: {
        uThickness: { value: thickness },
        uColor: { value: new THREE.Color(color) },
        uStepTime: steppedTime,
      },
      vertexShader: /* glsl */ `
        ${GLSL_NOISE}
        uniform float uThickness;
        uniform float uStepTime;
        void main() {
          // Hand-drawn 10fps line boil!
          float boil = (vnoise(position.xy * 4.5 + vec2(uStepTime * 11.3, uStepTime * 7.1)) - 0.5) * 0.045;
          vec3 displaced = position + normal * (uThickness + boil);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        void main() {
          gl_FragColor = vec4(uColor, 1.0);
        }
      `,
    });
  }

  function addInkedMesh(parent, geo, mat, outlineThickness = 0.055) {
    const g = new THREE.Group();
    const mesh = new THREE.Mesh(geo, mat);
    g.add(mesh);
    if (outlineThickness > 0) {
      const outline = new THREE.Mesh(geo, makeBoilOutlineMat(outlineThickness));
      g.add(outline);
    }
    parent.add(g);
    return g;
  }

  /* ---- Bright Pastel-Washed Animation Paper Sky & Ground ---- */
  const paperFloor = new THREE.Mesh(
    new THREE.CircleGeometry(30, 32),
    makeCrayonCelMat({ color: '#eef1f7', fuzziness: 0.22 })
  );
  paperFloor.rotation.x = -Math.PI / 2;
  paperFloor.position.y = -0.05;
  scene.add(paperFloor);

  const clickables = [];

  /* ---- 1. Giant Orange-and-White Striped Open-Mouthed Carnival Pod (Hero Left) ---- */
  const orangePod = new THREE.Group();
  orangePod.position.set(-2.3, 2.55, 0.5);
  scene.add(orangePod);

  // Giant C-shaped curved open mouth shell
  const orangeShellGeo = new THREE.TorusGeometry(3.05, 1.15, 16, 36, Math.PI * 1.48);
  const orangeStripeMat = makeCrayonCelMat({
    color: '#ff8008',
    stripeColor: '#f6f6f4',
    stripeFreq: 2.0,
    stripeAxis: 2,
    fuzziness: 0.22,
  });
  const shellMesh = addInkedMesh(orangePod, orangeShellGeo, orangeStripeMat, 0.065);
  shellMesh.rotation.z = Math.PI * 0.34;
  shellMesh.scale.set(1.06, 1.0, 0.72);
  clickables.push({ obj: shellMesh.children[0], group: orangePod, name: 'Orange Spiral Booth', pitch: 392 });

  // Vivid scarlet-red lip trim around the open mouth
  const redTrimMat = makeCrayonCelMat({ color: '#ff2314', fuzziness: 0.14 });
  const redLip = addInkedMesh(
    orangePod,
    new THREE.TorusGeometry(2.35, 0.22, 10, 30, Math.PI * 1.44),
    redTrimMat,
    0.04
  );
  redLip.rotation.z = Math.PI * 0.35;
  redLip.position.z = 0.58;

  // Curved white-and-red counter table inside the giant mouth!
  const counterMat = makeCrayonCelMat({ color: '#f7f5f2', fuzziness: 0.12 });
  const counter = addInkedMesh(orangePod, new THREE.CylinderGeometry(2.45, 2.35, 0.26, 20), counterMat, 0.04);
  counter.scale.set(1.05, 1.0, 0.65);
  counter.position.set(0.55, -0.78, 0.85);
  const counterRim = addInkedMesh(orangePod, new THREE.TorusGeometry(2.38, 0.13, 8, 28, Math.PI), redTrimMat, 0.03);
  counterRim.rotation.x = Math.PI / 2;
  counterRim.position.set(0.55, -0.82, 0.85);

  // Two goofy black oval eyes perched on top of the orange mouth!
  const blackInkMat = makeCrayonCelMat({ color: '#1b1614', fuzziness: 0.05 });
  for (const ex of [-0.5, 1.4]) {
    const eye = addInkedMesh(orangePod, new THREE.SphereGeometry(0.45, 12, 10), blackInkMat, 0);
    eye.scale.set(1.2, 0.75, 0.6);
    eye.position.set(ex, 3.05, 0.45);
  }

  /* ---- Goofy Pop-Art Characters Sitting Inside the Orange Booth ---- */
  // Character A: Lavender-pink guy with swirling mint ice-cream hair & red domino mask!
  const charA = new THREE.Group();
  charA.position.set(-0.55, -0.62, 0.45);
  orangePod.add(charA);

  const lavMat = makeCrayonCelMat({ color: '#e8b6f5', fuzziness: 0.16 });
  const mintMat = makeCrayonCelMat({ color: '#8ef8eb', fuzziness: 0.18 });
  const maskMat = makeCrayonCelMat({ color: '#ff2b1a', fuzziness: 0.1 });
  const cuffMat = makeCrayonCelMat({ color: '#2b6b28', fuzziness: 0.16 });
  const beadMat = makeCrayonCelMat({ color: '#6b428c', fuzziness: 0.12 });

  const bodyA = addInkedMesh(charA, new THREE.CylinderGeometry(0.58, 0.72, 1.15, 12), lavMat, 0.045);
  bodyA.position.y = 0.55;
  const headA = addInkedMesh(charA, new THREE.SphereGeometry(0.54, 14, 12), lavMat, 0.045);
  headA.scale.set(1.05, 1.0, 0.85);
  headA.position.y = 1.48;
  // Red domino mask + goofy wide cartoon grimace teeth on lavender character!
  const maskA = addInkedMesh(charA, new THREE.BoxGeometry(0.92, 0.28, 0.48), maskMat, 0.03);
  maskA.position.set(0.08, 1.62, 0.28);
  function makeCartoonFacePlane(drawFn, w, h) {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    drawFn(c.getContext('2d'));
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })
    );
  }
  const faceA = makeCartoonFacePlane((ctx) => {
    // Goofy eyes peeking through domino mask
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#181412';
    ctx.lineWidth = 7;
    ctx.beginPath(); ctx.ellipse(92, 92, 22, 16, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(166, 92, 22, 16, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#181412';
    ctx.beginPath(); ctx.arc(98, 92, 7, 0, Math.PI * 2); ctx.arc(172, 92, 7, 0, Math.PI * 2); ctx.fill();
    // Wide toothy cartoon side-mouth grin!
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(96, 178); ctx.lineTo(222, 164); ctx.lineTo(212, 198); ctx.lineTo(100, 198);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    for (let x = 122; x <= 202; x += 20) {
      ctx.beginPath(); ctx.moveTo(x, 166); ctx.lineTo(x, 196); ctx.stroke();
    }
  }, 0.96, 0.96);
  faceA.position.set(0.1, 1.54, 0.56);
  charA.add(faceA);
  // Swirling mint soft-serve ice cream hairdo!
  for (let tier = 0; tier < 3; tier++) {
    const swirl = addInkedMesh(charA, new THREE.SphereGeometry(0.52 - tier * 0.12, 12, 10), mintMat, 0.04);
    swirl.scale.set(1.15, 0.72, 0.9);
    swirl.position.set(Math.sin(tier * 1.1) * 0.08, 1.98 + tier * 0.36, 0);
  }
  const swirlTip = addInkedMesh(charA, new THREE.ConeGeometry(0.24, 0.58, 10), mintMat, 0.035);
  swirlTip.position.set(0.05, 3.05, 0);
  swirlTip.rotation.z = -0.25;
  // Purple necklace & green cuff holding cup
  for (let b = 0; b < 7; b++) {
    const a = -0.7 + b * 0.23;
    const bead = addInkedMesh(charA, new THREE.SphereGeometry(0.11, 8, 8), beadMat, 0.02);
    bead.position.set(Math.sin(a) * 0.55, 1.05 - Math.cos(a) * 0.12, 0.46);
  }
  const cuff = addInkedMesh(charA, new THREE.CylinderGeometry(0.24, 0.24, 0.38, 10), cuffMat, 0.03);
  cuff.position.set(0.18, 0.38, 0.58);

  // Character B: Striped yellow-and-blue sweater character with magenta dome + stacked cup hat!
  const charB = new THREE.Group();
  charB.position.set(1.25, -0.62, 0.48);
  orangePod.add(charB);

  const sweaterMat = makeCrayonCelMat({
    color: '#ffe01b',
    stripeColor: '#3374f0',
    stripeFreq: 13.0,
    stripeAxis: 1,
    fuzziness: 0.14,
  });
  const orangeFaceMat = makeCrayonCelMat({ color: '#ff8a24', fuzziness: 0.16 });
  const pinkCapMat = makeCrayonCelMat({ color: '#ff2b88', fuzziness: 0.14 });
  const beigeHatMat = makeCrayonCelMat({ color: '#e6c5a3', fuzziness: 0.16 });

  const bodyB = addInkedMesh(charB, new THREE.CylinderGeometry(0.52, 0.72, 1.25, 12), sweaterMat, 0.045);
  bodyB.position.y = 0.62;
  const headB = addInkedMesh(charB, new THREE.SphereGeometry(0.48, 14, 12), orangeFaceMat, 0.045);
  headB.scale.set(0.95, 1.12, 0.85);
  headB.position.y = 1.65;
  const faceB = makeCartoonFacePlane((ctx) => {
    ctx.fillStyle = '#181412';
    ctx.beginPath(); ctx.arc(92, 102, 11, 0, Math.PI * 2); ctx.arc(164, 102, 11, 0, Math.PI * 2); ctx.fill();
    // Goofy wide wavy nose-mustache & cheerful open mouth!
    ctx.strokeStyle = '#181412';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(68, 142); ctx.quadraticCurveTo(96, 166, 128, 144); ctx.quadraticCurveTo(160, 166, 188, 142);
    ctx.stroke();
    ctx.fillStyle = '#ff3222';
    ctx.beginPath(); ctx.ellipse(128, 190, 22, 14, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }, 0.88, 0.88);
  faceB.position.set(0.0, 1.66, 0.46);
  charB.add(faceB);
  // Magenta beanie + stacked tower cups on top
  const capB = addInkedMesh(charB, new THREE.SphereGeometry(0.44, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), pinkCapMat, 0.035);
  capB.position.y = 1.98;
  for (let c = 0; c < 3; c++) {
    const cup = addInkedMesh(charB, new THREE.CylinderGeometry(0.22 + c * 0.04, 0.16 + c * 0.03, 0.28, 8), beigeHatMat, 0.03);
    cup.position.y = 2.48 + c * 0.24;
  }
  // Drink glass with straw
  const drink = addInkedMesh(charB, new THREE.CylinderGeometry(0.16, 0.14, 0.36, 10), redTrimMat, 0.025);
  drink.position.set(0, 0.22, 0.56);

  /* ---- 2. Fuzzy Periwinkle-Blue Open-Mouthed Booth with 4 Cone-Headed Creatures (Mid Right) ---- */
  const bluePod = new THREE.Group();
  bluePod.position.set(4.5, 2.35, -1.6);
  scene.add(bluePod);

  const fuzzyBlueMat = makeCrayonCelMat({ color: '#6184f5', fuzziness: 0.34 });
  const blueShell = addInkedMesh(bluePod, new THREE.TorusGeometry(2.05, 0.78, 14, 30, Math.PI * 1.45), fuzzyBlueMat, 0.055);
  blueShell.rotation.z = Math.PI * 0.3;
  blueShell.scale.set(1.08, 0.96, 0.72);
  clickables.push({ obj: blueShell.children[0], group: bluePod, name: 'Blue Cone-Head Booth', pitch: 523.25 });

  const blueLip = addInkedMesh(bluePod, new THREE.TorusGeometry(1.56, 0.14, 8, 24, Math.PI * 1.4), redTrimMat, 0.03);
  blueLip.rotation.z = Math.PI * 0.3;
  blueLip.position.z = 0.42;

  for (const bx of [-0.65, 0.65]) {
    const bEye = addInkedMesh(bluePod, new THREE.SphereGeometry(0.32, 10, 8), makeCrayonCelMat({ color: '#1b268c', fuzziness: 0.1 }), 0);
    bEye.scale.set(1.3, 0.75, 0.6);
    bEye.position.set(bx, 2.15, 0.35);
  }

  // 4 little cone-headed smiling creatures seated inside the blue mouth!
  const coneShirtColors = ['#ff8524', '#31ad4a', '#1c42e0', '#ff301a'];
  const coneSkinMat = makeCrayonCelMat({ color: '#e6a86a', fuzziness: 0.18 });
  const coneCreatures = [];
  for (let i = 0; i < 4; i++) {
    const cg = new THREE.Group();
    const shirt = addInkedMesh(cg, new THREE.CylinderGeometry(0.24, 0.34, 0.42, 8), makeCrayonCelMat({ color: coneShirtColors[i], fuzziness: 0.18 }), 0.03);
    shirt.position.y = 0.18;
    const coneHead = addInkedMesh(cg, new THREE.ConeGeometry(0.3, 0.85, 10), coneSkinMat, 0.035);
    coneHead.position.y = 0.78;
    const coneFace = makeCartoonFacePlane((ctx) => {
      ctx.fillStyle = '#181412';
      ctx.beginPath(); ctx.arc(100, 120, 10, 0, Math.PI * 2); ctx.arc(156, 120, 10, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#181412'; ctx.lineWidth = 8; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(128, 165, 24, 0.15, Math.PI - 0.15); ctx.stroke();
    }, 0.44, 0.44);
    coneFace.position.set(0, 0.72, 0.25);
    cg.add(coneFace);
    cg.position.set(-1.05 + i * 0.72, -0.58, 0.3);
    cg.scale.setScalar(i === 0 ? 0.75 : 1.0);
    bluePod.add(cg);
    coneCreatures.push(cg);
  }

  /* ---- 3. Chartreuse-Lime Foreground Creature Pod (Lower Right) ---- */
  const limePod = new THREE.Group();
  limePod.position.set(5.55, 0.35, 3.2);
  scene.add(limePod);
  const limeMat = makeCrayonCelMat({ color: '#8ee000', fuzziness: 0.22 });
  const limeBody = addInkedMesh(limePod, new THREE.SphereGeometry(1.95, 16, 14), limeMat, 0.06);
  limeBody.scale.set(1.1, 0.95, 0.85);
  clickables.push({ obj: limeBody.children[0], group: limePod, name: 'Lime Carnival Dome', pitch: 330 });
  const limeEye = addInkedMesh(limePod, new THREE.SphereGeometry(0.42, 10, 8), blackInkMat, 0);
  limeEye.scale.set(0.65, 1.4, 0.55);
  limeEye.rotation.z = 0.45;
  limeEye.position.set(0.45, 0.35, 1.52);

  /* ---- 4. Background Carnival Skyline: Zigzag Pole, Hanging Carousel & Polka-Dot UFOs ---- */
  const poleMat = makeCrayonCelMat({
    color: '#1b1626',
    stripeColor: '#ff5200',
    stripeFreq: 5.5,
    stripeAxis: 2,
    fuzziness: 0.14,
  });
  const zigzagPole = addInkedMesh(scene, new THREE.CylinderGeometry(0.46, 0.56, 9.5, 10), poleMat, 0.05);
  zigzagPole.position.set(1.5, 4.75, -4.6);

  // Hanging Striped Carousel Lantern Tower
  const carousel = new THREE.Group();
  carousel.position.set(4.6, 5.2, -5.2);
  scene.add(carousel);
  const carStripeMat = makeCrayonCelMat({
    color: '#ff4212',
    stripeColor: '#2ea8a8',
    stripeFreq: 7.5,
    stripeAxis: 1,
    fuzziness: 0.18,
  });
  addInkedMesh(carousel, new THREE.CylinderGeometry(0.95, 0.72, 1.7, 12), carStripeMat, 0.045);
  const carRoof = addInkedMesh(carousel, new THREE.ConeGeometry(1.45, 0.55, 12), makeCrayonCelMat({ color: '#4c7ef0', fuzziness: 0.2 }), 0.045);
  carRoof.position.y = 1.1;

  // Polka-dotted Floating Carnival UFO Saucers!
  const ufos = [];
  const ufoMat = makeCrayonCelMat({
    color: '#ff2b1a',
    stripeColor: '#f0f0f8',
    stripeFreq: 6.0,
    stripeAxis: 3,
    fuzziness: 0.18,
  });
  const ufoPositions = [
    [6.6, 5.7, -4.0, 1.25],
    [7.2, 6.7, -5.5, 1.0],
    [-5.8, 6.1, -4.8, 1.05],
  ];
  for (let i = 0; i < ufoPositions.length; i++) {
    const [ux, uy, uz, us] = ufoPositions[i];
    const ug = new THREE.Group();
    ug.position.set(ux, uy, uz);
    const saucer = addInkedMesh(ug, new THREE.SphereGeometry(us, 14, 10), ufoMat, 0.045);
    saucer.scale.set(1.35, 0.32, 1.0);
    const dome = addInkedMesh(ug, new THREE.SphereGeometry(us * 0.55, 10, 8), makeCrayonCelMat({ color: '#7848e8', fuzziness: 0.2 }), 0.035);
    dome.position.y = 0.25;
    scene.add(ug);
    ug.userData = { baseY: uy, phase: i * 1.9, spinBoost: 0 };
    ufos.push(ug);
    clickables.push({ obj: saucer.children[0], group: ug, name: 'Polka-Dot UFO', pitch: 659.25 + i * 80 });
  }

  /* ---- Playable Bouncing Cone-Headed Carnival Hopper ---- */
  const player = new THREE.Group();
  const pShirt = addInkedMesh(player, new THREE.CylinderGeometry(0.32, 0.44, 0.65, 10), makeCrayonCelMat({
    color: '#ffe01b',
    stripeColor: '#ff2a78',
    stripeFreq: 14.0,
    stripeAxis: 1,
    fuzziness: 0.14,
  }), 0.04);
  pShirt.position.y = 0.35;
  const pHead = addInkedMesh(player, new THREE.ConeGeometry(0.4, 1.05, 12), makeCrayonCelMat({ color: '#ff962e', fuzziness: 0.16 }), 0.04);
  pHead.position.y = 1.12;
  const pEyeL = addInkedMesh(player, new THREE.SphereGeometry(0.08, 8, 6), blackInkMat, 0);
  pEyeL.position.set(-0.12, 1.02, 0.26);
  const pEyeR = addInkedMesh(player, new THREE.SphereGeometry(0.08, 8, 6), blackInkMat, 0);
  pEyeR.position.set(0.12, 1.02, 0.26);
  player.position.set(1.2, 0, 4.6);
  scene.add(player);
  if (captureMode) player.visible = false;

  let py = 0;
  let pvy = 0;
  let carnivalScore = 0;
  let orbitYaw = 0;

  function triggerBoing(pitch = 440, label = '') {
    carnivalScore++;
    audio.chord([pitch, pitch * 1.25, pitch * 1.5], 0.35, 'square', 0.032);
    if (label) {
      setStatus(`Rang ${label}! Carnival chimes: ${carnivalScore}`);
    }
  }

  input.onAction = () => {
    if (py <= 0.05) {
      pvy = 8.4;
      audio.chime(440, 0.22, 'triangle', 0.06);
    }
  };

  const raycaster = new THREE.Raycaster();
  input.onClick = (ndc) => {
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(clickables.map((c) => c.obj));
    if (hits.length > 0) {
      const found = clickables.find((c) => c.obj === hits[0].object);
      if (found) {
        found.group.userData.bounce = 1.0;
        triggerBoing(found.pitch, found.name);
      }
    } else {
      input.onAction();
    }
  };

  setStatus('Hop around (WASD + Space) & Click any carnival pod or UFO to ring 12fps chimes!');

  /* ---- Full-Screen Vintage Projector Film & Paper-Tooth Cel Post-Processing ---- */
  const postFrag = /* glsl */ `
    ${GLSL_NOISE}
    uniform sampler2D uColorTex;
    uniform sampler2D uFbm;
    uniform vec2 uResolution;
    uniform float uStepTime;
    varying vec2 vUv;

    void main() {
      // Subtle 12fps film-gate micro-jitter!
      vec2 jitter = vec2(hash21(vec2(uStepTime, 1.0)) - 0.5, hash21(vec2(uStepTime, 2.0)) - 0.5) * 0.0014;
      vec2 uv = vUv + jitter;
      vec3 c = texture2D(uColorTex, uv).rgb;

      // Crisp screen-space ink edge reinforcement via color Sobel
      vec2 px = 1.6 / uResolution;
      vec3 cL = texture2D(uColorTex, uv - vec2(px.x, 0.0)).rgb;
      vec3 cR = texture2D(uColorTex, uv + vec2(px.x, 0.0)).rgb;
      vec3 cD = texture2D(uColorTex, uv - vec2(0.0, px.y)).rgb;
      vec3 cU = texture2D(uColorTex, uv + vec2(0.0, px.y)).rgb;
      float edge = length(cR - cL) + length(cU - cD);
      float ink = smoothstep(0.45, 0.85, edge);
      c = mix(c, vec3(0.11, 0.08, 0.08), ink * 0.52);

      // Toothy animation paper grain + subtle 1960s 16mm projector vignette & warm glow
      vec4 paper = texture2D(uFbm, uv * vec2(8.5, 6.0) + vec2(uStepTime * 0.05, 0.0));
      c *= (0.95 + paper.r * 0.09);
      // High-pop pastel saturation boost
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      c = mix(vec3(l), c, 1.15);

      float vig = smoothstep(1.22, 0.42, length((vUv - 0.5) * vec2(1.08, 1.05)));
      c *= mix(0.84, 1.0, vig);

      gl_FragColor = vec4(c, 1.0);
    }
  `;

  const pipeline = new PainterlyPipeline(renderer, scene, camera, postFrag, {
    uFbm: { value: fbmTex },
    uStepTime: steppedTime,
  });

  function update(dt, elapsed) {
    // 10-12fps stepped animation clock for authentic cel animation cadence!
    const tStep = Math.floor(elapsed * 10.0) / 10.0;
    steppedTime.value = tStep;

    const drag = input.consumeDrag();
    orbitYaw = THREE.MathUtils.clamp(orbitYaw - drag.dx * 0.004, -0.55, 0.55);

    // Move bouncy hopper
    const ax = input.axis();
    player.position.x = THREE.MathUtils.clamp(player.position.x + ax.x * dt * 5.6, -6.5, 6.5);
    player.position.z = THREE.MathUtils.clamp(player.position.z - ax.y * dt * 5.6, -2.5, 7.2);
    if (Math.hypot(ax.x, ax.y) > 0.05) {
      player.rotation.y = Math.atan2(ax.x, -ax.y);
      if (py <= 0.02) pvy = 3.2; // joyful little auto-hop while walking!
    }
    pvy -= 21.0 * dt;
    py += pvy * dt;
    if (py < 0) {
      py = 0;
      pvy = 0;
    }
    // Quantize displayed bounce slightly for stepped cel charm
    player.position.y = Math.round(py * 12) / 12;
    const squash = py > 0.1 ? 1.12 : 1.0;
    player.scale.set(1 / Math.sqrt(squash), squash, 1 / Math.sqrt(squash));

    // Stepped 10fps playful animation of carnival characters, booths, carousel & UFOs!
    charA.rotation.z = Math.sin(tStep * 3.2) * 0.07;
    charB.rotation.z = Math.sin(tStep * 3.8 + 1.0) * 0.08;
    charB.position.y = -0.62 + Math.abs(Math.sin(tStep * 4.5)) * 0.08;

    coneCreatures.forEach((cg, idx) => {
      cg.position.y = -0.58 + Math.abs(Math.sin(tStep * 4.2 + idx * 0.8)) * 0.16;
      cg.rotation.z = Math.sin(tStep * 3.5 + idx) * 0.1;
    });

    carousel.rotation.y = tStep * 0.85;
    for (const u of ufos) {
      u.rotation.y = tStep * 1.4;
      u.position.y = u.userData.baseY + Math.sin(tStep * 2.2 + u.userData.phase) * 0.28;
    }

    // Squash-and-stretch bounce feedback on clicked pods
    for (const c of clickables) {
      if (c.group.userData.bounce > 0) {
        c.group.userData.bounce = Math.max(0, c.group.userData.bounce - dt * 2.8);
        const b = Math.sin(c.group.userData.bounce * Math.PI * 2) * 0.12 * c.group.userData.bounce;
        c.group.scale.set(1 + b, 1 - b, 1 + b);
      } else {
        c.group.scale.set(1, 1, 1);
      }
    }

    const tx = captureMode ? 0.85 : 0.85 + Math.sin(orbitYaw) * 6.5 + player.position.x * 0.2;
    const tz = captureMode ? 12.6 : 12.8 + (Math.cos(orbitYaw) - 1) * 3.0;
    camera.position.lerp(new THREE.Vector3(tx, 3.05, tz), captureMode ? 1 : Math.min(1, dt * 6));
    camera.lookAt(0.75, 2.75, -0.5);
  }

  return {
    update,
    render(t) {
      pipeline.render(t);
    },
    resize(w, h, dpr) {
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      pipeline.resize(w, h, dpr);
    },
  };
}
