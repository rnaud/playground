'use strict';
// The mine is solid darkness unless a pixel lies near an excavated surface.
// Each cached tile knows which strokes can affect it, including its outer rubble.
const TILE=96, radius=21, margin=58;
const tileCoord=v=>floor(v/TILE)*TILE;
const tunnels=new Map(), tiles=new Map();
const layer=v=>v<800?0:v<2000?1:v<4000?2:v<8000?3:4;
const roof=x=>round(-83+12*sin(x*.032-1)+6*sin(x*.068)+4*cos(x*.12)+12*sin(x*.014));
const stone=[
  ['#100e1b','#242138','#3a2c43','#643a48','#89464a','#ba644e','#ed8c59','#ffd18a'],
  ['#0a1223','#152844','#1e3856','#284e75','#306593','#458bb8','#70ccd7','#c5fdfa'],
  ['#0d1121','#1b2040','#292e52','#44385c','#684871','#99608a','#e08bff','#ffcfeb'],
  ['#151021','#251d36','#403039','#62484a','#947050','#ba9559','#ecbf74','#fff1ac'],
  ['#0c121e','#152536','#203b4b','#27545c','#357573','#54a084','#8edba7','#ffedb5']
];
function registerCut(a,b){
  for(let X=tileCoord(a-margin);X<=a+margin;X+=TILE){
    for(let Y=tileCoord(b-margin);Y<=b+margin;Y+=TILE){
      const id=X+','+Y;
      if(!tunnels.has(id))tunnels.set(id,[]);
      tunnels.get(id).push([a,b]);tiles.delete(id);
    }
  }
}
// Signed distance to the nearest opening. Positive values are still underground.
function rockDepth(a,b){
  let d=max(b,roof(a)-b);
  const id=tileCoord(a)+','+tileCoord(b);
  const chambers=roomTiles.get(id);
  if(chambers)for(const q of chambers)d=min(d,roomDistance(q,a,b));
  const cuts=tunnels.get(id);
  if(cuts)for(const [u,v] of cuts)d=min(d,Math.sqrt((u-a)**2+(v-b)**2)-radius);
  return d;
}
function carve(a,b){
  a=round(a); b=round(b);
  if(rockDepth(a,b)<-14)return false;
  registerCut(a,b);data.dug.push(a,b);return true;
}
function hash(a,b){
  let n=Math.imul(a,374761393)+Math.imul(b,668265263);
  n=Math.imul(n^(n>>>13),1274126177);
  return ((n^(n>>>16))>>>0)/4294967296;
}
function noise(a,b,scale){
  const X=floor(a/scale),Y=floor(b/scale),u=a/scale-X,v=b/scale-Y;
  return (hash(X,Y)*(1-u)+hash(X+1,Y)*u)*(1-v)+(hash(X,Y+1)*(1-u)+hash(X+1,Y+1)*u)*v;
}
const night='#040409';
const colors=new Map();
function rgb(color){
  if(!colors.has(color))colors.set(color,parseInt(color.slice(1),16));
  return colors.get(color);
}
function tile(X,Y){
  const key=X+','+Y;
  if(tiles.has(key))return tiles.get(key);
  const path=tunnels.get(key),chambers=roomTiles.get(key);
  if(!path&&!chambers&&(Y>=TILE||Y< -TILE*2))return null;
  const c=buffer(TILE,TILE), g=c.getContext('2d');
  const pixels=g.createImageData(TILE,TILE), rgba=pixels.data;
  const bands=stone.map(row=>row.map(rgb)),dark=rgb(night);
  const moss=['#244841','#337354','#539650','#83b85a'].map(rgb);
  const wall=['#130f1d','#191421','#1e1724','#221926','#281d29'].map(rgb);
  // Rasterize the union of excavations once per strike, not once per frame.
  const field=new Float32Array(TILE*TILE).fill(9999);
  if(path)for(const [u,v] of path){
    const a=u-X,b=v-Y;
    for(let j=max(0,b-margin);j<min(TILE,b+margin);j++){
      const dy=(j-b)**2;
      for(let i=max(0,a-margin);i<min(TILE,a+margin);i++){
        const k=j*TILE+i;
        field[k]=min(field[k],(i-a)**2+dy);
      }
    }
  }
  for(let i=0;i<TILE;i++){
    const a=X+i,ceiling=roof(a),sod=round(noise(a,1,4)*3);
    for(let j=0;j<TILE;j++){
      const b=Y+j,k=j*TILE+i;
      let cut=Math.sqrt(field[k])-radius;
      if(chambers)for(const q of chambers)cut=min(cut,roomDistance(q,a,b));
      const p=bands[layer(b)];
      const grass=b>=-3&&b<6&&cut>b+1;
      let d=min(cut,max(b,ceiling-b)),color=dark;
      if(d<38){
        const n=noise(a,b,5),f=noise(a+99,b,13),chip=hash(a,b);
        d+=grass?sod-1:(n-.5)*5+(f-.5)*5+(chip-.5)*1.25;
        if(grass&&d>=0&&d<3+chip){
          color=moss[clamp(floor(3.2-d+chip*1.4),0,3)];
        }else if(d<0){
          const shade=noise(a+3,b-8,24)+f*.45+n*.26;
          color=wall[clamp(floor(shade*3.4),0,4)];
          if(chip>.985&&n>.65)color=p[2];
        }else if(d<1.35+n){
          color=p[5+floor(min(2,f*1.8+chip*1.25))];
        }else if(d<15+(n-.5)*6){
          let band=clamp(floor(5.5-d*.33+2.2*(f-.5)+n-.5),1,5);
          const seam=noise(a+9,b,7);
          if(b>15&&band>2){
            const m=material(a,b);
            if(m===1)band=max(1,band-1);
            if(m===2&&chip>.6)band++;
          }
          if(abs(seam-.46)<.03&&chip>.12)band+=d<8?2:1;
          color=p[min(7,band)];
        }else{
          const grain=hash(floor(a/3),floor(b/3));
          if(grain>.74+(d-15)*.009&&n>.27&&chip>.1)
            color=p[max(0,floor((grain-.71)*18-(d-16)*.09))];
        }
      }
      rgba[k*4]=color>>16;rgba[k*4+1]=(color>>8)&255;rgba[k*4+2]=color&255;rgba[k*4+3]=255;
    }
  }
  g.putImageData(pixels,0,0);
  if(tiles.size>=70)tiles.delete(tiles.keys().next().value);
  tiles.set(key,c);
  return c;
}

