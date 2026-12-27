"""Facial soft tissue and dentition for the fitted portrait heads."""
from io import BytesIO
import numpy as np
from PIL import Image
from faces import LID_L,LID_R,LIP,masks
from paint import enamel,webp,bell,fade


def _mouth(shapes,side,sign,x,y,z,leo,lining):
    # Use the wet line for both lips. Its movement must agree across the
    # opening, including on PP. The outer roll stretches thinner on a smile.
    a=np.abs(x)
    own=fade(sign*x,-8,8)
    half=np.abs(x[LIP[1,[12,26]]]).mean()
    u=np.minimum(a/half,1)
    wet=y[LIP[1,0]]
    corner=fade(u,.12,1)*bell(y-wet,14)*fade(a,44,25)*fade(z,99,126)
    col=np.minimum(np.arange(38),38-np.arange(38))
    upper=fade(col,14,9)[None,:]
    roll=np.array([0,0,.14,.31,.55,.78,1,.92,.57])[:,None]
    gain=np.array([.89,1,1,1,1,.98,.89,.63,.29])[:,None,None]
    at=own[LIP]
    span=u[LIP]
    pull=span**1.84
    # Levator labii lifts the inner lining as well as the red border.
    # A raised lateral peak leaves the middle of the Cupid's bow intact.
    lift=(4.9 if leo else 4.45)+1.23*bell(a-10,6.8)
    show=lift[LIP]*upper*fade(span,1.,.55)
    raised=shapes['mouthUpperUp'+side]
    raised[LIP,1]+=(at*show*(1-.27*roll)*.001-raised[LIP,1])*gain[...,0]
    raised[LIP,2]-=.00068*at*show*.18*roll
    ala=own*bell(a-14,8)*bell(y+43,10)*fade(z,121,141)
    raised[:,1]+=ala*.00113
    raised[:,0]+=sign*ala*.00042
    # The first internal row is duplicated along UV seams. Move both
    # copies using jaw participation to distinguish upper and lower lining.
    inner=own*(lining>.99)*bell(y-wet,8)*fade(a,23,13)*fade(z,109,129)
    maxilla=fade(shapes['jawOpen'][:,1],-.016,-.004)
    raised[:,1]+=.00083*inner*maxilla*lift
    shapes['mouthSmile'+side][:,1]+=.00202*inner

    for name,laugh in [('mouthSmile',False),('mouthLaugh',True)]:
        d=shapes[name+side]
        # Carry the dimple back into the cheek. The adjacent ridge is on
        # the lateral side of the curved nasolabial furrow, toward the ear.
        dist=a-(16+14*fade(-y,31,66))
        fold=own*bell(y+50,15)*fade(z,107,130)
        ridge=bell(dist-5.8,5.6)
        crease=bell(dist,2.8)
        strength=1.16 if laugh else 1.
        d[:,0]+=sign*own*corner*.00083
        d[:,1]+=own*corner*.00081+fold*ridge*.00116
        d[:,2]+=.001*strength*fold*(.94*ridge-1.14*crease)-.00065*own*corner
        # A smile is closed. Laugh exposes the incisors independently
        # of jaw rotation. Both spread the red border over the dental arch.
        widen=(8.35 if laugh else 5.42)+(.51 if leo else 0.)
        rise=(9.1 if laugh else 7.53)+(.23 if leo else 0.)
        middle=upper*6.28-(1-upper)*1.32 if laugh else 2.57
        thin=(1.36 if leo else 1.74)+.49*bell(a[LIP]-7,5)
        dy=middle*(1-pull)+rise*pull
        dy-=roll*(1-pull)*(upper*thin-(1-upper)*.66)
        dz=-(.48+pull*(3.67 if laugh else 2.35))
        dz-=roll*(1-pull)*upper*(1.73 if laugh else 1.36)
        dx=sign*widen*(.22*span+.78*fade(span,.02,1))
        target=np.stack((dx,dy,dz),axis=2)*at[...,None]*.001
        d[LIP]+=(target-d[LIP])*gain


