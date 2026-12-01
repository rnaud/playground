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
 * Ornate Byzantine/Baroque brocade filigree texture (no repeating stripes!),
 * cracked cerulean oil sky with floating botanical starbursts, blazing crimson
 * sunburst halo, painted Symbolist deity portrait + jeweled cuirass, graceful
 * reclining alabaster figure, emerald ouroboros serpent, and lush botanicals.
 */
export function createDemo(api) {
  const { renderer, input, audio, setStatus, captureMode } = api;
  const rand = mulberry32(1895);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#3b7ec2');

  const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.2, 150);
  camera.position.set(0, 5.2, 15.8);

  const fbmTex = makeFbmTexture(256, 1895);
  const goldTex = makeGoldLeafTexture(512, 95);
  const crackTex = makeCraquelureTexture(512, 36, 404);
  const sharedTime = { value: 0 };
  const radianceUniform = { value: 0.42 };

  /* ---- Procedural Intricate Moreau Byzantine/Baroque Filigree & Jewel Brocade Texture ---- */
  function makeBrocadeTex() {
    const r = mulberry32(895);
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#5c3c1b';
    ctx.fillRect(0, 0, 512, 512);

    // Rich dark antique umber & gold impasto brushwork base
    for (let i = 0; i < 420; i++) {
      const x = r() * 512;
      const y = r() * 512;
      ctx.fillStyle = r() > 0.45 ? 'rgba(204,152,64,0.22)' : 'rgba(32,18,10,0.3)';
      ctx.beginPath();
      ctx.ellipse(x, y, 6 + r() * 18, 4 + r() * 12, r() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }

    // Ornate repeating temple niches, filigree arches & jewel rosette medallions
    const cell = 128;
    for (let gx = 0; gx < 4; gx++) {
      for (let gy = 0; gy < 4; gy++) {
        const cx = gx * cell + cell * 0.5;
        const cy = gy * cell + cell * 0.5;

        // Carved gilded arch frame
        ctx.strokeStyle = 'rgba(245, 208, 118, 0.72)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(cx, cy, 46, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(42, 22, 10, 0.75)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx, cy, 34, 0, Math.PI * 2);
        ctx.stroke();

        // Petaled Byzantine rosette spokes
        ctx.strokeStyle = 'rgba(255, 226, 145, 0.65)';
        ctx.lineWidth = 2.2;
        for (let k = 0; k < 12; k++) {
          const a = (k / 12) * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(a) * 14, cy + Math.sin(a) * 14);
          ctx.lineTo(cx + Math.cos(a) * 42, cy + Math.sin(a) * 42);
          ctx.stroke();
        }

        // Tiny jeweled cabochon dot in center + pearl beading around border
        const gemCols = ['#b81e24', '#1d8560', '#2b70b8', '#e8b648'];
        ctx.fillStyle = gemCols[(gx + gy) % gemCols.length];
        ctx.beginPath();
        ctx.arc(cx, cy, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,248,220,0.85)';
        ctx.beginPath();
        ctx.arc(cx - 3, cy - 3, 3.2, 0, Math.PI * 2);
        ctx.fill();

        for (let p = 0; p < 16; p++) {
          const a = (p / 16) * Math.PI * 2;
          ctx.fillStyle = 'rgba(248, 228, 172, 0.8)';
          ctx.beginPath();
          ctx.arc(cx + Math.cos(a) * 53, cy + Math.sin(a) * 53, 2.3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  const brocadeTex = makeBrocadeTex();

  /* ---- Encrusted Gilded Filigree & Impasto Oil Shader ---- */
  function makeMoreauMat({
    color = '#c4923e',
    shadow = '#29180d',
    highlight = '#fae08e',
    brocadeMix = 0.72,
    brocadeScale = 0.32,
    emissive = 0.0,
    paintTex = null,
    doubleSide = false,
  }) {
    return new THREE.ShaderMaterial({
      transparent: !!paintTex,
      side: doubleSide ? THREE.DoubleSide : THREE.FrontSide,
      uniforms: {
        uColor: { value: new THREE.Color(color) },
        uShadow: { value: new THREE.Color(shadow) },
        uHighlight: { value: new THREE.Color(highlight) },
        uBrocadeMix: { value: brocadeMix },
        uBrocadeScale: { value: brocadeScale },
        uEmissive: { value: emissive },
        uTime: sharedTime,
        uRadiance: radianceUniform,
        uBrocade: { value: brocadeTex },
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
        uniform vec3 uShadow;
        uniform vec3 uHighlight;
        uniform float uBrocadeMix;
        uniform float uBrocadeScale;
        uniform float uEmissive;
        uniform float uTime;
        uniform float uRadiance;
        uniform sampler2D uBrocade;
        uniform sampler2D uFbm;
        uniform sampler2D uGoldTex;
        uniform sampler2D uPaintTex;
        uniform float uHasPaint;
        varying vec3 vWorldPos;
        varying vec3 vNormal;
        varying vec2 vUv;

        void main() {
          vec4 paint = vec4(1.0);
          if (uHasPaint > 0.5) {
            paint = texture2D(uPaintTex, vUv);
            if (paint.a < 0.25) discard;
          }

          vec3 N = normalize(vNormal);
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 L1 = normalize(vec3(0.25, 0.82, 0.78));
          vec3 L2 = normalize(vec3(0.0, 7.6, -1.5) - vWorldPos);

          vec2 p = vWorldPos.xy * uBrocadeScale + vWorldPos.zy * (uBrocadeScale * 0.45);
          vec3 broc = texture2D(uBrocade, p).rgb;
          vec4 n1 = texture2D(uFbm, p * 0.8);
          vec4 g = texture2D(uGoldTex, p * 1.4);

          vec3 surfColor = uHasPaint > 0.5 ? paint.rgb : mix(uColor, uColor * (broc * 1.65), uBrocadeMix);

          float ndl = dot(N, L1) * 0.5 + 0.5;
          float ndlSun = max(dot(N, L2), 0.0);
          vec3 base = mix(uShadow, surfColor, smoothstep(0.08, 0.86, ndl + (n1.r - 0.5) * 0.16));

          // Gilded impasto sheen
          vec3 H = normalize(L1 + V);
          float spec = pow(max(dot(N, H), 0.0), 22.0);
          base += uHighlight * spec * (0.28 + uBrocadeMix * 0.35) * (0.55 + 0.45 * g.r);

          // Warm crimson-gold light cast from apex sunburst
          float sunProx = 1.0 / (1.0 + length(vWorldPos - vec3(0.0, 7.6, -1.2)) * 0.22);
          base += vec3(1.0, 0.42, 0.16) * sunProx * ndlSun * (0.22 + uRadiance * 0.42);
          base += surfColor * uEmissive;

          gl_FragColor = vec4(base, 1.0);
        }
      `,
    });
  }

  /* ---- Cerulean Oil-Painted Sky Backdrop with Fine Craquelure ---- */
  const skyPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(52, 34),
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
          vec4 n1 = texture2D(uFbm, vUv * vec2(2.6, 2.0) + vec2(uTime * 0.004, 0.0));
          vec4 n2 = texture2D(uFbm, vUv * vec2(6.5, 4.5));
          float crack = texture2D(uCrack, vUv * 2.6).r;

          vec3 deepCerulean = vec3(0.22, 0.45, 0.76);
          vec3 paleSky = vec3(0.58, 0.78, 0.93);
          vec3 warmMist = vec3(0.78, 0.73, 0.62);

          vec3 col = mix(paleSky, deepCerulean, smoothstep(0.15, 0.92, vUv.y + (n1.r - 0.5) * 0.24));
          float cloud = smoothstep(0.42, 0.78, n1.g * 0.65 + n2.r * 0.35);
          col = mix(col, vec3(0.8, 0.88, 0.96), cloud * 0.32);
          float throneGlow = exp(-length((vUv - vec2(0.5, 0.58)) * vec2(2.4, 1.8)));
          col = mix(col, warmMist, throneGlow * (0.28 + uRadiance * 0.22));
          col = mix(col, col * 0.58, crack * 0.34);

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
  );
  skyPlane.position.set(0, 5.8, -11.5);
  scene.add(skyPlane);

  /* ---- Blazing Crimson & Gold Spiky Sunburst Halo ---- */
  const sunburst = new THREE.Mesh(
    new THREE.PlaneGeometry(7.2, 7.2),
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

          float rays1 = pow(abs(sin(ang * 9.0 + uTime * 0.2)), 2.8);
          float rays2 = pow(abs(sin(ang * 15.0 - uTime * 0.14 + 0.7)), 3.5);
          float rayLen = 0.42 + (rays1 * 0.36 + rays2 * 0.22) * (0.78 + uRadiance * 0.32);
          rayLen += smoothstep(0.0, 1.0, p.y) * 0.18;

          float mask = smoothstep(rayLen + 0.08, rayLen - 0.12, r);
          float core = exp(-r * 3.1);

          vec3 crimson = vec3(0.92, 0.15, 0.11);
          vec3 vermilion = vec3(1.0, 0.42, 0.18);
          vec3 goldWhite = vec3(1.0, 0.9, 0.54);

          vec3 col = mix(crimson, vermilion, smoothstep(0.15, 0.7, rays2));
          col = mix(col, goldWhite, clamp(core * 1.15 + pow(rays1 * rays2, 1.5) * 0.6, 0.0, 1.0));

          float alpha = clamp(mask * (0.88 + uRadiance * 0.2) + core * 0.8, 0.0, 1.0) * smoothstep(1.0, 0.75, r);
          if (alpha < 0.02) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `,
    })
  );
  sunburst.position.set(0, 7.65, -2.0);
  scene.add(sunburst);

  /* ---- Towering Symbolist Temple Throne & Flanking Dark-Lapis Columns ---- */
  const shrine = new THREE.Group();
  scene.add(shrine);

  const antiqueGold = makeMoreauMat({ color: '#cfa04c', shadow: '#2b1b0d', highlight: '#fce08b', brocadeMix: 0.78, brocadeScale: 0.36 });
  const darkBronze = makeMoreauMat({ color: '#785430', shadow: '#1c110a', highlight: '#dba856', brocadeMix: 0.85, brocadeScale: 0.32 });
  const lapisColumn = makeMoreauMat({ color: '#2b5480', shadow: '#121a26', highlight: '#c9a058', brocadeMix: 0.65, brocadeScale: 0.28 });
  const warmRoseArch = makeMoreauMat({ color: '#bf7962', shadow: '#3a1d19', highlight: '#f5c69c', brocadeMix: 0.82, brocadeScale: 0.4 });
  const emeraldSerpentMat = makeMoreauMat({ color: '#2e704c', shadow: '#0e2919', highlight: '#89cf9b', brocadeMix: 0.42, brocadeScale: 0.6 });
  const tapestryBlue = makeMoreauMat({ color: '#2e669c', shadow: '#122138', highlight: '#ebd082', brocadeMix: 0.85, brocadeScale: 0.48 });

  const mainArch = new THREE.Mesh(new THREE.TorusGeometry(3.45, 0.62, 14, 36, Math.PI), warmRoseArch);
  mainArch.position.set(0, 6.75, -2.55);
  shrine.add(mainArch);

  const innerArch = new THREE.Mesh(new THREE.TorusGeometry(2.65, 0.25, 10, 28, Math.PI), antiqueGold);
  innerArch.position.set(0, 6.75, -2.35);
  shrine.add(innerArch);

  const throneBack = new THREE.Mesh(new THREE.BoxGeometry(6.4, 7.6, 0.8), darkBronze);
  throneBack.position.set(0, 3.9, -2.8);
  shrine.add(throneBack);

  for (const side of [-1, 1]) {
    const pilaster = new THREE.Mesh(new THREE.BoxGeometry(1.75, 6.2, 1.3), darkBronze);
    pilaster.position.set(side * 3.7, 4.1, -2.1);
    shrine.add(pilaster);

    const spire = new THREE.Mesh(new THREE.ConeGeometry(0.95, 2.25, 8), antiqueGold);
    spire.position.set(side * 3.7, 8.2, -2.1);
    shrine.add(spire);

    const outerCol = new THREE.Mesh(new THREE.CylinderGeometry(0.98, 1.18, 13.8, 12), lapisColumn);
    outerCol.position.set(side * 7.6, 5.8, -1.6);
    shrine.add(outerCol);

    const pedBase = new THREE.Mesh(new THREE.BoxGeometry(2.95, 2.8, 2.2), antiqueGold);
    pedBase.position.set(side * 4.5, 1.0, 0.8);
    shrine.add(pedBase);

    const pedTop = new THREE.Mesh(new THREE.BoxGeometry(3.25, 0.45, 2.5), darkBronze);
    pedTop.position.set(side * 4.5, 2.5, 0.8);
    shrine.add(pedTop);

    for (let j = -2; j <= 2; j++) {
      const gem = new THREE.Mesh(
        new THREE.SphereGeometry(0.14, 10, 8),
        makeMoreauMat({
          color: j % 2 === 0 ? '#cc1f26' : '#1b8a64',
          highlight: '#fff2b0',
          brocadeMix: 0.05,
          emissive: 0.35,
        })
      );
      gem.position.set(side * 4.5 + j * 0.52, 2.15, 1.98);
      shrine.add(gem);
    }
  }

  for (let i = 0; i < 4; i++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(5.6 + i * 0.9, 0.48, 1.6 + i * 0.65), i % 2 === 0 ? antiqueGold : tapestryBlue);
    step.position.set(0, 1.5 - i * 0.48, -0.3 + i * 0.45);
    shrine.add(step);
  }

  /* ---- Hand-Painted Symbolist Deity & Pearlescent Semele Sculptural Painting Layer ---- */
  function makeDeityTableauTex() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 768;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 512, 768);

    // Flowing gilded imperial mantle & embroidered tapestry robes
    const robeGrad = ctx.createLinearGradient(120, 220, 390, 740);
    robeGrad.addColorStop(0, '#c48f3e');
    robeGrad.addColorStop(0.5, '#9e6828');
    robeGrad.addColorStop(1, '#5c3818');
    ctx.fillStyle = robeGrad;
    ctx.beginPath();
    ctx.moveTo(185, 215);
    ctx.lineTo(327, 215);
    ctx.bezierCurveTo(375, 360, 395, 570, 425, 748);
    ctx.lineTo(105, 748);
    ctx.bezierCurveTo(135, 560, 155, 355, 185, 215);
    ctx.closePath();
    ctx.fill();

    // Jeweled turquoise, gold & crimson Byzantine pectoral & lotus waist motif
    ctx.fillStyle = '#2d7d74';
    ctx.beginPath();
    ctx.ellipse(256, 252, 76, 32, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#f5d47a';
    ctx.lineWidth = 4;
    ctx.stroke();

    // Central medallion jewel & lotus emblem on cuirass
    ctx.fillStyle = '#1b5470';
    ctx.beginPath();
    ctx.arc(256, 286, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffe599';
    ctx.lineWidth = 4;
    ctx.stroke();

    // Embroidered floral lotus on solar plexus
    ctx.fillStyle = '#a83c5e';
    for (let p = -2; p <= 2; p++) {
      ctx.save();
      ctx.translate(256, 385);
      ctx.rotate(p * 0.28);
      ctx.beginPath();
      ctx.ellipse(0, -24, 9, 26, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = '#367a4e';
    ctx.beginPath();
    ctx.ellipse(222, 398, 22, 9, -0.4, 0, Math.PI * 2);
    ctx.ellipse(290, 398, 22, 9, 0.4, 0, Math.PI * 2);
    ctx.fill();

    // Dark curled hair & jeweled crown framing the deity's face
    ctx.fillStyle = '#2b1810';
    ctx.beginPath();
    ctx.ellipse(256, 128, 66, 76, 0, 0, Math.PI * 2);
    ctx.fill();

    // Sculpted Renaissance/Symbolist face (warm bronze-amber shading)
    const faceGrad = ctx.createRadialGradient(250, 118, 8, 256, 132, 54);
    faceGrad.addColorStop(0, '#f2c794');
    faceGrad.addColorStop(0.65, '#c48652');
    faceGrad.addColorStop(1, '#63381c');
    ctx.fillStyle = faceGrad;
    ctx.beginPath();
    ctx.ellipse(256, 134, 44, 58, 0, 0, Math.PI * 2);
    ctx.fill();

    // Neck
    ctx.fillStyle = '#b57848';
    ctx.fillRect(236, 184, 40, 42);

    // Classic solemn Symbolist eyes, brows, straight nose, calm mouth & forehead jewel
    ctx.strokeStyle = '#381e12';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(226, 118); ctx.quadraticCurveTo(238, 112, 248, 118);
    ctx.moveTo(264, 118); ctx.quadraticCurveTo(274, 112, 286, 118);
    ctx.stroke();

    ctx.fillStyle = '#f5e8d6';
    ctx.beginPath();
    ctx.ellipse(238, 126, 9, 5, 0, 0, Math.PI * 2);
    ctx.ellipse(274, 126, 9, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#24140d';
    ctx.beginPath();
    ctx.arc(238, 126, 4.2, 0, Math.PI * 2);
    ctx.arc(274, 126, 4.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#5e341c';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(256, 124); ctx.lineTo(254, 148); ctx.lineTo(260, 150);
    ctx.stroke();
    ctx.fillStyle = '#8f4434';
    ctx.beginPath();
    ctx.ellipse(256, 163, 12, 4.2, 0, 0, Math.PI * 2);
    ctx.fill();

    // Forehead pearl diadem
    ctx.fillStyle = '#fff2c4';
    ctx.beginPath();
    ctx.arc(256, 98, 6, 0, Math.PI * 2);
    ctx.fill();

    // Graceful reclining pearlescent Semele draped across lower left lap!
    ctx.save();
    ctx.translate(182, 470);
    ctx.rotate(-0.55);
    const semGrad = ctx.createLinearGradient(-45, -120, 45, 110);
    semGrad.addColorStop(0, '#fff5db');
    semGrad.addColorStop(0.6, '#edd4b0');
    semGrad.addColorStop(1, '#b58d68');
    ctx.fillStyle = semGrad;
    // Reclining torso & limbs
    ctx.beginPath();
    ctx.ellipse(0, 0, 32, 92, 0, 0, Math.PI * 2);
    ctx.fill();
    // Head tilted back in rapture
    ctx.beginPath();
    ctx.ellipse(-8, -108, 22, 26, -0.3, 0, Math.PI * 2);
    ctx.fill();
    // Outstretched graceful arm
    ctx.strokeStyle = '#f5e2c2';
    ctx.lineWidth = 17;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-14, -70);
    ctx.quadraticCurveTo(-78, -88, -128, -58);
    ctx.stroke();
    // Flowing golden hair ribbon & ivory drapery
    ctx.strokeStyle = '#e5be6a';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(-22, -112);
    ctx.bezierCurveTo(-78, -100, -115, -35, -162, -14);
    ctx.stroke();
    ctx.fillStyle = '#f8ecd4';
    ctx.beginPath();
    ctx.moveTo(-25, 42);
    ctx.quadraticCurveTo(38, 28, 52, 130);
    ctx.lineTo(-15, 155);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  const deityCard = new THREE.Mesh(
    new THREE.PlaneGeometry(5.6, 8.2),
    makeMoreauMat({
      color: '#ffffff',
      shadow: '#2b180d',
      highlight: '#ffe89e',
      brocadeMix: 0.0,
      emissive: 0.22,
      paintTex: makeDeityTableauTex(),
      doubleSide: true,
    })
  );
  deityCard.position.set(-0.15, 4.95, -0.35);
  shrine.add(deityCard);

  // Ornate Gilded Lyre on right & Coiled Emerald Serpent at foot
  const lyreGroup = new THREE.Group();
  lyreGroup.position.set(1.95, 5.1, -0.15);
  const lyreArcL = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.14, 8, 18, Math.PI * 0.9), antiqueGold);
  lyreArcL.rotation.z = Math.PI * 0.55;
  lyreGroup.add(lyreArcL);
  const lyreArcR = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.14, 8, 18, Math.PI * 0.9), antiqueGold);
  lyreArcR.rotation.z = -Math.PI * 0.45;
  lyreArcR.position.x = 0.22;
  lyreGroup.add(lyreArcR);
  const stringMat = new THREE.MeshBasicMaterial({ color: '#fff2cc' });
  for (let s = -2; s <= 2; s++) {
    const str = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.55, 5), stringMat);
    str.position.set(0.11 + s * 0.12, 0.08, 0);
    lyreGroup.add(str);
  }
  shrine.add(lyreGroup);

  const serpent = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.2, 10, 24), emeraldSerpentMat);
  serpent.position.set(-0.1, 2.2, 0.45);
  shrine.add(serpent);

  // Lush white lotus blossoms & crimson florals flanking the lower shrine pedestals
  const lilyMat = makeMoreauMat({ color: '#f7ebd4', shadow: '#6b5a42', brocadeMix: 0.08, emissive: 0.18 });
  const leafMat = makeMoreauMat({ color: '#2b5e36', shadow: '#0f2414', brocadeMix: 0.25 });
  const floralSpots = [[3.1, 2.75, 1.15], [3.55, 3.25, 0.95], [2.85, 2.1, 1.35], [-3.2, 2.55, 1.1], [-3.7, 3.05, 0.85]];
  for (const [fx, fy, fz] of floralSpots) {
    const fg = new THREE.Group();
    fg.position.set(fx, fy, fz);
    for (let p = 0; p < 6; p++) {
      const a = (p / 6) * Math.PI * 2;
      const pet = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.48, 5), p % 3 === 0 ? leafMat : lilyMat);
      pet.position.set(Math.cos(a) * 0.2, Math.sin(a) * 0.2, 0);
      pet.rotation.z = a - Math.PI / 2;
      fg.add(pet);
    }
    shrine.add(fg);
  }

  /* ---- Floating Painterly Botanical Starbursts in the Cerulean Sky ---- */
  function makeStarburstTex(colorA, colorB) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 58);
    g.addColorStop(0, colorA);
    g.addColorStop(0.5, colorB);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(64, 64, 58, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = colorA;
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(64, 64);
      ctx.lineTo(64 + Math.cos(a) * (34 + (i % 3) * 10), 64 + Math.sin(a) * (34 + (i % 3) * 10));
      ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  const burstTex1 = makeStarburstTex('rgba(255,244,196,0.9)', 'rgba(170,214,154,0.45)');
  const burstTex2 = makeStarburstTex('rgba(255,212,140,0.9)', 'rgba(230,110,75,0.4)');
  const skyBursts = [];
  for (const [i, [bx, by, bz, bs]] of [[-5.4, 6.2, -4.5, 1.6], [5.2, 6.4, -4.2, 1.55], [5.6, 5.2, -3.9, 1.25], [-4.8, 8.6, -5.0, 1.3], [4.4, 8.8, -4.8, 1.4]].entries()) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(bs, bs),
      new THREE.MeshBasicMaterial({ map: i % 2 === 0 ? burstTex1 : burstTex2, transparent: true, depthWrite: false })
    );
    m.position.set(bx, by, bz);
    m.userData = { phase: i * 1.3 };
    scene.add(m);
    skyBursts.push(m);
  }

  /* ---- 6 Interactive Dormant Cabochon Jewel Sconces ---- */
  const jewelDefs = [
    { pos: new THREE.Vector3(-4.5, 3.05, 1.15), color: '#e6222e', name: 'Ruby Altar' },
    { pos: new THREE.Vector3(4.5, 3.05, 1.15), color: '#1ea374', name: 'Emerald Altar' },
    { pos: new THREE.Vector3(-3.3, 5.6, 0.25), color: '#2b82d6', name: 'Sapphire Pillar' },
    { pos: new THREE.Vector3(2.2, 5.25, 0.55), color: '#ffb82e', name: 'Golden Lyre' },
    { pos: new THREE.Vector3(-0.1, 2.25, 0.9), color: '#5be095', name: 'Ouroboros Coil' },
    { pos: new THREE.Vector3(0.0, 9.0, -1.1), color: '#ff4824', name: 'Sunburst Crown' },
  ];

  const jewelNodes = jewelDefs.map((j, idx) => {
    const g = new THREE.Group();
    g.position.copy(j.pos);
    const mat = makeMoreauMat({ color: j.color, shadow: '#1a1210', highlight: '#fff6d1', brocadeMix: 0.08, emissive: 0.24 });
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 1), mat);
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.04, 8, 24), antiqueGold);
    g.add(gem, halo);
    scene.add(g);
    return { group: g, gem, halo, mat, lit: false, name: j.name, note: 330 * Math.pow(1.12246, idx * 2) };
  });

  const spark = new THREE.Group();
  spark.add(
    new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), new THREE.MeshBasicMaterial({ color: '#fff2b0' })),
    new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.035, 8, 24), new THREE.MeshBasicMaterial({ color: '#ff6430' }))
  );
  spark.position.set(0, 4.4, 3.2);
  scene.add(spark);
  if (captureMode) spark.visible = false;

  const moteCount = 140;
  const motePos = new Float32Array(moteCount * 3);
  for (let i = 0; i < moteCount; i++) {
    motePos[i * 3 + 0] = (rand() - 0.5) * 14;
    motePos[i * 3 + 1] = 0.6 + rand() * 10.5;
    motePos[i * 3 + 2] = -3 + rand() * 7;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  scene.add(new THREE.Points(moteGeo, new THREE.PointsMaterial({ color: '#ffe285', size: 0.11, transparent: true, opacity: 0.68 })));

  let litCount = 0;
  let pulseWave = 0;
  let orbitYaw = 0;
  let orbitPitch = 0.04;

  function awakenJewel(j) {
    if (j.lit) return;
    j.lit = true;
    litCount++;
    j.mat.uniforms.uEmissive.value = 1.1;
    audio.chord([j.note, j.note * 1.25, j.note * 1.5], 0.85, 'triangle', 0.055);
    setStatus(litCount === jewelNodes.length
      ? 'Sanctum Illuminated! The Crimson Sunburst blazes at full radiance'
      : `Awakened ${j.name} (${litCount}/${jewelNodes.length}) · Fly to remaining cabochon shrines`);
  }

  function triggerChime() {
    pulseWave = 1.0;
    audio.chime(587.33, 0.6, 'sine', 0.06);
    for (const j of jewelNodes) {
      if (!j.lit && spark.position.distanceTo(j.group.position) < 2.8) awakenJewel(j);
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
          vec3 s = texture2D(uColorTex, vUv + vec2(float(x), float(y)) * px * 2.5).rgb;
          float l = dot(s, vec3(0.3, 0.59, 0.11));
          bloom += s * smoothstep(0.7, 1.12, l);
        }
      }
      bloom /= 25.0;
      c += bloom * vec3(1.06, 0.84, 0.5) * (0.3 + uRadiance * 0.2);

      float crack = texture2D(uCrack, vUv * vec2(3.2, 2.4)).r;
      vec4 grain = texture2D(uFbm, vUv * vec2(7.0, 5.0));
      c = mix(c, c * 0.76, crack * 0.24);
      c += (grain.a - 0.5) * 0.026;
      c *= vec3(1.03, 0.99, 0.93);

      float vig = smoothstep(1.12, 0.28, length((vUv - 0.5) * vec2(1.15, 1.08)));
      c *= mix(0.68, 1.0, vig);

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
    orbitYaw = THREE.MathUtils.clamp(orbitYaw - drag.dx * 0.0045, -0.78, 0.78);
    orbitPitch = THREE.MathUtils.clamp(orbitPitch + drag.dy * 0.0035, -0.25, 0.38);

    const ax = input.axis();
    spark.position.x = THREE.MathUtils.clamp(spark.position.x + ax.x * dt * 5.2, -5.8, 5.8);
    spark.position.y = THREE.MathUtils.clamp(spark.position.y + ax.y * dt * 5.2, 1.5, 9.6);
    spark.position.z = 2.6 + Math.sin(elapsed * 1.4) * 0.45;
    spark.children[1].rotation.x = elapsed * 2.0;
    spark.children[1].rotation.y = elapsed * 1.6;
    spark.children[1].scale.setScalar(1.0 + pulseWave * 1.3);

    for (const j of jewelNodes) {
      j.gem.rotation.y = elapsed * (j.lit ? 1.8 : 0.6);
      j.halo.rotation.z = -elapsed * (j.lit ? 1.4 : 0.3);
      j.group.scale.setScalar(j.lit ? 1.18 + Math.sin(elapsed * 4.0) * 0.08 : 0.95);
      if (!j.lit && spark.position.distanceTo(j.group.position) < 1.35) awakenJewel(j);
    }

    const targetRad = 0.42 + (litCount / jewelNodes.length) * 0.8 + pulseWave * 0.25;
    radianceUniform.value = THREE.MathUtils.lerp(radianceUniform.value, targetRad, Math.min(1, dt * 4));
    sunburst.scale.setScalar(0.95 + radianceUniform.value * 0.22);

    for (const b of skyBursts) {
      b.rotation.z = elapsed * 0.12 + b.userData.phase;
      b.scale.setScalar(0.9 + radianceUniform.value * 0.25 + Math.sin(elapsed * 1.2 + b.userData.phase) * 0.08);
    }

    const mp = moteGeo.attributes.position;
    for (let i = 0; i < moteCount; i++) {
      let y = mp.getY(i) + dt * (0.18 + (i % 4) * 0.05);
      if (y > 11.2) y = 0.6;
      mp.setY(i, y);
    }
    mp.needsUpdate = true;

    const dist = 15.2;
    const cx = captureMode ? 0 : Math.sin(orbitYaw) * dist;
    const cy = captureMode ? 5.25 : 5.2 + orbitPitch * 6.0;
    const cz = captureMode ? dist : Math.cos(orbitYaw) * dist;
    camera.position.lerp(new THREE.Vector3(cx, cy, cz), captureMode ? 1 : Math.min(1, dt * 6));
    camera.lookAt(0, 5.1, -1.2);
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
