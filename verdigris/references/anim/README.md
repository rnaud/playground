# Animation references

Each folder: `f###.png` frames extracted at 12 fps from a 5 s Seedance 2.0 image-to-video clip (`_raw/*.mp4`,
480p), `contact.webp` (8 frames per row, frame 1 top-left), `metrics.txt` (auto-measured silhouette data),
`NOTES.md` (key poses + what to encode).

metrics.txt columns are in GAME PIXELS: the standing figure in frame 1 is normalised to 24 px tall; x/y are
relative to frame-1 feet centre, y up, +x = facing direction (Wren faces right). `top/bottom/left/right` =
silhouette bbox, `scarf L..R top` = teal pixel extent, `lantern x,y` = warm-glow centroid, last column = count
of near-white pixels (slash trails / sparks; a spike = an active hit frame). Lantern centroid is polluted by
fire VFX in the dash clip. Frames touching the top of the video are clipped at ~26.2.

Clips are 2D-ish pixel art (the model keeps a 'hi-res pixel' look); use them for POSES, TIMING and
SECONDARY MOTION, not as sprites. Re-draw at 24 px with the locked palette in docs/ART.md.
