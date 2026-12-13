// Libération, director's edition. Run from liberation/. Only --generate uses Gemini.
import fs from 'node:fs';
import {blank,load} from './atlas.mjs';
const dir='art/raw/edition/';
fs.mkdirSync(dir,{recursive:true});
const jobs=[];
const style='Original Libération arcade pixel art. Paris in 1944. Rich detailed hand placed pixel clusters, dark warm outlines, French comic charm, warm highlights, expressive readable silhouettes. No text, letters, borders or UI. ';
const add=(name,prompt,aspect='1:1',refs=[],size='1K')=>jobs.push({name,prompt:(name==='notes'?style.replace('No text, letters, borders or UI.',''):style)+prompt,aspect,refs:refs.map(r=>r.includes('/')?r:'assets/'+r+'.png'),size});
function grid(name,cols,rows,prompt,aspect,ref,size){
  add(name,'Exact sprite sheet grid '+cols+' columns x '+rows+' rows in reading order. '+prompt+' Center each individual sprite in its own cell with wide gaps and padding, complete silhouette without clipping. Flat pure magenta #FF00FF everywhere outside each sprite. No floor, shadows on ground, grid lines or labels.',aspect,ref,size);
}
const rides={
 moto:'midnight blue motorcycle with cream sidecar and leather saddle',
 blind:'rugged dark sage armoured rescue half-track with wide treads, brass lamps, white cross on the side',
 tram:'antique red and cream Paris electric streetcar with brass bell, overhead diamond pantograph and glowing windows',
 launch:'sleek mahogany motor launch with brass portholes and a blue pennant',
 wing:'compact yellow and midnight blue single engine propeller plane, tiny folding wings and big red nose'
};
for(const [name,desc] of Object.entries(rides))grid(name,2,2,'Four views of the identical '+desc+'. Orthographic side elevation, always facing RIGHT. No riders. Top left: pristine. Top right: driving fast, moving wheels or propeller and '+(name==='wing'?'wings open':'tilted suspension')+'. Bottom left: visibly dented with a broken panel. Bottom right: completely crumpled scrap wreck.','16:9',['traction_empty']);
grid('mill',2,2,'Same giant eccentric vintage Montmartre steam-powered street sweeper on caterpillar tracks facing LEFT with big rotating steel brushes in front, copper pipes, striped red and cream top canopy and an oversized red windmill rotor on top. Four sequential states: intact, revving, damaged with broken canopy, collapsed pile of metal.','3:2',['tank'],'2K');
grid('people',4,4,'Row 1 four frames of a frantic waiter running right balancing a bottle of wine and tray. Row 2 four frames of a Parisian customer rising, startled, running away right in a green coat. Row 3 four cels of a running orange tabby cat, sprinting to right then leaping. Row 4 individual objects: round cafe table with red tablecloth, stack of white saucers, white coffee cup, green wine bottle.','1:1',['city'],'2K');
grid('district',4,4,'Sixteen separate objects. Row 1: red Paris bistro terrace awning intact, same awning sagging, same awning collapsed, striped deckchair. Row 2: three different beautiful antique enamel advertisements for French coffee perfume and bicycles, then a scrap of handwritten parchment. Row 3: three animation frames of a French blue-white-red flag flying on a flagpole in breeze, then a vintage brass pulley. Row 4: wood clothesline spanning horizontally with laundry, slate roofing with broken chimney, tumble of bricks, brass mechanical clockwork gear.','1:1',['street'],'2K');
grid('finale',4,4,'Row 1: four poses of a ridiculous mustached steam train driver in blue peaked cap, confused, surprised, falling over, sitting dazed. Row 2: four hand painted machine components: brass flywheel, whistling steam valve, copper piston, a big cracked red warning lamp. Row 3: a cross braced horizontal bridge girder, a long dangling clothesline with white laundry, wooden handcart, collapsed lifebuoy. Row 4: folded paper plane, a softly glowing green glass lantern, a tiny tricolour cockade, vintage alarm clock.','1:1',['encore'],'2K');
const locations=['a tiny Montmartre cafe kitchen with croissants, red gingham, copper cookware and a cat','a hidden metro signal booth with a lit schematic, tiled walls and ancient switching equipment','the wood-paneled cabin of a Seine barge, portholes opening on sunset, ropes and life rings','an artists garret under zinc eaves with canvases, brushes and rooftop view','a locomotive repair shed with giant red wheels and tool benches','a subterranean stone crypt lined with candles, water, smugglers caches and arches','an Eiffel Tower radio post with lattice girders, glass radio tubes and Paris seen from above'];
for(const [i,scene] of locations.entries())add('room'+i,'Widescreen background for side scrolling arcade platformer, straight-on horizontal floor along bottom 15 percent, full bleed cutaway of '+scene+'. No characters, keep center open.','16:9',['cellar']);
add('plan','An exquisite illustrated Paris tourist map on aged tan parchment for an arcade game. Nearly top down view, streets drawn in fine terracotta lines, teal blue Seine curling through center from lower left to right. Landmark miniatures at edges. Eiffel Tower on left, Sacre Coeur top right, Notre Dame near right. Muted color palette. Absolutely no labels, words, letters, pins or panels. Full bleed.','16:9',['tour'],'2K');
add('summit','Panoramic game background. High up looking out through elegant dark riveted iron structure of Eiffel Tower at Paris below stretching to the horizon, luminous twilight sunset, clouds, distant river glittering. A perfectly horizontal iron balcony floor occupying the lowest 20 percent. Dramatic and beautiful. Full bleed without foreground characters.','16:9',['tour'],'2K');
for(const [i,story] of ['hat flips, spins and lands sitting, slides backwards on heels, drops to knees dizzy','spins around like a top, leaps up surprised, falls asleep on the floor, tumbles feet over head','jacket balloons like a parachute, trips into a roll, sees stars and wobbles, falls into a sitting salute'].entries())
 grid('tumble'+i,4,4,'Four separate slapstick comic animations of the same helmeted adult uniformed extra, facing LEFT. Each row is four consecutive distinct frames one per cell, through to the last pose. The four row actions respectively are: '+story+'. Exaggerated family friendly cartoon pratfalls. No injuries or gore.','1:1',['soldier'],'2K');
