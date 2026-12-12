using UnityEngine;

public sealed class Festival:Studio
{
    const int Count=3072,Groups=8;
    readonly Vector3[] people=new Vector3[Count];
    readonly Vector3[] velocity=new Vector3[Count];
    readonly int[] density=new int[512*512];
    readonly Matrix4x4[] instances=new Matrix4x4[Count/Groups];
    readonly Matrix4x4[] poses=new Matrix4x4[120];
    byte[] walk;
    readonly Material[] wardrobe=new Material[Groups];
    Mesh body,lantern;
    Material paper;
    float[] clips;
    float clock,bell=-99;
    int view;
    Vector3 visitor;
    static int Cell(Vector3 p)=>Mathf.Clamp(256+Mathf.FloorToInt(p.x),1,510)+Mathf.Clamp(256-Mathf.CeilToInt(p.z),1,510)*512;
    public override void Begin(Playground host){
        app=host;cam.backgroundColor=Hex("2a244b");pitch=26;
        Show(Model("Town"),Paint("b0a2ba",false),Vector3.zero);
        Show(Model("Glow"),Paint("ffffed",false,true),Vector3.zero);
        walk=Data("Walk").bytes;body=Model("Guest",true);
        paper=Paint("ffd16e",true,true);
        var lamp=Solid(PrimitiveType.Cube,paper,V(0,-40,0),Vector3.one);lantern=lamp.GetComponent<MeshFilter>().sharedMesh;
        var data=Data("Dances").bytes;clips=new float[data.Length/2];
        for(int i=0;i<clips.Length;i++)clips[i]=Mathf.HalfToFloat(System.BitConverter.ToUInt16(data,i*2));
        var rng=new System.Random(421);
        for(int i=0;i<Count;i++){
            Vector3 p;
            do p=V(rng.Next(-60,60),0,rng.Next(25,177));while(walk[Cell(p)]==0);
            people[i]=p;density[Cell(p)]++;
        }
        visitor=people[0];
        string[] colors={"ff8282","92f9ff","ffdd76","a3bbff","fba9ed","8bfaad","fff9d4","e89181"};
        for(int i=0;i<Groups;i++){wardrobe[i]=Paint(colors[i],false);wardrobe[i].EnableKeyword("JOINTS");}
        Resize();
    }
    public override void Resize(){
        base.Resize();Caption("Festival   ·   "+(view==2?"Crowd density":"Tide Bell"),app.Top);
        Bar(new[]{"Ring bell","Fly","Walk","Fields"},i=>{
            if(i==0){bell=clock;app.Play(1);}else{view=i-1;pitch=view==0?26:view==1?8:78;Resize();}
        },view+1);
    }
    Vector4 Sample(int row,int frame){
        int i=(row*48+frame)*4;
        return new Vector4(clips[i],clips[i+1],clips[i+2],clips[i+3]);
    }
    void Update(){
        InputFrame();float dt=Mathf.Min(Time.deltaTime,.05f);clock+=dt;
        var step=Quaternion.Euler(0,yaw,0)*V(Move.x,0,Move.y)*dt*(view==1?5:21);
        if(view!=1||walk[Cell(visitor+step)]>0)visitor+=step;
        visitor=Vector3.ClampMagnitude(visitor,230);
        if(view==1)cam.transform.SetPositionAndRotation(visitor+Vector3.up*1.65f,Quaternion.Euler(pitch,yaw,0));
        else Orbit(visitor,view==2?108:36,57);
        for(int g=0;g<Groups;g++){
            float age=clock-bell-g*.13f;
            int clip=age>=0&&age<1?6:age>=1&&age<2?12:age>=2&&age<9?4:g%3==0?9:1;
            int f=(int)((clock*1.27f+g*.31f)*48)%48;
            for(int b=0;b<18;b++){
                int row=clip*37+2*b;var q=Sample(row,f);
                poses[b]=Matrix4x4.TRS(Sample(row+1,f),new Quaternion(q.x,q.y,q.z,q.w),Vector3.one);
            }
            wardrobe[g].SetMatrixArray("_Bones",poses);
            for(int i=g,j=0;i<Count;i+=Groups,j++){
                var p=people[i];int cell=Cell(p);
                var to=V(18*Mathf.Sin(i+clock*.1f),0,151+14*Mathf.Sin(i*.8f))-p;
                var repel=V(density[cell-1]-density[cell+1],0,density[cell+512]-density[cell-512]);
                var wanted=to.normalized*.89f+repel*.61f;
                if(clip!=1)wanted*=.04f;
                velocity[i]=Vector3.Lerp(velocity[i],Vector3.ClampMagnitude(wanted,1.75f),3*dt);
                var next=p+velocity[i]*dt;
                if(walk[Cell(next)]>0){density[cell]--;density[Cell(next)]++;people[i]=next;}
                else velocity[i]=Vector3.Cross(Vector3.up,wanted);
                instances[j]=Matrix4x4.TRS(p,Quaternion.LookRotation(to.normalized+Vector3.right*.001f),V(1,1,1));
            }
            if(view!=2)Graphics.RenderMeshInstanced(new RenderParams(wardrobe[g]){camera=cam},body,0,instances);
            for(int i=g,j=0;i<Count;i+=Groups,j++){
                var p=people[i];float t=age>1&&age<15?age-1:0;
                p+=V(.3f+t*.6f,1.42f+t*(1.9f+.55f*Mathf.Sin(i)),t*.35f);
                instances[j]=Matrix4x4.TRS(p,Quaternion.identity,view==2?V(.55f,density[Cell(people[i])],.55f):V(.22f,.36f,.22f));
            }
            Graphics.RenderMeshInstanced(new RenderParams(paper){camera=cam},lantern,0,instances);
        }
    }
}
