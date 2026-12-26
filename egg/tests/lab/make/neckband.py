"""Fit the turned neckband and yoke to the joined portrait in its bind frame."""
from pathlib import Path
import numpy as np
from scipy.ndimage import gaussian_filter1d
from scipy.spatial import cKDTree
from scipy.sparse import coo_matrix
from scipy.sparse.linalg import splu
from rig import readglb
from dress import ramp
from glb import unit

HEADS=Path(__file__).resolve().parents[3]/'web/models'
CUTS=('casual','sporty','evening')
PROFILE=((0,0),(0,.0025),(.0017,.00265),(.0148,.00255),(.0167,.00212),(.018,.0011))


def surface(who):
    g,get,_=readglb(HEADS/('head-'+who+'.glb'))
    m=next(a for a in g['meshes'] if a['name']=='Near_Neck')
    prim=m['primitives'][0]
    attr=prim['attributes']
    p=get(attr['POSITION']).astype(float)
    t=get(prim['indices']).reshape(-1,3)
    names=[g['nodes'][k]['name'] for k in g['skins'][0]['joints']]
    ids=get(attr['JOINTS_0'])
    w=np.zeros((len(p),len(names)))
    np.add.at(w,(np.arange(len(p))[:,None],ids),get(attr['WEIGHTS_0']))
    d={k:get(v['POSITION']) for k,v in m['extras']['eggDeformations'].items()}
    return p,t,dict(zip(names,w.T)),d


def lift(q,n,p,t):
    # Intersection along the outward fabric normal. The largest root
    # includes the outer lip of the portrait's folded chest extension.
    a,b,c=p[t].transpose(1,0,2)
    e=b-a;f=c-a
    def dot(u,v):return np.einsum('...i,...i->...',u,v)
    depth=np.zeros(len(q))-.5
    for i in range(0,len(q),96):
        v=n[i:i+96,None]
        r=q[i:i+96,None]-a
        h=np.cross(v,f)
        k=np.cross(r,e)
        den=dot(h,e)
        inv=np.divide(1.,den,out=np.zeros_like(den),where=abs(den)>1.e-11)
        u=dot(r,h)*inv
        s=dot(k,v)*inv
        ok=(u>=-1.e-6)&(s>=-1.e-6)&(u+s<=1.000001)&(inv!=0)
        depth[i:i+96]=np.where(ok,dot(k,f)*inv,-.5).max(1)
    return depth


