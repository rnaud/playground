using System;
using System.IO;
using System.Runtime.InteropServices;
using UnityEditor;
using UnityEditor.Build;
using UnityEditor.Build.Reporting;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
#if UNITY_IOS
using UnityEditor.iOS.Xcode;
#endif

public static class PlaygroundBuild
{
    const string Scene="Assets/Playground.unity";

    [MenuItem("Playground/Prepare project")]
    public static void Prepare()
    {
        const string icon="Assets/Resources/Bundles/AppIcon.png";
        if(AssetImporter.GetAtPath(icon) is TextureImporter importer){
            if(importer.alphaSource!=TextureImporterAlphaSource.None){
                importer.alphaSource=TextureImporterAlphaSource.None;
                importer.textureCompression=TextureImporterCompression.Uncompressed;
                importer.npotScale=TextureImporterNPOTScale.None;
                importer.filterMode=FilterMode.Point;
                importer.SaveAndReimport();
            }
            PlayerSettings.SetIcons(NamedBuildTarget.Unknown,new[]{AssetDatabase.LoadAssetAtPath<Texture2D>(icon)},IconKind.Application);
        }
        PlayerSettings.companyName="Playground";
        PlayerSettings.productName="Playground";
        PlayerSettings.defaultInterfaceOrientation=UIOrientation.AutoRotation;
        PlayerSettings.allowedAutorotateToPortrait=true;
        PlayerSettings.allowedAutorotateToPortraitUpsideDown=false;
        PlayerSettings.allowedAutorotateToLandscapeLeft=true;
        PlayerSettings.allowedAutorotateToLandscapeRight=true;
        PlayerSettings.defaultScreenWidth=430;
        PlayerSettings.defaultScreenHeight=932;
        PlayerSettings.fullScreenMode=FullScreenMode.FullScreenWindow;
#if UNITY_ANDROID
        PlayerSettings.defaultInterfaceOrientation=UIOrientation.LandscapeLeft;
        PlayerSettings.SetApplicationIdentifier(NamedBuildTarget.Android,"com.rnaud.playground");
        PlayerSettings.Android.targetArchitectures=AndroidArchitecture.ARM64;
        PlayerSettings.Android.minSdkVersion=AndroidSdkVersions.AndroidApiLevel26;
        PlayerSettings.Android.targetSdkVersion=(AndroidSdkVersions)36;
        PlayerSettings.Android.bundleVersionCode=int.Parse(Environment.GetEnvironmentVariable("VERSION_CODE")??"1");
        PlayerSettings.Android.forceInternetPermission=true;
        PlayerSettings.Android.useCustomKeystore=false;
        PlayerSettings.SetScriptingBackend(NamedBuildTarget.Android,ScriptingImplementation.IL2CPP);
        EditorUserBuildSettings.buildAppBundle=false;
#else
        PlayerSettings.SetApplicationIdentifier(NamedBuildTarget.iOS,
            Environment.GetEnvironmentVariable("BUNDLE_ID")??"com.rnaud.playground");
        PlayerSettings.iOS.hideHomeButton=true;
        PlayerSettings.iOS.targetDevice=iOSTargetDevice.iPhoneOnly;
        PlayerSettings.iOS.targetOSVersionString="16.0";
        PlayerSettings.iOS.buildNumber=Environment.GetEnvironmentVariable("BUILD_NUMBER")??"1";
        PlayerSettings.iOS.appleEnableAutomaticSigning=true;
        PlayerSettings.iOS.appleDeveloperTeamID=Environment.GetEnvironmentVariable("TEAM_ID")??"";
        PlayerSettings.SetUseDefaultGraphicsAPIs(BuildTarget.iOS,false);
        PlayerSettings.SetGraphicsAPIs(BuildTarget.iOS,new[]{GraphicsDeviceType.Metal});
#endif
        if(!File.Exists("Assets/PlaygroundPipeline.asset")){
            var renderer=ScriptableObject.CreateInstance<UniversalRendererData>();
            AssetDatabase.CreateAsset(renderer,"Assets/PlaygroundRenderer.asset");
            var pipeline=UniversalRenderPipelineAsset.Create(renderer);
            pipeline.msaaSampleCount=1;
            pipeline.supportsHDR=false;
            AssetDatabase.CreateAsset(pipeline,"Assets/PlaygroundPipeline.asset");
            GraphicsSettings.defaultRenderPipeline=pipeline;
        }
        if(!File.Exists(Scene)){
            var scene=EditorSceneManager.NewScene(NewSceneSetup.EmptyScene,NewSceneMode.Single);
            new GameObject("Playground",typeof(Playground));
            EditorSceneManager.SaveScene(scene,Scene);
        }
        EditorBuildSettings.scenes=new[]{new EditorBuildSettingsScene(Scene,true)};
        AssetDatabase.SaveAssets();
    }

