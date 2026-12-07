// Builds the Leaf Kit's body parts with Forma (https://github.com/wrong-nebula/forma).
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

// Forma materials only label the parts; the toon colours are set in ../js/rig.js from the concept sheet.
const M = (name) => `mat("${name}", color=(0.8, 0.8, 0.8), metallic=0.0, roughness=0.9)`;
const EAR = [[0, 0.1], [0.28, 0.118], [0.62, 0.08], [1, 0.012]];
const TAIL = [[0, 0.065], [0.45, 0.125], [0.8, 0.11], [1, 0.06]];

// Every part hangs "down" (-Z) or stands "up" (+Z) from its pivot at the origin.
// Sizes are measured off the concept sheet (model/concept.jpg) at 1 px = 1.69 mm: head top at 0.78 m.
const parts = {
  // one big egg, pivot at the hips (0.19 m up); it hides the legs down to the paws
  body: `revolve(${pts(egg(0.285, 0.6, 0.43, 22, 1.3))}, segs=48) | move(0, 0, -0.13) | ${M('orange')}`,
  // cream belly and chest ruff: a tall ellipsoid that breaks through the front of the egg, and a wider one under the chin
  belly: `sphere(0.25) | scale(0.92, 1.0, 1.16) | move(0, -0.075, 0.15) | add(sphere(0.2) | scale(1.08, 1.0, 0.5) | move(0, -0.115, 0.31)) | ${M('cream')}`,
  // wide, low head; pivot at the neck, centre 0.1 above it
  head: `sphere(0.25) | scale(1.02, 0.97, 0.74) | move(0, 0, 0.1) | ${M('orange')}`,
  // cream lower face plus the little muzzle
  mask: `sphere(0.2) | scale(1.14, 0.86, 0.36) | move(0, -0.065, 0.012) | add(sphere(0.062) | scale(1.15, 1, 0.8) | move(0, -0.2, 0.088)) | ${M('cream')}`,
  eye: `sphere(0.015) | scale(1, 0.5, 1.12) | ${M('ink')}`,
  glint: `sphere(0.004) | scale(1, 0.5, 1) | ${M('white')}`,
  nose: `sphere(0.014) | scale(1.25, 0.8, 0.8) | ${M('ink')}`,
  smile: `torus(0.02, 0.0035, segs=24) | rot(90, 0, 0) | intersect(box(0.1, 0.1, 0.05, z0=-0.05)) | ${M('ink')}`,
  // one fur tuft; the rig fans three of them out of each cheek
  tuft: `cone(0.055, 0.003, 0.12, segs=20) | scale(1, 0.6, 1) | ${M('orange')}`,
  // tall triangular ears, modelled straight up; cream inside, dark tip sleeve
  ear: `revolve(${pts(paddle(0.36, EAR, 20))}, segs=28) | scale(1, 0.62, 1) | ${M('orange')}`,
  ear_tip: `revolve(${pts(paddle(0.363, EAR, 10, { from: 0.6, grow: 0.004 }))}, segs=28) | scale(1, 0.62, 1) | ${M('brown')}`,
  ear_in: `revolve(${pts(paddle(0.235, [[0, 0.07], [0.3, 0.085], [1, 0.008]], 14))}, segs=24) | scale(1, 0.5, 1) | move(0, -0.036, 0.03) | ${M('cream')}`,
  // the leaf: stem first, then the blade, lying along +Z
  leaf: `revolve(${pts(paddle(0.25, [[0, 0.004], [0.13, 0.005], [0.2, 0.03], [0.5, 0.05], [0.85, 0.03], [1, 0.003]], 22))}, segs=20) | scale(1, 0.13, 1) | ${M('leaf')}`,
  upper_arm: `revolve(${pts(capsule(0.08, 0.042, 0.046, 3))}, segs=24) | rot(180, 0, 0) | ${M('orange')}`,
  forearm: `revolve(${pts(capsule(0.06, 0.04, 0.043, 3))}, segs=24) | rot(180, 0, 0) | ${M('orange')}`,
  paw: `revolve(${pts(egg(0.043, 0.085, 0.45, 16, 1.5))}, segs=28) | move(0, 0, -0.07) | ${M('brown')}`,
  thigh: `revolve(${pts(capsule(0.09, 0.05, 0.055, 3))}, segs=24) | rot(180, 0, 0) | ${M('orange')}`,
  shin: `revolve(${pts(capsule(0.08, 0.045, 0.05, 3))}, segs=24) | rot(180, 0, 0) | ${M('orange')}`,
  // hind paw: pivot at the ankle, sole 0.05 below it, toes towards -Y
  foot: `sphere(0.056) | scale(1, 1.35, 1.05) | move(0, -0.022, 0.012) | intersect(box(1, 1, 0.5, z0=0)) | move(0, 0, -0.05) | ${M('brown')}`,
  // big brush, modelled straight; cream sleeve over the outer part
  tail: `revolve(${pts(paddle(0.46, TAIL, 24, { round: 0.2 }))}, segs=32) | ${M('orange')}`,
  tail_tip: `revolve(${pts(paddle(0.464, TAIL, 14, { from: 0.56, grow: 0.004, round: 0.2 }))}, segs=32) | ${M('cream')}`,
};

const source = Object.entries(parts).map(([name, expr]) => `${name} = ${expr}`).join('\n') + '\n';
writeFileSync(join(here, 'character.forma'), '# Generated by build.mjs — the Leaf Kit, one part per joint (Z-up, faces -Y)\n' + source);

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
