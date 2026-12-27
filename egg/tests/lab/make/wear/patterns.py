"""Tailoring coordinates on the accepted Studio bind, in metres."""
from fit import (ROOT, WEB, SHARED, HERE, DEST, glb, weld, smooth, unit, normal, top,
                 np, cKDTree, json, subprocess)
from functools import lru_cache
from scipy.sparse.csgraph import connected_components
from scipy.sparse import coo_matrix

CACHE=ROOT/'work/w1'
CACHE.mkdir(exist_ok=True,parents=True)
POSES=('A','Arms down','Sitting','Walking')
clamp=lambda x:np.clip(x,0.,1.)

def catalogue():
    cmd="import {catalogue} from './egg/web/garmentList.js';console.log(JSON.stringify(catalogue))"
    return json.loads(subprocess.check_output(['node','--input-type=module','-e',cmd],cwd=ROOT))

def clipped(p,t,w,s):
    # Plane intersections share the original edge index on adjacent triangles.
    keep=s>=0
    pos=list(p);weights=list(w);faces=list(t[keep[t].all(1)]);cuts={}
    for tri in t[keep[t].any(1)&~keep[t].all(1)]:
        row=[]
        for a,b in zip(tri,np.roll(tri,-1)):
            if keep[a]:row.append(a)
            if keep[a]==keep[b]:continue
            key=(min(a,b),max(a,b))
            if key not in cuts:
                f=s[a]/(s[a]-s[b])
                if f<.035:cuts[key]=a
                elif f>.965:cuts[key]=b
                else:
                    cuts[key]=len(pos)
                    pos.append(p[a]+(p[b]-p[a])*f)
                    weights.append(w[a]+(w[b]-w[a])*f)
            row.append(cuts[key])
        for k in range(2,len(row)):
            r=[row[0],row[k-1],row[k]]
            if len(set(r))==3:faces.append(r)
    ids,i=np.unique(faces,return_inverse=True)
    p,t,w=np.array(pos)[ids],i.reshape(-1,3),np.array(weights)[ids]
    count,parts=connected_components(smooth(t,len(p)),directed=False)
    if count>1:
        t=t[np.bincount(parts)[parts[t[:,0]]]>14]
        ids,i=np.unique(t,return_inverse=True)
        p,t,w=p[ids],i.reshape(-1,3),w[ids]
    return p,t,w

def boundary(t):
    ed=t[:,[[0,1],[1,2],[2,0]]].reshape(-1,2)
    _,i,c=np.unique(np.sort(ed,axis=1),axis=0,return_index=True,return_counts=True)
    return ed[i[c==1]]

def skin(p,w,m):
    ix,weights=top(w)
    a=np.einsum('ni,nijk->njk',weights,m[ix])
    return np.einsum('nij,nj->ni',a[:,:3,:3],p)+a[:,:3,3],a[:,:3,:3]

def arm_columns(names):
    return np.array([any(s in k for s in ('arm','hand','thumb','middle_','ring_','index_','pinky','elbow','wrist','shoulder')) for k in names])

