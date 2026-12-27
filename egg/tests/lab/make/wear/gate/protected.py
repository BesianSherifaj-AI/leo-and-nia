"""Compare two full, ordered GPU readbacks, allowing only the W3b regions."""
from pathlib import Path
import json,sys
import numpy as np

def compare(before,after):
    poses=json.loads((before/'poses.json').read_text())
    cases={(a['who'],a['i']) for a in poses}
    assert cases=={(s,i) for s in ('leo','nia') for i in range(16)}
    counts={}
    for who,i in sorted(cases):
        prefix=f'{who}-{i}-'
        files=list(before.glob(prefix+'*.pos'))
        assert len(files)==24
        for f in files:
            name=f.stem[len(prefix):]
            a=np.fromfile(f,'f').reshape(-1,4)
            b=np.fromfile(after/f.name,'f').reshape(-1,4)
            assert a.shape==b.shape and np.isfinite(b).all()
            changed=np.max(abs(b-a),axis=1)>.000001
            if not changed.any():continue
            key=f'{who}-{i}-{name}'
            if i==0 and name.startswith('Near_'):
                assert name[-1] in '0145',key
                continue
            points=np.fromfile(before/f'{who}-Wear_{name}.bind','f').reshape(-1,3)
            trim=np.fromfile(before/f'{who}-Wear_{name}.trim','f').reshape(-1,2)
            if i==12 and name=='summer-dress':
                allowed=trim[:,1]==2
            elif i==0 and name in ('tee','knit-top','training-shirt','summer-dress'):
                allowed=(points[:,1]>(1.067 if who=='leo' else 1.005))&(trim[:,1]!=11)
            elif i==8 and who=='leo' and name=='tee':
                allowed=(np.abs(points[:,0]+.015)>.126)&(points[:,1]>1.18)
            else:
                raise AssertionError('Unexpected pose change in '+key)
            assert not (changed & ~allowed).any(),key
            counts[key]=int(changed.sum())
    assert len(counts)==11,counts
    print('Only standing short sleeves, Leo squat cuff and walking skirt changed',counts)

if __name__=='__main__':compare(*map(Path,sys.argv[1:]))
