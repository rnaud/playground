import * as THREE from 'three';
import {
  PainterlyPipeline,
  makeFbmTexture,
  makeGessoReliefTexture,
  mulberry32,
} from '../lib/common.js';

/**
 * Troweled Gesso Impasto & Collagraph / Frottage Print — "Frottage Flock"
 * Rebuilt to closely match Painting 5:
 * - Thick knife-troweled ivory gesso ground with dramatic organic negative space
 * - Fluid, organically interwoven collagraph-printed flock of birds (NO blocky polygon triangles!)
 * - Tall graceful central dove facing right with pale chalky neck, dark carved clockwork-wheel
 *   head, crisp pale eye & sharp beak
 * - Sweeping feathered left wing in weathered madder crimson & charcoal transitioning down
 *   into textured Prussian-indigo/cobalt wash filled with miniature nested birds & lacy filigree
 * - Ribbed burnt-terracotta upper-right fan, nestled pale ghost-dove, and round clockwork owl-bird
 *   on the right with oxidized moss-verdigris & madder-rose dry-brush washes
 * - Ruby-madder stamped birds dipping into the clean cream gesso negative space at lower-right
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

  /* ---- Helper: Dry-Brush Frottage Shader that Breaks Ink Organically Over Troweled Gesso ---- */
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
          if (s.a < 0.04) discard;

          // Raking-light troweled gesso plaster bump + dry-brush chalky skipping!
          vec2 gUv = vWorldPos.xy * 0.14;
          float h = texture2D(uGessoTex, gUv).r;
          float hR = texture2D(uGessoTex, gUv + vec2(0.004, 0.0)).r;
          float hU = texture2D(uGessoTex, gUv + vec2(0.0, 0.004)).r;
          float raking = clamp(0.88 + ((h - hR) + (h - hU)) * 2.2, 0.72, 1.15);

          vec4 n = texture2D(uFbm, gUv * 2.8);
          // Ink catches raised ridges of the plaster and reveals chalky ivory gesso speckles in troughs!
          float frottage = smoothstep(0.18, 0.78, h * 0.62 + n.r * 0.48);
          vec3 gessoCol = vec3(0.94, 0.91, 0.84) * raking;

          float alpha = s.a * mix(0.22, 1.0, frottage * 0.78 + 0.22) * uInkAmt;
          vec3 col = mix(gessoCol, s.rgb * raking, clamp(0.32 + 0.68 * frottage, 0.0, 1.0));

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

  /* ---- Shared Collagraph Woodblock Drawing Primitives on Canvas2D ---- */
  function drawClockworkMedallion(ctx, cx, cy, rad, color, r) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    // Outer ring & notched teeth
    ctx.lineWidth = Math.max(2, rad * 0.1);
    ctx.beginPath(); ctx.arc(cx, cy, rad, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = Math.max(1.4, rad * 0.055);
    ctx.beginPath(); ctx.arc(cx, cy, rad * 0.68, 0, Math.PI * 2); ctx.stroke();

    // Radial filigree spokes & scalloped lace triangles
    const spokes = 12;
    for (let i = 0; i < spokes; i++) {
      const a = (i / spokes) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * rad * 0.34, cy + Math.sin(a) * rad * 0.34);
      ctx.lineTo(cx + Math.cos(a) * rad * 0.96, cy + Math.sin(a) * rad * 0.96);
      ctx.stroke();
      const a2 = a + Math.PI / spokes;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * rad * 0.68, cy + Math.sin(a) * rad * 0.68);
      ctx.lineTo(cx + Math.cos(a2) * rad * 0.96, cy + Math.sin(a2) * rad * 0.96);
      ctx.stroke();
    }
    // Bold pale chalky circular eye in center with crisp dark rim
    ctx.fillStyle = 'rgba(240, 234, 220, 0.92)';
    ctx.beginPath(); ctx.arc(cx, cy, rad * 0.28, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(2, rad * 0.09);
    ctx.stroke();

    // Fine feathery dry-brush grain scratches (NO round Swiss-cheese holes!)
    ctx.strokeStyle = 'rgba(238, 231, 214, 0.35)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 16; i++) {
      const a = r() * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * rad * 0.35, cy + Math.sin(a) * rad * 0.35);
      ctx.lineTo(cx + Math.cos(a + 0.25) * rad * 0.95, cy + Math.sin(a + 0.25) * rad * 0.95);
      ctx.stroke();
    }
    ctx.restore();
  }

  function dryBrushWash(ctx, cx, cy, rx, ry, ang, color, r, density = 42) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ang);
    // Organic overlapping cloud-like monotype pigment blotches + curving feathery brush arcs!
    for (let i = 0; i < density; i++) {
      const a = r() * Math.PI * 2;
      const d = Math.pow(r(), 0.65);
      const sx = Math.cos(a) * rx * d * 0.85;
      const sy = Math.sin(a) * ry * d * 0.85;
      const rw = rx * (0.14 + r() * 0.26);
      const rh = ry * (0.1 + r() * 0.22);
      const g = ctx.createRadialGradient(sx, sy, 2, sx, sy, Math.max(rw, rh));
      g.addColorStop(0, color);
      g.addColorStop(0.65, color);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.globalAlpha = 0.14 + r() * 0.26;
      ctx.beginPath();
      ctx.ellipse(sx, sy, rw, rh, (r() - 0.5) * 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
    // Delicate curving feather & woodblock grain hatch strokes over the pigment wash
    ctx.strokeStyle = color;
    for (let i = 0; i < Math.floor(density * 0.7); i++) {
      const a = r() * Math.PI * 2;
      const d = r() * 0.82;
      const sx = Math.cos(a) * rx * d;
      const sy = Math.sin(a) * ry * d;
      const len = 18 + r() * 44;
      const ca = (r() - 0.5) * 1.2;
      ctx.globalAlpha = 0.22 + r() * 0.35;
      ctx.lineWidth = 1.2 + r() * 2.6;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo(sx + Math.cos(ca) * len * 0.5, sy + Math.sin(ca) * len * 0.5 - 10, sx + Math.cos(ca) * len, sy + Math.sin(ca) * len);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawLaceFiligree(ctx, cx, cy, rad, color, r) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.55;
    for (let i = 0; i < 24; i++) {
      const a = r() * Math.PI * 2;
      const d = r() * rad;
      const rr = 6 + r() * 22;
      ctx.lineWidth = 1.2 + r() * 2.0;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, rr, 0, Math.PI * 1.4);
      ctx.stroke();
    }
    ctx.restore();
  }

  /* ---- Layer 1 (Back): Sweeping Feathered Left Wing (Madder -> Indigo) & Right Fan (Terracotta -> Verdigris) ---- */
  function makeBackCollagraphTex() {
    const r = mulberry32(501);
    const c = document.createElement('canvas');
    c.width = 1280;
    c.height = 800;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 1280, 800);

    // 1. Upper-left ribbed brown-sepia feather crest rising behind central bird's head
    ctx.save();
    ctx.translate(390, 165);
    ctx.rotate(-0.42);
    for (let i = -4; i <= 4; i++) {
      ctx.strokeStyle = 'rgba(104, 62, 52, 0.72)';
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(i * 12, 85); ctx.lineTo(i * 6, -95); ctx.stroke();
    }
    for (let y = -80; y < 75; y += 16) {
      ctx.strokeStyle = 'rgba(84, 48, 42, 0.6)';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(-48, y); ctx.lineTo(48, y); ctx.stroke();
    }
    ctx.restore();

    // 2. Sweeping feathered left wing (weathered madder-crimson & soot-black feather fans!)
    dryBrushWash(ctx, 315, 290, 215, 115, -0.18, '#8c222e', r, 55);
    dryBrushWash(ctx, 240, 385, 230, 120, -0.25, '#262322', r, 50);
    drawLaceFiligree(ctx, 310, 340, 160, '#1e1b1a', r);
    // Feather tips fanning leftward cleanly into raw cream gesso
    for (let f = 0; f < 9; f++) {
      const fy = 220 + f * 32;
      dryBrushWash(ctx, 130 + (f % 2) * 25, fy, 115, 14, -0.12 + f * 0.03, f < 4 ? '#7a252e' : '#292625', r, 10);
    }

    // 3. Lower-left rich Prussian-indigo & charcoal frottage plumage!
    dryBrushWash(ctx, 255, 615, 220, 165, -0.35, '#2b427c', r, 68);
    dryBrushWash(ctx, 320, 665, 175, 120, -0.2, '#1f232c', r, 42);
    drawLaceFiligree(ctx, 265, 610, 155, '#192238', r);

    // 4. Upper-right ribbed burnt-terracotta wing fan & dove crest!
    dryBrushWash(ctx, 845, 245, 195, 135, -0.38, '#ab4d36', r, 55);
    // Ribbed woodblock feather stripes across terracotta fan
    ctx.save();
    ctx.translate(820, 270);
    ctx.rotate(-0.48);
    ctx.strokeStyle = 'rgba(238, 228, 208, 0.65)';
    ctx.lineWidth = 7;
    for (let k = -6; k <= 6; k++) {
      ctx.beginPath(); ctx.moveTo(k * 20, -110); ctx.lineTo(k * 16, 110); ctx.stroke();
    }
    ctx.restore();
    dryBrushWash(ctx, 1055, 175, 165, 105, 0.22, '#9e5c4a', r, 36);

    // 5. Right-side oxidized moss-verdigris green & madder-rose round bird body!
    dryBrushWash(ctx, 1045, 485, 185, 165, 0.12, '#447040', r, 62);
    dryBrushWash(ctx, 1020, 625, 160, 85, -0.22, '#962232', r, 38);
    drawLaceFiligree(ctx, 1035, 485, 150, '#223022', r);

    // 6. Moss green curving stem arching down from center-bottom + crimson stamped lower-right bird pendants!
    dryBrushWash(ctx, 560, 640, 115, 45, -0.68, '#4e7844', r, 24);
    dryBrushWash(ctx, 800, 635, 90, 52, 0.35, '#961e2b', r, 26);
    dryBrushWash(ctx, 915, 685, 85, 48, 0.15, '#8c1c28', r, 24);
    drawClockworkMedallion(ctx, 795, 625, 36, '#5c121a', r);

    // Clean sweeping negative-space gesso curve at bottom-center (iconic breathability of Painting 5!)
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.ellipse(665, 765, 155, 85, -0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  const backCollagraph = new THREE.Mesh(
    new THREE.PlaneGeometry(15.2, 9.5),
    makeFrottagePlateMat(makeBackCollagraphTex(), 0.96)
  );
  backCollagraph.position.set(0, 0, -1.2);
  scene.add(backCollagraph);

  /* ---- Layer 2 (Hero Foreground Relief): Tall Central Profile Dove with Clockwork Head & Chalky Neck! ---- */
  function makeHeroDoveTex() {
    const r = mulberry32(502);
    const c = document.createElement('canvas');
    c.width = 640;
    c.height = 896;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 640, 896);

    // Graceful upright dove silhouette (slender neck curving into full sculpted feathered breast!)
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(275, 195);
    ctx.bezierCurveTo(335, 220, 395, 300, 445, 415);
    ctx.bezierCurveTo(495, 535, 445, 710, 330, 815);
    ctx.bezierCurveTo(215, 760, 155, 610, 185, 455);
    ctx.bezierCurveTo(210, 340, 232, 265, 222, 195);
    ctx.closePath();

    // Luminous pale chalky-white neck transitioning smoothly into rich charcoal-umber & crimson-dusted body!
    const bodyGrad = ctx.createLinearGradient(240, 195, 390, 740);
    bodyGrad.addColorStop(0.0, '#6e4542');
    bodyGrad.addColorStop(0.24, '#e8e0cf'); // signature pale chalky throat/neck!
    bodyGrad.addColorStop(0.45, '#59534e');
    bodyGrad.addColorStop(0.72, '#242221');
    bodyGrad.addColorStop(1.0, '#3a322e');
    ctx.fillStyle = bodyGrad;
    ctx.fill();
    ctx.clip();

    // Intricate etched charcoal wing feathers & nested dark wheel medallion inside the torso!
    dryBrushWash(ctx, 355, 485, 165, 195, 0.25, '#1b1918', r, 55);
    dryBrushWash(ctx, 250, 560, 130, 165, -0.15, '#78262e', r, 32);
    drawLaceFiligree(ctx, 315, 515, 175, '#141212', r);
    drawClockworkMedallion(ctx, 310, 615, 72, '#2a1618', r);
    ctx.restore();

    // Subtle crisp dark ink outline along neck & chest
    ctx.strokeStyle = 'rgba(32, 24, 22, 0.72)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(275, 195);
    ctx.bezierCurveTo(335, 220, 395, 300, 445, 415);
    ctx.bezierCurveTo(495, 535, 445, 710, 330, 815);
    ctx.stroke();

    // Pointed triangular sepia-charcoal beak facing right!
    ctx.fillStyle = '#5e3c34';
    ctx.strokeStyle = '#241816';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(338, 122); ctx.lineTo(418, 140); ctx.lineTo(336, 162); ctx.closePath();
    ctx.fill(); ctx.stroke();

    // Iconic round spoked clockwork-wheel head!
    ctx.fillStyle = '#5e3b36';
    ctx.beginPath(); ctx.arc(268, 140, 74, 0, Math.PI * 2); ctx.fill();
    drawClockworkMedallion(ctx, 268, 140, 70, '#241715', r);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  const heroBird = new THREE.Mesh(
    new THREE.PlaneGeometry(6.1, 8.6),
    makeFrottagePlateMat(makeHeroDoveTex(), 0.98)
  );
  heroBird.position.set(-0.65, 0.35, -0.35);
  scene.add(heroBird);

  /* ---- 7 Nested Interactive Clockwork Medallions & Pale Ghost Birds (Rub Ink to Awaken!) ---- */
  function makeSmallCollagraphBirdTex(inkCol, accCol, facing, seed) {
    const r = mulberry32(seed);
    const c = document.createElement('canvas');
    c.width = c.height = 384;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 384, 384);
    ctx.save();
    if (facing < 0) { ctx.translate(384, 0); ctx.scale(-1, 1); }

    // Soft organic feathered bird silhouette
    dryBrushWash(ctx, 180, 235, 110, 85, -0.2, inkCol, r, 34);
    dryBrushWash(ctx, 145, 250, 95, 55, 0.25, accCol, r, 22);
    drawLaceFiligree(ctx, 185, 230, 85, inkCol, r);

    // Beak & spoked clockwork eye-head!
    ctx.fillStyle = inkCol;
    ctx.beginPath(); ctx.moveTo(235, 118); ctx.lineTo(290, 130); ctx.lineTo(235, 146); ctx.closePath(); ctx.fill();
    ctx.fillStyle = accCol;
    ctx.beginPath(); ctx.arc(192, 130, 56, 0, Math.PI * 2); ctx.fill();
    drawClockworkMedallion(ctx, 192, 130, 52, inkCol, r);

    ctx.restore();
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  const nestDefs = [
    { x: -4.4, y: 0.45, z: -0.1, s: 2.9, f: 1, ink: '#1e1d1c', acc: '#6e2830', name: 'Left Wing Owl-Wheel', seed: 61 },
    { x: -3.2, y: -2.0, z: 0.0, s: 2.4, f: 1, ink: '#243c78', acc: '#1d222e', name: 'Cobalt Wing Dove', seed: 62 },
    { x: 1.95, y: -0.95, z: 0.05, s: 2.35, f: -1, ink: '#5e5a54', acc: '#e0d8c8', name: 'Pale Ghost Dove', seed: 63 },
    { x: 3.75, y: 0.95, z: 0.05, s: 3.2, f: -1, ink: '#262b26', acc: '#446e42', name: 'Right Clockwork Owl', seed: 64 },
    { x: 1.65, y: -2.65, z: 0.1, s: 2.0, f: 1, ink: '#8f1f2b', acc: '#a64438', name: 'Madder Pendant Bird', seed: 65 },
    { x: 4.5, y: 3.1, z: -0.15, s: 2.5, f: -1, ink: '#6e4538', acc: '#ab4e36', name: 'Terracotta Crest Bird', seed: 66 },
  ];

  const nestedNodes = nestDefs.map((d, idx) => {
    const initInk = captureMode ? 0.96 : 0.24;
    const mat = makeFrottagePlateMat(makeSmallCollagraphBirdTex(d.ink, d.acc, d.f, d.seed), initInk);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(d.s, d.s), mat);
    mesh.position.set(d.x, d.y, d.z);
    scene.add(mesh);
    return {
      mesh,
      mat,
      targetInk: initInk,
      awake: captureMode,
      name: d.name,
      pitch: 330 * Math.pow(1.12246, idx),
      phase: idx * 1.1,
      baseY: d.y,
    };
  });

  /* ---- Playable Stamped Herald Bird + Awakened Murmuration Flock ---- */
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
      playerBird.position.x = THREE.MathUtils.clamp(pt.x, -5.8, 5.8);
      playerBird.position.y = THREE.MathUtils.clamp(pt.y, -3.6, 3.6);
      triggerInkPulse();
    }
  };

  setStatus('Glide over pale plaster birds (WASD) & Space or Click to rub collagraph ink across the gesso');

  /* ---- Full-Screen Knife-Troweled Gesso Relief & Antique Gilt Museum Border Post-Processing ---- */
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

      // Delicate antique brushed-gilt museum frame edge at top & bottom (exact detail from Painting 5!)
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
    playerBird.position.x = THREE.MathUtils.clamp(playerBird.position.x + ax.x * dt * 6.0, -5.8, 5.8);
    playerBird.position.y = THREE.MathUtils.clamp(playerBird.position.y + ax.y * dt * 6.0, -3.6, 3.6);
    if (Math.abs(ax.x) > 0.05) playerBird.scale.x = ax.x >= 0 ? 1 : -1;
    playerBird.rotation.z = Math.sin(elapsed * (6.0 + pulsePower * 8.0)) * 0.08;

    heroBird.position.y = 0.35 + Math.sin(elapsed * 0.8) * 0.05;

    for (const n of nestedNodes) {
      if (!n.awake && Math.hypot(playerBird.position.x - n.mesh.position.x, playerBird.position.y - n.mesh.position.y) < 1.35) {
        awakenNode(n);
      }
      n.mat.uniforms.uInkAmt.value = THREE.MathUtils.lerp(n.mat.uniforms.uInkAmt.value, n.targetInk, Math.min(1, dt * 4.5));
      if (n.awake) {
        n.mesh.position.y = n.baseY + Math.sin(elapsed * 1.4 + n.phase) * 0.05;
      }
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
