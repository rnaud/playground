// Translate the games' Web Audio note schedules into Unity synth events.
// Keep the original scores and cue timing. Filters and vibrato are simplified.
const timers=new Set(),notes=[];
function setInterval(fn,ms){const timer={fn,ms,t:now+ms};timers.add(timer);return timer}
function clearInterval(timer){timers.delete(timer)}
function setTimeout(fn,ms){const t=setInterval(()=>{timers.delete(t);fn()},ms);return t}
function runTimers(){for(const timer of timers)if(now>=timer.t){timer.t+=timer.ms;timer.fn()}}
class Envelope{
  constructor(value){this.value=value}
  setValueAtTime(v,t){this.value=v;this.start=t}
  exponentialRampToValueAtTime(v,t){
    if(v>this.value){this.value=v;this.peak=t}
    this.end=t;this.target=v;
  }
}
class Voice{
  constructor(type){
    this.type=type;this.frequency=new Envelope(440);this.gain=new Envelope(1);
  }
  connect(next){this.next=next}
  start(t){this.time=t;notes.push(this)}
  stop(t){this.end=t}
}
window.AudioContext=class{
  get currentTime(){return now/1000}
  get sampleRate(){return 22050}
  createBuffer(c,n){const data=new Float32Array(n);return {duration:n/this.sampleRate,getChannelData:()=>data}}
  createOscillator(){return new Voice('sine')}
  createGain(){return new Voice('gain')}
  createBiquadFilter(){return new Voice('filter')}
  createBufferSource(){return new Voice('noise')}
};
function flushAudio(){
  for(const note of notes){
    if(events[0]>=31)break;
    let gain=.46,attack=.002,end=note.end||note.time+note.buffer.duration;
    let node=note.next;
    while(node instanceof Voice){
      gain*=node.gain.value;
      if(node.gain.peak)attack=node.gain.peak-note.time;
      if(node.gain.end)end=node.gain.end;
      node=node.next;
    }
    if(node instanceof Envelope||!gain)continue; // modulation oscillator
    const f=note.frequency,offset=8+8*events[0]++;
    events.set([['sine','triangle','square','sawtooth','noise'].indexOf(note.type),
      f.value,f.target||f.value,gain,Math.max(0,note.time-now/1000),end-note.time,attack,0],offset);
  }
  notes.length=0;
}
