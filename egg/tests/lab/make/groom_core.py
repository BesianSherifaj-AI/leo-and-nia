"""Grow both cuts on the dressed draft. Local design coordinates are mm about the eyes."""
from functools import lru_cache
from io import BytesIO

import numpy as np
from PIL import Image, ImageDraw

rad = np.deg2rad
sin, cos = np.sin, np.cos
PI = np.pi


def unit(p):
    return p / np.maximum(1e-9, np.linalg.norm(p, axis=-1, keepdims=True))


def ease(t):
    t = np.clip(t, 0, 1)
    return t*t*(3-2*t)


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
    for panel, count in enumerate((810, 480, 234, 50)):
        im = Image.new('RGBA', (512, 2048), (150, 146, 144, 255 if panel == 0 else 0))
        draw = ImageDraw.Draw(im)
        t = np.linspace(0, 1, 37)
        for _ in range(count):
            a = rng.uniform(-1.15, 1.15) if panel == 0 else rng.uniform(-.94, .94)
            slope, phase, kink = rng.uniform(-.12, .12), rng.uniform(-PI, PI), rng.uniform(-.05, .05)
            end = 1.03 if panel == 0 else min(.995, rng.uniform(.713, 1.006) - abs(a)**2*.107)
            y = t*end
            x = a + slope*y + kink*sin(9*y+phase) + .034*sin(5*y+2*a)
            if panel:
                x *= (.88 + .11*sin(4*y) - .67*ease((y-.52)/.51))
                x += .043*sin(11*y+phase)*ease((y-.67)/.28)
            v = int(np.clip(rng.normal(174 + 16*sin(a*9) + 10*sin(a*22), 23), 107, 232))
            draw.line(list(zip(256+x*252, y*2048)), (v+3, v, v-2, 255), width=int(rng.integers(2, 6)))
        rgba = np.asarray(im.resize((256, 1024), Image.Resampling.LANCZOS)).copy()
        v, u = np.mgrid[0:1:1024j, -1:1:256j]
        # Longitudinal colour variation continues through each bend. Avoid
        # horizontal bands across neighbouring locks sharing the same map.
        path = u-.038*sin(5*v+2*u)
        shine = .95 + .065*sin(v*PI) + .057*sin(15*path) + .025*sin(41*path+v)
        if panel:
            shine -= .10*np.abs(u)**2
            # A blunt band of card roots is especially visible at the part.
            roots = rng.uniform(-.023, .066, 256)
            root = ease((v-roots+.006)*38)
            # Fade outside fibres a little sooner than central ones. This
            # survives minification on the near-silhouette arches.
            tip = ease((.999-v-.08*u*u)/.117)
            rgba[:, :, 3] = rgba[:, :, 3]*root*tip
        rgba[:, :, :3] = np.clip(rgba[:, :, :3]*shine[:, :, None], 98, 238)
        out.paste(Image.fromarray(rgba), (256*panel, 0))
    # The last quarter of the undercoat carries the fine hairline, independent
    # of the much longer, denser locks. Vary the length of individual hairs,
    # not the length of entire tufts, to soften the forehead at close range.
    edge = Image.new('RGBA', (768, 768), (186, 183, 181, 0))
    draw = ImageDraw.Draw(edge)
    for _ in range(284):
        start = rng.uniform(-.12, 1.12)
        v = np.linspace(0, np.clip(rng.normal(.65, .133), .32, .99), 16)
        u = start + v*rng.normal(.026, .015) - .019*v*v
        c = int(np.clip(rng.normal(178, 18), 132, 225))
        draw.line(list(zip(u*768, v*768)), (c+3,c,c-2,255), width=int(rng.integers(2,5)))
    edge = np.array(edge.resize((256, 256), Image.Resampling.LANCZOS))
    blend = ease(np.linspace(-.05, 2.25, 256))[:,None,None]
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
        w = {'head': np.ones(len(p))}
        for side in ('l', 'r', 'back'):
            if not np.any(chain == side):
                continue
            depth = -p[:, 1]
            loose = ease((depth-12)/93)*(chain == side)
            # Retain shoulder contact in head turns, without dragging the roots.
            hold = np.interp(depth, [90, 159, 225, 330, 455], [.79,.88,.89,.92,.94])
            cloth = loose*ease((depth-36)/106)*hold
            w['head'] -= loose
            w['spine_03'] = w.get('spine_03', 0) + cloth
            s = np.interp(depth, [58, 164, 267], [0, 1, 2])
            for i in range(3):
                w[f'hair_{side}_0{i+1}'] = np.maximum(0, 1-abs(s-i))*(loose-cloth)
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
            outer = np.clip((abs(x)-96)/45,-.63,.90)
            wrap = np.where(back, x/177, side*outer)
            curtain = unit(np.stack([wrap, .10*np.sin(y*.037+x*.009),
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
