"""A small seamless density map shared by both sides of the beard."""
from pathlib import Path
import numpy as np
import cv2

def make(path):
    rng=np.random.default_rng(713)
    # A 32 mm patch. Draw at four times the linear resolution to preserve
    # tapered subpixel tips through area filtering.
    n=2048
    plate=np.zeros((n,n),np.uint8)
    for x,y in rng.uniform(0,n,(880,2)):
        a=rng.normal(0,.36)
        length=rng.uniform(.72,2.85)*n/32
        bend=rng.uniform(-.21,.21)
        opacity=int(rng.uniform(113,255))
        width=int(rng.uniform(.095,.194)*n/32)
        p=np.array([[x,y],[x+length*.55*np.sin(a),y+length*.55*np.cos(a)],
          [x+length*np.sin(a+bend),y+length*np.cos(a+bend)]])
        for i,j in ((0,0),(-1,0),(1,0),(0,-1),(-1,-1),(1,-1)):
            q=np.rint(p+[i*n,j*n]).astype(int)
            if q.min(0).max()>n+10 or q.max(0).min()<-10:continue
            cv2.line(plate,q[0],q[1],opacity,width,cv2.LINE_AA)
            cv2.line(plate,q[1],q[2],int(opacity*.78),max(1,width//2),cv2.LINE_AA)
    tile=cv2.resize(plate,(512,512),interpolation=cv2.INTER_AREA)
    assert cv2.imwrite(str(path),tile)
if __name__=='__main__':
    cv2.setNumThreads(1)
    make(Path(__file__).resolve().parents[4]/'web'/'models'/'head-stubble.png')
