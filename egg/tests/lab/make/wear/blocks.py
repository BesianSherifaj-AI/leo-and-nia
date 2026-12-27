"""Fit registered finished panels to measured circumferences on the joined sports layer."""
from draft import *
from finish import cycles,average,fair
from scipy.spatial import ConvexHull

def circumferences(p,t,mask,levels):
    # Slice triangles at the actual tape height instead of measuring
    # the nearest row of vertices, which differs between LODs.
    e=t[:,[[0,1],[1,2],[2,0]]].reshape(-1,2)
    i,j=e[mask[e].all(1)].T
    out=[]
    for h in levels:
        a=(p[i,1]<=h)&(p[j,1]>h)
        r,s=p[i[a]],p[j[a]]
        q=r+(s-r)*((h-r[:,1])/(s[:,1]-r[:,1]))[:,None]
        out.append(ConvexHull(q[:,[0,2]]).area)
    return np.array(out)

def tape(f,p,t,w,final=False):
    girl=f.female
    y=p[:,1]
    arm=w[:,f.arm].sum(1)
    levels=[f.hip+.028,1.05 if girl else 1.09,1.228 if girl else 1.337]
    # The elastic band takes up the slack in the high hip on a fitted top.
    allowance=np.array([.021 if girl and final else .049,.069 if girl else .099,.049])
    target=circumferences(f.p,f.t,~f.mask,levels)+allowance
    mask=arm<.25
    cx=np.interp(y,levels,[-.024,-.021,-.014])
    cz=np.interp(y,levels,[.014,.038,.034] if girl else [.014,.028,.018])
    for _ in range(4):
        got=circumferences(p,t,mask,levels)
        r=target/got-1
        k=Spline(levels+[f.neck[1]-.038],np.r_[r,0])(np.clip(y,levels[0],f.neck[1]-.038))
        k*=1-sat((arm-.15)/.52)
        hipline=sat(1-abs(y-levels[0])/.125) if final else 0
        p[:,0]+=(p[:,0]-cx)*k*(1+.54*hipline)
        p[:,2]+=(p[:,2]-cz)*k*(1-.63*hipline)
    if final:
        if girl:
            # The seat of the fitted trousers is behind the high hip and
            # narrows above it. Keep the back band just outside the denim.
            h=(y-f.hip)/f.s
            x,_,z=p.T
            side=abs(x+.023)
            body=1-sat((arm-.17)*4.1)
            band=sat((.161-h)/.105)*sat((h+.202)*11)*body
            rear=sat((.006-z)/.084)
            z+=.022*band*rear
            # Seat the outer quarter of the hem over the curved pocket.
            turn=sat((.067-h)/.065)*sat((h+.082)*35)*body
            x+=.0045*np.sign(x+.023)*turn*sat((side-.057)/.067)
            z+=.0065*turn*sat((side-.031)/.079)*sat((z-.024)*18)
            # Release the back from the fitted hollow, spreading that
            # length between the blades and the high hip.
            ease=sat(1-abs(h-.191)/.119)*body
            z-=ease*(.011*rear+.004)
            x-=(x+.021)*.024*ease
            # Distribute take-up along the side seam instead of pressing
            # all of it into one wide shelf just above the ribbing.
            taper=sat(1-abs(h-.061)/.098)*body
            x-=.0078*np.sign(x+.023)*sat((side-.072)/.054)*taper
            # The folded edge covers the mouth of each front pocket.
            z+=.006*turn*sat((side-.060)/.046)*sat((z-.008)*19)
            x+=.004*turn*sat((side-.095)/.036)*np.sign(x+.023)
            z+=.004*body*sat((.074-h)/.066)*sat((h+.12)/.09)*sat((z-.024)/.077)
        return np.round(1000*(circumferences(p,t,mask,levels)-target+allowance),1)

def extend(p,t,w,e,rings,weights):
    start=len(p)
    bands=np.vstack([e,np.arange(start,start+len(e)*len(rings)).reshape(-1,len(e))])
    # Reverse the existing boundary so normals agree across the join.
    faces=bands.ravel()[grid(len(bands),len(e),True)[:,::-1]]
    return np.vstack((p,*rings)),np.vstack((t,faces)),np.vstack((w,*weights))

