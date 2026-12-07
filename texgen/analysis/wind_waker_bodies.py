#!/usr/bin/env python3
"""Inspect neutral-pose Wind Waker body geometry from a locally extracted BMD/BDL.
No game data is bundled. Supports the rigid and weighted triangle/quad/strip/fan
paths used by the six inspected bodies, with unit joint scales. Format reference:
https://github.com/magcius/noclip.website/blob/2cebac2a5d1d7c44535397a14f51e764ca823767/src/Common/JSYSTEM/J3D/J3DLoader.ts
Output contains measurements only. Shapes are rendered with their neutral JNT1
transforms, not BCK animation. Detached heads/props are not attached automatically.
"""
import struct,math,json,sys
from pathlib import Path
from wind_waker import model_chunks,strings,U16,U32,S16
F=lambda b,o:struct.unpack_from('>f',b,o)[0]
def eye():return [[int(i==j) for j in range(4)] for i in range(4)]
def mul(a,b):return [[sum(a[i][k]*b[k][j] for k in range(4)) for j in range(4)] for i in range(4)]
def point(m,p):return [sum(m[i][j]*p[j] for j in range(3))+m[i][3] for i in range(3)]
def parse(path):
 c=dict(model_chunks(Path(path).read_bytes()));b=c['JNT1'];names=strings(b,U32(b,20));joints=[];locals=[]
 for i,n in enumerate(names):
  a=U32(b,12)+U16(b,U32(b,16)+i*2)*64;scale=[F(b,a+4+k*4) for k in range(3)];r=[S16(b,a+16+k*2)/32767*math.pi for k in range(3)];t=[F(b,a+24+k*4) for k in range(3)];m=eye()
  for axis in range(3):
   q=eye();x=(axis+1)%3;y=(axis+2)%3;q[x][x]=q[y][y]=math.cos(r[axis]);q[x][y]=-math.sin(r[axis]);q[y][x]=math.sin(r[axis]);m=mul(q,m)
  for row in range(3):
   for col in range(3):m[row][col]*=scale[col]
   m[row][3]=t[row]
  
  if max(abs(v-1) for v in scale)>.0001:raise ValueError('Non-unit scale requires J3D segment scale compensation; unsupported by this study decoder')
  locals.append(m);joints.append(dict(name=n,parent=-1,scale=scale,translation=t))
 b=c['INF1'];at=U32(b,20);stack=[-1];last=-1;material=0;shape_material={}
 while True:
  typ,val=U16(b,at),U16(b,at+2);at+=4
  if typ==0:break
  if typ==1:stack.append(last)
  elif typ==2:stack.pop()
  elif typ==16:joints[val]['parent']=stack[-1];last=val
  elif typ==17:material=val
  elif typ==18:shape_material[val]=material
 world=[]
 for i,j in enumerate(joints):
  m=mul(world[j['parent']],locals[i]) if j['parent']>=0 else locals[i];world.append(m);j['position']=point(m,[0,0,0])
 b=c['EVP1'];env=[];offset=0;ids=U32(b,16);weights=U32(b,20);binds=U32(b,24)
 for i in range(U16(b,8)):
  es=[]
  for k in range(b[U32(b,12)+i]):
   idx=U16(b,ids+offset*2);w=F(b,weights+offset*4);offset+=1;ib=[ [F(b,binds+idx*48+row*16+col*4) for col in range(4)] for row in range(3)]+[[0,0,0,1]];es.append((idx,w,mul(world[idx],ib)))
  env.append(es)
 b=c['DRW1'];draw=[];bones=[]
 for i in range(U16(b,8)):
  typ=b[U32(b,12)+i];idx=U16(b,U32(b,16)+i*2)
  if typ==0:draw.append(world[idx]);bones.append([idx])
  else:draw.append([[sum(w*m[r][s] for j,w,m in env[idx]) for s in range(4)] for r in range(4)]);bones.append([j for j,w,m in env[idx]])
 b=c['VTX1'];at=U32(b,8);fmt={};arrays={a:U32(b,12+i*4) for i,a in enumerate([9,10,25,11,12,13,14,15,16,17,18,19,20])}
 while U32(b,at)!=255:fmt[U32(b,at)]=(U32(b,at+4),U32(b,at+8),b[at+12]);at+=16
 def pos(idx):
  cnt,typ,shift=fmt[9];size=[1,1,2,2,4][typ];n=cnt+2;start=arrays[9]+idx*n*size;return list(struct.unpack_from('>'+str(n)+['B','b','H','h','f'][typ],b,start))[:3] if typ==4 else [v/2**shift for v in struct.unpack_from('>'+str(n)+['B','b','H','h','f'][typ],b,start)][:3]
 s=c['SHP1'];triangles=[];vertices=[]
 for si in range(U16(s,8)):
  a=U32(s,12)+si*40;ng=U16(s,a+2);decl=U32(s,24)+U16(s,a+4);md=U16(s,a+6);dd=U16(s,a+8);attrs=[];table=[None]*10
  while U32(s,decl)!=255:attrs.append((U32(s,decl),U32(s,decl+4)));decl+=8
  for gi in range(ng):
   ma=U32(s,36)+(md+gi)*8;count=U16(s,ma+2);start=U32(s,ma+4)
   for k in range(count):
    ix=U16(s,U32(s,28)+(start+k)*2)
    if ix!=65535:table[k]=ix
   da=U32(s,40)+(dd+gi)*8;size=U32(s,da);at=U32(s,32)+U32(s,da+4);end=at+size
   while at<end:
    op=s[at];at+=1
    if op==0:continue
    typ=op&0xf8
    if typ not in (0x80,0x90,0x98,0xa0):raise ValueError(('draw command',hex(op),attrs))
    count=U16(s,at);at+=2;vs=[]
    for vi in range(count):
     pi=0;mi=0
     for attr,t in attrs:
      if t==0:continue
      if t==1:
       if attr>8:raise ValueError(('unexpected direct attr',attr))
       value=s[at];at+=1
      elif t==2:value=s[at];at+=1
      elif t==3:value=U16(s,at);at+=2
      else:raise ValueError(t)
      if attr==9:pi=value
      elif attr==0:mi=value//3
     di=table[mi]
     if di is None:raise ValueError('missing matrix')
     xyz=point(draw[di],pos(pi));vs.append(len(vertices));vertices.append(dict(p=xyz,joints=bones[di],shape=si,material=shape_material.get(si,0)))
    if typ==0x90:indices=[vs[k:k+3] for k in range(0,len(vs),3)]
    elif typ==0x98:indices=[[vs[k],vs[k+1],vs[k+2]] if k%2==0 else [vs[k+1],vs[k],vs[k+2]] for k in range(len(vs)-2)]
    elif typ==0xa0:indices=[[vs[0],vs[k],vs[k+1]] for k in range(1,len(vs)-1)]
    else:indices=[t for k in range(0,len(vs),4) for t in [[vs[k],vs[k+1],vs[k+2]],[vs[k],vs[k+2],vs[k+3]]]]
    triangles.extend(indices)
 return dict(path=str(path),joints=joints,vertices=vertices,triangles=triangles)
