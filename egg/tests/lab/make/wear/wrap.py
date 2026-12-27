"""Experiment B. Fit licensed finished clothes to the joined frozen rigs.

Run from this directory with py -3.11 -B wrap.py, after bind.mjs. See SOURCES.md.
All geometry is in metres once registered. Only the approved garment OBJs and
the joined, sports-covered body are needed. No MakeHuman body is loaded.
"""
import os
for name in ('OPENBLAS_NUM_THREADS', 'OMP_NUM_THREADS', 'MKL_NUM_THREADS'):
    os.environ[name] = '1'
import sys
import json
import numpy as np
from scipy.spatial import cKDTree
from scipy.sparse.csgraph import connected_components
from fit import ROOT, WEB, glb, weld, normal, unit, smooth, top, dense, subdivide

WORK = ROOT/'work/w2'
OUT = WORK/'wrap'
SRC = ROOT.parent/'share/dl/24'


def obj(pack, file):
    path, = (SRC/pack).rglob(file)
    p, t = [], []
    for line in path.read_text(encoding='utf-8-sig').splitlines():
        if line.startswith('v '):
            p.append([float(v) for v in line.split()[1:4]])
        elif line.startswith('f '):
            face = [int(v.split('/')[0])-1 for v in line.split()[1:]]
            for i in range(2, len(face)):
                t.append([face[0], face[i-1], face[i]])
    p, t = np.asarray(p), np.asarray(t)
    assert np.isfinite(p).all() and 0 <= t.min() <= t.max() < len(p)
    return p, t


def ramp(x, a, b):
    u = np.clip((x-a)/(b-a), 0., 1.)
    return u*u*(3.-2.*u)


def mats(w, m):
    return (w@m.reshape(len(m),16)).reshape(-1,4,4)[:,:3]


def transform(p, a):
    return np.einsum('nij,nj->ni',a[:,:,:3],p)+a[:,:,3]


class Body:
    def __init__(self, who):
        names, joints, parts = glb(WEB/'models'/f'body-{who}.glb')
        a,b = [parts['Near_'+s] for s in ('Arms','Shirt')]
        p,t,w = weld(np.vstack((a[0],b[0])),np.vstack((a[1],b[1]+len(a[0]))),
                     np.vstack((a[2],b[2])),np.vstack((a[3],b[3])),len(names))
        rig = json.loads((WORK/f'{who}-rig.json').read_text())
        assert names == rig['names'] and len(names) == 101
        self.m = np.array(rig['samples']['A']).reshape(-1,4,4).transpose(0,2,1)
        self.p = transform(p,mats(w,self.m))
        self.w = w
        self.n = normal(self.p,t)
        self.tree = cKDTree(self.p)
        self.names = names
        self.joints = dict(zip(names,joints))

    def project(self, p):
        # Local tangent planes carry both clearance and skin correspondence.
        d,j = self.tree.query(p, k=9, workers=1)
        s = np.exp(-(d*d-d[:,:1]**2)/.000085)
        s /= s.sum(1,keepdims=True)
        x = np.einsum('ni,nij->nj',s,self.p[j])
        n = unit(np.einsum('ni,nij->nj',s,self.n[j]))
        depth = np.einsum('ni,ni->n',p-x,n)
        return depth, n, s, j

    def bind(self, p, t, gap, pull=0., iterations=12, outer=None, leg=None):
        # Smooth corrections over adjacent garment triangles, leaving existing
        # folds, pockets and facing geometry in the original surface.
        g = smooth(t,len(p))
        base = p.copy()
        if outer is not None:
            # Rivets, pocket bags and the return of the waistband stay in
            # register with the main panel, even where they sit inside it.
            d,ix = cKDTree(p[outer]).query(p[~outer],k=6)
            ix = np.where(outer)[0][ix]
            u = 1./(.00003 + d**2)
            u /= u.sum(1,keepdims=True)
        if leg is not None:
            # The accepted inner thighs almost touch in the bind. Keep each
            # inseam on its own side instead of jumping to the opposite leg.
            side, split = leg
            inside = split*ramp(abs(base[:,0]+.024),.048,.004)
            gap = gap*(1.-.95*inside)
        for i in range(iterations):
            depth,n,_,_ = self.project(p)
            correction = np.maximum(gap-depth,0.)
            if i < iterations//2:
                correction -= pull*np.maximum(depth-.021,0.)
            delta = np.clip(correction,-.003,.009)[:,None]*n
            for _ in range(2):
                delta = .38*delta+.62*(g@delta)
            p += delta
            if i < iterations-3:
                diff = p-base
                p += .28*(g@diff-diff)
            if outer is not None:
                p[~outer] = base[~outer]+np.einsum('nk,nkj->nj',u,p[ix]-base[ix])
            if leg is not None:
                p[:,0] += side*split*np.maximum(.002-(p[:,0]+.024)*side,0.)
        if outer is not None:
            # Shorten the hidden waistband return for the thicker sports base.
            d,n,_,_ = self.project(p)
            p += (np.maximum(.006-d,0.)*ramp(base[:,1],1.01,1.036)*.94)[:,None]*n
        d,n,s,j = self.project(p)
        w = np.einsum('ni,nij->nj',s,self.w[j])
        for _ in range(3):
            w += .48*(g@w-w)
        if outer is not None:
            w[~outer] = np.einsum('nk,nkj->nj',u,w[ix])
        if leg is not None:
            for bone in ('thigh','soft_thigh','calf','soft_calf'):
                for suffix,direction in [('l',1.),('r',-1.)]:
                    own = self.names.index(bone+'_'+suffix)
                    other = self.names.index(bone+('_r' if suffix=='l' else '_l'))
                    amount = (side==direction)*split*w[:,other]
                    w[:,own] += amount
                    w[:,other] -= amount
        w = dense(*top(w),len(self.names))
        a = mats(w,self.m)
        bind = np.linalg.solve(a[:,:,:3],(p-a[:,:,3])[:,:,None])[:,:,0]
        assert np.max(abs(transform(bind,a)-p)) < 1.e-6
        print('A clearance mm (min, p5, median, p95, max)', np.round(np.percentile(d*1000,[0,5,50,95,100]),2))
        return bind,t,w


