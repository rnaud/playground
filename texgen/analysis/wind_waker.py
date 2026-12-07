#!/usr/bin/env python3
"""Inspect extracted GameCube BTI and BMD/BDL TEX1/MAT3 data. No game data is bundled.
Usage: python3 texgen/analysis/wind_waker.py EXTRACTED_RESOURCE_DIRECTORY OUTPUT_DIRECTORY
Requires Pillow. Extract selected archives with dtk first; see WIND_WAKER.md.
Format references: noclip's JUTTexture.ts, J3DLoader.ts and gx_texture.rs (linked in the study).
"""
import argparse, collections, hashlib, json, re, struct
from pathlib import Path
from PIL import Image, ImageDraw

U16 = lambda b, o: struct.unpack_from('>H', b, o)[0]
S16 = lambda b, o: struct.unpack_from('>h', b, o)[0]
U32 = lambda b, o: struct.unpack_from('>I', b, o)[0]
FORMATS = {0:'I4',1:'I8',2:'IA4',3:'IA8',4:'RGB565',5:'RGB5A3',6:'RGBA8',8:'C4',9:'C8',10:'C14X2',14:'CMPR'}
BLOCKS = {0:(8,8,32),1:(8,4,32),2:(8,4,32),3:(4,4,32),4:(4,4,32),5:(4,4,32),6:(4,4,64),8:(8,8,32),9:(8,4,32),10:(4,4,32),14:(8,8,32)}
CC = ['CPREV','APREV','C0','A0','C1','A1','C2','A2','TEXC','TEXA','RASC','RASA','ONE','HALF','KONST','ZERO']
def expand(v,n):
    # GX expands channel bits by replication, not rounded scaling.
    return {3: lambda: (v<<5)|(v<<2)|(v>>1), 4: lambda: v*17, 5: lambda: (v<<3)|(v>>2), 6: lambda: (v<<2)|(v>>4)}[n]()
def rgb565(v): return (expand(v>>11,5),expand((v>>5)&63,6),expand(v&31,5),255)
def rgb5a3(v):
    if v&0x8000:return (expand((v>>10)&31,5),expand((v>>5)&31,5),expand(v&31,5),255)
    return (expand((v>>8)&15,4),expand((v>>4)&15,4),expand(v&15,4),expand((v>>12)&7,3))
def palcolour(v,fmt):
    if fmt==0:return (v&255,)*3+(v>>8,)
    if fmt==1:return rgb565(v)
    if fmt==2:return rgb5a3(v)
    raise ValueError('Unknown palette format')
