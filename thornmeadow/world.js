// Thornmeadow — the world: noise, ground, grass, flowers, trees, rocks, cliffs, water.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { HIRES, SHAPES, FINE } from './pixel.js?v=20261206b';

export const HALF = 110;             // the map spans -HALF..HALF on x and z
export const PPU = 8;                // ground texels per world unit
// hi-res bakes the ground finer (2.5x, 4400 x 4400) and filters it smoothly; the pixel look keeps PPU
const TPU = HIRES ? 20 : PPU * FINE;
const WPU = PPU * FINE;   // water texels per world unit in the pixel looks
export const START = { x: 0, z: 60 };
export const CAMP = { x: -7, z: 64 };
export const POND = { x: 40, z: 16, r: 11 };
export const SPRING = { x: 8.5, z: 55.5, r: 3.8 };   // a small pool by the start: water in the opening view, as in the references
export const CIRCLE = { x: -46, z: -6 };
export const ARENA = { x: 0, z: -82, r: 14 };
export const GATE = { x: 0, z: -63.8 };
export const CLIFF = { z0: -66, z1: -61.6, gap: 2.2 };
export const LOOKOUT = { x: -28, z: 24 };
export const WARCAMP = { x: 68, z: -14 };
export const MOLEFIELD = { x: -64, z: 8 };
export const HIVES = [{ x: 58, z: 30 }, { x: -72, z: -24 }];
export const HOLLOW = { x: 64, z: 50, r: 12 };
export const PEDDLER = { x: -13, z: 57 };
export const RUINS = [];              // filled by buildProps: where the ruins stand

// ---------- palette ----------
// One place for the colours of the world, so both games share them. ?look=<name> picks a preset; each of the
// bold ones matches a reference in thornmeadow/references/. Ramps run dark to light, colours are sRGB 0-255.
// canopies / bushes: [shade, mid, light] per hue; trees pick a hue by grove so colours come in patches.
const BASE = {
  ground: [[54, 90, 50], [66, 106, 60], [82, 120, 66]], tips: [[54, 94, 40], [98, 140, 54], [146, 180, 70]], tuftBase: [30, 60, 28],
  reeds: [[60, 96, 46], [96, 132, 60], [124, 154, 74]], reedBase: [34, 60, 30],
  leaves: [[24, 44, 26], [38, 68, 34], [58, 94, 42], [92, 128, 54], [138, 168, 74]], moss: [[62, 92, 44], [88, 120, 56]],
  path: [[98, 84, 58], [122, 104, 70], [146, 126, 86]], sand: [[132, 120, 84], [156, 142, 102], [178, 164, 122]],
  specks: ['rgba(196,178,122,0.75)', 'rgba(160,150,100,0.6)', 'rgba(26,52,24,0.6)'],
  turf: [[44, 80, 40], [62, 104, 54], [86, 124, 60], [132, 166, 74]],
  trunk: 0x4e3f30, stone: [0x8a8478, 0x726c62, 0x958f83], ruin: 0xb4aa96, pads: 0x4f8a3a, tent: [0x9a8a66, 0x8a7a58],
  water: [[30, 64, 70], [40, 84, 86], [58, 108, 100], [86, 128, 108], [150, 184, 164], [176, 196, 168]], waterGlow: 1,
  flowersWarm: [[246, 200, 52], [250, 214, 72], [244, 238, 210], [240, 186, 44]], flowersCool: [[232, 130, 166], [126, 132, 226], [146, 122, 218], [238, 158, 188]],
  flowerDensity: 1, flowerGlow: 0, grassDensity: 1, tuftScale: 1,
  bg: 0x2d4a26, hemiSky: 0xd0e6ff, hemiGround: 0x52703a, hemi: 1.6, sun: 0xfff0d2, sunI: 2.6, lantern: 0, lanternColor: 0xffb060,
  grade: { sat: 0.9, vib: 0, gain: [1.08, 1.04, 1.06], lift: [0.012, 0.01, 0.008], shadow: [0, 0, 0], high: [0, 0, 0] },
  mute: 0.5, gems: [0x5ae070, 0x4aa8ff, 0xff4a6a], gemOutline: false, pines: 0,
};
const G0 = { sat: 1.08, vib: 0.25, gain: [1.04, 1.03, 1.02], lift: [0, 0.004, 0.012], shadow: [-0.015, 0, 0.04], high: [0.035, 0.016, -0.01] };
const look = (o) => ({ ...BASE, mute: 0.95, gemOutline: true, ...o, grade: { ...G0, ...(o.grade || {}) } });
export const LOOKS = {
  // the original grade: one narrow band of olive green
  classic: BASE,
  // spring jewel greens (Dec 2026 first pass)
  jewel: look({
    ground: [[34, 96, 80], [78, 142, 60], [142, 182, 64]], tips: [[46, 116, 72], [128, 182, 58], [214, 230, 98]], tuftBase: [18, 62, 60],
    reeds: [[44, 110, 78], [110, 162, 62], [176, 204, 90]], reedBase: [18, 58, 58],
    leaves: [[12, 40, 50], [24, 80, 68], [46, 124, 64], [112, 172, 56], [190, 220, 88]], moss: [[60, 122, 66], [112, 160, 62]],
    path: [[166, 92, 54], [204, 124, 72], [234, 166, 104]], sand: [[182, 150, 100], [212, 182, 124], [236, 212, 156]],
    specks: ['rgba(244,214,120,0.85)', 'rgba(214,138,84,0.7)', 'rgba(12,56,56,0.6)'],
    bg: 0x1f4c40, hemiSky: 0xcfdcff, hemiGround: 0x34606a, hemi: 1.55, sun: 0xffe2a8, sunI: 2.95,
    grade: { sat: 1.05, vib: 0.4, gain: [1.07, 1.04, 1.0], lift: [0.006, 0.01, 0.03], shadow: [-0.02, -0.012, 0.055], high: [0.04, 0.022, -0.025] },
    gems: [0xff4fd0, 0x7ff6ff, 0xffd23a],
  }),
  // 1: hot-pink blossom over deep teal moss, beige stepping stones
  sakura: look({
    pathStyle: 'stones', torii: true, landmark: 'torii',
    ruin: 0xa89e8a,
    ground: [[12, 74, 70], [20, 116, 96], [54, 156, 104]], tips: [[18, 92, 80], [40, 138, 96], [104, 184, 96]], tuftBase: [8, 52, 52],
    reeds: [[20, 96, 80], [50, 140, 96], [110, 180, 100]], reedBase: [8, 50, 50],
    canopies: [[[110, 14, 44], [214, 44, 88], [255, 128, 156]], [[110, 14, 44], [214, 44, 88], [255, 128, 156]], [[120, 24, 60], [236, 76, 120], [255, 170, 190]], [[10, 56, 50], [30, 108, 80], [96, 160, 92]]],
    bushes: [[[10, 62, 52], [40, 126, 72], [116, 182, 84]], [[110, 14, 44], [214, 44, 88], [255, 128, 156]]],
    moss: [[30, 120, 80], [80, 160, 90]],
    path: [[150, 140, 112], [190, 178, 142], [218, 208, 172]], sand: [[160, 150, 120], [196, 186, 150], [224, 214, 180]],
    specks: ['rgba(255,110,150,0.9)', 'rgba(226,64,104,0.8)', 'rgba(6,46,42,0.6)'],
    turf: [[14, 70, 62], [22, 110, 90], [40, 140, 100], [90, 176, 104]],
    trunk: 0x4a2620, stone: [0x8c8676, 0x6c675a, 0x9a9282], pads: 0x2a8a60,
    water: [[8, 50, 56], [12, 78, 80], [20, 108, 100], [34, 140, 118], [110, 200, 170], [190, 232, 204]],
    flowersWarm: [[255, 104, 140], [236, 70, 106], [255, 160, 186], [214, 50, 84]], flowersCool: [[255, 120, 150], [240, 90, 124], [255, 190, 206], [200, 40, 76]], flowerDensity: 2.2,
    bg: 0x0c3a34, hemiSky: 0xdce6ff, hemiGround: 0x245a50, hemi: 1.6, sun: 0xfff0e0, sunI: 2.6,
    grade: { sat: 1.12, vib: 0.3 }, gems: [0xffd84a, 0x8cf8ff, 0xff7a2a],
  }),
  // 2: blue-white snow, dark snow-dusted pines, crimson shrubs, icy turquoise water, warm low sun
  winter: look({
    tent: [0x8a2a2a, 0x6a2424], landmark: 'crags', pineK: 1.3, groundStyle: 'snow', speckK: 1.2, fireI: 22,
    ruin: 0x9a948c,
    pines: 0.85, pine: [[10, 34, 48], [30, 76, 92], [222, 236, 250]],
    ground: [[150, 176, 216], [204, 220, 240], [240, 246, 255]], tips: [[150, 178, 216], [206, 222, 244], [250, 252, 255]], tuftBase: [104, 134, 180],
    reeds: [[110, 40, 60], [160, 50, 70], [200, 90, 100]], reedBase: [60, 30, 44], grassDensity: 0.35,
    canopies: [[[10, 34, 48], [26, 70, 86], [206, 224, 240]], [[12, 40, 54], [32, 80, 94], [220, 234, 248]], [[14, 30, 44], [36, 64, 84], [190, 210, 232]]],
    bushes: [[[60, 10, 28], [132, 26, 54], [196, 70, 92]], [[74, 16, 34], [150, 36, 62], [210, 90, 110]]],
    moss: [[200, 216, 240], [240, 246, 255]],
    path: [[118, 144, 188], [152, 176, 214], [186, 204, 232]], sand: [[170, 190, 220], [204, 218, 240], [232, 240, 252]],
    specks: ['rgba(140,166,214,0.7)', 'rgba(116,144,198,0.6)', 'rgba(150,40,70,0.7)'],
    turf: [[176, 196, 226], [204, 218, 240], [226, 236, 250], [246, 250, 255]],
    trunk: 0x3a2c28, stone: [0x8a7f76, 0x6c625a, 0x9a9088], pads: 0xd8e6f6,
    water: [[30, 100, 116], [54, 136, 144], [96, 176, 172], [150, 208, 204], [210, 240, 244], [244, 250, 255]],
    flowersWarm: [[200, 30, 60], [160, 20, 50], [230, 70, 90], [180, 40, 70]], flowersCool: [[190, 30, 64], [150, 24, 54], [220, 60, 84], [170, 36, 66]], flowerDensity: 0.7,
    bg: 0x8ea8d0, hemiSky: 0xb4ccff, hemiGround: 0x7894c0, hemi: 1.8, sun: 0xffe0c0, sunI: 2.1,
    grade: { sat: 1.06, vib: 0.2, shadow: [-0.03, -0.005, 0.05], high: [0.02, 0.012, 0] }, gems: [0xff3fc0, 0x10c0ff, 0xffa000],
  }),
  // 3: saffron grass, limestone paving, vivid turquoise water, dark olive trees, crimson bougainvillea
  mediterranean: look({
    pathStyle: 'cobble', landmark: 'ruin',
    ruin: 0xdcd0b8,
    ground: [[166, 100, 38], [204, 138, 56], [232, 176, 86]], tips: [[176, 106, 38], [222, 150, 62], [248, 198, 112]], tuftBase: [116, 68, 28],
    reeds: [[60, 110, 90], [90, 150, 120], [140, 190, 160]], reedBase: [40, 70, 60],
    canopies: [[[16, 46, 36], [38, 88, 58], [92, 132, 70]], [[20, 52, 40], [46, 96, 60], [110, 146, 76]], [[90, 8, 18], [180, 28, 38], [232, 72, 62]]],
    bushes: [[[20, 54, 40], [52, 104, 64], [120, 152, 80]], [[90, 8, 18], [180, 28, 38], [232, 72, 62]], [[30, 90, 90], [60, 150, 140], [120, 200, 180]]],
    moss: [[200, 140, 60], [230, 176, 90]],
    path: [[190, 180, 158], [220, 212, 192], [244, 238, 222]], sand: [[204, 192, 166], [228, 218, 196], [246, 240, 224]],
    specks: ['rgba(250,222,150,0.85)', 'rgba(150,84,30,0.7)', 'rgba(110,60,24,0.6)'],
    turf: [[150, 92, 34], [196, 132, 54], [224, 168, 80], [244, 200, 112]],
    trunk: 0x5a3424, stone: [0xc8bca6, 0xa89c86, 0xdccfb8], pads: 0x2a9a80,
    water: [[6, 104, 140], [12, 150, 168], [30, 192, 190], [80, 222, 210], [180, 250, 240], [236, 252, 244]],
    flowersWarm: [[230, 50, 44], [244, 204, 80], [252, 242, 222], [200, 36, 40]], flowersCool: [[60, 160, 170], [90, 190, 190], [40, 130, 150], [120, 200, 200]], flowerDensity: 0.8,
    bg: 0xa87036, hemiSky: 0xb8ccff, hemiGround: 0x8a6440, hemi: 1.5, sun: 0xfff4e0, sunI: 3.1,
    grade: { sat: 1.1, vib: 0.3, shadow: [-0.015, 0, 0.055], high: [0.03, 0.016, -0.01] }, gems: [0x5ff4ff, 0xff3fc0, 0x3a50ff],
  }),
  // 4: autumn dusk: red-orange canopies, golden straw grass over teal shade, glowing turquoise water, firelight
  ember: look({
    tent: [0xc4602a, 0x9a4420], mushrooms: 0xff5a3a, fireI: 30,
    tuftScale: 1.45,
    ruin: 0x9a8c80,
    pines: 0.12, pine: [[8, 34, 42], [24, 74, 80], [64, 124, 116]],
    ground: [[30, 70, 74], [52, 98, 94], [92, 124, 104]], tips: [[150, 130, 76], [222, 190, 110], [255, 232, 160]], tuftBase: [40, 60, 56], grassDensity: 1.5,
    reeds: [[120, 110, 70], [200, 176, 104], [246, 220, 150]], reedBase: [36, 50, 48],
    canopies: [[[90, 8, 20], [192, 38, 30], [252, 112, 50]], [[110, 12, 22], [214, 56, 34], [255, 140, 60]], [[90, 8, 20], [192, 38, 30], [252, 112, 50]], [[8, 38, 46], [28, 80, 86], [72, 132, 122]]],
    bushes: [[[10, 42, 50], [30, 86, 90], [80, 140, 130]], [[8, 36, 46], [24, 72, 84], [64, 120, 120]]],
    moss: [[40, 80, 80], [80, 110, 96]],
    path: [[86, 76, 66], [122, 106, 88], [160, 142, 114]], sand: [[90, 90, 90], [120, 116, 110], [150, 144, 134]],
    specks: ['rgba(230,200,130,0.75)', 'rgba(150,130,120,0.6)', 'rgba(6,26,34,0.6)'],
    turf: [[16, 44, 52], [30, 66, 70], [60, 90, 84], [120, 120, 90]],
    trunk: 0x4a2a20, stone: [0x4c4c54, 0x36363e, 0x5c5c64], pads: 0x1a8a80,
    water: [[8, 104, 116], [16, 160, 164], [50, 214, 196], [110, 240, 220], [200, 255, 240], [220, 255, 246]], waterGlow: 1.25,
    flowersWarm: [[236, 70, 206], [204, 44, 176], [252, 130, 232], [180, 30, 150]], flowersCool: [[230, 60, 200], [200, 40, 170], [250, 120, 230], [170, 30, 150]], flowerDensity: 0.6, flowerGlow: 0.6,
    bg: 0x10262c, hemiSky: 0x7088c8, hemiGround: 0x203040, hemi: 1.35, sun: 0xff9a50, sunI: 1.9, lantern: 9,
    grade: { sat: 1.12, vib: 0.3, shadow: [-0.02, 0, 0.05], high: [0.05, 0.02, -0.02] }, gems: [0xff4fd0, 0x7ff6ff, 0xfff27a],
  }),
  // 5: glow forest at night: crimson, violet and teal shrubs, glowing pool, lantern light
  glow: look({
    mushrooms: 0xff6a2a, lanterns: true, crystals: 0x6af0ff, fireI: 30,
    ruin: 0x7a8288,
    pines: 0.25, pine: [[6, 22, 26], [16, 50, 54], [40, 86, 84]],
    ground: [[30, 64, 62], [46, 88, 80], [72, 112, 94]], tips: [[28, 54, 54], [58, 94, 80], [108, 140, 110]], tuftBase: [14, 28, 32],
    reeds: [[100, 30, 70], [170, 50, 110], [220, 100, 160]], reedBase: [40, 16, 34],
    canopies: [[[56, 8, 30], [150, 20, 60], [222, 62, 104]], [[30, 14, 50], [82, 42, 124], [146, 96, 190]], [[6, 40, 52], [20, 104, 124], [72, 176, 188]], [[6, 22, 26], [18, 48, 52], [40, 80, 80]]],
    bushes: [[[56, 8, 30], [150, 20, 60], [222, 62, 104]], [[60, 16, 60], [140, 40, 120], [210, 100, 180]], [[6, 40, 52], [20, 104, 124], [72, 176, 188]]],
    moss: [[40, 70, 60], [70, 100, 80]],
    path: [[58, 60, 60], [84, 84, 80], [112, 110, 102]], sand: [[60, 66, 66], [80, 86, 84], [104, 108, 102]],
    specks: ['rgba(120,130,120,0.6)', 'rgba(220,80,160,0.6)', 'rgba(6,16,20,0.6)'],
    turf: [[18, 32, 36], [30, 50, 50], [44, 66, 62], [70, 90, 80]],
    trunk: 0x2e2420, stone: [0x5a6068, 0x44484e, 0x6a7078], pads: 0x20a090,
    water: [[6, 40, 50], [10, 80, 84], [30, 150, 140], [90, 220, 190], [180, 255, 230], [120, 240, 210]], waterGlow: 1.35,
    flowersWarm: [[255, 120, 60], [240, 90, 50], [255, 160, 80], [220, 80, 40]], flowersCool: [[230, 60, 170], [200, 40, 150], [250, 110, 200], [160, 40, 130]], flowerDensity: 0.7, flowerGlow: 0.8,
    bg: 0x0a1a1e, hemiSky: 0x70a0c0, hemiGround: 0x285048, hemi: 1.8, sun: 0x90a8ff, sunI: 0.8, lantern: 30,
    grade: { sat: 1.1, vib: 0.3, shadow: [-0.01, 0, 0.04], high: [0.05, 0.03, 0] }, gems: [0xffd23a, 0x7ff6ff, 0xff4fd0],
  }),
  // 6: risograph: cream ground, crimson / pink / mustard trees, dark teal pines
  riso: look({
    tent: [0xf08a20, 0xb8bca4], landmark: 'crags', rockTop: [250, 246, 234],
    pines: 0.45, pine: [[8, 40, 50], [18, 70, 80], [40, 100, 104]],
    ground: [[208, 198, 174], [230, 222, 202], [246, 240, 224]], tips: [[24, 84, 92], [36, 112, 114], [70, 140, 130]], tuftBase: [16, 64, 74], grassDensity: 0.45,
    reeds: [[24, 84, 92], [36, 112, 114], [70, 140, 130]], reedBase: [16, 64, 74],
    canopies: [[[120, 10, 40], [222, 30, 72], [255, 92, 112]], [[170, 60, 92], [240, 122, 152], [255, 184, 204]], [[140, 108, 20], [222, 180, 40], [246, 222, 92]], [[8, 40, 50], [18, 70, 80], [40, 100, 104]], [[8, 40, 50], [18, 70, 80], [40, 100, 104]]],
    bushes: [[[8, 40, 50], [24, 80, 88], [50, 112, 112]], [[120, 10, 40], [222, 30, 72], [255, 92, 112]]],
    moss: [[30, 100, 104], [60, 130, 124]],
    path: [[214, 196, 176], [232, 216, 198], [248, 238, 222]], sand: [[220, 206, 184], [236, 224, 206], [250, 244, 230]],
    specks: ['rgba(230,40,90,0.85)', 'rgba(24,96,104,0.8)', 'rgba(40,40,70,0.6)'],
    turf: [[200, 190, 166], [222, 214, 194], [238, 232, 214], [250, 246, 234]],
    trunk: 0x5a3020, stone: [0xe2dacb, 0xc4bcad, 0xeee6d6], pads: 0x208890,
    water: [[18, 76, 88], [26, 104, 112], [44, 134, 136], [84, 166, 156], [210, 240, 230], [246, 240, 224]],
    flowersWarm: [[230, 30, 80], [255, 100, 140], [240, 200, 40], [200, 20, 60]], flowersCool: [[24, 110, 120], [40, 140, 140], [230, 40, 90], [20, 80, 100]], flowerDensity: 1.2,
    bg: 0x2a6a70, hemiSky: 0xd8e4ff, hemiGround: 0xa8a494, hemi: 1.7, sun: 0xfff6e8, sunI: 2.5,
    grade: { sat: 1.15, vib: 0.2, shadow: [-0.03, 0, 0.04], high: [0.02, 0.01, 0] }, gems: [0xff2a7a, 0x10b0d0, 0xffa800],
  }),
  // 7: high-key pastel: frosted lavender ground, coral / lilac / apricot trees, cream path
  pastel: look({
    landmark: 'crags', groundStyle: 'snow', speckK: 1.4,
    ground: [[186, 182, 220], [218, 216, 240], [244, 242, 252]], tips: [[156, 146, 208], [198, 188, 236], [236, 232, 252]], tuftBase: [126, 120, 178],
    reeds: [[100, 120, 70], [140, 160, 90], [180, 190, 120]], reedBase: [70, 80, 50],
    canopies: [[[150, 48, 40], [232, 110, 90], [255, 172, 144]], [[108, 88, 170], [170, 150, 222], [222, 208, 252]], [[170, 108, 48], [242, 170, 90], [255, 216, 152]], [[150, 78, 120], [222, 150, 192], [252, 212, 232]], [[60, 80, 70], [110, 140, 120], [170, 200, 170]]],
    bushes: [[[60, 80, 40], [110, 130, 60], [160, 172, 90]], [[150, 48, 40], [232, 110, 90], [255, 172, 144]], [[108, 88, 170], [170, 150, 222], [222, 208, 252]]],
    moss: [[180, 170, 220], [220, 214, 244]],
    path: [[222, 198, 138], [238, 220, 166], [250, 238, 198]], sand: [[224, 210, 180], [238, 228, 204], [250, 244, 230]],
    specks: ['rgba(140,130,200,0.6)', 'rgba(230,110,100,0.7)', 'rgba(110,100,160,0.5)'],
    turf: [[180, 174, 220], [206, 202, 238], [228, 226, 248], [246, 244, 254]],
    trunk: 0x4a3030, stone: [0x8a7a84, 0x6c5e68, 0x9e9098], pads: 0x9ab080,
    water: [[86, 104, 180], [116, 136, 210], [156, 176, 236], [198, 212, 250], [236, 240, 255], [250, 250, 255]],
    flowersWarm: [[230, 50, 60], [240, 96, 88], [250, 150, 130], [204, 44, 60]], flowersCool: [[150, 120, 220], [180, 150, 236], [120, 100, 200], [210, 180, 246]], flowerDensity: 1.1,
    bg: 0x8a80b0, hemiSky: 0xe4dcff, hemiGround: 0xa098c8, hemi: 1.8, sun: 0xfff0ec, sunI: 2.5,
    grade: { sat: 1.06, vib: 0.2, shadow: [0, -0.02, 0.045], high: [0.03, 0.015, 0] }, gems: [0xff1a4a, 0xffa000, 0x1a90ff],
  }),
  // 8: volcanic: dark slate and cobble, crimson grass, teal ferns, lava for water, crystal flowers
  volcanic: look({
    pathStyle: 'cobble', lavaCracks: 0xff5a1a, crystals: 0x5ff6e0, landmark: 'crags', crownY: 0.5, groundStyle: 'slabs', speckK: 0.8, fireI: 24,
    ruin: 0x6a6a70,
    ground: [[40, 46, 54], [62, 68, 76], [92, 98, 104]], tips: [[90, 10, 30], [182, 24, 50], [238, 62, 82]], tuftBase: [40, 10, 20], grassDensity: 0.55,
    reeds: [[90, 20, 20], [180, 40, 30], [240, 90, 50]], reedBase: [40, 12, 12],
    canopies: [[[6, 38, 42], [18, 98, 94], [60, 162, 140]], [[6, 30, 34], [14, 74, 74], [44, 130, 116]], [[70, 8, 20], [170, 22, 44], [230, 60, 76]]],
    bushes: [[[6, 38, 42], [18, 98, 94], [60, 162, 140]], [[70, 8, 20], [170, 22, 44], [230, 60, 76]]],
    moss: [[60, 64, 70], [90, 94, 98]],
    path: [[88, 90, 94], [118, 120, 122], [150, 150, 150]], sand: [[40, 30, 30], [60, 40, 36], [90, 50, 40]],
    specks: ['rgba(140,140,144,0.6)', 'rgba(255,90,40,0.8)', 'rgba(14,14,18,0.7)'],
    turf: [[30, 32, 38], [46, 50, 56], [64, 68, 74], [110, 20, 40]],
    trunk: 0x2a2422, stone: [0x4a4c52, 0x34363c, 0x5a5c62], pads: 0x2a2a2a,
    water: [[60, 10, 8], [150, 30, 12], [240, 90, 24], [255, 170, 70], [255, 230, 150], [255, 140, 50]], waterGlow: 1.25,
    flowersWarm: [[80, 240, 220], [60, 200, 200], [140, 255, 240], [40, 180, 180]], flowersCool: [[80, 240, 220], [60, 200, 200], [140, 255, 240], [40, 180, 180]], flowerDensity: 0.5, flowerGlow: 0.9,
    bg: 0x141618, hemiSky: 0x6878a8, hemiGround: 0x2c2c38, hemi: 1.5, sun: 0xffb080, sunI: 1.6, lantern: 10, lanternColor: 0xff8040,
    grade: { sat: 1.1, vib: 0.2, shadow: [-0.01, 0, 0.04], high: [0.05, 0.01, -0.02] }, gems: [0x7ff6ff, 0xffd23a, 0xff4fd0],
  }),
};
export const LOOK_NAMES = Object.keys(LOOKS);
export const LOOK_DEFAULT = 'ember';
const LOOK_NAME = LOOKS[new URLSearchParams(location.search).get('look')] ? new URLSearchParams(location.search).get('look') : LOOK_DEFAULT;
export const LOOK = LOOKS[LOOK_NAME];
// Colour fit to the references, measured (darkest / lightest fifth of the frame, saturation, mid brightness):
// shadow / high are display-space offsets for the darks and lights, sat and gain scale, hemiK scales the sky light.
// Fitted by a script against thornmeadow/references/; edit by hand only to taste.
// TUNE-BEGIN
const TUNE = {
  sakura: {"shadow": [0.0167, -0.1329, -0.1], "high": [0.05, 0.0196, -0.05], "sat": 1.0, "gain": [1.0272, 1.0173, 1.0073], "hemiK": 0.75},
  winter: {"shadow": [-0.052, -0.0196, 0.0007], "high": [0.05, 0.05, 0.05], "sat": 1.2, "gain": [0.95, 0.9405, 0.931], "hemiK": 0.75},
  mediterranean: {"shadow": [-0.023, -0.0172, 0.0703], "high": [0.05, 0.05, 0.05], "sat": 0.9, "gain": [1.03, 1.0197, 1.0094], "hemiK": 0.75},
  ember: {"shadow": [0.0149, -0.019, 0.0292], "high": [-0.05, 0.0447, 0.05], "sat": 1.0, "gain": [1.08, 1.0692, 1.0584], "hemiK": 0.75},
  glow: {"shadow": [0.0129, -0.0465, -0.0531], "high": [0.05, 0.03, 0.0], "sat": 1.097, "gain": [1.1, 1.089, 1.078], "hemiK": 0.75},
  riso: {"shadow": [0.0447, -0.1409, -0.1398], "high": [0.05, 0.05, 0.05], "sat": 1.2, "gain": [1.0, 0.99, 0.98], "hemiK": 0.75},
  pastel: {"shadow": [-0.0029, -0.1206, -0.1948], "high": [0.05, 0.05, 0.05], "sat": 1.02, "gain": [0.97, 0.9603, 0.9506], "hemiK": 0.75},
  volcanic: {"shadow": [-0.0689, 0.0255, 0.0676], "high": [0.05, 0.01, -0.02], "sat": 0.95, "gain": [1.15, 1.1385, 1.127], "hemiK": 0.75},
};
// TUNE-END
{ const T = TUNE[LOOK_NAME]; if (T) { LOOK.grade = { ...LOOK.grade, lift: [0, 0, 0], shadow: T.shadow, high: T.high, sat: T.sat, gain: T.gain }; LOOK.hemi *= T.hemiK; } }
// canopy ramps: five steps per hue, the shade end pulled a little darker
const ramp5 = ([a, b, c]) => [a.map((v) => v * 0.7), a.map((v, i) => (v + b[i]) / 2), b, b.map((v, i) => (v + c[i]) / 2), c];
export const CANOPIES = LOOK.canopies ? LOOK.canopies.map(ramp5) : [LOOK.leaves];
export const BUSHES = LOOK.bushes ? LOOK.bushes.map(ramp5) : CANOPIES;
export const PINE = ramp5(LOOK.pine || [[8, 30, 34], [22, 64, 66], [52, 104, 92]]);
// places kept clear of trees, rocks and bushes
export function reserved(x, z) {
  return dist(x, z, SPRING) < SPRING.r + 1.6 || (LOOK.landmark && Math.hypot(x + 8.5, z - 55.5) < 4.4) || (LOOK.landmark === 'crags' && Math.hypot(x - 5.6, z - 51.2) < 2.4) || dist(x, z, LOOKOUT) < 9 || dist(x, z, WARCAMP) < 12 || dist(x, z, MOLEFIELD) < 8 || dist(x, z, HOLLOW) < HOLLOW.r + 4 ||
    Math.hypot(x - PEDDLER.x, z - PEDDLER.z) < 4 || HIVES.some((h) => dist(x, z, h) < 3);
}
export const DIG_SPOTS = [{ x: 22, z: 44 }, { x: -30, z: 30 }, { x: 58, z: -40 }, { x: -60, z: -40 }];
const PATHS = [
  [[0, 112], [0, 72], [-4, 52], [2, 28], [-3, 2], [4, -24], [0, -46], [0, -64], [0, -76]],
  [[-3, 2], [-18, -2], [-32, -6], [-40, -6]],
  [[2, 28], [16, 24], [27, 20]],
  [[4, -24], [24, -30], [44, -32]],
];

