// Original procedural textures for the Wind Waker study, not extracted game art.
import { MATERIALS, STYLES, hash, worley, fbm, util } from './core.js';
const { fract, sstep, cnt, mod } = util, TAU = Math.PI * 2;
STYLES.ww = { label: 'Wind Waker study (painted colour + toon light)', w: 64, h: 64, format: 'rgba32', lum: 0.54, contrast: 0.18, sat: 1.0, bevel: 0, grain: 0, speckle: 0, hueShift: 5, dither: 0, wrap: 'repeat', filter: 'linear', shade: 0.12 };

const grass = { A: [87, 0.67, 0.76], B: [104, 0.65, 0.55], make(c) {
  const nx = cnt(4, c.sx), ny = cnt(4, c.sy);
  return (u, v, o) => {
    const x = u * nx, y = v * ny, ix = Math.floor(x), iy = Math.floor(y), a = fract(x), b = fract(y), pick = hash(ix, iy, c.seed);
    const blade = pick > 0.6 && b > 0.35 && b < 0.7 && Math.abs(a - 0.5 - (b - 0.5) * 0.3) < (0.7 - b) * 0.21;
    o.h = 0.5; o.t = 0.5;
    o.m = blade ? 0.8 : sstep(0.60, 0.62, fbm(u, v, 2, 2, 1, c.seed + 7)) * 0.10;
  };
} };
const stone = { A: [42, 0.19, 0.77], B: [218, 0.24, 0.45], make(c) {
  const nx = cnt(2, c.sx), ny = cnt(3, c.sy);
  return (u, v, o) => {
    const y = v * ny, row = Math.floor(y), by = fract(y), x = u * nx + (row % 2) * 0.5, bx = fract(x);
    const d = Math.min(bx, 1 - bx, by, 1 - by), id = hash(mod(Math.floor(x), nx), row, c.seed);
    o.h = 0.5; o.t = 0.55 + (id - 0.5) * 0.25; o.m = (1 - sstep(0.025, 0.045, d)) * 0.7;
  };
} };
const wood = { A: [32, 0.57, 0.71], B: [25, 0.65, 0.39], make(c) {
  const nx = cnt(3, c.sx), ny = cnt(2, c.sy);
  return (u, v, o) => {
    const x = u * nx, edge = Math.min(fract(x), 1 - fract(x)), bend = 0.12 * Math.sin(v * ny * TAU + Math.floor(x));
    const line = Math.abs(Math.sin((x * 2 + bend) * TAU));
    o.h = 0.5; o.t = 0.6 + 0.04 * Math.sin(v * TAU); o.m = Math.max(1 - sstep(0.018, 0.035, edge), (1 - sstep(0.035, 0.09, line)) * 0.45);
  };
} };
const leaves = { A: [105, 0.66, 0.62], B: [147, 0.62, 0.38], make(c) {
  const W = {}, nx = cnt(3, c.sx), ny = cnt(3, c.sy);
  return (u, v, o) => { worley(u, v, nx, ny, c.seed, 0.8, W); o.h = 0.5; o.t = 0.55 + W.id * 0.17; o.m = (1 - sstep(0.025, 0.08, W.f2 - W.f1)) * 0.5; };
} };
// Sparse, drawn wave gestures leave the deep blue sea as the dominant shape.
const water = { A: [204, 0.90, 0.67], B: [178, 0.10, 0.96], contrast: 0, anim: { scroll: [0.018, 0.012], scroll2: [-0.012, 0.008] }, make(c) {
  const arcs=[[.25,.24,.23,.065],[.75,.68,.17,.055],[.08,.85,.10,.035]];
  return (u,v,o)=>{
    let foam=0;
    for(const [x,y,rx,ry] of arcs){const dx=(u-x)/rx;if(Math.abs(dx)<1){const line=y+ry*(1-dx*dx),width=.009*(1-dx*dx);foam=Math.max(foam,1-sstep(width,width+.008,Math.abs(v-line)));}}
    o.h=.5;o.t=.5;o.m=foam;
  };
} };
for (const [names, recipe] of [[['grass'], grass], [['blocks', 'brick', 'cobble', 'flagstone'], stone], [['planks', 'woodgrain', 'bark'], wood], [['leaves'], leaves], [['water'], water]]) {
  for (const name of names) MATERIALS[name].styles = { ...MATERIALS[name].styles, ww: { ...MATERIALS[name], ...recipe } };
}

// Quiet albedo: light bands belong to the renderer, not noisy painted relief.
const rock = { A: [221, 0.17, 0.64], B: [230, 0.29, 0.37], lum: 1, make(c) {
  const W={}, nx=cnt(2,c.sx), ny=cnt(3,c.sy);
  return (u,v,o)=>{worley(u,v,nx,ny,c.seed,0.85,W);o.h=.5;o.t=.5+(W.id-.5)*.12;o.m=(1-sstep(.012,.035,W.f2-W.f1))*.82;};
}};
const earth = { A: [35,.42,.62], B: [31,.48,.48], lum:1, make(c) {
  return (u,v,o)=>{o.h=.5;o.t=.5;const a=fbm(u,v,2,2,1,c.seed);o.m=sstep(.57,.61,a)*.2;};
}};
const sky = { A:[0,0,0], B:[0,0,1], lum:1, contrast:0, anim:{glow:1}, make(c) {
  return (u,v,o)=>{
    const x=fract(u*2),row=Math.floor(u*2),y=v-.56-(hash(row,0,c.seed)-.5)*.10;
    const d=Math.min(Math.hypot((x-.36)/.18,y/.045),Math.hypot((x-.51)/.16,(y+.018)/.065),Math.hypot((x-.64)/.15,y/.038));
    o.h=.5;o.t=.5;o.m=(1-sstep(.99,1.01,d))*sstep(.04,.033,y);o.k=0;
  };
}};
for (const [names, recipe] of [[['rock'],rock],[['dirt','mud'],earth],[['sand'],{...earth,A:[43,.30,.90],B:[37,.39,.76]}],[['skyline','clouds'],sky]]) {
  for(const name of names) if(MATERIALS[name]) MATERIALS[name].styles={...MATERIALS[name].styles,ww:{...MATERIALS[name],...recipe}};
}
// Remove per-material boosts inherited from the older recipes.
for(const name of ['grass','leaves','woodgrain','bark','planks','brick','blocks','cobble','flagstone']) Object.assign(MATERIALS[name].styles.ww,{lum:1,grain:0,speckle:0});
