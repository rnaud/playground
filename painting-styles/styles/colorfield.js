import * as THREE from 'three';
import {
  PainterlyPipeline,
  makeCraquelureTexture,
  makeFbmTexture,
} from '../lib/common.js';

/**
 * Modernist Color-Field & Fine Ink — "Chromatic Monoliths"
 * Faithfully matches the reference painting's exact organic-geometric color blocks,
 * soft airbrushed edge glazes, curved monolith corners, watchful eye with vertical
 * iris crease, figure-8 infinity ribbon, left architectural face sketch, powdery
 * cyan-rimmed pale lemon dome, glowing crimson spot on the left slate panel,
 * mottled seafoam-teal right wing, and satin gallery sheen — all as an interactive
 * 3D sculptural relief you can shift, glide through, and orbit.
 */
export function createDemo(api) {
  const { renderer, input, audio, setStatus, captureMode } = api;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#272623');

  // Telephoto perspective keeps the front-on composition faithfully aligned like the painting
  const camera = new THREE.PerspectiveCamera(24, window.innerWidth / window.innerHeight, 0.5, 140);
  camera.position.set(0, 0, 27.5);

  const fbmTex = makeFbmTexture(256, 303);
  const crackTex = makeCraquelureTexture(512, 38, 71);
  const sharedTime = { value: 0 };

  /* ---- Procedural High-Res Hairline Ink Textures Matching Painting 1 ---- */
  // 1. Watchful Almond Eye (inside lower lip of the red diagonal lintel, with subtle vertical iris mark!)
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
    const rx = 175;
    const ry = Math.max(4, 64 * (1 - blink));

    eyeCtx.save();
    eyeCtx.translate(cx, cy);
    eyeCtx.rotate(0.06); // slight natural tilt like the painting
    eyeCtx.beginPath();
    eyeCtx.moveTo(-rx, 6);
    eyeCtx.quadraticCurveTo(0, -ry * 1.48, rx, -4);
    eyeCtx.quadraticCurveTo(0, ry * 1.42, -rx, 6);
    eyeCtx.closePath();

    // Soft smoky-rose & warm-white sclera glaze
    const sg = eyeCtx.createLinearGradient(-rx, 0, rx, 0);
    sg.addColorStop(0, '#c77c72');
    sg.addColorStop(0.5, '#d99890');
    sg.addColorStop(1, '#c4786e');
    eyeCtx.fillStyle = sg;
    eyeCtx.fill();
    eyeCtx.clip();

    // Warm smoky brown-umber iris + curved vertical slit/highlight crease inside!
    const ix = lookX * 36;
    const iy = lookY * 14;
    eyeCtx.beginPath();
    eyeCtx.arc(ix, iy, 54, 0, Math.PI * 2);
    eyeCtx.fillStyle = '#99645a';
    eyeCtx.fill();
    eyeCtx.lineWidth = 3.2;
    eyeCtx.strokeStyle = '#181412';
    eyeCtx.stroke();

    // Signature tiny curved vertical ink stroke inside the iris (not a solid dot!)
    eyeCtx.beginPath();
    eyeCtx.moveTo(ix - 2, iy - 34);
    eyeCtx.quadraticCurveTo(ix + 10, iy - 4, ix - 6, iy + 22);
    eyeCtx.lineWidth = 2.8;
    eyeCtx.strokeStyle = '#1a1512';
    eyeCtx.stroke();
    eyeCtx.restore();

    // Razor-thin black hairline eye contour
    eyeCtx.save();
    eyeCtx.translate(cx, cy);
    eyeCtx.rotate(0.06);
    eyeCtx.beginPath();
    eyeCtx.moveTo(-rx, 6);
    eyeCtx.quadraticCurveTo(0, -ry * 1.48, rx, -4);
    eyeCtx.quadraticCurveTo(0, ry * 1.42, -rx, 6);
    eyeCtx.closePath();
    eyeCtx.lineWidth = 3.4;
    eyeCtx.strokeStyle = '#161311';
    eyeCtx.stroke();
    eyeCtx.restore();

    eyeTex.needsUpdate = true;
  }
  redrawEye(0, 0, 0);

  // 2. Delicate Hairline Figure-8 Infinity Ribbon at base of central yellow monolith
  function makeBowTexture() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 256;
    const ctx = c.getContext('2d');
    ctx.strokeStyle = '#181411';
    ctx.lineWidth = 2.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(16, 174);
    ctx.bezierCurveTo(90, 96, 200, 126, 256, 146);
    ctx.bezierCurveTo(320, 168, 438, 194, 496, 118);
    ctx.bezierCurveTo(476, 62, 342, 86, 256, 146);
    ctx.bezierCurveTo(174, 198, 52, 232, 16, 174);
    ctx.stroke();
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  // 3. Delicate Hairline Contour Sketch inside base of left saffron monolith
  function makeLeftSketchTexture() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d');
    ctx.strokeStyle = '#1a1512';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // Soft dome outline
    ctx.beginPath();
    ctx.arc(256, 366, 214, Math.PI * 1.06, Math.PI * 1.94);
    ctx.stroke();
    // Little lip/mustache curve at upper center
    ctx.beginPath();
    ctx.moveTo(212, 234);
    ctx.quadraticCurveTo(234, 212, 256, 228);
    ctx.quadraticCurveTo(278, 212, 300, 234);
    ctx.quadraticCurveTo(276, 246, 256, 234);
    ctx.quadraticCurveTo(236, 246, 212, 234);
    ctx.stroke();
    // Stepped architectural portal / nose & waving base contour
    ctx.beginPath();
    ctx.moveTo(82, 376);
    ctx.quadraticCurveTo(118, 344, 156, 374);
    ctx.lineTo(196, 368);
    ctx.lineTo(196, 278);
    ctx.quadraticCurveTo(222, 260, 246, 276);
    ctx.quadraticCurveTo(256, 284, 266, 276);
    ctx.quadraticCurveTo(292, 260, 316, 278);
    ctx.lineTo(316, 368);
    ctx.quadraticCurveTo(356, 396, 386, 364);
    ctx.quadraticCurveTo(418, 336, 444, 372);
    ctx.stroke();
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  /* ---- Painterly Satin Acrylic/Oil Glaze Shader (Smooth Feathered Color Bleeds & Subtle Craquelure) ---- */
  function makeGlazeMat({
    color,
    colorTop = null,
    edgeColor = null,
    shadowColor = '#1c1b19',
    edgeBleed = 0.24,
    edgeWidth = 0.14,
    crackStrength = 0.06,
    mottle = 0.1,
    glow = 0.0,
    inkTex = null,
    inkUvScale = [1, 1],
    inkUvOffset = [0, 0],
    redSpot = 0.0,
    seafoamStreaks = 0.0,
  }) {
    return new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(color) },
        uColorTop: { value: new THREE.Color(colorTop || color) },
        uEdgeColor: { value: new THREE.Color(edgeColor || color) },
        uShadowColor: { value: new THREE.Color(shadowColor) },
        uEdgeBleed: { value: edgeBleed },
        uEdgeWidth: { value: edgeWidth },
        uCrackStrength: { value: crackStrength },
        uMottle: { value: mottle },
        uGlow: { value: glow },
        uPulse: { value: 0.0 },
        uRedSpot: { value: redSpot },
        uSeafoam: { value: seafoamStreaks },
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
        uniform vec3 uColorTop;
        uniform vec3 uEdgeColor;
        uniform vec3 uShadowColor;
        uniform float uEdgeBleed;
        uniform float uEdgeWidth;
        uniform float uCrackStrength;
        uniform float uMottle;
        uniform float uGlow;
        uniform float uPulse;
        uniform float uRedSpot;
        uniform float uSeafoam;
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
          vec3 L = normalize(vec3(0.32, 0.58, 0.88));

          vec4 n1 = texture2D(uFbm, vWorldPos.xy * 0.24);
          vec4 n2 = texture2D(uFbm, vWorldPos.xy * 0.92);
          float crack = texture2D(uCrack, vWorldPos.xy * 0.55).r;

          // Smooth vertical atmospheric color glaze (e.g. indigo-top fading to cerulean-teal bottom!)
          vec3 col = mix(uColor, uColorTop, smoothstep(0.08, 0.94, vUv.y + (n1.r - 0.5) * 0.14));

          // Soft painterly oil brushstroke modulation
          col *= (1.0 + (n1.r - 0.5) * uMottle + (n2.g - 0.5) * (uMottle * 0.5));

          // Optional glowing crimson-coral smudge in upper left blue block (exact detail in Painting 1!)
          if (uRedSpot > 0.5) {
            float dSpot = length((vUv - vec2(0.62, 0.72)) * vec2(1.1, 1.4));
            col = mix(col, vec3(0.66, 0.26, 0.22), exp(-dSpot * dSpot * 18.0) * 0.55);
          }

          // Optional softly brushed vertical mottled seafoam-white & teal oil glaze on far-right panel!
          if (uSeafoam > 0.5) {
            vec4 ns = texture2D(uFbm, vec2(vUv.x * 1.1, vUv.y * 1.4));
            vec4 ns2 = texture2D(uFbm, vec2(vUv.x * 2.4, vUv.y * 0.9));
            float pale = smoothstep(0.32, 0.78, ns.r * 0.65 + ns2.g * 0.35) * (1.0 - smoothstep(0.35, 0.85, vUv.x));
            col = mix(col, vec3(0.76, 0.84, 0.80), pale * 0.62);
          }

          // Soft feathered chromatic edge-bleed ONLY near the silhouette rim
          float borderDist = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
          float bleedMask = smoothstep(uEdgeWidth, 0.0, borderDist + (n1.g - 0.5) * 0.03) * uEdgeBleed;
          col = mix(col, uEdgeColor, bleedMask);

          // Keeps front faces faithfully painterly flat while giving bevels/sides gentle 3D sculptural depth
          float ndl = dot(N, L) * 0.5 + 0.5;
          col = mix(uShadowColor, col, smoothstep(0.15, 0.72, ndl));

          // Fine delicate oil craquelure texture (visible on luminous saffron wedges)
          col = mix(col, col * 0.91, crack * uCrackStrength);

          // Subtle waxy gallery sheen
          vec3 H = normalize(L + V);
          col += vec3(1.0, 0.96, 0.9) * pow(max(dot(N, H), 0.0), 36.0) * 0.06;
          col *= (1.0 + uGlow + uPulse * 0.22);

          // Razor-thin hairline ink drawing overlay on front face
          if (uHasInk > 0.5 && N.z > 0.45) {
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

  function makeExtrudedSlab(shape, depth, mat) {
    const geom = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.06,
      bevelSegments: 3,
      curveSegments: 28,
    });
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
    return new THREE.Mesh(geom, mat);
  }

  function makeRoundedRectShape(x, y, w, h, r) {
    const s = new THREE.Shape();
    s.moveTo(x + r, y);
    s.lineTo(x + w - r, y);
    s.quadraticCurveTo(x + w, y, x + w, y + r);
    s.lineTo(x + w, y + h - r);
    s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    s.lineTo(x + r, y + h);
    s.quadraticCurveTo(x, y + h, x, y + h - r);
    s.lineTo(x, y + r);
    s.quadraticCurveTo(x, y, x + r, y);
    return s;
  }

  const world = new THREE.Group();
  scene.add(world);

  // Velvety dark charcoal-umber ground with smoky lavender-slate diagonal veil behind dome
  const backdrop = new THREE.Mesh(
    new THREE.PlaneGeometry(38, 24),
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
          vec4 n = texture2D(uFbm, vUv * 2.4);
          vec3 charcoal = vec3(0.165, 0.16, 0.145);
          vec3 smokyPlum = vec3(0.41, 0.42, 0.46);
          // Diagonal smoky veil upper-right behind the lemon dome & red lintel
          float diag = smoothstep(0.47, 0.68, vUv.x + (vUv.y - 0.5) * 0.25) * smoothstep(0.32, 0.72, vUv.y);
          vec3 col = mix(charcoal, smokyPlum, diag * 0.85 * (0.85 + 0.15 * n.r));
          col += vec3(0.12, 0.1, 0.04) * uAlign * diag;
          col *= (0.94 + 0.1 * n.g);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
  );
  backdrop.position.set(0, 0, -4.5);
  world.add(backdrop);

  /* ---- 1. Top Luminous Warm-Orange Lintel & Bottom Two-Toned Scalloped Vermilion Band ---- */
  const topBeamShape = new THREE.Shape();
  topBeamShape.moveTo(-12.5, 4.95);
  topBeamShape.quadraticCurveTo(0, 5.2, 12.5, 5.45);
  topBeamShape.lineTo(12.5, 6.8);
  topBeamShape.lineTo(-12.5, 6.8);
  topBeamShape.closePath();
  const topBeam = makeExtrudedSlab(topBeamShape, 1.3, makeGlazeMat({
    color: '#ff5c18',
    colorTop: '#ff6f1c',
    edgeColor: '#e03510',
    shadowColor: '#8c220c',
    edgeBleed: 0.26,
  }));
  topBeam.position.set(0, 0, 0.35);
  world.add(topBeam);

  // Bottom warm vermilion-red band with subtle scalloped left-hand orange lobe
  const botBeamShape = new THREE.Shape();
  botBeamShape.moveTo(-12.5, -6.6);
  botBeamShape.lineTo(12.5, -6.6);
  botBeamShape.lineTo(12.5, -4.95);
  botBeamShape.quadraticCurveTo(0, -5.0, -12.5, -5.05);
  botBeamShape.closePath();
  const bottomBeam = makeExtrudedSlab(botBeamShape, 1.4, makeGlazeMat({
    color: '#f23214',
    colorTop: '#ff521a',
    edgeColor: '#c41c0c',
    shadowColor: '#751208',
    edgeBleed: 0.34,
  }));
  bottomBeam.position.set(0, 0, 0.45);
  world.add(bottomBeam);

  /* ---- 2. Sweeping Left Vermilion Arch & Tapered Cadmium-Gold Wedge (With Hairline Sketch!) ---- */
  const leftArchShape = new THREE.Shape();
  leftArchShape.moveTo(-12.0, 3.85);
  leftArchShape.lineTo(-4.15, 3.6);
  leftArchShape.quadraticCurveTo(-2.75, 0.5, -2.85, -3.55);
  leftArchShape.lineTo(-4.5, -3.55);
  leftArchShape.quadraticCurveTo(-4.65, 0.1, -5.5, 2.35);
  leftArchShape.lineTo(-12.0, 2.35);
  leftArchShape.closePath();
  const leftArch = makeExtrudedSlab(leftArchShape, 1.05, makeGlazeMat({
    color: '#ff3412',
    colorTop: '#ff4916',
    edgeColor: '#cc1c0c',
    shadowColor: '#731408',
    edgeBleed: 0.28,
  }));
  leftArch.position.set(0, 0, -0.35);
  world.add(leftArch);

  // Luminous cadmium yellow-gold left wedge (bright yellow-gold core, delicate thin vermilion border glow!)
  const leftYellowShape = new THREE.Shape();
  leftYellowShape.moveTo(-6.2, -3.35);
  leftYellowShape.quadraticCurveTo(-4.6, -3.65, -3.05, -3.32);
  leftYellowShape.quadraticCurveTo(-3.45, 0.65, -5.85, 2.85);
  leftYellowShape.lineTo(-6.25, 2.75);
  leftYellowShape.closePath();

  const leftYellowMat = makeGlazeMat({
    color: '#ffb014',
    colorTop: '#ffc41f',
    edgeColor: '#ff3c10',
    shadowColor: '#b3660a',
    edgeBleed: 0.34,
    edgeWidth: 0.085,
    crackStrength: 0.26,
    mottle: 0.14,
    inkTex: makeLeftSketchTexture(),
    inkUvScale: [1.14, 2.55],
    inkUvOffset: [-0.07, -0.02],
  });
  const leftYellow = makeExtrudedSlab(leftYellowShape, 1.15, leftYellowMat);
  leftYellow.position.set(0, 0, 0.15);
  world.add(leftYellow);

  /* ---- 3. Sweeping Right Diagonal Vermilion Lintel + Embedded Watchful Almond Eye ---- */
  const rightBeamShape = new THREE.Shape();
  rightBeamShape.moveTo(-2.25, 1.65);
  rightBeamShape.lineTo(-1.62, 3.65);
  rightBeamShape.lineTo(12.2, 5.15);
  rightBeamShape.lineTo(12.2, 3.25);
  rightBeamShape.lineTo(0.35, 1.65);
  rightBeamShape.closePath();

  const rightBeam = makeExtrudedSlab(rightBeamShape, 1.18, makeGlazeMat({
    color: '#ff4214',
    colorTop: '#ff5218',
    edgeColor: '#d11e0c',
    shadowColor: '#731408',
    edgeBleed: 0.3,
  }));
  rightBeam.position.set(0, 0, 0.12);
  world.add(rightBeam);

  // Subtle intense red lip strip right under the watching eye
  const eyePlaque = new THREE.Mesh(
    new THREE.PlaneGeometry(1.75, 0.86),
    new THREE.MeshBasicMaterial({ map: eyeTex, transparent: true, depthWrite: false })
  );
  eyePlaque.position.set(-0.62, 2.02, 1.44);
  world.add(eyePlaque);

  /* ---- 4. Center Trapezoidal Cadmium-Gold Monolith (With Hairline Figure-8 Ribbon!) ---- */
  const midYellowShape = new THREE.Shape();
  midYellowShape.moveTo(-2.7, -1.85);
  midYellowShape.quadraticCurveTo(-1.15, -1.62, 0.35, -1.72);
  midYellowShape.lineTo(0.62, 1.84);
  midYellowShape.lineTo(-2.05, 1.72);
  midYellowShape.closePath();

  const midYellowMat = makeGlazeMat({
    color: '#ffa912',
    colorTop: '#ffc41e',
    edgeColor: '#ff3410',
    shadowColor: '#a65a08',
    edgeBleed: 0.32,
    edgeWidth: 0.085,
    crackStrength: 0.28,
    mottle: 0.14,
    inkTex: makeBowTexture(),
    inkUvScale: [1.02, 4.3],
    inkUvOffset: [-0.01, -0.02],
  });
  const midYellow = makeExtrudedSlab(midYellowShape, 1.22, midYellowMat);
  midYellow.position.set(0, 0, 0.18);
  world.add(midYellow);

  /* ---- 5. Pale Lemon-Cream Parabolic Dome with Powdery Cyan-Turquoise Rim ---- */
  const domeShape = new THREE.Shape();
  domeShape.moveTo(0.45, 0.06);
  domeShape.quadraticCurveTo(1.32, 1.88, 2.42, 2.15);
  domeShape.quadraticCurveTo(3.55, 1.55, 4.35, 0.08);
  domeShape.closePath();

  const domeMat = makeGlazeMat({
    color: '#fff299',
    colorTop: '#fff6b5',
    edgeColor: '#5c9c9e',
    shadowColor: '#a89f63',
    edgeBleed: 0.56,
    edgeWidth: 0.13,
    crackStrength: 0.04,
    glow: 0.1,
  });
  const lemonDome = makeExtrudedSlab(domeShape, 0.92, domeMat);
  lemonDome.position.set(0, 0, -0.5);
  world.add(lemonDome);

  /* ---- 6. Soft-Cornered Sculpted Prussian-Teal, Charcoal & Mottled Seafoam Monoliths ---- */
  const leftBlueMat = makeGlazeMat({
    color: '#2c6882',
    colorTop: '#244d66',
    edgeColor: '#1a3645',
    shadowColor: '#132530',
    edgeBleed: 0.38,
    mottle: 0.18,
    redSpot: 1.0,
  });
  const tealPillarMat = makeGlazeMat({
    color: '#327896',
    colorTop: '#2a3d66', // soft indigo-slate transition near the top under the lemon dome!
    edgeColor: '#183645',
    shadowColor: '#142630',
    edgeBleed: 0.34,
    mottle: 0.16,
  });
  const emeraldMat = makeGlazeMat({
    color: '#19706c',
    colorTop: '#165e5e',
    edgeColor: '#0e3636',
    shadowColor: '#0a2122',
    edgeBleed: 0.32,
  });
  const charcoalMat = makeGlazeMat({
    color: '#2b2a28',
    colorTop: '#232220',
    edgeColor: '#181817',
    shadowColor: '#121211',
    edgeBleed: 0.28,
    mottle: 0.12,
  });

  // Far-left blue window with glowing dark-red orb smudge & lower-left soft-cornered teal blocks
  const farLeftBlue = makeExtrudedSlab(makeRoundedRectShape(-11.4, -2.5, 4.9, 4.9, 0.45), 0.9, leftBlueMat);
  farLeftBlue.position.set(0, 0, -0.85);
  world.add(farLeftBlue);

  const farLeftLowerBlue = makeExtrudedSlab(makeRoundedRectShape(-11.6, -5.2, 4.2, 2.8, 0.25), 0.95, tealPillarMat);
  farLeftLowerBlue.position.set(0, 0, -0.4);
  world.add(farLeftLowerBlue);

  // Subtle vertical emerald strip tucked beside left yellow wedge
  const emeraldStrip = makeExtrudedSlab(makeRoundedRectShape(-7.3, -5.1, 1.1, 2.8, 0.15), 0.85, emeraldMat);
  emeraldStrip.position.set(0, 0, -0.55);
  world.add(emeraldStrip);

  const lowLeftTeal = makeExtrudedSlab(makeRoundedRectShape(-6.3, -5.15, 4.2, 1.85, 0.28), 1.15, makeGlazeMat({
    color: '#2d6882',
    colorTop: '#337591',
    edgeColor: '#193b4d',
    edgeBleed: 0.34,
  }));
  lowLeftTeal.position.set(0, 0, 0.2);
  world.add(lowLeftTeal);

  // Center-low charcoal monolith beneath center yellow wedge
  const centerDark = makeExtrudedSlab(makeRoundedRectShape(-2.6, -5.05, 3.35, 3.4, 0.25), 0.95, charcoalMat);
  centerDark.position.set(0, 0, -0.35);
  world.add(centerDark);

  // Right twin soft-cornered pillars beneath glowing lemon dome (Indigo-Teal left, Curved Charcoal right)
  const rightBluePillar = makeExtrudedSlab(makeRoundedRectShape(0.45, -4.9, 2.35, 5.05, 0.25), 1.1, tealPillarMat);
  rightBluePillar.position.set(0, 0, -0.1);
  world.add(rightBluePillar);

  const rightCharcoalShape = new THREE.Shape();
  rightCharcoalShape.moveTo(2.75, -5.15);
  rightCharcoalShape.lineTo(6.35, -5.15);
  rightCharcoalShape.quadraticCurveTo(6.05, -2.4, 5.65, -0.35);
  rightCharcoalShape.quadraticCurveTo(5.55, 0.1, 5.0, 0.12);
  rightCharcoalShape.lineTo(2.95, 0.12);
  rightCharcoalShape.quadraticCurveTo(2.75, 0.1, 2.75, -0.2);
  rightCharcoalShape.closePath();
  const rightCharcoalPillar = makeExtrudedSlab(rightCharcoalShape, 1.08, charcoalMat);
  rightCharcoalPillar.position.set(0, 0, -0.15);
  world.add(rightCharcoalPillar);

  // Horizontal emerald plinth bar under center & blue pillar
  const lowerEmeraldBar = makeExtrudedSlab(makeRoundedRectShape(-1.6, -5.15, 4.5, 0.8, 0.16), 1.25, emeraldMat);
  lowerEmeraldBar.position.set(0, 0, 0.35);
  world.add(lowerEmeraldBar);

  // Far-right softly brushed mottled seafoam-white & teal vertical panel
  const farRightGlass = makeExtrudedSlab(makeRoundedRectShape(5.9, -4.95, 5.5, 5.8, 0.65), 0.9, makeGlazeMat({
    color: '#2e666e',
    colorTop: '#568582',
    edgeColor: '#1c3b3d',
    edgeBleed: 0.36,
    seafoamStreaks: 1.0,
  }));
  farRightGlass.position.set(0, 0, -0.45);
  world.add(farRightGlass);

  /* ---- Interactive Shiftable Monolith Puzzle ---- */
  const shiftables = [
    { mesh: leftYellow, mat: leftYellowMat, home: leftYellow.position.clone(), states: [0, 0.7, -0.45], idx: 0, name: 'Left Saffron Wedge' },
    { mesh: midYellow, mat: midYellowMat, home: midYellow.position.clone(), states: [0, 0.85, -0.35], idx: 0, name: 'Central Saffron Wedge' },
    { mesh: lemonDome, mat: domeMat, home: lemonDome.position.clone(), states: [0, 0.95, 0.45], idx: 0, name: 'Lemon Parabolic Dome' },
    { mesh: rightBluePillar, mat: tealPillarMat, home: rightBluePillar.position.clone(), states: [0, 0.55, -0.5], idx: 0, name: 'Indigo-Teal Pillar' },
  ];

  const glider = new THREE.Group();
  const outerRing = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.038, 12, 32), new THREE.MeshBasicMaterial({ color: '#181512' }));
  const innerDot = new THREE.Mesh(new THREE.CircleGeometry(0.15, 20), new THREE.MeshBasicMaterial({ color: '#fff3a8' }));
  glider.add(outerRing, innerDot);
  glider.position.set(-0.6, -0.2, 2.35);
  scene.add(glider);

  let resonanceCount = 0;
  let aligned = false;
  const targets = [
    { pos: new THREE.Vector3(-4.6, -1.6, 2.35), active: false },
    { pos: new THREE.Vector3(-1.0, -0.2, 2.35), active: false },
    { pos: new THREE.Vector3(2.4, 0.95, 2.35), active: false },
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
      const found = shiftables.find((s) => s.mesh === hits[0].object);
      if (found) triggerShift(found);
    } else {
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

  /* ---- Full-Screen Satin Acrylic/Oil Gallery Glaze Post-Processing ---- */
  const postFrag = /* glsl */ `
    uniform sampler2D uColorTex;
    uniform sampler2D uFbm;
    varying vec2 vUv;

    void main() {
      vec3 c = texture2D(uColorTex, vUv).rgb;
      vec4 n = texture2D(uFbm, vUv * vec2(7.0, 5.0));

      c += (n.r - 0.5) * 0.018 + (n.a - 0.5) * 0.014;

      // Iconic warm satin gallery sheen near top-right of the painting!
      float sheen1 = exp(-length((vUv - vec2(0.81, 0.90)) * vec2(4.6, 2.4)));
      float sheen2 = exp(-length((vUv - vec2(0.82, 0.72)) * vec2(2.8, 3.0))) * 0.35;
      c += vec3(0.22, 0.2, 0.17) * (sheen1 + sheen2);

      float lum = dot(c, vec3(0.299, 0.587, 0.114));
      c = mix(vec3(lum), c, 1.07);
      float vig = smoothstep(1.22, 0.38, length((vUv - 0.5) * vec2(1.08, 1.04)));
      c *= mix(0.88, 1.0, vig);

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

    const ax = input.axis();
    glider.position.x = THREE.MathUtils.clamp(glider.position.x + ax.x * dt * 6.2, -7.2, 6.5);
    glider.position.y = THREE.MathUtils.clamp(glider.position.y + ax.y * dt * 6.2, -4.4, 4.4);
    outerRing.rotation.z = elapsed * 0.8;

    targets.forEach((t, i) => {
      if (!t.active && glider.position.distanceTo(t.pos) < 0.72) {
        t.active = true;
        resonanceCount++;
        targetRings[i].material.color.set('#fff199');
        targetRings[i].material.opacity = 0.95;
        audio.chord([392, 493.88, 587.33 + i * 75], 0.7, 'sine', 0.055);
        setStatus(resonanceCount === 3
          ? 'Harmonic Composition Unlocked! All monoliths resonate · Click or drag to sculpt'
          : `Chromatic Resonance ${resonanceCount}/3 · Click monoliths to shift depth`);
        if (resonanceCount === 3) aligned = true;
      }
      targetRings[i].scale.setScalar(t.active ? 1.18 + Math.sin(elapsed * 3 + i) * 0.06 : 1.0);
    });

    const pulse = aligned ? 0.5 + 0.5 * Math.sin(elapsed * 2.4) : 0.0;
    backdrop.material.uniforms.uAlign.value = THREE.MathUtils.lerp(backdrop.material.uniforms.uAlign.value, aligned ? 1 : 0, dt * 3);
    domeMat.uniforms.uPulse.value = pulse;

    for (const s of shiftables) {
      const offset = s.states[s.idx];
      s.mesh.position.z = THREE.MathUtils.lerp(s.mesh.position.z, s.home.z + offset, Math.min(1, dt * 6));
      s.mesh.position.y = THREE.MathUtils.lerp(s.mesh.position.y, s.home.y + offset * 0.22 + (aligned ? Math.sin(elapsed * 1.4 + s.home.x) * 0.08 : 0), Math.min(1, dt * 6));
    }

    blinkTimer -= dt;
    if (blinkTimer <= 0) {
      blinkAmount = 1.0;
      blinkTimer = 2.6 + Math.random() * 3.5;
    }
    blinkAmount = Math.max(0, blinkAmount - dt * 5.5);
    const lookX = captureMode ? -0.02 : THREE.MathUtils.clamp((glider.position.x + 0.6) * 0.14 + input.pointer.x * 0.45, -1, 1);
    const lookY = captureMode ? 0.0 : THREE.MathUtils.clamp((-glider.position.y + 1.9) * 0.12 - input.pointer.y * 0.35, -1, 1);
    redrawEye(lookX, lookY, Math.sin(blinkAmount * Math.PI));

    const dist = 27.5;
    const tx = captureMode ? 0 : Math.sin(orbitYaw) * dist;
    const ty = captureMode ? 0.0 : Math.sin(orbitPitch) * dist * 0.55;
    const tz = captureMode ? dist : Math.cos(orbitYaw) * dist;
    camera.position.lerp(new THREE.Vector3(tx, ty, tz), captureMode ? 1 : Math.min(1, dt * 6));
    camera.lookAt(0, 0.0, 0);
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