const meta=n=>JSON.parse(fs.readFileSync('assets/'+n+'.json')).frames;
const legs=meta('motion'),sheet=await load('assets/motion.png');
const slots=['smg','heavy','shotgun','rocket'];
for(const ch of ['lucien','josette']){
 const sets=[];
 for(const wp of slots){
   const name=ch+(wp==='smg'?'':'_'+wp);
   sets.push({img:(await load('assets/'+name+'.png')).cv,frames:meta(name)});
 }
 for(const act of ['heavy','shotgun','rocket','air','extra']){
   const air=act==='air',extra=act==='extra',cols=air?6:4,rows=air?6:extra?6:8;
   const name=ch+act,cv=blank(cols*360,rows*360),c=cv.ctx;
   c.fillStyle='#ff00ff';c.fillRect(0,0,cv.w,cv.h);c.scale(4,4);c.imageSmoothingEnabled=false;
   for(let i=0;i<cols*rows;i++){
     const set=sets[air?Math.floor(i/9):extra?0:slots.indexOf(act)];
     const b=set.frames[ch==='lucien'?'run2':'run6'];
     const l=legs[ch+((air||extra&&i>=16)?'air'+(air?i%9:i-16):'run'+i%16)];
     c.save();c.translate(90*(i%cols)+40,90*Math.floor(i/cols)+78);
     c.drawImage(sheet.cv,l.x,l.y,l.w,l.h,-l.ax-3,-l.ay,l.w,l.h);
     c.translate(-3,l.dy-26);
     c.rotate(air?.06*Math.cos(i%9/8*Math.PI):.06*Math.sin(i*Math.PI/4));
     c.translate(!air&&i>=16&&!extra?-3:Math.round(2*Math.cos(i*Math.PI/8)),0);
     c.drawImage(set.img,b.x,b.y,b.w,b.h-26,3-b.ax,26-b.ay,b.w,b.h-26);c.restore();
   }
   const guide=dir+name+'-guide.png';fs.writeFileSync(guide,cv.cv.toBuffer('image/png'));
   const prompt=extra?(ch==='lucien'?'Redesign this character as Marcel, a burly smiling Paris mechanic in dark teal overalls, bright orange flat cap, black moustache and thick gloves':'Redesign this character as Camille, a quick dark-haired Parisian courier with a high ponytail, green jacket, navy trousers and a yellow scarf'):'Polish the same hero from the reference with identical costume, face, and carried props for every individual cel.';
   grid(name,cols,rows,prompt+' Preserve EXACT spacing, layout, feet, poses, scale and facing RIGHT of every cell in this reference. '+(air?'Four jump sequences of nine poses with different props.':extra?'16 running then 8 jump poses.':'First 16 a run cycle. Last 16 running while firing with recoil. No muzzle flash.')+' Add follow through to hair, clothes, straps, loose gear and sleeves.',air?'1:1':extra?'2:3':'9:16',[guide],'2K');
 }
}

