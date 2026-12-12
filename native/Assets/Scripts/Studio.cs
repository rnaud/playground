using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using UnityEngine;
using UnityEngine.UI;

public abstract class Studio:Experience
{
    public int Id;
    protected readonly List<UnityEngine.Object> owned=new();
    protected T Own<T>(T o) where T:UnityEngine.Object { owned.Add(o);return o; }
    protected static TextAsset Data(string id)=>Resources.Load<TextAsset>("Bundles/"+id);
    protected static Color Hex(string c)=>Playground.Hex(c);
    protected static Vector3 V(float x,float y,float z)=>new Vector3(x,y,z);
    protected Material Paint(string color,bool plain=true,bool glow=false){
        var m=Own(new Material(Resources.Load<Shader>("Studio")));
        m.color=Hex(color);m.SetFloat("_Plain",plain?1:0);m.SetFloat("_Glow",glow?1:0);
        m.enableInstancing=true;return m;
    }
    protected Transform Solid(PrimitiveType type,Material mat,Vector3 pos,Vector3 size){
        var g=GameObject.CreatePrimitive(type);
        Destroy(g.GetComponent<Collider>());g.transform.SetParent(transform,false);
        g.transform.localPosition=pos;g.transform.localScale=size;g.GetComponent<Renderer>().sharedMaterial=mat;
        return g.transform;
    }
    protected Transform Show(Mesh mesh,Material material,Vector3 pos,bool reflect=true){
        var g=new GameObject("Model",typeof(MeshFilter),typeof(MeshRenderer));
        g.transform.SetParent(transform,false);g.transform.localPosition=pos;
        if(reflect)g.transform.localScale=V(1,1,-1);
        g.GetComponent<MeshFilter>().sharedMesh=mesh;g.GetComponent<Renderer>().sharedMaterial=material;
        return g.transform;
    }
    protected Mesh Model(string name,bool moving=false){
        var asset=Data(name);
        using var r=new BinaryReader(new MemoryStream(asset.bytes));
        Resources.UnloadAsset(asset);
        int count=r.ReadInt32();
        var p=new Vector3[count];var normal=new Vector3[count];var color=new Color32[count];
        var high=new byte[count];
        var ids=moving?new Vector3[count]:null;
        var triangles=new List<int>(count);
        for(int first=0;first<count;){
            int n=r.ReadInt32(),k=r.ReadInt32();r.ReadInt32();
            for(int i=first;i<first+n;i++){
                p[i]=V(r.ReadSingle(),r.ReadSingle(),r.ReadSingle());
                color[i]=new Color32(r.ReadByte(),r.ReadByte(),r.ReadByte(),255);high[i]=r.ReadByte();
            }
            for(int i=first;i<first+n;i++){
                normal[i]=V(r.ReadSByte(),r.ReadSByte(),r.ReadSByte())/127;
                var bone=V(high[i]*256+r.ReadByte(),r.ReadByte(),r.ReadByte()/255f);
                if(moving)ids[i]=bone;
            }
            if(k>0)for(int j=0;j<k;j++)triangles.Add(first+r.ReadInt32());
            else for(int j=0;j<n;j++)triangles.Add(first+j);
            first+=n;
        }
        var mesh=Own(new Mesh{indexFormat=UnityEngine.Rendering.IndexFormat.UInt32});
        mesh.vertices=p;mesh.normals=normal;mesh.colors32=color;
        if(moving)mesh.SetUVs(0,ids);
        mesh.SetTriangles(triangles,0);
        if(moving)mesh.bounds=new Bounds(Vector3.zero,Vector3.one*50);
        mesh.UploadMeshData(true);return mesh;
    }
    protected float yaw,pitch=14,zoom=1;
    protected Vector2 start,drag,delta;
    protected Vector2 Move;
    protected int phase;
    protected void InputFrame(bool orbit=true,bool stick=true){
        Vector2 last=point;phase=TouchPhase();
        if(phase==1)start=point;
        drag=phase==2?point-start:Vector2.zero;
        delta=phase==2?point-last:Vector2.zero;
        Move=Playground.Stick;
        if(stick&&start.x<.42f&&phase==2)Move=Vector2.ClampMagnitude(new Vector2(drag.x*Screen.width,-drag.y*Screen.height)/(Screen.height*.14f),1);
        else if(orbit&&phase==2){
            yaw+=delta.x*165;pitch=Mathf.Clamp(pitch+delta.y*125,-60,84);
        }
        if(Input.touchCount==2){
            var a=Input.GetTouch(0);var b=Input.GetTouch(1);
            float gap=(a.position-b.position).magnitude;
            if(gap>10)zoom=Mathf.Clamp(zoom*(a.position-b.position-a.deltaPosition+b.deltaPosition).magnitude/gap,.45f,3);
        }
    }
    protected void Orbit(Vector3 focus,float distance,float fov=40){
        cam.fieldOfView=fov;
        var rot=Quaternion.Euler(pitch,yaw,0);
        cam.transform.SetPositionAndRotation(focus-rot*Vector3.forward*distance*zoom*Mathf.Max(1,1/cam.aspect),rot);
    }
    protected Text Caption(string title,float y,float width=500,int size=19){
        width=Mathf.Min(width,app.Right-app.Left-144);
        var bg=app.Panel(195-width/2,y,width,44,new Color(.055f,.075f,.12f,.84f));bg.raycastTarget=false;
        return app.Label(title,8,0,width-16,44,size,Playground.Cream,bg.transform);
    }
    protected void Bar(string[] names,Action<int> action,int active=-1,int row=0){
        float w=Mathf.Min(135,(app.Right-app.Left)/names.Length);
        for(int i=0;i<names.Length;i++){
            int k=i;
            app.Button(names[i],195+(i-names.Length*.5f)*w+3,app.Bottom-50-row*58,w-6,48,()=>action(k),null,i==active);
        }
    }
    protected void Article(string title,string content,Action close){
        float h=app.Bottom-app.Top-80,w=Mathf.Min(660,app.WidthSafe-42);
        var bg=app.Panel(195-w/2,app.Top+60,w,h,Playground.Ink);
        app.Label(title,20,6,w-134,46,21,Playground.Mint,bg.transform,TextAnchor.MiddleLeft);
        app.Button("Done",w-103,6,94,45,close,bg.transform,true);
        var clip=app.Panel(20,65,w-40,h-85,Color.clear,bg.transform);
        clip.gameObject.AddComponent<RectMask2D>();
        var scroll=clip.gameObject.AddComponent<ScrollRect>();
        var label=app.Label(content,0,0,w-40,0,18,Playground.Cream,clip.transform,TextAnchor.UpperLeft,false);
        label.resizeTextForBestFit=false;label.supportRichText=false;
        label.rectTransform.sizeDelta=new Vector2(w-40,label.preferredHeight);
        scroll.content=label.rectTransform;scroll.horizontal=false;
    }
    public override void Resize(){Playground.Clear(app.ScreenUI);app.Choose();}
    public override void Close(){foreach(var o in owned)if(o)Destroy(o);owned.Clear();}
}

