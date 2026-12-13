// Run from liberation. --generate makes paid Gemini requests. Without it only rebuild references.
import fs from 'node:fs';
import {createRequire} from 'node:module';
const {createCanvas,loadImage}=createRequire(import.meta.url)('../../native/tools/node_modules/@napi-rs/canvas');
const dir='art/raw/campaign/';
fs.mkdirSync(dir,{recursive:true});
const jobs=[];
const style='Create exquisite original 16-bit arcade pixel art for Libération, Paris 1944. Crisp dark sepia outlines, warm highlights, rich clusters of deliberate pixels, beautiful readable shapes, no text, UI, borders or typography. ';
const key=' Exactly one sprite centered in EACH cell, 15 percent margin all sides, NO lines between cells. Solid vivid magenta #FF00FF everywhere outside sprites, also in gaps. No shadows on ground, captions, or extra objects.';
const add=(name,prompt,refs=[],aspect='1:1',size='1K')=>jobs.push({name,prompt:style+prompt,refs,aspect,size});
for(const [n,desc] of Object.entries({
  roofs:'A panorama above the zinc rooftops of Paris at sunrise, amber mist, slate blue mansard roofs and brick chimney pots below, distant white dome of Sacre Coeur, billowing clouds and slanting pale gold sunbeams. A level grey zinc roof gutter along the very bottom.',
  yard:'A 1940s Paris railway switching yard. A magnificent black steam locomotive venting billowing white steam at left, red freight wagons, gantries with signal lamps, sunny dusty ochre afternoon with a huge glass train shed. Multiple parallel tracks running left to right at the very bottom.',
  vault:'Beneath Paris, a mysterious underground aqueduct, repeating mighty arched stone vaults, hanging iron chains, torchlit alcoves and cool turquoise canal water with golden reflections. Wet masonry footpath at the very bottom. Warm and cold chiaroscuro.',
  tour:'The Champ de Mars at blue hour, very dramatic vermilion and indigo sky with swirling lit clouds and warm lights of Paris across a reflecting pool. ONE spectacular golden Eiffel Tower EXACTLY at center of panorama visible from base to tip, framed by trees. Full tower almost as high as the whole picture. Clear space at its feet.',
  cellar:'The secret candlelit attic headquarters of the French Resistance. Exposed timber rafters, a Paris map pinned to the wall, vintage radio, shelves of leather books, dust in golden window light, tricolor bunting. Wooden floor along the bottom fifth.'
})){
  add(n,'Wide full bleed landscape BACKGROUND for side scrolling platform game. Strict side elevation, horizontal horizon. No foreground characters, no people. '+desc+' Use reference for style only.',['assets/bg_quai.png'],'21:9','2K');
}
const meta=n=>JSON.parse(fs.readFileSync('assets/'+n+'.json')).frames;
const legs=meta('motion'),sheet=await loadImage('assets/motion.png');
for(const ch of ['lucien','josette']){
  const img=await loadImage('assets/'+ch+'.png'),frames=meta(ch);
  for(const mode of ['run','fire','pivot']){
    const cv=createCanvas(1440,1440),c=cv.getContext('2d');c.imageSmoothingEnabled=false;
    c.fillStyle='#ff00ff';c.fillRect(0,0,1440,1440);c.scale(4,4);
    for(let i=0;i<16;i++){
      const s=mode==='pivot',j=i%8;
      const leg=s?['run2','brake','brake','land','land','plant','plant','run13','run1','brake','brake','brake','land','land','plant','plant'][i]:'run'+i;
      const f=legs[ch+leg],b=frames[ch==='lucien'?'run2':'run6'];
      c.save();c.translate(90*(i%4)+41,90*Math.floor(i/4)+78);
      c.drawImage(sheet,f.x,f.y,f.w,f.h,-f.ax-3,-f.ay,f.w,f.h);
      c.translate(-3,f.dy-26);
      c.rotate(s?[0,-.08,-.17,-.25,-.22,-.13,-.05,0][j]:.055*Math.sin(i*Math.PI/4));
      c.translate(mode==='fire'?-3:Math.round(2*Math.cos(i*Math.PI/8)),0);
      c.drawImage(img,b.x,b.y,b.w,b.h-26,3-b.ax,26-b.ay,b.w,b.h-26);c.restore();
    }
    const name=ch+mode,path=dir+name+'-ref.png';fs.writeFileSync(path,cv.toBuffer('image/png'));
    const action=mode==='pivot'?'Rows 1 and 2 are an eight-frame skid turn from a lean back, twist shoulders towards viewer, plant foot then step off to right. Rows 3 and 4 a hard braking slide, torso leaning back, then settling upright, always facing right.':mode==='fire'?'A full running cycle while firing forward, holding the prop up level at shoulder, shouldering the recoil. NO muzzle effects or flashes.':'A flowing run cycle carrying the prop forward, slightly lowered, vary the swing of elbows and shoulders throughout. Show weight and momentum.';
    add(name,'Polish the reference animation sprite sheet. Reproduce its EXACT 4 columns and 4 rows. All 16 sprites facing RIGHT in identical costume, face and proportions. Match the precise feet positions, heights, horizontal placement and spacing of every cel. '+action+' Animate hair, jacket and fabric folds for follow through. Keep the background clean.'+key,[path],'1:1','2K');
  }
}
add('gags','16 expressive full body animation sprites of the same comedic uniformed adult extra in the reference facing LEFT. Strict grid 4 columns, 4 rows. Row one: four frames arguing with a friend, arms gesturing angrily. Row two: four smoking a cigarette and exhaling, hand to mouth. Row three: four tripping, stumbling then catching balance. Row four: four surprised, surrendering and waving a tiny white handkerchief. Keep helmet on, faces exaggerated and readable.'+key,['assets/soldier.png']);
add('life','Strict 4 columns and 4 rows of 16 individual sprites, reading order. Row one: four animation cels of a blue grey Paris pigeon facing right, first standing, then launching, wings up, wings down. Row two: four frames of an elegant Paris stone window with green wood shutters, from closed through open with a lady leaning out waving from iron balcony. Row three: a small solid wooden stool, a broken chair, a tan suitcase, a vintage golden radio. Row four: a rolled parchment tied with blue ribbon, a leather satchel, a tiny vintage 1940s airplane in side silhouette facing right, a bright French blue white red tricolour flag on short pole.'+key,['assets/props.png']);
add('facade','Strict 2 by 2 sheet of the SAME entire standalone narrow two story Paris cafe storefront in four increasing stages of collapse. Side view front facade no perspective. First: intact, blue striped awning and huge bright glass window, chimney, red geraniums, cream stucco. Second: cracked windows and missing plaster. Third: shattered glass, broken awning, exposed wooden beams. Fourth: crumbled heap of rubble and bricks at bottom. ISOLATE each of the four objects, empty margins on all sides.'+key,['assets/bg_street.png']);
add('leviathan','A dramatic fanciful enormous brass and midnight blue art deco STEAM WALKER boss machine with segmented mechanical beetle legs, riveted iron armour, red glass eye, three smokestacks, spoked flywheel. Facing LEFT, side on. Strict two columns and two rows. Top left pristine walking, top right SAME machine with opposite leg forward. Bottom left SAME walker cracked, glowing orange steam core revealed. Bottom right wreck collapsed rubble. Keep each wider than tall, same scale and bottom alignment.'+key,['assets/tank.png'],'3:2','2K');
add('doors','Three columns and two rows with 6 sprites. Top row: a narrow arched Parisian blue wooden door with gold knocker, same door half open, same door opened with warm light within. Bottom row: three different ornate rectangular vintage faded illustrated Parisian collectible postcards, landscape format, one with blue river, one with red hot air balloon, one with golden Eiffel tower.'+key,['assets/bg_street.png'],'3:2');
add('surfaces','A single square texture sheet divided into four identical height full bleed HORIZONTAL bands stacked vertically. Each band a different ground tile, horizontal front side view floor for a 2D platformer, viewed slightly from above. Each band level and seamless left to right. From top to bottom: 1. weathered grey-blue zinc rooftop with ridge seams and warm brass gutter, 2. railway yard steel tracks and timber sleepers in grey gravel, 3. ancient damp teal stone paving with small golden puddles, 4. pale ornate golden sandstone plaza cobbles. No gaps. NO scenery or people.',['assets/ground2.png']);
add('postcards','A collection of exactly EIGHT beautiful rectangular landscape postcards with ivory borders. Strict 2 columns and 4 rows. Keep the eight rectangles identically sized, evenly spaced, centered on solid magenta. Illustrated scenes in reading order: Montmartre with Sacre Coeur, a green vintage metro train, Notre Dame above the river, blue rooftops with a red balloon, a steam locomotive, an underground canal, the Eiffel Tower at sunset, Paris fireworks. NO writing or stamps.'+key,['assets/tour.png'],'1:1');
add('engine','A strict 2 by 2 sprite sheet. The exact same vintage huge black and brass 1940s armoured STEAM TRAIN locomotive facing LEFT, orthographic side view, short and squat with a red cowcatcher and giant spoked red wheels. Top left pristine, top right venting steam, bottom left visible cracked damage, bottom right derailed and wrecked with collapsed boiler. Each car fills its own space with clean gutters, no track or scenery.'+key,['assets/draisine.png'],'16:9');
add('silk','Two isolated animation drawings side by side. White silk round parachute canopy from 1944 with thin hanging suspension ropes coming together at the bottom center, side elevation. Left inflated, right partially deflated. Just parachutes with NO people.'+key,[],'16:9');
for(const ch of ['lucien','josette']){
  add(ch+'idle','Exact 4 columns by 2 rows sheet of eight animation cels. Just the same '+(ch==='lucien'?'young adult man in blue beret and brown vest':'young adult woman in red beret and cream shirt')+' from the reference facing RIGHT, standing still in the idle stance with feet firmly planted and wearing exactly the same clothes as in reference. Full body. '+(ch==='lucien'?'Shifts weight, raises hand to adjust beret then lowers hand, returns to start stance.':'Glances over her shoulder, flicks hair back and grins then returns to original pose.')+' Keep carried prop pointed down. Consistent proportions and size across all eight.'+key,['assets/'+ch+'.png'],'16:9');
}
if(process.argv.includes('--generate')){
  const {generate}=await import('./nb.mjs');
  const queue=jobs.filter(j=>process.argv.length===3||process.argv.includes(j.name));
  async function work(){
    while(queue.length){
      const j=queue.shift(),file=dir+j.name+'.png';
      if(fs.existsSync(file))continue;
      try{await generate(file,j.prompt,j.refs,j);console.log(j.name,'done')}
      catch(e){console.log(j.name,e.message.split(' ')[0]);process.exitCode=1}
    }
  }
  await Promise.all(Array.from({length:4},work));
}
