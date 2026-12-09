# Wind Waker graphics study

An opt-in experiment on Texgen's existing characters and worlds. Open **Menu → Wind Waker · graphics study**, or [the study deep link](https://rnaud.github.io/playground/texgen/#asset=village&study). Compare the original look, move the sun, change day/sunset/moonlight palettes, and disable lighting to inspect the painted base. **Back to world** plays the same scene with this look. The default remains Village Green's N64 style.

[Visual comparison and findings](studies/wind-waker/) · [Reproducible inspector](analysis/wind_waker.py)

## What was actually inspected

The original GameCube US revision 0, disc ID **GZLE01**, stored as lossless RVZ. Selected resources were extracted with decomp-toolkit **v1.8.3**, without rebuilding or running a decompiled executable. The input archive SHA-1 was `91679751f556c3807759f521fd9bb34ada44461c`. Original disc data and decoded texture sheets stay in the local reference workspace, outside this published repository.

The inspection covers `res/Object/{System,Always,Link}.arc` and `res/Stage/sea/Room44.arc` (Outset Island). It reads BTI headers, base-level pixels, J3D TEX1 texture bindings, and MAT3 colour-stage inputs / texture-coordinate generators. It does **not** implement the complete GX material state, animation, alpha stages, raster lighting registers, or all mip-level pixels.

| Archive | Texture bindings | Unique base images within archive | Formats |
|---|---:|---:|---|
| System | 2 | 2 | I4, CMPR |
| Always | 121 | 86 | I4, CMPR, C4, C8, IA4, I8, IA8 |
| Link | 243 | 108 | I4, CMPR, C4, C8, IA4, I8, IA8 |
| Outset Room44 | 20 | 19 | CMPR, I4, IA4, C4 |

**386 bindings, 210 unique decoded images across the sample; zero parse errors.** Bindings are not unique textures: a model can bind the same pixels multiple times. These counts describe this sample, not the whole game. Nineteen images in a room archive are not the whole visible island; shared objects and actors live elsewhere. Twelve bindings report more than one mip level; all others in this sample report one. Dimensions range from small colour swatches to tall atlases, including 128×512; a universal 64×64 rule would be wrong.

## Toon light is a material operation

`System/dat/toon.bti` is **256×8 I4**, one mip, linear minification/magnification, clamp wrapping. Its centre row has 119 zero samples, an 18-sample transition through the other 14 intensity values, then 119 full-intensity samples. This is two broad bands with a softened boundary. Our default analytic ramp is centred at 0.5 with a 0.035 half-width, guided by that observation; it is not a bit-exact reconstruction of the texture/filter/lighting combination.

`System/dat/toonex.bti` is **256×256 CMPR**, one mip. Its red channel varies horizontally and green vertically, yielding black/red/green/yellow regions with filtered transitions. It is a two-dimensional lookup, not an ordinary surface colour texture.

The game's resource loader replaces textures whose names begin `ZA` with the shared toon image, and `ZB` with toonEX. [Resource loader, lines 70–111](https://github.com/zeldaret/tww/blob/ebb9a6cca231f82e3f9addea9b058f2d1b68b88e/src/d/d_resorce.cpp#L70) (pinned source revision below).

In the extracted Link `bdl/cl.bdl`, the `face` and `ear` materials bind `linktexS3TC` and `ZBtoonEX`. They generate the second texture coordinates from **COLOR0 through SRTG**, and use three colour TEV stages: palette lookup, base-texture multiplication, and an additional lookup contribution. The `eyeL` material uses separate `eyeh.1` and `hitomi` textures and two colour stages. The game does not apply one generic two-band shader to every facial surface.

A simpler observed example, Always `krock_00.bdl/lambert3`, binds `Kisi04` and `toon`. Stage one interpolates between C0 and KONST using TEXC; stage two multiplies that result by the base texture. That explains the useful transferable idea:

**vertex lighting → interpolated colour → lookup coordinates → palette combination → painted texture → fog**

