"""Fine sculpt in millimetres on the fitted MPFB cage, before subdivision."""
import numpy as np
from faces import LID_L,LID_R
from paint import fade,bell

ORIGIN=np.array([0,1600,0])

def portrait(who,head,joints):
    leo=who=='leo'
    p=head['p']*1000-ORIGIN
    x,y,z=p.T.copy()
    a=abs(x)
    d=head['d']
    front=fade(z,91,123)
    # Only Nia's three independent profile offsets agree on a recessed eye.
    # Move the socket, not the frontal bone, nose or the brow insertion.
    advance=0 if leo else 4.58
    orbit=fade(a,8,17)*fade(a,60,45)*fade(y,15,7)*fade(y,-22,-7)*fade(z,88,114)
    p[:,2]+=advance*orbit
    for side,sign,loop in [('Left',1,LID_L),('Right',-1,LID_R)]:
        key='eye_l' if sign==1 else 'eye_r'
        joints[key]=joints[key]+[0,0,.001*advance]
        # Transport the eyelid loops by arc position. The two corners are
        # shared by both lids. Retain closure in the blink's final space.
        col=np.arange(28)
        up=((col<=7)|(col>=22))[None,:]
        u=np.clip((a[loop[0]]-a[loop[0,22]])/(a[loop[0,7]]-a[loop[0,22]]),0,1)
        arc=np.sin(np.pi*u)**.85
        arc[[7,22]]=0
        roll=np.array([1,1,1,1,.95,.83,.59,.31,.08])[:,None]
        move=np.zeros((*loop.shape,3))
        move[:,:,1]=arc*roll*np.where(up,.05 if leo else .21,.08 if leo else -.18)
        move[:,:,0]=sign*(u-.42)*roll*(.39 if leo else .42)
        # Give the outer third a soft upsweep. Roll the edge along the globe.
        move[:,:,1]+=roll*fade(u,.57,1)*(.91 if leo else 1.06)
        move[:,:,2]=-arc*roll*np.where(up,.08 if leo else .28,.07 if leo else .18)
        move[:,:,2]+=advance*(1-orbit[loop])*roll
        # Pay the lower lid out around the globe. Raise the outer third
        # without changing the wet margin of a completely closed blink.
        move[:,:,1]+=roll*arc*(u-.45)*np.where(up,.76,1.21)
        move[:,:,2]+=.28*roll*arc
        p[loop]+=move
        # A closed eye is not simply a vertically scaled open eye. Preserve
        # the original closed margin and wrap it around the advanced pivot.
        closed=move.copy()
        closed[:,:,1]=.56*fade(u,.57,1)*roll
        closed[:,:,2]=advance*(1-orbit[loop])*roll+.24*arc*roll
        d['eyeBlink'+side][loop]+=(closed-move)*.001
        for k,factor in [('eyeSquint',.41),('eyeSmile',.19),('eyeHeavy',.46),
                         ('eyeLookDown',.27),('eyeLookUp',.14),('eyeWide',.27)]:
            if k+side in d:d[k+side][loop]+=(closed-move)*(.001*factor)
    # Restore a plane change below the masseter. The taper above the
    # original collar cut also keeps the neck seam watertight in first person.
    neck=fade(-y,75,111)*fade(-y,122,109)*fade(z,119,83)
    p[:,0]-=x*neck*(.076 if leo else .087)
    p[:,2]-=neck*fade(z,10,75)*(4.3 if leo else 3.0)
    jaw=fade(z,33,70)*fade(a,14,39)*fade(-y,115,91)
    if leo:
        p[:,0]+=np.sign(x)*jaw*(4.35*bell(y+75,28)+1.2*bell(y+94,12))
        p[:,1]-=jaw*bell(y+84,14)*1.26
        p[:,2]+=.97*bell(y+18,6.3)*bell(x,7)*front
    else:
        p[:,0]+=np.sign(x)*jaw*bell(y+88,17)*3.85
        p[:,1]+=bell(x,23)*bell(y+103,12)*fade(z,82,117)*1.28
        p[:,2]+=2.02*bell(a-35,16)*bell(y+48,24)*front
        # A circular cap at the tip, blending smoothly into the wings.
        bulb=bell(x,11)*bell(y+37,8.8)*fade(z,139,152)
        p[:,1]+=1.26*bulb+.85*bell(y+41,7)*bell(x,16)*fade(z,124,140)
        p[:,2]+=bulb*(.84+1.32*bell(a-5,4.6))
        ridge=bell(y+20,14)*fade(z,130,147)
        p[:,2]+=(1.10*bell(x,6.8)-.29*bell(a-9,4.2))*ridge
        p[:,0]-=.48*np.sign(x)*bell(a-8,4.7)*ridge
        # Lift both tissues together so a closed vowel stays sealed.
        corners=bell(a-22,9)*bell(y+63,8)*fade(z,109,131)
        p[:,1]+=1.22*corners
        roll=bell(x,16)*bell(y+70,4.8)*fade(z,125,140)
        p[:,1]-=1.19*roll
        p[:,2]+=.34*roll+.28*bell(x,14)*bell(y+77,4.7)*front
    head['p']=(p+ORIGIN)*.001
