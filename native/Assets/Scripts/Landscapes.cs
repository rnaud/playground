using System;
using UnityEngine;
using UnityEngine.UI;

public sealed class Landscapes:Studio
{
    readonly Mesh[] trees=new Mesh[6];

    readonly Transform[] layers=new Transform[4];
    Material bark,land;
    Vector3 position,site;
    float clock,altitude,ground;
    int mode,lighting;
    Text title;
    [Serializable] class Site {public float x,y,z,h;}
    readonly Mesh[] canopy=new Mesh[6];
    readonly Matrix4x4[][] far=new Matrix4x4[6][];
    readonly int[] counts=new int[6];
    public override void Begin(Playground host){
        app=host;
        cam.farClipPlane=800;
        bark=Paint("ffffff",false);land=Paint("ffffff",false);
        if(Id==39){
            cam.backgroundColor=Hex("9acbe0");
            for(int i=0;i<6;i++)trees[i]=Model("Tree"+i);
            var g=Solid(PrimitiveType.Cube,Paint("709043"),V(0,-2,0),V(1400,.5f,1400));
            layers[0]=g;
            var mesh=Own(new Mesh());var p=new Vector3[129*129];var tris=new int[128*128*6];
            for(int z=0;z<129;z++)for(int x=0;x<129;x++){
                int j=z*129+x;p[j]=V((x-64)*4,0,(z-64)*4);
                if(x==128||z==128)continue;
                int k=(z*128+x)*6;
                tris[k]=j;tris[k+1]=j+129;tris[k+2]=j+1;tris[k+3]=j+1;tris[k+4]=j+129;tris[k+5]=j+130;
            }
            mesh.vertices=p;mesh.triangles=tris;mesh.MarkDynamic();
            terrain=p;hill=mesh;Show(mesh,Paint("83a04c"),Vector3.zero,false);
            // Downsample the six full-resolution crowns for the middle distance.
            for(int i=0;i<6;i++){canopy[i]=Model("Crown"+i);far[i]=new Matrix4x4[1023];}
            distant=Paint("ffffff",false);pitch=24;
        }else{
            var s=JsonUtility.FromJson<Site>(Data("Site").text);site=V(s.x,s.y,s.z);ground=s.h;
            for(int i=0;i<4;i++){
                layers[i]=Show(Model("Planet"+i),land,Vector3.zero,false);
                layers[i].gameObject.SetActive(i==0);
            }
            layers[0].rotation=Quaternion.FromToRotation(site,Vector3.back);
            layers[0].localScale=Vector3.one*45;altitude=1000000;pitch=0;
        }
        Resize();
    }
    Mesh hill;Vector3[] terrain;Material distant;
    Vector3 last=Vector3.one*900;
    static float Height(float x,float z)=>Mathf.PerlinNoise(x*.007f+48,z*.007f+48)*29+Mathf.PerlinNoise(x*.026f+7,z*.026f+7)*3;
    static uint Hash(int x,int z){
        uint h=(uint)(x*723415+z*99173);h=(h^(h>>16))*0x7feb352d;h=(h^(h>>15))*0x846ca68b;return h^(h>>16);
    }
    void Draw(int species,int n){
        if(n==0)return;
        Graphics.RenderMeshInstanced(new RenderParams(distant){camera=cam},canopy[species],0,far[species],n);
    }
    void Forest(float dt){
        if(mode==0){
            position=V(Mathf.Sin(clock*.075f)*85,23+13*Mathf.Sin(clock*.18f),clock*8%1500);
            yaw=28*Mathf.Sin(clock*.11f);
        }else{
            var step=Quaternion.Euler(mode==1?pitch:0,yaw,0)*V(Move.x,0,Move.y);
            position+=step*dt*(mode==1?32:5);
        }
        position.x=Mathf.Clamp(position.x,-2070,2070);position.z=Mathf.Clamp(position.z,-2070,2070);
        if(mode==2)position.y=1.7f;
        position.y=Mathf.Clamp(position.y,1.7f,145);
        var eye=position+Vector3.up*Height(position.x,position.z);
        cam.transform.SetPositionAndRotation(eye,Quaternion.Euler(pitch,yaw,0));
        layers[0].position=V(eye.x,-2,eye.z);
        if((last-position).sqrMagnitude>100){
            last=position;
            for(int i=0;i<terrain.Length;i++){
                float x=4*(i%129-64)+last.x,z=4*(i/129-64)+last.z;
                terrain[i]=V(x,Height(x,z),z);
            }
            hill.vertices=terrain;hill.RecalculateNormals();hill.RecalculateBounds();
        }
        // Stable 1000 by 1000 grid. Resolve near meshes and cull distant cells before submitting.
        int cx=Mathf.RoundToInt(position.x/4.2f),cz=Mathf.RoundToInt(position.z/4.2f);
        Array.Clear(counts,0,6);
        for(int z=Math.Max(-500,cz-47);z<=Math.Min(499,cz+47);z++)
        for(int x=Math.Max(-500,cx-47);x<=Math.Min(499,cx+47);x++){
            uint h=Hash(x,z);float px=x*4.2f+(h&255)*.014f,pz=z*4.2f+((h>>8)&255)*.014f;
            float d=(px-eye.x)*(px-eye.x)+(pz-eye.z)*(pz-eye.z);
            if(d>38000||d<1)continue;
            var p=V(px,Height(px,pz)-.52f,pz);
            if(Vector3.Dot(p-eye,cam.transform.forward)<-18)continue;
            var world=Matrix4x4.TRS(p,Quaternion.Euler(0,h%360,0),Vector3.one*(.56f+.63f*(h>>24)/255));
            if(d<650){
                Graphics.RenderMesh(new RenderParams(bark){camera=cam},trees[(h>>10)%6],0,world);
            }else{
                int species=(int)((h>>10)%6);
                far[species][counts[species]++]=world;
                if(counts[species]==1023){Draw(species,1023);counts[species]=0;}
            }
        }
        for(int i=0;i<6;i++)Draw(i,counts[i]);
    }
    void Planet(float dt){
        if(mode==1){
            altitude=Mathf.Max(2,altitude*Mathf.Exp(-dt*.84f));
            if(altitude<=2){mode=2;Resize();}
        }
        int level=altitude>53000?0:altitude>2100?1:altitude>96?2:3;
        for(int i=0;i<4;i++)if(layers[i].gameObject.activeSelf!=(level==i))layers[i].gameObject.SetActive(i==level);
        cam.backgroundColor=Color.Lerp(Hex("87caef"),Hex("050e24"),Mathf.Clamp01(altitude/68000));
        if(level==0){
            cam.farClipPlane=800;
            Orbit(Vector3.zero,49+altitude*.000084f,50);
        }else{
            float scale=level==1?.004f:level==2?.1f:1;
            layers[level].localScale=Vector3.one*scale;
            cam.farClipPlane=800;
            if(mode==2){
                position+=Quaternion.Euler(0,yaw,0)*V(Move.x,0,Move.y)*dt*6;
                position=Vector3.ClampMagnitude(position,85);
            }
            float a=mode==2?pitch:Mathf.Lerp(7,86,Mathf.Clamp01(altitude/83));
            cam.transform.SetPositionAndRotation((position+Vector3.up*(ground+altitude))*scale,Quaternion.Euler(a,yaw,0));
        }
        title.text="Verdance Reach   ·   "+(altitude>=1000?(altitude/1000).ToString("0.0")+" km":altitude.ToString("0")+" m");
    }
    public override void Resize(){
        base.Resize();
        title=Caption(Id==39?"Million Trees   ·   Drag right to look":"Verdance Reach",app.Top);
        Bar(Id==39?new[]{"Tour","Fly","Walk","Sun"}:new[]{"Orbit","Descend","Land","Sun"},i=>{
            if(i==3){
                lighting=(lighting+1)%3;var c=Hex(new[]{"ffffff","ffb284","8ba1d8"}[lighting]);bark.color=land.color=c;
                if(distant)distant.color=c;
            }else{
                mode=i;
                if(Id==36){altitude=i==2?2:1000000;position=Vector3.zero;pitch=i==2?7:0;yaw=0;zoom=1;}
                else if(i==2)pitch=4;
            }
            Resize();
        },mode);
    }
    void Update(){
        InputFrame();float dt=Mathf.Min(.05f,Time.deltaTime);clock+=dt;
        if(Id==39)Forest(dt);else Planet(dt);
    }
}
