using UnityEngine;
using UnityEngine.Rendering;
public sealed class Ember:Studio
{
    ComputeShader sim;
    Material flame;
    readonly RenderTexture[] fields=new RenderTexture[2];
    readonly Transform[] wood=new Transform[8];
    readonly Vector4[] logs=new Vector4[8];
    Transform pot;
    int tool,index,buffer;
    bool slice;
    float clock;
    public override void Begin(Playground host){
        app=host;cam.backgroundColor=Hex("111632");
        sim=Own(Instantiate(Resources.Load<ComputeShader>("Ember")));
        for(int i=0;i<2;i++){
            fields[i]=Own(new RenderTexture(40,60,0,RenderTextureFormat.ARGBHalf){
                dimension=TextureDimension.Tex3D,volumeDepth=40,enableRandomWrite=true,wrapMode=TextureWrapMode.Clamp,filterMode=FilterMode.Bilinear});
            fields[i].Create();
        }
        flame=Own(new Material(Resources.Load<Shader>("Flame")));
        Solid(PrimitiveType.Cube,flame,V(0,1.8f,0),V(2.4f,3.6f,2.4f));
        Solid(PrimitiveType.Cylinder,Paint("513938"),V(0,-.1f,0),V(12,.1f,12));
        var stone=Paint("746363");var bark=Paint("a34725");
        for(int i=0;i<18;i++){
            float a=i*Mathf.PI/9;
            Solid(PrimitiveType.Sphere,stone,V(Mathf.Sin(a)*.92f,.09f,Mathf.Cos(a)*.92f),V(.38f,.25f,.32f));
        }
        pot=Solid(PrimitiveType.Cylinder,Paint("3b3440"),V(0,.87f,0),V(.66f,.16f,.66f));pot.gameObject.SetActive(false);
        for(int i=0;i<8;i++){
            wood[i]=Solid(PrimitiveType.Cylinder,bark,Vector3.zero,V(.127f,.53f,.127f));
            Add(Mathf.Sin(i*2.4f)*.29f,Mathf.Cos(i*2.4f)*.29f,1);
        }
        Resize();
    }
    void Add(float x,float z,float strength){
        logs[index]=new Vector4(x,z,strength,0);
        var t=wood[index];t.position=V(x,.1f+.031f*(index%4),z);
        t.rotation=Quaternion.Euler(90,index*73,0);
        index=(index+1)%8;
    }
    public override void Resize(){
        base.Resize();Caption("Ember   ·   Tap the hearth to use a tool",app.Top);
        Bar(new[]{"Log","Kindling","Blow","Water","Pot","Slices"},i=>{
            if(i==4)pot.gameObject.SetActive(!pot.gameObject.activeSelf);else if(i==5)slice=!slice;else tool=i;
            Resize();
        },tool);
    }
    void Update(){
        InputFrame(false);Orbit(V(0,.76f,0),4.12f);
        float dt=Mathf.Min(Time.deltaTime,.045f);clock+=dt;
        float x=Mathf.Clamp((point.x-.5f)*3,-.6f,.6f),z=Mathf.Clamp((.67f-point.y)*2,-.6f,.6f);
        if(tool<2&&phase==1)Add(x,z,tool==1?1.75f:1);
        bool wet=tool==3&&phase>0;
        for(int i=0;i<8;i++){
            var a=logs[i];a.z=Mathf.Max(0,a.z-dt*((wet&&Mathf.Abs(x-a.x)<.48f)?3:a.z>1?.13f:.008f));logs[i]=a;
        }
        sim.SetVectorArray("Fuel",logs);
        sim.SetVector("Air",new Vector4(clock,dt,tool==2&&phase>0?2:.1f*Mathf.Sin(clock),pot.gameObject.activeSelf?1:0));
        sim.SetVector("Pour",V(x,z,wet?1:0));sim.SetTexture(0,"Last",fields[buffer]);
        buffer^=1;sim.SetTexture(0,"Field",fields[buffer]);sim.Dispatch(0,10,15,10);
        flame.SetTexture("_Fire",fields[buffer]);flame.SetFloat("Slice",slice?1:0);
    }
    public override void Close(){foreach(var t in fields)if(t)t.Release();base.Close();}
}
