"""Fit bilateral, pose-driven muscle fields to the welded dressed surface."""
import numpy as np
from scipy.sparse import coo_matrix, diags
from scipy.spatial import cKDTree
from glb import normals, unit
from deform import bell, radial
from dress import ramp


def neighbourhood(q, tris):
    # Blur along real edges only. Favour short edges to protect narrow folds
    # and keep almost coincident samples moving together during a flex.
    i, j = tris.ravel(), np.roll(tris, 1, axis=1).ravel()
    weight = 1 / (.002**2 + ((q[i] - q[j])**2).sum(1))
    graph = coo_matrix((weight, (i, j)), shape=(len(q), len(q))).tocsr()
    graph = graph + graph.T
    return diags(1 / np.maximum(1, graph.sum(1).A1)) @ graph


def fit_side(who, J, side, p, outward, arm, centre, ring):
    """Joint coordinates are measured separately on the two weight-bearing sides."""
    sign = 1 if side == '_l' else -1
    def joint(name):
        return J[name + side]

    strength = 1 if who == 'leo' else .82
    field = np.zeros((len(p), 30, 3), 'f')
    def add(channel, mm, axis=None, slide=0):
        vec = outward * mm[:, None]
        if axis is not None:
            vec += np.outer(slide, axis)
        field[:, channel] = vec * (.001 * strength)

    shoulder, elbow, wrist = [joint(k) for k in ('upperarm', 'lowerarm', 'hand')]
    hip, knee, ankle = [joint(k) for k in ('thigh', 'calf', 'foot')]
    x = (p[:, 0] - centre) * sign
    y, z = p[:, 1:].T
    # Smooth to zero at the centre line, where the two banks of independent
    # voluntary controls meet. A hand alongside the shorts is still arm only.
    trunk = (1 - arm) * ramp(x, 0, .028)
    u, nu, ru = radial(p, shoulder, elbow)
    v, nv, rv = radial(p, elbow, wrist)
    axis, fore = unit(elbow - shoulder), unit(wrist - elbow)
    front = unit(fore - axis * (fore @ axis))
    lateral = sign * unit(np.cross(front, axis))
    f, edge = nu @ front, nu @ lateral
    upper = arm * ramp(ru, .105, .068) * ramp(u, 1.01, .91)
    cap = upper * bell(u - .135, .234) * ramp(u, -.21, .035)
    add(0, 5.3 * cap * ramp(f, -.22, .8))
    add(1, 5.8 * cap * ramp(edge, -.12, .8) * bell(f, .68))
    add(2, 5.1 * cap * ramp(-f, -.2, .78))

    # The rib cage and waist follow the actual shoulder span, spine length
    # and pelvic tilt, instead of a common set of absolute world heights.
    span = abs(shoulder[0] - J['spine_03'][0])
    h = (y - hip[1]) / (shoulder[1] - hip[1])
    chest = x / span
    add(3, 4.2 * trunk * bell(h - .79 - .08 * chest, .17) * bell(chest - .44, .36) * ramp(z, .022, .094))
    add(4, 4.4 * trunk * bell(h - .65, .285) * bell(chest - .61, .32) * ramp(z, .043, -.051))
    add(5, 4.1 * trunk * bell(h - 1.05 + .10 * chest, .155) * bell(chest - .43, .40) * ramp(z, .043, -.018))

    # Move the belly toward the shoulder and leave a narrow distal ridge.
    # Measure lift along the forearm with the elbow bent to 90 degrees.
    build = 1 if who == 'leo' else .64
    belly = upper * bell(u - .471, .183) * ramp(f, -.23, .74) * ramp(u, .799, .686)
    taper = upper * bell(u - .727, .073) * ramp(f, .13, .72)
    tendon = upper * bell(u - .805, .089) * bell(edge, .29) * ramp(f, .12, .75) * ramp(u, .967, .886)
    # Separate the longitudinal slide from the lift even where the local
    # surface slopes towards the shoulder. Limit the full vector to 15 mm.
    lift = unit(outward - np.outer(outward @ axis, axis))
    field[:, 6] = .001 * strength * build * (
        lift * (15.04 * belly - 1.72 * taper + 2.7 * tendon)[:, None] - np.outer(5.38 * belly + 1.3 * tendon, axis))
    triceps = upper * bell(u - .465, .273) * ramp(-f, -.21, .68)
    add(7, 6.1 * triceps, axis, -3.1 * triceps)
    add(8, 4.4 * upper * bell(u - .71, .179) * bell(f - .13, .62))
    forearm = arm * ramp(rv, .083, .043) * ramp(v, -.033, .143) * ramp(v, 1.01, .834)
    face = nv @ unit(front - fore * (front @ fore))
    edge = nv @ lateral
    pad = forearm * bell(v - .336, .246) * ramp(v, .046, .195)
    flexor = pad * ramp(face, -.45, .64)
    add(9, build * (8.8 * flexor + 1.6 * forearm * bell(v - .786, .2) * bell(edge, .26)),
        fore, -3.4 * build * flexor)
    add(10, 4.1 * pad * ramp(-face, -.4, .69) + 1.5 * forearm * bell(v - .754, .23) * bell(edge - .36, .22))
    add(11, 4.5 * forearm * bell(v - .241, .29) * bell(edge - .8 + .61 * v, .44))

    add(12, 3.2 * trunk * bell(x - .05, .053) * bell(h - .37, .265) * ramp(z, .044, .098))
    waist = trunk * bell(chest - .69, .36)
    add(13, 3.8 * waist * bell(h - .49, .255) * ramp(z, -.034, .042))
    add(14, 3.2 * waist * bell(h - .245, .22) * ramp(z, .066, -.025))
    add(15, 3.6 * trunk * bell(x - .052, .051) * bell(h - .51, .41) * ramp(z, .005, -.049))
    add(16, 5.6 * trunk * bell(x - .096, .082) * bell(y - hip[1] + .038, .084) * ramp(z, .001, -.075))
    add(17, 4.8 * trunk * bell(x - .16, .051) * bell(y - hip[1], .092) * ramp(z, .079, -.023))

    u, nu, ru = radial(p, hip, knee)
    v, nv, rv = radial(p, knee, ankle)
    outer, front = sign * nu[:, 0], nu[:, 2]
    quad = trunk * ramp(ru, .15, .102) * ramp(u, .09, .32) * ramp(u, 1.01, .84)
    add(18, 4.1 * quad * bell(u - .484, .261) * ramp(-outer, -.12, .65))
    rectus = quad * bell(u - .535, .244) * ramp(front, .15, .89)
    add(19, 13.8 * build * rectus, unit(hip - knee), 4.6 * build * rectus)
    add(20, 6.5 * quad * bell(u - .58, .28) * ramp(outer, -.04, .73))
    add(21, 5.7 * quad * bell(u - .80, .151) * bell(outer + .48, .39) * ramp(front, -.03, .71))
    back = quad * bell(u - .503, .305) * ramp(-front, -.16, .66)
    add(22, 4.6 * back * ramp(outer, -.5, .49))
    add(23, 4.3 * back * ramp(outer, .52, -.52))
    shin = trunk * ramp(rv, .115, .075) * ramp(v, -.03, .12) * ramp(v, 1.039, .84)
    outer, front = sign * nv[:, 0], nv[:, 2]
    # The medial head reaches slightly lower than the lateral head.
    # The tibial axis is anterior to the muscle. Its distance cut-off would
    # clip the back of a full calf and push the two sides out instead.
    posterior = ramp(-outward[:, 2], -.12, .84)
    calf = trunk * ramp(rv, .139, .108) * ramp(v, .015, .145) * posterior
    calf *= bell(v - .334 + .043 * outer, .184)
    add(24, 14.8 * build * calf, unit(knee - ankle), 5.0 * build * calf)
    add(25, 4.1 * shin * bell(v - .528, .226) * ramp(-front, -.65, .47)
        + 1.7 * shin * bell(v - .828, .108) * bell(outer, .22) * ramp(-front, .05, .6))
    add(26, 3.8 * shin * bell(v - .378, .271) * bell(outer - .55, .49) * ramp(front, -.24, .57))
    # Preserve the patellar band without suppressing the distal vastus.
    field[:, 18:27] *= (1 - .75 * bell(y - knee[1], .080))[:, None, None]

    depth = ring - y
    neck = trunk * bell(depth - .049, .047) * ramp(depth, .008, .032)
    # The sternocleidomastoid runs diagonally down toward the collarbone.
    scm = neck * bell(x - .051 + .27 * depth, .021) * ramp(z, -.003, .039)
    add(27, 6.4 * build * scm, unit(J['neck_01'] - J['spine_03']), 1.4 * build * scm)
    add(28, 2.9 * neck * bell(x - .041, .034) * ramp(z, .013, -.029))
    long = unit(joint('middle_01') - wrist)
    normal = unit(np.cross(joint('index_01') - joint('pinky_01'), long))
    across = unit(np.cross(long, normal))
    f, s, h = ((p - wrist) @ np.stack((long, across, normal), axis=1) * 1000).T
    palm = arm * bell(f - 42, 38) * ramp(f, -21, 9) * ramp(f, 96, 74) * bell(h, 26) * bell(s, 39)
    add(29, 1.75 * palm * (.68 + .32 * np.cos(s * .39 + f * .031)))
    return field


