"""Grow both cuts on the dressed draft. Local design coordinates are mm about the eyes."""
from functools import lru_cache
from io import BytesIO

import numpy as np
from PIL import Image, ImageDraw

rad = np.deg2rad
sin, cos = np.sin, np.cos
PI = np.pi
HAIR_CHAINS = ('l', 'r', 'back', 'temple_l', 'temple_r', 'back_l', 'back_r')
_FRONT = (54, 146, 234)
_REAR = (60, 174, 290)


def extend_hair(joints, parts):
    """Fit the seven guides to the actual cut, including the interchangeable one."""
    center = (joints['eye_l'] + joints['eye_r'])*.5
    hair = parts['HairLong']
    xyz = (hair['p']-center)*1000
    for name in HAIR_CHAINS:
        for i, depth in enumerate(_REAR if name.startswith('back') else _FRONT, 1):
            key = f'hair_{name}_{i:02}'
            # Fit the pivot beneath the locks it controls, away from their tips.
            weight = hair['w'][key]*np.exp(-((xyz[:,1]+depth)/26)**2)
            pos = np.average(xyz, axis=0, weights=weight)
            pos[1] = -depth
            # The side guides have to clear the shoulder even if the player
            # only simulates the original three chains. Put their middle
            # hinges above the shoulder and inboard of the swinging locks.
            # The lower temple hinge sits just below the shoulder instead.
            if name.startswith('temple_'):
                if i == 2:
                    pos[0] *= .80
                    pos[1:] += [30, 22]
                elif i == 3:
                    pos[1] -= 16
            elif name.startswith('back_') and i == 2:
                pos[0] *= .69
                pos[1:] += [47, -18]
            joints[key] = center + pos*.001
    shirt = parts['Shirt']
    cloth = shirt['p'][shirt['t']]
    for cut in (hair, parts['Far_HairLong']):
        _shoulder_contact(cut, cloth, joints['head'])


def _shoulder_contact(cut, cloth, pivot):
    """Keep the lining seated while the layers above it can move freely."""
    # Estimate separation from the fitted top with a 4-way subdivision of
    # each facet. Points at shared edges use the same bound on either ribbon.
    p, w = cut['p'], cut['w']
    ids = np.flatnonzero(w['spine_03'] > .01)
    cloth = cloth[(cloth[:,:,1].max(1)>p[ids,1].min()-.06) &
                  (np.abs(cloth[:,:,0]).min(1)<.22)]
    bary = np.array([(i,j,4-i-j) for i in range(5) for j in range(5-i)])/4
    samples = np.unique((bary@cloth).reshape(-1,3), axis=0)
    gap = np.empty(len(ids))
    for start in range(0,len(ids),64):
        span = slice(start,start+64)
        # Keep peak temporary memory proportional to a small strip of locks.
        delta = p[ids[span],None,:]-samples
        gap[span] = np.sqrt(np.einsum('ijk,ijk->ij',delta,delta).min(1))
    # A nod sweeps a longer arc at the ends. Blend only the excess travel
    # onto the torso, preserving a small response even at a contact point.
    radius = np.linalg.norm(p[ids]-pivot,axis=1)
    allowance = np.maximum(.030,(gap-.0045)/np.maximum(.03,.35*radius))
    free = 1-w['head'][ids]-w['spine_03'][ids]
    ratio = np.minimum(1,allowance/np.maximum(free,1e-9))
    for key, weight in w.items():
        if key.startswith('hair_'):
            weight[ids] *= ratio
    w['spine_03'][ids] += free*(1-ratio)


def unit(p):
    return p / np.maximum(1e-9, np.linalg.norm(p, axis=-1, keepdims=True))


def ease(t):
    t = np.clip(t, 0, 1)
    return t*t*(3-2*t)