    public static void Smoke()
    {
        Prepare();
        if(!BuildPipeline.IsBuildTargetSupported(BuildTargetGroup.iOS,BuildTarget.iOS))
            throw new Exception("Missing iOS support");
        using(var mine=new GameScript("Dig"))
        using(var batch=new PixelBatch(false)){
            mine.Viewport(530,245);
            var picture=new Texture2D(530,245,TextureFormat.RGBA32,false);
            try{
                var samples=new double[150];
                for(int i=-20;i<samples.Length;i++){
                    var timer=System.Diagnostics.Stopwatch.StartNew();
                    var packet=mine.Step(PixelBatch.Bytes,1d/60,i==-20?1:2,.5,.5);
                    batch.Draw(packet,picture);
                    if(i>=0)samples[i]=timer.Elapsed.TotalMilliseconds;
                }
                Array.Sort(samples);
                Debug.Log($"Playground: Mine script and raster median {samples[75]:F2} ms p95 {samples[142]:F2} ms");
            }finally{UnityEngine.Object.DestroyImmediate(picture);}
        }
        using(var dig=new GameScript("Dig")){
            int[] header=new int[8];
            for(int i=0;i<40;i++)
                Marshal.Copy(dig.Step(PixelBatch.Bytes,.033f,i==0?1:i==39?3:2,.5f,.5f),header,0,8);
            if(header[2]<1||!dig.ReadState("saveData").Contains("dug"))throw new Exception("Dig failed");
            int gold=header[2];
            using(var reload=new GameScript("Dig",Dig.Setup(420,dig.ReadState("saveData")))){
                Marshal.Copy(reload.Step(PixelBatch.Bytes,.033f,0,0,0),header,0,8);
                if(header[2]!=gold)throw new Exception("Lost gold when reopening the mine");
            }
            Debug.Log("Playground: Dig restored gold "+header[2]);
        }
        using(var rally=new GameScript("Rally")){
            var kart=new float[352];
            for(int i=0;i<360;i++)Marshal.Copy(rally.Step(1408,1.0/60,0,1,0),kart,0,15);
            if(!(kart[0]>15))throw new Exception("Kart failed");
            Debug.Log("Playground: Kart km/h "+kart[0]);
        }
        foreach(var title in new[]{"Bramblewick","Qanat"}){
            using var adventure=new GameScript(title);
            if(title=="Qanat")Adventure.LoadArt(adventure);
            int size=1024+4*(title=="Qanat"?512*432:256*144);
            adventure.Step(size,0,0,0,0);
            adventure.Step(size,.04,0,0,1);
            adventure.Step(size,.04,1,0,0);
            string state=adventure.ReadState("gameState");
            if(!state.Contains("\"play\""))throw new Exception(title+" did not start: "+state);
            Debug.Log("Playground: "+title+" "+state);
        }
        using(var paris=new GameScript("Paris")){
            using var batch=new PixelBatch(true);
            paris.Step(PixelBatch.Bytes,0,0,0,0);
            paris.Step(PixelBatch.Bytes,.05,0,0,1);
            if(!paris.ReadState("gameState").Contains("josette"))throw new Exception("Libération did not start");
        }
        using(var heist=new GameScript("Undermine")){
            heist.Paint(0,160,48*80,Resources.Load<TextAsset>("Bundles/Ground0").bytes);
            heist.Command(0);
            heist.Step(8192+160*48*80*4,.05,0,1,0,0,1);
        }
        using(var cave=new GameScript("Burrow")){
            Burrow.LoadWorld(cave);
            cave.Step(4096+2*64*64*64,.05,0,1,0,1,1);
        }
        using(var board=new GameScript("Bulwark")){
            board.Step(32+360*216*4,.04,1,.5,.5);
        }
        using(var fire=new GameScript("Firebreak")){
            fire.Command(0);
            fire.Step(16416,0,1,.5,.2);
            fire.Command(-1);
            fire.Step(16416,.1,0,0,0);
        }
        foreach(var id in new[]{"Hollow","Noon","Thorns"}){
            using var scene=new GameScript(id);
            scene.Step(id=="Hollow"?160:id=="Noon"?12416:1600,.05,1,0,1);
        }
        using(var sail=new GameScript("Tidewater")){
            var pose=new float[44];
            Marshal.Copy(sail.Step(176,.1,0,1,0),pose,0,pose.Length);
            if(!(pose[6]>0))throw new Exception("Boat did not accelerate");
        }
        foreach(var id in new[]{"Wings","Meadow","Workshop","Sea","Paris","Noon","Tunnels","Studio","Glass","Flame"}){
            var shader=Resources.Load<Shader>(id);
            if(!shader||ShaderUtil.ShaderHasError(shader))throw new Exception("Shader failed: "+id);
        }
        Debug.Log("Playground: iOS and scripts OK");
    }
    public static void Android()
    {
        Prepare();
        var path=Path.GetFullPath(Path.Combine(Environment.GetEnvironmentVariable("PLAYGROUND_OUTPUT")??"Builds","Unity.apk"));
        var report=BuildPipeline.BuildPlayer(new[]{Scene},path,BuildTarget.Android,BuildOptions.None);
        if(report.summary.result!=BuildResult.Succeeded)throw new Exception(report.summary.result.ToString());
        Debug.Log("Playground: exported "+path);
    }
    public static void Simulator()=>Export(true);
    public static void Device()=>Export(false);
    static void Export(bool sim)
    {
        Prepare();
        var path=Environment.GetEnvironmentVariable("PLAYGROUND_OUTPUT")??"Builds";
        path=Path.GetFullPath(Path.Combine(path,sim?"Simulator":"Device"));
        PlayerSettings.iOS.sdkVersion=sim?iOSSdkVersion.SimulatorSDK:iOSSdkVersion.DeviceSDK;
        PlayerSettings.iOS.simulatorSdkArchitecture=AppleMobileArchitectureSimulator.ARM64;
        // The simulator disables Burst. Reusing its cached native plugins in
        // a phone build can leave the rasterizer running as ordinary IL2CPP.
        var report=BuildPipeline.BuildPlayer(new[]{Scene},path,BuildTarget.iOS,
          sim?BuildOptions.Development:BuildOptions.CleanBuildCache);
        if(report.summary.result!=BuildResult.Succeeded)throw new Exception(report.summary.result.ToString());
#if UNITY_IOS
        string file=PBXProject.GetPBXProjectPath(path);
        var project=new PBXProject();
        project.ReadFromFile(file);
        project.AddFrameworkToProject(project.GetUnityFrameworkTargetGuid(),"JavaScriptCore.framework",false);
        project.AddFrameworkToProject(project.GetUnityFrameworkTargetGuid(),"WebKit.framework",false);
        project.WriteToFile(file);
        // The model loaders use platform HTTPS. Revisit if an experience embeds cryptography.
        var info=Path.Combine(path,"Info.plist");
        var plist=new PlistDocument();
        plist.ReadFromFile(info);
        plist.root.SetBoolean("ITSAppUsesNonExemptEncryption",false);
        plist.WriteToFile(info);
#endif
        Debug.Log("Playground: exported "+path);
    }
}
