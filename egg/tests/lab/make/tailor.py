"""Drape over the dressed MPFB helpers, then project the samples into rig space."""
import json, subprocess
from pathlib import Path
import numpy as np
from glb import normals, unit, weights
from dress import ramp
from deform import bell

POSES={'Shirt':('stand','lift','reach','across','curl','waist'),
       'Pants':('stand','sit','step','fold')}


def sewn(o):
    _,first,ix=np.unique(o['p'].round(6),axis=0,return_index=True,return_inverse=True)
    ix=ix.ravel()
    return first,ix,ix[o['t']]


def smooth(q,t,n=1):
    e=np.unique(t[:,[[0,1],[1,2],[2,0]]].reshape(-1,2),axis=0)
    # Include both directions along open boundaries.
    a,b=np.unique(np.concatenate([e,e[:,::-1]]),axis=0).T
    k=np.maximum(1,np.bincount(a,minlength=len(q)))
    for _ in range(n):
        q=np.stack([np.bincount(a,weights=c[b],minlength=len(q))/k for c in q.T],1)
    return q


def cut(who,parts):
    leo=who=='leo'
    for role in ('Shirt','Pants'):
        o=parts[role]
        p=o['p']
        x,y,z=p.T.copy()
        u=abs(x)
        # The lower tee hangs over the belt. Move both layers of the sewn
        # waistband by the same amount and keep the gusset at full depth.
        hem=.944 if leo else 1.022
        f=ramp(y,.738,hem)*ramp(y,1.245,hem+.032)*ramp(u,.225,.187)
        p[:,1]-=f*(.049 if leo else .097)
        p[:,0]+=x*f*(.072 if leo else .090)
        p[:,2]+=(z-.022)*f*.042
        if role=='Pants':
            # Give a straight leg some slack over the ankle and kneecap.
            s=np.sign(x)
            side=x-.103*s
            a=ramp(y,.102,.145)*ramp(y,.78,.67)
            p[:,0]+=side*a*(.092 if leo else .045)
            p[:,2]+=(z-.014)*a*(.063 if leo else .026)
            continue
        # A cotton knit spans the obliques instead of following every
        # contour. The outer shoulder falls away from the neck gradually.
        middle=ramp(y,hem,1.106)*ramp(y,1.30,1.19)*ramp(u,.208,.161)
        p[:,0]+=x*middle*(.066 if leo else .104)
        p[:,2]+=(z-.027)*middle*.065
        side=ramp(u,.114,.171)*ramp(u,.324,.25)*ramp(y,1.24,1.335)
        side*=ramp(o['uv'][:,1],.820,.740)
        p[:,1]+=(.011 if leo else .015)*side
        p[:,0]+=np.sign(x)*(.012 if leo else .006)*side
        first,ix,t=sewn(o)
        cap=side*ramp(y,1.454,1.422)
        cap[o['uv'][:,1]>.73]=0
        for _ in range(3):
            base=p[first]
            d=smooth(base,t)-base
            p+=.46*(d*cap[first,None])[ix]
        # Fair the rotations as well as the positions where sleeve meets
        # shoulder. Keep the turned sleeve and collar locked to their skin.
        keys=list(o['w'])
        w=np.stack(list(o['w'].values()),axis=1)[first]
        blend=cap[first,None]*.60
        for _ in range(3):
            w+=blend*(smooth(w,t)-w)
        for k,v in zip(keys,w.T):o['w'][k]=v[ix]


