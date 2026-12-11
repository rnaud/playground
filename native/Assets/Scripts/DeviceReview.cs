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
        var image=ScreenCapture.CaptureScreenshotAsTexture();
        File.WriteAllBytes(Path.Combine(Application.temporaryCachePath,name+".png"),image.EncodeToPNG());
        UnityEngine.Object.Destroy(image);
        Debug.Log("Playground review: "+name);
    }
    static IEnumerator Capture(Playground app)
    {
        yield return new WaitForSeconds(.6f);
        yield return Shot("Library");
        app.Open(0);
        yield return new WaitForSeconds(.35f);
        yield return Shot("Mine");
        var dig=(Dig)app.Game;
        dig.Tick(.05f,1);
        yield return new WaitForSeconds(2.5f);
        dig.Tick(.05f,3);
        yield return Shot("Dig");
        app.Open(1);
        yield return new WaitForSeconds(.25f);
        yield return Shot("Rally");
        var rally=(Rally)app.Game;
        for(int i=0;i<70;i++)rally.Tick(1/60f,0,1,0,false);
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
        var flood=(Floodgate)app.Game;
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
        app.Home();
        yield return Shot("Adventures");
        app.Open(7);
        var desert=(Adventure)app.Game;
        desert.Tick(.04f,Vector2.zero,true);
        for(int i=0;i<60;i++)desert.Tick(.034f,Vector2.zero);
        yield return Shot("Qanat");
        for(int i=0;i<100;i++)desert.Tick(.034f,Vector2.zero,i%6==0);
        desert.Tick(.05f,Vector2.zero,false,false,true);
        yield return Shot("Journal");
        app.Home();
        yield return Shot("Return");
    }
}
#endif
