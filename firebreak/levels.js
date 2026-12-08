// Firebreak: the valleys. Map coordinates are 0..1 (x east, y south). Wind is given as the bearing it
// blows FROM (270 = a westerly, pushing east) and a strength 0..1 (1 = a 60 km/h gale). Times are minutes
// after noon; the afternoon runs from 13:00 (60) to 19:00 (420).
export const DAY_START = 60, DAY_END = 420;

export const LEVELS = [
  {
    id: 'kettle', name: 'Kettle Creek', sub: 'A quiet valley, a light westerly, a grass fire. Learn the tools.',
    seed: 11, relief: 150, fall: 40, width: 0.16, forest: -0.05, density: 0.55, drought: 0.1, treeline: [8, 70],
    valleys: [[[-0.05, 0.46], [0.22, 0.5], [0.5, 0.46], [0.76, 0.52], [1.05, 0.5]]], roadSide: 1,
    town: { x: 0.8, y: 0.445, rows: 2, perRow: 5, gaps: 0.1, angle: 0.08 },
    airbase: [0.92, 0.86, 0.2],
    ignitions: [{ x: 0.16, y: 0.49, t: 62, r: 3 }],
    wind: [{ t: 60, from: 262, spd: 0.28 }, { t: 200, from: 262, spd: 0.32 }, { t: 240, from: 280, spd: 0.4 }, { t: 420, from: 280, spd: 0.2 }],
    drops: 8, loseFrac: 0.4, dry: 0.82, spot: 0.4,
    cam: { x: 0.5, y: 0.5, az: -1.57, el: 0.95, dist: 2100 },
    tutorial: true,
  },
  {
    id: 'ash', name: 'Ash Hollow', sub: 'Pine on the slopes. The wind swings round mid-afternoon and puts the fire on the town. Start your lines at the water, and watch for embers over them.',
    seed: 23, relief: 210, fall: 55, width: 0.15, forest: 0.08, density: 0.7, drought: 0.25, treeline: [0, 45],
    valleys: [[[0.1, -0.05], [0.2, 0.3], [0.45, 0.55], [0.7, 0.66], [1.05, 0.7]]], roadSide: -1,
    town: { x: 0.78, y: 0.755, rows: 3, perRow: 5, gaps: 0.12, angle: 0.25 },
    airbase: [0.12, 0.9, 0.5],
    ignitions: [{ x: 0.36, y: 0.66, t: 64, r: 3 }],
    wind: [{ t: 60, from: 225, spd: 0.36 }, { t: 160, from: 235, spd: 0.42 }, { t: 205, from: 265, spd: 0.55 }, { t: 330, from: 275, spd: 0.5 }, { t: 420, from: 280, spd: 0.25 }],
    drops: 6, loseFrac: 0.4, dry: 0.86, spot: 0.25,
    cam: { x: 0.5, y: 0.5, az: -1.2, el: 0.9, dist: 2200 },
  },
  {
    id: 'forks', name: 'Two Forks', sub: 'The town sits where two creeks meet. A second strike is forecast up the other fork.',
    seed: 37, relief: 230, fall: 60, width: 0.12, forest: 0.12, density: 0.75, drought: 0.3, treeline: [0, 40],
    valleys: [[[0.15, -0.05], [0.3, 0.25], [0.48, 0.55], [0.55, 0.8], [0.6, 1.05]], [[0.95, 0.0], [0.8, 0.25], [0.6, 0.45], [0.5, 0.6]]], roadSide: 1,
    town: { x: 0.53, y: 0.7, rows: 3, perRow: 4, gaps: 0.08, angle: 1.45 },
    airbase: [0.12, 0.9, 0.0],
    ignitions: [{ x: 0.27, y: 0.18, t: 64, r: 3, pre: 10 }, { x: 0.8, y: 0.2, t: 150, r: 3, pre: 10 }],
    wind: [{ t: 60, from: 345, spd: 0.42 }, { t: 180, from: 350, spd: 0.5 }, { t: 230, from: 30, spd: 0.58 }, { t: 360, from: 20, spd: 0.4 }, { t: 420, from: 10, spd: 0.25 }],
    drops: 6, loseFrac: 0.15, dry: 0.92, spot: 0.6, bomberAt: 80,
    cam: { x: 0.52, y: 0.42, az: -1.57, el: 0.95, dist: 2300 },
  },
  {
    id: 'ridge', name: 'Ridge Road', sub: 'Fire runs uphill, the town is at the top, and the bomber is busy elsewhere. Catch it in the grass before it reaches the timber.',
    seed: 52, relief: 260, fall: 30, width: 0.2, forest: 0.18, density: 0.8, drought: 0.4, treeline: [-10, 30],
    valleys: [[[-0.05, 0.75], [0.3, 0.78], [0.6, 0.74], [1.05, 0.78]]], roadSide: -1,
    town: { x: 0.56, y: 0.38, rows: 3, perRow: 5, gaps: 0.1, angle: 0.0 },
    airbase: [0.9, 0.12, 0.0],
    ignitions: [{ x: 0.42, y: 0.76, t: 63, r: 3, pre: 6 }],
    wind: [{ t: 60, from: 170, spd: 0.4 }, { t: 170, from: 180, spd: 0.55 }, { t: 220, from: 200, spd: 0.68 }, { t: 320, from: 190, spd: 0.62 }, { t: 420, from: 190, spd: 0.3 }],
    drops: 5, loseFrac: 0.3, dry: 0.95, spot: 0.7, bomberAt: 105,
    cam: { x: 0.5, y: 0.55, az: -1.57, el: 0.85, dist: 2200 },
  },
  {
    id: 'blackpine', name: 'Black Pine Gap', sub: 'A drought year, thick pine and a gale down the valley. You cannot stop this one in the hills: hold it at the edge of town.',
    seed: 71, relief: 240, fall: 70, width: 0.14, forest: 0.22, density: 0.9, drought: 0.6, treeline: [-20, 20],
    valleys: [[[1.05, 0.2], [0.7, 0.3], [0.45, 0.5], [0.3, 0.72], [-0.05, 0.85]]], roadSide: 1,
    town: { x: 0.22, y: 0.77, rows: 3, perRow: 5, gaps: 0.06, angle: -0.45 },
    airbase: [0.85, 0.9, 1.2],
    ignitions: [{ x: 0.78, y: 0.27, t: 62, r: 3, pre: 8 }, { x: 0.5, y: 0.66, t: 150, r: 2 }],
    wind: [{ t: 60, from: 60, spd: 0.36 }, { t: 150, from: 70, spd: 0.48 }, { t: 190, from: 20, spd: 0.58 }, { t: 270, from: 90, spd: 0.58 }, { t: 330, from: 60, spd: 0.45 }, { t: 420, from: 60, spd: 0.25 }],
    drops: 6, loseFrac: 0.3, dry: 0.9, spot: 0.7, bomberAt: 90,
    cam: { x: 0.5, y: 0.5, az: -1.57, el: 0.9, dist: 2300 },
  },
];

