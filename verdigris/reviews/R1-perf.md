# R1 performance & robustness review (critic: perf/robustness)

Date: 2026-12-02. Reviewed the working tree as served on :8140 (several builders were editing at the same time:
renderer.js got NaN guards plus a front-fog guard pass partway through, and C/util.js was briefly missing `reg`). All numbers
are **real wall-clock**. No `--virtual-time-budget` was used.

## How it was measured
- Harness: `reviews/harness/cdp.mjs` (Node 22 + raw CDP WebSocket, no deps) drives headless Chrome
  (`--headless=new --use-angle=metal --enable-precise-memory-info --js-flags=--expose-gc`).
  `reviews/harness/inject.js` is injected before page scripts. It wraps WebGL2 to count live textures/bytes, `texSubImage2D`
  traffic and shader compile+link time, and defines `__bench`, `__heapRun`, `__passes` and `__seqRun`. These use `window.__verdigris`.
  Run with `node reviews/harness/cdp.mjs rooms|seq|robust|focus` (env `ROOMS=a,b`, `PASSES=1`, `HEAPN=2000`). Raw output is in
  `reviews/harness/out-*.json`.
- Per room: the page is loaded fresh with `?room=<id>&shot=1&hud=1&fresh=1`, so load time is a **cold** load with an empty sprite cache.
  The loop is stopped, then each frame runs the full `update(1/60)` + `render(1)`. **CPU+GPU** = wall time up to a 1-px `readPixels` sync,
  which includes about 1 ms of Chrome GPU-process IPC latency. **GPU** = `EXT_disjoint_timer_query_webgl2` around `render()`, 40 frames.
  Runs use 200 timed frames at a 480x270 canvas (1x) and at 2560x1440 (5x).
- JS allocation: `performance.memory` stays quantised even with the flag, so it reads 0. Allocation was measured instead with the CDP
  sampling heap profiler (`includeObjectsCollectedByMinor/MajorGC`, 2 KB interval) over **2000 frames** with Wren running, jumping and
  attacking. The profiler also gives the top allocating functions.
- Hardware: **Apple M3 Pro (ANGLE Metal)**. That is a high-end laptop GPU. Intel Iris Xe / AMD 680M-class iGPUs are roughly 3-6x slower on
  this kind of fill/pass-bound workload, so read every GPU number here as the *best case*.
- Startup: shader compile+link takes **24-48 ms** for 18 programs (two outliers of 163 / 321 ms came from module-fetch contention, not the
  GPU). Boot to first frame is about 0.6-0.75 s.

