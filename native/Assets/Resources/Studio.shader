Shader "Playground/Studio"{
 Properties { [MainColor] _Tint("Tint", Color)=(1,1,1,1) }
 SubShader {
 Tags {"RenderPipeline"="UniversalPipeline"}
 Pass {
 Cull Off
 HLSLPROGRAM
 #pragma target 3.5
 #pragma vertex vert
 #pragma fragment frag
 #pragma multi_compile_local _ JOINTS PAINT
 #pragma multi_compile_instancing
 #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
 float4x4 _Bones[120];
 float4 _Tint;
 float _Style;
 TEXTURE2D_FLOAT(_Poses);
 float _Toon, _Plain, _Glow;
 struct A{float3 p:POSITION;float3 normal:NORMAL;float3 ids:TEXCOORD0;half4 color:COLOR;UNITY_VERTEX_INPUT_INSTANCE_ID};
 struct V{float4 p:SV_POSITION;float3 w:TEXCOORD0;float3 n:TEXCOORD1;half3 color:COLOR;};
 V vert(A i){
  UNITY_SETUP_INSTANCE_ID(i);
  V o;float3 p=i.p,n=i.normal;
  #if defined(JOINTS)
    float4x4 m=lerp(_Bones[(int)i.ids.x],_Bones[(int)i.ids.y],i.ids.z);
    p=mul(m,float4(p,1)).xyz;n=mul((float3x3)m,n);
  #elif defined(PAINT)
    int b=(int)i.ids.x;
    float4x4 m=transpose(float4x4(LOAD_TEXTURE2D(_Poses,int2(0,b)),LOAD_TEXTURE2D(_Poses,int2(1,b)),LOAD_TEXTURE2D(_Poses,int2(2,b)),LOAD_TEXTURE2D(_Poses,int2(3,b))));
    p=mul(m,float4(p,1)).xyz;n=mul((float3x3)m,n);
  #endif
  o.n=TransformObjectToWorldNormal(n);o.w=TransformObjectToWorld(p);
  o.p=TransformWorldToHClip(o.w);o.color=_Tint.rgb*lerp(i.color.rgb,1,_Plain);
  return o;
 }
 half4 frag(V i):SV_Target{
   float3 N=normalize(i.n),Vw=normalize(_WorldSpaceCameraPos-i.w),L=normalize(float3(-.52,.84,-.56));
   float l=dot(N,L),rim=saturate(dot(Vw,N));
   float3 lit=i.color*(.64+.42*saturate(l)+.06*N.y)+.12*pow(saturate(dot(N,normalize(Vw+L))),32)+.065*pow(1-rim,4);
   if(_Toon>.5)lit=lerp(float3(.19,.11,.11),i.color*(.74+.28*step(-.1,l)),smoothstep(.06,.135,rim));
   #if defined(PAINT)
   float grain=frac(52.982*frac(dot(i.p.xy,float2(.06711,.005837))))-.5;
   if(_Style<.5)lit=lit*float3(1.16,.96,.73)+pow(1-rim,4)*float3(.39,.17,.04);
   else if(_Style<1.5)lit=lerp(i.color,lit,.25);
   else if(_Style<2.5)lit*=1+.25*sin(38*i.w.y+2*sin(13*i.w.x));
   else if(_Style<3.5)lit=lerp(.05,i.color*(.74+.26*step(.15,l)),smoothstep(.06,.13,rim));
   else if(_Style<4.5)lit=dot(lit,float3(.21,.72,.07))*float3(1,.92,.72)*(.92+.08*sin(i.p.y*2));
   else if(_Style<5.5)lit+=.1*sin(48*i.w.x+12*sin(i.w.y*7));
   else if(_Style>6.5)lit*=.89+.11*sin(i.p.x*2)*cos(i.p.y*2);
   lit+=grain*.065;
   #endif
   return half4(lerp(lit,i.color,_Glow),1);
 }
 ENDHLSL
 }
 }
}
