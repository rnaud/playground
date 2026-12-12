// Use the same pure game modules as the web versions. The WebGPU solver and
// the browser renderers never enter the player.
import {build} from 'esbuild';
import {readFileSync} from 'node:fs';
import {source} from './source.mjs';
import {survey} from './firemap.mjs';
import {bakeValley} from './valley.mjs';

async function compile(game, entry, data={}) {
  const result=await build({stdin:{contents:entry,resolveDir:process.cwd()},bundle:true,write:false,
    target:'es2017',platform:'neutral',format:'iife',plugins:[{name:game,setup(api){
      api.onResolve({filter:/^\.\//},a=>({namespace:game,path:a.path.slice(2).split('?')[0]}));
      api.onLoad({filter:/.*/,namespace:game},a=>({contents:
        data[a.path]??source(game+'/'+a.path).toString()}));
    }}]});
  return result.outputFiles[0].text;
}

export async function games(put){
  const adapter=name=>readFileSync(name+'.js','utf8');
  put('Topple.txt',await compile('topple',adapter('domino')));
  put('Chimes.txt',await compile('chimes',adapter('bells')));
  const landscapes=await compile('firebreak',
    'import {generate} from "./world.js"; import {LEVELS} from "./levels.js"; globalThis.bake=()=>LEVELS.map(generate)');
  const fire={};
  Function('globalThis',landscapes)(fire);
  const surveys=fire.bake().map((world,i)=>survey(world,i,put));
  put('Firebreak.txt',await compile('firebreak',adapter('fire'),{
    'surveys.js':'export default '+JSON.stringify(surveys)
  }));
  const maps=await compile('floodgate',
    'import {LEVELS,build} from "./maps.js"; globalThis.valleys=LEVELS.slice(0,2).map(build)',
    {'sim.js':'export const N=384,FRIC=.15,GRAV=10;'});
  const world={};
  Function('globalThis',maps)(world);
  const levels=world.valleys.map((w,i)=>bakeValley(w,i,put));
  put('Floodgate.txt',await compile('floodgate',adapter('flood'),{
    'levels.js':'export default '+JSON.stringify(levels)
  }));
}
