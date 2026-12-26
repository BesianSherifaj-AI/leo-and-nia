"""Read the dressed MPFB stand-ins without regenerating any hidden anatomy."""
from pathlib import Path
import struct, json, hashlib, lzma
import numpy as np

DRAFT = {'leo':'6ea0d98193cb61d84812b6cdfe6be43e3fe20307a74e2c5f62b15ccb1509f3a2', 'nia':'84bfe802077c29b64262111ab1847c04f5d22acdeb379acaa0a61b19dde04173'}
DT={5121:'u1',5123:'<u2',5125:'<u4',5126:'<f4'}
DIM={'VEC2':2,'VEC3':3,'VEC4':4,'SCALAR':1,'MAT4':16}
def readglb(path):
    raw=path if isinstance(path,bytes) else Path(path).read_bytes()
    magic,ver,size,ln,tag=struct.unpack_from('<4sIIII',raw)
    assert magic==b'glTF' and ver==2 and len(raw)==size and tag==0x4e4f534a
    g=json.loads(raw[20:20+ln])
    buf=memoryview(raw)[28+ln:]
    def read(v,n,kind,count):
        off=g['bufferViews'][v['bufferView']].get('byteOffset',0)+v.get('byteOffset',0)
        return np.frombuffer(buf,dtype=DT[kind],count=n*count,offset=off).reshape(count,n)
    def get(i):
        a=g['accessors'][i]; n=DIM[a['type']]; kind=a['componentType']; count=a['count']
        ar=read(a,n,kind,count).copy() if 'bufferView' in a else np.zeros((count,n),DT[kind])
        if 'sparse' in a:
            s=a['sparse']; ix=s['indices']
            ar[read(ix,1,ix['componentType'],s['count']).ravel()]=read(s['values'],n,kind,s['count'])
        return ar
    return g,get,buf

def merge(objs):
    lengths=[len(o['p']) for o in objs]
    res={k:np.concatenate([o[k] for o in objs]) for k in ('p','uv')}
    res['t']=np.concatenate([o['t']+i for o,i in zip(objs,np.cumsum([0]+lengths[:-1]))])
    for k in ('w','d'):
        res[k]={key:np.concatenate([o[k].get(key,np.zeros_like(o['p'] if k=='d' else o['p'][:,0])) for o in objs]) for key in sorted(set().union(*(o[k] for o in objs)))}
    return res

def load(who):
    raw=lzma.decompress(Path(__file__).with_name('draft-'+who+'.glb.xz').read_bytes())
    assert hashlib.sha256(raw).hexdigest()==DRAFT[who], 'Unexpected draft '+who
    g,get,_=readglb(raw); nodes=g['nodes']; sk=g['skins'][0]
    names=[nodes[i]['name'] for i in sk['joints']]
    frames=np.linalg.inv(get(sk['inverseBindMatrices']).reshape(-1,4,4).transpose(0,2,1).astype(float))
    frames=dict(zip(names,frames)); parents={nodes[i]['name']:n['name'] for n in nodes for i in n.get('children',[]) if n['name'] in names}
    parts={}; eyes=[]
    for m in g['meshes']:
        morph=m.get('extras',{}).get('targetNames',[])
        for prim in m['primitives']:
            a=prim['attributes']; mat=g['materials'][prim['material']]['name']
            role={'skin':('Arms' if m['name']=='Body' else 'Head'),'hair':'HairShort'}.get(mat,mat.title())
            ids=get(a['JOINTS_0']); wt=get(a['WEIGHTS_0'])
            o=dict(p=get(a['POSITION']).astype(float),uv=get(a['TEXCOORD_0']).astype(float),t=get(prim['indices']).reshape(-1,3).astype(int),
                   w={names[i]:np.sum(wt*(ids==i),axis=1).astype(float) for i in np.unique(ids)},
                   d={k:get(t['POSITION']).astype(float) for k,t in zip(morph,prim.get('targets',[]))})
            if role in ('Eye','Iris','Pupil'):eyes.append(o)
            else:parts[role]=o
    parts['Eye']=merge(eyes)
    return parts,frames,parents

