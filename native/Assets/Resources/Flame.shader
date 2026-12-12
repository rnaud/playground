Shader "Playground/Flame" {
 SubShader {
 Tags {"RenderPipeline"="UniversalPipeline" "Queue"="Transparent"}
 Pass {
 Cull Back ZWrite Off Blend One OneMinusSrcAlpha
 HLSLPROGRAM
 #pragma target 3.5
 #pragma vertex vert
 #pragma fragment frag
 #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
 sampler3D _Fire;
 float Slice;
 struct V{float4 p:SV_POSITION;float3 uv:TEXCOORD0;};
 V vert(float3 p:POSITION){V o;o.uv=p+.5;o.p=TransformObjectToHClip(p);return o;}
 half4 frag(V i):SV_Target{
   float3 dir=normalize(i.uv-.5-TransformWorldToObject(_WorldSpaceCameraPos));
   float3 p=i.uv;float4 sum=0;
   [loop] for(int k=0;k<52;k++){
     p+=dir*.023;
     if(any(p<0)||any(p>1)||sum.a>.99)break;
     float2 f=tex3Dlod(_Fire,float4(p,0)).xy;
     float noise=sin(p.x*39+p.y*17-_Time.y*7)*sin(p.z*28-p.y*37+_Time.y*9);
     float heat=max(0,f.x*(.96+noise*.28)-.055)*saturate(1.5-p.y*2.2);
     f.y*=.42;
     float3 glow=float3(1,saturate(heat*.9),saturate(heat*1.4-1.12));
     float4 flame=float4(lerp(float3(.25,.24,.3),glow,saturate(heat*6)),1);
     if(Slice>0){if(abs(p.z-.5)>.024)continue;flame=float4(heat,f.y,.4,1);}
     sum+=(1-sum.a)*flame*saturate(heat*.55+f.y*.12);
   }
   return sum;
 }
 ENDHLSL
 }
 }
}