def drape(p, chain):
    """Skin neighbouring ribbons continuously, including duplicate seam vertices."""
    x, y, z = p.T
    depth = -y
    rear = chain == 'back'
    release = ease((depth-12)/58)*(chain != '')
    w = {'head': 1-release}
    if not release.any():
        return w
    # Keep the cloth as the main anchor where the locks rest on the shoulder.
    # Allow more swing at the ends and on the free face-framing strands.
    inner = 1-ease((abs(x)-70)/26)
    extra = np.where(rear, .10, .13*inner)
    hold = np.interp(depth,[60,106,165,229,303,399],[.42,.80,.89,.86,.80,.71])
    w['spine_03'] = release*ease((depth-30)/63)*(hold-extra)
    free = release-w['spine_03']
    for side, sign in (('l',1), ('r',-1)):
        for back in (False, True):
            if back:
                main, edge = 'back', 'back_'+side
                blend = ease((abs(x)-28)/46)
                active = rear & ((x>=0) if sign>0 else (x<0))
                heights = _REAR
            else:
                main, edge = side, 'temple_'+side
                blend = inner
                active = chain == side
                heights = _FRONT
            # Barycentric interpolation across two parallel three-joint rows.
            # At most three guide influences plus the torso. Before the head
            # fully releases, only the two first links can have any weight.
            s = np.interp(depth, [70, heights[1], heights[2]], [0,1,2])
            for i in range(3):
                along = np.maximum(0, 1-abs(s-i))
                across = np.minimum(along,np.maximum(0,blend-np.maximum(0,i-s)))
                for label, value in ((main,along-across),(edge,across)):
                    key = f'hair_{label}_0{i+1}'
                    w[key] = w.get(key, 0) + value*free*active
    return w


def webp(im):
    stream = BytesIO()
    im.save(stream, format='WEBP', quality=92, method=4, exact=True)
    return stream.getvalue()


