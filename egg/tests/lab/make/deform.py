"""Pose-space adjustments on the dressed surfaces. Coordinates in metres."""
import numpy as np
from dress import ramp, unit


def bell(x, width):
    return np.exp(-(x/width)**2)


def shape(o, name, delta):
    # Keep the sparse accessors small. Apply the same cutoff on both sides of
    # a stitched seam, regardless of the mesh to which each side belongs.
    delta[np.max(np.abs(delta), axis=1) < .000025] = 0
    if delta.any():
        o['d']['body_'+name] = delta


def radial(p, a, b):
    d = b-a
    t = (p-a)@d/(d@d)
    r = p-a-np.outer(t, d)
    return t, unit(r), np.linalg.norm(r, axis=1)


def hinge(w, key, proximal, distal, support):
    """Replace a fraction of the two-way blend by the intermediate rotation.

    The original centre of rotation and the mean angle of the blend stay
    fixed. Never borrow from the soft bones, which have separate dynamics.
    """
    a = sum(w[k] for k in proximal)
    b = sum(w[k] for k in distal)
    half = support*np.minimum(a,b)
    for group, total in ((proximal, a), (distal, b)):
        for k in group:
            w[k] *= 1-half/np.maximum(total, 1.e-12)
    w[key] = 2*half


def arm(o, J, side, sign, strength, shirt):
    p, w = o['p'], o['w']
    x,y,z = p.T
    shoulder, elbow, wrist = (J[k+side] for k in ('upperarm','lowerarm','hand'))
    u, nu, ru = radial(p, shoulder, elbow)
    v, nv, rv = radial(p, elbow, wrist)
    upper, lower = 'upperarm'+side, 'lowerarm'+side
    ut, lt = 'upperarm_twist'+side, 'lowerarm_twist'+side
    soft = 'soft_upperarm'+side
    arm_w = w[upper]+w[ut]+w[soft]
    front = unit(unit(wrist-elbow)-unit(elbow-shoulder))
    # The elbow is already bent in the bind pose. Signed distance along its
    # bisector avoids dragging the inside of the joint down the forearm.
    axis = unit(unit(elbow-shoulder)+unit(wrist-elbow))
    d = (p-elbow)@axis
    if not shirt:
        total = w[lower]+w[lt]+w[upper]+w[ut]
        active = ramp(d,-.080,-.060)*ramp(d,.090,.062)*ramp(u,.752,.817)
        below = (1-active)*(w[lower]+w[lt])+active*total*ramp(d,-.054,.050)
        above = np.maximum(0,total-below)
        # Pronation is handed off to the distal twist bone before the wrist
        # bends. Keep the palm and the digit weights exactly as fitted.
        f = .027+.958*ramp(v,-.02,.96)
        w[lower], w[lt] = below*(1-f), below*f
        # Keep the sleeve attachment identical to the shirt.
        upper_share = w[ut]/np.maximum(w[upper]+w[ut],1.e-12)
        w[ut],w[upper] = above*upper_share, above*(1-upper_share)
        hinge(w,'hinge_elbow'+side,(upper,ut),(lower,lt),.84)
        hinge(w,'hinge_wrist'+side,(lower,lt),('hand'+side,),.90*ramp(v,.73,.90))
        # Outer elbow, paired epicondyles and the flexor wad of the forearm.
        out = np.clip(-((p-elbow)@front)/.034,0,1)
        h = unit(np.cross(axis,front))
        lat = ((p-elbow)@h)/.038
        pad = -.006*out[:,None]*front + np.outer(.0035*lat, h)
        pad *= (bell(d,.034)*ramp(abs(d),.062,.044)*ramp(rv,.080,.046))[:,None]
        bulk = .0043*strength*bell(v-.24,.16)*ramp(v,-.025,.078)*ramp(rv,.071,.042)
        shape(o,'elbow'+side,pad+nv*bulk[:,None])
        # Offset linear-blend shrinkage during pronation. Rotation is split
        # 29/85 percent between the two bones in arms.js.
        spin = 4*f*(1-f)*ramp(v,.02,.2)*ramp(v,1.,.78)*ramp(rv,.073,.046)
        shape(o,'roll'+side,nv*(rv*.27*spin)[:,None])
        cuff = ramp(rv,.041,.027)*bell(v-.987,.084)*ramp(v,1.118,1.034)
        shape(o,'wrist'+side,nv*(.0028*cuff)[:,None])
    else:
        # Anchor the top of the sleeve to the sliding clavicle. The arm
        # retains the lower cap, where it must turn beneath the fabric.
        cap = ramp(u,.255,-.075)*ramp(ru,.108,.056)*ramp(sign*x,.104,.15)
        take = .48*cap
        w['clavicle'+side] += (w[upper]+w[ut])*take
        w[upper] *= 1-take
        w[ut] *= 1-take
        hinge(w,'hinge_shoulder'+side,('clavicle'+side,'spine_03'),(upper,ut),
              .88*ramp(sign*x,.090,.155)*ramp(u,.35,.18))
        # Lift the deltoid cap and the trapezius under a raised shoulder.
        cap = bell(u-.095,.157)*ramp(ru,.097,.056)*ramp(arm_w,.05,.55)
        outer = np.clip(nu[:,0]*sign+.36,0,1)
        delta = nu*(cap*(.004+.008*outer)*strength)[:,None]
        trap = bell(sign*x-.133,.046)*bell(y-1.412,.045)*bell(z+.003,.072)
        delta[:,1] += .007*trap
        delta[:,2] -= .004*trap
        # Stop shirt-only pulls before the short casual sleeve's return.
        yoke = ramp(u,.414,.270)
        delta *= (ramp(sign*x,.108,.137)*yoke)[:,None]
        shape(o,'lift'+side,delta)
        # Reaching forwards shortens the pectoral and draws the shoulder
        # blade around the ribcage. Stretch across the rear of the yoke.
        chest = bell(sign*x-.106,.073)*bell(y-1.306-.25*abs(x),.072)
        back = bell(sign*x-.111,.070)*bell(y-1.315,.105)
        delta = np.zeros_like(p)
        delta[:,2] = strength*(.0075*chest*ramp(z,.044,.106)-.005*back*ramp(z,.002,-.051))
        delta[:,0] = -sign*.004*chest*ramp(z,.057,.100)
        # Follow the scoop of the collar, preserving the sewn neck boundary.
        rim = 1.353+.045*ramp(sign*x,.042,.094)
        delta *= (ramp(y,rim,rim-.038)*ramp(sign*x,.012,.074)*yoke)[:,None]
        shape(o,'reach'+side,delta)

    # Biceps shortens toward the shoulder. The triceps contour tightens on
    # extension. This field is continuous across the sleeve's folded return.
    belly = bell(u-.55,.19)*ramp(u,.17,.32)*ramp(u,.94,.74)*ramp(ru,.079,.056)
    belly *= ramp(arm_w,.21,.72)
    face = np.clip(nu@front,-1,1)
    bulge = .0023+.0075*np.maximum(face,0)**2-.0034*np.maximum(-face,0)**2
    delta = nu*bulge[:,None] - np.outer(.0022*np.maximum(face,0),axis)
    rise = delta*(strength*belly)[:,None]
    if strength > .95:
        # Fold back the sleeve and compress both facing flexor surfaces at deep flexion.
        hum = unit(elbow-shoulder)
        fore = unit(wrist-elbow)
        flex = unit(fore-hum*(hum@fore))
        inner = unit(fore*(hum@fore)-hum)
        t = (p-shoulder)@hum
        l = (p-elbow)@fore
        cuff = ramp(t,.054,.157)*ramp(t,.260,.185)*ramp(ru,.100,.067)*ramp(nu@flex,-.43,.72)
        contact = ramp(l,.023,.094)*ramp(l,.245,.165)*ramp(rv,.083,.050)*ramp(nv@inner,-.40,.66)
        rise -= (.024*hum+.012*nu)*cuff[:,None] + .009*nv*contact[:,None]
    shape(o,'curl'+side,rise)
    ext = .0044*strength*belly*np.maximum(-face,0)**2
    shape(o,'extend'+side,nu*ext[:,None])


