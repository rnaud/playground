using System;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;

public class Playground : MonoBehaviour
{
    public const float Width=390;
    // The scene fills the window. Center the 390-unit HUD in the usable region,
    // including when the camera cutout or system UI is only on one side.
    public float Height {get;private set;}
    public float Span {get;private set;}
    public float Edge {get;private set;}
    public float Margin {get;private set;}
    public bool Wide => Span>Height;
    public bool Pad {get;private set;}
    public float WidthSafe => Width+2*Margin;
    public float Left => 10-Margin;
    public float Right => Width-10+Margin;
    public Vector2 UIPosition(Vector2 normalized) =>
        new Vector2(normalized.x*Span-Edge,normalized.y*Height);
    public static Vector2 Stick => new Vector2(Input.GetAxisRaw("Horizontal"),Input.GetAxisRaw("Vertical"));
    public static bool Accept => Input.GetButtonDown("Submit");
    public static bool Back => Input.GetKeyDown(KeyCode.Escape)||Input.GetKeyDown(KeyCode.JoystickButton1);
    public int Entered { get; private set; }
    Canvas canvas;
    Button[] choices;
    Button exit;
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
    public float Top {get;private set;}
    public float Bottom {get;private set;}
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
        pill=Rounded();LoadLibrary();
        Pad=Array.Exists(Input.GetJoystickNames(),name=>!string.IsNullOrEmpty(name));
        // Keep navigation outside the per-game UI. Menus, resize and retries rebuild ScreenUI.
        exit=Button("Exit",0,0,64,44,Home,canvas.transform);
        exit.name="Exit to library";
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
        if(Screen.width<=0||Screen.height<=0)return;
        if(w!=Screen.width || h!=Screen.height || lastSafe!=Screen.safeArea){
            Layout();
            if(Game) Game.Resize(); else if(inLibrary)Home(); else Credits();
        }
        if(inLibrary && (Input.GetKeyDown(KeyCode.JoystickButton4)||Input.GetKeyDown(KeyCode.JoystickButton5))){
            Page(Input.GetKeyDown(KeyCode.JoystickButton4)?-1:1);
        }else if(Back){
            Home();
        }else Navigate();
    }
    void Layout()
    {
        w=Screen.width;h=Screen.height;lastSafe=Screen.safeArea;
        Rect safe=lastSafe;
        if(safe.width<=0||safe.height<=0)safe=new Rect(0,0,w,h);
        float scale=Mathf.Min(safe.width/Width,safe.height/620);
        canvas.scaleFactor=scale;
        Height=h/scale;Span=w/scale;
        Margin=(safe.width/scale-Width)/2;
        Edge=Margin+safe.xMin/scale;
        Top=(h-safe.yMax)/scale+10;
        Bottom=Height-safe.yMin/scale-10;
        ScreenUI.anchoredPosition=new Vector2((safe.center.x-w*.5f)/scale,0);
        ScreenUI.sizeDelta=new Vector2(Width,Height);
        var button=(RectTransform)exit.transform;
        button.anchoredPosition=new Vector2(safe.xMin/scale+10,-Top);
        // Retain a generous touch target when the landscape HUD is scaled down.
        exit.image.raycastPadding=Wide?new Vector4(-6,-14,-6,-10):new Vector4(-2,-2,-2,-2);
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
        if(Wide)image.raycastPadding=new Vector4(-2,-7,-2,-7);
        Label(title,6,1,width-12,height-2,Wide?19:15,bright?Ink:Cream,image.transform);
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
        inLibrary=false;Choose();exit.gameObject.SetActive(false);
        if(Game){Game.Close();Game.gameObject.SetActive(false);Destroy(Game.gameObject);Game=null;}
        Clear(ScreenUI);
        Layout();View.backgroundColor=Ink;
        View.transform.SetPositionAndRotation(Vector3.zero,Quaternion.identity);
        View.orthographic=false;View.fieldOfView=60;View.farClipPlane=1000;
    }
    static readonly (string id,string title,string caption)[] Catalog={
        ("pebblepaws","Pebblepaws","Dig for treasure"),
        ("tandem-rally","Tandem Rally","Six teams · Three laps"),
        ("murmuration","Murmuration","Shape the flock"),
        ("topple","Topple","Build a domino run"),
        ("floodgate","Floodgate","Protect the market square"),
        ("chimes","Chimes","Play by ear"),
        ("bramblewick","Bramblewick","Recover the Wickstone"),
        ("qanat","Qanat","The Tree That Drinks"),
        ("firebreak","Firebreak","Guard five valleys"),
        ("tidewater","Tidewater","Ring the eight sea bells"),
        ("gloamhollow","Gloamhollow","Light the canyon beacon"),
        ("long-noon","The Long Noon","Gather the three sun-shards"),
        ("thornmeadow","Thornmeadow","Awaken the runestones"),
        ("thornmeadow-survivors","Thornmeadow Survivors","Hold out until dawn"),
        ("erosion","Erosion","Sculpt a watershed"),
        ("liberation","Libération","Paris 1944 • Seven missions"),
        ("bulwark","Bulwark","Hold the gate until dawn"),
        ("condemned","Condemned","Clear eight building sites"),
        ("undermine","Undermine","Tunnel to the vault"),
        ("burrow","Burrow","Find the eight hidden places"),
        ("getaway","Voxel Getaway","Jobs across the city"),
        ("open-road","Open Road","Fares, races and road trips"),
        ("automates","Les Automates","Paris · 1934"),
        ("voxels","Voxels","Drive and walk in two worlds"),
        ("sprite-stacking","Sprite Stacking","Explore the layers"),
        ("hock-shop-blues","Hock Shop Blues","New York · 1934"),
        ("verdigris","Verdigris","Six districts to explore"),
        ("colossus","Colossus","Awaken the five lanterns"),
        ("banjo-kazooie","Banjo-Kazooie","Spiral Mountain · Paper story"),
        ("ember","Ember","Tend a woodland fire"),
        ("pour","Pour","Mix four liquids"),
        ("festival","Festival","A river of lanterns"),
        ("mycelia","Mycelia","A living sculpture garden"),
        ("nedo-lab","Soft Machines","Jelly Delivery and Motion Lab"),
        ("texgen","Texgen","Textures and characters"),
        ("village","Village Life","Prepare the island by dusk"),
        ("planetfall","Planetfall","From orbit to the grass"),
        ("leaf-kit","The Leaf Kit","Twelve animation principles"),
        ("lantern-keeper","The Lantern Keeper","A toy on a paper stage"),
        ("million-trees","Million Trees","Explore the forest canopy"),
        ("ffvii-story","Final Fantasy VII","The Paper Journey"),
        ("sand3d-live","Sand3D","100 objects from code"),
        ("sand3d-world","A World from Code","Explore the house and garden"),
        ("painting-styles","Painting Styles","Eight interactive studies")
    };
    // The two ordered shelves come from the same cards as the website.
    int[][] shelves;
    int shelf;
    int Pages=>(shelves[shelf].Length+2)/3;
    void LoadLibrary(){
        var ids=Array.ConvertAll(Catalog,g=>g.id);
        shelves=Array.ConvertAll(Resources.Load<TextAsset>("Bundles/Shelves").text.Trim().Split('\n'),
            line=>Array.ConvertAll(line.Trim().Split(','),name=>Array.IndexOf(ids,name)));
    }
    public void Shelf(int value){shelf=value;page=0;Home();}
    void Page(int step){page=(page+step+Pages)%Pages;Home();Play(4);}
    public void Home()
    {
        Unload();
        inLibrary=true;
        int count=Mathf.Min(3,shelves[shelf].Length-page*3);
        float avail=Bottom-Top;
        float margin=Mathf.Min(Margin,405);
        var buttons=new Button[count+5];
        if(!Wide||margin>350)Label("Playground",19-margin,Top+(Wide?43:1),183,54,32,Cream,null,TextAnchor.MiddleLeft);
        float y=Top+(Wide?50:7);
        buttons[count]=Button("‹",206+margin,y,42,43,()=>Page(-1));
        Label($"{page+1}/{Pages}",248+margin,y,42,43,15,Cream);
        buttons[count+1]=Button("›",290+margin,y,42,43,()=>Page(1),null,true);
        buttons[count+2]=Button("i",338+margin,y,42,43,Credits);
        float rowY=Top+(Wide?49:60);
        float tabX=Wide?(margin>350?39:19-margin):19;
        buttons[count+3]=Button("Games",tabX,rowY,146,46,()=>Shelf(0),null,shelf==0);
        buttons[count+4]=Button("Tech Demos",tabX+152,rowY,Wide?165:200,46,()=>Shelf(1),null,shelf==1);
        if(Wide&&Pad)Label("Stick    Choose          A    Play          L1 / R1    Page",Left,Bottom-60,Right-Left,38,19,Mint);
        Color[] accent={Hex("ffd28a"),Hex("ffadc8"),Mint};
        float gap=12,card=Mathf.Min(count==2?320:245,(avail-125-(count-1)*gap)/count);
        float cw=Wide?(352+margin*2-(count-1)*gap)/count:352+margin*2;
        if(Wide)card=avail-(Pad?220:178);
        for(int i=0;i<count;i++){
            int id=shelves[shelf][page*3+i];
            var game=Catalog[id];
            var bg=Panel(19-margin+(Wide?i*(cw+gap):0),Wide?Top+136:Top+120+i*(card+gap),cw,card,Hex("242739"),null,19);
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
            bool compact=cw<260;
            float copyWidth=cw-(compact?28:78);
            Label(game.title,14,thumb+6,copyWidth,27,22,Cream,bg.transform,TextAnchor.MiddleLeft);
            Label(game.caption,14,thumb+32,copyWidth,21,14,accent[i],bg.transform,TextAnchor.MiddleLeft,false);
            if(!compact){
                var circle=Panel(cw-54,thumb+11,40,40,accent[i],bg.transform,20);
                Label("›",0,-3,40,40,33,Ink,circle.transform);
            }
            var btn=bg.gameObject.AddComponent<Button>();
            buttons[i]=btn;btn.targetGraphic=bg;btn.onClick.AddListener(()=>Open(id));
        }
        if(Wide||Pad)Choose(Array.ConvertAll(buttons,Highlight));
    }
    void Credits()
    {
        inLibrary=false;Choose();Clear(ScreenUI);
        Label("About Playground",21,Top,340,44,26,Cream,null,TextAnchor.MiddleLeft);
        var clip=Panel(22,Top+52,346,Bottom-Top-115,Color.clear);
        clip.gameObject.AddComponent<RectMask2D>();
        var scroll=clip.gameObject.AddComponent<ScrollRect>();
        var copy=$"{Catalog.Length} experiences built with Unity. Village Life and Soft Machines require a connection and WebGPU.\n\n"+Resources.Load<TextAsset>("Bundles/Notices").text;
        // A long single Text mesh exceeds the canvas vertex limit.
        var content=Panel(0,0,346,0,Color.clear,clip.transform,0).rectTransform;
        float y=0;
        for(int start=0;start<copy.Length;){
            int end=Mathf.Min(start+8000,copy.Length);
            if(end<copy.Length){int split=copy.LastIndexOf('\n',end);if(split>start)end=split+1;}
            var text=Label(copy.Substring(start,end-start),0,y,346,0,14,Cream,content,TextAnchor.UpperLeft,false);
            text.resizeTextForBestFit=false;text.supportRichText=false;
            text.rectTransform.sizeDelta=new Vector2(346,text.preferredHeight);
            y+=text.preferredHeight;start=end;
        }
        content.sizeDelta=new Vector2(346,y);
        scroll.horizontal=false;scroll.content=content;
        scroll.viewport=clip.rectTransform;
        var back=Button("Back",20,Bottom-48,350,46,Home,null,true);
        if(Wide||Pad)Choose(Highlight(back));
    }
    public void Open(int id)
    {
        Unload();
        shelf=Array.FindIndex(shelves,list=>Array.IndexOf(list,id)>=0);page=Array.IndexOf(shelves[shelf],id)/3;Entered=Time.frameCount;
        var root=new GameObject("Experience");
        Game=id switch {
            0=>(Experience)root.AddComponent<Dig>(), 1=>root.AddComponent<Rally>(),
            2=>root.AddComponent<Flock>(), 3=>root.AddComponent<Topple>(),
            4 or 8=>root.AddComponent<MapGame>(), 5=>root.AddComponent<Chimes>(),
            6 or 7 or 15=>root.AddComponent<Adventure>(),
            9=>root.AddComponent<Tidewater>(),
            10=>root.AddComponent<Gloamhollow>(),11=>root.AddComponent<LongNoon>(),
            12 or 13=>root.AddComponent<Thornmeadow>(),14=>root.AddComponent<Erosion>(),
            18=>root.AddComponent<Undermine>(),
            19=>root.AddComponent<Burrow>(),16=>root.AddComponent<FieldGame>(),17=>root.AddComponent<Condemned>(),
            27=>root.AddComponent<Colossus>(),
            28=>root.AddComponent<Paper>(),
            26=>root.AddComponent<Verdigris>(),
            25=>root.AddComponent<Jazz>(),
            >=20 and <=24=>root.AddComponent<CityGame>(),
            29=>root.AddComponent<Ember>(),
            30=>root.AddComponent<Pour>(),
            31=>root.AddComponent<Festival>(),
            32=>root.AddComponent<Mycelia>(),
            36 or 39=>root.AddComponent<Landscapes>(),
            43=>root.AddComponent<ArtStage>(),
            33 or 35=>root.AddComponent<ComputeStage>(),
            34=>root.AddComponent<TextureLab>(),
            37 or 38=>root.AddComponent<ToyStage>(),
            40=>root.AddComponent<JournalStage>(),
            41 or 42=>root.AddComponent<Museum>(),
            _=>throw new ArgumentOutOfRangeException(nameof(id))
        };
        if(Game is Studio demo)demo.Id=id;
        if(Game is CityGame city)city.Id=id;
        if(Game is Adventure adventure)adventure.Title=Catalog[id].title;
        if(Game is MapGame board)board.Fire=id==8;
        if(Game is TrailGame trail)trail.Id=id;
        exit.gameObject.SetActive(true);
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
