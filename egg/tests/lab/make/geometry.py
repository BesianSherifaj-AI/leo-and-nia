"""Topology tools and the two geometric detail levels."""
import numpy as np
from glb import unit, normals, radius
from rig import merge

def subset(o,t):
    ids,tri=np.unique(t,return_inverse=True)
    a=dict(t=tri.reshape(-1,3))
    for k,v in o.items():
        if k in ('d','w','masks'):a[k]={n:r[ids] for n,r in v.items()}
        elif k in ('uv','p','n'):a[k]=v[ids]
    return a

def eyes(who,J,n=28,m=16):
    # Use latitude/longitude cuts at the back so UV filtering never crosses the pupil.
    def sphere(s):
        a,b=np.meshgrid(np.linspace(-np.pi,np.pi,n+1),np.linspace(.5*np.pi,-.5*np.pi,m+1))
        d=np.stack([np.sin(a)*np.cos(b),np.sin(b),np.cos(a)*np.cos(b)],-1).reshape(-1,3)
        k='eye_'+s;t=[]
        for i in range(m):
            for j in range(n):
                l=i*(n+1)+j;r=l+1
                if i>0:t.append((l,l+n+1,r))
                if i<m-1:t.append((r,l+n+1,r+n+1))
        return dict(p=J[k]+radius(who)*d,uv=np.stack([.5+a/(2*np.pi),.5-b/np.pi],-1).reshape(-1,2),
                    t=np.array(t),d={},w={k:np.ones(len(d))})
    out=merge([sphere(s) for s in 'lr'])
    out['n']=unit(out['p']-np.where(out['p'][:,:1]>0,J['eye_l'],J['eye_r']))
    return out

def twists(o,J):
    for s in 'lr':
        for a,b in [('upperarm','lowerarm'),('lowerarm','hand')]:
            k=a+'_'+s;end=b+'_'+s
            if k not in o['w']:continue
            axis=J[end]-J[k]
            u=np.clip((o['p']-J[k])@axis/(axis@axis),0,1)
            f=(.24+.62*u) if a=='lowerarm' else (.80-.52*u)
            take=o['w'][k]*f
            o['w'][a+'_twist_'+s]=take
            o['w'][k]-=take

def splitneck(parts):
    o=parts['Head'];p=o['p'];t=o['t']
    keep=(p[t,1].mean(1)>1.493)|(p[t,2].mean(1)>.071)
    if 'n' not in o:o['n']=normals(p,t,np.unique(p.round(7),axis=0,return_inverse=True)[1].ravel())
    parts['Head']=subset(o,t[keep]);parts['Neck']=subset(o,t[~keep])