def samples(who,parts,path,prepare):
    if prepare:
        poses=json.loads(subprocess.check_output(['node',str(Path(__file__).with_name('drape-poses.mjs')),who]))
        data={}
    else:
        data=np.load(path.with_suffix('.fall.npz'))
    for role,keys in POSES.items():
        o=parts[role]
        first,ix,t=sewn(o)
        p=o['p'][first]
        x,y,z=p.T
        v=o['uv'][:,1]
        if role=='Shirt':
            # Pin the yoke, and the two edges of the turned hems.
            free=ramp(y,.94 if who=='leo' else .97,1.029 if who=='leo' else 1.05)*ramp(y,1.43,1.347)
            free[np.unique(ix[v>.726])]=0
        else:
            free=ramp(y,.114,.17)*ramp(y,.91,.825)
            free[np.unique(ix[v<.095])]=0
        if prepare:
            names=list(poses['stand'])
            ji,w=weights(o,{k:i for i,k in enumerate(names)})
            ji,w=ji[first],w[first]
            posed=[]
            for key in keys:
                mats=np.array([poses[key][k] for k in names]).reshape(-1,4,4).transpose(0,2,1)
                m=(mats[ji]*w[:,:,None,None]).sum(1)[:,:3]
                q=np.einsum('ijk,ik->ij',m[:,:,:3],p)+m[:,:,3]
                posed.append(q)
            data[role+'P']=np.array(posed)
            data[role+'T']=t
            data[role+'Pin']=1-free*(.77+.108*np.cos(31*x+19*y+9*z))
            data[role+'Free']=free
            continue
        with np.load(path) as inputs:
            posed=inputs[role+'P']
            assert np.array_equal(inputs[role+'T'],t) and posed.shape[1:]==p.shape
        # Follow only the surface normal. Tangential drift would pull the
        # weave and open the seams. Bound excursions under very deep bends.
        n=normals(p,t)
        folds={}
        for key,d,q in zip(keys,data[role],posed):
            r=np.sum(d*normals(q,t),1)
            high=r-.72*smooth(r[:,None],t,3).ravel()
            folds[key]=free*.0065*np.tanh(high/.005)
        o['p']+=(n*folds['stand'][:,None])[ix]
        # A single symmetric sample drives both sleeves independently.
        from scipy.spatial import cKDTree
        flip=cKDTree(p).query(p*[-1,1,1])[1]
        for key in keys[1:]:
            d=folds[key]-folds['stand']
            if key=='waist':
                add(o,'waist',(n*d[:,None])[ix])
                continue
            for side,sign in (('l',1),('r',-1)):
                s=d if sign==1 else d[flip]
                crop=ramp(sign*x,-.014,.092)
                if key=='across':
                    crop*=ramp(y,1.12,1.28)*.53
                elif key=='step':
                    crop*=ramp(y,.166,.36)*ramp(y,.835,.70)
                target='cross' if key=='across' else key
                add(o,target+'_'+side,(n*(s*crop)[:,None])[ix])
    if prepare:np.savez(path,**data)


def add(o,key,delta):
    delta[np.max(abs(delta),axis=1)<.00006]=0
    name='body_'+key
    o['d'][name]=o['d'].get(name,0)+delta


