import {Matrix4,Matrix3,Vector3,Color,BackSide} from 'three';

// Flatten static models once. Each vertex is float3 + RGBA8. Mirror X to keep
// the kart's forward axis +Z while Unity's positive X points right.
export function exportMesh(root) {
  root.updateMatrixWorld(true);
  const parts=[];
  let vertices=0,indices=0;
  root.traverseVisible(m=>{
    if(!m.isMesh || m.material.side===BackSide) return;
    const g=m.geometry;
    if(!g.attributes.normal) g.computeVertexNormals();
    const count=m.isInstancedMesh?m.count:1;
    parts.push({m,g,count});
    vertices+=count*g.attributes.position.count;
    indices+=count*(g.index?.count??g.attributes.position.count);
  });
  const out=Buffer.alloc(8+vertices*16+indices*4);
  out.writeUInt32LE(vertices,0);out.writeUInt32LE(indices,4);
  const matrix=new Matrix4(),normals=new Matrix3(),p=new Vector3(),n=new Vector3();
  const tint=new Color(),c=new Color(),sun=new Vector3(-.42,.84,.34).normalize();
  let v=0,i=8+vertices*16;
  for(const {m,g,count} of parts) for(let j=0;j<count;j++){
    matrix.copy(m.matrixWorld);
    if(m.isInstancedMesh){m.getMatrixAt(j,matrix);matrix.premultiply(m.matrixWorld)}
    normals.getNormalMatrix(matrix);
    if(m.instanceColor)m.getColorAt(j,tint);else tint.copy(m.material.color);
    const {position,normal,color}=g.attributes;
    const start=v;
    for(let k=0;k<position.count;k++,v++){
      p.fromBufferAttribute(position,k).applyMatrix4(matrix);
      n.fromBufferAttribute(normal,k).applyMatrix3(normals).normalize();
      const light=n.dot(sun);
      c.copy(tint);
      if(color)c.fromBufferAttribute(color,k).multiply(tint);
      if(m.material.map)c.setHex(0xff567b);
      c.multiplyScalar(light>.55?1.06:light>-.1?.82:.52).convertLinearToSRGB();
      const b=8+v*16;
      out.writeFloatLE(-p.x,b);out.writeFloatLE(p.y,b+4);out.writeFloatLE(p.z,b+8);
      out.writeUInt32BE((c.getHex('srgb-linear')*256+255)>>>0,b+12);
    }
    for(let k=0;k<(g.index?.count??position.count);k++,i+=4)
      out.writeUInt32LE(start+(g.index?g.index.getX(k):k),i);
  }
  console.log(vertices,'vertices,',indices/3,'triangles');
  return out;
}
