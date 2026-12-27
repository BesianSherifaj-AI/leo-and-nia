"""Measured court shoes and finished ankle boots on the joined bodies.

Coordinates below use millimetres, +X towards the outside of either foot,
+Z towards the toes. Palette 6 rubber, 7 welt, 8 lace, 9 liner, 10 quarter,
11 oxblood foxing stripe.
"""
import numpy as np
from scipy.interpolate import CubicSpline
from draft import CACHE, combine
from fit import unit, normal
from sew import grid

def ramp(x,a,b):
    s=np.clip((x-a)/(b-a),0,1)
    return s*s*(3-2*s)

def compact(p,t):
    i,k=np.unique(t,return_inverse=True)
    return p[i],k.reshape(-1,3)

def cluster(p,t,cell):
    _,k=np.unique(np.rint(p/cell),axis=0,return_inverse=True)
    k=k.ravel()
    q=combine(p,k)
    j=k[t]
    j=j[np.all(np.diff(np.sort(j,axis=1),axis=1)>0,axis=1)]
    _,i=np.unique(np.sort(j,axis=1),axis=0,return_index=True)
    return compact(q,j[i])

def tailor(mesh,values):
    """Cut triangles on a shared sewing line. Keep exact weights at the cut."""
    p,t,w=mesh
    values=values.copy()
    values[np.abs(values)<.26]=0
    take=values[t]
    inside=(take>=0).all(1)
    outside=(take<=0).all(1)&~inside
    pieces=[t[outside],t[inside]]
    extra=[];points={};seams=[]
    faces=[[],[]]
    for tri in t[~(inside|outside)]:
        rows=[[],[]]
        for i,j in zip(tri,tri[[1,2,0]]):
            a,b=values[i],values[j]
            if a<=0:rows[0].append(i)
            if a>=0:rows[1].append(i)
            if a*b>=0:continue
            key=(min(i,j),max(i,j))
            if key not in points:
                points[key]=len(p)+len(extra)
                extra.append((i,j,a/(a-b)))
            for row in rows:row.append(points[key])
        seams.append(list(set(rows[0])&set(rows[1])))
        for row,take in zip(rows,faces):
            for j in range(2,len(row)):take.append((row[0],row[j-1],row[j]))
    if extra:
        i,j,h=np.array(extra).T
        i,j=i.astype(int),j.astype(int)
        def add(a):return np.vstack((a,a[i]+(a[j]-a[i])*h[:,None]))
        p,w=add(p),add(w)
    def mesh_for(k):
        a=np.vstack((pieces[k],np.asarray(faces[k],int).reshape(-1,3)))
        i,t=np.unique(a,return_inverse=True)
        return p[i],t.reshape(-1,3),w[i]
    return mesh_for(0),mesh_for(1),p,np.asarray(seams,int).reshape(-1,2)

def seams(p,edges):
    # Walk the cut edge, then resample it at a fixed arc-length pitch so that
    # tiny input triangles cannot kink a row of stitching.
    adj={}
    for i,j in edges:
        adj.setdefault(i,set()).add(j)
        adj.setdefault(j,set()).add(i)
    while adj:
        k=next((i for i in adj if len(adj[i])==1),next(iter(adj)))
        row=[k]
        while k in adj:
            j=min(adj[k]);adj[k].remove(j);adj[j].remove(k)
            if not adj[k]:del adj[k]
            if not adj[j]:del adj[j]
            row.append(j);k=j
        q=p[row]
        a=np.r_[0,np.cumsum(np.linalg.norm(np.diff(q,axis=0),axis=1))]
        if a[-1]<14:continue
        b=np.linspace(0,a[-1],int(a[-1]/8.4)+2)
        yield np.stack([np.interp(b,a,x) for x in q.T],1)

