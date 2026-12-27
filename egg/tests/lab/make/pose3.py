"""Bind-space pose shapes on the welded surface. All amplitudes are in metres."""
import numpy as np
from anatomy3 import SIDES
from glb import unit
from weights3 import ramp,bell

def shapes(d,J,ids):
    p=d['p'][ids];x,y,z=p.T;A=d['fadeArm'][ids].clip(0,1);normal=d['smoothNormal'][ids]
    seam=ids>=len(d['p'])-48
    result={}
    def save(name,value):
        value*=ramp(y,d['R'][:,1].mean()-.027,d['R'][:,1].mean()-.068)[:,None]
        value[seam]=0
        result['body_'+name]=value.astype('f')
    def add(name,vector,magnitude):
        save(name+s,vector*magnitude[:,None])
    for s,sign in SIDES:
        S,E,W,H,K,F=[J[k+s] for k in ('upperarm','lowerarm','hand','thigh','calf','foot')]
        arm=A*(x*sign>0)
        leg=(1-A)*ramp(sign*(x+.023),-.025,.035)
        def hinge(P,Q,R,dom):
            axis=unit(unit(Q-P)+unit(R-Q))
            a=(p-Q)@axis
            radial=p-Q-np.outer(a,axis)
            return a,unit(radial),dom*ramp(np.linalg.norm(radial,axis=1),.15,.092)
        a,e,mask=hinge(S,E,W,arm)
        for angle,amount in [(90,.0009),(140,.0018)]:
            # Epicondyles keep their width, the outer triceps glides over the tip.
            add('elbow'+str(angle),e*[1,.68,.85],amount*mask*bell(a,.066))
        add('curl',normal,.002*mask*bell(a+.109,.061)*ramp(z-E[2],.012,.048))
        add('roll',e,.001*mask*bell(a-.087,.108))
        # The elevated arm rolls through the shoulder and into the elbow.
        add('liftElbow',e,.0020*mask*bell(a,.099))
        hand=arm*bell((p-W)@unit(W-E),.038)
        add('wrist',normal,.0009*hand)
        add('grip',normal,.0018*arm*bell(y-W[1]+.065,.032))
        b,k,mask=hinge(H,K,F,leg)
        for angle,amount in [(90,.0019),(130,.0011)]:
            add('knee'+str(angle),k*[.96,.75,1.16],amount*mask*bell(b,.084))
        add('knee',normal,.0013*mask*bell(b,.053)*ramp(z-K[2],.01,.055))
        # In a deep crouch the two soft posterior pads flatten where
        # calf meets hamstring. Displace the excess laterally.
        pad=leg*bell(abs(b)-.148,.083)*ramp(z-K[2],.006,-.062)
        add('press',np.column_stack([np.tanh((x-K[0])/.044)*.009,0*x,.021+0*x]),pad)
        seat=leg*bell(y-H[1]+.009,.099)
        back=ramp(z-H[2],.043,-.084)
        for angle,amount in [(90,.0012),(130,.0016)]:
            add('hip'+str(angle),normal,amount*seat*(.55+.65*back))
        add('sit',np.array([.001*sign,.001,-.0015]),seat*back)
        add('raised',np.array([.001*sign,.003,-.004]),seat*(1-back))
        cap=bell(np.linalg.norm(p-S,axis=1),.129)*ramp((x+.012)*sign,.026,.116)
        sleeve=cap*(.5+.5*A)
        add('shoulder90',normal,(.0022 if d['h']>1.72 else .0015)*sleeve)
        add('abduct',normal,-.006*sleeve)
        add('shoulder130',normal,(.021 if d['h']>1.72 else .004)*sleeve)
        add('depress',normal,.0095*cap)
        add('recline',normal,.001*cap)
        # The broader posterior fold rolls under the sleeve on extension.
        if d['h']>1.72:
            fold=bell(y-S[1]+.118,.050)*bell((x-S[0])*sign+.046,.065)
            add('backswing',np.array([-.006*sign,0,-.005]),fold*ramp(z-S[2],-.013,-.043))
        add('reach',np.array([.003*sign,-.004,.009]),cap*ramp(z,-.036,.066))
        # A crossing upper arm pushes the soft front of the armhole inwards.
        press=bell(y-S[1]+.061,.084)*bell(x-S[0]+.036*sign,.055)*ramp(z,.012,.087)
        add('cross',np.array([-.009*sign,0,-.016]),press*(1-A))
        add('lift',np.array([.005*sign,.008,0.]),cap*ramp(y,S[1]-.097,S[1]+.040))
        add('inward',np.array([.024*sign,-.036,.009]),arm*bell(y-S[1]+.142,.083)*ramp(z,-.06,.035))
        throat=bell(y-J['neck_01'][1]+.023,.050)*(1-A)*ramp(sign*(x+.011),-.012,.047)
        add('neck',normal,.0027*throat)
    hip=J['pelvis'][1]
    save('waist',normal*(.0032*(1-A)*bell(y-hip-.132,.108))[:,None])
    return result

