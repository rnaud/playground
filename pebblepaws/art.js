'use strict';
// All artwork is drawn on a low-resolution pixel grid.
const {sin,cos,PI,round,floor,abs,min,max,hypot}=Math;
const clamp=(v,a,b)=>max(a,min(b,v));
const ink='#251827', cream='#fff6cf';
let ctx;
function buffer(w,h){
  const c=document.createElement('canvas');
  c.width=w; c.height=h;
  return c;
}
function paint(c,draw){
  const old=ctx;
  ctx=c.getContext('2d');
  ctx.imageSmoothingEnabled=false;
  ctx.save(); draw(); ctx.restore();
  ctx=old;
  return c;
}
function seed(n){
  return (a=1)=>{
    n=(Math.imul(1664525,n)+1013904223)>>>0;
    return n/4294967296*a;
  };
}
function box(x,y,w,h,color){
  ctx.fillStyle=color; ctx.fillRect(round(x),round(y),round(w),round(h));
}
function oval(x,y,w,h,c){
  for(let i=-h;i<=h;i++){
    const r=floor(w*Math.sqrt(1-i*i/(h+.2)**2));
    box(x-r,y+i,r*2+1,1,c);
  }
}
function line(x,y,x1,y1,c,w=1){
  const steps=max(1,Math.ceil(max(abs(x1-x),abs(y1-y))));
  for(let i=0;i<=steps;i++)box(x+(x1-x)*i/steps,y+(y1-y)*i/steps,w,w,c);
}
function light(x,y,r,color){
  const g=ctx.createRadialGradient(x,y,0,x,y,r);
  g.addColorStop(0,color); g.addColorStop(1,color.slice(0,7)+'00');
  box(x-r,y-r,r*2,r*2,g);
}
function sprite(x,y,rows,palette){
  rows.forEach((row,j)=>{
    for(let i=0;i<row.length;i++)if(palette[row[i]])box(x+i,y+j,1,1,palette[row[i]]);
  });
}
function star(x,y,r,c){
  box(x,y-r,1,r*2+1,c); box(x-r,y,r*2+1,1,c);
  if(r>=3)box(x-1,y-1,3,3,c);
}

function lantern(x,y){
  box(x-3,y-5,7,10,ink);box(x-4,y-4,9,1,ink);box(x,y-8,1,4,ink);
  box(x-2,y-3,5,6,'#ff8d2e');box(x-1,y-2,3,4,'#fff8a2');light(x,y,13,'#ff922478');
}
// The cat's head, feet, tail and pick are independently posed.
const fur={k:ink,b:'#83353a',o:'#dc622e',g:'#ff9d35',y:'#ffd574',w:cream,
  p:'#ff8b77',t:'#125161',a:'#17b8a2',l:'#76f8bf',m:'#66738a',s:'#c6e8df'};
const head=[
 '..kk..........kk..',
 '.kyykk......kkyyk.',
 '.kgpogkkkkkkgopgk.',
 '.kokywwyyyyyygkok.',
 '.kkyyyyyykkkgggkk.',
 '.kgyygggkswwkggok.',
 '.kbbbbbbkswwkbbbk.',
 'kgyyyyyyykkkyyyyyk',
 '.koygggggggggggok.',
 '.kgoykkggggggkkgk.',
 '.kgywkkwwggwwkkwk.',
 'kogywkkwwwbbwwwwk.',
 'koywppwwwbwwbwppwk',
 '.kkywwwwwwwwwwwkk.',
 '...kkkywwwwwykk...'];
function cat(x,y,time,face,walking,swing,angle){
  const bob=walking?round(sin(time*27)):floor(sin(time*3)*.65);
  const step=walking?round(2*sin(time*14)):0;
  ctx.save();ctx.translate(round(x),round(y));ctx.scale(face,1);
  for(const s of [-1,1]){
    const k=s*3+step*s;
    box(k-2,-4,5,4,ink);box(k-1,-3,3,2,fur.o);box(k,-2,2,1,cream);
  }
  ctx.translate(0,bob);
  const ty=round(1.5*sin(time*5));
  for(const [c,w] of [[ink,5],[fur.g,3]]){
    const a=floor(w/2);
    line(-4-a,-5-a,-10-a,-5-a,c,w);line(-10-a,-5-a,-13-a,ty-10-a,c,w);
  }
  box(-14,ty-11,3,2,cream);box(-12,-7,2,2,fur.o);
  sprite(-9,-11,[
    '..kkkkkkkkkkkk',
    '.kgykaaallllak',
    'kgboktaaaaaatk',
    'koggkttttaattk',
    'kbyykmmkwwgokk',
    'kgggksmmwwgmk',
    'koookmyymmymk',
    '.kkkkommmmmmk',
    '.....kkkkkkkk'],fur);
  sprite(-9,-24,head,fur);
  if(time%4.7>4.55){
    for(const i of [-4,4]){box(i,-15,2,3,cream);box(i,-14,2,1,ink)}
  }
  light(2,-18,9,'#ffe47454');box(1,-19,2,2,'#ffffe8');
  const a=swing===null?-.86:angle+swing;
  const dx=cos(a),dy=sin(a),px=3+dx*17,py=-9+dy*17;
  line(4,-9,px-1,py-1,ink,3);line(5,-8,px,py,'#ee9853');
  for(let i=-7;i<=7;i++){
    const u=px-dy*i-dx*i*i*.072,v=py+dx*i-dy*i*i*.072;
    const w=abs(i)>5?1:2;
    box(u-w,v-w,w*2+1,w*2+1,ink);
  }
  for(let i=-6;i<=6;i++){
    const u=px-dy*i-dx*i*i*.072,v=py+dx*i-dy*i*i*.072;
    const w=abs(i)>4?0:1;
    box(u-w,v-w,w*2+1,w*2+1,fur.m);box(u+dx*w,v+dy*w,1,1,'#ffffff');
    if(w)box(u,v,1,1,fur.s);
  }
  oval(5,-8,3,3,ink);oval(5,-8,2,2,fur.g);box(5,-9,3,2,cream);
  ctx.restore();
}

