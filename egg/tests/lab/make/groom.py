"""Fit the two interchangeable cuts, eyebrows and lashes to the same rig."""
from functools import lru_cache

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from groom_core import sin, PI, ease, unit, Strips, webp, atlas
from hairline import Hairline
from short_cut import ShortCut
from long_cut import LongCut


@lru_cache(None)
def fringe(brow, leo):
    rng = np.random.default_rng(793 if brow else 2717)
    # Antialias coverage on its own. Resampling premultiplied colour at the
    # tips of fine dark fibres can turn a tiny alpha error into a bright dot.
    im = Image.new('L', (1536, 384))
    draw = ImageDraw.Draw(im)
    t = np.linspace(0, 1, 19)
    # Fibres rise at the bridge and comb outwards towards the temples.
    if brow:
        groups = rng.uniform(.015,.904,131)
        slopes = rng.normal(0, .16, len(groups))
        for i in range(780 if leo else 650):
            k = i % len(groups)
            u = (np.clip(groups[k]+rng.normal(0,.023),.006,.941)
                 if i%2 else rng.uniform(.002, .924))
            v = rng.uniform(-.8, .89)*(.88-.23*u**3)
            # Short upright hairs graduate into overlapping, tapered arches.
            h = rng.uniform(.043, .163)*(.35+.76*ease(u*4.5))
            bend = rng.uniform(.04,.92)
            x = u + h*(bend*t+(1-bend)*t*t)
            dy = (.73-.88*u) + rng.normal(0,.105) + slopes[k]
            y = v*(1-.43*t)-dy*t-(rng.uniform(.05,.244)-.073*u)*sin(PI*t)
            density = rng.uniform(.79, 1)*(.50+.50*ease(u*7))
            width0 = int(rng.integers(4,9 if leo else 8))
            for j, width in enumerate((width0, max(3,width0-2), rng.integers(1,4))):
                k = slice(j*6, j*6+7)
                alpha = int((255,235,182)[j]*density)
                draw.line(list(zip(x[k]*1536, 218+y[k]*139)), alpha, width=int(width))
    else:
        count = 75 if leo else 92
        widths = (10, 6, 3) if leo else (13, 8, 4)
        for u in np.linspace(.02, .993, count)+rng.uniform(-.004,.004,count):
            end = rng.uniform(.47, .98)
            # Adjacent lashes gather in small fans with separate tapered tips.
            fan = np.round(u*25)/25-u
            x = u + t*(.86*fan+rng.normal(.004,.009)+.068*(u-.5)) + .006*sin(PI*t)
            for j, width in enumerate(widths):
                k = slice(j*6, j*6+7)
                draw.line(list(zip(x[k]*1536, t[k]*end*384)), (255,238,166)[j], width=width)
        draw.rectangle((0, 0, 1535, 21 if leo else 34), 182 if leo else 230)
    alpha = im.resize((512, 128), Image.Resampling.LANCZOS)
    if brow:
        # Fine underhairs keep the body of the brow readable in mip levels.
        fine = np.asarray(alpha, float)
        under = np.asarray(alpha.filter(ImageFilter.GaussianBlur(6)), float)
        fine += (.82 if leo else .72)*under*(1-fine/255)
        # Air between the upright hairs at the bridge, a dense body and
        # a fine tail that disappears progressively at the temples.
        u = np.linspace(0, 1, fine.shape[1])
        fine *= (.30+.70*ease(u/.16))*(1-.49*ease((u-.84)/.16))
        alpha = Image.fromarray(np.uint8(fine))
    else:
        # Leave clear texels around the tips and canthi. Clamping a single
        # clipped fibre would otherwise leave a line at the card boundary.
        u = np.linspace(0, 1, alpha.width)
        v = np.linspace(0, 1, alpha.height)[:, None]
        border = ease((u-.018)/.085)*ease((.99-u)/.064)*ease((.956-v)/.13)
        alpha = Image.fromarray(np.uint8(np.asarray(alpha)*border))
    out = Image.new('RGBA', alpha.size, (159, 150, 144) if brow else (146, 137, 132))
    out.putalpha(alpha)
    return webp(out)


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
        x = ((9.26 if leo else 10.65) + (45.8 if leo else 43.1)*u + 1.32*(1-v)*(u+.05))*side
        # The arch crests over the outer iris. A softly raised medial edge
        # leaves room for the moving upper lid and avoids a permanent furrow.
        ridge = (12.93 if leo else 15.25) + (2.89 if leo else 5.41)*sin(PI*u**1.38*.95)
        ridge += (.95 if leo else .59)*np.exp(-((u-.10)/.20)**2) - (3.7 if leo else 2.3)*u**6
        ridge += .47*side*sin(PI*u*1.15)
        half = np.interp(u, [0, .10, .24, .48, .72, 1], [1.95, 4.41, 4.86, 4.16, 3.02, .58])
        y = ridge + (-.21*side if leo else side*.31) + (1-2*v)*half*(1.14 if leo else .91)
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
            length = (.04+.96*ease(u/.43))*(1-.72*ease((u-.86)/.14))*(6.7 if upper else 2.67)
            length *= .78 if leo else .99
            if upper and not leo:
                length *= 1.13 + .13*ease((u-.38)/.45)
            y = ((.19 if leo else .23)*v+.52*v**2)*length if upper else -.74*v*length
            offsets = np.stack(((u-.21)*side*v*length, y, (1.02*v-.26*v*v)*length), axis=-1)
            # Lower lashes are finer. Sample only the ends of the same
            # tapered hairs to avoid a second dark band under the eye.
            strip.add(p+offsets, u, v if upper else .36+.64*v, reverse=(side > 0) == upper)
            for name, delta in head['d'].items():
                d = np.broadcast_to(delta[indices], offsets.shape).copy()
                if upper and name.endswith('Left' if side > 0 else 'Right'):
                    # As the upper lid turns down, the lash tips follow its
                    # tangent. The roots keep the exact waterline displacement.
                    pitch = {'eyeBlink':-1.13, 'eyeHeavy':-.57, 'eyeLookDown':-.35,
                             'eyeSquint':-.2, 'eyeStartle':.16, 'eyeWide':.11,
                             'eyeLookUp':.15}.get(name.removesuffix('Left').removesuffix('Right'), 0.)
                    d[:, :, 1] += v*length*.001*pitch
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
