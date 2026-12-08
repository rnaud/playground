// Undermine: constants and the uniforms every part of the picture shares.
import * as THREE from 'three/webgpu';
import { uniform, uniformArray } from 'three/tsl';

// ---- the ground: a block of samples CELL metres apart, street level at y = 0
export const CELL = 0.5, NX = 160, NY = 48, NZ = 80;
export const OX = -40, OY = -20, OZ = -20;                       // world position of sample (0,0,0)
export const CH = 16, CNX = NX / CH, CNY = NY / CH, CNZ = NZ / CH, NCHUNK = CNX * CNY * CNZ;
export const STREET = 4.2, KERB = 6.6;                           // carriageway half width, pavement edge

// what a sample is made of (stored as id * 16 in the green channel)
export const MAT = { AIR: 0, LOAM: 1, CLAY: 2, GRAVEL: 3, ROCK: 4, BRICK: 5, CONCRETE: 6, RUBBLE: 7, PIPE: 8, ROAD: 9 };
export const MAT_NAMES = ['air', 'loam', 'clay', 'gravel', 'rock', 'brick', 'concrete', 'rubble', 'water main', 'road bed'];
export const MAT_COLORS = [[0.1, 0.1, 0.1], [0.2, 0.13, 0.075], [0.42, 0.2, 0.1], [0.42, 0.38, 0.32], [0.22, 0.23, 0.26], [0.45, 0.17, 0.11], [0.52, 0.51, 0.48], [0.24, 0.17, 0.11], [0.2, 0.22, 0.24], [0.12, 0.12, 0.12]];

export const MAX_LIGHTS = 14, MAX_STRAIN = 12;
const lp = [], lc = [], sp = [];
for (let i = 0; i < MAX_LIGHTS; i++) { lp.push(new THREE.Vector4(0, -500, 0, 1)); lc.push(new THREE.Vector4(0, 0, 0, 0)); }
for (let i = 0; i < MAX_STRAIN; i++) sp.push(new THREE.Vector4(0, -500, 0, 0));
export const LIGHT_POS = lp, LIGHT_COL = lc, STRAIN_PTS = sp;

export const U = {
  time: uniform(0),
  // camera, for the passes that rebuild rays from depth
  camPos: uniform(new THREE.Vector3()), camRot: uniform(new THREE.Matrix3()), tanFov: uniform(new THREE.Vector2(1, 1)),
  near: uniform(0.05), far: uniform(400),
  // the miner's lamp
  lampVP: uniform(new THREE.Matrix4()), lampPos: uniform(new THREE.Vector3()), lampDir: uniform(new THREE.Vector3(0, 0, 1)),
  lampOn: uniform(1), lampColor: uniform(new THREE.Color(1.0, 0.78, 0.5)), lampPower: uniform(2.4), lampRange: uniform(22), lampCone: uniform(0.8),
  // night above
  moonDir: uniform(new THREE.Vector3(-0.35, 0.8, -0.45).normalize()), moonColor: uniform(new THREE.Color(0.16, 0.21, 0.34)),
  skyTop: uniform(new THREE.Color(0.004, 0.007, 0.02)), skyLow: uniform(new THREE.Color(0.035, 0.03, 0.045)), dawn: uniform(0),
  // small lights: street lamps, the cellar bulb, lanterns on the props, torches
  lightPos: uniformArray(lp), lightCol: uniformArray(lc),
  strain: uniformArray(sp),
  // the cutaway
  xray: uniform(0), cutZ: uniform(-100), cutFade: uniform(0),
  waterY: uniform(-100), waterTable: uniform(-12),
  dust: uniform(1), exposure: uniform(1), alarm: uniform(0), hurt: uniform(0), underwater: uniform(0),
  vaultLo: uniform(new THREE.Vector3()), vaultHi: uniform(new THREE.Vector3()),
};
