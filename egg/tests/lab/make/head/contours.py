"""Measurements of manually annotated pairs at their original 1024-pixel crop.

Each view has image-left and image-right eyes, or just the visible profile eye.
Eye rows store the inner corner, outer corner and pupil (x,y), visible horizontal
iris span, top and bottom of the aperture and crease height at pupil x. Next
come three (x,y,thickness) triples for the brow start, peak and tail.
Jaw rows store neck span, lower face span, then (x,y) for the exposed ramus,
jaw corner and chin. Profile adds the floor tangent endpoints and the x of
bridge, mid-nose and chin. Null means the feature was obscured.
Iris cover is an estimate from a circular iris. Omit it in profile.
"""
from pathlib import Path
from PIL import Image, ImageDraw
import math,csv,sys,json

root=Path('work/r3')
names=('portrait','left','right','profile')

def metrics(rows,jaw):
    out={}
    for i,r in enumerate(rows):
        ix,iy,ox,oy,cx,cy,d,t,b,c,*brow=r
        suffix='near' if len(rows)==1 else ['image left','image right'][i]
        def add(k,v):out[suffix+' '+k]=v
        if ix is not None:
            add('opening width',abs(ox-ix))
            add('outer tilt deg',math.degrees(math.atan2(iy-oy,abs(ix-ox))))
            add('upper cover',max(0,t-cy+d/2))
            add('lower cover',max(0,cy+d/2-b))
        add('opening height',b-t)
        add('iris span',d)
        add('crease to lash',t-c if c else None)
        for j,k in enumerate(('start','peak','end')):
            for col,field in enumerate(('x','y','thickness')):
                add('brow '+k+' '+field,brow[3*j+col])
        x,y,h,u,v,m,*_=brow
        a=min(1,max(0,(cx-x)/(u-x)))
        add('brow to lid',t-((y+h/2)*(1-a)+(v+m/2)*a))
    if len(rows)==2:out['inner corner distance']=math.dist(rows[0][:2],rows[1][:2])
    n,w,x,y,a,b,c,d,*z=jaw
    out['neck span']=n;out['lower face span']=w
    if a is not None:
        out['jaw corner height']=d-b
        out['jaw angle deg']=math.degrees(math.acos(((x-a)*(c-a)+(y-b)*(d-b))/(math.hypot(x-a,y-b)*math.hypot(c-a,d-b))))
    if z:
        out['floor depth']=z[1]-z[0] if z[1] else None
        for k,t in zip(('bridge','mid-nose','chin'),z[2:]):out['pupil to '+k]=rows[0][4]-t
    return out
def draw(d,eye,jaw,colour):
    def line(a):d.line(a,fill=colour,width=2)
    for row in eye:
        ix,iy,ox,oy,cx,cy,dia,t,b,c,*brow=row
        line([(cx,t),(cx,b)])
        line([(cx-dia/2,cy),(cx+dia/2,cy)])
        if ix is not None:
            line([(ix,iy),(cx,t),(ox,oy),(cx,b),(ix,iy)])
            if c is not None:line([(cx-5,c),(cx+5,c)])
        points=[]
        for k in range(0,9,3):
            x,y,h=brow[k:k+3]
            if x:
                points.append((x,y))
                line([(x,y-h/2),(x,y+h/2)])
        line(points)
    n,w,x,y,a,b,c,h,*z=jaw
    if x:line([(x,y),(a,b),(c,h)])
    if z and z[1]:line([(z[0],h),(z[1],h)])
def compare(stage):
    marks=json.loads(Path(__file__).with_suffix('.json').read_text())
    data=[(k,*v) for k,v in marks.items() if k!='release' or stage!='before']
    ref=data[0][1]
    target=root/stage
    rows=[]
    for who in ref:
        for i,view in enumerate(names):
            values=[]
            filename=f'{who}-{view}.jpg'
            source=target/'outline'/filename
            if who!='nia' or not source.exists():source=target/'final'/filename
            im=Image.open(source).convert('RGB')
            assert im.size==(2048,1024)
            for j,(label,eyes,jaws) in enumerate(data):
                e=eyes[who][i];q=jaws[who][i]
                values.append(metrics(e,q))
                if j==0 or label==stage:
                    offset=0 if j==0 else 1024
                    part=im.crop((offset,0,offset+1024,1024))
                    draw(ImageDraw.Draw(part,'RGBA'),e,q,(44,235,240,212) if j==0 else (255,170,32,220))
                    im.paste(part,(offset,0))
            im.save(target/f'{who}-{view}-contours.jpg',quality=95)
            for metric in values[0]:
                a=[s.get(metric) for s in values]
                delta=abs(a[-1]-a[0]) if None not in (a[0],a[-1]) else None
                rows.append([who,view,metric,*[round(n,2) if n is not None else '' for n in a+[delta]]])
    with open(target/'contours.csv','w',newline='') as f:
        writer=csv.writer(f);writer.writerow(['who','view','measurement (px unless deg)',*[q[0] for q in data],'absolute error']);writer.writerows(rows)
    print(len(rows),'rows',sum(isinstance(row[-1],(int,float)) for row in rows),'comparable')
    for x in rows:
        if x[1] in ('portrait','profile') and x[2] in ('pupil to bridge','image right opening height','image left opening width','floor depth','neck span'):print(*x)
if __name__=='__main__':
    stage=sys.argv[1] if len(sys.argv)>1 else 'release'
    if stage not in ('before','release'):raise ValueError('Use before or release')
    compare(stage)