def project(p,t):
    """Dorsal orthographic ray hits. Use the actual triangles of this LOD."""
    q=p.copy()
    q[:,1]=p[:,1]-p[:,2]
    q[:,2]=p[:,1]+p[:,2]
    a,b,c=q[t].transpose(1,0,2)
    b=b-a;c=c-a
    n=np.cross(b,c)
    hit=(n[:,2]>1.e-5)&(q[t,1].max(1)>-145)&(q[t,1].min(1)<144)
    a,b,c,n=[x[hit] for x in (a,b,c,n)]
    def sample(x,s,lift=0):
        x,s,lift=np.broadcast_arrays(x,s,lift)
        dx=x.ravel()[:,None]-a[:,0]
        ds=s.ravel()[:,None]-a[:,1]
        i=(dx*c[:,1]-ds*c[:,0])/n[:,2]
        j=(ds*b[:,0]-dx*b[:,1])/n[:,2]
        h=np.where((i>=-1e-6)&(j>=-1e-6)&(i+j<=1.000001),a[:,2]+i*b[:,2]+j*c[:,2],-np.inf).max(1)
        h=h.reshape(x.shape)+lift*2**.5
        if not np.isfinite(h).all():
            bad=~np.isfinite(h)
            raise ValueError('Outside vamp',x[bad][:5],s[bad][:5])
        return np.stack((x,(h+s)*.5,(h-s)*.5),axis=-1)
    return sample

