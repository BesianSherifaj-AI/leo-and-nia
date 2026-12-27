"""Bake sixteen locks and their area-preserving mip chain into one PNG."""
from pathlib import Path
import numpy as np
from PIL import Image

WIDTH, HEIGHT = 1024, 512
TILE_W, TILE_H = WIDTH // 8, HEIGHT // 2


def lock(rng, sparse):
    count = int(rng.integers(9, 17) if sparse else rng.integers(60, 91))
    u = np.linspace(0, 1, TILE_H)[:, None]
    x = np.arange(TILE_W)[None, :] + .5
    opacity = np.zeros((TILE_H, TILE_W))
    attributes = np.zeros((*opacity.shape, 3))
    sweep = rng.uniform(-1, 1) * np.sin(u * (4 + rng.random())) * 6
    ends = rng.permutation(np.linspace(.65 if sparse else .59, 1.02, count))
    for j, end in enumerate(ends):
        lane = (j + rng.uniform(.12, .88)) / count * 2 - 1
        phase = rng.uniform(0, 2 * np.pi)
        edge = 1 - .78 * abs(lane)**3
        span = (57 if sparse else 60) * (1 - .12*u + .035*np.sin(7*u + phase))
        center = TILE_W/2 + lane*span + sweep
        crossing = 1 if sparse else .23 + .77*np.sqrt(u)
        center += rng.uniform(1, 6 if sparse else 4.5)*np.sin(9*u + phase)*crossing
        center += rng.uniform(-13, 13)*u*u
        root = rng.uniform(-.15, .018 if sparse else .009)
        # Slightly different diameters cross each other and taper at the tip.
        diameter = (2.75 * max(1, 12/count) if sparse else 1.62) * rng.uniform(.69, 1.38)
        diameter *= edge
        taper = np.clip((end-u)*17, 0, 1)*np.clip((u-root)*44, 0, 1)
        profile = 1.16 - .41*u if sparse else 1.64 - .81*u - .16*np.sqrt(u)
        diameter = diameter * taper * profile
        left = np.maximum(x-.5, center-.5*diameter)
        right = np.minimum(x+.5, center+.5*diameter)
        alpha = np.maximum(0, right-left) * np.minimum(1, 3*taper)
        tone = rng.uniform(.88, 1.12) * (.81 + .19*np.minimum(1, 5*u))
        seed = np.full_like(u, rng.uniform(.16, .84))
        flow = np.clip(.5 + 1.65*np.gradient(center[:, 0])[:, None], .1, .9)
        pigment = np.concatenate((tone*.63, seed, flow), axis=1)[:, None, :]
        attributes += alpha[:, :, None] * (pigment - attributes)
        opacity += alpha * (1-opacity)
    return np.concatenate((attributes, opacity[:, :, None]), axis=2)


def reduction(level):
    """Area-integrate both alpha and alpha-weighted attributes."""
    h, w, _ = level.shape
    return level.reshape(max(1, h//2), min(2, h), max(1, w//2), min(2, w), 4).mean(axis=(1, 3))


def bake():
    rng = np.random.default_rng(23417)
    bands = [[lock(rng, sparse) for _ in range(8)] for sparse in (False, True)]
    level = np.concatenate([np.concatenate(bank, axis=1) for bank in bands])
    result = Image.new('RGBA', (WIDTH, HEIGHT + HEIGHT//2))
    x = y = 0
    while True:
        alpha = level[:, :, 3:]
        rgb = np.divide(level[:, :, :3], alpha, out=np.full_like(level[:, :, :3], .5), where=alpha>0)
        rgba = np.concatenate((rgb, alpha), axis=2)
        # Keep channels reproducible and compress the slowly varying flow.
        rgba[:, :, :3] = np.round(rgba[:, :, :3]*63) / 63
        result.paste(Image.fromarray(np.uint8(np.rint(255*rgba))), (x, y))
        h, w = alpha.shape[:2]
        if w == h == 1:
            break
        level = reduction(level)
        if y == 0:
            y = HEIGHT
        else:
            x += w
    return result


if __name__ == '__main__':
    out = Path(__file__).resolve().parents[4]/'web/models/hair-locks.png'
    bake().save(out, optimize=True)
