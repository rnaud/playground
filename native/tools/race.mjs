import {source} from './source.mjs';
import {readFileSync} from 'node:fs';
const game=source('tandem-rally/game.js').toString();
function part(a,b){
  const i=game.indexOf(a),j=game.indexOf(b,i);
  if(i<0||j<i)throw Error('Race source changed at '+a);
  return game.slice(i,j);
}
export const teams=part('const TEAMS','const LAPS');
export const pads=part('  addPad(Math.round','\n}');
export function race(){
  // Run the original racers, item selection, projectile collisions, AI and
  // simulation loop. The mesh factories are executed offline by build.mjs.
  return [
    part("import * as THREE","import { makeKart"),teams,part('const clamp =','\n'),
    'const pads=[],addPad=(i,lat,w,jump=false)=>pads.push({i,lat,w,jump});',
    'const T=buildTrack(),LAPS=3,scene={add(){},remove(){}};',pads,
    part('const boxes =','// ---------- input')
      .replace(/    const puddle = [\s\S]*?    shots.push/, '    shots.push'),
    part('function aiDrive','const sound ='),
    part('function finishOrder','function showResults'),
    part('function rescue','// ---------- camera'),
    'function step(inp){',
    part("    if (state === 'countdown') {\n      const prev", '    simStep(steps'),
    'simStep(inp);}',
    readFileSync('rally.js','utf8')
  ].join('\n');
}
