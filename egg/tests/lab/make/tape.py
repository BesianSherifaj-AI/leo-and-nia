"""Measure a taut tape on real triangle-plane intersections in the solved pose."""
from pathlib import Path
import json,sys,os
os.environ["OPENBLAS_NUM_THREADS"]="1"
import numpy as np
from scipy.spatial import ConvexHull,cKDTree
from rig import readglb
from boundary import MODELS

ROOT=Path('work/v2')
GOAL=dict(leo=dict(shoulder=45,upper=34.5,forearm=28,waist=81,hip=96,thigh=57,calf=38),
          nia=dict(shoulder=36.12,upper=27.5,forearm=23,wrist=15,waist=68,hip=94,thigh=54,calf=35))
def unit(a):
    return a/np.maximum(np.linalg.norm(a,axis=-1,keepdims=True),1.e-12)

def section(p,t,at,n,rad=1):
    n=unit(n)
    h=(p-at)@n
    e=t[:,[[0,1],[1,2],[2,0]]].reshape(-1,2)
    a,b=e[(h[e[:,0]]<=0)&(h[e[:,1]]>0)].T
    q=p[a]+(p[b]-p[a])*(h[a]/(h[a]-h[b]))[:,None]
    q=q[np.linalg.norm(q-at,axis=1)<rad]
    u=unit(np.cross(n,[0,0,1]));v=np.cross(n,u)
    if len(q)<3:raise ValueError((at,n,rad,len(q),p.min(0),p.max(0)))
    ring=ConvexHull(np.c_[q@u,q@v])
    return ring.area,q[ring.vertices]

def loaded(who):
    data=json.loads((ROOT/(who+'.json')).read_text())
    j={k:np.array(v) for k,v in data['joints'].items()}
    g,get,_=readglb(MODELS/f'body-{who}.glb')
    parts={}
    for m in g['meshes']:
        key=m['name'][5:]
        if m['name'].startswith('Near_') and key in data['parts']:
            t=get(m['primitives'][0]['indices']).astype(int).reshape(-1,3)
            parts[key]=(np.array(data['parts'][key]),t)
    return parts,j

def measure(who,parts,j):
    out={};details={}
    up=np.array([0.,1.,0.])
    def torso(part,start,end,choose):
        p,t=parts[part]
        values=[section(p,t,j['pelvis']+up*k,up)[0] for k in np.linspace(start,end,21)]
        return 100*choose(values)
    out['waist']=torso('Shirt',.124,.215,min)
    out['hip']=torso('Pants',-.139,-.035,max)
    p,t=parts['Shoulders']
    a,b=j['upperarm_l'],j['upperarm_r']
    height=(a+b)/2-up*.023
    _,edge=section(p,t,height,up)
    out['shoulder']=np.ptp(edge[:,0])*100
    for s in ['_l','_r']:
        a,b,c,h,k,f=[j[n+s] for n in ['upperarm','lowerarm','hand','thigh','calf','foot']]
        d={}
        for key,part,u,v,r,frac in [
          ('upper','Arms',a,b,.094,.51),('forearm','Arms',b,c,.083,.33),
          ('wrist','Arms',b,c,.064,.958),('thigh','Pants',h,k,.129,.498),
          ('calf','Legs',k,f,.112,.37)]:
            p,t=parts[part]
            if key=='upper':
                cap,ct=parts['Shoulders']
                t=np.vstack([t,ct+len(p)]);p=np.vstack([p,cap])
            at=u+(v-u)*frac
            if key=='thigh':
                # The two openings are disjoint here. Cut at the sagittal midline.
                line=(j['thigh_l'][0]+j['thigh_r'][0])/2
                t=t[((p[t,0].mean(1)-line)*(-1 if s=='_l' else 1))>0]
            d[key]=100*section(p,t,at,v-u,r)[0]
            out[key]=out.get(key,0)+d[key]/2
        d['armOut']=np.degrees(np.arctan2(abs((b-a)[0]),(a-b)[1]))
        d['bend']=np.degrees(np.arccos(unit(b-a)@unit(c-b)))
        d['forward']=np.degrees(np.arctan2((b-c)[2],(b-c)[1]))
        p=parts['Arms'][0]
        hand=p[(p[:,1]<c[1]+.009)&(abs(p[:,0]-c[0])<.12)]
        shell=np.vstack([parts[key][0] for key in ['Pants','Legs']])
        d['gapMM']=1000*cKDTree(shell).query(hand)[0].min()
        details[s]={key:round(float(v),3) for key,v in d.items()}
    return out,details

if __name__=='__main__':
    result={}
    for who in ['leo','nia']:
        out,d=measure(who,*loaded(who))
        result[who]=dict(actual=out,goal=GOAL[who],sides=d)
        print(who,{k:round(float(v),2) for k,v in out.items()})
        print(d)
    (ROOT/'tape.json').write_text(json.dumps(result,indent=2)+'\n')
    if '--check' in sys.argv:
        for who,r in result.items():
            for key,target in r['goal'].items():
                assert abs(r['actual'][key]/target-1)<=.03,(who,key,r['actual'][key])
            for side,m in r['sides'].items():
                assert 4<=m['armOut']<=8 and 10<=m['bend']<=15 and 10<=m['gapMM']<=30,(who,side,m)
