// Murmuration: drawing the flock. One instanced pair of wing triangles per bird, placed in the vertex
// shader straight from the simulation's storage buffers. Birds are dark, soft and never write depth, so
// where the flock is deep along the line of sight it piles up into the black bands.

import * as THREE from 'three/webgpu';
import { Fn, instanceIndex, uniform, vec3, sin, cos, max, mix, exp, normalize, length, cross, positionGeometry, cameraPosition, varyingProperty, smoothstep, abs } from 'three/tsl';

export function createBirds(sim, sky) {
  // wings only: nose, tip, tail. x is span, z is forward; the tips (|x| = 1) flap.
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
    0, 0, 0.62, -1, 0, -0.16, 0, 0, -0.42,
    0, 0, 0.62, 0, 0, -0.42, 1, 0, -0.16,
  ]), 3));

  const u = {
    size: uniform(0.32),            // half wingspan in metres, when close
    px: uniform(0.001),             // world metres per pixel at one metre of distance
    minPx: uniform(1.5),            // never draw a bird smaller than this many pixels (half span)
    alpha: uniform(1), flare: uniform(0.9), conserve: uniform(0.1),
    hazeDist: uniform(30000),
    color: uniform(new THREE.Color('#060608')),
  };

  const build = (mirror) => {
    const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const vAlpha = varyingProperty('float', 'vBirdAlpha'), vHaze = varyingProperty('float', 'vBirdHaze');

    mat.positionNode = Fn(() => {
      const P = sim.pos.element(instanceIndex), V = sim.vel.element(instanceIndex), A = sim.aux.element(instanceIndex);
      const p = P.xyz.toVar(), phase = P.w, ag = V.w, bank = A.x, landed = A.y;
      const f = normalize(V.xyz.add(vec3(1e-4, 0, 1e-4))).toVar();
      const r0 = normalize(cross(f, vec3(0, 1, 0)).add(vec3(1e-5, 0, 0))).toVar();
      const u0 = cross(r0, f).toVar();
      const cb = cos(bank), sb = sin(bank);
      const r = r0.mul(cb).add(u0.mul(sb)).toVar(), up = u0.mul(cb).sub(r0.mul(sb)).toVar();

      const eye = cameraPosition.toVar();
      if (mirror) eye.y.assign(eye.y.negate());                    // distance as the reflected ray travels it
      const dist = length(p.sub(eye)).toVar();
      const size0 = max(u.size, dist.mul(u.px).mul(u.minPx)).toVar();
      const shrink = u.size.div(size0);
      const size = size0.mul(ag.mul(u.flare).mul(shrink.oneMinus()).add(1));      // alarmed birds flash larger, but only as specks

      const g = positionGeometry;
      const tip = abs(g.x);
      const flap = sin(phase).mul(0.62).add(0.12).mul(tip);
      const w = p.add(r.mul(g.x.mul(cos(flap.mul(0.9)))).add(up.mul(flap)).add(f.mul(g.z)).mul(size)).toVar();
      if (mirror) {
        w.y.assign(w.y.negate());
        w.x.addAssign(sin(w.z.mul(0.21).add(sim.u.time.mul(1.7))).mul(dist.mul(0.0016)));   // a little shimmer on the water
      }
      vAlpha.assign(u.alpha.mul(mix(1, shrink.mul(shrink), u.conserve)).mul(landed.oneMinus()).mul(smoothstep(0.4, 2.5, dist)).mul(mirror ? 0.9 : 1).mul(ag.mul(0.8).add(1)).min(1));
      vHaze.assign(exp(dist.div(u.hazeDist).negate()).oneMinus());
      return w;
    })();

    mat.colorNode = mix(u.color, sky.u.haze, vHaze.mul(mirror ? 0.9 : 0.8));
    mat.opacityNode = vAlpha;

    const mesh = new THREE.Mesh(geo, mat);
    mesh.count = mirror ? Math.ceil(sim.N / 3) : sim.N;                  // the reflection gets by with a third of the birds
    mesh.frustumCulled = false;
    mesh.renderOrder = mirror ? 5 : 10;
    return mesh;
  };

  return { mesh: build(false), mirror: build(true), u };
}
