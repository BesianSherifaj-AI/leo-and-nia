"""Transfer the old palette in segment space, then correct its anatomical support."""
import numpy as np
from scipy.sparse import coo_matrix,diags
from scipy.spatial import cKDTree
from anatomy3 import DIGITS,SIDES,rotation
from glb import unit

def ramp(x,a,b):
    u=np.clip((x-a)/(b-a),0,1)
    return u*u*(3-2*u)
def bell(x,w):return np.exp(-(x/w)**2)

def transferred(p,J,ref):
    keys=ref['names'].tolist();old=dict(zip(keys,ref['frames'][:,:3,3]))
    src=ref['p'];ix=ref['idx'];wt=ref['w']
    rot={};stretch={}
    for s,_ in SIDES:
        for a,b in [('upperarm','lowerarm'),('lowerarm','hand'),('hand','middle_01'),
                    ('thigh','calf'),('calf','foot'),('foot','ball')]:
            u=old[b+s]-old[a+s];v=J[b+s]-J[a+s]
            rot[a+s]=rotation(u,v)
            stretch[a+s]=np.eye(3)+np.outer(unit(u),unit(u))*(np.linalg.norm(v)/np.linalg.norm(u)-1)
        for key in keys:
            if not key.endswith(s):continue
            base=key[:-2].replace('soft_','').replace('_twist','')
            if key.startswith('hinge_'):base={'elbow':'lowerarm','wrist':'hand','shoulder':'upperarm','hip':'thigh','knee':'calf'}[base[6:]]
            if base.split('_')[0] in DIGITS:base='hand'
            if base+s in rot:rot[key]=rot[base+s]
    remap=np.zeros_like(src)
    for i,k in enumerate(keys):
        rows,col=np.where(ix==i)
        if not len(rows):continue
        matrix=rot.get(k,np.eye(3))@stretch.get(k,np.eye(3))
        remap[rows]+=wt[rows,col,None]*((src[rows]-old[k])@matrix.T+J[k])
    dist,ids=cKDTree(remap).query(p,k=5)
    a=1/(.005**2+dist**2);a/=a.sum(1,keepdims=True)
    w=np.zeros((len(p),len(keys)),np.float32)
    np.add.at(w,(np.arange(len(p))[:,None,None],ix[ids]),a[:,:,None]*wt[ids])
    return w

def surface_graph(t,n):
    a=t.ravel();b=np.roll(t,-1,axis=1).ravel()
    adj=coo_matrix((np.ones(len(a),'f'),(a,b)),shape=(n,n)).tocsr()
    return diags(1/np.maximum(1,adj.sum(1).A1))@adj

