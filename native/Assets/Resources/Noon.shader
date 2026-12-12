Shader "Playground/Noon" {
 SubShader {
  Tags { "RenderPipeline"="UniversalPipeline" "Queue"="Geometry" }
  Pass {
   Cull Off ZWrite On
   HLSLPROGRAM
   #pragma target 4.5
   #pragma vertex vert
   #pragma fragment frag
   #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
   StructuredBuffer<uint4> _Cloud;
   StructuredBuffer<float4> _Pose;
   float4 _Eye,_Frame,_Mood;
   struct V {float4 pos:SV_POSITION;float2 local:TEXCOORD0;half4 color:COLOR;};
   float2 unpackPair(uint a){return float2(f16tof32(a&65535u),f16tof32(a>>16));}
   V vert(uint vertex:SV_VertexID){
     V o=(V)0;
     uint index=vertex/6,corner=vertex%6;
     uint4 a=_Cloud[index*2],b=_Cloud[index*2+1];
     uint info=b.w,obj=info&255u,beam=(info>>28)&3u;
     if(beam>0&&((uint)_Mood.w&(1u<<(beam-1)))!=0){o.pos.w=1;return o;}
     float3 p=asfloat(a.xyz);
     float3 right=float3(_Frame.x,0,-_Frame.y);
     float3 up=float3(-.5*_Frame.y,.8660254,-.5*_Frame.x);
     float3 back=cross(right,up);
     float3 ax=right,ay=up;
     if(obj>0){
       uint k=obj*3;
       float4 r=_Pose[k],s=_Pose[k+1],t=_Pose[k+2];
       float3x3 m=float3x3(r.xyz,s.xyz,t.xyz);
       p=mul(m,p)+float3(r.w,s.w,t.w);
       ax=mul(right,m);ay=mul(up,m);
     }
     float sway=(info>>20)&15u;
     float wind=sin(_Mood.x*.9+p.x*.31+p.z*.23)+.35*sin(_Mood.x*1.7+p.z*.5);
     p.xz+=wind*sway*float2(.011,.007);
     if((info&(1u<<25))!=0)p.y+=sin(_Mood.x*.45+(p.x+p.z)*.021)*.35;
     float3 delta=p-_Eye.xyz;
     float2 center=float2(dot(delta,right),dot(delta,up));
     if(any(abs(center)>_Frame.zw+4)){o.pos.w=1;return o;}
     float2 h=unpackPair(b.x),i=unpackPair(b.y),j=unpackPair(b.z);
     float3x3 cov=float3x3(h.x,h.y,i.x,h.y,i.y,j.x,i.x,j.x,j.y);
     // Project the 3D covariance into the camera basis. A triangular
     // factor gives the same ellipse without a per-vertex eigensolve.
     float footprint=.3*pow(2*_Frame.w/_ScreenParams.y,2);
     float xx=dot(ax,mul(cov,ax))+footprint;
     float yy=dot(ay,mul(cov,ay))+footprint;
     float xy=dot(ax,mul(cov,ay));
     float l=sqrt(max(1e-9,xx)),m21=xy/l,l2=sqrt(max(1e-9,yy-m21*m21));
     o.local=2*float2(corner==1||corner==2||corner==4?1:-1,corner==2||corner>=4?1:-1);
     float2 xyPos=center+1.41421356*float2(o.local.x*l,o.local.x*m21+o.local.y*l2);
     float depth=.5-dot(delta,back)/400;
     #if UNITY_REVERSED_Z
       depth=1-depth;
     #endif
     o.pos=float4(xyPos/_Frame.zw,depth,1);
     o.pos.y*=_ProjectionParams.x;
     float4 col=float4(a.w&255u,(a.w>>8)&255u,(a.w>>16)&255u,a.w>>24)/255.;
     if((info&(1u<<26))!=0)col.rgb=lerp(col.rgb,float3(1,.84,.42),_Mood.y*.9);
     if((info&(1u<<31))!=0)col.a*=_Mood.y;
     if((info&(1u<<27))!=0)col.rgb*=.97+.05*sin(_Mood.x*.5+p.x*.7-p.z*.45);
     if((info&(1u<<24))==0)col.rgb=lerp(col.rgb,col.rgb*float3(1,.74,.88)+float3(.05,0,.08),_Mood.z*.8);
     o.color=col;
     return o;
   }
   half4 frag(V i):SV_Target{
     float weight=exp(-dot(i.local,i.local))*i.color.a;
     clip(weight-.085);
     return half4(i.color.rgb*(.9+.1*weight),1);
   }
   ENDHLSL
  }
 }
}
