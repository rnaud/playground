import * as THREE from 'three';
import {
  GLSL_NOISE,
  PainterlyPipeline,
  makeFbmTexture,
  mulberry32,
} from '../lib/common.js';

/**
 * Yoshitomo Nara Intaglio Print — Etching, Aquatint & Drypoint ("Aquatint Sky")
 * Smooth cerulean-to-seafoam rosin-grain aquatint sky with foul-biting specks,
 * sleek sculpted Nara portrait bust with warm mottled ochre-sienna aquatint hair
 * & hand-drawn jagged bangs, wide-set tracking olive-green drypoint eyes,
 * crimson dress + Peter Pan collar, hand-drawn floating X-bandages, and debossed
 * archival rag-paper plate-mark border.
 */
export function createDemo(api) {
  const { renderer, input, audio, setStatus, captureMode } = api;
  const rand = mulberry32(2002);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#74b0c7');

  const camera = new THREE.PerspectiveCamera(34, window.innerWidth / window.innerHeight, 0.2, 80);
  camera.position.set(0, 0.55, 11.4);

  const fbmTex = makeFbmTexture(256, 2002);
  const sharedTime = { value: 0 };

  function makeAquatintMat({
    color = '#edd1bf',
    shadeColor = '#c2a492',
    stipple = 0.28,
    outlineStrength = 0.72,
    faceTex = null,
  }) {
    return new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(color) },
        uShade: { value: new THREE.Color(shadeColor) },
        uStipple: { value: stipple },
        uOutline: { value: outlineStrength },
        uFbm: { value: fbmTex },
        uFaceTex: { value: faceTex },
        uHasFace: { value: faceTex ? 1.0 : 0.0 },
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
        uniform vec3 uShade;
        uniform float uStipple;
        uniform float uOutline;
        uniform sampler2D uFbm;
        uniform sampler2D uFaceTex;
        uniform float uHasFace;
        varying vec3 vNormal;
        varying vec3 vWorldPos;
        varying vec2 vUv;

        void main() {
          vec3 N = normalize(vNormal);
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 L = normalize(vec3(-0.1, 0.45, 0.95));

          vec2 gUv = vWorldPos.xy * 2.6;
          vec4 n2 = texture2D(uFbm, gUv * 6.0);
          float rosin = texture2D(uFbm, gl_FragCoord.xy * 0.015).a;

          float ndl = dot(N, L) * 0.5 + 0.5;
          float tone = smoothstep(0.18, 0.78, ndl + (rosin - 0.5) * 0.2);
          vec3 col = mix(uShade, uColor, tone);

          if (uHasFace > 0.5) {
            vec4 f = texture2D(uFaceTex, vUv);
            col = mix(col, f.rgb, f.a);
          }

          col = mix(col, col * 0.84, (1.0 - rosin) * uStipple * 0.35);

          // Delicate fuzzy drypoint silhouette line
          float rim = 1.0 - max(dot(N, V), 0.0);
          float burr = (n2.r - 0.5) * 0.1;
          float inkEdge = smoothstep(0.68 + burr, 0.84 + burr, rim) * uOutline;
          col = mix(col, vec3(0.12, 0.1, 0.09), inkEdge);

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
  }

  /* ---- Cerulean-to-Seafoam Rosin Aquatint Sky Plate ---- */
  const skyPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(26, 20),
    new THREE.ShaderMaterial({
      uniforms: { uFbm: { value: fbmTex }, uTime: sharedTime },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uFbm;
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          vec4 n1 = texture2D(uFbm, vUv * vec2(3.2, 2.6));
          vec4 n2 = texture2D(uFbm, vUv * vec2(14.0, 11.0));
          vec4 n3 = texture2D(uFbm, vUv * vec2(32.0, 26.0));

          vec3 topBlue = vec3(0.24, 0.55, 0.73);
          vec3 midCyan = vec3(0.49, 0.72, 0.79);
          vec3 botMint = vec3(0.71, 0.82, 0.8);

          float gy = clamp(vUv.y + (n1.r - 0.5) * 0.07, 0.0, 1.0);
          vec3 col = mix(botMint, midCyan, smoothstep(0.05, 0.58, gy));
          col = mix(col, topBlue, smoothstep(0.48, 0.98, gy));

          float wipe = sin(vUv.y * 42.0 + n1.g * 4.0) * 0.014;
          col += wipe + (n2.r - 0.5) * 0.048;

          float speck1 = smoothstep(0.96, 0.99, n2.a * n1.g);
          float speck2 = smoothstep(0.978, 0.996, n3.a);
          col = mix(col, vec3(0.14, 0.17, 0.19), clamp(speck1 * 0.75 + speck2 * 0.65, 0.0, 1.0) * 0.7);

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
  );
  skyPlane.position.set(0, 0.5, -6.5);
  scene.add(skyPlane);

  /* ---- Unified Hand-Etched Nara Head Canvas (Sleek Mottled Sienna Bob + Jagged Bangs + Olive Eyes + Cheek Bandage!) ---- */
  const faceCanvas = document.createElement('canvas');
  faceCanvas.width = 1024;
  faceCanvas.height = 512;
  const fctx = faceCanvas.getContext('2d');
  const faceTex = new THREE.CanvasTexture(faceCanvas);
  faceTex.colorSpace = THREE.SRGBColorSpace;

  // Pre-render the static mottled aquatint hair + freckles layer onto an offscreen canvas so redraws are instant!
  const baseLayer = document.createElement('canvas');
  baseLayer.width = 1024;
  baseLayer.height = 512;
  const bctx = baseLayer.getContext('2d');

  // Warm porcelain cream-peach skin ground
  bctx.fillStyle = '#ebd0be';
  bctx.fillRect(0, 0, 1024, 512);

  // Subtle aquatint rosin stipple across face
  for (let i = 0; i < 650; i++) {
    const x = 320 + rand() * 384;
    const y = 170 + rand() * 250;
    bctx.fillStyle = `rgba(62, 46, 38, ${0.06 + rand() * 0.16})`;
    bctx.beginPath();
    bctx.arc(x, y, 0.8 + rand() * 1.5, 0, Math.PI * 2);
    bctx.fill();
  }
  // Delicate forehead/nose smudge (very subtle, authentic aquatint wipe!)
  const smudge = bctx.createRadialGradient(512, 248, 4, 512, 248, 26);
  smudge.addColorStop(0, 'rgba(110, 96, 88, 0.16)');
  smudge.addColorStop(1, 'rgba(110, 96, 88, 0)');
  bctx.fillStyle = smudge;
  bctx.beginPath();
  bctx.arc(512, 248, 26, 0, Math.PI * 2);
  bctx.fill();

  // Cheek freckles
  for (let i = 0; i < 75; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const fx = 512 + side * (78 + rand() * 82);
    const fy = 278 + (rand() - 0.15) * 76;
    bctx.fillStyle = `rgba(42, 30, 22, ${0.28 + rand() * 0.45})`;
    bctx.beginPath();
    bctx.arc(fx, fy, 1.0 + rand() * 2.0, 0, Math.PI * 2);
    bctx.fill();
  }

  // Sleek Fitted Nara Bob Hair wrapping top & sides cleanly around the wide face!
  bctx.save();
  bctx.beginPath();
  bctx.moveTo(0, 0);
  bctx.lineTo(1024, 0);
  bctx.lineTo(1024, 388);
  bctx.lineTo(722, 388);
  // Right cheek inner hair frame curving up into jagged bangs!
  bctx.quadraticCurveTo(682, 268, 668, 178);
  // Hand-drawn Nara jagged bangs across forehead!
  const bangPts = [
    [645, 198], [620, 174], [596, 192], [568, 168], [540, 190],
    [512, 166], [482, 190], [456, 170], [428, 194], [402, 174], [374, 196], [356, 178],
  ];
  for (const [bx, by] of bangPts) bctx.lineTo(bx, by);
  // Left cheek inner hair frame
  bctx.quadraticCurveTo(342, 268, 302, 388);
  bctx.lineTo(0, 388);
  bctx.closePath();

  // Warm ochre-sienna hair fill
  const hairGrad = bctx.createLinearGradient(0, 20, 0, 240);
  hairGrad.addColorStop(0, '#c77426');
  hairGrad.addColorStop(0.6, '#b8621c');
  hairGrad.addColorStop(1, '#994d14');
  bctx.fillStyle = hairGrad;
  bctx.fill();

  // Clip & paint authentic mottled aquatint rosin blotches inside the hair!
  bctx.clip();
  for (let i = 0; i < 1600; i++) {
    const hx = rand() * 1024;
    const hy = rand() * 388;
    const rad = 2.5 + rand() * 9.5;
    bctx.fillStyle = rand() > 0.36 ? `rgba(115, 52, 12, ${0.22 + rand() * 0.36})` : `rgba(230, 160, 74, ${0.22 + rand() * 0.25})`;
    bctx.beginPath();
    bctx.ellipse(hx, hy, rad, rad * (0.5 + rand() * 0.7), rand() * Math.PI, 0, Math.PI * 2);
    bctx.fill();
  }
  // Characteristic drypoint scratch marks on top crown of hair!
  bctx.strokeStyle = 'rgba(28, 18, 12, 0.75)';
  bctx.lineWidth = 2.6;
  for (let i = 0; i < 24; i++) {
    const sx = 410 + i * 9 + (rand() - 0.5) * 6;
    const sy = 96 + (rand() - 0.5) * 28;
    bctx.beginPath();
    bctx.moveTo(sx, sy);
    bctx.lineTo(sx + (rand() - 0.5) * 18, sy + 18 + rand() * 18);
    bctx.stroke();
  }
  bctx.restore();

  // Crisp drypoint hairline border along the jagged bangs & side locks!
  bctx.strokeStyle = '#1b1613';
  bctx.lineWidth = 3.2;
  bctx.lineJoin = 'round';
  bctx.beginPath();
  bctx.moveTo(722, 370);
  bctx.quadraticCurveTo(682, 268, 668, 178);
  for (const [bx, by] of bangPts) bctx.lineTo(bx, by);
  bctx.quadraticCurveTo(342, 268, 302, 370);
  bctx.stroke();

  function redrawFace(lookX, lookY, blink, mood) {
    fctx.drawImage(baseLayer, 0, 0);

    // Wide-set almond olive-green Nara eyes!
    const eyeCenters = [
      { cx: 416, cy: 256, flip: -1 },
      { cx: 608, cy: 256, flip: 1 },
    ];
    for (const e of eyeCenters) {
      const rx = 42;
      const openH = Math.max(2, (22 - mood * 4) * (1 - blink));

      fctx.save();
      fctx.beginPath();
      fctx.moveTo(e.cx - rx, e.cy + 2);
      fctx.quadraticCurveTo(e.cx, e.cy - openH * 1.45, e.cx + rx, e.cy + 2);
      fctx.quadraticCurveTo(e.cx, e.cy + openH * 1.2, e.cx - rx, e.cy + 2);
      fctx.closePath();
      fctx.fillStyle = '#f2eae0';
      fctx.fill();
      fctx.clip();

      const ix = e.cx + lookX * 13;
      const iy = e.cy + lookY * 6;
      fctx.beginPath();
      fctx.arc(ix, iy, 22, 0, Math.PI * 2);
      fctx.fillStyle = '#4e5926';
      fctx.fill();

      fctx.strokeStyle = 'rgba(24, 28, 12, 0.55)';
      fctx.lineWidth = 1.4;
      for (let r = 0; r < 14; r++) {
        const a = (r / 14) * Math.PI * 2;
        fctx.beginPath();
        fctx.moveTo(ix + Math.cos(a) * 8, iy + Math.sin(a) * 8);
        fctx.lineTo(ix + Math.cos(a) * 22, iy + Math.sin(a) * 22);
        fctx.stroke();
      }
      fctx.beginPath();
      fctx.arc(ix, iy, 10.2, 0, Math.PI * 2);
      fctx.fillStyle = '#181512';
      fctx.fill();
      fctx.beginPath();
      fctx.arc(ix - 5.5, iy - 5, 3.5, 0, Math.PI * 2);
      fctx.fillStyle = '#faf5ed';
      fctx.fill();
      fctx.restore();

      fctx.strokeStyle = '#1b1613';
      fctx.lineWidth = 3.6;
      fctx.lineCap = 'round';
      fctx.beginPath();
      fctx.moveTo(e.cx - rx - 2, e.cy + 2);
      fctx.quadraticCurveTo(e.cx, e.cy - openH * 1.45, e.cx + rx + 2, e.cy + 2);
      fctx.stroke();

      fctx.lineWidth = 2.2;
      fctx.beginPath();
      fctx.moveTo(e.cx - rx + 2, e.cy + 3);
      fctx.quadraticCurveTo(e.cx, e.cy + openH * 1.2, e.cx + rx - 2, e.cy + 3);
      fctx.stroke();

      fctx.lineWidth = 1.5;
      fctx.beginPath();
      fctx.moveTo(e.cx - rx * 0.85, e.cy - openH * 0.9 - 6);
      fctx.quadraticCurveTo(e.cx, e.cy - openH * 1.55 - 7, e.cx + rx * 0.85, e.cy - openH * 0.9 - 6);
      fctx.stroke();

      // Feathery outer drypoint lashes
      fctx.lineWidth = 1.8;
      for (let l = 0; l < 6; l++) {
        const t = l / 5;
        const lx = e.cx + e.flip * (rx * (0.2 + t * 0.82));
        const ly = e.cy - openH * (1.0 - t * 0.72);
        fctx.beginPath();
        fctx.moveTo(lx, ly);
        fctx.lineTo(lx + e.flip * (7 + t * 6), ly - 9 + t * 4);
        fctx.stroke();
      }
    }

    // Two tiny drypoint nostrils
    fctx.fillStyle = '#1c1714';
    fctx.beginPath(); fctx.ellipse(488, 304, 5.8, 3.8, -0.22, 0, Math.PI * 2); fctx.fill();
    fctx.beginPath(); fctx.ellipse(536, 304, 5.8, 3.8, 0.22, 0, Math.PI * 2); fctx.fill();

    // Deadpan horizontal Nara mouth
    fctx.strokeStyle = '#1b1613';
    fctx.lineWidth = 4.4;
    fctx.lineCap = 'round';
    fctx.beginPath();
    const smirk = mood > 0.5 ? -8 : 0;
    fctx.moveTo(458, 344);
    fctx.quadraticCurveTo(512, 346 - smirk * 0.4, 566, 342 + smirk);
    fctx.stroke();

    // Hand-drawn X-bandage stuck on right cheek
    fctx.save();
    fctx.translate(604, 326);
    fctx.rotate(-0.16);
    for (const ang of [-0.72, 0.78]) {
      fctx.save();
      fctx.rotate(ang);
      fctx.fillStyle = '#eed8c7';
      fctx.strokeStyle = '#1c1714';
      fctx.lineWidth = 2.4;
      fctx.beginPath();
      fctx.rect(-26, -8.5, 52, 17);
      fctx.fill();
      fctx.stroke();
      fctx.restore();
    }
    fctx.restore();

    faceTex.needsUpdate = true;
  }
  redrawFace(0, 0, 0, 0);

  /* ---- Sleek Unified Sculpted Nara Head + Dress ---- */
  const girl = new THREE.Group();
  girl.position.set(0, -1.65, 0);
  scene.add(girl);

  const headGeo = new THREE.SphereGeometry(2.02, 48, 36);
  const hp = headGeo.attributes.position;
  for (let i = 0; i < hp.count; i++) {
    let x = hp.getX(i);
    let y = hp.getY(i);
    let z = hp.getZ(i);
    const ny = y / 2.02;
    const cheekBulge = Math.exp(-Math.pow((ny + 0.28) * 2.4, 2)) * 0.16;
    x *= 0.96 + cheekBulge - Math.max(0, ny) * 0.12;
    y *= 1.12;
    z *= 0.8;
    if (ny < -0.62) y += (-0.62 - ny) * 0.24;
    hp.setXYZ(i, x, y, z);
  }
  headGeo.computeVertexNormals();
  headGeo.rotateY(-Math.PI / 2);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 2.08, 0);
  girl.add(headGroup);

  const headMesh = new THREE.Mesh(
    headGeo,
    makeAquatintMat({
      color: '#ffffff',
      shadeColor: '#d9c2b4',
      stipple: 0.22,
      outlineStrength: 0.74,
      faceTex,
    })
  );
  headGroup.add(headMesh);

  const dressMat = makeAquatintMat({ color: '#d42c2c', shadeColor: '#941c1c', stipple: 0.36, outlineStrength: 0.75 });
  const collarMat = makeAquatintMat({ color: '#f2e0ce', shadeColor: '#cbb6a2', stipple: 0.24, outlineStrength: 0.76 });
  const buttonMat = makeAquatintMat({ color: '#ebb01e', shadeColor: '#b57b0e', stipple: 0.2, outlineStrength: 0.78 });

  const dress = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 1.62, 2.2, 24), dressMat);
  dress.position.set(0, -0.65, -0.08);
  dress.scale.set(1.0, 1.0, 0.65);
  girl.add(dress);

  for (const side of [-1, 1]) {
    const flap = new THREE.Mesh(new THREE.SphereGeometry(0.6, 16, 12), collarMat);
    flap.scale.set(1.15, 0.45, 0.56);
    flap.position.set(side * 0.46, 0.12, 0.44);
    flap.rotation.z = -side * 0.24;
    girl.add(flap);
  }

  const button = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.12, 18), buttonMat);
  button.rotation.x = Math.PI / 2;
  button.position.set(0, -0.45, 0.72);
  girl.add(button);

  /* ---- Hand-Drawn Etched Cross-Bandage Sprites (Wobbly Drypoint Ink & End-Hatch Ticks!) ---- */
  function makeHandDrawnBandageTex() {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 256, 256);

    const drawTape = (w, h, ang) => {
      ctx.save();
      ctx.translate(128, 128);
      ctx.rotate(ang);
      ctx.fillStyle = '#edd8c6';
      ctx.strokeStyle = '#1b1613';
      ctx.lineWidth = 4.2;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(-w * 0.5, -h * 0.48);
      ctx.lineTo(w * 0.5, -h * 0.52);
      ctx.lineTo(w * 0.48, h * 0.5);
      ctx.lineTo(-w * 0.51, h * 0.47);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Tiny drypoint hatch marks along tape ends (just like the print!)
      ctx.lineWidth = 2.2;
      for (let i = -3; i <= 3; i++) {
        const y = i * (h * 0.12);
        ctx.beginPath();
        ctx.moveTo(-w * 0.5, y);
        ctx.lineTo(-w * 0.5 + 10, y + 2);
        ctx.moveTo(w * 0.5, y);
        ctx.lineTo(w * 0.5 - 10, y - 2);
        ctx.stroke();
      }
      ctx.restore();
    };

    drawTape(190, 56, -0.22);
    drawTape(196, 62, 1.32);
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

  const bandages = [];
  const initBandages = [
    { x: -3.25, y: 2.15, z: -0.4, s: 0.92, rot: -0.48 },
    { x: 2.85, y: 2.75, z: -0.3, s: 1.25, rot: -0.14 },
    { x: -4.45, y: -0.65, z: -1.4, s: 0.68, rot: 0.35 },
    { x: 4.35, y: 0.15, z: -1.2, s: 0.72, rot: -0.45 },
  ];
  for (const b of initBandages) {
    const m = makeBandageMesh(b.s);
    m.position.set(b.x, b.y, b.z);
    m.rotation.z = b.rot;
    m.userData = { home: new THREE.Vector3(b.x, b.y, b.z), phase: rand() * 6.28, spin: (rand() - 0.5) * 0.3 };
    scene.add(m);
    bandages.push(m);
  }

  const catcher = new THREE.Group();
  catcher.add(
    new THREE.Mesh(new THREE.RingGeometry(0.22, 0.28, 20), new THREE.MeshBasicMaterial({ color: '#1b1613', side: THREE.DoubleSide })),
    new THREE.Mesh(new THREE.CircleGeometry(0.11, 16), new THREE.MeshBasicMaterial({ color: '#f2e0ce' }))
  );
  catcher.position.set(-1.6, 2.2, 1.4);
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
        b.userData.home.set((rand() - 0.5) * 8.2, 0.2 + rand() * 3.4, -0.5 - rand() * 1.4);
        audio.chord([523.25, 659.25, 783.99], 0.5, 'sine', 0.05);
        setStatus(`Caught ${caughtCount} floating X-bandage${caughtCount === 1 ? '' : 's'} · Watch her olive eyes!`);
        break;
      }
    }
    if (!hitAny) {
      const p = targetPos || catcher.position;
      const m = makeBandageMesh(0.72 + rand() * 0.35);
      m.position.set(p.x, p.y, -0.4);
      m.rotation.z = (rand() - 0.5) * 1.2;
      m.userData = { home: m.position.clone(), phase: rand() * 6.28, pop: 1.0, spin: (rand() - 0.5) * 0.35 };
      scene.add(m);
      bandages.push(m);
      if (bandages.length > 12) scene.remove(bandages.shift());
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
      pt.x = THREE.MathUtils.clamp(pt.x, -5.2, 5.2);
      pt.y = THREE.MathUtils.clamp(pt.y, -2.2, 3.8);
      catcher.position.set(pt.x, pt.y, 1.4);
      catchNearbyOrSpawn(pt);
    }
  };

  setStatus('Move pointer or WASD (her olive eyes follow!) · Click or Space to catch & float bandages');

  /* ---- Full-Screen Intaglio Rag-Paper, Rosin Grain & Debossed Plate-Mark Post-Processing ---- */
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
      vec2 px = 1.25 / uResolution;
      vec3 c = texture2D(uColorTex, vUv).rgb;

      float dL = linearizeDepth(texture2D(uDepthTex, vUv - vec2(px.x, 0.0)).r, uNear, uFar);
      float dR = linearizeDepth(texture2D(uDepthTex, vUv + vec2(px.x, 0.0)).r, uNear, uFar);
      float dD = linearizeDepth(texture2D(uDepthTex, vUv - vec2(0.0, px.y)).r, uNear, uFar);
      float dU = linearizeDepth(texture2D(uDepthTex, vUv + vec2(0.0, px.y)).r, uNear, uFar);
      float dEdge = abs(dR - dL) + abs(dU - dD);
      vec4 paper = texture2D(uFbm, vUv * vec2(12.0, 9.0));
      float drypoint = smoothstep(0.65, 1.9, dEdge + (paper.a - 0.5) * 0.2);
      c = mix(c, vec3(0.12, 0.1, 0.09), drypoint * 0.72);

      float fineGrain = (texture2D(uFbm, vUv * vec2(28.0, 22.0)).a - 0.5) * 0.06;
      c += fineGrain;
      c *= vec3(1.01, 0.99, 0.96);

      vec2 margin = vec2(0.055, 0.055);
      vec2 dEdgeBox = min(vUv, 1.0 - vUv);
      float inPlate = step(margin.x, dEdgeBox.x) * step(margin.y, dEdgeBox.y);
      float plateLine = smoothstep(0.0045, 0.0, abs(min(dEdgeBox.x - margin.x, dEdgeBox.y - margin.y)));

      vec3 ragPaper = vec3(0.945, 0.93, 0.90) + fineGrain * 0.45;
      vec3 finalCol = mix(ragPaper, c, inPlate);
      finalCol = mix(finalCol, finalCol * 0.82, plateLine * 0.65);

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
      catcher.position.x = THREE.MathUtils.clamp(catcher.position.x + ax.x * dt * 5.8, -5.2, 5.2);
      catcher.position.y = THREE.MathUtils.clamp(catcher.position.y + ax.y * dt * 5.8, -2.0, 3.8);
    } else if (!captureMode) {
      catcher.position.x = THREE.MathUtils.lerp(catcher.position.x, input.pointer.x * 4.5, dt * 3.5);
      catcher.position.y = THREE.MathUtils.lerp(catcher.position.y, input.pointer.y * 3.0 + 0.5, dt * 3.5);
    }

    for (const b of bandages) {
      b.position.lerp(
        new THREE.Vector3(
          b.userData.home.x + Math.sin(elapsed * 0.7 + b.userData.phase) * 0.22,
          b.userData.home.y + Math.cos(elapsed * 0.9 + b.userData.phase) * 0.25,
          b.userData.home.z
        ),
        Math.min(1, dt * 3.5)
      );
      b.rotation.z += b.userData.spin * dt * 0.2;
      if (b.userData.pop > 0) {
        b.userData.pop = Math.max(0, b.userData.pop - dt * 3.0);
        b.scale.setScalar(1 + Math.sin(b.userData.pop * Math.PI) * 0.25);
      }
    }

    const lookX = captureMode ? 0.0 : THREE.MathUtils.clamp(catcher.position.x * 0.22, -1, 1);
    const lookY = captureMode ? 0.0 : THREE.MathUtils.clamp(-(catcher.position.y - 0.5) * 0.22, -1, 1);

    headGroup.rotation.y = THREE.MathUtils.lerp(headGroup.rotation.y, lookX * 0.22, dt * 4);
    headGroup.rotation.x = THREE.MathUtils.lerp(headGroup.rotation.x, lookY * 0.12, dt * 4);
    headGroup.rotation.z = Math.sin(elapsed * 0.65) * 0.025 - lookX * 0.05;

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
      girl.rotation.y = THREE.MathUtils.clamp(girl.rotation.y + drag.dx * 0.004, -0.45, 0.45);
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
