# Worlds from a seed

The generated worlds are the latest work carried over from Jumpman's texgen working tree. They use the same textures, props, characters, interactions and player controller as the authored worlds.

Choose a generated world in the Object menu and set **World number**, or open `#asset=gen_meadow&wseed=27`. **New world** changes the seed. Changing the number while exploring restarts the player at the new world's spawn while keeping Explore mode active.

## Outdoor worlds

`planOutdoor(seed, biome)` is independent of Three.js. It creates stepped terrain, reserves a safe start, camp, high landmark and puzzle, connects them with roads and ramps, and selects a reachable secret away from the road. A plan is accepted only when the major sites have routes out and back, sufficient land is reachable, and the secret is separated from the road. Failed attempts retry deterministically, up to 200 attempts.

`buildOutdoor` turns that plan into geometry and dresses it with each biome's kit: meadow, ruins, snow or foundry. Named random streams separate terrain, site selection and dressing. Wet areas, reserved sites and road clearances constrain placement.

## Indoor worlds

`planIndoor(seed)` creates a central corridor and rooms on either side. The farthest room becomes a locked store, with its switch in an earlier room. `buildIndoor` adds walls, sliding doors, ceilings, furniture, staff, creatures and a yard, using the GoldenEye-style materials and props.

## Checks and limits

Run `node --test texgen/tests/*.test.mjs` from the repository root. The plan tests check reproducibility, outdoor reachability and indoor switch placement across multiple seeds. They check the planners; browser play checks are still needed to assess the finished geometry, interactions and performance.

The indoor role shuffle currently uses a seeded random sort comparator. It repeats in a given JavaScript engine, but identical room roles across different browser engines are not guaranteed.
