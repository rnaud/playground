// From liberation/, node tools/redraw.mjs [job ...]. Only --generate contacts Gemini.
import fs from 'node:fs';
import { createRequire } from 'node:module';
const {createCanvas,loadImage}=createRequire(import.meta.url)('../../native/tools/node_modules/@napi-rs/canvas');
const dir='art/raw/redraw';
fs.mkdirSync(dir,{recursive:true});
const img=await loadImage('art/guides/poses.png'), meta=JSON.parse(fs.readFileSync('art/guides/poses.json')).frames;
const street=await loadImage('art/guides/street.png'), scenery=JSON.parse(fs.readFileSync('art/guides/street.json')).frames;
const jobs=[];
function layout(name,keys,cols,w,h,prompt,ref,aspect='3:2',source=img,frames=meta){
  const rows=keys.length/cols;
  const cv=createCanvas(cols*w*4,rows*h*4),ctx=cv.getContext('2d');
  ctx.imageSmoothingEnabled=false;ctx.fillStyle='#ff00ff';ctx.fillRect(0,0,cv.width,cv.height);
  keys.forEach((k,i)=>{
    const {x,y,w:a,h:b}=frames[k];
    ctx.drawImage(source,x,y,a,b,4*(w*(i%cols)+(w-a)/2),4*(h*Math.floor(i/cols)+(h-b)/2),4*a,4*b);
  });
  const guide=dir+'/'+name+'-layout.png';fs.writeFileSync(guide,cv.toBuffer('image/png'));
  jobs.push({name,keys,cols,rows,aspect,refs:[guide,ref],prompt:
    'Create a production quality hand-pixeled sprite sheet for Libération, an original Paris 1944 arcade platform game. Image 1 is a rough blocking reference ONLY. Completely redraw each placeholder with much richer professional pixel artistry. Keep the EXACT layout, order, facing, size, pose and placement of every single cell of image 1. '+cols+' columns and '+rows+' rows, '+keys.length+' sprites in all. Do not reorder or rearrange. Image 2 is a STYLE and COLOR reference only. '+prompt+
    ' Crisp clusters of pixels, beautiful deliberate highlights, top left lighting, warm bounced light, dark ink outline, strong readability at tiny sizes. Flat solid vivid magenta #FF00FF background everywhere. Leave wide magenta gaps and margins. No shadows outside the objects, ground line, typography, numbers, captions, grid lines or borders.'});
}
const clothes={
  lucien:'deep blue-grey work trousers and chestnut leather ankle boots',
  josette:'warm dark brown trousers with chocolate brown leather ankle boots',
  soldier:'field grey-green uniform trousers tucked into dark black leather boots',
  civilian:'worn tan brown trousers and scuffed chestnut shoes'
};
for(const [name,look] of Object.entries(clothes)){
  const ref='assets/'+(name==='civilian'?'hostage':name)+'.png';
  const desc='Draw ONLY lower body animation cels, from the top of the trousers at the waist to the boots, side view facing RIGHT. Exactly two legs per cel. Absolutely no heads, torsos, hands or props. All cels show the SAME costume: '+look+'. Give them volume, fabric folds at the knees, shaded cuffs, shoe soles, toe caps, subtle creases. Keep the near leg lighter than the far leg. Same broad horizontal waist seam in each cel. Trace the stepping silhouettes very faithfully. ';
  const keys=Object.keys(meta).filter(k=>k.startsWith(name));
  layout(name,keys.slice(0,16),4,72,48,desc+'A complete 16-frame run cycle in reading order. Retain the precise boot positions in the guide.',ref);
  if(keys.length>16)layout(name+'-action',keys.slice(16),5,72,50,desc+'First eight are deeply crouched shuffling steps. Next nine are a jump with knees lifting and then extending. Last three are braking, planting, landing. Keep these distinct. All twenty cels.',ref,'16:9');
}
layout('objects',['wheel','bread','helmet','panel','plank','wheel'],3,72,48,
 'Six isolated vintage props, exactly these in this order. Top row: rubber tyre with visible steel hub seen perfectly face on, delicious golden crusty bread roll, empty olive metal helmet. Bottom row: dented slotted engine cover panel, rough splintered timber plank with nail heads, another wheel. Make each fill 70% of its cell and centered.','assets/destr.png','16:9');
for(const [name,ref,desc] of [
 ['metro','metro_bg','A single complete Paris Metro carriage ca. 1944. Straight-on orthographic lateral elevation, dark forest-green enamel, luxurious brass trim, cream stripes, steel rivets, golden light spilling from windows, passenger silhouettes, wheel sets and exposed undercarriage. All of the roof dead level and the wheels on one baseline.'],
 ['barge','bg_quai','A single entire old flat Seine river cargo barge, weathered dark hull with hanging tires, little ochre wheelhouse and short chimney. Straight side view, one thin line of glimmering sunset reflected at waterline.'],
 ['awning','bg_street','A single beautiful Parisian café canopy of red and buttercream striped canvas with a scalloped hem and two wrought iron supporting posts, one at each end. Strict side elevation, horizontal walkable top, no storefront, empty magenta below the cloth between the poles.'],
 ['walk','metro_bg','A single vintage riveted steel maintenance catwalk, brass lit edge, deep shadow, scuffed timber top, industrial latticework trusses and four elegant cross braced supports. Level horizontal top, elevation, no railing, magenta holes between supports.'],
 ['pier','bg_quai','A single walkable Seine dock section. Flat horizontal weathered oak walkway with trusses, thick wood pilings bound with rope and small metal braces. No railings or water. Magenta gaps between the pilings. Strict side elevation.']
]){
  let f=scenery[name];
  layout(name,[name],1,f.w+30,Math.round((f.w+30)*3/7),desc,'assets/'+ref+'.png','21:9',street,scenery);
}
jobs.push({name:'ribbons',keys:['blue','red'],cols:1,rows:2,aspect:'1:1',refs:[],prompt:'An isolated sprite sheet for an original Paris 1944 pixel art arcade platform game. Exactly TWO small narrow cloth ribbon tails waving in the wind. One blue above, one scarlet red below. Both extend to the LEFT from a narrow knot at the right. A short split V notch at the left. Rich color and deep shaded folds, dark brown outline, hand pixelled in 16-bit arcade style, very simple. Each ribbon must be four times wider than tall. Centered on two widely separated rows in solid pure magenta #FF00FF. No other objects. No text or shadows.'});
fs.writeFileSync(dir+'/layout.json',JSON.stringify(jobs));
const flags=process.argv.slice(2);
if(flags.includes('--generate')){
  const {generate}=await import('./nb.mjs');
  const names=flags.filter(x=>!x.startsWith('--'));
  const queue=jobs.filter(j=>!names.length||names.includes(j.name));
  async function worker(){
    while(queue.length){
      const job=queue.shift(),file=dir+'/'+job.name+'.png';
      if(fs.existsSync(file))continue;
      try{await generate(file,job.prompt,job.refs,{aspect:job.aspect,size:'1K'});console.log('Generated',job.name)}
      catch(e){console.log(job.name,'failed:',e.message.split(' ')[0]);process.exitCode=1}
    }
  }
  await Promise.all(Array.from({length:4},worker));
}