grid('notes',2,4,'Eight wide rectangular torn off-white telegram paper scraps with elegant LARGE readable black handwritten French cursive text. One line each. Exactly 8 scraps stacked in 4 rows of two. Row 1 left "Vive Paris !" right "Voie quatre". Row 2 left "Au pont !" right "Sur les toits". Row 3 left "Quai deux" right "Vers la Seine". Row 4 left "A la tour !" right "Merci !". Each paper scrap should be four times wider than tall. Natural fountain pen, a tiny tricolour underline.','1:1',[],'2K');
grid('crossing',2,3,'Row 1 two animation frames side by side of a strip of dark blue choppy river water with white foam at the top, seamless horizontal tile. Row 2 an iron elevator platform and a broken stone bridge section. Row 3 crumbling zinc rooftops cross-section, and a red and cream railway signal.','2:3',['street'],'2K');
for(const ch of ['lucien','josette']){
 const name=ch==='lucien'?'marcel':'camille',guide=dir+name+'-guide.png';
 const cv=blank(1800,1800),c=cv.ctx;
 c.fillStyle='#ff00ff';c.fillRect(0,0,1800,1800);c.scale(3,3);c.imageSmoothingEnabled=false;
 let index=0;
 const refs=[];
 for(const wp of slots){
   const n=ch+(wp==='smg'?'':'_'+wp),pic=await load('assets/'+n+'.png');
   const poses=['base','crouch0','crouch1','jumpdown','shoot0','shoot1','shoot2','up0','up1'];
   if(wp==='smg')poses.push('melee0','melee1','melee2','throw0','throw1','throw2','hurt0','hurt1','dead0','win0','win1','land');
   for(const k of poses){
     const f=meta(n)[k];
     // Reserve the final 12 poses for the supplemental 4x3 guide.
     if(index<36)c.drawImage(pic.cv,f.x,f.y,f.w,f.h,index%6*100+Math.floor((100-f.w)/2),Math.floor(index/6)*100+Math.floor((100-f.h)/2),f.w,f.h);
     refs.push([wp,k,f]);index++;
   }
 }
 fs.writeFileSync(guide,cv.cv.toBuffer('image/png'));
 fs.writeFileSync(dir+name+'.json',JSON.stringify(refs));
 grid(name,6,6,'Change the costume and identity of ALL actors in FIRST image to the exact character of SECOND reference. Preserve EACH pose and prop, positions and scale from first image precisely. Keep all 36 different poses.','1:1',[guide,dir+ch+'extra.png'],'2K');
}
if(process.argv.includes('--generate')){
 const {generate}=await import('./nb.mjs');
 // Complete character references before the action sheets that depend on them.
 const dependent=j=>j.name==='marcel'||j.name==='camille';
 const requested=jobs.filter(j=>process.argv.length===3||process.argv.includes(j.name));
 const missingRefs=new Set(requested.filter(j=>dependent(j)&&!fs.existsSync(dir+j.name+'.png')).map(j=>j.refs[1]));
 async function work(queue){
   while(queue.length){
     const j=queue.shift(),file=dir+j.name+'.png';if(fs.existsSync(file))continue;
     try{await generate(file,j.prompt,j.refs,j);console.log(j.name)}
     catch(e){console.error(j.name,e.message.split(' ')[0]);process.exitCode=1}
   }
 }
 const source=jobs.filter(j=>!dependent(j)&&(requested.includes(j)||missingRefs.has(dir+j.name+'.png')));
 const actions=requested.filter(dependent);
 for(const queue of [source,actions])await Promise.all(Array.from({length:4},()=>work(queue)));
}
