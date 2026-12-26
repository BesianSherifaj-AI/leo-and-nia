"""Sew the dressed MPFB helper to a bound neckline, cuffs, chinos and court shoes."""
import io
import numpy as np
from PIL import Image

pi = np.pi


def unit(v):
    return v / np.maximum(1e-9, np.linalg.norm(v, axis=-1, keepdims=True))


def ramp(x, a, b):
    t = np.clip((x - a) / (b - a), 0., 1.)
    return t*t*(3-2*t)


def smooth(p, steps=1):
    for _ in range(steps):
        p = (np.roll(p, 1, 0) + 2*p + np.roll(p, -1, 0)) * .25
    return p


def mix(a, b, t):
    return a + (b-a)*t


def border(m):
    """Recover oriented loops even where the source has split UVs."""
    _, ix, remap = np.unique(m['p'].round(7), axis=0, return_index=True, return_inverse=True)
    tri = remap.ravel()[m['t']]
    edges = set()
    for a, b in zip(tri.flat, tri[:, [1, 2, 0]].flat):
        if (b, a) in edges:
            edges.remove((b, a))
        else:
            edges.add((a, b))
    follow = dict(sorted(edges))
    result = []
    while follow:
        v = next(iter(follow))
        path = [v]
        while (v := follow.pop(v)) != path[0]:
            path.append(v)
        result.append(ix[path])
    return result


class Cloth:
    def __init__(self, bones):
        self.bones = list(bones)
        self.rows = []
        self.faces = []
        self.n = 0

    def weights(self, n, **groups):
        w = np.zeros((n, len(self.bones)))
        for k, x in groups.items():
            w[:, self.bones.index(k)] = x
        return w

    def read(self, m):
        return self.weights(len(m['p']), **m['w'])

    def add(self, p, w, uv):
        self.rows.append((p, w, uv))
        idx = np.arange(self.n, self.n+len(p))
        self.n += len(p)
        return idx

    def row(self, p, w, v, span=(.01, .99)):
        uv = np.column_stack((np.linspace(*span, len(p)+1), np.full(len(p)+1, v)))
        return self.add(np.vstack((p, p[0])), np.vstack((w, w[0])), uv)

    def sew(self, a, b, flip=False):
        # Zipper between differently sampled rings without T junctions.
        n, m = len(a)-1, len(b)-1
        i = j = 0
        while i < n or j < m:
            if (i+1)*m <= (j+1)*n:
                tri = (a[i], b[j], a[i+1])
                i += 1
            else:
                tri = (a[i], b[j], b[j+1])
                j += 1
            self.faces.append(tri[::-1] if flip else tri)

    def mesh(self):
        p, w, uv = (np.concatenate(a) for a in zip(*self.rows))
        w /= np.maximum(1.e-9, w.sum(1, keepdims=True))
        return dict(p=p, uv=uv, t=np.asarray(self.faces, dtype=int),
                    w={k: w[:, j] for j, k in enumerate(self.bones) if w[:, j].any()}, d={})


def close(a):
    return np.append(a, a[0])


def align(p, path, target):
    return np.roll(path, -np.argmin(np.linalg.norm(p[path] - target, axis=1)))


def tension(u,v):
    """Low, tapered compression folds. The albedo and relief follow the cut."""
    x = u-.503
    def fold(curve, width, center, reach):
        t = (v-curve)/width
        return (np.exp(-t*t)-.74*np.exp(-((t-.98)/.78)**2))*np.exp(-((x-center)/reach)**2)
    return (fold(.626-.21*x+.012*np.sin(24*x), .009,-.087,.074)
            +.84*fold(.585-.26*x+.017*np.sin(9*x), .011,.092,.099)
            +.76*fold(.547+.32*x+.012*np.cos(22*x), .010,-.115,.072)
            +.69*fold(.468-.36*x-.012*np.cos(14*x), .012,.146,.063)
            +.68*fold(.488+.58*x+.009*np.sin(25*x), .014,-.152,.059)
            +.56*fold(.645+.06*x-.012*np.cos(26*x), .010,.107,.086))


