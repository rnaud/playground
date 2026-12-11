using System;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;

public class Playground : MonoBehaviour
{
    public const float Width=390;
    public bool Wide => Screen.width>Screen.height;
    public float Height => Wide?640:Width * Screen.height / Screen.width;
    public float Span => Height*Screen.width/Screen.height;
    public float Edge => (Span-Width)/2;
    public static Vector2 Stick => new Vector2(Input.GetAxisRaw("Horizontal"),Input.GetAxisRaw("Vertical"));
    public static bool Accept => Input.GetButtonDown("Submit");
    public static bool Back => Input.GetKeyDown(KeyCode.Escape)||Input.GetKeyDown(KeyCode.JoystickButton1);
    public int Entered { get; private set; }
    Canvas canvas;
    Button[] choices;
    int current,page;
    bool inLibrary;
    float nextMove;
    public void Choose(params Button[] buttons)
    {
        choices=buttons;current=0;
        while(current<buttons.Length&&!buttons[current].interactable)current++;
        if(current<buttons.Length)Focus(current);
    }
    void Focus(int index)
    {
        current=index;
        EventSystem.current.SetSelectedGameObject(choices[index].gameObject);
    }
    void Navigate()
    {
        if(choices==null||current>=choices.Length||!choices[current])return;
        var stick=Stick;
        int move=Mathf.Abs(stick.x)>Mathf.Abs(stick.y)?Mathf.RoundToInt(stick.x):-Mathf.RoundToInt(stick.y);
        if(move==0)nextMove=0;
        else if(Time.unscaledTime>=nextMove){
            nextMove=Time.unscaledTime+(nextMove==0?.35f:.16f);
            int i=current;
            do { i=(i+move+choices.Length)%choices.Length; } while(i!=current&&!choices[i].interactable);
            Focus(i);
        }
        if(Accept)choices[current].onClick.Invoke();
    }
    public float Top => (Screen.height-Screen.safeArea.yMax)*Height/Screen.height+10;
    public float Bottom => Height-Screen.safeArea.yMin*Height/Screen.height-10;
    public Camera View {get; private set;}
    public RectTransform ScreenUI {get; private set;}
    public Font Face {get; private set;}
    public Experience Game {get; private set;}
    public static readonly Color Ink=Hex("141726"), Cream=Hex("fff7e8"), Mint=Hex("b9f6ce");
    public static Color Hex(string s){ColorUtility.TryParseHtmlString("#"+s,out var c);return c;}
    Sprite pill;
    Rect lastSafe;
    int w,h;
    AudioSource speaker;
    AudioClip[] cues;

