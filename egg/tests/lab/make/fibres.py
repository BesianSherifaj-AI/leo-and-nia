"""Bake local muscle displacement and the corresponding rotation of the surface normal."""
import numpy as np
from glb import normals,unit
from deform import bell,radial
from dress import ramp
from limbs import palm_frame

def bake(who,parts,J):
    # Fit the two dominant fibre fields per sample. The shader consumes four
    # attributes, independent of the number of voluntary controls.
    objects=[parts[k] for k in ('Arms','Shoulders','Shirt','Pants','Legs') if k in parts]
    p=np.concatenate([o['p'] for o in objects])
    t=np.vstack([o['t']+i for o,i in zip(objects,np.cumsum([0]+[len(o['p']) for o in objects]))])
    q,ix=np.unique(p.round(6),axis=0,return_inverse=True)
    ix=ix.ravel()
    tris=ix[t]
    n=normals(q,tris)
    xyz=q.copy()
    sign=np.where(q[:,0]<0,-1,1)
    xyz[:,0]*=sign
    x,y,z=xyz.T
    strength=(1 if who=='leo' else .73)
    field=np.zeros((len(q),30,3),'f')
    outward=n.copy();outward[:,0]*=sign
    def add(i,mm,axis=None,slide=0):
        vec=outward*mm[:,None]
        if axis is not None:vec+=np.outer(slide,axis)
        field[:,i]=vec*(.001*strength)
    a,b,c=(J[k+'_l'] for k in ('upperarm','lowerarm','hand'))
    u,nu,ru=radial(xyz,a,b);v,nv,rv=radial(xyz,b,c)
    axis=unit(b-a);fore=unit(c-b)
    front=unit(fore-axis*(fore@axis))
    lateral=unit(np.cross(front,axis))
    f=nu@front;side=nu@lateral
    upper=ramp(ru,.092,.060)*ramp(x,.133,.205)*ramp(u,1.03,.91)
    cap=upper*bell(u-.135,.234)*ramp(u,-.21,.035)
    add(0,5.3*cap*ramp(f,-.22,.8));add(1,5.8*cap*ramp(side,-.12,.8)*bell(f,.68))
    add(2,5.1*cap*ramp(-f,-.2,.78))
    body=ramp(x,.198,.135)
    add(3,4.2*bell(y-1.302-.18*x,.071)*bell(x-.089,.072)*ramp(z,.037,.106))
    add(4,4.4*bell(y-1.253,.134)*bell(x-.136,.061)*ramp(z,.043,-.051))
    add(5,4.1*bell(y-1.401+.18*x,.055)*bell(x-.078,.071)*ramp(z,.053,-.018))
    belly=upper*bell(u-.545,.212)*ramp(f,-.34,.78)
    # A shortening belly shifts toward the proximal attachment. Its distal
    # tendon tightens into a ridge instead of scaling the entire segment.
    tendon=upper*bell(u-.829,.132)*bell(side,.215)*ramp(f,.12,.75)
    add(6,8.2*belly+2.75*tendon,axis,-4.5*belly-1.5*tendon)
    triceps=upper*bell(u-.465,.273)*ramp(-f,-.21,.68)
    add(7,6.1*triceps,axis,-3.1*triceps)
    add(8,4.4*upper*bell(u-.71,.179)*bell(f-.13,.62))
    forearm=ramp(rv,.083,.043)*ramp(v,-.033,.143)*ramp(v,1.01,.834)
    face=nv@unit(front-fore*(front@fore));edge=nv@lateral
    pad=forearm*bell(v-.336,.257)
    add(9,4.4*pad*ramp(face,-.45,.64)+1.3*forearm*bell(v-.786,.2)*bell(edge,.17))
    add(10,3.8*pad*ramp(-face,-.4,.69)+1.5*forearm*bell(v-.754,.23)*bell(edge-.36,.18))
    add(11,4.1*forearm*bell(v-.241,.29)*bell(edge-.8+.61*v,.44))
    add(12,3.2*bell(x-.05,.053)*bell(y-1.108,.124)*ramp(z,.054,.111))
    waist=body*bell(x-.133,.064)
    add(13,3.8*waist*bell(y-1.168,.108)*ramp(z,-.034,.042))
    add(14,3.2*waist*bell(y-1.058,.092)*ramp(z,.066,-.025))
    add(15,3.6*bell(x-.052,.051)*bell(y-1.214,.192)*ramp(z,.005,-.049))
    add(16,5.6*bell(x-.096,.082)*bell(y-.858,.081)*ramp(z,.001,-.075))
    add(17,4.8*bell(x-.16,.045)*bell(y-.906,.102)*ramp(z,.079,-.023))
    hip,knee,ankle=[J[k+'_l'] for k in ('thigh','calf','foot')]
    u,nu,ru=radial(xyz,hip,knee)
    v,nv,rv=radial(xyz,knee,ankle)
    quad=ramp(u,.09,.32)*ramp(u,1.01,.81)
    add(18,4.1*quad*bell(u-.484,.261)*ramp(-nu[:,0],-.12,.65))
    add(19,5.9*quad*bell(u-.517,.262)*ramp(nu[:,2],.15,.89),[0,1,0],quad*bell(u-.59,.27)*2.2)
    add(20,5.1*quad*bell(u-.53,.277)*ramp(nu[:,0],-.04,.73))
    add(21,4.8*quad*bell(u-.79,.147)*bell(nu[:,0]+.48,.39)*ramp(nu[:,2],-.03,.71))
    back=quad*bell(u-.503,.305)*ramp(-nu[:,2],-.16,.66)
    add(22,4.6*back*ramp(nu[:,0],-.5,.49));add(23,4.3*back*ramp(nu[:,0],.52,-.52))
    shin=ramp(v,-.03,.12)*ramp(v,1.039,.84)
    calf=shin*bell(v-.334-.043*nv[:,0],.182)*ramp(-nv[:,2],-.37,.63)
    add(24,6.4*calf,[0,1,0],3.6*calf)
    add(25,3.8*shin*bell(v-.506,.222)*ramp(-nv[:,2],-.65,.47)+1.7*shin*bell(v-.828,.108)*bell(nv[:,0],.19))
    add(26,3.6*shin*bell(v-.378,.271)*bell(nv[:,0]-.55,.49)*ramp(nv[:,2],-.24,.57))
    neck=bell(y-1.42,.045)*ramp(y,1.46,1.435)
    add(27,2.1*neck*bell(x-.037-.33*(y-1.411),.017)*ramp(z,.02,.064))
    add(28,2.4*neck*bell(x-.039,.039)*ramp(z,.013,-.029))
    start,axes=palm_frame(J);f,s,h=((xyz-start)@axes*1000).T
    palm=bell(f-42,38)*ramp(f,-21,9)*ramp(f,96,74)*bell(h,26)*bell(s,39)
    add(29,1.75*palm*(.68+.32*np.cos(s*.39+f*.031)))
    # The insertions at the condyles tighten but do not swell like the
    # mid-belly. Keep the knee band clear of the heel of the quadriceps.
    field[:,18:27]*=(1-.68*bell(y-knee[1],.133))[:,None,None]
    field[:,:,0]*=sign[:,None]
    # Keep the shared ring invariant, even during an isolated voluntary flex.
    field[y>=(1.4719 if who=='leo' else 1.4609)]=0
    amp=np.linalg.norm(field,axis=2)
    best=np.argsort(-amp,axis=1,kind='stable')[:,:3]
    ids=np.arange(len(q));result={}
    for rank,slot in enumerate('ab'):
        k=best[:,rank]
        d=field[ids,k].copy()
        # Crossfade to zero near the next strongest field to avoid small
        # ridges where the ranking changes at an anatomical border.
        a0=amp[ids,k];next_amp=amp[ids,best[:,2]]
        d*=ramp((a0-next_amp)/np.maximum(a0,1.e-7),0,.64)[:,None]
        d[a0<.000025]=0
        normal=np.zeros_like(q)
        for i in range(30):
            sel=k==i
            dn=normals(q+field[:,i],tris)-n
            normal[sel]=dn[sel]
        normal*=ramp(np.linalg.norm(d,axis=1),0,.00039)[:,None]
        result['_MUSCLE'+slot.upper()]=np.c_[d,k+30*(sign<0)][ix]
        result['_FIBER'+slot.upper()]=normal[ix]
    start=0
    for o in objects:
        end=start+len(o['p'])
        o['gpu']={k:v[start:end] for k,v in result.items()}
        start=end
