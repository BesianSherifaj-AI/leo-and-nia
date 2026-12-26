"""Layer explicit vocal choices over SAPI when the optional DSP dependencies exist."""
import re
import numpy as np
from scipy.signal import resample_poly
from .plan import STYLES, Act, checked
from .audio import RATE, finish, inflect, mouth_sound, wav


def enhance(who,text,tone,pcm,line):
    x=resample_poly(np.frombuffer(pcm,"<i2").astype(np.float32)/32768,160,147)
    starts=[len(text[:m.start()].encode("utf-16-le"))//2 for m in re.finditer(r"\S+",text) if any(c.isalnum() for c in m[0])]
    times=[next((t for t,at,_ in line["words"] if at>=start),line["seconds"]) for start in starts]+[line["seconds"]]
    insertions=[]
    style="plain"
    rows=checked(tone)
    for i,t in enumerate(times):
        stress=False
        for row in rows:
            if row.get("at",1)!=i+1:
                continue
            if "sound" in row:
                sound=row["sound"]
                y,events=mouth_sound(sound,207 if who=="Nia" else 130)
                insertions.append((t,finish(y,.32 if sound=="breath" else .72),events))
            style=row.get("style",style)
            stress|=bool(row.get("stress"))
        if i==len(starts) or style=="plain" and not stress:
            continue
        a,b=round(t*RATE),round(times[i+1]*RATE)
        if b-a<480:
            continue
        pitch,span,gain,_=STYLES[style]
        act=Act(pitch+(1.5 if stress else 0),span,gain,whisper=style=="whisper",tail=style=="trailing")
        original=x[a:b]
        y=inflect(original,act)*gain*(1.2 if stress else 1)
        if act.tail and i==len(starts)-1:
            y*=np.linspace(1,0,len(y))
        weight=np.minimum(1,np.minimum(np.arange(len(y)),np.arange(len(y))[::-1])/120)
        x[a:b]=original*(1-weight)+y*weight
    shapes=list(line["shapes"])
    words=list(line["words"])
    for t,y,events in reversed(insertions):
        k=round(t*RATE)
        dt=len(y)/RATE
        shapes=[[s+dt if s>=t else s,v] for s,v in shapes]+[[t+a,v] for a,v in events]
        words=[[s+dt if s>=t else s,a,b] for s,a,b in words]
        fade=min(96,k,len(x)-k)
        if fade>0:
            x[k-fade:k]*=np.linspace(1,0,fade)
            x[k:k+fade]*=np.linspace(0,1,fade)
        x=np.concatenate((x[:k],y,x[k:]))
    return wav(x),dict(seconds=len(x)/RATE,words=words,shapes=sorted(shapes,key=lambda e:e[0]),source="SAPI")
