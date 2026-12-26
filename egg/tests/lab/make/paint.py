"""Paint just the exposed skin of the dressed mesh, plus the two corneas."""
from io import BytesIO
import cv2
import numpy as np
from PIL import Image


def webp(pixels, size=None, quality=92):
    if size:
        pixels = cv2.resize(pixels, size, interpolation=cv2.INTER_AREA)
    buf = BytesIO()
    Image.fromarray(np.clip(pixels+.5, 0, 255).astype('uint8')).save(
        buf, 'WEBP', quality=quality, method=4)
    return buf.getvalue()


def fade(x, a, b):
    w = np.clip((x-a)/(b-a), 0, 1)
    return w*w*(3-2*w)


def bell(x, width):
    return np.exp(-np.square(x/width))


def noise(rng, shape, size=1):
    h, w = shape
    grid = rng.standard_normal((max(2, int(h/size)), max(2, int(w/size))), dtype=np.float32)
    return grid if size == 1 else cv2.resize(grid, (w,h), interpolation=cv2.INTER_CUBIC)


def ambient(part):
    """Cosine-weighted visibility, measured on the actual sculpt. Orthographic
    splats at sub-millimetre spacing avoid a raytracer and external assets."""
    p = np.asarray(part['p']*1000, np.float32)
    p -= p.mean(0)
    tri = part['t']
    a,b,c = p[tri].transpose(1,0,2)
    fn = np.cross(b-a,c-a)
    _, group = np.unique(np.round(p,2), axis=0, return_inverse=True)
    n = np.zeros_like(p)
    for side in tri.T:
        np.add.at(n, group[side], fn)
    n = n[group]
    n /= np.maximum(1e-9, np.linalg.norm(n, axis=1)[:,None])
    # Add samples inside the larger faces, including the brow and nose bridge.
    cloud = [p]
    for step in (2,4,8):
        sel = np.linalg.norm(fn,axis=1)>step*step
        for i in range(0,step):
            for j in range(0,step-i):
                if i%2==0 and j%2==0 and step>2:
                    continue
                cloud.append(a[sel]+(b[sel]-a[sel])*(i/step)+(c[sel]-a[sel])*(j/step))
    cloud = np.concatenate(cloud)
    score = np.zeros(len(p), np.float32)
    total = np.full_like(score, .001)
    for i in range(56):
        z = (i+.5)/28-1
        v = np.array([np.cos(i*2.399963)*np.sqrt(1-z*z),np.sin(i*2.399963)*np.sqrt(1-z*z),z], np.float32)
        u = np.array([v[1],-v[0],0], np.float32)
        u /= np.linalg.norm(u)
        x,y,d = (cloud @ np.array([u,np.cross(v,u),v]).T).T
        x = (x-x.min()+2).astype(np.int32)
        y = (y-y.min()+2).astype(np.int32)
        depth = np.full((y.max()+3,x.max()+3), -1e3, np.float32)
        np.maximum.at(depth, (y,x), d)
        blocked = cv2.dilate(depth,np.ones((3,3),'uint8'))[y[:len(p)],x[:len(p)]]-d[:len(p)]
        weight = np.clip(n@v,0,1)
        score += weight*fade(blocked,2.5,5.5)
        total += weight
    return score/total


def atlas(uv, tri, fields, w, h):
    """Barycentric UV painting with nearest edge bleed for mipmaps."""
    xy = (uv*np.array([w,h])-.5).astype('f')
    label = np.zeros((h,w),'i')
    for i,t in enumerate(np.rint(xy[tri]*16).astype('i')):
        cv2.fillConvexPoly(label,t,i+1,shift=4)
    y,x = np.nonzero(label)
    ids = tri[label[y,x]-1]
    a,b,c = xy[ids].transpose(1,0,2)
    u,v,d = b-a,c-a,np.stack([x,y],1).astype('f')-a
    def det(l,r):
        return l[:,0]*r[:,1]-l[:,1]*r[:,0]
    inv = det(u,v)
    inv[np.abs(inv)<1e-6] = 1
    s,t = det(d,v)/inv,det(u,d)/inv
    weights = np.clip(np.stack([1-s-t,s,t],1),0,1)
    weights /= weights.sum(1)[:,None]
    _,nearest = cv2.distanceTransformWithLabels((label==0).astype('uint8'),cv2.DIST_L2,5,labelType=cv2.DIST_LABEL_PIXEL)
    values = np.einsum('ijk,ij->ik',fields.astype('f')[ids],weights)
    return values[nearest-1].transpose(2,0,1)


