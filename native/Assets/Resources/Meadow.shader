Shader "Playground/Meadow" {
SubShader {
 Tags { "RenderType"="Opaque" "RenderPipeline"="UniversalPipeline" }
 Pass {
  Cull Off
  HLSLPROGRAM
  #pragma vertex vert
  #pragma fragment frag
  #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
  struct V {float4 pos:SV_POSITION;half3 color:COLOR;};
  V vert(float3 p:POSITION, half4 color:COLOR) {
    V o;
    o.pos=TransformObjectToHClip(p);
    o.color=lerp(color.rgb,half3(.65,.81,1),smoothstep(95.,580.,o.pos.w)*.73);
    return o;
  }
  half4 frag(V i):SV_Target {return half4(i.color,1);}
  ENDHLSL
 }
}
}
