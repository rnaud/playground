Shader "Playground/Paper" {
 Properties {_MainTex("Print",2D)="white"{}}
 SubShader {
 Tags {"RenderPipeline"="UniversalPipeline"}
 Pass {
 Cull Off
 HLSLPROGRAM
 #pragma vertex vert
 #pragma fragment frag
 #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
 sampler2D _MainTex;
 struct V{float4 p:SV_POSITION;float2 uv:TEXCOORD0;half4 color:COLOR;};
 V vert(float3 p:POSITION,float2 uv:TEXCOORD0,half4 color:COLOR){
   V o;o.p=TransformObjectToHClip(p);o.p.x=-o.p.x;
   o.color=color;o.uv=uv;return o;
 }
 half4 frag(V i):SV_Target{
   half4 c=tex2D(_MainTex,i.uv)*i.color;clip(c.a-.25);return c;
 }
 ENDHLSL
 }
 }
}
