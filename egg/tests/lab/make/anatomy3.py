"""Fit the archived hierarchy to the selected, already clothed Studio surface."""
from pathlib import Path
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial.transform import Rotation
from rig import readglb
from glb import unit
from boundary import SHARE

HERE=Path(__file__).resolve().parent
DIGITS=('pinky','ring','middle','index','thumb')
SIDES=(('_l',1),('_r',-1))

def capture(path,who):
    # Keep a compact transfer reference. Never use the previous result as input.
    g,get,_=readglb(path)
    if g['scenes'][0]['extras']['fit'].get('studio'):raise ValueError('Expected pre-Studio weights')
    skin=g['skins'][0]; nodes=g['nodes']
    names=[nodes[i]['name'] for i in skin['joints']]
    frames=np.linalg.inv(get(skin['inverseBindMatrices']).reshape(-1,4,4).transpose(0,2,1).astype(float))
    parent={nodes[i]['name']:node['name'] for node in nodes for i in node.get('children',[])}
    parts=[m['primitives'][0]['attributes'] for m in g['meshes'] if m['name'] in
           ['Near_Arms','Near_Shoulders','Near_Legs','Near_Shirt','Near_Pants']]
    def cat(k):return np.vstack([get(o[k]) for o in parts])
    np.savez_compressed(HERE/f'transfer-{who}.npz',names=names,parents=[parent.get(k,'') for k in names],
            frames=frames,p=cat('POSITION'),idx=cat('JOINTS_0'),w=cat('WEIGHTS_0'))

def rotation(a,b):
    v=np.cross(unit(a),unit(b))
    return Rotation.from_rotvec(unit(v)*np.arccos(np.clip(unit(a)@unit(b),-1,1))).as_matrix()

def centre(q):
    return .5*(np.quantile(q,.015,axis=0)+np.quantile(q,.985,axis=0))

def fingers(d,s,sign,J):
    p=d['p'];t=d['t'];w=J['hand'+s]
    hand=(sign*p[:,0]>0)&(d['arm']>.85)
    def isolate(y):
        sel=hand&(p[:,1]<y)
        f=t[sel[t].all(1)]
        ids,tri=np.unique(f,return_inverse=True);tri=tri.reshape(-1,3)
        adj=coo_matrix((np.ones(f.size),(tri.ravel(),np.roll(tri,1,1).ravel())),shape=(len(ids),)*2)
        _,labels=connected_components(adj,directed=False)
        groups=[ids[labels==i] for i,n in enumerate(np.bincount(labels)) if n>40]
        return sorted(groups,key=lambda j:p[j,2].mean())
    for depth in [.118,.123,.127,.131,.135,.112]:
        digits=isolate(w[1]-depth)
        if len(digits)==4:break
    if len(digits)!=4:raise ValueError(('Cannot separate fingers',s,len(digits)))
    for depth in [.073,.077,.068,.080,.064,.084]:
        thumb=isolate(w[1]-depth)
        if len(thumb)==2:break
    if len(thumb)!=2:raise ValueError(('Cannot separate thumb',s))
    digits.append(thumb[-1])
    tips={};labels={}
    for k,ids in zip(DIGITS,digits):
        q=p[ids];idx=q[:,1].argsort()
        bottom=centre(q[idx[:30]]);top=centre(q[idx[-60:]])
        if k=='thumb':
            # CMC, MCP and IP lie on a curve leading to the pad.
            ray=unit(bottom-w)
            base=w+ray*.029+np.array([-.004*sign,0,0])
            chain=[base,.44*base+.56*top,top*.79+bottom*.21]
        else:
            lift={'pinky':.090,'ring':.087,'middle':.085,'index':.082}[k]
            base=top.copy();base[1]=w[1]-lift
            base[0]=top[0]+sign*.001
            base[2]+=(top[2]-w[2]-.032)*.052
            chain=[base]
            for frac in [.465,.760]:
                y=base[1]+(bottom[1]-base[1])*frac
                row=q[abs(q[:,1]-y)<.0037]
                point=centre(row) if len(row)>6 else top.copy()
                point[1]=y
                chain.append(point)
        for i,v in enumerate(chain,1):J[f'{k}_{i:02d}'+s]=v
        tips[k+s]=bottom
        labels[k]=ids
    return tips,labels

