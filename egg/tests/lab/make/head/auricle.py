"""Cartilage and soft tissue on the two connected MPFB ear loops."""
import numpy as np


def rim_mask(x, y, z, who=None):
    """Approximate the thin, exposed helix on either head, in eye-relative mm."""
    def ease(t):
        t = np.clip(t, 0, 1)
        return t*t*(3 - 2*t)

    # Nia's ear sits about 6 mm further back and 2 mm lower on the skull.
    if who == 'nia':
        z = z + 5.8
        y = y + 2
    outside = ease((np.abs(x) - 69.2)/6.7)
    crown = np.exp(-((y - 4.8)/5.1)**2)
    back = ease((43 - z)/8)
    edge = np.maximum(crown * ease((np.abs(x)-69.7)/3.4), back * outside)
    return edge * ease((12-y)/6) * ease((y+32)/12) * ease((z-21)/7) * ease((56-z)/6)


def sculpt_ears(who, head):
    """Apply millimetre offsets to the fitted cage before edge refinement."""
    p = head['p']
    # Left cage numbers in the shared draft. The opposite side has three
    # additional UV seam vertices between these two runs.
    left = np.r_[4135:4266, 4287:4447, 4449, 4450, 4453, 4454, 4457, 4460:4464]
    for side in (1, -1):
        ids = left if side == 1 else left - np.where(left < 4266, 2188, 2185)
        plane = np.array([side, 1., 1.])
        q = p[ids] * plane * 1000
        # Centre a local plane on this ear's crown. Positive u runs towards
        # the back of the helix and d is depth relative to its inner ridge.
        x, v, z = (q - q[0]).T
        v += 8.2
        u = .55*x - .835*z
        d = .835*x + .55*z + 3.4

        def pad(a,b,w,h):
            return np.exp(-((u-a)/w)**2-((v-b)/h)**2)

        def band(*i):
            return np.isin(left-4000,i)

        # Ease the free edge back towards the mastoid. Leave the insertion
        # at the temple alone and keep a rounded section through the lobe.
        tuck = (1.95 if who=='leo' else 1.75)*pad(9,0,13,15)
        tuck += 1.65*pad(-3,-40,10,9)
        q[:,0] -= tuck
        q[:,2] -= .87*pad(10,-5,10,16) + .65*pad(3,-33,7,10)
        q[:,1] += 1.7*pad(6,4,6,6)-.64*pad(-1,8,3,4)
        q[:,1] += 2.14*pad(-1,6,10,8) + .95*pad(-6,5,4,5)
        q[:,1] -= 1.84*pad(-3,-42,5.5,6)
        q[:,2] -= 1.22*pad(-3,-42,5.5,6)

        # A rounded roll with a small scapha inside the descending helix.
        rim = band(157,159,160,166,161,167,163,162,174,169,170)
        roll = band(179,181,182,188,183,189,185,184,196,191)
        groove = band(380,334,386,373,379,389,388)
        relief = .65*rim + .47*roll - .46*groove
        # Bifurcating antihelix, with a triangular hollow between its crura.
        relief += 1.48*pad(5,-17,3.6,9.2) + 1.22*pad(3,-9,2.25,5.3)
        relief += 1.38*pad(-1,-9.5,4.2,2.15) + .86*pad(1,-4,2.2,4)
        relief -= .73*pad(-3,-5.7,3.1,2.3)
        # Reduce the depth of the bowl while retaining the canal under the
        # tragus. The antitragus emerges from the lower end of the Y.
        relief += (2.47 if who=='leo' else 3.55)*pad(-5,-22,8.5,10)*np.clip((-d+1)/6,0,1)
        relief += 2.65*pad(-13,-19,3.7,5.4) + .94*pad(-3.8,-29,4.8,3.6)
        relief += 1.8*pad(-5,-38,6.4,6)*np.clip((d+4)/4,0,1)
        q[:,0] += .835*relief
        q[:,2] += .55*relief
        p[ids] = q * plane * .001

        # Relax the sharp corners of the original cage, most strongly at
        # the crest and antitragus. Keep the small canal loops in place.
        blend = .13 + .27*pad(2,5,11,7) + .35*pad(2,-26,10,9) + .24*pad(-5,-40,9,9)
        blend *= np.clip((d+7)/4,0,1)*np.clip((u+16)/5,0,1)
        tri = head['t']
        patch = tri[np.isin(tri, ids).any(1)]
        edges = patch[:, [[0,1],[1,2],[2,0]]].reshape(-1,2)
        a, b = np.unique(np.sort(edges,axis=1),axis=0).T
        a,b = np.r_[a,b], np.r_[b,a]
        weight = np.linalg.norm(p[a]-p[b],axis=1)**-.5
        total = np.bincount(a,weight,minlength=len(p))[ids]
        for _ in range(2):
            avg = np.zeros_like(p)
            np.add.at(avg,a,p[b]*weight[:,None])
            p[ids] += blend[:,None]*(avg[ids]/total[:,None] - p[ids])
