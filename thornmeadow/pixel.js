// Pixel-stable rendering helpers, shared by the adventure, Survivors and the reference scenes.
//
// The world is drawn into a small render target and blown up to hard pixels. If the camera moves by a
// fraction of one of those pixels, every edge in the scene lands on a different pixel each frame and the
// whole picture crawls and shimmers. So the camera is snapped to the pixel grid on its own right / up axes,
// the scene is drawn one pixel larger on every side, and the leftover fraction is applied when the target is
// blown up to the screen, in screen pixels: the picture glides smoothly but every texel stays put.
// The sun's shadow camera gets the same treatment against the shadow-map grid.
import * as THREE from 'three';

// Three looks, picked with ?res= (the \\ key cycles them):
//   default     fine pixels: the snapped, dithered pixel look on a grid FINE times finer than the classic one, so it
//               stays chunky but crisp on a 4K screen. Rounded characters and pointed foliage (SHAPES).
//   ?res=smooth native resolution with 4x MSAA, no snapping and no pixel dither (HIRES), same shapes.
//   ?res=pixel  the classic chunky low-res look with the blocky shapes.
// The reference-scenes page always stays classic: it recreates pixel-art references 1:1.
const RES = location.pathname.includes('/scenes/') ? 'pixel' : new URLSearchParams(location.search).get('res');
export const LOOKS = ['fine', 'smooth', 'pixel'];
export const LOOK_NAME = RES === 'smooth' || RES === 'pixel' ? RES : 'fine';
export const HIRES = LOOK_NAME === 'smooth';
export const SHAPES = LOOK_NAME !== 'pixel';
export const FINE = LOOK_NAME === 'fine' ? 2 : 1;   // scene pixels per classic pixel, along each axis
// URL query for the next look, for the \\ key
export function nextLookSearch() {
  const q = new URLSearchParams(location.search), n = LOOKS[(LOOKS.indexOf(LOOK_NAME) + 1) % LOOKS.length];
  if (n === 'fine') q.delete('res'); else q.set('res', n);
  return q.toString();
}
export const MARGIN = 1;   // extra low-res pixels drawn on each side, to cover the sub-pixel shift

const _r = new THREE.Vector3(), _u = new THREE.Vector3(), _f = new THREE.Vector3();
// Call after positioning / orienting the camera. rows = height of the low-res target in pixels.
// Moves the camera onto the pixel grid and returns the sub-pixel remainder [x, y] in low-res pixels.
export function snapCamera(camera, rows, out = [0, 0, 0, 0]) {
  camera.updateMatrixWorld();
  if (HIRES) { out[0] = out[1] = out[2] = out[3] = 0; return out; }   // nothing to snap to: glide freely
  const e = camera.matrixWorld.elements;
  _r.set(e[0], e[1], e[2]); _u.set(e[4], e[5], e[6]); _f.set(-e[8], -e[9], -e[10]);
  // size of one pixel at the ground point under the centre of the view
  const dist = _f.y < -1e-3 ? camera.position.y / -_f.y : 30;
  const ppx = camera.isOrthographicCamera ? (camera.top - camera.bottom) / camera.zoom / rows
    : 2 * dist * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / camera.zoom / rows;
  const a = camera.position.dot(_r) / ppx, b = camera.position.dot(_u) / ppx;
  const as = Math.round(a), bs = Math.round(b);
  camera.position.addScaledVector(_r, (as - a) * ppx).addScaledVector(_u, (bs - b) * ppx);
  camera.updateMatrixWorld();
  out[0] = a - as; out[1] = b - bs; out[2] = as; out[3] = bs;   // remainder, then the whole-pixel position
  return out;
}

// Keep the directional light's shadow map on a fixed world grid, so shadow edges don't crawl as it follows.
const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _t = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
export function snapShadow(sun, x, z, dir, dist = 60) {
  const cam = sun.shadow.camera, texel = (cam.right - cam.left) / sun.shadow.mapSize.x;
  _x.crossVectors(UP, dir).normalize(); _y.crossVectors(dir, _x);
  _t.set(x, 0, z);
  const a = _t.dot(_x), b = _t.dot(_y);
  _t.addScaledVector(_x, Math.round(a / texel) * texel - a).addScaledVector(_y, Math.round(b / texel) * texel - b);
  sun.target.position.copy(_t);
  sun.position.copy(_t).addScaledVector(dir, dist);
}

// GLSL for the post pass: where to read the (margin-padded) low-res target for this screen pixel.
// uRes = low-res size without the margin, uOff = sub-pixel remainder from snapCamera.
export const SAMPLE_GLSL = HIRES ? /* glsl */`
uniform vec2 uOff;
vec2 srcUv(vec2 uv, vec2 res) { return (uv * res + ${MARGIN.toFixed(1)}) / (res + ${(2 * MARGIN).toFixed(1)}); }` : /* glsl */`
uniform vec2 uOff;
vec2 srcUv(vec2 uv, vec2 res) { return (floor(uv * res + uOff) + 0.5 + ${MARGIN.toFixed(1)}) / (res + ${(2 * MARGIN).toFixed(1)}); }`;

// The games use an orthographic camera: with perspective, anything standing up off the ground (grass, trees,
// characters) slides by a different fraction of a pixel than the ground under it, so it crawls however the
// camera is snapped. Ortho keeps the whole picture rigid, like the hand-drawn references.
// viewH = world height seen on screen (what a 30-degree lens would show at distance D: 2 * D * tan 15deg).
// The view tilts down at about 40 degrees, like the references: low enough that trunks, walls and cliff faces
// show their sides, high enough that the ground still reads as a map. TILT = [height, back] per unit of distance.
export const TILT = [0.64, 0.77];
export function makeCamera() { return new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 260); }
export function frameCamera(camera, D, aspect) {
  const h = 2 * D * Math.tan(THREE.MathUtils.degToRad(15)) / 2;
  if (camera.top === h && camera.right === h * aspect) return;
  camera.top = h; camera.bottom = -h; camera.right = h * aspect; camera.left = -h * aspect;
  camera.updateProjectionMatrix();
}
