"""Load approved local ONNX exports and return independently playable clauses."""
from collections import OrderedDict
from dataclasses import replace
import json
from math import gcd
from pathlib import Path
import numpy as np
from scipy.signal import resample_poly, lfilter, butter, sosfilt

from .audio import RATE, clarity, finish, inflect, mouth_sound, wav
from .plan import plan, profile
from .text import Lexicon

# Keep the existing SAPI shape numbers, including the distinction between L and TH.
GROUPS = ("", "əᵊʌ", "ɑæaɐɒ", "ɔ", "ɛe", "ɜɚɝ", "iɪj", "uwʊy", "oO", "W", "Y", "I",
          "h", "ɾɹr", "lɫ", "sz", "ʃʒʤʧ", "ðθ", "fv", "tdnɲ", "kɡgŋcɟx", "pbm")
SHAPE = {p:i for i,g in enumerate(GROUPS) for p in g}
SHAPE.update(A=4,Q=8)
SHAPE.update({"ɕ":16,"ʑ":16})
DEFAULT = Path(__file__).resolve().parents[1]/"data"/"voice"


def session(path):
    import onnxruntime as ort
    options=ort.SessionOptions()
    options.intra_op_num_threads=3
    options.inter_op_num_threads=1
    options.execution_mode=ort.ExecutionMode.ORT_SEQUENTIAL
    options.add_session_config_entry("session.intra_op.allow_spinning","0")
    options.add_session_config_entry("session.inter_op.allow_spinning","0")
    return ort.InferenceSession(str(path),options,providers=["CPUExecutionProvider"])


def read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def locate(root,*names):
    for name in names:
        for path in root.rglob(name):
            if path.is_file():
                return path
    return None


def timing(tokens,durations,x=None,spoken=None):
    """Convert the model's actual alignment to the trimmed clip's sample clock."""
    count=len(tokens)
    measured=durations is not None
    if measured:
        d=np.asarray(durations,dtype=float).ravel()
        if len(d)==count-2:
            d=np.pad(d,1)
        if len(d)!=count or not np.isfinite(d).all() or np.any(d<0) or not d.sum():
            raise ValueError("Incompatible phoneme durations")
    else:
        # Older Piper exports expose only waveform. Flag this estimate in the public timeline.
        d=np.array([.16 if not c or c in "ˈˌ_" else 1.6 if 0<SHAPE.get(c,0)<12 else 1 for c,_ in tokens])
    edges=np.rint(np.r_[0,np.cumsum(d)]*(600 if x is None else len(x)/d.sum())).astype(int)
    if x is not None:
        active=np.flatnonzero(abs(x)>max(.0006,float(np.max(abs(x)))*.005))
        if not len(active):
            raise ValueError("Empty speech waveform")
        left=max(0,active[0]-int(.025*RATE))
        right=min(len(x),active[-1]+int(.036*RATE))
        x=x[left:right]
        edges=np.clip(edges-left,0,len(x))
    events=[]
    anchors=[]
    stress=0
    accent=None
    seen=set()
    unit=0
    owner=None
    pending=True
    for i,(p,w) in enumerate(tokens):
        start,end=edges[i:i+2]
        if w and w.start!=owner:
            owner,unit,pending=w.start,0,True
        if w and p==" ":
            unit+=1
            pending=True
        if p in ("ˈ","ˌ"):
            stress=2 if p=="ˈ" else 1
            accent=start
            continue
        if p in ("_","ː") or end<=start:
            continue
        if accent is not None:
            start=accent
            accent=None
        if x is None:
            # The causal decoder's acoustic attack precedes each token by two frames.
            start=max(0,start-1200)
            end=max(0,end-1200)
        if w and w.start not in seen and p in SHAPE:
            anchors.append([round(float(start/RATE),5),w.start,w.size])
            seen.add(w.start)
        if spoken is not None and w and pending and p in SHAPE:
            units=w.text.split()
            if unit<len(units):
                spoken.append([round(float(start/RATE),5),w.start,w.size,units[unit]])
            pending=False
        shape=SHAPE.get(p,0)
        if not shape and p and p not in " .!?…,:;—":
            continue
        if shape==0 and p==" " and end-start<.072*RATE:
            continue
        events.append([int(start),shape,p,stress])
        if shape:
            stress=0
    return x,events,anchors,measured


