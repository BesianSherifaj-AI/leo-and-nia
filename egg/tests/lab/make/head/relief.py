"""Compile a repeating relief texture from the generated, unretouched cheek study."""
from pathlib import Path
import cv2
import numpy as np
from PIL import Image

def compile_tile(source):
    cv2.setNumThreads(1)
    # Remove incident light, retain pore profiles and uncorrelated pigmentation.
    a=np.asarray(Image.open(source).convert('L'),dtype='f')
    assert a.shape==(1254,1254)
    crop=a[392:584,14:206]
    signed=crop-cv2.GaussianBlur(crop,(0,0),4.2)
    def wrap(x):
        overlap=x.shape[1]-128
        t=np.linspace(0,1,overlap)
        w=t*t*(3-2*t)
        return np.column_stack([x[:,:overlap]*w+x[:,128:]*(1-w),x[:,overlap:128]])
    height=wrap(wrap(signed).T).T
    height=np.clip(height/np.std(height),-3,3)
    # Differentiate *after* the wrap so lighting has no seam either.
    gx,gy=[(np.roll(height,1,i)-np.roll(height,-1,i))*.5 for i in (1,0)]
    pixels=np.stack([gx*56,gy*56,height*38],axis=2)
    Image.fromarray(np.clip(pixels+128,0,255).astype('uint8')).save(
        Path(__file__).resolve().parents[4]/'web/models/head-relief.png')

if __name__=='__main__':compile_tile('work/reference.png')
