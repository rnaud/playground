using System;
using System.Runtime.InteropServices;
using UnityEngine;
using UnityEngine.UI;

// Unity draws every frame. The platform web engine hosts the original GPU
// programs and model loaders, with no drawing surface or native JS bindings.
public sealed class ComputeStage:Studio
{
#if UNITY_IOS && !UNITY_EDITOR
    [DllImport("__Internal")] static extern void PGBegin(int game);
    [DllImport("__Internal")] static extern void PGStop();
    [DllImport("__Internal")] static extern string PGPoll(string json);
#elif UNITY_ANDROID && !UNITY_EDITOR
    AndroidJavaObject bridge;
#endif
    [Serializable] class Request {public string op,text;public int index;public float hour,x,y,z;}
    [Serializable] class Result {
        public bool ready,idle,held,end;
        public string status,error,line,xyz,pcm,joints;
        public string[] people;
        public float[] hand;
        public int[] indices;public int bones;
        public int score,day,rate,fps;
    }
    [Serializable] class Spot {public string name;public float x,y,z;}
    [Serializable] class Island {public Spot[] spots;}
    Spot[] spots;
    int person,score;
    bool Village=>Id==35;
    string pending,action,status;
    bool connected,ready,failed,idle,lab,gripping,ended,paused;
    float since,hour,elapsed;
    GameScript robot;
    Mesh stage;
    float[] data;
    Vector3[] parts;
    Color[] colors;
    int pattern;
    Vector3 hand;
    void DrawRobot(){
        Marshal.Copy(robot.Step(data.Length*4,Time.time,hand.x,hand.y,-hand.z,(lab?1:0)+(gripping?2:0),score),data,0,data.Length);
        int n=(int)data[0];
        bool changed=parts==null||parts.Length!=n;
        if(changed){stage.Clear();parts=new Vector3[n];colors=new Color[n];}
        for(int i=0;i<n;i++){
            int p=i*3+1,c=1+n*3+i*4;
            parts[i]=V(data[p],data[p+1],data[p+2]);
            colors[i]=new Color(data[c],data[c+1],data[c+2]);
        }
        stage.vertices=parts;stage.colors=colors;
        if(changed){var tris=new int[n];for(int i=0;i<n;i++)tris[i]=i;stage.triangles=tris;}
        stage.RecalculateNormals();stage.RecalculateBounds();
    }
    Vector3 goal;