## Per-room results (bold = over target: GPU > 4 ms @1440p, load > 300 ms, alloc > 50 KB/frame, > 1 atlas page)
| Room | Load ms (cold) | 480x270 CPU+GPU ms (med) | 480x270 GPU ms | 2560x1440 CPU+GPU ms (med / p95) | 2560x1440 GPU ms (med / p95) | JS update / render-CPU ms | Draws | Quads | Lights | Atlas pages | Enemies | JS alloc KB/frame | Tex upload KB/frame | Errors |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| testroom | 101.3 | 2.8 | 1.46 | 2.7 / 4.2 | 3.63 / 8.33 | 0.1 / 0.3 | 45 | 131 | 8 | 1 | 0 | **174.3** | 67.5 | 0 |
| sys_a | 50.8 | 2.5 | 1.48 | 2.5 / 3.3 | 3.36 / 7.58 | 0.1 / 0.3 | 46 | 41 | 7 | 1 | 1 | **269.5** | 72.2 | 0 |
| sys_b | 52 | 2.8 | 2.41 | 2.9 / 3.8 | 2.78 / 5.87 | 0.1 / 0.5 | 49 | 1097 | 7 | 1 | 1 | **523.9** | 72.7 | 0 |
| sys_c | 45.9 | 2.6 | 1.71 | 2.8 / 4 | 2.56 / 4.8 | 0.1 / 0.3 | 48 | 76 | 6 | 1 | 1 | **149.4** | 67.5 | 0 |
| A_showcase | 256.9 | 3.8 | 1.39 | 4 / 6.1 | 2.65 / 8.87 | 0.1 / 0.4 | 44 | 203 | 6 | 1 | 0 | **207.1** | 67.5 | 0 |
| F_showcase | 98.1 | 2.8 | 1.8 | 3 / 4.1 | 2.94 / 6.86 | 0 / 0.3 | 40 | 44 | 4 | 1 | 0 | **125.2** | 67.5 | 0 |
| C_showcase | 53.2 | 3.4 | 1.6 | 2.7 / 3.3 | 3.65 / 6.59 | 0 / 0.3 | 52 | 64 | 10 | 1 | 0 | **137.1** | 67.5 | 0 |
| D_showcase | 70.2 | 2.4 | 1.89 | 2.2 / 3.4 | 2.8 / 4.68 | 0 / 0.2 | 40 | 51 | 7 | 1 | 0 | **129.6** | 67.5 | 0 |
| E_showcase | 134 | 2.6 | 1.72 | 2.6 / 3.6 | 2.33 / 5.45 | 0.1 / 0.3 | 46 | 155 | 7 | 1 | 0 | **167.6** | 67.5 | 0 |
| B_showcase | 126.3 | 3 | 2.25 | 2.4 / 3.2 | 2.72 / 7.13 | 0 / 0.2 | 41 | 52 | 12 | 1 | 0 | **135.3** | 67.5 | 0 |
| F_heart | 45 | 2.9 | 2.32 | 2.5 / 3.4 | 2.47 / 9.88 | 0.1 / 0.3 | 40 | 109 | 4 | 1 | 0 | **135** | 67.5 | 0 |
| A3_spire_footing | 141.5 | 2.9 | 3.29 | 2.6 / 3.8 | 2.71 / 5.6 | 0 / 0.4 | 46 | 533 | 2 | **2** | 4 | **612** | 85.58 | 0 |
| A1_causeway_bridge | 149.4 | 2.4 | 1.69 | 2.9 / 4.2 | 2.34 / 5.22 | 0.1 / 0.4 | 45 | 56 | 1 | 1 | 1 | **227.5** | 72.5 | 0 |
| A4_chain_gallery | 130.9 | 4 | 1.94 | 3.3 / 4.7 | 3.01 / 6.65 | 0.1 / 0.7 | 47 | 55 | 3 | 1 | 3 | **1465.7** | 172.11 | 0 |
| A6_warden_arena | 125.6 | 2.7 | 1.75 | 3.8 / 8.8 | **4.47** / 6.76 | 0.1 / 0.4 | 44 | 44 | 1 | 1 | 1 | **1897.3** | 178.7 | 0 |
| A2_lamplighters_rest | 103.3 | 2.7 | 1.38 | 2.4 / 3.3 | 3.09 / 8.13 | 0 / 0.3 | 44 | 49 | 2 | 1 | 0 | **400.8** | 72.91 | 0 |
| B1_reliquary_gate | 188.2 | 4 | 1.68 | 3.4 / 5.1 | 3.11 / 6.38 | 0.1 / 0.5 | 45 | 84 | 11 | 1 | 2 | **660.7** | 83.2 | 0 |
| A5_warden_vestibule | 98.9 | 3 | 1.42 | 2.4 / 3.7 | 1.84 / 2.99 | 0.1 / 0.3 | 45 | 49 | 2 | 1 | 0 | **425.9** | 77.35 | 0 |
| B3_ossuary_halls | 170.9 | 3.8 | 3.43 | 3.6 / 5.1 | 3.7 / 11.24 | 0.1 / 0.7 | 39 | 126 | 3 | 1 | 3 | **1014.6** | 121.33 | 0 |
| B6_relic_cell | 112.1 | 3.1 | 1.45 | 3.5 / 4.9 | 3.56 / 8.69 | 0.1 / 0.4 | 39 | 36 | 2 | 1 | 0 | **124.4** | 67.5 | 0 |
| B4_choir_vestibule | 105 | 2.2 | 1.23 | 2.3 / 5.8 | 1.54 / 2.77 | 0.1 / 0.2 | 37 | 29 | 2 | 1 | 0 | **274.8** | 74.04 | 0 |
| B5_choir_engine | 202.1 | 2.4 | 2.17 | 2.4 / 9.2 | 3.1 / 7.04 | 0.1 / 0.3 | 37 | 29 | 1 | 1 | 1 | **483.9** | 75.82 | 0 |
| B2_vault_stair | 123.5 | 3 | 3.07 | 3.4 / 6 | 2.34 / 7.81 | 0.1 / 0.7 | 38 | 34 | 2 | 1 | 2 | **368.3** | 72.87 | 0 |
| C1_smog_stairs | 93.3 | 2.8 | 2.62 | 2.4 / 3 | 2.37 / 5.28 | 0 / 0.3 | 46 | 34 | 3 | 1 | 3 | **354.5** | 84.29 | 0 |
| C3_lantern_market | 69.7 | 2.9 | 1.48 | 2.8 / 4.1 | 3.51 / 7.85 | 0 / 0.3 | 46 | 34 | 2 | 1 | 0 | **238.2** | 70.63 | 0 |
| C5_bridge_of_strings | 95.9 | 3.1 | 2.51 | 3 / 4 | 2.53 / 4.51 | 0.1 / 0.5 | 48 | 38 | 2 | 1 | 5 | **557.1** | 95.09 | 0 |
| C6_chimney_cache | 75.6 | 2.5 | 1.92 | 2.7 / 3.8 | 1.6 / 2.26 | 0.1 / 0.3 | 47 | 38 | 3 | 1 | 1 | **625** | 101.71 | 0 |
| C2_lantern_rooftops | 92.6 | 3 | 2.75 | 3.1 / 4.3 | 2.63 / 5.66 | 0.1 / 0.6 | 49 | 39 | 3 | 1 | 6 | **282.5** | 71.38 | 0 |
| C4_belfry_shrine | 74.8 | 3.5 | 1.73 | 3.6 / 5.1 | 2.57 / 4.5 | 0.1 / 0.5 | 47 | 63 | 3 | 1 | 3 | **578.1** | 97.49 | 0 |
| D1_quay_gate | 60.6 | 2.7 | 1.63 | 2.7 / 4 | 1.77 / 2.43 | 0.1 / 0.3 | 50 | 46 | 3 | 1 | 1 | **235.4** | 72.66 | 0 |
| D2_boiler_yard | 70 | 3.8 | 2.22 | 3.3 / 5.1 | 2.71 / 8.64 | 0 / 0.6 | 51 | 68 | 5 | 1 | 4 | **1536.8** | 181.78 | 0 |
| D4_slag_gantries | 61.6 | 2.6 | 2.86 | 4 / 5.2 | 2.65 / 5.87 | 0 / 0.7 | 46 | 36 | 2 | 1 | 2 | **1466.1** | 181.94 | 0 |
| D3_foundry_shaft | 66 | 2.9 | 3.62 | 2.3 / 3.4 | **4.18** / 8.49 | 0 / 0.5 | 42 | 62 | 1 | 1 | 2 | **1455.9** | 182.39 | 0 |
| D7_sluice_stairs | 55.3 | 3.6 | 3.94 | 2.1 / 3.4 | **4.23** / 8.26 | 0 / 0.3 | 44 | 285 | 3 | 1 | 2 | **380.8** | 78.7 | 0 |
| D5_matron_vestibule | 54.8 | 3.1 | 2.98 | 2 / 3 | 2.89 / 5.5 | 0 / 0.2 | 45 | 40 | 2 | 1 | 0 | **244** | 73.36 | 0 |
| E3_caustic_rest | 74.5 | 2.1 | 1.55 | 2.2 / 4.5 | **4.04** / 7.13 | 0 / 0.2 | 41 | 52 | 2 | 1 | 0 | **1306.9** | 129.22 | 0 |
| D6_foundry_matron | 81 | 4.5 | 4.38 | 4.9 / 9 | **4.91** / 9.73 | 0.1 / 0.4 | 49 | 80 | 2 | 1 | 1 | **345.2** | 74.89 | 0 |
| E2_gear_cathedral | 113.6 | 4.7 | 3.8 | 5.2 / 6 | **4.56** / 8.04 | 0.1 / 1.3 | 42 | 50 | 2 | 1 | 5 | **2127.3** | 182.85 | 4 |
| F1_spire_lift | 65.3 | 3.5 | 3.16 | 5 / 6 | 3.48 / 5.55 | 0.1 / 1 | 38 | 35 | 2 | 1 | 4 | **1399.3** | 158.86 | 4 |
| E1_sluice_caisson | 138.3 | 4.3 | 2 | 5.7 / 7.4 | **4.53** / 6.28 | 0.1 / 1.1 | 42 | 54 | 2 | 1 | 3 | **1615.5** | 144.94 | 4 |
| E5_pump_hall | 65.6 | 3.5 | 3.85 | 4.3 / 5.7 | **4.16** / 7.51 | 0.1 / 0.3 | 42 | 52 | 2 | 1 | 0 | **124.5** | 67.5 | 0 |
| E4_drowned_aqueduct | 104.2 | 4.9 | 4.09 | 5.9 / 6.7 | **4.78** / 7.58 | 0.1 / 1.3 | 43 | 56 | 3 | 1 | 4 | **2030** | 164.39 | 0 |
| F2_buttress_bridge | 129.5 | 3.9 | 1.85 | 4.5 / 5.6 | 2.55 / 4.13 | 0.1 / 0.6 | 42 | 70 | 5 | 1 | 4 | **430.1** | 89.93 | 0 |
| F4_keeper_arena | 153.4 | 4.9 | 4.02 | 5.7 / 7.1 | **4.23** / 7.58 | 0.1 / 1.2 | 41 | 58 | 10 | 1 | 1 | **440** | 79.35 | 0 |
| F3_crown_rest | 102.6 | 3.5 | 2.25 | 4.4 / 5.3 | **4.63** / 7.22 | 0 / 0.3 | 41 | 54 | 8 | 1 | 0 | **247.8** | 71.27 | 0 |