def _orbit(shapes,loop,side,sign,x,y,z):
    # The orbicularis compresses the lower lid more at the outer edge.
    # Transfer a weaker pull to the upper lid and let the cheek travel up
    # behind the fold. Keep the brow, squint and cheek controls independent.
    a=sign*x
    front=fade(z,87,122)
    pad=bell(a-39,19)*bell(y+27,17)*front*fade(y,-5,-17)
    bag=bell(a-34,16)*bell(y+11,6)*front
    temple=bell(a-48,9)*bell(y+5,8)*front
    brow=bell(a-14,14)*bell(y-15,12)*front*fade(a,-4,8)*fade(y,3,12)
    inner=shapes['browInnerUp'+side]
    inner[:,0]-=.00114*sign*brow
    inner[:,1]+=.00126*brow
    inner[:,2]+=.00045*brow
    shapes['browInnerUp']+=.47*inner

    blink=shapes['eyeBlink'+side]
    col=np.arange(28)
    upper=((col<=7)|(col>=22))[None,:]
    u=np.clip((a[loop[0]]-a[loop[0,22]])/(a[loop[0,7]]-a[loop[0,22]]),0,1)
    arc=np.sin(np.pi*u)**.78
    arc[[7,22]]=0
    edge=arc*np.array([1,1,.86,.94,.78,.55,.35,.17,.05])[:,None]
    # Move the tarsal plate out over the corneal cap. In projection the
    # upper wet rim overlaps the lower by a fraction of a millimetre.
    blink[loop,1]+=.001*edge*np.where(upper,-.15,.07)
    plate=np.array([.74,.55,.36,.82,.75,.57,.32,.09,0])[:,None]
    blink[loop,2]+=.001*arc*np.where(upper,plate,.09*edge)
    for name,sy,sz,under,rim in [
        ('mouthSmile',2.68,1.62,1.23,.52),('mouthLaugh',3.07,1.75,1.47,.76),
        ('cheekSquint',.58,.35,1.62,.72),('eyeSquint',.27,.18,.75,.24)]:
        d=shapes[name+side]
        d[:,0]-=.001*sign*(.58*pad+.38*temple)
        d[:,1]+=.001*(sy*pad+under*(bag+.56*temple))
        d[:,2]+=.001*(sz*pad+under*(.48*bag+.32*temple))
        squeeze=edge*(.64+.73*u)
        d[loop,1]+=.001*squeeze*np.where(upper,.05,rim)
        d[loop,2]+=.001*squeeze*np.where(upper,.12,.31*rim)