def leg(o, J, side, sign, strength):
    p,w = o['p'],o['w']
    x,y,z = p.T
    hip,knee,ankle = (J[k+side] for k in ('thigh','calf','foot'))
    t,nu,ru = radial(p,hip,knee)
    v,nv,rv = radial(p,knee,ankle)
    thigh,calf = 'thigh'+side,'calf'+side
    front = ramp(z-knee[2],-.047,.039)
    hinge(w,'hinge_knee'+side,(thigh,),(calf,),.73+.23*front)
    m = ramp(sign*x,.006,.053)
    k = bell(y-knee[1],.051)*m
    delta = np.zeros_like(p)
    delta[:,2] = k*(.007*front+.008*(1-front))
    delta[:,0] = k*.004*nu[:,0]
    # Quadriceps and calf bellies sit away from the bony ends of the leg.
    quad = bell(t-.59,.225)*(.003+.004*np.maximum(nu[:,2],0))*ramp(t,.29,.47)*ramp(t,.98,.83)
    gastro = bell(v-.335,.19)*(.002+.0045*np.maximum(-nv[:,2],0))*ramp(v,.025,.15)*ramp(v,.84,.60)
    delta += strength*(nu*quad[:,None]+nv*gastro[:,None])*m[:,None]
    shape(o,'knee'+side,delta)
    # Recover depth on the curved back of the trousers. The seated thigh
    # spreads laterally and a diagonal compression fold forms in front.
    panel = ramp(sign*x,-.054,.054)*ramp(y,hip[1]+.033,hip[1]-.023)*ramp(t,.59,.32)
    seat = ramp(z-hip[2],.014,-.070)*bell(t-.189,.175)*panel
    crease = ramp(z-hip[2],.044,.091)*bell(t-.196-.40*abs(x),.071)*panel
    delta = np.zeros_like(p)
    # Flexion flattens the underside of the upper thigh against the
    # torso. Shorten the diagonal section as the seat widens, keeping
    # the two mirrored panels on the same continuous curved surface.
    base = ramp(z,-.008,-.083)*bell(y-.801,.074)*panel
    press = (.029 if strength==1 else .044)*base*bell(x,.245)
    press += .009*bell(abs(x)-.115,.057)*ramp(abs(x),.020,.068)*base
    delta[:,2] = press-.004*seat-.007*crease
    delta[:,1] = .89*press-.003*seat+.003*crease
    delta[:,0] = sign*(.009*seat+.005*panel)*ramp(sign*x,.034,.148)
    if strength==1:
        # The fuller quadriceps broadens as the hip flexes. Flatten the
        # crest slightly and redistribute the cloth to the inner panel.
        lateral = sign*x
        side_mask = ramp(lateral,.015,.065)
        front = side_mask*ramp(z,-.004,.027)
        crest = bell(y-.706,.064)*bell(lateral-.097,.075)*bell(z-.129,.062)
        delta[:,2] -= .0055*crest*front
        delta[:,0] -= sign*.002*bell(lateral-.049,.038)*bell(y-.700,.070)*bell(z-.048,.073)*side_mask
        # In deep flexion the outer thigh rolls inward below the elbow.
        # Ease the displaced volume into the hamstring and medial thigh.
        fold = np.zeros_like(p)
        bulk = bell(y-.674,.111)*bell(lateral-.168,.080)*bell(z-.075,.090)
        press = .0195*bulk*front
        inside = .006*bell(lateral-.047,.040)*bell(z-.025,.073)*bell(y-.670,.099)*side_mask
        rear = .005*bell(lateral-.115,.075)*bell(z+.061,.052)*bell(y-.662,.091)*side_mask
        fold[:,0] = -sign*(.67*press+inside)
        fold[:,2] = -.74*press-rear*ramp(y,.760,.701)
        shape(o,'fold'+side,fold*ramp(y,.917,.837)[:,None])
    shape(o,'sit'+side,delta)


