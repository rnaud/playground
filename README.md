# Playground

Playable worlds, papercraft stories, and browser experiments.

**[Open the Playground on GitHub Pages](https://rnaud.github.io/playground/)**

Choose an experience from the preview cards on the homepage. The website is
static and needs no build step.

## iPhone and Android

The [native Unity project](native/README.md) and the website share two sections,
[Games](https://rnaud.github.io/playground/#games) and [Tech Demos](https://rnaud.github.io/playground/#tech-demos).
The app includes 24 games and 20 demos. Village Life and Soft Machines require
network access and WebGPU. The native guide describes controls and mobile differences.
The iPhone app supports portrait and both landscape orientations, including the two displays on iPhone Duo. [Download the ARM64 Android APK](https://github.com/rnaud/playground/releases/latest/download/Playground-arm64.apk)
for a Retroid Pocket or see the project instructions for iPhone and TestFlight.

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
