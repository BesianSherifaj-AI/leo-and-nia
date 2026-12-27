"""Fair the shoulder girdle in both the cut pattern and the relaxed rig pose."""
import numpy as np
from scipy.sparse import csr_matrix
from scipy.spatial import cKDTree
from glb import unit, normals, weights
from dress import ramp, border
from deform import bell
from tailor import sewn
import rig, subprocess, json
from pathlib import Path

def neighbours(t,n):
    a,b=np.unique(t[:,[[0,1],[1,2],[2,0]]].reshape(-1,2),axis=0).T
    deg=np.maximum(np.bincount(a,minlength=n),1)
    return csr_matrix((1/deg[a],(a,b)),shape=(n,n))

def settle(who,parts,J,body_fit):
    male=who=='leo'
    top,arms,legs,shorts,neck=[parts[k] for k in ['Shirt','Arms','Legs','Pants','Shoulders']]
    # Follow the tucked return exactly before welding UV islands.
    low=min(border(top),key=lambda v:top['p'][v,1].mean())
    high=max(border(shorts),key=lambda v:shorts['p'][v,1].mean())
    a=top['p'][low];b=shorts['p'][high]
    dst=cKDTree(b).query(a)[1]
    assert len(np.unique(dst))==len(low)==len(high)
    d,idx=cKDTree(a).query(top['p'])
    top['p'][d<1.e-6]=b[dst[idx[d<1.e-6]]]
    x,y,z=top['p'].T
    # The shirt hangs over its return, allowing for the width of the pelvis.
    loose=ramp(y,1.127 if male else 1.184,.956 if male else 1.037)*(top['uv'][:,1]<.826)
    loose[d<1.e-6]=0
    # Lower both edges of the waistband together. Merely dropping the
    # outer layer crosses the top of the shorts in a seated pose.
    for layer in (top,shorts):
        py=layer['p'][:,1]
        py-=(.024 if male else .063)*ramp(py,.854,1.015 if male else 1.042)*ramp(py,1.21,1.06)
    y-=.004*loose
    x+=x*(.021 if male else .027)*loose
    z+=(z-.021)*loose*.094
    x,y,z=shorts['p'].T
    mask=ramp(y,.704,.766)*ramp(y,.916,.883)
    hip=mask*bell(y-.854,.066)*ramp(z,.012,-.07)
    z+=hip*(.007 if male else .004)
    z-=mask*bell(y-.788,.054)*ramp(z,.01,-.05)*.006
    x*=1-(.025 if male else .061)*mask
    z+=.006*mask*ramp(z,.003,-.072)
    # Let the outside panels hang clear of the thighs. A two-centimetre
    # return resolves the shell at the inner lip of the hem.
    shorts['p'][high[dst]]=top['p'][low]
    # Refit the lower jersey to a continuous ellipse, leaving a little
    # ease at the lumbar curve. Lay the diagonal creases on this smooth
    # form so the coarse helper's folds do not turn into dark dimples.
    x,y,z=top['p'].T
    u=abs(x)
    fit=ramp(y,.947,.999)*ramp(y,1.216,1.152)*ramp(u,.217,.154)
    fit*=ramp(d,.005,.048)
    cy=np.interp(y,[.97,1.1,1.22],[.022,.026,.025] if male else [.023,.039,.048])
    rx=np.interp(y,[.96,1.046,1.108,1.174,1.263],[.161,.155,.156,.163,.178] if male else [.149,.14,.134,.142,.159])
    rz=np.interp(y,[.96,1.046,1.108,1.174,1.263],[.122,.112,.111,.113,.124] if male else [.112,.101,.095,.1,.122])
    theta=np.arctan2(x/rx,(z-cy)/rz)
    def pleat(v):
        return bell(v,.013)-.63*bell(v+.017,.018)
    fold=(.0051*pleat(y-1.024-.34*x-.021*np.sin(11*x))+.004*pleat(y-1.149+.39*x)
          +.0047*pleat(y-1.072+.33*x)+.0034*pleat(y-1.173-.57*x))
    x+=fit*((rx+fold*.4)*np.sin(theta)-x)*.89
    z+=fit*(cy+(rz+fold)*np.cos(theta)-z)*.91
    x*=1-.029*ramp(y,1.042,.982)*ramp(d,.004,.022)
    # Ease the flared lower edge of the top inward across its whole return.
    # The shared waist ring is copied to the shorts again below.
    pull=ramp(y,1.056,.956)*ramp(abs(x),.071,.146)
    x*=1-(.044 if male else .069)*pull
    y-=.009*pull
    # Round the gathered side and rear of the shorts over the hips.
    xyz=shorts['p']
    first,inv,t0=sewn(shorts);q=xyz[first].copy()
    avg=neighbours(t0,len(first))
    weight=ramp(q[:,1],.681,.747)*ramp(q[:,1],.924,.882)
    for _ in range(6):q+=.49*weight[:,None]*(avg@q-q)
    xyz[:]=q[inv]
    # At full reach the shorts are still sewn at the waistband.
    shorts['p'][high[dst]]=top['p'][low]

    pack=[arms,neck,top]
    o=rig.merge(pack)
    ids,ix,t=sewn(o)
    p=o['p'][ids]
    x,y,z=p.T
    u=abs(x)
    w={k:v[ids].copy() for k,v in o['w'].items()}
    avg=neighbours(t,len(ids))
    cap=ramp(u,.107,.179)*ramp(u,.398,.305)*ramp(y,1.146,1.245)
    # The original draft ends in a straight sleeve cut. Diffuse the blend
    # across the seam with the clavicle and over the whole deltoid cap.
    active=np.flatnonzero(cap>0)
    for k,v in w.items():
        if not v[active].any():continue
        for _ in range(9):v+=.54*cap*(avg@v-v)
    for k,v in w.items():o['w'][k]=v[ix]
    def relax(q,region,iterations,restore):
        for i in range(iterations):
            shift=avg@q-q
            q+=shift*(region*.61)[:,None]
            if restore:q-=(avg@q-q)*(region*restore)[:,None]
    # Keep just enough relief for the acromion. Ease the abrupt fall from
    # shoulder to arm without making forearm or hand rounded cylinders.
    relax(p,cap,15,.23)
    mat=json.loads(subprocess.check_output(['node',str(Path(__file__).with_name('drape-poses.mjs')),who,json.dumps(body_fit)]))['stand']
    m=np.stack(list(mat.values())).reshape(-1,4,4).transpose(0,2,1)
    jid,wt=weights(o,{k:i for i,k in enumerate(mat)})
    transform=(m[jid[ids]]*wt[ids,:,None,None]).sum(1)
    q=np.einsum('ijk,ik->ij',transform[:,:3,:3],p)+transform[:,:3,3]
    delta=q.copy()
    relax(q,cap,14,.18)
    # Preserve a rounded upper cap and narrow the transition into the elbow.
    for k,sign in [('_l',1),('_r',-1)]:
        def world(j):
            return (np.array(mat[j+k]).reshape(4,4).T@np.r_[J[j+k],1])[:3]
        a,b=world('upperarm'),world('lowerarm')
        axis=unit(b-a)
        line=(q-a)@axis
        radial=q-a-np.outer(line,axis)
        r=np.linalg.norm(radial,axis=1)
        n=unit(radial)
        # Reconstruct a rounded sleeve-free deltoid on the posed humerus.
        # Its centre is medial to the lateral end of the clavicle.
        area=ramp(sign*p[:,0],.132,.201)*ramp(line,.238,.167)
        area*=ramp(line,-.093,-.043)*ramp(r,.119,.068)
        along=np.clip(line,.009,.265)
        center=a+np.outer(along,axis)
        center[:,0]-=sign*(.006 if male else .009)*ramp(line,.205,.022)
        center[:,2]-=.010*ramp(line,.203,.039)
        relative=q-center
        ray=unit(relative)
        # A broad cap, three lower insertions and a visible elbow taper.
        depth=ray[:,2]
        width=(.053 if male else .041)+(.016 if male else .013)*bell(line-.037,.061)
        width+=.005*bell(line-.145,.060)*depth**2
        width-=.008*ramp(line,.182,.253)
        lift=ramp(sign*p[:,0],.121,.204)*ramp(line,.211,.065)
        lift*=ramp(line,-.111,-.035)*ramp(r,.126,.076)
        q[:,1]+=(.025 if male else .034)*lift
        relative=q-center
        ray=unit(relative)
        # Ellipsoidal cap with a broad lateral head. The axilla stays concave.
        radius=width*(1+.11*depth**2)
        influence=area*ramp(sign*ray[:,0],-.99,-.52)
        influence=np.maximum(influence,area*ramp(line,.046,.099))
        q+=influence[:,None]*(ray*radius[:,None]-relative)*.55
        q[:,1]+=.012*ramp(sign*p[:,0],.109,.155)*ramp(line,.082,.002)*ramp(line,-.089,-.037)
        q[:,0]-=sign*.009*area*ramp(line,.098,.038)
        q[:,1]+=(.006 if male else .014)*lift*bell(line-.014,.045)
        q[:,0]-=sign*.004*lift
    relax(q,cap,13,.24)
    # Drop a high strap ridge over the acromion. Spread the transition
    # across the upper trapezius and deltoid in the relaxed frame.
    rise=ramp(u,.112,.169)*ramp(u,.264,.19)*ramp(y,1.32,1.396)
    q[:,1]-=(.011 if male else .008)*rise
    q[:,0]+=np.sign(x)*(.007 if male else .004)*cap*ramp(u,.132,.195)
    relax(q,np.maximum(cap,rise),4,.16)
    offset=np.linalg.solve(transform[:,:3,:3],(q-delta)[:,:,None])[:,:,0]
    p+=offset
    # A small resting correction releases when the humerus is elevated.
    for s,sign in [('_l',1),('_r',-1)]:
        key='body_lift'+s
        o['d'][key]=o['d'].get(key,0)-(.76*offset*ramp(sign*p[:,0],.114,.2)[:,None])[ix]
    cursor=0
    for target in pack:
        sl=slice(cursor,cursor+len(target['p']))
        target['p']=p[ix[sl]].copy()
        target['w']={k:v[sl].copy() for k,v in o['w'].items() if v[sl].any()}
        for side in ['_l','_r']:
            key='body_lift'+side
            target['d'][key]=o['d'][key][sl].copy()
        cursor=sl.stop
