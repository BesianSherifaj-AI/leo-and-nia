"""Individual tapered hairs on the sculpted draft, after the portrait warp.

Use glb.export's double-sided Lash and Brow materials. No alpha texture or
blending is needed. Keep depth writes on and use MSAA when available.
"""
import numpy as np

from faces import LID_L, LID_R
from rig import merge


_BROWS = {
    'nia': [(11,15.15), (19,15.1), (26,15.55), (34,16.32), (39,16.6), (43,16.15), (51,12.25)],
    'leo': [(8,10.3), (19,11.9), (32,13.4), (40,13.1), (46,11.8), (54,7.0)],
}


def _ribbons(p, side, width, shapes):
    """Expand each centreline into a strip ending in one shared tip."""
    count, steps, _ = p.shape
    row = np.repeat(np.arange(steps), 2)[:-1]
    edge = np.tile([-1., 1.], steps)[:-1]
    edge[-1] = 0.
    radius = width[:, None] * .5 * (1 - (row / (steps-1))**1.6)
    xyz = p[:, row] + side[:, None] * (radius * edge)[..., None]
    uv = np.stack([.5+.5*edge, row/(steps-1)], axis=-1)
    start = np.arange(len(row)-2)
    triangles = start[:, None] + np.where(start[:, None] % 2, [1, 0, 2], [0, 1, 2])
    triangles = triangles[None] + len(row)*np.arange(count)[:, None, None]
    return dict(p=xyz.reshape(-1, 3), t=triangles.reshape(-1, 3),
                uv=np.tile(uv, (count, 1)), w={'head': np.ones(count*len(row))},
                d={k: d[:, row].reshape(-1, 3) for k, d in shapes.items()})


def _lashes(head, rng, leo, sign, ring, upper):
    # Follow the *edges* of the aperture. Arc length stays monotone even at
    # the corners where several vertices have almost the same x coordinate.
    ids = ring[np.r_[22:28, 0:8] if upper else np.arange(22, 6, -1)]
    points = head['p'][ids]
    s = np.r_[0, np.linalg.norm(np.diff(points, axis=0), axis=1).cumsum()]
    s /= s[-1]
    n = 133 if upper else 36
    u = .115 + .84*(np.arange(n) + rng.uniform(.10, .90, n))/n
    i = s.searchsorted(u)-1
    frac = ((u-s[i])/(s[i+1]-s[i]))[:, None]
    def attach(a):
        return a[ids[i]]*(1-frac) + a[ids[i+1]]*frac

    peak = (7.4 if leo else 9.4) if upper else (3.05 if leo else 3.1)
    length = peak*.001*rng.uniform(.72, 1.12, n)
    length *= np.interp(u, [.11, .35, .69, .82, .96], [.21, .74, 1, .96, .46])
    fan = np.interp(u, [.11, .45, .73, .96], [-.24, .04, .37, .92])
    fan = sign*(fan+rng.normal(0, .067, n))
    # Nearby hairs converge into small irregular fans at the wet roots.
    group=np.cumsum(rng.random(n)<(.22 if upper else .43))
    centre=np.bincount(group,u)/np.bincount(group).clip(1)
    fan+=sign*(centre[group]-u)*(5.1 if upper else 4.6)
    segments = 3 if upper else 2
    t = (np.arange(segments)+.5)/segments
    # Integrate a circular arc from the root tangent. A blink rotates the
    # whole arc around the margin, keeping the hair's length at full closure.
    curl = (1.24 if leo else 1.49) if upper else -.89
    angle = rng.normal(-.065 if upper else -.31, .105, (n, 1))
    angle = angle + curl*rng.uniform(.78, 1.18, (n, 1))*t
    def arc(pitch):
        a = angle+pitch
        x = np.broadcast_to(np.sin(fan[:, None]), a.shape)
        yz = np.cos(fan[:, None])
        step = np.stack([x, yz*np.sin(a), yz*np.cos(a)], axis=-1)
        path = np.cumsum(step, axis=1)*length[:, None, None]/segments
        return np.concatenate([np.zeros((n, 1, 3)), path], axis=1)

    base = arc(0)
    suffix = 'Left' if sign > 0 else 'Right'
    pitch = {'eyeBlink': -1.13, 'eyeHeavy': -.62, 'eyeLookDown': -.39,
             'eyeSquint': -.2, 'eyeSmile': -.09, 'eyeStartle': .23,
             'eyeWide': .15, 'eyeLookUp': .18} if upper else {}
    shapes = {}
    for name, delta in head['d'].items():
        turn = pitch.get(name.removesuffix(suffix), 0.)
        offset = arc(turn)-base if turn else np.zeros_like(base)
        shapes[name] = attach(delta)[:, None] + offset
    width = (.000177 if upper else .000123)*rng.uniform(.62, 1.31, n)
    side = np.stack([np.cos(fan), rng.normal(0, .16, n), -np.sin(fan)], axis=1)
    roots=attach(head['p'])
    if upper:
        rows=np.arange(n)%3
        roots[:,1]+=.00012*rows
        roots[:,2]+=.00016*rows
    if not leo:
        width *= .91 if upper else .73
        if not upper:
            # Retain fourteen of the original 36 roots in separate fans.
            # Subsample after the draw so other hair roots stay fixed.
            keep = np.array([1, 4, 6, 10, 12, 15, 18, 19, 22, 25, 28, 30, 31, 34])
            roots, base, side, width = (a[keep] for a in (roots, base, side, width))
            shapes = {k: d[keep] for k, d in shapes.items()}
    return _ribbons(roots[:, None]+base, side, width, shapes)