def relief(who,role,o,joints):
    """Crease pairs in metres. Preserve the collars, skin and turned returns."""
    p=o['p']
    x,y,z=p.T.copy()
    u=abs(x)
    sign=np.sign(x)
    v=o['uv'][:,1]
    first,ix,t=sewn(o)
    if role=='Pants':
        # Relax the zipper between the two leg patterns and the back yoke.
        # Weld UV copies before averaging. Keep the waistband and fly fixed.
        base=p[first].copy()
        blend=.59*ramp(y,.692,.763)*ramp(y,.875,.818)
        blend*=ramp(u,.008,.054)*(.48+.52*ramp(z,.055,-.021))
        for _ in range(5):
            base+=blend[first,None]*(smooth(base,t)-base)
        p[:]=base[ix]
        # Ease the pocket curve into the straight leg. Leave the fly and
        # the sewn belt edge fixed so that the lip still sits on its panel.
        hip=bell(y-.825,.051)*ramp(u,.095,.176)*ramp(y,.874,.843)
        p[:,0]-=sign*hip*(.008 if who=='leo' else .006)
    n=normals(p[first],t)[ix]
    def ridge(s,w):
        return bell(s,w)-.67*bell(s+1.31*w,w*.82)
    if role=='Shirt':
        # Oblique pulls die out before crossing the centre. Two shorter
        # folds spring from the armhole and another gathers above the hem.
        drop=.0 if who=='leo' else .025
        h=y-drop
        side=ramp(u,.011,.132)
        flank=ramp(u,.220,.141)
        front=ramp(z,.005,.093)
        base=1.006-.35*x+.015*np.sin(19*x-.21)
        d=.008*ridge(h-base,.014)*(.45+.55*side)
        d+=.0076*ridge(h-1.088+.49*u+.016*np.sin(21*x),.012)*side
        d+=.0038*ridge(h-1.062+.19*x+.019*np.sin(13*x+2),.009)*bell(x+.074,.088)
        d+=.005*ridge(h-1.19+.45*u+.026*np.sin(x*9),.018)*side
        d+=.0032*ridge(h-1.23+.58*u+.011*np.sin(14*x),.012)*side
        d+=.003*ridge(h-.941-.017*np.sin(29*x+3*z),.011)*ramp(u,.004,.102)
        d*=flank*ramp(h,.915,.952)*ramp(h,1.291,1.185)*(.59+.41*front)
        # Sleeve folds follow the grain around the cylinder, never across
        # the armpit join. The raised cap has a quieter radius than a cuff.
        for side,k in [(1,'_l'),(-1,'_r')]:
            a=joints['upperarm'+k]
            axis=unit(joints['lowerarm'+k]-a)
            l=(p-a)@axis
            r=p-a-np.outer(l,axis)
            edge=ramp(side*x,.153,.207)*ramp(np.linalg.norm(r,axis=1),.097,.060)
            gather=bell(l-.092,.061)*ramp(l,.018,.072)
            h0=l+.33*r[:,2]-.17*r[:,0]*side
            d+=edge*gather*(.0048*ridge(h0-.085,.009)+.0022*ridge(h0-.118,.008))
            # The seam line under the arm is in tension when reaching.
            tension=bell(side*x-.148,.076)*ramp(y,1.162,1.267)*ramp(y,1.398,1.32)
            d+=tension*.0046*ridge(y-1.175-.63*u+.05*(z-.09),.016)
            add(o,'lift'+k,n*((-.75*d*edge+.004*ridge(y-1.129-.76*u,.012)*tension)*(v<.725))[:,None])
            # Compression of the side panel and front of the knit. Leave
            # the turned bindings, the sleeve and the opposite panel alone.
            ribs=ramp(side*x,.067,.128)*ramp(u,.183,.161)*bell(y-1.198,.132)
            ribs*=bell(z-.037,.091)*ramp(y,1.332,1.255)*(v<.725)
            add(o,'ribs'+k,np.column_stack((-side*.031*ribs,.0015*ribs,np.zeros_like(ribs))))
            chest=bell(side*x-.080,.082)*bell(y-1.310,.065)*ramp(z,.071,.132)*(v<.725)
            compression=.0315 if who=='leo' else .019
            add(o,'dimple'+k,np.column_stack((np.zeros_like(chest),(.0032 if who=='leo' else .0024)*chest,-compression*chest)))
        d*=.94*ramp(y,1.419,1.358)*(v<.725)
        # An asymmetric side taper and a long curved shoulder seam on the
        # sport cut. The fine-gauge evening knit hangs straighter.
        for cut,scale in [('sporty',-.038),('evening',.028)]:
            a=ramp(y,.954,1.048)*ramp(y,1.313,1.208)*flank
            o['d']['outfit_'+cut][:,0]+=x*a*scale
            o['d']['outfit_'+cut][:,2]+=(z-.024)*a*scale
    else:
        # The front and rear breaks are offset. Sharper concertina creases
        # sit on the back of the knee and travel with flexion.
        l=(u-.103)/.072
        front=ramp(z,-.040,.056)
        a=y-.508+.024*l*sign+.009*np.cos(3.4*l+sign)
        knee=bell(y-.51,.085)
        d=(.006*ridge(a+.024,.010)+.005*ridge(a-.017,.008))*(1-.91*front)*knee
        d+=.0055*ridge(y-.466+.043*l+.007*np.sin(3*l+sign),.010)*front*bell(l-.47,.55)
        d+=.0038*ridge(y-.492-.027*l+.008*np.sin(4*l),.009)*front*bell(l+.42,.51)
        d+=.0045*ridge(y-.156-.027*l+.012*np.sin(27*z+sign),.009)
        d+=.0036*ridge(y-.201+.04*l-.005*np.cos(l*4+sign),.010)*ramp(l,-.7,.35)
        d+=.0016*np.sin(17*y+5*l+5*z+sign)*bell(y-.37,.185)
        d+=.0041*ridge(y-.784-.24*u+.007*np.sin(24*x),.011)*front*ramp(u,0,.086)
        d*=.91*ramp(y,.123,.149)*ramp(y,.87,.819)
        for s,k in [(1,'_l'),(-1,'_r')]:
            leg=ramp(s*x,.014,.064)
            outer=ramp(s*x,.099,.167)
            # Compress the cloth and soft mass only on the outer side of
            # each leg. Preserve the inseam, patella and inner silhouette.
            for key,centre,width,depth in [('press',.677,.109,.020),('shin',.380,.102,.017)]:
                pressure=bell(y-centre,width)*outer*ramp(y,.858,.794)
                push=np.column_stack([-s*pressure*depth,.0018*pressure*np.sin(79*y),-.003*pressure])
                add(o,key+k,push)
            kfold=(.006*ridge(a,.010)+.0051*ridge(a+.051,.011))*(1-front)
            add(o,'knee'+k,n*((kfold-.68*d*front*knee)*leg)[:,None])
            seat=leg*front*.006*ridge(y-.819+.21*u+.014*np.sin(22*x),.011)
            add(o,'sit'+k,n*seat[:,None])
            # Seated palms compress the front of the thighs. Keep the
            # inseam and knee fixed even when both hands bear weight.
            lap=ramp(s*x,.006,.058)*ramp(u,.194,.139)*ramp(z,.012,.088)
            lap*=ramp(y,.515,.627)*ramp(y,.846,.743)
            add(o,'lap'+k,lap[:,None]*[0,0,-.061 if who=='leo' else -.042])
        for cut,loss in [('sporty',.37),('evening',.74)]:
            o['d']['outfit_'+cut]-=n*(loss*d)[:,None]
    # Assign UV splits the same displacement, including where a seam
    # crosses the collar chart. Suppress both sides of a pinned boundary.
    skip=np.unique(ix[(v>.725) if role=='Shirt' else (v>.96)])
    delta=(n*d[:,None])[first]
    delta=.64*delta+.36*smooth(delta,t)
    delta[skip]=0
    p+=delta[ix]
    for value in o['d'].values():value[:]=value[first][ix]


