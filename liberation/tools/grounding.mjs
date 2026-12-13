// Run from liberation/. --generate and --normals make paid Gemini requests.
import fs from 'node:fs';
import {blank,load,key,fit,save,bounds,region} from './atlas.mjs';
const dir='art/raw/grounding/';
const style='Original Libération, Paris 1944. Detailed hand-pixelled 1990s arcade platform game art, crisp pixel clusters, warm highlights and bold readable forms. No text or characters. ';
const grid=' Sheets must have solid uniform bright magenta #ff00ff background, clear padding all around EVERY individual sprite. Fully isolated, absolutely no clipping, outlines on all sides. No grid lines, floor or shadows on the ground. ';
const effects='Exactly 4 columns x 3 rows sheet. Twelve sequential animation cels left to right. Each individual sprite fits inside the middle 75 percent of a square cell. Comic stylised explosion, tiny white flash to growing brilliant yellow orange fireball, billowing ochre and crimson smoke lobes, dark charcoal puffs breaking apart into floating cinders. Last row fading, smaller smoke wisps. ';
const cycle='One identical adult character across all 16 cels. An exact 4 column by 4 row sprite sheet with one complete FULL BODY character per cell, running to the RIGHT in profile, head to boots, anatomically coherent, connected at hips. Precisely centered, same body proportions and size. One smooth complete 16-frame running loop in reading order. Frames 1-4 left foot reaches forward, contacts ground and pushes back. 5-8 left leg kicks back as right leg swings forward. Frames 9-16 repeat swapping legs. Include passing poses with feet close together. Keep face, upper body, hands and clothes very consistent.'+grid;
const jobs=[
  ['entrances','16:9','A 4 column by 2 row sprite grid with exactly EIGHT freestanding small European stairwell entrance buildings. Orthographic front elevation, slightly taller than wide. Each consists of a blank solid masonry wall under a low roof with a cornice and a pair of small yellow sconces at the far sides. We overlay a blue door in the game, so leave the center flat solid undecorated wall. Grounded on one flat stone step, horizontal base. Every structure fills its own cell neatly. Row one left to right: ornate pale limestone kiosk with slate roof, ivory tiled Metro station booth, wooden harbor office with teal metal roof, rooftop stairwell with zinc roof. Row two left to right: red brick railway office, stone medieval crypt entry, Belle Epoque stone pavilion with mansard crown, abandoned railway kiosk. NO text, NO people, NO doors or windows. '+grid,['decks','city']],
  ['seine','21:9','Widescreen side-scrolling game BACKGROUND ART, full bleed, low waterline view looking across the broad river Seine in Paris 1944. MUST show a vast expanse of rippling deep blue water in the ENTIRE LOWER HALF, from left edge to right edge and to the very bottom. Dramatic shimmering liquid reflections on the water, streaks of luminous gold. Middle distance a magnificent multi arch Paris limestone bridge above the water extending from the left side toward the center. Far bank across the river is a narrow tree lined stone embankment with Paris apartments, the distinctive two towers of Notre Dame near the right third and small moored barges. Golden peach sunset, violet clouds, French romantic colors. No foreground shore, no floor, no boats in foreground. Water right up to the bottom edge. No aerial views.',['bg_quai']],
  ['wharf','21:9','A seamless horizontal tile of an old Paris river wharf. The entire image is JUST the dock viewed from slightly above. Wide worn horizontal oak boardwalk planks from the top of the image to 2/3 height. Weathered perpendicular beams at intervals. Lower third is the cutaway side face of the pier, dark wood with iron bolts and metal rings. Straight horizontal lines, no perspective, no objects on top. Full bleed edge to edge game terrain texture.',['ground2']],

 ['march','1:1',cycle+' Match the attached olive uniform and helmet, long stride, determined expression. Carry the same prop close across chest. Mirror the reference to face RIGHT.',['enemy_run','soldier']],
 ['flee','1:1',cycle+' Same helmeted comic extra in olive uniform from reference, flustered panicky face and both empty hands held up on either side of the head throughout the run. No items.',['enemy_b','soldier']],
 ['civilian','1:1',cycle+' Match the white-bearded bald Parisian man in the blue and white striped shirt, brown trousers and brown shoes from reference. Both arms swinging briskly, no items.',['hostage']],
 ['salute','1:1','Exact four column x two row grid, 8 successive frames of an animation cycle. The SAME white-bearded old Parisian man in the blue and white striped shirt and brown trousers from the reference. Full body standing still facing RIGHT. Both feet planted side by side on floor at all times. Cheerful smile, waving a raised hand from side to side. Head turns subtly. Keep body height, hips, feet exactly the same in each cel.'+grid,['hostage']],

  ['supports','1:1','Exactly FOUR objects in a single horizontal row, four equal width cells side by side. Each is a tall narrow straight vertical pixel-art game prop drawn from the front. From left to right: (1) long vertical dark riveted steel lattice support column with X-bracing from the inside of Eiffel Tower elevator, full height. (2) one straight vertical thick elevator cable ending with a brass hook at the bottom. (3) ornate Paris iron street sign post with BLANK rectangular horizontal notice board at the top, centered on pole. (4) tall slender straight brass flagpole with simple finial and small cast iron base, no flag. Each object reaches from the top to the bottom, nearly full height, magenta gaps to either side.'+grid,['street']],

  ['burst','4:3',effects+'Sphere in midair, expands radially in ALL directions. Each frame is a complete ROUND cloud with a scalloped underside. Isolated fireball in empty space, enclosed curved outline even underneath. No stem, no base.'+grid,[]],
  ['plume','4:3',effects+'Rises vertically from a small oval cloud of golden dust at the foot, unfurling in the air. A fully visible bottom with rounded rolling puffs and curled edges. Leave plenty of pink space BELOW every plume.'+grid,['boom2']],
  ['station','21:9','A seamless horizontal tile for ONLY the walking surface of a Paris metro station platform, fills image edge to edge. A side scrolling game floor texture, viewed from slightly above. A continuous very narrow cream ochre warning stripe runs across the very top of the image. Underneath it, upper two thirds filled entirely with horizontal rows of slightly worn dark warm grey stone paving tiles. Bottom third a vertical cutaway of the platform front wall lined in riveted iron with occasional recesses. Exact straight horizontal lines, no perspective, no objects, no tracks, no wall above, no background.',['ground2']],
  ['shaft','16:9','Camera looking OUT from INSIDE the base of the Eiffel Tower at dusk. Match the reference architecture and colors exactly but LOWER and closer to the rooftops of Paris. Dark riveted vertical iron elevator guide rails on left and right edges, beautiful sunset between, Seine and nearby rooftops. No Eiffel Tower in the distance. Straight horizontal industrial riveted steel observation platform running from edge to edge along bottom 17 percent, viewed from slightly above. No characters.',['summit']],
  ['decks','1:1','Four separate long SIDE VIEW game platform sprites stacked vertically, exactly ONE column FOUR rows. All of them 5 to 7 times wider than tall. Flat, straight, unobstructed bright horizontal walking edge right across TOP of every individual object. No structures above that top edge. Row one: 1890s riveted steel lift platform, copper-bronze trim, heavy dark iron scissor braces UNDERNEATH, golden edge glints. Row two: long horizontal stone bridge segment with arched opening underneath. Row three: horizontal zinc rooftop ledge with short dark slate facade and two tiny dormer windows below. Row four: weathered wooden suspended hanging scaffold platform with steel brackets underneath.'+grid,['street','summit']],
];
if(process.argv.includes('--generate')){
  const {generate}=await import('./nb.mjs');
  await Promise.all(jobs.map(async ([name,aspect,desc,refs])=>{
    const path=dir+name+'.png';
    if(fs.existsSync(path))return;
    await generate(path,style+desc,refs.map(n=>'assets/'+n+'.png'),{aspect,size:'2K'});
    console.log(name);
  }));
}

