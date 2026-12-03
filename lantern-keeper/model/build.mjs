// Builds the Lantern Keeper's body parts with Forma (https://github.com/wrong-nebula/forma).
//
//   node model/build.mjs /path/to/forma        (a clone of the forma repo, or node_modules/forma-3d)
//
// Each part is modelled around its own joint: the origin of a part is the pivot it rotates about,
// and the rig in ../js/rig.js only has to say where each pivot sits on its parent.
// Forma is Z-up; the character faces -Y (which becomes +Z in the exported glTF).
// Output: model/character.forma (the generated Forma-Pipe source), assets/parts/*.glb, model/preview.png

import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const formaDir = resolve(process.argv[2] || 'node_modules/forma-3d');
const { loadForma } = await import(pathToFileURL(join(formaDir, 'lib/index.mjs')).href);

const f = (n) => (Math.abs(n) < 5e-5 ? '0' : n.toFixed(4).replace(/\.?0+$/, ''));
const pts = (list) => '[' + list.map(([r, z]) => `(${f(r)},${f(z)})`).join(', ') + ']';

// --- lathe profiles (r, z), bottom to top, closed on the axis -------------------------------
// Egg: height h, widest radius r at fraction `at` of the height; k>1 fattens the shoulders.
function egg(r, h, at = 0.5, n = 14, k = 1) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const z = t * h;
    const u = t < at ? (t - at) / at : (t - at) / (1 - at);        // -1..1 about the widest ring
    out.push([i === 0 || i === n ? 0 : r * Math.pow(1 - Math.abs(u) ** 2, 0.5 / k), z]);
  }
  return out;
}
// Capsule along +Z from 0 to len, radius r0 at the bottom, r1 at the top; `rings` for bending.
function capsule(len, r0, r1 = r0, rings = 4, cap = 5) {
  const out = [];
  for (let i = 0; i <= cap; i++) { const a = (i / cap) * Math.PI / 2; out.push([r0 * Math.sin(a), r0 * (1 - Math.cos(a)) - r0 * 0.55]); }
  for (let i = 1; i < rings; i++) { const t = i / rings; out.push([r0 + (r1 - r0) * t, len * t]); }
  for (let i = 0; i <= cap; i++) { const a = (i / cap) * Math.PI / 2; out.push([r1 * Math.cos(a), len + r1 * Math.sin(a) * 0.9]); }
  out[0][0] = 0; out[out.length - 1][0] = 0;
  return out;
}
// Paddle: a long ear / tail shape whose radius follows a list of [t, r] stops.
function paddle(len, stops, n = 16) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    let k = 0; while (k < stops.length - 2 && t > stops[k + 1][0]) k++;
    const [t0, r0] = stops[k], [t1, r1] = stops[k + 1];
    const s = Math.min(1, Math.max(0, (t - t0) / (t1 - t0)));
    const e = s * s * (3 - 2 * s);
    out.push([i === 0 || i === n ? 0 : r0 + (r1 - r0) * e, t * len]);
  }
  return out;
}

const CREAM = 'color=(0.96, 0.90, 0.78), metallic=0.0, roughness=0.62';
const TEAL = 'color=(0.13, 0.52, 0.53), metallic=0.0, roughness=0.5';
const MUSTARD = 'color=(0.91, 0.67, 0.16), metallic=0.0, roughness=0.75';
const INK = 'color=(0.05, 0.05, 0.07), metallic=0.1, roughness=0.12';
const AMBER = 'color=(1.0, 0.66, 0.2), metallic=0.0, roughness=0.3';

