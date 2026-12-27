"""Regenerate from joined rigs, CC0 wraps and flat 2D blocks. See README."""
import os
for key in ('OPENBLAS_NUM_THREADS','OMP_NUM_THREADS','MKL_NUM_THREADS'):os.environ[key]='1'
from atelier import *
from blocks import wrap_stand
from posecloth import assemble,pose_files

def blender(paths):
    for i in range(0,len(paths),4):
        subprocess.run(['py','-3.11',str(ROOT.parent/'tools/bl.py'),str(HERE/'stitch.py'),*map(str,paths[i:i+4])],
                       cwd=ROOT,check=True)

def table(f,g):
    id=g['id']
    if g['kinds'][0]=='bottom':return stand(f,id,trouser(f,id))
    return wrap_stand(f,g)

def selected(argv):
    only=[k for k in argv if not k.startswith('--')]
    items=catalogue()
    if only:
        unknown=set(only)-{g['id'] for g in items}
        if unknown:raise ValueError(unknown)
        items=[g for g in items if g['id'] in only]
    if '--sleeves' in argv:
        items=[dict(g,base=g['id'],id=g['id']+'-sleeve',style='short' if g['style']=='long' else 'long')
               for g in items if g['kinds'][0]=='top']
    return items

def run(argv):
    if '--rig' in argv or any(not (CACHE/(k+'-rig.json')).exists() for k in ('nia','leo')):
        subprocess.run(['node',str(HERE/'bind.mjs')],check=True,cwd=ROOT)
    people=[Figure(who) for who in ('leo','nia')]
    items=selected(argv)
    cloth=[(f,g) for g in items if g['kinds'][0]!='shoes' for f in people]
    if '--pack' not in argv and '--poses' not in argv:
        blender([table(f,g) for f,g in cloth])
        if '--stand' in argv:return
    if '--pack' not in argv:
        paths=[p for f,g in cloth for p in pose_files(f,g)]
        blender(paths)
        if "--bake" in argv:return
    for g in items:assemble(g,people)

if __name__=='__main__':run(sys.argv[1:])