// ---------- noise ----------
export function hash2(x, z) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(z | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function vnoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash2(xi, zi), b = hash2(xi + 1, zi), c = hash2(xi, zi + 1), d = hash2(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, z, oct = 4) {
  let s = 0, a = 0.5, f = 1, n = 0;
  for (let i = 0; i < oct; i++) { s += a * vnoise(x * f + i * 17.3, z * f - i * 9.1); n += a; a *= 0.5; f *= 2.03; }
  return s / n;
}
export function rng(seed) {
  return () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const dist = (x, z, p) => Math.hypot(x - p.x, z - p.z);

function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz;
  const t = l ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l)) : 0;
  return Math.hypot(px - ax - t * dx, pz - az - t * dz);
}
function pathDistExact(x, z) {
  let d = 1e9;
  for (const pl of PATHS) for (let i = 0; i < pl.length - 1; i++) d = Math.min(d, segDist(x, z, pl[i][0], pl[i][1], pl[i + 1][0], pl[i + 1][1]));
  return d;
}
// Path distance sampled from a coarse field (2 cells per unit), bilinear.
const PF = 2, PN = HALF * 2 * PF + 1;
const pathField = new Float32Array(PN * PN);
for (let j = 0; j < PN; j++) for (let i = 0; i < PN; i++) pathField[j * PN + i] = pathDistExact(i / PF - HALF, j / PF - HALF);
export function pathDist(x, z) {
  const fx = Math.min(PN - 1.001, Math.max(0, (x + HALF) * PF)), fz = Math.min(PN - 1.001, Math.max(0, (z + HALF) * PF));
  const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, o = j * PN + i;
  return (pathField[o] * (1 - u) + pathField[o + 1] * u) * (1 - v) + (pathField[o + PN] * (1 - u) + pathField[o + PN + 1] * u) * v;
}
export const mottle = (x, z) => fbm(x * 0.045, z * 0.045, 3);
const flowerPatch = (x, z) => fbm(x * 0.07 + 40, z * 0.07 - 12, 3);
const inCliff = (x, z) => z > CLIFF.z0 - 1.5 && z < CLIFF.z1 + 1.5;
const northForest = (x, z) => z < CLIFF.z0 - 1 && dist(x, z, ARENA) > ARENA.r + 2 && !(Math.abs(x) < 4 && z > ARENA.z + ARENA.r - 2);
export function edgeDist(x, z) { return HALF - Math.max(Math.abs(x), Math.abs(z)); }