def grain_field(g,size,frequency):
    import cv2
    return cv2.resize(g.standard_normal((frequency,frequency),dtype='f'),(size,size),interpolation=cv2.INTER_CUBIC)


def fabric(who,role,o):
    import cv2
    import dress
    from paint import atlas,webp
    size=1024
    c,h=dress.fabric(role,who,size)
    first,ix,t=sewn(o)
    p=o['p'][first]
    n=normals(p,t)
    # Crease shadows are tied to the actual relaxed folds, including the
    # underside of the shoulder, welt and binding. No baked light direction.
    hollow=((smooth(p,t,2)-p)*n).sum(1)
    occ=np.tanh(hollow/.006)
    occ=.38*occ+.62*smooth(occ[:,None],t,2).ravel()
    data=[p,occ]
    if role=='Shirt':data.append(o.pop('armhole')[first])
    fields=np.column_stack(data)[ix]
    x,y,z,ao,*stitch=atlas(o['uv'],o['t'],fields,size,size)
    v,u=np.indices((size,size),dtype='f')/size
    g=np.random.default_rng(171 if who=='leo' else 217)
    fiber=g.standard_normal((size,size),dtype='f')
    if role=='Shirt':
        # Plied single jersey and a deeper, denser rib at neck and hem.
        rib=(v>.884)|((v>.731)&(v<.814))
        yarn=np.sin(1400*u+1.2*np.cos(780*v))*np.cos(760*v)
        yarn=np.where(rib,np.sin(1720*u+.31*np.cos(460*v)),yarn)
        underarm=bell(abs(x)-.171,.045)*bell(y-1.272,.094)*bell(z-.014,.081)
        shadow=-10*ao-12*underarm-6*bell(y-1.413,.029)
        # Flecked cotton with millimetre yarn and broad changes in dye.
        shade=.917
        marle=cv2.resize(g.standard_normal((213,168),dtype='f'),(size,size),interpolation=cv2.INTER_CUBIC)
        slub=cv2.resize(g.standard_normal((415,82),dtype='f'),(size,size),interpolation=cv2.INTER_CUBIC)
        shadow+=3.2*marle+2.1*slub+1.8*grain_field(g,size,51)
        # A narrow lockstitch joins the shoulder point and underarm.
        distance=stitch[0]
        cap=ramp(y,1.22,1.277)*(v<.725)*ramp(abs(x),.123,.151)
        join=bell(distance,.0014)
        bead=bell(distance+.0027,.0014)
        line=bell(distance+.0048,.00076)*(.59+.41*np.sin(1940*y+685*z))
        shadow+=cap*(-40*join+12*bead+25*line)
        h+=cap*(-.93*join+.47*bead+.24*line)
        shadow+=11*ramp(v,.731,.739)*ramp(v,.81,.80)
        shadow-=19*bell(v-.826,.009)
    else:
        # Stagger indigo warp and pale weft, then lighten the high points.
        yarn=np.cos(1791*u+1397*v+.4*np.sin(104*v))
        yoke=ramp(v,.28,.245)*ramp(v,.055,.08)
        shadow=-16*ao-16*bell(v-.069,.026)-13*bell(v-.253,.017)
        shadow+=yoke*7*np.sin(v*137+14*np.sin(7*u))-.8
        # Indigo fades over the high parts of the thigh and keeps its
        # deeper blue on the protected inner and outer seams.
        faded=bell(abs(x)-.091,.057)*bell(y-.645,.171)*ramp(z,.042,.095)
        shadow+=23*faded-11*(1-faded)-9*bell(v-.95,.010)
        shadow+=5*grain_field(g,size,142)+3.7*grain_field(g,size,43)
        shade=.941
    c=c*shade+(shadow+6*fiber+6*yarn)[...,None]
    h=h*1.37+.074*fiber+.13*yarn-.37*ao
    dv,du=np.gradient(cv2.GaussianBlur(h.astype('f'),(0,0),.49))
    norm=unit(np.stack((-du,dv,np.ones_like(dv)),2))
    return {'map':webp(c,quality=91),'normal':webp(127.5+norm*127.5,quality=86)}


