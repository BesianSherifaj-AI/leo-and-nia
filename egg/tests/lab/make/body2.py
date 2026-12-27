"""Build the locked, clothed MPFB body. See BODY.md for the reproducible build."""
from pathlib import Path
import argparse, os, sys
os.environ['OPENBLAS_NUM_THREADS']='1'
os.environ['OMP_NUM_THREADS']='1'
import numpy as np
import cv2
cv2.setNumThreads(1)
from scipy.spatial import cKDTree
from dress import ramp, smooth, align, border, Cloth, close, mix
from glb import normals,unit
from deform import bell
from boundary import boundary,bindings,MODELS
import rig, glb, dress, geometry, deform, limbs, forearms, lower, body
from paint import webp

def hemline(garment,edge,other,second,J,rows=(),flip=False):
    # Sew the open contours in opposite order. Match their phase over the
    # whole contour, so a single high spot can't skew the stitch direction.
    cloth=Cloth(J)
    a=garment['p'][edge]
    candidates=second[::-1]
    if flip:candidates=candidates[::-1]
    ids=np.rint(np.arange(len(edge))*len(second)/len(edge)).astype(int)%len(second)
    shapes=[np.roll(candidates,i) for i in range(len(second))]
    b=min(shapes,key=lambda v:np.sum((other['p'][v[ids]]-a)**2))
    w0=cloth.read(garment)[edge];w1=cloth.read(other)[b]
    prev=cloth.row(a,w0,.01)
    for r,d in rows:
        p=mix(a,other['p'][b[ids]],r)
        p[:,1]+=d
        new=cloth.row(p,mix(w0,w1[ids],r),.01+.89*r)
        cloth.sew(prev,new);prev=new
    cloth.sew(prev,cloth.row(other['p'][b],w1,.985))
    return cloth.mesh()

def throat(who,shirt,J):
    seam=boundary(who)
    top=seam['p'].astype(float)
    neck=dict(p=top,w={'neck_01':seam['w'][:,0],'spine_03':seam['w'][:,1]})
    edge=max(border(shirt),key=lambda v:shirt['p'][v,1].mean())
    ring=shirt['p'][edge]
    c=Cloth(J)
    # Front first, towards the resident's left. Match the direction of
    # the collar binding since the lower edge of this strip runs backwards.
    edge=align(shirt['p'],edge,[0,1.395,.107])
    if shirt['p'][edge[1],0]<shirt['p'][edge[-1],0]:top=np.roll(top[::-1],1,axis=0)
    ring=shirt['p'][edge]
    u=np.arange(len(edge))*len(top)/len(edge);i=u.astype(int)
    src=mix(top[i],top[(i+1)%len(top)],(u-i)[:,None])
    w0=c.read(shirt)[edge];w1=c.read(neck)
    prev=c.row(ring,w0,1.)
    for frac in (.12,.24,.38,.53,.68,.8,.91):
        # The base flares out over the clavicles. Keep a cylindrical upper
        # section and a sharp but shallow notch at the manubrium.
        x,y,z=src.T;front=ramp(z,.007,.059)
        pt=mix(ring,src,frac)
        radial=unit(np.c_[x,0*x,z-.014])
        delta=(ring-src)*[1,0,1]
        pt-=delta*(frac*(1-frac)*1.06)
        line=abs(x)-.024-.021*frac
        pt+=radial*(np.sin(np.pi*frac)*front*(.0037*bell(line,.012)-.0028*bell(x,.016)))[:,None]
        pt[:,1]-=.009*np.sin(np.pi*frac)*bell(abs(x)-.051,.019)
        w=mix(w0,w1[i],ramp(frac,0,1))
        row=c.row(pt,w,1-frac);c.sew(prev,row);prev=row
    c.sew(prev,c.row(top,w1,0))
    return c.mesh()

