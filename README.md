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


## Village life

[Village life](village/) is texgen's Wind Waker study island with its seven people brought to life by three small models running in the browser: a language model decides what each of them does next and writes their side of every conversation, SprongMotion makes every motion from words as it is needed, and KittenTTS speaks every line. See [how it is put together](village/README.md).

## Texgen

[Texgen](texgen/) opens in a playable N64-style world with 27 switchable characters and creatures. Menu → Deep dive opens the complete procedural art workshop: textures, props, animations, authored worlds and seeded world generation. It runs as part of this static site with its own vendored Three.js.

Open `/texgen/` on the local server. See [the workbench documentation](texgen/README.md) for browser controls, PNG/GLB/zip exports, the Node batch CLI and the preserved research notes.
