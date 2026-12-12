using System;
using UnityEngine;
using UnityEngine.Rendering;

public abstract class MeshGame : Experience
{
    public static Mesh Load(string id)
    {
        var bytes=Resources.Load<TextAsset>("Bundles/"+id).bytes;
        int n=BitConverter.ToInt32(bytes,0),count=BitConverter.ToInt32(bytes,4);
        if(8L+16L*n+4L*count!=bytes.Length)throw new Exception("Invalid mesh "+id);
        var mesh=new Mesh{name=id};
        mesh.SetVertexBufferParams(n,new VertexAttributeDescriptor(VertexAttribute.Position),
            new VertexAttributeDescriptor(VertexAttribute.Color,VertexAttributeFormat.UNorm8,4));
        mesh.SetVertexBufferData(bytes,8,0,n*16);
        mesh.SetIndexBufferParams(count,IndexFormat.UInt32);
        mesh.SetIndexBufferData(bytes,8+16*n,0,count*4);
        mesh.subMeshCount=1;mesh.SetSubMesh(0,new SubMeshDescriptor(0,count));
        mesh.RecalculateBounds();
        return mesh;
    }
    protected Transform Show(Mesh mesh,Material paint)
    {
        var go=new GameObject(mesh.name,typeof(MeshFilter),typeof(MeshRenderer));
        go.transform.SetParent(transform);
        go.GetComponent<MeshFilter>().sharedMesh=mesh;
        go.GetComponent<MeshRenderer>().sharedMaterial=paint;
        return go.transform;
    }
}
