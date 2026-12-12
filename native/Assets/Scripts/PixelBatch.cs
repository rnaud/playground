using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using Unity.Burst;
using Unity.Collections;
using Unity.Jobs;
using UnityEngine;
using static Unity.Mathematics.math;

// raster.js sends 16 floats per primitive. Texture storage is already in the
// right format for Burst to write directly, without JS readbacks per pixel.
public sealed class PixelBatch : IDisposable
{
    public const int Bytes=2048+16384*64;
    readonly float[] staging=new float[16384*16];
    readonly float[] lights=new float[255];
    readonly Vector4[] positions=new Vector4[32],colors=new Vector4[32];
    NativeArray<float> commands;
    NativeArray<uint> art,normals,tiles,unusedMap;
    NativeArray<int> sheets;
    NativeArray<float> field;
    Texture2D normal;
    public Material Light {get;private set;}

    public PixelBatch(bool paris)
    {
        commands=new NativeArray<float>(staging.Length,Allocator.Persistent);
        tiles=new NativeArray<uint>(paris?1:70*96*96,Allocator.Persistent);
        field=new NativeArray<float>(paris?1:96*96,Allocator.Persistent);
        if(paris)Load();
        else{
            unusedMap=new NativeArray<uint>(1,Allocator.Persistent);
            art=new NativeArray<uint>(1,Allocator.Persistent);
            normals=new NativeArray<uint>(1,Allocator.Persistent);
            sheets=new NativeArray<int>(1,Allocator.Persistent);
        }
    }
    void Load()
    {
        var pack=Resources.Load<TextAsset>("Bundles/ParisArt");
        using var reader=new BinaryReader(new MemoryStream(pack.bytes));
        var image=new Texture2D(2,2,TextureFormat.RGBA32,false,true);
        var pixels=new List<uint>();var maps=new List<uint>();
        var offsets=new List<int>();
        try{
            while(reader.BaseStream.Position<reader.BaseStream.Length){
                int size=reader.ReadInt32(),map=reader.ReadInt32(),glow=reader.ReadInt32();
                if(!image.LoadImage(reader.ReadBytes(size)))throw new InvalidDataException("Paris art");
                int w=image.width,h=image.height;
                offsets.Add(pixels.Count);offsets.Add(w);offsets.Add(h);
                Append(image,pixels);
                if(map>0){
                    if(!image.LoadImage(reader.ReadBytes(map))||image.width!=w||image.height!=h)
                        throw new InvalidDataException("Paris normal map");
                    Append(image,maps);
                }else for(int i=0;i<w*h;i++)maps.Add(glow!=0?0xff808080u:0xffff8080u);
            }
            art=new NativeArray<uint>(pixels.ToArray(),Allocator.Persistent);
            normals=new NativeArray<uint>(maps.ToArray(),Allocator.Persistent);
            sheets=new NativeArray<int>(offsets.ToArray(),Allocator.Persistent);
        }finally{
            if(Application.isPlaying)UnityEngine.Object.Destroy(image);else UnityEngine.Object.DestroyImmediate(image);
            Resources.UnloadAsset(pack);
        }
        normal=new Texture2D(480,270,TextureFormat.RGBA32,false,true){filterMode=FilterMode.Point};
        Light=new Material(Resources.Load<Shader>("Paris"));
        Light.SetTexture("_Normals",normal);
    }
    static void Append(Texture2D image,List<uint> target)
    {
        int w=image.width,h=image.height;
        var pixels=image.GetPixels32();
        var words=MemoryMarshal.Cast<Color32,uint>(pixels.AsSpan());
        for(int j=h-1;j>=0;j--)for(int x=0;x<w;x++)target.Add(words[j*w+x]);
    }
    public void Draw(IntPtr packet,Texture2D texture)
    {
        int count=Marshal.ReadInt32(packet,2044);
        if(count==0)return;
        if(count<0||count>staging.Length||count%16!=0)throw new InvalidDataException("Invalid drawing batch");
        Marshal.Copy(packet+2048,staging,0,count);
        NativeArray<float>.Copy(staging,commands,count);
        if(normal){
            Marshal.Copy(packet+1024,lights,0,lights.Length);
            Light.SetVector("_Ambient",new Vector4(lights[0],lights[1],lights[2],lights[3]));
            Light.SetVector("_Sun",new Vector4(lights[4],lights[5],lights[6],lights[7]));
            Light.SetVector("_Direction",new Vector4(lights[8],lights[9],lights[10],0));
            for(int k=0;k<(int)lights[7];k++){
                int i=12+k*7;
                positions[k]=new Vector4(lights[i],lights[i+1],lights[i+2],lights[i+3]);
                colors[k]=new Vector4(lights[i+4],lights[i+5],lights[i+6],0);
            }
            Light.SetVectorArray("_Positions",positions);Light.SetVectorArray("_Colors",colors);
        }
        new Raster{w=texture.width,h=texture.height,ops=commands,count=count,art=art,normals=normals,
            sheets=sheets,tiles=tiles,field=field,pixels=texture.GetRawTextureData<uint>(),
            map=normal?normal.GetRawTextureData<uint>():unusedMap,
            paris=normal!=null}.Run();
        texture.Apply(false);
        if(normal)normal.Apply(false);
    }
    public void Dispose()
    {
        commands.Dispose();tiles.Dispose();field.Dispose();art.Dispose();normals.Dispose();sheets.Dispose();
        if(unusedMap.IsCreated)unusedMap.Dispose();
        if(normal){
            if(Application.isPlaying){UnityEngine.Object.Destroy(normal);UnityEngine.Object.Destroy(Light);}
            else {UnityEngine.Object.DestroyImmediate(normal);UnityEngine.Object.DestroyImmediate(Light);}
        }
    }