def face_uv(u,v):
    # The old atlas allocated most pixels to other parts. Keep the five island
    # boundaries intact and give the lips, nose and orbital rims more density.
    main = (u>.6)&(v<.86)
    mouth = v>.86
    lids = u<.2
    U = .28+(u-.265)*1.65
    V = .898+(v-.025)*.96
    U[mouth] = .68+(u[mouth]-.758)*1.8
    V[mouth] = .898+(v[mouth]-.864)*.75
    U[lids] = .014+(u[lids]-.012)*1.78
    V[lids] = .898+(v[lids]-.367)*1.10
    q = .51683-v[main]
    U[main] = .5+np.sign(q)*np.interp(abs(q),[0,.047,.10,.18,.337],[0,.218,.349,.431,.493])
    V[main] = np.interp(u[main],[.64,.773,.805,.84,.89,.929,.955,.995],[.006,.118,.217,.36,.554,.735,.806,.885])
    return np.stack([U,V],1)


def throat(x,y,z,leo):
    """Short-range occlusion under the mandible and beside the neck tendons."""
    a = abs(x)
    anterior = fade(z,5,57)
    under = bell(y-1477-.17*a,37)*bell(a,65)*fade(z,111,87)
    tendon = a-24-.41*(y-1440)
    sculpt = .075*bell(tendon-12,7)-.052*bell(tendon,8)
    sculpt *= bell(y-1455,42)*(1. if leo else .70)
    notch = .067*bell(y-1428,17)*bell(a,13)
    return 1-anterior*(.19*under+sculpt+notch)


