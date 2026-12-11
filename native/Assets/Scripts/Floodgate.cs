using System;
using System.Runtime.InteropServices;
using UnityEngine;
using UnityEngine.UI;

[DefaultExecutionOrder(100)]
public class Floodgate : Experience
{
    GameScript script;
    Texture2D terrain,water;
    Text status,caption,title,main,toolText;
    RectTransform cursor,progress;
    Vector2 brush=new Vector2(.65f,.42f);
    int[] state=new int[8];
    int level,tool=1;
    float left,top,side;
    bool pad,painting;
    Button undo,toolButton;
    const int Length=32+64*64*4;

    public override void Begin(Playground host)
    {
        app=host;
        script=new GameScript("Floodgate");
        terrain=Texture(320);water=Texture(64);
        Resize();
    }
    Texture2D Texture(int width)=>new Texture2D(width,width,TextureFormat.RGBA32,false){
        filterMode=FilterMode.Point,wrapMode=TextureWrapMode.Clamp};
    void Map(Texture2D image)
    {
        var panel=app.Node<RawImage>("Valley",left,top,side,side);
        panel.raycastTarget=false;panel.texture=image;panel.uvRect=new Rect(0,1,1,-1);
    }
    public override void Resize()
    {
        Playground.Clear(app.ScreenUI);
        float area=app.Bottom-app.Top;
        side=Mathf.Min(app.Span-28,area-204,app.Wide?420:362);
        left=195-side/2;top=app.Top+91+(area-204-side)*.42f;
        app.Button("Exit",12,app.Top,56,44,app.Home);
        app.Label("Floodgate",80,app.Top,230,44,26,Playground.Cream);
        app.Button("Map",322,app.Top,56,44,Next);
        title=app.Label("",10,app.Top+49,370,31,17,Playground.Mint);
        app.Panel(left-4,top-4,side+8,side+8,Playground.Hex("39465b"),null,4).raycastTarget=false;
        Map(terrain);Map(water);
        cursor=app.Panel(0,0,16,16,new Color(1,1,1,.9f)).rectTransform;
        cursor.GetComponent<Image>().raycastTarget=false;
        app.Panel(4,4,8,8,Playground.Ink,cursor).raycastTarget=false;
        cursor.gameObject.SetActive(false);
        progress=app.Panel(left,top+side+4,0,4,Playground.Mint,null,0).rectTransform;
        float y=top+side+10;
        status=app.Label("",8,y,374,26,17,Playground.Cream);
        caption=app.Label("",0,y+27,390,26,14,Playground.Mint);
        float controls=app.Bottom-46;
        undo=app.Button("Undo",14,controls,78,46,Undo);
        toolButton=app.Button("",100,controls,108,46,Tool);
        toolText=toolButton.GetComponentInChildren<Text>();
        main=app.Button("",216,controls,160,46,Action,null,true).GetComponentInChildren<Text>();
        if(app.Wide&&app.Edge>126){
            app.Label("A    Draw\nX    Undo\nY    Tool", -app.Edge,top,app.Edge-20,side,18,Playground.Cream);
            app.Label("R1    Storm / retry\nL1    Map\nB    Exit",410,top,app.Edge-20,side,18,Playground.Cream);
        }
        Load();
    }
    void Next(){level=(level+1)%5;Load();}
    void Load(){
        held=painting=pad=false;tool=1;
        script.Command(level);
        terrain.LoadRawTextureData(Resources.Load<TextAsset>("Bundles/Valley"+(level<2?0:1)).bytes);
        terrain.Apply(false);
        title.text=script.ReadState("title");
        Tick(0,0,Vector2.zero);
    }
    void Undo(){if(state[0]==0)script.Command(-2);}
    void Tool(){if(state[0]==0)tool=-tool;}
    public void Action()
    {
        held=painting=false;
        if(state[0]==2)Next();
        else script.Command(state[0]==0?-1:-3);
    }
    void Update()
    {
        if(Time.frameCount==app.Entered)return;
        if(Input.GetKeyDown(KeyCode.JoystickButton4)){Next();return;}
        if(Input.GetKeyDown(KeyCode.JoystickButton5))Action();
        if(Input.GetKeyDown(KeyCode.JoystickButton2))Undo();
        if(Input.GetKeyDown(KeyCode.JoystickButton3))Tool();
        int phase=TouchPhase();
        Vector2 p=new Vector2((point.x-.5f)*app.Span/side+.5f,(point.y*app.Height-top)/side);
        if(phase==1)pad=false;
        var stick=Playground.Stick;
        bool down=Input.GetButton("Submit");
        if(stick.sqrMagnitude>.01f||down)pad=true;
        if(pad){
            brush+=new Vector2(stick.x,-stick.y)*Time.deltaTime*(down?.31f:.65f);
            brush=new Vector2(Mathf.Clamp(brush.x,0,.999f),Mathf.Clamp(brush.y,0,.999f));
            phase=down?(painting?2:1):painting?3:0;painting=down;p=brush;
        }
        cursor.gameObject.SetActive(pad&&state[0]==0);
        cursor.anchoredPosition=new Vector2(left+brush.x*side-8,-top-brush.y*side+8);
        Tick(Time.unscaledDeltaTime,phase,p);
    }
    public void Tick(float dt,int phase,Vector2 p)
    {
        int previous=state[0];
        var data=script.Step(Length,dt,phase,p.x,p.y,tool);
        Marshal.Copy(data,state,0,8);
        water.LoadRawTextureData(data+32,Length-32);water.Apply(false);
        int mode=state[0];
        if(mode!=previous&&mode>=2)app.Play(mode==2?3:2);
        progress.sizeDelta=new Vector2(side*state[2]/720f,4);
        toolText.text=tool==1?"Levee":"Channel";
        toolButton.interactable=mode==0;
        undo.interactable=mode==0&&state[6]>0;
        main.text=mode==0?"Start storm":mode==1?"Stop":mode==2?"Next storm":"Try again";
        status.text=mode==0?$"{state[1]} earth left   ·   {(tool==1?"Raise a levee":"Dig a channel")}":
            mode==1?$"Storm  {Mathf.CeilToInt((720-state[2])/60f)} s   ·   {state[4]} flooded homes":
            mode==2?"Square protected!":"Market square flooded";
        caption.text=mode==0?"Keep the gold square dry. Tap the tool to switch.":
            mode==1?(state[3]>0?"Water in the square!":"Hold the line"):
            $"{state[5]-state[4]} of {state[5]} homes stayed dry";
    }
    public override void Close(){script?.Dispose();Destroy(terrain);Destroy(water);}
}