def shirt(who='nia'):
    body = Body(who)
    if who == 'leo':
        p,t = obj('shirts01_cc0','crude_male_shirt.obj')
        x,y,z = p.T
        sleeve = ramp(abs(x),1.55,2.30)*ramp(y,3.85,4.55)
        axis = np.interp(y,[1.4,2.8,4.3,5.2,6.7],[-.024,-.021,-.017,-.013,-.012])
        cx = axis+x*(.112+.009*sleeve-.011*ramp(y,5.55,6.68))
        cy = np.interp(y,[1.4,2.5,3.5,4.6,5.4,6.3,6.73],[.937,1.057,1.17,1.269,1.349,1.463,1.518])
        cy += .004*np.clip(x/1.8,-1.,1.)-.018*sleeve
        cz = np.interp(y,[1.4,2.5,3.5,4.6,5.4,6.3,6.73],[-.012,-.022,-.022,-.018,-.018,-.020,-.019])
        cz += z*(.117-.004*sleeve)
        q = np.stack((cx,cy,cz),1)
        q,t,_ = subdivide(q,t,np.zeros((len(q),1)),.42)
        return body.bind(q,t,.0095,pull=.12)
    p,t = obj('shirts01_cc0','crudefemaletshirt.obj')
    x,y,z = p.T
    # Register hip, armpit, neckline and cuff sections in the rig's A pose.
    # The shoulders have a small permanent tilt in the joined model.
    a = abs(x)
    sleeve = ramp(a,1.2,2.12)*ramp(y,2.7,3.35)
    waist = ramp(y,1.0,2.0)*ramp(y,3.6,2.5)
    axis = np.interp(y,[.44,1.2,2.4,3.5,5.3],[-.026,-.024,-.020,-.014,-.012])
    cx = axis+x*(.108-.006*waist-.008*ramp(y,4.6,5.3)+.004*sleeve)
    cy = np.interp(y,[.4,1.35,2.2,3.32,4.1,4.8,5.35],[.881,.970,1.051,1.155,1.243,1.33,1.395])
    cy += .004*np.clip(x/1.55,-1.,1.)-.013*sleeve
    cz = np.interp(y,[.4,1.3,2.1,3.25,4.25,5.35],[-.012,-.016,-.023,-.020,-.015,-.014])
    cz += z*(.116-.006*waist+.002*sleeve)
    q = np.stack((cx,cy,cz),1)
    q,t,_ = subdivide(q,t,np.zeros((len(q),1)),.42)
    return body.bind(q,t,.0095,pull=.12)


