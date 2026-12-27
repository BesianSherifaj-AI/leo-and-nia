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
                     [55, 54, 53, 54, 59, 68, 79, 94, 85, 79, 81, 94, 110, 125, 130])
    # The recession over the temples begins gradually. Break the outline
    # over several different lengths, from a widow's peak to a fine wisp.
    edge += (6.4 if long else 5.3)*(1-ease((d-29)/28))
    if long:edge -= 2.0*np.exp(-((a-.087)/.11)**2)
    edge += (4.6 if long else 2.2)*np.exp(-((d-35)/13)**2)
    edge += 1.22*sin(11*a+.4)+.78*sin(24*a)+.54*sin(49*a-1.7)
    if not long:edge += 5.7*np.exp(-((d-82)/13)**2)
    if not long:edge += 1.35*sin(17*a+.8)*ease((d-115)/43)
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

    def set_profile(self, profile):
        self.curves = []
        for key in ('right', 'left'):
            line = np.asarray(profile[key], dtype=float)*1000-self.center
            if line.shape != (40,3) or not np.isfinite(line).all():
                raise ValueError('Invalid hairline for '+key)
            x,y,z = line.T
            az = np.abs(np.arctan2(x,z))
            tilt = np.arctan2(np.hypot(x,z),y)
            if not (np.diff(az)>0).all():
                raise ValueError('Expected forehead to sideburn order')
            self.curves.append((az,tilt))

    def edge(self, a, long):
        if not hasattr(self,'curves'):
            return hairline(a,long)
        # The published line ends at the sideburn. Return smoothly over
        # the ear to the rear taper, keeping both sides independent.
        d = abs(a)
        edge = hairline(a,long)
        for sign,(az,tilt) in zip((-1,1),self.curves):
            arch = np.radians([90,96,103,110,117,128])
            arch_v = np.radians([85,84,86,94,107,119])
            v = np.interp(d,np.r_[az,arch],np.r_[tilt,arch_v])
            edge = np.where(sign*a>=0, v+(edge-v)*ease((d-1.94)/.39),edge)
        return edge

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


def roots(n, long, rng, scalp):
    # The ordered subset also anchors the opaque inner roots at every LOD.
    k = 64
    rows = 12
    a = np.tile(np.linspace(-pi, pi, k, endpoint=False), rows)
    inset = .069+.04*ease((abs(a)-1.35)/.62)
    if not long:
        # Keep the opaque lining close to the clipped edge over each ear.
        inset -= .057*np.exp(-((abs(a)-1.49)/.32)**2)
    if hasattr(scalp, "curves"):
        inset *= ease((abs(a)-1.81)/.48)
    v = np.repeat(np.linspace(.001,1,rows),k)*(scalp.edge(a,long)-inset)
    v[:k] = .001
    a = np.r_[a,rng.uniform(-pi,pi,n-len(a))]
    extra = a[rows*k:]
    # The growing area is denser at the crown and less dense at the temples.
    end = scalp.edge(extra,long)
    w = rng.random(len(extra))
    tilt = np.arccos(1-w*(1-cos(end)))
    rim = rng.random(len(w)) < .125
    tilt[rim] = end[rim]+rng.normal(-.055,.049,rim.sum())
    if long:
        # Give the narrow part its own supply of roots. The banks travel in
        # opposite directions and lift gradually to either side.
        m = len(tilt)//6
        arc = rng.uniform(-.38,1.06,m)
        arc[:63] = rng.uniform(.83,1.096,63)
        split = .043+.042*sin(arc)+.015*sin(sin(arc)*10)
        sides = rng.choice([-1,1],m)
        x = split+sides*rng.uniform(.001,.095,m)
        a[-m:] = np.arctan2(x,sin(arc))
        tilt[-m:] = np.arccos(cos(arc)*np.sqrt(1-x*x))
    else:
        # Give the back of the head equal area per follicle.
        ring = np.arange(0,len(tilt),5)
        a[rows*k+ring] = rng.choice([-1,1],len(ring))*rng.uniform(1.6,pi,len(ring))
        tilt[ring] = rng.uniform(.51,2.17,len(ring))
        tilt[ring] = np.minimum(tilt[ring],scalp.edge(a[rows*k+ring],False)-.065)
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


