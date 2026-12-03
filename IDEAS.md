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
