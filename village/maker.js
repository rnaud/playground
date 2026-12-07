// Objects made on the spot. A small language model describes a prop as a short stack of simple pieces (legs, then a top); this file holds that format, cleans what the model wrote and builds the mesh. The model never writes
// code or vertices: every reply is held to the schema below, so it always parses, and what is left to go wrong is taste.
import * as THREE from 'three';

export const SHAPES = ['box', 'cylinder', 'sphere', 'cone', 'pyramid', 'ring', 'log', 'wheel'];
export const COLORS = { wood: 0xa9744a, darkwood: 0x6f4a30, straw: 0xd9b96a, rope: 0xc2a476, stone: 0xb9b0a0, darkstone: 0x7d786f, clay: 0xc0694a, iron: 0x5d6570, gold: 0xe2b23c, glass: 0x9fd8e6, cloth: 0xe9dfc8, leaf: 0x5fa052, red: 0xc8463c, blue: 0x3f78b8, green: 0x4f9a5a, yellow: 0xe8c840, white: 0xf2efe6, black: 0x2b2a2e };
export const COUNTS = ['one', 'pair', 'four', 'back'], RESTS = ['on top', 'on the ground'];

// A small model places things badly when asked for coordinates, and well when asked what rests on what. So an object is a
// stack of layers from the ground up: each layer says its shape, colour, size and how many there are, and the builder
// works out where they go.
const cm = (min, max) => ({ type: 'integer', minimum: min, maximum: max });
export const OBJECT_SCHEMA = { type: 'object', properties: { object: { type: 'string', maxLength: 30 }, layers: { type: 'array', minItems: 2, maxItems: 7, items: { type: 'object',
  properties: { name: { type: 'string', maxLength: 20 }, shape: { type: 'string', enum: SHAPES }, color: { type: 'string', enum: Object.keys(COLORS) }, w: cm(2, 200), h: cm(2, 200), d: cm(2, 200), count: { type: 'string', enum: COUNTS }, rests: { type: 'string', enum: RESTS } },
  required: ['name', 'shape', 'color', 'w', 'h', 'd', 'count', 'rests'] } } }, required: ['object', 'layers'] };

export const OBJECT_SYSTEM = `You build small props for a seaside village out of a few simple solid pieces, like a toy maker stacking blocks. Reply with JSON only: "object" (its name) and "layers", 2 to 7 of them, listed from the ground up. Sizes are whole centimetres; make the object the size it would really be.
Each layer has:
- "name": what the piece is (leg, seat, lid, wall, roof...).
- "shape": box; cylinder, cone, pyramid (standing upright); sphere; ring (lying flat); log (a cylinder lying on its side); wheel (a disc standing on its edge).
- "color": ${Object.keys(COLORS).join(', ')}.
- "w", "h", "d": width left to right, height, depth front to back.
- "count": "one" in the middle; "pair" for two alike at the left and right edges; "four" for one at each corner, like legs; "back" for one along the back edge, like the back of a chair.
- "rests": "on top" of the layer before it (the first layer is on the ground), or "on the ground" beside what is already there, like wheels next to a cart.`;

// Worked answers, given to the model as earlier turns of the conversation: it copies the way of building far better from these than from rules.
const L = (name, shape, color, w, h, d, count = 'one', rests = 'on top') => ({ name, shape, color, w, h, d, count, rests });
const SHOTS = [
  ['a small table', { object: 'small table', layers: [L('leg', 'box', 'darkwood', 6, 60, 6, 'four'), L('top', 'box', 'wood', 84, 5, 58)] }],
  ['a well', { object: 'well', layers: [L('wall', 'cylinder', 'stone', 110, 70, 110), L('post', 'box', 'darkwood', 10, 100, 10, 'pair'), L('roof', 'pyramid', 'clay', 140, 45, 90)] }],
  ['a bench', { object: 'bench', layers: [L('leg', 'box', 'darkwood', 8, 40, 8, 'four'), L('seat', 'box', 'wood', 130, 6, 40), L('backrest', 'box', 'wood', 130, 40, 5, 'back')] }],
  ['a hand cart', { object: 'hand cart', layers: [L('wheel', 'wheel', 'darkwood', 8, 60, 60, 'pair'), L('bed', 'box', 'wood', 80, 30, 120), L('handle', 'log', 'darkwood', 6, 6, 70, 'back')] }],
  ['a lamp post', { object: 'lamp post', layers: [L('foot', 'cylinder', 'darkstone', 30, 10, 30), L('pole', 'cylinder', 'iron', 7, 160, 7), L('lamp', 'box', 'glass', 22, 24, 22), L('cap', 'pyramid', 'iron', 30, 12, 30)] }],
];
/** The conversation to send for one object. */
export function objectMessages(words) {
  const out = [{ role: 'system', content: OBJECT_SYSTEM }];
  for (const [ask, answer] of SHOTS) out.push({ role: 'user', content: `Build: ${ask}` }, { role: 'assistant', content: JSON.stringify(answer) });
  out.push({ role: 'user', content: `Build: ${words}` }); return out;
}