public class ToyStage:Studio
{
    [Serializable] class Notes {public int bones;public string[] names,notes;}
    Notes notes;
    GameScript script;
    Material mat;
    Transform shadow;
    float[] frame;
    readonly Matrix4x4[] pose=new Matrix4x4[120];
    bool running,slow;
    int index=-1;
    readonly bool[] disabled=new bool[12];
    Vector3 focus;
    public override void Begin(Playground host){
        app=host;string name=Id==37?"Kit":"Keeper";
        script=new GameScript(name+"Script");notes=JsonUtility.FromJson<Notes>(script.ReadState("info"));
        frame=new float[4+16*notes.bones];mat=Paint("ffffff",false);mat.EnableKeyword("JOINTS");
        mat.SetFloat("_Toon",Id==37?1:0);
        Show(Model(name,true),mat,Vector3.zero);
        cam.backgroundColor=Hex(Id==37?"e0e8c3":"e5c4a4");
        var ground=Paint(Id==37?"b9dabb":"eecf9d");
        Solid(PrimitiveType.Cylinder,ground,V(0,-.07f,0),V(6,.07f,6));
        shadow=Solid(PrimitiveType.Cylinder,Paint(Id==37?"8fb095":"b49078"),V(0,.002f,0),V(.44f,.001f,.27f));
        var edge=Paint(Id==37?"f6f1d9":"ad654d");
        for(int i=0;i<48;i++){
            float a=i*Mathf.PI/24;
            Solid(PrimitiveType.Cube,edge,V(Mathf.Sin(a)*2.5f,0,Mathf.Cos(a)*2.5f),V(.014f,.003f,.1f)).rotation=Quaternion.Euler(0,a*Mathf.Rad2Deg,0);
        }
        focus=V(0,.43f,0);Resize();Step(.001f);
    }
    public override void Resize(){
        base.Resize();
        Caption(index<0?"Drag left to move   ·   Drag right to orbit":notes.names[index],app.Top);
        Bar(new[]{"Jump","Wave","Take",running?"Walk":"Run",slow?"1×":"¼×",index<0?"Study":"Done"},i=>{
            if(i<3){script.Command(i);return;}
            if(i==3)running=!running;if(i==4)slow=!slow;if(i==5)index=index<0?0:-1;Resize();
        });
        if(index<0)return;
        Caption(notes.notes[index],app.Bottom-162,660,16);
        Bar(new[]{"‹",disabled[index]?"Enable":"Disable","›","Weight","Stretch"},i=>{
            if(i==0||i==2)index=(index+(i==0?11:1))%12;
            if(i==1){disabled[index]=!disabled[index];script.Command(10+index);}
            if(i>=3)script.Command(i);Resize();
        },1,1);
    }
    void Update(){
        InputFrame();if(Playground.Accept)script.Command(0);
        Step(Mathf.Min(Time.deltaTime,.04f)*(slow?.25f:1));
    }
    void Step(float dt){
        var v=Quaternion.Euler(0,yaw,0)*V(Move.x,0,Move.y);
        Marshal.Copy(script.Step(frame.Length*4,dt,v.x,-v.z,running?1:0,phase==2&&start.x>.42f?(point.x-.5f)*3:9,1-point.y),frame,0,frame.Length);
        for(int b=0;b<notes.bones;b++)for(int j=0;j<16;j++)pose[b][j]=frame[4+b*16+j];
        mat.SetMatrixArray("_Bones",pose);
        shadow.position=V(frame[0],.002f,-frame[2]);
        focus=Vector3.Lerp(focus,shadow.position+V(0,.54f+frame[1]*.36f,0)+v*(frame[3]*.14f),1-Mathf.Exp(-dt*9));
        Orbit(focus,index<0?2.34f:2.7f,39);
    }
    public override void Close(){script?.Dispose();base.Close();}
}