// ---------- shared shader patch: world position, cloud shadows, wind ----------
export const U = {
  uPix: { value: new THREE.Vector2() },
  uTime: { value: 0 }, uPlayer: { value: new THREE.Vector3() }, uRain: { value: 0 },
  uClouds: { value: 1 }, uMute: { value: 0 }, uDevil: { value: new THREE.Vector4(0, 0, 0, 3) }, uWind: { value: new THREE.Vector2(0.86, 0.5) },
};
export const CLOUD_GLSL = /* glsl */`
uniform float uRain, uClouds;
float h21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
float cloudShade(vec2 p){
  // patches about a quarter of the view across, drifting slowly; soft edges, gentle depth
  p = p*0.055 + vec2(uTime*0.035, uTime*0.012);
  float n = vn(p)*0.6 + vn(p*2.03+3.7)*0.28 + vn(p*4.1-1.3)*0.12;
  float c = mix(0.6, 1.0, smoothstep(0.32, 0.62, n));
  return mix(1.0, mix(c, 0.55 + 0.1 * c, uRain * 0.85), uClouds);   // overcast when it rains; uClouds 0 turns them off
}`;
export function patch(mat, sway = false, mute = false) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.uTime; sh.uniforms.uPlayer = U.uPlayer; sh.uniforms.uRain = U.uRain; sh.uniforms.uMute = U.uMute; sh.uniforms.uClouds = U.uClouds;
    sh.uniforms.uPix = U.uPix;
    sh.uniforms.uDevil = U.uDevil; sh.uniforms.uWind = U.uWind;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
uniform float uTime, uRain; uniform vec3 uPlayer; uniform vec4 uDevil; uniform vec2 uWind; varying vec3 vWorld;
${sway ? `attribute float aSway; varying float vSheen;
// Gusts with a sprung recoil: the sin(phase/2)^8 gust is split into four harmonics, each filtered
// through a damped spring, so stalks overshoot and swing back after the gust passes.
// Adapted from gokayfem/glsl-studies common/wind.glsl (MIT).
float springH(float ph, float n){ float ratio = n / 3.35; float re = 1.0 - ratio * ratio; float loss = 0.48 * ratio;
  return (re * cos(n * ph) + loss * sin(n * ph)) / (re * re + loss * loss); }
float gustBend(float ph){ return (35.0 - 56.0 * springH(ph, 1.0) + 28.0 * springH(ph, 2.0) - 8.0 * springH(ph, 3.0) + springH(ph, 4.0)) / 128.0; }` : ''}`)
      .replace('#include <project_vertex>', `
        vec4 mvPosition = vec4( transformed, 1.0 );
        #ifdef USE_INSTANCING
          mvPosition = instanceMatrix * mvPosition;
        #endif
        vec4 wp = modelMatrix * mvPosition;
        ${sway ? `
        // gust fronts travel downwind across the meadow
        // wind time advances in steps, like hand-animated pixel art: fewer pixel flips, no crawl
        float along = dot(wp.xz, uWind), wt = floor(uTime * 6.0) / 6.0;
        float ph1 = 6.28318 * fract((wt - along / 7.0) / 6.5);
        float ph2 = 6.28318 * fract((wt * 1.3 - along / 5.0 + wp.x * 0.02 - wp.z * 0.035) / 9.0 + 0.37);
        float bend = gustBend(ph1) + 0.35 * gustBend(ph2);
        // Kept slow and small on purpose: at this resolution every blade that moves flips pixels, and a whole
        // meadow of fast flutter reads as shimmer. Only the travelling gusts move the grass, by a pixel or two.
        wp.xz += uWind * aSway * (bend * (0.08 + 0.08 * uRain) - 0.03);
        vSheen = clamp(bend - 0.45, 0.0, 1.0) * clamp(aSway, 0.0, 1.0);
        // grass bends away from the hero
        vec2 dp = wp.xz - uPlayer.xz; float dl = length(dp);
        float push = (1.0 - smoothstep(0.25, 1.15, dl)) * aSway;
        wp.xz += (dp / max(dl, 0.001)) * push * 0.38;
        wp.y -= push * 0.18;
        // and swirls around a passing dust devil
        vec2 dd = wp.xz - uDevil.xy; float ddl = length(dd);
        float sw = uDevil.z * (1.0 - smoothstep(0.0, uDevil.w, ddl)) * aSway;
        wp.xz += (vec2(-dd.y, dd.x) * 0.55 - dd * 0.2) / max(ddl, 0.01) * sw;` : ''}
        vWorld = wp.xyz;
        mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uTime, uMute; uniform vec2 uPix; uniform vec3 uPlayer; varying vec3 vWorld;\n${sway ? 'varying float vSheen;' : ''}\n${CLOUD_GLSL}`)
      .replace('#include <aomap_fragment>', `reflectedLight.directDiffuse *= cloudShade(vWorld.xz);\n#include <aomap_fragment>`);
    if (sway) sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
    let extra = '';
    // a quieter backdrop when asked (Survivors): less saturation, a little darker, so creatures stand out
    if (mute) extra += `{ float lm = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
      vec3 calm = mix(vec3(lm), diffuseColor.rgb, ${LOOK.mute.toFixed(2)}) * vec3(0.94, 0.99, 0.99) * 0.95;
      diffuseColor.rgb = mix(diffuseColor.rgb, calm, uMute); }\n`;
    if (sway) extra += `diffuseColor.rgb *= 1.0 + vSheen * 0.12 * (1.0 - 0.6 * uMute);
// canopies between the camera and the hero dissolve to a pixel checkerboard so you never lose sight of yourself
if (vWorld.y > 1.3) {
  vec2 dd = (vWorld.xz - uPlayer.xz - vec2(0.0, 1.4)) * vec2(1.0, 0.8);
  ${HIRES ? `{ const float PB2[16] = float[16](0., 8., 2., 10., 12., 4., 14., 6., 3., 11., 1., 9., 15., 7., 13., 5.);
    vec2 fq2 = mod(floor(gl_FragCoord.xy), 4.0);   // hi-res: a soft fade, screen-door at the screen's own pixels
    if ((PB2[int(fq2.y) * 4 + int(fq2.x)] + 0.5) / 16.0 < 0.62 * smoothstep(3.4, 2.4, length(dd))) discard; }`
  : `if (length(dd) < 3.2 && mod(floor(gl_FragCoord.x) + uPix.x + floor(gl_FragCoord.y) + uPix.y, 2.0) < 1.0) discard;`}
}\n`;
    if (extra) sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + extra);
  };
  mat.customProgramCacheKey = () => (sway ? 'tm-sway' : 'tm-world') + (mute ? '-mute' : '');
  return mat;
}
export function lambert(color, opts = {}) {
  return patch(new THREE.MeshLambertMaterial({ color, ...opts }));
}
// scenery materials: these get calmed down when U.uMute is on
export function envLambert(color, opts = {}) {
  return patch(new THREE.MeshLambertMaterial({ color, ...opts }), false, true);
}

const C = (r, g, b) => new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);

// ---------- collision grid ----------
export class Colliders {
  constructor() { this.cells = new Map(); this.S = 6; }
  key(i, j) { return i * 10007 + j; }
  add(c) {
    const r = c.r ?? 0;
    const x0 = c.r != null ? c.x - r : c.x0, x1 = c.r != null ? c.x + r : c.x1;
    const z0 = c.r != null ? c.z - r : c.z0, z1 = c.r != null ? c.z + r : c.z1;
    for (let i = Math.floor(x0 / this.S); i <= Math.floor(x1 / this.S); i++)
      for (let j = Math.floor(z0 / this.S); j <= Math.floor(z1 / this.S); j++) {
        const k = this.key(i, j); if (!this.cells.has(k)) this.cells.set(k, []); this.cells.get(k).push(c);
      }
    return c;
  }
  near(x, z, out) {
    out.length = 0;
    const i0 = Math.floor((x - 2) / this.S), i1 = Math.floor((x + 2) / this.S), j0 = Math.floor((z - 2) / this.S), j1 = Math.floor((z + 2) / this.S);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const a = this.cells.get(this.key(i, j)); if (a) for (const c of a) if (!out.includes(c)) out.push(c); }
    return out;
  }
}
const nearBuf = [];
// Push a circle entity out of static colliders. Returns true if it touched anything.
export function resolve(ent, cols, extra) {
  let hit = false;
  const list = cols.near(ent.x, ent.z, nearBuf);
  const test = (c) => {
    if (c.off) return;
    let px, pz;
    if (c.r != null) { px = c.x; pz = c.z; } else { px = Math.max(c.x0, Math.min(c.x1, ent.x)); pz = Math.max(c.z0, Math.min(c.z1, ent.z)); }
    let dx = ent.x - px, dz = ent.z - pz; const d = Math.hypot(dx, dz), min = ent.r + (c.r ?? 0);
    if (d < min) {
      if (d < 1e-5) { dx = 0; dz = 1; } else { dx /= d; dz /= d; }
      ent.x = px + dx * min; ent.z = pz + dz * min; hit = true;
    }
  };
  for (const c of list) test(c);
  if (extra) for (const c of extra) if (Math.abs(c.x - ent.x) < 3 && Math.abs(c.z - ent.z) < 3) test(c);
  const lim = HALF - 1;
  if (Math.abs(ent.x) > lim) { ent.x = Math.sign(ent.x) * lim; hit = true; }
  if (Math.abs(ent.z) > lim) { ent.z = Math.sign(ent.z) * lim; hit = true; }
  return hit;
}

