using System;
using System.Collections.Generic;
using System.IO;
using UnityEngine;
using UnityEngine.Rendering;

// Model packets are emitted by ports.mjs. Build a mesh on first use and
// reuse it for every instance. Source XY is Unity XZ with Y pointing south.
public sealed class VoxelLibrary:IDisposable
{
    readonly Dictionary<int,Mesh> models=new();
    readonly List<int> starts=new();
    readonly BinaryReader reader;
    readonly bool layers;
    public VoxelLibrary(string name,bool layers){
        this.layers=layers;
        var text=Resources.Load<TextAsset>("Bundles/"+name);
        reader=new BinaryReader(new MemoryStream(text.bytes));
        Resources.UnloadAsset(text);
        var stream=reader.BaseStream;
        while(stream.Position<stream.Length){
            starts.Add((int)stream.Position);
            stream.Position+=12;
            var count=reader.ReadInt32();
            stream.Position+=12L*count;
        }
    }
    public Mesh Get(int index){
        if(models.TryGetValue(index,out var loaded))return loaded;
        reader.BaseStream.Position=starts[index];
        float w=reader.ReadInt32()*.5f,h=reader.ReadInt32()*.5f;
        reader.ReadInt32();
        int count=reader.ReadInt32(),n=0;
        var v=new Vector3[count*4];var ink=new Color32[v.Length];var uv=new Vector2[v.Length];
        for(int j=0;j<count;j++){
            int c=reader.ReadInt32(),xyz=reader.ReadInt32(),run=reader.ReadInt32(),face=run>>8;
            if(layers?face!=4:face==5)continue;
            float x=(xyz&1023)-w,y=((xyz>>10)&1023)-h,z=xyz>>20;
            float size=run&255;
            var origin=new Vector3(x+(face==0?1:0),z+(face==4?1:0),-y-(face==2?1:0));
            var u=(face<2?Vector3.back:Vector3.right)*size;
            var d=face<4?Vector3.up:Vector3.back;
            float b=(c&0x1000000)!=0?1.2f:face==4?1:face==0||face==3?.83f:.63f;
            var color=new Color32((byte)Mathf.Min(255,(c>>16&255)*b),(byte)Mathf.Min(255,(c>>8&255)*b),(byte)Mathf.Min(255,(c&255)*b),255);
            v[n]=origin;v[n+1]=origin+u;v[n+2]=origin+u+d;v[n+3]=origin+d;
            for(int k=0;k<4;k++){ink[n]=color;uv[n++]=new Vector2(z,0);}
        }
        var mesh=new Mesh{indexFormat=IndexFormat.UInt32};
        mesh.SetVertices(v,0,n);mesh.SetColors(ink,0,n);mesh.SetUVs(0,uv,0,n);mesh.triangles=Indices(n);
        mesh.UploadMeshData(true);models[index]=mesh;return mesh;
    }
    public static int[] Indices(int n){
        var tris=new int[n/4*6];
        for(int j=0,i=0;j<n;j+=4){
            tris[i++]=j;tris[i++]=j+1;tris[i++]=j+2;
            tris[i++]=j;tris[i++]=j+2;tris[i++]=j+3;
        }
        return tris;
    }
    public void Dispose(){reader.Dispose();foreach(var mesh in models.Values)UnityEngine.Object.Destroy(mesh);}
}