def top_shell(f,g):
    src=g.get('base',g['id']);long=g['style']=='long'
    with np.load(CACHE/'wrap'/(f.who+'-red.npz'),allow_pickle=False) as a:
        p,t,w=[a[k].astype(float if k!='t' else int) for k in ('p','t','w')]
    girl=f.female;hip=f.hip
    x,y,z=p.T
    arms=w[:,f.arm].sum(1)
    loose=src in ('hoodie','pullover')
    # Set the high-hip seam. A small return on the lower edge lets it grip
    # without tracing the full seat circumference or creating a rigid hoop.
    belt=sat((hip+.15-y)*8)*(arms<.3)
    y-=belt*(.022 if girl else .029)
    flank=sat((hip+.136-y)*7.5)*(arms<.3)
    z-=flank*(z-.021)*(.046 if girl else .016)
    x-=(x+.022)*flank*(.046 if girl else .012)
    center=sat((z-.065)*13)*(arms<.25)
    z+=center*sat(1-abs(y-hip-.18)/.205)*(.006 if girl else .008)
    rims=list(cycles(t))
    cuffs=[]
    for e in rims:
        rim=p[e];m=rim.mean(0)
        if abs(m[0])<.095:continue
        sign=1 if m[0]>0 else -1
        side='l' if sign>0 else 'r'
        j0,j1,j2=[f.j[k+'_'+side] for k in ('upperarm','lowerarm','hand')]
        active=(arms>.19)&((x+.017)*sign>0)
        axis=sat((y-j1[1])/(j0[1]-j1[1]))
        centers=j1+(j0-j1)*axis[:,None]
        strength=sat((j0[1]+.071-y)*7.3)*active
        x-=strength*(x-centers[:,0])*.076
        z-=strength*(z-centers[:,2])*.076
        stop=hip+f.s*(.287 if g['cut']=='shortknit' else .252)
        if src=='training-shirt':stop+=.002
        border=sat(1-(y-m[1])/.125)*active
        border[e]=1
        y+=border*(stop-m[1])
        base=j1+(j0-j1)*sat((stop-j1[1])/(j0[1]-j1[1]))
        shape=p[e].copy()-m
        target=.052 if girl else .059
        r=unit(np.column_stack((shape[:,0],np.zeros(len(e)),shape[:,2])))
        # The outer arm continues down from the shoulder. Do not widen
        # the finished cuff when flattening an angled sleeve opening.
        fixed=base+target*r
        fixed[:,1]=stop+.14*(p[e,1]-p[e,1].mean())+.002*sign*r[:,0]
        displacement=fixed-p[e]
        tree=cKDTree(p[e][:,[0,2]])
        _,idx=tree.query(p[:,[0,2]])
        p+=displacement[idx]*(border**2)[:,None]
        p[e]=fixed
        w[e]=f.weights(fixed,np.ones(len(e),bool),np.zeros(len(e),bool))
        cuffs.append((e,j0,j1,j2,r))
    if long:
        for e,sh,el,hand,radial in cuffs:
            rings=[];weights=[]
            start=p[e].mean(0)
            for k in np.linspace(0,1,23)[1:]:
                h=start[1]*(1-k)+(hand[1]+.009)*k
                loc=np.array([np.interp(h,[hand[1],el[1],start[1]],[hand[i],el[i],start[i]]) for i in range(3)])
                radius=np.interp(k,[0,.25,.49,.84,.95,1],
                     [.052,.05,.051,.043,.039,.038] if girl else [.059,.056,.057,.05,.044,.042])
                if loose:radius+=.0015*np.sin(k*np.pi)
                q=loc+radial*radius
                ww=f.weights(q,np.ones(len(e),bool),np.zeros(len(e),bool))
                rings.append(q);weights.append(ww)
            p,t,w=extend(p,t,w,e,rings,weights)
    if src=='summer-dress':
        e=min(rims,key=lambda e:p[e,1].mean())
        rim=p[e].copy();m=rim.mean(0)
        phi=np.arctan2((rim[:,2]-m[2])/.125,(rim[:,0]-m[0])/.163)
        rings=[];weights=[]
        for k in np.linspace(0,1,20)[1:]:
            end=f.j['calf_l'][1]-.019
            y0=m[1]+k*(end-m[1])
            spread=.025*sat(k*3)+.083*k
            flare=(.174+spread)+(.014+.012*k)*k*np.cos(10*phi)
            rise=(.129+spread*.59)+k*.014*np.cos(10*phi)
            q=np.column_stack((m[0]+flare*np.cos(phi),y0+k*.009*np.sin(phi*3),.01+rise*np.sin(phi)))
            q=rim+(q-rim)*sat(k*3.8)
            q[:,1]=y0+k*.005*np.cos(phi*3+.21)
            blend=sat((q[:,0]+.096)/.166)
            ww=f.pin('thigh_l',len(q))*blend[:,None]+f.pin('thigh_r',len(q))*(1-blend[:,None])
            lift=.59*sat(k*2.7)
            rings.append(q);weights.append((1-lift)*f.pin('pelvis',len(q))+lift*ww)
        p,t,w=extend(p,t,w,e,rings,weights)
    # Fair the crown and wrists while keeping the edge in its plane.
    hold=np.zeros(len(p))
    hold[np.unique(boundary(t))]=1
    n=smooth(t,len(p))
    for _ in range(4):
        p+=.38*(1-hold[:,None])*(n@p-p)
        w=.77*w+.23*(n@w)
    w=w/w.sum(1,keepdims=True)
    tape(f,p,t,w)
    return p,t,w