def decode_bti(b,off=0):
    if off+32>len(b):raise ValueError('Truncated BTI header')
    fmt=b[off]; w=U16(b,off+2);h=U16(b,off+4);data=U32(b,off+28)
    meta=dict(format=FORMATS.get(fmt,str(fmt)),width=w,height=h,mips=b[off+24],wrap=[b[off+6],b[off+7]],filters=[b[off+20],b[off+21]],palette_entries=U16(b,off+10),lod_bias=S16(b,off+26)/100)
    if not data:return None,{**meta,'external':True}
    if fmt not in BLOCKS or not 0<w<=4096 or not 0<h<=4096:raise ValueError('Unsupported texture header')
    bw,bh,bs=BLOCKS[fmt];at=off+data;size=((w+bw-1)//bw)*((h+bh-1)//bh)*bs
    if at+size>len(b):raise ValueError('Truncated texture data')
    palette=[]
    if fmt in (8,9,10):
        pp=off+U32(b,off+12);palette=[palcolour(U16(b,pp+i*2),b[off+9]) for i in range(meta['palette_entries'])]
    image=Image.new('RGBA',(w,h));px=image.load()
    def put(x,y,c):
        if x<w and y<h:px[x,y]=c
    for by in range(0,h,bh):
        for bx in range(0,w,bw):
            if fmt==14:
                for sy,sx in [(0,0),(0,4),(4,0),(4,4)]:
                    a,z=U16(b,at),U16(b,at+2);c0,c1=rgb565(a),rgb565(z)
                    if a>z:
                        table=[c0,c1,tuple((5*c0[k]+3*c1[k])>>3 for k in range(3))+(255,),tuple((3*c0[k]+5*c1[k])>>3 for k in range(3))+(255,)]
                    else:
                        mid=tuple((c0[k]+c1[k])//2 for k in range(3));table=[c0,c1,mid+(255,),mid+(0,)]
                    for y in range(4):
                        bits=b[at+4+y]
                        for x in range(4):put(bx+sx+x,by+sy+y,table[(bits>>(6-x*2))&3])
                    at+=8
                continue
            for y in range(bh):
                for x in range(bw):
                    i=y*bw+x
                    if fmt in (0,8):v=(b[at+i//2]>>(4 if i%2==0 else 0))&15
                    elif fmt in (1,2,9):v=b[at+i]
                    elif fmt!=6:v=U16(b,at+i*2)
                    if fmt==0:c=(v*17,)*4
                    elif fmt==1:c=(v,)*4
                    elif fmt==2:c=((v&15)*17,)*3+((v>>4)*17,)
                    elif fmt==3:c=(v&255,)*3+(v>>8,)
                    elif fmt==4:c=rgb565(v)
                    elif fmt==5:c=rgb5a3(v)
                    elif fmt==6:c=(b[at+i*2+1],b[at+32+i*2],b[at+33+i*2],b[at+i*2])
                    else:c=palette[v&0x3fff]
                    put(bx+x,by+y,c)
            at+=bs
    return image,meta

def strings(b,off):
    out=[]
    for i in range(U16(b,off)):
        p=off+U16(b,off+6+i*4);end=b.index(b'\0',p);out.append(b[p:end].decode('shift_jis',errors='replace'))
    return out

def model_chunks(b):
    at=32
    for _ in range(U32(b,12)):
        size=U32(b,at+4)
        if size<8 or at+size>len(b):raise ValueError('Invalid J3D chunk')
        yield b[at:at+4].decode('ascii'),b[at:at+size];at+=size

def materials(b,names):
    out=[];labels=strings(b,U32(b,20));table=U32(b,12);remap=U32(b,16);texno=U32(b,0x48);coords=U32(b,0x38);orders=U32(b,0x4c);stages=U32(b,0x5c)
    for i in range(U16(b,8)):
        p=table+U16(b,remap+i*2)*0x14c;ts=[];gens=[];tev=[]
        for j in range(8):
            n=U16(b,p+0x84+j*2)
            if n!=65535:
                index=U16(b,texno+n*2);ts.append(names[index] if index<len(names) else f'#{index}')
            n=S16(b,p+0x28+j*2)
            if n>=0:
                a=coords+n*4;source=b[a+1];gens.append(dict(type={0:'MTX3x4',1:'MTX2x4',10:'SRTG'}.get(b[a],str(b[a])),source={0:'POS',1:'NRM',19:'COLOR0',20:'COLOR1'}.get(source, f'TEX{source-4}' if 4<=source<=11 else str(source))))
        for j in range(16):
            n=S16(b,p+0xe4+j*2)
            if n<0:continue
            a=stages+n*20;order=orders+U16(b,p+0xbc+j*2)*4
            tev.append(dict(inputs=[CC[v] for v in b[a+1:a+5]],op=b[a+5],scale=b[a+7],output=b[a+9],coord=b[order],map=b[order+1]))
        out.append(dict(name=labels[i],textures=ts,texgens=gens,tev=tev))
    return out

def inspect(root,out):
    out.mkdir(parents=True,exist_ok=True);(out/'textures').mkdir(exist_ok=True)
    rows=[];models=[];errors=[];seen={};thumbs=[];group_seen=set()
    def texture(b,off,name,source):
        im,meta=decode_bti(b,off);row=dict(source=source,name=name,**meta)
        if im:
            digest=hashlib.sha256(im.tobytes()).hexdigest();row['pixels_sha256']=digest
            if digest not in seen:
                filename=f'{len(seen):03d}_'+re.sub('[^A-Za-z0-9_.-]','_',name)+'.png';seen[digest]='textures/'+filename;im.save(out/seen[digest])
            group_key=(source.split('/')[0],digest)
            if group_key not in group_seen:
                group_seen.add(group_key);thumbs.append((im.copy(),source,name,meta))
            row['png']=seen[digest]
            colours=im.getcolors(im.width*im.height);row['unique_rgba']=len(colours)
            row['mean_rgb']=[round(sum(count*c[k] for count,c in colours)/(im.width*im.height),2) for k in range(3)]
            if 'toon' in name.lower():
                row['middle_row_red']=[im.getpixel((x,im.height//2))[0] for x in range(im.width)]
        rows.append(row)
    for path in sorted(root.rglob('*')):
        if path.suffix.lower() not in ('.bti','.bdl','.bmd'):continue
        source=path.relative_to(root).as_posix();b=path.read_bytes()
        try:
            if path.suffix.lower()=='.bti':texture(b,0,path.stem,source);continue
            chunks=dict(model_chunks(b));names=[]
            if 'TEX1' in chunks:
                chunk=chunks['TEX1'];names=strings(chunk,U32(chunk,16));offset=U32(chunk,12)
                for i,name in enumerate(names):texture(chunk,offset+i*32,name,source)
            if 'MAT3' in chunks:models.append(dict(source=source,materials=materials(chunks['MAT3'],names)))
        except (ValueError,IndexError,struct.error) as e:errors.append(dict(source=source,error=str(e)))
    report=dict(scope='System, Always, Link and Outset Room44; base mip decoded, all mip counts recorded',textures=rows,models=models,errors=errors,summary=dict(texture_bindings=len(rows),unique_images=len(seen),external_bindings=sum(bool(r.get('external')) for r in rows),formats=dict(collections.Counter(r['format'] for r in rows)),sizes=dict(collections.Counter(f"{r['width']}x{r['height']}" for r in rows))))
    (out/'report.json').write_text(json.dumps(report,indent=2))
    # Contact sheets remain in the supplied local output directory, never the site.
    for group in ['System','Always','Link','Room44']:
        picked=[x for x in thumbs if x[1].startswith(group+'/')];cols=6;cw=160;ch=188
        if not picked:continue
        sheet=Image.new('RGB',(cols*cw,((len(picked)+cols-1)//cols)*ch),'#17232c');d=ImageDraw.Draw(sheet)
        for i,(im,src,name,meta) in enumerate(picked):
            x=(i%cols)*cw;y=(i//cols)*ch
            preview=im.copy();preview.thumbnail((144,144),Image.Resampling.NEAREST)
            # Composite alpha over grey so intensity-ramp opacity stays visible.
            tile=Image.new('RGBA',preview.size,'#89949b');tile.alpha_composite(preview);sheet.paste(tile.convert('RGB'),(x+(cw-preview.width)//2,y+4))
            d.text((x+6,y+150),name[:24],fill='white');d.text((x+6,y+166),f"{meta['width']}x{meta['height']} {meta['format']}",fill='#adc4ce')
        sheet.save(out/f'{group}-sheet.png')
    print(json.dumps(report['summary'],indent=2));print('Errors:',len(errors));return report

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('resources',type=Path);p.add_argument('output',type=Path);a=p.parse_args();inspect(a.resources,a.output)
