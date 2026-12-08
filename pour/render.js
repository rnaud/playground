// Pour: everything between the particles and the screen.
//
//   light map   the liquid, the glasses and the tools drawn from the window's direction as absorption
//               and thickness; blurred, it is the table's soft coloured shadows and its caustic light
//   scene       room, table, tray, tools, and the far walls of the glasses             -> HDR + depth
//   surface     every particle as a sphere splat stretched along its motion: nearest depth, with
//               foam and milkiness riding along; a narrow-range filter turns the splats into a surface
//   thickness   every particle again, additively: absorption per channel and depth of liquid
//   composite   normals from the smoothed depth; the scene refracted through the liquid, absorbed by
//               Beer-Lambert, milk scattered, the room reflected by Fresnel, foam on top
//   glass       the near walls of the glasses over that, refracting it, depth tested against it
//   lens        depth of field from the combined depth, bloom, tone curve
//
import * as THREE from 'three/webgpu';
import {
  Fn, If, Discard, uniform, float, int, vec2, vec3, vec4, ivec2, texture, textureLoad, screenUV, screenCoordinate, instanceIndex,
  positionGeometry, positionLocal, positionWorld, positionView, normalView, normalWorld, cameraPosition, varyingProperty, max, min, mix, exp, sqrt, pow, abs, dot, cross,
  length, normalize, smoothstep, clamp, floor, fract, sin, cos, select, saturate, reflect, interleavedGradientNoise, acesFilmicToneMapping,
  sRGBTransferOETF, mx_noise_float, viewZToPerspectiveDepth,
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { TABLE, TRAY } from './sim.js';

const KEY = new THREE.Vector3(-0.46, 0.66, -0.6).normalize();      // towards the window
const KEY_COL = [3.0, 2.65, 2.15];

const step0 = (x) => smoothstep(-0.05, 0.05, x);
// ---- the room, as a function of direction: plaster, a tall window behind and to the left, a soft pane to the right
const env = Fn(([d]) => {
  const wall = mix(vec3(0.16, 0.105, 0.07), vec3(0.52, 0.38, 0.26), smoothstep(-0.25, 0.75, d.y));
  const col = mix(vec3(0.035, 0.022, 0.014), wall, smoothstep(-0.3, 0.02, d.y)).toVar();
  // the window in the back wall (plane z = -1)
  const p = d.xy.div(max(d.z.negate(), 1e-3)).toVar();
  const q = abs(p.sub(vec2(-0.78, 1.02))).sub(vec2(0.3, 0.46)).toVar();
  const inside = smoothstep(0.03, -0.03, max(q.x, q.y)).mul(smoothstep(0.0, 0.05, d.z.negate()));
  const bars = smoothstep(0.012, 0.03, abs(p.x.add(0.78))).mul(smoothstep(0.012, 0.03, abs(p.y.sub(1.0)))).mul(smoothstep(0.012, 0.03, abs(p.y.sub(0.58))));
  const sky = mix(vec3(8.5, 7.6, 6.2), vec3(5.6, 6.3, 7.6), smoothstep(0.5, 1.6, p.y));
  const halo = exp(length(max(q, 0)).mul(-3.2)).mul(smoothstep(-0.1, 0.2, d.z.negate()));
  col.addAssign(vec3(0.9, 0.62, 0.36).mul(halo).mul(0.55));
  // sunlight thrown across the back wall, and the room falling away into shadow at the sides
  const sp = vec2(p.x.sub(p.y.mul(0.35)).sub(0.42), p.y.sub(0.16));
  const sun = smoothstep(0.34, 0.1, abs(sp.x)).mul(smoothstep(0.3, 0.12, abs(sp.y))).mul(smoothstep(0.0, 0.3, d.z.negate()));
  const slats = smoothstep(0.02, 0.05, abs(fract(sp.y.mul(7)).sub(0.5))).mul(0.5).add(0.5);
  col.addAssign(vec3(1.5, 0.95, 0.5).mul(sun).mul(slats).mul(0.55));
  col.mulAssign(smoothstep(1.9, 0.3, abs(p.x.add(0.1))).mul(0.75).add(0.25).mul(step0(d.z.negate())).add(step0(d.z)));
  col.assign(mix(col, sky.mul(bars.mul(0.94).add(0.06)), inside));
  // a paler opening to the right (plane x = 1)
  const p2 = d.zy.div(max(d.x, 1e-3)).toVar();
  const q2 = abs(p2.sub(vec2(0.15, 0.62))).sub(vec2(0.55, 0.3));
  const in2 = smoothstep(0.08, -0.08, max(q2.x, q2.y)).mul(smoothstep(0.0, 0.1, d.x));
  col.assign(mix(col, vec3(2.6, 2.2, 1.7), in2.mul(0.9)));
  return col;
});

export function createView(renderer, { sim, vessels, camera, liquids, perCell }) {
  const N = sim.N;
  const R0 = 0.76 * Math.pow(4 / perCell, 1 / 3);               // drawn radius of one particle
  const VOL = 1 / perCell;                                      // cells of liquid one particle stands for
  renderer.setClearColor(0x000000, 0);

  const u = {
    camPos: uniform(new THREE.Vector3()), right: uniform(new THREE.Vector3(1, 0, 0)), up: uniform(new THREE.Vector3(0, 1, 0)), fwd: uniform(new THREE.Vector3(0, 0, -1)),
    camRot: uniform(new THREE.Matrix3()), tan: uniform(new THREE.Vector2(0.3, 0.3)), near: uniform(8), far: uniform(2400),
    size: uniform(new THREE.Vector2(4, 4)), fsize: uniform(new THREE.Vector2(4, 4)), blurDir: uniform(new THREE.Vector2(1, 0)),
    lightVP: uniform(new THREE.Matrix4()), ltexel: uniform(1 / 768), lblur: uniform(new THREE.Vector2(1, 0)),
    blurScale: uniform(1), focus: uniform(200), aperture: uniform(1), time: uniform(0), exposure: uniform(1.0),
    tilt: uniform(new THREE.Matrix3()),
  };
  const O = vec3(sim.O.x, sim.O.y, sim.O.z);

  const mkRT = (type, depth, filter = THREE.LinearFilter) => {
    const rt = new THREE.RenderTarget(4, 4, { type, depthBuffer: depth, samples: 0 });
    rt.texture.minFilter = rt.texture.magFilter = filter; rt.texture.generateMipmaps = false;
    if (depth) { rt.depthTexture = new THREE.DepthTexture(4, 4, THREE.FloatType); rt.depthTexture.minFilter = rt.depthTexture.magFilter = THREE.NearestFilter; }
    return rt;
  };
  const sceneRT = mkRT(THREE.HalfFloatType, true), compRT = mkRT(THREE.HalfFloatType, false), finalRT = mkRT(THREE.HalfFloatType, true), lensRT = mkRT(THREE.HalfFloatType, false);
  const surfRT = mkRT(THREE.FloatType, true, THREE.NearestFilter), blurA = mkRT(THREE.FloatType, false, THREE.NearestFilter), blurB = mkRT(THREE.FloatType, false, THREE.NearestFilter);
  const normRT = mkRT(THREE.HalfFloatType, false), thickRT = mkRT(THREE.HalfFloatType, false);
  const LM = 768;
  const lightRT = mkRT(THREE.HalfFloatType, false), lightB = mkRT(THREE.HalfFloatType, false), lightC = mkRT(THREE.HalfFloatType, false);
  for (const rt of [lightRT, lightB, lightC]) rt.setSize(LM, LM);

  const linZ = (d) => u.near.mul(u.far).div(u.far.sub(d.mul(u.far.sub(u.near))));       // depth buffer value to distance along the view axis
  const sceneZ = (uv) => linZ(textureLoad(sceneRT.depthTexture, ivec2(uv.mul(u.size))).r);

  // ================================================================ scenes
  const scene = new THREE.Scene(), root = new THREE.Group(); scene.add(root);
  const surfScene = new THREE.Scene(), surfRoot = new THREE.Group(); surfScene.add(surfRoot);
  const thickScene = new THREE.Scene(), thickRoot = new THREE.Group(); thickScene.add(thickRoot);
  const glassScene = new THREE.Scene(), glassRoot = new THREE.Group(); glassScene.add(glassRoot);
  const lightScene = new THREE.Scene();
  const lightCam = new THREE.OrthographicCamera(-118, 118, 96, -96, 10, 600);
  lightCam.position.copy(KEY).multiplyScalar(260).add(new THREE.Vector3(0, 8, 0)); lightCam.lookAt(0, 8, 0); lightCam.updateMatrixWorld();
  const lR = new THREE.Vector3(), lU = new THREE.Vector3(), lF = new THREE.Vector3(); lightCam.matrixWorld.extractBasis(lR, lU, lF);

  // ---- shared pieces of shading
  const keyDir = vec3(KEY.x, KEY.y, KEY.z), keyCol = vec3(...KEY_COL);
  const lightAt = (pLocal) => {
    // what the window's light has become by the time it reaches a point of the table: absorbed, and gathered
    const c = u.lightVP.mul(vec4(pLocal, 1));
    const uv = vec2(c.x.mul(0.5).add(0.5), c.y.mul(-0.5).add(0.5)).toVar();
    const s = texture(lightC.texture, uv).toVar();
    const e = u.ltexel.mul(3.5);
    const f = (t) => t.r.add(t.g).add(t.b).mul(0.33).add(t.a.mul(0.05));
    const around = f(texture(lightC.texture, uv.add(vec2(e, 0)))).add(f(texture(lightC.texture, uv.sub(vec2(e, 0))))).add(f(texture(lightC.texture, uv.add(vec2(0, e))))).add(f(texture(lightC.texture, uv.sub(vec2(0, e))))).mul(0.25);
    const sharp = texture(lightRT.texture, uv).toVar();
    const gather = max(around.sub(f(s)), 0).mul(2.2).add(max(f(s).sub(f(sharp)), 0).mul(1.6));
    const inb = smoothstep(0.0, 0.02, min(min(uv.x, uv.y), min(uv.x.oneMinus(), uv.y.oneMinus())));
    const cap = vec3(1.0, 1.9, 4.2);                       // light through deep colour is never quite put out
    return mix(vec3(1), exp(cap.mul(exp(s.rgb.div(cap).negate()).oneMinus()).negate()).mul(gather.add(1)), inb);
  };
  const additive = (m) => { m.transparent = true; m.depthWrite = false; m.blending = THREE.CustomBlending; m.blendEquation = THREE.AddEquation; m.blendSrc = m.blendSrcAlpha = THREE.OneFactor; m.blendDst = m.blendDstAlpha = THREE.OneFactor; return m; };
  const fresnel = (ndv, f0) => float(f0).add(float(1 - f0).mul(pow(ndv.oneMinus().saturate(), 5)));

  // ---- the room behind
  {
    const m = new THREE.NodeMaterial(); m.side = THREE.BackSide; m.depthWrite = false;
    m.fragmentNode = Fn(() => vec4(env(normalize(positionWorld.sub(cameraPosition))), 1))();
    const sky = new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 16), m); sky.frustumCulled = false; scene.add(sky);
  }

  // ---- the table: oiled wood
  {
    const m = new THREE.NodeMaterial();
    m.fragmentNode = Fn(() => {
      const p = positionLocal.toVar();                       // geometry is baked in table space
      const plank = floor(p.z.add(200).div(26));
      const off = fract(sin(plank.mul(91.7)).mul(437.5)).mul(60);
      const x = p.x.add(off.mul(9));
      const g1 = mx_noise_float(vec3(x.mul(0.0045), p.z.mul(0.065), plank.mul(7.3))).add(mx_noise_float(vec3(x.mul(0.011), p.z.mul(0.17), plank.mul(3.1))).mul(0.5));
      const rings = sin(g1.mul(17)).mul(0.5).add(0.5);
      const fine = mx_noise_float(vec3(x.mul(0.03), p.z.mul(1.1), plank)).mul(0.5).add(0.5);
      const seam = smoothstep(0.0, 0.35, abs(fract(p.z.add(200).div(26)).sub(0.5)).oneMinus().sub(0.5).abs());
      const alb = mix(vec3(0.105, 0.046, 0.02), vec3(0.215, 0.1, 0.042), rings.mul(0.8).add(fine.mul(0.2))).mul(off.div(60).mul(0.22).add(0.86)).mul(seam.mul(0.35).add(0.65)).toVar();
      const n = normalize(normalWorld).toVar();
      const v = normalize(cameraPosition.sub(positionWorld)).toVar();
      const L = lightAt(p);
      const ndl = dot(n, keyDir).max(0);
      const diff = alb.mul(keyCol.mul(ndl).mul(L).add(vec3(0.30, 0.24, 0.19).mul(L.mul(0.5).add(0.5))));
      const r = reflect(v.negate(), normalize(n.add(vec3(fine.sub(0.5).mul(0.05), 0, rings.sub(0.5).mul(0.03)))));
      const f = fresnel(dot(n, v).max(0), 0.035);
      return vec4(diff.add(env(r).mul(f).mul(0.75).mul(L.mul(0.6).add(0.4))), 1);
    })();
    const geo = new RoundedBoxGeometry(TABLE.hx * 2, TABLE.thick * 2, TABLE.hz * 2, 4, 1.4); geo.translate(0, -TABLE.thick, 0);
    root.add(new THREE.Mesh(geo, m));
  }

  // ---- glossy solids: enamel, steel, the bottle
  const gloss = (color, metal = 0, rough = 0) => {
    const m = new THREE.NodeMaterial(); const c = uniform(new THREE.Color(color));
    m.fragmentNode = Fn(() => {
      const n = normalize(normalWorld).toVar(), v = normalize(cameraPosition.sub(positionWorld)).toVar();
      const ndv = dot(n, v).max(0);
      const r = reflect(v.negate(), n);
      const diff = c.mul(keyCol.mul(dot(n, keyDir).max(0)).mul(0.8).add(mix(vec3(0.2, 0.15, 0.11), vec3(0.5, 0.42, 0.34), n.y.mul(0.5).add(0.5))));
      const refl = env(r).min(vec3(rough ? 2.5 : 30));
      return vec4(mix(diff.add(refl.mul(fresnel(ndv, 0.04))), refl.mul(c).mul(mix(0.75, 1, fresnel(ndv, 0))), metal), 1);
    })();
    m.userData.color = c; return m;
  };
  const steel = gloss(0xf2e9da, 1), enamel = gloss(0xe9e4d8, 0), enamelRim = gloss(0x1f3257, 0), dark = gloss(0x1c1a18, 0, 1);

  // ---- the tray: enamel, tilted towards its drain
  {
    const g = new THREE.Group(); g.position.set(TRAY.x, TRAY.y, TRAY.z); g.rotation.x = TRAY.tilt; root.add(g);
    const t = 1.6, { hx, hy, hz } = TRAY;
    const box = (w, h, d, x, y, z, m = enamel) => { const b = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, 0.5), m); b.position.set(x, y, z); g.add(b); return b; };
    box(hx * 2 + t, t, hz * 2 + t, 0, -hy, 0);
    box(t, hy * 2 - 0.6, hz * 2 + t, -hx, -0.3, 0); box(t, hy * 2 - 0.6, hz * 2 + t, hx, -0.3, 0);
    box(hx * 2 + t, hy * 2 - 0.6, t, 0, -0.3, -hz); box(hx * 2 + t, hy * 2 - 0.6, t, 0, -0.3, hz);
    box(t + 0.5, 0.7, hz * 2 + t + 0.5, -hx, hy - 0.6, 0, enamelRim); box(t + 0.5, 0.7, hz * 2 + t + 0.5, hx, hy - 0.6, 0, enamelRim);
    box(hx * 2 + t + 0.5, 0.7, t + 0.5, 0, hy - 0.6, -hz, enamelRim); box(hx * 2 + t + 0.5, 0.7, t + 0.5, 0, hy - 0.6, hz, enamelRim);
    const hole = new THREE.Mesh(new THREE.CylinderGeometry(TRAY.holeR, TRAY.holeR, 0.12, 32), dark); hole.position.set(0, -hy + t / 2 + 0.02, TRAY.holeZ); g.add(hole);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(TRAY.holeR + 0.25, 0.3, 8, 40), steel); ring.rotation.x = Math.PI / 2; ring.position.copy(hole.position); g.add(ring);
    for (const [x, z, h] of [[-hx + 2, -hz + 2, 2.2], [hx - 2, -hz + 2, 2.2], [-hx + 2, hz - 2, 0.6], [hx - 2, hz - 2, 0.6]]) {
      const f = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, h + 2, 12), dark); f.position.set(x, -hy - h / 2 - 0.2, z); g.add(f);
    }
  }

  // ---- the glasses
  const glassBack = new THREE.NodeMaterial();
  glassBack.side = THREE.BackSide; additive(glassBack);
  glassBack.fragmentNode = Fn(() => {
    const v = normalize(positionView.negate()).toVar();
    const n0 = normalize(normalView).toVar(), n = n0.mul(select(dot(n0, v).lessThan(0), float(-1), float(1))).toVar();
    const ndv = dot(n, v).max(0);
    const r = u.camRot.mul(reflect(v.negate(), n));
    return vec4(env(r).min(vec3(6)).mul(fresnel(ndv, 0.04)).mul(0.55), 1);
  })();
  const glassFront = new THREE.NodeMaterial();
  glassFront.side = THREE.FrontSide;
  glassFront.fragmentNode = Fn(() => {
    const v = normalize(positionView.negate()).toVar(), n = normalize(normalView).toVar();
    const ndv = dot(n, v).max(0).toVar(), edge = ndv.oneMinus().toVar();
    const z = positionView.z.negate();
    const bend = vec2(n.x, n.y.negate()).mul(edge.mul(edge).mul(5).add(0.5)).div(z.mul(u.tan).mul(2));
    const uv = screenUV.sub(bend).clamp(0.001, 0.999);
    const bg = texture(compRT.texture, uv).rgb;
    const path = float(1).div(max(ndv, 0.1)).sub(0.7);
    const tint = exp(vec3(0.05, 0.016, 0.03).mul(path).negate());
    const f = fresnel(ndv, 0.04);
    const r = u.camRot.mul(reflect(v.negate(), n)).toVar();
    const refl = env(r).min(vec3(5.5));
    const spark = pow(dot(r, keyDir).max(0), 260).mul(14);
    return vec4(bg.mul(tint).mul(f.oneMinus()).add(refl.mul(f)).add(keyCol.mul(spark)), 1);
  })();
  const glassLight = new THREE.NodeMaterial();
  glassLight.side = THREE.DoubleSide; glassLight.depthTest = false; additive(glassLight);
  glassLight.fragmentNode = Fn(() => {
    const ndl = abs(dot(normalize(normalWorld), keyDir));
    return vec4(vec3(0.018, 0.014, 0.016).div(max(ndl, 0.12)), 0);
  })();
  const solidLight = additive(new THREE.NodeMaterial()); solidLight.depthTest = false;
  solidLight.fragmentNode = vec4(1.6, 1.6, 1.6, 0);

  const lineMat = new THREE.NodeMaterial(); lineMat.transparent = true; lineMat.depthWrite = false; lineMat.fragmentNode = vec4(1.6, 1.55, 1.45, 0.55);
  const groups = vessels.map((v) => {
    const back = new THREE.Group(), front = new THREE.Group(), lit = new THREE.Group();
    for (const geo of v.buildMesh()) {
      const b = new THREE.Mesh(geo, glassBack); b.renderOrder = 2; back.add(b);
      front.add(new THREE.Mesh(geo, glassFront)); lit.add(new THREE.Mesh(geo, glassLight));
    }
    if (v.line) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(v.inner(v.line) + 0.25 + 1.72, 0.09, 6, 64), lineMat); ring.rotation.x = Math.PI / 2; ring.position.y = v.line; ring.renderOrder = 5; front.add(ring);
    }
    root.add(back); glassRoot.add(front); lightScene.add(lit);
    return { back, front, lit };
  });
  // the funnel's stand stays where the funnel was put down
  const stand = new THREE.Group(); root.add(stand);
  {
    const f = vessels.find(v => v.id === 'funnel');
    const brass = gloss(0xc9a35c, 0.55);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(10.6, 0.45, 8, 48), brass); ring.rotation.x = Math.PI / 2; ring.position.y = f.rest + 16.4; stand.add(ring);
    for (let i = 0; i < 3; i++) {
      const a = i / 3 * Math.PI * 2 + 0.5, leg = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, f.rest + 17.2, 8), brass);
      leg.position.set(Math.cos(a) * 12.9, (f.rest + 16.4) / 2, Math.sin(a) * 12.9); leg.rotation.z = -Math.cos(a) * 0.1; leg.rotation.x = Math.sin(a) * 0.1; stand.add(leg);
    }
    stand.userData.vessel = f;
  }

  // ---- the bottle that follows the pointer, and the stirring rod
  const bottle = new THREE.Group(); root.add(bottle); bottle.visible = false;
  const bottleMat = gloss(0xffffff, 0); let bottleLiquid = -1;
  {
    const prof = [[0, 0], [1.5, 0], [1.75, 0.6], [1.75, 3.4], [2.6, 5.2], [4.6, 8], [5, 10], [5, 21], [4.4, 22.4], [0, 22.6]].map(p => new THREE.Vector2(p[0], p[1]));
    const body = new THREE.Mesh(new THREE.LatheGeometry(prof, 32), bottleMat); bottle.add(body);
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(1.95, 1.95, 1.1, 20), steel); collar.position.y = 0.9; bottle.add(collar);
    const label = new THREE.Mesh(new THREE.CylinderGeometry(5.06, 5.06, 6.5, 32, 1, true), gloss(0xf3ead6, 0, 1)); label.position.y = 15; bottle.add(label);
  }
  const rod = new THREE.Mesh(new THREE.CapsuleGeometry(1.25, 1, 6, 16), steel); root.add(rod); rod.visible = false;
  const bottleL = new THREE.Group(); lightScene.add(bottleL); bottleL.visible = false;
  bottleL.add(new THREE.Mesh(bottle.children[0].geometry, solidLight));
  const rodL = new THREE.Mesh(rod.geometry, solidLight); lightScene.add(rodL); rodL.visible = false;

  // ================================================================ particles as splats
  const quad = new THREE.PlaneGeometry(1, 1);
  const vUV = varyingProperty('vec2', 'vSplatUV'), vZ = varyingProperty('float', 'vSplatZ'), vData = varyingProperty('vec4', 'vSplatData'), vRad = varyingProperty('float', 'vSplatR');
  const splat = (radius, { stretch = 0, data = null, right = u.right, up = u.up, lit = false, swell = false }) => Fn(() => {
    const P4 = sim.pos.element(instanceIndex).toVar();
    const p = P4.xyz.sub(O).toVar();
    const alive = P4.w.greaterThan(-0.5);
    // a particle with few neighbours is drawn larger: threads and drops hold together instead of turning to dust
    const lonely = pow(clamp(float(4).div(max(sim.vel.element(instanceIndex).w, 0.6)), 1, 4.5), 0.3333);
    const r = select(alive, float(radius).mul(swell ? lonely : 1), float(0)).toVar();
    const a1 = vec3(right).toVar(), a2 = vec3(up).toVar(), s = float(1).toVar();
    if (stretch) {
      const V = sim.vel.element(instanceIndex).xyz.toVar();
      const sv = vec2(dot(V, right), dot(V, up)).toVar(), sp = length(sv).toVar();
      const d2 = select(sp.greaterThan(0.05), sv.div(max(sp, 1e-4)), vec2(1, 0)).toVar();
      a1.assign(right.mul(d2.x).add(up.mul(d2.y))); a2.assign(up.mul(d2.x).sub(right.mul(d2.y)));
      s.assign(min(sp.mul(stretch), 1.2).add(1));
    }
    vUV.assign(positionGeometry.xy.mul(2));
    vRad.assign(r);
    if (!lit) vZ.assign(dot(p.sub(u.camPos), u.fwd));
    if (data) vData.assign(data(P4));
    return p.add(a1.mul(positionGeometry.x.mul(2).mul(r).mul(s))).add(a2.mul(positionGeometry.y.mul(2).mul(r)));
  })();
  const mkSplats = (mat, parent) => { const m = new THREE.Mesh(quad, mat); m.count = N; m.frustumCulled = false; parent.add(m); return m; };

  // nearest surface, with what rides on it: foam, milkiness, how much it is honey
  const surfMat = new THREE.NodeMaterial(); surfMat.blending = THREE.NoBlending;
  surfMat.positionNode = splat(R0, { stretch: 0.16, swell: true, data: (P4) => vec4(sim.c0.element(instanceIndex).w, sim.dye.element(instanceIndex).w, select(abs(P4.w.sub(2)).lessThan(0.5), float(1), float(0)), 0) });
  const surfZ = Fn(() => {
    const r2 = dot(vUV, vUV);
    Discard(r2.greaterThan(1));
    return vZ.sub(sqrt(r2.oneMinus()).mul(vRad));
  });
  surfMat.fragmentNode = Fn(() => {
    const z = surfZ().toVar();
    Discard(z.greaterThan(sceneZ(screenUV)));
    return vec4(z, vData.xyz);
  })();
  surfMat.depthNode = Fn(() => viewZToPerspectiveDepth(surfZ().negate(), u.near, u.far))();
  mkSplats(surfMat, surfRoot);

  // absorption and thickness, summed along the view
  const soft = Fn(() => { const r2 = dot(vUV, vUV); Discard(r2.greaterThan(1)); const k = r2.oneMinus(); return k.mul(k); });
  const TR = R0 * 1.9, amp = VOL * 3 / (Math.PI * TR * TR);
  const thickMat = additive(new THREE.NodeMaterial()); thickMat.depthTest = false;
  thickMat.positionNode = splat(TR, { data: () => sim.dye.element(instanceIndex) });
  thickMat.fragmentNode = Fn(() => {
    const w = soft().mul(amp).toVar();
    Discard(vZ.sub(vRad.mul(0.4)).greaterThan(sceneZ(screenUV)));
    return vec4(vData.xyz.mul(w), w);
  })();
  mkSplats(thickMat, thickRoot);

  // the same, seen from the window: what the liquid does to the light
  const LN = Math.min(N, 262144), LR = R0 * 2.4, lamp = VOL * 3 / (Math.PI * LR * LR) * N / LN;
  const lightMat = additive(new THREE.NodeMaterial()); lightMat.depthTest = false;
  lightMat.positionNode = splat(LR, { data: (P4) => { const D = sim.dye.element(instanceIndex); return vec4(D.xyz.add(D.w.mul(0.16)).add(0.012), 1); }, right: vec3(lR.x, lR.y, lR.z), up: vec3(lU.x, lU.y, lU.z), lit: true });
  lightMat.fragmentNode = Fn(() => { const w = soft().mul(lamp).toVar(); return vec4(vData.xyz.mul(w), w); })();
  const lightSplats = mkSplats(lightMat, lightScene);
  lightSplats.count = LN;

  // ================================================================ screen passes
  const quadOf = (fn, opts = {}) => { const m = new THREE.NodeMaterial(); m.depthTest = false; m.depthWrite = false; m.blending = THREE.NoBlending; Object.assign(m, opts); m.fragmentNode = fn(); return new THREE.QuadMesh(m); };

  // light map blur
  const lblur = (src) => quadOf(Fn(() => {
    const w = [0.2, 0.17, 0.12, 0.07, 0.04];
    const acc = texture(src.texture, screenUV).mul(w[0]).toVar();
    for (let i = 1; i < 5; i++) { const o = u.lblur.mul(u.ltexel.mul(i * 1.7)); acc.addAssign(texture(src.texture, screenUV.add(o)).add(texture(src.texture, screenUV.sub(o))).mul(w[i])); }
    return acc;
  }));
  const lblurA = lblur(lightRT), lblurB = lblur(lightB);

  // narrow-range filter: smooth along the surface, never across a gap in depth
  const TAPS = 11;
  const nrf = (src) => quadOf(Fn(() => {
    const ic = ivec2(screenCoordinate).toVar();
    const c = textureLoad(src.texture, ic).toVar();
    Discard(c.r.lessThanEqual(0));
    const zc = c.r;
    const px = float(2.3 * R0 / 0.76).mul(u.blurScale).mul(u.fsize.y).div(u.tan.y.mul(2)).div(zc).div(TAPS).max(1).toVar();
    const delta = float(R0 * 3.2), mu = float(R0 * 0.6);
    const sz = zc.toVar(), sd = c.gba.toVar(), sw = float(1).toVar();
    const lim = ivec2(u.fsize).sub(1);
    for (let i = 1; i <= TAPS; i++) {
      const w = Math.exp(-((i / TAPS) ** 2) * 2.4);
      for (const sgn of [-1, 1]) {
        const o = ivec2(u.blurDir.mul(px.mul(i * sgn)).round());
        const s = textureLoad(src.texture, clamp(ic.add(o), ivec2(0, 0), lim)).toVar();
        const far = s.r.lessThanEqual(0).or(s.r.greaterThan(zc.add(delta)));
        const near = s.r.greaterThan(0).and(s.r.lessThan(zc.sub(delta)));
        const ww = select(near, float(0), float(w));
        sz.addAssign(select(far, zc.add(mu), s.r).mul(ww)); sd.addAssign(select(far, c.gba, s.gba).mul(ww)); sw.addAssign(ww);
      }
    }
    return vec4(sz.div(sw), sd.div(sw));
  }));
  const nrfFromSurf = nrf(surfRT), nrfFromA = nrf(blurA), nrfFromB = nrf(blurB);

  // normals from the smoothed depth, premultiplied by coverage so they can be sampled smoothly
  const viewPos = (uv, z) => vec3(uv.x.mul(2).sub(1).mul(u.tan.x).mul(z), uv.y.mul(-2).add(1).mul(u.tan.y).mul(z), z.negate());
  const normQuad = quadOf(Fn(() => {
    const ic = ivec2(screenCoordinate).toVar(), lim = ivec2(u.fsize).sub(1);
    const Z = (dx, dy) => textureLoad(blurB.texture, clamp(ic.add(ivec2(dx, dy)), ivec2(0, 0), lim)).r;
    const zc = Z(0, 0).toVar();
    Discard(zc.lessThanEqual(0));
    const texel = vec2(1).div(u.fsize), uv = vec2(ic).add(0.5).mul(texel).toVar();
    const pc = viewPos(uv, zc).toVar();
    const zr = Z(1, 0).toVar(), zl = Z(-1, 0).toVar(), zu = Z(0, -1).toVar(), zd = Z(0, 1).toVar();
    const bad = (z) => select(z.lessThanEqual(0), float(1e6), abs(z.sub(zc)));
    const dx = select(bad(zr).lessThan(bad(zl)), viewPos(uv.add(vec2(texel.x, 0)), zr).sub(pc), pc.sub(viewPos(uv.sub(vec2(texel.x, 0)), zl))).toVar();
    const dy = select(bad(zu).lessThan(bad(zd)), viewPos(uv.sub(vec2(0, texel.y)), zu).sub(pc), pc.sub(viewPos(uv.add(vec2(0, texel.y)), zd))).toVar();
    const lone = min(bad(zr), bad(zl)).greaterThan(1e5).or(min(bad(zu), bad(zd)).greaterThan(1e5));
    const n = select(lone, vec3(0, 0, 1), normalize(cross(dx, dy))).toVar();
    return vec4(n.x, n.y, zc, 1);
  }));

  // the liquid over the scene
  const compQuad = quadOf(Fn(() => {
    const uv = screenUV.toVar();
    const base = texture(sceneRT.texture, uv).rgb.toVar();
    const zs = sceneZ(uv).toVar();
    const out = vec4(base, zs).toVar();
    const N4 = texture(normRT.texture, uv).toVar();
    If(N4.a.greaterThan(0.03), () => {
      const zf = N4.z.div(N4.a).toVar();
      const nxy = N4.xy.div(N4.a).toVar();
      const n = normalize(vec3(nxy, sqrt(max(float(1).sub(dot(nxy, nxy)), 0.02)))).toVar();
      If(zf.lessThan(zs.add(0.5)), () => {
        const T = texture(thickRT.texture, uv).toVar();
        const D = textureLoad(blurB.texture, ivec2(uv.mul(u.fsize))).toVar();
        const thick = T.a.toVar();
        const pv = viewPos(uv, zf).toVar(), v = normalize(pv.negate()).toVar();
        const ndv = dot(n, v).max(0).toVar();
        // refraction: look through the surface at a shifted point of the scene, unless that point is in front
        const shift = vec2(n.x, n.y.negate()).mul(min(thick, 9).mul(0.42)).div(zf.mul(u.tan).mul(2));
        const ruv = uv.add(shift).clamp(0.001, 0.999).toVar();
        const behind = sceneZ(ruv).greaterThan(zf.sub(0.5));
        const seen = select(behind, texture(sceneRT.texture, ruv).rgb, base).toVar();
        const T2 = select(behind, texture(thickRT.texture, ruv), T).toVar();
        // honey never goes black: however deep, some amber comes through
        const honey = D.a.saturate().toVar();
        const cap = vec3(1.0, 2.5, 7.0);
        const tau = mix(T2.rgb, cap.mul(exp(T2.rgb.div(cap).negate()).oneMinus()), honey);
        const through = seen.mul(exp(tau.negate()));
        // light of the room on a turbid liquid
        const nw = u.camRot.mul(n).toVar();
        const wrap = dot(nw, keyDir).mul(0.6).add(0.4).max(0);
        const lit = keyCol.mul(wrap).mul(0.62).add(mix(vec3(0.2, 0.15, 0.11), vec3(0.5, 0.4, 0.3), nw.y.mul(0.5).add(0.5)));
        const milk = D.b.max(0), milkA = exp(milk.mul(thick).mul(-1.6)).oneMinus();
        const body = exp(T.rgb.mul(-0.55).div(max(thick, 0.3)).mul(min(thick, 3)));        // what else is dissolved in the milk tints it
        const col = mix(through, vec3(0.93, 0.89, 0.8).mul(body).mul(lit), milkA).toVar();
        // honey holds light: a glow where it is thick and the window is behind it
        const glow = exp(T.rgb.mul(-0.22)).mul(exp(thick.mul(-0.05)).oneMinus()).mul(vec3(1.25, 0.62, 0.1)).mul(honey).mul(wrap.mul(0.8).add(0.35));
        col.addAssign(glow.mul(0.85));
        // the room in the surface
        const f = fresnel(ndv, 0.022).min(0.7).mul(smoothstep(0.2, 3.5, thick).mul(0.75).add(0.25));
        const r = u.camRot.mul(reflect(v.negate(), n)).toVar();
        const refl = env(r).min(vec3(7));
        const spark = pow(dot(r, keyDir).max(0), mix(320, 90, honey)).mul(mix(9, 5, honey));
        col.assign(mix(col, refl, f).add(keyCol.mul(spark)));
        // foam and bubbles
        const grain = interleavedGradientNoise(screenCoordinate.add(u.time.mul(13).floor().mul(7))).mul(0.5).add(0.75);
        const foam = smoothstep(0.08, 0.6, D.g.mul(grain)).mul(honey.oneMinus());
        col.assign(mix(col, vec3(0.92, 0.94, 0.95).mul(lit).mul(1.1), foam.mul(0.8)));
        // very thin liquid is nearly not there
        const cover = smoothstep(0.2, 0.62, N4.a).mul(smoothstep(0.0, 0.35, thick).mul(0.75).add(0.25));
        out.assign(vec4(mix(base, col, cover), select(N4.a.greaterThan(0.5), zf, zs)));
      });
    });
    return out;
  }));

  // composite into the final target, writing the nearer of scene and liquid as depth for the glass and the lens
  const copyQuad = quadOf(Fn(() => vec4(texture(compRT.texture, screenUV).rgb, 1)), { depthTest: true, depthWrite: true, depthFunc: THREE.AlwaysDepth });
  copyQuad.material.depthNode = Fn(() => viewZToPerspectiveDepth(texture(compRT.texture, screenUV).a.negate(), u.near, u.far).clamp(0, 1))();

  // depth of field: a disc of taps as wide as this pixel's blur; a tap only counts if its own blur reaches here
  const TAPN = 16, disc = [];
  for (let i = 0; i < TAPN; i++) { const r = Math.sqrt((i + 0.5) / TAPN), a = i * 2.39996; disc.push([Math.cos(a) * r, Math.sin(a) * r]); }
  const cocOf = (uv) => { const z = linZ(textureLoad(finalRT.depthTexture, ivec2(uv.clamp(0, 0.9999).mul(u.size))).r); return abs(z.sub(u.focus)).div(z).mul(u.aperture).mul(u.size.y).mul(0.011).min(u.size.y.mul(0.012)); };
  const lensQuad = quadOf(Fn(() => {
    const uv = screenUV.toVar();
    const c0 = texture(finalRT.texture, uv).rgb.toVar();
    const coc = cocOf(uv).toVar();
    const acc = c0.toVar(), wsum = float(1).toVar();
    const rot = interleavedGradientNoise(screenCoordinate).mul(6.2832).toVar(), cr = cos(rot).toVar(), sr = sin(rot).toVar();
    If(coc.greaterThan(0.6), () => {
      for (const [dx, dy] of disc) {
        const o = vec2(cr.mul(dx).sub(sr.mul(dy)), sr.mul(dx).add(cr.mul(dy))).mul(coc);
        const tuv = uv.add(o.div(u.size)).toVar();
        const tc = cocOf(tuv);
        const w = smoothstep(-1.0, 1.0, tc.sub(length(o).mul(0.85))).add(0.02);
        acc.addAssign(texture(finalRT.texture, tuv).rgb.min(vec3(24)).mul(w)); wsum.addAssign(w);
      }
    });
    return vec4(acc.div(wsum), 1);
  }));

  const pipeline = new THREE.RenderPipeline(renderer);
  pipeline.outputColorTransform = false;
  const lens = texture(lensRT.texture, screenUV);
  const glow = bloom(lens, 0.16, 0.45, 2.6);
  pipeline.outputNode = Fn(() => {
    const uv = screenUV, c = uv.sub(0.5);
    const dbg = new URLSearchParams(location.search).get('view');          // ?view=surf|blur|norm|thick|light|scene|comp to look at one stage
    if (dbg) {
      const t = { surf: surfRT, blur: blurB, norm: normRT, thick: thickRT, light: lightC, lraw: lightRT, scene: sceneRT, comp: compRT }[dbg];
      const s = dbg === 'surf' || dbg === 'blur' ? textureLoad(t.texture, ivec2(screenUV.mul(u.fsize))) : texture(t.texture, screenUV);
      if (dbg === 'surf' || dbg === 'blur') return vec4(fract(s.r.mul(0.1)), s.g, s.b, 1);
      if (dbg === 'norm') return vec4(s.xy.mul(0.5).add(0.5).mul(s.a), s.a, 1);
      if (dbg === 'thick') return vec4(s.a.mul(0.05), s.r.mul(0.5), s.b.mul(0.5), 1);
      if (dbg === 'light' || dbg === 'lraw') return vec4(s.rgb.mul(2), 1);
      return vec4(sRGBTransferOETF(s.rgb.clamp(0, 1)), 1);
    }
    const hdr = lens.rgb.add(glow.rgb).mul(u.exposure).mul(float(1).sub(dot(c, c).mul(0.62)));
    const ldr = sRGBTransferOETF(acesFilmicToneMapping(hdr, float(1)).rgb.clamp(0, 1));
    const n = interleavedGradientNoise(screenCoordinate.add(u.time.mul(60).mod(64))).sub(0.5).div(255);
    return vec4(ldr.add(n), 1);
  })();

  // ================================================================ per frame
  let W = 4, H = 4, FW = 4, FH = 4, fluidScale = 0.5;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v3 = new THREE.Vector3(), y1 = new THREE.Vector3(0, 1, 0), mInv = new THREE.Matrix4();
  const view = {
    root, scene, u, focus: u.focus, env, off: {},
    targets: { sceneRT, compRT, finalRT, lensRT, surfRT, blurA, blurB, normRT, thickRT, lightRT, lightC },
    setSize(w, h) {
      W = w; H = h;
      fluidScale = w * h > 1.6e6 ? 0.5 : w * h > 0.7e6 ? 0.66 : 1;
      FW = Math.max(4, Math.round(w * fluidScale)); FH = Math.max(4, Math.round(h * fluidScale));
      for (const rt of [sceneRT, compRT, finalRT, lensRT]) rt.setSize(w, h);
      for (const rt of [surfRT, blurA, blurB, normRT]) rt.setSize(FW, FH);
      thickRT.setSize(Math.max(4, FW >> 1), Math.max(4, FH >> 1));
      u.size.value.set(w, h); u.fsize.value.set(FW, FH);
    },
    sync(time) {
      u.time.value = time;
      for (const r of [surfRoot, thickRoot, glassRoot]) { r.quaternion.copy(root.quaternion); r.updateMatrixWorld(true); }
      vessels.forEach((v, i) => { for (const g of [groups[i].back, groups[i].front, groups[i].lit]) { g.position.copy(v.origin); g.quaternion.copy(v.quat); } });
      const f = stand.userData.vessel;
      if (f.base.y <= f.rest + 0.01) { stand.position.set(f.base.x, 0, f.base.z); }
    },
    setSpout(on, p, liquid, pouring) {
      bottle.visible = bottleL.visible = on;
      if (!on) return;
      if (liquid !== bottleLiquid) { bottleLiquid = liquid; bottleMat.userData.color.value.set(liquids[liquid].css).multiplyScalar(0.8); }
      // neck down over the stream, tipped a little further while it pours
      const a = pouring ? 2.5 : 2.05;
      bottle.rotation.set(0, 0, -a); bottle.position.set(p.x, p.y + 1.2, p.z);
      bottleL.position.copy(bottle.position); bottleL.quaternion.copy(bottle.quaternion);
    },
    setRod(on, tip, lean) {
      rod.visible = rodL.visible = on;
      if (!on) return;
      const l = lean.length();
      rod.scale.set(1, 1, 1); rod.geometry.computeBoundingBox();
      rod.position.copy(tip).addScaledVector(lean, 0.5);
      rod.scale.set(1, l / (1 + 2.5), 1);
      rod.quaternion.setFromUnitVectors(y1, v3.copy(lean).normalize());
      rodL.position.copy(rod.position); rodL.scale.copy(rod.scale); rodL.quaternion.copy(rod.quaternion);
    },
    render() {
      const r = renderer;
      // the camera, as the liquid's own space sees it
      camera.updateMatrixWorld();
      mInv.copy(root.matrixWorld).invert();
      u.camPos.value.copy(camera.position).applyMatrix4(mInv);
      m4.copy(mInv).multiply(camera.matrixWorld);
      u.right.value.setFromMatrixColumn(m4, 0).normalize(); u.up.value.setFromMatrixColumn(m4, 1).normalize(); u.fwd.value.setFromMatrixColumn(m4, 2).normalize().negate();
      u.camRot.value.setFromMatrix4(camera.matrixWorld);
      u.tilt.value.setFromMatrix4(root.matrixWorld);
      const ty = Math.tan(camera.fov * Math.PI / 360); u.tan.value.set(ty * camera.aspect, ty);
      u.near.value = camera.near; u.far.value = camera.far;
      u.lightVP.value.multiplyMatrices(lightCam.projectionMatrix, lightCam.matrixWorldInverse);

      const off = view.off;
      if (!off.light) {
        r.setRenderTarget(lightRT); r.render(lightScene, lightCam);
        u.lblur.value.set(1, 0); r.setRenderTarget(lightB); lblurA.render(r);
        u.lblur.value.set(0, 1); r.setRenderTarget(lightC); lblurB.render(r);
      }
      if (!off.scene) { r.setRenderTarget(sceneRT); r.render(scene, camera); }
      if (!off.surf) { r.setRenderTarget(surfRT); r.render(surfScene, camera); }
      if (!off.nrf) {
        // wide first, then twice more at shrinking reach to take out what the wide taps stepped over
        u.blurScale.value = 1; u.blurDir.value.set(1, 0); r.setRenderTarget(blurA); nrfFromSurf.render(r);
        u.blurDir.value.set(0, 1); r.setRenderTarget(blurB); nrfFromA.render(r);
        for (const k of [0.45, 0.18]) {
          u.blurScale.value = k; u.blurDir.value.set(1, 0); r.setRenderTarget(blurA); nrfFromB.render(r);
          u.blurDir.value.set(0, 1); r.setRenderTarget(blurB); nrfFromA.render(r);
        }
        r.setRenderTarget(normRT); normQuad.render(r);
      }
      if (!off.thick) { r.setRenderTarget(thickRT); r.render(thickScene, camera); }
      if (!off.comp) { r.setRenderTarget(compRT); compQuad.render(r); }
      if (!off.glass) {
        r.setRenderTarget(finalRT); copyQuad.render(r);
        r.autoClear = false; r.render(glassScene, camera); r.autoClear = true;
      }
      if (!off.lens) { r.setRenderTarget(lensRT); lensQuad.render(r); }
      r.setRenderTarget(null);
      if (!off.out) pipeline.render();
    },
  };
  return view;
}