def bake(who, parts, J):
    # Weld material and UV copies by their original sample ID on Studio
    # meshes. Older fitted meshes expose only shared bind positions.
    objects = [parts[k] for k in ('Arms', 'Shoulders', 'Shirt', 'Pants', 'Legs') if k in parts]
    p = np.concatenate([o['p'] for o in objects])
    t = np.vstack([o['t'] + i for o, i in zip(objects, np.cumsum([0] + [len(o['p']) for o in objects]))])
    studio = all('source' in o for o in objects)
    key = np.concatenate([o['source'] for o in objects]) if studio else p.round(6)
    _, first, ix = np.unique(key, axis=0, return_index=True, return_inverse=True)
    ix = ix.ravel()
    q, tris = p[first], ix[t]
    graph = neighbourhood(q, tris)
    n = normals(q, tris)
    outward = n.copy()
    for _ in range(4):
        outward += .62 * (graph @ outward - outward)
    outward = unit(outward)
    limb = ('upperarm', 'lowerarm', 'soft_upperarm', 'hinge_shoulder', 'hinge_elbow',
            'hinge_wrist', 'hand', 'thumb', 'index', 'middle', 'ring', 'pinky')
    arm = np.concatenate([sum((w for k, w in o['w'].items() if k.startswith(limb)),
                              np.zeros(len(o['p']))) for o in objects])[first]
    arm = ramp(arm, .04, .67)
    y = q[:, 1]
    if studio:
        fixed = np.concatenate([o['ring'] for o in objects])[first]
        ring = y[fixed].mean()
    else:
        ring = 1.472 if who == 'leo' else 1.461
    hip, neck = J['pelvis'], J['neck_01']
    centre = hip[0] + (neck[0] - hip[0]) * ramp(y, hip[1], J['upperarm_l'][1])
    right = q[:, 0] < centre
    field = np.empty((len(q), 30, 3), 'f')
    for side, mask in [('_l', ~right), ('_r', right)]:
        field[mask] = fit_side(who, J, side, q[mask], outward[mask], arm[mask], centre[mask], ring)
    # Compress to two channels. Fade a candidate out as it approaches
    # third place, so a rank change never leaves a step on the surface.
    amp = np.linalg.norm(field, axis=2)
    best = np.argsort(-amp, axis=1, kind='stable')[:, :3]
    ids = np.arange(len(q))
    packed = np.zeros_like(field)
    keep = np.zeros_like(amp)
    for k in best[:, :2].T:
        a = amp[ids, k]
        mix = ramp((a - amp[ids, best[:, 2]]) / np.maximum(a, 1.e-7), 0, .64)
        packed[ids, k] = field[ids, k] * mix[:, None]
        keep[ids, k] = ramp(a, 0, .00035)
    # Smooth the packed values in their own channels. Never average slot A
    # directly with slot A on a neighbour, which may be a different muscle.
    smooth = packed.reshape(len(q), -1)
    for _ in range(2):
        smooth += .53 * (graph @ smooth - smooth)
        packed *= keep[:, :, None]
    # Tight binding constrains the skin and garment together at the armholes
    # and leg openings. Apply this once, before deriving the normal changes.
    fade = ramp(ring - y, .007, .024)
    if studio:
        seam = np.intersect1d(parts['Arms']['source'], parts['Shirt']['source'])
        border = q[np.isin(key[first], seam)]
        fade *= ramp(cKDTree(border).query(q)[0], .006, .034)
        fade[fixed] = 0
    field = packed * fade[:, None, None]
    # A longitudinal slide and an outward lift share one 15 mm budget.
    # Ease the last fraction of a millimetre without clipping the summit flat.
    length = np.linalg.norm(field, axis=2)
    high = length > .0142
    excess = (length[high] - .0142) / .00075
    field[high] *= ((.0142 + .00075 * np.tanh(excess)) / length[high])[:, None]
    field[np.linalg.norm(field, axis=2) < .000025] = 0
    # Derive normals from the actual two-channel result, including the
    # slide and attenuation at insertions. Keep the portrait ring invariant.
    result = {}
    for rank, slot in enumerate('AB'):
        k = best[:, rank]
        result['_MUSCLE' + slot] = np.c_[field[ids, k], k + 30 * right]
        result['_FIBER' + slot] = np.zeros_like(q)
    for i in range(30):
        dn = normals(q + field[:, i], tris) - n
        dn *= ramp(np.linalg.norm(field[:, i], axis=1), 0, .00039)[:, None]
        for rank, slot in enumerate('AB'):
            selected = best[:, rank] == i
            result['_FIBER' + slot][selected] = dn[selected]
    start = 0
    for o in objects:
        end = start + len(o['p'])
        o['gpu'] = {k: v[ix[start:end]] for k, v in result.items()}
        start = end
