"""Split a fitted block into sewable pieces with a common stitch index."""
import numpy as np
from glb import normals


def cut(role,p,t,uv,free):
    # The grain follows Y. The shaped sleeve cap crosses the shoulder
    # point and drops inside the front and back panels at the armhole.
    x,y,z=p[t].mean(1).T
    v=uv[t,1].mean(1)
    if role=='Shirt':
        edge=.148+.05*np.clip((y-1.233)/.175,0,1)
        labels=np.where(abs(x)>edge,2+(x>0),np.where(z>.018,0,1))
        labels=np.where(v>.878,4,labels)
        labels=np.where((y<1.131)|(y<1.24)&(abs(x)<.205),np.where(z>.018,0,1),labels)
    else:
        labels=(x>0).astype(int)*2+(z>.012)
        labels=np.where(v<.063,4,labels)
    # Duplicate the shared seam allowances. Only loose edges between
    # distinct panels act as zero-length sewing springs in Blender.
    pair,inv=np.unique(np.column_stack((t.ravel(),np.repeat(labels,3))),axis=0,return_inverse=True)
    owner,panel=pair.T
    assert len(np.unique(panel))==5
    ids=np.flatnonzero(np.diff(owner)==0)
    seams=np.stack((ids,ids+1),1)
    assert np.all(owner[seams[:,0]]==owner[seams[:,1]])
    return owner,panel,inv.reshape(t.shape),seams


def block(data,role,p,t,uv,free,posed):
    owner,panel,faces,stitches=cut(role,p,t,uv,free)
    data[role+'Owner']=owner
    data[role+'Panels']=panel
    data[role+'Faces']=faces
    data[role+'Stitch']=stitches
    # A smooth inset fitting surface comes only from the dressed pattern.
    # Omit the turned edges so cloth cannot snag on the inside return.
    dist=(.008 if role=='Shirt' else .006)*free+.004
    data[role+'Form']=np.stack([q-normals(q,t)*dist[:,None] for q in posed])
    data[role+'Hull']=t[free[t].max(1)>.15]
    print(role,'pieces',np.bincount(panel),'stitches',len(stitches))
