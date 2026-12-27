"""An anatomical edit shared by near and distant surfaces, in bind millimetres."""
import numpy as np

def fade(v,a,b):
    t=np.clip((v-a)/(b-a),0.,1.)
    return t*t*(3.-2.*t)

def bell(v,r):
    return np.exp(-(v/r)**2)

def fit(points,part,who='nia'):
    x,y,z=(points*1000-[0,1600,0]).T
    a=np.abs(x)
    sign=np.sign(x)
    if part=='Eye' or (who=='leo' and part in ('Tongue','Teeth')):
        return points
    # Carry the dental arches and tongue with the lip line.
    if part in ('Teeth','Tongue'):
        return points+[0,.00288,0]
    front=fade(z,65,118)
    # Give the upper lid a fold and a small cushion over the tarsal plate.
    # The band rolls away from the socket near the tear duct and canthus.
    arch=7.6-.018*(a-31)**2+.07*(a-31)
    lidFold=bell(a-31,12.8)*front*(.36*bell(y-arch+1.92,1.4)
                                  -.47*bell(y-arch,1.15)+.32*bell(y+6.9,1.8))
    if who=='leo':
        # Keep the angle of the mandible behind the cheekbone. Flatten
        # the slight dip in the bridge between the glabella and the tip.
        jaw=bell(a-55,15)*bell(y+64,26)*fade(z,8,54)
        bridge=bell(x,9)*bell(y+16,17)*fade(z,117,141)
        lid=bell(a-30,11)*bell(y-4,3.7)*front
        dx=-sign*2.46*jaw
        dy=-.58*lid+.48*bell(y-19,11)*bell(a-29,24)*front
        dz=1.75*bridge-.65*jaw+.19*lid+.74*lidFold
        dy+=.43*bell(a-24,11)*bell(y+65,7)*front
        dz+=.74*bell(a-33,14)*bell(y+24,12)*front
        return points+.001*np.c_[dx,dy,dz]*fade(y,-110,-90)[:,None]
    cheek=bell(a-39,18)*bell(y+24,16)*front
    brow=bell(a-32,25)*bell(y-15,9)*fade(z,75,109)
    # Round off the angle towards the chin. Protect the rear ramus and
    # both ends of the throat, especially the body's shared ring.
    jaw=fade(z,21,71)*fade(-y,45,81)*fade(-y,119,104)
    chin=bell(y+99,14)*fade(z,73,116)
    lower=fade(y,-124,-106)
    dx=-sign*jaw*(1.02*bell(a-40,17)+1.07*bell(a-23,13))*fade(a,0,15)
    dx-=.051*x*fade(a,28,62)*fade(y,-4,27)*fade(y,113,76)
    # Round the turn at the angle rather than cutting into the chin.
    angle=bell(a-54,15)*bell(y+78,19)*fade(z,36,67)
    dx-=sign*angle*3.14
    dy=1.94*cheek+2.48*brow-.58*chin*bell(x,31)+.91*angle
    dz=3.82*cheek-1.43*jaw*bell(a-44,17)-1.95*chin*bell(x,22)
    dz+=1.37*bell(y+46,19)*bell(a-43,17)*front+lidFold
    # Preserve lid aperture while opening the space between eye and brow.
    dy+=1.19*fade(a,33,49)*bell(y-2,9)*front
    # Keep the wet lower edge just over the limbus. The marginal arc has
    # a small temporal tilt, and tapers out before either canthus.
    edge=bell(a-30,11.5)*front
    dy+=edge*(1.01*bell(y+4,4.5)-.34*bell(y-4,3.8))
    dx-=sign*.55*bell(a-44,6.5)*bell(y,7)*front
    dx+=sign*.57*bell(a-16.5,5.4)*bell(y,5)*front
    mouth=fade(z,88,124)*fade(a,40,21)*fade(-y,39,55)*fade(-y,94,77)
    corner=bell(a-24,9)*bell(y+64,9)*front
    dx+=sign*corner*2.24
    dy+=2.88*mouth+corner*(.51+.81*sign)
    dy+=bell(y+72,6.7)*bell(x,17)*front*2.16-.72*bell(y+58,4.8)*bell(x,18)*front
    dz-=.53*bell(y+71,5.8)*bell(x,19)*front
    dz-=.72*corner
    dimple=bell(a-30,5.6)*bell(y+59,7.5)*front
    dz-=(1.78-.22*sign)*dimple
    dz+=1.06*bell(a-33,11)*bell(y+46,13)*front
    # Rounded transitions between the malar pad and the nasal wing.
    furrow=bell(a-18+.42*(y+40),3.45)*bell(y+52,14)*front
    dz-=(.94-.24*sign)*furrow
    # A narrower tip with lateral wings. Lift the base of the upper lip
    # without turning the tip upwards.
    bulb=bell(y+36,8)*fade(z,128,149)
    dx+=sign*(1.81*bell(a-15,8.8)*bell(y+40,7)*front-.73*bulb*bell(a-6,5)*fade(a,0,4))
    dy-=1.14*bell(y+40,7.4)*bell(x,14)*front
    dz-=1.17*bulb-.75*bell(y+38,6.1)*bell(a-13,6)*front
    return points+.001*np.c_[dx,dy,dz]*lower[:,None]

