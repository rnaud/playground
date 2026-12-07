# Soft Machines — a NeDO feasibility lab

Open **[the demo](./index.html)** through a static HTTP server. From the repository root:

```sh
python3 -m http.server 8765
```

Then visit <http://localhost:8765/nedo-lab/>. It requires WebGPU on HTTPS or localhost. It has no build step, runtime package dependencies, remote asset requests, training job, or inference server. The trained weights and mesh are local. The root playground now links to it.

## What is actually implemented

**Motion lab:** an articulated robot made of rigid parts waves a 375-vertex cloth pennant. A finer 897-vertex option is available. The robot is kinematic procedural animation; NeDO computes the cloth deformation. Wave, circle and hold modes use a shared simulation clock. The feet stay planted; hand motion transitions smoothly and a spring attachment pulls a small rest-space cloth patch.

**Jelly delivery:** a wheeled kinematic carrier picks up a volumetric soft toy, transports it and releases it onto three landing rings. The toy is the authors' spiky squishy-ball mesh: 2,068 vertices and 5,863 tetrahedra. This is actual neural soft-body simulation, not a canned animation. Scoring reads the simulated mesh, requires release, low speed, floor proximity, a centroid inside the ring, and 0.45 simulated seconds of settling. Re-gripping requires proximity to a simulated vertex.

- WASD: move across the table; up/down arrows: raise/lower the hand.
- Space: grip/release. Lower near the floor before releasing.
- Pointer drag: orbit; scroll: zoom. Touch controls are available.
- Pause, one physical step, reset, damping, iteration count, and physics rate are adjustable.
- The benchmark resets the scene and exports its measurements as JSON.

Neither scene implements a free dynamic rigid-body solver, ragdoll controller, joint constraints, character skinning, or two-way rigid/deformable coupling. The robot does not collide with the simulated material. Its grip supplies an external spring gradient. Rigid-body motion and learned deformable optimization are separate jobs.

## The technology in the linked post

The post is about **Neural Deformable Optimizer (NeDO)**, not simply VBD or DAT. It is a learned iterative optimizer of the implicit-Euler energy. Its network takes analytic gradients and previous-iteration information, predicts updates, and operates alongside physical energies and contact processing.

The authors already published a WebGPU implementation. We extracted that implementation and its 113,574-parameter weights rather than substituting XPBD or writing an imitation neural solver. No retraining was needed. Their public Python repository describes itself as a simplified release and does not yet include the training implementation.

