"""Rebuild one dressed resident's head using the local MPFB draft and study plates.
py -3.11 egg/tests/lab/make/head/run.py --who nia --portrait ../share/faces/nia.png
"""
import os
for key in ['OPENBLAS_NUM_THREADS','MKL_NUM_THREADS','OMP_NUM_THREADS']:
    os.environ[key]='1'
from pathlib import Path
from io import BytesIO
import argparse, json, sys
HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE.parent))
import cv2
cv2.setNumThreads(1)
import numpy as np
from PIL import Image
from rig import fit,readglb
from faces import sculpt,masks,LID_L,LID_R,LIP
from lip_roll import roll,brace,support_refined
from portrait_form import balance,finish,cushion,form,ORIGIN
from scalp_guide import pigment
from geometry import anatomy,eyes,refine,simplify,subset
from glb import export, unit
from surface import relax,soft_normals,smile_pad
from neck import neckline
from motion_transfer import planes,transfer
from joy import joy
from performance_fit import correct
from throat import throat
from refit import reshape,seat_crowns,fit as fitted
from auricle import sculpt_ears
from paint import webp,fade
from tissue import gingiva,expression,oral_cavity
from optics import optics
from fringe import fringe
from features import portrait as sculpt_portrait
from photos import bake,regions
from register import bundle
from points import points
from recast import recast,chosen

MODELS=HERE.parents[3]/'web'/'models'

def update_tone(path,who,webp):
    # Read back the encoded cheek patches, excluding lips and eyebrows.
    with Image.open(BytesIO(webp)) as image:
        w,h=image.size
        cheeks=[np.asarray(image.crop((int(x*w),int(.425*h),int(y*w),int(.495*h))).convert('RGB'))
                for x,y in ((.24,.33),(.67,.76))]
    values=json.loads(path.read_text('utf8')) if path.exists() else {}
    measured=np.vstack(cheeks).mean((0,1)).round().astype(int)
    values.setdefault('regions',{})[who]=regions(who,measured)
    values[who]=values['regions'][who]['face']
    tmp=path.with_suffix('.building.json')
    tmp.write_text(json.dumps(values,indent=2)+'\n',encoding='utf8',newline='\n')
    tmp.replace(path)

def eye_mesh(who,joints,n,m):
    o=eyes(who,joints,n,m)
    # The cornea projects ~0.45 mm over the sclera at its apex. Keep its
    # base tangent to the globe, and leave the rotating eye pivot in place.
    d=o['n'];cap=fade(d[:,2],.887,1)
    o['p'][:,2]+=.00043*cap
    o['n']=unit(d+np.c_[d[:,:2]*(cap*.54)[:,None],np.zeros(len(d))])
    return o

def skeleton(who,J):
    # The complete shipped body contains the auxiliary guides, and is also
    # the authoritative bind pose for the first-person neck and eye bones.
    g,get,_=readglb(MODELS/(who+'.glb'))
    nodes=g['nodes'];s=g['skins'][0]
    names=[nodes[i]['name'] for i in s['joints']]
    frames=dict(zip(names,np.linalg.inv(get(s['inverseBindMatrices']).reshape(-1,4,4).transpose(0,2,1).astype(float))))
    parents={nodes[c]['name']:n['name'] for n in nodes if n['name'] in frames for c in n.get('children',[]) if nodes[c]['name'] in frames}
    return {k:J.get(k,m[:3,3]) for k,m in frames.items()},frames,parents

