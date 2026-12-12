using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UI;

public class Gloamhollow:TrailGame
{
    [Serializable] class Frame {public int x,y,w,h,ax,ay;}
    [Serializable] class Sheet {public Frame[] frames;[NonSerialized] public Texture2D art;}
    [Serializable] class Level {public Frame[] ground,lamps,ladders,ledges;}
    readonly Dictionary<string,Sheet> sheets=new();
    readonly string[] poses={"hero_acts","hero_run8","hero_climb","hero_hurt"};
    readonly RawImage[] back=new RawImage[3],foes=new RawImage[4];
    readonly RectTransform[] sparks=new RectTransform[4];
    readonly Image[] lights=new Image[6];
    RawImage player,ride;
    RectTransform world;
    float width;
    Level level;
    protected override void Setup()
    {
        script=new GameScript("Hollow");state=new float[40];
        level=JsonUtility.FromJson<Level>(script.ReadState("level"));
        foreach(string name in new[]{"hero_acts","hero_run8","hero_climb","hero_hurt","gloam","post","lantern","slab","bg_sky","bg_far","bg_mid","ground"}){
            var frames=Resources.Load<TextAsset>("Bundles/Frames_"+name);
            var sheet=frames?JsonUtility.FromJson<Sheet>(frames.text):new Sheet();
            sheet.art=Art("Gh_"+name);sheet.art.wrapMode=TextureWrapMode.Repeat;
            sheets.Add(name,sheet);
        }
    }
    RawImage Sprite(string name,float x=0,float y=0)
    {
        var p=Picture(sheets[name].art,world);
        Pose(p,name,x,y);return p;
    }
    void Pose(RawImage p,string name,float x,float y,int frame=0,bool flip=false)
    {
        var sheet=sheets[name];
        var f=sheet.frames[frame%sheet.frames.Length];
        float w=sheet.art.width,h=sheet.art.height;
        p.texture=sheet.art;
        p.uvRect=new Rect((f.x+(flip?f.w:0))/w,1-(f.y+f.h)/h,(flip?-f.w:f.w)/w,f.h/h);
        p.rectTransform.sizeDelta=new Vector2(f.w,f.h);
        p.rectTransform.anchoredPosition=new Vector2(x-(flip?f.w-f.ax:f.ax),f.ay-y);
    }
    protected override void Layout()
    {
        float scale=app.Height/300;
        width=app.Span/scale;
        for(int i=0;i<3;i++){
            var p=back[i]=Picture(sheets[new[]{"bg_sky","bg_far","bg_mid"}[i]].art);
            p.rectTransform.anchoredPosition=new Vector2(-app.Edge,0);
            p.rectTransform.sizeDelta=new Vector2(app.Span,app.Height);
        }
        world=app.Node<CanvasGroup>("Canyon",0,0,3040,300).GetComponent<RectTransform>();
        world.localScale=Vector3.one*scale;
        foreach(var q in level.ground){
            var p=Picture(sheets["ground"].art,world);
            p.rectTransform.anchoredPosition=new Vector2(q.x,-q.y);
            p.rectTransform.sizeDelta=new Vector2(q.w,302-q.y);
            p.uvRect=new Rect(0,0,q.w/149f,1);
        }
        foreach(var q in level.ledges)app.Panel(q.x,q.y,q.w,4,Playground.Hex("92afa4"),world,0);
        foreach(var q in level.ladders){
            for(int i=0;i<=q.h;i+=6)app.Panel(q.x,q.y+i,8,2,Gold,world,0);
            for(int i=0;i<=8;i+=8)app.Panel(q.x+i,q.y,1,q.h,Gold,world,0);
        }
        for(int i=0;i<level.lamps.Length;i++){
            var q=level.lamps[i];
            Sprite("post",q.x,q.y);Sprite("lantern",q.x+9,q.y-21);
            lights[i]=app.Panel(q.x+6,q.y-30,6,7,Gold,world,3);
        }
        ride=Sprite("slab");player=Sprite(poses[0]);
        for(int i=0;i<4;i++){
            foes[i]=Sprite("gloam");
            sparks[i]=app.Panel(0,0,8,3,Gold,world,1).rectTransform;
        }
    }
    protected override void Draw()
    {
        var s=state;
        // Keep the player clear of the stick on narrow portrait screens.
        float scroll=Mathf.Clamp(s[1]-width*(app.Wide?.39f:.5f),app.Wide?0:-width*.5f,3040-width);
        world.anchoredPosition=new Vector2(-app.Edge-scroll*world.localScale.x,0);
        for(int i=0;i<3;i++)back[i].uvRect=new Rect(scroll*i*.12f/702,0,width/702,1);
        Pose(player,poses[(int)s[4]],s[1],s[2],(int)s[5],s[3]<0);
        player.enabled=s[8]==0||(int)s[8]%10<5;
        Pose(ride,"slab",s[10]+16,s[11]+12);
        for(int i=0;i<4;i++){
            int k=14+i*3;
            foes[i].enabled=s[k]!=0;
            Pose(foes[i],"gloam",s[k],s[k+1],(int)s[12]/7,s[k+2]<0);
            sparks[i].gameObject.SetActive(s[26+2*i]!=0);
            sparks[i].anchoredPosition=new Vector2(s[26+2*i]-4,1-s[27+2*i]);
        }
        for(int i=0;i<6;i++)lights[i].enabled=i==5?s[9]>0:s[34+i]>0;
        status.text=s[9]>0?"Beacon lit!":s[8]>0?"Returning to the light":$"Lanterns  {s[6]}/5     •     Banished  {s[13]}";
    }
}
