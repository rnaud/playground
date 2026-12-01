import * as THREE from 'three';
import { STROKE_DATA } from '../data/risograph.js';
import { HERO_FOV, HERO_CAM_Z, createBrushPainting } from '../lib/brushEngine.js';

/**
 * Japanese Risograph & Picture-Book Pastel Gouache — "Scooter Breeze"
 * Multi-layer 3D parallax diorama at native 1:1 aspect:
 * dusty cerulean sky -> drifting cumulus clouds -> mint hills -> cream puppy -> wide-eyed cat -> red retro scooter.
 */
export function createDemo(api) {
  const { renderer, input, audio, setStatus, captureMode } = api;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#5a9ec9');

  const camera = new THREE.PerspectiveCamera(HERO_FOV, window.innerWidth / window.innerHeight, 0.2, 120);

  // 6 semantic 3D depth layers: cerulean sky -> sunlit clouds -> mint hills -> fluffy puppy -> steering cat -> red scooter
  const painting = createBrushPainting(STROKE_DATA, {
    layerDepths: [-1.8, -1.25, -0.7, 0.0, 0.42, 0.92],
    styleMode: 7,
    captureMode,
  });
  scene.add(painting.group);

  let rev = 0;
  let steer = 0;
  let honkCount = 0;
  let yaw = 0;
  let pitch = 0;
  let curAspect = window.innerWidth / window.innerHeight;

  function honkAndRev() {
    rev = 1.0;
    honkCount++;
    // Playful retro scooter "beep-beep!" two-tone horn + happy chime
    audio.chime(587.33, 0.14, 'triangle', 0.06);
    setTimeout(() => audio.chime(698.46, 0.2, 'triangle', 0.06), 110);
    setStatus(`Beep-beep! Scooter revved (${honkCount}) · Steer with A/D · Drag to orbit the 3D risograph layers`);
  }

  input.onAction = honkAndRev;
  input.onClick = honkAndRev;
  setStatus('Steer the scooter breeze (A/D or Arrows) · Space or Click to beep-beep & rev · Drag to orbit in 3D');

  function update(dt, elapsed) {
    painting.uniforms.uTime.value = elapsed;
    rev = Math.max(0, rev - dt * 1.9);
    painting.uniforms.uPulse.value = rev;

    const drag = input.consumeDrag();
    yaw = THREE.MathUtils.clamp(yaw - drag.dx * 0.0045, -0.52, 0.52);
    pitch = THREE.MathUtils.clamp(pitch + drag.dy * 0.0038, -0.32, 0.32);

    const ax = input.axis();
    steer = THREE.MathUtils.lerp(steer, ax.x, Math.min(1, dt * 6));

    if (!captureMode) {
      // Drifting sunlit cumulus clouds (layer 1), passing hills (layer 2), gentle scooter buzz on puppy (3), cat (4), scooter (5)!
      const buzz = Math.sin(elapsed * (22 + rev * 18)) * (0.015 + rev * 0.045);
      const bob = Math.sin(elapsed * 4.5) * 0.04;
      painting.layerOffsets[1].set(Math.sin(elapsed * 0.35) * 0.28 - steer * 0.35, Math.cos(elapsed * 0.25) * 0.05, 0);
      painting.layerOffsets[2].set(-steer * 0.22, 0, 0);
      painting.layerOffsets[3].set(steer * 0.08, bob * 1.1 + buzz * 0.7, 0);
      painting.layerOffsets[4].set(steer * 0.14, bob * 0.8 + buzz, 0);
      painting.layerOffsets[5].set(steer * 0.2, buzz * 1.3 + rev * 0.08, rev * 0.15);
    }

    const baseZ = captureMode ? HERO_CAM_Z : painting.fitCameraZ(curAspect, 1.06);
    const cx = captureMode ? 0 : Math.sin(yaw + steer * 0.12) * baseZ;
    const cy = captureMode ? 0 : Math.sin(pitch) * baseZ * 0.55;
    const cz = captureMode ? baseZ : Math.cos(yaw + steer * 0.12) * baseZ;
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
