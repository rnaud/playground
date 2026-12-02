import * as THREE from 'three';
import {
  PainterlyPipeline,
  fitHeroCamZ,
  makeCraquelureTexture,
  makeFbmTexture,
  makeGoldLeafTexture,
  mulberry32,
} from '../lib/common.js';

/**
 * Vietnamese Gold-Leaf Lacquer (Sơn Mài) — "Lantern Night at Turtle Tower"
 * 100% True 3D Walkable Lacquered Lakeside Scene at native 4:3 aspect (800x600):
 * - Real 3D multi-tiered Turtle Tower (Tháp Rùa) with pointed arches, eaves, star & flag
 * - Real 3D gnarled branching TubeGeometry banyan trees + sculpted jagged 3D gold-leaf canopies
 * - Real 3D vertical festival lanterns reflecting in a glossy vermilion-amber lacquer plaza
 * - Real 3D volumetric strolling festival crowd (LatheGeometry áo dài robes, articulated limbs & heads)
 *   plus playable foreground woman releasing real 3D floating lotus lanterns!
 */
export function createDemo(api) {
  const { renderer, input, audio, setStatus, captureMode } = api;
  const rand = mulberry32(1954);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#19100c');

  const FOV = 38;
  const ASPECT = 4 / 3;
  const H = 10.0;
  const W = H * ASPECT; // 13.33
  const HERO_Z = fitHeroCamZ(H, ASPECT, ASPECT, FOV, 1.0);

  const camera = new THREE.PerspectiveCamera(FOV, window.innerWidth / window.innerHeight, 0.2, 120);
  const fbmTex = makeFbmTexture(256, 42);
  const goldTex = makeGoldLeafTexture(512, 88);
  const crackTex = makeCraquelureTexture(512, 28, 13);
  const sharedTime = { value: 0 };

  const uvToWorld = (u, v, z = 0) => {
    const p = (HERO_Z - z) / HERO_Z;
    return new THREE.Vector3((u - 0.5) * W * p, (0.5 - v) * H * p, z);
  };

  /* ---- Burnished Sơn Mài Gold-Leaf & Sanded Lacquer 3D Shader ---- */
  function makeLacquerMat({
    color = '#ffb81c',
    underColor = '#28130b',
    goldColor = '#ffd038',
    goldMix = 0.2,
    emissive = 0.25,
    sanded = 0.3,
  }) {
    return new THREE.ShaderMaterial({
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
        uniform vec3 uColor;
        uniform vec3 uUnder;
        uniform vec3 uGold;
        uniform float uGoldMix;
        uniform float uEmissive;
        uniform float uSanded;
        uniform float uTime;
        uniform sampler2D uFbm;
        uniform sampler2D uGoldTex;
        varying vec3 vWorldPos;
        varying vec3 vNormal;

        void main() {
          vec3 N = normalize(vNormal);
          vec3 L = normalize(vec3(0.0, 0.5, 0.85));
          float ndl = dot(N, L) * 0.5 + 0.5;

          vec2 wpUv = vWorldPos.xy * 0.26 + vWorldPos.zy * 0.12;
          vec4 n1 = texture2D(uFbm, wpUv * 1.6);
          vec4 leaf = texture2D(uGoldTex, wpUv * 2.2);

          float rub = smoothstep(0.18, 0.75, n1.r);
          vec3 col = mix(uUnder, uColor, mix(1.0, rub, uSanded));
          col *= mix(0.68, 1.08, smoothstep(0.12, 0.88, ndl));

          float shimmer = 0.84 + 0.16 * sin(uTime * 1.2 + vWorldPos.x * 1.4 + leaf.r * 5.0);
          float gMask = uGoldMix * smoothstep(0.32, 0.88, leaf.r);
          col = mix(col, uGold * shimmer, gMask);
          col *= (0.86 + uEmissive);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
  }

  /* ---- 1. Obsidian-Mahogany Lacquer Night Sky Backdrop ---- */
  const skyPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(46, 30),
    makeLacquerMat({ color: '#24140e', underColor: '#120a07', goldMix: 0.04, emissive: 0.05, sanded: 0.55 })
  );
  skyPlane.position.set(0, 1.0, -10.0);
  scene.add(skyPlane);

  /* ---- 2. Glossy Vermilion-Umber & Amber Wet Lacquer Plaza Ground (y = -4.2) ---- */
  const floorY = -4.35;
  const groundUniforms = {
    uTime: sharedTime,
    uFbm: { value: fbmTex },
    uGoldTex: { value: goldTex },
    uPlayerPos: { value: new THREE.Vector3(0, floorY, 2.2) },
    uLanternPos: { value: [new THREE.Vector3(-2, floorY, -1), new THREE.Vector3(2, floorY, -1), new THREE.Vector3(0, floorY, -3), new THREE.Vector3(0, floorY, 0)] },
  };
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(36, 26),
    new THREE.ShaderMaterial({
      uniforms: groundUniforms,
      vertexShader: `varying vec3 vWorldPos; void main() { vec4 wp = modelMatrix * vec4(position, 1.0); vWorldPos = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform sampler2D uFbm;
        uniform sampler2D uGoldTex;
        uniform vec3 uPlayerPos;
        uniform vec3 uLanternPos[4];
        varying vec3 vWorldPos;
        void main() {
          vec2 p = vWorldPos.xz;
          vec4 n1 = texture2D(uFbm, vec2(p.x * 0.18, p.y * 0.08 + uTime * 0.006));
          vec4 n2 = texture2D(uFbm, vec2(p.x * 0.45, p.y * 0.15));
          vec4 leaf = texture2D(uGoldTex, p * 0.22);
          vec3 umber = vec3(0.24, 0.09, 0.045);
          vec3 vermilion = vec3(0.76, 0.24, 0.08);
          vec3 amber = vec3(0.96, 0.52, 0.14);
          float wash = smoothstep(0.22, 0.78, n1.r * 0.65 + n2.g * 0.35);
          vec3 col = mix(umber, vermilion, wash * 0.92);
          float poolL = exp(-length((p - vec2(-4.2, 1.5)) * vec2(0.28, 0.32)));
          float poolR = exp(-length((p - vec2(3.6, 1.4)) * vec2(0.28, 0.32)));
          col += amber * (poolL + poolR) * 0.52;
          for (int i = 0; i < 4; i++) {
            float dl = length(p - uLanternPos[i].xz);
            col += vec3(1.0, 0.7, 0.2) * exp(-dl * 0.65) * 0.38;
          }
          col += vec3(1.0, 0.74, 0.2) * smoothstep(0.78, 0.96, leaf.r) * 0.16;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, floorY, -1.5);
  scene.add(ground);

  /* ---- 3. Real 3D Multi-Tiered Golden Turtle Tower (Tháp Rùa at u=0.44, v=0.05..0.38) ---- */
  const towerGroup = new THREE.Group();
  const tBase = uvToWorld(0.44, 0.38, -5.2);
  towerGroup.position.set(tBase.x, tBase.y, -5.2);
  scene.add(towerGroup);

  const towerGoldMat = makeLacquerMat({ color: '#f2b224', underColor: '#8c420e', goldColor: '#ffe052', goldMix: 0.45, emissive: 0.38, sanded: 0.25 });
  const eaveMat = makeLacquerMat({ color: '#b85a14', underColor: '#4a1e08', goldMix: 0.28, emissive: 0.2 });
  const archDarkMat = new THREE.MeshBasicMaterial({ color: '#3b2214' });

  // Stone island pedestal
  const mound = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.65, 1.0, 16), eaveMat);
  mound.position.y = 0.25;
  towerGroup.add(mound);

  // 3 Stacked Architectural Pavilion Tiers with Recessed Pointed Arches & Eaves
  const tiers = [
    { y: 1.25, w: 2.15, h: 1.12, d: 1.45, arches: 3 },
    { y: 2.25, w: 1.62, h: 0.92, d: 1.15, arches: 3 },
    { y: 3.05, w: 1.12, h: 0.72, d: 0.88, arches: 2 },
  ];
  for (const t of tiers) {
    const body = new THREE.Mesh(new THREE.BoxGeometry(t.w, t.h, t.d), towerGoldMat);
    body.position.y = t.y;
    towerGroup.add(body);
    const eave = new THREE.Mesh(new THREE.BoxGeometry(t.w * 1.16, 0.14, t.d * 1.16), eaveMat);
    eave.position.y = t.y + t.h * 0.52;
    towerGroup.add(eave);
    for (let a = 0; a < t.arches; a++) {
      const ax = (a - (t.arches - 1) / 2) * (t.w / (t.arches + 0.35));
      const arch = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.42, 6, 10), archDarkMat);
      arch.position.set(ax, t.y - 0.06, t.d * 0.51);
      arch.scale.set(1.0, 1.0, 0.2);
      towerGroup.add(arch);
    }
  }
  // Curved cupola cap, star medallion & waving red 3D flag
  const roof = new THREE.Mesh(new THREE.ConeGeometry(0.75, 0.52, 8), towerGoldMat);
  roof.position.y = 3.72;
  towerGroup.add(roof);
  const starDisk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.08, 16), makeLacquerMat({ color: '#e03424', goldMix: 0.2, emissive: 0.4 }));
  starDisk.rotation.x = Math.PI / 2;
  starDisk.position.y = 4.22;
  towerGroup.add(starDisk);
  const flag = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.36, 0.05), makeLacquerMat({ color: '#e83e2e', goldMix: 0.15, emissive: 0.45 }));
  flag.position.set(0.24, 4.78, 0);
  towerGroup.add(flag);

  /* ---- 4. Real 3D Gnarled Banyan Tree Trunks (TubeGeometry) & Jagged Molten Gold-Leaf Canopies ---- */
  const barkMat = makeLacquerMat({ color: '#3b2b22', underColor: '#1a110d', goldMix: 0.06, emissive: 0.08, sanded: 0.4 });
  const canopyMat = makeLacquerMat({ color: '#ffa814', underColor: '#a83408', goldColor: '#ffe038', goldMix: 0.58, emissive: 0.42, sanded: 0.32 });

  function addTreeBranch(uvPts, r0) {
    const vecs = uvPts.map(([u, v, z]) => uvToWorld(u, v, z));
    const curve = new THREE.CatmullRomCurve3(vecs);
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 18, r0, 8, false), barkMat);
    scene.add(mesh);
  }
  addTreeBranch([[0.18, 0.55, -4.6], [0.17, 0.36, -4.5], [0.13, 0.22, -4.4], [0.06, 0.08, -4.3]], 0.34);
  addTreeBranch([[0.17, 0.36, -4.5], [0.22, 0.23, -4.4], [0.28, 0.08, -4.3]], 0.22);
  addTreeBranch([[0.74, 0.55, -4.6], [0.75, 0.35, -4.5], [0.71, 0.18, -4.4], [0.64, 0.04, -4.3]], 0.38);
  addTreeBranch([[0.75, 0.35, -4.5], [0.82, 0.22, -4.4], [0.91, 0.10, -4.3]], 0.24);

  // Sculpted jagged 3D beveled gold-leaf foliage masses framing the top 30%
  const canopyDefs = [
    [[0.0, 0.0], [0.14, 0.0], [0.16, 0.12], [0.10, 0.20], [0.13, 0.26], [0.04, 0.25], [0.0, 0.18]],
    [[0.16, 0.0], [0.43, 0.0], [0.41, 0.13], [0.38, 0.23], [0.32, 0.28], [0.25, 0.26], [0.21, 0.18], [0.15, 0.10]],
    [[0.49, 0.0], [0.73, 0.0], [0.71, 0.15], [0.68, 0.27], [0.59, 0.29], [0.51, 0.24], [0.46, 0.16]],
    [[0.79, 0.0], [1.0, 0.0], [1.0, 0.28], [0.91, 0.30], [0.83, 0.24], [0.78, 0.16]],
  ];
  for (const poly of canopyDefs) {
    const sh = new THREE.Shape();
    poly.forEach(([u, v], idx) => {
      const wp = uvToWorld(u, v, -4.0);
      if (idx === 0) sh.moveTo(wp.x, wp.y);
      else sh.lineTo(wp.x, wp.y);
    });
    sh.closePath();
    const mesh = new THREE.Mesh(
      new THREE.ExtrudeGeometry(sh, { depth: 0.9, bevelEnabled: true, bevelSize: 0.14, bevelThickness: 0.16 }),
      canopyMat
    );
    mesh.position.z = -4.8;
    scene.add(mesh);
  }

  /* ---- 5. 3D Glowing Vertical Festival Lantern Reflections (v=0.27..0.35) ---- */
  const lColors = ['#ff3b14', '#ffbe1c', '#f5e4c8', '#2a785e', '#ff7b14', '#e8c454'];
  for (let i = 0; i < 48; i++) {
    const u = 0.02 + (i / 48) * 0.96;
    if (u > 0.36 && u < 0.52) continue;
    if (rand() < 0.18) continue;
    const lp = uvToWorld(u, 0.31 + (rand() - 0.5) * 0.03, -4.3);
    const bar = new THREE.Mesh(
      new THREE.BoxGeometry(0.11 + rand() * 0.07, 0.65 + rand() * 0.45, 0.1),
      new THREE.MeshBasicMaterial({ color: lColors[i % lColors.length] })
    );
    bar.position.copy(lp);
    scene.add(bar);
  }

  /* ---- 6. True 3D Sculpted Strolling Festival Crowd (28 Volumetric 3D People!) ---- */
  const skinMat = makeLacquerMat({ color: '#e6a862', underColor: '#7a4218', goldMix: 0.12, emissive: 0.22, sanded: 0.15 });
  const hairMat = makeLacquerMat({ color: '#1e130d', underColor: '#0e0906', goldMix: 0.02, emissive: 0.05 });

  function makePerson3D(spec) {
    const g = new THREE.Group();
    const topMat = makeLacquerMat({ color: spec.top, underColor: spec.sh || '#2b140a', goldMix: spec.goldMix ?? 0.15, emissive: 0.24, sanded: 0.26 });
    const legMat = makeLacquerMat({ color: spec.leg || spec.top, underColor: '#1a0f0a', goldMix: 0.08, emissive: 0.14, sanded: 0.28 });

    if (spec.aoDai) {
      // Flowing 3D Vietnamese Áo Dài skirt + slender waist (LatheGeometry!)
      const pts = [
        new THREE.Vector2(0.58, 0.0),
        new THREE.Vector2(0.42, 0.85),
        new THREE.Vector2(0.24, 1.58),
        new THREE.Vector2(0.32, 2.25),
        new THREE.Vector2(0.16, 2.48),
      ];
      const robe = new THREE.Mesh(new THREE.LatheGeometry(pts, 14), topMat);
      robe.scale.set(1.0, 1.0, 0.58);
      g.add(robe);
    } else {
      // Striding 3D trousers + collared shirt/work jacket
      for (const sx of [-0.18, 0.18]) {
        const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 1.05, 6, 10), legMat);
        leg.position.set(sx, 0.65, sx > 0 ? 0.08 : -0.06);
        leg.rotation.x = sx > 0 ? -0.14 : 0.14;
        g.add(leg);
      }
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.32, 1.18, 12), topMat);
      torso.position.y = 1.82;
      torso.scale.set(1.05, 1.0, 0.62);
      g.add(torso);
    }

    // Articulated 3D arms with natural relaxed swing
    for (const side of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.78, 6, 8), topMat);
      arm.position.set(side * 0.44, 1.92, 0.04);
      arm.rotation.z = side * 0.22;
      arm.rotation.x = side * 0.18;
      g.add(arm);
    }

    // Neck, sculpted 3D head & swept hair / work cap
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.22, 8), skinMat);
    neck.position.y = 2.52;
    g.add(neck);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 12), skinMat);
    head.position.y = 2.76;
    head.scale.set(0.88, 1.12, 0.92);
    g.add(head);

    const hair = new THREE.Mesh(
      new THREE.SphereGeometry(0.235, 12, 10),
      spec.cap ? makeLacquerMat({ color: '#2b4754', goldMix: 0.05 }) : hairMat
    );
    hair.position.set(0, 2.84, spec.backView ? 0.02 : -0.06);
    hair.scale.set(0.95, 0.96, 0.95);
    g.add(hair);

    g.scale.setScalar(spec.scale || 1.0);
    return g;
  }

  // Exact foreground & midground crowd choreography matching Painting 0!
  const crowdSpecs = [
    // Foreground prominent figures
    { aoDai: true, top: '#f25c42', sh: '#8c2210', u: 0.03, z: 0.6, scale: 1.38 },
    { aoDai: true, top: '#f5b8ac', sh: '#8c3c2e', u: 0.15, z: -0.2, scale: 1.32 },
    { aoDai: false, top: '#f4dfd4', leg: '#2e3e3b', u: 0.29, z: -0.1, scale: 1.32 },
    { aoDai: false, top: '#2b4a57', leg: '#213942', cap: true, u: 0.36, z: 1.1, scale: 1.42 },
    { aoDai: true, top: '#f2a81c', sh: '#8c4408', goldMix: 0.38, u: 0.44, z: -0.8, scale: 1.25 },
    { aoDai: false, top: '#f3ded6', leg: '#543222', u: 0.58, z: 0.3, scale: 1.35 },
    { aoDai: false, top: '#d98a2b', leg: '#b86c20', u: 0.66, z: -0.3, scale: 1.30 },
    { aoDai: true, top: '#f7b61c', sh: '#944a0a', goldMix: 0.4, u: 0.74, z: -0.7, scale: 1.26 },
    { aoDai: false, top: '#f2ccc4', leg: '#3d3c34', u: 0.82, z: -0.2, scale: 1.28 },
    { aoDai: false, top: '#2d4752', leg: '#22363e', u: 0.89, z: 0.4, scale: 1.36 },
    { aoDai: false, top: '#c47c38', leg: '#3b4a42', u: 0.88, z: 1.8, scale: 0.78 },
    { aoDai: true, top: '#2b201b', sh: '#120b08', u: 0.96, z: 1.4, scale: 1.42 },
  ];
  // Dense second & third rows rising up to the lakeside promenade directly beneath the lanterns!
  const midCols = ['#e08428', '#324a54', '#eba888', '#cf4220', '#d6b274', '#f2dfd4'];
  for (let i = 0; i < 24; i++) {
    crowdSpecs.push({
      aoDai: rand() > 0.45,
      top: midCols[i % midCols.length],
      leg: '#241812',
      u: 0.03 + (i / 23) * 0.94 + (rand() - 0.5) * 0.025,
      z: -2.4 - rand() * 1.4,
      yOff: 1.55 + rand() * 0.45,
      scale: 1.18 + rand() * 0.18,
    });
  }

  const crowd = [];
  for (const spec of crowdSpecs) {
    const p = makePerson3D(spec);
    const wp = uvToWorld(spec.u, 0.88, spec.z);
    const py = floorY + (spec.yOff || 0);
    p.position.set(wp.x, py, spec.z);
    p.userData = { homeX: wp.x, baseY: py, phase: rand() * 6.28, speed: 0.3 + rand() * 0.35 };
    scene.add(p);
    crowd.push(p);
  }

  // Playable foreground woman in burnished-amber áo dài (seen from behind at u=0.47!)
  const player = makePerson3D({ aoDai: true, top: '#ba5618', sh: '#4d1c08', goldMix: 0.32, scale: 1.48, backView: true });
  const pInit = uvToWorld(0.47, 0.92, 2.2);
  player.position.set(pInit.x, floorY, 2.2);
  scene.add(player);

  /* ---- 7. Playable Floating 3D Lotus Lanterns ---- */
  const lanterns = [];
  let releasedCount = 0;
  function spawnLantern(pos, initial = false) {
    const g = new THREE.Group();
    const petalMat = makeLacquerMat({ color: '#f25e14', goldColor: '#ffd954', goldMix: 0.55, emissive: 0.65 });
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.14, 0.1, 8), petalMat));
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), makeLacquerMat({ color: '#ffae24', goldMix: 0.6, emissive: 0.8 }));
    core.position.y = 0.12;
    g.add(core);
    g.position.set(pos.x, floorY + 0.08, pos.z);
    g.userData = { vx: (rand() - 0.5) * 0.4, vz: -0.7 - rand() * 0.4, phase: rand() * 6.28 };
    scene.add(g);
    lanterns.push(g);
    if (lanterns.length > 22) scene.remove(lanterns.shift());
    if (!initial) {
      releasedCount++;
      audio.chord([392, 523.25, 659.25], 0.65, 'sine', 0.055);
      setStatus(`Lanterns afloat: ${releasedCount} · Golden lacquer reflections brightening`);
    }
  }
  spawnLantern(new THREE.Vector3(-1.8, floorY, -1.2), true);
  spawnLantern(new THREE.Vector3(1.8, floorY, -2.2), true);

  const raycaster = new THREE.Raycaster();
  const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -floorY);
  input.onAction = () => spawnLantern(player.position.clone().add(new THREE.Vector3(0, 0, -1.0)));
  input.onClick = (ndc) => {
    raycaster.setFromCamera(ndc, camera);
    const hit = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(floorPlane, hit)) {
      hit.x = THREE.MathUtils.clamp(hit.x, -7, 7);
      hit.z = THREE.MathUtils.clamp(hit.z, -5, 4);
      spawnLantern(hit);
    }
  };
  setStatus('Stroll the 3D lacquered lakeside (WASD) · Space or Click releases 3D lotus lanterns · Drag to orbit');

  /* ---- Sơn Mài Lacquer Glaze & Craquelure Post-Processing ---- */
  const postFrag = /* glsl */ `
    uniform sampler2D uColorTex;
    uniform sampler2D uFbm;
    uniform sampler2D uCrack;
    uniform sampler2D uGoldTex;
    uniform vec2 uResolution;
    varying vec2 vUv;
    void main() {
      vec2 px = 1.0 / uResolution;
      vec3 c = texture2D(uColorTex, vUv).rgb;
      vec3 bloom = vec3(0.0);
      for (int x = -1; x <= 1; x++) {
        for (int y = -1; y <= 1; y++) {
          vec3 s = texture2D(uColorTex, vUv + vec2(float(x), float(y)) * px * 2.5).rgb;
          bloom += s * smoothstep(0.68, 1.15, dot(s, vec3(0.3, 0.59, 0.11)));
        }
      }
      c += (bloom / 9.0) * vec3(1.0, 0.64, 0.18) * 0.22;
      float crack = texture2D(uCrack, vUv * 2.6).r;
      vec4 fbm = texture2D(uFbm, vUv * vec2(5.5, 4.0));
      c = mix(c, c * 0.8, crack * 0.18);
      c += (fbm.a - 0.5) * 0.025;
      gl_FragColor = vec4(c, 1.0);
    }
  `;
  const pipeline = new PainterlyPipeline(renderer, scene, camera, postFrag, {
    uFbm: { value: fbmTex },
    uCrack: { value: crackTex },
    uGoldTex: { value: goldTex },
  });

  let yaw = 0;
  let pitch = 0;
  let curAspect = window.innerWidth / window.innerHeight;

  function update(dt, elapsed) {
    sharedTime.value = elapsed;

    const drag = input.consumeDrag();
    yaw = THREE.MathUtils.clamp(yaw - drag.dx * 0.0045, -0.7, 0.7);
    pitch = THREE.MathUtils.clamp(pitch + drag.dy * 0.0035, -0.22, 0.35);

    const ax = input.axis();
    if (!captureMode && Math.hypot(ax.x, ax.y) > 0.01) {
      player.position.x = THREE.MathUtils.clamp(player.position.x + ax.x * dt * 4.0, -6.2, 6.2);
      player.position.z = THREE.MathUtils.clamp(player.position.z - ax.y * dt * 4.0, -1.8, 4.2);
      player.position.y = floorY + Math.abs(Math.sin(elapsed * 8)) * 0.08;
    } else {
      player.position.y = floorY;
    }
    groundUniforms.uPlayerPos.value.copy(player.position);

    if (!captureMode) {
      for (const p of crowd) {
        const ph = p.userData.phase + elapsed * p.userData.speed;
        p.position.x = p.userData.homeX + Math.sin(ph) * 0.28;
        p.position.y = p.userData.baseY + Math.abs(Math.sin(ph * 2.6)) * 0.04;
      }
      for (let i = 0; i < lanterns.length; i++) {
        const l = lanterns[i];
        l.position.x += l.userData.vx * dt;
        l.position.z += l.userData.vz * dt;
        l.rotation.y += dt * 0.6;
        if (l.position.z < -6.5) l.position.z = 2.0;
        if (i < 4) groundUniforms.uLanternPos.value[i].copy(l.position);
      }
    }

    const baseZ = captureMode ? HERO_Z : fitHeroCamZ(H, ASPECT, curAspect, FOV, 1.06);
    const cx = captureMode ? 0 : Math.sin(yaw) * baseZ;
    const cy = captureMode ? 0 : Math.sin(pitch) * baseZ * 0.45;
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
