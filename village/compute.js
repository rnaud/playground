// No drawing surface and no native callbacks. Unity polls one completed result at a time.
export function encode(array){
 const a=new Uint8Array(Float32Array.from(array).buffer);
 let s='';
 for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode(...a.subarray(i,i+8192));
 return btoa(s);
}
export function channel(run){
 const queue=[];
 let busy=false;
 const send=value=>{
   if(value.status&&queue.at(-1)?.status)queue.pop();
   queue.push(value);
 };
 window.pollCompute=(message)=>{
   if(message&&!busy){
     busy=true;
     Promise.resolve().then(()=>run(message)).catch(e=>send({error:String(e.message||e).slice(0,400)})).finally(()=>busy=false);
   }
   return JSON.stringify(queue.shift()||{idle:!busy});
 };
 return send;
}