    [BurstCompile(CompileSynchronously=true)]
    struct Raster : IJob
    {
        public int w,h,count;
        public bool paris;
        [ReadOnly] public NativeArray<float> ops;
        [ReadOnly] public NativeArray<uint> art,normals;
        [ReadOnly] public NativeArray<int> sheets;
        public NativeArray<uint> pixels,map,tiles;
        public NativeArray<float> field;
        static uint Mix(uint dst,uint src,float alpha)
        {
            if(alpha>=1)return src|0xff000000u;
            uint a=(uint)(saturate(alpha)*256),b=256-a;
            return 0xff000000u|((((dst&0xff00ff)*b+(src&0xff00ff)*a)>>8)&0xff00ff)
                |((((dst&0xff00)*b+(src&0xff00)*a)>>8)&0xff00);
        }
        public void Execute()
        {
            int tx=0,ty=0,slot=0,ox=0,oy=0;
            for(int i=0;i<count;i+=16){
                int op=(int)ops[i],x=(int)round(ops[i+1]),y=(int)round(ops[i+2]);
                int a=(int)round(ops[i+3]),b=(int)round(ops[i+4]);
                if(op==8){ox=x;oy=y;continue;}
                if(op>=10){Sprite(i,op-10);continue;}
                if(op==3){
                    tx=x;ty=y;slot=a*9216;
                    for(int j=0;j<9216;j++)field[j]=9999;
                }else if(op==4){
                    for(int v=max(0,y-58);v<min(96,y+58);v++)
                        for(int u=max(0,x-58);u<min(96,x+58);u++){
                            int k=v*96+u;field[k]=min(field[k],(u-x)*(u-x)+(v-y)*(v-y));
                        }
                }else if(op==5) {
                    // Store chamber distance separately from squared tunnel distance.
                    for(int j=0;j<9216;j++){
                        float dx=(j%96-x)/(float)a,dy=(j/96-y)/(float)b;
                        float d=(sqrt(dx*dx+dy*dy)-1)*b;
                        float old=field[j]<0?-field[j]-128:sqrt(field[j])-21;
                        field[j]=-(min(d,old)+128);
                    }
                }else if(op==6)Bake(tx,ty,slot);
                else if(op==7){
                    for(int v=max(0,-y);v<min(96,h-y);v++)
                        for(int u=max(0,-x);u<min(96,w-x);u++)
                            pixels[(y+v)*w+x+u]=tiles[a*9216+v*96+u];
                }else{
                    x+=ox;y+=oy;
                    uint color=(uint)ops[i+5];float alpha=ops[i+6];
                    for(int v=max(0,y);v<min(h,y+b);v++)
                        for(int u=max(0,x);u<min(w,x+a);u++){
                            int k=v*w+u;
                            if(op==2){
                                float dx=u+.5f-ops[i+7]-ox,dy=v+.5f-ops[i+8]-oy;
                                float t=saturate((sqrt(dx*dx+dy*dy)-ops[i+9])/(ops[i+10]-ops[i+9]));
                                float mid=ops[i+11];
                                alpha=t<=mid?lerp(ops[i+6],ops[i+12],t/mid):lerp(ops[i+12],ops[i+13],(t-mid)/(1-mid));
                            }
                            pixels[k]=Mix(pixels[k],color,alpha);
                            if(paris&&ops[i+7]!=0)map[k]=Mix(map[k],0xff808080u,alpha);
                            else if(paris&&x==0&&y==0&&a==w&&b==h)map[k]=0xffff8080;
                        }
                }
            }
        }
        void Sprite(int i,int id)
        {
            float x=ops[i+1],y=ops[i+2],dx=ops[i+3],dy=ops[i+4];
            if(dx==0||dy==0)return;
            int variant=(int)ops[i+5],sx=(int)ops[i+7],sy=(int)ops[i+8],sw=(int)ops[i+9],sh=(int)ops[i+10];
            float c=cos(ops[i+11]),s=sin(ops[i+11]),ax=dx*c,ay=dx*s,bx=-dy*s,by=dy*c;
            int left=max(0,max((int)ops[i+12],(int)floor(x+min(0,ax)+min(0,bx))));
            int right=min(w,min((int)ops[i+14],(int)ceil(x+max(0,ax)+max(0,bx))));
            int top=max(0,max((int)ops[i+13],(int)floor(y+min(0,ay)+min(0,by))));
            int bottom=min(h,min((int)ops[i+15],(int)ceil(y+max(0,ay)+max(0,by))));
            int start=sheets[3*id],width=sheets[3*id+1],height=sheets[3*id+2];
            // Inverse mapping covers every pixel once, including rotated effects.
            for(int v=top;v<bottom;v++)for(int u=left;u<right;u++){
                float rx=u+.5f-x,ry=v+.5f-y;
                float fx=(rx*c+ry*s)/dx,fy=(ry*c-rx*s)/dy;
                if(fx<0||fy<0||fx>=1||fy>=1)continue;
                int px=sx+(int)(fx*sw),py=sy+(int)(fy*sh);
                if((uint)px>=width||(uint)py>=height)continue;
                int from=start+py*width+px,k=v*w+u;
                uint color=art[from],n=normals[from];
                if((color>>24)==0)continue;
                float alpha=(color>>24)*(1f/255)*ops[i+6];
                if(variant==1)color=0xffffffff;
                if(variant==2)color=Mix(color,0xff100e14,.72f);
                pixels[k]=Mix(pixels[k],color,alpha);
                if(variant!=1)map[k]=Mix(map[k],dx*dy<0?n^255:n,alpha);
            }
        }

