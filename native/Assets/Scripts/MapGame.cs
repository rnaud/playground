using System;
using System.Runtime.InteropServices;
using UnityEngine;
using UnityEngine.UI;

[DefaultExecutionOrder(100)]
public class MapGame : Experience
{
    public bool Fire;
    static readonly string[] Bearings={"N","NE","E","SE","S","SW","W","NW"};
    GameScript script;
    Texture2D terrain,water;
    Text status,caption,title,main,toolText;
    RectTransform cursor,progress;
    Vector2 brush=new Vector2(.65f,.42f);
    int[] state=new int[8];
    int level,tool=1;
    float left,top,side;
    bool pad,painting,rail;
    Button undo,toolButton;
    const int Length=32+64*64*4;

    public override void Begin(Playground host)
    {
        app=host;
        script=new GameScript(Fire?"Firebreak":"Floodgate");
        terrain=Texture(Fire?512:320);water=Texture(64);
        Load();Resize();Tick(0,0,Vector2.zero);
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
        held=painting=false;
        float area=app.Bottom-app.Top,span=app.Right-app.Left;
        rail=app.Wide&&span>=710;
        side=rail?Mathf.Min(area,span-284):Mathf.Min(span-8,area-204);
        float column=rail?Mathf.Min(376,span-side-24):span;
        left=195-(side+(rail?column+24:0))*.5f;
        top=rail?app.Top+(area-side)/2:app.Top+91+(area-204-side)*.42f;
        float x=rail?left+side+24:app.Left;
        string name=Fire?"Firebreak":"Floodgate";
        app.Label(name,x+66,app.Top,column-132,46,26,Playground.Cream);
        app.Button("Map",x+column-62,app.Top,62,46,Next);
        title=app.Label("",x,app.Top+(rail?98:49),column,34,19,Playground.Mint);
        app.Panel(left-4,top-4,side+8,side+8,Playground.Hex("39465b"),null,4).raycastTarget=false;
        Map(terrain);Map(water);
        cursor=app.Panel(0,0,16,16,new Color(1,1,1,.9f)).rectTransform;
        cursor.GetComponent<Image>().raycastTarget=false;
        app.Panel(4,4,8,8,Playground.Ink,cursor).raycastTarget=false;
        cursor.gameObject.SetActive(false);
        progress=app.Panel(left,top+side+4,0,4,Playground.Mint,null,0).rectTransform;
        float y=rail?app.Top+157:top+side+10;
        status=app.Label("",x,y,column,rail?70:26,rail?21:17,Playground.Cream);
        caption=app.Label("",x,y+(rail?84:27),column,rail?86:26,rail?19:15,Playground.Mint);
        float controls=app.Bottom-(rail?144:46);
        float w=rail?(column-12)*.5f:(column-16)*.26f;
        undo=app.Button("Undo",x,controls,w,rail?60:46,Undo);
        toolButton=app.Button("",x+w+(rail?12:8),controls,rail?w:w+14,rail?60:46,Tool);
        toolText=toolButton.GetComponentInChildren<Text>();
        main=app.Button("",rail?x:x+2*w+30,rail?controls+74:controls,rail?column:column-2*w-30,
            rail?70:46,Action,null,true).GetComponentInChildren<Text>();
        if(rail&&app.Pad)app.Label(Fire?"A  Draw / drop    X  Undo    L1  Map    R1  Start":"A  Draw    X  Undo    Y  Tool    L1  Map    R1  Storm",
            x,controls-78,column,52,16,Playground.Cream);
        title.text=script.ReadState("title");
    }
    void Next(){level=(level+1)%5;Load();}
    void Load(){
        held=painting=pad=false;tool=1;
        script.Command(level);
        terrain.LoadRawTextureData(Resources.Load<TextAsset>("Bundles/"+(Fire?"Ridge"+level:"Valley"+(level<2?0:1))).bytes);
        terrain.Apply(false);
        if(title){title.text=script.ReadState("title");Tick(0,0,Vector2.zero);}
    }
    void Undo(){if(state[0]==0)script.Command(-2);}
    void Tool(){if(!Fire&&state[0]==0)tool=-tool;}
    public void Action()
    {
        held=painting=false;
        if(Fire&&state[0]==1)return;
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
        Vector2 p=(app.UIPosition(point)-new Vector2(left,top))/side;
        if(phase==1&&(p.x<0||p.x>=1||p.y<0||p.y>=1)){held=false;phase=0;}
        if(phase==1)pad=false;
        var stick=Playground.Stick;
        bool down=Input.GetButton("Submit");
        if(stick.sqrMagnitude>.01f||down)pad=true;
        if(pad){
            brush+=new Vector2(stick.x,-stick.y)*Time.deltaTime*(down?.31f:.65f);
            brush=new Vector2(Mathf.Clamp(brush.x,0,.999f),Mathf.Clamp(brush.y,0,.999f));
            phase=down?(painting?2:1):painting?3:0;painting=down;p=brush;
        }
        cursor.gameObject.SetActive(pad&&(state[0]==0||Fire&&state[0]==1));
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
        progress.sizeDelta=new Vector2(side*state[2]/(Fire?360f:720f),4);
        if(Fire){
            int time=13*60+state[2];
            undo.interactable=mode==0&&state[6]>0;
            toolButton.interactable=false;
            toolText.text=mode==0?"Cut line":"Water";
            main.text=mode==0?"Start clock":mode==1?$"{time/60}:{time%60:00} / 19:00":mode==2?"Next valley":"Try again";
            status.text=mode==0?$"{state[1]} cuts left   ·   Wind to {Bearings[state[3]]}":
                mode==1?$"{state[1]} drops   ·   Wind to {Bearings[state[3]]}"+(rail?"\n":"   ·   ")+$"{state[4]} lost":
                mode==2?"Town protected!":"Town lost";
            caption.text=mode==0?"Draw a line between the red sparks and the town.":
                mode==1?$"Tap to drop water. Lose at most {state[7]} homes.":
                $"{state[5]-state[4]} of {state[5]} homes saved";
            return;
        }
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