**Summary**
- **GPU @1440p (M3 Pro):** median 1.5-4.9 ms. **12 of 45 rooms are over 4 ms even on an M3 Pro** (E1/E2/E4, D3/D6/D7, E3, E5, F3/F4,
  A6). p95 is 4.5-11 ms in most rooms. On a laptop iGPU nearly every room would miss the ≤4 ms target by 3-5x.
  The 1440p cost is almost the same as 480p (the upscale is about 0.4 ms), so the cost is the 482x272 pass chain plus overdraw. It does not
  scale with output size.
- **Per-pass GPU split** (`PASSES=1`, a timer query per draw, averaged over all rooms; the per-query overhead inflates small passes but the
  ranking holds): G-buffer MRT 1.14 ms · parallax `fwd` layers 1.07 · **JFA steps 1.08 (jfaA+jfaB)** · custom layers
  (smog/plume) 0.51 avg (**4.38 ms in D6**) · fog sheets 0.41 · upscale 0.40 · lit layers 0.40 · UI 0.39 · sky 0.31 · composite 0.19 ·
  light 0.15. Bloom, god rays and post are all under 0.13.
- **Room load (cold):** 45-257 ms, so every room is under 300 ms on the M3 Pro. A_showcase (257), B5 (202), A1/B1 (150-190) would be about
  0.5-0.8 s on a 3x slower CPU. Warm reloads (sprite cache hit) take 10-30 ms.
