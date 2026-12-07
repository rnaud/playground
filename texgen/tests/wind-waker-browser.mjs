// Serve the repository on 8766. Optional engine and screenshot directory arguments.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
const {chromium,webkit,devices}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const engine=process.argv[2] || 'chromium',out=process.argv[3] || '/tmp/texgen-waker';
const browser=await (engine==='webkit'?webkit:chromium).launch({headless:true,...(engine==='chromium'?{channel:'chrome'}:{})});
const page=await browser.newPage(engine==='webkit'?devices['iPhone 13']:{viewport:{width:1200,height:800}});
const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error' && /shader|WebGL|GLSL/i.test(m.text()))errors.push(m.text())});
const base=process.env.TEXGEN_URL || 'http://127.0.0.1:8766/texgen/';
await mkdir(out,{recursive:true});
const settle=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
try {
  for(const asset of ['hero','village']) {
    await page.goto(`${base}?capture=${asset}#asset=${asset}&dive&still&rest`);await page.waitForFunction(()=>window.__texgen);await page.addStyleTag({content:'#swatches { display:none }'});await settle();
    const original=await page.evaluate(()=>__texgen.state.style);
    await page.locator('#view').screenshot({path:`${out}/${asset}-original.png`});
    await page.locator('#wakerStudy summary').click();await page.locator('#wakerApply').click();await settle();
    assert.equal(await page.evaluate(()=>__texgen.state.style),'ww');
    await page.locator('#view').screenshot({path:`${out}/${asset}-study.png`});
    const day=await page.locator('#view').screenshot();
    await page.locator('#wakerPalette').selectOption('night');await settle();
    assert.notDeepEqual(await page.locator('#view').screenshot(),day,'palette changes the rendered scene');
    await page.locator('#view').screenshot({path:`${out}/${asset}-night.png`});
    await page.locator('#wakerPalette').selectOption('day');await page.locator('#wakerLighting').uncheck();await settle();
    assert.notDeepEqual(await page.locator('#view').screenshot(),day,'lighting toggle reveals the base textures');
    await page.locator('#wakerLighting').check();
    await page.locator('#wakerSun').fill('45');await page.locator('#wakerSun').dispatchEvent('input');await settle();
    assert.notDeepEqual(await page.locator('#view').screenshot(),day,'sun direction changes shading');
    await page.locator('#wakerSun').fill('135');await page.locator('#wakerSun').dispatchEvent('input');
    assert.ok(await page.evaluate(()=>__texgen.group.children.filter(m=>m.material?.defines?.WAKER).every(m=>m.material.uniforms.map.value.minFilter===1008 && m.material.uniforms.map.value.generateMipmaps)),'all study textures have trilinear mip filtering');
    await page.locator('#wakerCompare').click();assert.equal(await page.evaluate(()=>__texgen.state.style),original);await page.locator('#wakerCompare').click();
    await settle();assert.equal(await page.evaluate(()=>__texgen.state.style),'ww');
  }
  await page.locator('#returnWorld').click();assert.ok(await page.evaluate(()=>__texgen.walk.on));assert.ok(page.url().includes('style=ww'));
  await page.reload();await page.waitForFunction(()=>window.__texgen);assert.equal(await page.evaluate(()=>__texgen.state.style),'ww');
  await page.locator('#playerSelect').selectOption('hero');
  await page.locator('#openMenu').click();await page.locator('#wakerMenu').click();assert.ok(await page.locator('#wakerStudy').getAttribute('open')!==null);
  await page.screenshot({path:`${out}/controls.png`});await page.locator('#returnWorld').click();
  // Jump inside the actual controller/renderer, not just an animation preview.
  const jump=await page.evaluate(()=>{const a=__texgen;a.renderer.setAnimationLoop(null);a.walk.feet.set(0,0,20);Object.assign(a.walk.P,{ground:true,vy:0,pj:false,fVel:0,action:'walk'});a.walk.keys=new Set(['KeyW']);for(let i=0;i<30;i++)a.stepWalk(1/60);a.walk.keys.add('Space');a.stepWalk(1/60);const launch=a.walk.P.vy;for(let i=0;i<12;i++)a.stepWalk(1/60);a.camera.updateMatrixWorld();a.updateWakerLight(a.camera);a.renderer.render(a.scene,a.camera);return {launch,y:a.walk.feet.y,gl:a.renderer.getContext().getError()}});
  assert.ok(jump.launch>0 && jump.y>0);assert.equal(jump.gl,0);await page.screenshot({path:`${out}/jump.png`});
  assert.deepEqual(errors,[]);console.log(`${engine}: comparison, palettes, base texture, sun, mips, deep link, study menu and in-world jump passed`);
} finally {await browser.close()}
