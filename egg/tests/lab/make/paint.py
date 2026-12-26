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
    del a,b,c,u,v,d,s,t,inv,x,y
    _,nearest = cv2.distanceTransformWithLabels((label==0).astype('uint8'),cv2.DIST_L2,5,labelType=cv2.DIST_LABEL_PIXEL)
    # Interpolate in strips to avoid expanding all three corners of every
    # covered pixel into a second full-resolution, multi-channel atlas.
    fields = fields.astype('f',copy=False)
    values = np.empty((len(ids),fields.shape[1]),'f')
    for i in range(0,len(ids),65536):
        strip = slice(i,i+65536)
        np.einsum('ijk,ij->ik',fields[ids[strip]],weights[strip],out=values[strip])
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


def whiskers(x,dy,beard):
    """Short, tapered hairs growing outwards on the upper lip and down
    towards the jaw elsewhere. Only draw roots in the facial hair region."""
    rng = np.random.default_rng(7361)
    # The central muzzle has more texture compression than the broad jaw.
    # Use many shorter strokes there to avoid a sparse, spotty moustache.
    central = fade(abs(x),34,12)
    v,u = np.nonzero((beard>.04)&(rng.random(x.shape,dtype='f')<.023+.025*central))
    side = np.tanh(x[v,u]/6)
    angle = side*np.where(dy[v,u]>1,.82,-.38)+rng.normal(0,.37,len(v))
    length = rng.uniform(2.1,8.2,len(v))*(1-.33*central[v,u])
    ends = np.column_stack([u+length*np.sin(angle),v+length*np.cos(angle)])
    strokes = np.zeros(x.shape,'uint8')
    for src,dst,tone in zip(zip(u.tolist(),v.tolist()),np.rint(ends).astype('i').tolist(),
                            rng.integers(123,253,len(v)).tolist()):
        cv2.line(strokes,src,dst,tone,1,cv2.LINE_AA)
        strokes[src[1],src[0]] = 255
    return cv2.GaussianBlur(strokes,(3,3),.52).astype('f')/255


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
    # Keep the atlas in single precision even with double-precision joints.
    eye = (joints['eye_l']*1000).astype('f')
    mouth = float(np.median(fields[fields[:,3]>.9,1])) if np.any(fields[:,3]>.9) else (1531 if leo else 1537)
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
    tip = dab(0,-37 if leo else -32,14,11)
    tzone = dab(0,21,23,28)+dab(0,-14,12,24)+tip
    ear = fade(a,62,76)*bell(b+13,37)*bell(z-35,37)
    socket = dab(30,-1,22,13)
    eye_bag = dab(28,-10,18,5)
    brow = dab(33,12,21,5)
    temple = dab(53,7,11,17)
    tear = dab(15,-2,4,3)
    folds = front*bell(dy-9,19)*bell(a-22+.49*(dy-9)+.013*(dy-9)**2,4.)
    half = float(np.percentile(abs(fields[fields[:,3]>.9,0]),99)) if np.any(fields[:,3]>.9) else 25.
    corner = front*bell(a-half,2.25)*bell(dy+1,1.85)
    chin = front*bell(dy+20,9)*bell(a,25)
    philtrum = front*bell(a,3.7)*bell(dy-12,4.5)
    # Recesses darken independently of tint. Keep jaw and neck tone continuous.
    # Keep narrow nostrils and the mouth contact. The shallower shadows in
    # skin soften over several millimetres instead of following mesh facets.
    ao = cv2.GaussianBlur(ao,(0,0),1.4)
    soft = cv2.GaussianBlur(ao,(0,0),6.5)
    ao = soft+(ao-soft)*(.31+.69*fade(ao,.20,.51))
    turn = front*fade(a,half-9,half)*fade(a,half+8,half+1)*bell(dy+1,5)
    ao *= 1-.32*turn*(1-inside)
    rgb = np.empty((h,w,3),'f')
    rgb[:] = (213,222,232) if leo else (215,222,232)
    def pigment(region,r,g,b):
        for c,delta in enumerate((r,g,b)):
            rgb[:,:,c] += delta*region
    pigment((.51 if leo else .81)*cheek+.56*tip+.91*ear,12,-9,-4)
    pigment(dab(25,-24,22,12),3,-2,4)
    pigment(dab(30,-24,32,46),3,1,1 if leo else 5)
    pigment(dab(39,-19,17,9),6,5,4)
    pigment(dab(18,-26,7,17),-4,-6,-5)
    pigment(dab(2,-14,4,16),4,4,3)
    pigment(dab(36,-16,16,10),4,4,3)
    pigment(dab(47,-40,15,19),-6,-5,-3)
    pigment(tzone,2,0,-4)
    pigment(eye_bag,2,-3,2)
    pigment(socket,1,-6,-6)
    pigment(brow,-3,-6,-5)
    pigment(lids, *((-2,-11,-9) if leo else (2,-15,-11)))
    pigment(tear, *((8,-15,-10) if leo else (14,-24,-16)))
    pigment(dab(19,4,12,10),5,3,2 if leo else 5)
    waterline = fade(lids,.68,.96)*fade(b,1,-2)*front
    pigment(waterline, *((6,2,4) if leo else (21,3,6)))
    pigment(corner,-12,-17,-16)
    pigment(.23*philtrum,-26,-36,-33)
    pigment(folds,-4,-6,-5)
    pigment(temple,-5,-4,1)
    pigment(chin,2,-1,1)
    del soft,socket,brow,tear,corner,philtrum,chin
    # The resting creases and the compression of moving skin are separate.
    # Coordinates are in mm about the midpoint between the two eye centres.
    streak = grain(18)
    line = np.zeros((h,w),'f')
    active = np.zeros_like(line)
    for i,yy in enumerate((30,36,42)):
        arc = b-yy+.0021*x*x-.23*streak-.91*np.sin(.10*x+yy)
        active += (.77-.12*i)*dab(0,yy,39-3*i,7)*bell(arc,.64)
    # Paired glabellar furrows and short oblique folds on each nasal wall.
    active += .77*dab(5,17,7,7)*bell(a-4-.15*(b-16)+.18*streak,.78)
    for yy in (-13,-17,-21):
        active += .79*dab(9,yy,6,6)*bell(b-yy+.63*(a-9)+.16*streak,.60)
    for i in range(3):
        path = b+2.3-(eyeX-14)*(.39*i-.66)+.15*streak
        active += .76*bell(path,.51)*dab(51,-4,6.8,7)
    active += .61*dab(33,-9,12,5)*bell(b+10-.017*eyeX**2+.15*streak,.58)
    active += .78*folds*bell(a-22+.49*(dy-9)+.013*(dy-9)**2+.22*streak,1.16)
    active *= (1-inside)*(.96 if leo else .84)
    line += .56*dab(28,-8,13,7)*bell(b+9-.018*eyeX**2+.28*streak,.55)
    line += .85*front*bell(dy+12.5-.008*x*x,1.8)*bell(a,12)
    # The lid folds back into the orbit. Its upper rim catches a fine line
    # of light directly below the crease, and the lower rim occludes the globe.
    arch = b - (5.85 if leo else 7.6) + .019*eyeX**2 - .072*eyeX + .11*streak
    span = dab(30,5,15,9)
    crease = bell(arch,.64)*span
    pigment(crease,-47,-53,-49)
    pigment(fade(b,.25,2.6)*fade(lids,.42,.9),-37,-40,-38)
    pigment(bell(arch+1.16,1.04)*span,12,10,7)
    pigment(bell(arch-2.4,3.2)*span,-8,-11,-10)
    pigment(dab(32,12 if leo else 14,20,4),-7,-10,-9)
    pigment(dab(15,-1,3.4,2.9),-5,-13,-11)
    pigment(bell(b+5.7-.018*eyeX**2,.82)*dab(28,-5,14,6),7,5,4)
    pigment(line,-14,-18,-16)
    pigment(active,-3,-4,-4)
    del arc,path,folds,arch,span,eyeX
    # Soft two-tone vermilion with a narrow seam and short radial lip grooves.
    lip = np.clip(lip,0,1)**1.08
    lip *= 1-.39*turn
    upper = fade(dy,-.7,1.8)
    groove = lip*bell(np.sin(2.9*x+.035*dy*x+1.23*streak),.37)
    pigment(lip,-7 if leo else 3,-30 if leo else -40,-12 if leo else 12)
    pigment(lip*upper,-14,-14,-13)
    pigment(lip*bell(dy+4.7,3.1)*bell(a,16),7 if leo else 12,10,10)
    pigment(groove,-9,-11,-10)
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
    spots = cv2.GaussianBlur((grain(1)>2.95).astype('f'),(0,0),1.43)
    pigment(amber,2.53,3.32,3.48)
    pigment(grain(30),1.61,-1.34,-1.74)
    pigment((cheek+.63*tip+.39*temple)*np.clip(spots*14,0,1),-50,-63,-66)
    # A few faint, unequal sun spots below the outer corners of the eyes.
    for sx,sy,r in ((41,-18,.55),(-35,-21,.84),(-39,-19,.37),(46,-25,.46)):
        pigment(bell(x-sx*(1 if leo else -1),r)*bell(b-sy,r*.88)*front,-27,-34,-37)
    pigment(fine,1.1,1.3,1.2)
    pigment(pores,-23,-27,-26)
    del pore,core,rim,strength,amber,spots,temple,cheek
    if leo:
        moustache = bell(dy-13+.35*a,7.1)*fade(a,30,18)*(.73+.27*fade(a,0,6))
        chin = fade(-dy,10,28)+.69*bell(dy+14,7)*bell(a,12)
        jaw = fade(a,17,33)*fade(dy,8+.74*(a-34)+streak,-9+.74*(a-34)+streak)
        jaw += .39*bell(a-26,6)*bell(dy+5,16)
        beard = np.clip(chin+jaw+moustache,0,1)*fade(y,1486,1507)*fade(z,eye[2]-71,eye[2]-25)
        beard *= (1-fade(lip,0,.32))*(1-inside)
        stubble = whiskers(x,dy,beard)
        pigment(beard*(1+.10*streak),-23,-18,-13)
        pigment(beard*stubble,-117,-110,-101)
        height_stubble = .21*beard*stubble
        del beard,stubble,moustache
    nasal = dab(9,-42 if leo else -37,7,6)
    pigment(nasal*fade(ao,.22,.55),-43,-49,-46)
    lower = fade(y,1498,1479)
    ao = ao*(1-lower)+lower*(.05+.09*fade(a,20,76))
    # Shallow hollows already receive less light in the scene. Keep the
    # deeper occlusion in the nostrils and where the lips touch.
    ao *= 1-.29*dab(28,0,23,14)*(1-lids*.68)
    rgb *= (1-(.34+.17*lower)*np.minimum(ao,.98)-.23*fade(ao,.37,.83))[:,:,None]
    rgb *= throat(x,y,z,leo)[:,:,None]
    rgb *= (1-.79*fade(inside,.08,.97))[:,:,None]
    rough = np.clip(.545-.075*tzone+.034*eye_bag-.03*lids+.018*streak+.041*fine,.421,.63)
    rough = rough*(1-lip)+lip*((.459 if leo else .401)+.036*upper+.045*groove)
    wet = waterline+(.19 if leo else .48)*lip*bell(dy+4.7,3)*bell(a,16)*(1-.68*groove)
    rough -= .035*lids+.119*wet
    height = .049*grain(3)+.022*grain(8)+.020*fine-1.08*pores-.13*groove-.19*line-.30*crease
    if leo:
        height += height_stubble
    height = cv2.GaussianBlur(height,(0,0),.52)
    height = cv2.resize(height,(1280,1024),interpolation=cv2.INTER_AREA)
    dv,du = np.gradient(height)
    # Positive texture v runs downward in glTF. Tangent-space normals follow UV0.
    norm = np.stack([-du,-dv,np.ones_like(du)],2)
    norm /= np.linalg.norm(norm,axis=2,keepdims=True)
    # The alpha channel retains the continuous depth profile. Derive its two
    # slopes only where an expression actually compresses the skin.
    relief = cv2.resize(active,(1280,1024),interpolation=cv2.INTER_AREA)
    relief = cv2.GaussianBlur(relief,(0,0),.56)
    norm = np.dstack([norm*127.5+127.5,255-218*np.clip(relief,0,1)])
    # Thin alar wings and pinna transmit more than the rest of the face.
    thin = np.clip(ear+.31*nasal+.06*tip,0,1)*(1-inside)
    # Store the distance to each cut as a single polar coordinate. Both use
    # the same scalp, so the loader can fade its shadow for a shaved head.
    from groom import Scalp
    zz=z-eye[2]+80
    az=np.degrees(np.arctan2(x,zz))
    tilt=np.degrees(np.arctan2(np.hypot(x,zz),b-8))
    contact=np.clip(.5+(Scalp.edge(az,False)-tilt+.36*streak+.68*fine)/28,.035,1)
    packed = np.stack([wet,rough,thin,contact],2)
    return dict(map=webp(rgb,quality=95),normal=webp(norm,quality=98),
                rough=webp(packed*255,(768,640),96))


