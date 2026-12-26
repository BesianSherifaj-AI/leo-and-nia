"""Fit the two interchangeable cuts, eyebrows and lashes to the same rig."""
from functools import lru_cache

import numpy as np
from PIL import Image, ImageDraw

from groom_core import sin, PI, ease, unit, Strips, webp, atlas
from hairline import Hairline
from short_cut import ShortCut
from long_cut import LongCut


@lru_cache(None)
def fringe(brow, leo):
    rng = np.random.default_rng(793 if brow else 2717)
    im = Image.new('RGBA', (1536, 384), (175, 175, 175, 0))
    draw = ImageDraw.Draw(im)
    t = np.linspace(0, 1, 19)
    # Fibres rise at the bridge and comb outwards towards the temples.
    if brow:
        groups = rng.uniform(.015,.904,89)
        slopes = rng.normal(0, .16, len(groups))
        for i in range(574 if leo else 510):
            k = i % len(groups)
            u = (np.clip(groups[k]+rng.normal(0,.019),.006,.941)
                 if i%4 else rng.uniform(.002, .924))
            v = rng.uniform(-.8, .89)*(.90-.22*u**3)
            # Short upright hairs graduate into overlapping, tapered arches.
            h = rng.uniform(.043, .163)*(.35+.76*ease(u*4.5))
            bend = rng.uniform(.04,.92)
            x = u + h*(bend*t+(1-bend)*t*t)
            dy = (.52-.49*u) + rng.normal(0,.137) + slopes[k]
            y = v*(1-.43*t)-dy*t-(rng.uniform(.05,.244)-.073*u)*sin(PI*t)
            g = int(np.clip(rng.normal(178, 26), 115, 233))
            density = rng.uniform(.82, 1)*(.65+.35*ease(u*8))
            width0 = int(rng.integers(5,10 if leo else 9))
            for j, width in enumerate((width0, max(3,width0-2), rng.integers(1,4))):
                k = slice(j*6, j*6+7)
                alpha = int((255,235,182)[j]*density)
                draw.line(list(zip(x[k]*1536, 218+y[k]*144)), (g+3, g, g-2, alpha), width=int(width))
    else:
        count = 76 if leo else 98
        widths = (10, 7, 4) if leo else (14, 10, 5)
        for u in np.linspace(.02, .993, count)+rng.uniform(-.004,.004,count):
            end = rng.uniform(.58, 1)
            x = u + t*(rng.normal(.009,.01)+.03*(u-.5)) + .01*sin(PI*t)
            for j, width in enumerate(widths):
                k = slice(j*6, j*6+7)
                g = 167 if leo else 138
                draw.line(list(zip(x[k]*1536, t[k]*end*384)), (g+3, g, g-2, (255,238,178)[j]), width=width)
        draw.rectangle((0, 0, 1535, 17 if leo else 34), (166, 164, 161, 180 if leo else 230))
    return webp(im.resize((512, 128), Image.Resampling.LANCZOS))


def brows(head, center, leo):
    strip = Strips(center)
    a = (head['p']-center)*1000
    f = head['t']
    f = f[np.all((a[f, 2] > -33) & (a[f, 1] > -4) & (a[f, 1] < 48), axis=1)]
    # Project each brow vertex onto the frontmost face triangle and transfer
    # expressions at that exact barycentric position, including asymmetric keys.
    r, b, c = np.moveaxis(a[f], 1, 0)
    b, c = b-r, c-r
    det = b[:, 0]*c[:, 1]-b[:, 1]*c[:, 0]
    det = np.where(abs(det) < 1e-8, np.nan, det)
    anchors, coefs = [], []
    for side in [1, -1]:
        u = np.linspace(0, 1, 17)[None, :]
        v = np.linspace(0, 1, 4)[:, None]
        x = (8.8 + 44.7*u + 1.32*(1-v)*(u+.05))*side
        ridge = 12.45+3.37*sin(PI*u*.91)-2.28*u**5
        half = np.interp(u, [0, .09, .24, .48, .72, 1], [3.1, 4.8, 5.2, 4.6, 3.6, 1.5])
        y = ridge + (.38*side if leo else 1.54+side*.45) + (1-2*v)*half*(1.17 if leo else 1.04)
        q = np.stack((x, y), axis=-1).reshape(-1, 1, 2)-r[:, :2]
        m = (q[:, :, 0]*c[:, 1]-q[:, :, 1]*c[:, 0])/det
        n = (q[:, :, 1]*b[:, 0]-q[:, :, 0]*b[:, 1])/det
        z = r[:, 2] + m*b[:, 2] + n*c[:, 2]
        hit = (m >= -1e-5) & (n >= -1e-5) & (m+n <= 1.00001)
        assert np.all(hit.any(axis=1)), 'Invalid brow projection'
        i = (np.arange(len(q)), np.argmax(np.where(hit, z, -np.inf), axis=1))
        anchors.extend(f[i[1]])
        coefs.extend(np.stack([1-m[i]-n[i], m[i], n[i]], axis=1))
        strip.add(np.stack((x, y, z[i].reshape(x.shape)+.74+.74*ease((u-.48)/.27)), axis=-1),
                  u, v, reverse=side < 0)
    mesh = strip.mesh()
    mesh['d'] = {k:(d[anchors]*np.array(coefs)[:, :, None]).sum(1) for k,d in head['d'].items()}
    return mesh


