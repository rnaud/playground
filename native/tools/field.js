// Shared 360 x 216 pixel board. The first 32 bytes carry audio and UI state.
const W=360,H=216,packet=new Uint8Array(32+W*H*4);
const header=new Float32Array(packet.buffer,0,8),screen=new Uint32Array(packet.buffer,32);
let pen=screen,seed=1,clock=0,cue=0,end=0,level=0;
function random(){seed=seed*16807%2147483647;return seed/2147483647}
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const rgba=c=>(0xff000000|(c&255)<<16|c&0xff00|c>>16&255)>>>0;
function rect(x,y,w,h,c){
  x=Math.round(x);y=Math.round(y);
  const l=Math.max(0,x),r=Math.min(W,x+w),last=Math.min(H,y+h),color=rgba(c);
  if(r<=l)return;
  for(let j=Math.max(0,y);j<last;j++)pen.fill(color,j*W+l,j*W+r);
}
function oval(x,y,w,h,c){
  for(let i=-h;i<=h;i++){
    const span=Math.round(w*Math.sqrt(1-i*i/(h+.25)**2));
    rect(x-span,y+i,span*2+1,1,c);
  }
}
function line(x,y,u,v,c){
  const steps=Math.max(1,Math.ceil(Math.hypot(x-u,y-v)));
  for(let i=0;i<=steps;i++)rect(x+(u-x)*i/steps,y+(v-y)*i/steps,1,1,c);
}
function flag(x,y,c){
  rect(x,y-14,1,15,0xffe5ab);
  for(let i=0;i<6;i++)rect(x+1,y-14+i,9-i,1,c);
}
function marker(x,y,c){
  for(let i=0;i<5;i++)rect(x-4+i,y-6+i,9-2*i,1,c);
}
function pine(x,y,h){
  rect(x-1,y-h,3,h,0x48313a);
  for(let i=0;i<h-2;i++){
    const r=1+Math.floor(i*.31);
    rect(x-r,y-h+i,r+1,1,0x306457);rect(x+1,y-h+i,r,1,0x1d4242);
  }
}
