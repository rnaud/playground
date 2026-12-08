// Festival: a look at what the crowd is steering by. A sheet just above the ground, coloured by the
// density grid (people per square metre) with a small arrow in every 2 m cell: either the crowd's mean
// velocity there, or the downhill direction of one destination's potential field.

import * as THREE from 'three/webgpu';
import { Fn, Discard, positionWorld, uniform, vec2, vec3, vec4, float, int, ivec2, select, mix, clamp, max, min, abs, floor, fract, dot, normalize, length, smoothstep } from 'three/tsl';
import { HALF, G, CELL } from './town.js';
const fall = (hi, lo, x) => smoothstep(lo, hi, x).oneMinus();          // 1 below lo, 0 above hi (smoothstep with its edges the wrong way round is undefined)

export function createFieldView(sim, scene) {
  const mode = uniform(0);          // 0 off, 1 density + velocity, 2.. density + flow to destination (mode - 2)
  const geo = new THREE.PlaneGeometry(HALF * 2, HALF * 2, 1, 1); geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });
  const G2 = G * G;
  const idx = (c) => { const k = clamp(c, ivec2(0), ivec2(G - 1)); return k.y.mul(G).add(k.x); };
  const out = Fn(() => {
    const p = positionWorld.xz, q = p.add(HALF).div(CELL), c = ivec2(floor(q)).toConst(), f = fract(q).sub(0.5).toConst();
    const D = sim.dens.element(idx(c)).toConst();
    const fo = int(max(mode.sub(2), 0)).mul(G2);
    const ph = (dx, dz) => sim.phiA.element(fo.add(idx(c.add(ivec2(dx, dz)))));
    const here = ph(0, 0).toConst();
    const wall = here.greaterThan(9000);
    const cap = (v) => min(v, here.add(3));
    const grad = vec2(cap(ph(1, 0)).sub(cap(ph(-1, 0))), cap(ph(0, 1)).sub(cap(ph(0, -1))));
    const flow = select(mode.greaterThan(1.5), normalize(grad.add(vec2(1e-5, 0))).negate().mul(select(length(grad).greaterThan(0.01), float(1), float(0))), D.yz.div(1.4));
    const len = clamp(length(flow), 0, 1).toConst(), dir = flow.div(max(length(flow), 1e-4)).toConst();
    // an arrow: shaft along dir, with a head
    const a = dot(f, dir), b = dot(f, vec2(dir.y.negate(), dir.x));
    const shaft = max(abs(b).sub(0.035), abs(a).sub(len.mul(0.38)));
    const head = max(abs(b).sub(float(0.38).mul(len).sub(a).mul(0.9)), len.mul(0.12).sub(a));
    const arrow = fall(0.03, 0.0, min(shaft, head)).mul(smoothstep(0.02, 0.1, len));
    // density ramp: indigo, teal, gold, vermilion, white at about five people per square metre
    const t = clamp(D.x.div(5), 0, 1);
    const ramp = mix(mix(vec3(0.05, 0.04, 0.3), vec3(0.0, 0.6, 0.6), smoothstep(0, 0.2, t)), mix(vec3(1.0, 0.75, 0.1), mix(vec3(1.0, 0.2, 0.05), vec3(1, 1, 1), smoothstep(0.7, 1, t)), smoothstep(0.4, 0.7, t)), smoothstep(0.15, 0.45, t));
    const pot = fract(here.div(10)).lessThan(0.06).and(mode.greaterThan(1.5));
    const col = mix(ramp.mul(1.2), vec3(1), arrow.mul(0.9)).add(select(pot, vec3(0.4), vec3(0)));
    Discard(mode.lessThan(0.5).or(wall));
    return vec4(col, mix(0.72, 0.95, arrow));
  })();
  mat.colorNode = out.rgb; mat.opacityNode = out.a;
  const mesh = new THREE.Mesh(geo, mat); mesh.position.y = 0.2; mesh.renderOrder = 4; mesh.visible = false; mesh.frustumCulled = false; scene.add(mesh);
  return { mode, mesh, set(m) { mode.value = m; mesh.visible = m > 0; } };
}
