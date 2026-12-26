"""Fit the settled pattern without changing the palms, wrists or shoes."""
import numpy as np
from dress import ramp, unit
from scipy.spatial import cKDTree
from deform import bell
from glb import weights


def fit(who,parts,joints,pose):
    leo=who=='leo'
    # The collar on the archived head is tied to the original throat.
    # Raise just the front of the scoop, blending through the binding.
    for role in ('Shirt','CollarSkin'):
        o=parts[role]
        p=o['p']
        x,y,z=p.T.copy()
        u=abs(x)
        if role=='Shirt':
            v=o['uv'][:,1]
            front=ramp(z,.006,.076)
            f=ramp(y,1.247,1.36)*ramp(u,.156,.061)*front
            f*=ramp(y,1.465,1.42)
        else:
            f=np.zeros(len(p))
            f[100:]=ramp(z[100:],.006,.076)*ramp(u[100:],.156,.061)*ramp(y[100:],1.465,1.42)
            f[50:100]=.42*f[100:]
        change=np.column_stack((-.039*x*f,(.010 if leo else .057)*f,-(.007 if leo else .036)*f))
        p+=change
        for cut in ('outfit_evening','outfit_sporty'):
            o['d'][cut]-=change*(.74 if cut=='outfit_evening' else 1.)
    tee=parts['Shirt']
    p=tee['p']
    x,y,z=p.T.copy()
    v=tee['uv'][:,1]
    u=abs(x)
    # Turn the bottom edge back up inside the jersey. The last ring is the
    # original (hidden) join to the waistband, shared by all three cuts.
    bottom=.916 if leo else .948
    loose=ramp(y,bottom+.154,bottom+.002)*(v<.826)
    settle=(.048 if leo else .052)+.0024*np.cos(18*x+3*z)+.0016*np.sin(39*x-8*z)
    p[:,1]-=loose*settle
    p[:,0]+=x*loose*(.075 if leo else .092)
    p[:,2]+=(z-.024)*loose*(.133 if leo else .174)
    p[:,2]-=.022*loose*ramp(z,.051,-.041)
    # A folded hip lifts the free front panel. Keep the turned edge
    # attached to the belt and raise the corresponding side independently.
    for side,sign in [('l',1),('r',-1)]:
        fold=loose*ramp(sign*x,-.033,.033)*ramp(z,-.055,.066)
        tee['d']['body_sit_'+side]+=fold[:,None]*[.008*sign,.019,.014]
    core=ramp(y,bottom+.011,1.075)*ramp(y,1.272,1.127)*ramp(u,.196,.141)
    p[:,0]+=x*core*(.035 if leo else .017)
    # Ease the sleeve and upper arm in the actual relaxed frame. The
    # inverse blend takes each point back to its own bind space. The
    # correction fades out at the wrist and belongs to neither hand.
    matrices=np.array(list(pose.values())).reshape(-1,4,4).transpose(0,2,1)
    spine=np.array(pose['spine_03']).reshape(4,4).T
    for role in ('Arms','Shirt'):
        o=parts[role]
        p=o['p']
        before=p.copy()
        _,unique,copy=np.unique(p.round(6),axis=0,return_index=True,return_inverse=True)
        copy=copy.ravel()
        ids,w=weights(o,{k:i for i,k in enumerate(pose)})
        mat=(matrices[ids]*w[:,:,None,None]).sum(1)
        q=(np.einsum('ijk,ik->ij',mat[:,:3,:3],p)+mat[:,:3,3]-spine[:3,3])@spine[:3,:3]
        x,y,z=q.T
        v=o['uv'][:,1]
        delta=np.zeros_like(q)
        for side,sgn in [('l',1),('r',-1)]:
            shoulder,elbow,wrist=[joints[k+'_'+side] for k in ['upperarm','lowerarm','hand']]
            line=wrist-elbow
            down=((p-elbow)@line)/(line@line)
            d=(p-shoulder)@unit(elbow-shoulder)
            arm=sum(o['w'].get(k+'_'+side,0) for k in ['upperarm','soft_upperarm','upperarm_twist','hinge_shoulder','hinge_elbow','lowerarm','lowerarm_twist','soft_forearm'])
            if role=='Arms':
                zone=ramp(down,1.03,-.07)*ramp(sgn*p[:,0],.14,.22)
            else:
                zone=ramp(arm,.04,.66)*ramp(sgn*x,.110,.187)
                zone=np.maximum(zone,ramp(sgn*x,.135,.232)*ramp(y,1.185,1.327))
            sx=sgn*x
            outside=ramp(sx,.141,.24)
            trim=(.0025 if leo else .0155)+(.005 if leo else .0155)*outside
            if role=='Arms':
                trim*=1-.21*ramp(down,.14,.88)
                if not leo:
                    # Keep the elbow softly rounded and the wrist straight.
                    trim+=.003*(1-2*outside)*ramp(d,.129,.207)
                    trim*=1-.25*ramp(down,.15,.79)
            else:
                # The outside point of the shoulder defines the width.
                # Leave a soft break rather than a straight upper tube.
                trim*=1-.38*ramp(y,1.316,1.428)
                trim*=.38 if leo else 1.
            delta[:,0]-=sgn*trim*zone
            if role=='Arms':
                along=np.clip(down,0,1)
                center=elbow+np.outer(along,line)
                upper=shoulder+np.outer(d,unit(elbow-shoulder))
                center+=ramp(down,.10,-.12)[:,None]*(upper-center)
                radial=p-center
                slim=.012*zone*ramp(np.linalg.norm(radial,axis=1),.093,.062)
                p-=radial*slim[:,None]
        move=np.linalg.solve(mat[:,:3,:3],(delta@spine[:3,:3].T)[...,None])[:,:,0]
        p+=move
        # Transport the entire turnback with the nearest skin ring.
        # A millimetre of differential motion can invert the inner fold.
        if role=='Arms':
            tree=cKDTree(before)
            skin_offset=p-before
        else:
            gap,ix=tree.query(before)
            mix=ramp(gap,.052,.009)*ramp(abs(before[:,0]),.181,.222)
            p+=mix[:,None]*(skin_offset[ix]-(p-before))
        move=p-before
        # The same point can lie on two pattern islands at the cuff.
        p[:]=p[unique][copy]
        move[:]=move[unique][copy]
        for side,sgn in [('l',1),('r',-1)]:
            # Relax the standing fit as the arm rises overhead. The same
            # offset on both surfaces keeps the turnback against the arm.
            lift='body_lift_'+side
            active=ramp(sgn*before[:,0],.097,.205)
            o['d'][lift]=o['d'].get(lift,0)-move*(.94*active)[:,None]
            if role=='Shirt':
                unlock=ramp(gap,.023,.102)*ramp(sgn*x,.06,.173)
                o['d']['body_reach_'+side]-=move*(.65*unlock[unique][copy])[:,None]
    pants=parts['Pants']
    p=pants['p']
    x,y,z=p.T.copy()
    v=pants['uv'][:,1]
    # The upper yoke and belt loops sit underneath the back panel.
    p[:,2]+=.014*ramp(z,.039,-.065)*ramp(y,.804,.874)
    # Cut continuous straight panels over the calves, using the original
    # rings as a pattern. Preserve the inside return tucked into the shoe.
    for side,sign in [('l',1),('r',-1)]:
        cx=np.interp(y,[.11,.51,.75],[.103,.102,.093])
        cz=np.interp(y,[.11,.36,.505,.62,.75],[joints['foot_'+side][2],-.024 if leo else -.003,.002 if leo else .021,.018,.023])
        dx=sign*x-cx
        dz=z-cz
        a=np.arctan2(dx,dz*.924)
        t=[.108,.126,.156,.19,.32,.43,.51,.585,.667,.738]
        width=np.interp(y,t,[.060,.059,.059,.058,.059,.060,.061,.065,.076,.088])
        depth=np.interp(y,t,[.065,.065,.063,.063,.066,.068,.071,.076,.089,.101])
        if not leo:
            width*=.957
            depth*=.941
        use=(x*sign>0)*ramp(y,.781,.663)*ramp(v,.989,.974)
        crease=.0016*np.sin(3*a+8*y+sign)*ramp(y,.112,.206)
        cuff=.0016*bell(y-.121,.004)
        p[:,0]+=sign*use*((width+crease+cuff)*np.sin(a)-dx)
        p[:,2]+=use*((depth+crease+cuff)*np.cos(a)-dz)
    p[:,0]-=x*ramp(y,.639,.764)*ramp(y,.91,.834)*.014
    # Leave enough room for the pockets and the topstitched waistband.
    p[:,0]-=x*ramp(y,.805,.865)*ramp(v,.009,.032)*(.025 if leo else .013)