def jeans():
    body = Body('leo')
    p,t = obj('pants02_ccby','mens_elv_jeans2slf.obj')
    x,y,z = p.T
    # Transfer the two splayed legs to the actual stance. Track each knee
    # and ankle independently, with a continuous transition to the seat.
    src = [-7.75,-6.5,-5.1,-4.3,-3.25,-2.2,-1.05,0.,.95,1.9,2.4]
    def section(values):
        return np.interp(y,src,values)
    cy = section([.068,.188,.321,.398,.501,.598,.705,.805,.901,.997,1.047])
    # The covered base has a lower crotch than the donor garment. Drop the
    # inseam while preserving the outseams, belt line and knee folds.
    cy -= .093*ramp(abs(x),1.00,.13)*ramp(y,-2.15,-.25)*ramp(y,1.65,.25)*ramp(abs(z-.24),1.00,.28)
    center = section([-.002,-.002,-.005,-.009,-.016,-.021,-.024,-.024,-.024,-.022,-.021])
    width = section([.115,.116,.111,.107,.109,.108,.104,.101,.109,.111,.112])
    offset = section([.107,.106,.091,.082,.073,.054,.029,0.,0.,0.,0.])
    cx = center + x*width - offset*np.tanh(x/.205)
    dz = section([-.061,-.077,-.078,-.063,-.029,-.020,-.021,-.014,-.006,-.011,-.016])
    asym = section([.008,.007,.009,.012,.014,.009,.004,.001,0.,0.,0.])
    cz = dz + z*section([.103,.104,.105,.11,.113,.112,.112,.115,.11,.106,.106])
    cz += np.tanh(x/.29)*asym
    q = np.stack((cx,cy,cz),1)
    _,groups = connected_components(smooth(t,len(p)),directed=False)
    outer = groups == np.bincount(groups).argmax()
    return body.bind(q,t,.013,outer=outer,leg=(np.sign(x),ramp(y,.29,-.10)))


def boots(who):
    body = Body(who)
    p,t = obj('shoes01_cc0','boots_ankle_male.obj' if who=='leo' else 'boots_ankle.obj')
    q = np.zeros_like(p)
    w = np.zeros((len(p),len(body.names)))
    floor = p[:,1].min()
    for lr,sgn in [('l',1.),('r',-1.)]:
        ankle,ball = [body.joints[k+'_'+lr] for k in ('foot','ball')]
        fwd = unit((ball-ankle)*[1,0,1])
        side = np.cross([0.,1.,0.],fwd)
        foot = body.p[(body.p[:,0]*sgn>0)&(body.p[:,1]<.095)]-ankle
        u,v = foot@side, foot@fwd
        ix = p[:,0]*sgn>0
        x,y,z = p[ix].T
        h = (y-floor)/np.ptp(y)
        # Keep the upper centred about the ankle. Measure the outer sole in
        # the ankle-to-ball frame so toe-out does not inflate the width.
        ys = h*(.164 if who=='leo' else .152)
        x = x+(x.min()*.5+x.max()*.5-x[h>.95].mean())*ramp(h,.22,.68)
        r = u.min()-.005+(x-x.min())/np.ptp(x)*(np.ptp(u)+.010)
        s = v.min()-.005+(z-z.min())/np.ptp(z)*(np.ptp(v)+.015)
        pos = ankle+r[:,None]*side+s[:,None]*fwd
        pos[:,1] = ys
        q[ix] = pos
        toe = ramp(s,np.linalg.norm(ball-ankle)*.77,np.linalg.norm(ball-ankle)*1.19)
        calf = .32*ramp(ys,ankle[1]+.01,ys.max())
        w[ix,body.names.index('ball_'+lr)] = toe
        w[ix,body.names.index('calf_'+lr)] = calf
        w[ix,body.names.index('foot_'+lr)] = 1.-toe-calf
        extra = np.array([np.ptp(pos@fwd)-np.ptp(v),np.ptp(pos@side)-np.ptp(u)])
        assert np.allclose(extra,[.015,.010],atol=.00001)
        print(who,lr,'length and width mm',np.round([np.ptp(pos@fwd)*1000,np.ptp(pos@side)*1000],2),
              'added',np.round(extra*1000,2))
    a = mats(w,body.m)
    bind = np.linalg.solve(a[:,:,:3],(q-a[:,:,3])[:,:,None])[:,:,0]
    return bind,t,w


def save(name, data):
    p,t,w = data
    assert np.isfinite(p).all() and np.isfinite(w).all()
    assert w.shape == (len(p),101) and np.allclose(w.sum(1),1.) and w.min() >= 0
    assert t.shape[1] == 3 and 0 <= t.min() and t.max() < len(p)
    a,b,c = p[t].transpose(1,0,2)
    areas = np.linalg.norm(np.cross(b-a,c-a),axis=1)
    print(name,len(p),'vertices',len(t),'triangles','collapsed',int((areas<1.e-10).sum()))
    assert np.min(areas)>1.e-12
    OUT.mkdir(exist_ok=True,parents=True)
    np.savez_compressed(OUT/f'{name}.npz',p=p.astype('f4'),t=t.astype('i4'),w=w.astype('f4'))


if __name__ == '__main__':
    for name,fn in [('nia-red',shirt),('leo-red',lambda: shirt('leo')),('leo-jeans',jeans),
                    ('leo-boots',lambda: boots('leo')),('nia-boots',lambda: boots('nia'))]:
        if (len(sys.argv) == 1 and name != 'leo-jeans') or name in sys.argv[1:]:
            save(name,fn())
