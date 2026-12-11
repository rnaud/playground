using System;
using System.Runtime.InteropServices;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.UI;

[DefaultExecutionOrder(100)]
public class Rally:Experience
{
    GameScript script;
    Material paint;
    Mesh track,kart;
    Transform body,shadow;
    Text speed,clock,hint;
    readonly float[] state=new float[15];
    bool recover,finished;
    float startX,startY,steering;
    const string Best="rally.personalBest";

    Mesh Load(string id)
    {
        var bytes=Resources.Load<TextAsset>("Bundles/"+id).bytes;
        int n=BitConverter.ToInt32(bytes,0),count=BitConverter.ToInt32(bytes,4);
        if(8L+16L*n+4L*count!=bytes.Length)throw new Exception("Invalid mesh "+id);
        var mesh=new Mesh{name=id};
        mesh.SetVertexBufferParams(n,new VertexAttributeDescriptor(VertexAttribute.Position),
            new VertexAttributeDescriptor(VertexAttribute.Color,VertexAttributeFormat.UNorm8,4));
        mesh.SetVertexBufferData(bytes,8,0,n*16);
        mesh.SetIndexBufferParams(count,IndexFormat.UInt32);
        mesh.SetIndexBufferData(bytes,8+16*n,0,count*4);
        mesh.subMeshCount=1;mesh.SetSubMesh(0,new SubMeshDescriptor(0,count));
        mesh.RecalculateBounds();
        return mesh;
    }
    Transform Show(Mesh mesh)
    {
        var go=new GameObject(mesh.name,typeof(MeshFilter),typeof(MeshRenderer));
        go.transform.SetParent(transform);
        go.GetComponent<MeshFilter>().sharedMesh=mesh;
        go.GetComponent<MeshRenderer>().sharedMaterial=paint;
        return go.transform;
    }
    public override void Begin(Playground host)
    {
        app=host;cam.backgroundColor=Playground.Hex("9bd7ff");cam.fieldOfView=66;
        script=new GameScript("Rally");
        paint=new Material(Resources.Load<Shader>("Meadow"));
        track=Load("Meadow");kart=Load("Kart");Show(track);body=Show(kart);
        var oval=new Mesh{name="Shadow"};
        var v=new Vector3[26];var colors=new Color32[v.Length];var triangles=new int[72];
        for(int i=0;i<v.Length;i++){
            float t=2*Mathf.PI*(i-1)/24;
            if(i>0)v[i]=new Vector3(.81f*Mathf.Sin(t),0,1.22f*Mathf.Cos(t));
            colors[i]=new Color32(56,49,72,255);
            if(i<24){triangles[3*i+1]=i+1;triangles[3*i+2]=i+2;}
        }
        oval.vertices=v;oval.colors32=colors;oval.triangles=triangles;shadow=Show(oval);
        Resize();Tick(0,0,0,0,false);
    }
    public override void Resize()
    {
        Playground.Clear(app.ScreenUI);
        app.Button("Exit",15,app.Top,60,44,app.Home);
        app.Button("Recover",288,app.Top,87,44,()=>recover=true);
        var time=app.Panel(86,app.Top,190,63,Playground.Ink).transform;
        clock=app.Label("",0,3,190,30,22,Playground.Cream,time);
        speed=app.Label("",0,32,190,24,14,Playground.Mint,time);
        var tip=app.Panel(20,app.Bottom-67,350,61,Playground.Ink).transform;
        tip.GetComponent<Image>().raycastTarget=false;
        hint=app.Label("",6,3,338,55,15,Playground.Cream,tip);
        if(finished)Finish();
    }
    void Finish()
    {
        finished=true;
        float best=Math.Min(PlayerPrefs.GetFloat(Best,float.MaxValue),state[9]);
        PlayerPrefs.SetFloat(Best,best);PlayerPrefs.Save();
        var panel=app.Panel(24,app.Height*.36f,342,186,Playground.Ink).transform;
        app.Label("Lap complete",12,12,318,40,29,Playground.Cream,panel);
        app.Label($"{state[9]:F2} s    /    Best {best:F2} s",12,60,318,32,18,Playground.Mint,panel);
        app.Button("Race again",30,112,282,50,()=>app.Open(1),panel,true);
    }
    void Update()
    {
        if(finished){if(Playground.Accept)app.Open(1);return;}
        int phase=TouchPhase();
        if(phase==1){startX=point.x;startY=point.y;}
        float dx=point.x-startX,dy=point.y-startY;
        steering=held?Mathf.Clamp(dx*5,-1,1):0;
        if(held)startX=point.x-steering*.2f;
        var stick=Playground.Stick;
        if(stick.x!=0)steering=stick.x;
        recover|=Input.GetKeyDown(KeyCode.JoystickButton3);
        bool brake=(held&&dy>.095f)||stick.y<-.5f||Input.GetKey(KeyCode.JoystickButton2);
        Tick(Time.deltaTime,steering,(held||stick.y>.5f||Input.GetKey(KeyCode.JoystickButton0))&&!brake?1:0,
          brake?1:0,(held&&dy<-.08f)||Input.GetKey(KeyCode.Space)||Input.GetKey(KeyCode.JoystickButton5));
    }
    public void Tick(float dt,float steer,float gas,float brake,bool drift)
    {
        var bytes=script.Step(60,dt,steer,gas,brake,drift?1:0,recover?1:0);
        Marshal.Copy(bytes,state,0,15);
        var p=new Vector3(state[0],state[1],state[2]);
        var q=new Quaternion(state[3],state[4],state[5],state[6]);
        body.SetPositionAndRotation(p,q*Quaternion.Euler(0,0,-state[13]*4));
        shadow.SetPositionAndRotation(new Vector3(p.x,state[12]+.105f,p.z),q);
        var f=Vector3.ProjectOnPlane(q*Vector3.forward,Vector3.up).normalized;
        var target=p-6.1f*f+Vector3.up*3.12f;
        var eye=cam.transform;
        eye.position=dt==0||recover?target:Vector3.Lerp(eye.position,target,1-Mathf.Exp(-dt*13));
        eye.LookAt(p+f*3+Vector3.up*.85f);
        cam.fieldOfView=Mathf.Lerp(cam.fieldOfView,state[10]>0?75:66,dt*6);
        clock.text=$"{state[9]:F2} s";
        speed.text=$"{Mathf.RoundToInt(state[7])} km/h    ·    {Mathf.Clamp01(state[8]):P0}";
        hint.text=state[11]!=0?"Release to exit drift":state[10]>0?"Turbo!":app.Wide?"A  Drive    X  Brake    R1  Drift      Y  Recover\nLeft stick to steer    ·    B  Exit":"Hold to drive  ·  Drag to steer\nSlide up to drift, down to brake";
        recover=false;
        if(state[8]>=1)Finish();
    }
    public override void Close()
    {
        script?.Dispose();Destroy(track);Destroy(kart);Destroy(paint);
        if(shadow)Destroy(shadow.GetComponent<MeshFilter>().sharedMesh);
    }
}
