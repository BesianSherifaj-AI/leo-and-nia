"""Relax the raised, skinned sleeve on the fitted rig in model space.

Use the overhead readback from gate/vertices.py after the first press. The
three signed channels belong to the reach field. Store millimetre-scale changes
there so standing, sitting and running keep their original fold bakes.
"""
from pathlib import Path
import json,struct,zlib,sys
import numpy as np
from scipy.spatial import cKDTree
from refine import smooth,blur,fade,fold

def field(data,who,name,poses):
    def read(stem,width=3,dtype='f'):
        return np.fromfile(data/stem,dtype).reshape(-1,width)
    prefix=who+'-Wear_'+name
    p=read(prefix+'.bind')
    tags=read(prefix+'.trim',2)
    triangles=read(prefix+'.idx',3,'I')
    pose=read(who+'-3-'+name+'.pos',4)[:,:3]
    size=len(p)
    t=triangles[(tags[triangles,1]==0).all(1)]
    mean=smooth(t,size)
    arm=next(a['joints'] for a in poses if a['who']==who and a['i']==3)
    # Let the overstrained transition between the moving cap and the yoke
    # share load with its neighbours. Hold the pocket and neck binding fixed.
    ux=p[:,0]+.015
    s=.924 if who=='nia' else 1.
    armpit=fade(.097,.184,abs(ux)/s)*fade(.166,.362,(p[:,1]-arm['pelvis'][1])/s)
    rim=(tags[:,0]>.97)&(tags[:,1]==0)
    pressure=fade(.081,.164,abs(ux)/s)*fade(.18,.32,(p[:,1]-arm['pelvis'][1])/s)
    press=(tags[:,1]==0)*pressure*(mean.getnnz(axis=1)>0)
    guide=pose.copy().astype(float)
    for side,sign in [('l',1),('r',-1)]:
        root=np.array(arm['upperarm_'+side])
        axis=np.array(arm['lowerarm_'+side])-root
        axis/=np.linalg.norm(axis)
        along=(pose-root)@axis
        gap=pose-root-along[:,None]*axis
        width=np.maximum(.001,np.linalg.norm(gap,axis=1))
        radial=gap/width[:,None]
        sel=(ux*sign>0)*fade(-.116,-.018,along)*fade(.157,.097,along)
        sideFold=along+.38*gap[:,2]-.13*gap[:,0]*sign
        pleat=.0047*fold(sideFold-.030,.018)-.0037*fold(sideFold-.066,.023)
        target=(.065 if who=='leo' else .054)+pleat
        move=sel*(.64*fade(-.074,.035,along)*np.clip(target-width,-.021,.023)+pleat)
        guide+=radial*move[:,None]
        # The slack that used to pull a straight line to the waistband
        # gathers beside the armhole. The cuff itself remains free.
        carry=fade(.23,-.022,along)*fade(-.263,-.138,along)*armpit*(ux*sign>0)
        guide[:,1]+=.034*carry
    hold=fade(.58,.99,tags[:,0])
    guide+=((pose-guide)*hold[:,None])
    q=guide.copy()
    # Screened surface relaxation preserves the silhouette. It removes
    # inverted ridges without shrinking the opening or rounding the neck.
    for _ in range(25):
        lap=mean@q-q
        q+=(.43*lap+.067*(guide-q))*(press*(1.-hold))[:,None]
    delta=(q-pose)*press[:,None]
    delta[rim]=0
    return p,delta

def bake(path,data,poses,cache):
    source=zlib.decompress(path.read_bytes())
    at=4+struct.unpack_from('<I',source)[0]
    meta=json.loads(source[4:at])
    if meta.get('press')==5:return
    if meta.get('press')!=3:raise ValueError('Use the first press file as input')
    name=meta['id'].removesuffix('-sleeve')
    rows=[]
    for who in ('leo','nia'):
        if (who,name) not in cache:
            p,d=field(data,who,name,poses)
            cache[who,name]=cKDTree(p),d
        tree,d=cache[who,name]
        for lod in range(3):
            size,count=struct.unpack_from('<II',source,at)
            at+=8
            u=np.frombuffer(source,'u1',size*36,at).reshape(-1,36).copy()
            p=u[:,:6].copy().view('<i2').astype(float)*.0001
            dist,idx=tree.query(p,3)
            weights=1./(.000006+dist*dist)
            off=np.einsum('ij,ijk->ik',weights/weights.sum(1,keepdims=True),d[idx])
            off*=fade(.057,.012,dist[:,0])[:,None]
            off[(u[:,19]&15)!=0]=0
            u[:,[28,29,31]]=np.clip(np.rint(off*2500),-127,127).astype('i1').view('u1')
            at+=size*36
            rows.append(struct.pack('<II',size,count)+u.tobytes()+source[at:at+2*count])
            at+=2*count
    assert at==len(source)
    meta['press']=4
    text=json.dumps(meta,separators=(',',':')).encode()
    text+=b' '*(-len(text)%4)
    path.write_bytes(zlib.compress(struct.pack('<I',len(text))+text+b''.join(rows),7))

if __name__=='__main__':
    data,dest=map(Path,sys.argv[1:])
    poses=json.loads((data/'poses.json').read_text())
    cache={}
    for name in ('tee','knit-top','training-shirt','hoodie','pullover'):
        for extra in ('','-sleeve'):
            bake(dest/(name+extra+'.bin'),data,poses,cache)
    print('Long sleeve fields fitted to both rigs at three resolutions')
