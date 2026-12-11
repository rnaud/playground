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
function gradient(y,h,colors){
  const g=ctx.createLinearGradient(0,y,0,y+h);
  colors.forEach((c,i)=>g.addColorStop(i/(colors.length-1),c));
  return g;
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

function pine(x,y,h,c,r){
  const w=h*(.12+r(.1));
  box(x,y-h,1,h,c);
  for(let i=0;i<h*.92;i++){
    const k=w*(i/h*.8+.17)*(1-(i%max(3,floor(h/6)))/h*2);
    box(x-k*r(1.4),y-h+i,k*(.8+r(1.4))+1,1,c);
  }
}
function leaves(x,y,w,h,p,r){
  oval(x,y,w,h,p[0]);
  for(let i=0;i<w*1.5;i++){
    const a=r(2*PI), dx=cos(a)*w, dy=sin(a)*h;
    oval(x+dx,y+dy,2+floor(r(5)),2+floor(r(4)),p[0]);
  }
  for(let i=0;i<w*1.9;i++){
    const dx=r(2)-1,dy=r(1.4)-1;
    const X=x+dx*w,Y=y+dy*h*Math.sqrt(1-dx*dx);
    const c=p[1+floor(r(2))];
    box(X,Y,2+r(5),2,c); box(X+2,Y-1,3,1,c);
    if(r()<.5)box(X+r(3),Y-2,2,1,p[3]);
  }
}
function tree(x,base,s,w,h,r){
  const bark=['#292039','#42293a','#5b343d','#824544','#b66546'];
  for(let i=0;i<h;i++){
    const X=x+s*(sin(i/28)*4-i*.09),R=w*(.58+.3*i/h+.43*Math.exp(-i/9));
    box(X-R,base-i,2*R,1,bark[0]);
    for(let k=1;k<5;k++){
      const l=R*(1-k*.185+sin(i/21+k*19)*.19+r(.1));
      box(X+s*(R-(s>0?l:0)),base-i,l,1,bark[k]);
    }
  }
  for(let i=0;i<14;i++){
    const Y=base-h+r(.65*h),X=x-s*w*.4,F=x+s*(w+r(17));
    line(X,Y,F,Y-24,bark[1],4);line(F,Y-24,F+s*10,Y-27,bark[1],2);
    if(i%2===0)leaves(F+s*8,Y-30,13,7,nearLeaf,r);
  }
}
const nearLeaf=['#173841','#19514b','#2b6851','#599252'];
const sunLeaf=['#235249','#398050','#68a747','#b0ca53'];
function bough(x,y,w,r){
  const p=['#142d39','#154143','#1c5547','#38754b'];
  for(let i=0;i<w/6;i++){
    const a=x+r(w*2)-w, len=r(35);
    box(a,y,1,len,p[1]);
    for(let j=0;j<len;j+=4){
      const s=r()<.5?-1:1;
      box(a+s-1,y+j,3,2,p[2]); box(a+2*s,y+j+2,1,1,p[3]);
    }
  }
  leaves(x,y,w,12,nearLeaf,r);
  leaves(x,y-10,w+5,17,p,r);
  leaves(x,y-21,w+5,18,['#112738','#153441','#173b44','#215047'],r);
}
// A woodland clearing, composed around the available aspect ratio.
function landscape(W,H){
  return paint(buffer(W,H),()=>{
    const r=seed(9823), mid=floor(W/2);
    box(0,0,W,H,gradient(0,H,['#70c3c2','#fbe39a','#ffbf79','#eba473']));
    const sy=round(H*.435);
    light(mid,sy,H*.54,'#fff5a2ee'); oval(mid,sy,14,14,'#fffcca');
    for(let i=0;i<W/15;i++){
      let x=r(W), y=r(H*.48)+H*.08;
      for(let j=0;j<6;j++)box(x+r(21),y+r(6),r(19)+3,1+r(2),'#fff4c092');
    }
    const layers=['#edab79','#d78e72','#a46a6a','#63566a','#365264','#214754'];
    layers.forEach((c,i)=>{
      let slope=0;
      for(let x=0;x<W;x++){
        slope=slope*.93+r(2)-1;
        const d=abs(x-mid), y=round(H*(.67+i*.062)-min(H*.27,d*.29)+sin(x/23+i*2)*6+sin(x/11+i)*3+slope);
        box(x,y,1,H-y,c);
        if(i>=1&&r()<.32)pine(x,y+4,round(5+r(i*4)+min(1,d/95)*i*4),c,r);
      }
    });
    light(mid,sy+24,H*.39,'#ffdc8166');
    for(const s of [-1,1]){
      const a=mid+s*min(mid-4,150);
      for(let j=0;j<max(2,mid/45);j++){
        const x=a+s*(j*58+r(14));
        tree(x,H,-s,14+floor(r(12)),H+10,r);
        leaves(x,H-42,32,18,nearLeaf,r);
        bough(x,H*.25+r(14),36,r);
        bough(x-s*29,H*.1+r(9),30,r);
      }
      for(let j=0;j<mid-15;j+=34)bough(mid+s*(mid-j),-7+r(11),24,r);
    }
    for(let x=0;x<W+12;x+=14)leaves(x,H-r(11),16,6,x%3===0?sunLeaf:nearLeaf,r);
    for(let i=0;i<5;i++){
      const x=mid+r(125)-48;
      for(let j=0;j<90;j++)box(x-j*.56,j+sy-24,2+i*2,1,'#fff5940c');
    }
  });
}
function cottage(x,y,r){
  ctx.save();ctx.translate(x,y);
  // cedar posts, boards and stone foundation
  box(-31,-39,63,39,ink);box(-29,-36,58,34,'#b3613d');
  for(let j=-34;j<-3;j+=5){
    box(-29,j,57,2,'#713942'); box(-29,j+2,57,1,'#e48949');
    box(-29+r(43),j+3,9,1,'#904437');
  }
  for(const i of [-29,23]){
    box(i,-35,6,34,'#482537');box(i+1,-33,2,32,'#884340');box(i+4,-34,1,34,'#bc6339');
  }
  for(let i=-31;i<31;i+=8){
    box(i,-4,7,4,'#634052');box(i+1,-4,5,1,'#a86556');
  }
  box(9,-62,10,24,ink);box(10,-61,7,23,'#88434a');
  for(let i=-59;i<-40;i+=4)box(11+r(3),i,4,2,'#bc6551');
  box(8,-63,12,5,ink); box(9,-62,10,2,'#cc7451');
  // Overlapping terracotta shingles
  for(let j=0;j<28;j++){
    const w=9+j*1.08;
    box(-w-2,j-57,w*2+4,4,ink);
    box(-w,j-57,w*2,2,'#823347');
    for(let i=0;i<w*2-2;i+=6){
      box(-w+i,j-57,5,1,['#ffab50','#ed6940','#ce4540','#ab3540','#722a40'][j%5]);
    }
  }
  for(const s of [-1,1]){
    line(-8,-60,s*30-8,-29,ink,5);
    line(-8,-59,s*30-8,-29,'#ffac55',2);
  }
  for(let i=0;i<23;i++)box(-6-i,-54+i,i*2,1,i%4?'#9d4938':'#62313a');
  oval(-6,-39,7,7,ink);oval(-6,-39,5,5,'#ff9a36');oval(-6,-39,4,4,'#ffed77');
  box(-6,-45,1,12,'#863b32');box(-12,-39,12,1,'#863b32');
  oval(-6,-17,10,10,ink);box(-16,-17,21,17,ink);
  oval(-6,-17,8,8,'#e88842');box(-14,-17,17,15,'#d67737');
  for(let i=-13;i<3;i+=4)box(i,-18,3,16,'#813c35');
  box(-12,-17,13,2,'#542938');box(-12,-6,13,2,'#542938');box(-2,-11,2,2,'#ffdf6b');
  box(-17,-2,23,2,'#de9556');
  box(8,-23,14,16,ink);box(10,-21,10,11,'#ff9831');box(10,-20,10,7,'#fff180');
  box(14,-21,2,11,'#9c442d');box(10,-16,10,1,'#9c442d');box(7,-9,15,1,'#f49a49');
  light(15,-16,18,'#ff9a304b');light(-6,-40,15,'#ffae333f');
  lantern(-22,-18);
  ctx.restore();
}
function lantern(x,y){
  box(x-3,y-5,7,10,ink);box(x-4,y-4,9,1,ink);box(x,y-8,1,4,ink);
  box(x-2,y-3,5,6,'#ff8d2e');box(x-1,y-2,3,4,'#fff8a2');light(x,y,13,'#ff922478');
}
function sign(x){
  box(x-2,-25,6,26,ink);box(x-1,-24,3,24,'#aa5839');
  box(x-10,-24,22,16,ink);box(x-9,-23,20,13,'#9c4c37');
  box(x-9,-23,20,2,'#fda84d');box(x-9,-20,20,4,'#ce7437');
  box(x-9,-15,20,4,'#b66035');
  box(x-8,-16,1,1,ink);box(x+9,-16,1,1,ink);
  for(let i=0;i<5;i++)box(x-4+i,-17+i,10-i*2,1,cream);
  box(x-1,-21,4,5,cream);
}
function mushroom(x,y,s){
  box(x-2,y-s,5,s,ink);box(x-1,y-s,3,s,'#ffdda1');
  oval(x,y-s,s,round(s*.65),ink);oval(x,y-s-1,s-1,round(s*.65)-1,'#dd3c39');
  box(x-s+2,y-s-2,s-1,2,'#ff7445');box(x-2,y-s-2,2,2,cream);box(x+2,y-s,2,1,cream);
}
function grove(x,y,w){
  const r=seed(723);
  return paint(buffer(w,90),()=>{
    ctx.translate(-x,90);
    for(let j=-300;j<320;j+=14){
      box(j,-12,4,12,ink);box(j+1,-11,2,11,'#c2773f');
      box(j,-9,14,4,ink);box(j,-8,14,2,'#8a483a');
    }
    cottage(y,0,r);
    sign(42);
    for(let i=x;i<x+w;i+=2){
      if(abs(i)<21||abs(i-y+6)<13)continue;
      if(r()<.11)leaves(i,0,7,3,sunLeaf,r);
      line(i,0,i+r(6)-3,-r(9),'#62882e',2);
      if(r()<.24){
        let h=-r(7)-4;
        box(i,h,1,-h,'#7dad40');
        oval(i,h,2,1,r()<.6?'#fff4ad':'#ffa229');box(i,h,1,1,'#e66632');
      }
    }
    for(const i of [67,-35,y-36,155,-156]){
      mushroom(i,-1,6);mushroom(i+8,0,4);
    }
  });
}

// The cat's head, feet, tail and pick are independently posed.
const fur={k:ink,b:'#83353a',o:'#dc622e',g:'#ff9d35',y:'#ffd574',w:cream,
  p:'#ff8b77',t:'#125161',a:'#17b8a2',l:'#76f8bf',m:'#66738a',s:'#c6e8df'};
const head=[
'...kkk..........kkk...',
'..kyygkk......kkgyyk..',
'..kypogkkkkkkkkgopyk..',
'..kgpkyyyyyyygyykpgk..',
'..kokywwyyyyyygggkok..',
'..kkywyyyyyykkkgggkk..',
'..kgyyyggggkmswkgggk..',
'..kogggggggkswwkggok..',
'.kkbbbbbbbbkssskbbbkk.',
'kgyyyyyyyyyykkkyyyyygk',
'kbooooooogoooooooobbkk',
'.kkgygggggggyyyyyygk..',
'.koggggkkgggggggkkgk..',
'.kogywwkkwwgggwwkkwk..',
'kkbywwwkkwwwppwwkkwwk.',
'kogywppwwwwbwwbwwwppk.',
'.kkoywwwwwwwbbwwwwwk..',
'...kkbywwwwwwwwyykk...',
'.....kkkkkkkkkkkk.....'];
function cat(x,y,time,face,walking,swing,angle){
  const bob=walking?round(1.3*sin(time*22)):floor(sin(time*3)*.65);
  const step=walking?round(2*sin(time*11)):0;
  ctx.save();ctx.translate(round(x),round(y));ctx.scale(face,1);
  for(const s of [-1,1]){
    let k=s*4+step*s;
    box(k-3,-5,7,5,ink);box(k-2,-4,5,3,fur.o);box(k,-3,3,2,cream);
  }
  ctx.translate(0,bob);
  const ty=round(1.5*sin(time*5));
  for(const [c,w] of [[ink,6],[fur.g,4]]){
    const a=w/2;
    line(-5-a,-6-a,-13-a,-6-a,c,w); line(-13-a,-6-a,-16-a,ty-11-a,c,w);
  }
  box(-17,ty-12,3,2,cream);box(-15,-8,2,4,fur.o);
  sprite(-11,-14,[
    '..kkkkkkkkkkkkkkk',
    '.kggykaaalllllllak',
    'kgbboktaaaaaaaatk',
    'koggoktttttaattk',
    'kbyyokommkwwwgok',
    'kgggokmssmwwgmok',
    'koookkmmyymmmymk',
    '.kkkkommmmmmmmmk',
    '....kkommmtmmokk',
    '......kkkkkkkkk'],fur);
  sprite(-11,-30,head,fur);
  if(time%4.7>4.55){
    for(const i of [-4,5]){box(i,-18,2,3,cream);box(i,-17,2,1,ink)}
  }
  light(3,-23,10,'#ffdd7349');
  const a=swing===null?-.85:angle+swing;
  const dx=cos(a),dy=sin(a), px=7+dx*13, py=-9+dy*13;
  line(6,-10,px-1,py-1,ink,3);line(7,-9,px,py,'#e99542');
  for(let i=-7;i<=7;i++){
    const u=px-dy*i-dx*i*i*.072,v=py+dx*i-dy*i*i*.072;
    const w=abs(i)>5?1:2;
    box(u-w,v-w,w*2+1,w*2+1,ink);
  }
  for(let i=-6;i<=6;i++){
    const u=px-dy*i-dx*i*i*.072,v=py+dx*i-dy*i*i*.072;
    const w=abs(i)>4?0:1;
    box(u-w,v-w,w*2+1,w*2+1,fur.m);box(u+dx*w,v+dy*w,1,1,cream);
    if(w)box(u,v,1,1,fur.s);
  }
  oval(7,-9,3,3,ink);oval(7,-9,2,2,fur.g);box(7,-10,3,2,cream);
  ctx.restore();
}

const crystals=[
  ['#f78d21','#a33526','#ffba2f','#fff16e','#fffcd5'],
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
function cluster(x,y,k,t){
  const p=crystals[k],pulse=sin(t*3+x);
  light(x,y,23+pulse*2,p[0]+'4d');
  oval(x,y+4,11,4,'#221427');
  for(let i=-1;i<=1;i++){
    let u=x+i*7,v=y+3;
    if(i===0)continue;
    for(let j=0;j<10;j++){
      let w=min(3,j,10-j);
      box(u+i*(j-3)*.48-w-1,v-j,2*w+3,1,ink);
      box(u+i*(j-3)*.48-w,v-j,2*w+1,1,p[j>6?3:2]);
      box(u+i*(j-3)*.48,v-j,w,1,p[j>6?4:1]);
    }
  }
  gem(x,y-2,k,1.4);
  for(let i=-2;i<=2;i++)box(x+4*i,y+5+sin(i*37),2,2,p[i%2?1:2]);
  if(pulse>.35)star(x-5,y-6,pulse>.85?3:1,cream);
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
const strata=[
  ['#321d30','#432336','#5d2d3b','#794039','#a9593e','#db8050','#ffb56a'],
  ['#1b2136','#252b46','#343056','#513f68','#865886','#ce8095','#ffbbb0'],
  ['#10212f','#162f40','#214051','#346061','#448580','#84b89c','#d4e9a6']
];
const layer=y=>floor(max(0,y)/960)%3;
const TILE=120;
function dirt(X,Y){
  const r=seed((X*37197+Y*717917)^3645),p=strata[layer(Y)];
  return paint(buffer(TILE,TILE),()=>{
    box(0,0,TILE,TILE,p[1]);
    // Meandering horizontal seams of soil aligned across chunks
    for(let y=0;y<TILE;y+=2)for(let x=0;x<TILE;x+=2){
      const z=Y+y+6*sin((x+X)*.085)+3*sin((y+Y+x+X)*.19);
      const f=sin(z/7)+.62*cos(z/4+(X+x)*.09)+r(.55);
      if(f<-.25||f>1.05)box(x,y,2,2,p[f<0?0:2]+'85');
    }
    for(let i=0;i<200;i++){
      const x=r(TILE), y=r(TILE), w=1+floor(r(3));
      box(x,y,w,1+r(1),r()<.55?p[0]:p[3]+'90');
    }
    for(let i=0;i<24;i++){
      const x=r(TILE-12)+6,y=r(TILE),w=floor(2+r(5)),h=round(w*(.45+r(.36)));
      oval(x,y,w+1,h+1,p[0]);oval(x,y-1,w,h,p[2]);oval(x-1,y-h,w-2,1,p[3]);
      box(x-1,y-h-1,2,1,p[4]+'91');
    }
    if(Y===0){
      box(0,0,TILE,52,gradient(0,52,['#ed9147dd','#ae4e2e99','#70353300']));
      for(let j=0;j<9;j++){
        let x=r(TILE),y=0;
        for(let i=0;i<8;i++){
          let a=x+r(12)-6,b=y+r(6);
          line(x,y,a,b,'#542939',3-i*.25);line(x,y,a,b,'#a15a3c');
          if(i%3===0)line(a,b,a-5,b+4,'#592938');
          x=a;y=b;
        }
      }
      for(let j=0;j<TILE;j++){
        let h=round(9+2*sin(j*.28)+sin(j*.72)+r(3));
        box(j,0,1,h+2,'#622931');box(j,0,1,h,'#294439');box(j,0,1,h*.7,'#50852e');
        box(j,0,1,h*.42,'#8abd2f');box(j,0,1,1+r(2),'#d8df46');
        if(r()<.18)box(j,h,1,2+r(4),'#3c502b');
      }
    }
  });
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
function frame(w,h){
  for(const [i,c] of [[0,ink],[1,'#e5a462'],[2,'#69384a'],[3,'#372435']]){
    const k=3-min(i,2);
    box(i+k,i,w-i*2-k*2,h-i*2,c);box(i,i+k,w-i*2,h-i*2-k*2,c);
    box(i+1,i+1,w-i*2-2,h-i*2-2,c);
  }
  box(4,1,w-8,1,'#ffdd8f');box(4,h-2,w-8,1,'#ae5b40');
}
function badge(c,w,h,scale,draw){
  c.width=w;c.height=h;
  c.style.width=round(w*scale)+'px';c.style.height=round(h*scale)+'px';
  paint(c,draw);
}
