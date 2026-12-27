"""Replace the sleeve returns with evenly sampled anatomical upper-arm loops."""
import numpy as np
from dress import ramp, border, Cloth, mix, close, smooth
from glb import unit
from deform import bell
import geometry, rig

def rebuild(parts,J,who):
    male=who=='leo'
    arms,shoulders=parts['Arms'],parts['Shoulders']
    for o,proximal in [(arms,False),(shoulders,True)]:
        keep=np.ones(len(o['t']),bool)
        for side,sign in [('_l',1),('_r',-1)]:
            a,b=J['upperarm'+side],J['lowerarm'+side]
            axis=unit(b-a)
            v=o['p'][o['t']].mean(1)
            line=(v-a)@axis
            if proximal:
                keep&=~((sign*v[:,0]>.177)&(line>.091)&(np.linalg.norm(v-a-np.outer(line,axis),axis=1)<.096))
            else:keep&=~((sign*v[:,0]>.15)&(line<.219))
        if proximal:shoulders=geometry.subset(o,o['t'][keep])
        else:arms=geometry.subset(o,o['t'][keep])
    pack=[shoulders]
    for side,sign in [('_l',1),('_r',-1)]:
        a,b,c=[J[k+side] for k in ('upperarm','lowerarm','hand')]
        axis=unit(b-a);front=unit(c-b-axis*((c-b)@axis))
        outer=unit(np.cross(front,axis))
        def loop(o):
            return max(border(o),key=lambda ring:sign*o['p'][ring,0].mean())
        top=loop(shoulders);end=loop(arms)[::-1]
        # Even the two irregular source contours before the zipper. Keep
        # the original winding and UV duplicates from the hand atlas.
        def round_edge(o,e,at):
            p=o['p'];v=p[e]
            q=smooth(v,2)
            q+=np.outer(at-(q-a)@axis,axis)
            from scipy.spatial import cKDTree
            d,ids=cKDTree(v).query(p)
            p[d<1.e-6]=q[ids[d<1.e-6]]
            return q
        start=round_edge(shoulders,top,.092)
        finish=round_edge(arms,end,.217)
        def phase(v):
            return np.unwrap(np.arctan2((v-a)@outer,(v-a)@front))
        phi=phase(start)
        winding=np.sign(phi[-1]-phi[0])
        n=36
        angle=phi[0]+winding*np.arange(n)*2*np.pi/n
        ray=np.outer(np.cos(angle),front)+np.outer(np.sin(angle),outer)
        end=np.roll(end,-np.argmin(np.linalg.norm(finish-a-.217*axis-.042*ray[0],axis=1)))
        finish=arms['p'][end]
        mesh=Cloth(J)
        prev=mesh.row(start,mesh.read(shoulders)[top],0)
        for d in np.linspace(.092,.217,12)[1:-1]:
            t=(d-.092)/.125
            # Keep the long triceps head and distal biceps tendon distinct.
            bulge=.0052*bell(d-.142,.055)*np.maximum(np.cos(angle),0)**1.7
            bulge+=.0049*bell(d-.125,.067)*np.maximum(-np.cos(angle),0)**1.45
            r=np.interp(d,[.092,.125,.158,.189,.217],[.056,.055,.053,.048,.041] if male else [.044,.042,.040,.037,.035])
            p=a+axis*d+ray*(r+bulge)[:,None]
            p+=np.array([-.006*sign,-.004,0])*bell(d-.16,.079)
            twist=.64-.31*t
            w=mesh.weights(n,**{'upperarm'+side:.79-twist,'upperarm_twist'+side:twist,'soft_upperarm'+side:.21})
            row=mesh.row(p,w,t);mesh.sew(prev,row);prev=row
        mesh.sew(prev,mesh.row(finish,mesh.read(arms)[end],1))
        o=mesh.mesh()
        v=o['p'];f=(v-a)@axis
        rel=unit(v-a-np.outer(f,axis))
        effort=bell(f-.149,.054)*ramp(f,.215,.185)*ramp(f,.093,.115)
        o['d']['body_curl'+side]=rel*(effort*(.0062*np.maximum(rel@front,0)**2+.0013))[:,None]
        o['d']['body_extend'+side]=rel*(effort*.0039*np.maximum(-rel@front,0)**2)[:,None]
        pack.append(o)
    parts.update(Arms=arms,Shoulders=rig.merge(pack))