def locks(s, base, y, z, rim, r, t, q, rng):
    # Pack the cap with equal-area roots. Nearest-centre membership keeps
    # the curl axis and radius shared within each lock, across the swirl.
    count = 118
    i = np.arange(count)
    h = 1-(i+.5)*.62/count
    a = i*2.399963+1.18
    centres = polar(a,np.arccos(h))
    best = np.full(len(base),-2.)
    lane = np.zeros(len(base),dtype=int)
    for j,c in enumerate(centres):
        score = (base*c).sum(axis=1)
        lane[score>best] = j
        best = np.maximum(score,best)
    normal = centres[lane]
    cx,_,cz = normal.T
    phase = rng.uniform(-pi,pi,count)[lane]
    # The whorl feeds the front ridge, then each tuft bends over itself.
    yaw = np.arctan2(cx-.09,cz+.24)
    fringe = ease((z-.54)/.22)*(1-ease((rim-.105)/.18))
    swirl = ease((.33-cz)/.73)
    forward = np.stack([-.69+.42*sin(phase)+.74*swirl*cos(yaw),
                        .25+.28*cz, -.72+.37*cos(phase)-.67*swirl*sin(yaw)],axis=1)
    forward = unit(forward-normal*(forward*normal).sum(1,keepdims=True))
    across = np.cross(normal,forward)
    radius = 13.8+3.2*sin(phase)
    u = t*(2.66+.49*cos(phase))[:,None]
    # A wave arches above the scalp and returns to it. Turn its
    # tangent across the curl near the tip rather than pointing up.
    along = radius[:,None]*(1-cos(u))+t*(12+3*sin(phase))[:,None]
    roll = radius[:,None]*sin(u)+.77*sin(t*pi*.68)+.53*r[:,None]*t
    curl = sin(pi*t)*sin(3.8*t+phase[:,None])*(7+2*cos(phase))[:,None]
    root = s.project(base)
    origin = s.project(normal)
    path = (root[:,None,:]+forward[:,None,:]*along[:,:,None]+
            normal[:,None,:]*roll[:,:,None]+across[:,None,:]*curl[:,:,None])
    # A small inner layer fills in under each returning curl.
    gather = .49-.34*ease((r-.14)/.62)
    path += (origin-root)[:,None,:]*(gather[:,None]*ease(t*1.6))[:,:,None]
    path = s.project(unit(path),np.maximum(1.,roll-.75*sin(pi*t)))
    # Shorter fringe rolls out of the brow in scallops, with a few
    # low tips curving towards the temple instead of a square corner.
    front = np.arctan2(base[:,0],z)
    fillet = (3.2+5.3*sin(18*front+.8)+2.8*cos(32*front))[:,None]
    # Roll the tips back up into the fringe. The front few tufts still
    # dip lower over the forehead, away from the straight root row.
    bang = root[:,None,:]+np.stack([
        -(18+7*sin(phase[:,None]))*t+8*sin(pi*t),
        9*sin(1.21*pi*t)-fillet*t*t+7.7*t*t*t,
        (9+sin(phase[:,None]))*sin(pi*.91*t)+5*t],axis=-1)
    path += (bang-path)*fringe[:,None,None]
    mix = ease((y-.22)/.33)*ease((.94-abs(base[:,0]))/.30)
    return q+(path-q)*mix[:,None,None]


