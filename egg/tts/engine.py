"""Load approved local ONNX exports and return independently playable clauses."""
from collections import OrderedDict
from dataclasses import replace
import json
from math import gcd
from pathlib import Path
import numpy as np
from scipy.signal import resample_poly

from .audio import RATE, finish, inflect, mouth_sound, wav
from .plan import plan, profile
from .text import Lexicon

# Keep the existing SAPI shape numbers, including the distinction between L and TH.
GROUPS = ("", "əᵊʌ", "ɑæaɐɒ", "ɔ", "ɛe", "ɜɚɝ", "iɪj", "uwʊy", "oO", "W", "Y", "I",
          "h", "ɾɹr", "lɫ", "sz", "ʃʒʤʧ", "ðθ", "fv", "tdnɲ", "kɡgŋcɟx", "pbm")
SHAPE = {p:i for i,g in enumerate(GROUPS) for p in g}
SHAPE.update(A=4,Q=8)
DEFAULT = Path(__file__).resolve().parents[1]/"data"/"voice"


def session(path):
    import onnxruntime as ort
    options=ort.SessionOptions()
    options.intra_op_num_threads=4
    options.inter_op_num_threads=1
    options.execution_mode=ort.ExecutionMode.ORT_SEQUENTIAL
    options.enable_cpu_mem_arena=False
    options.enable_mem_pattern=False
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


def timing(tokens,durations,x):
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
    edges=np.rint(np.r_[0,np.cumsum(d)]*(len(x)/d.sum())).astype(int)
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
    seen=set()
    for i,(p,w) in enumerate(tokens):
        start,end=edges[i:i+2]
        if p in ("ˈ","ˌ"):
            stress=2 if p=="ˈ" else 1
            continue
        if p in ("_","ː") or end<=start:
            continue
        if w and w.start not in seen and p in SHAPE:
            anchors.append([round(float(start/RATE),5),w.start,w.size])
            seen.add(w.start)
        shape=SHAPE.get(p,0)
        if not shape and p and p not in " .!?…,:;—":
            continue
        if shape==0 and p==" " and end-start<.072*RATE:
            continue
        events.append([int(start),shape,p,stress])
        if shape:
            stress=0
    return x,events,anchors,measured


def render(x,events,anchors,act,gap=0,source="generated",measured=True):
    x=finish(x,act.gain,act.tail)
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
    return wav(x),dict(seconds=len(x)/RATE,shapes=[r[:2] for r in phones],phones=phones,words=anchors,
                       source=source,alignment=alignment)


class Engine:
    def __init__(self,root=DEFAULT):
        self.root=Path(root)
        k=self.root/"kokoro"
        self.models={"en":locate(k,"model_control.onnx","model_quantized.onnx","model.onnx","*.onnx"),
                     "sq":locate(self.root/"albanian","sq_AL-edon-medium_control.onnx","sq_AL-edon-medium.onnx")}
        self.styles={p.stem:p for p in k.rglob("*.bin") if p.stem.startswith(("am_","af_","bm_","bf_"))}
        self.names=["Kokoro "+n for n in sorted(self.styles)]
        self.lexicon=Lexicon(self.root/"misaki")
        self.sessions={}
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

    def run(self,part,names,mix):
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
                  "scales":np.array([inf.get("noise_scale",.667),inf.get("length_scale",1)/a.speed,
                                     inf.get("noise_w",.8)],np.float32)}
            sr=meta["audio"]["sample_rate"]
        names_out=[m.name for m in model.get_outputs()]
        output=dict(zip(names_out,model.run(None,feed)))
        raw=output.get("waveform",output.get("output",output[names_out[0]]))
        if part.lang=="en" and "durations" not in output:
            raise ValueError("Kokoro must be the timestamped export")
        x=np.asarray(raw,dtype=np.float32).ravel()
        if sr!=RATE:
            g=gcd(sr,RATE)
            x=resample_poly(x,RATE//g,sr//g)
        x,events,anchors,measured=timing(tokens,output.get("durations"),x)
        x=inflect(x,a,part.phones.endswith("?"))
        return render(x,events,anchors,a,part.gap,part.lang,measured)

    def clips(self,who,text,name="",rate=0,pitch=0,tone=None,age=30,size=1):
        config=self.config.get(who,{})
        names,mix,shift=profile(who,self.styles,name or config.get("name",""),config.get("age",age),config.get("size",size))
        parts=plan(text,self.lexicon,tone,rate,pitch+shift)
        if not parts:
            raise ValueError("No speech requested")
        for lang in dict.fromkeys(p.lang for p in parts if p.lang):
            self.prepare(lang)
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
                    result=self.run(part,names,mix)
                self.cache[key]=result
                self.cache_bytes+=len(result[0])
                while len(self.cache)>64 or self.cache_bytes>12_000_000 and len(self.cache)>1:
                    self.cache_bytes-=len(self.cache.popitem(last=False)[1][0])
            self.cache.move_to_end(key)
            data,timeline=self.cache[key]
            yield data,dict(timeline),part is not parts[-1]