def balance(f,g,p,t,w):
    """Re-block the neck, cuffs and ribbing using the wearer's cross-sections."""
    skin=f.body['Near_Arms'][0]
    x,y,z=p.T
    arm=w[:,f.arm].sum(1)
    rim=np.unique(boundary(t))
    hold=np.zeros(len(p),bool);hold[rim]=True
    shift=np.zeros_like(p)
    for e in cycles(t):
        q=p[e];m=q.mean(0)
        if m[1]>f.neck[1]-.127:
            a=np.unwrap(np.arctan2(q[:,0]-f.neck[0],q[:,2]+.012))
            a=fair(np.stack((np.sin(a),np.cos(a)),1),2)
            a=np.arctan2(a[:,0],a[:,1])
            c=np.cos(a);s=np.sin(a)
            # A bias binding follows the notch at the front and the much
            # higher line over the trapezius. Recover its radius from the skin.
            level=f.neck[1]-.034-.057*np.maximum(c,0)**1.65-.015*np.maximum(-c,0)**1.55
            if f.female:level+=.004-.003*c
            d0=skin-[f.neck[0],0,-.016]
            keep=(skin[:,1]>f.neck[1]-.118)&(np.abs(d0[:,0])<.11)
            h=d0[keep];rad=np.hypot(h[:,0],h[:,2])
            angles=np.arctan2(h[:,0],h[:,2])
            def chart(a,y):return np.column_stack((.082*np.cos(a),.082*np.sin(a),y))
            tree=cKDTree(chart(angles,h[:,1]))
            _,ix=tree.query(chart(a,level),7)
            r=fair(np.median(rad[ix],axis=1),4)+(.004 if f.female else .009)
            target=np.column_stack((f.neck[0]+s*r,level,-.016+c*r))
            shift[e]=target-q
        elif abs(m[0])>.095 and g['style']=='short':
            # Fit an oval to each upper arm, including the triceps behind
            # the joint line. 20 mm is the maximum clearance on either side.
            part=skin[(abs(skin[:,1]-m[1])<.013)&((skin[:,0]+.011)*np.sign(m[0])>.125)]
            lo,hi=np.percentile(part,[.1,99.9],axis=0)
            center=.5*(lo+hi);center[1]=m[1]
            radius=.5*(hi-lo)+(.010 if f.female else .011)
            r=unit(np.stack((q[:,0]-m[0],np.zeros(len(q)),q[:,2]-m[2]),1))
            target=center+unit(fair(r,4))*radius
            target[:,1]+=.008*r[:,0]*np.sign(m[0])
            shift[e]=target-q
    # Harmonic extension avoids creasing the first panel ring at a moved seam.
    matrix=smooth(t,len(p))
    for _ in range(92):
        u=matrix@shift
        shift[~hold]=u[~hold]*.982
    p+=shift
    # Carry the neckline into the upper chest without a dart at centre front.
    centre=sat((z-.038)*15)*sat(1-abs(x+.011)/.102)*sat((y-f.neck[1]+.24)*11)
    for _ in range(9):p+=(matrix@p-p)*(.62*centre*(~hold))[:,None]
    for _ in range(7):
        side=sat((y-f.neck[1]+.29)*6)*sat((abs(x+.011)-.065)*11)
        p+=(matrix@p-p)*(.42*side*(~hold))[:,None]
    if g['cut']!='summer':
        k=sat((f.hip+.104-y)*9.7)*(arm<.25)
        z+=k*(.020 if f.female else .014)*sat((.015-z)*10)
        z-=k*.009*sat((z-.05)*10)
        x-=k*(x+.023)*(.045 if f.female else .037)
        # Turn in the ribbing below the high hip, with no pouch above it.
        bottom=sat((f.hip+.035-y)/.046)*(arm<.23)
        x-=.056*(x+.023)*bottom
        z-=.084*(z-.018)*bottom
    # Keep the shaped crown but reduce the cap at the end of the shoulder.
    shoulder=sat((np.abs(x+.011)-(.165 if f.female else .181))*17)
    cap=sat((y-f.neck[1]+.246)*8)*shoulder
    x-=.014*np.sign(x+.011)*cap
    y-=.019*cap
    z-=(z+.005)*.105*cap
    y0=(y-f.hip)/f.s
    torso=1-sat((arm-.13)*4)
    # The front panel bridges the chest. An arched cross-section spreads
    # the darts into the armhole rather than tracing two individual lobes.
    u=abs(x+.018)
    if f.female:
        lift=sat((y0-.08)*6)*sat((.51-y0)*10)*torso*sat((z-.041)*16)
        profile=Spline([.07,.15,.24,.34,.39,.45,.52],[.145,.15,.157,.166,.162,.127,.082])
        base=profile(np.clip(y0,.07,.52))
        bow=base-.029*(u/.122)**2
        z+=lift*(bow-z)*.86
        # Carry the bias above the ribbing, leaving the waist visible.
        k=sat(1-abs(y0-.067)/.097)*torso
        z-=.011*k*sat((z-.045)*14)
        z+=.009*k*sat((-.008-z)*14)
    else:
        # Press the centre seam flat above the pocket.
        collar=sat(1-abs(y0-.433)/.099)*sat(1-u/.089)*sat((z-.036)*19)
        for _ in range(10):z+=(matrix@z-z)*.71*collar*(~hold)
    return p


