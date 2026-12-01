import * as THREE from 'three';

/**
 * Shared 3D Perspective-Compensated Instanced Brushstroke Painting Engine.
 *
 * Renders multi-scale edge-oriented brushstrokes packed into compact 8-byte records
 * as a single WebGL THREE.InstancedMesh with real 3D semantic depth layers.
 *
 * Perspective compensation guarantees that at the hero camera viewpoint every 3D layer
 * projects 1-to-1 pixel-accurately onto the painting frame, while orbiting, moving,
 * or triggering interactive layer shifts reveals genuine 3D sculptural parallax.
 */

export const HERO_HEIGHT = 10.0;
export const HERO_FOV = 38;
export const HERO_CAM_Z = (HERO_HEIGHT * 0.5) / Math.tan(THREE.MathUtils.degToRad(HERO_FOV * 0.5));

const LOG_MIN_RX = Math.log(0.0018);
const LOG_MAX_RX = Math.log(0.30);

export function decodeBase64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * Creates a complete 3D multi-layer painterly brushstroke diorama from STROKE_DATA.
 */
export function createBrushPainting(strokeData, opts = {}) {
  const {
    layerDepths = [-1.6, -0.95, -0.4, 0.0, 0.45, 0.85],
    styleMode = 0, // 0=lacquer, 1=colorfield, 2=symbolist, 3=cel, 4=aquatint, 5=frottage, 6=surrealist
    fbmTex = null,
    reliefTex = null,
    captureMode = false,
  } = opts;

  const aspect = strokeData.aspect;
  const W = HERO_HEIGHT * aspect;
  const H = HERO_HEIGHT;
  const diag = Math.max(W, H);
  const count = strokeData.count;
  const bytes = decodeBase64ToBytes(strokeData.b64);
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  // Per-instance attributes (keeps everything in ONE blazing-fast WebGL draw call!)
  const aPosLayer = new Float32Array(count * 4);   // world x, y, z, layer
  const aSizeAng = new Float32Array(count * 4);    // rx, ry, cos(-ang), sin(-ang)
  const aColorAlpha = new Float32Array(count * 4); // r, g, b, alpha (sRGB 0..1)

  for (let i = 0; i < count; i++) {
    const lo = dv.getUint32(i * 8, true);
    const hi = dv.getUint32(i * 8 + 4, true);

    const ix = lo & 1023;
    const iy = (lo >>> 10) & 1023;
    const irx = (lo >>> 20) & 63;
    const iry = (lo >>> 26) & 31;
    const ia = ((lo >>> 31) & 1) | ((hi & 15) << 1);
    const ir = (hi >>> 4) & 127;
    const ig = (hi >>> 11) & 127;
    const ib = (hi >>> 18) & 127;
    const ial = (hi >>> 25) & 15;
    const il = (hi >>> 29) & 7;

    const u = ix / 1023.0;
    const v = iy / 1023.0;
    const rxN = Math.exp(LOG_MIN_RX + (irx / 63.0) * (LOG_MAX_RX - LOG_MIN_RX));
    const ar = 0.14 + (iry / 31.0) * 0.86;
    const ryN = rxN * ar;
    const ang = (ia / 31.0) * Math.PI;

    const layer = Math.min(5, il);
    const zLayer = layerDepths[layer] ?? 0.0;
    // Perspective compensation so hero camera sees exact 1-to-1 coordinates!
    const persp = (HERO_CAM_Z - zLayer) / HERO_CAM_Z;

    const wx = (u - 0.5) * W * persp;
    const wy = (0.5 - v) * H * persp;
    const rx = rxN * diag * persp;
    const ry = ryN * diag * persp;

    const rot = -ang;
    aPosLayer[i * 4 + 0] = wx;
    aPosLayer[i * 4 + 1] = wy;
    aPosLayer[i * 4 + 2] = zLayer;
    aPosLayer[i * 4 + 3] = layer;

    aSizeAng[i * 4 + 0] = rx;
    aSizeAng[i * 4 + 1] = ry;
    aSizeAng[i * 4 + 2] = Math.cos(rot);
    aSizeAng[i * 4 + 3] = Math.sin(rot);

    aColorAlpha[i * 4 + 0] = ir / 127.0;
    aColorAlpha[i * 4 + 1] = ig / 127.0;
    aColorAlpha[i * 4 + 2] = ib / 127.0;
    aColorAlpha[i * 4 + 3] = ial / 15.0;
  }

  const baseGeo = new THREE.PlaneGeometry(2, 2);
  const instGeo = new THREE.InstancedBufferGeometry();
  instGeo.index = baseGeo.index;
  instGeo.attributes.position = baseGeo.attributes.position;
  instGeo.attributes.uv = baseGeo.attributes.uv;
  instGeo.instanceCount = count;

  instGeo.setAttribute('aPosLayer', new THREE.InstancedBufferAttribute(aPosLayer, 4));
  instGeo.setAttribute('aSizeAng', new THREE.InstancedBufferAttribute(aSizeAng, 4));
  instGeo.setAttribute('aColorAlpha', new THREE.InstancedBufferAttribute(aColorAlpha, 4));

  const layerOffsets = Array.from({ length: 6 }, () => new THREE.Vector3(0, 0, 0));

  const uniforms = {
    uSharpness: { value: strokeData.sharpness },
    uTime: { value: 0 },
    uStyleMode: { value: styleMode },
    uCapture: { value: captureMode ? 1.0 : 0.0 },
    uPulse: { value: 0.0 },
    uLightPos: { value: new THREE.Vector3(0, 0, 3.0) },
    uLightColor: { value: new THREE.Color('#ffcf70') },
    uLightStrength: { value: 0.0 },
    uLayerOffset: { value: layerOffsets },
    uCanvasSize: { value: new THREE.Vector2(W, H) },
    uFbm: { value: fbmTex },
    uHasFbm: { value: fbmTex ? 1.0 : 0.0 },
    uRelief: { value: reliefTex },
    uHasRelief: { value: reliefTex ? 1.0 : 0.0 },
  };

  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms,
    vertexShader: /* glsl */ `
      attribute vec4 aPosLayer;
      attribute vec4 aSizeAng;
      attribute vec4 aColorAlpha;

      uniform float uTime;
      uniform float uStyleMode;
      uniform float uCapture;
      uniform float uPulse;
      uniform vec3 uLayerOffset[6];
      uniform vec2 uCanvasSize;

      varying vec2 vLocal;
      varying vec4 vColAlpha;
      varying vec3 vWorldPos;
      varying float vLayer;
      varying float vSeed;
      varying float vRxNorm;

      float hash12(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }

      void main() {
        vec2 lp = position.xy; // in [-1, 1]
        vLocal = lp;
        vColAlpha = aColorAlpha;
        vLayer = aPosLayer.w;
        vSeed = hash12(aPosLayer.xy * 13.7);
        float diagW = max(uCanvasSize.x, uCanvasSize.y);
        float perspInv = 14.52105 / max(1.0, 14.52105 - aPosLayer.z);
        vRxNorm = (aSizeAng.x * perspInv) / diagW;

        int idx = int(clamp(aPosLayer.w + 0.5, 0.0, 5.0));
        vec3 loff = uLayerOffset[0];
        if (idx == 1) loff = uLayerOffset[1];
        else if (idx == 2) loff = uLayerOffset[2];
        else if (idx == 3) loff = uLayerOffset[3];
        else if (idx == 4) loff = uLayerOffset[4];
        else if (idx == 5) loff = uLayerOffset[5];

        vec2 scaled = lp * aSizeAng.xy;
        vec2 rotated = vec2(
          scaled.x * aSizeAng.z - scaled.y * aSizeAng.w,
          scaled.x * aSizeAng.w + scaled.y * aSizeAng.z
        );

        vec3 center = aPosLayer.xyz + loff;

        // Subtle live art-style motion in interactive mode (exact 1:1 frozen geometry in captureMode!)
        if (uCapture < 0.5) {
          // Mode 3 (Cel): authentic 12fps hand-drawn boil!
          if (abs(uStyleMode - 3.0) < 0.5) {
            float stepT = floor(uTime * 12.0);
            float jx = (hash12(aPosLayer.xy + stepT * 0.17) - 0.5) * 0.032;
            float jy = (hash12(aPosLayer.yx + stepT * 0.23) - 0.5) * 0.032;
            center.xy += vec2(jx, jy);
          }
          // Mode 6 (Surrealist): breathing liquid-wave undulation on seafoam hair (layer 3)
          if (abs(uStyleMode - 6.0) < 0.5 && idx == 3) {
            float wave = sin(center.x * 1.1 - uTime * 1.4 + center.y * 0.6) * (0.08 + uPulse * 0.16);
            center.y += wave;
            center.z += wave * 1.5;
          }
          // Mode 2 (Symbolist): gentle crimson sunburst shimmer on layer 2
          if (abs(uStyleMode - 2.0) < 0.5 && idx == 2) {
            center.xy *= 1.0 + sin(uTime * 2.4 + vSeed * 6.28) * (0.008 + uPulse * 0.03);
          }
        }

        vec3 pos = center + vec3(rotated, 0.0);
        vec4 wp = modelMatrix * vec4(pos, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uSharpness;
      uniform float uTime;
      uniform float uStyleMode;
      uniform float uCapture;
      uniform float uPulse;
      uniform vec3 uLightPos;
      uniform vec3 uLightColor;
      uniform float uLightStrength;
      uniform vec2 uCanvasSize;
      uniform sampler2D uFbm;
      uniform float uHasFbm;
      uniform sampler2D uRelief;
      uniform float uHasRelief;

      varying vec2 vLocal;
      varying vec4 vColAlpha;
      varying vec3 vWorldPos;
      varying float vLayer;
      varying float vSeed;
      varying float vRxNorm;

      void main() {
        float r = length(vLocal);
        if (r >= 1.0) discard;

        // Radius-adaptive brush sharpness matching C stroke_solver: silky soft washes + crisp micro-detail!
        float st = clamp((0.075 - vRxNorm) / (0.075 - 0.008), 0.0, 1.0);
        st = st * st * (3.0 - 2.0 * st);
        float effSharp = 0.12 + st * (uSharpness - 0.12);

        float t = clamp((1.0 - r) / max(0.001, 1.0 - effSharp), 0.0, 1.0);
        float k = t * t * (3.0 - 2.0 * t);
        float a = k * vColAlpha.a;
        if (a < 0.004) discard;

        vec3 col = vColAlpha.rgb;

        // Interactive style-authentic surface micro-response (kept ultra-clean in captureMode for 1:1 fidelity!)
        if (uCapture < 0.5) {
          vec3 V = normalize(cameraPosition - vWorldPos);
          // Interactive moving light pool (lanterns, celestial spark, surreal sun, ink pulse)
          if (uLightStrength > 0.001) {
            float d = length(vWorldPos.xy - uLightPos.xy);
            float falloff = exp(-d * 0.55) * uLightStrength;
            col += uLightColor * falloff * (0.35 + 0.65 * (1.0 - r));
          }
          // Subtle impasto brushstroke rim catchlight when orbiting in 3D
          float orbitAmt = length(cameraPosition.xy) * 0.08;
          if (orbitAmt > 0.01) {
            float rim = smoothstep(0.45, 0.92, r) * (vLocal.x * V.x + vLocal.y * V.y);
            col += vec3(0.08) * rim * min(1.0, orbitAmt);
          }
          // Gold-leaf & jeweled glint on warm golden strokes (lacquer & symbolist)
          if (abs(uStyleMode - 0.0) < 0.5 || abs(uStyleMode - 2.0) < 0.5) {
            float goldness = smoothstep(0.22, 0.58, col.r - col.b * 0.7) * smoothstep(0.35, 0.85, col.r);
            float glint = pow(max(0.0, sin(V.x * 6.0 + vWorldPos.x * 1.1 + vSeed * 6.28 + uTime * 0.8)), 6.0);
            col += vec3(0.45, 0.34, 0.12) * goldness * glint * (0.28 + uPulse * 0.4);
          }
          // Frottage gesso relief modulation
          if (abs(uStyleMode - 5.0) < 0.5 && uHasRelief > 0.5) {
            vec2 gUv = (vWorldPos.xy / uCanvasSize + 0.5) * 2.5;
            float h = texture2D(uRelief, gUv).r;
            float hR = texture2D(uRelief, gUv + vec2(0.004, 0.0)).r;
            col *= 0.96 + (h - hR) * 0.6;
          }
        }

        // Convert sRGB color directly to output (renderer uses sRGB / NoToneMapping; ShaderMaterial writes straight to target!)
        gl_FragColor = vec4(col, a);
      }
    `,
  });

  const strokeMesh = new THREE.Mesh(instGeo, material);
  strokeMesh.frustumCulled = false;
  strokeMesh.renderOrder = 2;

  // Underpainting ground slab matching the exact solver baseColor & perspective-compensated back plane
  const zBack = layerDepths[0] - 0.08;
  const backPersp = (HERO_CAM_Z - zBack) / HERO_CAM_Z;
  const [br, bg, bb] = strokeData.baseColor;
  const basePlane = new THREE.Mesh(
    new THREE.PlaneGeometry(W * backPersp, H * backPersp),
    new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uBase: { value: new THREE.Vector3(br / 255, bg / 255, bb / 255) },
      },
      vertexShader: `void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform vec3 uBase; void main() { gl_FragColor = vec4(uBase, 1.0); }`,
    })
  );
  basePlane.position.z = zBack;
  basePlane.renderOrder = 1;

  // Clean outer gallery frame border visible when orbiting in 3D (hidden outside viewport at hero capture!)
  const frameDepth = 0.25;
  const frameGeo = new THREE.BoxGeometry(W + 0.28, H + 0.28, frameDepth);
  const frameBack = new THREE.Mesh(
    frameGeo,
    new THREE.MeshBasicMaterial({ color: '#141210' })
  );
  frameBack.position.z = zBack - frameDepth * 0.5 - 0.15;
  frameBack.renderOrder = 0;

  const group = new THREE.Group();
  group.add(frameBack, basePlane, strokeMesh);

  return {
    group,
    strokeMesh,
    basePlane,
    material,
    uniforms,
    layerOffsets,
    width: W,
    height: H,
    aspect,
    /** Compute exact camera Z so the painting fills the viewport cleanly at any window aspect. */
    fitCameraZ(viewportAspect, padding = 1.0) {
      const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(HERO_FOV * 0.5));
      const zForH = (H * 0.5 * padding) / tanHalfFov;
      const zForW = (W * 0.5 * padding) / (tanHalfFov * Math.max(0.2, viewportAspect));
      return Math.max(zForH, zForW);
    },
  };
}
