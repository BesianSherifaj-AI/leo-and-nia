"""Fit, simulate and assemble one selected style at a time on the joined rigs."""
import json,sys,subprocess,struct,zlib
from draft import *
from fit import subdivide,HERE,DEST
from finish import Finish,cycles,fair,average
from patterns import catalogue
from sew import grid
from darts import press

def read_npz(path):
    with np.load(path,allow_pickle=False) as a:return {k:a[k] for k in a.files}

def drape(f,id,method):
    if method=='wrap':
        a=read_npz(CACHE/'wrap'/('nia-red.npz' if id=='knit-top' else 'leo-jeans.npz'))
        p,t,w=a['p'].astype(float),a['t'].astype(int),a['w'].astype(float)
        return p,t,w
    p,t,w,offset,pin,arm=settled(f,id)
    # Preserve balance and the cutting lines under a restrained seam.
    # The residual of the standing solve is where the folds live.
    b=average(t,offset,7)
    diff=offset-b
    def cap(x,r):
        return x*np.minimum(1,r/np.maximum(1.e-6,np.linalg.norm(x,axis=1,keepdims=True)))
    p+=cap(b,.015)*.68+cap(diff,.008)
    p+=.33*(average(t,p,2)-p)
    return p,t,w

def lodmesh(p,t,w,d,lod,refine=True):
    if lod==0 and len(p)<4500 and refine:
        p,t,extra=subdivide(p,t,np.column_stack((w,d)),.63)
        w,d=extra[:,:-4],extra[:,-4:]
    if lod==2 or lod==1 and len(p)>3000:
        cell=.034 if lod==2 else .023
        # Keep boundary and interior clusters separate so a thin binding
        # cannot seal the neck hole on a distant character.
        rim=np.zeros(len(p));rim[np.unique(boundary(t))]=1
        _,ids=np.unique(np.column_stack((np.rint(p/cell),rim)),axis=0,return_inverse=True)
        ids=ids.ravel()
        p,w,d=[combine(a,ids) for a in [p,w,d]]
        t=ids[t]
        t=t[(np.diff(np.sort(t,axis=1),axis=1)!=0).all(1)]
        _,unique=np.unique(np.sort(t,axis=1),axis=0,return_index=True)
        t=t[unique]
    return p,t,w,d

def neck_curve(f,p,t,w):
    # Sparse updates at the clavicles can leave a tiny V after skinning.
    # Fit a periodic curve on the relaxed wearer. Propagate the correction
    # into the yoke so the binding and the underlying panel stay together.
    for loop in cycles(t):
        if p[loop,1].mean()<f.neck[1]-.13:continue
        q,basis=skin(p[loop],w[loop],f.poses['Arms down'])
        centre=.5*(q.min(0)+q.max(0))
        a=np.arctan2(q[:,0]-centre[0],q[:,2]-centre[2])
        phase=a[:,None]*[1,2,3]
        modes=np.column_stack((np.ones(len(a)),np.sin(phase),np.cos(phase)))
        fit=modes@np.linalg.lstsq(modes,q,rcond=None)[0]
        delta=fit-q
        delta[:,1]+=.003*np.maximum(0,np.cos(a))**3
        shift=np.zeros_like(p)
        shift[loop]=np.linalg.solve(basis,delta[:,:,None])[:,:,0]
        hold=np.zeros(len(p),bool);hold[loop]=True
        m=smooth(t,len(p))
        for _ in range(22):
            step=m@shift
            shift[~hold]=step[~hold]*.91
        p+=shift

