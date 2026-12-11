using System;
using System.Runtime.InteropServices;
using UnityEngine;
using UnityEngine.UI;

[DefaultExecutionOrder(100)]
public class Chimes : Experience
{
    [Serializable] class Tuning {
        public string name,element,accent;
        public string[] bg;
        public float[] rods,hum,hues;
        public float p2,sustain,sat,humGain;
    }
    Tuning tuning;
    GameScript script;
    AudioSource voice;
    AudioClip[] notes=new AudioClip[8];
    RectTransform[] rods=new RectTransform[8];
    RawImage[] bars=new RawImage[8];
    Image[] lights=new Image[8];
    float[] pose=new float[16],energy=new float[8];
    int[] melody=new int[8];
    int instrument=1,wind=1,focus=-1,previous=-1,pending=-1,length,played,response;
    Text message,windText,echoText;
    float nextNote,nextMove,width,y0,y1;
    Texture2D metal,sky;
    Color accent;
    bool listen;

    public override void Begin(Playground host)
    {
        app=host;voice=gameObject.AddComponent<AudioSource>();
        script=new GameScript("Chimes");
        metal=new Texture2D(64,256,TextureFormat.RGBA32,false);
        for(int x=0;x<64;x++)for(int y=0;y<256;y++){
            float u=x/63f;
            float sheen=.52f+.41f*Mathf.Sin(u*Mathf.PI)+.55f*Mathf.Exp(-Mathf.Pow((u-.31f)*14,2));
            if(y<3||y>252||y==9||y==240)sheen*=.56f;
            if(y==4||y==11||y==239)sheen=1.4f;
            metal.SetPixel(x,y,new Color(sheen,sheen,sheen,1));
        }
        metal.Apply(false,true);
        sky=new Texture2D(256,256,TextureFormat.RGBA32,false);
        sky.wrapMode=TextureWrapMode.Clamp;
        Tune(1);
    }
    // Sum the measured inharmonic partials plus the bamboo body resonance.
    AudioClip Tone(int id)
    {
        const int rate=32000;
        var samples=new float[rate*3];
        double f=tuning.rods[id];
        void Add(double hz,double level,double decay){
            if(hz>rate*.48)return;
            double phase=2*Math.PI*hz/rate,step=2*Math.Cos(phase),a=0,b=Math.Sin(phase);
            double env=level,fall=Math.Exp(-1/(rate*decay*tuning.sustain));
            for(int i=0;i<samples.Length;i++){
                samples[i]+=(float)(b*env);
                double next=b*step-a;a=b;b=next;env*=fall;
            }
        }
        Add(f,.27,.76);Add(f*2.78,.27*tuning.p2,.36);Add(f*5.45,.055,.16);Add(f*8.97,.02,.08);
        foreach(float h in tuning.hum)Add(h,.14*tuning.humGain,.25);
        for(int i=0;i<samples.Length;i++)
            samples[i]*=Mathf.Min(1,i/85f)*Mathf.Min(1,(samples.Length-i)/2000f);
        var clip=AudioClip.Create("Chime "+id,samples.Length,1,rate,false);
        clip.SetData(samples,0);return clip;
    }
    void Tune(int id)
    {
        length=0;listen=false;pending=-1;instrument=id;
        voice.Stop();script.Command(id);
        tuning=JsonUtility.FromJson<Tuning>(script.ReadState("tuning"));
        accent=Playground.Hex(tuning.accent.Substring(1));
        for(int i=0;i<8;i++){
            if(notes[i])Destroy(notes[i]);
            notes[i]=Tone(i);energy[i]=0;
        }
        Color a=Playground.Hex(tuning.bg[0].Substring(1)),b=Playground.Hex(tuning.bg[1].Substring(1));
        for(int x=0;x<256;x++)for(int y=0;y<256;y++){
            float t=y/255f,u=x/255f;
            Color c=Color.Lerp(b,a,t);
            for(int j=0;j<3;j++){
                float ridge=.36f-.074f*j+.083f*Mathf.Sin(8*u+2*j)+Mathf.PerlinNoise(5*u,j)*.065f;
                if(t<ridge)c=Color.Lerp(a,b,.43f+j*.25f);
            }
            sky.SetPixel(x,y,c);
        }
        sky.Apply();
        Resize();
    }
    public override void Resize()
    {
        Playground.Clear(app.ScreenUI);
        var bg=app.Node<RawImage>("Dusk",-app.Edge,0,app.Span,app.Height);
        bg.texture=sky;bg.raycastTarget=false;
        var stars=new System.Random(7);
        for(int i=0;i<46;i++){
            float size=1+i%3;
            app.Panel((float)stars.NextDouble()*app.Span-app.Edge,(float)stars.NextDouble()*app.Height*.7f,
                size,size,new Color(1,1,1,.42f)).raycastTarget=false;
        }
        app.Button("Exit",12,app.Top,58,44,app.Home);
        app.Label(tuning.name,75,app.Top-1,240,46,28,Playground.Cream);
        app.Button("Tune",318,app.Top,60,44,()=>Tune((instrument+1)%8));
        message=app.Label("",0,app.Top+57,390,46,18,accent);
        width=app.Wide?Mathf.Min(720,app.Span-80):372;
        y0=app.Top+125;y1=app.Bottom-112;
        float pitch=width/8;
        app.Panel(191-width/2,y0-7,width+8,12,accent,null,6).raycastTarget=false;
        for(int i=0;i<8;i++){
            float h=(y1-y0)*Mathf.Pow(tuning.rods[0]/tuning.rods[i],.32f);
            float x=195+(i-3.5f)*pitch;
            var arm=app.Node<CanvasGroup>("Pendulum",x,y0,0,0);
            rods[i]=(RectTransform)arm.transform;
            float cord=30;
            app.Panel(-1,0,2,cord,new Color(.9f,.82f,.62f,.75f),rods[i],0).raycastTarget=false;
            var bar=app.Node<RawImage>("Bell",-pitch*.32f,cord,pitch*.64f,h-cord,rods[i]);
            bars[i]=bar;bar.texture=metal;bar.raycastTarget=false;
            bar.color=Color.HSVToRGB(Mathf.Lerp(tuning.hues[0],tuning.hues[1],i/7f)/360,tuning.sat*.008f,1);
            lights[i]=app.Panel(-11,h+6,22,22,accent,rods[i],11);
            lights[i].raycastTarget=false;
            app.Label((i+1).ToString(),0,0,22,22,13,Playground.Ink,lights[i].transform);
        }
        windText=app.Button("",14,app.Bottom-50,165,48,Breeze).GetComponentInChildren<Text>();
        echoText=app.Button("",187,app.Bottom-50,189,48,Echo,null,true).GetComponentInChildren<Text>();
        if(app.Wide)app.Label("Stick  Choose    A  Ring    X  Wind    Y  Echo    R1  Tune", -125,app.Bottom-84,640,27,15,Playground.Cream);
        Hint();
    }
    void Hint()
    {
        windText.text=length>0?"Free play":wind==0?"Wind off":wind==1?"Soft breeze":"Strong breeze";
        echoText.text=length==0?"Play echo":listen?"Listen…":"Repeat melody";
        message.text=length==0?"Brush the eight chimes":listen?$"Listen to {length} notes":$"Your turn    {response} / {length}";
    }
    void Breeze(){if(length>0){length=0;listen=false;}else wind=(wind+1)%3;Hint();}
    void Echo(){
        if(length==0){
            length=3;
            for(int i=0;i<melody.Length;i++)melody[i]=UnityEngine.Random.Range(0,8);
        }
        response=played=0;listen=true;nextNote=Time.time+.42f;Hint();
    }
    void Ring(int i,float amplitude){
        voice.PlayOneShot(notes[i],Mathf.Clamp(amplitude,.09f,.9f));energy[i]=1;
    }
    public void PlayKey(int i)
    {
        if(listen)return;
        Ring(i,.9f);pending=i;
        if(length==0)return;
        if(melody[response]!=i){Echo();message.text="Try again. Listen…";return;}
        response++;Hint();
        if(response==length){
            if(length==8){length=0;Hint();message.text="All eight notes!";}
            else {length++;Echo();nextNote=Time.time+1.1f;message.text="Perfect! One more note…";}
        }
    }
    void Update()
    {
        if(Time.frameCount==app.Entered)return;
        if(Input.GetKeyDown(KeyCode.JoystickButton5))Tune((instrument+1)%8);
        if(Input.GetKeyDown(KeyCode.JoystickButton2))Breeze();
        if(Input.GetKeyDown(KeyCode.JoystickButton3))Echo();
        float move=Playground.Stick.x;
        if(Mathf.Abs(move)<.5f)nextMove=0;
        else if(Time.time>=nextMove){
            focus=(Mathf.Max(focus,0)+(move<0?7:1))%8;
            nextMove=Time.time+(nextMove==0?.32f:.15f);
        }
        if(Playground.Accept){focus=Mathf.Max(focus,0);PlayKey(focus);}
        TouchPhase();
        int key=Mathf.FloorToInt(((point.x-.5f)*app.Span/width+.5f)*8);
        if(!held||point.y*app.Height<y0-10||point.y*app.Height>y1+34||key<0||key>=8)key=-1;
        if(key>=0&&key!=previous){focus=-1;PlayKey(key);}
        previous=key;
        if(listen&&Time.time>=nextNote){
            if(played==length){listen=false;Hint();}
            else {int i=melody[played++];Ring(i,.92f);pending=i;nextNote=Time.time+.68f;}
        }
        Marshal.Copy(script.Step(64,Time.deltaTime,pending,length>0?0:wind*.39f,0),pose,0,16);
        pending=-1;
        for(int i=0;i<8;i++){
            if(length==0&&wind>0&&pose[i+8]>0&&energy[i]<.62f)Ring(i,pose[i+8]*.52f);
            energy[i]=Mathf.Max(0,energy[i]-Time.deltaTime*2.3f);
            rods[i].localRotation=Quaternion.Euler(0,0,Mathf.Clamp(pose[i]*24,-7,7));
            rods[i].localScale=Vector3.one+Vector3.up*(energy[i]*.046f);
            lights[i].color=Color.Lerp(i==focus?Color.white:accent*.74f,Color.white,energy[i]);
            bars[i].canvasRenderer.SetColor(Color.white*(1+energy[i]));
        }
    }
    public override void Close(){
        script?.Dispose();voice.Stop();
        foreach(var clip in notes)Destroy(clip);
        Destroy(metal);Destroy(sky);
    }
}
