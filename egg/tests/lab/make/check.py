"""Independent GLB structure, rest, deformation, size and texture checks.
Run with py -3.11 egg/tests/lab/make/check.py egg/web/models/leo.glb egg/web/models/nia.glb
"""
import argparse,io
from pathlib import Path
from PIL import Image
import numpy as np
from rig import readglb

def frame(n):
    x,y,z,w=n['rotation'];a=np.eye(4)
    a[:3,:3]=[[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],
              [2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],
              [2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]]
    a[:3,3]=n['translation'];return a

def skeleton(g,get):
    nodes=g['nodes']; skin,=g['skins'];idx=skin['joints'];label=[nodes[i]['name'] for i in idx]
    parent={nodes[c]['name']:n['name'] for n in nodes for c in n.get('children',[])}
    expected={}
    def chain(*args):expected.update(zip(args[1:],args[:-1]))
    chain('Root','pelvis','spine_01','spine_02','spine_03','neck_01','head')
    chain('spine_01','soft_belly')
    for s in ['l','r']:
        def side(base,*parts):chain(base,*(p+'_'+s for p in parts))
        side('head','eye')
        side('spine_03','clavicle','upperarm','lowerarm','hand')
        for digit in ['index','middle','ring','pinky','thumb']:
            side('hand_'+s,*[digit+'_0'+str(i) for i in [1,2,3]])
        side('pelvis','thigh','calf','foot','ball')
        for part,base in [('glute','pelvis'),('chest','spine_03'),('thigh','thigh_'+s),('calf','calf_'+s),('upperarm','upperarm_'+s)]:
            side(base,'soft_'+part)
        for k in ['upperarm','lowerarm']:side(k+'_'+s,k+'_twist')
        for name,base in [('elbow','upperarm_'+s),('knee','thigh_'+s),('hip','pelvis'),
                          ('shoulder','clavicle_'+s),('wrist','lowerarm_'+s)]:
            side(base,'hinge_'+name)
    for s in ['l','r','back','temple_l','temple_r','back_l','back_r']:
        chain('head',*['hair_'+s+'_0'+str(i) for i in [1,2,3]])
    assert parent==expected and len(set(label))==len(idx)==101
    matrices={nodes[i]['name']:frame(nodes[i]) for i in idx}
    def world(k):return world(parent[k])@matrices[k] if k in parent else matrices[k]
    ib=get(skin['inverseBindMatrices']).reshape(-1,4,4).transpose(0,2,1)
    assert np.allclose(np.array([world(k) for k in label])@ib,np.eye(4),atol=.000001)
    marks=g['scenes'][0]['extras']['marks'];errors=[]
    for s in ['l','r']:
        def pos(k):return world(k+'_'+s)[:3,3]
        def mark(b,k):return (world(b+'_'+s)@np.r_[marks[k+'_'+s],1])[:3]
        def length(a,b):return np.linalg.norm(pos(a)-pos(b))
        palm=mark('hand','palm')
        assert np.linalg.norm(palm-(pos('hand')+pos('middle_01'))/2)<.000001
        assert abs(np.linalg.norm(marks['palmNormal_'+s])-1)<.000001
        assert .01<marks['eye_'+s]<.019
        for bone,k in [('foot','sole'),('foot','heel'),('ball','ball'),('ball','toe')]:
            assert abs(mark(bone,k)[1])<.000001
        assert np.linalg.norm(mark('foot','sole')-pos('foot')+[0,.104,0])<.000001
        reach=length('upperarm','lowerarm')+length('lowerarm','hand')+np.linalg.norm(palm-pos('hand'))
        values=[abs(pos('thigh')[0]),pos('thigh')[1],length('thigh','calf'),length('calf','foot'),
                pos('foot')[1],abs(pos('upperarm')[0]),pos('upperarm')[1],reach,pos('eye')[1]]
        errors.append(np.array(values)*1000-[103,910,403,403,104,196,1387,572,1600])
    err=float(np.max(np.abs(errors)))
    assert err<3,err
    return err,label

def check_seams(panels):
    """Coincident edges must stay together under every combination of weights."""
    shirt,sw,sd=panels['Shirt']
    for name in ('Arms','Pants'):
        p,w,d=panels[name]
        lookup={tuple(v):i for i,v in enumerate(p.round(7))}
        pairs=[(i,lookup[tuple(v)]) for i,v in enumerate(shirt.round(7)) if tuple(v) in lookup]
        assert pairs,('no shared seam',name)
        a,b=np.array(pairs).T
        assert np.allclose(sw[a],w[b],atol=1e-6),('seam weights',name)
        for key in sd.keys()|d.keys():
            left=sd[key][a] if key in sd else 0
            right=d[key][b] if key in d else 0
            assert np.max(np.abs(left-right))<=1e-6,('seam displacement',name,key)

