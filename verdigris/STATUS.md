# VERDIGRIS — global status

Every agent: read this first, append to the CHANGELOG at the bottom when you finish (date, agent role,
files touched, what changed, what's known-broken). Keep entries short. Do not rewrite others' entries.

## Layout
- `index.html` — game entry. `?room=<id>` start room, `?x=&y=` spawn, `?shot=1` hides HUD/title for
  screenshots, `?debug=1` overlays.
- `engine/` — engine (no libraries). `game/` — game content. `tools/` — dev tools.
- `docs/DESIGN.md` design bible, `docs/research.md` research, `docs/ENGINE.md` engine API,
  `references/` (user = source of truth, locked = approved generated refs, gen = raw generations).
- `reviews/` — critic reports, one file per round per critic.
- Tools: `tools/hf.mjs` (Higgsfield image/video gen; inputs need public URLs — commit+push the image,
  then use https://raw.githubusercontent.com/rnaud/playground/claude/interesting-leakey-567cc2/verdigris/...),
  `tools/shot.sh <url> <out.png> [w h waitms]` (composited GPU screenshot via headless Chrome).
  A dev server serves the worktree root at http://localhost:8140/ (game at /verdigris/).

## Phase
- [ ] R0 research · [ ] R0 art bible + locked refs · [ ] R0 engine core
- [ ] R1 content build · [ ] R1 critique · [ ] R2 fixes · [ ] R2 critique · [ ] R3 polish

## Open issues
(none yet)

## CHANGELOG
- 2026-12-02 lead: created project skeleton, DESIGN.md, tools/hf.mjs, tools/shot.sh, user refs.
- 2026-12-02 research: wrote docs/research.md (metroidvania design, game-feel numbers, camera, pixel rendering, SDF/JFA deferred lighting pipeline, animation, engine; final 'Recommendations for Verdigris' section with exact constants). No code touched.
- 2026-12-02 art director: docs/ART.md (art bible: global style rules, per-district palettes sampled from
      user refs, lighting, Wren palette + silhouette rules, enemy/boss/prop/HUD specs). references/locked/
      (31 images: Wren model sheet + pose sheets + anim bases, 6 district keyframes + 2 alts, 6 enemies +
      lineup, 4 bosses, props, wayflame/ability shrines, 2 tilesets, HUD mock), references/LOCKED.md (rules
      per image), references/gen/ (all raw candidates), references/anim/ (9 sets x 61 frames @12fps with
      contact sheets, metrics.txt, NOTES.md). Known: generated keyframes draw Wren ~2x too large vs the
      24-px game scale; tilesets flatter than refs; jump clip is low (poses only). Tools: grok-imagine-image-2.0
      was the best image model (fast, faithful); qwen edit good for scale/ref4 fidelity; z-image failed.
- 2026-12-02 engine builder: R0 engine core + vertical-slice test room. Files: `engine/{gl,pixel,renderer,
      physics,anim,particles,camera,input,audio,loop,scene}.js`, `game/{main,props,testroom,placeholder-player}.js`,
      `index.html`, `docs/ENGINE.md` (API, room format, pipeline), `docs/shots/engine-*.png`.
      Renderer: 480x270 view in 482x272 buffers + sub-pixel upscale; MRT G-buffer, JFA SDF soft shadows,
      ≤64 lights (UBO), hemi ambient, halos, fog sheets, steam volumes, water reflections, god rays, bloom,
      grade + banded Bayer quantise; `?debug=albedo|normal|light|sdf|occ|emissive|fog|bg`, `?bench=N`,
      `?autoplay=1`. Test room matches ref1 composition (causeway, tower in fog, columns, boulders, chains,
      lamp, steam, foliage). ~0.7 ms/frame on M-series (headless bench). Research §8 constants adopted.
      Known: no OKLab palette LUT yet; bg layers unlit; doors/room transitions are data only;
      `game/placeholder-player.js` is a stand-in to be replaced by the real Wren module.