- **Draw calls:** 37-52 per frame. **Quads:** 29-1097. CPU render submit is 0.2-1.3 ms and `update` is ≤0.2 ms.
- **JS allocation:** **124 KB to 2.1 MB per frame** (7-127 MB/s at 60 Hz). That is nowhere near "no steady-state allocation".
- **Texture upload:** 67-183 KB/frame of `texSubImage2D` (Wren every frame, plus enemies/bosses).
- **Leaks (10-room and 45-room sequences, `out-seq.json`):** the JS heap stays bounded (12-40 MB after GC). **Live GL textures grow
  without bound: 96 → 303 after 10 loads → 1368 after 55 loads.** **The atlas never shrinks: 1 → 6 pages = 48 → 288 MB of VRAM**.
  Every page is 3 x 2048² RGBA8 = 48 MB. A3 alone needs 2 pages (112 MB).

## Robustness probes (`out-robust.json`, `out-focus.json`)
| Probe | Result |
|---|---|
| Console errors per room | 0 in 42 rooms. 4 transient `district C/D: ... util.js does not provide an export named 'reg'` errors (a concurrent edit, gone now). The importer swallowed them, so C/D rooms would silently lose their district kit. Every page also logs a 404 (favicon). |
| NaN lights (on a pixel centre with z=0, radius 0, NaN x, zero spot/dir vector) | **No black-rectangle blowup** with the current renderer.js (systems added `max(...,1e-3)` guards to LIGHT/FWD_LIT/COMPOSITE). A NaN `x` is uploaded to the UBO untouched (no CPU-side guard). |
| Tab blur | `loop.paused = true`, sim frozen, but **the full render pipeline keeps running every rAF while paused** (30 frames in 0.5 s, Wren re-rasterised and re-uploaded each one). A 1 s main-thread stall advances the sim 0.2 s (fdt clamp 0.25 s + maxSteps 5): OK. |
| Odd canvas sizes | 479x269, 481x271, 1x1, 0x0, 7680x4320: no errors. 479x269 crops the view (scale clamps to 1). **1366x768 (the most common laptop panel) renders 2x with 57% of the screen black.** 3840x400: 93% black. |
| DPR 1 / 2 | `resize()` sizes the backbuffer to innerWidth*dpr. At 2560x1440 CSS @2x the canvas is **5120x2880** and GPU rises from 2.6 to 3.5 ms (+0.9 ms of pure upscale fill). |
| WebGL context loss | **Unhandled.** No `webglcontextlost` listener and no `preventDefault()`, so `restoreContext` gives "restoration not allowed". The black screen is permanent and the loop keeps issuing GL calls on a dead context (122 frames observed). |
| Gamepad absence | OK (`getGamepads` returning undefined, nulls, or NaN axes). `input.update` allocates every step (see issue 10). |
| Corrupt save | `{bad`, `null`, `{"visited":5}`: caught, falls back to New Game (OK). **`{"hp":"abc","maxHp":"x"}` is accepted**, so hp becomes a string, no flames are drawn and Wren can never die. **`{"maxHp":1000000}` is accepted and the HUD then loops 10⁶ flames per frame: 150 frames took 21.5 s (143 ms/frame), so the game is frozen.** |

