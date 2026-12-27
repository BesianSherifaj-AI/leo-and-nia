"""Local motion correctives on the original mouth and orbital rings, in mm."""
import numpy as np
from scipy.optimize import linear_sum_assignment

from faces import LID_L, LID_R, LIP
from paint import bell, fade


def _joy(p, shapes, leo):
    x, y, z = p.T
    a = abs(x)
    wet = p[LIP[1, 0], 1]
    front = fade(z, 95, 123)*fade(a, 62, 49)*fade(y, -13, -18)*fade(y, -98, -84)
    # Roll each vermilion border toward its own moving margin. The inner
    # lining and both wet rims stay together, even in a unilateral smile.
    j = np.minimum(np.arange(38), 38-np.arange(38))
    upper = fade(j, 14, 9)
    rim = np.array([0, 0, .14, .36, .63, .875, 1., .86, .43])[:, None]
    roll = rim*fade(a[LIP], 25 if leo else 23, 10)
    corner = fade(a, 8, 20)*fade(a, 44, 29)*fade(y-wet, -8.8, -1)*fade(y-wet, 20, 9)
    pad = bell(a-37, 15)*bell(y+31, 15)*fade(y, -10, -20)
    # Taper the nasolabial hollow into the upper cheek. A broad lateral
    # bank takes the displaced volume as the corner moves round the jaw.
    line = a-19+.54*(y+39)
    fold = bell(y+47, 12)*bell(line, 4.2)
    bank = bell(y+44, 14)*bell(line-6, 6.8)*fade(y, -64, -56)
    for key, laugh in [('mouthSmile', False), ('mouthLaugh', True)]:
        motion = 1000*(shapes[key+'Left']+shapes[key+'Right'])
        q = p+motion
        depth = q[LIP[6], 1]-q[LIP[1], 1]
        # The wet margins already stretch over the arch as the cheek
        # rises. Roll in only the remainder of the dry border.
        scale = np.where(upper > .5, .11 if laugh else .20, .25 if laugh else .30)
        thin = np.clip(depth, -12., 9.)*scale
        shift = np.zeros_like(p)
        shift[:, 1] = (1.36 if laugh else .95)*corner + 1.27*pad + .57*bank
        shift[:, 2] = -.82*corner + 1.29*pad + .76*bank - .18*fold
        shift[LIP, 1] -= roll*thin
        if laugh:
            # Let the lower margin dip beside the central incisors. It
            # wraps the side crowns instead of drawing a straight edge.
            slide = bell(a[LIP]-10, 7.2)*fade(j, 13, 17)
            shift[LIP, 1] -= 1.28*slide
            shift[LIP, 2] += .36*slide
            # The centre of the upper lip drapes over the incisors while
            # the outer ends rise around the dental arch. Preserve the
            # individual lead side in the two measured smile studies.
            lead=np.tanh(x/12)*(-.39 if leo else .49)
            shift[:,1]+=corner*((1.15 if leo else 1.78)+lead)
            drape=bell(x[LIP],14)*fade(j,10,5)
            shift[LIP,1]-=(1.88 if leo else 2.65)*drape
            # The lower lip cups the incisors at the sides of an open smile.
            shift[LIP,1]+=1.47*fade(j,13,17)*bell(a[LIP]-11,9)
        else:
            shift[:,1]+=corner*(np.tanh(x/11)*(-.32 if leo else .55)-(.87 if leo else .22))
            shift[:,1]+=(1.16 if leo else .27)*pad
            shift[:,2]+=(1.04 if leo else .19)*pad
        shift[LIP, 2] -= roll*(.34+.52*(1-upper))
        for side, sign in [('Left', 1), ('Right', -1)]:
            own = front*fade(sign*x, -8, 8)
            shapes[key+side] += shift*(.001*own[:, None])


def _support(p, q, t, minimum=.27):
    """Keep some oriented area through the tight corner of the oral fold."""
    a, b, c = p[t].transpose(1, 0, 2)
    rest = np.cross(b-a, c-a)
    area = np.linalg.norm(rest, axis=1)
    normal = rest/np.maximum(area[:, None], 1e-9)
    for _ in range(32):
        a, b, c = q[t].transpose(1, 0, 2)
        short = minimum*area-(normal*np.cross(b-a, c-a)).sum(1)
        bad = short > .0001
        if not bad.any():
            break
        # Minimal displacement along the gradient of signed triangle area.
        a, b, c = a[bad], b[bad], c[bad]
        grad = np.cross(np.stack([b-c, c-a, a-b], axis=1), normal[bad, None])
        step = short[bad]/np.maximum((grad*grad).sum((1, 2)), 1e-9)
        np.add.at(q, t[bad], .63*step[:, None, None]*grad)