class Last:
    def __init__(self,o,side):
        self.o=o;self.lod=o.lod;self.boot=o.id=='boots'
        self.side=side
        self.sign=1 if side=='l' else -1
        f=o.f
        a=f.j['foot_'+side]
        self.origin=a*[1,0,1]
        v=unit((f.j['ball_'+side]-a)*[1,0,1])
        u=np.cross([0,1,0],v)*self.sign
        self.axes=np.array([u,[0,1,0],v])
        self.ankle=a[1]*1000
        self.ball=np.linalg.norm(f.j['ball_'+side]-a)*1000
        full=f.body['Near_Arms'][0]
        foot=self.local(full[(full[:,0]*self.sign>0)&(full[:,1]<.095)])
        self.lo=foot.min(0)-[5,0,5]
        self.hi=foot.max(0)+[5,0,10]
        self.size=self.hi-self.lo
        self.scale=self.size/[119.,95.,260.]
        self.scale[1]=f.s
        self.center=(self.lo[0]+self.hi[0])*.5
        self.o.weights=self.weights
        self.o.seg=[4,3,3][o.lod]
    def local(self,p):
        return (p-self.origin)@self.axes.T*1000
    def world(self,p):
        return self.origin+(p@self.axes)*.001
    def weights(self,p):
        f=self.o.f
        x,y,z=self.local(p).T
        toe=ramp(z,self.ball*.77,self.ball*1.19)
        calf=(.32 if self.boot else .14)*ramp(y,self.ankle+10,(164 if self.boot else 119)*f.s)
        w=np.zeros((len(p),len(f.names)))
        for bone,val in (('ball',toe),('calf',calf),('foot',1-toe-calf)):
            w[:,f.names.index(bone+'_'+self.side)]=val
        return w
    def put(self,p,t,dye=0,w=None,norm=None):
        q=self.world(p)
        if w is not None:
            # Intersections on slender leather panels can coincide after
            # packing. Weld those neighbours before computing their normals.
            _,ii,remap=np.unique(np.rint(q*1e4),axis=0,return_index=True,return_inverse=True)
            if len(ii)!=len(q):
                t=remap.ravel()[t]
                t=t[np.all(np.diff(np.sort(t,axis=1),axis=1)>0,axis=1)]
                used,t=np.unique(t,return_inverse=True)
                q,w=q[ii[used]],w[ii[used]];t=t.reshape(-1,3)
                if norm is not None:norm=norm[ii[used]]
        self.o.put(q,t if self.sign>0 else t[:,::-1],dye,w,
                   norm=None if norm is None else norm@self.axes)
    def line(self,p,r,dye,stitch=False):
        p=p.copy()
        p[:,[0,2]]=np.clip(p[:,[0,2]],self.lo[[0,2]]+r,self.hi[[0,2]]-r)
        flow=0
        if stitch:
            length=np.r_[0,np.cumsum(np.linalg.norm(np.diff(p,axis=0),axis=1))]
            self.o.kind=14 if length[-1]<360 else 15
            flow=np.repeat(length/(360 if self.o.kind==14 else 1250),self.o.seg)
        self.o.tube(self.world(p),r*.001,dye,flow=flow)
        self.o.kind=0
    def trim(self,mesh,values,dye,thread=None):
        keep,patch,q,e=tailor(mesh,values)
        if len(patch[1]):self.put(patch[0],patch[1],dye,patch[2])
        if self.lod==0 and thread is not None:
            for row in seams(q,e):self.line(row,.81,thread,True)
        return keep
    def flex(self,mesh):
        """Work two softened folds across the ball of the foot."""
        p,t,w=mesh
        if self.lod:
            self.put(p,t,0,w)
            return
        # Carry the smooth leather normals through the new cuts. The small
        # slivers at their ends should not determine the specular highlight.
        mesh=(p,t,np.column_stack((w,normal(p,t))))
        def crosscut(p):
            u=(p[:,0]-self.center)/self.scale[0]
            z=(p[:,2]-self.lo[2])/self.scale[2]
            # Just clear of the lace stay. Turn the fold heelward as the
            # leather wraps down the outside of the foot.
            return z-(202 if self.boot else 199)+.076*u+.0028*u*u
        pieces=[]
        for d in (-8,-5,-1,4):
            low,mesh,_,_=tailor(mesh,crosscut(mesh[0])-d)
            pieces.append(low)
        pieces.append(mesh)
        start=np.cumsum([0]+[len(a) for a,_,_ in pieces])
        q=np.vstack([a for a,_,_ in pieces])
        t=np.vstack([tri+i for (_,tri,_),i in zip(pieces,start)])
        w=np.vstack([a for _,_,a in pieces])
        _,ix,k=np.unique(q.round(5),axis=0,return_index=True,return_inverse=True)
        q=q[ix];t=k.ravel()[t];w=w[ix]
        def height(q):
            x=(q[:,0]-self.center)/self.scale[0]
            h=ramp(q[:,1]/self.scale[1],23,39)*(1-ramp(abs(x),32,52))
            depth=np.interp(crosscut(q),[-8,-5,-1,4,8],[0,.55,-1.47,.45,0])
            return h*depth*(1.36 if self.boot else .62)
        # The inverse transpose of a vertical displacement field.
        gradient=np.stack([(height(q+d)-height(q-d))/3.6 for d in np.eye(3)*1.8],1)
        n=w[:,-3:]
        n=unit(n-gradient*n[:,1:2]/(1+gradient[:,1:2]))
        q[:,1]+=height(q)
        self.put(q,t,0,w[:,:-3],n)
    def quarter(self,upper,t):
        """Sewn side facings. Walk the actual court grid down to the welt."""
        n=upper.shape[1]
        normals=normal(upper.reshape(-1,3),t).reshape(upper.shape)
        for sign in (-1,1):
            def panel(u,v,lift):
                j,r=np.broadcast_arrays(sign*u*n/44.,v)
                k=np.minimum(6,r.astype(int))
                a=np.floor(j).astype(int)
                b=(j-a)[...,None];c=(r-k)[...,None]
                def sample(p):
                    p0=p[k,a];p1=p[k,a+1];p2=p[k+1,a];p3=p[k+1,a+1]
                    return p0+b*(p1-p0)+c*(p2-p0)+np.maximum(b+c-1,0)*(p0-p1-p2+p3)
                return sample(upper)+lift*unit(sample(normals))
            # The lower corner sweeps forward, then turns in beneath the
            # eyelet stay. Taper the back into the heel counter.
            rows=np.array([[8.1,13.7,.03],[7.78,13.7,1],[7.38,13.5,2],
                [6.28,13.3,2.64],[5.74,13.,3.0],[4.58,12.5,3.63],
                [4.14,11.6,4.28],[4.18,10.4,5],[4.3,8.85,6],[4.5,7.6,6.91]])
            if self.lod:rows=rows[::2]
            a,b,v=rows.T
            m=8 if self.lod==0 else 5
            u=np.linspace(a,b,m).T
            patch=panel(u,v[:,None],1.13)
            tri=grid(len(v),m)
            self.put(patch,tri if sign==1 else tri[:,::-1],4)
            if self.lod==0:
                self.line(patch[:,0],.76,1,True)
                self.line(patch[:,-1],.63,3,True)
                self.line(panel(a+.23,v,1.48),.54,3,True)
                # Work in the tangent plane so the punched vents stay round
                # even where the canvas grid leans back toward the heel.
                i=np.arange(10)
                phase=i[:,None]*2*np.pi/len(i)
                for u0 in (9.05,10.03):
                    q=panel(u0,1.21,1.18)
                    du=unit(panel(u0+.16,1.21,1.18)-panel(u0-.16,1.21,1.18))
                    axis=sign*unit(np.cross(du,panel(u0,1.53,1.18)-panel(u0,.89,1.18)))
                    edge=du*np.cos(phase)+np.cross(axis,du)*np.sin(phase)
                    rim=np.array([q+edge*4.55-axis*1.45,q+edge*3.02+axis*.94,
                                  q+edge*2.31+axis*.14])
                    self.put(rim,grid(3,len(i),True),1)
                    self.put(np.vstack((rim[-1],q+axis*.07)),np.stack((i,(i+1)%len(i),i*0+len(i)),1),5)
    def court(self):
        # The first and last five points on each flank shape the asymmetric
        # toe box and heel. The ball is wider than the waist.
        profile=np.array([[-11,260],[12,254],[35,237],[53,205],[59,165],[54,125],
            [46,87],[42,46],[34,16],[19,3],[2,0],[-21,5],[-35,24],[-39,55],
            [-40,94],[-49,134],[-59,170],[-58,202],[-52,230],[-36,251]],float)
        n=[44,30,20][self.lod]
        angle=np.arange(n)*2*np.pi/n
        x,z=CubicSpline(np.arange(21),np.vstack((profile,profile[0])),bc_type='periodic')(angle*10/np.pi).T
        x=(x-x.min())/np.ptp(x)*119-59.5
        z=(z-z.min())/np.ptp(z)*260
        sx,sy,sz=self.scale
        def points(x,y,z):
            return np.stack(np.broadcast_arrays(x*sx+self.center,y*sy,z*sz+self.lo[2]),axis=-1)
        # The waist leaves a little more daylight under the medial arch.
        # Keep the heel and ball planted, including the widest ring.
        arch=(2.6-1.35*x/59.5)*ramp(z,47,101)*(1-ramp(z,101,156))
        rise=9*ramp(z,204,271)**2+2*ramp(35-z,0,35)
        bumper=ramp(z,196,236)
        def edge(k,h):
            y=h+rise+arch*(1-.68*ramp(h,5,22))+3.3*bumper*ramp(h,7,18)
            return points(k*x,y,130+(z-130)*k)
        def rings(rows,dye):
            p=np.array(rows)
            self.put(p,grid(len(rows),n,True),dye)
        sole=[(.91,0),(.982,1.2),(1,4),(1,7)]
        if self.lod:sole=sole[::2]+sole[-1:]
        sole=[edge(*r) for r in sole]
        rings(sole,6)
        k=np.arange(n)
        self.put(np.vstack((sole[0],sole[0].mean(0))),np.stack((k,(k-1)%n,k*0+n),1),6)
        if self.lod<2:
            # Share exact boundaries with the moulded sidewall so the thin
            # stripe stays flush, even at the toe bend.
            low,high=edge(.983,17.85),edge(.98,19.95)
            bottom,lip=edge(.986,7),edge(.94,22.6)
            rings([bottom,low] if self.lod else [bottom,edge(.988,8.5),low],7)
            rings([low,high],11)
            rings([high,lip] if self.lod else [high,edge(.975,22),lip],7)
        else:rings([edge(.986,7),edge(.982,18),edge(.94,22.6)],7)
        if self.lod==0:
            # A separate rolled bumper returns into the foxing at each end.
            j=np.arange(-7,8)
            pad=np.array([edge(.979+(k-.979)*bumper,h)[j] for k,h in
                          [(.983,7.1),(.999,8.45),(.998,15.65),(.994,16.7),(.979,17.25)]])
            self.put(pad,grid(len(pad),len(j)),3)
        # Roll the vamp back towards the instep, scoop both sides of the
        # padded topline below the malleoli and turn back into the lining.
        rows=[edge(.942,21.7)]
        collarX=44*np.sin(angle)
        collarZ=57+52*np.cos(angle)
        for width,front,back,h,roll in [(.955,252,4,35,0),(.91,240,4,46,.04),
                (.868,211,4,55,.12),(.84,179,4,64,.22),(.855,151,4,76,.44),
                (.932,129,4,91,.71),(1.,111,4,105,1)]:
            u=x*width*(1-roll)+collarX*roll
            w=back+(front-back)*z/260
            w=w*(1-roll)+collarZ*roll
            h=h+roll*(9*np.cos(angle)-19*np.sin(angle)**2)
            h=h-(3.7+2.9*(x/54)**2)*ramp(w,183,249)
            h+=3.3*bumper*(1-ramp(roll,0,.12))
            # Draw the canvas in above the feather edge and lower the crown
            # at the instep, independently of the measured rubber sole.
            u*=1-.098*ramp(w,51,134)*ramp(h,25,51)
            h-=5.6*ramp(w,56,116)*(1-ramp(w,193,243))*ramp(h,26,58)
            rows.append(points(u,h,w))
        upper=np.array(rows)
        if self.lod==2:upper=upper[[0,2,4,5,7]]
        t=grid(len(upper),n,True)
        up=upper.reshape(-1,3)
        if self.lod<2:
            # A separately cut suede mudguard wraps the toe.
            x,y,z=up.T
            cap=(z-self.lo[2])/sz-216+22*(x/(58*sx))**2+(47-y/sy)*.59
            self.flex(self.trim((up,t,self.weights(self.world(up))),cap,4,1))
        else:self.put(upper,t)
        top=rows[-1]
        inside=points(.84*collarX,102+9*np.cos(angle)-19*np.sin(angle)**2,57+.85*(collarZ-57))
        lining=inside-[0,18*sy,0]
        if self.lod==1:
            rings([top,inside],4)
            rings([inside,lining],9)
        else:rings([top,inside,lining],9)
        if self.lod<2:
            if not self.lod:self.line(np.vstack((top,top[0])),2.25,4)
            self.quarter(upper,t)
            # Curved counter panel, raised off the quarter and topstitched.
            j=np.arange(round(n*.29),round(n*.71)+1)
            sub=np.array(rows)[0:6,j].copy()
            sub[-1]+=(sub[-2]-sub[-1])*.8*np.abs(np.linspace(-1,1,len(j)))[:,None]**2
            sub+=unit(sub-[self.center,45*sy,0])*1.35
            self.put(sub,grid(len(sub),len(j)),10)
            self.line(sub[-1],.88,3,True)
            for i in (0,-1):self.line(sub[:,i],.84,3,True)
        return upper.reshape(-1,3),t
    def ankle_boot(self,d):
        # Preserve source topology and the original foot/ball/calf blend on
        # the near cut. Cluster only the two cheaper levels in local space.
        p,t,w=d
        ix=p[:,0]*self.sign>0
        i,t0=np.unique(t[ix[t[:,0]]],return_inverse=True)
        p=self.local(p[i]);t=t0.reshape(-1,3);w=w[i]
        if self.sign<0:t=t[:,::-1]
        # Set the heel straight below its counter. Round the toe by extending
        # its shoulders, keeping the same measured length and forefoot width.
        y=p[:,1]/self.scale[1]
        z=(p[:,2]-self.lo[2])/self.size[2]
        heel=(1-ramp(z,.05,.25))*np.clip(1-y/46,0,1)
        p[:,2]-=12.5*heel
        p[:,0]+=heel*.165*(p[:,0]-self.center)
        if self.o.f.female:
            block=(1-ramp(z,.27,.37))*(1-ramp(y,1,21))
            p[:,0]+=block*.19*(p[:,0]-self.center)
            p[:,2]-=block*3.3*(1-ramp(z,.07,.24))
        p[:,2]+=ramp(z,.67,.95)*.46*(self.hi[2]-p[:,2])
        p[:,0]+=ramp(z,.74,1.)*(.20*(p[:,0]-self.center)+15*self.scale[0])
        # Roll the front corners back around the big toe, keeping ample room
        # for the metatarsals and the same leading edge on the ground.
        u=(p[:,0]-self.center)/self.scale[0]
        p[:,2]-=14*((u+8)/55)**2*ramp(z,.69,.94)
        p[:,2]+=2.3*(u/46)**2*(1-ramp(z,.04,.18))
        # Add space over the toes and a heavier outsole below the ball.
        # Keep the measurement on the ground and the boot length intact.
        h=p[:,1]/self.scale[1]
        p[:,1]+=(4.0*ramp(h,0.,13.)+4.7*ramp(h,13.,39.))*ramp(z,.50,.78)*(1-ramp(h,49.,83.))*self.scale[1]
        # A slightly pitched shaft follows the calf under a trouser cuff.
        p[:,2]+=ramp(y,93,151)*(1-ramp(z,.09,.34))*(13.5 if self.o.f.female else 6.)
        p[:,2]-=ramp(z,.32,.49)*ramp(y,62,88)*(1-ramp(y,94,134))*5
        # The boot pulls in above the counter before it opens around
        # the calf. Keep the heel, ankle bones and forefoot on the last.
        bend=np.exp(-((h-88.)/24.)**2)*(1-ramp(z,.36,.53))
        p[:,0]-=(p[:,0]-self.center)*.103*bend
        p[:,2]+=bend*(4.7-9.*ramp(z,.19,.36))
        # Compression across the ankle divides the shaft and vamp.
        axis=h-88.-.13*u+.002*u*u
        crumple=(1.8*np.exp(-((axis-8)/5)**2)-1.5*np.exp(-((axis+2)/4)**2))
        p[:,0]+=crumple*np.clip(u/36,-1,1)*(1-ramp(z,.43,.54))
        p[:,2]+=crumple*ramp(z,.23,.39)*(1-ramp(z,.45,.52))
        p[:,1]+=1.6*ramp(h,17,42)*(1-ramp(h,46,69))*ramp(z,.60,.84)
        p[:,0]-=.073*(p[:,0]-self.center)*ramp(z,.75,.98)*ramp(h,13,38)
        for j in (0,2):
            p[:,j]=self.lo[j]+self.size[j]*(p[:,j]-p[:,j].min())/np.ptp(p[:,j])
        if self.lod:
            p,t=cluster(p,t,7.5 if self.lod==1 else 15.)
            p[:,[0,2]]=self.lo[[0,2]]+(p[:,[0,2]]-p[:,[0,2]].min(0))*self.size[[0,2]]/np.ptp(p[:,[0,2]],axis=0)
            p[:,1]-=p[:,1].min()
            w=self.weights(self.world(p))
        def welt(q):
            zz=(q[:,2]-self.lo[2])/self.size[2]
            return np.interp(zz,[0,.29,.41,.50,.59,.84,1],[33,33,31,25,22,21,25])-q[:,1]/self.scale[1]
        up=self.trim((p,t,w),welt(p)-5,6)
        if self.lod<2:
            up=self.trim(up,welt(up[0]),7,3)
            up=self.trim(up,up[0][:,1]/self.scale[1]-155,9,10)
            x,y,z=up[0].T
            h=y/self.scale[1]
            zz=(z-self.lo[2])/self.size[2]
            heel=np.minimum(95-h-22*ramp(zz,.10,.31),260*(.29-zz)-.61*(h-36))
            up=self.trim(up,heel,10,3)
            x,y,z=up[0].T
            cap=(z-self.lo[2])/self.scale[2]-214+6*(x/(58*self.scale[0]))**2
            up=self.trim(up,cap,4,3)
        self.flex(up)
        return p,t
    def lace(self,p,t):
        sx,sy,sz=self.scale
        hit=project(p,t)
        # On this projection the warp runs heelward and the weft runs
        # across the foot. The facing overlaps both sides of the tongue.
        start,end=(-83,103) if self.boot else (-84,52)
        def vamp(x,v,lift):
            s=(start+v*(end-start))*sy
            return hit(self.center+x*sx,s,lift)
        lv=self.lod
        r=[13,9 if self.boot else 8,6][lv]
        m=[9,6,4][lv]
        u,v=np.meshgrid(np.linspace(-1,1,m),np.linspace(0,1,r))
        padding=1.38+.55*(1-u**2)+2.15*ramp(v,.88,1)
        if not self.boot:
            # A padded crown under the knot, with the edges tucked beneath
            # the eyelet stays and a small rolled lip above the last lace.
            padding+=.88*(1-u**2)**2+2.7*ramp(v,.69,.96)
        tongue=vamp(u*(18+2*v),v+.029*u**2*(1-2*v),padding)
        self.put(tongue,grid(r,m),1 if self.boot else 10)
        if lv<2:
            self.line(tongue[-1],1.55 if self.boot else 2.1,10 if self.boot else 4)
            self.line(tongue[0],.67,3,True)
        for k in (-1,1):
            m=4 if lv<2 else 2
            u,v=np.meshgrid(np.linspace(0,1,m),np.linspace(.02,.91 if self.boot else .693,r))
            x=k*(13.7+u*(14.1+3*np.sin(np.pi*v)))
            s=v+.026*(2*u-1)**2*(1-2*v)
            band=vamp(x,s,3.1-.82*u**3+(0 if self.boot else .7*(1-u)**3))
            self.put(band,grid(r,m)[:,::k],10 if self.boot else 4)
            if lv==0:
                if self.boot:self.line(band[:,0],.62,3,True)
                else:self.line(band[:,0],.81,1)
                self.line(band[:,-1],.62,3,True)
        loc=np.linspace(.061,(81-start)/(end-start),10) if self.boot else np.linspace(.082,(-7-start)/(end-start),5)
        if lv==2:
            # Two narrow strips at each crossing keep the colour breaks
            # readable once the eyelets and tubular cords fall below a pixel.
            for a,b in zip(loc,loc[1:]):
                for k in (-1,1):
                    x,s=np.meshgrid(np.linspace(-20,20,4),[-.021,.021])
                    q=vamp(x,s+(a+b)/2+k*x*(b-a)/40,4.65+k*.9)
                    self.put(q,grid(2,4),8)
            return
        for v in loc:
            for k in (-1,1):
                x=k*20.
                q=vamp(x,v,3.5)
                du=unit(vamp(x+1,v,3.5)-vamp(x-1,v,3.5))
                n=unit(np.cross(du,vamp(x,v+.01,3.5)-q))
                dv=np.cross(n,du)
                a=np.arange(8 if lv==0 else 5)*np.pi*2/(8 if lv==0 else 5)
                edge=du*np.cos(a[:,None])+dv*np.sin(a[:,None])
                ring=np.array([q+edge*3.55,q+edge*2.25+n*.64,q+edge*1.89-n*.62])
                self.put(ring,grid(3,len(a),True),2 if self.boot else 1)
        def cord(a,b,over):
            steps=(8 if self.boot else 9) if lv==0 else (6 if self.boot else 5)
            u=.5-.5*np.cos(np.linspace(0,np.pi,steps))
            v=a+(b-a)*u
            x=u*40-20
            arch=np.sin(np.pi*u)**.5
            h=2.55+(2.95+over*(3.49 if self.boot else 2.18))*arch
            q=vamp(x,v,h)
            if self.boot or lv:
                self.line(q,1.54 if self.boot else 1.94,8)
                return
            # A cotton ribbon flattens over the tongue and gathers where
            # it disappears through each rolled metal ring.
            along=unit(np.gradient(q,axis=0))
            across=unit(np.cross([0.,1.,1.],along))
            up=np.cross(along,across)
            rad=(1.42+1.47*arch)[:,None]*across
            ribbon=np.array([q+rad,q+.91*up,q-rad,q-.91*up]).transpose(1,0,2)
            self.put(ribbon,grid(len(u),4,True),8)
        cord(loc[0],loc[0],0)
        for a,b in zip(loc,loc[1:]):
            cord(a,b,0);cord(b,a,1)
        self.knot(vamp,loc[-1],end-start)
    def knot(self,vamp,top,span):
        # Two bights, two free ends and the wrap between them. The loose
        # portions fall forward and lie across the instep, clear of the cuff.
        def path(points,steps):
            p=np.asarray(points,float)
            if self.lod:steps=steps//2+1
            a=np.r_[0,np.cumsum(np.linalg.norm(np.diff(p,axis=0),axis=1))]
            x,s,h=CubicSpline(a,p,bc_type='natural')(np.linspace(0,a[-1],steps)).T
            return vamp(x,top+s/span,h)
        radius=1.56 if self.boot else 2.05
        for k in (-1,1):
            self.line(path([[20*k,0,2.65],[15*k,2,6.],[7*k,3.,8.2],[0,0,9]],6),radius,8)
            loop=[[0,0,10],[10*k,5,11],[24*k,10+k*2,11],[32*k,6+k*3,8],
                  [34*k,-3,6],[29*k,-10,5.8],[16*k,-7,9.2],[1,0,11]]
            self.line(path(loop,17),radius,8)
            end=path([[0,0,11],[7*k,-8,12],[16*k,-20,8],[24*k,-30,6],
                      [27*k,-40+k*5,4.7],[29*k,-51+k*7,4]],12)
            self.line(end,radius,8)
            if not self.lod:self.line(end[-3:],radius+.31,7 if self.boot else 1)
        self.line(path([[-4,-3,9],[-3,-6,12],[0,-4,15],[1,2,14],[2,5,10],[2,2,7]],10),radius+.36,8)

def footwear(o):
    if o.id=='boots':
        with np.load(CACHE/'wrap'/(o.f.who+'-boots.npz'),allow_pickle=False) as d:
            data=tuple(d[k].astype(float if k!='t' else int) for k in ('p','t','w'))
    for side in ('l','r'):
        last=Last(o,side)
        p,t=last.ankle_boot(data) if last.boot else last.court()
        last.lace(p,t)
    o.weights=None
