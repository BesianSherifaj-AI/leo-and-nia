"""Lasted low-top trainers. Local coordinates are in mm, +x towards the outside."""
import numpy as np
from dress import encode, ramp, unit

# Longitudinal stations, centre offset, half width and height over the ground.
# The medial arch recedes while the lateral wall carries through to the forefoot.
LAST = np.array([
    [-69,  0,  0,  0], [-67,  0, 13, 58], [-63,  0, 22, 84],
    [-56,  0, 30, 99], [-46,  1, 35,109], [-32,  1, 38,114],
    [-17,  1, 39,113], [  0,  2, 39,112], [ 17,  4, 38,116],
    [ 32,  5, 38,118], [ 44,  6, 39,116], [ 55,  6, 40,112],
    [ 69,  6, 41,104], [ 83,  5, 43, 96], [ 97,  4, 46, 87],
    [111,  3, 49, 79], [125,  2, 51, 71], [139,  1, 51, 65],
    [151,  0, 50, 61], [163, -1, 48, 59], [175, -3, 45, 57],
    [185, -5, 40, 55], [193, -6, 34, 52], [199, -7, 26, 49],
    [204, -8, 17, 44], [206, -8, 10, 39], [207, -8,  0,  0]
], dtype=float).T


def last(z):
    return [np.interp(z, LAST[0], row) for row in LAST[1:]]


def rocker(z):
    return 10*ramp(z, 144, 212) + 3.2*ramp(z, -46, -69)


def welt(z):
    return 23 + 4*ramp(z, 64, -48) + rocker(z)*.84


def upper(z, t):
    """t is the distance around a cross-section, -1 to 1 over the instep."""
    c, w, h = last(z)
    a = t*np.pi/2
    b = welt(z)
    # Plump quarters, a soft crease near the ball and an inset tongue.
    q = np.maximum(0, np.cos(a))**.88
    u = ramp(z, 27, 54)*ramp(z, 148, 122)
    lip = ramp(abs(t), .25, .30)*ramp(abs(t), .46, .53)
    h = np.where(w==0, b, h)
    y = b + (h-b)*q + u*(lip*2.1 - 1.5*ramp(abs(t), .34, .22))
    y -= 1.1*np.exp(-((z-138+7*t)/3.5)**2)*q
    x = c + w*np.sin(a)*(.933 + .037*np.sin(q*np.pi))
    return np.stack(np.broadcast_arrays(x, y, z), -1)


def uv(u, v):
    return np.stack(np.broadcast_arrays(u, v), -1)/1024


class Pattern:
    """Join sampled strips, retaining separate UV islands at the piping."""
    def __init__(self):
        self.p, self.uv, self.t = [], [], []
        self.count = 0

    def strip(self, p, tex, reverse=False):
        r, c = p.shape[:2]
        idx = np.arange(r*c).reshape(r,c) + self.count
        a, b = idx[:-1,:-1].ravel(), idx[1:,:-1].ravel()
        faces = np.vstack((np.stack([a,b,a+1],1), np.stack([a+1,b,b+1],1)))
        self.t.append(faces[:,::-1] if reverse else faces)
        self.p.append(p.reshape(-1,3))
        self.uv.append(np.broadcast_to(tex, (r,c,2)).reshape(-1,2))
        self.count += r*c

    def join(self, who, joints):
        p, tc, t = map(np.concatenate, (self.p, self.uv, self.t))
        # The last closes to one point at either end of the vamp.
        a, b, c = p[t].transpose(1,0,2)
        t = t[np.linalg.norm(np.cross(b-a,c-a), axis=1)>1e-5]
        keep, t = np.unique(t, return_inverse=True)
        p, tc, t = p[keep], tc[keep], t.reshape(-1,3)
        positions, weights = [], {}
        scale = 1 if who=='leo' else .94
        for i, side in enumerate('lr'):
            foot, ball = (joints[k+'_'+side] for k in ('foot','ball'))
            x,y,z = p.T*.001
            z = z*scale
            shift = (ball[0]-foot[0])*ramp(z,.012,ball[2]-foot[2])
            pos = np.column_stack((foot[0]+(-1)**i*x*scale+shift,y,foot[2]+z))
            positions.append(pos)
            bend = ramp(pos[:,2],ball[2]-.036,ball[2]+.031)
            for bone, w in [('foot_',1-bend), ('ball_',bend)]:
                weights[bone+side] = np.pad(w, (i*len(p),(1-i)*len(p)))
        return dict(p=np.vstack(positions), t=np.vstack([t, t[:,::-1]+len(p)]),
                    uv=np.vstack([tc,tc]), w=weights, d={})


