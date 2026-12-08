// Bulwark: the road the horde sees (V). A sheet just above the ground coloured by how packed they are,
// with an arrow in every 2 m cell pointing down the potential to the gate: the way they will go next,
// including round the barricade to the gap you left. Adapted from festival/debug.js.

import * as THREE from 'three/webgpu';
import { Fn, Discard, positionWorld, uniform, vec2, vec3, vec4, float, ivec2, select, mix, clamp, max, min, abs, floor, fract, dot, normalize, length, smoothstep } from 'three/tsl';
import { HALF, G, CELL } from './levels.js';
const fall = (hi, lo, x) => smoothstep(lo, hi, x).oneMinus();

export function createFlowView(sim, scene) {
  const geo = new THREE.PlaneGeometry(HALF * 2, HALF * 2, 1, 1); geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });
  const idx = (c) => { const k = clamp(c, ivec2(0), ivec2(G - 1)); return k.y.mul(G).add(k.x); };
  const out = Fn(() => {
    const p = positionWorld.xz, q = p.add(HALF).div(CELL), c = ivec2(floor(q)).toConst(), f = fract(q).sub(0.5).toConst();
    const D = sim.dens.element(idx(c)).toConst();
    const ph = (dx, dz) => sim.phiA.element(idx(c.add(ivec2(dx, dz)))).x;
    const here = ph(0, 0).toConst();
    const wall = here.greaterThan(9000);
    const cap = (v) => min(v, here.add(3));
    const grad = vec2(cap(ph(1, 0)).sub(cap(ph(-1, 0))), cap(ph(0, 1)).sub(cap(ph(0, -1))));
    const flow = normalize(grad.add(vec2(1e-5, 0))).negate().mul(select(length(grad).greaterThan(0.01), float(1), float(0)));
    const len = clamp(length(flow), 0, 1).toConst(), dir = flow.div(max(length(flow), 1e-4)).toConst();
    const a = dot(f, dir), b = dot(f, vec2(dir.y.negate(), dir.x));
    const shaft = max(abs(b).sub(0.035), abs(a).sub(len.mul(0.36)));
    const head = max(abs(b).sub(float(0.38).mul(len).sub(a).mul(0.9)), len.mul(0.12).sub(a));
    const arrow = fall(0.03, 0.0, min(shaft, head)).mul(smoothstep(0.02, 0.1, len));
    const t = clamp(D.x.div(4), 0, 1);
    const ramp = mix(mix(vec3(0.04, 0.05, 0.2), vec3(0.0, 0.45, 0.5), smoothstep(0, 0.2, t)), mix(vec3(1.0, 0.7, 0.1), mix(vec3(1.0, 0.2, 0.05), vec3(1, 1, 1), smoothstep(0.7, 1, t)), smoothstep(0.4, 0.7, t)), smoothstep(0.15, 0.45, t));
    const ring = fract(here.div(10)).lessThan(0.05);
    const col = mix(ramp.mul(1.1), vec3(1), arrow.mul(0.85)).add(select(ring, vec3(0.25), vec3(0)));
    Discard(wall);
    return vec4(col, mix(0.55, 0.9, arrow));
  })();
  mat.colorNode = out.rgb; mat.opacityNode = out.a;
  const mesh = new THREE.Mesh(geo, mat); mesh.position.y = 0.25; mesh.renderOrder = 12; mesh.visible = false; mesh.frustumCulled = false; scene.add(mesh);
  const api = { get on() { return mesh.visible; }, toggle() { mesh.visible = !mesh.visible; }, set(v) { mesh.visible = !!v; } };
  return api;
}