def expression(who,head):
    leo=who=='leo'
    x,y,z=(head['p']*1000-[0,1600,0]).T
    a=np.abs(x)
    front=fade(z,80,122)
    shapes=head['d']
    lining=(head.get('masks') or masks(head))['cavity']
    for loop,side,sign in [(LID_L,'Left',1),(LID_R,'Right',-1)]:
        _mouth(shapes,side,sign,x,y,z,leo,lining)
        _orbit(shapes,loop,side,sign,x,y,z)
        if not leo:
            # In the turn, the outer corner can graze the rotating globe.
            # Bring the two margins together over its full curved surface.
            blink=shapes['eyeBlink'+side]
            column=np.arange(28)
            arc=bell(column-6,2.9)
            gain=np.array([1,1,1,.81,.58,.31,.14,.04,0])[:,None]*arc
            blink[loop,1]+=np.where(column<7,-.00012,.000045)*gain
            blink[loop,2]+=.00022*gain
    for key in ['mouthPucker','mouthFunnel','viseme_ou','viseme_oh']:
        d=shapes[key]
        d[:,2]+=.00126*bell(a,24)*bell(y+64,13)*front
        d[:,0]-=.00071*np.tanh(x/8)*bell(a-21,12)*bell(y+64,12)*front
        # Compression can reverse the order of the outer vermilion points.
        # Carry both sides of the lower lip around a continuous elliptical arc.
        # Keep the depth, corners and centre of the wet seam authored above.
        for s in (-1,1):
            ids=LIP[:,19+s*np.arange(6)]
            p=head['p'][ids]+d[ids]
            u=np.arange(6)/5
            arc=np.sin(1.27*u)/np.sin(1.27)
            fall=(1-np.cos(1.27*u))/(1-np.cos(1.27))
            weight=np.array([.35,.48,.62,.83,.94,.98,.97,.87,.52])[:,None]
            for axis,t in enumerate([arc,fall]):
                line=p[:,0:1,axis]+(p[:,-1:,axis]-p[:,0:1,axis])*t
                d[ids,axis]+=(line-p[:,:,axis])*weight
    # Preserve the fitted rest aperture and contact at the wet lip seam.
    for loop,side in [(LID_L,'Left'),(LID_R,'Right')]:
        cols=np.r_[22:28,0:8]
        ids=loop[:,cols]
        arc=np.sin(np.linspace(0,np.pi,len(cols)))**.75
        delta=np.array([1,1,1,.95,.86,.64,.43,.25,.12])[:,None]*arc*(.00085 if leo else .00062)
        head['p'][ids,1]-=delta
        shapes['eyeBlink'+side][ids,1]+=delta
    for j,w in enumerate([.27,.25,.17,.06]):
        ids=LIP[j,13:26]
        head['p'][ids,1]+=w*.001*bell(x[ids],18)


def gingiva(o):
    # Each tooth has four cross sections, from the gum to the biting edge.
    # Keep the existing jaw motion and the upper incisor contact on /f/.
    crowns=o['p'].reshape(2,2,6,4,8,3)
    crowns[0,...,1]-=.00115
    crowns[0,...,2]+=.00068
    uv=o['uv'].reshape(2,2,6,4,8,2)
    ivory=np.asarray(Image.open(BytesIO(enamel())).convert('RGB')).astype('f')
    # Central and lateral incisors and the warmer canine share the same
    # enamel falloff. Use separate atlas strips to vary hue independently.
    # Central crowns peak at warm ivory. Retain a soft gradient into
    # the gum instead of multiplying baked shadow by deep oral occlusion.
    ivory=.64*ivory+.36*np.array([196,190,178])
    shades=[[225/196,215/190,195/178],[1.132,1.11,1.075],[1.104,1.073,1.018]]
    gum=np.ones_like(ivory)*[162,70,73]
    gum*=np.linspace(1,.49,len(gum))[:,None,None]
    t=[];p=[];gum_uv=[];parent=[]
    tip=np.array([0,.15,.74,1])[:,None]
    for row,up in enumerate([1,-1]):
        start=len(o['p'])+len(p)
        for side,s in enumerate([-1,1]):
            # Trace the entire arch from one rear tooth to the other.
            for i in (range(5,-1,-1) if side==0 else range(6)):
                tooth=crowns[row,side,i]
                shade=[0,1,2,1,1,2][i]
                tex=uv[row,side,i]
                tex[...,0]=.25*(shade+.045+.91*tex[...,0])
                tex[...,1]=.04+(.92+.023*s*(-1)**i)*tex[...,1]
                # Enamel is worn more on one shoulder of each incisor.
                # Stagger the necks less than the tips so the arch stays put.
                wear=[.03,.64,-.18,.25,.24,.19][i]+s*[.15,-.18,.17,.08,0,0][i]
                slope=(np.arange(8)%4-1.5)*(.081 if i<2 else .042)
                tooth[...,1]+=.001*up*tip*(wear+slope)*(.7 if row else 1)
                tooth[...,0]+=.001*s*[.16,.10,.08,.05,0,0][i]
                tooth[...,2]+=.001*tip*[.05,-.18,.11,-.14,-.18,-.24][i]
                # A scalloped margin and the papilla between crowns. Offset
                # along the local arch normal, including on the rear teeth.
                normal=tooth[0,1:3].mean(0)-tooth[0,5:7].mean(0)
                normal[1]=0
                normal/=np.linalg.norm(normal)
                for k in (range(3,-1,-1) if side==0 else range(4)):
                    papilla=k in (0,3)
                    for j,(h,depth) in enumerate([(-2.54 if papilla else -1.03,-.22),(.36,.31),(4.6,-.41)]):
                        p.append(tooth[0,k]+.001*(normal*depth+[0,h*up,0]))
                        gum_uv.append([.875+.016*(k-1.5),.1+j*.37+.08*papilla])
                        parent.append(32*(12*row+6*side+i)+k)
        for k in range(47):
            for j in range(2):
                a=start+k*3+j
                t.extend([tri[::up] for tri in ((a,a+3,a+1),(a+1,a+3,a+4))])
    o['p']=np.vstack([o['p'],p])
    o['t']=np.vstack([o['t'],t])
    o['uv']=np.vstack([o['uv'],gum_uv])
    for group in ('d','w'):
        for name,data in o[group].items():o[group][name]=np.concatenate([data,data[parent]])
    return webp(np.hstack([ivory*shade for shade in shades]+[gum]),quality=95)


