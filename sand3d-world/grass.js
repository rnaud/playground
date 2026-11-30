// Grass underfoot: one patch of blades that follows the walker, each blade wrapping round to the
// far side as it falls behind, so the lawn never ends. Made here, not from the dataset.
import * as THREE from 'three';
import { Fn, abs, attribute, cos, distance, float, fract, length, max, mix, mod, normalize, positionGeometry, sin, smoothstep, step, transformNormalToView, uniform, uv, vec2, vec3 } from 'three/tsl';

const PATCH = 48, TUFTS = 80000, BLADES = 5, BURIED = 100;

export function makeGrass({ pond, house }) {
  // One tuft: a few tapering blades leaning outward.
  const position = [], uvs = [], index = [];
  let seed = 7;
  const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let b = 0; b < BLADES; b++) {
    const a = rand() * Math.PI * 2, lean = 0.05 + rand() * 0.16, w = 0.005 + rand() * 0.005, h = 0.14 + rand() * 0.16, base = position.length / 3;
    const dx = Math.cos(a), dz = Math.sin(a), ox = (rand() - 0.5) * 0.16, oz = (rand() - 0.5) * 0.16;
    for (const [t, half] of [[0, w], [0.55, w * 0.7], [1, 0]]) {
      const out = lean * t * t;
      for (const side of half ? [-1, 1] : [0]) {
        position.push(ox + dx * out - dz * side * half, t * h - BURIED, oz + dz * out + dx * side * half);
        uvs.push(side * 0.5 + 0.5, t);
      }
    }
    index.push(base, base + 1, base + 2, base + 1, base + 3, base + 2, base + 2, base + 3, base + 4);
  }
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  const offsets = new Float32Array(TUFTS * 3);
  for (let i = 0; i < TUFTS; i++) offsets.set([rand() * PATCH, rand() * PATCH, rand()], i * 3);
  geometry.setAttribute('aOffset', new THREE.InstancedBufferAttribute(offsets, 3));
  geometry.instanceCount = TUFTS;

  // The same land as world.js's ground(), worked out on the graphics card for each tuft.
  const eye = uniform(new THREE.Vector3()), seconds = uniform(0), tuft = attribute('aOffset', 'vec3'), water = vec2(pond.x, pond.z);
  const hills = (p) => sin(p.x.mul(0.045).add(1.3)).mul(cos(p.y.mul(0.04))).mul(1.7).add(sin(p.x.mul(0.11).add(p.y.mul(0.07))).mul(0.8)).add(sin(p.x.mul(0.23).sub(p.y.mul(0.19))).mul(0.3));
  const groundAt = (p) => {
    const lift = smoothstep(0, 16, length(max(abs(p).sub(vec2(10, 8)), 0))), dp = distance(p, water);
    return lift.mul(hills(p)).mul(float(1).sub(float(0.85).mul(float(1).sub(smoothstep(pond.r, pond.r + 9, dp))))).sub(float(1.5).mul(float(1).sub(smoothstep(0, pond.r, dp))));
  };
  const grows = (p) => {
    const indoors = step(abs(p.x), house.x1 + 0.45).mul(step(abs(p.y), house.z1 + 0.45));
    const edge = abs(p.x.sub(4.75).sub(sin(p.y.mul(0.12)).mul(2.2)));
    const path = float(1).sub(smoothstep(0.6, 1.5, edge)).mul(step(4, p.y)).mul(step(p.y, 47));
    const wet = float(1).sub(smoothstep(pond.r + 0.3, pond.r + 2.5, distance(p, water)));
    return float(1).sub(indoors).mul(float(1).sub(path)).mul(float(1).sub(wet)).mul(step(abs(p.x), 150)).mul(step(abs(p.y), 150));
  };
  const material = new THREE.MeshStandardNodeMaterial({ color: '#ffffff', roughness: 0.75, side: THREE.DoubleSide });
  material.positionNode = Fn(() => {
    const cell = mod(tuft.xy.sub(eye.xz), PATCH).sub(PATCH / 2).toVar(), spot = cell.add(eye.xz).toVar();
    const r = tuft.z, turn = r.mul(6.2831853), c = cos(turn), s = sin(turn);
    const lawn = smoothstep(4, 22, length(max(abs(spot).sub(vec2(7, 5)), 0)));
    const tall = mix(0.5, 1.3, fract(r.mul(7.13))).mul(mix(0.4, 1.0, lawn)).toVar();
    const keep = grows(spot).mul(float(1).sub(smoothstep(PATCH * 0.34, PATCH * 0.5, length(cell))));
    const blade = positionGeometry.add(vec3(0, BURIED, 0)).toVar();
    const stood = vec3(c.mul(blade.x).add(s.mul(blade.z)), blade.y.mul(tall), c.mul(blade.z).sub(s.mul(blade.x))).mul(keep).toVar();
    const wind = sin(seconds.mul(1.6).add(spot.x.mul(0.33)).add(spot.y.mul(0.26))).mul(0.07).add(sin(seconds.mul(3.1).add(spot.x.mul(1.3)).sub(spot.y.mul(0.8))).mul(0.02));
    const sway = wind.mul(uv().y).mul(uv().y).mul(tall);
    return stood.add(vec3(sway, 0, sway.mul(0.6))).add(vec3(spot.x, groundAt(spot), spot.y));
  })();
  material.normalNode = transformNormalToView(normalize(vec3(positionGeometry.x.mul(2), 1, positionGeometry.z.mul(2))));
  // (darker roots read as black specks from afar)
  const low = mix(vec3(0.04, 0.10, 0.022), vec3(0.055, 0.11, 0.026), tuft.z), high = mix(vec3(0.10, 0.21, 0.04), vec3(0.20, 0.25, 0.07), fract(tuft.z.mul(3.7)));
  material.colorNode = mix(low, high, uv().y);

  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  return {
    mesh,
    // `share` of the tufts to draw: fewer when the walker is indoors and sees the lawn only through windows.
    update(at, time, share = 1) { eye.value.copy(at); seconds.value = time; geometry.instanceCount = Math.round(TUFTS * share); },
    triangles: TUFTS * BLADES * 3,
  };
}
