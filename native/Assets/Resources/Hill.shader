Shader "Playground/Hill" {
 SubShader {
  Tags { "RenderPipeline"="UniversalPipeline" "Queue"="Geometry+10" }
  Pass {
   Cull Off ZWrite On
   HLSLPROGRAM
   #pragma target 3.5
   #pragma vertex vert
   #pragma fragment frag
   #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
   TEXTURE3D(_Ground); SAMPLER(sampler_Ground);
   TEXTURE3D(_Layer); SAMPLER(sampler_Layer); TEXTURE2D(_Hill); SAMPLER(sampler_Hill); float4 _Corner,_Mole;
   struct V {float4 pos:SV_POSITION;float3 dir:TEXCOORD0;};
   V vert(uint id:SV_VertexID){
     V o;
     float2 v=float2(id==1?3:-1,id==2?3:-1);
     o.pos=float4(v,0,1);
     o.pos.y*=_ProjectionParams.x;
     o.dir=mul((float3x3)UNITY_MATRIX_I_V,float3(v.x/UNITY_MATRIX_P._m00,v.y/abs(UNITY_MATRIX_P._m11),-1));
     return o;
   }
   float3 coord(float3 p){return (p*float3(-1,1,1)-_Corner.xyz+.375)/48.;}
   float elevation(float3 p){return SAMPLE_TEXTURE2D_LOD(_Hill,sampler_Hill,(p.xz*float2(-1,1)+192.375)/384.,0).r;}
   float field(float3 p){
     float3 uv=coord(p);
     float nearValue=SAMPLE_TEXTURE3D_LOD(_Ground,sampler_Ground,uv,0).r-.5;
     float farValue=(elevation(p)-p.y)/1.5;
     return max(abs(uv.x-.5),max(abs(uv.y-.5),abs(uv.z-.5)))<.492?nearValue:farValue;
   }
   half4 frag(V i,out float depth:SV_Depth):SV_Target{
     float3 ray=normalize(i.dir),origin=_WorldSpaceCameraPos;
     float t=.09;
     if(_Corner.w>.5)t=max(.09,(distance(origin,_Mole.xyz)-.55)/max(.01,dot(ray,normalize(_Mole.xyz-origin))));
     float start=t;
     [loop]for(int k=0;k<110;k++){
       float d=field(origin+ray*t);
       if(d>=0||t>240)break;
       t+=max(.22,min(7.,-d*1.26));
     }
     if(t>240)discard;
     [unroll]for(int j=0;j<6;j++)t=max(start,t+(field(origin+ray*t)>0?-.32:.32)/exp2(j));
     float3 p=origin+ray*t;
     if(field(p)<-.15)discard;
     float4 clipPos=TransformWorldToHClip(p);
     depth=clipPos.z/clipPos.w;
     #if !UNITY_REVERSED_Z
       depth=depth*.5+.5;
     #endif
     float3 e=float3(.24,0,0);
     float3 n=normalize(float3(field(p-e)-field(p+e),field(p-e.yxz)-field(p+e.yxz),field(p-e.zyx)-field(p+e.zyx))+.00001);
     if(_Corner.w>.5&&t<=start+.015)n=-ray;
     float3 uv=coord(p-n*.24);
     float below=elevation(p)-p.y;
     int m=all(uv>.008)&&all(uv<.992)?(int)round(SAMPLE_TEXTURE3D_LOD(_Layer,sampler_Layer,uv,0).r*255):(below<.7?0:4);
     float3 color=m==0?float3(.48,.65,.23):m==1?float3(.58,.35,.21):m==2?float3(.74,.39,.23):
       m==3?float3(.95,.74,.35):m==4?float3(.43,.39,.44):m==5?float3(.99,.64,.25):
       m==6?float3(.27,.91,.99):float3(.64,.44,.28);
     float noise=frac(52.982*frac(dot(floor(p*19),float3(.06711,.00583,.011))));
     color*=.85+.23*noise+.075*sin(15*p.y+2.5*p.x-1.35*p.z+sin(p.z));
     float outdoor=saturate(1.-below*.52);
     float light=.4+.65*saturate(dot(n,normalize(float3(.5,.9,.35))));
     float distanceToMole=distance(p,_Mole.xyz);
     float lamp=1./(1.+.12*distanceToMole*distanceToMole);
     color*=lerp(.16+lamp*float3(1.35,1.16,.9),light,outdoor);
     if(m==6)color+=float3(.14,.48,.5);
     if(_Corner.w>.5)color+=.22;
     if(p.y< -30||_Mole.w>.35)color=lerp(color,float3(.04,.36,.55),.63);
     color*=1.-.45*saturate(1.-distanceToMole*1.3);
     return half4(lerp(color,float3(.58,.8,.89),smoothstep(35,200,t)),1);
   }
   ENDHLSL
  }
 }
}
