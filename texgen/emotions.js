// A shared emotional vocabulary for acting, faces and world reactions.
// Pure state updates: no rendering, controller movement or texture allocation.
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const mood=(label,eye,mouth,pupil=1,arch=0,blush=0,duration=3.2)=>({label,eye,mouth,pupil,arch,blush,duration});
// Eye: openness, upper-lid tilt, brow height, brow tilt (outer -> inner).
// Mouth: half-width, opening, smile curvature, teeth visibility.
export const EMOTIONS={
 neutral:mood('Calm',[1,0,.24,0],[.28,0,.025,0]),
 happy:mood('Happy',[.83,0,.21,-.025],[.34,.07,.14,.6],1,.035),
 amused:mood('Laughing',[.35,0,.20,0],[.36,.19,.13,.85],.9,.06,0,3.4),
 curious:mood('Curious',[1.12,-.025,.17,-.035],[.18,.025,.01,0],1.02,.04),
 surprised:mood('Surprised',[1.34,0,.11,0],[.14,.19,0,0],.70,.06,0,2.4),
 worried:mood('Worried',[.94,-.04,.24,-.14],[.22,.015,-.075,0],.9,.02),
 sad:mood('Sad',[.69,-.075,.27,-.16],[.24,0,-.12,0],1,.025),
 angry:mood('Angry',[.65,.18,.30,.17],[.29,.025,-.055,.7],.88,-.015,0,2.8),
 scared:mood('Frightened',[1.27,0,.13,-.13],[.22,.13,-.06,.2],.62,.035,0,2.6),
 shy:mood('Shy',[.78,0,.24,-.075],[.22,.01,.06,0],1,.025,.38),
 sleepy:mood('Sleepy',[.32,0,.28,-.025],[.19,.035,-.01,0],1,.02,0,4.2),
 proud:mood('Proud',[.76,-.025,.21,.035],[.31,.025,.10,.2],1,.025,0,3.4),
};
for(const [name,m] of Object.entries(EMOTIONS))m.clip=name==='neutral'?'idle':`emote_${name}`;
const hash=n=>{const x=Math.sin(n*127.1+311.7)*43758.5453;return x-Math.floor(x)};
export function makeExpression(seed=1){const n=EMOTIONS.neutral;return{seed,time:0,name:'neutral',eye:[...n.eye],mouth:[...n.mouth],pupil:1,arch:0,blush:0,gaze:[0,0],blink:0,blinkAge:-1,nextBlink:1.1+hash(seed)*3.8,blinkCount:0,speech:0};}
export function stepExpression(s,name,dt,{gaze=[0,0],speaking=false,strength=1,speechTime=null,mouth=null}={}){
 dt=clamp(dt,0,.1);const m=EMOTIONS[name]||EMOTIONS.neutral,n=EMOTIONS.neutral,k=1-Math.exp(-dt*10);s.name=name in EMOTIONS?name:'neutral';s.time+=dt;
 for(const key of ['eye','mouth'])for(let i=0;i<4;i++)s[key][i]+=(n[key][i]+(m[key][i]-n[key][i])*strength-s[key][i])*k;
 for(const key of ['pupil','arch','blush'])s[key]+=((n[key]??0)+((m[key]??0)-(n[key]??0))*strength-s[key])*k;
 for(let i=0;i<2;i++)s.gaze[i]+=(clamp(gaze[i],-1,1)-s.gaze[i])*(1-Math.exp(-dt*18));
 s.nextBlink-=dt;
 if(s.blinkAge<0&&s.nextBlink<=0){s.blinkAge=0;s.nextBlink=2.4+hash(s.seed+ ++s.blinkCount*17)*3.7;}
 if(s.blinkAge>=0){s.blinkAge+=dt;const t=s.blinkAge;s.blink=t<.055?clamp(t/.055):t<.09?1:clamp(1-(t-.09)/.10);if(t>=.19){s.blinkAge=-1;s.blink=0;}}
 // Short phrases and rests, rather than a constantly chattering jaw.
 const clock=speechTime??(s.time+s.seed*.31),beat=clock*4.7,phrase=clock%3.9<2.5;
 // mouth (0..1): how open the mouth is right now, measured from the voice that is actually playing; without it the jaw keeps its own rhythm.
 const open=mouth!=null?clamp(mouth):speaking&&phrase?(.5+.5*Math.sin(beat))*(.65+.35*Math.sin(beat*.53)**2):0;
 s.speech+=(open-s.speech)*(1-Math.exp(-dt*(mouth!=null?40:22)));return s;
}
export function emotionForClip(clip){if(clip?.startsWith('emote_'))return clip.slice(6);return({talk:'happy',wave:'happy',laugh:'amused',cheer:'happy',clap:'happy',dance:'happy',think:'curious',search:'curious',scared:'scared',shiver:'worried',angry:'angry',hurt:'worried',die:'sad',sleep:'sleepy',yawn:'sleepy',present:'proud',punch:'angry',run:'proud',jump:'surprised',double:'happy',triple:'happy'})[clip]||'neutral';}
export function makeSocial(seed=1,personality='sunny'){return{seed,personality,time:0,near:false,wasJump:false,eventId:0,cooldown:0,remaining:0,emotion:'neutral',clip:'idle',phase:0,mode:'rest'};}
export function stepSocial(s,dt,c={}){
 s.time+=dt;s.cooldown=Math.max(0,s.cooldown-dt);s.remaining=Math.max(0,s.remaining-dt);
 const near=c.visible&&c.distance<(s.near?5.2:4.2),enter=near&&!s.near,jump=near&&c.jumping&&!s.wasJump;s.near=near;s.wasJump=!!c.jumping;
 const react=(emotion,clip,duration,mode)=>{s.emotion=emotion;s.clip=clip;s.remaining=duration;s.mode=mode;s.cooldown=duration+1.8;};
 if(c.danger){react('scared','emote_scared',.7,'danger');}
 else if(c.event&&c.event.id!==s.eventId){s.eventId=c.event.id;if(near&&s.cooldown<=0){const e=c.event.name,r=['sad','worried','scared'].includes(e)?'worried':e==='angry'?'surprised':e==='sleepy'?'amused':e==='curious'?'curious':'happy';react(r,EMOTIONS[r].clip,2.5,'respond');}}
 else if(jump&&s.cooldown<=0)react('surprised','emote_surprised',1.5,'notice-jump');
 else if(enter&&s.cooldown<=0)react(s.personality==='shy'?'shy':'happy','greet',2.2,'greet');
 if(s.remaining>0)return{emotion:s.emotion,clip:s.clip,stop:true,speaking:s.mode==='respond'&&s.emotion==='happy',mode:s.mode,target:'player'};
 if(near){const t=(s.time+s.seed*.67)%8,speak=t<3.4;return{emotion:speak?'happy':s.personality==='shy'?'shy':'curious',clip:speak?'converse':'listen',stop:true,speaking:speak,mode:speak?'talk':'listen',target:'player'};}
 if(c.partner!=null){const t=(s.time+Math.min(s.seed,c.partner)*.73)%10,first=s.seed<c.partner,speak=first?t<3.6:t>5&&t<8.6;return{emotion:speak?'happy':'curious',clip:speak?'converse':'listen',stop:true,speaking:speak,mode:'chat',target:'partner'};}
 const cycle=(s.time+s.seed*2.9)%16,rest=s.personality==='shy'?'shy':s.personality==='thoughtful'?'curious':'happy';
 if(cycle<3.5)return{emotion:rest,clip:EMOTIONS[rest].clip,stop:true,speaking:false,mode:'idle-gesture',target:null};
 return{emotion:'neutral',clip:'idle',stop:false,speaking:false,mode:'wander',target:null};
}

