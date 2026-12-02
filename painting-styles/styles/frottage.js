import * as THREE from 'three';
import {
  PainterlyPipeline,
  fitHeroCamZ,
  makeFbmTexture,
  makeGessoReliefTexture,
  mulberry32,
} from '../lib/common.js';

/**
 * Troweled Gesso Impasto & Collagraph / Frottage Print — "Frottage Flock"
 * 100% True 3D Embossed Gesso Plaster Relief + Beveled Ragged Woodblock Wing Plates
 * + Real 3D Spoked Clockwork Medallion Wheels (TorusGeometry + CylinderGeometry spokes + 3D beaks)
 * framed at native aspect (0.8425 -> 674x800, world W=8.425, H=10.0).
 */
export function createDemo(api) {
  const { renderer, input, audio, setStatus, captureMode } = api;
  const rand = mulberry32(1932);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#efe7d6');

  const FOV = 36;
  const ASPECT = 0.8425;
  const H = 10.0;
  const W = H * ASPECT; // 8.425
  const HERO_Z = fitHeroCamZ(H, ASPECT, ASPECT, FOV, 1.0);

  const camera = new THREE.PerspectiveCamera(FOV, window.innerWidth / window.innerHeight, 0.2, 100);
  const fbmTex = makeFbmTexture(256, 77);
  const gessoTex = makeGessoReliefTexture(512, 88);
  const sharedTime = { value: 0 };

  const uvToWorld = (u, v, z = 0) => {
    const p = (HERO_Z - z) / HERO_Z;
    return new THREE.Vector3((u - 0.5) * W * p, (0.5 - v) * H * p, z);
  };

  /* ---- Dry-Brush Collagraph / Frottage Relief 3D Shader (Gesso Tooth Scraping!) ---- */
  function makeFrottageMat(colA, colB, inkAmt = 0.92) {
    return new THREE.ShaderMaterial({
      transparent: true,
      uniforms: {
        uColA: { value: new THREE.Color(colA) },
        uColB: { value: new THREE.Color(colB || colA) },
        uGesso: { value: gessoTex },
        uFbm: { value: fbmTex },
        uInkAmt: { value: inkAmt },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldPos;
        varying vec3 vNormal;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColA;
        uniform vec3 uColB;
        uniform sampler2D uGesso;
        uniform sampler2D uFbm;
        uniform float uInkAmt;
        varying vec3 vWorldPos;
        varying vec3 vNormal;
        void main() {
          vec3 N = normalize(vNormal);
          vec3 L = normalize(vec3(-0.35, 0.65, 0.72));
          float raking = dot(N, L) * 0.5 + 0.5;

          vec2 gUv = vWorldPos.xy * 0.22;
          float h = texture2D(uGesso, gUv).r;
          float hR = texture2D(uGesso, gUv + vec2(0.005, 0.0)).r;
          float hU = texture2D(uGesso, gUv + vec2(0.0, 0.005)).r;
          float relief = clamp(0.86 + ((h - hR) + (h - hU)) * 2.6, 0.68, 1.18);

          vec4 n1 = texture2D(uFbm, gUv * 2.8);
          vec4 n2 = texture2D(uFbm, gUv * 9.5);
          vec4 n3 = texture2D(uFbm, gUv * 22.0);
          // Organic gritty dry-brush collagraph tooth breaking chalky ivory over raised plaster (NO uniform stripes!)
          float tooth = smoothstep(0.24, 0.76, h * 0.45 + n1.r * 0.34 + n2.g * 0.28 + (n3.a - 0.5) * 0.22);

          vec3 ink = mix(uColA, uColB, smoothstep(0.28, 0.78, n2.r));
          vec3 gesso = vec3(0.935, 0.905, 0.84) * relief;
          vec3 col = mix(gesso, ink * relief * mix(0.75, 1.06, raking), clamp(0.26 + 0.74 * tooth * uInkAmt, 0.0, 1.0));
          gl_FragColor = vec4(col, 0.96);
        }
      `,
    });
  }

  /* ---- 1. Real 3D Height-Displaced Troweled Ivory Gesso Plaster Slab ---- */
  const gessoGeo = new THREE.PlaneGeometry(W * 1.4, H * 1.4, 84, 84);
  const gp = gessoGeo.attributes.position;
  for (let i = 0; i < gp.count; i++) {
    const x = gp.getX(i), y = gp.getY(i);
    const wave = Math.sin(x * 1.3 + y * 0.9) * 0.04 + Math.cos(x * 3.1 - y * 2.4) * 0.02;
    gp.setZ(i, wave);
  }
  gessoGeo.computeVertexNormals();
  const gessoGround = new THREE.Mesh(
    gessoGeo,
    new THREE.ShaderMaterial({
      uniforms: { uGesso: { value: gessoTex }, uFbm: { value: fbmTex } },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uGesso;
        uniform sampler2D uFbm;
        varying vec2 vUv;
        void main() {
          vec2 gUv = vUv * vec2(2.6, 3.0);
          float h = texture2D(uGesso, gUv).r;
          float hR = texture2D(uGesso, gUv + vec2(0.003, 0.0)).r;
          float hU = texture2D(uGesso, gUv + vec2(0.0, 0.003)).r;
          vec3 n = normalize(vec3((h - hR) * 4.6, (h - hU) * 4.6, 1.0));
          float raking = dot(n, normalize(vec3(-0.35, 0.72, 0.6))) * 0.5 + 0.5;
          vec4 f = texture2D(uFbm, vUv * 4.5);
          gl_FragColor = vec4(vec3(0.94, 0.915, 0.855) * (0.88 + 0.18 * raking) + (f.r - 0.5) * 0.03, 1.0);
        }
      `,
    })
  );
  gessoGround.position.z = -1.2;
  scene.add(gessoGround);

  /* ---- 2. Helper: Ragged Feathered 3D ExtrudeGeometry Collagraph Woodblock Plate ---- */
  function addReliefPlate(uvPts, zFront, depth, material, jitter = 0.015) {
    const sh = new THREE.Shape();
    const n = uvPts.length;
    let first = true;
    for (let i = 0; i < n; i++) {
      const [u0, v0] = uvPts[i];
      const [u1, v1] = uvPts[(i + 1) % n];
      for (let s = 0; s < 3; s++) {
        const t = s / 3;
        const u = u0 + (u1 - u0) * t + (rand() - 0.5) * jitter;
        const v = v0 + (v1 - v0) * t + (rand() - 0.5) * jitter;
        const wp = uvToWorld(u, v, zFront);
        if (first) { sh.moveTo(wp.x, wp.y); first = false; }
        else sh.lineTo(wp.x, wp.y);
      }
    }
    sh.closePath();
    const geo = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.035, bevelSegments: 2 });
    geo.translate(0, 0, -depth);
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.z = zFront;
    scene.add(mesh);
    return mesh;
  }

  /* ---- 3. Helper: True 3D Spoked Clockwork Medallion Wheel (Torus + Spokes + Beak!) ---- */
  function makeClockworkWheel3D(rad, inkHex, accHex, facing = 1) {
    const g = new THREE.Group();
    const inkMat = makeFrottageMat(inkHex, '#181412', 0.95);
    const accMat = makeFrottageMat(accHex, inkHex, 0.85);

    const disk = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, 0.14, 24), accMat);
    disk.rotation.x = Math.PI / 2;
    g.add(disk);

    const outerRim = new THREE.Mesh(new THREE.TorusGeometry(rad, rad * 0.1, 8, 28), inkMat);
    outerRim.position.z = 0.08;
    g.add(outerRim);

    const innerRim = new THREE.Mesh(new THREE.TorusGeometry(rad * 0.68, rad * 0.055, 8, 22), inkMat);
    innerRim.position.z = 0.09;
    g.add(innerRim);

    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.032, rad * 0.032, rad * 1.9, 6), inkMat);
      spoke.rotation.z = a;
      spoke.position.z = 0.09;
      g.add(spoke);
    }

    // Chalky ivory center eye hub
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.26, rad * 0.26, 0.18, 16), new THREE.MeshBasicMaterial({ color: '#efe7d6' }));
    hub.rotation.x = Math.PI / 2;
    hub.position.z = 0.07;
    g.add(hub);
    const hubRing = new THREE.Mesh(new THREE.TorusGeometry(rad * 0.26, rad * 0.06, 8, 16), inkMat);
    hubRing.position.z = 0.12;
    g.add(hubRing);

    // Pointed 3D cone beak
    if (facing !== 0) {
      const beak = new THREE.Mesh(new THREE.ConeGeometry(rad * 0.24, rad * 0.85, 6), inkMat);
      beak.rotation.z = facing > 0 ? -Math.PI / 2 : Math.PI / 2;
      beak.position.set(facing * (rad * 1.28), 0, 0.06);
      g.add(beak);
    }
    return g;
  }

  /* ---- 4. Layered 3D Back Collagraph Woodblock Wing Relief Zones (Exact Painting 5 Grid!) ---- */
  // Upper-left ribbed brown-sepia wing tower (real 3D carved woodblock ribs!)
  const ribGroup = new THREE.Group();
  ribGroup.position.copy(uvToWorld(0.28, 0.13, -0.55));
  ribGroup.rotation.z = 0.48;
  const ribMat = makeFrottageMat('#663c32', '#3d221c', 0.92);
  for (let i = -3; i <= 3; i++) {
    const rBar = new THREE.Mesh(new THREE.BoxGeometry(0.09, 2.2, 0.14), ribMat);
    rBar.position.set(i * 0.18, 0, 0);
    ribGroup.add(rBar);
  }
  for (let y = -0.95; y <= 0.95; y += 0.24) {
    const hBar = new THREE.Mesh(new THREE.BoxGeometry(1.25 * (1 - (y + 1) * 0.2), 0.07, 0.12), ribMat);
    hBar.position.set(0, y, 0.03);
    ribGroup.add(hBar);
  }
  scene.add(ribGroup);

  // Full-bleed left madder-crimson, charcoal & Prussian-indigo feathered woodblock wings!
  addReliefPlate([[0.0, 0.20], [0.24, 0.16], [0.40, 0.24], [0.40, 0.52], [0.16, 0.52], [0.0, 0.42]], -0.45, 0.25, makeFrottageMat('#8e2432', '#361a1c'));
  addReliefPlate([[0.0, 0.34], [0.38, 0.38], [0.39, 0.68], [0.18, 0.68], [0.0, 0.58]], -0.35, 0.26, makeFrottageMat('#282524', '#5c242c'));
  addReliefPlate([[0.0, 0.56], [0.36, 0.56], [0.44, 0.78], [0.46, 0.92], [0.18, 0.96], [0.0, 0.88]], -0.25, 0.28, makeFrottageMat('#284080', '#1d1f29'));

  // Upper-right ribbed burnt-terracotta wing fan & top-right crest bird
  addReliefPlate([[0.53, 0.28], [0.62, 0.15], [0.84, 0.20], [0.78, 0.42], [0.58, 0.39]], -0.42, 0.24, makeFrottageMat('#b54e34', '#7a2528'));
  const tRibs = new THREE.Group();
  tRibs.position.copy(uvToWorld(0.67, 0.28, -0.34));
  tRibs.rotation.z = 0.48;
  for (let k = -4; k <= 4; k++) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.85, 0.08), new THREE.MeshBasicMaterial({ color: '#efe7d6' }));
    rib.position.set(k * 0.22, 0, 0);
    tRibs.add(rib);
  }
  scene.add(tRibs);
  addReliefPlate([[0.72, 0.14], [0.84, 0.03], [1.0, 0.14], [1.0, 0.34], [0.74, 0.28]], -0.48, 0.24, makeFrottageMat('#9e5e4d', '#4a3532'));

  // Right-side oxidized moss-verdigris & madder-rose owl belly + curving moss stem + lower ruby pendants!
  addReliefPlate([[0.72, 0.42], [0.88, 0.38], [1.0, 0.46], [1.0, 0.78], [0.84, 0.82], [0.74, 0.62]], -0.30, 0.28, makeFrottageMat('#42723e', '#222e24'));
  addReliefPlate([[0.40, 0.91], [0.45, 0.74], [0.58, 0.68], [0.61, 0.74], [0.51, 0.79], [0.47, 0.91]], -0.18, 0.25, makeFrottageMat('#4b7844', '#283b24'));
  addReliefPlate([[0.58, 0.72], [0.74, 0.70], [0.95, 0.74], [0.98, 0.84], [0.74, 0.86], [0.60, 0.82]], -0.12, 0.26, makeFrottageMat('#8f1e2c', '#3d0e14'));

  /* ---- 5. Hero Central 3D Clockwork Dove (u=0.36..0.63, v=0.06..0.74) ---- */
  const heroGroup = new THREE.Group();
  scene.add(heroGroup);

  const heroBody = addReliefPlate([
    [0.45, 0.22], [0.51, 0.32], [0.61, 0.42], [0.63, 0.56],
    [0.57, 0.69], [0.48, 0.73], [0.39, 0.64], [0.38, 0.48], [0.40, 0.32], [0.40, 0.22],
  ], 0.15, 0.34, makeFrottageMat('#2d2927', '#822832'), 0.012);
  heroGroup.add(heroBody);

  // Signature luminous chalky ivory dove neck & upper chest!
  const heroNeck = addReliefPlate([
    [0.40, 0.22], [0.47, 0.22], [0.54, 0.34], [0.42, 0.37], [0.39, 0.30],
  ], 0.22, 0.14, makeFrottageMat('#e6dfd0', '#704a42', 0.55), 0.008);
  heroGroup.add(heroNeck);

  // Hero spoked 3D clockwork head wheel + nested belly medallion!
  const heroHead = makeClockworkWheel3D(0.76, '#281a18', '#704842', 1);
  heroHead.position.copy(uvToWorld(0.44, 0.14, 0.32));
  heroGroup.add(heroHead);

  const heroBellyWheel = makeClockworkWheel3D(0.56, '#241416', '#8c2430', 0);
  heroBellyWheel.position.copy(uvToWorld(0.47, 0.57, 0.24));
  heroGroup.add(heroBellyWheel);

  /* ---- 6. 6 Interactive Nested 3D Clockwork Birds Across the Relief ---- */
  const nestDefs = [
    { u: 0.17, v: 0.46, z: 0.28, r: 0.56, f: 1, ink: '#1e1d1c', acc: '#6e2830', name: 'Left Wing Owl-Wheel' },
    { u: 0.28, v: 0.68, z: 0.32, r: 0.46, f: 1, ink: '#243c78', acc: '#1d222e', name: 'Cobalt Wing Dove' },
    { u: 0.67, v: 0.55, z: 0.34, r: 0.38, f: -1, ink: '#4d4a46', acc: '#e8e0d0', name: 'Pale Ghost Dove' },
    { u: 0.78, v: 0.36, z: 0.36, r: 0.64, f: -1, ink: '#222824', acc: '#446e42', name: 'Right Clockwork Owl' },
    { u: 0.64, v: 0.75, z: 0.38, r: 0.38, f: 1, ink: '#8f1f2b', acc: '#a64438', name: 'Madder Pendant Bird' },
    { u: 0.85, v: 0.14, z: 0.25, r: 0.46, f: -1, ink: '#5e3c32', acc: '#ab4e36', name: 'Terracotta Crest Bird' },
  ];
  const nestedNodes = nestDefs.map((d, idx) => {
    const wheel = makeClockworkWheel3D(d.r, d.ink, d.acc, d.f);
    const wp = uvToWorld(d.u, d.v, d.z);
    wheel.position.copy(wp);
    scene.add(wheel);
    return { mesh: wheel, home: wp.clone(), awake: captureMode, name: d.name, pitch: 330 * Math.pow(1.12246, idx), phase: idx * 1.1 };
  });

  // Playable 3D gliding clockwork bird
  const playerBird = makeClockworkWheel3D(0.44, '#8c1f29', '#efe7d6', 1);
  playerBird.position.set(0.5, 0.5, 1.05);
  scene.add(playerBird);
  if (captureMode) playerBird.visible = false;

  let awakeCount = captureMode ? nestDefs.length : 0;
  let pulsePower = 0;
  let yaw = 0;
  let pitch = 0;
  let curAspect = window.innerWidth / window.innerHeight;

  function awakenNode(n) {
    if (n.awake) return;
    n.awake = true;
    awakeCount++;
    audio.chord([n.pitch, n.pitch * 1.25, n.pitch * 1.5], 0.65, 'triangle', 0.055);
    setStatus(awakeCount === nestedNodes.length
      ? 'All 6 3D clockwork medallions inked & spinning in plaster relief!'
      : `Inked ${n.name} (${awakeCount}/${nestedNodes.length}) · Glide & Space to rub remaining relief`);
  }

  function triggerPulse() {
    pulsePower = 1.0;
    audio.chime(440, 0.35, 'triangle', 0.055);
    for (const n of nestedNodes) {
      if (!n.awake && Math.hypot(playerBird.position.x - n.mesh.position.x, playerBird.position.y - n.mesh.position.y) < 1.8) awakenNode(n);
    }
  }
  const raycaster = new THREE.Raycaster();
  const frontPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -1.05);
  input.onAction = triggerPulse;
  input.onClick = (ndc) => {
    raycaster.setFromCamera(ndc, camera);
    const pt = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(frontPlane, pt)) {
      playerBird.position.set(THREE.MathUtils.clamp(pt.x, -W * 0.45, W * 0.45), THREE.MathUtils.clamp(pt.y, -H * 0.45, H * 0.45), 1.05);
      triggerPulse();
    }
  };
  setStatus('Glide the 3D clockwork bird (WASD) & Space or Click to spin nested wheels · Drag to orbit 3D plaster relief');

  const postFrag = /* glsl */ `
    uniform sampler2D uColorTex;
    uniform sampler2D uGesso;
    uniform sampler2D uFbm;
    varying vec2 vUv;
    void main() {
      vec3 c = texture2D(uColorTex, vUv).rgb;
      float h = texture2D(uGesso, vUv * vec2(3.2, 3.6)).r;
      float hR = texture2D(uGesso, vUv * vec2(3.2, 3.6) + vec2(0.0025, 0.0)).r;
      vec4 f = texture2D(uFbm, vUv * vec2(9.0, 10.0));
      c += (h - hR) * 0.12 + (f.a - 0.5) * 0.03;
      // Thin burnished antique-gold frame strip top & bottom
      float edgeY = min(vUv.y, 1.0 - vUv.y);
      float gilt = smoothstep(0.012, 0.007, edgeY);
      c = mix(c, mix(vec3(0.45, 0.35, 0.16), vec3(0.76, 0.62, 0.28), f.r), gilt * 0.9);
      gl_FragColor = vec4(c, 1.0);
    }
  `;
  const pipeline = new PainterlyPipeline(renderer, scene, camera, postFrag, {
    uGesso: { value: gessoTex },
    uFbm: { value: fbmTex },
  });

  function update(dt, elapsed) {
    sharedTime.value = elapsed;
    pulsePower = Math.max(0, pulsePower - dt * 2.2);

    const drag = input.consumeDrag();
    yaw = THREE.MathUtils.clamp(yaw - drag.dx * 0.0045, -0.68, 0.68);
    pitch = THREE.MathUtils.clamp(pitch + drag.dy * 0.0038, -0.35, 0.35);

    const ax = input.axis();
    playerBird.position.x = THREE.MathUtils.clamp(playerBird.position.x + ax.x * dt * 4.8, -W * 0.45, W * 0.45);
    playerBird.position.y = THREE.MathUtils.clamp(playerBird.position.y + ax.y * dt * 4.8, -H * 0.45, H * 0.45);
    playerBird.rotation.z = elapsed * (1.2 + pulsePower * 6.0);

    if (!captureMode) {
      heroHead.rotation.z = Math.sin(elapsed * 0.7) * 0.08;
      heroBellyWheel.rotation.z = -elapsed * 0.35;
      for (const n of nestedNodes) {
        if (!n.awake && Math.hypot(playerBird.position.x - n.mesh.position.x, playerBird.position.y - n.mesh.position.y) < 1.1) awakenNode(n);
        if (n.awake) n.mesh.rotation.z = Math.sin(elapsed * 1.4 + n.phase) * 0.2;
      }
    }

    const baseZ = captureMode ? HERO_Z : fitHeroCamZ(H, ASPECT, curAspect, FOV, 1.06);
    const cx = captureMode ? 0 : Math.sin(yaw) * baseZ;
    const cy = captureMode ? 0 : Math.sin(pitch) * baseZ * 0.5;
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
