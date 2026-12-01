import * as THREE from 'three';
import { STROKE_DATA } from '../data/aquatint.js';
import { HERO_FOV, HERO_CAM_Z, createBrushPainting } from '../lib/brushEngine.js';

/**
 * Yoshitomo Nara Intaglio Print — Etching, Aquatint & Drypoint ("Aquatint Sky")
 * Multi-layer 3D rosin-aquatint & drypoint stroke diorama at native plate aspect.
 */
export function createDemo(api) {
  const { renderer, input, audio, setStatus, captureMode } = api;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#efeae0');

  const camera = new THREE.PerspectiveCamera(HERO_FOV, window.innerWidth / window.innerHeight, 0.2, 120);

  // 5 semantic 3D depth layers: aquatint sky -> dress/collar -> sculpted Nara head -> floating sky X-bandages
  const painting = createBrushPainting(STROKE_DATA, {
    layerDepths: [-1.4, -0.7, -0.15, 0.35, 0.95, 1.1],
    styleMode: 4,
    captureMode,
  });
  scene.add(painting.group);

  const W = painting.width;
  const H = painting.height;

  // Hand-etched interactive floating sky X-bandages spawned on Click / Space
  function makeBandageTex() {
    const c = document.createElement('canvas');
    c.width = c.height = 192;
    const ctx = c.getContext('2d');
    const drawStrip = (w, h, ang) => {
      ctx.save();
      ctx.translate(96, 96);
      ctx.rotate(ang);
      ctx.fillStyle = '#ebd7c6';
      ctx.strokeStyle = '#221c18';
      ctx.lineWidth = 3;
      ctx.fillRect(-w * 0.5, -h * 0.5, w, h);
      ctx.strokeRect(-w * 0.5, -h * 0.5, w, h);
      ctx.restore();
    };
    drawStrip(126, 44, -0.08);
    drawStrip(138, 52, 1.48);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }
  const bandageTex = makeBandageTex();
  const extraBandages = [];

  const catcher = new THREE.Mesh(
    new THREE.RingGeometry(0.16, 0.21, 20),
    new THREE.MeshBasicMaterial({ color: '#221c18', transparent: true, opacity: 0.65, side: THREE.DoubleSide, depthTest: false })
  );
  catcher.position.set(-1.5, 2.2, 1.25);
  catcher.renderOrder = 11;
  scene.add(catcher);
  if (captureMode) catcher.visible = false;

  let floated = 0;
  let yaw = 0;
  let pitch = 0;
  let curAspect = window.innerWidth / window.innerHeight;

  function floatBandage(pos) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(1.15, 1.15),
      new THREE.MeshBasicMaterial({ map: bandageTex, transparent: true, depthTest: false, side: THREE.DoubleSide })
    );
    m.position.set(pos.x, pos.y, 1.15);
    m.rotation.z = (Math.random() - 0.5) * 1.4;
    m.userData = { home: m.position.clone(), phase: Math.random() * 6.28, spin: (Math.random() - 0.5) * 0.3 };
    m.renderOrder = 10;
    scene.add(m);
    extraBandages.push(m);
    if (extraBandages.length > 10) scene.remove(extraBandages.shift());
    floated++;
    audio.chord([523.25, 659.25, 783.99], 0.5, 'sine', 0.05);
    setStatus(`Floated ${floated} drypoint X-bandage${floated === 1 ? '' : 's'} · Move pointer or drag to inspect 3D intaglio layers`);
  }

  const raycaster = new THREE.Raycaster();
  const hitPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -1.15);
  input.onAction = () => floatBandage(catcher.position);
  input.onClick = (ndc) => {
    raycaster.setFromCamera(ndc, camera);
    const pt = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(hitPlane, pt)) {
      catcher.position.set(THREE.MathUtils.clamp(pt.x, -W * 0.45, W * 0.45), THREE.MathUtils.clamp(pt.y, -H * 0.45, H * 0.45), 1.25);
      floatBandage(catcher.position);
    }
  };

  setStatus('Move pointer or WASD across the aquatint sky · Click or Space to float drypoint X-bandages · Drag to orbit');

  function update(dt, elapsed) {
    painting.uniforms.uTime.value = elapsed;

    const drag = input.consumeDrag();
    yaw = THREE.MathUtils.clamp(yaw - drag.dx * 0.0045, -0.52, 0.52);
    pitch = THREE.MathUtils.clamp(pitch + drag.dy * 0.0038, -0.32, 0.32);

    const ax = input.axis();
    if (Math.hypot(ax.x, ax.y) > 0.01) {
      catcher.position.x = THREE.MathUtils.clamp(catcher.position.x + ax.x * dt * 4.8, -W * 0.45, W * 0.45);
      catcher.position.y = THREE.MathUtils.clamp(catcher.position.y + ax.y * dt * 4.8, -H * 0.45, H * 0.45);
    } else if (!captureMode) {
      catcher.position.x = THREE.MathUtils.lerp(catcher.position.x, input.pointer.x * W * 0.42, dt * 3.5);
      catcher.position.y = THREE.MathUtils.lerp(catcher.position.y, input.pointer.y * H * 0.42, dt * 3.5);
    }

    if (!captureMode) {
      // Gentle living drift on the sky X-bandages (layer 4) & subtle head tracking response (layer 3)
      painting.layerOffsets[4].set(Math.sin(elapsed * 0.7) * 0.08, Math.cos(elapsed * 0.9) * 0.09, 0);
      painting.layerOffsets[3].set(catcher.position.x * 0.025, catcher.position.y * 0.018, 0);
    }

    for (const b of extraBandages) {
      b.position.x = b.userData.home.x + Math.sin(elapsed * 0.8 + b.userData.phase) * 0.18;
      b.position.y = b.userData.home.y + Math.cos(elapsed * 0.9 + b.userData.phase) * 0.16;
      b.rotation.z += b.userData.spin * dt * 0.3;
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
