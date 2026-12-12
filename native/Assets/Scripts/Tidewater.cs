using System.Runtime.InteropServices;
using UnityEngine;
using UnityEngine.UI;

[DefaultExecutionOrder(100)]
public class Tidewater : MeshGame
{
    const int Count=8;
    readonly Transform[] bells=new Transform[Count];
    readonly float[] state=new float[12+4*Count];
    GameScript script;
    Mesh hull,buoy,surface;
    Material paint,sea;
    Transform boat,water;
    Text score,guide;
    Button again;
    int rung;
    float ringUntil;

    // Concentric rings keep most vertices close to the hull and span the horizon.
    static Mesh Ocean()
    {
        const int spokes=144,rings=100;
        var v=new Vector3[(rings+1)*spokes];
        var t=new int[6*rings*spokes];
        for(int j=0;j<=rings;j++){
            float radius=j*.36f+Mathf.Pow(j/(float)rings,9)*520;
            for(int i=0;i<spokes;i++){
                float a=2*Mathf.PI*i/spokes;
                int k=j*spokes+i,next=j*spokes+(i+1)%spokes;
                v[k]=new Vector3(Mathf.Sin(a)*radius,0,Mathf.Cos(a)*radius);
                if(j==rings)continue;
                t[6*k]=k;t[6*k+1]=next;t[6*k+2]=k+spokes;
                t[6*k+3]=next;t[6*k+4]=next+spokes;t[6*k+5]=k+spokes;
            }
        }
        return new Mesh{name="Sea",vertices=v,triangles=t};
    }
    public override void Begin(Playground host)
    {
        app=host;
        script=new GameScript("Tidewater");
        cam.backgroundColor=Playground.Hex("bfdff2");
        paint=new Material(Resources.Load<Shader>("Meadow"));
        sea=new Material(Resources.Load<Shader>("Sea"));
        hull=Load("Sloop");buoy=Load("Buoy");surface=Ocean();
        boat=Show(hull,paint);water=Show(surface,sea);
        for(int i=0;i<Count;i++)bells[i]=Show(buoy,paint);
        Resize();Tick(0,0,false);
    }
    public override void Resize()
    {
        held=false;
        Playground.Clear(app.ScreenUI);
        var panel=app.Panel(85,app.Top,220,48,Playground.Ink);
        score=app.Label("",5,0,210,48,17,Playground.Cream,panel.transform);
        guide=app.Label("",5,0,340,54,17,Playground.Mint,
            app.Panel(20,app.Bottom-54,350,54,Playground.Ink).transform);
        again=app.Button("New course",95,app.Height*.56f,200,54,Restart,null,true);
        again.gameObject.SetActive(rung==Count);
    }
    void Restart(){script.Command(0);rung=0;ringUntil=0;held=false;Tick(0,0,false);}
    void Update()
    {
        if(Time.frameCount<=app.Entered)return;
        if(rung==Count&&Playground.Accept){Restart();return;}
        TouchPhase();
        float steer=held?Mathf.Clamp((point.x-.5f)*2.6f,-1,1):Playground.Stick.x;
        Tick(Time.deltaTime,steer,held||Input.GetButton("Submit"));
    }
    public void Tick(float dt,float steer,bool sail)
    {
        var ptr=script.Step(state.Length*4,dt,steer,sail?1:0,0);
        Marshal.Copy(ptr,state,0,state.Length);
        var p=new Vector3(state[0],0,state[2]);
        var yaw=Quaternion.Euler(0,state[3]*Mathf.Rad2Deg,0);
        var f=yaw*Vector3.left;
        boat.SetPositionAndRotation(p+Vector3.up*state[1],
            yaw*Quaternion.Euler(-state[5]*Mathf.Rad2Deg,0,-state[4]*Mathf.Rad2Deg));
        for(int i=0;i<Count;i++){
            int k=12+i*4;
            bells[i].position=new Vector3(state[k],state[k+1],state[k+2]);
            bells[i].gameObject.SetActive(state[k+3]==0);
        }
        water.position=new Vector3(Mathf.Round(p.x),0,Mathf.Round(p.z));
        sea.SetVector("_Helm",new Vector4(p.x,p.z,f.x,f.z));
        sea.SetFloat("_Clock",state[11]);sea.SetFloat("_Speed",state[6]);
        cam.transform.position=p-15*f+Vector3.up*9;
        cam.transform.LookAt(p+f*6+Vector3.up*2);
        if(rung!=state[8]){
            rung=(int)state[8];ringUntil=Time.time+1.1f;
            app.Play(rung==Count?3:4);
        }
        score.text=$"{rung} / 8 bells     ·     {state[7]:F1} s";
        int angle=Mathf.RoundToInt(state[10]*Mathf.Rad2Deg);
        string course=Mathf.Abs(angle)<4?"Ahead":angle<0?$"Left  {-angle}°":$"Right  {angle}°";
        guide.text=rung==Count?"All eight bells rung!":Time.time<ringUntil?"Bell rung!":
            !sail&&state[6]<.5f?(app.Pad?"Hold A and steer with the stick":"Hold to sail. Slide left or right to steer."):
            $"{course}     ·     {state[9]:F0} m     ·     {state[6]*1.944f:F1} kn";
        again.gameObject.SetActive(rung==Count);
    }
    public override void Close()
    {
        script?.Dispose();Destroy(hull);Destroy(buoy);Destroy(surface);Destroy(sea);Destroy(paint);
    }
}