// ---------- ground ----------
const PATH_C = LOOK.path;
const SAND_C = LOOK.sand;
export function buildGround(scene) {
  const S = HALF * 2 * TPU, KS = TPU / PPU;   // KS: speck sizes are kept in world units
  const cv = document.createElement('canvas'); cv.width = cv.height = S;
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(S, S), d = img.data;
  // Coarse mottle field (1 sample per unit), bilinear in the loop.
  const MN = HALF * 2 + 2, mf = new Float32Array(MN * MN);
  for (let j = 0; j < MN; j++) for (let i = 0; i < MN; i++) mf[j * MN + i] = mottle(i - HALF, j - HALF);
  const [dark, mid, light] = LOOK.ground;
  const dirt = [120, 104, 70], dirtL = [150, 130, 88], sand = [168, 152, 106], mud = [70, 74, 52], stone = [116, 112, 100], mortar = [74, 72, 64];
  const mix = (a, b, t, o) => { o[0] = a[0] + (b[0] - a[0]) * t; o[1] = a[1] + (b[1] - a[1]) * t; o[2] = a[2] + (b[2] - a[2]) * t; return o; };
  const col = [0, 0, 0], tmp = [0, 0, 0];
  for (let py = 0; py < S; py++) {
    const z = py / TPU - HALF;
    for (let px = 0; px < S; px++) {
      const x = px / TPU - HALF;
      const fx = x + HALF, fz = z + HALF, i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, o = j * MN + i;
      const m = (mf[o] * (1 - u) + mf[o + 1] * u) * (1 - v) + (mf[o + MN] * (1 - u) + mf[o + MN + 1] * u) * v;
      const f = hash2(px, py) * 0.5 + vnoise(x * 1.6, z * 1.6) * 0.5;
      const t = Math.min(1, Math.max(0, (m - 0.3) * 2.4)) * 0.85 + f * 0.18;
      if (t < 0.5) mix(dark, mid, t * 2, col); else mix(mid, light, (t - 0.5) * 2, col);
      if (LOOK.groundStyle === 'snow') {
        // wind-carved drifts: the slope towards the light goes white, the far side a cold blue, in hard steps
        const dn = (a, b) => vnoise(a * 0.32, b * 0.5) * 0.62 + vnoise(a * 0.95 + 7, b * 1.2) * 0.38;
        const sl = dn(x, z) - dn(x + 0.35, z + 0.45), hs = hash2(px * 7 + 3, py * 11);
        if (sl > 0.028 + hs * 0.012) mix(col, light, 0.85, col);
        else if (sl < -0.03 - hs * 0.012) mix(col, dark, sl < -0.06 ? 0.9 : 0.6, col);
        if (hs > 0.997) { col[0] = 255; col[1] = 255; col[2] = 255; }   // sparkle
      } else if (LOOK.groundStyle === 'slabs') {
        // basalt slabs: jittered cells with dark cracks between them and a lit top-left lip
        const cs = 1.5, gx = x / cs, gz = z / cs, ix = Math.floor(gx), iz = Math.floor(gz);
        let b1 = 9, b2 = 9, id = 0, ox = 0, oz = 0;
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
          const cx = ix + a + hash2(ix + a, iz + b) * 0.9, cz = iz + b + hash2(iz + b + 17, ix + a + 3) * 0.9, dd = Math.hypot(gx - cx, gz - cz);
          if (dd < b1) { b2 = b1; b1 = dd; id = hash2(ix + a + 5, iz + b + 9); ox = gx - cx; oz = gz - cz; } else if (dd < b2) b2 = dd;
        }
        const edge = b2 - b1, tone = id < 0.33 ? dark : id < 0.75 ? mid : light;
        mix(col, tone, 0.75, col);
        if (edge < 0.07) mix(col, [14, 14, 18], 0.85, col);
        else if (edge < 0.15 && ox + oz < 0) mix(col, light, 0.45, col);
        else if (edge < 0.13) mix(col, dark, 0.5, col);
      }
      // paths
      // paths: hard pixels from three dirt tones, a ragged dithered edge, worn ruts and pebbles
      const pd = pathDist(x, z) + (vnoise(x * 0.9, z * 0.9) - 0.5) * 0.9;
      if (LOOK.pathStyle && pd < 2.0) {
        // stepping stones / cobbles: nearest jittered cell centre, a rounded stone inside it, ground in the gaps
        const cs = LOOK.pathStyle === 'cobble' ? 0.62 : 1.05, gx = x / cs, gz = z / cs, ix = Math.floor(gx), iz = Math.floor(gz);
        let best = 9, bx = 0, bz = 0, id = 0;
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
          const cx = ix + a + 0.2 + hash2(ix + a, iz + b) * 0.6, cz = iz + b + 0.2 + hash2(iz + b + 31, ix + a + 7) * 0.6, dd = Math.hypot(gx - cx, gz - cz);
          if (dd < best) { best = dd; bx = cx; bz = cz; id = hash2(ix + a + 91, iz + b - 13); }
        }
        const rad = (LOOK.pathStyle === 'cobble' ? 0.47 : 0.4) + id * 0.08, onPath = pathDist(bx * cs, bz * cs) < 1.5;
        if (onPath && best < rad) {
          const sh = (gx - bx) * -0.9 + (gz - bz) * -1.1, e = best > rad - 0.07 ? 0 : sh > 0.12 ? 2 : 1;   // lit top-left, dark rim
          const dc = PATH_C[e]; const k = 0.92 + id * 0.16;
          col[0] = dc[0] * k; col[1] = dc[1] * k; col[2] = dc[2] * k;
        } else if (onPath && best < rad + 0.06) { col[0] *= 0.55; col[1] *= 0.6; col[2] *= 0.6; }   // contact shadow round each stone
        else if (onPath && LOOK.pathStyle === 'cobble') { const dc = PATH_C[0]; col[0] = dc[0] * 0.62; col[1] = dc[1] * 0.62; col[2] = dc[2] * 0.6; }   // paving: mortar, not grass, between the stones
      } else if (pd < 1.8) {
        const h = hash2(px * 3 + 1, py * 5 + 2);
        if (h < smooth(1.8, 0.9, pd) * 1.05) {
          const tn = vnoise(x * 2.1, z * 2.1) * 0.6 + hash2(px, py + 17) * 0.4 - (pd > 0.2 && pd < 0.55 ? 0.18 : 0);
          const dc = tn < 0.36 ? PATH_C[0] : tn < 0.66 ? PATH_C[1] : PATH_C[2];
          col[0] = dc[0]; col[1] = dc[1]; col[2] = dc[2];
          if (hash2(px * 7, py * 3) > 0.993) { col[0] = SAND_C[2][0]; col[1] = SAND_C[2][1]; col[2] = SAND_C[2][2]; }
        } else if (h < smooth(2.2, 1.2, pd)) { col[0] *= 0.82; col[1] *= 0.84; col[2] *= 0.8; }
      }
      // pond shore
      const dp = Math.min(dist(x, z, POND) - POND.r, dist(x, z, SPRING) - SPRING.r) + (vnoise(x * 0.7, z * 0.7) - 0.5) * 1.2;
      if (dp < 1.6) {
        const h = hash2(px * 5 + 3, py * 3 + 7);
        if (dp < 0) { const sc = h < 0.5 ? SAND_C[0] : SAND_C[1]; col[0] = sc[0] * 0.7; col[1] = sc[1] * 0.72; col[2] = sc[2] * 0.7; }
        else if (h < smooth(1.6, 0.3, dp) * 1.05) { const sc = SAND_C[h < 0.25 ? 0 : h < 0.7 ? 1 : 2]; col[0] = sc[0]; col[1] = sc[1]; col[2] = sc[2]; }
      }
      // arena: worn earth and flagstones
      const da = dist(x, z, ARENA);
      if (da < ARENA.r + 1) {
        mix(dirt, dirtL, f, tmp); mix(col, tmp, smooth(ARENA.r + 1, ARENA.r - 4, da) * 0.65, col);
        if (da < 6.5) {
          const gx = x / 1.6 + (Math.floor(z / 1.6) % 2) * 0.5, gz = z / 1.6;
          const edge = Math.min(Math.abs(gx - Math.round(gx)), Math.abs(gz - Math.round(gz)));
          mix(stone, mortar, edge < 0.07 ? 1 : 0, tmp); tmp[0] += (hash2(Math.floor(gx), Math.floor(gz)) - 0.5) * 18;
          mix(col, tmp, smooth(6.5, 5.5, da), col);
        }
      }
      // trampled goblin camps, the mole field, the hollow's floor
      for (const [c, r] of [[LOOKOUT, 6], [WARCAMP, 9.5]]) {
        const dd = dist(x, z, c) + (vnoise(x * 0.8, z * 0.8) - 0.5) * 1.6;
        if (dd < r && hash2(px * 3, py * 7) < smooth(r, r - 2, dd) * 1.05) { const dc = PATH_C[hash2(px, py * 3) < 0.4 ? 0 : 1]; col[0] = dc[0]; col[1] = dc[1]; col[2] = dc[2]; }
      }
      { const dm = dist(x, z, MOLEFIELD) + (vnoise(x * 0.6, z * 0.6) - 0.5) * 2;
        if (dm < 7 && hash2(px * 5, py) < smooth(7, 4.5, dm) * 0.8) { const sc = SAND_C[hash2(px, py + 5) < 0.5 ? 0 : 1]; col[0] = sc[0] * 0.85; col[1] = sc[1] * 0.85; col[2] = sc[2] * 0.82; } }
      { const dh = dist(x, z, HOLLOW);
        if (dh < HOLLOW.r - 0.5) { const n2 = hash2(px * 2, py * 9); if (n2 < 0.18) { col[0] = 92; col[1] = 70; col[2] = 44; } else if (n2 < 0.24) { col[0] = 140; col[1] = 96; col[2] = 52; } else { col[0] *= 0.82; col[1] *= 0.84; col[2] *= 0.8; } } }
      // camp ring
      const dc = Math.hypot(x - CAMP.x - 1.6, z - CAMP.z);
      if (dc < 3) mix(col, dc < 0.9 ? [40, 36, 32] : dirt, smooth(3, 1.6, dc), col);
      // cliff base shadow
      if (z > CLIFF.z1 && z < CLIFF.z1 + 2.2) mix(col, [30, 50, 28], smooth(CLIFF.z1 + 2.2, CLIFF.z1, z) * 0.5, col);
      const k = (py * S + px) * 4;
      d[k] = col[0]; d[k + 1] = col[1]; d[k + 2] = col[2]; d[k + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  // Specks of bare earth, like little dashes between the tufts.
  const R = rng(7);
  for (let n = 0; n < HALF * HALF * 1.6 * (LOOK.speckK ?? 2.4); n++) {
    const x = (R() * 2 - 1) * HALF, z = (R() * 2 - 1) * HALF;
    if (pathDist(x, z) < 1.4 || dist(x, z, POND) < POND.r + 1 || dist(x, z, SPRING) < SPRING.r + 0.5) continue;
    const px = Math.floor((x + HALF) * TPU), py = Math.floor((z + HALF) * TPU);
    const b = R();
    ctx.fillStyle = LOOK.specks[b < 0.6 ? 0 : b < 0.85 ? 1 : 2];
    if (SHAPES) {   // a little rounded dash instead of a run of hard pixels
      const w = (R() < 0.5 ? 3 : 2) * KS, two = R() < 0.3;
      ctx.beginPath(); ctx.ellipse(px + w / 2, py + KS / 2, w / 2, KS * 0.45, 0, 0, Math.PI * 2); ctx.fill();
      if (two) { ctx.beginPath(); ctx.arc(px + KS * 1.5, py - KS * 0.5, KS * 0.45, 0, Math.PI * 2); ctx.fill(); }
      continue;
    }
    ctx.fillRect(px, py, R() < 0.5 ? 3 : 2, 1);
    if (R() < 0.3) ctx.fillRect(px + 1, py - 1, 1, 1);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (HIRES) { tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.anisotropy = 4; }
  else { tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false; }
  const geo = new THREE.PlaneGeometry(HALF * 2, HALF * 2); geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, envLambert(0xffffff, { map: tex }));
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

// ---------- grass ----------
// A tuft is a low, wide clump of short blades that face the camera, so at low resolution it
// reads like the reference: a dithered blob of 1-pixel strokes, dark at the root, olive to pale at the tips.
export function tuftGeometry(seed, blades, hMin, hMax, tips, base, spread = 0.5) {
  const R = rng(seed), pos = [], col = [], sw = [], nor = [];
  for (let i = 0; i < blades; i++) {
    const a = R() * Math.PI * 2, rr = Math.pow(R(), 0.7) * spread;
    const bx = Math.cos(a) * rr, bz = Math.sin(a) * rr * 0.7;
    // shorter blades towards the rim make a rounded clump
    const h = (hMin + R() * (hMax - hMin)) * (1 - 0.4 * rr / spread), w = 0.045 + R() * 0.025;
    const pa = (R() - 0.5) * 0.7, px = Math.cos(pa) * w, pz = Math.sin(pa) * w;
    const lean = 0.03 + R() * 0.07, lx = Math.cos(a) * lean, lz = Math.sin(a) * lean;
    const r = R(), tip = tips[r < 0.34 ? 0 : r < 0.74 ? 1 : 2].clone().multiplyScalar(0.92 + R() * 0.16);
    // a square-ended strip: dark root, then the tip colour over the top two thirds
    // hi-res: the blade narrows to a point and bows outwards a little, instead of a square-ended strip
    const rows = SHAPES ? [[0, 0, base, 1], [0.42, 0.7, tip, 0.8], [1, 1.8, tip, 0.04]] : [[0, 0, base, 1], [0.42, 0.7, tip, 1], [1, 1.8, tip, 1]];
    const bow = SHAPES ? [0, 0.55, 1.6] : [0, 0.42, 1];
    for (let k = 0; k < 2; k++) {
      const [f0, s0, c0, w0] = rows[k], [f1, s1, c1, w1] = rows[k + 1];
      const y0 = h * f0, y1 = h * f1, x0 = bx + lx * bow[k], z0 = bz + lz * bow[k], x1 = bx + lx * bow[k + 1], z1 = bz + lz * bow[k + 1];
      const P = [[x0 - px * w0, y0, z0 - pz * w0, c0, s0 * h], [x0 + px * w0, y0, z0 + pz * w0, c0, s0 * h], [x1 + px * w1, y1, z1 + pz * w1, c1, s1 * h], [x1 - px * w1, y1, z1 - pz * w1, c1, s1 * h]];
      for (const j of [0, 1, 2, 0, 2, 3]) { const q = P[j]; pos.push(q[0], q[1], q[2]); col.push(q[3].r, q[3].g, q[3].b); sw.push(q[4]); nor.push(0, 1, 0); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aSway', new THREE.Float32BufferAttribute(sw, 1));
  return g;
}

// A cluster of stemless "+" flowers facing the camera, each 3 pixels across, colours mixed within the cluster.
function flowerGeometry(seed, palette) {
  const R = rng(seed), pos = [], col = [], sw = [], nor = [];
  const quad = (cx, cy, cz, ux, vy, c, s) => {
    // u along x, v up the screen (perpendicular to the view direction)
    const vyy = vy * 0.6, vz = -vy * 0.8;
    const p = [[cx - ux, cy - vyy, cz - vz], [cx + ux, cy - vyy, cz - vz], [cx + ux, cy + vyy, cz + vz], [cx - ux, cy + vyy, cz + vz]];
    for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(...p[k]); col.push(c.r, c.g, c.b); sw.push(s); nor.push(0, 1, 0); }
  };
  const n = 3 + Math.floor(R() * 5);
  // flowers in a loose line or clump, about 3-4 pixels apart
  let x = (R() - 0.5) * 0.3, z = (R() - 0.5) * 0.3; const dir = R() * Math.PI * 2;
  for (let i = 0; i < n; i++) {
    const h = 0.14 + R() * 0.12, c = palette[Math.floor(R() * palette.length)].clone().multiplyScalar(1.1 + R() * 0.15);
    const arm = 0.115, bar = 0.042;
    if (SHAPES) {   // five petals round a pale eye
      const r0 = R() * 6.28, put = (P, cc) => { for (const j of [0, 1, 2, 0, 2, 3]) { pos.push(...P[j]); col.push(cc.r, cc.g, cc.b); sw.push(h * 1.5); nor.push(0, 1, 0); } };
      for (let k = 0; k < 5; k++) { const a = r0 + k * 1.2566, u = Math.cos(a) * 0.055, v = Math.sin(a) * 0.055; put(leafShape(x + u, h + v * 0.6, z - v * 0.8, 0.05, a), c); }
      put(leafShape(x, h + 0.001, z - 0.004, 0.022, r0), c.clone().lerp(new THREE.Color(1, 0.95, 0.7), 0.7));
    } else {
    quad(x, h, z, arm, bar, c, h * 1.5);
    quad(x, h, z, bar, arm, c, h * 1.5);
    }
    const t = dir + (R() - 0.5) * 2.2, step = 0.26 + R() * 0.14;
    x += Math.cos(t) * step; z += Math.sin(t) * step * 0.8;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aSway', new THREE.Float32BufferAttribute(sw, 1));
  return g;
}

export function grassBlocked(x, z) {
  return pathDist(x, z) < 1.0 || dist(x, z, MOLEFIELD) < 5 || dist(x, z, WARCAMP) < 7 || dist(x, z, LOOKOUT) < 4 || dist(x, z, POND) < POND.r + 0.3 || dist(x, z, SPRING) < SPRING.r + 0.3 || dist(x, z, ARENA) < 6.2 ||
    Math.hypot(x - CAMP.x - 1.6, z - CAMP.z) < 2.6 || inCliff(x, z) || edgeDist(x, z) < 7 || northForest(x, z);
}

const CH = 22;
export function buildGrass(scene) {
  const mat = patch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), true, true);
  const tips = LOOK.tips.map((c) => C(...c));
  const geo = tuftGeometry(3, 26, 0.2, 0.44, tips, C(...LOOK.tuftBase), 0.56);
  const reedGeo = tuftGeometry(11, 10, 0.7, 1.25, LOOK.reeds.map((c) => C(...c)), C(...LOOK.reedBase), 0.35);
  const R = rng(42);
  const chunks = new Map();
  const add = (x, z, s, kind) => {
    const k = Math.floor((x + HALF) / CH) * 100 + Math.floor((z + HALF) / CH) + (kind ? 10000 : 0);
    if (!chunks.has(k)) chunks.set(k, { kind, list: [] });
    chunks.get(k).list.push({ x, z, s, rot: (R() - 0.5) * 0.9, tint: R(), cut: false });
  };
  const sp = 0.78;
  for (let z = -HALF; z < HALF; z += sp) for (let x = -HALF; x < HALF; x += sp) {
    const px = x + (R() - 0.5) * sp * 1.1, pz = z + (R() - 0.5) * sp * 1.1;
    const dp = dist(px, pz, POND);
    if (dp > POND.r - 0.4 && dp < POND.r + 1.4 && R() < 0.55) { add(px, pz, 0.8 + R() * 0.5, 1); continue; }
    if (grassBlocked(px, pz)) continue;
    const m = mottle(px, pz), clump = vnoise(px * 0.42, pz * 0.42);
    let p = 0.19 + (1 - m) * 0.45 + (clump - 0.5) * 1.2;
    if (dist(px, pz, ARENA) < ARENA.r) p *= 0.35;
    if (pathDist(px, pz) < 2.4) p *= 0.5;
    if (R() < p * LOOK.grassDensity) add(px, pz, (0.8 + R() * 0.45) * LOOK.tuftScale, 0);
  }
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3(), c = new THREE.Color();
  const list = [];
  for (const ch of chunks.values()) {
    const mesh = new THREE.InstancedMesh(ch.kind ? reedGeo : geo, mat, ch.list.length);
    ch.list.forEach((t, i) => {
      e.set(0, t.rot, 0); q.setFromEuler(e); v.set(t.x, 0, t.z); sc.set(t.s, t.s, t.s);
      mesh.setMatrixAt(i, m4.compose(v, q, sc));
      const b = 0.86 + t.tint * 0.24; c.setRGB(b, b, b * 0.94); mesh.setColorAt(i, c);
    });
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    scene.add(mesh);
    ch.mesh = mesh; list.push(ch);
  }
  // Cut tufts in a circle; returns positions of what was cut.
  function cut(x, z, r) {
    const out = [];
    for (const ch of list) {
      if (ch.kind) continue;
      const bs = ch.mesh.boundingSphere;
      if (Math.hypot(bs.center.x - x, bs.center.z - z) > bs.radius + r) continue;
      let dirty = false;
      ch.list.forEach((t, i) => {
        if (t.cut || Math.hypot(t.x - x, t.z - z) > r) return;
        t.cut = true; dirty = true; out.push(t);
        e.set(0, t.rot, 0); q.setFromEuler(e); v.set(t.x, 0, t.z); sc.set(t.s * 1.1, t.s * 0.22, t.s * 1.1);
        ch.mesh.setMatrixAt(i, m4.compose(v, q, sc));
      });
      if (dirty) ch.mesh.instanceMatrix.needsUpdate = true;
    }
    return out;
  }
  return { cut, count: list.reduce((a, ch) => a + ch.list.length, 0) };
}

export function buildFlowers(scene) {
  const mat = patch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), true, true);
  const warm = LOOK.flowersWarm.map((c) => C(...c)), cool = LOOK.flowersCool.map((c) => C(...c));
  if (LOOK.flowerGlow) {
    // glowing flowers (night looks): light themselves by their own colour
    const base = mat.onBeforeCompile;
    mat.onBeforeCompile = (sh, r) => { base(sh, r); sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * ${LOOK.flowerGlow.toFixed(2)};`); };
    const key = mat.customProgramCacheKey; mat.customProgramCacheKey = () => key() + '-glow';
  }
  const kinds = [];
  for (let k = 0; k < 4; k++) kinds.push({ geo: flowerGeometry(5 + k, warm), pts: [] }, { geo: flowerGeometry(50 + k, cool), pts: [] });
  const R = rng(99);
  for (let z = -HALF; z < HALF; z += 0.8) for (let x = -HALF; x < HALF; x += 0.8) {
    const px = x + (R() - 0.5) * 0.8, pz = z + (R() - 0.5) * 0.8;
    if (grassBlocked(px, pz) || dist(px, pz, ARENA) < ARENA.r) continue;
    const f = flowerPatch(px, pz);
    const p = (f > 0.6 ? 0.5 : f > 0.55 ? 0.12 : 0.007) * LOOK.flowerDensity;
    if (R() >= p) continue;
    // each patch has a dominant palette, with the odd cluster of the other
    const warmPatch = vnoise(px * 0.05 - 7, pz * 0.05 + 3) > 0.36;
    const warmHere = R() < 0.85 ? warmPatch : !warmPatch;
    kinds[Math.floor(R() * 4) * 2 + (warmHere ? 0 : 1)].pts.push({ x: px, z: pz });
  }
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3(), c = new THREE.Color();
  for (const k of kinds) {
    const mesh = new THREE.InstancedMesh(k.geo, mat, k.pts.length);
    k.pts.forEach((p, i) => {
      // no yaw: the little crosses must keep facing the camera
      const s = 0.95 + R() * 0.15, flip = R() < 0.5 ? -1 : 1;
      mesh.setMatrixAt(i, m4.compose(v.set(p.x, 0, p.z), q, sc.set(s * flip, s, s)));
      const b = 0.92 + R() * 0.12; mesh.setColorAt(i, c.setRGB(b, b, b));
    });
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    scene.add(mesh);
  }
}


// ---------- foliage and stone in the reference's language ----------
// hi-res: a pointed leaf (a long diamond at angle a) in the camera-facing plane, in place of a square fleck.
// Same four corners in the same order as the square, so the callers' triangle lists still work.
function leafShape(x, y, z, sz, a) {
  const L = sz * 1.25, Wd = sz * 0.5, ca = Math.cos(a), sa = Math.sin(a);
  const at = (u, v) => [x + u, y + v * 0.6, z - v * 0.8];   // u along x, v up the screen
  return [at(-ca * L, -sa * L), at(sa * Wd, -ca * Wd), at(ca * L, sa * L), at(-sa * Wd, ca * Wd)];
}
const SUN = new THREE.Vector3(1, 1.25, -0.35).normalize();
// A canopy made of small camera-facing leaf flecks, shaded dark to light towards the sun and top,
// darker inside, over a dark core so gaps read as shade: the same speckle as the grass tufts.
export function leafGeometry(seed, blobs, density, size, swayAmt = 0.06, ramp = CANOPIES[0]) {
  const R = rng(seed), pos = [], col = [], sw = [], nor = [];
  const pal = ramp.map((c) => C(...c));
  const d = new THREE.Vector3();
  for (const [cx, cy, cz, r] of blobs) {
    // dark core
    const core = new THREE.IcosahedronGeometry(r * 0.78, 1), cp = core.attributes.position, cn = core.attributes.normal;
    for (let i = 0; i < cp.count; i++) {
      pos.push(cp.getX(i) + cx, cp.getY(i) + cy, cp.getZ(i) + cz); nor.push(cn.getX(i), cn.getY(i), cn.getZ(i));
      col.push(pal[0].r, pal[0].g, pal[0].b); sw.push(swayAmt * 0.1 * cy);
    }
    const n = Math.round(density * r * r);
    for (let i = 0; i < n; i++) {
      d.set(R() * 2 - 1, R() * 2 - 1, R() * 2 - 1); if (d.lengthSq() > 1 || d.lengthSq() < 0.01) { i--; continue; }
      d.normalize();
      const depth = 0.8 + 0.26 * Math.cbrt(R());
      const x = cx + d.x * r * depth, y = cy + d.y * r * depth * 0.9, z = cz + d.z * r * depth;
      let L = 0.5 + d.dot(SUN) * 0.36 + d.y * 0.18 + (R() - 0.5) * 0.42;
      L *= 0.7 + 0.3 * (depth - 0.8) / 0.26;
      const c = pal[Math.max(0, Math.min(4, Math.floor(L * 5)))];
      const sz = size * (0.75 + R() * 0.5), ux = sz, vy = sz * 0.6, vz = -sz * 0.8;
      const P = SHAPES ? leafShape(x, y, z, sz, R() * Math.PI) : [[x - ux, y - vy, z - vz], [x + ux, y - vy, z - vz], [x + ux, y + vy, z + vz], [x - ux, y + vy, z + vz]];
      for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(...P[k]); col.push(c.r, c.g, c.b); sw.push(swayAmt * 0.3 * y); nor.push(0, 1, 0); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aSway', new THREE.Float32BufferAttribute(sw, 1));
  g.computeBoundingSphere();
  return g;
}
export function leafMaterial() {
  const m = patch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), true, true);
  m.shadowSide = THREE.DoubleSide;
  return m;
}

// ---------- painted shading, as in the reference scenes ----------
// Crowns, pines, bushes and boulders are solid forms painted the way the references paint them: a painter's
// light from the upper left, wrapped round the form, quantised into the object's own palette with a 4 x 4
// ordered dither, a speckle of leaves or grain, snow or moss on the tops. The painted colour then goes through
// the scene's real lighting with the normal held straight up (as the old leaf flecks were lit), so day and night,
// fire pools, cloud shadows and cast shadows all still apply while the bands stay crisp.
// The dither is fixed to the world, not the screen: U.uPix is the camera's whole-pixel position (from
// snapCamera), so walking never makes the pattern crawl.
export const PAINT_L = new THREE.Vector3(-0.72, 0.62, 0.2).normalize();
export function paintedMaterial(ramp, { sway = false, mute = true, speck = 0.3, cell = 0.1, snow = null, snowAmt = 0, lift = 0, side = THREE.FrontSide } = {}) {
  const mat = patch(new THREE.MeshLambertMaterial({ color: 0xffffff, side }), sway, mute), inner = mat.onBeforeCompile, key = mat.customProgramCacheKey();
  const cols = ramp.map((c) => (Array.isArray(c) ? C(...c) : new THREE.Color(c))); while (cols.length < 6) cols.push(cols[cols.length - 1]);
  mat.onBeforeCompile = (sh) => {
    inner(sh);
    Object.assign(sh.uniforms, { uRamp: { value: cols.slice(0, 6) }, uN: { value: Math.min(6, ramp.length) }, uPaintL: { value: PAINT_L }, uSpeck: { value: speck }, uSpeckF: { value: 1 / cell },
      uSnow: { value: snow ? C(...snow) : new THREE.Color(1, 1, 1) }, uSnowAmt: { value: snowAmt }, uLift: { value: lift }, uPix: U.uPix });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aShade; attribute float aUp; varying float vS; varying float vU; varying vec3 vObj;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvS = aShade; vU = aUp; vObj = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform vec3 uRamp[6]; uniform int uN; uniform vec3 uPaintL, uSnow; uniform float uSpeck, uSpeckF, uSnowAmt, uLift;
varying float vS; varying float vU; varying vec3 vObj;
const float PB[16] = float[16](0., 8., 2., 10., 12., 4., 14., 6., 3., 11., 1., 9., 15., 7., 13., 5.);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  vec3 Lv = normalize((viewMatrix * vec4(uPaintL, 0.0)).xyz), Uv = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
  float l = pow(dot(normal, Lv) * 0.5 + 0.5, 1.7) + vS + uLift;
${HIRES ? `  // hi-res: the same speckle, but smooth (trilinear between the cells) instead of hard cubes
  vec3 sq = vObj * uSpeckF, si = floor(sq), sf = sq - si; sf = sf * sf * (3.0 - 2.0 * sf);
  #define SPH(o) fract(sin(dot(si + o, vec3(12.9898, 78.233, 37.719))) * 43758.5453)
  float sp = mix(mix(mix(SPH(vec3(0,0,0)), SPH(vec3(1,0,0)), sf.x), mix(SPH(vec3(0,1,0)), SPH(vec3(1,1,0)), sf.x), sf.y),
                 mix(mix(SPH(vec3(0,0,1)), SPH(vec3(1,0,1)), sf.x), mix(SPH(vec3(0,1,1)), SPH(vec3(1,1,1)), sf.x), sf.y), sf.z);
  sp = clamp((sp - 0.5) * 1.7 + 0.5, 0.0, 1.0); l += (sp - 0.5) * uSpeck;`
  : `  float sp = fract(sin(dot(floor(vObj * uSpeckF), vec3(12.9898, 78.233, 37.719))) * 43758.5453); l += (sp - 0.5) * uSpeck;`}
${HIRES ? `  // hi-res: no pixel dither; neighbouring bands meet in a one-pixel blend so their edges don't stair-step
  float b = 0.0, fb = l * float(uN) - 0.5, i0 = floor(fb), w = max(fwidth(fb), 1e-4);
  vec3 pc = mix(uRamp[int(clamp(i0, 0.0, float(uN - 1)))], uRamp[int(clamp(i0 + 1.0, 0.0, float(uN - 1)))], clamp((fb - i0 - 0.5) / w + 0.5, 0.0, 1.0));`
  : `  vec2 fq = mod(floor(gl_FragCoord.xy) + uPix, 4.0); float b = (PB[int(fq.y) * 4 + int(fq.x)] + 0.5) / 16.0 - 0.5;
  int pi = int(clamp(floor(l * float(uN) + b * 0.9), 0.0, float(uN - 1)));
  vec3 pc = uRamp[pi];`}
${HIRES ? `  if (uSnowAmt > 0.0) { float sv = dot(normal, Uv) * 0.5 + vU * 0.7 + (sp - 0.5) * 0.3 - (1.0 - uSnowAmt), sw2 = max(fwidth(sv), 1e-4);
    pc = mix(pc, uSnow * mix(0.8, 1.0, smoothstep(0.38, 0.46, l)), smoothstep(-sw2, sw2, sv)); }`
  : `  if (uSnowAmt > 0.0 && dot(normal, Uv) * 0.5 + vU * 0.7 + (sp - 0.5) * 0.3 > 1.0 - uSnowAmt) pc = uSnow * (l + b * 0.3 > 0.42 ? 1.0 : 0.8);`}
  diffuseColor.rgb *= pc;
  normal = Uv;
}`);
  };
  mat.customProgramCacheKey = () => key + '-paint';
  return mat;
}
// per-vertex paint attributes: aShade (offset to the light: crevices, the underside, height in the crown) and aUp
export function paintAttrs(geo, shade = () => 0, up = () => 0, sway = null) {
  const p = geo.attributes.position, n = geo.attributes.normal, s = [], u = [], w = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    s.push(shade(x, y, z, n.getX(i), n.getY(i), n.getZ(i))); u.push(up(x, y, z)); if (sway) w.push(sway(x, y, z));
  }
  geo.setAttribute('aShade', new THREE.Float32BufferAttribute(s, 1)); geo.setAttribute('aUp', new THREE.Float32BufferAttribute(u, 1));
  if (sway) geo.setAttribute('aSway', new THREE.Float32BufferAttribute(w, 1));
  return geo;
}
// a lumpy ball: an icosphere pushed in and out by smooth noise over its directions
export function lumpGeometry(r, seed, detail = 2, amp = 0.2, sq = 1) {
  let g = new THREE.IcosahedronGeometry(1, detail); g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + amp * (vnoise(x * 1.7 + seed * 3.1, y * 1.7 + z * 1.3 - seed) - 0.5) * 2 + amp * 0.5 * (vnoise(x * 4 + seed, z * 4 + y * 2) - 0.5) * 2;
    p.setXYZ(i, x * r * k, y * r * k * sq, z * r * k);
  }
  g.computeVertexNormals(); return g;
}
// a crown of leaf clumps: each blob [x, y, z, r] is broken into smaller lumpy clumps over its surface, darker
// in the crevices where they tuck together and lower in the crown
export function clumpGeometry(seed, blobs, swayAmt = 0.06, sub = 1) {
  const R = rng(seed), clumps = [];
  for (const [cx, cy, cz, r] of blobs) {
    const n = Math.max(3, Math.round((4 + r * 7) * sub));
    for (let k = 0; k < n; k++) {
      const d = new THREE.Vector3(R() * 2 - 1, R() * 1.6 - 0.5, R() * 2 - 1); if (d.lengthSq() > 1 || d.lengthSq() < 0.02) { k--; continue; }
      d.normalize(); const t = 0.45 + R() * 0.35;
      clumps.push([cx + d.x * r * t, cy + d.y * r * t * 0.85, cz + d.z * r * t, r * (0.42 + R() * 0.2)]);
    }
  }
  const ys = clumps.map((c) => c[1]), y0 = Math.min(...ys), y1 = Math.max(...ys) + 1e-3;
  const parts = clumps.map(([x, y, z, r], k) => {
    const g = lumpGeometry(r, seed * 7 + k, 1, 0.22, 0.85); g.translate(x, y, z);
    const v = (R() - 0.5) * 0.12, hk = (y - y0) / (y1 - y0) - 0.5;
    return paintAttrs(g, (px, py, pz, nx, ny) => {
      let ao = 0; for (let j = 0; j < clumps.length; j++) { if (j === k) continue; const c = clumps[j], dd = Math.hypot(px - c[0], py - c[1], pz - c[2]) / c[3]; if (dd < 1.3) ao = Math.max(ao, 1.3 - dd); }
      return v + hk * 0.14 + ny * 0.06 - (ny < -0.3 ? 0.12 : 0) - Math.min(0.3, ao * 0.6);
    }, (px, py) => Math.min(1, Math.max(0, (py - y) / r * 0.5 + 0.5)), (px, py) => swayAmt * 0.3 * py);
  });
  const g = mergeGeometries(parts); g.computeBoundingSphere(); return g;
}
// the fringe: a few light leaf flecks just proud of the clumps, so a crown's edge goes feathery
export function fringeGeometry(seed, blobs, ramp, density = 22, size = 0.1, swayAmt = 0.06) {
  const fr = [ramp[2], ramp[2], ramp[3], ramp[3], ramp[4]];
  return leafGeometry(seed, blobs.map(([x, y, z, r]) => [x, y, z, r * 1.02]), density, size, swayAmt, fr);
}
// a tiered pine of drooping fronds: each tier a cone whose rim is cut into points that hang down
export function paintedPineGeometry(seed, tiers = 5, step = 0.78, rad0 = 1.55, taper = 0.27, y00 = 0.9) {
  const R = rng(seed), parts = [], M = 13;
  for (let t = 0; t < tiers; t++) {
    const yb = y00 + t * step, r = (rad0 - t * taper) * (0.94 + R() * 0.12), th = step * 1.45, rot = R() * 6, pos = [], ring = [];
    for (let k = 0; k < M; k++) { const a = rot + k / M * Math.PI * 2, rr = r * (k % 2 ? 0.7 : 1.0), dy = k % 2 ? th * 0.08 : -th * 0.3; ring.push([Math.cos(a) * rr, yb + dy, Math.sin(a) * rr]); }
    for (let k = 0; k < M; k++) { const A = ring[k], B = ring[(k + 1) % M]; pos.push(0, yb + th, 0, ...B, ...A, 0, yb + th * 0.3, 0, ...A, ...B); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
    parts.push(paintAttrs(g, (px, py, pz, nx, ny) => (ny < 0 ? -0.3 : 0) + (py - yb) / th * 0.2 - 0.08 + t / tiers * 0.06, (px, py) => Math.min(1, Math.max(0, (py - yb) / th)), (px, py) => 0.006 * py));
  }
  const g = mergeGeometries(parts); g.computeBoundingSphere(); return g;
}
// a rounded boulder, banded from a dark foot to a small highlight; moss creeps over its top in the shader
export function paintedRockGeometry(seed) {
  const g = lumpGeometry(0.7, seed, 2, 0.17, 0.85), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, Math.max(-0.18, p.getY(i)));
  g.computeVertexNormals();
  return paintAttrs(g, (x, y, z, nx, ny) => (ny < -0.2 ? -0.12 : 0) + y * 0.08, (x, y) => Math.min(1, Math.max(0, y / 0.6 * 0.5 + 0.5)));
}
// the palette a stone colour paints with, dark foot to highlight
export function stoneRamp(hex) {
  const c = new THREE.Color(hex).convertLinearToSRGB(), b = [c.r, c.g, c.b].map((v) => v * 255);
  return [0.3, 0.5, 0.72, 0.9, 1.05, 1.18].map((k, i) => b.map((v) => Math.min(255, Math.round(v * k + (i > 3 ? (i - 3) * 10 : 0)))));
}

