"""Bake linear data for eight clumps. Do not premultiply the strand attributes."""
from pathlib import Path
import numpy as np
from PIL import Image

def bake():
    rng = np.random.default_rng(23417)
    width, height = 128, 512
    y = np.linspace(0, 1, height)[:, None]
    x = np.arange(width)[None, :]+.5
    sheets = []
    for i in range(8):
        # Closely packed fibres with staggered roots, individual tips and a few
        # strays that split away before the ends. Keep a gutter for mipmaps.
        depth = np.zeros((height, width))
        ids = np.full_like(depth, .5)
        flow = np.zeros_like(depth)
        opacity = np.zeros_like(depth)
        for j in range(106):
            lane = rng.uniform(-1, 1)
            anchor = lane * (44 if j < 96 else 51)
            phase = rng.uniform(0, 6.28)
            end = rng.uniform(.79, 1.04) - .13*abs(lane)**3
            start = rng.uniform(-.12, .08)
            radius = rng.uniform(.6, 1.8)*(1-.3*lane**4)
            bend = .6+.02*i
            cx = 64+anchor*(1-.13*y)+3*np.sin(phase+6*y)*y
            cx += 3*np.sin(y*6+i)*np.sin(np.pi*y)+bend*np.sin(14*y+phase)
            cx += rng.uniform(-9, 9)*y**3
            slope = np.gradient(cx[:,0])[:,None]
            taper = np.clip((end-y)*11, 0, 1)*np.clip((y-start)*20, 0, 1)
            a = np.clip(radius*taper+.5-np.abs(cx-x), 0, 1)*np.minimum(1,taper*3)
            ridges = np.maximum(0,1-abs(cx-x)/(radius+.4))
            tone = (.46+.43*rng.random())*(.55+.45*ridges)
            tone *= (.65+.35*np.clip(y*7,0,1))*(1-.3*lane**2)
            depth += a*(tone-depth)
            ids += a*(rng.random()-ids)
            flow += a*(slope-flow)
            opacity += a*(1-opacity)
        sheets.append(np.stack([depth,ids,.5+2.5*flow,opacity],axis=2))
    result = np.concatenate(sheets, axis=1)
    return Image.fromarray(np.uint8(255*np.clip(result,0,1)))

if __name__ == '__main__':
    bake().save(Path(__file__).resolve().parents[4]/'web/models/hair-locks.png',optimize=True)
