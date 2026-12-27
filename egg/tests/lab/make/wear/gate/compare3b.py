"""Lay out matched crops. The original live frames stay beside the contact sheet."""
from pathlib import Path
from statistics import median
import json,sys
from PIL import Image,ImageDraw,ImageFont

out=Path(__file__).resolve().parents[6]/'work'/'w3b'
tag=sys.argv[1] if len(sys.argv)>1 else 'now'
versions=['w2','w3',tag]
data=[json.loads((out/f'{v}-manifest.json').read_text()) for v in versions]
spec=[f['spec'] for f in data[0]]
assert len(spec)==57 and all(s['distance']==1.6 for s in spec)
for label,frames in zip(versions,data):
    assert [f['spec'] for f in frames]==spec
    assert all(f['quality']=='high' and set(f['spec']['ids'])<=set(f['pieces']) for f in frames)
    times=[f['gpuMs']['total'] for f in frames if f.get('gpuMs',{}).get('total')]
    if times: print(label,len(times),'GPU median, p95 ms',round(median(times),2),round(sorted(times)[int(.95*(len(times)-1))],2))

names=['Leo   /   Crew tee','Nia   /   Knit top','Leo   /   Training shirt','Nia   /   Training shirt',
       'Nia   /   Dress','Leo   /   Squat','Leo   /   Run','Nia   /   Bench','Nia   /   Stride']
sections=[('01    Hanging sleeves and the crew cuff in a squat',range(6)),
          ('02    Lower back and waist',[0,5,6,7,4]),('03    Walking hem',[8]),
          ('04    Pose controls',[9])]
def region(section,item):
    if section==0:return 0,132,808,771
    if section==1:
        middle={0:725,5:681,6:600,7:564,4:690}[item]
        return 98,middle-172,710,middle+172
    if section==2:return 15,133,793,960
    return 0,0,808,1060

bg='#12191e'
paper=Image.new('RGB',(2976,11800),bg)
draw=ImageDraw.Draw(paper)
def text(x,y,s,size=22,color='#ebf0f2'):
    draw.text((x,y),s,font=ImageFont.load_default(size=size),anchor='lt',fill=color)
def xat(group,column):return 24+group*984+column*324
y=start=0
for sec,(title,items) in enumerate(sections):
    begin=y
    text(24,y+24,title,34,'#f3cf96')
    text(2290,y+31,'W3b     /     LIVE     /     1.6 m     /     Matched views',23,'#afc4cd')
    y+=83
    for item in items:
        box=region(sec,item)
        height=round(316*(box[3]-box[1])/(box[2]-box[0]))
        for light in ([0,1] if item<9 else [0]):
            for group in range(3):
                i=item*6+3*light+group
                t=spec[i]
                view=['Front','Side','Back'][group] if item!=9 else ['Squat','Bench','Raised arms'][group]
                label=names[item] if item!=9 else 'Retained poses'
                text(xat(group,0),y,label+'     /     '+view+'     /     '+['15:00','20:30'][light],20,'#afc4cd')
                for column,version in enumerate(versions):
                    x=xat(group,column)
                    text(x,y+32,['W2','W3','Now'][column],20,'#e5be89' if column==2 else '#f9f9f5')
                    with Image.open(out/f'{version}-{i:02d}.jpg') as im:
                        assert im.size==(808,1060)
                        paper.paste(im.crop(box).resize((316,height),Image.Resampling.LANCZOS),(x,y+60))
            y+=height+83
        if item in (1,3,5) and sec==0:
            paper.crop((0,start,paper.width,y)).save(out/f'{tag}-cuffs{item}.jpg',quality=96,subsampling=0)
            start=y
    if sec>0:paper.crop((0,begin,paper.width,y)).save(out/f'{tag}-point{sec+1}.jpg',quality=96,subsampling=0)
assert y<=paper.height
dst=out.parent/'gateW3b.jpg' if tag=='now' else out/f'{tag}-plate.jpg'
paper.crop((0,0,paper.width,y)).save(dst,quality=96,subsampling=0)
print(dst,paper.width,y)
