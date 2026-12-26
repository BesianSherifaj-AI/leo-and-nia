"""Reproduce the lab photographs from four neighbouring real SAPI events and sample energy."""
import json
from pathlib import Path
import subprocess
import sys
from urllib.parse import urlencode
import wave
import numpy as np

ROOT=Path(__file__).resolve().parents[2]
SHARE=ROOT.parent/"share"/"voice"
OUT=ROOT/"work"/"voice"
OUT.mkdir(parents=True,exist_ok=True)
LABELS="sil AH AA AW EH ER EE OO OH OW OI AI H R L S SH TH FV DT KG MBP".split()


def view(target,cam,light,who):
    options=[]
    for path in SHARE.glob(who+"*.json"):
        raw=json.loads(path.read_text(encoding="utf-8-sig"))
        events=[e for e in raw["events"] if e[0]=="viseme"]
        for i,e in enumerate(events):
            if e[6]==target:
                options.append((e[3],i,path,events))
    if not options:
        return view(target,cam,light,"nia" if who=="leo" else "leo") if any(
            e[0]=="viseme" and e[6]==target for p in SHARE.glob("*.json") for e in json.loads(p.read_text(encoding="utf-8-sig"))["events"]) else None
    _,i,path,events=max(options,key=lambda o:o[0])
    with wave.open(str(path.with_suffix(".wav"))) as f:
        pcm=np.frombuffer(f.readframes(f.getnframes()),"<i2").astype(float)/32768
        sr=f.getframerate()
    phones=[]
    for e in events[max(0,i-2):i+3]:
        start=int(e[2])//2
        end=start+round(e[3]*sr/1000)
        rms=np.sqrt(np.mean(pcm[start:end]**2)) if start<len(pcm) else 0
        phones.append([int(e[2])/44100,e[6],"",0,round(8*rms/(1+5*rms),4)])
    t=int(events[i][2])/44100+events[i][3]/2000
    line=dict(seconds=len(pcm)/sr,phones=phones,shapes=[p[:2] for p in phones])
    label=f"{path.stem}  {t:.3f} s  /{LABELS[target]}/"
    return urlencode(dict(who=who,cam=cam,light=light,line=json.dumps(line,separators=(',',':')),t=t,label=label))


if __name__=="__main__":
    groups=[[21,18,7,2],[14,17,8,6],[15,16,19,20]]
    index=int(sys.argv[1])
    queries=[view(i,cam,light,who) for i,cam,light,who in zip(groups[index],
             ["face","face","face","bust" if index==2 else "face"],["day","warm","day","night" if index else "warm"],
             ["leo","nia","nia","leo"])]
    if None in queries:
        print("Available targets",sorted({e[6] for p in SHARE.glob("*.json") for e in json.loads(p.read_text(encoding="utf-8-sig"))["events"] if e[0]=="viseme"}))
        sys.exit(1)
    subprocess.run([sys.executable,"-X","utf8","../tools/shot.py",".","work/voice/"+sys.argv[2]+".jpg","--page","tests/lab/voice.html","--size","1024",*queries],cwd=ROOT,check=True)