def comb(s, style, n, points, seed):
    rng = np.random.default_rng(seed)
    long = style in ('long','curly','bob','bun')
    a,v = roots(n,long,rng,s)
    v[:768] = np.maximum(.001,v[:768])
    if style in ('short','spiky','cap'):
        # Each visible neck hair needs a spread of independent neighbours.
        # A handful of fans here reads as a row of teeth in a rear close-up.
        edge = rng.uniform(pi-1.34,pi+1.34,420)
        edge[:230] = rng.uniform(pi-.97,pi+.97,230)
        # Reuse an equal number of strands on either side of the arch.
        edge[-96:] = np.tile(np.linspace(1.14,1.76,48),2)*np.repeat([-1,1],48)
        edge = np.where(edge>pi,edge-2*pi,edge)
        a = np.r_[a,edge]
        extra = s.edge(edge,False)-rng.uniform(.023,.79,len(edge))
        extra[:230] = rng.uniform(.76,2.05,230)
        extra[-96:] = s.edge(edge[-96:],False)-.047-.21*np.mod(np.arange(96)*.618,1)
        v = np.r_[v,extra]
        n = len(a)
    if not long:
        mask = np.arange(n)>=768
        v[mask] -= .058*ease((abs(a[mask])-1.74)/.42)*ease((v[mask]-1.8)/.41)
    base = polar(a,v)
    x,y,z = base.T
    part = .043+.042*z+.015*sin(z*10)
    # A few millimetres of interleaving at the part keep the root line
    # soft even where the locks are pulled in opposite directions.
    side = np.where(x>part+.021*sin(29*z+7*x)+.015*sin(127*z+43*x),1,-1)
    # Wide waves, secondary locks, then a small curl shared by neighbouring roots.
    az = np.arctan2(abs(x-part),z)
    coarse = np.round(az*5+.9*side)/5
    lock = np.round((az+.16*y)*16)/16
    fine = np.round((az+.13*y)*42)/42
    r = rng.normal(size=n)
    phase = 9*coarse+1.6*side+1.25*sin(lock*16)+.24*sin(47*fine)+.14*r
    rim = s.edge(a,long)-v
    edge_fade = ease((rim+.006)/.153)
    baby = (rng.random(n) < .87*ease((.114-rim)/.122))&(z>-.44)
    variation = rng.random(n)
    if long: baby &= (abs(x-part)>.085)|(z<.68)
    else: baby |= (rim<.06)&(z>.44)
    samples = 2*points-1 if long else points
    t = np.linspace(0,1,samples)[None,:]
    normal = base[:,None,:]
    roots3 = base*(s.cast(base)-.52)[:,None]
    over = az < (.99+.27*side+.12*sin(v*5)+.055*r)
    if style=='long':
        over = az < (1.07+.11*side+.052*sin(4*v)+.026*r)
    if style in ('long','curly','bob'):
        # Crown roots part into two banks. The whorl behind the part fans
        # over the occiput instead of sending everything down the sides.
        angle = .86+.67*az+.20*ease((az-2.05)*2)+.065*sin(8*lock)
        angle = side*np.minimum(angle+.064*sin(phase)+.024*r,pi)
        edge = np.maximum(1.55,v+.14)
        # Part the tresses before the ear. A late change from the back to
        # the clavicle would make a diagonal strap in profile.
        angle = np.where(over,side*np.minimum(abs(angle),1.22+.12*sin(phase)),angle)
        if style=='long':
            # Preserve the ordering at the ear so the rear fall stays
            # outside the neck instead of braiding through the front.
            a0 = np.where(over,.82+.48*az,1.41+.83*(az-1.02))
            angle = side*np.clip(a0+.025*sin(13*az)+.012*r,.74,pi)
        target = polar(angle,edge)
        sweep = np.arccos(np.clip((base*target).sum(1),-1,1))
        cross = np.clip(.135+.18*sweep,.16,.46)
        if style=='bob':cross = np.minimum(.68,cross*1.51)
        u = np.minimum(1,t/cross[:,None])
        h = np.maximum(0,(t-cross[:,None])/(1-cross[:,None]))
        arc = sin(pi*u)
        d = (1-u[:,:,None])*normal+u[:,:,None]*target[:,None,:]
        # Roots behind the part comb over the whorl. Alternate a few
        # crossing locks so there is no straight line of exposed skin.
        crown = ease((.33-z)/.44)*ease((y-.53)/.36)
        d[:,:,0] += side[:,None]*arc*(.088-crown[:,None]*.19)
        d[:,:,0] += arc*(.046*sin(phase)+.09*crown*sin(11*lock))[:,None]
        d[:,:,2] -= .15*crown[:,None]*arc
        turn = np.exp(-((x-part)/.40)**2)*ease((z-.35)/.42)
        d[:,:,1] += arc*(.08+.13*ease(z))[:,None]+turn[:,None]*sin(pi*ease(2.25*u))*.094
        d[:,:,2] += arc*(.075*ease(z)-.08*ease(-z))[:,None]
        d = unit(d)
        # Locks leave the part almost tangent to the scalp. Keep the ridge
        # rounded by limiting the height above the skull near its apex.
        gap = abs(d[:,:,0]-.043-.042*d[:,:,2]-.015*sin(10*d[:,:,2]))
        split = ease(gap/.31)*ease((d[:,:,2]+.45)*2.8)
        loft = 13.4+3.8*y+2.4*sin(phase)+1.4*sin(34*lock)+.75*np.clip(r,-2,2)
        lift = (1-np.exp(-7*u))*(loft[:,None]+arc*(1.8+4*z[:,None])+2.5*sin(phase[:,None]+6*u))
        lift *= 1-.50*(1-split)*ease((d[:,:,2]+.35)*3.1)
        tuft = np.exp(-((x-part)/.15)**2)
        lift += (tuft*(4.5+1.1*sin(phase)))[:,None]*sin(pi*ease(3.4*u))
        lift += turn[:,None]*sin(pi*ease(2.35*u))*3.6+arc*crown[:,None]*3.5
        if style=='long':
            # Retain a narrower inner layer sweeping around the temples.
            volume = ease((.98-z)/.37)*ease((y+.21)/.84)
            bank = np.clip(.14+.91*volume+.19*sin(6*coarse),0,1)
            lift += (1-np.exp(-7*u))*(7.0+7.2*ease((.54-d[:,:,1])/.58))
            lift -= (1-bank[:,None])*ease((.84-d[:,:,1])/.64)*15*ease(4*u)
            lift += 4.4*arc*crown[:,None]
            lift += (1-split)*ease((d[:,:,1]-.57)/.33)*6*ease(3*u)
        q = s.project(d,lift)
        cap = (122 if style=='long' else 114)+1.5*sin(phase[:,None]+3*u)+side[:,None]-q[:,:,0]**2/308
        if style=='long':
            # A few crown hairs arch across the seam behind the part.
            bridge = crown[:,None]*ease(3*u)*np.exp(-((q[:,:,0]-5)/23)**2)
            q[:,:,1] += bridge*7
            cap -= 1.7*ease((abs(q[:,:,0])-7)/18)
            # Lift the centre of the whorl across a broad rear strip to
            # hide the notch without creating a central spike.
            central = ease((d[:,:,1]-.76)/.19)*ease((.24-d[:,:,2])/.48)
            q[:,:,1] += 5.9*central*ease((.43-abs(d[:,:,0]))/.30)*ease(4*u)
        q[:,:,1] -= ease((d[:,:,1]-.64)/.25)*np.maximum(0,q[:,:,1]-cap)*.88
        # Broad, uneven S waves. Vary the phase along the lock, not at every point.
        depth = np.where(over,354+36*side,435)+31*sin(phase)+22*r+14*y
        depth -= 53*ease((z-.52)/.33)*ease((.42-abs(x))/.38)
        if style=='bob':depth = 165+13*sin(phase)+8*r+12*z
        if style=='curly':depth *= .79
        if style=='long':
            lane = np.round(az*8.5)/8.5
            depth = np.where(over,342+21*side,426)+35*sin(9*lane+side)+11*r-31*ease((z-.58)/.32)
        drop = h*depth[:,None]
        if style=='long':
            # At a given height the back shares a lateral wave. Most of
            # the phase variation is in depth so adjacent locks stay in
            # their lanes when projected from behind.
            q[:,:,1] -= drop
            down = np.maximum(0,-q[:,:,1])
            spread = ease((.47-d[:,:,1])/.70)*ease(u*2.4)
            flank = ease((abs(d[:,:,0])-.41)/.52)
            # Ear-covering strands overlap the inner temple, while a
            # separate bank lifts out behind them at cheekbone height.
            q[:,:,0] += side[:,None]*spread*flank*(2+21*bank[:,None]+3*sin(phase[:,None]))
            across = ease((.43-d[:,:,1])/.56)*ease(2*u)*(1-ease((down-36)/120))
            inside = (1-bank[:,None])*over[:,None]*across
            q[:,:,0] -= side[:,None]*inside*14
            q[:,:,2] += inside*12
            fan = ease((down-30)/155)
            width = 126*np.sin(np.minimum(abs(angle),pi))
            x0 = np.where(over,66+46*az,width)
            # Gradual convergence into each lock, with a small open fan.
            destination = side*(x0+3*sin(17*lane)+2.5*r)
            q[:,:,0] += fan*(destination[:,None]-q[:,:,0])
            w = down*.052+1.32
            a1 = (1.3*lane+.17*sin(lane*9.6)+.19*side)[:,None]
            # Front strands separate from the crown at different heights.
            # Some layer over the cheek and others spread onto the shoulder.
            splitWave = (1.2*sin(7*lane+side)+1.8*side+1.4*bank)[:,None]
            group = .052*down+a1+1.5
            lateral = np.where(over[:,None],13.5*sin(group+splitWave),
                               11.5*sin(w+.004*q[:,:,0]))
            amount = ease((down+29)/84)
            q[:,:,0] += amount*(lateral+1.5*sin(.057*down+phase[:,None]))
            # Gently stagger the start of the two waves on the visible sides.
            q[:,:,0] += arc*ease((.88-d[:,:,1])/.6)*6.2*sin(phase[:,None]+u*5)
            # A little forward curl in the leading bank breaks the smooth
            # slope at the temples. Keep the lower flyaways close.
            q[:,:,2] += arc*turn[:,None]*sin(5.2*u+phase[:,None])*7
            q[:,:,0] -= side[:,None]*over[:,None]*(1-bank[:,None])*6*ease((down+30)/60)*(1-fan)
            span = 113+6*ease((down-34)/83)
            # Soften the silhouette in a band rather than cutting it to a
            # hard width. The outermost locks have a smaller excursion.
            excess = abs(q[:,:,0])-span
            q[:,:,0] -= .35*np.sign(q[:,:,0])*(excess+np.sqrt(excess**2+36))
            q[:,:,0] -= side[:,None]*ease((down-58)/95)*7.5*ease((abs(q[:,:,0])-70)/42)
            q[:,:,0] += side[:,None]*3.7*ease((down-40)/55)*sin(.045*down+lane[:,None]*3.3)*over[:,None]
            q[:,:,0] += side[:,None]*ease((down+28)/78)*ease((148-down)/105)*3.2*sin(phase[:,None]+4*h)
            # Relative phase changes gradually across the back. The slope
            # difference stays small over the width of a visible lock.
            rear = (~over)[:,None]
            laneX = destination[:,None]
            lateral2 = 12.8*sin(w+.016*laneX+.32*sin(.042*laneX))
            q[:,:,0] += rear*amount*(lateral2-lateral)*ease((down-24)/74)
            q[:,:,0] += arc*side[:,None]*(2.4*sin(phase[:,None]+7*u))
            # Loose S curves around the cheek and over the ear, before
            # separating above the trapezius to reach chest and back.
            frontZ = 35+68*ease((down-106)/172)+15*cos(angle[:,None])
            rearZ = -134+33*(1-abs(cos(angle[:,None])))+18*ease((down-270)/160)
            goalZ = np.where(over[:,None],frontZ,rearZ)+5.5*r[:,None]
            q[:,:,2] += ease((down-53)/146)*(goalZ-q[:,:,2])
            q[:,:,2] += amount*(14.5*cos(group+.57*sin(19*lane[:,None]))+2.1*sin(phase[:,None]+4*h))
            # Carry the temple layer across the ear before the shoulder
            # divides it. Adjacent roots leave it at different heights.
            nearEar = np.exp(-((az-1.12)/.31)**2)
            wrap = nearEar[:,None]*ease((down+20)/54)*(1-ease((down-72-10*r[:,None])/68))
            earZ = 17+10*r[:,None]+12*sin(group)+4*side[:,None]
            q[:,:,2] += np.where(over[:,None],.42,.74)*wrap*(earZ-q[:,:,2])
            # A separate, warmer-facing plane for each rear lock. Keep
            # their horizontal order fixed as the light breaks over them.
            ridge = 8*sin(49*lane[:,None]+.42*side[:,None])
            q[:,:,2] -= rear*amount*(ridge+9*sin(w+.047*laneX))
            # The mid layer is one continuous curtain behind the ear.
            middle = ease((az-1.14)/.42)*ease((2.47-az)/.65)
            q[:,:,0] -= middle[:,None]*side[:,None]*13*ease((down-95)/158)
            # Stagger the brow-facing ends of the first two locks and
            # bring them forward to shade the temples.
            ledge = ease((z-.64)/.20)*ease((.35-y)/.28)
            q[:,:,2] += 10*ledge[:,None]*ease(u*3)*(1-fan)
            # The visible bank breaks into arcs over the forehead.
            fore = (turn*ease((z-.51)/.3))[:,None]
            q[:,:,1] += fore*sin(pi*ease(2.65*u))*(4+2*sin(phase[:,None]))
            q[:,:,2] += fore*sin(pi*ease(3.2*u))*(4+2*sin(phase[:,None]))
            q[:,:,0] += arc*turn[:,None]*3.4*sin(phase[:,None]+8*u)
        else:
            wave = drop*(.033 if style!='curly' else .079)+phase[:,None]+.36*sin(drop*.021)+.75
            bend = ease((h+.07)*6)
            amp = (17 if style=='curly' else 15)+2*r+3.1*sin(phase)+2.5*sin(5*coarse)
            q[:,:,1] -= drop
            q[:,:,0] += bend*(amp[:,None]*sin(wave)+7*sin(wave*.51))
            q[:,:,0] += side[:,None]*sin(pi*u)*sin(phase[:,None]+8*u)*3.6
            q[:,:,2] += bend*(amp[:,None]*cos(wave*.90)+4*sin(wave*.67))
            # Some front tresses fall over the clavicle. Others lie on the back.
            fold = ease((drop-19-9*sin(phase[:,None]))/166)
            # Keep a broad footprint over the collar. Locks near the temples
            # land farther out than the shorter lengths that frame the cheeks.
            spread = np.clip(.7*az+.13*sin(phase)+.07*r,0,1)
            frontX = 68+62*spread+7*sin(phase)+4*r
            frontZ = 46+61*ease((drop-97)/140)+13*cos(angle[:,None])+6*r[:,None]
            backZ = -141+34*(1-abs(cos(angle[:,None])))+8*r[:,None]+17*ease((drop-260)/160)
            q[:,:,2] += fold*(np.where(over[:,None],frontZ,backZ)-target[:,2:3]*112)
            drift = np.where(over,frontX-abs(target[:,0])*101,9+5*sin(phase))
            q[:,:,0] += fold*side[:,None]*(drift[:,None]-8*ease((h-.70)/.30))
        if style=='bob':
            q[:,:,0] -= side[:,None]*9*ease((h-.7)/.3)
            q[:,:,2] += fold*(target[:,2:3]*100-np.where(over[:,None],frontZ,backZ))*.53
    elif style=='bun':
        u = np.minimum(1,t/.68)
        # Every latitude converges on the tie, including the underside.
        knot = unit(np.array([.012,.47,-.885]))
        arc = np.arccos(np.clip(base@knot,-.99999,.99999))[:,None]
        d = (sin((1-u)*arc)[:,:,None]*normal+sin(u*arc)[:,:,None]*knot)/sin(arc)[:,:,None]
        d[:,:,0] += ((.035*sin(phase)+.022)*ease((z+.84)*1.4))[:,None]*sin(pi*u)
        d[:,:,1] += (.33*ease(z+.52))[:,None]*sin(pi*u)
        lift = (1-np.exp(-9*u))*(13+1.7*r[:,None]+1.8*sin(phase[:,None]+5*u))
        q = s.project(unit(d),lift)
        h = np.maximum(0,(t-.68)/.32)
        theta = phase[:,None]+h*8
        radius = (37+3*r[:,None])*sin(pi*h)**.55
        q[:,:,0] += radius*cos(theta)
        q[:,:,1] += radius*sin(theta)+16*h
        q[:,:,2] -= h*64
    elif style in ('short','spiky','cap'):
        # Project a smooth comb field onto the scalp. Forelock, crown and
        # lower fade use the same field with a continuous length transition.
        upper = ease((y-.21)/.49)*ease((.98-abs(x))/.42)
        front = ease((z-.03)/.56)
        whorl = np.arctan2(x-.14,z+.28)
        cluster = np.round((x+.15*z)*6)/6
        wave = 12*cluster+3.4*whorl+.60*sin(11*z)+.115*r
        fade = ease((rim+.015)/.17)
        length = (6.5+7.8*ease((y+.5)/.85)+upper*(39+6*front+3.6*sin(wave)))*(.64+.36*fade)
        length *= np.clip(1+.065*r,.82,1.17)
        sideFlow = np.stack([-.16*x-.07*sin(whorl),-np.ones(n),-.45+.42*ease(-z)],axis=1)
        topFlow = np.stack([-.72+.40*sin(wave),.18+.56*front,-.41-.34*front],axis=1)
        direction = sideFlow+(topFlow-sideFlow)*upper[:,None]
        # Sweep the hair just above the temples away from the forehead.
        direction[:,2] -= .31*front
        occiput = ease((-z-.22)/.41)
        direction[:,1] -= 1.13*occiput
        length += 9.5*occiput*ease((y+.41)/.45)*(1-upper)
        direction[:,0] += .29*ease((-z-.20)/.42)*sin(4*whorl)

        direction[:,1] += front*ease((y-.19)/.26)*.65
        flow = unit(direction-base*(direction*base).sum(1,keepdims=True))
        around = np.cross(base,flow)
        dist = t*length[:,None]/95
        d = normal*cos(dist)[:,:,None]+flow[:,None,:]*sin(dist)[:,:,None]
        curl = (sin(t*5.85+wave[:,None])-sin(wave[:,None]))*sin(pi*t*.88)
        d += around[:,None,:]*(curl*(.012+.089*upper[:,None]))[:,:,None]
        lift = (3.2+3.4*fade+upper*(11+4.7*sin(wave)+2.1*front)+2.2*ease(-z)+.52*r)[:,None]
        lift = lift*(sin(t*pi*.81)**.83+.15*t)+(.46+3.5*upper[:,None])*curl
        q = s.project(unit(d),lift)
        if style=='short':
            q = locks(s,base,y,z,rim,r,t,q,rng)
        # At the ears the straight down stroke becomes a short sideburn.
        ear = (abs(x)>.65)&(abs(z+.04)<.37)&(y<.26)
        q[ear,:,1] += (-.75 if style=='short' else 4)*t
        # Hold the underside of the fade against the head and comb down.
        nape = (z<-.42)&(y<.08)
        q[nape,:,1] -= (1.2*fade[nape])[:,None]*t
        if style=='short':
            q[nape,:,1] += (2.9+1.1*sin(27*a[nape]))[:,None]*t
        q[nape,:,2] -= 1.5*sin(2.5*t)
        if style=='short':
            # Shorter strokes at the very bottom taper irregularly into
            # the neck. The next rows overlap them from above.
            close = ease((-y-.12)/.37)*ease((-z-.23)/.32)
            q += close[:,None,None]*(roots3[:,None,:]-q)*.22
        if style=='spiky':
            # Cluster only the longer upper tips. Keep the cropped neck.
            cell = unit(np.round(base*4.7)/4.7)
            target = s.project(cell,14+upper*(24+4*sin(phase)+1.7*r))
            target[:,1] += upper*6
            target[:,2] -= upper*12
            crest = (upper[:,None]*ease(1.2*t)*.91)[:,:,None]
            tip = roots3[:,None,:]+t[:,:,None]*(target-roots3)[:,None,:]
            q += (tip-q)*crest
    q[:,0] = roots3
    # A fine transition in front of the main hairline.
    if baby.any():
        f = base[baby]
        vec = np.stack([side[baby]*(.58+.21*r[baby]), .79+.19*r[baby], -.75*np.ones(baby.sum())],axis=1)
        if style in ('short','spiky','cap'):
            vec[:,0] = -.94+.27*r[baby]
            vec[:,1] = .45+.19*r[baby]
            vec[f[:,1]<.28] = [0,-.8,-.45]
        vec = unit(vec-f*(f*vec).sum(1,keepdims=True))
        d = unit(f[:,None,:]+vec[:,None,:]*t[:,:,None]*np.clip(.126+.038*r[baby,None,None],.055,.19))
        q[baby] = s.project(d, 2.1*sin(t*2.6)+t*.6)
        q[baby,0] = roots3[baby]
    settle(s,q,long and style!='bun',over)
    # Subdivide the guide implicitly. Avoid straight chords over the crest by
    # reallocating samples according to both local bend and arc length.
    result = np.empty((n,points,3))
    for line,out in zip(q,result):
        dp = np.diff(line, axis=0)
        tangent = unit(dp)
        corner = np.linalg.norm(np.diff(tangent, axis=0), axis=1)
        weight = np.linalg.norm(dp,axis=1)+17*np.r_[corner,0]+17*np.r_[0,corner]
        u = np.r_[0,weight.cumsum()]
        f = np.interp(np.linspace(0,u[-1],points),u,np.arange(samples))
        i = np.minimum(f.astype(int),samples-2)
        t0 = (f-i)[:,None]
        a0,b0 = line[i], line[i+1]
        m0 = .5*(b0-line[np.maximum(0,i-1)])
        m1 = .5*(line[np.minimum(samples-1,i+2)]-a0)
        out[:] = a0+(m0+t0*(3*(b0-a0)-2*m0-m1+t0*(2*(a0-b0)+m0+m1)))*t0
    q = result
    # Use the actual vertex grid to fit the inner roots between the rays.
    # Sparse, long triangles at the back need a little more lift.
    r0 = q[:768,0]
    raised = unit(r0)*np.where(r0[:,2:3]<-32,.46,.28)
    q[:768,0] += raised
    attr = np.stack([np.where(baby,1,0)+4*over,
                     np.clip(126+25*sin(phase)+14*r,0,255),np.clip(255*edge_fade,0,255),
                     variation*255],axis=1).astype('u1')
    return q,attr


