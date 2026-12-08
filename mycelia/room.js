// Mycelia: the gallery at night. Dark plaster, six plinths, six spotlights with shadows, the beams they cut
// through the air and the dust that drifts in them.
import * as THREE from 'three/webgpu';
import {
  Fn, uniform, uniformArray, float, vec2, vec3, vec4, positionGeometry, positionWorld, positionLocal, normalWorld, cameraPosition, attribute, uv,
  normalize, dot, mix, max, min, exp, sin, cos, pow, abs, smoothstep, clamp, length, mx_noise_float, time, varyingProperty, fract, floor, sqrt, lights, int, cross,
} from 'three/tsl';

export const ROOM = { w: 15, d: 11, h: 4.6 };
export const PLINTH = { w: 0.78, h: 1.02 };
export const SCALE = 0.86;                          // sculptures are modelled in a one-metre box
export const SPOTS = [];

export function plinthPositions() {
  const out = [];
  for (let k = 0; k < 6; k++) {
    const a = (k + 0.5) / 6 * Math.PI * 2 + Math.PI / 2;
    out.push(new THREE.Vector3(Math.cos(a) * 4.05, 0, Math.sin(a) * 2.55));
  }
  return out;
}

export function createRoom(scene) {
  const P = plinthPositions();
  const glow = Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, 0, 0));       // colour of each sculpture's growth, for the floor
  const glowU = uniformArray(glow);
  const plinthU = uniformArray(P.map(p => new THREE.Vector3(p.x, PLINTH.h, p.z)));

  // ---- lights
  const hemi = new THREE.HemisphereLight(0x8fa0c0, 0x1a1410, 0.05);
  scene.add(hemi);
  const spots = P.map((p, k) => {
    const s = new THREE.SpotLight(0xffe2bd, 85, 10, 0.25, 0.75, 2);
    const inward = new THREE.Vector3(-p.x, 0, -p.z).normalize();
    s.position.set(p.x + inward.x * 1.75 + inward.z * 1.15, ROOM.h - 0.25, p.z + inward.z * 1.75 - inward.x * 1.15);
    s.target.position.set(p.x, PLINTH.h + 0.33, p.z);
    s.castShadow = true;
    s.shadow.mapSize.set(1024, 1024);
    s.shadow.camera.near = 1.2; s.shadow.camera.far = 7;
    s.shadow.bias = -0.0012; s.shadow.normalBias = 0.012; s.shadow.radius = 5;
    s.shadow.camera.layers.set(1);
    s.shadow.autoUpdate = false; s.shadow.needsUpdate = true;
    scene.add(s, s.target);
    return s;
  });
  SPOTS.push(...spots);
  const lamp = new THREE.PointLight(0xbfe6ff, 0, 2.2, 2);
  scene.add(lamp);
  const fill = new THREE.HemisphereLight(0x7f8fb0, 0x6a5746, 0.42);          // what the room gives back to the sculptures
  scene.add(fill);
  const allLights = lights([...spots, lamp, hemi]);

  // ---- floor: dark polished concrete, with the glow of each growth pooling at the foot of its plinth
  const pools = Fn(() => {
    const c = vec3(0).toVar();
    for (let k = 0; k < 6; k++) {
      const d = positionWorld.sub(plinthU.element(k));
      c.addAssign(glowU.element(k).xyz.mul(glowU.element(k).w).div(dot(d, d).mul(1.6).add(0.5)));
    }
    return c;
  });
  const floorMat = new THREE.MeshStandardNodeMaterial({ metalness: 0 });
  floorMat.lightsNode = allLights;
  {
    const q = positionWorld.xz;
    const n = mx_noise_float(vec3(q.mul(0.7), 1.3)).mul(0.5).add(mx_noise_float(vec3(q.mul(3.1), 4.1)).mul(0.3)).add(mx_noise_float(vec3(q.mul(19), 7.7)).mul(0.2));
    const slab = smoothstep(0.0, 0.012, abs(fract(q.x.div(2.5)).sub(0.5))).mul(smoothstep(0.0, 0.012, abs(fract(q.y.div(2.5)).sub(0.5))));
    floorMat.colorNode = vec4(vec3(0.085, 0.08, 0.075).mul(n.mul(0.35).add(1)).mul(slab.mul(0.4).add(0.6)), 1);
    floorMat.roughnessNode = clamp(n.mul(0.16).add(0.36), 0.2, 0.7);
    floorMat.emissiveNode = pools().mul(0.05).mul(n.mul(0.2).add(0.9));
  }
  const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.w, ROOM.d).rotateX(-Math.PI / 2), floorMat);
  floorMesh.receiveShadow = true;
  scene.add(floorMesh);

  // ---- walls and ceiling: one box seen from inside
  const wallMat = new THREE.MeshStandardNodeMaterial({ metalness: 0, side: THREE.BackSide });
  wallMat.lightsNode = allLights;
  {
    const p = positionWorld;
    const n = mx_noise_float(p.mul(0.9)).mul(0.6).add(mx_noise_float(p.mul(5.3)).mul(0.25)).add(mx_noise_float(p.mul(37)).mul(0.15));
    const base = mix(vec3(0.105, 0.088, 0.078), vec3(0.07, 0.066, 0.068), smoothstep(0.0, 4.4, p.y));
    wallMat.colorNode = vec4(base.mul(n.mul(0.22).add(1)), 1);
    wallMat.roughnessNode = float(0.93);
    // a dado line of light spilled from the floor, and the growths' glow reaching the walls
    wallMat.emissiveNode = base.mul(exp(p.y.mul(-1.1)).mul(0.022).add(0.004)).add(pools().mul(0.012));
  }
  const walls = new THREE.Mesh(new THREE.BoxGeometry(ROOM.w, ROOM.h, ROOM.d).translate(0, ROOM.h / 2, 0), wallMat);
  walls.receiveShadow = true;
  scene.add(walls);

  // ---- plinths
  const plinthMat = new THREE.MeshStandardNodeMaterial({ metalness: 0 });
  plinthMat.lightsNode = allLights;
  {
    const p = positionWorld;
    const n = mx_noise_float(p.mul(6)).mul(0.5).add(mx_noise_float(p.mul(41)).mul(0.5));
    plinthMat.colorNode = vec4(vec3(0.5, 0.48, 0.45).mul(n.mul(0.08).add(1)), 1);
    plinthMat.roughnessNode = float(0.82);
    plinthMat.emissiveNode = pools().mul(0.008);
  }
  const plinthGeo = new THREE.BoxGeometry(PLINTH.w, PLINTH.h, PLINTH.w).translate(0, PLINTH.h / 2, 0);
  const plinths = P.map((p) => {
    const m = new THREE.Mesh(plinthGeo, plinthMat);
    m.position.copy(p); m.rotation.y = Math.atan2(-p.x, -p.z);
    m.castShadow = m.receiveShadow = true; m.layers.enable(1);
    scene.add(m);
    return m;
  });

  // ---- the beams: a cone of lit air under each lamp
  const beamU = { dim: uniform(1), cam: uniform(new THREE.Vector3()) };
  const beamMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
  {
    const V = normalize(cameraPosition.sub(positionWorld));
    const edge = pow(abs(dot(V, normalWorld)), 2.2);
    const t = uv().y;                                 // 1 at the lamp, 0 at the floor
    const fall = pow(t, 1.6).mul(0.9).add(0.1).mul(smoothstep(0, 0.2, t)).mul(smoothstep(1.0, 0.93, t));
    const streak = mx_noise_float(vec3(positionLocal.xz.mul(9), time.mul(0.03))).mul(0.25).add(0.85);
    beamMat.colorNode = vec4(vec3(1.0, 0.86, 0.68).mul(edge.mul(fall).mul(streak).mul(0.03).mul(beamU.dim)), 1);
  }
  const beams = spots.map((s) => {
    const dir = s.target.position.clone().sub(s.position).normalize();
    const len = (s.position.y - 0.0) / -dir.y, rad = Math.tan(s.angle) * len;
    const g = new THREE.ConeGeometry(rad, len, 40, 1, true).translate(0, -len / 2, 0);
    const m = new THREE.Mesh(g, beamMat);
    m.position.copy(s.position);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir);
    m.renderOrder = 20;
    scene.add(m);
    return { apex: s.position.clone(), dir, len, tan: Math.tan(s.angle) };
  });

  // ---- dust: motes that only show where a beam catches them
  const DUST = 9000, seeds = new Float32Array(DUST * 4);
  for (let k = 0; k < DUST * 4; k++) seeds[k] = Math.random();
  const dgeo = new THREE.PlaneGeometry(1, 1);
  dgeo.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4));
  const apexU = uniformArray(beams.map(b => b.apex)), dirU = uniformArray(beams.map(b => b.dir)), lenU = uniformArray(beams.map(b => new THREE.Vector2(b.len, b.tan)));
  const dustU = { right: uniform(new THREE.Vector3(1, 0, 0)), up: uniform(new THREE.Vector3(0, 1, 0)), size: uniform(0.0032) };
  const dmat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const vDust = varyingProperty('float', 'vDust');
  dmat.positionNode = Fn(() => {
    const s = attribute('seed', 'vec4');
    const b = int(floor(s.x.mul(6)).min(5));
    const apex = apexU.element(b), dir = dirU.element(b), ll = lenU.element(b);
    // a slow fall and a slower swirl
    const t = fract(s.y.add(time.mul(0.004).mul(s.w.mul(0.6).add(0.7)))).mul(0.82).add(0.16);
    const ang = s.z.mul(6.2831853).add(time.mul(0.03).mul(s.w.sub(0.5)));
    const rr = sqrt(fract(s.x.mul(6))).mul(t).mul(ll.x).mul(ll.y).mul(1.02);
    const X = normalize(cross(dir, vec3(0.3, 0.1, 0.9))), Z = cross(dir, X);
    const c = apex.add(dir.mul(t.mul(ll.x))).add(X.mul(cos(ang).mul(rr))).add(Z.mul(sin(ang).mul(rr)))
      .add(vec3(sin(time.mul(0.21).add(s.w.mul(40))), sin(time.mul(0.17).add(s.z.mul(31))), cos(time.mul(0.19).add(s.y.mul(23)))).mul(0.03));
    const core = float(1).sub(sqrt(fract(s.x.mul(6))));
    const tw = pow(sin(time.mul(s.w.mul(1.1).add(0.4)).add(s.z.mul(50))).mul(0.5).add(0.5), 3);
    vDust.assign(core.mul(0.7).add(0.3).mul(tw.mul(0.8).add(0.2)).mul(smoothstep(0.16, 0.3, t)).mul(pow(t, -1.2).min(3)).mul(beamU.dim));
    const sz = dustU.size.mul(s.w.mul(0.9).add(0.4));
    return c.add(dustU.right.mul(positionGeometry.x.mul(sz))).add(dustU.up.mul(positionGeometry.y.mul(sz)));
  })();
  {
    const d = length(uv().sub(0.5)).mul(2);
    dmat.colorNode = vec4(vec3(1.0, 0.88, 0.72).mul(smoothstep(1, 0.1, d).mul(vDust).mul(0.2)), 1);
  }
  const dust = new THREE.Mesh(dgeo, dmat);
  dust.count = DUST; dust.frustumCulled = false; dust.renderOrder = 21;
  scene.add(dust);

  return { P, spots, lamp, hemi, fill, glow, plinths, floor: floorMesh, walls, beamU, dustU, allLights };
}