@lru_cache(None)
def atlas():
    # A solid undercoat, two densities of locks, and sparse flyaways. A shared
    # colour variation follows the fibres so recolouring keeps their sheen.
    rng = np.random.default_rng(1453)
    out = Image.new('RGBA', (1024, 1024))
    for panel, count in enumerate((830, 390, 194, 35)):
        im = Image.new('RGBA', (512, 2048), (150, 146, 144, 255 if panel == 0 else 0))
        draw = ImageDraw.Draw(im)
        t = np.linspace(0, 1, 37)
        for _ in range(count):
            a = rng.uniform(-1.15, 1.15) if panel == 0 else rng.uniform(-.94, .94)
            slope, phase, kink = rng.uniform(-.12, .12), rng.uniform(-PI, PI), rng.uniform(-.05, .05)
            end = 1.03 if panel == 0 else min(.995, rng.uniform(.681, 1.048) - abs(a)**2*.080)
            y = t*end
            x = a + slope*y + kink*sin(9*y+phase) + .034*sin(5*y+2*a)
            if panel:
                x *= (.88 + .11*sin(4*y) - .52*ease((y-.52)/.51))
                x += .074*sin(11*y+phase)*ease((y-.64)/.31)
            v = int(np.clip(rng.normal(171 + 19*sin(a*9) + 13*sin(a*22), 31), 96, 242))
            # Narrow glints sit among overlapping darker fibres. The same
            # strand carries its colour as it tapers toward the free end.
            width = int(rng.integers(2,6))
            for k in (0, 12, 24):
                sl = slice(k,k+13)
                draw.line(list(zip(256+x[sl]*252, y[sl]*2048)), (v+3,v,v-2,255),
                          width=max(1,width-k//12) if panel else width)
        rgba = np.asarray(im.resize((256, 1024), Image.Resampling.LANCZOS)).copy()
        v, u = np.mgrid[0:1:1024j, -1:1:256j]
        # Longitudinal colour variation continues through each bend. Avoid
        # horizontal bands across neighbouring locks sharing the same map.
        path = u-.038*sin(5*v+2*u)
        shine = .89 + .113*sin(v*PI) + .11*sin(15*path) + .065*sin(41*path+v)
        shine += .048*sin(84*path-6*v) + .044*sin(7*v+12*path)
        if panel:
            shine += .11 - .24*np.abs(u)**2
            # A blunt band of card roots is especially visible at the part.
            roots = rng.uniform(-.012, .123, 256)
            root = ease((v-roots+.008)*15)
            # Fade outside fibres a little sooner than central ones. This
            # survives minification on the near-silhouette arches.
            tip = ease((.999-v-.073*u*u)/.137)
            rgba[:, :, 3] = rgba[:, :, 3]*root*tip
        rgba[:, :, :3] = np.clip(rgba[:, :, :3]*shine[:, :, None], 81, 246)
        out.paste(Image.fromarray(rgba), (256*panel, 0))
    # The last quarter of the undercoat carries the fine hairline, independent
    # of the much longer, denser locks. Vary the length of individual hairs,
    # not the length of entire tufts, to soften the forehead at close range.
    edge = Image.new('RGBA', (768, 768), (186, 183, 181, 0))
    draw = ImageDraw.Draw(edge)
    for _ in range(313):
        start = rng.uniform(-.12, 1.12)
        v = np.linspace(0, np.clip(rng.normal(.59+.048*sin(start*16), .183), .21, .99), 16)
        u = start + v*rng.normal(.058, .026) - .046*v*v + .014*sin(6*v+start*17)
        c = int(np.clip(rng.normal(178, 18), 132, 225))
        draw.line(list(zip(u*768, v*768)), (c+3,c,c-2,255), width=int(rng.integers(2,5)))
    edge = np.array(edge.resize((256, 256), Image.Resampling.LANCZOS))
    blend = ease(np.linspace(0, 1.91, 256))[:,None,None]
    solid = np.array(out.crop((0,768,256,1024)))
    edge = (edge*blend+solid*(1-blend)).astype(np.uint8)
    edge[:, :, :3] = np.clip(edge[:, :, :3], 142, 234)
    out.paste(Image.fromarray(edge),(0,768))
    return webp(out)


class Strips:
    def __init__(self, center):
        self.center, self.xyz, self.uv, self.tri, self.chain = center, [], [], [], []
        self.strand = []

    def add(self, xyz, u, v, chain='', reverse=False):
        rows, cols, _ = xyz.shape
        base = len(self.xyz)
        self.xyz.extend(xyz.reshape(-1, 3))
        # Unit secants keep the short segments at a curled tip influential.
        # A single derivative per triangle made the sheen jump at each bend.
        segments = unit(np.diff(xyz, axis=0))
        tangent = np.concatenate((segments[:1], segments[:-1]+segments[1:], segments[-1:]))
        self.strand.extend(unit(tangent).reshape(-1,3))
        self.chain.extend([chain]*(rows*cols))
        self.uv.extend(np.stack(np.broadcast_arrays(u, v), axis=-1).reshape(-1, 2))
        for r in range(rows-1):
            for j in range(cols-1):
                a = base + r*cols + j
                b, c, d = a+1, a+cols, a+cols+1
                self.tri.extend(((a, b, c), (b, d, c)) if reverse else ((a, c, b), (b, c, d)))

    def mesh(self, hair=False):
        p = np.array(self.xyz)
        chain = np.array(self.chain)
        w = drape(p, chain)
        result = dict(p=self.center+p*.001, t=np.array(self.tri, dtype=int),
                      uv=np.array(self.uv), w=w, d={})
        if hair:
            # The gradient of one ellipsoid is continuous across every lock,
            # including the duplicated vertices at the crown and part.
            guide = unit((p-[0,7,-78])/np.square([87,108,115]))
            back = chain == 'back'
            x,y,z = p.T
            # Transition to a rounded curtain at the nape and two convex
            # lobes over the shoulders. Keep the scalp guide on short locks.
            side = np.sign(x)
            outer = np.clip((abs(x)-96)/39,-.71,.98)
            wrap = np.where(back, x/151, side*outer)
            wrap += .13*sin(x*.185+1.3*sin(y*.034))+.046*sin(x*.395-y*.047)
            curtain = unit(np.stack([wrap, .14*np.sin(y*.037+x*.009),
                                     np.where(back, -.94, .94)], axis=1))
            blend = (ease((-y+17)/130)*(chain!=''))[:,None]
            guide = unit(guide*(1-blend)+curtain*blend)
            # Reverse the winding of folds, never the proxy normal of an
            # individual vertex. Adjacent ribbons can face opposite ways.
            t = result['t']
            a,b,c = p[t].transpose(1,0,2)
            flip = np.sum(np.cross(b-a,c-a)*guide[t].mean(1),axis=1)<0
            t[flip] = t[flip,::-1]
            result['n'] = guide
            strand = np.asarray(self.strand)
            invalid = np.linalg.norm(strand,axis=1)<.01
            strand[invalid] = [0,-1,0]
            result['strand'] = strand
        return result


def polar(angle, tilt):
    a, v = rad(angle), rad(tilt)
    return np.stack(np.broadcast_arrays(sin(a)*sin(v), cos(v), cos(a)*sin(v)), axis=-1)
