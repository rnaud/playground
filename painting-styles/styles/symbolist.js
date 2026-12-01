import * as THREE from 'three';
import {
  GLSL_NOISE,
  PainterlyPipeline,
  makeCraquelureTexture,
  makeFbmTexture,
  makeGoldLeafTexture,
  mulberry32,
} from '../lib/common.js';

/**
 * Gustave Moreau Symbolist Jeweled Oil Impasto — "Sanctum of Radiance"
 * Rebuilt as a lush, hyper-ornate multi-layered 3D Symbolist oil diorama matching
 * Gustave Moreau's "Jupiter and Semele" (1895):
 * - Cracked cerulean-cobalt oil sky with wispy clouds & glowing botanical dandelion starbursts
 * - Towering encrusted Hindu/Byzantine baroque temple architecture (scalloped domed baldachin,
 *   flanking lapis-and-bronze carved columns, jewel-encrusted pedestals, embroidered stairways)
 * - Blazing ragged crimson-and-gold sunburst crown behind Jupiter's head
 * - Classical chiaroscuro oil-painted central tableau: enthroned Jupiter in jeweled filigree armor
 *   holding a white lily & resting on an ornate scrolled lyre beside a haloed flame-bearer,
 *   radiant alabaster Semele draped across his lap with flowing golden hair & crimson-winged Eros,
 *   coiled emerald Ouroboros serpent, and lush botanical garlands
 * - Custom gilded-impasto specular/relief GLSL shader so orbiting in 3D makes jewels & gold gleam!
 */
