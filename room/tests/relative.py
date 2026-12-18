"""Measure real model motor decisions before physics. No live socket or live save."""
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from intelligence import read_request,RESIDENTS

cases=[
    ("Please walk forward half a metre.",dict(type="walk",forward=.5,right=0)),
    ("Step sideways to your right by a quarter of a metre.",dict(type="walk",forward=0,right=.25)),
    ("Move backwards 0.3 metres.",dict(type="walk",forward=-.3,right=0)),
    ("Curl only the index finger of your right hand. Keep the others open.",dict(type="hand",side="right",fingers=[0,1,0,0,0])),
    ("Bend just the little finger on your left hand.",dict(type="hand",side="left",fingers=[0,0,0,0,1])),
    ("Flex the right thumb only.",dict(type="hand",side="right",fingers=[1,0,0,0,0])),
]
if __name__=='__main__':
    count=0
    for name in RESIDENTS:
        for m,want in cases:
            ans=read_request(RESIDENTS[name][0],name,'Nia' if name=='Leo' else 'Leo',
                dict(mode='private',message=m),{'posture':'stand','left':{'fingers':[0]*5},'right':{'fingers':[0]*5}}, {},None)
            got=ans and ans.get('action')
            print(name,m,got,'PASS' if got==want else 'MISS',flush=True)
            count+=int(got==want)
    print('Motor decisions',count,'of',2*len(cases))
    if count!=2*len(cases):sys.exit(1)

