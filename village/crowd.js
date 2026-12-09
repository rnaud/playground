// The crowd: everyone on the island who is in sight but not near, drawn as a handful of instanced meshes in all.
// Each body family (texgen's coastal cast: matron, dockhand, shipwright...) is built once as a real texgen figure, played
// through a few of the village's own generated motions (stands, walks, talks, works, claps) and every frame of every motion
// is written into a vertex-animation texture: one column per vertex, one row per frame (positions, then normals).
// One draw per family then shows every islander of that family, each with their own place, facing, size, frame and
// colours (clothes, hair, skin multiplied in by the vertex's role), so the crowd is the same people as the full figures,
// at the cost of a texture lookup per vertex. The face is texgen's own painted face (FACE_GLSL) with a neutral look.
// A crowd figure fades with an ordered dither that is the exact complement of the full figure's (texgen's `fade`
// uniform), so where one is drawn the other is not and the hand-over has no pop and no double image.
// The toon light is the same two bands as texgen's figures; there are no cast shadows, only a soft blob under each.
import * as THREE from 'three';
import { FACE_GLSL } from '../texgen/emotions.js';

/** The motions every crowd body knows, in the village's own words (the motion model makes them; life.js asks for them at the gate). */
export const CROWD_CLIPS = { stand: 'stands still', walk: 'walks forward', talk: 'talks while gesturing with both hands', work: 'works with both hands at a table', cheer: 'claps both hands' };
export const CLIP_IDS = Object.keys(CROWD_CLIPS);
const FPS = 8, FRAMES = { stand: 12, walk: 32, talk: 16, work: 16, cheer: 16 }; // frames baked per second of motion (the shader blends between neighbours), and at most this many for each

const face = FACE_GLSL.replace('uniform float expressionPart, expressionSide, expressionSpeech;', 'varying float expressionPart; varying float expressionSide; const float expressionSpeech = 0.0;')
  .replace('uniform vec3 expressionSkin, expressionInk;', 'varying vec3 expressionSkin; uniform vec3 expressionInk;');
