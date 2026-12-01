import * as THREE from 'three';
import { STROKE_DATA } from '../data/frottage.js';
import { HERO_FOV, HERO_CAM_Z, createBrushPainting } from '../lib/brushEngine.js';
import { makeGessoReliefTexture } from '../lib/common.js';

/**
 * Troweled Gesso Impasto & Collagraph / Frottage Print — "Frottage Flock"
 * Multi-layer 3D dry-brush collagraph stroke diorama over plaster relief at native aspect.
 */
export function createDemo(api) {
  const { renderer, input, audio, setStatus, captureMode } = api;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#eae1cf');

  const camera = new THREE.PerspectiveCamera(HERO_FOV, window.innerWidth / window.innerHeight, 0.2, 120);
  const gessoTex = makeGessoReliefTexture(512, 88);

  // Semantic 3D relief layers: troweled ivory gesso -> back collagraph plumage -> right owl & pendants -> hero central clockwork dove
  const painting = createBrushPainting(STROKE_DATA, {
    layerDepths: [-1.4, -0.9, -0.35, 0.25, 0.78, 1.05],
    styleMode: 5,
    reliefTex: gessoTex,
    captureMode,
  });
  scene.add(painting.group);

  const W = painting.width;
  const H = painting.height;

  // Gliding interactive clockwork marker (hidden in captureMode)
  const glider = new THREE.Group();
  const gOuter = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.23, 18), new THREE.MeshBasicMaterial({ color: '#7a1f28', side: THREE.DoubleSide, depthTest: false }));
  const gInner = new THREE.Mesh(new THREE.CircleGeometry(0.07, 14), new THREE.MeshBasicMaterial({ color: '#efe7d6', depthTest: false }));
  gOuter.renderOrder = 11;
  gInner.renderOrder = 11;
  glider.add(gOuter, gInner);
  glider.position.set(0.6, 0.6, 1.2);
  scene.add(glider);
  if (captureMode) glider.visible = false;

  let pulse = 0;
  let pulseCount = 0;
  let yaw = 0;
  let pitch = 0;
  let curAspect = window.innerWidth / window.innerHeight;

  function triggerInkPulse() {
    pulse = 1.0;
    pulseCount++;
    const note = 330 * Math.pow(1.12246, pulseCount % 6);
    audio.chord([note, note * 1.25, note * 1.5], 0.55, 'triangle', 0.055);
    setStatus(`Collagraph ink pulse #${pulseCount} · Drag to orbit 3D gesso relief & clockwork bird layers`);
  }

  const raycaster = new THREE.Raycaster();
  const hitPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -1.1);
  input.onAction = triggerInkPulse;
  input.onClick = (ndc) => {
    raycaster.setFromCamera(ndc, camera);
    const pt = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(hitPlane, pt)) {
      glider.position.set(THREE.MathUtils.clamp(pt.x, -W * 0.45, W * 0.45), THREE.MathUtils.clamp(pt.y, -H * 0.45, H * 0.45), 1.2);
      triggerInkPulse();
    }
  };

  setStatus('Glide across the collagraph (WASD) & Space or Click to pulse dry-brush ink · Drag to orbit 3D relief');

  function update(dt, elapsed) {
    painting.uniforms.uTime.value = elapsed;
    pulse = Math.max(0, pulse - dt * 1.6);
    painting.uniforms.uPulse.value = pulse;

    const drag = input.consumeDrag();
    yaw = THREE.MathUtils.clamp(yaw - drag.dx * 0.0045, -0.52, 0.52);
    pitch = THREE.MathUtils.clamp(pitch + drag.dy * 0.0038, -0.32, 0.32);

    const ax = input.axis();
    glider.position.x = THREE.MathUtils.clamp(glider.position.x + ax.x * dt * 5.0, -W * 0.45, W * 0.45);
    glider.position.y = THREE.MathUtils.clamp(glider.position.y + ax.y * dt * 5.0, -H * 0.45, H * 0.45);
    glider.rotation.z = elapsed * (1.2 + pulse * 5.0);

    if (!captureMode) {
      // Subtle breathing lift on the central clockwork dove (layer 4) & nested birds (layer 3)
      painting.layerOffsets[4].set(0, Math.sin(elapsed * 1.1) * 0.05 + pulse * 0.12, pulse * 0.32);
      painting.layerOffsets[3].set(Math.sin(elapsed * 0.9) * 0.04, Math.cos(elapsed * 1.0) * 0.04, pulse * 0.18);
      painting.uniforms.uLightPos.value.copy(glider.position);
      painting.uniforms.uLightColor.value.set('#b8383f');
      painting.uniforms.uLightStrength.value = 0.14 + pulse * 0.35;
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