def beard(s):
    rng = np.random.default_rng(431)
    # Cast from the visible half of a cylinder. Each follicle has a skin
    # normal so its children can spread in the local tangent plane.
    pts,attr = [],[]
    for a,y in rng.uniform([-1.49,-117],[1.49,-18],(37000,2)):
        ray = np.array([sin(a),0,cos(a)])
        origin = s.center+[0,y,12]+ray*171
        point, norm, _, _ = s.tree.ray_cast(Vector(origin),Vector(-ray),165)
        if point is None:continue
        root = np.array(point)-s.center
        x,_,z = root
        u = abs(x)
        lip = 51+.17*u < -y < 56+.26*u and 1.8<u<26 and z<105
        chin = u<29 and -y>85+7*np.exp(-((u-12)/7)**2)
        cheek = u>25+rng.normal(0,1.4) and -y>101-.99*u+rng.normal(0,3.7)
        sideburn = u>58 and 24<z<51 and -y<67
        if not (lip or chin or cheek or sideburn):continue
        if z<max(23,79-.92*max(0,u-17)) or -y>116-.0056*u*u:continue
        out = np.array(norm)
        if np.dot(out,ray)<.18:continue
        # Whiskers point out of the skin first, then bend along the jaw.
        aim = np.array([np.sign(x)*(.75 if lip else -.23),-.78,.18])
        slope = unit(aim-out*np.dot(aim,out))
        tangent = np.cross(out,slope)
        tilt = rng.normal(0,.18)
        d = slope*cos(tilt)+tangent*sin(tilt)
        span = rng.uniform(.72,1.16)*(6.7 if lip else 14*(.6+.4*ease((-y-33)/58)))
        t = np.linspace(0,1,5)[:,None]
        path = root-.085*out+span*(t*d*.88+(.24*t+.24*(1-np.exp(-4*t)))*out)
        pts.append(path+.26*sin(t*pi)*tangent*rng.normal())
        attr.append([int(lip),*np.clip(np.rint(127+127*out),0,254)])
        if len(pts)==2950:break
    return np.stack(pts),np.array(attr,dtype='u1')


