import * as THREE from 'three';
import { STROKE_DATA } from '../data/cel.js';
import { HERO_FOV, HERO_CAM_Z, createBrushPainting } from '../lib/brushEngine.js';

/**
 * 1960s Psychedelic Hand-Drawn Cel & Colored-Pencil Animation — "Carnival Boil"
 * Multi-layer 3D instanced wax-pencil & ink animation cels with authentic 12fps boil.
 */
export function createDemo(api) {
  const { renderer, input, audio, setStatus, captureMode } = api;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#dfe6ef');

  const camera = new THREE.PerspectiveCamera(HERO_FOV, window.innerWidth / window.innerHeight, 0.2, 120);

  // 6 authentic multiplane animation cel depth layers (sky -> carnival UFOs -> blue cone-head booth -> orange spiral booth -> characters -> foreground green creature)
  const painting = createBrushPainting(STROKE_DATA, {
    layerDepths: [-1.8, -1.1, -0.5, 0.0, 0.45, 0.95],
    styleMode: 3,
    captureMode,
  });
  scene.add(painting.group);

  const W = painting.width;
  const H = painting.height;

  // Bouncy hand-drawn star cursor (hidden in captureMode)
  const star = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.22, 0),
    new THREE.MeshBasicMaterial({ color: '#ff3b14', wireframe: true, depthTest: false })
  );
  star.position.set(0, 0, 1.3);
  star.renderOrder = 10;
  scene.add(star);
  if (captureMode) star.visible = false;

  const layerBounce = [0, 0, 0, 0, 0, 0];
  let bounceCount = 0;
  let yaw = 0;
  let pitch = 0;
  let curAspect = window.innerWidth / window.innerHeight;

  const notes = [330, 392, 440, 523.25, 587.33, 659.25];
  function bounceCarnival(layerIdx = -1) {
    bounceCount++;
    if (layerIdx >= 0) {
      layerBounce[layerIdx] = 1.0;
    } else {
      for (let i = 1; i < 6; i++) layerBounce[i] = 0.8 + Math.random() * 0.4;
    }
    const n = notes[bounceCount % notes.length];
    audio.chord([n, n * 1.25, n * 1.5], 0.45, 'triangle', 0.055);
    setStatus(`12fps Carnival Boil! Bounced ${bounceCount} time${bounceCount === 1 ? '' : 's'} · Drag to inspect multiplane cels`);
  }

  const raycaster = new THREE.Raycaster();
  const hitPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -1.0);
  input.onAction = () => bounceCarnival(-1);
  input.onClick = (ndc) => {
    raycaster.setFromCamera(ndc, camera);
    const pt = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(hitPlane, pt)) {
      star.position.set(THREE.MathUtils.clamp(pt.x, -W * 0.46, W * 0.46), THREE.MathUtils.clamp(pt.y, -H * 0.46, H * 0.46), 1.3);
      const u = pt.x / W + 0.5;
      const v = 0.5 - pt.y / H;
      const targetLayer = u > 0.66 && v > 0.56 ? 5 : u > 0.64 && v > 0.26 ? 2 : v < 0.32 && u > 0.58 ? 1 : 4;
      bounceCarnival(targetLayer);
    }
  };

  setStatus('Living 12fps hand-drawn cel boil · WASD / Click / Space to bounce booths & UFOs · Drag to orbit multiplane cels');

  function update(dt, elapsed) {
    painting.uniforms.uTime.value = elapsed;

    const drag = input.consumeDrag();
    yaw = THREE.MathUtils.clamp(yaw - drag.dx * 0.0045, -0.52, 0.52);
    pitch = THREE.MathUtils.clamp(pitch + drag.dy * 0.0038, -0.32, 0.32);

    const ax = input.axis();
    star.position.x = THREE.MathUtils.clamp(star.position.x + ax.x * dt * 5.2, -W * 0.46, W * 0.46);
    star.position.y = THREE.MathUtils.clamp(star.position.y + ax.y * dt * 5.2, -H * 0.46, H * 0.46);
    star.rotation.z = Math.floor(elapsed * 12) * 0.35;

    if (!captureMode) {
      const stepped = Math.floor(elapsed * 12) / 12;
      for (let i = 0; i < 6; i++) {
        layerBounce[i] = Math.max(0, layerBounce[i] - dt * 2.8);
        const bob = Math.sin(stepped * (2.5 + i * 0.6) + i) * 0.04;
        const jump = Math.sin(layerBounce[i] * Math.PI) * 0.36;
        painting.layerOffsets[i].set(0, bob + jump, 0);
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