def fit(who,d):
    ref=dict(np.load(HERE/f'transfer-{who}.npz',allow_pickle=False))
    names=ref['names'].tolist()
    parents={k:v for k,v in zip(names,ref['parents'].tolist()) if v}
    frames=dict(zip(names,ref['frames'].copy()))
    old={k:v[:3,3].copy() for k,v in frames.items()}
    J={k:v.copy() for k,v in old.items()}
    # Recover the portrait affine transform from the shared 48-point contract.
    neck=np.load(SHARE/f'neck-{who}.npz',allow_pickle=False)['p'].astype(float)
    r=d['R'];scale=np.linalg.norm(r-r.mean(0))/np.linalg.norm(neck-neck.mean(0))
    offset=r.mean(0)-scale*neck.mean(0)
    assert np.max(abs(scale*neck+offset-r))<1e-5
    fit=dict(studio=True,headScale=1,headDrop=0,portraitScale=scale,portraitOffset=offset.tolist())
    p=d['p'];x,y,z=p.T;arm=d['arm'];male=who=='leo'
    h=float(d['h']);S,E,W=d['j']
    def armour(q,side,depth=.008):
        return p[(x*side>0)&(arm>.80)&(abs(y-q)<depth)]
    def leg(q,side,depth=.009):
        return p[(x*side>0)&(arm<.1)&(abs(y-q)<depth)]
    hip=.521*h
    chest=S[1]-.183
    J['pelvis']=np.array([-.024,hip,.002])
    for i,f in enumerate([.28,.53,1.],1):
        J['spine_%02d'%i]=np.array([-.024+.012*f,hip+(chest-hip)*f,-.012-.013*f])
    for k,v in old.items():
        if k=='head' or k.startswith(('hair_','eye_')):J[k]=v*scale+offset
    J['neck_01']=r.mean(0)-[0,.014,.006]
    J['soft_belly']=J['pelvis']+[0,.136,.084]
    tips={};digits={}
    for s,sign in SIDES:
        # Team 40 supplies the anatomical left arm. Locate the mirrored arm
        # from its cross sections, retaining the weight shift in the sculpt.
        sy=S[1]-(.008 if sign<0 else 0)
        shoulder=np.array([S[0] if sign>0 else -S[0]-.024,sy,S[2]])
        J['clavicle'+s]=np.array([-.012+sign*.023,sy+.009,.024])
        J['upperarm'+s]=shoulder
        for name,q in [('lowerarm',E),('hand',W)]:
            level=q[1]-(.008 if sign<0 else 0)
            c=centre(armour(level,sign));c[1]=level
            c[2]=q[2]*.65+c[2]*.35
            J[name+s]=c
        # Preserve the individual carrying angle without putting abduction
        # into the hinge normal used by the two-link IK.
        J['lowerarm'+s][0]=.58*J['lowerarm'+s][0]+.42*(shoulder[0]+J['hand'+s][0])*.5
        J['lowerarm'+s][2]-=.009
        ends,digits[s]=fingers(d,s,sign,J);tips.update(ends)
        J['thigh'+s]=J['pelvis']+np.array([sign*(.092 if male else .089),-.004*sign,-.005])
        for key,level in [('calf',.277*h),('foot',.050*h)]:
            q=centre(leg(level,sign));q[1]=level
            q[2]+=.005 if key=='calf' else -.003
            J[key+s]=q
        low=leg(.023,sign,.023)
        ball=centre(low[low[:,2]>low[:,2].max()-.080])
        ball[1]=.033;ball[2]=low[:,2].max()-.064
        J['ball'+s]=ball
        for key,tip in [('upperarm','lowerarm'),('lowerarm','hand'),('hand','middle_01')]:
            a=key+s;b=tip+s
            frames[a][:3,:3]=rotation(old[b]-old[a],J[b]-J[a])@frames[a][:3,:3]
            if key!='hand':
                helper=key+'_twist'+s
                J[helper]=(J[a]+J[b])*.5
                frames[helper][:3,:3]=frames[a][:3,:3]
        for k in DIGITS:
            for i in (1,2,3):
                name=f'{k}_{i:02d}'+s
                end=J[f'{k}_{i+1:02d}'+s] if i<3 else tips[k+s]
                frames[name][:3,:3]=rotation(frames[name][:3,1],end-J[name])@frames[name][:3,:3]
        for helper,key in [('shoulder','upperarm'),('elbow','lowerarm'),('wrist','hand'),('hip','thigh'),('knee','calf')]:
            name='hinge_'+helper+s
            J[name]=J[key+s].copy()
            frames[name][:3,:3]=frames[parents[name]][:3,:3]
        for a,b in [('upperarm','lowerarm'),('thigh','calf'),('calf','foot')]:
            J['soft_'+a+s]=.54*J[a+s]+.46*J[b+s]
        J['soft_glute'+s]=J['thigh'+s]+[0,.005,-.058]
        J['soft_chest'+s]=J['spine_03']+[sign*.073,.042,.109]
    fit['pivot']=J['head'].tolist()
    marks={k[:-2]+'Tip'+k[-2:]:(frames[k[:-2]+'_03'+k[-2:]][:3,:3].T@(v-J[k[:-2]+'_03'+k[-2:]])).tolist() for k,v in tips.items()}
    return J,frames,parents,fit,marks,ref,digits