function cavern(left,top,W,H){
  box(left,top,W,H,night);
  for(let X=tileCoord(left);X<left+W;X+=TILE){
    for(let Y=tileCoord(top);Y<top+H;Y+=TILE){
      const c=tile(X,Y);
      if(c)ctx.drawImage(c,X,Y);
    }
  }
}
function vine(a,b,length,r){
  let x=a;
  for(let i=0;i<length;i++){
    if(r()<.2)x+=r()<.5?-1:1;
    box(x,b+i,1,2,'#326054');
    if(i%4===1){
      const s=r()<.5?1:-1;
      box(x+s-1,b+i,3,2,'#275446');box(x+s*2,b+i+1,1,2,'#46875b');
    }
  }
  if(r()<.5){
    box(x-1,b+length,3,3,'#48c3a4');box(x,b+length+2,1,2,'#cbffba');
    light(x,b+length,9,'#43ffc155');
  }
}
function caps(x,y,h,k){
  const p=k?['#425175','#43bdb8','#87ffe0','#63ffdf52']:['#99373a','#f66939','#ffe895','#ff76264d'];
  line(x,y,x+1,y-h,'#9b7867',2);
  const w=round(h*.72);
  oval(x+1,y-h,w,round(h*.35),p[0]);
  oval(x+1,y-h-1,w-1,round(h*.3),p[1]);
  box(x-w+2,y-h-1,2*w-2,1,p[2]);box(x,y-h-3,2,1,p[2]);
  light(x,y-h,15,p[3]);
}
// Moss, hanging roots and a timber support at the entrance.
function entrance(left,right,t){
  for(let i=floor(left/38);i<=floor(right/38);i++){
    const r=seed(i*91827+8723),a=i*38+floor(r(19));
    for(let j=0;j<4;j++){
      const u=a+floor(r(16));
      vine(u,roof(u)-1,5+floor(r(16)),r);
    }
  }
  for(let i=floor(left/8);i<=floor(right/8);i++){
    const u=i*8,r=seed(i*53979+92);
    if(rockDepth(u,0)<-2||abs(u)<18)continue;
    for(let j=0;j<6;j++){
      const a=u+floor(r(7));
      line(a,0,a+r(4)-2,-r(6),r()<.5?'#366545':'#6ca84b');
    }
    if(i%11===8||i%11===-9){
      caps(u,0,9,i>0);caps(u+6,0,5,i>0);
    }
  }
  if(left< -24&&right> -90){
    const a=-56,b=roof(a);
    for(let j=0;j<2;j++){
      const u=a-j*6;
      line(u,b,u-3,0,'#110f19',6);
      line(u+1,b,u-2,-1,'#533038',4);
      line(u+4,b,u+1,-1,'#925039',1);
    }
    line(a,-31,a+17,-47,'#281922',5);line(a,-31,a+17,-47,'#854539',2);
    box(a-11,-48,42,6,'#19121d');box(a-10,-47,40,4,'#713936');box(a-10,-44,40,1,'#d27a49');
    for(const y of [-44,-38,-10]){
      box(a-8,y,14,3,'#231827');box(a-7,y+1,12,1,'#8d5b4d');
    }
    box(-33,-43,1,12,'#b76c37');lantern(-33,-28);
    light(-33,-28,36+sin(t*6),'#ff812f55');light(-33,-28,15,'#ffa62b55');
    box(-34,-30,3,4,'#fffaac');box(-37,-33,9,1,'#70382b');box(-36,-24,7,1,'#5f2a24');
  }
  for(let i=0;i<18;i++){
    const a=sin(i*71)*126+sin(t*.51+i)*6,b=-6-abs(sin(i*12.3))*50+cos(t*.7+i)*4;
    ctx.globalAlpha=.45+.38*sin(t*2+i);
    box(a,b,1,1,'#ffde86');light(a,b,4,'#ffc15367');
  }
  ctx.globalAlpha=1;
}
