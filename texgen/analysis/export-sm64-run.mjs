// Extract only the running motion from a local Jumpman Mario GLB, never its meshes/textures.
// Usage: node texgen/analysis/export-sm64-run.mjs /path/to/mario_geo.glb
import fs from 'node:fs';
import * as T from '../vendor/three.module.js';

const b = fs.readFileSync(process.argv[2]), length = b.readUInt32LE(12);
if (b.readUInt32LE(0) !== 0x46546c67) throw Error('Expected a GLB');
const doc = JSON.parse(b.subarray(20, 20 + length)), bin = b.subarray(28 + length);
const clip = doc.animations.find((a) => a.name === 'anim_72');
if (!clip) throw Error('Missing SM64 running animation 0x72');
function accessor(i) {
  const a = doc.accessors[i], v = doc.bufferViews[a.bufferView], size = { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type];
  if (a.componentType !== 5126 || !size) throw Error('Expected float animation accessor');
  return Array.from({ length: a.count }, (_, r) => Array.from({ length: size }, (_, c) => bin.readFloatLE((v.byteOffset || 0) + (a.byteOffset || 0) + r * (v.byteStride || size * 4) + c * 4)));
}
const nodes = doc.nodes.map((n) => {
  const o = new T.Object3D(); o.position.fromArray(n.translation || [0, 0, 0]);
  o.quaternion.fromArray(n.rotation || [0, 0, 0, 1]); o.scale.fromArray(n.scale || [1, 1, 1]); return o;
});
doc.nodes.forEach((n, i) => (n.children || []).forEach((c) => nodes[i].add(nodes[c])));
const jointIds = clip.channels.filter((c) => c.target.path === 'rotation').map((c) => c.target.node);
if (jointIds.length !== 20) throw Error('Expected the complete 20-joint Mario rig');
// Source left is +X, which Texgen calls R. The two zero-length shoulder/hip
// joints are included by evaluating the complete hierarchy before retargeting.
const joints = { hips: 1, chest: 2, head: 3, armR: 5, foreR: 6, handR: 7, armL: 9, foreL: 10, handL: 11, thighR: 13, shinR: 14, footR: 15, thighL: 17, shinL: 18, footL: 19 };
const channels = clip.channels.map((c) => ({ ...c, values: accessor(clip.samplers[c.sampler].output) }));
const frames = accessor(clip.samplers[0].input).length;
if (frames !== 72 || clip.extras?.loop === false) throw Error('Unexpected run clock');
const rotations = Object.fromEntries(Object.keys(joints).map((n) => [n, []])), height = [];
for (let f = 0; f < frames; f++) {
  for (const c of channels) nodes[c.target.node][c.target.path === 'rotation' ? 'quaternion' : 'position'].fromArray(c.values[f]);
  nodes.filter((o) => !o.parent).forEach((o) => o.updateMatrixWorld(true));
  height.push(nodes[jointIds[1]].getWorldPosition(new T.Vector3()).y);
  for (const [name, index] of Object.entries(joints)) rotations[name].push(...nodes[jointIds[index]].getWorldQuaternion(new T.Quaternion()).toArray());
}
const round = (a) => a.map((n) => +n.toFixed(7));
const result = { source: 'Super Mario 64 / MARIO_ANIM_RUNNING (0x72), Jumpman GLB export', frames, fps: 30, loopStart: 0,
  legLength: 0.39, neutralHipHeight: 0.4575, height: round(height), rotations: Object.fromEntries(Object.entries(rotations).map(([n, a]) => [n, round(a)])) };
const output = new URL('../motion/sm64-run-data.js', import.meta.url);
fs.mkdirSync(new URL('../motion/', import.meta.url), { recursive: true });
fs.writeFileSync(output, '// Original SM64 running keyframes, transformed to world-space joint rotations.\n// Motion: Nintendo. Extraction: analysis/export-sm64-run.mjs. No model or texture data.\nexport const SM64_RUN = ' + JSON.stringify(result) + ';\n');
console.log(`Extracted ${frames} frames, ${Object.keys(joints).length} joints to ${output.pathname}`);
