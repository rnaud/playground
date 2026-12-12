using System;
using System.Runtime.InteropServices;
using UnityEngine;
using UnityEngine.UI;

public sealed class ArtStage:Studio
{
    [Serializable] class Style {public string title,subtitle,bg,goal;public int count;}
    [Serializable] class Gallery {public Style[] styles;}
    Gallery gallery;
    int id;
    GameScript script;
    Mesh mesh;Transform root;Material mat;
    Texture2D poses;
    float[] stream;
    byte[] bytes;
    Text label;
    bool info;
    public override void Begin(Playground host){
        app=host;gallery=JsonUtility.FromJson<Gallery>(Data("ArtList").text);
        mat=Paint("ffffff",false);mat.EnableKeyword("PAINT");Next(0);
    }
    void Next(int n){
        script?.Dispose();if(root){Destroy(root.gameObject);Destroy(mesh);Destroy(poses);}
        id=(id+n+gallery.styles.Length)%gallery.styles.Length;
        var s=gallery.styles[id];
        script=new GameScript("Art"+id+"Script");mesh=Model("Art"+id,true);
        root=Show(mesh,mat,Vector3.zero);
        poses=Own(new Texture2D(4,s.count,TextureFormat.RGBAFloat,false,true){filterMode=FilterMode.Point});
        stream=new float[(s.count+2)*16];bytes=new byte[s.count*64];
        mat.SetTexture("_Poses",poses);mat.SetFloat("_Style",id);
        cam.backgroundColor=Hex(s.bg.TrimStart('#'));Resize();
    }
    public override void Resize(){
        base.Resize();script.Viewport(Screen.width,Screen.height);
        var s=gallery.styles[id];
        label=Caption(s.title+"   ·   "+s.subtitle,app.Top,630);
        Bar(new[]{"‹","Guide",new[]{"Release","Align","Chime","Bounce","Catch","Flap","Vision","Honk"}[id],"›"},i=>{
            if(i==0||i==3)Next(i==0?-1:1);
            if(i==2)script.Command(0);
            if(i==1){info=true;Article(s.title,s.subtitle+"\n\n"+s.goal+"\n\nDrag left to move. Drag right to look around. Tap to interact.",()=>{info=false;Resize();});}
        });
    }
    void Update(){
        if(info||script==null)return;
        InputFrame(false);var d=start.x>.42f?delta:Vector2.zero;
        int cursor=Mathf.RoundToInt(point.x*2000)*10000+Mathf.RoundToInt((1-point.y)*2000);
        Marshal.Copy(script.Step(stream.Length*4,Mathf.Min(Time.deltaTime,.05f),Move.x,Move.y,d.x*900,d.y*620,cursor),stream,0,stream.Length);
        if(phase==3&&(start-point).sqrMagnitude<.0004f)script.Command(1);
        if(Playground.Accept)script.Command(0);
        if(stream[17]>0)app.Play((int)stream[17]);
        cam.transform.SetPositionAndRotation(V(stream[12],stream[13],-stream[14]),Quaternion.LookRotation(V(-stream[8],-stream[9],stream[10]),V(stream[4],stream[5],-stream[6])));
        if(stream[16]>0)cam.fieldOfView=stream[16];
        Buffer.BlockCopy(stream,128,bytes,0,bytes.Length);poses.LoadRawTextureData(bytes);poses.Apply(false);
        if(Time.frameCount%12==0){
            string state=script.ReadState("status");
            if(!string.IsNullOrEmpty(state)&&state.Length<90&&!state.Contains("WASD"))label.text=state;
        }
    }
    public override void Close(){script?.Dispose();base.Close();}
}
