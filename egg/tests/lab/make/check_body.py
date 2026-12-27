"""Check the actual body files without loading WebGL or the simulation tools."""
from pathlib import Path
import io
import numpy as np
from PIL import Image
from rig import readglb
from check import skeleton


def verify_binding(who,uv,p,shapes):
    from neckband import surface,lift,CUTS
    from glb import unit
    skin,t,_,d=surface(who)
    def row(v):
        ids=np.flatnonzero((abs(uv[:,1]-v)<.00001)&(p[:,1]>1.30))
        assert len(ids)==51
        return ids
    for cut in CUTS:
        key='outfit_'+cut
        q=p+shapes.get(key,0)
        start=q[row(.995)]
        lip=q[row(.973)]-start
        run=q[row(.887)]-start-1.1/2.5*lip
        assert np.allclose(np.linalg.norm(lip,axis=1),.0025,atol=.00002)
        assert np.allclose(np.linalg.norm(run,axis=1),.018,atol=.00002)
        assert np.allclose(start[0],start[-1],atol=.00001)
        gap=-1000*lift(start,unit(lip),skin+d.get(key,0),t)
        print(who,cut,'bind clearance mm',np.percentile(gap,[0,50,100]).round(2))
        assert 0<gap.min() and gap.max()<=8.0
        # Compare opposite points on the outer hem and the sewn skin
        # return. The last point repeats the first at the U seam.
        for sign in (-1,1):
            def diameter(height):
                mask=(abs(uv[:,1]-height)<.00001)&(p[:,1]>1.1)&(sign*p[:,0]>.135)
                ring=q[mask][:28]
                return np.linalg.norm(ring[:14]-ring[14:],axis=1)
            ease=diameter(.81)-diameter(.844)
            assert .015<=ease.min() and ease.max()<=.025,(who,cut,sign,ease)


def verify_lay(who,p,faces,shapes):
    """No course of the shoulder may double back under or through the next."""
    from neckband import CUTS
    from glb import unit
    knot=np.unique(p.round(6),axis=0,return_inverse=True)[1].ravel()
    corner=knot[faces]
    for cut in CUTS:
        q=p+shapes.get('outfit_'+cut,0)
        a,b,c=q[faces].transpose(1,0,2)
        flat=np.cross(b-a,c-a)
        area=np.linalg.norm(flat,axis=1)*.5e6
        broad=np.zeros((knot.max()+1,3))
        for k in range(3):np.add.at(broad,corner[:,k],flat)
        broad=unit(broad+1e-20)
        for _ in range(3):
            wide=broad.copy()
            for i,j in ((0,1),(1,2),(2,0)):
                np.add.at(wide,corner[:,i],broad[corner[:,j]])
                np.add.at(wide,corner[:,j],broad[corner[:,i]])
            broad=unit(wide)
        middle=(a+b+c)/3
        turned=(np.einsum('ij,ij->i',flat,broad[corner].mean(1))<0)&(area>.02)
        turned&=(middle[:,1]>1.34)&(abs(middle[:,0])<.2)
        print(who,cut,'folded cloth at the shoulders mm2',round(float(area[turned].sum()),1))
        assert area[turned].sum()<20



def sports(g,get,who):
    from boundary import boundary
    from scipy.spatial import cKDTree
    b=boundary(who)
    _,names=skeleton(g,get)
    assert names==b['bone_names'].tolist()
    for level,limit in [('Near',70000),('Mid',22000),('Far',8000)]:
        xyz=[];faces=[];count=0
        for m in g['meshes']:
            if not m['name'].startswith(level+'_'):continue
            part=m['name'].split('_',1)[1]
            a=m['primitives'][0]
            attr=a['attributes']
            p=get(attr['POSITION'])
            t=get(a['indices']).reshape(-1,3).astype(int)
            count+=len(t)
            for i in attr.values():assert np.isfinite(get(i)).all()
            assert get(attr['JOINTS_0']).max()<len(names)
            assert np.max(abs(get(attr['WEIGHTS_0']).sum(axis=1)-1))<1e-5
            for group in [*a.get('targets',[]),*m.get('extras',{}).get('eggDeformations',{}).values()]:
                for i in group.values():assert np.isfinite(get(i)).all()
            if part in ('CollarSkin','Nails'):continue
            if part=='Shoulders':
                d,i=cKDTree(p).query(b['p'])
                assert d.max()<1e-6,(level,d.max())
                assert np.max(abs(get(attr['NORMAL'])[i]-b['n']))<1e-5
                assert np.array_equal(get(attr['JOINTS_0'])[i,:2],b['j'][:,:2])
                assert np.max(abs(get(attr['WEIGHTS_0'])[i]-b['w']))<1e-6
                if level=='Near':
                    for name in ['_MUSCLEA','_MUSCLEB','_FIBERA','_FIBERB']:
                        assert not get(attr[name])[i,:3].any()
            faces.append(t+sum(map(len,xyz)));xyz.append(p)
        assert count<=limit and (level!='Near' or count>=45000)
        # Weld exact UV/material twins. Only the portrait contour stays open.
        v,ix=np.unique(np.concatenate(xyz),axis=0,return_inverse=True)
        t=ix.ravel()[np.concatenate(faces)]
        edges=t[:,[[0,1],[1,2],[2,0]]].reshape(-1,2)
        edge,n=np.unique(np.sort(edges,axis=1),axis=0,return_counts=True)
        rim=np.unique(edge[n==1])
        print(who,level,count,'triangles, boundary edges',sum(n==1),'nonmanifold',sum(n>2))
        assert n.max()==2 and sum(n==1)==len(rim)==48
        assert cKDTree(b['p']).query(v[rim])[0].max()<1e-6
        assert len(np.unique(edges,axis=0))==len(edges)