def portrait(who, part, rng, joints):
    leo = who=='leo'
    mask = part.get('masks',{})
    if not mask and len(part['p'])==4519:
        from faces import masks
        mask = masks(part)
    uv = part['uv']
    lip = mask.get('lip', np.zeros(len(uv)))
    lids = mask.get('lids', np.zeros(len(uv)))
    inside = mask.get('cavity', (uv[:,1]>.86).astype(float))
    part['uv'] = face_uv(*uv.T)
    fields = np.column_stack([part['p']*1000,lip,lids,inside,ambient(part)])
    w,h = 1536,1280
    x,y,z,lip,lids,inside,ao = atlas(part['uv'],part['t'],fields,w,h)
    eye = joints['eye_l']*1000
    mouth = np.median(fields[fields[:,3]>.9,1]) if np.any(fields[:,3]>.9) else (1531 if leo else 1537)
    a = np.abs(x)
    b = y-eye[1]
    dy = y-mouth
    front = fade(z,eye[2]-47,eye[2]-9)
    eyeX = a-eye[0]
    def dab(cx,cy,sx,sy):
        return bell(a-cx,sx)*bell(b-cy,sy)*front
    def grain(size):
        return noise(rng,(h,w),size)
    # Follow the oblique plane from the cheek pad up to the outer orbit.
    cheek = front*bell(a-41,25)*bell(b+25-.34*(a-41),12)
    tip = dab(0,-39 if leo else -31,17,13)
    tzone = dab(0,21,23,28)+dab(0,-14,12,24)+tip
    ear = fade(a,62,76)*bell(b+13,37)*bell(z-35,37)
    socket = dab(30,-1,22,13)
    eye_bag = dab(28,-10,18,5)
    brow = dab(33,12,21,5)
    temple = dab(53,7,11,17)
    tear = dab(15,-2,4,3)
    folds = front*bell(dy-9,19)*bell(a-22+.49*(dy-9)+.013*(dy-9)**2,4.)
    corner = front*bell(a-(24 if leo else 23),2.15)*bell(dy+1,1.85)
    chin = front*bell(dy+20,9)*bell(a,25)
    philtrum = front*bell(a,3.7)*bell(dy-12,4.5)
    # Recesses darken independently of tint. Keep jaw and neck tone continuous.
    # Keep narrow nostrils and the mouth contact. The shallower shadows in
    # skin soften over several millimetres instead of following mesh facets.
    ao = cv2.GaussianBlur(ao,(0,0),1.4)
    soft = cv2.GaussianBlur(ao,(0,0),6.5)
    ao = soft+(ao-soft)*(.31+.69*fade(ao,.20,.51))
    turn = front*fade(a,15,25)*fade(a,33,26)*bell(dy+1,5)
    ao *= 1-.32*turn*(1-inside)
    rgb = np.empty((h,w,3),'f')
    rgb[:] = (213,222,232) if leo else (215,222,232)
    def pigment(region,r,g,b):
        for c,delta in enumerate((r,g,b)):
            rgb[:,:,c] += delta*region
    pigment(.66*cheek+.50*tip+.76*ear,11,-10,-10)
    pigment(dab(30,-24,32,46),3,1,1 if leo else 5)
    pigment(dab(39,-19,17,9),6,5,4)
    pigment(dab(18,-26,7,17),-4,-6,-5)
    pigment(dab(2,-14,4,16),7,6,5)
    pigment(dab(36,-16,16,10),4,4,3)
    pigment(dab(47,-40,15,19),-6,-5,-3)
    pigment(tzone,2,0,-4)
    pigment(eye_bag,-2,-5,-2)
    pigment(socket,-6,-12,-11)
    pigment(brow,-11,-14,-12)
    pigment(lids,-12,-28,-24)
    pigment(tear,10,-27,-20)
    pigment(corner,-12,-17,-16)
    pigment(.23*philtrum,-26,-36,-33)
    pigment(folds,-4,-6,-5)
    pigment(temple,-5,-4,1)
    pigment(chin,2,-1,1)
    # Fine lines engraved in relief, stronger under muscle action in the shader.
    streak = grain(18)
    line = np.zeros((h,w),'f')
    active = np.zeros_like(line)
    for yy in (26,33,39):
        active += .45*dab(0,yy,41,7)*bell(b-yy+.002*x*x-.55*streak-.96*np.sin(.10*x+yy),.44)
    for i in range(3):
        active += .67*bell(b+3-(eyeX-14)*(.36*i-.56)+.29*streak,.32)*dab(48,-4,7,7)
    active += .74*folds*bell(a-22+.49*(dy-9)+.013*(dy-9)**2+.24*streak,1.0)
    line += .84*dab(28,-8,13,7)*bell(b+9-.018*eyeX**2+.28*streak,.55)
    line += .60*dab(30,6,14,6)*bell(b-7+.029*eyeX**2+.12*streak,.47)
    line += .85*front*bell(dy+12.5-.008*x*x,1.8)*bell(a,12)
    # The lid folds back into the orbit. Its upper rim catches a fine line
    # of light directly below the crease, and the lower rim occludes the globe.
    arch = b - (6.65 if leo else 6.95) + .019*eyeX**2 - .072*eyeX + .11*streak
    span = dab(30,5,15,9)
    crease = bell(arch,.64)*span
    pigment(crease,-36,-42,-40)
    pigment(bell(arch+1.16,1.04)*span,12,10,7)
    pigment(bell(arch-2.4,3.2)*span,-11,-16,-14)
    pigment(dab(32,12 if leo else 14,20,4),-17,-19,-19)
    pigment(dab(15,-1,3.4,2.9),-10,-18,-15)
    pigment(bell(b+5.7-.018*eyeX**2,.82)*dab(28,-5,14,6),7,5,4)
    pigment(line,-14,-18,-16)
    pigment(active,-10,-13,-13)
    # Soft two-tone vermilion with a narrow seam and short radial lip grooves.
    lip = np.clip(lip,0,1)**(1.25 if leo else 1.15)
    lip *= 1-(.64 if leo else .48)*turn
    upper = fade(dy,-.7,1.8)
    groove = lip*bell(np.sin(2.9*x+.035*dy*x+.8*streak),.35)
    pigment(lip,-3,-35 if leo else -43,-8 if leo else 4)
    pigment(lip*upper,-11,-12,-10)
    pigment(lip*bell(dy+3.7,2.2)*bell(a,13),9,10,11)
    pigment(groove,-5,-6,-6)
    # Melanin mottling, occasional freckles, pores and fine beard growth.
    amber = grain(65)+.55*streak+.28*grain(5)
    fine = grain(1)
    # A depression and a shallow raised rim per follicle. Pores thin out at
    # the lids and vermilion, and are wider near the nose and medial cheeks.
    pore = np.clip((-fine-1.48)*1.8,0,1.5)
    core = cv2.GaussianBlur(pore,(0,0),.52)
    rim = cv2.GaussianBlur(pore,(0,0),1.03)
    strength = (.76+.29*tip+.27*dab(19,-23,12,14))*(1-.94*lip)*(1-.88*lids)
    pores = (core-.66*rim)*strength
    spots = cv2.GaussianBlur((grain(1)>3.12).astype('f'),(0,0),1.08)
    pigment(amber,1.15,1.48,1.61)
    pigment(grain(30),.61,-.49,-.61)
    pigment((cheek+.52*tip+.25*temple)*np.clip(spots*8,0,1),-39,-48,-52)
    # A few faint, unequal sun spots below the outer corners of the eyes.
    for sx,sy,r in ((41,-18,.55),(-35,-21,.84),(-39,-19,.37),(46,-25,.46)):
        pigment(bell(x-sx*(1 if leo else -1),r)*bell(b-sy,r*.88)*front,-27,-34,-37)
    pigment(fine,1.1,1.3,1.2)
    pigment(pores,-18,-21,-20)
    if leo:
        moustache = bell(dy-10,6)*bell(a-10,13)
        beard = (fade(-dy,4,19)*fade(y,1488,1509)+moustache+.75*bell(a-46,15)*bell(dy+4,21))
        beard *= (1-fade(lip,0,.45))*front
        stubble = cv2.GaussianBlur((grain(1)>1.94).astype('f'),(1,3),.81)
        pigment(beard,-15,-13,-10)
        pigment(beard*stubble,-104,-97,-87)
    nasal = dab(9,-44 if leo else -37,7,6)
    pigment(nasal*fade(ao,.22,.55),-43,-49,-46)
    lower = fade(y,1498,1479)
    ao = ao*(1-lower)+lower*(.05+.09*fade(a,20,76))
    rgb *= (1-.48*np.minimum(ao,.98)-.11*fade(ao,.32,.70))[:,:,None]
    rgb *= throat(x,y,z,leo)[:,:,None]
    rgb *= (1-.79*fade(inside,.08,.97))[:,:,None]
    rough = np.clip(.521-.079*tzone+.036*eye_bag-.03*lids+.018*streak+.041*fine,.39,.63)
    rough = rough*(1-lip)+lip*(.363+.028*upper+.045*groove)
    wet = fade(lids,.72,.97)*fade(b,2,-2)*front
    wet += .28*lip*bell(dy+4,2.6)*bell(a,17)
    rough -= .048*lids+.12*wet
    height = .046*grain(3)+.022*grain(8)+.020*fine-.79*pores-.11*groove-.20*line-.08*active-.30*crease
    height = cv2.GaussianBlur(height,(0,0),.52)
    height = cv2.resize(height,(1280,1024),interpolation=cv2.INTER_AREA)
    dv,du = np.gradient(height)
    # Positive texture v runs downward in glTF. Tangent-space normals follow UV0.
    norm = np.stack([-du,-dv,np.ones_like(du)],2)
    norm /= np.linalg.norm(norm,axis=2,keepdims=True)
    # Thin ears and the tear film never overlap in UV space.
    # Store the distance to each cut as a single polar coordinate. Both use
    # the same scalp, so the loader can fade its shadow for a shaved head.
    from groom import Scalp
    zz=z-eye[2]+80
    az=np.degrees(np.arctan2(x,zz))
    tilt=np.degrees(np.arctan2(np.hypot(x,zz),b-8))
    contact=np.clip(.5+(Scalp.edge(az,False)-tilt+.36*streak+.68*fine)/28,.035,1)
    packed = np.stack([np.maximum(ear,wet),rough,np.clip(active*1.5,0,1),contact],2)
    return dict(map=webp(rgb,quality=95),normal=webp(norm*127.5+127.5,quality=98),
                rough=webp(packed*255,(768,640),96))


