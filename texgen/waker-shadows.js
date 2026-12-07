// A browser shadow pass, not a port of GX projected-shadow rendering.
// The light-space origin snaps to texels; camera rotation never rotates this grid.
import * as T from 'three';
import { WAKER, wakerSunDirection } from './wind-waker.js';
const resolution = 2048;
const target = new T.WebGLRenderTarget(resolution, resolution, { minFilter: T.NearestFilter, magFilter: T.NearestFilter });
target.depthTexture = new T.DepthTexture(resolution, resolution, T.UnsignedIntType);
target.texture.generateMipmaps = false;
export const WAKER_SHADOW = {
  map: { value: target.depthTexture }, matrix: { value: new T.Matrix4() },
  texel: { value: 1 / resolution }, bias: { value: 0.0002 }, enabled: { value: 1 }, ready: { value: 0 },
};
const lightCamera = new T.OrthographicCamera(-30,30,30,-30,0.1,240);
const biasMatrix = new T.Matrix4().set(.5,0,0,.5,0,.5,0,.5,0,0,.5,.5,0,0,0,1);
const origin = new T.Vector3(), sun = new T.Vector3(), right = new T.Vector3(), up = new T.Vector3(), forward = new T.Vector3();
const depthMaterials = new WeakMap(), noBeforeRender = () => {};
function depthFor(material) {
  let depth = depthMaterials.get(material);
  if (!depth) {
    depth = new T.MeshDepthMaterial({ side: material.side, depthPacking: T.BasicDepthPacking });
    depthMaterials.set(material,depth); material.addEventListener('dispose',()=>depth.dispose());
  }
  const u=material.uniforms;
  depth.map=u?.cut?.value>=0 ? u.map.value : null; depth.alphaTest=Math.max(0,u?.cut?.value || 0);
  return depth;
}
export function renderWakerShadows(renderer,scene,focus,radius) {
  if (!WAKER_SHADOW.enabled.value || !WAKER.enabled.value) { WAKER_SHADOW.ready.value=0; return; }
  sun.copy(wakerSunDirection()); lightCamera.position.copy(sun); lightCamera.lookAt(0,0,0);lightCamera.updateMatrixWorld();
  right.setFromMatrixColumn(lightCamera.matrixWorld,0);up.setFromMatrixColumn(lightCamera.matrixWorld,1);forward.setFromMatrixColumn(lightCamera.matrixWorld,2);
  const step=2*radius/resolution;
  origin.copy(right).multiplyScalar(Math.round(focus.dot(right)/step)*step)
    .addScaledVector(up,Math.round(focus.dot(up)/step)*step).addScaledVector(forward,Math.round(focus.dot(forward)/step)*step);
  lightCamera.position.copy(origin).addScaledVector(sun,100);lightCamera.lookAt(origin);
  Object.assign(lightCamera,{left:-radius,right:radius,top:radius,bottom:-radius});lightCamera.updateProjectionMatrix();lightCamera.updateMatrixWorld();
  WAKER_SHADOW.matrix.value.copy(biasMatrix).multiply(lightCamera.projectionMatrix).multiply(lightCamera.matrixWorldInverse);
  WAKER_SHADOW.bias.value=step*1.5/(lightCamera.far-lightCamera.near);
  const saved=[],previousTarget=renderer.getRenderTarget(),color=renderer.getClearColor(new T.Color()),alpha=renderer.getClearAlpha();
  scene.traverse(object=>{
    if (!object.isMesh && !object.isPoints && !object.isLine) return;
    const materials=[].concat(object.material),eligible=object.isMesh && materials.every(m=>m.defines?.WAKER && m.uniforms.wwKind.value>0.5 && m.uniforms.wwKind.value<2.5 && m.uniforms.glow.value<0.9);
    saved.push([object,object.material,object.visible,object.onBeforeRender]); object.onBeforeRender = noBeforeRender;
    if (!eligible) object.visible=false;
    else object.material=Array.isArray(object.material)?materials.map(depthFor):depthFor(object.material);
  });
  try { renderer.setRenderTarget(target);renderer.setClearColor(0xffffff,1);renderer.clear();renderer.render(scene,lightCamera);WAKER_SHADOW.ready.value=1; }
  finally { for (const [object,material,visible,beforeRender] of saved) { object.material=material;object.visible=visible;object.onBeforeRender=beforeRender; }renderer.setRenderTarget(previousTarget);renderer.setClearColor(color,alpha); }
}
