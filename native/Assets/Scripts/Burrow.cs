using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Runtime.InteropServices;
using UnityEngine;
using UnityEngine.UI;

[DefaultExecutionOrder(100)]
public class Burrow:TunnelGame
{
    [Serializable] class Forest{public int bones;public Tree[] instances;}
    [Serializable] class Tree{public int i;public float[] m;}
    const int Count=64*64*64;
    readonly float[] state=new float[1024];
    readonly byte[] volume=new byte[Count];
    readonly List<Mesh> models=new();
    GameScript script;
    Material paint;
    Transform[] parts;
    Texture3D soil,layer;
    Texture2D hills;
    Text status,hint,mode,drill;
    bool filling;

    Mesh Model(string name){var mesh=Load(name);models.Add(mesh);return mesh;}
    static void Pose(Transform t,float[] a,int i){
        // The exported geometry and world transforms both mirror the X axis.
        var right=new Vector3(a[i],-a[i+1],-a[i+2]);
        var up=new Vector3(-a[i+4],a[i+5],a[i+6]);
        var forward=new Vector3(-a[i+8],a[i+9],a[i+10]);
        t.SetPositionAndRotation(new Vector3(-a[i+12],a[i+13],a[i+14]),Quaternion.LookRotation(forward,up));
        t.localScale=new Vector3(right.magnitude,up.magnitude,forward.magnitude);
    }
    static Texture3D Channel()=>new Texture3D(64,64,64,TextureFormat.R8,false){wrapMode=TextureWrapMode.Clamp};
    public static void LoadWorld(GameScript game){
        var bytes=new byte[512*128*512];
        for(int i=0;i<2;i++){
            var source=Resources.Load<TextAsset>("Bundles/Soil"+i);
            using var stream=new GZipStream(new MemoryStream(source.bytes),CompressionMode.Decompress);
            int offset=0;
            while(offset<bytes.Length){
                int n=stream.Read(bytes,offset,bytes.Length-offset);
                if(n==0)throw new InvalidDataException("Incomplete Burrow landscape");
                offset+=n;
            }
            game.Paint(i,512,128*512,bytes);
            Resources.UnloadAsset(source);
        }
        var heights=Resources.Load<TextAsset>("Bundles/Hills").bytes;
        var field=new byte[512*512*4];
        for(int i=0;i<2;i++){
            Buffer.BlockCopy(heights,field.Length*i,field,0,field.Length);
            game.Paint(i+2,512,512,field);
        }
        game.Command(0);
    }
    public override void Begin(Playground host)
    {
        app=host;script=new GameScript("Burrow");
        LoadWorld(script);
        paint=new Material(Resources.Load<Shader>("Meadow"));
        land=new Material(Resources.Load<Shader>("Hill"));
        soil=Channel();layer=Channel();layer.filterMode=FilterMode.Point;
        hills=new Texture2D(512,512,TextureFormat.RFloat,false,true){wrapMode=TextureWrapMode.Clamp};
        hills.SetPixelData(Resources.Load<TextAsset>("Bundles/Hills").bytes,0);hills.Apply(false,true);
        land.SetTexture("_Hill",hills);land.SetTexture("_Ground",soil);land.SetTexture("_Layer",layer);
        cam.backgroundColor=Playground.Hex("93cce2");cam.fieldOfView=58;
        var forest=JsonUtility.FromJson<Forest>(Resources.Load<TextAsset>("Bundles/Copse").text);
        parts=new Transform[forest.bones];
        for(int i=0;i<parts.Length;i++)parts[i]=Show(Model("Mole"+i),paint);
        var trees=new Mesh[5];
        for(int i=0;i<trees.Length;i++)trees[i]=Model("Oak"+i);
        foreach(var tree in forest.instances)Pose(Show(trees[tree.i],paint),tree.m,0);
        Show(Model("Gems"),paint);Show(Model("Cellar"),paint);
        Resize();Tick(0,Vector2.zero,Vector2.zero,0);
    }
    public override void Resize()
    {
        Playground.Clear(app.ScreenUI);app.Choose();
        float w=Mathf.Min(app.WidthSafe-176,420);
        status=app.Label("",4,0,w-8,44,18,Playground.Cream,app.Panel(195-w/2,app.Top,w,44,Playground.Ink).transform);
        hint=app.Label("",10,app.Top+52,370,44,17,Playground.Cream);
        app.Button("Slice",app.Right-72,app.Top,72,44,()=>script.Command(3));
        Controls("Use");
        float y=app.Bottom-(app.WidthSafe<680?236:55);
        mode=app.Button("",22,y,112,48,Toggle,null,true).GetComponentInChildren<Text>();
        drill=app.Button("Drill",139,y,112,48,()=>script.Command(1)).GetComponentInChildren<Text>();
        app.Button("Sonar",256,y,112,48,()=>script.Command(2));
    }
    void Toggle()=>filling=!filling;
    void Update()
    {
        if(Time.frameCount<=app.Entered)return;
        if(Input.GetKeyDown(KeyCode.JoystickButton3))script.Command(1);
        if(Input.GetKeyDown(KeyCode.JoystickButton4))script.Command(2);
        if(Input.GetKeyDown(KeyCode.JoystickButton5))Toggle();
        if(Input.GetKeyDown(KeyCode.JoystickButton7))script.Command(3);
        ReadControls(Input.GetKey(KeyCode.JoystickButton8)?8:0);
    }
    void Upload(IntPtr ptr,Texture3D channel){
        Marshal.Copy(ptr,volume,0,Count);
        channel.SetPixelData(volume,0);channel.Apply(false);
    }
    public override void Tick(float dt,Vector2 move,Vector2 look,int flags)
    {
        if(filling&&(flags&1)!=0)flags=(flags&~1)|4;
        var packet=script.Step(4096+Count*2,dt,move.x,move.y,look.x,look.y,flags);
        var s=state;Marshal.Copy(packet,s,0,s.Length);
        if(s[0]!=0){Upload(packet+4096,soil);Upload(packet+4096+Count,layer);}
        var eye=cam.transform;
        eye.SetPositionAndRotation(new Vector3(-s[32],s[33],s[34]),
            Quaternion.LookRotation(new Vector3(s[28],-s[29],-s[30]),new Vector3(-s[24],s[25],s[26])));
        bool visible=s[5]>.36f&&Vector3.Distance(eye.position,new Vector3(-s[9],s[10],s[11]))>1.85f;
        for(int i=0;i<parts.Length;i++){
            int k=36+i*16;
            parts[i].gameObject.SetActive(visible&&s[k+15]>0);
            if(parts[i].gameObject.activeSelf)Pose(parts[i],s,k);
        }
        land.SetVector("_Corner",new Vector4(s[6],s[7],s[8],s[4]));
        land.SetVector("_Mole",new Vector4(-s[9],s[10],s[11],s[19]));
        app.Play((int)s[15]);
        status.text=$"{s[1]}/8   ·   {Mathf.Max(0,s[3]):F1} m   ·   Sack {s[2]:F1}/60";
        mode.text=filling?"Backfill":"Dig";
        drill.text=s[18]>0?$"Drill  {s[18]:F1}":"Drill";
        string dir=Mathf.Abs(s[14])<.15f?"Ahead":s[14]>0?"‹ Left":"Right ›";
        hint.text=s[17]>0?script.ReadState("message"):s[12]>0&&s[1]<8?$"{dir}   {s[13]:F0} m   ·   {s[16]:+0.0;-0.0;0} m":
            s[2]==0?"Drag to aim   ·   Hold Use to dig":"";
    }
    public override void Close(){
        script?.Dispose();Destroy(soil);Destroy(layer);Destroy(hills);Destroy(paint);Destroy(land);
        foreach(var m in models)Destroy(m);
    }
}