def deform(who, parts, joints, frames, parents):
    """Called once after fitting and stitching, before the LOD reduction."""
    strength = 1.0 if who=='leo' else .70
    for side,sign in (('_l',1),('_r',-1)):
        for name,parent,joint in (('shoulder','clavicle','upperarm'),
                                  ('elbow','upperarm','lowerarm'),
                                  ('wrist','lowerarm','hand'),
                                  ('hip','pelvis','thigh'),('knee','thigh','calf')):
            key = 'hinge_'+name+side
            parents[key] = parent if parent=='pelvis' else parent+side
            joints[key] = joints[joint+side].copy()
            # glb.skeleton inherits the parent's bind orientation for helpers.
        for role in ('Shirt','Arms'):
            arm(parts[role],joints,side,sign,strength,role=='Shirt')
        leg(parts['Pants'],joints,side,sign,strength)

    # Redistribute both sides of the seat together. Each intermediate
    # rotation receives its share of the inseam so the centre stays balanced.
    pants = parts['Pants']
    w = pants['w']
    x,y,z = pants['p'].T
    base = ('pelvis','soft_glute_l','soft_glute_r')
    trunk = sum(w[k] for k in base)
    thighs = w['thigh_l']+w['thigh_r']
    half = np.minimum(trunk,thighs)*(1-.17*ramp(abs(x),.045,.112))
    for key in base:
        w[key] *= 1-half/np.maximum(trunk,1.e-12)
    for side in ('_l','_r'):
        portion = w['thigh'+side]/np.maximum(thighs,1.e-12)
        w['hinge_hip'+side] = 2*half*portion
        w['thigh'+side] *= 1-half/np.maximum(thighs,1.e-12)

    # The exposed neck is an annular strip. Pin both its boundaries,
    # leaving the inner row free to contour the turn of the neck.
    neck = parts['Arms']
    x,y,z = neck['p'].T
    uv_radius = np.linalg.norm(neck['uv']-[.5,.15],axis=1)
    row = bell(uv_radius-.102,.011)*ramp(y,1.36,1.40)
    for side,sign in (('_l',1),('_r',-1)):
        tendon = bell(sign*x-.030-.34*(y-1.44),.015)*ramp(z,.009,.064)
        delta = np.column_stack((sign*.0009*row,0*y,.0035*row))
        shape(neck,'neck'+side,delta*(tendon*strength)[:,None])

    shirt = parts['Shirt']
    x,y,z = shirt['p'].T
    # Keep compression above the raised waistband and its tucked front edge.
    hem = .976 if who=='leo' else 1.048
    band = ramp(y,hem,hem+.048)*ramp(y,1.258,1.157)*ramp(abs(x),.209,.160)
    radial_dir = unit(np.column_stack((x,0*y,z-.024)))
    fold = .004*np.sin(83*y-8*abs(x))+.0043
    shape(shirt,'waist',radial_dir*(band*fold*ramp(z,-.041,.090))[:,None])

