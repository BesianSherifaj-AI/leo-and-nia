"""Pose the sewn garment once per action and recover offsets in bind space."""
from atelier import *
from blocks import tape,sleeve_fit,finish_press
from last import footwear

POSES=['Sitting','Deep squat','Overhead','Running']

def limited(a,r):
    return a*np.minimum(1,r/np.maximum(1.e-6,np.linalg.norm(a,axis=1,keepdims=True)))

def standing(f,g):
    p,t,w,offset,pin,arm=settled(f,g['id'])
    pants=g['kinds'][0]=='bottom'
    low=average(t,offset,6)
    d=limited(low,.013)*.59+limited(offset-low,.007)
    x,y,z=p.T
    if pants:
        knee=f.j['calf_l'][1]
        gather=sat(1-abs(y-knee)/.13)*sat((.052-z)*11)
        gather+=sat(1-abs(y-.156)/.11)+sat(1-abs(y-f.hip+.124)/.12)
        d*=np.minimum(1,.26+.84*gather)[:,None]
        tuck=sat((y-f.hip+.085)*14)
        x-=(x+.023)*.105*tuck
        z-=(z-.016)*(.145+.094*sat((y-f.hip+.018)*27))*tuck
    p+=d
    if pants:
        fly=sat(1-abs(y-f.hip+.132)/.111)*sat(1-abs(x+.023)/.165)
        p+=.74*fly[:,None]*(average(t,p,12)-p)
        if g['cut']=='shorts':
            # Keep both openings circular over the front of the quadriceps.
            for e in cycles(t):
                c=p[e].mean(0)
                if c[1]>f.hip-.25:continue
                side=(x+.021)*np.sign(c[0])>0
                k=sat(1-abs(y-c[1])/.127)*side
                z+=k*((z-c[2])*.19+.0035)
                x+=k*((x-c[0])*.054-.004*np.sign(c[0]))
        if g['cut']=='straight':
            # The crease line wanders with the foot, from the centre of
            # the knee to the centre of the hem.
            for s,part in ((1,'l'),(-1,'r')):
                knee=f.j['calf_'+part]
                ankle=f.j['foot_'+part]
                a=sat((y-ankle[1])/(knee[1]-ankle[1]))
                cx=(1-a)*ankle[0]+a*knee[0]
                dx=x-cx
                u=(y-knee[1])+.39*dx*s
                face=sat((z-.018)*15)*sat((y-.103)*15)*sat((f.hip-.068-y)*8)
                z+=face*(.004*np.exp(-(dx/.016)**2)-.006*np.exp(-((u+.019)/.023)**2)*np.exp(-(dx/.064)**2))
            p+=.68*sat(1-abs(y-.183)/.124)[:,None]*(average(t,p,5)-p)
            for part in ('l','r'):
                foot=f.j['foot_'+part]
                side=(x+.022)*np.sign(foot[0])>0
                hem=sat((.30-y)/.129)*side
                x-=.061*hem*(x-foot[0])
                z-=.067*hem*(z-foot[2]-.01)
        if g['cut']=='denim':
            knee=f.j['calf_l'][1]
            for s,part in ((1,'l'),(-1,'r')):
                calf=f.j['calf_'+part];foot=f.j['foot_'+part]
                u=sat((y-foot[1])/(calf[1]-foot[1]))
                centre=foot+(calf-foot)*u[:,None]
                calf_line=sat(1-abs(y-knee+.078)/.274)
                outside=((x+.023)*s>0)
                lower=outside*calf_line
                x-=(x-centre[:,0])*.075*lower
                z-=(z-centre[:,2])*.055*lower
            # Straighten the line above the turn-up, especially at the
            # outside of the ankle. Leave the break over the shoe intact.
            for s,part in ((1,'l'),(-1,'r')):
                foot=f.j['foot_'+part]
                ankle=sat((.333-y)/.15)*((x+.023)*s>0)
                x-=ankle*(x-foot[0])*(.115 if f.female else .058)
                z-=ankle*(z-foot[2]-.018)*(.069 if f.female else .032)
            ankle=sat(1-abs(y-.147)/.076)
            p+=.57*ankle[:,None]*(average(t,p,4)-p)
            # Bias of the diagonal twill. The upper pair radiate from the fly.
            # The knee gathers toward the inseam just below the patella.
            # The inseams touch just below the fork, then separate gently.
            inner=sat(1-abs(x+.023)/.068)*sat(1-abs(y-f.hip+.20)/.177)
            x-=(x+.023)*.40*inner
            face=sat((z-.018)*15)
            dx=abs(x+.023)
            v=dx-.094
            bias=np.sign(x+.023)
            def fold(a,r):
                q=a/r
                return (1-1.7*q*q)*np.exp(-q*q)
            h=(y-f.hip)/f.s
            crease=fold(h+.105-.29*dx-.008*bias,.014)*.006
            crease-=fold(h+.137-.24*dx-.01*bias,.016)*.005
            z+=face*crease*sat(dx/.055)*sat((.176-dx)/.058)
            k=(y-knee)/f.s
            crease=fold(k+.037-.44*v+.01*bias,.030)*.006
            crease-=fold(k-.007+.46*v+.006*bias,.027)*.0045
            crease+=fold(k+.082+.24*v,.027)*.005
            z+=face*crease*sat(1.45-abs(v)/.064)
            blend=sat(1-abs(k+.022)/.123)
            p+=.56*blend[:,None]*(average(t,p,6)-p)
            # Let the doubled hem roll over the vamp rather than forming
            # a rigid ring level with the ground.
            y+=sat((.164-y)*14)*(.004*bias+.006*bias*v/.065-.003*face)
            if g['id']=='slim-jeans':
                # Sit just over the boot top. The tapered foreleg flattens
                # out below the calf and the rolled hem clears the instep.
                lift=sat((.31-y)*4.65)
                y+=.043*lift
                below=sat(1-abs(y-.31)/.17)
                z-=(z-.004)*below*.091
            x+=.002*sat((.145-y)*23)*np.sin(39*z)
    hold=np.zeros(len(p))
    hold[np.unique(boundary(t))]=1
    p+=.34*(1-hold[:,None])*(average(t,p,2)-p)
    if not pants:
        # Measure with the original armhole mask. Sleeve rotation weights
        # intentionally extend farther onto the yoke in a high reach.
        tape(f,p,t,w)
        finish_press(f,g,p,t,w)
        ease=tape(f,p,t,w,True)
        sleeve_fit(f,p,t,w)
        print('EASE',f.who,g['id'],ease,flush=True)
    return p,t,w,pin

