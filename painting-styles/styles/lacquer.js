import * as THREE from 'three';
import {
  PainterlyPipeline,
  makeCraquelureTexture,
  makeFbmTexture,
  makeGoldLeafTexture,
  mulberry32,
} from '../lib/common.js';

/**
 * Vietnamese Gold-Leaf Lacquer (Sơn Mài) — "Lantern Night at Turtle Tower"
 * Burnished amber-gold leaf banyan canopies with dark carved branch cutouts,
 * deep obsidian-mahogany lacquer night, glowing multi-tiered golden Turtle Tower,
 * shimmering vertical festival lantern reflections, and painterly lacquered
 * áo dài festival-goers strolling over molten vermilion-amber ground washes.
 */
export function createDemo(api) {
  const { renderer, input, audio, setStatus, captureMode } = api;
  const rand = mulberry32(1954);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#130a07');

  const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.2, 120);
  camera.position.set(0, 3.5, 13.4);

  const fbmTex = makeFbmTexture(256, 42);
  const goldTex = makeGoldLeafTexture(512, 88);
  const crackTex = makeCraquelureTexture(512, 26, 13);
  const sharedTime = { value: 0 };

  /* ---- Rich Sơn Mài Burnished Gold & Sanded Lacquer Material ---- */
  function makeLacquerMat({
    color = '#d95826',
    underColor = '#281109',
    goldColor = '#f5a618',
    goldMix = 0.22,
    emissive = 0.0,
    sanded = 0.55,
    gloss = 0.72,
    doubleSide = false,
    paintTex = null,
    alphaTex = null,
  }) {
    return new THREE.ShaderMaterial({
      transparent: !!(alphaTex || paintTex),
      side: doubleSide ? THREE.DoubleSide : THREE.FrontSide,
      uniforms: {
        uColor: { value: new THREE.Color(color) },
        uUnder: { value: new THREE.Color(underColor) },
        uGold: { value: new THREE.Color(goldColor) },
        uGoldMix: { value: goldMix },
        uEmissive: { value: emissive },
        uSanded: { value: sanded },
        uGloss: { value: gloss },
        uTime: sharedTime,
        uFbm: { value: fbmTex },
        uGoldTex: { value: goldTex },
        uPaintTex: { value: paintTex },
        uHasPaint: { value: paintTex ? 1.0 : 0.0 },
        uAlphaTex: { value: alphaTex },
        uHasAlpha: { value: alphaTex ? 1.0 : 0.0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldPos;
        varying vec3 vNormal;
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
        uniform vec3 uUnder;
        uniform vec3 uGold;
        uniform float uGoldMix;
        uniform float uEmissive;
        uniform float uSanded;
        uniform float uGloss;
        uniform float uTime;
        uniform sampler2D uFbm;
        uniform sampler2D uGoldTex;
        uniform sampler2D uPaintTex;
        uniform float uHasPaint;
        uniform sampler2D uAlphaTex;
        uniform float uHasAlpha;
        varying vec3 vWorldPos;
        varying vec3 vNormal;
        varying vec2 vUv;

        void main() {
          vec4 paintSample = vec4(1.0);
          if (uHasPaint > 0.5) {
            paintSample = texture2D(uPaintTex, vUv);
            if (paintSample.a < 0.28) discard;
          }
          if (uHasAlpha > 0.5) {
            float a = texture2D(uAlphaTex, vUv).a;
            if (a < 0.35) discard;
          }

          vec3 N = normalize(vNormal);
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 L = normalize(vec3(0.0, 5.8, -6.5) - vWorldPos);

          vec2 wpUv = vWorldPos.xy * 0.21 + vWorldPos.zy * 0.11;
          vec4 n1 = texture2D(uFbm, wpUv * 1.6);
          vec4 n2 = texture2D(uFbm, wpUv * 4.5 + vec2(0.31, 0.17));
          vec4 leaf = texture2D(uGoldTex, wpUv * 2.4);

          vec3 baseCol = uHasPaint > 0.5 ? paintSample.rgb : uColor;

          // Sanded lacquer layers reveal deep umber/vermilion undercoats & gold leaf foil
          float rub = smoothstep(0.24, 0.78, n1.r * 0.62 + n2.g * 0.38);
          vec3 col = mix(uUnder, baseCol, mix(1.0, rub, uSanded));

          float ndl = dot(N, L) * 0.5 + 0.5;
          vec3 H = normalize(L + V);
          float spec = pow(max(dot(N, H), 0.0), 16.0 + uGloss * 22.0);
          float shimmer = 0.78 + 0.22 * sin(uTime * 1.1 + vWorldPos.x * 1.5 + leaf.r * 4.0);

          // Rich antique burnished gold-amber (never blown out neon yellow!)
          float goldMask = clamp(uGoldMix * (0.4 + 0.7 * leaf.r), 0.0, 0.85);
          col = mix(col, uGold * shimmer * (0.72 + 0.35 * n2.r), goldMask);

          float towerDist = length(vWorldPos - vec3(0.0, 3.2, -9.5));
          float towerGlow = 1.0 / (1.0 + towerDist * towerDist * 0.018);
          col *= (0.52 + 0.55 * ndl + towerGlow * 0.28 + uEmissive);

          // Dark lacquer contour edge & warm metallic highlight
          float fres = pow(1.0 - max(dot(N, V), 0.0), 2.4);
          col = mix(col, uUnder * 0.35, fres * 0.5 * (1.0 - min(uEmissive, 0.6)));
          col += uGold * spec * (0.18 + uGoldMix * 0.32);

          // Subtle tone compression so gold stays molten amber-orange
          col = col / (1.0 + col * 0.28);

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
  }

  /* ---- Obsidian Lacquer Backdrop & Shimmering Festival Lantern Band ---- */
  const skyPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(60, 28),
    new THREE.ShaderMaterial({
      uniforms: {
        uTime: sharedTime,
        uFbm: { value: fbmTex },
        uGoldTex: { value: goldTex },
        uLanternBoost: { value: 0.0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform sampler2D uFbm;
        uniform sampler2D uGoldTex;
        uniform float uLanternBoost;
        varying vec2 vUv;
        void main() {
          vec4 n = texture2D(uFbm, vUv * vec2(4.0, 2.5));
          vec4 n2 = texture2D(uFbm, vUv * vec2(12.0, 7.0));
          vec4 leaf = texture2D(uGoldTex, vUv * 4.5);

          // Deep warm obsidian-umber lacquer sky
          vec3 darkLacquer = mix(vec3(0.09, 0.055, 0.038), vec3(0.21, 0.095, 0.05), n.r * 0.65);
          // Warm amber aura behind Turtle Tower
          float halo = exp(-length((vUv - vec2(0.5, 0.56)) * vec2(3.0, 3.2)) * 2.0);
          darkLacquer += vec3(0.68, 0.28, 0.04) * halo * (0.48 + uLanternBoost * 0.3);

          // Painterly ragged vertical festival banners/lantern reflections across the dark lake horizon
          float band = smoothstep(0.32, 0.39, vUv.y + (n2.r - 0.5) * 0.03) * (1.0 - smoothstep(0.47, 0.53, vUv.y + (n2.g - 0.5) * 0.03));
          float stripeX = vUv.x * 58.0 + (n.g - 0.5) * 1.2;
          float cell = floor(stripeX);
          float frac = fract(stripeX);
          float h1 = fract(sin(cell * 127.1) * 43758.5453);
          float h2 = fract(sin(cell * 269.5) * 18341.231);
          float bar = smoothstep(0.08, 0.28, frac) * (1.0 - smoothstep(0.72, 0.92, frac));
          float shimmer = 0.8 + 0.2 * sin(uTime * 2.0 + cell * 1.7);

          vec3 bannerCol = vec3(0.95, 0.68, 0.14);
          if (h1 < 0.28) bannerCol = vec3(0.88, 0.24, 0.09);
          else if (h1 < 0.5) bannerCol = vec3(0.2, 0.5, 0.38);
          else if (h1 < 0.72) bannerCol = vec3(0.92, 0.78, 0.58);
          float showBar = step(0.18, h2);
          darkLacquer = mix(darkLacquer, bannerCol * shimmer * (0.65 + 0.45 * leaf.r), band * bar * showBar * 0.82);

          gl_FragColor = vec4(darkLacquer, 1.0);
        }
      `,
    })
  );
  skyPlane.position.set(0, 5.2, -17.5);
  scene.add(skyPlane);

  /* ---- Polished Crimson-Umber Reflective Lacquer Ground ---- */
  const groundUniforms = {
    uTime: sharedTime,
    uFbm: { value: fbmTex },
    uGoldTex: { value: goldTex },
    uPlayerPos: { value: new THREE.Vector3(0, 0, 5.2) },
    uLanternPos: { value: [new THREE.Vector3(0, 0, -5), new THREE.Vector3(-4, 0, -3), new THREE.Vector3(4, 0, -3), new THREE.Vector3(0, 0, -8)] },
    uLanternBoost: { value: 0.0 },
  };
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(54, 40),
    new THREE.ShaderMaterial({
      uniforms: groundUniforms,
      vertexShader: /* glsl */ `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform sampler2D uFbm;
        uniform sampler2D uGoldTex;
        uniform vec3 uPlayerPos;
        uniform vec3 uLanternPos[4];
        uniform float uLanternBoost;
        varying vec3 vWorldPos;

        void main() {
          vec2 p = vWorldPos.xz;
          vec4 n1 = texture2D(uFbm, vec2(p.x * 0.14, p.y * 0.045 + uTime * 0.01));
          vec4 n2 = texture2D(uFbm, vec2(p.x * 0.34, p.y * 0.1));
          vec4 leaf = texture2D(uGoldTex, p * 0.16);

          vec3 obsidian = vec3(0.14, 0.055, 0.032);
          vec3 vermilion = vec3(0.64, 0.18, 0.06);
          vec3 amberGold = vec3(0.92, 0.52, 0.11);

          float wash = smoothstep(0.24, 0.8, n1.r * 0.68 + n2.g * 0.32);
          vec3 col = mix(obsidian, vermilion, wash * 0.88);

          float centerStreak = exp(-abs(p.x) * 0.22) * (0.45 + 0.55 * n1.g);
          col += amberGold * centerStreak * (0.34 + uLanternBoost * 0.22);

          float poolL = exp(-length((p - vec2(-4.8, 5.2)) * vec2(0.26, 0.34)));
          float poolR = exp(-length((p - vec2(4.4, 4.6)) * vec2(0.24, 0.32)));
          col += vec3(0.84, 0.28, 0.07) * (poolL + poolR) * 0.62;

          float dPlayer = length(p - uPlayerPos.xz);
          col += amberGold * exp(-dPlayer * 0.55) * 0.26;

          for (int i = 0; i < 4; i++) {
            float dl = length(p - uLanternPos[i].xz);
            float ripple = sin(dl * 6.5 - uTime * 3.5) * 0.5 + 0.5;
            col += amberGold * exp(-dl * 0.45) * (0.42 + 0.3 * ripple);
          }

          col += amberGold * smoothstep(0.78, 0.96, leaf.r) * 0.18;
          float fog = smoothstep(8.0, -17.0, p.y);
          col = mix(col, obsidian * 0.72, fog * 0.4);

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
  );
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  /* ---- Turtle Tower (Tháp Rùa) — Burnished Antique Gold Pagoda ---- */
  const towerGroup = new THREE.Group();
  towerGroup.position.set(0, 0, -10.5);
  scene.add(towerGroup);

  const goldTowerMat = makeLacquerMat({
    color: '#e69b1a',
    underColor: '#7a2c08',
    goldColor: '#ffd44a',
    goldMix: 0.62,
    emissive: 0.32,
    sanded: 0.5,
    gloss: 0.95,
  });
  const archDarkMat = makeLacquerMat({
    color: '#382012',
    underColor: '#160b06',
    goldColor: '#a85a14',
    goldMix: 0.14,
  });
  const redStarMat = makeLacquerMat({
    color: '#d92a18',
    underColor: '#5c0e08',
    goldColor: '#f5be2e',
    goldMix: 0.35,
    emissive: 0.38,
  });

  const islet = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.2, 1.25, 12), makeLacquerMat({
    color: '#8c3d12',
    underColor: '#240f08',
    goldColor: '#e6981c',
    goldMix: 0.35,
    emissive: 0.14,
  }));
  islet.position.y = 0.62;
  towerGroup.add(islet);

  const tiers = [
    { w: 3.1, h: 1.9, y: 2.15, arches: 3 },
    { w: 2.35, h: 1.55, y: 3.95, arches: 3 },
    { w: 1.65, h: 1.2, y: 5.38, arches: 2 },
  ];
  for (const t of tiers) {
    const body = new THREE.Mesh(new THREE.BoxGeometry(t.w, t.h, t.w * 0.72), goldTowerMat);
    body.position.y = t.y;
    towerGroup.add(body);
    const eave = new THREE.Mesh(new THREE.BoxGeometry(t.w + 0.55, 0.24, t.w * 0.72 + 0.45), makeLacquerMat({
      color: '#b85a10',
      underColor: '#4a1c08',
      goldColor: '#f5b82e',
      goldMix: 0.42,
      emissive: 0.18,
    }));
    eave.position.y = t.y + t.h * 0.5 + 0.08;
    towerGroup.add(eave);

    for (let i = 0; i < t.arches; i++) {
      const ax = (i - (t.arches - 1) / 2) * (t.w / (t.arches + 0.35));
      const arch = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.48, 4, 8), archDarkMat);
      arch.position.set(ax, t.y - 0.12, t.w * 0.37);
      towerGroup.add(arch);
    }
  }
  const roof = new THREE.Mesh(new THREE.ConeGeometry(1.18, 1.05, 4), goldTowerMat);
  roof.rotation.y = Math.PI / 4;
  roof.position.y = 6.6;
  towerGroup.add(roof);

  const starDisc = new THREE.Mesh(new THREE.CircleGeometry(0.42, 16), redStarMat);
  starDisc.position.set(0, 7.5, 0.1);
  towerGroup.add(starDisc);

  const starInner = new THREE.Mesh(new THREE.CircleGeometry(0.2, 5), goldTowerMat);
  starInner.position.set(0, 7.5, 0.15);
  towerGroup.add(starInner);

  const flagMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.62, 6, 2), redStarMat);
  flagMesh.material.side = THREE.DoubleSide;
  flagMesh.position.set(0.32, 8.4, 0.1);
  towerGroup.add(flagMesh);

  /* ---- Molten Burnished Amber-Orange Gold-Leaf Banyan Canopies with Carved Dark Lacquer Veins ---- */
  function makePainterlyCanopyTex(seed) {
    const r = mulberry32(seed);
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 512, 512);

    // Rich molten vermilion -> tangerine -> burnished gold-leaf billowing cloud lobes!
    const lobes = 32;
    for (let i = 0; i < lobes; i++) {
      const ang = (i / lobes) * Math.PI * 2 + r() * 0.45;
      const dist = 25 + r() * 120;
      const rad = 58 + r() * 72;
      const x = 256 + Math.cos(ang) * dist;
      const y = 256 + Math.sin(ang) * dist * 0.76;
      const g = ctx.createRadialGradient(x, y, rad * 0.08, x, y, rad);
      g.addColorStop(0, '#ffe159');
      g.addColorStop(0.55, '#ff9c14');
      g.addColorStop(0.84, '#d94d0a');
      g.addColorStop(1, 'rgba(90,22,5,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, Math.PI * 2);
      ctx.fill();
    }

    // Feathery gold-leaf foil strokes (bright gleaming molten amber, no dark polka dots!)
    for (let i = 0; i < 90; i++) {
      const x = 90 + r() * 332;
      const y = 90 + r() * 332;
      ctx.fillStyle = r() > 0.25 ? 'rgba(255, 224, 88, 0.36)' : 'rgba(186, 62, 10, 0.28)';
      ctx.beginPath();
      ctx.ellipse(x, y, 16 + r() * 36, 5 + r() * 12, r() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }

    // Dark hand-carved lacquer branch cutouts biting into the edge of the foliage
    ctx.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 16; i++) {
      const ang = r() * Math.PI * 2;
      const bx = 256 + Math.cos(ang) * (155 + r() * 55);
      const by = 256 + Math.sin(ang) * (120 + r() * 45);
      ctx.beginPath();
      ctx.arc(bx, by, 16 + r() * 26, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  const canopyConfigs = [
    { x: -8.6, y: 7.4, z: -5.4, sx: 7.0, sy: 5.0, seed: 21 },
    { x: -3.5, y: 8.1, z: -6.8, sx: 6.8, sy: 5.2, seed: 22 },
    { x: 3.4, y: 7.9, z: -6.4, sx: 7.0, sy: 5.1, seed: 23 },
    { x: 8.8, y: 7.2, z: -4.8, sx: 6.4, sy: 4.8, seed: 24 },
    { x: -5.6, y: 6.4, z: -2.4, sx: 4.8, sy: 3.6, seed: 25 },
    { x: 5.9, y: 6.3, z: -2.6, sx: 4.9, sy: 3.7, seed: 26 },
  ];
  const canopyPlanes = [];
  for (const cfg of canopyConfigs) {
    const tex = makePainterlyCanopyTex(cfg.seed);
    const mat = makeLacquerMat({
      color: '#ff9618',
      underColor: '#451808',
      goldColor: '#f7b422',
      goldMix: 0.34,
      emissive: 0.24,
      sanded: 0.32,
      gloss: 0.95,
      doubleSide: true,
      paintTex: tex,
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(cfg.sx, cfg.sy), mat);
    m.position.set(cfg.x, cfg.y, cfg.z);
    m.userData = { baseY: cfg.y, phase: rand() * 6.28 };
    scene.add(m);
    canopyPlanes.push(m);
  }

  // Gnarled dark-umber banyan trunks & curving branches weaving organically through the gold canopies
  const trunkMat = makeLacquerMat({
    color: '#3b2b22',
    underColor: '#140c08',
    goldColor: '#9c621c',
    goldMix: 0.16,
    sanded: 0.62,
  });
  function addBranch(points, r0, r1) {
    const curve = new THREE.CatmullRomCurve3(points);
    const geom = new THREE.TubeGeometry(curve, 16, r0, 7, false);
    const pos = geom.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const t = Math.floor(i / 8) / 16;
      const scale = 1 - t * (1 - r1 / r0);
      const center = curve.getPoint(Math.min(1, t));
      pos.setXYZ(
        i,
        center.x + (pos.getX(i) - center.x) * scale,
        center.y + (pos.getY(i) - center.y) * scale,
        center.z + (pos.getZ(i) - center.z) * scale
      );
    }
    geom.computeVertexNormals();
    scene.add(new THREE.Mesh(geom, trunkMat));
  }
  addBranch([new THREE.Vector3(-6.4, 0, -4.5), new THREE.Vector3(-6.6, 3.6, -4.4), new THREE.Vector3(-5.1, 6.7, -4.0), new THREE.Vector3(-2.3, 8.9, -4.1)], 0.56, 0.14);
  addBranch([new THREE.Vector3(-6.5, 4.4, -4.2), new THREE.Vector3(-8.6, 6.9, -3.9), new THREE.Vector3(-10.8, 8.1, -3.4)], 0.32, 0.1);
  addBranch([new THREE.Vector3(6.5, 0, -4.2), new THREE.Vector3(6.1, 3.7, -4.1), new THREE.Vector3(4.5, 6.6, -3.7), new THREE.Vector3(2.1, 8.7, -3.8)], 0.56, 0.14);
  addBranch([new THREE.Vector3(6.0, 4.7, -3.9), new THREE.Vector3(8.4, 7.1, -3.5), new THREE.Vector3(10.8, 8.0, -3.2)], 0.34, 0.1);

  /* ---- Painterly Hand-Painted Lacquer Cutout Festival Figures (Organic Silhouettes & Brushwork!) ---- */
  function makePaintedFigureTex(opts) {
    const r = mulberry32(opts.seed || 7);
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 512;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 256, 512);

    const drawStrokedPath = (fill, stroke = '#1c100a', lw = 6) => {
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lw;
      ctx.lineJoin = 'round';
      ctx.stroke();
    };

    // Legs / Trousers OR Flowing Áo Dài Skirt
    if (opts.aoDai) {
      // Dark silk trousers peeking underneath
      ctx.beginPath();
      ctx.moveTo(96, 360);
      ctx.lineTo(84, 488);
      ctx.lineTo(122, 488);
      ctx.lineTo(132, 370);
      ctx.lineTo(144, 488);
      ctx.lineTo(178, 488);
      ctx.lineTo(160, 360);
      ctx.closePath();
      drawStrokedPath(opts.legColor || '#26140d', '#140a06', 5);

      // Flowing windswept Vietnamese áo dài silhouette!
      ctx.beginPath();
      ctx.moveTo(106, 128);
      ctx.lineTo(150, 128);
      ctx.bezierCurveTo(170, 200, 174, 320, 212, 438);
      ctx.quadraticCurveTo(148, 466, 62, 444);
      ctx.bezierCurveTo(78, 328, 86, 205, 106, 128);
      ctx.closePath();
      drawStrokedPath(opts.topColor, '#261109', 6);
    } else {
      // Striding trousers
      ctx.beginPath();
      ctx.moveTo(90, 268);
      ctx.lineTo(66, 482);
      ctx.lineTo(116, 484);
      ctx.lineTo(130, 345);
      ctx.lineTo(146, 484);
      ctx.lineTo(192, 478);
      ctx.lineTo(166, 268);
      ctx.closePath();
      drawStrokedPath(opts.legColor, '#160d09', 6);

      // Collared shirt / work jacket with natural sleeves
      ctx.beginPath();
      ctx.moveTo(96, 126);
      ctx.lineTo(160, 126);
      ctx.lineTo(206, 245);
      ctx.lineTo(176, 258);
      ctx.lineTo(166, 205);
      ctx.lineTo(172, 302);
      ctx.lineTo(84, 302);
      ctx.lineTo(90, 205);
      ctx.lineTo(74, 258);
      ctx.lineTo(48, 244);
      ctx.closePath();
      drawStrokedPath(opts.topColor, '#24120a', 6);
    }

    // Painterly sleeves for áo dài
    if (opts.aoDai) {
      ctx.beginPath();
      ctx.moveTo(102, 134);
      ctx.lineTo(54, 252);
      ctx.lineTo(76, 264);
      ctx.lineTo(110, 180);
      ctx.closePath();
      drawStrokedPath(opts.topColor, '#261109', 5);
      ctx.beginPath();
      ctx.moveTo(154, 134);
      ctx.lineTo(206, 248);
      ctx.lineTo(184, 262);
      ctx.lineTo(148, 180);
      ctx.closePath();
      drawStrokedPath(opts.topColor, '#261109', 5);
    }

    // Painterly eggshell & gold-leaf brush scumbles inside the garment!
    ctx.save();
    for (let i = 0; i < 42; i++) {
      const bx = 76 + r() * 104;
      const by = 148 + r() * 270;
      ctx.fillStyle = r() > 0.5 ? 'rgba(255, 224, 165, 0.22)' : 'rgba(42, 18, 9, 0.24)';
      ctx.beginPath();
      ctx.ellipse(bx, by, 8 + r() * 16, 18 + r() * 26, (r() - 0.5) * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Neck & expressive painted face (warm ochre-gold skin)
    ctx.beginPath();
    ctx.ellipse(128, 86, 24, 30, 0, 0, Math.PI * 2);
    drawStrokedPath('#e3a764', '#26130b', 5);

    // Hair / cap
    ctx.beginPath();
    ctx.arc(128, 76, 26, Math.PI * 0.95, Math.PI * 2.05);
    ctx.closePath();
    drawStrokedPath(opts.cap ? '#2f454f' : '#1b120e', '#120a07', 4);
    if (opts.cap) {
      ctx.fillStyle = '#243740';
      ctx.fillRect(102, 62, 56, 12);
    }

    // Subtle painterly facial features (eyes, nose, gentle smile) unless viewed from back
    if (!opts.backView) {
      ctx.fillStyle = '#24130b';
      ctx.beginPath();
      ctx.arc(119, 84, 2.6, 0, Math.PI * 2);
      ctx.arc(137, 84, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#381e12';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(128, 84);
      ctx.lineTo(126, 95);
      ctx.moveTo(120, 102);
      ctx.quadraticCurveTo(128, 106, 136, 101);
      ctx.stroke();
    } else {
      // Back of head hair bun
      ctx.beginPath();
      ctx.ellipse(128, 82, 23, 25, 0, 0, Math.PI * 2);
      drawStrokedPath('#1b120e', '#120a07', 4);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  function createLacquerPerson(opts) {
    const g = new THREE.Group();
    const tex = makePaintedFigureTex(opts);
    const mat = makeLacquerMat({
      color: '#ffffff',
      underColor: '#2b130a',
      goldColor: '#f5b228',
      goldMix: opts.goldMix ?? 0.16,
      emissive: opts.emissive ?? 0.22,
      sanded: 0.36,
      doubleSide: true,
      paintTex: tex,
    });
    const h = (opts.scale || 1.0) * 2.55;
    const card = new THREE.Mesh(new THREE.PlaneGeometry(h * 0.56, h), mat);
    card.position.y = h * 0.49;
    g.add(card);
    return g;
  }

  const crowdPalette = [
    { aoDai: true, topColor: '#f05c44', legColor: '#2c130b', goldMix: 0.16, emissive: 0.28, x: -6.3, z: 3.1, seed: 1 },
    { aoDai: true, topColor: '#f5c2b8', legColor: '#24140f', goldMix: 0.14, emissive: 0.3, x: -4.4, z: 1.9, seed: 2 },
    { aoDai: false, topColor: '#f2e0d5', legColor: '#2b3d3b', goldMix: 0.14, emissive: 0.28, x: -2.4, z: 3.4, seed: 3 },
    { aoDai: false, topColor: '#2c4854', legColor: '#1f3640', cap: true, goldMix: 0.12, emissive: 0.16, x: -1.5, z: 4.8, seed: 4 },
    { aoDai: true, topColor: '#f2a418', legColor: '#361909', goldMix: 0.38, emissive: 0.32, x: -0.35, z: 0.7, seed: 5 },
    { aoDai: false, topColor: '#f0dcd5', legColor: '#4a2b1c', goldMix: 0.14, emissive: 0.28, x: 1.5, z: 3.3, seed: 6 },
    { aoDai: false, topColor: '#d98a29', legColor: '#a8641c', goldMix: 0.34, emissive: 0.26, x: 2.9, z: 2.0, seed: 7 },
    { aoDai: true, topColor: '#f5b018', legColor: '#3d1d09', goldMix: 0.42, emissive: 0.32, x: 4.3, z: 0.9, seed: 8 },
    { aoDai: false, topColor: '#f0ccc4', legColor: '#3d3c34', goldMix: 0.14, emissive: 0.26, x: 5.6, z: 2.1, seed: 9 },
    { aoDai: false, topColor: '#2e4650', legColor: '#22343b', goldMix: 0.12, emissive: 0.18, x: 6.9, z: 3.0, seed: 10 },
    { aoDai: false, topColor: '#bd7b38', legColor: '#3b4a42', scale: 0.58, goldMix: 0.24, emissive: 0.24, x: 6.2, z: 4.9, seed: 11 },
    { aoDai: true, topColor: '#2b201b', legColor: '#1a120e', goldMix: 0.1, emissive: 0.12, x: 7.9, z: 4.7, seed: 12 },
  ];

  for (let i = 0; i < 12; i++) {
    const px = -7.2 + i * 1.32 + (rand() - 0.5) * 0.4;
    const pz = -2.2 - rand() * 2.5;
    const colors = ['#d97b28', '#334852', '#e8a27c', '#c93e1e', '#d6b47a'];
    crowdPalette.push({
      aoDai: rand() > 0.55,
      topColor: colors[i % colors.length],
      legColor: '#241812',
      scale: 0.84 + rand() * 0.12,
      goldMix: 0.22,
      emissive: 0.2,
      x: px,
      z: pz,
      seed: 30 + i,
    });
  }

  const crowd = [];
  for (const c of crowdPalette) {
    const p = createLacquerPerson(c);
    p.position.set(c.x, 0, c.z);
    p.userData.home = new THREE.Vector3(c.x, 0, c.z);
    p.userData.phase = rand() * Math.PI * 2;
    p.userData.dir = rand() > 0.5 ? 1 : -1;
    p.userData.speed = 0.25 + rand() * 0.35;
    scene.add(p);
    crowd.push(p);
  }

  /* ---- Playable Foreground Áo Dài Stroller (Seen from Back in Foreground Like the Painting!) ---- */
  const player = createLacquerPerson({
    aoDai: true,
    topColor: '#b8531c',
    legColor: '#2b1309',
    goldMix: 0.34,
    emissive: 0.24,
    scale: 1.08,
    backView: true,
    seed: 99,
  });
  player.position.set(0.0, 0, 6.2);
  scene.add(player);

  const lanternMat = makeLacquerMat({
    color: '#ff8a14',
    underColor: '#a82208',
    goldColor: '#ffe066',
    goldMix: 0.65,
    emissive: 0.72,
  });

  const lanterns = [];
  let releasedCount = 0;

  function spawnLantern(origin, initial = false) {
    const g = new THREE.Group();
    const petalMat = makeLacquerMat({
      color: '#f25e14',
      underColor: '#8c1c06',
      goldColor: '#ffd954',
      goldMix: 0.62,
      emissive: 0.65,
      doubleSide: true,
    });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.16, 0.12, 8), petalMat);
    g.add(base);
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), lanternMat);
    core.position.y = 0.16;
    g.add(core);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const petal = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.26, 4), petalMat);
      petal.position.set(Math.cos(a) * 0.18, 0.15, Math.sin(a) * 0.18);
      petal.rotation.z = -Math.cos(a) * 0.55;
      petal.rotation.x = Math.sin(a) * 0.55;
      g.add(petal);
    }

    g.position.copy(origin);
    g.position.y = 0.08;
    const vx = (Math.random() - 0.5) * 0.55 - origin.x * 0.05;
    const vz = -0.9 - Math.random() * 0.5;
    g.userData = { vx, vz, phase: Math.random() * 6.28 };
    scene.add(g);
    lanterns.push(g);
    if (lanterns.length > 26) {
      const old = lanterns.shift();
      scene.remove(old);
    }
    if (!initial) {
      releasedCount++;
      audio.chord([392, 523.25, 659.25], 0.65, 'sine', 0.055);
      setStatus(`Lanterns afloat: ${releasedCount} · Golden lacquer reflections brightening`);
    }
  }

  spawnLantern(new THREE.Vector3(-2.6, 0, -2.5), true);
  spawnLantern(new THREE.Vector3(2.2, 0, -4.1), true);
  spawnLantern(new THREE.Vector3(-0.6, 0, -5.8), true);
  setStatus('Stroll the lacquered lakeside · Press Space or Click to release lotus lanterns');

  const emberCount = 90;
  const emberPos = new Float32Array(emberCount * 3);
  for (let i = 0; i < emberCount; i++) {
    emberPos[i * 3 + 0] = (rand() - 0.5) * 20;
    emberPos[i * 3 + 1] = 0.5 + rand() * 8.5;
    emberPos[i * 3 + 2] = -12 + rand() * 18;
  }
  const emberGeo = new THREE.BufferGeometry();
  emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPos, 3));
  scene.add(new THREE.Points(emberGeo, new THREE.PointsMaterial({ color: '#f5b836', size: 0.12, transparent: true, opacity: 0.7 })));

  let yaw = 0;
  let pitch = 0.06;
  const raycaster = new THREE.Raycaster();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  input.onAction = () => {
    spawnLantern(player.position.clone().add(new THREE.Vector3(0, 0, -1.0)));
  };
  input.onClick = (ndc) => {
    raycaster.setFromCamera(ndc, camera);
    const hit = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(groundPlane, hit)) {
      hit.x = THREE.MathUtils.clamp(hit.x, -9.5, 9.5);
      hit.z = THREE.MathUtils.clamp(hit.z, -8.0, 8.5);
      spawnLantern(hit);
    }
  };

  /* ---- Full-Screen Sơn Mài Lacquer Post-Processing ---- */
  const postFrag = /* glsl */ `
    uniform sampler2D uColorTex;
    uniform sampler2D uFbm;
    uniform sampler2D uCrack;
    uniform sampler2D uGoldTex;
    uniform vec2 uResolution;
    uniform float uTime;
    varying vec2 vUv;

    void main() {
      vec2 px = 1.0 / uResolution;
      vec3 c = texture2D(uColorTex, vUv).rgb;

      // Controlled warm amber lacquer glow (preserves fiery orange-gold detail without clipping to yellow!)
      vec3 bloom = vec3(0.0);
      for (int x = -2; x <= 2; x++) {
        for (int y = -2; y <= 2; y++) {
          vec3 s = texture2D(uColorTex, vUv + vec2(float(x), float(y)) * px * 2.5).rgb;
          float lum = dot(s, vec3(0.3, 0.59, 0.11));
          bloom += s * smoothstep(0.68, 1.1, lum);
        }
      }
      bloom /= 25.0;
      c += bloom * vec3(1.0, 0.55, 0.15) * 0.28;

      vec4 fbm = texture2D(uFbm, vUv * vec2(5.5, 3.8));
      vec4 leaf = texture2D(uGoldTex, vUv * vec2(4.5, 3.2));
      float crack = texture2D(uCrack, vUv * 2.6).r;

      c *= vec3(1.04, 0.96, 0.86);
      float glossBand = smoothstep(0.48, 0.95, sin(vUv.x * 2.2 + vUv.y * 1.4 + uTime * 0.15) * 0.5 + 0.5);
      c += vec3(0.045, 0.024, 0.01) * glossBand * (0.4 + 0.6 * leaf.r);
      c = mix(c, c * 0.72, crack * 0.22);
      c += (fbm.a - 0.5) * 0.032;

      float vig = smoothstep(1.06, 0.26, length((vUv - 0.5) * vec2(1.2, 1.12)));
      c *= mix(0.66, 1.0, vig);

      gl_FragColor = vec4(c, 1.0);
    }
  `;

  const pipeline = new PainterlyPipeline(renderer, scene, camera, postFrag, {
    uFbm: { value: fbmTex },
    uCrack: { value: crackTex },
    uGoldTex: { value: goldTex },
  });

  function update(dt, elapsed) {
    sharedTime.value = elapsed;

    const drag = input.consumeDrag();
    yaw = THREE.MathUtils.clamp(yaw - drag.dx * 0.004, -0.75, 0.75);
    pitch = THREE.MathUtils.clamp(pitch + drag.dy * 0.003, -0.1, 0.35);

    const ax = input.axis();
    if (Math.hypot(ax.x, ax.y) > 0.01) {
      const fwd = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
      const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
      const move = new THREE.Vector3().addScaledVector(right, ax.x).addScaledVector(fwd, ax.y);
      player.position.addScaledVector(move, 4.2 * dt);
      player.position.x = THREE.MathUtils.clamp(player.position.x, -8.2, 8.2);
      player.position.z = THREE.MathUtils.clamp(player.position.z, -1.2, 8.8);
      player.position.y = Math.abs(Math.sin(elapsed * 8.0)) * 0.09;
      player.rotation.z = Math.sin(elapsed * 8.0) * 0.035;
    } else {
      player.position.y *= 0.85;
      player.rotation.z *= 0.85;
    }
    groundUniforms.uPlayerPos.value.copy(player.position);

    for (const p of crowd) {
      const ph = p.userData.phase + elapsed * p.userData.speed;
      p.position.x = p.userData.home.x + Math.sin(ph) * 0.5 * p.userData.dir;
      p.position.y = Math.abs(Math.sin(ph * 3.0)) * 0.05;
      p.rotation.z = Math.sin(ph * 3.0) * 0.025;
      p.lookAt(camera.position.x, p.position.y, camera.position.z);
    }

    for (let i = 0; i < lanterns.length; i++) {
      const l = lanterns[i];
      l.position.x += l.userData.vx * dt + Math.sin(elapsed * 1.4 + l.userData.phase) * 0.14 * dt;
      l.position.z += l.userData.vz * dt;
      l.position.y = 0.08 + Math.sin(elapsed * 2.5 + l.userData.phase) * 0.03;
      l.rotation.y += dt * 0.5;
      if (l.position.z < -13.5) {
        l.position.z = -1.5;
        l.position.x = (rand() - 0.5) * 8;
      }
      if (i < 4) groundUniforms.uLanternPos.value[i].copy(l.position);
    }

    const boost = Math.min(1.0, releasedCount * 0.14);
    groundUniforms.uLanternBoost.value = boost;
    skyPlane.material.uniforms.uLanternBoost.value = boost;

    flagMesh.rotation.y = Math.sin(elapsed * 4.0) * 0.28;
    for (const c of canopyPlanes) {
      c.position.y = c.userData.baseY + Math.sin(elapsed * 0.9 + c.userData.phase) * 0.09;
    }

    const ep = emberGeo.attributes.position;
    for (let i = 0; i < emberCount; i++) {
      let y = ep.getY(i) + dt * (0.28 + (i % 5) * 0.06);
      if (y > 9.5) y = 0.4;
      ep.setY(i, y);
    }
    ep.needsUpdate = true;

    const camTargetX = captureMode ? 0 : player.position.x * 0.42 + Math.sin(yaw) * 4.5;
    const camTargetZ = captureMode ? 12.6 : player.position.z + 6.4 + (Math.cos(yaw) - 1) * 2.2;
    const camTargetY = captureMode ? 3.45 : 3.35 + pitch * 3.0;
    camera.position.lerp(new THREE.Vector3(camTargetX, camTargetY, camTargetZ), captureMode ? 1 : Math.min(1, dt * 5));
    camera.lookAt(player.position.x * 0.25, 3.65, -4.5);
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
