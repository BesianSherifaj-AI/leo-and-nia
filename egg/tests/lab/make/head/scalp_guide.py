"""Unwrap a narrow strip along the hairline. Coordinates are bind millimetres."""
import json
import numpy as np
from scipy.interpolate import PchipInterpolator
import cv2

# Azimuth around the cranium followed by height above the eyes. The
# temple turns back towards the ear after the fine sideburn.
LINE = {
    'nia': [[0,59.5],[6,60.6],[13,60],[22,56],[27,53],[34,47],
            [39,40],[45,29],[49,19],[52,9],[55,-8],[59,-19]],
    'leo': [[0,59.4],[5,60.9],[11,59.4],[17,61.1],[24,57.6],[30,51.8],
            [37,45.3],[43,33.1],[48,20.1],[53,9.1],[58,1.4],[62,-8.5]]
}
SCALE = 80.
SIZE = (512,256)
START = np.array([-52.,21.])
RANGE = np.array([150.,64.])


def outline(who,n):
    angle,h=np.array(LINE[who]).T
    x=np.deg2rad(angle)*SCALE
    s=np.linspace(0,x[-1],1000)
    y=PchipInterpolator(x,h)(s)
    length=np.r_[0,np.hypot(np.diff(s),np.diff(y)).cumsum()]
    t=np.linspace(0,length[-1],n)
    return np.column_stack((np.interp(t,length,s),np.interp(t,length,y)))


def strip(p):
    return p@np.array([[1,1],[-1,1]])/np.sqrt(2)


def pigment(who):
    """Coverage, independent of dye. The two sides vary slightly at runtime."""
    rng=np.random.default_rng(733 if who=='nia' else 171)
    points=strip(outline(who,512))
    x,y=points.T
    width,height=SIZE
    ss=4
    s,t=np.meshgrid(*[a+b*(np.arange(n*ss)+.5)/(n*ss) for a,b,n in zip(START,RANGE,SIZE)])
    line=np.interp(s,x,y)
    distance=t-line
    distance+=.33*np.sin(s*.78)+.21*np.sin(s*1.37)+.12*np.sin(s*4.5)
    # The shadow broadens into the dense roots. No pigment is deposited
    # on the front of the forehead beyond the reach of the shortest hairs.
    density=np.clip(.045+.87/(1+np.exp(-(distance-2.35)/1.22)),0,1)
    density*=np.clip((distance+5.5)/5.5,0,1)
    density*=np.clip((x[-1]+4-s)/7.,0,1)
    img=(density*255).astype(np.uint8)
    hair=np.zeros_like(img)
    for k in range(1550 if who=='nia' else 1180):
        u=rng.uniform(x[0]-1,x[-1]+1)
        v=np.interp(u,x,y)
        slope=(np.interp(u+.4,x,y)-np.interp(u-.4,x,y))/.8
        root=np.array([u,v+rng.normal(1.5,1.42)])
        length=rng.uniform(2.3,10.)
        # Temple hairs comb down and forward. Short forehead hairs curve
        # back into the roots without forming a straight printed line.
        sweep=np.interp(u,[-42,-16,0,28,55,78],[.38,.89,.78,.16,1.05,1.4])
        tangent=np.array([1.,slope])/np.hypot(1.,slope)
        inward=np.array([-tangent[1],tangent[0]])
        lean=rng.normal(sweep,.42)
        if k%6==0:
            length*=.64
            lean=rng.uniform(-1.7,-.7)
        a=np.linspace(0,1,8)[:,None]
        trace=root+length*(a*tangent*lean+inward*(a*(.48+.33*a)-.28*np.sin(a*3.14)))
        coords=np.rint((trace-START)/RANGE*np.array(SIZE)*ss).astype(np.int32)
        strength=rng.uniform(107,250)
        for j in range(7):
            cv2.line(hair,coords[j],coords[j+1],int(strength*(1-(j/7.)**3)),2 if j<4 else 1,cv2.LINE_AA)
    coverage=255.-(255.-img)*(1.-hair/255.)
    if who=='leo':
        # The short groom supplies the leading fibres. Keep its outer
        # six millimetres clear, then feather shadow into the dense roots.
        inside=np.clip((t-line-6.)/6.,0,1)
        coverage*=inside*inside*(3.-2.*inside)
    coverage*=np.clip((s+52)/6.,0,1)*np.clip((98.-s)/10.,0,1)
    coverage*=np.clip((85.-t)/6.,0,1)*np.clip((t-21.)/5.,0,1)
    return cv2.resize(coverage.astype('uint8'),SIZE,interpolation=cv2.INTER_AREA)


def intersect(tri,y,theta):
    # Cast from the inside, so a folded ear cannot displace the skull.
    sel=(tri[:,:,1].min(1)<=y)&(tri[:,:,1].max(1)>=y)
    origin=np.array([0.,y,28.])
    ray=np.array([np.sin(theta),0.,np.cos(theta)])
    a,b,c=(tri[sel]-origin).transpose(1,0,2)
    e,f=b-a,c-a
    cross=np.cross(ray,f)
    dot=lambda v,w:np.einsum('ij,ij->i',v,w)
    det=dot(e,cross)
    inv=np.divide(1,det,out=np.zeros_like(det),where=abs(det)>1e-9)
    u=dot(-a,cross)*inv
    q=np.cross(-a,e)
    v=(q*ray).sum(1)*inv
    d=dot(f,q)*inv
    good=(u>=-1e-7)&(v>=-1e-7)&(u+v<=1+1e-7)&(d>18.)
    return origin+ray*d[good].min()


def guide(who,tri):
    src=outline(who,40)
    out={}
    for side,sign in [('left',1),('right',-1)]:
        points=[intersect(tri,y,sign*a/SCALE) for a,y in src]
        out[side]=((np.array(points)+[0,1600,0])/1000).round(7).tolist()
    if who=='nia':
        out['earCoverage']={'fromY':1.610,'toY':1.581,'minZ':.012,'maxZ':.064,
            'outsideX':.079,'cheekGuide':[.068,1.548,.080],
            'instruction':'Sweep in front of the temple and across the upper half of the ear. Mirror X for right.'}
    return out


def publish(files,path):
    from rig import readglb
    result=dict(space='GLB bind, metres, +Y up, +Z forward, anatomical left +X',
                order='centre hairline down to sideburn, 40 samples per side')
    for who,file in files.items():
        g,get,_=readglb(file)
        tri=np.vstack([get(a['attributes']['POSITION'])[get(a['indices']).reshape(-1,3)]
                       for m in g['meshes'] if m['name'] in ('Near_Head','Near_Scalp')
                       for a in m['primitives']]).astype(float)*1000-[0.,1600.,0.]
        result[who]=guide(who,tri)
    temp=path.with_suffix('.building.json')
    temp.write_text(json.dumps(result,indent=2)+'\n',encoding='utf8',newline='\n')
    temp.replace(path)
    return result
