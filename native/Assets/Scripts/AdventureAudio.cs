using System;
using UnityEngine;

// The JS sequencers supply note events. Mix the voices in Unity at the
// device sample rate, including delayed notes in fanfares and overlapping tails.
[RequireComponent(typeof(AudioSource))]
public class AdventureAudio : MonoBehaviour
{
    struct Note
    {
        public int wave,delay,left,attack;
        public double phase,step,slide;
        public float peak,volume,decay;
    }
    readonly Note[] voices=new Note[48];
    int rate,index;
    uint seed=75;
    void Awake(){rate=AudioSettings.outputSampleRate;}
    public void Queue(float[] packet)
    {
        if(packet[0]<=0||rate==0)return;
        lock(voices){
            for(int j=0;j<packet[0];j++){
                int k=8+j*8;
                int length=Math.Max(1,(int)(packet[k+5]*rate));
                int attack=Math.Max(1,(int)(packet[k+6]*rate));
                voices[index]=new Note{
                    wave=(int)packet[k],step=packet[k+1]/rate,
                    slide=Math.Pow(packet[k+2]/packet[k+1],1.0/length),
                    delay=(int)(packet[k+4]*rate),left=length,attack=attack,
                    peak=packet[k+3],decay=(float)Math.Exp(-5.0/Math.Max(1,length-attack))
                };
                index=(index+1)%voices.Length;
            }
        }
    }
    void OnAudioFilterRead(float[] data,int channels)
    {
        Array.Clear(data,0,data.Length);
        lock(voices){
            for(int j=0;j<voices.Length;j++){
                ref Note n=ref voices[j];
                if(n.left<=0)continue;
                int skip=Math.Min(n.delay,data.Length/channels);
                n.delay-=skip;
                for(int i=skip*channels;i<data.Length&&n.left>0;i+=channels,n.left--){
                    if(n.attack>0){n.volume+=(n.peak-n.volume)/n.attack;n.attack--;}
                    else n.volume*=n.decay;
                    double p=n.phase;
                    double sample;
                    switch(n.wave){
                        case 1:sample=1-4*Math.Abs(p-.5);break;
                        case 2:sample=p<.5?1:-1;break;
                        case 3:sample=p*2-1;break;
                        case 4:seed=unchecked(seed*1664525+1013904223);sample=seed/2147483648.0-1;break;
                        default:sample=Math.Sin(p*2*Math.PI);break;
                    }
                    n.phase+=n.step;n.phase-=Math.Floor(n.phase);n.step*=n.slide;
                    for(int ch=0;ch<channels;ch++)data[i+ch]+=(float)sample*n.volume;
                }
            }
        }
    }
}
