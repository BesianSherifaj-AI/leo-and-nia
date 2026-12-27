"""Mono speech DSP at the model sample rate. No audio device or global mixer."""
import io
import wave
import numpy as np
from scipy import signal
from scipy.ndimage import maximum_filter1d, uniform_filter1d

RATE = 24000


def clarity(x,amount=.5):
    """A broad low shelf offsets close-mic bass without thinning unvoiced sounds."""
    pole=np.exp(-2*np.pi*390/RATE)
    bass=signal.lfilter([1-pole],[1,-pole],x)
    return (x-amount*bass).astype(np.float32)


def loudness(x, sr=RATE):
    """BS.1770 K weighting and 400 ms blocks with absolute and relative gates."""
    k=np.tan(np.pi*1681.97445/sr)
    vh=10**(3.999844/20)
    vb=vh**.499667
    z=k/.707175
    y=signal.lfilter([vh+vb*z+k*k,2*(k*k-vh),vh-vb*z+k*k],[1+z+k*k,2*(k*k-1),1-z+k*k],x)
    k=np.tan(np.pi*38.13547/sr)
    z=k/.500327
    y=signal.lfilter([1,-2,1],[1,2*(k*k-1)/(1+z+k*k),(1-z+k*k)/(1+z+k*k)],y)
    w=min(len(y),round(.4*sr))
    if w==0:
        return -100.
    power=np.concatenate(([0.],np.cumsum(y*y)))
    starts=np.arange(0,len(y)-w+1,round(.1*sr))
    levels=(power[starts+w]-power[starts])/w
    levels=levels[levels>10**((-70+.691)/10)]
    if not len(levels):
        return -100.
    return float(-.691+10*np.log10(levels[levels>=levels.mean()*.1].mean()))


