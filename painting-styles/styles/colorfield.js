import * as THREE from 'three';
import {
  PainterlyPipeline,
  makeCraquelureTexture,
  makeFbmTexture,
} from '../lib/common.js';

/**
 * Modernist Color-Field & Fine Ink — "Chromatic Monoliths"
 * Coordinate-locked to the 50/50 reference overlay grid:
 * Exact interlocking proportions of vermilion arches, cadmium-saffron monoliths,
 * hairline almond eye with vertical iris crease, figure-8 infinity bow, left contour
 * sketch, butter-cream parabolic dome with cyan aura, glowing crimson orb smudge
 * in the left blue panel, indigo-teal & soft charcoal pillars, emerald plinth,
 * and angled seafoam-teal right glaze — all shiftable in 3D relief.
 */
export function createDemo(api) {
  const { renderer, input, audio, setStatus, captureMode } = api;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#272623');

  const camera = new THREE.PerspectiveCamera(24, window.innerWidth / window.innerHeight, 0.5, 140);
  camera.position.set(0, 0, 27.5);

  const fbmTex = makeFbmTexture(256, 303);
  const crackTex = makeCraquelureTexture(512, 38, 71);
  const sharedTime = { value: 0 };

  /* ---- 1. Watchful Almond Eye (Embedded right above central yellow monolith!) ---- */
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
    const rx = 185;
    const ry = Math.max(4, 62 * (1 - blink));

    eyeCtx.save();
    eyeCtx.translate(cx, cy);
    eyeCtx.rotate(-0.04);
    eyeCtx.beginPath();
    eyeCtx.moveTo(-rx, 4);
    eyeCtx.quadraticCurveTo(0, -ry * 1.48, rx, -4);
    eyeCtx.quadraticCurveTo(0, ry * 1.42, -rx, 4);
    eyeCtx.closePath();

    const sg = eyeCtx.createLinearGradient(-rx, 0, rx, 0);
    sg.addColorStop(0, '#cf887e');
    sg.addColorStop(0.5, '#e0a59c');
    sg.addColorStop(1, '#c98076');
    eyeCtx.fillStyle = sg;
    eyeCtx.fill();
    eyeCtx.clip();

    const ix = lookX * 36;
    const iy = lookY * 14;
    eyeCtx.beginPath();
    eyeCtx.arc(ix, iy, 55, 0, Math.PI * 2);
    eyeCtx.fillStyle = '#99645a';
    eyeCtx.fill();
    eyeCtx.lineWidth = 3.2;
    eyeCtx.strokeStyle = '#181412';
    eyeCtx.stroke();

    eyeCtx.beginPath();
    eyeCtx.moveTo(ix - 2, iy - 34);
    eyeCtx.quadraticCurveTo(ix + 10, iy - 4, ix - 6, iy + 22);
    eyeCtx.lineWidth = 2.8;
    eyeCtx.strokeStyle = '#1a1512';
    eyeCtx.stroke();
    eyeCtx.restore();

    eyeCtx.save();
    eyeCtx.translate(cx, cy);
    eyeCtx.rotate(-0.04);
    eyeCtx.beginPath();
    eyeCtx.moveTo(-rx, 4);
    eyeCtx.quadraticCurveTo(0, -ry * 1.48, rx, -4);
    eyeCtx.quadraticCurveTo(0, ry * 1.42, -rx, 4);
    eyeCtx.closePath();
    eyeCtx.lineWidth = 3.4;
    eyeCtx.strokeStyle = '#161311';
    eyeCtx.stroke();
    eyeCtx.restore();

    eyeTex.needsUpdate = true;
  }
  redrawEye(0, 0, 0);

  function makeBowTexture() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 256;
    const ctx = c.getContext('2d');
    ctx.strokeStyle = '#181411';
    ctx.lineWidth = 2.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(14, 174);
    ctx.bezierCurveTo(92, 92, 200, 126, 256, 146);
    ctx.bezierCurveTo(320, 168, 438, 194, 498, 118);
    ctx.bezierCurveTo(476, 62, 342, 86, 256, 146);
    ctx.bezierCurveTo(174, 198, 50, 232, 14, 174);
    ctx.stroke();
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  function makeLeftSketchTexture() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d');
    ctx.strokeStyle = '#1a1512';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.arc(256, 366, 214, Math.PI * 1.06, Math.PI * 1.94);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(212, 234); ctx.quadraticCurveTo(234, 212, 256, 228); ctx.quadraticCurveTo(278, 212, 300, 234);
    ctx.quadraticCurveTo(276, 246, 256, 234); ctx.quadraticCurveTo(236, 246, 212, 234);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(82, 376); ctx.quadraticCurveTo(118, 344, 156, 374); ctx.lineTo(196, 368); ctx.lineTo(196, 278);
    ctx.quadraticCurveTo(222, 260, 246, 276); ctx.quadraticCurveTo(256, 284, 266, 276); ctx.quadraticCurveTo(292, 260, 316, 278);
    ctx.lineTo(316, 368); ctx.quadraticCurveTo(356, 396, 386, 364); ctx.quadraticCurveTo(418, 336, 444, 372);
    ctx.stroke();
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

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

          vec3 col = mix(uColor, uColorTop, smoothstep(0.08, 0.94, vUv.y + (n1.r - 0.5) * 0.14));
          col *= (1.0 + (n1.r - 0.5) * uMottle + (n2.g - 0.5) * (uMottle * 0.5));

          if (uRedSpot > 0.5) {
            float dSpot = length((vUv - vec2(0.45, 0.78)) * vec2(1.1, 1.4));
            col = mix(col, vec3(0.68, 0.26, 0.22), exp(-dSpot * dSpot * 16.0) * 0.55);
          }

          if (uSeafoam > 0.5) {
            // Soft cloudlike brushed pale-seafoam highlight on the upper-left curve of the right wing!
            float band1 = exp(-pow((vUv.y - 0.65) * 4.5, 2.0)) * smoothstep(0.7, 0.08, vUv.x);
            float band2 = exp(-pow((vUv.y - 0.34) * 5.0, 2.0)) * smoothstep(0.6, 0.1, vUv.x) * 0.65;
            col = mix(col, vec3(0.84, 0.88, 0.84), clamp((band1 + band2) * (0.65 + 0.35 * n1.r), 0.0, 0.78));
          }

          float borderDist = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
          float bleedMask = smoothstep(uEdgeWidth, 0.0, borderDist + (n1.g - 0.5) * 0.03) * uEdgeBleed;
          col = mix(col, uEdgeColor, bleedMask);

          float ndl = dot(N, L) * 0.5 + 0.5;
          col = mix(uShadowColor, col, smoothstep(0.15, 0.72, ndl));
          col = mix(col, col * 0.91, crack * uCrackStrength);

          vec3 H = normalize(L + V);
          col += vec3(1.0, 0.96, 0.9) * pow(max(dot(N, H), 0.0), 36.0) * 0.06;
          col *= (1.0 + uGlow + uPulse * 0.22);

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
      bevelThickness: 0.07,
      bevelSize: 0.05,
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

  // World visible bounds at z=0 with fov=24, dist=27.5, aspect=16:9:
  // Y: [-5.84, +5.84], X: [-10.38, +10.38]
  // Exact mapping from 10x10 overlay grid (u in [0..1], v in [0..1] top->bottom):
  // x = (u - 0.5) * 20.76, y = (0.5 - v) * 11.68
  const gx = (u) => (u - 0.5) * 20.76;
  const gy = (v) => (0.5 - v) * 11.68;

  const world = new THREE.Group();
  scene.add(world);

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
          vec3 charcoal = vec3(0.17, 0.165, 0.15);
          vec3 smokyPlum = vec3(0.42, 0.43, 0.48);
          float diag = smoothstep(0.50, 0.68, vUv.x + (vUv.y - 0.5) * 0.22) * smoothstep(0.32, 0.72, vUv.y);
          vec3 col = mix(charcoal, smokyPlum, diag * 0.88 * (0.85 + 0.15 * n.r));
          col += vec3(0.12, 0.1, 0.04) * uAlign * diag;
          col *= (0.94 + 0.1 * n.g);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
  );
  backdrop.position.set(0, 0, -4.5);
  world.add(backdrop);

  /* ---- 1. Top Luminous Warm-Orange Lintel (v=0..0.095) & Bottom Vermilion Band (v=0.92..1.0) ---- */
  const topBeamShape = new THREE.Shape();
  topBeamShape.moveTo(gx(-0.1), gy(0.105));
  topBeamShape.quadraticCurveTo(gx(0.5), gy(0.08), gx(1.1), gy(0.062));
  topBeamShape.lineTo(gx(1.1), gy(-0.12));
  topBeamShape.lineTo(gx(-0.1), gy(-0.12));
  topBeamShape.closePath();
  const topBeam = makeExtrudedSlab(topBeamShape, 1.2, makeGlazeMat({
    color: '#ff6418', colorTop: '#ff781c', edgeColor: '#e03c10', shadowColor: '#8c220c', edgeBleed: 0.24,
  }));
  topBeam.position.set(0, 0, 0.35);
  world.add(topBeam);

  const botBeamShape = new THREE.Shape();
  botBeamShape.moveTo(gx(-0.1), gy(1.12));
  botBeamShape.lineTo(gx(1.1), gy(1.12));
  botBeamShape.lineTo(gx(1.1), gy(0.915));
  botBeamShape.lineTo(gx(-0.1), gy(0.92));
  botBeamShape.closePath();
  const bottomBeam = makeExtrudedSlab(botBeamShape, 1.3, makeGlazeMat({
    color: '#f23214', colorTop: '#ff521a', edgeColor: '#c41c0c', shadowColor: '#751208', edgeBleed: 0.3,
  }));
  bottomBeam.position.set(0, 0, 0.45);
  world.add(bottomBeam);

  /* ---- 2. Left Sweeping Vermilion Arch (u=0..0.33, v=0.19..0.75) & Left Saffron Wedge (u=0.12..0.32, v=0.29..0.755) ---- */
  const leftArchShape = new THREE.Shape();
  leftArchShape.moveTo(gx(-0.08), gy(0.19));
  leftArchShape.lineTo(gx(0.265), gy(0.205));
  leftArchShape.quadraticCurveTo(gx(0.325), gy(0.45), gx(0.328), gy(0.755));
  leftArchShape.lineTo(gx(0.24), gy(0.755));
  leftArchShape.quadraticCurveTo(gx(0.22), gy(0.42), gx(0.14), gy(0.30));
  leftArchShape.lineTo(gx(-0.08), gy(0.30));
  leftArchShape.closePath();
  const leftArch = makeExtrudedSlab(leftArchShape, 1.0, makeGlazeMat({
    color: '#ff3412', colorTop: '#ff4916', edgeColor: '#cc1c0c', shadowColor: '#731408', edgeBleed: 0.28,
  }));
  leftArch.position.set(0, 0, -0.35);
  world.add(leftArch);

  const leftYellowShape = new THREE.Shape();
  leftYellowShape.moveTo(gx(0.124), gy(0.745));
  leftYellowShape.quadraticCurveTo(gx(0.225), gy(0.768), gx(0.324), gy(0.748));
  leftYellowShape.quadraticCurveTo(gx(0.29), gy(0.44), gx(0.145), gy(0.294));
  leftYellowShape.lineTo(gx(0.122), gy(0.30));
  leftYellowShape.closePath();

  const leftYellowMat = makeGlazeMat({
    color: '#ffb014', colorTop: '#ffc41f', edgeColor: '#ff3c10', shadowColor: '#b3660a',
    edgeBleed: 0.34, edgeWidth: 0.08, crackStrength: 0.25, mottle: 0.14,
    inkTex: makeLeftSketchTexture(), inkUvScale: [1.14, 2.5], inkUvOffset: [-0.07, -0.02],
  });
  const leftYellow = makeExtrudedSlab(leftYellowShape, 1.12, leftYellowMat);
  leftYellow.position.set(0, 0, 0.15);
  world.add(leftYellow);

  /* ---- 3. Right Diagonal Vermilion Lintel (u=0.36..1.0, v=0.085..0.34) + Watchful Almond Eye (u=0.455, v=0.318) ---- */
  const rightBeamShape = new THREE.Shape();
  rightBeamShape.moveTo(gx(0.36), gy(0.34));
  rightBeamShape.lineTo(gx(0.395), gy(0.195));
  rightBeamShape.lineTo(gx(1.08), gy(0.075));
  rightBeamShape.lineTo(gx(1.08), gy(0.225));
  rightBeamShape.lineTo(gx(0.54), gy(0.33));
  rightBeamShape.closePath();

  const rightBeam = makeExtrudedSlab(rightBeamShape, 1.15, makeGlazeMat({
    color: '#ff4214', colorTop: '#ff5218', edgeColor: '#d11e0c', shadowColor: '#731408', edgeBleed: 0.28,
  }));
  rightBeam.position.set(0, 0, 0.12);
  world.add(rightBeam);

  const eyePlaque = new THREE.Mesh(
    new THREE.PlaneGeometry(2.15, 0.92),
    new THREE.MeshBasicMaterial({ map: eyeTex, transparent: true, depthWrite: false })
  );
  eyePlaque.position.set(gx(0.452), gy(0.318), 1.42);
  world.add(eyePlaque);

  /* ---- 4. Center Trapezoidal Cadmium-Gold Monolith (u=0.33..0.54, v=0.332..0.635) ---- */
  const midYellowShape = new THREE.Shape();
  midYellowShape.moveTo(gx(0.33), gy(0.635));
  midYellowShape.quadraticCurveTo(gx(0.43), gy(0.61), gx(0.532), gy(0.62));
  midYellowShape.lineTo(gx(0.545), gy(0.332));
  midYellowShape.lineTo(gx(0.362), gy(0.342));
  midYellowShape.closePath();

  const midYellowMat = makeGlazeMat({
    color: '#ffa912', colorTop: '#ffc41e', edgeColor: '#ff3410', shadowColor: '#a65a08',
    edgeBleed: 0.3, edgeWidth: 0.08, crackStrength: 0.28, mottle: 0.14,
    inkTex: makeBowTexture(), inkUvScale: [1.02, 4.2], inkUvOffset: [-0.01, -0.02],
  });
  const midYellow = makeExtrudedSlab(midYellowShape, 1.2, midYellowMat);
  midYellow.position.set(0, 0, 0.18);
  world.add(midYellow);

  /* ---- 5. Pale Butter-Cream Parabolic Dome with Powdery Cyan Aura (u=0.53..0.785, v=0.315..0.47) ---- */
  const domeShape = new THREE.Shape();
  domeShape.moveTo(gx(0.53), gy(0.47));
  domeShape.quadraticCurveTo(gx(0.575), gy(0.355), gx(0.652), gy(0.315));
  domeShape.quadraticCurveTo(gx(0.74), gy(0.365), gx(0.782), gy(0.47));
  domeShape.closePath();

  const domeMat = makeGlazeMat({
    color: '#ffe98a', colorTop: '#fff3ad', edgeColor: '#5c9fa1', shadowColor: '#a89a5c',
    edgeBleed: 0.56, edgeWidth: 0.13, crackStrength: 0.04, glow: 0.06,
  });
  const lemonDome = makeExtrudedSlab(domeShape, 0.9, domeMat);
  lemonDome.position.set(0, 0, -0.5);
  world.add(lemonDome);

  /* ---- 6. Exact Overlay-Locked Prussian-Teal, Charcoal, Emerald & Angled Seafoam Monoliths ---- */
  const leftBlueMat = makeGlazeMat({
    color: '#2c6882', colorTop: '#244d66', edgeColor: '#1a3645', shadowColor: '#132530',
    edgeBleed: 0.38, mottle: 0.18, redSpot: 1.0,
  });
  const tealPillarMat = makeGlazeMat({
    color: '#347b99', colorTop: '#2f456e', edgeColor: '#183645', shadowColor: '#142630',
    edgeBleed: 0.34, mottle: 0.16,
  });
  const emeraldMat = makeGlazeMat({
    color: '#19706c', colorTop: '#165e5e', edgeColor: '#0e3636', shadowColor: '#0a2122', edgeBleed: 0.32,
  });
  const charcoalMat = makeGlazeMat({
    color: '#2b2a28', colorTop: '#232220', edgeColor: '#181817', shadowColor: '#121211', edgeBleed: 0.28, mottle: 0.12,
  });

  // Far-left blue window (u=0..0.125, v=0.30..0.72) + lower-left blue block (u=0..0.075, v=0.70..0.93)
  const farLeftBlue = makeExtrudedSlab(makeRoundedRectShape(gx(-0.04), gy(0.72), gx(0.135) - gx(-0.04), gy(0.30) - gy(0.72), 0.32), 0.85, leftBlueMat);
  farLeftBlue.position.set(0, 0, -0.85);
  world.add(farLeftBlue);

  const farLeftLowerBlue = makeExtrudedSlab(makeRoundedRectShape(gx(-0.04), gy(0.93), gx(0.076) - gx(-0.04), gy(0.70) - gy(0.93), 0.18), 0.95, tealPillarMat);
  farLeftLowerBlue.position.set(0, 0, -0.4);
  world.add(farLeftLowerBlue);

  const emeraldStrip = makeExtrudedSlab(makeRoundedRectShape(gx(0.07), gy(0.93), gx(0.125) - gx(0.07), gy(0.70) - gy(0.93), 0.12), 0.85, emeraldMat);
  emeraldStrip.position.set(0, 0, -0.55);
  world.add(emeraldStrip);

  // Lower-left teal plinth directly under left saffron wedge (u=0.12..0.39, v=0.752..0.925)
  const lowLeftTeal = makeExtrudedSlab(makeRoundedRectShape(gx(0.12), gy(0.925), gx(0.39) - gx(0.12), gy(0.752) - gy(0.925), 0.24), 1.1, makeGlazeMat({
    color: '#2d6a85', colorTop: '#367c99', edgeColor: '#193b4d', edgeBleed: 0.34,
  }));
  lowLeftTeal.position.set(0, 0, 0.2);
  world.add(lowLeftTeal);

  // Center-low charcoal monolith under central yellow wedge (u=0.32..0.55, v=0.61..0.92)
  const centerDark = makeExtrudedSlab(makeRoundedRectShape(gx(0.32), gy(0.92), gx(0.55) - gx(0.32), gy(0.61) - gy(0.92), 0.2), 0.92, charcoalMat);
  centerDark.position.set(0, 0, -0.35);
  world.add(centerDark);

  // Twin pillars under lemon dome: Blue left (u=0.53..0.688, v=0.47..0.89), Curved Charcoal right (u=0.68..0.92, v=0.47..0.92)
  const rightBluePillar = makeExtrudedSlab(makeRoundedRectShape(gx(0.53), gy(0.89), gx(0.688) - gx(0.53), gy(0.47) - gy(0.89), 0.2), 1.08, tealPillarMat);
  rightBluePillar.position.set(0, 0, -0.1);
  world.add(rightBluePillar);

  const rightCharcoalShape = new THREE.Shape();
  rightCharcoalShape.moveTo(gx(0.68), gy(0.92));
  rightCharcoalShape.lineTo(gx(0.925), gy(0.92));
  rightCharcoalShape.quadraticCurveTo(gx(0.895), gy(0.72), gx(0.87), gy(0.52));
  rightCharcoalShape.quadraticCurveTo(gx(0.865), gy(0.472), gx(0.82), gy(0.47));
  rightCharcoalShape.lineTo(gx(0.695), gy(0.47));
  rightCharcoalShape.quadraticCurveTo(gx(0.68), gy(0.472), gx(0.68), gy(0.5));
  rightCharcoalShape.closePath();
  const rightCharcoalPillar = makeExtrudedSlab(rightCharcoalShape, 1.05, charcoalMat);
  rightCharcoalPillar.position.set(0, 0, -0.15);
  world.add(rightCharcoalPillar);

  // Emerald horizontal plinth bar (u=0.41..0.69, v=0.865..0.925)
  const lowerEmeraldBar = makeExtrudedSlab(makeRoundedRectShape(gx(0.41), gy(0.925), gx(0.69) - gx(0.41), gy(0.865) - gy(0.925), 0.14), 1.2, emeraldMat);
  lowerEmeraldBar.position.set(0, 0, 0.35);
  world.add(lowerEmeraldBar);

  // Far-right soft angled seafoam-teal wing (u=0.86..1.05, v=0.40..0.92)
  const farRightShape = new THREE.Shape();
  farRightShape.moveTo(gx(0.91), gy(0.92));
  farRightShape.lineTo(gx(1.06), gy(0.92));
  farRightShape.lineTo(gx(1.06), gy(0.395));
  farRightShape.lineTo(gx(0.96), gy(0.40));
  farRightShape.quadraticCurveTo(gx(0.855), gy(0.55), gx(0.875), gy(0.72));
  farRightShape.closePath();
  const farRightGlass = makeExtrudedSlab(farRightShape, 0.85, makeGlazeMat({
    color: '#2d6870', colorTop: '#568582', edgeColor: '#1d3c40', edgeBleed: 0.34, seafoamStreaks: 1.0,
  }));
  farRightGlass.position.set(0, 0, -0.45);
  world.add(farRightGlass);

  /* ---- Interactive Shiftable Monolith Puzzle ---- */
  const shiftables = [
    { mesh: leftYellow, mat: leftYellowMat, home: leftYellow.position.clone(), states: [0, 0.7, -0.45], idx: 0, name: 'Left Saffron Wedge' },
    { mesh: midYellow, mat: midYellowMat, home: midYellow.position.clone(), states: [0, 0.85, -0.35], idx: 0, name: 'Central Saffron Wedge' },
    { mesh: lemonDome, mat: domeMat, home: lemonDome.position.clone(), states: [0, 0.95, 0.45], idx: 0, name: 'Butter-Cream Dome' },
    { mesh: rightBluePillar, mat: tealPillarMat, home: rightBluePillar.position.clone(), states: [0, 0.55, -0.5], idx: 0, name: 'Indigo-Teal Pillar' },
  ];

  const glider = new THREE.Group();
  const outerRing = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.038, 12, 32), new THREE.MeshBasicMaterial({ color: '#181512' }));
  const innerDot = new THREE.Mesh(new THREE.CircleGeometry(0.15, 20), new THREE.MeshBasicMaterial({ color: '#fff3a8' }));
  glider.add(outerRing, innerDot);
  glider.position.set(gx(0.44), gy(0.5), 2.35);
  scene.add(glider);

  let resonanceCount = 0;
  let aligned = false;
  const targets = [
    { pos: new THREE.Vector3(gx(0.22), gy(0.62), 2.35), active: false },
    { pos: new THREE.Vector3(gx(0.44), gy(0.48), 2.35), active: false },
    { pos: new THREE.Vector3(gx(0.65), gy(0.40), 2.35), active: false },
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

  const postFrag = /* glsl */ `
    uniform sampler2D uColorTex;
    uniform sampler2D uFbm;
    varying vec2 vUv;

    void main() {
      vec3 c = texture2D(uColorTex, vUv).rgb;
      vec4 n = texture2D(uFbm, vUv * vec2(7.0, 5.0));

      c += (n.r - 0.5) * 0.018 + (n.a - 0.5) * 0.014;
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
    glider.position.x = THREE.MathUtils.clamp(glider.position.x + ax.x * dt * 6.2, -8.5, 8.5);
    glider.position.y = THREE.MathUtils.clamp(glider.position.y + ax.y * dt * 6.2, -4.6, 4.6);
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
    const lookX = captureMode ? -0.02 : THREE.MathUtils.clamp((glider.position.x + 1.0) * 0.14 + input.pointer.x * 0.45, -1, 1);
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
