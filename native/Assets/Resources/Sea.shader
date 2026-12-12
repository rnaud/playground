Shader "Playground/Sea" {
SubShader {
 Tags { "RenderType"="Opaque" "RenderPipeline"="UniversalPipeline" }
 Pass {
  Cull Off
  HLSLPROGRAM
  #pragma vertex vert
  #pragma fragment frag
  #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
  float4 _Helm;
  float _Clock, _Speed;
  struct V {float4 pos:SV_POSITION; float3 world:TEXCOORD0;};
  V vert(float3 p:POSITION){
    V o;
    o.world=TransformObjectToWorld(p);
    float2 q=o.world.xz;
    o.world.y=.26*sin(dot(q,float2(-.34,.23))-1.82*_Clock)
             +.13*sin(dot(q,float2(.21,.55))-2.25*_Clock);
    o.pos=TransformWorldToHClip(o.world);
    return o;
  }
  half4 frag(V i):SV_Target {
    float2 p=i.world.xz;
    float2 delta=p-_Helm.xy;
    float d=length(delta);
    float ripple=sin(dot(p,float2(-1.42,1.32))-_Clock*3.1)+sin(p.y*2.84+sin(p.x*1.1)+_Clock*2.8);
    float ridge=i.world.y+.045*ripple;
    half3 sea=lerp(half3(.034,.24,.37),half3(.07,.65,.69),saturate(.49+ridge));
    float2 forward=_Helm.zw;
    float aft=-dot(delta,forward),beam=abs(dot(delta,float2(-forward.y,forward.x)));
    float wake=(1.-smoothstep(.12,1.15,abs(beam-.32*aft-.84+.18*ripple)))
       *smoothstep(-1.,2.,aft)*(1.-smoothstep(3.,20.,aft))*saturate(_Speed*.18);
    float spark=smoothstep(.35,.46,ridge);
    sea=lerp(sea,half3(.82,.99,1),saturate(wake*(.77+.18*ripple)+spark));
    return half4(lerp(sea,half3(.75,.88,.95),smoothstep(28.,230.,d)),1);
  }
  ENDHLSL
 }
}
}
