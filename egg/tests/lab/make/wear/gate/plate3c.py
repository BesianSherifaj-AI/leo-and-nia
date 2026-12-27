"""Contact sheet from the live page and the two unrounded GPU measurement runs."""
from pathlib import Path
from itertools import groupby
import json,sys
from PIL import Image,ImageDraw,ImageFont
from motion_test import limits

root=Path('work/w3c')
ink='#12202b'
light='#edf4f2'
mint='#8dedd3'
grey='#bbcad6'
warn='#ffbc91'
def new(w,h):
    im=Image.new('RGB',(w,h),ink)
    d=ImageDraw.Draw(im)
    def text(x,y,s,size=26,c=light):
        d.text((x,y),s,font=ImageFont.load_default(size=size),fill=c)
    return im,text

def group(item):
    f=item[1]['spec']
    return f['ids'][0],f['film'],f['view'],f['area']

def strip(tag,frames,columns,tile,margin=20):
    name,action,view,area=group(frames[0])
    subject={'tee':'Crew tee','knit-top':'Red knit','summer-dress':'Summer dress','hoodie':'Hoodie'}[name]
    if area=='knee':subject='Jeans'
    motion=dict(walk='Walk to stop',sit='Bench and rise',squat='Crouch and rise',
                turn='Turn',raise_='Arm up and down',run='Run to stop')
    title=motion['raise_' if action=='raise' else action]
    first=frames[0][1]['spec']
    stride=frames[1][1]['spec']['step']-first['step']
    rows=(len(frames)+columns-1)//columns
    th=round((tile-3)*530/404)
    pitch=th+28
    im,text=new(columns*tile+margin*2,rows*pitch+72)
    text(margin,12,f"{first['who']}   /   {subject}     {title}     {view}",34)
    text(im.width-492,18,f"1.6 m     15:00     every {stride} ticks     /live",24,mint)
    for n,(i,data) in enumerate(frames):
        x=margin+n%columns*tile
        y=61+n//columns*pitch
        tick=data['spec']['step']
        with Image.open(root/f'{tag}-{i:02}.jpg') as pic:
            im.paste(pic.resize((tile-3,th),Image.Resampling.LANCZOS),(x,y))
        text(x+2,y+th+1,str(tick),20,mint if 34<=tick<=82 and action=='walk' else grey)
    return im

def table(before,after):
    old,now=[json.loads((root/f/'summary.json').read_text())['scores'] for f in (before,after)]
    im,text=new(2980,758)
    text(20,8,'W3c    /    Motion at 60 Hz',48)
    text(20,78,'24 continuous clips    /    tee, knit, dress, hoodie and jeans    /    near detail    /    sampled every tick',30,grey)
    text(20,142,'Measured on the GPU',29,mint)
    text(1350,142,'Limit',29,mint)
    text(1680,142,'W3b',29,mint)
    text(2080,142,'W3c',29,mint)
    text(2460,142,'Result',29,mint)
    tests=[('cycle','Cuff excursion over one walking cycle','mm'),('tick','Cuff travel in one tick, all clips','mm'),
      ('height','Mean hem height range over cycle','mm'),('low','Lowest hem point range over cycle','mm'),
      ('width','Larger of hem width and depth changes','%'),
      ('speed','Fastest hem point above faster knee, start to stop','m/s')]
    for k,desc in [('walk','Walk and stop'),('sit','Bench and rise'),('squat','Crouch and rise'),
                   ('raise','Raise and lower'),('turn','Turn'),('run','Run and stop')]:
        tests.append((k,desc+'    /    peak relative to nearest bone','mm'))
    for i,(k,label,unit) in enumerate(tests):
        y=184+i*38
        c=warn if now[k]>limits[k] else mint
        text(20,y,label,28)
        text(1350,y,f'{limits[k]:g} {unit}',28,grey)
        text(1680,y,f'{old[k]:.3f}',28,grey)
        text(2080,y,f'{now[k]:.3f}',28,c)
        text(2460,y,'Over limit' if now[k]>limits[k] else 'Pass',28,c)
    text(20,656,'Cycle 34-82 in green. Cuff centre along the upper arm. Main hem boundary in resident space. Size change relative to the smallest span.',26,grey)
    text(20,698,'Nearest posed bone segment at the end of each tick, using that same bone at both ends. All drawn cloth vertices count, including seams.',26,grey)
    return im

def build(tag,before,after):
    data=json.loads((root/(tag+'-manifest.json')).read_text())
    groups=[list(items) for _,items in groupby(enumerate(data),group)]
    assert len(groups)==13
    proof=[table(before,after)]
    for i,frames in enumerate(groups):
        if i<4:assert [d['spec']['step'] for _,d in frames]==list(range(1,134,3))
        strip(tag,frames,9,292).save(root/f'{tag}-strip{i:02}.jpg',quality=93,subsampling=0)
        proof.append(strip(tag,frames,15,196))
    allpics=Image.new('RGB',(2980,sum(im.height for im in proof)),ink)
    y=0
    for im in proof:
        allpics.paste(im,(0,y))
        y+=im.height
    dest=root.parent/'gateW3c.jpg'
    allpics.save(dest,quality=94,subsampling=0)
    with Image.open(dest) as im:im.verify()
    print(dest,allpics.size,len(data),'frames')

if __name__=='__main__':
    build(*sys.argv[1:4])
