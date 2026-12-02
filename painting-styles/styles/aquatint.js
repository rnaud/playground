import * as THREE from 'three';
import {
  GLSL_NOISE,
  PainterlyPipeline,
  addOutlinedMesh,
  fitHeroCamZ,
  makeFbmTexture,
  makeInkOutlineMat,
  mulberry32,
} from '../lib/common.js';

/**
 * Yoshitomo Nara Intaglio Print — Etching, Aquatint & Drypoint ("Aquatint Sky")
 * 100% True 3D sculpted Nara head, 3D collar/dress/button & 3D extruded beveled cross-bandages
 * framed at native portrait plate aspect (0.74 -> 592x800, world W=7.4, H=10.0).
 */
export function createDemo(api) {
  const { renderer, input, audio, setStatus, captureMode } = api;
  const rand = mulberry32(2002);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#7cb5c8');

  const FOV = 34;
  const ASPECT = 0.74;
  const H = 10.0;
  const W = H * ASPECT; // 7.4
  const HERO_Z = fitHeroCamZ(H, ASPECT, ASPECT, FOV, 1.0);

  const camera = new THREE.PerspectiveCamera(FOV, window.innerWidth / window.innerHeight, 0.2, 80);
  const fbmTex = makeFbmTexture(256, 2002);
  const sharedTime = { value: 0 };

  const uvToWorld = (u, v, z = 0) => {
    const p = (HERO_Z - z) / HERO_Z;
    return new THREE.Vector3((u - 0.5) * W * p, (0.5 - v) * H * p, z);
  };

  function makeEtchingMat({
    color = '#ffffff',
    mapTex = null,
    stipple = 0.14,
    outlineWidth = 0.0,
    transparent = false,
  }) {
    return new THREE.ShaderMaterial({
      transparent,
      depthWrite: !transparent,
      uniforms: {
        uColor: { value: new THREE.Color(color) },
        uMap: { value: mapTex },
        uHasMap: { value: mapTex ? 1.0 : 0.0 },
        uStipple: { value: stipple },
        uOutlineW: { value: outlineWidth },
        uFbm: { value: fbmTex },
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
        uniform vec3 uColor;
        uniform sampler2D uMap;
        uniform float uHasMap;
        uniform float uStipple;
        uniform float uOutlineW;
        uniform sampler2D uFbm;
        varying vec3 vNormal;
        varying vec3 vWorldPos;
        varying vec2 vUv;

        void main() {
          vec4 s = vec4(uColor, 1.0);
          if (uHasMap > 0.5) {
            s = texture2D(uMap, vUv);
            if (s.a < 0.12) discard;
            s.rgb *= uColor;
          }
          vec3 N = normalize(vNormal);
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 L = normalize(vec3(0.0, 0.35, 0.95));

          float ndl = dot(N, L) * 0.5 + 0.5;
          vec3 col = s.rgb * mix(0.95, 1.02, smoothstep(0.15, 0.85, ndl));

          float rosin = texture2D(uFbm, gl_FragCoord.xy * 0.022).a;
          col = mix(col, col * 0.88, (1.0 - rosin) * uStipple);

          if (uOutlineW > 0.01) {
            float rim = 1.0 - max(dot(N, V), 0.0);
            float n = texture2D(uFbm, vWorldPos.xy * 8.0).r;
            float line = smoothstep(0.78 - uOutlineW + (n - 0.5) * 0.04, 0.88 + (n - 0.5) * 0.03, rim);
            col = mix(col, vec3(0.14, 0.12, 0.11), line * 0.85);
          }

          gl_FragColor = vec4(col, s.a);
        }
      `,
    });
  }

  const drypointHull = makeInkOutlineMat({ color: '#221a15', thickness: 0.045, wobble: 0.18 });
  const drypointThin = makeInkOutlineMat({ color: '#221a15', thickness: 0.032, wobble: 0.15 });

  /* ---- 1. Cerulean-to-Seafoam Rosin Aquatint Sky Plate ---- */
  const skyPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 28),
    new THREE.ShaderMaterial({
      uniforms: { uFbm: { value: fbmTex }, uTime: sharedTime },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        ${GLSL_NOISE}
        uniform sampler2D uFbm;
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          vec4 n1 = texture2D(uFbm, vUv * vec2(2.8, 3.2));
          vec4 n2 = texture2D(uFbm, vUv * vec2(14.0, 16.0));
          vec4 n3 = texture2D(uFbm, vUv * vec2(36.0, 42.0));

          vec3 topCerulean = vec3(0.24, 0.56, 0.74);
          vec3 midAqua = vec3(0.50, 0.71, 0.76);
          vec3 lowMist = vec3(0.71, 0.81, 0.78);

          float gy = clamp(vUv.y + (n1.r - 0.5) * 0.05, 0.0, 1.0);
          vec3 col = mix(lowMist, midAqua, smoothstep(0.18, 0.56, gy));
          col = mix(col, topCerulean, smoothstep(0.48, 0.86, gy));

          col += (n3.a - 0.5) * 0.058 + (n2.r - 0.5) * 0.036;

          // Authentic aquatint open-bite dust clusters
          float cluster = smoothstep(0.45, 0.82, fbm(vUv * vec2(6.5, 7.5) + vec2(1.2, 3.4)));
          float speck = smoothstep(0.93, 0.985, n3.a * (0.72 + cluster * 0.45));
          float speckBig = smoothstep(0.965, 0.995, n2.a * cluster);
          col = mix(col, vec3(0.14, 0.17, 0.19), clamp(speck * 0.68 + speckBig * 0.72, 0.0, 1.0));

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
  );
  skyPlane.position.set(0, 0, -6.5);
  scene.add(skyPlane);

  /* ---- 2. Copperplate Etched & Rosin-Stippled Nara Face/Hair Canvas Mapped Onto 3D Sculpted Head ---- */
  const CW = 1536;
  const CH = 768;
  const baseLayer = document.createElement('canvas');
  baseLayer.width = CW;
  baseLayer.height = CH;
  const bctx = baseLayer.getContext('2d');

  // Powdery blush-cream porcelain skin
  const skinGrad = bctx.createLinearGradient(0, 260, 0, 680);
  skinGrad.addColorStop(0, '#edd4c4');
  skinGrad.addColorStop(0.68, '#e8c9b7');
  skinGrad.addColorStop(1, '#d8b6a4');
  bctx.fillStyle = skinGrad;
  bctx.fillRect(0, 0, CW, CH);

  // Fine rosin stipple across face & denser along cheeks/chin
  for (let i = 0; i < 5400; i++) {
    const x = 400 + rand() * 736;
    const y = 300 + rand() * 380;
    const chinBoost = y > 515 ? 1.85 : 0.85;
    bctx.fillStyle = `rgba(52, 38, 32, ${(0.03 + rand() * 0.08) * chinBoost})`;
    bctx.fillRect(x, y, 1.1 + rand() * 1.3, 1.1 + rand() * 1.3);
  }

  // Faint nose-bridge smudge
  const midSmudge = bctx.createRadialGradient(CW * 0.5, 444, 4, CW * 0.5, 444, 26);
  midSmudge.addColorStop(0, 'rgba(92, 78, 74, 0.24)');
  midSmudge.addColorStop(1, 'rgba(92, 78, 74, 0)');
  bctx.fillStyle = midSmudge;
  bctx.beginPath(); bctx.arc(CW * 0.5, 444, 26, 0, Math.PI * 2); bctx.fill();

  // Delicate lower-cheek freckles
  for (let i = 0; i < 64; i++) {
    const side = i < 44 ? -1 : 1;
    const fx = CW * 0.5 + side * (115 + rand() * 145);
    const fy = 492 + (rand() - 0.12) * 112;
    bctx.fillStyle = `rgba(34, 24, 18, ${0.28 + rand() * 0.48})`;
    bctx.beginPath(); bctx.arc(fx, fy, 1.1 + rand() * 2.1, 0, Math.PI * 2); bctx.fill();
  }

  const chinShade = bctx.createLinearGradient(0, 580, 0, 675);
  chinShade.addColorStop(0, 'rgba(58, 46, 42, 0)');
  chinShade.addColorStop(1, 'rgba(58, 46, 42, 0.26)');
  bctx.fillStyle = chinShade;
  bctx.fillRect(420, 580, 696, 95);

  // Soft feathery wavy Nara bangs & thick side-framing golden-sienna bob hair
  const drawBangOutline = (ctx) => {
    ctx.bezierCurveTo(1042, 540, 1022, 430, 978, 362);
    ctx.quadraticCurveTo(958, 374, 938, 344);
    ctx.quadraticCurveTo(914, 362, 888, 332);
    ctx.quadraticCurveTo(862, 346, 836, 322);
    ctx.quadraticCurveTo(806, 338, 774, 316);
    ctx.quadraticCurveTo(744, 334, 714, 318);
    ctx.quadraticCurveTo(682, 340, 654, 324);
    ctx.quadraticCurveTo(626, 348, 598, 336);
    ctx.quadraticCurveTo(574, 366, 554, 356);
    ctx.bezierCurveTo(514, 428, 494, 540, 488, 578);
  };

  bctx.save();
  bctx.beginPath();
  bctx.moveTo(0, 0); bctx.lineTo(CW, 0); bctx.lineTo(CW, 595); bctx.lineTo(1048, 578);
  drawBangOutline(bctx);
  bctx.lineTo(0, 595); bctx.closePath();

  const hairGrad = bctx.createLinearGradient(0, 80, 0, 540);
  hairGrad.addColorStop(0, '#d88b3a');
  hairGrad.addColorStop(0.55, '#c47224');
  hairGrad.addColorStop(1, '#aa5b19');
  bctx.fillStyle = hairGrad;
  bctx.fill();
  bctx.clip();

  for (let i = 0; i < 13000; i++) {
    const hx = rand() * CW;
    const hy = rand() * 595;
    const sz = 1.4 + rand() * 4.4;
    const roll = rand();
    bctx.fillStyle = roll < 0.45
      ? `rgba(112, 46, 10, ${0.32 + rand() * 0.46})`
      : roll < 0.78
      ? `rgba(244, 186, 98, ${0.32 + rand() * 0.42})`
      : `rgba(48, 22, 8, ${0.26 + rand() * 0.4})`;
    bctx.fillRect(hx, hy, sz, sz * (0.7 + rand() * 0.6));
  }
  bctx.strokeStyle = 'rgba(24, 16, 11, 0.88)';
  bctx.lineCap = 'round';
  for (let i = 0; i < 48; i++) {
    const sx = 620 + (i / 48) * 295 + (rand() - 0.5) * 14;
    const sy = 175 + (rand() - 0.5) * 44;
    bctx.lineWidth = 1.5 + rand() * 2.0;
    bctx.beginPath();
    bctx.moveTo(sx, sy);
    bctx.quadraticCurveTo(sx + (rand() - 0.5) * 14, sy + 18, sx + (rand() - 0.5) * 22, sy + 26 + rand() * 24);
    bctx.stroke();
  }
  bctx.restore();

  bctx.strokeStyle = '#221812';
  bctx.lineWidth = 2.8;
  bctx.lineJoin = 'round';
  bctx.beginPath();
  bctx.moveTo(1048, 578);
  drawBangOutline(bctx);
  bctx.stroke();

  const faceCanvas = document.createElement('canvas');
  faceCanvas.width = CW;
  faceCanvas.height = CH;
  const fctx = faceCanvas.getContext('2d');
  const faceTex = new THREE.CanvasTexture(faceCanvas);
  faceTex.colorSpace = THREE.SRGBColorSpace;

  function redrawFace(lookX, lookY, blink, mood) {
    fctx.drawImage(baseLayer, 0, 0);

    const eyes = [
      { cx: 616, cy: 454, flip: -1 },
      { cx: 920, cy: 454, flip: 1 },
    ];
    for (const e of eyes) {
      const rx = 56;
      const openH = Math.max(2, (26 - mood * 4) * (1 - blink));
      fctx.save();
      fctx.beginPath();
      fctx.moveTo(e.cx - rx, e.cy + 2);
      fctx.quadraticCurveTo(e.cx - e.flip * 5, e.cy - openH * 1.45, e.cx + rx, e.cy + 1);
      fctx.quadraticCurveTo(e.cx, e.cy + openH * 1.15, e.cx - rx, e.cy + 2);
      fctx.closePath();
      fctx.fillStyle = '#f2eae0';
      fctx.fill();
      fctx.clip();

      const ix = e.cx + lookX * 16;
      const iy = e.cy + lookY * 7 + 1;
      const ir = 28;
      const ig = fctx.createRadialGradient(ix, iy, 5, ix, iy, ir);
      ig.addColorStop(0, '#3a4218');
      ig.addColorStop(0.65, '#59632b');
      ig.addColorStop(1, '#262b11');
      fctx.fillStyle = ig;
      fctx.beginPath(); fctx.arc(ix, iy, ir, 0, Math.PI * 2); fctx.fill();

      fctx.fillStyle = '#141210';
      fctx.beginPath(); fctx.arc(ix, iy, 13, 0, Math.PI * 2); fctx.fill();
      fctx.fillStyle = '#faf6ee';
      fctx.beginPath(); fctx.ellipse(ix - 8, iy - 5, 4.8, 3.6, -0.25, 0, Math.PI * 2); fctx.fill();
      fctx.restore();

      fctx.strokeStyle = '#1a1512';
      fctx.lineWidth = 4.8;
      fctx.lineCap = 'round';
      fctx.beginPath();
      fctx.moveTo(e.cx - rx - 3, e.cy + 2);
      fctx.quadraticCurveTo(e.cx - e.flip * 5, e.cy - openH * 1.45, e.cx + rx + 3, e.cy + 1);
      fctx.stroke();

      fctx.lineWidth = 2.4;
      fctx.beginPath();
      fctx.moveTo(e.cx - rx + 4, e.cy + 3);
      fctx.quadraticCurveTo(e.cx, e.cy + openH * 1.15, e.cx + rx - 4, e.cy + 2);
      fctx.stroke();

      fctx.lineWidth = 1.6;
      fctx.beginPath();
      fctx.moveTo(e.cx - rx * 0.78, e.cy - openH * 0.9 - 8);
      fctx.quadraticCurveTo(e.cx, e.cy - openH * 1.45 - 9, e.cx + rx * 0.78, e.cy - openH * 0.9 - 8);
      fctx.stroke();

      fctx.lineWidth = 2.0;
      for (let l = 0; l < 7; l++) {
        const t = l / 6;
        const lx = e.cx + e.flip * (rx * (-0.05 + t * 1.0));
        const ly = e.cy - openH * (1.15 - t * 0.85);
        fctx.beginPath();
        fctx.moveTo(lx, ly);
        fctx.lineTo(lx + e.flip * (10 + t * 12), ly - 12 + t * 6);
        fctx.stroke();
      }
    }

    // Wide-spaced small nostrils & deadpan straight horizontal mouth
    fctx.fillStyle = '#1b1613';
    fctx.beginPath(); fctx.ellipse(CW * 0.5 - 38, 524, 8.2, 4.4, -0.2, 0, Math.PI * 2); fctx.fill();
    fctx.beginPath(); fctx.ellipse(CW * 0.5 + 38, 524, 8.2, 4.4, 0.2, 0, Math.PI * 2); fctx.fill();

    fctx.strokeStyle = '#1b1613';
    fctx.lineWidth = 5.4;
    fctx.lineCap = 'round';
    fctx.beginPath();
    const smirk = mood > 0.5 ? -10 : 0;
    fctx.moveTo(CW * 0.5 - 94, 574);
    fctx.quadraticCurveTo(CW * 0.5, 577 - smirk * 0.4, CW * 0.5 + 94, 572 + smirk);
    fctx.stroke();

    const mouthSmudge = fctx.createRadialGradient(CW * 0.5 + 102, 584, 2, CW * 0.5 + 102, 584, 18);
    mouthSmudge.addColorStop(0, 'rgba(55, 45, 40, 0.38)');
    mouthSmudge.addColorStop(1, 'rgba(55, 45, 40, 0)');
    fctx.fillStyle = mouthSmudge;
    fctx.beginPath(); fctx.arc(CW * 0.5 + 102, 584, 18, 0, Math.PI * 2); fctx.fill();

    fctx.save();
    fctx.translate(CW * 0.5 + 184, 536);
    fctx.rotate(-0.08);
    for (const ang of [-0.74, 0.80]) {
      fctx.save();
      fctx.rotate(ang);
      fctx.fillStyle = '#eed9c8';
      fctx.strokeStyle = '#1d1714';
      fctx.lineWidth = 3.2;
      fctx.beginPath(); fctx.rect(-56, -18, 112, 36); fctx.fill(); fctx.stroke();
      fctx.restore();
    }
    fctx.restore();
    faceTex.needsUpdate = true;
  }
  redrawFace(0, 0, 0, 0);

  /* ---- 3. True 3D Sculpted Portrait-Aspect Nara Head, Dress, Collar & Button ---- */
  const girl = new THREE.Group();
  girl.position.copy(uvToWorld(0.515, 0.88, 0.0));
  scene.add(girl);

  const headGeo = new THREE.SphereGeometry(2.45, 56, 40);
  headGeo.rotateY(-Math.PI / 2);
  const hp = headGeo.attributes.position;
  for (let i = 0; i < hp.count; i++) {
    let x = hp.getX(i), y = hp.getY(i), z = hp.getZ(i);
    const ny = y / 2.45;
    // Exact portrait Nara silhouette: broad round dome + plump low baby cheeks + soft flat chin!
    const domeShoulder = Math.exp(-Math.pow((ny - 0.50) * 2.1, 2)) * 0.08;
    const cheekBulge = Math.exp(-Math.pow((ny + 0.42) * 1.9, 2)) * 0.16;
    const jawFill = Math.max(0, -ny - 0.44) * 0.14;
    x *= 0.80 + domeShoulder + cheekBulge + jawFill;
    y *= 1.15;
    z *= 0.74;
    if (ny < -0.76) y += (-0.76 - ny) * 0.32;
    hp.setXYZ(i, x, y, z);
  }
  headGeo.computeVertexNormals();

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 2.86, 0);
  girl.add(headGroup);

  addOutlinedMesh(
    headGroup,
    headGeo,
    makeEtchingMat({ color: '#ffffff', mapTex: faceTex, stipple: 0.08, outlineWidth: 0.0 }),
    drypointHull
  );

  // 3D Crimson-Red Dress, Rounded Ivory Peter Pan Collar & Centered Mustard Button
  const dress = addOutlinedMesh(
    girl,
    new THREE.CylinderGeometry(1.06, 1.85, 2.5, 28),
    makeEtchingMat({ color: '#d42c2c', stipple: 0.22 }),
    drypointHull
  );
  dress.position.set(0, -0.75, -0.15);
  dress.scale.set(1.0, 1.0, 0.58);

  const collarMat = makeEtchingMat({ color: '#f0dfd0', stipple: 0.14 });
  for (const side of [-1, 1]) {
    const flap = addOutlinedMesh(girl, new THREE.SphereGeometry(0.72, 18, 12), collarMat, drypointThin);
    flap.scale.set(1.18, 0.38, 0.54);
    flap.position.set(side * 0.56, 0.15, 0.48);
    flap.rotation.z = -side * 0.18;
  }

  const button = addOutlinedMesh(
    girl,
    new THREE.CylinderGeometry(0.28, 0.28, 0.12, 20),
    makeEtchingMat({ color: '#ebb01e', stipple: 0.14 }),
    drypointThin
  );
  button.rotation.x = Math.PI / 2;
  button.position.set(-0.04, -0.56, 0.94);

  /* ---- 4. True 3D Extruded Beveled Cross-Bandages Floating in Sky Space ---- */
  const tapeMat = makeEtchingMat({ color: '#ebd7c6', stipple: 0.14 });
  function makeBandage3D(scale = 1.0) {
    const g = new THREE.Group();
    const stripA = addOutlinedMesh(g, new THREE.BoxGeometry(1.18, 0.42, 0.08), tapeMat, drypointThin);
    stripA.rotation.z = -0.06;
    const stripB = addOutlinedMesh(g, new THREE.BoxGeometry(0.48, 1.28, 0.09), tapeMat, drypointThin);
    stripB.position.z = 0.04;
    stripB.rotation.z = -0.09;
    g.scale.setScalar(scale);
    return g;
  }

  const bandages = [];
  const initBandages = [
    { u: 0.125, v: 0.315, z: -0.4, s: 0.95, rot: -0.92 },
    { u: 0.815, v: 0.120, z: -0.3, s: 1.32, rot: -0.22 },
  ];
  for (const b of initBandages) {
    const m = makeBandage3D(b.s);
    const wp = uvToWorld(b.u, b.v, b.z);
    m.position.copy(wp);
    m.rotation.z = b.rot;
    m.userData = { home: wp.clone(), phase: rand() * 6.28, spin: (rand() - 0.5) * 0.25 };
    scene.add(m);
    bandages.push(m);
  }

  const catcher = new THREE.Group();
  catcher.add(
    new THREE.Mesh(new THREE.RingGeometry(0.18, 0.23, 20), new THREE.MeshBasicMaterial({ color: '#1b1613', side: THREE.DoubleSide })),
    new THREE.Mesh(new THREE.CircleGeometry(0.08, 16), new THREE.MeshBasicMaterial({ color: '#f2e0ce' }))
  );
  catcher.position.set(-1.2, 2.0, 1.5);
  scene.add(catcher);
  if (captureMode) catcher.visible = false;

  let caughtCount = 0;
  let mood = 0;
  let moodTimer = 0;
  let blinkTimer = 2.8;
  let blinkAmt = 0;
  let yaw = 0;
  let curAspect = window.innerWidth / window.innerHeight;

  function catchOrFloat(targetPos = null) {
    let hitAny = false;
    const refPos = targetPos || catcher.position;
    for (const b of bandages) {
      if (Math.hypot(b.position.x - refPos.x, b.position.y - refPos.y) < 1.3) {
        hitAny = true;
        caughtCount++;
        mood = caughtCount % 2 === 0 ? 1.0 : 0.65;
        moodTimer = 2.4;
        blinkAmt = 1.0;
        b.userData.pop = 1.0;
        b.userData.home.copy(uvToWorld(0.12 + rand() * 0.76, 0.1 + rand() * 0.35, -0.4));
        audio.chord([523.25, 659.25, 783.99], 0.5, 'sine', 0.05);
        setStatus(`Caught ${caughtCount} 3D bandage${caughtCount === 1 ? '' : 's'} · Watch her olive eyes!`);
        break;
      }
    }
    if (!hitAny) {
      const m = makeBandage3D(0.72 + rand() * 0.35);
      m.position.set(refPos.x, refPos.y, -0.35);
      m.rotation.z = (rand() - 0.5) * 1.2;
      m.userData = { home: m.position.clone(), phase: rand() * 6.28, pop: 1.0, spin: (rand() - 0.5) * 0.3 };
      scene.add(m);
      bandages.push(m);
      if (bandages.length > 10) scene.remove(bandages.shift());
      audio.chime(620, 0.3, 'triangle', 0.05);
      setStatus(`Floated a new 3D drypoint bandage (${bandages.length} drifting in the aquatint sky)`);
    }
  }

  input.onAction = () => catchOrFloat();
  const raycaster = new THREE.Raycaster();
  const skyHitPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0.35);
  input.onClick = (ndc) => {
    raycaster.setFromCamera(ndc, camera);
    const pt = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(skyHitPlane, pt)) {
      pt.x = THREE.MathUtils.clamp(pt.x, -W * 0.46, W * 0.46);
      pt.y = THREE.MathUtils.clamp(pt.y, -H * 0.44, H * 0.46);
      catcher.position.set(pt.x, pt.y, 1.5);
      catchOrFloat(pt);
    }
  };

  setStatus('Move pointer or WASD (her olive eyes track!) · Click or Space to catch & float 3D bandages · Drag to orbit');

  const postFrag = /* glsl */ `
    ${GLSL_NOISE}
    uniform sampler2D uColorTex;
    uniform sampler2D uFbm;
    varying vec2 vUv;
    void main() {
      vec3 c = texture2D(uColorTex, vUv).rgb;
      float fineGrain = (texture2D(uFbm, vUv * vec2(28.0, 36.0)).a - 0.5) * 0.052;
      c += fineGrain;
      gl_FragColor = vec4(c, 1.0);
    }
  `;
  const pipeline = new PainterlyPipeline(renderer, scene, camera, postFrag, {
    uFbm: { value: fbmTex },
  });

  function update(dt, elapsed) {
    sharedTime.value = elapsed;

    const drag = input.consumeDrag();
    yaw = THREE.MathUtils.clamp(yaw - drag.dx * 0.005, -0.85, 0.85);

    const ax = input.axis();
    if (Math.hypot(ax.x, ax.y) > 0.01) {
      catcher.position.x = THREE.MathUtils.clamp(catcher.position.x + ax.x * dt * 4.8, -W * 0.46, W * 0.46);
      catcher.position.y = THREE.MathUtils.clamp(catcher.position.y + ax.y * dt * 4.8, -H * 0.42, H * 0.46);
    } else if (!captureMode) {
      catcher.position.x = THREE.MathUtils.lerp(catcher.position.x, input.pointer.x * W * 0.45, dt * 3.5);
      catcher.position.y = THREE.MathUtils.lerp(catcher.position.y, input.pointer.y * H * 0.45, dt * 3.5);
    }

    if (!captureMode) {
      for (const b of bandages) {
        b.position.lerp(
          new THREE.Vector3(
            b.userData.home.x + Math.sin(elapsed * 0.65 + b.userData.phase) * 0.16,
            b.userData.home.y + Math.cos(elapsed * 0.85 + b.userData.phase) * 0.18,
            b.userData.home.z
          ),
          Math.min(1, dt * 3.5)
        );
        b.rotation.z += b.userData.spin * dt * 0.18;
        b.rotation.y = Math.sin(elapsed * 0.9 + b.userData.phase) * 0.25;
        if (b.userData.pop > 0) {
          b.userData.pop = Math.max(0, b.userData.pop - dt * 3.0);
          b.scale.setScalar(1 + Math.sin(b.userData.pop * Math.PI) * 0.22);
        }
      }
    }

    const lookX = captureMode ? 0.0 : THREE.MathUtils.clamp(catcher.position.x * 0.28, -1, 1);
    const lookY = captureMode ? 0.0 : THREE.MathUtils.clamp(-catcher.position.y * 0.22, -1, 1);

    headGroup.rotation.y = captureMode ? 0 : THREE.MathUtils.lerp(headGroup.rotation.y, lookX * 0.22, dt * 4);
    headGroup.rotation.x = captureMode ? 0 : THREE.MathUtils.lerp(headGroup.rotation.x, lookY * 0.12, dt * 4);
    headGroup.rotation.z = captureMode ? 0 : Math.sin(elapsed * 0.6) * 0.02 - lookX * 0.04;

    if (!captureMode) {
      blinkTimer -= dt;
      if (blinkTimer <= 0) { blinkAmt = 1.0; blinkTimer = 2.6 + rand() * 3.8; }
      blinkAmt = Math.max(0, blinkAmt - dt * 6.0);
      if (moodTimer > 0) moodTimer -= dt;
      else mood = THREE.MathUtils.lerp(mood, 0, dt * 2.5);
      redrawFace(lookX, lookY, Math.sin(blinkAmt * Math.PI), mood);
    }

    const baseZ = captureMode ? HERO_Z : fitHeroCamZ(H, ASPECT, curAspect, FOV, 1.06);
    const cx = captureMode ? 0 : Math.sin(yaw) * baseZ;
    const cz = captureMode ? baseZ : Math.cos(yaw) * baseZ;
    camera.position.lerp(new THREE.Vector3(cx, 0, cz), captureMode ? 1 : Math.min(1, dt * 6));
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