    void Awake()
    {
        Application.targetFrameRate=60;
        Screen.sleepTimeout=SleepTimeout.NeverSleep;
        View=gameObject.AddComponent<Camera>();
        View.clearFlags=CameraClearFlags.SolidColor;
        View.nearClipPlane=.09f;
        gameObject.AddComponent<AudioListener>();
        speaker=gameObject.AddComponent<AudioSource>();
        cues=new[]{Tone(420,.07f),Tone(190,.15f),Tone(850,.24f),Tone(540,.09f)};
        canvas=new GameObject("Touch",typeof(Canvas),typeof(GraphicRaycaster)).GetComponent<Canvas>();
        canvas.renderMode=RenderMode.ScreenSpaceOverlay;
        ScreenUI=new GameObject("Frame",typeof(RectTransform)).GetComponent<RectTransform>();
        ScreenUI.SetParent(canvas.transform,false);
        Face=Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
        new GameObject("Input",typeof(EventSystem),typeof(StandaloneInputModule)).GetComponent<EventSystem>().sendNavigationEvents=false;
        pill=Rounded();
        Home();
    }
    static AudioClip Tone(float hz,float duration)
    {
        var data=new float[(int)(44100*duration)];
        for(int i=0;i<data.Length;i++){
            float t=i/44100f,s=t/duration;
            data[i]=.19f*Mathf.Sin(2*Mathf.PI*hz*t*(1-.25f*s))*(1-s)*(1-s)*Mathf.Min(1,t*300);
        }
        var clip=AudioClip.Create("Note",data.Length,1,44100,false);
        clip.SetData(data,0);return clip;
    }
    public void Play(int n){if(n>0)speaker.PlayOneShot(cues[n-1]);}
    void Update()
    {
        if(w!=Screen.width || h!=Screen.height || lastSafe!=Screen.safeArea){
            Layout();
            if(Game) Game.Resize(); else Home();
        }
        if(inLibrary && (Input.GetKeyDown(KeyCode.JoystickButton4)||Input.GetKeyDown(KeyCode.JoystickButton5))){
            Page(Input.GetKeyDown(KeyCode.JoystickButton4)?-1:1);
        }else if(Back){
            if(!Game||!Game.OnBack())Home();
        }else Navigate();
    }
    void Layout()
    {
        w=Screen.width;h=Screen.height;lastSafe=Screen.safeArea;
        canvas.scaleFactor=h/Height;
        ScreenUI.sizeDelta=new Vector2(Width,Height);
    }
    static Sprite Rounded()
    {
        const int size=64;
        var tex=new Texture2D(size,size,TextureFormat.RGBA32,false);
        for(int y=0;y<size;y++)for(int x=0;x<size;x++){
            float a=Mathf.Clamp01(32-new Vector2(x-31.5f,y-31.5f).magnitude);
            tex.SetPixel(x,y,new Color(1,1,1,a));
        }
        tex.Apply();
        return Sprite.Create(tex,new Rect(0,0,size,size),Vector2.one*.5f,100,0,SpriteMeshType.FullRect,Vector4.one*31);
    }
    public static void Clear(Transform root)
    {
        foreach(Transform t in root){t.gameObject.SetActive(false);Destroy(t.gameObject);}
    }
    public T Node<T>(string name,float x,float y,float width,float height,Transform parent=null) where T:Component
    {
        var go=new GameObject(name,typeof(RectTransform),typeof(T));
        var r=(RectTransform)go.transform;
        r.SetParent(parent?parent:ScreenUI,false);
        r.anchorMin=r.anchorMax=r.pivot=Vector2.up;
        r.anchoredPosition=new Vector2(x,-y);r.sizeDelta=new Vector2(width,height);
        return go.GetComponent<T>();
    }
    public Image Panel(float x,float y,float width,float height,Color color,Transform parent=null,float radius=15)
    {
        var image=Node<Image>("Panel",x,y,width,height,parent);
        image.color=color;
        if(radius>0){image.sprite=pill;image.type=Image.Type.Sliced;image.pixelsPerUnitMultiplier=31/radius;}
        return image;
    }
    public Text Label(string value,float x,float y,float width,float height,int size,Color color,
        Transform parent=null,TextAnchor alignment=TextAnchor.MiddleCenter,bool bold=true)
    {
        var label=Node<Text>("Label",x,y,width,height,parent);
        label.font=Face;label.text=value;label.fontSize=size;label.color=color;
        label.fontStyle=bold?FontStyle.Bold:FontStyle.Normal;
        label.alignment=alignment;label.raycastTarget=false;
        label.resizeTextForBestFit=true;label.resizeTextMinSize=9;label.resizeTextMaxSize=size;
        return label;
    }
    public Button Button(string title,float x,float y,float width,float height,Action action,Transform parent=null,bool bright=false)
    {
        var image=Panel(x,y,width,height,bright?Mint:Hex("292c40"),parent,14);
        var button=image.gameObject.AddComponent<Button>();
        button.targetGraphic=image;button.onClick.AddListener(()=>action());
        Label(title,6,1,width-12,height-2,15,bright?Ink:Cream,image.transform);
        return button;
    }
    public static Button Highlight(Button button)
    {
        var colors=button.colors;
        colors.colorMultiplier=2;
        colors.normalColor=Color.white*.5f;
        colors.highlightedColor=Color.white*.57f;
        colors.selectedColor=new Color(.6f,.92f,1,1);
        button.colors=colors;
        return button;
    }
    void Unload()
    {
        inLibrary=false;Choose();
        if(Game){Game.Close();Game.gameObject.SetActive(false);Destroy(Game.gameObject);Game=null;}
        Clear(ScreenUI);
        Layout();View.backgroundColor=Ink;
        View.transform.SetPositionAndRotation(Vector3.zero,Quaternion.identity);
        View.orthographic=false;View.fieldOfView=60;View.farClipPlane=1000;
    }
    static readonly (string id,string title,string caption)[] Catalog={
        ("pebblepaws","Pebblepaws","Dig for treasure"),
        ("tandem-rally","Tandem Rally","Meadowloop time trial"),
        ("murmuration","Murmuration","Shape the flock"),
        ("topple","Topple","Build a domino run"),
        ("floodgate","Floodgate","Protect the market square"),
        ("chimes","Chimes","Play by ear"),
        ("bramblewick","Bramblewick","Recover the Wickstone"),
        ("qanat","Qanat","The Tree That Drinks")
    };
    const int PerPage=3;
    int Pages=>(Catalog.Length+PerPage-1)/PerPage;
    void Page(int step){page=(page+step+Pages)%Pages;Home();Play(4);}
    public void Home()
    {
        Unload();
        inLibrary=true;
        int count=Math.Min(PerPage,Catalog.Length-page*PerPage);
        float avail=Bottom-Top;
        float margin=Wide?Mathf.Min(Edge,340):0;
        var buttons=new Button[count+3];
        Label("Playground",19-margin,Top+(Wide?43:1),183,54,32,Cream,null,TextAnchor.MiddleLeft);
        float y=Top+(Wide?50:7);
        buttons[count]=Button("‹",206+margin,y,42,43,()=>Page(-1));
        Label($"{page+1}/{Pages}",248+margin,y,42,43,15,Cream);
        buttons[count+1]=Button("›",290+margin,y,42,43,()=>Page(1),null,true);
        buttons[count+2]=Button("i",338+margin,y,42,43,Credits);
        if(Wide)Label("Stick    Choose          A    Play          L1 / R1    Page",195-Span/2,Bottom-79,Span,38,19,Mint);
        Color[] accent={Hex("ffd28a"),Hex("ffadc8"),Mint};
        float gap=12,card=Mathf.Min(count==2?320:245,(avail-72-(count-1)*gap)/count);
        float cw=Wide?(352+margin*2-(count-1)*gap)/count:352;
        if(Wide)card=348;
        for(int i=0;i<count;i++){
            int id=page*PerPage+i;
            var game=Catalog[id];
            var bg=Panel(Wide?19-margin+i*(cw+gap):19,Wide?Top+136:Top+68+i*(card+gap),cw,card,Hex("242739"),null,19);
            var mask=bg.gameObject.AddComponent<Mask>();mask.showMaskGraphic=true;
            var tex=Resources.Load<Texture2D>("Bundles/"+game.id);
            float thumb=card-62;
            var cover=Node<RawImage>(game.title,0,0,cw,thumb,bg.transform);
            cover.texture=tex;
            float aspect=cw/tex.width/ (thumb/tex.height);
            float u=Mathf.Min(1,aspect),v=Mathf.Min(1,1/aspect);
            // Crop the web HUD at the upper edge of the mine preview.
            if(id==0){u*=.90f;v*=.90f;}
            cover.uvRect=new Rect((1-u)/2,(1-v)/2,u,v);
            Label(game.title,17,thumb+6,cw-78,27,22,Cream,bg.transform,TextAnchor.MiddleLeft);
            Label(game.caption,18,thumb+32,cw-78,21,14,accent[i],bg.transform,TextAnchor.MiddleLeft,false);
            var circle=Panel(cw-54,thumb+11,40,40,accent[i],bg.transform,20);
            Label("›",0,-3,40,40,33,Ink,circle.transform);
            var btn=bg.gameObject.AddComponent<Button>();
            buttons[i]=btn;btn.targetGraphic=bg;btn.onClick.AddListener(()=>Open(id));
        }
        if(Wide)Choose(Array.ConvertAll(buttons,Highlight));
    }
    void Credits()
    {
        inLibrary=false;Clear(ScreenUI);
        Label("About Playground",21,Top,340,44,26,Cream,null,TextAnchor.MiddleLeft);
        Label("Eight offline experiences built with Unity.\n\n"+Resources.Load<TextAsset>("Bundles/Notices").text,
          22,Top+52,346,Bottom-Top-115,14,Cream,null,TextAnchor.UpperLeft,false);
        var back=Button("Back",20,Bottom-48,350,46,Home,null,true);
        if(Wide)Choose(Highlight(back));
    }
    public void Open(int id)
    {
        Unload();
        page=id/PerPage;Entered=Time.frameCount;
        var root=new GameObject("Experience");
        Game=id switch {
            0=>(Experience)root.AddComponent<Dig>(), 1=>root.AddComponent<Rally>(),
            2=>root.AddComponent<Flock>(), 3=>root.AddComponent<Topple>(),
            4=>root.AddComponent<Floodgate>(), 5=>root.AddComponent<Chimes>(),
            6 or 7=>root.AddComponent<Adventure>(),
            _=>throw new ArgumentOutOfRangeException(nameof(id))
        };
        if(Game is Adventure adventure)adventure.Title=Catalog[id].title;
        Game.Begin(this);
    }
}

public abstract class Experience:MonoBehaviour
{
    protected Playground app;
    protected Camera cam=>app.View;
    protected bool held;
    protected Vector2 point;
    public abstract void Begin(Playground host);
    public abstract void Resize();
    public virtual void Close(){}
    public virtual bool OnBack()=>false;
    protected int TouchPhase()
    {
        point=new Vector2(Input.mousePosition.x/Screen.width,1-Input.mousePosition.y/Screen.height);
        if(Input.GetMouseButtonDown(0)){
            if(EventSystem.current.IsPointerOverGameObject(Input.touchCount>0?Input.GetTouch(0).fingerId:-1))return 0;
            held=true;return 1;
        }
        if(!held)return 0;
        if(Input.GetMouseButton(0))return 2;
        held=false;return 3;
    }
    protected virtual void OnApplicationPause(bool pause){if(pause)held=false;}
    protected virtual void OnApplicationFocus(bool focus){if(!focus)OnApplicationPause(true);}
}
