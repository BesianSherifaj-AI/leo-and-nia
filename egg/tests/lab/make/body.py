"""Build dressed body GLBs. See BODY.md for the two short offline passes."""
import argparse
from pathlib import Path
import numpy as np
import cv2
cv2.setNumThreads(1)
import deform, dress, geometry, glb, limbs, rig, tailor
import trainers, forearms, silhouette, neckband, json, subprocess

HERE=Path(__file__).resolve().parent
MODELS=HERE.parents[2]/'web/models'


def garments(who):
    parts,joints,frames,parents=rig.fit(who)
    hem,belt=dress.top(who,parts,joints)
    dress.trousers(who,parts,joints,hem,belt)
    geometry.anatomy(who,parts,joints)
    dress.outfits(who,parts,joints,fitted=True)
    for k in ('Shirt','Arms'):geometry.twists(parts[k],joints)
    from scipy.spatial import cKDTree
    shirt=parts['Shirt']
    for role in ('Pants','Arms'):
        dist,ids=cKDTree(parts[role]['p']).query(shirt['p'])
        pair=np.flatnonzero(dist<.000005)
        parts[role]['sewn']=(pair,ids[pair])
    tailor.cut(who,parts)
    return parts,joints,frames,parents


def hair_joints(who,joints):
    # Match every slot of the legacy skeleton, including the optional long
    # hair chains. No old body, head or hair geometry goes in this file.
    g,get,_=rig.readglb(MODELS/(who+'.glb'))
    skin=g['skins'][0]
    names=[g['nodes'][i]['name'] for i in skin['joints']]
    matrices=np.linalg.inv(get(skin['inverseBindMatrices']).reshape(-1,4,4).transpose(0,2,1).astype(float))
    for k,m in zip(names,matrices):
        if k.startswith('hair_'):joints[k]=m[:3,3]
    arm=next(m for m in g['meshes'] if m['name']=='Near_Arms')
    attrs=arm['primitives'][0]['attributes']
    a=get(attrs['POSITION'])
    return names,matrices,a[a[:,1]>1.33],get(attrs['NORMAL'])[a[:,1]>1.33]


def reduce(o,limit,weld=False):
    from scipy.spatial import cKDTree
    far=geometry.simplify(o,limit,weld)
    # Decimation retains source vertices. Keep both cuts on the LOD
    # without paying for full facial or joint morphs in the crowd.
    nearest=cKDTree(o['p']).query(far['p'])[1]
    far['d']={k:v[nearest] for k,v in o['d'].items() if k.startswith('outfit_')}
    return far


