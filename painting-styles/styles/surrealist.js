import * as THREE from 'three';
import {
  PainterlyPipeline,
  makeCraquelureTexture,
  makeFbmTexture,
  mulberry32,
} from '../lib/common.js';

/**
 * 1930s Salvador Dalí Surrealist Glazed Oil — "The Long Shadow"
 * Rebuilt to closely match Painting 6:
 * - Split world: hyper-lucid sapphire-to-canary Mediterranean sunset over a bright
 *   ochre-olive desert plain on the left, bisected by a monumental smooth terracotta
 *   cylinder into an abyssal cracked-oil obsidian tenebrism void on the right
 * - Sculpted baroque S-scroll pedestal with seated pensive figure & classical bust,
 *   distant fluted columns, and 3 tiny sunlit figures casting razor-sharp long shadows
 * - Classical chiaroscuro closed-eyed Dalí 3/4-profile visage with subtle taupe closed
 *   eyelids, slender aquiline nose, ant-swarming mouth, continuous ivory shoulder &
 *   luminous verdigris-emerald bust cradled in a rippling dark-and-ivory shell collar
 * - Voluminous, sculptural chiaroscuro liquid-membrane waves streaming rightward
 */
export function createDemo(api) {
  const { renderer, input, audio, setStatus, captureMode } = api;

  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#090807');

  const camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.2, 220);
  camera.position.set(-1.35, 3.6, 15.2);

  const fbmTex = makeFbmTexture(256, 1931);
  const crackTex = makeCraquelureTexture(512, 34, 31);
  const sharedTime = { value: 0 };
  const dreamPulse = { value: 0.0 };

  /* ---- Warm Low Mediterranean Sunset Lighting Casting Crisp Long Shadows ---- */
  const sunLight = new THREE.DirectionalLight('#fff2c4', 4.2);
  sunLight.position.set(-28, 7.8, -10);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 2;
  sunLight.shadow.camera.far = 90;
  sunLight.shadow.camera.left = -28;
  sunLight.shadow.camera.right = 28;
  sunLight.shadow.camera.top = 22;
  sunLight.shadow.camera.bottom = -22;
  sunLight.shadow.bias = -0.0005;
  scene.add(sunLight);

  const skyFill = new THREE.HemisphereLight('#63a4e6', '#8a6b22', 1.45);
  scene.add(skyFill);

  const warmBounce = new THREE.DirectionalLight('#ffe499', 1.1);
  warmBounce.position.set(-18, 12, 12);
  scene.add(warmBounce);

  /* ---- Split Sky Backdrop: Sapphire-to-Canary Horizon Left -> Cracked Obsidian Void Right ---- */
  const skyDome = new THREE.Mesh(
    new THREE.PlaneGeometry(120, 68),
    new THREE.ShaderMaterial({
      uniforms: { uCrack: { value: crackTex }, uSunAngle: { value: 0.0 } },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uCrack;
        uniform float uSunAngle;
        varying vec2 vUv;
        void main() {
          vec3 sapphire = vec3(0.04, 0.30, 0.62);
          vec3 cerulean = vec3(0.18, 0.57, 0.86);
          vec3 canary = vec3(0.99, 0.92, 0.56);
          vec3 horizonGold = vec3(0.84, 0.68, 0.28);

          vec3 daySky = mix(canary, cerulean, smoothstep(0.35, 0.58, vUv.y));
          daySky = mix(daySky, sapphire, smoothstep(0.56, 0.96, vUv.y));
          float sunGlow = exp(-length((vUv - vec2(0.16 + uSunAngle * 0.07, 0.39)) * vec2(3.5, 6.0)));
          daySky += vec3(0.45, 0.36, 0.14) * sunGlow;
          daySky = mix(horizonGold * 0.78, daySky, smoothstep(0.31, 0.36, vUv.y));

          // Clean transition behind the monumental terracotta cylinder into pitch-black tenebrism void!
          float voidMask = smoothstep(0.28, 0.42, vUv.x);
          vec3 obsidian = vec3(0.028, 0.025, 0.024);
          vec3 col = mix(daySky, obsidian, voidMask);

          float crack = texture2D(uCrack, vUv * vec2(4.4, 3.0)).r;
          col += vec3(0.11, 0.10, 0.09) * crack * voidMask * 0.36;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
  );
  skyDome.position.set(0, 11.0, -34.0);
  scene.add(skyDome);

  /* ---- Sunlit Infinite Ochre-Olive Desert Plain (Crisp Long Shadows!) ---- */
  const plain = new THREE.Mesh(
    new THREE.PlaneGeometry(140, 120),
    new THREE.MeshStandardMaterial({ color: '#a8842a', roughness: 0.74, metalness: 0.03 })
  );
  plain.rotation.x = -Math.PI / 2;
  plain.receiveShadow = true;
  scene.add(plain);

  /* ---- Monumental Smooth Matte-Satin Terracotta Cylinder Bisecting Sky & Void ---- */
  const giantCylinder = new THREE.Mesh(
    new THREE.CylinderGeometry(5.6, 5.6, 26, 48),
    new THREE.MeshStandardMaterial({ color: '#c4341c', roughness: 0.44, metalness: 0.04 })
  );
  giantCylinder.position.set(-1.7, 13.0, -14.5);
  giantCylinder.castShadow = true;
  giantCylinder.receiveShadow = true;
  scene.add(giantCylinder);

  // Dark curving obsidian backdrop extending smoothly to the RIGHT of the monumental terracotta cylinder!
  const voidWall = new THREE.Mesh(new THREE.PlaneGeometry(46, 30), new THREE.MeshBasicMaterial({ color: '#080706' }));
  voidWall.position.set(21.0, 12.0, -15.2);
  scene.add(voidWall);

  /* ---- Distant Left Sunlit Vignette: Sculpted Baroque S-Scroll Pedestal, Columns & 3 Tiny Figures ---- */
  const stoneMat = new THREE.MeshStandardMaterial({ color: '#d4be8e', roughness: 0.52 });
  const darkSuitMat = new THREE.MeshStandardMaterial({ color: '#5c534c', roughness: 0.65 });
  const terraFigureMat = new THREE.MeshStandardMaterial({ color: '#d46c50', roughness: 0.46 });

  // Baroque S-scroll volute pedestal built from a real extruded S-curve!
  const pedestalGroup = new THREE.Group();
  pedestalGroup.position.set(-8.9, 0, -4.4);
  scene.add(pedestalGroup);

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.36, 2.2), stoneMat);
  plinth.position.y = 0.18;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  pedestalGroup.add(plinth);

  const scrollShape = new THREE.Shape();
  scrollShape.moveTo(-0.95, 0.35);
  scrollShape.bezierCurveTo(-0.9, 1.2, 0.55, 1.35, 0.5, 2.25);
  scrollShape.bezierCurveTo(0.45, 2.9, -0.45, 2.95, -0.5, 2.35);
  scrollShape.bezierCurveTo(-0.55, 1.95, -0.1, 1.85, -0.05, 2.2);
  scrollShape.bezierCurveTo(0.0, 2.45, 0.25, 2.4, 0.22, 2.15);
  scrollShape.bezierCurveTo(0.18, 1.65, -0.75, 1.45, -0.35, 0.35);
  scrollShape.closePath();
  const scrollMesh = new THREE.Mesh(
    new THREE.ExtrudeGeometry(scrollShape, { depth: 0.85, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05 }),
    stoneMat
  );
  scrollMesh.position.set(0.1, 0, -0.42);
  scrollMesh.castShadow = true;
  pedestalGroup.add(scrollMesh);

  // Seated pensive grey-suited figure with head in hand + classical bust balanced above
  const pensiveBody = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.72, 6, 10), darkSuitMat);
  pensiveBody.position.set(-0.22, 3.2, 0.08);
  pensiveBody.rotation.z = 0.2;
  pensiveBody.castShadow = true;
  pedestalGroup.add(pensiveBody);
  const pensiveHead = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), terraFigureMat);
  pensiveHead.position.set(-0.32, 3.85, 0.12);
  pensiveHead.castShadow = true;
  pedestalGroup.add(pensiveHead);
  const topBust = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 0.62, 10), stoneMat);
  topBust.position.set(-0.08, 4.42, 0.02);
  topBust.castShadow = true;
  pedestalGroup.add(topBust);

  // Distant slender classical columns casting crisp endless shadows
  for (const [cx, cz, ch] of [[-11.8, -14.5, 4.2], [-8.4, -15.4, 3.4], [-14.2, -10.5, 4.8]]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, ch, 12), stoneMat);
    col.position.set(cx, ch * 0.5, cz);
    col.castShadow = true; col.receiveShadow = true;
    scene.add(col);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.18, 0.58), stoneMat);
    cap.position.set(cx, ch + 0.09, cz);
    cap.castShadow = true;
    scene.add(cap);
  }

  // Three tiny sunlit terracotta figures casting razor-sharp parallel long shadows!
  for (let i = 0; i < 3; i++) {
    const fg = new THREE.Group();
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.68, 6, 8), terraFigureMat);
    torso.position.y = 0.84;
    torso.rotation.z = i === 0 ? -0.22 : i === 1 ? 0.18 : 0.06;
    torso.castShadow = true;
    const fHead = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), terraFigureMat);
    fHead.position.y = 1.4;
    fHead.castShadow = true;
    fg.add(torso, fHead);
    fg.position.set(-7.3 + i * 0.72, 0, -9.8 + (i === 2 ? -0.5 : 0));
    scene.add(fg);
  }

  /* ---- Masterpiece Academic Chiaroscuro Oil Visage, Continuous Bust & Sculptural Liquid-Membrane Collar! ---- */
  function makeDaliMasterTableauTex() {
    const r = mulberry32(1933);
    const c = document.createElement('canvas');
    c.width = 1280;
    c.height = 1152;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 1280, 1152);

    // ---- 1. Voluminous Sculptural Chiaroscuro Liquid-Hair & Seafoam Collar Folds (Normal-Offset Ribbons!) ----
    const drawBillowingWave = (pts, maxThick, midCol, hiCol) => {
      const n = pts.length;
      const upper = [];
      const lower = [];
      for (let i = 0; i < n; i++) {
        const pPrev = pts[Math.max(0, i - 1)];
        const pNext = pts[Math.min(n - 1, i + 1)];
        let dx = pNext[0] - pPrev[0];
        let dy = pNext[1] - pPrev[1];
        const len = Math.hypot(dx, dy) || 1;
        // Perpendicular normal to the curve!
        const nx = -dy / len;
        const ny = dx / len;
        const t = i / (n - 1);
        const swell = Math.sin(t * Math.PI) * (0.62 + 0.38 * Math.sin(t * Math.PI * 3.0));
        const halfW = maxThick * Math.max(0.08, swell);
        upper.push([pts[i][0] + nx * halfW, pts[i][1] + ny * halfW]);
        lower.push([pts[i][0] - nx * halfW, pts[i][1] - ny * halfW]);
      }
      const traceRibbon = (arrU, arrL) => {
        ctx.beginPath();
        ctx.moveTo(arrU[0][0], arrU[0][1]);
        for (let i = 1; i < arrU.length; i++) {
          const prev = arrU[i - 1], cur = arrU[i];
          ctx.quadraticCurveTo(prev[0], prev[1], (prev[0] + cur[0]) * 0.5, (prev[1] + cur[1]) * 0.5);
        }
        ctx.lineTo(arrU[arrU.length - 1][0], arrU[arrU.length - 1][1]);
        for (let i = arrL.length - 1; i >= 1; i--) {
          const prev = arrL[i], cur = arrL[i - 1];
          ctx.quadraticCurveTo(prev[0], prev[1], (prev[0] + cur[0]) * 0.5, (prev[1] + cur[1]) * 0.5);
        }
        ctx.closePath();
      };

      const allY = [...upper, ...lower].map((p) => p[1]);
      const minY = Math.min(...allY);
      const maxY = Math.max(...allY);
      const g = ctx.createLinearGradient(0, minY, 0, Math.max(minY + 10, maxY));
      g.addColorStop(0.0, hiCol);
      g.addColorStop(0.42, midCol);
      g.addColorStop(0.85, '#193134');
      g.addColorStop(1.0, '#0a1212');

      ctx.save();
      traceRibbon(upper, lower);
      ctx.fillStyle = g;
      ctx.fill();

      // Sculptural glossy ivory highlight crest along the illuminated edge
      ctx.strokeStyle = 'rgba(246, 248, 236, 0.78)';
      ctx.lineWidth = Math.max(2.0, maxThick * 0.16);
      ctx.beginPath();
      ctx.moveTo(upper[0][0], upper[0][1]);
      for (let i = 1; i < upper.length; i++) {
        ctx.quadraticCurveTo(upper[i - 1][0], upper[i - 1][1], (upper[i - 1][0] + upper[i][0]) * 0.5, (upper[i - 1][1] + upper[i][1]) * 0.5);
      }
      ctx.stroke();
      ctx.restore();
    };

    // Deep pitch-black velvet shadow halo anchoring the visage & collar seamlessly against the void
    const halo = ctx.createRadialGradient(560, 560, 120, 560, 560, 520);
    halo.addColorStop(0, 'rgba(9, 8, 7, 0.98)');
    halo.addColorStop(0.68, 'rgba(9, 8, 7, 0.92)');
    halo.addColorStop(0.88, 'rgba(9, 8, 7, 0.45)');
    halo.addColorStop(1, 'rgba(9, 8, 7, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.ellipse(580, 560, 560, 480, 0, 0, Math.PI * 2); ctx.fill();

    // Sweeping thick chiaroscuro seafoam-and-ivory hair locks streaming above & rightward into the void!
    drawBillowingWave([[150, 210], [275, 165], [440, 212], [635, 190], [855, 152], [1075, 185], [1265, 148]], 58, '#386368', '#d4e4dc');
    drawBillowingWave([[195, 265], [355, 224], [545, 250], [775, 225], [995, 252], [1245, 212]], 44, '#294c52', '#b8d4cc');
    drawBillowingWave([[595, 308], [790, 265], [950, 322], [1120, 278], [1268, 302]], 54, '#3e6b6b', '#eef4ec');
    drawBillowingWave([[645, 392], [830, 350], [990, 415], [1165, 368], [1270, 388]], 50, '#2e5757', '#f5f9f0');
    drawBillowingWave([[700, 472], [885, 446], [1035, 492], [1215, 442]], 38, '#234242', '#cadfd6');

    // Lush undulating ivory-rimmed ruffled shell collar curving down the left cheek, shoulder & beneath the bust!
    drawBillowingWave([[155, 218], [218, 342], [285, 468], [202, 590], [148, 725], [208, 868], [255, 1005]], 52, '#324d46', '#e0e8da');
    drawBillowingWave([[235, 585], [182, 715], [235, 855], [295, 985], [515, 1045], [765, 1005], [995, 1015], [1215, 945]], 48, '#29423c', '#e6eee0');

    // ---- 2. Continuous Classical Shoulder, Neck & Luminous Verdigris-Emerald Sculptural Bust ----
    // Soft pale-ivory classical neck flowing continuously down from under the chin
    const neckG = ctx.createLinearGradient(445, 580, 560, 725);
    neckG.addColorStop(0, '#e8dbb2');
    neckG.addColorStop(0.55, '#8c8a6e');
    neckG.addColorStop(1, '#121714');
    ctx.fillStyle = neckG;
    ctx.beginPath();
    ctx.moveTo(455, 565);
    ctx.bezierCurveTo(448, 635, 455, 685, 475, 720);
    ctx.lineTo(615, 710);
    ctx.bezierCurveTo(595, 650, 575, 600, 565, 560);
    ctx.closePath();
    ctx.fill();

    // Left sunlit ivory-alabaster shoulder & upper arm (warm chiaroscuro modeling!)
    const armG = ctx.createRadialGradient(345, 785, 22, 375, 845, 185);
    armG.addColorStop(0, '#faf0c8');
    armG.addColorStop(0.42, '#d4bf84');
    armG.addColorStop(0.75, '#594e32');
    armG.addColorStop(1, '#0e0e0b');
    ctx.fillStyle = armG;
    ctx.beginPath();
    ctx.moveTo(355, 720);
    ctx.bezierCurveTo(445, 695, 485, 775, 475, 925);
    ctx.bezierCurveTo(455, 1025, 365, 1045, 295, 985);
    ctx.bezierCurveTo(255, 915, 275, 755, 355, 720);
    ctx.closePath();
    ctx.fill();

    // Luminous Translucent Verdigris-Emerald & Chartreuse Sculptural Torso Chest (Exact Palette of Painting 6!)
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(452, 725);
    ctx.bezierCurveTo(545, 735, 695, 722, 865, 675);
    ctx.bezierCurveTo(965, 745, 960, 915, 915, 1015);
    ctx.bezierCurveTo(755, 1045, 565, 1045, 455, 1015);
    ctx.bezierCurveTo(425, 915, 428, 795, 452, 725);
    ctx.closePath();

    const chestG = ctx.createRadialGradient(645, 795, 35, 680, 845, 295);
    chestG.addColorStop(0.0, '#96c992');
    chestG.addColorStop(0.32, '#5a9c7d');
    chestG.addColorStop(0.66, '#28574c');
    chestG.addColorStop(0.92, '#102420');
    chestG.addColorStop(1.0, '#0a0f0e');
    ctx.fillStyle = chestG;
    ctx.fill();
    ctx.clip();

    // Soft glowing chartreuse-yellow top rim & anatomical clavicle/rib chiaroscuro highlights
    const topRim = ctx.createRadialGradient(600, 728, 12, 620, 740, 165);
    topRim.addColorStop(0, 'rgba(222, 232, 118, 0.72)');
    topRim.addColorStop(0.55, 'rgba(135, 185, 108, 0.35)');
    topRim.addColorStop(1, 'rgba(40, 85, 72, 0)');
    ctx.fillStyle = topRim;
    ctx.beginPath(); ctx.ellipse(615, 735, 210, 48, -0.05, 0, Math.PI * 2); ctx.fill();

    // Soft sculpted bosom/sternum volumetric shadow trough in center of verdigris torso
    const sternum = ctx.createRadialGradient(675, 935, 15, 675, 935, 130);
    sternum.addColorStop(0, 'rgba(14, 34, 32, 0.65)');
    sternum.addColorStop(1, 'rgba(14, 34, 32, 0)');
    ctx.fillStyle = sternum;
    ctx.beginPath(); ctx.ellipse(675, 945, 62, 120, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    // ---- 3. Classical Greco-Roman / Gala-Dalí 3/4-Profile Closed-Eyed Visage! ----
    ctx.save();
    ctx.translate(475, 445);

    // Classic elongated serene head silhouette turning 3/4 left with graceful jaw & chin
    ctx.beginPath();
    ctx.moveTo(-48, -162);
    ctx.bezierCurveTo(68, -168, 136, -88, 124, 32);
    ctx.bezierCurveTo(112, 130, 38, 194, -36, 178);
    ctx.bezierCurveTo(-78, 168, -96, 128, -92, 96); // chin
    ctx.bezierCurveTo(-98, 66, -108, 38, -118, 18); // upper lip / nose tip indent
    ctx.bezierCurveTo(-116, -24, -108, -72, -102, -118); // brow & forehead
    ctx.bezierCurveTo(-96, -148, -78, -160, -48, -162);
    ctx.closePath();

    // Masterful academic tenebrism shading (luminous warm alabaster left -> soft taupe -> velvety black right!)
    const fGrad = ctx.createRadialGradient(-44, -46, 18, 12, 16, 195);
    fGrad.addColorStop(0.0, '#faf0cb');
    fGrad.addColorStop(0.42, '#dfd0a2');
    fGrad.addColorStop(0.68, '#7a7054');
    fGrad.addColorStop(0.86, '#26231b');
    fGrad.addColorStop(1.0, '#0c0b09');
    ctx.fillStyle = fGrad;
    ctx.fill();
    ctx.clip();

    // Soft sculpted cheekbone highlight & hollow cheek shadow (gives authentic classical relief!)
    const cheekSh = ctx.createRadialGradient(22, 68, 10, 24, 68, 86);
    cheekSh.addColorStop(0, 'rgba(16, 14, 11, 0.72)');
    cheekSh.addColorStop(1, 'rgba(16, 14, 11, 0)');
    ctx.fillStyle = cheekSh;
    ctx.beginPath(); ctx.ellipse(26, 72, 65, 92, 0.25, 0, Math.PI * 2); ctx.fill();

    // Soft, serene closed alabaster eyelids (subtle classical sepia shading — ZERO dark raccoon circles!)
    const drawClassicalClosedEye = (ex, ey, rx, ry, tilt) => {
      // Gentle upper orbital hollow shadow
      const orb = ctx.createRadialGradient(ex + 6, ey - 12, 4, ex + 4, ey - 6, rx * 1.45);
      orb.addColorStop(0, 'rgba(42, 34, 24, 0.55)');
      orb.addColorStop(1, 'rgba(42, 34, 24, 0)');
      ctx.fillStyle = orb;
      ctx.beginPath(); ctx.ellipse(ex + 4, ey - 8, rx * 1.35, ry * 1.25, tilt, 0, Math.PI * 2); ctx.fill();

      // Smooth alabaster domed closed eyelid
      const lidG = ctx.createRadialGradient(ex - 7, ey - 4, 2, ex, ey, rx * 1.05);
      lidG.addColorStop(0, '#f7ecc6');
      lidG.addColorStop(0.62, '#bfa97c');
      lidG.addColorStop(1, 'rgba(54, 45, 32, 0.6)');
      ctx.fillStyle = lidG;
      ctx.beginPath(); ctx.ellipse(ex, ey, rx * 0.88, ry * 0.96, tilt, 0, Math.PI * 2); ctx.fill();

      // Delicate thin closed lash-line arc
      ctx.strokeStyle = 'rgba(34, 26, 18, 0.65)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(ex, ey + ry * 0.12, rx * 0.78, 0.22, Math.PI - 0.22);
      ctx.stroke();
    };
    drawClassicalClosedEye(-72, -16, 22, 32, -0.06);
    drawClassicalClosedEye(8, -14, 29, 36, 0.04);

    // Classical slender aquiline nose (crisp warm ivory bridge left, soft sharp shadow right!)
    const noseSh = ctx.createLinearGradient(-44, -22, -10, 48);
    noseSh.addColorStop(0, 'rgba(22, 18, 14, 0.72)');
    noseSh.addColorStop(1, 'rgba(22, 18, 14, 0.15)');
    ctx.fillStyle = noseSh;
    ctx.beginPath();
    ctx.moveTo(-42, -26);
    ctx.lineTo(-18, 42);
    ctx.lineTo(-56, 54);
    ctx.closePath();
    ctx.fill();

    const noseBridge = ctx.createLinearGradient(-64, -32, -38, 38);
    noseBridge.addColorStop(0, '#fcf3d2');
    noseBridge.addColorStop(1, '#d9ca9e');
    ctx.fillStyle = noseBridge;
    ctx.beginPath();
    ctx.moveTo(-48, -36);
    ctx.lineTo(-76, 36);
    ctx.quadraticCurveTo(-56, 48, -36, 38);
    ctx.lineTo(-34, -32);
    ctx.closePath();
    ctx.fill();

    // Sculpted pale-ivory cheek & chin highlights
    const chinHi = ctx.createRadialGradient(-56, 134, 5, -52, 138, 42);
    chinHi.addColorStop(0, 'rgba(250, 240, 202, 0.9)');
    chinHi.addColorStop(1, 'rgba(250, 240, 202, 0)');
    ctx.fillStyle = chinHi;
    ctx.beginPath(); ctx.arc(-54, 136, 42, 0, Math.PI * 2); ctx.fill();

    // Iconic Dalí tiny crisp swarming ants clustered right over the lips/mouth!
    for (let i = 0; i < 165; i++) {
      const a = r() * Math.PI * 2;
      const d = Math.pow(r(), 0.72) * 34;
      const ax = -52 + Math.cos(a) * d * 0.9;
      const ay = 86 + Math.sin(a) * d * 0.85;
      ctx.fillStyle = `rgba(18, 14, 10, ${0.42 + r() * 0.55})`;
      ctx.beginPath();
      ctx.ellipse(ax, ay, 1.3 + r() * 1.9, 0.8 + r() * 1.1, r() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  // Gently undulating 3D vertex-displaced surreal oil tableau plane (breathes subtly in surreal currents!)
  const tableauTex = makeDaliMasterTableauTex();
  const visageMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTex: { value: tableauTex },
      uTime: sharedTime,
      uPulse: dreamPulse,
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uPulse;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 p = position;
        // Subtle organic surreal drift on the outer streaming hair/membrane waves while keeping the classical face serene!
        float outerMask = smoothstep(0.24, 0.62, length(uv - vec2(0.38, 0.54)));
        float wave = sin(p.x * 0.9 - uTime * 1.05 + p.y * 0.55) * (0.22 + uPulse * 0.25) * outerMask;
        p.z += wave;
        p.y += cos(p.x * 0.65 - uTime * 0.75) * 0.1 * outerMask;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uTex;
      uniform float uPulse;
      varying vec2 vUv;
      void main() {
        vec4 s = texture2D(uTex, vUv);
        if (s.a < 0.02) discard;
        vec3 col = s.rgb * (1.0 + uPulse * 0.18);
        gl_FragColor = vec4(col, s.a);
      }
    `,
  });

  const visageGroup = new THREE.Group();
  visageGroup.position.set(1.65, 3.8, 1.85);
  scene.add(visageGroup);

  const visagePlane = new THREE.Mesh(new THREE.PlaneGeometry(11.6, 10.45, 36, 32), visageMat);
  visageGroup.add(visagePlane);

  /* ---- Playable Surrealist Wanderer & Dream Artifacts ---- */
  const walker = new THREE.Group();
  const wBody = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.78, 6, 10), terraFigureMat);
  wBody.position.y = 0.68;
  wBody.castShadow = true;
  const wHead = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), stoneMat);
  wHead.position.y = 1.32;
  wHead.castShadow = true;
  walker.add(wBody, wHead);
  walker.position.set(-5.8, 0, 1.2);
  scene.add(walker);
  if (captureMode) walker.visible = false;

  const artifacts = [
    { pos: new THREE.Vector3(-8.4, 1.15, -1.8), awake: false, name: 'Baroque Scroll' },
    { pos: new THREE.Vector3(-5.6, 1.15, -6.4), awake: false, name: 'Terracotta Shadow' },
    { pos: new THREE.Vector3(-2.6, 1.35, 2.2), awake: false, name: 'Alabaster Visage' },
  ].map((a, idx) => {
    const g = new THREE.Group();
    g.position.copy(a.pos);
    const pearl = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.3, 2),
      new THREE.MeshStandardMaterial({ color: '#f5e4b0', emissive: '#3d2c0d', emissiveIntensity: 0.4, roughness: 0.2 })
    );
    pearl.castShadow = true;
    g.add(pearl);
    scene.add(g);
    if (captureMode) g.visible = false;
    return { ...a, group: g, pearl, pitch: 293.66 * Math.pow(1.1892, idx * 2) };
  });

  let sunAzimuth = 0.0;
  let awakened = 0;
  let pulseVal = 0.0;
  let yaw = 0;
  let pitch = 0.04;

  function triggerVision() {
    pulseVal = 1.0;
    audio.chord([220, 277.18, 329.63, 440], 1.1, 'sine', 0.048);
    for (const a of artifacts) {
      if (!a.awake && walker.position.distanceTo(a.pos) < 3.4) {
        a.awake = true;
        awakened++;
        a.pearl.material.emissive.set('#68c48d');
        a.pearl.material.emissiveIntensity = 1.4;
        setStatus(`Dream Vision Awakened: ${a.name} (${awakened}/3) · Hold Q / E to sweep sunset shadows`);
      }
    }
    if (awakened === 0) {
      setStatus('Surreal ripple sent across the void · Walk (WASD) & hold Q / E to pivot shadows');
    }
  }

  input.onAction = triggerVision;
  input.onClick = triggerVision;
  setStatus('Walk the ochre plain (WASD) · Hold Q / E to sweep the low sunset & long shadows · Space ripples the vision');

  /* ---- Full-Screen Academic Glazed Oil & Obsidian Craquelure Post-Processing ---- */
  const postFrag = /* glsl */ `
    uniform sampler2D uColorTex;
    uniform sampler2D uCrack;
    uniform sampler2D uFbm;
    varying vec2 vUv;

    void main() {
      vec3 c = texture2D(uColorTex, vUv).rgb;
      float crack = texture2D(uCrack, vUv * vec2(3.8, 2.8)).r;
      vec4 grain = texture2D(uFbm, vUv * vec2(9.0, 7.0));

      float lum = dot(c, vec3(0.299, 0.587, 0.114));
      float darkArea = smoothstep(0.24, 0.04, lum);
      c += vec3(0.085, 0.08, 0.072) * crack * darkArea * 0.52;
      c = mix(c, c * 0.88, crack * (1.0 - darkArea) * 0.16);

      c = pow(max(c, 0.0), vec3(0.96, 0.98, 1.02));
      c += (grain.a - 0.5) * 0.015;

      // Dark antique walnut museum picture-frame vignette around edges (matching Painting 6!)
      vec2 edge = min(vUv, 1.0 - vUv);
      float frame = smoothstep(0.022, 0.01, min(edge.x, edge.y));
      c = mix(c, vec3(0.075, 0.058, 0.046), frame * 0.92);

      float vig = smoothstep(1.26, 0.38, length((vUv - 0.5) * vec2(1.1, 1.06)));
      c *= mix(0.78, 1.0, vig);

      gl_FragColor = vec4(c, 1.0);
    }
  `;

  const pipeline = new PainterlyPipeline(renderer, scene, camera, postFrag, {
    uCrack: { value: crackTex },
    uFbm: { value: fbmTex },
  });

  function update(dt, elapsed) {
    sharedTime.value = elapsed;
    pulseVal = Math.max(0, pulseVal - dt * 0.75);
    dreamPulse.value = pulseVal;

    const drag = input.consumeDrag();
    yaw = THREE.MathUtils.clamp(yaw - drag.dx * 0.004, -0.58, 0.58);
    pitch = THREE.MathUtils.clamp(pitch + drag.dy * 0.003, -0.14, 0.32);

    if (input.keys.has('KeyQ')) sunAzimuth -= dt * 0.85;
    if (input.keys.has('KeyE')) sunAzimuth += dt * 0.85;
    sunAzimuth = THREE.MathUtils.clamp(sunAzimuth, -1.1, 1.1);

    const sunAng = -2.62 + sunAzimuth;
    sunLight.position.set(Math.cos(sunAng) * 32, 7.6 + Math.sin(elapsed * 0.2) * 0.35, Math.sin(sunAng) * 32);
    skyDome.material.uniforms.uSunAngle.value = sunAzimuth;

    const ax = input.axis();
    if (Math.hypot(ax.x, ax.y) > 0.01) {
      walker.position.x = THREE.MathUtils.clamp(walker.position.x + ax.x * dt * 4.8, -14.0, 2.5);
      walker.position.z = THREE.MathUtils.clamp(walker.position.z - ax.y * dt * 4.8, -12.0, 8.5);
      walker.position.y = Math.abs(Math.sin(elapsed * 7.5)) * 0.08;
    } else {
      walker.position.y *= 0.85;
    }

    visageGroup.position.y = 3.85 + Math.sin(elapsed * 0.55) * 0.12;

    for (let i = 0; i < artifacts.length; i++) {
      const a = artifacts[i];
      a.pearl.rotation.y = elapsed * (a.awake ? 2.2 : 0.7);
      a.group.position.y = a.pos.y + Math.sin(elapsed * 1.5 + i * 2.1) * 0.16;
      if (!a.awake && !captureMode && walker.position.distanceTo(a.pos) < 1.5) {
        a.awake = true;
        awakened++;
        a.pearl.material.emissive.set('#68c48d');
        a.pearl.material.emissiveIntensity = 1.4;
        pulseVal = 1.0;
        audio.chord([a.pitch, a.pitch * 1.25, a.pitch * 1.5], 0.9, 'sine', 0.055);
        setStatus(`Dream Vision Awakened: ${a.name} (${awakened}/3) · Hold Q / E to pivot shadows`);
      }
    }

    const cx = captureMode ? -1.35 : -1.35 + Math.sin(yaw) * 6.0 + (walker.position.x + 5.8) * 0.24;
    const cy = captureMode ? 3.6 : 3.6 + pitch * 3.8;
    const cz = captureMode ? 14.8 : 14.8 + (Math.cos(yaw) - 1) * 2.8 + (walker.position.z - 1.2) * 0.24;
    camera.position.lerp(new THREE.Vector3(cx, cy, cz), captureMode ? 1 : Math.min(1, dt * 5));
    camera.lookAt(-0.4, 3.65, -2.5);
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
