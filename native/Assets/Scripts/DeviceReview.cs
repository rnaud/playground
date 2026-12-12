#if UNITY_IOS && DEVELOPMENT_BUILD
using System;
using System.Collections;
using System.IO;
using UnityEngine;

// SIMCTL_CHILD_PLAYGROUND_REVIEW=1 xcrun simctl launch ... on a development build.
// Run all scenes through the actual IL2CPP + Metal player. Never write to player saves.
public static class DeviceReview
{
    public static bool Enabled => Environment.GetEnvironmentVariable("PLAYGROUND_REVIEW")=="1";
    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Start()
    {
        if(!Enabled)return;
        var app=UnityEngine.Object.FindFirstObjectByType<Playground>();
        app.StartCoroutine(Capture(app));
    }
    static IEnumerator Shot(string name)
    {
        yield return new WaitForEndOfFrame();
        var screen=UnityEngine.Object.FindFirstObjectByType<Playground>().ScreenUI;
        if(!screen.gameObject.activeInHierarchy||screen.childCount==0)
            throw new Exception("Missing interface in "+name);
        var image=ScreenCapture.CaptureScreenshotAsTexture();
        File.WriteAllBytes(Path.Combine(Application.temporaryCachePath,name+".png"),image.EncodeToPNG());
        UnityEngine.Object.Destroy(image);
        Debug.Log("Playground review: "+name);
    }
    static IEnumerator Capture(Playground app)
    {
        yield return new WaitForSeconds(.6f);
        yield return Shot("Library");
        Screen.orientation=ScreenOrientation.LandscapeLeft;
        yield return new WaitForSeconds(1);
        yield return Shot("Landscape");
        app.Open(0);
        yield return new WaitForSeconds(.35f);
        yield return Shot("Mine");
        var dig=(Dig)app.Game;
        var costs=new double[150];
        dig.enabled=false;
        dig.Tick(.05f,1);
        for(int i=0;i<170;i++){
            double start=Time.realtimeSinceStartupAsDouble;
            dig.Tick(1f/60,2);
            if(i>=20)costs[i-20]=(Time.realtimeSinceStartupAsDouble-start)*1000;
            yield return null;
        }
        Array.Sort(costs);
        Debug.Log($"Dig JS + Unity draw, ms median {costs[75]:F2} p95 {costs[142]:F2} max {costs[149]:F2}");
        dig.Tick(.05f,3);
        yield return Shot("Dig");
        app.Open(1);
        yield return new WaitForSeconds(.25f);
        yield return Shot("Rally");
        var rally=(Rally)app.Game;
        rally.Race(0);for(int i=0;i<350;i++)rally.Tick(1/60f,0,1,0,false);
        yield return Shot("Driving");
        app.Open(2);
        yield return new WaitForSeconds(2);
        yield return Shot("Flock");
        app.Open(3);
        yield return new WaitForSeconds(.5f);
        yield return Shot("Topple");
        var domino=(Topple)app.Game;
        domino.Push();
        yield return new WaitForSeconds(2);
        yield return Shot("Domino");
        yield return new WaitForSeconds(7);
        yield return Shot("Sweep");
        Debug.Log("Topple fallen: "+domino.Fallen+"/"+domino.Count);
        app.Open(4);
        yield return new WaitForSeconds(.3f);
        yield return Shot("Valley");
        var flood=(MapGame)app.Game;
        flood.Tick(0,1,new Vector2(.62f,.26f));
        flood.Tick(0,2,new Vector2(.81f,.69f));
        flood.Tick(0,3,Vector2.zero);
        flood.Action();
        for(int j=0;j<60;j++)flood.Tick(.1f,0,Vector2.zero);
        yield return new WaitForSeconds(.4f);
        yield return Shot("Storm");
        app.Open(5);
        yield return new WaitForSeconds(.6f);
        ((Chimes)app.Game).PlayKey(4);
        yield return Shot("Chimes");
        app.Open(6);
        var fen=(Adventure)app.Game;
        fen.Tick(.04f,Vector2.zero,true);
        for(int i=0;i<12;i++)fen.Tick(.034f,Vector2.right);
        yield return Shot("Bramblewick");
        var exit=GameObject.Find("Exit to library").GetComponent<UnityEngine.UI.Button>();
        exit.onClick.Invoke();
        if(app.Game||exit.gameObject.activeSelf)throw new Exception("Exit failed");
        yield return Shot("Adventures");
        app.Open(7);
        var desert=(Adventure)app.Game;
        desert.Tick(.04f,Vector2.zero,true);
        for(int i=0;i<60;i++)desert.Tick(.034f,Vector2.zero);
        yield return Shot("Qanat");
        for(int i=0;i<100;i++)desert.Tick(.034f,Vector2.zero,i%6==0);
        desert.Tick(.05f,Vector2.zero,false,false,true);
        yield return Shot("Journal");
        app.Open(8);
        var fire=(MapGame)app.Game;
        fire.Tick(0,1,new Vector2(.5f,.16f));
        fire.Tick(0,2,new Vector2(.5f,.73f));
        fire.Tick(0,3,Vector2.zero);
        fire.Action();
        for(int i=0;i<80;i++)fire.Tick(.1f,0,Vector2.zero);
        yield return Shot("Firebreak");
        string[] names={"Gloamhollow","Noon","Thornmeadow","Survivors"};
        for(int i=0;i<names.Length;i++){
            app.Open(10+i);
            var game=(TrailGame)app.Game;
            for(int j=0;j<108;j++)game.Tick(1/60f,i==2?Vector2.up:Vector2.right,i==0&&j>=92,i==0&&j==99);
            yield return Shot(names[i]);
        }
        app.Open(14);
        var erosion=(Erosion)app.Game;
        for(int i=0;i<32;i++){
            erosion.Brush(Vector2.one*.5f,.05f,false);
            erosion.Step();
        }
        yield return new WaitForSeconds(.15f);
        erosion.CheckTerrain();
        yield return Shot("Erosion");
        app.Home();
        yield return Shot("NewGames");
        app.Open(15);
        var paris=(Adventure)app.Game;
        yield return Shot("Arcade");
        paris.Tick(.04f,Vector2.zero,false,true);
        for(int i=0;i<80;i++)paris.Tick(.05f,Vector2.right,i==62,true,i==48);
        yield return Shot("Paris");
        app.Open(16);
        var wall=(FieldGame)app.Game;
        wall.Tick(0,1,new Vector2(.5f,64/216f));
        wall.Command(-1);
        for(int i=0;i<95;i++)wall.Tick(.07f,0,Vector2.zero);
        yield return Shot("Bulwark");
        app.Open(17);
        var site=(Condemned)app.Game;
        site.Mark(new Vector3(17,0,0));
        yield return Shot("Site");
        site.Drop();
        for(int i=0;i<39;i++)site.Advance(.04f);
        yield return Shot("Rubble");
        app.Open(18);
        var digger=(Undermine)app.Game;
        digger.StartJob();
        for(int i=0;i<54;i++)digger.Tick(.05f,Vector2.up,Vector2.zero,1);
        yield return null;
        yield return Shot("Undermine");
        app.Open(19);
        var cave=(Burrow)app.Game;
        for(int i=0;i<32;i++)cave.Tick(.05f,Vector2.up,Vector2.zero,0);
        yield return null;
        yield return Shot("Burrow");
        for(int i=0;i<24;i++)cave.Tick(.05f,Vector2.up,i==0?Vector2.up:Vector2.zero,1);
        yield return null;
        yield return Shot("Tunnel");
        foreach(var id in new[]{20,21,22,23,24}){
            app.Open(id);
            var city=(CityGame)app.Game;
            for(int i=0;i<30;i++)city.Tick(1/60f,Vector2.up,Vector2.zero,id==22?1:0);
            yield return null;
            yield return Shot(new[]{"Getaway","Road","Metro","Voxels","Layers"}[id-20]);
        }
        app.Open(25);
        var jazz=(Jazz)app.Game;
        jazz.Command(0);
        for(int i=0;i<145;i++)jazz.Tick(1/60f,0);
        yield return new WaitForSeconds(.25f);
        yield return Shot("Jazz");
        app.Open(26);
        var wren=(Verdigris)app.Game;
        for(int i=0;i<30;i++)wren.Tick(1/16f,Vector2.zero,0);
        yield return new WaitForSeconds(.5f);
        yield return Shot("WrenTitle");
        wren.Tick(1/30f,Vector2.zero,1);
        yield return new WaitForSeconds(2);
        for(int i=0;i<18;i++)wren.Tick(1/30f,Vector2.right,0);
        yield return Shot("Verdigris");
        app.Open(27);
        yield return new WaitForSeconds(.6f);
        yield return Shot("Colossus");
        app.Open(28);
        yield return new WaitForSeconds(.6f);
        yield return Shot("Paper");
        app.Shelf(1);
        yield return Shot("TechDemos");
        var additions="Ember Pour Festival Mycelia SoftMachines Texgen Village Planetfall Leaf Keeper Trees Journey Sand House Paintings".Split(' ');
        for(int i=0;i<additions.Length;i++){
            app.Open(i+29);
            yield return new WaitForSeconds(i==0?2.5f:.8f);
            yield return Shot(additions[i]);
        }
        app.Open(9);
        var sea=(Tidewater)app.Game;
        for(int i=0;i<180;i++)sea.Tick(1/60f,i<6?.65f:0,true);
        yield return Shot("Tidewater");
        Screen.orientation=ScreenOrientation.LandscapeRight;
        yield return new WaitForSeconds(1);
        yield return Shot("Starboard");
        Screen.orientation=ScreenOrientation.Portrait;
        yield return new WaitForSeconds(1);
        yield return Shot("Portrait");
        app.Home();
        yield return Shot("Return");
    }
}
#endif
