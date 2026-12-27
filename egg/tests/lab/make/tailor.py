"""Drape over the dressed MPFB helpers, then project the samples into rig space."""
import json, subprocess
from pathlib import Path
import numpy as np
from glb import normals, unit, weights
from dress import ramp
from deform import bell

POSES={'Shirt':('stand','lift','reach','across','curl','waist','sit'),
       'Pants':('stand','sit','step','fold','raised')}
CUTS=('outfit_sporty','outfit_evening')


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
        p[:,0]+=x*middle*(.122 if leo else .107)
        p[:,2]+=(z-.027)*middle*.065
        side=ramp(u,.114,.171)*ramp(u,.324,.25)*ramp(y,1.24,1.335)
        side*=ramp(o['uv'][:,1],.820,.740)
        p[:,1]+=(.013 if leo else .023)*side
        p[:,0]+=np.sign(x)*(.009 if leo else .011)*side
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
            for key in keys+CUTS:
                pose=poses['stand' if key in CUTS else key]
                source=p+o['d'][key][first] if key in CUTS else p
                mats=np.array([pose[k] for k in names]).reshape(-1,4,4).transpose(0,2,1)
                m=(mats[ji]*w[:,:,None,None]).sum(1)[:,:3]
                q=np.einsum('ijk,ik->ij',m[:,:,:3],source)+m[:,:,3]
                posed.append(q)
            from panels import block
            block(data,role,p,t,o['uv'][first],free,posed)
            data[role+'P']=np.array(posed)
            data[role+'T']=t
            data[role+'Pin']=1-free*(.82+.095*np.cos(31*x+19*y+9*z))
            data[role+'Free']=free
            continue
        with np.load(path) as inputs:
            posed=inputs[role+'P']
            assert np.array_equal(inputs[role+'T'],t) and posed.shape[1:]==p.shape
        # Follow only the surface normal. Tangential drift would pull the
        # weave and open the seams. Bound excursions under very deep bends.
        n=normals(p,t)
        folds={}
        for key,d,q in zip(keys+CUTS,data[role],posed,strict=True):
            r=np.sum(d*normals(q,t),1)
            high=r-.72*smooth(r[:,None],t,3).ravel()
            folds[key]=free*.0065*np.tanh(high/.005)
        # Carry the high frequency drape into the normal atlas on the
        # refined topology, without stretching the weave near the joins.
        d=folds['stand']
        o.setdefault('masks',{})['drape']=(d-.6*smooth(d[:,None],t,2).ravel())[ix]
        o['p']+=(n*d[:,None])[ix]
        # Keep a separate settled surface for each fitted block. They
        # share only the changes in tension relative to the resting pose.
        for cut in CUTS:
            o['d'][cut]+=(n*(folds[cut]-d)[:,None])[ix]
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
                elif key=='raised':
                    crop*=ramp(y,.25,.48)*ramp(y,.874,.746)
                elif key=='sit' and role=='Shirt':
                    crop*=ramp(y,1.27,1.12)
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
        blend=.69*ramp(y,.661,.757)*ramp(y,.895,.827)
        blend*=ramp(u,.008,.054)*(.48+.52*ramp(z,.055,-.021))
        blend*=ramp(v,.0101,.047)
        for _ in range(8):
            base+=blend[first,None]*(smooth(base,t)-base)
        p[:]=base[ix]
        # Ease the pocket curve into the straight leg. Leave the fly and
        # the sewn belt edge fixed so that the lip still sits on its panel.
        hip=bell(y-.817,.054)*ramp(u,.095,.176)*ramp(y,.884,.855)
        p[:,0]-=sign*hip*ramp(v,.0101,.047)*(.005 if who=='leo' else .008)
    n=normals(p[first],t)[ix]
    # Near the hip the wrist can compress both layers at once. Give the
    # trouser waist and shirt return the same displacement at their join.
    for sign,key in [(1,'_l'),(-1,'_r')]:
        side=ramp(sign*x,.076,.145)*ramp(u,.244,.205)
        side*=ramp(y,.694,.831)*ramp(y,1.268,1.127)
        side*=ramp(abs(z-.026),.116,.032)
        add(o,'flank'+key,np.column_stack((-sign*.043*side,.001*side,-.003*side)))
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
        # The hem rests on the high hip. Two oblique buckles gather at
        # the side seam, with a shorter fold on the weight-bearing side.
        bias=h-.992+.21*x+.014*np.sin(15*x+.67)+.085*z
        irregular=bell(x+.097,.108)+.69*bell(x-.132,.075)
        d+=flank*irregular*(.009*ridge(bias,.018)+.006*ridge(bias-.051+.23*x,.014))
        d+=.0074*ridge(h-.934+.16*x+.008*np.sin(26*x),.014)*bell(x-.062,.108)
        hang=ramp(h,.912,.971)*ramp(h,1.248,1.119)*flank
        drift=x+.009*np.sin(18*h+16*x)
        d+=hang*front*(.0047*ridge(drift-.069,.017)+.0031*ridge(drift+.089,.013)-.0021*ridge(drift+.027,.021))
        d+=hang*(1-front)*(.006*ridge(h-1.054-.22*x+.009*np.sin(27*x),.018)+.004*ridge(h-1.012+.16*x,.013))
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
            # A broad panel needs an armhole boundary, not a fixed width
            # cutoff: otherwise the widest part bypasses the compression.
            sleeve=sum(o['w'].get(b+k,0) for b in ('upperarm','upperarm_twist','soft_upperarm'))
            ribs=ramp(side*x,.082,.145)*ramp(sleeve,.59,.06)
            ribs*=bell(y-1.158,.157)*bell(z-.029,.096)*ramp(y,1.332,1.255)*(v<.725)
            if who=='leo':
                depth=.022+.018*bell(y-1.221,.047)
            else:
                depth=.011+.024*bell(y-1.054,.064)+.007*bell(y-1.230,.041)
            add(o,'ribs'+k,np.column_stack((-side*depth*ribs,.0015*ribs,np.zeros_like(ribs))))
            # A bent hip brings the forearm past the waist before it
            # reaches the lap. Release that local compression on standing.
            bend=ramp(side*x,.096,.155)*bell(y-1.037,.103)*bell(z-.029,.091)
            add(o,'sit'+k,np.column_stack((-side*.021*bend,bend*0,bend*0)))
            chest=bell(side*x-.080,.082)*bell(y-1.310,.065)*ramp(z,.071,.132)*(v<.725)
            compression=.0315 if who=='leo' else .019
            add(o,'dimple'+k,np.column_stack((np.zeros_like(chest),(.0032 if who=='leo' else .0024)*chest,-compression*chest)))
        d*=1.24*ramp(y,1.419,1.358)*(v<.725)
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
        d+=.0038*ridge(y-.165-.039*l+.012*np.sin(27*z+sign),.014)*bell(l-.31,.74)
        d+=.0016*np.sin(17*y+5*l+5*z+sign)*bell(y-.37,.185)
        d+=.0041*ridge(y-.784-.24*u+.007*np.sin(24*x),.011)*front*ramp(u,0,.086)
        whisker=y-.772-.39*u+.008*np.sin(26*x+17*z)
        d+=.0042*front*ridge(whisker,.008)*bell(u-.091,.059)
        d+=.0043*ridge(y-.126-.033*l-.014*np.cos(34*z+sign),.014)*bell(l+.24,.87)
        d*=1.19*ramp(y,.087,.112)*ramp(y,.87,.819)
        for s,k in [(1,'_l'),(-1,'_r')]:
            leg=ramp(s*x,.014,.064)
            outer=ramp(s*x,.099,.167)
            # Compress the cloth and soft mass only on the outer side of
            # each leg. Preserve the inseam, patella and inner silhouette.
            for key,centre,width,depth in [('press',.708,.147,.032),('shin',.347,.112,.027)]:
                pressure=bell(y-centre,width)*outer*ramp(y,.872,.808)
                if key=='press':
                    if who=='nia':
                        pressure+=.39*bell(y-.788,.076)*outer*ramp(y,.854,.805)
                    else:
                        pressure+=.27*bell(y-.70,.052)*outer*ramp(z,.009,.055)
                    # The palm compresses a strip down the side seam.
                    # Preserve the fullness of the denim behind it.
                    pressure*=1-(.11 if who=='leo' else .54)*ramp(z,.017,-.061)
                push=np.column_stack([-s*pressure*depth,.0018*pressure*np.sin(79*y),-.003*pressure])
                add(o,key+k,push)
            kfold=(.006*ridge(a,.010)+.0051*ridge(a+.051,.011))*(1-front)
            add(o,'knee'+k,n*((kfold-.68*d*front*knee)*leg)[:,None])
            seat=leg*front*.006*ridge(y-.819+.21*u+.014*np.sin(22*x),.011)
            add(o,'sit'+k,n*seat[:,None])
            # Seated palms compress the front of the thighs. Keep the
            # inseam and knee fixed even when both hands bear weight.
            lap=ramp(s*x,.006,.052)*ramp(u,.194,.139)*ramp(z,.008,.073)
            lap*=ramp(y,.498,.572)*ramp(y,.846,.743)
            add(o,'lap'+k,lap[:,None]*[0,0,-.077 if who=='leo' else -.042])
        for cut,loss in [('sporty',.37),('evening',.74)]:
            o['d']['outfit_'+cut]-=n*(loss*d)[:,None]
    # Assign UV splits the same displacement, including where a seam
    # crosses the collar chart. Suppress both sides of a pinned boundary.
    skip=np.unique(ix[(v>.725) if role=='Shirt' else ((v>.96)|(v<=.0101))])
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
    data=[p,occ,o['masks']['drape'][first]]
    if role=='Shirt':data.extend([o.pop('armhole')[first],o.pop('relaxed')[first]])
    fields=np.column_stack(data)[ix]
    x,y,z,ao,drape,*stitch=atlas(o['uv'],o['t'],fields,size,size)
    v,u=np.indices((size,size),dtype='f')/size
    g=np.random.default_rng(171 if who=='leo' else 217)
    fiber=g.standard_normal((size,size),dtype='f')
    if role=='Shirt':
        # Plied single jersey and a deeper, denser rib at neck and hem.
        rib=(v>.884)|((v>.731)&(v<.814))
        yarn=np.sin(1400*u+1.2*np.cos(780*v))*np.cos(760*v)
        yarn=np.where(rib,np.sin(1720*u+.31*np.cos(460*v)),yarn)
        underarm=bell(abs(x)-.171,.045)*bell(y-1.272,.094)*bell(z-.014,.081)
        shadow=-20*ao-16*underarm-6*bell(y-1.413,.029)
        # Flecked cotton with millimetre yarn and broad changes in dye.
        shade=.917
        marle=cv2.resize(g.standard_normal((213,168),dtype='f'),(size,size),interpolation=cv2.INTER_CUBIC)
        slub=cv2.resize(g.standard_normal((415,82),dtype='f'),(size,size),interpolation=cv2.INTER_CUBIC)
        shadow+=1.2*marle+1.6*slub
        # A narrow lockstitch joins the shoulder point and underarm.
        distance,sx,sy,sz=stitch
        cap=ramp(y,1.22,1.277)*(v<.725)*ramp(abs(x),.123,.151)
        join=bell(distance,.0014)
        bead=bell(distance+.0027,.0014)
        line=bell(distance+.0048,.00076)*(.59+.41*np.sin(1940*y+685*z))
        shadow+=cap*(-40*join+12*bead+25*line)
        h+=cap*(-.93*join+.47*bead+.24*line)
        # The fine valleys share the slope and endpoints of the bias
        # folds. They remain in the sleeve UVs as the cloth rotates.
        side=abs(sx)-(.187 if who=='leo' else .164)
        bias=sy-1.305-.52*side+.009*np.sin(42*sx+.64)
        fan=ramp(side,-.018,.012)*ramp(sy,1.40,1.347)*ramp(abs(sz),.010,.049)
        fan*=ramp(sy,1.188,1.247)*(v<.722)
        relief=bell(bias,.009)-.76*bell(bias+.011,.005)
        relief+=.69*bell(bias-.034,.007)-.55*bell(bias-.025,.005)
        shadow+=fan*relief*13
        h+=fan*relief*.81
        # Finer compression valleys share the cloth panel coordinates.
        # Fade out before reaching the turned edge or the next UV island.
        belt=sy-(.994 if who=='leo' else 1.023)
        panel=ramp(abs(sx),.179,.126)*ramp(sz,.021,.085)*(v<.725)
        def pinch(d,w):
            return bell(d,w)-.82*bell(d+1.19*w,.68*w)
        tension=belt-.19*sx+.017*np.cos(19*sx+.38)
        gathers=pinch(tension,.013)*bell(sx+.049,.123)
        gathers+=.81*pinch(tension-.057+.32*sx,.012)*bell(sx-.085,.079)
        gathers+=.57*pinch(belt-.127+.58*abs(sx)+.01*np.sin(sx*27),.008)*bell(sx+.114,.058)
        gathers+=.71*pinch(belt+.058-.25*sx+.009*np.sin(39*sx),.010)*bell(sx-.081,.077)
        gathers*=panel
        shadow+=23*gathers-9*np.maximum(0,-gathers)
        h+=1.56*gathers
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
        shadow+=2.3*grain_field(g,size,142)+1.2*grain_field(g,size,43)
        shade=.941
    c=c*shade+(shadow+6*fiber+6*yarn)[...,None]
    # The simulated height is linear inside each pattern triangle. Taking
    # its gradient directly prints the triangulation onto the knit. Round
    # the coarse field before adding millimetre-scale yarn and stitches.
    drape=cv2.GaussianBlur(drape,(0,0),5.8 if role=='Shirt' else 4.6)
    h=h*1.28+.064*fiber+.13*yarn-.37*ao+340*drape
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
        band(.5+sign*a,.152-.093*a+.0038*(b-1),.0002+.0040*np.sin(b*np.pi/4))
    o.update(merge([o,*extras]))


