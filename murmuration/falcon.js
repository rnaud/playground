// Murmuration: the falcon. A small kinematic flight model (bank to turn, pitch, fold the wings to stoop),
// a silhouette whose wings are re-posed every frame, and the chase camera that follows it.

import * as THREE from 'three/webgpu';

const CRUISE = 24, TOP = 96, G = 9.8;

export function createFalcon(scene) {
  const S = 1.5;                                                  // drawn a little larger than life so it reads
  const geo = new THREE.BufferGeometry();
  const verts = new Float32Array(16 * 9);
  geo.setAttribute('position', new THREE.BufferAttribute(verts, 3).setUsage(THREE.DynamicDrawUsage));
  const mat = new THREE.MeshBasicNodeMaterial({ color: '#1b1513', side: THREE.DoubleSide, fog: false });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.renderOrder = 20;
  scene.add(mesh);

  const f = {
    mesh, pos: new THREE.Vector3(60, 150, 520), yaw: 0.1, pitch: 0, roll: 0, speed: CRUISE, stoop: 0, phase: 0, flapAmt: 1,
    fwd: new THREE.Vector3(0, 0, -1), vel: new THREE.Vector3(), cruise: CRUISE,
  };

  function pose() {
    const fold = f.stoop, flap = Math.sin(f.phase) * 0.55 * f.flapAmt * (1 - fold) + 0.1 * (1 - fold);
    let n = 0;
    const tri = (a, b, c) => { verts.set(a, n); verts.set(b, n + 3); verts.set(c, n + 6); n += 9; };
    const lerp = (a, b) => a + (b - a) * fold;
    tri([0, 0.02, 0.44], [-0.085, 0, 0.1], [0.085, 0, 0.1]);                       // head
    tri([-0.085, 0, 0.1], [0.085, 0, 0.1], [0, -0.09, -0.02]);                     // breast
    tri([-0.085, 0, 0.1], [-0.06, 0, -0.27], [0.06, 0, -0.27]);                    // back
    tri([-0.085, 0, 0.1], [0.06, 0, -0.27], [0.085, 0, 0.1]);
    tri([-0.06, 0, -0.27], [lerp(-0.15, -0.07), 0, -0.62], [0, 0, -0.6]);          // tail
    tri([0.06, 0, -0.27], [0, 0, -0.6], [lerp(0.15, 0.07), 0, -0.62]);
    tri([-0.06, 0, -0.27], [0, 0, -0.6], [0.06, 0, -0.27]);
    for (const s of [-1, 1]) {
      const c1 = Math.cos(flap), s1 = Math.sin(flap), c2 = Math.cos(flap * 1.7), s2 = Math.sin(flap * 1.7);
      const wx = lerp(0.42, 0.2), tx = lerp(0.8, 0.17), bx = lerp(0.34, 0.14);
      const shoulder = [s * 0.07, 0, 0.13], root = [s * 0.07, 0, -0.12];
      const wrist = [s * (0.07 + (wx - 0.07) * c1), (wx - 0.07) * s1, lerp(0.19, 0.06)];
      const back = [s * (0.07 + (bx - 0.07) * c1), (bx - 0.07) * s1, lerp(-0.13, -0.2)];
      const tip = [wrist[0] + s * (tx - wx) * c2, wrist[1] + (tx - wx) * s2, lerp(-0.2, -0.66)];
      tri(shoulder, wrist, root); tri(wrist, back, root); tri(wrist, tip, back);
    }
    geo.attributes.position.needsUpdate = true;
  }

  const right = new THREE.Vector3(), up = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), rr = new THREE.Vector3(), ur = new THREE.Vector3(), tmp = new THREE.Vector3();

  // input: x right(+)/left(-), y climb(+)/dive(-), stoop held
  f.update = (dt, input) => {
    const stoop = input.stoop ? 1 : 0;
    f.stoop += (stoop - f.stoop) * Math.min(1, dt * 5);
    let x = input.x, y = input.y;

    // the marsh has edges and a floor: the falcon is turned back before it leaves
    const rh = Math.hypot(f.pos.x, f.pos.z);
    if (rh > 560) {
      const want = Math.atan2(f.pos.x, f.pos.z);                 // yaw that points at the centre
      let d = want - f.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
      x += -Math.sign(d) * Math.min(1.3, (rh - 560) / 90) * Math.min(1, Math.abs(d) * 2);
    }
    f.roll += (THREE.MathUtils.clamp(x, -1, 1) * 1.2 - f.roll) * Math.min(1, dt * 4.2);
    f.yaw += -(G * Math.tan(f.roll) / Math.max(f.speed, 18)) * 1.4 * dt;

    const wantPitch = stoop && Math.abs(y) < 0.1 ? -0.95 : null;
    if (wantPitch !== null) f.pitch += (wantPitch - f.pitch) * Math.min(1, dt * 1.6);
    else if (Math.abs(y) > 0.02) f.pitch += y * (1.15 + f.stoop * 0.5) * dt;
    else f.pitch += (0.03 - f.pitch) * Math.min(1, dt * 0.7);
    if (f.pos.y < 26) f.pitch += (0.45 - f.pitch) * Math.min(1, dt * (26 - f.pos.y) * 0.35);
    if (f.pos.y > 540) f.pitch += (-0.3 - f.pitch) * Math.min(1, dt * 1.5);
    f.pitch = THREE.MathUtils.clamp(f.pitch, -1.35, 1.0);

    const drag = f.stoop > 0.5 ? (f.speed - CRUISE) * 0.03 : (f.speed - CRUISE) * (f.speed > CRUISE ? 0.42 : 0.9);
    f.speed += (-G * Math.sin(f.pitch) * (1.3 + f.stoop * 1.6) - drag) * dt;
    f.speed = THREE.MathUtils.clamp(f.speed, 15, TOP);

    const cp = Math.cos(f.pitch);
    f.fwd.set(-Math.sin(f.yaw) * cp, Math.sin(f.pitch), -Math.cos(f.yaw) * cp);
    f.vel.copy(f.fwd).multiplyScalar(f.speed);
    f.pos.addScaledVector(f.vel, dt);
    f.pos.y = Math.max(f.pos.y, 4);

    f.flapAmt += ((f.pitch > 0.12 || f.speed < CRUISE - 1 ? 1 : 0.35 + 0.65 * (Math.sin(f.phase * 0.07) > 0.2)) - f.flapAmt) * Math.min(1, dt * 3);
    f.phase += dt * 21;
    pose();

    right.crossVectors(f.fwd, UP).normalize(); up.crossVectors(right, f.fwd);
    rr.copy(right).multiplyScalar(Math.cos(f.roll)).addScaledVector(up, -Math.sin(f.roll));
    ur.crossVectors(rr, f.fwd);
    tmp.copy(rr).negate();
    mesh.matrix.makeBasis(tmp, ur, f.fwd).scale(tmp.set(S, S, S)).setPosition(f.pos);
    mesh.matrixWorldNeedsUpdate = true;
  };

  const want = new THREE.Vector3(), look = new THREE.Vector3(), camFwd = new THREE.Vector3();
  f.snapCamera = (camera) => { f.chase(camera, 1, true); };
  f.chase = (camera, dt, snap = false) => {
    const cp = Math.cos(f.pitch * 0.72);
    camFwd.set(-Math.sin(f.yaw) * cp, Math.sin(f.pitch * 0.72), -Math.cos(f.yaw) * cp);
    const back = 4.8 + (f.speed - CRUISE) * 0.05;
    want.copy(f.pos).addScaledVector(camFwd, -back); want.y += 1.35 + f.pitch * -1.0;
    want.y = Math.max(want.y, 1.5);
    if (snap) camera.position.copy(want); else camera.position.lerp(want, 1 - Math.exp(-dt * 7));
    look.copy(f.pos).addScaledVector(f.fwd, 14); look.y += 0.8;
    camera.up.set(0, 1, 0); camera.lookAt(look);
    camera.rotateZ(-f.roll * 0.32);
    const fov = 58 + Math.max(0, f.speed - CRUISE) * 0.3;
    if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 3); camera.updateProjectionMatrix(); }
  };

  f.setVisible = (v) => { mesh.visible = v; };
  pose();
  return f;
}