class Form:
    def __init__(self,who):
        self.who=who
        self.names,self.joints,self.body=glb(SHARED/('body2-'+who+'.glb'))
        self.j=dict(zip(self.names,self.joints))
        rig=json.loads((CACHE/(who+'-rig.json')).read_text())
        assert self.names==rig['names']
        self.poses={k:np.array(v).reshape(-1,4,4).transpose(0,2,1) for k,v in rig['samples'].items()}
        self.arm=arm_columns(self.names)
        self.hip=self.j['pelvis'][1]
        self.neck=self.j['neck_01']
        self.female=who=='nia'
        self.s=.924 if self.female else 1.
    def pin(self,name,n):
        w=np.zeros((n,len(self.names)));w[:,self.names.index(name)]=1
        return w
    @lru_cache(maxsize=3)
    def envelope(self,lod):
        a,b=[self.body[lod+'_'+k] for k in ('Arms','Shirt')]
        return weld(np.vstack((a[0],b[0])),np.vstack((a[1],b[1]+len(a[0]))),
                    np.vstack((a[2],b[2])),np.vstack((a[3],b[3])),len(self.names))
    def cut(self,item,role,lod='Mid'):
        p,t,w=self.envelope(lod)
        x,y,z=p.T
        arms=w[:,self.arm].sum(1)>.26
        c=item['cut']
        if role=='shirt':
            bulky=c in ('coat','hood','rain','blazer','zip','cardigan','lab','suit')
            sleeve=item['style']=='long'
            length={'coat':.03,'rain':.038,'lab':.042,'blouse':.046,'collar':.062,
                    'knit':.043,'hood':.069,'blazer':.074,'track':.022,'summer':.012,
                    'stripe':.024,'roll':.018,'suit':.065,'pj':.051,'work':.026}.get(c,.017 if bulky else .033)
            waist=self.hip-length
            end=np.where(x>-.018,self.j['hand_l'][1],self.j['hand_r'][1])+.007 if sleeve else self.hip+self.s*(.287 if c=='shortknit' else .252)
            s=np.where(arms,y-end,y-waist)
            neck=self.neck[1]-.051*self.s-.51*(z-self.neck[2])+.15*abs(x-self.neck[0])
            s=np.minimum(s,np.maximum(neck-y,abs(x-self.neck[0])-.098*self.s))
            ease={'coat':.021,'hood':.019,'blouse':.014,'track':.013,'roll':.006,
                  'blazer':.015,'summer':.009,'knit':.012,'pj':.0135}.get(c,.017 if bulky else .011 if c=='collar' else .0075)
        else:
            shorts=c in ('kit','shorts')
            low=self.hip-(.345 if shorts else .84)*self.s
            s=np.minimum(self.hip+.053-y,y-low)
            s[arms]=-.4
            ease={'slim':.004,'denim':.009,'crease':.011,'track':.014,'straight':.012,
                  'pj':.015,'kit':.013,'suit':.0115,'braid':.0135}.get(c,.013)
        p,t,w=clipped(p,t,w,s)
        surface=p.copy()
        x,y,z=p.T
        arms=w[:,self.arm].sum(1)>.26
        n=normal(p,t);m=smooth(t,len(p))
        rim=np.unique(boundary(t))
        fixed=np.zeros(len(p));fixed[rim]=1
        # Fair the tiny anatomical hollows while keeping the pattern edges.
        for k in range(4):
            p+=.39*(1-fixed[:,None])*(m@p-p)
            n=unit(.5*n+.5*(m@n))
        if role=='shirt':
            loose=clamp((self.hip+.35-y)*4.1)*(~arms)
            d=ease+.011*loose
            d+=np.where(arms,.0025,0)
            d*=1-.55*clamp((y-self.neck[1]+.154)*11)*(~arms)
            pin=clamp((y-self.neck[1]+.17)*11)
            pin=np.maximum(pin,clamp((waist+.043-y)*29)*(~arms)*.56)
            pin=np.maximum(pin,arms*.13)
            pin[rim]=np.maximum(pin[rim],.54)
            label=np.where(arms,2+(x>0),(z>.008).astype(int))
        else:
            cuff=clamp((.57*self.s-y)*3.6)
            d=ease+(.001 if c=='slim' else .012 if c=='denim' else .018)*cuff
            d*=1-.52*clamp((y-self.hip+.078)*10)
            pin=np.maximum(clamp((y-self.hip+.026)*19),.8*clamp((low+.045-y)*40))
            label=(x>-.02)*2+(z>.011)
        p+=n*d[:,None]
        # Hold against the body after fairing. All maps share this bind point.
        dist=((p-surface)*n).sum(1)
        p+=np.maximum(.0035-dist,0)[:,None]*n
        if c=='denim':
            # Cut a straight-grain, two-panel leg between measured cross
            # sections. The shorts seam and calf anatomy are not trouser seams.
            for side,sign in [('l',1),('r',-1)]:
                thigh,knee,foot=[self.j[name+'_'+side] for name in ('thigh','calf','foot')]
                stations=np.array([foot[1],knee[1]-.119,knee[1],knee[1]+.172,thigh[1]-.116])
                centers=np.array([foot,foot*.24+knee*.76,knee,knee*.50+thigh*.50,thigh])
                cx,cz=(np.interp(y,stations,centers[:,k]) for k in (0,2))
                dx=x-cx;dz=z-cz
                rx=np.interp(y,stations,[.074,.074,.076,.086,.094])*self.s**.47
                rz=np.interp(y,stations,[.079,.084,.082,.094,.11])*self.s**.47
                scale=1/np.maximum(.46,np.hypot(dx/rx,dz/rz))
                zone=clamp((self.hip-.132-y)*11)*((x+.018)*sign>0)
                x+=dx*(scale-1)*zone
                z+=dz*(scale-1)*zone
                # Leave extra cloth at the instep, pulled up at the back heel.
                y-=zone*clamp((.22-y)*8.)*(.013+.045*dz)
            # Taper a folded allowance under the shirt.
            zone=clamp((y-self.hip+.108)*15.)
            x-=(x+.019)*.034*zone
            z-=(z-.012)*.042*zone
        if c in ('pocket','shortknit','coat'):
            # A sleeve cap is drafted off its own shoulder-to-elbow axis.
            # Ease the junction at the armhole, without tracing the deltoid.
            for side,sign in [('l',1),('r',-1)]:
                a,b=[self.j[name+'_'+side] for name in ('upperarm','lowerarm')]
                h=clamp((a[1]-y+.02)/(a[1]-b[1]))
                center=a+(b-a)*h[:,None]
                u=x-center[:,0];v=z-center[:,2]
                rad=np.maximum(.029,np.hypot(u,v))
                width=(.066-.009*h)*self.s+(.010 if c=='coat' else .001)
                gain=clamp((a[1]+.037-y)*12)*clamp((y-b[1])/.10)*arms*((x+.01)*sign>0)
                x+=u*(width/rad-1)*gain*.74
                z+=v*(width/rad-1)*gain*.74
            # Fill the hollow above the waist, taper the hem toward the seat.
            if c=='shortknit':
                y0=self.hip
                u=clamp(1-abs(y-y0-.129)/.161)*(~arms)
                v=clamp((y0+.068-y)*11)*(~arms)
                x+=(x+.018)*(.084*u-.033*v)
                z+=(z-.015)*(.057*u-.070*v)
            # The natural back is longer. Both side seams finish at the hips.
            y-=clamp((self.hip+.087-y)*8.)*(~arms)*(.012-.10*z)
        return p,t,w,surface,pin,label