Lighting is not just a fixed white directional light. Environment code sets actor/background palettes, lights and fog; some rooms reverse the light/shadow assignment, and some paths use a second light. [Environment implementation](https://github.com/zeldaret/tww/blob/ebb9a6cca231f82e3f9addea9b058f2d1b68b88e/src/d/d_kankyo.cpp#L1763).

## Texture and shape observations

The decoded Outset sheet contains broad painted stone cracks, architectural atlases with bands and trim, large foliage shapes, an opaque ground patch, and several separate intensity/alpha shoreline masks. Small expressive marks sit inside larger quiet colour regions. Link's face, pupils, brows and equipment use different textures and material arrangements. These observations favour deliberate shapes, silhouette, expression and material-specific rules over simply reducing the number of light bands.

Our replacement recipes cover grass, masonry, rock, dirt, sand, wood, leaves, water and a cloud mask. Other materials still use the existing procedural patterns with the study's reduced grain and contrast; they have not all been re-authored. Texgen's existing low-poly character proportions, rigid pieces, terrain shapes and facial construction remain visibly different from Wind Waker. This experiment tests whether the rendering direction fits them.

## Water is a separate pipeline

The original ocean loads `B_SEA_TEX0AND2` twice with different LOD biases and `B_WYURAYURA_TEX1` as distortion input. It updates texture matrices and configures indirect texturing and three TEV stages. Shorelines in Room44 have additional dedicated masks. [Sea drawing code, lines 685–818](https://github.com/zeldaret/tww/blob/ebb9a6cca231f82e3f9addea9b058f2d1b68b88e/src/d/actor/d_a_sea.cpp#L685).

Our water uses original procedural cellular foam, two scrolling samples, and a sine UV warp. It borrows the separation of masks, colour and motion; it does not reproduce the original indirect TEV combiner or shoreline system.

## Prototype decisions and limits

- Two constant light bands on both characters and scenery, with slightly lighter environment shadows; palette-driven backdrops and a separate water path. Organic figure normals are smoothed within individual parts so UV seams do not become light seams.
- Three chosen environment palettes, a world-space sun, shared fog colour, adjustable cutoff/softness, and a base-texture switch. Palette RGB values are art direction choices, not sampled original lighting registers.
- Generated RGBA8 64×64 textures are a convenient browser default, not a claim about GameCube storage. The source sample includes CMPR, indexed and intensity formats.
- Trilinear mip filtering, up to 4× anisotropy, and a derivative-width floor at toon boundaries reduce texture and lighting shimmer. A 2048² directional depth map adds coloured cast shadows, with bilinear comparison filtering, a slope-dependent bias and a texel-snapped light-space origin. Coverage is local (28-unit half-width in play, 80 for world inspection) with a faded boundary; this is a browser approximation, not the original GX shadow system. Gameplay retains the study’s full resolution, with rendering up to 2× CSS dimensions, instead of silently enabling the N64 320-pixel output mode. No screen-space noise or temporal dithering. This is not a guarantee against all aliasing: geometry silhouettes and alpha-cut foliage still need separate treatment; no temporal antialiasing is implemented.
- No PBR highlights, normal-map relief, generic black outlines, or Wii U HD lighting additions in this study path. N64 look/filter options remain available for the original styles.
- GLB export contains the static geometry and base textures. This custom browser lighting/water shader is not baked or exported as a portable material. PNG/CLI exports contain only generated texture art.
- Style changes rebuild the scene as other workbench changes do; player position can resume from Deep dive, but scene actors and collectible state are rebuilt. This is a graphics study, not a saved-game editor.

## Reproduce the asset inspection

Requires Python 3 + Pillow and [decomp-toolkit v1.8.3](https://github.com/encounter/decomp-toolkit/releases/tag/v1.8.3). Use your local disc path; keep the output outside the repository.

```sh
mkdir -p /tmp/ww-study/archives /tmp/ww-study/resources
# dtk reads RVZ directly, avoiding a full ISO conversion.
dtk vfs cp -q /path/game.rvz:files/res/Object/System.arc /path/game.rvz:files/res/Object/Always.arc /path/game.rvz:files/res/Object/Link.arc /path/game.rvz:files/res/Stage/sea/Room44.arc /tmp/ww-study/archives
for name in System Always Link Room44; do
  dtk rarc extract -q -o "/tmp/ww-study/resources/$name" "/tmp/ww-study/archives/$name.arc"
done
python3 texgen/analysis/wind_waker.py /tmp/ww-study/resources /tmp/ww-study/inspection
python3 -m unittest discover -s texgen/analysis -p 'test_wind_waker.py'
```

The inspector emits `report.json`, per-archive contact sheets and deduplicated PNGs. Synthetic tests cover tiled I4, RGBA8 planes, GX bit expansion, CMPR subtile order / weighted interpolation / transparent RGB, and truncated inputs. CMPR is not decoded as ordinary little-endian DXT1.

## Primary references

- [zeldaret/tww](https://github.com/zeldaret/tww/tree/ebb9a6cca231f82e3f9addea9b058f2d1b68b88e), inspected revision `ebb9a6cca231f82e3f9addea9b058f2d1b68b88e`.
- [noclip.website](https://github.com/magcius/noclip.website/tree/2cebac2a5d1d7c44535397a14f51e764ca823767), inspected revision `2cebac2a5d1d7c44535397a14f51e764ca823767`: [BTI header](https://github.com/magcius/noclip.website/blob/2cebac2a5d1d7c44535397a14f51e764ca823767/src/Common/JSYSTEM/JUTTexture.ts), [J3D TEX1/MAT3](https://github.com/magcius/noclip.website/blob/2cebac2a5d1d7c44535397a14f51e764ca823767/src/Common/JSYSTEM/J3D/J3DLoader.ts), [GX texture decoding](https://github.com/magcius/noclip.website/blob/2cebac2a5d1d7c44535397a14f51e764ca823767/rust/src/gx_texture.rs), [GX colour texture-coordinate generation](https://github.com/magcius/noclip.website/blob/2cebac2a5d1d7c44535397a14f51e764ca823767/src/gx/gx_material.ts), and [Wind Waker resource bindings / Room44 identification](https://github.com/magcius/noclip.website/blob/2cebac2a5d1d7c44535397a14f51e764ca823767/src/ZeldaWindWaker/Main.ts).

This is an original procedural rendering experiment informed by source and local asset inspection, not a port of Nintendo's renderer or a distribution of the reference disc's assets.

## Validation

- 23 existing Node tests pass, including every material in every style. All 525 original N64 style/material outputs remain byte-identical to the previous main revision for seed 27.
- Five synthetic texture-decoder tests pass. The selected original archives decode without errors.
- Chrome and mobile-emulated WebKit pass the study control, palette, light toggle, sun, mip-filter, comparison, shared-link and in-world jump checks.
- The existing experience audit passes all 27 playable characters and ten worlds, swapping, touch input, responsive layouts, Deep dive and PNG export. Chrome tested the default experience; WebKit tested the study look. These are browser engine checks, not a physical iPhone certification.
- Visual comparison page checked at desktop and phone widths, including image loading and keyboard-accessible comparison sliders.

Run the browser checks while serving the repository on port 8766:

```sh
node texgen/tests/wind-waker-browser.mjs chromium /tmp/ww-chrome
node texgen/tests/wind-waker-browser.mjs webkit /tmp/ww-webkit
```

Set `PLAYWRIGHT_MODULE` to the installed Playwright module path when it is not available as a package.

## Cel-shading iteration — 7 December

The first prototype used a toon ramp on figures but left scenery on continuous diffuse light, omitted directional cast shadows, and accidentally re-enabled the N64 low-resolution output when returning to gameplay. Those gaps weakened the look considerably. This revision addresses all three, removes partial emissive bypasses from non-emissive face materials, cleans up terrain albedo, and aligns sky/fog colour handling. Existing geometry and animated rigs remain unchanged.

The new `tests/waker-cel-browser.mjs` checks actual rendered pixels on a white sphere for **both** figure and scenery materials. In Chrome and WebKit, approximately 94% of surface pixels occupy the two constant bands; the remaining pixels form the narrow filtered transition. It also verifies that cast-shadow toggling changes the rendered image, reconstructs the same world-space light after camera rotation, and confirms the shadow matrix remains unchanged for a 0.0001-unit translation inside the same shadow texel.

A 60-frame controller run/jump sequence is rendered and captured in both engines. No WebGL errors occurred. Mobile-emulated WebKit also passes the existing 27-character/ten-world experience audit. These checks reduce regressions; they do not establish a perfect perceptual match or prove zero aliasing under every camera and device. The original game's silhouettes, facial materials, two-dimensional toonEX lighting and authored scenery remain distinct from this prototype.

```sh
# Default server port for this additional audit is 8767.
node texgen/tests/waker-cel-browser.mjs chromium /tmp/ww-cel-chrome
node texgen/tests/waker-cel-browser.mjs webkit /tmp/ww-cel-webkit
```

## Authored-world iteration — 7 December

[Gullwind Coast](index.html#asset=waker_coast&style=ww&hero=mariner) adds an original island composition rather than applying the material study to another N64 layout. Curved shore contours surround a harbour and three-cottage clearing. A visible lookout anchors the upper shelf, reached by a continuous graded path. The main route is about 62 world units from arrival to lookout; the side paths lead to cottages and the beach ramp leads to the jetty.

- `waker-models.js` supplies seven reusable props: broad-crowned tree, curved palm, cottage with swept eaves, tapered lookout, sailboat, lathed jar and flower clump. Cottage gables follow the same curved profile as the roof; a triangular gable would intersect the roof halfway down the slope.
- `waker-art.js` contains nine original UV-space vector compositions. Three-colour masks use hand-placed paths and polygons, with quiet fields around grass, rock strata, tiles, timber grain, leaves and decorative wind motifs. They work through the existing synchronous browser and CLI generator. `node texgen/analysis/waker_art_sheet.mjs` rebuilds the public source-art atlas.
- Mariner and Islander introduce distinct proportions, simple clothing blocks and almond-shaped eyes with working eyelid swaps. They use the articulated Texgen rig, including knees and elbows. All 29 characters remain available from the in-world picker.
- Sea foam uses sparse curved strokes; a dedicated thin shoreline ribbon traces the island. The world retains the two-band lighting, directional cast shadows and mipmapped full-resolution display from the prior iteration.

The first visual pass exposed overly busy ocean cells and walls protruding through the curved cottage roofs. A second corrected these and softened cliff marks. A third connected the cottage paths, closed path corners, added grass edges and grouped flower planting, and checked views from normal player height. The cottage detour caught a jar blocking the approach; it was moved beside the house. Raising the upper path slightly above the plateau removed coplanar flicker. The visual study publishes the final island, arrival and character views alongside the source-art atlas.

Validation: all 23 Node tests pass; 525 original N64 texture outputs are byte-identical to `3b0d49a` at seed 27. Chrome and mobile-emulated WebKit traverse the ascent, descent, cottage detour, beach and jetty through the real movement controller, with no position warps between checkpoints. Both check a jump and an airborne character swap; WebKit also checks the touch Jump button. The full WebKit experience audit passes all 29 characters, eleven worlds, touch input, responsive layouts, same-page Deep dive and PNG export. No shader errors were observed.

```sh
# Serve the repository on port 8768, or set TEXGEN_URL.
node texgen/tests/waker-coast-browser.mjs chromium /tmp/coast-chrome
node texgen/tests/waker-coast-browser.mjs webkit /tmp/coast-webkit
```

This is a small original exploration, not a reconstruction of Outset Island or Nintendo's characters. Buildings are exterior props and the moored sailboat is scenery. Facial acting, wind-driven scenery animation, material-specific GX lighting and the original ocean system remain differences. Browser checks do not replace a physical iPhone test or prove that first-time players will find the route unaided.


## Cast and expression iteration — 7 December

The [coastal cast study](CAST.md) adds eight original silhouette families, sixteen independent proportion controls, seeded relatives, and articulated coastal characters. The reference study separates head, shoulders, waist, hips, segment lengths, extremities and posture, with comparison images at a fixed camera scale. The broader cast includes children, elderly figures, stocky and lanky adults, broad upper bodies and broad lower bodies. These are authored design interpretations, not extracted meshes or exact original-model measurements.

Twelve facial moods and eleven matching gestures now accompany greeting, conversation and listening. Seven coastal residents share six body families and react to the player and one another. Expression and cast workshop visits preserve current-world progress; the earlier rebuild limitation still applies to changing worlds or seeds. Facial shading is per actor even when materials are shared. The [visual study](studies/wind-waker/#cast) includes the cast comparison and continuous performance recording.

The subsequent torso audit decodes six original neutral-pose body meshes and samples their cross-sections. It corrects the too-high waist and overlapping, elliptical torso/pelvis construction in all coastal figures, including the earlier Mariner and Islander. See the [torso findings and measurements](CAST.md#torso-correction-why-the-first-pass-looked-inflated).

## Gullwind Isles: a generated island round the coast (8 December)

`#asset=waker_isles&wseed=N` builds a seeded island of 160–230 m with the hand-made Gullwind Coast (`waker_coast`, unchanged) at its middle. With no `wseed`, a random one is picked and written into the address.

- `isles-plan.js` is pure data and needs no three.js. `planIsles(seed)` is deterministic. It has three random streams: layout, buildings and dressing.
  - Layout: an outline that follows the core coast across the bay, then terraces (a headland with one or two tiers, field shelves) with graded ramps, the cove, and an islet with a footbridge.
  - Buildings: frontage along streets, hamlets, and specials (a long quay with jetties, the market ring, the green, a windmill, a lighthouse and a beacon).
  - Dressing: trees, rocks, boats, stalls, lamps and so on.
- The plan's districts:
  - `core`, `harbour`, `market`, `green`, `cove`, `fields`, `orchard`, `headland` and `islet`;
  - 120–250 homes, each with a door;
  - workplaces tagged with trades from `TRADES`, and gathering places;
  - a walk graph (nodes `{id,x,y,z,kind}`, edges `[a,b,len]`, `spawn`);
  - a 0.5 m height grid (`heights {x0,z0,step,n,data}`) with `heightAt(x,z)`, plus `route(from,to)` and `nearestNode`.
- `planData(p)` is the JSON-safe export.
- `validatePlan(p)` checks the plan:
  - every edge can be walked (no step over 0.5 m per 0.5 m, nothing in the way);
  - every home and place can be reached from the spawn, and every district has somewhere to be;
  - the home count is within range.
  If a seed fails, it is retried with the next attempt; seeds 1–100 all pass within 7 attempts.
- `waker-isles.js` builds the world.
  - The core's own build runs through a proxy that batches its statics.
  - New ground is drawn as cliffs, quay walls, beaches and terraces. Roads and ramps are ribbons; the bridge and the jetties are built from parts.
  - Buildings and props are made by `waker-isles-models.js`: 12 house kinds with swept roofs, plus boats, a windmill, a lighthouse, a beacon, stalls, carts, fences, lamps, haystacks, beehives, fruit trees and more. Their colours come from a palette picked per seed.
  - Everything merges by material and 64 m chunk: about 310–320 draw calls in an aerial of the whole island, 150–230 at ground level, and 140–165k triangles (people excluded).
- `tests/isles.test.mjs` covers:
  - the core matching `waker-world.js`;
  - determinism;
  - reachability over 16 seeds;
  - the height grid;
  - routes into the old village;
  - the world build.
