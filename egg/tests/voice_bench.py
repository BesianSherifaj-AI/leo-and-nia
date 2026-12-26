"""Measure real local speech or explicitly labelled replay/stand-in data in work/voice."""
import argparse
import csv
import io
import json
import os
from pathlib import Path
import sys
import time
import wave

os.environ["OPENBLAS_NUM_THREADS"]="1"
os.environ["OMP_NUM_THREADS"]="1"
ROOT=Path(__file__).resolve().parents[2]
sys.path[:0]=[str(ROOT/"egg"),str(Path(__file__).resolve().parent)]
import numpy as np
import psutil
from scipy import signal
import express
from tts.audio import RATE, loudness, pitch_track, wav
from tts.engine import DEFAULT, Engine
from tts.fallback import enhance
from tts.plan import SOUNDS

OUT=ROOT/"work"/"voice"
OUT.mkdir(parents=True,exist_ok=True)
LINES={
    "plain":"Good morning. The window is open and the grass is still wet.",
    "question":"Can you hear the rain on the roof?",
    "joke":"[joking voice] I fixed the clock. [pause .3s] Now it has all the time in the world.",
    "whisper":"[whisper] Listen. There's a tiny sound just behind the door.",
    "sad":"[sad voice] I wish we had a little more time. [trail off] Maybe tomorrow.",
    "numbers":"At 8:05, the box weighed 3.5 kg and the room was 21°C.",
    "albanian":"Përshëndetje! Si je sot? Faleminderit shumë.",
    "code":"Set count = 12, then print totalCount and save main.py.",
    "story":"At dawn the path was empty. A breeze moved through the grass, and we walked out to the gate. I looked back once. The whole sky was reflected in the glass, even the first faint line of sunlight above the trees.",
    "laugh":"[laugh aloud] You found my missing sock! [giggle] It was in my shoe."
}


def samples(data):
    with wave.open(io.BytesIO(data)) as f:
        return np.frombuffer(f.readframes(f.getnframes()),"<i2").astype(np.float32)/32768,f.getframerate()


def metrics(label,data,elapsed=None,first=None,alignment="",memory=None):
    x,sr=samples(data)
    seconds=len(x)/sr
    if sr!=RATE:
        x=signal.resample_poly(x,RATE//np.gcd(RATE,sr),sr//np.gcd(RATE,sr))
    f0=pitch_track(x)
    f0=f0[f0>0]
    freq,power=signal.welch(x,RATE,nperseg=min(1024,len(x)))
    total=max(1e-12,float(power.sum()))
    peak=float(abs(x).max())
    active=np.flatnonzero(abs(x)>.005)
    return dict(file=label,seconds=round(seconds,3),rtf=round(elapsed/seconds,4) if elapsed else "",
                first_ms=round(1000*(first+(active[0]/RATE if len(active) else 0)),1) if first is not None else "",
                peak_MB=memory or "",alignment=alignment,LUFS=round(loudness(x),2),peak=round(peak,4),
                median_hz=round(float(np.median(f0)),1) if len(f0) else "",
                span_hz=round(float(np.ptp(np.percentile(f0,[10,90]))),1) if len(f0) else "",
                centroid_hz=round(float((freq*power).sum()/total)),above_5k_pct=round(float(power[freq>5000].sum()/total*100),3))


def peak_mb():
    mem=psutil.Process().memory_info()
    return round(getattr(mem,"peak_wset",mem.rss)/1e6,2)


def record(engine,who,tag,text,name="",prefix=""):
    row=express.read(text)
    start=time.perf_counter()
    chunks=[]
    parts=[]
    first=None
    for data,line,more in engine.clips(who,str(row),name,tone=row.tone):
        if first is None:
            first=time.perf_counter()-start
        chunks.append(data)
        parts.append(line)
    elapsed=time.perf_counter()-start
    memory=peak_mb()
    if not chunks:
        raise ValueError("No audio for "+tag)
    data=wav(np.concatenate([samples(d)[0] for d in chunks]))
    label=prefix+who.lower()+"-"+tag
    (OUT/(label+".wav")).write_bytes(data)
    (OUT/(label+".json")).write_text(json.dumps(dict(text=str(row),clips=parts),ensure_ascii=False),encoding="utf-8")
    return metrics(label,data,elapsed,first,"+".join(sorted({p["alignment"] for p in parts})),memory)


def replay():
    from test_tts import LocalModels
    fixture=LocalModels("test_inference")
    fixture.setUp()
    try:
        for who in ("Leo","Nia"):
            yield record(fixture.engine,who,"interfaces","Hello Leo! Si je?",prefix="standin-")
            for sound in SOUNDS:
                cue="laugh aloud" if sound=="laugh" else sound
                yield record(fixture.engine,who,sound,"["+cue+"]",prefix="procedural-")
    finally:
        fixture.doCleanups()
    for path in sorted((ROOT.parent/"share"/"voice").glob("*.wav")):
        data=path.read_bytes()
        raw=json.loads(path.with_suffix(".json").read_text(encoding="utf-8-sig"))
        label="replay-"+path.stem
        (OUT/(label+".wav")).write_bytes(data)
        yield metrics(label,data,alignment="recorded SAPI")
        if path.stem.endswith("-plain"):
            who=path.stem.split("-")[0].title()
            timeline={"seconds":raw["bytes"]/44100,
                      "words":[[int(e[2])/44100,e[3]-raw["xml"].index(raw["text"].split()[0]),e[4]] for e in raw["events"] if e[0]=="word"],
                      "shapes":[[int(e[2])/44100,e[6]] for e in raw["events"] if e[0]=="viseme"]}
            for style in ("whisper","sad","joking"):
                start=time.perf_counter()
                enhanced,_=enhance(who,raw["text"],[{"at":1,"style":style}],data[44:],timeline)
                elapsed=time.perf_counter()-start
                name=label+"-"+style
                (OUT/(name+".wav")).write_bytes(enhanced)
                yield metrics(name,enhanced,elapsed,alignment="SAPI + DSP",memory=peak_mb())


def live(root):
    engine=Engine(root)
    print("English styles",sorted(engine.styles),"loaded at",peak_mb(),"MB")
    for lang in ("en","sq"):
        start=time.perf_counter()
        engine.prepare(lang)
        print(lang,"load",round(time.perf_counter()-start,3),"s peak",peak_mb(),"MB")
    for who in ("Leo","Nia"):
        for tag,text in LINES.items():
            yield record(engine,who,tag,text)
        for name in (("am_michael","am_fenrir") if who=="Leo" else ("af_heart","af_bella")):
            if name in engine.styles:
                yield record(engine,who,"variant-"+name,LINES["plain"],name)


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root",type=Path,default=DEFAULT)
    parser.add_argument("--fixtures",action="store_true",help="Use replay and test models instead of installed speech")
    args=parser.parse_args()
    if not args.fixtures and not args.root.is_dir():
        sys.exit("Missing local voice files. No acceptance WAVs written.")
    path=OUT/("fixtures.csv" if args.fixtures else "voices.csv")
    with path.open("w",encoding="utf-8",newline="") as f:
        for i,row in enumerate(replay() if args.fixtures else live(args.root)):
            if not i:
                writer=csv.DictWriter(f,fieldnames=row.keys())
                writer.writeheader()
            writer.writerow(row)
            f.flush()
    print(path)