    Mesh mesh;Vector3[] verts;
    TouchScreenKeyboard keyboard;
    AudioSource speaker;
    Text headline;
    float[] motion;
    int bones,fps;
    readonly Material[] villagers=new Material[7];
    readonly Matrix4x4[] pose=new Matrix4x4[120];
    public override void Begin(Playground host){
        app=host;
        cam.backgroundColor=Hex(Village?"77cdeb":"b4c0c3");
        if(Village){
            speaker=gameObject.AddComponent<AudioSource>();
            var mat=Paint("ffffff",false);
            Show(Model("Coast"),mat,Vector3.zero);
            Solid(PrimitiveType.Cube,Paint("2b92bd"),V(0,-.5f,0),V(620,.2f,620));
            spots=JsonUtility.FromJson<Island>(Data("Island").text).spots;
            for(int i=0;i<spots.Length;i++){
                var p=spots[i];
                villagers[i]=Paint("ffffff",false);villagers[i].EnableKeyword("JOINTS");
                Show(Model("Islander"+i,true),villagers[i],V(p.x,p.y,-p.z));
            }
            HidePose();pitch=27;Orbit(V(0,2,-6),30);
        }else{
            pitch=28;
            Orbit(V(0,.32f,0),2.56f);
            mesh=Own(new Mesh());mesh.MarkDynamic();
            Show(mesh,Paint("fb824a"),Vector3.zero);
            robot=new GameScript("Robot");stage=Own(new Mesh());stage.MarkDynamic();
            data=new float[1+7*24000];
            Show(stage,Paint("ffffff",false),Vector3.zero);
            hand=V(.1f,.64f,0);DrawRobot();
        }
        status=Village?"Village Life requires LFM 2.5, KittenTTS and SprongMotion. Download the models over Wi-Fi to begin.":"Jelly Delivery and Motion Lab use the NeDO solver. Connect to load its weights.";
        Resize();
    }
    void Connect(){
        Stop();
        failed=ready=idle=false;pending=null;action=lab?"lab":"load";connected=true;
        since=Time.unscaledTime;status="Starting WebGPU…";
#if UNITY_IOS && !UNITY_EDITOR
        PGBegin(Id);
#elif UNITY_ANDROID && !UNITY_EDITOR
        using var player=new AndroidJavaClass("com.unity3d.player.UnityPlayer");
        using var host=player.GetStatic<AndroidJavaObject>("currentActivity");
        bridge=new AndroidJavaObject("com.rnaud.playground.ComputeBridge",host,Id);
#else
        Fail("Open on a phone with WebGPU support.");
#endif
        Resize();
    }
    void Stop(){
        if(!connected)return;
        connected=false;
#if UNITY_IOS && !UNITY_EDITOR
        PGStop();
#elif UNITY_ANDROID && !UNITY_EDITOR
        bridge?.Call("stop");bridge?.Dispose();bridge=null;
#endif
    }
    void Fail(string message){Stop();ready=false;failed=true;status=message;Resize();}
    void Send(string op,string text=null){
        pending=JsonUtility.ToJson(new Request{op=op,text=text,index=person,hour=hour,x=goal.x,y=goal.y,z=-goal.z});
    }
    public override void Resize(){
        base.Resize();
        headline=Caption(Village?"Village Life":lab?"Motion Lab":"Jelly Delivery",app.Top);
        if(!ready){
            float w=Mathf.Min(500,app.WidthSafe-36);
            var bg=app.Panel(195-w/2,app.Height*.5f-98,w,196,Playground.Ink);
            headline=app.Label(status,20,8,w-40,116,18,Playground.Cream,bg.transform);
            if(!connected)app.Button(failed?"Retry":Village?"Load all three models":"Load NeDO",20,130,w-40,52,Connect,bg.transform,true);
            return;
        }
        if(Village){
            float w=Mathf.Min(670,app.WidthSafe-32);
            var panel=app.Panel(195-w/2,app.Bottom-202,w,140,Playground.Ink);
            app.Label(status,12,6,w-24,128,18,Playground.Cream,panel.transform);
            if(ended){Bar(new[]{"Next evening"},_=>Send("next"));return;}
            Bar(new[]{"‹","Talk","Deliver","Fetch","Jobs","›"},i=>{
                if(keyboard!=null||pending!=null||!idle)return;
                if(i==0||i==5){person=(person+(i==0?6:1))%7;status=spots[person].name;motion=null;HidePose();Resize();}
                if(i==1)keyboard=TouchScreenKeyboard.Open("",TouchScreenKeyboardType.Default,true,false,false,false,"Talk to "+spots[person].name,280);
                if(i>=2&&i<=4)Send(i==2?"deliver":i==3?"fetch":"list");
            });
        }else{
            if(lab)Bar(new[]{"Manual","Circle","Wave"},i=>{pattern=i;Resize();},pattern,1);
            Bar(new[]{gripping?"Release":"Grip","Lower","Lift",paused?"Resume":"Pause","Reset",lab?"Delivery":"Lab"},i=>{
                if(i==0)action="grip";
                if(i==1||i==2)goal.y=Mathf.Clamp(goal.y+(i==2?.12f:-.12f),.04f,1.16f);
                if(i==3){paused=!paused;Resize();}
                if(i>=4){if(i==5)lab=!lab;paused=false;Connect();}
            });
        }
    }
    static float[] Decode(string text){
        var bytes=Convert.FromBase64String(text);var f=new float[bytes.Length/4];
        Buffer.BlockCopy(bytes,0,f,0,bytes.Length);return f;
    }
    void Receive(Result r){
        if(!string.IsNullOrEmpty(r.error)){Fail(r.error);return;}
        if(!string.IsNullOrEmpty(r.status))headline.text=status=r.status;
        idle=r.idle;
        if(r.ready){ready=true;hour=14;ended=false;}
        if(!string.IsNullOrEmpty(r.xyz)){
            var p=Decode(r.xyz);
            if(r.ready){mesh.Clear();verts=new Vector3[p.Length/3];goal=V(r.hand[0],r.hand[1],-r.hand[2]);}
            for(int i=0;i<verts.Length;i++)verts[i]=V(p[3*i],p[3*i+1],p[3*i+2]);
            mesh.vertices=verts;if(r.ready)mesh.triangles=r.indices;mesh.RecalculateNormals();mesh.RecalculateBounds();
            hand=V(r.hand[0],r.hand[1],-r.hand[2]);
            score=r.score;

            if(r.ready||gripping!=r.held){gripping=r.held;Resize();}
            DrawRobot();
        }
        if(!string.IsNullOrEmpty(r.line)){
            status=r.line;ended=r.end;
            if(!string.IsNullOrEmpty(r.pcm)){
                var f=Decode(r.pcm);if(speaker.clip)Destroy(speaker.clip);
                speaker.clip=Own(AudioClip.Create("Speech",f.Length,1,r.rate,false));
                speaker.clip.SetData(f,0);speaker.Play();
                motion=Decode(r.joints);bones=r.bones;fps=r.fps;elapsed=0;
            }
            Resize();
        }
    }
    void HidePose(){
        for(int b=0;b<pose.Length;b++)pose[b]=Matrix4x4.identity;
        foreach(var m in villagers)if(m)m.SetMatrixArray("_Bones",pose);
    }
    void VillageFrame(){
        var p=spots[person];var center=V(p.x,p.y+.61f,-p.z);
        Orbit(center,4.4f);
        if(motion!=null){
            int frame=(int)(elapsed*fps);elapsed+=Time.deltaTime;
            if(bones<=0||bones>pose.Length||frame>=motion.Length/(bones*16)){motion=null;HidePose();}
            else{
                for(int i=0;i<bones;i++)for(int j=0;j<16;j++)pose[i][j]=motion[(frame*bones+i)*16+j];
                villagers[person].SetMatrixArray("_Bones",pose);
            }
        }
        if(keyboard!=null&&keyboard.status!=TouchScreenKeyboard.Status.Visible){
            if(keyboard.status==TouchScreenKeyboard.Status.Done&&!string.IsNullOrWhiteSpace(keyboard.text))Send("say",keyboard.text);
            keyboard=null;
        }
        if(!ended&&idle&&keyboard==null){
            hour+=Time.deltaTime/200;
            if(hour>=19.35f){ended=true;Send("end");}
        }
        headline.text=ended?"Festival eve":!idle?"Thinking…":spots[person].name+"   ·   "+(int)hour+":"+((int)(hour*60)%60).ToString("00");
    }
    void Update(){
        if(!connected)return;
        if(ready){
            InputFrame(Village,false);
            if(Village)VillageFrame();
            else{
                headline.text=lab?"Drag the scarf   ·   Lift and lower the grip":score>=3?"Three deliveries complete":score+" / 3   ·   Drag to the green pad, lower and release";
                if(lab&&pattern>0){
                    float t=Time.time;
                    goal=pattern==1?V(.23f+.17f*Mathf.Sin(t*2),.88f+.12f*Mathf.Cos(t*2),-.1f-.1f*Mathf.Sin(t*2)):
                        V(.23f+.17f*Mathf.Sin(t*2.4f),.94f+.035f*Mathf.Sin(t*4.8f),-.1f-.06f*Mathf.Sin(t*1.2f));
                }else if(phase==2)goal+=V(delta.x*3,0,-delta.y*2.7f);
                goal.x=Mathf.Clamp(goal.x,-1.1f,1.1f);goal.z=Mathf.Clamp(goal.z,-1,1);
                if(paused)return;
            }
        }
        if(idle&&pending==null&&(action!=null||!Village)){Send(action??"step");action=null;}
        string json=null;
#if UNITY_IOS && !UNITY_EDITOR
        json=PGPoll(idle&&pending!=null?pending:"null");
#elif UNITY_ANDROID && !UNITY_EDITOR
        json=bridge.Call<string>("poll",idle&&pending!=null?pending:"null");
#endif
        if(idle&&pending!=null){idle=false;pending=null;}
        if(!string.IsNullOrEmpty(json)){since=Time.unscaledTime;Receive(JsonUtility.FromJson<Result>(json));}
        else if(Time.unscaledTime-since>28)Fail("Could not reach the computation page. Check the connection and WebGPU support.");
    }
    public override void Close(){Stop();robot?.Dispose();if(keyboard!=null)keyboard.active=false;base.Close();}
}
