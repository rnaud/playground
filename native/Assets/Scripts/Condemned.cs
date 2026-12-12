using System;
using System.Collections.Generic;
using System.IO;
using UnityEngine;
using UnityEngine.UI;

// Each contract uses the web model's actual fracture pieces. On phones the
// player marks landing points. Nearest sections fall together, then separate
// into individual ballistic fragments with two damped ground bounces.
[DefaultExecutionOrder(100)]
public class Condemned:MeshGame
{
    [Serializable] class Region {public float[] c,h;}
    [Serializable] class Block:Region {public float rot;public float[] color;public bool roof,protect;}
    [Serializable] class Piece {public float[] c;public int mat;public float vol;}
    [Serializable] class Site {
        public string name;public int budget;public float minContain;
        public Region[] zone;public Block[] blocks;public Piece[] pieces;
    }
    class Fragment {
        public Transform part;
        public Vector3 start,velocity,axis;
        public float delay,spin;
        public int impacts;
    }
    readonly List<Fragment> pieces=new();
    readonly List<Transform> pins=new();
    readonly List<Mesh> meshes=new();
    readonly List<Bounds> protectedAreas=new();
    readonly string[] colors={"b8ad97","c15e38","56637b","f0d9a5","3d8383","858d93","a5774c"};
    Material paint;
    Site site;
    Text info,action;
    int level;
    float clock,peak;
    bool running,done;
    RectTransform cursor;
    Vector2 aim=Vector2.one*.5f;
    static Vector3 Point(float[] v)=>new Vector3(v[0],v[1],v[2]);
    float Ground(Vector3 p)=>level==5&&Mathf.Abs(p.x)<14?-7:0;
    Mesh Solid(Vector3[] verts,int[] indices,Color color)
    {
        var m=new Mesh{vertices=verts,triangles=indices};
        m.RecalculateNormals();
        var normals=m.normals;
        var shades=new Color32[verts.Length];
        for(int j=0;j<verts.Length;j++){
            var n=normals[j];
            var tint=color*(.77f+.29f*n.y-.13f*n.x-.06f*n.z);tint.a=1;
            shades[j]=tint;
        }
        m.colors32=shades;meshes.Add(m);return m;
    }
    static readonly int[] order={0,3,2,1,4,5,6,7,0,1,5,4,3,7,6,2,0,4,7,3,1,2,6,5};
    Transform BlockAt(Vector3 p,Vector3 size,Color color,bool roof=false)
    {
        var verts=new Vector3[24];var triangles=new int[36];
        for(int i=0;i<24;i++){
            int k=order[i];
            verts[i]=new Vector3(k%4==1||k%4==2?.5f:-.5f,k%4>=2?.5f:-.5f,k>=4?.5f:-.5f);
            if(roof&&verts[i].y>0)verts[i].z=0;
        }
        for(int i=0;i<6;i++){
            int k=i*4;
            triangles[i*6]=k;triangles[i*6+1]=k+1;triangles[i*6+2]=k+2;
            triangles[i*6+3]=k;triangles[i*6+4]=k+2;triangles[i*6+5]=k+3;
        }
        var t=Show(Solid(verts,triangles,color),paint);
        t.position=p;t.localScale=size;return t;
    }
    public override void Begin(Playground host)
    {
        app=host;
        paint=new Material(Resources.Load<Shader>("Meadow"));
        cam.orthographic=true;
        LoadSite(0);
    }
    void Release(){
        Playground.Clear(transform);
        foreach(var m in meshes)Destroy(m);
        meshes.Clear();pins.Clear();pieces.Clear();protectedAreas.Clear();
    }
    public override void Close(){Release();Destroy(paint);}
    public void LoadSite(int n)
    {
        Release();level=n;running=done=false;peak=clock=0;
        site=JsonUtility.FromJson<Site>(Resources.Load<TextAsset>("Bundles/Site"+n).text);
        var grass=Playground.Hex("839e67");
        BlockAt(new Vector3(0,-7.55f,0),new Vector3(360,1,360),Playground.Hex("40878f"));
        if(n==5){
            foreach(int sign in new[]{-1,1})BlockAt(new Vector3(sign*84,-3.5f,0),new Vector3(140,7,360),grass);
        }else BlockAt(Vector3.down*.51f,new Vector3(360,1,360),grass);
        foreach(var z in site.zone){
            var c=new Vector3(z.c[0],n==5?-6.98f:.02f,z.c[1]);
            BlockAt(c,new Vector3(z.h[0]*2,.025f,z.h[1]*2),Playground.Hex("b5b265"));
            for(float x=1;x<z.h[0]*2;x+=2)
                BlockAt(c+new Vector3(x-z.h[0],.035f,0),new Vector3(.9f,.02f,z.h[1]*2),Playground.Hex("e3c472"));
        }
        foreach(var b in site.blocks){
            var c=Point(b.c);var size=Point(b.h)*2;
            var color=new Color(b.color[0],b.color[1],b.color[2]).gamma;
            BlockAt(c,size,color,b.roof).rotation=Quaternion.Euler(0,b.rot*Mathf.Rad2Deg,0);
            if(b.protect)protectedAreas.Add(new Bounds(c,size));
        }
        using var stream=new MemoryStream(Resources.Load<TextAsset>("Bundles/Rubble"+n).bytes);
        using var reader=new BinaryReader(stream);
        foreach(var piece in site.pieces){
            int count=(int)reader.ReadSingle()/3;
            var verts=new Vector3[count];var triangles=new int[count];
            for(int i=0;i<count;i++){
                verts[i]=new Vector3(reader.ReadSingle(),reader.ReadSingle(),reader.ReadSingle())*.983f;
                triangles[i]=i;
            }
            var start=Point(piece.c);
            var color=Playground.Hex(colors[piece.mat])*(.88f+pieces.Count%5*.036f);
            var body=Show(Solid(verts,triangles,color),paint);
            body.position=start;
            pieces.Add(new Fragment{part=body,start=start});
            peak=Mathf.Max(peak,start.y);
        }
        Resize();
    }
    public override void Resize()
    {
        Playground.Clear(app.ScreenUI);
        cam.orthographicSize=Mathf.Max(22,30/cam.aspect);
        cam.transform.rotation=Quaternion.Euler(48,-20,0);
        var landing=site.zone[0].c;
        cam.transform.position=new Vector3(landing[0]*.36f,peak*.25f,landing[1]*.36f)-cam.transform.forward*105;
        float w=Mathf.Min(450,app.WidthSafe-175);
        app.Button("Reset",app.Right-72,app.Top,72,44,()=>LoadSite(level));
        app.Panel(195-w/2,app.Top,w,44,Playground.Ink);
        info=app.Label("",199-w/2,app.Top,w-8,44,18,Playground.Cream);
        float y=app.Bottom-46;
        app.Button(site.name+"  ›",10,y,176,46,Next);
        app.Button("Undo",192,y,77,46,Undo);
        action=app.Button("",275,y,105,46,Drop,null,true).GetComponentInChildren<Text>();
        cursor=app.Panel(0,0,12,12,Playground.Mint,null,6).rectTransform;
        cursor.GetComponent<Image>().raycastTarget=false;
        cursor.gameObject.SetActive(app.Pad);
        Labels();
    }
    void Next()=>LoadSite((level+1)%8);
    void Undo()
    {
        if(running||done||pins.Count==0)return;
        int i=pins.Count-1;Destroy(pins[i].gameObject);pins.RemoveAt(i);Labels();
    }
    public void Mark(Vector3 p)
    {
        if(running||done||pins.Count>=site.budget)return;
        p.y=Ground(p)+.35f;
        pins.Add(BlockAt(p,new Vector3(1.6f,.6f,1.6f),Playground.Hex("fc4a2a")));
        app.Play(1);Labels();
    }
    void Labels()
    {
        action.text=done?"Retry":running?"Falling":"Drop";
        if(!done){
            info.text=running?"Clearing the site":pins.Count==0?"Tap a landing spot on the stripes":$"{pins.Count}/{site.budget} marks    •    Keep rubble inside";
            return;
        }
        float total=0,inside=0,damage=0;
        for(int i=0;i<pieces.Count;i++){
            float mass=site.pieces[i].vol;total+=mass;
            var p=pieces[i].part.position;
            foreach(var z in site.zone)if(Mathf.Abs(p.x-z.c[0])<=z.h[0]&&Mathf.Abs(p.z-z.c[1])<=z.h[1]){
                inside+=mass;break;
            }
            foreach(var b in protectedAreas)if(Mathf.Abs(p.x-b.center.x)<b.extents.x&&Mathf.Abs(p.z-b.center.z)<b.extents.z){
                damage+=mass;break;
            }
        }
        bool pass=inside/total>=site.minContain&&damage<total*.05f;
        info.text=(pass?"Cleared":damage>=total*.05f?"Property hit":"Outside zone")+$"   •   {inside/total:P0} inside";
    }
    public void Drop()
    {
        if(done){LoadSite(level);return;}
        if(running||pins.Count==0)return;
        running=true;clock=0;app.Play(2);
        var rng=new System.Random(1000+level*77);
        float Sample()=>(float)rng.NextDouble()-.5f;
        foreach(var f in pieces){
            var p=f.start;
            Vector3 goal=pins[0].position;
            foreach(var pin in pins)if((pin.position-p).sqrMagnitude<(goal-p).sqrMagnitude)goal=pin.position;
            f.delay=.015f*Mathf.Max(0,p.y)+.14f*(Sample()+.5f);
            float flight=Mathf.Sqrt(2*Mathf.Max(1,p.y-Ground(goal))/16);
            float spread=1.6f+.22f*Mathf.Max(0,p.y);
            var drift=(goal-p)*(.22f+.65f*Mathf.Clamp01(p.y/peak))+new Vector3(Sample(),0,Sample())*spread;
            f.velocity=new Vector3(drift.x,0,drift.z)/flight;
            f.axis=new Vector3(Sample(),Sample(),Sample()).normalized;f.spin=Sample()*330;
        }
        Labels();
    }
    public void Advance(float dt)
    {
        if(!running)return;
        clock+=dt;
        foreach(var f in pieces){
            if(clock<f.delay||f.impacts>=3)continue;
            f.velocity.y-=16*dt;
            var p=f.part.position+dt*f.velocity;
            float floor=Ground(p)+.24f;
            if(p.y<floor){
                p.y=floor;f.velocity.y*=-.23f;f.velocity.x*=.28f;f.velocity.z*=.28f;
                f.impacts++;f.spin*=.6f;
            }
            f.part.position=p;
            f.part.Rotate(f.axis,f.spin*dt);
        }
        if(clock>4.7f){running=false;done=true;Labels();app.Play(3);}
    }
    void Update()
    {
        if(Time.frameCount<=app.Entered)return;
        if(Input.GetKeyDown(KeyCode.JoystickButton2))Undo();
        if(Input.GetKeyDown(KeyCode.JoystickButton3))Drop();
        if(Input.GetKeyDown(KeyCode.JoystickButton4))LoadSite(level);
        if(Input.GetKeyDown(KeyCode.JoystickButton5))Next();
        aim+=Vector2.Scale(Playground.Stick,new Vector2(.55f,-.8f))*Time.deltaTime;
        aim=new Vector2(Mathf.Clamp01(aim.x),Mathf.Clamp01(aim.y));
        var p=app.UIPosition(aim);cursor.anchoredPosition=new Vector2(p.x-6,6-p.y);
        if(TouchPhase()==1||Playground.Accept){
            var tap=Playground.Accept?aim:point;
            var ray=cam.ViewportPointToRay(new Vector3(tap.x,1-tap.y,0));
            var floor=new Plane(Vector3.up,level==5?7:0);
            if(floor.Raycast(ray,out float t))Mark(ray.GetPoint(t));
        }
        Advance(Mathf.Min(.05f,Time.deltaTime));
    }
}