def finish(x,gain=1,tail=False,*,first=True,last=True,normalize=True):
    x=np.array(x,dtype=np.float32,copy=True)
    if not len(x) or not np.isfinite(x).all():
        raise ValueError("Missing or invalid speech samples")
    x*=(min(12,10**((-16-loudness(x))/20)) if normalize else 1)*gain
    if tail:
        n=min(len(x),int(.55*RATE))
        x[-n:]*=np.linspace(1,.04,n)**1.25
    # Preserve the quiet part of every consonant. Bend only the very top of peaks.
    peak=np.abs(x)>.74
    x[peak]=np.sign(x[peak])*(.74+.19*np.tanh((np.abs(x[peak])-.74)/.19))
    fade=min(len(x)//2,round(.004*RATE))
    if fade:
        window=np.sin(np.linspace(0,np.pi/2,fade))**2
        if first:
            x[:fade]*=window
        if last:
            x[-fade:]*=window[::-1]
    # The browser resamples the stream. Check between stored samples as well and
    # duck only the short neighbourhood of an overshoot, leaving ~1.3 dB headroom.
    if np.max(abs(x))>.48:
        peaks=abs(signal.resample_poly(x,4,1)).reshape(-1,4).max(axis=1)
        if peaks.max()>.855:
            envelope=maximum_filter1d(peaks,241,mode="nearest")
            limit=uniform_filter1d(.855/np.maximum(.855,envelope),120,mode="nearest")
            x*=limit
    return x


def wav(x):
    stream=io.BytesIO()
    with wave.open(stream,"wb") as f:
        f.setparams((1,2,RATE,0,"NONE",""))
        f.writeframes(np.rint(np.clip(x,-1,1)*32767).astype("<i2").tobytes())
    return stream.getvalue()


def pitch_track(x):
    """Local periodicity with parabolic interpolation. Ignore unvoiced fricatives."""
    hop=RATE//100
    track=[]
    for i in range(0,len(x),hop):
        a=x[max(0,i-2*hop):i+2*hop]
        if len(a)<hop*2 or np.max(abs(a))<.004:
            track.append(0.)
            continue
        a=a-a.mean()
        c=signal.correlate(a,a,method="fft")[len(a)-1:]
        lo,hi=RATE//390,RATE//73
        peaks=signal.find_peaks(c[lo:hi])[0]+lo
        if not len(peaks):
            track.append(0.)
            continue
        j=peaks[np.argmax(c[peaks])]
        d=c[j-1]-2*c[j]+c[j+1]
        track.append(RATE/(j+.5*(c[j-1]-c[j+1])/d) if c[j]>.35*c[0] and d else 0.)
    return np.asarray(track)


def inflect(x,act,question=False):
    """Pitch-synchronous overlap-add for an unmodified export. Keep sample count and formants."""
    if act.whisper:
        # Excite the local spectral envelope with aspiration instead of a periodic source.
        _,_,spec=signal.stft(x,RATE,nperseg=min(480,len(x)),noverlap=min(360,len(x)*3//4))
        noise=np.random.default_rng(872).standard_normal(spec.shape)+1j*np.random.default_rng(701).standard_normal(spec.shape)
        power=signal.convolve(abs(spec)**2,np.ones((7,1))/7,mode="same")
        _,air=signal.istft(np.sqrt(np.maximum(power,0))*noise,RATE,nperseg=min(480,len(x)),noverlap=min(360,len(x)*3//4))
        # Keep some of the actual articulation, particularly weak final consonants.
        return (.47*x+.53*air[:len(x)]).astype(np.float32)
    if not (act.pitch or act.span!=1 or question or act.tail):
        return x
    track=pitch_track(x)
    if not np.any(track):
        return x
    base=np.median(track[track>0])
    y=np.zeros_like(x)
    weights=np.zeros_like(x)
    hop=RATE//100
    voiced=np.flatnonzero(np.diff(np.r_[0,track>0,0]))
    for first,last in voiced.reshape(-1,2):
        start,end=first*hop,min(len(x),last*hop)
        if end-start<3*hop:
            continue
        # Preserve phase by locating the same glottal peak in adjacent cycles.
        marks=[start+int(np.argmax(abs(x[start:start+hop])))]
        while marks[-1]<end:
            m=marks[-1]
            period=RATE/track[m//hop]
            a,b=m+int(period*.77),min(end,m+int(period*1.23))
            if b<=a:
                break
            marks.append(a+int(np.argmax(abs(x[a:b]))))
        pos=float(start)
        j=0
        while pos<end:
            center=round(pos)
            if center>=end:
                break
            while j+1<len(marks) and abs(marks[j+1]-pos)<abs(marks[j]-pos):
                j+=1
            src=marks[j]
            f0=track[center//hop]
            half=round(RATE/f0)
            l,r=min(half,src,center),min(half,len(x)-src,len(x)-center)
            w=np.cos(np.arange(-l,r)*np.pi/(2*half))**2
            y[center-l:center+r]+=w*x[src-l:src+r]
            weights[center-l:center+r]+=w
            contour=max(0,1-(len(x)-pos)/(.30*RATE))
            shift=act.pitch+contour*(1.7 if question else -2 if act.tail else 0)
            pos+=RATE/(base*(f0/base)**act.span*2**(shift/12))
    mix=np.minimum(weights,1)
    return x*(1-mix)+y/np.maximum(1,weights)


def mouth_sound(name,base):
    """Aperiodic airflow plus a shaped glottal source. Only called by a sound cue."""
    duration={"laugh":.84,"giggle":.66,"sigh":.88,"hm":.43,"gasp":.34,"breath":.68,"cough":.42,"hum":.92}[name]
    t=np.arange(round(duration*RATE))/RATE
    u=t/duration
    rng=np.random.default_rng(round(base*10)+len(name))
    air=signal.sosfilt(signal.butter(2,[240,6700],fs=RATE,btype="bandpass",output="sos"),rng.standard_normal(len(t)))
    env=np.sin(np.pi*u)**1.35
    f=base*(1+.015*np.sin(31*t)+.007*np.sin(49*t))
    breath=.13
    events=[(0,12)]
    formants=(720,1250,2560)
    if name in ("laugh","giggle"):
        small=name=="giggle"
        beats=(.018,.155,.339,.462) if small else (.018,.175,.455,.623)
        widths=(.122,.168,.116,.17) if small else (.151,.242,.157,.204)
        levels=(.68,1,.72,.38) if small else (.71,1,.57,.41)
        pulses=[np.sin(np.pi*np.clip((t-a)/d,0,1)**.79)**2 for a,d in zip(beats,widths)]
        env=sum(level*p for p,level in zip(pulses,levels))
        f*=((1.38 if small else 1.07)+.28*env+.13*np.sin(6*u)-.07*u)
        formants=(410,2110,2950) if small else (770,1320,2520)
        breath=.54
        events=[e for a,d in zip(beats,widths) for e in [(a,12),(a+.027,6 if small else 2),(a+d*.9,0)]]
    elif name in ("hm","hum"):
        f*=1+(.17*np.sin(4.4*u) if name=="hm" else .028*np.sin(3*u))
        formants=(260,1050,2140)
        breath=.022
        events=[(0,21)]
    elif name=="cough":
        env=(1-np.exp(-180*t))*np.exp(-8*t)*(1+.42*np.sin(69*t))
        breath=2.8
        f*=1.18-.46*u
        events=[(0,20),(.03,2),(.19,12)]
    elif name in ("gasp","breath"):
        env*=np.exp(-3*u) if name=="gasp" else 1
        breath=4
        formants=(590,1520,3210)
        events=[(0,12),(.036,1 if name=="breath" else 2)]
    else:
        f*=1.17-.44*u
        breath=.84
        events=[(0,12),(.06,1),(.49,12)]
    phase=np.cumsum(f)/RATE%1
    glottis=np.maximum(0,np.sin(phase*np.pi*1.56))**2
    voiced=0 if name in ("breath","gasp") else (np.maximum(0,1-1.45*u) if name=="sigh" else 1)
    src=voiced*np.diff(glottis,prepend=0)*12+breath*air*.15
    x=sum(g*signal.lfilter(*signal.iirpeak(hz,hz/bw,fs=RATE),src)
          for hz,bw,g in zip(formants,(115,148,218),(1,.43,.19)))
    x=(x+.034*breath*air)*env
    return x.astype(np.float32),events+[(duration-.015,0)]