def shell(m, far):
    z = LAST[0]
    if far:
        z = z[[0,2,4,6,7,9,11,13,15,16,17,19,21,23,24,26]]
    t = np.linspace(-1,1, 11 if far else 27)
    m.strip(upper(z[:,None], t), uv(16+(z[:,None]+69)*3.58, 320+300*t))

    # Continuous perimeter from heel around the outside. Keep the small
    # return under the upper so the foam meets the leather without gaps.
    c, w, _ = last(z)
    perimeter = np.r_[np.arange(len(z)), np.arange(len(z)-2,-1,-1)]
    edge = np.r_[w, -w[-2::-1]]
    x, f = c[perimeter], z[perimeter]
    length = np.r_[0, np.cumsum(np.hypot(np.diff(x+edge), np.diff(f)))]
    rows, v = [], []
    # Width, end taper, elevation fraction and corresponding atlas band.
    sections = [(.927,.980,0,767), (.99,.995,.104,754), (1,1,.208,742),
                (1,1,.285,736), (.991,.997,.32,731), (1,1,.385,725),
                (1,1,.79,684), (1.003,1,.86,678), (.996,.998,.94,670),
                (.966,.997,1.01,664), (.933,1,1,656)]
    if far:
        sections = [sections[i] for i in (0,2,7,10)]
    for width, taper, fraction, band in sections:
        y = rocker(f) + fraction*(welt(f)-rocker(f))
        rows.append(np.stack((x+width*edge, y, 69+(f-69)*taper),1))
        v.append(band)
    m.strip(np.array(rows), uv(16+992*length/length[-1], np.array(v)[:,None]))
    # Separate strips across the ball follow its rotation, even on the
    # underside. A single hub under the midfoot would stretch across it.
    k = np.linspace(-1,1, 3 if far else 7)
    xx = c[:,None]+.927*w[:,None]*k
    zz = 69+(z[:,None]-69)*.98
    base = np.stack(np.broadcast_arrays(xx,rocker(z[:,None]),zz),-1)
    m.strip(base,uv(16+(zz+69)*2.5,891+2.05*xx),True)


def hardware(m):
    # The eyestays and laces use the same curved surface as the upper.
    # Each lace turns down through the eyelet, and alternates over/under.
    rows = np.arange(55,126,14)
    def eye(z):
        return .397-.00089*(z-55)

    for z in rows:
        for side in (-1,1):
            t = side*eye(z)
            p = upper(z,t)
            u = unit(upper(z,t+.01)-upper(z,t-.01))
            n = unit(np.cross(upper(z+1,t)-upper(z-1,t), u))
            v = np.cross(u,n)
            a = np.linspace(0,2*np.pi,11)[:,None]
            d = np.cos(a)*u + np.sin(a)*v
            ring = [p+d*r+n*h for r,h in [(4.4,-.35),(3.6,1.15),(2.55,1.05),(1.95,-1.8)]]
            m.strip(np.array(ring), uv(np.array([787,814,834,864])[:,None],
                                      np.linspace(632,644,len(a))))

    def lace(z0, z1, side, over):
        s = np.array([0,.04,.12,.28,.5,.72,.88,.96,1.])
        z = z0 + (z1-z0)*s
        t = side*(eye(z0)*(1-s)-eye(z1)*s)
        up = unit(np.cross(upper(z+1,t)-upper(z-1,t), upper(z,t+.01)-upper(z,t-.01)))
        lift = np.array([-1.6,1.5,3.3,3.7,3.7,3.7,3.3,1.5,-1.6])
        lift += (2.65 if over else -.15)*np.sin(np.pi*s)**4
        spine = upper(z,t)+lift[:,None]*up
        tangent = unit(np.gradient(spine,axis=0))
        across = unit(np.cross(tangent,up))
        top = np.cross(across,tangent)
        a = np.linspace(0,2*np.pi,7)[None,:,None]
        tube = spine[:,None,:] + 2.95*np.cos(a)*across[:,None,:] + 1.22*np.sin(a)*top[:,None,:]
        m.strip(tube,uv(40+460*s[:,None], np.linspace(630,646,7)))
    for i,(a,b) in enumerate(zip(rows,rows[1:])):
        lace(a,b,1,i%2==0)
        lace(a,b,-1,i%2!=0)
    lace(rows[-1],rows[-1],1,False)


