"""Track material coordinates from the arm opening onto the cap.

The distance is along sewn cloth, not relative to the nearest skin weight.
The circumference coordinate diffuses in two channels to avoid an angle seam.
"""
import numpy as np
from scipy.sparse.csgraph import dijkstra
from refine import smooth,fade

def roll(p,t,u,meta,who,j):
    z=u[:,19]&15
    main=z==0
    t=t[main[t].all(1)]
    m=smooth(t,len(p))
    graph=m.copy()
    r,c=graph.nonzero()
    graph.data=np.linalg.norm(p[r]-p[c],axis=1)
    armcoords=np.zeros((len(p),4))
    for side,sign in [('l',1),('r',-1)]:
        sh=j['upperarm_'+side]
        take=(p[:,0]+.015)*sign>.055
        edge=np.flatnonzero(main&(u[:,18]==255)&take)
        assert len(edge)>7
        d,_,origin=dijkstra(graph,directed=False,indices=edge,min_only=True,limit=.40,return_predecessors=True)
        center=p[edge].mean(0)
        angle=p[np.maximum(0,origin)][:,[0,2]]-center[[0,2]]
        angle[~np.isfinite(d)]=0
        # Diffuse the direction off the rim, retaining its winding under
        # shoulder rotation even when chest and sleeve triangles are close.
        angle/=np.maximum(.001,np.linalg.norm(angle,axis=1,keepdims=True))
        hold=angle[edge].copy()
        for i in range(42):
            angle=.35*angle+.65*(m@angle)
            angle[edge]=hold
        angle/=np.maximum(.001,np.linalg.norm(angle,axis=1,keepdims=True))
        length=sh[1]-center[1]
        valid=take&(d<length+.149)
        # An oblique transition leaves the chest in place and lets the
        # underarm come up when both hands are over the head.
        dx=(p[:,0]-sh[0])*sign
        shoulder=fade(-.107,-.022,dx)
        weight=fade(length+.121,length-.004,d)*np.maximum(shoulder,fade(length,length-.088,d))
        weight*=fade(length+.065,length-.051,d)+.42*fade(length-.051,length+.065,d)
        armcoords[valid,:2]=angle[valid]
        armcoords[valid,2]=weight[valid]
        armcoords[valid,3]=np.clip((length-d[valid])/.225,-1,1)
        # The four rings of the rolled edge share a direction and preserve
        # the same millimetre offsets as the matching cloth vertex.
        facing=(z==13)&take&(p[:,1]>j['pelvis'][1]+.138)
        section=p[facing][:,[0,2]]-center[[0,2]]
        armcoords[facing,:2]=section/np.maximum(.001,np.linalg.norm(section,axis=1,keepdims=True))
        armcoords[facing,2]=1
        armcoords[facing,3]=(sh[1]-p[facing,1])/.225
    u[:,28:32]=np.clip(np.rint(armcoords*127),-127,127).astype('i1').view('u1')