const whole = (v, min, max, or) => { const n = Math.round(+v); return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : or; };
/** What the model wrote, made safe to build: known shapes and colours, sizes within reach. Throws when fewer than two layers survive. */
export function tidyObject(raw) {
  const layers = [];
  for (const p of Array.isArray(raw?.layers) ? raw.layers.slice(0, 9) : []) {
    if (!p || !SHAPES.includes(p.shape)) continue;
    layers.push({ name: String(p.name || p.shape).replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 20), shape: p.shape, color: COLORS[p.color] != null ? p.color : 'wood',
      w: whole(p.w, 2, 200, 20), h: whole(p.h, 2, 200, 20), d: whole(p.d, 2, 200, 20), count: COUNTS.includes(p.count) ? p.count : 'one', rests: layers.length && p.rests === 'on the ground' ? 'on the ground' : 'on top' });
  }
  if (layers.length < 2) throw new Error('The object could not be used.');
  return { object: String(raw.object || '').replace(/["“”.]/g, '').replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 30) || 'thing', layers };
}

/** Where every piece goes, in centimetres: { ...layer, x, z, up } for each copy. Layers stack; pairs and fours sit at the edges of the single piece they go with (the one before, or for legs the one after). */
export function layOut(spec) {
  const out = [], singles = spec.layers.map((l) => l.count === 'one'); let top = 0;
  spec.layers.forEach((l, i) => {
    let j = i - 1; while (j >= 0 && !singles[j]) j--; if (j < 0) { j = i + 1; while (j < spec.layers.length && !singles[j]) j++; }
    const on = spec.layers[j] || { w: l.w * 4, d: l.d * 4 }, ground = l.rests === 'on the ground', up = ground ? 0 : top, side = ground && l.count !== 'four' ? 1 : -1; // beside what is there, or within its edges (four of anything are legs, and go under the corners)
    const x = Math.max(0, on.w / 2 + side * l.w / 2), z = Math.max(0, on.d / 2 + side * l.d / 2);
    const spots = l.count === 'four' ? [[x, z], [-x, z], [x, -z], [-x, -z]] : l.count === 'pair' ? [[x, 0], [-x, 0]] : l.count === 'back' ? [[0, -z]] : [[0, 0]];
    for (const [px, pz] of spots) out.push({ ...l, x: px, z: pz, up });
    if (!ground) top = up + (l.shape === 'wheel' ? l.h / 2 : l.h); // what comes next rests on this; on wheels it rests at the axle
  });
  return out;
}

function shapeOf(p) {
  const w = p.w / 100, h = p.h / 100, d = p.d / 100;
  if (p.shape === 'box') return new THREE.BoxGeometry(w, h, d);
  if (p.shape === 'cylinder') return new THREE.CylinderGeometry(w / 2, w / 2, h, 10);
  if (p.shape === 'cone') return new THREE.ConeGeometry(w / 2, h, 10);
  if (p.shape === 'pyramid') return new THREE.ConeGeometry(Math.SQRT1_2, h, 4).rotateY(Math.PI / 4).scale(w, 1, d);
  if (p.shape === 'sphere') return new THREE.SphereGeometry(0.5, 10, 7).scale(w, h, d);
  if (p.shape === 'log') return new THREE.CylinderGeometry(0.5, 0.5, 1, 10).rotateX(Math.PI / 2).scale(w, h, d);
  if (p.shape === 'wheel') return new THREE.CylinderGeometry(0.5, 0.5, 1, 14).rotateZ(Math.PI / 2).scale(w, h, d);
  return new THREE.TorusGeometry(0.5, 0.12, 6, 14).rotateX(Math.PI / 2).scale(w / 1.24, h / 0.24, d / 1.24); // a ring lying flat
}
// Which of texgen's procedural textures each colour wears. The texture gives the surface (boards, weave, stone), the palette gives the colour.
export const SKINS = { wood: 'planks', darkwood: 'woodgrain', straw: 'thatch', rope: 'weave', stone: 'cobble', darkstone: 'rock', clay: 'pottery', iron: 'metal', gold: 'metal', glass: 'ice', cloth: 'cloth', leaf: 'leaves', red: 'ww_plaster', blue: 'ww_plaster', green: 'ww_plaster', yellow: 'ww_plaster', white: 'ww_plaster', black: 'ww_plaster' };
const DETAIL = 200 / 255; // a texture's average brightness, so that texture times colour comes out as the colour
/** Textures for the palette, made with texgen's generator (its generate function) the first time each is needed. Each is kept as light and dark only, so one texture serves every colour that wears it. Needs a page (canvas). */
export function makeSkins(generate) {
  const made = new Map();
  return (color) => {
    const kind = SKINS[color]; if (!kind) return null;
    if (!made.has(kind)) {
      const r = generate({ material: kind, style: 'ww', flat: true, grain: 0, dither: 0, speckle: 0 }), px = new Uint8ClampedArray(r.data.length); let mean = 0;
      for (let i = 0; i < r.data.length; i += 4) mean += r.data[i] * 0.3 + r.data[i + 1] * 0.59 + r.data[i + 2] * 0.11; mean /= r.data.length / 4;
      for (let i = 0; i < r.data.length; i += 4) { const v = Math.max(0.5, Math.min(1.25, (r.data[i] * 0.3 + r.data[i + 1] * 0.59 + r.data[i + 2] * 0.11) / (mean || 1))) * 200; px[i] = px[i + 1] = px[i + 2] = v; px[i + 3] = 255; }
      const canvas = document.createElement('canvas'); canvas.width = r.width; canvas.height = r.height; canvas.getContext('2d').putImageData(new ImageData(px, r.width, r.height), 0, 0);
      const t = new THREE.CanvasTexture(canvas); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; made.set(kind, t);
    }
    return made.get(kind);
  };
}

/** A mesh for a tidied object, in metres, standing on y = 0. It is lit the way the island is painted: each flat face is either in the sun or in shade, baked into its colour, so it needs no lights. sun: the direction the light comes from. skins: from makeSkins, to wear texgen's textures; without it the pieces are flat colour. */
export function buildObject(spec, { sun = [0.5, 0.8, 0.35], skins = null } = {}) {
  const light = new THREE.Vector3(...sun).normalize(), by = new Map(), n = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), base = new THREE.Color(), TILE = 0.7; // metres a texture covers
  for (const p of layOut(spec)) {
    if (!by.has(p.color)) by.set(p.color, { pos: [], col: [], uv: [] });
    const { pos, col, uv } = by.get(p.color), worn = skins?.(p.color) ? 1 / DETAIL : 1;
    const g = shapeOf(p).toNonIndexed().translate(p.x / 100, (p.up + p.h / 2) / 100, p.z / 100), at = g.attributes.position;
    for (let i = 0; i < at.count; i += 3) {
      a.fromBufferAttribute(at, i); b.fromBufferAttribute(at, i + 1); c.fromBufferAttribute(at, i + 2); n.copy(b).sub(a).cross(c.clone().sub(a)).normalize();
      const lit = n.dot(light); base.setHex(COLORS[p.color]).multiplyScalar((lit > 0.25 ? 1 : lit > -0.3 ? 0.8 : 0.62) * worn); if (lit <= 0.25) base.b *= 1.08; // shade leans a little blue, as on the island
      const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z); // the texture is laid flat onto whichever way the face looks, at one scale everywhere
      for (const v of [a, b, c]) { pos.push(v.x, v.y, v.z); col.push(base.r, base.g, base.b); if (ay >= ax && ay >= az) uv.push(v.x / TILE, v.z / TILE); else if (ax >= az) uv.push(v.z / TILE, v.y / TILE); else uv.push(v.x / TILE, v.y / TILE); }
    }
    g.dispose();
  }
  const pos = [], col = [], uv = [], materials = [], geo = new THREE.BufferGeometry();
  for (const [color, part] of by) { geo.addGroup(pos.length / 3, part.pos.length / 3, materials.length); materials.push(new THREE.MeshBasicMaterial({ vertexColors: true, map: skins?.(color) || null, name: color })); pos.push(...part.pos); col.push(...part.col); uv.push(...part.uv); }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.computeBoundingBox();
  const mesh = new THREE.Mesh(geo, materials), box = geo.boundingBox, tall = box.max.y, wide = Math.max(box.max.x - box.min.x, box.max.z - box.min.z);
  const fit = Math.min(1, 2.4 / Math.max(tall, 0.01), 2 / Math.max(wide, 0.01)); mesh.scale.setScalar(fit); // nothing taller than a doorway or wider than a cart
  mesh.name = `made:${spec.object}`; mesh.userData = { spec, triangles: pos.length / 9, size: [wide * fit, tall * fit] };
  return mesh;
}