def gathers(f,g,p,t,w):
    """Baste small tucks and ease into the flat pattern before the solve.

    Their direction is controlled by the shoulder line, side seam and hem.
    The solver redistributes the spare length against the animated form.
    """
    x,y,z=p.T
    n=unit(average(t,normal(p,t),2))
    side=x+.018
    h=(y-f.hip)/f.s
    arm=w[:,f.arm].sum(1)
    body=(1-sat((arm-.19)*4.5))*sat((h-.021)*27)*sat((.522-h)*11)
    front=sat((z-.03)*11)
    back=sat((.005-z)*13)
    def tuck(a,width):
        u=a/width
        return (1-1.65*u*u)*np.exp(-u*u)
    def fall(a,width):
        return np.exp(-(a/width)**2)
    # Three bias tucks converge on the lower side seams. The long back
    # fullness is eased between the blades and the centre waist.
    u=side/.15
    delta=(.012*tuck(h-.078-.046*u*u+.016*u,.025)
          -.010*tuck(h-.132-.041*u+.031*u*u,.028)
          +.006*tuck(h-.189+.056*u,.038)*sat((u+.48)*1.25))
    delta*=front*sat(1.6-.75*abs(u))
    delta+=.010*tuck(abs(u)-.90+.52*(h-.29),.155)*fall(h-.315,.111)*front
    for k,dx in enumerate((-.121,-.042,.036,.123)):
        shift=dx*(.82+.35*h)+(.012 if k%2 else -.009)*fall(h-.20,.154)
        delta+=(.008 if k in (0,3) else .006)*back*tuck(side-shift,.026)*fall(h-.285,.195)
    # Shape the knit without a tight band forcing a pouch above the hip.
    amount={'pocket':1.,'shortknit':.31,'knit':.61,'sport':.53,'hood':1.05,'summer':.44}.get(g['cut'],.62)
    # On the back, the fold is long and fades towards its two anchors.
    delta+=.006*back*tuck(abs(side)-.091-.087*(h-.24),.027)*fall(h-.26,.209)
    p+=n*(delta*body*amount)[:,None]
    # Long sleeves turn at the elbow under a slightly raked cuff.
    for sign in [-1,1]:
        el=f.j['lowerarm_'+('l' if sign>0 else 'r')]
        up=(y-el[1])+.36*(z-el[2])
        pinch=(.006*tuck(up-.106,.026)-.005*tuck(up-.062,.023))*sat((el[2]+.018-z)*22)
        pinch*=sat((arm-.41)*4)*(side*sign>0)
        p+=n*pinch[:,None]*sat((y-(f.hip+(.287 if g['cut']=='shortknit' else .252)*f.s))/.028)[:,None]
    return p