def finish_jersey(who,o,pose,overhead,joints):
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
    blend=(.18+.67*ramp(y,1.075,1.226))*ramp(y,1.447,1.404)
    blend*=1-ramp(y,1.338,1.396)*ramp(abs(x),.155,.090)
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
    o['relaxed']=xyz[ix]
    outer=abs(sx)
    # Measure the armhole after gravity has shaped the sleeve. Painting it
    # on the flat atlas would drag it over the shoulder cap during flexion.
    tip=.187 if who=='leo' else .164
    armhole=outer-tip+.235*np.clip(1.403-sy,0,.165)+.007*bell(sy-1.325,.044)
    o['armhole']=armhole[ix]
    shoulder=bell(outer-(.192 if who=='leo' else .167),.063)*bell(sy-1.382,.070)
    locked=np.unique(ix[o['uv'][:,1]>.725])
    shoulder[locked]=0
    crown=np.column_stack(((.003 if who=='leo' else -.0006)*np.sign(sx)*shoulder,(.014 if who=='leo' else .003)*shoulder,.040*sz*shoulder))
    # Short drag lines fan out from the armhole, stopping before the
    # centre chest. Pin the turned bindings to the skin.
    side=bell(outer-.157,.053)*ramp(sz,.018,.097)
    h=sy-1.298+.31*(outer-.162)+.008*np.sin(34*sx+.7)
    lines=side*(.0063*bell(h,.012)-.0045*bell(h+.014,.009)+.0047*bell(h-.032,.009))
    # Bias lines converge under the arm, each dying out before the crown.
    f=outer-tip
    pull=ramp(f,-.018,.011)*ramp(sy,1.413,1.359)*ramp(abs(sz),.008,.054)
    h=sy-1.305-.52*f+.009*np.sin(42*sx+.64)
    valley=.0057*bell(h,.011)-.0037*bell(h+.014,.008)
    valley+=.0041*bell(h-.033,.009)-.0028*bell(h-.022,.008)
    lines+=np.sign(sz)*pull*valley
    lines[locked]=0
    crown[:,2]+=lines
    # A long hanging fold ends in short diagonal ridges where the panel
    # catches the waistband. Form the folds after the coarse knit settles.
    waist=sy-(.994 if who=='leo' else 1.023)
    front=ramp(sz,.054,.119)*ramp(outer,.164,.116)
    bias=waist-.19*sx+.017*np.cos(19*sx+.38)
    pleat=.007*bell(bias,.016)-.005*bell(bias+.024,.014)
    pleat+=.006*bell(bias-.057+.32*sx,.014)*bell(sx-.069,.10)
    pleat-=.004*bell(bias-.079+.32*sx,.013)*bell(sx-.069,.10)
    pleat[locked]=0
    crown[:,2]+=front*pleat
    q+=crown@frame[:3,:3].T
    delta=np.linalg.solve(skin[:,:,:3],(q-posed)[...,None])[:,:,0]
    delta*=np.minimum(1.,(.009+.017*shoulder)/np.maximum(np.linalg.norm(delta,axis=1),1.e-8))[:,None]
    # Preserve the bias gathers at the waist as the shoulder relaxes.
    delta*= (.56+.44*ramp(y,1.052,1.213))[:,None]
    o['p']+=delta[ix]
    # A knit rounds the small facets at a fold. Keep ribbing crisp.
    n=normals(o['p'][first],t)
    yoke=ramp(y,1.333,1.405)*ramp(abs(x),.169,.112)
    yoke[locked]=0
    for i in range(6):
        strength=np.maximum(blend*.87,yoke*.86) if i<3 else yoke*.75
        n=unit(n+(avg@n-n)*strength[:,None])
    o['n']=n[ix]
    # Turning the shoulder through a large angle can amplify a millimetre
    # of settling into a sharp underarm pleat. Fair that *posed* surface
    # and store the result in the existing lift channels, not in the tee.
    raised=np.asarray(list(overhead.values())).reshape(-1,4,4).transpose(0,2,1)
    skin=(raised[ids[first]]*w[first,:,None,None]).sum(1)[:,:3]
    block=o['p'][first]+sum(o['d']['body_lift_'+s][first] for s in 'lr')
    lifted=np.einsum('ijk,ik->ij',skin[:,:,:3],block)+skin[:,:,3]
    ease=ramp(y,1.014,1.169)*ramp(y,1.444,1.402)*ramp(abs(x),.023,.107)
    ease*=1-ramp(y,1.32,1.389)*ramp(abs(x),.162,.109)
    ease[locked]=0
    q=lifted.copy()
    # Let the underside of the sleeve hang below the humerus. Pull down
    # the armhole but leave the top seam and its turned opening intact.
    frame=np.asarray(overhead['spine_03']).reshape(4,4).T
    chest=(q-frame[:3,3])@frame[:3,:3]
    lateral=np.abs(chest[:,0])
    armpit=bell(lateral-(.221 if who=='leo' else .19),.072)
    slack=armpit*ramp(chest[:,1],1.43,1.348)*ramp(chest[:,1],1.189,1.307)
    slack*=ramp(np.abs(chest[:,2]-.023),.117,.038)*ease
    q-=np.outer(slack,frame[:3,1])*.022
    for _ in range(21):
        normal=normals(q,t)
        drift=avg@q-q
        step=np.sum(drift*normal,axis=1)
        q+=ease[:,None]*(.49*normal*step[:,None]+.42*drift)
    # A blended shoulder can collapse the cloth between the deltoid and
    # the cuff. Support the knit on a tapered section in the raised pose.
    for side,sign in [('_l',1),('_r',-1)]:
        def point(bone):
            key=bone+side
            matrix=np.asarray(overhead[key]).reshape(4,4).T
            return matrix[:3,:3]@joints[key]+matrix[:3,3]
        start=point('upperarm')
        axis=unit(point('lowerarm')-start)
        apex=unit(np.array([0.,1.,0.])-axis*axis[1])
        front=unit(np.cross(axis,apex))*sign
        length=(q-start)@axis
        radial=q-start-np.outer(length,axis)
        rim=.141 if who=='leo' else .129
        grade=ramp(length,-.066,.035)*ramp(length,rim+.005,rim-.055)
        grade*=ramp(np.linalg.norm(radial,axis=1),.092,.063)*ramp(sign*x,.1,.164)
        grade[locked]=0
        centre=-.009*apex+(.003 if who=='leo' else .012)*front
        radius=.056 if who=='leo' else .046
        offset=radial-centre
        ease=radius+.009*ramp(length,.084,-.022)+.004*ramp(offset@apex,.01,-.028)
        expand=np.maximum(0,ease-np.linalg.norm(offset,axis=1))
        q+=unit(offset)*(.94*grade*expand)[:,None]
        for _ in range(3):
            q+=(avg@q-q)*(.45*grade)[:,None]
    move=np.linalg.solve(skin[:,:,:3],(q-lifted)[...,None])[:,:,0]
    move*=np.minimum(1.,.046/np.maximum(np.linalg.norm(move,axis=1),1.e-8))[:,None]
    for sign,key in [(1,'body_lift_l'),(-1,'body_lift_r')]:
        o['d'][key]+=(move*(sign*x>0)[:,None])[ix]


