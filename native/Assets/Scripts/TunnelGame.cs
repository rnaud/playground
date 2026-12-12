using UnityEngine;

public abstract class TunnelGame:MeshGame
{
    protected Material land;
    int moveId=-1,lookId=-1;
    RectTransform stick;
    Vector2 origin,use,jump;
    protected void Controls(string action)
    {
        moveId=lookId=-1;
        origin=new Vector2(app.Left+70,app.Bottom-85);
        use=new Vector2(app.Right-51,app.Bottom-80);jump=use+new Vector2(-12,-112);
        var dark=new Color(.06f,.09f,.13f,.76f);
        app.Panel(origin.x-64,origin.y-64,128,128,dark,null,64);
        stick=app.Panel(origin.x-25,origin.y-25,50,50,Playground.Mint,null,25).rectTransform;
        foreach(var p in new[]{use,jump}){
            var pad=app.Panel(p.x-45,p.y-45,90,90,dark,null,45);
            app.Label(p==use?action:"Jump",0,0,90,90,22,Playground.Cream,pad.transform);
        }
    }
    protected void ReadControls(int extra)
    {
        Vector2 move=Playground.Stick,look=new Vector2(Input.GetAxisRaw("LookX"),Input.GetAxisRaw("LookY"))*Time.deltaTime*2.6f;
        int flags=(Input.GetKey(KeyCode.JoystickButton2)?1:0)|(Input.GetButton("Submit")?2:0);
        bool moving=false,looking=false;
        for(int j=0;j<Input.touchCount;j++){
            var t=Input.GetTouch(j);
            if(t.phase is UnityEngine.TouchPhase.Canceled or UnityEngine.TouchPhase.Ended)continue;
            var p=app.UIPosition(new Vector2(t.position.x/Screen.width,1-t.position.y/Screen.height));
            if(t.phase==UnityEngine.TouchPhase.Began){
                if(Vector2.Distance(origin,p)<98)moveId=t.fingerId;
                else if(p.y>app.Top+63&&p.y<app.Bottom-140&&!(app.WidthSafe<680&&p.y>app.Bottom-245)&&Vector2.Distance(p,jump)>58)lookId=t.fingerId;
            }
            if(t.fingerId==moveId){move=Vector2.Scale(p-origin,new Vector2(1,-1))/48;moving=true;}
            else if(t.fingerId==lookId){look=Vector2.Scale(t.deltaPosition,new Vector2(1,-1))*3.5f/Screen.height;looking=true;}
            else if(Vector2.Distance(p,use)<56)flags|=1;
            else if(Vector2.Distance(p,jump)<56)flags|=2;
        }
        if(!moving)moveId=-1;if(!looking)lookId=-1;
        move=Vector2.ClampMagnitude(move,1);
        stick.anchoredPosition=new Vector2(origin.x-25,25-origin.y)+move*44;
        Tick(Time.deltaTime,move,look,flags|extra);
    }
    public abstract void Tick(float dt,Vector2 move,Vector2 look,int flags);
    protected void LateUpdate()
    {
        var rp=new RenderParams(land){camera=cam,worldBounds=new Bounds(Vector3.zero,Vector3.one*500)};
        Graphics.RenderPrimitives(rp,MeshTopology.Triangles,3);
    }
}
