using System;
using System.IO;
using System.Runtime.InteropServices;
using UnityEngine;
using UnityEngine.UI;

public sealed class Colossus:MeshGame
{
    readonly Matrix4x4[] bones=new Matrix4x4[55];
    MaterialPropertyBlock props;
    MeshRenderer[] parts;
    Mesh[] meshes;
    Material rock,hide,solid;
    GameScript game;
    float[] data;
    Vector2 origin,jump,grip;
    RectTransform knob;
    Text hud;
    int look=-1;
    float refresh;

    // All geometry stays in the source coordinate system except the baked
    // valley, whose mesh exporter mirrors X. Reflect the camera and rig once.
    static Mesh ReadMesh(BinaryReader br,bool skin){
        int n=br.ReadInt32(),count=br.ReadInt32();
        var m=new Mesh{indexFormat=UnityEngine.Rendering.IndexFormat.UInt32};
        T[] Read<T>(int bytes) where T:struct=>MemoryMarshal.Cast<byte,T>(br.ReadBytes(bytes).AsSpan()).ToArray();
        m.vertices=Read<Vector3>(12*n);m.normals=Read<Vector3>(12*n);
        if(skin){
            m.SetUVs(0,Read<Vector3>(12*n));m.SetUVs(1,Read<Vector4>(16*n));
            m.SetUVs(2,Read<Vector4>(16*n));m.SetUVs(3,Read<Vector4>(16*n));
        }
        m.triangles=Read<int>(4*count);
        if(skin)m.bounds=new Bounds(Vector3.zero,Vector3.one*6000);
        return m;
    }
    public override void Begin(Playground host){
        app=host;props=new MaterialPropertyBlock();
        game=new GameScript("Giant");
        using var br=new BinaryReader(new MemoryStream(Resources.Load<TextAsset>("Bundles/Lanternback").bytes));
        int count=br.ReadInt32();parts=new MeshRenderer[count];data=new float[1024+count*16];
        meshes=new Mesh[count+2];
        solid=new Material(Resources.Load<Shader>("Valley"));
        hide=new Material(solid);hide.EnableKeyword("HIDE");
        rock=new Material(solid);rock.EnableKeyword("LAND");
        Show(meshes[0]=Load("Valley"),rock);
        var rig=new GameObject("Rig").transform;rig.SetParent(transform,false);rig.localScale=new Vector3(-1,1,1);
        var skin=Show(meshes[1]=ReadMesh(br,true),hide);
        skin.SetParent(rig,false);
        // Reuse the same skeleton for the hide and the fur layers.
        for(int i=1;i<=5;i++){
            var shell=Show(meshes[1],hide);shell.SetParent(rig,false);
            props.SetFloat("_Shell",i/5f);shell.GetComponent<MeshRenderer>().SetPropertyBlock(props);
        }
        props.Clear();
        for(int i=0;i<count;i++){
            var obj=Show(meshes[i+2]=ReadMesh(br,false),solid);obj.SetParent(rig,false);
            parts[i]=obj.GetComponent<MeshRenderer>();
        }
        cam.backgroundColor=Playground.Hex("ffd49a");cam.farClipPlane=3200;cam.nearClipPlane=.15f;
        Resize();Tick(1/60f,Vector2.zero,Vector2.zero,0);
    }
    public override void Resize(){
        Playground.Clear(app.ScreenUI);app.Choose();
        float w=Mathf.Min(500,app.WidthSafe-170);
        hud=app.Label("",4,0,w-8,44,18,Playground.Cream,app.Panel(195-w/2,app.Top,w,44,Playground.Ink).transform);
        app.Button("View",app.Right-76,app.Top,76,44,()=>game.Command(0));
        origin=new Vector2(app.Left+73,app.Bottom-83);
        jump=new Vector2(app.Right-54,app.Bottom-62);grip=jump+new Vector2(-98,-28);
        var glass=new Color(.07f,.04f,.04f,.65f);
        app.Panel(origin.x-65,origin.y-65,130,130,glass,null,65);
        knob=app.Panel(origin.x-24,origin.y-24,48,48,Playground.Mint,null,24).rectTransform;
        foreach(var p in new[]{jump,grip})app.Label(p==jump?"Jump":"Grip",0,0,92,92,20,Playground.Cream,app.Panel(p.x-46,p.y-46,92,92,glass,null,46).transform);
        refresh=0;
    }
    void Update(){
        int flags=(Input.GetButton("Submit")?1:0)|(Input.GetKey(KeyCode.JoystickButton2)?2:0);
        if(Input.GetKeyDown(KeyCode.JoystickButton7))game.Command(0);
        var move=Playground.Stick;
        var delta=new Vector2(Input.GetAxisRaw("LookX"),Input.GetAxisRaw("LookY"))*Time.deltaTime*2.3f;
        bool orbit=false;
        for(int i=0;i<Input.touchCount;i++){
            var t=Input.GetTouch(i);
            if(t.phase is UnityEngine.TouchPhase.Ended or UnityEngine.TouchPhase.Canceled)continue;
            var p=app.UIPosition(new Vector2(t.position.x/Screen.width,1-t.position.y/Screen.height));
            if(Vector2.Distance(p,jump)<50)flags|=1;
            else if(Vector2.Distance(p,grip)<50)flags|=2;
            else if(Vector2.Distance(p,origin)<130)move=Vector2.ClampMagnitude(Vector2.Scale(p-origin,new Vector2(1,-1))/50,1);
            else if(p.y>app.Top+55){
                if(t.phase==UnityEngine.TouchPhase.Began)look=t.fingerId;
                if(t.fingerId==look){orbit=true;delta=t.deltaPosition*3.5f/Screen.height;}
            }
        }
        if(!orbit)look=-1;
        knob.anchoredPosition=new Vector2(origin.x-24,24-origin.y)+move*40;
        Tick(Time.deltaTime,move,delta,flags);
    }
    Vector3 V(int i)=>new Vector3(data[i],data[i+1],data[i+2]);
    Quaternion Q(int i)=>new Quaternion(data[i],data[i+1],data[i+2],data[i+3]);
    public void Tick(float dt,Vector2 move,Vector2 delta,int flags){
        Marshal.Copy(game.Step(data.Length*4,dt,move.x,move.y,delta.x,delta.y,flags),data,0,data.Length);
        cam.fieldOfView=data[0];app.Play((int)data[1]);
        var q=Q(8);var mirror=new Vector3(-1,1,1);
        cam.transform.SetPositionAndRotation(Vector3.Scale(V(5),mirror),Quaternion.LookRotation(Vector3.Scale(q*Vector3.back,mirror),Vector3.Scale(q*Vector3.up,mirror)));
        for(int j=0,i=16;j<55;j++)for(int k=0;k<16;k++)bones[j][k]=data[i++];
        hide.SetMatrixArray("_Bones",bones);
        for(int j=0,k=1024;j<parts.Length;j++,k+=16){
            var part=parts[j];
            part.transform.SetLocalPositionAndRotation(V(k),Q(k+3));part.transform.localScale=V(k+7);
            props.SetVector("_Tint",V(k+10));part.SetPropertyBlock(props);
        }
        if(Time.unscaledTime>=refresh){hud.text=game.ReadState("message");refresh=Time.unscaledTime+.12f;}
    }
    public override void Close(){
        game.Dispose();Destroy(hide);Destroy(rock);Destroy(solid);
        foreach(var mesh in meshes)Destroy(mesh);
    }
}
