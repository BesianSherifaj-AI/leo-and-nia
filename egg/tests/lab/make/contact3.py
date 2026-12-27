"""Strict interior triangle intersections, excluding topological neighbours."""
from volume3 import ROOT,read,SHARE,Path,np,json,sys
import lod3 as l

def pairs(p,t,mat):
    # Enclose each triangle in a sphere about its AABB centre. Partition
    # by radius so one long triangle never dictates the whole search.
    from scipy.spatial import cKDTree
    xyz=p[t]
    lo=xyz.min(1);hi=xyz.max(1);center=.5*(lo+hi)
    radii=np.linalg.norm(xyz-center[:,None],axis=2).max(1)
    left=np.flatnonzero(mat==0)
    pairs=[]
    for bucket in [0,.010,.018,.030]:
        end={0:.010,.010:.018,.018:.030,.030:np.inf}[bucket]
        right=np.flatnonzero((mat!=0)&(radii>bucket)&(radii<=end))
        if not len(right):continue
        tree=cKDTree(center[right])
        candidates=tree.query_ball_point(center[left],radii[left]+radii[right].max())
        sizes=np.fromiter(map(len,candidates),int,count=len(left))
        if sizes.sum()==0:continue
        i=np.repeat(left,sizes)
        j=right[np.concatenate(candidates[sizes>0])]
        keep=((lo[i]<=hi[j])&(lo[j]<=hi[i])).all(1)
        i,j=i[keep],j[keep]
        keep=np.ones(len(i),bool)
        for a in t.T:
            for b in t.T:keep&=a[i]!=b[j]
        pairs.append(np.column_stack([i[keep],j[keep]]))
    return np.vstack(pairs).T

def intersects(p,t,mat):
    i,j=pairs(p,t,mat)
    # Strict segment/triangle tests. Shared edges, coplanar contacts and
    # endpoint-only touches do not constitute a penetrating intersection.
    hit=[]
    for k in range(0,len(i),60000):
        L,R=i[k:k+60000],j[k:k+60000]
        x,y=p[t[L]],p[t[R]]
        valid=np.ones(len(L),bool)
        for a,b in ((x,y),(y,x)):
            normal=np.cross(a[:,1]-a[:,0],a[:,2]-a[:,0])
            normal/=np.maximum(np.linalg.norm(normal,axis=1),1e-19)[:,None]
            signed=np.einsum('ijk,ik->ij',b-a[:,:1],normal)
            valid&=(signed.min(1)<-1e-9)&(signed.max(1)>1e-9)
        if not np.any(valid):continue
        x,y=x[valid],y[valid];L,R=L[valid],R[valid]
        crossed=np.zeros(len(x),bool)
        for a,b in ((x,y),(y,x)):
            oa,ob,oc=a.transpose(1,0,2)
            edge1,edge2=ob-oa,oc-oa
            for r in range(3):
                direction=b[:,r-1]-b[:,r]
                offset=b[:,r]-oa
                perp=np.cross(direction,edge2)
                det=l._dot(edge1,perp)
                inv=np.divide(1.,det,out=np.zeros_like(det),where=abs(det)>1e-21)
                u=l._dot(offset,perp)*inv
                q=np.cross(offset,edge1)
                v=l._dot(direction,q)*inv
                h=l._dot(edge2,q)*inv
                crossed|=(u>1e-8)&(v>1e-8)&(u+v<1-1e-8)&(h>1e-8)&(h<1-1e-8)
        hit.extend(zip(L[crossed],R[crossed]))
    return np.array(hit,dtype='i').reshape(-1,2)

def run(who,folder):
    meta,p,t,points,A,J=read(who,folder)
    mat=np.array(meta["material"])
    cases={}
    for frame,q in zip(meta["samples"],points):
        hit=intersects(q,t,mat)
        name=frame["label"]
        cases[name]=len(hit)
        if len(hit):
            skin=p[t[hit[:,0]]].mean(1);cloth=p[t[hit[:,1]]].mean(1)
            groups=np.select([skin[:,1]>J["upperarm_l"][1]-.20,skin[:,1]>.565],["shoulder","hand"],"leg")
            def one(pt):return "/".join(map(str,np.rint(pt.mean(0)*1000).astype(int)))
            print(who,name,len(hit),*[str(sum(groups==g))+' '+g+' '+one(skin[groups==g])+' to '+one(cloth[groups==g]) for g in np.unique(groups)],flush=True)
    return cases

if __name__=="__main__":
    folder=Path(sys.argv[1]) if len(sys.argv)>1 else SHARE/'shape-1'
    result={who:run(who,folder) for who in ['leo','nia']}
    (ROOT/'crossings.json').write_text(json.dumps(result,indent=1))
