"""Pack bind-relative pose response, shaped facings, welt shoes and seams."""
from patterns import *
from fit import subdivide
from sew import Cut,grid,frame
from math import pi
import zlib,struct

def average(t,v,n=1):
    m=smooth(t,len(v))
    for _ in range(n):v=.5*(v+m@v)
    return v

def cycles(t):
    edge=boundary(t)
    nxt=dict(edge)
    while nxt:
        loop=[]
        k=next(iter(nxt))
        while k in nxt:
            loop.append(k);k=nxt.pop(k)
        if len(loop)>6:yield np.array(loop)

def fair(v,n=3):
    for _ in range(n):v=.5*v+.25*(np.roll(v,1,axis=0)+np.roll(v,-1,axis=0))
    return v

class Finish(Cut):
    def __init__(self,form,item,lod):
        super().__init__(form,item,lod)
        self.maps=[]
        if self.slot=='full':self.seg=[4,3,3][lod]
        if self.c=='denim':self.seg=[4,4,3][lod]
    def put(self,p,t,dye=0,bone=None,flow=0,kind=None,norm=None,maps=None):
        super().put(p,t,dye,bone,flow,kind,norm)
        self.maps.append(maps if maps is not None else np.zeros((len(self.nodes[-1]),16),'u1'))
    def solved(self,role):
        path=CACHE/(self.f.who+'-'+self.id+'-'+role+'.npz')
        with np.load(path,allow_pickle=False) as d:
            p,t,w,axes,pin=[d[k] for k in ('p','t','w','axes','pin')]
        delta=np.load(path.with_suffix('.drape.npy'),allow_pickle=False)
        # Convert each simulated offset to the local bind normal. The shell
        # never inherits a translation for a second time from the rig.
        n=normal(p,t)
        scale=np.linalg.norm(delta,axis=2)
        delta*=np.minimum(1,.038/np.maximum(1.e-7,scale))[:,:,None]
        q=np.einsum('bnij,bni->bnj',axes,delta)
        normal_shift=(q*n).sum(2).T
        tangent=q[1]-normal_shift[:,1:2]*n
        bind=p.copy()
        p+=average(t,tangent,2)*.55
        d=average(t,normal_shift,1)*.64+normal_shift*.36
        d=np.clip(d,-.005 if role=='shirt' else -.006,.022)
        # Keep nonlinear folds from gravity and ease. Remove whole-panel sag.
        d+=.73*(d-average(t,d,8))
        d*=1-.72*pin[:,None]
        if self.lod==2 and role!='tail':
            a,b,c,*_=self.f.cut(self.item,role,'Far')
            ds,ix=cKDTree(bind).query(a,4)
            v=1/(.001+ds)**2
            d=np.einsum('ij,ijk->ik',v/v.sum(1,keepdims=True),d[ix])
            p,t,w=a,b,c
        if self.lod==0 and self.id in ('tee','knit-top','jeans'):
            p,t,attr=subdivide(p,t,np.column_stack((w,d)),.42)
            w,d=attr[:,:-4],attr[:,-4:]
        n=unit(average(t,normal(p,t),1))
        for loop in ([] if role=="tail" else cycles(t)):
            p[loop]=fair(p[loop],4)
            d[loop]=fair(d[loop],3)
        f=self.f
        x,y,z=p.T
        flow=np.zeros(len(p))
        if role=='pants':
            # Press the outside seam as one long line between knee and hem.
            # The calf follows the leg joint but not its anatomical profile.
            height=y/f.s
            u=clamp((f.hip-.035-y)*9)*clamp((.74-height)*6)
            if self.c not in ('kit','shorts','slim'):
                for side in ['l','r']:
                    knee,foot=f.j['calf_'+side],f.j['foot_'+side]
                    sign=1 if side=='l' else -1
                    a=clamp((y-foot[1])/(knee[1]-foot[1]))
                    cx=foot[0]*(1-a)+knee[0]*a
                    cz=foot[2]*(1-a)+knee[2]*a
                    # Build a target ellipse, retaining the solved fold field.
                    v=clamp((height-.108)/.59)
                    r=(.069 if self.c=='denim' else .073)+.010*v
                    dx=x-cx;dz=z-cz
                    dist=np.maximum(.018,np.hypot(dx,dz*.92))
                    weight=.68*u*((x+.017)*sign>0)
                    x+=weight*dx*(r/dist-1)
                    z+=weight*dz*(r/dist-1)
            # Remove the underlying sports-shorts ridge. A trouser leg
            # bridges this anatomical step instead of inheriting its cut.
            transition=clamp(1.-abs(y-(f.hip-.262*f.s))/.104)
            p+=(average(t,p,13)-p)*transition[:,None]*.84
            d+=.56*(average(t,d,5)-d)*transition[:,None]
            # Place some of the eased length above the shoe rather than
            # compressing the entire pattern into the knee hinge.
            eased=clamp(1.-abs(height-.21)/.137)
            dx=(x+.02)*np.sign(x+.02)
            bias=clamp(1.-abs(height-.474)/.136)
            d*=1.-.34*bias[:,None]
            d*=1.+.49*eased[:,None]
            # Follow the slant of the two front-to-back seams at the knee.
            y+=(z-.022)*bias*.28*np.sign(x+.017)
            y-=(z+.022)*eased*.18
            p+=(average(t,p,5)-p)*(.56*bias[:,None])
            if self.c=='denim':
                # Move the seat seam up off the low sports-short crotch.
                inner=clamp(1-abs(x+.018)/.112)*clamp((f.hip-.051-y)*7.3)*clamp((y-.50*f.s)*6)
                y+=.047*inner
                # Narrow the opening and take in the calf on the outside seam.
                leg=clamp((f.hip-.17-y)*7.5)
                x-=(x+.018)*leg*.061
                z-=(z-.02)*leg*.046
                d*=1.-.42*leg[:,None]
                hipline=clamp(1.-abs(y-f.hip+.121)/.195)
                outside=clamp((abs(x+.018)-.060)*10)
                x-=(x+.018)*hipline*outside*.096
                x-=np.sign(x+.018)*.006*clamp((f.hip-y-.21)*10.)*clamp((y-.46)*4.)
                p+=(average(t,p,6)-p)*(.42*outside*hipline)[:,None]
                # A long free-standing tube cannot follow compressed folds.
                # Encode distance to the actual outer leg on the panel itself.
                for side in (-1,1):
                    outer=(x+.018)*side>0
                    stations=np.linspace(.085,f.hip+.02,28)
                    guide=[]
                    for level in stations:
                        q=outer&(abs(y-level)<.032)
                        if q.any():
                            guide.append((level,np.median(z[q&(side*x>np.max(side*x[q])-.021)])))
                    levels,center=np.array(guide).T
                    for _ in range(4):center[1:-1]=(center[:-2]+center[1:-1]*2+center[2:])*.25
                    flow[outer]=clamp(.5+(z[outer]-np.interp(y[outer],levels,center))/.114)
            waist=clamp((y-f.hip+.083)*19)
            x-=(x+.021)*.091*waist
            z-=(z-.007)*.122*waist
        if role=='tail':
            h=clamp((y-f.hip+.172)*8)
            x+=(x+.021)*h*.101
            z+=(z-.006)*h*.113
            x-=(x+.021)*.081*clamp((f.hip-.124-y)*3.)
            if self.c=='coat':
                # Carry the front edge of the facing into the lower panels.
                edge=np.minimum(1.,np.maximum(0.,(y-f.hip+.08)/.1))
                z+=(.019*edge)*np.sign(z-.006)
                y+=edge*.006
        if role=='shirt':
            sleeve=w[:,f.arm].sum(1)>.32
            shoulder=clamp((y-f.neck[1]+.273)*5.1)*clamp((abs(x+.014)-.115)*16)
            # Ease the shoulder line toward the armhole, rather than copying
            # the raised deltoid of the permanent sports shell.
            line=clamp((abs(x+.013)-.092)/.109)*clamp((y-f.neck[1]+.216)/.16)
            y-=line*.026
            q=average(t,p,17)
            p+=(q-p)*shoulder[:,None]*.89
            lower=clamp((f.hip+.168-y)*7.5)*(~sleeve)
            p+=n*(.003*lower)[:,None]
            # Spread waist fullness up through the torso so the knit hangs
            # freely between chest and hip.
            waist=clamp(1.-abs(y-f.hip-.131)/.179)*(~sleeve)
            x+=(x+.018)*(.063 if f.female else .014)*waist
            nudge=clamp(1.-abs(y-f.hip+.019)/.095)*(~sleeve)
            x-=(x+.018)*.046*nudge
            p[:,1]+=nudge*(x+.026)*(.036 if f.female else -.022)
            # Soften just the outer shoulder corner between the two panels.
            drop=clamp((abs(x+.015)-.13)*13)*clamp((y-f.neck[1]+.218)*8)
            x-=np.sign(x+.015)*.011*drop
            if self.c in ('pocket','shortknit'):
                v=clamp((f.hip+.065-y)*8)*(~sleeve)
                z-=v*(z-.008)*.064
                # Distribute ease over the side seam instead of leaving
                # the full hip circumference bunched above the binding.
                take=clamp((f.hip+.192-y)*7)*(~sleeve)
                x-=(x+.018)*take*(.078 if self.c=='shortknit' else .018)
                z-=(z-.008)*take*.024
                d*=1.-.49*take[:,None]
                q=average(t,p,12)
                side=clamp((abs(x+.017)-.085)*15.)*take
                p+=(q-p)*side[:,None]*.66
            # A turned sleeve is continuous with the cloth. The 18 mm band
            # follows the same edge, weights and pose maps as the panel.
            for edge in cycles(t):
                center=p[edge].mean(0)
                if abs(center[0])<.105 or center[1]>f.neck[1]-.15:continue
                side=(p[:,0]+.01)*center[0]>0
                along=p[:,1]-center[1]
                v=p-center
                v[:,1]=0
                radius=np.linalg.norm(v,axis=1)
                active=(along<.105)&(along>-.034)&side&sleeve&(radius>.018)
                r=max(np.median(radius[edge])+.0045,(.068 if not f.female else .059) if self.item["style"]=="short" else .039)
                blend=clamp((.094-along)*10.)*active
                height=.027 if self.c in ('knit','shortknit','hood') else .018
                redress=(r-.004*clamp(along/.1)-radius)*blend
                p+=unit(v)*redress[:,None]
                flow[active]=clamp(1.-along[active]/(height*2))
                d[active]*=clamp(along[active]/.095)[:,None]
        n=unit(average(t,normal(p,t),2))
        # Store arms-down as the static preview, plus four normal/height maps.
        rest=d[:,1:2]
        p+=rest*n
        raw=normal(p,t)
        strength=clamp((p[:,1]-self.f.hip-.155)*5.) if role=='shirt' else np.zeros(len(p))
        smooth_n=average(t,raw,7)
        normal0=unit(average(t,raw,1)+(smooth_n-average(t,raw,1))*strength[:,None]*.88)
        maps=[]
        for offset in (d-rest).T:
            nn=unit(average(t,normal(p+n*offset[:,None],t)))
            if not np.any(offset):nn=normal0
            maps.append(np.column_stack(((nn-normal0)*140,offset*5000)))
        maps=np.rint(np.hstack(maps)).clip(-127,127).astype('i1').view('u1')
        self.source(p,w)
        self.put(p,t,0,w,flow=clamp((self.f.hip-p[:,1])*2)**2 if role=='tail' else flow,kind={'shirt':0,'pants':3,'tail':2}[role],norm=normal0,maps=maps)
        return p,t,w,normal0
    def line(self,q,r=.0008,dye=1,closed=False):
        if closed:q=np.vstack((q,q[0]))
        if dye!=3 or self.kind==7 or self.c not in ('denim','pocket','shortknit'):
            self.tube(q,r,dye)
            return
        # The spare trim coordinate tracks thread length. Each seam has
        # continuous stitch spacing around bends and through animation.
        length=np.r_[0,np.cumsum(np.linalg.norm(np.diff(q,axis=0),axis=1))]
        original=self.kind
        self.kind=14 if length[-1]<.36 else 15
        self.tube(q,r*.81,dye,flow=np.repeat(length/(.36 if self.kind==14 else 1.25),self.seg))
        self.kind=original
    def facing(self,p,t,w,n,role):
        f=self.f
        for ids in cycles(t):
            target=[65,32,20][self.lod]
            if len(ids)>target:ids=ids[np.linspace(0,len(ids),target,endpoint=False).astype(int)]
            rim=p[ids];center=rim.mean(0)
            if len(ids)<9:continue
            if role=='shirt' and abs(center[0])<.093 and center[1]<f.hip+.06 and self.c in ('coat','gown','lab','bell','rain'):continue
            if self.c=='summer' and center[1]<f.hip-.21:
                # The moving skirt and the turned hem must have the same
                # contact coefficient or they separate when seated.
                q=np.array([rim,rim+n[ids]*.0013+[0,.002,0],rim+n[ids]*.0011+[0,.014,0]])
                a=clamp((f.hip-q[:,:,1])*2.35)**2
                self.put(q,grid(3,len(ids),True),1,np.tile(w[ids],(3,1)),flow=a.ravel(),kind=2)
                continue
            to=unit(fair(np.cross(n[ids],np.roll(rim,-1,axis=0)-np.roll(rim,1,axis=0)),3))
            # The adjacent triangle lies on the left of an oriented edge.
            if role=='shirt':
                collar=center[1]>f.neck[1]-.13
                sleeve=abs(center[0])>.105 and not collar
                width=.018 if collar else .017 if sleeve else .016
                if self.c in ('knit','shortknit','hood','roll','track'):width=.018 if collar else .024
                if self.c in ('shortknit','knit') and not sleeve and not collar:width=.052
                if collar:self.neck=ids
                if sleeve:
                    axis=unit(np.stack((rim[:,0]-center[0],np.zeros(len(ids)),rim[:,2]-center[2]),1))
                    # Thickness and a closed underside, no disconnected cylinder.
                    rows=[rim+.0011*axis,rim+.0007*axis+[0,-.001,0],rim-.0024*axis+[0,-.001,0],rim-.0024*axis+[0,.004,0]]
                    self.put(rows,grid(4,len(ids),True),1,np.tile(w[ids],(4,1)),kind=13)
                    continue
            else:
                collar=False;sleeve=False
                waist=center[1]>f.hip-.1
                width=.037 if waist else .026 if self.c=='denim' else .016
            # At the waist a loose sleeve can be nearer than the torso.
            # Restrict the contact search to the sewn panel itself.
            surface=np.flatnonzero(w[:,f.arm].sum(1)<.32) if role=='shirt' else np.arange(len(p))
            tree=cKDTree(p[surface])
            if role=='shirt' and not collar:
                to[:,1]=np.maximum(.82,to[:,1])
                to=unit(to)
                if self.c=='hood':width=.039
            rows=[]
            for u,lift in [(0,-.002),(-.03,.0008),(.08,.0021),(.47,.0023),(.91,.002), (1,.0015),(1.025,-.0008)]:
                q=rim+to*(u*width)
                ds,j=tree.query(q,4)
                j=surface[j]
                wt=1/(.001+ds)**2
                h=np.einsum('ijk,ijk->ij',p[j]-q[:,None],n[j])
                h=(h*wt).sum(1)/wt.sum(1)
                rows.append(q+n[ids]*(h+lift)[:,None])
            rows=np.array(rows)
            if collar:
                # Relax the facing across the shoulder turn, where the
                # bearing of neighboring panel normals changes abruptly.
                # Keep its inner lip attached to the original neckline.
                for j in range(1,len(rows)):
                    normalised=rows[j]-rim
                    rows[j]=rim+fair(normalised,6)
                # The welt turns in one continuous arc along the rib.
                # A periodic fit preserves its width at the shoulder.
                phi=np.arctan2(rim[:,0]-f.neck[0],rim[:,2]+.012)[:,None]*np.arange(1,5)
                modes=np.column_stack((np.ones(len(rim)),np.sin(phi),np.cos(phi)))
                arc=modes@np.linalg.pinv(modes)
                for j in range(1,len(rows)):
                    rows[j]=.23*rows[j]+.77*(arc@rows[j])
                rows[1:-1,:,1]+=.0014
            k=11 if collar else 12 if role=='pants' and not waist and self.c=='denim' else 13
            sample=self.weights
            if role=='shirt':
                self.source(p[surface],w[surface])
            if k==12:
                rows[1:-1]+=.0015*n[ids]
            attach=np.tile(w[ids],(len(rows),1)) if collar else None
            self.put(rows,grid(len(rows),len(ids),True),1 if k!=12 else 4,attach,kind=k)
            if self.lod==0 and self.slot!='full':
                self.line(rows[4],.00066,3,True)
                if not collar:self.line(rows[2],.00051,3,True)
            self.weights=sample
    def bodice_surface(self):
        from scipy.interpolate import LinearNDInterpolator,NearestNDInterpolator
        p,t,w,*_=self.f.cut(dict(cut='pocket',style='short'),'shirt')
        chest=(p[:,2]>.018)&(w[:,self.f.arm].sum(1)<.42)
        self.front=LinearNDInterpolator(p[chest,:2],p[chest,2])
        self.edge=NearestNDInterpolator(p[chest,:2],p[chest,2])
        self.source(p,w)
    def chest(self,p,t,w,n):
        f=self.f;c=self.c
        self.facing(p,t,w,n,'shirt')
        arms=w[:,f.arm].sum(1)>.43
        chest=(p[:,2]>.018)&~arms
        from scipy.interpolate import LinearNDInterpolator,NearestNDInterpolator
        self.front=LinearNDInterpolator(p[chest,:2],p[chest,2])
        self.edge=NearestNDInterpolator(p[chest,:2],p[chest,2])
        cx=f.neck[0];y=f.neck[1];s=f.s;z=f.neck[2]
        # The shoulder stitch is evaluated on the moving panel in
        # garmentFabric.js. A detached thread lifts off under arm twist.
        self.source(p[~arms],w[~arms])
        if c in ('pocket','collar','work','lab','hood','coat','blazer','suit','pj','zip'):
            for side in ([1] if c in ('pocket','collar','pj') else [-1,1]):
                breast=c in ('pocket','collar','pj')
                x=cx+side*(.083 if breast else .099)*s
                py=(y-(.196 if c=='pocket' else .225)*s) if breast else f.hip+.103
                self.kind=7
                if c=='hood':
                    # Two halves of the pouch end at the bottom binding.
                    self.patch([(cx+side*.016,h,cx+side*b,h) for h,b in [
                       (f.hip+.130,.079),(f.hip+.103,.083),(f.hip+.045,.138),
                       (f.hip-.004,.14),(f.hip-.021,.133)]],0,.008)
                    self.line(self.panel([[cx+side*(.082+u*.055),f.hip+.103-.058*u] for u in np.linspace(0,1,15)],.009),.0021,1)
                    self.kind=0
                    continue
                if c=='pocket':
                    # Turn down the top of a separate patch pocket. Let
                    # its opening bow away from the jersey at the centre.
                    u=np.linspace(-1,1,[17,9,5][self.lod])
                    offsets=[0,.002,.006,.013,.016,.026,.038,.051,.065,.079,.093,.1,.108]
                    rows=[]
                    for v in offsets:
                        half=.046-.041*clamp((v-.092)/.016)
                        lip=self.panel(np.column_stack((x+s*u*half,np.full_like(u,py-s*v))),.004)
                        lip[:,2]+=(1-u*u)*(.002+.006*clamp(1-v/.023))
                        lip[:,1]-=.003*s*(1-u*u)*clamp(1-v/.035)
                        rows.append(lip)
                    rows=np.array(rows)
                    self.put(rows,grid(len(rows),len(u)),4)
                    facing=np.array([rows[0]-[0,.006,.009],rows[0]-[0,0,.0015],rows[0]+[0,.0005,.0003],rows[1]])
                    self.put(facing,grid(len(facing),len(u)),1)
                    if self.lod<2:
                        path=np.vstack((rows[:,0],rows[-1,1:],rows[-2::-1,-1]))
                        self.line(path+[0,0,.0006],.00065,3)
                        self.line(rows[3]+[0,0,.0008],.00076,3)
                        self.line(rows[4]+[0,0,.0008],.00065,3)
                    self.kind=0
                    continue
                self.patch([(x-u*s,py-v*s,x+u*s,py-v*s) for u,v in [(.046,0),(.046,.011),(.045,.038),(.045,.071),(.043,.093),(.017,.105),(.001,.109)]],0,.003)
                self.line(self.panel([[x+u*s,py-.013] for u in np.linspace(-.045,.045,14)],.0039),.00071,3)
                if breast:
                    self.patch([(x-.046*s,h,x+.046*s,h) for h in [py+.0008,py-.002,py-.014,py-.016]],1,.005,False)
                    self.line(self.panel([[x+u*s,py-.003] for u in np.linspace(-.046,.046,14)],.0065),.00083,3)
                self.kind=0
        dress=c in ('blazer','coat','lab','suit','cardigan','braid')
        if c in ('polo','collar','blouse','work','pj') or dress:
            for side in [-1,1]:
                edge=[(.061,.071,.155,.104),(.042,.118,.133,.151),(.039,.136,.088,.155),
                      (.038,.147,.149,.168),(.032,.204,.115,.237),(.027,.265,.087,.294),(.016,.337,.044,.366)] if dress else [
                    (.05,.071,.108,.107),(.023,.123,.087,.15),(.006,.144,.063,.200),(.057,.196,.061,.201)]
                self.kind=6
                self.patch([(cx+side*a*s,y-b*s,cx+side*u*s,y-v*s) for a,b,u,v in edge],1,.009 if dress else .006)
                self.kind=0
        if c in ('polo','collar','blouse','zip','hood','work','track','pj','rain') or dress:
            zipped=c in ('hood','zip','work','track','rain')
            start=y-(.344 if dress else .136)*s
            end=y-.277*s if c=='polo' else f.hip+.016
            if c=='hood':start=y-.118*s;end=f.hip+.008
            x=cx-(.064*s if dress else 0)
            if not dress:
                self.patch([(x-.011,h,x+.011,h) for h in np.linspace(start,end,24)],1,.003,False)
            if zipped:
                self.line(self.panel([[x,h] for h in np.linspace(start,end,64)],.006),.0018,3 if c=='hood' else 2)
                self.oval(self.panel([[x,start-.02]],.008)[0],[.007,.016,.004],2,steps=10)
            else:
                for h in np.arange(start-.016,end,-.107 if self.c=='coat' else -.085):
                    mid=self.panel([[x,h]],.008)[0]
                    r=.012 if dress else .007
                    self.oval(mid,[r,r,.004],5,steps=12)
                    if self.lod==0 and self.slot!='full':
                        for j in [-1,1]:self.oval(mid+[j*.002,0,.004],[.0012,.0012,.0009],3,steps=6)
        if c in ('roll','rain','zip','track') or dress:
            height=.058 if c=='roll' or dress else .029
            r=.078*s
            self.rings([(cx,y-.086*s+height*h,z,r*k,r*k) for h,k in
                        [(0,1.38),(.5,1.15),(1,1.05),(.98,.95),(.48,.94)]],1,'neck_01',kind=9 if dress else 11)
        if c=='hood':self.hood()
        if c=='rain':
            rows=[]
            u=np.linspace(-1,1,self.n)
            for l in np.linspace(0,1,self.n):
                a=1-.65*l
                rows.append(np.array([cx+.151*s*a*u,y-.085-.21*l+.074*u*u*l,
                   z-.137+.069*u*u-.05*np.sin(pi*l)+.02*l+0*u]).T)
            self.put(rows,grid(len(rows),self.n),0,'spine_03')
            self.line(rows[0],.006,1)
            for side in [-1,1]:
                self.line(self.panel([[cx+side*.064,y-.108-.16*h] for h in np.linspace(0,1,16)],.012),.0028,3)
    def hood(self):
        """Fold a lined hood around the neck, with the crown down the back."""
        from scipy.interpolate import PchipInterpolator as curve
        f=self.f
        m=[41,25,15][self.lod]
        a=np.linspace(-1,1,m)
        # Each cross-section runs from the neck seam over the rolled
        # drawcord channel to the dropped crown and its stitched return.
        sections=np.array([
          [[0,-48,-59],[0,-11,-68],[0,0,-99],[0,-3,-132],[0,-18,-153],
           [0,-54,-167],[0,-120,-183],[0,-233,-169],[0,-266,-142],[0,-254,-116]],
          [[71,-45,-53],[72,-15,-56],[84,-2,-85],[102,-10,-111],[117,-27,-124],
           [125,-49,-131],[114,-85,-155],[94,-159,-159],[71,-206,-132],[59,-190,-101]],
          [[87,-46,0],[95,-22,6],[105,-16,0],[126,-23,-5],[143,-35,-14],
           [149,-44,-28],[147,-54,-57],[135,-79,-98],[126,-109,-110],[115,-94,-81]],
          [[64,-78,51],[73,-67,68],[85,-55,78],[104,-60,75],[114,-64,66],
           [124,-72,52],[129,-84,28],[134,-91,10],[132,-86,-9],[118,-72,-14]],
          [[7,-102,83],[7,-96,101],[12,-93,112],[17,-99,115],[22,-106,112],
           [22,-109,109],[22,-113,105],[23,-119,101],[20,-126,98],[17,-130,94]]
        ],float)
        h=curve([0,.32,.59,.81,1],sections,axis=0)(np.abs(a))
        h[:,:,0]*=np.sign(a)[:,None]
        h[:,2:6,1]+=2.5*np.sin(12*a[:,None])
        h=h.transpose(1,0,2)*.001*f.s+f.neck
        self.put(h,grid(len(h),m),0,'spine_03')
        def welt(path,r,dye):
            self.tube(path,r,dye,'spine_03')
        welt(h[2],.004,1)
        if self.lod<2:
            welt(h[3],.0009,3)
            welt(h[:,m//2],.0018,1)
        for side in [-1,1]:
            cx=f.neck[0]+side*.054*f.s
            top=f.neck[1]-.101*f.s
            y=top-np.linspace(0,.172+.021*side,22)*f.s
            x=cx+side*.008*np.sin((top-y)*21+.61*side)
            path=self.panel(np.column_stack((x,y)),.012)
            path[:,2]=np.maximum.accumulate(path[:,2])+.010*np.exp(-np.arange(len(y))*.45)
            path[0,2]=max(.114*f.s,path[0,2])
            self.oval(path[0],[.006,.006,.0027],2,steps=10)
            self.line(path,.0028,3)
            self.line(path[-3:],.0036,1)


    def pants(self,p,t,w,n):
        self.kind=3
        self.facing(p,t,w,n,'pants')
        hip=self.f.hip
        if self.c in ('denim','straight','crease','suit','work','bib','braid'):
            for side in [-1,1]:
                ref=np.where((p[:,0]+.022)*side>0)[0]
                for face in [-1,1]:
                    target=ref[p[ref,2]*face>.02]
                    from scipy.interpolate import LinearNDInterpolator,NearestNDInterpolator
                    self.front=LinearNDInterpolator(p[target,:2],p[target,2]*face)
                    self.edge=NearestNDInterpolator(p[target,:2],p[target,2]*face)
                    for x in [.057,.108]:
                        points=self.panel([[-.021+side*x,y] for y in np.linspace(hip+.026,hip-.004,10)],.0015)
                        points[:,2]*=face
                        self.line(points,.0037,0)
                    if self.lod==2:continue
                    if face==1:
                        q=self.panel([[-.021+side*(.067+.092*u),hip+.009-.065*(1-(1-u)**1.58)] for u in np.linspace(0,1,22)],.0058)
                        # Fold the pocket facing back, including a recessed throat.
                        if self.c=='denim':
                            rows=np.array([q+[0,.002,-.008],q+[0,.001,-.005],
                               q+[0,-.001,.0005],q+[0,-.009,.0018],q+[0,-.013,-.004]])
                            self.put(rows,grid(len(rows),len(q)),1,kind=3)
                            self.line(q+[0,-.007,.0021],.00095,3)
                            for rivet in [q[0],q[-1]]:self.oval(rivet+[0,-.004,.002],[.004,.004,.002],2,steps=8)
                        self.line(q,.00092,1);self.line(q+[0,-.003,.0015],.00073,3)
                    else:
                        path=[(.035,-.01),(.036,-.101),(.083,-.117),(.132,-.09),(.132,-.008),(.035,-.01)]
                        q=self.panel([[-.021+side*x,hip+y] for x,y in path],.003)
                        q[:,2]*=-1;self.line(q,.0011,3)
                if self.lod<2 and self.c!='denim':
                    points=[]
                    for y in np.linspace(hip+.027,.11,62):
                        a=ref[abs(p[ref,1]-y)<.014]
                        if len(a):
                            h=p[a[np.argmax(p[a,0]*side)]].copy();h[1]=y;h[0]+=side*.0014;points.append(h)
                    if len(points)>3:
                        v=np.array(points)
                        v[1:-1]=(v[1:-1]*2+v[2:]+v[:-2])*.25
                        # Hide the piping inside the pressed seam allowance.
                        v[:,0]-=side*.003
                        self.line(v,.0011,1)
            if self.lod<2 and self.slot!='full':
                front=p[(p[:,2]>.038)&(p[:,1]>hip-.21)]
                tree=cKDTree(front[:,:2])
                def lift(x,y,z):
                    ds,ids=tree.query(np.stack((x,y),1),5)
                    wm=1/(ds+.0007)**2
                    h=(front[ids,2]*wm).sum(1)/wm.sum(1)
                    if self.c=='denim':
                        for _ in range(2):h[1:-1]=(h[:-2]+h[1:-1]*2+h[2:])*.25
                        h-=.011*clamp((y-hip+.051)*21)
                    return np.stack((x,y,h+z),1)
                sample=self.weights
                if self.c=='denim':
                    # A fly is attached to the centre front. Keep its two
                    # edges together when weight changes sides at the crotch.
                    ym=np.linspace(hip-.158,hip+.041,24)
                    chart=[]
                    for dx in (-.029,.029):
                        chart.append(sample(lift(ym*0-.022+dx,ym,.002)))
                    seam=.5*(chart[0]+chart[1])
                    for _ in range(3):seam[1:-1]=.5*seam[1:-1]+.25*(seam[2:]+seam[:-2])
                    # Avoid a joint popping in and out of the four slots
                    # midway down the placket. Keep both legs represented.
                    bind=np.zeros_like(seam)
                    bone=self.f.names.index
                    bind[:,bone('spine_01')]=seam[:,bone('spine_01')]
                    leg=clamp((hip+.028-ym)/.184)
                    for side in ('l','r'):
                        bind[:,bone('thigh_'+side)]=leg*.46
                    bind[:,bone('pelvis')]=1-bind.sum(1)
                    self.weights=lambda q:np.stack([np.interp(q[:,1],ym,k) for k in bind.T],1)
                u=np.linspace(0,1,37)
                y=hip+.026-.142*u
                x=np.full_like(u,-.022)
                edge=x+.023*np.sqrt(clamp((1-u)*3))
                self.line(lift(x,y,.006),.0014,1)
                if self.c=='denim':
                    # A doubled fly turns around the J seam.
                    rows=[lift(x+(edge-x)*u,y,z) for u,z in [(0,.007),(.15,.009),(.82,.006),(1,.001)]]
                    self.put(rows,grid(4,len(y)),0,kind=3)
                # Let the thread sit on the turned face even where the
                # adjoining thigh pulls the front panel toward the camera.
                raised=.004+.004*np.sin(np.pi*u)**2 if self.c=='denim' else .005
                self.line(lift(edge,y,raised),.00085,3)
                self.line(lift(edge-.003,y,raised+.0004),.00075,3)
                self.line(lift(x-.002,y,.005),.0009,3)
                self.weights=sample
        self.kind=0

    def shoes(self):
        f=self.f
        body,_,_,_=f.body['Near_Arms']
        for side in ['l','r']:
            b='foot_'+side
            foot=f.j[b]
            v=f.j['ball_'+side]-foot;v[1]=0;v=unit(v)
            u=np.cross([0,1,0],v)
            xy=body[(body[:,1]<.092)&((body[:,0]+.015)*np.sign(foot[0])>0)]
            cv=(xy-foot)@v;cu=(xy-foot)@u
            back=cv.min()-.012;toe=cv.max()+.013
            width=(np.ptp(cu)*.5+.004)*(.895 if self.c=="derby" else .945)
            origin=foot.copy();origin[1]=0
            sneaker=self.c=='trainer'
            def map3(x,y,z):
                x,y,z=np.broadcast_arrays(x,y,z)
                return origin+u*x[...,None]+v*(back+(toe-back)*z[...,None])+np.array([0,1,0])*y[...,None]
            def edge(theta):
                h=(np.cos(theta)+1)*.5
                widthAt=np.interp(h,[0,.1,.47,.63,.84,1],[.86,.88,.88,1.09,1.03,.91])
                x=width*np.sign(np.sin(theta))*abs(np.sin(theta))**.67*widthAt
                return x,h
            theta=np.arange(self.n*2)*pi/self.n
            wx,z=edge(theta)
            # Profiled upper and rolled welt. Toes turn up several millimetres.
            def base(k):return .009*clamp((k-.79)*5)**2
            sole=.027 if sneaker else .019
            for dye,rows in [(1,[(.01,.002),(.93,.001),(1.,.004),(1.01,.009)]),
                             (3 if sneaker else 1,[(1.01,.008),(1.017,.013),(1.,sole),(.95,sole+.002)])]:
                shell=np.array([map3(wx*fct,y+base(z),.5+(z-.5)*fct) for fct,y in rows])
                self.put(shell,grid(len(rows),len(z),True),dye,b)
            if self.c=='sandal':
                for k in [.25,.49,.72]:
                    h=np.linspace(-1,1,15)
                    arch=np.maximum(0,1.-h*h)**.52
                    self.tube(map3(h*width*.94,.03+arch*(.085-.058*k),k+.03*arch),.011,0,b)
                continue
            profile=[(.98,.5,sole),(.97,.50,sole+.009),(.945,.49,.051),(.913,.452,.066),
                     (.862,.383,.078),(.796,.313,.095),(.748,.223,.112),(.72,.196,.121),
                     (.60,.191,.119),(.54,.183,.105)]
            shell=[]
            for i,(k,cz,h) in enumerate(profile):
                z1=cz+(z-.5)*min(k,2*cz*.979)
                y=h+.004+base(z1)-.021*clamp((i-2)*.28)*clamp((z1-.57)*4)
                shell.append(map3(wx*k,y,z1))
            self.put(shell,grid(len(shell),len(z),True),0,b)
            if self.c=='boot':
                self.rings([(foot[0],h,foot[2]+.011,r,r*1.17) for h,r in
                            [(.068,.064),(.103,.06),(.154,.06),(.189,.064),(.193,.062),(.19,.049)]],0,b)
            if self.c=='loafer':
                h=np.linspace(-1,1,19)
                self.tube(map3(h*width*.87,.12-.042*h*h,.418),.009,1,b)
                continue
            if self.lod<2:
                # Last coordinates follow the actual upper. In particular a
                # narrower shoe cannot leave a thread hanging beside the sole.
                last=np.array(shell)
                def surface(angle,row,lift):
                    angle,row=np.broadcast_arrays(angle,row)
                    r=row.astype(int)
                    index=np.mod(angle/(2*pi),1)*len(z)
                    j=index.astype(int)%len(z)
                    u0=(index-np.floor(index))[...,None]
                    v0=(row-r)[...,None]
                    def ring(k):
                        return last[k,j]*(1-u0)+last[k,(j+1)%len(z)]*u0
                    q=ring(r)*(1-v0)+ring(r+1)*v0
                    outward=(q-origin)
                    outward[...,1]=.063
                    return q+lift*unit(outward)
                self.tube(np.vstack((shell[1],shell[1][0])),.00082,1,b)
                self.tube(np.vstack((shell[-3],shell[-3][0])),.0025,1,b)
                a=np.linspace(-1.31,1.31,41)
                self.tube(surface(a,3.38-1.23*abs(a)**1.65,.0008),.001,1,b)
                span=.52 if sneaker else .44
                gridA,gridR=np.meshgrid(np.linspace(-span,span,17),np.linspace(4.32,6.94,15))
                self.put(surface(gridA,gridR,.0014),grid(15,17),4,b)
                for side in (-1,1):
                    rows=np.linspace(4.32,6.94,23)
                    self.tube(surface(side*span,rows,.0023),.00165,1,b)
                    # A diagonal quarter seam returns into the welt.
                    v0=np.linspace(0,1,18)
                    self.tube(surface(side*(span+.93*v0),4.32-3.29*v0,.001),.00083,1,b)
                loc=np.linspace(4.51,6.64,5)
                for k,h in enumerate(loc):
                    for sign in [-1,1]:
                        hole=surface(.88*span*sign,h,.0038)
                        self.oval(hole,[.0037,.003,.0037],2 if not sneaker else 1,b,steps=8)
                        if k==0:continue
                        line=surface(np.linspace(-span*.88,span*.88,19),
                           np.linspace(h,loc[k-1],19) if sign==1 else np.linspace(loc[k-1],h,19),.006+.00075*sign)
                        self.tube(line,.00245 if sneaker else .00175,3 if sneaker else 1,b)
                self.tube(surface(np.linspace(-.88*span,.88*span,19),loc[0],.005),.002,3 if sneaker else 1,b)
    def pack(self):
        for role in parts(self.item):
            p,t,w,n=self.solved(role)
            if role=='shirt':self.chest(p,t,w,n)
            if role=='pants':self.pants(p,t,w,n)
        if self.slot=='shoes':self.shoes()
        if not self.nodes:
            from trim import accessory
            accessory(self)
        v=np.hstack((np.vstack(self.nodes),np.vstack(self.maps)))
        faces=np.vstack(self.faces)
        assert v.shape[1]==36 and faces.max()<min(65536,len(v))
        return struct.pack('<II',len(v),faces.size)+v.tobytes()+faces.astype('<u2').tobytes()

def pack(item,forms):
    meta={**item,'bones':forms[0].names,'stride':36,'studio':2}
    h=json.dumps(meta,separators=(',',':')).encode()
    h+=b' '*(-len(h)%4)
    data=struct.pack('<I',len(h))+h
    for f in forms:
        for lod in range(3):data+=Finish(f,item,lod).pack()
    buf=zlib.compress(data,7)
    print(item['id'],len(buf),flush=True)
    assert len(buf)<1500000,(item['id'],len(buf))
    dest=DEST/(item['id']+'.bin')
    dest.write_bytes(buf)
