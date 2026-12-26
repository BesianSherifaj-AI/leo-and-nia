"""Run via py -3.11 ../tools/bl.py egg/tests/lab/make/hair/grow.py [--who nia --head ...]."""
import argparse
import sys
import struct
from pathlib import Path
import numpy as np
from mathutils.bvhtree import BVHTree
from mathutils import Vector
sys.path.insert(0, str(Path(__file__).parent))
from mesh import surface

MODELS = Path(__file__).resolve().parents[4]/'web'/'models'
sin, cos, pi = np.sin, np.cos, np.pi


def unit(p):
    return p/np.maximum(1e-8, np.linalg.norm(p, axis=-1, keepdims=True))


def ease(x):
    x = np.clip(x, 0, 1)
    return x*x*(3-2*x)


def polar(a, v):
    return np.stack(np.broadcast_arrays(sin(a)*sin(v), cos(v), cos(a)*sin(v)), axis=-1)


def hairline(a, long):
    # Angles around the forehead, temple notch, ear arch and taper at the nape.
    d = abs(np.degrees(a))
    edge = np.interp(d, [0, 11, 24, 33, 42, 50, 56, 64, 69, 83, 94, 106, 116, 141, 180],
                     [60, 59, 59, 58, 65, 73, 85, 103, 89, 83, 84, 99, 115, 132, 136])
    edge += .68*sin(11*a+.4)+.46*sin(24*a)+.28*sin(49*a-1.7)
    edge += (2.4 if long else -1.1)*np.exp(-((d-34)/15)**2)
    return np.radians(edge)


class Scalp:
    def __init__(self, path, material, body):
        p, f = surface(path, material)
        self.tree = BVHTree.FromPolygons(p.tolist(), f.tolist(), all_triangles=True)
        top = p[:,1].max()
        band = p[(p[:,1] > top-88) & (p[:,1] < top-48)]
        self.center = np.array([np.median(band[:,0]), top-101, (band[:,2].max()+band[:,2].min())/2])
        self.center[0] = (band[:,0].max()+band[:,0].min())/2
        shirt, tri = surface(body, 'shirt')
        self.shirt = BVHTree.FromPolygons(shirt.tolist(), tri.tolist(), all_triangles=True)
        # A radial map amortises the contact queries of all the styling passes.
        a, v = np.meshgrid(np.linspace(-pi, pi, 241), np.linspace(0, pi, 181))
        self.radii = self.cast(polar(a,v))
        print('centre mm', self.center.round(2), 'crown, fringe, ear, nape', self.radii[[0,57,85,132],[120,120,180,0]].round(1))

    def cast(self, rays):
        origin = Vector(self.center)
        hit = self.tree.ray_cast
        r = np.array([hit(origin, Vector(d), 210)[3] or 82 for d in rays.reshape(-1,3)])
        return r.reshape(rays.shape[:-1])

    def project(self, d, lift=0):
        x, y, z = np.moveaxis(d, -1, 0)
        a = np.mod(np.arctan2(x,z)*120/pi+120,240)
        v = np.minimum(np.arccos(np.clip(y,-1,1))*180/pi,179.99)
        i, j = a.astype(int), v.astype(int)
        u, t = a-i, v-j
        m = self.radii
        r = (1-t)*((1-u)*m[j,i]+u*m[j,i+1])+t*((1-u)*m[j+1,i]+u*m[j+1,i+1])
        return d*(r+lift)[...,None]

    def cloth(self, x, y, front):
        # Use the dressed surface at the actual x,y of each falling lock.
        hit = self.shirt.ray_cast
        c = self.center
        side = 1 if front else -1
        d = Vector((0,0,-side))
        def depth(xx, yy):
            p = hit(Vector((xx+c[0], yy+c[1], 350*side)), d, 650)[0]
            return p.z-c[2] if p else (68 if front else -105)
        return np.array([depth(xx,yy) for xx,yy in zip(x,y)])


