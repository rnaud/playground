import * as THREE from 'three';
import {
  GLSL_NOISE,
  PainterlyPipeline,
  makeCraquelureTexture,
  makeFbmTexture,
} from '../lib/common.js';

/**
 * 1930s Salvador Dalí Surrealist Glazed Oil — "The Long Shadow"
 * Hyper-lucid cobalt-to-canary sunset sky, sunlit ochre-olive desert plain with
 * crisp razor-sharp elongated shadows, monumental smooth terracotta cylinder
 * bisecting day from an obsidian tenebrism void, distant baroque scrolled pedestal
 * & classical columns, and a floating closed-eyed alabaster visage surrounded by
 * graceful alpha-feathered undulating seafoam silk waves & verdigris sculptural torso.
 */
export function createDemo(api) {
  const { renderer, input, audio, setStatus, captureMode } = api;

  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#090807');

  const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.2, 220);
  camera.position.set(-1.5, 3.6, 15.2);

  const fbmTex = makeFbmTexture(256, 1931);
  const crackTex = makeCraquelureTexture(512, 32, 31);
  const sharedTime = { value: 0 };
  const sunDirUniform = { value: new THREE.Vector3(-0.88, 0.26, -0.38).normalize() };
  const dreamPulse = { value: 0.0 };

  /* ---- Warm Low Mediterranean Sunset Lighting Casting Crisp Long Shadows ---- */
  const sunLight = new THREE.DirectionalLight('#fff2c9', 3.6);
  sunLight.position.set(-28, 9.5, -10);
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

  const skyFill = new THREE.HemisphereLight('#5c9fe0', '#694e1c', 1.15);
  scene.add(skyFill);

  const leftPlainGlow = new THREE.DirectionalLight('#ffe49e', 0.9);
  leftPlainGlow.position.set(-16, 12, 8);
  scene.add(leftPlainGlow);

  /* ---- Split Sky Backdrop: Cobalt-to-Canary Horizon Left -> Pitch-Black Tenebrism Void Right ---- */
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
          vec3 cobalt = vec3(0.05, 0.31, 0.62);
          vec3 cerulean = vec3(0.2, 0.57, 0.85);
          vec3 canary = vec3(0.99, 0.91, 0.54);
          vec3 horizonWarm = vec3(0.86, 0.7, 0.32);

          vec3 daySky = mix(canary, cerulean, smoothstep(0.35, 0.6, vUv.y));
          daySky = mix(daySky, cobalt, smoothstep(0.57, 0.96, vUv.y));
          float sunGlow = exp(-length((vUv - vec2(0.16 + uSunAngle * 0.08, 0.39)) * vec2(3.5, 6.0)));
          daySky += vec3(0.42, 0.34, 0.14) * sunGlow;
          daySky = mix(horizonWarm * 0.72, daySky, smoothstep(0.31, 0.36, vUv.y));

          float voidMask = smoothstep(0.28, 0.44, vUv.x);
          vec3 obsidian = vec3(0.028, 0.025, 0.024);
          vec3 col = mix(daySky, obsidian, voidMask);

          float crack = texture2D(uCrack, vUv * vec2(4.2, 3.0)).r;
          col += vec3(0.11, 0.1, 0.085) * crack * voidMask * 0.34;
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
    new THREE.MeshStandardMaterial({ color: '#9c7c28', roughness: 0.72, metalness: 0.04 })
  );
  plain.rotation.x = -Math.PI / 2;
  plain.receiveShadow = true;
  scene.add(plain);

  /* ---- Monumental Smooth Terracotta Cylinder Bisecting Sky & Void ---- */
  const giantCylinder = new THREE.Mesh(
    new THREE.CylinderGeometry(5.6, 5.6, 26, 48),
    new THREE.MeshStandardMaterial({ color: '#c4361d', roughness: 0.4, metalness: 0.05 })
  );
  giantCylinder.position.set(-1.5, 13.0, -14.5);
  giantCylinder.castShadow = true;
  giantCylinder.receiveShadow = true;
  scene.add(giantCylinder);

  const voidWall = new THREE.Mesh(new THREE.PlaneGeometry(38, 28), new THREE.MeshBasicMaterial({ color: '#080706' }));
  voidWall.position.set(11.5, 12.0, -13.0);
  scene.add(voidWall);

  /* ---- Sunlit Left Vignette: Baroque Scrolled Pedestal, Classical Columns & Tiny Terracotta Figures ---- */
  const stoneMat = new THREE.MeshStandardMaterial({ color: '#d4c198', roughness: 0.5 });
  const darkSuitMat = new THREE.MeshStandardMaterial({ color: '#5c544e', roughness: 0.62 });
  const terraFigureMat = new THREE.MeshStandardMaterial({ color: '#d97a5e', roughness: 0.45 });

  const pedestalGroup = new THREE.Group();
  pedestalGroup.position.set(-8.8, 0, -4.6);
  scene.add(pedestalGroup);

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.45, 2.2), stoneMat);
  plinth.position.y = 0.22;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  pedestalGroup.add(plinth);

  const scrollBody = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.95, 2.3, 14), stoneMat);
  scrollBody.position.set(0, 1.55, 0);
  scrollBody.castShadow = true;
  pedestalGroup.add(scrollBody);

  const volute = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.22, 10, 18), stoneMat);
  volute.position.set(0.15, 2.7, 0);
  volute.castShadow = true;
  pedestalGroup.add(volute);

  const pensiveBody = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 0.72, 6, 10), darkSuitMat);
  pensiveBody.position.set(-0.22, 3.45, 0.15);
  pensiveBody.rotation.z = 0.18;
  pensiveBody.castShadow = true;
  pedestalGroup.add(pensiveBody);

  const pensiveHead = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), terraFigureMat);
  pensiveHead.position.set(-0.34, 4.15, 0.18);
  pensiveHead.castShadow = true;
  pedestalGroup.add(pensiveHead);

  const topBust = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 0.68, 10), stoneMat);
  topBust.position.set(-0.08, 4.78, 0.05);
  topBust.castShadow = true;
  pedestalGroup.add(topBust);

  for (const [cx, cz, ch] of [[-11.8, -14.5, 4.4], [-8.6, -15.2, 3.6], [-14.5, -10.5, 5.2]]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, ch, 12), stoneMat);
    col.position.set(cx, ch * 0.5, cz);
    col.castShadow = true;
    col.receiveShadow = true;
    scene.add(col);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.22, 0.68), stoneMat);
    cap.position.set(cx, ch + 0.1, cz);
    cap.castShadow = true;
    scene.add(cap);
  }

  for (let i = 0; i < 3; i++) {
    const fg = new THREE.Group();
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.72, 6, 8), terraFigureMat);
    torso.position.y = 0.88;
    torso.rotation.z = i === 0 ? -0.22 : i === 1 ? 0.18 : 0.05;
    torso.castShadow = true;
    const fHead = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), terraFigureMat);
    fHead.position.y = 1.48;
    fHead.castShadow = true;
    fg.add(torso, fHead);
    fg.position.set(-7.4 + i * 0.78, 0, -9.8 + (i === 2 ? -0.6 : 0));
    scene.add(fg);
  }

  /* ---- Monumental Floating Dalí Closed-Eyed Visage, Verdigris Torso & Flowing Silk-Seafoam Waves ---- */
  const visageGroup = new THREE.Group();
  visageGroup.position.set(1.75, 3.65, 1.8);
  scene.add(visageGroup);

  // High-resolution academic chiaroscuro painted visage & translucent verdigris sculptural torso!
  function makeDaliPortraitTex() {
    const c = document.createElement('canvas');
    c.width = 768;
    c.height = 768;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 768, 768);

    // 1. Soft obsidian aura behind visage blending seamlessly into dark void
    const aura = ctx.createRadialGradient(384, 384, 60, 384, 384, 370);
    aura.addColorStop(0, 'rgba(10,10,9,0.92)');
    aura.addColorStop(0.7, 'rgba(10,10,9,0.72)');
    aura.addColorStop(1, 'rgba(10,10,9,0)');
    ctx.fillStyle = aura;
    ctx.fillRect(0, 0, 768, 768);

    // 2. Luminous ivory left shoulder & eerie translucent emerald-verdigris sculptural bust!
    const shGrad = ctx.createRadialGradient(212, 540, 18, 232, 575, 155);
    shGrad.addColorStop(0, '#f8ecc2');
    shGrad.addColorStop(0.5, '#b59d65');
    shGrad.addColorStop(0.85, '#3b331d');
    shGrad.addColorStop(1, 'rgba(10,10,9,0)');
    ctx.fillStyle = shGrad;
    ctx.beginPath();
    ctx.ellipse(235, 595, 92, 148, -0.08, 0, Math.PI * 2);
    ctx.fill();

    // Eerie verdigris-emerald glowing sculptural chest with soft chiaroscuro folds
    const chestGrad = ctx.createRadialGradient(420, 565, 25, 455, 595, 215);
    chestGrad.addColorStop(0, '#a3d194');
    chestGrad.addColorStop(0.35, '#599c7c');
    chestGrad.addColorStop(0.7, '#224a3e');
    chestGrad.addColorStop(1, 'rgba(10,14,12,0)');
    ctx.fillStyle = chestGrad;
    ctx.beginPath();
    ctx.moveTo(302, 480);
    ctx.quadraticCurveTo(448, 468, 598, 438);
    ctx.bezierCurveTo(645, 520, 628, 665, 580, 735);
    ctx.lineTo(298, 735);
    ctx.bezierCurveTo(276, 635, 286, 540, 302, 480);
    ctx.closePath();
    ctx.fill();

    // Organic feathered undulating ridge along top of emerald bust
    const ridgeGrad = ctx.createRadialGradient(410, 482, 12, 415, 495, 110);
    ridgeGrad.addColorStop(0, 'rgba(222, 232, 134, 0.58)');
    ridgeGrad.addColorStop(1, 'rgba(90, 156, 124, 0)');
    ctx.fillStyle = ridgeGrad;
    ctx.beginPath();
    ctx.ellipse(420, 488, 120, 26, -0.06, 0, Math.PI * 2);
    ctx.fill();

    // 3. Classical Dalí Closed-Eyed Alabaster Visage (Turned 3/4 Left with Tenebrism Shadow Right!)
    ctx.save();
    ctx.translate(318, 268);
    const faceGrad = ctx.createRadialGradient(-34, -28, 12, 8, 8, 152);
    faceGrad.addColorStop(0, '#faf0ca');
    faceGrad.addColorStop(0.55, '#c9ba8e');
    faceGrad.addColorStop(0.82, '#3d382c');
    faceGrad.addColorStop(1, 'rgba(10,10,9,0)');
    ctx.fillStyle = faceGrad;
    ctx.beginPath();
    ctx.moveTo(-45, -138);
    ctx.bezierCurveTo(65, -148, 108, -62, 92, 48);
    ctx.bezierCurveTo(75, 132, 8, 168, -42, 146);
    ctx.bezierCurveTo(-82, 126, -104, 62, -98, -18);
    ctx.bezierCurveTo(-96, -86, -82, -132, -45, -138);
    ctx.closePath();
    ctx.fill();

    // Soft classical chiaroscuro eye-sockets & smooth alabaster closed eyelids!
    const drawClosedEye = (ex, ey, rx, ry) => {
      const sock = ctx.createRadialGradient(ex, ey, 4, ex, ey, rx * 1.45);
      sock.addColorStop(0, 'rgba(48,40,30,0.52)');
      sock.addColorStop(1, 'rgba(48,40,30,0)');
      ctx.fillStyle = sock;
      ctx.beginPath(); ctx.ellipse(ex, ey, rx * 1.35, ry * 1.4, 0, 0, Math.PI * 2); ctx.fill();

      const lid = ctx.createRadialGradient(ex - 6, ey - 8, 2, ex, ey, rx);
      lid.addColorStop(0, '#f5e8c0');
      lid.addColorStop(0.65, '#b8a87e');
      lid.addColorStop(1, 'rgba(58,50,38,0.65)');
      ctx.fillStyle = lid;
      ctx.beginPath(); ctx.ellipse(ex, ey, rx * 0.85, ry * 0.92, -0.08, 0, Math.PI * 2); ctx.fill();

      // Subtle closed-eyelash crease line
      ctx.strokeStyle = 'rgba(40,32,24,0.55)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(ex, ey + ry * 0.25, rx * 0.72, 0.2, Math.PI - 0.2);
      ctx.stroke();
    };
    drawClosedEye(-56, -16, 26, 36);
    drawClosedEye(18, -14, 30, 38);

    // Sharp illuminated aquiline nose bridge & cast nose shadow!
    ctx.fillStyle = '#171410';
    ctx.beginPath();
    ctx.moveTo(-26, -24);
    ctx.lineTo(-10, 44);
    ctx.lineTo(-42, 48);
    ctx.closePath();
    ctx.fill();

    const noseGrad = ctx.createLinearGradient(-46, -24, -18, 42);
    noseGrad.addColorStop(0, '#faf0cc');
    noseGrad.addColorStop(1, '#d6c698');
    ctx.fillStyle = noseGrad;
    ctx.beginPath();
    ctx.moveTo(-36, -30);
    ctx.lineTo(-56, 36);
    ctx.quadraticCurveTo(-40, 48, -22, 38);
    ctx.lineTo(-24, -28);
    ctx.closePath();
    ctx.fill();

    // Sculpted cheek highlight & shadowed jaw
    const chinGrad = ctx.createRadialGradient(-44, 118, 4, -38, 120, 42);
    chinGrad.addColorStop(0, '#f5e8c2');
    chinGrad.addColorStop(1, 'rgba(180,165,120,0)');
    ctx.fillStyle = chinGrad;
    ctx.beginPath(); ctx.arc(-42, 118, 38, 0, Math.PI * 2); ctx.fill();

    // Iconic Dalí swarming tiny dark ants clustered around the mouth!
    for (let i = 0; i < 140; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = Math.pow(Math.random(), 0.7) * 32;
      const ax = -36 + Math.cos(a) * d * 0.85;
      const ay = 78 + Math.sin(a) * d * 0.9;
      ctx.fillStyle = `rgba(18,14,10,${0.45 + Math.random() * 0.5})`;
      ctx.beginPath();
      ctx.ellipse(ax, ay, 1.4 + Math.random() * 1.8, 0.9 + Math.random() * 1.1, Math.random() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  const visagePlane = new THREE.Mesh(
    new THREE.PlaneGeometry(9.6, 9.6),
    new THREE.MeshBasicMaterial({ map: makeDaliPortraitTex(), transparent: true, depthWrite: false })
  );
  visagePlane.position.set(-0.2, 0.1, 0.45);
  visageGroup.add(visagePlane);

  /* ---- Graceful Alpha-Feathered Undulating Seafoam Silk Membrane Waves (NO hard rectangles!) ---- */
  function makeSilkWaveTex(seed = 1) {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 512;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 1024, 512);

    // Draw flowing sinuous ivory, pearlescent seafoam & smoky teal hair/membrane strands!
    const strandCount = 26;
    for (let s = 0; s < strandCount; s++) {
      const t = s / (strandCount - 1);
      const yBase = 110 + t * 290;
      const amp = 22 + Math.sin(t * 7 + seed) * 28;
      const freq = 0.008 + (s % 4) * 0.002;
      const bright = Math.pow(Math.sin(t * Math.PI), 0.7);

      const grad = ctx.createLinearGradient(0, yBase, 1024, yBase);
      grad.addColorStop(0.0, 'rgba(40,68,66,0)');
      grad.addColorStop(0.18, `rgba(${Math.round(145 + bright * 95)}, ${Math.round(178 + bright * 68)}, ${Math.round(168 + bright * 65)}, ${0.45 + bright * 0.45})`);
      grad.addColorStop(0.62, `rgba(${Math.round(180 + bright * 68)}, ${Math.round(205 + bright * 42)}, ${Math.round(192 + bright * 42)}, ${0.55 + bright * 0.35})`);
      grad.addColorStop(0.88, 'rgba(65,108,104,0.32)');
      grad.addColorStop(1.0, 'rgba(10,12,12,0)');

      ctx.strokeStyle = grad;
      ctx.lineWidth = 4 + (s % 5) * 4.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let x = 20; x <= 1004; x += 24) {
        const y = yBase + Math.sin(x * freq + s * 0.65 + seed) * amp + Math.cos(x * 0.017 - s * 0.3) * 14;
        if (x === 20) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  function makeSilkWaveMesh(w, h, seed) {
    const tex = makeSilkWaveTex(seed);
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: { uTex: { value: tex }, uTime: sharedTime, uPulse: dreamPulse, uSeed: { value: seed } },
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform float uPulse;
        uniform float uSeed;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec3 p = position;
          float wave = sin(p.x * 1.1 - uTime * 1.15 + uSeed) * (0.28 + uPulse * 0.22);
          p.z += wave;
          p.y += cos(p.x * 0.75 - uTime * 0.8 + uSeed) * 0.22;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uTex;
        uniform float uPulse;
        varying vec2 vUv;
        void main() {
          vec4 s = texture2D(uTex, vUv);
          float edgeFade = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.82, vUv.x) *
                           smoothstep(0.0, 0.16, vUv.y) * smoothstep(1.0, 0.84, vUv.y);
          float a = s.a * edgeFade;
          if (a < 0.02) discard;
          gl_FragColor = vec4(s.rgb * (1.0 + uPulse * 0.32), a);
        }
      `,
    });
    return new THREE.Mesh(new THREE.PlaneGeometry(w, h, 32, 8), mat);
  }

  // Flowing undulating seafoam waves crowning the visage & streaming rightward into the dark void!
  const waveTop = makeSilkWaveMesh(12.2, 4.6, 1.2);
  waveTop.position.set(1.4, 2.75, 0.1);
  waveTop.rotation.z = 0.04;
  visageGroup.add(waveTop);

  const waveMid = makeSilkWaveMesh(10.8, 3.8, 3.7);
  waveMid.position.set(2.8, 1.45, 0.25);
  waveMid.rotation.z = -0.05;
  visageGroup.add(waveMid);

  const waveLeftCurl = makeSilkWaveMesh(7.6, 3.8, 5.4);
  waveLeftCurl.position.set(-2.95, 0.45, 0.15);
  waveLeftCurl.rotation.z = 1.42;
  visageGroup.add(waveLeftCurl);

  const waveBottom = makeSilkWaveMesh(10.5, 3.4, 7.1);
  waveBottom.position.set(1.5, -3.55, 0.2);
  waveBottom.rotation.z = 0.08;
  visageGroup.add(waveBottom);

  /* ---- Playable Surrealist Wanderer & Dream Artifacts ---- */
  const walker = new THREE.Group();
  const wBody = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.85, 6, 10), terraFigureMat);
  wBody.position.y = 0.72;
  wBody.castShadow = true;
  const wHead = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), stoneMat);
  wHead.position.y = 1.42;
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
      new THREE.OctahedronGeometry(0.32, 2),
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
      float crack = texture2D(uCrack, vUv * vec2(3.6, 2.6)).r;
      vec4 grain = texture2D(uFbm, vUv * vec2(9.0, 7.0));

      float lum = dot(c, vec3(0.299, 0.587, 0.114));
      float darkArea = smoothstep(0.26, 0.04, lum);
      c += vec3(0.08, 0.075, 0.068) * crack * darkArea * 0.5;
      c = mix(c, c * 0.86, crack * (1.0 - darkArea) * 0.18);

      c = pow(max(c, 0.0), vec3(0.96, 0.98, 1.02));
      c += (grain.a - 0.5) * 0.016;

      vec2 edge = min(vUv, 1.0 - vUv);
      float frame = smoothstep(0.022, 0.01, min(edge.x, edge.y));
      c = mix(c, vec3(0.07, 0.055, 0.045), frame * 0.9);

      float vig = smoothstep(1.25, 0.36, length((vUv - 0.5) * vec2(1.12, 1.06)));
      c *= mix(0.76, 1.0, vig);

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
    yaw = THREE.MathUtils.clamp(yaw - drag.dx * 0.004, -0.65, 0.65);
    pitch = THREE.MathUtils.clamp(pitch + drag.dy * 0.003, -0.15, 0.35);

    if (input.keys.has('KeyQ')) sunAzimuth -= dt * 0.85;
    if (input.keys.has('KeyE')) sunAzimuth += dt * 0.85;
    sunAzimuth = THREE.MathUtils.clamp(sunAzimuth, -1.1, 1.1);

    const sunAng = -2.65 + sunAzimuth;
    sunLight.position.set(Math.cos(sunAng) * 32, 8.2 + Math.sin(elapsed * 0.2) * 0.4, Math.sin(sunAng) * 32);
    sunDirUniform.value.copy(sunLight.position).normalize();
    skyDome.material.uniforms.uSunAngle.value = sunAzimuth;

    const ax = input.axis();
    if (Math.hypot(ax.x, ax.y) > 0.01) {
      walker.position.x = THREE.MathUtils.clamp(walker.position.x + ax.x * dt * 4.8, -14.0, 2.5);
      walker.position.z = THREE.MathUtils.clamp(walker.position.z - ax.y * dt * 4.8, -12.0, 8.5);
      walker.position.y = Math.abs(Math.sin(elapsed * 7.5)) * 0.08;
    } else {
      walker.position.y *= 0.85;
    }

    visageGroup.position.y = 3.7 + Math.sin(elapsed * 0.55) * 0.14;
    visageGroup.rotation.y = Math.sin(elapsed * 0.25) * 0.035;

    for (let i = 0; i < artifacts.length; i++) {
      const a = artifacts[i];
      a.pearl.rotation.y = elapsed * (a.awake ? 2.2 : 0.7);
      a.group.position.y = a.pos.y + Math.sin(elapsed * 1.5 + i * 2.1) * 0.18;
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

    const cx = captureMode ? -1.45 : -1.45 + Math.sin(yaw) * 6.5 + (walker.position.x + 5.8) * 0.25;
    const cy = captureMode ? 3.55 : 3.55 + pitch * 4.0;
    const cz = captureMode ? 14.8 : 14.8 + (Math.cos(yaw) - 1) * 3.0 + (walker.position.z - 1.2) * 0.25;
    camera.position.lerp(new THREE.Vector3(cx, cy, cz), captureMode ? 1 : Math.min(1, dt * 5));
    camera.lookAt(-0.4, 3.6, -2.5);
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
