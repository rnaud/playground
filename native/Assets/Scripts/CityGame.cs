using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using UnityEngine;
using UnityEngine.UI;

[DefaultExecutionOrder(100)]
public sealed class CityGame:MeshGame
{
    public int Id;
    bool Escape=>Id==20;
    bool Road=>Id==21;
    bool Metro=>Id==22;
    bool Explore=>Id==23||Id==24;
    bool paris;
    int mission=1;
    string Key=>Road?"open-road-1":Escape?"getaway1":"automates_carry";
    string Name=>Escape?"Getaway":Road?"Road":Metro?"Metro"+mission:paris?"Boulevard":"Country";
    [Serializable] class Garage{public string name,detail,paint;public bool owned;public int cash,price,repair;}
    readonly List<MeshFilter> instances=new();
    readonly float[] data=new float[32+4096*10];
    readonly byte[] pixels=new byte[256*256*4];
    VoxelLibrary library;
    GameScript game;
    Mesh ground;
    Material material,street;
    Texture2D image;
    Transform map;
    Text title,detail,action;
    RectTransform needle,thumb;
    Vector2 origin,primary,secondary;
    int moveId=-1,lookId=-1;
    bool garage;
    float refresh;
    int ending;
    public override void Begin(Playground host){
        app=host;
        material=new Material(Resources.Load<Shader>("City"));
        street=new Material(material);street.EnableKeyword("STREET");
        library=new VoxelLibrary(Escape?"CityModels":Road?"RoadModels":Metro?"MachineModels":"ExploreModels",Id==24);
        LoadScene();
    }
    void LoadScene(){
        game?.Dispose();
        string saved=Explore?"":PlayerPrefs.GetString(Key,"");
#if UNITY_IOS && DEVELOPMENT_BUILD
        if(DeviceReview.Enabled)saved="";
#endif
        game=new GameScript(Name,Dig.Setup(420,saved));
        if(map){map.gameObject.SetActive(false);Destroy(map.gameObject);Destroy(ground);Destroy(image);}
        cam.backgroundColor=Playground.Hex(Metro?"25233b":"b4dbee");cam.farClipPlane=2200;
        if(Metro){
            var atlas=Resources.Load<TextAsset>("Bundles/"+Name+"Art");
            var rgba=atlas.GetData<byte>();
            image=new Texture2D(4096,rgba.Length/(4096*4),TextureFormat.RGBA32,false);
            image.LoadRawTextureData(rgba);image.Apply(false,true);
            Resources.UnloadAsset(atlas);
        }else{
            image=new Texture2D(256,256,TextureFormat.RGBA32,false);
            if(!Road)image.LoadImage(Resources.Load<TextAsset>("Bundles/"+(Escape?"Downtown":Name+"Map")).bytes,true);
        }
        image.filterMode=FilterMode.Point;image.wrapMode=TextureWrapMode.Clamp;
        street.SetTexture("_MainTex",image);
        ground=new Mesh{indexFormat=UnityEngine.Rendering.IndexFormat.UInt32};
        if(Metro){
            var b=Resources.Load<TextAsset>("Bundles/"+Name+"City").GetData<float>();
            var v=new Vector3[b.Length/8];var uv=new Vector2[v.Length];var col=new Color[v.Length];
            for(int i=0,j=0;i<v.Length;i++,j+=8){
                v[i]=new Vector3(b[j],b[j+1],b[j+2]);uv[i]=new Vector2(b[j+3],b[j+4]);col[i]=new Color(b[j+5],b[j+6],b[j+7]);
            }
            ground.vertices=v;ground.uv=uv;ground.colors=col;ground.triangles=VoxelLibrary.Indices(v.Length);
        }else{
            float w=Road?1024:Escape?1800:1100;
            ground.vertices=new[]{Vector3.zero,Vector3.right*w,new Vector3(w,0,-w),Vector3.back*w};
            ground.uv=Road?new[]{Vector2.zero,Vector2.right,Vector2.one,Vector2.up}:new[]{Vector2.up,Vector2.one,Vector2.right,Vector2.zero};
            ground.colors=new[]{Color.white,Color.white,Color.white,Color.white};ground.triangles=VoxelLibrary.Indices(4);
        }
        map=Show(ground,street);ending=0;
        Resize();Tick(0,Vector2.zero,Vector2.zero,0);
    }
    void Action(int id){
        if(Explore&&id==1){paris=!paris;LoadScene();return;}
        if(Road&&id==9){garage=!garage;Resize();return;}
        app.Play(4);game.Command(id);refresh=0;
        if(garage)Resize();
    }
    void Shop(){
        var g=JsonUtility.FromJson<Garage>(game.ReadState("garageInfo"));
        var pane=app.Panel(14,app.Height/2-215,362,430,Playground.Ink).transform;
        app.Label("Garage    ·    $"+g.cash,8,6,346,42,23,Playground.Mint,pane);
        app.Label(g.name+"\n"+g.detail,64,52,234,78,18,Playground.Cream,pane);
        var prev=app.Button("‹",8,58,53,58,()=>Action(4),pane);
        var next=app.Button("›",301,58,53,58,()=>Action(3),pane);
        var buy=app.Button(g.owned?"Drive":"Buy   $"+g.price,16,145,330,56,()=>Action(5),pane,true);
        buy.interactable=g.owned||g.cash>=g.price;
        var fix=app.Button("Repair   $"+g.repair,16,213,330,56,()=>Action(6),pane);
        var paint=app.Button("Paint   "+g.paint+"   $120",16,281,330,56,()=>Action(7),pane);
        var go=app.Button("Return to road",16,349,330,56,()=>Action(9),pane);
        app.Choose(Array.ConvertAll(new[]{next,prev,buy,fix,paint,go},Playground.Highlight));
    }
    public override void Resize(){
        Playground.Clear(app.ScreenUI);app.Choose();lookId=moveId=-1;
        int h=Mathf.RoundToInt(Mathf.Clamp(500/cam.aspect,295,660));
        game.Viewport(Mathf.RoundToInt(h*cam.aspect),h);
        if(garage){Shop();return;}
        if(ending!=0){
            var pane=app.Panel(24,app.Height/2-90,342,180,Playground.Ink).transform;
            app.Label(ending<0?"Mission failed":"Mission complete",5,13,332,56,24,Playground.Cream,pane);
            var btn=app.Button(ending<0?"Retry":mission==1?"The rooftops":"Play again",23,90,296,60,()=>{
                if(ending>0)mission=3-mission;LoadScene();
            },pane,true);
            app.Choose(Playground.Highlight(btn));return;
        }
        float w=Mathf.Min(app.WidthSafe-160,520);
        title=app.Label("",5,0,w-10,44,17,Playground.Cream,app.Panel(195-w/2,app.Top,w,44,Playground.Ink).transform);
        detail=app.Label("",6,0,344,52,16,Playground.Cream,app.Panel(17,app.Top+50,356,52,new Color(.05f,.06f,.11f,.72f)).transform);
        app.Button(Road?"Shop":Metro?"Reload":Explore?(paris?"Fields":"Paris"):"View",app.Right-76,app.Top,76,44,()=>Action(Road?9:Metro?3:1));
        origin=new Vector2(app.Left+68,app.Bottom-86);
        primary=new Vector2(app.Right-53,app.Bottom-78);secondary=primary+new Vector2(-14,-110);
        var glass=new Color(.03f,.04f,.09f,.68f);
        app.Panel(origin.x-64,origin.y-64,128,128,glass,null,64);
        thumb=app.Panel(origin.x-25,origin.y-25,50,50,Playground.Mint,null,25).rectTransform;
        void Hold(Vector2 p,string label){
            app.Label(label,0,0,90,90,19,Playground.Cream,app.Panel(p.x-45,p.y-45,90,90,glass,null,45).transform);
        }
        Hold(primary,Road?"Drift":Explore?"Drive":"Fire");
        if(!Explore)Hold(secondary,Road?"Boost":Metro?"Alt":"Run");
        float row=app.Bottom-(app.WidthSafe<665?226:59);
        action=app.Button(Road?"Race":Metro?"Kick":"Enter",46,row,92,52,()=>Action(0),null,true).GetComponentInChildren<Text>();
        app.Button(Road?"Tow":Explore?"Orbit":"Cycle",145,row,94,52,()=>Action(Metro?1:2));
        app.Button(Road?"Camera":Metro?"Throw":Explore?"Layers":"Rotate",246,row,98,52,()=>Action(Metro?2:Explore?4:Road?1:3));
        if(Metro)app.Label("+",175,app.Height/2-20,40,40,25,Color.white);
        needle=app.Panel(195,app.Height/2,0,0,Color.clear).rectTransform;
        app.Label("›",77,-21,42,42,36,Playground.Ink,app.Panel(0,0,0,0,Color.clear,needle).transform);
        app.Label("›",75,-23,42,42,36,Playground.Mint,needle);
        refresh=0;
    }
    void Update(){
        if(Time.frameCount<=app.Entered||garage||ending!=0)return;
        if(Input.GetKeyDown(KeyCode.JoystickButton3))Action(0);
        if(Input.GetKeyDown(KeyCode.JoystickButton4))Action(2);
        if(Input.GetKeyDown(KeyCode.JoystickButton7)){Action(Road?9:Metro?3:1);return;}
        if(Input.GetKeyDown(KeyCode.JoystickButton6))Action(1);
        var move=Playground.Stick;
        var look=new Vector2(Input.GetAxisRaw("LookX"),Input.GetAxisRaw("LookY"))*Time.deltaTime*2.8f;
        bool moving=false,looking=false,one=Input.GetButton("Submit"),two=Input.GetKey(KeyCode.JoystickButton2);
        for(int i=0;i<Input.touchCount;i++){
            var t=Input.GetTouch(i);
            if(t.phase is UnityEngine.TouchPhase.Canceled or UnityEngine.TouchPhase.Ended)continue;
            var p=app.UIPosition(new Vector2(t.position.x/Screen.width,1-t.position.y/Screen.height));
            if(t.phase==UnityEngine.TouchPhase.Began){
                if(Vector2.Distance(p,origin)<91)moveId=t.fingerId;
                else if(p.y>app.Top+64&&p.y<app.Bottom-125&&(Explore||Vector2.Distance(p,secondary)>55))lookId=t.fingerId;
            }
            if(moveId==t.fingerId){move=Vector2.Scale(p-origin,new Vector2(1,-1))/52;moving=true;}
            else if(lookId==t.fingerId){look=Vector2.Scale(t.deltaPosition,new Vector2(1,-1))*3.1f/Screen.height;looking=true;}
            else if(Vector2.Distance(p,primary)<56)one=true;
            else if(Vector2.Distance(p,secondary)<56)two=true;
        }
        if(!moving)moveId=-1;if(!looking)lookId=-1;
        move=Vector2.ClampMagnitude(move,1);
        thumb.anchoredPosition=new Vector2(origin.x-25,25-origin.y)+move*44;
        Tick(Time.deltaTime,move,look,(one?(Explore?8:1):0)|(two?(Escape?8:2):0)|(Input.GetKey(KeyCode.JoystickButton5)?8:0));
    }
    public void Tick(float dt,Vector2 move,Vector2 look,int flags){
        var ptr=game.Step(data.Length*4,dt,move.x,move.y,look.x,look.y,flags);
        Marshal.Copy(ptr,data,0,32);
        int count=(int)data[0];
        if(count<0||count>4096)throw new InvalidOperationException("Invalid model count");
        Marshal.Copy(ptr+128,data,32,count*10);
        if(Road&&data[16]>0){
            image.LoadRawTextureData(game.Room(pixels.Length),pixels.Length);image.Apply(false);
            map.position=new Vector3(data[17],0,-data[18]);
        }
        #if UNITY_IOS && DEVELOPMENT_BUILD
        if(DeviceReview.Enabled)data[15]=0;
#endif
        if(data[15]>0&&!Explore){PlayerPrefs.SetString(Key,game.ReadState("saveData"));PlayerPrefs.Save();}
        cam.orthographic=data[1]==0;
        float yaw=data[4]*Mathf.Rad2Deg;
        if(cam.orthographic){
            cam.orthographicSize=data[6]*.5f;
            cam.transform.rotation=Quaternion.Euler(data[5]*Mathf.Rad2Deg,yaw,0);
            cam.transform.position=new Vector3(data[2],0,-data[3])-cam.transform.forward*920;
        }else{
            cam.fieldOfView=Metro?67:72;
            cam.transform.SetPositionAndRotation(new Vector3(data[2],data[6],-data[3]),Quaternion.Euler(-data[5]*Mathf.Rad2Deg,90+yaw,0));
        }
        street.SetVector("_Mode",new Vector4(1,1,Metro?1:0,data[18]));
        material.SetVector("_Mode",new Vector4(0,data[9],Metro?1:0,data[18]));
        for(int i=0;i<count;i++){
            int k=32+i*10;
            var mesh=library.Get((int)data[k]);
            if(i==instances.Count)instances.Add(Show(mesh,material).GetComponent<MeshFilter>());
            var obj=instances[i];
            if(!obj.gameObject.activeSelf)obj.gameObject.SetActive(true);
            if(obj.sharedMesh!=mesh)obj.sharedMesh=mesh;
            obj.transform.SetPositionAndRotation(new Vector3(data[k+1],data[k+4],-data[k+2]),Quaternion.Euler(data[k+6]*Mathf.Rad2Deg,data[k+3]*Mathf.Rad2Deg,0));
            obj.transform.localScale=Vector3.one*data[k+5];
        }
        for(int i=count;i<instances.Count&&instances[i].gameObject.activeSelf;i++)instances[i].gameObject.SetActive(false);
        if(Metro&&data[10]!=0){ending=(int)data[10];Resize();return;}
        needle.gameObject.SetActive(data[8]>10);
        needle.localRotation=Quaternion.Euler(0,0,-data[7]*Mathf.Rad2Deg);
        if(Time.unscaledTime>=refresh){
            refresh=Time.unscaledTime+.12f;
            string message=game.ReadState("message");
            int split=message.IndexOf('\n');
            title.text=message.Substring(0,split);detail.text=message.Substring(split+1);
            detail.transform.parent.gameObject.SetActive(detail.text.Length>0);
            if(Escape||Explore)action.text=data[10]>0?"Get out":"Get in";
        }
    }
    public override void Close(){
        game?.Dispose();library?.Dispose();Destroy(material);Destroy(street);Destroy(ground);Destroy(image);
    }
}
