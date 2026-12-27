"""Geometry for bindings, folded patches and cut edges."""
from fit import *
from math import pi

def grid(rows,cols,closed=False):
    i,j=np.mgrid[:rows-1,:cols if closed else cols-1]
    a=(i*cols+j).ravel();b=(i*cols+(j+1)%cols).ravel()
    return np.vstack((np.array([a,b,a+cols]).T,np.array([a+cols,b,b+cols]).T))

def frame(axis):
    v=unit(np.asarray(axis))
    u=unit(np.cross(v,[0,0,1] if abs(v[2])<.88 else [1,0,0]))
    return u,np.cross(v,u)

def clamp(x):
    return np.clip(x,0,1)

# Single interleaved stream per cut and LOD. Dye index lets hardware, lining
# and piping keep independent finishes with a single draw per piece.
class Cut:
    def __init__(self,form,item,lod):
        self.f=form;self.id=item['id'];self.slot=item['kinds'][0];self.c=item['cut']
        self.item=item;self.lod=lod;self.nodes=[];self.faces=[];self.count=0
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
    def panel(self,xy,lift=.004):
        xy=np.array(xy).reshape(-1,2)
        z=self.front(xy);bad=~np.isfinite(z)
        if bad.any():z[bad]=self.edge(xy[bad])
        return np.column_stack((xy,z+lift))
    def patch(self,rows,dye=1,lift=.004,stitched=True):
        # Follow the fitted front instead of floating a flat patch over it.
        if self.c in ('coat','hood','blazer','cardigan','lab','suit'):
            r=np.array(rows)
            spans=np.linalg.norm(np.diff(r,axis=0).reshape(-1,2,2),axis=2).max(1)
            rows=np.vstack([np.linspace(a,b,max(1,int(np.ceil(h/[.014,.023,.038][self.lod]))),endpoint=False)
                            for a,b,h in zip(r,r[1:],spans)]+[r[-1]])
        u=np.linspace(0,1,[9,6,4][self.lod])
        xy=np.array([np.column_stack((a+(b-a)*u,y+u*(z-y))) for a,y,b,z in rows])
        q=self.panel(xy,lift)
        self.put(q,grid(len(rows),len(u)),dye)
        if stitched and self.lod<2:
            pts=q.reshape(len(rows),-1,3)
            edge=np.vstack((pts[:,0],pts[-1,1:],pts[-2::-1,-1]))
            self.tube(edge+[0,0,.0005],.00076,3)