const crystals=[
  ['#ffad24','#bc4924','#ff9226','#ffde40','#fffeba'],
  ['#12ebcb','#155181','#149ba9','#5affdc','#dbffea'],
  ['#ff477d','#832b61','#ea4885','#ff93b0','#fff3ce'],
  ['#b88aff','#603784','#8651d5','#df92fc','#fff4ff']
];
function gem(x,y,k,s=1){
  const p=crystals[k];
  ctx.save();ctx.translate(round(x),round(y));ctx.scale(s,s);
  sprite(-5,-6,[
    '....kkk....',
    '...khhwk...',
    '..khhhlwk..',
    '.khhhhlwwk.',
    'khhhhlmmmmk',
    'kwwllmmmdmk',
    'klwlmmmdmdk',
    '.klwmmdmdk.',
    '..klwmddk..',
    '...klwdk...',
    '....klk....',
    '.....k.....'
  ],{k:ink,d:p[1],m:p[2],l:p[3],h:p[4],w:p[3]});
  ctx.restore();
}
// Ore is a handful of facets set into the wall rather than a floating pickup.
function cluster(x,y,k,t){
  const p=crystals[k],pulse=sin(t*4+x);
  const r=seed(x*5741+y*8373);
  light(x,y,19+pulse,p[0]+'56');
  for(let i=0;i<8;i++){
    const a=x+round(r(12)-6),b=y+round(r(9)-4);
    box(a-1,b,4,3,p[1]);box(a,b,3,2,p[2]);
    box(a,b,1,1,p[3]);
  }
  oval(x,y,4,4,p[1]);oval(x,y-1,4,3,p[2]);
  box(x-3,y-2,5,4,p[3]);box(x-2,y-3,4,2,p[4]);box(x+1,y-1,2,2,p[4]);
  if(pulse>.55)star(x-3,y-3,pulse>.86?2:1,cream);
}
function chest(x,y){
  sprite(x-10,y-8,[
    '...kkkkkkkkkkkkkkk...',
    '..kyyyywwwwyyyyyyyk..',
    '.kyggoooooooooggggyk.',
    'kyygbroooooooobbygyyk',
    'kyggbrrrrrrrrrbbyggyk',
    'kyggbbbbbbbbbbbbyggyk',
    'kyyyggggyyyyyggggyyyk',
    'kkkkkkkkywwwykkkkkkkk',
    'kyggbbbkygkgykbbbggyk',
    'kyggboookygykooobggyk',
    'kyggbrrrkkkkkrrrbggyk',
    'kyggbrrrrrrrrrrrbggyk',
    'kyggbbbbbbbbbbbbbggyk',
    'kyyyyyyyyyyyyyyyyyyyk',
    'kgooooooooooooooooogk',
    '.kkkkkkkkkkkkkkkkkkk.'
  ],{k:ink,b:'#702a30',r:'#b73a2a',o:'#ef6a30',g:'#ffad2b',y:'#ffde61',w:cream});
}
// Five-column bitmap lettering
const glyphs={
 A:[14,17,17,31,17,17,17],B:[30,17,17,30,17,17,30],C:[15,16,16,16,16,16,15],
 D:[30,17,17,17,17,17,30],E:[31,16,16,30,16,16,31],F:[31,16,16,30,16,16,16],
 G:[15,16,16,23,17,17,15],H:[17,17,17,31,17,17,17],I:[14,4,4,4,4,4,14],
 J:[7,2,2,2,2,18,12],K:[17,18,20,24,20,18,17],L:[16,16,16,16,16,16,31],
 M:[17,27,21,21,17,17,17],N:[17,25,25,21,19,19,17],O:[14,17,17,17,17,17,14],
 P:[30,17,17,30,16,16,16],Q:[14,17,17,17,21,18,13],R:[30,17,17,30,20,18,17],
 S:[15,16,16,14,1,1,30],T:[31,4,4,4,4,4,4],U:[17,17,17,17,17,17,14],
 V:[17,17,17,17,17,10,4],W:[17,17,17,21,21,21,10],X:[17,17,10,4,10,17,17],
 Y:[17,17,10,4,4,4,4],Z:[31,1,2,4,8,16,31],
 0:[14,17,17,17,17,17,14],1:[4,12,4,4,4,4,14],2:[14,17,1,2,4,8,31],
 3:[30,1,1,14,1,1,30],4:[2,6,10,18,31,2,2],5:[31,16,16,30,1,1,30],
 6:[14,16,16,30,17,17,14],7:[31,1,2,2,4,4,4],8:[14,17,17,14,17,17,14],
 9:[14,17,17,15,1,1,14],m:[0,0,26,21,21,21,21],'+':[0,4,4,31,4,4,0],
 '&':[12,18,20,8,21,18,13],'?':[14,17,1,2,4,0,4],'.':[0,0,0,0,0,6,6]
};
function letters(str,x,y,color=cream){
  for(let l of String(str)){
    glyphs[l]?.forEach((n,j)=>{
      for(let i=0;i<5;i++)if(n&(16>>i))box(x+i,y+j,1,1,color);
    });
    x+=6;
  }
}
function badge(c,w,h,scale,draw){
  c.width=w;c.height=h;
  c.style.width=round(w*scale)+'px';c.style.height=round(h*scale)+'px';
  paint(c,draw);
}
