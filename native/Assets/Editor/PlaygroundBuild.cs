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
        PlayerSettings.defaultInterfaceOrientation=UIOrientation.Portrait;
        PlayerSettings.defaultScreenWidth=430;
        PlayerSettings.defaultScreenHeight=932;
        PlayerSettings.fullScreenMode=FullScreenMode.Windowed;
#if UNITY_ANDROID
        PlayerSettings.defaultInterfaceOrientation=UIOrientation.LandscapeLeft;
        PlayerSettings.fullScreenMode=FullScreenMode.FullScreenWindow;
        PlayerSettings.SetApplicationIdentifier(NamedBuildTarget.Android,"com.rnaud.playground");
        PlayerSettings.Android.targetArchitectures=AndroidArchitecture.ARM64;
        PlayerSettings.Android.minSdkVersion=AndroidSdkVersions.AndroidApiLevel26;
        PlayerSettings.Android.targetSdkVersion=(AndroidSdkVersions)36;
        PlayerSettings.Android.bundleVersionCode=int.Parse(Environment.GetEnvironmentVariable("VERSION_CODE")??"1");
        PlayerSettings.Android.useCustomKeystore=false;
        PlayerSettings.SetScriptingBackend(NamedBuildTarget.Android,ScriptingImplementation.IL2CPP);
        EditorUserBuildSettings.buildAppBundle=false;
#else
        PlayerSettings.SetApplicationIdentifier(NamedBuildTarget.iOS,
            Environment.GetEnvironmentVariable("BUNDLE_ID")??"com.rnaud.playground");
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
        using(var dig=new GameScript("Dig")){
            int[] header=new int[8];
            for(int i=0;i<40;i++)
                Marshal.Copy(dig.Step(32+198*420*4,.033f,i==0?1:i==39?3:2,.5f,.5f),header,0,8);
            if(header[2]<1||!dig.ReadState("saveData").Contains("dug"))throw new Exception("Dig failed");
            int gold=header[2];
            using(var reload=new GameScript("Dig",Dig.Setup(420,dig.ReadState("saveData")))){
                Marshal.Copy(reload.Step(32+198*420*4,.033f,0,0,0),header,0,8);
                if(header[2]!=gold)throw new Exception("Lost gold when reopening the mine");
            }
            Debug.Log("Playground: Dig restored gold "+header[2]);
        }
        using(var rally=new GameScript("Rally")){
            var kart=new float[15];
            for(int i=0;i<120;i++)Marshal.Copy(rally.Step(60,1.0/60,0,1,0),kart,0,15);
            if(!(kart[7]>60))throw new Exception("Kart failed");
            Debug.Log("Playground: Kart km/h "+kart[7]);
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
        foreach(var id in new[]{"Wings","Meadow","Workshop"}){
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
        var report=BuildPipeline.BuildPlayer(new[]{Scene},path,BuildTarget.iOS,
          sim?BuildOptions.Development:BuildOptions.None);
        if(report.summary.result!=BuildResult.Succeeded)throw new Exception(report.summary.result.ToString());
#if UNITY_IOS
        string file=PBXProject.GetPBXProjectPath(path);
        var project=new PBXProject();
        project.ReadFromFile(file);
        project.AddFrameworkToProject(project.GetUnityFrameworkTargetGuid(),"JavaScriptCore.framework",false);
        project.WriteToFile(file);
        // Offline build. Revisit if a new experience embeds cryptography.
        var info=Path.Combine(path,"Info.plist");
        var plist=new PlistDocument();
        plist.ReadFromFile(info);
        plist.root.SetBoolean("ITSAppUsesNonExemptEncryption",false);
        plist.WriteToFile(info);
#endif
        Debug.Log("Playground: exported "+path);
    }
}