const VERT = `
uniform highp usampler2D vat; uniform float rows; uniform vec3 lightDir; uniform vec3 boxMin; uniform vec3 boxSize;
attribute vec3 color; attribute float part; attribute float role;
attribute vec4 iPos; attribute vec4 iAnim; attribute float iScale; attribute vec3 iMain; attribute vec3 iSecond; attribute vec3 iHair; attribute vec3 iSkin;
varying vec3 vCol; varying vec2 vUv; varying float vToon; varying vec3 vPos; varying float vFade; varying float vPart;
varying float expressionPart; varying float expressionSide; varying vec3 expressionSkin;
vec3 octo(uint w){ vec2 e = vec2(float(w >> 8u), float(w & 255u)) / 255.0 * 2.0 - 1.0; vec3 n = vec3(e, 1.0 - abs(e.x) - abs(e.y)); if (n.z < 0.0) n.xy = (1.0 - abs(n.yx)) * sign(n.xy); return normalize(n); }
void main(){
  int id = gl_VertexID, a = int(iAnim.x), b = int(iAnim.y);
  uvec4 A = texelFetch(vat, ivec2(id, a), 0), B = texelFetch(vat, ivec2(id, b), 0);
  vec3 p = (boxMin + mix(vec3(A.xyz), vec3(B.xyz), iAnim.z) / 65535.0 * boxSize) * iScale;
  vec3 n = normalize(mix(octo(A.w), octo(B.w), iAnim.z));
  float c = cos(iPos.w), s = sin(iPos.w);
  vec3 w = vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c) + iPos.xyz, nw = vec3(n.x * c + n.z * s, n.y, -n.x * s + n.z * c);
  vec4 mv = viewMatrix * vec4(w, 1.0); vPos = mv.xyz; gl_Position = projectionMatrix * mv;
  vToon = max(dot(normalize(mat3(viewMatrix) * nw), lightDir), 0.0);
  vec3 mul = role < 0.5 ? vec3(1.0) : role < 1.5 ? iMain : role < 2.5 ? iSecond : role < 3.5 ? iHair : iSkin;
  vCol = color * mul; vUv = uv; vFade = iAnim.w; vPart = part;
  expressionPart = part; expressionSide = 1.0; expressionSkin = vCol;
}`;
const FRAG = `
#define EXPRESSIVE 1
uniform vec3 wwShade; uniform vec3 wwLight; uniform float wwThreshold; uniform float wwSoftness; uniform float wwEnabled; uniform vec3 fogColor; uniform vec2 fogRange;
varying vec3 vCol; varying vec2 vUv; varying float vToon; varying vec3 vPos; varying float vFade; varying float vPart;
float bayer(vec2 p){ float m[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0); return m[int(mod(p.x, 4.0)) + int(mod(p.y, 4.0)) * 4] / 16.0; }
${face}
void main(){
  if (vFade < 0.999 && bayer(gl_FragCoord.xy) < 1.0 - vFade) discard; // the complement of texgen's own fade: the full figure takes these pixels
  vec3 c = vPart > 0.5 ? expressionPaint(vUv) : vCol;
  float edge = max(wwSoftness, fwidth(vToon)), band = smoothstep(wwThreshold - edge, wwThreshold + edge, vToon);
  vec3 lighting = mix(vec3(1.0), mix(wwShade, wwLight, band), wwEnabled);
  float haze = clamp((-vPos.z - fogRange.x) / (fogRange.y - fogRange.x), 0.0, 1.0);
  gl_FragColor = vec4(mix(c * lighting, fogColor, haze), 1.0);
}`;
// a soft dark disc under each crowd body, multiplied into what is under it (texgen's blob shadows, instanced)
const SHADOW_VERT = `attribute vec4 iPos; attribute float iScale; attribute vec4 iAnim; varying vec2 vXY; varying float vFade;
void main(){ vXY = position.xz; vFade = iAnim.w; vec3 w = vec3(position.x * iScale * 0.42, 0.03, position.z * iScale * 0.42) + iPos.xyz; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }`;
const SHADOW_FRAG = `varying vec2 vXY; varying float vFade; void main(){ float d = length(vXY); if (d > 1.0) discard; float k = (1.0 - smoothstep(0.35, 1.0, d)) * 0.32 * vFade; gl_FragColor = vec4(vec3(1.0 - k), 1.0); }`;

const ROLE = { 0: 1, 1: 2, 4: 3, 2: 4, 3: 4, 6: 4, 8: 4, 9: 4 }; // a figure's slot → which colour it takes: clothes, second clothes, hair, skin (cast slots: characters.js S and the face panels)