def bake(who,args):
    head = MODELS/f'head-{who}.glb'
    body = MODELS/f'body-{who}.glb'
    s = Scalp(args.head or head,args.material,args.body or body)
    if getattr(args,"profile",None) is not None:
        s.set_profile(args.profile)
    output = args.out or MODELS/f'hair-{who}.bin'
    cuts = [('long',2632,24),('short',2552,15),('bob',1656,17),('curly',1760,24),
            ('bun',1632,20),('spiky',2224,11),('cap',2240,10),('beard',2950,5)]
    # Keep the previous bake available until every style has validated.
    temporary = output.with_suffix('.baking')
    with temporary.open('wb') as f:
        f.write(struct.pack('<4s3fI',b'EGH3',*(s.center*.001),len(cuts)))
        for i,(name,n,k) in enumerate(cuts):
            q,attr = beard(s) if name=='beard' else comb(s,name,n,k,771+i)
            assert np.isfinite(q).all() and abs(q).max()<990
            f.write(struct.pack('<8sII',name.encode(),len(q),k))
            f.write(attr.tobytes())
            f.write(np.rint(q*32).astype('<i2').tobytes())
            print(name,len(q),k,'longest span mm',round(np.linalg.norm(np.diff(q,axis=1),axis=2).max(),1))
    assert temporary.stat().st_size<=2_000_000
    temporary.replace(output)
    print(output,output.stat().st_size,'bytes')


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