def drape(shirt, leo):
    """Refine the long spans of the cloth, leaving all the sewn edges alone."""
    p,t = shirt['p'],shirt['t']
    pairs = t[:,[[0,1],[1,2],[2,0]]].reshape(-1,2)
    edges, inv, count = np.unique(np.sort(pairs,1),axis=0,return_counts=True,return_inverse=True)
    order = np.argsort(inv.ravel())
    run = count.cumsum()-count
    a,b = edges.T
    x,y,z = ((p[a]+p[b])*.5).T
    score = np.linalg.norm(p[a]-p[b],axis=1)
    score *= (count==2)*(y>.99)*(y<1.385)*(np.abs(x)<.208)
    score *= 1 + .8*(y<1.175) + .4*(z>.04)
    # Split both incident triangles. Disjoint pairs keep the pattern simple.
    used = np.zeros(len(t),bool)
    chosen = []
    for k in np.argsort(-score):
        if score[k]<=0 or len(chosen)>=404:
            break
        pair = order[run[k]:run[k]+2]//3
        if not used[pair].any():
            used[pair] = True
            chosen.append(k)
    first = run[chosen]
    halves = order[np.stack((first,first+1),1)].ravel()
    i,j = edges[chosen].T
    def mid(v):
        return np.concatenate((v,(v[i]+v[j])*.5))
    for attr in ('p','uv'):
        shirt[attr] = mid(shirt[attr])
    shirt['w'] = {k:mid(v) for k,v in shirt['w'].items()}
    v = t[halves//3]
    a,b,c = np.take_along_axis(v,(halves[:,None]+np.arange(3))%3,1).T
    m = len(p)+np.arange(len(chosen)).repeat(2)
    shirt['t'] = np.vstack((t[~used],np.stack((a,m,c),1),np.stack((m,b,c),1)))

    # Bias-cut folds run in from the hip and dissolve across the centre.
    # Keep the shoulder cap full and the uncompressed front of the shirt smooth.
    x,y,z = shirt['p'].T
    u = np.abs(x)
    def crease(d,width):
        return np.exp(-(d/width)**2)-.72*np.exp(-((d+width*1.3)/width)**2)
    near = ramp(y,.981,1.026)*ramp(y,1.373,1.305)
    gather = .0065*crease(y-1.025-.34*x-.023*np.cos(12*x),.016)
    gather += .0048*crease(y-1.119+.43*x-.034*np.cos(16*x),.017)
    gather += .0041*crease(y-1.165+.61*u+.025*np.sin(9*x),.014)*ramp(u,.045,.125)
    gather += .005*crease(y-1.186-.55*u+.012*np.sin(14*x),.021)*ramp(u,.058,.136)
    gather += .0026*np.sin(52*x+8*y+6*z)*ramp(y,1.04,1.2)
    gather *= near*ramp(u,.207,.142)*(.28+.72*ramp(abs(z-.021),.013,.077))
    outward = unit(np.stack((x,x*0,z-.022),1))
    panel = tension(*shirt['uv'].T)*near*ramp(u,.205,.157)*ramp(z,.014,.067)
    shirt['p'] += outward*(.69*gather+.0034*panel)[:,None]
    cap = np.exp(-((u-.183)/.079)**2)*np.exp(-((y-1.354)/.071)**2)
    cap *= ramp(y,1.422,1.379)*ramp(u,.13,.167)*ramp(u,.265,.221)
    shirt['p'] += outward*(cap*(.006 if leo else .002))[:,None]


def top(who, parts, joints):
    leo = who == 'leo'
    shirt, arms = parts['Shirt'], parts['Arms']
    s, a = Cloth(joints), Cloth(joints)
    skin = arms['p']
    sw = a.read(arms)
    armholes = border(arms)
    neck = max(armholes, key=lambda x: skin[x, 1].mean())
    # Leave the original join to the head intact. Only the visible neck remains.
    keep = arms['t'][skin[arms['t'], 1].mean(1)<1.33]
    used, tris = np.unique(keep, return_inverse=True)
    a.add(skin[used], sw[used], arms['uv'][used])
    a.faces.extend(tris.reshape(-1, 3))
    neck = align(skin, neck[::-1], [0, 1.44, .10])
    np0, nw = skin[neck], sw[neck]
    # Fit a crew neck to the jaw/neck seam. Slope down toward the sternum.
    angle = np.arange(len(neck))*2*pi/len(neck)
    x, z = np.sin(angle), np.cos(angle)
    depth = (.062 if leo else .065)
    rim = np.column_stack((x*(.093 if leo else .095),
                           (1.458 if leo else 1.451)-(.026 if leo else .037)*z.clip(0)**2 - .007*z,
                           .013 + depth*z))
    # An annular island keeps texel density on the upright throat and the
    # nearly horizontal shoulder. Leave the arm and hand charts untouched.
    radial = np.stack([x,z],1)
    def skin_uv(r):
        return [.5,.15]+radial*r
    prev = a.add(np0, nw, skin_uv(.065))
    rw = s.weights(len(rim), spine_03=.65, neck_01=.13,
                   clavicle_l=.22*ramp(x,-.65,.65), clavicle_r=.22*ramp(x,.65,-.65))
    # Ease the slope into the shoulder and retain the small hollow between
    # the clavicles. The original two boundary rings remain coincident.
    mid = mix(np0,rim,.52)
    mid[:,1] -= .0036*x*x
    mid[:,2] -= .0025*z.clip(0)**2*np.exp(-(mid[:,0]/.021)**2)
    half = a.add(mid, mix(nw,rw,.52), skin_uv(.102))
    a.sew(close(prev), close(half))
    prev = half
    target = a.add(rim, rw, skin_uv(.137))
    a.sew(close(prev), close(target))

    # The shirt helper uses a very small sub-region of the MPFB atlas.
    # Weld it for shaping, then carry the original per-corner UVs to the cloth.
    P, ix, inv = np.unique(shirt['p'].round(7), axis=0, return_index=True, return_inverse=True)
    inv = inv.ravel()
    W = s.read(shirt)[ix]
    rings = [inv[v] for v in border(shirt)]
    yoke = max(rings, key=lambda v: P[v,1].mean())
    bottom = min(rings, key=lambda v: P[v,1].mean())
    bottom = align(P, bottom, [0, .98, .16])
    assert len(bottom)==38
    # Round off the stair-step hem and remove the flare from shoulder fitting.
    bm = len(bottom)
    b = np.arange(bm)*2*pi/bm
    hem = np.stack(((.169 if leo else .161)*np.sin(b),
                    .978-.004*np.cos(2*b)+.002*np.sin(b),
                    .025+(.118 if leo else .119)*np.cos(b)), 1)
    belt = s.weights(bm, pelvis=.73, spine_01=.22, soft_belly=.05)
    P[bottom], W[bottom] = hem, belt
    yoke = align(P, yoke, [0, 1.42, .12])
    yp = smooth(P[yoke],2)
    front = ramp(yp[:,2],.012,.084)
    center = ramp(abs(yp[:,0]),.157,.032)
    yp[:,1] = 1.434-center*(.012+.034*front) - .005*ramp(abs(yp[:,0]),.17,.21)
    yp[:,2] = mix(.012+(yp[:,2]-.012)*1.07, -.064+.162*front, center)
    P[:,1] -= .024*ramp(P[:,1],1.322,1.417)*ramp(P[:,2],.01,.087)*ramp(abs(P[:,0]),.152,.04)
    P[yoke] = yp

    # Replace the coarse sleeve ends with turned fabric. Both sides of a
    # skin/clothing seam use exactly the same positions and skinning weights.
    length = .204 if leo else .184
    radius = .052 if leo else .045
    cuffs = []
    for side, sign in [('l', 1), ('r', -1)]:
        sh, el = joints['upperarm_'+side], joints['lowerarm_'+side]
        axis = unit(el-sh)
        edge = max(armholes, key=lambda v: sign*skin[v,0].mean())
        sleeve = max(rings, key=lambda v: sign*P[v,0].mean())
        # Finish above the elbow. Let the forearm turn inside the sleeve
        # without dragging the fabric over the moving point of the elbow.
        edge = np.roll(edge[::-1],1)
        cp, cw = skin[edge], sw[edge]
        phase = np.arange(len(edge))*2*pi/len(edge)
        u = unit(np.cross(axis,[0.,0.,1.]))
        v = np.cross(u,axis)
        delta = cp-sh
        phi = np.unwrap(np.arctan2(delta@v, delta@u))
        phase = phase + (phi-phase).mean()
        direction = np.outer(np.cos(phase),u)+np.outer(np.sin(phase),v)
        normal = direction*(1+.022*np.cos(phase*2))[:,None]
        end = sh + length*axis + normal*radius
        sleeve = align(P, sleeve, end[0])
        # Compress length along the grain, keeping the shoulder cap in place.
        dist = (P-sh)@axis
        arm = sum(W[:,s.bones.index(k+'_'+side)] for k in ('upperarm','soft_upperarm','lowerarm'))
        t = np.clip((dist-.022)/.243,0.,1.)*ramp(arm,.17,.69)
        P -= np.outer(t*(.268-length+.018),axis)
        w = s.weights(len(edge), **{'upperarm_'+side:.78,'soft_upperarm_'+side:.22})
        P[sleeve] = end[::2] - .020*axis
        W[sleeve] = w[::2]
        # The return and the short exposed upper arm share a weighted ring.
        start = sh+(length-.002)*axis + direction*(radius-.008)
        uv0 = arms['uv'][edge]
        offset = np.array([.015*sign,0.])
        prev = a.add(start,w,uv0+offset)
        for frac in (.45,.78):
            mid = mix(start,cp,frac)
            mid += .0018*np.sin(frac*pi)*direction
            row = a.add(mid,mix(w,cw,frac*frac),uv0+offset*(1-frac))
            a.sew(close(prev),close(row))
            prev = row
        a.sew(close(prev),close(a.add(cp,cw,uv0)))
        cuffs.append((sleeve, end, w, axis, start))
    parts['Arms'] = a.mesh()
    fixed = np.zeros(len(P), bool)
    for ring in rings:
        fixed[ring] = True
    t = inv[shirt['t']]
    links = np.unique(np.vstack((t[:,[0,1]],t[:,[1,2]],t[:,[2,0]])),axis=0)
    i, j = links.T
    deg = np.bincount(i)
    for _ in range(4):
        avg = np.stack([np.bincount(i, weights=attr[j])/np.maximum(1,deg) for attr in P.T],1)
        P[~fixed] = mix(P[~fixed], avg[~fixed], .36)
    X,Y,Z = P.T
    # Smooth the waistband into a lightly fitted shirt. Fold depth tapers
    # toward the profile so the silhouette stays rounded.
    mid = ramp(Y,1.205,1.102)*ramp(np.abs(X),.214,.176)
    mid[fixed]=0.
    width = np.interp(Y,[.978,1.083,1.20],[.169,.151,.169] if leo else [.161,.135,.156])
    depth = np.interp(Y,[.978,1.083,1.20],[.118,.113,.122] if leo else [.119,.093,.107])
    center = np.interp(Y,[.978,1.125,1.2],[.025,.029,.026] if leo else [.025,.055,.054])
    theta = np.arctan2(X/width,(Z-center)/depth)
    X[:] = mix(X,width*np.sin(theta),mid*.93)
    Z[:] = mix(Z,center+depth*np.cos(theta),mid*.93)
    # Stretch lines fan out from the sides. The larger folds gather at the hem.
    side = np.abs(X)
    pleat = (.0055*np.sin(74*Y+13*X+1.75*np.sin(18*X))+.002*np.cos(122*Y-21*X))
    f = ramp(Y,.98,1.035)*ramp(Y,1.26,1.09)
    f *= .75*(.52+.48*ramp(side,0,.104))*(1-.60*ramp(side,.098,.163))
    move = f*(.008+pleat) + .005*ramp(Y,1.03,1.18)*ramp(Y,1.43,1.34)*ramp(side,.24,.16)
    move[fixed]=0
    P += unit(np.stack((X,np.zeros(len(P)),Z-.023),1))*move[:,None]
    uv = (shirt['uv']-[.817,.011])*[17.85,16.2] + [.008,.009]
    ix0=s.add(P[inv],W[inv],uv)
    s.faces.extend(ix0[shirt['t']])
    for sleeve, corr, w, axis, start in cuffs:
        prev = s.row(P[sleeve],W[sleeve],.731)
        # Two rows of stitching and a tucked return at each sleeve.
        for off, v in [(-.016,.745),(-.002,.795),(0,.81)]:
            row = s.row(corr+axis*off,w,v)
            s.sew(prev,row)
            prev=row
        final = s.row(start,w,.844)
        s.sew(prev,final)
    # Bridge the shoulders to a raised, rib-bound collar.
    outward = np.stack((x,.35+np.zeros_like(x),z),1)
    strip = [(.0,0,.995),(.0015,.002,.973),(.003,.0026,.962),
             (.009,.0022,.910),(.011,.0012,.898),(.013,-.0007,.887)]
    prev = None
    for width, lift, v in strip:
        pos = rim + width*outward + [0,lift-width*1.02,0]
        row = s.row(pos,rw,v)
        if prev is not None:
            s.sew(prev,row)
        prev = row
    # Interpolate by index around the opening, starting at the centre front.
    yref = np.roll(yoke[::-1],1)
    q = np.arange(len(yref))*len(pos)/len(yref)
    q0 = q.astype(int)
    near = mix(pos[q0], pos[(q0+1)%len(pos)], (q-q0)[:,None])
    near_w = mix(rw[q0], rw[(q0+1)%len(rw)], (q-q0)[:,None])
    for t0 in (.34,.68):
        y = mix(near,P[yref],t0)
        y[:,1] += .004*np.sin(t0*pi)*ramp(np.abs(y[:,0]),.07,.13)
        row = s.row(y,mix(near_w,W[yref],t0),.735-.03*t0)
        s.sew(prev,row)
        prev=row
    s.sew(prev, s.row(P[yref],W[yref],.704))
    # Cover the waistband with a double-fold hem. The return is the actual join.
    prev = s.row(P[bottom],W[bottom],.731)
    for dy, scale, v in [(-.002,1.008,.745),(-.016,1.012,.798),(-.019,1,.810),(-.019,.96,.831)]:
        point = (hem-[0,0,.025])*[scale,1,scale]+[0,dy,.025]
        row = s.row(point,belt,v)
        s.sew(prev,row)
        prev=row
    shirt = s.mesh()
    # Relax both sides of the old open shoulder edge together. Keep the
    # ribbing, cuff and all actual skin boundaries pinned to their patterns.
    pos,ids,inv = np.unique(shirt['p'].round(7),axis=0,return_index=True,return_inverse=True)
    pos = shirt['p'][ids].copy()
    inv = inv.ravel()
    tris = inv[shirt['t']]
    edges = np.vstack((tris[:,[0,1]],tris[:,[1,2]],tris[:,[2,0]]))
    i,j = np.unique(edges,axis=0).T
    count = np.maximum(np.bincount(i,minlength=len(pos)),1)
    amt = .55*ramp(pos[:,1],1.32,1.38)
    for side in 'lr':
        sh,el = joints['upperarm_'+side],joints['lowerarm_'+side]
        ax = unit(el-sh)
        axlen = (pos-sh)@ax
        amt += .16*ramp(axlen,.05,.107)*ramp(np.linalg.norm(pos-sh-axlen[:,None]*ax,axis=1),.105,.068)
    pinned = (shirt['uv'][:,1]>.737)
    amt[np.unique(inv[pinned])] = 0
    for _ in range(5):
        avg = np.stack([np.bincount(i,weights=c[j],minlength=len(pos))/count for c in pos.T],1)
        pos = mix(pos,avg,amt[:,None])
    shirt['p'] += (pos-shirt['p'][ids])[inv]
    # Re-establish the sleeve's round section after smoothing. Shortening the
    # helper also put elbow weights on the biceps, which pinched raised arms.
    for side in 'lr':
        sh = joints['upperarm_'+side]
        axis = unit(joints['lowerarm_'+side]-sh)
        d = shirt['p']-sh
        along = d@axis
        radial = d-np.outer(along,axis)
        arm = sum(shirt['w'][k+'_'+side] for k in ('soft_upperarm','upperarm','lowerarm'))
        f = ramp(along,.041,.123)*ramp(arm,.39,.79)
        f *= ramp(np.linalg.norm(radial,axis=1),.099,.070)
        f *= ramp(along,length-.018,length-.026)
        f[pinned]=0
        r = radius+.006*ramp(along,length-.018,.071)
        shirt['p'] += f[:,None]*(unit(radial)*r[:,None]-radial)
        for name,weights in shirt['w'].items():
            target = .78 if name=='upperarm_'+side else .22 if name=='soft_upperarm_'+side else 0
            weights[:] = mix(weights,target,f)
    # Round the transition into the deltoid without moving the arm/skin join.
    blend = .38*ramp(abs(pos[:,0]),.14,.19)*ramp(abs(pos[:,0]),.339,.291)
    blend *= ramp(pos[:,1],1.15,1.22)*ramp(pos[:,1],1.461,1.421)
    blend[np.unique(inv[pinned])] = 0
    pos = shirt['p'][ids].copy()
    for _ in range(2):
        avg = np.stack([np.bincount(i,weights=c[j],minlength=len(pos))/count for c in pos.T],1)
        pos = mix(pos,avg,blend[:,None])
    shirt['p'] += (pos-shirt['p'][ids])[inv]
    drape(shirt,leo)
    parts['Shirt']=shirt
    return point,belt

def trousers(who, parts, joints, hem, belt):
    leo = who == 'leo'
    s = Cloth(joints)
    n = len(hem)
    b = np.arange(n)*2*pi/n
    x,z = np.sin(b), np.cos(b)
    def hip(points):
        # Share the inseam between the thighs. Leaving the centre vertices
        # fixed to the pelvis pulls a point out of the seat when sitting.
        x,y,z = points.T
        lift = ramp(y,.955,.727)
        thigh = lift*(.81+.16*ramp(abs(x),.012,.111))
        blend = ramp(x,-.066,.066)
        seat = .57*ramp(-z,.005,.098)*ramp(y,.954,.85)
        return s.weights(len(y),pelvis=(1-thigh)*(1-seat),
                         thigh_l=thigh*blend, thigh_r=thigh*(1-blend),
                         soft_glute_l=(1-thigh)*seat*blend, soft_glute_r=(1-thigh)*seat*(1-blend))

    last = s.row(hem,belt,.01)
    for y,rx,rz in [(.947,.164,.116),(.935,.167,.119),(.919,.172,.121),
                    (.89,.180,.123),(.858,.185,.123),(.824,.186,.117)]:
        rx += (0 if leo else .006)*ramp(y,.96,.88)
        # Front and seat run smoothly into the two leg pieces.
        p = np.column_stack((rx*x, np.full(n,y), .018 + rz*z*(1+.23*x*x)))
        w = hip(p)
        row = s.row(p,w,.01+(.959-y)*1.6)
        s.sew(last,row)
        last=row
    # The centre-front and back edges meet along one continuous gusset.
    mid = n//2
    f = np.arange(1,7)/7
    gusset = np.column_stack((f*0, .824-.061*np.sin(pi*f), .018+.117*np.cos(pi*f)))
    for side,sign in [('l',1),('r',-1)]:
        nleg = mid + 1 + len(gusset)
        # Each leg is cut on its inseam, with a single outseam down the side.
        a = np.arange(nleg)*2*pi/nleg - pi/2
        u,v = np.sin(a),np.cos(a)
        order = np.arange(mid+1)*sign
        gp = np.concatenate((gusset[3::-1],p[order],gusset[:3:-1]))
        gw = hip(gp)
        prev = s.row(gp,gw,.26)
        for y in [.795,.77,.750,.730,.706,.675,.64,.60,.565,.542,.531,.519,.506,.493,.481,.469,.457,
                  .439,.412,.376,.335,.29,.248,.212,.192,.181,.17,.161,.152,.142,.134,.126,.122,.113,.11]:
            knee = np.exp(-((y-.505)/.055)**2)
            ankle = np.exp(-((y-.169)/.049)**2)
            t = [ .11,.19,.29,.365,.46,.52,.575,.68,.75 ]
            rx = np.interp(y,t,[.054,.055,.062,.069,.064,.065,.067,.083,.089])
            rz = np.interp(y,t,[.057,.061,.069,.075,.070,.074,.079,.095,.102])
            if not leo:
                rx *= .96
                rz *= .96
            cx = np.interp(y,[.11,.51,.75],[.103,.102,.093])
            cz = np.interp(y,[.11,.36,.505,.62,.75],
                           [joints['foot_'+side][2],-.024 if leo else -.003,.002 if leo else .021,.018,.023])
            # Compressed diagonals behind the knee and stacked breaks over the shoe.
            d = (.0036*np.sin(115*y+2.7*u+sign*.55)*knee*(.65-.38*v) +
                 .0032*np.sin(119*y+2.1*sign*u+v)*ankle +
                 .0022*np.sin(53*y-2*sign*u+1.3*v)*ramp(y,.125,.27))
            if y < .128:
                d = (.002 if .112<y<.126 else 0.)
            # Slightly square off the pressed front and back.
            q = np.stack((sign*(cx+(rx+d)*u),np.full(nleg,y),cz+(rz+d)*v*(1+.09*u*u)),1)
            if y>.706:
                f = .96*ramp(y,.706,.835)
                q[:,1] = min(y,.741)
                q = mix(q,gp,f)
            bend = ramp(y,.445,.569)
            flesh = (.48 if leo else .62)*ramp(abs(y-.507),.03,.115)
            flesh *= ramp(y,.13,.27)*ramp(y,.80,.67)
            boot = .62*ramp(y,.191,.108)
            qw = s.weights(nleg, **{'thigh_'+side:bend*(1-flesh), 'soft_thigh_'+side:bend*flesh,
                                    'calf_'+side:(1-bend)*(1-flesh-boot),
                                    'soft_calf_'+side:(1-bend)*flesh,'foot_'+side:boot})
            if y>.68:
                qw = mix(qw,hip(q),ramp(y,.68,.767))
            row = s.row(q,qw,.26+(.824-y)*.996)
            s.sew(prev,row,sign<0)
            prev=row
        # Fold inward against the sneaker collar so the inside stays closed.
        inner = q.copy()
        inner[:,0] = sign*(.103+.026*u)
        inner[:,1] = .114
        inner[:,2] = joints['foot_'+side][2] + .027*v
        row = s.row(inner,qw,.989)
        s.sew(prev,row,sign<0)
        # Hidden inside the shoe. A short return keeps deep ankle flexion opaque.
        inner = inner.copy()
        inner[:,1] = .096
        wi = s.weights(nleg,**{'foot_'+side:1})
        rim = s.row(inner,wi,.998)
        s.sew(row,rim,sign<0)
        center = s.add(inner.mean(0,keepdims=True),wi[:1],np.array([[.5,.99]]))[0]
        for aa,bb in zip(rim,rim[1:]):
            s.faces.append((aa,center,bb) if sign>0 else (bb,center,aa))
    parts['Pants'] = s.mesh()


def shoes(who, parts, joints, far=False):
    s=Cloth(joints)
    # Stations around the lasted sole, toe to heel on the outer edge and back.
    outline = np.array([(0,207),(20,205),(38,196),(50,177),(55,146),(55,116),
                        (50,87),(47,54),(45,17),(44,-17),(40,-42),(29,-60),(15,-67),
                        (0,-69),(-15,-67),(-29,-60),(-39,-42),(-41,-17),(-39,17),
                        (-38,54),(-42,87),(-49,116),(-51,144),(-48,177),(-37,196),(-20,205)],float)*.001
    n = len(outline)
    scale = 1 if who=='leo' else .94
    x,z = outline.T*scale
    rad = np.arange(n)*2*pi/n
    for side, sign in [('l',1),('r',-1)]:
        foot = joints['foot_'+side]
        ball = joints['ball_'+side]
        def verts(x,y,z):
            x,y,z = np.broadcast_arrays(x,y,z)
            shift = (ball[0]-foot[0])*ramp(z,.012,ball[2]-foot[2])
            p = np.stack((foot[0]+sign*x+shift, y, foot[2]+z),1)
            bend = ramp(p[:,2],ball[2]-.036,ball[2]+.031)
            return p, s.weights(len(p),**{'foot_'+side:1-bend,'ball_'+side:bend})
        lift = .012*ramp(z,.139,.208) + .003*ramp(z,-.046,-.07)
        # Low-profile rubber sole, piping, toe bumper and leather upper.
        profiles = [(0,.93,.955),(.0035,1,.925),(.009,1.01,.865),(.022,1,.755),
                    (.024,.996,.735),(.026,.975,.713),(.027,.94,.686),(.035,.948,.627),(.045,.899,.568)]
        prev = None
        # Preserve the heel, ball, toe and rolled outsole at distance. Dropping
        # whole rows avoids the tiny folded triangles a collapsed lace leaves.
        if far:
            profiles = [profiles[k] for k in (0,1,2,3,6)]
        for y,sc,v in profiles:
            p,w = verts(sc*x,y+lift,.064+(z-.064)*sc)
            row = s.row(p,w,v)
            if prev is None:
                center = s.add(*verts([0],0,.064),np.array([[.5,.995]]))[0]
                for aa,bb in zip(row,row[1:]):
                    s.faces.append((aa,center,bb) if sign>0 else (bb,center,aa))
            else:
                s.sew(prev,row,sign>0)
            prev = row
        tongue = []
        for a,b,y,h,v in [(.18,.10,.069,.015,.50),(.34,.24,.085,.020,.405),
                          (.50,.55,.101,.017,.315),(.77,.83,.122,.015,.206),
                          (.93,.966,.132,.012,.142),(1,1,.135,.01,.103)]:
            if far and a not in (.18,.50,1):
                continue
            xx = mix(.91*x,.042*np.sin(rad),a)
            zz = mix(.064+(z-.064)*.91,.049*np.cos(rad),b)
            yy = y - h*ramp(z,.015,.181) + .004*ramp(-z,.029,.066)
            p,w = verts(xx,yy,zz)
            tongue.append((v,p,w))
            row = s.row(p,w,v)
            s.sew(prev,row,sign>0)
            prev = row
        center = s.add(*verts([0],.136,0),np.array([[.5,.011]]))[0]
        for aa,bb in zip(row,row[1:]):
            s.faces.append((aa,bb,center) if sign>0 else (bb,aa,center))
        if far:
            continue
        # Follow the actual sloping vamp surface. Flat woven laces keep the
        # same ball weights as the tongue, including when the toes flex.
        def vamp(i,v):
            for (va,pa,wa),(vb,pb,wb) in zip(tongue,tongue[1:]):
                if vb<=v<=va:
                    f = (v-va)/(vb-va)
                    return mix(pa[i],pb[i],f),mix(wa[i],wb[i],f)
            raise ValueError('Lace outside the upper')
        for k,v0 in enumerate((.220,.251,.284,.319,.355)):
            prev = None
            for i in range(-3,4):
                v = v0+.014*(i/3)*(-1)**k
                point, weight = vamp(i,v)
                along = vamp(i+1,v)[0] - vamp(i-1,v)[0]
                across = unit(vamp(i,v+.006)[0]-vamp(i,v-.006)[0])
                up = -sign*unit(np.cross(along,across))
                lift = .0026 if abs(i)<3 else -.0015
                center = point+lift*up
                pos = np.array([center+.00135*up, center+.0033*across,
                                center-.00135*up, center-.0033*across])
                row = s.row(pos,np.repeat(weight[None,:],4,axis=0),.037+.003*i,(.34,.41))
                if prev is not None:
                    s.sew(prev,row,flip=sign>0)
                if abs(i)==3:
                    cap = row[:4]
                    if i*sign<0:
                        cap = cap[::-1]
                    s.faces.extend([cap[[0,1,2]],cap[[0,2,3]]])
                prev=row
    parts['Far_Shoes' if far else 'Shoes']=s.mesh()

def encode(rgb, quality):
    out = io.BytesIO()
    Image.fromarray(np.clip(rgb,0,255).astype('uint8')).save(out,'WEBP',quality=quality,method=4)
    return out.getvalue()


def fabric(role,who):
    size = 512
    y,x = np.indices((size,size),dtype=float)
    rng = np.random.default_rng(11 + (who=='nia'))
    noise = rng.standard_normal((size,size))
    u, v = (x/size-.01)/.98, y/size
    def bead(d,width):
        return np.exp(-(d/width)**2)
    def thread(d,run):
        return (.8*bead(d,.86) - .63*bead(abs(d)-1.4,1.24))*(.65+.35*np.cos(run*1.13))
    if role=='Shoes':
        # Suede pieces over a warm canvas upper, raised piping, and gum edging.
        base = (203,194,173) if who=='leo' else (226,220,207)
        c = np.zeros((size,size,3)) + base
        a = np.minimum(u,1-u)
        heel= .332+.026*np.cos(v*13)
        vamp= .113-.052*(v-.18)
        welt= .702+.004*np.cos(u*12)
        c[a>heel] = (152,139,119) if who=='leo' else (178,159,145)
        c[(a<vamp)&(v<.43)] = (164,153,131) if who=='leo' else (195,184,175)
        c[v<.176] = (85,76,68)
        c[(v<.070)&(u>.30)&(u<.45)] = (247,240,221)
        # Contrast heel tab, layered mudguard and tiny punched ventilation.
        c[(a>.444)&(v<.406)&(v>.152)] = (84,98,85) if who=='leo' else (158,98,83)
        toe = .443-.052*ramp(a,.05,.23)
        c[(v>toe)&(v<.67)&(a<.21)] *= .927
        cut = bead((v-toe)*512,1.3)*ramp(a,.235,.19)
        perforation = (.5+.5*np.cos(348*u))**4*(.5+.5*np.cos(247*v))**4
        holes = perforation*(v>.359)*(v<.435)*(a<.105)
        c -= (cut*22+holes*77)[:,:,None]
        # Shadows beneath the woven laces and the small bound eyelets.
        along = np.where(u>.5,u-1,u)*26/3
        for k,v0 in enumerate((.220,.251,.284,.319,.355)):
            dv = (v-v0-.014*along*(-1)**k)*512
            shade = bead(dv-1.,3.9)*ramp(abs(along),1.03,.77)
            eye = np.hypot((abs(along)-1)*57,dv)
            c -= (shade*45 + bead(eye,4.3)*91 - bead(eye-5,1.2)*22)[:,:,None]
        # Quarter panel follows the arch into the heel counter.
        arch = .502-.084*np.cos((a-.218)*13)
        panel = ramp(a,.100,.168)*ramp(a,.417,.316)
        inset = (v-arch)*512
        c -= ((bead(inset,1.6)*31+bead(inset,8)*8)*panel)[:,:,None]
        c += (panel*ramp(v,arch-.016,arch+.016))[:,:,None]*np.array([-8,-10,-13])
        c[v>welt] = (232,224,205)
        c[v>.887] = (96,79,61)
        c[v>.954] = (73,64,55)
        seam = thread(512*(a-heel),y)*(v<welt) + thread(512*(a-vamp),y)*(v<.43)
        seam += thread(512*(v-.748),x)+thread(512*(v-.87),x)
        seam += (thread(inset+3,x)-1.35*bead(inset,1.5))*panel
        seam -= 1.5*bead((v-welt)*512,1.8)
        h = .064*noise + .56*seam - .86*holes - .3*cut
        c += (3*noise+seam*23+np.sin(160*pi*u)*(v>.886)*7)[:,:,None]
    else:
        weave = np.cos(x*2.27)*np.sin(y*2.69) if role=='Shirt' else np.sin(1.87*(x+y))
        h = .075*noise + .115*weave
        c = 238 + noise*4 + weave*5
        if role=='Shirt':
            fold = tension(x/size,v)
            h += .85*fold
            c += 31*fold - 18*np.abs(fold)
            rib = np.sin(2*pi*u*124)
            h += .18*rib*(v>.883)
            c += (rib*6-19)*(v>.883)
            c -= 10*ramp(v,.731,.745)*ramp(v,.813,.796)
            seam = thread((v-.758)*512,x)+thread((v-.786)*512,x)+thread((v-.91)*512,x)
            seam -= 1.4*bead((v-.897)*512,2)
            side = (abs(x/size-.5)-.25-.035*((v-.55)/.19)**2)*512
            seam += (thread(side+1.8,y)-bead(side,1.25))*ramp(v,.35,.4)*ramp(v,.706,.675)
            # The two sleeve caps are set in with a shallow, curved topstitch.
            cap = (.183+.085*ramp(v,.19,.385))
            join = (abs(x/size-.503)-cap)*512
            stitch = ramp(v,.104,.179)*ramp(v,.394,.338)
            seam += (.78*thread(join-2,y)-.92*bead(join,1.16))*stitch
            c -= 9*bead(join,6)*stitch
            # Knit gathers near the waist, with the centre hanging free.
            waist = ramp(v,.45,.595)*ramp(v,.71,.684)*ramp(abs(u-.5),.026,.17)
            grain = 69*v+1.7*np.sin(u*19)+u*13
            h += .81*np.sin(grain)*waist
            c += (8.2*np.cos(grain)-5)*waist
            c -= 65*ramp(v,.812,.831)*(v<.846)
            c -= 48*ramp(v,.963,.995)
        else:
            # Double outseam, fly and topstitched slanted side pockets.
            down = ramp(v,.252,.28)
            edge = abs(u-.5)
            seam = (thread((edge-.007)*512,y)-1.1*bead(edge*512,1.2))*down
            seam += thread((v-.951)*512,x)
            edge = abs(np.minimum(u,1-u)-.25)
            seam += (thread((edge-.006)*512,y)-bead(edge*512,1.1))*(1-down)
            pocket = (np.minimum(u,1-u) - (.157+.39*v))*512
            seam += (thread(pocket-2,y)-1.5*bead(pocket,1.9))*ramp(v,.016,.04)*ramp(v,.20,.155)
            seam -= bead((np.minimum(u,1-u)-.017)*512,1.2)*ramp(v,.21,.174)
            # Narrow back welts, lifted pocket lips, twill wear above the knee.
            back = abs(u-.5)
            slot = (v-.112-.18*back)*512
            end = ramp(back,.038,.047)*ramp(back,.172,.158)
            seam += (thread(slot-2.5,x)-1.55*bead(slot,1.8))*end
            h += .44*bead(slot-4,3.8)*end
            thigh = bead((u-.253),.115)*bead(v-.442,.135)
            leg = bead((u-.245),.146)*bead(v-.772,.172)
            c += 10*thigh+6*leg-6*down
            c -= 16*ramp(v,.90,.967)
        h += .59*seam
        c = np.repeat((c+seam*22)[:,:,None],3,2)
    dy,dx = np.gradient(h)
    normal = unit(np.stack((-dx,dy,np.ones_like(h)),2))
    return {'map':encode(c,82),'normal':encode(normal*127+128,80)}


def dress(who,parts,joints):
    hem,belt = top(who,parts,joints)
    trousers(who,parts,joints,hem,belt)
    shoes(who,parts,joints)
    shoes(who,parts,joints,far=True)
    return {role:fabric(role,who) for role in ('Shirt','Pants','Shoes')}