def seat_crowns(p):
    # Extend the upper crowns toward the gumline while preserving their
    # contact with the lower lip. Each crown has four rings of eight.
    upper=p[:384].reshape(2,6,4,8,3)
    upper[...,1]+=np.array([.00268,.00209,.00135,.00108])[:,None]
    upper[...,2]+=np.array([.00032,.00055,.00069,.00052])[:,None]
    upper[:,0,3,:,0]*=.978
    # Roll each shoulder into the next tooth. Vary the depth more than
    # the biting edge so there is a continuous line at /f/ and /v/.
    upper[:,:,2:4,[0,3],1]+=.00018
    upper[:,:,1:3,1:3,2]+=.00031
    upper[:,1,2:,:,2]-=.00038
    upper[:,2,2:,:,2]+=.00017
    # The lateral is only slightly shorter than the central incisor.
    # A larger step leaves a visible gap behind a parted upper lip.
    upper[:,1,1:,:,1]-=np.array([.00035,.00079,.00103])[:,None]
    upper[:,2,2:,:,1]+=.00031
    tip=upper[:,:3,3,:,0]
    tip+=(tip-tip.mean(axis=2,keepdims=True))*.094
    upper[:,0,3,:,0]*=.954
    # Different crown lengths and a slight roll at the biting edge break
    # the straight line across the central and lateral incisors.
    height=np.array([[.27,.46,.02,.18,.25,.08],[.14,.81,.01,.31,.18,.13]])
    upper[:,:,2:,:,1]+=.001*height[:,:,None,None]*np.array([.45,1.])[:,None]
    upper[:,:,2:,:,2]+=.001*np.array([[.12,-.21,.18,.02,0,0],[-.09,-.14,.08,.03,0,0]])[:,:,None,None]
    upper[:,:,3,[0,3],1]+=.00029
    # Let the lateral turn in towards the canine. Raise both sides of
    # the edge so the tongue-facing surface follows the visible contour.
    upper[:,1,3,[3,4],1]+=.00038
    upper[:,1,2:,[1,2],2]-=.00021
    upper[:,2,3,[0,3,4,7],1]+=.00023
    upper[:,0,3,[0,7],1]+=.00012
    upper[:,0,1:3,[1,2],2]+=.00020
    # The incisal edge rounds back into each neighbour, with a short
    # straight cutting face between the shoulders. Keep the roots seated.
    upper[:,:3,3,[0,3,4,7],1]+=.00036
    upper[:,:3,3,[0,3],2]-=.00033
    upper[:,:3,2,[0,3],2]-=.00019
    upper[:,0,3,[1,2],1]-=.00017
    upper[:,1,3,[1,2],1]+=.00019
    upper[:,2,3,1,1]-=.00021
    p[768:912,1]+=.00268
    p[768:912,2]+=.00032

def reshape(part,p,n,who='nia'):
    # Transport the original smooth normals through the local Jacobian.
    # Recomputing them separately would introduce lines on partition edges.
    q=fit(p,part,who)
    if n is None or part in ('Eye','Teeth','Tongue'):
        return q,n
    axes=np.eye(3)*.00001
    matrix=np.stack([(fit(p+axis,part,who)-fit(p-axis,part,who))/.00002 for axis in axes],axis=1)
    normal=np.linalg.solve(matrix,n[...,None])[...,0]
    normal/=np.maximum(1.e-10,np.linalg.norm(normal,axis=1,keepdims=True))
    mask=np.all(q==p,axis=1)
    normal[mask]=n[mask]
    return q,normal
