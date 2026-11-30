# A world from code

A house, its furniture and the land around it, walkable in first person. All 100 objects
are [Sand3D](https://sandflow.ai/sand3d/) programs: Python source that is run in the
browser and meshed live. No 3D model files are shipped.

- `data/world.json` holds the 100 programs with their attributions (CC BY 4.0, Sandflow):
  household pieces and jointed ones from the objaverse, SimReady and articraft sets, and
  trees, shrubs, flowers, rocks and garden pieces from the Nature set. The trees, shrubs,
  rocks and most flowers are the Nature set's "realistic" style, built at a reduced level
  of detail (`lod`), about 10K to 215K triangles each. Each entry also says how big the object
  should stand, and which parts to leave out (many Nature objects come on their own patch
  of soil or snow).
- `worker.js` runs the programs in Web Workers (up to four) with Pyodide and the port in
  `../sand3d-live/sand3d.py`, so walking stays smooth while the world builds.
- `world.js` meshes each result with `../sand3d-live/build.js`, merges it by surface, places
  it by `layout.js`, and handles walking, collisions, naming what you look at, and opening
  jointed objects.
- `look.js` is how surfaces look. Sand3D gives each part a material kind and a flat colour,
  with no textures or UVs. This keeps each part's roughness, metal, coat and glass, and adds
  fine detail by kind, projected without UVs: for wood, floorboards, fabric, leather, stone,
  bark, plaster, tiles, roof tiles and earth from photographs (`assets/photo/`), for leaves
  and metals from noise. A photograph's colour is divided by its own average and tints the
  part, so each part keeps the colour its program gave it. A brown part that names only
  plastic is treated as wood.
- `assets/` holds what is not made from code: eleven photographed surfaces and one
  photographed sky, all from [Poly Haven](https://polyhaven.com) (CC0), 6 MB in all.
- `grass.js` is the lawn: one patch of blades that follows the walker.
- `layout.js` is the floor plan and the scatter rules.

It is drawn with three.js's WebGPU renderer. A browser without WebGPU gets the same picture
through WebGL 2 (`?webgl` forces that), but takes several times longer to settle.

Lighting is a sun with soft shadows and a photographed sky that fills the shade; the sun is
found in the photograph and the lamp set to it. Indoors there are three layers. The house
holds a grid of light probes, one every 90 cm: from each its surroundings are photographed
all round and reduced to how much light arrives from each side, then twice more for bounced
light, so a wall is brighter by a window and dimmer in a corner. Each room's middle is also
photographed all round, and that picture is what the room's surfaces mirror. And the floors
darken under and around the furniture, from a picture of how near each piece hangs over
them. The probes are baked over the few seconds after the build, a handful a frame, and the
rooms change over to them when they are done. By day the ceiling lamps only fill; each casts
shadows, redrawn only when something indoors changes.

After the scene is drawn: ambient occlusion, reflections of what is on screen in smooth
surfaces (floors, worktops, water, metal), frames blended over time for steady edges, a
light bloom, the AgX curve, an eye that adapts between indoors and outdoors, and a lens's
corner fall-off and fine grain. Household parts get their extruded edges eased by 3.5 mm, a
finish the programs do not ask for. `?quality=low` draws the scene alone, with none of
these and no probes.

Made by this page, not by Sand3D: the house shell, terrain, pond and grass. The sky and most
surface detail are Poly Haven photographs.

On an Apple M3 Pro, in Chrome with WebGPU and Pyodide already downloaded, a first visit
builds in about 22 seconds and the probes take 7 more; later visits skip Python (each
program's result is kept in IndexedDB; `?fresh` ignores that) and build in about 7. The scene
is about 7.3 M triangles and then holds 60 frames a second at 1200 x 800 indoors and out; its
cost per frame beyond that has not been measured, nor has anything slower. Through WebGL 2
the same machine needs 38 seconds to build and 23 for the probes.

What keeps it quick: the scene is drawn once, and everything after reads that pass; the
house shell and all the furniture that stands still are each one mesh per material; no light
is added or removed after the first frame (under WebGPU that recompiles every material);
sun shadows are redrawn only when the walker moves 8 m on or something outdoors changes;
trees and rocks are separate objects, so those out of view are skipped; the crosshair is
tested against a coarse grid of each object, not its triangles; and from indoors only 40% of
the grass is drawn.

That grid (cells of 4 cm for furniture, up to 30 cm for the largest rocks) records where each
object's surfaces are. The walker is stopped by the cells an object fills between shin and
shoulder, so a tree blocks at its trunk and an umbrella at its pole, not across its whole
box; the crosshair names what its ray actually meets, and not through the walls; and a piece
set `on` another rests on the surface under it (the worktop, not the top of the tap).

Parts that a program lays flush on one another (a worktop on its carcass, tea in a cup) are
each swollen by a different hair's breadth, at most 0.4 mm, so that coplanar faces do not
flicker.

Jointed objects open with E: the cabinet, the chest of drawers, the dryer, the garden gate;
the ceiling fan and the wind turbine spin.

Several household pieces come from the Nature set, whose furniture is shown weathered and
overgrown: their lichen, moss and snow parts are left out by name, but their colours stay as
written (the bed's mattress is an olive grey).

Not done: touch controls, doors that open and close (the interior ones stand open), and
curtains, rugs or pictures, which the datasets do not offer in a clean form.
