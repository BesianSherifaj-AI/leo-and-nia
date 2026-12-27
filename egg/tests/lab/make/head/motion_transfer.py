"""Blend ICT FaceKit Light motion into the fitted MPFB cage before fringe."""
import json
from pathlib import Path

import numpy as np
from scipy.interpolate import RBFInterpolator
from scipy.spatial import cKDTree

from faces import LID_L, LID_R, LIP
from paint import fade
from points import template


SOURCE = Path(__file__).resolve().parents[6] / 'share' / 'dl' / 'm20'

# ICT's 68-point landmark order, paired with the portrait control vertices.
# Exclude the inner lips and lid arcs where the two meshes differ in aperture.
PAIRS = {
    1:'rj1', 3:'rj3', 5:'rj5', 8:'chin', 11:'lj5', 13:'lj3', 15:'lj1',
    17:'rb4', 19:'rb2', 21:'rb0', 22:'lb0', 24:'lb2', 26:'lb4',
    28:'bridge', 30:'tip', 31:'rbase', 33:'sept', 35:'lbase',
    36:'r5', 39:'r0', 42:'l0', 45:'l5',
    48:'line0', 49:'top1', 51:'top4', 53:'top7', 54:'line6', 57:'low3',
}


def _registered(who, p):
    def vertices(name):
        with (SOURCE / (name + '.obj')).open(encoding='utf8') as obj:
            # ICT centimetres to local millimetres.
            return 10 * np.loadtxt((s for s in obj if s.startswith('v ')), usecols=(1,2,3))

    indices = json.loads((SOURCE / 'vertex_indices.json').read_text('utf8'))
    neutral = vertices('generic_neutral_mesh')
    controls = template(p, who)
    a = p[[controls[name] for name in PAIRS.values()]]
    b = neutral[np.asarray(indices['idx_to_landmark_verts'])[list(PAIRS)]]
    # Pull sample positions back to the neutral ICT surface. Interpolate the
    # offsets only, retaining unit scale outside the landmark hull.
    warp = RBFInterpolator(a, b-a, kernel='linear', smoothing=3)
    q = p + warp(p)
    skin = indices['idx_to_fitting_verts']
    tree = cKDTree(neutral[skin])
    return vertices,neutral,skin,q,tree


def _fields(who,p):
    vertices,neutral,skin,q,tree=_registered(who,p)
    names = ('mouthSmile','cheekSquint','noseSneer','browInnerUp')
    delta = np.stack([vertices(k+'_L')[skin]-neutral[skin] for k in names], axis=1)
    for side, mirror in [('Left', np.array([1,1,1])), ('Right', np.array([-1,1,1]))]:
        # Mirror in the symmetric source frame, preserving portrait asymmetry.
        dist, ids = tree.query(q * mirror, k=24)
        w = np.maximum(0, 1-(dist/dist[:, -1:])**2)**2
        w /= w.sum(axis=1, keepdims=True)
        field = np.einsum('ij,ijkd->kid', w, delta[ids]) * mirror
        yield side, dict(zip(names, field))


def transfer(who, head):
    """Change existing motion deltas only, while the original rings are indexed."""
    p = head['p'] * 1000 - [0,1600,0]
    shapes = head['d']
    # Keep the wet seam, lash roots, lining and contact loops exactly as
    # authored. Fade in by physical distance across the surrounding skin.
    protected = np.r_[LIP[:5].ravel(), LID_L[:5].ravel(), LID_R[:5].ravel()]
    distance = cKDTree(p[protected]).query(p)[0]
    free = fade(distance, .6, 9) * (1-head['masks']['cavity'])
    for side, fields in _fields(who, p):
        # Match the excursion of each sculpt. Laugh shares the smile's
        # cheek pull but retains its separate lip opening and jaw motion.
        for key, scale, blend in [('mouthSmile',.68,.24), ('mouthLaugh',.92,.19),
                                  ('cheekSquint',.80,.28), ('noseSneer',.52,.27),
                                  ('browInnerUp',1.24,.23)]:
            d = shapes[key+side]
            source = fields['mouthSmile' if key=='mouthLaugh' else key]
            # Taper inside each channel's existing sparse export boundary.
            weight = free * fade(np.max(abs(d),axis=1), .000002, .00024)
            change = (source * (.001*scale) - d) * (blend*weight[:,None])
            d += change
            if key=='browInnerUp':
                # Same contribution to the bilateral control as tissue._orbit.
                shapes[key] += .47 * change


