# Third-party notices for Million Trees

## glsl-studies

`shaders.js` adapts techniques and constants from [gokayfem/glsl-studies](https://github.com/gokayfem/glsl-studies), translated from GLSL to WGSL:

- `terrain/lib/01_glacial_trough.glsl`, `23_redwood_ravine.glsl`, `26_autumn_drumlins.glsl`, `27_birch_peat_upland.glsl`, `29_spruce_ice_lake.glsl`: the sky shape (square-root gradient, forward glow, halo), aerial perspective that takes the haze colour from the sky in the view direction, the analytic valley mist, the cool sky / warm bounce ambient split, the aspect-aware snow line, shore wetness and sheen, the distant canopy "tapestry" on the forest floor, the plane clouds lit by a second sample toward the sun, the foliage back-light with its chlorophyll tint and rim, the crown inner/outer colour gradient, and the Hill ACES tonemap fit.
- `liquids/lib/12_deep_water_swell.glsl`, `13_shore_break.glsl`, `15_river_riffle_over_cobbles.glsl`: the water Fresnel and reflection, depth absorption along the refracted path, the bed caustic hint, and the two-scale shore foam.

- `common/wind.glsl`: the travelling gust fronts and damped-spring wind response used for grass, undergrowth and trees.
- `volumes/lib/01_backlit_cumulus.glsl`, `20_second_scatter_cloud.glsl`: billowed cloud density, the forward scattering lobe, the multiple-scattering lobe and the height-dependent sky light of the volumetric cumulus.
- `leaves/lib/10_grass_blade.glsl`: light through the grass blades, their sheen and lighter tips.
- `plants/lib/11_sunflower_seed_head_packing.glsl`, `14_rose_petals.glsl`: the floret discs, ray petals and broad petals of the daisy, poppy and buttercup heads (`studies.js`).
- `plants/lib/12_birch_bark.glsl`, `13_pine_bark_plates.glsl`: the birch and pine bark textures (`studies.js`).
- `wear/lib/13_lichen_growth.glsl`, `fungi_marine/lib/04_sphagnum_moss_star_carpet.glsl`: the lichen-crusted stone and the moss carpet on the boulders (`studies.js`).
- `fibres/lib/01_milkweed_seed.glsl`: the drifting seed tufts and their forward-scattering glow (`studies.js`).
- `liquids/lib/14_rain_rings_on_a_pond.glsl`: the rain rings on the lakes.
- `volumes/lib/34_fogbow_to_rainbow.glsl`, `29_cirrus_ice_halo.glsl`: the rainbow angles and colours, and the 22° halo in the cirrus.

Used under the MIT License:

```text
MIT License

Copyright (c) 2026 Gökay Aydoğan

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
