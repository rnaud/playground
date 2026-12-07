// Original coastal model kit. Deliberate silhouettes, bounded variation.
import * as T from 'three';
import {ASSETS,box,cyl,card,at,mapWorld} from './assets.js';
const TAU=Math.PI*2;
const part=(geometry,slot=0,extra={})=>({geometry,slot,...extra});
const tube=(points,radius,segments=6)=>new T.TubeGeometry(new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p))),12,radius,segments,false).toNonIndexed();
const crown=(x,y,z,rx,ry,rz)=>{const g=new T.SphereGeometry(1,12,7).toNonIndexed();g.scale(rx,ry,rz);g.translate(x,y,z);return g;};
function leaf(length,width,bend,angle){
 const P=[],UV=[],I=[],steps=10;
 for(let j=0;j<=steps;j++){const t=j/steps,w=Math.sin(Math.PI*t)*width,y=Math.sin(t*Math.PI*.9)*bend;for(const side of [-1,0,1]){P.push(side*w,y-Math.abs(side)*.15,t*length);UV.push((side+1)/2,t);}}
 for(let j=0;j<steps;j++)for(let i=0;i<2;i++){const a=j*3+i,b=a+3;I.push(a,b,a+1,a+1,b,b+1);}
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.setAttribute('uv',new T.Float32BufferAttribute(UV,2));g.setIndex(I);g.computeVertexNormals();g.rotateY(angle);return g.toNonIndexed();
}
function roof(width,depth,base,rise){
 const P=[],UV=[],I=[],n=8;
 for(let side of [-1,1]){const start=P.length/3;for(let j=0;j<=n;j++){const t=j/n,x=side*t*width,yy=base+rise*(1-t)**1.35+.18*t**8;for(const z of [-depth,depth]){P.push(x,yy,z);UV.push(z/(depth*2)+.5,t*1.5);}}for(let j=0;j<n;j++){const a=start+j*2;side===1?I.push(a,a+1,a+2,a+2,a+1,a+3):I.push(a,a+2,a+1,a+2,a+3,a+1);}}
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.setAttribute('uv',new T.Float32BufferAttribute(UV,2));g.setIndex(I);g.computeVertexNormals();return g.toNonIndexed();
}
function gable(w,base,rise,z,back){
 // Close the wall against the exact swept roof profile; a triangular gable
 // protrudes through a concave roof between its ridge and eaves.
 const shape=new T.Shape();shape.moveTo(-w,base);
 for(let j=0;j<=16;j++){const x=-w+2*w*j/16,t=Math.abs(x)/2.65;shape.lineTo(x,2.65+1.85*(1-t)**1.35+.18*t**8-.035);}
 shape.lineTo(w,base);shape.closePath();const g=new T.ShapeGeometry(shape).toNonIndexed();
 if(back){g.rotateY(Math.PI);}g.translate(0,0,z);return mapWorld(g,4);
}
const trimColor={material:'flatcolor',colorA:[.12,.32,.35]};
Object.assign(ASSETS,{
 waker_flowers:{label:'Coast · meadow flower clump',slots:[{material:'flatcolor',colorA:[.32,.53,.16]},{material:'flatcolor',colorA:[1,.94,.69]},{material:'flatcolor',colorA:[.96,.61,.18]}],build:()=>{
  // Three merged meshes per clump keep the little planting beds inexpensive.
  const groups=[[],[],[]],merge=gs=>{const g=new T.BufferGeometry();for(const name of ['position','normal','uv'])g.setAttribute(name,new T.Float32BufferAttribute(gs.flatMap(v=>Array.from(v.attributes[name].array)),name==='uv'?2:3));for(const v of gs)v.dispose();return g;};
  for(const [x,z,h] of [[0,0,.5],[.37,.19,.35],[-.35,.1,.43]]){
   groups[0].push(at(cyl(.018,.025,h,4,1,1),x,h/2,z));
   for(let i=0;i<3;i++)groups[0].push(at(leaf(.38,.1,.2,i*TAU/3),x,.02,z));
   for(let i=0;i<5;i++){const a=i*TAU/5;groups[1].push(crown(x+Math.sin(a)*.115,h,z+Math.cos(a)*.115,.11,.035,.11));}
   groups[2].push(crown(x,h+.025,z,.075,.045,.075));
  }
  return groups.map((gs,slot)=>part(merge(gs),slot,{double:true,nonsolid:true}));
 }},
 waker_tree:{label:'Coast · broad-crowned tree',slots:['ww_timber','ww_canopy'],build:seed=>[
  part(tube([[0,0,0],[-.12,1.1,.08],[.1,2.3,0],[.25,3.4,-.1]],.24)),
  ...[-1,1].map(s=>part(tube([[0,1.7,0],[s*.65,2.6,.12],[s*1.05,3,.15]],.12))),
  part(crown(-.9,3.4,0,1.5,.85,1.3),1),part(crown(.8,3.7,.1,1.7,1,1.4),1),part(crown(.1,4.25,-.2,1.4,.9,1.3),1),
 ]},
 waker_palm:{label:'Coast · curved palm',slots:['ww_timber','ww_frond'],build:seed=>[
  part(tube([[0,0,0],[.05,1.4,0],[.3,3,.05],[.75,4.5,0]],.19)),
  ...Array.from({length:7},(_,i)=>part(at(leaf(2.8,.42,.7,TAU*i/7),.75,4.4,0),1,{double:true,nonsolid:true})),
  ...[-1,1].map(s=>part(crown(.75+s*.19,4.35,.16,.19,.24,.18),0))
 ]},
 waker_house:{label:'Coast · harbour cottage',slots:['ww_plaster','ww_roof','ww_timber','ww_border',trimColor,{material:'flatcolor',colorA:[.16,.41,.50]}],build:()=>[
  part(at(box(4,2.7,3.7,4),0,1.35,0)),part(gable(2,2.7,1.75,1.85,false)),part(gable(2,2.7,1.75,-1.85,true)),
  part(roof(2.65,2.35,2.65,1.85),1,{double:true}),
  ...[-1,1].flatMap(s=>[part(at(box(.15,2.8,.18),s*1.96,1.4,1.86),2),part(at(box(.15,2.8,.18),s*1.96,1.4,-1.86),2)]),
  part(at(box(4.1,.38,3.8,4,.38),0,.3,0),3),
  part(at(box(.95,1.95,.13,1,2),0,1,1.91),4),part(at(box(1.25,.14,.22),0,2.02,1.95),2),
  ...[-1,1].flatMap(s=>[part(at(box(.74,.84,.12),s*1.25,1.52,1.9),5),part(at(box(.92,.12,.2),s*1.25,1.06,1.96),2),part(at(box(.07,.84,.17),s*1.25,1.52,1.98),2)]),
  part(at(box(1.5,.18,.8),0,.09,2.12),2),
 ]},
 waker_lookout:{label:'Coast · wind lookout',slots:['ww_plaster','ww_roof','ww_timber','ww_border',trimColor,'ww_sail'],build:()=>[
  part(at(cyl(1.3,1.8,6.3,12,3,2),0,3.15,0)),part(at(cyl(1.85,1.85,.7,12,4,.7),0,.5,0),3),
  part(at(cyl(2.05,2.05,.3,12,3,1),0,5.1,0),2),
  ...Array.from({length:8},(_,i)=>part(at(box(.11,1.3,.11),Math.sin(i*TAU/8)*1.8,5.85,Math.cos(i*TAU/8)*1.8),2)),
  part(at(cyl(2,2,.09,12,2,1,true),0,6.4,0),4),
  part(at(cyl(.03,2.4,2,12,3,2),0,7.45,0),1),part(at(box(.1,2.3,.1),0,9.1,0),2),
  part(at(card(1.5,.8),.75,9.55,0),5,{double:true,nonsolid:true}),
  part(at(box(.85,1.8,.1),0,.9,1.75),4),
 ]},
 waker_boat:{label:'Coast · painted sailboat',slots:['ww_timber','ww_sail','ww_border'],build:()=>{
  const shape=new T.Shape();shape.moveTo(0,2.3);shape.bezierCurveTo(-1.4,1.6,-1.3,-1.7,0,-2.2);shape.bezierCurveTo(1.3,-1.7,1.4,1.6,0,2.3);
  const hull=new T.ExtrudeGeometry(shape,{depth:.65,bevelEnabled:true,bevelSegments:2,steps:1,bevelSize:.18,bevelThickness:.16,curveSegments:8}).toNonIndexed();hull.rotateX(Math.PI/2);hull.translate(0,.6,0);mapWorld(hull,3);
  const sail=new T.BufferGeometry();sail.setAttribute('position',new T.Float32BufferAttribute([.12,1.2,0,2,1.5,.15,.12,4.5,0],3));sail.setAttribute('uv',new T.Float32BufferAttribute([0,0,1,0,0,1],2));sail.computeVertexNormals();
  return[part(hull),part(at(box(.12,4.3,.12),0,2.3,0)),part(sail,1,{double:true}),part(at(box(2.1,.1,.1),1.0,1.35,0)),part(at(box(.11,.13,3),0,.7,0),2)];
 }},
 waker_jar:{label:'Coast · painted harbour jar',slots:['ww_border','ww_timber'],build:()=>{
  const g=new T.LatheGeometry([[0,0],[.35,.02],[.55,.25],[.6,.7],[.36,1],[.31,1.13],[.37,1.18],[.37,1.28],[.26,1.28],[.24,1.14],[0,1.12]].map(p=>new T.Vector2(...p)),12).toNonIndexed();return[part(g)];
 }},
});
