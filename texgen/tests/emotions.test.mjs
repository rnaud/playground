import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {EMOTIONS,makeExpression,stepExpression,makeSocial,stepSocial} from '../emotions.js';
registerHooks({resolve(n,c,next){return next(n==='three'?new URL('../vendor/three.module.js',import.meta.url).href:n,c)}});
const {CHARACTERS}=await import('../characters.js'),{makeRig,makeState,play,update}=await import('../anim.js');

test('facial transitions are finite, bounded and frame-rate independent',()=>{
 for(const name of Object.keys(EMOTIONS)){
  const states=[30,60,120].map(hz=>{const s=makeExpression(4);for(let i=0;i<hz;i++)stepExpression(s,name,1/hz,{gaze:[1,-1],speaking:true,speechTime:i/hz});return s;});
  for(const s of states){assert.ok([...s.eye,...s.mouth,s.pupil,s.arch,s.blush,...s.gaze].every(Number.isFinite));assert.ok(s.eye[0]>0&&s.pupil>.5&&s.blink>=0&&s.blink<=1);}
  for(const key of ['eye','mouth','gaze'])for(let i=0;i<states[0][key].length;i++)assert.ok(Math.abs(states[0][key][i]-states[2][key][i])<1e-8,`${name}/${key}`);
 }
});
test('blink clocks belong to each actor and speech has rests',()=>{
 const a=makeExpression(1),b=makeExpression(8);let different=0,quiet=0,talking=0;
 for(let i=0;i<1200;i++){stepExpression(a,'happy',1/60,{speaking:true});stepExpression(b,'sad',1/60);if(Math.abs(a.blink-b.blink)>.5)different++;if(a.speech<.02)quiet++;if(a.speech>.25)talking++;}
 assert.ok(different>20);assert.ok(quiet>100&&talking>100);assert.equal(b.speech,0);assert.notDeepEqual(a.eye,b.eye);
});
test('social greetings have hysteresis, finish, and respond to events once',()=>{
 const s=makeSocial(1);let r=stepSocial(s,.1,{visible:true,distance:4});assert.equal(r.mode,'greet');
 for(let i=0;i<60;i++)r=stepSocial(s,.1,{visible:true,distance:i%2?4.1:4.8});assert.ok(['talk','listen'].includes(r.mode));
 r=stepSocial(s,.1,{visible:true,distance:3,event:{id:1,name:'sad'}});assert.equal(r.emotion,'worried');assert.equal(r.mode,'respond');
 for(let i=0;i<60;i++)r=stepSocial(s,.1,{visible:true,distance:3,event:{id:1,name:'sad'}});assert.notEqual(r.mode,'respond');
 r=stepSocial(s,.1,{visible:true,distance:3,jumping:true});assert.equal(r.emotion,'surprised');
});
test('paired conversations take turns, with listening pauses',()=>{
 const a=makeSocial(1),b=makeSocial(2);let aSpeaks=0,bSpeaks=0,rests=0;
 for(let i=0;i<600;i++){const x=stepSocial(a,1/60,{partner:2}),y=stepSocial(b,1/60,{partner:1});assert.ok(!(x.speaking&&y.speaking));aSpeaks+=x.speaking;bSpeaks+=y.speaking;rests+=!x.speaking&&!y.speaking;}
 assert.ok(aSpeaks>100&&bSpeaks>100&&rests>100);
});
test('all emotional performances retain a planted root and finite joints across rigs',()=>{
 for(const name of ['mariner','islander','hero','villager','elder']){
  const R=makeRig(CHARACTERS[name].build(1,0).rig),st=makeState('idle',R);
  for(const e of Object.values(EMOTIONS)){
   play(st,e.clip,true,R.clips);
   for(let frame=0;frame<Math.ceil(e.duration*60);frame++){
    update(R,st,1/60);assert.ok(Object.values(st.M).every(m=>m.elements.every(Number.isFinite)),`${name}/${e.clip}`);
    assert.equal(st.ground,true);assert.ok(Math.abs(st.M.root.elements[12])<1e-10&&Math.abs(st.M.root.elements[14])<1e-10,'no cosmetic horizontal root motion');
   }
  }
 }
});
