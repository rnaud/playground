using System;
using System.Runtime.InteropServices;
using UnityEngine;
using UnityEngine.UI;

public sealed class JournalStage:Studio
{
    [Serializable] class Piece {public string kind;public float x,y,s,dx,dy,w,h,u,v,sw,sh;[NonSerialized]public RectTransform view;}
    [Serializable] class Page {public string title,place;public string[] paragraphs,cues;public Piece[] pieces;}
    [Serializable] class Book {public Page[] chapters;}
    Book book;
    Texture2D atlas,ground;
    int page,beat;
    float clock,pan;
    bool auto=true,reading;
    Piece hero;
    Text line;
    RawImage floor;
    Page chapter=>book.chapters[page];
    Texture2D Decode(string id){
        var t=Own(new Texture2D(2,2));var a=Data(id);
        t.LoadImage(a.bytes,true);Resources.UnloadAsset(a);return t;
    }
    public override void Begin(Playground host){
        app=host;book=JsonUtility.FromJson<Book>(Data("Journey").text);atlas=Decode("Cards");Go(0);
    }
    void Go(int step){
        page=(page+step+book.chapters.Length)%book.chapters.Length;clock=pan=beat=0;hero=null;
        if(ground)Destroy(ground);
        ground=Decode("Page"+page);Resize();
    }
    public override void Resize(){
        base.Resize();float s=app.Height/575;
        floor=app.Node<RawImage>("Ground",0,0,s*1500,s*640);
        floor.texture=ground;floor.raycastTarget=false;
        foreach(var a in chapter.pieces){
            var card=app.Node<RawImage>(a.kind,0,0,s*a.s*a.w,s*a.s*a.h);
            card.texture=atlas;card.uvRect=new Rect(a.u/2048,1-(a.v+a.sh)/4308,a.sw/2048,a.sh/4308);
            card.raycastTarget=false;a.view=card.rectTransform;
            if(a.kind=="cloud")hero=a;
        }
        Caption((page+1)+"   "+chapter.title+"   ·   "+chapter.place,app.Top);
        float w=Mathf.Min(750,app.WidthSafe-26);
        var bg=app.Panel(195-w/2,app.Bottom-135,w,76,new Color(.08f,.11f,.13f,.91f));
        line=app.Label(chapter.cues[beat],12,2,w-24,72,19,Playground.Cream,bg.transform);
        Bar(new[]{"‹",auto?"Pause":"Play","Read","›"},i=>{
            if(i==0||i==3)Go(i==0?-1:1);
            if(i==1){auto=!auto;Resize();}
            if(i==2){reading=true;Article(chapter.title,string.Join("\n\n",chapter.paragraphs),()=>{reading=false;Resize();});}
        });
    }
    void Update(){
        if(reading||book==null)return;
        InputFrame(false);float dt=Time.deltaTime;
        if(auto){
            clock+=dt;
            if(clock>Mathf.Max(5.8f,line.text.Split(' ').Length/3.05f+1.1f)){
                clock=0;if(beat+1==chapter.cues.Length){if(page+1<book.chapters.Length)Go(1);else{auto=false;Resize();}}
                else line.text=chapter.cues[++beat];
            }
        }
        if(hero!=null&&Move.sqrMagnitude>0){
            hero.x=Mathf.Clamp(hero.x+dt*Move.x*128,-445,445);
            hero.y=Mathf.Clamp(hero.y-dt*Move.y*106,-145,160);
        }
        float s=app.Height/575;
        pan=Mathf.Lerp(pan,hero==null?0:hero.x*.65f,dt*3);
        float cx=195-pan*s,cy=app.Height*.49f;
        floor.rectTransform.anchoredPosition=new Vector2(cx-750*s,-cy+310*s);
        int z=1;
        Array.Sort(chapter.pieces,(a,b)=>a.y.CompareTo(b.y));
        foreach(var a in chapter.pieces){
            a.view.SetSiblingIndex(z++);
            float bounce=a==hero?Mathf.Abs(Mathf.Sin(Time.time*12))*Move.magnitude*6:0;
            a.view.anchoredPosition=new Vector2(cx+(a.x+a.dx*a.s)*s,-cy-(a.y+a.dy*a.s-bounce)*s);
            a.view.localRotation=Quaternion.Euler(0,0,Mathf.Sin(Time.time*1.5f+a.x)*1.1f);
        }
    }
}

public sealed class TextureLab:Studio
{
    [Serializable] class Library {public string[] materials,styles,overlays;}
    Library library;
    GameScript generator;
    Texture2D tile;
    string[] names;
    Material mat;
    Transform sample;
    Mesh model;
    bool gallery;
    int material,style,overlay,seed=1,index;
    float hue;
    readonly byte[] pixels=new byte[64*64*4];
    public override void Begin(Playground host){
        app=host;
        generator=new GameScript("Materials");
        library=JsonUtility.FromJson<Library>(generator.ReadState("info"));
        tile=Own(new Texture2D(64,64,TextureFormat.RGBA32,false){filterMode=FilterMode.Point,wrapMode=TextureWrapMode.Repeat});
        mat=Paint("ffffff",false);names=Data("Cast").text.Split('\n');Change(0);
    }
    void Change(int step){
        if(sample){Destroy(sample.gameObject);Destroy(model);}
        if(gallery){
            index=(index+step+names.Length)%names.Length;model=Model("Sample"+index);
            sample=Show(model,mat,Vector3.zero);
        }else{
            material=(material+step+library.materials.Length)%library.materials.Length;
            Marshal.Copy(generator.Step(pixels.Length,seed,material,style,overlay,hue,1),pixels,0,pixels.Length);
            tile.LoadRawTextureData(pixels);tile.Apply(false);
        }
        Resize();
    }
    public override void Resize(){
        base.Resize();
        if(!gallery){
            float size=app.Height*.66f;
            var bg=app.Node<RawImage>("Repeat",195-app.Span/2,0,app.Span,app.Height);
            bg.texture=tile;bg.uvRect=new Rect(0,0,app.Span/size*4,-app.Height/size*4);bg.color=new Color(.36f,.36f,.36f);bg.raycastTarget=false;
            var img=app.Node<RawImage>("Tile",195-size/2,(app.Height-size)/2-20,size,size);
            img.texture=tile;img.uvRect=new Rect(0,0,1,-1);img.raycastTarget=false;
            Bar(new[]{library.styles[style],library.overlays[overlay],"Hue","Seed "+seed},i=>{
                if(i==0)style=(style+1)%library.styles.Length;if(i==1)overlay=(overlay+1)%library.overlays.Length;
                if(i==2)hue=(hue+30)%360;if(i==3)seed++;Change(0);
            },-1,1);
        }
        Caption(gallery?names[index]:library.materials[material]+"   ·   64 × 64",app.Top);
        Bar(new[]{"‹",gallery?"Textures":"Models","›"},i=>{if(i==1)gallery=!gallery;Change(i-1);});
    }
    void Update(){if(gallery){InputFrame(true,false);if(phase==0)yaw+=Time.deltaTime*15;Orbit(Vector3.zero,1.95f);}}
    public override void Close(){generator?.Dispose();base.Close();}
}