// Every part hangs "down" (-Z) or stands "up" (+Z) from its pivot at the origin.
const parts = {
  // pear body, pivot at the hips, 0.36 tall, widest low down
  body: `revolve(${pts(egg(0.2, 0.4, 0.36, 18, 1.25))}, segs=40) | move(0, 0, -0.03) | scale(1, 0.92, 1) | mat("cream", ${CREAM})`,
  // big egg head, pivot at the neck
  head: `revolve(${pts(egg(0.245, 0.44, 0.44, 18, 1.35))}, segs=48) | move(0, 0, -0.03) | scale(1, 0.94, 1) | mat("cream", ${CREAM})`,
  eye: `sphere(0.046) | scale(1, 0.55, 1.12) | mat("ink", ${INK})`,
  // a little highlight dot that sits on the eye and sells the gloss
  glint: `sphere(0.012) | scale(1, 0.5, 1) | mat("white", color=(1,1,1), metallic=0.0, roughness=0.2)`,
  nose: `cone(0.034, 0.008, 0.07, segs=24) | add(sphere(0.012) | move(0, 0, 0.037)) | rot(90, 0, 0) | move(0, -0.03, 0) | mat("teal", ${TEAL})`,
  // ears and tail are modelled straight; the rig bends them
  ear: `revolve(${pts(paddle(0.24, [[0, 0.03], [0.5, 0.062], [1, 0.07]], 14))}, segs=28) | scale(1, 0.42, 1) | mat("cream", ${CREAM})`,
  ear_tip: `revolve(${pts(paddle(0.14, [[0, 0.073], [0.45, 0.07], [1, 0.03]], 10))}, segs=28) | scale(1, 0.44, 1) | move(0, 0, 0.215) | mat("teal", ${TEAL})`,
  antenna: `revolve(${pts(capsule(0.2, 0.013, 0.01, 10, 3))}, segs=12) | mat("cream", ${CREAM})`,
  antenna_ball: `sphere(0.042) | mat("amber", ${AMBER})`,
  upper_arm: `revolve(${pts(capsule(0.115, 0.04, 0.047, 3))}, segs=24) | rot(180, 0, 0) | mat("cream", ${CREAM})`,
  forearm: `revolve(${pts(capsule(0.085, 0.04, 0.043, 3))}, segs=24) | rot(180, 0, 0) | mat("cream", ${CREAM})`,
  mitten: `sphere(0.062) | scale(0.86, 1, 1.08) | add(sphere(0.026) | move(0, -0.052, 0.02)) | move(0, 0, -0.045) | mat("teal", ${TEAL})`,
  thigh: `revolve(${pts(capsule(0.12, 0.056, 0.064, 3))}, segs=24) | rot(180, 0, 0) | mat("cream", ${CREAM})`,
  shin: `revolve(${pts(capsule(0.1, 0.052, 0.056, 3))}, segs=24) | rot(180, 0, 0) | mat("cream", ${CREAM})`,
  // boot: pivot at the ankle, sole 0.085 below it, toe towards -Y
  boot: `revolve(${pts(egg(0.085, 0.2, 0.4, 14, 1.5))}, segs=32) | move(0, 0, -0.07) | intersect(box(1, 1, 0.5, z0=0)) | scale(1, 1.55, 1) | move(0, -0.045, -0.085) | mat("teal", ${TEAL})`,
  tail: `revolve(${pts(paddle(0.26, [[0, 0.05], [0.6, 0.038], [1, 0.03]], 14))}, segs=20) | mat("cream", ${CREAM})`,
  tail_ball: `sphere(0.06) | mat("teal", ${TEAL})`,
  scarf: `torus(0.125, 0.05, segs=36) | scale(1, 0.95, 0.9) | mat("mustard", ${MUSTARD})`,
  scarf_end: `revolve(${pts(paddle(0.24, [[0, 0.04], [0.7, 0.05], [1, 0.045]], 12))}, segs=16) | scale(1, 0.24, 1) | rot(180, 0, 0) | mat("mustard", ${MUSTARD})`,
};

const source = Object.entries(parts).map(([name, expr]) => `${name} = ${expr}`).join('\n') + '\n';
writeFileSync(join(here, 'character.forma'), '# Generated by build.mjs — the Lantern Keeper, one part per joint (Z-up, faces -Y)\n' + source);

const forma = await loadForma();
const session = forma.createSession();
const obs = session.eval(source, { strict: true });
if (!obs.ok) { console.error(obs.text); process.exit(1); }

const outDir = join(here, '../assets/parts');
mkdirSync(outDir, { recursive: true });
let bytes = 0;
for (const name of Object.keys(parts)) {
  const inv = session.invariants(name);
  const glb = session.exportBytes('glb', { part: name });
  writeFileSync(join(outDir, name + '.glb'), glb);
  bytes += glb.length;
  console.log(`${name.padEnd(13)} V=${String(inv.verts).padStart(5)} F=${String(inv.faces).padStart(5)} ${inv.watertight ? 'watertight' : 'OPEN'} nm=${inv.non_manifold_edges} ${(glb.length / 1024).toFixed(1)} KB`);
  if (!inv.watertight || inv.non_manifold_edges) process.exitCode = 1;
}
console.log(`${Object.keys(parts).length} parts, ${(bytes / 1024).toFixed(0)} KB, eval ${obs.elapsed_ms} ms`);
