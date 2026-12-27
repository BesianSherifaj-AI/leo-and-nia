"""Allocate curvature samples and two separate folded-joint corrections."""
import numpy as np
from glb import unit
from deform import bell,radial
from dress import ramp
import geometry

def detail(parts,J):
    # Only split internal edges so every sewn return keeps its topology.
    for name,count in [('Arms',1770),('Shoulders',1810),('Shirt',2670),('Pants',2160),('Legs',2790)]:
        o=parts[name]
        def mask(x,y,z):
            if name=='Legs':return (y>.122)*(.13+2*bell(y-.505,.07)+.42*bell(y-.326,.094))
            if name=='Arms':
                d=np.sqrt((abs(x)-J['lowerarm_l'][0])**2+(y-J['lowerarm_l'][1])**2)
                return (d<.154)*(.18+bell(d,.091))
            if name=='Shoulders':return (y<1.445)*(.27+bell(abs(x)-.188,.072))
            if name=='Shirt':return .28+bell(y-1.012,.047)+1.34*bell(abs(x)-.18,.063)*bell(y-1.32,.098)
            return .29+bell(y-.69,.045)+.3*bell(y-.889,.05)
        geometry.refine(o,count,region=mask)

def correct(parts,J):
    for s,sign in [('_l',1),('_r',-1)]:
        a,b,c,h,k,f=[J[n+s] for n in ('upperarm','lowerarm','hand','thigh','calf','foot')]
        for name in ('Arms','Shoulders','Shirt','Legs','Pants'):
            o=parts[name];p=o['p'];x,y,z=p.T
            def pair(joint,center,first,deep):
                for level,d in [(90,first),(130,deep)]:
                    d=np.asarray(d)
                    d[np.max(abs(d),axis=1)<.000008]=0
                    if d.any():o['d'][f'body_{joint}{level}{s}']=d
            if name in ('Arms','Shoulders'):
                axis=unit(unit(b-a)+unit(c-b))
                front=unit(unit(c-b)-unit(b-a))
                along=(p-b)@axis
                normal=unit(p-b-along[:,None]*axis)
                u=normal@front
                tip=bell(along,.035)*ramp(-u,.08,.85)*ramp(np.linalg.norm(p-b,axis=1),.104,.063)
                hollow=bell(along,.022)*ramp(u,.36,.92)*ramp(np.linalg.norm(p-b,axis=1),.104,.063)
                pair('elbow',b,normal*(.0021*tip-.0033*hollow)[:,None],
                    normal*(.0037*tip-.0058*hollow)[:,None])
            if name=='Legs':
                d=p-k
                normal=unit(d*[1,0,1])
                area=ramp(np.linalg.norm(d,axis=1),.121,.081)
                cap=bell(d[:,1]-.003,.033)*bell(d[:,0],.032)*ramp(d[:,2],.004,.052)*area
                fold=bell(d[:,1],.026)*ramp(-d[:,2],.01,.048)*area
                pad=bell(d[:,1],.056)*area*np.abs(normal[:,0])**2
                pair('knee',k,normal*(.0039*cap-.0047*fold-.0016*pad)[:,None],
                    normal*(.0049*cap-.006*fold-.0016*pad)[:,None])
            if name in ('Pants','Shirt'):
                d=p-h
                crest=bell(d[:,1]+.057,.055)*ramp(d[:,2],.032,.106)*bell(d[:,0],.08)
                seat=bell(d[:,1]+.091,.074)*ramp(d[:,2],-.015,-.081)*bell(d[:,0],.079)
                pair('hip',h,np.outer(crest,[0,.001,-.004])+np.outer(seat,[.002*sign,0,-.003]),
                     np.outer(crest,[0,.004,-.008])+np.outer(seat,[.004*sign,0,-.005]))
            if name in ('Shirt','Shoulders','Arms'):
                d=p-a
                axis=unit(b-a);along=d@axis
                n=unit(d-along[:,None]*axis)
                radius=np.linalg.norm(d,axis=1)
                zone=bell(along-.018,.067)*ramp(radius,.124,.079)*ramp(abs(x),.079,.14)
                front=bell(d[:,2]-.057,.037)
                pair('shoulder',a,n*(zone*(.0022+.001*front))[:,None],
                     n*(zone*(.0034+.0014*front))[:,None])
