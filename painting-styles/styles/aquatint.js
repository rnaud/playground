import * as THREE from 'three';
import {
  GLSL_NOISE,
  PainterlyPipeline,
  makeFbmTexture,
  mulberry32,
} from '../lib/common.js';

/**
 * Yoshitomo Nara Intaglio Print — Etching, Aquatint & Drypoint ("Aquatint Sky")
 * Faithfully matches Yoshitomo Nara's "Green Eyes" (2002):
 * - Cerulean-to-silvery-seafoam rosin-grain aquatint sky with delicate organic foul-biting clusters
 * - Authentic wide-cheeked Nara head proportion sitting lower in the plate
 * - Fine salt-and-pepper rosin-stippled golden-sienna bob hair with wispy irregular bangs
 *   & delicate drypoint scratch marks on the crown (NO sawtooth triangles, NO dark rim shading!)
 * - Clean powdery porcelain peach-cream skin with subtle cheek freckles & faint chin aquatint shade
 * - Expressive wide-set olive-green almond eyes with individual feathery lashes tracking your pointer
 * - Two hand-etched cross-bandages drifting in the sky + cheek cross-bandage, red dress & Peter Pan collar
 * - Crisp archival rag-paper margin & debossed plate-mark border
 */
export function createDemo(api) {
  const { renderer, input, audio, setStatus, captureMode } = api;
  const rand = mulberry32(2002);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#7cb5c8');

  const camera = new THREE.PerspectiveCamera(32, window.innerWidth / window.innerHeight, 0.2, 80);
  camera.position.set(0, 0.72, 12.2);

  const fbmTex = makeFbmTexture(256, 2002);
  const sharedTime = { value: 0 };

  /* ---- Flat-Matte Intaglio Print Shader (Authentic Etching, NO Heavy 3D Dark Rim!) ---- */
  function makeEtchingMat({
    color = '#ffffff',
    mapTex = null,
    stipple = 0.16,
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

          // Extremely gentle printmaker's tonal wipe (preserves flat luminous print aesthetic!)
          float ndl = dot(N, L) * 0.5 + 0.5;
          vec3 col = s.rgb * mix(0.92, 1.02, smoothstep(0.15, 0.85, ndl));

          // Ultra-fine aquatint rosin grain
          float rosin = texture2D(uFbm, gl_FragCoord.xy * 0.018).a;
          col = mix(col, col * 0.88, (1.0 - rosin) * uStipple);

          // Razor-thin hand-scratched drypoint contour ONLY right at silhouette!
          if (uOutlineW > 0.01) {
            float rim = 1.0 - max(dot(N, V), 0.0);
            float n = texture2D(uFbm, vWorldPos.xy * 8.0).r;
            float line = smoothstep(0.76 - uOutlineW + (n - 0.5) * 0.05, 0.86 + (n - 0.5) * 0.04, rim);
            col = mix(col, vec3(0.14, 0.12, 0.11), line * 0.88);
          }

          gl_FragColor = vec4(col, s.a);
        }
      `,
    });
  }

  /* ---- Cerulean-to-Seafoam Rosin Aquatint Sky Plate with Authentic Foul-Biting Clusters ---- */
  const skyPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(26, 20),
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

          // Exact Yoshitomo Nara "Green Eyes" vertical aquatint gradient
          vec3 topCerulean = vec3(0.24, 0.56, 0.74);
          vec3 midAqua = vec3(0.47, 0.71, 0.78);
          vec3 lowMist = vec3(0.72, 0.82, 0.80);

          float gy = clamp(vUv.y + (n1.r - 0.5) * 0.06, 0.0, 1.0);
          vec3 col = mix(lowMist, midAqua, smoothstep(0.08, 0.55, gy));
          col = mix(col, topCerulean, smoothstep(0.45, 0.96, gy));

          // Subtle powdery rosin grain & faint horizontal wiping streaks
          float rosin = (n3.a - 0.5) * 0.065 + (n2.r - 0.5) * 0.04;
          col += rosin;

          // Organic etched foul-biting clusters (delicate tiny black flecks concentrated near mid-sky)
          float cluster = smoothstep(0.45, 0.82, fbm(vUv * vec2(6.5, 5.5) + vec2(1.2, 3.4)));
          float speck = smoothstep(0.935, 0.985, n3.a * (0.72 + cluster * 0.45));
          float speckBig = smoothstep(0.968, 0.995, n2.a * cluster);
          col = mix(col, vec3(0.14, 0.17, 0.19), clamp(speck * 0.65 + speckBig * 0.7, 0.0, 1.0));

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
  );
  skyPlane.position.set(0, 0.6, -6.5);
  scene.add(skyPlane);

  /* ---- Masterpiece 2048x1024 Nara Etching Head Texture (Fine Rosin Hair, Wispy Bangs, Powdery Skin!) ---- */
  const W = 1536;
  const H = 768;
  const baseLayer = document.createElement('canvas');
  baseLayer.width = W;
  baseLayer.height = H;
  const bctx = baseLayer.getContext('2d');

  // Clean pale powdery blush-cream porcelain skin
  const skinGrad = bctx.createLinearGradient(0, 260, 0, 680);
  skinGrad.addColorStop(0, '#edd4c5');
  skinGrad.addColorStop(0.65, '#e8cab9');
  skinGrad.addColorStop(1, '#d8b7a6');
  bctx.fillStyle = skinGrad;
  bctx.fillRect(0, 0, W, H);

  // Very subtle ultra-fine aquatint rosin dusting concentrated gently on lower cheeks & chin
  for (let i = 0; i < 1800; i++) {
    const x = 440 + rand() * 656;
    const y = 320 + rand() * 340;
    const chinBoost = y > 530 ? 1.7 : 0.75;
    bctx.fillStyle = `rgba(55, 42, 36, ${(0.03 + rand() * 0.08) * chinBoost})`;
    bctx.fillRect(x, y, 1.1 + rand() * 1.1, 1.1 + rand() * 1.1);
  }

  // Delicate faint aquatint smudge right on the bridge/forehead + tiny cheek freckles ONLY on lower cheeks!
  const midSmudge = bctx.createRadialGradient(W * 0.5, 412, 5, W * 0.5, 412, 30);
  midSmudge.addColorStop(0, 'rgba(98, 86, 82, 0.19)');
  midSmudge.addColorStop(1, 'rgba(98, 86, 82, 0)');
  bctx.fillStyle = midSmudge;
  bctx.beginPath(); bctx.arc(W * 0.5, 412, 30, 0, Math.PI * 2); bctx.fill();

  // Scattered delicate cheek freckles (just like Painting 4: concentrated under left & right eyes!)
  for (let i = 0; i < 48; i++) {
    const side = i < 32 ? -1 : 1;
    const fx = W * 0.5 + side * (115 + rand() * 135);
    const fy = 468 + (rand() - 0.15) * 110;
    bctx.fillStyle = `rgba(38, 28, 22, ${0.32 + rand() * 0.45})`;
    bctx.beginPath();
    bctx.arc(fx, fy, 1.1 + rand() * 2.1, 0, Math.PI * 2);
    bctx.fill();
  }

  // Soft aquatint shadow dusting along the lower chin rim
  const chinShade = bctx.createLinearGradient(0, 565, 0, 665);
  chinShade.addColorStop(0, 'rgba(62, 50, 46, 0)');
  chinShade.addColorStop(1, 'rgba(62, 50, 46, 0.24)');
  bctx.fillStyle = chinShade;
  bctx.fillRect(450, 565, 636, 100);

  // ---- Yoshitomo Nara's Signature Fine Rosin-Stippled Golden-Sienna Bob Hair & Soft Irregular Bangs! ----
  bctx.save();
  bctx.beginPath();
  bctx.moveTo(0, 0);
  bctx.lineTo(W, 0);
  bctx.lineTo(W, 560);
  // Right cheek inner hair curve hugging face naturally down to jawline
  bctx.bezierCurveTo(1160, 540, 1075, 455, 1026, 302);
  // Soft irregular hand-drawn wispy bangs (rounded subtle tufts, NOT sharp sawtooth!)
  const bangCurves = [
    [994, 316, 974, 288],
    [946, 310, 916, 280],
    [886, 304, 854, 274],
    [822, 298, 790, 272],
    [762, 296, 730, 274],
    [700, 300, 668, 278],
    [638, 304, 608, 284],
    [578, 314, 548, 296],
    [526, 318, 510, 304],
  ];
  for (const [cx, cy, ex, ey] of bangCurves) {
    bctx.quadraticCurveTo(cx, cy, ex, ey);
  }
  // Left cheek inner hair curve
  bctx.bezierCurveTo(462, 455, 376, 540, 0, 560);
  bctx.closePath();

  // Warm golden-ochre to burnt-sienna base fill
  const hairGrad = bctx.createLinearGradient(0, 60, 0, 480);
  hairGrad.addColorStop(0, '#ce8132');
  hairGrad.addColorStop(0.55, '#bd6a22');
  hairGrad.addColorStop(1, '#a65718');
  bctx.fillStyle = hairGrad;
  bctx.fill();

  // Authentic FINE salt-and-pepper rosin aquatint grain inside hair (thousands of tiny mottled resin specks!)
  bctx.clip();
  for (let i = 0; i < 9500; i++) {
    const hx = rand() * W;
    const hy = rand() * 560;
    const sz = 1.2 + rand() * 3.8;
    const roll = rand();
    if (roll < 0.48) {
      bctx.fillStyle = `rgba(108, 46, 10, ${0.28 + rand() * 0.42})`;
    } else if (roll < 0.78) {
      bctx.fillStyle = `rgba(232, 168, 84, ${0.26 + rand() * 0.36})`;
    } else {
      bctx.fillStyle = `rgba(52, 24, 8, ${0.22 + rand() * 0.35})`;
    }
    bctx.fillRect(hx, hy, sz, sz * (0.7 + rand() * 0.6));
  }

  // Signature feathery drypoint pen scratches clustered right at the top crown of the head!
  bctx.strokeStyle = 'rgba(26, 17, 12, 0.85)';
  bctx.lineCap = 'round';
  for (let i = 0; i < 38; i++) {
    const sx = 635 + (i / 38) * 265 + (rand() - 0.5) * 14;
    const sy = 165 + (rand() - 0.5) * 42;
    bctx.lineWidth = 1.4 + rand() * 1.8;
    bctx.beginPath();
    bctx.moveTo(sx, sy);
    bctx.quadraticCurveTo(sx + (rand() - 0.5) * 14, sy + 18, sx + (rand() - 0.5) * 20, sy + 24 + rand() * 24);
    bctx.stroke();
  }
  bctx.restore();

  // Fine delicate hand-scratched drypoint line tracing the bangs & cheek hair border
  bctx.strokeStyle = '#241a14';
  bctx.lineWidth = 2.6;
  bctx.lineJoin = 'round';
  bctx.beginPath();
  bctx.moveTo(1062, 540);
  bctx.bezierCurveTo(1055, 455, 1044, 380, 1026, 302);
  for (const [cx, cy, ex, ey] of bangCurves) bctx.quadraticCurveTo(cx, cy, ex, ey);
  bctx.bezierCurveTo(492, 380, 480, 455, 474, 540);
  bctx.stroke();

  const faceCanvas = document.createElement('canvas');
  faceCanvas.width = W;
  faceCanvas.height = H;
  const fctx = faceCanvas.getContext('2d');
  const faceTex = new THREE.CanvasTexture(faceCanvas);
  faceTex.colorSpace = THREE.SRGBColorSpace;

  function redrawFace(lookX, lookY, blink, mood) {
    fctx.drawImage(baseLayer, 0, 0);

    // Wide-set almond olive-green Yoshitomo Nara eyes!
    const eyes = [
      { cx: 598, cy: 422, flip: -1 },
      { cx: 938, cy: 422, flip: 1 },
    ];
    for (const e of eyes) {
      const rx = 62;
      const openH = Math.max(2, (32 - mood * 5) * (1 - blink));

      fctx.save();
      fctx.beginPath();
      fctx.moveTo(e.cx - rx, e.cy + 4);
      fctx.quadraticCurveTo(e.cx - e.flip * 6, e.cy - openH * 1.55, e.cx + rx, e.cy + 2);
      fctx.quadraticCurveTo(e.cx, e.cy + openH * 1.15, e.cx - rx, e.cy + 4);
      fctx.closePath();
      fctx.fillStyle = '#f2eae0';
      fctx.fill();
      fctx.clip();

      // Deep olive-green iris with subtle radial etching strokes
      const ix = e.cx + lookX * 18;
      const iy = e.cy + lookY * 9 + 2;
      const ir = 34;
      const ig = fctx.createRadialGradient(ix, iy, 6, ix, iy, ir);
      ig.addColorStop(0, '#3a4218');
      ig.addColorStop(0.65, '#59632b');
      ig.addColorStop(1, '#262b11');
      fctx.fillStyle = ig;
      fctx.beginPath(); fctx.arc(ix, iy, ir, 0, Math.PI * 2); fctx.fill();

      fctx.strokeStyle = 'rgba(20, 24, 10, 0.5)';
      fctx.lineWidth = 1.6;
      for (let r = 0; r < 18; r++) {
        const a = (r / 18) * Math.PI * 2;
        fctx.beginPath();
        fctx.moveTo(ix + Math.cos(a) * 12, iy + Math.sin(a) * 12);
        fctx.lineTo(ix + Math.cos(a) * ir, iy + Math.sin(a) * ir);
        fctx.stroke();
      }

      // Deep velvety pupil + bright glossy off-center catchlight
      fctx.fillStyle = '#141210';
      fctx.beginPath(); fctx.arc(ix, iy, 15.5, 0, Math.PI * 2); fctx.fill();
      fctx.fillStyle = '#faf6ee';
      fctx.beginPath(); fctx.ellipse(ix - 9, iy - 7, 5.2, 4.2, -0.3, 0, Math.PI * 2); fctx.fill();
      fctx.beginPath(); fctx.arc(ix + 8, iy + 7, 2.2, 0, Math.PI * 2); fctx.fill();
      fctx.restore();

      // Heavy velvety drypoint upper lash line & crisp lower lid
      fctx.strokeStyle = '#1a1512';
      fctx.lineWidth = 5.4;
      fctx.lineCap = 'round';
      fctx.beginPath();
      fctx.moveTo(e.cx - rx - 3, e.cy + 4);
      fctx.quadraticCurveTo(e.cx - e.flip * 6, e.cy - openH * 1.55, e.cx + rx + 3, e.cy + 2);
      fctx.stroke();

      fctx.lineWidth = 2.6;
      fctx.beginPath();
      fctx.moveTo(e.cx - rx + 4, e.cy + 5);
      fctx.quadraticCurveTo(e.cx, e.cy + openH * 1.15, e.cx + rx - 4, e.cy + 3);
      fctx.stroke();

      // Delicate upper eyelid fold line
      fctx.lineWidth = 1.8;
      fctx.beginPath();
      fctx.moveTo(e.cx - rx * 0.78, e.cy - openH * 0.9 - 9);
      fctx.quadraticCurveTo(e.cx, e.cy - openH * 1.5 - 10, e.cx + rx * 0.78, e.cy - openH * 0.9 - 9);
      fctx.stroke();

      // Individual feathery outward-fanning drypoint eyelashes!
      fctx.lineWidth = 2.2;
      for (let l = 0; l < 8; l++) {
        const t = l / 7;
        const lx = e.cx + e.flip * (rx * (-0.1 + t * 1.05));
        const ly = e.cy - openH * (1.2 - t * 0.95);
        fctx.beginPath();
        fctx.moveTo(lx, ly);
        fctx.quadraticCurveTo(lx + e.flip * (8 + t * 10), ly - 10, lx + e.flip * (13 + t * 14), ly - 16 + t * 8);
        fctx.stroke();
      }
    }

    // Two tiny softly angled nostrils
    fctx.fillStyle = '#1b1613';
    fctx.beginPath(); fctx.ellipse(W * 0.5 - 32, 502, 8.2, 4.8, -0.22, 0, Math.PI * 2); fctx.fill();
    fctx.beginPath(); fctx.ellipse(W * 0.5 + 32, 502, 8.2, 4.8, 0.22, 0, Math.PI * 2); fctx.fill();

    // Deadpan straight horizontal drypoint mouth
    fctx.strokeStyle = '#1b1613';
    fctx.lineWidth = 5.6;
    fctx.lineCap = 'round';
    fctx.beginPath();
    const smirk = mood > 0.5 ? -10 : 0;
    fctx.moveTo(W * 0.5 - 86, 560);
    fctx.quadraticCurveTo(W * 0.5, 564 - smirk * 0.4, W * 0.5 + 86, 558 + smirk);
    fctx.stroke();

    // Small faint smudge beside mouth + crooked hand-drawn X-bandage on right cheek!
    const mouthSmudge = fctx.createRadialGradient(W * 0.5 + 102, 578, 2, W * 0.5 + 102, 578, 16);
    mouthSmudge.addColorStop(0, 'rgba(55, 45, 40, 0.35)');
    mouthSmudge.addColorStop(1, 'rgba(55, 45, 40, 0)');
    fctx.fillStyle = mouthSmudge;
    fctx.beginPath(); fctx.arc(W * 0.5 + 102, 578, 16, 0, Math.PI * 2); fctx.fill();

    fctx.save();
    fctx.translate(W * 0.5 + 178, 536);
    fctx.rotate(-0.14);
    for (const ang of [-0.72, 0.78]) {
      fctx.save();
      fctx.rotate(ang);
      fctx.fillStyle = '#eed9c8';
      fctx.strokeStyle = '#1d1714';
      fctx.lineWidth = 3.0;
      fctx.beginPath();
      fctx.rect(-38, -12, 76, 24);
      fctx.fill();
      fctx.stroke();
      fctx.restore();
    }
    fctx.restore();

    faceTex.needsUpdate = true;
  }
  redrawFace(0, 0, 0, 0);

  /* ---- Authentic Wide-Cheeked Nara Portrait Bust Positioned with Dress Button Visible ---- */
  const girl = new THREE.Group();
  girl.position.set(0, -1.58, 0);
  scene.add(girl);

  const headGeo = new THREE.SphereGeometry(1.96, 56, 40);
  const hp = headGeo.attributes.position;
  for (let i = 0; i < hp.count; i++) {
    let x = hp.getX(i);
    let y = hp.getY(i);
    let z = hp.getZ(i);
    const ny = y / 1.96;
    // Iconic Nara silhouette: narrower rounded crown, plump wide lower cheeks, softly tucked chin!
    const cheekBulge = Math.exp(-Math.pow((ny + 0.32) * 2.1, 2)) * 0.24;
    const crownTaper = Math.max(0, ny) * 0.14;
    x *= 0.92 + cheekBulge - crownTaper;
    y *= 1.07;
    z *= 0.78;
    if (ny < -0.68) y += (-0.68 - ny) * 0.2;
    hp.setXYZ(i, x, y, z);
  }
  headGeo.computeVertexNormals();
  headGeo.rotateY(-Math.PI / 2);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.95, 0);
  girl.add(headGroup);

  headGroup.add(new THREE.Mesh(
    headGeo,
    makeEtchingMat({ color: '#ffffff', mapTex: faceTex, stipple: 0.1, outlineWidth: 0.045 })
  ));

  // Crimson-red dress, rounded ivory Peter Pan collar & golden-ochre button
  const dress = new THREE.Mesh(
    new THREE.CylinderGeometry(0.88, 1.52, 2.2, 28),
    makeEtchingMat({ color: '#d42c2c', stipple: 0.26, outlineWidth: 0.09 })
  );
  dress.position.set(0, -0.78, -0.1);
  dress.scale.set(1.0, 1.0, 0.62);
  girl.add(dress);

  const collarMat = makeEtchingMat({ color: '#f0dfd0', stipple: 0.18, outlineWidth: 0.1 });
  for (const side of [-1, 1]) {
    const flap = new THREE.Mesh(new THREE.SphereGeometry(0.58, 18, 12), collarMat);
    flap.scale.set(1.18, 0.42, 0.54);
    flap.position.set(side * 0.44, 0.0, 0.44);
    flap.rotation.z = -side * 0.24;
    girl.add(flap);
  }

  const button = new THREE.Mesh(
    new THREE.CylinderGeometry(0.23, 0.23, 0.1, 20),
    makeEtchingMat({ color: '#ebb01e', stipple: 0.16, outlineWidth: 0.12 })
  );
  button.rotation.x = Math.PI / 2;
  button.position.set(0, -0.55, 0.74);
  girl.add(button);

  /* ---- Delicate Hand-Etched Cross-Bandages Matching Painting 4's Exact Placement & Thin Linework ---- */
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
      ctx.lineWidth = 2.6;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(-w * 0.5, -h * 0.48);
      ctx.lineTo(w * 0.5, -h * 0.52);
      ctx.lineTo(w * 0.48, h * 0.5);
      ctx.lineTo(-w * 0.51, h * 0.47);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Delicate etched hatch ticks along tape ends
      ctx.lineWidth = 1.6;
      for (let i = -3; i <= 3; i++) {
        const y = i * (h * 0.13);
        ctx.beginPath();
        ctx.moveTo(-w * 0.5, y); ctx.lineTo(-w * 0.5 + 8, y + 1.5);
        ctx.moveTo(w * 0.5, y); ctx.lineTo(w * 0.5 - 8, y - 1.5);
        ctx.stroke();
      }
      ctx.restore();
    };

    drawTape(178, 52, -0.14);
    drawTape(192, 66, 1.38);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  const bandageTex = makeHandDrawnBandageTex();
  function makeBandageMesh(scale = 1.0) {
    return new THREE.Mesh(
      new THREE.PlaneGeometry(1.65 * scale, 1.65 * scale),
      new THREE.MeshBasicMaterial({ map: bandageTex, transparent: true, depthWrite: false, side: THREE.DoubleSide })
    );
  }

  // Exact signature 2 floating cross-bandages in the sky (upper-left smaller tilted, upper-right larger!)
  const bandages = [];
  const initBandages = [
    { x: -3.25, y: 1.78, z: -0.4, s: 0.92, rot: -0.52 },
    { x: 2.9, y: 2.82, z: -0.3, s: 1.28, rot: -0.06 },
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
        b.userData.home.set((rand() - 0.5) * 7.8, 0.8 + rand() * 2.8, -0.4 - rand() * 1.0);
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
      pt.x = THREE.MathUtils.clamp(pt.x, -5.0, 5.0);
      pt.y = THREE.MathUtils.clamp(pt.y, -2.0, 3.6);
      catcher.position.set(pt.x, pt.y, 1.4);
      catchNearbyOrSpawn(pt);
    }
  };

  setStatus('Move pointer or WASD (her olive eyes follow!) · Click or Space to catch & float bandages');

  /* ---- Full-Screen Archival Rag-Paper, Rosin Grain & Debossed Plate-Mark Post-Processing ---- */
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
      vec2 px = 1.1 / uResolution;
      vec3 c = texture2D(uColorTex, vUv).rgb;

      // Ultra-thin hand-etched drypoint silhouette line (clean, never heavy cartoon black!)
      float dL = linearizeDepth(texture2D(uDepthTex, vUv - vec2(px.x, 0.0)).r, uNear, uFar);
      float dR = linearizeDepth(texture2D(uDepthTex, vUv + vec2(px.x, 0.0)).r, uNear, uFar);
      float dD = linearizeDepth(texture2D(uDepthTex, vUv - vec2(0.0, px.y)).r, uNear, uFar);
      float dU = linearizeDepth(texture2D(uDepthTex, vUv + vec2(0.0, px.y)).r, uNear, uFar);
      float dEdge = abs(dR - dL) + abs(dU - dD);
      vec4 paper = texture2D(uFbm, vUv * vec2(14.0, 10.0));
      float drypoint = smoothstep(0.85, 2.2, dEdge + (paper.a - 0.5) * 0.25);
      c = mix(c, vec3(0.14, 0.12, 0.11), drypoint * 0.65);

      float fineGrain = (texture2D(uFbm, vUv * vec2(32.0, 24.0)).a - 0.5) * 0.055;
      c += fineGrain;

      // Crisp archival white printmaking rag-paper margin & debossed copperplate plate-mark!
      vec2 margin = vec2(0.06, 0.055);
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
      catcher.position.x = THREE.MathUtils.clamp(catcher.position.x + ax.x * dt * 5.8, -5.0, 5.0);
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

    camera.lookAt(0, 0.55, 0);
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
