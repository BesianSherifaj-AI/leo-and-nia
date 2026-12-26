"""Bootstrap a new roughly frontal adult portrait without an external model.
Manual points beside the portrait can replace any of these estimates.
"""
import hashlib
import cv2
import numpy as np
from photos import plate

ORIGINAL={
    'nia':'1d90620e1f8f65cbfd70e4d02f697b6c5e82b4ddb7f59e39c5a4c6166cda78fd',
    'leo':'f059fb0eff05d937c649001cc278b0bfa52a83cf63a6186f6f89d67e16f56374'
}

def chosen(who,path):
    return hashlib.sha256(path.read_bytes()).hexdigest()==ORIGINAL[who]

def recast(who,rgb,refs,manual):
    template=plate(who,'neutral')[:724,:543]
    mono=lambda im: cv2.cvtColor(im,cv2.COLOR_RGB2GRAY)
    source=mono(template)
    gray=mono(rgb)
    front=refs['front']
    eyes=np.array([front['r3'],front['l3']])+[0,9]
    # Find a common scale, then adjust each eye separately to allow roll.
    if 'centers' in manual:
        new=np.array(manual['centers'],dtype='f')[:,:2]
    else:
        best=(-1,None)
        for scale in np.arange(.83,2.17,.11):
            matched=[];score=0
            for (x,y),offset in zip(eyes.astype(int),[95,505]):
                patch=source[y-28:y+26,x-50:x+50]
                needle=cv2.resize(patch,None,fx=scale,fy=scale)
                area=gray[240:861,offset:offset+475]
                result=cv2.matchTemplate(area,needle,cv2.TM_CCOEFF_NORMED)
                _,value,_,(u,v)=cv2.minMaxLoc(result)
                matched.append([u+offset+50*scale,v+240+28*scale])
                score+=value
            delta=np.subtract(*matched[::-1])
            score-=abs(np.linalg.norm(delta)/np.linalg.norm(eyes[1]-eyes[0])-scale)*.59+abs(delta[1])*.0023
            if score>best[0]:best=score,np.array(matched)
        new=best[1]
        if new is None or best[0]<.55:
            raise ValueError('Could not register both eyes. Supply centers in the portrait.points.json sidecar.')
    def basis(pair):
        dx,dy=pair[1]-pair[0]
        return np.array([[dx,-dy],[dy,dx]])
    matrix=basis(new)@np.linalg.inv(basis(eyes))
    xy=new[0]-matrix@eyes[0]
    projected=cv2.warpAffine(source,np.column_stack([matrix,xy]),(1086,1448))
    origin=np.array(list(front.values()),'f')
    start=(origin@matrix.T+xy).astype('f')
    end,status,_=cv2.calcOpticalFlowPyrLK(projected,gray,start,None,winSize=(35,35),maxLevel=2)
    ok=(status[:,0]>0)&(np.linalg.norm(end-start,axis=1)<31)
    target=np.where(ok[:,None],.78*end+.22*start,start)
    sample=dict(zip(front,target))
    sample.update(manual.get('portrait',{}))
    # The new face is the only pigmentation source. The rig's depth remains
    # a prior where a single photograph has no visibility.
    radius=float(np.linalg.norm(new[1]-new[0])*.096)
    return {'portrait':sample},manual.get('centers',np.column_stack([new,[radius,radius]]))