def finish_press(f,g,p,t,w):
    """Turn the rib band and press the seam allowances after the first fitting."""
    x,y,z=p.T
    h=(y-f.hip)/f.s
    u=x+.021
    arm=w[:,f.arm].sum(1)
    girth=1-sat((arm-.22)*4)
    n=unit(average(t,normal(p,t),2))
    girl=f.female
    if g['cut']!='summer':
        # Set the waistband on the high hip. The band follows the ellipse
        # of the trouser waist and the body panel blends in above it.
        band=sat((.124-h)/.077)*girth
        rx=(.166 if girl else .17)-(.015 if girl else .006)*sat(h/.106)
        rz=(.123 if girl else .129)-.009*sat(h/.11)
        mid=.021+.012*sat(h/.109)
        length=np.maximum(.1,np.hypot(u/rx,(z-mid)/rz))
        change=band*(1/length-1)
        x+=u*change
        z+=(z-mid)*change
        # Carry the ribbing down to the seat instead of stopping over the
        # narrower waist of the jeans. This also covers the top of the fly.
        drop=sat((.138-h)/.142)*girth
        y-=drop*(.033 if girl else .026)
        x-=(x+.022)*.036*drop
        z-=(z-.015)*.026*drop
    # Distribute the waist ease across the side seams, taking it out of
    # the front and back. The girth is checked again after this adjustment.
    if girl:
        centre=sat(1-abs(h-.19)/.163)**1.25*girth
        x+=u*.096*centre
        z-=(z-.043)*.079*centre
        if g['cut']!='summer':
            end=sat((.046-h)/.104)*girth
            x-=u*.082*end
            z-=(z-.017)*.043*end
    # Lower the end of the shoulder seam. Shoulders fall outwards below
    # the collar. Leave the rib upright at the neck.
    shoulder=sat((abs(u)-(.071 if girl else .086))/.105)
    shape=sat((y-f.neck[1]+.20)*9)*shoulder
    y-=(.016 if girl else .022)*shape
    z-=(z+.009)*shape*.082
    # Let the whole back fall from the blades. A fitted waist does not
    # follow the hollow of the spine as closely as the sports layer does.
    if girl:
        hollow=sat(1-abs(h-.19)/.156)*girth
        z-=.014*hollow*sat((.022-z)*15)
        z-=.007*hollow*sat((z-.05)*13)
        # Redistribute the depth along the grain. Move each horizontal
        # section together to bridge from bust to high hip, preserving ease.
        profile=Spline([-.07,.04,.095,.17,.23,.31,.37,.48,.53],
                       [-.009,-.009,-.002,.012,.012,.002,-.002,0,0])
        z+=girth*profile(np.clip(h,-.07,.53))
        if g['cut']!='summer':
            twist=sat((.145-h)/.118)*girth
            x-=.043*u*twist
            z-=.011*twist*sat((.011-z)*11)
        else:
            z-=.011*girth*sat(1-abs(h-.128)/.238)*sat((-.012-z)*16)
    # The head of a sleeve falls over the seam in a curve. Smooth the
    # transferred shoulder over several rings without moving the collar.
    pole=sat((abs(u)-.119)/.048)*sat((h-.271)/.117)
    for _ in range(5):
        p+=.67*pole[:,None]*(average(t,p,2)-p)
    if not girl:
        # An inset seam marks the break between the shoulder yoke and
        # sleeve head. The broad part of the sleeve falls almost straight.
        peak=sat((h-.33)/.113)*sat((.576-h)/.079)
        ext=sat((abs(u)-.129)/.086)
        x-=np.sign(u)*.008*peak*ext
        z-=(z+.004)*.065*peak*ext
        y-=.007*sat((h-.39)/.091)*ext
        # Ease taken up in a set-in sleeve breaks the shoulder line at
        # the armhole. Let the outer edge fall from there in a straight line.
        cap=sat((abs(u)-.16)/.061)*sat((h-.275)/.121)*sat((.545-h)/.073)
        x-=.009*np.sign(u)*cap
        seam=.167+.147*(.481-h)
        dart=np.exp(-((abs(u)-seam)/.011)**2)
        crown=sat((h-.29)/.112)
        p-=n*(.0058*dart*crown)[:,None]
    # Guide the end of the natural bias folds into the armholes.
    def fold(a,r):
        q=a/r
        return (1-1.86*q*q)*np.exp(-q*q)
    side=sat(1-abs(abs(u)-(.125 if girl else .136))/.059)
    face=sat((z-.033)*12)+sat((-.022-z)*11)
    pin=(.004*fold(h-.285+.45*(abs(u)-.115),.024)
        -.004*fold(h-.336-.37*(abs(u)-.115),.018))
    v=(.006*fold(h-.101-.39*u,.022)
       -.005*fold(h-.144-.32*u,.019))*sat((.147+u)*7)
    pinch=.53*pin*side+v*sat((h-.041)/.045)*sat((.238-h)/.069)
    if g['cut']=='summer':
        # Ease the skirt into unequal gores. The side panels have less
        # fullness and the hem falls lower at the back.
        below=sat((-h-.035)/.336)
        phi=np.arctan2((z-.01)/.166,u/.233)
        wide=np.cos(phi*10)
        sweep=np.sin(phi*3+.3)+.62*np.sin(phi*5-.9)
        bias=.012*np.sin(phi*7+.4*sweep+.8*below)+.008*sweep-.013*wide
        x+=below*np.cos(phi)*(bias-.026*np.cos(phi)**2)
        z+=below*np.sin(phi)*(.86*bias-.018)
        y+=below*(.008*sweep+.015*np.sin(phi))
        pinch*=.32
    if g['cut'] in ('shortknit','knit','sport'):pinch*=.65
    p+=n*(girth*face*pinch)[:,None]
    # The cuff turns slightly inward relative to the armhole. Short sleeves
    # have room for a finger and a half, including the binding.
    for e in cycles(t):
        c=p[e].mean(0)
        if abs(c[0])<.097:
            if c[1]>f.neck[1]-.13:
                # Round the rib at centre front and relax the vertical dart.
                q=sat((z-.023)*17)*sat(1-abs(x+.011)/.074)*sat((y-f.neck[1]+.197)*11)
                y+=.013*q
                ring=p[e].copy()
                pressed=fair(ring,3)
                # Keep the bias binding continuous across the centre front.
                p[e]+=.67*(pressed-ring)
                centre=p[e].mean(0)
                off=p[e]-centre
                if not girl:
                    x[e]-=.106*off[:,0]
                    z[e]-=.036*off[:,2]
                    y[e]-=.004*sat((abs(off[:,0])-.053)*28)
                y[e]=fair(y[e],4)
                # Interpolate the two sides of the neckline across the
                # centre. An abrupt clavicle weight change makes a V notch.
                w[e]=fair(w[e],6)
                t0=sat((y-f.neck[1]+.179)*11)*sat((z-.033)*17)*sat(1-abs(x+.011)/.091)
                w+=t0[:,None]*(average(t,w,6)-w)
                for _ in range(4):
                    z+=.52*t0*(average(t,z,3)-z)
                hold=np.ones(len(p));hold[e]=0
                for _ in range(10):
                    p+=.69*hold[:,None]*q[:,None]*(average(t,p,2)-p)
            continue
        if g['style']!='short':
            # Fullness stacks against the elbow and the rib at the wrist.
            lift=1 if c[0]>0 else -1
            joint=f.j['lowerarm_'+('l' if lift>0 else 'r')]
            d=y-c[1]
            bicep=sat((arm-.26)*3)*(u*lift>0)
            h1=d-.041+.37*(z-c[2])+.17*(x-c[0])*lift
            h2=y-joint[1]+.24*(z-joint[2])
            folds=.0038*fold(h1-.031,.021)-.0028*fold(h1-.074,.026)
            folds+=.0048*fold(h2-.01,.029)-.003*fold(h2+.046,.022)
            folds*=.35+.65*sat((joint[2]+.016-z)*15)
            p+=n*(bicep*folds*sat((d-.022)/.03))[:,None]
            # Taper below the elbow and gather onto the wrist binding.
            forearm=sat((joint[1]+.036-y)/.126)*bicep
            x-=(x-c[0])*forearm*.066
            z-=(z-c[2])*forearm*.057
            continue
        sign=np.sign(c[0])
        d=y-c[1]
        side=(u*sign>0)*sat((arm-.27)*3)
        from_edge=sat(1-d/.15)*side
        k=sat((d-.014)/.06)*from_edge
        a=x-c[0];b=z-c[2]
        cap=sat((abs(u)-(.175 if girl else .207))/.063)*sat((d+.03)/.15)*side
        x-=sign*.006*cap
        x-=a*from_edge*.093
        # Leave room on the inner/front quadrant for the relaxed biceps.
        inner=sat((.015-a*sign)/.047)
        z+=from_edge*(.005*inner*sat(b/.03)-.019*b)
        # Planar cuffs turn slightly towards the inside of the arm. A
        # softer taper below the cap lets them fall from the shoulder.
        y-=.003*sign*a/.06*from_edge
        if g['cut']=='shortknit':
            # Negative ease on the folded rib only. The sleeve eases into it.
            grab=sat((.066-d)/.051)*side
            x-=.129*a*grab
            z-=.111*b*grab
            y-=.005*grab*sign*a/.055
        x-=sign*(.005 if girl else .009)*sat((sign*a+.011)/.061)*side*sat(1-abs(d-.083)/.161)
        z-=.061*b*from_edge*sat((sign*a+.046)/.041)
        # Underarm folds converge towards the seam and die out at the cuff.
        v=(.009*fold(d-.089-.45*a*sign,.026)-.007*fold(d-.056-.32*a*sign,.021))
        z+=k*v*np.sign(b)
    return p


