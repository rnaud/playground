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
 * Rebuilt with expressive layered lacquer brushwork:
 * - Vast molten burnished gold-leaf banyan canopies filling the entire top third
 *   with jagged flame-like organic cutouts & gnarled dark-grey-brown branching trunks
 * - Weathered antique-gold Turtle Tower (Tháp Rùa) with pointed arches, eaves, star & flag
 * - Delicate shimmering horizontal band of festival lantern reflections across the dark lake
 * - Dense, overlapping painterly festival crowd in windswept coral-red, shell-pink,
 *   saffron-gold áo dài, eggshell-white collared shirts, and slate-blue work jackets
 * - Streaky crimson-vermilion & molten-amber glossy lacquer reflections across the ground
 */
export function createDemo(api) {
  const { renderer, input, audio, setStatus, captureMode } = api;
  const rand = mulberry32(1954);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#19100c');

  const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.2, 120);
  camera.position.set(0, 3.35, 13.0);

  const fbmTex = makeFbmTexture(256, 42);
  const goldTex = makeGoldLeafTexture(512, 88);
  const crackTex = makeCraquelureTexture(512, 28, 13);
  const sharedTime = { value: 0 };

  /* ---- Burnished Gold-Leaf & Sanded Lacquer Shader ---- */
  function makeLacquerMat({
    paintTex = null,
    color = '#ffffff',
    underColor = '#28130b',
    goldColor = '#ffb81c',
    goldMix = 0.16,
    emissive = 0.25,
    sanded = 0.28,
    doubleSide = true,
  }) {
    return new THREE.ShaderMaterial({
      transparent: !!paintTex,
      side: doubleSide ? THREE.DoubleSide : THREE.FrontSide,
      uniforms: {
        uColor: { value: new THREE.Color(color) },
        uUnder: { value: new THREE.Color(underColor) },
        uGold: { value: new THREE.Color(goldColor) },
        uGoldMix: { value: goldMix },
        uEmissive: { value: emissive },
        uSanded: { value: sanded },
        uTime: sharedTime,
        uFbm: { value: fbmTex },
        uGoldTex: { value: goldTex },
        uPaintTex: { value: paintTex },
        uHasPaint: { value: paintTex ? 1.0 : 0.0 },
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
        uniform float uTime;
        uniform sampler2D uFbm;
        uniform sampler2D uGoldTex;
        uniform sampler2D uPaintTex;
        uniform float uHasPaint;
        varying vec3 vWorldPos;
        varying vec3 vNormal;
        varying vec2 vUv;

        void main() {
          vec4 p = vec4(uColor, 1.0);
          if (uHasPaint > 0.5) {
            p = texture2D(uPaintTex, vUv);
            if (p.a < 0.18) discard;
          }
          vec2 wpUv = vWorldPos.xy * 0.24 + vWorldPos.zy * 0.1;
          vec4 n1 = texture2D(uFbm, wpUv * 1.5);
          vec4 leaf = texture2D(uGoldTex, wpUv * 2.2);

          // Sanded lacquer reveals warm umber undercoat & hammered gold-leaf glints!
          float rub = smoothstep(0.18, 0.72, n1.r);
          vec3 col = mix(uUnder, p.rgb, mix(1.0, rub, uSanded));

          float shimmer = 0.82 + 0.18 * sin(uTime * 1.1 + vWorldPos.x * 1.4 + leaf.r * 5.0);
          float gMask = uGoldMix * smoothstep(0.35, 0.9, leaf.r);
          col = mix(col, uGold * shimmer, gMask);
          col *= (0.85 + uEmissive);

          gl_FragColor = vec4(col, p.a);
        }
      `,
    });
  }

  /* ---- Helper: Expressive Painterly Bristle Brushstroke on Canvas2D ---- */
  function brushDab(ctx, x, y, rx, ry, ang, color, alpha = 0.75) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    ctx.fillStyle = color;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /* ---- Layer 0: Obsidian Lacquer Night Sky, Delicate Festival Horizon & Sweeping Gold-Leaf Canopies ---- */
  function makeLacquerUpperPanoramaTex() {
    const r = mulberry32(404);
    const c = document.createElement('canvas');
    c.width = 1600;
    c.height = 900;
    const ctx = c.getContext('2d');

    // Deep sanded obsidian-charcoal & warm mahogany lacquer ground
    const bg = ctx.createLinearGradient(0, 0, 0, 900);
    bg.addColorStop(0, '#1d1410');
    bg.addColorStop(0.55, '#2b160e');
    bg.addColorStop(1, '#3d150a');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 1600, 900);

    // Subtle scumbled mahogany & charcoal night clouds
    for (let i = 0; i < 160; i++) {
      brushDab(ctx, r() * 1600, r() * 680, 35 + r() * 110, 18 + r() * 55, (r() - 0.5) * 0.8,
        r() > 0.5 ? '#2e1a12' : '#120b09', 0.35);
    }

    // ---- Sweeping Molten Gold-Leaf Banyan Canopies Across the ENTIRE Top 44% (Matching Painting 0!) ----
    const canopyClusters = [
      // Far left glowing gold-orange boughs
      [110, 115, 220, 150], [230, 210, 145, 90],
      // Huge radiant central-left molten gold canopy framing Turtle Tower
      [480, 120, 270, 210], [420, 260, 175, 130], [560, 180, 165, 140],
      // Huge radiant central-right golden-orange canopy framing Turtle Tower
      [960, 145, 265, 200], [1050, 250, 185, 125], [880, 220, 160, 125],
      // Far right sweeping burnished orange-gold foliage
      [1420, 150, 240, 185], [1510, 260, 165, 120],
    ];
    for (const [cx, cy, rx, ry] of canopyClusters) {
      // Layer 1: Deep blazing orange-vermilion outer silhouette
      for (let k = 0; k < 28; k++) {
        const a = (k / 28) * Math.PI * 2 + r() * 0.4;
        const d = r() * 0.72;
        const bx = cx + Math.cos(a) * rx * d;
        const by = cy + Math.sin(a) * ry * d;
        const g = ctx.createRadialGradient(bx, by, 8, bx, by, 52 + r() * 68);
        g.addColorStop(0, '#ffd424');
        g.addColorStop(0.55, '#ff880a');
        g.addColorStop(0.88, '#c93c06');
        g.addColorStop(1, 'rgba(90, 22, 5, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(bx, by, 58 + r() * 64, 42 + r() * 48, r() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
      // Layer 2: Soft glowing molten gold-yellow brush washes (NO hard dark oval blobs!)
      for (let k = 0; k < 28; k++) {
        const bx = cx + (r() - 0.5) * rx * 1.1;
        const by = cy + (r() - 0.5) * ry * 0.95;
        const gr = ctx.createRadialGradient(bx, by, 4, bx, by, 38 + r() * 44);
        gr.addColorStop(0, r() > 0.4 ? 'rgba(255, 232, 95, 0.72)' : 'rgba(255, 184, 24, 0.65)');
        gr.addColorStop(1, 'rgba(255, 120, 10, 0)');
        ctx.fillStyle = gr;
        ctx.beginPath(); ctx.arc(bx, by, 44 + r() * 48, 0, Math.PI * 2); ctx.fill();
      }
    }

    // ---- Gnarled Twisting Charcoal-Brown Banyan Trunks & Smooth Curved Branches ----
    const drawGnarledLimb = (pts, w0, w1) => {
      for (let i = 0; i < pts.length - 1; i++) {
        const t = i / (pts.length - 1);
        const lw = w0 + (w1 - w0) * t;
        const mx = (pts[i][0] + pts[i + 1][0]) * 0.5 + (i % 2 === 0 ? 18 : -18);
        const my = (pts[i][1] + pts[i + 1][1]) * 0.5;
        ctx.strokeStyle = '#362a23';
        ctx.lineWidth = lw;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(pts[i][0], pts[i][1]);
        ctx.quadraticCurveTo(mx, my, pts[i + 1][0], pts[i + 1][1]);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(138, 106, 72, 0.34)';
        ctx.lineWidth = lw * 0.26;
        ctx.beginPath();
        ctx.moveTo(pts[i][0] - lw * 0.18, pts[i][1]);
        ctx.quadraticCurveTo(mx - lw * 0.18, my, pts[i + 1][0] - lw * 0.18, pts[i + 1][1]);
        ctx.stroke();
      }
    };
    drawGnarledLimb([[275, 760], [295, 560], [260, 360], [185, 220], [115, 110]], 56, 14);
    drawGnarledLimb([[268, 360], [340, 250], [385, 140], [420, 40]], 32, 10);
    drawGnarledLimb([[1240, 760], [1205, 540], [1235, 340], [1150, 185], [1050, 60]], 62, 14);
    drawGnarledLimb([[1225, 340], [1320, 225], [1420, 130], [1510, 50]], 34, 10);
    drawGnarledLimb([[1180, 400], [1065, 330], [995, 260]], 24, 8);

    // ---- Delicate Horizontal Band of Shimmering Vertical Festival Lanterns & Reflections ----
    const lanternColors = ['#ff3b14', '#ffbe1c', '#f5e4c8', '#2a785e', '#ff7b14', '#e8c454'];
    for (let x = 20; x < 1580; x += 14 + Math.floor(r() * 12)) {
      if (x > 640 && x < 920) continue;
      if (r() < 0.22) continue;
      const lh = 48 + r() * 68;
      const ly = 455 + (r() - 0.5) * 28;
      ctx.fillStyle = lanternColors[Math.floor(r() * lanternColors.length)];
      ctx.globalAlpha = 0.72 + r() * 0.25;
      ctx.fillRect(x, ly, 6 + r() * 8, lh);
      ctx.globalAlpha = 0.28;
      ctx.fillRect(x - 1, ly + lh, 8 + r() * 8, lh * 0.85);
    }
    ctx.globalAlpha = 1.0;

    // ---- Iconic Golden Multi-Tiered Turtle Tower (Tháp Rùa) Grounded Smoothly into Lake Reflections! ----
    const tx = 775;
    // Soft glowing molten-amber island reflection melting down into dark lake
    const lakeG = ctx.createRadialGradient(tx, 545, 20, tx, 560, 185);
    lakeG.addColorStop(0, 'rgba(232, 138, 22, 0.82)');
    lakeG.addColorStop(0.55, 'rgba(138, 48, 12, 0.55)');
    lakeG.addColorStop(1, 'rgba(42, 16, 8, 0)');
    ctx.fillStyle = lakeG;
    ctx.fillRect(tx - 210, 445, 420, 290);

    const baseG = ctx.createLinearGradient(tx - 95, 445, tx + 95, 535);
    baseG.addColorStop(0, '#8c3b10');
    baseG.addColorStop(0.5, '#e89d1c');
    baseG.addColorStop(1, '#5e220a');
    ctx.fillStyle = baseG;
    ctx.beginPath(); ctx.roundRect(tx - 105, 455, 210, 86, 18); ctx.fill();

    const drawTier = (y, w, h, arches) => {
      const g = ctx.createLinearGradient(tx - w * 0.5, y, tx + w * 0.5, y + h);
      g.addColorStop(0, '#e8a21c');
      g.addColorStop(0.5, '#ffcf38');
      g.addColorStop(1, '#c97810');
      ctx.fillStyle = g;
      ctx.fillRect(tx - w * 0.5, y, w, h);
      // Swept decorative lacquer eaves
      ctx.fillStyle = '#a85210';
      ctx.fillRect(tx - w * 0.56, y - 8, w * 1.12, 11);
      // Pointed Vietnamese Gothic-style dark arches with warm amber depth!
      for (let i = 0; i < arches; i++) {
        const ax = tx + (i - (arches - 1) / 2) * (w / (arches + 0.35));
        ctx.fillStyle = '#4a2e18';
        ctx.beginPath();
        ctx.moveTo(ax - 15, y + h - 4);
        ctx.lineTo(ax - 15, y + 22);
        ctx.quadraticCurveTo(ax, y + 4, ax + 15, y + 22);
        ctx.lineTo(ax + 15, y + h - 4);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(255, 198, 56, 0.32)';
        ctx.fillRect(ax - 7, y + 22, 14, h - 32);
      }
    };
    drawTier(344, 166, 94, 3);
    drawTier(264, 124, 78, 3);
    drawTier(202, 86, 60, 2);

    // Pagoda spire, crimson-ringed gold star & small waving red flag at apex!
    ctx.fillStyle = '#e5a422';
    ctx.beginPath(); ctx.moveTo(tx - 48, 200); ctx.quadraticCurveTo(tx, 164, tx + 48, 200); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#d93224';
    ctx.beginPath(); ctx.arc(tx, 146, 20, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffd942';
    ctx.beginPath(); ctx.arc(tx, 146, 10, 0, Math.PI * 2); ctx.fill();
    // Little fluttering red flag above star
    ctx.fillStyle = '#e54238';
    ctx.beginPath();
    ctx.moveTo(tx - 10, 110); ctx.quadraticCurveTo(tx + 18, 98, tx + 42, 108);
    ctx.lineTo(tx + 38, 76); ctx.quadraticCurveTo(tx + 16, 68, tx - 10, 78); ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffd942';
    ctx.beginPath(); ctx.arc(tx + 14, 92, 6, 0, Math.PI * 2); ctx.fill();

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  const skyPanorama = new THREE.Mesh(
    new THREE.PlaneGeometry(34, 19.2),
    makeLacquerMat({
      paintTex: makeLacquerUpperPanoramaTex(),
      goldMix: 0.22,
      emissive: 0.16,
      sanded: 0.14,
    })
  );
  skyPanorama.position.set(0, 6.2, -13.5);
  scene.add(skyPanorama);

  /* ---- Glossy Vermilion-Umber & Amber Wet Lacquer Reflective Ground ---- */
  const groundUniforms = {
    uTime: sharedTime,
    uFbm: { value: fbmTex },
    uGoldTex: { value: goldTex },
    uPlayerPos: { value: new THREE.Vector3(0, 0, 5.2) },
    uLanternPos: { value: [new THREE.Vector3(0, 0, -5), new THREE.Vector3(-4, 0, -3), new THREE.Vector3(4, 0, -3), new THREE.Vector3(0, 0, -8)] },
    uLanternBoost: { value: 0.0 },
  };
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(54, 38),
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
          vec4 n1 = texture2D(uFbm, vec2(p.x * 0.16, p.y * 0.05 + uTime * 0.008));
          vec4 n2 = texture2D(uFbm, vec2(p.x * 0.4, p.y * 0.12));
          vec4 leaf = texture2D(uGoldTex, p * 0.18);

          vec3 umber = vec3(0.18, 0.075, 0.042);
          vec3 vermilion = vec3(0.72, 0.22, 0.07);
          vec3 moltenAmber = vec3(0.96, 0.48, 0.11);

          float wash = smoothstep(0.22, 0.78, n1.r * 0.65 + n2.g * 0.35);
          vec3 col = mix(umber, vermilion, wash * 0.9);

          // Glowing warm lacquer reflection pools beneath the strolling crowd!
          float pL = exp(-length((p - vec2(-5.4, 4.6)) * vec2(0.24, 0.32)));
          float pR = exp(-length((p - vec2(4.6, 4.2)) * vec2(0.24, 0.32)));
          float pC = exp(-length((p - vec2(0.0, 2.2)) * vec2(0.2, 0.26)));
          col += moltenAmber * (pL + pR + pC * 0.6) * 0.55;

          float dPlayer = length(p - uPlayerPos.xz);
          col += moltenAmber * exp(-dPlayer * 0.55) * 0.25;

          for (int i = 0; i < 4; i++) {
            float dl = length(p - uLanternPos[i].xz);
            float ripple = sin(dl * 6.5 - uTime * 3.5) * 0.5 + 0.5;
            col += vec3(1.0, 0.68, 0.16) * exp(-dl * 0.48) * (0.45 + 0.25 * ripple);
          }

          col += vec3(1.0, 0.72, 0.18) * smoothstep(0.78, 0.96, leaf.r) * 0.16;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
  );
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  /* ---- Expressive Painterly Lacquer Brushwork Festival Figures (NO Paper Dolls!) ---- */
  function makePainterlyFigureTex(opts) {
    const r = mulberry32(opts.seed || 11);
    const c = document.createElement('canvas');
    c.width = 280;
    c.height = 560;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 280, 560);

    const drawBristleShape = (pathFn, baseCol, hiCol, shCol) => {
      ctx.save();
      pathFn();
      ctx.fillStyle = baseCol;
      ctx.fill();
      ctx.clip();
      // Directional impasto lacquer brushstrokes inside the garment (NO circular dots!)
      for (let i = 0; i < 36; i++) {
        const bx = 40 + r() * 200;
        const by = 80 + r() * 440;
        ctx.strokeStyle = r() > 0.45 ? hiCol : shCol;
        ctx.globalAlpha = 0.28 + r() * 0.34;
        ctx.lineWidth = 4 + r() * 11;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + (r() - 0.5) * 26, by + 24 + r() * 52);
        ctx.stroke();
      }
      ctx.restore();
      // Soft broken lacquer contour edge (keeps figures painterly, not vector cutouts!)
      ctx.save();
      pathFn();
      ctx.strokeStyle = 'rgba(28, 14, 8, 0.42)';
      ctx.lineWidth = 2.6;
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();
    };

    if (opts.aoDai) {
      // Sweeping graceful Vietnamese Áo Dài in motion (flowing skirt panel!)
      const sway = opts.sway || 1;
      drawBristleShape(() => {
        ctx.beginPath();
        ctx.moveTo(116, 128);
        ctx.quadraticCurveTo(140, 120, 162, 130);
        ctx.bezierCurveTo(176, 215, 178 + sway * 18, 330, 218 + sway * 34, 488);
        ctx.quadraticCurveTo(146 + sway * 16, 514, 66 + sway * 8, 494);
        ctx.bezierCurveTo(88, 345, 96, 222, 116, 128);
        ctx.closePath();
      }, opts.top, opts.hi, opts.sh);

      // Graceful angled sleeves
      drawBristleShape(() => {
        ctx.beginPath();
        ctx.moveTo(114, 134); ctx.lineTo(54, 268); ctx.lineTo(74, 276); ctx.lineTo(120, 186); ctx.closePath();
      }, opts.top, opts.hi, opts.sh);
      drawBristleShape(() => {
        ctx.beginPath();
        ctx.moveTo(160, 134); ctx.lineTo(222, 260); ctx.lineTo(202, 272); ctx.lineTo(156, 186); ctx.closePath();
      }, opts.top, opts.hi, opts.sh);
    } else {
      // Striding trousers with expressive painted fold shading
      drawBristleShape(() => {
        ctx.beginPath();
        ctx.moveTo(96, 286); ctx.lineTo(74, 512); ctx.lineTo(124, 516);
        ctx.lineTo(140, 368); ctx.lineTo(154, 516); ctx.lineTo(206, 506); ctx.lineTo(182, 286); ctx.closePath();
      }, opts.leg, '#6e645a', '#140c09');

      // Shirt / work jacket with natural slumped shoulders & sleeves
      drawBristleShape(() => {
        ctx.beginPath();
        ctx.moveTo(104, 128); ctx.quadraticCurveTo(140, 118, 176, 128);
        ctx.lineTo(224, 260); ctx.lineTo(194, 270); ctx.lineTo(180, 210);
        ctx.lineTo(186, 314); ctx.lineTo(94, 314); ctx.lineTo(98, 210);
        ctx.lineTo(82, 270); ctx.lineTo(54, 258); ctx.closePath();
      }, opts.top, opts.hi, opts.sh);
    }

    // Painterly hands
    brushDab(ctx, 64, 276, 9, 13, 0.2, '#dfa262', 0.9);
    brushDab(ctx, 214, 272, 9, 13, -0.2, '#dfa262', 0.9);

    // Sculpted oval painter's head (warm burnished ochre-peach skin, subtle chiaroscuro cheek, NO cartoon dots!)
    const hg = ctx.createRadialGradient(134, 78, 5, 140, 86, 30);
    hg.addColorStop(0, '#f2bd78');
    hg.addColorStop(0.65, '#c98846');
    hg.addColorStop(1, '#5e3214');
    ctx.fillStyle = hg;
    ctx.beginPath(); ctx.ellipse(140, 86, 21, 28, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(28, 14, 8, 0.8)';
    ctx.lineWidth = 2.6;
    ctx.stroke();

    // Swept dark lacquer hair or peaked work cap
    ctx.fillStyle = opts.cap ? '#2f4954' : '#1c120d';
    ctx.beginPath();
    if (opts.backView) {
      ctx.ellipse(140, 82, 22, 26, 0, 0, Math.PI * 2);
    } else {
      ctx.arc(140, 74, 23, Math.PI * 0.96, Math.PI * 2.04);
      ctx.quadraticCurveTo(140, 62, 117, 76);
    }
    ctx.fill();
    if (opts.cap) {
      ctx.fillStyle = '#233842';
      ctx.beginPath(); ctx.ellipse(144, 62, 27, 8, -0.08, 0, Math.PI * 2); ctx.fill();
    }

    // Subtle painterly Impressionist facial suggestion (gentle brows, delicate nose shadow — NOT smiley dots!)
    if (!opts.backView) {
      ctx.strokeStyle = 'rgba(42, 22, 12, 0.72)';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(128, 82); ctx.lineTo(135, 81);
      ctx.moveTo(145, 81); ctx.lineTo(152, 82);
      ctx.moveTo(140, 82); ctx.lineTo(139, 94);
      ctx.moveTo(135, 102); ctx.lineTo(145, 102);
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  function createLacquerPerson(opts) {
    const tex = makePainterlyFigureTex(opts);
    const mat = makeLacquerMat({
      paintTex: tex,
      goldMix: opts.goldMix ?? 0.14,
      emissive: opts.emissive ?? 0.2,
      sanded: 0.22,
    });
    const h = (opts.scale || 1.0) * 2.85;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(h * 0.52, h), mat);
    mesh.position.y = h * 0.49;
    const g = new THREE.Group();
    g.add(mesh);
    return g;
  }

  // Dense, richly overlapping crowd matching the exact color choreography of Painting 0!
  const crowdSpecs = [
    // Foreground left: Coral-vermilion sweeping áo dài + shell-pink slim áo dài
    { aoDai: true, top: '#f25c42', hi: '#ff9e78', sh: '#8c2210', sway: 1.2, x: -7.6, z: 4.1, scale: 1.08, seed: 1 },
    { aoDai: true, top: '#f5b8ac', hi: '#fff0e6', sh: '#8c3c2e', sway: -0.6, x: -5.4, z: 2.8, scale: 1.02, seed: 2 },
    // Left-mid: Eggshell white collared shirt + slate-blue jacket & peaked cap!
    { aoDai: false, top: '#f4dfd4', hi: '#ffffff', sh: '#b87a58', leg: '#2e3e3b', x: -3.2, z: 3.1, scale: 1.02, seed: 3 },
    { aoDai: false, top: '#2b4a57', hi: '#618391', sh: '#142229', leg: '#213942', cap: true, x: -2.2, z: 4.8, scale: 1.06, seed: 4 },
    // Center: Glowing saffron-gold jacket beneath Turtle Tower + crisp eggshell shirt & brown trousers
    { aoDai: true, top: '#f2a81c', hi: '#ffe066', sh: '#8c4408', goldMix: 0.35, x: -0.7, z: 1.2, scale: 0.98, seed: 5 },
    { aoDai: false, top: '#f3ded6', hi: '#ffffff', sh: '#9e6854', leg: '#543222', x: 1.4, z: 3.6, scale: 1.04, seed: 6 },
    // Right-mid: Warm ochre coat + radiant golden áo dài + pink-white shirt + indigo suit + child + dark robe!
    { aoDai: false, top: '#d98a2b', hi: '#f7c266', sh: '#783c10', leg: '#b86c20', x: 2.9, z: 2.4, scale: 1.02, seed: 7 },
    { aoDai: true, top: '#f7b61c', hi: '#ffe570', sh: '#944a0a', goldMix: 0.38, x: 4.4, z: 1.6, scale: 1.0, seed: 8 },
    { aoDai: false, top: '#f2ccc4', hi: '#fff2ed', sh: '#8c5448', leg: '#3d3c34', x: 5.8, z: 2.6, scale: 1.0, seed: 9 },
    { aoDai: false, top: '#2d4752', hi: '#64838f', sh: '#152229', leg: '#22363e', x: 7.1, z: 3.4, scale: 1.04, seed: 10 },
    { aoDai: false, top: '#c47c38', hi: '#f2b86e', sh: '#693914', leg: '#3b4a42', x: 6.5, z: 5.2, scale: 0.58, seed: 11 },
    { aoDai: true, top: '#2b201b', hi: '#59463c', sh: '#120b08', x: 8.2, z: 4.9, scale: 1.06, seed: 12 },
  ];

  // Rich second row of background festival-goers so the promenade feels packed & bustling!
  for (let i = 0; i < 18; i++) {
    const px = -8.4 + i * 0.98 + (rand() - 0.5) * 0.3;
    const pz = -1.6 - rand() * 2.8;
    const pal = [
      ['#e08428', '#ffd06e', '#6e340e'],
      ['#324a54', '#6b8591', '#152026'],
      ['#eba888', '#ffe4d4', '#7a3e28'],
      ['#cf4220', '#ff8c66', '#5e160a'],
      ['#d6b274', '#fce2ab', '#694922'],
    ][i % 5];
    crowdSpecs.push({
      aoDai: rand() > 0.5,
      top: pal[0], hi: pal[1], sh: pal[2], leg: '#241812',
      scale: 0.82 + rand() * 0.14,
      x: px, z: pz, seed: 40 + i,
    });
  }

  const crowd = [];
  for (const c of crowdSpecs) {
    const p = createLacquerPerson(c);
    p.position.set(c.x, 0, c.z);
    p.userData.home = new THREE.Vector3(c.x, 0, c.z);
    p.userData.phase = rand() * Math.PI * 2;
    p.userData.dir = rand() > 0.5 ? 1 : -1;
    p.userData.speed = 0.22 + rand() * 0.3;
    scene.add(p);
    crowd.push(p);
  }

  /* ---- Playable Foreground Burnished-Amber Áo Dài Woman (Seen From Behind Like Painting 0!) ---- */
  const player = createLacquerPerson({
    aoDai: true,
    top: '#ba5618',
    hi: '#f29e38',
    sh: '#4d1c08',
    goldMix: 0.28,
    emissive: 0.2,
    scale: 1.12,
    backView: true,
    seed: 99,
  });
  player.position.set(-0.2, 0, 6.2);
  scene.add(player);

  /* ---- Floating Released Lotus Lanterns ---- */
  const lanternMat = makeLacquerMat({ color: '#ff9618', underColor: '#a82208', goldColor: '#ffe066', goldMix: 0.6, emissive: 0.65 });
  const lanterns = [];
  let releasedCount = 0;

  function spawnLantern(origin, initial = false) {
    const g = new THREE.Group();
    const petalMat = makeLacquerMat({ color: '#f25e14', underColor: '#8c1c06', goldColor: '#ffd954', goldMix: 0.58, emissive: 0.6 });
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.15, 0.11, 8), petalMat));
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), lanternMat);
    core.position.y = 0.15;
    g.add(core);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const petal = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.24, 4), petalMat);
      petal.position.set(Math.cos(a) * 0.16, 0.14, Math.sin(a) * 0.16);
      petal.rotation.z = -Math.cos(a) * 0.55;
      petal.rotation.x = Math.sin(a) * 0.55;
      g.add(petal);
    }
    g.position.copy(origin).setY(0.08);
    g.userData = { vx: (Math.random() - 0.5) * 0.5 - origin.x * 0.04, vz: -0.85 - Math.random() * 0.45, phase: Math.random() * 6.28 };
    scene.add(g);
    lanterns.push(g);
    if (lanterns.length > 26) scene.remove(lanterns.shift());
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

  let yaw = 0;
  let pitch = 0.05;
  const raycaster = new THREE.Raycaster();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  input.onAction = () => spawnLantern(player.position.clone().add(new THREE.Vector3(0, 0, -1.0)));
  input.onClick = (ndc) => {
    raycaster.setFromCamera(ndc, camera);
    const hit = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(groundPlane, hit)) {
      hit.x = THREE.MathUtils.clamp(hit.x, -9.5, 9.5);
      hit.z = THREE.MathUtils.clamp(hit.z, -8.0, 8.5);
      spawnLantern(hit);
    }
  };

  /* ---- Full-Screen Sơn Mài Lacquer Glaze Post-Processing ---- */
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

      vec3 bloom = vec3(0.0);
      for (int x = -2; x <= 2; x++) {
        for (int y = -2; y <= 2; y++) {
          vec3 s = texture2D(uColorTex, vUv + vec2(float(x), float(y)) * px * 2.2).rgb;
          float lum = dot(s, vec3(0.3, 0.59, 0.11));
          bloom += s * smoothstep(0.68, 1.15, lum);
        }
      }
      bloom /= 25.0;
      c += bloom * vec3(1.0, 0.62, 0.18) * 0.24;

      vec4 fbm = texture2D(uFbm, vUv * vec2(5.5, 3.8));
      vec4 leaf = texture2D(uGoldTex, vUv * vec2(4.5, 3.2));
      float crack = texture2D(uCrack, vUv * 2.6).r;

      c *= vec3(1.03, 0.97, 0.88);
      float glossBand = smoothstep(0.5, 0.95, sin(vUv.x * 2.1 + vUv.y * 1.4 + uTime * 0.15) * 0.5 + 0.5);
      c += vec3(0.04, 0.022, 0.01) * glossBand * (0.4 + 0.6 * leaf.r);
      c = mix(c, c * 0.78, crack * 0.18);
      c += (fbm.a - 0.5) * 0.026;

      float vig = smoothstep(1.15, 0.3, length((vUv - 0.5) * vec2(1.14, 1.08)));
      c *= mix(0.72, 1.0, vig);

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
    yaw = THREE.MathUtils.clamp(yaw - drag.dx * 0.004, -0.65, 0.65);
    pitch = THREE.MathUtils.clamp(pitch + drag.dy * 0.003, -0.1, 0.32);

    const ax = input.axis();
    if (Math.hypot(ax.x, ax.y) > 0.01) {
      const fwd = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
      const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
      const move = new THREE.Vector3().addScaledVector(right, ax.x).addScaledVector(fwd, ax.y);
      player.position.addScaledVector(move, 4.2 * dt);
      player.position.x = THREE.MathUtils.clamp(player.position.x, -8.2, 8.2);
      player.position.z = THREE.MathUtils.clamp(player.position.z, -1.2, 8.8);
      player.position.y = Math.abs(Math.sin(elapsed * 8.0)) * 0.08;
      player.rotation.z = Math.sin(elapsed * 8.0) * 0.03;
    } else {
      player.position.y *= 0.85;
      player.rotation.z *= 0.85;
    }
    groundUniforms.uPlayerPos.value.copy(player.position);

    for (const p of crowd) {
      const ph = p.userData.phase + elapsed * p.userData.speed;
      p.position.x = p.userData.home.x + Math.sin(ph) * 0.45 * p.userData.dir;
      p.position.y = Math.abs(Math.sin(ph * 2.8)) * 0.04;
      p.rotation.z = Math.sin(ph * 2.8) * 0.02;
      p.lookAt(camera.position.x, p.position.y, camera.position.z);
    }

    for (let i = 0; i < lanterns.length; i++) {
      const l = lanterns[i];
      l.position.x += l.userData.vx * dt + Math.sin(elapsed * 1.4 + l.userData.phase) * 0.14 * dt;
      l.position.z += l.userData.vz * dt;
      l.position.y = 0.08 + Math.sin(elapsed * 2.5 + l.userData.phase) * 0.03;
      l.rotation.y += dt * 0.5;
      if (l.position.z < -11.5) {
        l.position.z = -1.5;
        l.position.x = (rand() - 0.5) * 8;
      }
      if (i < 4) groundUniforms.uLanternPos.value[i].copy(l.position);
    }

    groundUniforms.uLanternBoost.value = Math.min(1.0, releasedCount * 0.14);

    const camTargetX = captureMode ? 0 : player.position.x * 0.4 + Math.sin(yaw) * 4.5;
    const camTargetZ = captureMode ? 12.2 : player.position.z + 6.0 + (Math.cos(yaw) - 1) * 2.2;
    const camTargetY = captureMode ? 3.4 : 3.35 + pitch * 3.0;
    camera.position.lerp(new THREE.Vector3(camTargetX, camTargetY, camTargetZ), captureMode ? 1 : Math.min(1, dt * 5));
    camera.lookAt(player.position.x * 0.25, 3.8, -5.0);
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
