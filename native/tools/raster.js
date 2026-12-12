// Fixed-capacity frame shared with PixelBatch.cs. The returned typed array owns
// its backing store. Only the used prefix crosses into Unity each frame.
const batch=new Uint8Array(2048+16384*64);
const ops=new Float32Array(batch.buffer,2048);
let used=0;
function emit(op,x,y,w,h,c=0,a=1,b=0,d=0,e=0,f=0,g=0,i=0,j=0,k=0,l=0){
  if(used===ops.length)throw Error('Drawing command overflow');
  ops[used++]=op;ops[used++]=x;ops[used++]=y;ops[used++]=w;ops[used++]=h;
  ops[used++]=c;ops[used++]=a;ops[used++]=b;ops[used++]=d;ops[used++]=e;
  ops[used++]=f;ops[used++]=g;ops[used++]=i;ops[used++]=j;ops[used++]=k;ops[used++]=l;
}
const lengthWord=new Int32Array(batch.buffer,2044,1);
function submit(){lengthWord[0]=used;used=0;return batch}