def render(x,events,anchors,act,gap=0,source="generated",measured=True,block=None,spoken=None):
    first,last=block or (True,True)
    x=finish(x,act.gain,act.tail and last,first=first,last=last,normalize=block is None)
    if gap:
        events.append([len(x),0,"",0])
        x=np.pad(x,(0,round(gap*RATE)))
    phones=[]
    for i,(start,shape,p,stress) in enumerate(events):
        end=events[i+1][0] if i+1<len(events) else len(x)
        if end<=start:
            continue
        rms=float(np.sqrt(np.mean(x[start:end]**2)))
        phones.append([round(start/RATE,5),shape,p,stress,round(min(1,8*rms/(1+5*rms)),4)])
    alignment=("model" if measured else "estimated") if source in ("en","sq") else "explicit"
    line=dict(seconds=len(x)/RATE,shapes=[r[:2] for r in phones],phones=phones,words=anchors,
              source=source,alignment=alignment)
    if block:
        line.update(joinIn=not first,joinOut=not last)
    if spoken:
        line["spoken"]=spoken
    return wav(x),line


class Engine:
    def __init__(self,root=DEFAULT,packs=None):
        self.root=Path(root)
        from . import shqip, zonos
        self.packs=Path(packs or root)
        if not (self.root/"kokoro").is_dir() and (self.root/"baseline-voices/kokoro").is_dir():
            self.root=self.root/"baseline-voices"
        self.installed=dict(shqip=shqip.available(self.packs),zonos=zonos.available(self.packs))
        self.shqip=self.zonos=None
        self.stream_voice=True
        self.last_failure=""
        k=self.root/"kokoro"
        self.decoder=locate(k,"decoder.onnx")
        encoder=locate(k,"encoder.onnx") if self.decoder else None
        self.models={"en":encoder or locate(k,"model_control.onnx","model_quantized.onnx","model.onnx"),
                     "sq":locate(self.root/"albanian","sq_AL-edon-medium_control.onnx","sq_AL-edon-medium.onnx")}
        self.styles={p.stem:p for p in k.rglob("*.bin") if p.stem.startswith(("am_","af_","bm_","bf_"))}
        self.names=["Kokoro "+n for n in sorted(self.styles)]
        self.lexicon=Lexicon(self.root/"misaki")
        self.sessions={}
        self.shared=lambda:False
        self.cache=OrderedDict()
        self.cache_bytes=0
        self.config=read(self.root/"profiles.json") if (self.root/"profiles.json").is_file() else {}

    def prepare(self,lang):
        if lang in self.sessions:
            return
        path=self.models[lang]
        if not path:
            raise FileNotFoundError("Missing "+lang+" voice")
        if lang=="en":
            k=self.root/"kokoro"
            for name in ("tokenizer.json","config.json"):
                src=locate(k,name)
                if src:
                    meta=read(src)
                    self.vocab=meta.get("vocab") or meta.get("model",{}).get("vocab")
                    if self.vocab:
                        break
            else:
                raise ValueError("Kokoro needs tokenizer.json or a vocabulary")
            if not self.styles:
                raise ValueError("No Kokoro style files")
        else:
            self.piper=read(path.with_name("sq_AL-edon-medium.onnx.json"))
        self.sessions[lang]=session(path)
        if lang=="en" and path.name=="encoder.onnx":
            self.sessions["decoder"]=session(self.decoder)

    def run(self,part,names,mix,feminine=False):
        self.prepare(part.lang)
        model=self.sessions[part.lang]
        inputs={m.name for m in model.get_inputs()}
        a=part.act
        if part.lang=="en":
            chars=[(c,w) for c,w in zip(part.phones,part.owners) if c in self.vocab]
            if not chars or len(chars)>510:
                raise ValueError("Invalid Kokoro sequence")
            ids=[0]+[self.vocab[c] for c,_ in chars]+[0]
            def style(n):
                table=np.memmap(self.styles[n],dtype="<f4",mode="r").reshape(-1,256)
                return np.array(table[min(len(chars),len(table)-1)])
            vector=style(names[0])
            if len(names)>1:
                vector=vector*(1-mix)+style(names[1])*mix
            feed={"input_ids":np.array([ids],np.int64),"style":vector.reshape(1,256),"speed":np.array([a.speed],np.float32)}
            tokens=[("",None),*chars,("",None)]
            sr=RATE
            if "duration_scale" in inputs:
                # Leave consonant contacts brief when extending a stressed nucleus.
                feed["duration_scale"]=np.array([1.13 if a.stress and 0<SHAPE.get(c,0)<12 else 1.
                                                  for c,_ in tokens],np.float32)
            if {"pitch_ratio","pitch_span","energy_scale"}<=inputs:
                feed.update(pitch_ratio=np.array([2**(a.pitch/12)],np.float32),
                            pitch_span=np.array([a.span],np.float32),energy_scale=np.array([a.gain],np.float32))
                a=replace(a,pitch=0,span=1)
            if "decoder" in self.sessions:
                from .stream import decode
                return decode(model,self.sessions["decoder"],feed,tokens,part,a,self.shared)
        else:
            meta=self.piper
            vocab=meta["phoneme_id_map"]
            ids=[]
            tokens=[]
            def push(p,w=None):
                for idx in vocab.get(p,[]):
                    ids.append(idx)
                    tokens.append((p if p not in "^$" else "",w))
            push("^")
            for c,w in zip(part.phones,part.owners):
                c={"ɫ":"l","ɾ":"r","ɟ":"d","ɡ":"g"}.get(c,c) if c not in vocab else c
                if c in vocab:
                    push(c,w)
                    push("_")
            push("$")
            inf=meta.get("inference",{})
            feed={"input":np.array([ids],np.int64),"input_lengths":np.array([len(ids)],np.int64),
                  "scales":np.array([inf.get("noise_scale",.667),inf.get("length_scale",1)/a.speed*(1.14/1.035 if feminine else 1.055),
                                     inf.get("noise_w",.8)],np.float32)}
            sr=meta["audio"]["sample_rate"]
        names_out=[m.name for m in model.get_outputs()]
        output=dict(zip(names_out,model.run(None,feed)))
        raw=output.get("waveform",output.get("output",output[names_out[0]]))
        if part.lang=="en" and "durations" not in output:
            raise ValueError("Kokoro must be the timestamped export")
        x=np.asarray(raw,dtype=np.float32).ravel()
        if part.lang=="sq" and feminine:
            # Render longer at the source, then resample the whole vocal tract.
            # This shifts fricatives as well as vowels with no splice at voicing boundaries.
            sr=round(sr*1.14)
        if sr!=RATE:
            g=gcd(sr,RATE)
            x=resample_poly(x,RATE//g,sr//g)
        durations=output.get("durations")
        if part.lang=="en" and durations is not None:
            actual=np.maximum(1,np.rint(durations))
            if actual.sum()*600==len(x):
                durations=actual
        spoken=[]
        x,events,anchors,measured=timing(tokens,durations,x,spoken)
        if part.lang=="sq" and feminine:
            a=replace(a,pitch=a.pitch+5.25)
        x=inflect(x,a,part.phones.endswith("?"))
        if part.lang=="sq":
            # Edon is close-miked. Tame proximity bass and restore consonant detail.
            x=sosfilt(butter(2,115 if feminine else 88,fs=RATE,btype="highpass",output="sos"),x)
            x=clarity(lfilter([1,-.53],[1,-.22],x),.65)
        return render(x,events,anchors,a,part.gap,part.lang,measured,spoken=spoken)

    def clips(self,who,text,name="",rate=0,pitch=0,tone=None,age=30,size=1,engine="new",language=""):
        self.last_failure=""
        if engine!="old" and any(self.installed.values()):
            from .routes import routed
            yield from routed(self,who,text,name,rate,pitch,tone,age,size,language,engine)
        else:
            yield from self.legacy(who,text,name,rate,pitch,tone,age,size,language)

    def legacy(self,who,text,name="",rate=0,pitch=0,tone=None,age=30,size=1,language=""):
        config=self.config.get(who,{})
        names,mix,shift=profile(who,self.styles,name or config.get("name",""),config.get("age",age),config.get("size",size))
        parts=plan(text,self.lexicon,tone,rate,pitch+shift,streaming=bool(self.decoder),fixed=language)
        if not parts:
            raise ValueError("No speech requested")
        if any(p.lang and not self.models[p.lang] for p in parts):
            # Fall back before publishing a partial line if a language is missing.
            raise FileNotFoundError("Incomplete voice pack for this line")
        feminine=names[0][1]=="f" if names else who=="Nia"
        for part in parts:
            key=(part,names,mix,who)
            if key not in self.cache:
                if part.sound:
                    base=(207 if (names and names[0][1]=="f") or not names and who=="Nia" else 130)*2**(part.act.pitch/12)
                    x,shapes=mouth_sound(part.sound,base)
                    events=[[round(t*RATE),v,part.sound,0] for t,v in shapes]
                    level={"breath":.24,"sigh":.53,"gasp":.56,"hum":.69,"hm":.72}.get(part.sound,1)
                    result=render(x,events,[],replace(part.act,gain=level),source=part.sound)
                elif not part.lang:
                    result=render(np.zeros(round(RATE*part.gap)),[],[],part.act,source="pause")
                else:
                    result=self.run(part,names,mix,feminine)
                chunks=[]
                for data,line in ([result] if isinstance(result,tuple) else result):
                    chunks.append((data,line))
                    yield data,dict(line),line.get("joinOut",False) or part is not parts[-1]
                if key in self.cache:
                    continue
                self.cache[key]=chunks
                self.cache_bytes+=sum(len(data) for data,_ in chunks)
                while len(self.cache)>64 or self.cache_bytes>12_000_000 and len(self.cache)>1:
                    self.cache_bytes-=sum(len(data) for data,_ in self.cache.popitem(last=False)[1])
                continue
            self.cache.move_to_end(key)
            for data,line in self.cache[key]:
                yield data,dict(line),line.get("joinOut",False) or part is not parts[-1]
