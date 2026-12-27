"""Render authored face clips and voice events through the shared lab service.
From a team checkout run py -3.11 egg/tests/lab/face_clips.py gallery
or use still, bench, ui or an integer batch index (0..5).
"""
from pathlib import Path
import json
import shutil
import sys
import tempfile
import wave
import subprocess
from urllib.parse import urlencode
import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / 'egg'))
from express import read
VOICE = ROOT.parent / 'share' / 'voice'
OUT = ROOT / 'work' / (sys.argv[2] if len(sys.argv)>2 else 'face')
OUT.mkdir(parents=True,exist_ok=True)
# Test performances only. Residents see no presets or directions from the lab.
TAKES = ['doubt','genuine smile','anger','shyness','surprise','disgust','sadness',
         'polite smile','tiredness','fear','smirk','laugh','concentration','relief',
         'pout','pride','boredom','wink','grin','yawn','leo-plain','nia-plain']


def voice(name):
    raw = json.loads((VOICE/(name+'.json')).read_text(encoding='utf-8-sig'))
    with wave.open(str(VOICE/(name+'.wav'))) as f:
        pcm=np.frombuffer(f.readframes(f.getnframes()),'<i2').astype(float)/32768
        sr=f.getframerate()
    phones=[]
    for e in raw['events']:
        if e[0]!='viseme':
            continue
        start=int(e[2])//2
        end=start+round(e[3]*sr/1000)
        rms=np.sqrt(np.mean(pcm[start:end]**2)) if start<len(pcm) else 0
        phones.append([start/sr,e[6],'',0,round(8*rms/(1+5*rms),4)])
    return dict(seconds=len(pcm)/sr,phones=phones)


def view(index,cam='face',light='day',sheet=False,who=None):
    take=TAKES[index]
    params=dict(capture=1,who=who or ('leo' if index%2==0 else 'nia'),cam=cam,light=light)
    if sheet:
        params['sheet']=1
    if index>=20:
        line=voice(take)
        params['line']=json.dumps(line,separators=(',',':'))
        params['seek']=max(0,next((p[0] for p in line['phones'] if p[1]==21),.7)-.24)
        take='genuine smile .72' if index==20 else 'left zygomaticus major .45'
    elif take not in ['wink','yawn']:
        take+=' 1'
    params['cues']=json.dumps(read('['+take+']').express,separators=(',',':'))
    return urlencode(params)


def shot(name,views,size='1024',js=None):
    dest=OUT/(name+'.jpg')
    if preview:
        views=[v+'&preview='+preview for v in views]
        js=js or "performance.getEntriesByType('resource').filter(e=>e.name.includes('face-preview-')).map(e=>e.name.split('/').pop())"
    cmd=[sys.executable,'-X','utf8','../tools/shot.py','.',str(dest.relative_to(ROOT)),'--size',size,
         '--page','tests/lab/face.html',*views]
    if js:
        cmd+=['--js',js]
    subprocess.run(cmd,cwd=ROOT,check=True)
    return dest


def batch(n):
    ids=list(range(n*4,min(22,n*4+4)))
    path=shot('batch'+str(n),[view(i,sheet=True) for i in ids],'1536x1152')
    with Image.open(path) as src:
        for j,i in enumerate(ids):
            clip=src.crop((1536*j,0,1536*(j+1),1152))
            clip.save(OUT/f'clip{i+1:02}.jpg',quality=96)


def board():
    board=Image.new('RGB',(5*320,4*340),'#191e23')
    for i in range(20):
        with Image.open(OUT/f'clip{i+1:02}.jpg') as clip:
            col,row=(8 if i==17 else 10)%4,(8 if i==17 else 10)//4
            cell=clip.crop((384*col,384*row,384*(col+1),384*(row+1)))
            x,y=i%5*320,i//5*340
            board.paste(cell.resize((320,320),Image.Resampling.LANCZOS),(x,y))
            ImageDraw.Draw(board).text((x+8,y+322),str(i+1),fill='white')
    board.save(OUT/'blind.jpg',quality=96)


def main():
    mode=sys.argv[1]
    if mode=='gallery':
        for i in range(6):
            batch(i)
        board()
    elif mode=='board':
        board()
    elif mode=='still':
        shot('still',[view(1),view(5,'three','warm',who='leo'),view(6,'face','night'),view(11,'bust','day')])
    elif mode=='ui':
        shot('ui',['who=nia&cam=face'],'1440x1024',"document.querySelectorAll('input[type=range]').length")
    elif mode=='bench':
        shot('bench',[view(1,who='both')],'768',"window.lab.benchmark()")
    else:
        batch(int(mode))


if __name__=='__main__':
    preview=None
    shared=ROOT.parent/'share'/'person2'
    if (shared/'READY-head').exists() and '--current' not in sys.argv:
        # The photo service serves egg/ only. Stage copies beside the test
        # for this run, without replacing either installed portrait.
        with tempfile.TemporaryDirectory(prefix='face-preview-',dir=Path(__file__).parent) as path:
            preview=Path(path).name
            for who in ('nia','leo'):
                shutil.copyfile(shared/f'head-{who}.glb',Path(path)/f'head-{who}.glb')
            main()
    else:
        main()
