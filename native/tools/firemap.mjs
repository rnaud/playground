// Keep the original 2 km survey for display, sample 32 m cells for the solver.
export function survey(world,index,put){
  const {type,height,moist,houses,ignitions}=world;
  const land=[],fuel=[],damp=[],homes=[];
  const pixels=Buffer.alloc(512*512*4);
  const palette=[0x665948,0xccb662,0x9a9549,0x427552,0xfff3ba,0x75a957,0x439ac0,0xe4cda2,0x918c81,0xb5bf60];
  for(let k=0;k<type.length;k++){
    const c=palette[type[k]];
    const slope=(height[Math.min(type.length-1,k+513)]-height[Math.max(0,k-513)])*.09;
    const value=Math.max(.55,Math.min(1.35,1+slope+.08*Math.sin(k*119)));
    for(let i=0;i<3;i++)pixels[4*k+i]=Math.min(255,((c>>(16-8*i))&255)*value);
    pixels[4*k+3]=255;
  }
  function block(x,y,w,h,color){
    for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++)
      if(i>=0&&i<512&&j>=0&&j<512)pixels.writeUInt32BE(color,4*(i+j*512));
  }
  for(let i=0;i<world.treeCount;i+=8){
    const x=world.trees[i*4]>>2,y=world.trees[i*4+1]>>2;
    block(x,y,3,3,0x275342ff);block(x,y-2,2,3,0x699350ff);
  }
  for(let y=0;y<512;y+=8)for(let x=0;x<512;x+=8){
    const k=x+4+(y+4)*512;
    land.push(Math.round(height[k]));
    damp.push(Math.round(moist[k]*100));
    fuel.push(type[k]);
  }
  for(const {i,j} of houses){
    const k=(i>>3)+(j>>3)*64;
    homes.push(k);fuel[k]=4;
    block(i-4,j-3,10,10,0x533833ff);block(i-4,j-3,8,8,0xfff0ceff);
    block(i-5,j-5,10,5,0xd24632ff);block(i-1,j+2,2,3,0x553636ff);
  }
  put('Ridge'+index+'.bytes',pixels);
  return {land,fuel,damp,homes,ignitions};
}
