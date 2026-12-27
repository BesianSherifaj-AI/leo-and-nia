"""Stable hand-off to the portrait, hair, motion and clothing makers. All lengths in metres."""
from pathlib import Path
import json
import numpy as np
from rig import readglb
from glb import unit

HERE=Path(__file__).resolve().parent
MODELS=HERE.parents[2]/'web/models'
SHARE=HERE.parents[4]/'share/person2'

def ring(who):
    male=who=='leo'
    a=np.arange(48)*2*np.pi/48
    s,c=np.sin(a),np.cos(a)
    # The two sternocleidomastoids and the larynx interrupt the oval.
    def section(d):
        ridge=np.exp(-((abs(s)-(.71+3*d))/.19)**2)*np.maximum(c,0)
        r=1+(.045 if male else .031)*ridge+.019*np.maximum(c,0)**28
        x=s*r*((.0578 if male else .0483)-.17*d)
        z=c*r*((.061 if male else .0515)-.13*d)+(.017 if male else .012)+.30*d
        y=(1.477 if male else 1.466)+d-.005*c
        return np.stack([x,y,z],1)
    p=section(0)
    n=unit(np.cross(np.roll(p,-1,0)-np.roll(p,1,0),section(.001)-section(-.001)))
    return p.astype('f'),n.astype('f')

def bindings(who):
    g,get,_=readglb(MODELS/(who+'.glb'))
    skin=g['skins'][0]
    names=[g['nodes'][i]['name'] for i in skin['joints']]
    ib=get(skin['inverseBindMatrices']).reshape(-1,4,4).transpose(0,2,1)
    J=dict(zip(names,np.linalg.inv(ib)[:,:3,3].astype(float)))
    fit=dict(pivot=J['head'].tolist(),headScale=1.027,headDrop=.018)
    if who=='leo':fit.update(headScale=1.05,headDrop=-.008,thigh=.028,shin=.026,vertebra=.013,upperArm=.046,forearm=.044)
    return names,J,fit

def boundary(who):
    names,J,fit=bindings(who)
    p,n=ring(who)
    j=np.tile([names.index('neck_01'),names.index('spine_03'),0,0],(len(p),1)).astype('u1')
    w=np.tile([.78,.22,0,0],(len(p),1)).astype('f')
    return dict(positions=p,normals=n,joints=j,weights=w,bone_names=np.array(names),
                p=p,n=n,j=j,w=w,skinIndex=j,skinWeight=w)

def publish():
    SHARE.mkdir(exist_ok=True,parents=True)
    out={'units':'m','space':'GLB inverse-bind, +Y up +Z front +X anatomical left. Apply existing fitStature and head fit once. Heights are standing targets, widths and girths are tailoring targets.',
         'neck':'48 unique samples, first at front then towards anatomical left, wrap last to first. positions/normals (48,3), joints/weights (48,4) indexed into bone_names. No morph deltas or soft offsets at seam.'}
    for who in ['leo','nia']:
        male=who=='leo'
        names,J,fit=bindings(who)
        data=boundary(who)
        p=data['p']
        np.savez(SHARE/f'neck-{who}.npz',**data)
        out[who]=dict(boneOrder=names,height=1.80 if male else 1.68,fit=fit,neckY=float(np.mean(p[:,1])),
            neckCircumference=round(float(np.linalg.norm(p-np.roll(p,1,0),axis=1).sum()),6),
            shoulderWidth=.48 if male else .426,chest=.992 if male else .884,
            waist=.824 if male else .712,hips=.976 if male else .964,
            shortsHemY=.654 if male else .667,footLength=.264 if male else .245,
            joints={k:v.round(7).tolist() for k,v in J.items()})
    (SHARE/'measures.json').write_text(json.dumps(out,indent=2)+'\n')
    for who in ['leo','nia']:
        a=np.load(SHARE/f'neck-{who}.npz',allow_pickle=False)
        assert np.allclose(np.linalg.norm(a['n'],axis=1),1) and np.allclose(a['w'].sum(1),1)
        assert np.all((a['n']*(a['p']-a['p'].mean(0))).sum(1)>0)
        print(who,SHARE,len(a['p']),a['bone_names'][a['j'][0]],out[who]['neckCircumference'])

if __name__=='__main__':publish()
