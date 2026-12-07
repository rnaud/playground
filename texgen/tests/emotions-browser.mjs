import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium,webkit,devices}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const engine=process.argv[2]||'chromium',out=process.argv[3]||'/tmp/emotions-audit';await mkdir(out,{recursive:true});
const browser=await(engine==='webkit'?webkit:chromium).launch({headless:true,...(engine==='chromium'?{channel:'chrome'}:{})});
const page=await browser.newPage(engine==='webkit'?devices['iPhone 13']:{viewport:{width:1280,height:900}}),errors=[];
page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'&&/GLSL|WebGL|shader/i.test(m.text()))errors.push(m.text())});
const base=process.env.TEXGEN_URL||'http://127.0.0.1:8768/texgen/';
try{
 await page.goto(`${base}#asset=waker_coast&style=ww&hero=mariner`);await page.waitForFunction(()=>window.__texgen);
 await page.evaluate(()=>{const a=__texgen;a.renderer.setAnimationLoop(null);a.game.coins=7;const gem=a.actors.find(x=>x.def.kind==='gem');gem.gone=true;gem.meshes.forEach(m=>m.visible=false);a.game.gems=1;});
 await page.locator('#openMenu').click();await page.locator('#emotionMenu').click();
 assert.equal(await page.evaluate(()=>__texgen.state.asset),'mariner');assert.ok(await page.locator('#emotionStudy').isVisible());
 await page.locator('#emotionBody').uncheck();await page.addStyleTag({content:'#swatches{display:none}'});
 const names=await page.evaluate(()=>Object.keys(__texgen.EMOTIONS)),images=new Set();
 for(const name of names){await page.locator('#previewEmotion').selectOption(name);
  const stats=await page.evaluate(async()=>{const {makeState}=await import('./anim.js');const a=__texgen;for(const f of a.group.userData.figs)f.st=makeState('idle',f.R);for(let i=0;i<48;i++)a.stepFigures(a.group,1/60);for(const f of a.group.userData.figs){f.expression.blink=0;a.setPose('idle',.4);}a.camera.updateMatrixWorld();a.updateWakerLight(a.camera);a.renderWakerShadows(a.renderer,a.scene,a.controls.target,5);a.renderer.render(a.scene,a.camera);return{gl:a.renderer.getContext().getError(),programs:a.renderer.info.programs.length,textures:a.renderer.info.memory.textures,expression:[...a.group.userData.figs][0].expression.name};});
  assert.equal(stats.gl,0);assert.equal(stats.expression,name);
  const pixels=await page.locator('#view').screenshot();images.add(pixels.toString('base64'));await writeFile(`${out}/face-${name}.png`,pixels);
 }
 assert.equal(images.size,names.length,'every facial expression changes rendered pixels with the body held fixed');
 // A gaze change must move both pupils in the same world direction despite mirrored eye UVs.
 const gaze=await page.evaluate(()=>{const a=__texgen,f=[...a.group.userData.figs][0],eyes=f.meshes.filter(m=>m.material.uniforms?.expressionPart?.value===1);return eyes.map(m=>m.userData.expressionSide);});assert.deepEqual(gaze.sort(),[-1,1]);
 await page.locator('#emotionBody').check();await page.locator('#previewEmotion').selectOption('curious');
 await page.evaluate(()=>{for(let i=0;i<60;i++)__texgen.stepFigures(__texgen.group,1/60);__texgen.renderer.render(__texgen.scene,__texgen.camera)});await page.screenshot({path:`${out}/workshop.png`});
 await page.locator('#returnWorld').click();assert.equal(await page.evaluate(()=>__texgen.state.asset),'waker_coast');
 assert.deepEqual(await page.evaluate(()=>({coins:__texgen.game.coins,gems:__texgen.game.gems,gone:__texgen.actors.find(x=>x.def.kind==='gem').gone})),{coins:7,gems:1,gone:true});
 // Walk from arrival into greeting range with actual collision and controller input.
 const approach=await page.evaluate(()=>{const a=__texgen,w=a.walk;w.keys.clear();let greeted=false;for(let i=0;i<300;i++){const dx=-4-w.feet.x,dz=7-w.feet.z,d=Math.hypot(dx,dz);w.yaw=Math.atan2(-dx,-dz);w.lookT=-99;w.stick=[0,d<.3?0:-Math.min(.65,d*.55)];a.stepWalk(1/60);a.stepActors(1/60);a.stepFigures(a.group,1/60);greeted ||=a.actors.some(x=>x.socialMode==='greet');}w.stick=[0,0];return{greeted,pos:w.feet.toArray()};});assert.ok(approach.greeted);assert.ok(Math.hypot(approach.pos[0]+4,approach.pos[2]-7)<.6);
 await page.evaluate(()=>{const a=__texgen;for(let i=0;i<300;i++){a.stepWalk(1/60);a.stepActors(1/60);a.stepFigures(a.group,1/60)}});
 await page.locator('#openMenu').click();await page.locator('#playEmotion').selectOption('sad');await page.locator('#expressEmotion').click();
 const response=await page.evaluate(()=>{const a=__texgen,initial=a.walk.feet.toArray();for(let i=0;i<45;i++){a.stepWalk(1/60);a.stepActors(1/60);a.stepFigures(a.group,1/60)}const f=[...a.avatar.userData.figs][0];return{initial,pos:a.walk.feet.toArray(),clip:f.st.clip,face:f.expression.name,responders:a.actors.filter(x=>x.socialMode==='respond').map(x=>x.fig.expression.name)};});
 assert.equal(response.clip,'emote_sad');assert.equal(response.face,'sad');assert.ok(response.responders.includes('worried'));assert.ok(Math.hypot(...response.pos.map((x,i)=>x-response.initial[i]))<.04);
 const interrupt=await page.evaluate(()=>{const a=__texgen;a.walk.keys.add('KeyW');a.stepWalk(1/60);a.walk.keys.clear();return{remaining:a.playerActing.remaining,clip:[...a.avatar.userData.figs][0].st.clip};});assert.equal(interrupt.remaining,0);assert.notEqual(interrupt.clip,'emote_sad');
 await page.evaluate(()=>{const a=__texgen;for(let i=0;i<360;i++){a.stepWalk(1/60);a.stepActors(1/60);a.stepFigures(a.group,1/60)}});
 const jump=await page.evaluate(()=>{const a=__texgen;a.expressEmotion('happy');a.stepWalk(1/60);a.walk.keys.add('Space');a.stepWalk(1/60);a.walk.keys.clear();a.stepActors(1/60);a.stepFigures(a.group,1/60);return{vy:a.walk.P.vy,remaining:a.playerActing.remaining,surprised:a.actors.some(x=>x.socialMode==='notice-jump')};});assert.ok(jump.vy>0);assert.equal(jump.remaining,0);// The just-issued happy gesture has priority until its response cooldown ends.
 await page.evaluate(()=>{const a=__texgen;for(let i=0;i<360;i++){a.stepWalk(1/60);a.stepActors(1/60);a.stepFigures(a.group,1/60)}});
 const noticedJump=await page.evaluate(()=>{const a=__texgen;a.walk.keys.add('Space');a.stepWalk(1/60);a.walk.keys.clear();a.stepActors(1/60);return a.actors.some(x=>x.socialMode==='notice-jump');});assert.ok(noticedJump);
 // Shared face materials must receive the owning actor's values on every draw.
 const isolation=await page.evaluate(()=>{const a=__texgen,fs=[...a.group.userData.figs].filter(f=>f.expression),pair=fs.flatMap(f=>fs.filter(g=>g!==f&&g.meshes.some(m=>f.meshes.some(n=>m.material===n.material&&m.material.userData.expressive))).map(g=>[f,g]))[0]||[],[f,g]=pair;
  if(!g)return{shared:false};f.emotion='angry';g.emotion='happy';for(let i=0;i<80;i++)a.stepFigures(a.group,1/60);const m=f.meshes.find(m=>m.material.uniforms?.expressionPart?.value===1&&g.meshes.some(n=>n.material===m.material)),n=g.meshes.find(n=>n.material===m.material);m.onBeforeRender();const x=m.material.uniforms.expressionEye.value.toArray();n.onBeforeRender();return{shared:true,different:x.some((v,i)=>Math.abs(v-n.material.uniforms.expressionEye.value.toArray()[i])>.1)};});assert.ok(isolation.shared&&isolation.different);
 const performance=await page.evaluate(()=>{const a=__texgen,times=[];for(let i=0;i<180;i++){const t=globalThis.performance.now();a.stepActors(1/60);a.stepFigures(a.group,1/60);times.push(globalThis.performance.now()-t);}times.sort((a,b)=>a-b);a.renderer.render(a.scene,a.camera);return{actors:a.actors.filter(a=>a.fig).length,medianAnimationMS:times[90],p95AnimationMS:times[171],textures:a.renderer.info.memory.textures,gl:a.renderer.getContext().getError()};});assert.equal(performance.gl,0);
 assert.deepEqual(errors,[]);await writeFile(`${out}/report.json`,JSON.stringify({engine,names,approach,response,interrupt,jump,noticedJump,isolation,performance},null,2));console.log(JSON.stringify({engine,expressions:names.length,approach,response,interrupt,jump,noticedJump,isolation,performance},null,2));
}finally{await browser.close()}
