// Undermine: the five jobs. Every number here was tuned by playing the job through with __dbg.autoplay().
//
// Coordinates are metres. Street level is y = 0, the street runs along x, the shops on the south side (z < 0)
// and the banks on the north (z > 0). Depths are positive numbers below the street.
//   cellar   the rented room you start in: centre x,z, floor y, size, and where its stairs are
//   vault    floor y, centre x,z, inner size, wall material and thickness
//   strata   depth where clay starts and stops, where rock starts; gravel lenses; boulders [x,y,z,r]
//   wt       the water table (y). Anything dug below it seeps full unless pumped
//   mains    water mains along the street: z, y, radius
//   guards   routes of [x,z,pause seconds] at street level, speed, and how sharp their ears are
//   clock    minutes after midnight when you start and when the day shift arrives; real seconds per minute

export const LEVELS = [
  {
    name: 'The Pocket Savings', town: 'Corn Street', tutorial: true,
    brief: 'A sleepy little savings bank, a cellar three doors down, one old watchman who walks the pavement. Learn the trade here: dig, shore, listen, and get back before the milk float.',
    clock: { start: 60, dawn: 300, rate: 2.0 }, quota: 1200,
    cellar: { x: -12, z: -10.5, floor: -3.4, w: 6, h: 2.7, d: 4.6 },
    vault: { x: 7, z: 10.5, floor: -5.2, w: 5, h: 2.4, d: 3.6, wall: 'BRICK', thick: 0.6 },
    loot: { gold: 2, notes: 4 },
    strata: { clayTop: 3.6, clayBot: 8.5, rockTop: 11, gravel: [], boulders: [] },
    wt: -13,
    mains: [{ z: 1.6, y: -1.5, r: 0.28 }],
    guards: [{ route: [[-24, 6.0, 5], [24, 6.0, 7]], speed: 1.0, sens: 0.8 }],
    kit: { props: 10 }, strainMul: 0.6,        // the tutorial's loam is forgiving
  },
  {
    name: 'Merchants’ Savings', town: 'Tanner Row',
    brief: 'Deeper vault, concrete walls: the drill will have to sing. A night porter paces the lobby right over the strongroom, then goes off to the back office to brew up: drill while he is away. The water table sits above the vault floor. Bring a pump.',
    clock: { start: 60, dawn: 290, rate: 1.9 }, quota: 2600,
    cellar: { x: -22, z: -10.5, floor: -3.4, w: 6, h: 2.7, d: 4.6 },
    vault: { x: 16, z: 11, floor: -7.6, w: 5.5, h: 2.5, d: 4, wall: 'CONCRETE', thick: 0.7 },
    loot: { gold: 4, notes: 4 },
    strata: { clayTop: 3.0, clayBot: 6.2, rockTop: 7.4, gravel: [], boulders: [[-4, -5.2, 1, 1.6], [4, -6.2, 5, 1.4]] },
    wt: -6.8,
    mains: [{ z: -1.2, y: -2.0, r: 0.3 }],
    guards: [
      { route: [[-30, -6.0, 4], [30, -6.0, 4]], speed: 1.15, sens: 1.0 },
      { route: [[14, 9.5, 4], [32, 9.5, 9]], speed: 0.8, sens: 1.0 },
    ],
  },
  {
    name: 'The Harbour Trust', town: 'Quay Street',
    brief: 'Built on old river gravel: dig into it and it runs like sugar. Shore everything. The water table is high and a fat main runs right across your line.',
    clock: { start: 45, dawn: 290, rate: 1.9 }, quota: 3400,
    cellar: { x: -26, z: -11, floor: -3.4, w: 6, h: 2.7, d: 4.6 },
    vault: { x: 18, z: 10.5, floor: -6.4, w: 6, h: 2.5, d: 4, wall: 'CONCRETE', thick: 0.7 },
    loot: { gold: 5, notes: 5 },
    strata: { clayTop: 2.6, clayBot: 3.6, rockTop: 10, gravel: [{ top: 3.4, bot: 7.5, thresh: 0.36 }], boulders: [] },
    wt: -5.4,
    mains: [{ z: 0.4, y: -3.6, r: 0.34 }],
    guards: [
      { route: [[-34, 5.8, 3], [-4, 5.8, 2], [-4, -5.8, 2], [34, -5.8, 3]], speed: 1.2, sens: 1.0 },
      { route: [[16, 10, 4], [34, 10, 9]], speed: 0.9, sens: 1.1 },
    ],
  },
  {
    name: 'Crown & Anchor', town: 'Bridge Street',
    brief: 'The long one. Bedrock comes up close under Bridge Street: keep above it as long as you can, because the vault sits down in it and the Crown keeps a dog. Dogs hear everything. A muffled drill is money well spent.',
    clock: { start: 50, dawn: 300, rate: 1.8 }, quota: 4400,
    cellar: { x: -32, z: -11, floor: -3.4, w: 6, h: 2.7, d: 4.6 },
    vault: { x: 28, z: 11, floor: -6.8, w: 6, h: 2.5, d: 4, wall: 'CONCRETE', thick: 0.8 },
    loot: { gold: 7, notes: 6 },
    strata: { clayTop: 2.4, clayBot: 4.4, rockTop: 4.8, gravel: [], boulders: [] },
    wt: -9,
    mains: [{ z: 2.2, y: -2.0, r: 0.3 }],
    guards: [
      { route: [[-36, -5.9, 2], [36, -5.9, 2]], speed: 1.3, sens: 1.0 },
      { route: [[36, 5.9, 3], [-10, 5.9, 3]], speed: 1.0, sens: 1.6, dog: true },
      { route: [[30, 10, 4], [13, 10, 10]], speed: 0.9, sens: 1.0 },
    ],
  },
  {
    name: 'The Exchequer', town: 'Threadneedle Lane',
    brief: 'Everything at once: a deep vault behind thick concrete, gravel above the water table, rock below it, three watchmen and not much night. Spend your savings before you go.',
    clock: { start: 60, dawn: 290, rate: 1.8 }, quota: 6000,
    cellar: { x: -30, z: -11, floor: -3.4, w: 6, h: 2.7, d: 4.6 },
    vault: { x: 24, z: 11, floor: -9.2, w: 6.5, h: 2.6, d: 4.2, wall: 'CONCRETE', thick: 1.0 },
    loot: { gold: 9, notes: 8 },
    strata: { clayTop: 2.4, clayBot: 4.6, rockTop: 8.2, gravel: [{ top: 4.2, bot: 7.4, thresh: 0.4 }], boulders: [[0, -5.5, 4, 1.5]] },
    wt: -7.4,
    mains: [{ z: -2.0, y: -1.8, r: 0.3 }, { z: 3.0, y: -4.2, r: 0.3 }],
    guards: [
      { route: [[-36, -5.9, 2], [36, -5.9, 2]], speed: 1.25, sens: 1.1 },
      { route: [[36, 5.9, 3], [-20, 5.9, 3]], speed: 1.1, sens: 1.4, dog: true },
      { route: [[26, 10, 4], [11, 10, 8]], speed: 0.9, sens: 1.1 },
    ],
  },
];

export const LOOT_VALUE = { gold: 450, notes: 300 };

// the fence's back room: what money buys between jobs
export const SHOP = [
  { id: 'props', name: 'Timber props ×4', desc: 'Pit props and a cap beam. Each holds about two metres of ceiling either side.', price: 150, stack: 4 },
  { id: 'pump', name: 'Hand pump', desc: 'Drains a flooding tunnel while its intake is under water. Hums a little. You keep it.', price: 500, max: 3 },
  { id: 'quiet', name: 'Muffled drill', desc: 'Rubber mounts and a felt jacket. Drilling is half as loud.', price: 1400, max: 1 },
  { id: 'lamp', name: 'Carbide lamp', desc: 'A wider, whiter beam that reaches twice as far.', price: 700, max: 1 },
  { id: 'cart', name: 'Rail cart', desc: 'Push the loot instead of carrying it: room for eight bags and hardly slows you. Rattles.', price: 1800, max: 1 },
  { id: 'lung', name: 'Diver’s lung', desc: 'A bag of air on a hose. Twenty seconds under water instead of eight.', price: 600, max: 1 },
];
