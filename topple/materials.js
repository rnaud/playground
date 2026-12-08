// Topple: the materials every part of the piece agrees on. One unit of length is ten centimetres, so
// gravity is 98.1 and a domino is 0.48 tall: things fall at the speed real toys fall.

export const GRAVITY = 98.1;
export const STRIDE = 16;          // floats per body in a descriptor block
export const MAX_BODIES = 131072;
export const TABLE = 60;           // half size of the table top

// descriptor layout: shape, hx, hy, hz, px, py, pz, qx, qy, qz, qw, material, flags, item, mass scale, spare
export const SHAPE = { BOX: 0, BALL: 1, CYL: 2, SHARD: 3 };
export const FLAG = { FIXED: 1, HELD: 2, DOMINO: 4, NOSLEEP: 8, GHOST: 16 };

export const MAT = { IVORY: 0, WOOD: 1, BRICK: 2, GLASS: 3, STEEL: 4, PLASTER: 5, CERAMIC: 6, STONE: 7, CARD: 8 };

// density (relative to water), friction, restitution, speed change that breaks it (units/s), how far a break spreads
export const MATERIALS = [
  { name: 'ivory',   density: 1.9, friction: 0.30, restitution: 0.06 },
  { name: 'wood',    density: 0.65, friction: 0.55, restitution: 0.08 },
  { name: 'brick',   density: 1.8, friction: 0.75, restitution: 0.02 },
  { name: 'glass',   density: 2.5, friction: 0.30, restitution: 0.12, breakSpeed: 3.2, spread: 1.5 },
  { name: 'steel',   density: 7.8, friction: 0.40, restitution: 0.15 },
  { name: 'plaster', density: 1.0, friction: 0.80, restitution: 0.00, breakSpeed: 6.0, spread: 0.9 },
  { name: 'ceramic', density: 2.1, friction: 0.50, restitution: 0.08, breakSpeed: 4.2, spread: 1.4 },
  { name: 'stone',   density: 2.6, friction: 0.75, restitution: 0.02, breakSpeed: 9.0, spread: 0.8 },
  { name: 'card',    density: 0.9, friction: 1.10, restitution: 0.00 },
];
