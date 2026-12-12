using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.UI;

public sealed class Paper:MeshGame
{
    [Serializable] class Chapter {public string title,speaker,body,hint;}
    [Serializable] class Progress {public Chapter chapter;public int found,total;}
    readonly List<Mesh> meshes=new();
    readonly Transform[] pieces=new Transform[15];
    readonly Vector3[] offsets=new Vector3[15];
    readonly float[] frame=new float[96];
    Texture2D print;
    Material paper;
    GameScript game;
    Vector2 center;
    RectTransform knob;
    Text status,title,body;
    GameObject story;
    int chapter;
    bool refresh;
    float orbit;
    public override void Begin(Playground host){
        app=host;
        game=new GameScript("Paper");
        print=new Texture2D(2,2,TextureFormat.RGBA32,false);
        print.LoadImage(Resources.Load<TextAsset>("Bundles/Prints").bytes,true);
        paper=new Material(Resources.Load<Shader>("Paper")){mainTexture=print};
        var bytes=Resources.Load<TextAsset>("Bundles/Spiral").bytes;
        int k=0;
        int Int(){k+=4;return BitConverter.ToInt32(bytes,k-4);}
        float Float(){k+=4;return BitConverter.ToSingle(bytes,k-4);}
        int total=Int();
        var indices=new int[0];
        for(int j=0;j<total;j++){
            int id=Int(),n=Int();
            var offset=new Vector3(Float(),Float(),Float());
            var mesh=new Mesh();meshes.Add(mesh);
            mesh.SetVertexBufferParams(n,new VertexAttributeDescriptor(VertexAttribute.Position),
                new VertexAttributeDescriptor(VertexAttribute.Color,VertexAttributeFormat.UNorm8,4),
                new VertexAttributeDescriptor(VertexAttribute.TexCoord0,VertexAttributeFormat.Float32,2));
            mesh.SetVertexBufferData(bytes,k,0,24*n);k+=24*n;
            if(indices.Length<n){indices=new int[n];for(int i=0;i<n;i++)indices[i]=i;}
            mesh.indexFormat=IndexFormat.UInt32;mesh.SetIndices(indices,0,n,MeshTopology.Triangles,0);
            mesh.UploadMeshData(true);
            var part=Show(mesh,paper);
            if(id>=0){pieces[id]=part;offsets[id]=offset;}
        }
        for(int i=10;i<15;i++)pieces[i].SetParent(pieces[0],false);
        cam.backgroundColor=Playground.Hex("f3e5b8");cam.nearClipPlane=1;cam.farClipPlane=175;
        cam.fieldOfView=26;
        Resize();Tick(0,Vector2.zero);
    }
    public override void Resize(){
        Playground.Clear(app.ScreenUI);app.Choose();
        for(int i=0;i<5;i++){
            int id=i;app.Button((i+1).ToString(),75+49*i,app.Top,45,44,()=>{chapter=id;game.Command(id);});
        }
        status=app.Label("",0,0,202,31,16,Playground.Cream,app.Panel(94,app.Top+49,202,31,Playground.Ink).transform);
        center=new Vector2(app.Left+67,app.Bottom-78);
        app.Panel(center.x-64,center.y-64,128,128,new Color(.1f,.06f,.03f,.63f),null,64);
        knob=app.Panel(center.x-22,center.y-22,44,44,Playground.Mint,null,22).rectTransform;
        float w=Mathf.Min(540,app.WidthSafe-154),h=Mathf.Min(196,app.Height*.38f);
        story=app.Panel(app.Right-w,app.Bottom-h,w,h,Playground.Cream).gameObject;
        title=app.Label("",8,4,w-82,36,20,Playground.Hex("853842"),story.transform);
        body=app.Label("",14,47,w-28,h-55,17,Playground.Ink,story.transform);
        app.Button("OK",w-72,3,68,43,()=>game.Command(-1),story.transform);
        refresh=true;
    }
    void Update(){
        var stick=Playground.Stick;
        for(int i=0;i<Input.touchCount;i++){
            var t=Input.GetTouch(i);
            if(t.phase is UnityEngine.TouchPhase.Canceled or UnityEngine.TouchPhase.Ended)continue;
            var p=app.UIPosition(new Vector2(t.position.x/Screen.width,1-t.position.y/Screen.height));
            if(Vector2.Distance(p,center)<138)stick=Vector2.ClampMagnitude(Vector2.Scale(p-center,new Vector2(1,-1))/50,1);
            else if(p.y>app.Top+90&&!story.activeSelf)orbit=Mathf.Clamp(orbit-t.deltaPosition.x*90/Screen.height,-55,55);
        }
        if(Playground.Accept)game.Command(-1);
        if(Input.GetKeyDown(KeyCode.JoystickButton5)||Input.GetKeyDown(KeyCode.JoystickButton4)){
            chapter=(chapter+(Input.GetKeyDown(KeyCode.JoystickButton5)?1:4))%5;game.Command(chapter);
        }
        knob.anchoredPosition=new Vector2(center.x-22,22-center.y)+stick*42;
        Tick(Time.deltaTime,stick);
    }
    public void Tick(float dt,Vector2 stick){
        Marshal.Copy(game.Step(frame.Length*4,dt,stick.x,stick.y,0),frame,0,frame.Length);
        var hero=new Vector3(frame[0],frame[1]+.02f,frame[2]);
        pieces[0].SetPositionAndRotation(hero,Quaternion.Euler(frame[6]*Mathf.Rad2Deg,frame[3]*Mathf.Rad2Deg,0));
        for(int i=1,k=8;i<=9;i++,k+=5){
            pieces[i].SetPositionAndRotation(new Vector3(frame[k],frame[k+1],frame[k+2]),Quaternion.Euler(0,frame[k+3]*Mathf.Rad2Deg,0));
            pieces[i].localScale=Vector3.one*frame[k+4];
        }
        float s=Mathf.Sin(frame[4]*2.1f)*frame[5];
        for(int i=10;i<15;i++){
            var p=offsets[i];
            if(i==10)p.y+=Mathf.Abs(Mathf.Sin(frame[4]*4.2f))*.0944f*frame[5];
            pieces[i].SetLocalPositionAndRotation(p,i==10?Quaternion.Euler(0,0,s*5.73f):
                Quaternion.Euler(s*(i<13?24:27.5f)*(i==11||i==14?-1:1),0,0));
        }
        var aim=hero+new Vector3(-1,1,-3);
        cam.transform.rotation=Quaternion.Euler(47,180+orbit,0);
        cam.transform.position=aim-cam.transform.forward*Mathf.Clamp(62/cam.aspect,36,68);
        if(!refresh&&frame[7]==0)return;
        var state=JsonUtility.FromJson<Progress>(game.ReadState("message"));
        status.text=state.found+"/5 chapters     "+state.total+"/5 Jiggies";
        story.SetActive(!string.IsNullOrEmpty(state.chapter?.title));
        if(story.activeSelf){
            title.text=state.chapter.title;
            body.text=state.chapter.speaker+"\n"+state.chapter.body+"\n"+state.chapter.hint;
            if(!refresh)app.Play(3);
        }
        refresh=false;
    }
    public override void Close(){
        game.Dispose();Destroy(print);Destroy(paper);foreach(var mesh in meshes)Destroy(mesh);
    }
}
