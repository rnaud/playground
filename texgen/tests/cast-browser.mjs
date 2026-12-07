import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium,webkit,devices}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const engine=process.argv[2]||'chromium',out=process.argv[3]||'/tmp/cast-audit';await mkdir(out,{recursive:true});
const browser=await(engine==='webkit'?webkit:chromium).launch({headless:true,...(engine==='chromium'?{channel:'chrome'}:{})});
try{
 const p=await browser.newPage(engine==='webkit'?devices['iPhone 13']:{viewport:{width:1200,height:850}}),errors=[];
 p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'&&/GLSL|WebGL|shader/i.test(m.text()))errors.push(m.text())});
 await p.goto(`${process.env.TEXGEN_URL||'http://127.0.0.1:8768/texgen/'}#asset=waker_coast&style=ww&hero=wayfarer`);await p.waitForFunction(()=>window.__texgen);
 await p.evaluate(()=>{__texgen.renderer.setAnimationLoop(null);__texgen.game.coins=9});
 await p.locator('#openMenu').click();await p.locator('#castMenu').click();assert.ok(await p.locator('#castControls').isVisible());
 const names=await p.evaluate(()=>Object.keys(__texgen.CAST)),results=[];
 for(const name of names){
  await p.locator('#castFamily').selectOption(name);await p.locator('#castSeed').fill('42');await p.locator('#castGenerate').click();
  const first=await p.evaluate(()=>JSON.stringify(__texgen.state.tweaks[__texgen.state.asset]));await p.locator('#castGenerate').click();assert.equal(first,await p.evaluate(()=>JSON.stringify(__texgen.state.tweaks[__texgen.state.asset])));
  const pose=await p.evaluate(()=>{const a=__texgen;let finite=true;for(const clip of ['walk','jump','emote_scared']){a.setPose(clip,.7);a.stepFigures(a.group,1/60);for(const f of a.group.userData.figs)finite&&=Object.values(f.st.M).every(m=>m.elements.every(Number.isFinite));a.renderer.render(a.scene,a.camera);}return{finite,gl:a.renderer.getContext().getError(),overflow:document.documentElement.scrollWidth>innerWidth+1};});assert.ok(pose.finite);assert.equal(pose.gl,0);assert.equal(pose.overflow,false);results.push({name,...pose});
 }
 await p.locator('#castFamily').selectOption('harbor_gran');await p.locator('#castSeed').fill('42');await p.locator('#castGenerate').click();await p.evaluate(()=>{const a=__texgen;a.previewEmotion('neutral',true);for(let i=0;i<60;i++)a.stepFigures(a.group,1/60);a.camera.position.set(0,.85,3.5);a.controls.target.set(0,.72,0);a.controls.update();a.renderer.render(a.scene,a.camera);});await p.locator('#shape').scrollIntoViewIfNeeded();await p.screenshot({path:`${out}/workshop.png`});
 await p.locator('#castPlay').click();assert.equal(await p.evaluate(()=>__texgen.experience.hero),'harbor_gran');assert.equal(await p.evaluate(()=>__texgen.game.coins),9);
 const walk=await p.evaluate(()=>{const a=__texgen,start=a.walk.feet.clone();a.walk.keys.add('KeyW');for(let i=0;i<60;i++){a.stepWalk(1/60);a.stepActors(1/60);a.stepFigures(a.group,1/60)}a.walk.keys.clear();a.walk.keys.add('Space');a.stepWalk(1/60);a.walk.keys.clear();a.renderer.render(a.scene,a.camera);return{moved:start.distanceTo(a.walk.feet),vy:a.walk.P.vy,face:[...a.avatar.userData.figs][0].expression.name,cast:a.actors.filter(a=>a.fig).map(a=>a.def.name)};});assert.ok(walk.moved>1);assert.ok(walk.vy>0);assert.ok(new Set(walk.cast).size>=6);
 await p.screenshot({path:`${out}/playing-gran.png`});assert.deepEqual(errors,[]);await writeFile(`${out}/report.json`,JSON.stringify({engine,results,walk},null,2));console.log(JSON.stringify({engine,families:results.length,walk,errors}));
}finally{await browser.close()}
