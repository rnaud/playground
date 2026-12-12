Shader "Playground/Tunnels" {
 SubShader {
  Tags { "RenderPipeline"="UniversalPipeline" "Queue"="Geometry+10" }
  Pass {
   Cull Off ZWrite On
   HLSLPROGRAM
   #pragma target 3.5
   #pragma vertex vert
   #pragma fragment frag
   #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
   sampler3D _Ground;
   float4 _Light;
   struct V {float4 pos:SV_POSITION;float3 dir:TEXCOORD0;};
   V vert(uint id:SV_VertexID){
     V o;
     float2 v=float2(id==1?3:-1,id==2?3:-1);
     o.pos=float4(v,0,1);
     o.pos.y*=_ProjectionParams.x;
     o.dir=mul((float3x3)UNITY_MATRIX_I_V,float3(v.x/UNITY_MATRIX_P._m00,v.y/abs(UNITY_MATRIX_P._m11),-1));
     return o;
   }
   // MeshGame mirrors world X. The CPU and texture both use X-major rows.
   float3 coord(float3 p){return (p*float3(-2,2,2)+float3(80.5,40.5,40.5))/float3(160,48,80);}
   float density(float3 p){return tex3Dlod(_Ground,float4(coord(p),0)).r;}
   float3 stone(int m){
     if(m==2)return float3(.66,.32,.16);
     if(m==3)return float3(.58,.51,.39);
     if(m==4)return float3(.32,.34,.40);
     if(m==5)return float3(.64,.25,.12);
     if(m==6)return float3(.59,.58,.54);
     if(m==7)return float3(.45,.34,.18);
     if(m==8)return float3(.14,.27,.32);
     return float3(.51,.33,.20);
   }
   half4 frag(V i,out float depth:SV_Depth):SV_Target{
     float3 ray=normalize(i.dir),origin=_WorldSpaceCameraPos;
     float t=.12;
     [loop]for(int k=0;k<96;k++){
       float d=density(origin+ray*t);
       if(d>=.5)break;
       t+=.2;
     }
     if(t>19.2)discard;
     [unroll]for(int j=0;j<5;j++)t+=density(origin+ray*t)>.5?-.1/exp2(j):.1/exp2(j);
     float3 p=origin+ray*t;
     float4 clipPos=TransformWorldToHClip(p);
     depth=clipPos.z/clipPos.w;
     #if !UNITY_REVERSED_Z
       depth=depth*.5+.5;
     #endif
     float3 e=float3(.17,0,0);
     float3 n=normalize(float3(density(p-e)-density(p+e),density(p-e.yxz)-density(p+e.yxz),density(p-e.zyx)-density(p+e.zyx))+.00001);
     int mat=(int)round(tex3Dlod(_Ground,float4(coord(p-n*.19),0)).g*255/16);
     float3 color=stone(mat);
     float3 grain=floor(p*28);
     float variation=frac(52.982*frac(dot(grain,float3(.06711,.00583,.011))));
     color*=.8+.24*variation+.08*sin(p.y*42+p.x*3);
     if(mat==5){
       float row=floor(p.y*5);
       float col=abs(n.x)>.6?p.z:p.x;
       color*=frac(p.y*5)<.07||frac(col*2+row*.5)<.035?.58:1;
     }
     float3 view=TransformWorldToView(p);
     float beam=smoothstep(.53,.99,-view.z/t);
     float light=.18+(.18+beam)*(.25+.75*saturate(dot(-ray,n)))*_Light.y/(1+.06*t*t);
     color*=light*float3(1,.91,.78);
     if(min(p.y,origin.y)<_Light.x)color=lerp(color,float3(.04,.35,.49),.52);
     return half4(color,1);
   }
   ENDHLSL
  }
 }
}