def iris(who, rng):
    # Tangled radial fibres, pupillary ruff, collarette, crypts and limbus.
    w,h = 768,384
    yy,xx = np.mgrid[:h,:w].astype('f')
    lon,lat = ((xx+.5)/w-.5)*2*np.pi, (.5-(yy+.5)/h)*np.pi
    x,y = np.sin(lon)*np.cos(lat),np.sin(lat)
    r = np.sqrt(x*x+y*y)*((15.55 if who=='leo' else 16.33)/5.82)
    r[np.cos(lon)<0] = 4
    a = np.arctan2(y,x)
    def fiber(count,scale,distort):
        t = np.linspace(-np.pi,np.pi,count)
        n = rng.normal(size=count)
        n[-1] = n[0]
        return np.interp((a+distort*np.sin(scale*a+r*5)+np.pi)%(2*np.pi)-np.pi,t,n).astype('f')
    rays = fiber(245,19,.020)+.56*fiber(394,28,.013)
    flecks = fiber(94,9,.043)+.7*fiber(38,7,.030)
    collarette = .57+.025*flecks+.009*rays
    glow = bell(r-collarette,.066)
    ring = bell(r-.68,.258)
    iris = np.zeros((h,w,3),'f')
    rgb = np.empty_like(iris)
    rgb[:] = (193,187,180) if who=="leo" else (184,175,166)
    def add(img,weight,tint):
        for c,k in enumerate(tint):
            img[:,:,c] += weight*k
    add(rgb,fade(r,1.11,2.6),(5,-30,-25))
    add(rgb,noise(rng,(h,w),7),(2,4,4))
    for i in range(24):
        branch = rng.uniform(-np.pi,np.pi)
        angle = a-branch+.01*np.sin(18*r+i)+.042*np.sin(6*r-i)
        add(rgb,bell(angle,.009)*fade(r,rng.uniform(1.05,1.8),2.4),(-4,-33,-25))
    if who=='leo':
        iris[:] = (38,37,33)
        add(iris,ring,(50,70,66))
        add(iris,glow,(32,17,2))
        add(iris,fade(r,.80,.53),(21,2,-14))
    else:
        iris[:] = (34,22,16)
        add(iris,ring,(77,43,23))
        add(iris,glow,(34,24,11))
        add(iris,fade(r,.83,.56),(9,1,-1))
    add(iris,ring*(rays+.56*flecks),(21,16,12))
    add(iris,ring*np.sin(110*r+.6*rays),(3,2,1))
    iris *= (1-.46*fade(r,.84,.99))[:,:,None]
    pupil = (.407 if who=='leo' else .432)+.006*flecks
    blend = fade(r,pupil-.023,pupil+.035)[:,:,None]
    iris = iris*blend+np.array([7,6,6],'f')*(1-blend)
    blend = fade(r,.965,1.045)[:,:,None]
    return webp(iris*(1-blend)+rgb*blend,quality=97)