// Keep relative sizes within an effect sequence, including the small flash and final embers.
async function sheet(name, layout, width, height){
  const atlas=blank(width,height),frames={};
  for(const [src,cols,rows,place] of layout){
    const pic=await load(dir+src+'.png');key(pic);
    for(let i=0;i<cols*rows;i++){
      const box=region({x:i%cols,y:Math.floor(i/cols),w:1,h:1},pic.w/cols,pic.h/rows);
      const s=bounds(pic,box,6);
      const [id,x,y,w,h,ay]=place(i,s);
      const f={x,y,w,h,ax:w>>1,ay:ay??h};
      if(x+w>=width||y+h>=height)throw Error(id+' overflow');
      fit(pic,s,atlas,f);frames[id]=f;
    }
  }
  save(atlas,'assets/'+name+'.png');
  fs.writeFileSync('assets/'+name+'.json',JSON.stringify({frames})+'\n');
}
await sheet('bursts',['burst','plume'].map((name,j)=>[name,4,3,(i,s)=>{
  const w=Math.round(s.w/6),h=Math.round(s.h/6);
  return [name+i,(i%6)*96+3,96*(2*j+Math.floor(i/6))+2,w,h,j?h:h>>1];
}]),576,384);
await sheet('decks',[
  ['entrances',4,2,i=>['entry'+i,2+76*(i%4),211+109*Math.floor(i/4),72,104]],
  ['decks',1,4,i=>[['lift',2,2,140,29,5],['bridge',2,40,152,59,6],
    ['rooftop',2,106,152,60,7],['hanger',2,174,138,29,5]][i]],
  ['supports',4,1,i=>[['iron',166,2,23,156],['cable',195,2,10,183],
    ['board',216,2,61,111],['post',289,2,11,116]][i]]
],308,430);
for(const [n,w,h] of [['shaft',480,270],['station',226,64],['seine',698,237],['wharf',256,58]]){
  const src=await load(dir+n+'.png'),dst=blank(w,h);
  fit(src,{x:0,y:0,w:src.w,h:src.h},dst,{x:0,y:0,w,h});save(dst,'assets/'+n+'.png');
}