def roots(n, long, rng):
    # The ordered subset also anchors the opaque inner roots at every LOD.
    k = 64
    rows = 12
    a = np.tile(np.linspace(-pi, pi, k, endpoint=False), rows)
    inset = .091 if long else .091-.055*ease((abs(a)-1.7)/.54)
    v = np.repeat(np.linspace(.001,1,rows),k)*(hairline(a,long)-inset)
    v[:k] = .001
    a = np.r_[a,rng.uniform(-pi,pi,n-len(a))]
    extra = a[rows*k:]
    # The growing area is denser at the crown and less dense at the temples.
    end = hairline(extra,long)
    w = rng.random(len(extra))
    tilt = np.arccos(1-w*(1-cos(end)))
    rim = rng.random(len(w)) < .125
    tilt[rim] = end[rim]+rng.normal(-.021,.041,rim.sum())
    if long:
        # Give the narrow part its own supply of roots. The banks travel in
        # opposite directions, emerging almost vertically before turning.
        m = len(tilt)//6
        arc = rng.uniform(-.49,1.05,m)
        split = .043+.042*sin(arc)+.015*sin(sin(arc)*10)
        sides = rng.choice([-1,1],m)
        x = split+sides*rng.uniform(.009,.11,m)
        a[-m:] = np.arctan2(x,sin(arc))
        tilt[-m:] = np.arccos(cos(arc)*np.sqrt(1-x*x))
    else:
        # Give the back of the head equal area per follicle.
        ring = np.arange(0,len(tilt),5)
        a[rows*k+ring] = rng.choice([-1,1],len(ring))*rng.uniform(1.6,pi,len(ring))
        tilt[ring] = rng.uniform(.51,2.17,len(ring))
        tilt[ring] = np.minimum(tilt[ring],hairline(a[rows*k+ring],False)-.065)
    return a, np.r_[v,tilt]


def settle(s, path, long, front):
    # Damped position based dynamics. Keep the comb's natural bend with
    # a shape force, then solve segment length and unilateral contact.
    rest = path.copy()
    lengths = np.linalg.norm(np.diff(path,axis=1),axis=2)
    vel = np.zeros_like(path)
    free = ease(np.linspace(0,1,path.shape[1])*2.8)[None,:,None]
    for step in range(6):
        prev = path.copy()
        vel[:,:,1] -= .63 if long else .19
        path += free*(vel+.37*(rest-path))
        dp = np.diff(path,axis=1)
        error = dp-unit(dp)*lengths[:,:,None]
        path[:,1:] -= .58*error
        path[:,1:-1] += .32*error[:,1:]
        head = (path[:,:,1]>-75) & (np.linalg.norm(path,axis=2)<134)
        head[:,0] = False
        q = path[head]
        d = unit(q)
        q += d*np.maximum(0, np.sum((s.project(d,1.6)-q)*d,axis=1,keepdims=True))
        path[head] = q
        if long:
            for sign in (-1,1):
                # Helix of the ear, neck and upper trapezius.
                for center,radii in [([sign*72,-28,-3],[17,33,22]),([0,-113,-22],[62,89,62]),
                                     ([sign*130,-221,-29],[116,64,93])]:
                    q = (path-center)/radii
                    f = np.linalg.norm(q,axis=2)
                    keep = (f<1)&(path[:,:,1]<-12)
                    keep[:,0] = False
                    path[keep] = unit(q[keep])*radii+center
            if step in (2,5):
                for over in (True,False):
                    sel = (path[:,:,1]<-134)&(front[:,None]==over)
                    q = path[sel]
                    z = s.cloth(q[:,0],q[:,1],over)
                    q[:,2] = np.maximum(q[:,2],z+10) if over else np.minimum(q[:,2],z-17)
                    path[sel] = q
        vel = .47*(path-prev)
    return path


