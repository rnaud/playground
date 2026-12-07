// Browser approximation of the material ideas documented in WIND_WAKER.md.
// This is not a GX/TEV emulator, and these colours are chosen, not disc measurements.
import * as T from 'three';
export const WAKER_PALETTES = {
  day: { shade: [0.43, 0.52, 0.64], light: [1.0, 0.98, 0.88], sky: [0.30, 0.67, 0.83] },
  sunset: { shade: [0.52, 0.39, 0.63], light: [1.0, 0.78, 0.48], sky: [0.87, 0.58, 0.48] },
  night: { shade: [0.19, 0.28, 0.49], light: [0.56, 0.75, 0.81], sky: [0.09, 0.19, 0.36] },
};
export const WAKER = {
  shade: { value: new T.Vector3() }, light: { value: new T.Vector3() }, sky: { value: new T.Color() }, background: new T.Color(),
  direction: { value: new T.Vector3() }, threshold: { value: 0.5 }, softness: { value: 0.035 }, enabled: { value: 1 },
  palette: 'day', azimuth: 135,
};
export function setWakerPalette(name) {
  const p = WAKER_PALETTES[name]; if (!p) return;
  WAKER.palette = name; WAKER.shade.value.fromArray(p.shade); WAKER.light.value.fromArray(p.light); WAKER.sky.value.setRGB(...p.sky); WAKER.background.setRGB(...p.sky).convertSRGBToLinear();
}
setWakerPalette('day');
const sun = new T.Vector3();
export function wakerSunDirection() {
  const a = WAKER.azimuth * Math.PI / 180;
  return sun.set(Math.cos(a), 1.0, Math.sin(a)).normalize();
}
export function updateWakerLight(camera) {
  wakerSunDirection();
  WAKER.direction.value.copy(sun).transformDirection(camera.matrixWorldInverse);
}
export function drawWakerRamp(canvas) {
  const ctx = canvas.getContext('2d'), w = canvas.width, h = canvas.height;
  for (let x = 0; x < w; x++) {
    let t = T.MathUtils.clamp((x / (w - 1) - WAKER.threshold.value + WAKER.softness.value) / Math.max(0.001, 2 * WAKER.softness.value), 0, 1); t = t * t * (3 - 2 * t);
    const c = WAKER.shade.value.clone().lerp(WAKER.light.value, t);
    ctx.fillStyle = `rgb(${c.toArray().map((v) => Math.round(v * 255)).join(',')})`; ctx.fillRect(x, 0, 1, h);
  }
}

// Organic figure surfaces share normals across UV seams. Prop corners keep their
// authored normals. The source geometry is cloned by app.js before this operation.
export function softenFigureNormals(g) {
  const p = g.attributes.position, n = g.attributes.normal, sums = new Map(), keys = [];
  for (let i = 0; i < p.count; i++) {
    const k = `${Math.round(p.getX(i) * 1e5)},${Math.round(p.getY(i) * 1e5)},${Math.round(p.getZ(i) * 1e5)}`;
    keys.push(k); const sum = sums.get(k) || new T.Vector3(); sum.add(new T.Vector3(n.getX(i), n.getY(i), n.getZ(i))); sums.set(k, sum);
  }
  for (const v of sums.values()) v.normalize();
  for (let i = 0; i < n.count; i++) { const v = sums.get(keys[i]); n.setXYZ(i, v.x, v.y, v.z); }
  n.needsUpdate = true;
}