await sheet('pedestrians',['march','flee','civilian','salute'].map((n,row)=>[
  n,4,row===3?2:4,(i,s)=>{
    const h=[56,59,54,54][row],w=Math.round(h*s.w/s.h);
    return [n+i,84*(i%8)+3,64*(row*2+Math.floor(i/8))+2,w,h];
  }
]),672,448);
const atlas={pedestrians:await load('assets/pedestrians.png')};
async function normals(name){
  const pic=atlas[name],file=dir+name+'-normal.png',ref=dir+name+'-source.png';
  const c=blank(pic.w*2,pic.h*2);
  c.ctx.fillStyle='black';c.ctx.fillRect(0,0,c.w,c.h);c.ctx.imageSmoothingEnabled=false;
  c.ctx.drawImage(pic.cv,0,0,c.w,c.h);fs.writeFileSync(ref,c.cv.toBuffer('image/png'));
  if(!fs.existsSync(file)){
    if(!process.argv.includes('--normals'))return;
    const {generate}=await import('./nb.mjs');
    await generate(file,'Convert the complete attached 2D game sprite sheet into a tangent space normal map. Preserve EXACTLY every sprite pose, silhouette, framing, all empty gaps and positions. OpenGL red points right, green up, blue toward viewer. Flat surfaces lavender RGB 128 128 255, right pink, left cyan, upward light green, downward purple. Rounded forms and volume, show fabric folds. No original colors, no shadows. Background solid black. Keep the entire image including empty margins.',[ref],{aspect:"3:2",size:'2K'});
  }
  const raw=await load(file),dst=blank(pic.w,pic.h);key(raw,true);
  fit(raw,{x:0,y:0,w:raw.w,h:raw.h},dst,{x:0,y:0,w:pic.w,h:pic.h},pic);
  let total=0,flat=0;
  for(let i=0;i<pic.pixels.data.length;i+=4)if(pic.pixels.data[i+3]){
    total++;
    if(!dst.pixels.data[i+3]){dst.pixels.data.set([128,128,255,255],i);flat++}
  }
  console.log(name,'normal coverage',Math.round(100-100*flat/total));
  save(dst,'assets/'+name+'_n.png');
}
await Promise.all(Object.keys(atlas).map(normals));
