"""Small glTF 2 writer. Positions, rotations and morph deltas stay in glTF space."""
from pathlib import Path
import numpy as np
import struct,json
from groom_core import HAIR_CHAINS

def unit(v):
    return v/np.maximum(np.linalg.norm(v,axis=-1,keepdims=True),1e-14)

def normals(p,t,weld=None):
    a,b,c=p[t].transpose(1,0,2)
    fn=np.cross(b-a,c-a)
    if weld is None: weld=np.arange(len(p))
    i=weld[t].ravel()
    sums=np.stack([np.bincount(i,np.repeat(f,3),minlength=len(p)) for f in fn.T],1)
    return unit(sums[weld])

def quaternion(m):
    # The largest component stays well conditioned even at half turns.
    x,y,z=np.diag(m); q=np.array([[1+x-y-z,m[0,1]+m[1,0],m[0,2]+m[2,0],m[2,1]-m[1,2]],
        [0,1-x+y-z,m[1,2]+m[2,1],m[0,2]-m[2,0]],[0,0,1-x-y+z,m[1,0]-m[0,1]],[0,0,0,1+x+y+z]])
    q+=np.triu(q,1).T
    return unit(q[np.argmax(np.diag(q))])

def skeleton(joints,frames,parents,parts,who):
    for strand in HAIR_CHAINS:
        prev='head'
        for n in range(1,4):
            k='hair_%s_%02d'%(strand,n);parents[k]=prev
            assert k in joints, k
            prev=k
    f={}
    for k,pos in joints.items():
        a=np.eye(4)
        if k in frames:
            u,_,v=np.linalg.svd(frames[k][:3,:3])
            a[:3,:3]=u@v
        elif k.startswith('hair_'):
            a[:3,:3]=np.diag([1,-1,-1])
        else:a[:3,:3]=f[parents[k]][:3,:3]
        a[:3,3]=pos; f[k]=a
    marks={}
    for s,sign in [('l',1),('r',-1)]:
        def j(n):return joints[n+'_'+s]
        def local(b,v):return f[b+'_'+s][:3,:3].T@v
        palm=(j('middle_01')-j('hand'))*.5
        shoe=(parts.get('Shoes') or parts.get('Legs') or parts['Arms'])['p'];shoe=shoe[shoe[:,0]*sign>0]
        low=shoe[shoe[:,1]<.035]
        if not len(low): low=shoe
        normal=unit(np.cross(palm,j('index_01')-j('pinky_01')))*sign
        heel=j('foot').copy();heel[1]=0;heel[2]=np.min(low[:,2])+.014
        toe=j('ball').copy();toe[1]=0;toe[2]=np.max(low[:,2])-.008
        for key,v in [('palm',local('hand',palm)),('palmNormal',local('hand',normal)),
                      ('sole',local('foot',[0,-j('foot')[1],0])),('heel',local('foot',heel-j('foot'))),
                      ('ball',local('ball',[0,-j('ball')[1],0])),('toe',local('ball',toe-j('ball')))]:
            marks[key+'_'+s]=v.round(8).tolist()
        marks['eye_'+s]=radius(who)
    return f,marks

def radius(who):return .01555 if who=='leo' else .01633

def weights(o,ids):
    pairs=[(ids[k],a) for k,a in o['w'].items() if np.max(a)>1e-9]
    order=np.array([k for k,a in pairs]+[0]*4)
    w=np.zeros((len(o['p']),len(order)))
    for i,(_,a) in enumerate(pairs):w[:,i]=a
    ix=np.argsort(-w,axis=1,kind='stable')[:,:4]
    w=np.take_along_axis(w,ix,axis=1).clip(min=0)
    assert (w.sum(1)>1.e-8).all(), 'unweighted points'
    return order[ix].astype('u1'),(w/w.sum(1,keepdims=True)).astype('<f4')