def key(f,g,i):
    return CACHE/(f.who+'-'+g['id']+'-action'+str(i)+'.npz')

def pose_files(f,g):
    p,t,w,pin=standing(f,g)
    for i in range(0,len(POSES),2):
        qs=[];bodies=[]
        for k,pose in enumerate(POSES[i:i+2]):
            mat=f.poses[pose]
            spacing=[3.5*k,0.,0.]
            qs.append(skin(p,w,mat)[0]+spacing)
            bodies.append(skin(f.p,f.w,mat)[0]+spacing)
        path=key(f,g,i)
        np.savez(path,q=np.vstack(qs),body=np.vstack(bodies),
                 t=np.vstack((t,t+len(p))),hull=np.vstack((f.t,f.t+len(f.p))),
                 pin=np.tile(np.maximum(.18,pin),2),heavy=g['fabric']=='denim')
        yield path

def posed(f,g):
    p,t,w,pin=standing(f,g)
    n=unit(average(t,normal(p,t),2))
    d=[]
    for i in range(0,len(POSES),2):
        path=key(f,g,i)
        with np.load(path,allow_pickle=False) as b:
            delta=np.load(path.with_suffix('.npy'),allow_pickle=False)-b['q']
        for pose,v in zip(POSES[i:i+2],np.split(delta,2)):
            _,mat=skin(p,w,f.poses[pose])
            norm=unit(np.einsum('nij,nj->ni',mat,n))
            depth=np.sum(limited(v,.026)*norm,axis=1)
            d.append(depth)
    maps=np.column_stack(d)
    maps+=.54*(average(t,maps)-maps)
    maps-=.38*average(t,maps,9)
    maps*=1-.91*pin[:,None]
    return p,t,w,np.clip(maps,-.006,.011)

def assemble(g,people):
    meta=dict(g,studio=2,stride=36,bones=people[0].names,poses=POSES)
    rows=[]
    for f in people:
        shoes=g['kinds'][0]=='shoes'
        if not shoes:mesh=posed(f,g)
        for lod in range(3):
            o=Ready(f,g,lod)
            if shoes:
                footwear(o)
                rows.append(o.binary())
            else:rows.append(o.pack_mesh(mesh))
    buf=encode(meta,rows)
    print('PACK',g['id'],len(buf),flush=True)
    (DEST/(g['id']+'.bin')).write_bytes(buf)
