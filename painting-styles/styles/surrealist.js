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

  /* ---- Monumental Smooth Terracotta Cylinder Locked to u=0.16..0.38 on 50/50 Overlay! ---- */
  const giantCylinder = new THREE.Mesh(
    new THREE.CylinderGeometry(5.6, 5.6, 26, 48),
    new THREE.MeshStandardMaterial({ color: '#c4341c', roughness: 0.44, metalness: 0.04 })
  );
  giantCylinder.position.set(-7.0, 13.0, -14.5);
  giantCylinder.castShadow = true;
  giantCylinder.receiveShadow = true;
  scene.add(giantCylinder);

  // Dark curving obsidian backdrop extending smoothly right behind the terracotta cylinder!
  const voidWall = new THREE.Mesh(new THREE.PlaneGeometry(48, 30), new THREE.MeshBasicMaterial({ color: '#080706' }));
  voidWall.position.set(16.0, 12.0, -15.2);
  scene.add(voidWall);

  /* ---- Distant Left Sunlit Vignette: Baroque S-Scroll Pedestal at Far Left (u=0.00..0.14)! ---- */
  const stoneMat = new THREE.MeshStandardMaterial({ color: '#d4be8e', roughness: 0.52 });
  const darkSuitMat = new THREE.MeshStandardMaterial({ color: '#5c534c', roughness: 0.65 });
  const terraFigureMat = new THREE.MeshStandardMaterial({ color: '#d46c50', roughness: 0.46 });

  const pedestalGroup = new THREE.Group();
  pedestalGroup.position.set(-10.8, 0, -5.6);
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

  /* ---- Masterpiece Academic Chiaroscuro Oil Visage, Continuous Bust & Organic Seafoam-Wave Frame! ---- */
  function makeDaliMasterTableauTex() {
    const r = mulberry32(1933);
    const c = document.createElement('canvas');
    c.width = 1280;
    c.height = 1152;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 1280, 1152);

    // ---- 1. Organic Sculptural Seafoam-Curl Hair & Ruffled Shell Frame (Leaves Top Void Empty Like REF!) ----
    const drawLiquidRibbon = (pts, maxThick, midCol, hiCol, hiAlpha = 0.82) => {
      const n = pts.length;
      const upper = [];
      const lower = [];
      for (let i = 0; i < n; i++) {
        const pPrev = pts[Math.max(0, i - 1)];
        const pNext = pts[Math.min(n - 1, i + 1)];
        const dx = pNext[0] - pPrev[0];
        const dy = pNext[1] - pPrev[1];
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len;
        const ny = dx / len;
        const t = i / (n - 1);
        const swell = Math.pow(Math.sin(t * Math.PI), 0.72) * (0.68 + 0.32 * Math.sin(t * Math.PI * 3.5));
        const halfW = maxThick * Math.max(0.06, swell);
        upper.push([pts[i][0] + nx * halfW, pts[i][1] + ny * halfW]);
        lower.push([pts[i][0] - nx * halfW, pts[i][1] - ny * halfW]);
      }
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(upper[0][0], upper[0][1]);
      for (let i = 1; i < upper.length; i++) {
        const prev = upper[i - 1], cur = upper[i];
        ctx.quadraticCurveTo(prev[0], prev[1], (prev[0] + cur[0]) * 0.5, (prev[1] + cur[1]) * 0.5);
      }
      ctx.lineTo(upper[upper.length - 1][0], upper[upper.length - 1][1]);
      for (let i = lower.length - 1; i >= 1; i--) {
        const prev = lower[i], cur = lower[i - 1];
        ctx.quadraticCurveTo(prev[0], prev[1], (prev[0] + cur[0]) * 0.5, (prev[1] + cur[1]) * 0.5);
      }
      ctx.closePath();

      const allY = [...upper, ...lower].map((p) => p[1]);
      const minY = Math.min(...allY);
      const maxY = Math.max(...allY);
      const g = ctx.createLinearGradient(0, minY, 0, Math.max(minY + 10, maxY));
      g.addColorStop(0.0, hiCol);
      g.addColorStop(0.38, midCol);
      g.addColorStop(0.78, '#172e32');
      g.addColorStop(1.0, '#080e0e');
      ctx.fillStyle = g;
      ctx.fill();

      // Glossy sunlit foam ridge along upper crest
      ctx.strokeStyle = `rgba(244, 248, 240, ${hiAlpha})`;
      ctx.lineWidth = Math.max(1.8, maxThick * 0.14);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(upper[0][0], upper[0][1]);
      for (let i = 1; i < upper.length; i++) {
        ctx.quadraticCurveTo(upper[i - 1][0], upper[i - 1][1], (upper[i - 1][0] + upper[i][0]) * 0.5, (upper[i - 1][1] + upper[i][1]) * 0.5);
      }
      ctx.stroke();
      ctx.restore();
    };

    // Soft velvety tenebrism shadow behind visage & torso (starts BELOW v=0.18 so top sky stays clean!)
    const halo = ctx.createRadialGradient(560, 620, 110, 560, 620, 500);
    halo.addColorStop(0, 'rgba(9, 8, 7, 0.98)');
    halo.addColorStop(0.62, 'rgba(9, 8, 7, 0.90)');
    halo.addColorStop(0.86, 'rgba(9, 8, 7, 0.35)');
    halo.addColorStop(1, 'rgba(9, 8, 7, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.ellipse(580, 620, 540, 440, 0, 0, Math.PI * 2); ctx.fill();

    // Top-left hooked seafoam crest starting at v=0.18 (y=245) & fanning right into lush feathered foam plumes!
    drawLiquidRibbon([[138, 266], [240, 248], [385, 270], [565, 278], [775, 268], [995, 286], [1235, 262]], 42, '#294c5a', '#9fc2cc', 0.42);
    drawLiquidRibbon([[152, 294], [285, 322], [415, 344], [590, 320], [810, 312], [1035, 322], [1255, 302]], 36, '#23424c', '#b8d6d2', 0.48);
    // Radiant clustered white-seafoam feathered burst streaming right of the temple (lush painterly glow!)
    drawLiquidRibbon([[685, 352], [805, 340], [920, 372], [1045, 336], [1185, 358], [1268, 330]], 62, '#9ec0c2', '#f4f9f5', 0.52);
    drawLiquidRibbon([[740, 396], [865, 382], [975, 416], [1110, 376], [1265, 390]], 56, '#8ab4b8', '#f7fbf6', 0.55);
    drawLiquidRibbon([[770, 444], [895, 428], [1015, 458], [1165, 422], [1265, 438]], 46, '#5a888e', '#e2f0ec', 0.48);
    drawLiquidRibbon([[785, 490], [910, 478], [1035, 504], [1170, 470]], 32, '#2c5056', '#bdd9d4', 0.38);

    // Subtle deep-indigo & turquoise recessed pocket inside the upper-left wave crest (matching Painting 6!)
    const crestBlue = ctx.createRadialGradient(270, 285, 10, 270, 285, 95);
    crestBlue.addColorStop(0, 'rgba(32, 118, 178, 0.78)');
    crestBlue.addColorStop(0.65, 'rgba(24, 72, 102, 0.35)');
    crestBlue.addColorStop(1, 'rgba(12, 24, 32, 0)');
    ctx.fillStyle = crestBlue;
    ctx.beginPath(); ctx.ellipse(275, 288, 105, 34, 0.08, 0, Math.PI * 2); ctx.fill();

    // Organic ruffled vertical & scalloped foam curls wrapping down the left of the face, cheek, shoulder & under chest!
    drawLiquidRibbon([[138, 258], [182, 338], [262, 405], [294, 488], [250, 548]], 28, '#38574f', '#dbe4d4', 0.8);
    drawLiquidRibbon([[278, 535], [218, 572], [258, 612], [202, 650], [272, 682]], 26, '#3b584d', '#e4ece0', 0.84);
    drawLiquidRibbon([[202, 652], [134, 725], [166, 788], [148, 868], [206, 946], [285, 1018]], 32, '#30473f', '#d6dfd0', 0.78);
    drawLiquidRibbon([[280, 1016], [425, 1058], [585, 1026], [745, 1054], [915, 1024], [1085, 1044], [1225, 982]], 34, '#2a423b', '#e2eadc', 0.82);

    // Vertical curly hair tendrils framing the brow & cascading down past the chin onto the shoulder
    drawLiquidRibbon([[372, 344], [392, 298], [430, 326], [468, 288], [516, 324], [568, 296], [622, 332]], 18, '#3d5c5a', '#dbe6dc', 0.75);
    drawLiquidRibbon([[392, 628], [418, 684], [388, 742], [412, 804], [386, 858]], 16, '#3b5248', '#e6ecd8', 0.78);

    // ---- 2. Continuous Classical Shoulder, Neck & Luminous Verdigris-Emerald Sculptural Bust ----
    const neckG = ctx.createLinearGradient(440, 620, 560, 750);
    neckG.addColorStop(0, '#e8dbb2');
    neckG.addColorStop(0.45, '#7c7e64');
    neckG.addColorStop(1, '#0b0e0d');
    ctx.fillStyle = neckG;
    ctx.beginPath();
    ctx.moveTo(452, 610);
    ctx.bezierCurveTo(446, 668, 456, 712, 476, 745);
    ctx.lineTo(610, 738);
    ctx.bezierCurveTo(590, 685, 572, 640, 560, 600);
    ctx.closePath();
    ctx.fill();

    // Left sunlit ivory-alabaster shoulder & upper arm (warm chiaroscuro modeling!)
    const armG = ctx.createRadialGradient(340, 815, 22, 368, 865, 180);
    armG.addColorStop(0, '#faf0c8');
    armG.addColorStop(0.42, '#d4bf84');
    armG.addColorStop(0.75, '#594e32');
    armG.addColorStop(1, '#0d0d0a');
    ctx.fillStyle = armG;
    ctx.beginPath();
    ctx.moveTo(352, 748);
    ctx.bezierCurveTo(438, 725, 476, 795, 468, 938);
    ctx.bezierCurveTo(450, 1028, 365, 1044, 298, 990);
    ctx.bezierCurveTo(260, 922, 278, 782, 352, 748);
    ctx.closePath();
    ctx.fill();

    // Luminous Translucent Verdigris-Emerald & Chartreuse Sculptural Torso Chest (Exact Palette of Painting 6!)
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(450, 750);
    ctx.bezierCurveTo(548, 756, 705, 738, 872, 695);
    ctx.bezierCurveTo(968, 760, 966, 925, 922, 1018);
    ctx.bezierCurveTo(758, 1046, 565, 1044, 454, 1016);
    ctx.bezierCurveTo(426, 922, 428, 815, 450, 750);
    ctx.closePath();

    const chestG = ctx.createRadialGradient(640, 818, 32, 678, 862, 290);
    chestG.addColorStop(0.0, '#96c992');
    chestG.addColorStop(0.32, '#5a9c7d');
    chestG.addColorStop(0.66, '#28574c');
    chestG.addColorStop(0.92, '#102420');
    chestG.addColorStop(1.0, '#0a0f0e');
    ctx.fillStyle = chestG;
    ctx.fill();
    ctx.clip();

    // Glowing chartreuse-yellow top rim & anatomical clavicle/rib chiaroscuro highlights
    const topRim = ctx.createRadialGradient(600, 750, 12, 620, 762, 165);
    topRim.addColorStop(0, 'rgba(222, 232, 118, 0.74)');
    topRim.addColorStop(0.55, 'rgba(135, 185, 108, 0.35)');
    topRim.addColorStop(1, 'rgba(40, 85, 72, 0)');
    ctx.fillStyle = topRim;
    ctx.beginPath(); ctx.ellipse(615, 758, 210, 48, -0.05, 0, Math.PI * 2); ctx.fill();

    const sternum = ctx.createRadialGradient(672, 948, 15, 672, 948, 128);
    sternum.addColorStop(0, 'rgba(14, 34, 32, 0.65)');
    sternum.addColorStop(1, 'rgba(14, 34, 32, 0)');
    ctx.fillStyle = sternum;
    ctx.beginPath(); ctx.ellipse(672, 956, 62, 118, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    // ---- 3. Renaissance Chiaroscuro Closed-Eyed Dalí 3/4-Profile Visage (Soft Modeling, ZERO Alien Holes!) ----
    ctx.save();
    ctx.translate(458, 494);

    // Classic elongated serene head silhouette turning 3/4 left with protruding brow, nose tip & small chin
    ctx.beginPath();
    ctx.moveTo(-42, -150);
    ctx.bezierCurveTo(65, -155, 134, -80, 124, 32);
    ctx.bezierCurveTo(110, 126, 36, 178, -32, 164);
    ctx.bezierCurveTo(-72, 156, -88, 122, -84, 92); // rounded chin
    ctx.bezierCurveTo(-88, 66, -98, 42, -108, 24); // philtrum / nose base
    ctx.bezierCurveTo(-110, -18, -102, -68, -96, -110); // brow & forehead
    ctx.bezierCurveTo(-90, -138, -72, -148, -42, -150);
    ctx.closePath();

    // Luminous warm alabaster left -> soft muted ochre -> seamless velvety black shadow on right!
    const fGrad = ctx.createRadialGradient(-44, -54, 16, 16, 18, 185);
    fGrad.addColorStop(0.0, '#fbf1cc');
    fGrad.addColorStop(0.36, '#e2d2a4');
    fGrad.addColorStop(0.62, '#7d7256');
    fGrad.addColorStop(0.82, '#201d17');
    fGrad.addColorStop(1.0, '#090807');
    ctx.fillStyle = fGrad;
    ctx.fill();
    ctx.clip();

    // Deep chiaroscuro right temple & cheek melting smoothly into obsidian darkness (purely horizontal, zero seam!)
    const rightMelt = ctx.createLinearGradient(0, 0, 122, 0);
    rightMelt.addColorStop(0, 'rgba(9, 8, 7, 0)');
    rightMelt.addColorStop(0.55, 'rgba(9, 8, 7, 0.72)');
    rightMelt.addColorStop(1, 'rgba(9, 8, 7, 0.98)');
    ctx.fillStyle = rightMelt;
    ctx.fillRect(-130, -170, 270, 360);

    // Sculpted brow shadow recess beneath the illuminated forehead
    const browShadow = ctx.createRadialGradient(-16, -24, 10, -16, -12, 82);
    browShadow.addColorStop(0, 'rgba(28, 22, 16, 0.68)');
    browShadow.addColorStop(0.6, 'rgba(42, 34, 24, 0.35)');
    browShadow.addColorStop(1, 'rgba(42, 34, 24, 0)');
    ctx.fillStyle = browShadow;
    ctx.beginPath(); ctx.ellipse(-18, -16, 86, 48, 0.05, 0, Math.PI * 2); ctx.fill();

    // Serene closed sculpted eyelids: soft ivory-ochre dome + delicate dark lower lash crease ONLY (NO dark circles!)
    const drawSereneEyelid = (ex, ey, rx, ry, tilt, litBias) => {
      const lidG = ctx.createRadialGradient(ex - rx * 0.28, ey - ry * 0.25, 2, ex, ey, rx * 1.15);
      lidG.addColorStop(0, litBias > 0.5 ? '#f8edc6' : '#dfd0a4');
      lidG.addColorStop(0.68, litBias > 0.5 ? '#b8a57a' : '#7a6d52');
      lidG.addColorStop(1, 'rgba(32, 26, 18, 0)');
      ctx.fillStyle = lidG;
      ctx.beginPath(); ctx.ellipse(ex, ey, rx, ry, tilt, 0, Math.PI * 2); ctx.fill();

      // Delicate crescent lash crease at bottom of closed eyelid
      ctx.strokeStyle = 'rgba(22, 17, 12, 0.78)';
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(ex, ey + ry * 0.14, rx * 0.82, 0.25, Math.PI - 0.25);
      ctx.stroke();
    };
    drawSereneEyelid(-72, -16, 22, 30, -0.08, 0.9);
    drawSereneEyelid(6, -14, 28, 34, 0.04, 0.65);

    // Classic straight aquiline nose with razor-sharp cast shadow falling diagonally onto right cheek
    const noseShadow = ctx.createLinearGradient(-44, -22, 8, 52);
    noseShadow.addColorStop(0, 'rgba(18, 14, 10, 0.85)');
    noseShadow.addColorStop(0.75, 'rgba(18, 14, 10, 0.42)');
    noseShadow.addColorStop(1, 'rgba(18, 14, 10, 0)');
    ctx.fillStyle = noseShadow;
    ctx.beginPath();
    ctx.moveTo(-40, -24);
    ctx.lineTo(-10, 44);
    ctx.lineTo(-54, 56);
    ctx.closePath();
    ctx.fill();

    const noseBridge = ctx.createLinearGradient(-72, -30, -34, 38);
    noseBridge.addColorStop(0, '#fcf4d4');
    noseBridge.addColorStop(0.65, '#dfd0a2');
    noseBridge.addColorStop(1, '#998b68');
    ctx.fillStyle = noseBridge;
    ctx.beginPath();
    ctx.moveTo(-46, -34);
    ctx.lineTo(-78, 34);
    ctx.quadraticCurveTo(-56, 46, -36, 36);
    ctx.lineTo(-34, -30);
    ctx.closePath();
    ctx.fill();

    // Tiny crisp dark nostril accent
    ctx.fillStyle = 'rgba(20, 15, 11, 0.82)';
    ctx.beginPath(); ctx.ellipse(-54, 41, 7, 3.2, -0.15, 0, Math.PI * 2); ctx.fill();

    // Sculpted pale-ivory illuminated right cheekbone & chin highlight
    const cheekHi = ctx.createRadialGradient(8, 42, 4, 8, 46, 38);
    cheekHi.addColorStop(0, 'rgba(246, 236, 198, 0.72)');
    cheekHi.addColorStop(1, 'rgba(246, 236, 198, 0)');
    ctx.fillStyle = cheekHi;
    ctx.beginPath(); ctx.ellipse(8, 44, 36, 28, -0.2, 0, Math.PI * 2); ctx.fill();

    const chinHi = ctx.createRadialGradient(-52, 126, 4, -48, 130, 38);
    chinHi.addColorStop(0, 'rgba(250, 240, 204, 0.9)');
    chinHi.addColorStop(1, 'rgba(250, 240, 204, 0)');
    ctx.fillStyle = chinHi;
    ctx.beginPath(); ctx.arc(-50, 128, 38, 0, Math.PI * 2); ctx.fill();

    // Iconic Dalí tiny crisp swarming ants clustered right over the lips/mouth!
    for (let i = 0; i < 190; i++) {
      const a = r() * Math.PI * 2;
      const d = Math.pow(r(), 0.72) * 32;
      const ax = -48 + Math.cos(a) * d * 0.92;
      const ay = 82 + Math.sin(a) * d * 0.86;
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
  visageGroup.position.set(0.55, 3.85, 1.85);
  scene.add(visageGroup);

  const visagePlane = new THREE.Mesh(new THREE.PlaneGeometry(13.6, 10.6, 36, 32), visageMat);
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
