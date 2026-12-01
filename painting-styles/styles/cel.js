import * as THREE from 'three';
import {
  GLSL_NOISE,
  PainterlyPipeline,
  makeFbmTexture,
  mulberry32,
} from '../lib/common.js';

/**
 * 1960s Psychedelic Hand-Drawn Cel & Colored-Pencil Animation — "Carnival Boil"
 * Built as a true Three.js 2.5D/3D Multiplane Cel Animation Stand!
 * Features 2-frame hand-traced boiling ink line art swapping at 8-10fps,
 * powdery colored-pencil / chalk-pastel paper tooth shading, the giant sweeping
 * orange-and-white flame-swirl carnival mouth with the lavender ice-cream-hair
 * masked guy & striped-sweater pagoda-hat drinker, the fuzzy pastel-blue booth
 * with 4 smiling cone-heads, the chartreuse-lime foreground creature, zigzag
 * carnival pole, hanging lantern tower, and polka-dotted flying UFOs.
 */
export function createDemo(api) {
  const { renderer, input, audio, setStatus, captureMode } = api;
  const rand = mulberry32(1968);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#eef2f9');

  const camera = new THREE.PerspectiveCamera(36, window.innerWidth / window.innerHeight, 0.2, 100);
  camera.position.set(0, 0, 15.0);

  const fbmTex = makeFbmTexture(256, 1968);
  const steppedTime = { value: 0 };

  /* ---- Helper: Create 2-Frame Boiling Hand-Inked Pastel Cel Sprite Material ---- */
  function makeBoilingCelMat(drawFn, w = 512, h = 512) {
    const frames = [0, 1].map((fIdx) => {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      const r = mulberry32(1968 + fIdx * 997);
      // Helper to jitter points subtly between frame 0 & frame 1 for real hand-traced boil!
      const j = (amp = 2.6) => (r() - 0.5) * amp;
      drawFn(ctx, w, h, j, r);

      // Apply authentic Prismacolor / chalk-pastel grainy tooth across painted pixels!
      ctx.globalCompositeOperation = 'source-atop';
      for (let i = 0; i < Math.floor((w * h) / 48); i++) {
        const px = r() * w;
        const py = r() * h;
        ctx.fillStyle = r() > 0.45 ? 'rgba(246, 248, 252, 0.24)' : 'rgba(40, 32, 48, 0.09)';
        ctx.fillRect(px, py, 1.8 + r() * 2.4, 1.8 + r() * 2.4);
      }
      ctx.globalCompositeOperation = 'source-over';

      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      return tex;
    });

    const mat = new THREE.MeshBasicMaterial({
      map: frames[0],
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    mat.userData.frames = frames;
    return mat;
  }

  const boilingMats = [];
  function registerCel(mat) {
    boilingMats.push(mat);
    return mat;
  }

  /* ---- Layer 0: Powdery Pastel-Washed Animation Paper Sky & Carnival Horizon ---- */
  const skyMat = registerCel(
    makeBoilingCelMat((ctx, w, h, j) => {
      // Pale luminous lavender-white paper sky wash
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#e3e8f6');
      bg.addColorStop(0.55, '#eef1f8');
      bg.addColorStop(1, '#e6ecf6');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Soft pastel sky brush streaks
      for (let i = 0; i < 36; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(182, 198, 245, 0.16)' : 'rgba(255, 255, 255, 0.24)';
        ctx.beginPath();
        ctx.ellipse((i * 73) % w, (i * 51) % h, 90, 26, -0.1, 0, Math.PI * 2);
        ctx.fill();
      }

      // Background Carnival Buildings & Attractions on Upper Right (Matching Painting 3!)
      // 1. Orange/Yellow small dome kiosk behind center
      ctx.fillStyle = '#ffa214';
      ctx.strokeStyle = '#1b1416';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(w * 0.56, h * 0.34, w * 0.1, h * 0.22, 22);
      ctx.fill(); ctx.stroke();

      // 2. Red-roofed striped hanging carnival tower & guy-wires (upper-right center!)
      const tx = w * 0.81;
      const ty = h * 0.08;
      ctx.strokeStyle = '#1f2348';
      ctx.lineWidth = 2.2;
      for (let k = -3; k <= 3; k++) {
        ctx.beginPath();
        ctx.moveTo(tx + k * 14 + j(2), ty + 48);
        ctx.lineTo(tx + k * 24 + j(2), ty + 148);
        ctx.stroke();
      }
      // Red/teal/orange striped tower cylinder
      const stripes = ['#ff3b14', '#26a8b8', '#ff7a00', '#2b68d6', '#ff3b14'];
      for (let s = 0; s < stripes.length; s++) {
        ctx.fillStyle = stripes[s];
        ctx.fillRect(tx - 24 + j(1.5), ty + 52 + s * 17, 48, 17);
      }
      ctx.strokeStyle = '#181416';
      ctx.lineWidth = 3;
      ctx.strokeRect(tx - 24, ty + 52, 48, 85);
      // Top umbrella canopy & spire
      ctx.fillStyle = '#ff2a18';
      ctx.beginPath(); ctx.moveTo(tx - 48, ty + 52); ctx.lineTo(tx, ty + 28); ctx.lineTo(tx + 48, ty + 52); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#181416';
      ctx.fillRect(tx - 4, ty - 10, 8, 38);

      // 3. Little hanging red & blue carnival gondolas between pole and tower
      const gondolas = [[w * 0.635, h * 0.19, '#32a8c8'], [w * 0.725, h * 0.17, '#ff2668']];
      for (const [gx, gy, gc] of gondolas) {
        ctx.fillStyle = gc;
        ctx.beginPath(); ctx.roundRect(gx - 22 + j(2), gy + j(2), 44, 38, 8); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#ffe01b';
        ctx.fillRect(gx - 12, gy + 10, 24, 14);
      }
    }, 1024, 576)
  );
  const skyPlane = new THREE.Mesh(new THREE.PlaneGeometry(26.0, 15.0), skyMat);
  skyPlane.position.set(0, 0, -4.5);
  scene.add(skyPlane);

  /* ---- Layer 1: Black-and-Orange Flame-Zigzag Carnival Pole ---- */
  const poleMat = registerCel(
    makeBoilingCelMat((ctx, w, h, j) => {
      ctx.fillStyle = '#181624';
      ctx.fillRect(w * 0.28, 0, w * 0.44, h);
      // Vivid orange jagged flame triangles wrapping up the pole!
      ctx.fillStyle = '#ff5800';
      for (let y = 10; y < h; y += 64) {
        ctx.beginPath();
        ctx.moveTo(w * 0.28, y + j(3));
        ctx.lineTo(w * 0.72, y + 22 + j(3));
        ctx.lineTo(w * 0.28, y + 46 + j(3));
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(w * 0.72, y + 32 + j(3));
        ctx.lineTo(w * 0.28, y + 54 + j(3));
        ctx.lineTo(w * 0.72, y + 72 + j(3));
        ctx.closePath();
        ctx.fill();
      }
      ctx.strokeStyle = '#141016';
      ctx.lineWidth = 4;
      ctx.strokeRect(w * 0.28, 0, w * 0.44, h);
    }, 192, 640)
  );
  const poleMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.45, 9.6), poleMat);
  poleMesh.position.set(2.95, 1.3, -2.5);
  scene.add(poleMesh);

  /* ---- Layer 2: Floating Red-and-Purple Polka-Dotted UFO Saucers (Top Right!) ---- */
  const ufoMat = registerCel(
    makeBoilingCelMat((ctx, w, h, j) => {
      ctx.strokeStyle = '#24184a';
      ctx.lineWidth = 5;
      // Outer purple ring & bright red saucer body with white polka ovals!
      ctx.fillStyle = '#ff2818';
      ctx.beginPath(); ctx.ellipse(w * 0.5 + j(2), h * 0.56 + j(2), w * 0.44, h * 0.26, -0.05, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#7350e8';
      ctx.beginPath(); ctx.ellipse(w * 0.5 + j(2), h * 0.56 + j(2), w * 0.34, h * 0.16, -0.05, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      // White chalk polka-dots around rim
      ctx.fillStyle = '#f5f6fc';
      for (const [dx, dy] of [[-0.26, 0.04], [0, 0.12], [0.26, 0.02], [-0.14, -0.08], [0.15, -0.09]]) {
        ctx.beginPath(); ctx.ellipse(w * (0.5 + dx), h * (0.56 + dy), 18, 10, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
    }, 320, 192)
  );

  const clickables = [];
  const ufos = [];
  for (const [ux, uy, uz, us, phase] of [[6.8, 3.7, -2.1, 2.5, 0], [6.6, 2.55, -1.8, 2.7, 1.8], [7.2, 1.5, -2.2, 2.0, 3.2]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(us, us * 0.6), ufoMat);
    m.position.set(ux, uy, uz);
    m.userData = { baseY: uy, phase, bounce: 0 };
    scene.add(m);
    ufos.push(m);
    clickables.push({ obj: m, group: m, name: 'Polka-Dot UFO', pitch: 659.25 + phase * 60 });
  }

  /* ---- Layer 3: Fuzzy Pastel-Blue Open-Mouthed Booth with 4 Smiling Cone-Heads (Right Midground!) ---- */
  const blueBoothMat = registerCel(
    makeBoilingCelMat((ctx, w, h, j) => {
      // Soft fuzzy chalk-pastel blue outer halo!
      const halo = ctx.createRadialGradient(w * 0.52, h * 0.52, 80, w * 0.52, h * 0.52, w * 0.48);
      halo.addColorStop(0, 'rgba(98, 134, 245, 0.96)');
      halo.addColorStop(0.76, 'rgba(116, 148, 248, 0.82)');
      halo.addColorStop(0.92, 'rgba(140, 168, 250, 0.35)');
      halo.addColorStop(1, 'rgba(140, 168, 250, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.ellipse(w * 0.52, h * 0.52, w * 0.46, h * 0.44, 0, 0, Math.PI * 2);
      ctx.fill();

      // Open smiling C-shaped mouth interior (pale chalky lavender-white, OPEN on right side!)
      ctx.fillStyle = '#e8ecf8';
      ctx.beginPath();
      ctx.moveTo(w * 0.95 + j(3), h * 0.34 + j(3));
      ctx.quadraticCurveTo(w * 0.24, h * 0.28, w * 0.22, h * 0.56);
      ctx.quadraticCurveTo(w * 0.22, h * 0.78, w * 0.95 + j(3), h * 0.70 + j(3));
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#ff2618';
      ctx.lineWidth = 14;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(w * 0.92 + j(3), h * 0.34 + j(3));
      ctx.quadraticCurveTo(w * 0.24, h * 0.28, w * 0.22, h * 0.56);
      ctx.quadraticCurveTo(w * 0.22, h * 0.78, w * 0.92 + j(3), h * 0.70 + j(3));
      ctx.stroke();

      // Two dark cobalt oval eyes perched on top of the fuzzy blue head
      ctx.fillStyle = '#1b2888';
      ctx.beginPath(); ctx.ellipse(w * 0.42 + j(2), h * 0.19 + j(2), 34, 18, -0.15, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(w * 0.72 + j(2), h * 0.18 + j(2), 36, 18, 0.1, 0, Math.PI * 2); ctx.fill();

      // 4 Smiling Cone-Headed Creatures Seated Inside the Blue Mouth (Matching Painting 3!)
      const cones = [
        { x: 0.33, s: 0.72, shirt: '#ff7a18' },
        { x: 0.49, s: 0.96, shirt: '#2da848' },
        { x: 0.65, s: 1.0, shirt: '#1a42e0' },
        { x: 0.81, s: 0.95, shirt: '#ff2b18' },
      ];
      for (const c of cones) {
        const cx = w * c.x + j(2);
        const baseY = h * 0.68 + j(2);
        const hh = 116 * c.s;
        const ww = 42 * c.s;

        // Shirt collar base
        ctx.fillStyle = c.shirt;
        ctx.strokeStyle = '#1a1414';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(cx - ww * 1.15, baseY);
        ctx.quadraticCurveTo(cx, baseY - 42 * c.s, cx + ww * 1.15, baseY);
        ctx.closePath();
        ctx.fill(); ctx.stroke();

        // Pointy peach-orange cone head!
        ctx.fillStyle = '#eba46e';
        ctx.beginPath();
        ctx.moveTo(cx - ww * 0.95, baseY - 22 * c.s);
        ctx.quadraticCurveTo(cx - ww * 0.45, baseY - hh * 0.85, cx + j(2), baseY - hh);
        ctx.quadraticCurveTo(cx + ww * 0.45, baseY - hh * 0.85, cx + ww * 0.95, baseY - 22 * c.s);
        ctx.quadraticCurveTo(cx, baseY - 8 * c.s, cx - ww * 0.95, baseY - 22 * c.s);
        ctx.closePath();
        ctx.fill(); ctx.stroke();

        // Tiny goofy eyes & cheerful smile!
        ctx.fillStyle = '#1a1414';
        ctx.beginPath();
        ctx.arc(cx - 10 * c.s, baseY - hh * 0.45, 3.8 * c.s, 0, Math.PI * 2);
        ctx.arc(cx + 10 * c.s, baseY - hh * 0.45, 3.8 * c.s, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(cx, baseY - hh * 0.34, 9 * c.s, 0.1, Math.PI - 0.1);
        ctx.stroke();
      }
    }, 640, 512)
  );
  const blueBooth = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 5.6), blueBoothMat);
  blueBooth.position.set(5.35, 0.45, -1.0);
  blueBooth.userData = { baseY: 0.45, bounce: 0 };
  scene.add(blueBooth);
  clickables.push({ obj: blueBooth, group: blueBooth, name: 'Blue Cone-Head Booth', pitch: 523.25 });

  /* ---- Layer 4: Giant Sweeping Orange-and-White Flame-Swirl Open-Mouthed Carnival Pod (Hero Left!) ---- */
  const orangePodBackMat = registerCel(
    makeBoilingCelMat((ctx, w, h, j) => {
      // Sweeping giant C-curved bright tangerine-orange spiral body curving smoothly right & down!
      ctx.fillStyle = '#ff7200';
      ctx.beginPath();
      ctx.moveTo(w * 0.82 + j(3), h * 0.13 + j(3));
      ctx.bezierCurveTo(w * 0.72, -h * 0.08, w * 0.04, -h * 0.06, -w * 0.06, h * 0.36);
      ctx.bezierCurveTo(-w * 0.08, h * 0.96, w * 0.36, h * 1.08, w * 0.84, h * 1.02);
      ctx.quadraticCurveTo(w * 0.88, h * 0.78, w * 0.78, h * 0.65);
      ctx.bezierCurveTo(w * 0.66, h * 0.82, w * 0.28, h * 0.82, w * 0.26, h * 0.48);
      ctx.bezierCurveTo(w * 0.25, h * 0.18, w * 0.65, h * 0.14, w * 0.82 + j(3), h * 0.13 + j(3));
      ctx.closePath();
      ctx.fill();

      // Smooth flowing powdery-white spiral flame stripe curling smoothly along the orange shell!
      ctx.fillStyle = '#eef4fc';
      ctx.beginPath();
      ctx.moveTo(w * 0.56, h * 0.06);
      ctx.bezierCurveTo(w * 0.14, h * 0.1, w * 0.06, h * 0.42, w * 0.14, h * 0.68);
      ctx.bezierCurveTo(w * 0.22, h * 0.92, w * 0.58, h * 0.95, w * 0.76, h * 0.78);
      ctx.bezierCurveTo(w * 0.54, h * 0.84, w * 0.26, h * 0.72, w * 0.22, h * 0.46);
      ctx.bezierCurveTo(w * 0.2, h * 0.26, w * 0.36, h * 0.14, w * 0.56, h * 0.06);
      ctx.closePath();
      ctx.fill();

      // Crisp pale chalky interior backdrop of the giant mouth
      ctx.fillStyle = '#edf1f7';
      ctx.beginPath();
      ctx.moveTo(w * 0.88, h * 0.18);
      ctx.bezierCurveTo(w * 0.28, h * 0.12, w * 0.24, h * 0.56, w * 0.34, h * 0.72);
      ctx.lineTo(w * 0.9, h * 0.66);
      ctx.closePath();
      ctx.fill();

      // Vivid scarlet-red inner lip outline framing the open mouth!
      ctx.strokeStyle = '#ff2214';
      ctx.lineWidth = 18;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(w * 0.88 + j(3), h * 0.16 + j(3));
      ctx.bezierCurveTo(w * 0.26, h * 0.12, w * 0.22, h * 0.58, w * 0.36, h * 0.74);
      ctx.stroke();

      // Two bold black oval eyes perched right on the top orange rim!
      ctx.fillStyle = '#181414';
      ctx.beginPath(); ctx.ellipse(w * 0.48 + j(2), h * 0.07 + j(2), 48, 22, -0.1, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(w * 0.74 + j(2), h * 0.075 + j(2), 46, 20, 0.14, 0, Math.PI * 2); ctx.fill();
    }, 896, 768)
  );
  const orangePodGroup = new THREE.Group();
  orangePodGroup.position.set(-2.9, -0.05, 0.2);
  scene.add(orangePodGroup);

  const orangePodBack = new THREE.Mesh(new THREE.PlaneGeometry(11.6, 10.0), orangePodBackMat);
  orangePodGroup.add(orangePodBack);
  clickables.push({ obj: orangePodBack, group: orangePodGroup, name: 'Orange Spiral Booth', pitch: 392 });

  /* ---- Layer 5: Hand-Inked 1960s Underground-Comic Characters Sitting at the Counter! ---- */
  const charactersMat = registerCel(
    makeBoilingCelMat((ctx, w, h, j) => {
      const ink = '#1b1516';
      ctx.strokeStyle = ink;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // === CHARACTER A (Left): Lavender Masked Soft-Serve Ice-Cream-Hair Guy! ===
      // Muscular lavender torso & arms
      ctx.fillStyle = '#e8c0f5';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(118 + j(2), 455);
      ctx.quadraticCurveTo(104, 330, 148, 275);
      ctx.lineTo(265, 275);
      ctx.quadraticCurveTo(308, 330, 316, 455);
      ctx.closePath();
      ctx.fill(); ctx.stroke();

      // Head profile with expressive grumpy jutting jaw & pointed chin!
      ctx.fillStyle = '#e8c0f5';
      ctx.beginPath();
      ctx.moveTo(156, 290);
      ctx.bezierCurveTo(148, 220, 174, 180, 232, 186);
      ctx.bezierCurveTo(286, 192, 294, 240, 296, 260); // jutting mouth
      ctx.lineTo(276, 286);
      ctx.quadraticCurveTo(234, 318, 178, 308);
      ctx.closePath();
      ctx.fill(); ctx.stroke();

      // Little blue hair tuft under the mint ice-cream hair
      ctx.fillStyle = '#2442c8';
      ctx.beginPath(); ctx.roundRect(156, 212, 34, 38, 6); ctx.fill(); ctx.stroke();

      // Tall swirling mint-aqua soft-serve ice cream hairdo!
      ctx.fillStyle = '#92fff2';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(154 + j(2), 218);
      ctx.bezierCurveTo(132, 188, 152, 148, 178, 142);
      ctx.bezierCurveTo(162, 108, 198, 72, 218, 56 + j(2));
      ctx.bezierCurveTo(230, 28, 214, 14, 224, 14);
      ctx.bezierCurveTo(256, 36, 258, 86, 282, 106);
      ctx.bezierCurveTo(306, 128, 296, 174, 276, 196);
      ctx.quadraticCurveTo(222, 224, 154, 218);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
      // Subtle mint swirl crease lines
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(176, 146); ctx.quadraticCurveTo(226, 156, 272, 134);
      ctx.moveTo(188, 96); ctx.quadraticCurveTo(228, 104, 256, 86);
      ctx.stroke();

      // Pointed Scarlet Superhero Domino Mask & Squinting Eyes!
      ctx.fillStyle = '#ff2818';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(184, 198);
      ctx.lineTo(234, 206);
      ctx.lineTo(288, 194);
      ctx.lineTo(278, 228);
      ctx.lineTo(234, 224);
      ctx.lineTo(192, 232);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
      // Small eye slits
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.ellipse(222, 214, 12, 6, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(262, 212, 12, 6, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = ink;
      ctx.beginPath(); ctx.arc(224, 214, 3.5, 0, Math.PI * 2); ctx.arc(264, 212, 3.5, 0, Math.PI * 2); ctx.fill();

      // Expressive grumpy underbite teeth grin!
      ctx.fillStyle = '#ffffff';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(236, 260); ctx.lineTo(298, 254); ctx.lineTo(290, 272); ctx.lineTo(236, 270);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      for (let x = 250; x <= 284; x += 11) {
        ctx.beginPath(); ctx.moveTo(x, 256); ctx.lineTo(x, 270); ctx.stroke();
      }

      // Purple beaded necklace
      ctx.fillStyle = '#70448c';
      for (let b = 0; b < 8; b++) {
        const bx = 178 + b * 14;
        const by = 304 + Math.sin((b / 7) * Math.PI) * 28;
        ctx.beginPath(); ctx.arc(bx, by, 9, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }

      // Dark green wristband & white cup held on counter!
      ctx.fillStyle = '#296b2c';
      ctx.beginPath(); ctx.roundRect(194, 384, 54, 48, 6); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#f2f5fa';
      ctx.beginPath(); ctx.roundRect(262, 376, 48, 62, 8); ctx.fill(); ctx.stroke();
      // Lavender fingers wrapping around cup
      ctx.fillStyle = '#e8c0f5';
      for (let f = 0; f < 3; f++) {
        ctx.beginPath(); ctx.roundRect(244, 392 + f * 14, 38, 12, 5); ctx.fill(); ctx.stroke();
      }

      // === CHARACTER B (Right): Striped-Sweater Smiling Drinker with Pagoda Cup Hat! ===
      // Yellow & Cobalt Horizontal Striped Sweater
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(350 + j(2), 455);
      ctx.quadraticCurveTo(334, 355, 362, 294);
      ctx.lineTo(488, 294);
      ctx.quadraticCurveTo(518, 355, 504, 455);
      ctx.closePath();
      ctx.fillStyle = '#ffe01b';
      ctx.fill();
      ctx.clip();
      ctx.fillStyle = '#2e74f0';
      for (let sy = 315; sy < 455; sy += 42) {
        ctx.fillRect(320, sy, 220, 20);
      }
      ctx.restore();
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(350, 455); ctx.quadraticCurveTo(334, 355, 362, 294);
      ctx.lineTo(488, 294); ctx.quadraticCurveTo(518, 355, 504, 455); ctx.closePath();
      ctx.stroke();

      // Yellow wide collar & pink sleeves holding red soda glass with straw!
      ctx.fillStyle = '#ffe01b';
      ctx.beginPath(); ctx.ellipse(425, 298, 72, 28, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

      ctx.fillStyle = '#ff68a8';
      ctx.beginPath(); ctx.moveTo(354, 450); ctx.lineTo(408, 366); ctx.lineTo(426, 380); ctx.lineTo(382, 452); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(494, 450); ctx.lineTo(448, 390); ctx.lineTo(432, 404); ctx.lineTo(466, 452); ctx.closePath(); ctx.fill(); ctx.stroke();

      // Red drink glass & black straw
      ctx.fillStyle = '#b8281c';
      ctx.beginPath(); ctx.roundRect(402, 396, 42, 56, 6); ctx.fill(); ctx.stroke();
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(426, 404); ctx.lineTo(418, 342); ctx.stroke();

      // Black bob hair + warm tangerine-orange round face!
      ctx.fillStyle = '#181416';
      ctx.beginPath(); ctx.ellipse(424, 214, 58, 66, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ff8a24';
      ctx.beginPath(); ctx.ellipse(424 + j(2), 236 + j(2), 48, 56, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

      // Cute eyes, broad wavy cartoon nose-line & tiny cheerful open mouth
      ctx.fillStyle = ink;
      ctx.beginPath(); ctx.arc(406, 214, 5.5, 0, Math.PI * 2); ctx.arc(442, 214, 5.5, 0, Math.PI * 2); ctx.fill();
      ctx.lineWidth = 3.6;
      ctx.beginPath();
      ctx.moveTo(394, 244); ctx.quadraticCurveTo(408, 258, 424, 246); ctx.quadraticCurveTo(440, 258, 454, 244);
      ctx.stroke();
      ctx.fillStyle = '#241414';
      ctx.beginPath(); ctx.ellipse(424, 270, 10, 6, 0, 0, Math.PI * 2); ctx.fill();

      // Magenta dome beanie + 3-tiered geometric beige pagoda cup hat!
      ctx.fillStyle = '#ff2880';
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(424, 190, 44, Math.PI, Math.PI * 2); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#e8cab0';
      for (let t = 0; t < 3; t++) {
        const bw = 34 + t * 14;
        const by = 128 - t * 34;
        ctx.beginPath();
        ctx.moveTo(424 - bw * 0.45, by + 34);
        ctx.lineTo(424 - bw * 0.56, by);
        ctx.lineTo(424 + bw * 0.56, by);
        ctx.lineTo(424 + bw * 0.45, by + 34);
        ctx.closePath();
        ctx.fill(); ctx.stroke();
      }
    }, 640, 512)
  );
  const charsMesh = new THREE.Mesh(new THREE.PlaneGeometry(7.9, 5.7), charactersMat);
  charsMesh.position.set(1.75, 0.8, 0.55);
  orangePodGroup.add(charsMesh);

  /* ---- Layer 6: Curved White-and-Scarlet Counter Table in Front of the Characters! ---- */
  const counterMat = registerCel(
    makeBoilingCelMat((ctx, w, h, j) => {
      ctx.fillStyle = '#f5f7fc';
      ctx.strokeStyle = '#ff2214';
      ctx.lineWidth = 22;
      ctx.beginPath();
      ctx.ellipse(w * 0.5 + j(2), h * 0.46 + j(2), w * 0.44, h * 0.28, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }, 640, 192)
  );
  const counterMesh = new THREE.Mesh(new THREE.PlaneGeometry(7.4, 1.95), counterMat);
  counterMesh.position.set(1.7, -1.35, 0.85);
  orangePodGroup.add(counterMesh);

  /* ---- Layer 7: Chartreuse-Lime Foreground Creature Dome (Bottom-Right Corner!) ---- */
  const limeMat = registerCel(
    makeBoilingCelMat((ctx, w, h, j) => {
      // Bright chartreuse-lime body
      ctx.fillStyle = '#8ee200';
      ctx.strokeStyle = '#204208';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(w * 0.55, h * 0.68, w * 0.46, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Tilted black oval eye & cobalt/red lip rim at bottom-right!
      ctx.fillStyle = '#181414';
      ctx.beginPath(); ctx.ellipse(w * 0.66 + j(2), h * 0.48 + j(2), 28, 62, -0.58, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#1b3be8';
      ctx.strokeStyle = '#ff2214';
      ctx.lineWidth = 14;
      ctx.beginPath(); ctx.arc(w * 0.78, h * 0.86, w * 0.28, Math.PI * 0.9, Math.PI * 1.9); ctx.fill(); ctx.stroke();
    }, 512, 448)
  );
  const limePod = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 5.9), limeMat);
  limePod.position.set(5.45, -3.15, 1.85);
  limePod.userData = { baseY: -3.15, bounce: 0 };
  scene.add(limePod);
  clickables.push({ obj: limePod, group: limePod, name: 'Lime Carnival Creature', pitch: 330 });

  /* ---- Playable Bouncing Cone-Headed Carnival Hopper ---- */
  const hopperMat = registerCel(
    makeBoilingCelMat((ctx, w, h, j) => {
      ctx.strokeStyle = '#181414';
      ctx.lineWidth = 6;
      // Striped sweater body
      ctx.fillStyle = '#ffe01b';
      ctx.beginPath(); ctx.roundRect(w * 0.26, h * 0.54, w * 0.48, h * 0.38, 16); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ff2a78';
      ctx.fillRect(w * 0.28, h * 0.64, w * 0.44, 18);
      ctx.fillRect(w * 0.28, h * 0.78, w * 0.44, 18);
      // Pointy orange cone head with grinning face!
      ctx.fillStyle = '#ff942e';
      ctx.beginPath();
      ctx.moveTo(w * 0.24, h * 0.56); ctx.lineTo(w * 0.5 + j(3), h * 0.08 + j(3)); ctx.lineTo(w * 0.76, h * 0.56);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#181414';
      ctx.beginPath(); ctx.arc(w * 0.43, h * 0.38, 8, 0, Math.PI * 2); ctx.arc(w * 0.57, h * 0.38, 8, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(w * 0.5, h * 0.44, 16, 0.1, Math.PI - 0.1); ctx.stroke();
    }, 256, 256)
  );
  const player = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 2.1), hopperMat);
  player.position.set(1.4, -2.5, 2.4);
  scene.add(player);
  if (captureMode) player.visible = false;

  let py = 0;
  let pvy = 0;
  let carnivalScore = 0;
  let orbitYaw = 0;

  function triggerBoing(pitch = 440, label = '') {
    carnivalScore++;
    audio.chord([pitch, pitch * 1.25, pitch * 1.5], 0.35, 'square', 0.032);
    if (label) setStatus(`Rang ${label}! Carnival chimes: ${carnivalScore}`);
  }

  input.onAction = () => {
    if (py <= 0.05) {
      pvy = 10.2;
      audio.chime(440, 0.22, 'triangle', 0.06);
    }
  };

  const raycaster = new THREE.Raycaster();
  input.onClick = (ndc) => {
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(clickables.map((c) => c.obj));
    if (hits.length > 0) {
      const found = clickables.find((c) => c.obj === hits[0].object);
      if (found) {
        found.group.userData.bounce = 1.0;
        triggerBoing(found.pitch, found.name);
      }
    } else {
      input.onAction();
    }
  };

  setStatus('Hop around (WASD + Space) & Click any carnival pod or UFO to ring 10fps chimes!');

  /* ---- Full-Screen 16mm Vintage Animation Projector & Paper-Grain Post-Processing ---- */
  const postFrag = /* glsl */ `
    ${GLSL_NOISE}
    uniform sampler2D uColorTex;
    uniform sampler2D uFbm;
    uniform float uStepTime;
    varying vec2 vUv;

    void main() {
      // Subtle 10fps 16mm film-gate micro-jitter!
      vec2 jitter = vec2(hash21(vec2(uStepTime, 1.0)) - 0.5, hash21(vec2(uStepTime, 2.0)) - 0.5) * 0.0016;
      vec2 uv = vUv + jitter;
      vec3 c = texture2D(uColorTex, uv).rgb;

      // Toothy warm animation paper texture & slight vibrant Technicolor saturation
      vec4 paper = texture2D(uFbm, uv * vec2(10.0, 6.5) + vec2(uStepTime * 0.04, 0.0));
      c *= (0.96 + paper.r * 0.08);
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      c = mix(vec3(l), c, 1.12);

      // Soft warm projector falloff at corners
      float vig = smoothstep(1.26, 0.45, length((vUv - 0.5) * vec2(1.06, 1.04)));
      c *= mix(0.88, 1.0, vig);

      gl_FragColor = vec4(c, 1.0);
    }
  `;

  const pipeline = new PainterlyPipeline(renderer, scene, camera, postFrag, {
    uFbm: { value: fbmTex },
    uStepTime: steppedTime,
  });

  function update(dt, elapsed) {
    // 8-10fps stepped hand-traced animation boil!
    const frameIdx = Math.floor(elapsed * 8.0) % 2;
    const tStep = Math.floor(elapsed * 10.0) / 10.0;
    steppedTime.value = tStep;

    for (const m of boilingMats) {
      if (m.map !== m.userData.frames[frameIdx]) {
        m.map = m.userData.frames[frameIdx];
      }
    }

    const drag = input.consumeDrag();
    orbitYaw = THREE.MathUtils.clamp(orbitYaw - drag.dx * 0.0038, -0.35, 0.35);

    const ax = input.axis();
    player.position.x = THREE.MathUtils.clamp(player.position.x + ax.x * dt * 6.5, -6.5, 6.5);
    if (Math.abs(ax.x) > 0.05 && py <= 0.02) pvy = 4.2;
    pvy -= 24.0 * dt;
    py += pvy * dt;
    if (py < 0) { py = 0; pvy = 0; }
    player.position.y = -2.5 + Math.round(py * 10) / 10;

    // Gentle stepped 10fps playful bobbing on characters & UFOs!
    charsMesh.position.y = 0.55 + Math.sin(tStep * 3.5) * 0.07;
    for (const u of ufos) {
      u.position.y = u.userData.baseY + Math.sin(tStep * 2.4 + u.userData.phase) * 0.18;
      u.rotation.z = Math.sin(tStep * 2.0 + u.userData.phase) * 0.06;
    }

    for (const c of clickables) {
      if (c.group.userData.bounce > 0) {
        c.group.userData.bounce = Math.max(0, c.group.userData.bounce - dt * 2.8);
        const b = Math.sin(c.group.userData.bounce * Math.PI * 2) * 0.1 * c.group.userData.bounce;
        c.group.scale.set(1 + b, 1 - b, 1);
      } else {
        c.group.scale.set(1, 1, 1);
      }
    }

    const tx = captureMode ? 0 : Math.sin(orbitYaw) * 8.5 + player.position.x * 0.14;
    const tz = captureMode ? 15.0 : 15.0 + (Math.cos(orbitYaw) - 1) * 3.0;
    camera.position.lerp(new THREE.Vector3(tx, 0, tz), captureMode ? 1 : Math.min(1, dt * 6));
    camera.lookAt(0, 0, 0);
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
