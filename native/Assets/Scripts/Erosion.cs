using UnityEngine;
using UnityEngine.UI;

// A CPU version of the terrain lab. Each cell sends a bounded amount of
// water and suspended sediment down its four pipes before any cell receives it.
[DefaultExecutionOrder(100)]
public class Erosion:Experience
{
    const int N=128,Count=N*N;
    readonly float[] rock=new float[Count],water=new float[Count],silt=new float[Count],
        change=new float[Count],transport=new float[Count],flow=new float[4*Count];
    readonly int[] offsets={1,-1,N,-N};
    readonly Color32[] pixels=new Color32[Count];
    readonly string[] tools={"Water","Raise","Lower","Spring"};
    readonly string[] names={"Range","Volcano","Mesa","Dunes","Slab"};
    readonly int[] springs=new int[16];
    Texture2D tex;
    Text title,rainText;
    RectTransform cursor;
    Vector2 pos=Vector2.one*.5f;
    int preset,tool,sources;
    bool rain;
    float size,top,clock;
    public override void Begin(Playground host)
    {
        app=host;
        tex=new Texture2D(N,N,TextureFormat.RGBA32,false){wrapMode=TextureWrapMode.Clamp};
        ResetLand();Resize();
    }
    void ResetLand()
    {
        sources=0;rain=false;
        System.Array.Clear(flow,0,flow.Length);
        for(int i=0;i<Count;i++){
            float u=(i%N+.5f)/N,v=(i/N+.5f)/N,x=u-.5f,y=v-.5f;
            float noise=Mathf.PerlinNoise(5*u+10,5*v+6)-.5f;
            float r=Mathf.Sqrt(x*x+y*y)+noise*.045f;
            float field=Mathf.PerlinNoise(3*u,3*v+2)-.5f-.25f*r+noise*.18f;
            float ripple=Mathf.Repeat((u*118+v*31+noise*9)/6.283f,1);
            float edge=Mathf.Clamp01((.5f-Mathf.Max(Mathf.Abs(x),Mathf.Abs(y)))*9);
            float h=preset switch{
                0=>Mathf.Lerp(-22,35+125*Mathf.Pow(1-Mathf.Abs(field*2),3)+noise*54-160*r,edge),
                1=>255*Mathf.Pow(Mathf.Max(0,1-r/.36f),1.75f)-95*Mathf.Exp(-r*r/.0011f)+
                   14*noise-24*Mathf.Clamp01((r-.24f)/.23f),
                2=>30-18*u+noise*7+(field>-.05f?42:0)+(field>.03f?58:0)+(field>.14f?38:0),
                3=>66-84*u+noise*9+Mathf.Min(ripple/.72f,(1-ripple)/.28f)*8.5f,
                _=>34+noise*.7f
            };
            rock[i]=h;water[i]=Mathf.Max(0,-h);silt[i]=0;
        }
        Paint();
    }
    public override void Resize()
    {
        Playground.Clear(app.ScreenUI);
        float full=Mathf.Max(app.Span,app.Height);
        var bg=app.Node<RawImage>("Backdrop",195-full/2,(app.Height-full)/2,full,full);
        bg.texture=tex;bg.color=new Color(.33f,.35f,.4f);bg.raycastTarget=false;
        float room=app.Bottom-app.Top-118;
        size=Mathf.Min(room,app.WidthSafe-24);top=app.Top+56+(room-size)/2;
        var board=app.Node<RawImage>("Watershed",195-size/2,top,size,size);
        board.texture=tex;board.raycastTarget=false;
        var name=app.Button("",125,app.Top,140,44,Next);
        title=name.GetComponentInChildren<Text>();
        app.Button("Reset",app.Right-76,app.Top,76,44,ResetLand);
        float w=Mathf.Min(110,(app.WidthSafe-28)/5);
        for(int i=0;i<tools.Length;i++){
            int n=i;
            app.Button(tools[i],195+(i-2.5f)*w,app.Bottom-48,w-4,46,()=>Select(n),null,i==tool);
        }
        rainText=app.Button("",195+1.5f*w,app.Bottom-48,w-4,46,()=>rain=!rain).GetComponentInChildren<Text>();
        cursor=app.Panel(0,0,10,10,Color.white,null,5).rectTransform;
        cursor.GetComponent<Image>().raycastTarget=false;
        cursor.gameObject.SetActive(app.Pad);
        Labels();
    }
    void Labels()
    {
        title.text=names[preset]+"   ›";rainText.text=rain?"Dry":"Rain";
        cursor.anchoredPosition=new Vector2(190+(pos.x-.5f)*size,5-top-(1-pos.y)*size);
    }
    void Next(){preset=(preset+1)%5;ResetLand();}
    void Select(int index){tool=index;Resize();}
    public void Brush(Vector2 p,float dt,bool press)
    {
        int x=Mathf.Clamp((int)(p.x*N),1,N-2),y=Mathf.Clamp((int)(p.y*N),1,N-2);
        if(tool==3){
            if(!press)return;
            int q=x+y*N;
            for(int i=0;i<sources;i++){
                int dx=springs[i]%N-x,dy=springs[i]/N-y;
                if(dx*dx+dy*dy<25){springs[i]=springs[--sources];return;}
            }
            if(sources<springs.Length)springs[sources++]=q;
            return;
        }
        for(int j=-6;j<=6;j++)for(int k=-6;k<=6;k++){
            if(x+k<1||x+k>N-2||y+j<1||y+j>N-2)continue;
            float v=Mathf.Max(0,1-(j*j+k*k)/36f)*dt;
            int q=x+k+(y+j)*N;
            if(tool==0)water[q]+=20*v;
            else rock[q]=Mathf.Clamp(rock[q]+(tool==1?85:-85)*v,-40,260);
        }
    }
    public void CheckTerrain()
    {
        for(int i=0;i<Count;i++)
            if(!(Mathf.Abs(rock[i]+water[i]+silt[i])<float.MaxValue)||water[i]<0||silt[i]<0)
                throw new System.Exception("Invalid erosion cell "+i);
    }
    public void Step()
    {
        for(int i=0;i<sources;i++)water[springs[i]]+=4;
        for(int y=1;y<N-1;y++)for(int x=1;x<N-1;x++){
            int i=y*N+x;
            float h=rock[i]+water[i],total=0;
            for(int k=0;k<4;k++){
                int j=i+offsets[k],pipe=4*i+k;
                total+=flow[pipe]=Mathf.Max(0,.8f*flow[pipe]+.12f*(h-rock[j]-water[j]));
            }
            float scale=Mathf.Min(1,water[i]/(total+.00001f));
            float concentration=silt[i]/(water[i]+.00001f);
            for(int k=0;k<4;k++){
                int j=i+offsets[k];
                float q=flow[i*4+k]*=scale;
                change[j]+=q;change[i]-=q;
                transport[j]+=q*concentration;transport[i]-=q*concentration;
            }
            float delta=Mathf.Clamp((total*scale*.45f-silt[i])*.12f,-.22f,.12f);
            if(delta<0)delta=Mathf.Max(delta,-silt[i]*(1-scale));
            rock[i]-=delta;transport[i]+=delta;
        }
        for(int i=0;i<Count;i++){
            bool edge=i<N||i>=Count-N||i%N==0||i%N==N-1;
            water[i]=edge?Mathf.Max(0,-rock[i]):Mathf.Max(0,water[i]+change[i]+(rain?.037f:-.007f));
            silt[i]=edge?0:Mathf.Max(0,silt[i]+transport[i]);
            change[i]=transport[i]=0;
        }
    }
    static readonly Color sand=Playground.Hex("edc27b"),clay=Playground.Hex("a85939"),ice=Playground.Hex("fff0ce"),
        shallow=Playground.Hex("4bcec1"),deep=Playground.Hex("16577e");
    void Paint()
    {
        for(int i=0;i<Count;i++){
            float h=rock[i],slope=i<N?0:(rock[i-1]+rock[i-N]-2*h);
            var c=h<82?Color.Lerp(sand,clay,h/82):Color.Lerp(clay,ice,(h-82)/84);
            c*=Mathf.Clamp(.96f+slope*.04f+.07f*Mathf.Sin(h*.74f),.42f,1.35f);
            c=Color.Lerp(c,Color.Lerp(shallow,deep,water[i]/15),water[i]*1.6f);
            c.a=1;pixels[i]=c;
        }
        for(int i=0;i<sources;i++)foreach(int offset in offsets)pixels[springs[i]+offset]=Color.white;
        tex.SetPixels32(pixels);tex.Apply(false);
    }
    void Update()
    {
        if(Time.frameCount<=app.Entered)return;
        float dt=Mathf.Min(.08f,Time.deltaTime);
        if(Input.GetKeyDown(KeyCode.JoystickButton2))Select((tool+1)%4);
        if(Input.GetKeyDown(KeyCode.JoystickButton3))rain=!rain;
        if(Input.GetKeyDown(KeyCode.JoystickButton5))Next();
        if(Input.GetKeyDown(KeyCode.JoystickButton4))ResetLand();
        int phase=TouchPhase();
        if(phase==1||phase==2){
            var p=app.UIPosition(point);
            pos=new Vector2((p.x-195)/size+.5f,1-(p.y-top)/size);
            if(pos.x>=0&&pos.x<=1&&pos.y>=0&&pos.y<=1)Brush(pos,dt,phase==1);
        }else{
            pos+=Playground.Stick*dt*.6f;pos=new Vector2(Mathf.Clamp01(pos.x),Mathf.Clamp01(pos.y));
            if(Input.GetButton("Submit"))Brush(pos,dt,Playground.Accept);
        }
        Labels();
        clock+=dt;
        if(clock>=.04f){while(clock>=.04f){clock-=.04f;Step();}Paint();}
    }
    public override void Close(){Destroy(tex);}
}
