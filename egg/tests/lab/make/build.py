"""Rebuild from the archived dressed stand-ins. No network or renderer needed.
py -3.11 egg/tests/lab/make/build.py both work/rebuild
"""
import argparse
from pathlib import Path
from rig import fit
from limbs import shape_hand, maps as hand_maps
from glb import export
from faces import masks, sculpt
from groom import groom
from dress import dress, outfits
from groom_core import extend_hair
from deform import deform
from paint import paint
from geometry import eyes, twists, splitneck, far_parts, join_skin, nails, refine, anatomy
from check import check


def build(who,path):
    parts,joints,frames,parents=fit(who)
    primary=frozenset(parts['Head']['d'])
    sculpt(who,parts,joints)
    parts['Head']['masks']=masks(parts['Head'])
    parts['Eye']=eyes(who,joints)
    maps=groom(who,parts,joints)
    maps.update(dress(who,parts,joints))
    anatomy(who,parts,joints)
    outfits(who,parts,joints)
    extend_hair(joints,parts)
    for k in ['Shirt','Arms']:twists(parts[k],joints)
    provided={k[4:]:parts.pop(k) for k in list(parts) if k.startswith('Far_')}
    shape_hand(parts['Arms'],joints,who=='leo')
    parts['Nails']=nails(parts['Arms'],joints)
    budget=(44700-sum(len(o['t']) for o in parts.values()))//2
    assert budget>0
    refine(parts['Arms'],int(budget*.20))
    refine(parts['Head'],int(budget*.80),face=True)
    join_skin(parts)
    deform(who,parts,joints,frames,parents)
    maps.update(paint(who,parts,joints))
    hand_maps(who,parts['Arms'],joints,maps)
    splitneck(parts)
    maps['Neck']=maps['Head']
    far=far_parts(who,parts,joints,provided)
    path.parent.mkdir(exist_ok=True,parents=True)
    tmp=path.with_suffix('.building.glb')
    export(tmp,who,joints,frames,parents,parts,far,maps,primary)
    check(tmp)
    tmp.replace(path)


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('who',choices=['leo','nia','both'])
    parser.add_argument('output',type=Path,help='GLB path or output folder for both')
    args=parser.parse_args()
    if args.who=='both':
        for name in ['leo','nia']:build(name,args.output/(name+'.glb'))
    else:build(args.who,args.output)
