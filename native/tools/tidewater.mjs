import {build} from 'esbuild';
import {readFileSync} from 'node:fs';
import {source} from './source.mjs';
import {exportMesh} from './mesh.mjs';

// Run the web model factories offline, without shipping a renderer.
export async function tidewater(put){
  const boat=String(source('tidewater/boat.js')),buoys=String(source('tidewater/buoys.js'));
  const models=await build({bundle:true,format:'esm',write:false,platform:'node',stdin:{
    contents:`
      import {Boat} from './boat.js';
      import {Buoys} from './buoys.js';
      import {Scene} from 'three/webgpu';
      const scene=new Scene(), boat=new Boat(scene);
      boat.boomPivot.rotation.y=.89;boat.jibSwing.rotation.y=.56;
      export const hull=boat.root, bell=new Buoys(scene,0).list[0].group;
    `, resolveDir:process.cwd()
  },plugins:[{name:'sloop',setup(api){
    api.onResolve({filter:/^\.\/(boat|buoys|env)\.js$/},a=>({namespace:'sea',path:a.path.slice(2)}));
    api.onLoad({filter:/.*/,namespace:'sea'},a=>({contents:String(source('tidewater/'+a.path)),resolveDir:process.cwd()}));
  }}]});
  const {hull,bell}=await import('data:text/javascript;base64,'+Buffer.from(models.outputFiles[0].contents).toString('base64'));
  put('Sloop.bytes',exportMesh(hull));put('Buoy.bytes',exportMesh(bell));

  // Isolate the web helm, nine-probe buoyancy, scatter and navigation from
  // the Three.js scene graph. Refuse to package a changed update boundary.
  function part(src,a,b){
    const start=src.indexOf(a),end=src.indexOf(b,start);
    if(start<0||end<=start)throw Error('Tidewater source changed near '+a);
    return src.slice(start,end);
  }
  const code=`
    ${part(boat,'const lerp','// ----------------')}
    ${part(boat,'const HULL_PROBES','export class Boat')}
    ${part(buoys,'const BUOY_COUNT','function buildBuoy')}
    class Sloop {
      constructor(){
        ${part(boat,'this.x = 0; this.z','this.fwd =')}
      }
      update(dt,input,ocean,first,storm){
        ${part(boat,'const wind = U.windDir','this.root.position.set').replace('this.fwd.set(c, s);','')}
      }
    }
    class Field {
      ${part(buoys,'scatter(cx','writeProbes(')}
      ${part(buoys,'nearest(x','update(dt')}
    }
    ${readFileSync('sail.js','utf8')}
  `;
  const result=await build({stdin:{contents:code},target:'es2017',format:'iife',write:false});
  put('Tidewater.txt',result.outputFiles[0].text);
}
