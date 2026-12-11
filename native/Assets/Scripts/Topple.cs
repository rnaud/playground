using System.Collections.Generic;
using System.Runtime.InteropServices;
using UnityEngine;
using UnityEngine.UI;

[DefaultExecutionOrder(100)]
public class Topple : Experience
{
    const int Max=160;
    GameScript script;
    readonly float[] state=new float[4+Max*3];
    readonly List<Rigidbody> pieces=new List<Rigidbody>();
    readonly List<Transform> shadows=new List<Transform>();
    readonly List<Material> materials=new List<Material>();
    readonly string[] names={"Spiral","Switchback","Ribbon","Your run"};
    Material[] paints;
    Material shade;
    PhysicsMaterial ivory;
    Vector3 gravity;
    Text status,speed,play,caption;
    RectTransform cursor;
    Vector2 pointer=new Vector2(.5f,.5f);
    int preset,lastCount;
    float scale,fixedStep;
    bool rolling,drawing,pad,slow;
    public int Fallen {get;private set;}
    public int Count=>pieces.Count;

    Material Paint(string hex,float alpha=1)
    {
        var m=new Material(Resources.Load<Shader>("Workshop"));
        Color c=Playground.Hex(hex);c.a=alpha;
        m.SetColor("_Tint",c);
        materials.Add(m);return m;
    }
    GameObject Box(string title,Vector3 size,Material material,bool solid=true)
    {
        var go=GameObject.CreatePrimitive(PrimitiveType.Cube);
        go.name=title;go.transform.SetParent(transform,false);go.transform.localScale=size;
        go.GetComponent<MeshRenderer>().sharedMaterial=material;
        var box=go.GetComponent<BoxCollider>();
        if(!solid)box.enabled=false;
        else box.contactOffset=.002f;
        return go;
    }
    public override void Begin(Playground host)
    {
        app=host;script=new GameScript("Topple");
        fixedStep=Time.fixedDeltaTime;scale=Time.timeScale;gravity=Physics.gravity;
        ivory=new PhysicsMaterial("Ivory"){staticFriction=.3f,dynamicFriction=.3f,bounciness=.06f};
        cam.orthographic=true;
        cam.transform.rotation=Quaternion.Euler(57,0,0);
        cam.transform.position=Vector3.up*.16f-cam.transform.forward*11;
        paints=new[]{Paint("f6bf43"),Paint("ff704d"),Paint("ef4776"),Paint("a376ea"),
            Paint("4987ff"),Paint("48d9d4"),Paint("82e799"),Paint("ffebac")};
        shade=Paint("10202a",.5f);
        var floor=Box("Felt",new Vector3(40,.2f,40),Paint("274656",0));
        floor.transform.position=Vector3.down*.1f;
        Resize();Pattern(0);
    }
    public override void Resize()
    {
        Playground.Clear(app.ScreenUI);
        cam.orthographicSize=Mathf.Max(4.92f,3.44f*Screen.height/Screen.width);
        app.Button("Exit",12,app.Top,59,44,app.Home);
        app.Label("Topple",77,app.Top,230,44,26,Playground.Cream);
        app.Button("Layout",302,app.Top,76,44,()=>Pattern((preset+1)%3));
        status=app.Label("",0,app.Top+44,390,31,18,Playground.Cream);
        caption=app.Label("",4,app.Bottom-89,382,34,15,Playground.Cream);
        app.Button("Clear",12,app.Bottom-48,81,48,()=>Pattern(3));
        speed=app.Button("",101,app.Bottom-48,109,48,Speed).GetComponentInChildren<Text>();
        play=app.Button("",218,app.Bottom-48,160,48,Push).GetComponentInChildren<Text>();
        cursor=app.Panel(0,0,15,15,Playground.Mint).rectTransform;
        cursor.GetComponent<Image>().raycastTarget=false;
        cursor.gameObject.SetActive(false);
        if(app.Wide&&app.Edge>160){
            app.Label("A    Push / reset\nX    Clear\nY    Layout",-app.Edge,140,app.Edge,325,18,Playground.Cream);
            app.Label("Stick    Move\nR1    Draw\nL1    Speed",390,140,app.Edge,325,18,Playground.Cream);
        }
        Labels();
    }
    void Speed(){
        slow=!slow;
        if(rolling)Time.timeScale=slow?.32f:1;
        Labels();
    }
    void Restore(){Physics.gravity=gravity;Time.timeScale=scale;Time.fixedDeltaTime=fixedStep;}
    void Pattern(int id)
    {
        Restore();rolling=drawing=held=false;lastCount=Fallen=0;
        preset=id;script.Command(id);Arrange(0,0,0);
    }
    void Arrange(int draw,float x,float z)
    {
        Marshal.Copy(script.Step(state.Length*4,0,draw,x,z),state,0,state.Length);
        int n=(int)state[0];
        while(pieces.Count>n){
            int i=pieces.Count-1;
            pieces[i].gameObject.SetActive(false);shadows[i].gameObject.SetActive(false);
            Destroy(pieces[i].gameObject);Destroy(shadows[i].gameObject);
            pieces.RemoveAt(i);shadows.RemoveAt(i);
        }
        Vector3 size=new Vector3(state[1],state[2],state[3]);
        for(int i=0;i<n;i++){
            if(i>=pieces.Count){
                var go=Box("Domino",size,paints[(i/5)%8]);
                go.GetComponent<BoxCollider>().sharedMaterial=ivory;
                var body=go.AddComponent<Rigidbody>();
                body.maxAngularVelocity=48;body.solverIterations=10;
                body.interpolation=RigidbodyInterpolation.Interpolate;
                pieces.Add(body);
                shadows.Add(Box("Shade",new Vector3(.14f,.002f,.28f),shade,false).transform);
            }
            var rb=pieces[i];int p=4+3*i;
            rb.isKinematic=true;
            rb.position=new Vector3(state[p],size.y*.5f,state[p+1]);
            rb.rotation=Quaternion.Euler(0,state[p+2]*Mathf.Rad2Deg,0);
        }
        Labels();
    }
    public void Push()
    {
        if(rolling){
            Restore();rolling=false;lastCount=Fallen=0;Arrange(0,0,0);return;
        }
        if(pieces.Count<2)return;
        Time.timeScale=slow?.32f:1;
        // The web layout uses ten centimetres per world unit.
        Physics.gravity=Vector3.down*98.1f;
        Time.fixedDeltaTime=1/180f;
        rolling=true;
        foreach(var rb in pieces){rb.isKinematic=false;rb.Sleep();}
        Nudge(0);Labels();
    }
    void Nudge(int index)
    {
        var rb=pieces[index];
        rb.WakeUp();
        rb.angularVelocity=rb.transform.forward*-15f;
        rb.linearVelocity=rb.transform.right*3.6f;
    }
    void Labels()
    {
        speed.text=slow?"Slow motion":"Normal";
        play.text=rolling?"Reset":Count>=2?"Push":"Draw a run";
        status.text=rolling?$"{Fallen} / {Count} toppled":$"{names[preset]}    ·    {Count} tiles";
        caption.text=rolling?(Fallen==Count?"Clean sweep!":app.Wide?"Press A to reset":"Tap a standing tile to help it along"):
            app.Wide?"Hold R1 and move to draw your own run":"Drag to draw a run, then push";
    }
    void Update()
    {
        if(Time.frameCount==app.Entered)return;
        if(Playground.Accept)Push();
        if(Input.GetKeyDown(KeyCode.JoystickButton3))Pattern((preset+1)%3);
        if(Input.GetKeyDown(KeyCode.JoystickButton2))Pattern(3);
        if(Input.GetKeyDown(KeyCode.JoystickButton4))Speed();
        int phase=TouchPhase();
        if(phase==1)pad=false;
        var stick=Playground.Stick;
        bool down=Input.GetKey(KeyCode.JoystickButton5);
        if(stick.sqrMagnitude>.01f||down)pad=true;
        if(pad){
            pointer+=new Vector2(stick.x*Screen.height/Screen.width,-stick.y)*Time.unscaledDeltaTime*.41f;
            pointer.x=Mathf.Clamp01(pointer.x);pointer.y=Mathf.Clamp(pointer.y,.15f,.83f);
            point=pointer;phase=down?(drawing?2:1):0;drawing=down;
        }
        cursor.gameObject.SetActive(pad&&!rolling);
        cursor.anchoredPosition=new Vector2((point.x-.5f)*app.Span+187,-point.y*app.Height+7);
        if(phase==1||phase==2){
            var ray=cam.ViewportPointToRay(new Vector3(point.x,1-point.y,0));
            if(rolling&&phase==1&&Physics.Raycast(ray,out var hit)&&hit.rigidbody){
                int index=pieces.IndexOf(hit.rigidbody);
                if(index>=0&&hit.transform.up.y>.8f)Nudge(index);
            }else if(!rolling){
                Vector3 p=ray.GetPoint(-ray.origin.y/ray.direction.y);
                if(phase==1){preset=3;script.Command(3);}
                Arrange(1,p.x,p.z);
            }
        }
        int fallen=0;
        for(int i=0;i<Count;i++){
            var t=pieces[i].transform;var shadow=shadows[i];
            if(t.up.y<.72f)fallen++;
            var pos=t.position;
            shadow.position=new Vector3(pos.x+.04f,.002f,pos.z+.026f);
            shadow.rotation=Quaternion.Euler(0,Mathf.Atan2(t.forward.x,t.forward.z)*Mathf.Rad2Deg,0);
            shadow.localScale=new Vector3(.14f+.35f*(1-Mathf.Abs(t.up.y)),.002f,.28f);
        }
        if(rolling&&fallen!=lastCount){
            if(fallen>lastCount)app.Play(fallen==Count?3:1);
            Fallen=lastCount=fallen;Labels();
        }
    }
    public override void Close(){
        Restore();script?.Dispose();Destroy(ivory);
        foreach(var material in materials)Destroy(material);
    }
}