def sleeve_fit(f,p,t,w):
    # Hinge correctives are authored for skin. Applying their rotation at a
    # loose cuff collapses the sleeve when the elbow rises above the shoulder.
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import dijkstra
    edges=np.unique(np.sort(t[:,[[0,1],[1,2],[2,0]]].reshape(-1,2),axis=1),axis=0)
    length=np.linalg.norm(p[edges[:,0]]-p[edges[:,1]],axis=1)
    graph=coo_matrix((length,edges.T),shape=(len(p),len(p))).tocsr()
    for e in cycles(t):
        mid=p[e].mean(0)
        if abs(mid[0])<.09:continue
        side='l' if mid[0]>0 else 'r'
        sh,el=[f.j[k+'_'+side] for k in ('upperarm','lowerarm')]
        d=dijkstra(graph,indices=e,directed=False,min_only=True,limit=.75)
        length=sh[1]-mid[1]
        to=1-sat((d-length+.117)/.102)
        to*=np.maximum(sat((w[:,f.arm].sum(1)-.19)*2.1),sat((length-.038-d)/.062))
        u=sat((p[:,1]-el[1]+.05)/.102)
        a=f.pin('upperarm_'+side,len(p))*.91+f.pin('upperarm_twist_'+side,len(p))*.09
        b=.72*f.pin('lowerarm_'+side,len(p))+.28*f.pin('hand_'+side,len(p))*sat((el[1]-p[:,1]-.134)*8)[:,None]
        b=b/np.maximum(1.e-6,b.sum(1,keepdims=True))
        q=a*u[:,None]+b*(1-u[:,None])
        w+=to[:,None]*(q-w)
    return w

