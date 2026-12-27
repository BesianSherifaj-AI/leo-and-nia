"""Cue validation and phrasing. Nothing infers acting choices from the words."""
from dataclasses import dataclass, replace
import zlib
from .text import albanian, words

# Semitones, pitch span, gain, speed. Silence remains a valid choice.
STYLES = {"plain":(0,1,1,1), "whisper":(-1,.55,.35,.91), "excited":(1.6,1.32,1.14,1.09),
          "sad":(-1.4,.71,.76,.87), "tired":(-1.9,.62,.70,.82), "joking":(.65,1.28,1,1.02),
          "slow":(0,1,1,.78), "loud":(.7,1.12,1.28,1), "trailing":(-.5,.85,.9,.91)}
SOUNDS = ("laugh","giggle","sigh","hm","gasp","breath","cough","hum")
RANGES = {"rate":(-10,10),"pitch":(-10,10),"volume":(0,100),"ms":(1,2000),"stress":(1,1),"range":(40,180)}


def checked(rows):
    out=[]
    for row in rows[:6] if isinstance(rows,list) else ():
        if not isinstance(row,dict):
            continue
        at=row.get("at",1)
        if type(at) is not int or not 1<=at<=321:
            continue
        keys=row.keys()-{"at"}
        if len(keys)!=1:
            continue
        k=next(iter(keys))
        val=row[k]
        if k in RANGES and type(val) is int and RANGES[k][0]<=val<=RANGES[k][1] or (
            isinstance(val,str) and (k=="style" and val in STYLES or k=="sound" and val in SOUNDS)):
            out.append(row)
    return out


@dataclass(frozen=True)
class Act:
    pitch: float = 0
    span: float = 1
    gain: float = 1
    speed: float = 1
    whisper: bool = False
    tail: bool = False
    stress: bool = False


@dataclass(frozen=True)
class Part:
    lang: str
    phones: str
    owners: tuple
    act: Act
    gap: float = 0
    sound: str = ""


def profile(who, names, choice="", age=30, size=1):
    # A single small blend per resident. Age and stature only colour the voice.
    seed=zlib.crc32(who.casefold().encode())
    picked=choice.removeprefix("Kokoro ").split("+")
    if picked[0] in names:
        pool=[n for n in picked[:2] if n in names]
    elif who in ("Leo","Nia"):
        prefer=("am_michael","am_fenrir","am_adam") if who=="Leo" else ("af_heart","af_bella","af_nicole")
        pool=[n for n in prefer if n in names] or sorted(names)
    else:
        group="af_" if seed&1 else "am_"
        pool=sorted(n for n in names if n.startswith(group)) or sorted(names)
        if pool:
            offset=(seed>>3)%len(pool)
            pool=pool[offset:]+pool[:offset]
    mix={"Leo":.27,"Nia":.22}.get(who,.14+.36*((seed>>8)%997)/996)
    pitch={"Leo":-.35,"Nia":.35}.get(who,(seed%101-50)*.021)
    pitch+=max(-1,min(1,(1-size)*4-(age-30)*.014))
    return tuple(pool[:2]),mix,pitch


def delivery(settings,rate,pitch,stress):
    style=settings.get("style","plain")
    shift,span,gain,speed=STYLES[style]
    return Act(max(-8,min(8,pitch+shift+settings.get("pitch",0)+(1.5 if stress else 0))),
               span*settings.get("range",100)/100, gain*settings.get("volume",80)/80*(1.19 if stress else 1),
               max(.6,min(1.55,speed*2**((rate+settings.get("rate",0))/14)*(.88 if stress else 1))),
               style=="whisper",style=="trailing",stress)


def plan(text, lexicon, tone=None, rate=0, pitch=0,streaming=False,fixed=""):
    cues={}
    for row in checked(tone):
        cues.setdefault(row.get("at",1),[]).append(row)
    pieces=[]
    settings={}
    pack=[]
    all_words=list(words(text,lexicon,fixed))

    def emit():
        if not pack:
            return
        a=pack[0][2]
        chars,owners=[],[]
        for w,ps,_ in pack:
            if chars and ps:
                chars.append(" ")
                owners.append(None)
            chars.extend(ps)
            owners.extend([w]*len(ps))
            if w.mark:
                chars.append("…" if w.mark=="..." else w.mark)
                owners.append(None)
        if any(owners):
            pieces.append(Part(pack[0][0].lang,"".join(chars),tuple(owners),a,pack[-1][0].pause))
        pack.clear()

    for word in [*all_words,None]:
        n=word.n if word else (max((w.n for w in all_words),default=0)+1)
        rows=cues.pop(n,[])
        if rows:
            emit()
        stress=False
        for row in rows:
            if "ms" in row:
                if pieces and pieces[-1].lang:
                    pieces[-1]=replace(pieces[-1],gap=0)
                pieces.append(Part("","",(),Act(),row["ms"]/1000))
            elif "sound" in row:
                pieces.append(Part("","",(),Act(pitch=pitch),sound=row["sound"]))
            elif "stress" in row:
                stress=True
            else:
                settings.update(row)
        if not word:
            break
        a=delivery(settings,rate,pitch,stress)
        ps=" ".join((albanian if word.lang=="sq" else lexicon)(s) for s in word.text.split())
        limit=118 if streaming or pieces else 56
        if pack and (word.lang!=pack[-1][0].lang or a!=pack[-1][2] or sum(len(p)+1 for _,p,_ in pack)+len(ps)>limit):
            emit()
        # A long numeral or identifier may expand beyond the model context.
        while len(ps)>180:
            cut=ps.rfind(" ",0,180)
            if cut<1:
                cut=180
            pack.append((replace(word,mark="",pause=0),ps[:cut],a))
            emit()
            ps=ps[cut:].lstrip()
        pack.append((word,ps,a))
        if word.pause:
            emit()
    emit()
    if pieces and pieces[-1].lang:
        pieces[-1]=replace(pieces[-1],gap=0)
    return pieces
