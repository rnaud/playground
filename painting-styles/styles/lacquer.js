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

    // ---- Sweeping Jagged Molten Gold-Leaf Banyan Canopies Across Top 30% (Matching 50/50 Overlay!) ----
    const canopyPolys = [
      // Far left jagged gold-leaf cluster
      [[0, 0], [220, 0], [250, 95], [160, 155], [210, 215], [110, 245], [30, 195], [0, 140]],
      // Huge central-left molten gold canopy framing Turtle Tower (x=250..690, y=0..255)
      [[255, 0], [685, 0], [665, 115], [610, 185], [565, 255], [475, 235], [420, 265], [355, 215], [385, 145], [295, 155], [240, 80]],
      // Huge central-right molten gold canopy framing Turtle Tower (x=760..1160, y=0..270)
      [[810, 0], [1165, 0], [1120, 130], [1080, 235], [965, 275], [885, 245], [765, 225], [740, 135], [825, 85]],
      // Far right burnished orange-gold foliage (x=1260..1600, y=0..280)
      [[1265, 0], [1600, 0], [1600, 265], [1485, 290], [1375, 255], [1295, 200], [1340, 135], [1265, 85]],
    ];
    for (const poly of canopyPolys) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(poly[0][0], poly[0][1]);
      for (let i = 1; i < poly.length; i++) {
        const prev = poly[i - 1], cur = poly[i];
        ctx.quadraticCurveTo(prev[0] + (r() - 0.5) * 24, prev[1] + (r() - 0.5) * 24, cur[0], cur[1]);
      }
      ctx.closePath();
      const fg = ctx.createLinearGradient(0, 10, 0, 285);
      fg.addColorStop(0.0, '#ffe038');
      fg.addColorStop(0.45, '#ff9c0e');
      fg.addColorStop(0.85, '#d94808');
      fg.addColorStop(1.0, '#782206');
      ctx.fillStyle = fg;
      ctx.fill();
      ctx.clip();
      // Gleaming burnished gold-leaf highlights & painterly fiery strokes inside the jagged foliage!
      for (let k = 0; k < 55; k++) {
        const bx = poly[0][0] + r() * 440;
        const by = r() * 270;
        brushDab(ctx, bx, by, 18 + r() * 46, 8 + r() * 20, (r() - 0.5) * 1.4,
          r() > 0.35 ? '#ffd830' : '#ff680a', 0.42);
      }
      ctx.restore();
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
    drawGnarledLimb([[275, 760], [295, 560], [260, 340], [185, 195], [115, 85]], 52, 14);
    drawGnarledLimb([[268, 340], [340, 230], [385, 120], [420, 30]], 28, 10);
    drawGnarledLimb([[1200, 760], [1180, 520], [1205, 320], [1120, 165], [1030, 50]], 58, 14);
    drawGnarledLimb([[1195, 320], [1290, 210], [1390, 120], [1480, 45]], 32, 10);
    drawGnarledLimb([[1155, 380], [1055, 315], [985, 245]], 22, 8);

    // ---- Delicate Horizontal Band of Shimmering Vertical Festival Lanterns & Reflections (y=265..360) ----
    const lanternColors = ['#ff3b14', '#ffbe1c', '#f5e4c8', '#2a785e', '#ff7b14', '#e8c454'];
    for (let x = 20; x < 1580; x += 13 + Math.floor(r() * 11)) {
      if (x > 610 && x < 815) continue;
      if (r() < 0.2) continue;
      const lh = 46 + r() * 58;
      const ly = 268 + (r() - 0.5) * 22;
      ctx.fillStyle = lanternColors[Math.floor(r() * lanternColors.length)];
      ctx.globalAlpha = 0.78 + r() * 0.2;
      ctx.fillRect(x, ly, 6 + r() * 8, lh);
      ctx.globalAlpha = 0.3;
      ctx.fillRect(x - 1, ly + lh, 8 + r() * 8, lh * 0.7);
    }
    ctx.globalAlpha = 1.0;

    // ---- Iconic Golden Multi-Tiered Turtle Tower (Tháp Rùa) Aligned at u=0.44, v=0.08..0.38! ----
    const tx = 708;
    const lakeG = ctx.createRadialGradient(tx, 395, 20, tx, 415, 185);
    lakeG.addColorStop(0, 'rgba(232, 148, 22, 0.85)');
    lakeG.addColorStop(0.55, 'rgba(138, 48, 12, 0.55)');
    lakeG.addColorStop(1, 'rgba(42, 16, 8, 0)');
    ctx.fillStyle = lakeG;
    ctx.fillRect(tx - 210, 315, 420, 260);

    const baseG = ctx.createLinearGradient(tx - 95, 320, tx + 95, 405);
    baseG.addColorStop(0, '#8c3b10');
    baseG.addColorStop(0.5, '#e89d1c');
    baseG.addColorStop(1, '#5e220a');
    ctx.fillStyle = baseG;
    ctx.beginPath(); ctx.roundRect(tx - 100, 325, 200, 82, 16); ctx.fill();

    const drawTier = (y, w, h, arches) => {
      const g = ctx.createLinearGradient(tx - w * 0.5, y, tx + w * 0.5, y + h);
      g.addColorStop(0, '#e8a21c');
      g.addColorStop(0.5, '#ffcf38');
      g.addColorStop(1, '#c97810');
      ctx.fillStyle = g;
      ctx.fillRect(tx - w * 0.5, y, w, h);
      ctx.fillStyle = '#a85210';
      ctx.fillRect(tx - w * 0.56, y - 7, w * 1.12, 10);
      for (let i = 0; i < arches; i++) {
        const ax = tx + (i - (arches - 1) / 2) * (w / (arches + 0.35));
        ctx.fillStyle = '#4a2e18';
        ctx.beginPath();
        ctx.moveTo(ax - 14, y + h - 4);
        ctx.lineTo(ax - 14, y + 20);
        ctx.quadraticCurveTo(ax, y + 4, ax + 14, y + 20);
        ctx.lineTo(ax + 14, y + h - 4);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(255, 198, 56, 0.34)';
        ctx.fillRect(ax - 6, y + 20, 12, h - 28);
      }
    };
    drawTier(242, 162, 86, 3);
    drawTier(172, 122, 70, 3);
    drawTier(118, 84, 54, 2);

    ctx.fillStyle = '#e5a422';
    ctx.beginPath(); ctx.moveTo(tx - 46, 116); ctx.quadraticCurveTo(tx, 84, tx + 46, 116); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#d93224';
    ctx.beginPath(); ctx.arc(tx, 68, 18, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffd942';
    ctx.beginPath(); ctx.arc(tx, 68, 9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e54238';
    ctx.beginPath();
    ctx.moveTo(tx - 8, 36); ctx.quadraticCurveTo(tx + 18, 26, tx + 40, 34);
    ctx.lineTo(tx + 36, 8); ctx.quadraticCurveTo(tx + 16, 2, tx - 8, 10); ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffd942';
    ctx.beginPath(); ctx.arc(tx + 14, 22, 5, 0, Math.PI * 2); ctx.fill();

    // ---- Dense Organic Overlapping Midground Festival Crowd Painted Right Beneath Lanterns ----
    const midPalettes = [
      ['#e07e28', '#ffd26b'], ['#36505c', '#6e8c99'], ['#ebb4a4', '#fff0e8'],
      ['#cc4624', '#ff8e66'], ['#d4982c', '#ffe078'], ['#4a3428', '#8a6850'],
      ['#f2dfd4', '#ffffff'], ['#2b3e47', '#5a7885'],
    ];
    for (let row = 0; row < 2; row++) {
      const count = row === 0 ? 32 : 24;
      for (let i = 0; i < count; i++) {
        const mx = 20 + r() * 1560;
        const my = (row === 0 ? 378 : 445) + (r() - 0.5) * 42;
        const sc = (row === 0 ? 0.85 : 1.08) + r() * 0.26;
        const tilt = (r() - 0.5) * 0.18;
        const [cBase, cHi] = midPalettes[Math.floor(r() * midPalettes.length)];
        ctx.save();
        ctx.translate(mx, my);
        ctx.rotate(tilt);
        // Loose impressionist torso & shoulder brushstrokes (no uniform picket-fence rectangles!)
        ctx.fillStyle = cBase;
        ctx.globalAlpha = 0.78 + r() * 0.16;
        ctx.beginPath();
        ctx.moveTo(-26 * sc, 24 * sc);
        ctx.quadraticCurveTo(0, 10 * sc, 28 * sc, 26 * sc);
        ctx.lineTo(36 * sc, 155 * sc);
        ctx.lineTo(-34 * sc, 155 * sc);
        ctx.closePath();
        ctx.fill();
        brushDab(ctx, -4 * sc, 66 * sc, 15 * sc, 36 * sc, (r() - 0.5) * 0.4, cHi, 0.34);
        brushDab(ctx, 10 * sc, 92 * sc, 12 * sc, 30 * sc, (r() - 0.5) * 0.4, '#24120a', 0.25);
        // Warm ochre lacquer head & dark hair
        ctx.globalAlpha = 0.92;
        ctx.fillStyle = '#dfa05c';
        ctx.beginPath(); ctx.ellipse(0, 0, 12.5 * sc, 16 * sc, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#1c120d';
        ctx.beginPath(); ctx.arc(0, -5 * sc, 13.5 * sc, Math.PI, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
    }
    // Warm crimson-amber ground haze blending crowd bottoms into the lacquered plaza
    const crowdBlend = ctx.createLinearGradient(0, 500, 0, 700);
    crowdBlend.addColorStop(0, 'rgba(65, 22, 10, 0)');
    crowdBlend.addColorStop(1, 'rgba(92, 28, 10, 0.58)');
    ctx.fillStyle = crowdBlend;
    ctx.fillRect(0, 500, 1600, 200);
    ctx.globalAlpha = 1.0;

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

    // Natural expressive asymmetrical poses (relaxed arms, sculpted necks, NO stiff bowling-pin cutouts!)
    const lean = (opts.seed % 2 === 0 ? 1 : -1) * 8;
    const armTiltL = (opts.seed % 3) * 14 - 10;
    const armTiltR = ((opts.seed + 1) % 3) * 16 - 12;

    if (opts.aoDai) {
      // Sweeping graceful Vietnamese Áo Dài in motion (flowing skirt panel!)
      const sway = opts.sway || (opts.seed % 2 === 0 ? 0.7 : -0.5);
      drawBristleShape(() => {
        ctx.beginPath();
        ctx.moveTo(106 + lean * 0.3, 126);
        ctx.quadraticCurveTo(140 + lean * 0.3, 114, 174 + lean * 0.3, 128);
        ctx.bezierCurveTo(186, 215, 192 + sway * 24, 330, 234 + sway * 36, 496);
        ctx.quadraticCurveTo(146 + sway * 18, 522, 54 + sway * 10, 498);
        ctx.bezierCurveTo(78, 345, 90, 222, 106 + lean * 0.3, 126);
        ctx.closePath();
      }, opts.top, opts.hi, opts.sh);

      // Relaxed draped sleeves
      drawBristleShape(() => {
        ctx.beginPath();
        ctx.moveTo(108, 134); ctx.quadraticCurveTo(72, 198, 62 + armTiltL, 268);
        ctx.lineTo(84 + armTiltL, 274); ctx.quadraticCurveTo(96, 218, 120, 184); ctx.closePath();
      }, opts.top, opts.hi, opts.sh);
      drawBristleShape(() => {
        ctx.beginPath();
        ctx.moveTo(170, 134); ctx.quadraticCurveTo(206, 198, 216 + armTiltR, 262);
        ctx.lineTo(194 + armTiltR, 270); ctx.quadraticCurveTo(182, 214, 160, 184); ctx.closePath();
      }, opts.top, opts.hi, opts.sh);
    } else {
      // Striding trousers with expressive painted fold shading
      drawBristleShape(() => {
        ctx.beginPath();
        ctx.moveTo(92, 282); ctx.lineTo(66, 514); ctx.lineTo(124, 518);
        ctx.lineTo(140, 366); ctx.lineTo(154, 518); ctx.lineTo(212, 506); ctx.lineTo(186, 282); ctx.closePath();
      }, opts.leg, '#6e645a', '#140c09');

      // Shirt / work jacket with natural broad slumped shoulders & curved relaxed sleeves
      drawBristleShape(() => {
        ctx.beginPath();
        ctx.moveTo(92, 132); ctx.quadraticCurveTo(140, 114, 188, 132);
        ctx.quadraticCurveTo(216, 196, 220 + armTiltR * 0.5, 262);
        ctx.lineTo(192 + armTiltR * 0.4, 270); ctx.lineTo(182, 212);
        ctx.lineTo(188, 316); ctx.lineTo(92, 316); ctx.lineTo(96, 212);
        ctx.lineTo(84 + armTiltL * 0.4, 270);
        ctx.quadraticCurveTo(64, 262, 58 + armTiltL * 0.5, 256);
        ctx.closePath();
      }, opts.top, opts.hi, opts.sh);
    }

    // Painterly neck connecting head organically to collar (NO floating lollipop heads!)
    ctx.fillStyle = '#c48446';
    ctx.fillRect(126 + lean * 0.3, 102, 28, 30);

    // Painterly hands
    brushDab(ctx, 70 + armTiltL * 0.6, 276, 10, 13, 0.2, '#dfa262', 0.9);
    brushDab(ctx, 208 + armTiltR * 0.6, 272, 10, 13, -0.2, '#dfa262', 0.9);

    // Natural painterly head (soft ochre-peach skin, warm brow/cheek modeling, subtle dark hair!)
    const hx = 140 + lean * 0.35;
    const hg = ctx.createRadialGradient(hx - 6, 76, 5, hx, 84, 34);
    hg.addColorStop(0, '#f2bd78');
    hg.addColorStop(0.65, '#c98846');
    hg.addColorStop(1, '#5e3214');
    ctx.fillStyle = hg;
    ctx.beginPath(); ctx.ellipse(hx, 84, 24, 30, lean * 0.008, 0, Math.PI * 2); ctx.fill();

    // Swept dark lacquer hair or peaked work cap
    ctx.fillStyle = opts.cap ? '#2f4954' : '#1c120d';
    ctx.beginPath();
    if (opts.backView) {
      ctx.ellipse(hx, 82, 25, 28, 0, 0, Math.PI * 2);
    } else {
      ctx.arc(hx, 72, 26, Math.PI * 0.94, Math.PI * 2.06);
      ctx.quadraticCurveTo(hx, 60, hx - 25, 74);
    }
    ctx.fill();
    if (opts.cap) {
      ctx.fillStyle = '#233842';
      ctx.beginPath(); ctx.ellipse(hx + 5, 60, 30, 9, -0.08, 0, Math.PI * 2); ctx.fill();
    }

    // Subtle painterly Impressionist facial suggestion
    if (!opts.backView) {
      ctx.strokeStyle = 'rgba(42, 22, 12, 0.72)';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(hx - 12, 80); ctx.lineTo(hx - 5, 79);
      ctx.moveTo(hx + 5, 79); ctx.lineTo(hx + 12, 80);
      ctx.moveTo(hx, 80); ctx.lineTo(hx - 1, 93);
      ctx.moveTo(hx - 5, 101); ctx.lineTo(hx + 5, 101);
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
    // Taller naturalistic human scale so the bustling crowd fills v=0.34..1.00 seamlessly up to Turtle Tower!
    const h = (opts.scale || 1.0) * 4.35;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(h * 0.48, h), mat);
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
