import * as THREE from 'three';
import { STROKE_DATA } from '../data/symbolist.js';
import { HERO_FOV, HERO_CAM_Z, createBrushPainting } from '../lib/brushEngine.js';

/**
 * Gustave Moreau Symbolist Jeweled Oil Impasto — "Sanctum of Radiance"
 * Multi-layer 3D gilded-impasto brushstroke diorama at native 3:4 aspect.
 */
export function createDemo(api) {
  const { renderer, input, audio, setStatus, captureMode } = api;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#1d3b5c');

  const camera = new THREE.PerspectiveCamera(HERO_FOV, window.innerWidth / window.innerHeight, 0.2, 120);

  // 6 semantic 3D layers: cerulean sky -> temple piers/dome -> crimson sunburst -> Jupiter & lyre -> Semele -> foreground jeweled pedestals
  const painting = createBrushPainting(STROKE_DATA, {
    layerDepths: [-1.7, -1.0, -0.45, 0.0, 0.45, 0.85],
    styleMode: 2,
    captureMode,
  });
  scene.add(painting.group);

  /* ---- 6 Interactive Cabochon Jewel Shrines & Flying Golden Spark ---- */
  const W = painting.width;
  const H = painting.height;
  const jewelDefs = [
    { u: 0.14, v: 0.84, color: '#e6222e', name: 'Ruby Pedestal' },
    { u: 0.86, v: 0.84, color: '#1ea374', name: 'Emerald Pedestal' },
    { u: 0.22, v: 0.34, color: '#3b92e6', name: 'Sapphire Turret' },
    { u: 0.68, v: 0.42, color: '#ffb82e', name: 'Golden Lyre' },
    { u: 0.47, v: 0.80, color: '#5be095', name: 'Ouroboros Coil' },
    { u: 0.49, v: 0.14, color: '#ff4824', name: 'Crimson Sunburst' },
  ];

  const goldBezelMat = new THREE.MeshBasicMaterial({ color: '#f5d076', depthTest: false });
  const jewelNodes = jewelDefs.map((j, idx) => {
    const g = new THREE.Group();
    g.position.set((j.u - 0.5) * W, (0.5 - j.v) * H, 1.1);
    const gem = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.16, 1),
      new THREE.MeshBasicMaterial({ color: j.color, transparent: true, opacity: 0.65, depthTest: false })
    );
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.024, 8, 20), goldBezelMat);
    gem.renderOrder = 10;
    halo.renderOrder = 10;
    g.add(gem, halo);
    scene.add(g);
    if (captureMode) g.visible = false;
    return { group: g, gem, halo, lit: false, name: j.name, note: 330 * Math.pow(1.12246, idx * 2) };
  });

  const spark = new THREE.Group();
  const sCore = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), new THREE.MeshBasicMaterial({ color: '#fff2b0', depthTest: false }));
  const sRing = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.025, 8, 22), new THREE.MeshBasicMaterial({ color: '#ff6430', depthTest: false }));
  sCore.renderOrder = 12;
  sRing.renderOrder = 12;
  spark.add(sCore, sRing);
  spark.position.set(0, -0.6, 1.25);
  scene.add(spark);
  if (captureMode) spark.visible = false;

  let litCount = 0;
  let pulse = 0;
  let yaw = 0;
  let pitch = 0;
  let curAspect = window.innerWidth / window.innerHeight;

  function awakenJewel(j) {
    if (j.lit) return;
    j.lit = true;
    litCount++;
    pulse = 1.0;
    j.gem.material.opacity = 1.0;
    audio.chord([j.note, j.note * 1.25, j.note * 1.5], 0.85, 'triangle', 0.055);
    setStatus(litCount === jewelNodes.length
      ? 'Sanctum Illuminated! The Crimson Sunburst blazes at full gilded radiance'
      : `Awakened ${j.name} (${litCount}/${jewelNodes.length}) · Fly spark to remaining shrines`);
  }

  function triggerChime() {
    pulse = 1.0;
    audio.chime(587.33, 0.6, 'sine', 0.055);
    for (const j of jewelNodes) {
      if (!j.lit && Math.hypot(spark.position.x - j.group.position.x, spark.position.y - j.group.position.y) < 1.8) {
        awakenJewel(j);
      }
    }
  }

  const raycaster = new THREE.Raycaster();
  const hitPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -1.1);
  input.onAction = triggerChime;
  input.onClick = (ndc) => {
    raycaster.setFromCamera(ndc, camera);
    const pt = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(hitPlane, pt)) {
      spark.position.set(
        THREE.MathUtils.clamp(pt.x, -W * 0.46, W * 0.46),
        THREE.MathUtils.clamp(pt.y, -H * 0.46, H * 0.46),
        1.25
      );
      triggerChime();
    }
  };

  setStatus('Fly the golden spark (WASD) & Space or Click to awaken 6 cabochon shrines · Drag to orbit in 3D');

  function update(dt, elapsed) {
    painting.uniforms.uTime.value = elapsed;
    pulse = Math.max(0, pulse - dt * 1.4);
    painting.uniforms.uPulse.value = pulse + (litCount / jewelNodes.length) * 0.45;

    const drag = input.consumeDrag();
    yaw = THREE.MathUtils.clamp(yaw - drag.dx * 0.0045, -0.55, 0.55);
    pitch = THREE.MathUtils.clamp(pitch + drag.dy * 0.0038, -0.32, 0.32);

    const ax = input.axis();
    spark.position.x = THREE.MathUtils.clamp(spark.position.x + ax.x * dt * 4.8, -W * 0.46, W * 0.46);
    spark.position.y = THREE.MathUtils.clamp(spark.position.y + ax.y * dt * 4.8, -H * 0.46, H * 0.46);
    sRing.rotation.x = elapsed * 2.1;
    sRing.rotation.y = elapsed * 1.5;
    sRing.scale.setScalar(1.0 + pulse * 0.9);

    if (!captureMode) {
      painting.uniforms.uLightPos.value.copy(spark.position);
      painting.uniforms.uLightColor.value.set('#ffcf68');
      painting.uniforms.uLightStrength.value = 0.22 + pulse * 0.45;
      for (const j of jewelNodes) {
        j.gem.rotation.y = elapsed * (j.lit ? 2.4 : 0.8);
        j.halo.scale.setScalar(j.lit ? 1.2 + Math.sin(elapsed * 4) * 0.1 : 0.9);
        if (!j.lit && Math.hypot(spark.position.x - j.group.position.x, spark.position.y - j.group.position.y) < 0.9) {
          awakenJewel(j);
        }
      }
    }

    const baseZ = captureMode ? HERO_CAM_Z : painting.fitCameraZ(curAspect, 1.06);
    const cx = captureMode ? 0 : Math.sin(yaw) * baseZ;
    const cy = captureMode ? 0 : Math.sin(pitch) * baseZ * 0.55;
    const cz = captureMode ? baseZ : Math.cos(yaw) * baseZ;
    camera.position.lerp(new THREE.Vector3(cx, cy, cz), captureMode ? 1 : Math.min(1, dt * 6));
    camera.lookAt(0, 0, 0);
  }

  return {
    update,
    render() {
      renderer.render(scene, camera);
    },
    resize(w, h) {
      curAspect = w / h;
      camera.aspect = curAspect;
      camera.updateProjectionMatrix();
    },
  };
}