def comb(s, style, n, points, seed):
    rng = np.random.default_rng(seed)
    long = style in ('long','curly','bob','bun')
    a,v = roots(n,long,rng)
    v[:768] = np.maximum(.001,v[:768])
    if style=='short':
        # Each visible neck hair needs a spread of independent neighbours.
        # A handful of fans here reads as a row of teeth in a rear close-up.
        edge = rng.uniform(pi-1.08,pi+1.08,236)
        edge = np.where(edge>pi,edge-2*pi,edge)
        a = np.r_[a,edge]
        v = np.r_[v,hairline(edge,False)-rng.uniform(.017,.26,len(edge))]
        n = len(a)
    if not long:
        mask = np.arange(n)>=768
        v[mask] -= .058*ease((abs(a[mask])-1.74)/.42)*ease((v[mask]-1.8)/.41)
    base = polar(a,v)
    x,y,z = base.T
    part = .043+.042*z+.015*sin(z*10)
    side = np.where(x>part,1,-1)
    # Wide waves, secondary locks, then a small curl shared by neighbouring roots.
    az = np.arctan2(abs(x-part),z)
    coarse = np.round(az*5+.9*side)/5
    lock = np.round((az+.16*y)*16)/16
    fine = np.round((az+.13*y)*42)/42
    r = rng.normal(size=n)
    phase = 9*coarse+1.6*side+1.25*sin(lock*16)+.24*sin(47*fine)+.14*r
    rim = hairline(a,long)-v
    baby = (rim<.04)&(rng.random(n)<.42)&(z>-.25)
    loose = rng.random(n)<.044
    t = np.linspace(0,1,points)[None,:]
    normal = base[:,None,:]
    roots3 = base*(s.cast(base)-.52)[:,None]
    over = az < (1.09+.28*side+.13*sin(v*5)+.06*r)
    if style in ('long','curly','bob'):
        # Crown roots part into two banks. The whorl behind the part fans
        # over the occiput instead of sending everything down the sides.
        angle = np.clip(.78+.71*az+.21*ease((az-1.9)*2)+.069*sin(8*lock),.76,pi)
        angle += .08*sin(phase)+.036*r
        angle = side*np.minimum(angle,pi)
        sweep = np.arccos(np.clip((base*polar(angle,1.64)).sum(1),-1,1))
        cross = np.clip(.15+.18*sweep,.17,.49)
        if style=='bob':cross = np.minimum(.66,cross*1.54)
        u = np.minimum(1,t/cross[:,None])
        h = (t-cross[:,None])/(1-cross[:,None])
        h = np.maximum(0,h)
        arc = sin(pi*u)
        target = polar(angle,np.maximum(1.61,v+.12))
        d = (1-u[:,:,None])*normal+u[:,:,None]*target[:,None,:]
        d[:,:,0] += side[:,None]*arc*.115
        d[:,:,1] += arc*(.12+.13*ease(z))[:,None]
        d[:,:,2] += arc*(.15*ease(z)-.12*ease(-z))[:,None]
        loft = 13+6*y+3.1*sin(phase)+2.3*sin(34*lock)+1.9*r+6*loose
        lift = (1-np.exp(-5*u))*(loft[:,None]+arc*(3+6*z[:,None])+3*sin(phase[:,None]+7*u))
        crest = np.exp(-((x-part)/.23)**2)*ease((z+.35)*2.6)
        rise = (5.2+2.5*side+3*sin(phase))*crest
        lift += rise[:,None]*sin(pi*ease(u*1.7))
        d[:,:,1] += (crest*.20)[:,None]*sin(pi*ease(u*1.95))
        q = s.project(unit(d),lift)
        # Broad, uneven S waves. Vary the phase along the lock, not at every point.
        depth = np.where(over,379+30*side,451)+35*sin(phase)+28*r+23*y
        depth -= 82*ease((z-.52)/.33)*ease((.42-abs(x))/.38)
        if style=='bob':depth = 165+13*sin(phase)+8*r+12*z
        if style=='curly':depth *= .79
        drop = h*depth[:,None]
        wave = drop*(.034 if style!='curly' else .079)+phase[:,None]+.32*sin(drop*.021)
        bend = ease(h*6)
        amp = (17 if style=='curly' else 15)+2*r+3.1*sin(phase)+2.5*sin(5*coarse)
        q[:,:,1] -= drop
        q[:,:,0] += bend*(amp[:,None]*sin(wave)+7*sin(wave*.51))
        q[:,:,0] += side[:,None]*sin(pi*u)*sin(phase[:,None]+8*u)*5.3
        q[:,:,2] += bend*(amp[:,None]*cos(wave*.90)+4*sin(wave*.67))
        # Some front tresses fall over the clavicle. Others lie on the back.
        fold = ease((drop-28-20*sin(phase[:,None]))/173)
        frontZ = 61+69*ease((drop-135)/105)+14*cos(angle[:,None])+9*r[:,None]
        backZ = -143+33*(1-abs(cos(angle[:,None])))+8*r[:,None]+19*ease((drop-260)/160)
        q[:,:,2] += fold*(np.where(over[:,None],frontZ,backZ)-target[:,2:3]*114)
        q[:,:,0] += fold*side[:,None]*(np.where(over, -12, 11)[:,None]+8*sin(phase[:,None])-
                                        17*ease((h-.58)/.42))
        if style=='bob':q[:,:,0] -= side[:,None]*12*ease((h-.7)/.3)
    elif style=='bun':
        u = np.minimum(1,t/.65)
        d = (1-u[:,:,None])*normal+u[:,:,None]*np.array([0,.56,-.83])
        d[:,:,0] += (.31*side*ease((z+1)*1.9))[:,None]*sin(pi*u)
        d[:,:,1] += .49*sin(pi*u)
        q = s.project(unit(d),ease(u*6)*(11+2*r[:,None]+2*sin(phase[:,None]+5*u)))
        h = np.maximum(0,(t-.65)/.35)
        theta = phase[:,None]+h*8
        radius = (35+4*r[:,None])*sin(pi*h)**.55
        q[:,:,0] += radius*cos(theta)
        q[:,:,1] += radius*sin(theta)+22*h
        q[:,:,2] -= h*57
    else:
        top = ease((y-.29)/.62)
        crest = ease((z+.5)*1.1)*top
        taper = ease((rim+.05)/.32)
        vol = (4.5+7*ease((y+.36)/.99)+10*top+7*crest+2.1*sin(phase)+1.2*r)*(.44+.56*taper)
        length = (12+20*ease((y+.26)/.81)+30*top+15*crest+6*sin(phase)+4*r)*(.32+.68*taper)
        # Roll out from a whorl and curl up again over the forehead.
        flow = np.stack([-.68*top+.31*sin(phase)+.14*x,
                         -1+top*(1.36+.5*z),.75*top-.39+.35*sin(phase*.8)],axis=1)
        # Fill the high temple before the front wave folds across it.
        flow[:,0] -= .44*x*ease((y-.17)/.54)*(1-top)
        flow[:,2] += .29*ease(z+.3)
        flow = unit(flow-base*(flow*base).sum(1,keepdims=True))
        if style=='spiky':length *= .47;vol *= 1.67
        if style=='cap':length *= .68;vol *= .48
        sway = phase[:,None]+t*5.7
        d = normal+flow[:,None,:]*(length[:,None]*t/88)[:,:,None]
        curl = .065*ease((y+.38)/.61)+.009
        d += np.cross(base,flow)[:,None,:]*(curl[:,None]*(sin(sway)-sin(phase[:,None]))*t)[:,:,None]
        loft = np.maximum(2,vol+loose*7)[:,None]
        lift = loft*(sin(t*pi*.83)**.86+.15*t)+t*(1.8*sin(sway)+1.15*r[:,None])
        q = s.project(unit(d),lift)
        # A barbered neckline follows the occiput without loose rear curls.
        nape = (y<-.41)&(z<0)
        q[nape] = .39*q[nape]+.61*(roots3[nape,None,:]+t[:,:,None]*np.array([0,-5,-3]))
        near_ear = (abs(x)>.63)&(abs(z)<.47)&(y<.3)
        # Avoid curling around the bottom of the ear or growing on its rim.
        q[near_ear,:,1] += 7*t
        # The helix protrudes farther than the scalp under it. Comb away
        # from the ear instead of fitting hair to the outermost ear surface.
        ear = (abs(q[:,:,0])>57)&(abs(q[:,:,2]+7)<23)&(q[:,:,1]<-1)
        q[:,:,1] = np.where(ear, np.maximum(q[:,:,1],-2-(q[:,:,2]+7)**2*.029),q[:,:,1])
        fringe = (z>.61)&(y>.24)
        q[fringe,:,1] += 10*ease(t*1.8)
        q[fringe,:,2] -= 15*ease(t*.95)
        if style=='spiky':
            # Cluster the tips on the scalp, then rake the longer spikes up.
            cell = unit(np.round(base*4)/4)
            peak = (9+top*26+10*crest+6*sin(phase)+3*r)*(.48+.52*taper)
            target = s.project(cell,peak)
            target[:,1] += top*7
            target[:,2] -= top*10
            q = (.14*q+.86*(roots3[:,None,:]*(1-t[:,:,None])+target[:,None,:]*t[:,:,None]))
        if style=='short':
            turn = ease((q[:,:,2]-85)/26)*ease(t*1.65)
            q[:,:,1] += turn*9
            q[:,:,2] -= turn*13
            # Loose temple hair should never cross an eyebrow.
            brow = ease((q[:,:,2]-59)/29)*ease((abs(q[:,:,0])-19)/22)
            q[:,:,1] += np.maximum(0,37-q[:,:,1])*brow*ease(t*4)
    q[:,0] = roots3
    # A fine transition in front of the main hairline.
    if baby.any():
        f = base[baby]
        vec = np.stack([side[baby]*.76, -.22+r[baby]*.23, -.58*np.ones(baby.sum())],axis=1)
        vec = unit(vec-f*(f*vec).sum(1,keepdims=True))
        d = unit(f[:,None,:]+vec[:,None,:]*t[:,:,None]*(.132+.047*r[baby,None,None]))
        q[baby] = s.project(d, 2.7*sin(t*2.7)+t*1.1)
        q[baby,0] = roots3[baby]
    settle(s,q,long and style!='bun',over)
    if not long:
        neck = (q[:,:,1]<-44)&(q[:,:,2]<-20)
        q[:,:,1] = np.where(neck,np.maximum(-77+abs(q[:,:,0])*.34,q[:,:,1]),q[:,:,1])
        q[:,0] = roots3
        lower = (y<-.43)&(z<-.34)
        # Short back hairs lie along the head and thin towards the neckline.
        f = base[lower]
        fall = np.stack([-.06*f[:,0],-np.ones(len(f)),.27*f[:,1]],axis=1)
        drift = unit(fall-f*np.sum(f*fall,axis=1,keepdims=True))
        short = (.025+.085*ease((rim[lower]+.05)/.39)+.012*r[lower])
        direction = unit(f[:,None,:]+drift[:,None,:]*(t*short[:,None])[:,:,None])
        q[lower] = s.project(direction,sin(t*2.6)*(4+1.3*r[lower,None]))
        q[lower,0] = roots3[lower]
    # Subdivide the guide implicitly. Avoid straight chords over the crest by
    # reallocating samples according to both local bend and arc length.
    for line in q:
        dp = np.diff(line, axis=0)
        tangent = unit(dp)
        corner = np.linalg.norm(np.diff(tangent, axis=0), axis=1)
        weight = np.linalg.norm(dp,axis=1)+8*np.r_[corner,0]+8*np.r_[0,corner]
        u = np.r_[0,weight.cumsum()]
        f = np.interp(np.linspace(0,u[-1],points),u,np.arange(points))
        i = np.minimum(f.astype(int),points-2)
        t0 = (f-i)[:,None]
        a0,b0 = line[i], line[i+1]
        m0 = .5*(b0-line[np.maximum(0,i-1)])
        m1 = .5*(line[np.minimum(points-1,i+2)]-a0)
        line[:] = a0+(m0+t0*(3*(b0-a0)-2*m0-m1+t0*(2*(a0-b0)+m0+m1)))*t0
    if long and style!='bun':
        # Roots at the part need a longer lifted section than a simple
        # radial projection or their first chord cuts through the crown.
        crown = np.exp(-((x-part)/.21)**2)*ease((z+.45)*2)*ease((y-.18)*3)
        q[:,:,1] += (crown*(8+2.8*side+2*sin(phase)))[:,None]*sin(pi*np.minimum(t*4,1))
        q[:,:,2] += (crown*4*sin(phase))[:,None]*sin(pi*np.minimum(t*3,1))
        q[:,:,0] -= (side*crown)[:,None]*8*sin(pi*np.minimum(t*5,1))
    # Use the actual vertex grid to fit the inner roots between the rays.
    # Sparse, long triangles at the back need a little more lift.
    r0 = q[:768,0]
    raised = unit(r0)*np.where(r0[:,2:3]<-32,1.65,.18)
    q[:768,0] += raised
    attr = np.stack([np.where(baby,1,0)+2*loose+4*over,
                     np.clip(125+36*sin(phase)+24*r,0,255),np.clip(118+63*y+19*r,0,255),
                     (rng.random(n)*255)],axis=1).astype('u1')
    return q,attr


