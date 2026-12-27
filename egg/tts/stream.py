"""Progressive Kokoro decoding. All blocks use one sentence's alignment and style."""
import numpy as np
from scipy import signal
from .audio import RATE, clarity, inflect, loudness
from .engine import render, timing

FRAME=600  # The decoder produces 25 ms per rounded duration unit.


def splice(tail,x):
    """Align adjacent pitch periods, then return to the sentence clock within 70 ms."""
    width=min(960,len(tail),len(x)//2)
    if not width:
        return x
    pad=min(150,width//4)
    ref=tail[pad:width-pad]
    corr=signal.correlate(x[:width],ref,mode="valid")
    power=signal.convolve(x[:width]**2,np.ones(len(ref)),mode="valid")
    score=corr/np.sqrt(np.maximum(power*np.sum(ref**2),1e-12))
    delta=int(np.argmax(score))-pad if np.max(score)>.4 else 0
    if delta:
        n=min(len(x),width+1680)
        index=np.arange(n)
        x[:n]=np.interp(index+delta*np.minimum(1,(n-1-index)/(n-width)),index,x[:n])
    w=np.sin(np.linspace(0,np.pi/2,width))**2
    x[:width]=tail[:width]*(1-w)+x[:width]*w
    return x


def decode(encoder,decoder,feed,tokens,part,act,shared):
    output=encoder.run(None,feed)
    features=output[:-1]
    d=output[-1].ravel()
    total=features[0].shape[-1]
    if d.sum()!=total or any(f.shape[-1]!=2*total for f in features[1:]):
        raise ValueError("Invalid Kokoro frame clock")
    spoken=[]
    _,events,anchors,_=timing(tokens,d,spoken=spoken)
    names=[o.name for o in encoder.get_outputs()[:-1]]
    # The predicted noise envelope includes fricatives. Whole silence blocks can
    # excite the decoder's instance normalization into a spurious pitched tail.
    active_frames=np.flatnonzero(features[2].reshape(-1,2).max(axis=1)>-1.5)
    if not len(active_frames):
        raise ValueError("No speech in the predicted envelope")
    pos=max(0,int(active_frames[0])-1)
    total=min(total,int(active_frames[-1])+3)
    tail=gain=None
    count=0
    while pos<total:
        busy=shared()
        windows=(11,13,17,22,32) if busy else (15,15,20,28,40)
        left=max(0,pos-((3 if busy else 5) if count else 2))
        right=min(total,pos+windows[min(4,count)])
        if total-right<5:
            right=total
        first,last=count==0,right==total
        # Keep a full release in the decoder's receptive field. Cutting the model at
        # the last vowel can turn the release itself into an extra consonant.
        stop=min(features[0].shape[-1],right+6) if last else right
        if last and not first:
            left=max(0,pos-(6 if busy else 10))
        args={"style":feed["style"]}
        for i,(name,f) in enumerate(zip(names,features)):
            scale=2 if i else 1
            args[name]=f[...,left*scale:stop*scale]
        x=decoder.run(None,args)[0].ravel()
        if len(x)!=(stop-left)*FRAME:
            raise ValueError("Unexpected decoder sample count")
        end=(right if last else right-(2 if busy else 3))*FRAME
        start=pos*FRAME
        x=clarity(x)[start-left*FRAME:(right-left)*FRAME].copy()
        if act.whisper:
            x=inflect(x,act)
        active=np.flatnonzero(abs(x)>max(.0006,float(np.max(abs(x)))*.005))
        if last and len(active):
            end=max(start+1,min(end,start+int(active[-1]) + 864))
        target=min(9.,10**((-16-loudness(x))/20))
        if gain is None:
            gain=target
        # Smooth short-term levels. Keep quiet fricatives and pauses quiet.
        target=np.clip(target,gain*.72,gain*1.32)
        x*=np.linspace(gain,target,len(x),dtype=np.float32)
        gain=target
        if tail is not None:
            x=splice(tail,x)
        tail=x[end-start:]
        x=x[:end-start]
        if first and len(active):
            trim=min(max(0,int(active[0])-360),len(x)-1)
            x=x[trim:]
            start+=trim
        local=[[max(0,t-start),*event] for i,(t,*event) in enumerate(events)
               if t<end and (i==len(events)-1 or events[i+1][0]>start)]
        def in_block(rows):
            return [[round(max(0,t-start/RATE),5),*detail] for t,*detail in rows
                    if (first or round(t*RATE)>=start) and round(t*RATE)<end]
        words,units=in_block(anchors),in_block(spoken)
        if first and words and len(active):
            # Stress and sentinel tokens can contain the first voiced attack.
            onset=max(0,int(active[0])-trim)
            initial=next((p for p in local if p[1]),None)
            if initial and initial[0]>onset:
                initial[0]=onset
                local=local[local.index(initial):]
                words[0][0]=round(onset/RATE,5)
                if units:
                    units[0][0]=words[0][0]
        if last and len(x)>480:
            local=[e for e in local if e[0]<len(x)-360]+[[len(x)-360,0,"",0]]
        yield render(x,local,words,act,part.gap if last else 0,"en",True,(first,last),units)
        if last:
            break
        count+=1
        pos=end//FRAME
