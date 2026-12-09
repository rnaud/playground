// Normal maps by Nano Banana 3: each source image (sprite frame, sheet, background) is edited into a tangent-space
// normal map at the same framing. node tools/normals.mjs [substring filter] [--force]
// Raw outputs go to art/normals/<same relative path>.png; tools/align_normals.py then registers them onto the source.
import fs from 'node:fs'; import path from 'node:path';
import { generate } from './nb.mjs';

const SPRITE = 'Convert the attached game sprite into its tangent-space NORMAL MAP for real-time 2D lighting (OpenGL convention: red channel = surface facing right, green channel = surface facing UP, blue = facing the viewer).'
  + ' Keep every shape, silhouette, pose and position EXACTLY the same: same framing, same size, same place on the canvas, pixel-aligned with the original.'
  + ' Surfaces facing the camera are lavender blue (128,128,255); surfaces turning to the right shift pink-red, to the left teal-green-blue, upward light green-yellow, downward purple.'
  + ' Show the 3D volume of every form: rounded head, nose and cheeks, cylindrical arms and legs, folds of cloth, helmet domes, the gun barrel, wheels, panels and rivets.'
  + ' Smooth gradients, no outlines, no original colours, no lighting, no shadows, no text. Background: solid pure black #000000 everywhere outside the sprite.';
const SHEET = SPRITE.replace('the attached game sprite', 'every sprite in the attached game sprite sheet').replace('outside the sprite', 'outside the sprites');
const SCENE = 'Convert the attached 2D side-scrolling game background into its tangent-space NORMAL MAP for real-time 2D lighting (OpenGL convention: red = surface facing right, green = surface facing UP, blue = facing the viewer).'
  + ' Keep every building, window, door, arch, cobblestone, rail, pipe and edge EXACTLY where it is: same framing, pixel-aligned with the original.'
  + ' Flat walls facing the camera are lavender blue (128,128,255); window recesses, ledges, mouldings, bricks, cobbles and pipes show their relief; the ground plane faces up (light green tint); the sky is flat lavender blue.'
  + ' Smooth gradients, no original colours, no lighting, no shadows, no text.';

const J = [];
const add = (src, prompt, aspect, size) => J.push({ src, out: path.join('art/normals', src.replace(/^art\//, '').replace(/\.jpe?g$/i, '.png')), prompt, refs: [src], aspect, size });
for (const set of ['lucien', 'josette', 'soldier', 'sidecar', 'truck', 'traction', 'traction_empty', 'draisine', ...['lucien', 'josette'].flatMap(h => ['heavy', 'shotgun', 'rocket'].map(w => `${h}_${w}`))]) {
  const dir = `art/frames/${set}`;
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.png')).sort()) add(`${dir}/${f}`, SPRITE, /^(lucien|josette|soldier)/.test(set) ? '1:1' : '16:9', '1K');
}
for (const s of ['enemy_b', 'officer', 'hostage', 'tank', 'props', 'enemy_run']) add(`art/raw/${s}.jpg`, SHEET, '21:9', '2K');
add('art/frames/sheets/destructibles.png', SHEET, '21:9', '2K');
for (const s of ['bg_street', 'bg_quai', 'ground2']) add(`art/raw/${s}.jpg`, SCENE, '21:9', '2K');
for (const s of ['metro_bg', 'metro_ground']) add(`art/frames/sheets/${s}.png`, SCENE, '21:9', '2K');

const filter = process.argv.slice(2).filter(a => !a.startsWith('--'));
const force = process.argv.includes('--force');
const list = J.filter(j => (!filter.length || filter.some(f => j.src.includes(f))) && (force || !fs.existsSync(j.out)));
console.log(`normals: ${list.length} jobs`);
let next = 0, ok = 0; const fails = [];
async function worker() {
  while (next < list.length) {
    const j = list[next++];
    try { await generate(j.out, j.prompt, j.refs, j); ok++; console.log('ok  ', j.out); }
    catch (e) { fails.push(j.src); console.log('FAIL', j.src, e.message.slice(0, 160)); }
  }
}
await Promise.all(Array.from({ length: 6 }, worker));
console.log(`done ${ok}/${list.length}`, fails.length ? 'failed: ' + fails.join(' ') : '');