def check(path):
    g,get,buf=readglb(path)
    assert 'animations' not in g and path.stat().st_size<=14000000
    err,label=skeleton(g,get)
    tri={'Near':0,'Far':0};gpu=np.zeros(2,dtype=np.int64);used=set();parts=set()
    panels={}
    for m in g['meshes']:
        name=m['name'];level,role=name.split('_',1);parts.add(name)
        pr,=m['primitives'];a=pr['attributes'];t=get(pr['indices']).reshape(-1,3)
        p=get(a['POSITION']);n=get(a['NORMAL']);w=get(a['WEIGHTS_0']);j=get(a['JOINTS_0'])
        assert t.max()<len(p) and j.max()<len(label) and w.shape[1]==4
        assert np.isfinite(p).all() and np.isfinite(get(a['TEXCOORD_0'])).all()
        assert np.allclose(w.sum(1),1,atol=1e-6) and w.min()>=0
        assert np.allclose(np.linalg.norm(n,axis=1),1,atol=.001),(name,'normals')
        if level=='Near' and role in ('HairShort','HairLong'):
            strand=get(a['_STRAND'])
            assert strand.shape==p.shape and np.allclose(np.linalg.norm(strand,axis=1),1,atol=.001),name
        used.update(np.unique(j[w>1.e-6]))
        if role=='Shoes':assert abs(p[:,1].min())<.001
        tri[level]+=len(t);gpu+=t.nbytes+sum(get(i).nbytes for i in a.values())
        keys=m.get('extras',{}).get('targetNames',[]);targets=pr.get('targets',[])
        extra=m.get('extras',{}).get('eggDeformations',{})
        assert len(keys)==len(targets)==len(m.get('weights',[]))
        if name=='Near_Head':assert set(keys)==set(expected_shapes[:67])
        keys=keys+list(extra);targets=targets+list(extra.values())
        assert len(keys)==len(set(keys))==len(targets)
        if level=='Far':assert not targets
        if name=='Near_Head':
            assert len(keys)==87 and set(keys)==set(expected_shapes), set(keys)^set(expected_shapes)
        if level=='Near' and role in ('Arms','Shirt','Pants'):
            assert {'outfit_sporty','outfit_evening'}<=set(keys)
            assert any(k.startswith('body_') for k in keys)
            full=np.zeros((len(p),len(label)),dtype=np.float32)
            np.add.at(full,(np.arange(len(p))[:,None],j),w)
            panels[role]=(p,full,{k:get(v['POSITION']) for k,v in zip(keys,targets)})
        def test(v):
            ab=v[t[:,1]]-v[t[:,0]];ac=v[t[:,2]]-v[t[:,0]]
            assert np.all(np.linalg.norm(np.cross(ab,ac),axis=1)>1e-12),(name,'degenerate triangles')
        test(p)
        if not targets:continue
        for i,base in enumerate([2 if 'NORMAL' in targets[0] else 1,1]):
            width=len(p)*base
            gpu[i]+=(width if width<=16384 else (width+16383)//16384*16384)*16*len(keys)
        for k,target in zip(keys,targets):
            delta=get(target['POSITION'])
            assert np.isfinite(delta).all() and np.abs(delta).max()<.095
            if 'NORMAL' in target:assert np.isfinite(get(target['NORMAL'])).all()
            if name=='Near_Head':assert bool(np.abs(delta).max()>0)==(k!='viseme_sil'),k
            for amount in [.5,1]:test(p+delta*amount)
    check_seams(panels)
    for name in ('Head','Neck','Arms','Pants','Shirt','Shoes','Eye','HairShort','HairLong'):
        assert all(k+'_'+name in parts for k in tri)
    assert all(i in used for i,k in enumerate(label) if k.startswith(('hair_','soft_','hinge_')) or '_twist_' in k),[k for i,k in enumerate(label) if i not in used]
    assert tri['Near']<=45000 and tri['Far']<=9000
    # One WebGL skeleton palette plus both levels. Exclude shared framebuffers and driver overhead.
    gpu+=int(np.ceil(np.sqrt(4*len(label))/4)*4)**2*16
    low={}
    for m in g['materials']:
        pbr=m['pbrMetallicRoughness']
        if 'baseColorTexture' in pbr:
            k=pbr['baseColorTexture']['index']
            low[k]=max(low.get(k,0),512 if m['name'] in ('Head','HairShort','HairLong') else 256)
    for i,image in enumerate(g['images']):
        v=g['bufferViews'][image['bufferView']];start=v.get('byteOffset',0)
        im=Image.open(io.BytesIO(buf[start:start+v['byteLength']]))
        assert im.format in ['WEBP','JPEG'] and max(im.size)<=2048
        im.verify()
        for index,limit in [(0,2048),(1,low.get(i,0))]:
            if not limit:continue
            w,h=[max(1,round(x*min(1,limit/max(im.size)))) for x in im.size]
            while True:
                gpu[index]+=w*h*4
                if w==h==1:break
                w,h=max(1,w//2),max(1,h//2)
    print(path.name,tri,path.stat().st_size,'bytes, max landmark error',round(err,4),'mm, estimated GPU high/low',gpu.tolist())
    return gpu

# Explicit reference set, independent of the current export order.
unilateral='eyeBlink eyeWide eyeSquint eyeLookUp eyeLookDown eyeLookIn eyeLookOut browDown browOuterUp mouthSmile mouthFrown mouthStretch mouthDimple mouthPress mouthUpperUp mouthLowerDown noseSneer cheekSquint'.split()
central='browInnerUp jawOpen mouthFunnel mouthPucker mouthClose mouthRollLower mouthRollUpper mouthShrugLower mouthShrugUpper mouthLeft mouthRight jawLeft jawRight jawForward cheekPuff tongueOut'.split()
expected_shapes=central+[k+s for k in unilateral for s in ['Left','Right']]+['viseme_'+v for v in 'sil PP FF TH DD kk CH SS nn RR aa E ih oh ou'.split()]
extra='browInnerUp browKnit eyeSmile eyeHeavy eyeStartle noseWrinkle mouthLaugh mouthCornerTighten mouthSorrow chinRaise'.split()
expected_shapes.extend(k+s for k in extra for s in ['Left','Right'])
if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('models',nargs='+',type=Path)
    args=parser.parse_args()
    total=sum(check(path) for path in args.models)
    assert max(total)<300_000_000
    print('Total GPU estimate (high/low MB)',total/1e6,'fail 0')