def sleeves(o,joints):
    # Ease the free turned edge over the arm, leaving the inner return
    # sewn to the skin. Work per cut so the longer sleeve keeps its pitch.
    from scipy.spatial import cKDTree
    uv=o['uv'][:,1]
    base=o['p'].copy()
    for cut in ('casual','sporty','evening'):
        key='outfit_'+cut
        p=base+o['d'].get(key,0)
        for sign,side in [(1,'_l'),(-1,'_r')]:
            axis=unit(joints['lowerarm'+side]-joints['upperarm'+side])
            sleeve=(sign*base[:,0]>.137)&(base[:,1]>1.1)
            def row(v):return np.flatnonzero(sleeve&(abs(uv-v)<1.e-5))
            edge=row(.844)
            assert len(edge)==29,len(edge)
            centre=p[edge[:-1]].mean(0)
            d=p-centre
            r=unit(d-np.outer(d@axis,axis))
            angle=np.arctan2(r[:,2],r[:,0]*sign)
            a=np.sin(3*angle+.43*sign)
            b=np.cos(5*angle+.9)
            ease=.0064+.0011*a+.0006*b+.0007*r[:,0]*sign
            # Join UV splits before rolling the seam allowance under.
            dist=cKDTree(p[row(.731)]).query(p)[0]
            weight=ramp(dist,.102,.004)*1.48
            weight[row(.745)]=1.25
            weight[row(.795)]=1.
            weight[row(.81)]=.98
            weight[edge]=0
            uneven=.0017*a-.0009*b+.0014*r[:,2]
            p+=weight[:,None]*(r*ease[:,None]+np.outer(uneven,axis))
        if cut=='casual':o['p'][:]=p
        else:o['d'][key]=p-o['p']
