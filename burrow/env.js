// Burrow: constants and the uniforms every part of the picture shares.
import * as THREE from 'three/webgpu';
import { uniform, uniformArray } from 'three/tsl';

// ---- the density volume: a lattice of samples CELL metres apart
export const CELL = 0.75, NX = 512, NY = 128, NZ = 512;
export const OX = -192, OY = -70, OZ = -192;                 // world position of sample (0,0,0)
export const CH = 32, CNX = NX / CH, CNY = NY / CH, CNZ = NZ / CH, NCHUNK = CNX * CNY * CNZ;
export const WATER_Y = -30;                                   // the water table
// the light volume: one sample per two cells
export const LCELL = 1.5, LX = 256, LY = 64, LZ = 256;

export const U = {
  time: uniform(0),
  sunDir: uniform(new THREE.Vector3(0.4, 0.8, 0.3).normalize()),     // towards the sun (or the moon at night)
  sunColor: uniform(new THREE.Color(1, 0.95, 0.85)),
  skyZenith: uniform(new THREE.Color(0.2, 0.4, 0.8)),
  skyHorizon: uniform(new THREE.Color(0.7, 0.8, 0.9)),
  ambient: uniform(new THREE.Color(0.3, 0.4, 0.55)),                 // sky light on an open, upward surface
  night: uniform(0),
  fogDensity: uniform(0.0016),
  // shadow maps
  sunVP: uniform(new THREE.Matrix4()), sunMapSize: uniform(2048), sunCenter: uniform(new THREE.Vector3()), sunRange: uniform(70),
  lampVP: uniform(new THREE.Matrix4()), lampMapSize: uniform(1024),
  lampPos: uniform(new THREE.Vector3()), lampDir: uniform(new THREE.Vector3(0, 0, 1)), lampOn: uniform(1),
  lampColor: uniform(new THREE.Color(1.0, 0.82, 0.55)),
  // the cross-section
  xray: uniform(0), cutPoint: uniform(new THREE.Vector3()), cutNormal: uniform(new THREE.Vector3(0, 0, 1)),
  // sonar
  pingPos: uniform(new THREE.Vector3()), pingT: uniform(100),
  // camera, for the passes that rebuild rays from depth
  camPos: uniform(new THREE.Vector3()), camRot: uniform(new THREE.Matrix3()), tanFov: uniform(new THREE.Vector2(1, 1)),
  near: uniform(0.08), far: uniform(1600),
  playerPos: uniform(new THREE.Vector3()), playerFade: uniform(1),
  wind: uniform(new THREE.Vector2(1, 0.3)),
  exposure: uniform(1),
  dust: uniform(1), bounce: uniform(0.26),
};

// things buried in the hill (filled in by world.js once the height map exists)
export const FEAT = {
  geodes: [0, 1, 2, 3, 4].map(() => new THREE.Vector4(0, -500, 0, 2.4)),
  hollow: new THREE.Vector3(), hollowR: new THREE.Vector3(13, 6.5, 10),
  lake: new THREE.Vector3(), lakeR: new THREE.Vector3(25, 8.5, 18),
  cellar: new THREE.Vector3(), cellarH: new THREE.Vector3(2.9, 1.35, 2.2),
  emitters: [],                                             // vec4 position + radius, with a colour each
};
export const MAX_EMIT = 12;
export const emitPos = []; export const emitCol = [];
for (let i = 0; i < MAX_EMIT; i++) { emitPos.push(new THREE.Vector4(0, -500, 0, 1)); emitCol.push(new THREE.Vector4(0, 0, 0, 0)); }
export const UF = {
  geodes: uniformArray(FEAT.geodes),
  hollow: uniform(FEAT.hollow), hollowR: uniform(FEAT.hollowR),
  lake: uniform(FEAT.lake), lakeR: uniform(FEAT.lakeR),
  cellar: uniform(FEAT.cellar), cellarH: uniform(FEAT.cellarH),
  emitPos: uniformArray(emitPos), emitCol: uniformArray(emitCol),
};

export const GEODE_COLORS = [
  new THREE.Color(0.25, 0.95, 1.0), new THREE.Color(0.75, 0.4, 1.0), new THREE.Color(1.0, 0.62, 0.2),
  new THREE.Color(0.35, 1.0, 0.55), new THREE.Color(1.0, 0.35, 0.6),
];
