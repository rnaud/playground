using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.UI;

public sealed class Verdigris:Experience
{
    const int Limit=8192;
    const string SaveKey="verdigris.save";
    readonly float[] data=new float[256+Limit*16];
    readonly Vector3[] positions=new Vector3[Limit*4];
    readonly Vector2[] uv=new Vector2[Limit*4];
    readonly Color[] colors=new Color[Limit*4];
    readonly Vector4[] lights=new Vector4[16],hues=new Vector4[16];
    readonly int[] indices=VoxelLibrary.Indices(Limit*4);
    readonly List<(int first,int id)> runs=new();
    readonly Dictionary<int,Material> textures=new();
    readonly List<int> retired=new();
    readonly HashSet<int> active=new();
    readonly Vector2[] actions=new Vector2[4];
    readonly string[] labels={"Jump","Strike","Dash","Skill"};
    Vector2 origin;
    RectTransform knob;
    Mesh mesh;
    GameScript game;
    RenderTexture target,backdrop;
    CommandBuffer buffer;
    Shader shader;
    bool review;
    public override void Begin(Playground host){
        app=host;
#if UNITY_IOS && DEVELOPMENT_BUILD
        review=DeviceReview.Enabled;
#endif
        game=new GameScript("Verdigris",Dig.Setup(270,review?"":PlayerPrefs.GetString(SaveKey,"")));
        shader=Resources.Load<Shader>("Wren");
        mesh=new Mesh();mesh.MarkDynamic();
        target=new RenderTexture(480,270,0){filterMode=FilterMode.Point};
        backdrop=new RenderTexture(14,10,0){filterMode=FilterMode.Bilinear,wrapMode=TextureWrapMode.Clamp};
        buffer=new CommandBuffer{name="Verdigris"};
        Resize();Tick(0,Vector2.zero,0);
    }
    public override void Resize(){
        Playground.Clear(app.ScreenUI);app.Choose();
        var fill=app.Node<RawImage>("Backdrop",-app.Edge,0,app.Span,app.Height);
        fill.texture=backdrop;fill.color=new Color(.45f,.5f,.5f);
        float scale=Mathf.Min(app.Span/480,app.Height/270);
        app.Node<RawImage>("Causeway",195-240*scale,app.Height/2-135*scale,480*scale,270*scale).texture=target;
        app.Button("Map",app.Right-155,app.Top,76,44,()=>game.Command(5));
        app.Button("Pause",app.Right-75,app.Top,75,44,()=>game.Command(4));
        origin=new Vector2(app.Left+70,app.Bottom-78);
        var glass=new Color(.025f,.06f,.08f,.6f);
        app.Panel(origin.x-63,origin.y-63,126,126,glass,null,63);
        knob=app.Panel(origin.x-23,origin.y-23,46,46,Playground.Mint,null,23).rectTransform;
        for(int i=0;i<4;i++){
            var p=actions[i]=new Vector2(app.Right-43-87*(i%2),app.Bottom-44-87*(i/2));
            app.Label(labels[i],0,0,80,80,18,Playground.Cream,app.Panel(p.x-40,p.y-40,80,80,glass,null,40).transform);
        }
    }
    void Update(){
        int flags=(Input.GetButton("Submit")?1:0)|(Input.GetKey(KeyCode.JoystickButton2)?2:0)|
            (Input.GetKey(KeyCode.JoystickButton5)?4:0)|(Input.GetKey(KeyCode.JoystickButton3)?8:0)|
            (Input.GetKey(KeyCode.JoystickButton7)?16:0)|(Input.GetKey(KeyCode.JoystickButton6)?32:0);
        Vector2 move=Playground.Stick;
        for(int i=0;i<Input.touchCount;i++){
            var t=Input.GetTouch(i);
            if(t.phase is UnityEngine.TouchPhase.Ended or UnityEngine.TouchPhase.Canceled)continue;
            var p=app.UIPosition(new Vector2(t.position.x/Screen.width,1-t.position.y/Screen.height));
            if(Vector2.Distance(p,origin)<125)move=Vector2.ClampMagnitude(Vector2.Scale(p-origin,new Vector2(1,-1))/48,1);
            for(int j=0;j<4;j++)if(Vector2.Distance(p,actions[j])<44)flags|=1<<j;
        }
        knob.anchoredPosition=new Vector2(origin.x-23,23-origin.y)+move*40;
        Tick(Time.deltaTime,move,flags);
    }
    static readonly int[] maps={Shader.PropertyToID("_Art"),Shader.PropertyToID("_Normal"),Shader.PropertyToID("_Glow")};
    void Upload(int id,int w,int h){
        if(!textures.TryGetValue(id,out var mat)){
            textures[id]=mat=new Material(shader);
            foreach(int key in maps)mat.SetTexture(key,new Texture2D(w,h,TextureFormat.RGBA32,false,true){filterMode=FilterMode.Point,wrapMode=TextureWrapMode.Clamp});
        }
        foreach(int key in maps){
            var tex=(Texture2D)mat.GetTexture(key);
            tex.LoadRawTextureData(game.Room(w*h*4),w*h*4);tex.Apply(false);
        }
    }
    void Drop(Material m){foreach(int key in maps)Destroy(m.GetTexture(key));Destroy(m);}
    Vector4 Value(int k,float alpha=1)=>new Vector4(data[k],data[k+1],data[k+2],alpha);
    public void Tick(float dt,Vector2 move,int flags){
        IntPtr packet=game.Step(data.Length*4,dt,move.x,move.y,flags);
        Marshal.Copy(packet,data,0,256);
        int n=(int)data[0];Marshal.Copy(packet+1024,data,256,n*16);
        if(data[1]>0&&!review){PlayerPrefs.SetString(SaveKey,game.ReadState("saveData"));PlayerPrefs.Save();}
        app.Play((int)data[2]);active.Clear();runs.Clear();
        for(int i=0,j=256;i<n;i++,j+=16){
            int id=(int)data[j],v=i*4;
            if(data[j+1]>0)Upload(id,(int)data[j+1],(int)data[j+2]);
            active.Add(id);
            if(i==0||runs[runs.Count-1].id!=id)runs.Add((i,id));
            for(int c=0;c<4;c++){
                bool right=c==1||c==2,down=c>1;
                positions[v+c]=new Vector3(data[j+3]+(right?data[j+5]:0),data[j+4]+(down?data[j+6]:0),data[j+15]);
                uv[v+c]=new Vector2(data[j+(right?9:7)],data[j+(down?10:8)]);
                colors[v+c]=Value(j+11,data[j+14]);
            }
        }
        retired.Clear();foreach(var pair in textures)if(!active.Contains(pair.Key))retired.Add(pair.Key);
        foreach(int id in retired){Drop(textures[id]);textures.Remove(id);}
        mesh.Clear();mesh.SetVertices(positions,0,n*4);mesh.SetColors(colors,0,n*4);mesh.SetUVs(0,uv,0,n*4);
        mesh.subMeshCount=runs.Count;
        for(int i=0;i<runs.Count;i++){
            int first=runs[i].first,end=i+1<runs.Count?runs[i+1].first:n;
            mesh.SetTriangles(indices,first*6,(end-first)*6,i,false);
        }
        for(int i=0;i<data[6];i++){
            lights[i]=Value(32+8*i,data[35+8*i]);hues[i]=Value(36+8*i,data[39+8*i]);
        }
        buffer.Clear();buffer.SetRenderTarget(target);
        buffer.ClearRenderTarget(false,true,Value(8));
        buffer.SetGlobalVector("_WrenFog",Value(14,data[6]));
        buffer.SetGlobalVector("_WrenAmbient",Value(17,data[7]));
        buffer.SetGlobalVector("_WrenFlash",Value(20,data[5]));
        buffer.SetGlobalVector("_WrenFade",Value(23,data[3]));
        buffer.SetGlobalFloat("_WrenDim",data[4]);
        buffer.SetGlobalVectorArray("_WrenLights",lights);buffer.SetGlobalVectorArray("_WrenHues",hues);
        for(int i=0;i<runs.Count;i++)buffer.DrawMesh(mesh,Matrix4x4.identity,textures[runs[i].id],i,0);
        Graphics.ExecuteCommandBuffer(buffer);
        if(!backdrop.IsCreated()||Time.frameCount%6==0)Graphics.Blit(target,backdrop);
    }
    public override void Close(){
        game.Dispose();buffer.Release();Destroy(mesh);target.Release();Destroy(target);backdrop.Release();Destroy(backdrop);
        foreach(var m in textures.Values)Drop(m);
    }
}