def arms(part,joints,rng,leo):
    # The two hands, forearms and the short collar patch. The collar already
    # has a dedicated annulus in the gap between the two forearm islands.
    p,uv = part['p'],part['uv']
    u,v = uv.T.copy()
    hand = v>.6
    neck = p[:,1]>1.33
    left = p[:,0]>0
    uv[:,0] = np.where(hand, .014+.5*left+2.42*(u-np.where(left,.57,.361)),
                       .01+.666*left+2.72*(u-np.where(left,.639,.009)))
    uv[:,1] = np.where(hand,.306+3.61*(v-.803),.012+2.31*(v-.125))
    uv[neck,0],uv[neck,1] = u[neck],v[neck]
    uv[:] = np.clip(uv,.006,.994)
    w,h = 768,512
    x,y,z = atlas(uv,part['t'],p*1000,w,h)
    a = abs(x)
    # Work in the hand's own rest frame so marks move exactly with skin.
    def joint(k):
        return joints[k+'_l']*1000
    wrist = joint('hand')
    middle = joint('middle_01')
    delta = np.stack([a,y,z],2)-wrist.astype('f')
    def unit(v):
        return (v/np.linalg.norm(v)).astype('f')
    axis = unit(middle-wrist)
    span = unit(joint('index_01')-joint('pinky_01'))
    back = unit(np.cross(span,axis))
    if back[0]<0:
        back = -back
    span = unit(np.cross(axis,back))
    f,s,t = delta@axis,delta@span,delta@back
    knuckle = np.zeros_like(y)
    crease = np.zeros_like(y)
    for digit in ('thumb','index','middle','ring','pinky'):
        for i in range(1,4):
            center = (joint(digit+'_0'+str(i))-wrist).astype('f')
            d = np.sum((delta-center)**2,axis=2)
            joint_mask = np.exp(-d/(225 if i==1 else 99))
            knuckle += joint_mask
            crease += joint_mask*(bell(f-center@axis,1.)+.6*bell(f-center@axis+3.,.8))
    veins = bell(s-6-5*np.sin(f*.035),2.7)+.6*bell(s+13+.26*f+3*np.cos(f*.056),2.1)
    veins *= fade(t,1,13)*bell(f+5,95)
    collar = fade(y,1350,1400)
    vmap,umap = np.mgrid[:h,:w].astype('f')
    binding = collar*fade(np.hypot((umap+.5)/w-.5,(vmap+.5)/h-.15),.116,.138)
    wrist_line = bell(f+1.5+.08*s,1.1)+.54*bell(f-3+.1*s,1.3)
    # Match the three palmar folds engraved in limbs.py. Less melanin on the
    # pads gives the inner hand a slightly lighter, rosier cast.
    palm = fade(t,0,-9)*fade(f,-12,8)*fade(f,129,102)*fade(abs(s),63,46)
    lines = bell(f-81+.16*s+.0038*s*s,1.4)*bell(s+9,32)
    lines += .68*bell(f-64-.28*s+.002*s*s,1.3)*bell(s,33)
    lines += .95*bell(s-7-.011*(f-41)**2,1.25)*bell(f-44,29)
    wrinkle = crease+.35*wrist_line+.85*lines*palm
    rgb = np.empty((h,w,3),'f')
    rgb[:] = (213,222,232) if leo else (215,222,232)
    pad_tint = (14,8,6) if leo else (22,18,18)
    marble = noise(rng,(h,w),19)
    grain = noise(rng,(h,w))
    for channel,red,blue,pad in zip(rgb.transpose(2,0,1),(3,-13,-13),(-8,-4,1),pad_tint):
        channel += red*knuckle+blue*veins-16*wrinkle+pad*palm
        channel += 1.7*marble+(3.5-1.7*collar)*grain
        channel *= 1-.51*collar*(.05+.09*fade(a,20,76))
    rgb *= (throat(x,y,z,leo)*(1-.125*binding))[:,:,None]
    return webp(rgb)


def enamel():
    y,x = np.mgrid[:128,:128].astype('f')/127
    root = fade(y,.63,.04)
    edge = fade(abs(x-.5),.29,.5)
    light = (1-.18*edge-.51*root-.08*fade(y,.86,1.))
    return webp(light[:,:,None]*np.stack([212-4*root,207-13*root,193-22*root],2))


def paint(who,parts,joints):
    rng = np.random.default_rng(54903 if who=='leo' else 77803)
    out = {'Head':portrait(who,parts['Head'],rng,joints),'Eye':{'map':iris(who,rng)}}
    if 'Arms' in parts:
        out['Arms'] = {'map':arms(parts['Arms'],joints,rng,who=='leo')}
    if 'Teeth' in parts:
        out['Teeth'] = {'map':enamel()}
    if 'Tongue' in parts:
        y,x = np.mgrid[:128,:128].astype('f')/127
        light = (.17+.83*fade(y,.17,.88))*(1-.28*fade(abs(x-.5),.27,.5))
        light += .025*noise(rng,y.shape)*y
        out['Tongue'] = {'map':webp(light[:,:,None]*np.array([163,72,75],'f'))}
    return out
