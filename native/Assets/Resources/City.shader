Shader "Playground/City" {
 Properties {_MainTex("Street",2D)="white"{}}
 SubShader {
 Tags {"RenderPipeline"="UniversalPipeline"}
 Pass {
 Cull Off
 HLSLPROGRAM
 #pragma vertex vert
 #pragma fragment frag
 #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
 float4 _Mode;
 sampler2D _MainTex;
 struct V{float4 p:SV_POSITION;float2 uv:TEXCOORD0;half4 color:COLOR;float3 world:TEXCOORD1;};
 V vert(float3 p:POSITION,float2 uv:TEXCOORD0,half4 color:COLOR){
   V o;
   if(_Mode.x==0)p.y+=uv.x*(_Mode.y-1);
   o.world=TransformObjectToWorld(p);
   o.p=TransformWorldToHClip(o.world);
   o.color=color;o.uv=uv;return o;
 }
 half4 frag(V i):SV_Target{
   half4 c=i.color;
   if(_Mode.x>0)c*=tex2D(_MainTex,i.uv);
   clip(c.a-.2);
   float dist=length(i.world-_WorldSpaceCameraPos);
   if(_Mode.z>0){
     c.rgb*=.78+(.45+_Mode.w)*saturate(1.-dist/55.);
     c.rgb=lerp(c.rgb,half3(.14,.14,.23),smoothstep(40.,380.,dist)*.75);
   }
   return half4(c.rgb,1);
 }
 ENDHLSL
 }
 }
}
