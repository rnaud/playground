using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using UnityEngine;
using UnityEngine.UI;

[DefaultExecutionOrder(100)]
public class Rally:MeshGame
{
    GameScript script;
    Material paint;
    readonly List<Mesh> assets=new();
    readonly Transform[] racers=new Transform[6],shadows=new Transform[6],gifts=new Transform[12],shots=new Transform[48];
    Mesh acorn,honey;
    Text speed,clock,hint,items,position;
    string[] teams;
    readonly float[] state=new float[352];
    int flags,team;
    bool selecting=true,finished,paused;
    float startX,startY,steering;
    const string Best="rally.threeLaps.v1";
    static readonly string[] Names={"—","Sprout","Acorn","Honey"};
    Mesh Asset(string name){var mesh=Load(name);assets.Add(mesh);return mesh;}
    public override void Begin(Playground host)
    {
        app=host;cam.backgroundColor=Playground.Hex("9bd7ff");cam.fieldOfView=66;
        script=new GameScript("Rally");
        paint=new Material(Resources.Load<Shader>("Meadow"));
        teams=Resources.Load<TextAsset>("Bundles/Teams").text.Split('\n');
        Show(Asset("Meadow"),paint);
        var oval=new Mesh{name="Shadow"};assets.Add(oval);
        var v=new Vector3[26];var colors=new Color32[v.Length];var triangles=new int[72];
        for(int i=0;i<v.Length;i++){
            float t=2*Mathf.PI*(i-1)/24;
            if(i>0)v[i]=new Vector3(.81f*Mathf.Sin(t),0,1.22f*Mathf.Cos(t));
            colors[i]=new Color32(56,49,72,255);
            if(i<24){triangles[3*i+1]=i+1;triangles[3*i+2]=i+2;}
        }
        oval.vertices=v;oval.colors32=colors;oval.triangles=triangles;
        for(int i=0;i<6;i++){racers[i]=Show(Asset("Kart"+i),paint);shadows[i]=Show(oval,paint);}
        var gift=Asset("Gift");
        for(int i=0;i<12;i++)gifts[i]=Show(gift,paint);
        acorn=Asset("acorn");honey=Asset("honey");
        Resize();Tick(0,0,0,0,false);
    }
    public void Race(int id)
    {
        team=id;script.Command(id);selecting=finished=paused=false;flags=0;
        Resize();Tick(0,0,0,0,false);
    }
    void Pause(){paused=!paused;Resize();}
    protected override void OnApplicationPause(bool pause){
        base.OnApplicationPause(pause);
        if(pause&&!paused&&!selecting&&!finished)Pause();
    }
    public override void Resize()
    {
        held=false;Playground.Clear(app.ScreenUI);app.Choose();
        if(selecting||finished||paused){
            float y=app.Height*.5f-214;
            var pane=app.Panel(20,y,350,428,new Color(.07f,.08f,.14f,.95f)).transform;
            app.Label(selecting?"Choose your team":paused?"Race paused":$"Finish   {(int)state[3]} / 6",
                10,10,330,44,28,Playground.Cream,pane);
            var buttons=new List<Button>();
            if(selecting){
                app.Label("Meadowloop    ·    3 laps",10,53,330,29,17,Playground.Mint,pane);
                for(int i=0;i<6;i++){
                    int id=i;
                    buttons.Add(app.Button(teams[i],16,90+i*55,318,49,()=>Race(id),pane));
                }
            }else{
                if(finished){
                    app.Label($"{state[9]:F2} s    /    Best {PlayerPrefs.GetFloat(Best):F2} s",10,56,330,32,18,Playground.Mint,pane);
                    for(int i=0;i<6;i++){
                        int place=(int)state[16+12*i+10];
                        app.Label(place+"   "+teams[i],12,86+(place-1)*35,326,32,17,i==team?Playground.Mint:Playground.Cream,pane);
                    }
                }else app.Label("Drag to steer. Slide up to drift, down to brake.\nUse the back rider’s item or swap seats.\n\nSprout gives a speed boost.\nAcorns bounce. Honey slows rivals.",20,70,310,210,18,Playground.Cream,pane);
                buttons.Add(app.Button(paused?"Resume":"Race again",20,310,310,47,()=>{if(paused)Pause();else Race(team);},pane,true));
                buttons.Add(app.Button("Change team",20,365,310,47,()=>app.Open(1),pane));
            }
            app.Choose(Array.ConvertAll(buttons.ToArray(),Playground.Highlight));
            return;
        }
        app.Button("Pause",app.Right-72,app.Top,72,44,Pause);
        var time=app.Panel(90,app.Top,210,62,Playground.Ink).transform;
        clock=app.Label("",0,2,210,29,19,Playground.Cream,time);
        speed=app.Label("",0,31,210,25,16,Playground.Mint,time);
        position=app.Label("",0,0,70,43,22,Playground.Cream,app.Panel(app.Left,app.Top+54,70,43,Playground.Ink).transform);
        app.Button("Recover",app.Left,app.Bottom-53,86,53,()=>flags|=1);
        app.Button("Swap",app.Right-179,app.Bottom-53,74,53,()=>flags|=4);
        items=app.Button("",app.Right-97,app.Bottom-53,97,53,()=>flags|=2,null,true).GetComponentInChildren<Text>();
        hint=app.Label("",40,app.Top+85,310,54,25,Playground.Ink);
    }
    void Update()
    {
        if(selecting||finished||Time.frameCount<=app.Entered)return;
        if(Input.GetKeyDown(KeyCode.JoystickButton7)){Pause();return;}
        if(paused)return;
        int phase=TouchPhase();
        if(phase==1){startX=point.x;startY=point.y;}
        float dx=point.x-startX,dy=point.y-startY;
        steering=held?Mathf.Clamp(dx*5,-1,1):0;
        if(held)startX=point.x-steering*.2f;
        var stick=Playground.Stick;
        if(stick.x!=0)steering=stick.x;
        if(Input.GetKeyDown(KeyCode.JoystickButton3))flags|=1;
        if(Input.GetKeyDown(KeyCode.JoystickButton4))flags|=2;
        if(Input.GetKeyDown(KeyCode.JoystickButton6))flags|=4;
        bool brake=(held&&dy>.095f)||stick.y<-.5f||Input.GetKey(KeyCode.JoystickButton2);
        Tick(Time.deltaTime,steering,(held||stick.y>.5f||Input.GetKey(KeyCode.JoystickButton0))&&!brake?1:0,
          brake?1:0,(held&&dy<-.08f)||Input.GetKey(KeyCode.Space)||Input.GetKey(KeyCode.JoystickButton5));
    }
    Vector3 Point(int n)=>new Vector3(state[n],state[n+1],state[n+2]);
    public void Tick(float dt,float steer,float gas,float brake,bool drift)
    {
        var bytes=script.Step(4*state.Length,dt,steer,gas,brake,drift?1:0,flags);
        Marshal.Copy(bytes,state,0,state.Length);
        for(int i=0;i<6;i++){
            int n=16+12*i;
            var p=Point(n);var q=new Quaternion(state[n+3],state[n+4],state[n+5],state[n+6]);
            racers[i].SetPositionAndRotation(p,q*Quaternion.Euler(0,Mathf.Max(0,state[n+9])*720,-state[n+8]*4));
            shadows[i].SetPositionAndRotation(new Vector3(p.x,state[n+7]+.105f,p.z),q);
            if(i!=team)continue;
            var f=Vector3.ProjectOnPlane(q*Vector3.forward,Vector3.up).normalized;
            var target=p-6.1f*f+Vector3.up*3.12f;
            var eye=cam.transform;
            eye.position=dt==0||(flags&1)!=0?target:Vector3.Lerp(eye.position,target,1-Mathf.Exp(-dt*13));
            eye.LookAt(p+f*3+Vector3.up*.85f);
            cam.fieldOfView=Mathf.Lerp(cam.fieldOfView,state[4]>0?75:66,dt*6);
        }
        for(int i=0;i<12;i++){
            int n=88+i*4;
            gifts[i].gameObject.SetActive(state[n+3]<=0);
            gifts[i].SetPositionAndRotation(Point(n),Quaternion.Euler(0,Time.time*80,0));
        }
        for(int i=0;i<shots.Length;i++){
            if(i>=state[11]){if(shots[i])shots[i].gameObject.SetActive(false);continue;}
            int n=136+4*i;
            var mesh=state[n+3]==2?acorn:honey;
            if(!shots[i])shots[i]=Show(mesh,paint);
            shots[i].GetComponent<MeshFilter>().sharedMesh=mesh;
            shots[i].gameObject.SetActive(true);shots[i].position=Point(n);shots[i].localScale=Vector3.one*1.6f;
        }
        flags=0;
        if(selecting)return;
        app.Play((int)state[10]);
        position.text=$"{(int)state[3]} / 6";
        clock.text=$"Lap {Mathf.Clamp((int)state[1],1,3)} / 3    {state[2]:F2} s";
        speed.text=$"{Mathf.RoundToInt(state[0])} km/h    ·    Front {Names[(int)state[6]]}";
        items.text=state[7]==0?"Use":"Use "+Names[(int)state[7]];
        hint.text=state[8]>0?Mathf.CeilToInt(state[8]).ToString():state[13]>0?"Spin!":state[5]!=0?"Release to boost":state[4]>0?"Turbo!":state[2]<3?"Hold to drive    ·    Drag to steer":"";
        if(state[9]>0&&!finished){
            finished=true;
            PlayerPrefs.SetFloat(Best,Math.Min(PlayerPrefs.GetFloat(Best,float.MaxValue),state[9]));
            PlayerPrefs.Save();Resize();
        }
    }
    public override void Close()
    {
        script?.Dispose();foreach(var mesh in assets)Destroy(mesh);Destroy(paint);
    }
}
