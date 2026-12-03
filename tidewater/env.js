// Tidewater: the weather, shared by every module.
// One number, `storm` (0 calm .. 1 full gale), is turned here into wind, light and colour.
// The values live in TSL uniforms so that the sky, the sea and the boat all read the same weather.
import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';

export const G = 9.81;

export const U = {
  time: uniform(0),
  storm: uniform(0),
  windDir: uniform(new THREE.Vector2(1, 0)),        // the direction the wind blows TOWARD (x, z)
  windSpeed: uniform(4),
  sunDir: uniform(new THREE.Vector3(0, 1, 0)),
  sunColor: uniform(new THREE.Vector3(1, 1, 1)),    // radiance of the sun as it lights things (already dimmed by cloud)
  sunVis: uniform(1),                               // 0..1, how much of the disc and its glitter gets through
  zenith: uniform(new THREE.Vector3()),
  horizon: uniform(new THREE.Vector3()),
  ambient: uniform(new THREE.Vector3()),            // sky light arriving on an upward surface
  cloudCover: uniform(0.4),
  cloudLit: uniform(new THREE.Vector3()),
  cloudDark: uniform(new THREE.Vector3()),
  fogDensity: uniform(0.00008),
  flash: uniform(0),                                // lightning, 0..~3
  flashDir: uniform(new THREE.Vector3(1, 0.3, 0)),
  waterDeep: uniform(new THREE.Vector3()),
  waterScatter: uniform(new THREE.Vector3()),
  rain: uniform(0),
};

const lerp = (a, b, t) => a + (b - a) * t;
const sat = x => Math.min(1, Math.max(0, x));
const smooth = (a, b, x) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
function mix3(out, a, b, t) { out.set(lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)); return out; }

// Three key moods (linear colour): fair, overcast, gale.
const KEY = {
  zenith:  [[0.045, 0.16, 0.47], [0.16, 0.22, 0.30], [0.040, 0.050, 0.062]],
  horizon: [[0.44, 0.58, 0.74], [0.42, 0.47, 0.51], [0.19, 0.22, 0.24]],
  ambient: [[0.34, 0.46, 0.62], [0.30, 0.34, 0.38], [0.11, 0.13, 0.15]],
  cloudLit:  [[1.35, 1.24, 1.08], [0.62, 0.64, 0.66], [0.25, 0.28, 0.31]],
  cloudDark: [[0.36, 0.43, 0.56], [0.20, 0.23, 0.26], [0.035, 0.044, 0.054]],
  deep:    [[0.004, 0.035, 0.075], [0.006, 0.030, 0.045], [0.006, 0.022, 0.028]],
  scatter: [[0.012, 0.30, 0.27], [0.03, 0.20, 0.18], [0.05, 0.15, 0.135]],
};
function key3(out, k, s) {
  const a = KEY[k];
  return s < 0.5 ? mix3(out, a[0], a[1], smooth(0, 0.5, s)) : mix3(out, a[1], a[2], smooth(0.5, 1, s));
}

export const state = {
  storm: 0,            // the eased value actually in use
  target: 0,           // where the weather is heading
  mode: 'auto',        // 'auto' | 'manual'
  clock: 0,            // seconds into the weather cycle
  windAngle: 0.5,
  sunLight: new THREE.Color(),
  ambientLight: new THREE.Color(),
  fogColor: new THREE.Color(),
  sunIntensity: 1,
};

export const CYCLE = 230;                 // seconds for calm -> gale -> calm
// The automatic weather: a long fair spell, a build, a blow, a clearing.
export function cycleStorm(t) {
  const u = (t % CYCLE) / CYCLE;
  if (u < 0.22) return 0.04 + 0.06 * Math.sin(u * 30);
  if (u < 0.52) return lerp(0.07, 1, smooth(0.22, 0.52, u));
  if (u < 0.74) return 0.94 + 0.06 * Math.sin(u * 40);
  return lerp(1, 0.05, smooth(0.74, 0.97, u));
}

const sunBase = new THREE.Vector3();
export function updateEnv(dt, time) {
  const st = state;
  if (st.mode === 'auto') { st.clock += dt; st.target = cycleStorm(st.clock); }
  st.storm += (st.target - st.storm) * (1 - Math.exp(-dt * (st.mode === 'auto' ? 1.2 : 0.35)));
  const s = st.storm;

  U.time.value = time;
  U.storm.value = s;
  st.windAngle = 0.55 + 0.35 * Math.sin(time * 0.011) + 0.12 * Math.sin(time * 0.037);
  U.windDir.value.set(Math.cos(st.windAngle), Math.sin(st.windAngle));
  U.windSpeed.value = lerp(4.2, 25, Math.pow(s, 1.15));

  // a low, warm afternoon sun; it sinks a little into the murk as the weather closes in
  const el = lerp(0.36, 0.30, s), az = 2.25;
  sunBase.set(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)).normalize();
  U.sunDir.value.copy(sunBase);
  const vis = Math.pow(1 - smooth(0.15, 0.85, s), 1.5);
  U.sunVis.value = vis;
  const sunI = lerp(0.05, 3.4, vis);
  U.sunColor.value.set(1.0, lerp(0.80, 0.86, vis), lerp(0.70, 0.66, vis)).multiplyScalar(sunI);
  key3(U.zenith.value, 'zenith', s);
  key3(U.horizon.value, 'horizon', s);
  key3(U.ambient.value, 'ambient', s);
  key3(U.cloudLit.value, 'cloudLit', s);
  key3(U.cloudDark.value, 'cloudDark', s);
  key3(U.waterDeep.value, 'deep', s);
  key3(U.waterScatter.value, 'scatter', s);
  U.cloudCover.value = lerp(0.36, 1.0, smooth(0.0, 0.9, s));
  U.fogDensity.value = lerp(0.00011, 0.0016, Math.pow(s, 1.7));
  U.rain.value = smooth(0.45, 0.85, s);

  // lights for the ordinary (lit) materials: boat, buoys
  const f = U.flash.value;
  st.sunIntensity = sunI;
  st.sunLight.setRGB(U.sunColor.value.x, U.sunColor.value.y, U.sunColor.value.z);
  st.ambientLight.setRGB(U.ambient.value.x + f * 0.2, U.ambient.value.y + f * 0.22, U.ambient.value.z + f * 0.28);
  st.fogColor.setRGB(U.horizon.value.x, U.horizon.value.y, U.horizon.value.z);
}