def _round(p, shapes, t, leo):
    x, y, z = p.T
    a = abs(x)
    wet = np.mean(p[LIP[1, [0, 19]], 1])
    # Work around the actual mouth centre. The oral lining has to move
    # along with the visible rim, especially near the two folded corners.
    mid = p[LIP[1, [0, 19]], 0].mean()
    bed = fade(a, 47, 20)*fade(abs(y-wet), 26, 8)*fade(z, 100, 128)
    j = np.minimum(np.arange(38), 38-np.arange(38))
    angle = np.interp(j, [0, 5, 9, 11.5, 14, 16, 19],
                      [0, .71, 1.24, 1.57, 1.94, 2.35, np.pi])
    gain = np.array([.87, 1., .94, .81, .65, .50, .34, .22, .10])[:, None]
    # The narrow strip behind the red lip ends in an open boundary.
    # Pair its vertices with the adjacent lip ring along mesh edges.
    strip = t[np.isin(t, LIP[0]).any(1)]
    inner = np.setdiff1d(strip, LIP.ravel())
    cost = np.linalg.norm(p[inner, None]-p[LIP[0]], axis=2)
    for i, v in enumerate(inner):
        cost[i, ~np.isin(LIP[0], strip[(strip == v).any(1)])] = np.inf
    inner = inner[linear_sum_assignment(cost.T)[1]]
    support = t[np.isin(t, LIP).any(1)]
    # Preserve part of the resting corner rise to keep the aperture oval.
    rise = np.mean(y[LIP[1, [11, 27]]])-wet
    arc = .64+.36*fade(rise, 1.3, 3.25)
    curve = arc*(1.38*fade(a[LIP[1]], 7, 21)-1.09*bell(a[LIP[1]], 8.5))
    low = fade(j, 13, 17)
    bow = fade(j, 8, 4)
    dry = np.array([0, 0, .05, .18, .43, .71, .88, .67, .27])[:, None]
    # Round the dry lip as well, retaining the bow and rolling its centre
    # slightly ahead of the aperture. Low, wide rolls keep a softer arc.
    radius = x[LIP]-mid
    base = 1.65-2.47*bell(radius, 10.2)
    base += arc*(.98*bell(radius, 4.4)-.26*bell(a[LIP]-7, 4.2))
    border = dry*(low*base-bow*(1.78-1.82*bell(radius, 4.6)))
    crest = np.array([.35, .42, .70, .94, 1.12, 1.04, .78, .46, .16])[:, None]
    projection = bow*(crest*bell(radius, 15)
                      + dry*(.97*bell(radius, 4.3)-.62*bell(a[LIP]-8, 6)))
    # Let the skin below the roll descend with the lip. Leaving it behind
    # turns the underside back on itself under the centre.
    under = bed*bell(x-mid, 14)*fade(wet-y, 6, 12)
    under[LIP] = low*bell(radius, 14)*np.array([0, 0, 0, 0, 0, 0, .08, .85, 1])[:, None]
    for key, speech in [('mouthPucker', False), ('viseme_ou', True)]:
        d = shapes[key]
        source = p+1000*d
        q = source.copy()
        wide = ((.53 if speech else .625) + .10*fade(wet-y, 2, 11)
                + .19*fade(y-wet, 2, 12))
        q[:, 0] += bed*(mid+(x-mid)*wide-q[:, 0])
        advance = (6.7 if speech else 6.1)+1.9*fade(a, 6, 23)
        # The pad beneath the ala is anchored to the maxilla. Advancing
        # that whole strip with the red border cuts a trough into the cheek.
        advance *= 1-.70*fade(y-wet, 4, 17)*fade(a, 6, 25)
        q[:, 2] += bed*(z+advance-q[:, 2])
        centre = wet-(8.45 if speech else 5.5)
        # The shorter lower face needs less jaw travel for the rounded
        # vowel. Raise the floor and keep the upper lip ahead of the teeth.
        if speech and not leo:
            centre += 1.04
        half = (6.30 if leo else 4.58) if speech else 4.65
        target = centre+half*np.cos(angle)
        # Let the dry border keep its Cupid's bow. Shift the commissures
        # farther down and keep a broad, rounded lower roll underneath.
        q[:, 1] -= bed*(2.05 if speech else 3.1)*fade(a, 3, 19)
        q[LIP, 1] += gain*(target+curve-q[LIP[1], 1])
        gather = (.252 if speech else .25) if leo else (.214 if speech else .31)
        q[LIP, 0] -= gather*gain*radius
        q[LIP, 1] += border
        q[LIP, 2] += projection
        q[:, 1] -= 1.62*under
        q[:, 2] += .81*under
        q[inner] = p[inner]+(q[LIP[0]]-p[LIP[0]])
        _support(p, q, support)
        d += .001*(q-source)