def sculpt(who,parts,J):
    male=who=='leo'
    shirt=parts['Shirt']
    p=shirt['p'];x,y,z=p.T
    # Restore the width of the rib cage under the exercise jersey. The
    # shoulder point drops laterally, the armhole curves into the armpit.
    zone=ramp(abs(x),.202,.146)*bell(y-1.115,.155)
    x+=zone*x*(.07 if male else .112)
    collar=ramp(y,1.301,1.405)*ramp(abs(x),.156,.089)
    front=ramp(z,.015,.077)*collar
    z+=front*(.022 if male else .031)
    y-=front*(.034 if male else .048)*bell(x,.092)
    y-=.008*collar*ramp(z,.018,-.031)
    # Round the deltoid and reshape the upper arm in its moving frame.
    for o in [shirt,parts['Arms']]:
        p=o['p']
        for s,sign in [('_l',1),('_r',-1)]:
            a,b,c=[J[k+s] for k in ('upperarm','lowerarm','hand')]
            axis=unit(b-a)
            fwd=unit((c-b)-axis*((c-b)@axis))
            t=(p-a)@axis
            rel=p-a-np.outer(t,axis)
            n=unit(rel);r=np.linalg.norm(rel,axis=1)
            front=n@fwd
            mask=ramp(sign*p[:,0],.139,.209)*ramp(t,-.087,-.011)*ramp(t,.259,.205)*ramp(r,.107,.072)
            radius=np.interp(t,[-.05,.02,.064,.104,.142,.18,.205,.25],
                [.061,.064,.061,.053,.051,.049,.046,.036] if male else [.053,.055,.051,.043,.042,.041,.038,.033])
            radius+=.0035*bell(t-.139,.061)*np.maximum(front,0)**2
            radius+=.0036*bell(t-.102,.064)*np.maximum(-front,0)**2
            p+=n*((radius-r)*.81*mask)[:,None]
    pants=parts['Pants']
    x,y,z=pants['p'].T
    # Shorts have a flat waistband, open lower legs and a slight flare.
    mask=ramp(y,.811,.706)
    x+=np.sign(x)*mask*(abs(x)-.096)*.055
    z+=mask*(z-.02)*.037
    y-=(.037 if male else .024)*mask
    x+=np.sign(x)*mask*(abs(x)-.091)*.016
    z+=mask*(z-.021)*.099

def split_top(who,o):
    # Split the dressed helper on the armhole. Fair the trim geodesic on
    # the shared surface before splitting so neither material leaves a hole.
    p=o['p'];t=o['t']
    x,y,z=p.T
    width=(.148 if who=='leo' else .136)
    side=abs(x)-width-.027*ramp(y,1.36,1.265)-.006*ramp(y,1.38,1.438)
    cut=side[t].mean(1)>0
    cut&=y[t].mean(1)>1.148
    skin=geometry.subset(o,t[cut])
    loops=border(skin)
    for a in loops:
        q=skin['p'][a]
        if abs(q[:,0].mean())>.236:continue
        _,ix=cKDTree(q).query(p)
        pick=np.linalg.norm(p-q[ix],axis=1)<1.e-6
        q=smooth(q,4)
        p[pick]=q[ix[pick]]
    skin=geometry.subset(o,t[cut])
    top=geometry.subset(o,t[~cut])
    return top,skin

def sew_weights(objs):
    # The packer selects four influences after merging, so rows on opposite
    # sides must agree even for weight ties and UV splits.
    p=np.concatenate([o['p'] for o in objs])
    t=np.vstack([o['t']+i for o,i in zip(objs,np.cumsum([0]+[len(o['p']) for o in objs]))])
    _,first,ix,count=np.unique(p.round(6),axis=0,return_index=True,return_inverse=True,return_counts=True)
    ix=ix.ravel()
    n=normals(p,t,ix)
    owner=first[ix]
    for k in ['w','d']:
        for key in sorted(set().union(*(o[k] for o in objs))):
            data=np.concatenate([o[k].get(key,np.zeros_like(o['p'] if k=='d' else o['p'][:,0])) for o in objs])[owner]
            start=0
            for o in objs:
                row=data[start:start+len(o['p'])]
                if np.any(row):o[k][key]=row
                else:o[k].pop(key,None)
                start+=len(o['p'])
    start=0
    for o in objs:
        end=start+len(o['p'])
        o['p']=p[owner[start:end]].copy()
        o['n']=n[start:end].copy()
        start=end