def fit(who):
    parts,frames,parents=load(who)
    src={k:v[:3,3].copy() for k,v in frames.items()}; J={k:v.copy() for k,v in src.items()}
    headY=1.600-src['eye_l'][1]
    def centre(p):
        x,y,z=p.T
        dy=np.interp(y,[-.012,src['foot_l'][1],src['calf_l'][1],src['thigh_l'][1],src['upperarm_l'][1],1.48,1.75],[.012,.104-src['foot_l'][1],.507-src['calf_l'][1],.91-src['thigh_l'][1],1.387-src['upperarm_l'][1],headY,headY])
        width=np.interp(y,[.5,.92,1.2,1.38,1.47],[1,.103/src['thigh_l'][0],1,.196/src['upperarm_l'][0],1])
        return np.stack([x*(1+.48*(width-1)),y+dy,z],axis=-1)
    for k,v in src.items():
        J[k]=centre(v)
        if k in ['head','eye_l','eye_r']:J[k]=v+[0,headY,0]
    J['Root']=np.zeros(3)
    J['pelvis'][1]=.91
    for s,sign in [('l',1),('r',-1)]:
        a,b,c,h,e,w,m=[k+'_'+s for k in ['thigh','calf','foot','upperarm','lowerarm','hand','middle_01']]
        for k,y in [(a,.91),(b,.507),(c,.104)]:
            J[k]=np.array([sign*.103,y,src[a][2]])
        J[b][2]+=.006
        J['ball_'+s]=src['ball_'+s]+J[c]-src[c]
        J['ball_'+s][1]=.044
        J[h]=np.array([sign*.196,1.387,src[h][2]])
        def direction(x,y):
            d=src[y]-src[x];return d/np.linalg.norm(d)
        J[e]=J[h]+direction(h,e)*.280
        J[w]=J[e]+direction(e,w)*(.292-.5*np.linalg.norm(src[m]-src[w]))
        for k in J:
            if k.endswith('_'+s) and k.split('_')[0] in ['thumb','index','middle','ring','pinky']:
                J[k]=src[k]+J[w]-src[w]
        for k,u,v in [('soft_upperarm',h,e),('soft_thigh',a,b),('soft_calf',b,c)]:
            J[k+'_'+s]=src[k+'_'+s]+.6*(J[u]-src[u])+.4*(J[v]-src[v])
        for u,v in [(h,e),(e,w)]:
            name=u.split('_')[0]+'_twist_'+s
            J[name]=(J[u]+J[v])*.5; parents[name]=u
    for role,o in parts.items():
        p=o['p']; q=centre(p)
        if role in ('Head','Eye','Lash','Teeth','Tongue','HairShort'):
            q[p[:,1]>=1.475]=p[p[:,1]>=1.475]+[0,headY,0]
        if role in ('Pants','Shoes'):
            for s,sign in [('l',1),('r',-1)]:
                ids=p[:,0]*sign>0; y=p[ids,1]; v=p[ids]
                keys=[k+'_'+s for k in ('foot','calf','thigh')]
                for ax in (0,2):
                    q[ids,ax]=v[:,ax]+np.interp(y,[src[k][1] for k in keys],[J[k][ax]-src[k][ax] for k in keys])*np.clip((1.025-y)/.18,0,1)
            if role=='Shoes':
                q[:,1]=(p[:,1]-p[:,1].min())*1.10
        if role in ('Arms','Shirt'):
            # Map the arm by length along the rest segments, blending at the shoulder.
            for s,sign in [('l',1),('r',-1)]:
                ids=p[:,0]*sign>0; v=p[ids]; h,e,w=[k+'_'+s for k in ['upperarm','lowerarm','hand']]
                a=src[e]-src[h]; b=src[w]-src[e]
                u=np.clip((v-src[h])@a/(a@a),0,1)[:,None]; t=np.clip((v-src[e])@b/(b@b),0,1)[:,None]
                arm=v+J[h]-src[h]+u*(J[e]-src[e]-J[h]+src[h])+t*(J[w]-src[w]-J[e]+src[e])
                f=np.clip((abs(v[:,0])-.085)/.11,0,1)[:,None];f=f*f*(3-2*f)
                q[ids]+=f*(arm-q[ids])
        o['p']=q
    return parts,J,frames,parents