def section(model,y):
 points=[];ps=[v['p'] for v in model['vertices']]
 for tri in model['triangles']:
  for i in range(3):
   a,b=ps[tri[i]],ps[tri[(i+1)%3]]
   if (a[1]<=y<b[1]) or (b[1]<=y<a[1]):
    t=(y-a[1])/(b[1]-a[1]);points.append([a[k]+t*(b[k]-a[k]) for k in [0,2]])
 if not points:raise ValueError(f'No surface intersects y={y}')
 lo=[min(p[i] for p in points) for i in range(2)];hi=[max(p[i] for p in points) for i in range(2)]
 return dict(y=y,width=hi[0]-lo[0],depth=hi[1]-lo[1],back=lo[1],front=hi[1])

if __name__=='__main__':
 import argparse,hashlib
 ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('model',type=Path);ap.add_argument('output',type=Path);ap.add_argument('--sections',default='',help='Comma-separated neutral-pose Y coordinates; keep slices below T-pose arms. Includes clothing and attached detail.')
 args=ap.parse_args();m=parse(args.model);points=[v['p'] for v in m['vertices']]
 report=dict(model=args.model.name,sha256=hashlib.sha256(args.model.read_bytes()).hexdigest(),pose='neutral JNT1; detached heads omitted',triangles=len(m['triangles']),bounds=[[min(p[i] for p in points) for i in range(3)],[max(p[i] for p in points) for i in range(3)]],joints=m['joints'],sections=[section(m,float(y)) for y in args.sections.split(',') if y])
 args.output.write_text(json.dumps(report,indent=2)+'\n');print(f"{args.model.name}: {len(m['triangles'])} triangles; {len(report['sections'])} horizontal sections")
