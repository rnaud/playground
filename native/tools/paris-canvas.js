// Canvas coordinates are top-left, with signed sprite extents for reflection.
// Retain both clip axes (the car window is only a small part of the sprite).
class ParisCanvas {
  constructor(ui=false){
    this.ui=ui;this.stack=[];this.x=this.y=this.angle=0;
    this.sx=this.sy=this.globalAlpha=1;this.bounds=[0,0,480,270];
  }
  save(){this.stack.push([this.x,this.y,this.sx,this.sy,this.angle,this.globalAlpha,this.bounds,this.fillStyle])}
  restore(){[this.x,this.y,this.sx,this.sy,this.angle,this.globalAlpha,this.bounds,this.fillStyle]=this.stack.pop()}
  translate(x,y){this.x+=x*this.sx;this.y+=y*this.sy}
  scale(x,y){this.sx*=x;this.sy*=y}
  rotate(r){this.angle+=r}
  beginPath(){}
  // Both cab windows are axis aligned. The tram draws in local coordinates.
  rect(x,y,w,h){
    const left=this.x+x*this.sx,top=this.y+y*this.sy;
    this.path=[left,top,left+w*this.sx,top+h*this.sy];
  }
  clip(){this.bounds=this.path}
  createLinearGradient(){return {stops:[],addColorStop(t,c){this.stops.push(color(c))}}}
  fillRect(x,y,w,h){
    const gr=this.fillStyle;
    if(gr.stops){
      const p=gr.stops[0];
      for(let j=0;j<h;j++)emit(1,x,y+j,w,1,p&0xffffff,(p>>>24)*(1-(j+.5)/h)/255);
    }else{
      const p=color(gr);
      emit(1,x,y,w,h,p&0xffffff,(p>>>24)*this.globalAlpha/255,this.ui||this.mode==='emit'?1:0);
    }
  }
  drawImage(img,sx,sy,sw,sh,x,y,w,h){
    if(x===undefined){x=sx;y=sy;w=sw||img.width;h=sh||img.height;sx=sy=0;sw=img.width;sh=img.height}
    const c=Math.cos(this.angle),s=Math.sin(this.angle);
    const u=x*this.sx,v=y*this.sy;
    emit(10+img.id,this.x+c*u-s*v,this.y+s*u+c*v,w*this.sx,h*this.sy,
      img.variant||0,this.globalAlpha,sx,sy,sw,sh,this.angle,...this.bounds);
  }
}
