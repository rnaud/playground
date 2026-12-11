Shader "Playground/Workshop" {
Properties { _Tint("Paint", Color) = (1,1,1,1) }
SubShader {
 Tags { "RenderPipeline"="UniversalPipeline" "RenderType"="Opaque" }
 Pass {
  HLSLPROGRAM
  #pragma vertex vert
  #pragma fragment frag
  #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
  CBUFFER_START(UnityPerMaterial)
  half4 _Tint;
  CBUFFER_END
  struct V { float4 clip:SV_POSITION; float3 local:TEXCOORD0; float3 world:TEXCOORD1; float3 normal:TEXCOORD2; };
  V vert(float3 p:POSITION,float3 n:NORMAL){
    V o;
    o.clip=TransformObjectToHClip(p);o.local=p;o.world=TransformObjectToWorld(p);
    o.normal=TransformObjectToWorldNormal(n);return o;
  }
  half4 frag(V i):SV_Target{
    if(_Tint.a<.25){
        float2 p=i.world.xz;
        float2 grid=abs(frac(p*2+.5)-.5);
        float gridLine=1.-smoothstep(.006,.024,min(grid.x,grid.y));
        float light=saturate(1.-length(p*float2(.21,.17)));
        return half4(_Tint.rgb*(.72+.5*light)+gridLine*.012,1);
    }
    if(_Tint.a<.75)return half4(_Tint.rgb,1);
    float3 d=.5-abs(i.local);
    float edge=min(max(d.x,d.y),min(max(d.y,d.z),max(d.x,d.z)));
    float shade=.73+.33*dot(i.normal,normalize(float3(-.52,.82,-.35)));
    half3 col=_Tint.rgb*shade*(.75+.25*saturate(i.world.y*7));
    col+=.17*(1.-smoothstep(0,.048,edge));
    if(abs(i.local.x)>.499 && abs(i.local.y)<.015)col*=.72;
    return half4(col,1);
  }
  ENDHLSL
 }
}
}