def build(who,portrait,path,size=2048):
    rgb=np.array(Image.open(portrait).convert('RGB').resize((1086,1448),Image.Resampling.LANCZOS))
    parts,J,_,_=fit(who)
    primary=set(parts['Head']['d'])
    sculpt(who,parts,J)
    anatomy(who,parts,J)
    head=parts['Head']
    head['masks']=masks(head)
    expression(who,head)
    upper=head['masks']['upper']=np.zeros(len(head['p']))
    for loops in (LID_L,LID_R):
        upper[loops[:,np.r_[23:28,0:6]]]=np.array([.52,.58,.65,.8,1,1,1,.74,.24])[:,None]
    refs=points(who)
    manual=portrait.with_suffix('.points.json')
    overrides=json.loads(manual.read_text('utf8')) if manual.exists() else {}
    refs['portrait'].update(overrides.get('portrait',{}))
    centers=overrides.get('centers')
    if not chosen(who,portrait):
        refs,centers=recast(who,rgb,refs,overrides)
    warp,views,report=bundle(who,head,refs)
    near={k:parts[k] for k in ['Head','Teeth','Tongue']}
    for key,obj in near.items():
        obj['p']=warp(obj['p'])
    sculpt_ears(who,head)
    sculpt_portrait(who,head,J)
    planes(who,head)
    transfer(who,head)
    joy(who,head)
    correct(who,head)
    roll(who,head)
    cushion(who,head)
    mouth=balance(head['p'],LIP) if who=='nia' else None
    neutral=fitted(head['p'],'Head',who)
    brace(form(neutral,who,'Head',mouth)*1000-ORIGIN,head)
    hairs,maps=fringe(who,head,J)
    near.update(hairs)
    near['Eye']=eye_mesh(who,J,40,24)
    maps['Eye']={'map':optics(who,rgb,centers)}
    maps['Teeth']={'map':gingiva(near['Teeth'])}
    seat_crowns(near['Teeth']['p'])
    y,x=np.mgrid[:128,:128].astype('f')/127
    shade=(.19+.81*fade(y,.18,.89))*(1-.28*fade(abs(x-.5),.27,.5))
    near['Tongue']=oral_cavity(near['Tongue'],who)
    # Fine papillae modulate the blade only, avoiding a noisy throat.
    rng=np.random.default_rng(131)
    shade+=.038*rng.standard_normal(shade.shape)*fade(y,.16,.74)
    shade*=1-.13*fade(y,.23,.72)*np.exp(-((x-.5)/.045)**2)
    shade[:6]=.36
    maps['Tongue']={'map':webp(shade[:,:,None]*np.array([188,79,84],'f'))}
    # Adaptive curvature refinement keeps original indices and all shape channels.
    refine(head,5550,face=True)
    refine(head,2970,face=True)
    relax(who,head)
    smile_pad(who,head,form(fitted(head['p'],'Head',who),who,'Head',mouth))
    maps['Head']=maps['Neck']=maps['Scalp']=bake(who,head,views,rgb,size)
    p,t=head['p'],head['t']
    head['n']=soft_normals(head,who)
    # Keep the full throat visible in first person, including its front.
    above=(p[t,1].mean(1)>1.493)|((p[t,2].mean(1)>.071)&(p[t,1].mean(1)>1.479))
    if who=='leo':
        # The taller ring lies only millimetres below the old under-chin
        # cut. Leave enough rows for a smooth transition onto the throat.
        above=(p[t,1].min(1)>1.493)|((p[t,2].min(1)>.095)&(p[t,1].mean(1)>1.48))
    near['Neck']=neckline(Path(__file__).with_name('neck-'+who+'.npz'),subset(head,t[~above]))
    near['Head']=subset(head,t[above])
    h=near['Head']
    # Do not spend 87 layers of morph storage on the cranium. Triangles that
    # touch a moving point stay on the dynamic side of the partition.
    live=np.any([np.max(np.abs(d),axis=1)>1.9e-6 for d in h['d'].values()],axis=0)
    motion=live[h['t']].any(1)
    near['Scalp']=subset(h,h['t'][~motion]);near['Scalp']['d']={}
    near['Head']=subset(h,h['t'][motion])
    # The cut of the neckline must stay identical through the LOD transition.
    far={'Head':simplify(h,2300),'Eye':eye_mesh(who,J,12,8)}
    for partsByLevel in (near,far):
        for part,obj in partsByLevel.items():
            # Use the same differential on both sides of every partition.
            p,normal=reshape(part,obj['p'],obj.get('n'),who)
            p,normal=throat(who,part,p,normal)
            obj['p'],normal=finish(who,part,p,normal,mouth)
            if normal is not None:obj['n']=normal
    support_refined(near['Head'])
    joints,frames,parents=skeleton(who,J)
    tmp=path.with_suffix('.building.glb')
    class HeadParts(dict):
        # The shared exporter reads shoe bounds for skeleton metadata only.
        def items(self):
            # A 16384-wide GPU morph texture wastes ~45% when 2 floats4
            # per vertex just overflow a row. Split on the nose bridge.
            for name,obj in super().items():
                if name!='Head':
                    yield name,obj
                    continue
                lower=obj['p'][obj['t'],1].mean(axis=1)<1.577
                for mask in (lower,~lower):
                    chunk=subset(obj,obj['t'][mask])
                    assert len(chunk['p'])<=8192
                    yield name,chunk

        def __missing__(self,key):
            if key=='Shoes':return parts[key]
            raise KeyError(key)
    length=export(tmp,who,joints,frames,parents,HeadParts(near),far,maps,primary)
    if length>13000000:
        raise ValueError(f'Head exceeds 13 MB ({length} bytes)')
    tmp.replace(path)
    if path.resolve()==(MODELS/('head-'+who+'.glb')).resolve():
        pigment(who).tofile(MODELS/('head-roots-'+who+'.bin'))
        update_tone(MODELS/'tone.json',who,maps['Head']['map'])
    print(who,length,'bytes',sum(len(o['t']) for o in near.values()),'near triangles',
          sum(len(o['t']) for o in far.values()),'far triangles',len(near['Head']['p']),'moving vertices')
    if Path('work').is_dir() and 'front' in views:
        cameras={key:[r.round(6).tolist(),t.round(6).tolist()] for key,(_,_,r,t) in views.items()}
        Path('work',who+'-cameras.json').write_text(json.dumps(cameras))
    print('camera fit (count, mean and maximum % of 134 mm)',json.dumps(report))
    return report

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--who',choices=['nia','leo'],required=True)
    parser.add_argument('--portrait',type=Path,required=True)
    parser.add_argument('--output',type=Path)
    parser.add_argument('--cinema',action=argparse.BooleanOptionalAction,default=True)
    a=parser.parse_args()
    build(a.who,a.portrait,a.output or MODELS/('head-'+a.who+'.glb'),4096 if a.cinema else 2048)
