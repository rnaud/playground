Shader "Playground/Wings" {
SubShader {
 Tags { "RenderPipeline"="UniversalPipeline" "Queue"="Transparent" }
 Pass {
  Cull Off ZWrite Off ZTest Always
  Blend SrcAlpha OneMinusSrcAlpha
  HLSLPROGRAM
  #pragma target 4.5
  #pragma vertex vert
  #pragma fragment frag
  #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
  StructuredBuffer<float4> Birds;
  float TimeNow, Aspect;
  sampler2D _Sky;
  struct V {float2 uv:TEXCOORD0; float4 pos:SV_POSITION; half4 color:COLOR; };
  V vert(uint vid:SV_VertexID){
    V o;
    if(vid<3){
      o.uv=float2(vid==1?2.:0.,vid==2?2.:0.);
      o.pos=float4(o.uv*2.-1.,0,1);
      o.pos.y*=_ProjectionParams.x;
      o.color=0;
      return o;
    }
    o.uv=-1;
    vid-=3;
    uint id=vid/6;
    float4 b=Birds[id];
    float seed=frac(id*.61803);
    float2 dir=normalize(b.zw*float2(1,Aspect)+float2(.00001,0));
    float2 perp=float2(-dir.y,dir.x);
    float flap=sin(TimeNow*(11.+seed*7.)+id*13.28);
    uint k=vid%3;
    float side=vid%6<3?-1.:1.;
    float2 wing=k==0?dir*.48:k==1?-dir*.42:perp*side*(.55+.42*flap)-dir*.36;
    float2 uv=b.xy+wing*(.0022+.004*seed*seed)/float2(1,Aspect);
    o.pos=float4(uv*2.-1.,0,1);
    o.pos.y*=_ProjectionParams.x;
    o.color=half4(.13,.095,.18,.42+seed*.48);
    return o;
  }
  half4 frag(V i):SV_Target{
    if(i.uv.x<0)return i.color;
    float2 d=(i.uv-float2(.73,.342))*float2(1,Aspect);
    float r=.058*min(1.,Aspect);
    return lerp(tex2D(_Sky,i.uv),half4(1,.953,.745,1),1.-smoothstep(.96*r,r,length(d)));
  }
  ENDHLSL
 }
}
}
