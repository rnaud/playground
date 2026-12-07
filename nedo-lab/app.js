import { getGPU, loadWeights } from "./vendor/runtime.js";
import { NedoSolver } from "./vendor/solver.js";
import { Renderer } from "./render.js";
import {
  scarfMesh,
  ballMesh,
  topVertex,
  point,
  geometry,
  targets,
} from "./scenes.js";
const $ = (id) => document.getElementById(id),
  clamp = (x, a, b) => Math.max(a, Math.min(b, x));
let gpu,
  weights,
  renderer,
  solver,
  mode = "lab",
  busy = true,
  paused = false,
  failed = false,
  frameActive = false,
  benchmarking = false;
let hand = [0.23, 0.94, 0.1],
  desired = [...hand],
  centroid = [0.23, 0.64, 0.1],
  held = true,
  score = 0,
  settle = 0,
  positions = null;
let motionTime = 0,
  last = performance.now(),
  accumulator = 0,
  windowStart = last,
  frames = 0,
  simWindow = 0,
  costSum = 0,
  costSteps = 0;
let latestBenchmark = null,
  lastRead = 0,
  readPending = false,
  readPromise = Promise.resolve(),
  generation = 0,
  manualStep = false;
const keys = new Set(),
  touch = new Set();
function status(title, detail, error = false) {
  $("loading").hidden = false;
  $("load-title").textContent = title;
  $("load-detail").textContent = detail;
  $("retry").hidden = !error;
  document.querySelector(".loader").hidden = error;
}
function fail(error) {
  console.error(error);
  failed = true;
  busy = false;
  status(
    "The GPU session could not start.",
    String(error.message || error) +
      " Use a WebGPU-capable browser on HTTPS or localhost.",
    true,
  );
  $("backend").textContent = "WEBGPU UNAVAILABLE";
  controls(false);
}
function controls(enabled) {
  for (const id of [
    "pause",
    "reset",
    "benchmark",
    "iterations",
    "density",
    "damping",
    "physics-rate",
    "motion",
    "grip",
  ])
    $(id).disabled = !enabled;
  $("step").disabled = !enabled || !paused;
  document
    .querySelectorAll("[data-scene]")
    .forEach((b) => (b.disabled = !enabled));
}
function resetStats() {
  last = performance.now();
  windowStart = last;
  frames = 0;
  simWindow = 0;
  costSum = 0;
  costSteps = 0;
  accumulator = 0;
}
function attach(index, target) {
  solver.grab.active = true;
  solver.grab.vertex = index;
  solver.grab.stiffness = mode === "lab" ? 90 : 180;
  solver.grab.radius = mode === "lab" ? 0.055 : 0.11;
  solver.grab.target = [...target];
  solver.uploadUniforms();
  held = true;
  $("grip").textContent = "Release parcel";
}
function resetState() {
  solver.reset();
  solver.previousInspectionTime = 0;
  score = 0;
  settle = 0;
  motionTime = 0;
  positions = null;
  lastRead = 0;
  generation++;
  if (mode === "lab") {
    hand = point(solver.mesh, solver.mesh.anchor);
    attach(solver.mesh.anchor, hand);
    centroid = [0.23, 0.64, 0.1];
  } else {
    const i = topVertex(solver.mesh);
    hand = point(solver.mesh, i);
    attach(i, hand);
    centroid = [0, 0.38, 0];
  }
  desired = [...hand];
  $("score").textContent = "00 / 03";
  $("mission").textContent =
    "Carry the parcel to the green ring, lower it, then release.";
  resetStats();
}
async function switchScene(next) {
  if (busy || benchmarking) return;
  busy = true;
  controls(false);
  status("Preparing the material…", "Compiling the solver for this scene.");
  try {
    await waitForFrame();
    await readPromise;
    await gpu.device.queue.onSubmittedWorkDone();
    solver?.destroy();
    mode = next;
    latestBenchmark = null;
    $("bench-results").replaceChildren();
    $("export").hidden = true;
    $("bench-status").textContent =
      "Resets this scene. Measures completed solver work, including CPU submission and GPU queue wait. Rendering is excluded.";
    const mesh =
      mode === "lab" ? scarfMesh(Number($("density").value)) : await ballMesh();
    solver = await NedoSolver.create(gpu.device, mesh, weights, {
      iterations: Number($("iterations").value),
      damping: $("damping").value,
      youngModulus: 100000,
      timestep: 1 / Number($("physics-rate").value),
    });
    renderer.setSolver(solver);
    resetState();
    updateSceneUI();
    $("loading").hidden = true;
    busy = false;
    controls(true);
  } catch (e) {
    fail(e);
  }
}
function updateSceneUI() {
  const game = mode === "game";
  document
    .querySelectorAll("[data-scene]")
    .forEach((b) =>
      b.setAttribute("aria-pressed", String(b.dataset.scene === mode)),
    );
  $("scene-number").textContent = game ? "02" : "01";
  $("scene-label").textContent = game
    ? "RIGID CARRIER + NEURAL SOFT BODY"
    : "KINEMATIC ROBOT + NEURAL CLOTH";
  $("scene-title").textContent = game
    ? "Handle with a little care."
    : "A wave, with a little lag.";
  $("panel-title").textContent = game
    ? "Three gentle landings."
    : "Motion meets material.";
  $("description").textContent = game
    ? "Carry the jelly parcel to each green ring. Lower, release, and let it settle. Its landing and shape come from the simulated mesh."
    : "The robot follows an authored wave. A cloth pennant follows the robot’s hand through a spring attachment; NeDO solves every fold.";
  $("scope").textContent = game
    ? "The carrier is kinematic. Grip is a spring force; the parcel’s deformation, inertia and floor contact use NeDO."
    : "Robot = kinematic rigid parts. Cloth = NeDO. This is one-way coupling, not a rigid-body dynamics solver.";
  $("game-controls").hidden = !game;
  $("game-hud").hidden = !game;
  $("mobile-controls").hidden = !game;
  $("lab-controls").hidden = game;
  $("hint").textContent = game
    ? "WASD move · ↑↓ height · Space grip"
    : "Drag to orbit · scroll to zoom";
  $("mesh-info").textContent =
    `${solver.mesh.vertexCount.toLocaleString()} vertices / ${game ? solver.mesh.tetCount.toLocaleString() + " tets" : solver.mesh.surfaceFaceCount + " triangles"} / 113,574 weights`;
  renderer.yaw = 0.48;
  renderer.elevation = 0.42;
  renderer.distance = matchMedia("(max-width:740px)").matches ? 4.2 : 3.45;
  renderer.target = [0, 0.42, 0];
}
async function boot() {
  try {
    gpu = await getGPU();
    gpu.device.addEventListener("uncapturederror", (e) => fail(e.error));
    gpu.device.lost.then((info) =>
      fail(
        new Error(
          `GPU device lost: ${info.message || info.reason}. Reload to recover.`,
        ),
      ),
    );
    weights = await loadWeights("./assets/weights.nedo");
    renderer = await Renderer.create($("scene"), gpu.device);
    $("backend").textContent =
      `WEBGPU / ${gpu.useF16 ? "FP16" : "FP32"} / ${gpu.adapterLabel}`;
    busy = false;
    await switchScene(
      new URLSearchParams(location.search).get("scene") === "game"
        ? "game"
        : "lab",
    );
    requestAnimationFrame(frame);
  } catch (e) {
    fail(e);
  }
}
function waitForFrame() {
  return new Promise((resolve) => {
    function poll() {
      frameActive ? setTimeout(poll, 10) : resolve();
    }
    poll();
  });
}
function updateHand(dt) {
  if (mode === "lab") {
    motionTime += dt;
    const motion = $("motion").value,
      t = motionTime;
    const target =
      motion === "circle"
        ? [
            0.23 + Math.sin(t * 2) * 0.17,
            0.88 + Math.cos(t * 2) * 0.12,
            0.1 + Math.sin(t * 2) * 0.1,
          ]
        : motion === "wave"
          ? [
              0.23 + Math.sin(t * 2.4) * 0.17,
              0.94 + Math.sin(t * 4.8) * 0.035,
              0.1 + Math.sin(t * 1.2) * 0.06,
            ]
          : [0.23, 0.94, 0.1];
    hand = hand.map((x, i) => x + (target[i] - x) * Math.min(1, dt * 12));
  } else {
    const down = (...codes) => codes.some((c) => keys.has(c) || touch.has(c)),
      speed = 0.42;
    desired[0] +=
      dt * speed * (Number(down("KeyD", "x+")) - Number(down("KeyA", "x-")));
    desired[2] +=
      dt * speed * (Number(down("KeyS", "z+")) - Number(down("KeyW", "z-")));
    desired[1] +=
      dt *
      0.36 *
      (Number(down("ArrowUp", "y+")) - Number(down("ArrowDown", "y-")));
    desired[0] = clamp(desired[0], -0.75, 0.75);
    desired[2] = clamp(desired[2], -0.7, 0.7);
    desired[1] = clamp(desired[1], 0.16, 0.98);
    hand = hand.map((x, i) => x + (desired[i] - x) * Math.min(1, dt * 18));
  }
  if (held) solver.setGrabTarget(...hand);
}
function toggleGrip() {
  if (mode !== "game" || busy || benchmarking || failed || score === 3) return;
  if (held) {
    held = false;
    solver.grab.active = false;
    solver.uploadUniforms();
    $("grip").textContent = "Grip parcel";
    settle = 0;
    return;
  }
  if (!positions) {
    $("mission").textContent =
      "Wait a moment for the parcel position, then grip.";
    return;
  }
  let index = -1,
    distance = 0.23;
  for (let i = 0; i < positions.length / 3; i++) {
    const d = Math.hypot(
      positions[i * 3] - hand[0],
      positions[i * 3 + 1] - hand[1],
      positions[i * 3 + 2] - hand[2],
    );
    if (d < distance) {
      distance = d;
      index = i;
    }
  }
  if (index < 0) {
    $("mission").textContent =
      "Move the gripper closer to the parcel before gripping.";
    return;
  }
  attach(index, hand);
  $("mission").textContent =
    "Carry it to the green ring and release close to the table.";
}
function inspectPositions(p, dt) {
  positions = p;
  let x = 0,
    y = 0,
    z = 0,
    maxY = -Infinity,
    minY = Infinity;
  for (let i = 0; i < p.length; i += 3) {
    if (!Number.isFinite(p[i] + p[i + 1] + p[i + 2]))
      throw new Error(
        "The solver produced a non-finite position. Reset the experiment.",
      );
    x += p[i];
    y += p[i + 1];
    z += p[i + 2];
    minY = Math.min(minY, p[i + 1]);
    maxY = Math.max(maxY, p[i + 1]);
  }
  centroid = [x / (p.length / 3), y / (p.length / 3), z / (p.length / 3)];
  if (minY < -0.45) {
    $("mission").textContent =
      "Parcel left the work surface. Reset to try again.";
  }
  if (mode === "game" && score < 3) {
    const [tx, tz] = targets[score],
      inside = Math.hypot(centroid[0] - tx, centroid[2] - tz) < 0.135;
    settle =
      !held &&
      inside &&
      minY < 0.018 &&
      maxY < 0.42 &&
      solver.diagnostics.maxSpeed < 0.35
        ? settle + dt
        : 0;
    if (settle > 0.45) {
      score++;
      settle = 0;
      $("score").textContent = `0${score} / 03`;
      $("mission").textContent =
        score === 3
          ? "Delivered. Three soft landings. Nicely handled."
          : "Delivered! Grip the parcel and carry it to the next green ring.";
      if (score === 3) $("grip").textContent = "All parcels delivered ✓";
    }
  }
}
async function frame(now) {
  requestAnimationFrame(frame);
  if (frameActive || busy || failed || benchmarking || document.hidden) {
    last = now;
    return;
  }
  frameActive = true;
  try {
    const realDt = Math.min(0.05, (now - last) / 1000);
    last = now;
    accumulator = paused ? 0 : Math.min(0.05, accumulator + realDt);
    const n = manualStep
      ? 1
      : Math.min(5, Math.floor(accumulator / solver.params.timestep));
    manualStep = false;
    if (n > 0) {
      if (!paused) accumulator -= n * solver.params.timestep;
      updateHand(n * solver.params.timestep);
      const start = performance.now();
      const result = solver.advanceSteps(
        n * solver.params.iterations,
        n,
        solver.stepCount % 30 < n,
      );
      await gpu.device.queue.onSubmittedWorkDone();
      costSum += performance.now() - start;
      costSteps += result.stepsCompleted;
      simWindow += result.stepsCompleted * solver.params.timestep;
    }
    if (!readPending && performance.now() - lastRead > 120) {
      lastRead = performance.now();
      readPending = true;
      const token = generation,
        s = solver;
      readPromise = s
        .readPositions()
        .then((p) => {
          if (token === generation)
            inspectPositions(
              p,
              Math.max(
                0,
                s.stepCount * s.params.timestep -
                  (s.previousInspectionTime || 0),
              ),
            );
          s.previousInspectionTime = s.stepCount * s.params.timestep;
        })
        .catch(fail)
        .finally(() => (readPending = false));
    }
    renderer.render(
      geometry({
        mode,
        time: motionTime,
        hand,
        centroid,
        goal: Math.min(score, 2),
        score,
        held,
      }),
    );
    frames++;
    const elapsed = (performance.now() - windowStart) / 1000;
    if (elapsed > 0.65) {
      $("fps").innerHTML =
        `${(frames / elapsed).toFixed(0)}<small> fps</small>`;
      $("speed").innerHTML =
        `${(simWindow / elapsed).toFixed(2)}<small> ×</small>`;
      $("cost").innerHTML = costSteps
        ? `${(costSum / costSteps).toFixed(2)}<small> ms</small>`
        : "—";
      frames = 0;
      simWindow = 0;
      costSum = 0;
      costSteps = 0;
      windowStart = performance.now();
    }
    $("sim-time").innerHTML =
      `${(solver.stepCount * solver.params.timestep).toFixed(2)}<small> s</small>`;
    const d = solver.diagnostics;
    $("contacts").textContent =
      d.vtOverflow || d.eeOverflow
        ? "Contact buffer overflow"
        : `${d.vtPairs} VT · ${d.eePairs} EE · ${d.invertedTets} inverted`;
  } catch (e) {
    fail(e);
  } finally {
    frameActive = false;
  }
}
async function benchmark() {
  if (busy || benchmarking) return;
  benchmarking = true;
  controls(false);
  await waitForFrame();
  await readPromise;
  const old = solver.params.iterations,
    results = [];
  try {
    for (const iterations of [5, 10, 20]) {
      $("bench-status").textContent =
        `Measuring ${iterations} iterations: 10 warm-up + 100 measured steps…`;
      solver.params.iterations = iterations;
      solver.reset();
      solver.grab.active = false;
      solver.uploadUniforms();
      solver.advanceSteps(iterations * 5, 5);
      await gpu.device.queue.onSubmittedWorkDone();
      solver.advanceSteps(iterations * 5, 5);
      await gpu.device.queue.onSubmittedWorkDone();
      const times = [];
      for (let batch = 0; batch < 20; batch++) {
        const start = performance.now();
        const { stepsCompleted } = solver.advanceSteps(iterations * 5, 5);
        await gpu.device.queue.onSubmittedWorkDone();
        times.push((performance.now() - start) / stepsCompleted);
      }
      times.sort((a, b) => a - b);
      const mean = times.reduce((a, b) => a + b, 0) / times.length;
      results.push({
        iterations,
        steps: 100,
        batchSize: 5,
        meanStepMs: mean,
        p50StepMs: times[10],
        p95StepMs: times[18],
        msPer60HzFrame: mean / (solver.params.timestep * 60),
        realtimeCapacity: (solver.params.timestep * 1000) / mean,
      });
    }
    latestBenchmark = {
      date: new Date().toISOString(),
      userAgent: navigator.userAgent,
      adapter: gpu.adapterLabel,
      precision: gpu.useF16 ? "f16" : "f32",
      scene: mode,
      vertices: solver.mesh.vertexCount,
      tetrahedra: solver.mesh.tetCount,
      timestep: solver.params.timestep,
      method:
        "Queue-completed wall time, no rendering; 20 batches of 5 steps after 10 warm-up steps; grip disabled; not GPU timestamp time.",
      results,
    };
    $("bench-results").innerHTML =
      "<table><thead><tr><th>Iterations</th><th>Mean / step</th><th>60 Hz frame cost</th><th>Capacity</th></tr></thead><tbody>" +
      results
        .map(
          (r) =>
            `<tr><td>${r.iterations}</td><td>${r.meanStepMs.toFixed(2)} ms</td><td>${r.msPer60HzFrame.toFixed(1)} ms</td><td>${r.realtimeCapacity.toFixed(2)}×</td></tr>`,
        )
        .join("") +
      "</tbody></table>";
    $("bench-status").textContent =
      `Complete at ${Math.round(1 / solver.params.timestep)} Hz. 1× capacity keeps pace with real time; rendering and gameplay need additional budget. Results are scene- and device-specific.`;
    $("export").hidden = false;
  } catch (e) {
    $("bench-status").textContent = `Benchmark failed: ${e.message}`;
  } finally {
    solver.params.iterations = old;
    resetState();
    benchmarking = false;
    controls(true);
  }
}
$("pause").onclick = () => {
  paused = !paused;
  $("pause").textContent = paused ? "Play" : "Pause";
  $("step").disabled = !paused;
  resetStats();
};
$("step").onclick = () => {
  manualStep = true;
};
$("reset").onclick = async () => {
  if (busy) return;
  busy = true;
  await waitForFrame();
  await readPromise;
  await gpu.device.queue.onSubmittedWorkDone();
  resetState();
  busy = false;
};
$("retry").onclick = () => location.reload();
$("grip").onclick = toggleGrip;
$("mobile-grip").onclick = toggleGrip;
$("benchmark").onclick = benchmark;
$("iterations").oninput = () => {
  $("iteration-value").textContent = $("iterations").value;
  if (solver) solver.params.iterations = Number($("iterations").value);
};
$("damping").onchange = () => {
  if (solver) {
    solver.params.damping = $("damping").value;
    solver.uploadUniforms();
  }
};
$("motion").onchange = () => {
  $("motion-value").textContent = $("motion").selectedOptions[0].textContent;
};
$("density").onchange = () => switchScene("lab");
$("physics-rate").onchange = () => switchScene(mode);
$("view").onclick = () => {
  renderer.yaw = 0.48;
  renderer.elevation = 0.42;
  renderer.distance = matchMedia("(max-width:740px)").matches ? 4.2 : 3.45;
};
for (const b of document.querySelectorAll("[data-scene]"))
  b.onclick = () => switchScene(b.dataset.scene);