def beard(s):
    rng = np.random.default_rng(431)
    # Select visible skin on cheeks, jaw, chin and philtrum. Rays start
    # outside the face so teeth, nostrils and the inside of lips never root.
    pts = []
    for x,y in rng.uniform([-72,-118],[72,-20],(17000,2)):
        u = abs(x)
        moustache = 50+.13*u < -y < 56+.27*u and 1.8<u<27
        goatee = u<31 and -y > 84+10*np.exp(-((u-12)/7)**2)
        cheek = (u>26+rng.normal(0,1.7) and -y > 107-1.17*u+rng.normal(0,4.5))
        sideburn = u>61+rng.normal(0,1.4) and -y<62
        if not (moustache or goatee or cheek or sideburn):continue
        point, norm, _, _ = s.tree.ray_cast(Vector(s.center+[x,y,200]),Vector((0,0,-1)),192)
        if point is None:continue
        root = np.array(point)-s.center
        if root[2] < max(16,74-.8*max(0,u-20)) or -y>116-.006*u*u:continue
        if norm.z<.025 or (u<26 and root[2]<76):continue
        if moustache and root[2]>103:continue
        out = np.array(norm)
        if moustache:
            d = unit(out*.44+[np.sign(x)*(.86+rng.normal(0,.22)),-.61+rng.normal(0,.14),0])
            span = 5.7+.058*u
        else:
            d = unit(out*.5+[np.sign(x)*(-.11+rng.normal(0,.13)),-.96,.06])
            span = 13*(.42+.58*ease((-y-25)/66))
        t = np.linspace(0,1,5)[:,None]
        pts.append(root-.2*out+t*d*span*rng.uniform(.65,1.25)+sin(pi*t)*out*.86)
        if len(pts)==1640:break
    return np.stack(pts),rng.integers(0,256,(len(pts),4),dtype='u1')