def wrap_stand(f,g):
    id=g['id']
    p,t,w=top_shell(f,g)
    balance(f,g,p,t,w)
    tape(f,p,t,w)
    gathers(f,g,p,t,w)
    arm=w[:,f.arm].sum(1)>.26
    q,_=skin(p,w,f.poses['A'])
    body,_=skin(f.p,f.w,f.poses['A'])
    pin=.085+.86*sat((p[:,1]-f.neck[1]+.168)*10)
    pin=np.maximum(pin,arm*.17)
    pin[np.unique(boundary(t))]=.87
    flat=q.copy()
    # Additional cut length between shoulder blade and hip. The placket and
    # edge anchors keep the take-up local during the standing solve.
    back=sat((.007-p[:,2])*9)
    k=sat((p[:,1]-f.hip-.04)/.36)
    take=(.015+.013*back)*k*(~arm)
    take+=.016*sat((p[:,1]-f.hip-.041)/.152)*(~arm)
    flat[:,1]+=take
    path=str(CACHE/(f.who+'-'+id))
    np.savez(path+'-table.npz',p=p,t=t,w=w,owner=np.arange(len(p)),pin=pin,arm=arm)
    name=path+'-stand.npz'
    np.savez(name,q=q,t=t,pin=pin,body=body,hull=f.t,flat=flat,seam=np.empty((0,2),int),heavy=g['cut'] in ('knit','hood'))
    return name