def _surprise(p, shapes, leo):
    x, y, z = p.T
    for side, sign, loop in [('Left', 1, LID_L), ('Right', -1, LID_R)]:
        a = sign*x
        front = fade(z, 98, 126)*fade(a, 5, 16)*fade(a, 59, 46)*fade(y, 51, 36)
        arch = bell(a-33, 11.7)*bell(y-(14 if leo else 16), 12.5)
        brow = shapes['browOuterUp'+side]
        brow[:, 1] += .0045*front*arch*fade(y, 3, 12)
        # The upper tarsal plate follows the globe. Preserve the canthi,
        # lower margin and independent closure shape.
        u = (a[loop[0]]-a[loop[0, 22]])/(a[loop[0, 7]]-a[loop[0, 22]])
        arc = np.sin(np.pi*np.clip(u, 0, 1))
        arc[7:23] = 0
        plate = np.array([1, 1, .94, 1, .94, .84, .72, .55, .3])[:, None]*arc
        wide = shapes['eyeWide'+side]
        wide[loop, 1] += .00132*plate
        wide[loop, 2] -= .00068*plate
        # Rotate the lower tarsus down through its centre. The attachment
        # at each canthus stays fixed instead of forming a straight chord.
        lower=np.zeros(28)
        lower[7:23]=np.sin(np.linspace(0,np.pi,16))**1.6
        fall=np.array([1,1,.97,.92,.83,.67,.5,.31,.17])[:,None]*lower
        wide[loop,1]-=(.00078 if not leo else .00052)*fall


def _speech(p,shapes):
    x,y,z=p.T
    a=abs(x)
    wet=p[LIP[1,0],1]
    bed=fade(z,101,129)*fade(abs(y-wet),29,11)
    corner=bell(a-23,11)*bell(y-wet,11)*bed
    pad=bell(a-30,14)*bell(y-wet-9,13)*fade(z,103,126)
    # A spread vowel retracts the lip across the canines. The wet part
    # tapers into the corner rather than dragging the whole corner down.
    j=np.minimum(np.arange(38),38-np.arange(38))
    for name,weight in [('viseme_ih',1.),('viseme_E',.76)]:
        d=shapes[name]
        d[:,0]-=.00245*weight*np.sign(x)*corner
        d[:,1]+=.001*weight*(2.28*corner+.55*pad)
        d[:,2]+=.00058*weight*pad
        turn=fade(a[LIP],10,20)*fade(j,7,11)*fade(j,17,13)
        d[LIP,1]+=.001*weight*turn
    for name in ('viseme_ou','mouthPucker'):
        d=shapes[name]
        # The buccinator holds the pad against the molars while the lips
        # come forward. The philtrum and neighbouring cheek travel less.
        d[:,2]+=.00146*pad
        d[:,0]+=.00085*np.sign(x)*pad
        d[:,1]+=.00078*pad
        # The chin descends with the lower attachment. Keep the narrow
        # wet ring intact and spread this travel over the broader jaw.
        chin=fade(z,75,111)*fade(y-wet,-7,-23)*fade(y,-118,-99)*bell(x,39)
        d[:,1]-=(.0041 if name=='viseme_ou' else .0019)*chin
        d[:,2]+=.00073*chin
        d[:,0]+=.00113*np.tanh(x/11)*bed
        # Keep a fuller border outside the wet aperture. This rounds the
        # roll without widening the seal at the mouth corners.
        border=np.array([0,0,.16,.46,.74,.94,.82,.49,.15])[:,None]
        d[LIP,0]+=.00232*border*np.tanh(x[LIP]/12)
        d[LIP,1]+=.00103*border*np.cos(j*np.pi/19)
    for side,sign in [('Left',1),('Right',-1)]:
        own=fade(sign*x,-7,7)
        # A pressed lip flattens against the teeth. An isolated depressor
        # instead draws its own attachment down around the side of the chin.
        d=shapes['mouthPress'+side]
        d[:,1]-=.001*own*bed*(np.clip(y-wet,-9,8)*.25+bell(x,15)*.94)
        d[:,2]-=.0016*own*bed*bell(x,20)
        d=shapes['mouthSorrow'+side]
        d[:,1]-=.001*own*(1.18*corner+.93*pad+.86*bed*bell(x,8))
        d[:,0]-=.00112*own*sign*corner
        d[:,2]-=.00074*own*corner


