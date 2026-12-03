// Builds the Lantern Keeper's body parts with Forma (https://github.com/wrong-nebula/forma).
//
//   node model/build.mjs /path/to/forma        (a clone of the forma repo, or node_modules/forma-3d)
//
// Each part is modelled around its own joint: the origin of a part is the pivot it rotates about,
// and the rig in ../js/rig.js only has to say where each pivot sits on its parent.
// Forma is Z-up; the character faces -Y (which becomes +Z in the exported glTF).
// Shapes and colours are fitted to model/concept.jpg, the turnaround sheet generated on Higgsfield.
// Output: model/character.forma (the generated Forma-Pipe source), assets/parts/*.glb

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
// `from` starts part-way along (for a tip that sleeves the end), `grow` fattens it, `blunt` squares the ends off,
// `round` domes the last fraction of the length.
function paddle(len, stops, n = 16, { from = 0, grow = 0, blunt = 0, round = 0 } = {}) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = from + (1 - from) * (i / n);
    let k = 0; while (k < stops.length - 2 && t > stops[k + 1][0]) k++;
    const [t0, r0] = stops[k], [t1, r1] = stops[k + 1];
    const s = Math.min(1, Math.max(0, (t - t0) / (t1 - t0)));
    const e = s * s * (3 - 2 * s);
    const dome = round && t > 1 - round ? Math.sqrt(Math.max(0, 1 - ((t - 1 + round) / round) ** 2)) : 1;
    out.push([i === 0 || i === n ? 0 : (r0 + (r1 - r0) * e + grow) * dome, t * len]);
  }
  if (blunt) { out[1][1] = out[0][1] + blunt; out[n - 1][1] = out[n][1] - blunt; }
  return out;
}

// Colours sampled from the concept sheet (model/concept.jpg), as linear RGB.
const CREAM = 'color=(0.92, 0.79, 0.62), metallic=0.0, roughness=0.7';
const TEAL = 'color=(0.075, 0.26, 0.22), metallic=0.0, roughness=0.62';
const MUSTARD = 'color=(0.72, 0.35, 0.025), metallic=0.0, roughness=0.9';
const INK = 'color=(0.012, 0.012, 0.016), metallic=0.1, roughness=0.1';
const AMBER = 'color=(1.0, 0.42, 0.05), metallic=0.0, roughness=0.3';

// Every part hangs "down" (-Z) or stands "up" (+Z) from its pivot at the origin.
// Sizes are measured off the concept sheet at 1 px = 1.575 mm (head top at 1.03 m).
const EAR = [[0, 0.04], [0.22, 0.058], [0.7, 0.07], [1, 0.074]];
const parts = {
  // round pear body, pivot at the hips; the belly hangs below the hip joints and hides them
  body: `revolve(${pts(egg(0.176, 0.45, 0.3, 20, 1.3))}, segs=40) | move(0, 0, -0.092) | mat("cream", ${CREAM})`,
  // big, nearly spherical head, a touch deeper than it is wide; pivot at the neck
  head: `revolve(${pts(egg(0.237, 0.435, 0.5, 20, 1.22))}, segs=48) | move(0, 0, -0.03) | scale(1, 1.03, 1) | mat("cream", ${CREAM})`,
  eye: `sphere(0.034) | scale(1, 0.5, 1.42) | mat("ink", ${INK})`,
  glint: `sphere(0.009) | scale(1, 0.5, 1.25) | mat("white", color=(1,1,1), metallic=0.0, roughness=0.2)`,
  // a flat little bean of a nose
  nose: `sphere(0.028) | scale(1, 0.95, 0.62) | mat("teal", ${TEAL})`,
  // long lop ears: modelled straight, the rig drapes them over the head
  ear: `revolve(${pts(paddle(0.6, EAR, 26, { round: 0.14 }))}, segs=32) | scale(1, 0.9, 1) | mat("cream", ${CREAM})`,
  // the teal tip is a thin sleeve over the last third of the same profile
  ear_tip: `revolve(${pts(paddle(0.603, EAR, 14, { from: 0.66, grow: 0.003, round: 0.14 }))}, segs=32) | scale(1, 0.9, 1) | mat("teal", ${TEAL})`,
  antenna: `revolve(${pts(capsule(0.12, 0.018, 0.012, 8, 3))}, segs=12) | mat("cream", ${CREAM})`,
  antenna_ball: `sphere(0.052) | mat("amber", ${AMBER})`,
  upper_arm: `revolve(${pts(capsule(0.095, 0.036, 0.042, 3))}, segs=24) | rot(180, 0, 0) | mat("cream", ${CREAM})`,
  forearm: `revolve(${pts(capsule(0.07, 0.037, 0.04, 3))}, segs=24) | rot(180, 0, 0) | mat("cream", ${CREAM})`,
  mitten: `revolve(${pts(egg(0.054, 0.135, 0.42, 22, 1.5))}, segs=36) | scale(1, 0.9, 1) | move(0, 0, -0.105) | mat("teal", ${TEAL})`,
  thigh: `revolve(${pts(capsule(0.12, 0.052, 0.058, 3))}, segs=24) | rot(180, 0, 0) | mat("cream", ${CREAM})`,
  shin: `revolve(${pts(capsule(0.1, 0.05, 0.054, 3))}, segs=24) | rot(180, 0, 0) | mat("cream", ${CREAM})`,
  // rain boot: an upright cuff with a round toe pushed out in front (-Y); pivot at the ankle, sole 0.085 below
  boot: `revolve([(0,0), (0.076,0), (0.084,0.012), (0.086,0.06), (0.084,0.128), (0.074,0.142), (0,0.142)], segs=32) | add(sphere(0.086) | scale(0.99, 1.2, 0.82) | move(0, -0.058, 0.022) | intersect(box(1, 1, 0.5, z0=0))) | move(0, 0, -0.085) | mat("teal", ${TEAL})`,
  tail: `revolve(${pts(paddle(0.2, [[0, 0.03], [0.4, 0.02], [1, 0.017]], 14))}, segs=16) | mat("cream", ${CREAM})`,
  tail_ball: `sphere(0.052) | mat("teal", ${TEAL})`,
  scarf: `torus(0.132, 0.05, segs=36) | scale(1, 1, 0.95) | mat("mustard", ${MUSTARD})`,
  scarf_end: `revolve(${pts(paddle(0.25, [[0, 0.066], [1, 0.069]], 12, { blunt: 0.006 }))}, segs=28) | scale(1, 0.4, 1) | rot(180, 0, 0) | mat("mustard", ${MUSTARD})`,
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