        // Same tile coordinates, signed distance field, material boundaries and
        // palette as pebblepaws/cave.js. Only dirty tiles reach this pass.
        static readonly uint[] rock={
            0x100e1b,0x242138,0x3a2c43,0x643a48,0x89464a,0xba644e,0xed8c59,0xffd18a,
            0x0a1223,0x152844,0x1e3856,0x284e75,0x306593,0x458bb8,0x70ccd7,0xc5fdfa,
            0x0d1121,0x1b2040,0x292e52,0x44385c,0x684871,0x99608a,0xe08bff,0xffcfeb,
            0x151021,0x251d36,0x403039,0x62484a,0x947050,0xba9559,0xecbf74,0xfff1ac,
            0x0c121e,0x152536,0x203b4b,0x27545c,0x357573,0x54a084,0x8edba7,0xffedb5};
        static readonly uint[] moss={0x244841,0x337354,0x539650,0x83b85a};
        static readonly uint[] wall={0x130f1d,0x191421,0x1e1724,0x221926,0x281d29};
        static float Hash(int a,int b){
            uint n=unchecked((uint)(a*374761393+b*668265263));
            n=unchecked((n^(n>>13))*1274126177u);
            return (n^(n>>16))*(1f/4294967296f);
        }
        static float Noise(float a,float b,int scale){
            a/=scale;b/=scale;
            int x=(int)floor(a),y=(int)floor(b);
            return lerp(lerp(Hash(x,y),Hash(x+1,y),a-x),lerp(Hash(x,y+1),Hash(x+1,y+1),a-x),b-y);
        }
        void Bake(int x,int y,int slot){
            for(int i=0;i<96;i++){
                int a=x+i;
                float ceiling=round(-83+12*sin(a*.032f-1)+6*sin(a*.068f)+4*cos(a*.12f)+12*sin(a*.014f));
                float sod=round(Noise(a,1,4)*3);
                for(int j=0;j<96;j++){
                    int b=y+j,k=j*96+i;
                    float cut=field[k]<0?-field[k]-128:sqrt(field[k])-21;
                    float d=min(cut,max(b,ceiling-b));
                    int z=b<800?0:b<2000?1:b<4000?2:b<8000?3:4,p=z*8;
                    uint c=0x040409;
                    if(d<38){
                        float n=Noise(a,b,5),f=Noise(a+99,b,13),chip=Hash(a,b);
                        bool grass=b>=-3&&b<6&&cut>b+1;
                        d+=grass?sod-1:(n-.5f)*5+(f-.5f)*5+(chip-.5f)*1.25f;
                        if(grass&&d>=0&&d<3+chip)c=moss[clamp((int)floor(3.2f-d+chip*1.4f),0,3)];
                        else if(d<0){
                            float shade=Noise(a+3,b-8,24)+f*.45f+n*.26f;
                            c=chip>.985f&&n>.65f?rock[p+2]:wall[clamp((int)(shade*3.4f),0,4)];
                        }else if(d<1.35f+n)c=rock[p+5+min(2,(int)(f*1.8f+chip*1.25f))];
                        else if(d<15+(n-.5f)*6){
                            int band=clamp((int)floor(5.5f-d*.33f+2.2f*(f-.5f)+n-.5f),1,5);
                            if(b>15&&band>2){
                                float m=Noise(a*1.4f,b,35);
                                int material=m<.36f?0:m>.79f?1:z==4?2:4-z;
                                if(material==1)band--;
                                if(material==2&&chip>.6f)band++;
                            }
                            if(abs(Noise(a+9,b,7)-.46f)<.03f&&chip>.12f)band+=d<8?2:1;
                            c=rock[p+min(7,band)];
                        }else{
                            float grain=Hash((int)floor(a/3f),(int)floor(b/3f));
                            if(grain>.74f+(d-15)*.009f&&n>.27f&&chip>.1f)
                                c=rock[p+max(0,(int)floor((grain-.71f)*18-(d-16)*.09f))];
                        }
                    }
                    tiles[slot+k]=0xff000000u|(c>>16)|(c&65280)|((c&255)<<16);
                }
            }
        }
    }
}