for (const b of document.querySelectorAll("[data-move]")) {
  b.onpointerdown = (e) => {
    e.preventDefault();
    b.setPointerCapture(e.pointerId);
    touch.add(b.dataset.move);
  };
  const release = () => touch.delete(b.dataset.move);
  b.onpointerup = release;
  b.onpointercancel = release;
  b.onlostpointercapture = release;
}
window.addEventListener("keydown", (e) => {
  if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
  if (
    mode === "game" &&
    ["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "Space"].includes(
      e.code,
    )
  ) {
    e.preventDefault();
    keys.add(e.code);
    if (e.code === "Space" && !e.repeat) toggleGrip();
  }
});
window.addEventListener("keyup", (e) => keys.delete(e.code));
window.addEventListener("blur", () => {
  keys.clear();
  touch.clear();
});
document.addEventListener("visibilitychange", () => {
  keys.clear();
  touch.clear();
  resetStats();
});
let pointer = null;
$("scene").addEventListener("pointerdown", (e) => {
  pointer = [e.clientX, e.clientY, e.pointerId];
  $("scene").setPointerCapture(e.pointerId);
});
$("scene").addEventListener("pointermove", (e) => {
  if (!pointer || !renderer) return;
  renderer.yaw -= (e.clientX - pointer[0]) * 0.007;
  renderer.elevation = clamp(
    renderer.elevation + (e.clientY - pointer[1]) * 0.005,
    0.1,
    1.2,
  );
  pointer = [e.clientX, e.clientY, e.pointerId];
});
for (const event of ["pointerup", "pointercancel", "lostpointercapture"])
  $("scene").addEventListener(event, () => (pointer = null));
$("scene").addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    if (renderer)
      renderer.distance = clamp(
        renderer.distance * Math.exp(e.deltaY * 0.001),
        1.8,
        6,
      );
  },
  { passive: false },
);
$("export").onclick = () => {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(latestBenchmark, null, 2)], {
      type: "application/json",
    }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = `nedo-${mode}-benchmark.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
// Read-only inspection hook for reproducible smoke checks and local profiling.
window.nedoLab = {
  get state() {
    return {
      mode,
      busy,
      paused,
      failed,
      score,
      held,
      hand: [...hand],
      centroid: [...centroid],
      steps: solver?.stepCount,
      diagnostics: solver?.diagnostics,
      benchmark: latestBenchmark,
    };
  },
  samplePositions: async () => {
    await waitForFrame();
    await readPromise;
    return positions ? Array.from(positions) : [];
  },
};
boot();
