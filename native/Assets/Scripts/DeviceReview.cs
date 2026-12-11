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
        app.Home();
        yield return Shot("Return");
    }
}
#endif
