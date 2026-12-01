import * as THREE from 'three';
import { STYLES, getStyleMeta } from './lib/catalog.js';
import { InputState, GentleAudio } from './lib/common.js';

const params = new URLSearchParams(location.search);
const styleId = params.get('style') || 'lacquer';
const captureMode = params.get('capture') === '1';
const meta = getStyleMeta(styleId);

if (captureMode) {
  document.body.classList.add('capture-mode');
}

document.title = `${meta.title} · ${meta.subtitle}`;
document.documentElement.style.setProperty('--accent', meta.accent);
document.body.style.background = meta.bg;

const hudSub = document.getElementById('hudSub');
const hudTitle = document.getElementById('hudTitle');
const hudStatus = document.getElementById('hudStatus');
const hudGoal = document.getElementById('hudGoal');
const hudControls = document.getElementById('hudControls');
const hudNav = document.getElementById('hudNav');
const btnMute = document.getElementById('btnMute');

hudSub.textContent = meta.subtitle;
hudTitle.textContent = meta.title;
hudGoal.textContent = meta.goal;
hudControls.textContent = meta.controls;

for (const s of STYLES) {
  const a = document.createElement('a');
  a.className = 'pill' + (s.id === meta.id ? ' active' : '');
  a.href = `play.html?style=${encodeURIComponent(s.id)}`;
  a.textContent = s.title;
  hudNav.appendChild(a);
}

const canvas = document.getElementById('stage');
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
  preserveDrawingBuffer: captureMode,
});
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;

const input = new InputState(canvas);
const audio = new GentleAudio();
btnMute.addEventListener('click', () => {
  audio.muted = !audio.muted;
  btnMute.textContent = audio.muted ? 'Sound: Off' : 'Sound: On';
});

const api = {
  renderer,
  canvas,
  input,
  audio,
  captureMode,
  setStatus(text) {
    hudStatus.textContent = text;
  },
};

const MODULES = {
  lacquer: () => import('./styles/lacquer.js'),
  colorfield: () => import('./styles/colorfield.js'),
  symbolist: () => import('./styles/symbolist.js'),
  cel: () => import('./styles/cel.js'),
  aquatint: () => import('./styles/aquatint.js'),
  frottage: () => import('./styles/frottage.js'),
  surrealist: () => import('./styles/surrealist.js'),
  risograph: () => import('./styles/risograph.js'),
};

let demo = null;

async function boot() {
  const loader = MODULES[meta.id] || MODULES.lacquer;
  const mod = await loader();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(dpr);
  renderer.setSize(window.innerWidth, window.innerHeight, false);

  demo = mod.createDemo(api);
  if (demo.resize) demo.resize(window.innerWidth, window.innerHeight, dpr);

  window.addEventListener('resize', () => {
    const curDpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(curDpr);
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    if (demo && demo.resize) demo.resize(window.innerWidth, window.innerHeight, curDpr);
  });

  // Expose deterministic tick for screenshot capture
  window.__PAINTING_READY__ = true;

  let prev = performance.now();
  let elapsed = captureMode ? 2.4 : 0;

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0.001, (now - prev) / 1000));
    prev = now;
    elapsed += dt;
    if (demo) {
      demo.update(dt, elapsed);
      demo.render(elapsed);
    }
  }
  requestAnimationFrame(frame);
}

boot().catch((err) => {
  console.error(err);
  hudTitle.textContent = 'Failed to load demo';
  hudStatus.textContent = String(err);
});
