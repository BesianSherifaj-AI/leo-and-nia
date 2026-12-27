"""Exposed lower limbs only, from the CC0 MPFB 2 base and adult targets."""
from pathlib import Path
import gzip, json
import numpy as np
from dress import ramp, border, smooth, Cloth, close, align
from glb import unit, normals
from deform import bell
import geometry

DATA=Path(__file__).resolve().parents[5]/'blender_home/extensions/user_default/mpfb/data'

def source(who):
    # Only retain lower-leg, knee, thigh and foot samples. Do not instantiate
    # a human from the OBJ. The rest of the source body isn't part of this rig.
    male=who=='leo'
    rig=DATA/'rigs/standard'
    bones=json.loads((rig/'rig.game_engine.json').read_text())
    weights=json.loads((rig/'weights.game_engine.json').read_text())['weights']
    joints={bones[k+'_l']['head']['cube_name']:k for k in ('thigh','calf','foot','ball')}
    valid=set(i for k,v in weights.items() if k in ['calf_l','thigh_l','foot_l','ball_l'] for i,w in v if w>0)
    points={};polys=[];markers={};group=None
    with open(DATA/'3dobjs/base.obj') as h:
        i=-1
        for line in h:
            if line.startswith('v '):
                i+=1
                if i in valid or i>=13380:points[i]=[float(a) for a in line.split()[1:]]
            elif line.startswith('g '):group=line.split()[1]
            elif line.startswith('f ') and (group=='body' or group in joints):
                face=[int(s.split('/')[0])-1 for s in line.split()[1:]]
                if group=='body':
                    if all(i in valid and points[i][1]<-.76 for i in face):polys.append(face)
                else:markers.setdefault(joints[group],set()).update(face)
    indices=np.unique(np.concatenate(polys))
    needed=set(indices).union(*markers.values())
    p={i:np.array(points[i]) for i in needed}
    sex='male' if male else 'female'
    strength=.56 if male else .23
    for target,w in [('caucasian-'+sex+'-young',1),('universal-'+sex+'-young-maxmuscle-averageweight',strength),
                     ('universal-'+sex+'-young-averagemuscle-averageweight',1-strength)]:
        with gzip.open(DATA/'targets/macrodetails'/(target+'.target.gz'),'rt') as h:
            for line in h:
                if not line[0].isdigit():continue
                j,*d=line.split();j=int(j)
                if j in p:p[j]+=w*np.array(d,float)
    joint={k:.1*np.mean([p[i] for i in ids],0) for k,ids in markers.items()}
    q=.1*np.stack([p[i] for i in indices])
    return q,[np.searchsorted(indices,f) for f in polys],joint

def subdivide(p,faces):
    # One Catmull-Clark pass keeps the MPFB nail beds, toe webs and ankle loops.
    edges={}; row=[]; mids=[]; centres=[]
    neighbours=[set() for _ in p]
    for k,f in enumerate(faces):
        centres.append(p[f].mean(0))
        ids=[]
        for a,b in zip(f,np.roll(f,-1)):
            e=tuple(sorted((a,b)))
            neighbours[a].add(b);neighbours[b].add(a)
            if e not in edges:edges[e]=len(edges);mids.append([])
            ids.append(edges[e]);mids[ids[-1]].append(k)
        row.append(ids)
    edge=np.array(list(edges))
    centre=np.array(centres)
    out=p.copy();m=p[edge].mean(1)
    per=[[] for _ in p]
    for k,f in enumerate(faces):
        for a in f:per[a].append(k)
    for i,adj in enumerate(neighbours):
        n=len(adj)
        if n==len(per[i]):out[i]=p[i]+(centre[per[i]].mean(0)+p[list(adj)].mean(0)-2*p[i])/n
    for i,incident in enumerate(mids):
        if len(incident)==2:m[i]=.5*(m[i]+centre[incident].mean(0))
    t=[]
    for k,(f,ids) in enumerate(zip(faces,row)):
        c=len(p)+len(m)+k
        for i,v in enumerate(f):
            a,b=len(p)+ids[i],len(p)+ids[i-1]
            t.extend([(v,a,c),(v,c,b)])
    return np.vstack((out,m,centre)),np.array(t)

