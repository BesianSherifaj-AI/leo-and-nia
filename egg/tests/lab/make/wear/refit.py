"""Fit the chosen cuts to the frozen meshes, then pack their named pose maps."""
import sys,subprocess
from patterns import Form,ROOT,HERE,CACHE,catalogue,parts,prepare

def run(ids=(),reset=False):
    if reset or not all((CACHE/(s+'-rig.json')).exists() for s in ('leo','nia')):
        subprocess.run(['node',str(HERE/'bind.mjs')],cwd=ROOT,check=True)
    forms=[Form(k) for k in ('leo','nia')]
    selected=[i for i in catalogue() if not ids or i['id'] in ids]
    if '--sleeves' in sys.argv:
        selected=[dict(g,id=g['id']+'-sleeve',base=g['id'],style='long' if g['style']=='short' else 'short')
                  for g in selected if g['kinds'][0]=='top']
    assert selected
    queue=[]
    for item in selected:
        for role in parts(item):
            for f in forms:
                path=CACHE/(f.who+'-'+item['id']+'-'+role+'.npz')
                if not reset and path.with_suffix('.drape.npy').exists():continue
                queue.append(prepare(f,item,role))
    for start in range(0,len(queue),4):
        subprocess.run(['py','-3.11',str(ROOT.parent/'tools/bl.py'),str(HERE/'drape.py'),
                        *map(str,queue[start:start+4])],cwd=ROOT,check=True)
    if '--solve' not in sys.argv:
        from finish import pack
        for item in selected:pack(item,forms)

if __name__=='__main__':run([s for s in sys.argv[1:] if not s.startswith('--')],'--reset' in sys.argv)
