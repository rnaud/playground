using System;
using UnityEngine;
using Unity.Mathematics;
using Unity.Burst;
using Unity.Jobs;
using Unity.Collections;
using static Unity.Mathematics.math;

public sealed class Pour:Studio
{
    [Serializable] class Vessel {public float x,y,z;public string name;public float[] profile;}
    [Serializable] class Table {public Vessel[] items;}
    struct Drop {public float3 p,v;public float mass,viscosity,dye;public int kind;}
    struct Cell {public float3 v;public float mass,dye,water;}
    struct Wall {public float3 p;public float2 rotation;public int begin,end;}
    NativeArray<Drop> drops;
    NativeArray<Cell> cells;
    NativeArray<Wall> walls;
    NativeArray<float4> profile;
    readonly Transform[] vessels=new Transform[6];
    readonly Material[] colors=new Material[6];
    readonly Matrix4x4[] instances=new Matrix4x4[1023];
    int count,tool=1,kind,grab;
    bool slow;
    Mesh sphere;
    Table table;
    [BurstCompile]
    struct Liquid:IJob
    {
        public NativeArray<Drop> d;
        public NativeArray<Cell> grid;
        [ReadOnly]public NativeArray<Wall> walls;
        [ReadOnly]public NativeArray<float4> profile;
        public int count;
        public float3 spoon;
        public float dt;
        static int Id(int3 c)=>c.x+72*(c.y+46*c.z);
        public void Execute(){
            for(int i=0;i<grid.Length;i++)grid[i]=default;
            // Particle to grid, conservative mass, momentum and miscible dye.
            for(int pass=0;pass<2;pass++)for(int i=0;i<count;i++){
                var a=d[i];
                float3 pos=a.p*.4f+float3(36,2,24);
                int3 cell=(int3)floor(pos);
                float3 f=frac(pos),velocity=0,pressure=0;
                float dye=0,mix=0;
                for(int k=0;k<8;k++){
                    int3 o=int3(k&1,(k>>1)&1,k>>2);
                    float3 weights=lerp(1-f,f,(float3)o);
                    float w=weights.x*weights.y*weights.z;
                    int j=Id(cell+o);Cell c=grid[j];
                    if(pass==0){
                        c.mass+=a.mass*w;c.v+=a.v*(w*a.mass);
                        if(a.kind!=3){c.dye+=w*a.dye;c.water+=w;}
                        grid[j]=c;
                    }else{
                        velocity+=c.v*(w/max(c.mass,.0001f));
                        pressure+=((float3)o-f)*w*max(0,c.mass-1.35f);
                        if(c.water>.001f){dye+=w*c.dye/c.water;mix+=w;}
                    }
                }
                if(pass==0)continue;
                if(a.kind!=3&&mix>.01f)a.dye=lerp(a.dye,dye/mix,.09f);
                a.v=lerp(a.v,velocity,.08f+.18f*a.viscosity);
                a.v+=dt*(float3(0,-158,0)-pressure*(840/a.mass));
                if(distance(a.p,spoon)<7)a.v+=normalizesafe(a.p-spoon)*11;
                a.v=clamp(a.v,-63,63);a.p+=a.v*dt;
                for(int b=0;b<walls.Length;b++){
                    var wall=walls[b];float3 q=a.p-wall.p;
                    if(lengthsq(q)>2600)continue;
                    float2 r=wall.rotation;
                    q.xy=float2(q.x*r.x+q.y*r.y,q.y*r.x-q.x*r.y);
                    float2 point=float2(length(q.xz),q.y);
                    for(int j=wall.begin;j<wall.end;j++){
                        var e=profile[j];float2 edge=e.zw-e.xy;
                        float2 diff=point-e.xy-edge*saturate(dot(point-e.xy,edge)/max(.001f,lengthsq(edge)));
                        if(lengthsq(diff)>2.4f)continue;
                        var nr=normalizesafe(diff);float2 h=normalizesafe(q.xz)*nr.x;
                        var n=float3(h.x*r.x-nr.y*r.y,nr.y*r.x+h.x*r.y,h.y);
                        a.p+=n*(1.56f-length(diff));a.v-=n*min(0,dot(n,a.v));
                    }
                }
                var next=clamp(a.p,float3(-81,1,-51),float3(81,97,51));
                a.v=select(a.v,-a.v*.21f,next!=a.p);
                if(next.y<=1)a.v*=.92f;
                a.p=next;d[i]=a;
            }
        }
    }
    void PourAt(Vector3 p,int liquid){
        if(count>=drops.Length)return;
        drops[count++]=new Drop{p=p,kind=liquid,dye=liquid==1?1:0,mass=liquid==2?1.36f:liquid==3?.8f:1,viscosity=liquid==2?3.2f:liquid==0?.02f:.24f};
    }
    void ResetTable(){
        count=0;
        for(int i=0;i<6;i++){
            var item=table.items[i];var p=V(item.x,item.y,item.z);
            vessels[i].SetPositionAndRotation(p,Quaternion.identity);
            if(i==5)continue;
            for(float y=i==2?19:2.6f;y<(i==2?27:i==4?8:16);y+=1.7f)
            for(float x=-8;x<=8;x+=1.7f)for(float z=-8;z<=8;z+=1.7f)
                if(x*x+z*z<(i==2?38:73))PourAt(p+V(x,y,z),i);
        }
    }
    public override void Begin(Playground host){
        app=host;cam.backgroundColor=Hex("253547");pitch=25;
        drops=new NativeArray<Drop>(9500,Allocator.Persistent);
        cells=new NativeArray<Cell>(72*46*48,Allocator.Persistent);
        walls=new NativeArray<Wall>(6,Allocator.Persistent);
        profile=new NativeArray<float4>(64,Allocator.Persistent);
        table=JsonUtility.FromJson<Table>(Data("Glass").text);
        var glass=Own(new Material(Resources.Load<Shader>("Glass")));
        int k=0;
        for(int i=0;i<6;i++){
            var line=table.items[i].profile;var w=new Wall{begin=k};
            var p=new Vector3[line.Length/4*66];var indices=new int[line.Length/4*192];
            for(int j=0;j<line.Length;j+=4){
                profile[k++]=float4(line[j],line[j+1],line[j+2],line[j+3]);
                for(int a=0;a<=32;a++){
                    var v=V(Mathf.Sin(a*Mathf.PI/16),0,Mathf.Cos(a*Mathf.PI/16));int n=j/4*66+a*2;
                    p[n]=v*line[j]+Vector3.up*line[j+1];p[n+1]=v*line[j+2]+Vector3.up*line[j+3];
                    if(a<32)Array.Copy(new[]{n,n+1,n+2,n+1,n+3,n+2},0,indices,j/4*192+a*6,6);
                }
            }
            w.end=k;walls[i]=w;
            var m=Own(new Mesh());m.vertices=p;m.triangles=indices;m.RecalculateNormals();
            vessels[i]=Show(m,glass,Vector3.zero,false);
            colors[i]=Paint(new[]{"88dbef","365acc","eb9635","f5cf48","fff9dc","56a7db"}[i]);
        }
        // Eight faces per drop keep the full 9,500-particle budget affordable.
        sphere=Own(new Mesh());
        sphere.vertices=new[]{V(.53f,0,0),V(0,0,.53f),V(-.53f,0,0),V(0,0,-.53f),V(0,.53f,0),V(0,-.53f,0)};
        sphere.triangles=new[]{0,4,1,1,4,2,2,4,3,3,4,0,0,1,5,1,2,5,2,3,5,3,0,5};
        sphere.RecalculateNormals();
        Solid(PrimitiveType.Cube,Paint("9d6449"),V(0,-2,0),V(170,4,112));ResetTable();Resize();
    }
    public override void Resize(){
        base.Resize();Caption("Pour   ·   Drag glass to lift and tip",app.Top);
        Bar(new[]{"Hand","Pour","Stir",slow?"1×":"Slow","Drain","Reset"},i=>{
            if(i<3)tool=i;if(i==3)slow=!slow;if(i==4)count=0;if(i==5)ResetTable();Resize();
        },tool);
        if(tool==1)Bar(new[]{"Water","Ink","Honey","Oil","Cream"},i=>{kind=i;Resize();},kind,1);
    }
    void Update(){
        InputFrame(false);Orbit(V(-8,16,0),162,44);
        Ray ray=cam.ScreenPointToRay(Input.mousePosition);
        new Plane(Vector3.up,0).Raycast(ray,out float dist);
        var at=ray.GetPoint(dist);at.x=Mathf.Clamp(at.x,-75,75);at.z=Mathf.Clamp(at.z,-45,45);
        var spoon=V(1000,0,0);
        if(phase==1){
            grab=0;
            for(int i=1;i<6;i++)if(Vector3.Cross(vessels[i].position+Vector3.up*10-ray.origin,ray.direction).magnitude<Vector3.Cross(vessels[grab].position+Vector3.up*10-ray.origin,ray.direction).magnitude)grab=i;
        }
        if(phase==2){
            if(tool==0){
                var t=vessels[grab];
                t.position+=Vector3.ClampMagnitude(V(delta.x*170,-delta.y*140,0),.86f);
                if(t.position.y<0)t.position-=Vector3.up*t.position.y;
                t.rotation=Quaternion.RotateTowards(t.rotation,Quaternion.Euler(0,0,-drag.x*460),1.6f);
            }
            if(tool==1)for(int i=0;i<8;i++)PourAt(at+V(i%3-1,62,i/3-1),kind);
            if(tool==2)spoon=at+Vector3.up*11;
        }
        for(int i=0;i<6;i++){
            var w=walls[i];var t=vessels[i];float a=t.rotation.eulerAngles.z*Mathf.Deg2Rad;
            w.rotation=float2(cos(a),sin(a));w.p=t.position;walls[i]=w;
        }
        var job=new Liquid{d=drops,grid=cells,walls=walls,profile=profile,dt=slow?.004f:.014f,count=count,spoon=spoon};
        job.Run();
        for(int i=0;i<6;i++){
            int n=0;
            for(int j=0;j<count;j++){
                var a=drops[j];int tint=a.dye>.62f?1:a.dye>.08f?5:a.kind==1?0:a.kind;
                if(tint!=i)continue;
                instances[n++]=Matrix4x4.TRS(a.p,Quaternion.identity,Vector3.one*2.43f);
                if(n==1023){Graphics.RenderMeshInstanced(new RenderParams(colors[i]){camera=cam},sphere,0,instances,n);n=0;}
            }
            if(n>0)Graphics.RenderMeshInstanced(new RenderParams(colors[i]){camera=cam},sphere,0,instances,n);
        }
    }
    public override void Close(){
        if(drops.IsCreated)drops.Dispose();if(cells.IsCreated)cells.Dispose();
        if(walls.IsCreated)walls.Dispose();if(profile.IsCreated)profile.Dispose();base.Close();
    }
}