def oral_cavity(tongue,who):
    from rig import merge
    # Keep the tongue base attached. On alveolars curl the tip, on velars
    # raise the dorsum, and on the open vowel broaden the blade.
    leo=who=='leo'
    x,y,z=(tongue['p']*1000-[0,1600,0]).T
    front=z-z.max()
    blade=fade(front,-25,-3)*bell(x,17)
    dorsum=bell(front+23,14)*bell(x,16)
    for sound,lift,forward,back in [('DD',2.4,.7,.35),('nn',2.55,.6,.55),
            ('kk',-1.13,-.65,3.85),('RR',1.4,-1.4,1.35),('CH',1.25,1.16,.7),
            ('SS',.56,.85,.2),('aa',2.5,1.75,1.4),('E',1.55,1.48,2.3),
            ('oh',1.45,.68,1.52),('ou',-3.3,-5.1,2.61)]:
        d=tongue['d']['viseme_'+sound]
        d[:,1]+=.001*(blade*lift+dorsum*back)
        d[:,2]+=.001*blade*forward
        if sound=='aa':d[:,0]+=.00142*blade*np.tanh(x/7)
    # The leading edge passes just below the upper incisors for TH.
    d=tongue['d']['viseme_TH']
    depth=z+d[:,2]*1000
    contact=fade(depth,133 if leo else 124,144 if leo else 135)
    target=-71.35 if leo else -69.15
    d[:,1]+=.001*contact*.85*(target-y-d[:,1]*1000)
    d[:,2]+=.00153*blade

    # A continuous curved back wall blocks the sky through the open throat.
    n=28
    a=np.arange(n)*2*np.pi/n
    base=.092 if leo else .083
    p=[[0,1.529,base]]
    uv=[[.5,.013]]
    tri=[]
    for row in range(1,5):
        r=row/4
        for i in range(n):
            p.append([.043*r*np.cos(a[i]),1.529+.027*r*np.sin(a[i]),base+.015*r*r])
            uv.append([.5+.4*r*np.cos(a[i]),.013+.017*r])
            j=1+(row-1)*n+i
            k=1+(row-1)*n+(i+1)%n
            if row==1:tri.append((0,j,k))
            else:tri.extend(((j-n,j,k),(j-n,k,k-n)))
    # The throat moves with the lower arch, keeping its ceiling stationary.
    p=np.asarray(p)
    follow=.29*fade(p[:,1],1.54,1.504)[:,None]
    root=tongue['p'][:,2].argmin()
    wall=dict(p=p,t=np.asarray(tri),w={'head':np.ones(len(p))},uv=np.asarray(uv),
              d={key:follow*delta[root] for key,delta in tongue['d'].items()})
    tongue['uv'][:,1]=.095+.915*tongue['uv'][:,1]
    return merge([tongue,wall])