def band(who,cut,p,t):
    # Use angular samples rather than equal vertex numbers on two
    # differently cut necks. The highest point is just behind the ear.
    phi=np.arange(50)*(2*np.pi/50)
    a,b=np.sin(phi),np.cos(phi)
    front=ramp(b,-.04,1)
    leo=who=='leo'
    down=.37+.53*front
    if not leo:down+=.037*(1-front)
    if not leo and cut=='sporty':
        # This yoke turns flat above the clavicle before dropping.
        down-=.49*np.exp(-((b-.50)/.256)**2)
    outward=np.sqrt(1-down**2)
    tangent=np.column_stack((a*outward,-down,b*outward))
    normal=np.column_stack((a*down,outward,b*down))
    y0=1.431 if leo else 1.406
    if cut=='sporty':y0+=.006 if leo else .022
    if cut=='evening':y0+=-.006 if leo else .014
    radius=(.077 if leo else .075)-.022*np.minimum(b,0)**2
    radius+=front*((.060 if leo else .072)-radius)
    if not leo and cut!='casual':
        radius-=front*.022+(.005 if cut=='sporty' else 0)*(1-front)
        y0+=.008
    rise=1.464+.009*np.maximum(-b,0)
    y=rise+(y0-rise)*np.maximum(b,0)**1.7
    origin=np.column_stack((a*radius,y,.019+b*radius))
    # Fit one tangent per rib so the tape has a constant developed width.
    # Fit both edges before easing around the throat's angular samples.
    def blur(x,w):return gaussian_filter1d(x,w,axis=0,mode='wrap')
    surface_depth=lift(origin,normal,p,t)
    end_depth=lift(origin+.018*tangent,normal,p,t)
    mid_depth=lift(origin+.009*tangent,normal,p,t)
    level=surface_depth.clip(-.010,.022)
    slope=(end_depth.clip(-.012,.03)-level).clip(-.004,.009)
    slope=np.where(end_depth<-.04,np.maximum(0,mid_depth-level),slope)
    slope=blur(slope,1.3)
    tangent=unit(tangent+normal*(slope/.018)[:,None])
    normal=unit(np.cross(np.column_stack((-b,np.zeros_like(b),a)),tangent))
    # The opening is a smooth curve even if the neck has a faceted lip.
    top=origin+normal*(blur(level,1.05)+.0047)[:,None]
    for _ in range(2):
        gap=np.stack([lift(top+d*tangent,normal,p,t) for d in (0,.006,.012,.018)])
        push=np.maximum(gap.max(0)+.0037,0)
        top+=normal*(.58*push+.54*blur(push,1))[:,None]
    # Ease the binding over the two clavicle ridges of the high sport cut.
    if not leo and cut=='sporty':
        top[:,1]-=.0004*np.exp(-((b-.51)/.21)**2)
    if leo and cut=='evening':
        top+=normal*(.0023*np.exp(-(a/.36)**2)*front)[:,None]
        # Follow the steeper front instead of lifting the turned edge.
        dip=.00155*np.exp(-(top[:,0]/.023)**2)*front
        top[:,2]-=dip
        tangent[:,2]+=dip/.018
        tangent=unit(tangent)
        normal=unit(normal-tangent*(normal*tangent).sum(1,keepdims=True))
    ring=[]
    for run,thickness in PROFILE:
        row=top+run*tangent+normal*thickness
        ring.append(np.vstack((row,row[:1])))
    return np.array(ring),normal


def web(o):
    """The cloth as one net: seam copies share a node, edges join neighbours."""
    knot=np.unique(o['p'].round(6),axis=0,return_inverse=True)[1].ravel()
    e=knot[o['t'][:,[[0,1],[1,2],[2,0]]].reshape(-1,2)]
    e=np.unique(np.sort(e,axis=1),axis=0)
    return knot,e[e[:,0]!=e[:,1]]


def spread(push,net,rounds=9):
    # One point alone that is moved clear of the skin turns the cloth over
    # itself. Let its neighbours come along, never by less than they need.
    knot,(a,b)=net[0],net[1].T
    need=np.zeros(knot.max()+1)
    np.maximum.at(need,knot,push)
    count=np.maximum(np.bincount(a,minlength=len(need))+np.bincount(b,minlength=len(need)),1)
    move=need
    for _ in range(rounds):
        around=np.bincount(a,move[b],len(need))+np.bincount(b,move[a],len(need))
        move=np.maximum(need,around/count)
    return move[knot]


def lay(q,rows,target,net,reach=.19):
    """Carry the yoke along when the neckline moves, fading out over the shoulder."""
    knot,(a,b)=net[0],net[1].T
    count=knot.max()+1
    at=np.zeros((count,3))
    at[knot]=q
    move=np.zeros((count,3))
    move[knot[rows]]=target-q[rows]
    held=np.ones(count,bool)
    held[cKDTree(at[knot[rows[-1]]]).query(at)[0]<reach]=False
    held|=at[:,1]<1.30
    held[knot[rows]]=True
    stiff=1/np.maximum(np.linalg.norm(at[a]-at[b],axis=1),.002)
    link=coo_matrix((np.r_[stiff,stiff],(np.r_[a,b],np.r_[b,a])),(count,count)).tocsr()
    free=np.flatnonzero(~held)
    pull=link[free]
    system=coo_matrix((np.asarray(link.sum(1)).ravel()[free],(np.arange(len(free)),)*2)).tocsc()-pull[:,free].tocsc()
    move[free]=splu(system).solve(pull[:,held]@move[held])
    # The first courses under the tape were drafted for a tighter neck.
    # Space them evenly, less and less towards the shoulder.
    now=at+move
    ease=.6*ramp(cKDTree(now[knot[rows[-1]]]).query(now)[0],.075,.022)
    ease[held]=0
    near=np.flatnonzero(ease)
    flat=coo_matrix((np.ones(2*len(a)),(np.r_[a,b],np.r_[b,a])),(count,count)).tocsr()
    sides=np.asarray(flat.sum(1)).ravel()[near,None]
    for _ in range(24):
        now[near]+=ease[near,None]*(flat[near]@now/sides-now[near])
    return (now-at)[knot]


