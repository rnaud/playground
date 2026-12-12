using System;
using System.Collections.Generic;
using UnityEngine;

public sealed class Museum:Studio
{
    [Serializable] class Item {public string id,title;public float x,y,z;public bool hang;public float[] frames;}
    [Serializable] class Spot {public string id,on,zone;public float x,z,rot,s,dx,dz,min,reach;public int n,seed;}
    [Serializable] class Collection {public Item[] models;public Spot[] spots,scatter;}
    class Exhibit {
        public Item item;public Transform root;public Material mat;
        public bool open;public float t=-1;
        public void Pose(float value,Matrix4x4[] matrices){
            if(t==value||item.frames.Length==0)return;
            t=value;int count=item.frames.Length/(17*16),k=Mathf.Min(15,(int)(t*16));
            matrices[0]=Matrix4x4.identity;
            for(int i=0;i<count;i++)for(int j=0;j<16;j++){
                int p=(k*count+i)*16+j;
                matrices[i+1][j]=Mathf.Lerp(item.frames[p],item.frames[p+count*16],16*t-k);
            }
            mat.SetMatrixArray("_Bones",matrices);
        }
    }
    Collection db;
    readonly Dictionary<int,Mesh> models=new();
    readonly Dictionary<string,Exhibit> placements=new();
    readonly List<Exhibit> live=new();
    readonly List<Rect> blocks=new();
    readonly Matrix4x4[] matrices=new Matrix4x4[120];
    int current;bool playing=true;
    Vector3 feet;
    Material inert;
    UnityEngine.UI.Text title;
    Exhibit nearest;
    Exhibit Place(int index,Vector3 pos,float angle=0,float scale=1){
        var item=db.models[index];
        bool jointed=item.frames.Length>0;
        if(!models.TryGetValue(index,out var mesh))models[index]=mesh=Model("Model"+index,jointed);
        var m=jointed?Paint("ffffff",false):inert;
        var root=Show(mesh,m,pos);
        root.localScale*=scale;root.rotation=Quaternion.Euler(0,-angle,0);
        var e=new Exhibit{item=item,root=root,mat=m};
        if(jointed){m.EnableKeyword("JOINTS");e.Pose(0,matrices);live.Add(e);}
        return e;
    }
    public override void Begin(Playground host){
        app=host;db=JsonUtility.FromJson<Collection>(Data("Museum").text);
        inert=Paint("ffffff",false);
        if(Id==41){
            cam.backgroundColor=Hex("ded9cd");
            Solid(PrimitiveType.Cylinder,Paint("f2e6ca"),V(0,-.05f,0),V(1.58f,.05f,1.58f));
            Next(0);
        } else {House();Resize();}
    }
    Exhibit viewer;
    void Next(int amount){
        if(viewer!=null){
            Destroy(viewer.root.gameObject);
            if(viewer.mat!=inert)Destroy(viewer.mat);
            Destroy(models[current]);models.Clear();live.Clear();
        }
        yaw=-31;pitch=20;zoom=1;current=(current+amount+100)%100;
        viewer=Place(current,Vector3.zero);Resize();
    }
    public override void Resize(){
        base.Resize();
        if(Id==41){
            title=Caption((current+1)+" / 100    "+viewer.item.title,app.Top);
            Bar(new[]{"‹","Code",playing?"Pause":"Play","Joint","›"},i=>{
                if(i==0||i==4){Next(i==0?-1:1);return;}
                if(i==1){Article(viewer.item.title,Data("Source"+current).text,Resize);return;}
                if(i==2)playing=!playing;
                else {playing=false;viewer.open=!viewer.open;}
                Resize();
            });
        }else{
            title=Caption("Drag left to walk   ·   Drag right to look",app.Top);
            Bar(new[]{"House","Garden","Interact"},i=>{
                if(i==2){if(nearest!=null)nearest.open=!nearest.open;return;}
                feet=V(4,0,i==0?-6.8f:-15);yaw=0;pitch=6;
            });
        }
    }
    void House(){
        cam.backgroundColor=Hex("b1d7de");feet=V(4,0,-8);pitch=6;
        var plaster=Paint("f8e4bc");var oak=Paint("925c40");
        void Wall(float x,float z,float w,float d){
            Solid(PrimitiveType.Cube,plaster,V(x,1.38f,z),V(w,2.76f,d));
            Solid(PrimitiveType.Cube,oak,V(x,.08f,z),V(w+.04f,.16f,d+.04f));
            blocks.Add(new Rect(x-w/2-.2f,z-d/2-.2f,w+.4f,d+.4f));
        }
        Solid(PrimitiveType.Cube,Paint("92b76c"),V(0,-.08f,0),V(170,.14f,170));
        Solid(PrimitiveType.Cube,Paint("d3aa7c"),V(0,-.04f,0),V(14,.1f,10));
        Solid(PrimitiveType.Cube,Paint("854936"),V(0,2.82f,0),V(14.9f,.2f,10.9f));
        Wall(-7,0,.16f,10);Wall(7,0,.16f,10);Wall(0,5,14,.16f);
        Wall(-1.9f,-5,10.2f,.16f);Wall(5.9f,-5,2.2f,.16f);
        Wall(0,3.25f,.16f,3.5f);Wall(-5,0,4,.14f);Wall(-.5f,0,2,.14f);
        Wall(-1,-2.5f,.15f,5);Wall(1.75f,-3.4f,.15f,3.2f);
        Solid(PrimitiveType.Cube,Paint("dfca98"),V(4,-.04f,-19),V(1.8f,.08f,28));
        Solid(PrimitiveType.Cylinder,Paint("5aafc3"),V(-13,-.06f,-6),V(9,.06f,7));
        foreach(var s in db.spots){
            int i=Array.FindIndex(db.models,100,o=>o.id==s.id);var m=db.models[i];
            float scale=s.s>0?s.s:1,rot=s.rot;
            var p=V(s.x,m.hang?2.72f-m.y:.01f,-s.z);
            if(!string.IsNullOrEmpty(s.on)&&placements.TryGetValue(s.on,out var b)){
                p=b.root.TransformPoint(s.dx,b.item.y,s.dz);rot-=b.root.eulerAngles.y;
            }else if(!m.hang&&m.y>.4f&&m.x<4){
                float w=Mathf.Min(m.x,m.z)*.37f*scale;
                blocks.Add(new Rect(p.x-w,p.z-w,w*2,w*2));
            }
            placements[s.id]=Place(i,p,rot,scale);
        }
        foreach(var s in db.scatter){
            int i=Array.FindIndex(db.models,100,o=>o.id==s.id);var rng=new System.Random(s.seed);
            for(int j=0;j<s.n;j++){
                float a=(float)rng.NextDouble()*6.283f,r=Mathf.Max(10,s.min)+(float)rng.NextDouble()*(s.reach>0?s.reach:19);
                var p=V(Mathf.Cos(a)*r,0,Mathf.Sin(a)*r);
                if(s.zone=="path")p=V(j%2==0?2.8f:5.2f,0,-6-j/2*4);
                if(s.zone=="pond"||s.zone=="shore")p=V(-13,0,-6)+p.normalized*(s.zone=="pond"?2:4);
                Place(i,p,a*57,(s.s>0?s.s:1)*(.84f+.3f*(float)rng.NextDouble()));
            }
        }
    }
    void Update(){
        if(db==null)return;
        InputFrame(true,Id==42);float dt=Mathf.Min(Time.deltaTime,.05f);
        if(Id==41){
            if(playing&&phase==0)yaw+=dt*14;
            Orbit(V(0,viewer.item.y*.44f,0),2.26f);
            viewer.Pose(playing?.5f-.5f*Mathf.Cos(Time.time*1.3f):Mathf.MoveTowards(viewer.t,viewer.open?1:0,dt),matrices);
            return;
        }
        var step=Quaternion.Euler(0,yaw,0)*V(Move.x,0,Move.y)*dt*3.6f;
        foreach(var wall in blocks){
            if(wall.Contains(new Vector2(feet.x+step.x,feet.z)))step.x=0;
            if(wall.Contains(new Vector2(feet.x,feet.z+step.z)))step.z=0;
        }
        feet=Vector3.ClampMagnitude(feet+step,65);
        cam.transform.SetPositionAndRotation(feet+Vector3.up*1.57f,Quaternion.Euler(pitch,yaw,0));
        var old=nearest;nearest=null;float d=2.8f;
        foreach(var e in live){
            var v=e.root.position-feet;
            if(v.magnitude<d&&Vector3.Dot(v,cam.transform.forward)>0){nearest=e;d=v.magnitude;}
            e.Pose(Mathf.MoveTowards(e.t,e.open?1:0,dt*1.4f),matrices);
        }
        if(old!=nearest)title.text=nearest?.item.title??"Drag left to walk   ·   Drag right to look";
    }
}
