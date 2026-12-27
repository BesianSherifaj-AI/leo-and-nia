"""Find likely pinches in a rebuilt head before bone and shader corrections."""
from pathlib import Path
import sys
import numpy as np

HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE.parent))
from rig import readglb
from review import both,feelings


def scan(path):
    glb,get,_=readglb(path)
    head=next(m for m in glb['meshes'] if m['name']=='Near_Head')
    prim=head['primitives'][0]
    p,n=[get(prim['attributes'][k]).astype(float) for k in ('POSITION','NORMAL')]
    triangles=get(prim['indices']).reshape(-1,3)
    targets=dict(zip(head['extras']['targetNames'],prim['targets'],strict=True))
    targets.update(head['extras']['eggDeformations'])

    def area(v):
        a,b,c=v[triangles].transpose(1,0,2)
        return np.cross(b-a,c-a)

    def opposed(face,normal):
        return (face*normal[triangles].mean(1)).sum(1)<=0

    rest=area(p)
    size=np.linalg.norm(rest,axis=1)
    # A crease can already have opposing interpolated normals at rest.
    # Only report new disagreements and retain their area for triage.
    existing=opposed(rest,n)

    def measure(values):
        q=p.copy()
        r=n.copy()
        for name,weight in values.items():
            move=targets[name]
            q+=weight*get(move['POSITION'])
            if 'NORMAL' in move:
                r+=weight*get(move['NORMAL'])
        face=area(q)
        bad=opposed(face,r)&~existing
        pinched=np.linalg.norm(face,axis=1)<.1*size
        return int(bad.sum()),int(pinched.sum()),round(float(size[bad].sum()*5e5),2)

    print(path.name,len(p),'vertices,',len(triangles),'triangles,',existing.sum(),'opposed at rest')
    print('Each result gives new disagreements, triangles below 10% area, affected rest area in mm2')
    singles={k:measure({k:1}) for k in targets}
    flagged={k:v for k,v in singles.items() if v[0] or v[1]}
    print(len(flagged),'of',len(singles),'single controls flagged at full weight')
    for key in sorted(flagged,key=lambda k:-flagged[k][2])[:6]:
        print(key,flagged[key])
    poses=dict(feelings,closedSmile=both(eyeBlink=1.,mouthSmile=.9),
               openSmile=dict(jawOpen=.9,**both(mouthSmile=.9)))
    for key,pose in poses.items():
        print(key,measure(pose))


if __name__=='__main__':
    paths=[Path(s) for s in sys.argv[1:]]
    for path in paths or [HERE.parents[3]/'web/models'/f'head-{who}.glb' for who in ('nia','leo')]:
        scan(path)