def _project(head, origin, xy):
    """Barycentric skin anchors for roots, midpoints and tips of brow hairs."""
    p = (head['p']-origin)*1000
    faces = head['t']
    region = (p[:, 1] > -4) & (p[:, 1] < 46) & (p[:, 2] > -34)
    faces = faces[region[faces].all(axis=1)]
    a, b, c = p[faces, :2].transpose(1, 0, 2)
    b, c = b-a, c-a
    def det(v, w):
        return v[..., 0]*w[..., 1] - v[..., 1]*w[..., 0]
    area = det(b, c)
    area[abs(area) < 1e-9] = np.nan
    q = xy.reshape(-1, 1, 2)-a
    m, n = det(q, c)/area, det(b, q)/area
    w = np.stack([1-m-n, m, n], axis=-1)
    valid = (w >= -1e-7).all(axis=-1)
    if not valid.any(axis=1).all():
        raise ValueError('Brow path leaves the forehead')
    z = np.einsum('ijk,jk->ij', w, p[faces, 2])
    j = np.where(valid, z, -np.inf).argmax(axis=1)
    weights = w[np.arange(len(j)), j]
    def sample(values):
        return np.einsum('ij,ijk->ik', weights, values[faces[j]]).reshape(*xy.shape[:2], 3)
    return sample


def _brows(head, origin, rng, leo, sign, path):
    x, y = np.asarray(path, float).T
    if len(x) < 2 or not np.all(np.diff(x) > 0) or not np.isfinite([x, y]).all():
        raise ValueError('Brow centreline needs at least two points with increasing x')
    n = 263 if leo else 286
    u = (np.arange(n)+rng.random(n))/n
    if leo:u=1-(1-u)**1.16
    else:u=.32*u+.68*u**.78
    root = x[0]+(x[-1]-x[0])*u
    # Short upright inner hairs turn to follow the arch and lie down at the
    # tail. Roots are sampled on the fitted brow, after the orbital move.
    rise = np.interp(u, [0, .2, .65, 1], [4.4, 2.4, .9, -.3])
    spread = np.interp(u, [0, .3, .7, 1], [3.35, 5.15, 3.67, .77])
    if not leo:
        spread *= 1.06
        rise *= .98
    # A single midpoint preserves the arc of a 5 mm brow hair. The
    # longer lashes keep the extra segments for curl and eye closure.
    t = np.linspace(0., 1., 3)
    dx = rng.uniform(3.2, 6.8, n)*np.interp(u, [0, .23, .80, 1], [.05, 1, 1, .39])
    dx+=rng.normal(0,.81,n)*np.exp(-7*u)
    xx = root[:, None]+dx[:, None]*t
    # Use the slope across each strand so a path control point cannot kink
    # hairs that happen to cross it. Continue the final slope into the tail.
    slope = (y[-1]-y[-2])/(x[-1]-x[-2])
    end = np.interp(root+dx, x, y) + slope*np.maximum(0., root+dx-x[-1])
    yy = np.interp(root, x, y)[:, None]*(1-t) + end[:, None]*t
    yy += (spread*rng.uniform(-1.06, .64, n))[:, None]
    yy += (rise+rng.normal(0, .77, n))[:, None]*t + .26*4*t*(1-t)
    sample = _project(head, origin, np.stack([sign*xx, yy], axis=-1))
    p = sample(head['p'])
    p[:, :, 2] += np.array([-.000015, .00058, .0004])
    axis = p[:, -1]-p[:, 0]
    side = np.stack([-axis[:, 1], axis[:, 0], np.zeros(n)], axis=-1)
    side /= np.linalg.norm(side, axis=1, keepdims=True)
    width = rng.uniform(.000147, .000251, n)
    shapes = {k: sample(d) for k, d in head['d'].items()}
    if not leo:
        # A few upright hairs precede the thicker arch. Skip whole fibres
        # so the root and its moving tip keep the same skin attachment.
        keep = np.mod(np.arange(n)*.618034, 1) < np.interp(root, [11,15,19], [.23,.73,1.])
        width *= np.interp(root, [11,19,28,51], [.69,1.10,1.14,.95])
        p, side, width = p[keep], side[keep], width[keep]
        shapes = {k: d[keep] for k, d in shapes.items()}
    return _ribbons(p, side, width, shapes)


def fringe(who, head, joints, *, brow_paths=None):
    """Return parts and map entries for glb.export after faces.sculpt.

    Optional brow_paths maps 'l' or 'r' to increasing (abs(x), y) centreline
    points in millimetres from the eye midpoint, after the portrait warp.
    """
    who = who.lower()
    leo = who == 'leo'
    rng = np.random.default_rng(431 if leo else 257)
    origin = (joints['eye_l']+joints['eye_r'])*.5
    lashes, brows = [], []
    for side, sign, lid in [('l', 1, LID_L), ('r', -1, LID_R)]:
        for upper in (True, False):
            lashes.append(_lashes(head, rng, leo, sign, lid[0], upper))
        path = (brow_paths or {}).get(side, _BROWS[who])
        brows.append(_brows(head, origin, rng, leo, sign, path))
    pieces={'Lash':merge(lashes),'Brow':merge(brows)}
    for piece in pieces.values():
        # Sub-pixel motion on a distant muscle need not consume a full
        # morph texture layer on every strand.
        piece['d']={k:v for k,v in piece['d'].items() if abs(v).max()>.00016}
    return pieces, {'Lash': {}, 'Brow': {}}
