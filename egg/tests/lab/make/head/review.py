"""Bounded contact sheets. Each request uses at most four views of one scene."""
import argparse,json,subprocess,sys
from pathlib import Path
from urllib.parse import urlencode
from PIL import Image,ImageChops

OUT=Path('work/r3/release')
PAGE='tests/lab/make/head/portrait.html'

def query(**args):
    return urlencode({k:json.dumps(v,separators=(',',':')) if isinstance(v,(dict,list)) else v
                      for k,v in args.items()},safe=',')

def both(**kw):
    return {k+s:v for k,v in kw.items() for s in ('Left','Right')}

feelings={
    'smile':both(mouthSmile=.74,cheekSquint=.25,eyeSmile=.16),
    'laugh':dict(**both(mouthLaugh=.83,cheekSquint=.37,eyeSquint=.12),jawOpen=.21),
    'surprise':dict(**both(eyeWide=.76,browOuterUp=.74),browInnerUp=.58,jawOpen=.55,mouthFunnel=.26),
    'sadness':dict(**both(mouthSorrow=.55,mouthFrown=.4,browKnit=.32),browInnerUp=.81),
    'anger':both(browDown=.83,browKnit=.56,eyeSquint=.40,mouthPress=.55),
    'disgust':both(noseSneer=.72,noseWrinkle=.48,mouthUpperUp=.62,eyeSquint=.25),
    'fear':dict(**both(eyeWide=.56,browOuterUp=.34,browKnit=.48,mouthStretch=.55),browInnerUp=.55,jawOpen=.29),
    'relief':both(eyeBlink=1.,mouthSmile=.31,cheekSquint=.11)}
sounds={k:{'viseme_'+k:.94} for k in ('PP','FF','TH','SS','aa','E','oh','ou')}

def shoot(path,views,n=4,page=PAGE,size='1024',js=None):
    path.parent.mkdir(parents=True,exist_ok=True)
    cmd=[sys.executable,'../tools/shot.py','.',str(path),'--size',size,'--page',page]
    if js:cmd+=['--js',js]
    run=subprocess.run(cmd+views,check=True,capture_output=True,text=True)
    records=run.stdout.strip().splitlines()
    meta=json.loads(records[-1])
    # The joined lab tries the optional strand module on every fresh page.
    # Leave every resource warning visible in the log for diagnosis.
    with (OUT/'shots.jsonl').open('a',encoding='utf8') as log:
        log.write(json.dumps(dict(path=str(path),views=views,result=meta,values=records[:-1]))+'\n')
    w,_,h=size.partition('x')
    assert meta.get('saved') and meta['size']==[n*int(w),int(h or w)],meta
    errors=list(meta.get('errors',[]))
    if len(errors)==1 and '404 (File not found)' in errors[0] and not Path('egg/web/hair.js').exists():
        errors.clear()
    if errors:raise RuntimeError(errors)
    if js:
        values=list(map(json.loads,records[:-1]))
        assert values
        if 'bodiesReady' in js:assert len(values)==n and all(v[0] for v in values)
        if 'verify()' in js:assert all(v['verified'] for v in values)
    print(path,meta['size'],meta['seconds'],flush=True)

def acting(who,yaw,kind,items):
    for i in range(0,len(items),4):
        keys=list(items)[i:i+4]
        take=[items[k] for k in keys]
        path=OUT/'acting'/f'{who}-{yaw}-{kind}-{i//4+1}.jpg'
        shoot(path,[query(who=who,yaw=yaw,light='day',take=take)+'@0,1,2,3'],
              js='window.lab.info()')
        sheet=Image.open(path)
        frames=[sheet.crop((1024*j,0,1024*(j+1),1024)) for j in range(4)]
        for j in range(1,4):
            assert ImageChops.difference(frames[j-1],frames[j]).getbbox(),keys[j]
        path.with_suffix('.txt').write_text('   '.join(keys)+'\n')

def room():
    # The two close views share one standing pose with the wider pair.
    for hour in (15,17.5,22):
        views=[]
        for x,y,dist,fov in ((.38,1.575,.6,34),(-.38,1.592,.6,34),
                             (0,1.54,1.6,30),(0,1.45,3,34)):
            views.append(f'pos={x},{y},{2.08-dist:.2f}&at={x},{y},2.08&fov={fov}&hour={hour}'
                         '&quality=high&put={"Leo":[-0.38,2.2,0],"Nia":[0.38,2.2,0]}')
        shoot(OUT/'orchard'/f'{hour}.jpg',views,page='tests/lab/room.html',size='1600x900',
              js='[window.lab.info().bodiesReady,window.lab.info().triangles,window.lab.info().calls]')

def distance():
    for quality in ['high','medium']:
        views=[]
        for hour in (14,23):
            for distance in (1.5,3):
                # Both pupils lie 12 cm ahead of their root. The camera
                # looks along +Z with the residents looking down -Z.
                views.append('pos=0,1.59,'+str(round(2.2-.12-distance,2))+
                    '&at=0,1.52,2.08&fov=43&hour='+str(hour)+'&quality='+quality+
                    '&put={"Leo":[-0.38,2.2,0],"Nia":[0.38,2.2,0]}')
        shoot(OUT/'room'/f'{quality}.jpg',views,page='tests/lab/room.html',size='1280x720',
              js='[window.lab.info().bodiesReady,window.lab.info().triangles,window.lab.info().calls]')

