"""Bake CC0 Blender radiance maps into Three r180 CubeUV atlases, RGB9_E5 LE.
Run with Python 3.11, NumPy and OpenCV. No Blender session or GPU needed.
"""
import os
os.environ.update(OPENCV_IO_ENABLE_OPENEXR='1', OPENBLAS_NUM_THREADS='1')
from pathlib import Path
import sys
import cv2
import numpy as np

cv2.setNumThreads(1)
root = Path(sys.argv[1]) if len(sys.argv)>1 else Path('C:/Program Files/Blender Foundation/Blender 5.2/5.2/datafiles/studiolights/world')
out = Path(__file__).resolve().parents[2]/'web/textures/sky'
out.mkdir(parents=True, exist_ok=True)


def encode(rgb):
    # Round up the shared exponent if a mantissa would overflow nine bits.
    e = np.floor(np.log2(np.maximum(rgb.max(-1)*512/511.5, 2**-16))) + 16
    e = np.clip(e, 0, 31).astype(np.uint32)
    m = np.minimum(511, np.rint(rgb * np.exp2(24.-e[..., None]))).astype(np.uint32)
    return ((e<<27) | (m[..., 2]<<18) | (m[..., 1]<<9) | m[..., 0]).astype('<u4')


def directions(n):
    v,u = ((np.indices((n, n), dtype='f')+.5-1)/(n-2))*2-1
    a = np.ones_like(u)
    rays = np.array([[a,v,u],[-u,a,-v],[-u,v,a],[-a,v,-u],[-u,-a,v],[u,v,-a]])
    return rays.transpose(0,2,3,1)/np.sqrt(u*u+v*v+1)[...,None]


def sample(im, d):
    h,w = im.shape[:2]
    x = (.5 + np.arctan2(d[...,2],d[...,0])/(2*np.pi))*w-.5
    y = (.5 - np.arcsin(np.clip(d[...,1],-1,1))/np.pi)*h-.5
    return cv2.remap(im, x.reshape(-1,x.shape[-1]), y.clip(0,h-1).reshape(-1,x.shape[-1]),
                     cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP).reshape(d.shape)


def prefilter(im, level):
    # Importance sample GGX about each reflected ray. Pad every face across
    # its spherical neighbours, including the six extra diffuse mip levels.
    n = 2**max(4,level)
    d = directions(n)
    if level == 7:
        return sample(im,d)
    r = {-2:1,-1:.8,0:.67,1:.53,2:.4,3:.305,4:.21,5:.152,6:.108}[level]
    t = np.cross(d, np.where(abs(d[...,1:2])<.95, [0.,1.,0.], [0.,0.,1.]).astype('f'))
    t /= np.linalg.norm(t,axis=-1,keepdims=True)
    b = np.cross(t,d)
    total = np.zeros_like(d)
    weight = 0
    count = 32 if level>=5 else 128
    for i in range(count):
        u, phi = (i+.5)/count, i*2.39996323
        z = 2*(1-u)/(1+(r**4-1)*u)-1
        if z<=0:
            break
        v = (t*np.cos(phi)+b*np.sin(phi))*np.sqrt(1-z*z)+d*z
        total += sample(im,v.astype("f"))*z
        weight += z
    return total/weight


for name in ('forest','sunset','night'):
    im = cv2.imread(str(root/(name+'.exr')), -1)[...,2::-1].clip(0)
    # The sun is a separate light. Keep highlights, exclude the solar disc.
    avg = np.mean(np.minimum(im, np.percentile(im,97)),axis=(0,1))
    im = im / (.62*avg+.38*avg.mean())
    im /= 1+im.max(-1,keepdims=True)/14
    atlas = np.zeros((512,384,3),'f')
    for level in range(7,-3,-1):
        faces = prefilter(im,level)
        n = faces.shape[1]
        for j,face in enumerate(faces):
            x = j%3*n + max(4-level,0)*48
            y = 4*(128-n) + j//3*n
            atlas[y:y+n,x:x+n] = face
    encode(atlas).tofile(out/(name+'.rgb9'))
    print(name, 'diffuse', np.round(faces.mean(axis=(0,1,2)),2))