def leg_pair(who,J,pants):
    left=lower.leg(who,J)
    right=dict(p=left['p']*[-1,1,1],t=left['t'][:,::-1],w={k[:-1]+'r':w for k,w in left['w'].items()},uv=left['uv'],d={})
    legs=rig.merge([left,right])
    for sign,s in [(1,'_l'),(-1,'_r')]:
        deform.leg(legs,J,s,sign,1 if who=='leo' else .7)
    links=[]
    for o in [left,right]:
        edge=border(o)[0]
        band=min(border(pants),key=lambda v:np.linalg.norm(o['p'][edge].mean(0)-pants['p'][v].mean(0)))
        links.append(hemline(pants,band,o,edge,J,[(.11,-.002),(.32,-.003),(.61,-.001)]))
    return legs,rig.merge([pants,*links])

def textile(role,who):
    rng=np.random.default_rng(921 if role=='Shirt' else 633)
    y,x=np.indices((512,512));grain=rng.normal(size=x.shape)
    u,v=x/512,y/512
    fold=np.cos(2*np.pi*(94*u+v*3))*.6+np.sin(2*np.pi*(152*v+u*11))*.4
    seams=np.zeros_like(u)
    for k in ([.745,.798,.91,.965] if role=='Shirt' else [.049,.223,.362]):
        seams+=bell(v-k,.0017)*np.cos(x*.81)-bell(abs(v-k)-.004,.0025)*.59
    base=225+3.3*grain+3.5*fold+19*seams+cv2.GaussianBlur(grain,(0,0),6)*36
    dy,dx=np.gradient(.065*grain+.112*fold+.43*seams)
    return dict(map=webp(np.repeat(base[:,:,None],3,2),quality=89),
        normal=webp(127.5+127.5*unit(np.stack([-dx,dy,np.ones_like(dx)],2)),quality=86))

def dermis():
    rng=np.random.default_rng(83)
    p=forearms._source().astype('f')
    p=cv2.resize(p,(512,512),interpolation=cv2.INTER_AREA)
    fine=rng.normal(size=p.shape).astype('f')
    vascular=cv2.GaussianBlur(fine,(0,0),9)*19
    grain=cv2.GaussianBlur(fine,(0,0),2)*9
    tone=212+1.68*fine+.56*p+grain
    rgb=np.stack([tone+1.8*vascular,tone-.94*vascular,tone-1.14*vascular],2)
    dy,dx=np.gradient(.006*p+.024*fine+.014*grain)
    return dict(map=webp(rgb,quality=91),normal=webp(127.5+127.5*unit(np.stack([-dx,dy,np.ones_like(dx)],2)),quality=91))

def levels(near,limits):
    out={}
    for k,n in limits.items():
        o=near[k]
        v=geometry.simplify(o,n,weld=True,keep_rim=True)
        idx=cKDTree(o['p']).query(v['p'])[1]
        v['n']=o['n'][idx]
        v['d']={name:d[idx] for name,d in o['d'].items() if name.startswith('outfit_')}
        out[k]=v
    return out

