"""Sew the reusable blocks first with fit.py, then run this file to pack all sizes."""
from fit import *
from scipy.interpolate import LinearNDInterpolator,NearestNDInterpolator
from math import pi
import zlib

def grid(rows,cols,closed=False):
    i,j=np.mgrid[:rows-1,:cols if closed else cols-1]
    a=(i*cols+j).ravel();b=(i*cols+(j+1)%cols).ravel()
    return np.vstack((np.array([a,b,a+cols]).T,np.array([a+cols,b,b+cols]).T))

def path(a,b,n):
    return np.linspace(a,b,n)

def frame(axis):
    v=unit(np.asarray(axis))
    u=unit(np.cross(v,[0,0,1] if abs(v[2])<.88 else [1,0,0]))
    return u,np.cross(v,u)

def clamp(x):
    return np.clip(x,0,1)

def hem(p,t,w,height):
    # Intersect every crossing edge once. Discarding triangles at their
    # centroids would leave a staircase around the knee on the coarse LOD.
    keep=p[t,1]>=height
    pts=list(p);weights=list(w);faces=list(t[keep.all(1)]);edges={}
    for tri in t[keep.any(1)&~keep.all(1)]:
        row=[]
        for a,b in zip(tri,np.roll(tri,-1)):
            hi=p[a,1]>=height
            if hi:row.append(a)
            if hi==(p[b,1]>=height):continue
            key=(min(a,b),max(a,b))
            if key not in edges:
                f=(height-p[a,1])/(p[b,1]-p[a,1])
                edges[key]=len(pts)
                pts.append(p[a]+(p[b]-p[a])*f)
                weights.append(w[a]+(w[b]-w[a])*f)
            row.append(edges[key])
        for k in range(2,len(row)):faces.append([row[0],row[k-1],row[k]])
    ids,idx=np.unique(faces,return_inverse=True)
    return np.array(pts)[ids],idx.reshape(-1,3),np.array(weights)[ids]

