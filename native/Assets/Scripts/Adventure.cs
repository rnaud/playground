using System;
using System.IO;
using System.Runtime.InteropServices;
using UnityEngine;
using UnityEngine.UI;

[DefaultExecutionOrder(100)]
public class Adventure : Experience
{
    const string Slot="qanat.save.v1";
    public string Title;
    bool Qanat=>Title=="Qanat";
    GameScript script;
    Texture2D picture;
    readonly float[] header=new float[256];
    RectTransform knob;
    Vector2 center,primary,secondary;
    Image aKey,xKey;
    bool paused,map,waiting;
    AdventureAudio synth;
    int size;

    public override void Begin(Playground host)
    {
        app=host;
        synth=gameObject.AddComponent<AdventureAudio>();
        int w=Qanat?512:256,h=Qanat?432:144;
        size=w*h*4;
        picture=new Texture2D(w,h,TextureFormat.RGBA32,false){filterMode=FilterMode.Point,wrapMode=TextureWrapMode.Clamp};
        string save=Qanat?PlayerPrefs.GetString(Slot,""):"";
#if UNITY_IOS && DEVELOPMENT_BUILD
        if(DeviceReview.Enabled)save="";
#endif
        script=new GameScript(Title,Dig.Setup(h,save));
        if(Qanat)LoadArt(script);
        Resize();
        Tick(0,Vector2.zero);
    }
    public static void LoadArt(GameScript game)
    {
        var pack=Resources.Load<TextAsset>("Bundles/QanatArt");
        using var stream=new MemoryStream(pack.bytes);
        using var reader=new BinaryReader(stream);
        var texture=new Texture2D(2,2,TextureFormat.RGBA32,false);
        try{
            for(int i=0;stream.Position<stream.Length;i++){
                int length=reader.ReadInt32();
                if(length<=0||length>stream.Length-stream.Position||!texture.LoadImage(reader.ReadBytes(length)))
                    throw new InvalidDataException("Invalid Qanat painting "+i);
                int w=texture.width,h=texture.height;
                var pixels=texture.GetPixels32();
                var rgba=new byte[w*h*4];
                // Unity's textures start at the bottom left. JS paints top to bottom.
                var src=MemoryMarshal.AsBytes(pixels.AsSpan());
                for(int row=0;row<h;row++)
                    src.Slice(row*w*4,w*4).CopyTo(rgba.AsSpan((h-row-1)*w*4));
                game.Paint(i,w,h,rgba);
            }
        }finally{
            if(Application.isPlaying)Destroy(texture);else DestroyImmediate(texture);
            Resources.UnloadAsset(pack);
        }
    }
    void Store(bool checkpoint)
    {
        if(!Qanat||script==null)return;
#if UNITY_IOS && DEVELOPMENT_BUILD
        if(DeviceReview.Enabled)return;
#endif
        if(checkpoint)script.Command(0);
        string json=script.ReadState("saveData");
        if(json==PlayerPrefs.GetString(Slot,""))return;
        if(json=="")PlayerPrefs.DeleteKey(Slot);else PlayerPrefs.SetString(Slot,json);
        PlayerPrefs.Save();
    }
    public override void Close()
    {
        Store(true);
        script?.Dispose();script=null;
        if(picture)Destroy(picture);
    }
    public override bool OnBack(){Pause(!paused);return true;}
    protected override void OnApplicationPause(bool pause)
    {
        if(pause&&script!=null&&!paused)Pause(true);
    }
    void Pause(bool state)
    {
        paused=state;map=false;waiting=true;
        if(paused)Store(true);
        synth.enabled=!paused;
        Resize();
    }
    Image Key(Vector2 p,string name,Color color)
    {
        var key=app.Panel(p.x-34,p.y-34,68,68,color,null,34);
        app.Label(name,0,0,68,68,26,Playground.Ink,key.transform);
        return key;
    }
    public override void Resize()
    {
        Playground.Clear(app.ScreenUI);app.Choose();
        float top=app.Top,bottom=app.Bottom,area=bottom-top;
        bool side=app.Wide&&app.Span>=920;
        float edge=side?Mathf.Min(app.Edge-12,425):0;
        Color gold=Playground.Hex("ffcf82"),mint=Playground.Mint,cream=Playground.Cream;
        app.Button("Pause",12-edge,top,72,44,()=>Pause(true));
        app.Label(Title,85,top,220,44,25,cream);
        if(Qanat)app.Button("Map",306+edge,top,72,44,()=>map=true);
        float ratio=(float)picture.width/picture.height;
        float width=Mathf.Min(side?app.Span-364:app.Wide?548:378,(area-(side?88:264))*ratio);
        float height=width/ratio;
        float y=top+54+Mathf.Max(0,area-(side?70:264)-height)*(side?.5f:.38f);
        float x=195-width/2;
        app.Panel(x-4,y-4,width+8,height+8,Playground.Hex("444461"),null,5);
        var screen=app.Node<RawImage>(Title,x,y,width,height);
        screen.texture=picture;screen.uvRect=new Rect(0,1,1,-1);
        float mid=side?app.Height*.56f:Mathf.Lerp(y+height+78,bottom-96,.65f);
        center=new Vector2(side?195-width/2-94:91,mid);
        app.Panel(center.x-72,mid-72,144,144,Playground.Hex("2d3045"),null,72);
        var guide=Playground.Hex("494e68");
        app.Panel(center.x-58,mid-13,116,26,guide);
        app.Panel(center.x-13,mid-58,26,116,guide);
        knob=app.Panel(0,0,62,62,Playground.Hex("aab4d8"),null,31).rectTransform;
        float right=side?195+width/2+126:338;
        primary=new Vector2(right,mid-20);secondary=new Vector2(right-76,mid+20);
        aKey=Key(primary,"A",mint);xKey=Key(secondary,"X",gold);
        app.Label(Qanat?"A   Talk / strike       X   Throw fluid       Y   Map":"A   Talk / strike       X   Roll",
            0,side?bottom-25:bottom-31,390,30,15,cream);
        Move(Vector2.zero,false,false);
        if(!paused)return;
        app.Panel(-app.Edge,0,app.Span,app.Height,new Color(0,0,0,.78f),null,0);
        float py=app.Height/2-120;
        app.Label("Paused",20,py,350,54,28,cream);
        app.Label(Qanat?"Progress saves on this device.":"Leaving ends this run.",20,py+51,350,32,16,gold);
        var resume=app.Button("Resume",70,py+98,250,50,()=>Pause(false),null,true);
        var exit=app.Button("Back to library",70,py+160,250,50,app.Home);
        if(app.Wide)app.Choose(Playground.Highlight(resume),Playground.Highlight(exit));
    }
    void Move(Vector2 stick,bool a,bool x)
    {
        var p=center+new Vector2(stick.x,-stick.y)*40;
        knob.anchoredPosition=new Vector2(p.x-31,31-p.y);
        aKey.color=a?Color.white:Playground.Mint;
        xKey.color=x?Color.white:Playground.Hex("ffcf82");
    }
    void Update()
    {
        if(paused||Time.frameCount<=app.Entered)return;
        if(waiting||Time.frameCount==app.Entered+1){
            waiting=Input.GetButton("Submit")||Input.GetMouseButton(0);
            if(waiting)return;
        }
        if(Input.GetKeyDown(KeyCode.JoystickButton7)||Input.GetKeyDown(KeyCode.JoystickButton10)){Pause(true);return;}
        var stick=Playground.Stick;
        bool a=Input.GetButton("Submit"),x=Input.GetKey(KeyCode.JoystickButton2);
        int count=Input.touchCount;
        for(int i=0;i<count||(count==0&&i==0&&Input.GetMouseButton(0));i++){
            if(count>0&&(Input.GetTouch(i).phase==UnityEngine.TouchPhase.Ended||Input.GetTouch(i).phase==UnityEngine.TouchPhase.Canceled))continue;
            Vector2 p=count>0?Input.GetTouch(i).position:(Vector2)Input.mousePosition;
            p=new Vector2(p.x*app.Span/Screen.width-app.Edge,app.Height-p.y*app.Height/Screen.height);
            Vector2 delta=p-center;
            if(delta.magnitude<118)stick=new Vector2(delta.x,-delta.y)/44;
            if(Vector2.Distance(p,primary)<42)a=true;
            if(Vector2.Distance(p,secondary)<42)x=true;
        }
        stick=Vector2.ClampMagnitude(stick,1);
        Move(stick,a,x);
        Tick(Time.deltaTime,stick,a,x,map||Input.GetKey(KeyCode.JoystickButton3));map=false;
    }
    public void Tick(float dt,Vector2 stick,bool a=false,bool x=false,bool journal=false)
    {
        var ptr=script.Step(size+1024,dt,stick.x,stick.y,a?1:0,x?1:0,journal?1:0);
        Marshal.Copy(ptr,header,0,header.Length);
        picture.LoadRawTextureData(ptr+1024,size);
        picture.Apply(false);
        synth.Queue(header);
        if(header[1]!=0)Store(false);
        if(header[2]!=0)app.Open(6);
    }
}
