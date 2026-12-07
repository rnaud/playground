// Gullwind Coast: an authored, traversable island composition, not a terrain seed.
import * as T from 'three';
import {box,at,mapWorld} from './assets.js';
import './waker-models.js';
const flat=c=>({material:'flatcolor',colorA:c});
const COAST=[[-24,12],[-26,1],[-22,-12],[-12,-20],[0,-24],[12,-22],[24,-13],[28,0],[22,14],[10,21],[-5,23],[-17,20]];
const UPLAND=[[-21,-5],[-18,-14],[-8,-20],[3,-19],[10,-13],[10,-8],[3,-5],[-8,-3]];
function contour(points){const curve=new T.CatmullRomCurve3(points.map(([x,z])=>new T.Vector3(x,0,z)),true,'catmullrom',.25);return curve.getPoints(points.length*4).slice(0,-1).map(p=>[p.x,p.z]);}
function face(points,y,repeat=8){const shape=new T.Shape(points.map(([x,z])=>new T.Vector2(x,-z))),g=new T.ShapeGeometry(shape).toNonIndexed();g.rotateX(-Math.PI/2);g.translate(0,y,0);return mapWorld(g,repeat);}
function walls(points,top,bottom,spread=1){const P=[],U=[];let run=0;for(let i=0;i<points.length;i++){const a=points[i],b=points[(i+1)%points.length],len=Math.hypot(b[0]-a[0],b[1]-a[1]),v=[[a[0],top,a[1]],[b[0],top,b[1]],[a[0]*spread,bottom,a[1]*spread],[b[0]*spread,bottom,b[1]*spread]];for(const k of [0,1,2,1,3,2]){P.push(...v[k]);U.push((run+(k%2?len:0))/9,k<2?1:0);}run+=len;}const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.setAttribute('uv',new T.Float32BufferAttribute(U,2));g.computeVertexNormals();return g;}
function ribbon(points,width){
 // Shared mitered vertices close bends without overlapping triangles or holes.
 const P=[],U=[],I=[];let run=0;
 for(let i=0;i<points.length;i++){
  const a=points[Math.max(0,i-1)],p=points[i],b=points[Math.min(points.length-1,i+1)],dx=b[0]-a[0],dz=b[2]-a[2],len=Math.hypot(dx,dz),nx=-dz/len,nz=dx/len;
  const edge=i?[(p[0]-a[0]),(p[2]-a[2])]:[(b[0]-p[0]),(b[2]-p[2])],el=Math.hypot(...edge),miter=width/2/Math.max(.6,Math.abs(nx*(-edge[1]/el)+nz*edge[0]/el));
  if(i)run+=Math.hypot(p[0]-a[0],p[2]-a[2]);
  for(const side of [1,-1]){P.push(p[0]+side*nx*miter,p[1],p[2]+side*nz*miter);U.push(side===1?0:1,run/7);}
  if(i){const k=(i-1)*2;I.push(k,k+2,k+1,k+1,k+2,k+3);}
 }
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.setAttribute('uv',new T.Float32BufferAttribute(U,2));g.setIndex(I);g.computeVertexNormals();return g.toNonIndexed();
}
function softPath(points,width){const c=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)),false,'catmullrom',.2);return ribbon(c.getPoints(points.length*8).map(p=>p.toArray()),width);}
function grassLip(points,y,spread=.04,height=6){
 const P=[],UV=[];
 for(let i=0;i<points.length;i++){
  const a=points[i],b=points[(i+1)%points.length],d=.25+.2*(.5+.5*Math.sin(i*2.7)),v=[[a[0],y,a[1]],[b[0],y,b[1]],[a[0],y-d,a[1]],[b[0],y-.22,b[1]]];
  for(const k of [0,1,2,1,3,2]){const [x,yy,z]=v[k],s=1.001+spread*(y-yy)/height;P.push(x*s,yy,z*s);UV.push(k%2,k<2?1:0);}
 }
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.setAttribute('uv',new T.Float32BufferAttribute(UV,2));g.computeVertexNormals();return g;
}
export const COAST_ROUTE=[[0,1.6,14],[0,1.6,7],[9,1.6,5],[19,1.6,0],[20,4.4,-8],[15,7.6,-14],[7,7.6,-14],[-1,7.6,-9]];
export const COAST_DEF={label:'Gullwind Coast · Wind Waker art study',style:'ww',hero:'wayfarer',sky:0x59b7d6,fog:[100,280],view:[[52,48,72],[0,3,0]],spawn:[0,15,0],light:{sun:[1,1,.9],shade:[.4,.5,.6]},build(w){
 const coast=contour(COAST),beach=coast.map(([x,z])=>[x*1.12,z*1.12]),high=contour(UPLAND);
 w.add(face(beach,.25),'sand');w.add(walls(beach,.25,-3,1.06),'ww_cliff');
 w.add(face(coast,1.6),'ww_meadow');w.add(walls(coast,1.6,.24,1.025),'ww_cliff');
 w.add(face(high,7.6),'ww_meadow');w.add(walls(high,7.6,1.6,1.04),'ww_cliff');
 w.add(softPath(COAST_ROUTE.slice(0,4).map(([x,y,z])=>[x,y+.025,z]),2.7),'sand',{nonsolid:true});
 for(const branch of [[[0,1.63,7],[-4,1.63,7],[-8.5,1.63,6]],[[4,1.63,6],[6,1.63,4],[6.1,1.63,1.3]],[[0,1.63,13],[-5,1.63,14],[-12.2,1.63,13.8]]])w.add(softPath(branch,1.7),'sand',{nonsolid:true});
 w.add(grassLip(high,7.61),'ww_meadow',{nonsolid:true});w.add(grassLip(coast,1.61,.025,1.36),'ww_meadow',{nonsolid:true});
 // A continuous 3.4 m-wide graded path; its flat final span meets the upper land.
 w.add(ribbon(COAST_ROUTE.slice(3).map(([x,y,z])=>[x,y+.025,z]),3.4),'sand');
 for(let i=4;i<COAST_ROUTE.length;i++){const a=COAST_ROUTE[i-1],b=COAST_ROUTE[i],dx=b[0]-a[0],dz=b[2]-a[2],len=Math.hypot(dx,dz),nx=-dz/len*1.7,nz=dx/len*1.7;
  for(const side of [-1,1]){const P=[a[0]+side*nx,a[1],a[2]+side*nz,b[0]+side*nx,b[1],b[2]+side*nz,a[0]+side*nx,1.6,a[2]+side*nz,b[0]+side*nx,1.6,b[2]+side*nz],g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.setIndex(side>0?[0,2,1,1,2,3]:[0,1,2,1,3,2]);g.computeVertexNormals();g.setAttribute('uv',new T.Float32BufferAttribute([0,1,len/8,1,0,0,len/8,0],2));w.add(g.toNonIndexed(),'ww_cliff',{nonsolid:true});}}
 w.add(ribbon([[2,1.6,20],[2,.3,27]],3.2),'sand');
 w.water(0,-.3,0,1200,1200,60);w.add(at(box(150,.15,150),0,-4,0),'sand');
 const foam=beach.map(([x,z])=>[x*1.015,-.23,z*1.015]);foam.push(foam[0]);w.add(ribbon(foam,.36),flat([.92,.98,.88]),{nonsolid:true});
 w.sky({material:'skyline',w:256,h:128});
 w.put('waker_house',-9,1.6,3,.18,1.2);w.put('waker_house',7,1.6,-1,-.38,1.05);w.put('waker_house',-13,1.6,12,.4,.85);
 w.put('waker_lookout',-5,7.6,-12,0,1.15);
 for(const [x,z] of [[-6,4],[-6.7,3.4],[-11.3,6],[-12,6.7],[9,1],[9.6,1.4],[-11.5,15.5],[-10.7,15.8],[-3,9],[-3.6,9.4],[12,7],[12.7,6.5],[-16,-8],[-15.3,-7.5],[2,-16],[2.7,-15.5]])w.put('waker_flowers',x,z<-4?7.6:1.6,z,x,1.1);
 for(const [x,z,s] of [[-18,1,1.25],[-19,13,1.2],[16,11,1.1],[13,16,1],[-15,-9,1.1],[-9,-17,1.15],[4,-15,1]])w.put('waker_tree',x,z<-4?7.6:1.6,z,x*.2,s);
 for(const [x,z,s] of [[-24,7,1],[-16,23,1.15],[17,20,1.15],[26,2,1],[-26,-1,.9]])w.put('waker_palm',x,.25,z,z*.3,s);
 for(const [x,z] of [[-6,6],[8,3],[-15,13.6],[6,-2],[-7,-9]])w.put('waker_jar',x,z<-4?7.6:1.6,z,0,.7);
 // Harbour: a low dock, posts, and an original boat silhouette at the beach.
 w.add(at(box(3.3,.22,9,3),2,.45,30),'ww_timber');
 for(const z of [26.5,30,33.5])for(const x of [.3,3.7])w.add(at(box(.22,1.5,.22),x,.2,z),'ww_timber');
 w.put('waker_boat',7,0,29,-.25,1.2);
 w.npc('matron',-5,1.6,5,.3,{roam:1.1,social:true,personality:'sunny',personName:'Mira',say:'Follow the sandy path up to the wind lookout. The harbour is just behind you.'});
 w.npc('wayfarer',4,1.6,8,-.8,{roam:1,social:true,personality:'shy',personName:'Finn',say:'The sailboat is moored at the little jetty. The white surf traces the beach.'},{0:{material:'ww_sail'},1:flat([.55,.26,.18])});
 w.npc('sage',-8,7.6,-10,1,{roam:.8,social:true,personality:'thoughtful',personName:'Rowan',say:'From here you can see the whole route home.'},{0:flat([.68,.35,.22])});
 for(const [x,y,z] of [[0,1.6,10],[5,1.6,6],[13,1.6,3],[19.5,3,-4],[17.5,6,-11],[9,7.6,-14],[-3,7.6,-9],[-11,1.6,8],[2,.55,32],[-16,.25,24],[23,1.6,6]])w.gem(x,y+.7,z);
 w.npc('skipper',2,1.6,5,.3,{roam:.7,social:true,personality:'sunny',personName:'Pip',say:'A good day for a walk. Wave hello — we will wave back.'},{0:flat([.64,.35,.27])});
 w.npc('harbor_gran',-7.5,1.6,8,-.5,{roam:.8,social:true,personality:'thoughtful',personName:'Ash',say:'I was wondering where that path leads. Up to the lookout, perhaps?'},{0:flat([.38,.55,.32])});
 w.npc('shipwright',-6,1.6,11,1,{roam:.65,social:true,personality:'sunny',personName:'Bram',say:'I am patching the boats today. Come down to the jetty later.'});
 w.npc('wayfarer',6.5,1.6,8,-.8,{roam:.6,social:true,personality:'thoughtful',personName:'Kit',say:'Finn and I are planning a walk up the hill.'});
 w.flock('bird',0,1.6,9,3,4);w.flock('butterfly',-16,1.6,5,4,2);
 // Distant landforms give the horizon scale without a rectangular enclosing wall.
 for(const [x,z,scale] of [[-95,-100,1.1],[95,-90,.8],[-110,50,.55]]){const pts=contour([[-11,-7],[0,-13],[14,-4],[10,9],[-7,11]]).map(([a,b])=>[x+a*scale,z+b*scale]);w.add(face(pts,8*scale),'ww_meadow',{nonsolid:true});w.add(walls(pts,8*scale,-2),'ww_cliff',{nonsolid:true});}
}};