// A lumpy boulder: displaced icosahedron, flattened underneath, each facet coloured by its facing,
// with moss on the upward faces.
// stoneHex / mossRamp / mossAmt let the reference scenes colour rocks their own way
export function rockGeometry(seed, stoneHex = LOOK.stone[0], mossRamp = LOOK.moss, mossAmt = 0.55, detail = 1) {
  const R = rng(seed), g = new THREE.IcosahedronGeometry(0.7, detail), p = g.attributes.position;
  const ox = R() * 50, oz = R() * 50;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + (vnoise(x * 2.2 + ox, z * 2.2 + y * 1.7 + oz) - 0.5) * 0.5;
    p.setXYZ(i, x * k, Math.max(-0.18, y * k * 0.85), z * k);
  }
  g.computeVertexNormals();
  const col = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), nrm = new THREE.Vector3();
  const sb = new THREE.Color(stoneHex), stone = [0.5, 0.72, 0.92, 1.15].map((k) => sb.clone().multiplyScalar(k)), moss = mossRamp.map((c) => C(...c));
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    nrm.subVectors(c, b).cross(a.clone().sub(b)).normalize();
    const L = 0.45 + nrm.dot(SUN) * 0.35 + nrm.y * 0.15 + (R() - 0.5) * 0.3;
    let cc = stone[Math.max(0, Math.min(3, Math.floor(L * 4)))];
    if (nrm.y > 0.5 && R() < mossAmt) cc = moss[R() < 0.6 ? 0 : 1];
    for (let k = 0; k < 3; k++) col.push(cc.r, cc.g, cc.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

// A small dithered stone texture for cliffs, standing stones and pillars.
let stoneTexCache = null;
export function stoneTexture() {
  if (stoneTexCache) return stoneTexCache;
  const N = 32, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const ctx = cv.getContext('2d'), img = ctx.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const n = vnoise(x * 0.3, y * 0.3) * 0.6 + hash2(x, y) * 0.4;
    const lv = [0.72, 0.86, 1.0, 1.12][Math.min(3, Math.floor(n * 4))];
    const crack = (Math.abs(((x + y * 0.4) % 11) - 5.5) < 0.5 && hash2(x >> 2, y >> 2) > 0.6) ? 0.68 : 1;
    const mossy = vnoise(x * 0.2 + 9, y * 0.2) > 0.7 && hash2(x, y + 99) > 0.35;
    const k = (i) => img.data[(y * N + x) * 4 + i];
    void k;
    const o = (y * N + x) * 4;
    if (mossy) { img.data[o] = 150 * lv; img.data[o + 1] = 190 * lv; img.data[o + 2] = 120 * lv; }
    else { const g = 210 * lv * crack; img.data[o] = g; img.data[o + 1] = g * 0.98; img.data[o + 2] = g * 0.92; }
    img.data[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return (stoneTexCache = t);
}
let turfTexCache = null;
export function turfTexture() {
  if (turfTexCache) return turfTexCache;
  const N = 32, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const ctx = cv.getContext('2d'), img = ctx.createImageData(N, N);
  const pal = LOOK.turf;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const n = vnoise(x * 0.4, y * 0.4) * 0.55 + hash2(x + 7, y) * 0.45, c = pal[Math.min(3, Math.floor(n * 4.2))];
    const o = (y * N + x) * 4; img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2]; img.data[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return (turfTexCache = t);
}
export function stoneMaterial(color, repeat = 1) {
  let map = stoneTexture();
  if (repeat !== 1) { map = map.clone(); map.repeat.set(repeat, repeat); map.needsUpdate = true; }
  return envLambert(color, { map, flatShading: true });
}

// ---------- trees, rocks, cliffs, water ----------
// A tapered trunk with a root flare that forks into three branches up into the crown, shaded per facet.
export function trunkGeometry() {
  const parts = [];
  const seg = (x0, y0, z0, x1, y1, z1, r0, r1) => {
    const a = new THREE.Vector3(x0, y0, z0), b = new THREE.Vector3(x1, y1, z1), d = b.clone().sub(a), L = d.length();
    const g = new THREE.CylinderGeometry(r1, r0, L, 6, 1); g.translate(0, L / 2, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); g.translate(a.x, a.y, a.z);
    parts.push(g.toNonIndexed());
  };
  seg(0, 0, 0, 0.05, 2.7, 0, 0.44, 0.26);
  seg(0.05, 2.3, 0, 1.4, 3.6, 0.2, 0.2, 0.08); seg(0.05, 2.4, 0, -1.3, 3.6, -0.2, 0.2, 0.08); seg(0.05, 2.6, 0, 0.2, 4.0, -0.5, 0.18, 0.07);
  for (let k = 0; k < 4; k++) { const a = k / 4 * Math.PI * 2 + 0.4; seg(0, 0.35, 0, Math.cos(a) * 0.7, -0.05, Math.sin(a) * 0.7, 0.16, 0.06); }
  const g = mergeGeometries(parts.map((p) => { p.deleteAttribute('uv'); return p; }));
  const base = new THREE.Color(LOOK.trunk), p = g.attributes.position, n = g.attributes.normal, col = [];
  for (let i = 0; i < p.count; i++) {
    const L = 0.55 + Math.max(0, n.getX(i) * SUN.x + n.getY(i) * SUN.y + n.getZ(i) * SUN.z) * 0.6 + (hash2(Math.floor(p.getY(i) * 6), i % 7) - 0.5) * 0.15;
    col.push(base.r * L, base.g * L, base.b * L);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}
// A tiered pine: stacked cones of leaf flecks over dark cores; the sunlit upper faces take the light end of the
// ramp, which is snow in the winter look.
// fleck / tiers / step / taper let the reference scenes make taller, finer pines; the defaults are the game's
export function pineGeometry(seed, ramp, fleck = 0.12, tiers = 5, step = 0.78, rad0 = 1.55, taper = 0.27, y00 = 0.9) {
  const R = rng(seed), pos = [], col = [], sw = [], nor = [], pal = ramp.map((c) => C(...c));
  for (let k = 0; k < tiers; k++) {
    const y0 = y00 + k * step, rad = rad0 - k * taper, h = step * 1.35;
    const core = new THREE.ConeGeometry(rad * 0.85, h, 7, 1, true).toNonIndexed(); core.translate(0, y0 + h / 2, 0);
    const cp = core.attributes.position, cn = core.attributes.normal;
    for (let i = 0; i < cp.count; i++) { pos.push(cp.getX(i), cp.getY(i), cp.getZ(i)); nor.push(cn.getX(i), cn.getY(i), cn.getZ(i)); col.push(pal[0].r, pal[0].g, pal[0].b); sw.push(0.006 * cp.getY(i)); }
    const n = Math.round(150 * rad * rad * (0.12 / fleck) ** 2 * (step / 0.78));
    for (let i = 0; i < n; i++) {
      const a = R() * Math.PI * 2, t = Math.pow(R(), 0.7), r = rad * (1 - t) * (0.92 + R() * 0.16), x = Math.cos(a) * r, z = Math.sin(a) * r, y = y0 + t * h;
      const nx = Math.cos(a), nz = Math.sin(a), up = 0.8;
      let L = 0.45 + (nx * SUN.x + up * SUN.y + nz * SUN.z) * 0.32 + (1 - t) * -0.12 + (R() - 0.5) * 0.4 + (t > 0.05 && R() < 0.35 ? 0.3 : 0);
      const c = pal[Math.max(1, Math.min(4, Math.floor(L * 5)))];
      const sz = fleck * (0.75 + R() * 0.5), ux = sz, vy = sz * 0.6, vz = -sz * 0.8;
      const P = [[x - ux, y - vy, z - vz], [x + ux, y - vy, z - vz], [x + ux, y + vy, z + vz], [x - ux, y + vy, z + vz]];
      for (const q of [0, 1, 2, 0, 2, 3]) { pos.push(...P[q]); col.push(c.r, c.g, c.b); sw.push(0.01 * y); nor.push(0, 1, 0); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aSway', new THREE.Float32BufferAttribute(sw, 1));
  g.computeBoundingSphere();
  return g;
}

export function buildProps(scene, cols, { dense = false } = {}) {   // dense: pack the trees round the start (the adventure; Survivors needs room to fight)
  const R = rng(1234);
  const trees = [];
  const okTree = (x, z) => !(reserved(x, z) || pathDist(x, z) < 2.5 || dist(x, z, ARENA) < ARENA.r + 1.5 || dist(x, z, POND) < POND.r + 2 || inCliff(x, z) || Math.hypot(x - CAMP.x, z - CAMP.z) < 7 ||
    dist(x, z, CIRCLE) < 11 || Math.hypot(x - START.x, z - START.z) < 6);
  for (let z = -HALF + 1; z < HALF; z += 3.1) for (let x = -HALF + 1; x < HALF; x += 3.1) {
    const px = x + (R() - 0.5) * 2.4, pz = z + (R() - 0.5) * 2.4;
    if (!okTree(px, pz)) continue;
    const ed = edgeDist(px, pz);
    const grove = fbm(px * 0.06 + 9, pz * 0.06 - 4, 3) > 0.7 && ed > 8 && pathDist(px, pz) > 6;
    // frame the places you walk, as the references do: trees along the paths, round the camp and by the water
    const pd = pathDist(px, pz), dc = Math.hypot(px - CAMP.x, pz - CAMP.z), dw = dist(px, pz, POND) - POND.r;
    const framing = (pd > 3.4 && pd < 8 && vnoise(px * 0.13 + 4, pz * 0.13) > 0.42) || (dc > 7.5 && dc < 13) || (dw > 2.5 && dw < 7 && vnoise(px * 0.2, pz * 0.2 + 9) > 0.35);
    // the references are packed: within sight of the start nearly every free spot off the path holds a tree
    const nearStart = dense && Math.hypot(px - START.x, (pz - START.z) * 1.3) < 20 && pd > 3.6;
    if (ed < 12 + vnoise(px * 0.2, pz * 0.2) * 5 || northForest(px, pz) || (grove && R() < 0.55) || (framing && R() < 0.5) || (nearStart && R() < 0.62)) trees.push({ x: px, z: pz, s: (0.75 + R() * 0.45) * (LOOK.treeK || 1), rot: R() * 6.28, t: R() });
  }
  // Trees after the references: a broad, layered crown of leaf flecks on a tapered trunk that forks into
  // branches, or (in snowy / riso looks) a tiered pine. Hues come from LOOK.canopies, picked by grove.
  const trunkAll = trunkGeometry();
  const variants = [
    [[0, 3.8, 0, 1.5], [1.4, 3.6, 0.3, 1.2], [-1.4, 3.7, -0.2, 1.25], [0.6, 4.4, -0.5, 1.1], [-0.5, 4.5, 0.5, 1.0], [0.2, 3.3, 1.0, 1.0]],
    [[0, 3.6, 0, 1.4], [0.8, 4.3, 0.2, 1.05], [-0.75, 4.1, -0.3, 1.1], [0.1, 5.0, 0, 0.85], [0, 3.2, 0.9, 0.9]],
    [[0.3, 3.7, 0, 1.4], [1.6, 3.4, 0.2, 1.15], [-1.1, 3.9, 0, 1.15], [0.5, 4.5, 0.3, 1.0], [2.4, 3.1, -0.3, 0.8]],
  ];
  // painted crowns: clumps (shared by every hue; the material carries the palette) plus a fringe of light flecks
  const clumpVariants = variants.map((b, k) => clumpGeometry(300 + k, b, 0.06));
  const fringeVariants = variants.map((b, k) => CANOPIES.map((rp, h) => fringeGeometry(300 + k + h * 17, b, rp)));
  const canopyMats = CANOPIES.map((rp) => paintedMaterial(rp, { sway: true }));
  const pineVariants = [0, 1].map((k) => paintedPineGeometry(400 + k));
  // a pine palette whose light end is near white is a snowy one (the winter look): paint the snow on the tops
  const pl = LOOK.pine || [[8, 30, 34], [22, 64, 66], [52, 104, 92]], snowy = pl[2][0] + pl[2][1] + pl[2][2] > 600;
  // (a plain pine palette gets more spread so the tiers read)
  const pineMat = paintedMaterial(snowy ? ramp5([pl[0], pl[1], pl[1].map((v, i) => Math.round(v * 1.45 + 10 + i * 2))])
    : ramp5([pl[0].map((v) => Math.round(v * 0.7)), pl[1], pl[2].map((v) => Math.min(255, Math.round(v * 1.5 + 16)))]), { sway: true, snow: snowy ? pl[2] : null, snowAmt: snowy ? 0.55 : 0 });
  // groves share a hue, with the odd tree of another
  const hueAt = (t) => { const n = CANOPIES.length, u = vnoise(t.x * 0.16 + 3, t.z * 0.16 - 5) * 0.55 + t.t * 0.45; return Math.max(0, Math.min(n - 1, Math.floor(u * n))); };
  const leafM = leafMaterial();
  const trunks = new THREE.InstancedMesh(trunkAll, envLambert(0xffffff, { vertexColors: true, flatShading: true }), trees.length);
  // canopies are grouped by kind and by map chunk so off-screen forest is culled
  const groupMap = new Map();
  trees.forEach((t) => {
    t.pine = (t.t * 7.3) % 1 < LOOK.pines;
    const k = t.pine ? 9 : Math.floor(t.t * variants.length) % variants.length, h = t.pine ? Math.floor(t.t * 13) % 2 : hueAt(t);
    const key = (h * 10 + k) * 10000 + Math.floor((t.x + HALF) / 28) * 100 + Math.floor((t.z + HALF) / 28);
    if (!groupMap.has(key)) groupMap.set(key, { k, h, list: [] });
    groupMap.get(key).list.push(t);
  });
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3(), cc = new THREE.Color();
  const q0 = new THREE.Quaternion();
  trees.forEach((t, i) => {
    e.set(0, t.rot, 0); q.setFromEuler(e);
    const cy = t.pine ? 1 : (LOOK.crownY || 1);
    trunks.setMatrixAt(i, m4.compose(v.set(t.x, 0, t.z), q, t.pine ? sc.set(t.s * 0.8, t.s * 0.55 * (LOOK.pineK || 1), t.s * 0.8) : sc.set(t.s, t.s * cy, t.s)));
    cols.add({ x: t.x, z: t.z, r: 0.5 * t.s });
  });
  trunks.castShadow = trunks.receiveShadow = true; trunks.computeBoundingSphere(); scene.add(trunks);
  for (const { k, h, list } of groupMap.values()) {
    // canopies keep facing the camera (no yaw); mirroring and scale give the variety
    // painted solids can't be mirrored (it turns them inside out), so variety comes from the variants and scale
    const meshes = [new THREE.InstancedMesh(k === 9 ? pineVariants[h] : clumpVariants[k], k === 9 ? pineMat : canopyMats[h], list.length)];
    if (k !== 9) meshes.push(new THREE.InstancedMesh(fringeVariants[k][h], leafM, list.length));
    for (const mesh of meshes) {
      list.forEach((t, i) => {
        const pk = k === 9 ? LOOK.pineK || 1 : 1, cy = k === 9 ? 1.15 : LOOK.crownY || 1, wk = k === 9 ? 1 : 1 + (1 - cy) * 0.5;
        mesh.setMatrixAt(i, m4.compose(v.set(t.x, 0, t.z), q0, sc.set(t.s * wk * pk, t.s * cy * pk, t.s * wk * pk)));
        const b = 0.88 + (t.rot % 1) * 0.24; mesh.setColorAt(i, cc.setRGB(b, b, b * 0.96));
      });
      mesh.castShadow = mesh === meshes[0]; mesh.receiveShadow = mesh === meshes[0]; mesh.computeBoundingSphere(); scene.add(mesh);
    }
  }

  // undergrowth: low painted shrubs round the tree feet and along the path verges, so the ground between
  // the trees is as layered as in the references (its own random stream, so the rest of the layout holds)
  {
    const R2 = rng(4321), under = [];
    const okU = (x, z) => pathDist(x, z) > 1.9 && !reserved(x, z) && dist(x, z, POND) > POND.r + 0.8 && Math.hypot(x - CAMP.x - 1.6, z - CAMP.z) > 3.4 &&
      Math.hypot(x - START.x, z - START.z) > 2.5 && Math.hypot(x - CAMP.x + 2.2, z - CAMP.z + 2.4) > 2 && !inCliff(x, z) && dist(x, z, CIRCLE) > 9 && dist(x, z, ARENA) > ARENA.r;
    for (const t of trees) {
      if (edgeDist(t.x, t.z) < 13 || t.z < CLIFF.z0) continue;
      const m = 1 + Math.floor(R2() * 3);
      for (let k = 0; k < m; k++) { const a = R2() * 6.28, r = (1.2 + R2() * 1.5) * t.s, x = t.x + Math.cos(a) * r, z = t.z + Math.sin(a) * r; if (okU(x, z)) under.push({ x, z, s: 0.55 + R2() * 0.6 }); }
    }
    for (const pl of PATHS) for (let i = 0; i < pl.length - 1; i++) {
      const [ax, az] = pl[i], [bx, bz] = pl[i + 1], L = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / L, nz = (bx - ax) / L;
      for (let d = 0; d < L; d += 1.3) for (const sd of [-1, 1]) {
        if (R2() > 0.42) continue;
        const o = 2.1 + R2() * 1.4, x = ax + (bx - ax) * d / L + nx * o * sd, z = az + (bz - az) * d / L + nz * o * sd;
        if (okU(x, z) && edgeDist(x, z) > 10) under.push({ x, z, s: 0.45 + R2() * 0.5 });
      }
    }
    const ug = [0, 1].map((k) => clumpGeometry(800 + k, k ? [[0, 0.32, 0, 0.46], [0.38, 0.26, 0.12, 0.34], [-0.3, 0.24, -0.1, 0.3]] : [[0, 0.3, 0, 0.5], [-0.36, 0.24, 0.1, 0.34]], 0.04, 0.75));
    const um = BUSHES.map((rp) => paintedMaterial(rp, { sway: true }));
    const groups = new Map();
    for (const u of under) {
      const h = Math.min(BUSHES.length - 1, Math.floor((vnoise(u.x * 0.09 - 2, u.z * 0.09 + 6) * 0.7 + R2() * 0.3) * BUSHES.length)), k = R2() < 0.5 ? 0 : 1;
      const key = (h * 2 + k) * 10000 + Math.floor((u.x + HALF) / 28) * 100 + Math.floor((u.z + HALF) / 28);
      if (!groups.has(key)) groups.set(key, { h, k, list: [] });
      groups.get(key).list.push(u);
    }
    const m4u = new THREE.Matrix4(), vu = new THREE.Vector3(), su = new THREE.Vector3(), qu = new THREE.Quaternion();
    for (const { h, k, list } of groups.values()) {
      const mesh = new THREE.InstancedMesh(ug[k], um[h], list.length);
      list.forEach((u, i) => mesh.setMatrixAt(i, m4u.compose(vu.set(u.x, 0, u.z), qu, su.set(u.s * 1.2, u.s, u.s * 1.2))));
      mesh.castShadow = true; mesh.receiveShadow = true; mesh.computeBoundingSphere(); scene.add(mesh);
    }
  }

  // rocks
  const rocks = [];
  for (let n = 0; n < 70; n++) {
    let x, z, tries = 0;
    do { x = (R() * 2 - 1) * (HALF - 14); z = (R() * 2 - 1) * (HALF - 14); tries++; } while (tries < 20 && (reserved(x, z) || grassBlocked(x, z) || pathDist(x, z) < 3 || dist(x, z, CIRCLE) < 10 || Math.hypot(x - START.x, z - START.z) < 8));
    rocks.push({ x, z, s: 0.5 + R() * 0.9, sy: 0.55 + R() * 0.4, rot: R() * 6.28 });
  }
  // a ring of dark boulders along the pond shore, some standing in the water (as in the references)
  for (let n = 0; n < 52; n++) { const a = n / 52 * 6.28 + R() * 0.1, r = POND.r - 0.6 + R() * 1.6; if (R() < 0.18) continue; rocks.push({ x: POND.x + Math.cos(a) * r, z: POND.z + Math.sin(a) * r, s: 0.8 + R() * 0.9, sy: 0.5 + R() * 0.35, rot: R() * 6 }); }
  // outcrops: clusters of big slabs and boulders out in the fields
  for (let n = 0; n < 22; n++) {
    let x, z, tries = 0;
    do { x = (R() * 2 - 1) * (HALF - 16); z = (R() * 2 - 1) * (HALF - 16); tries++; } while (tries < 30 && (reserved(x, z) || grassBlocked(x, z) || pathDist(x, z) < 5 || dist(x, z, CIRCLE) < 12 || dist(x, z, POND) < POND.r + 4 || Math.hypot(x - START.x, z - START.z) < 12 || Math.hypot(x - CAMP.x, z - CAMP.z) < 9));
    if (tries >= 30) continue;
    const m = 3 + Math.floor(R() * 4);
    for (let k = 0; k < m; k++) { const a = R() * 6.28, r = k ? 0.8 + R() * 1.6 : 0; rocks.push({ x: x + Math.cos(a) * r, z: z + Math.sin(a) * r, s: (k ? 0.8 : 1.6) + R() * 0.9, sy: 0.45 + R() * 0.5, rot: R() * 6 }); }
  }
  if (LOOK.lavaCracks) {   // the spring is a lava pool there: let it light its surroundings
    const lv = new THREE.PointLight(LOOK.lavaCracks, 22, 13, 1.3); lv.position.set(SPRING.x, 1.2, SPRING.z); scene.add(lv);
    const hl = halo(LOOK.lavaCracks, SPRING.r * 3, 0.45); hl.position.set(SPRING.x, 0.6, SPRING.z); scene.add(hl);
  }
  // the spring's rim: a ring of boulders, as round the pools in the references
  for (let n = 0; n < 16; n++) { const a = n / 16 * 6.28 + 0.2, r = SPRING.r + 0.15 + (n % 3) * 0.25; if (n % 5 === 2) continue; rocks.push({ x: SPRING.x + Math.cos(a) * r, z: SPRING.z + Math.sin(a) * r, s: 0.5 + ((n * 7) % 5) * 0.12, sy: 0.55, rot: n }); }
  // a landmark in the opening view, after each look's reference: crags in the snowy, riso, pastel and volcanic looks
  if (LOOK.landmark === 'crags') for (const [dx, dz, s2, sy] of [[-8.8, 55.2, 2.2, 2.0], [-7.2, 54.0, 1.5, 1.4], [-10.4, 56.6, 1.3, 1.1], [-9.8, 53.4, 1.1, 0.9], [5.2, 51.4, 1.6, 1.5], [6.4, 50.6, 1.1, 1.0]]) rocks.push({ x: dx, z: dz, s: s2, sy, rot: dx * dz });
  const rockGeos = [0, 1, 2, 3].map((k) => paintedRockGeometry(700 + k));
  const rockMat = paintedMaterial(stoneRamp(LOOK.stone[0]), { speck: 0.16, cell: 0.08, snow: LOOK.rockTop || LOOK.moss[LOOK.moss.length - 1], snowAmt: LOOK.rockTop ? 0.45 : 0.32 });
  rockGeos.forEach((geo, k) => {
    const list = rocks.filter((r, i) => i % 4 === k);
    const mesh = new THREE.InstancedMesh(geo, rockMat, list.length);
    list.forEach((r, i) => {
      e.set(R() * 0.25, r.rot, R() * 0.25); q.setFromEuler(e);
      mesh.setMatrixAt(i, m4.compose(v.set(r.x, 0.12 * r.s, r.z), q, sc.set(r.s, r.s * (r.sy + 0.15), r.s * 1.1)));
      const b = 0.9 + R() * 0.2; mesh.setColorAt(i, cc.setRGB(b, b, b));
      cols.add({ x: r.x, z: r.z, r: 0.6 * r.s });
    });
    mesh.castShadow = mesh.receiveShadow = true; mesh.computeBoundingSphere(); scene.add(mesh);
  });

  // ruins: crumbling block walls (after the stone ruin reference), batched into one instanced mesh
  {
    const blocks = [], tops = [], spots = [];
    const free = (x, z) => !(reserved(x, z) || grassBlocked(x, z) || pathDist(x, z) < 7 || dist(x, z, CIRCLE) < 14 || dist(x, z, POND) < POND.r + 6 || dist(x, z, ARENA) < ARENA.r + 6 ||
      Math.hypot(x - START.x, z - START.z) < 14 || Math.hypot(x - CAMP.x, z - CAMP.z) < 12 || edgeDist(x, z) < 16 || inCliff(x, z) || z < CLIFF.z1 + 6);
    for (let tries = 0; tries < 400 && spots.length < 7; tries++) {
      const x = (R() * 2 - 1) * (HALF - 18), z = (R() * 2 - 1) * (HALF - 18);
      if ([[-4, -3], [4, -3], [-4, 3], [4, 3], [0, 0]].every(([dx, dz]) => free(x + dx, z + dz)) && spots.every((p) => Math.hypot(p.x - x, p.z - z) > 30) && trees.every((t) => Math.hypot(t.x - x, t.z - z) > 6) && rocks.every((r) => Math.hypot(r.x - x, r.z - z) > 6)) spots.push({ x, z, rot: R() < 0.5 ? 0 : 1 });
    }
    if (LOOK.landmark === 'ruin') spots.push({ x: -8.5, z: 55.5, rot: 1 });   // one in the opening view
    // a wall from (ax,az) to (bx,bz) in local space: courses of offset blocks, broken towards the ends
    const wall = (sp, ax, az, bx, bz, hMax, door) => {
      const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / 0.9)), CH2 = 0.5;
      const tr = (lx, lz) => sp.rot ? [sp.x - lz, sp.z + lx] : [sp.x + lx, sp.z + lz];
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n, lx = ax + (bx - ax) * t, lz = az + (bz - az) * t;
        const broken = Math.min(1, Math.min(t, 1 - t) * 3.2 + 0.25) * (0.75 + R() * 0.25);
        const h = Math.max(1, Math.round(hMax * broken / CH2));
        for (let c = 0; c < h; c++) {
          if (door && Math.abs(t - 0.5) < 0.12 && c < h - 1 && c < 4) continue;
          const off = (c % 2) * 0.45 * (bx !== ax ? 1 : 0), offz = (c % 2) * 0.45 * (bz !== az ? 1 : 0);
          const [wx, wz] = tr(lx + off * 0.5 + (R() - 0.5) * 0.05, lz + offz * 0.5 + (R() - 0.5) * 0.05);
          const along = bx !== ax ? !sp.rot : !!sp.rot;
          blocks.push({ x: wx, y: c * CH2 + CH2 / 2, z: wz, sx: along ? 0.86 : 0.8, sy: CH2 * 0.94, sz: along ? 0.8 : 0.86, b: 0.82 + R() * 0.3, ry: (R() - 0.5) * 0.08 });
        }
        if (R() < 0.7) { const [wx, wz] = tr(lx, lz); tops.push({ x: wx, y: h * CH2 + 0.06, z: wz }); }
      }
      const [x0, z0] = tr(ax, az), [x1, z1] = tr(bx, bz);
      cols.add({ x0: Math.min(x0, x1) - 0.45, x1: Math.max(x0, x1) + 0.45, z0: Math.min(z0, z1) - 0.45, z1: Math.max(z0, z1) + 0.45 });
    };
    for (const sp of spots) {
      wall(sp, -3.2, -1.8, 3.2, -1.8, 3.2, true);
      wall(sp, -3.2, -1.3, -3.2, 1.8, 2.0, false);
      if (R() < 0.6) wall(sp, 3.2, -1.3, 3.2, 0.4, 1.4, false);
      for (let k = 0; k < 7; k++) { const a = R() * 6.28, r = 2.5 + R() * 3; blocks.push({ x: sp.x + Math.cos(a) * r, y: 0.22, z: sp.z + Math.sin(a) * r, sx: 0.7 + R() * 0.4, sy: 0.45, sz: 0.6 + R() * 0.3, b: 0.8 + R() * 0.25, ry: R() * 3 }); }
    }
    const ruinM = stoneMaterial(LOOK.ruin);
    // the faces the camera sees are on the shade side, so the stone carries a little of its own light
    ruinM.emissive = new THREE.Color(LOOK.ruin).multiplyScalar(0.32); ruinM.emissiveMap = ruinM.map;
    const bm = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), ruinM, blocks.length);
    blocks.forEach((b, i) => {
      e.set(0, b.ry, 0); q.setFromEuler(e);
      bm.setMatrixAt(i, m4.compose(v.set(b.x, b.y, b.z), q, sc.set(b.sx, b.sy, b.sz))); bm.setColorAt(i, cc.setRGB(b.b, b.b, b.b * 0.97));
    });
    bm.castShadow = bm.receiveShadow = true; bm.computeBoundingSphere(); scene.add(bm);
    const tm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.95, 0.14, 0.95), envLambert(0xffffff, { map: turfTexture() }), tops.length);
    tops.forEach((t, i) => tm.setMatrixAt(i, m4.compose(v.set(t.x, t.y, t.z), q0, sc.set(1, 1, 1))));
    tm.receiveShadow = true; tm.computeBoundingSphere(); scene.add(tm);
    RUINS.push(...spots);
  }

  // cliff wall across the north with a gap for the shrine gate
  const rockM = stoneMaterial(LOOK.stone[0]), rockDark = stoneMaterial(LOOK.stone[1]), topM = envLambert(0xffffff, { map: turfTexture() });
  const boxG = new THREE.BoxGeometry(1, 1, 1);
  for (let x = -HALF; x < HALF; x += 3) {
    const cx = x + 1.5;
    if (Math.abs(cx) < CLIFF.gap + 1.5) continue;
    const h = 2.8 + R() * 1.4, d = 3.4 + R() * 1.0, zc = (CLIFF.z0 + CLIFF.z1) / 2 + (R() - 0.5) * 0.6;
    const b = new THREE.Mesh(boxG, R() < 0.5 ? rockM : rockDark); b.scale.set(3.05, h, d); b.position.set(cx, h / 2, zc);
    const t = new THREE.Mesh(boxG, topM); t.scale.set(3.1, 0.3, d + 0.1); t.position.set(cx, h + 0.1, zc);
    // a ledge stone at the foot
    if (R() < 0.6) { const l = new THREE.Mesh(boxG, rockDark); const lh = 0.6 + R() * 0.8; l.scale.set(1 + R() * 1.5, lh, 1.2); l.position.set(cx + (R() - 0.5) * 1.5, lh / 2, zc + d / 2 + 0.3); l.castShadow = l.receiveShadow = true; scene.add(l); }
    for (const m of [b, t]) { m.castShadow = m.receiveShadow = true; scene.add(m); }
  }
  cols.add({ x0: -HALF, x1: -2.05, z0: CLIFF.z0 - 0.3, z1: CLIFF.z1 + 0.5 });
  cols.add({ x0: 2.05, x1: HALF, z0: CLIFF.z0 - 0.3, z1: CLIFF.z1 + 0.5 });

  // arena pillars
  const pillarM = stoneMaterial(LOOK.stone[2]);
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + k * Math.PI / 2, px = ARENA.x + Math.cos(a) * 8, pz = ARENA.z + Math.sin(a) * 8;
    const h = 2.4 + R() * 1.4;
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.85, h, 6), pillarM); p.position.set(px, h / 2, pz);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.35, 6), pillarM); cap.position.set(px, h + 0.17, pz); cap.rotation.z = (R() - 0.5) * 0.2;
    for (const m of [p, cap]) { m.castShadow = m.receiveShadow = true; scene.add(m); }
    cols.add({ x: px, z: pz, r: 0.85, pillar: true });
  }

  // pond, and the spring by the start
  for (const W of [POND, SPRING]) {
  const water = new THREE.Mesh(new THREE.CircleGeometry(W.r + 0.2, 48), new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime, uRain: U.uRain, uClouds: U.uClouds, uC: { value: new THREE.Vector3(W.x, W.r, W.z) } },
    vertexShader: `varying vec3 vWorld; void main(){ vec4 w = modelMatrix*vec4(position,1.0); vWorld=w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform float uTime; uniform vec3 uC; varying vec3 vWorld; ${CLOUD_GLSL}
      vec3 lin(vec3 c){ return pow(c / 255.0, vec3(2.2)); }
      void main(){
        // snap to the ground's texel grid so the water is pixel art like everything else (hi-res: no snap)
        vec2 p = ${HIRES ? 'vWorld.xz' : `(floor(vWorld.xz * ${WPU}.0) + 0.5) / ${WPU}.0`};
        float d = length(p - uC.xz) / uC.y + (vn(p * 0.7) - 0.5) * 0.1;
        if (d > 1.0) discard;
        // stepped depth bands, gently wobbling
        float band = d + (vn(p * 0.9 + vec2(uTime * 0.04, uTime * 0.017)) - 0.5) * 0.12;
${HIRES ? `        // hi-res: the same bands, with their edges blended over one screen pixel
        float bw = max(fwidth(band), 1e-4);
        vec3 col = lin(vec3(${LOOK.water[0].join(', ')}));
        col = mix(col, lin(vec3(${LOOK.water[1].join(', ')})), smoothstep(0.5 - bw, 0.5 + bw, band));
        col = mix(col, lin(vec3(${LOOK.water[2].join(', ')})), smoothstep(0.74 - bw, 0.74 + bw, band));
        col = mix(col, lin(vec3(${LOOK.water[3].join(', ')})), smoothstep(0.9 - bw, 0.9 + bw, band));
        // a thin dark seam between the middle bands instead of a dithered one
        col = mix(col, lin(vec3(${LOOK.water[0].join(', ')})), (1.0 - smoothstep(0.006, 0.006 + bw, abs(band - 0.74))) * 0.7);
        float hv = h21(floor(vWorld.xz * 24.0));`
  : `        vec3 col = band < 0.5 ? lin(vec3(${LOOK.water[0].join(', ')})) : band < 0.74 ? lin(vec3(${LOOK.water[1].join(', ')})) : band < 0.9 ? lin(vec3(${LOOK.water[2].join(', ')})) : lin(vec3(${LOOK.water[3].join(', ')}));
        // a dithered seam between bands
        float hv = h21(floor(vWorld.xz * ${WPU}.0));
        if (abs(band - 0.74) < 0.02 && hv > 0.5) col = lin(vec3(${LOOK.water[0].join(', ')}));`}
        // drifting ripple dashes, a few texels long, on alternate rows
        float row = floor(vWorld.z * ${PPU}.0), sp = 1.2 + h21(vec2(row, 3.0)) * 1.6;
        float xx = vWorld.x * ${PPU}.0 + uTime * sp * 0.35 * (mod(row, 2.0) < 1.0 ? 1.0 : -1.0);
        float seg = floor(xx / 7.0), on = step(0.86, h21(vec2(seg, row))) * step(fract(xx / 7.0), 0.45);
        on *= step(0.3, sin(uTime * 0.45 + seg * 2.3 + row));
        col = mix(col, lin(vec3(${LOOK.water[4].join(', ')})), on * (band < 0.9 ? 0.75 : 0.0));
        // rain rings: each cell gets its own drop on its own clock (after glsl-studies' rain rings on a pond)
        vec2 rc = floor(p * 0.55), rf = fract(p * 0.55) - 0.5;
        float rh = h21(rc), rph = fract(uTime * 0.8 + rh * 7.0);
        vec2 ro = vec2(h21(rc + 3.1), h21(rc + 7.7)) - 0.5;
        float rr = length(rf - ro * 0.4);
        float ring = step(abs(rr - rph * 0.45), 0.045) * step(h21(rc + 11.0 + floor(uTime * 0.8 + rh * 7.0)), uRain * 0.7);
        col = mix(col, lin(vec3(${LOOK.water[4].join(', ')})), ring * (1.0 - rph) * 0.9);
        // foam pixels lapping at the edge (hi-res: a soft lapping band)
        ${HIRES ? `{ float fw = max(fwidth(d), 1e-4), fm = smoothstep(0.95 - fw, 0.95 + fw, d + 0.02 * sin(uTime * 0.6 + atan(p.y - uC.z, p.x - uC.x) * 9.0));
          col = mix(col, lin(vec3(${LOOK.water[5].join(', ')})), fm * (0.6 + 0.4 * vn(p * 3.0 + uTime * 0.1))); }`
        : `if (d > 0.95 && hv > 0.45 + 0.35 * sin(uTime * 0.6 + d * 30.0)) col = lin(vec3(${LOOK.water[5].join(', ')}));`}
        col *= mix(0.62, 1.0, cloudShade(p)) * ${LOOK.waterGlow.toFixed(2)};
        gl_FragColor = vec4(col, 1.0);
      }`,
  }));
  water.rotation.x = -Math.PI / 2; water.position.set(W.x, 0.04, W.z); scene.add(water);
  cols.add({ x: W.x, z: W.z, r: W.r - 0.5, water: true });
  }
  const padM = lambert(LOOK.pads);
  for (let n = 0; n < 9; n++) {
    const a = R() * 6.28, r = POND.r * (0.35 + R() * 0.5);
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.35 + R() * 0.2, 0.35, 0.04, 7), padM);
    pad.position.set(POND.x + Math.cos(a) * r, 0.07, POND.z + Math.sin(a) * r); pad.receiveShadow = true; scene.add(pad);
    if (R() < 0.4) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.14), lambert(0xf2b8d0)); f.position.copy(pad.position).y += 0.08; scene.add(f); }
  }
  buildSetPieces(scene, cols, R, trees, rocks);
  return { trees, rocks };
}

