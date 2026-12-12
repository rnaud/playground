Shader "Playground/Paris" {
Properties { [PerRendererData] _MainTex("Albedo",2D)="white" {} _Normals("Normals",2D)="gray" {} }
SubShader {
 Tags { "Queue"="Transparent" "RenderPipeline"="UniversalPipeline" }
 Pass {
  Cull Off ZWrite Off ZTest [unity_GUIZTestMode]
  HLSLPROGRAM
  #pragma target 3.5
  #pragma vertex vert
  #pragma fragment frag
  #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
  struct V {float4 pos:SV_POSITION;float2 uv:TEXCOORD0;};
  V vert(float3 p:POSITION,float2 uv:TEXCOORD0) {
    V o; o.pos=TransformObjectToHClip(p);o.uv=uv;return o;
  }
  sampler2D _MainTex, _Normals;
  float4 _Ambient,_Sun,_Direction,_Positions[32],_Colors[32];
  half4 frag(V i):SV_Target {
    float3 albedo=tex2D(_MainTex,i.uv).rgb;
    float3 normal=tex2D(_Normals,i.uv).rgb*2-1;
    if(dot(normal,normal)<.16||_Ambient.w==0)return half4(albedo,1);
    normal=normalize(normal);
    float3 light=_Ambient.rgb+_Sun.rgb*saturate(dot(normal,_Direction.xyz));
    float2 pixel=floor(i.uv*float2(480,270))+.5;
    [loop] for(int j=0;j<(int)_Sun.w;j++){
      float4 pos=_Positions[j];
      float3 d=float3(pos.x-pixel.x,pixel.y-pos.y,pos.z);
      float k=saturate(1-length(d.xy)/pos.w);
      light+=_Colors[j].rgb*k*k*(.25+.75*saturate(dot(normal,normalize(d))));
    }
    light=floor(light*_Ambient.w+.5)/_Ambient.w;
    return half4(albedo*light,1);
  }
  ENDHLSL
 }
}
}
