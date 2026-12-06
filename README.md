# Playground

Playable worlds, papercraft stories, and browser experiments.

**[Open the Playground on GitHub Pages](https://rnaud.github.io/playground/)**

Choose an experience from the preview cards on the homepage. Everything is served
as a static site; no build step is needed.

## Run locally

From the repository root:

```sh
python3 -m http.server 8765
```

Open [the local Playground](http://localhost:8765/).

GitHub Pages deploys automatically when changes are pushed to `main`, using the
workflow in `.github/workflows/pages.yml`.


## Texgen

[Texgen](texgen/) is the procedural N64 art workshop: textures, props, characters, monsters, animations, authored worlds and seeded world generation. It runs as part of this static site with its own vendored Three.js.

Open `/texgen/` on the local server. See [the workbench documentation](texgen/README.md) for browser controls, PNG/GLB/zip exports, the Node batch CLI and the preserved research notes.