def planes(who,head):
    # A local plane fit on the neutral scan mean supplies depth between
    # landmarks. Preserve the fitted silhouette, lip seal and eyelid rings.
    from paint import bell
    p=head['p']*1000-[0,1600,0]
    _,neutral,skin,q,tree=_registered(who,p)
    dist,ix=tree.query(q,k=32)
    patch=neutral[skin][ix]
    w=np.exp(-.5*(dist/np.maximum(2.,dist[:,-1:]*.57))**2)
    w/=w.sum(1,keepdims=True)
    centre=np.einsum('ij,ijk->ik',w,patch)
    delta=patch-centre[:,None]
    cov=np.einsum('ij,ijk,ijl->ikl',w,delta,delta)
    normal=np.linalg.eigh(cov)[1][:,:,0]
    dz=((centre-q)*normal).sum(1)*normal[:,2]
    x,y,z=p.T.copy()
    a=abs(x)
    front=fade(z,84,125)*fade(a,62,45)*fade(y,-101,-80)*fade(y,49,28)
    rings=np.r_[LIP[:6].ravel(), LID_L[:6].ravel(), LID_R[:6].ravel()]
    free=fade(cKDTree(p[rings]).query(p)[0],.3,8)*(1-head['masks']['cavity'])
    form=front*free*fade(dist[:,0],15,6)
    p[:,2]+=form*1.65*np.tanh(dz/4.)
    # Sculpt over the shared scaffold. Break the silhouette at the malar
    # crest, then tuck in the buccal plane below it and round the muzzle.
    leo=who=='leo'
    cheek=bell(a-40,17)*bell(y+22,13)
    hollow=bell(a-46,13)*bell(y+54,19)
    p[:,2]+=front*free*((2.05 if leo else 2.4)*cheek-(1.75 if leo else .95)*hollow
        +1.25*bell(a-26,21)*bell(y-13,8)-.69*bell(a-22,12)*bell(y+11,4))
    p[:,0]+=np.sign(x)*fade(z,44,93)*(.96*cheek-1.03*hollow)
    # Subtle side differences follow the same muscles through every pose.
    p[:,1]+=front*np.tanh(x/18)*(.42*bell(y-14,14)-.53*bell(y+61,16))
    p[:,0]+=front*bell(x,13)*bell(y+34,22)*(.64 if leo else -.56)
    p[:,2]+=front*bell(x,17)*bell(y+35,14)*fade(z,140,157)*(-2.25 if leo else -2.92)
    p[:,2]+=front*free*(1.3*bell(a-12,5)*bell(y+37,5)-.84*bell(a-16,3)*bell(y+43,5))
    p[:,2]+=front*free*bell(y+51,6)*(.66*bell(a-4,2.6)-.47*bell(x,3))
    p[:,2]+=front*bell(y+68,9)*bell(x,17)*(.17 if leo else -.74)
    p[:,0]+=np.sign(x)*bell(a-31,16)*bell(y+89,13)*fade(z,63,96)*(1.28 if leo else .86)
    # Hollow the nostril floor under the dome without narrowing the rim.
    guides=template(p,who)
    for side in ('l','r'):
        dx,dy,dz=(p-p[guides[side+'hole']]).T
        hollow=bell(dx,4.2)*bell(dy,3.1)*bell(dz,5.2)
        p[:,1]+=1.02*hollow
        p[:,2]-=.88*hollow
    head['p']=(p+[0,1600,0])*.001
