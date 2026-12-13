# Libération visual review

Use the project's Nano Banana 3 pipeline for pixel art. Keep credentials and the raw art cache out of git.

- Check contact at 480 × 270 and enlarged. A stationary character, prop or shadow needs a visible support at the collision height. Check both ends, seams, scrolling and camera shake. Carry both players, guards and civilians with moving supports. Recheck the first frame after a support disappears.
- Compare heads and torsos against a standing reference across every pose. Keep the pivot at the soles or the seated contact point. Never resize a kneeling or falling person to fill a standing box. Review entire cycles in both directions, including transitions, for waist gaps and sliding.
- Keep scenery behind walkable surfaces. Check both Métro trains with crates in front, the Seine below the wharf and through the wave troughs, and the tower lifts through the transition to the summit. Play the approach, boarding and exit at speed.
- Check effects both on a floor and in midair. Only the ground version can have a foot. Check the outermost pixels and the last smoke frames.
- Inspect door prompts from the ground and the air, signs against nearby lamps, pilots inside both facing directions of each vehicle, and lingering effects as a train exits.
- Check the actual selected frame IDs for both alternate heroes across all loadouts. A generic fallback can hide missing poses.
- Watch the boss defeat through the final score with two players. Repeat with both players pressed against one screen edge and in reverse order. Check fleeing soldiers, the crowd's feet, hands and flags, shadows, and overlap with the wreck and text.

- Test Down + Jump on stacked ledges, moving roofs and every vehicle. Check the dedicated action, a quick release during hit-stop and holding Down after exit. Compare the crouched head against both a high shot and one through the beret. Check upward and diagonal fire while moving in both directions.
- For balance comparisons, start each district on its own with the same seeds, no invulnerability or continues. Compare holding Right + Fire, adding deliberate vehicle boarding, and active play. Recheck the full campaign with both player counts.

Run `node tools/check-motion.mjs` and `node tools/check-grounding.mjs` from this directory. For visual changes, inspect rendered gameplay and the exported video when one is provided. A green test cannot establish that a pose looks natural.