/** The crowd for a texgen page T (window.__texgen). clipName(words) is how the village names a generated motion in CLIPS. */
export function makeCrowd(T, { clipName, CLIPS, cap = 512 } = {}) {
  const looks = new Map(), root = new THREE.Group(); root.name = 'crowd'; root.matrixAutoUpdate = false;
  const avg = new Map(); // texture → its mean colour
  const meanOf = (tex) => { if (avg.has(tex)) return avg.get(tex); const img = tex?.image; let c = [0.8, 0.8, 0.8];
    if (img?.getContext) { const d = img.getContext('2d').getImageData(0, 0, img.width, img.height).data; let r = 0, g = 0, b = 0, n = 0; for (let i = 0; i < d.length; i += 16) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; } c = [r / n / 255, g / n / 255, b / n / 255]; }
    avg.set(tex, c); return c; };
  const world = () => T.group.children.find((m) => m.material?.uniforms?.fogRange && m.material.defines?.WAKER);
  const shadowGeo = new THREE.InstancedBufferGeometry(); { const g = new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2); shadowGeo.index = g.index; shadowGeo.setAttribute('position', g.attributes.position); }
  const shadowAttrs = { iPos: new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4), iScale: new THREE.InstancedBufferAttribute(new Float32Array(cap), 1), iAnim: new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4) };
  for (const [k, v] of Object.entries(shadowAttrs)) { v.setUsage(THREE.DynamicDrawUsage); shadowGeo.setAttribute(k, v); }
  const shadowMat = new THREE.ShaderMaterial({ vertexShader: SHADOW_VERT, fragmentShader: SHADOW_FRAG, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const shadows = new THREE.Mesh(shadowGeo, shadowMat); shadows.frustumCulled = false; shadows.raycast = () => {}; shadows.renderOrder = 5; shadows.name = 'crowd shadows'; root.add(shadows);
  let shadowN = 0;

  /** Build one family's look: a real figure, posed through every crowd motion, baked. Returns the look, or null if a motion is missing. */
  function bake(family) {
    if (looks.has(family)) return looks.get(family);
    for (const w of Object.values(CROWD_CLIPS)) if (!CLIPS[clipName(w)]) return null;
    const a = T.spawnActor(family, 0, -200, 0, 0, { personName: '', seed: 1, bake: true }), fig = a.fig, holder = { userData: { figs: new Set([fig]) } };
    try {
      fig.base.identity(); const B = (fig.batches || [])[0], pieces = fig.meshes.filter((m) => m.userData.batched == null);
      const order = []; let n = 0;
      if (B) { order.push({ mesh: B, geo: B.geometry, at: 0 }); n += B.geometry.attributes.position.count; }
      for (const m of pieces) { order.push({ mesh: m, geo: m.geometry, at: n }); n += m.geometry.attributes.position.count; }
      // what each vertex is: its colour (the mean of its texture), which colour of the person's it takes, and whether it is part of the painted face
      const color = new Float32Array(n * 3), part = new Float32Array(n), role = new Float32Array(n), uv = new Float32Array(n * 2), index = [];
      const describe = (m, at, count) => { const mat = m.material, u = mat.uniforms, expressive = !!mat.userData.expressive, base = expressive ? u.expressionSkin.value.toArray() : meanOf(u.map.value), tint = u.tint.value, r = ROLE[a.srcOf[m.userData.slot]] || 0;
        for (let i = 0; i < count; i++) { color[(at + i) * 3] = base[0] * tint.x; color[(at + i) * 3 + 1] = base[1] * tint.y; color[(at + i) * 3 + 2] = base[2] * tint.z; part[at + i] = expressive ? u.expressionPart.value : 0; role[at + i] = r; } return expressive ? u.expressionInk.value : null; };
      let ink = null;
      for (const o of order) {
        const g = o.geo, count = g.attributes.position.count; if (g.attributes.uv) uv.set(g.attributes.uv.array.subarray(0, count * 2), o.at * 2);
        if (g.index) for (const i of g.index.array) index.push(o.at + i); else for (let i = 0; i < count; i++) index.push(o.at + i);
        if (o.mesh === B) for (const m of B.userData.pieces) describe(m, m.userData.batched, m.geometry.attributes.position.count); else ink = describe(o.mesh, o.at, count) || ink;
      }
      // every motion, frame by frame, in the figure's own frame (it stands at the origin facing +z)
      const frames = [], clips = []; const P = new THREE.Vector3(), N = new THREE.Vector3(), M3 = new THREE.Matrix3();
      const snap = () => { const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3);
        for (const o of order) { const mtx = o.mesh.matrix, pa = o.geo.attributes.position.array, na = o.geo.attributes.normal.array, count = o.geo.attributes.position.count; M3.getNormalMatrix(mtx);
          for (let i = 0; i < count; i++) { P.fromArray(pa, i * 3).applyMatrix4(mtx).toArray(pos, (o.at + i) * 3); N.fromArray(na, i * 3).applyMatrix3(M3).normalize().toArray(nrm, (o.at + i) * 3); } }
        return { pos, nrm }; };
      for (const id of CLIP_IDS) {
        const name = clipName(CROWD_CLIPS[id]), C = CLIPS[name], dur = Math.max(0.5, C.period || C.dur || 2), count = Math.max(8, Math.min(FRAMES[id], Math.round(dur * FPS)));
        fig.clip = name; fig.loop = true; fig.st.t = 0; T.stepFigures(holder, 0); for (let k = 0; k < 4; k++) T.stepFigures(holder, dur / 4); // once round, so nothing is left of the motion before
        const row0 = frames.length; let ox = null, oz = null;
        for (let f = 0; f < count; f++) { T.stepFigures(holder, f ? dur / count : 0); const s = snap();
          let cx = 0, cz = 0; for (let i = 0; i < n; i++) { cx += s.pos[i * 3]; cz += s.pos[i * 3 + 2]; } cx /= n; cz /= n; if (ox == null) { ox = cx; oz = cz; }
          if (Math.hypot(cx - ox, cz - oz) > 0.02) for (let i = 0; i < n; i++) { s.pos[i * 3] -= cx - ox; s.pos[i * 3 + 2] -= cz - oz; } // a motion that travels is played on the spot: the crowd is moved by its schedule
          frames.push(s); }
        clips.push({ id, row0, count, dur });
      }
      // packed as whole numbers, 8 bytes a vertex a frame: the position in 16 bits a coordinate across the motion's whole extent, the normal folded onto an octahedron in 8 + 8
      const W = n, rows = frames.length, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
      for (const s of frames) for (let i = 0; i < s.pos.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], s.pos[i + k]); hi[k] = Math.max(hi[k], s.pos[i + k]); }
      const size = hi.map((v, k) => Math.max(1e-4, v - lo[k])), data = new Uint16Array(W * rows * 4), q = (v, k) => Math.round(((v - lo[k]) / size[k]) * 65535);
      const oct = (x, y, z) => { const l = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1; let u = x / l, v = y / l; if (z < 0) { const u2 = (1 - Math.abs(v)) * Math.sign(u || 1), v2 = (1 - Math.abs(u)) * Math.sign(v || 1); u = u2; v = v2; } return (Math.round((u * 0.5 + 0.5) * 255) << 8) | Math.round((v * 0.5 + 0.5) * 255); };
      frames.forEach((s, r) => { for (let i = 0; i < W; i++) { const o = (r * W + i) * 4; data[o] = q(s.pos[i * 3], 0); data[o + 1] = q(s.pos[i * 3 + 1], 1); data[o + 2] = q(s.pos[i * 3 + 2], 2); data[o + 3] = oct(s.nrm[i * 3], s.nrm[i * 3 + 1], s.nrm[i * 3 + 2]); } });
      const vat = new THREE.DataTexture(data, W, rows, THREE.RGBAIntegerFormat, THREE.UnsignedShortType); vat.internalFormat = 'RGBA16UI'; vat.minFilter = vat.magFilter = THREE.NearestFilter; vat.generateMipmaps = false; vat.needsUpdate = true;
      const geo = new THREE.InstancedBufferGeometry(); geo.setIndex(index); geo.setAttribute('position', new THREE.BufferAttribute(frames[0].pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(color, 3)); geo.setAttribute('part', new THREE.BufferAttribute(part, 1)); geo.setAttribute('role', new THREE.BufferAttribute(role, 1)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      const attrs = { iPos: 4, iAnim: 4, iScale: 1, iMain: 3, iSecond: 3, iHair: 3, iSkin: 3 }, A = {};
      for (const [k, size] of Object.entries(attrs)) { A[k] = new THREE.InstancedBufferAttribute(new Float32Array(cap * size), size); A[k].setUsage(THREE.DynamicDrawUsage); geo.setAttribute(k, A[k]); }
      geo.instanceCount = 0;
      const W0 = T.WAKER, wm = world()?.material.uniforms;
      const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { vat: { value: vat }, rows: { value: rows }, boxMin: { value: new THREE.Vector3(...lo) }, boxSize: { value: new THREE.Vector3(...size) }, lightDir: W0.direction, wwShade: W0.shade, wwLight: W0.light, wwThreshold: W0.threshold, wwSoftness: W0.softness, wwEnabled: W0.enabled, fogColor: W0.sky, fogRange: wm ? wm.fogRange : { value: new THREE.Vector2(1e5, 2e5) },
        expressionEye: { value: new THREE.Vector4(1, 0, 0.24, 0) }, expressionMouth: { value: new THREE.Vector4(0.28, 0, 0.025, 0) }, expressionDetail: { value: new THREE.Vector4(1, 0, 0, 0) }, expressionGaze: { value: new THREE.Vector2() }, expressionInk: { value: (ink || new THREE.Vector3(0.12, 0.19, 0.2)).clone() } } });
      const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.raycast = () => {}; // its geometry stands at the origin: nothing may hit it there
      mesh.name = `crowd ${family}`; root.add(mesh);
      const slots = T.ASSETS[family].slots, col = (i) => (slots[i] && typeof slots[i] === 'object' && slots[i].colorA) || [0.8, 0.8, 0.8];
      const look = { family, mesh, geo, A, n: 0, clips, byId: Object.fromEntries(clips.map((c) => [c.id, c])), verts: n, tris: index.length / 3, rows, base: { main: col(0), second: col(1), hair: col(4), skin: col(2) }, H: fig.R.H, L: fig.R.L || 0.8, bytes: data.byteLength };
      looks.set(family, look); return look;
    } finally { T.removeActor(a); }
  }
  /** Start a frame's list: nobody is drawn until they are added again. */
  function begin() { for (const l of looks.values()) l.n = 0; shadowN = 0; }
  /** Draw one person this frame. who: { family, x, y, z, yaw, scale, clip ('walk', 'stand'...), t (seconds into the motion), fade (0 to 1), colours { main, second, hair, skin } as multipliers }. */
  function add(o) {
    const l = looks.get(o.family); if (!l || l.n >= cap) return false; const i = l.n++, c = l.byId[o.clip] || l.byId.stand, A = l.A;
    const f = ((((o.t || 0) / c.dur) % 1) + 1) % 1 * c.count, f0 = Math.floor(f) % c.count;
    A.iPos.array.set([o.x, o.y, o.z, o.yaw || 0], i * 4); A.iAnim.array.set([c.row0 + f0, c.row0 + ((f0 + 1) % c.count), f - Math.floor(f), o.fade ?? 1], i * 4); A.iScale.array[i] = o.scale || 1;
    const m = o.mul; A.iMain.array.set(m.main, i * 3); A.iSecond.array.set(m.second, i * 3); A.iHair.array.set(m.hair, i * 3); A.iSkin.array.set(m.skin, i * 3);
    if (shadowN < cap) { const k = shadowN++; shadowAttrs.iPos.array.set([o.x, o.y, o.z, 0], k * 4); shadowAttrs.iScale.array[k] = o.scale || 1; shadowAttrs.iAnim.array[k * 4 + 3] = o.fade ?? 1; }
    return true;
  }
  /** Send the frame's list to the card. */
  function end() {
    for (const l of looks.values()) { l.geo.instanceCount = l.n; l.mesh.visible = l.n > 0; if (l.n) for (const a of Object.values(l.A)) { a.clearUpdateRanges(); a.addUpdateRange(0, l.n * a.itemSize); a.needsUpdate = true; } }
    shadowGeo.instanceCount = shadowN; shadows.visible = shadowN > 0; for (const a of Object.values(shadowAttrs)) { a.clearUpdateRanges(); a.addUpdateRange(0, shadowN * a.itemSize); a.needsUpdate = true; }
  }
  /** The colours of a person as multipliers of their family's own: what the shader multiplies each role by. */
  function mulFor(family, k) { const b = looks.get(family)?.base || { main: [1, 1, 1], second: [1, 1, 1], hair: [1, 1, 1], skin: [1, 1, 1] }, r = (want, base) => (want ? want.map((v, i) => Math.min(4, v / Math.max(0.03, base[i]))) : [1, 1, 1]); return { main: r(k.mainColor, b.main), second: r(k.secondColor, b.second), hair: r(k.hairColor, b.hair), skin: r(k.skinColor, b.skin) }; }
  /** Put the crowd into the world (again, after the world is rebuilt). */
  function attach() { if (root.parent !== T.scene) T.scene.add(root);
    const fr = world()?.material.uniforms.fogRange; if (fr) for (const l of looks.values()) if (l.mesh.material.uniforms.fogRange !== fr) l.mesh.material.uniforms.fogRange = fr; } // the world is rebuilt when it is shown again: haze from the new one
  const stats = () => ({ looks: looks.size, drawn: [...looks.values()].reduce((t, l) => t + l.n, 0), draws: [...looks.values()].filter((l) => l.n).length + (shadowN ? 1 : 0), tris: [...looks.values()].reduce((t, l) => t + l.n * l.tris, 0), vatMB: +([...looks.values()].reduce((t, l) => t + l.bytes, 0) / 1048576).toFixed(1) });
  return { bake, begin, add, end, mulFor, attach, looks, root, stats };
}