def verify(path):
    g,get,buf=readglb(path)
    if g['scenes'][0].get('extras',{}).get('bodyVersion')==2:
        assert path.stat().st_size<12_000_000
        return sports(g,get,path.stem.split('-')[-1])
    err,names=skeleton(g,get)
    gpu=dict(attributes=0,morphs=0,textures=0,palette=0)
    gpu['yarn']=2*sum((256>>i)**2*4 for i in range(9))
    gpu['palette']=16*(4*int(np.ceil(np.sqrt(4*len(names))/4)))**2
    count={'Near':0,'Far':0}
    panels={}
    for im in g['images']:
        v=g['bufferViews'][im['bufferView']]
        start=v['byteOffset']
        img=Image.open(io.BytesIO(buf[start:start+v['byteLength']]))
        img.load()
        x,y=img.size
        assert max(x,y)<=2048
        while True:
            gpu['textures']+=x*y*4
            if x==y==1:break
            x,y=max(1,x//2),max(1,y//2)
    for mesh in g['meshes']:
        level,role=mesh['name'].split('_',1)
        assert role in ['Arms','Nails','Shirt','Pants','CollarSkin','Shoes']
        prim,=mesh['primitives']
        a=prim['attributes']
        p=get(a['POSITION'])
        faces=get(prim['indices']).reshape(-1,3)
        assert np.isfinite(p).all() and faces.max()<len(p)
        assert np.isfinite(get(a['NORMAL'])).all()
        assert np.isfinite(get(a['TEXCOORD_0'])).all()
        gpu['attributes']+=sum(get(i).nbytes for i in [*a.values(),prim['indices']])
        count[level]+=len(faces)
        skin=get(a['JOINTS_0'])
        weights=get(a['WEIGHTS_0'])
        assert skin.max()<len(names) and np.allclose(weights.sum(1),1,atol=1e-6)
        channels=mesh.get('extras',{}).get('eggDeformations',{})
        if channels:
            assert all(k.startswith(('body_','outfit_')) for k in channels)
            px=len(p)*(2 if any('NORMAL' in v for v in channels.values()) else 1)
            # Three r180 expands sparse geometry targets to RGBA32F layers.
            if px>16384:px=((px+16383)//16384)*16384
            gpu['morphs']+=px*16*max(len(channels),28 if mesh['name']=='Near_Shirt' else 0)
        for v in channels.values():
            for i in v.values():assert np.isfinite(get(i)).all()
        if level=='Far':assert all(k.startswith('outfit_') for k in channels)
        if role in ['Shirt','Arms','Pants']:assert {'outfit_evening','outfit_sporty'}<=channels.keys()
        if role=='Shoes':assert abs(p[:,1].min())<1.e-6
        if role=='Arms':
            assert np.min(abs(p[:,0]))>.18
            if level=='Near':
                used={names[k] for k in np.unique(skin[weights>.001])}
                assert sum(k.startswith(('thumb_','index_','middle_','ring_','pinky_')) for k in used)==30
        if level=='Near':
            w=np.zeros((len(p),len(names)),'f')
            np.add.at(w,(np.arange(len(p))[:,None],skin),weights)
            panels[role]=(p,w,{k:get(v['POSITION']) for k,v in channels.items()})
            if role=='Shirt':
                verify_binding(path.stem.split('-')[-1],get(a['TEXCOORD_0']),p,panels[role][2])
                verify_lay(path.stem.split('-')[-1],p.astype(float),faces.astype(int),panels[role][2])
    assert count['Near']<=60000 and count['Far']<=6000
    assert path.stat().st_size<=14000000 and sum(gpu.values())<=80000000
    print(path.name,count,'disk',path.stat().st_size,'GPU',sum(gpu.values()),gpu,'max rest error mm',round(err,4))
    # Compare skin weights, cuts and pose channels along every sewn edge.
    from scipy.spatial import cKDTree
    sp,sw,sd=panels['Shirt']
    for role,minimum in [('Arms',58),('Pants',39),('CollarSkin',51)]:
        p,w,d=panels[role]
        dist,b=cKDTree(p).query(sp)
        a=np.flatnonzero(dist<.000005)
        b=b[a]
        assert len(a)>=minimum,(role,len(a))
        assert np.max(abs(sw[a]-w[b]))<1.e-5,role
        for key in sd.keys()|d.keys():
            left=sd[key][a] if key in sd else 0
            right=d[key][b] if key in d else 0
            mm=np.max(abs(left-right))*1000
            assert mm<.02,(role,key,mm)
        print(role,len(a),'seam samples')


if __name__=='__main__':
    for who in ('leo','nia'):
        verify(Path(__file__).resolve().parents[3]/'web/models'/('body-'+who+'.glb'))
