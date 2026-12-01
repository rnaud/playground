import * as THREE from 'three';
import {
  PainterlyPipeline,
  makeCraquelureTexture,
  makeFbmTexture,
} from '../lib/common.js';

/**
 * Modernist Color-Field & Fine Ink — "Chromatic Monoliths"
 * Interlocking vermilion beams, luminous cadmium-yellow wedges with soft airbrushed
 * edge bleed & razor-thin hairline ink symbols (blinking watching eye, figure-8 bow,
 * architectural doodle), glowing pale-lemon dome, and Prussian-teal / charcoal blocks.
 */
export function createDemo(api) {
  const { renderer, input, audio, setStatus, captureMode } = api;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#201f1d');

  // Slight telephoto perspective compresses space like a sculptural modernist relief!
  const camera = new THREE.PerspectiveCamera(26, window.innerWidth / window.innerHeight, 0.5, 120);
  camera.position.set(0, 0.2, 24.5);

  const fbmTex = makeFbmTexture(256, 303);
  const crackTex = makeCraquelureTexture(512, 34, 71);
  const sharedTime = { value: 0 };

  /* ---- Procedural High-Res Hairline Ink Textures ---- */
  // 1. Watching Almond Eye (placed inside the right vermilion lintel)
  const eyeCanvas = document.createElement('canvas');
  eyeCanvas.width = 512;
  eyeCanvas.height = 256;
  const eyeCtx = eyeCanvas.getContext('2d');
  const eyeTex = new THREE.CanvasTexture(eyeCanvas);
  eyeTex.colorSpace = THREE.SRGBColorSpace;

  function redrawEye(lookX, lookY, blink) {
    const w = eyeCanvas.width;
    const h = eyeCanvas.height;
    eyeCtx.clearRect(0, 0, w, h);
    const cx = w * 0.5;
    const cy = h * 0.5;
    const rx = 165;
    const ry = Math.max(4, 58 * (1 - blink));

    // Soft rose-pink sclera glaze inside almond eye
    eyeCtx.save();
    eyeCtx.beginPath();
    eyeCtx.moveTo(cx - rx, cy);
    eyeCtx.quadraticCurveTo(cx, cy - ry * 1.45, cx + rx, cy);
    eyeCtx.quadraticCurveTo(cx, cy + ry * 1.45, cx - rx, cy);
    eyeCtx.closePath();
    eyeCtx.fillStyle = '#d98f88';
    eyeCtx.fill();
    eyeCtx.clip();

    // Smoky umber iris & hairline pupil
    const ix = cx + lookX * 42;
    const iy = cy + lookY * 18;
    eyeCtx.beginPath();
    eyeCtx.arc(ix, iy, 50, 0, Math.PI * 2);
    eyeCtx.fillStyle = '#995c54';
    eyeCtx.fill();
    eyeCtx.lineWidth = 3.2;
    eyeCtx.strokeStyle = '#181412';
    eyeCtx.stroke();

    eyeCtx.beginPath();
    eyeCtx.arc(ix, iy, 12, 0, Math.PI * 2);
    eyeCtx.strokeStyle = '#181412';
    eyeCtx.lineWidth = 2.6;
    eyeCtx.stroke();
    eyeCtx.restore();

    // Crisp hairline ink contour
    eyeCtx.beginPath();
    eyeCtx.moveTo(cx - rx, cy);
    eyeCtx.quadraticCurveTo(cx, cy - ry * 1.45, cx + rx, cy);
    eyeCtx.quadraticCurveTo(cx, cy + ry * 1.45, cx - rx, cy);
    eyeCtx.closePath();
    eyeCtx.lineWidth = 4.0;
    eyeCtx.strokeStyle = '#141110';
    eyeCtx.stroke();

    eyeTex.needsUpdate = true;
  }
  redrawEye(0, 0, 0);

  // 2. Delicate Hairline Figure-8 Bow (base of central yellow wedge)
  function makeBowTexture() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 256;
    const ctx = c.getContext('2d');
    ctx.strokeStyle = '#141210';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(28, 175);
    ctx.bezierCurveTo(110, 82, 215, 118, 256, 134);
    ctx.bezierCurveTo(300, 150, 415, 188, 486, 118);
    ctx.bezierCurveTo(470, 56, 330, 80, 256, 134);
    ctx.bezierCurveTo(180, 186, 60, 224, 28, 175);
    ctx.stroke();
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  // 3. Hairline Architectural / Face Contour Sketch (base of left yellow wedge)
  function makeLeftSketchTexture() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d');
    ctx.strokeStyle = '#161311';
    ctx.lineWidth = 3.0;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // Outer dome arc
    ctx.beginPath();
    ctx.arc(256, 360, 210, Math.PI * 1.05, Math.PI * 1.95);
    ctx.stroke();
    // Little mustache / bird glyph at top center
    ctx.beginPath();
    ctx.moveTo(212, 226);
    ctx.quadraticCurveTo(234, 206, 256, 222);
    ctx.quadraticCurveTo(278, 206, 300, 226);
    ctx.quadraticCurveTo(274, 240, 256, 228);
    ctx.quadraticCurveTo(238, 240, 212, 226);
    ctx.stroke();
    // Stepped architectural portal / nose-and-lips line
    ctx.beginPath();
    ctx.moveTo(78, 366);
    ctx.quadraticCurveTo(118, 334, 152, 364);
    ctx.lineTo(192, 358);
    ctx.lineTo(192, 268);
    ctx.quadraticCurveTo(218, 248, 244, 266);
    ctx.quadraticCurveTo(256, 274, 268, 266);
    ctx.quadraticCurveTo(294, 248, 316, 268);
    ctx.lineTo(316, 358);
    ctx.quadraticCurveTo(356, 386, 386, 354);
    ctx.quadraticCurveTo(418, 326, 444, 362);
    ctx.stroke();
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  /* ---- Color-Field Glazed Shader with Soft Airbrushed Edge Bleed & Linen Texture ---- */
  function makeColorFieldMat({
    color,
    edgeColor,
    shadowColor = '#171615',
    edgeBleed = 0.28,
    crackStrength = 0.08,
    glow = 0.0,
    inkTex = null,
    inkUvScale = [1, 1],
    inkUvOffset = [0, 0],
  }) {
    return new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(color) },
        uEdgeColor: { value: new THREE.Color(edgeColor || color) },
        uShadowColor: { value: new THREE.Color(shadowColor) },
        uEdgeBleed: { value: edgeBleed },
        uCrackStrength: { value: crackStrength },
        uGlow: { value: glow },
        uPulse: { value: 0.0 },
        uFbm: { value: fbmTex },
        uCrack: { value: crackTex },
        uInkTex: { value: inkTex },
        uHasInk: { value: inkTex ? 1.0 : 0.0 },
        uInkScale: { value: new THREE.Vector2(...inkUvScale) },
        uInkOffset: { value: new THREE.Vector2(...inkUvOffset) },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vNormal;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform vec3 uEdgeColor;
        uniform vec3 uShadowColor;
        uniform float uEdgeBleed;
        uniform float uCrackStrength;
        uniform float uGlow;
        uniform float uPulse;
        uniform sampler2D uFbm;
        uniform sampler2D uCrack;
        uniform sampler2D uInkTex;
        uniform float uHasInk;
        uniform vec2 uInkScale;
        uniform vec2 uInkOffset;
        varying vec2 vUv;
        varying vec3 vNormal;
        varying vec3 vWorldPos;

        void main() {
          vec3 N = normalize(vNormal);
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 L = normalize(vec3(0.35, 0.55, 0.85));

          vec4 n1 = texture2D(uFbm, vWorldPos.xy * 0.22);
          vec4 n2 = texture2D(uFbm, vWorldPos.xy * 0.95);
          float crack = texture2D(uCrack, vWorldPos.xy * 0.35).r;

          // Broad soft brushstroke / airbrushed glaze modulation
          float brush = (n1.r - 0.5) * 0.14 + (n2.g - 0.5) * 0.06;
          vec3 col = uColor * (1.0 + brush);

          // Soft chromatic edge-bleed near UV borders (iconic red-into-yellow bleed!)
          float borderDist = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
          float bleedMask = smoothstep(0.22, 0.0, borderDist + (n1.g - 0.5) * 0.05) * uEdgeBleed;
          col = mix(col, uEdgeColor, bleedMask);

          // Gentle sculptural shading on side faces (keeps front faces painterly flat!)
          float ndl = dot(N, L) * 0.5 + 0.5;
          col = mix(uShadowColor, col, smoothstep(0.18, 0.78, ndl));

          // Subtle craquelure & tactile acrylic tooth (especially visible on cadmium yellow)
          col = mix(col, col * 0.88, crack * uCrackStrength);

          // Subtle gallery sheen on curved/angled edges
          vec3 H = normalize(L + V);
          float spec = pow(max(dot(N, H), 0.0), 34.0);
          col += vec3(1.0, 0.96, 0.9) * spec * 0.08;

          // Radiance pulse when monoliths align
          col *= (1.0 + uGlow + uPulse * 0.25);

          // Crisp hairline ink drawing overlay on front face
          if (uHasInk > 0.5 && N.z > 0.5) {
            vec2 iuv = vUv * uInkScale + uInkOffset;
            if (iuv.x >= 0.0 && iuv.x <= 1.0 && iuv.y >= 0.0 && iuv.y <= 1.0) {
              vec4 ink = texture2D(uInkTex, iuv);
              col = mix(col, ink.rgb, ink.a);
            }
          }

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
  }

  /* ---- Helper to extrude crisp beveled geometric-organic modernist slabs ---- */
  function makeExtrudedSlab(shape, depth, mat) {
    const geom = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: true,
      bevelThickness: 0.09,
      bevelSize: 0.07,
      bevelSegments: 3,
      curveSegments: 24,
    });
    // Normalize UVs to [0..1] over bounding box so edge-bleed and ink drawings map cleanly!
    geom.computeBoundingBox();
    const bb = geom.boundingBox;
    const sizeX = Math.max(0.001, bb.max.x - bb.min.x);
    const sizeY = Math.max(0.001, bb.max.y - bb.min.y);
    const pos = geom.attributes.position;
    const uv = geom.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, (pos.getX(i) - bb.min.x) / sizeX, (pos.getY(i) - bb.min.y) / sizeY);
    }
    uv.needsUpdate = true;
    const mesh = new THREE.Mesh(geom, mat);
    return mesh;
  }

  const world = new THREE.Group();
  scene.add(world);

  // Deep charcoal-obsidian backing void with subtle dusty smoky plum diagonal haze
  const backdrop = new THREE.Mesh(
    new THREE.PlaneGeometry(34, 22),
    new THREE.ShaderMaterial({
      uniforms: { uFbm: { value: fbmTex }, uAlign: { value: 0.0 } },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uFbm;
        uniform float uAlign;
        varying vec2 vUv;
        void main() {
          vec4 n = texture2D(uFbm, vUv * 2.5);
          vec3 charcoal = vec3(0.135, 0.13, 0.12);
          vec3 smokySlate = vec3(0.37, 0.38, 0.42);
          // Smoky diagonal light wash on the upper-right behind the lemon dome
          float diag = smoothstep(0.45, 0.72, vUv.x) * smoothstep(0.32, 0.78, vUv.y);
          vec3 col = mix(charcoal, smokySlate, diag * 0.85 * (0.8 + 0.2 * n.r));
          col += vec3(0.14, 0.11, 0.04) * uAlign * diag;
          col *= (0.94 + 0.12 * n.g);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
  );
  backdrop.position.set(0, 0, -4.5);
  world.add(backdrop);

  /* ---- 1. Top & Bottom Vermilion-Orange Framing Beams ---- */
  const vermilionMat = makeColorFieldMat({
    color: '#ff4916',
    edgeColor: '#d9220a',
    shadowColor: '#8c1708',
    edgeBleed: 0.34,
    crackStrength: 0.04,
  });

  const topBeam = new THREE.Mesh(new THREE.BoxGeometry(26, 1.65, 1.6), vermilionMat);
  topBeam.position.set(0, 5.75, 0.4);
  world.add(topBeam);

  const bottomBeam = new THREE.Mesh(new THREE.BoxGeometry(26, 1.55, 1.8), makeColorFieldMat({
    color: '#f73b14',
    edgeColor: '#b81a08',
    shadowColor: '#7a1208',
    edgeBleed: 0.38,
  }));
  bottomBeam.position.set(0, -5.65, 0.5);
  world.add(bottomBeam);

  /* ---- 2. Left Sweeping Vermilion Arch + Tapered Saffron-Gold Monolith (with Hairline Doodle) ---- */
  const leftArchShape = new THREE.Shape();
  leftArchShape.moveTo(-10.5, 3.6);
  leftArchShape.lineTo(-3.9, 3.35);
  leftArchShape.quadraticCurveTo(-2.8, 0.4, -2.9, -3.5);
  leftArchShape.lineTo(-4.1, -3.5);
  leftArchShape.quadraticCurveTo(-4.2, 0.2, -5.1, 2.2);
  leftArchShape.lineTo(-10.5, 2.25);
  leftArchShape.closePath();
  const leftArch = makeExtrudedSlab(leftArchShape, 1.1, vermilionMat);
  leftArch.position.set(0, 0, -0.35);
  world.add(leftArch);

  // Left tapered golden-yellow wedge with hairline architectural/face doodle
  const leftYellowShape = new THREE.Shape();
  leftYellowShape.moveTo(-5.65, -3.35);
  leftYellowShape.quadraticCurveTo(-4.2, -3.55, -2.95, -3.3);
  leftYellowShape.quadraticCurveTo(-3.25, 0.5, -5.25, 2.75);
  leftYellowShape.lineTo(-5.7, 2.65);
  leftYellowShape.closePath();

  const leftYellowMat = makeColorFieldMat({
    color: '#ffc11a',
    edgeColor: '#ff4912',
    shadowColor: '#b3660a',
    edgeBleed: 0.36,
    crackStrength: 0.2,
    inkTex: makeLeftSketchTexture(),
    inkUvScale: [1.15, 2.6],
    inkUvOffset: [-0.08, -0.02],
  });
  const leftYellow = makeExtrudedSlab(leftYellowShape, 1.15, leftYellowMat);
  leftYellow.position.set(0, 0, 0.15);
  world.add(leftYellow);

  /* ---- 3. Right Sweeping Diagonal Vermilion Lintel (with Blinking Watching Eye!) ---- */
  const rightBeamShape = new THREE.Shape();
  rightBeamShape.moveTo(-2.1, 1.65);
  rightBeamShape.lineTo(-1.5, 3.45);
  rightBeamShape.lineTo(10.5, 4.9);
  rightBeamShape.lineTo(10.5, 3.05);
  rightBeamShape.lineTo(0.2, 1.6);
  rightBeamShape.closePath();

  const rightBeam = makeExtrudedSlab(rightBeamShape, 1.2, makeColorFieldMat({
    color: '#ff4414',
    edgeColor: '#c91c0a',
    shadowColor: '#691208',
    edgeBleed: 0.36,
  }));
  rightBeam.position.set(0, 0, 0.1);
  world.add(rightBeam);

  // Eye plaque embedded seamlessly on the front of the red lintel
  const eyePlaque = new THREE.Mesh(
    new THREE.PlaneGeometry(1.85, 0.92),
    new THREE.MeshBasicMaterial({ map: eyeTex, transparent: true, depthWrite: false })
  );
  eyePlaque.position.set(-0.58, 1.98, 1.42);
  world.add(eyePlaque);

  /* ---- 4. Center Trapezoidal Saffron-Gold Monolith (with Hairline Figure-8 Bow) ---- */
  const midYellowShape = new THREE.Shape();
  midYellowShape.moveTo(-2.55, -1.78);
  midYellowShape.quadraticCurveTo(-1.1, -1.55, 0.3, -1.68);
  midYellowShape.lineTo(0.55, 1.82);
  midYellowShape.lineTo(-1.95, 1.72);
  midYellowShape.closePath();

  const midYellowMat = makeColorFieldMat({
    color: '#ffbc18',
    edgeColor: '#ff3f10',
    shadowColor: '#a85a08',
    edgeBleed: 0.34,
    crackStrength: 0.22,
    inkTex: makeBowTexture(),
    inkUvScale: [1.02, 4.2],
    inkUvOffset: [-0.01, -0.02],
  });
  const midYellow = makeExtrudedSlab(midYellowShape, 1.25, midYellowMat);
  midYellow.position.set(0, 0, 0.18);
  world.add(midYellow);

  /* ---- 5. Glowing Pale-Lemon Parabolic Dome ---- */
  const domeShape = new THREE.Shape();
  domeShape.moveTo(0.45, 0.05);
  domeShape.quadraticCurveTo(1.25, 1.75, 2.35, 2.05);
  domeShape.quadraticCurveTo(3.45, 1.45, 4.15, 0.08);
  domeShape.closePath();

  const domeMat = makeColorFieldMat({
    color: '#fff199',
    edgeColor: '#69999c',
    shadowColor: '#9c8f4f',
    edgeBleed: 0.44,
    crackStrength: 0.05,
    glow: 0.12,
  });
  const lemonDome = makeExtrudedSlab(domeShape, 0.95, domeMat);
  lemonDome.position.set(0, 0, -0.55);
  world.add(lemonDome);

  /* ---- 6. Prussian-Teal, Emerald & Charcoal Architectural Monolith Blocks ---- */
  const tealMat = makeColorFieldMat({
    color: '#347c9c',
    edgeColor: '#1d4459',
    shadowColor: '#142a36',
    edgeBleed: 0.38,
  });
  const darkTealMat = makeColorFieldMat({
    color: '#186966',
    edgeColor: '#0e3636',
    shadowColor: '#0a2122',
    edgeBleed: 0.36,
  });
  const charcoalMat = makeColorFieldMat({
    color: '#242322',
    edgeColor: '#121212',
    shadowColor: '#0d0d0d',
    edgeBleed: 0.3,
  });

  // Far-left blue window & lower-left teal monolith
  const farLeftBlue = new THREE.Mesh(new THREE.BoxGeometry(3.2, 4.8, 0.9), tealMat);
  farLeftBlue.position.set(-7.6, -0.1, -0.9);
  world.add(farLeftBlue);

  const lowLeftTeal = new THREE.Mesh(new THREE.BoxGeometry(3.75, 2.25, 1.25), tealMat);
  lowLeftTeal.position.set(-4.15, -4.55, 0.2);
  world.add(lowLeftTeal);

  // Center-low obsidian pillar beneath the center yellow wedge
  const centerDark = new THREE.Mesh(new THREE.BoxGeometry(3.3, 3.6, 1.0), charcoalMat);
  centerDark.position.set(-1.15, -3.5, -0.35);
  world.add(centerDark);

  // Right twin monoliths beneath the glowing lemon dome (Prussian blue left, Charcoal right)
  const rightBluePillar = new THREE.Mesh(new THREE.BoxGeometry(2.15, 5.2, 1.15), tealMat);
  rightBluePillar.position.set(1.55, -2.55, -0.1);
  world.add(rightBluePillar);

  const rightCharcoalPillar = new THREE.Mesh(new THREE.BoxGeometry(3.15, 5.4, 1.1), charcoalMat);
  rightCharcoalPillar.position.set(4.15, -2.6, -0.15);
  world.add(rightCharcoalPillar);

  const lowerEmeraldBar = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.95, 1.3), darkTealMat);
  lowerEmeraldBar.position.set(1.2, -5.0, 0.35);
  world.add(lowerEmeraldBar);

  const farRightGlass = new THREE.Mesh(new THREE.BoxGeometry(3.2, 5.5, 0.95), makeColorFieldMat({
    color: '#4f8580',
    edgeColor: '#254242',
    shadowColor: '#162929',
    edgeBleed: 0.45,
  }));
  farRightGlass.position.set(7.4, -2.1, -0.4);
  world.add(farRightGlass);

  /* ---- Interactive Shiftable Monolith Puzzle Mechanics ---- */
  // Clicking any of the 3 key chromatic blocks shifts them smoothly along Z & Y!
  const shiftables = [
    { mesh: leftYellow, mat: leftYellowMat, home: leftYellow.position.clone(), states: [0, 0.65, -0.45], idx: 0, targetIdx: 0, name: 'Left Saffron Wedge' },
    { mesh: midYellow, mat: midYellowMat, home: midYellow.position.clone(), states: [0, 0.8, -0.35], idx: 0, targetIdx: 0, name: 'Central Saffron Wedge' },
    { mesh: lemonDome, mat: domeMat, home: lemonDome.position.clone(), states: [0, 0.95, 0.45], idx: 0, targetIdx: 1, name: 'Lemon Parabolic Dome' },
    { mesh: rightBluePillar, mat: tealMat, home: rightBluePillar.position.clone(), states: [0, 0.55, -0.5], idx: 0, targetIdx: 0, name: 'Prussian Pillar' },
  ];

  // Player-controlled Luminous Ink Ring / Ocular Glider that navigates the composition
  const glider = new THREE.Group();
  const ringMat = new THREE.MeshBasicMaterial({ color: '#181512' });
  const ringCoreMat = new THREE.MeshBasicMaterial({ color: '#fff3a8' });
  const outerRing = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.04, 12, 32), ringMat);
  const innerDot = new THREE.Mesh(new THREE.CircleGeometry(0.16, 20), ringCoreMat);
  glider.add(outerRing, innerDot);
  glider.position.set(-0.6, -0.2, 2.35);
  scene.add(glider);

  // Subtle resonance nodes to glide over
  let resonanceCount = 0;
  let aligned = false;
  const targets = [
    { pos: new THREE.Vector3(-4.3, -1.6, 2.35), active: false },
    { pos: new THREE.Vector3(-0.9, -0.2, 2.35), active: false },
    { pos: new THREE.Vector3(2.3, 0.95, 2.35), active: false },
  ];
  const targetRings = targets.map((t) => {
    const m = new THREE.Mesh(
      new THREE.RingGeometry(0.24, 0.3, 24),
      new THREE.MeshBasicMaterial({ color: '#161311', side: THREE.DoubleSide, transparent: true, opacity: 0.6 })
    );
    m.position.copy(t.pos);
    scene.add(m);
    return m;
  });

  if (captureMode) {
    glider.visible = false;
    targetRings.forEach((r) => (r.visible = false));
  }

  const raycaster = new THREE.Raycaster();
  let orbitYaw = 0;
  let orbitPitch = 0;
  let flatSnap = false;
  let blinkTimer = 3.0;
  let blinkAmount = 0;

  function triggerShift(s) {
    s.idx = (s.idx + 1) % s.states.length;
    audio.chime(260 + s.idx * 110 + shiftables.indexOf(s) * 45, 0.45, 'triangle', 0.06);
    setStatus(`Shifted ${s.name} · Resonance ${resonanceCount}/3`);
  }

  input.onClick = (ndc) => {
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(shiftables.map((s) => s.mesh));
    if (hits.length > 0) {
      const hitObj = hits[0].object;
      const found = shiftables.find((s) => s.mesh === hitObj);
      if (found) triggerShift(found);
    } else {
      // Clicking open canvas triggers a soft eye blink and shifts the lemon dome
      blinkAmount = 1.0;
      triggerShift(shiftables[2]);
    }
  };

  input.onAction = () => {
    flatSnap = !flatSnap;
    if (flatSnap) {
      orbitYaw = 0;
      orbitPitch = 0;
      audio.chord([330, 440, 554.37], 0.6, 'sine', 0.05);
      setStatus('Aligned to flat modernist canvas plane · Drag to explore 3D relief');
    } else {
      orbitYaw = 0.24;
      orbitPitch = -0.08;
      audio.chime(392, 0.35, 'triangle', 0.05);
      setStatus('3D sculptural relief perspective · Press Space to snap flat');
    }
  };

  setStatus('Glide through the 3 ink rings or click monoliths to shift · Space aligns flat');

  /* ---- Full-Screen Modernist Acrylic/Oil Gallery Glaze Post-Processing ---- */
  const postFrag = /* glsl */ `
    uniform sampler2D uColorTex;
    uniform sampler2D uFbm;
    uniform vec2 uResolution;
    uniform float uTime;
    varying vec2 vUv;

    void main() {
      vec3 c = texture2D(uColorTex, vUv).rgb;
      vec4 n = texture2D(uFbm, vUv * vec2(8.0, 6.0));

      // Subtle organic matte-satin pigment tooth (no moire grid!)
      c += (n.r - 0.5) * 0.02 + (n.a - 0.5) * 0.018;

      // Subtle top-right satin gallery varnish highlight (just like the reference painting!)
      float sheen = exp(-length((vUv - vec2(0.81, 0.88)) * vec2(4.2, 2.2)));
      c += vec3(0.18, 0.16, 0.14) * sheen;

      // Rich modernist color saturation & subtle gallery edge vignette
      float lum = dot(c, vec3(0.299, 0.587, 0.114));
      c = mix(vec3(lum), c, 1.08);
      float vig = smoothstep(1.18, 0.35, length((vUv - 0.5) * vec2(1.1, 1.05)));
      c *= mix(0.86, 1.0, vig);

      gl_FragColor = vec4(c, 1.0);
    }
  `;

  const pipeline = new PainterlyPipeline(renderer, scene, camera, postFrag, {
    uFbm: { value: fbmTex },
  });

  function update(dt, elapsed) {
    sharedTime.value = elapsed;

    const drag = input.consumeDrag();
    if (Math.abs(drag.dx) > 0.1 || Math.abs(drag.dy) > 0.1) {
      flatSnap = false;
      orbitYaw = THREE.MathUtils.clamp(orbitYaw - drag.dx * 0.0045, -0.58, 0.58);
      orbitPitch = THREE.MathUtils.clamp(orbitPitch + drag.dy * 0.004, -0.35, 0.35);
    }

    // Move ocular glider
    const ax = input.axis();
    glider.position.x = THREE.MathUtils.clamp(glider.position.x + ax.x * dt * 6.2, -7.2, 6.5);
    glider.position.y = THREE.MathUtils.clamp(glider.position.y + ax.y * dt * 6.2, -4.4, 4.4);
    outerRing.rotation.z = elapsed * 0.8;

    // Check ink ring resonances
    targets.forEach((t, i) => {
      const dist = glider.position.distanceTo(t.pos);
      if (!t.active && dist < 0.72) {
        t.active = true;
        resonanceCount++;
        targetRings[i].material.color.set('#fff199');
        targetRings[i].material.opacity = 0.95;
        audio.chord([392, 493.88, 587.33 + i * 75], 0.7, 'sine', 0.055);
        if (resonanceCount === 3) {
          aligned = true;
          setStatus('Harmonic Composition Unlocked! All monoliths resonate · Click or drag to sculpt');
        } else {
          setStatus(`Chromatic Resonance ${resonanceCount}/3 · Click monoliths to shift depth`);
        }
      }
      targetRings[i].scale.setScalar(t.active ? 1.18 + Math.sin(elapsed * 3 + i) * 0.06 : 1.0);
    });

    // Smoothly animate shifted monolith positions & harmonic glow
    const pulse = aligned ? 0.5 + 0.5 * Math.sin(elapsed * 2.4) : 0.0;
    backdrop.material.uniforms.uAlign.value = THREE.MathUtils.lerp(backdrop.material.uniforms.uAlign.value, aligned ? 1 : 0, dt * 3);
    domeMat.uniforms.uPulse.value = pulse;

    for (const s of shiftables) {
      const offset = s.states[s.idx];
      const targetZ = s.home.z + offset;
      const targetY = s.home.y + offset * 0.25 + (aligned ? Math.sin(elapsed * 1.4 + s.home.x) * 0.08 : 0);
      s.mesh.position.z = THREE.MathUtils.lerp(s.mesh.position.z, targetZ, Math.min(1, dt * 6));
      s.mesh.position.y = THREE.MathUtils.lerp(s.mesh.position.y, targetY, Math.min(1, dt * 6));
    }

    // Watching eye smoothly tracks pointer / glider and blinks naturally!
    blinkTimer -= dt;
    if (blinkTimer <= 0) {
      blinkAmount = 1.0;
      blinkTimer = 2.6 + Math.random() * 3.5;
    }
    blinkAmount = Math.max(0, blinkAmount - dt * 5.5);
    const lookX = captureMode ? -0.05 : THREE.MathUtils.clamp((glider.position.x + 0.6) * 0.14 + input.pointer.x * 0.45, -1, 1);
    const lookY = captureMode ? 0.0 : THREE.MathUtils.clamp((-glider.position.y + 1.9) * 0.12 - input.pointer.y * 0.35, -1, 1);
    redrawEye(lookX, lookY, Math.sin(blinkAmount * Math.PI));

    // Smooth camera orbit around modernist composition
    const dist = 24.5;
    const tx = captureMode ? 0 : Math.sin(orbitYaw) * dist;
    const ty = captureMode ? 0.2 : 0.2 + Math.sin(orbitPitch) * dist * 0.55;
    const tz = captureMode ? dist : Math.cos(orbitYaw) * dist;
    camera.position.lerp(new THREE.Vector3(tx, ty, tz), captureMode ? 1 : Math.min(1, dt * 6));
    camera.lookAt(0, 0.1, 0);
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