def fit(who,shirt,patch):
    p,t,w,d=surface(who)
    net=web(shirt)
    q=shirt['p']
    uv=shirt['uv']
    ids=np.flatnonzero((abs(uv[:,1]-.995)<.0001)&(q[:,1]>1.3))
    assert len(ids)==51
    rows=np.arange(ids[0],ids[0]+7*51).reshape(7,51)
    assert np.allclose(uv[rows[:,0],1],[.995,.973,.962,.910,.898,.887,.727],atol=.0001)
    # Resample the neck weights around the new binding. Keep the same
    # distribution through the thickness so turning does not shear a rib.
    ref,norm=band(who,'casual',p,t)
    dist,idx=cKDTree(p).query(ref[0],5)
    coeff=1/(.002+dist)**2
    coeff/=coeff.sum(1,keepdims=True)
    def sample(field):return np.einsum('ij,ij...->i...',coeff,field[idx])
    for kind,source in [('w',w),('d',{k:v for k,v in d.items() if k.startswith('body_')})]:
        for k in set(source)|set(shirt[kind])|set(patch[kind]):
            a=source.get(k)
            shape=() if kind=='w' else (3,)
            values=sample(a) if a is not None else np.zeros((51,)+shape)
            if k.startswith('outfit_'):continue
            if k in shirt[kind] or np.any(values):
                if k not in shirt[kind]:shirt[kind][k]=np.zeros((len(q),)+shape)
                shirt[kind][k][rows]=values
            if k in patch[kind] or np.any(values):
                if k not in patch[kind]:patch[kind][k]=np.zeros((150,)+shape)
                patch[kind][k][100:]=values[:-1]
    start=rows[-1,-1]+1
    count=np.sum(abs(uv[:,1]-.71918)<.00001)
    # The two transition rings and the yoke have the same point count.
    span=np.arange(start,start+3*count).reshape(3,count)
    assert np.allclose(uv[span[:,0],1],[.71918,.71136,.704],atol=.00001)
    original=q.copy()
    for cut in CUTS:
        name='outfit_'+cut
        body=p+d.get(name,0)
        ring,_=band(who,cut,body,t) if cut!='casual' else (ref,norm)
        result=original+shirt['d'].get(name,0)
        target=ring[[0,1,2,3,4,5,5]]
        result+=lay(result,rows,target,net)
        result[rows]=target
        x,y,z=result.T.copy()
        u=abs(x)
        # The upper chest below the join may be wider than the neck.
        mask=(y>1.30)&(y<1.46)&(u<.153)&(z>.018)
        mask[rows]=False
        vec=unit(np.column_stack((x,np.zeros(len(q)),z-.017)))
        push=np.zeros(len(q))
        push[mask]=np.maximum(0,lift(result[mask],vec[mask],body,t)+.007)
        push=spread(push,net)
        push[rows]=0
        result+=vec*push[:,None]
        if cut=='casual':
            q[:]=result
            patch['p'][100:]=ring[0,:-1]
        else:
            shirt['d'][name]=result-q
            patch['d'][name][100:]=ring[0,:-1]-patch['p'][100:]
    support(shirt,p,t,w,d,rows,span,net)
    # The sleeve raises the shoulder end of the tape under tension.
    # Keep the throat and centre front independent of the two sleeves.
    x,y,z=q.T
    rim=ramp(uv[:,1],.914,.959)
    for sign,side in [(1,'l'),(-1,'r')]:
        shoulder=ramp(x*sign,.035,.076)*ramp(x*sign,.146,.096)*ramp(y,1.404,1.452)
        contact=shoulder*np.exp(-((z-.012)/.050)**2)
        # The outer course moves with the sleeve. The inner course
        # turns against the neck instead of being pulled straight up.
        roll=.87+.98*np.exp(-((z-.014)/.011)**2) if who=='nia' else 0
        for action,height in [('lift',.0047),('reach',.0029),('dimple',.0067)]:
            key='body_'+action+'_'+side
            delta=shirt['d'][key]
            draw=height*roll
            if action=='dimple':
                draw=.00175 if who=='leo' else .00050+.0062*ramp(z,.014,.032)
            delta[:,1]+=(height-rim*draw)*contact
            patch['d'].setdefault(key,np.zeros_like(patch['p']))[100:]=delta[rows[0,:50]]
    # Only the archived separate head needs this transition strip.
    patch['p'][50:100]=(patch['p'][:50]+patch['p'][100:])*.5
    for cut in CUTS[1:]:
        a=patch['d']['outfit_'+cut]
        a[50:100]=.5*a[100:]


