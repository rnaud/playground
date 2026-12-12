init();
const parts=[],ground=new THREE.Group();
scene.updateMatrixWorld(true);
scene.traverse(o=>{
  if(!o.isMesh||o.isSkinnedMesh)return;
  if(o.userData.valley){if(BAKE)ground.add(o.clone());return;}
  parts.push(o);
});
if(BAKE)globalThis.geometry={parts,ground,hide:beast.hide,obstacles:world.obstacles};
const data=new Float32Array(1024+parts.length*16);
let jumping=false;
globalThis.message=()=>lit+'/5 lanterns    '+Math.floor(climber.stamina*100)+'% grip    '+(bannerT>0?note:Math.round(climber.height)+' m');
globalThis.command=()=>{cam.mode=cam.mode==='wide'?'follow':'wide';cam.snap=true;started=true};
globalThis.frame=(dt,x,y,dx,dy,flags)=>{
  if(!started){started=true;cam.mode='follow';cam.tgt.copy(climber.pos);cam.snap=true;}
  cam.yaw-=dx;cam.pitch=clamp(cam.pitch-dy,-1.15,1.45);
  input.x=x;input.y=y;input.jump=!!(flags&1)&&!jumping;jumping=!!(flags&1);input.grip=!!(flags&2);
  dt=Math.min(dt,.066);while(dt>0){step(Math.min(dt,1/60));dt-=1/60}
  scene.updateMatrixWorld(true);camera.updateMatrixWorld();beast.skeleton.update();
  data.set([camera.fov,cue,parts.length,lit,climber.stamina]);cue=0;
  camera.position.toArray(data,5);camera.quaternion.toArray(data,8);
  data.set(beast.skeleton.boneMatrices,16);
  let i=1024;
  for(const obj of parts){
    obj.getWorldPosition(v1).toArray(data,i);obj.getWorldQuaternion(q).toArray(data,i+3);
    obj.getWorldScale(v2).toArray(data,i+7);
    tint.copy(obj.material.color).convertLinearToSRGB().toArray(data,i+10);
    i+=16;
  }
  return data;
};
const q=new THREE.Quaternion(),tint=new THREE.Color();