def bake(who,args):
    old = MODELS/f'{who}.glb'
    body = MODELS/f'body-{who}.glb'
    s = Scalp(args.head or old,args.material,args.body or (body if body.exists() else old))
    output = args.out or MODELS/f'hair-{who}.bin'
    cuts = [('long',2632,24),('short',2552,15),('bob',1656,17),('curly',1760,24),
            ('bun',1632,20),('spiky',1712,11),('cap',1440,10),('beard',1640,5)]
    with output.open('wb') as f:
        f.write(struct.pack('<4s3fI',b'EGH3',*(s.center*.001),len(cuts)))
        for i,(name,n,k) in enumerate(cuts):
            q,attr = beard(s) if name=='beard' else comb(s,name,n,k,771+i)
            assert np.isfinite(q).all() and abs(q).max()<990
            f.write(struct.pack('<8sII',name.encode(),len(q),k))
            f.write(attr.tobytes())
            f.write(np.rint(q*32).astype('<i2').tobytes())
            print(name,len(q),k,'longest span mm',round(np.linalg.norm(np.diff(q,axis=1),axis=2).max(),1))
    print(output,output.stat().st_size,'bytes')
    assert output.stat().st_size<=2_000_000


if __name__=='__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--who',choices=['leo','nia'])
    ap.add_argument('--head',type=Path)
    ap.add_argument('--body',type=Path)
    ap.add_argument('--material',default='head')
    ap.add_argument('--out',type=Path)
    args = ap.parse_args(sys.argv[sys.argv.index('--')+1:])
    if not args.who and (args.head or args.body or args.out):ap.error('select --who for custom files')
    for who in ([args.who] if args.who else ['nia','leo']):bake(who,args)
