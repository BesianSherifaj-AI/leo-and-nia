"""Small fittings in the same bind frame as the garment blocks."""
import numpy as np
from math import pi
from fit import unit,dense

def accessory(o):
    c=o.c;j=o.j;head=j['head'];eye=j['eye_l'];y=eye[1];z=eye[2];scl=o.f.s
    if o.slot=='head':
        r=.112 if c=='helmet' else .099 if c=='felt' else .104
        brim=y+.042 if c!='helmet' else y+.006
        o.oval([head[0],brim,head[2]-.012],[r,.124,r*1.18],0,'head',True)
        o.rings([(head[0],brim+h,head[2]-.012,r*k,r*k*1.18) for h,k in [(.032,.99),(.03,1.06),(-.002,1.05),(-.005,.94)]],1,'head')
        if c=='brim':
            o.rings([(head[0],brim+h,head[2]-.012,a,b) for h,a,b in [(0,.101,.119),(-.006,.161,.174),(-.009,.16,.174)]],0,'head')
        if c=='cap':
            o.oval([head[0],brim-.003,z+.037],[.095,.006,.082],1,'head')
            o.oval([head[0],brim+.124,head[2]-.012],[.009,.005,.009],1,'head',steps=10)
        if c=='helmet':
            for s in [-1,1]:
                o.oval([head[0]+s*.095,y-.012,head[2]],[.024,.054,.062],1,'head')
                o.tube([[s*.095,y-.026,z-.067],[s*.087,y-.066,z+.015],[s*.04,y-.092,z+.037],[0,y-.096,z+.041]],.008,2,'head')
    elif o.slot=='eyes':
        d=.011 if c=='goggles' else .0025
        for s in [-1,1]:
            cx=head[0]+s*.036;cz=z+.024;h=np.linspace(0,2*pi,o.n+1)
            x=np.sign(np.cos(h))*abs(np.cos(h))**.75
            yy=np.sign(np.sin(h))*abs(np.sin(h))**.75
            o.tube(np.array([cx+x*.031,y+.022*yy,cz-.006*s*x]).T,d,0,'head')
            if c!='clear':o.oval([cx,y,cz-.003],[.032,.023,.007],5,'head')
            o.tube([[s*.067,y+.006,cz-.006],[s*.082,y+.007,z-.008],[s*.087,y+.01,z-.081],[s*.084,y-.009,z-.101]],d,1,'head')
        o.tube([[-.008,y+.006,z+.036],[0,y+.01,z+.038],[.008,y+.006,z+.036]],d,2,'head')
    elif c=='wrap':
        from sew import grid
        a=np.arange(o.n)*2*pi/o.n
        # Two differently pitched folds cross over the ends at the chest.
        for layer in (0,1):
            rings=[]
            for arc in np.linspace(0,2*pi,13):
                r=.104+.022*layer+.031*np.cos(arc)+.004*np.sin(3*a+arc)
                h=o.f.neck[1]-.07-.031*layer+.034*np.sin(arc)+(.031-.062*layer)*np.sin(a)
                h-=.045*np.cos(a)+.011*np.cos(2*a)
                rings.append(np.array([head[0]+r*np.sin(a),h,.036+r*np.cos(a)]).T)
            o.put(rings,grid(len(rings),o.n,True),layer,'spine_03')
        o.bodice_surface()
        for s in [-1,1]:
            rows=[]
            for f in np.linspace(0,1,17):
                x=.036+.024*s+.052*f+.01*np.sin(f*6)
                y=o.f.neck[1]-.118-scl*f*(.447 if s>0 else .420)
                rows.append((x-.042,y-.006,x+.042,y+.006))
            o.kind=4
            width=[13,9,6][o.lod]
            u=np.linspace(0,1,width)
            xy=np.array([np.column_stack((l+(r-l)*u,low+(high-low)*u)) for l,low,r,high in rows])
            q=o.panel(xy,.059 if s>0 else .037).reshape(len(rows),width,3)
            q[:,:,2]+=.005*np.sin(12*u+np.linspace(0,1,len(rows))[:,None])-.009*(2*u-1)**4
            o.put(q,grid(len(q),width),0 if s>0 else 1)
            if o.lod<2:
                for k,start in enumerate(q[-1]):
                    o.tube([start,start+[.002,-.017,.002],start+[.004,-.042+.005*np.sin(3*k),0]],.0017,1)
    elif c in ('guard','glove'):
        p,t,ind,w=o.f.body[['Mid_Arms','Far_Arms','Far_Arms'][o.lod]]
        hands=np.array([any(key in name for key in ['hand','thumb_','middle_','index_','pinky_','ring_','wrist']) for name in o.f.names])
        covered=np.sum(hands[ind]*w,axis=1)>.15
        ids,rev=np.unique(t[covered[t].all(1)],return_inverse=True)
        t=rev.reshape(-1,3)
        from fit import normal
        o.put(p[ids]+normal(p[ids],t)*.003,t,0,dense(ind[ids],w[ids],len(o.f.names)))
        for s in ['l','r']:
            a=j['hand_'+s];b=j['middle_01_'+s]
            if c=='guard':o.oval((a+b)*.5,[.059,.06,.071],1,'hand_'+s)
            o.tube([a,a+(a-j['lowerarm_'+s])*.12],.048,1,'hand_'+s)
    elif c=='watch':
        a=j['hand_l'];d=unit(j['lowerarm_l']-a)
        center=a+d*.045;u=unit(np.cross(d,[0,0,1]));v=np.cross(d,u)
        o.tube([center-.013*d,center+.013*d],.043,0,'lowerarm_l')
        pos=center+u*.043
        o.oval(pos,[.022,.021,.02],2,'lowerarm_l')
        o.oval(pos+u*.006,[.019,.018,.017],5,'lowerarm_l')
    elif c=='sock':
        for s in ['l','r']:
            b='foot_'+s;x,_,z=j[b]
            o.rings([(x,y,z+.014,r,r*1.13) for y,r in [(.062,.043),(.124,.054),(.212,.063),(.232,.064),(.233,.059)]],0,'calf_'+s)
            o.oval([x,.054,z+.063],[.057,.052,.137],0,b)
    elif c=='belt':
        hip=o.f.hip
        o.rings([(-.021,hip+h,.006,.176,.148) for h in [-.072,-.07,-.034,-.032]],0,'pelvis')
        o.tube([[x-.021,hip+y,.156] for x,y in [(-.033,-.07),(.033,-.07),(.033,-.034),(-.033,-.034),(-.033,-.07)]],.004,2,'pelvis')
    elif c=='bag':
        o.bodice_surface()
        line=o.panel([[x,y] for x,y in zip(np.linspace(-.123,.158,21),np.linspace(o.f.neck[1]-.12,o.f.hip,21))],.037)
        o.tube(line,.013,0)
        o.oval([.174,o.f.hip-.095,.113],[.116,.113,.057],0,'pelvis')
        o.oval([.174,o.f.hip-.061,.147],[.113,.068,.029],1,'pelvis')
        o.oval([.174,o.f.hip-.106,.173],[.016,.018,.006],2,'pelvis')
    else:raise ValueError(c)