// a stepped radial halo, shared by fires and lanterns so glows stay pixel art
let haloTex = null;
export function haloTexture() {
  if (haloTex) return haloTex;
  const N = 32, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const ctx = cv.getContext('2d'), img = ctx.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const r = Math.hypot(x + 0.5 - N / 2, y + 0.5 - N / 2) / (N / 2), v = Math.floor(Math.max(0, 1 - r) ** 1.6 * 5) / 5, o = (y * N + x) * 4;
    img.data[o] = img.data[o + 1] = img.data[o + 2] = 255; img.data[o + 3] = v * 200;
  }
  ctx.putImageData(img, 0, 0);
  haloTex = new THREE.CanvasTexture(cv); haloTex.magFilter = haloTex.minFilter = THREE.NearestFilter; haloTex.generateMipmaps = false;
  return haloTex;
}
export function halo(color, size, opacity = 0.8) {
  const h = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTexture(), color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false }));
  h.scale.set(size, size, 1); return h;
}
const glowM = (c, k = 1.6) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k) });

// Set pieces from the references: cliff caves (all looks), torii over the paths, lava cracks, crystals,
// glowing mushrooms and lantern posts, each switched on by the look.
function buildSetPieces(scene, cols, R, trees, rocks) {
  const box = (parent, w, h, d, mat, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m); return m; };
  const clear = (x, z, r) => !(reserved(x, z) || grassBlocked(x, z) || dist(x, z, POND) < POND.r + 1 || trees.some((t) => Math.hypot(t.x - x, t.z - z) < r) || rocks.some((k) => Math.hypot(k.x - x, k.z - z) < r));

  // caves in the north cliff: a dark arched mouth in a dressed-stone frame, a round wooden door ajar, a lantern
  {
    const stone = stoneMaterial(LOOK.ruin); stone.emissive = new THREE.Color(LOOK.ruin).multiplyScalar(0.25); stone.emissiveMap = stone.map;
    const dark = new THREE.MeshBasicMaterial({ color: 0x0a0808 }), wood = lambert(0x6a4428), iron = lambert(0x2a2622);
    for (const cx of [-34, 24, 62]) {
      const g = new THREE.Group(); g.position.set(cx, 0, CLIFF.z1 + 0.5); scene.add(g);
      box(g, 2.4, 2.1, 0.5, dark, 0, 1.05, 0);
      const arch = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 0.5, 10, 1, false, -Math.PI / 2, Math.PI), dark); arch.rotation.x = Math.PI / 2; arch.rotation.z = Math.PI / 2; arch.position.set(0, 2.1, 0); g.add(arch);
      for (let k = 0; k < 9; k++) { const a = Math.PI * (k / 8), r = 1.55; box(g, 0.62, 0.55, 0.62, stone, Math.cos(a) * r, 2.1 + Math.sin(a) * r * 0.95, 0.12).rotation.z = a - Math.PI / 2; }
      for (const sx of [-1, 1]) for (let y = 0; y < 4; y++) box(g, 0.66, 0.5, 0.66, stone, sx * 1.55, 0.25 + y * 0.52, 0.12);
      const door = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 0.14, 12), wood); door.rotation.x = Math.PI / 2; door.position.set(-0.3, 1.25, 0.28); door.rotation.y = 0.5; g.add(door);
      box(g, 0.12, 0.12, 0.05, iron, 0.2, 1.25, 0.4);
      const post = box(g, 0.14, 1.6, 0.14, wood, 2.4, 0.8, 0.6); void post;
      const lan = box(g, 0.3, 0.36, 0.3, glowM(0xffb050), 2.4, 1.75, 0.6); void lan;
      const h = halo(0xff9a40, 2.6, 0.7); h.position.set(2.4, 1.75, 0.6); g.add(h);
      for (let k = 0; k < 2; k++) box(g, 0.7, 0.6, 0.7, wood, -2.6 - k * 0.8, 0.3, 0.7 + k * 0.3).rotation.y = 0.3 * k;
      cols.add({ x: cx + 2.4, z: CLIFF.z1 + 1.1, r: 0.3 });
      cols.add({ x: cx - 2.9, z: CLIFF.z1 + 1.3, r: 0.8 });
    }
  }

  // torii over the paths
  if (LOOK.torii) {
    const red = lambert(0xc02a26), black = lambert(0x2a1612), moss = lambert(new THREE.Color().setRGB(...LOOK.moss[0].map((v) => v / 255), THREE.SRGBColorSpace));
    const spots = [];
    for (const pl of PATHS) for (let i = 0; i < pl.length - 1; i++) {
      const [ax, az] = pl[i], [bx, bz] = pl[i + 1], L = Math.hypot(bx - ax, bz - az);
      for (let t = 8; t < L - 4; t += 34) { const x = ax + (bx - ax) * t / L, z = az + (bz - az) * t / L; if (Math.abs(x) < HALF - 14 && Math.abs(z) < HALF - 14 && !inCliff(x, z) && Math.hypot(x - START.x, z - START.z) > 8 && !reserved(x, z)) spots.push([x, z, Math.atan2(bx - ax, bz - az)]); }
    }
    if (LOOK.landmark === 'torii') spots.push([-3.2, 56, Math.atan2(-4, -20)]);   // one in the opening view
    for (const [x, z, ang] of spots) {
      const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ang; scene.add(g);
      for (const sx of [-2.2, 2.2]) {
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 3.8, 8), red); p.position.set(sx, 1.9, 0); p.castShadow = true; g.add(p);
        box(g, 0.56, 0.4, 0.56, black, sx, 0.2, 0);
        const th = ang; cols.add({ x: x + sx * Math.cos(th), z: z - sx * Math.sin(th), r: 0.35 });
      }
      box(g, 5.0, 0.26, 0.3, red, 0, 3.0, 0);
      box(g, 0.3, 0.6, 0.2, black, 0, 3.4, 0.02);
      box(g, 6.0, 0.3, 0.5, red, 0, 3.8, 0);
      box(g, 6.4, 0.18, 0.62, black, 0, 4.02, 0);
      box(g, 5.6, 0.08, 0.5, moss, 0.2, 4.14, 0);
      for (const sx of [-1, 1]) box(g, 0.5, 0.22, 0.62, black, sx * 3.25, 4.12, 0).rotation.z = sx * 0.25;
    }
  }

  // glowing cracks across the ground (volcanic)
  if (LOOK.lavaCracks) {
    const N = 64, cv = document.createElement('canvas'); cv.width = cv.height = N; const ctx = cv.getContext('2d');
    const Rc = rng(5150); ctx.fillStyle = '#fff';
    for (let b = 0; b < 3; b++) { let x = N / 2, y = N / 2, a = Rc() * 6.28; for (let k = 0; k < 40; k++) { a += (Rc() - 0.5) * 1.1; x += Math.cos(a) * 1.4; y += Math.sin(a) * 1.4; const w = k < 25 ? 2 : 1; ctx.fillRect(Math.round(x), Math.round(y), w, w); } }
    const tex = new THREE.CanvasTexture(cv); tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false;
    const m = new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(LOOK.lavaCracks).multiplyScalar(1.8), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const geo = new THREE.PlaneGeometry(1, 1); geo.rotateX(-Math.PI / 2);
    const list = []; for (let n = 0; n < 600 && list.length < 180; n++) { const x = (R() * 2 - 1) * (HALF - 8), z = (R() * 2 - 1) * (HALF - 8); if (!grassBlocked(x, z) && pathDist(x, z) > 1.8 && !reserved(x, z)) list.push([x, z]); }
    const im = new THREE.InstancedMesh(geo, m, list.length), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
    list.forEach(([x, z], i) => { const s2 = 3 + R() * 4; e.set(0, R() * 6.28, 0); q.setFromEuler(e); im.setMatrixAt(i, m4.compose(v.set(x, 0.035, z), q, sc.set(s2, 1, s2))); });
    im.frustumCulled = false; scene.add(im);
  }

  // crystal clusters (volcanic, glow), mostly near rocks
  if (LOOK.crystals) {
    const pts = [];
    for (const k of rocks) if (R() < 0.3) { const a = R() * 6.28; pts.push([k.x + Math.cos(a) * (k.s + 0.4), k.z + Math.sin(a) * (k.s + 0.4)]); }
    const geo = new THREE.OctahedronGeometry(0.3, 0), im = new THREE.InstancedMesh(geo, glowM(LOOK.crystals, 1.3), pts.length * 4);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3(); let n = 0;
    for (const [x, z] of pts) for (let c = 0; c < 4; c++) { const h = 0.8 + R() * 1.4; e.set((R() - 0.5) * 0.6, R() * 3, (R() - 0.5) * 0.6); q.setFromEuler(e); im.setMatrixAt(n++, m4.compose(v.set(x + (R() - 0.5) * 0.6, h * 0.3, z + (R() - 0.5) * 0.6), q, sc.set(0.5 + R() * 0.3, h, 0.5 + R() * 0.3))); }
    im.count = n; im.castShadow = true; scene.add(im);
    for (const [x, z] of pts.filter((_, i) => i % 3 === 0)) { const h = halo(LOOK.crystals, 1.8, 0.3); h.position.set(x, 0.8, z); scene.add(h); }
  }

  // glowing mushrooms in clusters under the trees (glow forest, ember)
  if (LOOK.mushrooms) {
    const pts = [];
    for (const t of trees) if (R() < 0.18) { const a = R() * 6.28, r = 1.4 + R() * 1.4, x = t.x + Math.cos(a) * r, z = t.z + Math.sin(a) * r; if (pathDist(x, z) > 2) for (let k = 0; k < 3 + R() * 4; k++) pts.push([x + (R() - 0.5) * 1.2, z + (R() - 0.5) * 1.2, 0.6 + R() * 0.7]); }
    const stemG = new THREE.CylinderGeometry(0.05, 0.07, 1, 5); stemG.translate(0, 0.5, 0);
    const capG = new THREE.SphereGeometry(0.2, 7, 3, 0, Math.PI * 2, 0, Math.PI / 2);
    const stems = new THREE.InstancedMesh(stemG, lambert(0xe8dcc0), pts.length), caps = new THREE.InstancedMesh(capG, glowM(LOOK.mushrooms, 1.25), pts.length);
    const m4 = new THREE.Matrix4(), q0 = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3();
    pts.forEach(([x, z, s2], i) => { stems.setMatrixAt(i, m4.compose(v.set(x, 0, z), q0, sc.set(s2, s2 * 0.32, s2))); caps.setMatrixAt(i, m4.compose(v.set(x, s2 * 0.32, z), q0, sc.set(s2, s2 * 0.8, s2))); });
    stems.frustumCulled = caps.frustumCulled = false; scene.add(stems, caps);
  }

  // lantern posts along the paths (glow forest)
  if (LOOK.lanterns) {
    const wood = lambert(0x3a2a20), lamp = glowM(0xffb24a, 1.7);
    // a flat pool of lamplight on the ground
    const poolG = new THREE.PlaneGeometry(5, 5); poolG.rotateX(-Math.PI / 2);
    const poolM = new THREE.MeshBasicMaterial({ map: haloTexture(), color: new THREE.Color(0xff9030).multiplyScalar(0.55), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    for (const pl of PATHS) for (let i = 0; i < pl.length - 1; i++) {
      const [ax, az] = pl[i], [bx, bz] = pl[i + 1], L = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / L, nz = (bx - ax) / L;
      for (let t = 6, side = 1; t < L; t += 16, side = -side) {
        const x = ax + (bx - ax) * t / L + nx * 2.4 * side, z = az + (bz - az) * t / L + nz * 2.4 * side;
        if (!clear(x, z, 1.2) || inCliff(x, z)) continue;
        const g = new THREE.Group(); g.position.set(x, 0, z); scene.add(g);
        box(g, 0.16, 2.4, 0.16, wood, 0, 1.2, 0); box(g, 0.7, 0.1, 0.1, wood, -0.28 * side, 2.3, 0);
        box(g, 0.28, 0.34, 0.28, lamp, -0.55 * side, 2.0, 0);
        const h = halo(0xffa040, 2.2, 0.45); h.position.set(-0.55 * side, 2.0, 0); g.add(h);
        const pool = new THREE.Mesh(poolG, poolM); pool.position.set(-0.55 * side, 0.06, 0); g.add(pool);
        cols.add({ x, z, r: 0.25 });
      }
    }
  }
}

// Bushes you can cut. Returns their state list.
export function buildBushes(scene) {
  const R = rng(77), list = [];
  const bushBlobs = [[0, 0.5, 0, 0.6], [0.35, 0.45, 0.1, 0.42], [-0.32, 0.42, -0.08, 0.44], [0.05, 0.85, 0, 0.36]];
  const clumps = [0, 1, 2].map((k) => clumpGeometry(500 + k, bushBlobs, 0.04, 1.4));
  const geos = BUSHES.map((rp, h) => [0, 1, 2].map((k) => fringeGeometry(500 + k + h * 13, bushBlobs, rp, 40, 0.1, 0.04)));
  const mats = BUSHES.map((rp) => paintedMaterial(rp, { sway: true }));
  const mat = leafMaterial();
  // along paths
  for (const pl of PATHS) for (let i = 0; i < pl.length - 1; i++) {
    const [ax, az] = pl[i], [bx, bz] = pl[i + 1], len = Math.hypot(bx - ax, bz - az);
    for (let s = 3; s < len; s += 5 + R() * 6) {
      const t = s / len, nx = -(bz - az) / len, nz = (bx - ax) / len, side = R() < 0.5 ? -1 : 1, off = 2.4 + R() * 1.6;
      const x = ax + (bx - ax) * t + nx * off * side, z = az + (bz - az) * t + nz * off * side;
      if (reserved(x, z) || inCliff(x, z) || edgeDist(x, z) < 12 || Math.hypot(x - CAMP.x, z - CAMP.z) < 6 || dist(x, z, ARENA) < ARENA.r + 1 || Math.abs(z - START.z) < 3 && Math.abs(x) < 4) continue;
      if (R() < 0.55) list.push({ x, z });
    }
  }
  // clusters near forest edges
  for (let n = 0; n < 40; n++) {
    const a = R() * 6.28, rr = HALF - 15 - R() * 4;
    const x = Math.max(-rr, Math.min(rr, Math.cos(a) * 140)), z = Math.max(-rr, Math.min(rr, Math.sin(a) * 140));
    if (z < CLIFF.z1 + 3) continue;
    for (let k = 0; k < 3; k++) { const bx = x + (R() - 0.5) * 3, bz = z + (R() - 0.5) * 3; if (!reserved(bx, bz)) list.push({ x: bx, z: bz }); }
  }
  for (let k = 0; k < 6; k++) { const a = k / 6 * 6.28 + 0.4; list.push({ x: CIRCLE.x + Math.cos(a) * 9.5, z: CIRCLE.z + Math.sin(a) * 9.5 }); }
  for (const b of list) {
    const s = 0.85 + R() * 0.3;
    const hue = Math.min(BUSHES.length - 1, Math.floor((vnoise(b.x * 0.09 - 2, b.z * 0.09 + 6) * 0.7 + R() * 0.3) * BUSHES.length));
    const vk = Math.floor(R() * 3); R();   // (the second draw used to pick a mirror; kept so placement is unchanged)
    const g = new THREE.Group(), body = new THREE.Mesh(clumps[vk], mats[hue]); body.castShadow = body.receiveShadow = true;
    g.add(body, new THREE.Mesh(geos[hue][vk], mat));
    g.scale.set(s, s, s); g.position.set(b.x, 0, b.z); scene.add(g);
    b.mesh = g; b.r = 0.6; b.alive = true;
  }
  return list;
}
