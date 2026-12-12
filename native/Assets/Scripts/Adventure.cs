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
    bool Paris=>Title=="Libération";
    string SaveKey=>Paris?"liberation.hi":Slot;
    GameScript script;
    AudioSource music,callout;
    string[] tracks;
    int song;
    Vector2 third;
    Image yKey;
    Texture2D picture;
    PixelBatch batch;
    RenderTexture backdrop;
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
        if(Paris){
            tracks=Resources.Load<TextAsset>("Bundles/ParisTracks").text.Split('\n');
            // AdventureAudio's OnAudioFilterRead must have a single source.
            var clips=new GameObject("Music and voices");
            clips.transform.SetParent(transform,false);
            music=clips.AddComponent<AudioSource>();music.volume=.34f;
            callout=clips.AddComponent<AudioSource>();callout.volume=.8f;
        }
        int w=Paris?480:Qanat?512:256,h=Paris?270:Qanat?432:144;
        size=w*h*4;
        backdrop=new RenderTexture(14,10,0){filterMode=FilterMode.Bilinear,wrapMode=TextureWrapMode.Clamp};
        picture=new Texture2D(w,h,TextureFormat.RGBA32,false){filterMode=FilterMode.Point,wrapMode=TextureWrapMode.Clamp};
        string save=Qanat||Paris?PlayerPrefs.GetString(SaveKey,""):"";
#if UNITY_IOS && DEVELOPMENT_BUILD
        if(DeviceReview.Enabled)save="";
