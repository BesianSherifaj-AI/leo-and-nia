"""Strict 60 Hz gate on near-detail shader samples. From the project root,
set WEAR_PROBE=work/w3c/current, run vertices.py film through the browser
slot, then run motion_test.py work/w3c/current. Lengths in millimetres.
"""
from pathlib import Path
import json,sys

def span(v):return max(v)-min(v)
def peak(v):return max(abs(a-b) for a,b in zip(v,v[1:]))
def read(folder,debug=False):
    scores={}
    details={}
    conflicts={}
    files=json.loads((folder/'poses.json').read_text())
    durations={'walk':145,'sit':150,'squat':110,'raise':165,'turn':96,'run':130}
    for file in files:
        data=json.loads((folder/file).read_text())
        assert all(i==x['j'] for i,x in enumerate(data))
        action=file[:-5].split('-')[-1]
        assert len(data)==durations[action]+1,file
        for name in [k for k,v in data[0].items() if isinstance(v,dict) and 'peak' in v]:
            a=[d[name] for d in data]
            j=max(range(len(a)),key=lambda i:a[i]['peak'])
            n=name+' '+action
            details[n]=[round(a[j]['peak'],3),j,a[j]['bone'],a[j]['zone'],a[j]['index']]
            scores[action]=max(scores.get(action,0),a[j]['peak'])
            # Identify adjacent endpoints which would have to pull apart to
            # obey both bone targets. Do not remove them from the maxima.
            h=max(range(len(a)),key=lambda i:a[i]['spread'])
            conflicts[n]=dict(tick=h,edge=a[h]['edge'])
            if 'cuff' in a[0]:
                for side in range(2):
                    v=[r['cuff'][side] for r in a]
                    scores['tick']=max(scores.get('tick',0),peak(v))
                    if action=='walk':scores['cycle']=max(scores.get('cycle',0),span(v[34:83]))
            if 'hem' in a[0] and action=='walk':
                h,x,z,speed,low=zip(*(r['hem'] for r in a[34:83]))
                scores['height']=span(h)
                scores['low']=span(low)
                scores['width']=max(100*span(v)/min(v) for v in (x,z))
                scores['speed']=max(r['hem'][3]-d['speed'] for r,d in zip(a[1:],data[1:]))
            if debug:print(n,*details[n])
    (folder/'summary.json').write_text(json.dumps(dict(scores=scores,details=details,conflicts=conflicts),indent=1))
    if len(files)==24:
        expected={coat+'-'+action+'.json' for coat in ['tee','knit-top','summer-dress','hoodie'] for action in durations}
        assert set(files)==expected
        assert len(details)==36,'Every piece including both pairs of jeans must be sampled'
    return scores

limits=dict(cycle=3,tick=.5,height=15,low=15,width=12,speed=.4,walk=12,sit=12,squat=12,turn=12,run=12,**{'raise':12})

if __name__=='__main__':
    folder=Path(sys.argv[1])
    scores=read(folder,'--debug' in sys.argv)
    print(' '.join(f'{k} {v:.3f}' for k,v in scores.items()))
    failed=[k for k,v in limits.items() if scores.get(k,float('inf'))>v]
    if '--sample' not in sys.argv:
        assert len(json.loads((folder/'poses.json').read_text()))==24,'Run all four outfits in six actions'
        assert not failed,'Outside film limits: '+', '.join(failed)