def details(o):
    """Lay turned belt loops and back pocket lips over the jeans panel.

    Interpolate the surface and its skin weights in the pattern, keeping
    the same continuous stitching as the wearer sits or turns.
    """
    from rig import merge
    from scipy.spatial import Delaunay
    ids=np.flatnonzero(o['uv'][:,1]<.249)
    chart=Delaunay(o['uv'][ids])
    extras=[]
    def band(u,v,rise):
        uv=np.column_stack([.01+.98*u.ravel(),v.ravel()])
        k=chart.find_simplex(uv)
        assert (k>=0).all()
        corners=ids[chart.simplices[k]]
        s=chart.transform[k]
        a=np.einsum('nij,nj->ni',s[:,:2],uv-s[:,2])
        bary=np.column_stack([a,1-a.sum(1)])
        def fetch(A):return np.einsum('ij,ij...->i...',bary,A[corners])
        p=fetch(o['p'])
        r=unit((p-[0,0,.020])*[1,0,1])
        offset=r*rise.ravel()[:,None]
        w={key:fetch(a) for key,a in o['w'].items()}
        d={key:fetch(a) for key,a in o['d'].items()}
        for key in ('outfit_sporty','outfit_evening'):
            d[key]-=offset+.006*r
        # Flatten belt loops beneath the shirt as the thigh rises.
        if v.max()<.08:
            for k,sign in [('l',1),('r',-1)]:
                side=ramp(sign*p[:,0],-.02,.02)
                d['body_sit_'+k]-=(offset+.009*r)*side[:,None]
        ix=np.arange(len(uv)).reshape(u.shape)
        a,b,c,f=[q.ravel() for q in (ix[:-1,:-1],ix[1:,:-1],ix[:-1,1:],ix[1:,1:])]
        tri=np.vstack((np.stack((a,b,c),1),np.stack((c,b,f),1)))
        if np.mean(np.sum(normals(p,tri)*r,1))<0:tri=tri[:,::-1]
        extras.append(dict(p=p+offset,uv=uv,t=tri,w=w,d=d))
    for sign in (-1,1):
        for centre in (.072,.224,.359,.485):
            a,b=np.meshgrid(np.array([-1,-.79,0,.79,1]),np.linspace(0,1,7))
            u=centre+.0073*a
            v=.014+.052*b
            rise=.0008+.0022*(abs(a)<.95)+.0016*np.sin(np.pi*b)-.0012*(abs(a)>.95)
            band(u if sign>0 else 1-u,v,rise)
        a,b=np.meshgrid(np.linspace(.044,.164,13),np.arange(5))
        band(.5+sign*a,.152-.093*a+.0038*(b-1),.0002+.0027*np.sin(b*np.pi/4))
    o.update(merge([o,*extras]))