def export(path,who,joints,frames,parents,parts,far,maps,primary,fit=None,mid=None,landmarks=None):
    f,marks=skeleton(joints,frames,parents,parts,who)
    if landmarks:marks.update(landmarks)
    names=list(f);ids={k:i for i,k in enumerate(names)}
    b=bytearray()
    g=dict(asset={'version':'2.0','generator':'Egg dressed character tools'},scene=0,
           scenes=[dict(name=who,nodes=[ids['Root']],extras={'marks':marks})],
           nodes=[],skins=[],materials=[],meshes=[],accessors=[],bufferViews=[],buffers=[])
    if fit:g['scenes'][0]['extras']['fit']=fit
    if mid:g['scenes'][0]['extras']['bodyVersion']=3 if fit and fit.get('studio') else 2
    def push(table,v):
        array=g.setdefault(table,[]);array.append(v);return len(array)-1
    def view(a):
        b.extend(b'\0'*(-len(b)%4))
        raw=a if isinstance(a,bytes) else np.ascontiguousarray(a).tobytes()
        off=len(b);b.extend(raw)
        return push('bufferViews',dict(buffer=0,byteLength=len(raw),byteOffset=off))
    def acc(ar,kind=5126,bounds=False,sparse=False):
        v=np.ascontiguousarray(ar,dtype={5126:'<f4',5123:'<u2',5121:'u1'}[kind])
        a=dict(count=len(ar),componentType=kind,type={1:'SCALAR',2:'VEC2',3:'VEC3',4:'VEC4',16:'MAT4'}[1 if v.ndim==1 else v.shape[1]])
        if bounds:a.update(min=v.min(0).tolist(),max=v.max(0).tolist())
        ix=np.flatnonzero(v.any(1)) if sparse else None
        if sparse and len(ix)<.84*len(v):
            if len(ix):a['sparse']=dict(count=len(ix),indices=dict(bufferView=view(ix.astype('<u2')),componentType=5123),values=dict(bufferView=view(v[ix])))
        else:a['bufferView']=view(v)
        return push('accessors',a)
    for k,v in f.items():
        a=np.linalg.inv(f[parents[k]])@v if k in parents else v
        node=dict(name=k,translation=a[:3,3].tolist(),rotation=quaternion(a[:3,:3]).tolist())
        children=[ids[c] for c,p in parents.items() if p==k]
        if children:node['children']=children
        push('nodes',node)
    ib=acc(np.stack([np.linalg.inv(a).T.ravel() for a in f.values()]))
    push('skins',dict(joints=list(range(len(names))),skeleton=ids['Root'],inverseBindMatrices=ib))
    textures={};materials={}
    def texture(data):
        if data not in textures:
            if data[:4]==b'RIFF':
                g['extensionsUsed']=g['extensionsRequired']=['EXT_texture_webp']
                i=push('images',dict(bufferView=view(data),mimeType='image/webp'))
                tex=dict(extensions={'EXT_texture_webp':{'source':i}})
            else:
                assert data[:2]==b'\xff\xd8'
                tex=dict(source=push('images',dict(bufferView=view(data),mimeType='image/jpeg')))
            textures[data]=push('textures',tex)
        return {'index':textures[data]}
    def material(role):
        if role in materials:return materials[role]
        mt=maps.get(role,{})
        tint={'Teeth':[.78,.72,.63],'Tongue':[.36,.065,.067],'Shoes':[.21,.2,.18],
              'Shirt':([.02,.18,.12] if who=='leo' else [.56,.043,.04]),'Pants':[.039,.046,.062],
              'HairShort':[.05,.025,.02],'HairLong':[.045,.025,.02],'Brow':[.042,.02,.017],'Lash':[.013,.009,.008]}.get(role,[.63,.34,.22] if role!='Eye' else [1,1,1])
        if 'map' in mt:tint=[1,1,1]
        pbr=dict(metallicFactor=0,roughnessFactor=.64,baseColorFactor=tint+[1])
        m=dict(name=role,pbrMetallicRoughness=pbr)
        if role in ('HairLong','HairShort','Lash','Brow'):
            m.update(doubleSided=True,alphaMode='MASK',alphaCutoff=.25 if role in ['Brow','Lash'] else .34)
        if role in ('Shirt','Pants','Shoes','Teeth','Tongue'):m['doubleSided']=True
        if 'map' in mt:pbr['baseColorTexture']=texture(mt['map'])
        if 'rough' in mt:pbr['metallicRoughnessTexture']=texture(mt['rough'])
        if 'normal' in mt:m['normalTexture']=texture(mt['normal'])
        materials[role]=push('materials',m)
        return materials[role]
    for level,objects in [('Near',parts),('Mid',mid or {}),('Far',far)]:
        for role,o in objects.items():
            name=level+'_'+role;p=o['p'];t=o['t']
            assert np.isfinite(p).all() and np.isfinite(o['uv']).all() and len(p)<65536 and t.max()<len(p) and t.min()>=0,name
            weld=np.unique(p.round(7),axis=0,return_inverse=True)[1].ravel() if role not in ('HairLong','HairShort','Lash','Brow') else None
            n=o['n'] if 'n' in o else normals(p,t,weld)
            ji,we=weights(o,ids)
            attrs=dict(POSITION=acc(p,bounds=True),NORMAL=acc(n),TEXCOORD_0=acc(o['uv']),JOINTS_0=acc(ji,5121),WEIGHTS_0=acc(we))
            for channel,values in o.get('gpu',{}).items():
                attrs[channel]=acc(values)
            if level=='Near' and 'strand' in o:
                attrs['_STRAND']=acc(o['strand'])
            prim=dict(attributes=attrs,indices=acc(t.ravel(),5123),material=material(role))
            mesh=dict(name=name,primitives=[prim])
            body=role in ('Shirt','Arms','Pants','CollarSkin','Legs','Shoulders')
            if o.get('d') and (body or level=='Near' and role in ('Head','Neck','Lash','Brow','Teeth','Tongue')):
                targets=[];keys=[];extra={};base_n=normals(p,t,weld)
                for key,delta in o['d'].items():
                    if level!='Near' and not (o.get('correctives') or key.startswith('outfit_')):continue
                    if body and not key.startswith(('body_','outfit_')):continue
                    if role!='Head' and np.max(abs(delta))<1e-7:continue
                    d=delta.copy();d[np.max(abs(d),axis=1)<.000002]=0
                    target={'POSITION':acc(d,bounds=True,sparse=True)}
                    if role=='Head' or body and level=='Near':
                        dn=o.get('poseNormals',{}).get(key)
                        if dn is None:dn=normals(p+d,t,weld)-base_n
                        dn[np.max(abs(dn),axis=1)<.001]=0
                        target['NORMAL']=acc(dn,sparse=True)
                    # The interchange set is the original 52 controls and
                    # 15 visemes. The Egg also reads the supplemental sparse
                    # accessors for individual muscle, fit and pose controls.
                    if key in primary:
                        targets.append(target);keys.append(key)
                    else:extra[key]=target
                if keys:
                    mesh.update(extras={'targetNames':keys},weights=[0.]*len(keys));prim['targets']=targets
                if extra:mesh.setdefault('extras',{})['eggDeformations']=extra
            idx=push('nodes',dict(name=name,mesh=push('meshes',mesh),skin=0))
            g['scenes'][0]['nodes'].append(idx)
    b.extend(b'\0'*(-len(b)%4));g['buffers']=[dict(byteLength=len(b))]
    js=json.dumps(g,separators=(',',':'),allow_nan=False).encode();js+=b' '*(-len(js)%4)
    data=struct.pack('<4sIII4s',b'glTF',2,len(js)+len(b)+28,len(js),b'JSON')+js+struct.pack('<I4s',len(b),b'BIN\0')+b
    Path(path).write_bytes(data)
    return len(data)
