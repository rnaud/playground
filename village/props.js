// The things islanders work at. Texgen already knows how to build well over a hundred props, each with its own
// procedural textures; the language model only picks which one suits what a villager is doing. (Having a small model
// design objects part by part was tried first and did not work: see objects.html.)
import * as THREE from 'three';
import { ASSETS } from '../texgen/assets.js';
import '../texgen/props2.js';
import '../texgen/props3.js';
import '../texgen/props4.js';
import '../texgen/waker-models.js';
import { generate } from '../texgen/texgen.js';

// What the model may choose from: its word for the thing, and texgen's name for it. All of these stand on the ground and suit a harbour village.
export const PROPS = { 'crate': 'crate', 'barrel': 'barrel', 'well': 'well', 'signpost': 'sign', 'lamp post': 'lamp', 'torch': 'torch', 'chest': 'chest', 'market stall': 'stall', 'bench': 'bench', 'clay pot': 'pot', 'tall jar': 'jar',
  'campfire': 'campfire', 'brazier': 'brazier', 'hay bale': 'haybale', 'haystack': 'haystack', 'hand cart': 'cart', 'wood pile': 'woodpile', 'tree stump': 'stump', 'log': 'log', 'scarecrow': 'scarecrow', 'flagpole': 'flagpole',
  'flower box': 'planter', 'washing line': 'washing', 'rowing boat': 'boat', 'sacks': 'sack', 'anvil': 'anvil', 'fruit crate': 'fruitcrate', 'banner': 'banner', 'statue': 'statue', 'weapon rack': 'weaponrack', 'tent': 'tent',
  'chair': 'chair', 'fence': 'fence', 'gate': 'gate', 'sled': 'sled', 'candle stand': 'candelabra', 'painted jar': 'waker_jar', 'flowers': 'waker_flowers' };
export const PROP_NAMES = Object.keys(PROPS);
/** The model's word for a prop, or '' when it named nothing we have. */
export const tidyProp = (text) => { const t = String(text || '').trim().toLowerCase(); return PROPS[t] ? t : ''; };

const textures = new Map();
/** One of texgen's textures as a three.js texture, made the first time it is asked for. spec: a material name, or a material with its own settings. */
function textureFor(spec) {
  const opts = typeof spec === 'string' ? { material: spec } : spec, key = JSON.stringify(opts);
  if (!textures.has(key)) {
    const r = generate({ ...opts, style: 'ww', flat: true, grain: 0, dither: 0, speckle: 0 }), canvas = document.createElement('canvas'); canvas.width = r.width; canvas.height = r.height;
    canvas.getContext('2d').putImageData(new ImageData(r.data, r.width, r.height), 0, 0);
    const t = new THREE.CanvasTexture(canvas); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; let clear = false; for (let i = 3; i < r.data.length; i += 4) if (r.data[i] < 128) { clear = true; break; }
    textures.set(key, { texture: t, clear });
  }
  return textures.get(key);
}

const made = new Map();
/** A prop by the model's word for it: a group standing on y = 0, wearing texgen's textures, each surface sunlit or shaded the way the island is painted. The same word gives a copy of the same prop. Needs a page (canvas). */
export function buildProp(word, { sun = [0.5, 0.8, 0.35] } = {}) {
  const asset = ASSETS[PROPS[word]]; if (!asset) return null;
  if (!made.has(word)) {
    const group = new THREE.Group(), light = new THREE.Vector3(...sun).normalize(), n = new THREE.Vector3();
    for (const part of asset.build(1)) {
      const g = part.geometry, { texture, clear } = textureFor(asset.slots[part.slot]); if (!g.attributes.normal) g.computeVertexNormals();
      const normal = g.attributes.normal, col = new Float32Array(normal.count * 3);
      for (let i = 0; i < normal.count; i++) { n.fromBufferAttribute(normal, i); const lit = n.dot(light), k = lit > 0.2 ? 1 : lit > -0.3 ? 0.82 : 0.66; col[i * 3] = k; col[i * 3 + 1] = k; col[i * 3 + 2] = Math.min(1, k * (lit > 0.2 ? 1 : 1.08)); } // shade leans a little blue
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      group.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: texture, vertexColors: true, alphaTest: clear ? 0.5 : 0, side: part.double || g.userData.double || clear ? THREE.DoubleSide : THREE.FrontSide })));
    }
    const box = new THREE.Box3().setFromObject(group); group.userData = { word, size: [Math.max(box.max.x - box.min.x, box.max.z - box.min.z), box.max.y], depth: Math.max(-box.min.z, box.max.z) };
    made.set(word, group);
  }
  const copy = made.get(word).clone(); copy.userData = made.get(word).userData; return copy;
}
