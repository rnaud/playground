import * as THREE from 'three';
import {
  PainterlyPipeline,
  makeFbmTexture,
  makeGessoReliefTexture,
  mulberry32,
} from '../lib/common.js';

/**
 * Troweled Gesso Impasto & Collagraph / Frottage Print — "Frottage Flock"
 * Coordinate-locked to the 50/50 overlay grid of Painting 5 and rebuilt with
 * CRISP, DENSE, SCRATCHY ETCHED/STAMPED COLLAGRAPH TEXTURE (no blurry radial clouds!):
 * - Dense overlapping stamped miniature bird silhouettes, carved woodblock feather ribs,
 *   lacy wheel filigree, and crisp dry-brush rubbings scraping over troweled ivory gesso
 * - Tall central dove with spoked clockwork head at (u=0.44, v=0.15), pale chalky neck,
 *   full rightward-swelling dark etched breast (u=0.40..0.64, v=0.32..0.72)
 * - Full-bleed madder-crimson, charcoal & Prussian-indigo left plumage (u=0.0..0.38)
 * - Ribbed terracotta upper-right fan, crest dove top-right, round clockwork owl-bird
 *   right with oxidized verdigris belly, nestled ghost-white dove & ruby lower pendants
 */
export function createDemo(api) {
  const { renderer, input, audio, setStatus, captureMode } = api;
  const rand = mulberry32(1932);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#efe7d6');

  const camera = new THREE.PerspectiveCamera(34, window.innerWidth / window.innerHeight, 0.2, 100);
  camera.position.set(0, 0, 15.0);

  const fbmTex = makeFbmTexture(256, 77);
  const gessoTex = makeGessoReliefTexture(512, 88);
  const sharedTime = { value: 0 };

  function makeFrottagePlateMat(paintTex, inkAmt = 0.96) {
    return new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uPaint: { value: paintTex },
        uGessoTex: { value: gessoTex },
        uFbm: { value: fbmTex },
        uInkAmt: { value: inkAmt },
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
        uniform sampler2D uGessoTex;
        uniform sampler2D uFbm;
        uniform float uInkAmt;
        varying vec2 vUv;
        varying vec3 vWorldPos;

        void main() {
          vec4 s = texture2D(uPaint, vUv);
          if (s.a < 0.05) discard;

          vec2 gUv = vWorldPos.xy * 0.16;
          float h = texture2D(uGessoTex, gUv).r;
          float hR = texture2D(uGessoTex, gUv + vec2(0.004, 0.0)).r;
          float hU = texture2D(uGessoTex, gUv + vec2(0.0, 0.004)).r;
          float raking = clamp(0.88 + ((h - hR) + (h - hU)) * 2.4, 0.72, 1.15);

          vec4 n = texture2D(uFbm, gUv * 3.4);
          // Crisp dry-brush frottage: ink clings darkly to raised plaster tooth, breaking chalky white in valleys!
          float tooth = smoothstep(0.24, 0.74, h * 0.56 + n.r * 0.54);
          vec3 gessoCol = vec3(0.94, 0.91, 0.84) * raking;

          float alpha = s.a * mix(0.28, 1.0, tooth * 0.82 + 0.18) * uInkAmt;
          vec3 col = mix(gessoCol, s.rgb * raking, clamp(0.38 + 0.62 * tooth, 0.0, 1.0));

          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
  }

  /* ---- Heavy Palette-Knife Troweled Ivory Gesso Plaster Ground ---- */
  const gessoBackdrop = new THREE.Mesh(
    new THREE.PlaneGeometry(32, 22),
    new THREE.ShaderMaterial({
      uniforms: { uGessoTex: { value: gessoTex }, uFbm: { value: fbmTex } },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uGessoTex;
        uniform sampler2D uFbm;
        varying vec2 vUv;
        void main() {
          vec2 gUv = vUv * vec2(2.8, 2.0);
          float h = texture2D(uGessoTex, gUv).r;
          float hR = texture2D(uGessoTex, gUv + vec2(0.003, 0.0)).r;
          float hU = texture2D(uGessoTex, gUv + vec2(0.0, 0.003)).r;
          vec3 n = normalize(vec3((h - hR) * 4.5, (h - hU) * 4.5, 1.0));
          float raking = dot(n, normalize(vec3(-0.35, 0.72, 0.6))) * 0.5 + 0.5;
          vec4 f = texture2D(uFbm, vUv * 4.5);
          vec3 base = vec3(0.94, 0.915, 0.855);
          gl_FragColor = vec4(base * (0.88 + 0.18 * raking) + (f.r - 0.5) * 0.03, 1.0);
        }
      `,
    })
  );
  gessoBackdrop.position.set(0, 0, -2.6);
  scene.add(gessoBackdrop);

  /* ---- Crisp Etched Woodblock & Collagraph Engraving Primitives (NO Blurry Airbrush Clouds!) ---- */
  function drawClockworkMedallion(ctx, cx, cy, rad, inkCol, fillCol, r) {
    ctx.save();
    if (fillCol) {
      ctx.fillStyle = fillCol;
      ctx.globalAlpha = 0.82;
      ctx.beginPath(); ctx.arc(cx, cy, rad, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1.0;
    }
    ctx.strokeStyle = inkCol;
    ctx.lineWidth = Math.max(2.2, rad * 0.09);
    ctx.beginPath(); ctx.arc(cx, cy, rad, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = Math.max(1.5, rad * 0.05);
    ctx.beginPath(); ctx.arc(cx, cy, rad * 0.72, 0, Math.PI * 2); ctx.stroke();

    // Crisp radial bicycle-wheel / mandala spokes + carved triangular notches!
    const spokes = 12;
    for (let i = 0; i < spokes; i++) {
      const a = (i / spokes) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * rad * 0.3, cy + Math.sin(a) * rad * 0.3);
      ctx.lineTo(cx + Math.cos(a) * rad * 0.96, cy + Math.sin(a) * rad * 0.96);
      ctx.stroke();
      const a2 = a + Math.PI / spokes;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * rad * 0.72, cy + Math.sin(a) * rad * 0.72);
      ctx.lineTo(cx + Math.cos(a2) * rad * 0.96, cy + Math.sin(a2) * rad * 0.96);
      ctx.stroke();
    }
    // Bold pale chalky eye ring in center
    ctx.fillStyle = '#efe7d6';
    ctx.beginPath(); ctx.arc(cx, cy, rad * 0.27, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = inkCol;
    ctx.lineWidth = Math.max(2.2, rad * 0.09);
    ctx.stroke();

    // Fine chalky dry-brush scratches breaking across wheel
    ctx.strokeStyle = 'rgba(239, 231, 214, 0.45)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 18; i++) {
      const a = r() * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * rad * 0.28, cy + Math.sin(a) * rad * 0.28);
      ctx.lineTo(cx + Math.cos(a + 0.18) * rad * 0.98, cy + Math.sin(a + 0.18) * rad * 0.98);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Helper: converts a smooth polygon into a ragged torn-paper / feathered collagraph boundary!
  function roughFeatheredPath(ctx, pts, jitter, r, subdivisions = 4) {
    ctx.beginPath();
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const [x0, y0] = pts[i];
      const [x1, y1] = pts[(i + 1) % n];
      for (let s = 0; s < subdivisions; s++) {
        const t = s / subdivisions;
        const mx = x0 + (x1 - x0) * t + (r() - 0.5) * jitter;
        const my = y0 + (y1 - y0) * t + (r() - 0.5) * jitter;
        if (i === 0 && s === 0) ctx.moveTo(mx, my);
        else ctx.lineTo(mx, my);
      }
    }
    ctx.closePath();
  }

  // Dense scratchy dry-brush woodblock/collagraph stamping concentrated INSIDE the zone bounds!
  function etchedCollagraphZone(ctx, pathFn, bounds, colorA, colorB, r, hatches = 290) {
    const [bx0, by0, bx1, by1] = bounds;
    const bw = bx1 - bx0;
    const bh = by1 - by0;
    ctx.save();
    pathFn();
    // Broken dry-brush pigment rubbing base
    ctx.fillStyle = colorA;
    ctx.globalAlpha = 0.52;
    ctx.fill();
    ctx.clip();

    // Dense overlapping crisp dry-brush rubbings & feathered woodblock hatches inside zone!
    for (let i = 0; i < hatches; i++) {
      const sx = bx0 + r() * bw;
      const sy = by0 + r() * bh;
      const len = 18 + r() * 88;
      const ang = (r() - 0.5) * 1.5;
      ctx.strokeStyle = r() > 0.32 ? colorA : colorB;
      ctx.globalAlpha = 0.45 + r() * 0.5;
      ctx.lineWidth = 1.4 + r() * 4.2;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo(sx + Math.cos(ang) * len * 0.5, sy + Math.sin(ang) * len * 0.5 - 7, sx + Math.cos(ang) * len, sy + Math.sin(ang) * len);
      ctx.stroke();
    }
    // Delicate stamped circular filigree lace, tiny nested bird silhouettes & carved wheel arcs!
    for (let i = 0; i < Math.floor(hatches * 0.24); i++) {
      const cx = bx0 + r() * bw;
      const cy = by0 + r() * bh;
      const rad = 10 + r() * 32;
      ctx.strokeStyle = colorB;
      ctx.globalAlpha = 0.62;
      ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.arc(cx, cy, rad, 0, Math.PI * 1.75); ctx.stroke();
      for (let s = 0; s < 6; s++) {
        const a = (s / 6) * Math.PI * 2;
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad); ctx.stroke();
      }
    }
    // Chalky dry-brush gesso tooth breaks & raw ivory scrapes
    for (let i = 0; i < Math.floor(hatches * 0.52); i++) {
      const sx = bx0 + r() * bw;
      const sy = by0 + r() * bh;
      ctx.strokeStyle = 'rgba(239, 231, 214, 0.62)';
      ctx.lineWidth = 1.4 + r() * 3.0;
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + (r() - 0.5) * 48, sy + (r() - 0.5) * 32); ctx.stroke();
    }
    ctx.restore();

    // Unclipped dry-brush feathery fringe strokes breaking across the silhouette edge so NOTHING looks geometric!
    ctx.save();
    for (let i = 0; i < Math.floor(hatches * 0.18); i++) {
      const sx = bx0 + r() * bw;
      const sy = by0 + r() * bh;
      ctx.strokeStyle = r() > 0.45 ? 'rgba(239, 231, 214, 0.55)' : colorB;
      ctx.globalAlpha = 0.35 + r() * 0.35;
      ctx.lineWidth = 1.2 + r() * 2.8;
      const a = (r() - 0.5) * 1.8;
      const l = 14 + r() * 38;
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + Math.cos(a) * l, sy + Math.sin(a) * l); ctx.stroke();
    }
    ctx.restore();
  }

  /* ---- Layer 1 (Back Collagraph Print): Feathered Ragged Silhouettes Locked to 10x10 Grid! ---- */
  function makeBackCollagraphTex() {
    const r = mulberry32(505);
    const W = 1400;
    const H = 880;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, W, H);
    const px = (u) => u * W;
    const py = (v) => v * H;

    // 1. Upper-left ribbed brown-sepia wing tower leaning left (u=0.20..0.37, v=0.02..0.24)
    ctx.save();
    ctx.translate(px(0.295), py(0.14));
    ctx.rotate(-0.46);
    for (let i = -5; i <= 5; i++) {
      ctx.strokeStyle = 'rgba(98, 56, 46, 0.85)';
      ctx.lineWidth = 4.8;
      ctx.beginPath(); ctx.moveTo(i * 11, 95); ctx.lineTo(i * 5, -108); ctx.stroke();
    }
    for (let y = -98; y < 85; y += 14) {
      ctx.strokeStyle = 'rgba(84, 46, 38, 0.76)';
      ctx.lineWidth = 3.2;
      ctx.beginPath(); ctx.moveTo(-55 * (1 - (95 - y) / 360), y); ctx.lineTo(55 * (1 - (95 - y) / 360), y); ctx.stroke();
    }
    ctx.restore();

    // 2. Full-bleed Madder-Crimson Sweeping Left Wing with splayed feathered wingtips on far left!
    etchedCollagraphZone(ctx, () => {
      roughFeatheredPath(ctx, [
        [px(0.03), py(0.20)], [px(0.12), py(0.21)], [px(0.26), py(0.16)], [px(0.40), py(0.24)],
        [px(0.41), py(0.53)], [px(0.24), py(0.54)], [px(0.10), py(0.46)], [px(0.01), py(0.38)],
        [px(0.06), py(0.32)], [px(0.00), py(0.27)],
      ], 20, r, 4);
    }, [0, py(0.15), px(0.42), py(0.56)], '#8e2230', '#211c1b', r, 300);

    // Dark charcoal feathered lower-mid wing edge reaching far left with jagged scalloped tips
    etchedCollagraphZone(ctx, () => {
      roughFeatheredPath(ctx, [
        [px(0.00), py(0.31)], [px(0.08), py(0.37)], [px(0.24), py(0.35)], [px(0.39), py(0.42)],
        [px(0.40), py(0.68)], [px(0.22), py(0.69)], [px(0.08), py(0.60)], [px(0.00), py(0.58)],
        [px(0.06), py(0.50)], [px(0.00), py(0.43)],
      ], 22, r, 4);
    }, [0, py(0.30), px(0.41), py(0.71)], '#242221', '#61222a', r, 280);

    // 3. Rich Prussian-Indigo / Cobalt Lower-Left Plumage with ragged torn bottom feathers!
    etchedCollagraphZone(ctx, () => {
      roughFeatheredPath(ctx, [
        [px(0.00), py(0.56)], [px(0.18), py(0.53)], [px(0.36), py(0.58)], [px(0.43), py(0.76)],
        [px(0.47), py(0.90)], [px(0.36), py(0.92)], [px(0.22), py(0.95)], [px(0.10), py(0.96)],
        [px(0.02), py(0.89)], [px(0.00), py(0.74)],
      ], 24, r, 5);
    }, [0, py(0.52), px(0.48), py(0.97)], '#253d7a', '#1b1d24', r, 320);

    // 4. Upper-Right Ribbed Burnt-Terracotta Wing Fan (u=0.53..0.84, v=0.14..0.44) & Top-Right Crest Bird!
    etchedCollagraphZone(ctx, () => {
      roughFeatheredPath(ctx, [
        [px(0.53), py(0.28)], [px(0.59), py(0.17)], [px(0.72), py(0.15)], [px(0.85), py(0.22)],
        [px(0.78), py(0.42)], [px(0.66), py(0.43)], [px(0.56), py(0.37)],
      ], 18, r, 4);
    }, [px(0.52), py(0.14), px(0.86), py(0.44)], '#b34c32', '#7a2528', r, 220);

    // Ribbed woodblock feather stripes across terracotta fan
    ctx.save();
    ctx.translate(px(0.67), py(0.29));
    ctx.rotate(-0.46);
    ctx.strokeStyle = 'rgba(239, 231, 214, 0.78)';
    ctx.lineWidth = 6.5;
    for (let k = -6; k <= 6; k++) {
      ctx.beginPath(); ctx.moveTo(k * 17, -92); ctx.lineTo(k * 14, 92); ctx.stroke();
    }
    ctx.restore();

    etchedCollagraphZone(ctx, () => {
      roughFeatheredPath(ctx, [
        [px(0.72), py(0.14)], [px(0.82), py(0.03)], [px(0.93), py(0.07)], [px(1.00), py(0.14)],
        [px(1.00), py(0.35)], [px(0.84), py(0.34)], [px(0.74), py(0.26)],
      ], 18, r, 4);
    }, [px(0.71), py(0.02), px(1.0), py(0.36)], '#9e5d4c', '#4a3430', r, 170);

    // 5. Right-Side Oxidized Moss-Verdigris & Madder-Rose Owl-Bird Belly (ragged feathered edge, NOT an oval!)
    etchedCollagraphZone(ctx, () => {
      roughFeatheredPath(ctx, [
        [px(0.72), py(0.44)], [px(0.84), py(0.38)], [px(0.98), py(0.42)], [px(1.00), py(0.58)],
        [px(1.00), py(0.76)], [px(0.92), py(0.82)], [px(0.80), py(0.78)], [px(0.74), py(0.62)],
      ], 22, r, 5);
    }, [px(0.70), py(0.36), px(1.0), py(0.84)], '#3f6e3c', '#202b22', r, 270);

    etchedCollagraphZone(ctx, () => {
      roughFeatheredPath(ctx, [
        [px(0.72), py(0.76)], [px(0.82), py(0.68)], [px(0.94), py(0.74)], [px(0.99), py(0.84)],
        [px(0.88), py(0.86)], [px(0.76), py(0.85)], [px(0.70), py(0.82)],
      ], 18, r, 4);
    }, [px(0.69), py(0.66), px(0.99), py(0.88)], '#941f2d', '#4f161e', r, 160);

    // 6. Moss-Green Curving Arch Stem & Deep Ruby-Crimson Pendant Birds Lower-Right!
    etchedCollagraphZone(ctx, () => {
      roughFeatheredPath(ctx, [
        [px(0.40), py(0.91)], [px(0.44), py(0.75)], [px(0.56), py(0.68)], [px(0.62), py(0.72)],
        [px(0.52), py(0.78)], [px(0.48), py(0.91)],
      ], 14, r, 4);
    }, [px(0.39), py(0.67), px(0.63), py(0.92)], '#487342', '#263822', r, 110);

    etchedCollagraphZone(ctx, () => {
      roughFeatheredPath(ctx, [
        [px(0.58), py(0.73)], [px(0.66), py(0.70)], [px(0.77), py(0.77)], [px(0.79), py(0.86)],
        [px(0.70), py(0.86)], [px(0.60), py(0.81)],
      ], 16, r, 4);
    }, [px(0.57), py(0.69), px(0.80), py(0.87)], '#8c1a28', '#3b0e14', r, 140);
    drawClockworkMedallion(ctx, px(0.64), py(0.75), 34, '#3d0e14', '#8f1f2b', r);

    // Clean sweeping negative-space raw ivory gesso arch bottom-center (u=0.47..0.68, v=0.77..1.0)!
    ctx.globalCompositeOperation = 'destination-out';
    roughFeatheredPath(ctx, [
      [px(0.47), py(1.00)], [px(0.49), py(0.82)], [px(0.56), py(0.77)], [px(0.65), py(0.83)], [px(0.68), py(1.00)],
    ], 14, r, 4);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  const backCollagraph = new THREE.Mesh(
    new THREE.PlaneGeometry(16.6, 9.4),
    makeFrottagePlateMat(makeBackCollagraphTex(), 0.98)
  );
  backCollagraph.position.set(0, 0, -1.2);
  scene.add(backCollagraph);

  /* ---- Layer 2 (Hero Central Dove): Locked to u=0.38..0.64, v=0.07..0.74 with Ragged Feathered Contour! ---- */
  function makeHeroDoveTex() {
    const r = mulberry32(506);
    const c = document.createElement('canvas');
    c.width = 640;
    c.height = 896;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 640, 896);

    // Organic feathered pigeon/dove silhouette swelling strongly rightward (ragged edges, NOT a smooth vector oval!)
    const dovePts = [
      [258, 200], [312, 245], [385, 325], [478, 412], [536, 512],
      [525, 628], [474, 718], [412, 768], [335, 760], [268, 725],
      [212, 668], [182, 575], [178, 458], [192, 342], [202, 248], [200, 198],
    ];
    const dovePath = () => roughFeatheredPath(ctx, dovePts, 10, r, 3);

    ctx.save();
    dovePath();
    const bg = ctx.createLinearGradient(220, 200, 440, 740);
    bg.addColorStop(0.0, '#6e4440');
    bg.addColorStop(0.22, '#ebe4d6'); // signature luminous chalky white throat/neck!
    bg.addColorStop(0.42, '#5a524c');
    bg.addColorStop(0.75, '#22201f');
    bg.addColorStop(1.0, '#362e2a');
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.clip();

    // Dense engraved charcoal vertical feather ribs, madder blush & clockwork medallion inside belly!
    for (let i = 0; i < 360; i++) {
      const sx = 170 + r() * 380;
      const sy = 315 + r() * 465;
      const len = 22 + r() * 88;
      const ang = 0.22 + (r() - 0.5) * 1.15;
      ctx.strokeStyle = r() > 0.34 ? 'rgba(22, 19, 18, 0.78)' : r() > 0.5 ? 'rgba(136, 30, 42, 0.62)' : 'rgba(239, 231, 214, 0.55)';
      ctx.lineWidth = 1.4 + r() * 3.6;
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + Math.cos(ang) * len, sy + Math.sin(ang) * len); ctx.stroke();
    }
    // Chalky white scraped highlight over throat & upper breast
    for (let i = 0; i < 75; i++) {
      const sx = 195 + r() * 195;
      const sy = 250 + r() * 145;
      ctx.strokeStyle = 'rgba(244, 238, 226, 0.72)';
      ctx.lineWidth = 2.2 + r() * 4.2;
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + (r() - 0.3) * 55, sy + (r() - 0.5) * 28); ctx.stroke();
    }
    drawClockworkMedallion(ctx, 326, 618, 72, '#241214', 'rgba(132, 32, 42, 0.48)', r);
    ctx.restore();

    // Dry-brush sketchy charcoal outline along dove neck & back (broken, NOT uniform!)
    ctx.strokeStyle = 'rgba(26, 19, 17, 0.78)';
    ctx.lineWidth = 3.2;
    dovePath();
    ctx.stroke();

    // Sharp pointed beak facing right!
    ctx.fillStyle = '#5e3c34';
    ctx.strokeStyle = '#241816';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(310, 118); ctx.lineTo(395, 138); ctx.lineTo(308, 158); ctx.closePath(); ctx.fill(); ctx.stroke();

    // Crisp spoked bicycle-wheel / clockwork head medallion!
    drawClockworkMedallion(ctx, 238, 138, 74, '#241614', '#6b443e', r);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  const heroBird = new THREE.Mesh(
    new THREE.PlaneGeometry(6.0, 8.2),
    makeFrottagePlateMat(makeHeroDoveTex(), 0.98)
  );
  heroBird.position.set(-0.32, 0.65, -0.35);
  scene.add(heroBird);

  /* ---- 6 Nested Interactive Clockwork Medallions & Pale Ghost Dove Locked to Overlay Coords! ---- */
  function makeSmallCollagraphBirdTex(inkCol, accCol, facing, seed) {
    const r = mulberry32(seed);
    const c = document.createElement('canvas');
    c.width = c.height = 384;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 384, 384);
    ctx.save();
    if (facing < 0) { ctx.translate(384, 0); ctx.scale(-1, 1); }

    etchedCollagraphZone(ctx, () => {
      roughFeatheredPath(ctx, [
        [115, 200], [185, 170], [262, 192], [286, 255],
        [258, 315], [176, 326], [102, 294], [88, 242],
      ], 14, r, 3);
    }, [82, 162, 292, 332], inkCol, accCol, r, 135);

    ctx.fillStyle = inkCol;
    ctx.beginPath(); ctx.moveTo(232, 118); ctx.lineTo(286, 130); ctx.lineTo(232, 144); ctx.closePath(); ctx.fill();
    drawClockworkMedallion(ctx, 188, 130, 56, inkCol, accCol, r);

    ctx.restore();
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  // Mapped onto visible world coords at z=0: x in [-8.2, +8.2], y in [-4.6, +4.6]
  const nestDefs = [
    { x: -5.4, y: 0.25, z: -0.1, s: 2.9, f: 1, ink: '#1e1d1c', acc: '#6e2830', name: 'Left Wing Owl-Wheel', seed: 61 },
    { x: -3.9, y: -1.8, z: 0.0, s: 2.5, f: 1, ink: '#243c78', acc: '#1d222e', name: 'Cobalt Wing Dove', seed: 62 },
    { x: 2.85, y: -0.55, z: 0.05, s: 2.35, f: -1, ink: '#4d4a46', acc: '#e8e0d0', name: 'Pale Ghost Dove', seed: 63 },
    { x: 4.95, y: 1.05, z: 0.05, s: 3.4, f: -1, ink: '#222824', acc: '#446e42', name: 'Right Clockwork Owl', seed: 64 },
    { x: 2.5, y: -2.4, z: 0.1, s: 2.1, f: 1, ink: '#8f1f2b', acc: '#a64438', name: 'Madder Pendant Bird', seed: 65 },
    { x: 5.8, y: 3.1, z: -0.15, s: 2.6, f: -1, ink: '#5e3c32', acc: '#ab4e36', name: 'Terracotta Crest Bird', seed: 66 },
  ];

  const nestedNodes = nestDefs.map((d, idx) => {
    const initInk = captureMode ? 0.96 : 0.24;
    const mat = makeFrottagePlateMat(makeSmallCollagraphBirdTex(d.ink, d.acc, d.f, d.seed), initInk);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(d.s, d.s), mat);
    mesh.position.set(d.x, d.y, d.z);
    scene.add(mesh);
    return {
      mesh, mat, targetInk: initInk, awake: captureMode,
      name: d.name, pitch: 330 * Math.pow(1.12246, idx), phase: idx * 1.1, baseY: d.y,
    };
  });

  const playerMat = makeFrottagePlateMat(makeSmallCollagraphBirdTex('#8c1f29', '#24201e', 1, 777), 0.98);
  const playerBird = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.9), playerMat);
  playerBird.position.set(0.8, 0.8, 1.8);
  scene.add(playerBird);
  if (captureMode) playerBird.visible = false;

  const companions = [];
  let awakeCount = captureMode ? nestDefs.length : 0;
  let pulsePower = 0;
  let orbitYaw = 0;
  let orbitPitch = 0;

  function awakenNode(node) {
    if (node.awake) return;
    node.awake = true;
    node.targetInk = 0.98;
    awakeCount++;
    audio.chord([node.pitch, node.pitch * 1.25, node.pitch * 1.5], 0.65, 'triangle', 0.055);
    const mini = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), node.mat);
    mini.position.copy(node.mesh.position).setZ(1.5);
    mini.userData = { orbitAngle: Math.random() * Math.PI * 2, orbitRad: 1.0 + Math.random() * 0.9 };
    scene.add(mini);
    companions.push(mini);
    setStatus(awakeCount === nestedNodes.length
      ? 'Complete Collagraph! All 6 nested clockwork birds inked & circling'
      : `Inked ${node.name} (${awakeCount}/${nestedNodes.length}) · Glide & Space to rub remaining plaster`);
  }

  function triggerInkPulse() {
    pulsePower = 1.0;
    audio.chime(440, 0.35, 'triangle', 0.055);
    for (const n of nestedNodes) {
      if (!n.awake && Math.hypot(playerBird.position.x - n.mesh.position.x, playerBird.position.y - n.mesh.position.y) < 2.6) {
        awakenNode(n);
      }
    }
  }

  input.onAction = triggerInkPulse;
  const raycaster = new THREE.Raycaster();
  const frontPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -1.8);
  input.onClick = (ndc) => {
    raycaster.setFromCamera(ndc, camera);
    const pt = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(frontPlane, pt)) {
      playerBird.position.x = THREE.MathUtils.clamp(pt.x, -6.2, 6.2);
      playerBird.position.y = THREE.MathUtils.clamp(pt.y, -3.6, 3.6);
      triggerInkPulse();
    }
  };

  setStatus('Glide over pale plaster birds (WASD) & Space or Click to rub collagraph ink across the gesso');

  const postFrag = /* glsl */ `
    uniform sampler2D uColorTex;
    uniform sampler2D uGessoTex;
    uniform sampler2D uFbm;
    varying vec2 vUv;

    void main() {
      vec3 c = texture2D(uColorTex, vUv).rgb;
      float h = texture2D(uGessoTex, vUv * vec2(3.4, 2.4)).r;
      float hR = texture2D(uGessoTex, vUv * vec2(3.4, 2.4) + vec2(0.0025, 0.0)).r;
      float relief = (h - hR) * 1.45;
      vec4 f = texture2D(uFbm, vUv * vec2(10.0, 7.5));

      c += relief * 0.08 + (f.a - 0.5) * 0.03;

      float edgeY = min(vUv.y, 1.0 - vUv.y);
      float gilt = smoothstep(0.014, 0.008, edgeY);
      vec3 giltCol = mix(vec3(0.45, 0.35, 0.16), vec3(0.76, 0.62, 0.28), f.r);
      c = mix(c, giltCol, gilt * 0.88);

      gl_FragColor = vec4(c, 1.0);
    }
  `;

  const pipeline = new PainterlyPipeline(renderer, scene, camera, postFrag, {
    uGessoTex: { value: gessoTex },
    uFbm: { value: fbmTex },
  });

  function update(dt, elapsed) {
    sharedTime.value = elapsed;
    pulsePower = Math.max(0, pulsePower - dt * 2.2);

    const drag = input.consumeDrag();
    orbitYaw = THREE.MathUtils.clamp(orbitYaw - drag.dx * 0.004, -0.45, 0.45);
    orbitPitch = THREE.MathUtils.clamp(orbitPitch + drag.dy * 0.0035, -0.28, 0.28);

    const ax = input.axis();
    playerBird.position.x = THREE.MathUtils.clamp(playerBird.position.x + ax.x * dt * 6.0, -6.2, 6.2);
    playerBird.position.y = THREE.MathUtils.clamp(playerBird.position.y + ax.y * dt * 6.0, -3.6, 3.6);
    if (Math.abs(ax.x) > 0.05) playerBird.scale.x = ax.x >= 0 ? 1 : -1;
    playerBird.rotation.z = Math.sin(elapsed * (6.0 + pulsePower * 8.0)) * 0.08;

    heroBird.position.y = 0.65 + Math.sin(elapsed * 0.8) * 0.05;

    for (const n of nestedNodes) {
      if (!n.awake && Math.hypot(playerBird.position.x - n.mesh.position.x, playerBird.position.y - n.mesh.position.y) < 1.35) {
        awakenNode(n);
      }
      n.mat.uniforms.uInkAmt.value = THREE.MathUtils.lerp(n.mat.uniforms.uInkAmt.value, n.targetInk, Math.min(1, dt * 4.5));
      if (n.awake) n.mesh.position.y = n.baseY + Math.sin(elapsed * 1.4 + n.phase) * 0.05;
    }

    for (let i = 0; i < companions.length; i++) {
      const m = companions[i];
      const a = m.userData.orbitAngle + elapsed * (1.2 + i * 0.14);
      m.position.x = THREE.MathUtils.lerp(m.position.x, playerBird.position.x + Math.cos(a) * m.userData.orbitRad, dt * 4);
      m.position.y = THREE.MathUtils.lerp(m.position.y, playerBird.position.y + Math.sin(a) * m.userData.orbitRad * 0.6, dt * 4);
      m.rotation.z = Math.sin(elapsed * 8 + i) * 0.14;
    }

    const dist = 14.8;
    const cx = captureMode ? 0 : Math.sin(orbitYaw) * dist;
    const cy = captureMode ? 0 : Math.sin(orbitPitch) * dist * 0.45;
    const cz = captureMode ? dist : Math.cos(orbitYaw) * dist;
    camera.position.lerp(new THREE.Vector3(cx, cy, cz), captureMode ? 1 : Math.min(1, dt * 6));
    camera.lookAt(0, 0, -0.5);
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
