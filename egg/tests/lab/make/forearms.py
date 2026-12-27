"""Offline detail pass for the exposed MPFB arms.

Run from the body builder after limbs.shape_hand and before deform.deform.
Optional build input EGG_HANDS_SOURCE (default work/hands-source.png) is a
square reference with the dorsal and palmar views side by side, fingers down.
Only fine contrast is transferred. Set it to an empty string for a completely
procedural bake. Reference coordinates below are in a 1254-square frame.
"""
import os
from pathlib import Path

import cv2
import numpy as np

from geometry import refine
from glb import normals, unit
from limbs import palm_frame
from paint import atlas, bell, fade, noise, throat, webp
from rig import merge


# Archived nail beds, three control points across each row, cuticle to tip.
# The two dressed drafts have the same topology. The right hand precedes
# the left by 2116 vertices. Validate every patch against its terminal bone.
_BEDS = {
    'index':  [2327,2323,2330, 3202,3204,3203, 2328,2333,2329, 2326,2334,2325, 3361,3362,3360],
    'middle': [2558,2554,2561, 3241,3243,3242, 2559,2564,2560, 2557,2565,2556, 3402,3403,3401],
    'ring':   [2789,2785,2792, 3280,3282,3281, 2790,2795,2791, 2788,2796,2787, 3443,3444,3442],
    'pinky':  [3002,2998,3005, 3319,3321,3320, 3003,3008,3004, 3001,3009,3000, 3484,3485,3483],
    'thumb':  [3148,3144,3151, 3149,3154,3150, 3147,3155,3146, 3153,3145,3152],
}