def simplify(o,limit,weld=False):
    # Pin all open edges. In particular the collar, wrist and neck cannot separate
    # when the two adjacent meshes are decimated independently.
    p=o['p'];t=o['t'].copy(); uv=o['uv']
    if weld:
        _,keep,inv=np.unique(p.round(6),axis=0,return_index=True,return_inverse=True)
        t=keep[inv.ravel()][t]
    def edges(t):
        e=np.sort(t[:,[[0,1],[1,2],[2,0]]].reshape(-1,2),axis=1)
        return np.unique(e,axis=0,return_counts=True)
    e,c=edges(t)
    pinned=np.zeros(len(p),bool);pinned[e[c==1].ravel()]=True
    for iteration in range(48):
        if len(t)<=limit:break
        e,_=edges(t);e=e[~(pinned[e[:,0]]&pinned[e[:,1]])]
        if not len(e):break
        n=normals(p,t)
        a,b=e.T;delta=p[a]-p[b]
        cost=np.sum(delta*delta,1)*(.035+np.sum((n[a]-n[b])**2,1))
        # Prefer local collapses to flattening an entire turn of cloth.
        cost*=1+np.minimum(3.,np.linalg.norm(uv[a]-uv[b],axis=1)*15)
        dest=np.arange(len(p));left=max(1,(len(t)-limit)//2)
        used=np.zeros(len(p),bool)
        for i in np.argsort(cost):
            u,v=e[i]
            if used[u] or used[v]:continue
            if pinned[v]:u,v=v,u
            used[u]=used[v]=True;dest[v]=u;left-=1
            if left<=0:break
        proposed=dest[t]
        # Revert the endpoints of folds that would reverse a surviving triangle.
        for _ in range(3):
            distinct=(proposed[:,0]!=proposed[:,1])&(proposed[:,1]!=proposed[:,2])&(proposed[:,2]!=proposed[:,0])
            def cross(f):
                a,b,c=p[f].transpose(1,0,2)
                return np.cross(b-a,c-a)
            a=cross(t);b=cross(proposed)
            bad=distinct&((np.sum(a*b,axis=1)<0)|(np.linalg.norm(b,axis=1)<1.e-11))
            if not bad.any():break
            dest[t[bad]]=t[bad];proposed=dest[t]
        if len(t)==np.sum(distinct):break
        t=proposed[(proposed[:,0]!=proposed[:,1])&(proposed[:,1]!=proposed[:,2])&(proposed[:,2]!=proposed[:,0])]
    # A collapsed tube may leave coincident triangles with opposing normals,
    # including across UV splits. Cancel these pairs before accumulating normals.
    remap=np.unique(p.round(7),axis=0,return_inverse=True)[1].ravel()
    ids=remap[t]
    _,inverse,counts=np.unique(np.sort(ids,axis=1),axis=0,return_inverse=True,return_counts=True)
    keep=np.ones(len(t),bool)
    for k in np.flatnonzero(counts>1):
        ix=np.flatnonzero(inverse.ravel()==k)
        a,b,c=ids[ix].T
        winding=np.sign((a-b)*(b-c)*(c-a)).sum()
        keep[ix]=False
        if winding:keep[ix[0]]=True
    t=t[keep]
    a=subset({k:v for k,v in o.items() if k in ('p','uv','w')},t);a['d']={}
    return a

def far_parts(who,parts,J,provided):
    limits={'Head':1660,'Neck':230,'Arms':1540,'Shirt':1500,'Pants':1450,'Shoes':980,
            'HairShort':440,'HairLong':720,'Brow':200}
    far={'Eye':eyes(who,J,10,6)}
    for k,o in parts.items():
        if k not in limits:continue
        if k in provided:far[k]=provided[k]
        else:far[k]=simplify(o,limits[k],weld=(k=='Arms'))
    return far

def refine(o,count,face=False):
    """Split selected internal edges with a curvature correction, preserving the cut boundaries."""
    p=o['p'];t=o['t'];n=normals(p,t,np.unique(p.round(7),axis=0,return_inverse=True)[1].ravel())
    edges,inv,mult=np.unique(np.sort(t[:,[[0,1],[1,2],[2,0]]].reshape(-1,2),axis=1),axis=0,return_inverse=True,return_counts=True)
    a,b=edges.T;u=p[b]-p[a];length=np.linalg.norm(u,axis=1)
    x,y,z=((p[a]+p[b])*.5).T
    if face:
        priority=(.4+1.8*(z>.072)+1.1*(np.abs(x)>.063)+1.9*((y>1.508)&(y<1.625)&(z>.095)))*(y>1.476)*(y<1.676)
    else:
        priority=(np.abs(x)>.33)*(.6+2*(np.abs(x)>.44))
    score=length*(.12+np.linalg.norm(n[b]-n[a],axis=1))*priority*(mult==2)
    chosen=np.argsort(-score)[:count];chosen=chosen[score[chosen]>0]
    if not len(chosen):return
    ids=np.full(len(a),-1);ids[chosen]=np.arange(len(chosen))+len(p)
    idx=ids[inv.reshape(t.shape)]
    a,b=edges[chosen].T
    def split(ar):return np.concatenate((ar,(ar[a]+ar[b])*.5))
    def arc(pos,n):
        v=pos[b]-pos[a]
        da=(v*n[a]).sum(1,keepdims=True);db=(v*n[b]).sum(1,keepdims=True)
        correction=(db*n[b]-da*n[a])*.105
        return correction*np.minimum(1,.00062/np.maximum(np.linalg.norm(correction,axis=1,keepdims=True),1.e-9))
    o['p']=split(p);o['p'][len(p):]+=arc(p,n)
    o['uv']=split(o['uv'])
    for k in ('w','d','masks'):
        if k in o:o[k]={name:split(ar) for name,ar in o[k].items()}
    result=[]
    for tri,mid in zip(t,idx):
        num=(mid>=0).sum()
        if num==0:result.append(tri)
        elif num==3:
            i,j,k=tri;x,y,z=mid
            result.extend([(i,x,z),(j,y,x),(k,z,y),(x,y,z)])
        else:
            start=np.argmax(mid>=0) if num==1 else (np.argmax(mid<0)+1)%3
            i,j,k=tri[[start,(start+1)%3,(start+2)%3]];x=mid[start];y=mid[(start+1)%3]
            if num==1:result.extend([(i,x,k),(x,j,k)])
            else:result.extend([(x,j,y),(i,x,k),(k,x,y)])
    o['t']=np.array(result)

def nails(o,J):
    """Project rounded nail beds onto the actual terminal phalanges, taking the skin's weights."""
    p=o['p'];result=[]
    for s,sign in [('l',1),('r',-1)]:
        def j(k):return J[k+'_'+s]
        palm=unit(np.cross(j('middle_01')-j('hand'),j('index_01')-j('pinky_01')))*sign
        for k in ['thumb','index','middle','ring','pinky']:
            bone=k+'_03_'+s;mid=J[bone];group=o['w'][bone]
            cloud=p[group>.45]-mid
            axes=unit(mid-j(k+'_02'));depth=cloud@axes
            d=unit(cloud[depth>np.quantile(depth,.78)].mean(0))
            out=-palm if k!='thumb' else -sign*unit(np.cross(d,palm))
            side=unit(np.cross(d,out));out=unit(np.cross(side,d))
            frame=np.stack([side,d,out],axis=1)
            q=(p-mid)@frame;tri=o['t'][group[o['t']].max(1)>.32]
            a,b,c=q[tri].transpose(1,0,2);u=b-a;v=c-a
            det=u[:,0]*v[:,1]-u[:,1]*v[:,0];det[abs(det)<1.e-12]=-1.e-12
            pts=q[group>.45];end=pts[:,1].max()
            back=pts[(pts[:,1]>.43*end)&(pts[:,1]<.86*end)]
            center=(np.quantile(back[:,0],.07)+np.quantile(back[:,0],.93))*.5
            width=np.ptp(back[:,0])*(.285 if k!='thumb' else .306)
            pos=[];uv=[];w={key:[] for key in o['w']};faces=[]
            for row in range(6):
                for col in range(7):
                    x=col/3-1;y=row/2.5-1
                    h=center+width*x*(1-.135*abs(y)**4)
                    l=end*(.73+.218*y*(1-.24*abs(x)**3))
                    fx=h-a[:,0];fy=l-a[:,1]
                    r=(fx*v[:,1]-fy*v[:,0])/det;bary=(fy*u[:,0]-fx*u[:,1])/det
                    inside=(r>=-.001)&(bary>=-.001)&(r+bary<1.001)
                    z=np.where(inside,a[:,2]+r*u[:,2]+bary*v[:,2],-1)
                    i=z.argmax()
                    if z[i]<-.05:break
                    pos.append(mid+frame@[h,l,z[i]+.00018+.00032*(1-x*x)*(1-y*y)])
                    uv.append((col/6,row/5))
                    for key,val in o['w'].items():
                        w[key].append(max(0,np.dot([1-r[i]-bary[i],r[i],bary[i]],val[tri[i]])))
                    if row and col:
                        h0=row*7+col;faces.extend([(h0-8,h0-7,h0),(h0-8,h0,h0-1)])
            if len(pos)==42:result.append(dict(p=np.array(pos),t=np.array(faces),uv=np.array(uv),w={k:np.array(v) for k,v in w.items()},d={}))
    assert len(result)==10,len(result)
    return merge(result)

def join_skin(parts):
    """Weld the coincident neck rings for lighting and weights without joining their UV charts."""
    h=parts['Head'];a=parts['Arms']
    def rim(o):
        t=o['t'];edge,cnt=np.unique(np.sort(t[:,[[0,1],[1,2],[2,0]]].reshape(-1,2),axis=1),axis=0,return_counts=True)
        return np.unique(edge[cnt==1].ravel())
    ia=rim(a);ia=ia[a['p'][ia,1]>1.39]
    ih=rim(h);ih=ih[h['p'][ih,1]<1.5]
    if not len(ia) or not len(ih):return
    dist=np.linalg.norm(a['p'][ia,None]-h['p'][ih],axis=-1)
    ch=dist.argmin(1);ok=dist.min(1)<.003
    ia=ia[ok];ih=ih[ch[ok]]
    a['p'][ia]=h['p'][ih]
    for k in sorted(set(a['w'])|set(h['w'])):
        a['w'].setdefault(k,np.zeros(len(a['p'])))[ia]=h['w'][k][ih] if k in h['w'] else 0
    for o in (h,a):o['n']=normals(o['p'],o['t'],np.unique(o['p'].round(7),axis=0,return_inverse=True)[1].ravel())
    a['n'][ia]=h['n'][ih]=unit(a['n'][ia]+h['n'][ih])
def anatomy(who,parts,J):
    # Apply the same smoothly varying displacement on both sides of each
    # cloth/skin seam. Tendons taper toward the wrist and clavicle.
    force=1 if who=='leo' else .57
    for k in ['Arms','Shirt','Head']:
        p=parts[k]['p'];q=p.copy()
        def gauss(x,r):return np.exp(-(x/r)**2)
        x,y,z=p.T
        ridge=gauss(abs(x)-(.024+.41*(y-1.44)),.011)*gauss(y-1.473,.052)*gauss(z-.057,.043)
        # Border of sternocleidomastoid and the supraclavicular hollow.
        u=abs(x)
        neck=gauss(z-.047,.061)*gauss(y-1.465,.050)
        q[:,2]+=force*(.0034*ridge-.0013*neck*gauss(u-.039-.42*(y-1.44),.009))
        q[:,2]+=.0018*gauss(z-.079,.035)*gauss(y-1.424-.13*u,.010)*gauss(u-.058,.046)
        q[:,0]+=np.sign(x)*(.0028 if who=='leo' else -.0017)*gauss(u-.054,.019)*gauss(y-1.471,.045)
        # Slope between neck and shoulder. Keep the original armature and foot contacts.
        q[:,1]+=force*.0056*gauss(u-.115,.052)*gauss(y-1.409,.047)*gauss(z-.009,.084)
        q[:,2]-=.0055*gauss(u-.178,.058)*gauss(y-1.39,.074)
        for s,sign in [('l',1),('r',-1)]:
            for a,b in [('upperarm','lowerarm'),('lowerarm','hand')]:
                start=J[a+'_'+s];axis=J[b+'_'+s]-start
                f=(p-start)@axis/(axis@axis)
                radial=p-start-f[:,None]*axis
                r=np.linalg.norm(radial,axis=1)
                direction=unit(radial)
                blend=np.clip((.101-r)/.03,0,1)*np.clip((f+.11)*6,0,1)*np.clip((1.01-f)*6,0,1)
                if a=='upperarm':
                    # Round deltoid cap and the two surfaces separated by the sleeve seam.
                    front=direction[:,2]
                    cap=gauss(f-.16,.215)
                    volume=.0068*cap+(.0028+.0041*front**2)*gauss(f-.53,.217)
                    volume-=.0017*gauss(f-.34+.071*front,.083)
                    volume+=.0018*gauss(f-.62,.19)*np.maximum(0,-front)
                else:
                    ridge=gauss(direction[:,0]*sign-.45,.33)*np.clip(direction[:,2]+.2,0,1)
                    volume=.0052*gauss(f-.265,.218)+.0023*ridge*gauss(f-.47,.32)
                    volume-=.00135*gauss(f-.08,.08)*np.maximum(0,direction[:,2])
                    volume+=.0011*gauss(f-.46,.26)*gauss(direction[:,0]*sign-.75,.19)
                q+=direction*(force*blend*volume)[:,None]
        p[:]=q
