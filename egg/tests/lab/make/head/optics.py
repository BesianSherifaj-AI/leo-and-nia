"""Shared sRGB globe albedo. Lighting, corneal reflections and lids stay live."""
import cv2
import numpy as np

from paint import bell, fade, noise, webp


_CENTERS = {
    'nia': ((434, 510, 23), (669, 485, 23)),
    'leo': ((449, 506, 21.5), (677, 494, 21.5)),
}


def _iris(rgb, centers, r, angle, rng):
    # The flash of the window and lashes cover the upper half. Unroll a clean
    # arc of each iris into a hemisphere, shortening rays near the lower lid.
    halves = []
    for sign, (x, y, radius) in zip((1, -1), np.asarray(centers, 'f')):
        a = np.pi/2 + .69*np.arctan2(sign*np.sin(angle), sign*np.cos(angle))
        d = radius*(.32 + np.clip((r-.4)/.54, 0, 1)*(.32+.12*np.cos(a)**2))
        sample = cv2.remap(rgb, x+d*np.cos(a), y+d*np.sin(a), cv2.INTER_CUBIC).astype('f')
        valid = (r > .46) & (r < .85) & (sign*np.cos(angle) > 0)
        halves.append((sample, np.median(sample[valid], axis=0)))
    # Match the exposures at the two joins, retaining local pigment variation.
    base = (halves[0][1]+halves[1][1])*.5
    mix = fade(np.cos(angle), -.12, .12)[..., None]
    iris = sum(w*(s-mid) for w, (s, mid) in zip((mix, 1-mix), halves))
    iris = base*(1.2, 1.23, 1.27) + 1.17*iris

    # Short, branching fibres below the resolution of the source photograph.
    def strands(n, bend):
        a = angle + bend*np.sin(13*angle + 9*r)
        return np.interp(a, np.arange(n)*2*np.pi/n, rng.standard_normal(n), period=2*np.pi)
    rays = strands(233, .012) + .55*strands(351, .025)
    folds = strands(59, .029)
    collar = bell(r-.57-.034*folds-.012*rays, .036)
    crypts = noise(rng, r.shape, 4)
    detail = 14*rays + 6.5*folds + 8*crypts + 3*noise(rng, r.shape)
    iris += (detail*bell(r-.68, .27) + (15+7*crypts)*collar)[..., None]
    iris *= (1-.72*fade(r+.012*folds, .79, .97))[..., None]
    return 7 + (iris-7)*fade(r+.004*rays, .387, .42)[..., None]


def _veins(rng, size):
    vessels = np.zeros((size, size), np.uint8)

    def branch(start, a, length, opacity):
        turns = a + rng.normal(0, .17, length).cumsum()
        points = start + 3*np.cumsum(np.stack((np.cos(turns), np.sin(turns)), 1), 0)
        path = np.rint(np.vstack((start, points))*16).astype('i')
        for i in range(length):
            cv2.line(vessels, path[i], path[i+1], int(opacity*(1-i/length)**.6),
                     lineType=cv2.LINE_AA, shift=4)
        if length > 16:
            for i in (length//4, length//2):
                branch(points[i], turns[i]+rng.choice((-.55, .55)), length//3, opacity//2)

    for a in rng.uniform(0, 2*np.pi, 34):
        start = size/2 + rng.uniform(158, 185)*np.array([np.cos(a), np.sin(a)])
        branch(start, a+np.pi, rng.integers(30, 48), int(rng.integers(135, 245)))
    return cv2.GaussianBlur(vessels, (3, 3), .5)/255


def optics(who, rgb, centers=None):
    """Bake both portrait irises to one WebP. Centers are two pixel (x, y, r) triples."""
    if centers is None:
        scale = rgb.shape[1]/1086
        centers = np.asarray(_CENTERS[who])*scale
    rng = np.random.default_rng(739 if who == 'nia' else 823)
    globe = np.full((512, 1024, 3), (225, 218, 215), 'f')
    # One texel in either direction spans 1/512 in the shader's (2u, v) metric.
    front = globe[64:448, 320:704]
    y, x = np.mgrid[:384, :384].astype('f') - 191.5
    r = np.hypot(x, y)/(.119*512)
    tint = fade(r, 1.15, 2.63)*bell(y, 95)
    veins = _veins(rng, len(front))*fade(r, 1.09, 1.74)
    shade = noise(rng, r.shape, 12)*2 + noise(rng, r.shape, 3)
    front += (fade(r, 3.1, 2.4)[..., None] * (
        shade[..., None] + tint[..., None]*(2, -21, -18) -
        veins[..., None]*(11, 49, 37) - bell(r-1, .14)[..., None]*(27, 24, 17)))

    center = np.s_[124:260, 124:260]
    radius = r[center]
    iris = _iris(rgb, centers, radius, np.arctan2(y[center], x[center])+.21, rng)
    if who == 'nia':
        # Retain the amber fibres while subduing the green cast of the
        # reflected lawn in the portrait. Feather pigment into the limbus.
        iris *= (1.-.12*fade(radius, .70, .97))[..., None]*(.95, .85, .78)
    front[center] += (iris-front[center])*fade(radius, 1.04, .966)[..., None]
    return webp(globe, quality=97)