def lashes(head, center, leo):
    # Inner to outer lid margins in the CC0 draft, shared by both heads.
    lids = [
        ([2400,2397,2436,2394,2391,2388,2335,2334,2340,2343,2346,2349,2352,2355],
         [2400,2403,2406,2387,3814,2384,2381,2378,2375,2370,2367,2364,3812,2361,2358,2355]),
        ([66,63,102,60,57,54,1,0,6,9,12,15,18,21],
         [66,69,72,53,1605,50,47,44,41,36,33,30,1603,27,24,21])]
    strip = Strips(center)
    keys = {k:[] for k in head['d']}
    for side, pair in zip([1, -1], lids):
        for upper, indices in zip([True, False], pair):
            p = (head['p'][indices]-center)*1000
            u = np.clip(abs(p[:, 0]-p[0, 0])/abs(p[-1, 0]-p[0, 0]), 0, 1)
            v = np.array([0, .29, .68, 1])[:, None]
            length = (.07+.93*ease(u/.48))*(1-.72*ease((u-.86)/.14))*(6.7 if upper else 3.3)
            length *= .78 if leo else 1.05
            if upper and not leo:
                length *= 1.13 + .13*ease((u-.38)/.45)
            y = (.21*v+.57*v**2)*length if upper else -.77*v*length
            offsets = np.stack(((u-.40)*side*v*length, y, (.98*v-.16*v*v)*length), axis=-1)
            strip.add(p+offsets, u, v, reverse=(side > 0) == upper)
            for name, delta in head['d'].items():
                d = np.broadcast_to(delta[indices], offsets.shape).copy()
                if upper and name == ('eyeBlinkLeft' if side > 0 else 'eyeBlinkRight'):
                    d[:, :, 1] -= v*length*.00104
                keys[name].extend(d.reshape(-1, 3))
    mesh = strip.mesh()
    mesh['d'] = {k:np.array(d) for k,d in keys.items()}
    return mesh


class Scalp(Hairline, ShortCut, LongCut):
    def __init__(self, guide, center):
        self.center = center
        self.pivot = np.array([0., 8., -80.])
        self.p = (guide['p']-center)*1000-self.pivot
        self.axis = unit(self.p)
        self.radius = np.linalg.norm(self.p, axis=1)-11.5

    def point(self, direction, lift):
        # The draft's inflated scalp is a useful guide across the ears. Fit a
        # tangent plane locally, to avoid facets where the guide is sparse.
        d = direction.reshape(-1, 3)
        distance = np.sum((self.axis[None, :, :]-d[:, None, :])**2, axis=-1)
        j = np.argpartition(distance, 11, axis=1)[:, :12]
        error = self.axis[j]-d[:, None, :]
        weight = 1/(.014+np.sum(error**2, axis=-1))**2
        a = np.concatenate((np.ones_like(error[:, :, :1]), error), axis=-1)
        b = np.swapaxes(a*weight[:, :, None], 1, 2)
        fit = np.linalg.solve(b@a+np.diag([0, 1.6, 1.6, 1.6]), b@self.radius[j, None])
        r = fit[:, 0, 0].reshape(direction.shape[:-1])
        return self.pivot + direction*(r+lift)[..., None]


def groom(who, parts, joints):
    """Replace the guide cut and fit head accessories before GLB packing."""
    center = (joints['eye_l'] + joints['eye_r'])*.5
    leo = who.lower() == 'leo'
    scalp = Scalp(parts['HairShort'], center)
    scalp.head = parts['Head']
    for side, sign in (('l', 1), ('r', -1), ('back', 0)):
        z = [-155, -207, -227] if sign == 0 else [-37, -4, 36]
        for i, depth in enumerate([58,164,267]):
            joints[f'hair_{side}_0{i+1}'] = center + np.array([sign*95, -depth, z[i]])*.001
    for far in [False, True]:
        prefix = 'Far_' if far else ''
        parts[prefix+'HairShort'] = scalp.short(far)
        parts[prefix+'HairLong'] = scalp.long(far, leo)
    parts['Brow'] = brows(parts['Head'], center, leo)
    parts['Lash'] = lashes(parts['Head'], center, leo)
    return {'HairShort':{'map':atlas()}, 'HairLong':{'map':atlas()},
            'Lash':{'map':fringe(False, leo)}, 'Brow':{'map':fringe(True, leo)}}