def _bed_charts(arm):
    charts = {}
    for name, grid in _BEDS.items():
        for side, skip in (('l',0),('r',2116)):
            key = name+'_03_'+side
            ids = np.array(grid)-skip
            assert np.all(arm['w'][key][ids]>.9), key
            # Nail plates move rigidly with the distal phalanx. Prevent
            # even the proximal corners from sliding during a tight curl.
            for bone, weight in arm['w'].items():
                weight[ids] = float(bone == key)
            v,u = np.mgrid[0:1:complex(len(ids)//3), 0:1:3j]
            chart = np.zeros_like(arm['p'])
            chart[ids] = np.column_stack([u.ravel(),v.ravel(),np.ones(len(ids))])
            charts[key] = chart
    return charts


def _plate(arm, key, chart):
    """Sample the actual subdivided bed. Roll the border back into the skin."""
    tri = arm['t'][np.all(chart[arm['t'],2]>.999,axis=1)]
    a,b,c = chart[tri,:2].transpose(1,0,2)
    def det(x,y):
        return x[...,0]*y[...,1]-x[...,1]*y[...,0]
    divisor = det(b-a,c-a)
    assert np.all(abs(divisor)>1e-8), key
    n = 9
    v,u = np.mgrid[0:1:9j,0:1:9j]
    uv = np.column_stack([u.ravel(),v.ravel()])
    q = uv[:,None,:]-a
    x,y = det(q,c-a)/divisor,det(b-a,q)/divisor
    bary = np.stack([1-x-y,x,y],axis=2)
    best = bary.min(2).argmax(1)
    sample = bary[np.arange(n*n),best]
    assert sample.min()>-1e-6, key
    p = np.einsum('ij,ijk->ik',sample,arm['p'][tri[best]]).reshape(n,n,3)
    # Average the underlying facet normals for a stable extrusion direction.
    a,b,c = arm['p'][tri].transpose(1,0,2)
    normal = unit(np.cross(b-a,c-a).sum(0))
    crown = (1-(u*2-1)**2)*np.sin(np.pi*v)
    p += (.00024+.00028*crown+.00013*v**5)[...,None]*normal
    # Round off small facet discontinuities without lifting the side walls.
    for _ in range(2):
        p[1:-1,1:-1] = .52*p[1:-1,1:-1]+.12*(
            p[:-2,1:-1]+p[2:,1:-1]+p[1:-1,:-2]+p[1:-1,2:])
    grid = np.arange(n*n).reshape(n,n)
    lip = np.r_[grid[0,:-1],grid[:-1,-1],grid[-1,:0:-1],grid[:0:-1,0]]
    p = p.reshape(-1,3)
    # The source has only three points along the cuticle. Round the control
    # polygon in the plane of the nail, retaining the fitted height.
    for _ in range(3):
        rim = p[lip]
        delta = .25*(np.roll(rim,1,axis=0)+np.roll(rim,-1,axis=0)-2*rim)
        p[lip] += delta-np.outer(delta@normal,normal)
    wall = p[lip]-.00063*normal+.025*(p[40]-p[lip])
    faces = []
    for i in grid[:-1,:-1].flat:
        faces.extend([(i,i+1,i+n+1),(i,i+n+1,i+n)])
    for j,start in enumerate(lip):
        k = (j+1)%len(lip)
        faces.extend([(start,n*n+j,n*n+k),(start,n*n+k,lip[k])])
    t = np.array(faces)
    if divisor.mean()<0:
        t = t[:,::-1]
    return dict(p=np.vstack([p,wall]),t=t,uv=np.vstack([.05+.90*uv,.01+.98*uv[lip]]),
                d={},w={key:np.ones(len(p)+len(wall))})


def _nail_maps():
    v,u = np.mgrid[0:1:192j,-1:1:128j]
    moon = fade(v+.18*u*u,.25,.16)
    tip = fade(v-.044*u*u,.800,.875)
    rim = fade(abs(u),.74,1)+fade(v,.17,.025)+fade(v,.96,1)
    fiber = np.sin(u*82+.7*np.sin(v*3))+.46*np.cos(47*u+v)+.32*np.sin(121*u+2*v)
    rgb = np.broadcast_to([211.,191.,187.],u.shape+(3,)).copy()
    rgb += moon[...,None]*[9,20,22]+tip[...,None]*[26,39,42]-rim[...,None]*[23,31,28]
    rgb += 2.15*fiber[...,None]
    return {'map':webp(rgb,quality=95)}


def _sculpt(arm, J, leo):
    p,w = arm['p'],arm['w']
    start,axes = palm_frame(J)
    side = np.where(p[:,0]<0,-1.,1.)
    ref = p.copy()
    ref[:,0] *= side
    f,s,h = ((ref-start)@axes*1000).T
    weld = np.unique(p.round(7),axis=0,return_inverse=True)[1].ravel()
    normal = normals(p,arm['t'],weld)
    mirrored = normal.copy()
    mirrored[:,0] *= side
    dorsal = mirrored@axes[:,2]
    # Distal radial and ulnar styloids, separate flexor tendons, wrist hollow.
    scale = 1 if leo else .88
    r,t,z = f/scale,s/scale,h/scale
    push = (2.85*bell(t+27,10)*bell(r+10,12)+2.37*bell(t-29,10)*bell(r+4,14))
    push += fade(dorsal,-.12,-.76)*bell(r+24,55)*(
        .87*bell(t+2+.06*r,3.6)+.73*bell(t-12+.13*r,4.7)-.4*bell(t-6+.09*r,4))
    push += fade(dorsal,.1,.72)*bell(r+49,75)*(
        .86*bell(t+18+.12*r,6)+.68*bell(t-7+.08*r,8)-.52*bell(t+7+.13*r,5))
    push -= .55*bell(r+2+.09*t,4.6)*fade(dorsal,0,-.65)
    push *= fade(abs(t),51,33)*fade(abs(z),56,37)*fade(r,-202,-154)*fade(r,35,15)
    # Keep the extensor mass broad below the elbow, taper to the styloid.
    push += (2.4 if leo else 1.6)*bell(r+143,64)*fade(r,-205,-166)*fade(r,-24,-86)
    push += (1.2 if leo else .8)*bell(r+87,48)*fade(dorsal,-.53,.60)
    # A slight hollow below the first two palmar pads.
    push -= .69*bell(t+2,15)*bell(r-63,19)*fade(dorsal,-.05,-.68)
    push -= 1.08*bell(r+29,26)*fade(abs(t),55,26)
    tendons=np.zeros(len(p))
    for digit in _BEDS:
        j,k,l = (J[digit+'_0'+str(i)+'_l'] for i in (1,2,3))
        d = unit(l-k)
        out = axes[:,2] if digit!='thumb' else unit(np.cross(d,axes[:,2]))
        outer = mirrored@out
        if digit!='thumb':
            # Extensor cords fan from the wrist towards each knuckle.
            reach,across,_=(j-start)@axes*1000
            trail=across*(.43+.57*np.clip(f/reach,0,1))
            tendons+=bell(s-trail,3.3*scale)*bell(f-reach*.49,reach*.63)
        for pos,axis in ((k,unit(l-j)),(l,d)):
            delta = (ref-pos)*1000
            y = delta@axis
            factor = fade(np.linalg.norm(delta,axis=1),17*scale,10*scale)
            # Convex dorsal joint, pinched flexion crease and recessed flanks.
            push += factor*((.55+.36*outer)*bell(y,5*scale)
                            -.67*fade(outer,-.22,-.85)*bell(y,2.75*scale)
                            -.29*bell(abs(y)-7*scale,3*scale))
        for suffix in ('_l','_r'):
            two,three = w[digit+'_02'+suffix],w[digit+'_03'+suffix]
            # Trim the tail of the inherited blend above the DIP joint.
            # Leave the webbing and thumb saddle under their original control.
            q = np.clip((three-.68)/.31,0,1)
            step = two*fade(q,0,1)
            two -= step
            three += step
            # Reshape the pad before fitting the nail. The control frames
            # and the fingertip used by the motion solver stay unchanged.
            if digit!='thumb':
                digit_weight=two+three+.45*w[digit+'_01'+suffix]
                push+=(.23 if leo else -.32)*digit_weight
                if not leo:
                    direction=d.copy()
                    if suffix=='_r':direction[0]*=-1
                    p+=np.outer(.0021*three+.00072*two,direction)
    # Exact zero outside the forearm and hand, including the collar and cuff.
    p += (.001*scale*push*fade(f,-198,-157))[:,None]*normal
    tendons*=fade(dorsal,.13,.77)*fade(f,-32,-4)*fade(f,91,70)
    p+=normal*(tendons*(.00064 if leo else .00044))[:,None]
    for suffix,sign in [('_l',1),('_r',-1)]:
        lift=(.00093 if leo else .00066)*tendons*(side==sign)
        arm.setdefault('d',{})['body_grip'+suffix]=lift[:,None]*normal


def _source():
    default = Path(__file__).resolve().parents[4]/'work'/'hands-source.png'
    source = Path(os.environ.get('EGG_HANDS_SOURCE',default))
    if not source.is_file():
        if 'EGG_HANDS_SOURCE' in os.environ:
            if not os.environ['EGG_HANDS_SOURCE']:return None
            raise FileNotFoundError(source)
        # The portable source is just the lighting-free pore contrast.
        data=cv2.imread(str(Path(__file__).with_name('pore-field.png')),cv2.IMREAD_GRAYSCALE)
        return (data.astype('f')-128)*.25
    image = cv2.imread(str(source))
    if image is None:
        raise ValueError('Could not decode '+str(source))
    image = cv2.resize(image,(1254,1254),interpolation=cv2.INTER_AREA)
    luma = cv2.cvtColor(image,cv2.COLOR_BGR2GRAY).astype('f')
    skin = (image[:,:,2].astype('f')-image[:,:,0]>23).astype('uint8')
    inside = fade(cv2.distanceTransform(skin,cv2.DIST_L2,5),5,18)
    # Remove the source lighting, silhouette, sleeve and broad colour shifts.
    band=inside*(luma-cv2.GaussianBlur(luma,(0,0),5)).clip(-32,24)
    return np.rint(band*4)*.25


def _reference(img, f,s, dorsal):
    if img is None:
        return np.zeros_like(f)
    # Along the radius, then expand from the wrist to the metacarpal heads.
    upper = fade(f,-145,5)
    y = np.where(f<0,510+f*2.65,510+f*3.09)
    width = 2.92+.86*upper
    t = s+.09*np.minimum(f,0)
    front = cv2.remap(img,880-28*upper+width*t,y,cv2.INTER_LINEAR)
    back = cv2.remap(img,348+20*upper-width*t,y,cv2.INTER_LINEAR)
    return (front+(back-front)*dorsal)*fade(f,-173,-139)*fade(f,114,90)*fade(abs(s),58,44)*(.68+.32*fade(f,-25,20))


# Corresponding MCP/PIP/DIP/tip samples in the two source views. Each
# finger has an independent axis so the creases remain centred on the bones.
_FINGERS = {
    'index':  ([(264,827),(267,993),(259,1098),(259,1189)], [(956,860),(969,981),(977,1072),(980,1177)]),
    'middle': ([(361,826),(362,1021),(361,1137),(364,1243)],[(870,876),(870,1008),(873,1113),(875,1235)]),
    'ring':   ([(440,819),(447,988),(447,1100),(446,1206)], [(793,864),(790,981),(790,1078),(789,1199)]),
    'pinky':  ([(520,790),(535,919),(540,1008),(542,1103)], [(720,837),(704,933),(696,1007),(690,1102)]),
    'thumb':  ([(249,623),(175,751),(119,839),(55,903)],    [(993,602),(1077,715),(1128,793),(1190,865)]),
}


def _finger_source(img,digit,q,a,b,c,dorsal):
    # Follow the bent centre line. Use a transverse offset in the plane of
    # each photograph, excluding the outline and tip of the reference nail.
    axis = unit(c-a)
    out = [0,1,0] if digit=='thumb' else [0,0,1]
    lateral = (q-a)@unit(np.cross(axis,out))
    progress = (q-a)@axis
    end = (c-a)@axis
    knots = [0,(b-a)@axis,end,end+(21 if digit=='pinky' else 27)]
    def sample(centres,sign):
        centres = np.array(centres)
        sideways = unit(np.diff(centres,axis=0)[:,::-1]*[1,-1])
        i = np.searchsorted(knots[1:-1],progress)
        xy = np.column_stack([np.interp(progress,knots,line) for line in centres.T])
        xy += sideways[i]*(3.42*sign*lateral[:,None])
        # OpenCV limits the length of each axis to 32766. Pack long sample
        # lists into a rectangle, padding just its last row.
        pixels = np.pad(xy,((0,-len(q)%512),(0,0))).reshape(-1,512,2).astype('f')
        return cv2.remap(img,pixels,None,cv2.INTER_LINEAR).ravel()[:len(q)]
    back,front = _FINGERS[digit]
    blend = fade(progress,-2,13)*fade(abs(lateral),12,7)
    return blend*((1-dorsal)*sample(front,-1)+dorsal*sample(back,1)*fade(progress,end+13,end+5))


def _skin_maps(arm,J,leo):
    rng = np.random.default_rng(4425 if leo else 4791)
    p,uv,w = arm['p'],arm['uv'],arm['w']
    # Keep both original wrist seams, both charts per side, and the dedicated
    # annulus read by deform.py for the neck. Leave a bleed gap between charts.
    u,v = uv.T.copy()
    hand,left,neck = v>.6,p[:,0]>0,p[:,1]>1.33
    uv[:,0] = np.where(hand,.014+.5*left+2.42*(u-np.where(left,.57,.361)),
                       .01+.666*left+2.72*(u-np.where(left,.639,.009)))
    uv[:,1] = np.where(hand,.306+3.61*(v-.803),.012+2.31*(v-.125))
    uv[neck] = np.column_stack((u[neck],v[neck]))
    assert uv.min()>=0 and uv.max()<=1
    start,axes = palm_frame(J)
    ref = p.copy()
    ref[:,0] = abs(ref[:,0])
    scale = 1 if leo else .88
    local = (ref-start)@axes*1000/scale
    weld = np.unique(p.round(7),axis=0,return_inverse=True)[1].ravel()
    normal = normals(p,arm['t'],weld)
    normal[:,0] *= np.sign(p[:,0])
    influence = [sum(w[name+'_0'+str(i)+side] for side in ('_r','_l') for i in (1,2,3)) for name in _BEDS]
    fields = np.column_stack((local,normal@axes[:,2],ref*1000,*influence))
    width,height = 1536,1024
    f,s,h,d,x,y,z,*digits = atlas(uv,arm['t'],fields,width,height)
    back = fade(d,-.64,.65)
    palm = (1-back)*fade(f,-12,17)*fade(f,127,99)*fade(abs(s),65,47)
    # Main transverse and thenar folds. Pair the valley and the raised lip.
    def line(dist,width=1):
        return bell(dist,width)-.33*bell(dist-1.38*width,1.42*width)
    folds = line(f-82+.18*s+.004*s*s,.92)*bell(s+10,34)
    folds += .76*line(f-63-.28*s+.002*s*s,1.13)*bell(s,33)
    folds += .92*line(s-7-.010*(f-43)**2,1.1)*bell(f-44,30)
    folds += .37*line(s+13+.28*f-.006*(f-49)**2,.66)*bell(f-62,26)
    folds *= palm
    folds += (.74*line(f+3+.09*s)+.42*line(f-2+.13*s,.82))*bell(s,28)*(1-.65*back)
    redness = np.zeros_like(f)
    pads = np.zeros_like(f)
    source = _source()
    detail = _reference(source,f,s,back)
    for digit,weight in zip(_BEDS,digits):
        # Restrict each imprint to its own digit, even where the fingertips
        # overlap in a planar projection. Measure in each phalanx's frame.
        mask = weight>.045
        q = np.column_stack([f[mask],s[mask],h[mask]])
        joints = [(J[digit+'_0'+str(i)+'_l']-start)@axes*1000/scale for i in (1,2,3)]
        a,b,c = joints
        if source is not None:
            detail[mask] += weight[mask]*_finger_source(source,digit,q,a,b,c,back[mask])
        for i,(joint,axis) in enumerate(zip(joints,[unit(b-a),unit(c-a),unit(c-b)])):
            rel = q-joint
            across = unit(np.cross(axis,[0,0,1]))
            lateral = rel@across
            distance = rel@axis+.025*lateral**2
            span = fade(weight[mask],.05,.65)*bell(lateral,11)
            ripple = .18*np.sin(lateral*1.2+.9*i)+.09*np.cos(lateral*2.1)
            valley = distance+ripple
            fold = line(valley,.85)+.57*line(valley-2.4,.74)+.36*line(valley+2.2,.72)
            folds[mask] += span*fold*(.55 if i==0 else .91)
            redness[mask] += span*bell(distance,9 if i else 13)
        pads[mask] += fade((q-c)@unit(c-b),4,20)*weight[mask]
    veins = bell(s-6-.075*f-5*np.sin(.034*f),1.85)
    veins += .76*bell(s+15+.12*f+3*np.cos(f*.056),1.6)
    veins += .45*bell(s+2-.42*f+2*np.cos(f*.065),1.24)*bell(f-31,44)
    veins *= back*bell(f+10,109)*fade(f,95,66)*(1 if leo else .61)
    # Project elbow flexion lines and the shallow forearm veins into the
    # actual bone frame. Stop above the wrist so the hand atlas is unchanged.
    joint=J['lowerarm_l']*1000
    axis=unit(J['hand_l']-J['lowerarm_l'])
    span=unit(np.cross(axis,[0.,0.,1.]))
    face=unit(np.cross(span,axis))
    def coord(v):return (x-joint[0])*v[0]+(y-joint[1])*v[1]+(z-joint[2])*v[2]
    shaft,across,depth=coord(axis),coord(span),coord(face)
    arm=fade(shaft,-97,-35)*fade(shaft,214,170)*fade(x,194,300)
    inner=fade(depth,2,26)*arm
    crease=shaft+4.6*np.sin(.066*across+.3)-.22*across
    elbow=(line(crease-7,1.7)+.64*line(crease+1,.98)+.41*line(crease-13,1.3))*inner*bell(across,26)
    folds+=.88*elbow
    redness+=arm*bell(shaft,30)*(.60+.78*fade(depth,8,-19))
    redness+=.34*back*bell(f-78,16)*bell(s,42)
    vein=bell(across+8-.076*shaft+3.4*np.sin(.043*shaft),1.8)
    vein+=.48*bell(across-10+.115*shaft+2*np.cos(.087*shaft),1.4)
    veins+=vein*arm*fade(shaft,-14,42)*(.82 if leo else .45)
    grain = noise(rng,f.shape)
    rose = redness+.62*pads+.13*noise(rng,f.shape,25)
    collar = fade(y,1330,1377)
    binding = collar*fade(np.hypot((np.arange(width,dtype='f')+.5)/width-.5,
                         (np.arange(height,dtype='f')[:,None]+.5)/height-.15),.116,.138)
    base = 212+1.72*grain+2.15*noise(rng,f.shape,9)+1.58*noise(rng,f.shape,42)
    base += detail*(.96 if leo else .75)-17.5*folds
    base *= 1+collar*(throat(x,y,z,leo)*(1-.102*binding)-1)
    sun=arm*fade(shaft,0,53)*fade(depth,20,-24)
    color = np.stack([base+5*rose-8*veins+15*palm-3*sun,
                      base-17*rose-4*veins+9*palm-7*sun,
                      base-16*rose+veins+8*palm-9*sun],axis=2)
    relief = (.059*grain-.79*folds+.39*veins+.011*detail+.03*noise(rng,f.shape,2))
    dv,du = np.gradient(cv2.GaussianBlur(relief,(0,0),.61))
    n = unit(np.stack([-du,-dv,np.ones_like(du)],2))
    return {'map':webp(color,quality=91),'normal':webp(127.5+127.5*n,quality=91)}


def finish(who,parts,J,maps,refinement=5250):
    """Mutate Arms, supply Nails and both texture sets, without new bones."""
    arm = parts['Arms']
    charts = _bed_charts(arm)
    arm['masks'] = charts
    refine(arm,refinement)
    charts = arm.pop('masks')
    _sculpt(arm,J,who=='leo')
    parts['Nails'] = merge([_plate(arm,k,v) for k,v in charts.items()])
    maps['Nails'] = _nail_maps()
    maps['Arms'] = _skin_maps(arm,J,who=='leo')


def upper_arm(who,o,J):
    """Round the triceps and brachialis below the turned sleeve."""
    from tailor import sewn, smooth
    from dress import ramp
    from scipy.spatial import cKDTree
    o.pop('n',None)
    refine(o,1140,arm=True)
    first,ix,t=sewn(o)
    q=o['p'][first]
    guard=np.zeros(len(q))
    for side in ['_l','_r']:
        upper,elbow,wrist=[J[key+side] for key in ('upperarm','lowerarm','hand')]
        axis=unit(elbow-upper)
        forward=unit(wrist-elbow-axis*((wrist-elbow)@axis))
        length=(q-upper)@axis
        radial=q-upper-np.outer(length,axis)
        rim=np.linalg.norm(radial,axis=1)
        direction=unit(radial)
        active=ramp(rim,.115,.068)*ramp(length,.117,.179)*ramp(length,.351,.279)
        front=direction@forward
        triceps=bell(length-.204,.063)*ramp(front,.23,-.75)
        biceps=bell(length-.188,.047)*ramp(front,.02,.77)
        lateral=bell(length-.242,.035)*bell(front,.58)
        push=(.0068*triceps+.008*biceps+.0042*lateral)*active
        # The tendon narrows before the elbow. Keep two distinct bony
        # epicondyles and the olecranon on the back of the joint.
        hinge=length-np.linalg.norm(elbow-upper)
        border=ramp(rim,.088,.053)
        push+=border*(.0048*bell(hinge,.019)*ramp(front,-.24,-.87)
                      +.0037*bell(hinge+.006,.016)*bell(front,.38)
                      -.0026*bell(hinge+.030,.019)*ramp(front,-.3,.8))
        # The folded return is fixed to the sleeve even for the short cut.
        a,b=np.unique(np.sort(t[:,[[0,1],[1,2],[2,0]]].reshape(-1,2),axis=1),axis=0,return_counts=True)
        boundary=np.unique(a[b==1])
        fade=ramp(cKDTree(q[boundary]).query(q)[0],.001,.035)
        q+=direction*(push*fade*(1 if who=='leo' else .68))[:,None]
        # The radial ridge winds from the lateral elbow toward the thumb.
        # Separate the extensor and flexor masses instead of scaling rings.
        distal=unit(wrist-elbow)
        radial=unit(np.cross(distal,forward))*(1 if side=='_l' else -1)
        along=(q-elbow)@distal
        rel=q-elbow-np.outer(along,distal)
        outward=unit(rel)
        flank=outward@radial
        anterior=outward@forward
        region=ramp(np.linalg.norm(rel,axis=1),.081,.054)*ramp(along,-.004,.027)*ramp(along,.223,.173)
        mass=.0042*bell(along-.076,.060)*(.70+.36*anterior)
        mass+=.0032*bell(along-.088,.074)*bell(flank-.70+2.4*along,.38)
        mass-=.0021*bell(along-.156,.049)*(.85+.42*flank)
        q+=outward*(mass*region*fade*(1 if who=='leo' else .65))[:,None]
        guard+=np.maximum(active,region)*fade
    for _ in range(2):
        n=normals(q,t)
        q+=n*(.38*guard*((smooth(q,t)-q)*n).sum(1))[:,None]
    o['p'][:]=q[ix]
    n=normals(q,t)
    o['n']=unit(n+.66*guard[:,None]*(smooth(n,t)-n))[ix]
