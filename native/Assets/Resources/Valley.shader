Shader "Playground/Valley" {
 SubShader {
 Tags {"RenderPipeline"="UniversalPipeline"}
 Pass {
 Cull Off
 HLSLPROGRAM
 #pragma target 3.5
 #pragma vertex vert
 #pragma fragment frag
 #pragma multi_compile_local _ HIDE LAND
 #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
 float4x4 _Bones[55];
 float4 _Tint;
 float _Shell;
 struct V{float4 pos:SV_POSITION;half3 c:COLOR;float3 world:TEXCOORD0;float3 coord:TEXCOORD1;};
 V vert(float3 p:POSITION,float3 n:NORMAL,half4 col:COLOR,float3 base:TEXCOORD0,float4 ids:TEXCOORD1,float4 w:TEXCOORD2,float4 fur:TEXCOORD3){
   V o;o.coord=p;
   #if defined(HIDE)
     float4x4 m=_Bones[(int)ids.x]*w.x+_Bones[(int)ids.y]*w.y+_Bones[(int)ids.z]*w.z+_Bones[(int)ids.w]*w.w;
     p=mul(m,float4(p,1)).xyz;n=normalize(mul((float3x3)m,n));
     float t=_Shell*fur.x;
     p+=t*(n+_Shell*float3(.25*sin(_Time.y*2+p.z),-.74*fur.z,.18));
     o.c=sqrt(max(base,0))*(.85+.4*_Shell);
   #elif defined(LAND)
     o.c=col.rgb;
   #else
     o.c=_Tint.xyz;
   #endif
   #if !defined(LAND)
     float3 N=TransformObjectToWorldNormal(n);
     o.c*=.56+.62*saturate(dot(N,normalize(float3(.58,.6,-.6))));
   #endif
   o.world=TransformObjectToWorld(p);o.pos=TransformWorldToHClip(o.world);return o;
 }
 half4 frag(V i):SV_Target{
   float3 v=i.world-_WorldSpaceCameraPos;
   #if defined(HIDE)
     float3 grid=floor(i.coord*12);
     float h=frac(52.982*frac(dot(grid,float3(.06711,.005837,.0123))));
     clip(h-.72*_Shell);i.c*=.86+h*.28;
   #endif
   float fog=1-exp(-length(v)*.0022);
   return half4(lerp(i.c*half3(1.08,.99,.92),half3(1,.83,.61),fog),1);
 }
 ENDHLSL
 }
 }
}