// the tutorial: each step waits for something the player does (or for time to pass)
export const COACH = [
  { id: 'brief', text: 'A grass fire in the west of the valley, and Kettle Creek town to the east. Look over the forecast, then press <kbd>Space</kbd> to start the clock.', until: 'play' },
  { id: 'dozer', text: 'Select the <b>bulldozer</b> (<kbd>2</kbd>) and <b>drag a line</b> across the valley floor between the fire and the town. Red parts of the line are too steep for it.', until: 'order:dozer' },
  { id: 'speed', text: 'The dozer drives there and scrapes a wide strip of bare earth. Fire cannot cross bare ground, but embers can. Use <kbd>.</kbd> and <kbd>,</kbd> to speed time up and down.', until: 'time:12' },
  { id: 'crew', text: 'The fire will try to go round the ends of your line, up the slopes. Select the <b>crew</b> (<kbd>1</kbd>) and drag a cut line up a slope from one end of the dozer line. Crews climb anything.', until: 'order:crew' },
  { id: 'map', text: 'Smoke hides things. Press <kbd>F</kbd> for the fire map: red is burning, black is burnt, yellow is your breaks.', until: 'map' },
  { id: 'bomber', text: 'Select the <b>water bomber</b> (<kbd>3</kbd>) and click on the head of the fire. It drops across the wind. Drag instead to choose the line. Water buys time; it does not last.', until: 'order:bomber' },
  { id: 'burn', text: 'Last trick: with the crew selected, hold <kbd>Shift</kbd> as you drag to <b>back-burn</b>. They light a line that burns back into the fire and eats its fuel. Only light from a break, with the wind behind you.', until: 'time:40' },
  { id: 'hold', text: 'Hold the fire away from the town until 19:00, when the evening damp lays it down. The fewer hectares it takes, the better the score.', until: 'time:40' },
];