def iris(who, rng):
    # Tangled radial fibres, pupillary ruff, collarette, crypts and limbus.
    w,h = 768,384
    yy,xx = np.mgrid[:h,:w].astype('f')
    lon,lat = ((xx+.5)/w-.5)*2*np.pi, (.5-(yy+.5)/h)*np.pi
    x,y = np.sin(lon)*np.cos(lat),np.sin(lat)
    from glb import radius
    r = np.sqrt(x*x+y*y)*(radius(who)*1000/(6.06 if who=='leo' else 6.39))
    r[np.cos(lon)<0] = 4
    a = np.arctan2(y,x)
    def fiber(count,scale,distort):
        t = np.linspace(-np.pi,np.pi,count)
        n = rng.normal(size=count)
        n[-1] = n[0]
        return np.interp((a+distort*np.sin(scale*a+r*5)+np.pi)%(2*np.pi)-np.pi,t,n).astype('f')
    rays = fiber(245,19,.020)+.56*fiber(394,28,.013)
    flecks = fiber(94,9,.043)+.7*fiber(38,7,.030)
    collarette = .565+.026*flecks+.009*rays
    glow = bell(r-collarette,.063)
    ring = bell(r-.69,.293)
    iris = np.zeros((h,w,3),'f')
    rgb = np.empty_like(iris)
    rgb[:] = (199,193,189) if who=="leo" else (194,187,184)
    def add(img,weight,tint):
        for c,k in enumerate(tint):
            img[:,:,c] += weight*k
    add(rgb,fade(r,1.11,2.6),(7,-26,-22))
    add(rgb,bell(r-1.03,.14),(-18,-17,-14))
    add(rgb,noise(rng,(h,w),7),(2,4,4))
    for i in range(24):
        branch = rng.uniform(-np.pi,np.pi)
        angle = a-branch+.01*np.sin(18*r+i)+.042*np.sin(6*r-i)
        add(rgb,bell(angle,.009)*fade(r,rng.uniform(1.05,1.8),2.4),(-4,-33,-25))
    if who=='leo':
        iris[:] = (39,40,32)
        add(iris,ring,(75,75,49))
        add(iris,glow,(35,23,8))
        add(iris,fade(r,.80,.53),(19,7,-11))
    else:
        iris[:] = (34,23,18)
        add(iris,ring,(62,39,19))
        add(iris,glow,(22,14,7))
        add(iris,fade(r,.83,.56),(8,3,1))
    # Fine fibres sit in broader irregular sectors. The small openings
    # just outside the collarette interrupt the spokes near the pupil.
    crypts = bell(r-collarette-.06,.083)*fade(flecks,.47,1.35)
    add(iris,ring*(.68*rays+.60*flecks),(21,16,12))
    add(iris,crypts,(-33,-29,-19))
    add(iris,ring*np.sin(101*r+.6*rays+.8*flecks),(3,2,1))
    iris *= (1-.46*fade(r+.008*flecks,.83,.99))[:,:,None]
    pupil = (.392 if who=='leo' else .442)+.006*flecks
    blend = fade(r,pupil-.023,pupil+.035)[:,:,None]
    iris = iris*blend+np.array([7,6,6],'f')*(1-blend)
    blend = fade(r+.006*flecks,.957,1.057)[:,:,None]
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
    root = fade(y,.73,.055)
    edge = fade(abs(x-.5),.25,.5)
    light = (1-.21*edge-.52*root-.09*fade(y,.86,1.))
    return webp(light[:,:,None]*np.stack([196-4*root,190-13*root,178-22*root],2))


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
