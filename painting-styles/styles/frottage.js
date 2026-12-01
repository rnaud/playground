import * as THREE from 'three';
import {
  PainterlyPipeline,
  makeFbmTexture,
  makeGessoReliefTexture,
  mulberry32,
} from '../lib/common.js';

/**
 * Troweled Gesso Impasto & Collagraph / Frottage Print — "Frottage Flock"
 * Heavy off-white palette-knife gesso plaster canvas framing monumental nested
 * stamped clockwork-eyed birds, jagged feathered organic dry-brush wing fans,
 * weathered woodblock gear medallions, and distressed madder, indigo, verdigris
 * & charcoal soot ink rubbings catching the raised plaster relief.
 */
export function createDemo(api) {
  const { renderer, input, audio, setStatus, captureMode } = api;
  const rand = mulberry32(1932);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#ede5d2');

  const camera = new THREE.PerspectiveCamera(36, window.innerWidth / window.innerHeight, 0.2, 100);
  camera.position.set(0, 0.3, 15.2);

  const fbmTex = makeFbmTexture(256, 77);
  const gessoTex = makeGessoReliefTexture(512, 88);
  const sharedTime = { value: 0 };

  /* ---- Rich Weathered Woodblock & Dry-Brush Feather Collagraph Stamp Textures ---- */
  function makeClockworkHeadTex(seed = 1) {
    const r = mulberry32(seed);
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 512, 512);

    ctx.strokeStyle = 'rgba(18,15,14,0.95)';
    ctx.lineWidth = 10;
    ctx.beginPath(); ctx.arc(256, 256, 210, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(256, 256, 138, 0, Math.PI * 2); ctx.stroke();

    // Carved radial wheel spokes & triangular notches
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(256 + Math.cos(a) * 64, 256 + Math.sin(a) * 64);
      ctx.lineTo(256 + Math.cos(a) * 206, 256 + Math.sin(a) * 206);
      ctx.stroke();
      const a2 = a + Math.PI / 10;
      ctx.beginPath();
      ctx.moveTo(256 + Math.cos(a) * 138, 256 + Math.sin(a) * 138);
      ctx.lineTo(256 + Math.cos(a2) * 198, 256 + Math.sin(a2) * 198);
      ctx.stroke();
    }
    // Bold pale circular eye with dark pupil ring
    ctx.fillStyle = 'rgba(240,232,216,0.95)';
    ctx.beginPath(); ctx.arc(256, 256, 56, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(18,15,14,0.95)';
    ctx.lineWidth = 12;
    ctx.stroke();

    // Distressed dry-brush chalk speckles breaking up the ink
    ctx.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 180; i++) {
      ctx.beginPath();
      ctx.arc(r() * 512, r() * 512, 2 + r() * 8, 0, Math.PI * 2);
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  function makeFeatheredBodyStampTex(seed = 5) {
    const r = mulberry32(seed);
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 512, 512);

    // Dense overlapping organic feather striations & miniature nested medallions (NOT a big target bullseye!)
    ctx.strokeStyle = 'rgba(20,17,15,0.88)';
    for (let i = 0; i < 190; i++) {
      const x = r() * 512;
      const y = r() * 512;
      const len = 28 + r() * 88;
      const ang = -0.7 + r() * 1.4;
      ctx.lineWidth = 1.5 + r() * 4.5;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + Math.cos(ang) * len * 0.5, y + Math.sin(ang) * len * 0.5 - 12, x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      ctx.stroke();
    }

    // Scattered small stamped clockwork rosettes & ribbed fossil arches
    for (let w = 0; w < 6; w++) {
      const wx = 80 + r() * 352;
      const wy = 80 + r() * 352;
      const rad = 28 + r() * 46;
      ctx.lineWidth = 3.2;
      ctx.beginPath(); ctx.arc(wx, wy, rad, 0, Math.PI * 2); ctx.stroke();
      for (let s = 0; s < 8; s++) {
        const a = (s / 8) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(wx, wy);
        ctx.lineTo(wx + Math.cos(a) * rad, wy + Math.sin(a) * rad);
        ctx.stroke();
      }
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.needsUpdate = true;
    return tex;
  }

  // Organic jagged feathered wing alpha cutout (eliminates geometric circle silhouettes!)
  function makeFeatheredAlphaTex(seed = 11) {
    const r = mulberry32(seed);
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 512, 512);
    ctx.fillStyle = '#ffffff';
    // Organic cluster of radiating feathered plumes
    for (let i = 0; i < 34; i++) {
      const ang = (i / 34) * Math.PI * 2 + (r() - 0.5) * 0.25;
      const dist = 35 + r() * 115;
      const rx = 28 + r() * 56;
      const ry = 55 + r() * 78;
      ctx.save();
      ctx.translate(256 + Math.cos(ang) * dist, 256 + Math.sin(ang) * dist);
      ctx.rotate(ang);
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    // Organic feathered dry-brush bristle tapering along the perimeter (no round holes!)
    ctx.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 140; i++) {
      const a = r() * Math.PI * 2;
      const d = 165 + r() * 90;
      const x = 256 + Math.cos(a) * d;
      const y = 256 + Math.sin(a) * d;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(a + (r() - 0.5) * 0.4);
      ctx.beginPath();
      ctx.ellipse(0, 0, 18 + r() * 32, 3 + r() * 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  const headStampTex = makeClockworkHeadTex(19);
  const bodyStampTex = makeFeatheredBodyStampTex(27);

  /* ---- High-Contrast Dry-Brush Frottage Ink Over Troweled Gesso Shader ---- */
  function makeFrottageMat({
    inkColor = '#1e1c1b',
    accentColor = '#94222c',
    inkAmount = 0.92,
    stampTex = bodyStampTex,
    stampScale = 1.0,
    stampStrength = 0.85,
    alphaTex = null,
    doubleSide = false,
  }) {
    return new THREE.ShaderMaterial({
      transparent: !!alphaTex,
      side: doubleSide ? THREE.DoubleSide : THREE.FrontSide,
      uniforms: {
        uInk: { value: new THREE.Color(inkColor) },
        uAccent: { value: new THREE.Color(accentColor) },
        uGesso: { value: new THREE.Color('#efe7d5') },
        uInkAmt: { value: inkAmount },
        uStampScale: { value: stampScale },
        uStampStrength: { value: stampStrength },
        uGessoTex: { value: gessoTex },
        uStampTex: { value: stampTex },
        uFbm: { value: fbmTex },
        uAlphaTex: { value: alphaTex },
        uHasAlpha: { value: alphaTex ? 1.0 : 0.0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vNormal;
        varying vec3 vWorldPos;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uInk;
        uniform vec3 uAccent;
        uniform vec3 uGesso;
        uniform float uInkAmt;
        uniform float uStampScale;
        uniform float uStampStrength;
        uniform sampler2D uGessoTex;
        uniform sampler2D uStampTex;
        uniform sampler2D uFbm;
        uniform sampler2D uAlphaTex;
        uniform float uHasAlpha;
        varying vec3 vNormal;
        varying vec3 vWorldPos;
        varying vec2 vUv;

        void main() {
          if (uHasAlpha > 0.5) {
            float a = texture2D(uAlphaTex, vUv).a;
            if (a < 0.42) discard;
          }

          vec3 N = normalize(vNormal);
          vec3 L = normalize(vec3(-0.35, 0.75, 0.7));

          vec2 gUv = vWorldPos.xy * 0.16;
          float h = texture2D(uGessoTex, gUv).r;
          float hR = texture2D(uGessoTex, gUv + vec2(0.004, 0.0)).r;
          float hU = texture2D(uGessoTex, gUv + vec2(0.0, 0.004)).r;
          vec3 bumpN = normalize(N + vec3((h - hR) * 3.2, (h - hU) * 3.2, 0.0));
          float light = dot(bumpN, L) * 0.5 + 0.5;

          vec4 fbm = texture2D(uFbm, gUv * 2.8);
          vec4 stamp = texture2D(uStampTex, vUv * uStampScale);

          // Crisp dry-brush frottage: ink clings darkly to raised ridges & breaks chalky white in troughs!
          float dryRub = smoothstep(0.32, 0.74, h * 0.58 + fbm.r * 0.52);
          float stampMask = stamp.a * uStampStrength;

          vec3 pigment = mix(uInk, uAccent, smoothstep(0.36, 0.68, fbm.g));
          pigment = mix(pigment, vec3(0.08, 0.075, 0.075), stampMask * 0.9);

          float coverage = clamp((dryRub * 0.78 + stampMask * 0.65) * uInkAmt, 0.0, 0.96);
          vec3 gessoLit = uGesso * (0.88 + 0.22 * light);
          vec3 col = mix(gessoLit, pigment * (0.68 + 0.44 * light), coverage);

          vec3 V = normalize(cameraPosition - vWorldPos);
          float rim = pow(1.0 - max(dot(N, V), 0.0), 2.2);
          col = mix(col, uInk * 0.4, rim * 0.45 * uInkAmt);

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
  }

  /* ---- Heavy Troweled Ivory Gesso Plaster Backdrop ---- */
  const gessoBackdrop = new THREE.Mesh(
    new THREE.PlaneGeometry(34, 24),
    new THREE.ShaderMaterial({
      uniforms: { uGessoTex: { value: gessoTex }, uFbm: { value: fbmTex } },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uGessoTex;
        uniform sampler2D uFbm;
        varying vec2 vUv;
        void main() {
          vec2 gUv = vUv * vec2(2.8, 2.0);
          float h = texture2D(uGessoTex, gUv).r;
          float hR = texture2D(uGessoTex, gUv + vec2(0.003, 0.0)).r;
          float hU = texture2D(uGessoTex, gUv + vec2(0.0, 0.003)).r;
          vec3 n = normalize(vec3((h - hR) * 4.2, (h - hU) * 4.2, 1.0));
          float raking = dot(n, normalize(vec3(-0.4, 0.7, 0.6))) * 0.5 + 0.5;
          vec4 f = texture2D(uFbm, vUv * 4.5);
          vec3 base = vec3(0.935, 0.905, 0.835);
          gl_FragColor = vec4(base * (0.86 + 0.2 * raking) + (f.r - 0.5) * 0.035, 1.0);
        }
      `,
    })
  );
  gessoBackdrop.position.set(0, 0, -2.5);
  scene.add(gessoBackdrop);

  function createReliefBird({ inkColor, accentColor, inkAmount = 0.92, scale = 1.0, facing = 1 }) {
    const g = new THREE.Group();
    const mat = makeFrottageMat({
      inkColor,
      accentColor,
      inkAmount,
      stampTex: bodyStampTex,
      stampScale: 1.15,
      stampStrength: 0.85,
    });
    const wheelMat = makeFrottageMat({
      inkColor: '#241b19',
      accentColor: inkColor,
      inkAmount,
      stampTex: headStampTex,
      stampScale: 1.0,
      stampStrength: 1.0,
    });

    // Organic sculpted dove profile body
    const bodyShape = new THREE.Shape();
    bodyShape.moveTo(0, -1.9);
    bodyShape.bezierCurveTo(1.2, -1.4, 1.25, 0.45, 0.42, 1.48);
    bodyShape.lineTo(-0.42, 1.48);
    bodyShape.bezierCurveTo(-1.25, 0.3, -1.1, -1.5, 0, -1.9);

    const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
      depth: 0.42,
      bevelEnabled: true,
      bevelSize: 0.12,
      bevelThickness: 0.14,
      bevelSegments: 3,
    });
    bodyGeo.computeBoundingBox();
    const bb = bodyGeo.boundingBox;
    const pos = bodyGeo.attributes.position;
    const uv = bodyGeo.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, (pos.getX(i) - bb.min.x) / (bb.max.x - bb.min.x), (pos.getY(i) - bb.min.y) / (bb.max.y - bb.min.y));
    }
    g.add(new THREE.Mesh(bodyGeo, mat));

    // Clockwork spoked wheel head medallion (properly UV mapped on front face!)
    const headDisk = new THREE.Mesh(new THREE.CircleGeometry(0.76, 28), wheelMat);
    headDisk.position.set(0.05 * facing, 2.15, 0.56);
    const headBase = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.78, 0.48, 24), mat);
    headBase.rotation.x = Math.PI / 2;
    headBase.position.set(0.05 * facing, 2.15, 0.28);
    const headGroup = new THREE.Group();
    headGroup.position.set(0.05 * facing, 2.15, 0);
    headBase.position.set(0, 0, 0.28);
    headDisk.position.set(0, 0, 0.56);
    headGroup.add(headBase, headDisk);
    g.add(headGroup);

    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.72, 4), wheelMat);
    beak.rotation.z = -facing * (Math.PI / 2);
    beak.position.set(facing * 0.98, 2.15, 0.3);
    g.add(beak);

    // Jagged feathered spread wing cards
    const wingShape = new THREE.Shape();
    wingShape.moveTo(0, 0.2);
    wingShape.lineTo(-1.1, 1.55);
    wingShape.lineTo(-1.7, 1.15);
    wingShape.lineTo(-2.5, 1.45);
    wingShape.lineTo(-3.3, 0.45);
    wingShape.lineTo(-2.8, -0.2);
    wingShape.lineTo(-3.1, -0.75);
    wingShape.lineTo(-1.6, -1.05);
    wingShape.lineTo(0, -0.75);
    wingShape.closePath();

    const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
      depth: 0.22,
      bevelEnabled: true,
      bevelSize: 0.06,
      bevelThickness: 0.08,
      bevelSegments: 2,
    });
    const wingL = new THREE.Mesh(wingGeo, mat);
    wingL.position.set(-0.35, 0.5, -0.05);
    g.add(wingL);

    const wingR = new THREE.Mesh(wingGeo, makeFrottageMat({
      inkColor: accentColor,
      accentColor: inkColor,
      inkAmount,
      stampTex: bodyStampTex,
      stampScale: 1.25,
      stampStrength: 0.8,
    }));
    wingR.scale.x = -0.9;
    wingR.position.set(0.4, 0.6, -0.1);
    g.add(wingR);

    g.scale.setScalar(scale);
    g.userData = { mat, wheelMat, head: headGroup, wingL, wingR, inkAmt: inkAmount };
    return g;
  }

  const reliefWorld = new THREE.Group();
  scene.add(reliefWorld);

  // Monumental central charcoal & madder-crimson collagraph bird!
  const heroBird = createReliefBird({
    inkColor: '#1f1d1c',
    accentColor: '#91222b',
    inkAmount: 0.96,
    scale: 1.42,
    facing: 1,
  });
  heroBird.position.set(-0.55, 0.5, -0.45);
  reliefWorld.add(heroBird);

  // Organic jagged feathered dry-brush plumage washes (Cobalt lower-left, Terracotta upper-right, Verdigris lower-right!)
  const indigoPlume = new THREE.Mesh(
    new THREE.PlaneGeometry(6.8, 7.6),
    makeFrottageMat({
      inkColor: '#243c7a',
      accentColor: '#1a1919',
      inkAmount: 0.94,
      stampTex: bodyStampTex,
      stampScale: 1.7,
      alphaTex: makeFeatheredAlphaTex(31),
      doubleSide: true,
    })
  );
  indigoPlume.position.set(-4.3, -2.15, -1.1);
  reliefWorld.add(indigoPlume);

  const terracottaFan = new THREE.Mesh(
    new THREE.PlaneGeometry(6.4, 5.8),
    makeFrottageMat({
      inkColor: '#ab462e',
      accentColor: '#8c1e28',
      inkAmount: 0.92,
      stampTex: bodyStampTex,
      stampScale: 1.6,
      alphaTex: makeFeatheredAlphaTex(32),
      doubleSide: true,
    })
  );
  terracottaFan.position.set(3.2, 2.0, -1.2);
  reliefWorld.add(terracottaFan);

  const verdigrisPlume = new THREE.Mesh(
    new THREE.PlaneGeometry(6.2, 6.2),
    makeFrottageMat({
      inkColor: '#3d6e3a',
      accentColor: '#91222b',
      inkAmount: 0.92,
      stampTex: bodyStampTex,
      stampScale: 1.5,
      alphaTex: makeFeatheredAlphaTex(33),
      doubleSide: true,
    })
  );
  verdigrisPlume.position.set(4.1, -1.45, -1.0);
  reliefWorld.add(verdigrisPlume);

  /* ---- 7 Nested Collagraph Birds & Clockwork Wheels ---- */
  const nestDefs = [
    { x: -4.2, y: 0.4, z: -0.2, s: 0.58, f: 1, ink: '#1d1b1a', acc: '#8c2029', name: 'Charcoal Wing Wheel' },
    { x: -3.2, y: -2.1, z: -0.1, s: 0.52, f: 1, ink: '#264182', acc: '#1a1918', name: 'Cobalt Dove' },
    { x: 2.3, y: -0.9, z: -0.05, s: 0.5, f: -1, ink: '#941f29', acc: '#523b2e', name: 'Madder Nestling' },
    { x: 3.9, y: 0.7, z: -0.15, s: 0.62, f: -1, ink: '#294034', acc: '#ab4a32', name: 'Verdigris Owl-Wheel' },
    { x: 1.4, y: -3.1, z: -0.05, s: 0.46, f: 1, ink: '#961e28', acc: '#ab4b34', name: 'Crimson Medallion' },
    { x: -1.4, y: -2.9, z: -0.1, s: 0.48, f: -1, ink: '#3d703b', acc: '#221f1d', name: 'Moss Sprout Bird' },
    { x: 4.5, y: 3.0, z: -0.25, s: 0.54, f: -1, ink: '#5e3d2d', acc: '#a84a32', name: 'Umber Crest Bird' },
  ];

  const nestedNodes = nestDefs.map((d, idx) => {
    const initInk = captureMode ? 0.94 : 0.22;
    const b = createReliefBird({ inkColor: d.ink, accentColor: d.acc, inkAmount: initInk, scale: d.s, facing: d.f });
    b.position.set(d.x, d.y, d.z);
    reliefWorld.add(b);
    return {
      group: b,
      targetInk: initInk,
      awake: captureMode,
      name: d.name,
      pitch: 330 * Math.pow(1.12246, idx),
      phase: idx * 1.1,
    };
  });

  const playerBird = createReliefBird({ inkColor: '#8c2028', accentColor: '#1c1a19', inkAmount: 0.96, scale: 0.34, facing: 1 });
  playerBird.position.set(0.8, 0.8, 2.2);
  scene.add(playerBird);
  if (captureMode) playerBird.visible = false;

  const companions = [];
  let awakeCount = captureMode ? nestDefs.length : 0;
  let pulsePower = 0;
  let orbitYaw = 0;
  let orbitPitch = 0;

  function awakenNode(node) {
    if (node.awake) return;
    node.awake = true;
    node.targetInk = 0.96;
    awakeCount++;
    audio.chord([node.pitch, node.pitch * 1.25, node.pitch * 1.5], 0.65, 'triangle', 0.055);

    const mini = createReliefBird({
      inkColor: node.group.userData.mat.uniforms.uInk.value.getStyle(),
      accentColor: '#1f1c1a',
      inkAmount: 0.95,
      scale: 0.18,
      facing: 1,
    });
    mini.position.copy(node.group.position).setZ(1.9);
    mini.userData.orbitAngle = Math.random() * Math.PI * 2;
    mini.userData.orbitRad = 0.9 + Math.random() * 0.9;
    scene.add(mini);
    companions.push(mini);

    setStatus(awakeCount === nestedNodes.length
      ? 'Complete Collagraph! All 7 nested clockwork birds inked & circling'
      : `Inked ${node.name} (${awakeCount}/${nestedNodes.length}) · Glide & Space to rub remaining plaster`);
  }

  function triggerInkPulse() {
    pulsePower = 1.0;
    audio.chime(440, 0.35, 'triangle', 0.055);
    for (const n of nestedNodes) {
      if (!n.awake && playerBird.position.distanceTo(new THREE.Vector3(n.group.position.x, n.group.position.y, playerBird.position.z)) < 2.6) {
        awakenNode(n);
      }
    }
  }

  input.onAction = triggerInkPulse;
  const raycaster = new THREE.Raycaster();
  const frontPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -2.2);
  input.onClick = (ndc) => {
    raycaster.setFromCamera(ndc, camera);
    const pt = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(frontPlane, pt)) {
      playerBird.position.x = THREE.MathUtils.clamp(pt.x, -5.6, 5.6);
      playerBird.position.y = THREE.MathUtils.clamp(pt.y, -3.8, 3.8);
      triggerInkPulse();
    }
  };

  setStatus('Glide over pale plaster birds (WASD) & Space or Click to rub collagraph ink across the gesso');

  const postFrag = /* glsl */ `
    uniform sampler2D uColorTex;
    uniform sampler2D uGessoTex;
    uniform sampler2D uFbm;
    varying vec2 vUv;

    void main() {
      vec3 c = texture2D(uColorTex, vUv).rgb;
      float h = texture2D(uGessoTex, vUv * vec2(3.4, 2.4)).r;
      float hR = texture2D(uGessoTex, vUv * vec2(3.4, 2.4) + vec2(0.0025, 0.0)).r;
      float relief = (h - hR) * 1.45;
      vec4 f = texture2D(uFbm, vUv * vec2(10.0, 7.5));

      c += relief * 0.08 + (f.a - 0.5) * 0.032;

      float edgeY = min(vUv.y, 1.0 - vUv.y);
      float gilt = smoothstep(0.015, 0.009, edgeY);
      vec3 giltCol = mix(vec3(0.45, 0.35, 0.16), vec3(0.76, 0.62, 0.28), f.r);
      c = mix(c, giltCol, gilt * 0.85);

      gl_FragColor = vec4(c, 1.0);
    }
  `;

  const pipeline = new PainterlyPipeline(renderer, scene, camera, postFrag, {
    uGessoTex: { value: gessoTex },
    uFbm: { value: fbmTex },
  });

  function update(dt, elapsed) {
    sharedTime.value = elapsed;
    pulsePower = Math.max(0, pulsePower - dt * 2.2);

    const drag = input.consumeDrag();
    orbitYaw = THREE.MathUtils.clamp(orbitYaw - drag.dx * 0.004, -0.5, 0.5);
    orbitPitch = THREE.MathUtils.clamp(orbitPitch + drag.dy * 0.0035, -0.32, 0.32);

    const ax = input.axis();
    playerBird.position.x = THREE.MathUtils.clamp(playerBird.position.x + ax.x * dt * 6.0, -5.8, 5.8);
    playerBird.position.y = THREE.MathUtils.clamp(playerBird.position.y + ax.y * dt * 6.0, -3.9, 3.9);
    playerBird.position.z = 2.1 + Math.sin(elapsed * 2.4) * 0.18;
    if (Math.abs(ax.x) > 0.05) playerBird.scale.x = (ax.x >= 0 ? 1 : -1) * 0.34;

    const flap = Math.sin(elapsed * (7.5 + pulsePower * 10.0)) * 0.28;
    playerBird.userData.wingL.rotation.y = flap;
    playerBird.userData.wingR.rotation.y = -flap;
    playerBird.userData.head.rotation.z = -elapsed * 1.2;

    heroBird.userData.head.rotation.z = -elapsed * 0.25;
    heroBird.userData.wingL.rotation.y = Math.sin(elapsed * 0.9) * 0.05;
    heroBird.userData.wingR.rotation.y = -Math.sin(elapsed * 0.9) * 0.05;

    for (const n of nestedNodes) {
      if (!n.awake && Math.hypot(playerBird.position.x - n.group.position.x, playerBird.position.y - n.group.position.y) < 1.35) {
        awakenNode(n);
      }
      const next = THREE.MathUtils.lerp(n.group.userData.mat.uniforms.uInkAmt.value, n.targetInk, Math.min(1, dt * 4.5));
      n.group.userData.mat.uniforms.uInkAmt.value = next;
      n.group.userData.wheelMat.uniforms.uInkAmt.value = next;
      if (n.awake) {
        n.group.userData.head.rotation.z = -elapsed * (0.4 + n.phase * 0.08);
        n.group.userData.wingL.rotation.y = Math.sin(elapsed * 2.0 + n.phase) * 0.12;
      }
    }

    for (let i = 0; i < companions.length; i++) {
      const m = companions[i];
      const a = m.userData.orbitAngle + elapsed * (1.2 + i * 0.12);
      m.position.x = THREE.MathUtils.lerp(m.position.x, playerBird.position.x + Math.cos(a) * m.userData.orbitRad, dt * 4);
      m.position.y = THREE.MathUtils.lerp(m.position.y, playerBird.position.y + Math.sin(a) * m.userData.orbitRad * 0.65, dt * 4);
      m.userData.wingL.rotation.y = Math.sin(elapsed * 9 + i) * 0.32;
      m.userData.wingR.rotation.y = -Math.sin(elapsed * 9 + i) * 0.32;
    }

    const dist = 14.6;
    const cx = captureMode ? 0 : Math.sin(orbitYaw) * dist;
    const cy = captureMode ? 0.2 : 0.2 + Math.sin(orbitPitch) * dist * 0.45;
    const cz = captureMode ? dist : Math.cos(orbitYaw) * dist;
    camera.position.lerp(new THREE.Vector3(cx, cy, cz), captureMode ? 1 : Math.min(1, dt * 6));
    camera.lookAt(0, 0.1, -0.5);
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
