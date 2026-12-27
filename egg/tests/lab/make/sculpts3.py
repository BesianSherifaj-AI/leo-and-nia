"""Fair posed contours in the posed frame, then invert the skinning blend.

swings3 stores the local rotation vector and pivot motion of each helper at
seven reference bends. It contains no vertices. Rebuild the correction from
the current surface, current joint centres and current weights at every fit.
"""
import json
from pathlib import Path
import numpy as np
from scipy.sparse import coo_matrix,diags,eye
from scipy.sparse.linalg import spsolve
from scipy.spatial.transform import Rotation
from weights3 import ramp
from glb import unit,normals

def fair(who,level,d,w,J,shapes):
    ids,triangles,_,_=level
    p=d['p'][ids]
    # An undirected length-weighted graph across all UV and garment cuts.
    i=triangles.ravel();j=np.roll(triangles,-1,axis=1).ravel()
    length=np.maximum(.002,np.linalg.norm(p[i]-p[j],axis=1))
    graph=coo_matrix((1/length,(i,j)),shape=(len(p),len(p))).tocsr()
    graph=graph+graph.T
    graph=diags(1/graph.sum(1).A1)@graph
    index={k:i for i,k in enumerate(J)}
    samples=json.loads(Path(__file__).with_name('swings3.json').read_text())[who]
    M=np.eye(3)
    d['poseNormals']={}
    for key,ref in samples.items():
        side=key[-2:]
        shoulder=key.startswith(('shoulder','reach','recline'))
        elbow=key.startswith('elbow')
        overhead=key.startswith('shoulder130')
        joint=('upperarm' if shoulder else 'lowerarm' if elbow else 'calf')+side
        center=J[joint]
        r=np.linalg.norm(p-center,axis=1)
        region=ramp(r,.219,.079)
        reclining=key.startswith('recline')
        if reclining:region=ramp(r,.265,.159)
        if overhead:region=ramp(r,.252,.158)
        if shoulder:
            region*=ramp(p[:,1],d['R'][:,1].mean()-.009,d['R'][:,1].mean()-(.031 if overhead else .065))
            region*=ramp((p[:,0]+.012)*(1 if side=='_l' else -1),.057,.106 if overhead else .132)
        elif elbow:region*=d['fadeArm'][ids]
        else:region*=1-d['fadeArm'][ids]
        rows=np.flatnonzero(region>.005)
        if not len(rows):continue
        W=w[ids[rows]]
        blend=np.broadcast_to(M,(len(rows),3,3)).copy()
        drift=np.zeros((len(rows),3))
        for name,v in ref.items():
            influence=W[:,index[name+side],None]
            blend+=influence[:,:,None]*(Rotation.from_rotvec(v[:3]).as_matrix()-M)
            drift+=influence*v[3:]
        delta=shapes['body_'+key]
        start=p[rows]+delta[rows]-center
        if overhead:start+=shapes['body_lift'+side][rows]
        q=(blend@start[:,:,None])[:,:,0]+drift
        local=graph[rows][:,rows]
        # A screened Laplace solve removes inversions at folds without
        # passing force across the empty space between the arm and ribs.
        rate=region[rows]*(38 if overhead else 5 if shoulder else 4 if elbow else 3)
        L=diags(rate)@(eye(len(rows))-local)
        # Continue local tangent planes at the limit of the selected area.
        rhs=local@q-q*local.sum(1).A1[:,None]
        if overhead:
            # Interpolate two surface coordinates across the moving cap.
            # Transport radial direction and distance separately so opposing
            # sides of the lifted arm cannot collapse into a single point.
            sign=1 if side=='_l' else -1
            origin=np.array(ref['upperarm'][3:])
            axis=unit(J['lowerarm'+side]-center)
            line=Rotation.from_rotvec(ref['upperarm'][:3]).apply(axis)
            right=unit(np.cross(line,[0,0,1]))*sign
            front=np.cross(right,line)*sign
            rel=p[rows]-center
            shaft=rel@axis
            arm=d['fadeArm'][ids[rows]]
            base=(arm<(.105 if who=='nia' else .18))|(region[rows]<.04)
            end=(arm>.71)&(shaft>.188)
            root=unit(np.column_stack([-rel[:,1]-.038,rel[:,2]]))
            distal=unit(np.column_stack([(q-origin)@right,(q-origin)@front]))
            coords=np.column_stack([np.where(end[:,None],distal,root),end.astype(float)])
            free=np.flatnonzero(~(base|end))
            pinned=np.flatnonzero(base|end)
            lap=eye(len(rows),format='csr')-local
            coords[free]=spsolve(lap[free][:,free].tocsc(),local[free][:,pinned]@coords[pinned])
            radial=unit(coords[:,:2])
            t=coords[:,2]
            # The superior (medial after elevation) fold travels farther
            # toward the ear than the posterior axillary fold.
            medial=ramp(-radial[:,0],-.27,.81)
            glide=(.027 if who=='nia' else .019)*(4*t*(1-t))*medial
            height=-.011+.207*t+glide
            width=(.055 if who=='leo' else .044)+.009*(1-t)+(.009 if who=='nia' else .003)*medial*(1-t)
            target=origin+height[:,None]*line+width[:,None]*(radial[:,:1]*right+radial[:,1:]*front)
            weight=ramp(t,.005,.24)*ramp(t,1.03,.82)
            guide=q+(target-q)*weight[:,None]
            if who=='nia':
                # The smaller deltoid rolls inward against the neck as the
                # scapula rises. Let the medial fibres glide up with it.
                height=guide[:,1]-origin[1]
                outside=(guide[:,0]-origin[0])*sign
                falloff=np.exp(-((height-.046)/.058)**2)*ramp(outside,.078,-.019)
                falloff*=ramp(arm,.22,.64)*ramp(outside,-.112,-.034)
                guide[:,0]-=.036*sign*falloff
                guide[:,1]+=.018*falloff
            D=diags(local.sum(1).A1)-local
            penalty=D.T@diags(130*region[rows])@D
            move=spsolve((eye(len(rows))+penalty).tocsc(),guide-q-penalty@q)
        elif reclining:
            # Align the humeral shaft as a unit when gravity draws the
            # scapula toward the floor. Preserve the cap at the clavicle.
            axis=unit(J['lowerarm'+side]-center)
            R=Rotation.from_rotvec(ref['upperarm_twist'][:3]).as_matrix()
            along=(p[rows]-center)@axis
            arm=d['fadeArm'][ids[rows]]
            rigid=start@R.T+ref['upperarm_twist'][3:]
            anchor=ramp(arm,.43,.98)*ramp(along,-.003,.099)*ramp(along,.253,.180)
            D=diags(local.sum(1).A1)-local
            penalty=D.T@diags(58*region[rows])@D
            move=spsolve((eye(len(rows))+penalty).tocsc(),(rigid-q)*anchor[:,None]-penalty@q)
        else:
            move=spsolve((eye(len(rows))+L).tocsc(),rate[:,None]*rhs)
        # Recover a bind-space morph. Damped inverse near a half turn
        # prevents an unstable transform from producing a long spike.
        inv=blend.transpose(0,2,1)
        corr=np.linalg.solve(inv@blend+(.0004 if overhead else .025)*M,inv@move[:,:,None])[:,:,0]
        cap=.192 if overhead else .062 if reclining else .016
        corr*=np.minimum(1,cap/np.maximum(np.linalg.norm(corr,axis=1),1e-12))[:,None]
        # The Laplacian shrinks convex surfaces. Replace the low frequency
        # normal component, preserving the relaxation of the tight creases.
        n=d['smoothNormal'][ids[rows]]
        loss=np.minimum(0,(n*corr).sum(1))
        for _ in range(10):loss=local@loss
        corr-=(.0 if overhead or reclining else .86)*n*loss[:,None]
        delta[rows]+=corr*region[rows,None]
        if overhead or reclining:
            # A large inverse displacement can turn a triangle inside out
            # in bind space. Measure the normal in the intended bent pose,
            # then carry it back through the actual weighted normal matrix.
            dst=p.copy()-center
            dst[rows]=q+(blend@(corr*region[rows,None])[:,:,None])[:,:,0]
            actual=normals(dst,triangles)[rows]
            for _ in range(5):actual=unit(.26*actual+.74*(local@actual))
            smooth=unit(np.linalg.solve(inv@blend+.012*M,inv@actual[:,:,None])[:,:,0])
            dn=np.zeros_like(p)
            dn[rows]=(smooth-d['n'][ids[rows]])*region[rows,None]
            d['poseNormals']['body_'+key]=dn
    return shapes

