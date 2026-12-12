import {readFileSync} from 'node:fs';
import {transform} from 'esbuild';
import {heist} from './heist.mjs';
import {LEVELS as nights,KINDS,TOOLS} from '../../bulwark/levels.js';
import {LEVELS as sites,buildLevel} from '../../condemned/levels.js';
import {burrow} from './burrow.mjs';
import {liberation} from './liberation.mjs';

// Record local triangles and one collision box per original structural piece.
function contracts(put){
  for(let i=0;i<sites.length;i++){
    const {L,s,site}=buildLevel(i);
    const blocks=[];
    for(const p of site.parts){
      if(!p.c||!p.h)continue;
      blocks.push({c:p.c,h:p.h,rot:p.rot||0,color:p.color||[.5,.5,.5],roof:p.type==='roof',protect:!!site.props[p.id]?.protect});
    }
    put('Site'+i+'.txt',JSON.stringify({name:L.name,budget:L.budget,minContain:L.minContain,zone:L.zone.rects,blocks,
      pieces:s.pieces.map(p=>({c:p.c,mat:p.mat,vol:p.vol}))}));
    const data=[];
    for(const p of s.pieces)data.push(p.pos.length,...p.pos);
    put('Rubble'+i+'.bytes',Buffer.from(new Float32Array(data).buffer));
  }
}
export async function arcade(put){
  await liberation(put);
  contracts(put);await heist(put);
  await burrow(put);
  const levels=nights.map(({name,seed,crossings,gate,gold,tools,waves,bounty})=>({name,seed,crossings,gate,gold,tools,waves,bounty}));
  const options={levels,kinds:KINDS,tools:TOOLS};
  const game='(()=>{const '+Object.keys(options).map(k=>k+'='+JSON.stringify(options[k])).join(',')+';\n'+
    ['field.js','siege.js'].map(n=>readFileSync(n,'utf8')).join('\n')+'\n})();';
  put('Bulwark.txt',(await transform(game,{target:'es2017'})).code);
}
