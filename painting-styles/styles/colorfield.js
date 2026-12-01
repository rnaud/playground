import * as THREE from 'three';
import { STROKE_DATA } from '../data/colorfield.js';
import { HERO_FOV, HERO_CAM_Z, createBrushPainting } from '../lib/brushEngine.js';

/**
 * Modernist Color-Field & Fine Ink — "Chromatic Monoliths"
 * Multi-layer 3D sculpted color-field oil planes at native 3:4 aspect.
 */
export function createDemo(api) {
  const { renderer, input, audio, setStatus, captureMode } = api;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#1c1b19');

  const camera = new THREE.PerspectiveCamera(HERO_FOV, window.innerWidth / window.innerHeight, 0.2, 120);

  // 6 distinct sculptural architectural depth layers (charcoal backdrop -> blue pillars -> saffron wedges -> vermilion arches -> framing beams)
  const painting = createBrushPainting(STROKE_DATA, {
    layerDepths: [-1.8, -1.0, -0.3, 0.25, 0.75, 1.2],
    styleMode: 1,
    captureMode,
  });
  scene.add(painting.group);

  let expanded = false;
  let shiftAmt = 0;
  let yaw = 0;
  let pitch = 0;
  let curAspect = window.innerWidth / window.innerHeight;

  const targetShifts = [
    new THREE.Vector3(0, 0, -0.6),
    new THREE.Vector3(-0.35, -0.15, -0.2),
    new THREE.Vector3(0.4, 0.1, 0.1),
    new THREE.Vector3(-0.25, 0.22, 0.45),
    new THREE.Vector3(0.32, -0.12, 0.8),
    new THREE.Vector3(0, 0.16, 1.15),
  ];

  function toggleSculpturalShift() {
    expanded = !expanded;
    if (expanded) {
      audio.chord([261.63, 329.63, 392.0, 493.88], 0.85, 'triangle', 0.055);
      setStatus('Monoliths shifted in 3D space · Drag to orbit · Press Space or Click to realign perspective');
    } else {
      audio.chord([293.66, 440.0, 587.33], 0.9, 'sine', 0.06);
      setStatus('Perfect 1:1 painterly alignment restored · Drag to orbit · Space or Click to separate planes');
    }
  }

  input.onAction = toggleSculpturalShift;
  input.onClick = toggleSculpturalShift;
  setStatus('Drag to orbit the 3D color-field monoliths · Click or Space to separate & realign architectural planes');

  function update(dt, elapsed) {
    painting.uniforms.uTime.value = elapsed;

    const drag = input.consumeDrag();
    yaw = THREE.MathUtils.clamp(yaw - drag.dx * 0.005, -0.68, 0.68);
    pitch = THREE.MathUtils.clamp(pitch + drag.dy * 0.004, -0.38, 0.38);

    const ax = input.axis();
    if (!captureMode && Math.hypot(ax.x, ax.y) > 0.01) {
      yaw = THREE.MathUtils.clamp(yaw + ax.x * dt * 1.1, -0.68, 0.68);
      pitch = THREE.MathUtils.clamp(pitch + ax.y * dt * 0.8, -0.38, 0.38);
    }

    shiftAmt = THREE.MathUtils.lerp(shiftAmt, expanded && !captureMode ? 1.0 : 0.0, Math.min(1, dt * 4.5));
    for (let i = 0; i < 6; i++) {
      painting.layerOffsets[i].copy(targetShifts[i]).multiplyScalar(shiftAmt);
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