def build(who,prepare,work,output):
    parts,joints,frames,parents=garments(who)
    path=work/(who+'.npz')
    if prepare:
        tailor.samples(who,parts,path,True)
        print('prepared',path)
        return
    names,matrices,rim,norm=hair_joints(who,joints)
    maps={}
    trainers.finish(who,parts,joints,maps)
    limbs.shape_hand(parts['Arms'],joints,who=='leo')
    seams={role:parts[role].pop('sewn') for role in ('Arms','Pants')}
    forearms.finish(who,parts,joints,maps)
    geometry.join_skin(parts)
    deform.deform(who,parts,joints,frames,parents)
    assert list(joints)==names
    assert np.allclose(np.stack(list(joints.values())),matrices[:,:3,3],atol=.000001)
    tailor.samples(who,parts,path,False)
    # Keep all four copies of each seam (UV returns and level changes)
    # coincident under arbitrary linear combinations of corrective poses.
    shirt=parts['Shirt']
    for role,(a,b) in seams.items():
        owner=parts[role]
        for key in ('w','d'):
            for k in sorted(set(owner[key])|set(shirt[key])):
                src=owner[key].get(k)
                if k not in shirt[key]:
                    if not np.any(src[b]):continue
                    shirt[key][k]=np.zeros((len(shirt['p']),)+src.shape[1:])
                shirt[key][k][a]=src[b] if src is not None else 0
        shirt['p'][a]=owner['p'][b]
    arms=parts['Arms']
    neck=arms['p'][arms['t'],1].mean(1)>1.33
    parts['CollarSkin']=geometry.subset(arms,arms['t'][neck])
    parts['Arms']=geometry.subset(arms,arms['t'][~neck])
    # This strip exists only with the archived head. Its bottom edge is
    # also the neckline and its top edge must exactly meet the old throat.
    from scipy.spatial import cKDTree
    patch=parts['CollarSkin']
    dist,idx=cKDTree(rim).query(patch['p'])
    assert len(np.unique(idx))==len(rim) and dist.max()<.003
    patch['p'],patch['n']=rim[idx].astype(float),norm[idx]
    # As the clavicle comes forward, give the soft middle ring room to
    # pass above the rolled collar. The two stitched edges remain fixed.
    edges=patch['t'][:,[[0,1],[1,2],[2,0]]].reshape(-1,2)
    edges,count=np.unique(np.sort(edges,axis=1),axis=0,return_counts=True)
    fixed=np.unique(edges[count==1])
    x,_,z=patch['p'].T
    for sign,key in [(1,'l'),(-1,'r')]:
        press=np.exp(-((x-sign*.094)/.032)**2-((z-.008)/.029)**2)
        press[fixed]=0
        patch['d']['body_dimple_'+key]=press[:,None]*[-sign*.0025,.00296,0]
    # Keep the original inverse binds for modular heads. The viewer and
    # the groom baker both consume this one fitting in metres.
    fit=dict(pivot=joints['head'].tolist(),headScale=1.027,headDrop=.018)
    if who=='leo':
        fit.update(headScale=1.05,headDrop=-.008,thigh=.028,shin=.026,
                   vertebra=.013,upperArm=.046,forearm=.044)
    poses=json.loads(subprocess.check_output(['node',str(HERE/'drape-poses.mjs'),who,json.dumps(fit)]))
    pose=poses['stand']
    silhouette.fit(who,parts,joints,pose)
    tailor.sleeves(shirt,joints)
    neckband.fit(who,shirt,patch)
    for name,mask in [('Arms',~neck),('CollarSkin',neck)]:
        ids=np.unique(arms['t'][mask])
        section=parts[name]
        arms['p'][ids]=section['p']
        for k,d in section['d'].items():
            if k not in arms['d']:arms['d'][k]=np.zeros_like(arms['p'])
            arms['d'][k][ids]=d
    for role,(a,b) in seams.items():
        src=arms if role=='Arms' else parts[role]
        shirt['p'][a]=src['p'][b]
    maps['CollarSkin']=maps['Arms']

    near={k:parts[k] for k in ('Arms','Nails','CollarSkin','Shirt','Pants','Shoes')}
    far={k:reduce(near[k],n,k=='Arms') for k,n in [('Arms',1570),('Shirt',1400),('Pants',1450)]}
    far.update(CollarSkin=near['CollarSkin'],Shoes=parts['Far_Shoes'])
    forearms.upper_arm(who,near['Arms'],joints)
    for role,n in [('Shirt',4570),('Pants',4360)]:
        o=near[role]
        geometry.refine(o,n,cloth=True)
        tailor.relief(who,role,o,joints)
        if role=='Shirt':tailor.finish_jersey(who,o,pose,poses['overhead'],joints)
        maps[role]=tailor.fabric(who,role,o)
    for role,(a,b) in seams.items():
        for k,d in shirt['d'].items():
            src=parts[role]['d'] if role=='Pants' else arms['d']
            d[a]=src[k][b] if k in src else 0
    tailor.details(parts['Pants'])
    count=lambda a:sum(len(o['t']) for o in a.values())
    print(who,'near',count(near),'far',count(far),{k:len(v['t']) for k,v in far.items()})
    assert count(near)<=60000 and count(far)<=6000
    tmp=output/('body-'+who+'.part')
    size=glb.export(tmp,who,joints,frames,parents,near,far,maps,set(),fit=fit)
    assert size<=14000000,size
    tmp.replace(tmp.with_suffix('.glb'))
    print(who,size,'bytes')


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('who',choices=['leo','nia','both'])
    parser.add_argument('--prepare',action='store_true')
    parser.add_argument('--work',type=Path,default=Path('work/drape'))
    parser.add_argument('--output',type=Path,default=MODELS)
    a=parser.parse_args()
    a.work.mkdir(parents=True,exist_ok=True)
    a.output.mkdir(parents=True,exist_ok=True)
    for who in (('leo','nia') if a.who=='both' else (a.who,)):
        build(who,a.prepare,a.work,a.output)