# Single interleaved stream per cut and LOD. Dye index lets hardware, lining
# and piping keep independent finishes with a single draw per piece.
class Cut:
    def __init__(self,form,item,lod,fall):
        self.f=form;self.id=item['id'];self.slot=item['kinds'][0];self.c=item['cut']
        self.item=item;self.lod=lod;self.fall=fall;self.nodes=[];self.faces=[];self.count=0
        self.n=[28,18,12][lod];self.seg=[6,5,4][lod]
        self.j=form.j;self.weights=None;self.kind=0
        self.bulky=self.c in ('coat','rain','hood','cardigan','zip','lab','blazer','suit')
        self.ease=.012 if self.bulky else .006 if self.c in ('knit','roll','work','pj') else .002
        self.front=None
    def source(self,p,w):
        tree=cKDTree(p)
        def sample(q):
            d,i=tree.query(q,k=4)
            weight=1/(.002+d)**2
            return np.einsum('ij,ijk->ik',weight/weight.sum(1,keepdims=True),w[i])
        self.weights=sample
    def put(self,p,t,dye=0,bone=None,flow=0,kind=None,norm=None):
        p=np.asarray(p).reshape(-1,3)
        t=np.asarray(t).reshape(-1,3)
        if not len(t):return
        w=self.f.pin(bone,len(p)) if isinstance(bone,str) else self.weights(p) if bone is None else bone
        j,a=top(w)
        b=np.rint(a*255).astype(int);b[:,0]+=255-b.sum(1)
        assert (b>=0).all() and np.isfinite(p).all()
        n=normal(p,t) if norm is None else norm
        raw=np.zeros((len(p),20),'u1')
        raw[:,:6]=np.rint(p*10000).astype('<i2').view('u1').reshape(-1,6)
        raw[:,6:9]=(np.clip(n,-1,1)*127).round().astype('i1').view('u1')
        raw[:,9]=dye;raw[:,10:14]=j;raw[:,14:18]=b
        raw[:,18]=np.rint(clamp(flow)*255);raw[:,19]=self.kind if kind is None else kind
        self.nodes.append(raw);self.faces.append(t+self.count);self.count+=len(p)
    def tube(self,points,r,dye=1,bone=None,flow=0):
        p=np.array(points);v=unit(np.gradient(p,axis=0))
        a,b=frame(v[0]);axes=[]
        for vec in v:
            b=unit(np.cross(vec,a));a=np.cross(b,vec);axes.append([a,b])
        h=np.arange(self.seg)*2*pi/self.seg
        n=np.einsum('ijk,jl->ilk',np.array(axes),np.array([np.cos(h),np.sin(h)]))
        self.put(p[:,None]+r*n,grid(len(p),len(h),True),dye,bone,flow,norm=n.reshape(-1,3))
    def oval(self,center,r,dye=0,bone=None,half=False,flow=0,steps=None):
        n=steps or self.n
        a=np.arange(n)*2*pi/n;b=np.linspace(.015,pi/2 if half else pi-.015,max(5,n//3))
        h,u=np.meshgrid(a,b)
        q=np.stack((np.cos(h)*np.sin(u),np.cos(u),np.sin(h)*np.sin(u)),2)
        self.put(center+q*r,grid(len(b),n,True),dye,bone,flow,norm=unit(q/r).reshape(-1,3))
    def rings(self,rows,dye=0,bone=None,flow=0,span=(0,2*pi),kind=None):
        theta=np.linspace(*span,self.n,endpoint=span!=(0,2*pi))
        q=np.array([[x+rx*np.sin(theta),np.full_like(theta,y),z+rz*np.cos(theta)] for x,y,z,rx,rz in rows])
        self.put(q.transpose(0,2,1),grid(len(rows),len(theta),span==(0,2*pi)),dye,bone,flow,kind)
    def block(self,part):
        p,t,w=self.f.blocks[part];p=p.copy()
        x,y,z=p.T
        if part!='Shoes':
            d=self.fall[part]
            settle=(d[0]*.74+d[1]*.26)
            m=smooth(t,len(p))
            settle=(settle+m@settle)*.5
            p+=settle*(.28 if self.bulky else .38)
        if part=='Shirt':
            keep=clamp((1.455-y)*15)
            p+=normal(p,t)*self.ease*keep[:,None]
            x,y,z=p.T
            side=clamp((.20-abs(x))/.045)*clamp((y-.88)*22)
            y-=clamp((1.05-y)*8)*(.036 if self.bulky else .016)
            z+=np.sign(z-.02)*side*(.004*np.sin(63*y+12*x)+.003*np.cos(87*y-17*x))*clamp((1.24-y)*5)
        if part=='Pants':
            x,y,z=p.T
            low=clamp((.73-y)*5)
            extra=.014 if self.c in ('crease','straight','suit','work','pj','braid','track') else .009
            if self.c in ('slim','skirt','summer','gown','bell'):extra=-.007
            if self.c in ('shorts','kit'):extra=.012
            x+=(x-np.sign(x)*.103)*low*extra/.052
            z+=(z-.016)*low*extra/.063
            y-=.014*clamp((.29-y)*7)
            crease=np.sin(105*y+11*x+3*np.sin(26*y+25*x))*np.exp(-((y-.5)/.082)**2)
            z+=.006*crease*np.sign(z-.015)
            x+=.003*crease*np.sign(x)
            if self.c=='denim':
                fold=np.sin(130*y+26*x+1.4*np.sin(22*y+33*x))
                gather=(np.exp(-((y-.48)/.097)**2)+.76*np.exp(-((y-.766)/.047)**2))
                z+=.007*fold*gather*np.sign(z-.01)
                x+=.004*fold*gather*np.sign(x)
                cuff=clamp((.106-y)*105)
                x+=(x-.103*np.sign(x))*.071*cuff
                z+=(z-.015)*.065*cuff
                z+=.005*np.sin(102*y+7*x)*np.exp(-((y-.164)/.052)**2)
            # The waistband sits under the shirt, including at the back.
            waist=clamp((y-.769)*11)
            x*=1-.087*waist
            z-=.12*waist*(z-.018)
            if self.c in ('crease','suit'):
                z+=np.exp(-((abs(x)-.103)/.013)**2)*np.sign(z-.01)*.009*low
        if self.lod==0:p,t,w=subdivide(p,t,w,.52 if part!='Shoes' else .19)
        if part=='Pants' and self.f.new and self.c in ('kit','shorts'):
            p,t,w=hem(p,t,w,.535)
        if part=='Pants' and self.c=='denim':
            p,t,w=hem(p,t,w,.086)
        if part=='Shirt':
            m=smooth(t,len(p))
            folded=clamp((1.23-p[:,1])*6)*clamp((.174-abs(p[:,0]))*26)
            for _ in range(2):p+=(m@p-p)*(.17+.31*folded[:,None])
            x,y,z=p.T
            x*=1+.044*clamp((.983-y)*10)
            z+=.055*(z-.017)*clamp((.983-y)*10)
            if self.f.new:
                # Keep the original pattern edge inside the turned cuff.
                for side in ['l','r']:
                    a,b=self.j['upperarm_'+side],self.j['lowerarm_'+side]
                    tarm=(p-a)@(b-a)/np.dot(b-a,b-a)
                    keep=(x*a[0]>.041)&(y>1.12)
                    p[keep]-=.9*np.maximum(0,tarm[keep,None]-.593)*(b-a)
                # Keep the cap on the same helpers as the new upper arm.
                arm,_,ind,wt=self.f.body['Near_Shoulders']
                self.source(arm,dense(ind,wt,len(self.f.names)))
                mix=clamp((abs(x)-.193)*24)[:,None]
                w+=mix*(self.weights(p)-w)
            # Gathering is anchored at the belt and dies out on the chest.
            f=np.sin(y*101+2.4*np.sin(x*14)+np.cos(8*y+17*x))
            z+=np.sign(z-.018)*(.009 if self.c in ('pocket','stripe') else .004)*folded*f
            use=(p[:,2]>.042)&(abs(p[:,0])<.181)
            self.front=LinearNDInterpolator(p[use,:2],p[use,2])
            self.edge=NearestNDInterpolator(p[use,:2],p[use,2])
        self.source(p,w)
        return p,t,w
    def panel(self,xy,lift=.004):
        xy=np.array(xy).reshape(-1,2)
        z=self.front(xy);bad=~np.isfinite(z)
        if bad.any():z[bad]=self.edge(xy[bad])
        return np.column_stack((xy,z+lift))
    def patch(self,rows,dye=1,lift=.004,stitched=True):
        # Follow the fitted front instead of floating a flat patch over it.
        u=np.linspace(0,1,[9,6,4][self.lod])
        xy=np.array([np.column_stack((a+(b-a)*u,y+u*(z-y))) for a,y,b,z in rows])
        q=self.panel(xy,lift)
        self.put(q,grid(len(rows),len(u)),dye)
        if stitched and self.lod<2:
            pts=q.reshape(len(rows),-1,3)
            edge=np.vstack((pts[:,0],pts[-1,1:],pts[-2::-1,-1]))
            self.tube(edge+[0,0,.0005],.00076,3)
    def sleeves(self):
        self.kind=1
        for s in ['l','r']:
            a,b,c=[self.j[k+'_'+s] for k in ['upperarm','lowerarm','hand']]
            width=(1 if self.f.who=='leo' else .90)
            if self.f.new:
                u,v=frame(b-a)
                h=np.arange(self.n)*2*pi/self.n
                ring=np.outer(np.cos(h),u)+np.outer(np.sin(h),v)
                along=np.array([.39,.48,.56,.59,.594,.657,.658,.642])
                radius=width*np.array([.047,.054,.055,.055,.059,.058,.052,.05])
                rows=a+(b-a)*along[:,None]
                short=rows[:,None]+radius[:,None,None]*ring
                arm,_,ind,wt=self.f.body['Near_Shoulders']
                self.source(arm,dense(ind,wt,len(self.f.names)))
                band=np.zeros((len(rows),self.n));band[-4:]=1
                self.put(short,grid(len(rows),self.n,True),band.ravel(),kind=8)
                self.kind=8
                if self.lod<2:self.tube(np.vstack((short[-4],short[-4,0])),.001,3)
                self.kind=1
            # Soft elbow through two overlapping tangent arcs.
            road=np.array([a+(b-a)*min(1,k)+(c-b)*max(0,k-1) for k in
                           np.r_[np.linspace(.38,.94,[9,6,4][self.lod]),1,np.linspace(1.06,1.91,[13,8,5][self.lod]),1.92,1.92]])
            h=np.arange(self.n)*2*pi/self.n
            v=unit(np.gradient(road,axis=0));v[-1]=v[-2]
            r=np.interp(np.arange(len(road)),[0,2,len(road)*.37,len(road)*.53,len(road)-4,len(road)-3,len(road)-2,len(road)-1],[.038,.054,.055,.056,.045,.043,.043,.035])*width+self.ease*.38
            rings=[]
            for i,(o,d) in enumerate(zip(road,v)):
                u=unit(np.cross(d,[0,0,1]));e=np.cross(d,u)
                theta=h[:,None]
                radius=r[i]+.0034*np.sin(i*2.37+np.sin(theta)*1.65)*np.sin(pi*i/len(road))
                rings.append(o+radius*(np.cos(theta)*u+np.sin(theta)*e))
            p=np.array(rings)
            p[:,:,0]-=np.sign(a[0])*.008*(1-np.linspace(0,1,len(p))[:,None])**4
            # The elbow and wrist use half-angle helpers. Inheriting only
            # the two long bones pulls the sleeve off a bent arm.
            arm,_,ind,wt=self.f.body['Near_Arms']
            self.source(arm,dense(ind,wt,len(self.f.names)))
            w=self.weights(p.reshape(-1,3)).reshape(len(p),self.n,-1)
            w=w*.5+w.mean(1,keepdims=True)*.5
            w=w.reshape(-1,len(self.f.names))
            dye=np.zeros((len(road),self.n));dye[-4:]=1
            self.put(p,grid(len(road),self.n,True),dye.ravel(),w,norm=unit(p-road[:,None]).reshape(-1,3))
            if self.lod<2:
                for i in [-4,-2]:self.tube(np.vstack((p[i],p[i,0])),.0016,1,'lowerarm_'+s)
        self.kind=0
    def skirt(self):
        c=self.c;coat=c in ('coat','lab','rain');bell=c=='bell'
        end={'gown':.15,'summer':.36,'bell':.31,'coat':.378,'lab':.50,'rain':.68,'apron':.52,'slim':.68}.get(c,.375)
        top=.983 if not coat else .908
        n=([80,48,28] if bell else [48,32,18])[self.lod];rows=[23,15,10][self.lod]
        gap=.028 if c=='rain' else .26
        h=np.linspace(gap if coat else -1.18 if c=='apron' else 0,2*pi-gap if coat else 1.18 if c=='apron' else 2*pi,n,endpoint=coat or c=='apron')
        p=[];w=[];flow=[];dye=[]
        for i,f in enumerate(np.r_[np.linspace(0,1,rows),1.,.992]):
            y=top+(end-top)*f
            a=clamp((top-y)*8)
            rx=(.173 if self.f.who=='leo' else .161)+a*.047+f*(.131 if bell else .048 if coat else .065)
            rz=.14+a*.013+f*(.10 if bell else .047)
            if coat:
                rx=.179+.035*a+.046*f
                rz=.139+.033*a+.039*f
                if c=='rain':rx-=.028*f;rz-=.026*f
            folds=(.002+f*(.022 if bell else .004 if coat else .011))*np.sin(h*(9 if bell else 8 if coat else 12)+f*.8)
            if bell:folds+=.001*np.sin(f*88)
            if i>=rows:folds-=.005
            for theta,r in zip(h,folds):
                p.append([(rx+r)*np.sin(theta),y+(.010 if bell else .001 if coat else .005)*np.cos(6*theta)*f*f,.014+(rz+r)*np.cos(theta)])
                side=clamp(.5+np.sin(theta)*(.48 if bell else 1.18))
                leg=clamp((.931-y)*4.7)
                shin=clamp((.56-y)*6)*(.52 if bell else 1)
                m=np.zeros(len(self.f.names));m[self.f.names.index('pelvis')]=1-leg
                for k,l in [('l',side),('r',1-side)]:
                    m[self.f.names.index('thigh_'+k)]=leg*l*(1-shin)
                    m[self.f.names.index('calf_'+k)]=leg*l*shin
                w.append(m);flow.append(f*f);dye.append(1 if i>=rows-2 else 0)
        if coat:
            # Match the upper edge and its weights to the sewn waist.
            q=np.asarray(p).reshape(-1,n,3)
            weights=np.asarray(w).reshape(len(q),n,-1)
            edge=self.waist
            theta=np.arctan2(edge[:,0],edge[:,2]-.014)
            dist=np.hypot(edge[:,0],edge[:,2]-.014)
            radius=np.interp(h,theta,dist,period=2*pi)+.004
            rim=np.stack((np.sin(h)*radius,np.full_like(h,top),.014+np.cos(h)*radius),1)
            delta=rim-q[0]
            for index,row in enumerate(q):
                u=clamp(1-(top-row[0,1])/.112)
                if not u:break
                row+=u*delta
                weights[index]+=u*(self.weights(row)-weights[index])
            p=q.reshape(-1,3);w=weights.reshape(len(p),-1)
        self.put(p,grid(rows+2,n,not coat and c!='apron'),dye,np.array(w),flow,2)
    def bodice(self):
        p,t,w=self.block('Shirt');c=self.c
        if c in ('coat','lab','rain'):
            self.waist=p[abs(p[:,1]-.908)<.018]
        neck=(p[:,1]>1.395)&(abs(p[:,0])<.096)
        dye=np.where(neck&((p[:,1]+p[:,2]*.32)>1.46),1,0)
        self.put(p,t,dye,w)
        if self.lod<2:
            # The open edge in the archived pattern is the inside of the
            # turned neckband. Trace the actual edge, including the V dip.
            edges,count=np.unique(np.sort(t[:,[[0,1],[1,2],[2,0]]].reshape(-1,2),axis=1),axis=0,return_counts=True)
            rim=np.unique(edges[count==1])
            rim=rim[(p[rim,1]>1.38)&(abs(p[rim,0])<.105)]
            if len(rim)>10:
                rim=rim[np.argsort(np.arctan2(p[rim,0],p[rim,2]-.022))]
                line=p[np.r_[rim,rim[0]]]+[0,.001,0]
                line[:-1]=(np.roll(line[:-1],1,0)+2*line[:-1]+np.roll(line[:-1],-1,0))*.25
                line[-1]=line[0]
                self.tube(line,.0058,1)
        self.sleeves()
        self.source(p,w)
        if c in ('roll','knit','track','zip','rain','hood','pj','work'):
            r=.09 if c=='roll' else .103
            height=.104 if c=='roll' else .064
            self.rings([(0,1.415+h*height,.025,r*scale,r*scale*.95) for h,scale in [(0,1.21),(.25,1),(.67,1.035),(.96,.96),(1,.91),(.92,.85)]],1,'spine_03')
        if c=='braid':
            self.kind=5
            for side in [-1,1]:
                for offset in [.005,.012]:
                    edge=[[side*(.026+.32*max(y-1.15,0)+offset),y] for y in np.linspace(.995,1.405,28)]
                    self.tube(self.panel(edge,.014),.0024,2)
                for y in [1.07,1.13,1.19,1.25]:
                    a=np.linspace(0,2*pi,19)
                    u=.044+.32*max(y-1.15,0)
                    self.tube(self.panel(np.stack((side*(u+.022*(1-np.cos(a))),y+.008*np.sin(a)),1),.014),.0019,2)
            self.kind=0
        if c in ('hood','rain'):
            # A folded hood is hollow. Its paired facings drape in a U
            # below the back neck, with a turned rim along the opening.
            u=np.linspace(-1,1,self.n+1)
            hood=[]
            for t in np.linspace(0,1,[15,10,7][self.lod]):
                drop=(1-u*u)*(.046+.167*t)
                x=u*(.131-.046*t)
                y=1.435-.089*t-drop
                z=-.081-.085*(1-u*u)-.031*np.sin(t*pi)-.017*np.sin(u*8+t*5)*np.sin(t*pi)
                hood.append(np.stack((x,y,z),1))
            self.put(hood,grid(len(hood),len(u)),0,'spine_03')
            lining=np.asarray(hood)*[.93,1,1]+[0,.017,.022]
            self.put(lining,grid(len(hood),len(u)),1,'spine_03')
            for i in [0,-1]:
                self.put([hood[i],lining[i]],grid(2,len(u)),1,'spine_03')
            self.tube(hood[0],.009,1,'spine_03')
            self.tube(hood[-1],.005,1,'spine_03')
            for d in [-1,1]:
                self.tube(self.panel([[d*.068,1.418],[d*.065,1.36],[d*.052,1.31],[d*.059,1.26]],.011),.0038,3)
        if c in ('coat','lab','rain','apron','summer','gown','bell'):self.skirt()
        if c in ('coat','lab','cardigan','blazer','zip','rain'):
            self.rings([(0,h,.025,r,r*.94) for h,r in [(1.39,.089),(1.45,.081),(1.48,.079),
                        (1.499,.081),(1.5,.074),(1.49,.071)]],0,'spine_03',kind=9)
        if c in ('collar','polo','blouse','blazer','coat','lab','cardigan','suit','work','pj','zip','braid'):
            big=c in ('blazer','coat','lab','cardigan','suit','zip','braid')
            for s in [-1,1]:
                rows=[(.075,1.436,.115,1.405),(.054,1.39,.129,1.362),(.045,1.36,.091,1.351),(.04,1.342,.132,1.337),(.027,1.28,.103,1.283),(.018,1.20,.069,1.216),(.01,1.1,.012,1.095)] if big else [(.059,1.443,.101,1.412),(.024,1.401,.09,1.377),(.008,1.388,.066,1.333),(.054,1.328,.057,1.325)]
                self.patch([(s*a,b,s*d,e) for a,b,d,e in rows],1,.013 if big else .007)
                if big:
                    self.tube(self.panel([[s*a,b] for a,b,d,e in rows],.014),.0035,1)
        if c in ('blouse','collar','polo','lab','suit','coat','blazer','cardigan','work','pj','braid','rain','zip','track','hood'):
            end=1.26 if c=='polo' else .89
            zippy=c in ('zip','rain','track','hood','work')
            start=1.11 if c in ('blazer','coat','suit','cardigan','lab','braid') else 1.41
            shift=-.061 if c=='coat' else .063 if c in ('lab','suit','blazer','cardigan') else 0
            if not shift:self.patch([(-.011,y,.011,y) for y in np.linspace(start,end,16)],1,.005,False)
            if zippy:
                line=self.panel([[0,y] for y in np.linspace(start,end,20)],.01)
                self.tube(line,.0031,2)
                self.oval(line[2],[.006,.017,.004],2,steps=10)
            else:
                for y in np.arange(start-.026,end,-.086):
                    mid=self.panel([[shift,y]],.019 if c=='coat' else .014)[0]
                    if c=='coat':self.oval(mid,[.015,.015,.005],2,steps=14)
                    self.oval(mid+[0,0,.003],[.012,.012,.006],2 if not shift else 5,steps=12)
        if c in ('pocket','collar','lab','coat','work','hood','bib','pj','apron','zip'):
            self.kind=7
            for s in ([1] if c in ('pocket','collar','pj') else [-1,1]):
                y=1.295 if c in ('pocket','collar','pj','work') else 1.024
                x=s*.085
                self.patch([(x-u,y-v,x+u,y-v) for u,v in [(.046,0),(.046,.01),(.045,.036),(.044,.066),(.044,.09),(.032,.098),(.002,.109)]],4,.0038)
                self.tube(self.panel([[x+i,y-.012] for i in np.linspace(-.045,.045,9)],.005),.0008,3)
            self.kind=0
        if c in ('apron','bib','bell'):
            self.patch([(-u,y,u,y) for y,u in [(1.3,.092),(1.23,.099),(1.14,.104),(1.06,.131),(.98,.149),(.92,.16)]],1,.011)
            for s in [-1,1]:
                self.patch([(s*(x-.016),y,s*(x+.016),y) for x,y in [(.119,1.428),(.106,1.375),(.088,1.327),(.079,1.278)]],1,.012)
                self.oval(self.panel([[s*.08,1.285]],.018)[0],[.01,.01,.005],2,steps=10)
    def legs(self):
        c=self.c
        p,t,w=self.block('Pants')
        dye=np.zeros(len(p));x,y,z=p.T
        if c in ('shorts','kit'):dye[y<.554]=1 if self.f.new else 5
        if c in ('bell','summer','skirt','gown'):dye[:]=5
        self.put(p,t,dye,w,kind=3)
        if c=='denim':
            for sign in (-1,1):
                # Turn the hem inside out around each fitted ankle.
                ankle=p[(sign*x>0)&(y<.14)]
                lo,hi=ankle.min(0),ankle.max(0)
                a,_,b=(lo+hi)*.5
                rx,_,rz=(hi-lo)*.5
                section=[(.093,-.008),(.086,-.004),(.085,.003),(.089,.005),
                         (.122,.005),(.128,.004),(.129,0),(.126,-.006)]
                self.rings([(a,h,b,rx+r,rz+r) for h,r in section],0,kind=3)
        if c in ('slim','skirt'):self.skirt()
    def shoes(self):
        p,t,w=self.block('Shoes');c=self.c
        if c=='sandal' and self.f.new:
            legs=self.f.body['Near_Legs'][0]
            for k in ['l','r']:
                bone='foot_'+k;xx,yy,zz=self.j[bone]
                foot=legs[(legs[:,0]*xx>0)&(legs[:,1]<.135)]
                self.oval([xx,.014,zz+.063],[.064,.017,.144],1,bone)
                for h in [.055,.101,.146]:
                    strip=foot[abs(foot[:,2]-zz-h)<.012]
                    if not len(strip):continue
                    mid=(strip[:,0].max()+strip[:,0].min())*.5
                    width=max(.042,np.ptp(strip[:,0])*.5+.002)
                    a=np.linspace(-pi*.5,pi*.5,13)
                    arch=np.stack((mid+width*np.sin(a),.018+(strip[:,1].max()-.014)*np.cos(a),np.full_like(a,zz+h)),1)
                    self.tube(arch,.009,0,bone)
            return
        x,y,z=p.T
        dye=np.zeros(len(p));dye[y<.028]=1 if c!='trainer' else 3
        if c=='loafer':y*=.87
        self.put(p,t,dye,w)
        for k in ['l','r']:
            b='foot_'+k;xx,yy,zz=self.j[b]
            if c=='boot':
                self.rings([(xx,h,zz+.012,r,r*1.15) for h,r in [(.054,.057),(.092,.064),(.152,.068),(.202,.07),(.21,.068),(.21,.058)]],0,b)
            if c in ('trainer','derby','boot','sandal'):
                for i in range(3 if c=='sandal' else 5):
                    z0=zz+.043+(.045 if c=='sandal' else .014)*i
                    v=.129-(z0-zz-.04)*.49
                    self.tube([[xx+u,v-12*u*u,z0+u*(.0 if c=='sandal' else .13*(-1)**i)] for u in np.linspace(-.038,.038,7)],.012 if c=='sandal' else .0026,1 if c!='trainer' else 3,b)
    def pack(self):
        if self.slot in ('top','outer','full'):self.bodice()
        if self.slot in ('bottom','full'):self.legs()
        if self.slot=='shoes':self.shoes()
        if not self.nodes:
            from trim import accessory
            accessory(self)
        v=np.vstack(self.nodes);i=np.vstack(self.faces)
        assert i.max()<65536 and i.max()<len(v)
        return struct.pack('<II',len(v),i.size)+v.tobytes()+i.astype('<u2').tobytes()

def run():
    forms=[Form(who) for who in PEOPLE]
    assert forms[0].names==forms[1].names
    items=json.loads(subprocess.check_output(['node','--input-type=module','-e',
        "import {catalogue} from './egg/web/garmentList.js';console.log(JSON.stringify(catalogue))"],cwd=ROOT))
    falls=[dict(np.load(WORK/(who+'.fall.npz'),allow_pickle=False)) for who in PEOPLE]
    sizes={}
    for it in items:
        if sys.argv[1:] and it['id'] not in sys.argv[1:]:continue
        meta={**it,'bones':forms[0].names}
        h=json.dumps(meta,separators=(',',':')).encode()
        h+=b' '*(-len(h)%4)
        b=struct.pack('<I',len(h))+h
        for form,data in zip(forms,falls):
            for level in range(3):b+=Cut(form,it,level,data).pack()
        b=zlib.compress(b,6)
        assert len(b)<1500000,(it['id'],len(b))
        (DEST/(it['id']+'.bin')).write_bytes(b)
        sizes[it['id']]=len(b)
    print('Garments',len(sizes),'total',sum(sizes.values()),'largest',max(sizes.items(),key=lambda k:k[1]))

if __name__=='__main__':run()
