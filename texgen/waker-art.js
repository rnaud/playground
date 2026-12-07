// Original, authored vector motifs. No noise synthesis or extracted game pixels.
// Coordinates are UV-space; the same paths are used for the browser/CLI textures.
import { MATERIALS, rgb2hsv } from './core.js';
const hsv=hex=>rgb2hsv(...[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255));
const polygon=(p,x,y)=>{let inside=false;for(let i=0,j=p.length-1;i<p.length;j=i++)if((p[i][1]>y)!==(p[j][1]>y)&&x<(p[j][0]-p[i][0])*(y-p[i][1])/(p[j][1]-p[i][1])+p[i][0])inside=!inside;return inside;};
const stroke=(p,x,y,width)=>{for(let i=1;i<p.length;i++){const [a,b]=p[i-1],[c,d]=p[i],dx=c-a,dy=d-b,t=Math.max(0,Math.min(1,((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy)));if(Math.hypot(x-a-t*dx,y-b-t*dy)<width/2)return true;}return false;};
const line=(points,width=.018,tone=1)=>({points,width,tone});
const fill=(points,tone=1)=>({points,tone});
export const WAKER_ART = {
 ww_meadow:{label:'Coast · grass brushwork',colors:['#86b83e','#739f39','#a2c84e'],marks:[fill([[.16,.28],[.13,.21],[.18,.24],[.2,.17],[.21,.27]]),fill([[.67,.73],[.63,.64],[.68,.68],[.7,.61],[.72,.73]]),fill([[.36,.82],[.34,.77],[.4,.8]],2)]},
 ww_cliff:{label:'Coast · painted cliff strata',colors:['#c4ac7d','#a79068','#d9c894'],marks:[fill([[0,.14],[.24,.19],[.47,.11],[.73,.2],[1,.14],[1,.24],[.7,.26],[.47,.19],[.25,.25],[0,.2]],2),fill([[0,.63],[.2,.69],[.45,.64],[.8,.72],[1,.65],[1,.69],[.8,.78],[.44,.71],[.2,.74],[0,.7]],2),line([[.25,0],[.23,.17],[.31,.29],[.28,.48],[.36,.57]],.025),line([[.77,.27],[.73,.42],[.77,.64],[.68,.83],[.7,1]],.026),line([[.28,.48],[.1,.5],[0,.58]],.017)]},
 ww_roof:{label:'Coast · scalloped terracotta',colors:['#b95a3b','#873d32','#e49452'],marks:[line([[0,.5],[.08,.58],[.18,.61],[.29,.58],[.36,.5],[.45,.58],[.55,.61],[.65,.58],[.72,.5],[.82,.59],[.92,.61],[1,.55]],.035),line([[.18,0],[.16,.5]],.02),line([[.55,0],[.54,.5]],.02),line([[.92,0],[.91,.5]],.02),line([[.36,.55],[.35,1]],.02),line([[.72,.55],[.72,1]],.02),line([[.04,.1],[.04,.38]],.025,2),line([[.41,.12],[.40,.39]],.025,2),line([[.78,.12],[.78,.39]],.025,2)]},
 ww_plaster:{label:'Coast · ivory plaster',colors:['#efe2b4','#d9c993','#fff2ce'],marks:[fill([[.1,.75],[.18,.73],[.2,.76],[.17,.78]],2),fill([[.75,.2],[.81,.18],[.84,.21],[.78,.23]],1)]},
 ww_timber:{label:'Coast · carved timber',colors:['#ad7843','#79502f','#d3a65c'],marks:[line([[.12,0],[.14,.18],[.1,.36],[.13,.62],[.11,1]],.02),line([[.63,0],[.61,.3],[.68,.45],[.7,.58],[.64,.7],[.62,1]],.022),line([[.63,.4],[.55,.49],[.57,.61],[.65,.67],[.72,.6],[.71,.49],[.63,.4]],.018),line([[.32,.08],[.29,.34],[.32,.54],[.30,.9]],.017,2)]},
 ww_canopy:{label:'Coast · grouped leaf strokes',colors:['#4e963d','#367c40','#7fb948'],marks:[fill([[.08,.27],[.16,.12],[.3,.18],[.2,.27],[.14,.4]]),fill([[.48,.63],[.6,.48],[.76,.52],[.65,.65],[.58,.77]]),line([[.1,.25],[.2,.21],[.29,.18]],.013,2),line([[.52,.63],[.63,.57],[.73,.54]],.014,2)]},
 ww_border:{label:'Coast · blue wind border',colors:['#215b73','#e9dba5','#d69c48'],marks:[fill([[0,.08],[1,.08],[1,.16],[0,.16]],2),fill([[0,.84],[1,.84],[1,.92],[0,.92]],2),line([[.1,.52],[.13,.35],[.28,.28],[.43,.36],[.45,.53],[.34,.65],[.22,.59],[.22,.46],[.31,.41],[.36,.46]],.055),line([[.54,.51],[.58,.35],[.72,.28],[.88,.36],[.91,.54],[.8,.65],[.68,.59],[.67,.46],[.76,.41],[.81,.46]],.055)]},
 ww_sail:{label:'Coast · woven sail emblem',colors:['#f3e7bb','#277a8e','#d0ae71'],marks:[line([[.06,0],[.06,1]],.018,2),line([[.94,0],[.94,1]],.018,2),line([[.23,.6],[.26,.42],[.42,.31],[.63,.32],[.75,.46],[.72,.63],[.56,.7],[.41,.63],[.4,.49],[.52,.44],[.6,.5],[.56,.57]],.06),line([[.25,.72],[.45,.8],[.69,.76],[.8,.65]],.022)]},
 ww_frond:{label:'Coast · palm frond veins',colors:['#5b9c3c','#3d783b','#92bc52'],marks:[line([[.5,0],[.5,1]],.035,2),...Array.from({length:5},(_,i)=>line([[.5,.17+i*.16],[.15,.06+i*.16]],.018)),...Array.from({length:5},(_,i)=>line([[.5,.17+i*.16],[.85,.06+i*.16]],.018))]},
};
for(const [name,art] of Object.entries(WAKER_ART)) MATERIALS[name]={label:art.label,cat:'Nature',A:hsv(art.colors[0]),B:hsv(art.colors[1]),C:hsv(art.colors[2]),bevel:0,contrast:0,grain:0,speckle:0,lum:1,make(){return(u,v,o)=>{o.h=.5;o.t=.5;o.m=0;o.k=0;for(const mark of art.marks)if(mark.width?stroke(mark.points,u,v,mark.width):polygon(mark.points,u,v)){o.m=mark.tone===1?1:0;o.k=mark.tone===2?1:0;}};}};

// Authored eye shape for the coastal figures; keep the eyelid swap and skin match.
const oldEye=MATERIALS.eye;
MATERIALS.eye.styles={...MATERIALS.eye.styles,ww:{...oldEye,contrast:0,make(c){if(c.kind!==3)return oldEye.make(c);return(u,v,o)=>{
 o.h=.5;o.t=.5;o.m=0;o.k=0;const x=(u-.5)/.39,y=(v-.56)/.25;
 const ink=()=>{o.k=1;o.m=0;o.t=0;};
 if(u>.16&&u<.88&&Math.abs(v-(.21-.05*Math.sin(u*3.14)))<.025)ink();
 if(c.lid>.5){if(Math.abs(x)<1&&Math.abs(v-(.59+.07*(1-x*x)))<.022)ink();return;}
 if(Math.abs(x)<1&&y*y<1-x*x){o.m=1;o.t=1;if(((u-.57)/.15)**2+((v-.57)/.22)**2<1)ink();if(Math.hypot(u-.53,v-.49)<.035){o.m=1;o.k=0;o.t=1;}}
 if(Math.abs(x)<1.08&&Math.abs(v-(.56-.25*Math.sqrt(Math.max(0,1-x*x))))<.028)ink();
 };}}};
