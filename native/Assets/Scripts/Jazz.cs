using System;
using System.Runtime.InteropServices;
using UnityEngine;
using UnityEngine.UI;

public sealed class Jazz:Experience
{
    [Serializable] class Caption {public string headline,line,mode;}
    readonly float[] frame=new float[128];
    readonly RawImage[] layers=new RawImage[16];
    GameScript game;
    string[] names;
    Texture2D[] pictures;
    AudioSource band;
    Text header,words,verb;
    Transform left,right;
    float scale,x0,y0,refresh;
    bool walking,select,title;
    int axis;
    public override void Begin(Playground host){
        app=host;
        game=new GameScript("Jazz");names=game.ReadState("names").Split(',');
        pictures=new Texture2D[names.Length];
        band=gameObject.AddComponent<AudioSource>();
        var data=Resources.Load<TextAsset>("Bundles/JazzBand").GetData<float>();
        band.clip=AudioClip.Create("Orchard Street",data.Length,1,22050,false);
        band.clip.SetData(data.ToArray(),0);band.loop=true;
        Resize();
    }
    public override void Resize(){
        Playground.Clear(app.ScreenUI);app.Choose();
        scale=Mathf.Min(app.Span/960,app.Height/540);
        x0=195-480*scale;y0=app.Height/2-270*scale;
        app.Panel(-app.Edge,0,app.Span,app.Height,Playground.Hex("331d39"),null,0);
        for(int i=0;i<layers.Length;i++)layers[i]=app.Node<RawImage>("Cel",0,0,0,0);
        float w=Mathf.Min(app.WidthSafe-164,730);
        header=app.Label("",8,0,w-16,44,19,Playground.Cream,app.Panel(195-w/2,app.Top,w,44,Playground.Ink).transform);
        float h=Mathf.Min(136,app.Height*.25f),row=app.Bottom-h;
        words=app.Label("",12,4,w-24,h-8,20,Playground.Ink,app.Panel(195-w/2,row,w,h,Playground.Cream).transform);
        left=app.Button("‹",app.Left,row,69,h/2-3,()=>Command(1)).transform;
        right=app.Button("›",app.Left,row+h/2+3,69,h/2-3,()=>Command(2)).transform;
        verb=app.Button("Start",app.Right-70,row,70,h,()=>Command(0),null,true).GetComponentInChildren<Text>();
        refresh=0;Tick(0,0);
    }
    public void Command(int i){
        if(walking&&i!=0)return;
        game.Command(i);refresh=0;app.Play(4);
    }
    void Update(){
        var stick=Playground.Stick;
        int next=stick.y>.55f?1:stick.y<-.55f?2:0;
        if(next!=axis&&next!=0&&select)Command(next);
        axis=next;
        if(Playground.Accept)Command(0);
        float move=stick.x;
        for(int i=0;i<Input.touchCount;i++){
            var t=Input.GetTouch(i);
            var p=app.UIPosition(new Vector2(t.position.x/Screen.width,1-t.position.y/Screen.height));
            if(walking&&p.x<app.Left+74&&p.y>app.Bottom-Mathf.Min(136,app.Height*.25f))
                move=p.y<app.Bottom-Mathf.Min(68,app.Height*.125f)?-1:1;
            else if(t.phase==UnityEngine.TouchPhase.Began&&p.y>app.Top+55&&p.y<app.Bottom-140){
                if(!walking)Command(0);
            }
            if(walking&&p.y>app.Top+55&&p.y<app.Bottom-140)move=p.x>195?1:-1;
        }
        Tick(Time.deltaTime,move);
    }
    public void Tick(float dt,float move){
        Marshal.Copy(game.Step(frame.Length*4,dt,Mathf.Abs(move)>.25?move:0,0,0),frame,0,frame.Length);
        if(frame[3]>0){game.Dispose();game=new GameScript("Jazz");band.Stop();refresh=0;return;}
        walking=frame[1]>0;select=frame[2]>0;title=frame[7]>0;
        app.Play((int)frame[4]);
        if(!title&&!band.isPlaying)band.Play();
        band.pitch=frame[5]/120f;
        for(int i=0;i<layers.Length;i++){
            var layer=layers[i];bool show=i<frame[0];
            if(layer.gameObject.activeSelf!=show)layer.gameObject.SetActive(show);
            if(!show)continue;
            int j=10+i*7,id=(int)frame[j],cell=(int)frame[j+5];
            if(!pictures[id]){
                var tex=new Texture2D(2,2,TextureFormat.RGBA32,false);
                tex.LoadImage(Resources.Load<TextAsset>("Bundles/Jazz"+names[id]).bytes,true);
                pictures[id]=tex;
            }
            layer.texture=pictures[id];
            float x=x0+frame[j+1]*scale,y=y0+frame[j+2]*scale,w=frame[j+3]*scale,h=frame[j+4]*scale;
            layer.rectTransform.anchoredPosition=new Vector2(x,-y);
            layer.rectTransform.sizeDelta=new Vector2(w,h);
            var uv=cell<0?new Rect(0,0,1,1):new Rect(cell%8/8f,1-(cell/8+1)/7f,1/8f,1/7f);
            if(frame[j+6]<0){uv.x+=uv.width;uv.width=-uv.width;}
            layer.uvRect=uv;
        }
        if(Time.unscaledTime<refresh)return;
        refresh=Time.unscaledTime+.05f;
        var text=JsonUtility.FromJson<Caption>(game.ReadState("message"));
        header.text=text.headline;header.transform.parent.gameObject.SetActive(!title);
        words.text=text.line;words.transform.parent.gameObject.SetActive(text.line.Length>0);
        left.gameObject.SetActive(walking||select);right.gameObject.SetActive(walking||select);
        verb.text=title?"Start":walking?"Act":select?"Pick":"Next";
    }
    public override void Close(){
        game.Dispose();Destroy(band.clip);
        foreach(var picture in pictures)if(picture)Destroy(picture);
    }
}
