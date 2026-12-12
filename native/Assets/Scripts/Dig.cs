using System;
using System.Runtime.InteropServices;
using UnityEngine;
using UnityEngine.UI;

[DefaultExecutionOrder(100)]
public class Dig:Experience
{
    [Serializable] class SaveEnvelope {public string json;}
    [Serializable] class Item {public string text;public bool disabled;}
    [Serializable] class Menu {public string title,detail,stats;public Item[] actions;}
    const string Slot="dig.v1";
    GameScript script;
    Texture2D mine,room;
    int[] info=new int[8];
    Text score,depth;
    Transform menu;
    bool refresh,showRoom;
    PixelBatch batch;
    bool digging;

    public static string Setup(int height,string json)
    {
        // localStorage.getItem returns text. The game parses the save exactly once.
        string saved=JsonUtility.ToJson(new SaveEnvelope{json=json});
        return "globalThis.viewportHeight="+height*2+";globalThis.initialSave=("+saved+").json;";
    }
    public override void Begin(Playground host){app=host;Resize();}
    public override void Resize()
    {
        held=digging=false;menu=null;
        Playground.Clear(app.ScreenUI);app.Choose();
        // Match the web camera's minimum sight lines and maximum render width.
        float aspect=app.Span/app.Height;
        int width=Mathf.Clamp(Mathf.RoundToInt(273*aspect),198,530);
        int height=width==198||width==530?Mathf.RoundToInt(width/aspect):273;
        script??=new GameScript("Dig",Setup(420,PlayerPrefs.GetString(Slot,"")));
        script.Viewport(width,height);
        batch??=new PixelBatch(false);
        if(mine)Destroy(mine);
        mine=Texture(width,height);
        if(!room)room=Texture(196,108);
        Picture(mine,-app.Edge,0,app.Span,app.Height,null);
        score=app.Button("",77,app.Top,82,44,()=>Act(-4)).GetComponentInChildren<Text>();
        depth=app.Label("",163,app.Top,72,44,17,Playground.Cream);
        app.Button("Burrow",237,app.Top,77,44,()=>Act(-3));
        app.Button("II",321,app.Top,54,44,()=>Act(-2));
        Tick(.04f,0);
    }
    Texture2D Texture(int w,int h)=>new Texture2D(w,h,TextureFormat.RGBA32,false){filterMode=FilterMode.Point};
    void Picture(Texture2D tex,float x,float y,float w,float h,Transform parent)
    {
        var image=app.Node<RawImage>("Pixels",x,y,w,h,parent);
        image.texture=tex;image.raycastTarget=false;image.uvRect=new Rect(0,1,1,-1);
    }
    void Store()
    {
#if UNITY_IOS && DEVELOPMENT_BUILD
        if(DeviceReview.Enabled)return;
#endif
        string save=script.ReadState("saveData");
        if(!string.IsNullOrEmpty(save)){PlayerPrefs.SetString(Slot,save);PlayerPrefs.Save();}
    }
    public override void Close()
    {
        if(script!=null){script.Command(-1);Store();script.Dispose();script=null;}
        batch?.Dispose();batch=null;
        if(mine)Destroy(mine);if(room)Destroy(room);
    }
    protected override void OnApplicationPause(bool pause)
    {
        base.OnApplicationPause(pause);
        if(pause&&script!=null){digging=false;script.Command(-1);Store();}
    }
    void Act(int id){held=digging=false;script.Command(id);refresh=true;}
    void Update()
    {
        int phase=0;
        if(!menu&&Time.frameCount>app.Entered){
            if(Input.GetKeyDown(KeyCode.JoystickButton2))Act(-4);
            else if(Input.GetKeyDown(KeyCode.JoystickButton3))Act(-3);
            else if(Input.GetKeyDown(KeyCode.JoystickButton7)||Input.GetKeyDown(KeyCode.JoystickButton10))Act(-2);
            else if(Input.GetButton("Submit")){
                var stick=Playground.Stick;
                point=new Vector2(.5f,.5f);
                if(digging)point+=new Vector2(stick.x*20/mine.width,-stick.y*20/mine.height);
                phase=digging?2:1;digging=true;
            }else if(digging){phase=3;digging=false;}
            else phase=TouchPhase();
        }
        Tick(Time.unscaledDeltaTime,phase);
    }
    public void Tick(float dt,int phase)
    {
        var data=script.Step(PixelBatch.Bytes,dt,phase,point.x,point.y);
        Marshal.Copy(data,info,0,8);
        bool paused=info[4]!=0;
        if(!paused){
            batch.Draw(data,mine);
            if(menu){app.Choose();menu.gameObject.SetActive(false);Destroy(menu.gameObject);menu=null;}
        }
        if(info[5]!=0)Store();
        if(info[6]!=0){Close();Resize();return;}
        if(info[7]!=0)app.Play(info[7]);
        score.text=info[2]+" gold";depth.text=info[3]+" m";
        if(paused){
            held=false;
            if(!menu||refresh)ShowMenu();
            if(showRoom){
                int bytes=196*108*4;
                room.LoadRawTextureData(script.Room(bytes),bytes);room.Apply(false);
            }
        }
        refresh=false;
    }
    void ShowMenu()
    {
        if(menu){menu.gameObject.SetActive(false);Destroy(menu.gameObject);}
        var state=JsonUtility.FromJson<Menu>(script.ReadState("menuState"));
        menu=app.Panel(0,0,390,app.Height,new Color(.07f,.045f,.09f,.94f),null,0).transform;
        float y=app.Top;
        app.Label(state.title,80,y,230,40,26,Playground.Cream,menu);y+=44;
        showRoom=state.title=="The burrow";
        if(showRoom){
            float h=Mathf.Min(180,(app.Bottom-y)*.29f);
            Picture(room,195-h*.9074f,y,h*1.8148f,h,menu);y+=h+6;
        }
        if(state.detail.Length>0){
            float h=state.detail.Length>100?92:54;
            app.Label(state.detail,23,y,344,h,15,Playground.Cream,menu,TextAnchor.MiddleCenter,false);y+=h;
        }
        app.Label(state.stats,14,y,362,32,15,Playground.Mint,menu);y+=40;
        int count=state.actions.Length;
        bool shelf=state.title=="Keepsakes";
        int rows=shelf?count-6:count;
        float line=Mathf.Min(61,(app.Bottom-y)/rows);
        var buttons=new Button[count];
        for(int i=0;i<count;i++){
            var item=state.actions[i];int index=i;
            bool small=shelf&&i<9;
            float width=small?114:350;
            var b=app.Button(item.text,20+(small?118*(i%3):0),y,width,line-5,()=>Act(index),menu,i==count-1);
            b.interactable=!item.disabled;buttons[i]=b;
            if(!small||i%3==2)y+=line;
        }
        if(app.Wide||app.Pad)app.Choose(Array.ConvertAll(buttons,Playground.Highlight));
    }
}
