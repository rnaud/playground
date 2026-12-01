import * as THREE from 'three';
import {
  GLSL_NOISE,
  PainterlyPipeline,
  makeFbmTexture,
  mulberry32,
} from '../lib/common.js';

/**
 * Yoshitomo Nara Intaglio Print — Etching, Aquatint & Drypoint ("Aquatint Sky")
 * Proportion-locked to the 50/50 overlay grid of Yoshitomo Nara's "Green Eyes" (2002):
 * - Authentic WIDE plump-cheeked Nara head silhouette (width ~1.22x height, inverted bell!)
 * - Thick golden-sienna rosin-stippled bob hair visibly hugging BOTH sides of her cheeks
 *   with feathery irregular bangs & sketchy drypoint crown lines
 * - Horizontal wide-set almond olive-green eyes sitting low on the face midline,
 *   delicate wide-spaced nostrils, calm straight mouth, lower-cheek freckles, cheek X-bandage
 * - Two hand-etched cross-bandages locked to their exact upper-left & upper-right sky coords
 * - Crimson dress, rounded ivory Peter Pan collar & centered mustard-gold button
 */
export function createDemo(api) {
  const { renderer, input, audio, setStatus, captureMode } = api;
  const rand = mulberry32(2002);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#7cb5c8');

  const camera = new THREE.PerspectiveCamera(32, window.innerWidth / window.innerHeight, 0.2, 80);
  camera.position.set(0, 0.4, 12.6);

  const fbmTex = makeFbmTexture(256, 2002);
  const sharedTime = { value: 0 };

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
          vec3 col = s.rgb * mix(0.94, 1.02, smoothstep(0.15, 0.85, ndl));

          float rosin = texture2D(uFbm, gl_FragCoord.xy * 0.018).a;
          col = mix(col, col * 0.88, (1.0 - rosin) * uStipple);

          if (uOutlineW > 0.01) {
            float rim = 1.0 - max(dot(N, V), 0.0);
            float n = texture2D(uFbm, vWorldPos.xy * 8.0).r;
            float line = smoothstep(0.76 - uOutlineW + (n - 0.5) * 0.05, 0.86 + (n - 0.5) * 0.04, rim);
            col = mix(col, vec3(0.14, 0.12, 0.11), line * 0.85);
          }

          gl_FragColor = vec4(col, s.a);
        }
      `,
    });
  }

  /* ---- Cerulean-to-Seafoam Rosin Aquatint Sky Plate ---- */
  const skyPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(28, 20),
    new THREE.ShaderMaterial({
      uniforms: { uFbm: { value: fbmTex }, uTime: sharedTime },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
      `,
      fragmentShader: /* glsl */ `
        ${GLSL_NOISE}
        uniform sampler2D uFbm;
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          vec4 n1 = texture2D(uFbm, vUv * vec2(3.0, 2.5));
          vec4 n2 = texture2D(uFbm, vUv * vec2(15.0, 12.0));
          vec4 n3 = texture2D(uFbm, vUv * vec2(38.0, 30.0));

          vec3 topCerulean = vec3(0.24, 0.56, 0.74);
          vec3 midAqua = vec3(0.47, 0.71, 0.78);
          vec3 lowMist = vec3(0.72, 0.82, 0.80);

          float gy = clamp(vUv.y + (n1.r - 0.5) * 0.06, 0.0, 1.0);
          vec3 col = mix(lowMist, midAqua, smoothstep(0.08, 0.55, gy));
          col = mix(col, topCerulean, smoothstep(0.45, 0.96, gy));

          col += (n3.a - 0.5) * 0.062 + (n2.r - 0.5) * 0.038;

          float cluster = smoothstep(0.45, 0.82, fbm(vUv * vec2(6.5, 5.5) + vec2(1.2, 3.4)));
          float speck = smoothstep(0.935, 0.985, n3.a * (0.72 + cluster * 0.45));
          float speckBig = smoothstep(0.968, 0.995, n2.a * cluster);
          col = mix(col, vec3(0.14, 0.17, 0.19), clamp(speck * 0.65 + speckBig * 0.7, 0.0, 1.0));

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
  );
  skyPlane.position.set(0, 0.5, -6.5);
  scene.add(skyPlane);

  /* ---- Proportion-Locked Nara Head Canvas (Wide Plump Cheeks, Thick Side-Framing Hair, Low Almond Eyes!) ---- */
  const W = 1536;
  const H = 768;
  const baseLayer = document.createElement('canvas');
  baseLayer.width = W;
  baseLayer.height = H;
  const bctx = baseLayer.getContext('2d');

  // Clean powdery blush-cream porcelain skin
  const skinGrad = bctx.createLinearGradient(0, 260, 0, 680);
  skinGrad.addColorStop(0, '#edd4c5');
  skinGrad.addColorStop(0.68, '#e8cab9');
  skinGrad.addColorStop(1, '#d8b7a6');
  bctx.fillStyle = skinGrad;
  bctx.fillRect(0, 0, W, H);

  // Subtle fine rosin stipple across face & denser along cheeks/chin (authentic aquatint grain!)
  for (let i = 0; i < 4800; i++) {
    const x = 400 + rand() * 736;
    const y = 300 + rand() * 380;
    const chinBoost = y > 515 ? 1.85 : 0.85;
    bctx.fillStyle = `rgba(52, 38, 32, ${(0.032 + rand() * 0.08) * chinBoost})`;
    bctx.fillRect(x, y, 1.1 + rand() * 1.3, 1.1 + rand() * 1.3);
  }

  // Faint nose-bridge smudge (authentic aquatint wipe!)
  const midSmudge = bctx.createRadialGradient(W * 0.5, 444, 4, W * 0.5, 444, 26);
  midSmudge.addColorStop(0, 'rgba(92, 78, 74, 0.22)');
  midSmudge.addColorStop(1, 'rgba(92, 78, 74, 0)');
  bctx.fillStyle = midSmudge;
  bctx.beginPath(); bctx.arc(W * 0.5, 444, 26, 0, Math.PI * 2); bctx.fill();

  // Delicate lower-cheek freckles (richer on left cheek as in print!)
  for (let i = 0; i < 64; i++) {
    const side = i < 42 ? -1 : 1;
    const fx = W * 0.5 + side * (115 + rand() * 145);
    const fy = 492 + (rand() - 0.12) * 112;
    bctx.fillStyle = `rgba(34, 24, 18, ${0.28 + rand() * 0.48})`;
    bctx.beginPath(); bctx.arc(fx, fy, 1.1 + rand() * 2.1, 0, Math.PI * 2); bctx.fill();
  }

  const chinShade = bctx.createLinearGradient(0, 580, 0, 675);
  chinShade.addColorStop(0, 'rgba(58, 46, 42, 0)');
  chinShade.addColorStop(1, 'rgba(58, 46, 42, 0.26)');
  bctx.fillStyle = chinShade;
  bctx.fillRect(420, 580, 696, 95);

  // ---- Thick Golden-Sienna Rosin-Stippled Bob Hair VISIBLY Wrapping Down BOTH Sides of the Face! ----
  // Natural soft wavy Nara bangs arching smoothly across forehead (NO sharp sawtooth spikes!)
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
  bctx.moveTo(0, 0);
  bctx.lineTo(W, 0);
  bctx.lineTo(W, 595);
  bctx.lineTo(1048, 578);
  drawBangOutline(bctx);
  bctx.lineTo(0, 595);
  bctx.closePath();

  const hairGrad = bctx.createLinearGradient(0, 80, 0, 540);
  hairGrad.addColorStop(0, '#d6893a');
  hairGrad.addColorStop(0.55, '#c27024');
  hairGrad.addColorStop(1, '#a95a19');
  bctx.fillStyle = hairGrad;
  bctx.fill();

  bctx.clip();
  // Coarse open-bite rosin mottling in amber-ochre & burnt umber (signature Nara aquatint hair!)
  for (let i = 0; i < 12500; i++) {
    const hx = rand() * W;
    const hy = rand() * 595;
    const sz = 1.4 + rand() * 4.4;
    const roll = rand();
    bctx.fillStyle = roll < 0.45
      ? `rgba(112, 46, 10, ${0.32 + rand() * 0.46})`
      : roll < 0.78
      ? `rgba(242, 184, 96, ${0.32 + rand() * 0.42})`
      : `rgba(48, 22, 8, ${0.26 + rand() * 0.4})`;
    bctx.fillRect(hx, hy, sz, sz * (0.7 + rand() * 0.6));
  }
  // Feathery drypoint scratch marks on top crown!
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

  // Crisp drypoint outline along bangs & side-framing bob hair
  bctx.strokeStyle = '#221812';
  bctx.lineWidth = 2.8;
  bctx.lineJoin = 'round';
  bctx.beginPath();
  bctx.moveTo(1048, 578);
  drawBangOutline(bctx);
  bctx.stroke();

  const faceCanvas = document.createElement('canvas');
  faceCanvas.width = W;
  faceCanvas.height = H;
  const fctx = faceCanvas.getContext('2d');
  const faceTex = new THREE.CanvasTexture(faceCanvas);
  faceTex.colorSpace = THREE.SRGBColorSpace;

  function redrawFace(lookX, lookY, blink, mood) {
    fctx.drawImage(baseLayer, 0, 0);

    // Wide-set HORIZONTAL almond olive-green Nara eyes sitting lower on face!
    const eyes = [
      { cx: 618, cy: 454, flip: -1 },
      { cx: 918, cy: 454, flip: 1 },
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

      // Delicate fanning outward lashes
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

    // Wide-spaced small nostrils
    fctx.fillStyle = '#1b1613';
    fctx.beginPath(); fctx.ellipse(W * 0.5 - 38, 524, 8.2, 4.4, -0.2, 0, Math.PI * 2); fctx.fill();
    fctx.beginPath(); fctx.ellipse(W * 0.5 + 38, 524, 8.2, 4.4, 0.2, 0, Math.PI * 2); fctx.fill();

    // Deadpan straight horizontal mouth
    fctx.strokeStyle = '#1b1613';
    fctx.lineWidth = 5.4;
    fctx.lineCap = 'round';
    fctx.beginPath();
    const smirk = mood > 0.5 ? -10 : 0;
    fctx.moveTo(W * 0.5 - 94, 574);
    fctx.quadraticCurveTo(W * 0.5, 577 - smirk * 0.4, W * 0.5 + 94, 572 + smirk);
    fctx.stroke();

    // Small smudge beside mouth + authentic cheek X-bandage (matches u=0.69, v=0.76)!
    const mouthSmudge = fctx.createRadialGradient(W * 0.5 + 102, 584, 2, W * 0.5 + 102, 584, 18);
    mouthSmudge.addColorStop(0, 'rgba(55, 45, 40, 0.38)');
    mouthSmudge.addColorStop(1, 'rgba(55, 45, 40, 0)');
    fctx.fillStyle = mouthSmudge;
    fctx.beginPath(); fctx.arc(W * 0.5 + 102, 584, 18, 0, Math.PI * 2); fctx.fill();

    fctx.save();
    fctx.translate(W * 0.5 + 184, 536);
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

  /* ---- Authentic Plump-Cheeked Nara Head Proportion at True 16:9 ---- */
  const girl = new THREE.Group();
  girl.position.set(0.14, -1.68, 0);
  scene.add(girl);

  const headGeo = new THREE.SphereGeometry(2.02, 56, 40);
  // Rotate UV seam to back FIRST so x=width, y=height, z=depth match screen axes!
  headGeo.rotateY(-Math.PI / 2);
  const hp = headGeo.attributes.position;
  for (let i = 0; i < hp.count; i++) {
    let x = hp.getX(i);
    let y = hp.getY(i);
    let z = hp.getZ(i);
    const ny = y / 2.02;
    // Natural round Nara dome + gentle plump low cheeks + soft rounded chin at 1:1 aspect!
    const domeShoulder = Math.exp(-Math.pow((ny - 0.50) * 2.1, 2)) * 0.08;
    const cheekBulge = Math.exp(-Math.pow((ny + 0.42) * 2.0, 2)) * 0.16;
    const jawFill = Math.max(0, -ny - 0.44) * 0.12;
    x *= 0.90 + domeShoulder + cheekBulge + jawFill;
    y *= 0.96;
    z *= 0.72;
    if (ny < -0.76) y += (-0.76 - ny) * 0.24;
    hp.setXYZ(i, x, y, z);
  }
  headGeo.computeVertexNormals();

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.72, 0);
  girl.add(headGroup);

  headGroup.add(new THREE.Mesh(
    headGeo,
    makeEtchingMat({ color: '#ffffff', mapTex: faceTex, stipple: 0.1, outlineWidth: 0.044 })
  ));

  // Crimson-red dress, rounded ivory Peter Pan collar & centered mustard button (all clearly visible!)
  const dress = new THREE.Mesh(
    new THREE.CylinderGeometry(1.06, 1.88, 2.2, 28),
    makeEtchingMat({ color: '#d42c2c', stipple: 0.24, outlineWidth: 0.08 })
  );
  dress.position.set(0, -0.92, -0.1);
  dress.scale.set(1.0, 1.0, 0.58);
  girl.add(dress);

  const collarMat = makeEtchingMat({ color: '#f0dfd0', stipple: 0.16, outlineWidth: 0.09 });
  for (const side of [-1, 1]) {
    const flap = new THREE.Mesh(new THREE.SphereGeometry(0.72, 18, 12), collarMat);
    flap.scale.set(1.18, 0.36, 0.52);
    flap.position.set(side * 0.52, -0.16, 0.44);
    flap.rotation.z = -side * 0.18;
    girl.add(flap);
  }

  const button = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.28, 0.1, 20),
    makeEtchingMat({ color: '#ebb01e', stipple: 0.15, outlineWidth: 0.1 })
  );
  button.rotation.x = Math.PI / 2;
  button.position.set(-0.04, -0.78, 0.84);
  girl.add(button);

  /* ---- Exact Two Hand-Etched Sky Cross-Bandages Positioned Directly From 10x10 Grid ---- */
  function makeHandDrawnBandageTex() {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 256, 256);

    const drawTape = (w, h, ang) => {
      ctx.save();
      ctx.translate(128, 128);
      ctx.rotate(ang);
      ctx.fillStyle = '#ebd7c6';
      ctx.strokeStyle = '#241e1a';
      ctx.lineWidth = 3.0;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(-w * 0.5, -h * 0.48);
      ctx.lineTo(w * 0.5, -h * 0.52);
      ctx.lineTo(w * 0.48, h * 0.5);
      ctx.lineTo(-w * 0.51, h * 0.47);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.lineWidth = 1.8;
      for (let i = -3; i <= 3; i++) {
        const y = i * (h * 0.13);
        ctx.beginPath();
        ctx.moveTo(-w * 0.5, y); ctx.lineTo(-w * 0.5 + 9, y + 1.5);
        ctx.moveTo(w * 0.5, y); ctx.lineTo(w * 0.5 - 9, y - 1.5);
        ctx.stroke();
      }
      ctx.restore();
    };

    drawTape(166, 62, -0.06);
    drawTape(182, 74, 1.48);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  const bandageTex = makeHandDrawnBandageTex();
  function makeBandageMesh(scale = 1.0) {
    return new THREE.Mesh(
      new THREE.PlaneGeometry(1.78 * scale, 1.78 * scale),
      new THREE.MeshBasicMaterial({ map: bandageTex, transparent: true, depthWrite: false, side: THREE.DoubleSide })
    );
  }

  const bandages = [];
  const initBandages = [
    { x: -3.62, y: 1.54, z: -0.4, s: 1.02, rot: -0.92 },
    { x: 3.18, y: 2.78, z: -0.3, s: 1.38, rot: -0.34 },
  ];
  for (const b of initBandages) {
    const m = makeBandageMesh(b.s);
    m.position.set(b.x, b.y, b.z);
    m.rotation.z = b.rot;
    m.userData = { home: new THREE.Vector3(b.x, b.y, b.z), phase: rand() * 6.28, spin: (rand() - 0.5) * 0.22 };
    scene.add(m);
    bandages.push(m);
  }

  const catcher = new THREE.Group();
  catcher.add(
    new THREE.Mesh(new THREE.RingGeometry(0.2, 0.25, 20), new THREE.MeshBasicMaterial({ color: '#1b1613', side: THREE.DoubleSide })),
    new THREE.Mesh(new THREE.CircleGeometry(0.09, 16), new THREE.MeshBasicMaterial({ color: '#f2e0ce' }))
  );
  catcher.position.set(-1.6, 2.0, 1.4);
  scene.add(catcher);
  if (captureMode) catcher.visible = false;

  let caughtCount = 0;
  let mood = 0;
  let moodTimer = 0;
  let blinkTimer = 2.8;
  let blinkAmt = 0;

  function catchNearbyOrSpawn(targetPos = null) {
    let hitAny = false;
    for (const b of bandages) {
      const refPos = targetPos || catcher.position;
      if (b.position.distanceTo(refPos) < 1.6) {
        hitAny = true;
        caughtCount++;
        mood = caughtCount % 2 === 0 ? 1.0 : 0.65;
        moodTimer = 2.4;
        blinkAmt = 1.0;
        b.userData.pop = 1.0;
        b.userData.home.set((rand() - 0.5) * 8.2, 0.8 + rand() * 2.6, -0.4 - rand() * 1.0);
        audio.chord([523.25, 659.25, 783.99], 0.5, 'sine', 0.05);
        setStatus(`Caught ${caughtCount} floating X-bandage${caughtCount === 1 ? '' : 's'} · Watch her olive eyes!`);
        break;
      }
    }
    if (!hitAny) {
      const p = targetPos || catcher.position;
      const m = makeBandageMesh(0.75 + rand() * 0.4);
      m.position.set(p.x, p.y, -0.4);
      m.rotation.z = (rand() - 0.5) * 1.2;
      m.userData = { home: m.position.clone(), phase: rand() * 6.28, pop: 1.0, spin: (rand() - 0.5) * 0.3 };
      scene.add(m);
      bandages.push(m);
      if (bandages.length > 10) scene.remove(bandages.shift());
      audio.chime(620, 0.3, 'triangle', 0.05);
      setStatus(`Floated a new drypoint bandage (${bandages.length} drifting in the aquatint sky)`);
    }
  }

  input.onAction = () => catchNearbyOrSpawn();
  const raycaster = new THREE.Raycaster();
  const skyHitPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0.4);
  input.onClick = (ndc) => {
    raycaster.setFromCamera(ndc, camera);
    const pt = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(skyHitPlane, pt)) {
      pt.x = THREE.MathUtils.clamp(pt.x, -5.4, 5.4);
      pt.y = THREE.MathUtils.clamp(pt.y, -2.0, 3.6);
      catcher.position.set(pt.x, pt.y, 1.4);
      catchNearbyOrSpawn(pt);
    }
  };

  setStatus('Move pointer or WASD (her olive eyes follow!) · Click or Space to catch & float bandages');

  const postFrag = /* glsl */ `
    ${GLSL_NOISE}
    uniform sampler2D uColorTex;
    uniform sampler2D uDepthTex;
    uniform sampler2D uFbm;
    uniform vec2 uResolution;
    uniform float uNear;
    uniform float uFar;
    varying vec2 vUv;

    void main() {
      vec2 px = 1.05 / uResolution;
      vec3 c = texture2D(uColorTex, vUv).rgb;

      float dL = linearizeDepth(texture2D(uDepthTex, vUv - vec2(px.x, 0.0)).r, uNear, uFar);
      float dR = linearizeDepth(texture2D(uDepthTex, vUv + vec2(px.x, 0.0)).r, uNear, uFar);
      float dD = linearizeDepth(texture2D(uDepthTex, vUv - vec2(0.0, px.y)).r, uNear, uFar);
      float dU = linearizeDepth(texture2D(uDepthTex, vUv + vec2(0.0, px.y)).r, uNear, uFar);
      float dEdge = abs(dR - dL) + abs(dU - dD);
      vec4 paper = texture2D(uFbm, vUv * vec2(14.0, 10.0));
      float drypoint = smoothstep(0.95, 2.3, dEdge + (paper.a - 0.5) * 0.25);
      c = mix(c, vec3(0.14, 0.12, 0.11), drypoint * 0.62);

      float fineGrain = (texture2D(uFbm, vUv * vec2(32.0, 24.0)).a - 0.5) * 0.055;
      c += fineGrain;

      vec2 margin = vec2(0.055, 0.05);
      vec2 dEdgeBox = min(vUv, 1.0 - vUv);
      float inPlate = step(margin.x, dEdgeBox.x) * step(margin.y, dEdgeBox.y);
      float plateLine = smoothstep(0.004, 0.0, abs(min(dEdgeBox.x - margin.x, dEdgeBox.y - margin.y)));

      vec3 ragPaper = vec3(0.955, 0.942, 0.918) + fineGrain * 0.4;
      vec3 finalCol = mix(ragPaper, c, inPlate);
      finalCol = mix(finalCol, finalCol * 0.85, plateLine * 0.55);

      gl_FragColor = vec4(finalCol, 1.0);
    }
  `;

  const pipeline = new PainterlyPipeline(renderer, scene, camera, postFrag, {
    uFbm: { value: fbmTex },
  });

  function update(dt, elapsed) {
    sharedTime.value = elapsed;

    const ax = input.axis();
    if (Math.hypot(ax.x, ax.y) > 0.01) {
      catcher.position.x = THREE.MathUtils.clamp(catcher.position.x + ax.x * dt * 5.8, -5.4, 5.4);
      catcher.position.y = THREE.MathUtils.clamp(catcher.position.y + ax.y * dt * 5.8, -1.8, 3.6);
    } else if (!captureMode) {
      catcher.position.x = THREE.MathUtils.lerp(catcher.position.x, input.pointer.x * 4.5, dt * 3.5);
      catcher.position.y = THREE.MathUtils.lerp(catcher.position.y, input.pointer.y * 3.0 + 0.6, dt * 3.5);
    }

    for (const b of bandages) {
      b.position.lerp(
        new THREE.Vector3(
          b.userData.home.x + Math.sin(elapsed * 0.65 + b.userData.phase) * 0.2,
          b.userData.home.y + Math.cos(elapsed * 0.85 + b.userData.phase) * 0.22,
          b.userData.home.z
        ),
        Math.min(1, dt * 3.5)
      );
      b.rotation.z += b.userData.spin * dt * 0.18;
      if (b.userData.pop > 0) {
        b.userData.pop = Math.max(0, b.userData.pop - dt * 3.0);
        b.scale.setScalar(1 + Math.sin(b.userData.pop * Math.PI) * 0.25);
      }
    }

    const lookX = captureMode ? 0.0 : THREE.MathUtils.clamp(catcher.position.x * 0.22, -1, 1);
    const lookY = captureMode ? 0.0 : THREE.MathUtils.clamp(-(catcher.position.y - 0.5) * 0.22, -1, 1);

    headGroup.rotation.y = THREE.MathUtils.lerp(headGroup.rotation.y, lookX * 0.2, dt * 4);
    headGroup.rotation.x = THREE.MathUtils.lerp(headGroup.rotation.x, lookY * 0.1, dt * 4);
    headGroup.rotation.z = Math.sin(elapsed * 0.6) * 0.02 - lookX * 0.04;

    blinkTimer -= dt;
    if (blinkTimer <= 0) {
      blinkAmt = 1.0;
      blinkTimer = 2.6 + rand() * 3.8;
    }
    blinkAmt = Math.max(0, blinkAmt - dt * 6.0);
    if (moodTimer > 0) moodTimer -= dt;
    else mood = THREE.MathUtils.lerp(mood, 0, dt * 2.5);
    redrawFace(lookX, lookY, Math.sin(blinkAmt * Math.PI), mood);

    const drag = input.consumeDrag();
    if (Math.abs(drag.dx) > 0.1) {
      girl.rotation.y = THREE.MathUtils.clamp(girl.rotation.y + drag.dx * 0.004, -0.42, 0.42);
    }

    camera.lookAt(0, 0.35, 0);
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
