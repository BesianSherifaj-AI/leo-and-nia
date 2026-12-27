"""Repack local CC0 ambientCG JPEG scans into the stable surface layout.
Run from the repo root after build.py. Only the named slots are replaced.
"""
from pathlib import Path
from io import BytesIO
from zipfile import ZipFile
import os
os.environ['OPENBLAS_NUM_THREADS'] = '1'
import numpy as np
from PIL import Image
from build import CAT, WEB, DETAIL

ROOT = Path('../share/dl/materials')
DEST = WEB / 'textures/surfaces'
# Albedo contrast (RMS in sRGB), normal gain. Preserve the catalogue's mean
# so that a material does not change colour when its textures finish loading.
SCANS = {
    'oak': ('Wood095', 10, .65), 'walnut': ('Wood094', 10, .75),
    'pine': ('Wood096', 12, .64), 'ash': ('Wood095', 8, .7),
    'teak': ('Wood097', 10, .6), 'plank': ('Wood094', 12, .75),
    'stone': ('Rock058', 19, 1), 'granite': ('Gravel043', 31, .35),
    'marble': ('Marble012', 20, .55), 'limestone': ('Travertine009', 13, 1),
    'slate': ('Rock058', 11, .6), 'sandstone': ('Onyx015', 15, 1.25),
    'brick': ('Bricks104', 39, .9), 'whitebrick': ('Bricks105', 20, .95),
    'plaster': ('Plaster001', 6, .8), 'concrete': ('Concrete034', 15, 1),
    'tile': ('Tiles141', 16, .8), 'terrazzo': ('Terrazzo013', 51, .65),
    'iron': ('Metal063', 14, 1), 'rust': ('Metal064', 32, 1.35),
    'linen': ('Fabric085', 22, 1.25), 'cotton': ('Fabric084', 10, 1),
    'wool': ('Carpet001', 16, 1), 'velvet': ('Fabric026', 13, 1.4),
    'canvas': ('Fabric085', 15, 1), 'leather': ('Leather026', 13, .85),
    'suede': ('Leather038', 12, 1), 'paper': ('Paper005', 6, 1),
    'cardboard': ('Cardboard002', 9, 1), 'soil': ('Ground103', 26, .8),
    'sand': ('Gravel041', 19, .55), 'grass': ('Grass004', 30, 1),
    'snow': ('Snow014', 10, .7), 'ice': ('Ice003', 20, .5)
}
EXTRA = {
    'clay': ('Clay009', 14, 1.5), 'cork': ('Cork003', 31, 1),
    'jade': ('Marble016', 28, .6), 'bark': ('Bark001', 28, 1),
    'paver': ('PavingStones152', 24, 1), 'moss': ('Ground037', 26, 1),
    'roof': ('RoofingTiles006', 22, 1), 'carbon': ('Fabric083', 20, 1)
}
for k in EXTRA:
    CAT[k] = (np.full(3,128.), .5)


def packed(name, size):
    source, contrast, gain = (SCANS | EXTRA)[name]
    color, rough = CAT[name]
    with ZipFile(ROOT / (source + '_1K-JPG.zip')) as z:
        def field(kind):
            key = next(k for k in z.namelist() if k.endswith('_'+kind+'.jpg'))
            img = Image.open(BytesIO(z.read(key))).convert('RGB').resize((size, size), Image.Resampling.LANCZOS)
            return np.array(img, np.float32)
        c = field('Color')
        lum = c.mean(axis=2, keepdims=True)
        # Preserve local hue changes but remove the original dye.
        chroma = (c-lum)
        c = color + (lum-lum.mean())*contrast/max(.7, lum.std()) + .67*(chroma-chroma.mean(axis=(0,1)))
        n = (field('NormalGL')[:,:,:2]-127.5)*gain+127.5
        r = field('Roughness')[:,:,0]
        r = 255*rough + np.clip((r-r.mean())*.85,-62,62)
        ao = np.full_like(r,255.)
        if any(k.endswith('_AmbientOcclusion.jpg') for k in z.namelist()):
            ao = field('AmbientOcclusion')[:,:,0]
        if name in ('oak','walnut','pine','ash','teak','plank'):
            from scipy.ndimage import gaussian_filter
            if name == 'pine':
                c, n, r, ao = (np.rot90(a).copy() for a in (c, n, r, ao))
                n = np.stack([n[:,:,1], 255-n[:,:,0]], axis=2)
            # Annual rings and vessel streaks in addition to the scanned figure.
            # 134 growth lines in 34 cm. Filtering here carries them into the mips.
            rng = np.random.default_rng(2760+list(CAT).index(name))
            def grain(h,w):
                a = gaussian_filter(rng.normal(size=(size,size)).astype('f'),(h*size,w*size),mode='wrap')
                return a/max(a.std(),1.e-5)
            y = np.arange(size,dtype='f')[:,None]/size
            cycles = 134*y + grain(.042,.12)*.61 + grain(.011,.07)*.18
            late = ((1.+np.cos(cycles*2*np.pi))*.5)**3
            pores = grain(.0007,.0035)
            fibers = grain(.002,.036)
            v = 6*fibers + 4*pores - 15*(late-late.mean())
            c += v[:,:,None]
            n[:,:,1] += np.gradient(v,axis=0)*.64
            r += v*.52
        def pad(a):
            # A few scans finish at a plank or tile joint. Match the two
            # edge derivatives over four texels before adding wrapping gutters.
            if name in ('plank', 'tile', 'roof'):
                for axis in (0,1):
                    v = a.swapaxes(0,axis)
                    delta = (v[-1]-v[0])*.5
                    for j,w in enumerate((.98,.68,.3,.08)):
                        v[j] += w*delta
                        v[-1-j] -= w*delta
            b = size//64 if size < 1024 else 8
            return np.pad(a, ((b,b),(b,b),(0,0)), mode='wrap')
        x,y = [pad(np.repeat(a[:,:,None],3,2)) for a in (n[:,:,0],n[:,:,1])]
        rough_ao = pad(np.stack([r,ao,r],2))
        return Image.fromarray(np.clip(np.vstack([np.hstack([pad(c),x]),np.hstack([y,rough_ao])]),0,255).astype('uint8'))


def build(keys, path, size):
    edge = 2*(size+2*(8 if size==1024 else size//64))
    made = Image.open(path).convert('RGB') if path.exists() else Image.new('RGB',(edge,edge*len(keys)))
    for i,name in enumerate(keys):
        if name in SCANS or name in EXTRA:
            made.paste(packed(name,size),(0,i*edge))
    made.save(path,quality=93,method=4)


if __name__ == '__main__':
    keys = list(CAT)
    for start in range(0,len(keys),4):
        batch = keys[start:start+4]
        if any(k in SCANS or k in EXTRA for k in batch):
            build(batch,DEST / f'set{start//4:02d}.webp',512)
    build(DETAIL, DEST / 'detail.webp', 1024)