def hanging(form,item):
    # Each front has a free edge. A dress instead has a continuous hem.
    from sew import grid
    c=item['cut']
    coat=c in ('coat','lab','rain','apron')
    gap=.315 if c in ('coat','lab') else .07 if coat else 0
    width={'summer':.105,'gown':.132,'coat':.063,'rain':.037,'bell':.173}.get(c,.076)
    length={'coat':.552,'lab':.486,'rain':.289,'apron':.405,'slim':.247,
            'summer':.535,'gown':.744,'bell':.647}.get(c,.50)
    rows,cols=29,48
    theta=np.linspace(gap,2*np.pi-gap,cols,endpoint=coat)
    if c=='apron':theta=np.linspace(-1.26,1.26,cols)
    a,r=np.meshgrid(theta,np.linspace(0,1,rows))
    x0=-.021
    y=form.hip+(.013 if coat else .042)-length*r*form.s
    ease=clamp(r*6)
    pleat=(.001+r**1.5*(.017 if c=='bell' else .004))*np.cos((11 if c=='bell' else 8)*a)
    rx=.166+.029*ease+width*r+pleat
    rz=.129+.024*ease+.44*width*r+pleat
    p=np.stack((x0+rx*np.sin(a),y,.006+rz*np.cos(a)),2).reshape(-1,3)
    t=grid(rows,cols,not coat)[:,[0,2,1]]
    w=np.zeros((len(p),len(form.names)))
    leg=clamp((form.hip-.014-p[:,1])*4.45)
    calf=clamp((form.hip-.399*form.s-p[:,1])*6)
    w[:,form.names.index('pelvis')]=1-leg
    left=clamp(.5+np.sin(a.ravel())*.93)
    for side,v in [('l',left),('r',1-left)]:
        w[:,form.names.index('thigh_'+side)]=leg*v*(1-calf)
        w[:,form.names.index('calf_'+side)]=leg*v*calf
    pin=np.maximum(.065,clamp(1.-r.ravel()*9))
    return p,t,w,p-normal(p,t)*.023,pin,(p[:,2]>.006).astype(int)

def prepare(form,item,role):
    p,t,w,body,pin,label=hanging(form,item) if role=='tail' else form.cut(item,role)
    fields={'p':p,'t':t,'w':w,'body':body,'pin':pin,'label':label}
    q=[];shell=[];axes=[]
    collision=t
    if role=='tail':
        hull=dict(item,cut='slim')
        _,collision,cw,body,_,_=form.cut(hull,'pants')
    else:cw=w
    for pose in POSES:
        m=form.poses[pose]
        moved,b=skin(p,w,m)
        q.append(moved);shell.append(skin(body,cw,m)[0]);axes.append(b)
    out=CACHE/(form.who+'-'+item['id']+'-'+role+'.npz')
    # The collision shell follows the actual joint-space surface below the cut.
    np.savez_compressed(out,**fields,pos=np.array(q,dtype='f'),form=np.array(shell,dtype='f'),hull=collision,
                       axes=np.array(axes,dtype='f'),fabric=item['fabric'])
    return out

def parts(item):
    slot=item['kinds'][0]
    draped=item['cut'] in ('summer','gown','skirt','bell')
    return [k for k,on in [('shirt',slot in ('top','full','outer')),
        ('pants',slot in ('bottom','full') and not draped),
        ('tail',draped or item['cut'] in ('coat','lab','rain','apron','slim'))] if on]