## Prioritised issues
Owners follow docs/CONTRACTS.md: `systems` owns engine/** + main.js + systems/**; `player`, `enemies`, `district-<X>`, lead for rooms/index.js.
Line numbers refer to the working tree on 2026-12-02 ~16:10.

1. **The GPU atlas grows without bound: 48 MB of VRAM per page, never freed** (owner: systems)
   Evidence: `out-seq.json` atlas pages 1→2 (A6) →3 (B4) →4 (C1) →5 (D6) →6 (F1), tex memory 63→332 MB after visiting every room.
   Revisits hit the cache (warm loads take 10-30 ms) but nothing is ever released. A3 alone overflows one 2048 page (112 MB).
   On 4 GB iGPU laptops and Chromebooks this leads to context loss (see issue 8).
   Fix: `engine/pixel.js:554` give `Atlas` a `reset()` that deletes every page's 3 textures except page 0, re-inits the shelves, and pairs
   with `clearCache()` (`pixel.js:589`). In `game/main.js` `loadRoom` (~l.208), when `def.district !== prevDistrict`, call
   `renderer.atlas.reset(); clearCache();` before `scene.load` (HUD/font sprites re-cache themselves in about 1 ms). That caps the atlas at about
   2 pages. Cheaper still: store `emi` as RGB565/R11G11B10 or pack emissive into the albedo alpha + nrm.b, which drops a page to 32 MB.

2. **GL textures leak on every room load and every death** (owners: systems + enemies + player)
   Evidence: live textures 96 → 303 after 10 room loads → 1368 after 55 (`out-seq.json`). `Scene.load` frees only tile chunks
   (`engine/scene.js:43`). Each enemy owns a private 3-texture set (`game/enemies/base.js:173`) and nothing deletes it. Each new Wren
   allocates 3 + 5×3 afterimage textures (`game/player/wren.js:51-53`, `game/player/fx.js:12`), and `makePlayer` runs on every death or
   continue (`game/main.js:231` `newPlayer:true`).
   Fix: add `dispose()` to `Enemy` (delete `this.set.albedo/nrm/emi`), `Wren` (own set + `this.ghosts.list[*].set`) and `Afterimages`. In
   `scene.js:43`, before replacing `this.entities`, call `for (const e of this.entities) (e.src || e).dispose?.()`. In
   `main.js:231`, dispose the old `game.player` before `makePlayer`. Better: give all character rasters a shared dynamic atlas page
   so they batch as well (today every enemy is its own texture bind and draw call).

3. **GPU frame cost misses the 4 ms target before any iGPU scaling; the 482x272 pass chain and overdraw dominate** (owner: systems)
   Evidence: median GPU 1.5-4.9 ms @1440p on an M3 Pro, 12/45 rooms > 4 ms, p95 4.5-11 ms. Pass split: MRT 1.14, parallax `fwd` 1.07,
   **JFA 9 steps 1.08**, fog 0.41, upscale 0.40.
   Fixes: (a) `engine/renderer.js:697` start JFA at `step = 64` (no shadow ray or penetration test reads distances above about 64 px; `shadow()`
   steps by `max(h,1)` and clamps at `maxT`), or run the JFA at half res. Skip `_jfa()` + SDF entirely when no light in the frame has
   `shadow` (A1/A6/B5 upload a single light). Saves about 0.4-0.8 ms. (b) Parallax `sprites` layers are static, unlit pre-shaded art: render each layer once per
   room into its own LDR texture (layer-space, room-width) and draw one quad per layer per frame instead of dozens of overlapping
   discard quads (`renderer.js:630-650`). (c) The COMPOSITE shader computes `fbm` for every pixel even when no light has a halo (`renderer.js:267`).
   Hoist it inside `if (halo > 0)` / after the loop.

4. **Custom smog/plume layers are full-screen passes with no scissor: 4.38 ms in D6** (owner: district-C/D)
   Evidence: `custom>hdrA` 4.38 ms in D6_foundry_matron (`PASSES=1`) and 0.5 ms averaged over all rooms. `plume()` culls fully off-screen plumes
   but still draws a full 482x272 triangle (`game/districts/C/smog.js:126`). `smogBank()` evaluates 3 fbm + worley before its `discard`
   (`smog.js:103`).
   Fix: before `drawFullscreen`, `gl.enable(gl.SCISSOR_TEST); gl.scissor(sx - reach, r.H - sy, 2 * reach, H + 10)` for the plume, and
   `gl.scissor(max(0, xr[0]), 0, ..., r.H - by + edge)` for the bank (y range from `uY - uEdge` downward), then disable it. Move the
   `k < -0.25` early-out ahead of the domain-warp fbms.

5. **Steady-state JS allocation is 124 KB to 2.1 MB per frame, almost all in per-frame rasterisers** (owners: systems (engine), enemies, player)
   Evidence: the sampling heap profiler summed over rooms gives the top sites: `engine/pixel.js:181 outline` (about 10 MB/f summed; 785-944 KB/f in A6/D2/E2),
   `enemies/base.js:74 capsule`, `:103 poly`, `:92 disc`, `:67 put`, `player/rig.js:206-217`, `pixel.js:162 polygon`, `Math.hypot`.
   Causes: `outline()` builds the neighbour-offset array literal **per transparent pixel** (`pixel.js:186`) plus `best=[...]`, and grows `add`.
   `enemies/base.js:368-380 selOutline` (the newer replacement) still allocates a `lit` pair and a colour array per edge pixel. `Painter.put`
   allocates `{n:[..], h}` and a colour per pixel (`base.js:67`). `polygon()` allocates `xs` per scanline (`pixel.js:162`). `toData()`
   allocates 3 new typed arrays per upload (`pixel.js:236`).
   Fix: hoist the neighbour tables to module constants and write colours straight into `A[]`. Use a reusable scratch `Int32Array` for `add`.
   Add `PixelCanvas.setRGB(x,y,r,g,b,h,nx,ny)` (no option objects) and use it in Painter/rig. Cache the `toData` buffers on the canvas
   (`this._exp ||= {albedo:new Uint8Array(n*4), nrm:..., emi:...}`) and fill them in place. Target: < 5 KB/frame.

6. **Characters re-rasterise and re-upload far more often than they change** (owners: player, enemies)
   Evidence: 67-183 KB/frame of `texSubImage2D`. Wren paints 80x72 + `computeNormals` + uploads 3 textures in **every `draw()`**
   (`game/player/wren.js:580-581`), so twice per sim step at 120 Hz and repeatedly while paused. Drowned, Wraith and Keeper set `alwaysRaster`
   (`enemies/base.js:323`), and bosses repaint 232x204 (Warden) or 270x196 (Matron) canvases at 12 fps (about 570 KB per raster).
   Fix: rasterise from `update()` only when the quantised pose frame or secondary state changed (a `dirty` flag), never from `draw()`.
   Upload only the painted bounding box (`texSubImage2D` with a sub-rect, tracked in `PixelCanvas.set`). Replace `alwaysRaster` with
   a frame-rate gate (e.g. 24 fps).

7. **The renderer and scene make throwaway objects for every queued item and light** (owner: systems)
   Evidence: `renderer.js:452/463` build an item object and a `toBuf` array (`:448`) per sprite/rect. `:635/640` spread `{...this._fog, ...fogc}`
   and call `rgbf()` (which re-parses hex) per layer per frame. `:442` allocates `this.cam` and `camera.view` allocates another object
   (`engine/camera.js:60`). `scene.js:122` copies `{...l}` per light per frame. `scene.js:101` does `filter().map()` and `:109` `filter()` per step.
   `particles.js:57` allocates a colour array and an options object per particle per frame (with 2048 particles that is about 6k objects/frame), and
   `particles.js:29` allocates one object per emitted particle. In main.js, `game.enemies.filter` / `flareEvents.filter` run every step (l.591/599).
   Fix: give items a pool (`this._pool[i] ||= {}`, then reset fields), have `toBuf` write into `this._bx/_by`, precompute layer fog colours in
   `setEnvironment`, mutate a cached per-light object, swap-remove dead entities in place, and use a ring-buffer/SoA particle pool.

8. **WebGL context loss is unhandled, so the black screen is permanent** (owner: systems)
   Evidence: after `WEBGL_lose_context.loseContext()` the `webglcontextlost` event fires but is not prevented, so
   `restoreContext` gives "context restoration not allowed". The loop keeps calling into the dead context (122 frames), and
   there are 0 non-black pixels after the restore attempt. Real triggers are GPU resets, driver updates, iGPU memory pressure (see issue 1), and macOS GPU switching.
   Fix: in `game/main.js` after creating the renderer, add
   `canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); loop.paused = true; })` and
   `canvas.addEventListener('webglcontextrestored', () => { renderer.rebuild(); clearCache(); loadRoom(game.roomId, {x, y}); loop.paused = false; })`.
   Add `Renderer.rebuild()` (programs, `_makeTargets`, UBO, `QuadBatch`, `whiteSet`, a new `Atlas`) by factoring out the constructor body at
   `renderer.js:391-421`. Also guard `render()` with `if (gl.isContextLost()) return;`.

9. **Unvalidated save data can freeze the game or make Wren immortal** (owner: systems)
   Evidence: `{"maxHp":1000000}` makes the HUD draw 10⁶ flame sprites per frame (`game/systems/hud.js:61`): 143 ms/frame, frozen.
   `{"hp":"abc"}` is accepted as a string (`state.js:38` `Object.assign(st, o)`), so `hp <= 0` is never true.
   Fix: in `state.js loadState`, after the assign, clamp everything: `st.maxHp = int(o.maxHp, 1, 12, 5); st.hp = int(o.hp, 1, st.maxHp, st.maxHp);
   st.embers = int(o.embers, 0, 1e7, 0); st.heartShards = int(o.heartShards, 0, 3, 0)`, accept `flags` only if it is a plain object, set
   `wayflame.x/y` to null unless finite, and drop `lostEmbers` unless x/y/n are finite. Defence in depth: `hud.js:61` loop to `Math.min(st.maxHp, 12)`.

10. **The pipeline still renders at full rate while paused, and input allocates every step** (owner: systems)
    Evidence: after `blur` the sim freezes (OK), but `loop.js:33` still calls `render()` every rAF: 30 full frames per 0.5 s plus Wren raster + upload
    on an unfocused window, which is battery drain on laptops. `input.js:33-47` allocates `this.pad = {}`, `this.state = {}`,
    `new Set([...Object.keys...])`, `releaseFlag = {}` and a `forEach` closure every step.
    Fix: in `Loop._tick`, `if (this.paused && this._renderedPaused) return; this._renderedPaused = this.paused;` (menus that animate can set
    `loop.dirty = true`). Rewrite `Input.update` over a fixed `ACTIONS` array with persistent boolean maps.

11. **Canvas sizing wastes fill at DPR 2 and letterboxes badly on common panels** (owner: systems)
    Evidence: `main.js:583` sizes the backbuffer to `innerWidth*dpr`, so a 1440p window on a Retina display gets 5120x2880 (+0.9 ms GPU for the upscale alone).
    1366x768 renders 2x with 57% of the screen black, and 3840x400 is 93% black. `renderer.js:603` integer-only scale.
    Fix: size the canvas to exactly `S*480 x S*270` device pixels (S = the integer fit), centre it with CSS, and set `width/height` CSS to `S*480/dpr`.
    That removes the black border fill and caps the upscale cost. Offer an optional "fill" mode (fractional scale with sharp-bilinear: nearest at
    integer scale, then a 1-px linear blend) so 1366x768 can use about 2.84x instead of 2x.

12. **Cold room loads are fine on an M3 Pro but nothing amortises them; district import failures are silent** (owners: lead (rooms/index.js), district-A, systems)
    Evidence: cold loads take 45-257 ms (A_showcase 257, B5 202, B1 188, A1 149) against 10-30 ms warm. On a 3x slower CPU A_showcase/B5/B1 exceed 500 ms, and
    the load runs inside the door fade (0.1 s out), so it shows as a hitch. `withDistrict()` (`game/rooms/index.js:15-26`) re-runs
    `d.layers(room)` / `d.fg(room)` on every load. During this review a transient `C/util.js` export error made district C and D fail to import,
    and `rooms/index.js:7` swallowed it (`catch { return []; }`), so those rooms would have loaded with no kit.
    Fix: memoise `withDistrict` per room id. After each `loadRoom`, pre-warm the door-graph neighbours with `requestIdleCallback(() =>
    ROOMS[n] && withDistrict(ROOMS[n]) + build their cached sprites)`. Log district/manifest import failures with `console.error` and show them in
    the `?debug=1` HUD.

### Minor / notes
- `renderer.js:704 _uploadLights` does not reject non-finite x/y/radius/intensity. The new shader guards stop the visible NaN blowup, but add
  `if (!Number.isFinite(x+y+r+I)) continue;` on the CPU side. Enemies' `+0.137/+0.071` nudge (`enemies/base.js` `light()`/`safeLight`)
  can now be removed.
- `_drawItems` re-sorts every list each frame with a closure comparator (`renderer.js:683`). This is fine at about 100 items. With pooled items, use a
  stable insertion sort on the z buckets.
- `QuadBatch.flush` re-binds the VAO and buffer and uploads with `bufferSubData` per flush. With 37-52 draws that is fine.
- Each atlas page holds 3 RGBA8 textures: `nrm.b` (height) and `emi.a` (always 255) are mostly wasted.
- The per-draw timer-query split (`__passes`) overstates small passes. Use it for ranking only.
