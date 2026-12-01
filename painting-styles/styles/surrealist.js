import * as THREE from 'three';
import { STROKE_DATA } from '../data/surrealist.js';
import { HERO_FOV, HERO_CAM_Z, createBrushPainting } from '../lib/brushEngine.js';

/**
 * 1930s Salvador Dalí Surrealist Glazed Oil — "The Long Shadow"
 * Multi-layer 3D glazed academic oil brushstroke diorama at native canvas aspect.
 */
export function createDemo(api) {
  const { renderer, input, audio, setStatus, captureMode } = api;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#090807');

  const camera = new THREE.PerspectiveCamera(HERO_FOV, window.innerWidth / window.innerHeight, 0.2, 120);

  // 6 semantic 3D tenebrism depth layers: sapphire sky & obsidian void -> terracotta cylinder -> baroque scroll pedestal -> swirling seafoam waves -> shoulder & verdigris bust -> Dalí closed-eyed visage
  const painting = createBrushPainting(STROKE_DATA, {
    layerDepths: [-1.8, -1.05, -0.45, 0.05, 0.55, 0.95],
    styleMode: 6,
    captureMode,
  });
  scene.add(painting.group);

  const W = painting.width;
  const H = painting.height;

  let sunAzimuth = 0.0;
  let pulse = 0.0;
  let yaw = 0;
  let pitch = 0;
  let curAspect = window.innerWidth / window.innerHeight;

  function triggerVision() {
    pulse = 1.0;
    audio.chord([220, 277.18, 329.63, 440], 1.1, 'sine', 0.05);
    setStatus('Surreal ripple sent across the seafoam hair · Hold Q / E to sweep low sunset · Drag to orbit in 3D');
  }

  input.onAction = triggerVision;
  input.onClick = triggerVision;
  setStatus('Drag to orbit the 3D Dalí chiaroscuro layers · Hold Q / E to sweep sunset light · Space ripples the seafoam hair');

  function update(dt, elapsed) {
    painting.uniforms.uTime.value = elapsed;
    pulse = Math.max(0, pulse - dt * 0.85);
    painting.uniforms.uPulse.value = pulse;

    const drag = input.consumeDrag();
    yaw = THREE.MathUtils.clamp(yaw - drag.dx * 0.0045, -0.58, 0.58);
    pitch = THREE.MathUtils.clamp(pitch + drag.dy * 0.0038, -0.32, 0.32);

    const ax = input.axis();
    if (!captureMode && Math.hypot(ax.x, ax.y) > 0.01) {
      yaw = THREE.MathUtils.clamp(yaw + ax.x * dt * 0.95, -0.58, 0.58);
      pitch = THREE.MathUtils.clamp(pitch + ax.y * dt * 0.7, -0.32, 0.32);
    }

    if (input.keys.has('KeyQ')) sunAzimuth -= dt * 0.9;
    if (input.keys.has('KeyE')) sunAzimuth += dt * 0.9;
    sunAzimuth = THREE.MathUtils.clamp(sunAzimuth, -1.2, 1.2);

    if (!captureMode) {
      painting.layerOffsets[5].y = Math.sin(elapsed * 0.65) * 0.04;
      painting.uniforms.uLightPos.value.set(-W * 0.35 + sunAzimuth * 2.8, H * 0.05 + Math.sin(elapsed * 0.4) * 0.4, 2.5);
      painting.uniforms.uLightColor.value.set('#ffe094');
      painting.uniforms.uLightStrength.value = 0.16 + Math.abs(sunAzimuth) * 0.18 + pulse * 0.25;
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