def leg(who,J):
    male=who=='leo'
    p,quads,src=source(who)
    y=p[:,1].copy()
    r=[src[k] for k in ('foot','calf','thigh')]
    j=[J[k+'_l'] for k in ('foot','calf','thigh')]
    for ax in (0,2):
        axis=np.interp(y,[v[1] for v in r],[v[ax] for v in r])
        scale=np.interp(y,[r[0][1],r[1][1],r[2][1]],[1.01 if male else 1,1.04,1.0])
        p[:,ax]=(p[:,ax]-axis)*scale+np.interp(y,[v[1] for v in r],[v[ax] for v in j])
    p[:,1]=np.interp(y,[y.min()]+[v[1] for v in r],[0,.104,.507,.91])
    keep=[f for f in quads if p[f,1].mean()<.689]
    ids=np.unique(np.concatenate(keep))
    p,t=subdivide(p[ids],[np.searchsorted(ids,f) for f in keep])
    x,y,z=p.T
    # Foot length and forefoot splay are independent of the fitted shin.
    foot=ramp(y,.153,.065)
    z+=foot*(z-j[0][2])*((.264 if male else .245)/np.ptp(z[y<.09])-1)
    y-=y.min()*foot
    # Flat plantar contact under the heel and first/second metatarsal.
    y-=.0022*ramp(y,.011,.001)*ramp(y,0,.007)
    y[:]=np.maximum(y,0)
    dx=x-.103;dz=z-j[1][2]
    # Patella, the medial teardrop, tibial crest and offset gastrocnemius heads.
    front=ramp(dz,-.005,.038);rear=ramp(dz,.005,-.039)
    strength=1 if male else .75
    z+=front*strength*(.007*bell(y-.507,.026)*bell(dx,.024)
          -.0041*bell(y-.477,.010)*bell(dx,.036)+.0022*bell(y-.454,.017)*bell(dx,.017)
          +.0026*bell(y-.583,.044)*bell(dx+.028,.021)+.0022*bell(y-.351,.098)*bell(dx+.004,.011))
    z-=rear*strength*(.0054*bell(y-.36-.44*dx,.068)*bell(abs(dx)-.021,.024)
          -.0026*bell(y-.493,.021)+.0021*bell(y-.219,.065)*bell(dx,.011))
    x+=strength*dx*(.064*bell(y-.362-.48*dx,.071)+.038*bell(y-.576,.064)-.041*bell(y-.482,.021))
    x+=.064*dx*bell(y-.157,.068)
    x+=.0031*np.sign(dx)*bell(y-.095+.29*dx,.014)*bell(abs(dx)-.031,.015)
    # Lengthen the metatarsal pad and shorten the free digits. The tip and
    # heel remain fixed, so the measured standing footprint is unchanged.
    tip=z[y<.09].max()
    pad=ramp(z,tip-.155,tip-.062)*ramp(z,tip,tip-.062)*foot
    z+=.014*pad
    x+=.054*dx*pad
    y+=.0038*pad*ramp(y,.006,.031)
    # Give the toe roots a higher web and flatter distal pads. The ball
    # carries the weight, tapering to the shorter lateral digits.
    distal=ramp(z,tip-.102,tip-.036)*foot
    x-=.089*dx*distal
    y*=1-.259*distal
    z+=.010*distal*ramp(z,tip-.006,tip-.039)
    # Raised toe extensor cords converge at the ankle.
    for i in range(4):
        z0=z-j[0][2]
        y+=.0015*bell(dx-(-.027+.017*i)*(.32+4*z0),.004)*bell(z0-.093,.043)*ramp(y,.02,.049)
    # Flatten the weight-bearing pads and keep the outer toes off the floor
    # by less than a millimetre in a planted stance.
    y-=ramp(z-j[0][2],.102,.142)*ramp(y,.042,.008)*np.minimum(.007,y*.94)
    o=dict(p=p,t=t)
    loops=border(o)
    assert len(loops)==1,[(len(v),p[v].mean(0)) for v in loops]
    edge=loops[0]
    p[edge]=smooth(p[edge],2)
    y[edge]=.693
    y-=ramp(y,.531,.693)*(.039 if male else .026)
    # Keep the lower quadriceps full above the patella, with a slight
    # medial drop. Avoid exaggerating the lateral calf in a straight stance.
    x+=dx*(.055*bell(y-.59,.078)-.056*bell(y-.348,.08)+.055*bell(y-.176,.066))
    z+=front*.0028*bell(y-.527,.014)*bell(dx,.033)
    bend=ramp(y,.447,.567)
    soft=.42*ramp(abs(y-.507),.031,.102)*ramp(y,.125,.244)
    boot=ramp(y,.157,.067)
    toe=boot*ramp(z,J['ball_l'][2]-.042,J['ball_l'][2]+.036)
    o.update(w={'thigh_l':bend*(1-soft),'soft_thigh_l':bend*soft,
                'calf_l':(1-bend)*(1-soft)*(1-boot),'soft_calf_l':(1-bend)*soft*(1-boot),
                'foot_l':boot-toe,'ball_l':toe},d={},uv=np.c_[x+z*.42,y+.41*z]*3.5)
    return geometry.simplify(o,6530,weld=True)

if __name__=='__main__':
    from boundary import bindings
    for who in ['leo','nia']:
        o=leg(who,bindings(who)[1])
        p=o['p']
        print(who,len(o['t']),len(border(o)[0]),p.min(0),p.max(0))
        for y in (.025,.1,.23,.35,.50,.61,.693):
            q=p[abs(p[:,1]-y)<.014]
            if len(q):print(y,np.round(np.ptp(q,axis=0),3),q.mean(0).round(3))