def bind(d,J,ref,digits):
    names=list(J);index={k:i for i,k in enumerate(names)}
    p=d['p'];x,y,z=p.T;t=d['t'];A=d['arm'].clip(0,1)
    # The source's broad selection gradient includes the sides of the rib cage.
    # Tighten it at the axillary crease before assigning the humeral rotation.
    S=J['upperarm_l']
    crease=ramp(y,S[1]-.015,S[1]-.116)
    A=A+(ramp(A,.29,.90)-A)*crease
    old=transferred(p,J,ref)
    graph=surface_graph(t,len(p))
    # Keep high-frequency sculpted surface detail out of the joint fields.
    N=d['n'].copy()
    for _ in range(22):
        N+=.76*(graph@N-N)
        A+=.77*(graph@A-A)
    d['smoothNormal']=unit(N)
    d['fadeArm']=A
    # Work on a welded domain. Never interpolate from a nearby hand to a thigh.
    w=np.zeros_like(old)
    def add(k,val):w[:,index[k]]+=val
    hip=J['pelvis'][1]
    sh=J['upperarm_l'][1]
    neck=d['R'][:,1].mean()
    # The torso passes force from the pelvis through the lumbar and thoracic spine.
    heights=[hip+.018,*[J['spine_0'+i][1] for i in '123']]
    trunk=np.array([ramp(y,heights[i]-.035,heights[i+1]+.028) for i in range(3)])
    throat=ramp(y,neck-.075,neck-.031)*ramp(abs(x+.011),.155,.110)
    nu=.78*np.maximum(throat,ramp(y,sh+.014,neck-.002))
    ax=abs(x+.012)
    collar=.64*ramp(y,sh-.143,sh+.033)*ramp(ax,.048,.143)*(1-throat)
    top=1-A
    lower=ramp(y,hip+.051,hip-.049)
    add('pelvis',top*(1-trunk[0])*(1-lower))
    add('spine_01',top*(trunk[0]-trunk[1]))
    add('spine_02',top*(trunk[1]-trunk[2]))
    add('spine_03',top*trunk[2]*(1-nu)*(1-collar))
    add('neck_01',top*nu)
    for s,sign in SIDES:
        side=ramp((x+.023)*sign,-.038,.038)
        add('clavicle'+s,top*side*trunk[2]*collar*(1-nu))
        def joint(k):return J[k+s]
        def put(k,val):add(k+s,val)
        # Share the roll of the upper limb over its length, using the same
        # midpoint pivots that the motion solver rotates each frame.
        S,E,W=[joint(k) for k in ('upperarm','lowerarm','hand')]
        arm=A*(sign*x>0)
        u=(p-S)@unit(E-S)/np.linalg.norm(E-S)
        v=(p-E)@unit(W-E)/np.linalg.norm(W-E)
        dist=(p-E)@unit(unit(E-S)+unit(W-E))
        socket=ramp(u,-.14,.38)
        fade=ramp(u,.63,.14)
        clav=fade*(1-socket)*.48
        shoulder=fade-clav
        put('clavicle',arm*clav)
        put('hinge_shoulder',arm*shoulder)
        # Support the convex side of a hinge over a longer arc. Keep the
        # compressed fold short so it cannot consume the full joint width.
        front=ramp(z-E[2],-.034,.046)
        band=.108-.061*front
        first=ramp(dist,-band,.005)
        last=ramp(dist,-.005,band)
        elbow=arm*(first-last)
        put('hinge_elbow',elbow)
        main=arm*np.maximum(0,1-first-fade)
        split=.72-.60*ramp(u,.08,.98)
        put('upperarm',main*(1-split));put('upperarm_twist',main*split)
        wrist=(p-W)@unit(W-E)
        carpal=ramp(wrist,-.048,.004)
        hand=ramp(wrist,-.004,.047)
        fore=arm*np.maximum(0,last-carpal)
        twist=.13+.76*ramp(v,.012,.965)
        put('lowerarm',fore*(1-twist));put('lowerarm_twist',fore*twist)
        put('hinge_wrist',arm*(carpal-hand));put('hand',arm*hand)
        # Distal labels come from disconnected digit sections on this very
        # surface. Extend up to each knuckle with a bounded geodesic blur.
        rows=np.flatnonzero((arm>.88)&(y<W[1]+.012))
        q=p[rows];local=graph[rows][:,rows]
        raw=np.zeros((len(rows),5));root=np.zeros_like(raw)
        for i,k in enumerate(DIGITS):
            a,b,c=[joint(f'{k}_{n:02d}') for n in (1,2,3)]
            u=unit(b-a);along=(q-a)@u
            lateral=np.linalg.norm(q-a-np.outer(along,u),axis=1)
            root[:,i]=ramp(along,-.026,.020)*bell(lateral,.015 if k!='thumb' else .021)
            raw[:,i]=np.isin(rows,digits[s][k])
        tags=raw.copy()
        for _ in range(15):tags=np.maximum(.79*raw,local@tags)
        influence=np.maximum(tags,root)
        strength=np.maximum(ramp(influence.max(1),.018,.48),ramp(W[1]-q[:,1],.075,.111))
        share=influence/np.maximum(1e-14,influence.sum(1,keepdims=True))
        move=w[rows,index['hand'+s]]*strength
        w[rows,index['hand'+s]]-=move
        for i,k in enumerate(DIGITS):
            a,b,c=[joint(f'{k}_{n:02d}') for n in (1,2,3)]
            bend1=ramp((q-b)@unit(c-a),-.010,.010)
            bend2=ramp((q-c)@unit(c-b),-.008,.008)
            for n,weight in enumerate([1-bend1,bend1*(1-bend2),bend1*bend2],1):
                w[rows,index[f'{k}_{n:02d}'+s]]+=share[:,i]*move*weight
        # Hip hinge takes half the femur swing. The soft thigh is also a
        # proximal twist helper, retaining its translational soft response.
        H,K,F,B=[joint(k) for k in ('thigh','calf','foot','ball')]
        leg=side*top*lower
        knee=(p-K)@unit(unit(K-H)+unit(F-K))
        patella=ramp(z-K[2],-.043,.042)
        band=.057+.079*patella
        shin=ramp(knee,-.004,band);start=ramp(knee,-band,.004)
        delta=H[1]-y
        fold=ramp(delta,-.027,.134)
        support=1-fold
        put('hinge_hip',leg*support)
        weight=leg*(fold-start).clip(0,1)
        turn=.68*ramp(delta,.345,.096)
        put('soft_thigh',weight*turn);put('thigh',weight*(1-turn))
        put('hinge_knee',leg*(start-shin))
        ankle=ramp(F[1]-y,-.06,.032)
        toe=ramp(z-B[2],-.026,.029)*ramp(y,.095,.037)
        put('calf',leg*(shin-ankle).clip(0,1))
        put('foot',leg*ankle*(1-toe));put('ball',leg*ankle*toe)
    # Preserve fine soft weighting and pose-specific detail from the old
    # binding only within compatible regions of the transferred palette.
    support=w>.001
    for i,k in enumerate(names):
        if k.startswith('soft_'):
            support[:,i]=(A<.08) if 'arm' not in k else (A>.95)
    old*=support
    protect=np.maximum(ramp(y,sh-.25,sh-.11),bell(y-.368*float(d['h']),.075)*(1-A))
    blend=(.19-.179*protect)[:,None]
    w=(1-blend)*w+blend*old
    w*=1-throat[:,None]
    add('neck_01',throat*.78);add('spine_03',throat*.22)
    # Diffuse only through real edges. Keep the fine finger creases local.
    blur=(.40+.30*ramp(y,.88,1.21))[:,None].astype('f')
    for _ in range(6):w+=(graph@w-w)*blur
    active=np.flatnonzero(protect>.01)
    smooth=graph[active]
    amount=(.79*protect[active,None]).astype('f')
    for _ in range(10):w[active]+=(smooth@w-w[active])*amount
    w[-48:]=0;w[-48:,index['neck_01']]=.78;w[-48:,index['spine_03']]=.22
    ix=np.argpartition(-w,3,axis=1)[:,:4];best=np.take_along_axis(w,ix,axis=1)
    w.fill(0);np.put_along_axis(w,ix,best,axis=1)
    total=w.sum(1,keepdims=True)
    assert np.min(total)>1.e-6 and np.isfinite(w).all()
    return w/total

