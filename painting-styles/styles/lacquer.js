import * as THREE from 'three';
import { STROKE_DATA } from '../data/lacquer.js';
import { HERO_FOV, HERO_CAM_Z, createBrushPainting } from '../lib/brushEngine.js';
import { makeFbmTexture } from '../lib/common.js';

/**
 * Vietnamese Gold-Leaf Lacquer (Sơn Mài) — "Lantern Night at Turtle Tower"
 * Multi-layer 3D instanced lacquer brushstroke & gold-leaf diorama at native 4:3 aspect.
 */
export function createDemo(api) {
  const { renderer, input, audio, setStatus, captureMode } = api;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#140c08');

  const camera = new THREE.PerspectiveCamera(HERO_FOV, window.innerWidth / window.innerHeight, 0.2, 120);
  const fbmTex = makeFbmTexture(256, 42);

  // 5 semantic 3D depth layers: night sky -> gold canopies/tower/lanterns -> midground crowd -> front crowd -> foreground & reflective plaza
  const painting = createBrushPainting(STROKE_DATA, {
    layerDepths: [-1.5, -0.85, -0.35, 0.15, 0.65, 0.9],
    styleMode: 0,
    fbmTex,
    captureMode,
  });
  scene.add(painting.group);

  /* ---- Interactive 3D Floating Lotus Lanterns ---- */
  const lanterns = [];
  let releasedCount = 0;
  let pulse = 0;

  function spawnLantern(worldPos) {
    const g = new THREE.Group();
    const glowMat = new THREE.MeshBasicMaterial({ color: '#ffbe38', transparent: true, opacity: 0.92 });
    const petalMat = new THREE.MeshBasicMaterial({ color: '#ff6418', transparent: true, opacity: 0.85 });
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), glowMat);
    g.add(core);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const p = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.22, 4), petalMat);
      p.position.set(Math.cos(a) * 0.14, 0.02, Math.sin(a) * 0.14);
      p.rotation.z = -Math.cos(a) * 0.8;
      p.rotation.x = Math.sin(a) * 0.8;
      g.add(p);
    }
    g.position.copy(worldPos);
    g.userData = { vx: (Math.random() - 0.5) * 0.35, vy: 0.28 + Math.random() * 0.22, phase: Math.random() * 6.28 };
    g.renderOrder = 10;
    scene.add(g);
    lanterns.push(g);
    if (lanterns.length > 24) scene.remove(lanterns.shift());

    releasedCount++;
    pulse = 1.0;
    painting.uniforms.uLightPos.value.copy(worldPos);
    painting.uniforms.uLightColor.value.set('#ffb238');
    audio.chord([392, 523.25, 659.25], 0.65, 'sine', 0.055);
    setStatus(`Lanterns afloat: ${releasedCount} · Golden lacquer shimmer brightening`);
  }

  // Interactive cursor lantern guide (hidden in captureMode!)
  const guide = new THREE.Mesh(
    new THREE.RingGeometry(0.16, 0.22, 20),
    new THREE.MeshBasicMaterial({ color: '#ffd45c', transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthTest: false })
  );
  guide.position.set(0, -2.2, 1.1);
  guide.renderOrder = 11;
  scene.add(guide);
  if (captureMode) guide.visible = false;

  const raycaster = new THREE.Raycaster();
  const hitPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -0.9);
  input.onAction = () => spawnLantern(guide.position.clone());
  input.onClick = (ndc) => {
    raycaster.setFromCamera(ndc, camera);
    const pt = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(hitPlane, pt)) {
      pt.x = THREE.MathUtils.clamp(pt.x, -painting.width * 0.46, painting.width * 0.46);
      pt.y = THREE.MathUtils.clamp(pt.y, -painting.height * 0.46, painting.height * 0.46);
      guide.position.set(pt.x, pt.y, 1.1);
      spawnLantern(guide.position.clone());
    }
  };

  setStatus('Stroll & drag to explore 3D lacquer layers · Space or Click to release lotus lanterns');

  let yaw = 0;
  let pitch = 0;
  let curAspect = window.innerWidth / window.innerHeight;

  function update(dt, elapsed) {
    painting.uniforms.uTime.value = elapsed;
    pulse = Math.max(0, pulse - dt * 1.4);
    painting.uniforms.uPulse.value = pulse;

    const drag = input.consumeDrag();
    yaw = THREE.MathUtils.clamp(yaw - drag.dx * 0.0045, -0.52, 0.52);
    pitch = THREE.MathUtils.clamp(pitch + drag.dy * 0.0038, -0.32, 0.32);

    const ax = input.axis();
    guide.position.x = THREE.MathUtils.clamp(guide.position.x + ax.x * dt * 4.8, -painting.width * 0.46, painting.width * 0.46);
    guide.position.y = THREE.MathUtils.clamp(guide.position.y + ax.y * dt * 4.8, -painting.height * 0.46, painting.height * 0.46);

    if (!captureMode) {
      // Gentle living crowd sway across depth layers
      painting.layerOffsets[1].x = Math.sin(elapsed * 0.6) * 0.04;
      painting.layerOffsets[2].x = Math.sin(elapsed * 0.9 + 1.0) * 0.05;
      painting.layerOffsets[3].x = Math.cos(elapsed * 0.8) * 0.06;
      painting.layerOffsets[4].y = Math.sin(elapsed * 1.2) * 0.03;

      painting.uniforms.uLightPos.value.lerp(guide.position, Math.min(1, dt * 6));
      painting.uniforms.uLightStrength.value = 0.24 + pulse * 0.42;
    }

    for (let i = lanterns.length - 1; i >= 0; i--) {
      const l = lanterns[i];
      l.position.x += l.userData.vx * dt + Math.sin(elapsed * 2.0 + l.userData.phase) * 0.14 * dt;
      l.position.y += l.userData.vy * dt;
      l.rotation.y += dt * 1.2;
      if (l.position.y > painting.height * 0.52) {
        scene.remove(l);
        lanterns.splice(i, 1);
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
