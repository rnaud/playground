using System.Runtime.InteropServices;
using UnityEngine;
using UnityEngine.UI;

[DefaultExecutionOrder(100)]
public class FieldGame:Experience
{
    const string Title="Bulwark";
    GameScript script;
    Texture2D board;
    RenderTexture backdrop;
    const int W=360,H=216;
    float width,height,top;
    readonly float[] data=new float[8];
    Vector2 aim=new Vector2(.5f,.4f);
    Text status,tool,action,place;
    RectTransform cursor;
    bool pad;
    public override void Begin(Playground host)
    {
        app=host;pad=app.Pad;
        board=new Texture2D(W,H,TextureFormat.RGBA32,false){filterMode=FilterMode.Point,wrapMode=TextureWrapMode.Clamp};
        backdrop=new RenderTexture(16,9,0){wrapMode=TextureWrapMode.Clamp};
        script=new GameScript(Title);
        Resize();
    }
    public void Command(int op)
    {
        script.Command(op);
        if(op>=0)place.text=script.ReadState("title")+"   ›";
        Tick(0,0,aim);
    }
    public override void Resize()
    {
        Playground.Clear(app.ScreenUI);
        float room=app.Bottom-app.Top-108;
        width=Mathf.Min(app.WidthSafe,room*W/H);height=width*H/W;
        top=app.Top+54+(room-height)*.5f;
        var fill=app.Node<RawImage>("Backdrop",-app.Edge,0,app.Span,app.Height);
        fill.texture=backdrop;fill.uvRect=new Rect(0,1,1,-1);fill.color=new Color(.29f,.31f,.4f);fill.raycastTarget=false;
        var image=app.Node<RawImage>(Title,195-width/2,top,width,height);
        image.texture=board;image.uvRect=new Rect(0,1,1,-1);image.raycastTarget=false;
        cursor=app.Panel(0,0,12,12,Color.white,null,6).rectTransform;
        cursor.GetComponent<Image>().raycastTarget=false;
        float w=Mathf.Min(app.WidthSafe-170,425);
        app.Button("Reset",app.Right-72,app.Top,72,44,()=>Command((int)data[2]));
        app.Panel(195-w/2,app.Top,w,44,Playground.Ink);
        status=app.Label("",200-w/2,app.Top,w-10,44,18,Playground.Cream);
        float cell=Mathf.Min((app.WidthSafe-24)/3,185),y=app.Bottom-46;
        place=app.Button("",195-1.5f*cell,y,cell-5,46,Next).GetComponentInChildren<Text>();
        place.text=script.ReadState("title")+"   ›";
        tool=app.Button("",195-cell/2,y,cell-5,46,()=>Command(-2)).GetComponentInChildren<Text>();
        action=app.Button("",195+cell/2,y,cell-5,46,()=>Command(-1),null,true).GetComponentInChildren<Text>();
        place.horizontalOverflow=HorizontalWrapMode.Wrap;
        place.resizeTextMaxSize=app.Wide?16:14;
        if(!app.Wide){
            string tip="Tap + to build. Tap a defence to sell it.\nSend your champion below the bridges during a wave.";
            app.Label(tip,12,top+height+4,366,72,15,Playground.Cream);
        }
        Tick(0,0,aim);
    }
    void Next(){Command(((int)data[2]+1)%5);}
    void Update()
    {
        if(Time.frameCount<=app.Entered)return;
        int phase=TouchPhase();
        if(phase==1||phase==2){
            var p=app.UIPosition(point);
            aim=new Vector2((p.x-195)/width+.5f,(p.y-top)/height);
            pad=false;
            if(aim.x<0||aim.x>1||aim.y<0||aim.y>1)phase=0;
        }
        var stick=Playground.Stick;
        if(stick.sqrMagnitude>.05f||Playground.Accept)pad=true;
        if(pad){
            aim+=Vector2.Scale(stick,new Vector2(.65f,-1))*Time.deltaTime;
            aim=new Vector2(Mathf.Clamp01(aim.x),Mathf.Clamp01(aim.y));
            phase=Playground.Accept?1:Input.GetButton("Submit")?2:0;
        }
        if(Input.GetKeyDown(KeyCode.JoystickButton2))Command(-2);
        if(Input.GetKeyDown(KeyCode.JoystickButton3))Command(-1);
        if(Input.GetKeyDown(KeyCode.JoystickButton4))Command((int)data[2]);
        if(Input.GetKeyDown(KeyCode.JoystickButton5))Next();
        Tick(Time.deltaTime,phase==3?0:phase,aim);
    }
    public void Tick(float dt,int phase,Vector2 p)
    {
        var buffer=script.Step(W*H*4+32,dt,phase,p.x,p.y);
        Marshal.Copy(buffer,data,0,8);
        board.LoadRawTextureData(buffer+32,W*H*4);
        board.Apply(false);
        if(!backdrop.IsCreated()||Time.frameCount%12==0)Graphics.Blit(board,backdrop);
        cursor.gameObject.SetActive(pad);
        cursor.anchoredPosition=new Vector2(189+width*(p.x-.5f),6-top-height*p.y);
        app.Play((int)data[0]);
        status.text=script.ReadState("status");
        tool.text=script.ReadState("tool");
        action.text=data[1]!=0?"Retry":data[3]>0?"Defending":"Start wave";
    }
    public override void Close(){script?.Dispose();Destroy(board);Destroy(backdrop);}
}
