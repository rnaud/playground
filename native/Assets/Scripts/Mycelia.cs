using System;
using System.IO;
using UnityEngine;

public sealed class Mycelia:Studio
{
    Mesh surface;
    Transform statue;
    Material finish;
    int id,tool,system;
    Vector3[] p;
    int[] offset,links,tips;
    Color32[] paint;
    float[] u,v,du,dv,food;
    Vector3 lamp;
    string[] names;
    System.Random rand;
    float time;
    static readonly Color32[] glow={new Color32(255,184,65,255),new Color32(54,245,191,255),new Color32(206,133,248,255)};
    public override void Begin(Playground host){
        app=host;finish=Paint("ffffff",false);
        cam.backgroundColor=Hex("201b20");names=Data("Forms").text.Split('\n');
        Solid(PrimitiveType.Cylinder,Paint("56433d"),V(0,-.8f,0),V(1.2f,.25f,1.2f));
        Load(0);
    }
    void Load(int step){
        if(statue){Destroy(statue.gameObject);Destroy(surface);}
        id=(id+step+6)%6;system=new[]{0,1,2,0,1,2}[id];rand=new System.Random(id);
        using var r=new BinaryReader(new MemoryStream(Data("Form"+id).bytes));
        int count=r.ReadInt32(),n=r.ReadInt32();
        p=new Vector3[count];int[] tris=new int[n];offset=new int[count+1];links=new int[n*2];
        for(int i=0;i<count;i++)p[i]=V(r.ReadSingle(),r.ReadSingle(),r.ReadSingle());
        for(int i=0;i<n;i++){tris[i]=r.ReadInt32();offset[tris[i]+1]+=2;}
        for(int i=1;i<=count;i++)offset[i]+=offset[i-1];
        int[] cursor=(int[])offset.Clone();
        for(int i=0;i<n;i++){
            int a=tris[i],j=i-i%3;
            links[cursor[a]++]=tris[j+(i+1)%3];links[cursor[a]++]=tris[j+(i+2)%3];
        }
        surface=Own(new Mesh());surface.vertices=p;surface.triangles=tris;surface.RecalculateNormals();
        var b=surface.bounds;float scale=1.2f/Mathf.Max(b.size.x,b.size.y,b.size.z);
        for(int i=0;i<count;i++)p[i]=(p[i]-b.center)*scale;
        surface.vertices=p;surface.RecalculateBounds();
        statue=Show(surface,finish,Vector3.zero,false);
        paint=new Color32[count];u=new float[count];v=new float[count];food=new float[count];
        du=new float[count];dv=new float[count];tips=new int[520];lamp=Vector3.up;
        Array.Fill(u,1);
        for(int i=0;i<tips.Length;i++){
            int at=i%20==0?rand.Next(count):tips[i-1];tips[i]=at;
            u[at]=.15f;v[at]=1;
        }
        for(int i=0;i<28;i++)Advance();
        Resize();
    }
    public override void Resize(){
        base.Resize();Caption(names[id]+"   ·   "+new[]{"Slime mould","Hyphae","Reaction diffusion"}[system],app.Top);
        Bar(new[]{"Look","Seed","Feed","Prune","Light"},i=>{tool=i;Resize();},tool);
        Bar(new[]{"‹","System","Reset","›"},i=>{if(i==1){system=(system+1)%3;Resize();}else Load(i==0?-1:i==3?1:0);},-1,1);
    }
    void Advance(){
        // Diffuse across the actual sculpture adjacency, including folds and cavities.
        for(int i=0;i<p.Length;i++){
            float a=u[i],b=v[i],x=0,y=0;
            int end=offset[i+1];
            for(int j=offset[i];j<end;j++){int q=links[j];x+=u[q];y+=v[q];}
            float w=1f/Math.Max(1,end-offset[i]),ab=a*b*b;
            float f=.039f+food[i]*.02f;
            du[i]=Mathf.Clamp01(a+.82f*(x*w-a)-ab+f*(1-a));
            dv[i]=Mathf.Clamp01(b+(system==2?.36f:.09f)*(y*w-b)+ab-(f+(system==1?.068f:.059f))*b);
            food[i]*=.998f;
        }
        (u,du)=(du,u);(v,dv)=(dv,v);
        if(system!=2)for(int k=0;k<tips.Length;k++){
            int a=tips[k],next=a;float best=-10;
            for(int j=offset[a];j<offset[a+1];j++){
                int q=links[j];
                float s=food[q]*2+u[q]*.55f+v[q]*(system==0?.29f:-.4f)+Vector3.Dot(p[q]-p[a],lamp)*3+(float)rand.NextDouble()*.27f;
                if(s>best){best=s;next=q;}
            }
            tips[k]=next;v[next]=Mathf.Max(v[next],.65f);u[next]=.4f;
        }
    }
    void Update(){
        InputFrame(tool==0,false);
        if(phase==0)yaw+=Time.deltaTime*6;
        Orbit(V(0,-.09f,0),2.45f);
        if(tool!=0&&(phase==1||phase==2)){
            var ray=cam.ScreenPointToRay(Input.mousePosition);float best=999;int close=0;
            for(int i=0;i<p.Length;i++){
                var a=p[i]-ray.origin;
                float d=Vector3.Cross(ray.direction,a).sqrMagnitude+a.sqrMagnitude*.0006f;
                if(d<best){best=d;close=i;}
            }
            if(tool==4)lamp=p[close]*4;
            else if(tool==1)for(int i=0;i<20;i++)tips[rand.Next(tips.Length)]=close;
            for(int i=0;i<p.Length;i++)if((p[i]-p[close]).sqrMagnitude<.009f){
                if(tool==1){v[i]=1;u[i]=.3f;}
                if(tool==2)food[i]=1;
                if(tool==3){v[i]=food[i]=0;u[i]=1;}
            }
        }
        time=Mathf.Min(.1f,time+Time.deltaTime);
        while(time>1/45f){Advance();time-=1/45f;}
        for(int i=0;i<p.Length;i++){
            float value=Mathf.Clamp01(v[i]*2.9f+food[i]*.68f);
            paint[i]=Color32.Lerp(new Color32(138,124,112,255),glow[system],value);
        }
        surface.colors32=paint;
    }
}