def build(who,output,quick=False):
    parts,J,frames,parents=rig.fit(who)
    hem,belt=dress.top(who,parts,J,sport=True)
    dress.trousers(who,parts,J,hem,belt)
    geometry.anatomy(who,parts,J)
    for k in ('Shirt','Arms'):geometry.twists(parts[k],J)
    maps={}
    arms=parts['Arms'];arms.pop('binding')
    limbs.shape_hand(arms,J,who=='leo')
    forearms.finish(who,parts,J,maps,refinement=4050)
    body.hair_joints(who,J)
    deform.deform(who,parts,J,frames,parents)
    p=parts['Pants'];parts['Pants']=geometry.subset(p,p['t'][p['p'][p['t'],1].min(1)>.701])
    parts['Arms']=geometry.subset(arms,arms['t'][arms['p'][arms['t'],1].mean(1)<1.335])
    arms=parts['Arms']
    forearms.upper_arm(who,arms,J)

    names,_,fit=bindings(who)
    assert list(J)==names
    sculpt(who,parts,J)
    shirt=parts['Shirt']
    geometry.refine(shirt,3230,cloth=True)
    throat_mesh=throat(who,shirt,J)
    top,delts=split_top(who,shirt)
    shoulders=rig.merge([throat_mesh,delts])
    x,y,z=shoulders['p'].T
    shoulders['uv']=np.c_[x+.55*z,y-.69*z]*4
    legs,pants=leg_pair(who,J,parts['Pants'])
    geometry.refine(pants,1310,cloth=True)
    for k in ['Shirt','Pants']:maps[k]=textile(k,who)
    maps['Shoulders']=maps['Legs']=maps['CollarSkin']=dermis()
    near=dict(Arms=arms,Nails=parts['Nails'],Shirt=top,Pants=pants,Legs=legs,Shoulders=shoulders)
    import feet
    feet.sculpt(who,near,J)
    for key,o in near.items():
        if key=='Nails':continue
        x,y,z=o['p'].T
        # Subtle variations in ease preserve the three old outfit presets.
        if key in ('Shirt','Pants','Arms'):
            ease=bell(y-(1.126 if key=='Shirt' else .837 if key=='Pants' else 1.19),.069 if key!='Arms' else .045)
            if key=='Arms':ease*=ramp(abs(x),.34,.395)
            for label,depth in [('sporty',-.0015),('evening',.002)]:
                o['d']['outfit_'+label]=np.c_[np.sign(x)*ease,ease*0,ease*.4]*depth
    for s,sign in [('_l',1),('_r',-1)]:
        x,y,z=top['p'].T
        pull=ramp(sign*x,.01,.085)*bell(y-1.329,.058)*bell(z-.102,.072)
        top['d']['body_cross'+s]=pull[:,None]*[-.006*sign,.002,-.005]
        x,y,z=pants['p'].T
        pants['d']['body_raised'+s]=(ramp(sign*x,.01,.074)*bell(y-.785,.056)*ramp(z,.01,.084))[:,None]*[0,.005,-.007]
    from settle import settle
    from trim import bind_top
    import fibres
    from humerus import rebuild
    rebuild(near,J,who)
    arms=near['Arms']
    settle(who,near,J,fit)
    from form import fit_pose
    fit_pose(who,near)
    import contours
    contours.detail(near,J)
    bind_top(who,near)
    top,shoulders=near['Shirt'],near['Shoulders']
    # A flexed elbow retains the width of the two epicondyles. Blend the
    # support over both segments and stop before the long forearm ridge.
    for side in ['_l','_r']:
        a,b,c=[J[k+side] for k in ['upperarm','lowerarm','hand']]
        axis=unit(unit(b-a)+unit(c-b))
        for o in (arms,shoulders):
            p=o['p'];d=(p-b)@axis
            u,nu,ru=deform.radial(p,a,b)
            v,nv,rv=deform.radial(p,b,c)
            n=mix(nu,nv,ramp(d,-.044,.044)[:,None])
            area=bell(d,.099)*ramp(np.linalg.norm(p-b,axis=1),.155,.096)
            shape=n*(area*(.0054 if who=='leo' else .00165))[:,None]
            o['d']['body_elbow'+side]=o['d'].get('body_elbow'+side,0)+shape
            if who=='nia':
                # Reaching overhead rotates the upper arm around its long
                # axis. Restore the lost section, fading into the epicondyles.
                lift='body_lift'+side
                o['d'][lift]=o['d'].get(lift,0)+n*(area*.00265)[:,None]
            o['d']['body_roll'+side]=o['d'].get('body_roll'+side,0)+n*(area*.00418)[:,None]
        # The seated tissues spread sideways rather than vanishing into the
        # pelvis. The returned volume is centred well above the hems.
        p=pants['p']
        x,y,z=p.T
        sign=1 if side=='_l' else -1
        spread=bell(y-.829,.068)*ramp(sign*x,.018,.084)*ramp(y,.719,.764)*ramp(y,.92,.885)
        # The original denim fit compresses the back much more than a
        # short stretch panel. Leave room over the gluteal fold.
        pants['d']['body_sit'+side]*=.64
        pants['d']['body_sit'+side]+=spread[:,None]*[.009*sign,0,-.007]
        # Release the back hem where the calf closes against the thigh.
        p=pants['p'];x,y,z=p.T
        relief=ramp(y,.79,.69)*ramp(z,.024,-.044)*ramp(sign*x,.004,.06)
        pants['d']['body_knee'+side]+=relief[:,None]*[0,.007,.018]
        p=legs['p']
        lateral=p[:,0]-J['calf'+side][0]
        mask=bell(p[:,1]-.512,.099)*bell(lateral,.101)
        vec=unit((p-J['calf'+side])*[1,0,1])
        if who=='nia':
            for o in [pants,legs]:
                xh,yh,zh=o['p'].T
                lip=bell(yh-.665,.046)*bell(sign*xh-.092,.041)*bell(zh+.035,.041)
                o['d']['body_knee'+side]+=lip[:,None]*[0,.006,.009]
        legs['d']['body_knee'+side]+=vec*(mask*(.00075 if who=='leo' else -.00265))[:,None]
    # Tailor a small welt pull as the elbows bend, without dragging the
    # arm itself. The triceps and forearm retain their independent shapes.
    for side,sign in [('_l',1),('_r',-1)]:
        x,y,z=top['p'].T
        axilla=bell(sign*x-.143,.046)*bell(y-1.296,.055)*ramp(z,.015,.086)
        top['d']['body_curl'+side]=top['d'].get('body_curl'+side,0)+axilla[:,None]*[-.0018*sign,.002,.001]
    for side,sign in [('_l',1),('_r',-1)]:
        # A relaxed hand may press the side of the shorts. Keep the
        # opening continuous by applying the same field to both surfaces.
        for o in [pants,legs]:
            x,y,z=o['p'].T
            press=ramp(sign*x,.119,.177)*ramp(y,.566,.693)*ramp(y,.884,.795)
            o['d']['body_brush'+side]=press[:,None]*[-sign*.016,0,-.004]
    contours.correct(near,J)
    sew_weights([arms,legs,shoulders,top,pants])
    b=boundary(who)
    for o in [shoulders]:
        d,i=cKDTree(b['p']).query(o['p']);sel=d<1.e-6
        assert len(np.unique(i[sel]))==48
        o['n'][sel]=b['n'][i[sel]]
        for delta in o['d'].values():delta[sel]=0
    fibres.bake(who,near,J)
    top['gpu']['_TRIM']=top['trim']
    # Archive-only neckline. The portrait loader removes this patch.
    collar=geometry.subset(shoulders,shoulders['t'][np.isin(shoulders['t'],np.where(sel)[0]).any(1)])
    near['CollarSkin']=collar
    if not quick:
        mid=levels(near,dict(Arms=5500,Shirt=2350,Pants=1650,Shoulders=2500,Legs=5400))
        far=levels(mid,dict(Arms=1300,Shirt=850,Pants=690,Shoulders=840,Legs=1650))
    else:mid={};far={}
    for tier in (mid,far):
        if tier:tier['CollarSkin']=collar
    print(who,{k:len(v['t']) for k,v in near.items()})
    print('triangles:',[sum(len(v['t']) for v in tier.values()) for tier in (near,mid,far)])
    path=output/f'body-{who}.glb'
    size=glb.export(path.with_suffix('.part'),who,J,frames,parents,near,far,maps,set(),fit=fit,mid=mid)
    assert size<12_000_000,size
    path.with_suffix('.part').replace(path)
    print(path,size)

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('who',choices=['leo','nia','both'])
    parser.add_argument('--quick',action='store_true')
    parser.add_argument('--output',type=Path,default=MODELS)
    args=parser.parse_args()
    args.output.mkdir(exist_ok=True,parents=True)
    for who in (['leo','nia'] if args.who=='both' else [args.who]):build(who,args.output,args.quick)