#endif
        script=new GameScript(Paris?"Paris":Title,Dig.Setup(h,save));
        if(Qanat)LoadArt(script);
        if(Paris)batch=new PixelBatch(true);
        Resize();
        Tick(0,Vector2.zero);
    }
    public static void LoadArt(GameScript game,string name="QanatArt")
    {
        var pack=Resources.Load<TextAsset>("Bundles/"+name);
        using var stream=new MemoryStream(pack.bytes);
        using var reader=new BinaryReader(stream);
        var texture=new Texture2D(2,2,TextureFormat.RGBA32,false);
        try{
            for(int i=0;stream.Position<stream.Length;i++){
                int length=reader.ReadInt32();
                if(length<=0||length>stream.Length-stream.Position||!texture.LoadImage(reader.ReadBytes(length)))
                    throw new InvalidDataException("Invalid "+name+" painting "+i);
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
        if((!Qanat&&!Paris)||script==null)return;
#if UNITY_IOS && DEVELOPMENT_BUILD
        if(DeviceReview.Enabled)return;
#endif
        if(checkpoint&&Qanat)script.Command(0);
        string json=script.ReadState("saveData");
        if(json==PlayerPrefs.GetString(SaveKey,""))return;
        if(json=="")PlayerPrefs.DeleteKey(SaveKey);else PlayerPrefs.SetString(SaveKey,json);
        PlayerPrefs.Save();
    }
    public override void Close()
    {
        Store(true);
        script?.Dispose();script=null;
        batch?.Dispose();batch=null;
        if(picture)Destroy(picture);
        if(backdrop)Destroy(backdrop);
    }
    protected override void OnApplicationPause(bool pause)
    {
        if(pause&&script!=null&&!paused)Pause(true);
    }
    void Pause(bool state)
    {
        paused=state;map=false;waiting=true;
        if(paused)Store(true);
        synth.enabled=!paused;
        if(Paris){
            if(paused){music.Pause();callout.Pause();}
            else {music.UnPause();callout.UnPause();}
        }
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
        Color gold=Playground.Hex("ffcf82"),mint=Playground.Mint,cream=Playground.Cream;
        // Use the entire short axis in landscape. Keep the complete painted
        // room (including the HUD) visible at its original aspect ratio.
        float ratio=(float)picture.width/picture.height;
        float width=Mathf.Min(app.Right-app.Left,(area-254)*ratio);
        if(app.Wide){
            width=Mathf.Min(app.WidthSafe,app.Height*ratio);
            // Continue the room palette behind the controls on wider displays.
            var fill=app.Node<RawImage>("Backdrop",-app.Edge,0,app.Span,app.Height);
            fill.texture=backdrop;fill.uvRect=new Rect(0,1,1,-1);
            fill.color=new Color(.23f,.23f,.29f,.8f);
            fill.raycastTarget=false;
        }
        // Reserve the HUD corners whenever a navigation button would obscure it.
        if(app.Wide&&app.Left+80>195-width/2)
            width=Mathf.Min(width,(app.Height-2*(top+48))*ratio);
        float height=width/ratio;
        float y=app.Wide?(app.Height-height)/2:top+54+(area-254-height)*.38f;
        float x=195-width/2;
        if(!app.Wide){
            app.Label(Title,85,top,Qanat?135:220,44,25,cream);
            app.Panel(x-4,y-4,width+8,height+8,Playground.Hex("444461"),null,5);
        }
        var screen=app.Node<RawImage>(Title,x,y,width,height);
        screen.texture=picture;screen.uvRect=new Rect(0,1,1,-1);
        if(Paris)screen.material=batch.Light;
        bool overlap=app.Wide&&app.Left+76>x;
        float controlsY=overlap&&top+48>y?y+.115f*height:top;
        app.Button("Pause",app.Right-72,controlsY,72,44,()=>Pause(true));
        if(Qanat)app.Button("Map",app.Right-150,controlsY,72,44,()=>map=true);
        float mid=app.Wide?bottom-114:Mathf.Lerp(y+height+78,bottom-96,.65f);
        if(app.Wide&&Qanat&&app.Left+158>x)mid=y+height*.6f;
        center=new Vector2(app.Left+82,mid);
        var pad=app.Panel(center.x-72,mid-72,144,144,Playground.Hex("2d3045"),null,72);
        var guide=Playground.Hex("494e68");
        app.Panel(14,59,116,26,guide,pad.transform);
        app.Panel(59,14,26,116,guide,pad.transform);
        knob=app.Panel(0,0,62,62,Playground.Hex("aab4d8"),null,31).rectTransform;
        float right=app.Right-42;
        primary=new Vector2(right,mid-20);secondary=new Vector2(right-76,mid+20);
        aKey=Key(primary,"A",mint);xKey=Key(secondary,"X",gold);
        if(Paris){
            third=new Vector2(right-16,mid-105);
            yKey=Key(third,"Y",cream);
            if(app.Wide)yKey.gameObject.AddComponent<CanvasGroup>().alpha=.63f;
        }
        if(app.Wide){
            foreach(var t in new[]{pad.transform,knob,aKey.transform,xKey.transform})
                t.gameObject.AddComponent<CanvasGroup>().alpha=.63f;
        }else app.Label(Paris?"A   Jump       X   Fire       Y   Throw":Qanat?"A   Talk / strike       X   Throw fluid       Y   Map":"A   Talk / strike       X   Roll",
            0,bottom-31,390,30,15,cream);
        Move(Vector2.zero,false,false);
        if(!paused)return;
        app.Panel(-app.Edge,0,app.Span,app.Height,new Color(0,0,0,.78f),null,0);
        float py=app.Height/2-120;
        app.Label("Paused",20,py,350,54,28,cream);
        app.Label(Qanat?"Progress saves on this device.":"Leaving ends this run.",20,py+51,350,32,16,gold);
        var resume=app.Button("Resume",70,py+98,250,50,()=>Pause(false),null,true);
        if(app.Wide||app.Pad)app.Choose(Playground.Highlight(resume));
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
            if(Paris&&Vector2.Distance(p,third)<42)map=true;
        }
        stick=Vector2.ClampMagnitude(stick,1);
        Move(stick,a,x);
        Tick(Time.deltaTime,stick,a,x,map||Input.GetKey(KeyCode.JoystickButton3));map=false;
    }
    public void Tick(float dt,Vector2 stick,bool a=false,bool x=false,bool journal=false)
    {
        var ptr=script.Step(Paris?PixelBatch.Bytes:size+1024,dt,stick.x,stick.y,a?1:0,x?1:0,journal?1:0);
        Marshal.Copy(ptr,header,0,header.Length);
        if(Paris)batch.Draw(ptr,picture);
        else{picture.LoadRawTextureData(ptr+1024,size);picture.Apply(false);}
        if(app.Wide&&(dt==0||Time.frameCount%6==0||!backdrop.IsCreated()))Graphics.Blit(picture,backdrop);
        synth.Queue(header);
        if(Paris){
            yKey.color=journal?Color.white:Playground.Cream;
            int next=(int)header[3],voice=(int)header[4];
            if(next!=song){
                music.Stop();song=next;
                if(song>0){
                    var track=tracks[song-1];
                    music.clip=Resources.Load<AudioClip>("Bundles/Paris_"+track);
                    music.loop=track!="over"&&track!="clear"&&track!="win";
                    music.Play();
                }
            }
            if(voice>0){
                callout.clip=Resources.Load<AudioClip>("Bundles/Paris_"+tracks[voice-1]);
                callout.Play();
            }
        }
        if(header[1]!=0)Store(false);
        if(header[2]!=0&&!Paris&&!Qanat)app.Open(6);
    }
}
