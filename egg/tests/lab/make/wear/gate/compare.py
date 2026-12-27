"""Matched photographic contact sheets for W3. Only resize the full live frames."""
from pathlib import Path
import json,sys
from PIL import Image,ImageDraw,ImageFont

out=Path(__file__).resolve().parents[6]/'work'/'w3'
names=['Overhead reach','Knee bend','Summer dress','Set-in shoulder','Back of the knit','Neck opening']
groups=[[0,1],[2,3,4],[5,6,7],[8],[9,10],[11,12]]
items=['Leo  /  crew tee','Nia  /  red knit','Deep squat  /  denim','Bench  /  slim jeans','Run  /  denim',
       'Bench','Stride','Deep squat','Leo  /  crew tee','Nia  /  red knit','Nia  /  pullover','Leo  /  crew tee','Nia  /  red knit']
titles=['Crew tee','Hoodie','Jeans','Chinos','Sneakers','Red knit','Cream knit','Slim jeans','Dress','Ankle boots','Training shirt','Training shorts']
old=json.loads((out/'before-manifest.json').read_text())
tag=sys.argv[1] if len(sys.argv)>1 else 'after'
new=json.loads((out/(tag+'-manifest.json')).read_text())
assert len(old)==78 and len(new)==90
assert [v['spec'] for v in old]==[v['spec'] for v in new[:78]]
assert len({s['spec']['ids'][0] for s in new[78:]})==12
assert all(v['quality']=='high' for v in old+new)
def latency(frames):
    from statistics import median
    values=[f['gpuMs']['total'] for f in frames[:78] if f.get('gpuMs',{}).get('total')]
    if values:return len(values),round(median(values),3),round(sorted(values)[int(.95*(len(values)-1))],3)
print('GPU frame samples, median, p95 ms',latency(old),latency(new))
bg='#11181b';gold='#f4c683';white='#f5f4ed';grey='#b6c4c7'
def page(batch,path,width=398,shelf=False):
    gutter=10
    gap=24
    height=round(width*1060/808)
    W=6*width+3*gutter+4*gap
    track=height+54
    H=88+sum(70+2*len(groups[n])*track for n in batch)+(2*track+80 if shelf else 0)
    paper=Image.new('RGB',(W,H),bg)
    draw=ImageDraw.Draw(paper)
    def put(x,y,text,size=23,color=white):
        draw.text((x,y),text,font=ImageFont.load_default(size=size),fill=color,anchor='lt')
    def tile(j,y,version,i):
        x=gap+(j//2)*(width*2+gap+gutter)+j%2*(width+gutter)
        with Image.open(out/f'{version}-{i:02d}.jpg') as im:
            paper.paste(im.resize((width,height),Image.Resampling.LANCZOS),(x,y+35))
        return x
    put(gap,23,'W3    /    Wardrobe in motion',40)
    put(W-740,35,'LIVE      /      1.6 m     /     Fixed camera pairs     /     Before and after',23,grey)
    y=88
    for g in batch:
        put(gap,y+12,f'0{g+1}    /    '+names[g],33,gold)
        y+=70
        for item in groups[g]:
            for light in range(2):
                for view in range(3):
                    i=item*6+light*3+view
                    for side,version in enumerate(['before',tag]):
                        x=tile(view*2+side,y,version,i)
                        if not side:put(x,y,items[item]+'    /    '+['15:00','20:30'][light],21,grey)
                        else:put(x,y,['Front','Side','Back'][view]+'     /     W2   /   W3',22)
                y+=track
    if shelf:
        put(gap,y+12,'07    /    Twelve pieces at 2 m',33,gold)
        y+=70
        for j in range(12):
            x=tile(j%6,y,tag,j+78)
            put(x,y,titles[j])
            if j%6==5:y+=track
    paper.save(path,quality=94,subsampling=0)
    print(path.name,paper.size)
    paper.close()
for n in range(6):page([n],out/f'{tag}-point{n+1}.jpg',424)
page(range(6),out.parent/'gateW3.jpg',402,True)
