using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using UnityEngine;
using UnityEngine.UI;

[DefaultExecutionOrder(100)]
public class Undermine:TunnelGame
{
    [Serializable] class Shop{public Offer[] items;}
    [Serializable] class Offer{public string name;public int price;public bool available;}
    [Serializable] class Progress{public int sel;}
    const int Volume=160*48*80*4;
    const string Slot="undermine.v1";
    static readonly string[] Tools={"Pick","Drill","Prop","Pump"};
    readonly List<Mesh> models=new();
    readonly List<Transform> objects=new();
    readonly float[] s=new float[2048];
    GameScript script;
    Material paint;
    Transform street,hand;
    Texture3D ground;
    Texture2D map;
    Text status,prompt,stats,heading;
    Text[] buttons;
    int level;
    bool plan=true,showMap;
    float nextPrompt;
    public override void Begin(Playground host)
    {
        app=host;
        var data=PlayerPrefs.GetString(Slot,"");
#if UNITY_IOS && DEVELOPMENT_BUILD
        if(DeviceReview.Enabled)data="";
#endif
        script=new GameScript("Undermine",Dig.Setup(420,data));
        paint=new Material(Resources.Load<Shader>("Meadow"));
        land=new Material(Resources.Load<Shader>("Tunnels"));
        ground=new Texture3D(160,48,80,TextureFormat.RGBA32,false){wrapMode=TextureWrapMode.Clamp};
        map=new Texture2D(160,48,TextureFormat.RGBA32,false){filterMode=FilterMode.Point};
        land.SetTexture("_Ground",ground);
        cam.backgroundColor=Playground.Hex("201a28");cam.fieldOfView=75;
        foreach(string name in new[]{"gold","notes","Heist_brace","Heist_engine","Heist_cart","Heist_pick","Heist_drill","Heist_prop","Heist_pump"})
            models.Add(Load(name));
        hand=Show(models[5],paint);
        LoadJob(data.Length==0?0:JsonUtility.FromJson<Progress>(data).sel);
    }
    void Save()
    {
#if UNITY_IOS && DEVELOPMENT_BUILD
        if(DeviceReview.Enabled)return;
#endif
        PlayerPrefs.SetString(Slot,script.ReadState("saveData"));PlayerPrefs.Save();
    }
    void LoadJob(int id)
    {
        level=id;plan=true;showMap=false;
        if(street){
            Destroy(street.GetComponent<MeshFilter>().sharedMesh);
            street.gameObject.SetActive(false);Destroy(street.gameObject);
        }
        street=Show(Load("Street"+id),paint);
        var field=Resources.Load<TextAsset>("Bundles/Ground"+id);
        script.Paint(0,160,48*80,field.bytes);Resources.UnloadAsset(field);
        script.Command(level);
        Tick(0,Vector2.zero,Vector2.zero,0);
        Resize();
    }
    public void StartJob(){
        if(s[21]!=0)LoadJob(level);
        plan=false;showMap=false;Resize();
    }
    void Map(){script.Command(-2);showMap=!showMap;Resize();}
    void Buy(int index){
        script.Command(100+index);Save();LoadJob(level);
    }
    void Planning()
    {
        float y=app.Height*.5f-240;
        var bg=app.Panel(13,y,364,480,Playground.Ink).transform;
        var options=new List<Button>();
        var info=s[21]==0?script.ReadState("brief"):script.ReadState("message");
        app.Label(info,15,6,334,105,17,Playground.Cream,bg);
        int unlocked=(int)s[27];
        options.Add(app.Button(s[21]==0?"Start job":"Retry",14,120,161,50,StartJob,bg,true));
        if(unlocked>1)options.Add(app.Button("Next job  ›",185,120,164,50,()=>LoadJob((level+1)%unlocked),bg));
        app.Label($"Job {level+1} / 5    ·    Quota ${s[9]}    ·    Wallet ${s[26]}",8,178,348,36,17,Playground.Mint,bg);
        var offers=JsonUtility.FromJson<Shop>(script.ReadState("shop")).items;
        for(int j=0;j<offers.Length;j++){
            int index=j;var item=offers[j];
            var b=app.Button(item.name+"\n$"+item.price,14+j%2*171,222+j/2*68,164,61,()=>Buy(index),bg);
            b.interactable=item.available;options.Add(b);
        }
        app.Label("Left stick to move   ·   Drag to look   ·   Hold Use",9,429,346,34,14,Playground.Cream,bg);
        app.Choose(Array.ConvertAll(options.ToArray(),Playground.Highlight));
    }
    public override void Resize()
    {
        Playground.Clear(app.ScreenUI);app.Choose();
        hand.gameObject.SetActive(!plan&&!showMap);
        if(plan){Planning();return;}
        app.Button(showMap?"Close":"Map",app.Right-70,app.Top,70,44,Map);
        if(showMap){
            int count=160*48*4;
            map.LoadRawTextureData(script.Room(count),count);map.Apply(false);
            float w=Mathf.Min(app.WidthSafe-32,1000);
            var img=app.Node<RawImage>("Cutaway",195-w/2,app.Height/2-.15f*w,w,w*.3f);
            img.texture=map;
            app.Label("Pink   You      Green   Cellar      Gold   Vault      Red   Watch",15,app.Height/2+.16f*w,360,45,17,Playground.Cream);
            return;
        }
        float width=Mathf.Min(app.WidthSafe-168,490);
        status=app.Label("",3,0,width-6,44,18,Playground.Cream,app.Panel(195-width/2,app.Top,width,44,Playground.Ink).transform);
        stats=app.Label("",10,app.Top+46,370,29,17,Playground.Cream);
        heading=app.Label("",4,0,268,38,17,Playground.Mint,app.Panel(57,app.Top+80,276,38,Playground.Ink).transform);
        prompt=app.Label("",25,app.Top+123,340,67,17,Playground.Cream);
        app.Label("+",173,app.Height*.5f-22,44,44,24,Color.white);
        Controls("Use");
        buttons=new Text[4];
        float row=app.Bottom-(app.WidthSafe<680?236:55);
        for(int j=0;j<4;j++){
            int id=j;
            buttons[j]=app.Button(Tools[j],13+92*j,row,87,48,()=>script.Command(-3-id)).GetComponentInChildren<Text>();
        }
        app.Button("Act",147,app.Bottom-(app.WidthSafe<680?105:124),96,55,()=>script.Command(-1),null,true);
        nextPrompt=0;
    }
    void Update()
    {
        if(plan||Time.frameCount<=app.Entered)return;
        if(Input.GetKeyDown(KeyCode.JoystickButton7)){Map();return;}
        if(showMap)return;
        if(Input.GetKeyDown(KeyCode.JoystickButton3))script.Command(-1);
        if(Input.GetKeyDown(KeyCode.JoystickButton5))script.Command(-3-((int)s[12]+1)%4);
        ReadControls(0);
    }
    public override void Tick(float dt,Vector2 move,Vector2 look,int flags)
    {
        var ptr=script.Step(8192+Volume,dt,move.x,move.y,look.x,look.y,flags);
        Marshal.Copy(ptr,s,0,s.Length);
        if(s[1]>0){
            // Copy before making another JS call. No texture transfer on ordinary movement.
            Marshal.Copy(ptr+8192,volume,0,Volume);
            ground.SetPixelData(volume,0);ground.Apply(false);
        }
        var eye=cam.transform;
        eye.SetPositionAndRotation(new Vector3(-s[2],s[3]+1.3f,s[4]),Quaternion.Euler(-s[6]*Mathf.Rad2Deg,180-s[5]*Mathf.Rad2Deg,0));
        land.SetVector("_Light",new Vector4(s[18],s[29]>0?2.4f:1.6f,0,0));
        int n=0;
        for(int j=0;j<(int)s[32];j++){
            int k=64+j*6,type=(int)s[k];
            if(type>=5)continue;
            if(objects.Count==n)objects.Add(Show(models[type],paint));
            var tr=objects[n++];tr.gameObject.SetActive(true);
            tr.GetComponent<MeshFilter>().sharedMesh=models[type];
            tr.SetPositionAndRotation(new Vector3(s[k+1],s[k+2],s[k+3]),Quaternion.Euler(0,-s[k+4]*Mathf.Rad2Deg,0));
            tr.localScale=new Vector3(1,s[k+5],1);
        }
        for(;n<objects.Count;n++)objects[n].gameObject.SetActive(false);
        if(plan)return;
        if(s[21]!=0){plan=true;Save();Resize();return;}
        int tool=(int)s[12];
        hand.GetComponent<MeshFilter>().sharedMesh=models[5+tool];
        float swing=Mathf.Sin(Mathf.PI*s[19]/.42f);
        hand.SetPositionAndRotation(eye.TransformPoint(.25f,-.32f+swing*.08f,.54f),eye.rotation*Quaternion.Euler(20+swing*42,180,10));
        app.Play((int)s[0]);
        status.text=$"{(int)s[7]/60:00}:{(int)s[7]%60:00}   ${s[8]} / ${s[9]}   Bags {s[10]}/{s[11]}";
        stats.text=$"Watch {s[17]:P0}    Strain {s[31]:P0}    Air {s[16]:P0}";
        stats.color=s[17]>.35f||s[31]>.65f||s[16]<.6f?Color.yellow:Playground.Cream;
        string target=s[22]==0?"Vault":s[22]==1?"Cellar":"Stairs";
        string turn=Mathf.Abs(s[23])<.12?"Ahead":Mathf.Sin(s[23])>0?"‹ Left":"Right ›";
        heading.text=$"{turn}   {target} {s[24]:F0} m    {s[25]:+0.0;-0.0;0} m";
        if(Time.time>=nextPrompt){nextPrompt=Time.time+.18f;prompt.text=script.ReadState("message");}
        for(int j=0;j<4;j++)buttons[j].color=j==tool?Playground.Mint:Playground.Cream;
        buttons[2].text="Prop "+s[13];buttons[3].text="Pump "+s[14];
    }
    readonly byte[] volume=new byte[Volume];
    public override void Close(){
        script?.Dispose();Destroy(ground);Destroy(map);Destroy(paint);Destroy(land);
        if(street)Destroy(street.GetComponent<MeshFilter>().sharedMesh);
        foreach(var m in models)Destroy(m);
    }
}