def collar(m, far):
    # Padded heel and a dark knit return disappearing into the trousers.
    # This overlaps the inner hem even on the gathered jogger.
    a = np.linspace(0,2*np.pi,9 if far else 23)
    r = [(28,46,67,861), (33,48,87,897), (34,47,95,919),
         (33,45,99,930), (31,40,101,951), (29,36,99,964),
         (30,34,110,975), (29,33,135,995)]
    if far:
        r = [r[0],r[3],r[-1]]
    rows, v = [], []
    for rx,rz,y,band in r:
        rows.append(np.stack((rx*np.sin(a), y+3*np.cos(2*a), rz*np.cos(a)-2),1))
        v.append(band)
    m.strip(np.array(rows), uv(np.linspace(746,995,len(a)),np.array(v)[:,None]),True)


def atlas(who):
    """Unwrapped vamp, cupsole, outsole, hardware, and knit ankle return."""
    leo = who=='leo'
    rng = np.random.default_rng(477 if leo else 908)
    y,x = np.indices((1024,1024),dtype='f')
    noise = rng.standard_normal(x.shape,dtype='f')
    rgb = np.zeros((*x.shape,3),dtype='f')
    relief = np.zeros_like(x)

    def bell(d,r):
        return np.exp(-(d/r)**2)

    def tone(g):
        rgb[:] += g[:,:,None]

    def stitch(d,run,mask=1):
        # Fold shadow, bevel and individually separated stitches.
        thread = bell(d-5.6,1.45)*(.70+.30*np.cos(run*.61))
        hole = bell(d-5.6,2.35)*(.72-.28*np.cos(run*.61))
        bevel = bell(d-1.9,1.6)
        shadow = bell(d+1,3.2)
        tone((26*bevel-43*shadow+43*thread-34*hole)*mask)
        relief[:] += (.55*bevel-.75*shadow+.85*thread-.35*hole)*mask

    z = (x-16)/3.58-69
    t = (y-320)/300
    a = abs(t)
    base = (204,201,184) if leo else (222,215,201)
    suede = (155,153,134) if leo else (190,169,151)
    trim = (59,81,73) if leo else (137,75,64)
    lining = (59,57,50) if leo else (99,79,73)
    rgb[:] = base
    # The stitch distances are in atlas pixels. Toe overlay wraps into
    # the lateral mudguard and the rear overlay follows the heel counter.
    toe = (z-179+79*a**1.95)*2.55
    heel = (5-z+20*np.sin(5*a-2.9)+17*a)*2.9
    quarter = (a-.58-.06*np.sin(.045*z))*300
    throat = (.44-.00091*(z-55)-a)*300
    tongue = (.288-.00065*(z-55)-a)*300
    end = (136-12*a-z)*3.58
    throat = np.minimum(throat,end)
    tongue = np.minimum(tongue,end-8)
    vamp = np.maximum(heel,toe)
    insert = np.minimum(quarter,-vamp)
    rgb[insert>0] = (183,183,165) if leo else (210,199,183)
    stitch(quarter,x,ramp(vamp,2,-4))
    rgb[vamp>=0] = suede
    stitch(vamp,y+1.6*x)
    stitch(vamp-9,y+1.6*x,ramp(a,.48,.74))
    # Accent on the Achilles wrap, narrow piping near the collar.
    tab = (np.minimum(-z-30-7*np.cos(a*6),(.78-a)*80))*3
    rgb[tab>0] = trim
    stitch(tab,x+y)
    edge = np.minimum((39-z)*3.5,(.545-a)*300)
    rgb[edge>0] = tuple(.72*k+.28*b for k,b in zip(lining,trim))
    stitch(-edge,x+y)
    rgb[(throat>0)&(z>39)] = suede
    stitch(throat,x+y,ramp(z,36,42))
    rgb[(tongue>0)&(z>38)] = (168,164,145) if leo else (189,175,161)
    stitch(-tongue,x+y,ramp(z,36,42))
    # Fine woven jacquard on the tongue, nap on the split leather, and
    # punched breathable rows following the curve of the forefoot.
    knit = (tongue>0)&(z>38)
    weave = np.sin(x*1.7+.8*np.cos(y*1.6))*np.cos(y*1.41)
    grain = noise*np.where(vamp>0,6.5,3.8)+knit*weave*11
    tone(grain)
    relief += .028*grain
    along = (z+22*t*t-142)/6.6
    dist = np.hypot((along-np.round(along))*23.6,
                    ((y-320+9*(np.round(along)%2)+9)%18)-9)
    holes = (along>-.4)&(along<4.4)&(a<.37)&(toe<-8)
    tone((bell(dist-3.7,1.4)*17-bell(dist,2.75)*110)*holes)
    relief += (-1.85*bell(dist,2.8)+.38*bell(dist-3.6,1.3))*holes
    # Three small vents on each medial and lateral quarter.
    for i in range(3):
        hole = np.hypot((z-61-7*i)*3.58, (a-.69-.013*i)*300)
        tone(17*bell(hole-4.9,1.3)-96*bell(hole,3.3))
        relief += .35*bell(hole-4.7,1.6)-1.6*bell(hole,3.4)
    # Contact shade beneath each crossing and dark bore inside each eyelet.
    for i in range(6):
        zi = 55+i*14
        ti = .397-.00089*(zi-55)
        eye = np.hypot((a-ti)*300,(z-zi)*3.58)
        tone(-106*bell(eye,10)-19*bell(eye,19))
        if i<5:
            for side in (-1,1):
                across = (1-side*t/ti)*.5
                shadow = bell((z-zi-14*across-1.5),4.7)*ramp(a,ti,ti-.06)
                tone(-48*shadow)
    tone(-38*bell(z+4,58)*ramp(a,.93,.53)-46*bell(a-1,.048))
    tone(-18*bell(z-139+7*t,3.4)*ramp(a,.75,.27))
    # Woven flat lace and burnished hardware. Pad islands for mip filtering.
    band = (y>=625)&(y<652)
    lace = band&(x<660)
    rgb[lace] = (226,220,199) if leo else (237,227,210)
    weave = np.sin(1.03*x+.92*y)*np.cos(1.16*y-.37*x)
    tone(lace*(8*weave+3*noise-35*bell(x-40,40)-35*bell(x-500,40)))
    relief[band]=.04*noise[band]
    relief[lace]+=.22*weave[lace]
    metal = band&~lace
    rgb[metal] = (134,123,100) if leo else (164,132,109)
    tone((64*bell(x-813,6)-97*ramp(x,825,844))*metal)

    sidewall = (y>=652)&(y<779)
    gum = (124,87,58) if leo else (142,98,65)
    rgb[sidewall] = (218,212,194) if leo else (228,219,200)
    rgb[sidewall&(y>737)] = gum
    rgb[sidewall&(y>726)&(y<731)] = trim
    grain = .10*noise+.11*np.sin(x*1.8)*np.sin(y*2.1)
    knurl = np.maximum(0,np.cos(x*.94+.11*y))**4
    relief[sidewall] = (grain-.53*bell(y-681,2)-.68*bell(y-728,3)
                         -.45*knurl*ramp(y,737,747))[sidewall]
    tone(sidewall*(22*grain-22*knurl*ramp(y,737,746)-40*bell(y-681,2)-31*bell(y-731,2)
                   -50*bell(y-656,6)-19*bell(y-764,8)))
    stitch(y-686,x,sidewall)
    bottom = y>=779
    rgb[bottom] = gum
    # Siped herringbone sole with curved flex grooves and a pivot circle.
    side = (y-891)/2.05
    z = (x-16)/2.5-69
    pivot = np.hypot(z-128,side+14)
    chevron = abs((z+.58*abs(side)+6)%12-6)
    channel = np.minimum(abs(abs(side)-35),abs((side+9)%18-9))
    groove = np.minimum(abs(z-92+.006*side**2),abs(z-153+.006*side**2))
    cuts = np.where(pivot<25,abs((pivot+3)%6-3),np.minimum(chevron,channel))
    tread = ramp(cuts,.25,1.8)*ramp(groove,1.3,3.1)
    relief[bottom] = (2.45*tread+.09*noise)[bottom]
    tone(bottom*(43*tread-36+5*noise))
    # The ankle knit shares the unused corner of the outsole island.
    ank = (x>720)&(y>815)
    rgb[ank] = tuple(.72*k+.28*b for k,b in zip(lining,trim))
    rgb[ank&(y>931)] = lining
    stitch(913-y,x,ank)
    rib = np.sin(1.35*x)*ramp(y,950,966)
    tone(ank*(8*rib-39*bell(y-960,16)+4*noise))
    relief[ank] = (.18*rib+.10*noise)[ank]

    dv,du = np.gradient(relief)
    normal = unit(np.stack((-du,dv,np.ones_like(du)),2))
    return {'map':encode(rgb,88), 'normal':encode((normal+1)*127.5,81)}


def finish(who,parts,J,maps):
    for far in (False,True):
        m = Pattern()
        shell(m,far)
        collar(m,far)
        if not far:
            hardware(m)
        parts['Far_Shoes' if far else 'Shoes'] = m.join(who,J)
    maps['Shoes'] = atlas(who)
