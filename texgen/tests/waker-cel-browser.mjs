// Rendered tests: both material classes must actually produce two flat bands.
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const {chromium,webkit,devices}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const engine=process.argv[2]||'chromium',out=process.argv[3]||'/tmp/waker-cel-audit';await mkdir(out,{recursive:true});
const browser=await(engine==='webkit'?webkit:chromium).launch({headless:true,...(engine==='chromium'?{channel:'chrome'}:{})});
const page=await browser.newPage(engine==='webkit'?devices['iPhone 13']:{viewport:{width:1200,height:800},recordVideo:{dir:out,size:{width:1200,height:800}}});
const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'&&/GLSL|WebGL|shader/i.test(m.text()))errors.push(m.text())});
const base=process.env.TEXGEN_URL||'http://127.0.0.1:8767/texgen/';
try{
 await page.goto(`${base}#asset=hero&style=ww&dive&still&rest`);await page.waitForFunction(()=>window.__texgen);await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
 const bands=await page.evaluate(async()=>{
  const T=await import('three'),a=__texgen; a.renderer.setAnimationLoop(null);
  const original=a.group.children.flatMap(m=>[].concat(m.material)).find(m=>m.defines?.WAKER&&!m.defines.USE_BLEND),m=original.clone();
  const white=new T.DataTexture(new Uint8Array([255,255,255,255]),1,1);white.needsUpdate=true;
  Object.assign(m.uniforms,{map:{value:white},tint:{value:new T.Vector3(1,1,1)},glow:{value:0},dual:{value:0},wwShadowOn:{value:0},wwEnabled:{value:1},lightDir:{value:new T.Vector3(-.5,.3,1).normalize()}});
  const geometry=new T.SphereGeometry(1,64,48);geometry.setAttribute('color',new T.BufferAttribute(new Float32Array(geometry.attributes.position.count*3).fill(1),3));
  const scene=new T.Scene();scene.add(new T.Mesh(geometry,m));const camera=new T.OrthographicCamera(-1.15,1.15,1.15,-1.15,.1,10);camera.position.z=3;
  const target=new T.WebGLRenderTarget(256,256),pixels=new Uint8Array(256*256*4),keep=a.renderer.getClearColor(new T.Color()),alpha=a.renderer.getClearAlpha(),result=[];
  a.renderer.setClearColor(0xff00ff,0);a.renderer.setRenderTarget(target);
  for(const kind of [1,2]){m.uniforms.wwKind.value=kind;a.renderer.render(scene,camera);a.renderer.readRenderTargetPixels(target,0,0,256,256,pixels);const counts=new Map();let total=0;
   for(let i=0;i<pixels.length;i+=4)if(pixels[i+3]===255){const key=`${pixels[i]},${pixels[i+1]},${pixels[i+2]}`;counts.set(key,(counts.get(key)||0)+1);total++;}
   const sorted=[...counts].sort((a,b)=>b[1]-a[1]);result.push({kind,coverage:(sorted[0][1]+sorted[1][1])/total,colours:sorted.slice(0,2).map(x=>x[0])});
  }
  a.renderer.setRenderTarget(null);a.renderer.setClearColor(keep,alpha);target.dispose();geometry.dispose();m.dispose();white.dispose();return result;
 });
 for(const b of bands){assert.ok(b.coverage>.90,`${b.kind}: ${b.coverage} of the surface is in the two flat bands`);assert.notEqual(b.colours[0],b.colours[1]);}
 await page.goto(`${base}?movement=1#asset=village&style=ww`);await page.waitForFunction(()=>window.__texgen);
 assert.ok(await page.evaluate(()=>!document.querySelector('#lowres').checked && __texgen.renderer.domElement.width>320),'entering gameplay retains full resolution');
 const stability=await page.evaluate(async()=>{
  const T=await import('three'),a=__texgen;a.renderer.setAnimationLoop(null);const focus=new T.Vector3();
  a.renderWakerShadows(a.renderer,a.scene,focus,28);const matrix=a.WAKER_SHADOW.matrix.value.toArray();
  a.renderWakerShadows(a.renderer,a.scene,focus.set(.0001,0,0),28);const stable=matrix.every((v,i)=>Math.abs(v-a.WAKER_SHADOW.matrix.value.elements[i])<1e-12);
  a.camera.updateMatrixWorld();a.updateWakerLight(a.camera);const sun=a.WAKER.direction.value.clone().transformDirection(a.camera.matrixWorld);
  a.camera.rotateY(.7);a.camera.updateMatrixWorld();a.updateWakerLight(a.camera);const worldLight=a.WAKER.direction.value.clone().transformDirection(a.camera.matrixWorld);
  return {stable,sunError:sun.distanceTo(worldLight)};
 });assert.ok(stability.stable);assert.ok(stability.sunError<1e-6);
 // Render successive controller frames while moving, then jump through the shadows.
 await page.evaluate(()=>{const a=__texgen;a.choosePlayer('hero');a.walk.third=true;a.walk.feet.set(0,0,20);a.walk.yaw=0;a.walk.pitch=.1;Object.assign(a.walk.P,{ground:true,vy:0,pj:false,fVel:0,action:'walk'});a.walk.keys=new Set(['KeyW']);});
 const samples=[];
 for(let frame=0;frame<60;frame++){
  const sample=await page.evaluate(frame=>{const a=__texgen;if(frame===24)a.walk.keys.add('Space');if(frame===42)a.walk.keys.delete('Space');a.stepWalk(1/60);a.camera.updateMatrixWorld();a.updateWakerLight(a.camera);const start=performance.now();a.renderWakerShadows(a.renderer,a.scene,a.walk.feet,28);a.renderer.render(a.scene,a.camera);return {y:a.walk.feet.y,shadow:a.WAKER_SHADOW.matrix.value.toArray(),ms:performance.now()-start,gl:a.renderer.getContext().getError()};},frame);
  samples.push(sample);if([0,12,24,30,42,59].includes(frame))await page.screenshot({path:`${out}/frame-${frame}.png`});
 }
 assert.ok(samples.some(s=>s.y>.7), 'jump apex: '+Math.max(...samples.map(s=>s.y))); assert.ok(samples.every(s=>s.gl===0));
 const withShadows=await page.locator('#view').screenshot();
 await page.evaluate(()=>{const a=__texgen;a.WAKER_SHADOW.enabled.value=0;a.renderer.render(a.scene,a.camera);});
 assert.notDeepEqual(await page.locator('#view').screenshot(),withShadows,'cast shadows change the actual rendered image');
 await page.evaluate(()=>{__texgen.WAKER_SHADOW.enabled.value=1;});
 await page.locator('#openMenu').click();await page.locator('#wakerMenu').click();await page.locator('#wakerShadows').uncheck();assert.equal(await page.evaluate(()=>__texgen.WAKER_SHADOW.enabled.value),0);
 await page.locator('#wakerShadows').check();await page.locator('#returnWorld').click();assert.ok(await page.evaluate(()=>!document.querySelector('#lowres').checked));
 assert.deepEqual(errors,[]);console.log(JSON.stringify({engine,bands,stability,frames:samples.length,medianRenderMS:samples.map(s=>s.ms).sort((a,b)=>a-b)[30]},null,2));
}finally{await browser.close()}