def finish_jersey(who,o,pose):
    """Remove alternating ridges caused by skinning the long pattern spans.

    Fair the relaxed shape along surface normals only, then invert each
    four-weight blend to retain that shape in the A-pose garment.
    """
    from scipy.sparse import csr_matrix
    first,ix,t=sewn(o)
    p=o['p'][first]
    x,y,z=p.T
    matrices=pose
    ids,w=weights(o,{key:i for i,key in enumerate(matrices)})
    mat=np.asarray(list(matrices.values())).reshape(-1,4,4).transpose(0,2,1)
    skin=(mat[ids[first]]*w[first,:,None,None]).sum(1)[:,:3]
    posed=np.einsum('ijk,ik->ij',skin[:,:,:3],p)+skin[:,:,3]
    edges=t[:,[[0,1],[1,2],[2,0]]].reshape(-1,2)
    a,b=np.unique(np.concatenate([edges,edges[:,::-1]]),axis=0).T
    lengths=np.linalg.norm(posed[a]-posed[b],axis=1)
    weight=1./np.maximum(.004,lengths)
    weight/=np.bincount(a,weight,minlength=len(p))[a]
    avg=csr_matrix((weight,(a,b)),shape=(len(p),len(p)))
    blend=(.32+.56*ramp(y,1.06,1.205))*ramp(y,1.447,1.404)
    blend[np.unique(ix[o['uv'][:,1]>.725])]=0
    q=posed.copy()
    for _ in range(8):
        normal=normals(q,t)
        push=np.sum((avg@q-q)*normal,axis=1)
        q+=normal*(blend*push)[:,None]
    # Fit the crown over the deltoid with the arms down. Measuring this
    # slope in the rest pose leaves a hollow along the outer sleeve.
    frame=np.array(matrices['spine_03']).reshape(4,4).T
    xyz=(q-frame[:3,3])@frame[:3,:3]
    sx,sy,sz=xyz.T
    outer=abs(sx)
    # Measure the armhole after gravity has shaped the sleeve. Painting it
    # on the flat atlas would drag it over the shoulder cap during flexion.
    tip=.187 if who=='leo' else .164
    armhole=outer-tip+.235*np.clip(1.403-sy,0,.165)+.007*bell(sy-1.325,.044)
    o['armhole']=armhole[ix]
    shoulder=bell(outer-(.192 if who=='leo' else .167),.063)*bell(sy-1.382,.070)
    locked=np.unique(ix[o['uv'][:,1]>.725])
    shoulder[locked]=0
    crown=np.column_stack(((.007 if who=='leo' else .0005)*np.sign(sx)*shoulder,(.012 if who=='leo' else .005)*shoulder,.040*sz*shoulder))
    # Short drag lines fan out from the armhole, stopping before the
    # centre chest. Pin the turned bindings to the skin.
    side=bell(outer-.157,.053)*ramp(sz,.018,.097)
    h=sy-1.298+.31*(outer-.162)+.008*np.sin(34*sx+.7)
    lines=side*(.0042*bell(h,.012)-.003*bell(h+.014,.009)+.0027*bell(h-.032,.009))
    lines[locked]=0
    crown[:,2]+=lines
    q+=crown@frame[:3,:3].T
    delta=np.linalg.solve(skin[:,:,:3],(q-posed)[...,None])[:,:,0]
    delta*=np.minimum(1.,(.009+.017*shoulder)/np.maximum(np.linalg.norm(delta,axis=1),1.e-8))[:,None]
    # Preserve the bias gathers at the waist as the shoulder relaxes.
    delta*= (.56+.44*ramp(y,1.052,1.213))[:,None]
    o['p']+=delta[ix]
    # A knit rounds the small facets at a fold. Keep ribbing crisp.
    n=normals(o['p'][first],t)
    for _ in range(3):
        n=unit(n+(avg@n-n)*blend[:,None]*.87)
    o['n']=n[ix]
