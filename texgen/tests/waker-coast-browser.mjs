// Traverse the authored coast using the real controller and collision meshes.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium,webkit,devices}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const engine=process.argv[2]||'chromium',out=process.argv[3]||'/tmp/coast-audit';await mkdir(out,{recursive:true});
const browser=await(engine==='webkit'?webkit:chromium).launch({headless:true,...(engine==='chromium'?{channel:'chrome'}:{})});
const page=await browser.newPage(engine==='webkit'?devices['iPhone 13']:{viewport:{width:1440,height:900}}),errors=[];
page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'&&/WebGL|GLSL|shader/i.test(m.text()))errors.push(m.text())});
try{
 const base=process.env.TEXGEN_URL||'http://127.0.0.1:8768/texgen/';
 await page.goto(base);await page.waitForFunction(()=>window.__texgen);
 await page.locator('#openMenu').click();await page.locator('#wakerMenu').click();await page.locator('#wakerCoast').click();
 assert.equal(await page.evaluate(()=>__texgen.state.asset),'waker_coast');
 assert.equal(await page.locator('#playerSelect').inputValue(),'wayfarer');
 await page.evaluate(()=>{const a=__texgen;a.renderer.setAnimationLoop(null);for(let i=0;i<45;i++)a.stepWalk(1/60)});
 const route=await page.evaluate(async()=>[... (await import('./waker-world.js')).COAST_ROUTE]);
 const records=[];
 async function travel(target,label){
  const result=await page.evaluate(target=>{
   const a=__texgen,w=a.walk,trace=[];w.keys.clear();
   for(let i=0;i<1800;i++){
    const dx=target[0]-w.feet.x,dz=target[2]-w.feet.z,d=Math.hypot(dx,dz);
    if(d<.24){w.stick=[0,0];for(let n=0;n<35;n++)a.stepWalk(1/60);break;}
    w.yaw=Math.atan2(-dx,-dz);w.lookT=-99;w.stick=[0,-Math.min(.72,d*.65)];a.stepWalk(1/60);
    if(i%15===0)trace.push({p:w.feet.toArray(),ground:w.P.ground,action:w.P.action});
   }
   w.stick=[0,0];a.updateWakerLight(a.camera);a.renderWakerShadows(a.renderer,a.scene,w.feet,28);a.renderer.render(a.scene,a.camera);
   return {target,p:w.feet.toArray(),trace,gl:a.renderer.getContext().getError()};
  },target);
  records.push({label,...result});console.log(label,result.p);
  assert.ok(Math.hypot(result.p[0]-target[0],result.p[2]-target[2])<.6,`${label}: blocked at ${result.p}`);
  assert.ok(Math.abs(result.p[1]-target[1])<.35,`${label}: floor ${result.p[1]} expected ${target[1]}`);assert.equal(result.gl,0);
  if(['lookout','home','jetty'].includes(label))await page.screenshot({path:`${out}/${label}.png`});
 }
 for(let i=1;i<route.length;i++)await travel(route[i],i===route.length-1?'lookout':`ascent-${i}`);
 for(let i=route.length-2;i>=0;i--)await travel(route[i],i===0?'home':`descent-${i}`);
 // Take a village side path to a cottage and recover to the main route.
 for(const [p,name] of [[[-5,1.6,14],'side-path'],[[-11.5,1.6,14.3],'cottage'],[[-5,1.6,14],'return-side-path'],[[0,1.6,14],'return-main-path']])await travel(p,name);
 for(const [p,name] of [[[2,1.6,20],'beach-ramp'],[[2,.3,26.6],'beach'],[[2,.56,32],'jetty']])await travel(p,name);
 // A jump off the jetty and a character swap preserve flight and progress.
 const jump=await page.evaluate(()=>{const a=__texgen,w=a.walk;w.keys.add('Space');a.stepWalk(1/60);w.keys.clear();const launch=w.P.vy;let apex=w.feet.y;for(let i=0;i<24;i++){a.stepWalk(1/60);apex=Math.max(apex,w.feet.y)}return{launch,apex,pos:w.feet.toArray(),vy:w.P.vy,coins:a.game.coins};});
 assert.ok(jump.launch>0&&jump.apex>1.2);await page.locator('#playerSelect').selectOption('islander');
 assert.deepEqual(await page.evaluate(()=>({pos:__texgen.walk.feet.toArray(),vy:__texgen.walk.P.vy,coins:__texgen.game.coins})),{pos:jump.pos,vy:jump.vy,coins:jump.coins});
 await page.evaluate(()=>{const a=__texgen;for(let i=0;i<100;i++)a.stepWalk(1/60);a.renderer.render(a.scene,a.camera)});
 if(engine==='webkit'){await page.locator('#tJump').tap();await page.evaluate(()=>__texgen.stepWalk(1/30));assert.ok(await page.evaluate(()=>__texgen.walk.P.vy>0));}
 assert.deepEqual(errors,[]);await writeFile(`${out}/route.json`,JSON.stringify({engine,jump,records},null,2));console.log(`${engine}: traversed coast uphill, downhill, beach and jetty; jump and swap passed`);
}finally{await browser.close()}
