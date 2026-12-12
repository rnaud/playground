using System;
using System.Runtime.InteropServices;
using UnityEngine;
using Ptr = System.IntPtr;

// JavaScriptCore, no browser and no native objects exposed to scripts.
// Each scene owns a VM. Keep the frame function rooted and consume its typed
// array before any further JS calls (the backing store can move).
public sealed class GameScript : IDisposable
{
#if UNITY_IOS && !UNITY_EDITOR
    const string JS = "__Internal";
#elif UNITY_ANDROID && !UNITY_EDITOR
    const string JS = "jsc";
#else
    const string JS = "/System/Library/Frameworks/JavaScriptCore.framework/JavaScriptCore";
#endif
    [DllImport(JS)] static extern Ptr JSGlobalContextCreate(Ptr cls);
    [DllImport(JS)] static extern void JSGlobalContextRelease(Ptr ctx);
    [DllImport(JS)] static extern Ptr JSStringCreateWithUTF8CString([MarshalAs(UnmanagedType.LPUTF8Str)] string s);
    [DllImport(JS)] static extern void JSStringRelease(Ptr s);
    [DllImport(JS)] static extern Ptr JSStringGetCharactersPtr(Ptr s);
    [DllImport(JS)] static extern UIntPtr JSStringGetLength(Ptr s);
    [DllImport(JS)] static extern Ptr JSValueToStringCopy(Ptr ctx, Ptr v, Ptr error);
    [DllImport(JS)] static extern Ptr JSValueMakeNumber(Ptr ctx, double v);
    [DllImport(JS)] static extern void JSValueProtect(Ptr ctx, Ptr v);
    [DllImport(JS)] static extern void JSValueUnprotect(Ptr ctx, Ptr v);
    [DllImport(JS)] static extern Ptr JSEvaluateScript(Ptr ctx, Ptr script, Ptr self, Ptr url, int line, out Ptr error);
    [DllImport(JS)] static extern Ptr JSObjectCallAsFunction(Ptr ctx, Ptr f, Ptr self, UIntPtr count, [In] Ptr[] args, out Ptr error);
    [DllImport(JS)] static extern UIntPtr JSObjectGetTypedArrayByteLength(Ptr ctx, Ptr obj, out Ptr error);
    [DllImport(JS)] static extern Ptr JSObjectGetTypedArrayBytesPtr(Ptr ctx, Ptr obj, out Ptr error);

    Ptr context, frame;
    readonly Ptr[] args = new Ptr[6];

    public GameScript(string bundle, string setup = "")
    {
        context = JSGlobalContextCreate(Ptr.Zero);
        try {
            var source = Resources.Load<TextAsset>("Bundles/" + bundle);
            if (!source) throw new Exception("Run node native/tools/build.mjs first.");
            frame = Eval("if(typeof globalThis==='undefined')this.globalThis=this;\n" + setup + "\n" + source.text + "\n;globalThis.frame");
            JSValueProtect(context,frame);
        } catch { Dispose(); throw; }
    }
    public void Dispose()
    {
        if (context == Ptr.Zero) return;
        if (frame != Ptr.Zero) JSValueUnprotect(context,frame);
        JSGlobalContextRelease(context);
        context = frame = Ptr.Zero;
    }
    string Read(Ptr value)
    {
        var s = JSValueToStringCopy(context,value,Ptr.Zero);
        try { return Marshal.PtrToStringUni(JSStringGetCharactersPtr(s), (int)JSStringGetLength(s)); }
        finally { JSStringRelease(s); }
    }
    void Check(Ptr error)
    {
        if (error != Ptr.Zero) throw new Exception("Game script: " + Read(error));
    }
    Ptr Eval(string expression)
    {
        var s = JSStringCreateWithUTF8CString(expression);
        try {
            var result=JSEvaluateScript(context,s,Ptr.Zero,Ptr.Zero,1,out var error);
            Check(error);
            return result;
        } finally { JSStringRelease(s); }
    }
    public void Viewport(int width,int height) => Eval($"viewport({width},{height})");
    public void Command(int id) => Eval("command("+id+")");
    public string ReadState(string name) => Read(Eval(name+"()"));

    Ptr Buffer(Ptr value, int size)
    {
        var count=(int)JSObjectGetTypedArrayByteLength(context,value,out var error);
        Check(error);
        if (count!=size) throw new Exception($"Expected {size} bytes, got {count}");
        var ptr=JSObjectGetTypedArrayBytesPtr(context,value,out error);
        Check(error);
        return ptr;
    }
    public void Paint(int index,int width,int height,byte[] rgba)
    {
        var data=Eval($"art({index},{width},{height})");
        Marshal.Copy(rgba,0,Buffer(data,rgba.Length),rgba.Length);
    }
    public Ptr Room(int size) => Buffer(Eval("roomPixels()"),size);
    public Ptr Step(int size,double dt,double a,double b,double c,double d=0,double e=0)
    {
        args[0]=JSValueMakeNumber(context,dt);
        args[1]=JSValueMakeNumber(context,a);
        args[2]=JSValueMakeNumber(context,b);
        args[3]=JSValueMakeNumber(context,c);
        args[4]=JSValueMakeNumber(context,d);
        args[5]=JSValueMakeNumber(context,e);
        var result=JSObjectCallAsFunction(context,frame,Ptr.Zero,(UIntPtr)6,args,out var error);
        Check(error);
        return Buffer(result,size);
    }
}
