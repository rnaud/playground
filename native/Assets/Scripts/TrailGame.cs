using System.Collections.Generic;
using System.Runtime.InteropServices;
using UnityEngine;
using UnityEngine.UI;

[DefaultExecutionOrder(100)]
public abstract class TrailGame:MeshGame
{
    public int Id;
    protected GameScript script;
    protected float[] state;
    protected Text status,primary,secondary;
    protected static readonly Color Glass=new Color(.06f,.08f,.16f,.72f);
    protected static Color Gold=>Playground.Hex("ffdf85");
    readonly List<Object> assets=new();
    RectTransform thumb;
    Vector2 center,first,second;
    int finger=-1;
    protected abstract void Setup();
    protected abstract void Layout();
    protected abstract void Draw();
    protected T Own<T>(T item) where T:Object {assets.Add(item);return item;}
    protected Texture2D Art(string id,int side=0)
    {
        var bytes=Resources.Load<TextAsset>("Bundles/"+id).bytes;
        var tex=Own(new Texture2D(side==0?2:side,side==0?2:side,TextureFormat.RGBA32,false));
        if(side==0){tex.LoadImage(bytes,true);tex.filterMode=FilterMode.Point;}
        else {tex.LoadRawTextureData(bytes);tex.Apply(false,true);}
        return tex;
    }
    protected RawImage Picture(Texture2D art,Transform parent=null)
    {
        var p=app.Node<RawImage>("Art",0,0,art.width,art.height,parent);
        p.texture=art;p.raycastTarget=false;
        return p;
    }
    public override void Begin(Playground host)
    {
        app=host;
        Setup();
        Resize();
    }
    public override void Close()
    {
        script?.Dispose();
        foreach(var item in assets)Destroy(item);
    }
    Text Control(Vector2 p,string label)
    {
        var circle=app.Panel(p.x-37,p.y-37,74,74,Glass,null,37);
        return app.Label(label,2,9,70,56,18,Playground.Cream,circle.transform);
    }
    public override void Resize()
    {
        Playground.Clear(app.ScreenUI);
        finger=-1;
        Layout();
        float top=app.Top;
        app.Button("Retry",app.Right-72,top,72,44,()=>app.Open(Id));
        float width=Mathf.Min(460,app.WidthSafe-174);
        app.Panel(195-width/2,top,width,44,Glass);
        status=app.Label("",201-width/2,top,width-12,44,app.Wide?19:16,Playground.Cream);
        center=new Vector2(app.Left+74,app.Bottom-77);
        first=new Vector2(app.Right-46,app.Bottom-60);
        second=new Vector2(app.Right-132,app.Bottom-105);
        app.Panel(center.x-65,center.y-65,130,130,new Color(.05f,.08f,.16f,.36f),null,65);
        thumb=app.Panel(center.x-26,center.y-26,52,52,new Color(1,1,1,.65f),null,26).rectTransform;
        primary=Control(first,Id switch{10=>"Jump",11=>"Talk",13=>"Power",_=>"Strike"});
        secondary=Control(second,Id switch{10=>"Spark",11=>"Run",13=>"Heal",_=>"Roll"});
        Tick(0,Vector2.zero);
    }
    protected virtual void Update()
    {
        if(Time.frameCount<=app.Entered)return;
        Vector2 move=Playground.Stick;
        bool a=Input.GetButton("Submit"),b=Input.GetKey(KeyCode.JoystickButton2)||Input.GetKey(KeyCode.X);
        bool found=false;
        for(int i=0;i<Input.touchCount||(i==0&&Input.GetMouseButton(0));i++){
            bool mouse=Input.touchCount==0;
            var t=mouse?default:Input.GetTouch(i);
            if(!mouse&&t.phase is UnityEngine.TouchPhase.Ended or UnityEngine.TouchPhase.Canceled)continue;
            Vector2 raw=mouse?(Vector2)Input.mousePosition:t.position;
            var p=app.UIPosition(new Vector2(raw.x/Screen.width,1-raw.y/Screen.height));
            int id=mouse?0:t.fingerId;
            if(finger==-1&&(p-center).magnitude<99)finger=id;
            if(id==finger){found=true;move=Vector2.Scale(p-center,new Vector2(1,-1))/45;}
            else if((p-first).magnitude<51)a=true;
            else if((p-second).magnitude<51)b=true;
        }
        if(!found)finger=-1;
        if(Input.GetKeyDown(KeyCode.JoystickButton3)){app.Open(Id);return;}
        Tick(Time.deltaTime,move,a,b);
    }
    public void Tick(float dt,Vector2 move,bool a=false,bool b=false)
    {
        move=Vector2.ClampMagnitude(move,1);
        thumb.anchoredPosition=new Vector2(center.x-26,-center.y+26)+move*40;
        primary.color=a?Gold:Playground.Cream;secondary.color=b?Gold:Playground.Cream;
        Marshal.Copy(script.Step(state.Length*4,dt,move.x,move.y,a?1:0,b?1:0),state,0,state.Length);
        app.Play((int)state[0]);
        Draw();
    }
}
