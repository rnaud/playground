using UnityEngine;
using UnityEngine.UI;

public class Thornmeadow:TrailGame
{
    readonly Mesh[] meshes=new Mesh[16];
    readonly MeshFilter[] actors=new MeshFilter[64];
    readonly Transform[] shadows=new Transform[64];
    readonly string[] goals={"Find Hermit Orrin","Wake stone 1","Wake stone 2","Wake stone 3","Open the chest",
        "Unlock the gate","Dodge the charge","Raid the camp","Hornet Matriarch"};
    bool Night=>Id==13;
    RectTransform compass;
    Image fade;
    Text choice;
    protected override void Setup()
    {
        script=new GameScript("Thorns",Night?"globalThis.survival=true;":"");
        state=new float[400];
        var paint=Own(new Material(Resources.Load<Shader>("Meadow")));
        Show(Own(Load("Glade")),paint);
        for(int i=0;i<meshes.Length;i++)meshes[i]=Own(Load("Briar"+i));
        for(int i=0;i<actors.Length;i++){
            actors[i]=Show(meshes[0],paint).GetComponent<MeshFilter>();
            shadows[i]=Show(meshes[15],paint);
        }
        cam.orthographic=true;
    }
    protected override void Layout()
    {
        cam.orthographicSize=Mathf.Max(7,5/cam.aspect);
        fade=app.Panel(-app.Edge,0,app.Span,app.Height,Color.clear,null,0);
        compass=app.Panel(195,app.Height/2,0,0,Color.clear).rectTransform;
        app.Panel(62,-13,26,26,Glass,compass,13);
        app.Label(">",62,-13,26,26,21,Gold,compass);
        app.Panel(45,app.Top+50,300,40,Glass).gameObject.SetActive(Night);
        choice=app.Label("",48,app.Top+50,294,40,16,Gold);
    }
    protected override void Draw()
    {
        var s=state;
        var target=new Vector3(s[10],0,s[11]);
        cam.transform.position=target+new Vector3(0,18,-13);
        cam.transform.LookAt(target);
        for(int i=0;i<actors.Length;i++){
            var m=actors[i];
            bool active=i<s[9];
            m.gameObject.SetActive(active);
            if(!active){shadows[i].gameObject.SetActive(false);continue;}
            int k=16+6*i,kind=(int)s[k];
            if(m.sharedMesh!=meshes[kind])m.sharedMesh=meshes[kind];
            var foot=new Vector3(s[k+1],.035f,s[k+2]);
            m.transform.SetPositionAndRotation(foot+Vector3.up*s[k+5],Quaternion.Euler(0,s[k+3]*Mathf.Rad2Deg,0));
            m.transform.localScale=Vector3.one*(kind==0?1.22f:kind==11?.65f:1f)*s[k+4];
            shadows[i].gameObject.SetActive(kind<13);
            shadows[i].position=foot;
        }
        bool end=s[7]!=0;
        compass.gameObject.SetActive(!Night&&!end);
        compass.localRotation=Quaternion.Euler(0,0,Mathf.Atan2(s[13],s[12])*Mathf.Rad2Deg);
        string goal="";
        if(Night){
            fade.color=new Color(.09f,.04f,.35f,end?0:.43f*Mathf.Clamp01(s[3]/65));
            goal=$"Dawn in {Mathf.CeilToInt(120-s[3])}s   •   Lv {s[4]}";
            choice.text=s[6]>0?"Level up!   A   Power     X   Heal":$"Gems  {s[5]}/{4+2*s[4]}     •     Defeated  {s[8]}";
            primary.transform.parent.gameObject.SetActive(s[6]>0);
            secondary.transform.parent.gameObject.SetActive(s[6]>0);
        }else if(!end){
            goal=s[15]>0?"Strike now!":goals[(int)s[2]];
            if(s[14]>0)goal+="  "+s[14];
        }
        status.text=end?(s[7]<0?"Fallen   •   Retry":Night?"Dawn!   •   "+s[8]+" defeated":"Thornmeadow is safe"):$"HP  {s[1]}   •   {goal}";
    }
}