class Ready(Finish):
    def panel_mesh(self,p,t,w,d):
        p,t,w,d=lodmesh(p,t,w,d,self.lod,not self.id.endswith("-sleeve"))
        p=p.copy()
        if self.slot=='top' and self.c in ('pocket','shortknit'):
            neck_curve(self.f,p,t,w)
        n=unit(average(t,normal(p,t),1))
        n=press(self,p,t,w,n)
        # Wrinkles catch only the incident light. The dye stays unchanged.
        maps=[]
        base=unit(average(t,normal(p,t),1))
        for height in d.T:
            nn=unit(average(t,normal(p+n*height[:,None],t),1))
            maps.append(np.column_stack(((nn-base)*140,height*5000)))
        # Normal quantization remains below one degree on the closest mesh.
        quant=([4,6,10] if self.slot=='bottom' else [2,4,8])[self.lod]
        maps=(np.rint(np.hstack(maps)/quant)*quant).clip(-127,127).astype('i1').view('u1')
        self.source(p,w)
        pants=self.slot=='bottom'
        x,y,z=p.T
        flow=np.zeros(len(p))
        if pants:
            for side in (-1,1):
                outer=(x+.018)*side>0
                profile=[]
                for level in np.linspace(.08,self.f.hip+.02,30):
                    q=outer&(abs(y-level)<.032)
                    if q.any():
                        edge=q&(side*x>np.max(side*x[q])-.02)
                        profile.append((level,np.median(z[edge])))
                levels,center=np.array(profile).T
                for _ in range(4):center[1:-1]=.25*(center[:-2]+center[1:-1]*2+center[2:])
                flow[outer]=sat(.5+(z[outer]-np.interp(y[outer],levels,center))/.114)
        else:
            arm=w[:,self.f.arm].sum(1)>.34
            for e in cycles(t):
                m=p[e].mean(0)
                if abs(m[0])<.095:continue
                side=arm&((x+.016)*m[0]>0)
                width=.04 if self.c=='shortknit' else .037 if self.c in ('hood','knit') else .020
                # Follow the sloped opening instead of drawing a horizontal
                # line through a curved cuff. Interpolate between rim samples.
                section=p[e]-m
                axis=np.arctan2(section[:,2],section[:,0])
                theta=np.arctan2(z[side]-m[2],x[side]-m[0])
                edge=np.interp(theta,axis,p[e,1],period=2*np.pi)
                flow[side]=sat(1-(y[side]-edge)/(2*width))
                flow[e]=1
        self.put(p,t,0,w,flow=flow,kind=3 if pants else 0,norm=n,maps=maps)
        if self.c=='summer':
            low=(y<self.f.hip-.018)&(~arm)
            self.nodes[-1][low,18]=np.rint(sat((self.f.hip-y[low])*2.35)**2*255)
            self.nodes[-1][low,19]=2
        # Four free bits carry the concavity of the seam. Only indirect
        # lighting uses it. Dyed yarn and resident art stay unshadowed.
        if self.lod<2:
            scale=.0033 if self.lod==0 else .006
            depth=((average(t,p,4)-p)*base).sum(1)
            # A wider neighbourhood catches the slow turn of cotton on
            # the back. Restrict the second radius to fabric facing away
            # from the chest to keep the front free of dirty-looking marks.
            if not pants:
                back=sat((-.019-z)/.063)*sat((y-self.f.hip-.035)/.051)
                broad=((average(t,p,14)-p)*base).sum(1)
                depth+=back*np.maximum(0.,broad-.00012)*.67
            occ=np.rint(np.clip((depth-.0004)*7/scale,0,10)).astype('u1')
            self.nodes[-1][:,19]|=occ<<4
        return p,t,w,n
    def pack_mesh(self,mesh):
        p,t,w,n=self.panel_mesh(*mesh)
        if self.slot=='bottom':self.pants(p,t,w,n)
        else:self.chest(p,t,w,n)
        return self.binary()
    def binary(self):
        v=np.hstack((np.vstack(self.nodes),np.vstack(self.maps)))
        faces=np.vstack(self.faces)
        assert faces.max()<min(65536,len(v))
        # Final 0.1 mm rounding can collapse the tip of a cut or three
        # adjacent points on a very small stitch. Cull in packed space.
        xyz=v[:,:6].copy().view('<i2').astype(np.int64)
        a,b,c=xyz[faces].transpose(1,0,2)
        faces=faces[np.any(np.cross(b-a,c-a),axis=1)]
        return struct.pack('<II',len(v),faces.size)+v.tobytes()+faces.astype('<u2').tobytes()

def encode(meta,rows):
    h=json.dumps(meta,separators=(',',':')).encode()
    h+=b' '*(-len(h)%4)
    return zlib.compress(struct.pack('<I',len(h))+h+b''.join(rows),7)

def sample(f,id,method):
    buf=zlib.decompress((DEST/(id+'.bin')).read_bytes())
    length=struct.unpack_from('<I',buf)[0]
    meta=json.loads(buf[4:4+length]);k=4+length
    p,t,w=drape(f,id,method)
    rows=[]
    for i in range(6):
        count,indices=struct.unpack_from('<II',buf,k)
        end=k+8+36*count+2*indices
        if (i>=3)==f.female:
            g=Ready(f,meta,i%3)
            rows.append(g.pack_mesh((p,t,w,np.zeros((len(p),4)))))
        else:rows.append(buf[k:end])
        k=end
    folder=CACHE/method;folder.mkdir(exist_ok=True)
    (folder/(id+'.bin')).write_bytes(encode(meta,rows))
    print(id,method,p.shape)
if __name__=='__main__':
    for method in sys.argv[1:]:
        sample(Figure('nia'),'knit-top',method)
        sample(Figure('leo'),'jeans',method)
        shots=[dict(who=k,view=v,distance=d,hour=15) for k in ['Nia','Leo'] for d in [3,1.2] for v in ['front','side','back']]
        (CACHE/(method+'.json')).write_text(json.dumps(shots))