Sources: [original post](https://x.com/AnkaHeChen/status/2129458926328639587), [project and browser demo](https://zhoujingyu.com/nedo/), [research code](https://github.com/zhojyu/nedo), [paper](https://zhoujingyu.com/nedo.pdf). Exact URLs, source hashes and the inspected research commit are recorded in [vendor/SOURCES.json](vendor/SOURCES.json).

## Browser architecture

```text
procedural rigid pose / player input
           ↓ external spring target
physical energy gradients → pretrained NeDO GNN → candidate positions
           ↑                         ↓
           └── DAT + contact processing ──┘
                                     ↓
                          GPU position storage buffer
                            ↙                  ↘
                 WebGPU renderer        occasional CPU readback
                  (direct access)       (grip / scoring / diagnostics)
```

- `vendor/runtime.js`: extracted asset readers, topology preparation, FP16/FP32 inference, elasticity, self-contact, DAT, and pipeline compilation. The original page bootstrap was removed; mesh/runtime helpers were exported. Added a ground-only cloth scene and preserved rest offsets for the attachment patch. Original compact symbol names remain where appropriate; embedded WGSL retains readable kernel names.
- `vendor/solver.js`: extracted solver scheduler and GPU buffers; its import points to the local runtime. Network architecture, weights and iteration schedule are otherwise retained.
- `scenes.js`: procedural cloth mesh, rigid robot geometry and game targets.
- `render.js`: small independent WebGPU renderer that consumes the solver's position buffer directly. Rendering does not download/re-upload the cloth mesh. Flat shading and a stylized contact shadow are visual choices.
- `app.js`: initialization, scheduling, UI, input, game state, diagnostics and benchmark. Readbacks for gameplay are throttled. Scene transitions drain outstanding GPU/readback work before destroying buffers.

**WebAssembly is not needed for this demo.** WASM can help CPU-side topology, collision preparation, or a separate native rigid-body engine. It does not automatically translate Python/Warp/CUDA kernels into browser GPU work. For NeDO here, WebGPU/WGSL is the relevant backend, and the authors have already done that port.

## Measurements on this machine

Apple M5 Pro Mac mini, 24 GB RAM; Chrome 158 in headless mode, WebGPU Metal, FP16; 2026-12-07. These are short local measurements, not universal performance claims or a comparison with VBD/XPBD.

Solver-only benchmark: 10 warm-up steps followed by 100 measured steps, 20 batches of five; each batch waits for GPU completion. Reported wall time includes CPU submission and GPU queue completion, excludes rendering, and is **not** a GPU timestamp query. Grip is disabled during the benchmark. At a given physics rate, the equivalent 60 Hz frame cost is `meanStepMs × physicsHz / 60`.

| Scene | Physics rate | Iterations | Mean step | Equivalent solver cost / 60 Hz frame |
| --- | ---: | ---: | ---: | ---: |
| 375-vertex cloth | 300 Hz | 5 | 2.25 ms | 11.27 ms |
| 2,068-vertex soft body | 300 Hz | 5 | 3.47 ms | 17.34 ms |
| 375-vertex cloth | 120 Hz | 5 | 3.07 ms | 6.14 ms |
| 2,068-vertex soft body | 120 Hz | 5 | 4.43 ms | 8.86 ms |
| 2,068-vertex soft body | 120 Hz | 10 | 6.07 ms | 12.13 ms |
| 2,068-vertex soft body | 120 Hz | 20 | 8.47 ms | 16.94 ms |

Raw results, including medians and p95 batch-per-step times, are in [benchmarks/](benchmarks/). Different timesteps cover different simulated durations and contact workloads; compare these as workload snapshots, not controlled timestep scaling experiments. Short samples are noisy: one cloth 10-iteration result was faster than its 5-iteration sample, so do not infer monotonic speedups from that anomaly. Longer matched-scene trials and GPU timestamps would be needed for a rigorous performance study.

With rendering and interactions enabled at the default **120 Hz / five iterations**, the desktop test observed about **60 display fps and 1.00× simulation/wall time** in both scenes. All three deliveries completed through keyboard controls over about 23 seconds of simulated time. The initial 300 Hz configuration displayed about 30 fps and 0.5× simulation speed in the interactive run. The live batch-cost display includes queue contention with rendering/readbacks; use the isolated benchmark for a clearer solver estimate.

The fixed-step loop caps work per animation callback. Under load it slows simulated time instead of taking unbounded catch-up steps. The simulation/wall ratio exposes that slowdown. Display fps alone is not a physics benchmark. Changing parameters or resolution resets the scene.

## Accuracy limits observed

The default 120 Hz setting is an **experimental change from the original browser demo's 300 Hz**, not an equivalent reproduction of the paper settings. The test completed without non-finite positions, inverted-tetrahedron reports, or contact-buffer overflow. However, floor penetration reached approximately **2–3 mm** during soft-body landings at 120 Hz. A 300 Hz release also showed a smaller negative floor distance. The ground contact is a finite-stiffness analytic contact treatment; retained self-contact DAT kernels do not establish a guarantee for every custom interaction.

Contact counts are broad-phase/narrow-phase candidate counts, **not intersection counts**. “Zero inverted” says nothing by itself about cloth intersections. We have not independently computed triangle intersections, compared final states with converged reference solutions, validated extreme grabs, or established production-level accuracy. Increasing iteration count costs time; decreasing the timestep also costs time. They are not interchangeable quality controls.

## Is it practical for actual games?

**Promising for one or a few selected deformable objects; not established here as an inexpensive general-purpose game physics replacement.** A real-time prototype was straightforward because the WebGPU implementation and weights already exist. The measured compute budget is still substantial relative to a 16.7 ms frame, even for these small scenes.

The next production work would be:

1. Real character collision proxies and carefully defined moving-body contact, then two-way coupling if the gameplay requires cloth forces to affect rigid bodies.
2. GPU profiling of collision queries, network passes and dispatch overhead; batching multiple objects rather than duplicating this demo's entire solver.
3. Simulation LOD, sleeping, visibility budgeting and fallback behavior on devices without WebGPU. This demo has an explicit unsupported-browser screen, not a CPU physics fallback.
4. Long-running stability/energy/intersection tests, input extremes, device-loss recovery, larger meshes, representative mobile GPUs, and comparison against a conventional solver at matched quality.
5. Determinism/replay/networking analysis for authoritative gameplay. This implementation uses GPU floating-point and atomic reductions; do not assume bitwise cross-device determinism.

No crowds, production garments, physical phones, Safari, Firefox, native WASM backend, or two-way character interaction were benchmarked. Mobile verification used a desktop browser with a narrow viewport. The website's large-scene speed claims and “100×” post headline are the authors' results, not reproduced results from this playground.

## Verification

- Chrome WebGPU initialization and shader compilation, with no captured browser errors.
- Both actual neural solver scenes, pause and exactly-one-step behavior, reset, both cloth resolutions.
- Three deliveries through keyboard movement, release, re-grip and settlement scoring.
- 5 / 10 / 20 iteration benchmark and JSON export path.
- Narrow 390 px layout without horizontal overflow; explicit missing-WebGPU fallback.
- Source URLs, hashes, attribution, local asset loading and no runtime CDN dependency.

See `tests/smoke.cjs` for the browser regression workflow. The static app has no dependency on the test tooling.
