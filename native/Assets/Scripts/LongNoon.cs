using UnityEngine;
using UnityEngine.UI;

public class LongNoon:TrailGame
{
    readonly string[] targets={"Old Sleeper","Glass Garden","Blue Oasis","Lantern"};
    Material splats;
    ComputeBuffer cloud,pose;
    RectTransform needle;
    Image box;
    Text speech;
    int count;
    protected override void Setup()
    {
        script=new GameScript("Noon");state=new float[32+256*12];
        var data=Resources.Load<TextAsset>("Bundles/NoonWorld");
        count=data.GetData<uint>().Length/8;
        cloud=new ComputeBuffer(count*2,16);
        cloud.SetData(data.GetData<uint>());
        Resources.UnloadAsset(data);
        pose=new ComputeBuffer(256*3,16);
        splats=Own(new Material(Resources.Load<Shader>("Noon")));
        splats.SetBuffer("_Cloud",cloud);splats.SetBuffer("_Pose",pose);
    }
    public override void Close(){cloud?.Dispose();pose?.Dispose();base.Close();}
    protected override void Layout()
    {
        app.Button("‹",app.Left,app.Top+61,60,48,()=>script.Command(1));
        app.Button("›",app.Right-60,app.Top+61,60,48,()=>script.Command(-1));
        needle=app.Panel(195,app.Height/2,0,0,Color.clear).rectTransform;
        app.Panel(66,-13,26,26,Glass,needle,13);
        app.Label(">",66,-13,26,26,21,Gold,needle);
        float w=Mathf.Min(app.WidthSafe-164,470);
        box=app.Panel(195-w/2,app.Top+53,w,110,Glass);
        speech=app.Label("",12,6,w-24,98,17,Playground.Cream,box.transform);
    }
    protected override void Update(){
        if(Input.GetKeyDown(KeyCode.JoystickButton4))script.Command(1);
        if(Input.GetKeyDown(KeyCode.JoystickButton5))script.Command(-1);
        base.Update();
    }
    protected override void Draw()
    {
        var s=state;
        float yaw=s[15],half=s[16]*.5f;
        pose.SetData(s,32,0,256*12);
        splats.SetVector("_Eye",new Vector4(s[12],s[13],s[14],0));
        splats.SetVector("_Frame",new Vector4(Mathf.Cos(yaw),Mathf.Sin(yaw),half*cam.aspect,half));
        splats.SetVector("_Mood",new Vector4(s[19],s[17],s[18],s[20]));
        cam.backgroundColor=Color.Lerp(Playground.Hex("f9dab4"),Playground.Hex("dc8398"),s[18]);
        var rp=new RenderParams(splats){camera=cam,worldBounds=new Bounds(Vector3.zero,Vector3.one*400)};
        Graphics.RenderPrimitives(rp,MeshTopology.Triangles,count*6);
        needle.gameObject.SetActive(s[22]<0);
        needle.localRotation=Quaternion.Euler(0,0,Mathf.Atan2(-s[7],s[6])*Mathf.Rad2Deg-yaw*Mathf.Rad2Deg);
        box.gameObject.SetActive(s[9]>0);
        if(s[9]>0)speech.text=script.ReadState("speech");
        primary.text=s[9]==1?"Next":s[10]==2?(s[4]==3?"Set":"Look"):"Talk";
        status.text=s[8]==3?"Evening returns":$"Shards  {s[4]}/3    •    {targets[(int)s[5]]}";
    }
}
