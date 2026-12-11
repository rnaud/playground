using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.UI;

[DefaultExecutionOrder(100)]
public class Flock:Experience
{
    ComputeShader sim;
    ComputeBuffer birds,grid;
    Material wings;
    int clear,deposit,fly,count;
    float time;
    Texture2D sky;
    Text amount;
    Vector2 cursor=new Vector2(.5f,.5f);
    public override void Begin(Playground host)
    {
        app=host;
        if(!SystemInfo.supportsComputeShaders){
            app.Label("This device needs compute shader support.",25,app.Height/2,340,60,18,Playground.Cream);
            app.Button("Back",20,app.Top,80,44,app.Home);
            enabled=false;return;
        }
        sim=Instantiate(Resources.Load<ComputeShader>("Flock"));
        wings=new Material(Resources.Load<Shader>("Wings"));
        grid=new ComputeBuffer(48*96,16);
        clear=sim.FindKernel("Clear");deposit=sim.FindKernel("Deposit");fly=sim.FindKernel("Fly");
        foreach(int k in new[]{clear,deposit,fly})sim.SetBuffer(k,"Grid",grid);
        sky=new Texture2D(512,1024,TextureFormat.RGB24,false);
        sky.wrapMode=TextureWrapMode.Clamp;
        var rand=new System.Random(2026);
        var pixels=new Color32[512*1024];
        var dusk=Playground.Hex("655887");var gold=Playground.Hex("ffab76");
        var rose=Playground.Hex("db8081");var shore=Playground.Hex("403349");
        for(int x=0;x<512;x++){
            float u=x/512f,ridge=.21f+Mathf.PerlinNoise(u*6,3)*.055f;
            for(int y=0;y<1024;y++){
                float v=y/1024f;
                float t=Mathf.Clamp01((v-.23f)*1.4f);
                Color c=Color.Lerp(Color.Lerp(gold,rose,t*3),dusk,t);
                float dx=u-.73f,dy=(v-.342f)*2;
                float d=Mathf.Sqrt(dx*dx+dy*dy);
                c=Color.Lerp(c,new Color(1,.88f,.61f),Mathf.Exp(-d*8)*.45f);
                if(d<.058f)c=Playground.Hex("fff3be");
                if(v<ridge)c=Color.Lerp(shore,rose,.26f);
                if(v<.216f+.044f*Mathf.PerlinNoise(4,u*9))c=shore;
                if(v<.202f){
                    float glow=Mathf.Exp(-Mathf.Abs(dx)*11)*Mathf.PerlinNoise(u*7,v*290);
                    c=Color.Lerp(shore,gold,v*1.65f+glow);
                }
                pixels[y*512+x]=c+Color.white*(float)(rand.NextDouble()-.5)*.018f;
            }
        }
        sky.SetPixels32(pixels);sky.Apply(false,true);
        Resize();SetCount(8192);
    }
    public override void Resize()
    {
        if(!sim)return;
        Playground.Clear(app.ScreenUI);
        app.Button("Exit",15,app.Top,60,44,app.Home);
        var button=app.Button("",215,app.Top,160,44,()=>SetCount(count==32768?2048:count*4));
        amount=button.GetComponentInChildren<Text>();
        amount.text=$"{count:N0} birds   +";
        app.Label(app.Wide?"Stick  Part the flock    A  Bird count    B  Exit":"Touch the sky to part the flock",20,app.Bottom-54,350,44,17,Playground.Cream);
    }
    void SetCount(int n)
    {
        count=n;birds?.Dispose();birds=new ComputeBuffer(n,16);
        var data=new Vector4[n];
        var rand=new System.Random(22);
        for(int i=0;i<n;i++){
            float a=(float)rand.NextDouble()*6.283f,r=Mathf.Sqrt((float)rand.NextDouble());
            data[i]=new Vector4(.45f+.32f*r*Mathf.Cos(a),.55f+.095f*r*Mathf.Sin(a),.18f,.024f*Mathf.Cos(a));
        }
        birds.SetData(data);sim.SetBuffer(deposit,"Birds",birds);sim.SetBuffer(fly,"Birds",birds);
        wings.SetBuffer("Birds",birds);wings.SetTexture("_Sky",sky);
        amount.text=$"{count:N0} birds   "+(count==32768?"−":"+");
    }
    void Update()
    {
        TouchPhase();
        if(Playground.Accept&&Time.frameCount>app.Entered)SetCount(count==32768?2048:count*4);
        float dt=Mathf.Min(Time.deltaTime,.04f),aspect=(float)Screen.height/Screen.width;
        var stick=Playground.Stick;
        bool moving=stick.sqrMagnitude>.01f;
        if(moving){
            cursor+=new Vector2(stick.x,-stick.y/aspect)*dt*.48f;
            point=cursor=new Vector2(Mathf.Clamp01(cursor.x),Mathf.Clamp01(cursor.y));
        }
        time+=dt;
        sim.SetFloat("StepSize",dt);sim.SetFloat("TimeNow",time);sim.SetFloat("Aspect",aspect);
        sim.SetVector("Pointer",new Vector4(point.x,1-point.y,held||moving?1:0,0));
        sim.Dispatch(clear,72,1,1);sim.Dispatch(deposit,count/64,1,1);sim.Dispatch(fly,count/64,1,1);
        wings.SetFloat("TimeNow",time);wings.SetFloat("Aspect",aspect);
        var rp=new RenderParams(wings){camera=cam,worldBounds=new Bounds(Vector3.zero,Vector3.one*100)};
        Graphics.RenderPrimitives(rp,MeshTopology.Triangles,count*6+3);
    }
    public override void Close(){birds?.Dispose();grid?.Dispose();Destroy(wings);Destroy(sim);Destroy(sky);}
}
