"""Fit the dressed surface in a solved stance. Never move a joint or a marker."""
import numpy as np
import json
from glb import weights,unit
from dress import ramp
from deform import bell
from tape import ROOT
from scipy.interpolate import PchipInterpolator

def fit_pose(who,parts):
    data=json.loads((ROOT/(who+'.json')).read_text())
    J={k:np.array(v) for k,v in data['joints'].items()}
    mats=data['matrices']
    ids={k:i for i,k in enumerate(mats)}
    M=np.stack(list(mats.values())).reshape(-1,4,4).transpose(0,2,1)
    male=who=='leo'
    def gauss(x,w):return np.exp(-(x/w)**2)
    def morph(part,o):
        ji,wt=weights(o,ids)
        m=(M[ji]*wt[...,None,None]).sum(1)
        p=o['p'];u=np.abs(p[:,0])
        q=np.einsum('ijk,ik->ij',m[:,:3,:3],p)+m[:,:3,3]
        posed=q.copy()
        x,y,z=q.T
        h=y-J['pelvis'][1]
        if part in ('Shirt','Pants'):
            # A fitted waist, wider rib cage and easing over the hip crest.
            center=J['pelvis'][0]+(J['spine_03'][0]-J['pelvis'][0])*ramp(h,.0,.29)
            dx=x-center
            waist=gauss(h-.157,.123)
            rib=gauss(h-.368,.100)*ramp(h,.466,.39)
            scale=1-(.031 if male else .086)*waist+(.122 if male else .014)*rib
            scale-=gauss(h+.053,.079)*(.059 if male else .047)
            x[:]=center+dx*scale
            z+= (z+.029)*(-(.049 if male else .070)*waist+(.048 if male else -.029)*rib)
            if part=='Shirt':
                # Very shallow asymmetrical compression folds, measured in metres.
                side=ramp(abs(dx),.018,.148)
                # Keep the lower outside course over the shorts. Round the
                # folded return and let the cloth sag between the hip bones.
                drape=ramp(h,.141,.055)
                x+=drape*dx*(.035 if male else .025)
                z+=drape*(z+.032)*.048
                y-=drape*((.025 if male else .034)+.005*gauss(dx,.07))
                # Soft pull between a loaded armhole and the waist.
                x+=np.sign(dx)*.0032*gauss(h-.275+.38*dx,.019)*side
                def fold(d):return gauss(d,.009)-.62*gauss(d-.014,.013)
                ease=(.0037*fold(h-.134-.39*dx)+.0033*fold(h-.095+.29*dx)
                     +.0026*fold(h-.201-.5*dx)+.0028*fold(h-.307+.51*(abs(dx)-.13)))
                w=ramp(h,.054,.101)*ramp(h,.354,.304)
                x+=np.sign(dx)*ease*side*w
                z+=np.sign(z+.035)*ease*w*(1-.48*side)
        for k,s in [('_l',-1),('_r',1)]:
            a,b,c,i,j,f=[J[name+k] for name in ('upperarm','lowerarm','hand','thigh','calf','foot')]
            same=(p[:,0]*s<0)
            def frame(start,end):
                axis=end-start
                r=(q-start)@axis/(axis@axis)
                return r,q-start-r[:,None]*axis
            if part in ('Arms','Shoulders','Shirt'):
                t,rel=frame(a,b)
                radius=np.linalg.norm(rel,axis=1)
                mask=ramp(radius,.107,.069)*ramp(t,-.23,.045)*ramp(t,.958,.67)*same
                # Keep the lateral head rounded, reduce the bowed arm axis,
                # add thickness chiefly along the anterior and posterior heads.
                tone=gauss(t-.515,.246)
                q+=rel*((.123 if male else .129)*tone*mask)[:,None]
                # Taper the outside of the biceps into the condyles.
                x-=rel[:,0]*.067*tone*mask
                z+=rel[:,2]*.067*tone*mask
                x-=s*.009*tone*mask
                # The outside transition should be a long plane with a
                # slight bony break, not an hourglass at the elbow.
                ease=gauss(t-.863,.163)*same*ramp(radius,.085,.061)
                x+=rel[:,0]*.054*ease
                z-=rel[:,2]*.024*ease
                cap=ramp(radius,.104,.063)*gauss(t-.072,.17)*same
                x+=s*(-.002 if male else -.0025)*cap
                y+=.004*cap
                if part=='Arms':
                    t,rel=frame(b,c)
                    full=gauss(t-.33,.28)*(.030 if male else -.029)
                    plane=gauss(t-.25,.19)*same*ramp(t,.015,.14)
                    x-=.083*rel[:,0]*plane
                    z+=.073*rel[:,2]*plane
                    hand=same*gauss(t-.595,.20)*ramp(t,.98,.82)
                    x+=.0026*hand*unit(rel)[:,0]
                    wrist=gauss(t-.963,.185)*(.175 if male else .258-.012*s)
                    q+=rel*((full+wrist)*same*ramp(t,-.055,.12)*ramp(t,1.18,1.025))[:,None]
            if part in ('Pants','Legs'):
                t,rel=frame(i,j)
                # Reverse the front-to-back thinning of the sports hem.
                select=same*ramp(t,.274,.464)*ramp(t,.796,.573)
                z-=rel[:,2]*select*(.219 if male else .142+.009*s)
                x+=rel[:,0]*select*(.012 if male else -.018)
                x+=s*.002*select
                # Carry the knit past the thigh in a soft turn-under.
                hem=ramp(t,.554,.635)*ramp(t,.707,.669)*same
                z+=rel[:,2]*hem*.041
                x+=rel[:,0]*hem*.042
                y-=hem*(.011 if male else .006)
                if part=='Pants':
                    tension=ramp(t,.125,.204)*ramp(t,.465,.281)*same
                    seam=.0029*gauss(t-.281-.71*rel[:,0]*s,.032)-.002*gauss(t-.327-.71*rel[:,0]*s,.041)
                    z+=tension*seam*ramp(-rel[:,2],.019,.084)
                if part=='Legs':
                    t,rel=frame(j,f)
                    # The long, lower medial calf and higher lateral belly.
                    medial=ramp(s*rel[:,0],.031,-.031)
                    peak=.310+.096*medial
                    bulge=(.059 if male else .022)*gauss(t-peak,.197)
                    bulge-=.059*gauss(t-.82,.084)
                    q+=rel*(bulge*same*ramp(t,.026,.181)*ramp(t,1.03,.9))[:,None]
                    x+=s*.005*same*gauss(t-.038,.189)
        delta=q-posed
        # Keep the fitted waist, thigh and neck edges at one common position.
        if part=='Shoulders':delta*=ramp(p[:,1],1.458,1.434)[:,None]
        p+=np.linalg.solve(m[:,:3,:3],delta[:,:,None])[:,:,0]
    # All duplicates, including the hidden fabric returns, get a single offset.
    keys=['Shirt','Pants','Shoulders','Arms','Legs']
    old=np.concatenate([parts[k]['p'] for k in keys])
    _,first,ix=np.unique(old.round(6),axis=0,return_index=True,return_inverse=True)
    for k in keys:morph(k,parts[k])
    fixed=np.concatenate([parts[k]['p'] for k in keys])[first[ix.ravel()]]
    cur=0
    for k in keys:
        part=parts[k];n=len(part['p'])
        part['p']=fixed[cur:cur+n].copy()
        cur+=n