def support(o,p,t,w,d,rows,span,net):
    # Cloth touching the throat travels with the closest skin. Fade to
    # free cloth on the shoulder and chest, where the two separate.
    q=o['p']
    dist,idx=cKDTree(p).query(q,4)
    coeff=1/(.002+dist)**2
    coeff/=coeff.sum(1,keepdims=True)
    blend=ramp(dist[:,0],.043,.008)*ramp(q[:,1],1.317,1.367)
    blend[rows[0]]=0
    for kind,source in [('w',w),('d',d)]:
        for k,a in o[kind].items():
            if k.startswith('outfit_'):continue
            r=blend if kind=='w' else blend[:,None]
            sample=np.einsum('ij,ij...->i...',coeff,source[k][idx]) if k in source else 0
            a+=r*(sample-a)

    # Clear the edge of the portrait under the yoke, including the back
    # of the neck. Identical coordinates on either UV island move together.
    base=q.copy()
    for name in CUTS:
        key='outfit_'+name
        src=p+d.get(key,0)
        v=base+o['d'].get(key,0)
        x,y,z=v.T
        front=ramp(z,.021,.080)
        active=(y>1.32)&(abs(x)<.158)
        active[rows]=False
        n=unit(np.column_stack((x,.042+.095*ramp(y,1.404,1.466),z-.021)))
        n[:,1]*=1-.6*front
        n=unit(n)
        push=np.zeros(len(q))
        push[active]=np.maximum(lift(v[active],n[active],src,t)+.009,0)
        push=spread(push,net)
        push[rows]=0
        v+=n*push[:,None]
        # Round the flanks of the binding, leaving the front course flat.
        ease=ramp(abs(x),.052,.087)*ramp(abs(x),.154,.114)*ramp(y,1.402,1.439)
        ease*=ramp(abs(z-.014),.064,.033)
        # Tilt the whole cross-section about its turned edge. Scaling a
        # strip here would also change the yarn pitch and lip thickness.
        start=v[rows[0]]
        normal=unit(v[rows[1]]-start)
        last=rows[-1]
        rise=.0046 if name=='evening' else .0039
        turn=np.column_stack((.001*np.sign(x[last]),np.full(len(last),rise),np.zeros(len(last))))
        tangent=unit(v[last]-start-.0011*normal+turn*ease[last,None])
        normal=unit(normal-tangent*(normal*tangent).sum(1,keepdims=True))
        for row,(run,depth) in zip(rows,PROFILE):
            v[row]=start+run*tangent+depth*normal
        v[last]=v[rows[-2]]
        ease[rows]=0
        v[:,1]+=rise*ease
        v[:,0]+=.001*ease*np.sign(x)
        for group,amount in zip(span[:2],(.0014,.0007)):
            v[group]+=amount*n[group]*ramp(z[group],.075,.014)[:,None]
        if name=='casual':q[:]=v
        else:o['d'][key]=v-q