def roll(who, head):
    """Edit existing deltas before lash and brow sampling. Bind stays fixed."""
    p = head['p']*1000-[0, 1600, 0]
    shapes = head['d']
    leo = who == 'leo'
    _joy(p, shapes, leo)
    _round(p, shapes, head['t'], leo)
    _surprise(p, shapes, leo)
    _speech(p, shapes)
    if not leo:
        # The two dry rolls project farther than the wet margins. Blend
        # the excess depth into the chin and philtrum instead of doubling
        # the projection where rounding overlaps the lower lip roll.
        x, y, z = p.T
        for key in ('viseme_ou', 'mouthPucker'):
            d = shapes[key]
            border = bell(x, 21)*bell(y+64, 16)*fade(z, 113, 132)
            d[:, 2] -= .71*border*np.maximum(d[:, 2]-.0077, 0.)
            d[:, 1] += .00136*bell(y+70, 4.1)*border*fade(y, -62, -66)


def brace(p, head):
    # A wide smile and a dropped jaw can pull the same folded corner in
    # opposite directions. Condition the muscle bases on the fitted cage
    # once, keeping the runtime controls continuous and independent.
    x, y, z = p.T
    bed = (abs(x) < 42) & (abs(y+64) < 23) & (z > 106)
    faces = head['t']
    local = faces[bed[faces].all(1)]
    shapes = head['d']
    side = fade(x, -8, 8)[:, None]
    pairs = [(shapes[name+'Left'], shapes[name+'Right'])
             for name in ('mouthSmile', 'mouthLaugh')]
    # Project the ends and the midpoint of the crossover together. The
    # smallest correction to both basis vectors preserves their difference.
    for _ in range(4):
        for weights in ((1., 0.), (0., 1.), (.5, .5), (.35, .35), (0., .75)):
            for jaw in (.32, 0.):
                motion = sum(w*(l+r) for w,(l,r) in zip(weights,pairs))
                posed = p + 1000*(motion+jaw*shapes['jawOpen'])
                q = posed.copy()
                _support(p, q, local, .174)
                change = .001*(q-posed)/np.dot(weights, weights)
                for w, (left, right) in zip(weights,pairs):
                    left += w*side*change
                    right += w*(1-side)*change


def support_refined(head):
    """Protect the fine triangles introduced when subdividing the folded lip."""
    p = head['p']*1000-[0, 1600, 0]
    x, y, z = p.T
    bed = (abs(x) < 45) & (abs(y+63) < 27) & (z > 100)
    edges = head['t']
    local = edges[bed[edges].all(1)]
    shapes = head['d']
    # UV seams may duplicate a position. Fit one correction per position.
    _, ids, inverse = np.unique(p, axis=0, return_index=True, return_inverse=True)
    inverse = inverse.ravel()
    tri = inverse[local]
    base = p[ids]
    def adjust(motion, floor):
        pose = base+1000*motion[ids]
        q = pose.copy()
        _support(base, q, tri, floor)
        return .001*(q-pose)[inverse]
    for key, d in shapes.items():
        if key in ('viseme_oh','viseme_aa','jawOpen','mouthRollLower','mouthFunnel','mouthLeft','mouthRight'):
            d += adjust(d, .16)
    # At full jaw travel the two folded corners can reverse before the
    # broad cheek has caught up. Share the residual across the two sides.
    weight = fade(x, -9, 9)[:, None]
    for key in ('mouthSmile', 'mouthLaugh'):
        left, right = shapes[key+'Left'], shapes[key+'Right']
        for drop in (.9, .45, 0.):
            fix = adjust(.9*(left+right)+drop*shapes['jawOpen'], .143)/.9
            left += weight*fix
            right += (1-weight)*fix
