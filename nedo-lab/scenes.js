import {
  prepareShellMesh,
  prepareTetMesh,
  loadTetMesh,
} from "./vendor/runtime.js";
import { Geometry } from "./render.js";
export function scarfMesh(resolution = 1) {
  const cols = resolution === 2 ? 23 : 15,
    rows = resolution === 2 ? 39 : 25,
    p = [],
    faces = [];
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      p.push(
        0.23 + (x / (cols - 1) - 0.5) * 0.3,
        0.94 - (y / (rows - 1)) * 0.6,
        0.1,
      );
    }
  for (let y = 0; y < rows - 1; y++)
    for (let x = 0; x < cols - 1; x++) {
      let a = y * cols + x;
      faces.push(a, a + cols, a + 1, a + 1, a + cols, a + cols + 1);
    }
  return {
    scene: "scarf",
    ...prepareShellMesh(new Float32Array(p), new Uint32Array(faces), 0.001),
    anchor: Math.floor(cols / 2),
  };
}
export async function ballMesh() {
  const mesh = await loadTetMesh("./assets/ball.nedo");
  return prepareTetMesh(mesh);
}
export function topVertex(mesh) {
  let index = 0;
  for (let i = 1; i < mesh.vertexCount; i++)
    if (mesh.restPositions[i * 3 + 1] > mesh.restPositions[index * 3 + 1])
      index = i;
  return index;
}
export function point(mesh, i) {
  return Array.from(mesh.restPositions.subarray(i * 3, i * 3 + 3));
}
export const targets = [
  [-0.48, 0.34],
  [0.47, -0.29],
  [0.42, 0.42],
];
const ink = [0.15, 0.22, 0.26],
  white = [0.87, 0.87, 0.8],
  orange = [0.94, 0.38, 0.16],
  metal = [0.34, 0.43, 0.45],
  dark = [0.08, 0.13, 0.16],
  glow = [0.63, 0.95, 0.83, 1];
export function geometry({ mode, time, hand, centroid, goal, score, held }) {
  const g = new Geometry();
  g.box([0, -0.055, 0], [2.7, 0.09, 2.3], [0.76, 0.78, 0.73]);
  g.box([0, -0.008, 0], [2.64, 0.016, 2.24], [0.87, 0.88, 0.83]);
  for (let i = -6; i <= 6; i++) {
    g.box([i * 0.2, 0.001, 0], [0.0015, 0.001, 2.2], [0.77, 0.8, 0.75, 1]);
    g.box([0, 0.001, i * 0.1667], [2.6, 0.001, 0.0015], [0.77, 0.8, 0.75, 1]);
  }
  // Soft contact shadow: visual only. The ground in the solver is y=0.
  if (centroid) {
    const fade = Math.min(0.92, 0.76 + centroid[1] * 0.17);
    g.sphere(
      [centroid[0], 0.004, centroid[2]],
      [0.18, 0.001, 0.16],
      [fade * 0.87, fade * 0.88, fade * 0.83, 1],
      32,
      2,
    );
  }
  if (mode === "game") {
    targets.forEach(([x, z], i) => {
      g.ring(
        x,
        z,
        0.21,
        i === goal ? [0.22, 0.64, 0.51, 1] : [0.64, 0.69, 0.64, 1],
        i === goal ? 0.018 : 0.007,
      );
      if (i < score) g.ring(x, z, 0.17, [0.22, 0.64, 0.51, 1], 0.04);
    });
  } else {
    g.ring(-0.4, 0, 0.34, [0.71, 0.74, 0.7, 1], 0.008);
  }
  // Fixed feet and a two-link reaching arm; the root never follows the cloth.
  const root =
    mode === "game" ? [hand[0] - 0.29, 0, hand[2] - 0.05] : [-0.38, 0, -0.09];
  const bob = mode === "lab" ? Math.sin(time * 2) * 0.006 : 0;
  const at = (x, y, z) => [root[0] + x, y, root[2] + z];
  if (mode === "game") {
    g.box(at(0, 0.045, 0), [0.25, 0.09, 0.24], ink);
    for (let x of [-0.13, 0.13])
      for (let z of [-0.08, 0.08])
        g.sphere(at(x, 0.045, z), [0.035, 0.04, 0.04], dark, 8, 6);
  } else
    for (let x of [-0.09, 0.09]) {
      g.box(at(x, 0.035, 0.04), [0.115, 0.07, 0.2], ink);
      g.rod(at(x, 0.08, 0), at(x, 0.29, 0), 0.035, metal);
      g.sphere(at(x, 0.29, 0), [0.05, 0.05, 0.05], orange);
    }
  const hip = mode === "game" ? 0.13 : 0.32,
    shoulderY = hip + 0.33 + bob;
  g.box(at(0, hip + 0.13, 0), [0.25, 0.29, 0.15], white);
  g.box(at(0, hip + 0.15, 0.081), [0.16, 0.13, 0.012], ink);
  g.box(at(0, hip + 0.15, 0.09), [0.09, 0.018, 0.009], glow);
  g.rod(at(0, hip + 0.27, 0), at(0, hip + 0.34, 0), 0.035, metal);
  g.box(at(0, hip + 0.405, 0), [0.22, 0.15, 0.18], white);
  g.box(at(0, hip + 0.42, 0.095), [0.18, 0.06, 0.01], ink);
  for (let x of [-0.046, 0.046])
    g.box(at(x, hip + 0.425, 0.103), [0.021, 0.016, 0.006], glow);
  g.rod(at(0.06, hip + 0.48, 0), at(0.075, hip + 0.55, 0), 0.007, metal);
  g.sphere(at(0.075, hip + 0.56, 0), [0.018, 0.018, 0.018], orange, 8, 6);
  const shoulder = at(0.155, shoulderY, 0),
    elbow = [
      (shoulder[0] + hand[0]) * 0.5 + 0.03,
      Math.min(shoulderY, hand[1]) - 0.1,
      (shoulder[2] + hand[2]) * 0.5,
    ];
  for (const [a, b] of [
    [shoulder, elbow],
    [elbow, hand],
  ])
    g.rod(a, b, 0.027, white);
  for (const p of [shoulder, elbow, hand])
    g.sphere(p, [0.038, 0.038, 0.038], metal, 10, 6);
  const left = at(-0.16, shoulderY, 0),
    leftElbow = at(-0.23, shoulderY - 0.14, 0.01),
    leftHand = at(-0.19, shoulderY - 0.27, 0.07);
  g.rod(left, leftElbow, 0.026, white);
  g.rod(leftElbow, leftHand, 0.026, white);
  g.sphere(leftElbow, [0.033, 0.033, 0.033], metal);
  g.sphere(leftHand, [0.037, 0.037, 0.037], orange);
  const gap = held ? 0.024 : 0.049;
  for (let sign of [-1, 1]) {
    g.box(
      [hand[0] + sign * gap, hand[1] - 0.035, hand[2]],
      [0.018, 0.07, 0.034],
      orange,
    );
  }
  return g;
}
