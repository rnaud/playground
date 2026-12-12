Shader "Playground/Wren" {
 Properties {
  _Art("Albedo",2D)="white"{}
  _Normal("Normal",2D)="black"{}
  _Glow("Emission",2D)="black"{}
 }
 SubShader {
 Tags {"RenderPipeline"="UniversalPipeline"}
 Pass {
 Cull Off ZTest Always ZWrite Off Blend SrcAlpha OneMinusSrcAlpha
 HLSLPROGRAM
 #pragma target 3.5
 #pragma vertex vert
 #pragma fragment frag
 #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
 sampler2D _Art,_Normal,_Glow;
 float4 _WrenFog,_WrenAmbient,_WrenFade,_WrenFlash,_WrenLights[16],_WrenHues[16];
 float _WrenDim;
 struct V{float4 p:SV_POSITION;float2 uv:TEXCOORD0;float4 tint:COLOR;float3 scene:TEXCOORD1;};
 V vert(float3 p:POSITION,float2 uv:TEXCOORD0,float4 color:COLOR){
   V o;o.p=float4(p.x/240-1,1-p.y/135,0,1);
   #if UNITY_UV_STARTS_AT_TOP
   o.p.y=-o.p.y;
   #endif
   o.tint=color;o.uv=uv;o.scene=p;return o;
 }
 half4 frag(V i):SV_Target{
   float code=i.scene.z,passId=fmod(floor(code+.0001),8);
   float4 c=i.tint*tex2D(_Art,i.uv);
   clip(c.a-.001);
   if(passId>1.5)return c;
   if(passId>.5){
     float3 normal=tex2D(_Normal,i.uv).xyz*2-1;
     float3 illum=.48+_WrenAmbient.rgb*_WrenAmbient.a;
     for(int k=0;k<(int)_WrenFog.a;k++){
       float4 l=_WrenLights[k],h=_WrenHues[k];float2 d=l.xy-i.scene.xy;
       float a=saturate(1-length(d)/max(l.z,1));
       illum+=h.rgb*a*a*l.w*(.35+.65*saturate(dot(normal,normalize(float3(d,h.w)))));
     }
     c.rgb*=illum;
   }
   c.rgb+=tex2D(_Glow,i.uv).rgb*frac(code)*8;
   c.rgb=lerp(c.rgb,_WrenFog.rgb,saturate(floor(code/16)/100));
   c.rgb=lerp(c.rgb,_WrenFlash.rgb,_WrenFlash.a);
   c.rgb=lerp(c.rgb*(1-.68*_WrenDim),_WrenFade.rgb,_WrenFade.a);
   return c;
 }
 ENDHLSL
 }
 }
}
