// game/rooms/E/showcase.js — E_showcase: recreates references/locked/district-E-drowned.png at view cam cx=240.
// Algae-furred columns L/R, a chain from the surface to a sunken gear (left), a great gear (right) on a
// weed-covered rubble hill, unlit lamp posts, bioluminescent clusters and bubbles, caustic net on the floor,
// shafts + god rays from the rippling surface above.
import { E_LIGHTS } from '../../districts/E.js';
const C = 240, X = (sx) => sx + C;
const row = (c) => c.repeat(60);
export default {
  id: 'E_showcase', district: 'E',
  view: { cx: C, cy: 0 },
  tiles: [
    ...Array(13).fill(row('.')),
    row('#'), row('#'), row('#'), row('#'),
  ],
  height: 272,
  spawns: { default: [X(220), 208] },
  wind: [3, -1],
  backdrop: { shafts: [175, 215, 250, 290, 330], gears: [[268, 128, 24]], glowX: 250 },
  props: [
    // rubble hill + big gear (right), small gear (left)
    { type: 'E_rubble', x: X(330), y: 210, w: 170, h: 70, seed: 31, count: 40, rmin: 6, rmax: 14, z: -30 },
    { type: 'E_gear', x: X(340), y: 136, r: 50, seed: 7, z: -26 },
    { type: 'E_gear', x: X(122), y: 166, r: 32, seed: 11, z: -27, broken: 0.12 },
    { type: 'E_rubble', x: X(150), y: 210, w: 110, h: 40, seed: 33, count: 22, rmin: 5, rmax: 11, z: -25 },
    // columns
    { type: 'E_column', x: X(22), y: 210, w: 44, h: 250, capY: 97, seed: 21, z: -20, rimSide: 'right' },
    { type: 'E_column', x: X(78), y: 210, w: 46, h: 250, capY: 77, seed: 23, z: -22, rimSide: 'right' },
    { type: 'E_column', x: X(412), y: 210, w: 48, h: 250, capY: 72, seed: 25, z: -22, rimSide: 'left' },
    { type: 'E_column', x: X(466), y: 210, w: 44, h: 250, capY: 112, seed: 27, z: -20, rimSide: 'left' },
    // chains + kelp
    { type: 'E_chain', x: X(140), y: -6, x2: X(124), y2: 140, len: 156 },
    { type: 'E_chain', x: X(358), y: -6, len: 64 },
    { type: 'E_kelp', x: X(385), y: 210, h: 96, w: 30, strands: 5, seed: 3 },
    { type: 'E_kelp', x: X(368), y: 210, h: 60, w: 24, seed: 4 },
    { type: 'E_kelp', x: X(44), y: 210, h: 70, w: 26, seed: 5 },
    { type: 'E_kelp', x: X(300), y: 210, h: 40, w: 20, seed: 6 },
    // lamps (unlit, story: the deep is cold)
    { type: 'E_lamp', x: X(64), y: 210, h: 50 },
    { type: 'E_lamp', x: X(428), y: 210, h: 50 },
    // bioluminescence + bubbles
    { type: 'E_bio_lamp', x: X(186), y: 210, seed: 8 },
    { type: 'E_bio_lamp', x: X(326), y: 210, seed: 9, h: 16, intensity: 0.5 },
    { type: 'E_bubbles', x: X(196), y: 204, rate: 2 },
    { type: 'E_bubbles', x: X(352), y: 200, rate: 1.5 },
    // caustic net on the floor
    { type: 'E_caustics', x: X(-10), y: 205, w: 260, h: 14, alpha: 0.22, fade: 'down', seed: 6 },
    { type: 'E_caustics', x: X(250), y: 205, w: 260, h: 14, alpha: 0.22, fade: 'down', seed: 7 },
    // off-view dressing
    { type: 'E_pipe', x: 120, y: 210, len: 140, thick: 9 },
    { type: 'E_pipe', x: 60, y: 120, len: 120, thick: 7, vertical: false },
    { type: 'E_gear', x: 820, y: 170, r: 36, seed: 13, z: -20 },
    { type: 'E_bio_lamp', x: 860, y: 210, seed: 10 },
  ],
  lights: [
    ...E_LIGHTS,
    { x: X(250), y: 40, color: '#7fe8d0', radius: 240, intensity: 0.5, z: 60, halo: 0.2, k: 8 },
    // stand-in for Wren's hip lantern (the keyframe has her at centre): warm pool on the cobbles
    { x: X(222), y: 196, color: '#ffb060', radius: 110, intensity: 1.1, z: 14, halo: 0.6, k: 10, flicker: 0.1, flickerHz: 6 },
  ],
  emitters: [
    { preset: 'mote', x: X(240), y: 120, w: 480, h: 220, rate: 6, over: { color: ['#9ffff0', '#5fd8c4', '#3fa89a'], vy: [-6, -1], emissive: 1.4 } },
  ],
};
