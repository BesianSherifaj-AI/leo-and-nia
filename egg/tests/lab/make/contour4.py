"""Pose pressure and normal-only relief on the original dressed surface."""
import numpy as np
from glb import normals, unit
from fibres import ramp

def refine(who,p,t,J,weights,changes,shading,morph,fair):
    x,y,z=p.T
    bell=lambda d,w:np.exp(-(d/w)**2)
    male=who=='leo'
    n=normals(p,t)
    # Carve only a virtual surface. Its gradients, never the displacement,
    # reach the renderer, preserving the fitted envelope at rest.
    relief=np.zeros(len(p))
    soften=np.zeros(len(p))
    for side,sign in [('_l',1),('_r',-1)]:
        S,E,W,H=[J[k+side] for k in ('upperarm','lowerarm','hand','thigh')]
        arm=sum(w for k,w in weights.items() if k.endswith(side) and
                k.startswith(('upperarm','lowerarm','hinge_elbow','soft_upperarm','hinge_shoulder')))
        shaft=E-S
        u=(p-S)@shaft/(shaft@shaft)
        radial=p-S-np.outer(u,shaft)
        f=unit(W-E-shaft*((W-E)@shaft)/(shaft@shaft))
        depth=unit(radial)@f
        lateral=unit(radial)@unit(np.cross(f,shaft))*sign
        outer=ramp(lateral,-.23,.68)
        along=u-.305-.106*outer+.065*depth
        split=depth+.115+.16*(u-.52)
        divide=bell(split,.232)*ramp(u,.29,.44)*ramp(u,.85,.63)
        insert=bell(along,.064)*(.76+.24*outer)
        relief-=(.00294 if male else .00145)*ramp(arm,.63,.99)*outer*np.maximum(insert,divide)
        # Run the termination into the ropelike insertion rather than a
        # circular groove, and expose the tendon where the belly narrows.
        end=bell(u-.754,.080)*bell(depth-.61,.24)*outer
        relief-=(.00212 if male else .0012)*ramp(arm,.68,.97)*end
        # Let the distal deltoid flatten and run into the brachialis
        # when the forearm closes. The neutral fitting surface never moves.
        if male:
            sweep=bell(u-.304,.194)*ramp(arm,.025,.72)*ramp(u,-.013,.082)
            taper=-.017*sweep*np.tanh(radial[:,2]/.046)*ramp(abs(radial[:,2]),.028,.074)
            tail=bell(u-.53,.138)*ramp(arm,.52,.97)
            shape=np.column_stack((sign*.002*tail,-.006*sweep,taper-.006*tail*ramp(depth,-.04,-.64)))
            changes['body_deltoid'+side]=fair(shape,3)
        # A tightly folded elbow compresses the inside upper arm and its
        # adjacent rib panel. The hinge and hand remain where IK put them.
        sx=sign*(x-S[0])
        field=bell(sx+.048,.051)*bell(y-S[1]+.175,.087)*bell(z,.089)
        crush=field*ramp(arm,.07,.77)
        indent=field*ramp(arm,.25,.015)
        slide=np.column_stack((sign*(.009*crush-.011*indent),.002*crush,-.002*indent))
        key='elbow140'+side
        changes['body_'+key]=morph(key)+fair(slide,2)
        # The oblique fold moves with the forward reaching deltoid.
        if male:
            pad=bell(sx+.069,.067)*bell(y-S[1]+.090,.055)*ramp(z,.017,.103)*ramp(arm,.47,.06)
            changes['body_cross'+side]=morph('cross'+side)+np.outer(pad,[-.010*sign,0,-.016])
        else:
            rear=bell(sx+.041,.045)*bell(y-S[1]+.096,.048)*ramp(z,-.013,-.052)
            changes['body_scapularBack'+side][:,0]+=.007*sign*rear*(2*ramp(arm,.12,.66)-1)
        # Spread the seated load sideways across the upper thigh. Leave
        # the patella, waistband and any nearby fingers outside this field.
        off=x-H[0]
        h=H[1]-y
        leg=sum(w for k,w in weights.items() if k.endswith(side) and k.startswith(('thigh','soft_thigh','hinge_hip')))
        panel=ramp(leg,.06,.43)*ramp(h,.035,.121)*ramp(h,.39,.26)
        press=panel*ramp(z,.004,.093)*ramp(abs(off-.016),.121,.052)
        spread=.012*panel*np.tanh(off/.047)*ramp(z,-.085,.021)*ramp(z,.125,.059)
        load=np.column_stack((spread,.002*press,-(.043 if male else .041)*press))
        changes['body_lap'+side]=fair(load,2)
        corner=bell(sx+.047,.058)*bell(y-S[1]+.134,.059)*ramp(arm,.24,.03)
        soften=np.maximum(soften,corner)
    crotch=bell(x+.022,.051)*bell(y-J['pelvis'][1]+.151,.063)*ramp(z,.014,.067)
    soft=np.maximum(soften,crotch)
    fold=normals(p+n*relief[:,None],t)-n
    # Average the tangent over the full seam allowance, including UV copies.
    # Average across the crease, then turn the fabric normal towards
    # the outer jersey. The sewn contact shadow still comes from the room.
    broad=unit(fair(n.copy(),35))
    broad[:,2]+=.52*soft
    broad[:,1]+=.44*soft
    fold+=soft[:,None]*(unit(broad)-n)
    changes['body_relief']=np.zeros_like(p)
    shading['body_relief']=fold