export function createDemo(api) {
  const { renderer, input, audio, setStatus, captureMode } = api;
  const rand = mulberry32(1895);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#3b7ec2');

  const camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.2, 150);
  camera.position.set(0, 0.1, 15.2);

  const fbmTex = makeFbmTexture(256, 1895);
  const goldTex = makeGoldLeafTexture(512, 95);
  const crackTex = makeCraquelureTexture(512, 36, 404);
  const sharedTime = { value: 0 };
  const radianceUniform = { value: 0.48 };

  /* ---- Gilded Impasto Specular Shader (Makes Painted Filigree & Jewels Gleam in 3D!) ---- */
  function makeImpastoLayerMat(paintTex, glintStrength = 0.45) {
    return new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uPaint: { value: paintTex },
        uGoldTex: { value: goldTex },
        uFbm: { value: fbmTex },
        uGlint: { value: glintStrength },
        uTime: sharedTime,
        uRadiance: radianceUniform,
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uPaint;
        uniform sampler2D uGoldTex;
        uniform sampler2D uFbm;
        uniform float uGlint;
        uniform float uTime;
        uniform float uRadiance;
        varying vec2 vUv;
        varying vec3 vWorldPos;

        void main() {
          vec4 s = texture2D(uPaint, vUv);
          if (s.a < 0.08) discard;

          vec3 V = normalize(cameraPosition - vWorldPos);
          vec4 leaf = texture2D(uGoldTex, vWorldPos.xy * 0.45);
          vec4 n = texture2D(uFbm, vWorldPos.xy * 0.9);

          // View-dependent metallic gold filigree shimmer + subtle impasto texture!
          float goldness = smoothstep(0.15, 0.65, s.r - s.b * 0.65) * smoothstep(0.25, 0.85, s.r);
          float angleGlint = pow(max(0.0, sin(V.x * 5.0 + vWorldPos.x * 0.9 + leaf.r * 5.0)), 4.0);
          vec3 col = s.rgb + vec3(1.0, 0.84, 0.42) * goldness * angleGlint * uGlint * (0.4 + uRadiance * 0.45);

          // Warm impasto brushstroke micro-relief
          col *= (0.93 + 0.14 * n.r);

          gl_FragColor = vec4(col, s.a);
        }
      `,
    });
  }

  /* ---- Layer 0: Cracked Cerulean-Cobalt Oil Sky ---- */
  const skyPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(36, 22),
    new THREE.ShaderMaterial({
      uniforms: { uTime: sharedTime, uFbm: { value: fbmTex }, uCrack: { value: crackTex }, uRadiance: radianceUniform },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform sampler2D uFbm;
        uniform sampler2D uCrack;
        uniform float uRadiance;
        varying vec2 vUv;
        void main() {
          vec4 n1 = texture2D(uFbm, vUv * vec2(2.8, 2.2) + vec2(uTime * 0.003, 0.0));
          vec4 n2 = texture2D(uFbm, vUv * vec2(7.0, 5.0));
          float crack = texture2D(uCrack, vUv * 2.8).r;

          vec3 deepCerulean = vec3(0.24, 0.48, 0.78);
          vec3 brightSky = vec3(0.56, 0.78, 0.94);
          vec3 col = mix(brightSky, deepCerulean, smoothstep(0.15, 0.95, vUv.y + (n1.r - 0.5) * 0.2));
          // Wispy painterly oil sky clouds
          float cloud = smoothstep(0.42, 0.78, n1.g * 0.6 + n2.r * 0.4);
          col = mix(col, vec3(0.84, 0.9, 0.96), cloud * 0.38);
          // Fine aged oil craquelure across the blue sky
          col = mix(col, col * 0.62, crack * 0.34);

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
  );
  skyPlane.position.set(0, 0, -6.0);
  scene.add(skyPlane);

  /* ---- Helper: Tonal Gilded Filigree Relief & Delicate Pearl-Gold Impasto (NO Rainbow Confetti!) ---- */
  function encrustArea(ctx, x, y, w, h, r, count = 260) {
    // Rich tonal antique-gold, burnished ochre, pearl & warm-bronze relief carving!
    const tones = ['#d9ad54', '#f2d488', '#8c6228', '#543518', '#e8c47a', '#b5843c'];
    for (let i = 0; i < count; i++) {
      const gx = x + r() * w;
      const gy = y + r() * h;
      const rad = 1.4 + r() * 4.5;
      ctx.fillStyle = tones[Math.floor(r() * tones.length)];
      ctx.globalAlpha = 0.25 + r() * 0.35;
      ctx.beginPath(); ctx.ellipse(gx, gy, rad, rad * (0.5 + r() * 0.8), r() * Math.PI, 0, Math.PI * 2); ctx.fill();
    }
    // Fine carved arabesque arch filigree lines
    ctx.strokeStyle = 'rgba(248, 218, 138, 0.32)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < Math.floor(count * 0.28); i++) {
      const gx = x + r() * w;
      const gy = y + r() * h;
      ctx.beginPath(); ctx.arc(gx, gy, 5 + r() * 14, Math.PI, Math.PI * 2); ctx.stroke();
    }
    ctx.globalAlpha = 1.0;
  }

  /* ---- Layer 1: Ornate Carved Temple Baldachin, Spires & Flanking Dark Lapis Columns ---- */
  function makeTempleArchTex() {
    const r = mulberry32(896);
    const c = document.createElement('canvas');
    c.width = 1280;
    c.height = 960;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 1280, 960);

    // 1. Far-left & far-right towering weathered carved bronze & lapis temple piers!
    for (const [sx, wCol] of [[0, 145], [1135, 145]]) {
      const cg = ctx.createLinearGradient(sx, 0, sx + wCol, 0);
      cg.addColorStop(0, '#1e2438');
      cg.addColorStop(0.5, '#3b4a62');
      cg.addColorStop(1, '#4f3a26');
      ctx.fillStyle = cg;
      ctx.fillRect(sx, 0, wCol, 960);
      // Carved column niches & warm gilded cornice ledges
      for (let y = 30; y < 920; y += 72) {
        ctx.fillStyle = 'rgba(186, 138, 66, 0.45)';
        ctx.fillRect(sx + 8, y, wCol - 16, 14);
        ctx.strokeStyle = 'rgba(24, 16, 12, 0.65)';
        ctx.lineWidth = 3;
        ctx.strokeRect(sx + 14, y + 18, wCol - 28, 42);
      }
      encrustArea(ctx, sx + 10, 0, wCol - 20, 960, r, 180);
    }

    // 2. Monumental Domed Rose-Gold & Bronze Filigree Arch Behind Jupiter!
    const cx = 640;
    const archG = ctx.createRadialGradient(cx, 320, 110, cx, 320, 310);
    archG.addColorStop(0, '#2e221e');
    archG.addColorStop(0.58, '#4a3228');
    archG.addColorStop(0.75, '#b87664');
    archG.addColorStop(0.92, '#d49d72');
    archG.addColorStop(1, '#5e3528');
    ctx.fillStyle = archG;
    ctx.beginPath();
    ctx.arc(cx, 330, 295, Math.PI, Math.PI * 2);
    ctx.lineTo(cx + 295, 760);
    ctx.lineTo(cx - 295, 760);
    ctx.closePath();
    ctx.fill();

    // Intricate concentric scalloped filigree rings around the grand dome arch
    for (let rad = 215; rad <= 290; rad += 18) {
      ctx.strokeStyle = rad % 36 === 0 ? 'rgba(250, 214, 134, 0.72)' : 'rgba(62, 30, 22, 0.68)';
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(cx, 330, rad, Math.PI, Math.PI * 2); ctx.stroke();
    }
    // Scalloped baroque cresting along outer arch perimeter
    for (let i = 0; i <= 26; i++) {
      const a = Math.PI + (i / 26) * Math.PI;
      const px = cx + Math.cos(a) * 298;
      const py = 330 + Math.sin(a) * 298;
      ctx.fillStyle = '#cf8f6e';
      ctx.beginPath(); ctx.arc(px, py, 12, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fce098';
      ctx.beginPath(); ctx.arc(px, py, 4, 0, Math.PI * 2); ctx.fill();
    }

    // 3. Symmetrical Stepped Hindu/Byzantine Temple Turrets Flanking the Throne!
    for (const side of [-1, 1]) {
      const tx = cx + side * 345;
      const tg = ctx.createLinearGradient(tx - 95, 220, tx + 95, 760);
      tg.addColorStop(0, '#6b4728');
      tg.addColorStop(0.5, '#9e703c');
      tg.addColorStop(1, '#362114');
      ctx.fillStyle = tg;
      ctx.fillRect(tx - 92, 315, 184, 440);
      // Tiered baroque cupola spire
      for (let tier = 0; tier < 4; tier++) {
        const tw = 156 - tier * 30;
        const ty = 290 - tier * 34;
        ctx.fillStyle = tier % 2 === 0 ? '#a87842' : '#634124';
        ctx.beginPath(); ctx.roundRect(tx - tw * 0.5, ty, tw, 36, 10); ctx.fill();
        ctx.strokeStyle = '#f5d282'; ctx.lineWidth = 2; ctx.stroke();
      }
      encrustArea(ctx, tx - 86, 320, 172, 420, r, 150);
    }

    // 4. Lower Grand Embroidered Tapestry Steps & Flanking Jewel-Studded Baroque Pedestals!
    const stepG = ctx.createLinearGradient(360, 720, 920, 960);
    stepG.addColorStop(0, '#a67b3c');
    stepG.addColorStop(0.5, '#6e4e26');
    stepG.addColorStop(1, '#3b2814');
    ctx.fillStyle = stepG;
    ctx.fillRect(360, 740, 560, 220);

    // Cascading sapphire-blue & pearl-beaded stair draperies!
    for (const side of [-1, 1]) {
      ctx.fillStyle = '#2d689e';
      ctx.beginPath();
      ctx.moveTo(cx + side * 95, 755);
      ctx.lineTo(cx + side * 215, 960);
      ctx.lineTo(cx + side * 145, 960);
      ctx.lineTo(cx + side * 65, 755);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#fae6a8';
      ctx.lineWidth = 5;
      ctx.setLineDash([6, 8]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Ornate jewel-studded lower corner pedestals!
    for (const px of [125, 925]) {
      const pg = ctx.createLinearGradient(px, 680, px + 230, 960);
      pg.addColorStop(0, '#c79644');
      pg.addColorStop(0.5, '#7a5224');
      pg.addColorStop(1, '#3b2412');
      ctx.fillStyle = pg;
      ctx.fillRect(px, 720, 230, 240);
      // Row of large ruby, emerald & sapphire cabochons set in gold bezels!
      for (let j = 0; j < 5; j++) {
        const jx = px + 24 + j * 46;
        ctx.fillStyle = '#fce08b';
        ctx.beginPath(); ctx.arc(jx, 768, 15, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = j % 2 === 0 ? '#b81d24' : '#1b8560';
        ctx.beginPath(); ctx.arc(jx, 768, 10, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#fff5d4';
        ctx.beginPath(); ctx.arc(jx - 3, 765, 3, 0, Math.PI * 2); ctx.fill();
      }
      encrustArea(ctx, px + 8, 725, 214, 225, r, 190);
    }

    // Lush Symbolist Botanicals: White Lilies & Crimson Blossoms rising from right & left lower pedestals!
    const drawBotanicalCluster = (bx, by) => {
      for (let i = 0; i < 16; i++) {
        const a = -Math.PI * 0.9 + (i / 15) * Math.PI * 0.8;
        const len = 32 + r() * 48;
        ctx.fillStyle = '#2b5e36';
        ctx.save(); ctx.translate(bx, by); ctx.rotate(a);
        ctx.beginPath(); ctx.ellipse(len * 0.5, 0, len * 0.5, 9, 0, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
      for (let f = 0; f < 5; f++) {
        const fx = bx + (r() - 0.5) * 95;
        const fy = by - 25 - r() * 75;
        for (let p = 0; p < 6; p++) {
          const a = (p / 6) * Math.PI * 2;
          ctx.fillStyle = f < 3 ? '#f7ecd4' : '#c92e2e';
          ctx.beginPath(); ctx.ellipse(fx + Math.cos(a) * 14, fy + Math.sin(a) * 14, 13, 6, a, 0, Math.PI * 2); ctx.fill();
        }
        ctx.fillStyle = '#e5b038';
        ctx.beginPath(); ctx.arc(fx, fy, 6, 0, Math.PI * 2); ctx.fill();
      }
    };
    drawBotanicalCluster(955, 675);
    drawBotanicalCluster(295, 695);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  const templeLayer = new THREE.Mesh(
    new THREE.PlaneGeometry(23.2, 13.6),
    makeImpastoLayerMat(makeTempleArchTex(), 0.55)
  );
  templeLayer.position.set(0, -0.15, -2.4);
  scene.add(templeLayer);

  /* ---- Layer 2: Blazing Crimson & Pale-Gold Spiky Sunburst Radiance Behind Jupiter's Head ---- */
  const sunburst = new THREE.Mesh(
    new THREE.PlaneGeometry(6.8, 6.8),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uTime: sharedTime, uRadiance: radianceUniform },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
      `,
      fragmentShader: /* glsl */ `
        ${GLSL_NOISE}
        uniform float uTime;
        uniform float uRadiance;
        varying vec2 vUv;
        void main() {
          vec2 p = vUv * 2.0 - 1.0;
          float r = length(p);
          float ang = atan(p.y, p.x);

          // Ragged hand-painted crimson & cream-gold spiky flames (tallest straight up like Painting 2!)
          float r1 = pow(abs(sin(ang * 11.0 + uTime * 0.14)), 2.4);
          float r2 = pow(abs(sin(ang * 19.0 - uTime * 0.1 + 0.8)), 3.2);
          float upBoost = smoothstep(-0.1, 1.0, p.y) * 0.28;
          float rayLen = 0.36 + (r1 * 0.35 + r2 * 0.22) * (0.76 + uRadiance * 0.28) + upBoost;

          float mask = smoothstep(rayLen + 0.06, rayLen - 0.12, r);
          float core = exp(-r * 3.0);

          vec3 crimson = vec3(0.92, 0.17, 0.14);
          vec3 vermilion = vec3(0.98, 0.38, 0.22);
          vec3 paleGold = vec3(1.0, 0.92, 0.62);

          vec3 col = mix(crimson, vermilion, smoothstep(0.15, 0.72, r2));
          col = mix(col, paleGold, clamp(core * 1.1 + pow(r1 * r2, 1.4) * 0.65, 0.0, 1.0));

          float alpha = clamp(mask * 0.92 + core * 0.75, 0.0, 1.0) * smoothstep(1.0, 0.78, r);
          if (alpha < 0.02) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `,
    })
  );
  sunburst.position.set(0, 2.32, -1.6);
  scene.add(sunburst);

  /* ---- Layer 3: Classical Academic Chiaroscuro Oil-Painted Central Tableau (Jupiter, Semele, Lyre, Serpent!) ---- */
  function makeMasterTableauTex() {
    const r = mulberry32(1899);
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 1280;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 1024, 1280);

    const cx = 512;

    // 1. Flowing Gilded Imperial Mantle & Jeweled Tapestry Robes of Enthroned Jupiter
    const mantleG = ctx.createLinearGradient(250, 340, 770, 1180);
    mantleG.addColorStop(0, '#c79642');
    mantleG.addColorStop(0.45, '#8c5e24');
    mantleG.addColorStop(0.85, '#4f3216');
    mantleG.addColorStop(1, '#291a0d');
    ctx.fillStyle = mantleG;
    ctx.beginPath();
    ctx.moveTo(395, 360);
    ctx.quadraticCurveTo(512, 330, 630, 360);
    ctx.bezierCurveTo(690, 560, 725, 860, 760, 1140);
    ctx.lineTo(290, 1140);
    ctx.bezierCurveTo(325, 860, 355, 560, 395, 360);
    ctx.closePath();
    ctx.fill();

    // Richly embroidered golden filigree & jewel-encrusted breastplate/cuirass!
    const cuirassG = ctx.createRadialGradient(cx, 500, 25, cx, 530, 185);
    cuirassG.addColorStop(0, '#e5b864');
    cuirassG.addColorStop(0.55, '#a67432');
    cuirassG.addColorStop(1, '#4f3016');
    ctx.fillStyle = cuirassG;
    ctx.beginPath();
    ctx.moveTo(396, 385);
    ctx.lineTo(628, 385);
    ctx.bezierCurveTo(620, 530, 595, 650, 588, 720);
    ctx.lineTo(436, 720);
    ctx.bezierCurveTo(428, 650, 405, 530, 396, 385);
    ctx.closePath();
    ctx.fill();

    // Turquoise-and-gold Byzantine collar necklace & central ruby-emerald pectoral pendant!
    ctx.strokeStyle = '#3c8c80';
    ctx.lineWidth = 24;
    ctx.beginPath(); ctx.arc(cx, 352, 108, 0.25, Math.PI - 0.25); ctx.stroke();
    ctx.strokeStyle = '#fae08e';
    ctx.lineWidth = 5;
    ctx.setLineDash([7, 7]);
    ctx.beginPath(); ctx.arc(cx, 352, 122, 0.2, Math.PI - 0.2); ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#244d5c';
    ctx.strokeStyle = '#fae08e';
    ctx.lineWidth = 6;
    ctx.beginPath(); ctx.ellipse(cx, 466, 26, 32, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    encrustArea(ctx, 415, 395, 195, 315, r, 240);

    // Embroidered purple-rose lotus blossom & green acanthus leaves on Jupiter's torso
    for (let p = -2; p <= 2; p++) {
      ctx.save(); ctx.translate(cx, 628); ctx.rotate(p * 0.25);
      ctx.fillStyle = p === 0 ? '#9e4d72' : '#7a3558';
      ctx.beginPath(); ctx.ellipse(0, -32, 11, 34, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = '#38704a';
    ctx.beginPath(); ctx.ellipse(cx - 42, 636, 32, 11, -0.35, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx + 42, 636, 32, 11, 0.35, 0, Math.PI * 2); ctx.fill();

    // Jupiter's Muscular Classical Arms, White Lily (left) & Ornate Gilded Lyre (right)!
    const armG = ctx.createLinearGradient(310, 420, 420, 560);
    armG.addColorStop(0, '#e3b07c'); armG.addColorStop(1, '#8c5a34');
    ctx.fillStyle = armG;
    ctx.beginPath(); ctx.ellipse(382, 462, 30, 82, 0.28, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(655, 468, 32, 85, -0.42, 0, Math.PI * 2); ctx.fill();

    // White symbolic lily held delicately in Jupiter's right hand
    ctx.strokeStyle = '#d9c896'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(372, 440); ctx.lineTo(356, 322); ctx.stroke();
    for (let p = 0; p < 5; p++) {
      const a = -Math.PI * 0.9 + p * 0.42;
      ctx.fillStyle = '#faf3e4';
      ctx.beginPath(); ctx.ellipse(356 + Math.cos(a) * 18, 316 + Math.sin(a) * 18, 22, 8, a, 0, Math.PI * 2); ctx.fill();
    }

    // Little haloed crimson-flame spirit standing behind Jupiter's left shoulder (painted classical portrait + starry halo!)
    ctx.save();
    ctx.translate(658, 368);
    ctx.strokeStyle = '#f5d27a'; ctx.lineWidth = 4;
    ctx.setLineDash([5, 5]);
    ctx.beginPath(); ctx.arc(0, 0, 56, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    const haloG = ctx.createRadialGradient(0, 0, 12, 0, 0, 52);
    haloG.addColorStop(0, '#5a3a22'); haloG.addColorStop(0.75, '#a87c3e'); haloG.addColorStop(1, 'rgba(245,210,122,0)');
    ctx.fillStyle = haloG;
    ctx.beginPath(); ctx.arc(0, 0, 52, 0, Math.PI * 2); ctx.fill();
    // Hair + delicate 3/4 classical maiden face
    ctx.fillStyle = '#2e1b12';
    ctx.beginPath(); ctx.ellipse(0, 6, 30, 34, -0.1, 0, Math.PI * 2); ctx.fill();
    const mFace = ctx.createRadialGradient(-4, 4, 3, 0, 8, 24);
    mFace.addColorStop(0, '#f2cc9d'); mFace.addColorStop(1, '#9e6b44');
    ctx.fillStyle = mFace;
    ctx.beginPath(); ctx.ellipse(-2, 10, 19, 24, -0.12, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#2b1810';
    ctx.beginPath(); ctx.arc(-9, 8, 2.2, 0, Math.PI * 2); ctx.arc(4, 7, 2.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#99483b';
    ctx.beginPath(); ctx.ellipse(-3, 21, 5, 2, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    // Glowing crimson taper flame in her hand!
    const flG = ctx.createRadialGradient(738, 362, 4, 738, 362, 34);
    flG.addColorStop(0, '#fff0b0'); flG.addColorStop(0.5, '#ff4524'); flG.addColorStop(1, 'rgba(220,30,18,0)');
    ctx.fillStyle = flG;
    ctx.beginPath(); ctx.ellipse(738, 362, 16, 44, 0, 0, Math.PI * 2); ctx.fill();

    // Ornate Ivory, Crimson & Gold Carved Lyre on right side with Jupiter's draped hand resting atop!
    ctx.save();
    ctx.translate(712, 545);
    ctx.strokeStyle = '#efe2c4';
    ctx.lineWidth = 24;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-66, -110); ctx.bezierCurveTo(-112, 30, -84, 130, 0, 145);
    ctx.bezierCurveTo(84, 130, 112, 30, 66, -110);
    ctx.stroke();
    ctx.strokeStyle = '#c43224';
    ctx.lineWidth = 6;
    ctx.stroke();
    // Carved scroll flourishes & jewel base on lyre
    ctx.fillStyle = '#3c8c80';
    ctx.beginPath(); ctx.ellipse(0, 148, 38, 18, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fae08e';
    ctx.lineWidth = 2.6;
    for (let s = -2; s <= 2; s++) {
      ctx.beginPath(); ctx.moveTo(s * 14, -95); ctx.lineTo(s * 12, 118); ctx.stroke();
    }
    ctx.restore();

    // 2. Classical Sculpted Chiaroscuro Head of Enthroned Jupiter (Lush Flowing Hair & Renaissance Modeling!)
    // Rich shoulder-length dark-chestnut wavy locks framing face & shoulders
    ctx.fillStyle = '#24150e';
    ctx.beginPath();
    ctx.moveTo(cx - 86, 368);
    ctx.bezierCurveTo(cx - 104, 290, cx - 96, 178, cx, 164);
    ctx.bezierCurveTo(cx + 96, 178, cx + 104, 290, cx + 86, 368);
    ctx.quadraticCurveTo(cx, 345, cx - 86, 368);
    ctx.closePath();
    ctx.fill();
    // Painterly auburn highlights in wavy hair locks
    ctx.strokeStyle = 'rgba(138, 86, 48, 0.45)';
    ctx.lineWidth = 5;
    for (let h = -3; h <= 3; h++) {
      ctx.beginPath();
      ctx.moveTo(cx + h * 24, 190);
      ctx.quadraticCurveTo(cx + h * 30, 270, cx + h * 24, 346);
      ctx.stroke();
    }
    // Jeweled pearl-and-gold diadem crown
    ctx.strokeStyle = '#e5bd6c'; ctx.lineWidth = 5;
    ctx.setLineDash([4, 6]);
    ctx.beginPath(); ctx.arc(cx, 240, 74, Math.PI * 1.06, Math.PI * 1.94); ctx.stroke();
    ctx.setLineDash([]);

    // Strong classical neck with soft shadow under chin
    const neckG = ctx.createLinearGradient(cx - 38, 296, cx + 38, 376);
    neckG.addColorStop(0, '#965d38'); neckG.addColorStop(0.45, '#e2ae78'); neckG.addColorStop(1, '#5e341a');
    ctx.fillStyle = neckG;
    ctx.fillRect(cx - 34, 296, 68, 82);
    const chinSh = ctx.createRadialGradient(cx, 326, 6, cx, 326, 38);
    chinSh.addColorStop(0, 'rgba(38, 18, 10, 0.62)'); chinSh.addColorStop(1, 'rgba(38, 18, 10, 0)');
    ctx.fillStyle = chinSh;
    ctx.beginPath(); ctx.ellipse(cx, 330, 38, 18, 0, 0, Math.PI * 2); ctx.fill();

    // Sculpted Renaissance chiaroscuro face (broader natural cheekbones & jaw!)
    const fG = ctx.createRadialGradient(cx - 8, 242, 10, cx, 256, 78);
    fG.addColorStop(0, '#f4c898');
    fG.addColorStop(0.52, '#cd9260');
    fG.addColorStop(0.86, '#7a492a');
    fG.addColorStop(1, '#442414');
    ctx.fillStyle = fG;
    ctx.beginPath();
    ctx.moveTo(cx - 58, 222);
    ctx.bezierCurveTo(cx - 60, 174, cx + 60, 174, cx + 58, 222);
    ctx.bezierCurveTo(cx + 56, 286, cx + 28, 324, cx, 328);
    ctx.bezierCurveTo(cx - 28, 324, cx - 56, 286, cx - 58, 222);
    ctx.closePath();
    ctx.fill();

    // Deep sculptural eye-socket sfumato shading & solemn almond gaze
    ctx.fillStyle = 'rgba(64, 34, 18, 0.45)';
    ctx.beginPath(); ctx.ellipse(cx - 24, 244, 20, 10, 0.08, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx + 24, 244, 20, 10, -0.08, 0, Math.PI * 2); ctx.fill();

    ctx.strokeStyle = '#321a10'; ctx.lineWidth = 3.6; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 42, 236); ctx.quadraticCurveTo(cx - 24, 228, cx - 8, 236);
    ctx.moveTo(cx + 8, 236); ctx.quadraticCurveTo(cx + 24, 228, cx + 42, 236);
    ctx.stroke();

    ctx.fillStyle = '#e5d4be';
    ctx.beginPath(); ctx.ellipse(cx - 23, 245, 11.5, 4.8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx + 23, 245, 11.5, 4.8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#24140c';
    ctx.beginPath(); ctx.arc(cx - 23, 245, 4.4, 0, Math.PI * 2); ctx.arc(cx + 23, 245, 4.4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#24140c'; ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(cx - 23, 247, 11.5, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx + 23, 247, 11.5, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();

    // Sculpted straight nose, warm cheek modeling & full shaded lips
    ctx.fillStyle = 'rgba(250, 218, 178, 0.7)';
    ctx.beginPath(); ctx.moveTo(cx - 3, 240); ctx.lineTo(cx - 6, 274); ctx.lineTo(cx + 2, 274); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(68, 36, 18, 0.5)';
    ctx.beginPath(); ctx.moveTo(cx + 2, 240); ctx.lineTo(cx + 9, 276); ctx.lineTo(cx - 5, 279); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#8a4636';
    ctx.beginPath(); ctx.ellipse(cx, 294, 15, 5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(54, 24, 16, 0.7)'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(cx - 14, 294); ctx.quadraticCurveTo(cx, 296, cx + 14, 294); ctx.stroke();
    // Forehead pearl-and-diamond diadem jewel
    ctx.fillStyle = '#fff2c8';
    ctx.beginPath(); ctx.arc(cx, 206, 6.5, 0, Math.PI * 2); ctx.fill();

    // 3. Radiant Pearlescent Reclining Semele Draped Gracefully Across Jupiter's Lap!
    ctx.save();
    // Dark crimson-feathered winged Eros supporting her from below (wings + curled golden-bronze body!)
    ctx.fillStyle = '#7c1e1a';
    ctx.beginPath(); ctx.moveTo(260, 820); ctx.quadraticCurveTo(185, 760, 118, 795); ctx.quadraticCurveTo(165, 855, 260, 860); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(295, 795); ctx.quadraticCurveTo(335, 705, 376, 646); ctx.quadraticCurveTo(372, 728, 326, 818); ctx.closePath(); ctx.fill();
    const erosG = ctx.createRadialGradient(295, 835, 10, 305, 845, 72);
    erosG.addColorStop(0, '#e5b27a'); erosG.addColorStop(1, '#784826');
    ctx.fillStyle = erosG;
    ctx.beginPath(); ctx.ellipse(306, 838, 62, 26, -0.22, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(248, 825, 22, 0, Math.PI * 2); ctx.fill();

    // Flowing wavy golden-blonde hair strands streaming leftward from Semele's head!
    for (let s = 0; s < 16; s++) {
      const sy = 612 + s * 5.5;
      const g = ctx.createLinearGradient(48, sy, 300, sy);
      g.addColorStop(0, 'rgba(232, 198, 128, 0)');
      g.addColorStop(0.45, s % 2 === 0 ? 'rgba(244, 214, 138, 0.82)' : 'rgba(196, 148, 68, 0.68)');
      g.addColorStop(1, 'rgba(220, 178, 96, 0.88)');
      ctx.strokeStyle = g;
      ctx.lineWidth = 3.2 + (s % 3) * 2.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(295, 604 + s * 3.5);
      ctx.bezierCurveTo(215, 618 + Math.sin(s) * 18, 135, 662 + s * 2.2, 55 + s * 4, 676 + Math.cos(s) * 16);
      ctx.stroke();
    }

    // Luminous alabaster anatomical torso, arched raised right arm behind head, horizontal left arm, profile head & bent leg!
    const semG = ctx.createRadialGradient(345, 615, 24, 365, 665, 235);
    semG.addColorStop(0, '#fff9e6');
    semG.addColorStop(0.58, '#f0d7b0');
    semG.addColorStop(0.88, '#c79f78');
    semG.addColorStop(1, '#946e4e');
    ctx.fillStyle = semG;

    // Raised right arm arching gracefully behind Semele's tilted head (iconic Moreau diagonal silhouette!)
    ctx.strokeStyle = '#f2d9b4'; ctx.lineWidth = 22; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(312, 542); ctx.lineTo(278, 480); ctx.lineTo(348, 524); ctx.stroke();

    // Tilted profile head looking upward toward Jupiter at (272, 524)
    ctx.beginPath(); ctx.ellipse(272, 524, 27, 32, -0.52, 0, Math.PI * 2); ctx.fill();
    // Outstretched graceful left arm reaching horizontally leftward to u=0.11, v=0.46!
    ctx.strokeStyle = '#faebd0'; ctx.lineWidth = 20;
    ctx.beginPath(); ctx.moveTo(296, 556); ctx.quadraticCurveTo(195, 574, 102, 544); ctx.stroke();

    // Arching classical nude torso, slender waist, bent knee & dangling alabaster lower leg!
    ctx.beginPath();
    ctx.moveTo(278, 552);
    ctx.bezierCurveTo(335, 522, 442, 578, 514, 650);
    ctx.bezierCurveTo(552, 695, 556, 785, 538, 868);
    ctx.lineTo(504, 868);
    ctx.bezierCurveTo(510, 795, 492, 738, 448, 704);
    ctx.bezierCurveTo(385, 672, 315, 624, 278, 552);
    ctx.closePath();
    ctx.fill();

    // Delicate symbolic crimson blood ribbon trickling down Semele's side (authentic Moreau detail!)
    ctx.strokeStyle = 'rgba(186, 36, 32, 0.65)';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(418, 616); ctx.quadraticCurveTo(432, 638, 424, 662); ctx.stroke();

    // Richly folded ivory-and-gold brocade silk drapery cascading down from Semele's waist to the serpent!
    const drapG = ctx.createLinearGradient(340, 650, 520, 1060);
    drapG.addColorStop(0, '#faf2de'); drapG.addColorStop(0.55, '#dcd0b4'); drapG.addColorStop(1, '#8c7e62');
    ctx.fillStyle = drapG;
    ctx.beginPath();
    ctx.moveTo(355, 646);
    ctx.bezierCurveTo(455, 636, 525, 696, 515, 865);
    ctx.lineTo(475, 1085);
    ctx.lineTo(415, 1085);
    ctx.bezierCurveTo(445, 895, 425, 765, 340, 716);
    ctx.closePath();
    ctx.fill();
    // Painterly shadowed silk folds & subtle jeweled trim (NO polka dots!)
    ctx.strokeStyle = 'rgba(112, 94, 68, 0.55)';
    ctx.lineWidth = 3.5;
    for (let f = 0; f < 5; f++) {
      ctx.beginPath();
      ctx.moveTo(368 + f * 26, 660 + f * 8);
      ctx.quadraticCurveTo(430 + f * 12, 790, 428 + f * 10, 1020);
      ctx.stroke();
    }
    ctx.restore();

    // 4. Coiled Emerald-Moss Ouroboros Serpent Beneath Jupiter's Bare Foot (u=0.47, v=0.81)!
    ctx.strokeStyle = '#2d6642';
    ctx.lineWidth = 34;
    ctx.beginPath(); ctx.arc(478, 1055, 66, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#6da678';
    ctx.lineWidth = 9;
    ctx.setLineDash([10, 12]);
    ctx.beginPath(); ctx.arc(478, 1055, 66, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#e8c498';
    ctx.beginPath(); ctx.ellipse(466, 978, 28, 44, -0.1, 0, Math.PI * 2); ctx.fill();

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  const tableauMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(13.2, 13.4),
    makeImpastoLayerMat(makeMasterTableauTex(), 0.42)
  );
  tableauMesh.position.set(0, -0.48, -0.3);
  scene.add(tableauMesh);

  /* ---- Floating Painterly Botanical Dandelion Starbursts in the Cerulean Sky ---- */
  function makeStarburstTex(colorA, colorB) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 58);
    g.addColorStop(0, colorA); g.addColorStop(0.5, colorB); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(64, 64, 58, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = colorA; ctx.lineWidth = 1.6;
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2;
      ctx.beginPath(); ctx.moveTo(64, 64); ctx.lineTo(64 + Math.cos(a) * (34 + (i % 3) * 10), 64 + Math.sin(a) * (34 + (i % 3) * 10)); ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  const burstTex1 = makeStarburstTex('rgba(255,244,196,0.92)', 'rgba(170,214,154,0.48)');
  const burstTex2 = makeStarburstTex('rgba(255,212,140,0.92)', 'rgba(230,120,78,0.42)');
  const skyBursts = [];
  for (const [i, [bx, by, bz, bs]] of [[-6.1, 1.4, -3.5, 1.55], [5.8, 1.6, -3.3, 1.55], [6.1, 0.3, -3.1, 1.25], [-5.4, 3.6, -3.8, 1.2], [5.2, 3.7, -3.6, 1.3]].entries()) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(bs, bs),
      new THREE.MeshBasicMaterial({ map: i % 2 === 0 ? burstTex1 : burstTex2, transparent: true, depthWrite: false })
    );
    m.position.set(bx, by, bz);
    m.userData = { phase: i * 1.3 };
    scene.add(m);
    skyBursts.push(m);
  }

  /* ---- 6 Interactive Glowing Cabochon Jewel Shrines ---- */
  const jewelDefs = [
    { pos: new THREE.Vector3(-4.8, -3.4, 0.4), color: '#e6222e', name: 'Ruby Pedestal' },
    { pos: new THREE.Vector3(4.8, -3.4, 0.4), color: '#1ea374', name: 'Emerald Pedestal' },
    { pos: new THREE.Vector3(-3.6, 0.6, 0.2), color: '#2b82d6', name: 'Sapphire Turret' },
    { pos: new THREE.Vector3(2.3, 0.2, 0.35), color: '#ffb82e', name: 'Golden Lyre' },
    { pos: new THREE.Vector3(-0.35, -3.85, 0.45), color: '#5be095', name: 'Ouroboros Coil' },
    { pos: new THREE.Vector3(0.0, 3.65, 0.1), color: '#ff4824', name: 'Sunburst Crown' },
  ];

  const goldBezelMat = new THREE.MeshBasicMaterial({ color: '#f5d076' });
  const jewelNodes = jewelDefs.map((j, idx) => {
    const g = new THREE.Group();
    g.position.copy(j.pos);
    const mat = new THREE.MeshBasicMaterial({ color: j.color });
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 1), mat);
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.032, 8, 22), goldBezelMat);
    g.add(gem, halo);
    scene.add(g);
    if (captureMode) g.visible = false;
    return { group: g, gem, halo, lit: false, name: j.name, note: 330 * Math.pow(1.12246, idx * 2) };
  });

  const spark = new THREE.Group();
  spark.add(
    new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), new THREE.MeshBasicMaterial({ color: '#fff2b0' })),
    new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.03, 8, 24), new THREE.MeshBasicMaterial({ color: '#ff6430' }))
  );
  spark.position.set(0, -0.8, 2.2);
  scene.add(spark);
  if (captureMode) spark.visible = false;

  const moteCount = 120;
  const motePos = new Float32Array(moteCount * 3);
  for (let i = 0; i < moteCount; i++) {
    motePos[i * 3 + 0] = (rand() - 0.5) * 14;
    motePos[i * 3 + 1] = -5.0 + rand() * 10.5;
    motePos[i * 3 + 2] = -2.5 + rand() * 5.0;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  scene.add(new THREE.Points(moteGeo, new THREE.PointsMaterial({ color: '#ffe285', size: 0.09, transparent: true, opacity: 0.65 })));

  let litCount = 0;
  let pulseWave = 0;
  let orbitYaw = 0;
  let orbitPitch = 0;

  function awakenJewel(j) {
    if (j.lit) return;
    j.lit = true;
    litCount++;
    audio.chord([j.note, j.note * 1.25, j.note * 1.5], 0.85, 'triangle', 0.055);
    setStatus(litCount === jewelNodes.length
      ? 'Sanctum Illuminated! The Crimson Sunburst blazes at full radiance'
      : `Awakened ${j.name} (${litCount}/${jewelNodes.length}) · Fly to remaining cabochon shrines`);
  }

  function triggerChime() {
    pulseWave = 1.0;
    audio.chime(587.33, 0.6, 'sine', 0.06);
    for (const j of jewelNodes) {
      if (!j.lit && Math.hypot(spark.position.x - j.group.position.x, spark.position.y - j.group.position.y) < 2.4) {
        awakenJewel(j);
      }
    }
  }

  input.onAction = triggerChime;
  const raycaster = new THREE.Raycaster();
  input.onClick = (ndc) => {
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(jewelNodes.map((j) => j.gem));
    if (hits.length > 0) {
      const found = jewelNodes.find((j) => j.gem === hits[0].object);
      if (found) awakenJewel(found);
    } else {
      triggerChime();
    }
  };

  setStatus('Fly the golden spark (WASD) & press Space or Click to awaken 6 cabochon shrines');

  const postFrag = /* glsl */ `
    uniform sampler2D uColorTex;
    uniform sampler2D uFbm;
    uniform sampler2D uCrack;
    uniform vec2 uResolution;
    uniform float uRadiance;
    varying vec2 vUv;

    void main() {
      vec2 px = 1.0 / uResolution;
      vec3 c = texture2D(uColorTex, vUv).rgb;
      vec3 bloom = vec3(0.0);
      for (int x = -2; x <= 2; x++) {
        for (int y = -2; y <= 2; y++) {
          vec3 s = texture2D(uColorTex, vUv + vec2(float(x), float(y)) * px * 2.2).rgb;
          float l = dot(s, vec3(0.3, 0.59, 0.11));
          bloom += s * smoothstep(0.72, 1.12, l);
        }
      }
      bloom /= 25.0;
      c += bloom * vec3(1.06, 0.84, 0.52) * (0.24 + uRadiance * 0.18);

      float crack = texture2D(uCrack, vUv * vec2(3.4, 2.5)).r;
      vec4 grain = texture2D(uFbm, vUv * vec2(8.0, 6.0));
      c = mix(c, c * 0.78, crack * 0.22);
      c += (grain.a - 0.5) * 0.024;
      c *= vec3(1.03, 0.99, 0.93);

      float vig = smoothstep(1.18, 0.32, length((vUv - 0.5) * vec2(1.12, 1.06)));
      c *= mix(0.72, 1.0, vig);

      gl_FragColor = vec4(c, 1.0);
    }
  `;

  const pipeline = new PainterlyPipeline(renderer, scene, camera, postFrag, {
    uFbm: { value: fbmTex },
    uCrack: { value: crackTex },
    uRadiance: radianceUniform,
  });

  function update(dt, elapsed) {
    sharedTime.value = elapsed;
    pulseWave = Math.max(0, pulseWave - dt * 1.8);

    const drag = input.consumeDrag();
    orbitYaw = THREE.MathUtils.clamp(orbitYaw - drag.dx * 0.004, -0.42, 0.42);
    orbitPitch = THREE.MathUtils.clamp(orbitPitch + drag.dy * 0.003, -0.22, 0.26);

    const ax = input.axis();
    spark.position.x = THREE.MathUtils.clamp(spark.position.x + ax.x * dt * 5.2, -5.8, 5.8);
    spark.position.y = THREE.MathUtils.clamp(spark.position.y + ax.y * dt * 5.2, -4.4, 4.4);
    spark.children[1].rotation.x = elapsed * 2.0;
    spark.children[1].rotation.y = elapsed * 1.6;
    spark.children[1].scale.setScalar(1.0 + pulseWave * 1.3);

    for (const j of jewelNodes) {
      j.gem.rotation.y = elapsed * (j.lit ? 2.0 : 0.7);
      j.halo.rotation.z = -elapsed * (j.lit ? 1.5 : 0.35);
      j.group.scale.setScalar(j.lit ? 1.25 + Math.sin(elapsed * 4.0) * 0.08 : 0.95);
      if (!j.lit && Math.hypot(spark.position.x - j.group.position.x, spark.position.y - j.group.position.y) < 1.2) {
        awakenJewel(j);
      }
    }

    radianceUniform.value = THREE.MathUtils.lerp(radianceUniform.value, 0.48 + (litCount / jewelNodes.length) * 0.72 + pulseWave * 0.24, Math.min(1, dt * 4));
    sunburst.scale.setScalar(0.95 + radianceUniform.value * 0.18);

    for (const b of skyBursts) {
      b.rotation.z = elapsed * 0.12 + b.userData.phase;
      b.scale.setScalar(0.9 + radianceUniform.value * 0.22 + Math.sin(elapsed * 1.2 + b.userData.phase) * 0.07);
    }

    const mp = moteGeo.attributes.position;
    for (let i = 0; i < moteCount; i++) {
      let y = mp.getY(i) + dt * (0.16 + (i % 4) * 0.05);
      if (y > 5.5) y = -5.0;
      mp.setY(i, y);
    }
    mp.needsUpdate = true;

    const dist = 15.2;
    const cx = captureMode ? 0 : Math.sin(orbitYaw) * dist;
    const cy = captureMode ? 0.0 : Math.sin(orbitPitch) * dist * 0.5;
    const cz = captureMode ? dist : Math.cos(orbitYaw) * dist;
    camera.position.lerp(new THREE.Vector3(cx, cy, cz), captureMode ? 1 : Math.min(1, dt * 6));
    camera.lookAt(0, 0, -1.0);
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
