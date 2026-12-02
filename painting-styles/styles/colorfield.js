import * as THREE from 'three';
import {
  GLSL_NOISE,
  PainterlyPipeline,
  fitHeroCamZ,
  makeFbmTexture,
  makeTubeLine3D,
} from '../lib/common.js';

/**
 * Modernist Color-Field & Fine Ink — "Chromatic Monoliths"
 * 100% True 3D Beveled ExtrudeGeometry Monoliths + True 3D TubeGeometry Hairline Ink Curves
 * framed at the exact 3:4 portrait aspect ratio of Painting 1 (world W=7.5, H=10.0).
 */
export function createDemo(api) {
  const { renderer, input, audio, setStatus, captureMode } = api;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#23221f');

  const FOV = 36;
  const ASPECT = 0.75;
  const H = 10.0;
  const W = H * ASPECT; // 7.5
  const HERO_Z = fitHeroCamZ(H, ASPECT, ASPECT, FOV, 1.0);

  const camera = new THREE.PerspectiveCamera(FOV, window.innerWidth / window.innerHeight, 0.2, 120);
  const fbmTex = makeFbmTexture(256, 33);
  const sharedTime = { value: 0 };

  // Convert exact normalized painting (u, v) at depth z -> perspective-aligned 3D world coords
  const persp = (z) => (HERO_Z - z) / HERO_Z;
  const wx = (u, z = 0) => (u - 0.5) * W * persp(z);
  const wy = (v, z = 0) => (0.5 - v) * H * persp(z);

  /* ---- Satin Glazed Oil Color-Field Shader (Soft Scumble + Subtle Rim Glow) ---- */
  function makeOilFieldMat(colA, colB, opts = {}) {
    return new THREE.ShaderMaterial({
      uniforms: {
        uColA: { value: new THREE.Color(colA) },
        uColB: { value: new THREE.Color(colB || colA) },
        uGlow: { value: new THREE.Color(opts.glow || colA) },
        uGlowAmt: { value: opts.glowAmt ?? 0.0 },
        uFbm: { value: fbmTex },
        uTime: sharedTime,
      },
      vertexShader: /* glsl */ `
        varying vec3 vNormal;
        varying vec3 vWorldPos;
        varying vec3 vLocal;
        void main() {
          vLocal = position;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColA;
        uniform vec3 uColB;
        uniform vec3 uGlow;
        uniform float uGlowAmt;
        uniform sampler2D uFbm;
        varying vec3 vNormal;
        varying vec3 vWorldPos;
        varying vec3 vLocal;
        void main() {
          vec3 N = normalize(vNormal);
          vec3 L = normalize(vec3(0.32, 0.55, 0.92));
          float ndl = dot(N, L) * 0.5 + 0.5;

          vec4 n1 = texture2D(uFbm, vWorldPos.xy * 0.42);
          vec4 n2 = texture2D(uFbm, vWorldPos.xy * 1.45);
          float scumble = clamp(n1.r * 0.65 + n2.g * 0.35 + (vWorldPos.y + 5.0) * 0.03, 0.0, 1.0);
          vec3 col = mix(uColA, uColB, scumble);

          // Satin gallery lighting on beveled 3D sides while keeping front face luminous
          col *= mix(0.76, 1.04, smoothstep(0.15, 0.88, ndl));
          col += uGlow * uGlowAmt * (0.4 + 0.6 * n1.b);
          col += (n2.a - 0.5) * 0.025;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
  }

  // Helper: build a true 3D beveled ExtrudeGeometry slab from normalized (u, v) polygon points at front depth zFront
  const monoliths = [];
  function addSlab(ptsUV, zFront, depth, material, name, shiftVec = new THREE.Vector3(0, 0, 0.6)) {
    const shape = new THREE.Shape();
    ptsUV.forEach(([u, v], idx) => {
      const x = wx(u, zFront);
      const y = wy(v, zFront);
      if (idx === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    });
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.035,
      bevelSegments: 3,
    });
    // Position so the front face sits cleanly at zFront (extruded backwards toward -z)
    geo.translate(0, 0, -depth);

    const mesh = new THREE.Mesh(geo, material);
    mesh.position.z = zFront;
    mesh.userData = { name, homeZ: zFront, shifted: false, shiftVec };
    scene.add(mesh);
    monoliths.push(mesh);
    return mesh;
  }

  /* ---- 1. Charcoal-Obsidian & Misty Slate Gallery Backdrop ---- */
  const zBg = -1.6;
  const backWall = new THREE.Mesh(
    new THREE.PlaneGeometry(W * persp(zBg) * 1.4, H * persp(zBg) * 1.4),
    new THREE.ShaderMaterial({
      uniforms: { uFbm: { value: fbmTex } },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uFbm;
        varying vec2 vUv;
        void main() {
          vec4 n = texture2D(uFbm, vUv * 4.5);
          vec3 soot = vec3(0.135, 0.132, 0.122);
          vec3 slateMist = vec3(0.37, 0.39, 0.43);
          // Luminous cool grey-slate diagonal atmosphere right of the yellow dome (u=0.62..1.0, v=0.22..0.52)
          float mist = smoothstep(0.55, 0.85, vUv.x) * smoothstep(0.32, 0.56, vUv.y) * smoothstep(0.82, 0.62, vUv.y);
          vec3 col = mix(soot, slateMist, mist * 0.92);
          col += (n.r - 0.5) * 0.035;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
  );
  backWall.position.z = zBg;
  scene.add(backWall);

  /* ---- 2. Exact Traced 3D Architectural Color-Field Monoliths (3:4 Portrait Grid!) ---- */
  // Left Prussian-teal recessed window & warm crimson glow smudge (u=0..0.12, v=0.30..0.66)
  const tealWindowMat = makeOilFieldMat('#1f495e', '#326378');
  addSlab([[0.0, 0.29], [0.125, 0.29], [0.13, 0.66], [0.0, 0.66]], -0.45, 0.9, tealWindowMat, 'Teal Window', new THREE.Vector3(-0.3, 0, -0.4));
  // Subtle crimson blush smudge inside teal window (u=0.045, v=0.38)
  const smudge = new THREE.Mesh(
    new THREE.CircleGeometry(0.34, 24),
    new THREE.MeshBasicMaterial({ color: '#8f3834', transparent: true, opacity: 0.34, depthWrite: false })
  );
  smudge.position.set(wx(0.045, -0.40), wy(0.385, -0.40), -0.40);
  scene.add(smudge);

  // Far-left lower blue block + viridian vertical seam
  addSlab([[0.0, 0.66], [0.075, 0.66], [0.075, 0.94], [0.0, 0.94]], 0.08, 1.0, makeOilFieldMat('#1d526e', '#2d6c88'), 'Left Slate Foot', new THREE.Vector3(-0.35, 0, 0.5));
  addSlab([[0.074, 0.63], [0.128, 0.63], [0.128, 0.925], [0.074, 0.925]], -0.15, 0.9, makeOilFieldMat('#114a44', '#1d695e'), 'Emerald Seam');

  // Sweeping Left Vermilion-Red Arch Monolith (u=0..0.32, v=0.19..0.75)
  addSlab([
    [0.0, 0.19], [0.26, 0.205], [0.305, 0.34], [0.315, 0.55], [0.325, 0.755],
    [0.12, 0.755], [0.115, 0.305], [0.0, 0.305],
  ], 0.12, 1.15, makeOilFieldMat('#f02c18', '#ff471f'), 'Left Vermilion Arch', new THREE.Vector3(-0.4, 0.1, 0.65));

  // Left Tapered Saffron-Amber Monolith (u=0.12..0.325, v=0.29..0.755)
  const leftSaffron = addSlab([
    [0.122, 0.292], [0.152, 0.295], [0.205, 0.375], [0.258, 0.485], [0.298, 0.615], [0.322, 0.750],
    [0.225, 0.756], [0.125, 0.748],
  ], 0.38, 1.0, makeOilFieldMat('#f59418', '#ffb824'), 'Left Saffron Wedge', new THREE.Vector3(-0.25, 0.15, 0.8));

  // True 3D TubeGeometry Hairline Ink Dome/Gate Sketch on Left Saffron Monolith!
  const zInkL = 0.44;
  const leftInkGroup = new THREE.Group();
  leftInkGroup.add(makeTubeLine3D([
    [wx(0.132, zInkL), wy(0.655, zInkL), zInkL],
    [wx(0.165, zInkL), wy(0.625, zInkL), zInkL],
    [wx(0.220, zInkL), wy(0.618, zInkL), zInkL],
    [wx(0.275, zInkL), wy(0.630, zInkL), zInkL],
    [wx(0.308, zInkL), wy(0.675, zInkL), zInkL],
  ], 0.012, '#1c1816', 24));
  // Tiny bird/lip flourish inside dome
  leftInkGroup.add(makeTubeLine3D([
    [wx(0.195, zInkL), wy(0.638, zInkL), zInkL],
    [wx(0.212, zInkL), wy(0.634, zInkL), zInkL],
    [wx(0.226, zInkL), wy(0.640, zInkL), zInkL],
    [wx(0.242, zInkL), wy(0.634, zInkL), zInkL],
  ], 0.010, '#1c1816', 12));
  // Architectural gate legs & wavy hills below
  leftInkGroup.add(makeTubeLine3D([
    [wx(0.142, zInkL), wy(0.698, zInkL), zInkL],
    [wx(0.172, zInkL), wy(0.688, zInkL), zInkL],
    [wx(0.194, zInkL), wy(0.696, zInkL), zInkL],
    [wx(0.194, zInkL), wy(0.655, zInkL), zInkL],
    [wx(0.246, zInkL), wy(0.654, zInkL), zInkL],
    [wx(0.246, zInkL), wy(0.695, zInkL), zInkL],
    [wx(0.272, zInkL), wy(0.688, zInkL), zInkL],
    [wx(0.298, zInkL), wy(0.700, zInkL), zInkL],
  ], 0.011, '#1c1816', 28));
  scene.add(leftInkGroup);

  // Lower-left Rounded Slate-Blue Pedestal Block (u=0.12..0.39, v=0.752..0.922)
  addSlab([
    [0.125, 0.755], [0.382, 0.755], [0.392, 0.772], [0.390, 0.922], [0.120, 0.922],
  ], 0.28, 1.05, makeOilFieldMat('#255873', '#367591'), 'Blue Pedestal', new THREE.Vector3(-0.15, -0.15, 0.6));

  // Center-Left Leaning Saffron Trapezoid Monolith (u=0.33..0.545, v=0.326..0.635)
  const centerSaffron = addSlab([
    [0.362, 0.328], [0.544, 0.324], [0.532, 0.618], [0.435, 0.615], [0.330, 0.634],
  ], 0.32, 1.0, makeOilFieldMat('#f59a18', '#ffbd26'), 'Center Saffron Tablet', new THREE.Vector3(0.0, 0.2, 0.75));

  // True 3D TubeGeometry Hairline Ink Infinity-Bow Loop at bottom of Center Saffron Tablet!
  const zBow = 0.38;
  const bowGroup = new THREE.Group();
  bowGroup.add(makeTubeLine3D([
    [wx(0.332, zBow), wy(0.625, zBow), zBow],
    [wx(0.385, zBow), wy(0.602, zBow), zBow],
    [wx(0.440, zBow), wy(0.612, zBow), zBow],
    [wx(0.495, zBow), wy(0.624, zBow), zBow],
    [wx(0.530, zBow), wy(0.608, zBow), zBow],
    [wx(0.495, zBow), wy(0.596, zBow), zBow],
    [wx(0.440, zBow), wy(0.610, zBow), zBow],
    [wx(0.385, zBow), wy(0.632, zBow), zBow],
    [wx(0.332, zBow), wy(0.625, zBow), zBow],
  ], 0.013, '#1a1614', 36));
  scene.add(bowGroup);

  // Upper-Right Rising Vermilion-Orange Diagonal Arm (u=0.36..1.0, v=0.088..0.335)
  addSlab([
    [0.398, 0.194], [1.0, 0.086], [1.0, 0.236], [0.545, 0.324], [0.362, 0.340],
  ], 0.42, 1.15, makeOilFieldMat('#f23816', '#ff541f'), 'Diagonal Vermilion Arm', new THREE.Vector3(0.35, 0.2, 0.85));

  // True 3D Sculpted Almond Eye Nestled on Diagonal Arm (u=0.405..0.505, v=0.302..0.336)
  const zEye = 0.48;
  const eyeGroup = new THREE.Group();
  const eyeSclera = new THREE.Mesh(
    new THREE.SphereGeometry(0.36, 22, 14),
    makeOilFieldMat('#e68e7e', '#f5ada0')
  );
  eyeSclera.position.set(wx(0.454, zEye), wy(0.319, zEye), zEye - 0.04);
  eyeSclera.scale.set(1.04, 0.44, 0.22);
  eyeSclera.rotation.z = 0.08;
  eyeGroup.add(eyeSclera);

  const eyeIris = new THREE.Mesh(
    new THREE.CylinderGeometry(0.145, 0.145, 0.08, 20),
    makeOilFieldMat('#995e48', '#784230')
  );
  eyeIris.rotation.x = Math.PI / 2;
  eyeIris.position.set(wx(0.454, zEye), wy(0.319, zEye), zEye + 0.02);
  eyeGroup.add(eyeIris);

  // Crisp 3D TubeGeometry Almond Eye Outline & vertical pupil slit
  eyeGroup.add(makeTubeLine3D([
    [wx(0.404, zEye), wy(0.326, zEye), zEye + 0.05],
    [wx(0.452, zEye), wy(0.302, zEye), zEye + 0.05],
    [wx(0.504, zEye), wy(0.313, zEye), zEye + 0.05],
    [wx(0.456, zEye), wy(0.336, zEye), zEye + 0.05],
    [wx(0.404, zEye), wy(0.326, zEye), zEye + 0.05],
  ], 0.013, '#1c1614', 28));
  eyeGroup.add(makeTubeLine3D([
    [wx(0.450, zEye), wy(0.306, zEye), zEye + 0.06],
    [wx(0.452, zEye), wy(0.320, zEye), zEye + 0.06],
  ], 0.012, '#1c1614', 8));
  scene.add(eyeGroup);

  // Luminous Pale-Lemon Parabolic Dome (u=0.53..0.785, v=0.312..0.472)
  addSlab([
    [0.530, 0.468], [0.555, 0.398], [0.605, 0.345], [0.652, 0.315],
    [0.708, 0.352], [0.755, 0.412], [0.782, 0.468],
  ], -0.05, 1.0, makeOilFieldMat('#f7e272', '#fff096', { glow: '#fff4a8', glowAmt: 0.16 }), 'Luminous Lemon Dome', new THREE.Vector3(0.0, 0.45, -0.35));

  // Center-Right Prussian-Slate Blue Pillar (u=0.53..0.688, v=0.468..0.915)
  addSlab([
    [0.530, 0.468], [0.678, 0.468], [0.690, 0.918], [0.552, 0.918],
  ], 0.08, 1.25, makeOilFieldMat('#3a6a87', '#52829e'), 'Blue Pillar', new THREE.Vector3(0.15, 0, 0.55));

  // Center-Right Broad Matte-Charcoal Pillar (u=0.672..0.925, v=0.468..0.915)
  addSlab([
    [0.672, 0.468], [0.855, 0.470], [0.875, 0.62], [0.928, 0.918], [0.690, 0.918],
  ], 0.12, 1.35, makeOilFieldMat('#35322d', '#47433c'), 'Charcoal Monolith', new THREE.Vector3(0.28, -0.1, 0.65));

  // Lower Emerald-Viridian Horizontal Plinth (u=0.412..0.688, v=0.858..0.922)
  addSlab([
    [0.412, 0.858], [0.688, 0.858], [0.688, 0.922], [0.412, 0.922],
  ], 0.34, 0.9, makeOilFieldMat('#126963', '#23857c'), 'Emerald Plinth', new THREE.Vector3(0, -0.2, 0.7));

  // Far-Right Luminous Seafoam & Slate Wing (u=0.86..1.0, v=0.405..0.915)
  addSlab([
    [0.945, 0.405], [1.0, 0.405], [1.0, 0.918], [0.915, 0.918], [0.858, 0.575], [0.915, 0.47],
  ], -0.18, 1.1, makeOilFieldMat('#3d7d76', '#88bfb5'), 'Seafoam Right Wing', new THREE.Vector3(0.4, 0.15, -0.3));

  // Top & Bottom Framing Vermilion Beams (Foreground Frame Layer!)
  addSlab([
    [0.0, 0.0], [1.0, 0.0], [1.0, 0.056], [0.0, 0.102],
  ], 0.58, 0.95, makeOilFieldMat('#ff6222', '#ff7a33'), 'Top Vermilion Beam', new THREE.Vector3(0, 0.3, 0.9));

  addSlab([
    [0.0, 0.926], [1.0, 0.918], [1.0, 1.0], [0.0, 1.0],
  ], 0.58, 0.95, makeOilFieldMat('#f53b1e', '#ff5728'), 'Bottom Vermilion Plinth', new THREE.Vector3(0, -0.3, 0.9));

  /* ---- Subtle Satin Oil Canvas Grain Post-Processing ---- */
  const postFrag = /* glsl */ `
    uniform sampler2D uColorTex;
    uniform sampler2D uFbm;
    varying vec2 vUv;
    void main() {
      vec3 c = texture2D(uColorTex, vUv).rgb;
      vec4 g = texture2D(uFbm, vUv * vec2(12.0, 16.0));
      c += (g.a - 0.5) * 0.022;
      gl_FragColor = vec4(c, 1.0);
    }
  `;
  const pipeline = new PainterlyPipeline(renderer, scene, camera, postFrag, {
    uFbm: { value: fbmTex },
  });

  /* ---- Interactive 3D Sculptural Monolith Shifting & Orbiting ---- */
  let shiftedAll = false;
  let yaw = 0;
  let pitch = 0;
  let curAspect = window.innerWidth / window.innerHeight;
  const raycaster = new THREE.Raycaster();

  function toggleAll() {
    shiftedAll = !shiftedAll;
    for (const m of monoliths) m.userData.shifted = shiftedAll;
    audio.chord(shiftedAll ? [261.63, 329.63, 392.0, 493.88] : [293.66, 440.0, 587.33], 0.85, 'triangle', 0.055);
    setStatus(shiftedAll
      ? '3D color-field monoliths exploded in depth · Drag to orbit · Space realigns perspective'
      : '1:1 Modernist perspective realigned · Click any 3D slab to shift it or Drag to orbit');
  }

  input.onAction = toggleAll;
  input.onClick = (ndc) => {
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(monoliths, false);
    if (hits.length > 0) {
      const m = hits[0].object;
      m.userData.shifted = !m.userData.shifted;
      audio.chime(m.userData.shifted ? 440 : 330, 0.5, 'sine', 0.06);
      setStatus(`Shifted 3D slab: ${m.userData.name} · Drag to orbit · Press Space to align all`);
    } else {
      toggleAll();
    }
  };

  setStatus('Click any 3D monolith to shift it in depth · Space explodes/realigns perspective · Drag to orbit true 3D slabs');

  function update(dt, elapsed) {
    sharedTime.value = elapsed;

    const drag = input.consumeDrag();
    yaw = THREE.MathUtils.clamp(yaw - drag.dx * 0.005, -0.95, 0.95);
    pitch = THREE.MathUtils.clamp(pitch + drag.dy * 0.004, -0.45, 0.45);

    const ax = input.axis();
    if (!captureMode && Math.hypot(ax.x, ax.y) > 0.01) {
      yaw = THREE.MathUtils.clamp(yaw + ax.x * dt * 1.1, -0.95, 0.95);
      pitch = THREE.MathUtils.clamp(pitch + ax.y * dt * 0.8, -0.45, 0.45);
    }

    for (const m of monoliths) {
      const target = m.userData.shifted && !captureMode
        ? new THREE.Vector3(m.userData.shiftVec.x, m.userData.shiftVec.y, m.userData.homeZ + m.userData.shiftVec.z)
        : new THREE.Vector3(0, 0, m.userData.homeZ);
      m.position.lerp(target, captureMode ? 1 : Math.min(1, dt * 5.0));
    }
    // Keep 3D ink sketches riding smoothly with their parent saffron monoliths!
    leftInkGroup.position.set(leftSaffron.position.x, leftSaffron.position.y, leftSaffron.position.z - leftSaffron.userData.homeZ);
    bowGroup.position.set(centerSaffron.position.x, centerSaffron.position.y, centerSaffron.position.z - centerSaffron.userData.homeZ);

    const baseZ = captureMode ? HERO_Z : fitHeroCamZ(H, ASPECT, curAspect, FOV, 1.06);
    const cx = captureMode ? 0 : Math.sin(yaw) * baseZ;
    const cy = captureMode ? 0 : Math.sin(pitch) * baseZ * 0.55;
    const cz = captureMode ? baseZ : Math.cos(yaw) * baseZ;
    camera.position.lerp(new THREE.Vector3(cx, cy, cz), captureMode ? 1 : Math.min(1, dt * 6));
    camera.lookAt(0, 0, 0);
  }

  return {
    update,
    render(t) {
      pipeline.render(t);
    },
    resize(w, h, dpr) {
      curAspect = w / h;
      camera.aspect = curAspect;
      camera.updateProjectionMatrix();
      pipeline.resize(w, h, dpr);
    },
  };
}