// Continuous facial drawing on the existing eye/mouth panels. No new textures
// or meshes per expression; all colours pass through the same cel lighting.
export const FACE_GLSL=`
#ifdef EXPRESSIVE
uniform vec4 expressionEye, expressionMouth;
uniform vec4 expressionDetail; // pupil scale, brow arch, blush, blink
uniform vec2 expressionGaze;
uniform float expressionPart, expressionSide, expressionSpeech;
uniform vec3 expressionSkin, expressionInk;
float faceEdge(float d){return 1.0-smoothstep(-max(fwidth(d),0.0015),max(fwidth(d),0.0015),d);}
vec3 expressionPaint(vec2 uv){
 vec2 p=vec2(uv.x,1.0-uv.y);vec3 col=expressionSkin;
 if(expressionPart<1.5){
  float x=(p.x-.5)/.39,xx=clamp(x,-1.0,1.0),roundness=sqrt(max(0.0,1.0-xx*xx));
  float openness=max(.015,expressionEye.x*(1.0-expressionDetail.w));
  float center=.56+expressionEye.y*x,upper=center-.24*openness*roundness,lower=center+.21*openness*roundness;
  float eye=faceEdge(max(abs(x)-1.0,max(upper-p.y,p.y-lower)));
  col=mix(col,vec3(1.0,.985,.91),eye);
  vec2 pupil=(p-vec2(.52+expressionGaze.x*expressionSide*.105,.56-expressionGaze.y*.065))/vec2(.132,.205)/expressionDetail.x;
  float iris=faceEdge(length(pupil)-1.0)*eye;col=mix(col,expressionInk,iris);
  float shine=faceEdge(length((p-vec2(.485+expressionGaze.x*expressionSide*.105,.495-expressionGaze.y*.065))/vec2(.027,.036))-1.0)*iris;
  col=mix(col,vec3(1.0),shine);
  float lid=faceEdge(max(abs(x)-1.025,abs(p.y-upper)-.017));col=mix(col,expressionInk,lid);
  float browY=expressionEye.z+expressionEye.w*x-expressionDetail.y*(1.0-xx*xx);
  float brow=faceEdge(max(abs(x)-.94,abs(p.y-browY)-.022));col=mix(col,expressionInk,brow);
  float cheek=exp(-dot((p-vec2(.30,.91))/vec2(.25,.11),(p-vec2(.30,.91))/vec2(.25,.11)));
  col=mix(col,vec3(.90,.40,.34),cheek*expressionDetail.z);
 }else{
  float width=expressionMouth.x,x=(p.x-.5)/max(width,.08),a=clamp(x,-1.0,1.0),shape=sqrt(max(0.0,1.0-a*a));
  float curve=.53+expressionMouth.z*(1.0-a*a),opening=expressionMouth.y+expressionSpeech*.095;
  float upper=curve-opening*.35*shape,lower=curve+opening*.85*shape;
  float inside=faceEdge(max(abs(x)-1.0,max(upper-p.y,p.y-lower)));
  float line=faceEdge(max(abs(x)-1.0,abs(p.y-curve)-.018));col=mix(col,expressionInk,max(inside,line));
  float teeth=inside*faceEdge(p.y-(upper+opening*.32))*expressionMouth.w;col=mix(col,vec3(1.0,.97,.85),teeth);
  float tongue=inside*faceEdge(length((p-vec2(.5,lower-.02))/vec2(width*.60,max(.018,opening*.28)))-1.0)*smoothstep(.06,.13,opening);
  col=mix(col,vec3(.87,.39,.36),tongue);
 }
 return col;
}
#endif
`;
