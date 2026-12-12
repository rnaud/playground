Shader "Playground/Glass" {
 SubShader {
 Tags {"RenderPipeline"="UniversalPipeline" "Queue"="Transparent"}
 Pass {
 Cull Off ZWrite Off Blend SrcAlpha OneMinusSrcAlpha
 HLSLPROGRAM
 #pragma vertex vert
 #pragma fragment frag
 #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
 struct V{float4 p:SV_POSITION;float3 n:TEXCOORD0;float3 w:TEXCOORD1;};
 V vert(float3 p:POSITION,float3 n:NORMAL){V o;o.w=TransformObjectToWorld(p);o.n=TransformObjectToWorldNormal(n);o.p=TransformWorldToHClip(o.w);return o;}
 half4 frag(V i):SV_Target{
    float3 n=normalize(i.n),v=normalize(_WorldSpaceCameraPos-i.w);
    float a=abs(dot(n,v)),spec=pow(abs(dot(reflect(-v,n),normalize(float3(.45,.5,-.55)))),24);
    return half4(.75+spec,.93+spec,1,.09+.66*pow(1-a,3)+spec*.5);
 }
 ENDHLSL
 }
 }
}
