# Ideas: pushing three.js further

A running shortlist of things to build next. Tick them off as they land.

- [x] **Tidewater: a GPU fluid ocean you can sail.** FFT ocean with foam, subsurface scattering and buoyancy, with wave heights read back for boat physics. WebGPU compute through TSL; storms are the showpiece. → `tidewater/`
- [x] **Murmuration: a million boids as the game.** Flocking with spatial hashing entirely in compute shaders; you steer a hawk through a starling cloud at dusk. → `murmuration/`
- [ ] **Kiln: real-time path-traced still lifes.** A progressive path tracer (three-gpu-pathtracer or a custom BVH in compute) renders ceramic, glass and liquid with true caustics and depth of field. You arrange the objects, and the image resolves like a photo developing.
- [x] **Planetfall: seamless orbit-to-ground planet.** Quadtree cube-sphere LOD, a logarithmic depth buffer, precomputed atmospheric scattering and volumetric clouds. One continuous descent from space to a blade of grass. → `planetfall/`
- [ ] **Cloud Atlas: a volumetric weather sandbox.** Raymarched clouds with temporal reprojection, god rays and lightning that lights the volume from inside. You paint pressure fronts and watch storms build.
- [ ] **Loom: cloth and soft-body toy.** Position-based dynamics on the GPU gives tearable fabric, ropes and jelly, with a wind you conduct. A tactile sibling to Chimes and Sand3D.
- [x] **Erosion: a living terrain.** Hydraulic and thermal erosion simulated in compute shaders, so rivers carve canyons in real time as you raise mountains and pour rain. The result could be exported as a level for Thornmeadow or The Long Noon. → `erosion/`
- [ ] **Non-Euclid: a portal-and-impossible-space puzzle house.** Stencil-buffer portals, recursive rendering, rooms bigger inside than out, and gravity that changes per doorway.
- [ ] **Splat Cinema: relightable, animated gaussian splats.** Takes The Long Noon's splat renderer further: splats that deform, dissolve into particles, cast shadows and respond to dynamic lights. A walk-through dream sequence where scenes morph into each other.
- [x] **Colossus: procedural creature with IK and fur.** A huge walking beast with procedural gait (full-body IK), shell-and-fin fur and muscle jiggle, which you climb. → `colossus/`

## Second batch

- [x] **11. Ember: fire and smoke you can light.** A 3D fluid solver in compute shaders (advection, pressure projection, vorticity confinement, combustion) drives raymarched volumetric fire and smoke that lights the scene around it. You build and feed a campfire in a night forest, and the wind carries it. → `ember/`
- [ ] **12. Glasshouse: real-time global illumination.** A Victorian greenhouse lit only by bounced light, using radiance cascades or voxel cone tracing. Move the sun, open shutters, carry a lantern, and watch coloured glass spill light across every surface with no baking.
- [x] **13. Burrow: a smooth, fully diggable world.** A density field meshed on the GPU (marching cubes or surface nets in compute) so you can tunnel, carve caves and pile earth anywhere, with triplanar materials and light shafts through the holes you make. → `burrow/`
- [x] **14. Pour: liquid as particles.** A million-particle fluid (MLS-MPM or PBF in compute) rendered with screen-space fluid surfacing, refraction and foam. Pour honey, water and ink between glass vessels, tilt the table, mix colours. → `pour/`
- [x] **15. Topple: destruction at scale.** Tens of thousands of rigid bodies with pre-fractured Voronoi pieces, stacking and sleeping, on Rapier or a GPU solver. Set up domino runs and demolitions, then replay them in slow motion. → `topple/`
- [x] **16. Festival: a crowd of a hundred thousand.** Fully animated characters drawn with vertex-animation textures and instancing, steered by flow fields. A lantern festival where the crowd parts around you, gathers at stages and releases lights at midnight. → `festival/`
- [ ] **17. Event Horizon: a black hole you can orbit.** Per-pixel geodesic raymarching for true gravitational lensing, a Doppler-shifted accretion disc, an Einstein ring of the starfield, and time dilation shown on the ship's clock as you fall closer.
- [ ] **18. Resonance: sound made visible.** Two million particles settle into Chladni figures on plates and membranes driven by notes you play on a built-in synth, in 2D and on 3D shells. A sibling to Chimes where the audio is the simulation's input.
- [x] **19. Mycelia: growth simulations in 3D.** Ten million slime-mould agents, reaction-diffusion and differential growth running on the surfaces of sculptures, so patterns creep, branch and bloom over them in time-lapse. You seed, feed and prune. → `mycelia/`
- [ ] **20. Clay: sculpt with signed distance fields.** A sculpting tool where every stroke is a smooth-blended SDF brush, raymarched live with soft shadows, ambient occlusion and subsurface clay shading, with mesh export so the result can go into another playground piece.