def collar():
    for who in ('nia','leo'):
        views=[]
        for cut,skin,yaw,detail in [('casual','#5c3626',0,'near'),('sporty','#f6cdbc',30,'near'),
                                    ('evening','#5c3626',-32,'near'),('evening','#f6cdbc',72,'far')]:
            views.append(query(who=who,look=dict(outfit=cut,skin=skin,style='bald'),
                               focus=1.35,height=1.54,distance=3.8,yaw=yaw,detail=detail))
        shoot(OUT/'collar'/f'{who}.jpg',views,js='window.lab.verify()')

def matched(who,outline=False):
    # Use the fitted camera, including its roll, for both sides of every
    # comparison. Never align or scale individual features after rendering.
    cams=json.loads(Path('work',who+'-cameras.json').read_text())
    poses=[('portrait','original',543,577,1086),('left','neutral',815,348,544),
           ('right','neutral',271,1072,544),('profile','angles',271,310,544)]
    directory=OUT/('outline' if outline else 'final')
    views=[]
    for key,_,x,y,size in poses:
        r,t=cams[key]
        v={}
        if key=='portrait':
            v=(dict(mouthSmileLeft=.44,mouthSmileRight=.38,**both(cheekSquint=.11)) if who=='nia'
               else dict(mouthSmileLeft=.13,mouthSmileRight=.08))
        views.append(query(who=who,look={'style':'bald'} if outline else {},
                           basis=','.join(map(str,r[0]+r[1]+t+[x,y,size])),v=v))
    shoot(directory/(who+'.jpg'),views)
    sheet=Image.open(directory/(who+'.jpg'))
    for i,(key,source,x,y,size) in enumerate(poses):
        path=(Path('../share/faces',who+'.png') if source=='original' else
              Path(__file__).with_name(who+'-'+source+'.webp'))
        ref=Image.open(path).convert('RGB')
        half=size//2
        crop=ref.crop((x-half,y-half,x+half,y+half))
        pair=Image.new('RGB',(2048,1024))
        pair.paste(crop.resize((1024,1024),Image.Resampling.LANCZOS))
        pair.paste(sheet.crop((1024*i,0,1024*(i+1),1024)),(1024,0))
        pair.save(directory/(who+'-'+key+'.jpg'),quality=96)

def cast():
    # Same two skeletons, camera, wardrobe and lighting. No separate art.
    for who,faces in {
        'nia':[
        (20,'#f4c6ac',[-.86,.91,-.52,.7,.64,.68,.44,-.56,0,.06,.8,0]),
        (38,'#914e36',[.74,-.27,.66,-.81,-.51,-.36,-.62,.74,.4,-.08,-.65,0]),
        (62,'#c48d68',[.53,-.87,.35,-.34,.08,.46,.8,.31,.93,.11,-.4,0])],
        'leo':[
        (24,'#693e2a',[-.42,.78,.9,.81,.67,-.36,.28,-.5,.09,-.04,-.5,-.47]),
        (46,'#e7ae8a',[.95,.71,-.91,.18,-.43,.92,-.69,-.87,.58,-.09,.9,.89]),
        (65,'#a46d51',[-.95,-.71,.22,-.95,-.84,-.6,.8,.94,1,.21,-.6,-.2])],
        }.items():
        views=[query(who=who,face=sliders,look=dict(skin=colour),distance=1.48)
               for _,colour,sliders in faces]
        shoot(OUT/'cast'/f'{who}.jpg',views,3)
        (OUT/'cast'/f'{who}.json').write_text(json.dumps(faces,indent=2))

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('stage',choices=['nia','leo','room','distance','cast','controls','collar','matched'])
    a=parser.parse_args()
    if a.stage=='room':room()
    elif a.stage=='distance':distance()
    elif a.stage=='matched':
        matched('nia',outline=True)
        for who in ('nia','leo'):matched(who)
    elif a.stage=='collar':collar()
    elif a.stage=='cast':cast()
    elif a.stage=='controls':
        for who in ['nia','leo']:
            controls=[both(mouthSmile=.8),both(cheekSquint=.8),both(eyeSquint=.8),both(mouthUpperUp=.8)]
            shoot(OUT/'acting'/f'{who}-solo.jpg',[query(who=who,take=controls)+'@0,1,2,3'])
            combined=[dict(browInnerUp=.84),dict(**both(mouthSmile=.71,eyeSquint=.16,cheekSquint=.21,mouthUpperUp=.19),
                browInnerUp=.13,viseme_aa=.57),both(eyeBlink=1),dict(eyeBlinkLeft=1,mouthSmileLeft=.42)]
            shoot(OUT/'acting'/f'{who}-combined.jpg',[query(who=who,yaw=16,take=combined)+'@0,1,2,3'])
    else:
        for yaw in (0,35):
            acting(a.stage,yaw,'sounds',sounds)
            acting(a.stage,yaw,'feelings',feelings)
